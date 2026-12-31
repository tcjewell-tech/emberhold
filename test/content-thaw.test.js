import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  THAW_HERO_IDS, THAW_HEROES, THAW_ASPECTS, THAW_STRUCTS, THAW_ADJACENCY_SYNERGIES,
  THAW_ENEMIES, THAW_BOSSES, THAW_ECLIPSES, THAW_RELICS, THAW_SYNERGIES, RELIC_ARCHETYPES,
  TRIO_RESONANCES, THAW_SHRINES, computeTrioResonances, chorusStanceAt,
  hollowStarRingBlocked, thawContentManifest, validateThawContentTables,
} from '../public/content-thaw.js';
import {
  HERO_ASPECTS, ADJACENCY_SYNERGIES, EXTRA_RELICS, EXTRA_SYNERGIES,
  applyAspectToHeroDef, describeAspect, heroBuildSummary,
} from '../public/content.js';
import {
  HEROES, STRUCTS, RELICS, ENEMIES, ECLIPSES, SYNERGIES, SHRINES,
} from '../public/sim.js';

const json = value => JSON.parse(JSON.stringify(value));
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, a + ' vs ' + b);
const classicFive = ['anvil', 'dart', 'patch', 'cog', 'forge'];
const archetypes = ['pyre', 'bastion', 'hunter', 'tide'];

// sim.js is to spread the Thaw tables into its own. These tests must hold
// before and after that, so "the rest of the game" leaves out the Thaw's ids.
const others = (table, thaw) => Object.keys(table).filter(id => !Object.hasOwn(thaw, id));
const errorsWith = (table, value, change) => {
  const copy = json(value);
  change(copy);
  return validateThawContentTables({ [table]: copy });
};

test('thaw content loads independently and the definitions round-trip as plain JSON', () => {
  const source = readFileSync(new URL('../public/content-thaw.js', import.meta.url), 'utf8')
    .replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, '');
  assert.doesNotMatch(source, /\b(?:import|window|document|setTimeout|setInterval|requestAnimationFrame)\b/);
  assert.doesNotMatch(source, /Math\.random|Date\.now|performance\.now/);
  const data = [
    THAW_HERO_IDS, THAW_HEROES, THAW_ASPECTS, THAW_STRUCTS, THAW_ADJACENCY_SYNERGIES,
    THAW_ENEMIES, THAW_BOSSES, THAW_ECLIPSES, THAW_RELICS, THAW_SYNERGIES,
    RELIC_ARCHETYPES, TRIO_RESONANCES, THAW_SHRINES,
  ];
  assert.deepEqual(json(data), data);
  assert.deepEqual(validateThawContentTables(), []);
});

test('manifest contains exactly the Thaw IDs and a fresh copy of each list', () => {
  const manifest = thawContentManifest();
  assert.deepEqual(manifest, {
    heroes: ['loom', 'vesper', 'kestrel'],
    aspects: {
      loom: ['tidebreaker', 'riptide'], vesper: ['grafter', 'blightwarden'], kestrel: ['skyhand', 'spotter'],
      anvil: ['gatekeeper'], dart: ['harpoonist'], patch: ['botanist'], cog: ['bargewright'], forge: ['ringmaster'],
    },
    structs: ['arc_beacon', 'lamp', 'press'],
    adjacency: ['storm_grid', 'forward_bastion', 'foundry_loop', 'catapult_battery'],
    enemies: ['warden_husk', 'obelisk_bearer', 'tetherer'],
    bosses: ['chorus', 'hollow_star'],
    eclipses: ['shroud_fall', 'tide_surge'],
    relics: [
      'pyre_brand', 'graft_sap', 'tidestone', 'barge_anchor',
      'shatter_lens', 'echo_chime', 'slag_capacitor', 'hearth_compass',
    ],
    synergies: ['living_bastion', 'tempest_surge', 'apex_hunter', 'skyline_raider'],
    archetypes,
    resonances: archetypes,
    shrines: ['root_shrine', 'barge_beacon'],
  });
  assert.deepEqual(THAW_HERO_IDS, ['loom', 'vesper', 'kestrel']);
  assert.deepEqual(Object.keys(THAW_HEROES), THAW_HERO_IDS);
  const before = json(manifest);
  manifest.heroes.reverse();
  manifest.aspects.loom.pop();
  manifest.archetypes.push('junk');
  manifest.relics.length = 0;
  assert.deepEqual(thawContentManifest(), before);
});

test('no Thaw id is already used by the classic game or the first expansion', () => {
  const groups = [
    ['heroes', THAW_HEROES, HEROES], ['structs', THAW_STRUCTS, STRUCTS],
    ['enemies', THAW_ENEMIES, ENEMIES], ['bosses', THAW_BOSSES, ENEMIES],
    ['eclipses', THAW_ECLIPSES, ECLIPSES], ['relics', THAW_RELICS, RELICS],
    ['synergies', THAW_SYNERGIES, SYNERGIES], ['shrines', THAW_SHRINES, SHRINES],
    ['adjacency', THAW_ADJACENCY_SYNERGIES, ADJACENCY_SYNERGIES],
  ];
  for (const [group, thaw, real] of groups) {
    const own = { ...THAW_ENEMIES, ...THAW_BOSSES, ...thaw };
    const used = others(real, own);
    assert.ok(used.length, group);
    // Every real id must be on the module's own list, which it cannot read from sim.js.
    for (const id of used) {
      const errors = errorsWith(group, thaw, t => t[id] = Object.values(t)[0]);
      assert.ok(errors.some(m => m === group + ': id already in use ' + id), group + ' ' + id);
    }
  }
  const errors = errorsWith('enemies', THAW_ENEMIES, t => t.chorus = t.tetherer);
  assert.ok(errors.includes('enemies.chorus: id already in use chorus'));
});

test('the three heroes carry their locked kits and the classic weapon and ability fields', () => {
  const kits = {
    loom: ['Loom', 'Controller', 'Pressure Lance', 'Breakwater Surge', 'Maelstrom Well',
      'Undertow: casting Q grants 2 s slipstream (+18% ally move speed)'],
    vesper: ['Vesper', 'Bio-Alchemist', 'Spore Repeater', 'Seedling Pod', 'Canopy Bloom',
      'Symbiosis: nearby structures and Rootlings regen 4 HP/s within 180 u'],
    kestrel: ['Kestrel', 'Aerial Skirmisher', 'Rivet Carbine', 'Harpoon Tether', 'Provident Salvo',
      'High Ground: ignores ice friction, +50% brush sight, +12% dmg for 3 s after Jump Pad or Tether'],
  };
  for (const [kind, def] of Object.entries(THAW_HEROES)) {
    const { name, role, gun, q, r, passive } = def;
    assert.deepEqual([name, role, gun.name, q.name, r.name, passive], kits[kind]);
    assert.ok(def.hp > 0 && def.speed > 0 && q.cd > 0 && q.text && r.text);
    assert.ok(gun.dmg > 0 && gun.rate > 0 && gun.speed > 0 && gun.range > 0);
    assert.ok(Number.isInteger(gun.pellets) && gun.pellets >= 1 && gun.spread >= 0);
  }
  const { loom, vesper, kestrel } = THAW_HEROES;
  assert.deepEqual(loom.gun.soak, { time: 3, taken: 1.15 });
  assert.ok(loom.gun.push > 0 && loom.q.push > loom.gun.push && loom.q.arc > 0);
  assert.partialDeepStrictEqual(loom, {
    undertow: { time: 2, speed: 1.18 }, q: { shield: 20 }, r: { time: 5, noUltCharge: true },
  });
  assert.ok(loom.r.pull > 0 && loom.r.r > 0);
  assert.partialDeepStrictEqual(vesper, {
    symbiosis: { hps: 4, r: 180 }, gun: { pellets: 2, pollen: { stacks: 3 } },
    q: { max: 2, summon: 'rootling' }, r: { time: 7, hps: 12, root: 1.2, negateStructMult: true },
  });
  assert.ok(vesper.gun.pollen.dmg > 0 && vesper.gun.pollen.heal > 0 && vesper.q.mist.heal > 0);
  assert.partialDeepStrictEqual(kestrel, {
    highGround: { brushSight: 1.5, dmg: 1.12, time: 3 }, gun: { pellets: 2, markedMult: 1.25 },
    q: { mark: { time: 4, taken: 1.2 } }, r: { shells: 3, noUltCharge: true },
  });
  assert.ok(kestrel.q.dmg > 0 && kestrel.q.range > 0 && kestrel.r.crateScrap > 0 && kestrel.r.windup > 0);
});

test('every aspect has one layout, the locked ids and an id no other aspect has', () => {
  assert.deepEqual(Object.keys(THAW_ASPECTS), [...THAW_HERO_IDS, ...classicFive]);
  const fields = ['id', 'name', 'roleTag', 'desc', 'gunMod', 'qMod', 'rMod', 'statMod', 'extra', 'unlockHint'];
  const ids = [];
  for (const [kind, list] of Object.entries(THAW_ASPECTS)) {
    assert.ok(Array.isArray(list));
    assert.equal(list.length, THAW_HERO_IDS.includes(kind) ? 2 : 1);
    for (const row of list) {
      assert.deepEqual(Object.keys(row), fields);
      ids.push(row.id);
      for (const part of ['gunMod', 'qMod', 'rMod', 'statMod']) {
        for (const mult of Object.values(row[part])) assert.ok(Number.isFinite(mult) && mult > 0);
      }
    }
  }
  for (const kind of THAW_HERO_IDS) {
    const { gunMod, qMod, rMod, statMod, extra } = THAW_ASPECTS[kind][0];
    assert.deepEqual([gunMod, qMod, rMod, statMod, extra], [{}, {}, {}, {}, {}]);
  }
  const existing = classicFive.concat('cinder', 'prism', 'bramble')
    .flatMap(kind => HERO_ASPECTS[kind].slice(0, 2).map(row => row.id));
  assert.equal(new Set([...ids, ...existing]).size, ids.length + existing.length);
  for (const id of existing) {
    const errors = errorsWith('aspects', THAW_ASPECTS, t => t.loom[1].id = id);
    assert.ok(errors.includes('aspects: id already in use ' + id), id);
  }
});

test('the content.js aspect helpers read a Thaw hero once its aspects are merged', () => {
  // The merge sim.js is to do, undone below so no other test sees it.
  const before = THAW_HERO_IDS.map(kind => HERO_ASPECTS[kind]);
  for (const kind of THAW_HERO_IDS) HERO_ASPECTS[kind] = THAW_ASPECTS[kind];
  try {
    for (const kind of THAW_HERO_IDS) {
      const base = THAW_HEROES[kind], snapshot = json(base);
      const plain = { kind, aspect: 0 }, h = { kind, aspect: 1 };
      assert.deepEqual(applyAspectToHeroDef(plain, base), base);
      assert.deepEqual(describeAspect(plain, base).changes, []);
      const def = applyAspectToHeroDef(h, base);
      const preview = describeAspect(h, base);
      assert.equal(preview.id, THAW_ASPECTS[kind][1].id);
      assert.notDeepEqual(def, base);
      assert.ok(preview.changes.length);
      for (const { part, key, mult, before, after } of preview.changes) {
        assert.equal(before, (part === 'stat' ? base : base[part])[key]);
        assert.equal(after, (part === 'stat' ? def : def[part])[key]);
        close(after, before * mult);
        assert.ok(after > 0);
      }
      assert.deepEqual(applyAspectToHeroDef(h, base), def);
      const summary = heroBuildSummary(plain, base);
      assert.equal(summary.name, base.name);
      assert.equal(summary.aspect, THAW_ASPECTS[kind][0].id);
      close(summary.volley, base.gun.dmg * base.gun.pellets);
      close(summary.dps, summary.volley * base.gun.rate);
      assert.equal(summary.qCooldown, base.q.cd);
      assert.deepEqual(base, snapshot);
    }
  } finally {
    THAW_HERO_IDS.forEach((kind, i) => {
      if (before[i]) HERO_ASPECTS[kind] = before[i];
      else delete HERO_ASPECTS[kind];
    });
  }
});

test('the third aspect of each classic hero scales real stats and carries its locked extras', () => {
  for (const kind of classicFive) {
    const [row] = THAW_ASPECTS[kind], base = HEROES[kind];
    for (const part of ['gun', 'q', 'r', 'stat']) {
      const stats = part === 'stat' ? base : base[part];
      for (const [key, mult] of Object.entries(row[part + 'Mod'])) {
        assert.ok(Number.isFinite(stats[key]), kind + ' ' + part + '.' + key);
        assert.ok(stats[key] * mult > 0);
      }
    }
  }
  const [gatekeeper] = THAW_ASPECTS.anvil, [harpoonist] = THAW_ASPECTS.dart;
  const [botanist] = THAW_ASPECTS.patch, [bargewright] = THAW_ASPECTS.cog, [ringmaster] = THAW_ASPECTS.forge;
  assert.deepEqual([gatekeeper.id, gatekeeper.name], ['gatekeeper', 'Gatekeeper']);
  assert.partialDeepStrictEqual(gatekeeper.extra, { thorns: 12, sprintMult: 0.9 });
  assert.ok(gatekeeper.extra.barrierCone > 0 && gatekeeper.extra.barrierCone < Math.PI);
  assert.deepEqual([harpoonist.id, harpoonist.name], ['harpoonist', 'Harpoonist']);
  assert.deepEqual(harpoonist.gunMod, { range: 1.25, rate: 0.85 });
  assert.deepEqual(harpoonist.extra, { pierce: 1, tempoOnKill: 1.5 });
  assert.deepEqual([botanist.id, botanist.name], ['botanist', 'Botanist']);
  assert.deepEqual(botanist.extra, { blossom: { time: 3, hps: 10 }, triage: { below: 0.7 } });
  assert.ok(Number.isFinite(HEROES.patch.triage.below) && botanist.extra.triage.below > HEROES.patch.triage.below);
  assert.deepEqual([bargewright.id, bargewright.name], ['bargewright', 'Bargewright']);
  assert.deepEqual(bargewright.extra, {
    sentryAdjacency: true, overclockTypes: ['mortar', 'relay'], overclockMult: 1.35,
  });
  for (const type of bargewright.extra.overclockTypes) assert.ok(STRUCTS[type]);
  assert.deepEqual([ringmaster.id, ringmaster.name], ['ringmaster', 'Ringmaster']);
  assert.deepEqual(ringmaster.extra, { reforgeArc: 0.5, aegisEmberHeal: 60 });
});

test('structures match their locked numbers', () => {
  assert.deepEqual(THAW_STRUCTS, {
    arc_beacon: {
      name: 'Arc Beacon', cost: 50, hp: 135, blocks: true, buildTime: 2, range: 210, dmg: 24,
      rate: 0.85, chains: 3, shieldMult: 1.35, soakMult: 1.35, stunEvery: 4, stunTime: 0.4,
    },
    lamp: {
      name: 'Hearth Lamp', cost: 30, hp: 110, blocks: true, buildTime: 1.5, maxPerTeam: 3,
      buildRadiusBonus: 160, revealRadius: 200, tier3WarmthHps: 6, warmthRadius: 180,
    },
    press: {
      name: 'Scrap Press', cost: 65, hp: 150, blocks: true, buildTime: 2.5, radius: 240,
      scrapBonus: 0.25, repairHps: 8, sparkEvery: 3.5, sparkHeal: 35,
    },
  });
});

test('adjacency rules match their locked pairs and effects and link real structures', () => {
  const locked = {
    storm_grid: ['Storm Grid', [['frost', 'arc_beacon']], { extraChain: 1, brittleArcDmg: 1.3 }],
    forward_bastion: ['Forward Bastion', [['lamp', 'wall'], ['lamp', 'turret']],
      { bastionRate: 1.15, lampRevealBonus: 60 }],
    foundry_loop: ['Foundry Loop', [['press', 'relay']], { foundryScrap: 1.25, pressRepairMult: 1.4 }],
    catapult_battery: ['Catapult Battery', [['jumppad', 'mortar']], { flightMult: 0.75 }],
  };
  assert.deepEqual(Object.keys(THAW_ADJACENCY_SYNERGIES), Object.keys(locked));
  const structs = { ...STRUCTS, ...THAW_STRUCTS };
  const pairKey = pair => [...pair].sort().join('+');
  const used = new Set();
  for (const id of others(ADJACENCY_SYNERGIES, THAW_ADJACENCY_SYNERGIES)) {
    for (const pair of ADJACENCY_SYNERGIES[id].pairs) {
      used.add(pairKey(pair));
      const errors = errorsWith('adjacency', THAW_ADJACENCY_SYNERGIES, t => t.storm_grid.pairs.push(pair));
      assert.ok(errors.includes('adjacency.storm_grid: duplicate pair ' + pairKey(pair)));
    }
  }
  for (const [id, rule] of Object.entries(THAW_ADJACENCY_SYNERGIES)) {
    assert.deepEqual([rule.name, rule.pairs, rule.effect], locked[id]);
    assert.ok(rule.text);
    for (const pair of rule.pairs) {
      assert.ok(structs[pair[0]] && structs[pair[1]] && pair[0] !== pair[1]);
      assert.ok(!used.has(pairKey(pair)), pairKey(pair));
      used.add(pairKey(pair));
    }
  }
  // Any structure of the game may take part in a link.
  for (const type of others(STRUCTS, THAW_STRUCTS)) {
    const errors = errorsWith('adjacency', THAW_ADJACENCY_SYNERGIES, t => t.storm_grid.pairs = [[type, 'press']]);
    assert.ok(!errors.some(m => m.includes('known ids')), type);
  }
});

test('every modifier key is unique across the Thaw tables and content.js', () => {
  const groups = [
    [THAW_ADJACENCY_SYNERGIES, 'effect'], [THAW_SYNERGIES, 'effect'], [THAW_RELICS, 'stats'],
    [TRIO_RESONANCES, 'effect'],
  ];
  const thawKeys = groups.flatMap(([table, field]) => Object.values(table).flatMap(row => Object.keys(row[field])));
  assert.equal(new Set(thawKeys).size, thawKeys.length);
  const older = [
    ...others(ADJACENCY_SYNERGIES, THAW_ADJACENCY_SYNERGIES).map(id => ADJACENCY_SYNERGIES[id].effect),
    ...others(EXTRA_SYNERGIES, THAW_SYNERGIES).map(id => EXTRA_SYNERGIES[id].effect),
    ...others(EXTRA_RELICS, THAW_RELICS).map(id => EXTRA_RELICS[id].stats),
  ].flatMap(Object.keys);
  assert.ok(older.length > 30);
  for (const key of new Set(older)) {
    assert.ok(!thawKeys.includes(key), key);
    const errors = errorsWith('relics', THAW_RELICS, t => t.tidestone.stats[key] = 1);
    assert.ok(errors.includes('relics.tidestone.stats: duplicate modifier ' + key), key);
  }
  for (const [table, field] of groups) {
    for (const row of Object.values(table)) {
      for (const value of Object.values(row[field])) assert.ok(value === true || value > 0);
    }
  }
});

test('enemies and bosses match their locked fields and use the classic units', () => {
  for (const [id, row] of Object.entries({ ...THAW_ENEMIES, ...THAW_BOSSES })) {
    for (const key of ['hp', 'speed', 'dmg', 'rate', 'r', 'bounty']) assert.ok(row[key] > 0, id + ' ' + key);
    assert.equal(!!row.boss, Object.hasOwn(THAW_BOSSES, id));
  }
  assert.partialDeepStrictEqual(THAW_ENEMIES, {
    warden_husk: { name: 'Aegis-Husk', minWave: 4, frontalDR: 0.6 },
    obelisk_bearer: { name: 'Cinder-Spire', minWave: 5, obelisk: { r: 160, haste: 1.25, hp: 90, ttl: 12 } },
    tetherer: { name: 'Mire-Dragger', minWave: 6, tether: { range: 190, time: 2, every: 7 } },
  });
  assert.deepEqual(Object.keys(THAW_ENEMIES.obelisk_bearer.obelisk), ['r', 'haste', 'hp', 'ttl']);
  assert.partialDeepStrictEqual(THAW_BOSSES, {
    chorus: { name: 'The Chorus', boss: true, r: 32, stanceEvery: 8, stances: ['anvil', 'dart', 'patch'] },
    hollow_star: {
      name: 'The Hollow Star', boss: true, r: 34, rings: { count: 3, hp: 220 },
      beam: { every: 7, windup: 1.1, time: 2, range: 380, width: 38, dps: 34 },
    },
  });
  const { rings, beam } = THAW_BOSSES.hollow_star;
  assert.deepEqual(Object.keys(rings), ['count', 'hp', 'arcWidth', 'spinSpeed', 'regen']);
  assert.deepEqual(Object.keys(beam), ['every', 'windup', 'time', 'range', 'width', 'sweep', 'dps']);
  assert.ok(rings.arcWidth > 0 && rings.spinSpeed > 0 && rings.regen > 0 && beam.sweep > 0);
  assert.ok(rings.count * rings.arcWidth < Math.PI * 2);
  for (const stance of THAW_BOSSES.chorus.stances) {
    assert.ok(HEROES[stance]);
    assert.ok(Object.keys(THAW_BOSSES.chorus.stanceRules[stance]).length);
  }
});

test('the Chorus starts as Anvil and takes the next stance every eight seconds', () => {
  const { stanceEvery } = THAW_BOSSES.chorus;
  assert.equal(stanceEvery, 8);
  const expected = [
    [0, 'anvil'], [7.999, 'anvil'], [8, 'dart'], [15.999, 'dart'], [16, 'patch'], [23.999, 'patch'],
    [24, 'anvil'], [8 * 301, 'dart'], [-1, 'anvil'], [-80, 'anvil'], [NaN, 'anvil'], [Infinity, 'anvil'],
    [undefined, 'anvil'], ['8', 'anvil'],
  ];
  for (const [age, stance] of expected) assert.equal(chorusStanceAt(age), stance, String(age));
});

const TAU = Math.PI * 2;
const { rings: ringDef } = THAW_BOSSES.hollow_star;
const full = [ringDef.hp, ringDef.hp, ringDef.hp];

test('a Hollow Star ring blocks exactly its own arc, edges included', () => {
  const half = ringDef.arcWidth / 2, step = TAU / ringDef.count, eps = 1e-6;
  for (let i = 0; i < ringDef.count; i++) {
    const center = i * step;
    for (const angle of [center, center + half - eps, center - half + eps, center + half, center - TAU]) {
      assert.equal(hollowStarRingBlocked(null, full, angle, 0), true, i + ' ' + angle);
    }
    for (const angle of [center + half + eps, center - half - eps, center + step / 2]) {
      assert.equal(hollowStarRingBlocked(null, full, angle, 0), false, i + ' ' + angle);
    }
  }
  let blocked = 0;
  for (let k = 0; k < 3600; k++) blocked += hollowStarRingBlocked(null, full, (k + 0.5) * TAU / 3600, 12.34);
  close(blocked / 3600, ringDef.count * ringDef.arcWidth / TAU);
});

test('Hollow Star rings turn with time, and a broken ring leaves its arc open', () => {
  const step = TAU / ringDef.count;
  for (const time of [0.5, 3, 77.7]) {
    const turned = ringDef.spinSpeed * time;
    assert.equal(hollowStarRingBlocked(null, full, turned, time), true);
    assert.equal(hollowStarRingBlocked(null, full, turned + step / 2, time), false);
    assert.equal(hollowStarRingBlocked(null, full, turned + 5 * TAU, time), true);
    assert.equal(hollowStarRingBlocked(null, full, turned - 5 * TAU, time), true);
    assert.equal(hollowStarRingBlocked(null, [0, 1, 1], turned, time), false);
    assert.equal(hollowStarRingBlocked(null, [0, 1, 1], turned + step, time), true);
    assert.equal(hollowStarRingBlocked(null, [{ hp: 1 }, { hp: 0 }, { hp: -4 }], turned, time), true);
    assert.equal(hollowStarRingBlocked(null, [{ hp: 1 }, { hp: 0 }, { hp: -4 }], turned + step, time), false);
  }
  for (const broken of [[], [0, 0, 0], [null, undefined, {}], [NaN, '5', -1]]) {
    for (let k = 0; k < 24; k++) assert.equal(hollowStarRingBlocked(null, broken, k * TAU / 24, 1), false);
  }
  assert.equal(hollowStarRingBlocked(null, [5], step, 0), false);
  assert.equal(hollowStarRingBlocked(null, undefined, step, 0), true);
  for (const [angle, time] of [[NaN, 0], [0, NaN], [Infinity, 0], [0, undefined], ['0', 0]]) {
    assert.equal(hollowStarRingBlocked(null, full, angle, time), false);
  }
});

test('a Hollow Star enemy or definition can carry its own ring geometry', () => {
  const state = json(full);
  // A live enemy keeps ring health in a list, so the table's geometry applies.
  const live = { type: 'hollow_star', rings: state };
  assert.equal(hollowStarRingBlocked(live, live.rings, 0, 0), true);
  assert.equal(hollowStarRingBlocked(THAW_BOSSES.hollow_star, state, 0, 0), true);
  assert.equal(hollowStarRingBlocked({ ringPhase: 1 }, state, 0, 0), false);
  assert.equal(hollowStarRingBlocked({ ringPhase: 1 }, state, 1, 0), true);
  const single = { rings: { count: 1, arcWidth: 1, spinSpeed: 2 } };
  assert.equal(hollowStarRingBlocked(single, [1], 0.49, 0), true);
  assert.equal(hollowStarRingBlocked(single, [1], 0.51, 0), false);
  assert.equal(hollowStarRingBlocked(single, [1], 2.51, 1), false);
  assert.equal(hollowStarRingBlocked(single, [1], 2.49, 1), true);
  assert.equal(hollowStarRingBlocked(single, [1], Math.PI, 0), false);
  assert.deepEqual(state, full);
  assert.equal(hollowStarRingBlocked(live, state, 0.3, 4), hollowStarRingBlocked(json(live), json(state), 0.3, 4));
});

test('eclipses and shrines match their locked fields', () => {
  assert.partialDeepStrictEqual(THAW_ECLIPSES, {
    shroud_fall: {
      name: 'Shroud Fall', phase: 'night', every: 5, windup: 1.4, r: 95, dmg: 34, scrapDrop: 10, tearChance: 0.15,
    },
    tide_surge: { name: 'King Tide', phase: 'night', ringInward: 140, slow: 0.25, scrapMult: 1.2 },
  });
  assert.partialDeepStrictEqual(THAW_SHRINES, {
    root_shrine: { name: 'The Pear Sapling', cost: 30, groveR: 240, healPerSec: 8, reforge: true },
    barge_beacon: { name: 'The Provident Beacon', drops: 3, tear: true, foghorn: true },
  });
  for (const row of [...Object.values(THAW_ECLIPSES), ...Object.values(THAW_SHRINES)]) assert.ok(row.text);
});

test('relics match their locked tiers, tags and stats', () => {
  const locked = {
    pyre_brand: [2, 'pyre', { abilityBurnDps: 10, abilityBurnTime: 2.5 }],
    graft_sap: [2, 'bastion', { nearStructRegen: 6, nearStructRadius: 190 }],
    tidestone: [1, 'tide', { soakTime: 2.2, soakSlow: 0.15 }],
    barge_anchor: [2, 'bastion', { anchorDR: 0.2 }],
    shatter_lens: [3, 'hunter', { ccCritBonus: 0.3 }],
    echo_chime: [3, 'tide', { echoRefund: 0.2 }],
    slag_capacitor: [1, 'pyre', { scavShield: 18, scavUlt: 6 }],
    hearth_compass: [1, 'hunter', { roamBonus: 0.15 }],
  };
  assert.deepEqual(Object.keys(THAW_RELICS), Object.keys(locked));
  for (const [id, row] of Object.entries(THAW_RELICS)) {
    assert.deepEqual([row.tier, row.tag, row.stats], locked[id]);
    assert.ok(row.name && row.text);
  }
});

test('every duo needs two different real relics that no other duo pairs', () => {
  const locked = {
    living_bastion: ['graft_sap', 'fortifier'], tempest_surge: ['tidestone', 'arc_coil'],
    apex_hunter: ['shatter_lens', 'executioner'], skyline_raider: ['hearth_compass', 'swiftstep'],
  };
  const relics = { ...RELICS, ...THAW_RELICS };
  const pairKey = pair => [...pair].sort().join('+');
  const used = new Set();
  for (const id of others(SYNERGIES, THAW_SYNERGIES)) {
    const { req } = SYNERGIES[id];
    used.add(pairKey(req));
    const errors = errorsWith('synergies', THAW_SYNERGIES, t => t.apex_hunter.req = [...req]);
    assert.ok(errors.includes('synergies.apex_hunter: duplicate pair ' + pairKey(req)), id);
  }
  assert.deepEqual(Object.keys(THAW_SYNERGIES), Object.keys(locked));
  for (const [id, duo] of Object.entries(THAW_SYNERGIES)) {
    assert.deepEqual(duo.req, locked[id]);
    assert.ok(duo.name && duo.text && Object.keys(duo.effect).length);
    assert.ok(relics[duo.req[0]] && relics[duo.req[1]]);
    assert.ok(THAW_RELICS[duo.req[0]] && !THAW_RELICS[duo.req[1]]);
    assert.ok(!used.has(pairKey(duo.req)));
    used.add(pairKey(duo.req));
  }
});

test('the four archetypes share all 32 relics, eight each', () => {
  const all = [...new Set([...Object.keys(RELICS), ...Object.keys(THAW_RELICS)])];
  assert.equal(all.length, 32);
  assert.deepEqual(Object.keys(RELIC_ARCHETYPES).sort(), [...all].sort());
  for (const archetype of archetypes) {
    assert.equal(Object.values(RELIC_ARCHETYPES).filter(value => value === archetype).length, 8, archetype);
  }
  for (const [id, row] of Object.entries(THAW_RELICS)) assert.equal(RELIC_ARCHETYPES[id], row.tag);
});

test('resonances match their locked effects and need three relics', () => {
  const locked = {
    pyre: { abilityDmgMult: 1.15 },
    bastion: { tier3HpMult: 1.15, tier3Taken: 0.8 },
    hunter: { eliteBossRivalMult: 1.15 },
    tide: { qHasteMult: 0.85, shieldHealMult: 1.15 },
  };
  assert.deepEqual(Object.keys(TRIO_RESONANCES), archetypes);
  for (const [id, row] of Object.entries(TRIO_RESONANCES)) {
    assert.equal(row.threshold, 3);
    assert.deepEqual(row.effect, locked[id]);
    assert.ok(row.name && row.text);
  }
});

test('a resonance needs three different relics of its archetype', () => {
  const of = archetype => Object.keys(RELIC_ARCHETYPES).filter(id => RELIC_ARCHETYPES[id] === archetype);
  const none = { pyre: 0, bastion: 0, hunter: 0, tide: 0 };
  for (const empty of [undefined, null, [], {}, { relics: [] }, 'pyre_brand', 7]) {
    assert.deepEqual(computeTrioResonances(empty), { active: [], counts: none, effects: {} });
  }
  for (const archetype of archetypes) {
    const ids = of(archetype), { effect } = TRIO_RESONANCES[archetype];
    const two = computeTrioResonances(ids.slice(0, 2));
    assert.deepEqual(two, { active: [], counts: { ...none, [archetype]: 2 }, effects: {} });
    assert.deepEqual(computeTrioResonances([ids[0], ids[0], ids[1], ids[1], ids[0]]), two);
    for (let n = 3; n <= ids.length; n++) {
      const result = computeTrioResonances({ relics: ids.slice(-n) });
      assert.deepEqual(result, { active: [archetype], counts: { ...none, [archetype]: n }, effects: effect });
      assert.deepEqual(result, computeTrioResonances(ids.slice(-n).reverse()));
    }
  }
  const junk = ['__proto__', 'constructor', 'toString', 'ghost', 42, null, {}];
  assert.deepEqual(computeTrioResonances(junk).counts, none);
  const hero = { kind: 'loom', relics: [...of('tide').slice(0, 3), ...junk, ...of('pyre').slice(2, 5), 'thorns'] };
  const before = json(hero);
  const both = computeTrioResonances(hero);
  assert.deepEqual(both.active, ['pyre', 'tide']);
  assert.deepEqual(both.counts, { pyre: 3, bastion: 1, hunter: 0, tide: 3 });
  assert.deepEqual(both.effects, { ...TRIO_RESONANCES.pyre.effect, ...TRIO_RESONANCES.tide.effect });
  assert.deepEqual(json(hero), before);
  const everything = computeTrioResonances(Object.keys(RELIC_ARCHETYPES));
  assert.deepEqual(everything.active, archetypes);
  assert.deepEqual(everything.counts, { pyre: 8, bastion: 8, hunter: 8, tide: 8 });
  everything.effects.abilityDmgMult = 99;
  everything.counts.pyre = 99;
  assert.equal(TRIO_RESONANCES.pyre.effect.abilityDmgMult, 1.15);
  assert.equal(computeTrioResonances([]).counts.pyre, 0);
});

test('validation names broken references, modifiers and geometry without changing the tables', () => {
  const before = json([
    THAW_HEROES, THAW_ASPECTS, THAW_STRUCTS, THAW_ADJACENCY_SYNERGIES, THAW_ENEMIES, THAW_BOSSES,
    THAW_ECLIPSES, THAW_RELICS, THAW_SYNERGIES, RELIC_ARCHETYPES, TRIO_RESONANCES, THAW_SHRINES,
  ]);
  function invalid(table, value, change, path) {
    const errors = errorsWith(table, value, change);
    assert.ok(errors.some(message => message.includes(path)), path + ' ' + JSON.stringify(errors));
  }
  invalid('heroes', THAW_HEROES, t => t.kestrel.gun.rate = 0, 'heroes.kestrel.gun.rate');
  invalid('heroes', THAW_HEROES, t => t.loom.q.text = ' ', 'heroes.loom.q.text');
  invalid('heroes', THAW_HEROES, t => delete t.vesper, 'heroes: missing vesper');
  invalid('heroes', THAW_HEROES, t => t.loom = [], 'heroes.loom: expected a definition');
  invalid('aspects', THAW_ASPECTS, t => t.loom[0].statMod.hp = 2, 'aspects.loom.0: invalid statMod.hp');
  invalid('aspects', THAW_ASPECTS, t => t.vesper[0].extra.sap = 1, 'aspects.vesper.0: invalid extra');
  invalid('aspects', THAW_ASPECTS, t => t.kestrel[1].qMod.typo = 1.2, 'unknown stat typo');
  invalid('aspects', THAW_ASPECTS, t => t.dart[0].gunMod.rate = -1, 'aspects.dart.0: invalid gunMod.rate');
  invalid('aspects', THAW_ASPECTS, t => delete t.cog[0].extra, 'aspects.cog.0: missing extra');
  invalid('aspects', THAW_ASPECTS, t => t.forge.push(t.forge[0]), 'aspects.forge: expected one aspect');
  invalid('aspects', THAW_ASPECTS, t => t.loom.pop(), 'aspects.loom: expected two aspects');
  invalid('aspects', THAW_ASPECTS, t => t.patch[0].id = 'spotter', 'aspects: duplicate id spotter');
  invalid('aspects', THAW_ASPECTS, t => t.ghost = t.anvil, 'aspects.ghost: unknown hero');
  invalid('aspects', THAW_ASPECTS, t => t.anvil = t.anvil[0], 'aspects.anvil: expected a list');
  invalid('structs', THAW_STRUCTS, t => t.lamp.maxPerTeam = 1.5, 'structs.lamp: invalid team limit');
  invalid('structs', THAW_STRUCTS, t => t.press.blocks = 1, 'structs.press.blocks');
  invalid('structs', THAW_STRUCTS, t => delete t.arc_beacon.chains, 'structs.arc_beacon.chains');
  invalid('adjacency', THAW_ADJACENCY_SYNERGIES, t => t.storm_grid.pairs.push(['turret', 'lamp']), 'duplicate pair');
  invalid('adjacency', THAW_ADJACENCY_SYNERGIES, t => t.foundry_loop.pairs = [['press', 'ghost']], 'adjacency.foundry_loop');
  invalid('adjacency', THAW_ADJACENCY_SYNERGIES, t => t.foundry_loop.effect.flightMult = 2,
    'adjacency.catapult_battery.effect: duplicate modifier flightMult');
  invalid('adjacency', THAW_ADJACENCY_SYNERGIES, t => t.storm_grid.effect = {}, 'missing modifiers');
  invalid('synergies', THAW_SYNERGIES, t => t.apex_hunter.req[1] = 'typo', 'synergies.apex_hunter');
  invalid('synergies', THAW_SYNERGIES, t => t.apex_hunter.req.fill('pierce'), 'synergies.apex_hunter');
  invalid('synergies', THAW_SYNERGIES, t => t.living_bastion.effect.anchorDR = 0.1, 'duplicate modifier anchorDR');
  invalid('synergies', THAW_SYNERGIES, t => t.living_bastion.effect.structRegen = -3, 'invalid modifier structRegen');
  invalid('relics', THAW_RELICS, t => t.echo_chime.stats.soakTime = 2, 'duplicate modifier soakTime');
  invalid('relics', THAW_RELICS, t => t.echo_chime.stats.extraChain = 1, 'duplicate modifier extraChain');
  invalid('relics', THAW_RELICS, t => t.echo_chime.stats.echoRefund = true, 'invalid modifier echoRefund');
  invalid('relics', THAW_RELICS, t => t.echo_chime.tier = 4, 'relics.echo_chime: invalid tier');
  invalid('relics', THAW_RELICS, t => t.echo_chime.tag = 'pyre', 'relics.echo_chime: tag differs');
  invalid('relics', THAW_RELICS, t => t.new_relic = { ...t.echo_chime, stats: { fresh: 1 } }, 'archetypes: missing new_relic');
  invalid('archetypes', RELIC_ARCHETYPES, t => t.thorns = 'frost', 'archetypes.thorns: unknown archetype');
  invalid('archetypes', RELIC_ARCHETYPES, t => t.thorns = 'pyre', 'archetypes: uneven share for pyre');
  invalid('archetypes', RELIC_ARCHETYPES, t => delete t.pierce, 'archetypes: missing pierce');
  invalid('archetypes', RELIC_ARCHETYPES, t => t.ghost = 'tide', 'archetypes.ghost: unknown relic');
  invalid('resonances', TRIO_RESONANCES, t => t.tide.threshold = 9, 'resonances.tide: invalid threshold');
  invalid('resonances', TRIO_RESONANCES, t => t.tide.threshold = 1, 'resonances.tide: invalid threshold');
  invalid('resonances', TRIO_RESONANCES, t => delete t.hunter, 'resonances: missing hunter');
  invalid('resonances', TRIO_RESONANCES, t => t.frost = t.tide, 'resonances.frost: unknown archetype');
  invalid('resonances', TRIO_RESONANCES, t => t.pyre.effect.roamBonus = 1, 'duplicate modifier roamBonus');
  invalid('enemies', THAW_ENEMIES, t => t.warden_husk.frontalDR = 1, 'invulnerable');
  invalid('enemies', THAW_ENEMIES, t => t.warden_husk.minWave = 0, 'enemies.warden_husk: invalid first wave');
  invalid('enemies', THAW_ENEMIES, t => t.obelisk_bearer.obelisk.ttl = 0, 'enemies.obelisk_bearer.obelisk.ttl');
  invalid('enemies', THAW_ENEMIES, t => t.tetherer.tether.time = 7, 'endless tether');
  invalid('enemies', THAW_ENEMIES, t => t.tetherer.boss = true, 'wrong boss flag');
  invalid('bosses', THAW_BOSSES, t => t.chorus.boss = false, 'bosses.chorus: wrong boss flag');
  invalid('bosses', THAW_BOSSES, t => t.chorus.stances.push('dart'), 'duplicate id dart');
  invalid('bosses', THAW_BOSSES, t => t.chorus.stances.push('cog'), 'bosses.chorus.stanceRules: missing cog');
  invalid('bosses', THAW_BOSSES, t => t.chorus.stances = [], 'missing stances');
  invalid('bosses', THAW_BOSSES, t => t.hollow_star.rings.arcWidth = 2.1, 'bosses.hollow_star: invulnerable');
  invalid('bosses', THAW_BOSSES, t => t.hollow_star.rings.count = 2.5, 'bosses.hollow_star.rings.count');
  invalid('bosses', THAW_BOSSES, t => delete t.hollow_star.beam.sweep, 'bosses.hollow_star.beam.sweep');
  invalid('eclipses', THAW_ECLIPSES, t => t.tide_surge.phase = 'dusk', 'invalid phase');
  invalid('eclipses', THAW_ECLIPSES, t => t.shroud_fall.windup = 5, 'overlapping strikes');
  invalid('eclipses', THAW_ECLIPSES, t => t.shroud_fall.tearChance = 1.5, 'invalid chance');
  invalid('eclipses', THAW_ECLIPSES, t => t.tide_surge.slow = 1, 'invalid slow');
  invalid('shrines', THAW_SHRINES, t => t.root_shrine.cost = 0, 'invalid price');
  invalid('shrines', THAW_SHRINES, t => t.barge_beacon.drops = 2.5, 'invalid drops');
  invalid('shrines', THAW_SHRINES, t => t.barge_beacon.foghorn = 'yes', 'shrines.barge_beacon.foghorn');
  invalid('shrines', THAW_SHRINES, t => t.root_shrine.text = '', 'shrines.root_shrine.text');
  invalid('structs', THAW_STRUCTS, t => t['Bad-Id'] = t.lamp, 'structs: invalid id Bad-Id');
  assert.deepEqual(validateThawContentTables({ relics: null }), ['relics: expected a table']);
  assert.deepEqual(validateThawContentTables({}), []);
  assert.deepEqual(json([
    THAW_HEROES, THAW_ASPECTS, THAW_STRUCTS, THAW_ADJACENCY_SYNERGIES, THAW_ENEMIES, THAW_BOSSES,
    THAW_ECLIPSES, THAW_RELICS, THAW_SYNERGIES, RELIC_ARCHETYPES, TRIO_RESONANCES, THAW_SHRINES,
  ]), before);
});
