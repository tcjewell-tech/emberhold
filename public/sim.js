// Emberhold rules. Pure: no DOM, no timers, no Math.random. The match state is plain JSON,
// so the server can stringify it and tests can replay it.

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
const DROP = { skitter: 0.03, spitter: 0.06, breaker: 0.25, colossus: 1, matriarch: 1, sovereign: 1 };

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
};
export const RELIC_IDS = Object.keys(RELICS);
export const SYNERGIES = {
  stormfire: { name: 'Stormfire', req: ['hollowpoint', 'arc_coil'], text: 'Arcs hit two foes for +25% arc damage' },
  bloodforged: { name: 'Bloodforged', req: ['vampiric', 'thorns'], text: 'Heal for all damage reflected by Thorns' },
  gatling: { name: 'Gatling', req: ['rapidbolt', 'pierce'], text: '+10% fire rate and pierced shots deal 80% damage' },
  architect: { name: 'Architect', req: ['fortifier', 'salvager'], text: 'Friendly Turrets within 220 units fire 15% faster' },
};
export const hasRelic = (h, id) => Boolean(Array.isArray(h?.relics) && h.relics.includes(id));
export const isEmpowered = (h, id) => Boolean(Array.isArray(h?.empowered) && h.empowered.includes(id));
const relicFlat = (h, id, amount) => isEmpowered(h, id) ? amount * 1.25 : amount;
const relicBonus = (h, id, base) => hasRelic(h, id) ? 1 + relicFlat(h, id, base - 1) : 1;
const capacitor = (h) => hasRelic(h, 'capacitor') ? Math.round(relicFlat(h, 'capacitor', 35)) : 0;
const hasDuo = (h, id) => SYNERGIES[id].req.every((r) => hasRelic(h, r));
export const heroSynergies = (h) => Object.keys(SYNERGIES).filter((id) => hasDuo(h, id));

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
const HERO_HIT_R2 = (HERO_R + 3) ** 2;
export const BUILD_RANGE = 360;
export const NO_BUILD_NEAR_RIVAL = 400;
export const SCAV_RANGE = 50;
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
export const TEAM_SIZE = HERO_IDS.length;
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
    name: 'Cog', role: 'Engineer', hp: 160, speed: 175, passive: 'Tinker Aura: nearby Turrets, Pylons and Generators run 15% faster. Build for 25% less in 30% less time',
    gun: { name: 'Nailgun', dmg: 16, pellets: 1, spread: 0.02, rate: 3.5, range: 420, speed: 850 },
    q: { name: 'Sentry', cd: 14, ttl: 20, hp: 100, text: 'Drop a free Turret for 20 s' },
    r: { name: 'Overclock', time: 8, mult: 2, text: 'Repair your structures; Turrets, Frost Pylons, Spikes and Shield Generators run 2x faster for 8 s' },
  },
  forge: {
    name: 'Forge', role: 'Support', hp: 150, speed: 150, passive: 'Shield field: Forge and teammates beside it carry a 50-point barrier',
    gun: { name: 'Rivet gun', dmg: 15, pellets: 1, spread: 0.02, rate: 4, range: 420, speed: 700 },
    q: { name: 'Reforge', cd: 8, r: 175, repair: 110, text: 'Repair structures by 110, temper for 20% less damage for 5 s and grant allies 25 shield' },
    r: { name: 'Aegis', time: 6, taken: 0.5, structTaken: 0.65, text: '6 s: your whole team takes half damage and your structures take 35% less' },
  },
};

export const STRUCTS = {
  wall: { name: 'Wall', cost: 10, hp: 300, blocks: true, thorns: 8 },
  turret: { name: 'Turret', cost: 40, hp: 150, blocks: true, range: 280, dmg: 12, rate: 3 },
  spikes: { name: 'Spikes', cost: 15, hp: 400, blocks: false, dps: 30, pctDps: 0.02, wearMult: 0.4, shred: 0.15 },
  // Friendly heroes within radius carry a barrier of absorb points, which refills after delay s unhurt.
  // buildTime: seconds after placing before it works. size: how wide it is drawn; it still fills its cell.
  shield: { name: 'Shield Generator', cost: 35, hp: 120, blocks: true, buildTime: 2, size: 28, radius: 90, absorb: 50, delay: 4, rate: 25, linger: 4 },
  frost: { name: 'Frost Pylon', cost: 30, hp: 130, blocks: true, buildTime: 1.5, size: 28, radius: 150, slow: 0.45, dps: 8 },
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
};
export const BOSS_IDS = ['colossus', 'matriarch', 'sovereign'];
export const bossForWave = (wave) => wave >= 5 ? BOSS_IDS[(Math.floor(wave / 5) - 1) % BOSS_IDS.length] : null;
const ENEMY_HIT_R2 = Object.fromEntries(Object.entries(ENEMIES).map(([k, d]) => [k, (d.r + 3) ** 2]));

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
export const PINGS = ['defend', 'core', 'raid'];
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
export function dailySeed(dateStr = new Date().toISOString().slice(0, 10)) {
  let hash = 2166136261;
  for (const ch of dateStr) hash = Math.imul(hash ^ ch.charCodeAt(0), 16777619);
  return (hash & 0x7fffffff) || 1;
}

export function createGame(seed = 1, opts = {}) {
  const stake = clamp(Math.trunc(num(opts.stake)), 0, STAKES.length - 1), citadel = opts.citadel === true;
  const s = {
    // mood: which of the three colour moods the match wears. s.seed cannot say: it moves on with every random number.
    t: 0, seed: seed | 0, mood: Math.abs(seed | 0) % 3, phase: 'day', wave: 0, timer: dayLength(stake), dropTimer: SCRAP_DROP.dayEvery, winner: null, nextId: 1, sv: 0,
    endless: opts.endless === true, stake, citadel, daily: typeof opts.daily === 'string' ? opts.daily : '',
    eclipse: null, lastEclipse: null, // tonight's Eclipse (a key of ECLIPSES) or null; and the one before, so no two in a row are the same
    core: null, coreSpawned: false, // the Core while it stands: { x, y, team, prog } (team -1: nobody's yet); and whether today's has appeared
    shrine: null, shrineSpawned: false,
    teams: TEAMS.map((T, k) => ({
      scrap: stake >= 5 ? 45 : START_SCRAP, alive: !citadel || k === 0, overclock: 0, aegis: 0, coreBuff: 0, goldrush: 0, unity: 0,
      ember: { x: T.x, y: T.y, hp: citadel && k !== 0 ? 0 : EMBER_HP, max: EMBER_HP },
    })),
    heroes: [], enemies: [], shots: [], structs: [], wrecks: [], pickups: [], fx: [], spawn: [],
  };
  for (let team = 0; team < TEAMS.length; team++) {
    HERO_IDS.forEach((kind, k) => {
      const hp = HEROES[kind].hp, shield = HEROES[kind].shield?.max ?? 0;
      const alive = s.teams[team].alive;
      s.heroes.push({
        i: team * TEAM_SIZE + k, team, kind, ...post(team, k), aim: 0, hp: alive ? hp : 0, max: hp, alive, out: !alive, respawn: 0,
        shield, shieldMax: shield, shieldCd: 0, fieldShield: 0, fieldTtl: 0, fireCd: 0, qCd: 0, ult: 0, fortify: 0, overdrive: 0, rush: 0, fury: 0, sprint: 0, sprintCd: 0, stun: 0, scav: 0, scavId: 0,
        relics: [], empowered: [], draft: null, pendingDrafts: undefined, tempo: undefined, haste: undefined, chill: 0, streak: 0, streakTtl: 0, shotsFired: 0,
        stats: { dmg: 0, heal: 0, scrap: 0, kills: 0, pvp: 0, deaths: 0 },
      });
    });
  }
  spawnWrecks(s);
  return s;
}

const r2 = (v) => Math.round(v * 100) / 100;

/** What the server sends each client: the state minus the spawn queue, numbers rounded. */
export function snapshot(s) {
  // shortcut: whole state as JSON every time, which leans on the socket's stream compression (see server.js); send deltas if that stops being enough.
  // Rounding into a plain monomorphic object lets JSON.stringify take V8's fast C++ path instead of invoking a JS replacer per field.
  return JSON.stringify({
    t: r2(s.t), seed: s.seed, mood: s.mood, phase: s.phase, wave: s.wave, timer: r2(s.timer), dropTimer: r2(s.dropTimer),
    winner: s.winner, nextId: s.nextId, sv: s.sv, endless: s.endless, stake: s.stake, citadel: s.citadel, daily: s.daily,
    eclipse: s.eclipse, lastEclipse: s.lastEclipse,
    core: s.core ? { x: r2(s.core.x), y: r2(s.core.y), team: s.core.team, prog: r2(s.core.prog) } : null,
    coreSpawned: s.coreSpawned,
    shrine: s.shrine ? { kind: s.shrine.kind, x: r2(s.shrine.x), y: r2(s.shrine.y), team: s.shrine.team, prog: r2(s.shrine.prog) } : null,
    shrineSpawned: s.shrineSpawned,
    teams: s.teams.map((T) => ({
      scrap: T.scrap, alive: T.alive, overclock: r2(T.overclock), aegis: r2(T.aegis), coreBuff: T.coreBuff, goldrush: r2(T.goldrush), unity: r2(T.unity),
      ember: { x: T.ember.x, y: T.ember.y, hp: r2(T.ember.hp), max: T.ember.max },
      ping: T.ping ? { kind: T.ping.kind, ttl: r2(T.ping.ttl) } : undefined,
    })),
    heroes: s.heroes.map((h) => ({
      i: h.i, team: h.team, kind: h.kind, x: r2(h.x), y: r2(h.y), aim: r2(h.aim), hp: r2(h.hp), max: h.max,
      alive: h.alive, out: h.out, respawn: r2(h.respawn), shield: r2(h.shield), shieldMax: h.shieldMax,
      shieldCd: r2(h.shieldCd), fieldShield: h.fieldShield, fieldTtl: r2(h.fieldTtl), fireCd: r2(h.fireCd), qCd: r2(h.qCd), ult: r2(h.ult), fortify: r2(h.fortify),
      overdrive: r2(h.overdrive), rush: r2(h.rush), fury: r2(h.fury), sprint: r2(h.sprint), sprintCd: r2(h.sprintCd), stun: r2(h.stun), scav: r2(h.scav), scavId: h.scavId,
      relics: h.relics, empowered: h.empowered, draft: h.draft, pendingDrafts: h.pendingDrafts || undefined,
      tempo: h.tempo > 0 ? r2(h.tempo) : undefined, haste: h.haste > 0 ? r2(h.haste) : undefined,
      chill: r2(h.chill), streak: h.streak, streakTtl: r2(h.streakTtl), shotsFired: h.shotsFired,
      stats: { dmg: r2(h.stats.dmg), heal: r2(h.stats.heal), scrap: h.stats.scrap, kills: h.stats.kills, pvp: h.stats.pvp, deaths: h.stats.deaths },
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
      shred: e.shred > 0 ? r2(e.shred) : undefined,
    })),
    shots: s.shots.map((sh) => ({ ...sh, x: r2(sh.x), y: r2(sh.y), vx: r2(sh.vx), vy: r2(sh.vy), ttl: r2(sh.ttl), dmg: r2(sh.dmg), pierce: sh.pierce === undefined ? undefined : r2(sh.pierce) })),
    structs: s.structs.map((st) => ({
      id: st.id, type: st.type, team: st.team, cx: st.cx, cy: st.cy, x: st.x, y: st.y, hp: r2(st.hp), max: r2(st.max),
      cd: r2(st.cd), aim: r2(st.aim), ttl: r2(st.ttl), wait: r2(st.wait), cost: st.cost, placedAt: r2(st.placedAt), tier: st.tier, temper: st.temper > 0 ? r2(st.temper) : undefined,
    })),
    wrecks: s.wrecks.map((w) => ({ id: w.id, x: r2(w.x), y: r2(w.y), scrap: w.scrap, ...(w.drop && { drop: true }) })),
    pickups: s.pickups.map((p) => ({ id: p.id, kind: p.kind, x: r2(p.x), y: r2(p.y), ttl: r2(p.ttl) })),
    fx: s.fx.map((f) => ({ id: f.id, kind: f.kind, x: r2(f.x), y: r2(f.y), r: r2(f.r), team: f.team, ttl: r2(f.ttl), owner: f.owner })),
    pending: s.spawn.length,
  });
}

// ---------------------------------------------------------------- grid, structures, pathing

// Derived data (cell lookup, wall grid, flow fields) is kept out of the state and rebuilt
// whenever s.sv changes, so the state itself stays plain JSON.
const caches = new WeakMap();
function sameBytes(a, b) {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

function cache(s) {
  let c = caches.get(s);
  if (!c || c.sv !== s.sv) {
    const old = c;
    const shields = [];
    c = { sv: s.sv, cells: new Map(), wall: new Uint8Array(COLS * ROWS), flows: [null, null, null], shields, frosts: [] };
    for (const st of s.structs) {
      const idx = st.cy * COLS + st.cx;
      c.cells.set(idx, st);
      if (STRUCTS[st.type].blocks) c.wall[idx] = 1;
      if (st.type === 'shield') shields.push(st);
      if (st.type === 'frost') c.frosts.push(st);
    }
    // A flow field reads nothing but the wall grid: Spikes laid or worn out leave it as it was, and the fields with it.
    if (old && sameBytes(old.wall, c.wall)) c.flows = old.flows;
    caches.set(s, c);
  }
  return c;
}

export const structAt = (s, cx, cy) => (inGrid(cx, cy) ? cache(s).cells.get(cy * COLS + cx) : undefined);
const blocks = (st) => st !== undefined && STRUCTS[st.type].blocks;

export function addStruct(s, type, team, cx, cy, ttl = 0) {
  const hp = STRUCTS[type].hp;
  const st = { id: s.nextId++, type, team, cx, cy, x: cx * CELL + CELL / 2, y: cy * CELL + CELL / 2, hp, max: hp, cd: 0, aim: 0, ttl, wait: STRUCTS[type].buildTime ?? 0, cost: STRUCTS[type].cost, placedAt: s.t };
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
  const c = cache(s);
  if (c.flows[team]) return c.flows[team];
  const d = new Float32Array(COLS * ROWS).fill(Infinity);
  const ex = TEAMS[team].x / CELL, ey = TEAMS[team].y / CELL;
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
      if (nd < d[n] - 1e-3) {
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
  if (d[cy * COLS + cx] === 0) return s.teams[team].ember;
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

export function nearest(list, x, y, range, ok) {
  let best = null, bd = range * range;
  for (const o of list) {
    if (!ok(o)) continue;
    const d = dist2(x, y, o.x, o.y);
    if (d < bd) {
      bd = d;
      best = o;
    }
  }
  return best;
}

/** Nearest AI enemy or rival hero within range of (x, y). Used by Turrets and bots. */
export function nearestHostile(s, team, x, y, range, skip = null, skip2 = null) {
  let best = null, bd = range * range;
  for (const o of s.enemies) {
    if (o.dead || o === skip || o === skip2) continue;
    const d = dist2(x, y, o.x, o.y);
    if (d < bd) {
      bd = d;
      best = o;
    }
  }
  for (const o of s.heroes) {
    if (!o.alive || o.team === team || o === skip || o === skip2) continue;
    const d = dist2(x, y, o.x, o.y);
    if (d < bd) {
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
    if (T.alive && d < bd) {
      bd = d;
      best = k;
    }
  });
  return best;
}

// ---------------------------------------------------------------- damage and rewards

/** Hero slot for personal Q, R and relic effects, so a client can identify its own. */
function addFx(s, kind, x, y, r, team, owner) {
  const f = { id: s.nextId++, kind, x, y, r, team, ttl: 0.45 };
  if (owner !== undefined) f.owner = owner;
  s.fx.push(f);
}

function charge(h, amount) {
  h.ult = Math.min(100, h.ult + amount * relicBonus(h, 'overcharge', 1.2));
}

function credit(s, owner, dmg) {
  if (owner < 0) return;
  const h = s.heroes[owner];
  h.stats.dmg += dmg;
  charge(h, dmg * ULT_PER_DMG);
}

function damageTo(h, target, dmg) {
  if (h?.kind === 'dart' && (target.kind || target.type === 'spitter' || target.elite || ENEMIES[target.type]?.boss)) dmg *= 1.15;
  return target.elite || ENEMIES[target.type]?.boss || target.hp < target.max * 0.35 ? dmg * relicBonus(h, 'executioner', 1.28) : dmg;
}

const scrapMult = (T) => T.goldrush > 0 ? POWERUPS.goldrush.mult : 1;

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
      if (hasRelic(h, 'vampiric')) heal(h, h, relicFlat(h, 'vampiric', rival ? 24 : 4), false);
      h.streak++;
      h.streakTtl = 5.5;
      if (h.streak % (h.streak <= 20 ? 5 : 10) === 0) {
        h.ult = Math.min(100, h.ult + 6);
        addFx(s, 'streak', h.x, h.y, 40, h.team);
      }
    }
  }
  s.teams[team].scrap += Math.round(bounty * scrapMult(s.teams[team]));
}

function hurtEnemy(s, e, dmg, team, owner) {
  if (e.dead) return;
  dmg = damageTo(s.heroes[owner], e, dmg);
  if (e.shred > 0) dmg *= 1 + STRUCTS.spikes.shred;
  if (e.deepBrittle > 0) dmg *= 1.25;
  else if (e.brittle > 0) dmg *= 1.15;
  const soaked = Math.min(e.shield ?? 0, dmg); // an Ash Storm's shield goes first
  const dealt = Math.min(dmg, e.hp + soaked);
  credit(s, owner, dealt);
  if (soaked && !(e.shield -= soaked)) delete e.shield;
  e.hp -= dmg - soaked;
  if (e.hp > 0) return dealt;
  e.dead = true;
  const elite = ELITES[e.elite];
  const bounty = ENEMIES[e.type].bounty + (elite?.scrapBonus ?? 0) + (chain.length ? 0 : eclipsed(s, 'scrap', 0));
  rewardKill(s, team, owner, bounty, false);
  addFx(s, 'pop', e.x, e.y, ENEMIES[e.type].r * 2, -1);
  hook(s, 'death', e, team);
  if (rand(s) < (elite?.dropChance ?? DROP[e.type])) {
    const chance = ENEMIES[e.type].boss ? 0.5 : elite ? 0.2 : 0.08;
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

function hurtHero(s, h, dmg, team, owner, chill = 0) {
  if (!h.alive) return;
  if (s.teams[h.team].unity > 0) dmg *= UNITY_BUFF.taken;
  else if (chill) h.chill = chill;
  dmg = damageTo(s.heroes[owner], h, dmg);
  if (h.fortify > 0) dmg *= HEROES.anvil.r.taken;
  if (s.teams[h.team].aegis > 0) dmg *= HEROES.forge.r.taken;
  credit(s, owner, Math.min(dmg, h.hp + h.shield));
  if (h.shieldMax) h.shieldCd = shieldOf(h).delay; // any hit, absorbed or not, restarts the wait
  const soaked = Math.min(h.shield, dmg);
  h.shield -= soaked;
  h.hp -= dmg - soaked;
  if (h.hp > 0) return;
  Object.assign(h, { hp: 0, alive: false, respawn: RESPAWN, fieldShield: 0, fieldTtl: 0, fortify: 0, overdrive: 0, rush: 0, fury: 0, sprint: 0, sprintCd: 0, stun: 0, scav: 0, scavId: 0, chill: 0, streak: 0, streakTtl: 0 });
  h.tempo = h.haste = undefined;
  h.stats.deaths++;
  rewardKill(s, team, owner, HERO_BOUNTY, true);
  addFx(s, 'down', h.x, h.y, 40, h.team);
}

function hurtStruct(s, st, dmg, owner) {
  if (st.dead) return;
  if (st.temper > 0) dmg *= 0.8;
  if (st.type !== 'spikes' && s.teams[st.team].aegis > 0) dmg *= HEROES.forge.r.structTaken;
  credit(s, owner, Math.min(dmg, st.hp));
  st.hp -= dmg;
  if (st.hp <= 0) removeStruct(s, st);
}

function hurtEmber(s, k, dmg, team, owner) {
  const T = s.teams[k];
  if (!T.alive || T.ember.hp <= 0) return;
  credit(s, owner, Math.min(dmg, T.ember.hp));
  T.ember.hp -= dmg;
  if (T.ember.hp > 0) return;
  T.ember.hp = 0; // the team is eliminated at the end of this step
  if (team >= 0) s.teams[team].scrap += EMBER_BOUNTY;
}

/** The rule a hero's barrier refills by: its own (Anvil), else the Shield Generator's. */
const shieldOf = (h) => HEROES[h.kind].shield ?? STRUCTS.shield;

/** The barrier the shield field a hero stands in lends it: that of the best working Shield Generator of its team in reach, or of a living Forge teammate (itself included). */
function fieldOf(s, h) {
  let best = null;
  for (const st of cache(s).shields) {
    if (st.wait <= 0 && st.team === h.team && dist2(h.x, h.y, st.x, st.y) <= SHIELD_R2 && (!best || tier(st) > tier(best))) best = st;
  }
  return best ?? s.heroes.find((o) => o.kind === 'forge' && o.alive && o.team === h.team && dist2(h.x, h.y, o.x, o.y) <= SHIELD_R2);
}

const fieldStrength = (source) => source ? STRUCTS.shield.absorb * tier(source) : 0;
const baseShield = (s, h) => (HEROES[h.kind].shield?.max ?? 0) + capacitor(h) + (s.teams[h.team].unity > 0 ? UNITY_BUFF.shield : 0);

function heal(src, o, amount, charges) {
  const a = Math.min(amount, o.max - o.hp);
  o.hp += a;
  src.stats.heal += a;
  if (charges) charge(src, a * ULT_PER_HEAL);
}

function revive(s, h, atEmber) {
  if (atEmber) Object.assign(h, post(h.team, HERO_IDS.indexOf(h.kind)));
  const shieldMax = baseShield(s, h) + fieldStrength(fieldOf(s, h));
  Object.assign(h, { alive: true, hp: h.max, shieldMax, shield: shieldMax, shieldCd: 0, fieldShield: 0, fieldTtl: 0, sprint: 0, sprintCd: 0, respawn: 0 });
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
  const sh = { id: s.nextId++, x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, ttl: range / speed, dmg, team, owner };
  s.shots.push(sh);
  return sh;
}

// ---------------------------------------------------------------- heroes

/** Heroes walk through their own team's structures; a rival's blocking structure stops them. */
export function moveHero(s, h, dx, dy) {
  // shortcut: collides on the hero's centre point, so a body can overlap a wall edge by its radius
  const c = cache(s), here = cellOf(h.y) * COLS + cellOf(h.x);
  const open = (x, y) => {
    const i = cellOf(y) * COLS + cellOf(x);
    return i === here || !c.wall[i] || c.cells.get(i).team === h.team;
  };
  const nx = clamp(h.x + dx, HERO_R, WORLD.w - HERO_R);
  if (open(nx, h.y)) h.x = nx;
  const ny = clamp(h.y + dy, HERO_R, WORLD.h - HERO_R);
  if (open(h.x, ny)) h.y = ny;
  keepIn(h, HERO_R);
}

export function buildCost(kind, type, h = null) {
  return Math.round(STRUCTS[type].cost * (kind === 'cog' ? 0.75 : 1) * relicBonus(h, 'fortifier', 0.85));
}

export function upgradeCost(kind, type, nextTier, h = null) {
  return Math.round(buildCost(kind, type, h) * (nextTier === 3 ? 1.5 : 1));
}

const nearLivingEmber = (s, x, y, r, skipTeam) =>
  s.teams.some((T, k) => T.alive && k !== skipTeam && dist2(x, y, T.ember.x, T.ember.y) < r * r);

const hostileInCell = (s, team, cx, cy) =>
  s.enemies.some((e) => !e.dead && cellOf(e.x) === cx && cellOf(e.y) === cy) ||
  s.heroes.some((h) => h.alive && h.team !== team && cellOf(h.x) === cx && cellOf(h.y) === cy);

/** Why hero i may not build this here, or null if they may. */
export function canBuild(s, i, type, cx, cy) {
  const h = s.heroes[i];
  if (!h || !h.alive) return 'down';
  if (!Object.hasOwn(STRUCTS, type)) return 'type';
  if (!Number.isInteger(cx) || !Number.isInteger(cy) || !onLand(cx, cy)) return 'bounds';
  const x = cx * CELL + CELL / 2, y = cy * CELL + CELL / 2;
  if (dist2(h.x, h.y, x, y) > BUILD_RANGE * BUILD_RANGE) return 'range';
  const st = structAt(s, cx, cy);
  if (st) { // the same again on our own finished structure is an upgrade: it stands already, so only the Scrap can stop it
    if (st.team !== h.team || st.type !== type || st.tier >= 3 || st.ttl > 0 || st.wait > 0) return 'occupied';
    return s.teams[h.team].scrap < upgradeCost(h.kind, type, (st.tier ?? 1) + 1, h) ? 'scrap' : null;
  }
  if (nearLivingEmber(s, x, y, 60, -1)) return 'ember';
  if (nearLivingEmber(s, x, y, NO_BUILD_NEAR_RIVAL, h.team)) return 'rival';
  if (STRUCTS[type].blocks && hostileInCell(s, h.team, cx, cy)) return 'unit';
  if (s.teams[h.team].scrap < buildCost(h.kind, type, h)) return 'scrap';
  return null;
}

function tryBuild(s, h, b) {
  if (canBuild(s, h.i, b.type, b.cx, b.cy) !== null) return;
  let st = structAt(s, b.cx, b.cy);
  const base = STRUCTS[b.type].hp;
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
  // A fortified build retains its bonus through an upgrade, but cannot earn it twice.
  st.hp = st.max = Math.max(baseHp, base * relicBonus(h, 'fortifier', 1.2)) * tier(st);
}

function tryRemove(s, h, r) {
  const st = structAt(s, r.cx, r.cy);
  if (!st || st.team !== h.team || st.ttl > 0 || dist2(h.x, h.y, st.x, st.y) > BUILD_RANGE * BUILD_RANGE) return;
  s.teams[h.team].scrap += refundAmount(st, s.t);
  removeStruct(s, st);
}

/** Dart's Dash: a blink the way it is moving (the way it aims, if standing still). The client runs this too, to predict its own. */
export function dash(s, h, mx, my) {
  lunge(s, h, mx, my, HEROES.dart.q.dist);
}

export function vanguardLunge(s, h, mx, my) {
  lunge(s, h, mx, my, HEROES.anvil.q.lunge);
}

function lunge(s, h, mx, my, distance) {
  // An angle, not mx / length: for a tiny move such as 5e-324 the length rounds off and the blink comes out 41% long.
  const a = mx || my ? Math.atan2(my, mx) : h.aim, hop = distance / 10;
  for (let k = 0; k < 10; k++) moveHero(s, h, Math.cos(a) * hop, Math.sin(a) * hop); // small hops so a rival Wall stops it
}

// The client reads the next three too, to predict its own hero by the same rules.
/** How many times its gun's usual rate a hero fires at. */
export const heroFireMult = (h, s) => (h.overdrive > 0 ? HEROES.dart.r.mult : 1)
  * (s && s.teams[h.team]?.coreBuff > 0 ? CORE_BUFF.rate : 1)
  * (s?.teams[h.team]?.unity > 0 ? UNITY_BUFF.rate : 1)
  * relicBonus(h, 'rapidbolt', 1.15) * (hasDuo(h, 'gatling') ? 1.1 : 1);
/**
 * Patch's passive, Triage: is this hero a Patch walking (mx, my) towards a teammate who is injured? The client asks the
 * same of its own predicted steps, so this may read nothing but the state and the move.
 */
export function triage(s, h, mx, my) {
  if (h.kind !== 'patch' || !(mx || my)) return false;
  const T = HEROES.patch.triage, len = Math.hypot(mx, my);
  // Injured: a living teammate under `below` of their health, wherever they are. One who is down is no patient: there is nothing to Mend.
  // Towards: within the cone, about 45 degrees either side of the straight line to them, so that circling a fight is not a rush to it.
  return s.heroes.some((o) => {
    if (o.team !== h.team || o.i === h.i || !o.alive || o.hp >= o.max * T.below) return false; // by slot: the client asks with a copy of the hero
    const dx = o.x - h.x, dy = o.y - h.y;
    return mx * dx + my * dy > T.cone * len * Math.hypot(dx, dy);
  });
}
/** World units a second. Pass the match for the Core blessing and movement direction for Triage. */
export const heroSpeed = (h, s, mx = 0, my = 0) =>
  HEROES[h.kind].speed * (h.rush > 0 ? POWERUPS.rush.speed : 1) * (s && triage(s, h, mx, my) ? HEROES.patch.triage.speed : 1)
  * (h.sprint > 0 ? SPRINT.mult : 1) * (s && s.teams[h.team]?.coreBuff > 0 ? CORE_BUFF.speed : 1)
  * (h.tempo > 0 ? 1.15 : 1) * (h.haste > 0 ? 1.2 : 1)
  * (s?.teams[h.team]?.unity > 0 ? UNITY_BUFF.speed : h.chill > 0 ? 0.8 : 1) * relicBonus(h, 'swiftstep', 1.14);

/**
 * May this hero use its Q or R (key 'q' or 'r') now? Forge's Reforge needs something of its team's in reach to mend.
 * Cog's Sentry can still find no room once this says yes: ability() has the last word on that.
 */
export function canCast(s, h, key) {
  if (!h.alive || h.stun > 0) return false;
  if (key === 'r') return h.ult >= 100;
  const q = HEROES[h.kind].q;
  return h.qCd <= 0 && (h.kind !== 'forge' || s.structs.some((st) => st.team === h.team && st.hp < st.max && dist2(h.x, h.y, st.x, st.y) <= q.r * q.r));
}

/** Q, once canCast allows it. Returns false if nothing happened, so the cooldown is not spent. */
function ability(s, h, mx, my) {
  const q = HEROES[h.kind].q;
  if (h.kind === 'anvil') {
    vanguardLunge(s, h, mx, my);
    const blast = (o) => {
      o.stun = o.i === undefined ? q.stun : q.stun / 2;
      nudge(s, o, ...push(h, o, q.push));
    };
    for (const e of s.enemies) {
      if (e.dead || dist2(h.x, h.y, e.x, e.y) > q.r * q.r) continue;
      hurtEnemy(s, e, q.dmg, h.team, h.i);
      blast(e);
      e.frost = Math.max(e.frost ?? 0, 2);
      e.taunt = h.i;
      e.tauntTtl = q.taunt;
    }
    for (const o of s.heroes) {
      if (!o.alive || o.team === h.team || dist2(h.x, h.y, o.x, o.y) > q.r * q.r) continue;
      hurtHero(s, o, q.dmg, h.team, h.i);
      if (o.alive) blast(o);
    }
    addFx(s, 'ring', h.x, h.y, q.r, h.team, h.i);
  } else if (h.kind === 'dart') {
    addFx(s, 'dash', h.x, h.y, 22, h.team, h.i);
    dash(s, h, mx, my);
    h.tempo = 2.5;
  } else if (h.kind === 'patch') {
    for (const o of s.heroes) if (o.alive && o.team === h.team && dist2(h.x, h.y, o.x, o.y) <= q.r * q.r) {
      heal(h, o, q.heal, true);
      o.chill = o.stun = 0;
      o.haste = 2.5;
    }
    addFx(s, 'heal', h.x, h.y, q.r, h.team, h.i);
  } else if (h.kind === 'forge') {
    let fixed = 0;
    for (const st of s.structs) {
      if (st.team !== h.team || st.hp >= st.max || dist2(h.x, h.y, st.x, st.y) > q.r * q.r) continue;
      const a = Math.min(q.repair, st.max - st.hp);
      st.hp += a;
      st.temper = 5;
      fixed += a;
    }
    for (const o of s.heroes) if (o.alive && o.team === h.team && dist2(h.x, h.y, o.x, o.y) <= q.r * q.r) {
      o.shield = Math.min(o.shieldMax, o.shield + 25);
    }
    charge(h, fixed * ULT_PER_HEAL);
    h.stats.heal += fixed; // repairs count beside healing on the scoreboard
    addFx(s, 'fix', h.x, h.y, q.r, h.team, h.i);
  } else {
    const cx = cellOf(h.x), cy = cellOf(h.y);
    const spot = [[0, 0], ...DIRS].find(([dx, dy]) => {
      const x = (cx + dx) * CELL + CELL / 2, y = (cy + dy) * CELL + CELL / 2;
      return onLand(cx + dx, cy + dy) && !structAt(s, cx + dx, cy + dy) && !nearLivingEmber(s, x, y, 60, -1) && !hostileInCell(s, h.team, cx + dx, cy + dy);
    });
    if (!spot) return false;
    const st = addStruct(s, 'turret', h.team, cx + spot[0], cy + spot[1], q.ttl);
    st.hp = st.max = q.hp * relicBonus(h, 'fortifier', 1.2);
  }
  return true;
}

const push = (from, o, d) => {
  const a = Math.atan2(o.y - from.y, o.x - from.x);
  return [Math.cos(a) * d, Math.sin(a) * d];
};

/** R. */
function ultimate(s, h) {
  const r = HEROES[h.kind].r;
  h.ult = 0;
  addFx(s, 'ult', h.x, h.y, 70, h.team, h.i);
  if (h.kind === 'anvil') h.fortify = r.time;
  else if (h.kind === 'dart') h.overdrive = r.time;
  else if (h.kind === 'patch') {
    for (const o of s.heroes) {
      if (o.team !== h.team || o.out) continue;
      if (!o.alive) revive(s, o, false);
      heal(h, o, o.max, false); // no charge from its own healing, or it would refill itself
    }
  } else if (h.kind === 'forge') s.teams[h.team].aegis = r.time;
  else {
    for (const st of s.structs) if (st.team === h.team && st.type !== 'spikes') st.hp = st.max;
    s.teams[h.team].overclock = r.time;
  }
}

function rollRelics(s, h, previous = []) {
  const unowned = RELIC_IDS.filter((id) => !hasRelic(h, id));
  const fresh = unowned.filter((id) => !previous.includes(id));
  const pool = fresh.length >= 3 ? fresh : unowned;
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
  if (h.relics.length < cap) h.draft = { choices: rollRelics(s, h), rerolls: 1 };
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
    T.ember.hp = Math.min(T.ember.max, T.ember.hp + 150);
    h.ult = Math.min(100, h.ult + 25);
    addFx(s, 'heal', h.x, h.y, 44, h.team, h.i);
  }
  h.draft = null;
  if (h.pendingDrafts > 0) {
    const cap = h.pendingCaps?.shift();
    if (!--h.pendingDrafts) {
      h.pendingDrafts = undefined;
      delete h.pendingCaps;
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
  if (PINGS.includes(inp.ping)) s.teams[h.team].ping = { kind: inp.ping, ttl: PING_TTL }; // a hero that is down can still call
  if (!h.alive) {
    h.respawn -= dt;
    if (h.respawn <= 0) revive(s, h, true);
    return;
  }
  const def = HEROES[h.kind];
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
      h.fieldTtl = STRUCTS.shield.linger + (field >= STRUCTS.shield.absorb * TIER3 ? 2 : 0);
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
  h.shieldMax = baseMax + Math.max(field, retained);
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

  if (inp.sprint === true && h.sprintCd <= 0) {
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
  const speed = heroSpeed(h, s, mx, my);
  moveHero(s, h, mx * speed * dt, my * speed * dt);

  const under = structAt(s, cellOf(h.x), cellOf(h.y));
  if (under && under.type === 'spikes' && under.team !== h.team) {
    const d = Math.min(STRUCTS.spikes.dps * tier(under) * structRate(s, under) * dt, under.hp / STRUCTS.spikes.wearMult);
    hurtHero(s, h, d, under.team, -1);
    hurtStruct(s, under, d * STRUCTS.spikes.wearMult, -1);
    if (!h.alive) return;
  }

  if (inp.fire && h.fireCd <= 0) {
    const g = def.gun;
    h.fireCd += 1 / (g.rate * heroFireMult(h, s));
    h.shotsFired++;
    const speed = g.speed * relicBonus(h, 'rapidbolt', 1.12);
    const dmg = g.dmg * (h.tempo > 0 ? 1.25 : 1) * (s.teams[h.team].coreBuff > 0 ? CORE_BUFF.dmg : 1) * (h.fury > 0 ? POWERUPS.fury.mult : 1) * relicBonus(h, 'hollowpoint', 1.16);
    const arcVolley = h.shotsFired % 4 === 0 && hasRelic(h, 'arc_coil');
    let centre = null, closest = Infinity;
    for (let p = 0; p < g.pellets; p++) {
      const offset = (rand(s) - 0.5) * g.spread;
      const sh = shoot(s, h.x, h.y, h.aim + offset, speed, g.range, dmg, h.team, h.i);
      if (hasRelic(h, 'pierce')) sh.pierce = relicFlat(h, 'pierce', hasDuo(h, 'gatling') ? 0.8 : 0.65);
      if (arcVolley && Math.abs(offset) < closest) {
        centre = sh;
        closest = Math.abs(offset);
      }
    }
    if (centre) centre.arc = true; // one arc per volley, even with the scattergun
  }
  if (inp.q && canCast(s, h, 'q') && ability(s, h, mx, my)) h.qCd = def.q.cd * relicBonus(h, 'overcharge', 0.82);
  if (inp.r && canCast(s, h, 'r')) ultimate(s, h);

  const wreck = inp.use ? nearest(s.wrecks, h.x, h.y, SCAV_RANGE, (w) => !w.dead) : null;
  if (!wreck) h.scav = h.scavId = 0;
  else {
    if (h.scavId !== wreck.id) h.scav = 0;
    h.scavId = wreck.id;
    h.scav += dt * (h.kind === 'dart' ? 2 : 1) * relicBonus(h, 'salvager', 1.4);
    if (h.scav >= SCAV_TIME) {
      wreck.dead = true;
      const scrap = Math.round(wreck.scrap * relicBonus(h, 'salvager', 1.25) * scrapMult(s.teams[h.team]));
      s.teams[h.team].scrap += scrap;
      h.stats.scrap += scrap;
      h.scav = h.scavId = 0;
      addFx(s, 'scrap', wreck.x, wreck.y, 30, h.team);
    }
  }

  if (inp.build && typeof inp.build === 'object') tryBuild(s, h, inp.build);
  if (inp.remove && typeof inp.remove === 'object') tryRemove(s, h, inp.remove);
}

// ---------------------------------------------------------------- structures

const COG_SLOT = HERO_IDS.indexOf('cog');

function structRate(s, st) {
  const T = s.teams[st.team], cog = s.heroes[st.team * TEAM_SIZE + COG_SLOT];
  const tinker = st.type && st.type !== 'spikes' && cog.alive && dist2(cog.x, cog.y, st.x, st.y) <= 180 ** 2;
  return (T.overclock > 0 ? HEROES.cog.r.mult : 1) * (T.unity > 0 ? UNITY_BUFF.structRate : 1) * (tinker ? 1.15 : 1);
}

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
    if (T.ping && (T.ping.ttl -= dt) <= 0) delete T.ping; // gone, not null: a team nobody has called to carries no ping in the snapshot
  }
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
    if (st.temper > 0 && (st.temper -= dt) <= 0) delete st.temper;
    if (s.teams[st.team].unity > 0) st.hp = Math.min(st.max, st.hp + UNITY_BUFF.structRepair * dt);
    if (st.wait > 0) st.wait = Math.max(0, st.wait - dt); // still being built: does nothing yet
    if (st.type !== 'turret' || st.wait > 0) continue;
    const def = STRUCTS.turret;
    const boosted = s.heroes.some((h) => h.alive && h.team === st.team && dist2(h.x, h.y, st.x, st.y) <= 220 ** 2 && hasDuo(h, 'architect'));
    st.cd -= dt * structRate(s, st) * (boosted ? 1.15 : 1);
    if (st.cd > 0) continue;
    const range = def.range + (st.tier === 3 ? 40 : 0);
    const target = nearestHostile(s, st.team, st.x, st.y, range * eclipsed(s, 'turretRange'));
    if (!target) {
      st.cd = 0.1; // look again shortly rather than every tick
      continue;
    }
    st.aim = Math.atan2(target.y - st.y, target.x - st.x);
    st.cd = 1 / def.rate;
    shoot(s, st.x, st.y, st.aim, 700, range + 40, def.dmg * tier(st), st.team, -1);
  }
  const { radius, dps } = STRUCTS.frost;
  for (const st of cache(s).frosts) {
    if (st.dead || st.wait > 0) continue;
    const dmg = dps * tier(st) * structRate(s, st) * dt;
    for (const e of s.enemies) {
      if (e.dead || dist2(st.x, st.y, e.x, e.y) > radius ** 2) continue;
      e.frost = Math.max(e.frost ?? 0, 0.25);
      if (st.tier >= 2) e.brittle = 0.25;
      if (st.tier === 3) e.deepBrittle = 0.25;
      hurtEnemy(s, e, dmg, st.team, -1);
      if (st.dead) break; // a Volatile chain can destroy the pylon
    }
    if (st.dead) continue;
    for (const h of s.heroes) {
      if (h.alive && h.team !== st.team && dist2(st.x, st.y, h.x, h.y) <= radius ** 2) {
        hurtHero(s, h, dmg, st.team, -1, Math.max(h.chill, 0.3));
      }
    }
  }
}

// ---------------------------------------------------------------- AI enemies

/** How hard tonight is: the night's number, or in endless mode ENDLESS_PACE of the way from night to night, so it climbs slowly. */
const level = (s) => (s.endless || s.citadel ? 1 + (s.wave - 1) * ENDLESS_PACE : s.wave);

// Past level five, raise the pressure per enemy instead of growing the spawn queue faster.
const enemyScale = (s, growth, late) => 1 + growth * Math.max(0, level(s) - 1) + late * Math.max(0, level(s) - 5) * (s.endless || s.citadel ? 1.8 : 1);
/** Damage per hit before elite or target modifiers. */
export const enemyDmg = (s, type) => ENEMIES[type].dmg * enemyScale(s, 0.1, 0.38) * (s.stake >= 4 ? 1.1 : 1);

/** A random on-land point around a team's Ember (outside the base ring, avoiding blocking structures). */
function spawnPoint(s, team, type, fixedAngle = null) {
  const T = TEAMS[team], pad = ENEMIES[type].r + 8, R = ARENA.r - pad;
  const ox = T.x - ARENA.x, oy = T.y - ARENA.y, c = ox * ox + oy * oy - R * R;
  let fallback = { x: T.x, y: T.y };
  for (let tries = 0; tries < 8; tries++) {
    const a = fixedAngle !== null && tries === 0 ? fixedAngle : rand(s) * Math.PI * 2;
    const ux = Math.cos(a), uy = Math.sin(a), b = ox * ux + oy * uy;
    const maxD = -b + Math.sqrt(Math.max(0, b * b - c));
    const hi = Math.min(760, maxD), lo = Math.min(430, hi);
    const d = lo + rand(s) * (hi - lo);
    const x = T.x + ux * d, y = T.y + uy * d;
    fallback = { x, y };
    if (!blocks(structAt(s, cellOf(x), cellOf(y)))) return fallback;
  }
  return fallback;
}

export function spawnEnemy(s, type, team, x, y, elite = null) {
  const def = ENEMIES[type], armored = def.boss && s.stake >= 4;
  const hp = def.hp * enemyScale(s, 0.25, 1) * (ELITES[elite]?.hpMult ?? 1) * (armored ? 1.35 : 1);
  const e = { id: s.nextId++, type, team, x, y, hp, max: hp, cd: 0, stun: 0 };
  keepIn(e, ENEMIES[type].r + 4); // a spawn point out over the water comes ashore at the edge
  if (def.slam) e.slam = def.slam.every;
  if (def.brood) e.brood = def.brood.every;
  if (def.blink) e.blink = def.blink.every;
  hook(s, 'spawn', e);
  if (armored) e.shield = (e.shield ?? 0) + Math.round(hp * 0.25);
  if (elite !== null) e.elite = elite;
  s.enemies.push(e);
  return e;
}

/** The hero an AI enemy chases: the nearest in aggro range, with a Fortified Anvil seeming closer. */
function pickPrey(s, e) {
  const forced = e.tauntTtl > 0 && s.heroes[e.taunt];
  if (forced?.alive && forced.kind === 'anvil') return forced;
  const aggro = AGGRO * eclipsed(s, 'aggro'), taunt = (aggro / HEROES.anvil.r.taunt) ** 2;
  let prey = null, best = aggro * aggro;
  for (const h of s.heroes) {
    if (!h.alive) continue;
    const d = dist2(e.x, e.y, h.x, h.y) * (h.fortify > 0 ? taunt : 1);
    if (d < best) {
      best = d;
      prey = h;
    }
  }
  return prey;
}

function spawnRing(s, center, team, type, count, radius, eliteLast = false, avoidWalls = true) {
  const pad = ENEMIES[type].r + 4;
  for (let i = 0; i < count; i++) {
    const a = i * 2 * Math.PI / count;
    let x = center.x + radius * Math.cos(a), y = center.y + radius * Math.sin(a);
    if (avoidWalls) {
      let lx = center.x, ly = center.y;
      for (let k = 1; k <= 6; k++) {
        const nx = center.x + (radius * k / 6) * Math.cos(a), ny = center.y + (radius * k / 6) * Math.sin(a);
        if (!inArena(nx, ny, pad) || blocks(structAt(s, cellOf(nx), cellOf(ny)))) break;
        lx = nx;
        ly = ny;
      }
      x = lx;
      y = ly;
    }
    const elite = eliteLast && i === count - 1 ? ELITE_IDS[Math.floor(rand(s) * ELITE_IDS.length)] : null;
    spawnEnemy(s, type, team, x, y, elite);
  }
}

/** Where an Ash Sovereign will land if it blinks now (stopped by walls and the arena edge). */
export function sovereignStep(s, e) {
  const def = ENEMIES.sovereign, em = s.teams[e.team]?.ember ?? ARENA;
  const target = nearest(s.heroes, e.x, e.y, Infinity, (h) => h.alive) ?? em;
  const dx = target.x - e.x, dy = target.y - e.y, length = Math.hypot(dx, dy);
  const stride = Math.min(160, length) / (length || 1) / 16;
  let x = e.x, y = e.y;
  for (let i = 0; i < 16; i++) {
    const nx = x + dx * stride, ny = y + dy * stride;
    if (!inArena(nx, ny, def.r) || blocks(structAt(s, cellOf(nx), cellOf(ny)))) break;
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

function updateEnemy(s, e, dt) {
  const def = ENEMIES[e.type];
  if (e.shred !== undefined && (e.shred -= dt) <= 0) delete e.shred;
  if (e.tauntTtl !== undefined && (e.tauntTtl -= dt) <= 0) {
    delete e.taunt;
    delete e.tauntTtl;
  }
  if (e.frost !== undefined && (e.frost -= dt) <= 0) delete e.frost;
  if (e.brittle !== undefined && (e.brittle -= dt) <= 0) delete e.brittle;
  if (e.deepBrittle !== undefined && (e.deepBrittle -= dt) <= 0) delete e.deepBrittle;
  const under = structAt(s, cellOf(e.x), cellOf(e.y));
  if (under && under.type === 'spikes') {
    const spikes = STRUCTS.spikes, pct = def.boss ? Math.min(0.005, spikes.pctDps) : spikes.pctDps;
    const d = Math.min((spikes.dps * structRate(s, under) + e.max * pct) * tier(under) * dt, under.hp / spikes.wearMult);
    if (under.tier === 3) e.frost = Math.max(e.frost ?? 0, 0.25);
    hurtEnemy(s, e, d, under.team, -1);
    e.shred = 1.5;
    hurtStruct(s, under, d * spikes.wearMult, -1);
    if (e.dead) return;
  }
  if (e.stun > 0) {
    e.stun -= dt;
    return;
  }
  e.cd = Math.max(0, e.cd - dt);
  if (!s.teams[e.team].alive) {
    const k = nearestEmber(s, e.x, e.y);
    if (k < 0) return;
    e.team = k;
  }
  const em = s.teams[e.team].ember;
  const elite = ELITES[e.elite], dmg = enemyDmg(s, e.type) * (elite?.dmgMult ?? 1);
  const emberD = Math.hypot(em.x - e.x, em.y - e.y);
  const strike = (hit) => {
    if (e.cd > 0) return;
    e.cd = 1 / def.rate;
    hit();
  };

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

  const prey = pickPrey(s, e);
  const taunted = e.tauntTtl > 0 && prey?.i === e.taunt;
  if (def.range) {
    const target = taunted ? (dist2(e.x, e.y, prey.x, prey.y) < def.range ** 2 ? prey : null) :
      nearest(s.heroes, e.x, e.y, def.range, (h) => h.alive) ||
      nearest(s.structs, e.x, e.y, def.range, (st) => st.type === 'turret') ||
      (emberD < def.range + EMBER_R ? em : null);
    if (target) {
      strike(() => {
        const sh = shoot(s, e.x, e.y, Math.atan2(target.y - e.y, target.x - e.x), 420, def.range + 80, dmg, -1, -1);
        if (elite?.chill) sh.chill = elite.chill;
      });
      return;
    }
  } else if (prey && dist2(e.x, e.y, prey.x, prey.y) < (def.r + HERO_R + 8) ** 2) {
    strike(() => {
      hurtHero(s, prey, dmg, -1, -1, elite?.chill);
      if (hasRelic(prey, 'thorns')) {
        const reflected = hurtEnemy(s, e, relicFlat(prey, 'thorns', 12), prey.team, prey.i);
        if (prey.alive && hasDuo(prey, 'bloodforged')) heal(prey, prey, reflected, false);
      }
    });
    return;
  } else if (!taunted && emberD < def.r + EMBER_R + 8) {
    strike(() => hurtEmber(s, e.team, dmg, -1, -1));
    return;
  }

  const goal = prey || flowTarget(s, e.team, e.x, e.y);
  const gx = goal.x - e.x, gy = goal.y - e.y, gl = Math.hypot(gx, gy) || 1;
  const ux = gx / gl, uy = gy / gl;
  const ahead = structAt(s, cellOf(e.x + ux * (def.r + 4)), cellOf(e.y + uy * (def.r + 4)));
  if (blocks(ahead)) {
    strike(() => {
      hurtStruct(s, ahead, dmg * (def.structMult || 1) * eclipsed(s, 'structDmg'), -1);
      if (ahead.type === 'wall' && ahead.tier === 3) hurtEnemy(s, e, STRUCTS.wall.thorns, ahead.team, -1);
    });
    return;
  }
  const slow = e.deepBrittle > 0 ? 0.35 : e.brittle > 0 ? 0.4 : e.frost > 0 ? 1 - STRUCTS.frost.slow : 1;
  const fortified = s.heroes.some((h) => h.fortify > 0 && h.alive && dist2(e.x, e.y, h.x, h.y) <= 150 ** 2);
  const speed = def.speed * (fortified ? 0.8 : 1) * eclipsed(s, 'speed') * (elite?.speedMult ?? 1) * (s.stake >= 5 ? 1.1 : 1) * slow;
  e.x += ux * speed * dt;
  e.y += uy * speed * dt;
  keepIn(e, def.r);
}

/** Keep AI enemies from stacking on one spot. */
function separate(s) {
  const E = s.enemies, wall = cache(s).wall;
  for (let a = 0; a < E.length; a++) {
    const p = E[a];
    if (p.dead) continue;
    const pr = ENEMIES[p.type].r;
    for (let b = a + 1; b < E.length; b++) {
      const q = E[b];
      if (q.dead) continue;
      const dx = q.x - p.x, dy = q.y - p.y, rr = pr + ENEMIES[q.type].r;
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
 * asks the same of the shots it predicts, so they stop where the server's will.
 */
export function shotHit(s, sh) {
  const st = structAt(s, cellOf(sh.x), cellOf(sh.y));
  if (blocks(st) && st.team !== sh.team) return { st };
  for (let i = 0; i < s.teams.length; i++) {
    const T = s.teams[i];
    if (T.alive && i !== sh.team && dist2(sh.x, sh.y, T.ember.x, T.ember.y) < EMBER_R2) return { ember: i };
  }
  if (sh.team >= 0) {
    for (const o of s.enemies) {
      if (!o.dead && sh.hitId !== o.id && dist2(sh.x, sh.y, o.x, o.y) < ENEMY_HIT_R2[o.type]) return { e: o };
    }
  }
  for (const o of s.heroes) {
    if (o.alive && o.team !== sh.team && sh.hitId !== -1 - o.i && dist2(sh.x, sh.y, o.x, o.y) < HERO_HIT_R2) return { h: o };
  }
  return null;
}

function arc(s, sh, struck) {
  const h = s.heroes[sh.owner], storm = hasDuo(h, 'stormfire');
  const dmg = sh.dmg * relicFlat(h, 'arc_coil', 0.55) * (storm ? 1.25 : 1);
  let target = null;
  for (let n = 0; n < (storm ? 2 : 1); n++) {
    target = nearestHostile(s, sh.team, struck.x, struck.y, 110, struck, target);
    if (!target) break;
    if (target.i === undefined) hurtEnemy(s, target, dmg, sh.team, sh.owner);
    else hurtHero(s, target, dmg, sh.team, sh.owner);
    addFx(s, 'arc', target.x, target.y, 55, h.team);
  }
}

function updateShots(s, dt) {
  for (const sh of s.shots) {
    sh.x += sh.vx * dt;
    sh.y += sh.vy * dt;
    sh.ttl -= dt;
    if (sh.ttl <= 0 || !inArena(sh.x, sh.y)) {
      sh.dead = true;
      continue;
    }
    const hit = shotHit(s, sh);
    if (!hit) continue;
    if (hit.st) hurtStruct(s, hit.st, sh.dmg * (sh.team < 0 ? eclipsed(s, 'structDmg') : 1), sh.owner); // team -1: a Spitter's shot
    else if (hit.e) hurtEnemy(s, hit.e, sh.dmg, sh.team, sh.owner);
    else if (hit.h) hurtHero(s, hit.h, sh.dmg, sh.team, sh.owner, sh.chill);
    else hurtEmber(s, hit.ember, sh.dmg * (sh.team >= 0 ? EMBER_ARMOR : 1), sh.team, sh.owner);
    if (hit.e || hit.h) {
      if (sh.arc) {
        arc(s, sh, hit.e || hit.h);
        delete sh.arc;
      }
      if (sh.pierce) {
        sh.hitId = hit.e ? hit.e.id : -1 - hit.h.i; // negative slots cannot collide with enemy IDs
        sh.dmg *= sh.pierce;
        delete sh.pierce;
        continue;
      }
    }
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
  const inWorld = (p) => inArena(p.x, p.y, 100);
  if (s.citadel) {
    const em = s.teams[0].ember, mid = objective(s);
    for (let i = 0; i < WRECKS_PER_TEAM; i++) {
      const a = (i + 0.2 + rand(s) * 0.6) * Math.PI / WRECKS_PER_TEAM;
      const r = 220 + rand(s) * (Math.cos(a) < 0 ? 150 : 580);
      for (const side of [-1, 1]) {
        s.wrecks.push({ id: s.nextId++, x: em.x + side * Math.sin(a) * r, y: em.y + Math.cos(a) * r, scrap: Math.round(8 + r / 60) });
      }
    }
    for (const side of [-1, 1]) s.wrecks.push({ id: s.nextId++, x: mid.x + side * 120, y: mid.y, scrap: 40 });
    return;
  }
  for (let tries = 0; s.wrecks.length < WRECKS_PER_TEAM * 3 && tries < 500; tries++) {
    const r = Math.sqrt(220 ** 2 + rand(s) * (900 ** 2 - 220 ** 2)), a = rand(s) * Math.PI * 2;
    const trio = TEAMS.map((T, k) => ({ x: T.x + Math.cos(FACING[k] + a) * r, y: T.y + Math.sin(FACING[k] + a) * r }));
    if (!trio.every(inWorld)) continue;
    for (const p of trio) s.wrecks.push({ id: s.nextId++, ...p, scrap: Math.round(8 + r / 60) });
  }
  FACING.forEach((f) => s.wrecks.push({ id: s.nextId++, x: ARENA.x - Math.cos(f) * 120, y: ARENA.y - Math.sin(f) * 120, scrap: 40 }));
}

function pack(wave, boss, breakers = 1, size = 1) {
  const list = [];
  const add = (type, n) => {
    for (let k = 0; k < Math.round(n * size); k++) list.push(type);
  };
  add('skitter', Math.round(6 + 4 * wave)); // wave may be a fraction in endless mode
  add('spitter', Math.round(Math.max(0, 3 * (wave - 1))));
  add('breaker', Math.round(Math.max(0, 2 * (wave - 2))) * breakers);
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
  const eclipseNight = s.stake >= 3 ? s.wave % 2 === 0 : s.wave % 3 === 0 || (s.endless && s.wave >= 12 && s.wave % 2 === 0);
  if (eclipseNight) {
    // s.onlyEclipse is not in a match unless something puts it there: the balance harness does, to play one Eclipse on every Eclipse night.
    const ids = s.onlyEclipse ? [s.onlyEclipse] : ECLIPSE_IDS.filter((id) => id !== s.lastEclipse);
    s.eclipse = s.lastEclipse = ids[Math.floor(rand(s) * ids.length)];
  }
  const boss = s.wave % 5 === 0 ? bossForWave(s.wave) : null;
  const list = pack(level(s), boss, eclipsed(s, 'breakers'), s.citadel ? 1.3 : 1), gap = Math.min(0.45, 16 / list.length);
  const extra = s.stake >= 1 && s.wave >= 2;
  const count = (s.wave >= 10 ? 3 : s.wave >= 6 ? 2 : s.wave >= 3 || extra ? 1 : 0) + Number(extra);
  // Space the elite slots through the pack so later waves include ranged and heavy elites.
  const slots = new Set(Array.from({ length: count }, (_, i) => Math.floor((i + 0.5) * list.length / count)));
  list.forEach((type, k) => {
    s.teams.forEach((T, team) => {
      if (!T.alive) return;
      const sp = { type, team, at: s.t + 1 + k * gap };
      // Spread spawns randomly within each 120° flank sector around the centre-facing bearing so all approaches stay on land.
      if (s.citadel) sp.angle = FACING[0] + (k % 3) * (2 * Math.PI / 3) + (rand(s) - 0.5) * (2 * Math.PI / 3);
      if (!ENEMIES[type].boss && slots.has(k)) sp.elite = ELITE_IDS[Math.floor(rand(s) * ELITE_IDS.length)];
      s.spawn.push(sp);
    });
  });
}

export function startDay(s) {
  s.phase = 'day';
  for (const T of s.teams) T.coreBuff = 0;
  s.timer = dayLength(s.stake);
  s.eclipse = null;
  s.coreSpawned = false;
  s.shrineSpawned = false;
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
}

/**
 * Who is in the Core's ring: `n`, the living heroes each standing team has there; `teams`, how many teams that is; and
 * `lead`, the team with more heroes there than any other (-1: nobody is there, or the most are tied). The one test of
 * presence: updateCore decides by it and the client colours the ring by it.
 */
export function coreContestants(s) {
  return contestants(s, s.core, CORE_DEF.radius);
}

function contestants(s, c, radius) {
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

function updateShrine(s, dt) {
  const sh = s.shrine, D = SHRINE_DEF, ring = contestants(s, sh, D.radius);
  if (ring.teams > 1) return; // only an uncontested team may channel a shrine
  const k = channel(sh, dt, ring);
  if (k === undefined || sh.prog + 1e-9 < D.channelTime) return;
  const T = s.teams[k], h = nearest(s.heroes, sh.x, sh.y, Infinity, (o) => o.alive && o.team === k && dist2(sh.x, sh.y, o.x, o.y) <= D.radius ** 2);
  if (sh.kind === 'blood_altar') {
    spawnRing(s, sh, k, 'skitter', 5, 110, true);
    T.ember.hp = Math.max(1, T.ember.hp - Math.round(T.ember.max * D.emberDrain));
    T.scrap += D.scrapReward;
    for (const o of s.heroes) if (o.alive && o.team === k) o.ult = Math.min(100, o.ult + D.ultGrant);
    dealDraft(s, h, 8);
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
      st.hp = st.max = baseHp * tier(st);
    }
  }
  addFx(s, 'shrine', sh.x, sh.y, D.radius, k);
  s.shrine = null;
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
    if (blocks(structAt(s, cellOf(x), cellOf(y)))) continue;
    let nearest = Infinity;
    for (const T of s.teams) if (T.alive) nearest = Math.min(nearest, dist2(x, y, T.ember.x, T.ember.y));
    if (nearest < D.minEmberDist ** 2) continue;
    const scale = clamp((Math.sqrt(nearest) - D.minEmberDist) / (ARENA.r - D.minEmberDist), 0, 1);
    const scrap = Math.round(D.minScrap + scale * (D.maxScrap - D.minScrap));
    if (retire >= 0) s.wrecks.splice(retire, 1);
    s.wrecks.push({ id: s.nextId++, x, y, scrap, drop: true });
    addFx(s, 'scrapdrop', x, y, 42, -1);
    return;
  }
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
  s.t += dt;
  if (s.phase === 'day') {
    s.timer -= dt;
    if (s.timer <= 0) startNight(s);
    else if (s.wave >= 1 && s.wave % 2 === 1 && !s.coreSpawned && dayLength(s.stake) - s.timer >= CORE_DEF.spawnDelay) {
      s.core = { ...objective(s), team: -1, prog: 0 };
      s.coreSpawned = true;
    } else if (s.wave >= 2 && s.wave % 2 === 0 && !s.shrineSpawned && dayLength(s.stake) - s.timer + 1e-9 >= SHRINE_DEF.spawnDelay) {
      const kind = SHRINE_IDS[Math.floor(rand(s) * SHRINE_IDS.length)];
      s.shrine = { kind, ...objective(s), team: -1, prog: 0 };
      s.shrineSpawned = true;
    }
  } else {
    while (s.spawn.length && s.spawn[0].at <= s.t) {
      const sp = s.spawn.shift(), pt = spawnPoint(s, sp.team, sp.type, sp.angle ?? null);
      spawnEnemy(s, sp.type, sp.team, pt.x, pt.y, sp.elite);
    }
  }

  s.dropTimer -= dt;
  if (s.dropTimer <= 0) {
    s.dropTimer = s.phase === 'day' ? SCRAP_DROP.dayEvery : SCRAP_DROP.nightEvery;
    dropScrap(s);
  }
  for (const h of s.heroes) updateHero(s, h, inputs[h.i], dt);
  if (s.core) updateCore(s, dt);
  if (s.shrine) updateShrine(s, dt);
  updateStructs(s, dt);
  for (const e of s.enemies) if (!e.dead) updateEnemy(s, e, dt);
  separate(s);
  updateShots(s, dt);

  compact(s.enemies, alive);
  compact(s.shots, alive);
  compact(s.wrecks, alive);
  for (const p of s.pickups) {
    p.ttl -= dt;
    if (p.ttl <= 0) continue;
    let h = null, best = Infinity;
    for (const o of s.heroes) {
      if (!o.alive) continue;
      const d = dist2(o.x, o.y, p.x, p.y);
      if (d < best && d <= (PICKUP_MAGNET_R + (hasRelic(o, 'swiftstep') ? relicFlat(o, 'swiftstep', 50) : 0)) ** 2) {
        h = o;
        best = d;
      }
    }
    if (!h) continue;
    const pull = Math.min(1, 240 * dt / (Math.sqrt(best) || 1));
    p.x += (h.x - p.x) * pull;
    p.y += (h.y - p.y) * pull;
    if (dist2(h.x, h.y, p.x, p.y) >= PICKUP_R2) continue;
    p.ttl = 0;
    const T = s.teams[h.team];
    if (p.kind === 'goldrush') {
      T.goldrush = Math.min(45, T.goldrush + POWERUPS.goldrush.time);
      addFx(s, 'goldrush', p.x, p.y, 44, h.team);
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
      addFx(s, 'unity', p.x, p.y, 64, h.team);
      continue;
    }
    if (p.kind === 'mend') h.hp = Math.min(h.max, h.hp + h.max * POWERUPS.mend.heal);
    else if (p.kind === 'surge') {
      h.ult = Math.min(100, h.ult + POWERUPS.surge.ult);
      h.qCd *= POWERUPS.surge.qCut;
    } else h[p.kind] = Math.min(45, h[p.kind] + POWERUPS[p.kind].time);
    addFx(s, 'power', p.x, p.y, 34, h.team);
  }
  compact(s.pickups, hasTtl);
  for (const f of s.fx) f.ttl -= dt;
  compact(s.fx, hasTtl);

  if (s.phase === 'night' && !s.spawn.length && !s.enemies.length) startDay(s);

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
  if (livingCount <= (s.endless || s.citadel ? 0 : 1)) {
    s.phase = 'over';
    s.winner = livingCount ? livingLast : s.endless && !s.citadel && beforeCount === 1 ? beforeLast : -1;
  }
  return s;
}
