// Solo modes. Only the local/authoritative simulation may run these hooks.
// Runtime progress is JSON on the match. Definitions and callbacks stay here.
import * as sim from './sim.js';
import { inFloodedTide } from './maps.js';
import { sanitizeForge, forgeMedals } from './challenge-forge.js';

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
// orders: the structures this player has ordered (the build predictor's list).
// A structure is theirs when it stands where they ordered it and `by` names them:
// a teammate may have been first to build the same thing in the same cell.
function observeTutorial(s, slot, past, orders = []) {
  const h = s?.heroes?.[slot];
  if (!h) return { ...past };
  const team = s.teams?.[h.team];
  const origin = past.origin ? { ...past.origin } : { x: finite(h.x), y: finite(h.y) };
  const stats = h.stats ?? {};
  const sprinted = past.sprinted || h.sprint > 0 || h.sprintCd > 0;
  const moved = past.moved || distance(h, origin) >= 32 || stats.distance >= 32;
  const scavenged = past.scavenged || stats.scavenged > 0 || stats.scrap > 0;
  const built = past.built || orders.some(o => (o.tier ?? 1) === 1 && (s.structs ?? []).some(st =>
    st.by === slot && !st.dead && st.type === o.type && st.cx === o.cx && st.cy === o.cy));
  const drafted = past.drafted || h.relics?.length > 0;
  const captured = past.captured || stats.captures > 0 || inContest(s, h); // never the team's Blessing: a bot may have won that
  const survived = !!(past.survived || (hasEmber(team) && clearedNight(s) >= 1));
  return { slot, origin, moved, sprinted, scavenged, built, drafted, captured, survived };
}

// hint: what to do, as one line, or { keys, touch, pad } where the three play it differently.
function lesson(index, id, title, objective, hint, icon, test) {
  const hints = typeof hint === 'string' ? { keys: hint } : hint;
  return Object.freeze({
    id,
    index,
    title,
    objective,
    hint: hints.keys,
    hints,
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
    {
      keys: 'Use WASD to move. Sprint toward a wreck with Shift. Enter: the buttons below. Escape: back.',
      touch: 'Drag anywhere to move. Tap Shift to sprint toward a wreck.',
      pad: 'Use the left stick to move. Sprint toward a wreck with the left trigger. Y: the buttons below. B: back.',
    },
    'sprint',
    p => p.moved && p.sprinted,
  ),
  lesson(
    1, 'scavenge_build', 'From scrap to shelter',
    'Salvage a wreck and build a permanent defense.',
    {
      keys: 'Stand by a wreck and hold F until the ring fills, then place a Wall near your Ember. Only the hero who fills it first is paid, so be quick.',
      touch: 'Stand by a wreck until the ring fills, then drag a Wall near your Ember, or tap Auto-build. Only the hero who fills it first is paid, so be quick.',
      pad: 'Stand by a wreck and hold X until the ring fills. Then D-pad up picks a piece, and A places it near your Ember. Only the hero who fills it first is paid, so be quick.',
    },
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
    'Enter the glowing circle. Stay inside until the Core is yours.',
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
        return {
          action: 'build', progress: 0.5, target: point(home),
          hint: 'Your salvage is done. Still missing: a defense you place yourself, such as a Wall near your Ember.',
        };
      }
      const wrecks = (s.wrecks ?? []).filter(w => !w.dead);
      wrecks.sort((a, b) => distance(a, h) - distance(b, h) ||
        distance(a, sim.ARENA) - distance(b, sim.ARENA) || a.x - b.x || a.y - b.y);
      const channel = Math.min(1, Math.max(0, finite(h.scav) / sim.SCAV_TIME));
      return {
        action: 'scavenge',
        progress: (Number(progress.built) + channel) / 2,
        target: point(wrecks[0]),
        hint: !wrecks.length ? 'No wrecks are left right now. More come at dawn: salvage one yourself.'
          : progress.built ? 'Your defense is done. Still missing: a salvage of your own. If a teammate empties a wreck first, go to another one.'
            : undefined,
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
        hint: s.core ? undefined : 'No Core stands right now. One rises early on every second day, from Day 2 on.',
      };
    case 'survive_night':
      return {
        action: 'defend',
        progress: s.phase === 'night' ? 0.5 : 0,
        target: point(home),
      };
  }
}

/** device: 'keys', 'touch' or 'pad', for the hints' words. */
export function evaluateTutorial(state, slot, progress = {}, orders = [], device = 'keys') {
  const prior = progress?.slot === slot || progress?.slot == null ? progress ?? {} : {};
  const nextProgress = observeTutorial(state, slot, prior, orders);
  const steps = TUTORIAL_STEPS.map(step => ({
    ...step,
    hint: step.hints[device] ?? step.hint,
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
  'tidal_siege',
  'chorus_choir',
  'forward_outpost',
  'barge_blitz',
  'no_wall_bastion',
  'hollow_eclipse',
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

function approach(s, n, team = 0) {
  const ember = s.teams?.[team]?.ember ?? sim.TEAMS[team];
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

const isBoss = e => sim.BOSS_IDS.includes(e.type) && !e.dead && e.hp > 0 && !e.mirage && !e.mini;

/** Count our team's bosses that have fallen since the last look. */
function countBosses(s) {
  const p = s.scenarioProgress;
  const ids = new Set(s.enemies.filter(e => isBoss(e) && e.team === 0).map(e => e.id));
  for (const id of p.liveBosses) {
    if (!ids.has(id)) p.bosses++;
  }
  p.liveBosses = [...ids];
}

/** Once a night: the queued boss gives way to `type`, for each standing team that is not still fighting one. */
function bringBoss(s, helpers, type, n) {
  const p = s.scenarioProgress;
  if (s.phase !== 'night' || p.lastBossWave === s.wave) return;
  p.lastBossWave = s.wave;
  s.spawn = s.spawn.filter(sp => !sim.BOSS_IDS.includes(sp.type));
  s.teams.forEach((t, team) => {
    if (!hasEmber(t) || s.enemies.some(e => isBoss(e) && e.team === team)) return;
    const boss = enemyAt(s, helpers, type, team, approach(s, n, team));
    if (team === 0 && boss?.id != null) p.liveBosses.push(boss.id);
  });
}

// Keep the normal escort packs. Replace the every-fifth-night boss
// in the queue with one immediate rotating encounter on every night.
function bossHook(s, dt, helpers) {
  countBosses(s);
  shortDays(s, s.scenarioProgress.lastBossWave ? 6 : 12);
  const index = Math.max(0, s.wave - 5);
  bringBoss(s, helpers, sim.BOSS_IDS[index % sim.BOSS_IDS.length], index);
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

/** True when a capture has happened since the last look; our own daytime ones are counted. */
function countCaptures(s) {
  const p = s.scenarioProgress;
  let seen = false;
  for (const fx of s.fx ?? []) {
    if (fx.kind !== 'capture' || fx.id <= p.lastCapture) continue;
    p.lastCapture = fx.id;
    // Dusk can partially pay a second Core while the first Core's buff
    // is still active. Only a daytime capture earns a challenge point.
    if (s.phase === 'day' && fx.team === 0 && amber(s)?.coreBuff > 0) p.captures++;
    seen = true;
  }
  return seen;
}

function coreAt(s, pos) {
  s.core = { x: pos.x, y: pos.y, team: -1, prog: 0 };
  s.coreSpawned = true;
}

function blitzSetup(s, helpers, at = sim.ARENA) {
  startWith(s, 90, 32);
  s.wave = 1;
  const p = s.scenarioProgress;
  p.captures = 0;
  p.nextCore = 0;
  p.lastCapture = -1;
  p.round = 0;
  for (const t of s.teams.slice(1)) t.scrap = 140;
  coreAt(s, at);
}

function blitzHook(s, dt, helpers, ring = 120) {
  const p = s.scenarioProgress;
  if (countCaptures(s)) p.nextCore = 4;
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
    x: sim.ARENA.x + Math.cos(angle) * ring,
    y: sim.ARENA.y + Math.sin(angle) * ring,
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

const relicMetric = s => Math.max(
  count(s.scenarioProgress?.relics),
  s.heroes?.[s.scenarioProgress?.slot]?.relics?.length ?? 0,
);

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

// ---- Tidal Siege: the water takes what you build in it ------------------

const WASH = 6; // health a second off a structure standing in the tide

function tideSetup(s) {
  startWith(s, 150, 36);
  s.onlyEclipse = 'tide_surge';
}

function tideHook(s, dt, helpers) {
  // Set at night only, so the outer ring is dry by day (the King Tide has no pack rule that needs it sooner).
  if (s.phase === 'night') s.eclipse = 'tide_surge';
  shortDays(s, 36);
  if (s.phase === 'night' && helpers.hurtStruct) {
    const terrain = sim.mapTerrain(s), ring = sim.ECLIPSES.tide_surge.ringInward;
    for (const st of [...s.structs]) {
      if (inFloodedTide(terrain, st.x, st.y, 1) || !sim.inArena(st.x, st.y, ring)) helpers.hurtStruct(s, st, WASH * dt, -1);
    }
  }
  trackNights(s);
}

// ---- Chorus Choir ------------------------------------------------------

function choirSetup(s) {
  startWith(s, 200, 36);
  s.scenarioProgress.bosses = 0;
  s.scenarioProgress.liveBosses = [];
}

function choirHook(s, dt, helpers) {
  const p = s.scenarioProgress, before = p.bosses;
  countBosses(s);
  if (p.bosses > before) { // each voice silenced fills the squad's Ultimates
    for (const h of s.heroes) if (h.team === 0 && living(h)) h.ult = 100;
  }
  shortDays(s, 24);
  if (s.wave >= 2) bringBoss(s, helpers, 'chorus', s.wave);
}

// ---- Forward Outpost ---------------------------------------------------

const OUTPOST = { out: 560, hold: 100, reach: 150, drain: 1.2 };

/** The outpost's spot: from the Amber Ember toward mid-map, on a grid cell. */
export function outpostSpot() {
  const ember = sim.TEAMS[0], d = Math.hypot(sim.ARENA.x - ember.x, sim.ARENA.y - ember.y);
  const cx = sim.cellOf(ember.x + (sim.ARENA.x - ember.x) / d * OUTPOST.out);
  const cy = sim.cellOf(ember.y + (sim.ARENA.y - ember.y) / d * OUTPOST.out);
  return { cx, cy, x: (cx + 0.5) * sim.CELL, y: (cy + 0.5) * sim.CELL };
}

const outpostLamp = s => {
  const spot = outpostSpot();
  return s.structs.find(st => st.type === 'lamp' && st.team === 0 && !st.dead && st.wait <= 0 && distance(st, spot) <= OUTPOST.hold);
};

/** Point the squad at the outpost: a call with no caller, as a player's own ping is shaped. */
function callOutpost(s) {
  const { x, y } = outpostSpot();
  amber(s).ping = { kind: 'build', ttl: 8, by: -1, pingPos: { x, y }, x, y };
}

function outpostSetup(s) {
  startWith(s, 170, 40);
  const { cx, cy } = outpostSpot();
  const lamp = sim.addStruct(s, 'lamp', 0, cx, cy);
  lamp.wait = 0;
  lamp.cost = 0; // a gift: recycling it pays nothing
  const p = s.scenarioProgress;
  p.dawned = 0;
  p.raidWave = 0;
  p.raiders = [];
  p.lit = true;
}

function outpostHook(s, dt, helpers) {
  const p = s.scenarioProgress, lamp = outpostLamp(s);
  shortDays(s, 40);
  if (s.phase === 'day' && s.wave > p.dawned) {
    p.dawned = s.wave;
    if (lamp) p.nights++; // the night counts only if the second fire saw the dawn
    p.raiders = [];
    if (!lamp) callOutpost(s);
  }
  if (p.lit && !lamp) callOutpost(s);
  p.lit = !!lamp;
  if (s.phase !== 'night') return;
  if (p.raidWave !== s.wave) {
    p.raidWave = s.wave;
    const spot = outpostSpot(), n = 3 + s.wave;
    p.raiders = [];
    for (let k = 0; k < n; k++) {
      const a = k * 2 * Math.PI / n;
      const e = enemyAt(s, helpers, s.wave >= 3 && k % 3 === 0 ? 'spitter' : 'skitter', 0,
        { x: spot.x + Math.cos(a) * 90, y: spot.y + Math.sin(a) * 90 });
      if (e?.id != null) p.raiders.push(e.id);
    }
  }
  if (!lamp) return; // nothing left to sit round: they march on home
  const raiders = new Set(p.raiders);
  let gnawing = 0;
  for (const e of s.enemies) {
    if (!raiders.has(e.id) || e.dead) continue;
    e.root = 1; // a raider digs in where it rose
    if (distance(e, lamp) <= OUTPOST.reach) gnawing++;
  }
  if (gnawing && helpers.hurtStruct) helpers.hurtStruct(s, lamp, gnawing * OUTPOST.drain * dt, -1);
}

// ---- Barge Blitz: the Core rides round the deck ------------------------

const DECK = { ring: 260, turn: 0.14 }; // the Core's circle round mid-deck, and radians a second

function bargeSetup(s, helpers) {
  blitzSetup(s, helpers, { x: sim.ARENA.x + DECK.ring, y: sim.ARENA.y });
}

function bargeHook(s, dt, helpers) {
  blitzHook(s, dt, helpers, DECK.ring);
  const c = s.core;
  if (!c || s.phase !== 'day') return;
  const a = Math.atan2(c.y - sim.ARENA.y, c.x - sim.ARENA.x) + DECK.turn * dt;
  c.x = sim.ARENA.x + Math.cos(a) * DECK.ring;
  c.y = sim.ARENA.y + Math.sin(a) * DECK.ring;
}

// ---- No-Wall Bastion: the Ember fights back -----------------------------

const FLARE = { every: 6, r: 240, share: 0.25, boss: 0.03 };

function bastionSetup(s) {
  startWith(s, 160, 36);
  s.disabledStructs = ['wall', 'spikes'];
  s.scenarioProgress.flare = FLARE.every;
}

function bastionHook(s, dt, helpers) {
  const p = s.scenarioProgress;
  shortDays(s, 36);
  trackNights(s);
  if (s.phase !== 'night' || !helpers.hurtEnemy) return;
  if ((p.flare -= dt) > 0) return;
  p.flare = FLARE.every;
  const ember = amber(s).ember;
  for (const e of [...s.enemies]) {
    if (!e.dead && distance(e, ember) <= FLARE.r) {
      helpers.hurtEnemy(s, e, e.max * (sim.BOSS_IDS.includes(e.type) ? FLARE.boss : FLARE.share), 0, -1);
    }
  }
  helpers.addFx(s, 'nova', ember.x, ember.y, FLARE.r, 0);
}

// ---- Hollow Eclipse ----------------------------------------------------

export const HOLLOW_NIGHT = 8;

/** A different Eclipse every night, in an order the map seed chooses. Set by day, so dusk builds the night's pack under it. */
function hollowEclipse(s) {
  const wave = count(s.wave) + Number(s.phase === 'day');
  lockEclipse(s, sim.ECLIPSE_IDS[((s.mapSeed >>> 0) + wave) % sim.ECLIPSE_IDS.length]);
}

function hollowSetup(s) {
  startWith(s, 220, 34);
  s.scenarioProgress.liveBosses = [];
  hollowEclipse(s);
}

function hollowHook(s, dt, helpers) {
  trackNights(s);
  if (s.scenarioProgress.nights >= HOLLOW_NIGHT) { // the Star has fallen: the run is won
    s.phase = 'over';
    s.winner = 0;
    return;
  }
  hollowEclipse(s);
  shortDays(s, 34);
  if (s.wave === HOLLOW_NIGHT) bringBoss(s, helpers, 'hollow_star', s.wave);
}

export const SCENARIOS = Object.freeze({
  boss_rush: challenge({
    id: 'boss_rush',
    name: 'Boss Rush',
    role: 'anvil',
    diff: 'hard',
    desc: 'Face a different Boss every night, all seven in turn.',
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
    evalMetric: relicMetric,
  }),
  tidal_siege: challenge({
    id: 'tidal_siege',
    name: 'Tidal Siege',
    role: 'cog',
    diff: 'hard',
    desc: 'Hold the Sunk Marches while a King Tide comes in every night.',
    rules: ['A King Tide every night', 'What you build in the water washes away', 'Start with 150 Scrap'],
    medals: { bronze: 3, silver: 6, gold: 9 },
    metric: 'nights',
    opts: { ...citadel, stake: 1, map: 'marches' },
    setup: tideSetup,
    hook: tideHook,
    evalMetric: nightMetric,
  }),
  chorus_choir: challenge({
    id: 'chorus_choir',
    name: 'Chorus Choir',
    role: 'anvil',
    diff: 'expert',
    desc: 'The Chorus sings early, and then it does not stop.',
    rules: ['The Chorus from Night 2, every night', 'Each voice you silence fills your Ultimates'],
    medals: { bronze: 2, silver: 5, gold: 8 },
    metric: 'bosses',
    opts: { ...citadel, stake: 1 },
    setup: choirSetup,
    hook: choirHook,
    evalMetric: s => count(s.scenarioProgress?.bosses),
  }),
  forward_outpost: challenge({
    id: 'forward_outpost',
    name: 'Forward Outpost',
    role: 'cog',
    diff: 'hard',
    desc: 'Keep a second fire burning, far from home.',
    rules: ['A night counts only if a Hearth Lamp stands at the outpost at dawn', 'A raid rises round the outpost every night'],
    medals: { bronze: 2, silver: 4, gold: 7 },
    metric: 'nights',
    opts: { ...citadel, stake: 0, map: 'glacier' },
    setup: outpostSetup,
    hook: outpostHook,
    evalMetric: s => count(s.scenarioProgress?.nights),
  }),
  barge_blitz: challenge({
    id: 'barge_blitz',
    name: 'Barge Blitz',
    role: 'dart',
    diff: 'hard',
    desc: 'Chase the Core round the Provident Deck against two rival squads.',
    rules: ['The Core never stops moving', '32-second days', 'Only full captures count'],
    medals: { bronze: 1, silver: 3, gold: 5 },
    metric: 'captures',
    opts: { citadel: false, endless: false, stake: 1, map: 'barge' },
    setup: bargeSetup,
    hook: bargeHook,
    evalMetric: s => count(s.scenarioProgress?.captures),
  }),
  no_wall_bastion: challenge({
    id: 'no_wall_bastion',
    name: 'No-Wall Bastion',
    role: 'anvil',
    diff: 'medium',
    desc: 'No Walls, no Spikes. Only you, your guns and an angry Ember.',
    rules: ['No Walls or Spikes', 'Your Ember flares every six seconds at night'],
    medals: { bronze: 3, silver: 6, gold: 9 },
    metric: 'nights',
    opts: { ...citadel, stake: 1 },
    setup: bastionSetup,
    hook: bastionHook,
    evalMetric: nightMetric,
  }),
  hollow_eclipse: challenge({
    id: 'hollow_eclipse',
    name: 'Hollow Eclipse',
    role: 'patch',
    diff: 'expert',
    desc: 'Eight nights, eight Eclipses, and the Hollow Star at the end of them.',
    rules: ['Every night is an Eclipse, never the same twice running', 'Night 8 brings the Hollow Star', 'Outlast it to win'],
    medals: { bronze: 3, silver: 5, gold: HOLLOW_NIGHT },
    metric: 'nights',
    opts: { ...citadel, stake: 3 },
    setup: hollowSetup,
    hook: hollowHook,
    evalMetric: nightMetric,
  }),
});

// ---- A player's own challenge (the Challenge Forge) ---------------------

const FORGE_METRIC = { nights: 'nights', tyrants: 'bosses', cores: 'captures', relics: 'relics' };

function forgeSetup(s, helpers, def) {
  startWith(s, def.scrap, def.day);
  s.dayLength = def.day;
  s.waveScale = def.waves / 100;
  s.disabledStructs = def.banned.length ? [...def.banned] : undefined;
  Object.assign(s.scenarioProgress, { forge: def, bosses: 0, liveBosses: [], captures: 0, lastCapture: -1, relics: 0 });
  if (def.eclipse) lockEclipse(s, def.eclipse);
}

function forgeHook(s, dt, helpers) {
  const p = s.scenarioProgress, def = p.forge;
  if (def.eclipse) lockEclipse(s, def.eclipse);
  countBosses(s);
  if (def.tyrants) {
    const index = Math.max(0, s.wave - 1);
    bringBoss(s, helpers, sim.BOSS_IDS[index % sim.BOSS_IDS.length], index);
  }
  countCaptures(s);
  p.relics = relicMetric(s);
  trackNights(s);
}

const forged = new WeakMap(); // one scenario for each definition object, not one a tick
/** The one generic scenario, built from the definition a match carries. */
function forgeScenario(raw) {
  if (raw && forged.has(raw)) return forged.get(raw);
  const def = sanitizeForge(raw), metric = FORGE_METRIC[def.goal], rivals = def.goal === 'cores';
  const scenario = {
    id: 'forge',
    metric,
    medals: forgeMedals(def),
    opts: { citadel: !rivals, endless: !rivals, stake: def.stake, map: def.map },
    setup: (s, helpers) => forgeSetup(s, helpers, def),
    hook: forgeHook,
    evalMetric: metric === 'nights' ? nightMetric : metric === 'relics' ? relicMetric : s => count(s.scenarioProgress?.[metric]),
  };
  if (raw) forged.set(raw, scenario);
  return scenario;
}

/** An official challenge, or, for a match of one, the forge built from what the match says it is. */
function scenarioFor(id, state) {
  if (id === 'forge') return state ? forgeScenario(state.scenarioProgress?.forge) : null;
  return SCENARIO_IDS.includes(id) ? SCENARIOS[id] : null;
}

export function createScenarioGame(id, createGameFn, opts = {}) {
  const { seed = 1, helpers = {}, ...options } = opts;
  let def = scenarioFor(id), role = def?.role, heroChoices;
  if (id === 'forge') {
    const own = sanitizeForge(options.forge); // an option may come from a replay file
    def = forgeScenario(own);
    // The challenge's hero, or the player's own where it is left free. A classic keeps its own place in the squad.
    const kind = own.hero || options.pick?.kind;
    if (sim.ALL_HERO_IDS.includes(kind)) {
      role = kind;
      heroChoices = { [Math.max(0, sim.HERO_IDS.indexOf(kind))]: { kind, aspect: own.hero ? own.aspect : options.pick.aspect } };
    } else role = 'anvil';
  }
  if (!def) throw new RangeError('unknown_scenario');
  const s = createGameFn(seed, { ...options, ...def.opts, ...(heroChoices && { heroChoices }), sandbox: false });
  s.scenario = id;
  s.sandbox = undefined;
  const slot = s.heroes.findIndex(h => h.team === 0 && h.kind === role);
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
  const def = scenarioFor(state.scenario, state);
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
    summary: value + ' ' + label + ' · ' + (medal === 'none' ? 'no medal this time' : medal + ' medal'),
  };
}

export function evaluateScenarioMedal(id, state) {
  const def = scenarioFor(id, state);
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
  /** Another tab may have written since: the higher of what is stored and what we hold. */
  function sync() {
    try {
      const json = storage?.getItem(key);
      if (json && json.length < 65536) {
        const parsed = JSON.parse(json);
        if (object(parsed)) {
          for (const id of SCENARIO_IDS) {
            if (!Object.hasOwn(parsed, id)) continue;
            const disk = bestOf(id, parsed[id]), own = bestOf(id, rows[id]);
            rows[id] = bestOf(id, Object.fromEntries(['attempts', 'completions', 'bestMetric'].map((k) => [k, Math.max(disk[k], own[k])])));
          }
        }
      }
    } catch {
      // Disabled storage and broken JSON add nothing to the scorecard.
    }
  }
  sync();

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
    sync();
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
  const solar = kind === 'solar_flare'; // the one that comes by day
  if (solar && s.phase !== 'day') return failure('not_day');
  s.solar = solar || undefined;
  s.eclipse = solar ? null : kind;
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

