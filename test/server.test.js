import { test } from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import http from 'node:http';
import { hostname } from 'node:os';
import WS from 'ws';
import { startServer } from '../server.js';
import { createUnpacker } from '../public/net.js';
import { createGame, dailySeed, canBuild, CELL, HEROES, TEAM_SIZE } from '../public/sim.js';

const AMBER_DART = 1, AZURE_DART = TEAM_SIZE + 1;

/** A WebSocket client that remembers what it was sent and can wait for a particular message. */
async function connect(port) {
  const ws = new WebSocket(`ws://127.0.0.1:${port}`);
  ws.binaryType = 'arraybuffer';
  const inbox = [];
  let waiting = [];
  const feed = createUnpacker((m) => {
    inbox.push(m);
    waiting = waiting.filter((w) => !(w.pred(m) && (w.resolve(m), true)));
  });
  ws.addEventListener('message', (ev) => feed(ev.data));
  await new Promise((resolve, reject) => {
    ws.addEventListener('open', resolve);
    ws.addEventListener('error', () => reject(new Error('could not connect')));
  });
  return {
    ws,
    inbox,
    send: (m) => ws.send(typeof m === 'string' ? m : JSON.stringify(m)),
    /** The next message from now on that matches. */
    next: (pred, what = 'a message', ms = 3000) =>
      new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error(`timed out waiting for ${what}`)), ms);
        waiting.push({ pred, resolve: (m) => (clearTimeout(timer), resolve(m)) });
      }),
    /** The first message matching, whether it already arrived or not. */
    first(pred, what) {
      const seen = inbox.find(pred);
      return seen ? Promise.resolve(seen) : this.next(pred, what);
    },
    close: () => new Promise((resolve) => (ws.addEventListener('close', resolve), ws.close())),
  };
}

const isLobby = (m) => m.t === 'lobby';
const isState = (m) => m.t === 'state';
const stateAfter = (t) => (m) => m.t === 'state' && m.s.t >= t;

/** Start a server for one test and shut it down afterwards. */
async function withServer(t, options = {}) {
  const server = await startServer({ port: 0, ...options });
  t.after(() => server.close());
  return server;
}

test('serves the game page and nothing outside public/', async (t) => {
  const { port } = await withServer(t);
  const get = (path) => fetch(`http://127.0.0.1:${port}${path}`);

  const page = await get('/');
  assert.equal(page.status, 200);
  assert.match(page.headers.get('content-type'), /text\/html/);
  assert.match(await page.text(), /<title>Emberhold<\/title>/);

  const sim = await get('/sim.js');
  assert.equal(sim.status, 200);
  assert.match(sim.headers.get('content-type'), /javascript/);

  for (const path of ['/nope.js', '/%2e%2e/server.js', '/..%2fpackage.json', '/public/sim.js', '/sim.js/../../package.json']) {
    assert.equal((await get(path)).status, 404, path);
  }
  assert.equal((await fetch(`http://127.0.0.1:${port}/sim.js`, { method: 'POST' })).status, 404);
});

test('static files send an ETag and answer 304 when the client already has the same version', async (t) => {
  const { port } = await withServer(t);
  const first = await fetch(`http://127.0.0.1:${port}/sim.js`);
  const etag = first.headers.get('etag');
  assert.equal(first.status, 200);
  assert.match(etag, /^W\/"\d+-\d+"$/);
  assert.equal(first.headers.get('cache-control'), 'no-cache');

  const hit = await fetch(`http://127.0.0.1:${port}/sim.js`, { headers: { 'if-none-match': etag } });
  assert.equal(hit.status, 304);
  assert.equal(await hit.text(), '');

  const miss = await fetch(`http://127.0.0.1:${port}/sim.js`, { headers: { 'if-none-match': 'W/"0-0"' } });
  assert.equal(miss.status, 200);
  assert.equal(await miss.text(), await first.text());
});

test('sprint accepts only true, survives held updates and is consumed once', async (t) => {
  let hero;
  const { port } = await withServer(t, { newGame(seed) {
    const g = createGame(seed);
    hero = g.heroes[AMBER_DART];
    return g;
  } });
  const a = await connect(port);
  a.send({ t: 'join', slot: AMBER_DART });
  await a.next((m) => m.t === 'joined');
  const input = async (seq, sprint) => {
    a.send({ t: 'input', seq, sprint });
    a.send({ t: 'input', seq, aim: 1 });
    return (await a.next((m) => isState(m) && m.acks[AMBER_DART] === seq)).s.heroes[AMBER_DART];
  };
  assert.equal((await input(1, 1)).sprintCd, 0);
  assert.equal((await input(2, 'true')).sprintCd, 0);
  const active = await input(3, true);
  assert.ok(active.sprint > 0 && active.sprintCd > active.sprint);
  hero.sprint = hero.sprintCd = 0;
  assert.equal((await input(4, false)).sprintCd, 0);

  // Whether an intervening tick consumes the order or pause clears it, it must not fire on resume.
  hero.sprintCd = 1;
  a.send({ t: 'input', seq: 5, sprint: true });
  a.send({ t: 'pause' });
  await a.next((m) => isState(m) && m.paused);
  hero.sprintCd = 0;
  a.send({ t: 'pause' });
  const resumed = await a.next((m) => isState(m) && !m.paused);
  assert.equal(resumed.s.heroes[AMBER_DART].sprintCd, 0);
});

test('draft inputs are strictly typed, survive held updates, and apply for one tick only', async (t) => {
  let hero;
  const choices = ['thorns', 'pierce', 'overcharge'];
  const { port } = await withServer(t, { newGame(seed) {
    const g = createGame(seed);
    hero = g.heroes[AMBER_DART];
    hero.draft = { choices, rerolls: 1 };
    return g;
  } });
  const a = await connect(port);
  a.send({ t: 'join', slot: AMBER_DART });
  await a.next((m) => m.t === 'joined');
  const input = async (seq, fields) => {
    a.send({ t: 'input', seq, ...fields });
    a.send({ t: 'input', seq, aim: 1 });
    return (await a.next((m) => isState(m) && m.acks[AMBER_DART] >= seq)).s.heroes[AMBER_DART];
  };
  for (const [i, pick] of ['0', false, -1, 1.5, 3].entries()) {
    assert.deepEqual((await input(i + 1, { pick, reroll: 1 })).draft, { choices, rerolls: 1 });
  }
  const rolled = (await input(6, { reroll: true })).draft;
  assert.equal(rolled.rerolls, 0);
  assert.ok(rolled.choices.every((id) => !choices.includes(id)));
  hero.draft.rerolls = 1;
  assert.equal((await input(7, {})).draft.rerolls, 1);
  const picked = await input(8, { pick: 2 });
  assert.deepEqual(picked.relics, [rolled.choices[2]]);
  assert.equal(picked.draft, null);
  hero.draft = { choices, rerolls: 1 };
  assert.deepEqual((await input(9, {})).draft, hero.draft);
  assert.deepEqual((await input(10, { pick: 0 })).relics, [...picked.relics, 'thorns']);

  hero.relics = ['thorns', 'capacitor', 'pierce', 'overcharge', 'swiftstep'];
  hero.draft = { choices: ['rapidbolt'], rerolls: 0 };
  hero.pendingDrafts = 1;
  const queued = await input(11, { pendingDrafts: 100, relics: [], mastery: true });
  assert.equal(queued.pendingDrafts, 1);
  const mastery = await input(12, { pick: 0 });
  assert.equal(mastery.relics.length, 6);
  assert.ok(!('pendingDrafts' in mastery));
  assert.deepEqual(mastery.draft, { choices: ['empower', 'scrap', 'mend_ember'], rerolls: 0, mastery: true });
  assert.deepEqual((await input(13, { reroll: true })).draft, mastery.draft);
  const cache = await input(14, { pick: 1 });
  assert.equal(cache.stats.scrap, mastery.stats.scrap + 45);
  assert.equal(cache.draft, null);
  await a.close();
});

test('a newcomer sees an empty lobby and no match running', async (t) => {
  const { port } = await withServer(t);
  const c = await connect(port);
  const lobby = await c.first(isLobby, 'the lobby');
  assert.deepEqual(lobby.humans, Array(15).fill(false));
  assert.equal(lobby.running, false);
  await c.close();
});

test('two players take different heroes; a taken hero is refused', async (t) => {
  const { port } = await withServer(t);
  const a = await connect(port), b = await connect(port);
  a.send({ t: 'join', slot: AMBER_DART });
  assert.equal((await a.next((m) => m.t === 'joined', 'joined')).slot, AMBER_DART);

  b.send({ t: 'join', slot: AMBER_DART });
  assert.equal((await b.next((m) => m.t === 'denied', 'denied')).why, 'taken');
  b.send({ t: 'join', slot: AZURE_DART });
  assert.equal((await b.next((m) => m.t === 'joined', 'joined')).slot, AZURE_DART);

  const state = await b.next(isState, 'a state');
  assert.equal(state.humans[AMBER_DART], true);
  assert.equal(state.humans[AZURE_DART], true);
  assert.equal(state.humans.filter(Boolean).length, 2);

  a.send({ t: 'join', slot: 2 });
  assert.equal((await a.next((m) => m.t === 'denied', 'denied')).why, 'seated', 'one hero per connection');
  await a.close();
  await b.close();
});

test('input drives the sender\'s hero and nobody else\'s', async (t) => {
  const { port } = await withServer(t);
  const a = await connect(port), b = await connect(port), watcher = await connect(port);
  a.send({ t: 'join', slot: AMBER_DART });
  b.send({ t: 'join', slot: AZURE_DART });
  await b.next((m) => m.t === 'joined', 'joined');

  watcher.send({ t: 'input', mx: -1, my: -1, fire: true }); // not seated: must be ignored
  const before = (await a.next(isState, 'a state')).s;
  a.send({ t: 'input', mx: 1, my: 0, aim: 0, fire: false, use: false });
  const after = (await a.next(stateAfter(before.t + 0.5), 'half a second of play')).s;

  const dt = after.t - before.t;
  const moved = after.heroes[AMBER_DART].x - before.heroes[AMBER_DART].x;
  assert.ok(moved > HEROES.dart.speed * (dt - 0.25) && moved <= HEROES.dart.speed * dt + 1, `moved ${moved} in ${dt}s`);
  assert.equal(after.heroes[AMBER_DART].y, before.heroes[AMBER_DART].y);
  assert.equal(after.heroes[AZURE_DART].x, before.heroes[AZURE_DART].x, 'the other human did not move');
  assert.equal(after.heroes[AZURE_DART].y, before.heroes[AZURE_DART].y);
  await Promise.all([a.close(), b.close(), watcher.close()]);
});

test('malformed and hostile messages are ignored and the match carries on', async (t) => {
  const { port } = await withServer(t);
  const a = await connect(port), vandal = await connect(port);
  a.send({ t: 'join', slot: AMBER_DART });
  await a.next((m) => m.t === 'joined', 'joined');

  for (const junk of [
    'not json', '[]', 'null', '42', '{"t":"join"}', '{"t":"join","slot":99}', '{"t":"join","slot":"1"}', '{"t":"join","slot":1.5}',
    '{"t":"restart"}', '{"t":"__proto__"}',
  ]) vandal.send(junk);
  a.send('{"t":"input","mx":"x","my":1e999,"aim":null,"fire":"yes","q":1,"build":{"type":"constructor","cx":1e99,"cy":null},"remove":"all"}');
  a.send('{"t":"input","mx":5,"my":-5,"build":{"type":"wall","cx":-3,"cy":2.5}}');
  vandal.send('x'.repeat(5000)); // over the size cap: the server drops this connection

  const s0 = (await a.next(isState, 'a state')).s;
  const s1 = (await a.next(stateAfter(s0.t + 0.3), 'the match to carry on')).s;
  const me = s1.heroes[AMBER_DART];
  assert.ok([me.x, me.y, me.aim, me.hp].every(Number.isFinite));
  assert.ok(s1.structs.every((st) => Number.isInteger(st.cx) && st.cx >= 0 && Number.isInteger(st.cy)), 'nothing got built from the junk');
  assert.ok(s1.teams.every((T) => Number.isInteger(T.scrap)));

  const fresh = await connect(port);
  assert.equal((await fresh.first(isLobby, 'the lobby')).running, true, 'the server still accepts players');
  await Promise.all([a.close(), fresh.close()]);
});

test('bots build on every team, including one with a human on it', async (t) => {
  const rich = (seed) => { const g = createGame(seed); for (const T of g.teams) T.scrap = 100; return g; }; // enough to build and keep the human's reserve
  const { port } = await withServer(t, { newGame: rich });
  const a = await connect(port);
  a.send({ t: 'join', slot: AMBER_DART });
  const { s } = await a.next(stateAfter(2), 'two seconds of play');
  for (const team of [0, 1, 2]) assert.ok(s.structs.some((st) => st.team === team && st.ttl === 0), `team ${team} built`);
  await a.close();
});

test('a player who leaves hands their hero to a bot; the last one out ends the match', async (t) => {
  const { port } = await withServer(t, { grace: 0.05 });
  const a = await connect(port), b = await connect(port);
  a.send({ t: 'join', slot: AMBER_DART });
  b.send({ t: 'join', slot: AZURE_DART });
  await b.next((m) => m.t === 'joined', 'joined');
  await a.close();

  const lobby = await b.next((m) => m.t === 'lobby' && !m.humans[AMBER_DART], 'the lobby to update');
  assert.equal(lobby.humans[AZURE_DART], true);
  const s0 = (await b.next(isState, 'a state')).s;
  const s1 = (await b.next(stateAfter(s0.t + 1), 'a second of play')).s;
  const bot = (s) => s.heroes[AMBER_DART];
  assert.ok(Math.hypot(bot(s1).x - bot(s0).x, bot(s1).y - bot(s0).y) > 50, 'the abandoned hero is now walking about on its own');

  await b.close();
  const c = await connect(port);
  await c.first((m) => isLobby(m) && !m.running, 'the match to end'); // times out if the match is still running
  await c.close();
});

test('"Play again" starts a fresh match, but only once the match is over', async (t) => {
  let made = 0;
  const { port } = await withServer(t, {
    newGame(seed) {
      const g = createGame(seed);
      if (made++ === 0) g.teams[1].ember.hp = g.teams[2].ember.hp = 0; // the first match ends on its first tick
      return g;
    },
  });
  const a = await connect(port);
  a.send({ t: 'join', slot: AMBER_DART });
  const over = await a.next((m) => m.t === 'state' && m.s.phase === 'over', 'the match to end');
  assert.equal(over.s.winner, 0);

  a.send({ t: 'restart' });
  const fresh = await a.next((m) => m.t === 'state' && m.s.phase === 'day', 'a fresh match');
  assert.equal(fresh.humans[AMBER_DART], true, 'players keep their heroes');
  assert.equal(made, 2);

  a.send({ t: 'restart' }); // mid-match: ignored
  await a.next(stateAfter(fresh.s.t + 0.3), 'play to continue');
  assert.equal(made, 2);
  await a.close();
});

// ---------------------------------------------------------------- playing over the internet

test('snapshots are compressed on the wire', async (t) => {
  const { port } = await withServer(t);
  // Without the WebSocket's own compression, as behind a proxy that strips it: the game must compress by itself.
  const ws = new WS(`ws://127.0.0.1:${port}`, { perMessageDeflate: false });
  t.after(() => ws.terminate());
  await new Promise((resolve) => ws.on('open', resolve));
  ws.send(JSON.stringify({ t: 'join', slot: AMBER_DART }));
  let chars = 0, states = 0, done;
  const feed = createUnpacker((m) => (chars += JSON.stringify(m).length, m.t === 'state' && ++states >= 60 && done()));
  await new Promise((resolve) => ((done = resolve), ws.on('message', (data) => feed(data))));
  const wire = ws._socket.bytesRead;
  assert.ok(wire < chars / 8, `${states} states of ${chars} characters took ${wire} bytes`);
});

test('each snapshot carries the server tick and the last input heard from every player', async (t) => {
  const { port } = await withServer(t);
  const a = await connect(port);
  a.send({ t: 'join', slot: AMBER_DART });
  const first = await a.next(isState, 'a state');
  assert.equal(first.acks.length, 15);
  assert.equal(first.acks[AMBER_DART], 0, 'nothing heard yet');
  a.send({ t: 'input', mx: 0, my: 0, seq: 41 });
  a.send({ t: 'input', mx: 0, my: 0, seq: 'x' }); // not a number: ignored
  const later = await a.next((m) => isState(m) && m.acks[AMBER_DART] === 41, 'the input to be acknowledged');
  assert.ok(Number.isInteger(later.n) && later.n > first.n, 'the tick count moves on');
  // A snapshot goes out each time the tick count passes an even number, stamped with the count as it then stands.
  // On a quiet machine that is every two ticks; a busy one runs several ticks before it sends, so only the bounds hold.
  let prev = later;
  for (let k = 0; k < 10; k++) {
    const next = await a.next(isState, 'the next state');
    assert.ok(next.n > prev.n, 'the tick count never stands still or runs back');
    prev = next;
  }
  assert.ok(prev.n - later.n >= 19, `never more than one snapshot for every second tick: 10 took ${prev.n - later.n} ticks`);
  await a.close();
});

test('a gun fires one volley for each shoot order, however they arrive, and never for a held trigger', async (t) => {
  const { port } = await withServer(t, {
    newGame(seed) {
      const g = createGame(seed);
      g.heroes[AMBER_DART].stun = 0.5; // it cannot fire at first
      return g;
    },
  });
  const a = await connect(port);
  const volleys = () => new Set(a.inbox.filter(isState).flatMap((m) => m.s.shots.filter((sh) => sh.owner === AMBER_DART).map((sh) => sh.id))).size;
  const play = async (seconds) => a.next(stateAfter(a.inbox.findLast(isState).s.t + seconds), `${seconds} s of play`);
  a.send({ t: 'join', slot: AMBER_DART });
  await a.next(isState, 'a state');

  for (let k = 0; k < 2; k++) a.send({ t: 'input', aim: 0, shoot: true });
  await play(1);
  assert.equal(volleys(), 0, 'orders given while it was stunned lapse: they do not go off when it recovers');

  a.send({ t: 'input', aim: 0, fire: true }); // a trigger held down, as clients once sent it
  await play(0.5);
  assert.equal(volleys(), 0, 'holding a trigger fires nothing');

  for (let k = 0; k < 3; k++) a.send({ t: 'input', aim: 0, shoot: true }); // three at once, as a jittery line bunches them
  await play(1);
  assert.equal(volleys(), 3, 'three orders, three shots, a cooldown apart');

  for (let k = 0; k < 8; k++) a.send({ t: 'input', aim: 0, shoot: true });
  await play(1.5);
  assert.equal(volleys(), 6, 'no more than three wait at once: a flood of orders does not bank shots');
  await a.close();
});

test('an input is marked done only once its build order has been tried, even when several arrive together', async (t) => {
  const cells = [];
  const { port } = await withServer(t, {
    newGame(seed) {
      const g = createGame(seed), me = g.heroes[AMBER_DART];
      for (const h of g.heroes) if (h.team === 0 && h !== me) h.out = true; // nobody else builds for Amber or spends its Scrap
      g.teams[0].scrap = 1000;
      const cx = Math.floor(me.x / CELL), cy = Math.floor(me.y / CELL);
      for (let dy = -6; dy <= 6 && cells.length < 6; dy++) for (let dx = -6; dx <= 6 && cells.length < 6; dx++) if (canBuild(g, AMBER_DART, 'wall', cx + dx, cy + dy) === null) cells.push({ cx: cx + dx, cy: cy + dy });
      return g;
    },
  });
  const a = await connect(port);
  a.send({ t: 'join', slot: AMBER_DART });
  await a.next(isState, 'a state');
  cells.forEach((c, k) => a.send({ t: 'input', mx: 0, my: 0, seq: k + 1, build: { type: 'wall', ...c } })); // six at once: they queue, one a tick
  await a.next((m) => isState(m) && m.done[AMBER_DART] === 6, 'all six to be done');
  const states = a.inbox.filter(isState);
  for (const m of states) {
    const standing = cells.filter((c) => m.s.structs.some((st) => st.cx === c.cx && st.cy === c.cy && st.type === 'wall')).length;
    assert.ok(standing >= m.done[AMBER_DART], `done to ${m.done[AMBER_DART]} with only ${standing} built`);
    assert.ok(m.acks[AMBER_DART] >= m.done[AMBER_DART], 'what is done has been heard');
  }
  assert.ok(states.some((m) => m.acks[AMBER_DART] > m.done[AMBER_DART]), 'the ack itself does not wait for the queue: movement prediction goes by it');
  assert.ok(states.every((m, k) => !k || m.done[AMBER_DART] >= states[k - 1].done[AMBER_DART]), 'and it never runs backwards');
  await a.close();
});

test('a match outlives a short loss of its last player, who gets their hero back', async (t) => {
  const { port } = await withServer(t, { grace: 5 });
  const a = await connect(port);
  a.send({ t: 'join', slot: AMBER_DART });
  const before = (await a.next(stateAfter(0.3), 'some play')).s;
  await a.close();

  const back = await connect(port);
  assert.equal((await back.first(isLobby, 'the lobby')).running, true, 'the match is still there');
  back.send({ t: 'join', slot: AMBER_DART });
  const after = (await back.next(isState, 'a state')).s;
  assert.ok(after.t > before.t, 'the same match, further on');
  await back.close();
});

test('a player whose line went dead takes their seat back with their key; nobody else can', async (t) => {
  const { port } = await withServer(t);
  const a = await connect(port);
  a.send({ t: 'join', slot: AMBER_DART, key: 'secret-a' });
  await a.next((m) => m.t === 'joined', 'joined');
  const dropped = new Promise((resolve) => a.ws.addEventListener('close', resolve));

  const thief = await connect(port);
  thief.send({ t: 'join', slot: AMBER_DART, key: 'a-guess' });
  assert.equal((await thief.next((m) => m.t === 'denied', 'a refusal')).why, 'taken');
  thief.send({ t: 'join', slot: AMBER_DART });
  assert.equal((await thief.next((m) => m.t === 'denied', 'a refusal')).why, 'taken', 'no key is not a key');

  const again = await connect(port); // the same player on a new connection, the old one not yet known to be dead
  again.send({ t: 'join', slot: AMBER_DART, key: 'secret-a' });
  assert.equal((await again.next((m) => m.t === 'joined', 'joined')).slot, AMBER_DART);
  await dropped; // the old connection is closed
  await thief.next(isState, 'play to go on');
  assert.ok(thief.inbox.filter(isLobby).every((m) => m.humans[AMBER_DART]), 'the seat never fell to a bot');
  await Promise.all([thief.close(), again.close()]);
});

test('a connection that has gone silent is dropped', async (t) => {
  const { port } = await withServer(t, { beat: 100 });
  // A bare socket that completes the WebSocket handshake and then never answers a ping.
  const sock = net.connect(port, '127.0.0.1');
  t.after(() => sock.destroy());
  sock.on('error', () => {});
  sock.resume(); // read and discard, or the close would never be noticed
  const started = performance.now();
  sock.write('GET / HTTP/1.1\r\nHost: 127.0.0.1\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\nSec-WebSocket-Version: 13\r\n\r\n');
  await new Promise((resolve, reject) => {
    sock.on('close', resolve);
    setTimeout(() => reject(new Error('still connected after 2 s')), 2000).unref();
  });
  assert.ok(performance.now() - started >= 90, 'not before it had a chance to answer');
});

test('an aim far beyond a full turn is wrapped to the same bearing', async (t) => {
  const { port } = await withServer(t);
  const a = await connect(port);
  a.send({ t: 'join', slot: AMBER_DART });
  await a.next((m) => m.t === 'joined', 'joined');
  const big = 2 ** 52 + 7;
  const before = (await a.next(isState, 'a state')).s;
  a.send({ t: 'input', aim: big });
  const { aim } = (await a.next(stateAfter(before.t + 0.2), 'the aim to land')).s.heroes[AMBER_DART];
  assert.ok(Math.abs(aim) <= Math.PI + 0.01, `aim ${aim}`);
  assert.ok(Math.abs(Math.sin(aim) - Math.sin(big)) < 0.01 && Math.abs(Math.cos(aim) - Math.cos(big)) < 0.01, 'same bearing');
  await a.close();
});

test('a page from another site cannot open a connection; the game\'s own page can', async (t) => {
  const { port } = await withServer(t);
  const opens = (origin) => new Promise((resolve) => {
    const ws = new WS(`ws://127.0.0.1:${port}`, { origin });
    ws.on('open', () => (ws.close(), resolve(true)));
    ws.on('error', () => resolve(false));
  });
  assert.equal(await opens('https://evil.example'), false);
  assert.equal(await opens('null'), false);
  assert.equal(await opens(`http://127.0.0.1:${port}`), true);
});

test('a site whose name is pointed at this computer is refused; its addresses and own names are not', async (t) => {
  const { port } = await withServer(t);
  const page = (host) => new Promise((resolve, reject) =>
    http.get({ port, host: '127.0.0.1', path: '/', headers: { host } }, (res) => (res.resume(), resolve(res.statusCode))).on('error', reject));
  // A rebound page's socket names the site both as Host and as Origin, so the Origin check alone lets it in.
  const opens = (host, options = {}) => new Promise((resolve) => {
    const ws = new WS(`ws://127.0.0.1:${port}`, { origin: `http://${host}`, headers: { host }, ...options });
    ws.on('open', () => (ws.close(), resolve(true)));
    ws.on('error', () => resolve(false));
  });
  for (const host of [`evil.example:${port}`, `127.0.0.1.evil.example:${port}`, `${hostname()}.evil.example`]) {
    assert.equal(await page(host), 403, host);
    assert.equal(await opens(host), false, host);
  }
  for (const host of [`localhost:${port}`, `127.0.0.1:${port}`, `[::1]:${port}`, `192.168.1.20:${port}`, `${hostname()}:${port}`, `${hostname()}.local:${port}`]) {
    assert.equal(await page(host), 200, host);
    assert.equal(await opens(host), true, host);
  }
});

test('a public host serves any name', async (t) => {
  const { port } = await withServer(t, { anyHost: true });
  const ws = new WS(`ws://127.0.0.1:${port}`, { origin: 'https://emberhold.example', headers: { host: 'emberhold.example' } });
  assert.equal(await new Promise((resolve) => (ws.on('open', () => (ws.close(), resolve(true))), ws.on('error', () => resolve(false)))), true);
});

test('a full server turns newcomers away; a flooding connection is cut off', async (t) => {
  const { port } = await withServer(t, { maxClients: 2 });
  const a = await connect(port), b = await connect(port);
  const extra = new WebSocket(`ws://127.0.0.1:${port}`);
  const closed = await new Promise((resolve) => extra.addEventListener('close', resolve));
  assert.equal(closed.code, 1013);

  a.send({ t: 'join', slot: AMBER_DART });
  await a.next((m) => m.t === 'joined', 'joined');
  const cut = new Promise((resolve) => b.ws.addEventListener('close', resolve));
  for (let k = 0; k < 1500; k++) b.send({ t: 'input', mx: 1, my: 0 });
  await cut;
  await a.next(isState, 'the match to carry on');
  await a.close();
});

test('the simulated-lag option holds messages back each way and keeps their order', async (t) => {
  const { port } = await withServer(t, { lag: 200, jitter: 30 });
  const a = await connect(port);
  const sent = performance.now();
  a.send({ t: 'join', slot: AMBER_DART });
  await a.next((m) => m.t === 'joined', 'joined');
  assert.ok(performance.now() - sent >= 190, `the reply took ${performance.now() - sent} ms`);
  await a.next(stateAfter(0.5), 'some play');
  const ticks = a.inbox.filter(isState).map((m) => m.n);
  assert.deepEqual(ticks, [...ticks].sort((x, y) => x - y));
  await a.close();
});

test('whoever starts the match picks endless mode, and it survives Play again', async (t) => {
  const { port } = await withServer(t, { newGame: (seed) => { const g = createGame(seed); for (const T of g.teams) T.ember.hp = 0; return g; } });
  const a = await connect(port);
  await a.first(isLobby, 'the lobby');
  a.send({ t: 'join', slot: 0, key: 'k', endless: true });
  const over = await a.next((m) => m.t === 'state' && m.s.phase === 'over', 'the match to end');
  assert.equal(over.s.endless, true);
  assert.equal((await a.first((m) => isLobby(m) && m.running, 'the lobby')).endless, true);
  a.send({ t: 'restart' });
  assert.equal((await a.next((m) => m.t === 'state' && m.s.t < over.s.t + 1 && m.s !== over.s && m.n > over.n, 'a fresh match')).s.endless, true);
  await a.close();

  const other = await withServer(t);
  const b = await connect(other.port);
  await b.first(isLobby, 'the lobby');
  b.send({ t: 'join', slot: 0, key: 'k', endless: 'yes' });
  assert.equal((await b.next(isState, 'a state')).s.endless, false, 'only a plain true turns it on');
  await b.close();
});

test('bots on a team with a human leave them the Scrap reserve; a team of bots spends it all', async (t) => {
  const { port } = await withServer(t, { newGame: (seed) => Object.assign(createGame(seed), { wrecks: [] }) }); // nothing to scavenge: 60 Scrap a team, for good
  const a = await connect(port);
  a.send({ t: 'join', slot: AMBER_DART });
  const { s } = await a.next(stateAfter(1.5), 'a second and a half of play');
  assert.deepEqual([s.teams[0].scrap, s.structs.filter((st) => st.team === 0).length], [60, 0], 'the bot Cog beside a human builds nothing: a Turret would leave 30');
  assert.deepEqual([s.teams[1].scrap, s.structs.filter((st) => st.team === 1).length], [0, 2], 'the all-bot team has spent the lot on two Turrets');
  await a.close();
});

test('a ping reaches the caller\'s team in the match, and a word the game does not know is dropped', async (t) => {
  const { port } = await withServer(t);
  const a = await connect(port);
  a.send({ t: 'join', slot: AMBER_DART });
  await a.next((m) => m.t === 'joined', 'joined');
  const heard = (seq) => a.next((m) => isState(m) && m.acks[AMBER_DART] >= seq, `input ${seq} to be acted on`);
  a.send({ t: 'input', seq: 1, ping: 'nuke' });
  assert.ok((await heard(1)).s.teams.every((T) => !('ping' in T)), 'not a call: no team has one');
  a.send({ t: 'input', seq: 2, ping: 'raid' });
  const { s } = await heard(2);
  assert.equal(s.teams[0].ping.kind, 'raid');
  assert.ok(!('ping' in s.teams[1]) && !('ping' in s.teams[2]), 'only the caller\'s team');
  await a.close();
});

test('Citadel rejects other teams before and after creation and keeps the daily challenge on restart', async (t) => {
  const seeds = [];
  let game;
  const { port } = await withServer(t, { newGame(seed, opts) {
    seeds.push(seed);
    return game = createGame(seed, opts);
  } });
  const a = await connect(port), b = await connect(port);
  const mode = { citadel: true, daily: '2026-12-18', stake: 5, endless: true };
  b.send({ t: 'join', slot: AZURE_DART, ...mode });
  assert.equal((await b.next((m) => m.t === 'denied')).why, 'out');
  assert.deepEqual(seeds, []);
  a.send({ t: 'join', slot: AMBER_DART, ...mode });
  const lobby = await a.next((m) => isLobby(m) && m.running);
  assert.deepEqual(lobby.out, [false, true, true]);
  for (const key in mode) assert.equal(lobby[key], mode[key]);
  b.send({ t: 'join', slot: AZURE_DART, citadel: false });
  assert.equal((await b.next((m) => m.t === 'denied')).why, 'out');
  game.teams[0].ember.hp = 0;
  await a.next((m) => isState(m) && m.s.phase === 'over');
  a.send({ t: 'restart' });
  const fresh = await a.next((m) => isState(m) && m.s.phase === 'day');
  for (const key in mode) assert.equal(fresh.s[key], mode[key]);
  assert.deepEqual(seeds, [dailySeed(mode.daily), dailySeed(mode.daily)]);
  assert.equal(fresh.paused, false);
  assert.equal(fresh.s.teams[1].alive, false);
});

test('malformed daily, stake and Citadel options fall back to standard mode', async (t) => {
  for (const stake of [-1, 6, 1.5, '3']) {
    const { port } = await withServer(t, { seed: 37 });
    const c = await connect(port);
    c.send({ t: 'join', slot: AZURE_DART, citadel: 'true', stake, daily: stake === 6 ? ['2026-12-18'] : '2026-1-8' });
    const { s } = await c.next(isState);
    assert.equal(s.daily, '');
    assert.equal(s.stake, 0);
    assert.equal(s.citadel, false);
    assert.equal(s.mood, 37 % 3);
    await c.close();
  }
});

test('solo pause freezes ticks while heartbeats continue, toggles and clears on a second human', async (t) => {
  const { port } = await withServer(t);
  const a = await connect(port), b = await connect(port);
  a.send({ t: 'join', slot: AMBER_DART });
  const first = await a.next(isState);
  b.send({ t: 'pause' }); // unseated
  assert.equal((await a.next((m) => isState(m) && m.n > first.n)).paused, false);
  const pause = async () => {
    a.send({ t: 'pause' });
    await a.next((m) => isLobby(m) && m.paused);
    return a.next((m) => isState(m) && m.paused);
  };
  const frozen = await pause();
  const next = await a.next(isState);
  assert.equal(next.n, frozen.n);
  assert.deepEqual(next.s, frozen.s);
  a.send({ t: 'pause' });
  const resumed = await a.next((m) => isState(m) && !m.paused);
  assert.ok(resumed.n > frozen.n && resumed.s.t > frozen.s.t);
  const again = await pause();
  b.send({ t: 'join', slot: AZURE_DART });
  const joined = await a.next((m) => isLobby(m) && m.humans[AZURE_DART]);
  assert.equal(joined.paused, false);
  a.send({ t: 'pause' }); // no multiplayer pause
  const moving = await a.next((m) => isState(m) && m.n > again.n + 3);
  assert.equal(moving.paused, false);
  assert.ok(moving.s.t > again.s.t);
});

test('solo pause clears stale held input and queued shots, and disconnecting while paused unpauses the match', async (t) => {
  const { port } = await withServer(t);
  const a = await connect(port);
  a.send({ t: 'join', slot: AMBER_DART });
  await a.next((m) => m.t === 'joined', 'joined');
  a.send({ t: 'input', seq: 1, mx: 1, my: 0, shoot: true });
  const before = (await a.next((m) => isState(m) && m.acks[AMBER_DART] >= 1)).s;
  const x0 = before.heroes[AMBER_DART].x;
  a.send({ t: 'pause' });
  await a.next((m) => isLobby(m) && m.paused);
  const pausedState = (await a.next((m) => isState(m) && m.paused)).s;
  const shotsBefore = pausedState.shots.length;
  const xPaused = pausedState.heroes[AMBER_DART].x;
  assert.ok(xPaused >= x0);
  a.send({ t: 'pause' });
  const resumed = (await a.next((m) => isState(m) && !m.paused)).s;
  assert.equal(resumed.heroes[AMBER_DART].x, xPaused, 'stale held mx was cleared on pause');
  assert.ok(resumed.shots.length <= shotsBefore, 'queued shots were cleared on pause');

  // Re-pause then disconnect: lobby clears paused so the next solo player joins a running match.
  a.send({ t: 'pause' });
  await a.next((m) => isLobby(m) && m.paused);
  await a.close();
  const b = await connect(port);
  const lobby = await b.next((m) => isLobby(m) && !m.paused, 'lobby unpaused after disconnect');
  assert.equal(lobby.paused, false);
  b.send({ t: 'join', slot: AMBER_DART });
  const first = await b.next(isState);
  assert.equal(first.paused, false);
  await b.close();
});

test('skipDay starts night immediately when solo, requires unanimous vote in multiplayer, and clears on night or disconnect', async (t) => {
  const { port } = await withServer(t);
  const a = await connect(port), b = await connect(port);
  a.send({ t: 'join', slot: AMBER_DART });
  await a.next((m) => m.t === 'joined', 'a joined');
  a.send({ t: 'pause' });
  await a.next((m) => isState(m) && m.paused);
  a.send({ t: 'skipDay' }); // ignored while paused
  const stillPaused = await a.next((m) => isState(m) && m.paused);
  assert.equal(stillPaused.s.phase, 'day');
  a.send({ t: 'pause' });
  await a.next((m) => isState(m) && !m.paused);
  a.send({ t: 'skipDay' }); // solo: immediate nightfall
  const night = await a.next((m) => isState(m) && m.s.phase === 'night');
  assert.deepEqual([night.s.wave, night.s.timer, night.skip], [1, 0, [0, 1]]);
  a.send({ t: 'skipDay' }); // ignored during night
  const stillNight = await a.next((m) => isState(m) && m.n > night.n);
  assert.deepEqual([stillNight.s.phase, stillNight.skip], ['night', [0, 1]]);
  await a.close();

  const mp = await withServer(t);
  const p1 = await connect(mp.port), p2 = await connect(mp.port);
  p1.send({ t: 'join', slot: AMBER_DART });
  await p1.next((m) => m.t === 'joined');
  p2.send({ t: 'join', slot: AZURE_DART });
  await p2.next((m) => m.t === 'joined');
  p1.send({ t: 'skipDay' });
  const voted = await p1.next((m) => isState(m) && m.skip?.[0] === 1);
  assert.deepEqual([voted.s.phase, voted.skip], ['day', [1, 2]]);
  p1.send({ t: 'skipDay' }); // toggle off
  assert.deepEqual((await p1.next((m) => isState(m) && m.skip?.[0] === 0)).skip, [0, 2]);
  p1.send({ t: 'skipDay' });
  await p1.next((m) => isState(m) && m.skip?.[0] === 1);
  await p2.close(); // remaining player's vote is now unanimous
  const started = await p1.next((m) => isState(m) && m.s.phase === 'night');
  assert.deepEqual([started.s.wave, started.skip], [1, [0, 1]]);
  await p1.close();
});

test('leave ends a solo match immediately for a new mode, and in multiplayer hands the hero to a bot and resolves skip votes', async (t) => {
  const { port } = await withServer(t);
  const a = await connect(port);
  a.send({ t: 'join', slot: AMBER_DART, citadel: true });
  await a.next((m) => m.t === 'joined', 'solo joined');
  a.send({ t: 'leave' });
  await a.next((m) => m.t === 'left', 'solo left');
  const idle = await a.next((m) => isLobby(m) && !m.running, 'solo match discarded immediately');
  assert.equal(idle.paused, false);
  a.send({ t: 'join', slot: AZURE_DART, endless: true });
  await a.next((m) => m.t === 'joined' && m.slot === AZURE_DART, 'immediately rejoined new mode');
  const state = await a.next(isState);
  assert.deepEqual([state.s.citadel, state.s.endless], [false, true]);
  await a.close();

  const mp = await withServer(t);
  const p1 = await connect(mp.port), p2 = await connect(mp.port);
  p1.send({ t: 'join', slot: AMBER_DART });
  await p1.next((m) => m.t === 'joined');
  p2.send({ t: 'join', slot: AZURE_DART });
  await p2.next((m) => m.t === 'joined');
  p1.send({ t: 'skipDay' });
  await p1.next((m) => isState(m) && m.skip?.[0] === 1 && m.skip?.[1] === 2);
  p2.send({ t: 'leave' });
  await p2.next((m) => m.t === 'left', 'p2 left');
  const botTakeover = await p1.next((m) => isLobby(m) && m.running && !m.humans[AZURE_DART], 'match stays running with bot takeover');
  assert.equal(botTakeover.humans[AMBER_DART], true);
  const started = await p1.next((m) => isState(m) && m.s.phase === 'night', 'remaining player skip vote starts night');
  assert.deepEqual([started.s.wave, started.skip], [1, [0, 1]]);
  await p1.close();
});
