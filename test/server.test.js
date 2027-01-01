import { test } from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import http from 'node:http';
import { hostname, tmpdir } from 'node:os';
import { join } from 'node:path';
import { mkdtemp, rm, readFile, readdir, writeFile } from 'node:fs/promises';
import { DeflateRaw } from 'node:zlib';
import WS from 'ws';
import { startServer } from '../server.js';
import { createUnpacker } from '../public/net.js';
import { createGame, step, dailySeed, canBuild, heroDef, CELL, HEROES, TEAM_SIZE, ARENA, WORLD, PINGS } from '../public/sim.js';
import { parseReplay, createReplayPlayer } from '../public/replay.js';
import { encodeForge } from '../public/challenge-forge.js';

const AMBER_DART = 1, AZURE_DART = TEAM_SIZE + 1;

/** A WebSocket client that remembers what it was sent and can wait for a particular message. */
async function connect(port, headers = {}) {
  const ws = new WebSocket(`ws://127.0.0.1:${port}`, { headers });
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
    close: () => new Promise((resolve) => (ws.readyState === WebSocket.CLOSED ? resolve() : ws.addEventListener('close', resolve), ws.close())), // the server may have dropped it first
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

test('a film is served whole or by byte range, as Safari asks for it', async (t) => {
  const { port } = await withServer(t);
  const get = (range) => fetch(`http://127.0.0.1:${port}/nightfall.mp4`, { headers: range ? { range } : {} });
  const whole = await get(), body = Buffer.from(await whole.arrayBuffer()), size = body.length;
  assert.equal(whole.status, 200);
  assert.equal(whole.headers.get('content-type'), 'video/mp4');
  for (const [range, start, end] of [['bytes=0-1', 0, 1], ['bytes=100-', 100, size - 1], ['bytes=-10', size - 10, size - 1], [`bytes=5-${size + 9}`, 5, size - 1]]) {
    const part = await get(range);
    assert.equal(part.status, 206, range);
    assert.equal(part.headers.get('content-range'), `bytes ${start}-${end}/${size}`);
    assert.ok(body.subarray(start, end + 1).equals(Buffer.from(await part.arrayBuffer())), range);
  }
  assert.equal((await get(`bytes=${size}-`)).status, 416);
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

test('a returning player is told when their match is gone, and is never started a new one', async (t) => {
  const first = await withServer(t, { grace: 0.5 });
  const a = await connect(first.port);
  a.send({ t: 'join', slot: AMBER_DART, key: 'a' });
  const seated = (m) => isLobby(m) && m.humans[AMBER_DART];
  const { match } = await a.next(seated, 'the lobby of the running match');
  assert.ok(match, 'the lobby names the match');
  a.send({ t: 'createRoom', key: 'a', name: 'Den' });
  const { code } = (await a.next((m) => m.t === 'roomJoined', 'the room')).room;
  a.send({ t: 'join', slot: AMBER_DART });
  const inRoom = (await a.next(seated, 'the lobby of the room\'s match')).match;
  assert.notEqual(inRoom, match, 'another match, another name');
  const friend = await connect(first.port);
  friend.send({ t: 'joinRoom', code, key: 'f' });
  await friend.next((m) => m.t === 'roomJoined', 'the room');

  // Dropped and back at once: the same match goes on.
  await a.close();
  const back = await connect(first.port);
  back.send({ t: 'join', slot: AMBER_DART, key: 'a', code, match: inRoom });
  await back.next((m) => m.t === 'joined', 'the seat back');

  // Away for longer than the grace: the room stands, the match does not.
  await back.close();
  await friend.next((m) => isLobby(m) && !m.running, 'the end of the empty match');
  const late = await connect(first.port);
  late.send({ t: 'join', slot: AMBER_DART, key: 'a', code, match: inRoom });
  assert.equal((await late.next((m) => m.t === 'denied', 'a refusal')).why, 'ended');
  assert.equal(late.inbox.filter(isLobby).at(-1).running, false, 'and nothing was started');
  late.send({ t: 'join', slot: AMBER_DART });
  await late.next((m) => m.t === 'joined', 'a seat, once asked for');
  await Promise.all([late.close(), friend.close()]);
  await first.close();

  // A new server knows neither the match nor the room.
  const { port } = await withServer(t);
  const again = await connect(port);
  for (const extra of [{ match }, { match: inRoom, code }]) {
    again.send({ t: 'join', slot: AMBER_DART, key: 'a', ...extra });
    assert.equal((await again.next((m) => m.t === 'denied', 'a refusal')).why, 'restarted');
  }
  assert.ok(again.inbox.filter(isLobby).every((m) => !m.running), 'and nothing was started');
  await again.close();
});

test('updates do not pile up behind a compressor that has fallen behind: a player gets the newest, not a queue of old ones', async (t) => {
  const { port } = await withServer(t);
  const a = await connect(port);
  a.send({ t: 'join', slot: AMBER_DART });
  await a.next(isState, 'play');
  // The compressor stalls, as on a host with no processor time to spare: each piece of work waits until it is let go.
  const { _transform } = DeflateRaw.prototype, held = [];
  let stalled = true;
  t.mock.method(DeflateRaw.prototype, '_transform', function (...args) {
    const work = () => _transform.apply(this, args);
    if (stalled) held.push(work);
    else work();
  });
  await new Promise((resolve) => setTimeout(resolve, 600)); // about 18 updates' time
  const got = a.inbox.filter(isState).length;
  stalled = false;
  held.forEach((work) => work());
  await a.next(isState, 'the updates to go on');
  await new Promise((resolve) => setTimeout(resolve, 60));
  assert.ok(a.inbox.filter(isState).length - got < 8, `${a.inbox.filter(isState).length - got} updates came at once after the stall`);
  await a.close();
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

test('a player whose dead line still holds their seat gets it back in the next match', async (t) => {
  let first;
  const { port } = await withServer(t, {
    newGame(seed) {
      const g = createGame(seed);
      first ??= g;
      return g;
    },
  });
  const a = await connect(port), b = await connect(port);
  a.send({ t: 'join', slot: AMBER_DART, key: 'a' });
  const { match } = await a.next((m) => isLobby(m) && m.humans[AMBER_DART], 'the first match');
  b.send({ t: 'join', slot: 0, key: 'b' });
  await b.next((m) => m.t === 'joined', 'their seat');
  first.teams[1].ember.hp = first.teams[2].ember.hp = 0; // with both in it, or the second would start the next match
  await b.next((m) => isState(m) && m.s.phase === 'over', 'the match to end');
  b.send({ t: 'restart' });
  await b.next((m) => isLobby(m) && m.running && m.match !== match, 'the next match');

  const again = await connect(port); // the same player, the old connection not yet known to be dead
  again.send({ t: 'join', slot: AMBER_DART, key: 'a', match });
  assert.equal((await again.next((m) => m.t === 'joined' || m.t === 'denied', 'an answer')).t, 'joined');
  await Promise.all([again.close(), b.close()]);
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

test('a full address is refused until a connection closes, independently of the server limit', async (t) => {
  const { port } = await withServer(t, { maxPerIp: 1, trustProxy: true });
  const a = await connect(port), other = await connect(port, { 'cf-connecting-ip': '192.0.2.1' });
  await other.first(isLobby);
  const extra = new WebSocket(`ws://127.0.0.1:${port}`);
  const closed = await new Promise(resolve => extra.addEventListener('close', resolve));
  assert.deepEqual([closed.code, closed.reason], [1013, 'full']);
  await a.close();
  const replacement = await connect(port);
  await replacement.first(isLobby);
  await Promise.all([replacement.close(), other.close()]);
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
  const expected = { ...mode, endless: false };
  b.send({ t: 'join', slot: AZURE_DART, ...mode });
  assert.equal((await b.next((m) => m.t === 'denied')).why, 'out');
  assert.deepEqual(seeds, []);
  a.send({ t: 'join', slot: AMBER_DART, ...mode });
  const lobby = await a.next((m) => isLobby(m) && m.running);
  assert.deepEqual(lobby.out, [false, true, true]);
  for (const key in expected) assert.equal(lobby[key], expected[key]);
  b.send({ t: 'join', slot: AZURE_DART, citadel: false });
  assert.equal((await b.next((m) => m.t === 'denied')).why, 'out');
  game.teams[0].ember.hp = 0;
  await a.next((m) => isState(m) && m.s.phase === 'over');
  a.send({ t: 'restart' });
  const fresh = await a.next((m) => isState(m) && m.s.phase === 'day');
  for (const key in expected) assert.equal(fresh.s[key], expected[key]);
  assert.deepEqual(seeds, [dailySeed(mode.daily), dailySeed(mode.daily)]);
  assert.equal(fresh.paused, false);
  assert.equal(fresh.s.teams[1].alive, false);
});

test('Citadel takes precedence over Endless in MAIN, including a mutator request', async t => {
  const { port } = await withServer(t);
  const a = await connect(port);
  for (const flags of [{ endless: true }, { mutators: { endless: true } }]) {
    a.send({ t: 'join', slot: 0, citadel: true, ...flags });
    const { s } = await a.next(isState);
    assert.deepEqual([s.citadel, s.endless], [true, false]);
    a.send({ t: 'leave' });
    await a.next(m => m.t === 'left');
  }
  await a.close();
});

test('a Cradle March is started by the join or a mutator, drops Endless and the Daily Run, and survives Play again', async (t) => {
  let game;
  const { port } = await withServer(t, { newGame: (seed, opts) => (game = createGame(seed, opts)) });
  const a = await connect(port);
  for (const flags of [{ march: true }, { mutators: { march: true } }]) {
    a.send({ t: 'join', slot: 0, endless: true, daily: '2026-12-18', ...flags });
    assert.equal((await a.next((m) => isLobby(m) && m.running)).march, true);
    const { s } = await a.next(isState);
    assert.deepEqual([s.march.max, s.march.leg, s.endless, s.daily], [game.march.max, -1, false, '']);
    game.march.along = 1e4;
    await a.next((m) => isState(m) && m.s.phase === 'over');
    a.send({ t: 'restart' });
    assert.equal((await a.next((m) => isState(m) && m.s.phase === 'day')).s.march.along, 0);
    a.send({ t: 'leave' });
    await a.next((m) => m.t === 'left');
  }
  a.send({ t: 'join', slot: 0, march: 'yes' });
  assert.equal((await a.next(isState)).s.march, undefined);
  await a.close();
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

test('a player who is out of the match and watches does not hold up the vote to skip the day', async (t) => {
  let game;
  const { port } = await withServer(t, { newGame: (seed, opts) => (game = createGame(seed, opts)) });
  const a = await connect(port), b = await connect(port);
  for (const [c, slot] of [[a, AMBER_DART], [b, AZURE_DART]]) {
    c.send({ t: 'join', slot });
    await c.next(isJoined);
  }
  for (const h of game.heroes.filter((o) => o.team === 1)) h.hp = 0;
  game.teams[1].ember.hp = 0;
  const alone = await a.next((m) => isState(m) && m.skip[1] === 1, 'one voter');
  assert.deepEqual([alone.s.phase, alone.s.heroes[AZURE_DART].out, alone.skip], ['day', true, [0, 1]]);
  a.send({ t: 'skipDay' });
  await a.next((m) => isState(m) && m.s.phase === 'night', 'the night');
  await Promise.all([a.close(), b.close()]);
});

test('a replay with two skipped days and shots aimed in the past ends in the very state of the match', async (t) => {
  // A few weak enemies, so the first night is over in seconds. The player that replays it starts from the same world.
  const begin = (seed, opts) => {
    const g = createGame(seed, opts);
    g.waveScale = 0.1;
    for (const h of g.heroes) h.damageDealtMult = 1000;
    return g;
  };
  let live;
  const { port } = await withServer(t, { newGame: (seed, opts) => (live = begin(seed, opts)) });
  const a = await connect(port);
  a.send({ t: 'join', slot: AMBER_DART });
  const first = await a.next(isState);
  a.send({ t: 'input', seq: 1, mx: 0, my: 0, aim: 0, skipDay: true }); // an order only the server gives
  const later = await a.next((m) => isState(m) && m.n >= first.n + 10);
  assert.equal(later.s.phase, 'day');
  let seq = 1;
  const shooting = setInterval(() => {
    const m = a.inbox.findLast(isState);
    a.send({ t: 'input', seq: ++seq, mx: Math.sin(seq), my: 0.3, aim: seq / 5, use: false, shoot: true, aimTick: m.n - seq % 9 });
  }, 40);
  t.after(() => clearInterval(shooting));
  a.send({ t: 'skipDay' });
  await a.next((m) => isState(m) && m.s.phase === 'night' && m.s.wave === 1, 'the first night');
  await a.next((m) => isState(m) && m.s.phase === 'day', 'the second day', 30000);
  a.send({ t: 'skipDay' });
  await a.next((m) => isState(m) && m.s.phase === 'night' && m.s.wave === 2, 'the second night');
  const { s: { t: dusk } } = a.inbox.findLast(isState);
  await a.next(stateAfter(dusk + 0.5));
  clearInterval(shooting);
  a.send({ t: 'pause' });
  await a.next((m) => isState(m) && m.paused);
  a.send({ t: 'getReplay' });
  const parsed = parseReplay((await a.next((m) => m.t === 'replay')).replay);
  assert.equal(parsed.ok, true, parsed.error);
  assert.equal(parsed.replay.version, 2);
  const player = createReplayPlayer(parsed.replay, { createGameFn: begin, stepFn: step });
  const inputs = Array.from({ length: parsed.replay.totalTicks }, (_, n) => player.getInputsAt(n)[AMBER_DART]);
  assert.equal(inputs.filter((i) => i.skipDay).length, 2);
  assert.ok(inputs.some((i) => i.aimTick > 0));
  const plain = (s) => JSON.parse(JSON.stringify(s));
  assert.deepEqual(plain(player.seek(parsed.replay.totalTicks)), plain(live));
  await a.close();
});

test('a strafing rival is hit by a slow line that aims true, and is missed with lag compensation off', async (t) => {
  const duel = async (lagComp) => {
    let g;
    const { port } = await withServer(t, { lag: 90, newGame(seed, opts) {
      g = createGame(seed, { ...opts, mutators: { ...opts.mutators, lagComp } });
      Object.assign(g, { timer: 1e9, wrecks: [], structs: [], sv: g.sv + 1 });
      for (const h of g.heroes) if (h.i !== AMBER_DART && h.i !== AZURE_DART) Object.assign(h, { alive: false, out: true });
      Object.assign(g.heroes[AMBER_DART], { x: ARENA.x, y: ARENA.y });
      Object.assign(g.heroes[AZURE_DART], { x: ARENA.x + 330, y: ARENA.y - 200, max: 1e4, hp: 1e4 });
      return g;
    } });
    const a = await connect(port), b = await connect(port);
    b.send({ t: 'join', slot: AZURE_DART });
    await b.next((m) => m.t === 'joined');
    a.send({ t: 'join', slot: AMBER_DART });
    await a.next((m) => m.t === 'joined');
    b.send({ t: 'input', seq: 1, mx: 0, my: 1, aim: 0 });
    await a.next((m) => isState(m) && m.s.heroes[AZURE_DART].y > ARENA.y - 150);
    // Every picture that comes is aimed at as a player would: where the rival will be when the shot gets there.
    const gun = heroDef(g.heroes[AMBER_DART]).gun;
    let seq = 0, last = null;
    a.ws.addEventListener('message', () => {
      const m = a.inbox.at(-1);
      if (!isState(m) || m === last || m.s.heroes[AZURE_DART].y > ARENA.y + 200) return;
      const me = m.s.heroes[AMBER_DART], it = m.s.heroes[AZURE_DART], old = last?.s.heroes[AZURE_DART];
      const pace = old ? (it.y - old.y) / (m.n - last.n) * 60 : 0, flight = Math.hypot(it.x - me.x, it.y - me.y) / gun.speed;
      last = m;
      if (old) a.send({ t: 'input', seq: ++seq, mx: 0, my: 0, aim: Math.atan2(it.y + pace * flight - me.y, it.x - me.x), shoot: true, aimTick: m.n });
    });
    await a.next((m) => isState(m) && m.s.heroes[AZURE_DART].y > ARENA.y + 230, 'the rival walks past');
    await Promise.all([a.close(), b.close()]);
    return g.matchStats.heroes?.[AMBER_DART] ?? g.heroes[AMBER_DART].stats.dmg;
  };
  const [fair, late] = await Promise.all([duel(true), duel(false)]);
  assert.ok(fair > 20 && fair > late * 3, `${fair} damage with it, ${late} without`);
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
  const takeover = p1.next((m) => isLobby(m) && m.running && !m.humans[AZURE_DART], 'match stays running with bot takeover'); // it may come before p2 hears it has left
  p2.send({ t: 'leave' });
  await p2.next((m) => m.t === 'left', 'p2 left');
  const botTakeover = await takeover;
  assert.equal(botTakeover.humans[AMBER_DART], true);
  const started = await p1.next((m) => isState(m) && m.s.phase === 'night', 'remaining player skip vote starts night');
  assert.deepEqual([started.s.wave, started.skip], [1, [0, 1]]);
  await p1.close();
});

// ---------------------------------------------------------------- rooms, scenarios, replays and boards

const isJoined = (m) => m.t === 'joined';
const isRoomJoined = (m) => m.t === 'roomJoined';
const isDenied = (m) => m.t === 'denied';

/** GET a JSON route, optionally under another Host name. */
const getJson = (port, path, host = `127.0.0.1:${port}`) => new Promise((resolve, reject) =>
  http.get({ port, host: '127.0.0.1', path, headers: { host } }, (res) => {
    let body = '';
    res.on('data', (c) => (body += c));
    res.on('end', () => resolve({ status: res.statusCode, body: body && res.headers['content-type']?.includes('json') ? JSON.parse(body) : body }));
  }).on('error', reject));

/** A match whose first copy is won by Amber on its first tick; later copies play normally. */
const firstOneEnds = () => {
  let made = 0;
  const newGame = (seed, opts) => {
    const g = createGame(seed, opts);
    if (made++ === 0) g.teams[1].ember.hp = g.teams[2].ember.hp = 0;
    return g;
  };
  return { newGame, made: () => made };
};

test('a passcode keeps strangers out of a room, and no passcode or key is ever shown to anyone', async (t) => {
  const { port } = await withServer(t);
  const host = await connect(port), guest = await connect(port), stranger = await connect(port), watcher = await connect(port);
  const secrets = ['hunter2', 'host-secret-key', 'guest-secret-key', 'stranger-key', 'late-key'];
  const leaks = (what) => secrets.filter((s) => JSON.stringify(what).includes(s));

  host.send({ t: 'createRoom', name: 'Den', passcode: 'hunter2', public: true, playerName: 'Hosty', key: 'host-secret-key' });
  const made = await host.next(isRoomJoined, 'the room');
  const { code } = made.room;
  assert.match(code, /^[A-HJ-NP-Z2-9]{4}$/);
  assert.deepEqual([made.room.locked, made.room.host, made.room.name, made.room.public], [true, true, 'Den', true]);
  stranger.send({ t: 'createRoom', name: 'Hidden', public: false, key: 'stranger-key' });
  const hidden = (await stranger.next(isRoomJoined, 'the private room')).room.code;

  guest.send({ t: 'listRooms' });
  const { rooms } = await guest.next((m) => m.t === 'rooms', 'the room list');
  assert.deepEqual(rooms.map((r) => r.code).sort(), [code, 'MAIN'].sort(), 'a private room is not listed');
  assert.equal(rooms.find((r) => r.code === code).locked, true);
  const api = await getJson(port, '/api/rooms');
  assert.equal(api.status, 200);
  assert.deepEqual(api.body.rooms.map((r) => r.code).sort(), [code, 'MAIN'].sort());
  assert.ok(!api.body.rooms.some((r) => r.code === hidden));

  guest.send({ t: 'joinRoom', code, passcode: 'hunter3', key: 'guest-secret-key' });
  assert.equal((await guest.next(isDenied, 'a refusal')).reason, 'passcode');
  guest.send({ t: 'joinRoom', code: code.toLowerCase(), passcode: 'hunter2', key: 'guest-secret-key', playerName: 'Guesty' });
  const joined = await guest.next(isRoomJoined, 'the room');
  assert.deepEqual([joined.room.code, joined.room.host], [code, false]);

  // join can name the room itself
  const late = await connect(port);
  const replies = [late.next(isRoomJoined, 'the room'), late.next(isJoined, 'a seat'), late.next(isState, 'the room\'s match')];
  late.send({ t: 'join', slot: AZURE_DART, code, passcode: 'hunter2', key: 'late-key', playerName: 'Late' });
  const [, seat, state] = await Promise.all(replies);
  assert.equal(seat.slot, AZURE_DART);
  assert.equal(state.humans[AZURE_DART], true);
  const lobby = await host.first((m) => isLobby(m) && m.humans[AZURE_DART], 'the host\'s lobby');
  assert.deepEqual(lobby.info.seats, [{ slot: AZURE_DART, playerName: 'Late', host: false }]);
  assert.equal(lobby.info.players, 3);

  // MAIN plays on by itself: its watcher sees no match and none of the room's snapshots.
  watcher.send({ t: 'listRooms' });
  assert.equal((await watcher.next((m) => m.t === 'rooms')).rooms.find((r) => r.code === code).players, 3);
  assert.ok(!watcher.inbox.some(isState), 'a room\'s snapshots go only to the room');
  assert.ok(watcher.inbox.filter(isLobby).every((m) => m.room === 'MAIN' && !m.running));

  for (const c of [host, guest, stranger, watcher, late]) assert.deepEqual(leaks(c.inbox.filter((m) => !isState(m))), [], 'nothing secret was sent');
  assert.deepEqual(leaks(api.body), []);

  // Guessing is slow: five wrong passcodes a window for a room from one address (the stranger's above was the
  // first), then nothing is even tried, and a new connection is no new allowance.
  const from = watcher.inbox.length, refused = () => watcher.inbox.slice(from).filter(isDenied);
  const six = watcher.next(() => refused().length === 6, 'six refusals');
  for (let k = 0; k < 6; k++) watcher.send({ t: 'joinRoom', code, passcode: `guess${k}`, key: 'w' });
  await six;
  assert.deepEqual(refused().map((m) => m.reason), [...Array(4).fill('passcode'), 'slow_down', 'slow_down']);
  const fresh = await connect(port);
  fresh.send({ t: 'joinRoom', code, passcode: 'guess-again', key: 'fresh' });
  assert.equal((await fresh.next(isDenied, 'a new connection\'s refusal')).reason, 'slow_down');
  await fresh.close();

  const left = [late.next((m) => m.t === 'leftRoom', 'back in MAIN'), late.next(isLobby), host.next((m) => isLobby(m) && !m.humans[AZURE_DART])];
  late.send({ t: 'leaveRoom' });
  const [, mainLobby, hostLobby] = await Promise.all(left);
  assert.equal(mainLobby.room, 'MAIN');
  assert.equal(hostLobby.info.players, 2, 'the seat went to a bot');
  await Promise.all([host, guest, stranger, watcher, late].map((c) => c.close()));
});

test('only the host configures or kicks; the crown passes on when the host leaves; a rematch vote restarts with the room\'s rules', async (t) => {
  const ends = firstOneEnds();
  const { port } = await withServer(t, { newGame: ends.newGame });
  const host = await connect(port), guest = await connect(port), third = await connect(port);
  host.send({ t: 'createRoom', name: 'Keep', key: 'h', playerName: 'H', mutators: { dayLength: 30 } });
  const { code } = (await host.next(isRoomJoined)).room;
  guest.send({ t: 'joinRoom', code, key: 'g', playerName: 'G' });
  await guest.next(isRoomJoined);

  guest.send({ t: 'roomConfig', mutators: { dayLength: 99 } });
  assert.equal((await guest.next(isDenied)).reason, 'not_host');
  guest.send({ t: 'kick', slot: 0 });
  assert.equal((await guest.next(isDenied)).reason, 'not_host');
  host.send({ t: 'kick', targetKey: 'h' });
  assert.equal((await host.next(isDenied)).reason, 'self');
  host.send({ t: 'roomConfig', name: 'Keep Two', mutators: { dayLength: 40 } });
  const configured = await guest.next((m) => isLobby(m) && m.info.name === 'Keep Two', 'the new rules');
  assert.equal(configured.info.mutators.dayLength, 40);

  host.send({ t: 'roomConfig', mutators: { maxPlayers: 1 } });
  assert.equal((await host.next(isDenied)).reason, 'crowd', 'two are in the room');
  host.send({ t: 'roomConfig', name: '' });
  assert.equal((await host.next(isDenied)).reason, 'bad');

  host.send({ t: 'join', slot: 0 });
  guest.send({ t: 'join', slot: AMBER_DART });
  const over = await guest.next((m) => isState(m) && m.s.phase === 'over' && m.humans[AMBER_DART], 'the first match to end');
  assert.equal(over.s.dayLength, 40);
  const voted = guest.next((m) => isLobby(m) && m.info.rematch.votes === 1, 'the first vote');
  const mine = host.next((m) => isLobby(m) && m.info.rematch.votes === 1, 'the host\'s own view of it');
  host.send({ t: 'rematchVote' });
  assert.deepEqual((await voted).info.rematch, { votes: 1, needed: 2, ready: false, voted: false }, 'the guest has not voted yet');
  assert.equal((await mine).info.rematch.voted, true, 'and the host is told its own vote is in');
  guest.send({ t: 'restart' }); // Play again in a room is a vote
  const fresh = await guest.next((m) => isState(m) && m.s.phase === 'day', 'the rematch');
  assert.equal(ends.made(), 2);
  assert.equal(fresh.s.dayLength, 40, 'the room\'s mutators carry over');
  assert.ok(fresh.humans[0] && fresh.humans[AMBER_DART], 'everyone keeps their hero');
  guest.send({ t: 'rematchVote' });
  assert.equal((await guest.next(isDenied)).reason, 'not_over');

  const kicked = [guest.next((m) => m.t === 'kicked', 'the kick'), guest.next(isLobby, 'MAIN\'s lobby'), host.next((m) => isLobby(m) && !m.humans[AMBER_DART], 'the seat freed')];
  host.send({ t: 'kick', slot: AMBER_DART });
  const [kick, mainLobby, hostLobby] = await Promise.all(kicked);
  assert.deepEqual([kick.room, mainLobby.room, hostLobby.info.players], [code, 'MAIN', 1]);

  third.send({ t: 'joinRoom', code, key: 'x', playerName: 'X' });
  await third.next(isRoomJoined);
  const crown = third.next((m) => isLobby(m) && m.info.host, 'the crown');
  host.send({ t: 'leaveRoom' });
  await host.next((m) => m.t === 'leftRoom');
  const crowned = await crown;
  assert.equal(crowned.info.players, 1);
  third.send({ t: 'roomConfig', public: false });
  await third.next((m) => isLobby(m) && m.info.public === false, 'the new host\'s change');
  host.send({ t: 'roomConfig', public: true });
  assert.equal((await host.next(isDenied)).reason, 'not_host', 'MAIN has no host');
  await Promise.all([host.close(), guest.close(), third.close()]);
});

test('a host who went to the rules is taken along by the others\' vote, and holds nobody up for ever', async (t) => {
  const games = [], { port } = await withServer(t, { grace: 0.4, newGame: (seed, opts) => (games.push(createGame(seed, opts)), games.at(-1)) });
  const host = await connect(port), guests = [await connect(port), await connect(port)];
  host.send({ t: 'createRoom', key: 'h' });
  const { code } = (await host.next(isRoomJoined)).room;
  host.send({ t: 'join', slot: 2 });
  await host.next(isJoined);
  for (const [i, g] of guests.entries()) {
    g.send({ t: 'join', slot: 3 + i, code, key: `g${i}` });
    await g.next(isJoined);
  }
  const toRules = async () => {
    const over = host.next((m) => isState(m) && m.s.phase === 'over', 'the end');
    Object.assign(games.at(-1), { phase: 'over', winner: 0 });
    await over;
    host.send({ t: 'leave' });
    await host.next((m) => m.t === 'left');
  };
  await toRules();
  host.send({ t: 'roomConfig', mutators: { dayLength: 40 } });
  await host.next((m) => isLobby(m) && m.info.mutators.dayLength === 40);
  const along = host.next(isJoined, 'the old seat');
  for (const g of guests) g.send({ t: 'rematchVote' });
  assert.equal((await along).slot, 2);
  assert.deepEqual([games.length, games[1].dayLength], [2, 40]);

  guests[1].send({ t: 'leaveRoom' }); // two are left: the vote needs them both
  await guests[1].next((m) => m.t === 'leftRoom');
  await toRules();
  const later = host.next(isJoined, 'the wait to end');
  guests[0].send({ t: 'rematchVote' });
  assert.equal((await guests[0].next((m) => isLobby(m) && m.info.rematch.votes === 1)).info.status, 'over', 'the host still has time');
  assert.equal((await later).slot, 2);
  assert.equal(games.length, 3);

  await toRules(); // and a host whose line blips there is still waited for, and taken along
  const gone = guests[0].next(isLobby, 'the drop');
  await host.close();
  await gone;
  const back = await connect(port), again = back.next(isJoined, 'the old seat again');
  back.send({ t: 'joinRoom', code, key: 'h' });
  await back.next(isRoomJoined);
  guests[0].send({ t: 'rematchVote' });
  assert.equal((await again).slot, 2);
  assert.equal(games.length, 4);

  const over = back.next((m) => isState(m) && m.s.phase === 'over', 'the end'); // the same when the vote was in before the blip
  Object.assign(games[3], { phase: 'over', winner: 0 });
  await over;
  back.send({ t: 'leave' });
  await back.next((m) => m.t === 'left');
  guests[0].send({ t: 'rematchVote' });
  await guests[0].next((m) => isLobby(m) && m.info.rematch.votes === 1);
  const dropped = guests[0].next(isLobby, 'the drop');
  await back.close();
  await dropped;
  assert.equal(games.length, 4, 'not at once, without the host');
  const third = await connect(port), seat = third.next(isJoined, 'the old seat once more');
  third.send({ t: 'joinRoom', code, key: 'h' });
  assert.equal((await seat).slot, 2);
  assert.equal(games.length, 5);
  await Promise.all([third, guests[0]].map((c) => c.close()));
});

test('a vote with enough votes waits for a host whose line dropped at the rules, and no longer than their place is kept', async (t) => {
  const games = [], { port } = await withServer(t, { grace: 0.5, newGame: (seed, opts) => (games.push(createGame(seed, opts)), games.at(-1)) });
  const all = [await connect(port), await connect(port), await connect(port), await connect(port)], [host, a, b] = all;
  host.send({ t: 'createRoom', key: 'h' });
  const { code } = (await host.next(isRoomJoined)).room;
  for (const [slot, c] of all.entries()) {
    c.send({ t: 'join', slot, code, key: `k${slot}`.replace('k0', 'h') });
    await c.next(isJoined);
  }
  const over = host.next((m) => isState(m) && m.s.phase === 'over', 'the end');
  Object.assign(games[0], { phase: 'over', winner: 0 });
  await over;
  host.send({ t: 'leave' });
  await host.next((m) => m.t === 'left');
  await host.close();
  a.send({ t: 'rematchVote' });
  const full = a.next((m) => isLobby(m) && m.info.rematch.votes === 2, 'both votes');
  b.send({ t: 'rematchVote' }); // two of three: enough, and the third never votes
  await full;
  assert.equal(games.length, 1);
  await a.next((m) => isState(m) && m.s.phase !== 'over', 'the next match');
  assert.equal(games.length, 2);
  await Promise.all(all.slice(1).map((c) => c.close()));
});

test('a host whose line dropped at the rules comes back to a full vote, and plays', async (t) => {
  const games = [], { port } = await withServer(t, { grace: 30, newGame: (seed, opts) => (games.push(createGame(seed, opts)), games.at(-1)) });
  const all = [await connect(port), await connect(port), await connect(port), await connect(port), await connect(port)], [host, a, b, d] = all; // five: three votes are enough with the host or without
  host.send({ t: 'createRoom', key: 'h' });
  const { code } = (await host.next(isRoomJoined)).room;
  for (const [slot, c] of all.entries()) {
    c.send({ t: 'join', slot, code, key: `k${slot}`.replace('k0', 'h') });
    await c.next(isJoined);
  }
  const over = host.next((m) => isState(m) && m.s.phase === 'over', 'the end');
  Object.assign(games[0], { phase: 'over', winner: 0 });
  await over;
  host.send({ t: 'leave' });
  await host.next((m) => m.t === 'left');
  const gone = a.next((m) => isLobby(m) && m.info.members.some((p) => p.playerName.endsWith('(away)')), 'the drop');
  await host.close();
  await gone;
  for (const c of [a, d]) c.send({ t: 'rematchVote' });
  const full = a.next((m) => isLobby(m) && m.info.rematch.votes === 3 && m.info.rematch.held, 'the votes, held for the host');
  b.send({ t: 'rematchVote' });
  await full;
  assert.equal(games.length, 1);
  const back = await connect(port);
  back.send({ t: 'join', slot: 7, code, key: 'h' }); // asking for another seat as they come: they have their old one, and only that
  assert.equal((await back.next(isJoined)).slot, 0);
  assert.equal((await back.first(isDenied)).reason, 'seated');
  assert.deepEqual((await back.first((m) => isLobby(m) && m.info?.status === 'playing')).info.seats.map((s) => s.slot), [0, 1, 2, 3, 4]);
  assert.equal(games.length, 2);
  await Promise.all([back, ...all.slice(1)].map((c) => c.close()));
});

test('a player who left the end screen holds the others\' rematch up for a while only, also when a voter goes', async (t) => {
  const games = [], { port } = await withServer(t, { grace: 0.3, newGame: (seed, opts) => (games.push(createGame(seed, opts)), games.at(-1)) });
  const all = [await connect(port), await connect(port), await connect(port)], [host, guest, third] = all;
  host.send({ t: 'createRoom', key: 'h' });
  const { code } = (await host.next(isRoomJoined)).room;
  for (const [slot, c] of all.entries()) {
    c.send({ t: 'join', slot, code, key: `k${slot}`.replace('k0', 'h') });
    await c.next(isJoined);
  }
  const over = host.next((m) => isState(m) && m.s.phase === 'over', 'the end');
  Object.assign(games[0], { phase: 'over', winner: 0 });
  await over;
  guest.send({ t: 'leave' }); // to the Theater, say
  await guest.next((m) => m.t === 'left');
  host.send({ t: 'rematchVote' });
  await host.next((m) => isLobby(m) && m.info.rematch.votes === 1);
  const begun = host.next((m) => isState(m) && m.s.phase !== 'over', 'the next match');
  third.send({ t: 'leaveRoom' }); // the last one seated who had not voted
  await begun;
  assert.equal(games.length, 2);
  await Promise.all(all.map((c) => c.close()));
});

test('a player whose team has fallen comes back to watch after a dropped line, and a newcomer may not join that team', async (t) => {
  const games = [], { port } = await withServer(t, { newGame: (seed, opts) => (games.push(createGame(seed, opts)), games.at(-1)) });
  const host = await connect(port), guest = await connect(port);
  host.send({ t: 'createRoom', key: 'h' });
  const { code } = (await host.next(isRoomJoined)).room;
  host.send({ t: 'join', slot: 0 });
  await host.next(isJoined);
  guest.send({ t: 'join', slot: TEAM_SIZE, code, key: 'g' });
  await guest.next(isJoined);
  const { match } = await guest.first((m) => isLobby(m) && m.room === code && m.match);
  const fell = host.next((m) => isState(m) && !m.s.teams[1].alive, 'the fall');
  games[0].teams[1].ember.hp = 0;
  await fell;
  await guest.close();
  const back = await connect(port), other = await connect(port);
  back.send({ t: 'join', slot: TEAM_SIZE, code, key: 'g', match });
  assert.equal((await back.next(isJoined)).slot, TEAM_SIZE);
  for (const claim of [{}, { match }]) { // also one who names the match as if they had been in it
    other.send({ t: 'join', slot: TEAM_SIZE + 1, code, key: 'o', ...claim });
    assert.equal((await other.next(isDenied)).reason, 'out');
  }
  await Promise.all([host, back, other].map((c) => c.close()));
});

test('the lobby names the players, cleaned and cut; a snapshot and a replay do not', async (t) => {
  const { port } = await withServer(t);
  for (const room of [false, true]) {
    const a = await connect(port), b = await connect(port);
    if (room) a.send({ t: 'createRoom', key: 'a', playerName: 'Annika' });
    const code = room ? (await a.next(isRoomJoined)).room.code : 'MAIN';
    a.send({ t: 'join', slot: 0, key: 'a', playerName: 'Annika' });
    await a.next(isJoined);
    const both = a.next((m) => isLobby(m) && m.names[1], 'both names');
    b.send({ t: 'join', slot: 1, code, key: 'b', playerName: ` <b>Bea</b>\u202e${'x'.repeat(40)}` });
    assert.deepEqual((await both).names, { 0: 'Annika', 1: `<b>Bea</b> ${'x'.repeat(13)}` });
    assert.doesNotMatch(JSON.stringify(await a.next(isState)), /Annika|Bea/);
    a.send({ t: 'getReplay' });
    assert.doesNotMatch(JSON.stringify(await a.next((m) => m.t === 'replay')), /Annika|Bea/);
    await Promise.all([a.close(), b.close()]);
  }
});

test('room limits count scenarios, and at the limit an empty room gives way to a new one', async t => {
  const { port } = await withServer(t, { maxRoomsPerIp: 1, grace: 60 });
  const a = await connect(port), b = await connect(port);
  a.send({ t: 'createRoom', key: 'a', public: true });
  const { code } = (await a.next(isRoomJoined)).room;
  const tutorial = { t: 'startScenario', id: 'tutorial', key: 'b' };
  b.send(tutorial);
  assert.equal((await b.next(isDenied)).reason, 'rooms');
  await a.close();
  assert.ok(!(await getJson(port, '/api/rooms')).body.rooms.some(r => r.code === code), 'an empty lobby is not listed');
  b.send(tutorial);
  const { s } = await b.next(isState);
  assert.equal(s.scenario, 'tutorial');
  assert.equal(s.citadel, true);
  assert.equal(s.scenarioProgress, undefined);
  const c = await connect(port);
  c.send({ t: 'createRoom', key: 'c' });
  assert.equal((await c.next(isDenied)).reason, 'rooms', 'a room somebody is in stays');
  c.send({ t: 'joinRoom', key: 'c', code });
  assert.equal((await c.next(isDenied)).reason, 'missing', 'the empty room made way');
  b.send(tutorial);
  await b.next(isRoomJoined, 'the tutorial again: the room it leaves does not count');
  await Promise.all([b.close(), c.close()]);
});

test('a page reloaded out of the tutorial again and again can always start it once more', async t => {
  const { port } = await withServer(t, { maxRoomsPerIp: 2, grace: 60 });
  for (let i = 0; i < 5; i++) { // a reload is a new connection with a new key
    const a = await connect(port);
    a.send({ t: 'startScenario', id: 'tutorial', key: `load-${i}` });
    await a.next(isRoomJoined, `start ${i + 1}`);
    await a.close();
  }
});

test('at the limit the room longest empty goes, not the one whose player has just dropped', async t => {
  const { port } = await withServer(t, { maxRoomsPerIp: 2, grace: 60 });
  const pause = () => new Promise(resolve => setTimeout(resolve, 30));
  const a = await connect(port), b = await connect(port), c = await connect(port);
  a.send({ t: 'createRoom', key: 'a' });
  const { code } = (await a.next(isRoomJoined)).room;
  b.send({ t: 'startScenario', id: 'tutorial', key: 'b' });
  await b.next(isRoomJoined);
  await b.close();
  await pause();
  await a.close();
  await pause();
  c.send({ t: 'startScenario', id: 'tutorial', key: 'c' });
  await c.next(isRoomJoined);
  const back = await connect(port);
  back.send({ t: 'joinRoom', key: 'a', code });
  assert.equal((await back.next(isRoomJoined)).room.code, code);
  await Promise.all([c.close(), back.close()]);
});

test('a host alone in an unstarted room can reload and be its host again, until the grace runs out', async t => {
  const { port } = await withServer(t, { grace: 0.3 });
  const a = await connect(port);
  a.send({ t: 'createRoom', key: 'a', name: 'Keep' });
  const { code } = (await a.next(isRoomJoined)).room;
  await a.close();
  const b = await connect(port);
  b.send({ t: 'joinRoom', key: 'b', code });
  const { room } = await b.next(isRoomJoined);
  assert.deepEqual([room.name, room.host], ['Keep', true]);
  await b.close();
  await new Promise(resolve => setTimeout(resolve, 600));
  const c = await connect(port);
  c.send({ t: 'joinRoom', key: 'c', code });
  assert.equal((await c.next(isDenied)).reason, 'missing');
  await c.close();
});

test('wrong passcodes stay throttled through heartbeats and reset at the end of the window', async t => {
  const { port } = await withServer(t, { beat: 100, passWindow: 600 });
  const a = await connect(port), b = await connect(port);
  a.send({ t: 'createRoom', key: 'a', passcode: 'secret' });
  const { code } = (await a.next(isRoomJoined)).room;
  const join = { t: 'joinRoom', key: 'b', code, passcode: 'secret' };
  for (let i = 0; i < 5; i++) {
    b.send({ ...join, passcode: 'wrong' });
    assert.equal((await b.next(isDenied)).reason, 'passcode');
  }
  await new Promise(resolve => setTimeout(resolve, 150));
  b.send(join);
  assert.equal((await b.next(isDenied)).reason, 'slow_down');
  await new Promise(resolve => setTimeout(resolve, 500));
  b.send(join);
  await b.next(isRoomJoined);
  await Promise.all([a.close(), b.close()]);
});

test('the host can kick an unseated guest by public member id without learning their key', async t => {
  const { port } = await withServer(t);
  const host = await connect(port), guest = await connect(port);
  host.send({ t: 'createRoom', key: 'host-secret', playerName: 'Host' });
  const { code } = (await host.next(isRoomJoined)).room;
  guest.send({ t: 'joinRoom', code, key: 'guest-secret', playerName: 'Guest' });
  const { members } = (await guest.next(isRoomJoined)).room;
  const [a, b] = members;
  assert.ok(Number.isInteger(a.id) && Number.isInteger(b.id) && a.id < b.id);
  assert.deepEqual(members, [
    { id: a.id, playerName: 'Host', host: true, slot: null },
    { id: b.id, playerName: 'Guest', host: false, slot: null },
  ]);
  host.send({ t: 'join', slot: 0 });
  const { info } = await host.next(m => isLobby(m) && m.humans[0]);
  assert.deepEqual(info.members, [{ ...a, slot: 0 }, b]);
  host.send({ t: 'kick', targetId: b.id });
  await guest.next(m => m.t === 'kicked');
  host.send({ t: 'kick', targetId: b.id });
  assert.equal((await host.next(isDenied)).reason, 'missing');
  await Promise.all([host.close(), guest.close()]);
});

test('only an unseated host can preselect free slots, but guests can choose when joining', async t => {
  const { port } = await withServer(t);
  const host = await connect(port), guest = await connect(port);
  const pick = { slot: 1, kind: 'prism', aspect: 1 };
  guest.send({ t: 'selectHero', ...pick });
  assert.equal((await guest.next(isDenied)).reason, 'not_host');
  host.send({ t: 'createRoom', key: 'a' });
  const { code } = (await host.next(isRoomJoined)).room;
  guest.send({ t: 'joinRoom', code, key: 'b' });
  await guest.next(isRoomJoined);
  guest.send({ t: 'selectHero', ...pick });
  assert.equal((await guest.next(isDenied)).reason, 'not_host');
  guest.send({ t: 'join', ...pick });
  const h = (await guest.next(isState)).s.heroes[1];
  assert.deepEqual([h.kind, h.aspect], ['prism', 1]);
  guest.send({ t: 'selectHero', ...pick, slot: 0 });
  assert.equal((await guest.next(isDenied)).reason, 'taken');
  guest.send({ t: 'selectHero', ...pick, kind: 'bramble' });
  await guest.next(m => isLobby(m) && m.heroChoices[1]?.kind === 'bramble');
  await Promise.all([host.close(), guest.close()]);
});

test('heroes picked before the match, the three newcomers and an alternate aspect among them, are the heroes it spawns', async (t) => {
  const { port } = await withServer(t);
  const a = await connect(port), b = await connect(port), c = await connect(port);
  a.send({ t: 'createRoom', key: 'a' });
  const { code } = (await a.next(isRoomJoined)).room;
  a.send({ t: 'selectHero', slot: 0, kind: 'cinder', aspect: 1 });
  a.send({ t: 'selectHero', slot: 1, kind: 'prism' });
  a.send({ t: 'selectHero', slot: 2, kind: 'bramble', aspect: 0 });
  for (const bad of [{ slot: 0, kind: 'nope' }, { slot: 0, kind: 'cinder', aspect: 2 }, { slot: 15, kind: 'prism' }, { slot: '0', kind: 'prism' }]) {
    a.send({ t: 'selectHero', ...bad });
    assert.equal((await a.next(isDenied)).reason, 'bad', JSON.stringify(bad));
  }
  const picked = await a.first((m) => isLobby(m) && Object.keys(m.heroChoices).length === 3, 'the picks');
  assert.deepEqual(picked.heroChoices[0], { kind: 'cinder', aspect: 1 });
  a.send({ t: 'join', slot: 0 });
  const { s } = await a.next(isState, 'the match');
  assert.deepEqual([s.heroes[0].kind, s.heroes[0].aspect], ['cinder', 1]);
  assert.deepEqual([s.heroes[1].kind, s.heroes[2].kind, s.heroes[3].kind], ['prism', 'bramble', 'cog']);
  assert.equal(s.heroes[1].aspect, undefined);

  b.send({ t: 'joinRoom', code, key: 'b' });
  await b.next(isRoomJoined);
  b.send({ t: 'selectHero', slot: 0, kind: 'anvil' });
  assert.equal((await b.next(isDenied)).reason, 'taken', 'nobody picks for another player\'s seat');

  c.send({ t: 'join', slot: 0, kind: 'bramble', aspect: 1 }); // MAIN takes a pick with the join
  const main = (await c.next(isState)).s.heroes[0];
  assert.deepEqual([main.kind, main.aspect], ['bramble', 1]);
  await Promise.all([a.close(), b.close(), c.close()]);
});

test('a duel room passes two teams and no PvP to its match', async (t) => {
  const { port } = await withServer(t);
  const a = await connect(port), b = await connect(port);
  a.send({ t: 'createRoom', key: 'a', mutators: { teams: 2, pvp: false } });
  const { room } = await a.next(isRoomJoined);
  assert.deepEqual([room.mutators.teams, room.mutators.pvp, room.maxPlayers], [2, false, 10]);
  b.send({ t: 'listRooms' });
  const listed = (await b.next((m) => m.t === 'rooms')).rooms.find((r) => r.code === room.code);
  assert.deepEqual([listed.mutators.teams, listed.mutators.pvp], [2, false]);
  a.send({ t: 'join', slot: 2 * TEAM_SIZE + 1 });
  assert.equal((await a.next(isDenied)).why, 'out', 'there is no third team');
  a.send({ t: 'join', slot: AZURE_DART });
  const { s } = await a.next(isState);
  assert.deepEqual([s.pvp, s.teams.map((T) => T.alive)], [false, [true, true, false]]);
  assert.deepEqual((await a.first((m) => isLobby(m) && m.running)).out, [false, false, true]);
  await Promise.all([a.close(), b.close()]);
});

test('the room list and the leaderboard are served as JSON, but never to a rebound name', async (t) => {
  const { port } = await withServer(t);
  const rooms = await getJson(port, '/api/rooms');
  assert.equal(rooms.status, 200);
  assert.deepEqual(rooms.body.rooms.map((r) => [r.code, r.public, r.locked, r.players, r.status]), [['MAIN', true, false, 0, 'lobby']]);
  const board = await getJson(port, '/api/leaderboard?board=daily:2026-12-18&limit=5');
  assert.deepEqual([board.status, board.body], [200, { board: 'daily:2026-12-18', entries: [], boards: [] }]);
  for (const path of ['/api/rooms', '/api/leaderboard']) {
    assert.equal((await getJson(port, path, `evil.example:${port}`)).status, 403, path);
    assert.equal((await fetch(`http://127.0.0.1:${port}${path}`, { method: 'POST' })).status, 405, path);
  }
  assert.equal((await fetch(`http://127.0.0.1:${port}/api/other`)).status, 404, 'no other route opened up');
});

test('every ping word reaches the team with a spot on the map, and a spot that is not one is dropped', async (t) => {
  const { port } = await withServer(t);
  const a = await connect(port);
  a.send({ t: 'join', slot: AMBER_DART });
  await a.next(isJoined);
  const spot = { x: Math.round(ARENA.x), y: Math.round(ARENA.y) };
  let seq = 0;
  const ping = async (fields) => {
    a.send(typeof fields === 'string' ? fields.replace('SEQ', ++seq) : { t: 'input', seq: ++seq, ...fields });
    return (await a.next((m) => isState(m) && m.acks[AMBER_DART] >= seq, `input ${seq}`)).s.teams[0].ping;
  };
  assert.equal(PINGS.length, 6);
  for (const kind of PINGS) {
    const heard = await ping({ ping: kind, pingPos: spot });
    assert.deepEqual([heard.kind, heard.x, heard.y], [kind, spot.x, spot.y], kind);
  }
  for (const pingPos of [{ x: -5, y: 10 }, { x: WORLD.w + 1, y: 10 }, { x: '100', y: 100 }, [100, 100], 'here', { x: 100 }]) {
    const heard = await ping({ ping: 'heal', pingPos });
    assert.ok(heard.kind === 'heal' && !('x' in heard) && !('pingPos' in heard), JSON.stringify(pingPos));
  }
  const infinite = await ping('{"t":"input","seq":SEQ,"ping":"boss","pingPos":{"x":1e999,"y":5}}');
  assert.ok(infinite.kind === 'boss' && !('x' in infinite));
  a.send({ t: 'input', seq: ++seq, pingPos: spot, aimTick: 'x' }); // a spot with no word is no call
  const quiet = await a.next((m) => isState(m) && m.acks[AMBER_DART] >= seq);
  assert.equal(quiet.s.teams[0].ping.kind, 'boss', 'the last call stands');
  await a.close();
});

test('challenges and the sandbox get solo rooms; sandbox commands run only for the lone human of a sandbox match', async (t) => {
  const { port } = await withServer(t);
  const a = await connect(port), b = await connect(port);
  a.send({ t: 'startScenario', id: 'nope', key: 'a' });
  assert.equal((await a.next(isDenied)).reason, 'bad');
  const started = (what, scenario) => Promise.all([a.next(isRoomJoined, what), a.next(isJoined, 'a seat'), a.next((m) => isState(m) && m.s.scenario === scenario, 'its match')]); // not a last update of the match before
  let replies = started('the challenge room', 'zero_turrets');
  a.send({ t: 'startScenario', id: 'zero_turrets', key: 'a', seed: 5, playerName: 'Ada' });
  const [room, seat, { s }] = await replies;
  assert.deepEqual([room.scenario, room.room.public], ['zero_turrets', false]);
  assert.equal(seat.slot, 3, 'Zero Turrets is played as the Cog');
  assert.deepEqual([s.scenario, s.citadel, s.disabledStructs.includes('turret'), s.sandbox], ['zero_turrets', true, true, undefined]);
  a.send({ t: 'sandboxCmd', cmd: 'infinite_scrap' });
  assert.equal((await a.next((m) => m.t === 'error')).error, 'sandbox_forbidden', 'a challenge is no sandbox');
  b.send({ t: 'listRooms' });
  assert.deepEqual((await b.next((m) => m.t === 'rooms')).rooms.map((r) => r.code), ['MAIN'], 'solo rooms are unlisted');
  b.send({ t: 'joinRoom', code: room.room.code, key: 'b' });
  assert.equal((await b.next(isDenied)).reason, 'full');

  replies = started('the sandbox');
  a.send({ t: 'startScenario', id: 'sandbox', key: 'a', map: 'ruin', heroChoices: { 0: { kind: 'prism', aspect: 1 }, 1: { kind: 'nope' } } });
  const [box, boxSeat, { s: sb }] = await replies;
  assert.notEqual(box.room.code, room.room.code);
  assert.equal(boxSeat.slot, 0);
  assert.deepEqual([sb.sandbox, sb.map, sb.heroes[0].kind, sb.heroes[0].aspect, sb.heroes[1].kind], [true, 'ruin', 'prism', 1, 'dart']);
  a.send({ t: 'sandboxCmd', cmd: 'infinite_scrap' });
  assert.deepEqual(await a.next((m) => m.t === 'sandboxResult'), { t: 'sandboxResult', ok: true, enabled: true });
  assert.equal((await a.next((m) => isState(m) && m.s.teams[0].scrap > 900000)).s.teams[0].scrap, 999999);
  a.send({ t: 'sandboxCmd', cmd: { id: 'spawn_enemy', count: 99 } });
  assert.deepEqual(await a.next((m) => m.t === 'sandboxResult'), { t: 'sandboxResult', ok: false, error: 'invalid_count' });
  b.send({ t: 'join', slot: AMBER_DART });
  await b.next(isJoined);
  b.send({ t: 'sandboxCmd', cmd: 'infinite_scrap' });
  assert.equal((await b.next((m) => m.t === 'error')).error, 'sandbox_forbidden', 'MAIN is no sandbox');
  await Promise.all([a.close(), b.close()]);

  // A sandbox match with two humans in it takes no commands from either.
  const shared = await withServer(t, { newGame: (seed, opts) => createGame(seed, { ...opts, sandbox: true }) });
  const p1 = await connect(shared.port), p2 = await connect(shared.port);
  p1.send({ t: 'join', slot: AMBER_DART });
  await p1.next(isJoined);
  p2.send({ t: 'join', slot: AZURE_DART });
  await p2.next(isJoined);
  p1.send({ t: 'sandboxCmd', cmd: 'heal_all' });
  assert.equal((await p1.next((m) => m.t === 'error')).error, 'sandbox_forbidden');
  p2.send({ t: 'sandboxCmd', cmd: 'heal_all' });
  assert.equal((await p2.next((m) => m.t === 'error')).error, 'sandbox_forbidden');
  p2.send({ t: 'leave' });
  await p2.next((m) => m.t === 'left');
  p1.send({ t: 'sandboxCmd', cmd: 'heal_all' });
  assert.equal((await p1.next((m) => m.t === 'sandboxResult')).ok, true, 'alone again, it may');
  await Promise.all([p1.close(), p2.close()]);
});

test('a challenge keeps its player in its own hero\'s seat, whichever they come back to', async (t) => {
  const { port } = await withServer(t);
  const a = await connect(port);
  a.send({ t: 'startScenario', id: 'zero_turrets', key: 'a' });
  assert.equal((await a.next(isJoined)).slot, 3);
  a.send({ t: 'leave' });
  await a.next((m) => m.t === 'left');
  a.send({ t: 'join', slot: 0, key: 'a' });
  assert.equal((await a.next(isJoined)).slot, 3, 'in a new match');
  await a.close();
});

test('a sandbox holds a late wave back, so that one room does not slow the rest', async (t) => {
  let game;
  const { port } = await withServer(t, { newGame: (seed, opts) => (game = createGame(seed, opts)) });
  const a = await connect(port);
  a.send({ t: 'startScenario', id: 'sandbox', key: 'a' });
  await a.next(isJoined);
  for (const T of game.teams) T.ember.hp = T.ember.max = 1e9;
  a.send({ t: 'sandboxCmd', cmd: { id: 'jump_wave', wave: 999 } });
  assert.equal((await a.next((m) => m.t === 'sandboxResult')).ok, true);
  const all = game.spawn.length, until = game.t + 1.5;
  assert.ok(all > 2000, `${all} to come`);
  let most = 0;
  while (game.t < until) {
    await a.next(isState, 'play', 10000);
    most = Math.max(most, game.enemies.length);
  }
  assert.ok(most > 20 && most <= 512, `${most} on the field`);
  assert.ok(game.spawn.length > all / 2, 'the rest still waits');
  for (let n = 0; n < 130; n++) a.send({ t: 'sandboxCmd', cmd: 'heal_all' });
  assert.equal((await a.next((m) => m.t === 'error')).error, 'busy');
  await a.close();
});

test('one key holds one seat: a second connection with it takes the first one\'s place', async (t) => {
  const { port } = await withServer(t);
  const a = await connect(port), b = await connect(port);
  a.send({ t: 'createRoom', key: 'k' });
  const { code } = (await a.next(isRoomJoined)).room;
  a.send({ t: 'join', slot: 0 });
  await a.next(isJoined);
  const gone = new Promise((resolve) => a.ws.addEventListener('close', resolve));
  b.send({ t: 'joinRoom', code, key: 'k' });
  await b.next(isRoomJoined);
  b.send({ t: 'join', slot: 1 });
  await b.next(isJoined);
  await gone;
  const { humans } = await b.next(isState);
  assert.deepEqual(humans.flatMap((h, i) => (h ? [i] : [])), [1]);
  await b.close();
});

test('a draft\'s end gives no second seat to a key that has one', async (t) => {
  const { port } = await withServer(t);
  const a = await connect(port), b = await connect(port);
  a.send({ t: 'createRoom', key: 'k', mutators: { draftPick: true, teams: 1, maxPlayers: 1 } });
  const { code } = (await a.next(isRoomJoined)).room;
  a.send({ t: 'join', slot: 0 });
  await a.first((m) => m.seat === 0, 'the seat');
  b.send({ t: 'joinRoom', code, key: 'k' });
  await b.next(isRoomJoined);
  a.send({ t: 'startDraft' });
  await a.first((m) => m.t === 'draft' && m.view, 'the draft');
  a.send({ t: 'draft', action: 'vote', map: 0 });
  await a.first((m) => m.t === 'draft' && m.view?.turn?.slot === 0, 'the pick');
  a.send({ t: 'draft', action: 'lock', kind: 'anvil' });
  const { humans } = await b.first(isState, 'the match');
  assert.deepEqual([humans.filter(Boolean).length, b.inbox.some(isJoined)], [1, false]);
  await Promise.all([a.close(), b.close()]);
});

test('a second connection that starts the next mission with the host\'s key takes over the host\'s seat', async (t) => {
  const { port } = await withServer(t);
  const a = await connect(port), b = await connect(port), launch = { t: 'startCampaign', key: 'k', missionId: 'p1_cradle', difficulty: 'keeper', maxPlayers: 2 };
  a.send(launch);
  const { code } = (await a.next(isRoomJoined)).room, gone = new Promise((resolve) => a.ws.addEventListener('close', resolve));
  b.send({ t: 'joinRoom', code, key: 'k' });
  await b.next(isRoomJoined);
  b.send(launch);
  await b.next(isJoined);
  assert.equal((await b.next(isState)).humans.filter(Boolean).length, 1);
  await gone;
  await b.close();
});

test('a dropped player\'s seat goes along to the next mission, and the room lists them so that the host can let them go', async (t) => {
  const { port } = await withServer(t);
  const host = await connect(port), guest = await connect(port), launch = { t: 'startCampaign', key: 'h', difficulty: 'keeper', maxPlayers: 2 };
  host.send({ ...launch, missionId: 'p1_cradle' });
  const { code } = (await host.next(isRoomJoined)).room, { slot } = await host.first(isJoined);
  const { match } = await host.first((m) => isLobby(m) && m.room === code && m.match), first = slot - slot % TEAM_SIZE, at = first + (slot + 1) % TEAM_SIZE;
  guest.send({ t: 'join', slot: at, code, key: 'g', playerName: 'Ash' });
  await guest.next(isJoined);
  const drop = host.next((m) => isLobby(m) && m.away.length, 'the drop');
  await guest.close();
  const { info } = await drop;
  assert.deepEqual(info.members.map((m) => [m.playerName, m.slot]), [['Player', slot], ['Ash (away)', at]]);
  host.send({ ...launch, missionId: 'c01_landfall' });
  const moved = (await host.next(isJoined)).slot;
  assert.notEqual(Math.floor(moved / TEAM_SIZE), Math.floor(slot / TEAM_SIZE), 'a hold of another team');
  const back = await connect(port);
  back.send({ t: 'join', slot: at, code, key: 'g', match });
  assert.equal((await back.next((m) => isJoined(m) || isDenied(m))).slot, moved - moved % TEAM_SIZE + at % TEAM_SIZE);

  const again = host.next((m) => isLobby(m) && m.away.length, 'the second drop');
  await back.close();
  const { id } = (await again).info.members.at(-1), gone = host.next((m) => isLobby(m) && !m.away.length, 'the place let go');
  host.send({ t: 'kick', targetId: id });
  assert.equal((await gone).info.members.length, 1);
  await host.close();
});

test('visitors who never sit down cannot keep an empty match going', async (t) => {
  const { port } = await withServer(t, { grace: 1 });
  const a = await connect(port);
  a.send({ t: 'createRoom', key: 'a' });
  const { code } = (await a.next(isRoomJoined)).room;
  a.send({ t: 'join', slot: 0 });
  await a.next(isJoined);
  await a.close();
  let running = true;
  for (const end = Date.now() + 10_000; running && Date.now() < end;) { // one after another, each gone well inside the grace
    const v = await connect(port);
    v.send({ t: 'joinRoom', code, key: 'v' });
    running = (await v.next((m) => isDenied(m) || (isLobby(m) && m.room === code), 'the room')).running === true;
    await v.close();
  }
  assert.equal(running, false);
});

test('a page closed before it took a seat keeps no place: its key went with it', async (t) => {
  const { port } = await withServer(t);
  const host = await connect(port);
  host.send({ t: 'createRoom', key: 'h', mutators: { maxPlayers: 2 } });
  const { code } = (await host.next(isRoomJoined)).room;
  const filled = (n) => host.next((m) => isLobby(m) && m.info.players === n, `${n} in the room`);
  const page = new WS(`ws://127.0.0.1:${port}`);
  await new Promise((resolve) => page.on('open', resolve));
  let told = filled(2);
  page.send(JSON.stringify({ t: 'joinRoom', code, key: 'old' }));
  await told;
  told = filled(1);
  page.close(1001); // as a browser does on a reload
  await told;
  const reloaded = await connect(port);
  reloaded.send({ t: 'joinRoom', code, key: 'new' });
  await reloaded.next(isRoomJoined);
  await Promise.all([host.close(), reloaded.close()]);
});

test('a page reloaded while it waits for a draft, or is in one, has its seat and its crown again', async (t) => {
  const { port } = await withServer(t), guest = await connect(port);
  let page = new WS(`ws://127.0.0.1:${port}`); // a browser closes with 1001 on a reload, which only this client can do
  await new Promise((resolve) => page.on('open', resolve));
  page.send(JSON.stringify({ t: 'createRoom', key: 'h', name: 'Draft', mutators: { draftPick: true } }));
  page.send(JSON.stringify({ t: 'join', slot: 0 }));
  let code;
  while (!code) {
    guest.send({ t: 'listRooms' });
    code = (await guest.next((m) => m.t === 'rooms')).rooms.find((r) => r.name === 'Draft')?.code;
  }
  guest.send({ t: 'joinRoom', code, key: 'g' });
  await guest.next(isRoomJoined);
  guest.send({ t: 'join', slot: 1 });
  for (const drafting of [false, true]) {
    if (drafting) {
      const begun = guest.next((m) => m.t === 'draft' && m.view, 'the draft');
      page.send(JSON.stringify({ t: 'startDraft' }));
      await begun;
    }
    const gone = guest.next((m) => isLobby(m) && m.away.includes(0), 'the reload');
    page.close(1001);
    await gone;
    const back = guest.next((m) => isLobby(m) && m.humans[0], 'the seat back');
    page = new WS(`ws://127.0.0.1:${port}`);
    await new Promise((resolve) => page.on('open', resolve));
    page.send(JSON.stringify({ t: 'join', slot: 0, key: 'h', match: '', code }));
    const { info, away } = await back;
    assert.deepEqual([away, info.seats.map((s) => [s.slot, s.host])], [[], [[0, true], [1, false]]]);
  }
  page.close();
  await guest.close();
});

test('a player away when a match ended hears how it did, though the others have begun the next one', async (t) => {
  const games = [], { port } = await withServer(t, { newGame: (seed, opts) => (games.push(createGame(seed, opts)), games.at(-1)) });
  for (const mission of [false, true]) {
    const host = await connect(port), guest = await connect(port), launch = { t: 'startCampaign', key: 'h', difficulty: 'keeper', maxPlayers: 2 };
    host.send(mission ? { ...launch, missionId: 'p1_cradle' } : { t: 'createRoom', key: 'h' });
    const { code } = (await host.next(isRoomJoined)).room;
    if (!mission) host.send({ t: 'join', slot: 0 });
    const { slot } = await host.first(isJoined), at = slot - slot % TEAM_SIZE + (slot + 1) % TEAM_SIZE;
    guest.send({ t: 'join', slot: at, code, key: 'g' });
    await guest.next(isJoined);
    const { match } = await guest.first((m) => isLobby(m) && m.room === code && m.match);
    const gone = host.next((m) => isLobby(m) && m.away.length, 'the drop');
    await guest.close();
    await gone;
    const over = host.next((m) => isState(m) && m.s.phase === 'over', 'the end'), game = games.at(-1);
    Object.assign(game, { phase: 'over', winner: game.heroes[slot].team });
    if (mission) game.campaign.outcome = 'victory';
    await over;
    const next = host.next((m) => isLobby(m) && m.match !== match, 'the next match');
    host.send(mission ? { ...launch, missionId: 'c01_landfall' } : { t: 'rematchVote' });
    await next;
    if (mission) { // and that one ended too, lost: the end they played is still the one they hear of
      const lost = host.next((m) => isState(m) && m.s.phase === 'over', 'the second end'), third = games.length + 1;
      Object.assign(games.at(-1), { phase: 'over', winner: 1 });
      games.at(-1).campaign.outcome = 'defeat';
      await lost;
      const begun = host.next((m) => isState(m) && m.s.phase !== 'over' && games.length === third, 'the third match');
      host.send({ ...launch, missionId: 'c01_landfall' });
      await begun;
    }
    const back = await connect(port);
    back.send({ t: 'join', slot: at, code, key: 'g', match });
    await back.next(isJoined);
    const missed = back.inbox.find((m) => m.t === 'missed');
    assert.deepEqual([missed.match, missed.slot, missed.s.phase, missed.s.winner, missed.outcome?.outcome], [match, at, 'over', game.winner, mission ? 'victory' : undefined]);
    assert.ok(back.inbox.indexOf(missed) < back.inbox.findIndex((m) => isState(m) && m.s.phase !== 'over' && m.s.mapSeed === games.at(-1).mapSeed || isJoined(m)), 'before the match running now');
    const other = await connect(port); // a second line with the same key may come and go, and is told once
    for (let i = 0; i < 3; i++) {
      other.send({ t: 'joinRoom', code, key: 'g' });
      await other.next(isRoomJoined);
      other.send({ t: 'leaveRoom' });
      await other.next((m) => m.t === 'leftRoom');
    }
    assert.equal(other.inbox.filter((m) => m.t === 'missed').length, 1);
    await Promise.all([host.close(), back.close(), other.close()]);
  }
});

test('one address cannot fill a room with the places of players who came and went', async (t) => {
  const { port } = await withServer(t, { trustProxy: true, maxPerIp: 2 }), from = (ip) => connect(port, { 'cf-connecting-ip': ip });
  const host = await from('1.1.1.1');
  host.send({ t: 'createRoom', key: 'h', mutators: { maxPlayers: 4 } });
  const { code } = (await host.next(isRoomJoined)).room;
  for (const key of ['x1', 'x2', 'x3']) {
    const x = await from('2.2.2.2');
    x.send({ t: 'joinRoom', code, key });
    await x.next(isRoomJoined);
    const gone = host.next((m) => isLobby(m) && m.info.players === 1, `${key} to drop`);
    await x.close();
    await gone;
  }
  const friend = await from('3.3.3.3');
  friend.send({ t: 'joinRoom', code, key: 'f' });
  assert.equal((await friend.next((m) => isRoomJoined(m) || isDenied(m))).t, 'roomJoined');
  await Promise.all([host.close(), friend.close()]);
});

test('asking a locked room in without a passcode is not a wrong guess', async (t) => {
  const { port } = await withServer(t);
  const a = await connect(port), b = await connect(port);
  a.send({ t: 'createRoom', key: 'a', passcode: 'secret' });
  const { code } = (await a.next(isRoomJoined)).room, ask = { t: 'joinRoom', key: 'b', code };
  for (const passcode of ['', undefined, '', undefined, '', 'wrong', 'wrong', 'wrong', 'wrong']) {
    b.send({ ...ask, passcode });
    assert.equal((await b.next(isDenied)).why, 'passcode');
  }
  b.send({ ...ask, passcode: 'secret' });
  await b.next(isRoomJoined);
  await Promise.all([a.close(), b.close()]);
});

test('a room of one stands still while its player is away, and is theirs again with the same key', async (t) => {
  const { port } = await withServer(t, { grace: 5 });
  const a = await connect(port);
  a.send({ t: 'startScenario', id: 'tutorial', key: 'a' });
  const { room } = await a.next(isRoomJoined), { slot } = await a.first(isJoined);
  const { match } = await a.first((m) => isLobby(m) && m.info?.code === room.code && m.match);
  a.send({ t: 'pause' });
  const { s } = await a.next((m) => isState(m) && m.paused);
  await a.close();
  await new Promise((r) => setTimeout(r, 300));
  const b = await connect(port);
  b.send({ t: 'join', slot, key: 'a', match, code: room.code });
  assert.equal((await b.next(isJoined)).slot, slot);
  const back = await b.next((m) => isState(m) && m.s.scenario === 'tutorial');
  assert.deepEqual([back.paused, back.s.t], [true, s.t]);
  await b.close();
});

test('a forged challenge is read by the server from its code, played solo and never ranked', async (t) => {
  let match;
  const { port } = await withServer(t, { newGame: (seed, opts) => (match = createGame(seed, opts)) });
  const a = await connect(port);
  a.send({ t: 'startScenario', id: 'forge', key: 'a', code: 'EHSC1.nope.00000000' });
  assert.equal((await a.next(isDenied)).reason, 'bad');
  const code = encodeForge({ map: 'ruin', scrap: 123, goal: 'nights', target: 1 });
  const replies = Promise.all([a.next(isRoomJoined), a.next(isJoined), a.next((m) => isState(m) && m.s.scenario === 'forge')]);
  a.send({ t: 'startScenario', id: 'forge', key: 'a', code, pick: { kind: 'cog', aspect: 1 }, seed: 5, scrap: 999 });
  const [, seat, { s }] = await replies;
  assert.equal(seat.slot, 3);
  assert.deepEqual([s.map, s.teams[0].scrap, s.heroes[3].kind, s.heroes[3].aspect], ['ruin', 123, 'cog', 1]);
  match.wave = 9;
  match.teams[0].ember.hp = 0;
  await a.next((m) => isState(m) && m.s.phase === 'over');
  a.send({ t: 'getLeaderboard', board: 'scenario:forge' });
  assert.deepEqual((await a.next((m) => m.t === 'leaderboard')).entries, []);
  await a.close();
});

test('getReplay refuses a backed-up socket before attempting a large export', async t => {
  const { _transform } = DeflateRaw.prototype;
  let z;
  t.mock.method(DeflateRaw.prototype, '_transform', function (...args) { z = this; return _transform.apply(this, args); });
  const { port } = await withServer(t);
  const a = await connect(port);
  a.send({ t: 'join', slot: 0 });
  await a.next(isState);
  let bytes = 256 * 1024 + 1;
  t.mock.getter(WS.prototype, 'bufferedAmount', () => bytes);
  a.send({ t: 'getReplay' });
  assert.equal((await a.next(m => m.t === 'error')).error, 'slow_down');
  bytes = 0;
  Object.defineProperty(z, 'writableLength', { configurable: true, value: 256 * 1024 + 1 }); // still waiting to be compressed
  a.send({ t: 'getReplay' });
  assert.equal((await a.next(m => m.t === 'error' || m.t === 'replay')).error, 'slow_down', 'what waits to be compressed counts too');
  delete z.writableLength;
  bytes = 256 * 1024 - 1;
  Object.defineProperty(z, 'writableLength', { configurable: true, value: 1 });
  a.send({ t: 'getReplay' });
  assert.ok((await a.next(m => m.t === 'replay')).replay);
  await a.close();
});

test('server playback matches the final unrounded state and marks the wave, Eclipse and fallen Embers', async t => {
  // Shorten the match identically on both sides: two incoming shots end it just after dusk.
  function prepare(seed, opts) {
    const g = createGame(seed, opts);
    g.wave = 2;
    g.timer = 0.1;
    g.onlyEclipse = 'blood_moon';
    for (const h of g.heroes) if (h.team !== 0) Object.assign(h, { x: ARENA.x, y: ARENA.y });
    for (const { ember } of g.teams.slice(1)) {
      g.shots.push({ id: g.nextId++, team: -1, owner: -1, dmg: 1e6, x: ember.x - 150, y: ember.y, vx: 420, vy: 0, ttl: 1 });
    }
    return g;
  }
  let live;
  const { port } = await withServer(t, { seed: 123, newGame: (seed, opts) => live = prepare(seed, opts) });
  const a = await connect(port);
  a.send({ t: 'join', slot: 0 });
  a.send({ t: 'input', mx: 0.57541, my: 0.31249, aim: 1.234567, shoot: true });
  await a.next(m => isState(m) && m.s.phase === 'over');
  a.send({ t: 'getReplay' });
  const { replay } = parseReplay((await a.next(m => m.t === 'replay')).replay);
  const player = createReplayPlayer(replay, { createGameFn: prepare, stepFn: step });
  assert.deepEqual(player.seek(replay.totalTicks), live);
  assert.deepEqual(replay.markers.map(({ type, data }) => [type, data]), [
    ['wave', { wave: 3 }], ['eclipse', { eclipse: 'blood_moon', wave: 3 }],
    ['ember', { team: 1, wave: 3 }], ['ember', { team: 2, wave: 3 }], ['end', { winner: 0, wave: 3 }],
  ]);
  await a.close();
});

test('skip day marks partial Core capture and only the full boss gets a spawn marker', async t => {
  const { port } = await withServer(t, { newGame(seed, opts) {
    const g = createGame(seed, opts), h = g.heroes[0];
    g.core = { team: 0, x: h.x, y: h.y, prog: 3.5 };
    for (const mini of [true, false]) g.spawn.push({ type: 'colossus', team: 0, at: 0, mini });
    return g;
  } });
  const a = await connect(port);
  a.send({ t: 'join', slot: 0 });
  await a.next(isState);
  a.send({ t: 'skipDay' });
  await a.next(m => isState(m) && m.s.enemies.length === 2);
  a.send({ t: 'getReplay' });
  const { replay } = parseReplay((await a.next(m => m.t === 'replay')).replay);
  assert.deepEqual(replay.markers.map(({ type, data }) => [type, data]), [
    ['wave', { wave: 1 }], ['capture', { kind: 'capture', team: 0 }], ['boss', { type: 'colossus', wave: 1 }],
  ]);
  await a.close();
});

test('a room\'s replay can be fetched while it plays and once it is over, and parses', async (t) => {
  const { port } = await withServer(t);
  const a = await connect(port);
  a.send({ t: 'join', slot: AMBER_DART });
  await a.next(stateAfter(0.5), 'some play');
  a.send({ t: 'getReplay' });
  const live = await a.next((m) => m.t === 'replay');
  assert.equal(live.code, 'MAIN');
  const parsed = parseReplay(live.replay);
  assert.equal(parsed.ok, true, parsed.error);
  assert.ok(parsed.replay.totalTicks >= 25 && parsed.replay.summary === null);
  assert.ok(!live.replay.includes('"key"'));
  a.send({ t: 'getReplay' });
  assert.equal((await a.next((m) => m.t === 'error')).error, 'rate_limited');
  await a.close();

  const ended = await withServer(t, { newGame: firstOneEnds().newGame });
  const b = await connect(ended.port);
  b.send({ t: 'createRoom', key: 'b' });
  await b.next(isRoomJoined);
  b.send({ t: 'join', slot: 0 });
  await b.next((m) => isState(m) && m.s.phase === 'over');
  b.send({ t: 'getReplay' });
  const done = parseReplay((await b.next((m) => m.t === 'replay')).replay);
  assert.equal(done.ok, true, done.error);
  assert.deepEqual([done.replay.summary.winner, done.replay.totalTicks], [0, 1]);
  await b.close();
});

test('a Daily Run is ranked and the board is written to disk atomically, survives a restart, and a damaged file is ignored', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'emberhold-board-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const path = join(dir, 'data', 'leaderboard.json'); // its folder does not exist yet
  const date = new Date().toISOString().slice(0, 10), board = `daily:${date}`;
  const first = await startServer({ port: 0, leaderboardPath: path, newGame: firstOneEnds().newGame });
  const a = await connect(first.port);
  a.send({ t: 'join', slot: 0, daily: date, playerName: 'Ash' });
  await a.next((m) => isState(m) && m.s.phase === 'over' && m.s.daily === date, 'the run to end');
  let saved;
  for (let k = 0; k < 50 && !saved; k++) {
    saved = await readFile(path, 'utf8').catch(() => null); // written a moment after the match ends
    if (!saved) await new Promise((r) => setTimeout(r, 40));
  }
  const entries = JSON.parse(saved).entries;
  assert.deepEqual(entries.map((e) => [e.board, e.player, e.verified, e.hero]), [[board, 'Ash', true, 'anvil']]);
  assert.deepEqual(await readdir(join(dir, 'data')), ['leaderboard.json'], 'no temporary file is left behind');
  a.send({ t: 'getLeaderboard', board, limit: 10 });
  const ws = await a.next((m) => m.t === 'leaderboard');
  assert.deepEqual([ws.board, ws.entries.length, ws.boards], [board, 1, [board]]);
  await a.close();
  await first.close();

  // The day's match under house rules is not the day's match: it is played, and not ranked.
  const easy = await withServer(t, { newGame: firstOneEnds().newGame });
  const c = await connect(easy.port);
  c.send({ t: 'join', slot: 0, daily: date, playerName: 'Cheat', mutators: { startScrap: 500, botDifficulty: 'casual' } });
  await c.next((m) => isState(m) && m.s.phase === 'over' && m.s.daily === date, 'the easy run to end');
  assert.deepEqual((await getJson(easy.port, `/api/leaderboard?board=${board}`)).body.entries, []);
  await c.close();

  // Nor is a Citadel, which has one team. Another map cannot be asked for.
  const lone = await withServer(t, { newGame: (seed, opts) => { const g = createGame(seed, opts); g.teams[0].ember.hp = 0; return g; } });
  const d = await connect(lone.port);
  d.send({ t: 'join', slot: 0, daily: date, citadel: true, map: 'caldera', mutators: { map: 'caldera' } });
  const { s: day } = await d.next((m) => isState(m) && m.s.phase === 'over' && m.s.daily === date, 'the Citadel to end');
  assert.equal(day.map, createGame(1).map, 'the day has one map');
  assert.deepEqual((await getJson(lone.port, `/api/leaderboard?board=${board}`)).body.entries, []);
  await d.close();

  const second = await withServer(t, { leaderboardPath: path });
  const loaded = await getJson(second.port, `/api/leaderboard?board=${board}`);
  assert.deepEqual(loaded.body.entries.map((e) => e.player), ['Ash']);

  const broken = join(dir, 'broken.json');
  await writeFile(broken, '{"version":1,"entries":[');
  const third = await withServer(t, { leaderboardPath: broken });
  assert.deepEqual((await getJson(third.port, '/api/leaderboard')).body.boards, []);
});

test('guesses are counted for the address a trusted proxy names, and codes that name no room are counted too', async (t) => {
  const reasons = async (c, sends) => {
    const from = c.inbox.length, refused = () => c.inbox.slice(from).filter(isDenied);
    const all = c.next(() => refused().length === sends.length, 'every refusal');
    for (const m of sends) c.send(m);
    await all;
    return refused().map((m) => m.reason);
  };
  const guesses = (code, n) => Array.from({ length: n }, (_, k) => ({ t: 'joinRoom', code, passcode: `guess${k}`, key: 'guesser-key' }));
  const locked = async (port) => {
    const host = await connect(port);
    host.send({ t: 'createRoom', name: 'Den', passcode: 'hunter2', key: 'host-secret-key' });
    return [host, (await host.next(isRoomJoined, 'the room')).room.code];
  };

  // Behind a proxy every socket has the proxy's address: one player's wrong guesses must not shut the door on another.
  const proxied = await withServer(t, { trustProxy: true });
  const [host, code] = await locked(proxied.port);
  const pest = await connect(proxied.port, { 'cf-connecting-ip': '203.0.113.7' });
  assert.deepEqual(await reasons(pest, guesses(code, 6)), [...Array(5).fill('passcode'), 'slow_down']);
  const again = await connect(proxied.port, { 'cf-connecting-ip': '203.0.113.7' });
  assert.deepEqual(await reasons(again, guesses(code, 1)), ['slow_down'], 'a new socket from the same client is no new allowance');
  const friend = await connect(proxied.port, { 'cf-connecting-ip': '198.51.100.9' });
  friend.send({ t: 'joinRoom', code, passcode: 'hunter2', key: 'friend-key-1' });
  assert.equal((await friend.next((m) => isRoomJoined(m) || isDenied(m), 'an answer')).t, 'roomJoined', 'another client still gets in');

  // Trying codes until one answers is as slow: five that name no room, then nothing is looked up.
  const scanner = await connect(proxied.port, { 'cf-connecting-ip': '203.0.113.8' });
  const none = ['ZZZ2', 'ZZZ3', 'ZZZ4', 'ZZZ5', 'ZZZ6', 'ZZZ7'].filter((c) => c !== code).map((c) => ({ t: 'joinRoom', code: c, passcode: '', key: 'scanner-key' }));
  assert.deepEqual(await reasons(scanner, none), [...Array(5).fill('missing'), 'slow_down']);
  // Only the header the edge always writes is believed: the ones a client can write itself are no new address.
  const forger = await connect(proxied.port, { 'x-forwarded-for': '192.0.2.1', 'true-client-ip': '192.0.2.1' });
  assert.deepEqual(await reasons(forger, guesses(code, 5)), Array(5).fill('passcode'));
  const forgerAgain = await connect(proxied.port, { 'x-forwarded-for': '192.0.2.2', 'true-client-ip': '192.0.2.2' });
  assert.deepEqual(await reasons(forgerAgain, guesses(code, 1)), ['slow_down'], 'a forwarded address the client wrote buys no new allowance');
  await Promise.all([host, pest, again, friend, scanner, forger, forgerAgain].map((c) => c.close()));

  // Reached directly, a client could write those headers itself: they are not read, and the socket's address counts.
  const direct = await withServer(t);
  const [owner, room] = await locked(direct.port);
  const liar = await connect(direct.port, { 'cf-connecting-ip': '203.0.113.7' });
  assert.deepEqual(await reasons(liar, guesses(room, 5)), Array(5).fill('passcode'));
  const liarAgain = await connect(direct.port, { 'cf-connecting-ip': '203.0.113.99' });
  assert.deepEqual(await reasons(liarAgain, guesses(room, 1)), ['slow_down'], 'a made-up header buys no new allowance');
  await Promise.all([owner, liar, liarAgain].map((c) => c.close()));
});

test('serves icons, manifest and art assets with proper MIME types and blocks unsafe paths under assets/', async (t) => {
  const { port } = await withServer(t);
  const cases = [
    ['/favicon.ico', /image\/x-icon/],
    ['/favicon.svg', /image\/svg\+xml/],
    ['/apple-touch-icon.png', /image\/png/],
    ['/manifest.webmanifest', /application\/manifest\+json/],
    ['/assets/icon-192.png', /image\/png/],
    ['/assets/art-desktop-banner.webp', /image\/webp/],
    ['/assets/art-mobile-splash.png', /image\/png/],
  ];
  for (const [path, mime] of cases) {
    const res = await fetch(`http://127.0.0.1:${port}${path}`);
    assert.equal(res.status, 200, path);
    assert.match(res.headers.get('content-type') ?? '', mime, path);
    const etag = res.headers.get('etag');
    assert.match(etag ?? '', /^W\/"\d+-\d+"$/, path);
    assert.equal((await fetch(`http://127.0.0.1:${port}${path}`, { headers: { 'if-none-match': etag } })).status, 304, `${path} 304`);
  }
  const rawStatus = (path) => new Promise((resolve, reject) =>
    http.get({ port, host: '127.0.0.1', path }, (res) => (res.resume(), resolve(res.statusCode))).on('error', reject));
  for (const bad of ['/assets/../sim.js', '/assets/%2e%2e/sim.js', '/assets/evil.js', '/assets/index.html', '/assets/sub/icon-192.png']) {
    assert.equal(await rawStatus(bad), 404, bad);
  }
});

test('Thaw: a room takes its heroes and a classic hero\'s third Aspect, refuses an Aspect a hero does not have, and a sandbox opens on its maps', async (t) => {
  const { port } = await withServer(t);
  const a = await connect(port), b = await connect(port);
  a.send({ t: 'createRoom', key: 'a' });
  await a.next(isRoomJoined);
  a.send({ t: 'selectHero', slot: 0, kind: 'anvil', aspect: 2 });
  a.send({ t: 'selectHero', slot: 1, kind: 'kestrel', aspect: 1 });
  a.send({ t: 'selectHero', slot: 2, kind: 'loom' });
  for (const bad of [{ kind: 'loom', aspect: 2 }, { kind: 'anvil', aspect: 3 }, { kind: 'anvil', aspect: -1 }, { kind: 'anvil', aspect: 1.5 }, { kind: 'anvil', aspect: '2' }]) {
    a.send({ t: 'selectHero', slot: 0, ...bad });
    assert.equal((await a.next(isDenied)).reason, 'bad', JSON.stringify(bad));
  }
  const picked = await a.first((m) => isLobby(m) && Object.keys(m.heroChoices).length === 3, 'the picks');
  assert.deepEqual([picked.heroChoices[0], picked.heroChoices[1], picked.heroChoices[2]], [{ kind: 'anvil', aspect: 2 }, { kind: 'kestrel', aspect: 1 }, { kind: 'loom', aspect: 0 }]);
  a.send({ t: 'join', slot: 0 });
  const { s } = await a.next(isState, 'the match');
  assert.deepEqual(s.heroes.slice(0, 3).map((h) => [h.kind, h.aspect]), [['anvil', 2], ['kestrel', 1], ['loom', undefined]]);
  assert.equal(s.heroes[0].max, heroDef(s.heroes[0]).hp, 'a Gatekeeper on its own numbers');

  for (const map of ['marches', 'barge', 'hearthvein']) {
    const replies = Promise.all([b.next(isRoomJoined, map), b.next(isJoined, 'a seat'), b.next((m) => isState(m) && m.s.sandbox && m.s.map === map, 'its match')]);
    b.send({ t: 'startScenario', id: 'sandbox', key: 'b', map, heroChoices: { 0: { kind: 'vesper', aspect: 1 }, 1: { kind: 'dart', aspect: 2 }, 2: { kind: 'vesper', aspect: 2 } } });
    const [, , { s: box }] = await replies;
    assert.deepEqual(box.heroes.slice(0, 3).map((h) => [h.kind, h.aspect]), [['vesper', 1], ['dart', 2], ['patch', undefined]], map);
  }
  await Promise.all([a.close(), b.close()]);
});

test('a drafting room: the host starts the draft, turns are kept, and the match opens with what was drafted', async (t) => {
  const { port } = await withServer(t);
  const socks = await Promise.all([connect(port), connect(port), connect(port)]);
  const [host, rival, friend] = socks;
  const view = (c, pred, what) => c.first((m) => m.t === 'draft' && m.view && pred(m.view), what);
  host.send({ t: 'createRoom', key: 'h', playerName: 'H', mutators: { draftPick: true } });
  const { code } = (await host.next(isRoomJoined)).room;
  for (const [c, key] of [[rival, 'r'], [friend, 'f']]) {
    c.send({ t: 'joinRoom', code, key, playerName: key });
    await c.next(isRoomJoined);
  }
  host.send({ t: 'startDraft' });
  assert.equal((await host.next(isDenied)).reason, 'bad', 'nobody is seated');
  const seat = async (c, slot) => {
    const told = c.next((m) => isLobby(m) && m.seat === slot, `seat ${slot}`);
    c.send({ t: 'join', slot });
    await told;
  };
  await seat(host, 0);
  await seat(friend, AZURE_DART);
  await seat(friend, 1); // moving to another seat while waiting
  await seat(rival, AZURE_DART);
  assert.equal(host.inbox.some(isState), false, 'no match yet');
  rival.send({ t: 'startDraft' });
  assert.equal((await rival.next(isDenied)).reason, 'not_host');
  host.send({ t: 'startDraft' });

  const opened = await view(host, (v) => v.phase === 'map', 'the vote');
  assert.equal(opened.view.maps.length, 3);
  for (const c of socks) c.send({ t: 'draft', action: 'vote', map: 1 });
  const banning = (await view(host, (v) => v.phase === 'ban', 'the bans')).view;
  const bySlot = { 0: host, 1: friend, [AZURE_DART]: rival };
  const kinds = ['anvil', 'cinder', 'kestrel', 'loom', 'vesper'];
  let turn = banning.turn, n = 0;
  const picked = {};
  while (turn) {
    const cheat = socks.find((c) => c !== bySlot[turn.slot]);
    cheat.send({ t: 'draft', action: 'lock', kind: 'patch' });
    assert.equal((await cheat.next(isDenied)).reason, 'turn', 'a pick out of turn');
    const after = host.next((m) => m.t === 'draft' && (!m.view || m.view.turn?.slot !== turn.slot || m.view.turn.ban !== turn.ban), 'the next turn');
    if (!turn.ban) picked[turn.slot] = kinds[n];
    bySlot[turn.slot].send({ t: 'draft', action: 'lock', kind: kinds[n++], aspect: 0 });
    turn = (await after).view?.turn;
  }
  const { s } = await host.first(isState, 'the match');
  assert.equal(s.map, banning.maps[1]);
  assert.equal(s.heroes.length, TEAM_SIZE * 3);
  for (const [slot, kind] of Object.entries(picked)) assert.equal(s.heroes[slot].kind, kind, `slot ${slot} plays its pick`);
  assert.equal(Object.keys(picked).length, 3);
  for (const team of [0, 1, 2]) {
    const mine = s.heroes.slice(team * TEAM_SIZE, (team + 1) * TEAM_SIZE).map((h) => h.kind);
    assert.equal(new Set(mine).size, TEAM_SIZE, 'no repeats in a team');
    assert.ok(!mine.includes(kinds[0]) && !mine.includes(kinds[1]), 'the banned stay out');
  }
  await Promise.all(socks.map((c) => c.close()));
});

test('whoever is in the room without a seat when a draft starts gets a bot\'s seat after it', async (t) => {
  const { port } = await withServer(t);
  const host = await connect(port), watcher = await connect(port), cut = await connect(port);
  host.send({ t: 'createRoom', key: 'h', mutators: { draftPick: true } });
  const { code } = (await host.next(isRoomJoined)).room;
  for (const [c, key] of [[watcher, 'w'], [cut, 'c']]) {
    c.send({ t: 'joinRoom', code, key });
    await c.next(isRoomJoined);
  }
  for (const [c, slot] of [[host, 0], [cut, TEAM_SIZE]]) {
    const told = c.next((m) => isLobby(m) && m.seat === slot, `seat ${slot}`);
    c.send({ t: 'join', slot });
    await told;
  }
  host.send({ t: 'roomConfig', mutators: { draftPick: true, teams: 1 } }); // Azure's player loses the seat
  host.send({ t: 'startDraft' });
  const view = (pred, what) => host.first((m) => m.t === 'draft' && m.view && pred(m.view), what);
  await view((v) => v.phase === 'map', 'the vote');
  host.send({ t: 'draft', action: 'vote', map: 0 });
  await view((v) => v.turn?.slot === 0, 'the pick'); // one team alone bans nobody
  host.send({ t: 'draft', action: 'lock', kind: 'cinder' });
  const seats = [(await watcher.first(isJoined, 'the watcher\'s seat')).slot, (await cut.first((m) => isJoined(m) && m.slot < TEAM_SIZE, 'the cut player\'s seat')).slot];
  assert.deepEqual(seats.map((slot) => slot > 0 && slot < TEAM_SIZE), [true, true], String(seats));
  assert.notEqual(seats[0], seats[1]);
  await host.first((m) => isLobby(m) && m.running && m.drafted, 'the lobby says that the match began with a draft');
  const off = host.next((m) => isLobby(m) && !m.info.mutators.draftPick, 'Draft switched off');
  host.send({ t: 'roomConfig', mutators: { draftPick: false } });
  assert.equal((await off).drafted, true, 'which is for the next match');
  await Promise.all([host.close(), watcher.close(), cut.close()]);
});

test('a match that began without a draft is not drafted, though the host ticks Draft while it runs', async (t) => {
  const { port } = await withServer(t);
  const host = await connect(port);
  host.send({ t: 'createRoom', key: 'h' });
  await host.next(isRoomJoined);
  host.send({ t: 'join', slot: 0 });
  await host.first((m) => isLobby(m) && m.running && m.info, 'the match');
  const on = host.next((m) => isLobby(m) && m.info?.mutators.draftPick, 'Draft switched on');
  host.send({ t: 'roomConfig', mutators: { draftPick: true } });
  const { running, drafted } = await on;
  assert.deepEqual([running, drafted], [true, false]);
  await host.close();
});

test('a player back in a room whose draft was switched off meanwhile starts no match', async (t) => {
  const games = [], { port } = await withServer(t, { newGame: (seed, opts) => (games.push(1), createGame(seed, opts)) });
  const host = await connect(port), guest = await connect(port);
  host.send({ t: 'createRoom', key: 'h', mutators: { draftPick: true } });
  const { code } = (await host.next(isRoomJoined)).room;
  const sat = guest.first((m) => isLobby(m) && m.seat === 1, 'the seat');
  guest.send({ t: 'join', slot: 1, code, key: 'g' });
  await sat;
  const gone = host.next((m) => isLobby(m) && m.away.includes(1), 'the drop');
  await guest.close();
  await gone;
  host.send({ t: 'roomConfig', mutators: { draftPick: false } });
  await host.next((m) => isLobby(m) && !m.info.mutators.draftPick, 'no draft');
  const before = games.length, back = await connect(port);
  back.send({ t: 'join', slot: 1, code, key: 'g', match: '' });
  await back.next(isRoomJoined);
  back.send({ t: 'listRooms' });
  await back.next((m) => m.t === 'rooms');
  assert.equal(games.length, before);
  await Promise.all([host.close(), back.close()]);
});

test('a draft goes on past a dropped player, a late joiner gets a seat after it, and a rematch drafts again', async (t) => {
  const ends = firstOneEnds();
  const { port } = await withServer(t, { newGame: ends.newGame });
  const host = await connect(port), guest = await connect(port), late = await connect(port);
  const view = (c, pred, what) => c.first((m) => m.t === 'draft' && m.view && pred(m.view), what);
  host.send({ t: 'createRoom', key: 'h', mutators: { draftPick: true } });
  const { code } = (await host.next(isRoomJoined)).room;
  guest.send({ t: 'joinRoom', code, key: 'g' });
  await guest.next(isRoomJoined);
  for (const [c, slot] of [[host, 0], [guest, 1]]) {
    const told = c.next((m) => isLobby(m) && m.seat === slot, `seat ${slot}`);
    c.send({ t: 'join', slot });
    await told;
  }
  host.send({ t: 'startDraft' });
  await view(host, (v) => v.phase === 'map', 'the vote');

  for (let n = 0; n < 130; n++) guest.send({ t: 'draft', action: 'choose', kind: n % 2 ? 'dart' : 'anvil' }); // each is told to the whole room
  assert.equal((await guest.next(isDenied)).reason, 'busy');

  late.send({ t: 'joinRoom', code, key: 'l' });
  await view(late, (v) => v.you === -1, 'a watcher\'s view');
  late.send({ t: 'join', slot: 6 });
  assert.equal((await late.next(isDenied)).reason, 'draft');

  await guest.close();
  host.send({ t: 'draft', action: 'vote', map: 0 });
  await view(host, (v) => v.turn?.ban && v.turn.slot === 0, 'the ban');
  host.send({ t: 'draft', action: 'lock', kind: 'loom' });
  await view(host, (v) => v.turn && !v.turn.ban && v.turn.slot === 0, 'the pick');
  host.send({ t: 'draft', action: 'lock', kind: 'cinder' });
  const { slot } = await late.first(isJoined, 'a bot\'s seat');
  assert.equal(Math.floor(slot / TEAM_SIZE), 1, 'on a team with the fewest players');
  await host.first((m) => isState(m) && m.s.phase === 'over', 'the first match to end');

  late.send({ t: 'rematchVote' });
  await late.next((m) => isLobby(m) && m.info.rematch.votes === 1, 'the vote');
  const again = late.next((m) => m.t === 'draft' && m.view?.phase === 'map', 'a new draft');
  await host.close();
  assert.deepEqual(Object.keys((await again).view.players), [String(slot)], 'the player whose line dropped is not in it');
  await late.close();
});

test('a player away as the draft starts is not in it, and has their old seat after it', async (t) => {
  const { port } = await withServer(t), host = await connect(port), guest = await connect(port);
  host.send({ t: 'createRoom', key: 'h', mutators: { draftPick: true } });
  const { code } = (await host.next(isRoomJoined)).room;
  guest.send({ t: 'joinRoom', code, key: 'g' });
  await guest.next(isRoomJoined);
  for (const [c, slot] of [[host, 0], [guest, 1]]) {
    const told = c.next((m) => isLobby(m) && m.seat === slot, `seat ${slot}`);
    c.send({ t: 'join', slot });
    await told;
  }
  const gone = host.next((m) => isLobby(m) && m.away.includes(1), 'the drop');
  await guest.close();
  await gone;
  host.send({ t: 'startDraft' });
  await host.first((m) => m.t === 'draft' && m.view?.phase === 'map', 'the vote');
  const back = await connect(port);
  back.send({ t: 'join', slot: 1, code, key: 'g', match: '' });
  await back.first((m) => m.t === 'draft' && m.view?.you === -1, 'a watcher\'s view');
  host.send({ t: 'draft', action: 'vote', map: 0 });
  for (const [ban, kind] of [[true, 'loom'], [false, 'cinder']]) {
    await host.first((m) => m.t === 'draft' && m.view?.turn && !!m.view.turn.ban === ban && m.view.turn.slot === 0, kind);
    host.send({ t: 'draft', action: 'lock', kind });
  }
  assert.equal((await back.first(isJoined, 'the seat')).slot, 1);
  await Promise.all([host.close(), back.close()]);
});

test('once the open match is over, whoever takes a seat starts the next one with their own modes', async (t) => {
  const games = [], { port } = await withServer(t, { newGame: (...a) => (games.push(createGame(...a)), games.at(-1)) });
  const a = await connect(port), b = await connect(port), c = await connect(port);
  const main = async () => (await getJson(port, '/api/rooms')).body.rooms.map((r) => [r.status, r.mutators.map])[0];
  assert.deepEqual(await main(), ['lobby', ''], 'no map before a match');
  a.send({ t: 'join', slot: 0, key: 'a', map: 'spire' });
  await a.next(isJoined);
  assert.deepEqual(await main(), ['playing', 'spire']);
  const { match, over } = await b.first((m) => isLobby(m) && m.running);
  assert.equal(over, false);
  const told = b.next((m) => isLobby(m) && m.over, 'the end');
  for (const T of games[0].teams) T.ember.hp = 0;
  assert.deepEqual((await told).out, [false, false, false]);
  assert.deepEqual(await main(), ['lobby', '']);
  await a.close();
  c.send({ t: 'join', slot: 0, key: 'a', match }); // a dropped line comes back to the end screen
  await c.next(isJoined);
  assert.equal(games.length, 1);
  b.send({ t: 'join', slot: 1, endless: true, map: 'ruin' });
  await b.next(isJoined);
  assert.deepEqual([games.length, games[1].endless, games[1].map], [2, true, 'ruin']);
  await Promise.all([b.close(), c.close()]);
});

test('the room list counts the place kept for a dropped player', async (t) => {
  const { port } = await withServer(t), host = await connect(port), guest = await connect(port);
  host.send({ t: 'createRoom', key: 'h', mutators: { maxPlayers: 2 } });
  const { code } = (await host.next(isRoomJoined)).room;
  guest.send({ t: 'joinRoom', code, key: 'g' });
  await guest.next(isRoomJoined);
  const drop = host.next((m) => isLobby(m) && m.info.players === 1, 'the drop');
  await guest.close();
  await drop;
  const row = async () => (await getJson(port, '/api/rooms')).body.rooms.find((r) => r.code === code);
  assert.equal((await row()).players, 2);
  await host.close();
});

test('Random picks a map for every open match, and a join that names none keeps the first', async (t) => {
  for (const map of ['', undefined]) {
    const games = [];
    const { port } = await withServer(t, { seed: 8, newGame: (seed, opts) => (games.push(createGame(seed, opts)), games.at(-1)) });
    const c = await connect(port);
    c.send({ t: 'join', slot: 0, map });
    await c.next(isState, 'the match');
    for (const T of games[0].teams) T.ember.hp = 0;
    await c.next((m) => isState(m) && m.s.phase === 'over', 'its end');
    c.send({ t: 'restart' });
    await c.next((m) => isState(m) && m.s.phase === 'day', 'the next match');
    await c.close();
    assert.equal(games[0].map === games[1].map, map === undefined, games.map((g) => g.map).join());
  }
});
