import test from 'node:test';
import assert from 'node:assert/strict';
import {
  TUTORIAL_STEPS, evaluateTutorial, SCENARIO_IDS, SCENARIOS, createScenarioGame,
  scenarioStepHook, evaluateScenarioMedal, createScenarioStore,
  SANDBOX_COMMANDS, applySandboxCommand,
} from '../public/scenarios.js';
import { botInput } from '../public/bots.js';
import { createGame, step, addStruct, structAt, spawnEnemy, startNight, startDay, ARENA, HEROES } from '../public/sim.js';

const make = id => createScenarioGame(id, createGame, { seed: 431, sandbox: true });
const tick = s => scenarioStepHook(s, 1 / 60);
const sandbox = () => ({ ...createGame(19), sandbox: true });
const run = (s, id, params = {}, helpers) => applySandboxCommand(s, 0, { id, params }, helpers);

test('tutorial tracks five interactive goals across snapshots without mutating progress or sim', () => {
  const s = createGame(2);
  const h = s.heroes[0];
  let progress = {};
  function check(index, orders) {
    const before = JSON.stringify([s, progress]);
    const result = evaluateTutorial(s, 0, progress, orders);
    assert.equal(JSON.stringify([s, progress]), before);
    assert.equal(result.totalSteps, 5);
    assert.equal(result.completedCount, index);
    assert.equal(result.stepIndex, index);
    assert.equal(result.current?.id, TUTORIAL_STEPS[index]?.id);
    assert.equal(result.done, index === 5);
    progress = result.nextProgress;
  }
  check(0);
  h.x += 60;
  check(0);
  h.sprintCd = 5;
  check(1);
  h.sprintCd = 0;
  h.stats.scrap = 20;
  check(1);
  const at = { type: 'wall', cx: Math.floor(h.x / 40), cy: Math.floor(h.y / 40) };
  const wall = addStruct(s, 'wall', 0, at.cx, at.cy);
  wall.by = 3;
  check(1); // a teammate's Wall beside us is not ours
  check(1, [at]); // nor where we ordered one too, if they were first
  wall.by = 0;
  check(1, [{ ...at, tier: 2 }]); // nor is raising one
  check(2, [at]);
  h.relics.push('salvager');
  check(3);
  s.core = { x: h.x, y: h.y, team: -1, prog: 0 };
  check(3);
  Object.assign(s.heroes[5], { x: h.x, y: h.y });
  check(4);
  s.core = null;
  s.phase = 'night';
  s.wave = 1;
  check(4);
  s.phase = 'day';
  check(5);
  assert.equal(evaluateTutorial(s, 5, progress).stepIndex, 0);
  assert.equal(evaluateTutorial(null, 0).done, false);
});

test('two teammates order the same Wall in one tick: only the one who built it ends the tutorial step', () => {
  const s = createGame(2), [first, second] = s.heroes, spot = { type: 'wall', cx: Math.floor(first.x / 40) + 1, cy: Math.floor(first.y / 40) };
  Object.assign(second, { x: first.x, y: first.y });
  s.teams[0].scrap = 500;
  step(s, [{ build: spot }, { build: spot }]);
  const wall = structAt(s, spot.cx, spot.cy);
  assert.equal(wall?.type, 'wall');
  const ends = [0, 1].map((slot) => evaluateTutorial(s, slot, {}, [spot]).nextProgress.built);
  assert.deepEqual(ends, [wall.by === 0, wall.by === 1]);
  assert.ok(ends.includes(true));
});

test('tutorial credits an earlier dawn and a Core this player stood for even after its ring is gone', () => {
  const s = createGame();
  s.wave = 1;
  s.teams[0].coreBuff = 1;
  assert.equal(evaluateTutorial(s, 0).steps[3].completed, false, 'the Blessing alone may be a bot\'s work');
  const result = evaluateTutorial(s, 0, { captured: true });
  assert.equal(result.steps[3].completed, true);
  assert.equal(result.steps[4].completed, true);
  assert.equal(result.stepIndex, 0);
});

test('the tutorial\'s bots leave the Core to the player, who can take it alone, and a later one if the first was missed', () => {
  const s = createGame(431, { citadel: true, scenario: 'tutorial' }), idle = s.heroes[0];
  let progress = {}, risen = 0, taken = 0, had = false;
  for (let i = 0; i < 60 * 400 && !progress.captured; i++) {
    s.teams[0].ember.hp = s.teams[0].ember.max; // what the nights do is not the question here
    if (s.core && s.wave >= 3) Object.assign(idle, { x: s.core.x, y: s.core.y }); // Day 4: the player walks in
    step(s, s.heroes.map((h) => (h === idle ? {} : botInput(s, h.i))), 1 / 60);
    if (s.core && !had) risen++;
    had = Boolean(s.core);
    taken += s.fx.some((f) => f.kind === 'capture') ? 1 : 0;
    progress = evaluateTutorial(s, 0, progress).nextProgress;
  }
  assert.deepEqual([risen, taken, progress.captured], [2, 0, true]);
});

test('a challenge result reads as words, with or without a medal', () => {
  const s = make('zero_turrets');
  assert.equal(evaluateScenarioMedal('zero_turrets', s).summary, '0 nights · no medal this time');
  s.scenarioProgress.nights = 4;
  assert.equal(evaluateScenarioMedal('zero_turrets', s).summary, '4 nights · silver medal');
});

test('scenario IDs are closed, absent hooks do nothing, no mode enables sandbox', () => {
  assert.equal(SCENARIO_IDS.length, 14);
  assert.deepEqual(Object.keys(SCENARIOS), SCENARIO_IDS);
  const s = createGame();
  const before = JSON.stringify(s);
  tick(s);
  tick(null);
  assert.equal(JSON.stringify(s), before);
  assert.throws(() => make('__proto__'), /unknown_scenario/);
  assert.throws(() => evaluateScenarioMedal('constructor', s), /unknown_scenario/);
});

for (const id of SCENARIO_IDS) {
  test(id + ' uses deterministic options, sim hook, and all three medal thresholds', () => {
    const def = SCENARIOS[id];
    const s = make(id);
    assert.equal(s.scenario, id);
    assert.equal(s.sandbox, undefined);
    assert.equal(s.heroes[s.scenarioProgress.slot].kind, def.role);
    assert.equal(s.citadel, def.opts.citadel);
    assert.deepEqual(s, make(id));
    for (let i = 0; i < 3; i++) {
      step(s, []);
      tick(s);
    }
    assert.ok(s.scenarioProgress.elapsed > 0);
    const initial = evaluateScenarioMedal(id, s);
    assert.equal(initial.medal, 'none');
    assert.equal(initial.passed, false);
    assert.equal(initial.nextTarget, def.medals.bronze);
    const levels = ['bronze', 'silver', 'gold'];
    for (const [i, tier] of levels.entries()) {
      const value = def.medals[tier];
      s.scenarioProgress[initial.metric] = value;
      const result = evaluateScenarioMedal(id, s);
      assert.equal(result.medal, tier);
      assert.equal(result.value, value);
      assert.equal(result.passed, true);
      assert.equal(result.nextTarget, def.medals[levels[i + 1]] ?? null);
    }
    assert.doesNotThrow(() => JSON.stringify(s));
  });
}

test('boss rush replaces regular queued bosses, rotates types and awards a kill only once', () => {
  const s = make('boss_rush');
  for (const [index, type] of ['colossus', 'matriarch', 'sovereign'].entries()) {
    startNight(s);
    tick(s);
    tick(s);
    assert.deepEqual(s.enemies.map(e => e.type), [type]);
    assert.equal(s.spawn.some(sp => sp.type === type), false);
    s.enemies = [];
    s.spawn = [];
    startDay(s);
    tick(s);
    tick(s);
    assert.equal(s.scenarioProgress.bosses, index + 1);
    assert.equal(s.timer, 6);
  }
});

test('banned builds use normal expiry, invalidate cell caches and preserve permitted defenses', () => {
  const s = make('zero_turrets');
  const old = addStruct(s, 'turret', 0, 40, 16);
  const wall = addStruct(s, 'wall', 0, 41, 16);
  const sv = s.sv;
  assert.equal(structAt(s, 40, 16), old);
  tick(s);
  step(s, []);
  assert.equal(structAt(s, 40, 16), undefined);
  assert.equal(structAt(s, 41, 16), wall);
  assert.equal(s.sv, sv + 1);
  const st = addStruct(s, 'turret', 0, 40, 16);
  let removed;
  scenarioStepHook(s, 0, { removeStruct(world, obj) { removed = obj; } });
  assert.equal(removed, st);
});

test('solo medic leaves Patch alone and glass multipliers never compound', () => {
  const solo = make('solo_medic');
  assert.deepEqual(solo.heroes.filter(h => h.alive).map(h => h.kind), ['patch']);
  const glass = make('glass_cannon');
  const h = glass.heroes[0];
  assert.equal(h.max, Math.round(HEROES.anvil.hp * 0.6));
  assert.equal(h.damageDealtMult, 2);
  assert.equal(h.damageTakenMult, 2);
  glass.shots = [{ owner: 0, dmg: 7 }, { owner: -1, team: -1, dmg: 8 }, { owner: -1, team: 0, dmg: 10 }];
  tick(glass);
  tick(glass);
  assert.deepEqual(glass.shots.map(sh => sh.dmg), [14, 16, 10]);
});

test('Core Blitz counts a real capture only once across repeated FX and spawns another Core', () => {
  const s = make('core_blitz');
  Object.assign(s.heroes[0], { x: s.core.x, y: s.core.y });
  s.core.prog = 5.999;
  s.core.team = 0;
  step(s, []);
  tick(s);
  tick(s);
  assert.equal(s.core, null);
  assert.equal(s.scenarioProgress.captures, 1);
  scenarioStepHook(s, 4);
  assert.equal(s.core.team, -1);
  assert.equal(s.core.prog, 0);
  tick(s);
  assert.equal(s.teams[1].ping.kind, 'core');
  s.core.team = 0;
  s.core.prog = 4;
  Object.assign(s.heroes[0], { x: s.core.x, y: s.core.y });
  startNight(s);
  tick(s);
  assert.equal(s.scenarioProgress.captures, 1);
});

test('eclipse locks survive dawn and another dusk', () => {
  for (const [id, kind] of [['iron_siege', 'iron_tide'], ['volatile_gauntlet', 'volatile']]) {
    const s = make(id);
    startNight(s);
    assert.equal(s.eclipse, kind);
    startDay(s);
    tick(s);
    assert.equal(s.onlyEclipse, kind);
    assert.equal(s.eclipse, kind);
    if (id === 'iron_siege') assert.equal(s.timer, 3);
    assert.equal(s.scenarioProgress.nights, 1);
  }
});

test('relic rush deals a second draft without overwriting pending choices or stacking elite bonuses', () => {
  const s = make('relic_rush');
  const slot = s.scenarioProgress.slot;
  const h = s.heroes[slot];
  const other = s.heroes[0].draft;
  assert.equal(h.draft.choices.length, 3);
  step(s, { [slot]: { pick: 0 } });
  scenarioStepHook(s, 9);
  assert.equal(h.draft.choices.includes(h.relics[0]), false);
  assert.equal(s.heroes[0].draft, other);
  assert.equal(s.scenarioProgress.relics, 1);
  startNight(s);
  tick(s);
  const pack = s.spawn.find(sp => sp.elite);
  const e = spawnEnemy(s, pack.type, 0, 1800, 1500, pack.elite);
  const old = e.max;
  tick(s);
  tick(s);
  assert.equal(e.max, Math.round(old * 1.5));
});

test('two open tabs each keep the other\'s medals and count every attempt', () => {
  let json = null;
  const storage = { getItem: () => json, setItem: (key, v) => { json = v; } };
  const a = createScenarioStore(storage), b = createScenarioStore(storage);
  a.record('boss_rush', { value: 5 });
  b.record('solo_medic', { value: 1 });
  b.record('boss_rush', { value: 1 });
  const kept = createScenarioStore(storage);
  assert.deepEqual([kept.get('boss_rush').bestMetric, kept.get('boss_rush').attempts, kept.get('solo_medic').attempts], [5, 2, 1]);
});

test('store tracks bests, lower scores, attempts, completions, reset and storage failures', () => {
  let json = 'garbage';
  const storage = { getItem: () => json, setItem: (key, v) => { json = v; } };
  const store = createScenarioStore(storage);
  assert.equal(store.list().length, 14);
  const id = 'boss_rush';
  for (const value of [0, 1, 5, 3]) store.record(id, { value });
  const saved = createScenarioStore(storage);
  assert.deepEqual(saved.get(id), { id, attempts: 4, completions: 3, bestMetric: 5, bestMedal: 'gold' });
  assert.deepEqual(saved.totals(), { attempts: 4, completions: 3, completed: 1, bronze: 0, silver: 0, gold: 1 });
  assert.equal(saved.record('__proto__', { value: 3 }), null);
  assert.equal(saved.record(id, { value: NaN }), null);
  saved.get(id).attempts = 0;
  assert.equal(saved.get(id).attempts, 4);
  saved.reset();
  assert.equal(createScenarioStore(storage).totals().attempts, 0);
  const broken = createScenarioStore({ getItem() { throw Error(); }, setItem() { throw Error(); } });
  assert.equal(broken.record(id, { value: 1 }).bestMedal, 'bronze');
  assert.equal(broken.reset(), false);
});

test('every sandbox command is gated before slot, params, state mutation, or helper access', () => {
  assert.equal(SANDBOX_COMMANDS.length, 15);
  const helpers = new Proxy({}, { get: () => assert.fail('helper accessed') });
  for (const sandbox of [false, undefined, null, 1, 'true', {}, []]) {
    const s = { ...createGame(), sandbox };
    const before = JSON.stringify(s);
    for (const cmd of SANDBOX_COMMANDS) {
      assert.deepEqual(applySandboxCommand(s, 0, cmd, helpers), { ok: false, error: 'not_sandbox' });
    }
    assert.equal(JSON.stringify(s), before);
  }
  assert.deepEqual(applySandboxCommand(null, 0, null), { ok: false, error: 'not_sandbox' });
});

test('all sandbox command defaults run on real solo state and remain JSON', () => {
  for (const command of SANDBOX_COMMANDS) {
    const s = sandbox();
    assert.equal(applySandboxCommand(s, 0, command).ok, true, command.id);
    tick(s);
    step(s, []);
    assert.doesNotThrow(() => JSON.stringify(s));
  }
});

test('bad parameters never mutate state', () => {
  const s = sandbox();
  const before = JSON.stringify(s);
  for (const [id, params] of [
    ['spawn_enemy', { type: '__proto__' }], ['spawn_enemy', { type: 'colossus' }],
    ['spawn_enemy', { count: 0 }], ['spawn_enemy', { count: 1.5 }], ['spawn_enemy', { count: 1000 }],
    ['spawn_enemy', { team: 9 }], ['spawn_enemy', { elite: 'unknown' }], ['spawn_boss', { type: 'breaker' }],
    ['spawn_dummy', { hp: -1 }], ['jump_wave', { wave: -1 }], ['jump_wave', { wave: Infinity }],
    ['spawn_core', { x: NaN, y: 1 }], ['spawn_shrine', { kind: 'no' }], ['spawn_convoy', { x: -10, y: -10 }],
    ['set_eclipse', { kind: 'bad' }], ['grant_relic', { relic: 'bad' }], ['infinite_scrap', { enabled: 1 }],
    ['toggle_godmode', { enabled: 'on' }], ['constructor', {}],
  ]) assert.equal(run(s, id, params).ok, false, id);
  assert.equal(applySandboxCommand(s, 99, 'heal_all').ok, false);
  assert.equal(applySandboxCommand(s, -1, null).ok, false);
  assert.equal(JSON.stringify(s), before);
});

test('sandbox controls restore toggles, HP, cooldowns, relic effects and objectives', () => {
  const s = sandbox();
  const h = s.heroes[0];
  const t = s.teams[0];
  const old = t.scrap;
  run(s, 'infinite_scrap');
  run(s, 'toggle_godmode');
  h.hp = t.scrap = 1;
  tick(s);
  assert.equal(h.hp, h.max);
  assert.ok(t.scrap > 10000);
  run(s, 'infinite_scrap');
  run(s, 'toggle_godmode');
  assert.equal(t.scrap, old);
  assert.equal(h.godmode, undefined);
  h.hp = t.ember.hp = 1;
  run(s, 'heal_all');
  assert.equal(h.hp, h.max);
  assert.equal(t.ember.hp, t.ember.max);
  h.qCd = 10;
  run(s, 'reset_cooldowns');
  assert.equal(h.qCd, 0);
  assert.equal(h.ult, 100);
  const hp = h.max;
  run(s, 'grant_relic', { relic: 'thorns' });
  assert.equal(h.max, hp + 35);
  assert.equal(run(s, 'grant_relic', { relic: 'thorns' }).ok, false);
  run(s, 'spawn_core');
  run(s, 'spawn_shrine', { kind: 'relic_forge' });
  run(s, 'spawn_convoy');
  assert.equal(s.core.x, ARENA.x);
  assert.equal(s.shrine.kind, 'relic_forge');
  assert.equal(s.convoy.age, 0);
  run(s, 'set_eclipse', { eclipse: 'solar_flare' });
  assert.equal(s.solar, true, 'its strikes come by day');
  s.wave = 2; // the next night draws an Eclipse of its own
  run(s, 'set_eclipse', { eclipse: 'volatile' });
  assert.deepEqual([s.eclipse, s.solar], ['volatile', undefined]);
  run(s, 'toggle_day_night');
  assert.deepEqual([s.phase, s.wave, s.eclipse], ['night', 3, 'volatile'], 'and the one set stands');
  assert.equal(run(s, 'set_eclipse', { eclipse: 'solar_flare' }).error, 'not_day');
});

test('sandbox helpers receive validated parameters and wave transitions use sim conventions', () => {
  const s = sandbox();
  const calls = [];
  const helpers = {
    spawnEnemy(world, ...args) { calls.push(args); return spawnEnemy(world, ...args); },
    startNight(world) { calls.push(world.wave); startNight(world); },
    startDay(world) { calls.push('dawn'); startDay(world); },
    addScrap(world, team, amount) { world.teams[team].scrap += amount; calls.push(team); },
    dealDraft(world, h) { calls.push(h.i); },
  };
  run(s, 'spawn_enemy', { count: 2, x: 1800, y: 1600 }, helpers);
  assert.equal(s.enemies.length, 2);
  assert.deepEqual(calls[0], ['skitter', 0, 1800, 1600, null]);
  run(s, 'spawn_boss', { type: 'sovereign' });
  assert.equal(s.enemies[2].type, 'sovereign');
  run(s, 'spawn_dummy');
  assert.ok(s.enemies[3].stun > 0);
  run(s, 'clear_enemies');
  assert.equal(s.enemies.length, 0);
  run(s, 'infinite_scrap', {}, helpers);
  run(s, 'grant_relic', { draft: true }, helpers);
  run(s, 'jump_wave', { wave: 5 }, helpers);
  assert.equal(s.wave, 5);
  assert.equal(s.phase, 'night');
  run(s, 'toggle_day_night', {}, helpers);
  assert.equal(s.phase, 'day');
  assert.deepEqual(calls.slice(2), [0, 0, 4, 'dawn']);
});


test('tutorial guide selects the closest live wreck, then points back to the Ember', () => {
  const s = createGame();
  const h = s.heroes[0];
  const progress = { moved: true, sprinted: true };
  s.wrecks = [{ x: h.x, y: h.y, dead: true }, { x: h.x + 35, y: h.y }, { x: h.x - 80, y: h.y }];
  const result = evaluateTutorial(s, 0, progress);
  assert.equal(result.guide.action, 'scavenge');
  assert.equal(result.guide.target.x, h.x + 35);
  result.guide.target.x = 1;
  assert.equal(s.wrecks[1].x, h.x + 35);
  h.stats.scrap++;
  const build = evaluateTutorial(s, 0, result.nextProgress).guide;
  assert.equal(build.action, 'build');
  assert.match(build.hint, /missing: a defense/);
  const only = { moved: true, sprinted: true, built: true };
  h.stats.scrap--;
  assert.match(evaluateTutorial(s, 0, only).guide.hint, /missing: a salvage/);
  s.wrecks = [];
  assert.match(evaluateTutorial(s, 0, only).guide.hint, /No wrecks/);
});

test('minimal sandbox worlds can use phase transitions and spawn without a global id counter', () => {
  const s = {
    sandbox: true, phase: 'day', wave: 1,
    heroes: [{ team: 0, x: 1800, y: 1600 }], teams: [{ alive: true }],
    enemies: [], structs: [{ id: 87 }],
  };
  run(s, 'toggle_day_night');
  assert.equal(s.wave, 2);
  assert.equal(s.phase, 'night');
  let drafted = false;
  run(s, 'toggle_day_night', {}, { dealDraft() { drafted = true; } });
  assert.ok(drafted);
  assert.equal(s.phase, 'day');
  run(s, 'spawn_enemy');
  assert.equal(s.enemies[0].id, 88);
  assert.ok(Number.isFinite(s.enemies[0].hp));
  const before = JSON.stringify(s);
  for (const params of [{ typo: true }, { type: null }, { type: 'skitter', enemy: 'spitter' }]) {
    assert.equal(run(s, 'spawn_enemy', params).ok, false);
  }
  assert.equal(JSON.stringify(s), before);
});

test('the Bastion flare leaves no dead enemy in the state it sends', () => {
  const s = make('no_wall_bastion'), { ember } = s.teams[0];
  startNight(s);
  s.scenarioProgress.flare = 0;
  spawnEnemy(s, 'skitter', 0, ember.x + 100, ember.y).hp = 1;
  const far = spawnEnemy(s, 'skitter', 0, ember.x + 900, ember.y);
  step(s, {}, 1 / 60);
  assert.ok(s.enemies.includes(far));
  assert.ok(s.enemies.every((e) => !e.dead));
});

test('the tutorial names the controls of the device in hand', () => {
  const s = createGame(1), hint = (device) => evaluateTutorial(s, 0, {}, [], device).current.hint;
  assert.match(hint('keys'), /WASD/);
  assert.match(hint('touch'), /Drag/);
  assert.match(hint('pad'), /stick/);
  for (const step of TUTORIAL_STEPS) for (const device of ['touch', 'pad']) assert.doesNotMatch(step.hints[device] ?? step.hint, /WASD|hold F|Shift to move/, `${step.id} on ${device}`);
});
