// Expansion definitions shared by the simulation, loadout screens and bots.
// Keep this module independent of sim.js so its tables can be merged at import.
// Distances are world units, durations are seconds and rates are per second.

export const EXTRA_HERO_IDS = ['cinder', 'prism', 'bramble'];

export const EXTRA_HEROES = {
  cinder: {
    name: 'Cinder', role: 'Pyromancer', hp: 155, speed: 180,
    passive: 'Kindling: repeated hits refresh the burn on each foe',
    gun: {
      name: 'Flamethrower', dmg: 4, pellets: 1, spread: 0.42, rate: 6, range: 235, speed: 660,
      cone: 0.42, burn: { dps: 8, time: 2 },
    },
    q: {
      name: 'Flame Wall', cd: 10, range: 300, width: 240, depth: 40, time: 4, dps: 16,
      text: 'Raise a line of fire that burns foes crossing it',
    },
    r: {
      name: 'Supernova', r: 420, dmg: 65, splashR: 90, splashDmg: 28,
      text: 'Detonate burning foes around you, damaging their neighbors',
    },
  },
  prism: {
    name: 'Prism', role: 'Marksman', hp: 115, speed: 195,
    passive: 'Refraction: rail shots pierce up to three targets',
    gun: {
      name: 'Railgun', dmg: 44, pellets: 1, spread: 0, rate: 1.1, range: 640, speed: 1500,
      pierce: 2, pierceMult: 0.75,
    },
    q: {
      name: 'Decoy Blink', cd: 7, dist: 160, ttl: 3, hp: 55, taunt: 160,
      text: 'Blink forward and leave a decoy to draw nearby enemies',
    },
    r: {
      name: 'Orbital Beam', range: 760, width: 96, windup: 0.7, dmg: 155,
      text: 'Mark a lane and strike everything inside it after a short delay',
    },
  },
  bramble: {
    name: 'Bramble', role: 'Controller', hp: 170, speed: 175,
    passive: 'Briar chain: chakrams bounce between nearby foes',
    gun: {
      name: 'Chakram', dmg: 16, pellets: 1, spread: 0.02, rate: 2.5, range: 395, speed: 740,
      bounces: 2, bounceRange: 145, bounceMult: 0.6,
    },
    q: {
      name: 'Snare Mine', cd: 9, range: 260, ttl: 14, triggerR: 45, r: 105,
      root: 1.8, shred: 0.2, shredTime: 4,
      text: 'Set a trap that roots nearby foes and makes them take more damage',
    },
    r: {
      name: 'Thorn Dome', r: 175, time: 6, reflect: 0.7,
      text: 'Reflect enemy fire at the edge of a protective dome',
    },
  },
};

// Each map contains multipliers on the corresponding definition's numeric
// fields. Omission means 1. No changes to the base hero or its nested tables.
function standard(id, name, roleTag, desc) {
  return {
    id, name, roleTag, desc, gunMod: {}, qMod: {}, rMod: {}, statMod: {},
    unlockHint: 'Available from the start',
  };
}

export const HERO_ASPECTS = {
  anvil: [
    standard('bulwark', 'Bulwark', 'Vanguard', 'Lead the charge behind a regenerating shield.'),
    {
      id: 'ram', name: 'Battering Ram', roleTag: 'Initiator',
      desc: 'Lunge further and hit harder at close range. Fortify ends sooner.',
      gunMod: { dmg: 1.15, range: 0.85 },
      qMod: { lunge: 1.4, push: 1.2 },
      rMod: { time: 0.75 },
      statMod: { hp: 0.9, speed: 1.1 },
      unlockHint: 'Practice charging into groups with Shockwave.',
    },
  ],
  dart: [
    standard('runner', 'Runner', 'Striker', 'Dash between wrecks and hunt exposed rivals.'),
    {
      id: 'outrider', name: 'Outrider', roleTag: 'Skirmisher',
      desc: 'Trade sustained fire for longer shots and more frequent dashes.',
      gunMod: { range: 1.2, rate: 0.85, dmg: 1.1 },
      qMod: { cd: 0.8 },
      rMod: { time: 0.8 },
      statMod: { speed: 1.05 },
      unlockHint: 'Use Dash to escape after a raid.',
    },
  ],
  patch: [
    standard('triage', 'Triage', 'Medic', 'Rush to injured allies and heal the squad.'),
    {
      id: 'field_medic', name: 'Field Medic', roleTag: 'Rescuer',
      desc: 'Heal a wider area more often, with less healing per cast.',
      gunMod: { dmg: 0.9 },
      qMod: { r: 1.25, cd: 0.8, heal: 0.8 },
      rMod: {},
      statMod: { hp: 1.1 },
      unlockHint: 'Catch several teammates in one Mend.',
    },
  ],
  cog: [
    standard('tinker', 'Tinker', 'Engineer', 'Build quickly and boost nearby defenses.'),
    {
      id: 'machinist', name: 'Machinist', roleTag: 'Gunner',
      desc: 'Deploy tougher, longer-lived Sentries at the cost of mobility and uptime on Overclock.',
      gunMod: { rate: 1.1 },
      qMod: { hp: 1.4, ttl: 1.25, cd: 1.25 },
      rMod: { time: 0.75 },
      statMod: { speed: 0.95 },
      unlockHint: 'Defend a lane with a Sentry.',
    },
  ],
  forge: [
    standard('armorer', 'Armorer', 'Support', 'Protect nearby allies and patch damaged defenses.'),
    {
      id: 'smith', name: 'Siege Smith', roleTag: 'Repair',
      desc: 'Repair more at close range and keep Aegis up longer, but move more slowly.',
      gunMod: { range: 0.9 },
      qMod: { repair: 1.4, r: 0.8 },
      rMod: { time: 1.25 },
      statMod: { hp: 1.2, speed: 0.9 },
      unlockHint: 'Save a damaged structure with Reforge.',
    },
  ],
  cinder: [
    standard('kindler', 'Kindler', 'Pyromancer', 'Ignite the front rank and detonate the pack.'),
    {
      id: 'firebreak', name: 'Firebreak', roleTag: 'Zone control',
      desc: 'Cover a wider front with fire at the cost of direct damage.',
      gunMod: { cone: 1.3, dmg: 0.85 },
      qMod: { width: 1.4, time: 1.25 },
      rMod: { splashR: 1.3, dmg: 0.8 },
      statMod: { speed: 0.95 },
      unlockHint: 'Draw a pack through Flame Wall.',
    },
  ],
  prism: [
    standard('lancer', 'Lancer', 'Marksman', 'Line up piercing shots from a safe distance.'),
    {
      id: 'parallax', name: 'Parallax', roleTag: 'Duelist',
      desc: 'Fire faster at shorter range and blink further. Orbital Beam strikes a narrower lane.',
      gunMod: { range: 0.75, rate: 1.4, dmg: 0.8 },
      qMod: { dist: 1.25, ttl: 0.7 },
      rMod: { width: 0.75, windup: 0.6 },
      statMod: { speed: 1.05 },
      unlockHint: 'Bait enemies into a lane with Decoy Blink.',
    },
  ],
  bramble: [
    standard('briar', 'Briar', 'Controller', 'Trap a pack and bounce chakrams between its members.'),
    {
      id: 'hedge', name: 'Hedge Warden', roleTag: 'Protector',
      desc: 'Hold enemies longer and shelter more allies at the cost of chakram damage.',
      gunMod: { dmg: 0.85, bounceRange: 1.15 },
      qMod: { root: 1.3, cd: 1.1 },
      rMod: { r: 1.25, time: 1.15 },
      statMod: { speed: 0.95 },
      unlockHint: 'Shield an ally with Thorn Dome.',
    },
  ],
};

/** `h.aspect` is a place in the hero's list; anything else is the first, the plain kit.
 * Pass a larger table (sim.js merges the Thaw Aspects in) to read past this file's two. */
export function aspectOf(h, aspectsTable = HERO_ASPECTS) {
  const list = lookup(aspectsTable, h?.kind);
  if (!list) return null;
  return list[Number.isInteger(h.aspect) && h.aspect > 0 && h.aspect < list.length ? h.aspect : 0] ?? null;
}

function scaled(base, mods) {
  const result = { ...base };
  for (const [key, mult] of Object.entries(mods)) {
    if (Number.isFinite(base[key])) result[key] = base[key] * mult;
  }
  return result;
}

/** Pass HEROES[h.kind] for a classic hero. Treat the result as read-only. */
export function applyAspectToHeroDef(h, base = EXTRA_HEROES[h?.kind], aspectsTable = HERO_ASPECTS) {
  const aspect = aspectOf(h, aspectsTable);
  if (!aspect || !base) return null;
  if (aspect === aspectsTable[h.kind][0]) return base;
  return {
    ...scaled(base, aspect.statMod),
    gun: scaled(base.gun, aspect.gunMod),
    q: scaled(base.q, aspect.qMod),
    r: scaled(base.r, aspect.rMod),
  };
}

/** A loadout comparison, keeping the actual stat numbers alongside the prose. */
export function describeAspect(h, base = EXTRA_HEROES[h?.kind], aspectsTable = HERO_ASPECTS) {
  const aspect = aspectOf(h, aspectsTable);
  if (!aspect) return null;
  const def = applyAspectToHeroDef(h, base, aspectsTable);
  const changes = [];
  for (const part of ['stat', 'gun', 'q', 'r']) {
    for (const [key, mult] of Object.entries(aspect[part + 'Mod'])) {
      const change = { part, key, mult };
      if (base) {
        change.before = (part === 'stat' ? base : base[part])[key];
        change.after = (part === 'stat' ? def : def[part])[key];
      }
      changes.push(change);
    }
  }
  const { id, name, roleTag, desc, unlockHint } = aspect;
  return { id, name, roleTag, desc, unlockHint, changes };
}

export const EXTRA_STRUCTS = {
  mortar: {
    name: 'Flame Mortar', cost: 55, hp: 140, blocks: true, buildTime: 2.5,
    range: 520, minRange: 120, dmg: 46, rate: 0.65, splashR: 85,
    arc: { flightTime: 0.85, height: 105 },
    burn: { tier: 3, dps: 12, time: 3, r: 75 },
  },
  relay: {
    name: 'Scrap Relay', cost: 45, hp: 125, blocks: true, buildTime: 2,
    scrapPerSec: 0.4, rangeBuff: 1.15, radius: 60, bounty: 18,
  },
  jumppad: {
    name: 'Jump Pad', cost: 25, hp: 100, blocks: false, buildTime: 1,
    launchDist: 240, cd: 4, triggerR: 24,
  },
};

// A rule applies to the second member of each pair. Both ends can display
// the link. Its effect applies once even with several matching neighbors.
export const ADJACENCY_SYNERGIES = {
  shatter_rounds: {
    name: 'Shatter Rounds', pairs: [['frost', 'turret']],
    text: 'Turrets deal 25% more damage to chilled targets',
    effect: { chilledDmg: 1.25 },
  },
  reinforced_plating: {
    name: 'Reinforced Plating', pairs: [['shield', 'wall']],
    text: 'Walls take 20% less damage',
    effect: { taken: 0.8 },
  },
  overcharged_relay: {
    name: 'Overcharged Relay', pairs: [['relay', 'turret'], ['relay', 'mortar']],
    text: 'Turrets and mortars gain 15% range',
    effect: { range: EXTRA_STRUCTS.relay.rangeBuff },
  },
  ember_conduit: {
    name: 'Ember Conduit', pairs: [['frost', 'mortar'], ['shield', 'relay']],
    text: 'Mortars fire 15% faster or relays generate 15% more Scrap',
    effect: { output: 1.15 },
  },
};

function pairRulesOf(table) {
  const pairs = new Map();
  for (const [kind, rule] of Object.entries(table)) {
    for (const [source, target] of rule.pairs) {
      pairs.set(source + ':' + target, { kind, target });
      pairs.set(target + ':' + source, { kind, target });
    }
  }
  return { table, pairs };
}
const baseRules = pairRulesOf(ADJACENCY_SYNERGIES);
// One rule set for each extra table, made the first time it is passed.
const extraRules = new WeakMap();
function rulesWith(extra) {
  if (!extra) return baseRules;
  if (!extraRules.has(extra)) extraRules.set(extra, pairRulesOf({ ...ADJACENCY_SYNERGIES, ...extra }));
  return extraRules.get(extra);
}

function geometricOrder(a, b) {
  return a.cy - b.cy || a.cx - b.cx || a.id - b.id;
}

// A piece on a clock (a Sentry) links only when it is marked `linked`, as a Bargewright's is.
function finished(st) {
  return st && !st.dead && st.hp > 0 && (st.wait ?? 0) <= 0 && (!(st.ttl > 0) || st.linked === true) &&
    Number.isInteger(st.team) && st.team >= 0 && Number.isInteger(st.id) &&
    Number.isInteger(st.cx) && Number.isInteger(st.cy);
}

function recordNeighbor(row, neighbor, kind) {
  row.neighbors.push(neighbor);
  if (!row.counts[kind]) row.synergies.push(kind);
  row.counts[kind] = (row.counts[kind] ?? 0) + 1;
}

function connect(graph, a, b, rules) {
  if (a.team !== b.team) return;
  const rule = rules.pairs.get(a.type + ':' + b.type);
  if (!rule) return;
  const { kind, target } = rule;
  const recipient = a.type === target ? a.id : b.id;
  const diagonal = a.cx !== b.cx && a.cy !== b.cy;
  graph.links.push({ a: a.id, b: b.id, kind, team: a.team, diagonal, recipient });
  const counts = graph.countsByTeam[a.team];
  counts[kind] = (counts[kind] ?? 0) + 1;
  recordNeighbor(graph.byId[a.id], b.id, kind);
  recordNeighbor(graph.byId[b.id], a.id, kind);
  Object.assign(graph.byId[recipient].effects, rules.table[kind].effect);
}

/**
 * Derive a graph from the current live pieces. Recompute when a build
 * finishes too, since a wait countdown can expire without changing s.sv.
 * Link endpoints a,b and each neighbor list use row-major geometric order.
 * Team counts count links, including repeated providers for one recipient.
 * Only finished pieces appear in byId, including those with no active link.
 * `extraSynergies` adds rules of the same shape to this file's own.
 */
export function computeAdjacencies(structs, extraSynergies) {
  const rules = rulesWith(extraSynergies);
  const graph = { byId: {}, links: [], countsByTeam: {} };
  const { byId, countsByTeam } = graph;
  const cells = new Map();
  const pieces = structs.filter(finished).sort(geometricOrder);
  for (const st of pieces) {
    if (byId[st.id]) continue;
    const cell = st.cx + ',' + st.cy;
    if (!cells.has(cell)) cells.set(cell, []);
    cells.get(cell).push(st);
    byId[st.id] = { neighbors: [], synergies: [], counts: {}, effects: {} };
    countsByTeam[st.team] ??= {};
  }

  // Only look forward in reading order, so every edge is visited once.
  const offsets = [[1, 0], [-1, 1], [0, 1], [1, 1]];
  for (const group of cells.values()) {
    for (const a of group) {
      for (const [dx, dy] of offsets) {
        const next = cells.get((a.cx + dx) + ',' + (a.cy + dy));
        if (!next) continue;
        for (const b of next) connect(graph, a, b, rules);
      }
    }
  }
  return graph;
}

/** List compatible partners for a build ghost or a structure tooltip. */
export function describeAdjacency(type, extraSynergies) {
  const options = [];
  for (const [kind, { name, text, pairs }] of Object.entries(rulesWith(extraSynergies).table)) {
    for (const [source, target] of pairs) {
      if (type !== source && type !== target) continue;
      options.push({ kind, name, text, partner: type === source ? target : source, recipient: target });
    }
  }
  return options;
}

export const EXTRA_ENEMIES = {
  sapper: {
    name: 'Sapper', hp: 65, speed: 115, dmg: 14, rate: 1, r: 12, bounty: 3,
    fuse: { time: 0.9, triggerR: 42, r: 85, dmg: 45, structMult: 4, suicide: true },
  },
  hexer: {
    name: 'Hexer', hp: 90, speed: 72, dmg: 9, rate: 0.75, r: 14, bounty: 4, range: 225,
    aura: { every: 7, channel: 1.2, r: 180, shield: 24, speed: 1.2, time: 4, maxTargets: 6 },
  },
  burrower: {
    name: 'Burrower', hp: 145, speed: 90, dmg: 17, rate: 0.9, r: 15, bounty: 3,
    tunnel: { every: 8, dist: 120, crackTime: 1.1, travelTime: 0.6, r: 55, dmg: 20 },
  },
  leech: {
    name: 'Leech', hp: 75, speed: 105, dmg: 11, rate: 1.1, r: 11, bounty: 2,
    drain: { heroShield: 18, emberShield: 30, healMult: 0.5 },
  },
};

export const EXTRA_BOSSES = {
  leviathan: {
    name: 'Iron Leviathan', boss: true,
    hp: 2800, speed: 40, dmg: 36, rate: 0.55, r: 36, bounty: 8, structMult: 2,
    turrets: {
      count: 2, offset: 65, hp: 260, range: 285, dmg: 12, rate: 1.25, speed: 480,
      shieldPerTurret: 0.2,
    },
  },
  void_weaver: {
    name: 'Void Weaver', boss: true,
    hp: 2250, speed: 56, dmg: 27, rate: 0.65, r: 30, bounty: 8, structMult: 1.5,
    split: { at: 0.5, count: 2, hpMult: 0.2, dmgMult: 0.5, offset: 100, ttl: 12 },
    beam: { every: 7, windup: 1.1, time: 2, range: 360, width: 36, sweep: Math.PI * 0.6, dps: 32 },
  },
};

/** Common targeting and warning data. Nothing here advances an enemy timer. */
export function enemyBehaviorProfile(type) {
  const def = lookup(EXTRA_ENEMIES, type) ?? lookup(EXTRA_BOSSES, type);
  if (!def) return null;
  const base = { type, name: def.name, boss: !!def.boss, reach: def.range ?? def.r };
  switch (type) {
    case 'sapper':
      return {
        ...base, priority: 'wall', mechanic: 'fuse',
        warning: def.fuse.time, radius: def.fuse.r, reach: def.fuse.triggerR,
      };
    case 'hexer':
      return {
        ...base, priority: 'pack', mechanic: 'aura',
        warning: def.aura.channel, radius: def.aura.r,
      };
    case 'burrower':
      return {
        ...base, priority: 'outer_wall', mechanic: 'tunnel',
        warning: def.tunnel.crackTime, radius: def.tunnel.r,
      };
    case 'leech':
      return {
        ...base, priority: 'shield', mechanic: 'drain',
        warning: 0, radius: def.r,
      };
    case 'leviathan':
      return {
        ...base, priority: 'ember', mechanic: 'turrets',
        warning: 0, radius: def.turrets.offset + def.turrets.range,
      };
    case 'void_weaver':
      return {
        ...base, priority: 'ember', mechanic: 'beam',
        warning: def.beam.windup, radius: def.beam.range,
      };
  }
}

/** Read phase triggers from a scaled enemy's current hp/max and encounter flags.
 * The caller records splitDone after spawning mirages, including across heals.
 */
export function bossPhaseConfig(type, state = {}) {
  const boss = lookup(EXTRA_BOSSES, type);
  if (!boss) return null;
  const max = state.max ?? boss.hp;
  const hp = state.hp ?? max;
  if (hp <= 0 || max <= 0) return { phase: 'dead', taken: 1 };
  if (boss.turrets) {
    const { count, shieldPerTurret } = boss.turrets;
    const active = Math.min(count, Math.max(0, Math.floor(state.turretsAlive ?? count)));
    return {
      phase: active ? 'shielded' : 'exposed',
      turretsAlive: active,
      taken: 1 - active * shieldPerTurret,
    };
  }
  const shouldSplit = !state.splitDone && hp <= max * boss.split.at;
  return {
    phase: state.splitDone || shouldSplit ? 'mirage' : 'weaving',
    taken: 1,
    spawnMirages: shouldSplit ? boss.split.count : 0,
    mirageHp: Math.round(max * boss.split.hpMult),
    beam: boss.beam,
  };
}

export const EXTRA_ECLIPSES = {
  solar_flare: {
    name: 'Solar Flare', phase: 'day',
    text: 'Solar strikes fall by day, and Scrap pays 30% more until dusk',
    scrapMult: 1.3, every: 6, windup: 1.5, r: 105, dmg: 32,
  },
  phantom_fog: {
    name: 'Phantom Fog', phase: 'night',
    text: 'Vision is halved and the minimap shows only nearby threats',
    vision: 0.5, minimap: 0.35,
  },
  twin_moon: {
    name: 'Twin Moon', phase: 'night',
    text: 'A pair of smaller bosses marches on each Ember',
    minibosses: 2, bossHp: 0.4, bossDmg: 0.65, bossSize: 0.75,
  },
};

/** A preview can omit phase. During play inactive fields revert to identity. */
export function eclipseRuleSummary(id, phase) {
  const def = lookup(EXTRA_ECLIPSES, id);
  if (!def) return null;
  const active = phase === undefined || def.phase === phase;
  const rules = active ? def : {};
  return {
    id, name: def.name, text: def.text, phase: def.phase, active,
    scrapMult: rules.scrapMult ?? 1,
    vision: rules.vision ?? 1,
    minimap: rules.minimap ?? 1,
    minibosses: rules.minibosses ?? 0,
    bossHp: rules.bossHp ?? 1,
    bossDmg: rules.bossDmg ?? 1,
    bossSize: rules.bossSize ?? 1,
    hazard: rules.every ? {
      every: rules.every, windup: rules.windup, r: rules.r, dmg: rules.dmg,
    } : null,
  };
}

// Relic stats use fractions for additive bonuses, e.g. 0.2 is +20%.
// Fixed trigger conditions stay outside the scalable stats.
export const EXTRA_RELICS = {
  cryo_core: {
    name: 'Cryo Core', tier: 1, tag: 'frost',
    text: 'Gun hits chill enemies for 0.6 s',
    stats: { chillTime: 0.6 },
  },
  ember_heart: {
    name: 'Ember Heart', tier: 2, tag: 'recovery',
    text: 'Recover 5 HP per second near your Ember',
    stats: { emberRegen: 5, emberRadius: 220 },
  },
  ricochet: {
    name: 'Ricochet', tier: 2, tag: 'gun',
    text: 'Shots bounce once for 45% damage',
    stats: { bounceDmg: 0.45, bounceRange: 135 },
  },
  aegis_weave: {
    name: 'Aegis Weave', tier: 2, tag: 'shield',
    text: 'Gain 25 shield for 3 s after using Q',
    stats: { qShield: 25, qShieldTime: 3 },
  },
  bounty_hunter: {
    name: 'Bounty Hunter', tier: 1, tag: 'scrap',
    text: 'Gain 6 extra Scrap per Elite kill and 15 per boss',
    stats: { eliteScrap: 6, bossScrap: 15 },
  },
  adrenaline: {
    name: 'Adrenaline', tier: 1, tag: 'haste',
    text: 'Move 20% faster for 2 s after a kill',
    stats: { killSpeed: 0.2, killSpeedTime: 2 },
  },
  siege_breaker: {
    name: 'Siege Breaker', tier: 2, tag: 'siege',
    text: 'Deal 35% more gun damage to rival structures',
    stats: { structDmg: 0.35 },
  },
  phase_cloak: {
    name: 'Phase Cloak', tier: 3, tag: 'shield',
    text: 'Take 40% less damage for the first 0.8 s of a sprint',
    stats: { sprintReduction: 0.4, cloakTime: 0.8 },
  },
  tesla_pylon: {
    name: 'Tesla Pylon', tier: 3, tag: 'arc',
    text: 'Frost Pylons arc for 14 damage every second',
    stats: { pylonArcDmg: 14, pylonArcRange: 180 },
  },
  scrap_magnet: {
    name: 'Scrap Magnet', tier: 1, tag: 'scrap',
    text: 'Collect Scrap from 80 units further away',
    stats: { scrapReach: 80 },
  },
  berserker: {
    name: 'Berserker', tier: 2, tag: 'gun',
    text: 'Fire 25% faster below half health',
    stats: { lowHpRate: 0.25 },
  },
  chrono_shard: {
    name: 'Chrono Shard', tier: 3, tag: 'haste',
    text: 'Kills cut 0.4 s from the remaining Q cooldown',
    stats: { killQCut: 0.4 },
  },
};

export const EXTRA_SYNERGIES = {
  shatter_storm: {
    name: 'Shatter Storm', req: ['cryo_core', 'ricochet'],
    text: 'Chilled foes burst on death for 24 damage',
    effect: { shatterDmg: 24, shatterRadius: 85 },
  },
  phoenix_protocol: {
    name: 'Phoenix Protocol', req: ['ember_heart', 'aegis_weave'],
    text: 'Respawn 2 seconds sooner with 50 shield',
    effect: { respawnCut: 2, respawnShield: 50 },
  },
  chain_lightning: {
    name: 'Chain Lightning', req: ['tesla_pylon', 'arc_coil'],
    text: 'Arcs jump to an extra foe for 60% damage',
    effect: { extraArc: 1, chainDmg: 0.6 },
  },
  iron_fortress: {
    name: 'Iron Fortress', req: ['fortifier', 'siege_breaker'],
    text: 'Friendly walls within 200 units take 20% less damage',
    effect: { wallRadius: 200, wallReduction: 0.2 },
  },
  greed_engine: {
    name: 'Greed Engine', req: ['scrap_magnet', 'bounty_hunter'],
    text: 'Scrap drops are worth 30% more',
    effect: { dropBonus: 0.3 },
  },
  time_warp: {
    name: 'Time Warp', req: ['chrono_shard', 'overcharge'],
    text: 'Using your Ultimate clears Q cooldown and grants 3 s of haste',
    effect: { qReset: true, haste: 0.25, hasteTime: 3 },
  },
};

function lookup(table, id) {
  return typeof id === 'string' && Object.hasOwn(table, id) ? table[id] : null;
}

/** Accept a snapshot hero or a draft preview's list of relic IDs. */
function ownedRelics(h) {
  return new Set(Array.isArray(h) ? h : h?.relics ?? []);
}

/** Expansion effects only. Multiple copies of one relic never trigger a duo. */
export function computeSynergyEffects(h) {
  const owned = ownedRelics(h);
  const active = [], effects = {};
  for (const [id, synergy] of Object.entries(EXTRA_SYNERGIES)) {
    if (synergy.req.every(key => owned.has(key))) {
      active.push(id);
      Object.assign(effects, synergy.effect);
    }
  }
  return { active, effects };
}

/** Include classic partners in draft previews by passing the merged RELICS. */
export function describeRelic(id, h, relics = EXTRA_RELICS) {
  const def = lookup(relics, id);
  if (!def) return null;
  const owned = ownedRelics(h);
  const empowered = owned.has(id) && !!h?.empowered?.includes(id);
  const stats = {};
  for (const [key, value] of Object.entries(def.stats ?? {})) {
    stats[key] = value * (empowered ? 1.25 : 1);
  }
  const duos = [];
  for (const [kind, duo] of Object.entries(EXTRA_SYNERGIES)) {
    if (!duo.req.includes(id)) continue;
    const partner = duo.req.find(key => key !== id);
    duos.push({
      kind, name: duo.name, partner, text: duo.text,
      active: owned.has(id) && owned.has(partner),
      completes: !owned.has(id) && owned.has(partner),
    });
  }
  return { ...def, id, owned: owned.has(id), empowered, stats, duos };
}

/** Per-volley numbers are for the first target, before conditional bonuses,
 * burning, splash and bounces. Stats and effects list expansion bonuses only.
 */
export function heroBuildSummary(h, base = EXTRA_HEROES[h?.kind], aspectsTable = HERO_ASPECTS) {
  const def = applyAspectToHeroDef(h, base, aspectsTable);
  if (!def) return null;
  const owned = ownedRelics(h);
  const stats = {};
  for (const id of Object.keys(EXTRA_RELICS)) {
    if (owned.has(id)) Object.assign(stats, describeRelic(id, h).stats);
  }
  const { active, effects } = computeSynergyEffects(h);
  const volley = def.gun.dmg * def.gun.pellets;
  return {
    kind: h.kind, name: def.name, aspect: aspectOf(h, aspectsTable).id,
    hp: def.hp, speed: def.speed, range: def.gun.range,
    volley, dps: volley * def.gun.rate, qCooldown: def.q.cd,
    stats, synergies: active, effects,
  };
}

export const EXTRA_SHRINES = {
  merchant_anvil: {
    name: "Merchant's Anvil",
    text: 'Spend team Scrap on an Ember repair, a Relic upgrade or a bonus draft',
    costs: { repair: 25, empower: 40, draft: 55 },
    offers: [
      { id: 'repair', name: 'Rekindle', text: 'Restore up to 200 Ember HP', heal: 200 },
      { id: 'empower', name: 'Temper', text: 'Empower one of your Relics', empower: 1 },
      { id: 'draft', name: 'Mystery Chest', text: 'Draft a Relic up to a cap of eight', cap: 8 },
    ],
  },
};

/**
 * Quote one purchase against the current team and hero. Do not spend, roll or
 * queue a reward. The server can recheck the quote when a channel completes.
 * An empower quote lists eligible targets in inventory order for a seeded pick.
 */
export function evaluateMerchantOffer(id, team, hero) {
  const { offers, costs } = EXTRA_SHRINES.merchant_anvil;
  const offer = offers.find(row => row.id === id);
  if (!offer) return { id, ok: false, reason: 'unknown' };
  const cost = costs[id];
  const scrap = Number.isFinite(team?.scrap) ? team.scrap : 0;
  const quote = { id, cost, shortfall: Math.max(0, cost - scrap) };
  const reject = reason => ({ ...quote, ok: false, reason });
  if (!team || team.alive === false || team.ember?.hp <= 0) return reject('eliminated');
  if (!hero || hero.out || hero.alive === false) return reject('unavailable');
  if (quote.shortfall) return reject('scrap');

  const reward = {};
  if (offer.heal) {
    const missing = team.ember?.max - team.ember?.hp;
    if (!(missing > 0)) return reject('full');
    reward.heal = Math.min(offer.heal, missing);
  } else if (offer.empower) {
    const empowered = new Set(hero.empowered);
    reward.targets = [...ownedRelics(hero)].filter(key => !empowered.has(key));
    if (!reward.targets.length) return reject('no_target');
  } else {
    if (ownedRelics(hero).size >= offer.cap) return reject('cap');
    if (hero.draft && (hero.pendingDrafts ?? 0) >= 4) return reject('queue_full');
    reward.draftCap = offer.cap;
  }
  return { ...quote, ok: true, reason: null, remaining: scrap - cost, reward };
}

export const CONVOY_DEF = {
  name: 'Armored Convoy',
  spawnDelay: 6, hp: 720, speed: 80,
  escorts: [
    { type: 'breaker', count: 1 },
    { type: 'spitter', count: 2 },
    { type: 'skitter', count: 3 },
  ],
  scrapReward: 60, relicChest: true,
  // A circuit around the center of the classic arena. Paths on other maps
  // can supply their own world coordinates to the sampling helpers.
  route: [
    { x: 1800, y: 1420 },
    { x: 2150, y: 2020 },
    { x: 1450, y: 2020 },
    { x: 1800, y: 1420 },
  ],
  waveMod: 3, minWave: 3, ttl: 30,
};

export const EXTRA_PINGS = ['build', 'heal', 'boss'];

/** s.wave counts completed nights during daytime. Leave spawn-once tracking
 * to the caller so a destroyed convoy cannot respawn in the same window.
 */
export function convoyWindow(wave, dayElapsed, def = CONVOY_DEF) {
  const scheduled = Number.isInteger(wave) && wave >= def.minWave && wave % def.waveMod === 0;
  if (!scheduled) return null;
  const age = dayElapsed - def.spawnDelay;
  return {
    active: age >= 0 && age < def.ttl,
    untilSpawn: Math.max(0, -age),
    age: Math.max(0, age),
    remaining: Math.max(0, def.ttl - Math.max(0, age)),
  };
}

function segmentLength(a, b) {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

export function convoyRouteLength(route = CONVOY_DEF.route) {
  let distance = 0;
  for (let i = 1; i < route.length; i++) distance += segmentLength(route[i - 1], route[i]);
  return distance;
}

/** Sample normalized distance along a polyline. Duplicate waypoints are
 * harmless. At a bend the heading belongs to the outgoing segment.
 */
export function convoyPathPoint(progress, route = CONVOY_DEF.route) {
  if (!route.length || !Number.isFinite(progress)) return null;
  const length = convoyRouteLength(route);
  if (!length) return { x: route[0].x, y: route[0].y, angle: 0, segment: 0 };
  const t = Math.min(1, Math.max(0, progress));
  const target = t * length;
  let start = 0;
  for (let i = 1; i < route.length; i++) {
    const a = route[i - 1], b = route[i];
    const span = segmentLength(a, b);
    if (!span) continue;
    const end = start + span;
    if (target < end || end === length) {
      const local = t === 1 ? 1 : (target - start) / span;
      const dx = b.x - a.x, dy = b.y - a.y;
      return {
        x: a.x + dx * local, y: a.y + dy * local,
        angle: Math.atan2(dy, dx), segment: i - 1,
      };
    }
    start = end;
  }
}

/** Time in seconds since spawn. The convoy waits at the last point until TTL. */
export function convoyPosition(age, def = CONVOY_DEF) {
  if (!Number.isFinite(age) || age < 0 || age >= def.ttl) return null;
  const length = convoyRouteLength(def.route);
  const progress = length ? Math.min(1, age * def.speed / length) : 1;
  const point = convoyPathPoint(progress, def.route);
  return point && { ...point, progress, arrived: progress === 1 };
}

/** Read operational stats without modifying the structure or caching bonuses
 * on the snapshot. The simulation still handles tier scaling of damage/HP.
 */
export function structureProfile(st, graph, defs = EXTRA_STRUCTS) {
  const def = lookup(defs, st?.type);
  if (!def) return null;
  const active = finished(st);
  const effects = active ? graph?.byId[st.id]?.effects ?? {} : {};
  const result = {
    active, blocks: def.blocks, taken: effects.taken ?? 1,
    chilledDmg: effects.chilledDmg ?? 1,
  };
  if (def.range) {
    const extra = st.type === 'turret' && st.tier === 3 ? 40 : 0;
    result.range = (def.range + extra) * (effects.range ?? 1);
  }
  if (st.type === 'mortar') {
    result.minRange = def.minRange;
    result.rate = def.rate * (effects.output ?? 1);
    result.burn = st.tier >= def.burn.tier ? def.burn : null;
  }
  if (st.type === 'relay') result.scrapPerSec = def.scrapPerSec * (effects.output ?? 1);
  if (st.type === 'jumppad') result.ready = active && !(st.cd > 0);
  return result;
}

/** Test the annular firing area against the target's center. */
export function mortarCanReach(st, target, graph) {
  if (st?.type !== 'mortar' || !target) return false;
  const { active, range, minRange } = structureProfile(st, graph);
  const dist2 = (target.x - st.x) ** 2 + (target.y - st.y) ** 2;
  return active && dist2 >= minRange ** 2 && dist2 <= range ** 2;
}

/** World position and visual height are separate so a flying shell never
 * changes the ground position of its splash when the camera moves.
 */
export function mortarPathPoint(from, to, age) {
  const { height, flightTime } = EXTRA_STRUCTS.mortar.arc;
  const t = Math.max(0, Math.min(1, age / flightTime));
  return {
    x: from.x + (to.x - from.x) * t,
    y: from.y + (to.y - from.y) * t,
    height: 4 * height * t * (1 - t),
    landed: t === 1,
  };
}

/** Proposed destination only. The caller clips it to the current map. */
export function jumpPadDestination(st, hero) {
  if (st?.type !== 'jumppad' || !structureProfile(st).ready) return null;
  if (!hero?.alive || hero.out || hero.team !== st.team) return null;
  const { launchDist, triggerR } = EXTRA_STRUCTS.jumppad;
  if (Math.hypot(hero.x - st.x, hero.y - st.y) > triggerR) return null;
  const angle = Number.isFinite(st.aim) && st.aim !== 0 ? st.aim : (hero.aim ?? st.aim ?? 0);
  return {
    x: hero.x + Math.cos(angle) * launchDist,
    y: hero.y + Math.sin(angle) * launchDist,
  };
}

// Keep external IDs separate from the definitions to avoid importing sim.js.
// Tests check these references against the actual classic tables.
const classicRelics = [
  'hollowpoint', 'rapidbolt', 'pierce', 'vampiric', 'overcharge', 'thorns',
  'swiftstep', 'salvager', 'fortifier', 'executioner', 'capacitor', 'arc_coil',
];
const classicStructs = ['wall', 'turret', 'spikes', 'shield', 'frost'];
const classicEnemies = ['skitter', 'spitter', 'breaker'];

const tables = {
  heroes: EXTRA_HEROES,
  aspects: HERO_ASPECTS,
  structs: EXTRA_STRUCTS,
  adjacency: ADJACENCY_SYNERGIES,
  enemies: EXTRA_ENEMIES,
  bosses: EXTRA_BOSSES,
  eclipses: EXTRA_ECLIPSES,
  relics: EXTRA_RELICS,
  synergies: EXTRA_SYNERGIES,
  shrines: EXTRA_SHRINES,
  convoy: CONVOY_DEF,
  pings: EXTRA_PINGS,
};

/** IDs in display order, suitable for checking asset coverage or building menus. */
export function contentManifest() {
  return {
    heroes: [...EXTRA_HERO_IDS],
    aspects: Object.fromEntries(Object.entries(HERO_ASPECTS).map(([kind, pair]) =>
      [kind, pair.map(aspect => aspect.id)])),
    structs: Object.keys(EXTRA_STRUCTS),
    adjacency: Object.keys(ADJACENCY_SYNERGIES),
    enemies: Object.keys(EXTRA_ENEMIES),
    bosses: Object.keys(EXTRA_BOSSES),
    eclipses: Object.keys(EXTRA_ECLIPSES),
    relics: Object.keys(EXTRA_RELICS),
    synergies: Object.keys(EXTRA_SYNERGIES),
    shrines: Object.keys(EXTRA_SHRINES),
    offers: EXTRA_SHRINES.merchant_anvil.offers.map(offer => offer.id),
    escorts: CONVOY_DEF.escorts.map(escort => escort.type),
    pings: [...EXTRA_PINGS],
  };
}

/** Check definitions and cross-table references without modifying global data.
 * Supply replacement tables by manifest key when validating proposed content.
 * Errors carry paths suitable for display in a test or an authoring tool.
 */
export function validateContentTables(overrides = {}) {
  const data = { ...tables, ...overrides };
  const errors = [];
  const fail = (path, message) => errors.push(path + ': ' + message);
  const record = value => value && typeof value === 'object' && !Array.isArray(value);
  const positive = value => Number.isFinite(value) && value > 0;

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

  function distinctIds(path, ids) {
    const seen = new Set();
    for (const id of ids) {
      if (typeof id !== 'string' || !/^[a-z][a-z0-9_]*$/.test(id)) fail(path, 'invalid id ' + id);
      if (seen.has(id)) fail(path, 'duplicate id ' + id);
      seen.add(id);
    }
  }

  // Scalar keys are combined into flat maps by the summary helpers. Reject
  // collisions so the order in which a player found Relics cannot matter.
  function uniqueEffects(group, field) {
    const seen = new Set();
    for (const [id, row] of Object.entries(data[group])) {
      const path = group + '.' + id + '.' + field;
      const values = row[field];
      if (!record(values) || !Object.keys(values).length) {
        fail(path, 'missing modifiers');
        continue;
      }
      for (const [key, value] of Object.entries(values)) {
        if (seen.has(key)) fail(path, 'duplicate modifier ' + key);
        if (!positive(value) && !(field === 'effect' && value === true)) fail(path, 'invalid modifier ' + key);
        seen.add(key);
      }
    }
  }

  for (const [group, rows] of Object.entries(data)) {
    if (group === 'convoy' || group === 'pings') continue;
    if (!record(rows)) {
      fail(group, 'expected a table');
      continue;
    }
    distinctIds(group, Object.keys(rows));
    for (const [id, row] of Object.entries(rows)) {
      const path = group + '.' + id;
      if (group === 'aspects') {
        if (!Array.isArray(row) || row.length !== 2) fail(path, 'expected two aspects');
      } else {
        if (!record(row)) fail(path, 'expected a definition');
        strings(path, row, ['name']);
      }
    }
  }
  if (errors.length) return errors;

  for (const kind of [...EXTRA_HERO_IDS, 'anvil', 'dart', 'patch', 'cog', 'forge']) {
    if (!Object.hasOwn(data.aspects, kind)) fail('aspects', 'missing ' + kind);
  }
  for (const kind of EXTRA_HERO_IDS) {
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
  for (const [kind, pair] of Object.entries(data.aspects)) {
    for (const [index, aspect] of pair.entries()) {
      const path = 'aspects.' + kind + '.' + index;
      strings(path, aspect, ['id', 'name', 'roleTag', 'desc', 'unlockHint']);
      aspectIds.push(aspect?.id);
      for (const field of ['gunMod', 'qMod', 'rMod', 'statMod']) {
        const mods = aspect?.[field];
        if (!record(mods)) {
          fail(path, 'missing ' + field);
          continue;
        }
        const hero = data.heroes[kind];
        const base = field === 'statMod' ? hero : hero?.[field.slice(0, -3)];
        for (const [key, value] of Object.entries(mods)) {
          if (!positive(value) || (!index && value !== 1)) fail(path, 'invalid ' + field + '.' + key);
          if (hero && !Number.isFinite(base?.[key])) fail(path, 'unknown stat ' + key);
        }
      }
    }
  }
  distinctIds('aspects', aspectIds);

  for (const [id, def] of Object.entries(data.structs)) {
    numbers('structs.' + id, def, ['cost', 'hp', 'buildTime']);
    if (typeof def.blocks !== 'boolean') fail('structs.' + id, 'invalid blocks');
  }
  const { mortar, relay, jumppad } = data.structs;
  numbers('structs.mortar', mortar, ['range', 'minRange', 'rate', 'dmg', 'splashR']);
  if (mortar?.minRange >= mortar?.range) fail('structs.mortar', 'empty firing area');
  numbers('structs.mortar.arc', mortar?.arc, ['height', 'flightTime']);
  numbers('structs.mortar.burn', mortar?.burn, ['dps', 'time', 'r']);
  numbers('structs.relay', relay, ['scrapPerSec', 'rangeBuff', 'radius', 'bounty']);
  numbers('structs.jumppad', jumppad, ['launchDist', 'cd', 'triggerR']);

  const structs = new Set([...classicStructs, ...Object.keys(data.structs)]);
  const relics = new Set([...classicRelics, ...Object.keys(data.relics)]);
  function validatePairs(group, valid, pairsOf) {
    const used = new Set();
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
  uniqueEffects('adjacency', 'effect');
  uniqueEffects('synergies', 'effect');
  uniqueEffects('relics', 'stats');
  for (const [id, def] of Object.entries(data.relics)) {
    strings('relics.' + id, def, ['text', 'tag']);
    if (![1, 2, 3].includes(def.tier)) fail('relics.' + id, 'invalid tier');
    if (classicRelics.includes(id)) fail('relics', 'classic id ' + id);
  }

  for (const group of ['enemies', 'bosses']) {
    for (const [id, def] of Object.entries(data[group])) {
      const path = group + '.' + id;
      numbers(path, def, ['hp', 'speed', 'dmg', 'rate', 'r', 'bounty']);
      if (!!def.boss !== (group === 'bosses')) fail(path, 'wrong boss flag');
    }
  }
  numbers('enemies.sapper.fuse', data.enemies.sapper?.fuse, ['time', 'triggerR', 'r', 'dmg', 'structMult']);
  numbers('enemies.hexer.aura', data.enemies.hexer?.aura, ['every', 'channel', 'r', 'shield', 'speed', 'time']);
  numbers('enemies.burrower.tunnel', data.enemies.burrower?.tunnel, ['dist', 'crackTime', 'travelTime']);
  numbers('enemies.leech.drain', data.enemies.leech?.drain, ['heroShield', 'emberShield', 'healMult']);
  numbers('bosses.void_weaver.beam', data.bosses.void_weaver?.beam,
    ['every', 'windup', 'time', 'range', 'width', 'sweep', 'dps']);
  const turrets = data.bosses.leviathan?.turrets;
  const split = data.bosses.void_weaver?.split;
  numbers('bosses.leviathan.turrets', turrets, ['count', 'hp', 'shieldPerTurret']);
  if (turrets && turrets.count * turrets.shieldPerTurret >= 1) fail('bosses.leviathan', 'invulnerable');
  numbers('bosses.void_weaver.split', split, ['count', 'at', 'hpMult', 'dmgMult']);
  if (split?.at >= 1) fail('bosses.void_weaver', 'split at spawn');
  for (const [id, def] of Object.entries(data.eclipses)) {
    strings('eclipses.' + id, def, ['text']);
    if (!['day', 'night'].includes(def.phase)) fail('eclipses.' + id, 'invalid phase');
  }
  numbers('eclipses.solar_flare', data.eclipses.solar_flare, ['scrapMult', 'every', 'windup', 'r', 'dmg']);
  numbers('eclipses.phantom_fog', data.eclipses.phantom_fog, ['vision', 'minimap']);
  numbers('eclipses.twin_moon', data.eclipses.twin_moon, ['minibosses', 'bossHp', 'bossDmg', 'bossSize']);

  const merchant = data.shrines.merchant_anvil;
  strings('shrines.merchant_anvil', merchant, ['text']);
  if (!Array.isArray(merchant?.offers) || !merchant.offers.length || !record(merchant.costs)) {
    fail('shrines.merchant_anvil', 'missing offers or prices');
  } else {
    const ids = merchant.offers.map(row => row?.id);
    distinctIds('offers', ids);
    for (const offer of merchant.offers) {
      strings('offers', offer, ['name', 'text']);
      const cost = merchant.costs[offer?.id];
      if (!Number.isInteger(cost) || cost <= 0) fail('costs', 'invalid price for ' + offer?.id);
    }
    for (const key of Object.keys(merchant.costs)) {
      if (!ids.includes(key)) fail('costs', 'unknown offer ' + key);
    }
  }

  const convoy = data.convoy;
  numbers('convoy', convoy, ['hp', 'speed', 'spawnDelay', 'scrapReward', 'waveMod', 'minWave', 'ttl']);
  if (!Array.isArray(convoy?.route) || convoy.route.length < 2 ||
      convoy.route.some(p => !Number.isFinite(p?.x) || !Number.isFinite(p?.y))) {
    fail('convoy.route', 'expected world coordinates');
  } else {
    const distance = convoyRouteLength(convoy.route);
    if (!distance || distance > convoy.speed * convoy.ttl) fail('convoy.route', 'invalid travel distance');
  }
  if (!Array.isArray(convoy?.escorts) || !convoy.escorts.length) {
    fail('convoy.escorts', 'missing escorts');
  } else {
    for (const escort of convoy.escorts) {
      if (!classicEnemies.includes(escort?.type) && !lookup(data.enemies, escort?.type)) {
        fail('convoy.escorts', 'unknown type');
      }
      if (!Number.isInteger(escort?.count) || escort.count <= 0) fail('convoy.escorts', 'invalid count');
    }
  }
  if (Array.isArray(data.pings)) distinctIds('pings', data.pings);
  else fail('pings', 'expected a list');
  return errors;
}
