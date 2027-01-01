// The Expedition Gauntlet: the run's record (pure, and seeded), what a Blessing or a Vow does in a match, the kit
// carried from stage to stage, and the whole flow over real WebSockets.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { mkdtemp, rm, readFile, writeFile } from 'node:fs/promises';
import {
  BLESSINGS, STAGES, STAGE_NIGHTS, VOWS, VOW_SCORE, WAYSTATION, applyExpeditionAction, createExpedition, expeditionActionError, expeditionLevel,
  finishStage, isoWeek, readExpeditionAction, sanitizeStage, scoreExpedition, setOut, stageLabel, stagePlan,
} from '../public/expedition.js';
import { createGame, step, startDay, startNight, spawnEnemy, structBaseHp, canBuild, BOSS_IDS, ENEMIES, MAP_IDS, RELIC_IDS, STRUCTS, TEAM_SIZE, TIER2 } from '../public/sim.js';
import { botInput } from '../public/bots.js';
import { createReplayRecorder, createReplayPlayer, exportReplay, parseReplay } from '../public/replay.js';
import { createLeaderboard } from '../public/rooms.js';
import { createUnpacker } from '../public/net.js';
import { startServer } from '../server.js';

/** The match of a run's present stage. */
const play = (run) => { const { seed, opts } = stagePlan(run); return createGame(seed, opts); };
/** That match, ended: cleared with the kit given, or lost on its second night. */
function ended(run, { won = true, relics = [], ember = 900, scrap = 100 } = {}) {
  const s = play(run);
  s.phase = 'over';
  s.winner = won ? 0 : -1;
  s.wave = run.stage * STAGE_NIGHTS + (won ? STAGE_NIGHTS : 2);
  if (!won) s.dusk = 1;
  s.teams[0].ember.hp = won ? ember : 0;
  s.teams[0].scrap = scrap;
  for (const h of s.heroes.slice(0, TEAM_SIZE)) h.relics = [...relics];
  return s;
}
const waystation = (seed = 5, end = {}) => finishStage(createExpedition({ seed }), ended(createExpedition({ seed }), end));
/** A stage's match with these Blessings and Vows, beside the same one without. */
function both(row, stage = 0) {
  const run = { ...createExpedition({ seed: 9 }), stage };
  return [play({ ...run, ...row }), play(run)];
}
/** Lets a night's enemy kill this hero, and gives the wait it then has. */
function downed(s, h) {
  Object.assign(h, { hp: 1, shield: 0, shieldMax: 0 });
  const e = spawnEnemy(s, Object.keys(ENEMIES)[0], 0, h.x + 20, h.y), deaths = h.stats.deaths;
  for (let n = 0; n < 600 && h.stats.deaths === deaths; n++) {
    h.hp = Math.min(h.hp, 1);
    step(s, s.heroes.map(() => null), 1 / 60);
  }
  assert.equal(h.stats.deaths, deaths + 1, 'it was killed');
  s.enemies.splice(s.enemies.indexOf(e), 1);
  return h.respawn;
}
const frozen = (v) => { if (v && typeof v === 'object') Object.values(Object.freeze(v)).forEach(frozen); return v; };

test('a run is seeded plain JSON: three maps and three Tyrants, none twice, and a week is the same for everybody', () => {
  for (let seed = 1; seed < 60; seed++) {
    const run = createExpedition({ seed });
    assert.deepEqual(run, createExpedition({ seed }));
    assert.deepEqual(JSON.parse(JSON.stringify(run)), run);
    assert.equal(new Set(run.maps).size, STAGES);
    assert.equal(new Set(run.tyrants).size, STAGES);
    assert.ok(run.maps.every((id) => MAP_IDS.includes(id)) && run.tyrants.every((id) => BOSS_IDS.includes(id)));
  }
  assert.notDeepEqual(createExpedition({ seed: 1 }), createExpedition({ seed: 2 }));
  assert.deepEqual(createExpedition({ week: '2027-W01', seed: 1 }), createExpedition({ week: '2027-W01', seed: 2 }));
  assert.notEqual(createExpedition({ week: '2027-W01' }).seed, createExpedition({ week: '2027-W02' }).seed);
});

test('isoWeek: a week starts on Monday, UTC, and belongs to the year of its Thursday', () => {
  for (const [day, week] of [['2026-12-31', '2026-W53'], ['2027-01-03', '2026-W53'], ['2027-01-04', '2027-W01'], ['2024-12-30', '2025-W01'], ['2023-01-01', '2022-W52'], ['2026-06-15', '2026-W25']]) {
    assert.equal(isoWeek(Date.parse(`${day}T00:00:00Z`)), week, day);
    assert.equal(isoWeek(Date.parse(`${day}T23:59:59Z`)), week, day);
  }
});

test('every step of a run gives a new record and leaves the old one alone', () => {
  const start = frozen(createExpedition({ seed: 5 })), won = frozen(finishStage(start, ended(start, { relics: RELIC_IDS.slice(0, 2) })));
  assert.equal(start.status, 'stage');
  assert.equal(won.status, 'waystation');
  assert.deepEqual([won.nights, won.felled, won.ember, won.salvage], [3, 1, 900, WAYSTATION.clear + 100 * WAYSTATION.scrapShare]);
  assert.deepEqual(won, finishStage(start, ended(start, { relics: RELIC_IDS.slice(0, 2) })), 'the offers come from the seed');
  assert.equal(new Set(won.offers.blessings).size, 3);
  assert.equal(new Set(won.offers.vows).size, 2);
  won.offers.relics.forEach((three, i) => assert.ok(three.length === 3 && three.every((id) => !won.kit[i].relics.includes(id)), 'a Relic it does not hold'));

  const forged = frozen(applyExpeditionAction(won, 1, { type: 'reforge', give: RELIC_IDS[0], take: won.offers.relics[1][0] }));
  assert.deepEqual(forged.kit[1].relics, [won.offers.relics[1][0], RELIC_IDS[1]]);
  assert.deepEqual(forged.kit[0], won.kit[0]);
  assert.deepEqual(forged.offers.reforged, [false, true, false, false, false]);
  const rich = frozen({ ...forged, salvage: 500 }), id = rich.offers.blessings[0], blessed = frozen(applyExpeditionAction(rich, 0, { type: 'bless', id }));
  assert.deepEqual([blessed.blessings, blessed.salvage], [[id], 500 - BLESSINGS[id].cost]);
  const lit = frozen(applyExpeditionAction(blessed, 0, { type: 'kindle' }));
  assert.deepEqual([lit.ember, lit.salvage], [1200, blessed.salvage - WAYSTATION.kindleCost]);
  const sworn = frozen(applyExpeditionAction(lit, 0, { type: 'vow', id: lit.offers.vows[0] }));
  assert.deepEqual(sworn.vows, [lit.offers.vows[0]]);
  const next = frozen(setOut(sworn));
  assert.deepEqual([next.status, next.stage, next.offers], ['stage', 1, null]);
  assert.equal(setOut(next), next, 'only a Waystation can be left');

  const second = frozen(finishStage(next, ended(next))), third = frozen(setOut(second)), end = finishStage(third, ended(third));
  assert.ok(!second.offers.blessings.includes(id) && !second.offers.vows.includes(sworn.vows[0]), 'what the run has is not offered again');
  assert.deepEqual([end.status, end.nights, end.felled], ['won', 9, 3]);
  assert.equal(finishStage(end, ended(third)), end, 'an ended run stays ended');
  const lost = finishStage(third, ended(third, { won: false }));
  assert.deepEqual([lost.status, lost.nights, lost.felled, lost.ember], ['lost', 7, 2, 0], 'the night the Ember fell in was not held');
});

test('empowered Relics stay empowered through a reforge', () => {
  const run = waystation(5, { relics: RELIC_IDS.slice(0, 2) });
  run.kit[0].empowered = [RELIC_IDS[0]];
  const take = run.offers.relics[0][1];
  assert.deepEqual(applyExpeditionAction(run, 0, { type: 'reforge', give: RELIC_IDS[0], take }).kit[0].empowered, [take]);
});

test('what the Waystation refuses', () => {
  const run = { ...waystation(5, { relics: RELIC_IDS.slice(0, 2) }), salvage: 200 }, { offers } = run;
  const error = (action, { r = run, slot = 0, host = true } = {}) => expeditionActionError(r, slot, readExpeditionAction(action), host);
  const forge = { type: 'reforge', give: RELIC_IDS[0], take: offers.relics[0][0] }, bless = { type: 'bless', id: offers.blessings[0] }, vow = { type: 'vow', id: offers.vows[0] };
  for (const action of [forge, bless, vow, { type: 'kindle' }, { type: 'ready', on: true }]) assert.equal(error(action), null, action.type);
  for (const junk of [null, 7, [], {}, { type: 'bless', id: 'constructor' }, { type: 'bless', id: 'nope' }, { type: 'vow' }, { type: 'reforge', give: 'x', take: 'y' }, { type: 'ready', on: 1 }, { type: 'toString' }]) assert.equal(error(junk), 'bad');
  for (const action of [bless, vow, { type: 'kindle' }]) assert.equal(error(action, { host: false }), 'not_host');
  assert.equal(error(forge, { host: false }), null, 'a guest reforges their own');
  for (const slot of [-1, 5, null]) assert.equal(error(forge, { slot }), 'seat');
  assert.equal(error(forge, { r: { ...run, status: 'stage' } }), 'closed');
  assert.equal(error(forge, { r: null }), 'closed');
  assert.equal(error(forge, { r: applyExpeditionAction(run, 0, forge) }), 'done');
  assert.equal(error({ ...forge, take: RELIC_IDS[1] }), 'offer', 'not one of the three');
  assert.equal(error({ ...forge, give: offers.relics[0][1] }), 'offer', 'not one it holds');
  assert.equal(error(bless, { r: applyExpeditionAction(run, 0, bless) }), 'done');
  assert.equal(error({ type: 'bless', id: Object.keys(BLESSINGS).find((id) => !offers.blessings.includes(id)) }), 'offer');
  assert.equal(error(bless, { r: { ...run, salvage: BLESSINGS[bless.id].cost - 1 } }), 'salvage');
  assert.equal(error({ type: 'vow', id: offers.vows[1] }, { r: applyExpeditionAction(run, 0, vow) }), 'done', 'one Vow at each stop');
  assert.equal(error({ type: 'kindle' }, { r: { ...run, ember: 1500 } }), 'whole');
  assert.equal(error({ type: 'kindle' }, { r: { ...run, salvage: 0 } }), 'salvage');
});

test('the score adds up from its parts, times each Vow', () => {
  const run = { ...waystation(), nights: 9, felled: 3, ember: 1001, vows: ['ash', 'dusk'] }, score = scoreExpedition(run);
  assert.deepEqual(score.parts.slice(0, 3).map((p) => p.points), [1800, 1500, 500]);
  assert.equal(score.sum, score.parts.reduce((n, p) => n + p.points, 0));
  assert.equal(score.total, Math.round(score.sum * VOW_SCORE ** 2));
  assert.equal(scoreExpedition({ ...run, vows: [] }).total, score.sum);
});

test('a stage is a Citadel match that goes on from the last one, with the party\'s kit', () => {
  const run = setOut(waystation(5, { relics: RELIC_IDS.slice(0, 3), ember: 700 })), s = play({ ...run, kit: run.kit.map((k, i) => (i ? k : { ...k, kind: 'kestrel', aspect: 1, empowered: [RELIC_IDS[0]], drafts: [6] })) });
  assert.ok(s.citadel);
  assert.deepEqual([s.map, s.wave, s.teams[0].ember.hp], [run.maps[1], 3, 700]);
  assert.equal(stageLabel(s), 'Stage 2 of 3, day 1');
  assert.deepEqual([s.heroes[0].kind, s.heroes[0].aspect], ['kestrel', 1]);
  assert.deepEqual(s.heroes[0].relics, RELIC_IDS.slice(0, 3));
  assert.deepEqual(s.heroes[0].empowered, [RELIC_IDS[0]]);
  assert.ok(s.heroes[0].draft, 'a draft it was owed is dealt at once');
  assert.equal(s.heroes[TEAM_SIZE].relics.length, 0);
  startNight(s);
  assert.equal(stageLabel(s), 'Stage 2 of 3, night 1');
  s.wave = 5;
  startNight(s);
  assert.equal(stageLabel(s), 'Stage 2 of 3, night 3');
  const bosses = [...s.enemies, ...s.spawn].map((e) => e.type ?? e).filter((type) => ENEMIES[type]?.boss);
  assert.deepEqual([...new Set(bosses)], [run.tyrants[1]], "the last night has the stage's own Tyrant");
  assert.ok(expeditionLevel({ wave: 1 }) < expeditionLevel({ wave: 9 }) && expeditionLevel({ wave: 0 }) > 0);
});

test('a stage ends at the dawn after its third night, or with the Ember', () => {
  const s = play(createExpedition({ seed: 5 })), idle = s.heroes.map(() => null);
  s.wave = 2;
  startNight(s);
  s.enemies.length = s.spawn.length = 0;
  step(s, idle, 1 / 60);
  assert.deepEqual([s.phase, s.winner], ['over', 0]);
  const lost = play(createExpedition({ seed: 5 }));
  lost.teams[0].ember.hp = 0;
  step(lost, idle, 1 / 60);
  assert.deepEqual([lost.phase, lost.winner], ['over', -1]);
});

test('what each Barge Blessing does in a match', () => {
  const seen = new Set(), bless = (id) => { seen.add(id); return both({ blessings: [id] }); };
  let [a, b] = bless('guns');
  const guns = a.structs.filter((st) => st.team === 0);
  assert.deepEqual([b.structs.length, guns.length], [0, 2]);
  assert.ok(guns.every((st) => st.type === 'turret' && st.tier === 2 && st.max === STRUCTS.turret.hp * TIER2 && st.cost === 0));
  for (let seed = 1; seed < 40; seed++) assert.equal(play({ ...createExpedition({ seed }), blessings: ['guns'] }).structs.length, 2, 'there is room for both on every map');
  [a, b] = bless('timbers');
  assert.equal(structBaseHp(a, 'wall'), STRUCTS.wall.hp * 1.15);
  assert.equal(structBaseHp(b, 'wall'), STRUCTS.wall.hp);
  [a, b] = bless('ferry');
  for (const [s, wait] of [[a, false], [b, true]]) {
    const h = s.heroes[0];
    assert.equal(downed(s, h) > 0, wait, "a hero's first death");
    Object.assign(h, { alive: true, hp: 1 });
    assert.ok(downed(s, h) > 0, 'the second one costs the wait');
  }
  [a, b] = bless('stores');
  assert.equal(a.teams[0].scrap, b.teams[0].scrap + 60);
  [a, b] = bless('rations');
  assert.equal(a.heroes[0].max, Math.round(b.heroes[0].max * 1.15));
  assert.equal(a.heroes[0].hp, a.heroes[0].max);
  [a, b] = bless('whetstone');
  assert.equal(a.heroes[0].damageDealtMult, 1.1);
  assert.notEqual(b.heroes[0].damageDealtMult, 1.1);
  [a, b] = bless('lanterns');
  assert.deepEqual([a.timer, a.dayLength], [b.timer + 12, b.dayLength + 12]);
  [a, b] = bless('tinder');
  for (const s of [a, b]) {
    s.teams[0].ember.hp = 500;
    startNight(s);
    startDay(s);
  }
  assert.equal(a.teams[0].ember.hp, b.teams[0].ember.hp + 100);
  assert.deepEqual([...seen].sort(), Object.keys(BLESSINGS).sort());
});

test('what each Shroud Vow does in a match: its curse, and one more Relic for every hero', () => {
  const seen = new Set(), vow = (id) => { seen.add(id); return both({ vows: [id] }); };
  let [a, b] = vow('ash');
  for (let night = 1; night <= 3; night++) {
    startNight(a);
    assert.equal(a.eclipse, 'ash_storm', `night ${night}`);
  }
  [a, b] = vow('bare');
  const { x, y } = a.teams[0].ember, at = (s) => { s.teams[0].scrap = 999; return canBuild(s, 0, 'wall', Math.floor(x / 40) + 3, Math.floor(y / 40) + 3); };
  Object.assign(a.heroes[0], { x: x + 60, y: y + 60 });
  Object.assign(b.heroes[0], { x: x + 60, y: y + 60 });
  assert.deepEqual([at(a), at(b)], ['type', null]);
  [a, b] = vow('marked');
  startNight(a);
  startNight(b);
  const elites = (s) => [...s.enemies, ...s.spawn].filter((e) => e.elite).length;
  assert.equal(elites(a), elites(b) + 2);
  [a, b] = vow('dusk');
  assert.equal(a.timer, b.timer - 15);
  [a, b] = vow('crown');
  const tyrant = (s) => spawnEnemy(s, 'colossus', 0, 500, 500).max;
  assert.ok(Math.abs(tyrant(a) / tyrant(b) - 1.4) < 0.01);
  assert.deepEqual([...seen].sort(), Object.keys(VOWS).sort());

  const kit = Array.from({ length: TEAM_SIZE }, () => ({ kind: 'anvil', aspect: 0, relics: RELIC_IDS.slice(0, 6), empowered: [], drafts: [] }));
  const dealt = (vows) => { const s = play({ ...createExpedition({ seed: 9 }), stage: 1, vows, kit }); startNight(s); startDay(s); return s.heroes[0].draft; };
  assert.ok(dealt([]).mastery, 'six Relics are the most without a Vow');
  assert.ok(!dealt(['dusk']).mastery, 'and seven with one');
});

test('a stage out of a file is rebuilt with known types', () => {
  const good = stagePlan(waystation()).opts.expedition;
  for (const junk of [null, undefined, 3, 'x', [], {}, { ...good, stage: 3 }, { ...good, stage: '1' }, { ...good, tyrant: 'constructor' }]) assert.equal(sanitizeStage(junk), null);
  const s = sanitizeStage({ ...good, ember: 1e9, blessings: ['guns', 'guns', 'toString'], vows: 'ash', kit: [null, { kind: 5, relics: ['x', RELIC_IDS[0], RELIC_IDS[0]], empowered: [RELIC_IDS[1]], drafts: [99] }], extra: 1 });
  assert.deepEqual([s.ember, s.blessings, s.vows, s.extra], [1500, ['guns'], [], undefined]);
  assert.deepEqual(s.kit[1], { kind: 5, aspect: undefined, relics: [RELIC_IDS[0]], empowered: [], drafts: [6] });
  assert.equal(createGame(3, { citadel: true, expedition: { stage: 9 } }).expedition, undefined);
});

test('a match with no expedition is untouched: the field is off the wire and nothing is drawn from the seed', () => {
  const s = createGame(77);
  assert.ok('expedition' in s && s.expedition === undefined);
  assert.ok(!JSON.stringify(s).includes('expedition'));
});

test('the replay of a stage with a carried kit plays back exactly, through its file', () => {
  const run = { ...setOut(waystation(5, { relics: RELIC_IDS.slice(0, 4) })), blessings: ['guns', 'rations'], vows: ['marked'] }, { seed, opts } = stagePlan(run);
  const s = createGame(seed, opts), recorder = createReplayRecorder({ seed, opts });
  for (let n = 0; n < 60 * 75 && s.phase !== 'over'; n++) {
    recorder.recordTick(n, s.heroes.map((_, i) => botInput(s, i)));
    step(s, recorder.getLastInputs(), 1 / 60);
  }
  assert.equal(s.phase, 'night');
  const file = parseReplay(exportReplay(recorder));
  assert.ok(file.ok);
  assert.deepEqual(file.replay.opts.expedition, JSON.parse(JSON.stringify(opts.expedition)));
  const player = createReplayPlayer(file.replay, { createGameFn: createGame, stepFn: step });
  assert.equal(JSON.stringify(player.seek(recorder.tickCount())), JSON.stringify(s));
});

// ---- Over real WebSockets -----------------------------------------------------------------------

async function connect(port) {
  const ws = new WebSocket(`ws://127.0.0.1:${port}`), inbox = [];
  ws.binaryType = 'arraybuffer';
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
  const next = (pred, what) => new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`timed out waiting for ${what}`)), 4000);
    waiting.push({ pred, resolve: (m) => (clearTimeout(timer), resolve(m)) });
  });
  const send = (m) => ws.send(JSON.stringify(m));
  return {
    ws, send, next,
    /** Sends an order and gives the server's answer to it, with the lobby that follows one that worked. */
    async order(action) {
      const answer = next((m) => m.t === 'expeditionResult', `the answer to ${action?.type}`), lobby = next((m) => m.t === 'lobby', 'the room to hear of it').catch(() => null);
      send({ t: 'expeditionAction', action });
      const got = await answer;
      return { ...got, run: got.ok ? (await lobby)?.expedition : null };
    },
    run: (status, stage) => next((m) => m.t === 'lobby' && m.expedition?.status === status && (stage === undefined || m.expedition.stage === stage), `a run at ${status}`),
    close: () => new Promise((resolve) => (ws.addEventListener('close', resolve), ws.close())),
  };
}
/** A server whose newest match the test can reach into. */
async function serve(t, options = {}) {
  let game;
  const server = await startServer({ port: 0, newGame: (seed, opts) => (game = createGame(seed, opts)), ...options });
  t.after(() => server.close());
  return {
    port: server.port, game: () => game,
    /** Ends the stage at the next tick: as if its last night had just been fought off, or the Ember had gone out. */
    end(won = true) {
      if (!won) return void (game.teams[0].ember.hp = 0);
      game.wave = game.expedition.last;
      game.phase = 'night';
      game.dusk ??= game.t;
      game.enemies.length = game.spawn.length = 0;
    },
  };
}
const start = (more) => ({ t: 'startExpedition', key: 'host', playerName: 'Wren', slot: 2, kind: 'patch', aspect: 0, ...more });

test('a player alone: the whole run, and a new one after it', async (t) => {
  const server = await serve(t), a = await connect(server.port);
  const joined = a.next((m) => m.t === 'joined', 'the seat'), room = a.next((m) => m.t === 'roomJoined', 'the room');
  a.send(start());
  assert.equal((await joined).slot, 2);
  assert.deepEqual([(await room).expedition, (await room).room.maxPlayers], [true, 1]);
  assert.equal((await a.order({ type: 'ready', on: true })).error, 'closed');
  for (let stage = 0; stage < 2; stage++) {
    server.game().heroes[2].relics.push(RELIC_IDS[stage]);
    const camp = a.run('waystation', stage);
    server.end();
    const { expedition: run } = await camp;
    assert.deepEqual([run.nights, run.felled, run.ready], [(stage + 1) * 3, stage + 1, []]);
    assert.ok(run.kit[2].relics.includes(RELIC_IDS[stage]));
    a.send({ t: 'rematchVote' });
    assert.equal((await a.next((m) => m.t === 'denied', 'no new run half way')).why, 'not_over');
    const next = a.run('stage', stage + 1);
    assert.ok((await a.order({ type: 'ready', on: true })).ok);
    await next;
    assert.deepEqual([server.game().wave, server.game().map], [(stage + 1) * 3, run.maps[stage + 1]]);
    assert.ok(server.game().heroes[2].relics.includes(RELIC_IDS[stage]), 'the kit came along');
  }
  const won = a.run('won');
  server.end();
  assert.equal((await won).expedition.nights, 9);
  const again = a.run('stage', 0);
  a.send({ t: 'rematchVote' });
  assert.deepEqual([(await again).expedition.nights, (await again).expedition.kit], [0, null]);
  assert.equal(server.game().heroes[2].relics.length, 0, 'a new run starts with nothing');
});

test('two players: each reforges their own hero, only the host buys, nothing is bought twice, and both must be ready', async (t) => {
  const server = await serve(t), a = await connect(server.port), b = await connect(server.port);
  const room = a.next((m) => m.t === 'roomJoined', 'the room');
  a.send(start({ maxPlayers: 5, passcode: 'pw' }));
  const { code } = (await room).room;
  const refused = b.next((m) => m.t === 'denied', 'the passcode to be asked for');
  b.send({ t: 'joinRoom', code, key: 'guest', playerName: 'Ash' });
  assert.equal((await refused).why, 'passcode');
  b.send({ t: 'joinRoom', code, key: 'guest', playerName: 'Ash', passcode: 'pw' });
  await b.next((m) => m.t === 'roomJoined', 'the guest to be let in');
  server.game().heroes.slice(0, 5).forEach((h, i) => (h.relics = [RELIC_IDS[i], RELIC_IDS[i + 6]]));
  server.game().teams[0].scrap = 1000;
  const camp = a.run('waystation', 0);
  server.end();
  const { expedition: run } = await camp, { offers } = run;
  assert.equal((await b.order({ type: 'ready', on: true })).error, 'seat', 'a guest with no seat has no say');
  const seated = b.next((m) => m.t === 'joined', 'a seat between the stages');
  b.send({ t: 'join', slot: 4, kind: 'dart' });
  await seated;

  const own = { type: 'reforge', give: RELIC_IDS[4], take: offers.relics[4][0] };
  assert.equal((await a.order(own)).error, 'offer', "not another player's hero");
  assert.deepEqual((await b.order(own)).run.kit[4].relics, [own.take, RELIC_IDS[10]]);
  assert.equal((await b.order({ type: 'reforge', give: own.take, take: offers.relics[4][1] })).error, 'done');
  for (const action of [{ type: 'bless', id: offers.blessings[0] }, { type: 'kindle' }, { type: 'vow', id: offers.vows[0] }]) assert.equal((await b.order(action)).error, 'not_host');
  for (const junk of [null, 'bless', { type: 'bless', id: '__proto__' }, { type: 'ready', on: 'yes' }]) assert.equal((await b.order(junk)).error, 'bad');
  const bought = await a.order({ type: 'bless', id: offers.blessings[0] });
  assert.equal(bought.run.salvage, run.salvage - BLESSINGS[offers.blessings[0]].cost);
  assert.equal((await a.order({ type: 'bless', id: offers.blessings[0] })).error, 'done');

  assert.deepEqual((await a.order({ type: 'ready', on: true })).run.ready, [2]);
  assert.deepEqual((await a.order({ type: 'ready', on: false })).run.ready, []);
  await b.order({ type: 'ready', on: true });
  assert.equal(server.game().phase, 'over', 'one of two is not enough');
  const off = b.run('stage', 1);
  await a.order({ type: 'ready', on: true });
  await off;
  const s = server.game();
  assert.deepEqual([s.heroes[4].kind, s.heroes[4].relics], ['forge', [own.take, RELIC_IDS[10]]], "the bot's hero and its kit, whatever the joiner asked for");
  assert.deepEqual(s.expedition.blessings, [offers.blessings[0]]);
});

test('a dropped line comes back to the same run, and a leaver is not waited for', async (t) => {
  const server = await serve(t), a = await connect(server.port), b = await connect(server.port);
  const room = a.next((m) => m.t === 'roomJoined', 'the room');
  a.send(start({ maxPlayers: 2 }));
  const { code } = (await room).room;
  b.send({ t: 'joinRoom', code, key: 'guest', playerName: 'Ash' });
  await b.next((m) => m.t === 'roomJoined', 'the guest');
  const lobby = b.next((m) => m.t === 'lobby' && m.humans[0], 'the seat');
  b.send({ t: 'join', slot: 0 });
  const { match } = await lobby;
  const gone = a.next((m) => m.t === 'lobby' && !m.humans[0], 'the drop');
  await b.close(); // the line drops in stage 1, and again once they were ready: the run goes on to stage 2 without it
  await gone;
  let camp = a.run('waystation', 0);
  server.end();
  await camp;
  const short = await connect(server.port), there = short.next((m) => m.t === 'joined', 'the Waystation');
  short.send({ t: 'join', slot: 0, key: 'guest', match, code, passcode: '' });
  await there;
  await short.order({ type: 'ready', on: true });
  const off = a.next((m) => m.t === 'lobby' && !m.humans[0], 'the second drop');
  await short.close();
  await off;
  const second = a.run('stage', 1);
  await a.order({ type: 'ready', on: true });
  await second;
  const back = await connect(server.port), seat = back.next((m) => m.t === 'joined', 'the seat back'), run = back.run('stage', 1);
  back.send({ t: 'join', slot: 0, key: 'guest', match, code, passcode: '' });
  assert.equal((await seat).slot, 0);
  assert.equal((await run).match, match);

  camp = a.run('waystation', 1);
  server.end();
  await camp;
  await a.order({ type: 'ready', on: true });
  const third = a.run('stage', 2);
  back.send({ t: 'leaveRoom' });
  await third;
});

test('a short drop at the Waystation: the run waits for the player, and the host is the host again', async (t) => {
  const server = await serve(t, { grace: 1.5 }), a = await connect(server.port), b = await connect(server.port);
  const room = a.next((m) => m.t === 'roomJoined', 'the room');
  a.send(start({ maxPlayers: 3, public: true }));
  const { code } = (await room).room;
  const seat = b.next((m) => m.t === 'joined', 'the seat');
  b.send({ t: 'join', slot: 0, code, key: 'guest', playerName: 'Ash' });
  await seat;
  const listed = b.next((m) => m.t === 'rooms', 'the list');
  b.send({ t: 'listRooms' });
  const row = (await listed).rooms.find((r) => r.code === code);
  assert.deepEqual([row.mutators.map, row.expedition], [server.game().map, 1], 'the list names the map being played');
  const camp = b.run('waystation', 0);
  server.end();
  const { match } = await camp;

  await b.order({ type: 'ready', on: true });
  const alone = b.next((m) => m.t === 'lobby' && !m.humans[2], 'the host to drop');
  await a.close();
  const waits = await alone;
  assert.deepEqual([waits.expedition.status, waits.expedition.away, waits.info.host], ['waystation', [2], true], 'nobody sets out without them');
  const back = await connect(server.port), again = back.next((m) => m.t === 'lobby' && m.humans[2], 'the seat back');
  back.send({ t: 'join', slot: 2, key: 'host', match, code });
  const now = await again;
  assert.deepEqual([now.expedition.status, now.expedition.away, now.info.host], ['waystation', [], true]);

  const second = b.run('stage', 1);
  await back.close();
  await second; // gone for longer than that: the others go on
  await b.close();
});

test('the host can kick a player the Waystation waits for', async (t) => {
  const server = await serve(t), a = await connect(server.port), b = await connect(server.port);
  const room = a.next((m) => m.t === 'roomJoined', 'the room');
  a.send(start({ maxPlayers: 3 }));
  const { code } = (await room).room;
  const seat = b.next((m) => m.t === 'joined', 'the seat');
  b.send({ t: 'join', slot: 0, code, key: 'guest' });
  await seat;
  const camp = a.run('waystation', 0);
  server.end();
  await camp;
  await a.order({ type: 'ready', on: true });
  const off = a.run('stage', 1);
  a.send({ t: 'kick', slot: 0 });
  await off;
});

/** A run for `players`, at its first Waystation, with the host in slot 2 and a guest in slot 0. */
async function atWaystation(t, players, options) {
  const server = await serve(t, options), host = await connect(server.port), guest = await connect(server.port);
  const room = host.next((m) => m.t === 'roomJoined', 'the room');
  host.send(start({ maxPlayers: players }));
  const { code } = (await room).room, seat = guest.next((m) => m.t === 'joined', 'the seat');
  guest.send({ t: 'join', slot: 0, code, key: 'guest', playerName: 'Ash' });
  await seat;
  const camp = host.run('waystation', 0);
  server.end();
  const { match } = await camp;
  /** A player back on a new connection, and the lobby that seats them. */
  const back = async (key, slot) => {
    const c = await connect(server.port), lobby = c.next((m) => m.t === 'lobby' && m.room === code && m.humans[slot], `${key} back in seat ${slot}`);
    c.send({ t: 'join', slot, code, key, match });
    return [c, await lobby];
  };
  return { server, host, guest, code, back };
}
const empty = (slot) => (m) => m.t === 'lobby' && m.expedition && !m.humans[slot];

test('a run waits for a player whose line dropped, though the last one there leaves', async (t) => {
  const { host, guest, code, back } = await atWaystation(t, 2), alone = host.next(empty(0), 'the drop');
  await guest.close();
  await alone;
  const out = host.next((m) => m.t === 'leftRoom', 'the way out');
  host.send({ t: 'leaveRoom' });
  await out;
  const [, lobby] = await back('guest', 0);
  assert.deepEqual([lobby.room, lobby.expedition.status, lobby.expedition.stage, lobby.info.host], [code, 'waystation', 0, true]);
});

test('a dropped host\'s seat, place and crown are kept from newcomers, in a full room too', async (t) => {
  for (const players of [2, 3]) {
    const { server, host, guest, code, back } = await atWaystation(t, players), alone = guest.next(empty(2), 'the drop');
    await host.close();
    const gone = await alone;
    assert.deepEqual([gone.away, gone.expedition.away, gone.info.host], [[2], [2], true]);
    const other = await connect(server.port), no = other.next((m) => m.t === 'denied', 'a refusal');
    other.send({ t: 'join', slot: 2, code, key: 'other' });
    assert.equal((await no).why, players === 2 ? 'full' : 'taken');
    const [, lobby] = await back('host', 2);
    assert.deepEqual([lobby.away, lobby.expedition.status, lobby.info.host], [[], 'waystation', true]);
  }
});

test('the host can let a dropped player go, and the others set out', async (t) => {
  const { host, guest } = await atWaystation(t, 2), alone = host.next(empty(0), 'the drop');
  await guest.close();
  await alone;
  await host.order({ type: 'ready', on: true });
  const off = host.run('stage', 1);
  host.send({ t: 'kick', slot: 0 });
  assert.deepEqual((await off).away, []);
});

test('a stand-in host can send the others off without the host, but not take the crown', async (t) => {
  const { host, guest, back } = await atWaystation(t, 2), alone = guest.next(empty(2), 'the drop');
  await host.close();
  await alone;
  await guest.order({ type: 'ready', on: true });
  const off = guest.run('stage', 1);
  guest.send({ t: 'kick', slot: 2 });
  await off;
  const [, lobby] = await back('host', 2);
  assert.deepEqual([lobby.expedition.stage, lobby.info.host], [1, true]);
});

test('a Waystation waits for a player until one deadline, however often their line drops', async (t) => {
  const grace = 2.5, { host, guest, back } = await atWaystation(t, 2, { grace });
  await host.order({ type: 'ready', on: true });
  await guest.close();
  const [again] = await back('guest', 0);
  await new Promise((r) => setTimeout(r, grace * 1000 + 100)); // here all along, past the deadline of that first drop
  const next = host.next(empty(0), 'the second drop');
  await again.close();
  assert.deepEqual([(await next).expedition.status, (await next).expedition.stage], ['stage', 1], 'the others go on at once');
});

test('a line that drops just before a stage is won is waited for at the Waystation, until that same deadline', async (t) => {
  const server = await serve(t, { grace: 2.5 }), a = await connect(server.port), b = await connect(server.port);
  const room = a.next((m) => m.t === 'roomJoined', 'the room');
  a.send(start({ maxPlayers: 2 }));
  const { code } = (await room).room, seat = b.next((m) => m.t === 'joined', 'the seat');
  b.send({ t: 'join', slot: 0, code, key: 'guest' });
  await seat;
  const gone = a.next(empty(0), 'the drop'), at = performance.now();
  await b.close();
  await gone;
  const camp = a.run('waystation', 0);
  server.end();
  await camp;
  const ready = a.next((m) => m.t === 'lobby' && m.expedition?.ready.includes(2), 'the host to be ready'), off = a.run('stage', 1);
  await a.order({ type: 'ready', on: true });
  assert.deepEqual([(await ready).expedition.status, (await ready).expedition.ready], ['waystation', [2]]);
  await off;
  assert.ok(performance.now() - at > 2300 && performance.now() - at < 4000, 'one deadline, from the drop');
});

test('a player removed while their line was down is told so, and comes back only by asking again', async (t) => {
  const { server, host, guest, code } = await atWaystation(t, 2), alone = host.next(empty(0), 'the drop');
  await guest.close();
  await alone;
  const gone = host.next((m) => m.t === 'lobby' && !m.away.length, 'the place let go');
  host.send({ t: 'kick', slot: 0 });
  const { match } = await gone, page = await connect(server.port), told = page.next((m) => m.t === 'kicked' || m.t === 'joined', 'the word');
  page.send({ t: 'join', slot: 0, code, key: 'guest', match });
  assert.equal((await told).t, 'kicked');
  const again = page.next((m) => m.t === 'joined', 'a seat');
  page.send({ t: 'joinRoom', code, key: 'guest' });
  page.send({ t: 'join', slot: 0, key: 'guest' });
  await again;
});

test('a player who was ready when their line dropped is still ready when they are back', async (t) => {
  const { host, guest, back } = await atWaystation(t, 2), alone = host.next(empty(0), 'the drop');
  await guest.order({ type: 'ready', on: true });
  await guest.close();
  await alone;
  const off = host.run('stage', 1);
  const [, lobby] = await back('guest', 0);
  assert.deepEqual([lobby.expedition.status, lobby.expedition.ready], ['waystation', [0]], 'and waits for the host');
  await host.order({ type: 'ready', on: true });
  await off;
});

test('a host who never sets out holds the others up for one wait only, and keeps seat and crown', async (t) => {
  const { host, guest } = await atWaystation(t, 2, { hostWait: 1 }), off = host.run('stage', 1), at = performance.now();
  const told = guest.next((m) => m.t === 'lobby' && m.expedition?.ready.includes(0), 'the guest to be ready');
  await guest.order({ type: 'ready', on: true });
  const run = (await told).expedition;
  assert.deepEqual([run.status, run.ready, run.leaves], ['waystation', [0], 1]);
  const lobby = await off;
  assert.ok(performance.now() - at > 900, 'not before the wait is over');
  assert.deepEqual([Object.keys(lobby.names), lobby.info.host, lobby.expedition.leaves], [['0', '2'], true, undefined]);
});

test('any order of the host starts that wait afresh, and it ends when somebody else is not ready', async (t) => {
  const { host, guest } = await atWaystation(t, 2, { hostWait: 1.2 }), pause = (ms) => new Promise((r) => setTimeout(r, ms));
  assert.equal((await host.order({ type: 'ready', on: false })).ok, true, 'nothing to wait for yet');
  const off = host.run('stage', 1);
  await guest.order({ type: 'ready', on: true });
  await pause(800);
  const asked = performance.now();
  assert.equal((await host.order({ type: 'ready', on: false })).run.leaves, 2, 'More time');
  await off;
  assert.ok(performance.now() - asked > 1100, 'a whole wait from the host\'s word');
});

test('a guest who is not ready is never sent off by the clock', async (t) => {
  const { host, guest } = await atWaystation(t, 2, { hostWait: 0.3 });
  const ready = async (c, on) => {
    const slot = c === host ? 2 : 0, told = c.next((m) => m.t === 'lobby' && m.expedition?.ready.includes(slot) === on, 'the word');
    await c.order({ type: 'ready', on });
    return { run: (await told).expedition };
  };
  assert.equal((await ready(host, true)).run.leaves, undefined, 'the host waits for a guest, or uses Kick');
  await ready(host, false);
  assert.equal((await ready(guest, true)).run.leaves, 1);
  assert.equal((await ready(guest, false)).run.leaves, undefined);
  await new Promise((r) => setTimeout(r, 500));
  assert.equal((await ready(host, true)).run.status, 'waystation');
});

test('a host who drops again at the same Waystation, after that deadline, is still the host', async (t) => {
  const grace = 2.5, { host, guest, back } = await atWaystation(t, 2, { grace });
  await host.close();
  const [again] = await back('host', 2);
  await new Promise((r) => setTimeout(r, grace * 1000 + 100));
  const next = guest.next((m) => m.t === 'lobby' && m.expedition?.away.includes(2), 'the second drop');
  await again.close();
  await next;
  const [, lobby] = await back('host', 2);
  assert.equal(lobby.info.host, true);
});

test('Waystation orders are limited, and a start that makes no sense is refused', async (t) => {
  const server = await serve(t), a = await connect(server.port);
  for (const [m, why] of [[start({ key: '' }), 'key'], [start({ passcode: 7 }), 'bad']]) {
    const denied = a.next((r) => r.t === 'denied', why);
    a.send(m);
    assert.equal((await denied).why, why);
  }
  a.send(start({ slot: 99, maxPlayers: 1e9, kind: 'constructor' }));
  assert.equal((await a.next((m) => m.t === 'joined', 'a seat all the same')).slot, 0);
  let busy = false;
  for (let n = 0; n < 200 && !busy; n++) busy = (await a.order({ type: 'nope' })).error === 'busy';
  assert.ok(busy);
  const denied = a.next((m) => m.t === 'denied', 'no change of rules');
  a.send({ t: 'roomConfig', mutators: { startScrap: 500 } });
  assert.equal((await denied).why, 'expedition');
});

test("the Weekly Expedition is ranked on its week's board, a free run is not, and old weeks are cleared from the file", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'emberhold-week-')), path = join(dir, 'board.json');
  t.after(() => rm(dir, { recursive: true, force: true }));
  const board = `expedition:${isoWeek(Date.now())}`, kept = `expedition:${isoWeek(Date.now() - 14 * 86400e3)}`, old = `expedition:${isoWeek(Date.now() - 60 * 86400e3)}`;
  const past = createLeaderboard();
  for (const name of [kept, old]) assert.ok(past.submit({ board: name, player: 'Past', hero: 'dart', wave: 4, score: 900, seconds: 700, recordedAt: Date.now(), verified: true }));
  await writeFile(path, JSON.stringify(past.toJSON()));
  const server = await serve(t, { leaderboardPath: path }), a = await connect(server.port);
  for (const weekly of [false, true]) {
    const begun = a.run('stage', 0);
    a.send(start({ weekly }));
    const { expedition: run } = await begun;
    assert.equal(run.week, weekly ? isoWeek(Date.now()) : '');
    const lost = a.run('lost');
    server.end(false);
    const total = scoreExpedition((await lost).expedition).total;
    const answer = a.next((m) => m.t === 'leaderboard' && m.board === board, 'the board');
    a.send({ t: 'getLeaderboard', board, limit: 10 });
    const { entries } = await answer;
    assert.deepEqual(entries.map((e) => [e.player, e.hero, e.score, e.verified]), weekly ? [['Wren', 'patch', total, true]] : []);
    a.send({ t: 'leaveRoom' });
    await a.next((m) => m.t === 'leftRoom', 'the way out');
  }
  let boards = [];
  for (let n = 0; n < 50 && !boards.includes(board); n++) {
    await new Promise((r) => setTimeout(r, 40));
    boards = JSON.parse(await readFile(path, 'utf8')).entries.map((e) => e.board);
  }
  assert.deepEqual(boards.sort(), [kept, board].sort());
});

test('a Tyrant felled on the night the Ember falls still counts in the score', () => {
  const run = createExpedition({ seed: 20 }), s = play(run);
  for (let n = 0; n < STAGE_NIGHTS; n++) { s.enemies.length = s.spawn.length = 0; if (s.phase === 'night') startDay(s); startNight(s); }
  const lose = (left) => { // the Ember falls with these still about
    const end = structuredClone(s);
    end.spawn = [];
    end.enemies = left;
    Object.assign(end, { phase: 'over', winner: -1 });
    return scoreExpedition(finishStage(run, end)).parts[1];
  };
  const type = run.tyrants[0];
  assert.deepEqual(lose([{ type: 'breaker' }, { type, mini: true }, { type, mirage: 4 }]), { label: '1 of 3 Tyrants felled', points: 500 });
  assert.equal(lose([{ type }]).points, 0, 'it still stands');
  const early = structuredClone(s);
  Object.assign(early, { phase: 'over', winner: -1, wave: 2, spawn: [], enemies: [] });
  assert.equal(finishStage(run, early).slain, false, 'and it had not come yet');
});

test('the last enemy takes the Ember or the Cradle with it: the run is lost, and no dawn mends it first', () => {
  const tinder = play({ ...createExpedition({ seed: 9 }), blessings: ['tinder'] }), escort = createGame(5, { march: true, citadel: true });
  for (const s of [tinder, escort]) {
    s.wave = 2;
    startNight(s);
    s.spawn.length = s.enemies.length = 0;
    const ember = s.march ?? s.teams[0].ember, e = spawnEnemy(s, 'sapper', 0, ember.x + 60, ember.y);
    ember.hp = 10;
    for (const h of s.heroes) Object.assign(h, { x: ember.x + 900, y: ember.y });
    e.fuse = 0.05;
    for (let n = 0; n < 10 && s.phase !== 'over'; n++) step(s, [], 1 / 60);
    assert.deepEqual([s.phase, s.winner, ember.hp], ['over', -1, 0]);
  }
});

test('two Eclipse nights in a row differ across stages too', () => {
  let asked = 0;
  for (let seed = 1; seed <= 60; seed++) {
    let run = createExpedition({ seed }), last = null;
    for (let stage = 0; stage < STAGES; stage++) {
      const s = play(run);
      s.wave = (stage + 1) * STAGE_NIGHTS - 1;
      startNight(s);
      assert.notEqual(s.eclipse, last, `seed ${seed}, stage ${stage + 1}`);
      last = s.eclipse;
      asked++;
      Object.assign(s, { phase: 'over', winner: 0, spawn: [], enemies: [] });
      run = setOut(finishStage(run, s));
    }
  }
  assert.equal(asked, 60 * STAGES);
});
