// Definitions for "The Thaw": heroes, Aspects, structures, enemies, bosses,
// Eclipses, Relics and shrines. Like content.js this module stands alone, so
// sim.js can spread its tables into its own at load.
// Distances are world units, durations are seconds and rates are per second.

export const THAW_HERO_IDS = ['loom', 'vesper', 'kestrel'];

// Each hero keeps the classic fields (hp, speed, passive, gun, q, r), so
// heroDef, the roster cards and the Aspect helpers of content.js read them as
// they read any other hero. A status a kit applies is a nested record.
export const THAW_HEROES = {
  loom: {
    name: 'Loom', role: 'Controller', hp: 165, speed: 180,
    passive: 'Undertow: casting Q grants 2 s slipstream (+18% ally move speed)',
    undertow: { time: 2, speed: 1.18, r: 220 },
    gun: {
      name: 'Pressure Lance', dmg: 14, pellets: 1, spread: 0.02, rate: 3, range: 420, speed: 800,
      push: 18, soak: { time: 3, taken: 1.15 },
    },
    q: {
      name: 'Breakwater Surge', cd: 9, range: 260, arc: 1.6, push: 150, dmg: 18,
      shield: 20, shieldTime: 3,
      text: 'Send a wide wave that knocks foes back, clears enemy ground zones and gives allies 20 shield',
    },
    r: {
      name: 'Maelstrom Well', range: 380, r: 190, time: 5, pull: 85, dps: 14, noUltCharge: true,
      text: '5 s: a vortex drags enemies and rivals toward its center. It charges no Ultimate',
    },
  },
  vesper: {
    name: 'Vesper', role: 'Bio-Alchemist', hp: 135, speed: 185,
    passive: 'Symbiosis: nearby structures and Rootlings regen 4 HP/s within 180 u',
    symbiosis: { hps: 4, r: 180 },
    gun: {
      name: 'Spore Repeater', dmg: 7, pellets: 2, spread: 0.05, rate: 3.2, range: 430, speed: 820,
      pollen: { stacks: 3, time: 4, r: 80, dmg: 20, heal: 8 },
    },
    q: {
      name: 'Seedling Pod', cd: 11, range: 240, max: 2, hp: 70, speed: 150, dmg: 9, rate: 1.2,
      ttl: 18, summon: 'rootling', mist: { r: 90, heal: 30, time: 2 },
      text: 'Grow a Rootling (two at most) that chases foes and bursts into healing mist when it dies',
    },
    r: {
      name: 'Canopy Bloom', r: 200, time: 7, hps: 12, root: 1.2, negateStructMult: true,
      text: '7 s: a rootfield heals allies 12 HP/s, roots foes that enter and stops Breakers tearing structures',
    },
  },
  kestrel: {
    name: 'Kestrel', role: 'Aerial Skirmisher', hp: 140, speed: 205,
    passive: 'High Ground: ignores ice friction, +50% brush sight, +12% dmg for 3 s after Jump Pad or Tether',
    highGround: { brushSight: 1.5, dmg: 1.12, time: 3 },
    gun: {
      name: 'Rivet Carbine', dmg: 6, pellets: 2, spread: 0.04, rate: 3.4, range: 470, speed: 950,
      markedMult: 1.25,
    },
    q: {
      name: 'Harpoon Tether', cd: 8, range: 340, pullSpeed: 1100, dmg: 22,
      mark: { time: 4, taken: 1.2 },
      text: 'Grapple to a friendly structure that blocks the way, a pillar or a foe. A foe takes the hit and is marked for 4 s',
    },
    r: {
      name: 'Provident Salvo', range: 520, shells: 3, spacing: 110, windup: 0.9, interval: 0.35,
      r: 95, dmg: 90, crateScrap: 20, noUltCharge: true,
      text: 'Call three sky-barge shells along your aim. The last drops a small Scrap crate. It charges no Ultimate',
    },
  },
};

// The multiplier maps work as in content.js: omission means 1. `extra` holds
// what a multiplier cannot say (a new status, a flag, a flat amount). Every
// Aspect here has it, empty when unused, so a reader needs no `in` test.
function aspect(id, name, roleTag, desc, unlockHint, mods = {}) {
  return {
    id, name, roleTag, desc, gunMod: {}, qMod: {}, rMod: {}, statMod: {}, extra: {},
    unlockHint, ...mods,
  };
}
const standard = (id, name, roleTag, desc) => aspect(id, name, roleTag, desc, 'Available from the start');

/**
 * Every value is an array of Aspects.
 * A Thaw hero has two: sim.js sets HERO_ASPECTS[kind] = THAW_ASPECTS[kind],
 * so index 0 is the standard kit and index 1 the alternate, as for any hero.
 * A classic hero has one: sim.js appends it, so
 * HERO_ASPECTS[kind] = [...HERO_ASPECTS[kind], ...THAW_ASPECTS[kind]]
 * and the Thaw Aspect is index 2. `aspectOf` in content.js reads any valid index, including 2.
 */
export const THAW_ASPECTS = {
  loom: [
    standard('tidebreaker', 'Tidebreaker', 'Controller', 'Push the pack off the wall and pull it back together.'),
    aspect('riptide', 'Riptide', 'Disruptor',
      'Cast a narrower Surge more often and hold a wider, shorter Well.',
      'Clear an enemy ground zone with Breakwater Surge.', {
        gunMod: { dmg: 0.9, range: 1.1 },
        qMod: { cd: 0.8, arc: 0.75, push: 1.2 },
        rMod: { r: 1.2, time: 0.8 },
        statMod: { speed: 1.05 },
      }),
  ],
  vesper: [
    standard('grafter', 'Grafter', 'Bio-Alchemist', 'Keep the line and its builders alive with spores and Rootlings.'),
    aspect('blightwarden', 'Blightwarden', 'Skirmisher',
      'Hit harder with tougher Rootlings, and heal less under Canopy Bloom.',
      'Pop pollen on three foes at once.', {
        gunMod: { dmg: 1.15, range: 0.9 },
        qMod: { hp: 1.3, dmg: 1.4, cd: 1.1 },
        rMod: { hps: 0.75, root: 1.4 },
        statMod: { hp: 1.1 },
      }),
  ],
  kestrel: [
    standard('skyhand', 'Skyhand', 'Aerial Skirmisher', 'Tether across the field and pick off marked targets.'),
    aspect('spotter', 'Spotter', 'Scout',
      'Tether further and more often and call a wider Salvo, with a lighter carbine.',
      'Mark a boss with Harpoon Tether.', {
        gunMod: { dmg: 0.85, range: 1.15 },
        qMod: { range: 1.2, cd: 0.85 },
        rMod: { r: 1.2, dmg: 0.85 },
        statMod: { hp: 0.95 },
      }),
  ],
  anvil: [
    aspect('gatekeeper', 'Gatekeeper', 'Warden',
      'Shockwave sweeps a wide cone in front of you and raises a 60-point barrier for 3 s. Reflect more melee damage, and sprint more slowly.',
      'Hold a gap in the wall through a whole night.', {
        qMod: { lunge: 0.5 },
        extra: { barrierCone: 1.9, barrierTime: 3, thorns: 12, sprintMult: 0.9 },
      }),
  ],
  dart: [
    aspect('harpoonist', 'Harpoonist', 'Lancer',
      'Fire slower, longer shots that pierce one foe. Kills extend your Dash tempo.',
      'Hit two foes with one shot.', {
        gunMod: { range: 1.25, rate: 0.85 },
        extra: { pierce: 1, tempoOnKill: 1.5 },
      }),
  ],
  patch: [
    aspect('botanist', 'Botanist', 'Gardener',
      'Mend leaves a healing blossom, and Triage answers teammates sooner.',
      'Heal a teammate who stands in a blossom.', {
        extra: { blossom: { time: 3, hps: 10 }, triage: { below: 0.7 } },
      }),
  ],
  cog: [
    aspect('bargewright', 'Bargewright', 'Shipwright',
      'Sentries join Adjacency Synergies, and Overclock drives nearby Mortars harder still, and Relays too.',
      'Link a Sentry to a Frost Pylon.', {
        extra: { sentryAdjacency: true, overclockTypes: ['mortar', 'relay'], overclockMult: 1.35 },
      }),
  ],
  forge: [
    aspect('ringmaster', 'Ringmaster', 'Warden',
      'Reforge arcs half its repair to the structures beside each one it mends. Aegis restores the Ember.',
      'Repair three structures with one Reforge.', {
        extra: { reforgeArc: 0.5, aegisEmberHeal: 60 },
      }),
  ],
};

export const THAW_STRUCTS = {
  arc_beacon: {
    name: 'Arc Beacon', cost: 50, hp: 135, blocks: true, buildTime: 2,
    range: 210, dmg: 24, rate: 0.85, chains: 3, shieldMult: 1.35, soakMult: 1.35,
    stunEvery: 4, stunTime: 0.4,
  },
  lamp: {
    name: 'Hearth Lamp', cost: 30, hp: 110, blocks: true, buildTime: 1.5,
    maxPerTeam: 3, buildRadiusBonus: 160, revealRadius: 200, tier3WarmthHps: 6, warmthRadius: 180,
  },
  press: {
    name: 'Scrap Press', cost: 65, hp: 150, blocks: true, buildTime: 2.5,
    radius: 240, scrapBonus: 0.25, repairHps: 8, sparkEvery: 3.5, sparkHeal: 35,
  },
};

// As in content.js, a rule applies to the second member of each pair. Effect
// keys are unique across both modules, so one flat effects map can hold them.
export const THAW_ADJACENCY_SYNERGIES = {
  storm_grid: {
    name: 'Storm Grid', pairs: [['frost', 'arc_beacon']],
    text: 'Arc Beacons chain to one more foe and deal 30% more damage to brittle targets',
    effect: { extraChain: 1, brittleArcDmg: 1.3 },
  },
  forward_bastion: {
    name: 'Forward Bastion', pairs: [['lamp', 'wall'], ['lamp', 'turret']],
    text: 'Turrets fire 15% faster, and the Hearth Lamp beside the link reveals 60 units further',
    effect: { bastionRate: 1.15, lampRevealBonus: 60 },
  },
  foundry_loop: {
    name: 'Foundry Loop', pairs: [['press', 'relay']],
    text: 'Relays generate 25% more Scrap, and the Scrap Press beside them repairs 40% faster',
    effect: { foundryScrap: 1.25, pressRepairMult: 1.4 },
  },
  catapult_battery: {
    name: 'Catapult Battery', pairs: [['jumppad', 'mortar']],
    text: 'Mortar shells land 25% sooner',
    effect: { flightMult: 0.75 },
  },
};

export const THAW_ENEMIES = {
  warden_husk: {
    name: 'Aegis-Husk', hp: 190, speed: 70, dmg: 18, rate: 0.8, r: 17, bounty: 3,
    minWave: 4, frontalDR: 0.6, frontArc: Math.PI * 0.6,
  },
  obelisk_bearer: {
    name: 'Cinder-Spire', hp: 120, speed: 65, dmg: 10, rate: 0.7, r: 15, bounty: 4,
    minWave: 5, plantEvery: 14, plantTime: 1.2,
    obelisk: { r: 160, haste: 1.25, hp: 90, ttl: 12 },
  },
  tetherer: {
    name: 'Mire-Dragger', hp: 110, speed: 85, dmg: 12, rate: 0.9, r: 13, bounty: 3,
    minWave: 6,
    tether: { range: 190, time: 2, every: 7, windup: 0.6, pull: 70 },
  },
};

export const THAW_BOSSES = {
  chorus: {
    name: 'The Chorus', boss: true,
    hp: 2600, speed: 50, dmg: 30, rate: 0.65, r: 32, bounty: 8, structMult: 1.6,
    stanceEvery: 8, stances: ['anvil', 'dart', 'patch'],
    // Multipliers on the boss while it stands in a stance. Omission means 1.
    stanceRules: {
      anvil: { taken: 0.45, speed: 0.8 },
      dart: { speed: 1.45, rate: 1.6 },
      patch: { regen: 30, healR: 220 },
    },
  },
  hollow_star: {
    name: 'The Hollow Star', boss: true,
    hp: 2500, speed: 44, dmg: 30, rate: 0.6, r: 34, bounty: 8, structMult: 1.5,
    // arcWidth is the angle one ring covers. regen is HP per second of a ring still standing.
    rings: { count: 3, hp: 220, arcWidth: Math.PI * 0.4, spinSpeed: 0.9, regen: 5 },
    beam: { every: 7, windup: 1.1, time: 2, range: 380, width: 38, sweep: Math.PI * 0.6, dps: 34 },
  },
};

export const THAW_ECLIPSES = {
  shroud_fall: {
    name: 'Shroud Fall', phase: 'night', every: 5, windup: 1.4, r: 95, dmg: 34,
    scrapDrop: 10, tearChance: 0.15,
    text: 'Pieces of the Shroud fall at night. Each impact leaves 10 Scrap and may open a Tear',
  },
  tide_surge: {
    name: 'King Tide', phase: 'night', ringInward: 140, slow: 0.25, scrapMult: 1.2,
    text: 'The tide takes the outer 140 units of the arena and slows heroes who wade in it. Scrap is worth 20% more',
  },
};

// Stats follow content.js: a fraction is an additive bonus (0.2 is +20%), and
// the tag is the Relic's archetype in RELIC_ARCHETYPES.
export const THAW_RELICS = {
  pyre_brand: {
    name: 'Pyre Brand', tier: 2, tag: 'pyre',
    text: 'Abilities burn foes for 10 damage per second for 2.5 s',
    stats: { abilityBurnDps: 10, abilityBurnTime: 2.5 },
  },
  graft_sap: {
    name: 'Graft Sap', tier: 2, tag: 'bastion',
    text: 'Recover 6 HP per second within 190 units of a friendly structure',
    stats: { nearStructRegen: 6, nearStructRadius: 190 },
  },
  tidestone: {
    name: 'Tidestone', tier: 1, tag: 'tide',
    text: 'Gun hits soak foes for 2.2 s and slow them by 15%',
    stats: { soakTime: 2.2, soakSlow: 0.15 },
  },
  barge_anchor: {
    name: 'Barge Anchor', tier: 2, tag: 'bastion',
    text: 'Take 20% less damage while you stand still',
    stats: { anchorDR: 0.2 },
  },
  shatter_lens: {
    name: 'Shatter Lens', tier: 3, tag: 'hunter',
    text: 'Deal 30% more damage to stunned, rooted and chilled foes',
    stats: { ccCritBonus: 0.3 },
  },
  echo_chime: {
    name: 'Echo Chime', tier: 3, tag: 'tide',
    text: 'A Q that reaches a target refunds 20% of its cooldown',
    stats: { echoRefund: 0.2 },
  },
  slag_capacitor: {
    name: 'Slag Capacitor', tier: 1, tag: 'pyre',
    text: 'Scavenging a wreck grants 18 shield and 6% Ultimate',
    stats: { scavShield: 18, scavUlt: 6 },
  },
  hearth_compass: {
    name: 'Hearth Compass', tier: 1, tag: 'hunter',
    text: 'Move 15% faster outside your own build range',
    stats: { roamBonus: 0.15 },
  },
};

export const THAW_SYNERGIES = {
  living_bastion: {
    name: 'Living Bastion', req: ['graft_sap', 'fortifier'],
    text: 'Friendly structures within 190 units of you recover 3 HP per second',
    effect: { structRegen: 3, structRegenRadius: 190 },
  },
  tempest_surge: {
    name: 'Tempest Surge', req: ['tidestone', 'arc_coil'],
    text: 'Arcs deal 30% more damage to soaked foes and renew the soak',
    effect: { soakedArcDmg: 0.3, soakRefresh: true },
  },
  apex_hunter: {
    name: 'Apex Hunter', req: ['shatter_lens', 'executioner'],
    text: 'Executioner starts below 50% HP, and a kill on a controlled foe grants 3% Ultimate',
    effect: { executeBelow: 0.5, apexUlt: 3 },
  },
  skyline_raider: {
    name: 'Skyline Raider', req: ['hearth_compass', 'swiftstep'],
    text: 'Jump Pads launch you 25% further, and you take 15% less damage for 2 s after landing',
    effect: { launchBonus: 0.25, landingDR: 0.15, landingTime: 2 },
  },
};

const archetypeIds = ['pyre', 'bastion', 'hunter', 'tide'];

/** Every Relic of the game, classic and expansion, in one of four archetypes: eight each. */
export const RELIC_ARCHETYPES = {
  hollowpoint: 'pyre', overcharge: 'pyre', arc_coil: 'pyre',
  ricochet: 'pyre', tesla_pylon: 'pyre', berserker: 'pyre',
  thorns: 'bastion', salvager: 'bastion', fortifier: 'bastion',
  ember_heart: 'bastion', siege_breaker: 'bastion', scrap_magnet: 'bastion',
  rapidbolt: 'hunter', pierce: 'hunter', swiftstep: 'hunter',
  executioner: 'hunter', bounty_hunter: 'hunter', adrenaline: 'hunter',
  vampiric: 'tide', capacitor: 'tide', cryo_core: 'tide',
  aegis_weave: 'tide', phase_cloak: 'tide', chrono_shard: 'tide',
  ...Object.fromEntries(Object.entries(THAW_RELICS).map(([id, relic]) => [id, relic.tag])),
};

// A hero with `threshold` different Relics of one archetype gains its effect.
export const TRIO_RESONANCES = {
  pyre: {
    name: 'Pyre Resonance', threshold: 3,
    text: 'Abilities and burns deal 15% more damage',
    effect: { abilityDmgMult: 1.15 },
  },
  bastion: {
    name: 'Bastion Resonance', threshold: 3,
    text: 'Your tier 3 structures have 15% more HP and take 20% less damage',
    effect: { tier3HpMult: 1.15, tier3Taken: 0.8 },
  },
  hunter: {
    name: 'Hunter Resonance', threshold: 3,
    text: 'Deal 15% more damage to Elites, bosses and rival heroes',
    effect: { eliteBossRivalMult: 1.15 },
  },
  tide: {
    name: 'Tide Resonance', threshold: 3,
    text: 'Q recharges 15% faster. Your heals and the shields you raise are 15% stronger, but not the one you always carry',
    effect: { qHasteMult: 0.85, shieldHealMult: 1.15 },
  },
};

export const THAW_SHRINES = {
  root_shrine: {
    name: 'The Pear Sapling', cost: 30, groveR: 240, healPerSec: 8, reforge: true,
    text: 'Pay 30 Scrap to grow a grove that heals your team 8 HP per second and empowers one Relic',
  },
  barge_beacon: {
    name: 'The Provident Beacon', drops: 3, tear: true, foghorn: true,
    text: 'Light the beacon: the barge drops three crates, a Tear opens, and its foghorn calls enemies to the light',
  },
};

function lookup(table, id) {
  return typeof id === 'string' && Object.hasOwn(table, id) ? table[id] : null;
}

/** Accept a snapshot hero or a draft preview's list of relic IDs. */
function ownedRelics(h) {
  return new Set(Array.isArray(h) ? h : h?.relics ?? []);
}

/**
 * Count a hero's different Relics by archetype and merge the effects of every
 * resonance at its threshold. A repeated id counts once and an unknown id not
 * at all. `counts` always has all four archetypes.
 */
export function computeTrioResonances(heroOrRelics) {
  const counts = Object.fromEntries(archetypeIds.map(id => [id, 0]));
  for (const id of ownedRelics(heroOrRelics)) {
    const archetype = lookup(RELIC_ARCHETYPES, id);
    if (archetype) counts[archetype]++;
  }
  const active = [], effects = {};
  for (const [id, resonance] of Object.entries(TRIO_RESONANCES)) {
    if (counts[id] < resonance.threshold) continue;
    active.push(id);
    Object.assign(effects, resonance.effect);
  }
  return { active, counts, effects };
}

/** The hero the Chorus copies at this age in seconds. It starts in the first stance. */
export function chorusStanceAt(age) {
  const { stances, stanceEvery } = THAW_BOSSES.chorus;
  const turn = Number.isFinite(age) && age > 0 ? Math.floor(age / stanceEvery) : 0;
  return stances[turn % stances.length];
}

const TAU = Math.PI * 2;

/**
 * True when a shot reaching the Hollow Star from `angle` meets a Shroud ring
 * that still stands. `angle` is the world angle from the boss's center to the
 * shot (atan2 of shot minus boss), `time` the boss's age in seconds.
 * Ring i is centered on ringPhase + i * (full turn / count) + spinSpeed * time
 * and covers arcWidth, edges included.
 * `boss` is the live enemy or a definition: a `rings` record on it replaces
 * the table's, and a numeric `ringPhase` turns the whole set.
 * `rings` lists each ring's health as a number or `{ hp }`, in ring order. A
 * ring at 0, or missing from the list, is broken. With no list at all every
 * ring stands, which is what a preview wants.
 */
export function hollowStarRingBlocked(boss, rings, angle, time) {
  if (!Number.isFinite(angle) || !Number.isFinite(time)) return false;
  const own = boss?.rings;
  const config = own && !Array.isArray(own) && own.count > 0 ? own : THAW_BOSSES.hollow_star.rings;
  const phase = Number.isFinite(boss?.ringPhase) ? boss.ringPhase : 0;
  for (let i = 0; i < config.count; i++) {
    if (Array.isArray(rings)) {
      const ring = rings[i];
      if (!((typeof ring === 'number' ? ring : ring?.hp) > 0)) continue;
    }
    const offset = angle - phase - i * TAU / config.count - config.spinSpeed * time;
    if (Math.abs(offset - TAU * Math.round(offset / TAU)) <= config.arcWidth / 2) return true;
  }
  return false;
}

const tables = {
  heroes: THAW_HEROES,
  aspects: THAW_ASPECTS,
  structs: THAW_STRUCTS,
  adjacency: THAW_ADJACENCY_SYNERGIES,
  enemies: THAW_ENEMIES,
  bosses: THAW_BOSSES,
  eclipses: THAW_ECLIPSES,
  relics: THAW_RELICS,
  synergies: THAW_SYNERGIES,
  archetypes: RELIC_ARCHETYPES,
  resonances: TRIO_RESONANCES,
  shrines: THAW_SHRINES,
};

/** IDs in display order, each list a fresh copy. */
export function thawContentManifest() {
  return {
    heroes: [...THAW_HERO_IDS],
    aspects: Object.fromEntries(Object.entries(THAW_ASPECTS).map(([kind, list]) =>
      [kind, list.map(row => row.id)])),
    structs: Object.keys(THAW_STRUCTS),
    adjacency: Object.keys(THAW_ADJACENCY_SYNERGIES),
    enemies: Object.keys(THAW_ENEMIES),
    bosses: Object.keys(THAW_BOSSES),
    eclipses: Object.keys(THAW_ECLIPSES),
    relics: Object.keys(THAW_RELICS),
    synergies: Object.keys(THAW_SYNERGIES),
    archetypes: [...archetypeIds],
    resonances: Object.keys(TRIO_RESONANCES),
    shrines: Object.keys(THAW_SHRINES),
  };
}

// What sim.js and content.js already define. This module reads neither, so the
// lists are written out here and the tests hold them against the real tables.
const classicHeroes = ['anvil', 'dart', 'patch', 'cog', 'forge'];
const taken = {
  heroes: [...classicHeroes, 'cinder', 'prism', 'bramble'],
  aspects: [
    'bulwark', 'ram', 'runner', 'outrider', 'triage', 'field_medic', 'tinker', 'machinist',
    'armorer', 'smith', 'kindler', 'firebreak', 'lancer', 'parallax', 'briar', 'hedge',
  ],
  structs: ['wall', 'turret', 'spikes', 'shield', 'frost', 'mortar', 'relay', 'jumppad'],
  adjacency: ['shatter_rounds', 'reinforced_plating', 'overcharged_relay', 'ember_conduit'],
  enemies: [
    'skitter', 'spitter', 'breaker', 'colossus', 'matriarch', 'sovereign',
    'sapper', 'hexer', 'burrower', 'leech', 'leviathan', 'void_weaver',
  ],
  eclipses: ['blood_moon', 'iron_tide', 'ash_storm', 'volatile', 'solar_flare', 'phantom_fog', 'twin_moon'],
  relics: [
    'hollowpoint', 'rapidbolt', 'pierce', 'vampiric', 'overcharge', 'thorns',
    'swiftstep', 'salvager', 'fortifier', 'executioner', 'capacitor', 'arc_coil',
    'cryo_core', 'ember_heart', 'ricochet', 'aegis_weave', 'bounty_hunter', 'adrenaline',
    'siege_breaker', 'phase_cloak', 'tesla_pylon', 'scrap_magnet', 'berserker', 'chrono_shard',
  ],
  synergies: [
    'stormfire', 'bloodforged', 'gatling', 'architect', 'shatter_storm', 'phoenix_protocol',
    'chain_lightning', 'iron_fortress', 'greed_engine', 'time_warp',
  ],
  shrines: ['blood_altar', 'relic_forge', 'merchant_anvil'],
  // Structure links and Relic duos, each written as its two ids sorted and joined.
  pairs: [
    'frost+turret', 'shield+wall', 'relay+turret', 'mortar+relay', 'frost+mortar', 'relay+shield',
    'arc_coil+hollowpoint', 'thorns+vampiric', 'pierce+rapidbolt', 'fortifier+salvager',
    'cryo_core+ricochet', 'aegis_weave+ember_heart', 'arc_coil+tesla_pylon',
    'fortifier+siege_breaker', 'bounty_hunter+scrap_magnet', 'chrono_shard+overcharge',
  ],
  // Adjacency effects, duo effects and Relic stats of content.js.
  modifiers: [
    'chilledDmg', 'taken', 'range', 'output',
    'shatterDmg', 'shatterRadius', 'respawnCut', 'respawnShield', 'extraArc', 'chainDmg',
    'wallRadius', 'wallReduction', 'dropBonus', 'qReset', 'haste', 'hasteTime',
    'chillTime', 'emberRegen', 'emberRadius', 'bounceDmg', 'bounceRange', 'qShield',
    'qShieldTime', 'eliteScrap', 'bossScrap', 'killSpeed', 'killSpeedTime', 'structDmg',
    'sprintReduction', 'cloakTime', 'pylonArcDmg', 'pylonArcRange', 'scrapReach',
    'lowHpRate', 'killQCut',
  ],
};
taken.bosses = taken.enemies;

/**
 * Check the tables and what they refer to, in this module and in the classic
 * game, without changing them. Pass a replacement table under its manifest
 * key to check proposed content. Each error starts with a path.
 */
export function validateThawContentTables(overrides = {}) {
  const data = { ...tables, ...overrides };
  const errors = [];
  const fail = (path, message) => errors.push(path + ': ' + message);
  const record = value => !!value && typeof value === 'object' && !Array.isArray(value);
  const positive = value => Number.isFinite(value) && value > 0;
  const whole = value => Number.isInteger(value) && value > 0;

  function strings(path, row, fields) {
    for (const field of fields) {
      if (typeof row?.[field] !== 'string' || !row[field].trim()) fail(path + '.' + field, 'expected text');
    }
  }

  function numbers(path, row, fields) {
    for (const field of fields) {
      if (!positive(row?.[field])) fail(path + '.' + field, 'expected a positive number');
    }
  }

  function flags(path, row, fields) {
    for (const field of fields) {
      if (typeof row?.[field] !== 'boolean') fail(path + '.' + field, 'expected true or false');
    }
  }

  function distinctIds(path, ids, used = []) {
    const seen = new Set();
    for (const id of ids) {
      if (typeof id !== 'string' || !/^[a-z][a-z0-9_]*$/.test(id)) fail(path, 'invalid id ' + id);
      if (seen.has(id)) fail(path, 'duplicate id ' + id);
      if (used.includes(id)) fail(path, 'id already in use ' + id);
      seen.add(id);
    }
  }

  for (const [group, rows] of Object.entries(data)) {
    if (!record(rows)) {
      fail(group, 'expected a table');
      continue;
    }
    // Aspects and archetypes are keyed by ids that exist already (a classic hero, any Relic).
    const keyed = group === 'aspects' || group === 'archetypes';
    distinctIds(group, Object.keys(rows), keyed ? [] : taken[group]);
    for (const [id, row] of Object.entries(rows)) {
      const path = group + '.' + id;
      if (group === 'archetypes') {
        if (!archetypeIds.includes(row)) fail(path, 'unknown archetype');
      } else if (group === 'aspects') {
        if (!Array.isArray(row) || !row.length || !row.every(record)) fail(path, 'expected a list of aspects');
      } else {
        if (!record(row)) fail(path, 'expected a definition');
        strings(path, row, ['name']);
      }
    }
  }
  if (errors.length) return errors;

  for (const kind of THAW_HERO_IDS) {
    if (!Object.hasOwn(data.heroes, kind)) fail('heroes', 'missing ' + kind);
  }
  for (const [kind, hero] of Object.entries(data.heroes)) {
    const path = 'heroes.' + kind;
    if (!data.aspects[kind]) fail(path, 'missing aspects');
    strings(path, hero, ['passive', 'role']);
    numbers(path, hero, ['hp', 'speed']);
    strings(path + '.gun', hero.gun, ['name']);
    numbers(path + '.gun', hero.gun, ['dmg', 'pellets', 'rate', 'range', 'speed']);
    if (!Number.isFinite(hero.gun?.spread) || hero.gun.spread < 0) fail(path, 'invalid spread');
    strings(path + '.q', hero.q, ['name', 'text']);
    numbers(path + '.q', hero.q, ['cd']);
    strings(path + '.r', hero.r, ['name', 'text']);
  }

  const aspectIds = [];
  for (const [kind, list] of Object.entries(data.aspects)) {
    const hero = data.heroes[kind];
    if (!hero && !classicHeroes.includes(kind)) fail('aspects.' + kind, 'unknown hero');
    if (list.length !== (hero ? 2 : 1)) fail('aspects.' + kind, hero ? 'expected two aspects' : 'expected one aspect');
    for (const [index, row] of list.entries()) {
      const path = 'aspects.' + kind + '.' + index;
      strings(path, row, ['id', 'name', 'roleTag', 'desc', 'unlockHint']);
      aspectIds.push(row.id);
      if (!record(row.extra)) fail(path, 'missing extra');
      // A Thaw hero's first Aspect is its plain kit. A classic hero's only one here is an alternate.
      const plain = !!hero && !index;
      if (plain && record(row.extra) && Object.keys(row.extra).length) fail(path, 'invalid extra');
      for (const field of ['gunMod', 'qMod', 'rMod', 'statMod']) {
        const mods = row[field];
        if (!record(mods)) {
          fail(path, 'missing ' + field);
          continue;
        }
        const base = field === 'statMod' ? hero : hero?.[field.slice(0, -3)];
        for (const [key, value] of Object.entries(mods)) {
          if (!positive(value) || (plain && value !== 1)) fail(path, 'invalid ' + field + '.' + key);
          if (hero && !Number.isFinite(base?.[key])) fail(path, 'unknown stat ' + key);
        }
      }
    }
  }
  distinctIds('aspects', aspectIds, taken.aspects);

  for (const [id, def] of Object.entries(data.structs)) {
    numbers('structs.' + id, def, ['cost', 'hp', 'buildTime']);
    flags('structs.' + id, def, ['blocks']);
  }
  const { arc_beacon: beacon, lamp, press } = data.structs;
  numbers('structs.arc_beacon', beacon,
    ['range', 'dmg', 'rate', 'chains', 'shieldMult', 'soakMult', 'stunEvery', 'stunTime']);
  numbers('structs.lamp', lamp, ['buildRadiusBonus', 'revealRadius', 'tier3WarmthHps', 'warmthRadius']);
  if (!whole(lamp?.maxPerTeam)) fail('structs.lamp', 'invalid team limit');
  numbers('structs.press', press, ['radius', 'scrapBonus', 'repairHps', 'sparkEvery', 'sparkHeal']);

  const structs = new Set([...taken.structs, ...Object.keys(data.structs)]);
  const relics = new Set([...taken.relics, ...Object.keys(data.relics)]);
  function validatePairs(group, valid, pairsOf) {
    const used = new Set(taken.pairs);
    for (const [id, row] of Object.entries(data[group])) {
      const path = group + '.' + id;
      strings(path, row, ['text']);
      const pairs = pairsOf(row);
      if (!Array.isArray(pairs) || !pairs.length) {
        fail(path, 'missing pairs');
        continue;
      }
      for (const pair of pairs) {
        if (!Array.isArray(pair) || pair.length !== 2 || pair[0] === pair[1] ||
            !valid.has(pair[0]) || !valid.has(pair[1])) {
          fail(path, 'expected two distinct known ids');
          continue;
        }
        const key = [...pair].sort().join('+');
        if (used.has(key)) fail(path, 'duplicate pair ' + key);
        used.add(key);
      }
    }
  }
  validatePairs('adjacency', structs, row => row.pairs);
  validatePairs('synergies', relics, row => [row.req]);

  // One set for every group, so no two bonuses anywhere in the game share a
  // key and the order a player found them in cannot matter.
  const modifiers = new Set(taken.modifiers);
  for (const [group, field] of [
    ['adjacency', 'effect'], ['relics', 'stats'], ['synergies', 'effect'], ['resonances', 'effect'],
  ]) {
    for (const [id, row] of Object.entries(data[group])) {
      const path = group + '.' + id + '.' + field;
      const values = row[field];
      if (!record(values) || !Object.keys(values).length) {
        fail(path, 'missing modifiers');
        continue;
      }
      for (const [key, value] of Object.entries(values)) {
        if (modifiers.has(key)) fail(path, 'duplicate modifier ' + key);
        if (!positive(value) && !(field === 'effect' && value === true)) fail(path, 'invalid modifier ' + key);
        modifiers.add(key);
      }
    }
  }

  for (const [id, def] of Object.entries(data.relics)) {
    strings('relics.' + id, def, ['text', 'tag']);
    if (![1, 2, 3].includes(def.tier)) fail('relics.' + id, 'invalid tier');
    if (lookup(data.archetypes, id) !== def.tag) fail('relics.' + id, 'tag differs from archetype');
  }
  const sizes = Object.fromEntries(archetypeIds.map(id => [id, 0]));
  for (const [id, archetype] of Object.entries(data.archetypes)) {
    if (!relics.has(id)) fail('archetypes.' + id, 'unknown relic');
    sizes[archetype]++;
  }
  for (const id of relics) {
    if (!Object.hasOwn(data.archetypes, id)) fail('archetypes', 'missing ' + id);
  }
  for (const id of archetypeIds) {
    if (sizes[id] * archetypeIds.length !== relics.size) fail('archetypes', 'uneven share for ' + id);
    const resonance = data.resonances[id];
    if (!resonance) {
      fail('resonances', 'missing ' + id);
      continue;
    }
    strings('resonances.' + id, resonance, ['text']);
    const { threshold } = resonance;
    if (!Number.isInteger(threshold) || threshold < 2 || threshold > sizes[id]) {
      fail('resonances.' + id, 'invalid threshold');
    }
  }
  for (const id of Object.keys(data.resonances)) {
    if (!archetypeIds.includes(id)) fail('resonances.' + id, 'unknown archetype');
  }

  for (const group of ['enemies', 'bosses']) {
    for (const [id, def] of Object.entries(data[group])) {
      const path = group + '.' + id;
      numbers(path, def, ['hp', 'speed', 'dmg', 'rate', 'r', 'bounty']);
      if (!!def.boss !== (group === 'bosses')) fail(path, 'wrong boss flag');
      if (group === 'enemies' && !whole(def.minWave)) fail(path, 'invalid first wave');
      if (group === 'enemies' && Object.hasOwn(data.bosses, id)) fail(path, 'id already in use ' + id);
    }
  }
  const { warden_husk: husk, obelisk_bearer: bearer, tetherer } = data.enemies;
  numbers('enemies.warden_husk', husk, ['frontalDR', 'frontArc']);
  if (husk?.frontalDR >= 1) fail('enemies.warden_husk', 'invulnerable');
  numbers('enemies.obelisk_bearer', bearer, ['plantEvery', 'plantTime']);
  numbers('enemies.obelisk_bearer.obelisk', bearer?.obelisk, ['r', 'haste', 'hp', 'ttl']);
  numbers('enemies.tetherer.tether', tetherer?.tether, ['range', 'time', 'every', 'windup', 'pull']);
  if (tetherer?.tether?.time >= tetherer?.tether?.every) fail('enemies.tetherer', 'endless tether');

  const { chorus, hollow_star: star } = data.bosses;
  numbers('bosses.chorus', chorus, ['stanceEvery']);
  if (!Array.isArray(chorus?.stances) || !chorus.stances.length) {
    fail('bosses.chorus.stances', 'missing stances');
  } else {
    distinctIds('bosses.chorus.stances', chorus.stances);
    for (const stance of chorus.stances) {
      const rules = lookup(chorus.stanceRules ?? {}, stance);
      if (!record(rules) || !Object.keys(rules).length) {
        fail('bosses.chorus.stanceRules', 'missing ' + stance);
        continue;
      }
      numbers('bosses.chorus.stanceRules.' + stance, rules, Object.keys(rules));
    }
  }
  numbers('bosses.hollow_star.rings', star?.rings, ['hp', 'arcWidth', 'spinSpeed', 'regen']);
  if (!whole(star?.rings?.count)) fail('bosses.hollow_star.rings.count', 'expected a whole number');
  if (star?.rings?.count * star?.rings?.arcWidth >= TAU) fail('bosses.hollow_star', 'invulnerable');
  numbers('bosses.hollow_star.beam', star?.beam,
    ['every', 'windup', 'time', 'range', 'width', 'sweep', 'dps']);

  for (const [id, def] of Object.entries(data.eclipses)) {
    strings('eclipses.' + id, def, ['text']);
    if (!['day', 'night'].includes(def.phase)) fail('eclipses.' + id, 'invalid phase');
  }
  const { shroud_fall: fall, tide_surge: tide } = data.eclipses;
  numbers('eclipses.shroud_fall', fall, ['every', 'windup', 'r', 'dmg', 'scrapDrop', 'tearChance']);
  if (fall?.windup >= fall?.every) fail('eclipses.shroud_fall', 'overlapping strikes');
  if (fall?.tearChance > 1) fail('eclipses.shroud_fall', 'invalid chance');
  numbers('eclipses.tide_surge', tide, ['ringInward', 'slow', 'scrapMult']);
  if (tide?.slow >= 1) fail('eclipses.tide_surge', 'invalid slow');

  for (const [id, def] of Object.entries(data.shrines)) strings('shrines.' + id, def, ['text']);
  const { root_shrine: root, barge_beacon: barge } = data.shrines;
  numbers('shrines.root_shrine', root, ['groveR', 'healPerSec']);
  if (!whole(root?.cost)) fail('shrines.root_shrine', 'invalid price');
  flags('shrines.root_shrine', root, ['reforge']);
  if (!whole(barge?.drops)) fail('shrines.barge_beacon', 'invalid drops');
  flags('shrines.barge_beacon', barge, ['tear', 'foghorn']);
  return errors;
}
