import test from 'node:test';
import assert from 'node:assert/strict';
import { setFlagsFromString } from 'node:v8';
import { runInNewContext } from 'node:vm';
import {
  REPLAY_VERSION, REPLAY_SPEEDS, CAMERA_MODES,
  createReplayRecorder, exportReplay, parseReplay, createReplayPlayer,
  createReplayLibrary, replayTimelineSummary, computeInputStats,
  findHighlights, createHighlightReel, formatReplayTime,
} from '../public/replay.js';
import { createGame, step, ARENA, RULES_VERSION } from '../public/sim.js';
import { botInput } from '../public/bots.js';
import { campaignOrderWord, loadMissionPacks, sanitizeCampaignLaunch } from '../public/campaign.js';

const createGameFn = (seed, opts) => ({ seed, opts, x: 0, t: 0, shots: 0, builds: [], picks: [], actions: 0 });
function stepFn(s, inputs, dt) {
  for (const input of inputs) {
    if (!input) continue;
    s.x += input.mx;
    s.shots += Number(!!input.fire);
    if (input.build) s.builds.push(input.build);
    if (input.pick != null) s.picks.push(input.pick);
    if (input.q || input.sprint) s.actions++;
  }
  s.t += dt;
}
const play = (replay, checkpointEvery = 10) => createReplayPlayer(replay, { createGameFn, stepFn, checkpointEvery });

function fixture() {
  const rec = createReplayRecorder({ seed: 7, opts: { citadel: true }, tickRate: 10 });
  const expected = [createGameFn(7, { citadel: true })];
  for (let i = 0; i < 100; i++) {
    const inputs = [
      { mx: i < 40 ? 1 : -0.25, fire: i < 80, q: i === 10, pick: i === 35 ? 0 : null },
      { mx: 0.5, sprint: i === 30, build: i === 19 ? { type: 'wall', cx: 3, cy: 6 } : null },
    ];
    const s = structuredClone(expected.at(-1));
    stepFn(s, inputs, 0.1);
    expected.push(s);
    assert.ok(rec.recordTick(i, inputs));
  }
  rec.recordEvent(30, 'boss', { type: 'colossus' });
  rec.recordEvent(0, 'wave', { wave: 1 });
  rec.recordEvent(80, 'capture', { team: 0 });
  rec.recordEvent(100, 'end');
  const replay = rec.finalize({ winner: 0, wave: 1 });
  return { rec, replay, expected };
}

test('EHREP1 delta round trip reproduces every frame of an independent sim', () => {
  const { rec, replay, expected } = fixture();
  assert.equal(replay.version, 1);
  assert.equal(replay.magic, 'EHREP1');
  assert.equal(rec.tickCount(), 100);
  assert.equal(replay.deltas.length, 7);
  const json = exportReplay(rec);
  assert.equal(rec.sizeEstimate(), new TextEncoder().encode(json).length);
  assert.deepEqual(parseReplay(json), { ok: true, replay });
  assert.equal(replay.header.rules, RULES_VERSION);
  assert.equal(createReplayRecorder({ header: { rules: 99 } }).toObject().header.rules, RULES_VERSION, 'the recorder has the last word');
  const p = play(json);
  for (const frame of expected.slice(1)) assert.deepEqual(p.stepFrame(), frame);
  assert.equal(p.getProgress(), 1);
  assert.equal(p.getTotalTicks(), 100);
  assert.equal(rec.recordTick(100, []), false);
  assert.equal(rec.recordEvent(100, 'end'), false);
  assert.deepEqual(rec.finalize({ wave: 999 }), replay);
});

test('missing slots hold, explicit empty slots release, one-shots expire even across gaps', () => {
  const rec = createReplayRecorder();
  const input = {
    mx: 0.12346, my: -0.1268, aim: 1.55556, fire: true, use: true,
    q: true, r: true, sprint: true, reroll: true, pick: 0,
    build: { type: 'spikes', cx: 2, cy: 3 }, remove: { cx: 9, cy: 5 },
    ping: 'raid', pingPos: { x: 45.5, y: 22 },
  };
  rec.recordTick(0, { 4: input });
  rec.recordTick(8, { 1: { fire: true } });
  rec.recordTick(9, { 4: {} });
  rec.recordTick(10, {});
  const p = play(rec.toObject(), 3);
  assert.deepEqual(p.getInputsAt(0)[4], { ...input, mx: 0.123, my: -0.127, aim: 1.5556 });
  input.build.cx = 99;
  p.getInputsAt(0)[4].build.cx = 50;
  assert.equal(p.getInputsAt(0)[4].build.cx, 2);
  assert.deepEqual(p.getInputsAt(8)[4], { mx: 0.123, my: -0.127, aim: 1.5556, fire: true, use: true });
  assert.deepEqual(p.getInputsAt(9)[4], { mx: 0, my: 0, aim: 0, fire: false, use: false });
  assert.equal(p.getInputsAt(10)[1].fire, true);
  assert.deepEqual(p.getInputsAt(11), []);
  assert.equal(p.getTick(), 0);
  p.seek(11);
  assert.equal(p.getState().actions, 1);
  assert.equal(p.getState().shots, 12);
});

test('steady held samples take one row and changed fields only take one value', () => {
  const rec = createReplayRecorder({ maxTicks: 5001 });
  for (let i = 0; i < 5000; i++) rec.recordTick(i, [{ mx: 1, fire: true }]);
  rec.recordTick(5000, [{ mx: 1, aim: 1, fire: true }]);
  assert.equal(rec.recordTick(5001, []), false);
  assert.equal(rec.recordTick(20, []), false);
  assert.equal(rec.recordEvent(0, 'arbitrary'), false);
  const r = rec.toObject();
  assert.equal(r.deltas.length, 2);
  assert.equal(r.deltas[1][1].length, 3);
  assert.ok(rec.sizeEstimate() < 300);
});

test('a recording costs the server about as much memory as its file, not many times that', () => {
  setFlagsFromString('--expose-gc');
  const gc = runInNewContext('gc');
  const heap = () => (gc(), process.memoryUsage().heapUsed);
  const before = heap(), rec = createReplayRecorder({ seed: 3 });
  for (let i = 0; i < 20000; i++) rec.recordTick(i, Array.from({ length: 15 }, (_, k) => ({ mx: Math.sin(i + k), my: 0.5, aim: (i * 0.01 + k) % 3, fire: i % 7 === k })));
  const kept = heap() - before, text = exportReplay(rec);
  assert.ok(text.length > 1e6, 'a file worth measuring');
  assert.ok(kept < text.length * 4, `${kept} bytes kept for a file of ${text.length}`); // as arrays it was about 15 times the file
  assert.equal(text, JSON.stringify(rec.toObject()), 'the text and the object are the same file');
});

test('seek restores cursor and state from nearest cached checkpoint in both directions', () => {
  const { replay, expected } = fixture();
  const p = play(replay);
  for (const n of [99, 21, 65, 10, 0, 20, 90, 30, 32, 100]) {
    assert.deepEqual(p.seek(n), expected[n]);
    assert.equal(p.getTick(), n);
  }
  assert.ok(p.stats().checkpointHits >= 5);
  assert.ok(p.stats().simulatedTicks < 140);
  assert.deepEqual(p.stepFrame(-81), expected[19]);
  assert.equal(p.getInputsAt(19)[1].build.type, 'wall');
  assert.deepEqual(p.seek(-100), expected[0]);
  assert.deepEqual(p.seek(10000), expected[100]);
  assert.deepEqual(p.reset(), expected[0]);
  assert.equal(p.isPlaying(), false);
});

test('checkpoint eviction preserves deterministic rewind and supports the actual sim', () => {
  const rec = createReplayRecorder({ seed: 51 });
  const s = createGame(51);
  for (let i = 0; i < 180; i++) {
    const inputs = [{ mx: 1, my: 0.25, aim: 1.25, fire: true, sprint: i === 1 }];
    rec.recordTick(i, inputs);
    step(s, inputs);
  }
  const p = createReplayPlayer(rec.toObject(), { createGameFn: createGame, stepFn: step, checkpointEvery: 1 });
  p.seek(180);
  assert.ok(p.stats().checkpoints < 180);
  assert.ok(p.stats().checkpointBytes < 25 * 1024 * 1024);
  p.seek(2);
  p.seek(140);
  assert.equal(JSON.stringify(p.seek(180)), JSON.stringify(s));
});

test('playback clock accepts fractional seconds, clamps, and stops at the end', () => {
  const p = play(fixture().replay);
  assert.deepEqual(REPLAY_SPEEDS, [0.5, 1, 2, 4]);
  assert.equal(p.getSpeed(), 1);
  p.advance(5);
  assert.equal(p.getTick(), 0);
  p.play();
  p.setSpeed(0.5);
  p.advance(0.1);
  assert.equal(p.getTick(), 0);
  p.advance(0.1);
  assert.equal(p.getTick(), 1);
  p.toggle();
  p.advance(1);
  assert.equal(p.getTick(), 1);
  p.toggle();
  p.setSpeed(2);
  p.setSpeed(-1);
  assert.equal(p.getSpeed(), 2);
  p.advance(1);
  assert.equal(p.getTick(), 21);
  p.setSpeed(4);
  p.advance(5);
  assert.equal(p.getTick(), 100);
  assert.equal(p.isPlaying(), false);
  p.seek(0);
  p.play();
  p.pause();
  assert.equal(p.isPlaying(), false);
});

test('director priorities follow combat, contested objectives and Ember danger', () => {
  const p = play(fixture().replay);
  assert.deepEqual(CAMERA_MODES, ['director', 'follow', 'free']);
  const s = { enemies: [], heroes: [], teams: [] };
  assert.deepEqual(p.directorFocus(s), { x: ARENA.x, y: ARENA.y, reason: 'center' });
  s.teams = [{ ember: { x: 10, y: 20, hp: 9, max: 10 } }, { ember: { x: 30, y: 40, hp: 5, max: 10 } }, { alive: false, ember: { x: 1, y: 1, hp: 0, max: 10 } }];
  assert.deepEqual(p.directorFocus(s), { x: 30, y: 40, reason: 'ember' }, 'in a quiet moment an Ember, not empty ground');
  s.teams = [];
  s.heroes.push({ team: 0, x: 50, y: 60 }, { team: 1, x: 60, y: 60 });
  assert.equal(p.directorFocus(s).reason, 'battle');
  s.teams.push({ ember: { x: 900, y: 50, hp: 1, max: 100 } });
  s.enemies.push({ x: 920, y: 90, type: 'skitter' });
  assert.equal(p.directorFocus(s).reason, 'ember');
  s.heroes.push({ team: 1, x: 950, y: 40 });
  assert.equal(p.directorFocus(s).reason, 'raid');
  s.shrine = { x: 55, y: 55 };
  assert.equal(p.directorFocus(s).reason, 'shrine');
  delete s.shrine;
  s.core = { x: 55, y: 55 };
  assert.equal(p.directorFocus(s).reason, 'core');
  s.enemies.push({ x: 800, y: 30, type: 'colossus', slam: 0.1 });
  assert.equal(p.cameraTarget(s, 'director').reason, 'boss');
  assert.deepEqual(p.cameraTarget(s, 'follow', 1), { reason: 'follow', x: 60, y: 60 });
  assert.equal(p.cameraTarget(s, 'free'), null);
});

test('parser rejects malformed files, corrupt data, bounds violations and strips unsafe keys', () => {
  const { replay } = fixture();
  for (const raw of [null, undefined, 'bad', [], {}, { ...replay, magic: 'bad' },
    { ...replay, version: REPLAY_VERSION + 1 }, { ...replay, version: 0 }, { ...replay, version: '1' }, { ...replay, totalTicks: 1e12 }, { ...replay, tickRate: -2 },
    { ...replay, markers: [{ type: 'evil', tick: 1 }] }, { ...replay, deltas: [[0, [-1, 1, 0]]] }]) {
    assert.equal(parseReplay(raw).ok, false);
  }
  assert.equal(parseReplay({ ...replay, seed: 33 }).error, 'checksum_mismatch');
  replay.deltas[0][1][2] = 0;
  assert.equal(parseReplay(replay).error, 'checksum_mismatch');
  assert.throws(() => play(replay), /checksum/);
  const header = JSON.parse('{"__proto__":{"bad":1},"name":"é","nested":{"constructor":{}}}');
  const rec = createReplayRecorder({ header });
  assert.deepEqual(parseReplay(rec.toObject()).replay.header, { name: 'é', nested: {}, rules: RULES_VERSION });
  assert.equal({}.bad, undefined);
});

test('library evicts oldest, survives quota failure, isolates reads, and persists renames', () => {
  let json = 'oops';
  let full = false;
  const storage = {
    getItem: () => json,
    setItem(key, value) {
      if (full) throw new Error('quota');
      json = value;
    },
    removeItem() { json = null; },
  };
  const lib = createReplayLibrary(storage, { maxReplays: 2 });
  assert.deepEqual(lib.list(), []);
  const { rec, replay } = fixture();
  const first = lib.save(rec, { name: 'First' });
  const second = lib.save(replay);
  const third = lib.save(exportReplay(rec));
  assert.ok(first.ok && second.ok && third.ok);
  assert.equal(lib.get(first.id), null);
  assert.equal(lib.rename(second.id, ' New '), true);
  assert.equal(createReplayLibrary(storage).list()[1].name, 'New');
  lib.get(second.id).seed = 5;
  assert.equal(lib.get(second.id).seed, replay.seed);
  full = true;
  assert.equal(lib.save(rec).ok, false);
  assert.equal(lib.rename(second.id, 'Bad'), false);
  assert.equal(lib.list()[1].name, 'New');
  full = false;
  assert.equal(lib.remove(third.id), true);
  assert.equal(lib.clear(), true);
  assert.deepEqual(lib.list(), []);
  assert.equal(createReplayLibrary(null, { maxBytes: 10 }).save(rec).ok, false);
  assert.equal(createReplayLibrary().save('bad').ok, false);
});

test('an order held down tick after tick is one action, and a new press is another', () => {
  const { replay } = fixture(), q = [0, 1 << 5]; // bit 5 is q
  const held = { ...replay, totalTicks: 20, deltas: [[1, q], [2, q], [3, q], [9, q]] };
  const stats = computeInputStats(held, 0);
  assert.deepEqual([stats.q, stats.actions], [2, 2]);
});

test('analytics count spans and distinct orders, sort clips, and format long times', () => {
  const { replay } = fixture();
  const stats = computeInputStats(replay);
  assert.equal(stats.movingTicks, 200);
  assert.equal(stats.fireTicks, 80);
  assert.equal(stats.actions, 4);
  assert.equal(computeInputStats(replay, 1).build, 1);
  assert.equal(computeInputStats(replay, 0).pick, 1);
  assert.equal(replayTimelineSummary(replay).counts.boss, 1);
  assert.equal(formatReplayTime(3661), '1:01:01');
  assert.equal(formatReplayTime(90, 10), '00:09');
});


test('host can use exact quantized samples without changing caller inputs', () => {
  const rec = createReplayRecorder({ seed: 91 });
  const world = createGame(91);
  for (let i = 0; i < 180; i++) {
    const input = Object.freeze({ mx: 0.70710678, my: -0.70710678, aim: Math.PI / 3, fire: true, q: i === 7 });
    rec.recordTick(i, [input]);
    const normalized = rec.getLastInputs();
    assert.equal(normalized[0].mx, 0.707);
    assert.equal(normalized[0].aim, 1.0472);
    assert.equal(!!normalized[0].q, i === 7);
    step(world, normalized);
    normalized[0].mx = 0;
  }
  const p = createReplayPlayer(rec.finalize(), { createGameFn: createGame, stepFn: step });
  assert.equal(JSON.stringify(p.seek(180)), JSON.stringify(world));
});

test('timeline partitions events into waves and counts marker-only tails', () => {
  const rec = createReplayRecorder({ tickRate: 10 });
  rec.recordEvent(0, 'wave', 2);
  rec.recordEvent(4, 'eclipse', { kind: 'volatile' });
  rec.recordEvent(10, 'boss');
  rec.recordEvent(60, 'wave', 3);
  rec.recordEvent(66, 'ember');
  rec.recordEvent(80, 'end');
  const replay = rec.finalize();
  const summary = replayTimelineSummary(replay);
  assert.equal(summary.duration, 8);
  assert.deepEqual(summary.chapters.map(c => c.duration), [6, 2]);
  assert.deepEqual(summary.chapters[0].bosses, [10]);
  assert.deepEqual(summary.chapters[1].fallen, [66]);
  assert.equal(summary.chapters[0].eclipse, 'volatile');
  assert.equal(parseReplay({ ...replay, unknown: true }).ok, false);
  assert.equal(parseReplay({ ...replay, summary: { ...replay.summary, wave: -1 } }).ok, false);
});

test('a file is version 2 only once it holds a skipped day or an aim in the past, and version 1 files still play', () => {
  // As a version 1 browser wrote it: every bit it had, in its order.
  const old = '{"version":1,"magic":"EHREP1","header":{},"seed":5,"opts":{},"tickRate":60,"totalTicks":1,"deltas":[[0,[0,16383,1000,-500,15000,1,1,{"type":"wall","cx":1,"cy":2},{"cx":3,"cy":4},2,"raid",{"x":5,"y":6}]]],"markers":[],"summary":null,"checksum":"f1da3b28"}';
  const read = parseReplay(old);
  assert.equal(read.ok, true, read.error);
  assert.deepEqual(play(old).getInputsAt(0)[0], {
    mx: 1, my: -0.5, aim: 1.5, fire: true, use: true, q: true, r: true, sprint: true, reroll: true,
    build: { type: 'wall', cx: 1, cy: 2 }, remove: { cx: 3, cy: 4 }, pick: 2, ping: 'raid', pingPos: { x: 5, y: 6 },
  });
  const rec = createReplayRecorder({ seed: 5 });
  rec.recordTick(0, [{ mx: 1, fire: true }]);
  assert.equal(rec.toObject().version, 1);
  rec.recordTick(1, [{ mx: 1, fire: true, aimTick: 7 }, { skipDay: true }]);
  rec.recordTick(2, [{ mx: 1, fire: true, aimTick: 11 }, {}]); // out of range: the sim would not take it either
  assert.equal(rec.sizeEstimate(), new TextEncoder().encode(exportReplay(rec)).length);
  const replay = rec.toObject(), p = play(replay);
  assert.equal(replay.version, 2);
  assert.equal(parseReplay(replay).ok, true);
  assert.deepEqual([p.getInputsAt(1)[0].aimTick, p.getInputsAt(1)[1].skipDay], [7, true]);
  assert.deepEqual([p.getInputsAt(2)[0].aimTick, p.getInputsAt(2)[1].skipDay], [undefined, undefined], 'each is for one tick');
  assert.equal(computeInputStats(replay, 0).actions, 0, 'an aim is part of a shot, not an action');
  const forged = JSON.stringify({ ...replay, version: 1 });
  assert.equal(parseReplay(forged).error, 'invalid_mask', 'a version 1 file cannot hold them');
});

/** Run a search to its end: the shares it gave on the way, and its list. */
function search(gen) {
  const shares = [];
  for (;;) {
    const { done, value } = gen.next();
    if (done) return { shares, list: value };
    shares.push(value);
  }
}
/** A short match played by a script: `at[tick]` changes the world after that step. */
function staged(totalTicks, at, begin) {
  const rec = createReplayRecorder({ tickRate: 10 });
  for (let i = 0; i < totalTicks; i++) rec.recordTick(i, []);
  let tick;
  const createGameFn = (seed, opts) => {
    const s = createGame(seed, opts);
    tick = 0;
    begin?.(s);
    return s;
  };
  return search(findHighlights(rec.finalize(), { createGameFn, stepFn: s => { at[++tick]?.(s); } }));
}

test('the highlight search finds each kind of moment, and leaves out what came to nothing', () => {
  const night = s => { s.phase = 'night'; }, day = s => { s.phase = 'day'; };
  const hurt = (k, share) => s => { s.teams[k].ember.hp = s.teams[k].ember.max * share; };
  const down = (k, n) => s => { for (const h of s.heroes.filter(o => o.team === k).slice(0, n)) h.alive = false; };
  const pvp = i => s => { s.heroes[i].stats.pvp++; };
  let boss;
  const all = (...fns) => s => fns.forEach(fn => fn(s));
  const { list, shares } = staged(1500, {
    10: s => { s.core = { team: 1, prog: 6, x: 0, y: 0 }; },
    11: s => { s.core = { team: 0, prog: 1, x: 0, y: 0 }; },
    30: s => { s.core = null; s.teams[0].coreBuff = 1; },
    150: all(night, hurt(0, 0.05)), 160: hurt(0, 0.4), 250: day, // saved
    300: all(night, hurt(1, 0.1)), 310: s => { s.teams[1].alive = false; s.teams[1].ember.hp = 0; }, // not saved
    450: pvp(2), 460: pvp(2), 470: pvp(2),
    600: s => { boss = { type: 'colossus', team: 2, dead: false }; s.enemies.push(boss); },
    610: s => { boss.dead = true; s.enemies.length = 0; s.heroes[3].stats.kills++; },
    700: down(2, 4), 760: s => { s.heroes[10].alive = true; }, // alone for six seconds, and lived
    900: down(2, 4), 960: down(2, 5), // alone, and did not
    1200: s => { s.heroes[4].stats.pvp += 2; }, 1300: s => { s.heroes[4].stats.pvp++; }, // three kills, but ten seconds apart
  });
  assert.deepEqual(list.map(({ tick, kind, team, slot }) => [tick, kind, team, slot]), [
    [30, 'steal', 0, null], [150, 'save', 0, null], [310, 'ember', 1, null],
    [470, 'streak', 0, 2], [610, 'boss', 0, 3], [760, 'stand', 2, 14],
  ]);
  assert.deepEqual([0, 1, 2, 4].map(i => list[i].label), ['Amber took the Core from Azure', 'Amber Ember saved at 5%', 'Azure Ember fell', 'Colossus fell to Amber Cog']);
  assert.match(list[3].label, /^Amber \w+: 3 kills in 4 s, 3 of them heroes$/);
  assert.match(list[5].label, /^Jade \w+ stood alone for 6 s$/);
  assert.ok(shares.length > 100 && shares.every((v, i) => v > (shares[i - 1] ?? 0) && v <= 1), 'it stops often, and says how far it is');
});

test('at most twelve highlights, the best ones, no two clips overlapping', () => {
  const at = {};
  for (let n = 1; n <= 20; n++) for (let k = 0; k < 3 + n % 2; k++) at[n * 100 + k] = s => { s.heroes[1].stats.pvp++; };
  for (let k = 0; k < 3; k++) at[1050 + k] = s => { s.heroes[6].stats.pvp++; }; // five seconds after a better one
  const { list } = staged(2200, at);
  assert.equal(list.length, 12);
  assert.equal(list.filter(h => /4 kills/.test(h.label)).length, 10, 'the longer runs first');
  assert.ok(list.every((h, i) => !i || h.tick - list[i - 1].tick >= 80));
});

test('a real match gives the same highlights each time, and its search leaves checkpoints for the jumps', () => {
  const rec = createReplayRecorder({ seed: 1001 }), g = createGame(1001);
  for (let i = 0; i < 3000; i++) {
    rec.recordTick(i, g.heroes.map(h => ({ ...botInput(g, h.i), skipDay: i === 5 })));
    step(g, rec.getLastInputs());
  }
  const p = createReplayPlayer(rec.finalize(), { createGameFn: createGame, stepFn: step });
  const first = search(p.findHighlights()).list, before = p.stats();
  assert.deepEqual(search(p.findHighlights()).list, first);
  assert.equal(p.getTick(), 0, 'the match being watched is left where it was');
  assert.equal(before.checkpoints, 5);
  assert.equal(JSON.stringify(p.seek(3000)), JSON.stringify(g), 'the skipped day is in the replay');
  assert.equal(p.stats().simulatedTicks, 0);
});

test('a full checkpoint store still spans the match', () => {
  const rec = createReplayRecorder({ tickRate: 10 });
  for (let i = 0; i < 2000; i++) rec.recordTick(i, [{ mx: 1 }]);
  const p = play(rec.finalize(), 1);
  p.seek(2000);
  assert.equal(p.stats().checkpoints, 96);
  for (const tick of [100, 900, 1700]) {
    const before = p.stats().simulatedTicks;
    assert.equal(p.seek(tick).x, tick);
    assert.ok(p.stats().simulatedTicks - before <= 80, `a jump to ${tick} starts near it`);
  }
});

test('the highlight reel plays each clip in turn, then stops', () => {
  const p = play(fixture().replay), reel = createHighlightReel(p, 10);
  reel.next();
  reel.watch(true);
  assert.deepEqual([p.getTick(), p.isPlaying(), reel.watching()], [0, false, false], 'nothing to show yet');
  reel.load([{ tick: 20 }, { tick: 95 }]);
  reel.next();
  assert.deepEqual([p.getTick(), p.isPlaying()], [45, true], 'the first clip starts here already');
  reel.next();
  assert.equal(p.getTick(), 0, 'round to the first');
  reel.watch(true);
  p.seek(49);
  reel.step();
  assert.equal(p.getTick(), 49);
  p.seek(50);
  reel.step();
  assert.deepEqual([p.getTick(), reel.watching()], [45, true]);
  p.seek(100);
  reel.step();
  assert.deepEqual([reel.watching(), p.isPlaying()], [false, false]);
  reel.watch(true);
  reel.stop();
  p.seek(60);
  reel.step();
  assert.equal(p.getTick(), 60, 'a reel that was stopped does not move on');
});

test('a mission replay seeks to before a Retry checkpoint and still plays it', async () => {
  await loadMissionPacks();
  const opts = { campaign: sanitizeCampaignLaunch({ missionId: 'c01_landfall', difficulty: 'keeper' }) }, retryAt = 1230, end = 1500;
  const game = createGame(3, structuredClone(opts)), rec = createReplayRecorder({ seed: 3, opts: structuredClone(opts) });
  for (let tick = 0; tick < end; tick++) {
    const inputs = game.heroes.map((h) => botInput(game, h.i, true));
    if (tick === retryAt) inputs[opts.campaign.slot].ping = campaignOrderWord({ type: 'retryCheckpoint' });
    rec.recordTick(tick, inputs);
    step(game, rec.getLastInputs(), 1 / 60);
  }
  assert.equal(game.campaign.rt.retries, 1, 'the mission went back');
  const p = createReplayPlayer(rec.toObject(), { createGameFn: createGame, stepFn: step });
  p.seek(1220);
  p.seek(1210); // from the seek point at 1200, which is a copy
  assert.equal(JSON.stringify(p.seek(end)), JSON.stringify(game));
});
