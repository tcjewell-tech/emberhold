// Solo modes. Only the local/authoritative simulation may run these hooks.
// Runtime progress is JSON on the match. Definitions and callbacks stay here.
import * as sim from './sim.js';

const finite = (value, fallback = 0) => Number.isFinite(value) ? value : fallback;
const count = v => Number.isSafeInteger(v) && v >= 0 ? v : 0;
const object = o => o !== null && typeof o === 'object' && !Array.isArray(o);
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const living = h => h && h.alive !== false && !h.out && !(h.hp <= 0);
const amber = s => s.teams?.[0];
const hasEmber = t => t && t.alive !== false && !(t.ember?.hp <= 0);
const active = s => s.phase !== 'over' && hasEmber(amber(s));

function inContest(s, h) {
  const c = s.core;
  if (!c || !living(h) || distance(h, c) > sim.CORE_DEF.radius) return false;
  return c.contested === true ||
    (c.team === h.team && c.prog > 0) ||
    s.heroes.some(o => living(o) && o.team !== h.team && distance(o, c) <= sim.CORE_DEF.radius);
}

function clearedNight(s) {
  return Math.max(0, count(s.wave) - Number(s.phase !== 'day'));
}

// The caller carries nextProgress from observation to observation. Record
// achievements even out of order so the player can learn while exploring.
function observeTutorial(s, slot, past) {
  const h = s?.heroes?.[slot];
  if (!h) return { ...past };
  const team = s.teams?.[h.team];
  const origin = past.origin ? { ...past.origin } : { x: finite(h.x), y: finite(h.y) };
  const stats = h.stats ?? {};
  const sprinted = past.sprinted || h.sprint > 0 || h.sprintCd > 0;
  const moved = past.moved || distance(h, origin) >= 32 || stats.distance >= 32;
  const scavenged = past.scavenged || stats.scavenged > 0 || stats.scrap > 0;
  const built = past.built || stats.builds > 0 || (s.structs ?? []).some(st =>
    st.team === h.team && !st.dead && !(st.ttl > 0) &&
    (st.owner == null ? distance(st, h) <= sim.BUILD_RANGE + 16 : st.owner === slot));
  const drafted = past.drafted || h.relics?.length > 0;
  const captured = past.captured || team?.coreBuff > 0 || stats.captures > 0 || inContest(s, h);
  const survived = !!(past.survived || (hasEmber(team) && clearedNight(s) >= 1));
  return { slot, origin, moved, sprinted, scavenged, built, drafted, captured, survived };
}

function lesson(index, id, title, objective, hint, icon, test) {
  return Object.freeze({
    id,
    index,
    title,
    objective,
    hint,
    icon,
    check(state, slot, progress = {}) {
      return !!test(observeTutorial(state, slot, progress));
    },
  });
}

export const TUTORIAL_STEPS = Object.freeze([
  lesson(
    0, 'move_sprint', 'Get moving',
    'Move away from your starting point and sprint.',
    'Use WASD to move. Trigger Sprint while heading toward a wreck.',
    'sprint',
    p => p.moved && p.sprinted,
  ),
  lesson(
    1, 'scavenge_build', 'From scrap to shelter',
    'Salvage a wreck and build a permanent defense.',
    'Stand by a wreck and hold F until the bar fills. Place a Wall nearby.',
    'wall',
    p => p.scavenged && p.built,
  ),
  lesson(
    2, 'relic_draft', 'A gift at dawn',
    'Choose a Dawn Relic.',
    'When the night ends, pick one of the cards in the draft tray.',
    'relic',
    p => p.drafted,
  ),
  lesson(
    3, 'capture_core', 'Hold the center',
    'Capture the Core or contest its ring.',
    'Enter the glowing circle. Bring allies to outnumber the other teams.',
    'core',
    p => p.captured,
  ),
  lesson(
    4, 'survive_night', 'First light',
    'Keep your Ember standing through Night 1.',
    'Defend the approaches to your Ember until the last enemy falls.',
    'ember',
    p => p.survived,
  ),
]);

// Optional guidance for the current objective. A snapshot can outlive
// its wreck or Core, so return coordinates by value and recompute each
// time. Equal-distance wrecks are resolved geometrically.
function tutorialGuide(s, slot, step, progress) {
  const h = s?.heroes?.[slot];
  if (!step || !h) return null;
  const point = item => item ? { x: item.x, y: item.y } : null;
  const home = s.teams?.[h.team]?.ember;
  switch (step.id) {
    case 'move_sprint':
      return {
        action: !progress.moved ? 'move' : 'sprint',
        progress: (Number(progress.moved) + Number(progress.sprinted)) / 2,
        target: null,
      };
    case 'scavenge_build': {
      if (progress.scavenged) {
        return { action: 'build', progress: 0.5, target: point(home) };
      }
      const wrecks = (s.wrecks ?? []).filter(w => !w.dead);
      wrecks.sort((a, b) => distance(a, h) - distance(b, h) ||
        distance(a, sim.ARENA) - distance(b, sim.ARENA) || a.x - b.x || a.y - b.y);
      const channel = Math.min(1, Math.max(0, finite(h.scav) / sim.SCAV_TIME));
      return {
        action: 'scavenge',
        progress: (Number(progress.built) + channel) / 2,
        target: point(wrecks[0]),
      };
    }
    case 'relic_draft':
      return {
        action: h.draft ? 'pick' : 'defend',
        progress: h.draft ? 0.5 : 0,
        target: h.draft ? null : point(home),
      };
    case 'capture_core':
      return {
        action: s.core ? 'contest' : 'wait_for_core',
        progress: 0,
        target: point(s.core),
      };
    case 'survive_night':
      return {
        action: 'defend',
        progress: s.phase === 'night' ? 0.5 : 0,
        target: point(home),
      };
  }
}

export function evaluateTutorial(state, slot, progress = {}) {
  const prior = progress?.slot === slot || progress?.slot == null ? progress ?? {} : {};
  const nextProgress = observeTutorial(state, slot, prior);
  const steps = TUTORIAL_STEPS.map(step => ({
    ...step,
    completed: step.check(state, slot, nextProgress),
  }));
  const totalSteps = steps.length;
  const completedCount = steps.filter(step => step.completed).length;
  const current = steps.find(step => !step.completed) ?? null;
  const stepIndex = current?.index ?? totalSteps;
  return {
    stepIndex,
    completedCount,
    totalSteps,
    done: current === null,
    steps,
    current,
    guide: tutorialGuide(state, slot, current, nextProgress),
    nextProgress,
  };
}

// ---- Challenges ---------------------------------------------------------

export const SCENARIO_IDS = Object.freeze([
  'boss_rush',
  'zero_turrets',
  'solo_medic',
  'glass_cannon',
  'core_blitz',
  'iron_siege',
  'volatile_gauntlet',
  'relic_rush',
]);

const medals = ['none', 'bronze', 'silver', 'gold'];
const citadel = { citadel: true, endless: true };
const fortifications = ['wall', 'spikes', 'frost', 'shield'];

function challenge(def) {
  return Object.freeze({
    ...def,
    medals: Object.freeze(def.medals),
    rules: Object.freeze(def.rules),
    opts: Object.freeze(def.opts),
  });
}

function startWith(s, scrap, daySeconds) {
  if (amber(s)) amber(s).scrap = scrap;
  s.timer = daySeconds;
}

function strength(s, value) {
  for (const h of s.heroes ?? []) {
    if (h.team !== 0) continue;
    h.ult = value;
  }
}

function shortDays(s, seconds) {
  if (s.phase === 'day') s.timer = Math.min(finite(s.timer, seconds), seconds);
}

function trackNights(s) {
  const p = s.scenarioProgress;
  p.nights = Math.max(p.nights, clearedNight(s));
}

function nightMetric(s) {
  return Math.max(count(s.scenarioProgress?.nights), clearedNight(s));
}

function enemyAt(s, helpers, type, team, pos, elite = null) {
  if (helpers.spawnEnemy) {
    const before = s.enemies.length;
    const result = helpers.spawnEnemy(s, type, team, pos.x, pos.y, elite);
    // Some hosts return void and append the spawned enemy directly.
    if (object(result)) return result;
    if (s.enemies.length > before) return s.enemies[before];
    return null;
  }
  // Headless fixtures and snapshot-based sandboxes may omit the global
  // id counter. Allocate above all visible entities before delegating.
  if (!Number.isSafeInteger(s.nextId)) {
    let highest = 0;
    for (const list of [s.enemies, s.structs, s.shots, s.fx, s.wrecks, s.pickups]) {
      for (const entity of list ?? []) highest = Math.max(highest, count(entity.id));
    }
    s.nextId = highest + 1;
  }
  s.wave ??= 0;
  return sim.spawnEnemy(s, type, team, pos.x, pos.y, elite);
}

function approach(s, n) {
  const ember = amber(s)?.ember ?? sim.TEAMS[0];
  const direction = Math.atan2(sim.ARENA.y - ember.y, sim.ARENA.x - ember.x);
  const angle = direction + (n % 3 - 1) * 0.65;
  return {
    x: ember.x + Math.cos(angle) * 540,
    y: ember.y + Math.sin(angle) * 540,
  };
}

function bossSetup(s) {
  startWith(s, 220, 12);
  strength(s, 75);
  s.wave = 4;
  s.scenarioProgress.bosses = 0;
  s.scenarioProgress.liveBosses = [];
}

// Keep the normal escort packs. Replace the every-fifth-night boss
// in the queue with one immediate rotating encounter on every night.
function bossHook(s, dt, helpers) {
  const p = s.scenarioProgress;
  const fighting = s.enemies.filter(e => sim.BOSS_IDS.includes(e.type) && !e.dead && e.hp > 0 && !e.mirage && !e.mini);
  const ids = new Set(fighting.map(e => e.id));
  for (const id of p.liveBosses) {
    if (!ids.has(id)) p.bosses++;
  }
  p.liveBosses = [...ids];
  shortDays(s, p.lastBossWave ? 6 : 12);
  if (s.phase !== 'night' || p.lastBossWave === s.wave) return;
  p.lastBossWave = s.wave;
  s.spawn = s.spawn.filter(sp => !sim.BOSS_IDS.includes(sp.type));
  if (fighting.length) return;
  const index = Math.max(0, s.wave - 5);
  const type = sim.BOSS_IDS[index % sim.BOSS_IDS.length];
  const boss = enemyAt(s, helpers, type, 0, approach(s, index));
  if (boss?.id != null) p.liveBosses.push(boss.id);
}

function zeroSetup(s) {
  startWith(s, 140, 42);
  s.disabledStructs = [...new Set(['turret', 'mortar',
    ...Object.keys(sim.STRUCTS).filter(type => !fortifications.includes(type))])];
}

function zeroHook(s, dt, helpers) {
  // canBuild should reject disabledStructs before payment. Expire any
  // injected or temporary gun through the sim's cache-aware removal path.
  for (const st of [...s.structs]) {
    if (st.dead || st.team !== 0 || fortifications.includes(st.type)) continue;
    if (helpers.removeStruct) helpers.removeStruct(s, st);
    else {
      st.wait = 1;
      st.ttl = Number.EPSILON;
    }
  }
  trackNights(s);
}

function benchAllies(s) {
  for (const h of s.heroes) {
    if (h.team !== 0 || h.kind === 'patch') continue;
    h.out = true;
    h.alive = false;
    h.hp = 0;
    h.respawn = 0;
    h.draft = null;
  }
}

function medicSetup(s) {
  startWith(s, 240, 50);
  benchAllies(s);
  strength(s, 100);
  const medic = s.heroes.find(h => h.team === 0 && h.kind === 'patch');
  if (medic) {
    medic.max = finite(medic.max, 100) + 50;
    medic.hp = medic.max;
  }
}

function medicHook(s) {
  benchAllies(s);
  trackNights(s);
}

function glassSetup(s) {
  startWith(s, 90, 24);
  for (const h of s.heroes) {
    if (h.out) continue;
    h.max = Math.max(1, Math.round(finite(h.max, 100) * 0.6));
    h.hp = h.max;
    h.damageDealtMult = 2;
    h.damageTakenMult = 2;
  }
}

function glassHook(s, dt, helpers) {
  // Integrations applying the hero multipliers at hit time should pass
  // damageModifiers: true. Older engines can still scale in-flight shots.
  if (!helpers.damageModifiers) {
    for (const shot of s.shots ?? []) {
      if (shot.scenarioScaled || !Number.isFinite(shot.dmg)) continue;
      if (shot.owner >= 0 || shot.team === -1) {
        shot.dmg *= 2;
        shot.scenarioScaled = true;
      }
    }
  }
  trackNights(s);
}

function coreAt(s, pos) {
  s.core = { x: pos.x, y: pos.y, team: -1, prog: 0 };
  s.coreSpawned = true;
}

function blitzSetup(s) {
  startWith(s, 90, 32);
  s.wave = 1;
  const p = s.scenarioProgress;
  p.captures = 0;
  p.nextCore = 0;
  p.lastCapture = -1;
  p.round = 0;
  for (const t of s.teams.slice(1)) t.scrap = 140;
  coreAt(s, sim.ARENA);
}

function blitzHook(s, dt) {
  const p = s.scenarioProgress;
  for (const fx of s.fx ?? []) {
    if (fx.kind !== 'capture' || fx.id <= p.lastCapture) continue;
    p.lastCapture = fx.id;
    // Dusk can partially pay a second Core while the first Core's buff
    // is still active. Only a daytime capture earns a challenge point.
    if (s.phase === 'day' && fx.team === 0 && amber(s)?.coreBuff > 0) p.captures++;
    p.nextCore = 4;
  }
  if (s.phase !== 'day') return;
  shortDays(s, 32);
  s.shrineSpawned = true;
  s.coreSpawned = true;
  if (s.core) {
    // Bots already respond to Core pings. Keep both rival teams pressing.
    for (const t of s.teams.slice(1)) {
      if (t.alive) t.ping = { kind: 'core', ttl: 2 };
    }
    return;
  }
  p.nextCore = Math.max(0, p.nextCore - dt);
  if (p.nextCore > 0 || s.timer < sim.CORE_DEF.captureTime) return;
  const angle = ++p.round * 2 * Math.PI / 3;
  coreAt(s, {
    x: sim.ARENA.x + Math.cos(angle) * 120,
    y: sim.ARENA.y + Math.sin(angle) * 120,
  });
}

function lockEclipse(s, kind) {
  s.onlyEclipse = kind;
  // Set before dusk too: startNight uses the active Eclipse when building
  // its spawn queue, including on normally uneclipsed nights.
  s.eclipse = kind;
}

function ironSetup(s) {
  startWith(s, 300, 30);
  lockEclipse(s, 'iron_tide');
}

function ironHook(s) {
  lockEclipse(s, 'iron_tide');
  if (s.wave > 0) shortDays(s, 3);
  trackNights(s);
}

function volatileSetup(s) {
  startWith(s, 110, 28);
  lockEclipse(s, 'volatile');
}

function volatileHook(s) {
  lockEclipse(s, 'volatile');
  shortDays(s, 18);
  trackNights(s);
}

// Use a rotation over unowned relics for bonus drafts when the engine's
// regular seeded dealer is private. No second RNG state to checkpoint.
function bonusDraft(s, h, helpers, round) {
  if (h.draft || !living(h)) return;
  const owned = h.relics ?? [];
  if (owned.length >= 8) return;
  if (helpers.dealDraft) {
    helpers.dealDraft(s, h, 8);
    return;
  }
  const pool = sim.RELIC_IDS.filter(id => !owned.includes(id));
  if (!pool.length) return;
  const start = (Math.abs(s.seed | 0) + round) % pool.length;
  const choices = pool.slice(start).concat(pool.slice(0, start)).slice(0, 3);
  h.draft = { choices, rerolls: 1 };
}

function relicSetup(s, helpers = {}) {
  startWith(s, 100, 18);
  const p = s.scenarioProgress;
  p.draftTimer = 9;
  p.round = 0;
  p.relics = 0;
  for (const h of s.heroes) bonusDraft(s, h, helpers, 0);
}

function relicHook(s, dt, helpers) {
  const p = s.scenarioProgress;
  const player = s.heroes[p.slot];
  p.relics = Math.max(p.relics, player?.relics?.length ?? 0);
  if (s.phase === 'day') {
    shortDays(s, 18);
    p.draftTimer -= dt;
    if (p.draftTimer <= 0) {
      p.draftTimer = 9;
      p.round++;
      for (const h of s.heroes) bonusDraft(s, h, helpers, p.round);
    }
  }
  // Give the first escort of each pack an elite affix from the start.
  if (s.phase === 'night' && p.eliteWave !== s.wave) {
    p.eliteWave = s.wave;
    const sp = s.spawn.find(o => !sim.BOSS_IDS.includes(o.type));
    if (sp) sp.elite = sim.ELITE_IDS[s.wave % sim.ELITE_IDS.length];
  }
  for (const enemy of s.enemies) {
    if (!enemy.elite || enemy.empoweredElite) continue;
    enemy.empoweredElite = true;
    enemy.max = Math.round(enemy.max * 1.5);
    enemy.hp = Math.min(enemy.max, Math.round(enemy.hp * 1.5));
  }
}

export const SCENARIOS = Object.freeze({
  boss_rush: challenge({
    id: 'boss_rush',
    name: 'Boss Rush',
    role: 'anvil',
    diff: 'hard',
    desc: 'Fight the Colossus, Matriarch and Sovereign in rotation.',
    rules: ['Start before Night 5', 'One boss every night', 'Six seconds to rebuild'],
    medals: { bronze: 1, silver: 3, gold: 5 },
    metric: 'bosses',
    opts: { ...citadel, stake: 1 },
    setup: bossSetup,
    hook: bossHook,
    evalMetric: s => count(s.scenarioProgress?.bosses),
  }),
  zero_turrets: challenge({
    id: 'zero_turrets',
    name: 'Zero Turrets',
    role: 'cog',
    diff: 'medium',
    desc: 'Design a defense that holds without guns.',
    rules: ['Walls, Spikes, Frost and Shields only', 'Start with 140 Scrap'],
    medals: { bronze: 2, silver: 4, gold: 7 },
    metric: 'nights',
    opts: { ...citadel, stake: 0 },
    setup: zeroSetup,
    hook: zeroHook,
    evalMetric: nightMetric,
  }),
  solo_medic: challenge({
    id: 'solo_medic',
    name: 'Last Medic',
    role: 'patch',
    diff: 'hard',
    desc: 'Patch keeps the Amber Ember alive alone.',
    rules: ['No allied heroes', 'Full Ultimate', '50 bonus HP'],
    medals: { bronze: 1, silver: 3, gold: 5 },
    metric: 'nights',
    opts: { ...citadel, stake: 0 },
    setup: medicSetup,
    hook: medicHook,
    evalMetric: nightMetric,
  }),
  glass_cannon: challenge({
    id: 'glass_cannon',
    name: 'Glass Cannon',
    role: 'dart',
    diff: 'hard',
    desc: 'Cut through the horde before it can close the gap.',
    rules: ['60% starting HP', 'Double damage dealt and taken'],
    medals: { bronze: 2, silver: 5, gold: 8 },
    metric: 'nights',
    opts: { ...citadel, stake: 1 },
    setup: glassSetup,
    hook: glassHook,
    evalMetric: nightMetric,
  }),
  core_blitz: challenge({
    id: 'core_blitz',
    name: 'Core Blitz',
    role: 'dart',
    diff: 'hard',
    desc: 'Race two rival squads for a succession of Cores.',
    rules: ['32-second days', 'Four seconds between Cores', 'Only full captures count'],
    medals: { bronze: 1, silver: 3, gold: 6 },
    metric: 'captures',
    opts: { citadel: false, endless: false, stake: 2 },
    setup: blitzSetup,
    hook: blitzHook,
    evalMetric: s => count(s.scenarioProgress?.captures),
  }),
  iron_siege: challenge({
    id: 'iron_siege',
    name: 'Iron Siege',
    role: 'forge',
    diff: 'expert',
    desc: 'Fortify against a continuous Iron Tide.',
    rules: ['Permanent Iron Tide', 'Three-second dawns', 'Start with 300 Scrap'],
    medals: { bronze: 2, silver: 4, gold: 6 },
    metric: 'nights',
    opts: { ...citadel, stake: 2 },
    setup: ironSetup,
    hook: ironHook,
    evalMetric: nightMetric,
  }),
  volatile_gauntlet: challenge({
    id: 'volatile_gauntlet',
    name: 'Volatile Gauntlet',
    role: 'anvil',
    diff: 'expert',
    desc: 'Turn each chain reaction against the next pack.',
    rules: ['Permanent Volatile Eclipse', '18-second days'],
    medals: { bronze: 2, silver: 5, gold: 8 },
    metric: 'nights',
    opts: { ...citadel, stake: 3 },
    setup: volatileSetup,
    hook: volatileHook,
    evalMetric: nightMetric,
  }),
  relic_rush: challenge({
    id: 'relic_rush',
    name: 'Relic Rush',
    role: 'forge',
    diff: 'medium',
    desc: 'Collect eight Relics while elites grow stronger.',
    rules: ['Bonus drafts every nine daylight seconds', 'Elites gain 50% health'],
    medals: { bronze: 3, silver: 6, gold: 8 },
    metric: 'relics',
    opts: { ...citadel, stake: 1 },
    setup: relicSetup,
    hook: relicHook,
    evalMetric: s => Math.max(
      count(s.scenarioProgress?.relics),
      s.heroes?.[s.scenarioProgress?.slot]?.relics?.length ?? 0,
    ),
  }),
});

function scenarioFor(id) {
  return SCENARIO_IDS.includes(id) ? SCENARIOS[id] : null;
}

export function createScenarioGame(id, createGameFn, opts = {}) {
  const def = scenarioFor(id);
  if (!def) throw new RangeError('unknown_scenario');
  const { seed = 1, helpers = {}, ...options } = opts;
  const s = createGameFn(seed, { ...options, ...def.opts, sandbox: false });
  s.scenario = id;
  s.sandbox = undefined;
  const slot = s.heroes.findIndex(h => h.team === 0 && h.kind === def.role);
  s.scenarioProgress = {
    slot: Math.max(0, slot),
    elapsed: 0,
    nights: 0,
  };
  def.setup(s, helpers);
  return s;
}

// Run once after step(), including the final transition to the end sheet.
// The sandbox branch maintains toggles without enabling commands in a match.
export function scenarioStepHook(state, dt, helpers = {}) {
  if (!state) return;
  if (state.sandbox === true) {
    maintainSandbox(state);
    return;
  }
  const def = scenarioFor(state.scenario);
  if (!def || !state.scenarioProgress || !active(state)) return;
  const elapsed = Math.max(0, finite(dt));
  state.scenarioProgress.elapsed += elapsed;
  def.hook(state, elapsed, helpers);
}

function resultFor(def, value) {
  let medal = 'none';
  let nextTarget = null;
  for (const tier of medals.slice(1)) {
    const target = def.medals[tier];
    if (value < target) {
      nextTarget = target;
      break;
    }
    medal = tier;
  }
  const singular = { bosses: 'boss', nights: 'night', relics: 'relic', captures: 'capture' };
  const label = value === 1 ? singular[def.metric] : def.metric;
  return {
    id: def.id,
    metric: def.metric,
    value,
    medal,
    passed: medal !== 'none',
    nextTarget,
    summary: value + ' ' + label + ' · ' + medal,
  };
}

export function evaluateScenarioMedal(id, state) {
  const def = scenarioFor(id);
  if (!def) throw new RangeError('unknown_scenario');
  return resultFor(def, count(def.evalMetric(state)));
}

// ---- Local progress ----------------------------------------------------

function bestOf(id, row = {}) {
  const attempts = count(row?.attempts);
  const completions = Math.min(attempts, count(row?.completions));
  const bestMetric = attempts ? count(row?.bestMetric) : 0;
  const bestMedal = resultFor(SCENARIOS[id], bestMetric).medal;
  return { id, attempts, completions, bestMetric, bestMedal };
}

export function createScenarioStore(storage = null, { key = 'emberhold-scenarios-v1' } = {}) {
  let rows = {};
  try {
    const json = storage?.getItem(key);
    if (json && json.length < 65536) {
      const parsed = JSON.parse(json);
      if (object(parsed)) {
        for (const id of SCENARIO_IDS) {
          if (Object.hasOwn(parsed, id)) rows[id] = bestOf(id, parsed[id]);
        }
      }
    }
  } catch {
    // Disabled storage and broken JSON both start with an empty scorecard.
  }

  function persist() {
    if (!storage) return true;
    try {
      if (!Object.keys(rows).length && storage.removeItem) storage.removeItem(key);
      else storage.setItem(key, JSON.stringify(rows));
      return true;
    } catch {
      // Keep earned medals for the current session, even in private mode.
      return false;
    }
  }

  function get(id) {
    return scenarioFor(id) ? bestOf(id, rows[id]) : null;
  }

  function record(id, result) {
    const def = scenarioFor(id);
    if (!def || !object(result) || (result.id != null && result.id !== id)) return null;
    if (!Number.isSafeInteger(result.value) || result.value < 0) return null;
    const old = get(id);
    const passed = resultFor(def, result.value).passed;
    rows[id] = bestOf(id, {
      attempts: Math.min(Number.MAX_SAFE_INTEGER, old.attempts + 1),
      completions: Math.min(Number.MAX_SAFE_INTEGER, old.completions + Number(passed)),
      bestMetric: Math.max(old.bestMetric, result.value),
    });
    persist();
    return get(id);
  }

  const list = () => SCENARIO_IDS.map(get);
  function totals() {
    const sum = {
      attempts: 0,
      completions: 0,
      completed: 0,
      bronze: 0,
      silver: 0,
      gold: 0,
    };
    for (const row of list()) {
      sum.attempts += row.attempts;
      sum.completions += row.completions;
      if (row.bestMedal !== 'none') {
        sum.completed++;
        sum[row.bestMedal]++;
      }
    }
    return sum;
  }

  function reset() {
    rows = {};
    return persist();
  }
  return { get, record, list, totals, reset };
}


// ---- Solo sandbox ------------------------------------------------------

// Commands can be an id, { id, ...params } or { id, params }. The specs
// carry the defaults used by the controls. The handler checks all bounds
// again before touching state or passing anything to the simulation.
function command(id, label, params = {}) {
  return Object.freeze({ id, label, params: Object.freeze(params) });
}

export const SANDBOX_COMMANDS = Object.freeze([
  command('infinite_scrap', 'Infinite Scrap'),
  command('spawn_enemy', 'Spawn enemy', { type: 'skitter', count: 1 }),
  command('spawn_boss', 'Spawn boss', { type: 'colossus' }),
  command('clear_enemies', 'Clear enemies'),
  command('jump_wave', 'Start wave', { wave: 1 }),
  command('grant_relic', 'Grant Relic', { relic: 'hollowpoint' }),
  command('heal_all', 'Heal heroes and Embers'),
  command('toggle_day_night', 'Switch day and night'),
  command('set_eclipse', 'Set Eclipse', { eclipse: null }),
  command('spawn_core', 'Place Core'),
  command('spawn_shrine', 'Place shrine', { kind: 'blood_altar' }),
  command('spawn_convoy', 'Start convoy'),
  command('spawn_dummy', 'Place target dummy', { hp: 10000 }),
  command('toggle_godmode', 'God mode'),
  command('reset_cooldowns', 'Reset cooldowns'),
]);

const success = (extra = {}) => ({ ok: true, ...extra });
const failure = error => ({ ok: false, error });
const bounded = (v, low, high) => Number.isInteger(v) && v >= low && v <= high;
const SCRAP_CAP = 999999;
const MAX_ENEMIES = 512;

// Reject extra or conflicting arguments rather than silently executing the
// default action. In particular a misspelled spawn count or relic ID should
// not spend the command on a different encounter or grant.
const allowedParams = {
  infinite_scrap: ['enabled'],
  spawn_enemy: ['type', 'enemy', 'count', 'team', 'elite', 'x', 'y'],
  spawn_boss: ['type', 'boss', 'count', 'team', 'x', 'y'],
  spawn_dummy: ['hp', 'team', 'x', 'y'],
  clear_enemies: [],
  jump_wave: ['wave'],
  grant_relic: ['relic', 'relicId', 'draft'],
  heal_all: [],
  toggle_day_night: [],
  set_eclipse: ['eclipse', 'kind'],
  spawn_core: ['x', 'y'],
  spawn_shrine: ['kind', 'x', 'y'],
  spawn_convoy: ['x', 'y'],
  toggle_godmode: ['enabled'],
  reset_cooldowns: [],
};

function validParams(id, params) {
  const keys = Object.keys(params);
  if (!keys.every(key => allowedParams[id].includes(key))) return false;
  for (const key of keys) {
    const value = params[key];
    if (value === undefined) return false;
    if (value === null && key !== 'eclipse' && key !== 'elite') return false;
  }
  if (keys.includes('type') && (keys.includes('enemy') || keys.includes('boss'))) return false;
  if (keys.includes('kind') && keys.includes('eclipse')) return false;
  if (keys.includes('relicId') && keys.includes('relic')) return false;
  if (keys.includes('draft') && (params.draft !== true || keys.length !== 1)) return false;
  if (keys.includes('x') !== keys.includes('y')) return false;
  return true;
}

function readCommand(cmd) {
  if (typeof cmd === 'string') return { id: cmd, params: {} };
  if (!object(cmd)) return null;
  const id = cmd.id ?? cmd.type;
  if (typeof id !== 'string') return null;
  if (cmd.params !== undefined) return object(cmd.params) ? { id, params: { ...cmd.params } } : null;
  if (cmd.id !== undefined) {
    const { id, ...params } = cmd;
    return { id, params };
  }
  // In {type: 'spawn_enemy', enemy: ...}, type names the command.
  const { type, ...params } = cmd;
  return { id, params };
}

function position(params, fallback) {
  const { x, y } = params.x === undefined && params.y === undefined ? fallback : params;
  if (!Number.isFinite(x) || !Number.isFinite(y) || !sim.inArena(x, y)) return null;
  return { x, y };
}

function nearHero(h) {
  const dx = sim.ARENA.x - h.x;
  const dy = sim.ARENA.y - h.y;
  const length = Math.hypot(dx, dy);
  if (!length) return { x: sim.ARENA.x + 180, y: sim.ARENA.y };
  return {
    x: h.x + 180 * dx / length,
    y: h.y + 180 * dy / length,
  };
}

function fillScrap(s, team, helpers) {
  const t = s.teams[team];
  const amount = Math.max(0, SCRAP_CAP - finite(t.scrap));
  if (helpers.addScrap) helpers.addScrap(s, team, amount);
  else t.scrap = SCRAP_CAP;
}

function toggleScrap(s, team, params, helpers) {
  const t = s.teams[team];
  if (params.enabled !== undefined && typeof params.enabled !== 'boolean') return failure('invalid_toggle');
  const enabled = params.enabled ?? !t.infiniteScrap;
  if (enabled && !t.infiniteScrap) {
    const old = finite(t.scrap);
    fillScrap(s, team, helpers);
    t.savedScrap = old;
    t.infiniteScrap = true;
  } else if (!enabled && t.infiniteScrap) {
    t.scrap = t.savedScrap;
    t.savedScrap = undefined;
    t.infiniteScrap = undefined;
  }
  return success({ enabled });
}

function restoreHero(h) {
  h.hp = h.max;
  h.shield = finite(h.shieldMax);
  h.shieldCd = 0;
  h.stun = 0;
  h.chill = 0;
  h.respawn = 0;
  h.alive = true;
}

function toggleGod(h, params) {
  if (params.enabled !== undefined && typeof params.enabled !== 'boolean') return failure('invalid_toggle');
  const enabled = params.enabled ?? !h.godmode;
  if (enabled) {
    h.godmode = true;
    restoreHero(h);
  } else {
    h.godmode = undefined;
  }
  return success({ enabled });
}

function maintainSandbox(s) {
  for (const t of s.teams ?? []) {
    if (t.infiniteScrap) t.scrap = SCRAP_CAP;
  }
  for (const h of s.heroes ?? []) {
    if (h.godmode && !h.out) restoreHero(h);
  }
  for (const e of s.enemies ?? []) {
    if (e.dummy) e.stun = 3600;
  }
}

function spawnCommand(s, h, id, params, helpers) {
  const boss = id === 'spawn_boss';
  const dummy = id === 'spawn_dummy';
  const type = dummy ? 'breaker' : params.type ?? params.enemy ?? params.boss ?? (boss ? 'colossus' : 'skitter');
  if (typeof type !== 'string' || !Object.hasOwn(sim.ENEMIES, type)) return failure('invalid_enemy');
  if (!!sim.ENEMIES[type].boss !== boss) return failure('invalid_enemy');
  const n = params.count === undefined ? 1 : params.count;
  if (!bounded(n, 1, boss ? 3 : dummy ? 1 : 32)) return failure('invalid_count');
  if (!Array.isArray(s.enemies) || s.enemies.length + n > MAX_ENEMIES) return failure('enemy_limit');
  const team = params.team === undefined ? h.team : params.team;
  if (!bounded(team, 0, s.teams.length - 1) || !hasEmber(s.teams[team])) return failure('invalid_team');
  const elite = params.elite ?? null;
  if (elite !== null && (dummy || boss || !sim.ELITE_IDS.includes(elite))) return failure('invalid_elite');
  const hp = params.hp === undefined ? 10000 : params.hp;
  if (dummy && !bounded(hp, 1, 1000000)) return failure('invalid_hp');
  const pos = position(params, nearHero(h));
  if (!pos) return failure('invalid_position');
  const ids = [];
  for (let k = 0; k < n; k++) {
    const enemy = enemyAt(s, helpers, type, team, pos, elite);
    if (enemy?.id != null) ids.push(enemy.id);
    if (dummy && enemy) {
      enemy.dummy = true;
      enemy.stun = 3600;
      enemy.hp = hp;
      enemy.max = hp;
    }
  }
  return success({ ids, count: n });
}

function clearEnemies(s) {
  const removed = s.enemies?.length ?? 0;
  s.enemies = [];
  s.spawn = [];
  s.shots = (s.shots ?? []).filter(shot => shot.team !== -1);
  return success({ removed });
}

// The complete engine deals drafts, repairs defenses, and generates
// packs. A minimal practice state may have no seeded generator or queue.
// In that case change phase without manufacturing a partial wave.
function sandboxNight(s, helpers) {
  if (helpers.startNight) {
    helpers.startNight(s);
    return;
  }
  if (Number.isFinite(s.seed) && Number.isFinite(s.t) && Array.isArray(s.spawn)) {
    sim.startNight(s);
    return;
  }
  s.phase = 'night';
  s.wave = count(s.wave) + 1;
  s.timer = 0;
  s.core = null;
  s.shrine = null;
}

function sandboxDay(s, helpers) {
  if (helpers.startDay) {
    helpers.startDay(s);
    return;
  }
  if (Number.isFinite(s.seed) && Number.isFinite(s.t) && Array.isArray(s.structs) &&
      s.heroes.every(h => Array.isArray(h.relics))) {
    sim.startDay(s);
    return;
  }
  s.phase = 'day';
  s.timer = sim.DAY_LENGTH;
  s.coreSpawned = false;
  s.shrineSpawned = false;
  s.eclipse = null;
  for (const team of s.teams) team.coreBuff = 0;
  if (s.wave > 0 && helpers.dealDraft) {
    for (const h of s.heroes) {
      if (!h.out && hasEmber(s.teams[h.team])) helpers.dealDraft(s, h);
    }
  }
}

function jumpWave(s, wave, helpers) {
  if (!bounded(wave, 1, 999)) return failure('invalid_wave');
  clearEnemies(s);
  s.wave = wave - 1;
  s.core = null;
  s.shrine = null;
  s.eclipse = null;
  sandboxNight(s, helpers);
  return success({ wave });
}

function togglePhase(s, helpers) {
  if (s.phase === 'night') {
    clearEnemies(s);
    sandboxDay(s, helpers);
  } else {
    sandboxNight(s, helpers);
  }
  return success({ phase: s.phase });
}

function grant(s, h, params, helpers) {
  if (params.draft === true) {
    if (h.draft || h.relics?.length >= 8) return failure('draft_unavailable');
    bonusDraft(s, h, helpers, count(s.wave));
    return success();
  }
  const id = params.relic ?? params.relicId ?? 'hollowpoint';
  if (!sim.RELIC_IDS.includes(id)) return failure('invalid_relic');
  if (h.relics?.includes(id)) return failure('duplicate_relic');
  if (h.relics?.length >= sim.RELIC_IDS.length) return failure('relic_limit');
  if (helpers.grantRelic) helpers.grantRelic(h, id, false);
  else {
    h.relics ??= [];
    h.relics.push(id);
    if (id === 'thorns') {
      h.max += 35;
      if (h.alive) h.hp += 35;
    }
    if (id === 'capacitor') {
      h.shieldMax = finite(h.shieldMax) + 35;
      h.shield = finite(h.shield) + 35;
    }
  }
  // Don't leave an already-owned Relic selectable in an open draft.
  if (h.draft?.choices?.includes(id)) {
    h.draft.choices = h.draft.choices.filter(choice => choice !== id);
    if (!h.draft.choices.length) h.draft = null;
  }
  return success({ relic: id });
}

function healAll(s) {
  for (const h of s.heroes) {
    if (!h.out && hasEmber(s.teams[h.team])) restoreHero(h);
  }
  for (const t of s.teams) {
    if (hasEmber(t) && t.ember) t.ember.hp = t.ember.max;
  }
  for (const st of s.structs ?? []) {
    if (!st.dead && st.hp > 0) st.hp = st.max;
  }
  return success();
}

function resetCooldowns(h) {
  h.qCd = 0;
  h.fireCd = 0;
  h.sprintCd = 0;
  h.shieldCd = 0;
  h.ult = 100;
  return success();
}

function setEclipse(s, params) {
  const kind = params.eclipse === undefined ? params.kind ?? null : params.eclipse;
  if (kind !== null && !sim.ECLIPSE_IDS.includes(kind)) return failure('invalid_eclipse');
  s.eclipse = kind;
  return success({ eclipse: kind });
}

function spawnObjective(s, id, params, helpers) {
  const pos = position(params, sim.ARENA);
  if (!pos) return failure('invalid_position');
  switch (id) {
    case 'spawn_core':
      if (helpers.spawnCore) helpers.spawnCore(s, pos.x, pos.y);
      else coreAt(s, pos);
      break;
    case 'spawn_shrine': {
      const kind = params.kind ?? 'blood_altar';
      if (!sim.SHRINE_IDS.includes(kind)) return failure('invalid_shrine');
      if (helpers.spawnShrine) helpers.spawnShrine(s, kind, pos.x, pos.y);
      else {
        s.shrine = { ...pos, kind, team: -1, prog: 0 };
        s.shrineSpawned = true;
      }
      break;
    }
    case 'spawn_convoy':
      if (helpers.spawnConvoy) helpers.spawnConvoy(s, pos.x, pos.y);
      else {
        s.convoy = {
          ...pos,
          age: 0,
          hp: 720,
          max: 720,
          ttl: 30,
        };
        s.convoySpawned = true;
      }
      break;
  }
  return success(pos);
}

export function applySandboxCommand(state, slot, cmd, helpers = {}) {
  if (state?.sandbox !== true) return failure('not_sandbox');
  if (!Array.isArray(state.heroes) || !bounded(slot, 0, state.heroes.length - 1)) return failure('invalid_slot');
  const h = state.heroes[slot];
  if (!h || h.out || !hasEmber(state.teams?.[h.team])) return failure('invalid_slot');
  const parsed = readCommand(cmd);
  if (!parsed || !SANDBOX_COMMANDS.some(spec => spec.id === parsed.id)) return failure('invalid_command');
  const { id, params } = parsed;
  if (!validParams(id, params)) return failure('invalid_params');
  switch (id) {
    case 'infinite_scrap':
      return toggleScrap(state, h.team, params, helpers);
    case 'spawn_enemy':
    case 'spawn_boss':
    case 'spawn_dummy':
      return spawnCommand(state, h, id, params, helpers);
    case 'clear_enemies':
      return clearEnemies(state);
    case 'jump_wave':
      return jumpWave(state, params.wave, helpers);
    case 'grant_relic':
      return grant(state, h, params, helpers);
    case 'heal_all':
      return healAll(state);
    case 'toggle_day_night':
      return togglePhase(state, helpers);
    case 'set_eclipse':
      return setEclipse(state, params);
    case 'spawn_core':
    case 'spawn_shrine':
    case 'spawn_convoy':
      return spawnObjective(state, id, params, helpers);
    case 'toggle_godmode':
      return toggleGod(h, params);
    case 'reset_cooldowns':
      return resetCooldowns(h);
  }
}

