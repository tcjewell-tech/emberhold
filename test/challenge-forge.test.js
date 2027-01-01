import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  FORGE_DEFAULTS, FORGE_GOALS, sanitizeForge, encodeForge, decodeForge, forgeOpts, forgeMedals, forgeSummary,
  createForgeStore,
} from '../public/challenge-forge.js';
import { createScenarioStore, evaluateScenarioMedal, outpostSpot, HOLLOW_NIGHT } from '../public/scenarios.js';
import { createGame, step, snapshot, canBuild, startNight, spawnEnemy, addStruct, cellOf, ARENA, TEAMS, STRUCTS, ECLIPSE_IDS } from '../public/sim.js';
import { checksum, encodeBytes } from '../public/rooms.js';
import { createReplayRecorder, parseReplay, exportReplay, createReplayPlayer } from '../public/replay.js';

const forge = (def, pick, seed = 7) => createGame(seed, forgeOpts({ ...FORGE_DEFAULTS, ...def }, pick));
const official = (id, seed = 7) => createGame(seed, { scenario: id });
const run = (s, seconds) => { for (let i = 0; i < seconds * 60 && s.phase !== 'over'; i++) step(s, []); };
const calm = (s) => { s.spawn = []; s.enemies = []; };

test('a definition is rebuilt with known types and bounds', () => {
  const def = sanitizeForge({
    title: '  Ash   and\u202e tide  and a very long tail here', map: 'atlantis', stake: '9', eclipse: 'nope', hero: 'nobody',
    aspect: 2, banned: ['spikes', 'wall', 'wall', 'bogus'], scrap: -5, day: 9999, waves: 'x', tyrants: 'yes', goal: 'cores', target: 99,
    extra: 1,
  });
  assert.deepEqual(def, {
    ...FORGE_DEFAULTS, title: 'Ash and tide and a very', stake: 5, banned: ['wall', 'spikes'], scrap: 0, day: 120,
    goal: 'cores', target: FORGE_GOALS.cores.max,
  });
  assert.deepEqual(sanitizeForge(null), { ...FORGE_DEFAULTS, banned: [] });
});

test('a code round trips, stays under 300 characters and is refused whole with a reason', () => {
  const widest = sanitizeForge({
    title: '\u{1F525}'.repeat(24), map: 'hearthvein', stake: 5, eclipse: 'shroud_fall', hero: 'kestrel', aspect: 1,
    banned: Object.keys(STRUCTS), scrap: 500, day: 120, waves: 200, tyrants: true, goal: 'tyrants', target: 10,
  });
  const code = encodeForge(widest);
  assert.match(code, /^EHSC1\./);
  assert.ok(code.length < 300, String(code.length));
  assert.deepEqual(decodeForge(`  ${code}\n`), { ok: true, def: widest });

  const signed = (value) => {
    const payload = encodeBytes(new TextEncoder().encode(typeof value === 'string' ? value : JSON.stringify(value)));
    return `EHSC1.${payload}.${checksum(payload)}`;
  };
  const row = ['t', 'glacier', 0, '', '', 0, 0, 60, 50, 100, false, 'nights', 3];
  assert.equal(decodeForge(signed(row)).ok, true);
  const why = (text) => decodeForge(text).error;
  assert.equal(why(undefined), 'format');
  assert.equal(why('hello'), 'format');
  assert.equal(why('EHSC1.abc'), 'format');
  assert.equal(why(`EHSC1.${'a'.repeat(500)}.00000000`), 'format');
  assert.equal(why('EHSC2.abc.00000000'), 'version');
  assert.equal(why(code.slice(0, -1) + (code.endsWith('0') ? '1' : '0')), 'checksum');
  assert.equal(why(signed('not json')), 'data');
  assert.equal(why(signed({ title: 't' })), 'data');
  assert.equal(why(signed([...row, 1])), 'data');
  assert.equal(why(signed(row.with(1, 'atlantis'))), 'data');
  assert.equal(why(signed(row.with(6, 1 << 30))), 'data');
  assert.equal(why(signed(row.with(12, 4000))), 'data');
});

test('medal bars and the summary follow from the goal', () => {
  assert.deepEqual(forgeMedals({ goal: 'nights', target: 3 }), { bronze: 3, silver: 5, gold: 6 });
  assert.deepEqual(forgeMedals({ goal: 'relics', target: 99 }), { bronze: 4, silver: 6, gold: 8 });
  assert.deepEqual(forgeMedals({ goal: 'tyrants', target: 1 }), { bronze: 1, silver: 2, gold: 3 });
  const words = forgeSummary({ goal: 'cores', target: 2, banned: ['wall'], eclipse: 'iron_tide', tyrants: true });
  assert.match(words, /^Take 2 Cores on .+ Two rival teams want them too\./);
  assert.match(words, /Every night is under Iron Tide\. A Tyrant walks every night\. Banned: Wall\. Bronze at 2, silver at 3, gold at 4\./);
});

test('a forged match applies every part of its definition', () => {
  const s = forge({
    map: 'ruin', stake: 3, eclipse: 'blood_moon', hero: 'prism', aspect: 1, banned: ['wall'], scrap: 222, day: 25, waves: 150,
    goal: 'nights', target: 2,
  });
  const h = s.heroes[s.scenarioProgress.slot];
  assert.deepEqual([s.scenario, s.map, s.stake, s.citadel, s.endless], ['forge', 'ruin', 3, true, true]);
  assert.deepEqual([h.kind, h.aspect, h.team], ['prism', 1, 0]);
  assert.deepEqual([s.teams[0].scrap, s.dayLength, s.timer, s.waveScale, s.eclipse], [222, 25, 25, 1.5, 'blood_moon']);
  assert.equal(canBuild(s, h.i, 'wall', cellOf(h.x) + 1, cellOf(h.y)), 'type');
  assert.equal(JSON.parse(snapshot(s)).scenarioProgress.forge.title, 'My challenge');

  const rivals = forge({ goal: 'cores', target: 1 });
  assert.deepEqual([rivals.citadel, rivals.endless, rivals.teams.filter((t) => t.alive).length], [false, false, 3]);
});

test('a free challenge takes the player\'s own hero, in that hero\'s place', () => {
  const s = forge({}, { kind: 'cog', aspect: 1 });
  assert.equal(s.scenarioProgress.slot, 3);
  assert.deepEqual([s.heroes[3].kind, s.heroes[3].aspect], ['cog', 1]);
  assert.equal(forge({}).scenarioProgress.slot, 0, 'nobody chosen: the Anvil');
  assert.equal(forge({ hero: 'dart' }, { kind: 'cog' }).heroes[1].kind, 'dart', 'a locked hero wins');
});

test('forged goals count Tyrants, Cores and Relics, and grant medals from the match', () => {
  const tyrants = forge({ tyrants: true, goal: 'tyrants', target: 1 });
  startNight(tyrants);
  run(tyrants, 0.1);
  const boss = tyrants.enemies.find((e) => e.type === 'colossus');
  assert.ok(boss, 'a Tyrant on the first night');
  tyrants.enemies = tyrants.enemies.filter((e) => e !== boss);
  run(tyrants, 0.1);
  assert.deepEqual(evaluateScenarioMedal('forge', tyrants), {
    id: 'forge', metric: 'bosses', value: 1, medal: 'bronze', passed: true, nextTarget: 2, summary: '1 boss · bronze medal',
  });

  const cores = forge({ goal: 'cores', target: 1 });
  cores.teams[0].coreBuff = 1;
  cores.fx.push({ id: cores.nextId++, kind: 'capture', x: 0, y: 0, r: 1, team: 0, ttl: 0.1, owner: undefined, aim: undefined, cone: undefined, tag: undefined });
  run(cores, 0.5);
  assert.equal(evaluateScenarioMedal('forge', cores).value, 1);

  const relics = forge({ goal: 'relics', target: 1 });
  relics.heroes[relics.scenarioProgress.slot].relics.push('salvager');
  run(relics, 0.1);
  assert.equal(evaluateScenarioMedal('forge', relics).medal, 'bronze');

  assert.equal(createScenarioStore(null).get('forge'), null, 'no scorecard of the official kind');
});

test('a challenge to take Cores has days long enough to take one', () => {
  assert.equal(sanitizeForge({ goal: 'cores', day: 15 }).day, 25);
  assert.equal(sanitizeForge({ goal: 'nights', day: 15 }).day, 15);
  const s = forge({ goal: 'cores', target: 1, day: 15 });
  Object.assign(s, { wave: 1, phase: 'day', timer: s.dayLength, coreSpawned: false });
  for (let n = 0; n < s.dayLength * 60 && s.phase === 'day'; n++) {
    if (s.core) for (const h of s.heroes) if (h.team === 0) Object.assign(h, { x: s.core.x + h.i * 8, y: s.core.y });
    step(s, []);
  }
  assert.equal(evaluateScenarioMedal('forge', s).value, 1);
});

test('a forged match is the same from the same seed, and its replay plays back exactly', () => {
  const opts = forgeOpts({ ...FORGE_DEFAULTS, tyrants: true, eclipse: 'volatile', day: 15 }, { kind: 'dart' });
  const live = createGame(91, opts);
  const recorder = createReplayRecorder({ seed: 91, opts });
  const inputs = (t) => ({ [live.scenarioProgress.slot]: { mx: t % 120 < 60 ? 1 : -1, my: 0, aim: t / 50, fire: true } });
  for (let t = 0; t < 1500; t++) {
    recorder.recordTick(t, inputs(t));
    step(live, Object.assign([], recorder.getLastInputs?.() ?? inputs(t)));
  }
  recorder.seal({ durationTicks: recorder.tickCount(), winner: null, wave: live.wave, stats: [] });
  const parsed = parseReplay(exportReplay(recorder));
  assert.equal(parsed.ok, true);
  const player = createReplayPlayer(parsed.replay, { createGameFn: createGame, stepFn: step });
  player.seek(1500);
  assert.equal(snapshot(player.getState()), snapshot(live));
});

test('two open tabs each keep the other\'s medals, and the higher best for one code', () => {
  const data = new Map();
  const storage = { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, v) };
  const [one, two] = [1, 2].map((stake) => encodeForge({ stake })), a = createForgeStore(storage), b = createForgeStore(storage);
  a.record(one, 5);
  b.record(two, 6);
  b.record(one, 3);
  const kept = createForgeStore(storage);
  assert.deepEqual([kept.get(one).best, kept.get(two).best], [5, 6]);
});

test('the newest fifty bests are kept in the browser, one a code', () => {
  const data = new Map();
  const storage = { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, v) };
  const store = createForgeStore(storage);
  const codes = Array.from({ length: 52 }, (_, i) => encodeForge({ title: `n${i}` }));
  for (const code of codes) store.record(code, 3);
  assert.equal(store.get(codes[0]), null);
  assert.equal(store.get(codes[1]), null);
  assert.deepEqual(store.record(codes[2], 1), { code: codes[2], best: 3, medal: 'bronze' });
  assert.deepEqual(createForgeStore(storage).get(codes[51]), { code: codes[51], best: 3, medal: 'bronze' });
  assert.equal(store.record('nonsense', 3), null);
});

test('Tidal Siege: a King Tide every night, and it washes away what stands in it', () => {
  const s = official('tidal_siege');
  assert.equal(s.eclipse, null, 'the day is dry');
  startNight(s);
  const edge = addStruct(s, 'wall', 0, cellOf(TEAMS[0].x), cellOf(ARENA.y - ARENA.r + 60));
  const home = addStruct(s, 'wall', 0, cellOf(TEAMS[0].x) + 3, cellOf(TEAMS[0].y));
  run(s, 2);
  assert.equal(s.eclipse, 'tide_surge');
  assert.ok(edge.hp < edge.max - 8, 'the wall in the tide wears');
  assert.equal(home.hp, home.max);
});

test('Chorus Choir: the Chorus from Night 2, and each voice silenced fills the Ultimates', () => {
  const s = official('chorus_choir');
  startNight(s);
  run(s, 0.1);
  assert.ok(!s.enemies.some((e) => e.type === 'chorus'), 'none on the first night');
  calm(s);
  run(s, 0.1);
  startNight(s);
  run(s, 0.1);
  const voice = s.enemies.find((e) => e.type === 'chorus');
  assert.ok(voice);
  for (const h of s.heroes) h.ult = 0;
  s.enemies = s.enemies.filter((e) => e !== voice);
  run(s, 1 / 60);
  assert.equal(s.scenarioProgress.bosses, 1);
  assert.equal(s.heroes[0].ult, 100);
});

test('Forward Outpost: a night counts only while the far Lamp stands, and raiders gnaw at it', () => {
  const s = official('forward_outpost');
  const spot = outpostSpot();
  const lamp = s.structs.find((st) => st.type === 'lamp');
  assert.deepEqual([lamp.x, lamp.y, lamp.wait], [spot.x, spot.y, 0]);
  for (const h of s.heroes) Object.assign(h, { alive: false, respawn: 999 });
  startNight(s);
  run(s, 3);
  assert.ok(lamp.hp < lamp.max, 'the raid drains it');
  lamp.hp = lamp.max;
  calm(s);
  run(s, 0.1);
  assert.deepEqual([s.phase, s.scenarioProgress.nights], ['day', 1]);
  startNight(s);
  s.structs.length = 0;
  s.sv++;
  calm(s);
  run(s, 0.1);
  assert.equal(s.scenarioProgress.nights, 1, 'no Lamp at dawn, no night');
  assert.equal(s.teams[0].ping.kind, 'build', 'the squad is pointed at the spot');
});

test('Barge Blitz: the Core rides round the deck against two rival teams', () => {
  const s = official('barge_blitz');
  assert.deepEqual([s.map, s.teams.filter((t) => t.alive).length], ['barge', 3]);
  const from = { ...s.core };
  run(s, 5);
  assert.ok(Math.hypot(s.core.x - from.x, s.core.y - from.y) > 100);
  assert.ok(Math.abs(Math.hypot(s.core.x - ARENA.x, s.core.y - ARENA.y) - 260) < 1);
});

test('No-Wall Bastion: no Walls or Spikes, and the Ember scorches what comes close', () => {
  const s = official('no_wall_bastion');
  assert.deepEqual(s.disabledStructs, ['wall', 'spikes']);
  startNight(s);
  calm(s);
  s.spawn = [{ type: 'skitter', team: 0, at: s.t + 999 }];
  const near = spawnEnemy(s, 'breaker', 0, TEAMS[0].x + 150, TEAMS[0].y);
  const far = spawnEnemy(s, 'breaker', 0, TEAMS[0].x + 600, TEAMS[0].y);
  for (const h of s.heroes) Object.assign(h, { alive: false, respawn: 999 });
  run(s, 6.2);
  assert.ok(near.hp < near.max);
  assert.equal(far.hp, far.max);
});

test('Hollow Eclipse: an Eclipse every night, the Star on the sixth, and outlasting it wins', () => {
  const s = official('hollow_eclipse');
  const seen = [];
  for (let night = 1; night <= HOLLOW_NIGHT; night++) {
    startNight(s);
    run(s, 0.1);
    seen.push(s.eclipse);
    assert.equal(s.enemies.some((e) => e.type === 'hollow_star'), night === HOLLOW_NIGHT);
    calm(s);
    run(s, 0.1);
  }
  assert.ok(seen.every((id) => ECLIPSE_IDS.includes(id)));
  assert.ok(seen.every((id, i) => id !== seen[i - 1]));
  assert.deepEqual([s.phase, s.winner, evaluateScenarioMedal('hollow_eclipse', s).medal], ['over', 0, 'gold']);
});
