// Emberhold rules. Pure: no DOM, no timers, only seeded randomness. The match state is plain JSON,
// so the server can stringify it and tests can replay it.

import {
  EXTRA_HERO_IDS, EXTRA_HEROES, HERO_ASPECTS as BASE_ASPECTS, aspectOf as aspectIn, applyAspectToHeroDef as aspectDef,
  EXTRA_STRUCTS, ADJACENCY_SYNERGIES as BASE_ADJACENCY, computeAdjacencies as linkGraph,
  EXTRA_ENEMIES, EXTRA_BOSSES, bossPhaseConfig, EXTRA_ECLIPSES, EXTRA_RELICS, EXTRA_SYNERGIES,
  EXTRA_SHRINES, evaluateMerchantOffer, CONVOY_DEF, convoyWindow, convoyPosition, EXTRA_PINGS,
} from './content.js';
import {
  THAW_HERO_IDS, THAW_HEROES, THAW_ASPECTS, THAW_STRUCTS, THAW_ADJACENCY_SYNERGIES, THAW_ENEMIES, THAW_BOSSES,
  THAW_ECLIPSES, THAW_RELICS, THAW_SYNERGIES, THAW_SHRINES, RELIC_ARCHETYPES, TRIO_RESONANCES, computeTrioResonances,
  chorusStanceAt, hollowStarRingBlocked,
} from './content-thaw.js';
import {
  MAP_IDS, MAPS, generateMap, terrainBlockingCells, onIce, inBrush, mapVisionRange, stepMapHazards,
  inFloodedTide, onViaduct, conveyorForce, nearCrystalVein, inRootFissure,
} from './maps.js';
import { LORE_FRAGMENT_DEF, LORE_FRAGMENT_SOURCES, loreHash } from './lore.js';
import { sanitizeMutators } from './rooms.js';
import { emberOf, createMarch, marchStep, marchDusk, marchDawn, marchEnd, hurtCradle, anchorReach, nearCradle, marchTide, MARCH } from './march.js'; // as campaign.js below: only from inside functions
import { SCENARIO_IDS, createScenarioGame, scenarioStepHook, applySandboxCommand as sandboxCommand } from './scenarios.js';
import {
  createCampaignGame, campaignBegin, campaignStepHook, campaignSnapshot, campaignEvent, campaignFx, campaignLevel,
  campaignEnemyHp, campaignEnemyDmg, campaignScrap, campaignPrey, campaignHurtCradle,
  campaignRisen, campaignBoss, classicKit, doctrineEffect, holdEffect,
} from './campaign.js'; // called only while a state has s.campaign, and only from inside functions: the two files import each other
import { sanitizeStage, beginStage, expeditionLevel, runMult, runSum, hasBlessing, hasVow } from './expedition.js'; // the same, for a state with s.expedition

export { EXTRA_HERO_IDS, THAW_HERO_IDS, CONVOY_DEF, MAP_IDS, MAPS, SCENARIO_IDS };
export { RELIC_ARCHETYPES, TRIO_RESONANCES, computeTrioResonances };
export { inFloodedTide, onViaduct, conveyorForce, nearCrystalVein, inRootFissure }; // the terrain tests the rules below use, for bots and the client
export { LORE_FRAGMENT_DEF, LORE_FRAGMENT_SOURCES };
/** The link rules of both expansions, and the graph they make of a list of structures. */
export const ADJACENCY_SYNERGIES = { ...BASE_ADJACENCY, ...THAW_ADJACENCY_SYNERGIES };
export const computeAdjacencies = (structs) => linkGraph(structs, THAW_ADJACENCY_SYNERGIES);
export { SCENARIOS } from './scenarios.js';
export { MUTATOR_DEFAULTS, BOT_DIFFICULTIES, sanitizeMutators } from './rooms.js';

/** Raise this with every change that makes the same seed and inputs play out differently: a replay carries it, and the Theater warns of another one. */
export const RULES_VERSION = 2;

export const CELL = 40;
export const COLS = 90;
const ROWS = 85;
export const WORLD = { w: COLS * CELL, h: ROWS * CELL };

// Embers sit on grid corners so each covers a symmetric 2x2 block of cells.
export const TEAMS = [
  { name: 'Amber', color: '#ffb347', x: 1800, y: 720 },
  { name: 'Azure', color: '#5ab0ff', x: 2760, y: 2360 },
  { name: 'Jade', color: '#4fd69c', x: 840, y: 2360 },
];

/** The playable ground is a circle centred on the three Embers; outside it is open water. */
export const ARENA = { x: (TEAMS[0].x + TEAMS[1].x + TEAMS[2].x) / 3, y: (TEAMS[0].y + TEAMS[1].y + TEAMS[2].y) / 3, r: 1580 };
export const inArena = (x, y, pad = 0) => (x - ARENA.x) ** 2 + (y - ARENA.y) ** 2 <= (ARENA.r - pad) ** 2;
/** Move a unit straight back inside the circle, pad from its edge. */
function keepIn(o, pad) {
  const dx = o.x - ARENA.x, dy = o.y - ARENA.y, d = Math.hypot(dx, dy), max = ARENA.r - pad;
  if (d > max) {
    o.x = ARENA.x + (dx / d) * max;
    o.y = ARENA.y + (dy / d) * max;
  }
}

export const SPRINT = { mult: 1.55, dur: 1.4, cd: 6 };
export const CORE_BUFF = { dmg: 1.15, speed: 1.12, rate: 1.15 };
export const SCRAP_DROP = { dayEvery: 10, nightEvery: 18, maxActive: 6, maxWrecks: 32, minEmberDist: 340, minScrap: 14, maxScrap: 32 };

/** Temporary power-ups AI enemies sometimes drop. Any hero can grab one, rivals included. */
export const UNITY_BUFF = { time: 15, taken: 0.8, shield: 40, speed: 1.2, rate: 1.2, regen: 8, structRate: 1.3, structRepair: 12 };
export const POWERUPS = {
  rush: { name: 'Rush', time: 30, speed: 1.4, text: '30 s: 40% faster' },
  fury: { name: 'Fury', time: 30, mult: 1.5, text: '30 s: 50% more gun damage' },
  mend: { name: 'Mend', heal: 0.5, text: 'Heal half your health' },
  surge: { name: 'Surge', ult: 35, qCut: 0.5, text: '+35% Ultimate & halve Q cooldown' },
  goldrush: { name: 'Goldrush', time: 30, mult: 1.5, text: '30 s team-wide: +50% Scrap from kills and wrecks' },
  unity: { name: 'Ember Unity', time: UNITY_BUFF.time, text: '15 s team-wide: Vanguard DR/shield, Striker speed/rate, Medic regen, Engineer haste & Forge repair' },
};
export const POWERUP_IDS = Object.keys(POWERUPS);
const COMMON_PICKUPS = POWERUP_IDS.filter((id) => id !== 'unity');
export const PICKUP_TTL = 45; // seconds a dropped power-up lies before it fades
const PICKUP_R = 26; // how close a hero must walk to grab one
const PICKUP_R2 = PICKUP_R * PICKUP_R;
const PICKUP_MAGNET_R = 95;
const DROP = { skitter: 0.03, spitter: 0.06, breaker: 0.25, colossus: 1, matriarch: 1, sovereign: 1,
  sapper: 0.05, hexer: 0.1, burrower: 0.12, leech: 0.05, leviathan: 1, void_weaver: 1,
  warden_husk: 0.1, obelisk_bearer: 0.12, tetherer: 0.08, chorus: 1, hollow_star: 1 };

export const MASTERY_CHOICES = {
  empower: { name: 'Empower Relic', text: 'Empower a random Relic (+25% bonus)' },
  scrap: { name: 'Salvage Cache', text: '+45 Scrap for your team & +30% Ultimate' },
  mend_ember: { name: 'Ember Kindling', text: 'Restore +150 Ember HP & +25% Ultimate' },
};

export const RELICS = {
  hollowpoint: { name: 'Hollow Point', text: '+16% gun damage' },
  rapidbolt: { name: 'Rapid Bolt', text: '+15% fire rate and +12% shot speed' },
  pierce: { name: 'Pierce', text: 'Shots hit a second hostile for 65% damage' },
  vampiric: { name: 'Vampiric', text: 'Heal 4 HP per enemy kill or 24 per rival hero' },
  overcharge: { name: 'Overcharge', text: '18% shorter Q cooldown and +20% Ultimate from damage and healing' },
  thorns: { name: 'Thorns', text: '+35 max HP and reflect 12 melee damage' },
  swiftstep: { name: 'Swiftstep', text: '+14% move speed and +50% pickup reach' },
  salvager: { name: 'Salvager', text: '+40% scavenge speed and +25% Scrap from wrecks and kills' },
  fortifier: { name: 'Fortifier', text: 'Build and upgrade for 15% less Scrap with +20% structure HP' },
  executioner: { name: 'Executioner', text: '+28% damage to Elites, bosses and foes below 35% HP' },
  capacitor: { name: 'Capacitor', text: '+35 regenerating shield' },
  arc_coil: { name: 'Arc Coil', text: 'Every fourth volley arcs to a nearby foe for 55% gun damage' },
  ...EXTRA_RELICS,
  ...THAW_RELICS,
};
export const RELIC_IDS = Object.keys(RELICS);
export const SYNERGIES = {
  stormfire: { name: 'Stormfire', req: ['hollowpoint', 'arc_coil'], text: 'Arcs hit two foes for +25% arc damage' },
  bloodforged: { name: 'Bloodforged', req: ['vampiric', 'thorns'], text: 'Heal for all damage reflected by Thorns' },
  gatling: { name: 'Gatling', req: ['rapidbolt', 'pierce'], text: '+10% fire rate and pierced shots deal 80% damage' },
  architect: { name: 'Architect', req: ['fortifier', 'salvager'], text: 'Friendly Turrets and Flame Mortars within 220 units fire 15% faster' },
  ...EXTRA_SYNERGIES,
  ...THAW_SYNERGIES,
};
export const hasRelic = (h, id) => Boolean(Array.isArray(h?.relics) && h.relics.includes(id));
export const isEmpowered = (h, id) => Boolean(Array.isArray(h?.empowered) && h.empowered.includes(id));
const relicFlat = (h, id, amount) => isEmpowered(h, id) ? amount * 1.25 : amount;
const relicBonus = (h, id, base) => hasRelic(h, id) ? 1 + relicFlat(h, id, base - 1) : 1;
const stat = (h, id, key) => hasRelic(h, id) ? relicFlat(h, id, RELICS[id].stats[key]) : 0;
const capacitor = (h) => hasRelic(h, 'capacitor') ? Math.round(relicFlat(h, 'capacitor', 35)) : 0;
const hasDuo = (h, id) => SYNERGIES[id].req.every((r) => hasRelic(h, r));
export const heroSynergies = (h) => Object.keys(SYNERGIES).filter((id) => hasDuo(h, id));
// A Trio Resonance: three Relics of one archetype. Worked out when the list grows, not on every hit.
const NONE = Object.freeze({});
const trios = new WeakMap();
function trio(h, s) {
  if (s && classicKit(s)) return NONE;
  const relics = h?.relics;
  if (!relics || relics.length < 3) return NONE;
  let known = trios.get(relics);
  if (!known || known.n !== relics.length) trios.set(relics, known = { n: relics.length, effects: computeTrioResonances(relics).effects });
  return known.effects;
}

export const ELITES = {
  plated: { name: 'Plated', hpMult: 1.75, speedMult: 1, dmgMult: 1, scrapBonus: 6, dropChance: 1 },
  frenzied: { name: 'Frenzied', hpMult: 1, speedMult: 1.25, dmgMult: 1.2, scrapBonus: 5, dropChance: 0.5 },
  frost: { name: 'Frost', hpMult: 1.2, speedMult: 1, dmgMult: 1, chill: 1.5, scrapBonus: 5, dropChance: 0.5 },
};
export const ELITE_IDS = Object.keys(ELITES);

export const DAY_LENGTH = 50;
const dayLength = (stake) => stake >= 2 ? 40 : DAY_LENGTH;
export const STAKES = [
  { id: 0, name: 'Standard', text: 'Default Emberhold rules', unlockAt: 0 },
  { id: 1, name: 'Stake I · Kindled', text: 'Elites arrive on Night 2, +1 Elite per night', unlockAt: 0 },
  { id: 2, name: 'Stake II · Cinder Tide', text: '40 s days; dawn heals structures 50%', unlockAt: 2 },
  { id: 3, name: 'Stake III · Eclipse Rising', text: 'Eclipses begin Night 2, every 2nd night', unlockAt: 5 },
  { id: 4, name: 'Stake IV · Iron Tyrants', text: 'Bosses +35% HP & armor shield; +10% enemy damage', unlockAt: 10 },
  { id: 5, name: "Stake V · Ember's Edge", text: '+10% enemy speed; start with 45 Scrap', unlockAt: 15 },
];

export const SHRINES = {
  blood_altar: { name: 'Blood Altar', text: 'Pay 10% Ember HP + face 4 Skitters & 1 Elite: +35 Scrap, +25% Ult, bonus Relic Draft (cap 8)' },
  relic_forge: { name: 'Cursed Forge', text: 'Face 2 Breakers & 1 Elite: Empower 1 Relic (+25%) & upgrade 2 structures by one tier' },
  ...EXTRA_SHRINES,
  ...THAW_SHRINES,
};
export const SHRINE_IDS = Object.keys(SHRINES);
export const SHRINE_DEF = { spawnDelay: 12, radius: 75, channelTime: 3, scrapReward: 35, ultGrant: 25, emberDrain: 0.1 };
export const RESPAWN = 8;
export const START_SCRAP = 60;
const EMBER_HP = 1500;
export const EMBER_R = 44;
const EMBER_R2 = EMBER_R * EMBER_R;
const EMBER_ARMOR = 0.3; // share of hero and Turret shot damage an Ember takes; AI enemies hit it in full
export const HERO_R = 14;
export const BUILD_RANGE = 360;
export const NO_BUILD_NEAR_RIVAL = 400;
export const SCAV_RANGE = 50;
export const scavRange = (h) => SCAV_RANGE + stat(h, 'scrap_magnet', 'scrapReach');
export const SCAV_TIME = 1.5;
export const HERO_BOUNTY = 20;
export const EMBER_BOUNTY = 150;
export const AGGRO = 170;
const WRECKS_PER_TEAM = 6; // per day, plus three shared ones mid-map
const WALL_COST = 30; // flow-field price of chewing through a blocking structure, in cells of detour
const ULT_PER_DMG = 0.25;
const ULT_PER_HEAL = 0.4;
const ENDLESS_PACE = 0.5; // endless mode: how much of a normal night's step up in difficulty each night brings

export const HERO_IDS = ['anvil', 'dart', 'patch', 'cog', 'forge'];
export const ALL_HERO_IDS = [...HERO_IDS, ...EXTRA_HERO_IDS, ...THAW_HERO_IDS];
export const TEAM_SIZE = HERO_IDS.length;
export const SLOTS = TEAM_SIZE * TEAMS.length;
/** A hero's slot is team * TEAM_SIZE + its place in HERO_IDS. */
export const teamOf = (slot) => Math.floor(slot / TEAM_SIZE);
export const HEROES = {
  anvil: {
    name: 'Anvil', role: 'Vanguard', hp: 360, speed: 165, passive: 'Shield: soaks 100 damage, refills after 4 s unhurt',
    shield: { max: 100, delay: 4, rate: 25 },
    gun: { name: 'Scattergun', dmg: 11, pellets: 6, spread: 0.3, rate: 1.1, range: 320, speed: 720 },
    q: { name: 'Shockwave', cd: 8, r: 155, dmg: 24, push: 130, stun: 1.6, lunge: 95, taunt: 3.5, text: 'Lunge, knock back and stun hostiles, slow and taunt AI enemies' },
    r: { name: 'Fortify', time: 6, taken: 0.25, taunt: 320, text: '6 s: take 75% less damage, draw and slow nearby AI enemies' },
  },
  dart: {
    name: 'Dart', role: 'Striker', hp: 120, speed: 215, passive: 'Scavenge 2x faster, +15% damage to Spitters, elites, bosses and rivals',
    gun: { name: 'Pulse rifle', dmg: 4.5, pellets: 1, spread: 0.03, rate: 8, range: 460, speed: 900 },
    q: { name: 'Dash', cd: 4, dist: 150, text: 'Dash, then +25% gun damage and +15% speed for 2.5 s' },
    r: { name: 'Overdrive', time: 6, mult: 2, text: '6 s: double fire rate' },
  },
  patch: {
    name: 'Patch', role: 'Medic', hp: 140, speed: 185, passive: 'Triage: +20% speed when moving toward an injured teammate',
    triage: { speed: 1.2, below: 0.5, cone: 0.7 }, // injured: under this share of their health; towards: the cosine of how far off the line to them still counts
    gun: { name: 'Needler', dmg: 13, pellets: 1, spread: 0.02, rate: 4, range: 460, speed: 850 },
    q: { name: 'Mend', cd: 7, r: 165, heal: 75, text: 'Heal 75 HP, cleanse stun and chill, grant +20% speed for 2.5 s' },
    r: { name: 'Second Wind', text: 'Revive downed teammates and fully heal the team' },
  },
  cog: {
    name: 'Cog', role: 'Engineer', hp: 160, speed: 175, passive: 'Tinker Aura: nearby Turrets, Mortars, Beacons, Pylons and Generators run 15% faster. Build for 25% less in 30% less time',
    gun: { name: 'Nailgun', dmg: 16, pellets: 1, spread: 0.02, rate: 3.5, range: 420, speed: 850 },
    q: { name: 'Sentry', cd: 14, ttl: 20, hp: 100, text: 'Drop a free Turret for 20 s' },
    r: { name: 'Overclock', time: 8, mult: 2, text: 'Repair your structures; Turrets, Flame Mortars, Arc Beacons, Frost Pylons, Spikes and Shield Generators run 2x faster for 8 s' },
  },
  forge: {
    name: 'Forge', role: 'Support', hp: 150, speed: 150, passive: 'Shield field: Forge and teammates beside it carry a 50-point barrier',
    gun: { name: 'Rivet gun', dmg: 15, pellets: 1, spread: 0.02, rate: 4, range: 420, speed: 700 },
    q: { name: 'Reforge', cd: 8, r: 175, repair: 110, text: 'Repair structures by 110, temper for 20% less damage for 5 s and grant allies 25 shield' },
    r: { name: 'Aegis', time: 6, taken: 0.5, structTaken: 0.65, text: '6 s: your whole team takes half damage and your structures take 35% less' },
  },
  ...EXTRA_HEROES,
  ...THAW_HEROES,
};
/** Every hero's Aspects: `h.aspect` is a place in its list (0, or undefined, is the plain kit). The classic five have three, the rest two. */
export const HERO_ASPECTS = Object.fromEntries(ALL_HERO_IDS.map(kind =>
  [kind, [...(BASE_ASPECTS[kind] ?? []), ...(THAW_ASPECTS[kind] ?? [])]]));
export const aspectOf = (h) => aspectIn(h, HERO_ASPECTS);
export const applyAspectToHeroDef = (h, base = HEROES[h?.kind]) => aspectDef(h, base, HERO_ASPECTS);
// Definitions are immutable during play. Apply each Aspect once, including for bot decisions.
const aspectDefs = Object.fromEntries(ALL_HERO_IDS.map(kind =>
  [kind, HERO_ASPECTS[kind].map((_, aspect) => applyAspectToHeroDef({ kind, aspect }))]));
const aspectExtras = Object.fromEntries(ALL_HERO_IDS.map(kind => [kind, HERO_ASPECTS[kind].map(a => a.extra ?? NONE)]));
export const heroDef = h => aspectDefs[h.kind][h.aspect || 0] ?? HEROES[h.kind];
/** What a hero's Aspect changes that no multiplier can say (a flag, a flat amount): empty for most. */
export const aspectExtra = h => aspectExtras[h.kind]?.[h.aspect || 0] ?? NONE;

export const STRUCTS = {
  wall: { name: 'Wall', cost: 10, hp: 300, blocks: true, thorns: 8 },
  turret: { name: 'Turret', cost: 40, hp: 150, blocks: true, range: 280, dmg: 12, rate: 3 },
  spikes: { name: 'Spikes', cost: 15, hp: 400, blocks: false, dps: 30, pctDps: 0.02, wearMult: 0.4, shred: 0.15 },
  // Friendly heroes within radius carry a barrier of absorb points, which refills after delay s unhurt.
  // buildTime: seconds after placing before it works. size: how wide it is drawn; it still fills its cell.
  shield: { name: 'Shield Generator', cost: 35, hp: 120, blocks: true, buildTime: 2, size: 28, radius: 90, absorb: 50, delay: 4, rate: 25, linger: 4 },
  frost: { name: 'Frost Pylon', cost: 30, hp: 130, blocks: true, buildTime: 1.5, size: 28, radius: 150, slow: 0.45, dps: 8 },
  ...EXTRA_STRUCTS,
  ...THAW_STRUCTS,
};
const SHIELD_R2 = STRUCTS.shield.radius ** 2;

// Upgrades scale health and output. Base structures omit the tier field in snapshots.
export const TIER2 = 1.5;
export const TIER3 = 2.2;
const tier = (st) => st.tier === 3 ? TIER3 : st.tier === 2 ? TIER2 : 1;
export const REFUND_FULL_WINDOW = 3; // seconds after placement with a 100% Scrap refund
export const REFUND_DECAY_END = 63; // 60 s after the full window, refund tapers from 75% to 60%

/** How much Scrap recycling a structure returns: 100% within 3 s, then 75% tapering linearly to 60% over 60 s, scaled by HP. */
export function refundAmount(st, now) {
  const base = st.cost ?? STRUCTS[st.type].cost * (st.tier ?? 1);
  const age = Math.max(0, now - (st.placedAt ?? 0));
  const rate = age <= REFUND_FULL_WINDOW + 1e-9 ? 1 : 0.75 - 0.15 * clamp((age - REFUND_FULL_WINDOW) / (REFUND_DECAY_END - REFUND_FULL_WINDOW), 0, 1);
  return Math.floor(base * rate * (st.hp / st.max) + 1e-9);
}

export const ENEMIES = {
  skitter: { name: 'Skitter', hp: 30, speed: 120, dmg: 8, rate: 1, r: 10, bounty: 1 },
  spitter: { name: 'Spitter', hp: 45, speed: 80, dmg: 10, rate: 0.8, r: 12, bounty: 1, range: 260 },
  breaker: { name: 'Breaker', hp: 260, speed: 60, dmg: 25, rate: 0.8, r: 20, bounty: 1, structMult: 3 },
  colossus: { name: 'Colossus', hp: 2500, speed: 45, dmg: 40, rate: 0.5, r: 36, bounty: 1, structMult: 2, boss: true, slam: { r: 130, every: 4 } },
  matriarch: { name: 'Hive Matriarch', hp: 2300, speed: 50, dmg: 26, rate: 0.65, r: 32, bounty: 1, structMult: 1.5, boss: true, brood: { every: 5.5, count: 3, range: 320, volley: 5 } },
  sovereign: { name: 'Ash Sovereign', hp: 2400, speed: 62, dmg: 34, rate: 0.7, r: 30, bounty: 1, structMult: 1.8, boss: true, blink: { every: 5, r: 145, drain: 40 } },
  ...EXTRA_ENEMIES,
  ...EXTRA_BOSSES,
  ...THAW_ENEMIES,
  ...THAW_BOSSES,
};
export const BOSS_IDS = ['colossus', 'matriarch', 'sovereign', ...Object.keys(EXTRA_BOSSES), ...Object.keys(THAW_BOSSES)];
const THAW_SPECIALISTS = Object.keys(THAW_ENEMIES);
export const bossForWave = (wave) => wave >= 5 ? BOSS_IDS[(Math.floor(wave / 5) - 1) % BOSS_IDS.length] : null;
const ENEMY_HIT_R2 = Object.fromEntries(Object.entries(ENEMIES).map(([k, d]) => [k, (d.r + 3) ** 2]));
const enemyRadius = e => ENEMIES[e.type].r * (e.mini ? ECLIPSES.twin_moon.bossSize : 1);

/**
 * Eclipses. Every third night (and every second from night 12 in endless mode) falls under one, which bends a rule
 * until dawn. s.eclipse is its key while it lasts, else null.
 * blood_moon: AI enemies move faster and pick up heroes from further off.
 * iron_tide: twice the Breakers, and AI enemies hit structures (not Embers) harder.
 * ash_storm: Turrets and Sentries see less far, and AI enemies arrive with a shield that soaks damage before their health.
 * volatile: an AI enemy bursts as it dies, hurting the heroes and structures (not Embers) around it in full and other AI
 * enemies at `toEnemies` of that (so packs go off in chains, but a wave does not clear itself), and is worth one more Scrap
 * to whoever killed it; one that dies to a burst pays its plain bounty.
 * The shield and the blast are what they would be on a first night, and grow with the night as AI enemies do: shieldGrow
 * and blastGrow of that more for each level after the first (ashShield, volatileBlast). The first Eclipse is on night 3,
 * where they come to 34 and 24.2, a little under the flat 35 and 28 they used to be; by night 9 they are 57 and 30.8.
 * The two rates differ on purpose. A shield is measured against an AI enemy's health, which grows a quarter a level, so it
 * grows fast to go on mattering. A burst is measured against a hero's health, which never grows, so it grows slowly:
 * it takes five at once to down a Dart's 120 on night 6 and four from night 9; at 0.08 a level it took four and, by night 12, three.
 */
export const ECLIPSES = {
  blood_moon: { name: 'Blood Moon', speed: 1.25, aggro: 1.6, text: 'AI enemies are faster and hunt heroes from further off' },
  iron_tide: { name: 'Iron Tide', breakers: 2, structDmg: 1.25, text: 'Twice the Breakers, and structures take more damage' },
  ash_storm: { name: 'Ash Storm', turretRange: 0.75, shield: 26, shieldGrow: 0.15, text: 'Turrets see less far, and AI enemies come shielded' },
  volatile: { name: 'Volatile', blast: 22, blastGrow: 0.05, toEnemies: 0.45, r: 75, scrap: 1, text: 'AI enemies burst when they die' },
  ...EXTRA_ECLIPSES,
  ...THAW_ECLIPSES,
};
export const ECLIPSE_IDS = Object.keys(ECLIPSES);
/** What tonight's Eclipse sets a number to, or `none` when there is no Eclipse or it leaves that number alone. */
const eclipsed = (s, k, none = 1) => ECLIPSES[s.eclipse]?.[k] ?? none;
const grown = (s, base, grow) => base * (1 + grow * Math.max(0, level(s) - 1));
/** The shield an AI enemy arrives with under an Ash Storm tonight, and what a Volatile burst does tonight. */
export const ashShield = (s) => Math.round(grown(s, ECLIPSES.ash_storm.shield, ECLIPSES.ash_storm.shieldGrow));
export const volatileBlast = (s) => grown(s, ECLIPSES.volatile.blast, ECLIPSES.volatile.blastGrow);
/**
 * What an Eclipse does that no number in its row can say, by the moment it happens: `spawn(s, e)` as an AI enemy
 * arrives, `death(s, e, team)` as one dies (team: its killer's, or -1). An Eclipse with a rule of its own puts it here
 * and touches nothing else; spawnEnemy and hurtEnemy call whatever tonight's has.
 */
export const ECLIPSE_HOOKS = {
  ash_storm: { spawn: (s, e) => void (e.shield = ashShield(s)) },
  volatile: { death: burst },
  solar_flare: { day: solarPulse },
  phantom_fog: { vision: mapVisionRange },
  twin_moon: { pack: twinMoon },
  shroud_fall: { night: shroudFall },
  tide_surge: { night: tideRoll },
};
const hook = (s, when, ...args) => ECLIPSE_HOOKS[s.eclipse]?.[when]?.(s, ...args);

/**
 * The Core: on every other day from the second (days 2, 4, 6...) it appears mid-map spawnDelay seconds into the day, and
 * goes at dusk or when taken; the days between are left for raiding. A team with a living hero within radius, and no rival
 * there, fills it over captureTime seconds, after first running down whatever a rival had put in, a second a second.
 * With rivals there too, the team with the most heroes in the ring still has it, but slower: it runs a rival's progress
 * down at contestedRundown and fills at contestedRate. A tie for the most holds it where it is, and an empty ring drains it at decayRate.
 * Taking it pays the team Scrap, mends its Ember, and gives each of its living heroes Ultimate charge and `rush` seconds of Rush.
 * The team also gets CORE_BUFF until dawn. A team leading with at least the dusk threshold when night falls
 * gets only the partial Scrap, healing and charge, without Rush or the blessing.
 * The ring is wide enough for a hero with a gun to move about inside it.
 */
export const CORE_DEF = { spawnDelay: 12, radius: 135, captureTime: 6, decayRate: 0.5, contestedRate: 0.45, contestedRundown: 0.75, dusk: 0.5, scrapReward: 45, emberHeal: 120, ultGrant: 35, rush: 6 };

/** What a player can ask of the bots on their team (an input's one-shot `ping`), and how many seconds the call stands. */
export const PINGS = ['defend', 'core', 'raid', ...EXTRA_PINGS];
export const PING_TTL = 8;

const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
const IDLE = {};
export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export const dist2 = (ax, ay, bx, by) => (ax - bx) * (ax - bx) + (ay - by) * (ay - by);
export const cellOf = (v) => Math.floor(v / CELL);
const inGrid = (cx, cy) => cx >= 0 && cy >= 0 && cx < COLS && cy < ROWS;
// Cells whose centre is on the ground: the only ones that can be built on or walked by pathing.
const LAND = Uint8Array.from({ length: COLS * ROWS }, (_, i) => inArena((i % COLS) * CELL + CELL / 2, Math.floor(i / COLS) * CELL + CELL / 2, CELL / 2));
const onLand = (cx, cy) => inGrid(cx, cy) && LAND[cy * COLS + cx] === 1;
export const num = (v) => (Number.isFinite(v) ? v : 0);
const FACING = TEAMS.map((T) => Math.atan2(ARENA.y - T.y, ARENA.x - T.x)); // each Ember's bearing to mid-map

/** Seeded RNG (mulberry32). Its state lives in the match so a replay is exact. */
function rand(s) {
  s.seed = (s.seed + 0x6d2b79f5) | 0;
  let t = Math.imul(s.seed ^ (s.seed >>> 15), 1 | s.seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/**
 * Where hero number k of a team stands guard, and respawns. The five posts are the same for every team, turned
 * with its Ember to face mid-map (as the wrecks are), so no team's Dart starts the day nearer the Core than another's.
 */
export function post(team, k) {
  const a = FACING[team] - Math.PI / 4 + (k * 2 * Math.PI) / TEAM_SIZE; // Amber faces straight down the map, so its posts are where they always were
  return { x: TEAMS[team].x + Math.cos(a) * 110, y: TEAMS[team].y + Math.sin(a) * 110 };
}

/** Only the caller choosing today's challenge needs the clock. Replays supply the UTC date. */
export function dailySeed(dateStr = '') {
  let hash = 2166136261;
  for (const ch of dateStr) hash = Math.imul(hash ^ ch.charCodeAt(0), 16777619);
  return (hash & 0x7fffffff) || 1;
}

export function createGame(seed = 1, opts = {}) {
  if (SCENARIO_IDS.includes(opts.scenario) || opts.scenario === 'forge') { // forge: a player's own challenge (challenge-forge.js)
    const { scenario, ...rest } = opts;
    // The scenario owns the team layout, stakes and role required for its objective.
    return createScenarioGame(scenario, createGame, { ...rest, seed, mutators: undefined,
      heroChoices: undefined, helpers: scenarioHelpers });
  }
  if (opts.campaign) return createCampaignGame(seed, { ...opts.campaign, heroChoices: opts.heroChoices });
  const raw = opts.mutators, rules = sanitizeMutators(raw);
  const stake = clamp(Math.trunc(num(opts.stake ?? rules.stake)), 0, STAKES.length - 1);
  const stage = sanitizeStage(opts.expedition); // a stage of an Expedition run, or null
  const citadel = opts.citadel === true || rules.citadel || stage !== null;
  const teams = citadel ? 1 : rules.teams;
  const day = Number.isFinite(raw?.dayLength) ? rules.dayLength : dayLength(stake);
  const scrap = Number.isFinite(raw?.startScrap) ? rules.startScrap : stake >= 5 ? 45 : START_SCRAP;
  const map = MAP_IDS.includes(opts.map) ? opts.map : rules.map;
  const s = {
    // mood: which of the three colour moods the match wears. s.seed cannot say: it moves on with every random number.
    t: 0, seed: seed | 0, mood: Math.abs(seed | 0) % 3, phase: 'day', wave: 0, timer: day, dropTimer: SCRAP_DROP.dayEvery, winner: null, nextId: 1, sv: 0,
    endless: opts.endless === true || rules.endless, stake, citadel, daily: typeof opts.daily === 'string' ? opts.daily : rules.daily,
    map, mapSeed: seed | 0, dayLength: day, pvp: rules.pvp, botDifficulty: rules.botDifficulty, lagComp: rules.lagComp,
    waveScale: Number.isFinite(raw?.waveScale) ? clamp(raw.waveScale, 0.25, 3) : 1,
    matchStats: { teams: TEAMS.map(() => ({ gun: 0, ability: 0, relic: 0, struct: 0, heal: 0, mitigated: 0 })), deaths: [] },
    eclipse: null, lastEclipse: null, // tonight's Eclipse (a key of ECLIPSES) or null; and the one before, so no two in a row are the same
    core: null, coreSpawned: false, // the Core while it stands: { x, y, team, prog } (team -1: nobody's yet); and whether today's has appeared
    shrine: null, shrineSpawned: false,
    teams: TEAMS.map((T, k) => ({
      scrap, alive: k < teams, overclock: 0, aegis: 0, coreBuff: 0, goldrush: 0, unity: 0,
      ember: { x: T.x, y: T.y, hp: k < teams ? EMBER_HP : 0, max: EMBER_HP, shield: undefined },
      ping: undefined, infiniteScrap: undefined, savedScrap: undefined,
    })),
    heroes: [], enemies: [], shots: [], structs: [], wrecks: [], pickups: [], fx: [], spawn: [],
    // Optional fields start as undefined and go back to it, never `delete`: an object that keeps one layout stays fast, and JSON leaves
    // undefined out. Here and on every entity they stand in the snapshot's order.
    sandbox: undefined, scenario: undefined, scenarioProgress: undefined, disabledStructs: undefined, campaign: undefined,
    hazards: undefined, zones: undefined, convoy: undefined, solar: undefined, lore: undefined, loreSpawned: undefined, dusk: undefined, convoySpawned: undefined,
    onlyEclipse: undefined, tideLevel: undefined, march: !stage && (opts.march === true || rules.march) ? createMarch(citadel) : undefined, expedition: undefined,
    trail: rules.lagComp ? [] : undefined, // where the heroes stood in the last few ticks, for lag compensation (recordPositions); it stays off the wire
  };
  if (s.march) Object.assign(s, { endless: false, daily: '' });
  if (opts.scenario === 'tutorial') s.scenario = 'tutorial';
  if (opts.sandbox === true) s.sandbox = true;
  for (let team = 0; team < TEAMS.length; team++) {
    HERO_IDS.forEach((base, k) => {
      const i = team * TEAM_SIZE + k, choice = stage?.kit?.[i] ?? opts.heroChoices?.[i]; // a carried hero stays who it was
      const kind = ALL_HERO_IDS.includes(choice?.kind) ? choice.kind : base;
      const aspect = Number.isInteger(choice?.aspect) && choice.aspect > 0 && choice.aspect < HERO_ASPECTS[kind].length ? choice.aspect : undefined;
      const def = heroDef({ kind, aspect }), hp = def.hp, shield = def.shield?.max ?? 0;
      const alive = s.teams[team].alive;
      s.heroes.push({
        i, team, kind, aspect, ...post(team, k), aim: 0, hp: alive ? hp : 0, max: hp, alive, out: !alive, respawn: 0,
        shield, shieldMax: shield, shieldCd: 0, fieldShield: 0, fieldTtl: 0, fireCd: 0, qCd: 0, ult: 0, fortify: 0, overdrive: 0, rush: 0, fury: 0, sprint: 0, sprintCd: 0, stun: 0, scav: 0, scavId: 0,
        relics: [], empowered: [], draft: null, pendingDrafts: undefined, tempo: undefined, haste: undefined, chill: 0, streak: 0, streakTtl: 0, shotsFired: 0,
        stats: { dmg: 0, heal: 0, scrap: 0, kills: 0, pvp: 0, deaths: 0 },
        drift: undefined, burn: undefined, root: undefined, snared: undefined, jumpCd: undefined, weave: undefined, adrenaline: undefined, warp: undefined, phoenix: undefined, pendingCaps: undefined,
        godmode: undefined, damageDealtMult: undefined, damageTakenMult: undefined, buildMult: undefined,
        soaked: undefined, marked: undefined, pollen: undefined, tethered: undefined, slipstream: undefined, highGround: undefined, stationTime: undefined,
        pollenTtl: undefined, phoenixTtl: undefined, soakSlow: undefined, // these stay off the wire
      });
    });
  }
  spawnWrecks(s);
  if (stage) beginStage(s, stage, { grantRelic, addStruct, dealDraft });
  return s;
}

const scenarioHelpers = { spawnEnemy, removeStruct, dealDraft, grantRelic, startDay, startNight, spawnConvoy, hurtEnemy, hurtStruct, addFx, damageModifiers: true };
/** What a campaign mission's hooks may use of the rules (see .audit/campaign-spec.md). */
export const campaignHelpers = {
  rand, nearest, visible, spawnEnemy, spawnRing, addStruct, removeStruct, addFx, dealDraft, grantRelic, startDay, startNight,
  hurtEnemy, hurtHero, hurtStruct, hurtEmber, heal, revive,
};
export function applySandboxCommand(s, slot, command) {
  return sandboxCommand(s, slot, command, scenarioHelpers);
}

export const getMatchStats = s => s.matchStats;

/** The fullest shield an AI enemy can carry tonight (an Ash Storm's, plus an armored boss's on Stake 4), for its bar. */
export const enemyShieldMax = (s, e) => Math.max(e.shield || 0,
  (s.eclipse === 'ash_storm' ? ashShield(s) : 0) + (ENEMIES[e.type].boss && s.stake >= 4 ? Math.round(e.max * 0.25) : 0));

const r2 = (v) => Math.round(v * 100) / 100;

// Only sparse, active records take this path. Keep the hot entity arrays explicit below.
function rounded(value) {
  if (typeof value === 'number') return r2(value);
  if (Array.isArray(value)) return value.map(rounded);
  if (!value || typeof value !== 'object') return value;
  const copy = {};
  for (const key of Object.keys(value)) copy[key] = rounded(value[key]);
  return copy;
}
const timer = value => value > 0 ? r2(value) : undefined;

/** What the server sends each client: the state minus the spawn queue and the heroes' trail, numbers rounded. */
export function snapshot(s) {
  // shortcut: whole state as JSON every time, which leans on the socket's stream compression (see server.js); send deltas if that stops being enough.
  // Rounding into a plain monomorphic object lets JSON.stringify take V8's fast C++ path instead of invoking a JS replacer per field.
  return JSON.stringify({
    t: r2(s.t), seed: s.seed, mood: s.mood, phase: s.phase, wave: s.wave, timer: r2(s.timer), dropTimer: r2(s.dropTimer),
    winner: s.winner, nextId: s.nextId, sv: s.sv, endless: s.endless, stake: s.stake, citadel: s.citadel, daily: s.daily,
    map: s.map, mapSeed: s.mapSeed, dayLength: s.dayLength, pvp: s.pvp, botDifficulty: s.botDifficulty,
    lagComp: s.lagComp, waveScale: s.waveScale, matchStats: rounded(s.matchStats),
    eclipse: s.eclipse, lastEclipse: s.lastEclipse,
    core: s.core ? { x: r2(s.core.x), y: r2(s.core.y), team: s.core.team, prog: r2(s.core.prog) } : null,
    coreSpawned: s.coreSpawned,
    shrine: s.shrine ? { kind: s.shrine.kind, x: r2(s.shrine.x), y: r2(s.shrine.y), team: s.shrine.team, prog: r2(s.shrine.prog) } : null,
    shrineSpawned: s.shrineSpawned,
    teams: s.teams.map((T) => ({
      scrap: T.scrap, alive: T.alive, overclock: r2(T.overclock), aegis: r2(T.aegis), coreBuff: T.coreBuff, goldrush: r2(T.goldrush), unity: r2(T.unity),
      ember: { x: T.ember.x, y: T.ember.y, hp: r2(T.ember.hp), max: T.ember.max, shield: timer(T.ember.shield) },
      ping: rounded(T.ping), infiniteScrap: T.infiniteScrap,
    })),
    heroes: s.heroes.map((h) => ({
      i: h.i, team: h.team, kind: h.kind, aspect: h.aspect, x: r2(h.x), y: r2(h.y), aim: r2(h.aim), hp: r2(h.hp), max: h.max,
      alive: h.alive, out: h.out, respawn: r2(h.respawn), shield: r2(h.shield), shieldMax: h.shieldMax,
      shieldCd: r2(h.shieldCd), fieldShield: h.fieldShield, fieldTtl: r2(h.fieldTtl), fireCd: r2(h.fireCd), qCd: r2(h.qCd), ult: r2(h.ult), fortify: r2(h.fortify),
      overdrive: r2(h.overdrive), rush: r2(h.rush), fury: r2(h.fury), sprint: r2(h.sprint), sprintCd: r2(h.sprintCd), stun: r2(h.stun), scav: r2(h.scav), scavId: h.scavId,
      relics: h.relics, empowered: h.empowered, draft: h.draft, pendingDrafts: h.pendingDrafts || undefined,
      tempo: h.tempo > 0 ? r2(h.tempo) : undefined, haste: h.haste > 0 ? r2(h.haste) : undefined,
      chill: r2(h.chill), streak: h.streak, streakTtl: r2(h.streakTtl), shotsFired: h.shotsFired,
      stats: { dmg: r2(h.stats.dmg), heal: r2(h.stats.heal), scrap: h.stats.scrap, kills: h.stats.kills, pvp: h.stats.pvp, deaths: h.stats.deaths },
      drift: rounded(h.drift), burn: rounded(h.burn), root: timer(h.root), snared: timer(h.snared),
      jumpCd: timer(h.jumpCd), weave: timer(h.weave), adrenaline: timer(h.adrenaline), warp: timer(h.warp),
      godmode: h.godmode, damageDealtMult: h.damageDealtMult, damageTakenMult: h.damageTakenMult, buildMult: h.buildMult,
      soaked: timer(h.soaked), marked: timer(h.marked), pollen: h.pollen, tethered: timer(h.tethered),
      slipstream: timer(h.slipstream), highGround: timer(h.highGround), stationTime: timer(h.stationTime),
    })),
    enemies: s.enemies.map((e) => ({
      id: e.id, type: e.type, team: e.team, x: r2(e.x), y: r2(e.y), hp: r2(e.hp), max: r2(e.max), cd: r2(e.cd), stun: r2(e.stun),
      slam: e.slam !== undefined ? r2(e.slam) : undefined,
      brood: e.brood !== undefined ? r2(e.brood) : undefined,
      blink: e.blink !== undefined ? r2(e.blink) : undefined,
      shield: e.shield !== undefined ? r2(e.shield) : undefined,
      elite: e.elite,
      frost: e.frost !== undefined ? r2(e.frost) : undefined,
      brittle: e.brittle !== undefined ? r2(e.brittle) : undefined,
      deepBrittle: e.deepBrittle !== undefined ? r2(e.deepBrittle) : undefined,
      shred: timer(e.shred), burn: rounded(e.burn), root: timer(e.root), snared: timer(e.snared),
      fuse: timer(e.fuse), channel: timer(e.channel), hex: timer(e.hex), tunnel: rounded(e.tunnel),
      turrets: rounded(e.turrets), beam: rounded(e.beam), mirage: timer(e.mirage), ...(e.mini && { mini: true }),
      escort: e.escort, dummy: e.dummy,
      aim: e.aim === undefined ? undefined : r2(e.aim), spin: e.spin === undefined ? undefined : r2(e.spin), stance: e.stance,
      rings: rounded(e.rings), tetherTarget: rounded(e.tetherTarget), soaked: timer(e.soaked), marked: timer(e.marked), pollen: e.pollen,
    })),
    shots: s.shots.map((sh) => ({
      id: sh.id, x: r2(sh.x), y: r2(sh.y), vx: r2(sh.vx), vy: r2(sh.vy), ttl: r2(sh.ttl), dmg: r2(sh.dmg), team: sh.team, owner: sh.owner,
      rail: sh.rail, bounces: sh.bounces, ricochet: sh.ricochet, pierce: sh.pierce === undefined ? undefined : r2(sh.pierce), arc: sh.arc,
      shatter: sh.shatter, chill: sh.chill, hitId: sh.hitId, hits: sh.hits, source: sh.source, rewind: sh.rewind, scenarioScaled: sh.scenarioScaled, dead: sh.dead,
    })),
    structs: s.structs.map((st) => ({
      id: st.id, type: st.type, team: st.team, cx: st.cx, cy: st.cy, x: st.x, y: st.y, hp: r2(st.hp), max: r2(st.max),
      cd: r2(st.cd), aim: r2(st.aim), ttl: st.ttl > 0 ? Math.max(0.01, r2(st.ttl)) : st.ttl /* a Sentry's last tick is not 0, which means a lasting work */, wait: r2(st.wait), cost: st.cost, placedAt: r2(st.placedAt), tier: st.tier, temper: st.temper > 0 ? r2(st.temper) : undefined, linked: st.linked, by: st.by,
    })),
    wrecks: s.wrecks.map((w) => ({ id: w.id, x: r2(w.x), y: r2(w.y), scrap: w.scrap, ...(w.drop && { drop: true }) })),
    pickups: s.pickups.map((p) => ({ id: p.id, kind: p.kind, x: r2(p.x), y: r2(p.y), ttl: r2(p.ttl) })),
    fx: s.fx.map((f) => ({ id: f.id, kind: f.kind, x: r2(f.x), y: r2(f.y), r: r2(f.r), team: f.team, ttl: r2(f.ttl), owner: f.owner, aim: f.aim == null ? undefined : r2(f.aim), cone: f.cone, tag: f.tag })),
    sandbox: s.sandbox, ...(s.scenario && { scenario: s.scenario }), scenarioProgress: rounded(s.scenarioProgress), disabledStructs: s.disabledStructs,
    campaign: s.campaign && campaignSnapshot(s),
    hazards: rounded(s.hazards), zones: rounded(s.zones), convoy: rounded(s.convoy), solar: s.solar,
    lore: rounded(s.lore), loreSpawned: s.loreSpawned, tideLevel: s.tideLevel, march: rounded(s.march), expedition: s.expedition,
    pending: s.spawn.length,
  });
}

// ---------------------------------------------------------------- grid, structures, pathing

// Derived data (cell lookup, wall grid, flow fields) is kept out of the state and rebuilt
// whenever s.sv changes, so the state itself stays plain JSON.
let samples; // one object of each kind as its own literal makes it, from a scratch match

/**
 * Gives a state that came back from JSON the layouts of a running match, and returns it rebuilt. JSON leaves the
 * `undefined` fields out, and an object without them is a new layout to V8. Every value is as it was.
 */
export function reshape(s) {
  if (!Array.isArray(s?.teams)) return s; // not a match of ours: a replay player may be given another game
  if (!samples) {
    const g = createGame(1);
    samples = { state: g, team: g.teams[0], ember: g.teams[0].ember, heroes: g.heroes[0], wrecks: g.wrecks[0],
      enemies: spawnEnemy(g, 'skitter', 0, ARENA.x, ARENA.y), shots: shoot(g, ARENA.x, ARENA.y, 0, 1, 1, 0, 0, 0),
      structs: addStruct(g, 'wall', 0, 0, 0), fx: addFx(g, 'hit', ARENA.x, ARENA.y, 1, 0),
      zones: zone(g, 'mine', g.heroes[0], ARENA.x, ARENA.y, 1) };
  }
  const like = (sample, o) => {
    const out = { ...sample };
    for (const k in out) out[k] = o[k];
    return Object.assign(out, o); // and any field the sample has not
  };
  const out = like(samples.state, s);
  out.teams = s.teams.map(T => ({ ...like(samples.team, T), ember: like(samples.ember, T.ember) }));
  for (const list of ['heroes', 'enemies', 'shots', 'structs', 'fx', 'wrecks', 'zones']) if (Array.isArray(s[list])) out[list] = s[list].map(o => like(samples[list], o));
  if (s.march) out.march = like(createMarch(), s.march);
  return out;
}

const caches = new WeakMap();
function sameBytes(a, b) {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

function cache(s) {
  let c = caches.get(s);
  if (c && (c.map !== s.map || c.seed !== s.mapSeed)) c = null;
  if (!c || c.sv !== s.sv) {
    const old = c;
    const shields = [];
    c = { sv: s.sv, cells: new Map(), wall: new Uint8Array(COLS * ROWS), flows: [null, null, null], cradle: -1, shields, frosts: [], lamps: [], presses: [] };
    c.map = s.map;
    c.seed = s.mapSeed;
    c.terrain = old?.terrain ?? generateMap(s.map, s.mapSeed);
    c.pillars = old?.pillars ?? terrainBlockingCells(c.terrain);
    for (const { cx, cy } of c.pillars) c.wall[cy * COLS + cx] = 2;
    for (const st of s.structs) {
      const idx = st.cy * COLS + st.cx;
      c.cells.set(idx, st);
      if (STRUCTS[st.type].blocks) c.wall[idx] = 1;
      if (st.type === 'shield') shields.push(st);
      if (st.type === 'frost') c.frosts.push(st);
      if (st.type === 'lamp') c.lamps.push(st);
      if (st.type === 'press') c.presses.push(st);
    }
    // A flow field reads nothing but the wall grid: Spikes laid or worn out leave it as it was, and the fields with it.
    if (old && sameBytes(old.wall, c.wall)) c.flows = old.flows;
    caches.set(s, c);
  }
  return c;
}

export const mapTerrain = s => cache(s).terrain;
export function structureAdjacencies(s) {
  const c = cache(s);
  return c.graph ??= computeAdjacencies(s.structs);
}

const pillar = (s, x, y) => s.map === 'ruin' && cache(s).wall[cellOf(y) * COLS + cellOf(x)] === 2;

export function visible(s, observer, target, range) {
  if (s.map !== 'spire' && s.map !== 'ruin' && s.eclipse !== 'phantom_fog') return true;
  // A ranged attacker firing out of Spire brush reveals itself for its attack cooldown.
  // Otherwise it can pin a repairable turret forever without any defender seeing it.
  if (s.map === 'spire' && target.cx == null && ENEMIES[target.type]?.range && target.cd > 0)
    return dist2(observer.x, observer.y, target.x, target.y) <= (range * (s.eclipse === 'phantom_fog' ? 0.5 : 1)) ** 2;
  const view = { mapState: mapTerrain(s), eclipse: s.eclipse };
  let sight = (ECLIPSE_HOOKS[s.eclipse]?.vision ?? mapVisionRange)(view,
    { x: observer.x, y: observer.y, team: observer.team, type: observer.type, cx: observer.cx, visionRange: range }, target);
  if (sight > 0 && sight < range) { // hidden by brush or fog, not by a pillar
    if (observer.kind === 'kestrel' && inBrush(view.mapState, target.x, target.y)) sight = Math.min(range, sight * HEROES.kestrel.highGround.brushSight);
    // A team's Lamps show it what stands near them. An AI enemy's `team` is the Ember it attacks, so it gets nothing from them.
    if (observer.team >= 0 && (observer.type === undefined || observer.cx !== undefined) && lamplit(s, observer.team, target)) sight = range;
  }
  return sight > 0 && dist2(observer.x, observer.y, target.x, target.y) <= sight ** 2;
}

function lamplit(s, team, target) {
  const L = STRUCTS.lamp;
  for (const st of cache(s).lamps) {
    if (st.team !== team || st.wait > 0) continue;
    const r = L.revealRadius + doctrineEffect(s, team, 'lampReach') + (structureAdjacencies(s).byId[st.id]?.counts.forward_bastion ? ADJACENCY_SYNERGIES.forward_bastion.effect.lampRevealBonus : 0);
    if (dist2(st.x, st.y, target.x, target.y) <= r * r) return true;
  }
  return false;
}

// s.trail holds the hero centres immediately before each of the last ticks, newest last, as x, y by slot. It cannot be
// worked out again, so it is part of the state: a replay that seeks to a checkpoint then judges the next shots as the match did.
const HISTORY_TICKS = 12;
/** The furthest back, in ticks, a gun is judged. A slower line than that leads its targets for the rest. */
export const REWIND_TICKS = 10;
const REWIND_STEP = 8; // the most a hero covers in a tick on foot, a Rush and a Sprint together
const AWAY = -1e6; // where a hero who was down is put: out of reach of anything
function recordPositions(s) {
  const row = s.trail.length < HISTORY_TICKS ? new Array(SLOTS * 2).fill(AWAY) : s.trail.shift();
  for (const h of s.heroes) {
    row[h.i * 2] = h.alive ? h.x : AWAY;
    row[h.i * 2 + 1] = h.y;
  }
  s.trail.push(row);
}

/**
 * Where hero o stood n ticks ago: where a player on a slow line saw it. A hero who has gone further since than legs can
 * take it (a Dash, a lunge, a Jump Pad, a hook) or was down then is judged where it is now. It has escaped, or has only
 * just come back, and a hit on the spot it left or fell at would look absurd to its player. A dead hero is never hit.
 */
function seenAt(s, o, n) {
  if (!n) return o;
  const row = s.trail[s.trail.length - n], x = row[o.i * 2], y = row[o.i * 2 + 1];
  return dist2(x, y, o.x, o.y) <= (REWIND_STEP * n) ** 2 ? { x, y } : o;
}

/**
 * The rival hero whose hit circle, ticksAgo ticks ago, overlaps this one, or null. Never moves or damages a hero.
 * sh: a shot in flight, which passes by what it has hit already. heroes: the picture to look in, if not the match's own.
 */
export function rewindHitCheck(s, ticksAgo, x, y, r, team, sh = IDLE, heroes = s.heroes) {
  if (!Number.isInteger(ticksAgo) || ticksAgo < 0 || ticksAgo > HISTORY_TICKS || s.pvp === false && team >= 0 ||
      !Number.isFinite(x + y + r) || r < 0) return null;
  if (ticksAgo && !(ticksAgo <= s.trail?.length)) return null;
  let hit = null, best = (r + HERO_R) ** 2, point = null;
  for (const h of heroes) {
    if (!h.alive || h.team === team || sh.hits?.includes(-1 - h.i) || sh.hitId === -1 - h.i) continue;
    const p = seenAt(s, h, ticksAgo);
    const d = dist2(x, y, p.x, p.y);
    if (d < best || d === best && point && nearerMid(p, point)) {
      hit = h;
      point = p;
      best = d;
    }
  }
  return hit;
}

export const structAt = (s, cx, cy) => (inGrid(cx, cy) ? cache(s).cells.get(cy * COLS + cx) : undefined);
const blocks = (st) => st !== undefined && STRUCTS[st.type].blocks;

export function addStruct(s, type, team, cx, cy, ttl = 0) {
  const hp = STRUCTS[type].hp;
  const st = { id: s.nextId++, type, team, cx, cy, x: cx * CELL + CELL / 2, y: cy * CELL + CELL / 2, hp, max: hp, cd: 0, aim: 0, ttl, wait: STRUCTS[type].buildTime ?? 0, cost: STRUCTS[type].cost, placedAt: s.t,
    tier: undefined, temper: undefined, accrued: undefined, linked: undefined, by: undefined, dead: undefined };
  s.structs.push(st);
  s.sv++;
  return st;
}

function removeStruct(s, st) {
  st.dead = true;
  s.structs.splice(s.structs.indexOf(st), 1);
  s.sv++;
}

/** Distance (in cells) from every cell to a team's Ember. Walls are expensive, not impassable. */
function flow(s, team) {
  const c = cache(s), em = emberOf(s, team);
  const ex = Math.round(em.x / CELL), ey = Math.round(em.y / CELL);
  if (s.march) { // one field for every team, made again when the Cradle has moved a cell
    team = 0;
    if (c.cradle !== ey * COLS + ex) c.flows[0] = null;
    c.cradle = ey * COLS + ex;
  }
  if (c.flows[team]) return c.flows[team];
  const d = new Float32Array(COLS * ROWS).fill(Infinity);
  const queue = [];
  for (const [dx, dy] of [[-1, -1], [0, -1], [-1, 0], [0, 0]]) {
    d[(ey + dy) * COLS + ex + dx] = 0;
    queue.push((ey + dy) * COLS + ex + dx);
  }
  // shortcut: label-correcting queue instead of a heap; ample for a 90x85 grid
  for (let qi = 0; qi < queue.length; qi++) {
    const i = queue[qi], x = i % COLS, y = (i - x) / COLS;
    const enter = c.wall[i] ? WALL_COST : 0;
    for (const [dx, dy] of DIRS) {
      const nx = x + dx, ny = y + dy;
      if (!onLand(nx, ny)) continue;
      if (dx && dy && (c.wall[y * COLS + nx] || c.wall[ny * COLS + x])) continue; // no squeezing past wall corners
      const nd = d[i] + (dx && dy ? 1.414 : 1) + enter;
      const n = ny * COLS + nx;
      if (c.wall[n] !== 2 && nd < d[n] - 1e-3) {
        d[n] = nd;
        queue.push(n);
      }
    }
  }
  return (c.flows[team] = d);
}

/** The point an AI enemy at (x, y) should walk to next on its way to a team's Ember. */
function flowTarget(s, team, x, y) {
  const c = cache(s), d = flow(s, team);
  const cx = clamp(cellOf(x), 0, COLS - 1), cy = clamp(cellOf(y), 0, ROWS - 1);
  if (d[cy * COLS + cx] === 0) return emberOf(s, team);
  let best = Infinity, bx = cx, by = cy;
  for (const [dx, dy] of DIRS) {
    const nx = cx + dx, ny = cy + dy;
    if (!onLand(nx, ny)) continue;
    if (dx && dy && (c.wall[cy * COLS + nx] || c.wall[ny * COLS + cx])) continue;
    const n = ny * COLS + nx;
    const v = d[n] + (dx && dy ? 1.414 : 1) + (c.wall[n] ? WALL_COST : 0);
    if (v < best) {
      best = v;
      bx = nx;
      by = ny;
    }
  }
  return { x: bx * CELL + CELL / 2, y: by * CELL + CELL / 2 };
}

/** Shove a unit, unless that would put it inside a blocking structure. */
function nudge(s, o, dx, dy, wall = cache(s).wall) {
  const x = clamp(o.x + dx, HERO_R, WORLD.w - HERO_R), y = clamp(o.y + dy, HERO_R, WORLD.h - HERO_R);
  if (inArena(x, y, HERO_R) && !wall[cellOf(y) * COLS + cellOf(x)]) {
    o.x = x;
    o.y = y;
  }
}

export function nearerMid(a, b) {
  return (dist2(a.x, a.y, ARENA.x, ARENA.y) - dist2(b.x, b.y, ARENA.x, ARENA.y) ||
    a.x - b.x || a.y - b.y) < 0;
}

export function nearest(list, x, y, range, ok) {
  let best = null, bd = range * range;
  for (const o of list) {
    if (!ok(o)) continue;
    const d = dist2(x, y, o.x, o.y);
    if (d < bd || d === bd && best && nearerMid(o, best)) {
      bd = d;
      best = o;
    }
  }
  return best;
}

/** Nearest AI enemy or rival hero within range of (x, y). Used by Turrets and bots. kind: the hero who looks, for a Kestrel sees further into brush. */
export function nearestHostile(s, team, x, y, range, skip = null, skip2 = null, kind = undefined) {
  let best = null, bd = range * range;
  const observer = { team, x, y, kind };
  for (const o of s.enemies) {
    if (o.dead || o === skip || o === skip2) continue;
    const d = dist2(x, y, o.x, o.y);
    if ((d < bd || d === bd && best && nearerMid(o, best)) && visible(s, observer, o, range)) {
      bd = d;
      best = o;
    }
  }
  for (const o of s.heroes) {
    if (s.pvp === false || !o.alive || o.team === team || o === skip || o === skip2) continue;
    const d = dist2(x, y, o.x, o.y);
    if ((d < bd || d === bd && best && nearerMid(o, best)) && visible(s, observer, o, range)) {
      bd = d;
      best = o;
    }
  }
  return best;
}

function nearestEmber(s, x, y) {
  let best = -1, bd = Infinity;
  s.teams.forEach((T, k) => {
    const d = dist2(x, y, T.ember.x, T.ember.y);
    if (T.alive && (d < bd || d === bd && nearerMid(T.ember, s.teams[best].ember))) {
      bd = d;
      best = k;
    }
  });
  return best;
}

// ---------------------------------------------------------------- damage and rewards

/** Hero slot for personal Q, R and relic effects, so a client can identify its own. */
export function addFx(s, kind, x, y, r, team, owner) {
  const f = { id: s.nextId++, kind, x, y, r, team, ttl: 0.45, owner, aim: undefined, cone: undefined, tag: undefined };
  s.fx.push(f);
  if (s.campaign) campaignFx(s, kind, team, owner);
  return f;
}

function charge(h, amount) {
  h.ult = Math.min(100, h.ult + amount * relicBonus(h, 'overcharge', 1.2));
}

function credit(s, owner, dmg, team, source) {
  if (team >= 0) s.matchStats.teams[team][source ?? (owner < 0 ? 'struct' : 'gun')] += dmg;
  if (owner < 0) return;
  const h = s.heroes[owner];
  h.stats.dmg += dmg;
  // The cone and piercing rail can charge on a whole pack at once. Keep
  // Supernova and Orbital Beam from becoming the default attack in a crowd.
  const chargeRate = h.kind === 'cinder' || h.kind === 'prism' ? 0.6 : 1;
  charge(h, dmg * ULT_PER_DMG * chargeRate);
}

function damageTo(h, target, dmg, source, s) {
  dmg *= h?.damageDealtMult ?? 1;
  if (target.snared > 0) dmg *= 1 + HEROES.bramble.q.shred;
  if (h?.kind === 'dart' && (target.kind || target.type === 'spitter' || target.elite || ENEMIES[target.type]?.boss)) dmg *= 1.15;
  if (!h) return dmg;
  const prize = target.elite || ENEMIES[target.type]?.boss;
  if (h.kind === 'kestrel' && (!source || source === 'gun') && (target.marked > 0 || ENEMIES[target.type]?.boss)) dmg *= heroDef(h).gun.markedMult;
  const resonance = trio(h, s);
  if (source === 'ability') dmg *= resonance.abilityDmgMult ?? 1;
  if (prize || target.kind) dmg *= resonance.eliteBossRivalMult ?? 1;
  if (controlled(target)) dmg *= 1 + stat(h, 'shatter_lens', 'ccCritBonus');
  const execute = hasDuo(h, 'apex_hunter') ? SYNERGIES.apex_hunter.effect.executeBelow : 0.35;
  return prize || target.hp < target.max * execute ? dmg * relicBonus(h, 'executioner', 1.28) : dmg;
}

// ---- what the Thaw adds to a unit: soaked, a barrier lent for a while, a brand

/** A soaked unit takes more from Frost and Arc and wades: how much, for any soak whoever laid it. */
const SOAK = { taken: HEROES.loom.gun.soak.taken, slow: 1 - RELICS.tidestone.stats.soakSlow };
const soak = (o, time, slow = RELICS.tidestone.stats.soakSlow) => {
  if (!(o.soaked >= time)) o.soaked = time;
  if (!(o.soakSlow >= slow)) o.soakSlow = slow;
};
/** How fast a unit moves through the water where it stands: 1 on dry ground. The Marches' night tide floods its flats, a Tide Surge the arena's outer ring. */
function wade(s, o) {
  let speed = 1;
  if (s.tideLevel === 1 && inFloodedTide(mapTerrain(s), o.x, o.y, 1)) speed = MAPS.marches.tideSpeedMult;
  if (s.eclipse === 'tide_surge' && !inArena(o.x, o.y, ECLIPSES.tide_surge.ringInward)) speed = Math.min(speed, 1 - ECLIPSES.tide_surge.slow);
  return speed;
}
/** A barrier on top of a hero's own, kept where Phoenix Protocol keeps its: the larger stands, none stack, and it goes when spent or after `time` seconds (never, with none). */
function overshield(h, amount, time) {
  const add = amount - (h.phoenix ?? 0);
  if (add <= 0) return;
  h.phoenix = amount;
  h.phoenixTtl = time;
  h.shieldMax += add;
  h.shield += add;
}
const weaveShield = (h, s) => stat(h, 'aegis_weave', 'qShield') * (trio(h, s).shieldHealMult ?? 1);
/** Pyre Brand: an ability's hit sets what it leaves standing alight, unless it burns already. */
function brand(s, o, owner) {
  const h = s.heroes[owner];
  if (h && !o.burn && hasRelic(h, 'pyre_brand')) o.burn = { owner, ttl: stat(h, 'pyre_brand', 'abilityBurnTime'), dps: stat(h, 'pyre_brand', 'abilityBurnDps') };
}
/** Whether no more drops can lie (null), one can (-1), or one can in place of the old drop at this index. */
function dropSlot(s, maxEvict = Infinity) {
  const D = SCRAP_DROP;
  if (s.wrecks.filter((w) => w.drop).length >= D.maxActive) {
    const retire = s.wrecks.findIndex((w) => w.drop && w.scrap <= maxEvict && !s.heroes.some((h) => h.alive && h.scavId === w.id));
    return retire < 0 ? null : retire;
  }
  return s.wrecks.length >= D.maxWrecks ? null : -1;
}
/** Lays a Scrap drop at a point, if the cap leaves room for one. */
function layDrop(s, x, y, scrap, maxEvict = Infinity) {
  const slot = dropSlot(s, maxEvict);
  if (slot === null || pillar(s, x, y)) return;
  if (slot >= 0) s.wrecks.splice(slot, 1);
  s.wrecks.push({ id: s.nextId++, x, y, scrap, drop: true, dead: undefined });
}

/** Barge Beacon: the dawn's crate, on the side of the hold that faces mid-map, at the first spot nothing stands on. */
function lowerCrate(s, team, scrap) {
  const em = s.teams[team].ember, facing = Math.atan2(ARENA.y - em.y, ARENA.x - em.x);
  for (const turn of [0, 0.4, -0.4, 0.8, -0.8, 1.2, -1.2]) {
    const x = em.x + Math.cos(facing + turn) * 230, y = em.y + Math.sin(facing + turn) * 230, next = s.nextId;
    if (structAt(s, cellOf(x), cellOf(y))) continue;
    layDrop(s, x, y, scrap);
    if (s.nextId > next) return void addFx(s, 'scrapdrop', x, y, 42, -1);
  }
}

const isSolar = s => s.phase === 'day' && (s.solar || s.eclipse === 'solar_flare');
const scrapMult = (s, T) => (T.goldrush > 0 ? POWERUPS.goldrush.mult : 1) * (isSolar(s) ? ECLIPSES.solar_flare.scrapMult : 1)
  * (s.eclipse === 'tide_surge' ? ECLIPSES.tide_surge.scrapMult : 1) * (s.campaign ? campaignScrap(s, T) : 1);

/** What a kill at this spot pays with a Scrap Press of the killers' near it. The Press keeps the fraction, so kills worth one Scrap add up. */
function pressed(s, team, at, bounty) {
  const press = team >= 0 && cache(s).presses.find((st) => st.team === team && st.wait <= 0 && dist2(st.x, st.y, at.x, at.y) <= STRUCTS.press.radius ** 2);
  if (!press) return bounty;
  press.accrued = (press.accrued ?? 0) + bounty * STRUCTS.press.scrapBonus;
  const whole = Math.floor(press.accrued + 1e-9);
  press.accrued -= whole;
  return bounty + whole;
}

/** Stunned, rooted or chilled: what Shatter Lens and Apex Hunter ask of a foe. */
const controlled = (o) => o.stun > 0 || o.root > 0 || o.frost > 0 || o.chill > 0;
const apexKill = (h) => {
  if (h && hasDuo(h, 'apex_hunter')) h.ult = Math.min(100, h.ult + SYNERGIES.apex_hunter.effect.apexUlt);
};

function rewardKill(s, team, owner, bounty, rival) {
  if (team < 0) return;
  const h = s.heroes[owner];
  if (h) {
    h.stats[rival ? 'pvp' : 'kills']++;
    if (hasRelic(h, 'salvager')) {
      // Pay fractional bonuses on single-Scrap kills whenever the cumulative bonus crosses an integer.
      const rate = relicFlat(h, 'salvager', 0.25);
      bounty += bounty === 1 ? Math.floor(h.stats.kills * rate) - Math.floor((h.stats.kills - 1) * rate) : Math.round(bounty * rate);
    }
    if (h.alive) {
      if (hasRelic(h, 'adrenaline')) h.adrenaline = stat(h, 'adrenaline', 'killSpeedTime');
      h.qCd = Math.max(0, h.qCd - stat(h, 'chrono_shard', 'killQCut'));
      if (hasRelic(h, 'vampiric')) heal(s, h, h, relicFlat(h, 'vampiric', rival ? 24 : 4), false);
      const more = h.tempo > 0 && aspectExtra(h).tempoOnKill; // a Harpoonist's kill keeps its Dash tempo going, up to twice a Dash's
      if (more) h.tempo = Math.min(5, h.tempo + more);
      h.streak++;
      h.streakTtl = 5.5;
      if (h.streak % (h.streak <= 20 ? 5 : 10) === 0) {
        h.ult = Math.min(100, h.ult + 6);
        addFx(s, 'streak', h.x, h.y, 40, h.team);
      }
    }
  }
  s.teams[team].scrap += Math.round(bounty * scrapMult(s, s.teams[team]));
}

function hurtEnemy(s, e, dmg, team, owner, source) {
  if (e.dead) return 0;
  if (e.turrets) dmg *= bossPhaseConfig(e.type, { turretsAlive: e.turrets.length }).taken;
  dmg = damageTo(s.heroes[owner], e, dmg, source, s);
  if (e.shred > 0) dmg *= 1 + STRUCTS.spikes.shred;
  if (e.deepBrittle > 0) dmg *= 1.25;
  else if (e.brittle > 0) dmg *= 1.15;
  if (e.marked > 0 && team >= 0) dmg *= HEROES.kestrel.q.mark.taken; // shortcut: a mark serves every team, not only the one that laid it; record the team if rivals share marks in play
  if (e.stance === 'anvil') dmg *= ENEMIES.chorus.stanceRules.anvil.taken;
  const soaked = Math.min(e.shield ?? 0, dmg); // an Ash Storm's shield goes first
  const dealt = Math.min(dmg, e.hp + soaked);
  credit(s, owner, dealt, team, source);
  if (soaked && !(e.shield -= soaked)) e.shield = undefined;
  e.hp -= dmg - soaked;
  if (e.hp > 0) {
    if (e.type === 'void_weaver' && !e.splitDone && !e.mirage) splitWeaver(s, e);
    if (source === 'ability') brand(s, e, owner);
    return dealt;
  }
  e.dead = true;
  if (e.tetherSlot !== undefined) s.heroes[e.tetherSlot].tethered = undefined;
  if (e.type === 'sapper') explodeSapper(s, e);
  if (e.mirage) return dealt;
  if (s.campaign) campaignEvent(s, 'kill', { type: e.type, elite: e.elite, id: e.id, team, owner });
  if (ENEMIES[e.type].boss && !e.mini) spawnLore(s, e.x, e.y, 'boss', e.type);
  const h = s.heroes[owner], elite = ELITES[e.elite];
  const isBoss = ENEMIES[e.type].boss && !e.mini;
  const prize = isBoss ? 'bossScrap' : elite ? 'eliteScrap' : null;
  const bonus = prize ? Math.round(stat(h, 'bounty_hunter', prize)) : 0;
  const bounty = bonus + ENEMIES[e.type].bounty + (elite?.scrapBonus ?? 0) + (chain.length ? 0 : eclipsed(s, 'scrap', 0));
  if (controlled(e)) apexKill(h);
  rewardKill(s, team, owner, pressed(s, team, e, bounty), false);
  const pop = addFx(s, 'pop', e.x, e.y, ENEMIES[e.type].r * 2, -1);
  if (e.mini) pop.tag = 'mini'; // it bursts as wide as the Boss it is not
  hook(s, 'death', e, team);
  if (e.frost > 0 && hasDuo(h, 'shatter_storm')) shatter(s, e, h);
  if (rand(s) < (e.mini ? 0.35 : elite?.dropChance ?? DROP[e.type])) {
    const chance = isBoss ? 0.5 : elite || e.mini ? 0.2 : 0.08;
    const kind = rand(s) < chance ? 'unity' : COMMON_PICKUPS[Math.floor(rand(s) * COMMON_PICKUPS.length)];
    s.pickups.push({ id: s.nextId++, kind, x: e.x, y: e.y, ttl: PICKUP_TTL });
  }
  return dealt;
}

/**
 * A Volatile night: a dying AI enemy bursts. Whoever killed it is paid for the AI enemies its burst kills in turn, but
 * gets no credit for the damage. A burst that kills sets off more: they wait in `chain` and go off in turn inside the
 * first one's call, so a pack of any size goes up without a deeper stack. `chain` is empty again when that call returns.
 */
const chain = [];
function burst(s, e, team) {
  chain.push(e);
  if (chain.length > 1) return; // set off by a burst still going off below us on the stack: it comes to this one in turn
  const V = ECLIPSES.volatile, r2 = V.r * V.r, dmg = volatileBlast(s);
  try {
    for (let n = 0; n < chain.length; n++) { // every death in the chain is the first killer's, so `team` holds for them all
      const { x, y } = chain[n], near = (o) => dist2(x, y, o.x, o.y) < r2;
      addFx(s, 'blast', x, y, V.r, -1);
      for (const h of s.heroes) if (near(h)) hurtHero(s, h, dmg, -1, -1);
      for (let k = s.structs.length - 1; k >= 0; k--) if (near(s.structs[k])) hurtStruct(s, s.structs[k], dmg, -1); // backwards: one that falls is cut out behind us
      for (const o of s.enemies) if (near(o)) hurtEnemy(s, o, dmg * V.toEnemies, team, -1); // the dead are passed over; one that dies here joins the chain
    }
  } finally {
    chain.length = 0;
  }
}

function hurtHero(s, h, dmg, team, owner, chill = 0, source) {
  if (!h.alive || h.godmode || team >= 0 && s.pvp === false) return;
  dmg = damageTo(s.heroes[owner], h, dmg, source, s) * (h.damageTakenMult ?? 1);
  if (h.marked > 0 && team >= 0) dmg *= HEROES.kestrel.q.mark.taken;
  const raw = dmg;
  if (h.sprint > 0 && SPRINT.dur - h.sprint < stat(h, 'phase_cloak', 'cloakTime'))
    dmg *= 1 - stat(h, 'phase_cloak', 'sprintReduction');
  if (h.stationTime > 0) dmg *= 1 - stat(h, 'barge_anchor', 'anchorDR');
  // Skyline Raider: the landing from a Jump Pad is the first seconds of its cooldown.
  if (h.jumpCd > STRUCTS.jumppad.cd - SYNERGIES.skyline_raider.effect.landingTime && hasDuo(h, 'skyline_raider')) dmg *= 1 - SYNERGIES.skyline_raider.effect.landingDR;
  if (s.teams[h.team].unity > 0) dmg *= UNITY_BUFF.taken;
  else if (chill) h.chill = chill;
  if (h.fortify > 0) dmg *= HEROES.anvil.r.taken;
  if (s.teams[h.team].aegis > 0) dmg *= HEROES.forge.r.taken;
  s.matchStats.teams[h.team].mitigated += raw - dmg + Math.min(h.shield, dmg);
  credit(s, owner, Math.min(dmg, h.hp + h.shield), team, source);
  if (h.shieldMax) h.shieldCd = shieldOf(h).delay; // any hit, absorbed or not, restarts the wait
  const soaked = Math.min(h.shield, dmg);
  h.shield -= soaked;
  if (h.phoenix && (h.phoenix -= soaked) <= 0) h.phoenix = h.phoenixTtl = undefined;
  h.hp -= dmg - soaked;
  if (h.hp > 0) {
    if (source === 'ability') brand(s, h, owner);
    return;
  }
  const killer = s.heroes[owner], chilled = h.chill > 0;
  if (controlled(h)) apexKill(killer);
  Object.assign(h, { hp: 0, alive: false, respawn: RESPAWN, fieldShield: 0, fieldTtl: 0, fortify: 0, overdrive: 0, rush: 0, fury: 0, sprint: 0, sprintCd: 0, stun: 0, scav: 0, scavId: 0, chill: 0, streak: 0, streakTtl: 0 });
  h.tempo = h.haste = undefined;
  for (const key of ['burn', 'root', 'snared', 'weave', 'phoenix', 'adrenaline', 'warp', 'jumpCd', 'drift',
    'soaked', 'marked', 'pollen', 'tethered', 'slipstream', 'highGround', 'stationTime', 'pollenTtl', 'phoenixTtl', 'soakSlow']) h[key] = undefined;
  if (hasDuo(h, 'phoenix_protocol')) h.respawn -= SYNERGIES.phoenix_protocol.effect.respawnCut;
  h.stats.deaths++;
  if (h.stats.deaths === 1 && hasBlessing(s, 'ferry')) h.respawn = 0;
  const deaths = s.matchStats.deaths;
  deaths.push([Math.round(h.x), Math.round(h.y), h.team, h.i, r2(s.t)]);
  if (deaths.length > 64) deaths.shift();
  rewardKill(s, team, owner, pressed(s, team, h, HERO_BOUNTY), true);
  addFx(s, 'down', h.x, h.y, 40, h.team);
  if (chilled && hasDuo(killer, 'shatter_storm')) shatter(s, h, killer);
}

function hurtStruct(s, st, dmg, owner, team = s.heroes[owner]?.team ?? -1, source) {
  if (st.dead || team >= 0 && s.pvp === false) return;
  const attacker = s.heroes[owner];
  dmg *= attacker?.damageDealtMult ?? 1;
  if (!source || source === 'gun') dmg *= relicBonus(attacker, 'siege_breaker', 1 + RELICS.siege_breaker.stats.structDmg);
  const raw = dmg;
  if (st.type === 'wall') {
    dmg *= structureAdjacencies(s).byId[st.id]?.effects.taken ?? 1;
    const { wallRadius, wallReduction } = SYNERGIES.iron_fortress.effect;
    if (s.heroes.some(h => h.team === st.team && h.alive && dist2(h.x, h.y, st.x, st.y) <= wallRadius ** 2 &&
        hasDuo(h, 'iron_fortress'))) dmg *= 1 - wallReduction;
  }
  if (st.temper > 0) dmg *= 0.8;
  if (s.campaign?.doctrine) dmg *= 1 + doctrineEffect(s, st.team, 'structTaken');
  if (st.tier === 3 && s.heroes.some((h) => h.team === st.team && h.alive && trio(h, s).tier3Taken)) dmg *= TRIO_RESONANCES.bastion.effect.tier3Taken;
  // What Spikes spend on a foe is no hit, so Aegis leaves it.
  if (source !== 'wear' && s.teams[st.team].aegis > 0) dmg *= HEROES.forge.r.structTaken;
  s.matchStats.teams[st.team].mitigated += raw - dmg;
  credit(s, owner, Math.min(dmg, st.hp), team, source);
  st.hp -= dmg;
  if (st.hp <= 0) {
    if (st.type === 'relay' && team >= 0 && team !== st.team) s.teams[team].scrap += STRUCTS.relay.bounty;
    removeStruct(s, st);
  }
}

function hurtEmber(s, k, dmg, team, owner, source) {
  if (s.march) return team < 0 ? hurtCradle(s, dmg) : undefined;
  if (team >= 0 && s.pvp === false) return;
  dmg *= s.heroes[owner]?.damageDealtMult ?? 1;
  const T = s.teams[k];
  if (!T.alive || T.ember.hp <= 0) return;
  const absorbed = Math.min(T.ember.shield ?? 0, dmg);
  if (absorbed && !(T.ember.shield -= absorbed)) T.ember.shield = undefined;
  s.matchStats.teams[k].mitigated += absorbed;
  credit(s, owner, Math.min(dmg, T.ember.hp + absorbed), team, source);
  dmg -= absorbed;
  T.ember.hp -= dmg;
  if (T.ember.hp > 0) return;
  T.ember.hp = 0; // the team is eliminated at the end of this step
  if (team >= 0) s.teams[team].scrap += EMBER_BOUNTY;
}

/** The rule a hero's barrier refills by: its own (Anvil), else the Shield Generator's. */
const shieldOf = (h) => heroDef(h).shield ?? STRUCTS.shield;

/** The barrier the shield field a hero stands in lends it: that of the best working Shield Generator of its team in reach, or of a living Forge teammate (itself included). */
function fieldOf(s, h) {
  let best = null;
  for (const st of cache(s).shields) {
    if (st.wait <= 0 && st.team === h.team && dist2(h.x, h.y, st.x, st.y) <= SHIELD_R2 && (!best || tier(st) > tier(best))) best = st;
  }
  return best ?? s.heroes.find((o) => o.kind === 'forge' && o.alive && o.team === h.team && dist2(h.x, h.y, o.x, o.y) <= SHIELD_R2);
}

const fieldStrength = (source) => source ? STRUCTS.shield.absorb * tier(source) : 0;
const baseShield = (s, h) => (heroDef(h).shield?.max ?? 0) + capacitor(h) + (s.teams[h.team].unity > 0 ? UNITY_BUFF.shield : 0);

function heal(s, src, o, amount, charges) {
  const a = Math.min(amount * (trio(src, s).shieldHealMult ?? 1), o.max - o.hp);
  o.hp += a;
  src.stats.heal += a;
  s.matchStats.teams[src.team].heal += a;
  if (charges) charge(src, a * ULT_PER_HEAL);
}

/** A hero's repair of a structure, counted beside its healing as Forge's is. */
function mend(s, h, st, amount) {
  const a = Math.min(amount, st.max - st.hp);
  st.hp += a;
  h.stats.heal += a;
  s.matchStats.teams[h.team].heal += a;
}

function revive(s, h, atEmber) {
  if (atEmber) Object.assign(h, post(h.team, h.i % TEAM_SIZE));
  const shieldMax = baseShield(s, h) + fieldStrength(fieldOf(s, h));
  if (hasDuo(h, 'phoenix_protocol')) h.phoenix = SYNERGIES.phoenix_protocol.effect.respawnShield;
  Object.assign(h, { alive: true, hp: h.max, shieldMax: shieldMax + (h.phoenix ?? 0), shield: shieldMax + (h.phoenix ?? 0), shieldCd: 0, fieldShield: 0, fieldTtl: 0, sprint: 0, sprintCd: 0, respawn: 0 });
}

function eliminate(s, k) {
  const T = s.teams[k];
  T.alive = false;
  T.ember.hp = 0;
  for (const h of s.heroes) if (h.team === k) Object.assign(h, { alive: false, out: true, hp: 0, fieldShield: 0, fieldTtl: 0, sprint: 0, sprintCd: 0, draft: null, pendingDrafts: undefined, pendingCaps: undefined, tempo: undefined, haste: undefined, streak: 0, streakTtl: 0 });
  s.structs = s.structs.filter((st) => st.team !== k);
  s.sv++;
  addFx(s, 'fall', T.ember.x, T.ember.y, 240, k);
}

function shoot(s, x, y, angle, speed, range, dmg, team, owner) {
  const sh = { id: s.nextId++, x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, ttl: range / speed, dmg, team, owner,
    rail: undefined, bounces: undefined, ricochet: undefined, pierce: undefined, arc: undefined, shatter: undefined, chill: undefined,
    hitId: undefined, hits: undefined, source: undefined, rewind: undefined, scenarioScaled: undefined, dead: undefined };
  s.shots.push(sh);
  return sh;
}

// ---------------------------------------------------------------- heroes

/** Heroes walk through their own team's structures; a rival's blocking structure stops them. */
export function moveHero(s, h, dx, dy, dt = 1 / 60) {
  // Retain a small share of velocity while skating (4x faster decay than raw map friction keeps Glacier classic balance tight). A blink is displacement, never momentum.
  if (dt > 0 && s.map === 'barge') { // a belt carries whoever stands on it
    const belt = conveyorForce(mapTerrain(s), h.x, h.y);
    dx += belt.vx * dt;
    dy += belt.vy * dt;
  }
  // Kestrel keeps its footing on ice.
  if (dt > 0 && s.map === 'glacier' && h.kind !== 'kestrel' && onIce(mapTerrain(s), h.x, h.y)) {
    const keep = h.drift ? (1 - MAPS.glacier.iceFriction) ** (dt * 240) : 0;
    dx += ((h.drift?.x ?? 0) * dt - dx) * keep;
    dy += ((h.drift?.y ?? 0) * dt - dy) * keep;
    if (Math.abs(dx) + Math.abs(dy) > 0.001) h.drift = { x: dx / dt, y: dy / dt };
    else h.drift = undefined;
  } else if (h.drift) h.drift = undefined;
  // shortcut: collides on the hero's centre point, so a body can overlap a wall edge by its radius
  const c = cache(s), here = cellOf(h.y) * COLS + cellOf(h.x);
  const open = (x, y) => {
    const i = cellOf(y) * COLS + cellOf(x);
    return i === here || !c.wall[i] || c.cells.get(i)?.team === h.team;
  };
  const nx = clamp(h.x + dx, HERO_R, WORLD.w - HERO_R);
  if (open(nx, h.y)) h.x = nx;
  const ny = clamp(h.y + dy, HERO_R, WORLD.h - HERO_R);
  if (open(h.x, ny)) h.y = ny;
  keepIn(h, HERO_R);
}

/** A new piece's health before its builder's Relics. The client asks too, for its stand-in. */
export const structBaseHp = (s, type) => STRUCTS[type].hp * runMult(s, 'structHp');

export function buildCost(kind, type, h = null) {
  return Math.round(STRUCTS[type].cost * (kind === 'cog' ? 0.75 : 1) * relicBonus(h, 'fortifier', 0.85) * (h?.buildMult ?? 1));
}

export function upgradeCost(kind, type, nextTier, h = null) {
  return Math.round(buildCost(kind, type, h) * (nextTier === 3 ? 1.5 : 1));
}

const nearLivingEmber = (s, x, y, r, skipTeam) =>
  s.teams.some((T, k) => T.alive && k !== skipTeam && dist2(x, y, T.ember.x, T.ember.y) < r * r);

const hostileInCell = (s, team, cx, cy) =>
  s.enemies.some((e) => !e.dead && cellOf(e.x) === cx && cellOf(e.y) === cy) ||
  s.heroes.some((h) => h.alive && h.team !== team && cellOf(h.x) === cx && cellOf(h.y) === cy);

/** A finished Lamp lets its team build near it, wherever the builder stands, and so does an open Mooring Anchor of a March. */
const lampReach = (s, team, x, y) =>
  anchorReach(s, team, x, y) || cache(s).lamps.some((st) => st.team === team && st.wait <= 0 && dist2(st.x, st.y, x, y) <= lampBuildRadius(s, team) ** 2);
/** How far from its Hearth Lamps a team may build. The client draws it. */
export const lampBuildRadius = (s, team) => STRUCTS.lamp.buildRadiusBonus + doctrineEffect(s, team, 'lampReach');

/** Why hero i may not build this here, or null if they may. */
export function canBuild(s, i, type, cx, cy) {
  const h = s.heroes[i];
  if (!h || !h.alive) return 'down';
  if (!Object.hasOwn(STRUCTS, type) || s.disabledStructs?.includes(type)) return 'type';
  if (!Number.isInteger(cx) || !Number.isInteger(cy) || !onLand(cx, cy)) return 'bounds';
  if (cache(s).wall[cy * COLS + cx] === 2) return 'terrain';
  const x = cx * CELL + CELL / 2, y = cy * CELL + CELL / 2;
  if (dist2(h.x, h.y, x, y) > BUILD_RANGE * BUILD_RANGE && !lampReach(s, h.team, x, y)) return 'range';
  const st = structAt(s, cx, cy);
  if (st) { // the same again on our own finished structure is an upgrade: it stands already, so only the Scrap can stop it
    if (st.team !== h.team || st.type !== type || st.tier >= 3 || st.ttl > 0 || st.wait > 0) return 'occupied';
    return s.teams[h.team].scrap < upgradeCost(h.kind, type, (st.tier ?? 1) + 1, h) ? 'scrap' : null;
  }
  const cap = STRUCTS[type].maxPerTeam;
  if (cap && s.structs.reduce((n, o) => n + (o.type === type && o.team === h.team ? 1 : 0), 0) >= cap) return 'limit';
  if (nearLivingEmber(s, x, y, 60, -1) || nearCradle(s, x, y, MARCH.clear)) return 'ember';
  if (nearLivingEmber(s, x, y, NO_BUILD_NEAR_RIVAL, h.team) && !nearCradle(s, x, y, MARCH.fortify)) return 'rival';
  if (STRUCTS[type].blocks && hostileInCell(s, h.team, cx, cy)) return 'unit';
  if (s.teams[h.team].scrap < buildCost(h.kind, type, h)) return 'scrap';
  return null;
}

function tryBuild(s, h, b) {
  if (canBuild(s, h.i, b.type, b.cx, b.cy) !== null) return;
  let st = structAt(s, b.cx, b.cy);
  const base = structBaseHp(s, b.type);
  const baseHp = st ? st.max / tier(st) : base;
  const nextTier = st ? (st.tier ?? 1) + 1 : 1;
  const paid = st ? upgradeCost(h.kind, b.type, nextTier, h) : buildCost(h.kind, b.type, h);
  s.teams[h.team].scrap -= paid;
  if (st) {
    const whole = st.hp >= st.max;
    st.tier = nextTier;
    st.cost = (st.cost ?? STRUCTS[b.type].cost) + paid;
    if (whole) st.placedAt = s.t; // accidental upgrade on a whole structure gets the 3 s window; damaged ones do not (prevents mend-and-recycle exploit)
  } else {
    st = addStruct(s, b.type, h.team, b.cx, b.cy);
    if (h.kind === 'cog') st.wait *= 0.7;
    st.cost = paid;
  }
  st.by = h.i; // whose order its present tier was, for the trophies
  // A fortified build retains its bonus through an upgrade, but cannot earn it twice.
  st.hp = st.max = Math.max(baseHp, base * relicBonus(h, 'fortifier', 1.2)) * tier(st) * (st.tier === 3 ? trio(h, s).tier3HpMult ?? 1 : 1);
}

function tryRemove(s, h, r) {
  const st = structAt(s, r.cx, r.cy);
  if (!st || st.team !== h.team || st.ttl > 0 || (dist2(h.x, h.y, st.x, st.y) > BUILD_RANGE * BUILD_RANGE && !lampReach(s, h.team, st.x, st.y))) return;
  s.teams[h.team].scrap += refundAmount(st, s.t);
  removeStruct(s, st);
}

/** Dart's Dash: a blink the way it is moving (the way it aims, if standing still). The client runs this too, to predict its own. */
export function dash(s, h, mx, my) {
  lunge(s, h, mx, my, HEROES.dart.q.dist);
}

export function vanguardLunge(s, h, mx, my) {
  lunge(s, h, mx, my, heroDef(h).q.lunge);
}

function lunge(s, h, mx, my, distance) {
  // An angle, not mx / length: for a tiny move such as 5e-324 the length rounds off and the blink comes out 41% long.
  const a = mx || my ? Math.atan2(my, mx) : h.aim, hop = distance / 10;
  for (let k = 0; k < 10; k++) moveHero(s, h, Math.cos(a) * hop, Math.sin(a) * hop, 0); // small hops so a rival Wall stops it
}

// The client reads the next three too, to predict its own hero by the same rules.
/** How many times its gun's usual rate a hero fires at. */
export const heroFireMult = (h, s) => (h.overdrive > 0 ? HEROES.dart.r.mult : 1)
  * (s && s.teams[h.team]?.coreBuff > 0 ? CORE_BUFF.rate : 1)
  * (s?.teams[h.team]?.unity > 0 ? UNITY_BUFF.rate : 1)
  * (h.hp < h.max / 2 ? 1 + stat(h, 'berserker', 'lowHpRate') : 1)
  * (h.warp > 0 ? 1 + SYNERGIES.time_warp.effect.haste : 1)
  * relicBonus(h, 'rapidbolt', 1.15) * (hasDuo(h, 'gatling') ? 1.1 : 1);
/**
 * Patch's passive, Triage: is this hero a Patch walking (mx, my) towards a teammate who is injured? The client asks the
 * same of its own predicted steps, so this may read nothing but the state and the move.
 */
export function triage(s, h, mx, my) {
  if (h.kind !== 'patch' || !(mx || my)) return false;
  const T = HEROES.patch.triage, len = Math.hypot(mx, my), below = aspectExtra(h).triage?.below ?? T.below;
  // Injured: a living teammate under `below` of their health, wherever they are. One who is down is no patient: there is nothing to Mend.
  // Towards: within the cone, about 45 degrees either side of the straight line to them, so that circling a fight is not a rush to it.
  return s.heroes.some((o) => {
    if (o.team !== h.team || o.i === h.i || !o.alive || o.hp >= o.max * below) return false; // by slot: the client asks with a copy of the hero
    const dx = o.x - h.x, dy = o.y - h.y;
    return mx * dx + my * dy > T.cone * len * Math.hypot(dx, dy);
  });
}
/** Hearth Compass: is its holder out of building reach of its own Ember? */
const roaming = (s, h) => hasRelic(h, 'hearth_compass') && s.teams[h.team] !== undefined &&
  dist2(h.x, h.y, emberOf(s, h.team).x, emberOf(s, h.team).y) > BUILD_RANGE * BUILD_RANGE;
/** What water leaves of a hero's pace. The deeper counts, not both; Tidal Charts give part of the loss back. */
function footing(h, s) {
  const pace = Math.min(h.soaked > 0 ? 1 - (h.soakSlow ?? RELICS.tidestone.stats.soakSlow) : 1, s ? wade(s, h) : 1);
  return pace < 1 && s?.campaign ? pace + (1 - pace) * holdEffect(s, h.team, 'water') : pace;
}
/** World units a second. Pass the match for the Core blessing and movement direction for Triage. */
export const heroSpeed = (h, s, mx = 0, my = 0) =>
  heroDef(h).speed * (h.rush > 0 ? POWERUPS.rush.speed : 1) * (s && triage(s, h, mx, my) ? HEROES.patch.triage.speed : 1)
  * (h.adrenaline > 0 ? 1 + stat(h, 'adrenaline', 'killSpeed') : 1)
  * (h.warp > 0 ? 1 + SYNERGIES.time_warp.effect.haste : 1)
  * (h.sprint > 0 && !(h.tethered > 0) ? SPRINT.mult * (aspectExtra(h).sprintMult ?? 1) : 1) * (s && s.teams[h.team]?.coreBuff > 0 ? CORE_BUFF.speed : 1)
  * (h.tempo > 0 ? 1.15 : 1) * (h.haste > 0 ? 1.2 : 1) * (h.slipstream > 0 ? HEROES.loom.undertow.speed : 1)
  * footing(h, s)
  * (s && roaming(s, h) ? 1 + stat(h, 'hearth_compass', 'roamBonus') : 1)
  * (s?.teams[h.team]?.unity > 0 ? UNITY_BUFF.speed : h.chill > 0 ? 0.8 : 1) * relicBonus(h, 'swiftstep', 1.14);

/**
 * May this hero use its Q or R (key 'q' or 'r') now? Forge's Reforge needs something of its team's in reach to mend.
 * Cog's Sentry can still find no room once this says yes: ability() has the last word on that.
 */
export function canCast(s, h, key) {
  if (!h.alive || h.stun > 0) return false;
  if (key === 'r') return h.ult >= 100;
  const q = heroDef(h).q;
  if ((h.root > 0 || h.tethered > 0) && ['anvil', 'dart', 'prism', 'kestrel'].includes(h.kind)) return false; // a Q that moves its hero
  if (h.kind === 'cog' && s.disabledStructs?.includes('turret')) return false;
  return h.qCd <= 0 && (h.kind !== 'forge' || s.structs.some((st) => st.team === h.team && st.hp < st.max && dist2(h.x, h.y, st.x, st.y) <= q.r * q.r));
}

/** Q, once canCast allows it. Returns false if nothing happened, so the cooldown is not spent. */
function ability(s, h, mx, my) {
  const def = heroDef(h), q = def.q, extra = aspectExtra(h);
  if (h.kind === 'anvil') {
    vanguardLunge(s, h, mx, my);
    const facing = (o) => !extra.barrierCone || inCone(h, o, extra.barrierCone); // a Gatekeeper's slam goes the way it aims
    const blast = (o) => {
      o.stun = o.i === undefined ? q.stun : q.stun / 2;
      nudge(s, o, ...push(h, o, q.push));
    };
    for (const e of s.enemies) {
      if (e.dead || dist2(h.x, h.y, e.x, e.y) > q.r * q.r || !facing(e)) continue;
      hurtEnemy(s, e, q.dmg, h.team, h.i, 'ability');
      blast(e);
      e.frost = Math.max(e.frost ?? 0, 2);
      e.taunt = h.i;
      e.tauntTtl = q.taunt;
    }
    for (const o of s.heroes) {
      if (s.pvp === false || !o.alive || o.team === h.team || dist2(h.x, h.y, o.x, o.y) > q.r * q.r || !facing(o)) continue;
      hurtHero(s, o, q.dmg, h.team, h.i, 0, 'ability');
      if (o.alive) blast(o);
    }
    Object.assign(addFx(s, 'ring', h.x, h.y, q.r, h.team, h.i), { aim: extra.barrierCone && h.aim, cone: extra.barrierCone });
    if (extra.barrierTime) overshield(h, 60 * (trio(h, s).shieldHealMult ?? 1), extra.barrierTime);
  } else if (h.kind === 'dart') {
    addFx(s, 'dash', h.x, h.y, 22, h.team, h.i);
    dash(s, h, mx, my);
    h.tempo = 2.5;
  } else if (h.kind === 'patch') {
    for (const o of s.heroes) if (o.alive && o.team === h.team && dist2(h.x, h.y, o.x, o.y) <= q.r * q.r) {
      heal(s, h, o, q.heal, true);
      o.chill = o.stun = 0;
      if (o.root) o.root = undefined;
      o.haste = 2.5;
    }
    addFx(s, 'heal', h.x, h.y, q.r, h.team, h.i);
    if (extra.blossom) zone(s, 'blossom', h, h.x, h.y, extra.blossom.time, { r: BLOSSOM_R });
  } else if (h.kind === 'forge') {
    let fixed = 0;
    const mended = [];
    for (const st of s.structs) {
      if (st.team !== h.team || st.hp >= st.max || dist2(h.x, h.y, st.x, st.y) > q.r * q.r) continue;
      const a = Math.min(q.repair, st.max - st.hp);
      st.hp += a;
      st.temper = 5;
      fixed += a;
      mended.push(st);
    }
    // A Ringmaster's repair arcs on, once, to what stands beside each piece it mended.
    if (extra.reforgeArc) for (const st of [...mended]) for (const [dx, dy] of DIRS) {
      const o = structAt(s, st.cx + dx, st.cy + dy);
      if (!o || o.team !== h.team || o.hp >= o.max || mended.includes(o)) continue;
      const a = Math.min(q.repair * extra.reforgeArc, o.max - o.hp);
      o.hp += a;
      fixed += a;
      mended.push(o);
    }
    const shield = 25 * (trio(h, s).shieldHealMult ?? 1);
    for (const o of s.heroes) if (o.alive && o.team === h.team && dist2(h.x, h.y, o.x, o.y) <= q.r * q.r) {
      o.shield = Math.min(o.shieldMax, o.shield + shield);
    }
    charge(h, fixed * ULT_PER_HEAL);
    s.matchStats.teams[h.team].heal += fixed;
    h.stats.heal += fixed; // repairs count beside healing on the scoreboard
    addFx(s, 'fix', h.x, h.y, q.r, h.team, h.i);
  } else if (h.kind === 'prism') {
    zone(s, 'decoy', h, h.x, h.y, q.ttl, { hp: q.hp });
    lunge(s, h, mx, my, q.dist);
  } else if (h.kind === 'cinder' || h.kind === 'bramble') {
    // Inputs carry a bearing, so centre the cast on the nearest foe along it.
    const range = aimedRange(s, h, q.range);
    const x = h.x + Math.cos(h.aim) * range, y = h.y + Math.sin(h.aim) * range;
    if (pillar(s, x, y)) return false;
    if (h.kind === 'cinder') zone(s, 'flameWall', h, x, y, q.time, { aim: h.aim, w: q.width });
    else zone(s, 'mine', h, x, y, q.ttl);
  } else if (h.kind === 'loom') { // Breakwater Surge: a wave down its aim
    foesIn(s, h.team, h, q.range, (o) => {
      if (!inCone(h, o, q.arc)) return;
      hitUnit(s, o, q.dmg, h.team, h.i, 'ability');
      if (!ENEMIES[o.type]?.boss) nudge(s, o, ...push(h, o, q.push));
    });
    // It washes out what other teams and the night have laid on the ground in its path.
    if (s.zones) for (const z of s.zones) {
      if (z.team !== h.team && (z.team < 0 || s.pvp !== false) && WASHED.includes(z.kind) &&
          dist2(h.x, h.y, z.x, z.y) <= q.range ** 2 && inCone(h, z, q.arc)) z.ttl = 0;
    }
    const shield = q.shield * (trio(h, s).shieldHealMult ?? 1);
    for (const o of s.heroes) if (o.alive && o.team === h.team && dist2(h.x, h.y, o.x, o.y) <= def.undertow.r ** 2) {
      overshield(o, shield, q.shieldTime);
      o.slipstream = def.undertow.time;
    }
    zone(s, 'breakwater', h, h.x, h.y, 0.45, { aim: h.aim, r: q.range });
    Object.assign(addFx(s, 'breakwater', h.x, h.y, q.range, h.team, h.i), { aim: h.aim, cone: q.arc });
  } else if (h.kind === 'vesper') { // Seedling Pod
    const range = aimedRange(s, h, q.range);
    const x = h.x + Math.cos(h.aim) * range, y = h.y + Math.sin(h.aim) * range;
    if (pillar(s, x, y)) return false;
    const pods = s.zones?.filter((z) => z.kind === 'rootling' && z.owner === h.i) ?? [];
    if (pods.length >= q.max) burstRootling(s, pods[0]); // the oldest makes room
    zone(s, 'rootling', h, x, y, q.ttl, { hp: q.hp, max: q.hp, cd: 0 });
  } else if (h.kind === 'kestrel') { // Harpoon Tether: to the first thing down its aim that will hold a hook
    const { reach, hooked } = harpoonReach(s, h, q.range);
    if (!reach) return false;
    addFx(s, 'harpoon', h.x, h.y, reach, h.team, h.i).aim = h.aim;
    if (hooked) {
      hitUnit(s, hooked, q.dmg, h.team, h.i, 'ability');
      if (!hooked.dead && hooked.alive !== false) hooked.marked = q.mark.time;
    }
    // shortcut: the pull is one blink, so q.pullSpeed is not read; walk it over several ticks if the flight should be seen
    lunge(s, h, 0, 0, Math.max(0, reach - (hooked ? HERO_R + 16 : 0)));
    h.highGround = def.highGround.time;
  } else {
    const cx = cellOf(h.x), cy = cellOf(h.y);
    const spot = [[0, 0], ...DIRS].find(([dx, dy]) => {
      const x = (cx + dx) * CELL + CELL / 2, y = (cy + dy) * CELL + CELL / 2;
      return onLand(cx + dx, cy + dy) && !pillar(s, x, y) && !structAt(s, cx + dx, cy + dy) && !nearLivingEmber(s, x, y, 60, -1) && !nearCradle(s, x, y, MARCH.clear) && !hostileInCell(s, h.team, cx + dx, cy + dy);
    });
    if (!spot) return false;
    const st = addStruct(s, 'turret', h.team, cx + spot[0], cy + spot[1], q.ttl);
    st.hp = st.max = q.hp * relicBonus(h, 'fortifier', 1.2);
    if (extra.sentryAdjacency) st.linked = true; // a Bargewright's Sentry takes its place in Adjacency Synergies
  }
  return true;
}

const push = (from, o, d) => {
  const a = Math.atan2(o.y - from.y, o.x - from.x);
  return [Math.cos(a) * d, Math.sin(a) * d];
};

/** R. */
function ultimate(s, h) {
  const r = heroDef(h).r;
  h.ult = 0;
  if (hasDuo(h, 'time_warp')) {
    h.qCd = 0;
    h.warp = SYNERGIES.time_warp.effect.hasteTime;
  }
  addFx(s, 'ult', h.x, h.y, 70, h.team, h.i);
  if (h.kind === 'anvil') h.fortify = r.time;
  else if (h.kind === 'dart') h.overdrive = r.time;
  else if (h.kind === 'patch') {
    for (const o of s.heroes) {
      if (o.team !== h.team || o.out) continue;
      if (!o.alive) revive(s, o, false);
      heal(s, h, o, o.max, false); // no charge from its own healing, or it would refill itself
    }
  } else if (h.kind === 'forge') {
    const em = emberOf(s, h.team);
    s.teams[h.team].aegis = r.time;
    if (em.hp > 0) em.hp = Math.min(em.max, em.hp + (aspectExtra(h).aegisEmberHeal ?? 0));
  } else if (h.kind === 'loom') { // Maelstrom Well
    const range = aimedRange(s, h, r.range), x = h.x + Math.cos(h.aim) * range, y = h.y + Math.sin(h.aim) * range;
    zone(s, 'maelstrom', h, x, y, r.time, { r: r.r });
    addFx(s, 'maelstrom', x, y, r.r, h.team, h.i);
  } else if (h.kind === 'vesper') { // Canopy Bloom
    zone(s, 'canopy', h, h.x, h.y, r.time, { r: r.r, hits: [] });
    addFx(s, 'canopy', h.x, h.y, r.r, h.team, h.i);
  } else if (h.kind === 'kestrel') { // Provident Salvo: shells walked out along its aim, each a little later
    const mid = clamp(aimedRange(s, h, r.range), r.spacing, r.range - r.spacing);
    for (let k = 0; k < r.shells; k++) {
      const d = mid + (k - (r.shells - 1) / 2) * r.spacing, fuse = r.windup + k * r.interval;
      zone(s, 'salvo', h, h.x + Math.cos(h.aim) * d, h.y + Math.sin(h.aim) * d, fuse,
        { r: r.r, aim: h.aim, windup: fuse, scrap: k === r.shells - 1 ? r.crateScrap : undefined });
    }
  } else if (h.kind === 'cinder') zone(s, 'nova', h, h.x, h.y, 0.6, { radius: 0 });
  else if (h.kind === 'prism') zone(s, 'orbital', h, h.x, h.y, r.windup, { aim: h.aim, w: r.width, windup: r.windup });
  else if (h.kind === 'bramble') zone(s, 'dome', h, h.x, h.y, r.time, { r: r.r });
  else {
    for (const st of s.structs) if (st.team === h.team && st.type !== 'spikes') st.hp = st.max;
    s.teams[h.team].overclock = r.time;
  }
}

// ---------------------------------------------------------- timed area effects

function decay(unit, dt, keys) {
  for (const key of keys) if (unit[key] != null && (unit[key] -= dt) <= 0) unit[key] = undefined;
}

function zone(s, kind, h, x, y, ttl, extra) {
  // One layout for every area. A kind leaves what it does not use undefined, and JSON leaves that out.
  const z = { id: s.nextId++, kind, x, y, ttl, team: h.team, owner: h.i, r: undefined, aim: undefined, windup: undefined, hp: undefined, max: undefined,
    w: undefined, radius: undefined, dmg: undefined, hot: undefined, fromX: undefined, fromY: undefined, cd: undefined, scrap: undefined, hits: undefined };
  if (extra) for (const key in extra) z[key] = extra[key];
  keepIn(z, 1);
  (s.zones ??= []).push(z);
  return z;
}

const qCooldown = (s, h) => heroDef(h).q.cd * relicBonus(h, 'overcharge', 0.82) * (trio(h, s).qHasteMult ?? 1);
/** Echo Chime: an area a Q laid, its `hits` still empty, has reached its first target. */
function echo(s, h, z) {
  if (!z.hits) return;
  h.qCd = Math.max(0, h.qCd - qCooldown(s, h) * stat(h, 'echo_chime', 'echoRefund'));
  z.hits = undefined;
}

const BLOSSOM_R = 80;
/** What a Breakwater Surge washes off the ground. */
const WASHED = ['flameWall', 'mine', 'embers', 'obelisk', 'blossom', 'canopy', 'maelstrom'];
/** Is `o` within `arc` radians of the way `from` aims, at any distance? */
const inCone = (from, o, arc) =>
  (o.x - from.x) * Math.cos(from.aim) + (o.y - from.y) * Math.sin(from.aim) >= Math.hypot(o.x - from.x, o.y - from.y) * Math.cos(arc / 2);

/** A Rootling at its end, whichever way that came: it bursts into a mist that mends. */
function burstRootling(s, z) {
  const mist = heroDef(s.heroes[z.owner]).q.mist;
  addFx(s, 'rootling', z.x, z.y, mist.r, z.team, z.owner);
  Object.assign(z, { kind: 'blossom', ttl: mist.time, r: mist.r, hp: undefined, max: undefined, cd: undefined });
}

/** Damage to an area that has health: a Decoy and an Obelisk go when it is gone, a Rootling bursts. */
function hitZone(s, z, dmg) {
  if ((z.hp -= dmg) > 0) return;
  if (z.kind === 'rootling') burstRootling(s, z);
  else z.ttl = 0;
}

function foesIn(s, team, point, radius, apply, rewind) {
  const rr = radius * radius;
  for (const e of s.enemies) {
    if (!e.dead && dist2(e.x, e.y, point.x, point.y) <= rr) apply(e);
  }
  if (s.pvp !== false) for (const h of s.heroes) {
    if (!h.alive || h.team === team) continue;
    const at = seenAt(s, h, rewind);
    if (dist2(at.x, at.y, point.x, point.y) <= rr) apply(h, at);
  }
}

function hitUnit(s, o, dmg, team, owner, source) {
  if (o.i === undefined) hurtEnemy(s, o, dmg, team, owner, source);
  else hurtHero(s, o, dmg, team, owner, 0, source);
}

function ignite(o, h) {
  if (o.burn?.owner === h.i && o.burn.dps !== undefined) return; // its own Pyre Brand burns hotter, and goes first
  if (!o.dead && o.hp > 0) o.burn = { owner: h.i, ttl: heroDef(h).gun.burn.time, dps: undefined };
}

function tickBurn(s, o, dt) {
  const burn = o.burn, h = s.heroes[burn.owner];
  // A Pyre Brand's burn carries its own rate; Cinder's is its gun's.
  const mult = trio(h, s).abilityDmgMult ?? 1;
  const ult = h.ult;
  hitUnit(s, o, Math.min(dt, burn.ttl) * (burn.dps ?? heroDef(h).gun.burn.dps) * mult, h.team, h.i, burn.dps ? 'relic' : 'gun');
  if (burn.dps !== undefined) h.ult = ult;
  if ((burn.ttl -= dt) <= 0) o.burn = undefined;
  return o.dead || o.alive === false;
}

function shatter(s, e, h) {
  const { shatterDmg, shatterRadius } = SYNERGIES.shatter_storm.effect;
  addFx(s, 'shatter', e.x, e.y, shatterRadius, h.team);
  foesIn(s, h.team, e, shatterRadius, o => hitUnit(s, o, shatterDmg, h.team, h.i, 'relic'));
}

function inLane(origin, o, range, width, back = 0) {
  const x = o.x - origin.x, y = o.y - origin.y, c = Math.cos(origin.aim), t = Math.sin(origin.aim);
  const along = x * c + y * t;
  return along >= -back && along <= range && Math.abs(y * c - x * t) <= width / 2;
}

/** How far along its aim a hero's cast lands: on the nearest foe that way, or at full range. An input carries a bearing, not a point. */
function aimedRange(s, h, range) {
  const target = aimedTarget(s, h, range);
  return target ? Math.hypot(target.x - h.x, target.y - h.y) : range;
}

/** Where Kestrel's Harpoon Tether ends along h.aim: the first foe, or a blocking pillar or friendly wall in front of it. */
export function harpoonReach(s, h, range = heroDef(h).q.range) {
  const foe = aimedTarget(s, h, range), c = Math.cos(h.aim), t = Math.sin(h.aim);
  let reach = foe ? Math.hypot(foe.x - h.x, foe.y - h.y) : 0, hooked = foe;
  for (let d = CELL; d <= (foe ? reach : range); d += CELL / 2) {
    const x = h.x + c * d, y = h.y + t * d, st = structAt(s, cellOf(x), cellOf(y));
    if (!pillar(s, x, y) && !(blocks(st) && st.team === h.team)) continue;
    reach = d;
    hooked = null;
    break;
  }
  return { reach, hooked };
}

function aimedTarget(s, h, range) {
  let target, best = Infinity;
  foesIn(s, h.team, h, range, o => {
    const d = dist2(h.x, h.y, o.x, o.y);
    if ((d < best || d === best && nearerMid(o, target)) && inLane(h, o, range, 90)) {
      target = o;
      best = d;
    }
  });
  return target;
}

function updateZones(s, dt) {
  if (!s.zones) return;
  for (const z of s.zones) {
    if (z.ttl <= 0) continue; // ended from outside this tick: washed away, or shot down
    const h = s.heroes[z.owner], def = h && heroDef(h);
    const slice = Math.min(dt, z.ttl);
    z.ttl -= dt;
    if (z.kind === 'flameWall') {
      const q = def.q;
      foesIn(s, z.team, z, q.width, o => {
        if (!inLane(z, o, q.depth / 2, q.width, q.depth / 2)) return;
        hitUnit(s, o, q.dps * slice, z.team, z.owner, 'ability');
        ignite(o, h);
        echo(s, h, z);
      });
    } else if (z.kind === 'nova') {
      const r = def.r, previous = z.radius, ult = h?.ult;
      z.radius = r.r * (1 - Math.max(0, z.ttl) / 0.6);
      foesIn(s, z.team, z, z.radius, o => {
        if (!o.burn || dist2(z.x, z.y, o.x, o.y) < previous ** 2) return;
        o.burn = undefined;
        hitUnit(s, o, r.dmg, z.team, z.owner, 'ability');
        addFx(s, 'nova', o.x, o.y, r.splashR, z.team);
        foesIn(s, z.team, o, r.splashR, other => {
          if (other !== o) hitUnit(s, other, r.splashDmg, z.team, z.owner, 'ability');
        });
      });
      if (h) h.ult = ult; // an ultimate's own hits do not charge the next one, or one Supernova on a pack would pay for the next
    } else if (z.kind === 'orbital' && z.ttl <= 0) {
      const r = def.r, ult = h?.ult;
      foesIn(s, z.team, z, r.range + r.width, o => {
        if (inLane(z, o, r.range, r.width)) hitUnit(s, o, r.dmg, z.team, z.owner, 'ability');
      });
      if (h) h.ult = ult; // as with Supernova
      addFx(s, 'orbital', z.x, z.y, r.range, z.team).aim = z.aim;
    } else if (z.kind === 'mine') {
      const q = def.q;
      if (!nearestHostile(s, z.team, z.x, z.y, q.triggerR)) continue;
      z.ttl = 0;
      echo(s, h, z);
      addFx(s, 'snare', z.x, z.y, q.r, z.team);
      foesIn(s, z.team, z, q.r, o => {
        o.root = Math.max(o.root ?? 0, q.root);
        o.snared = Math.max(o.snared ?? 0, q.shredTime);
      });
    } else if (z.kind === 'mortar' && z.ttl <= 0) {
      const { splashR, burn } = STRUCTS.mortar;
      addFx(s, 'mortar', z.x, z.y, splashR, z.team);
      foesIn(s, z.team, z, splashR, o => hitUnit(s, o, z.dmg, z.team, -1, 'struct'));
      if (z.hot) {
        z.kind = 'embers';
        z.ttl = burn.time;
      }
    } else if (z.kind === 'embers') {
      const { r, dps } = STRUCTS.mortar.burn;
      foesIn(s, z.team, z, r, o => hitUnit(s, o, dps * slice, z.team, -1, 'struct'));
    } else if (z.kind === 'solar' && z.ttl <= 0) {
      const { r, dmg } = ECLIPSES.solar_flare;
      for (const o of s.heroes) if (dist2(o.x, o.y, z.x, z.y) <= r ** 2) hurtHero(s, o, dmg, -1, -1);
      addFx(s, 'eruption', z.x, z.y, r, -1);
    } else if (z.kind === 'maelstrom') {
      const r = def.r, ult = h.ult;
      foesIn(s, z.team, z, z.r, o => {
        hitUnit(s, o, r.dps * slice, z.team, z.owner, 'ability');
        const d = Math.hypot(z.x - o.x, z.y - o.y), pull = Math.min(d, r.pull * slice);
        if (d > 1 && !ENEMIES[o.type]?.boss) nudge(s, o, (z.x - o.x) / d * pull, (z.y - o.y) / d * pull);
      });
      h.ult = ult; // as with Supernova
    } else if (z.kind === 'rootling') {
      const q = def.q;
      if (z.ttl <= 0) {
        burstRootling(s, z);
        continue;
      }
      if (h.alive && def.symbiosis && dist2(h.x, h.y, z.x, z.y) <= def.symbiosis.r ** 2) z.hp = Math.min(z.max, z.hp + def.symbiosis.hps * slice);
      const foe = nearestHostile(s, z.team, z.x, z.y, q.range);
      if (!foe) continue;
      const d = Math.hypot(foe.x - z.x, foe.y - z.y), reach = (foe.i === undefined ? enemyRadius(foe) : HERO_R) + 12;
      if (d > reach) {
        const hop = Math.min(d - reach, q.speed * slice), x = z.x + (foe.x - z.x) / d * hop, y = z.y + (foe.y - z.y) / d * hop;
        if (!pillar(s, x, y)) {
          z.x = x;
          z.y = y;
        }
      } else if ((z.cd -= slice) <= 0) {
        z.cd = 1 / q.rate;
        hitUnit(s, foe, q.dmg, z.team, z.owner, 'ability');
        echo(s, h, z);
      }
    } else if (z.kind === 'blossom') { // a Rootling's mist, or a Botanist's bloom
      const hps = h.kind === 'vesper' ? def.q.mist.heal / def.q.mist.time : aspectExtra(h).blossom.hps;
      for (const o of s.heroes) if (o.alive && o.team === z.team && o.hp < o.max && dist2(o.x, o.y, z.x, z.y) <= z.r ** 2) {
        heal(s, h, o, hps * slice, true);
        echo(s, h, z);
      }
    } else if (z.kind === 'canopy') {
      const r = def.r, inside = [];
      for (const o of s.heroes) if (o.alive && o.team === z.team && o.hp < o.max && dist2(o.x, o.y, z.x, z.y) <= z.r ** 2) heal(s, h, o, r.hps * slice, false);
      foesIn(s, z.team, z, z.r, o => { // roots a foe as it comes in, and again if it leaves and comes back
        const key = hitKey(o);
        inside.push(key);
        if (!z.hits.includes(key)) o.root = Math.max(o.root ?? 0, r.root);
      });
      z.hits = inside;
    } else if (z.kind === 'salvo' && z.ttl <= 0) {
      const r = def.r, ult = h.ult;
      foesIn(s, z.team, z, z.r, o => hitUnit(s, o, r.dmg, z.team, z.owner, 'ability'));
      h.ult = ult; // as with Supernova
      addFx(s, 'salvo', z.x, z.y, z.r, z.team, z.owner);
      if (z.scrap) layDrop(s, z.x, z.y, z.scrap);
    } else if (z.kind === 'obelisk') {
      for (const e of s.enemies) if (!e.dead && dist2(e.x, e.y, z.x, z.y) <= z.r ** 2) e.haste = 0.25; // a short timer renewed each tick, as a Frost Pylon's slow is
    } else if (z.kind === 'shroud_meteor' && z.ttl <= 0) shroudImpact(s, z);
    else if (z.kind === 'living_grove') {
      const mend = SHRINES.root_shrine.healPerSec * slice;
      for (const o of s.heroes) if (o.alive && o.team === z.team && dist2(o.x, o.y, z.x, z.y) <= z.r ** 2) o.hp = Math.min(o.max, o.hp + mend);
    }
  }
  compact(s.zones, hasTtl);
  if (!s.zones.length) s.zones = undefined;
}

function rollRelics(s, h, previous = []) {
  const allowed = s.campaign?.canonLock ? RELIC_IDS.filter((id) => !(id in EXTRA_RELICS) && !(id in THAW_RELICS && classicKit(s))) : RELIC_IDS;
  const unowned = allowed.filter((id) => !hasRelic(h, id));
  const fresh = unowned.filter((id) => !previous.includes(id));
  const pool = fresh.length >= 3 ? fresh : unowned;
  if (s.daily) { // the same offers for everybody who plays the day: by the seat and how many Relics it has, whatever else the match has drawn
    const order = (id) => loreHash(s.mapSeed, (h.i * 16 + h.relics.length) * RELIC_IDS.length + RELIC_IDS.indexOf(id));
    return pool.sort((a, b) => order(a) - order(b)).slice(0, 3);
  }
  const choices = [];
  while (choices.length < 3 && pool.length) choices.push(pool.splice(Math.floor(rand(s) * pool.length), 1)[0]);
  return choices;
}

// Keep the source of each missed offer in order. Only the count is needed on the wire.
function dealDraft(s, h, cap = 6) {
  if (h.draft) {
    if ((h.pendingDrafts ?? 0) < 4) {
      h.pendingCaps ??= [];
      h.pendingDrafts = h.pendingCaps.push(cap);
    }
    return;
  }
  if (h.relics.length < Math.min(8, cap + (s.expedition?.vows.length ?? 0))) h.draft = { choices: rollRelics(s, h), rerolls: 1 }; // each Shroud Vow is one more slot
  else {
    const choices = Object.keys(MASTERY_CHOICES).filter((id) => id !== 'empower' || h.relics.some((r) => !isEmpowered(h, r)));
    h.draft = { choices, rerolls: 0, mastery: true };
  }
}

function grantRelic(h, id, empower) {
  const bonus = empower ? 9 : 35;
  (empower ? h.empowered : h.relics).push(id);
  if (id === 'thorns') {
    h.max += bonus;
    if (h.alive) h.hp += bonus;
  } else if (id === 'capacitor') {
    h.shieldMax += bonus;
    h.shield += bonus;
  }
}

function empowerRelic(s, h) {
  const pool = h.relics.filter((id) => !isEmpowered(h, id));
  if (!pool.length) return false;
  grantRelic(h, pool[Math.floor(rand(s) * pool.length)], true);
  // A Cursed Forge can empower the last eligible Relic while Mastery is open.
  if (pool.length === 1 && h.draft?.mastery) h.draft.choices = h.draft.choices.filter((id) => id !== 'empower');
  return true;
}

function pickRelic(s, h, index) {
  const id = h.draft.choices[index], T = s.teams[h.team];
  if (!h.draft.mastery) {
    if (!id || hasRelic(h, id) || h.relics.length >= 8) return;
    grantRelic(h, id, false);
    addFx(s, 'relic', h.x, h.y, 44, h.team, h.i);
  } else if (id === 'empower') {
    if (!empowerRelic(s, h)) return;
    addFx(s, 'relic', h.x, h.y, 44, h.team, h.i);
  } else if (id === 'scrap') {
    T.scrap += 45;
    h.stats.scrap += 45;
    h.ult = Math.min(100, h.ult + 30);
    addFx(s, 'scrap', h.x, h.y, 38, h.team, h.i);
  } else if (id === 'mend_ember') {
    const em = emberOf(s, h.team);
    em.hp = Math.min(em.max, em.hp + 150);
    h.ult = Math.min(100, h.ult + 25);
    addFx(s, 'heal', h.x, h.y, 44, h.team, h.i);
  }
  h.draft = null;
  if (h.pendingDrafts > 0) {
    const cap = h.pendingCaps?.shift();
    if (!--h.pendingDrafts) {
      h.pendingDrafts = undefined;
      h.pendingCaps = undefined;
    }
    dealDraft(s, h, cap);
  }
}

function updateHero(s, h, raw, dt) {
  if (h.out) return;
  const inp = raw && typeof raw === 'object' ? raw : IDLE;
  if (h.draft) {
    if (inp.reroll === true && h.draft.rerolls > 0) {
      h.draft.choices = rollRelics(s, h, h.draft.choices);
      h.draft.rerolls--;
    } else if (Number.isInteger(inp.pick) && inp.pick >= 0 && inp.pick < h.draft.choices.length) pickRelic(s, h, inp.pick);
  }
  h.streakTtl = Math.max(0, h.streakTtl - dt);
  if (!h.streakTtl) h.streak = 0;
  h.chill = Math.max(0, h.chill - dt);
  if (PINGS.includes(inp.ping)) {
    const ping = { kind: inp.ping, ttl: PING_TTL, by: h.i };
    const pos = inp.pingPos;
    if (Number.isFinite(pos?.x) && Number.isFinite(pos.y) && inArena(pos.x, pos.y)) {
      ping.pingPos = { x: pos.x, y: pos.y };
      Object.assign(ping, ping.pingPos); // map coordinates for the shared ping renderer
    }
    s.teams[h.team].ping = ping;
  }
  if (!h.alive) {
    h.respawn -= dt * (1 + holdEffect(s, h.team, 'rescue')); // a faster clock, not a shorter wait: missions tell a fresh fall by RESPAWN
    if (h.respawn <= 0) revive(s, h, true);
    return;
  }
  if (h.burn && tickBurn(s, h, dt)) return;
  if (h.root || h.snared || h.weave || h.adrenaline || h.warp || h.jumpCd || h.soaked || h.marked || h.tethered || h.slipstream || h.highGround)
    decay(h, dt, ['root', 'snared', 'weave', 'adrenaline', 'warp', 'jumpCd', 'soaked', 'marked', 'tethered', 'slipstream', 'highGround']);
  if (!h.soaked && h.soakSlow !== undefined) h.soakSlow = undefined;
  if (h.pollenTtl !== undefined && (h.pollenTtl -= dt) <= 0) h.pollen = h.pollenTtl = undefined;
  if (h.phoenixTtl !== undefined && (h.phoenixTtl -= dt) <= 0) h.phoenix = h.phoenixTtl = undefined; // a lent barrier runs out, and shieldMax below drops with it
  if (h.hp < h.max && hasRelic(h, 'graft_sap')) {
    const r = stat(h, 'graft_sap', 'nearStructRadius');
    if (s.structs.some((st) => st.team === h.team && dist2(h.x, h.y, st.x, st.y) <= r * r)) heal(s, h, h, stat(h, 'graft_sap', 'nearStructRegen') * dt, false);
  }
  if (h.hp < h.max && hasRelic(h, 'ember_heart')) {
    const em = emberOf(s, h.team);
    if (dist2(h.x, h.y, em.x, em.y) <= stat(h, 'ember_heart', 'emberRadius') ** 2)
      heal(s, h, h, stat(h, 'ember_heart', 'emberRegen') * dt, false);
  }
  const def = heroDef(h);
  // Vesper's Symbiosis and the Living Bastion duo mend the team's structures near their hero.
  const tend = def.symbiosis, graft = hasDuo(h, 'living_bastion') ? SYNERGIES.living_bastion.effect : null;
  if (tend || graft) for (const st of s.structs) {
    if (st.team !== h.team || st.hp >= st.max) continue;
    const d = dist2(h.x, h.y, st.x, st.y);
    const rate = (tend && d <= tend.r ** 2 ? tend.hps : 0) + (graft && d <= graft.structRegenRadius ** 2 ? graft.structRegen : 0);
    if (rate) mend(s, h, st, rate * dt);
  }
  h.fireCd = Math.max(-dt, h.fireCd - dt); // may sit one tick below zero so the average fire rate is exact
  h.qCd = Math.max(0, h.qCd - dt);
  h.fortify = Math.max(0, h.fortify - dt);
  h.overdrive = Math.max(0, h.overdrive - dt);
  if (h.tempo > 0 && (h.tempo -= dt) <= 0) h.tempo = undefined;
  if (h.haste > 0 && (h.haste -= dt) <= 0) h.haste = undefined;
  h.rush = Math.max(0, h.rush - dt);
  h.fury = Math.max(0, h.fury - dt);
  h.sprint = Math.max(0, h.sprint - dt);
  h.sprintCd = Math.max(0, h.sprintCd - dt);
  h.shieldCd = Math.max(0, h.shieldCd - dt);
  if (s.teams[h.team].unity > 0) {
    h.hp = Math.min(h.max, h.hp + UNITY_BUFF.regen * dt);
    h.chill = 0;
  }
  const baseMax = baseShield(s, h);
  const source = fieldOf(s, h), field = fieldStrength(source);
  if (field > 0) {
    if (field >= h.fieldShield || (h.fieldTtl = Math.max(0, h.fieldTtl - dt)) <= 0) {
      h.fieldShield = field;
      h.fieldTtl = STRUCTS.shield.linger + (field >= STRUCTS.shield.absorb * TIER3 ? 2 : 0) + doctrineEffect(s, h.team, 'shieldLinger');
    }
  } else if (h.fieldTtl > 0) {
    h.fieldTtl = Math.max(0, h.fieldTtl - dt);
    if (h.fieldTtl <= 0 || h.shield <= baseMax) {
      h.fieldTtl = 0;
      h.fieldShield = 0;
    }
  } else {
    h.fieldShield = 0;
  }
  const retained = h.fieldTtl > 0 ? h.fieldShield : 0;
  h.shieldMax = baseMax + Math.max(field, retained) + (h.phoenix ?? 0) + (h.weave ? weaveShield(h, s) : 0);
  const refillCap = baseMax + field;
  if (h.shieldCd === 0 && h.shield < refillCap) {
    const rate = shieldOf(h).rate * (source ? structRate(s, source) : 1);
    h.shield = Math.min(refillCap, h.shield + rate * dt);
  }
  h.shield = Math.min(h.shieldMax, h.shield);
  if (h.stun > 0) {
    h.stun = Math.max(0, h.stun - dt);
    h.scav = 0;
    return;
  }

  if (inp.sprint === true && h.sprintCd <= 0 && !(h.tethered > 0)) {
    h.sprint = SPRINT.dur;
    h.sprintCd = SPRINT.cd;
    addFx(s, 'sprint', h.x, h.y, 26, h.team, h.i);
  }
  if (Number.isFinite(inp.aim)) h.aim = inp.aim;
  let mx = num(inp.mx), my = num(inp.my);
  const len = Math.hypot(mx, my);
  if (len > 1) {
    mx /= len;
    my /= len;
  }
  // Barge Anchor: how long its holder has stood still. Capped, so it does not go on changing on the wire.
  if (hasRelic(h, 'barge_anchor') && !(mx || my)) h.stationTime = Math.min(9, (h.stationTime ?? 0) + dt);
  else if (h.stationTime !== undefined) h.stationTime = undefined;
  const speed = heroSpeed(h, s, mx, my);
  if (!(h.root > 0)) moveHero(s, h, mx * speed * dt, my * speed * dt, dt);
  if ((s.tideLevel === 1 || s.eclipse === 'tide_surge') && wade(s, h) < 1) soak(h, 0.5);

  const under = structAt(s, cellOf(h.x), cellOf(h.y));
  if (under?.type === 'jumppad' && under.team === h.team && under.wait <= 0 && !h.jumpCd && !h.root &&
      dist2(h.x, h.y, under.x, under.y) <= STRUCTS.jumppad.triggerR ** 2) {
    addFx(s, 'jump', h.x, h.y, 32, h.team);
    lunge(s, h, 0, 0, STRUCTS.jumppad.launchDist * (hasDuo(h, 'skyline_raider') ? 1 + SYNERGIES.skyline_raider.effect.launchBonus : 1));
    h.jumpCd = STRUCTS.jumppad.cd;
    if (def.highGround) h.highGround = def.highGround.time;
  }
  if (s.pvp !== false && under && under.type === 'spikes' && under.team !== h.team) {
    const d = Math.min(STRUCTS.spikes.dps * tier(under) * structRate(s, under) * dt, under.hp / STRUCTS.spikes.wearMult);
    hurtHero(s, h, d, under.team, -1);
    hurtStruct(s, under, d * STRUCTS.spikes.wearMult, -1, -1, 'wear');
    if (!h.alive) return;
  }

  if (inp.fire && h.fireCd <= 0) {
    const g = def.gun;
    h.fireCd += 1 / (g.rate * heroFireMult(h, s));
    h.shotsFired++;
    const speed = g.speed * relicBonus(h, 'rapidbolt', 1.12);
    const dmg = g.dmg * (h.tempo > 0 ? 1.25 : 1) * (s.teams[h.team].coreBuff > 0 ? CORE_BUFF.dmg : 1) * (h.fury > 0 ? POWERUPS.fury.mult : 1) * relicBonus(h, 'hollowpoint', 1.16) * (h.highGround > 0 ? def.highGround.dmg : 1);
    const arcVolley = h.shotsFired % 4 === 0 && hasRelic(h, 'arc_coil');
    const rail = g.pierce ?? aspectExtra(h).pierce; // a Harpoonist's bolt goes through one
    let centre = null, closest = Infinity;
    // Only a player on a slow line sends an aimTick. A campaign mission keeps to the present, as it always has.
    const rewind = Number.isInteger(inp.aimTick) && inp.aimTick > 0 && s.trail && !s.campaign ? Math.min(inp.aimTick, REWIND_TICKS, s.trail.length) : undefined;
    if (g.cone) fireCone(s, h, g, dmg, arcVolley, rewind);
    else for (let p = 0; p < g.pellets; p++) {
      const offset = (rand(s) - 0.5) * g.spread;
      const sh = shoot(s, h.x, h.y, h.aim + offset, speed, g.range, dmg, h.team, h.i);
      sh.rewind = rewind;
      if (rail) sh.rail = rail;
      if (g.bounces) sh.bounces = g.bounces;
      if (hasRelic(h, 'ricochet')) sh.ricochet = true;
      if (hasRelic(h, 'pierce')) sh.pierce = relicFlat(h, 'pierce', hasDuo(h, 'gatling') ? 0.8 : 0.65);
      if (arcVolley && Math.abs(offset) < closest) {
        centre = sh;
        closest = Math.abs(offset);
      }
    }
    if (centre) centre.arc = true; // one arc per volley, even with the scattergun
  }
  const before = h.stats.dmg + h.stats.heal, firstId = s.nextId;
  if (inp.q && canCast(s, h, 'q') && ability(s, h, mx, my)) {
    h.qCd = qCooldown(s, h);
    const laid = s.zones?.at(-1);
    for (const z of s.zones ?? []) if (z.owner === h.i && z.kind !== 'canopy') z.hits = undefined; // an older Q's area has no claim on this cooldown (a Canopy's hits are its own)
    if (h.stats.dmg + h.stats.heal > before) h.qCd *= 1 - stat(h, 'echo_chime', 'echoRefund');
    else if (hasRelic(h, 'echo_chime') && laid?.id >= firstId) laid.hits = []; // a flame wall, a mine or a Rootling: see echo()
    if (hasRelic(h, 'aegis_weave')) {
      const extra = weaveShield(h, s);
      if (!h.weave) h.shieldMax += extra;
      h.shield = Math.min(h.shieldMax, h.shield + extra);
      h.weave = stat(h, 'aegis_weave', 'qShieldTime');
    }
  }
  if (inp.r && canCast(s, h, 'r')) ultimate(s, h);

  const wreck = inp.use ? nearest(s.wrecks, h.x, h.y, scavRange(h), (w) => !w.dead) : null;
  if (!wreck) h.scav = h.scavId = 0;
  else {
    if (h.scavId !== wreck.id) h.scav = 0;
    h.scavId = wreck.id;
    h.scav += dt * (h.kind === 'dart' ? 2 : 1) * relicBonus(h, 'salvager', 1.4);
  }

  if (inp.build && typeof inp.build === 'object') tryBuild(s, h, inp.build);
  if (inp.remove && typeof inp.remove === 'object') tryRemove(s, h, inp.remove);
}

/** Pays for the wrecks scavenged this tick, once every hero has moved. Of several who finish one together the nearest has it, not the first slot. */
function payScavengers(s) {
  for (const { scav, scavId } of s.heroes) {
    if (scav < SCAV_TIME) continue;
    const wreck = s.wrecks.find((w) => w.id === scavId), done = (o) => o.scavId === scavId && o.scav >= SCAV_TIME;
    const h = nearest(s.heroes, wreck.x, wreck.y, Infinity, done);
    for (const o of s.heroes) if (done(o)) o.scav = o.scavId = 0;
    wreck.dead = true;
    const scrap = Math.round(wreck.scrap * (wreck.drop && hasDuo(h, 'greed_engine') ? 1 + SYNERGIES.greed_engine.effect.dropBonus : 1) * relicBonus(h, 'salvager', 1.25) * scrapMult(s, s.teams[h.team]));
    s.teams[h.team].scrap += scrap;
    h.stats.scrap += scrap;
    if (hasRelic(h, 'slag_capacitor')) {
      overshield(h, stat(h, 'slag_capacitor', 'scavShield') * (trio(h, s).shieldHealMult ?? 1));
      h.ult = Math.min(100, h.ult + stat(h, 'slag_capacitor', 'scavUlt'));
    }
    addFx(s, 'scrap', wreck.x, wreck.y, 30, h.team);
    const chance = wreck.drop ? LORE_FRAGMENT_DEF.dropChance : LORE_FRAGMENT_DEF.wreckChance;
    if (loreHash(s.mapSeed, wreck.id * 17 + s.wave * 131) < chance) {
      const [dx, dy] = push(wreck, ARENA, 28);
      spawnLore(s, wreck.x + dx, wreck.y + dy, wreck.drop ? 'drop' : 'wreck');
    }
  }
}

// ---------------------------------------------------------------- structures

function structRate(s, st) {
  const T = s.teams[st.team];
  const tinker = st.type && st.type !== 'spikes' && s.heroes.some(cog =>
    cog.kind === 'cog' && cog.team === st.team && cog.alive && dist2(cog.x, cog.y, st.x, st.y) <= 180 ** 2);
  return (T.overclock > 0 ? HEROES.cog.r.mult : 1) * (T.unity > 0 ? UNITY_BUFF.structRate : 1) * (tinker ? 1.15 : 1) * bargeBoost(s, st);
}

/** A Bargewright's Overclock drives the Mortars and Relays near that Cog harder still. */
export function bargeBoost(s, st) {
  if (!(s.teams[st.team].overclock > 0)) return 1;
  const cog = s.heroes.find((c) => c.kind === 'cog' && c.team === st.team && c.alive && aspectExtra(c).overclockTypes?.includes(st.type) &&
    dist2(c.x, c.y, st.x, st.y) <= 180 ** 2);
  return cog ? aspectExtra(cog).overclockMult : 1;
}

/** A tier-three Lamp warms its own team's heroes. */
function lampWarmth(s, st, dt) {
  const L = STRUCTS.lamp;
  if (st.tier !== 3) return;
  for (const h of s.heroes) {
    if (h.alive && h.team === st.team && h.hp < h.max && dist2(h.x, h.y, st.x, st.y) <= L.warmthRadius ** 2) h.hp = Math.min(h.max, h.hp + L.tier3WarmthHps * dt);
  }
}

/** A Press mends the eight pieces round it, and at tier three throws a spark to the worst hurt piece in reach. Its Scrap bonus is paid in pressed(). */
function pressWork(s, st, dt) {
  const P = STRUCTS.press, looped = structureAdjacencies(s).byId[st.id]?.counts.foundry_loop > 0;
  const repair = P.repairHps * (looped ? ADJACENCY_SYNERGIES.foundry_loop.effect.pressRepairMult : 1) * dt;
  for (const [dx, dy] of DIRS) {
    const o = structAt(s, st.cx + dx, st.cy + dy);
    if (o && o.team === st.team && o.hp < o.max) o.hp = Math.min(o.max, o.hp + repair);
  }
  if (st.tier !== 3 || (st.cd -= dt) > 0) return;
  st.cd = P.sparkEvery;
  let worst = null;
  for (const o of s.structs) {
    if (o.team !== st.team || o.hp >= o.max || dist2(o.x, o.y, st.x, st.y) > P.radius ** 2) continue;
    const gap = worst ? o.hp / o.max - worst.hp / worst.max : -1;
    if (gap < 0 || gap === 0 && nearerMid(o, worst)) worst = o;
  }
  if (!worst) return;
  worst.hp = Math.min(worst.max, worst.hp + P.sparkHeal);
  addFx(s, 'repair_spark', worst.x, worst.y, 30, st.team);
}

/** An Arc Beacon's bolt jumps down the nearest foes it can see, hitting hardest what is shielded or soaked. */
function fireBeacon(s, st, dt) {
  const B = STRUCTS.arc_beacon, effect = structureAdjacencies(s).byId[st.id]?.effects;
  if ((st.cd -= dt * structRate(s, st)) > 0) return;
  const sight = B.range * eclipsed(s, 'turretRange'), targets = [];
  foesIn(s, st.team, st, sight, (o) => {
    if (visible(s, st, o, sight)) targets.push(o);
  });
  if (!targets.length) {
    st.cd = 0.1; // look again shortly rather than every tick
    return;
  }
  const far = (o) => dist2(st.x, st.y, o.x, o.y);
  targets.sort((a, b) => far(a) - far(b) || (nearerMid(a, b) ? -1 : nearerMid(b, a) ? 1 : 0));
  st.cd = 1 / B.rate;
  st.aim = Math.atan2(targets[0].y - st.y, targets[0].x - st.x);
  // At tier three every fourth volley stuns: `accrued` counts the volleys.
  const stun = st.tier === 3 && (st.accrued = ((st.accrued ?? 0) + 1) % B.stunEvery) === 0;
  let x = st.x, y = st.y;
  for (const o of targets.slice(0, B.chains + (effect?.extraChain ?? 0))) {
    addFx(s, 'arc_chain', x, y, Math.hypot(o.x - x, o.y - y), st.team).aim = Math.atan2(o.y - y, o.x - x);
    x = o.x;
    y = o.y;
    let dmg = B.dmg * tier(st);
    if (o.shield > 0 || o.soaked > 0) dmg *= Math.max(o.shield > 0 ? B.shieldMult : 1, o.soaked > 0 ? B.soakMult : 1);
    if (effect?.brittleArcDmg && (o.brittle > 0 || o.deepBrittle > 0)) dmg *= effect.brittleArcDmg;
    if (stun && !ENEMIES[o.type]?.boss) o.stun = Math.max(o.stun ?? 0, B.stunTime);
    hitUnit(s, o, dmg, st.team, -1, 'struct');
    if (st.dead) return; // a Volatile chain can take the Beacon with it
  }
}
const STRUCT_WORK = { lamp: lampWarmth, press: pressWork, arc_beacon: fireBeacon };

function mortarTarget(s, st, range) {
  let target = null, best = Infinity;
  foesIn(s, st.team, st, range, o => {
    const d = dist2(st.x, st.y, o.x, o.y);
    if (d >= STRUCTS.mortar.minRange ** 2 && (d < best || d === best && nearerMid(o, target)) && visible(s, st, o, range)) {
      best = d;
      target = o;
    }
  });
  return target;
}

const ROOT_REACH = 320; // how far from the Ember the Graft mends a structure
function updateStructs(s, dt) {
  for (const T of s.teams) {
    T.overclock = Math.max(0, T.overclock - dt);
    T.aegis = Math.max(0, T.aegis - dt);
    T.goldrush = Math.max(0, T.goldrush - dt);
    if (T.unity > 0 && (T.unity = Math.max(0, T.unity - dt)) === 0) {
      for (const h of s.heroes) if (h.alive && s.teams[h.team] === T) {
        h.shieldMax -= UNITY_BUFF.shield;
        h.shield = Math.min(h.shield, h.shieldMax);
      }
    }
    if (T.ping && (T.ping.ttl -= dt) <= 0) T.ping = undefined; // gone, not null: a team nobody has called to carries no ping in the snapshot
  }
  const root = s.campaign?.doctrine ? doctrineEffect(s, s.campaign.team, 'rootMend') : 0, hearth = root && s.teams[s.campaign.team].ember;
  for (let k = 0; k < s.structs.length; ) {
    const st = s.structs[k];
    if (st.dead) {
      k++;
      continue;
    }
    if (st.ttl > 0 && (st.ttl -= dt) <= 0) {
      removeStruct(s, st);
      continue;
    }
    k++;
    if (st.temper > 0 && (st.temper -= dt) <= 0) st.temper = undefined;
    if (s.teams[st.team].unity > 0) st.hp = Math.min(st.max, st.hp + UNITY_BUFF.structRepair * dt);
    if (root && st.team === s.campaign.team && dist2(st.x, st.y, hearth.x, hearth.y) <= ROOT_REACH ** 2) st.hp = Math.min(st.max, st.hp + root * dt);
    if (st.wait > 0) {
      st.wait = Math.max(0, st.wait - dt);
      if (st.wait > 0) continue;
      s.sv++; // adjacency links become active as construction ends
    }
    if (st.type === 'relay' && s.phase === 'day') {
      const effect = structureAdjacencies(s).byId[st.id]?.effects;
      st.accrued = (st.accrued ?? 0) + dt * STRUCTS.relay.scrapPerSec * (effect?.output ?? 1) * (effect?.foundryScrap ?? 1) * bargeBoost(s, st) * tier(st);
      const amount = Math.floor(st.accrued + 1e-9);
      s.teams[st.team].scrap += amount;
      st.accrued -= amount;
    }
    if (st.type !== 'turret' && st.type !== 'mortar') {
      STRUCT_WORK[st.type]?.(s, st, dt);
      continue;
    }
    const mortar = st.type === 'mortar', def = STRUCTS[st.type];
    const effect = structureAdjacencies(s).byId[st.id]?.effects;
    const boosted = s.heroes.some((h) => h.alive && h.team === st.team && dist2(h.x, h.y, st.x, st.y) <= 220 ** 2 && hasDuo(h, 'architect'));
    st.cd -= dt * structRate(s, st) * (boosted ? 1.15 : 1) * (effect?.output ?? 1) * (effect?.bastionRate ?? 1);
    if (st.cd > 0) continue;
    const range = (def.range + (!mortar && st.tier === 3 ? 40 : 0)) * (effect?.range ?? 1);
    const sight = range * eclipsed(s, 'turretRange');
    const target = mortar ? mortarTarget(s, st, sight) : nearestHostile(s, st.team, st.x, st.y, sight);
    if (!target) {
      st.cd = 0.1; // look again shortly rather than every tick
      continue;
    }
    st.aim = Math.atan2(target.y - st.y, target.x - st.x);
    st.cd = 1 / def.rate;
    if (mortar) {
      zone(s, 'mortar', st, target.x, target.y, def.arc.flightTime * (effect?.flightMult ?? 1), {
        fromX: st.x, fromY: st.y, dmg: def.dmg * tier(st), hot: st.tier >= def.burn.tier || undefined,
      });
    } else {
      const sh = shoot(s, st.x, st.y, st.aim, 700, range + 40, def.dmg * tier(st), st.team, -1);
      if (effect?.chilledDmg) sh.shatter = effect.chilledDmg;
    }
  }
  const { radius, dps } = STRUCTS.frost;
  for (const st of cache(s).frosts) {
    if (st.dead || st.wait > 0) continue;
    if ((st.cd -= dt) <= 0) {
      st.cd = 1;
      const carrier = nearest(s.heroes, st.x, st.y, Infinity, h => h.alive && h.team === st.team && hasRelic(h, 'tesla_pylon'));
      if (carrier) {
        const o = nearestHostile(s, st.team, st.x, st.y, stat(carrier, 'tesla_pylon', 'pylonArcRange'));
        if (o) {
          const damage = stat(carrier, 'tesla_pylon', 'pylonArcDmg');
          arcHit(s, o, carrier, damage);
          chainArc(s, o, carrier, damage, [o]);
        }
      }
      if (st.dead) continue;
    }
    const dmg = dps * tier(st) * structRate(s, st) * dt;
    for (const e of s.enemies) {
      if (e.dead || dist2(st.x, st.y, e.x, e.y) > radius ** 2) continue;
      e.frost = Math.max(e.frost ?? 0, 0.25);
      if (st.tier >= 2) e.brittle = 0.25;
      if (st.tier === 3) e.deepBrittle = 0.25;
      hurtEnemy(s, e, e.soaked > 0 ? dmg * SOAK.taken : dmg, st.team, -1);
      if (st.dead) break; // a Volatile chain can destroy the pylon
    }
    if (st.dead) continue;
    for (const h of s.heroes) {
      if (h.alive && h.team !== st.team && dist2(st.x, st.y, h.x, h.y) <= radius ** 2) {
        hurtHero(s, h, h.soaked > 0 ? dmg * SOAK.taken : dmg, st.team, -1, Math.max(h.chill, 0.3));
      }
    }
  }
}

// ---------------------------------------------------------------- AI enemies

/** How hard tonight is: the night's number, or in endless mode ENDLESS_PACE of the way from night to night, so it climbs slowly. */
const level = (s) => (s.campaign ? campaignLevel(s) : s.expedition ? expeditionLevel(s) : s.endless || s.citadel ? 1 + (s.wave - 1) * ENDLESS_PACE : s.wave);

// Past level five, raise the pressure per enemy instead of growing the spawn queue faster.
const enemyScale = (s, growth, late) => 1 + growth * Math.max(0, level(s) - 1) + late * Math.max(0, level(s) - 5) * (s.endless || s.citadel ? 1.8 : 1);
/** Iron Tyrants: how much harder AI enemies hit on Stake IV and up. */
const stakeDmg = (s) => (s.stake >= 4 ? 1.1 : 1);
/** Damage per hit before elite or target modifiers. */
export const enemyDmg = (s, type) => ENEMIES[type].dmg * enemyScale(s, 0.1, 0.38) * stakeDmg(s) * (s.campaign ? campaignEnemyDmg(s) : s.march ? marchTide(s) : 1);

/** Whether a structure stands between this enemy and its Ember: its own target team's, or anybody's in a March. */
const inWay = (s, e, st) => s.march !== undefined || st.team === e.team;

const SPAWN_NEAR = 430, SPAWN_FAR = 760; // how far from its Ember the Tide rises
const TIDE_SECTORS = 24;

/**
 * Where on the arena's edge to mark the Tide for a team, as [from, to] angles about mid-map. Which way each one comes
 * is drawn as it rises, so nothing knows it sooner: with some risen (and `seen`), the shore in their directions from our
 * Ember; before that, the stretch of shore near enough for it to rise on.
 */
export function tideArcs(s, team, seen = () => true) {
  const T = emberOf(s, team), ox = T.x - ARENA.x, oy = T.y - ARENA.y, d = Math.hypot(ox, oy), sectors = new Set();
  for (const e of s.enemies) {
    const dx = e.x - T.x, dy = e.y - T.y, l = Math.hypot(dx, dy);
    if ((e.team !== team && !s.march) || !l || !seen(e)) continue; // every team's Tide comes at a March's one Cradle
    const ux = dx / l, uy = dy / l, b = ox * ux + oy * uy;
    const t = -b + Math.sqrt(b * b - (d * d - ARENA.r ** 2)); // along the ray from our Ember to the edge
    sectors.add(Math.round(Math.atan2(oy + uy * t, ox + ux * t) / (2 * Math.PI) * TIDE_SECTORS));
  }
  const step = 2 * Math.PI / TIDE_SECTORS;
  if (sectors.size) return [...sectors].map(k => [(k - 0.5) * step, (k + 0.5) * step]);
  if (d < ARENA.r - SPAWN_FAR) return []; // a Cradle near mid-map: it rises on the land about it, not on a shore
  const half = Math.acos(clamp((ARENA.r ** 2 + d * d - SPAWN_FAR ** 2) / (2 * ARENA.r * d), -1, 1)), mid = Math.atan2(oy, ox);
  return [[mid - half, mid + half]];
}

/** A random on-land point around a team's Ember (outside the base ring, avoiding blocking structures). */
function spawnPoint(s, team, type, fixedAngle = null) {
  const T = emberOf(s, team), pad = ENEMIES[type].r + 8, R = ARENA.r - pad;
  const ox = T.x - ARENA.x, oy = T.y - ARENA.y, c = ox * ox + oy * oy - R * R;
  let fallback = { x: T.x, y: T.y };
  for (let tries = 0; tries < 8; tries++) {
    const a = fixedAngle !== null && tries === 0 ? fixedAngle : rand(s) * Math.PI * 2;
    const ux = Math.cos(a), uy = Math.sin(a), b = ox * ux + oy * uy;
    const maxD = -b + Math.sqrt(Math.max(0, b * b - c));
    const hi = Math.min(SPAWN_FAR, maxD), lo = Math.min(SPAWN_NEAR, hi);
    const d = lo + rand(s) * (hi - lo);
    const x = T.x + ux * d, y = T.y + uy * d;
    fallback = { x, y };
    if (!pillar(s, x, y) && !blocks(structAt(s, cellOf(x), cellOf(y)))) return fallback;
  }
  return fallback;
}

export function spawnEnemy(s, type, team, x, y, elite = null) {
  const def = ENEMIES[type], armored = def.boss && s.stake >= 4;
  const hp = def.hp * enemyScale(s, 0.25, 1) * (ELITES[elite]?.hpMult ?? 1) * (armored ? 1.35 : 1) * (s.campaign ? campaignEnemyHp(s, def) : s.march ? marchTide(s) : 1) * (def.boss ? runMult(s, 'tyrantHp') : 1);
  const e = { id: s.nextId++, type, team, x, y, hp, max: hp, cd: 0, stun: 0,
    slam: undefined, brood: undefined, blink: undefined, shield: undefined, elite: undefined, frost: undefined, brittle: undefined, deepBrittle: undefined,
    shred: undefined, burn: undefined, root: undefined, snared: undefined, fuse: undefined, channel: undefined, hex: undefined, tunnel: undefined,
    turrets: undefined, beam: undefined, mirage: undefined, mini: undefined, escort: undefined, dummy: undefined,
    aim: undefined, spin: undefined, stance: undefined, rings: undefined, tetherTarget: undefined, soaked: undefined, marked: undefined, pollen: undefined,
    beamCd: undefined, hexCd: undefined, digCd: undefined, taunt: undefined, tauntTtl: undefined, splitDone: undefined, empoweredElite: undefined,
    pollenTtl: undefined, soakSlow: undefined, haste: undefined, age: undefined, tetherSlot: undefined, dead: undefined };
  keepIn(e, ENEMIES[type].r + 4); // a spawn point out over the water comes ashore at the edge
  if (pillar(s, e.x, e.y)) {
    // Sandbox and scripted spawns can land on a Ruin pillar. Find open ground toward mid.
    const [dx, dy] = push(e, ARENA, 10);
    while (pillar(s, e.x, e.y)) { e.x += dx; e.y += dy; }
  }
  if (def.turrets) {
    e.turrets = Array.from({ length: def.turrets.count }, (_, n) =>
      ({ side: n ? 1 : -1, hp: def.turrets.hp, cd: 0 }));
    positionFlanks(s, e);
  }
  if (def.beam) e.beamCd = def.beam.every;
  if (def.slam) e.slam = def.slam.every;
  if (def.brood) e.brood = def.brood.every;
  if (def.blink) e.blink = def.blink.every;
  if (def.rings) {
    e.rings = Array.from({ length: def.rings.count }, () => def.rings.hp * hp / def.hp);
    e.spin = 0;
  }
  if (def.stances) {
    e.age = 0;
    e.stance = def.stances[0];
  }
  if (def.plantEvery) e.hexCd = def.plantEvery / 2; // the first Obelisk goes up part of the way in, not at the shore
  hook(s, 'spawn', e);
  if (armored) e.shield = (e.shield ?? 0) + Math.round(hp * 0.25);
  if (elite !== null) e.elite = elite;
  s.enemies.push(e);
  if (s.campaign) campaignEvent(s, 'spawn', { type, elite, id: e.id, team });
  return e;
}

/** The hero an AI enemy chases: the nearest in aggro range, with a Fortified Anvil seeming closer. */
function pickPrey(s, e) {
  if (s.zones) {
    // A Decoy draws from far off; a Rootling only what is nearly on it.
    const decoy = nearest(s.zones, e.x, e.y, HEROES.prism.q.taunt, z => z.hp > 0 &&
      (z.kind === 'decoy' || z.kind === 'rootling' && dist2(e.x, e.y, z.x, z.y) <= HEROES.vesper.q.mist.r ** 2));
    if (decoy) return decoy;
  }
  const forced = e.tauntTtl > 0 && s.heroes[e.taunt];
  if (forced?.alive && forced.kind === 'anvil') return forced;
  const cradle = s.campaign && campaignPrey(s, e);
  if (cradle) return cradle;
  const aggro = AGGRO * eclipsed(s, 'aggro'), taunt = (aggro / HEROES.anvil.r.taunt) ** 2;
  let prey = null, best = aggro * aggro;
  for (const h of s.heroes) {
    if (!h.alive) continue;
    const d = dist2(e.x, e.y, h.x, h.y) * (h.fortify > 0 ? taunt : 1);
    if ((d < best || d === best && prey && nearerMid(h, prey)) && visible(s, e, h, h.fortify ? HEROES.anvil.r.taunt : aggro)) {
      best = d;
      prey = h;
    }
  }
  return prey;
}

export function spawnRing(s, center, team, type, count, radius, eliteLast = false, avoidWalls = true) {
  const pad = ENEMIES[type].r + 4;
  for (let i = 0; i < count; i++) {
    const a = i * 2 * Math.PI / count;
    let x = center.x + radius * Math.cos(a), y = center.y + radius * Math.sin(a);
    if (avoidWalls) {
      let lx = center.x, ly = center.y;
      for (let k = 1; k <= 6; k++) {
        const nx = center.x + (radius * k / 6) * Math.cos(a), ny = center.y + (radius * k / 6) * Math.sin(a);
        if (!inArena(nx, ny, pad) || pillar(s, nx, ny) || blocks(structAt(s, cellOf(nx), cellOf(ny)))) break;
        lx = nx;
        ly = ny;
      }
      x = lx;
      y = ly;
    }
    const elites = s.campaign?.era === '187D' ? ELITE_IDS.filter((id) => id !== 'frost') : ELITE_IDS;
    const elite = eliteLast && i === count - 1 ? elites[Math.floor(rand(s) * elites.length)] : null;
    spawnEnemy(s, type, team, x, y, elite);
  }
}

/** Where an Ash Sovereign will land if it blinks now (stopped by walls and the arena edge). */
export function sovereignStep(s, e) {
  const def = ENEMIES.sovereign, em = s.teams[e.team] ? emberOf(s, e.team) : ARENA;
  const target = nearest(s.heroes, e.x, e.y, Infinity, (h) => h.alive) ?? em;
  const dx = target.x - e.x, dy = target.y - e.y, length = Math.hypot(dx, dy);
  const stride = Math.min(160, length) / (length || 1) / 16;
  let x = e.x, y = e.y;
  for (let i = 0; i < 16; i++) {
    const nx = x + dx * stride, ny = y + dy * stride;
    if (!inArena(nx, ny, def.r) || pillar(s, nx, ny) || blocks(structAt(s, cellOf(nx), cellOf(ny)))) break;
    x = nx;
    y = ny;
  }
  return { x, y };
}

function bossBurst(s, e, dmg, power) {
  const r2 = power.r ** 2, sdmg = dmg * ENEMIES[e.type].structMult * eclipsed(s, 'structDmg');
  for (const h of s.heroes) {
    if (!h.alive || dist2(e.x, e.y, h.x, h.y) >= r2) continue;
    if (power.drain) h.shield = Math.max(0, h.shield - power.drain);
    hurtHero(s, h, dmg, -1, -1);
  }
  for (let k = s.structs.length - 1; k >= 0; k--) {
    const st = s.structs[k];
    if (dist2(e.x, e.y, st.x, st.y) < r2) hurtStruct(s, st, sdmg, -1);
  }
  addFx(s, power.drain ? 'blink' : 'ring', e.x, e.y, power.r, -1);
}

/** An area an AI enemy goes for as it would a hero. */
const lure = (o) => o?.kind === 'decoy' || o?.kind === 'rootling';
/** Under a Canopy Bloom of its own team, a structure is not torn at as a Breaker tears. */
const canopied = (s, st) => s.zones !== undefined && s.zones.some((z) => z.kind === 'canopy' && z.team === st.team && dist2(z.x, z.y, st.x, st.y) <= z.r ** 2);

/** The Chorus takes each hero's part in turn: slow and hard to hurt, then quick, then mending itself and the pack round it. */
function chorusStance(s, e, def, dt) {
  e.age += dt;
  const stance = chorusStanceAt(e.age);
  if (stance !== e.stance) {
    e.stance = stance;
    addFx(s, 'stance_shift', e.x, e.y, def.r * 3, -1);
  }
  const rule = def.stanceRules[stance];
  if (!rule.regen) return;
  e.hp = Math.min(e.max, e.hp + rule.regen * dt);
  for (const o of s.enemies) {
    if (o !== e && !o.dead && o.hp < o.max && dist2(o.x, o.y, e.x, e.y) <= rule.healR ** 2) o.hp = Math.min(o.max, o.hp + rule.regen * dt);
  }
}

/** A shot that meets a standing ring of the Hollow Star is spent on that ring. One that breaks the ring goes on with what damage is left. */
function ringSoak(s, e, sh) {
  const R = ENEMIES[e.type].rings, angle = Math.atan2(sh.y - e.y, sh.x - e.x), turn = 2 * Math.PI;
  if (!hollowStarRingBlocked(e, e.rings, angle, e.spin / R.spinSpeed)) return false;
  const i = e.rings.findIndex((hp, k) => { // which ring: the same sum as hollowStarRingBlocked
    const off = angle - k * turn / R.count - e.spin;
    return hp > 0 && Math.abs(off - turn * Math.round(off / turn)) <= R.arcWidth / 2;
  });
  if (i < 0) return false;
  if ((e.rings[i] -= sh.dmg) > 0) return true;
  sh.dmg = -e.rings[i];
  e.rings[i] = 0;
  addFx(s, 'ring_break', e.x, e.y, ENEMIES[e.type].r * 2, -1);
  return false;
}

/** Does this shot meet an Aegis-Husk on its plate, the arc ahead of the way it walks? */
const plated = (e, sh) => ENEMIES[e.type].frontArc !== undefined &&
  -(Math.cos(e.aim) * sh.vx + Math.sin(e.aim) * sh.vy) > Math.hypot(sh.vx, sh.vy) * Math.cos(ENEMIES[e.type].frontArc / 2);

/** A Cinder-Spire stops to raise an Obelisk, which hastens the AI enemies round it until it is shot down or burns out. */
function plantObelisk(s, e, def, dt) {
  if (e.hexCd > 0) {
    e.hexCd -= dt;
    return false;
  }
  if (!e.channel) {
    e.channel = def.plantTime;
    addFx(s, 'obelisk', e.x, e.y, def.obelisk.r, -1).ttl = def.plantTime;
  }
  if ((e.channel -= dt) > 0) return true;
  e.channel = undefined;
  e.hexCd = def.plantEvery;
  zone(s, 'obelisk', { team: -1 }, e.x, e.y, def.obelisk.ttl, { r: def.obelisk.r, hp: def.obelisk.hp, max: def.obelisk.hp });
  return true;
}

/** A Mire-Dragger's line: after a wind-up it holds the nearest hero it can see and hauls them in. It goes on walking and biting meanwhile. */
function dragHero(s, e, T, dt) {
  if (e.tetherSlot !== undefined) {
    const h = s.heroes[e.tetherSlot];
    if (!h.alive || !(h.tethered > 0)) {
      e.tetherSlot = e.tetherTarget = undefined;
      return false;
    }
    e.tetherTarget.x = h.x;
    e.tetherTarget.y = h.y;
    if (dist2(e.x, e.y, h.x, h.y) > (enemyRadius(e) + HERO_R + 8) ** 2) nudge(s, h, ...push(h, e, T.pull * dt));
    return false;
  }
  if (e.hexCd > 0) {
    e.hexCd -= dt;
    return false;
  }
  const seen = (h) => h.alive && visible(s, e, h, T.range);
  if (!e.channel) {
    if (!nearest(s.heroes, e.x, e.y, T.range, seen)) return false;
    e.channel = T.windup;
  }
  if ((e.channel -= dt) > 0) return true;
  e.channel = undefined;
  e.hexCd = T.every;
  const h = nearest(s.heroes, e.x, e.y, T.range, seen);
  if (!h) return true; // it got away in the wind-up
  h.tethered = T.time;
  e.tetherSlot = h.i;
  e.tetherTarget = { x: h.x, y: h.y };
  addFx(s, 'tether', e.x, e.y, Math.hypot(h.x - e.x, h.y - e.y), -1).aim = Math.atan2(h.y - e.y, h.x - e.x);
  return true;
}

function explodeSapper(s, e) {
  const f = ENEMIES.sapper.fuse;
  const dmg = f.dmg * stakeDmg(s) * (ELITES[e.elite]?.dmgMult ?? 1);
  addFx(s, 'blast', e.x, e.y, f.r, -1);
  for (const h of s.heroes) if (dist2(e.x, e.y, h.x, h.y) < f.r ** 2) hurtHero(s, h, dmg, -1, -1);
  for (let i = s.structs.length - 1; i >= 0; i--) {
    const st = s.structs[i];
    if (dist2(e.x, e.y, st.x, st.y) <= f.r ** 2) hurtStruct(s, st, dmg * f.structMult * eclipsed(s, 'structDmg'), -1);
  }
  const em = emberOf(s, e.team);
  if (dist2(e.x, e.y, em.x, em.y) <= (f.r + EMBER_R) ** 2) hurtEmber(s, e.team, dmg, -1, -1);
}

function channelHex(s, e, aura, dt) {
  if (e.hexCd > 0) {
    e.hexCd -= dt;
    return false;
  }
  if (!e.channel) {
    if (!nearest(s.enemies, e.x, e.y, aura.r, o => o !== e && !o.dead)) return false;
    e.channel = aura.channel;
    addFx(s, 'hex', e.x, e.y, aura.r, -1).ttl = aura.channel;
  }
  if ((e.channel -= dt) <= 0) {
    e.channel = undefined;
    e.hexCd = aura.every;
    const distance = o => dist2(e.x, e.y, o.x, o.y);
    const pack = s.enemies.filter(o => o !== e && !o.dead && distance(o) <= aura.r ** 2);
    pack.sort((a, b) => distance(a) - distance(b) || a.x - b.x || a.y - b.y);
    for (const o of pack.slice(0, aura.maxTargets)) {
      o.shield = Math.max(o.shield ?? 0, aura.shield);
      o.hex = aura.time;
    }
  }
  return true;
}

function burrow(s, e, em, tunnel, dt) {
  if (e.tunnel) {
    const t = e.tunnel;
    t.ttl -= dt;
    if (t.ttl > 0) return true;
    if (!cache(s).wall[cellOf(t.y) * COLS + cellOf(t.x)]) Object.assign(e, { x: t.x, y: t.y });
    addFx(s, 'burrow', e.x, e.y, tunnel.r, -1);
    for (const h of s.heroes) if (dist2(h.x, h.y, e.x, e.y) < tunnel.r ** 2) hurtHero(s, h, tunnel.dmg * stakeDmg(s), -1, -1);
    e.tunnel = undefined;
    e.digCd = tunnel.every;
    return true;
  }
  if (e.digCd > 0) {
    e.digCd -= dt;
    return false;
  }
  const wall = nearest(s.structs, e.x, e.y, tunnel.dist * 0.8, st => inWay(s, e, st) && blocks(st) &&
    dist2(st.x, st.y, em.x, em.y) < dist2(e.x, e.y, em.x, em.y));
  if (!wall) return false;
  const [dx, dy] = push(e, em, Math.min(tunnel.dist, Math.hypot(em.x - e.x, em.y - e.y)));
  const x = e.x + dx, y = e.y + dy;
  if (cache(s).wall[cellOf(y) * COLS + cellOf(x)]) return false;
  e.tunnel = { x, y, ttl: tunnel.crackTime + tunnel.travelTime };
  addFx(s, 'burrow', x, y, tunnel.r, -1).ttl = tunnel.crackTime;
  return true;
}

function drainShield(s, e, o, amount) {
  const drained = Math.min(o.shield ?? 0, amount);
  if (!drained || o.godmode) return;
  o.shield -= drained;
  e.hp = Math.min(e.max, e.hp + drained * ENEMIES.leech.drain.healMult);
  addFx(s, 'leech', o.x, o.y, 28, -1);
}

function positionFlanks(s, e) {
  const [dx, dy] = push(e, emberOf(s, e.team), ENEMIES.leviathan.turrets.offset);
  for (const part of e.turrets) {
    part.x = e.x - dy * part.side;
    part.y = e.y + dx * part.side;
    keepIn(part, 18);
  }
}

function fireFlanks(s, e, config, dt) {
  positionFlanks(s, e);
  for (const part of e.turrets) {
    if ((part.cd -= dt) > 0) continue;
    const target = nearest(s.heroes, part.x, part.y, config.range, h => h.alive && visible(s, e, h, config.range));
    if (!target) continue;
    part.cd = 1 / config.rate;
    const bearing = Math.atan2(target.y - part.y, target.x - part.x);
    shoot(s, part.x, part.y, bearing, config.speed, config.range + 40, config.dmg * stakeDmg(s), -1, -1);
  }
}

function hurtFlank(s, { turret, boss }, dmg, team, owner) {
  dmg = damageTo(s.heroes[owner], boss, dmg, undefined, s);
  credit(s, owner, Math.min(turret.hp, dmg), team);
  if ((turret.hp -= dmg) <= 0) {
    boss.turrets.splice(boss.turrets.indexOf(turret), 1);
    addFx(s, 'blast', turret.x, turret.y, 40, -1);
  }
}

function splitWeaver(s, e) {
  const { spawnMirages, mirageHp } = bossPhaseConfig(e.type, e);
  if (!spawnMirages) return;
  e.splitDone = true;
  const [dx, dy] = push(e, emberOf(s, e.team), ENEMIES.void_weaver.split.offset);
  for (let i = 0; i < spawnMirages; i++) {
    const side = i ? 1 : -1;
    const clone = spawnEnemy(s, e.type, e.team, e.x + dy * side, e.y - dx * side);
    clone.hp = clone.max = mirageHp;
    clone.mirage = ENEMIES.void_weaver.split.ttl;
    clone.shield = undefined;
    clone.beamCd = undefined;
  }
  addFx(s, 'split', e.x, e.y, 100, -1);
}

function sweepBeam(s, e, config, dt) {
  if (!e.beam) {
    if ((e.beamCd -= dt) > 0) return false;
    const o = nearest(s.heroes, e.x, e.y, config.range, h => h.alive) ?? emberOf(s, e.team);
    const start = Math.atan2(o.y - e.y, o.x - e.x) - config.sweep / 2;
    e.beam = { start, aim: start, age: -config.windup };
    addFx(s, 'beam', e.x, e.y, config.range, -1).ttl = config.windup;
  }
  const beam = e.beam;
  beam.age += dt;
  if (beam.age < 0) return true;
  beam.aim = beam.start + config.sweep * Math.min(1, beam.age / config.time);
  const lane = { x: e.x, y: e.y, aim: beam.aim };
  for (const h of s.heroes) if (h.alive && inLane(lane, h, config.range, config.width + 2 * HERO_R))
    hurtHero(s, h, config.dps * stakeDmg(s) * dt, -1, -1);
  if (beam.age >= config.time) {
    e.beam = undefined;
    e.beamCd = config.every;
  }
  return true;
}

function updateEnemy(s, e, dt) {
  const def = ENEMIES[e.type];
  if (e.dummy) return;
  if (e.burn && tickBurn(s, e, dt)) return;
  if (e.mirage && (e.mirage -= dt) <= 0) {
    e.dead = true;
    return;
  }
  if (e.hex || e.root || e.snared || e.soaked || e.marked || e.haste) decay(e, dt, ['hex', 'root', 'snared', 'soaked', 'marked', 'haste']);
  if (!e.soaked && e.soakSlow !== undefined) e.soakSlow = undefined;
  if (e.pollenTtl !== undefined && (e.pollenTtl -= dt) <= 0) e.pollen = e.pollenTtl = undefined;
  if (e.shred !== undefined && (e.shred -= dt) <= 0) e.shred = undefined;
  if (e.tauntTtl !== undefined && (e.tauntTtl -= dt) <= 0) {
    e.taunt = undefined;
    e.tauntTtl = undefined;
  }
  if (e.frost !== undefined && (e.frost -= dt) <= 0) e.frost = undefined;
  if (e.brittle !== undefined && (e.brittle -= dt) <= 0) e.brittle = undefined;
  if (e.deepBrittle !== undefined && (e.deepBrittle -= dt) <= 0) e.deepBrittle = undefined;
  const under = structAt(s, cellOf(e.x), cellOf(e.y));
  if (under && under.type === 'spikes') {
    const spikes = STRUCTS.spikes, pct = def.boss ? Math.min(0.005, spikes.pctDps) : spikes.pctDps;
    const d = Math.min((spikes.dps * structRate(s, under) + e.max * pct) * tier(under) * dt, under.hp / spikes.wearMult);
    if (under.tier === 3) e.frost = Math.max(e.frost ?? 0, 0.25);
    hurtEnemy(s, e, d, under.team, -1);
    e.shred = 1.5;
    hurtStruct(s, under, d * spikes.wearMult, -1, -1, 'wear');
    if (e.dead) return;
  }
  if (e.stun > 0) {
    e.stun -= dt;
    return;
  }
  e.cd = Math.max(0, e.cd - dt);
  if (def.stances) chorusStance(s, e, def, dt);
  if (def.rings) { // the rings turn, and one still standing mends
    e.spin = (e.spin + def.rings.spinSpeed * dt) % (2 * Math.PI);
    const whole = def.rings.hp * e.max / def.hp;
    for (let i = 0; i < e.rings.length; i++) if (e.rings[i] > 0) e.rings[i] = Math.min(whole, e.rings[i] + def.rings.regen * dt);
  }
  const stance = def.stanceRules?.[e.stance];
  if (!s.teams[e.team].alive) {
    const k = nearestEmber(s, e.x, e.y);
    if (k < 0) return;
    e.team = k;
  }
  const em = emberOf(s, e.team);
  const elite = ELITES[e.elite], dmg = enemyDmg(s, e.type) * (elite?.dmgMult ?? 1)
    * (e.mirage ? def.split.dmgMult : e.mini ? ECLIPSES.twin_moon.bossDmg : 1);
  const emberD = Math.hypot(em.x - e.x, em.y - e.y);
  const strike = (hit) => {
    if (e.cd > 0) return;
    e.cd = 1 / (def.rate * (stance?.rate ?? 1));
    hit();
  };

  if (e.turrets) fireFlanks(s, e, def.turrets, dt);
  if (def.beam && !e.mirage) {
    if (def.split && !e.splitDone) splitWeaver(s, e);
    if (sweepBeam(s, e, def.beam, dt)) return;
  }
  if (def.aura && channelHex(s, e, def.aura, dt)) return;
  if (def.plantEvery && plantObelisk(s, e, def, dt)) return;
  if (def.tether && dragHero(s, e, def.tether, dt)) return;
  if (def.tunnel && !e.root && burrow(s, e, em, def.tunnel, dt)) return;
  let objective = null;
  if (def.fuse) {
    objective = nearest(s.structs, e.x, e.y, 320, st => inWay(s, e, st) && blocks(st) && visible(s, e, st, 320));
    if (e.fuse || (objective ? dist2(e.x, e.y, objective.x, objective.y) <= def.fuse.triggerR ** 2 :
      emberD < EMBER_R + def.fuse.triggerR)) {
      e.fuse ??= def.fuse.time;
      if ((e.fuse -= dt) <= 0) hurtEnemy(s, e, e.hp + (e.shield ?? 0), -1, -1);
      return;
    }
  }
  if (def.slam && (e.slam -= dt) <= 0) {
    e.slam = def.slam.every;
    bossBurst(s, e, dmg, def.slam);
  }
  if (def.brood && (e.brood -= dt) <= 0) {
    const { every, count, range, volley } = def.brood;
    e.brood = every;
    const skitters = s.enemies.reduce((n, o) => n + (!o.dead && o.type === 'skitter' && o.team === e.team ? 1 : 0), 0);
    const room = Math.min(count, Math.max(0, 18 - skitters), Math.max(0, 120 - s.enemies.length));
    if (room > 0) spawnRing(s, e, e.team, 'skitter', room, 55);
    const target = nearest(s.heroes, e.x, e.y, Infinity, (h) => h.alive) ?? em;
    const aim = Math.atan2(target.y - e.y, target.x - e.x);
    for (let i = 0; i < volley; i++) {
      shoot(s, e.x, e.y, aim + (i - (volley - 1) / 2) * 0.22, 420, range, dmg, -1, -1);
    }
    addFx(s, 'brood', e.x, e.y, 90, -1);
    return;
  }
  if (def.blink && (e.blink -= dt) <= 0) {
    e.blink = def.blink.every;
    Object.assign(e, sovereignStep(s, e));
    bossBurst(s, e, dmg, def.blink);
    return;
  }

  const prey = objective ? null : pickPrey(s, e), radius = enemyRadius(e);
  const taunted = e.tauntTtl > 0 && prey?.i === e.taunt;
  // By day nothing can hurt a March's Cradle. The Ash are there to hold its ring, and shoot at the heroes as they walk in.
  const contesting = s.march?.locked === false && !e.escort, short = contesting && emberD > MARCH.ring * 0.8;
  if (def.range) {
    const target = taunted || lure(prey) || prey?.kind === 'cradle' ? (dist2(e.x, e.y, prey.x, prey.y) < def.range ** 2 ? prey : null) :
      nearest(s.heroes, e.x, e.y, def.range, (h) => h.alive && visible(s, e, h, def.range)) ||
      nearest(s.structs, e.x, e.y, def.range, (st) => (st.type === 'turret' || st.type === 'mortar') && visible(s, e, st, def.range)) ||
      (!contesting && emberD < def.range + EMBER_R && visible(s, e, em, def.range + EMBER_R) ? em : null);
    if (target) {
      strike(() => {
        if (target.kind === 'cradle') return campaignHurtCradle(s, dmg);
        const sh = shoot(s, e.x, e.y, Math.atan2(target.y - e.y, target.x - e.x), 420, def.range + 80, dmg, -1, -1);
        if (elite?.chill) sh.chill = elite.chill;
      });
      if (!short) return;
    } else if (contesting && !short) return;
  } else if (prey && dist2(e.x, e.y, prey.x, prey.y) < (radius + (prey.kind === 'cradle' ? EMBER_R : HERO_R) + 8) ** 2) { // a cradle may stand on an Ember, which keeps foes off its middle
    strike(() => {
      if (lure(prey)) return hitZone(s, prey, dmg);
      if (prey.kind === 'cradle') return campaignHurtCradle(s, dmg);
      if (def.drain) drainShield(s, e, prey, def.drain.heroShield);
      hurtHero(s, prey, dmg, -1, -1, elite?.chill);
      const thorns = (hasRelic(prey, 'thorns') ? relicFlat(prey, 'thorns', 12) : 0) + (aspectExtra(prey).thorns ?? 0); // the Relic's, and a Gatekeeper's own
      if (thorns) {
        const reflected = hurtEnemy(s, e, thorns, prey.team, prey.i, 'relic');
        if (prey.alive && hasDuo(prey, 'bloodforged')) heal(s, prey, prey, reflected, false);
      }
    });
    return;
  } else if (!taunted && emberD < radius + EMBER_R + 8) {
    strike(() => {
      if (def.drain) drainShield(s, e, em, def.drain.emberShield);
      hurtEmber(s, e.team, dmg, -1, -1);
    });
    return;
  }

  if (e.root) return;
  const escort = e.escort && s.convoy;
  if (escort && !prey && dist2(e.x, e.y, escort.x, escort.y) < 60 ** 2) return;
  const goal = objective || prey || escort || flowTarget(s, e.team, e.x, e.y);
  const gx = goal.x - e.x, gy = goal.y - e.y, gl = Math.hypot(gx, gy) || 1;
  const ux = gx / gl, uy = gy / gl;
  const ahead = structAt(s, cellOf(e.x + ux * (radius + 4)), cellOf(e.y + uy * (radius + 4)));
  if (blocks(ahead)) {
    strike(() => {
      hurtStruct(s, ahead, dmg * (canopied(s, ahead) ? 1 : def.structMult || 1) * eclipsed(s, 'structDmg'), -1);
      const thorns = (ahead.type === 'wall' && ahead.tier === 3 ? STRUCTS.wall.thorns : 0) + doctrineEffect(s, ahead.team, 'structThorns');
      if (thorns) hurtEnemy(s, e, thorns, ahead.team, -1);
    });
    return;
  }
  const slow = e.deepBrittle > 0 ? 0.35 : e.brittle > 0 ? 0.4 : e.frost > 0 ? 1 - STRUCTS.frost.slow : 1;
  const fortified = s.heroes.some((h) => h.fortify > 0 && h.alive && dist2(e.x, e.y, h.x, h.y) <= 150 ** 2);
  const water = wade(s, e);
  if (water < 1) soak(e, 0.5);
  const speed = def.speed * (e.hex ? ENEMIES.hexer.aura.speed : 1) * (fortified ? 0.8 : 1) * eclipsed(s, 'speed') * (elite?.speedMult ?? 1) * (s.stake >= 5 ? 1.1 : 1) * slow
    * (e.haste > 0 ? ENEMIES.obelisk_bearer.obelisk.haste : 1) * (stance?.speed ?? 1) * Math.min(water, e.soaked > 0 ? 1 - (e.soakSlow ?? RELICS.tidestone.stats.soakSlow) : 1);
  if (!pillar(s, e.x + ux * speed * dt, e.y)) e.x += ux * speed * dt;
  if (!pillar(s, e.x, e.y + uy * speed * dt)) e.y += uy * speed * dt;
  if (def.frontArc) e.aim = Math.atan2(uy, ux); // an Aegis-Husk's plate faces the way it walks
  if (s.map === 'barge') { // a belt carries an AI enemy at no more than half its own pace, or one walking against it would never arrive and the night never end
    const belt = conveyorForce(mapTerrain(s), e.x, e.y), pace = Math.hypot(belt.vx, belt.vy);
    if (pace) {
      const k = Math.min(1, speed / (2 * pace)) * dt;
      nudge(s, e, belt.vx * k, belt.vy * k);
    }
  }
  keepIn(e, radius);
}

/** Keep AI enemies from stacking on one spot. */
function separate(s) {
  const E = s.enemies, wall = cache(s).wall;
  for (let a = 0; a < E.length; a++) {
    const p = E[a];
    if (p.dead) continue;
    const pr = enemyRadius(p);
    for (let b = a + 1; b < E.length; b++) {
      const q = E[b];
      if (q.dead) continue;
      const dx = q.x - p.x, dy = q.y - p.y, rr = pr + enemyRadius(q);
      if (dx >= rr || dx <= -rr || dy >= rr || dy <= -rr) continue;
      const d2 = dx * dx + dy * dy;
      if (d2 >= rr * rr || d2 < 1e-4) continue;
      const d = Math.sqrt(d2);
      const k = ((rr - d) / d) * 0.25;
      nudge(s, p, -dx * k, -dy * k, wall);
      nudge(s, q, dx * k, dy * k, wall);
    }
  }
}

// ---------------------------------------------------------------- shots

/**
 * What a shot has run into where it now is, or null: a rival's blocking structure (st), a rival
 * Ember (ember: its team), an AI enemy (e) or a rival hero (h), tried in that order. A shot is
 * hostile to everything not on its own team; AI shots (team -1) are hostile to all. The client
 * asks the same of the shots it predicts, so they stop where the server's will. A shot with a `rewind`
 * meets rival heroes where they were that many ticks ago, and everything else, cover above all, as it
 * stands now. heroes: the client's drawn heroes, which is what the server rewinds to.
 */
export function shotHit(s, sh, heroes) {
  if (pillar(s, sh.x, sh.y)) return { terrain: true };
  if (sh.team >= 0 && s.convoy && dist2(sh.x, sh.y, s.convoy.x, s.convoy.y) < 32 ** 2) return { convoy: s.convoy };
  if (s.zones) { // an area that can be shot down: a Decoy by AI shots, a Rootling by any foe's, an Obelisk by any hero's
    const decoy = nearest(s.zones, sh.x, sh.y, HERO_R + 3, z => z.hp > 0 && z.team !== sh.team &&
      (z.kind === 'decoy' ? sh.team < 0 : sh.team < 0 || z.team < 0 || s.pvp !== false));
    if (decoy) return { decoy };
  }
  const pvp = sh.team < 0 || s.pvp !== false;
  const st = structAt(s, cellOf(sh.x), cellOf(sh.y));
  if (pvp && blocks(st) && st.team !== sh.team) return { st };
  if (s.march) { // no Hearthstone can be hit in a March, and only AI shots hurt the Cradle
    if (sh.team < 0 && nearCradle(s, sh.x, sh.y, EMBER_R)) return { ember: 0 };
  } else for (let i = 0; i < s.teams.length; i++) {
    const T = s.teams[i];
    if (pvp && T.alive && i !== sh.team && dist2(sh.x, sh.y, T.ember.x, T.ember.y) < EMBER_R2) return { ember: i };
  }
  if (sh.team >= 0) {
    for (const o of s.enemies) {
      if (o.dead) continue;
      if (o.turrets) for (const turret of o.turrets) {
        if (dist2(sh.x, sh.y, turret.x, turret.y) < 20 ** 2) return { boss: o, turret };
      }
      const r2 = o.mini ? (enemyRadius(o) + 3) ** 2 : ENEMY_HIT_R2[o.type];
      if (!sh.hits?.includes(o.id) && sh.hitId !== o.id && dist2(sh.x, sh.y, o.x, o.y) < r2) return { e: o };
    }
  }
  if (!pvp) return null;
  const h = rewindHitCheck(s, sh.rewind ?? 0, sh.x, sh.y, 3, sh.team, sh, heroes);
  return h ? { h } : null;
}

function arcHit(s, target, h, dmg) {
  if (target.soaked > 0) { // water carries the spark
    const surge = hasDuo(h, 'tempest_surge');
    dmg *= SOAK.taken * (surge ? 1 + SYNERGIES.tempest_surge.effect.soakedArcDmg : 1);
    if (surge) soak(target, stat(h, 'tidestone', 'soakTime'), stat(h, 'tidestone', 'soakSlow'));
  }
  hitUnit(s, target, dmg, h.team, h.i, 'relic');
  addFx(s, 'arc', target.x, target.y, 55, h.team);
}

function chainArc(s, origin, h, dmg, hit) {
  if (!hasDuo(h, 'chain_lightning')) return;
  const target = nextBounce(s, origin, h.team, 110, hit.map(hitKey));
  if (target) arcHit(s, target, h, dmg * SYNERGIES.chain_lightning.effect.chainDmg);
}

function arc(s, sh, struck) {
  const h = s.heroes[sh.owner], storm = hasDuo(h, 'stormfire');
  const dmg = sh.dmg * relicFlat(h, 'arc_coil', 0.55) * (storm ? 1.25 : 1);
  const hit = [struck];
  for (let n = 0; n < (storm ? 2 : 1); n++) {
    const target = nearestHostile(s, sh.team, struck.x, struck.y, 110, struck, hit[1]);
    if (!target) break;
    arcHit(s, target, h, dmg);
    hit.push(target);
  }
  if (hit.length > 1) chainArc(s, hit.at(-1), h, dmg, hit);
}

const hitKey = o => o.i == null ? o.id : -1 - o.i;
function nextBounce(s, origin, team, range, hits) {
  let target = null, best = Infinity;
  foesIn(s, team, origin, range, o => {
    if (hits.includes(hitKey(o))) return;
    const d = dist2(o.x, o.y, origin.x, origin.y);
    if ((d < best || d === best && nearerMid(o, target)) && visible(s, { team, x: origin.x, y: origin.y }, o, range)) {
      target = o;
      best = d;
    }
  });
  return target;
}

/** What a Thaw hero's own shot leaves on what it hits: Loom's lance soaks and shoves, Vesper's darts lay pollen that bursts at the third. */
function gunRider(s, h, o, sh) {
  const g = heroDef(h).gun;
  if (g.soak) {
    soak(o, g.soak.time);
    const v = Math.hypot(sh.vx, sh.vy);
    if (v && !ENEMIES[o.type]?.boss) nudge(s, o, sh.vx / v * g.push, sh.vy / v * g.push);
  }
  const P = g.pollen;
  if (!P) return;
  o.pollenTtl = P.time;
  if ((o.pollen = (o.pollen ?? 0) + 1) < P.stacks) return;
  o.pollen = o.pollenTtl = undefined;
  addFx(s, 'heal', o.x, o.y, P.r, h.team);
  for (const ally of s.heroes) if (ally.alive && ally.team === h.team && dist2(ally.x, ally.y, o.x, o.y) <= P.r ** 2) heal(s, h, ally, P.heal, true);
  foesIn(s, h.team, o, P.r, (foe) => hitUnit(s, foe, P.dmg, h.team, h.i, 'gun'));
}

/** What a Relic on the gun leaves on what the gun hits. */
function chillGun(h, o) {
  if (hasRelic(h, 'tidestone')) soak(o, stat(h, 'tidestone', 'soakTime'), stat(h, 'tidestone', 'soakSlow'));
  if (!hasRelic(h, 'cryo_core')) return;
  const key = o.i == null ? 'frost' : 'chill';
  o[key] = Math.max(o[key] ?? 0, stat(h, 'cryo_core', 'chillTime'));
}

function fireCone(s, h, g, dmg, arcVolley, rewind) {
  const c = Math.cos(h.aim), t = Math.sin(h.aim);
  const inside = o => {
    const dx = o.x - h.x, dy = o.y - h.y;
    return dx * c + dy * t >= Math.sqrt(dx * dx + dy * dy) * Math.cos(g.cone / 2);
  };
  const effect = addFx(s, 'flame', h.x, h.y, g.range, h.team);
  effect.aim = h.aim;
  effect.cone = g.cone;
  effect.ttl = 0.18;
  // Sweep the cone against units. The centre ray also scorches the first solid object.
  let centre, closest = Infinity;
  foesIn(s, h.team, h, g.range, (o, at = o) => {
    if (!inside(at)) return;
    const steps = Math.ceil(Math.hypot(at.x - h.x, at.y - h.y) / 12);
    for (let i = 1; i <= steps; i++) {
      const x = h.x + (at.x - h.x) * i / steps, y = h.y + (at.y - h.y) * i / steps;
      const st = structAt(s, cellOf(x), cellOf(y));
      if (pillar(s, x, y) || s.pvp !== false && blocks(st) && st.team !== h.team) return; // as in shotHit
    }
    chillGun(h, o);
    ignite(o, h);
    hitUnit(s, o, dmg, h.team, h.i, 'gun');
    const d = dist2(h.x, h.y, o.x, o.y);
    if (d < closest || d === closest && nearerMid(o, centre)) {
      closest = d;
      centre = o;
    }
  }, rewind);
  if (centre && arcVolley) arc(s, { owner: h.i, team: h.team, dmg }, centre);
  if (centre && hasRelic(h, 'ricochet')) {
    const target = nextBounce(s, centre, h.team, stat(h, 'ricochet', 'bounceRange'), [hitKey(centre)]);
    if (target) hitUnit(s, target, dmg * stat(h, 'ricochet', 'bounceDmg'), h.team, h.i, 'relic');
  }
  for (let d = 0; d <= g.range; d += 10) {
    const hit = shotHit(s, { x: h.x + d * c, y: h.y + d * t, team: h.team });
    if (!hit || hit.e || hit.h) continue;
    if (hit.st) hurtStruct(s, hit.st, dmg, h.i);
    if (hit.ember != null) hurtEmber(s, hit.ember, dmg * EMBER_ARMOR, h.team, h.i);
    if (hit.convoy) hurtConvoy(s, dmg, h.team, h.i);
    if (hit.turret) hurtFlank(s, hit, dmg, h.team, h.i);
    if (hit.decoy) hitZone(s, hit.decoy, dmg);
    break;
  }
}

// Pierces preserve heading. Ricochets turn towards the nearest unhit unit and still collide in flight.
function continueShot(s, sh, struck, h) {
  if (!sh.rail && !sh.pierce && !sh.bounces && !sh.ricochet) return false;
  if (sh.hitId != null) (sh.hits ??= []).push(sh.hitId);
  sh.hitId = hitKey(struck);
  if (sh.rail) {
    sh.dmg *= heroDef(h).gun.pierceMult ?? 1; // a Harpoonist's bolt loses nothing
    if (!--sh.rail) sh.rail = undefined;
    return true;
  }
  if (sh.pierce) {
    sh.dmg *= sh.pierce;
    sh.pierce = undefined;
    return true;
  }
  const g = heroDef(h).gun;
  const range = sh.bounces ? g.bounceRange : stat(h, 'ricochet', 'bounceRange');
  const target = nextBounce(s, struck, sh.team, range, [...(sh.hits ?? []), sh.hitId]);
  if (!target) return false;
  const speed = Math.hypot(sh.vx, sh.vy) || g.speed, aim = Math.atan2(target.y - sh.y, target.x - sh.x);
  sh.vx = speed * Math.cos(aim);
  sh.vy = speed * Math.sin(aim);
  sh.ttl = (range + 40) / speed;
  sh.rewind = undefined; // the shot picked this target itself, from where things stand now: nobody aimed it
  if (sh.bounces) {
    sh.dmg *= g.bounceMult;
    if (!--sh.bounces) sh.bounces = undefined;
  } else {
    sh.dmg *= stat(h, 'ricochet', 'bounceDmg');
    sh.source = 'relic';
    sh.ricochet = undefined;
  }
  return true;
}

function reflect(s, sh, x, y) {
  for (const z of s.zones) {
    if (z.kind !== 'dome' || z.team === sh.team || (sh.team >= 0 && s.pvp === false)) continue;
    if (dist2(z.x, z.y, x, y) <= z.r ** 2 || dist2(z.x, z.y, sh.x, sh.y) > z.r ** 2) continue;
    sh.vx *= -1;
    sh.vy *= -1;
    sh.dmg *= HEROES.bramble.r.reflect;
    sh.team = z.team;
    sh.owner = z.owner;
    sh.source = 'ability';
    sh.rewind = undefined; // it is the dome's shot now
    sh.ttl = Math.max(sh.ttl, 0.8);
    sh.arc = undefined;
    sh.rail = undefined;
    sh.bounces = undefined;
    sh.ricochet = undefined;
    sh.pierce = undefined;
    sh.hitId = undefined;
    sh.hits = undefined;
    addFx(s, 'reflect', sh.x, sh.y, 30, z.team);
    break;
  }
}

function updateShots(s, dt) {
  for (const sh of s.shots) {
    const x = sh.x, y = sh.y;
    sh.x += sh.vx * dt;
    sh.y += sh.vy * dt;
    sh.ttl -= dt;
    if (sh.ttl <= 0 || !inArena(sh.x, sh.y)) {
      sh.dead = true;
      continue;
    }
    if (s.zones) reflect(s, sh, x, y);
    const hit = shotHit(s, sh);
    if (!hit) continue;
    const h = s.heroes[sh.owner], ult = h?.ult;
    if (hit.st) hurtStruct(s, hit.st, sh.dmg * (sh.team < 0 ? eclipsed(s, 'structDmg') : 1), sh.owner, sh.team, sh.source);
    else if (hit.turret) hurtFlank(s, hit, sh.dmg, sh.team, sh.owner);
    else if (hit.convoy) hurtConvoy(s, sh.dmg, sh.team, sh.owner);
    else if (hit.decoy) hitZone(s, hit.decoy, sh.dmg);
    else if (hit.ember != null) hurtEmber(s, hit.ember, sh.dmg * (sh.team >= 0 ? EMBER_ARMOR : 1), sh.team, sh.owner, sh.source);
    else if (hit.e || hit.h) {
      const o = hit.e ?? hit.h;
      if (o.rings && ringSoak(s, o, sh)) {
        sh.dead = true;
        continue;
      }
      if (!sh.source) chillGun(h, o);
      let dmg = sh.shatter && (o.frost || o.chill) ? sh.dmg * sh.shatter : sh.dmg;
      if (hit.e && o.aim !== undefined && plated(o, sh)) dmg *= 1 - ENEMIES[o.type].frontalDR;
      if (hit.e) hurtEnemy(s, o, dmg, sh.team, sh.owner, sh.source);
      else hurtHero(s, o, dmg, sh.team, sh.owner, sh.chill, sh.source);
      if (h && !sh.source && !o.dead && o.alive !== false) gunRider(s, h, o, sh);
      if (sh.arc) {
        arc(s, sh, o);
        sh.arc = undefined;
      }
      if (continueShot(s, sh, o, h)) continue;
    }
    if (sh.source === 'ability') h.ult = ult; // only a Thorn Dome sends one back: as with Supernova, an Ultimate does not pay for the next
    sh.dead = true;
  }
}

// ---------------------------------------------------------------- day, night, outcome

function objective(s) {
  if (!s.citadel) return { x: ARENA.x, y: ARENA.y };
  const em = s.teams[0].ember;
  return { x: em.x + Math.cos(FACING[0]) * 440, y: em.y + Math.sin(FACING[0]) * 440 };
}

/**
 * Fair pickings: every wreck is laid out three times, once per Ember, at the same distance
 * and the same bearing relative to mid-map. The further out, the richer; three rich
 * wrecks sit in the contested middle.
 */
function spawnWrecks(s) {
  s.wrecks = [];
  const roll = s.daily ? { seed: (s.mapSeed + Math.imul(s.wave + 1, 0x9e3779b1)) | 0 } : s; // a Daily Run's are the same for everybody, whatever else the match has drawn
  const inWorld = (p) => inArena(p.x, p.y, 100) && !pillar(s, p.x, p.y);
  if (s.citadel) {
    const em = s.teams[0].ember, mid = objective(s);
    const clearSpot = (x, y) => {
      if (inWorld({ x, y })) return { x, y };
      for (let rad = CELL; rad <= CELL * 4; rad += CELL) {
        for (let k = 0; k < 8; k++) {
          const ang = (k / 8) * Math.PI * 2;
          const pt = { x: x + Math.cos(ang) * rad, y: y + Math.sin(ang) * rad };
          if (inWorld(pt)) return pt;
        }
      }
      return { x, y };
    };
    for (let i = 0; i < WRECKS_PER_TEAM; i++) {
      const a = (i + 0.2 + rand(roll) * 0.6) * Math.PI / WRECKS_PER_TEAM;
      const r = 220 + rand(roll) * (Math.cos(a) < 0 ? 150 : 580);
      for (const side of [-1, 1]) {
        const pt = clearSpot(em.x + side * Math.sin(a) * r, em.y + Math.cos(a) * r);
        s.wrecks.push({ id: s.nextId++, x: pt.x, y: pt.y, scrap: Math.round(8 + r / 60), drop: undefined, dead: undefined });
      }
    }
    for (const side of [-1, 1]) {
      const pt = clearSpot(mid.x + side * 120, mid.y);
      s.wrecks.push({ id: s.nextId++, x: pt.x, y: pt.y, scrap: 40, drop: undefined, dead: undefined });
    }
    return;
  }
  for (let tries = 0; s.wrecks.length < WRECKS_PER_TEAM * 3 && tries < 500; tries++) {
    const r = Math.sqrt(220 ** 2 + rand(roll) * (900 ** 2 - 220 ** 2)), a = rand(roll) * Math.PI * 2;
    const trio = TEAMS.map((T, k) => ({ x: T.x + Math.cos(FACING[k] + a) * r, y: T.y + Math.sin(FACING[k] + a) * r }));
    if (!trio.every(inWorld)) continue;
    for (const p of trio) s.wrecks.push({ id: s.nextId++, ...p, scrap: Math.round(8 + r / 60), drop: undefined, dead: undefined });
  }
  FACING.forEach((f) => s.wrecks.push({ id: s.nextId++, x: ARENA.x - Math.cos(f) * 120, y: ARENA.y - Math.sin(f) * 120, scrap: 40, drop: undefined, dead: undefined }));
}

function twinMoon(s, list) {
  // Queue the pair together without replacing a fifth-night boss.
  for (let n = 0; n < ECLIPSES.twin_moon.minibosses; n++) list.push('mini');
}

function upcomingEclipse(s, wave) {
  if (hasVow(s, 'ash')) return 'ash_storm';
  const due = s.stake >= 3 ? wave % 2 === 0 : wave % 3 === 0 || (s.endless && wave >= 12 && wave % 2 === 0);
  if (!due) return null;
  if (ECLIPSE_IDS.includes(s.onlyEclipse)) return s.onlyEclipse;
  // The same independent draw at dawn and dusk lets Solar Flare affect its preceding day.
  const ids = ECLIPSE_IDS.filter(id => id !== s.lastEclipse && !(s.campaign?.canonLock && id in THAW_ECLIPSES));
  const rng = { seed: Math.imul(s.mapSeed, 0x9e3779b9) ^ wave };
  return ids[Math.floor(rand(rng) * ids.length)];
}

function solarPulse(s, elapsed, dt) {
  const { every, windup, r } = ECLIPSES.solar_flare;
  if (elapsed < every || Math.floor(elapsed / every) === Math.floor((elapsed - dt) / every)) return;
  for (const T of s.teams) {
    if (!T.alive) continue;
    const target = nearest(s.heroes, ARENA.x, ARENA.y, Infinity, h => h.alive && s.teams[h.team] === T);
    if (target) zone(s, 'solar', { team: -1 }, target.x, target.y, windup, { r });
  }
}

/** Shroud Fall: every so often at night a piece of the Shroud comes down near one hero of each standing team, with a warning on the ground first. */
function shroudFall(s, dt) {
  const E = ECLIPSES.shroud_fall, elapsed = s.t - s.dusk;
  if (elapsed < E.every || Math.floor(elapsed / E.every) === Math.floor((elapsed - dt) / E.every)) return;
  s.teams.forEach((T, team) => {
    const squad = s.heroes.filter((h) => h.alive && h.team === team);
    if (!T.alive || !squad.length) return;
    const h = squad[Math.floor(rand(s) * squad.length)], a = rand(s) * 2 * Math.PI, d = Math.sqrt(rand(s)) * SHROUD_SCATTER;
    zone(s, 'shroud_meteor', { team: -1 }, h.x + Math.cos(a) * d, h.y + Math.sin(a) * d, E.windup, { r: E.r, windup: E.windup });
  });
}
const SHROUD_SCATTER = 120; // how far from the hero it is aimed at a piece may land

function shroudImpact(s, z) {
  const E = ECLIPSES.shroud_fall;
  for (const o of s.heroes) if (o.alive && dist2(o.x, o.y, z.x, z.y) <= z.r ** 2) hurtHero(s, o, E.dmg, -1, -1);
  for (let k = s.structs.length - 1; k >= 0; k--) {
    const st = s.structs[k];
    if (dist2(st.x, st.y, z.x, z.y) <= z.r ** 2) hurtStruct(s, st, E.dmg * eclipsed(s, 'structDmg'), -1);
  }
  addFx(s, 'shroud_meteor', z.x, z.y, z.r, -1);
  layDrop(s, z.x, z.y, E.scrapDrop);
  if (rand(s) < E.tearChance) tear(s, z.x, z.y);
}

/** A Tear: a gem left where the Shroud or the barge opened the ground. */
function tear(s, x, y) {
  s.pickups.push({ id: s.nextId++, kind: COMMON_PICKUPS[Math.floor(rand(s) * COMMON_PICKUPS.length)], x, y, ttl: PICKUP_TTL });
}

/** King Tide: the water's edge shown coming in, a roller every few seconds. Its rules are numbers, which wade() and scrapMult() read. */
function tideRoll(s, dt) {
  const elapsed = s.t - s.dusk;
  if (Math.floor(elapsed / 6) !== Math.floor((elapsed - dt) / 6)) addFx(s, 'tide_surge', ARENA.x, ARENA.y, ARENA.r, -1).ttl = 1.5;
}

/** risen: a mission's own short list of specialists in place of all of them (none, for the first book). */
function pack(wave, boss, breakers = 1, size = 1, night = wave, risen = undefined) {
  const list = [];
  const add = (type, n) => {
    for (let k = 0; k < Math.round(n * size); k++) list.push(type);
  };
  add('skitter', Math.round(6 + 4 * wave)); // wave may be a fraction in endless mode
  add('spitter', Math.round(Math.max(0, 3 * (wave - 1))));
  add('breaker', Math.round(Math.max(0, 2 * (wave - 2))) * breakers);
  // Trade a few light slots for specialists. Preserve Iron Tide's Breaker count and wave cadence.
  // The Thaw's three join the four from the night each first walks (its minWave).
  const specials = risen ?? ['leech', 'sapper', 'hexer', 'burrower', ...THAW_SPECIALISTS.filter((id) => night >= ENEMIES[id].minWave)];
  const types = risen ? risen.length : night >= 4 ? specials.length : night >= 3 ? 3 : night >= 2 ? 1 : 0;
  const light = list.indexOf('breaker') < 0 ? list.length : list.indexOf('breaker');
  const count = Math.min(light, Math.round(types * size));
  for (let i = 0; i < count; i++) list[Math.floor((i + 0.5) * light / count)] = specials[i % types];
  if (boss) list.push(boss);
  return list;
}

export function startNight(s) {
  s.phase = 'night';
  s.wave++;
  s.timer = 0;
  if (s.core) { // a capture half done or more is not thrown away by the dusk: the team in the lead, if the progress is its own, is paid in part
    const c = s.core, D = CORE_DEF, { lead } = coreContestants(s);
    if (lead >= 0 && lead === c.team && c.prog >= D.captureTime * D.dusk) payCore(s, lead, D.dusk);
  }
  s.core = null; // nobody took it in time
  s.shrine = null;
  s.solar = undefined;
  if (s.zones) for (const z of s.zones) if (z.kind === 'solar') z.ttl = 0; // a strike still on its way ends with the day
  if (s.convoy) retireConvoy(s);
  if (s.march) marchDusk(s);
  const eclipse = (s.sandbox && s.eclipse) || upcomingEclipse(s, s.wave); // one set by day in the sandbox is tonight's
  if (eclipse) s.eclipse = s.lastEclipse = eclipse;
  if (s.eclipse === 'phantom_fog') spawnAmbientLore(s, 'fog', 2);
  s.dusk = s.t;
  const told = s.campaign && campaignBoss(s);
  const boss = s.expedition ? (s.wave === s.expedition.last ? s.expedition.tyrant : null) : s.wave % 5 !== 0 ? null : told === undefined ? bossForWave(s.wave) : told;
  const list = pack(level(s), boss, eclipsed(s, 'breakers'), (s.citadel ? 1.3 : s.march ? MARCH.tide.size : 1) * s.waveScale, s.wave, s.campaign?.canonLock ? campaignRisen(s) : undefined);
  hook(s, 'pack', list);
  const gap = Math.min(0.45, 16 / list.length);
  const extra = s.stake >= 1 && s.wave >= 2;
  const count = (s.wave >= 10 ? 3 : s.wave >= 6 ? 2 : s.wave >= 3 || extra ? 1 : 0) + Number(extra) + runSum(s, 'elites');
  // Space the elite slots through the pack so later waves include ranged and heavy elites.
  const slots = new Set(Array.from({ length: count }, (_, i) => Math.floor((i + 0.5) * list.length / count)));
  const elites = s.campaign?.era === '187D' ? ELITE_IDS.filter((id) => id !== 'frost') : ELITE_IDS;
  list.forEach((type, k) => {
    s.teams.forEach((T, team) => {
      if (!T.alive) return;
      const sp = { type, team, at: s.t + 1 + k * gap };
      if (type === 'mini') {
        sp.mini = true;
        sp.type = 'colossus';
        sp.at = s.t + 1 + (list.length - ECLIPSES.twin_moon.minibosses) * gap;
      }
      // Spread spawns randomly within each 120° flank sector around the centre-facing bearing so all approaches stay on land.
      if (s.citadel) sp.angle = FACING[0] + (k % 3) * (2 * Math.PI / 3) + (rand(s) - 0.5) * (2 * Math.PI / 3);
      if (!ENEMIES[sp.type].boss && slots.has(k)) sp.elite = elites[Math.floor(rand(s) * elites.length)];
      s.spawn.push(sp);
    });
  });
}

export function startDay(s) {
  s.phase = 'day';
  for (const T of s.teams) T.coreBuff = 0;
  s.timer = s.dayLength;
  s.hazards = undefined;
  s.dusk = undefined;
  s.convoySpawned = undefined;
  s.loreSpawned = undefined;
  if (upcomingEclipse(s, s.wave + 1) === 'solar_flare') s.solar = true;
  else s.solar = undefined;
  s.eclipse = null;
  if (s.zones) for (const z of s.zones) if (z.kind === 'living_grove') z.ttl = 0; // a grove lasts the day and the night it was grown in
  s.coreSpawned = false;
  s.shrineSpawned = false;
  if (s.expedition) s.teams[0].ember.hp = Math.min(s.teams[0].ember.max, s.teams[0].ember.hp + runSum(s, 'dawnMend'));
  if (s.wave >= 1) {
    for (const h of s.heroes) {
      if (s.teams[h.team].alive) dealDraft(s, h);
    }
  }
  for (const st of s.structs) {
    const repair = (s.stake >= 2 ? 0.5 : 1) * (st.type === 'spikes' ? 0.5 : 1);
    st.hp = Math.min(st.max, st.hp + st.max * repair);
  }
  spawnWrecks(s);
  if (s.march) marchDawn(s);
  const crate = s.campaign && holdEffect(s, s.campaign.team, 'crate');
  if (crate) lowerCrate(s, s.campaign.team, crate); // after the wrecks, which clear the ground of yesterday's
}

/**
 * Who is in the Core's ring: `n`, the living heroes each standing team has there; `teams`, how many teams that is; and
 * `lead`, the team with more heroes there than any other (-1: nobody is there, or the most are tied). The one test of
 * presence: updateCore decides by it and the client colours the ring by it.
 */
export function coreContestants(s) {
  return contestants(s, s.core, CORE_DEF.radius);
}

export function contestants(s, c, radius) {
  const r2 = radius * radius;
  const n = [0, 0, 0];
  for (const h of s.heroes) {
    if (h.alive && s.teams[h.team].alive && dist2(h.x, h.y, c.x, c.y) <= r2) n[h.team]++;
  }
  let teams = 0, top = 0, lead = -1;
  for (let k = 0; k < n.length; k++) {
    const v = n[k];
    if (v > 0) teams++;
    if (v > top) {
      top = v;
      lead = k;
    } else if (v === top) lead = -1;
  }
  return { n, teams, lead };
}

/** Pay team k for the Core and take it away: all of it for a capture, `share` of it (and no Rush) for one cut short by the dusk. */
function payCore(s, k, share = 1) {
  const D = CORE_DEF, T = s.teams[k];
  if (share === 1) T.coreBuff = 1;
  T.scrap += Math.round(D.scrapReward * share);
  T.ember.hp = Math.min(T.ember.max, T.ember.hp + Math.round(D.emberHeal * share));
  for (const h of s.heroes) if (h.alive && h.team === k) Object.assign(h, { ult: Math.min(100, h.ult + D.ultGrant * share), rush: share < 1 ? h.rush : Math.max(h.rush, D.rush) });
  addFx(s, 'capture', s.core.x, s.core.y, D.radius, k);
  if (share === 1) spawnLore(s, s.core.x, s.core.y, 'core');
  s.core = null;
}

function channel(c, dt, { teams, lead }) {
  const D = CORE_DEF;
  if (lead < 0) { // a tie holds what is in it where it is; with nobody there it drains away
    if (teams) return;
    c.prog = Math.max(0, c.prog - D.decayRate * dt);
    if (!c.prog) c.team = -1;
    return;
  }
  // The team with the most heroes there has it: alone at full pace, outnumbering a rival at the contested pace.
  const k = lead, fought = teams > 1;
  if (c.team !== k && c.prog > 0) return void (c.prog = Math.max(0, c.prog - (fought ? D.contestedRundown : 1) * dt)); // a rival's progress is run down first
  c.team = k;
  c.prog += (fought ? D.contestedRate : 1) * dt;
  return k;
}

function updateCore(s, dt) {
  const k = channel(s.core, dt, coreContestants(s));
  if (k !== undefined && s.core.prog >= CORE_DEF.captureTime) payCore(s, k);
}

const GROVE_TTL = 3600; // a Living Grove is ended by the next dawn (startDay), not by its clock

function updateShrine(s, dt) {
  const sh = s.shrine, D = SHRINE_DEF, ring = contestants(s, sh, D.radius);
  if (ring.teams > 1) return; // only an uncontested team may channel a shrine
  const k = channel(sh, dt, ring);
  if (k === undefined || sh.prog + 1e-9 < D.channelTime) return;
  const T = s.teams[k], h = nearest(s.heroes, sh.x, sh.y, Infinity, (o) => o.alive && o.team === k && dist2(sh.x, sh.y, o.x, o.y) <= D.radius ** 2);
  if (sh.kind === 'merchant_anvil') {
    const offers = ['empower', 'draft', 'repair'];
    const quote = offers.map(id => evaluateMerchantOffer(id, T, h)).find(o => o.ok);
    if (!quote) {
      sh.prog = D.channelTime;
      return;
    }
    T.scrap = quote.remaining;
    if (quote.reward.heal) T.ember.hp += quote.reward.heal;
    else if (quote.reward.draftCap) dealDraft(s, h, quote.reward.draftCap);
    else empowerRelic(s, h);
  } else if (sh.kind === 'blood_altar') {
    spawnRing(s, sh, k, 'skitter', 5, 110, true);
    T.ember.hp = Math.max(1, T.ember.hp - Math.round(T.ember.max * D.emberDrain));
    T.scrap += D.scrapReward;
    for (const o of s.heroes) if (o.alive && o.team === k) o.ult = Math.min(100, o.ult + D.ultGrant);
    dealDraft(s, h, 8);
  } else if (sh.kind === 'root_shrine') {
    const R = SHRINES.root_shrine;
    if (T.scrap < R.cost) { // as with the Merchant's Anvil: hold, and ask again when the team can pay
      sh.prog = D.channelTime;
      return;
    }
    T.scrap -= R.cost;
    zone(s, 'living_grove', { team: k }, T.ember.x, T.ember.y, GROVE_TTL, { r: R.groveR });
    if (!empowerRelic(s, h)) dealDraft(s, h, 8);
    addFx(s, 'grove_bloom', T.ember.x, T.ember.y, R.groveR, k);
  } else if (sh.kind === 'barge_beacon') {
    const B = SHRINES.barge_beacon;
    for (let i = 0; i < B.drops; i++) {
      const a = FACING[k] + i * 2 * Math.PI / B.drops;
      layDrop(s, sh.x + Math.cos(a) * 70, sh.y + Math.sin(a) * 70, SCRAP_DROP.maxScrap);
    }
    tear(s, sh.x, sh.y);
    spawnRing(s, sh, k, 'skitter', 5, 110, true); // the foghorn is heard
    addFx(s, 'foghorn', sh.x, sh.y, ARENA.r, k);
  } else {
    spawnRing(s, sh, k, 'breaker', 3, 140, true);
    if (!empowerRelic(s, h)) dealDraft(s, h, 8);
    // Choose from the original tiers so the same structure cannot be promoted twice.
    const finished = s.structs.filter((st) => st.team === k && !(st.ttl > 0) && !(st.wait > 0));
    const basic = finished.filter((st) => (st.tier ?? 1) === 1);
    const upgraded = finished.filter((st) => st.tier === 2);
    for (let i = 0; i < 2 && (basic.length || upgraded.length); i++) {
      const pool = basic.length ? basic : upgraded;
      const [st] = pool.splice(Math.floor(rand(s) * pool.length), 1);
      const baseHp = st.max / tier(st);
      st.tier = (st.tier ?? 1) + 1;
      if (st.by !== undefined) st.by = -1; // the altar's work, nobody's order
      st.hp = st.max = baseHp * tier(st) * (st.tier === 3 ? trio(h, s).tier3HpMult ?? 1 : 1); // as tryBuild does
    }
  }
  addFx(s, 'shrine', sh.x, sh.y, D.radius, k);
  spawnLore(s, sh.x, sh.y, 'shrine', sh.kind);
  s.shrine = null;
}

function spawnConvoy(s, x = CONVOY_DEF.route[0].x, y = CONVOY_DEF.route[0].y) {
  if (s.convoy) retireConvoy(s);
  const def = CONVOY_DEF;
  const c = s.convoy = { id: s.nextId++, x, y, age: 0, hp: def.hp, max: def.hp, ttl: def.ttl };
  s.convoySpawned = true;
  if (x !== def.route[0].x || y !== def.route[0].y) c.start = { x, y };
  let n = 0;
  for (const { type, count } of def.escorts) for (let i = 0; i < count; i++) {
    const angle = n++ * 2 * Math.PI / 6;
    const e = spawnEnemy(s, type, nearestEmber(s, x, y), x + 80 * Math.cos(angle), y + 80 * Math.sin(angle));
    e.escort = true;
  }
  addFx(s, 'convoy', x, y, 70, -1);
}

function retireConvoy(s) {
  s.convoy = undefined;
  for (const e of s.enemies) if (e.escort) e.dead = true;
}

function hurtConvoy(s, dmg, team, owner) {
  const c = s.convoy, h = s.heroes[owner];
  dmg *= h?.damageDealtMult ?? 1;
  credit(s, owner, Math.min(c.hp, dmg), team);
  if ((c.hp -= dmg) > 0) return;
  s.teams[team].scrap += CONVOY_DEF.scrapReward;
  const recipient = h ?? nearest(s.heroes, c.x, c.y, Infinity, o => o.team === team && !o.out);
  if (recipient && CONVOY_DEF.relicChest) dealDraft(s, recipient, 8);
  addFx(s, 'convoy', c.x, c.y, 100, team);
  spawnLore(s, c.x, c.y, 'convoy');
  retireConvoy(s);
}

function updateConvoy(s, dt) {
  const c = s.convoy;
  c.age += dt;
  c.ttl -= dt;
  const point = convoyPosition(c.age);
  if (!point) return retireConvoy(s);
  const mix = c.start ? Math.max(0, 1 - c.age / 5) : 0;
  c.x = point.x + ((c.start?.x ?? point.x) - point.x) * mix;
  c.y = point.y + ((c.start?.y ?? point.y) - point.y) * mix;
  c.aim = point.angle;
}

function updateTerrain(s, dt) {
  const map = mapTerrain(s);
  // Recover elapsed night time from one timestamp, including after JSON replay.
  if (s.phase === 'night' && (s.map === 'caldera' || s.map === 'barge')) {
    const elapsed = s.t - s.dusk - dt;
    if (elapsed <= 1e-8) delete map.hazards.elapsed;
    else map.hazards.elapsed = elapsed;
  }
  const view = { mapState: map, phase: s.phase, heroes: s.heroes, enemies: s.enemies };
  stepMapHazards(view, dt, {
    onGroveHealHero: (h, amount) => heal(s, h, h, amount, false),
    onHazardDamageHero: (h, dmg) => hurtHero(s, h, dmg, -1, -1),
    onHazardDamageEnemy: (e, dmg) => hurtEnemy(s, e, dmg, -1, -1),
    onCraneCrate: (pad) => layDrop(s, pad.x, pad.y, MAPS.barge.craneScrap, MAPS.barge.craneScrap),
    onFissureHealHero: (h, amount) => heal(s, h, h, amount, false),
    onCrystalPulse: (crystal) => crystalPulse(s, crystal, dt),
    onFx: (kind, x, y, r, ttl) => {
      addFx(s, kind === 'ventEruption' ? 'eruption' : kind, x, y, r, -1).ttl = ttl;
    },
  });
  if (view.hazards) s.hazards = view.hazards;
  else if (s.hazards) s.hazards = undefined;
  if (view.tideLevel !== undefined) s.tideLevel = view.tideLevel;
}

const CRYSTAL = { every: 8, shield: 15, shieldTime: 8, heal: 10 };
/** A Hearthvein crystal answers a finished structure built beside it: at night it pulses, mending and shielding that team's heroes near it. */
function crystalPulse(s, crystal, dt) {
  const elapsed = s.t - s.dusk, range = MAPS.hearthvein.crystalRange;
  if (s.phase !== 'night' || elapsed < CRYSTAL.every || Math.floor(elapsed / CRYSTAL.every) === Math.floor((elapsed - dt) / CRYSTAL.every)) return;
  const near = (o) => dist2(o.x, o.y, crystal.x, crystal.y) <= range * range;
  s.teams.forEach((T, team) => {
    if (!T.alive || !s.structs.some((st) => st.team === team && !(st.wait > 0) && !(st.ttl > 0) && near(st))) return;
    for (const h of s.heroes) if (h.alive && h.team === team && near(h)) {
      overshield(h, CRYSTAL.shield, CRYSTAL.shieldTime);
      h.hp = Math.min(h.max, h.hp + CRYSTAL.heal);
    }
    addFx(s, 'crystal_pulse', crystal.x, crystal.y, range, team);
  });
}

function dropScrap(s) {
  const D = SCRAP_DROP;
  let retire = -1;
  if (s.wrecks.filter((w) => w.drop).length >= D.maxActive) {
    retire = s.wrecks.findIndex((w) => w.drop && !s.heroes.some((h) => h.alive && h.scavId === w.id));
    if (retire < 0) return;
  } else if (s.wrecks.length >= D.maxWrecks) return;
  for (let tries = 0; tries < 24; tries++) {
    const a = rand(s) * 2 * Math.PI, r = Math.sqrt(rand(s)) * (ARENA.r - 120);
    const x = ARENA.x + Math.cos(a) * r, y = ARENA.y + Math.sin(a) * r;
    if (pillar(s, x, y) || blocks(structAt(s, cellOf(x), cellOf(y)))) continue;
    let nearest = Infinity;
    s.teams.forEach((T, k) => {
      if (!T.alive) return;
      const em = emberOf(s, k);
      nearest = Math.min(nearest, dist2(x, y, em.x, em.y));
    });
    if (nearest < D.minEmberDist ** 2) continue;
    const scale = clamp((Math.sqrt(nearest) - D.minEmberDist) / (ARENA.r - D.minEmberDist), 0, 1);
    const scrap = Math.round(D.minScrap + scale * (D.maxScrap - D.minScrap));
    if (retire >= 0) s.wrecks.splice(retire, 1);
    s.wrecks.push({ id: s.nextId++, x, y, scrap, drop: true, dead: undefined });
    addFx(s, 'scrapdrop', x, y, 42, -1);
    return;
  }
}

function lorePoint(s, x, y) {
  const point = { x, y };
  keepIn(point, 24);
  if (!pillar(s, point.x, point.y)) return point;
  const start = loreHash(s.mapSeed, s.nextId) * 2 * Math.PI;
  for (let r = CELL / 2; r <= 4 * CELL; r += CELL / 2) {
    for (let i = 0; i < 16; i++) {
      const a = start + i * Math.PI / 8;
      const nx = point.x + r * Math.cos(a), ny = point.y + r * Math.sin(a);
      if (inArena(nx, ny, 24) && !pillar(s, nx, ny)) return { x: nx, y: ny };
    }
  }
  return { x: ARENA.x, y: ARENA.y }; // The Core clearing is always open.
}

function spawnLore(s, x, y, src, ref) {
  if (s.campaign) return; // a mission has its own Salvage Records
  const point = lorePoint(s, x, y);
  s.lore ??= [];
  while (s.lore.length >= LORE_FRAGMENT_DEF.maxActive) s.lore.shift();
  s.lore.push({ id: s.nextId++, ...point, src, ttl: LORE_FRAGMENT_DEF.ttl, ...(ref && { ref }) });
}

function spawnAmbientLore(s, src, count, ref) {
  // Give each wave and source its own sequence of angle/radius pairs.
  const attempts = 64;
  const base = (s.wave * LORE_FRAGMENT_SOURCES.length + LORE_FRAGMENT_SOURCES.indexOf(src)) * attempts * 2;
  for (let i = 0; i < attempts && count > 0; i++) {
    const a = loreHash(s.mapSeed, base + 2 * i) * 2 * Math.PI;
    const r = Math.sqrt(loreHash(s.mapSeed, base + 2 * i + 1)) * (ARENA.r - 120);
    const x = ARENA.x + r * Math.cos(a), y = ARENA.y + r * Math.sin(a);
    if (pillar(s, x, y) || blocks(structAt(s, cellOf(x), cellOf(y)))) continue;
    if (nearLivingEmber(s, x, y, LORE_FRAGMENT_DEF.minEmberDist, -1)) continue;
    spawnLore(s, x, y, src, ref);
    count--;
  }
}

// Power-ups and fragments move alike, but only fragments respond to Scrap Magnet.
function pullPickup(s, p, dt, lore = false) {
  p.ttl -= dt;
  if (p.ttl <= 0) return null;
  const radius = lore ? LORE_FRAGMENT_DEF.magnetR : PICKUP_MAGNET_R;
  let h = null, best = Infinity;
  for (const o of s.heroes) {
    if (!o.alive) continue;
    const d = dist2(o.x, o.y, p.x, p.y);
    if (d > best || d === best && h && !nearerMid(o, h)) continue;
    const reach = radius + (hasRelic(o, 'swiftstep') ? relicFlat(o, 'swiftstep', 50) : 0)
      + (lore ? stat(o, 'scrap_magnet', 'scrapReach') : 0);
    if (d <= reach ** 2) {
      h = o;
      best = d;
    }
  }
  if (!h) return null;
  const pull = Math.min(1, 240 * dt / (Math.sqrt(best) || 1));
  p.x += (h.x - p.x) * pull;
  p.y += (h.y - p.y) * pull;
  if (dist2(h.x, h.y, p.x, p.y) >= (lore ? LORE_FRAGMENT_DEF.pickupR ** 2 : PICKUP_R2)) return null;
  p.ttl = 0;
  return h;
}

function compact(list, keep) {
  let w = 0;
  for (let r = 0; r < list.length; r++) {
    if (keep(list[r])) {
      if (w !== r) list[w] = list[r];
      w++;
    }
  }
  list.length = w;
}
const alive = (o) => !o.dead;
const hasTtl = (o) => o.ttl > 0;

/** Advance the match by dt seconds. inputs[i] is hero i's input (see README); missing means idle. */
export function step(s, inputs, dt = 1 / 60) {
  if (s.phase === 'over') return s;
  inputs ||= IDLE;
  if (s.campaign && campaignBegin(s, inputs, dt)) return s; // a cutscene: the match stands still
  if (s.trail) recordPositions(s);
  s.t += dt;
  if (s.phase === 'day') {
    s.timer -= dt;
    // skipDay: the players voted the day away. The server alone sets it, on every seated hero's input.
    if (s.timer <= 0 || s.heroes.some((h) => inputs[h.i]?.skipDay === true)) startNight(s);
    else if (s.march) { /* the Cradle is the day's prize: no Core and no shrine */ }
    else if (s.wave >= 1 && s.wave % 2 === 1 && !s.coreSpawned && s.dayLength - s.timer >= CORE_DEF.spawnDelay) {
      s.core = { ...objective(s), team: -1, prog: 0 };
      s.coreSpawned = true;
    } else if (s.wave >= 2 && s.wave % 2 === 0 && !s.shrineSpawned && s.dayLength - s.timer + 1e-9 >= SHRINE_DEF.spawnDelay) {
      const kinds = s.campaign?.canonLock ? SHRINE_IDS.filter((id) => !(id in THAW_SHRINES)) : SHRINE_IDS;
      const kind = kinds[Math.floor(rand(s) * kinds.length)];
      s.shrine = { kind, ...objective(s), team: -1, prog: 0 };
      s.shrineSpawned = true;
    }
  } else {
    s.dusk ??= s.t - dt; // a night that began outside startNight (a test, a scenario) still has a clock
    hook(s, 'night', dt);
    while (s.spawn.length && s.spawn[0].at <= s.t) {
      const sp = s.spawn.shift(), pt = spawnPoint(s, sp.team, sp.type, sp.angle ?? null);
      const e = spawnEnemy(s, sp.type, sp.team, pt.x, pt.y, sp.elite);
      if (sp.mini) {
        e.mini = true;
        const ratio = ECLIPSES.twin_moon.bossHp;
        e.hp = e.max = Math.round(e.max * ratio);
        if (e.shield) e.shield = Math.round(e.shield * ratio);
      }
    }
  }

  if (s.phase === 'day') {
    const elapsed = s.dayLength - s.timer;
    if (!s.campaign && !s.loreSpawned && elapsed + 1e-9 >= LORE_FRAGMENT_DEF.spawnDelay) {
      spawnAmbientLore(s, 'map', 1, s.map);
      s.loreSpawned = true;
    }
    if (isSolar(s)) ECLIPSE_HOOKS.solar_flare.day(s, elapsed, dt);
    if (s.wave >= CONVOY_DEF.minWave && !s.convoySpawned && convoyWindow(s.wave, elapsed)?.active) spawnConvoy(s);
  }
  if (s.convoy) updateConvoy(s, dt);
  if (s.map !== 'glacier' && s.map !== 'ruin') updateTerrain(s, dt);
  s.dropTimer -= dt;
  if (s.dropTimer <= 0) {
    s.dropTimer = s.phase === 'day' ? SCRAP_DROP.dayEvery : SCRAP_DROP.nightEvery;
    dropScrap(s);
  }
  for (const h of s.heroes) updateHero(s, h, inputs[h.i], dt);
  payScavengers(s);
  if (s.core) updateCore(s, dt);
  if (s.shrine) updateShrine(s, dt);
  if (s.march) marchStep(s, dt);
  updateStructs(s, dt);
  updateZones(s, dt);
  for (const e of s.enemies) if (!e.dead) updateEnemy(s, e, dt);
  separate(s);
  updateShots(s, dt);

  compact(s.enemies, alive);
  compact(s.shots, alive);
  compact(s.wrecks, alive);
  for (const p of s.pickups) {
    const h = pullPickup(s, p, dt);
    if (!h) continue;
    const T = s.teams[h.team];
    if (p.kind === 'goldrush') {
      T.goldrush = Math.min(45, T.goldrush + POWERUPS.goldrush.time);
      addFx(s, 'goldrush', p.x, p.y, 44, h.team, h.i);
      continue;
    }
    if (p.kind === 'unity') {
      const active = T.unity > 0;
      T.unity = Math.min(25, T.unity + UNITY_BUFF.time);
      for (const o of s.heroes) if (o.alive && o.team === h.team) {
        if (!active) o.shieldMax += UNITY_BUFF.shield;
        o.shield = Math.min(o.shieldMax, o.shield + UNITY_BUFF.shield);
        o.chill = 0;
      }
      addFx(s, 'unity', p.x, p.y, 64, h.team, h.i);
      continue;
    }
    if (p.kind === 'mend') h.hp = Math.min(h.max, h.hp + h.max * POWERUPS.mend.heal);
    else if (p.kind === 'surge') {
      h.ult = Math.min(100, h.ult + POWERUPS.surge.ult);
      h.qCd *= POWERUPS.surge.qCut;
    } else h[p.kind] = Math.min(45, h[p.kind] + POWERUPS[p.kind].time);
    addFx(s, 'power', p.x, p.y, 34, h.team, h.i);
  }
  compact(s.pickups, hasTtl);
  if (s.lore?.length) {
    for (const p of s.lore) {
      const h = pullPickup(s, p, dt, true);
      if (!h) continue;
      const f = addFx(s, 'lore', p.x, p.y, 38, h.team, h.i);
      f.tag = p.ref ? `${p.src}:${p.ref}` : p.src;
    }
    compact(s.lore, hasTtl);
    if (!s.lore.length) s.lore = undefined;
  }
  for (const f of s.fx) f.ttl -= dt;
  compact(s.fx, hasTtl);

  // The last AI enemy can take the last Ember with it. That is a loss, settled below: no dawn comes to mend it first.
  const fallen = () => s.march ? s.march.hp <= 0 : s.teams.every((T) => !T.alive || T.ember.hp <= 0);
  if (s.phase === 'night' && !s.spawn.length && !s.enemies.length && !fallen()) startDay(s);

  if (s.scenarioProgress || s.sandbox) scenarioStepHook(s, dt, scenarioHelpers);
  if (s.campaign) campaignStepHook(s, dt, campaignHelpers);
  compact(s.enemies, alive); // those a hook killed (No-Wall Bastion's flare) go this tick too, not one snapshot later

  // Decided once per step, so two Embers falling in the same step is a draw, not a win.
  let beforeCount = 0, beforeLast = -1, livingCount = 0, livingLast = -1;
  for (let k = 0; k < s.teams.length; k++) {
    const T = s.teams[k];
    if (!T.alive) continue;
    beforeCount++;
    beforeLast = k;
    if (T.ember.hp <= 0) eliminate(s, k);
    else {
      livingCount++;
      livingLast = k;
    }
  }
  if (livingCount <= (s.endless || s.citadel || s.campaign ? 0 : 1)) {
    s.phase = 'over';
    s.winner = livingCount ? livingLast : s.endless && !s.citadel && beforeCount === 1 ? beforeLast : -1;
  } else if (s.expedition && s.phase === 'day' && s.wave >= s.expedition.last) { // the stage's Tyrant is down and it is dawn: on to the Waystation
    s.phase = 'over';
    s.winner = 0;
  }
  const end = s.march && marchEnd(s);
  if (end) Object.assign(s, { phase: 'over', winner: end.winner });
  return s;
}
