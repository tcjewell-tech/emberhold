import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  BLUEPRINT_STRUCT_TYPES, STARTER_BLUEPRINTS, captureBlueprint, validateBlueprint,
  rotateBlueprint, mirrorBlueprint, normalizeAnchor, blueprintBounds, blueprintStats,
  blueprintCostEstimate, diffBlueprints, previewBlueprint, stampCoverage, createBlueprintQueue, createBlueprintStore,
} from '../public/blueprints.js';
import {
  createGame, addStruct, snapshot, buildCost, upgradeCost, canBuild, structAt, computeAdjacencies, CELL,
} from '../public/sim.js';

const types = ['wall', 'turret', 'spikes', 'shield', 'frost', 'mortar', 'relay', 'jumppad', 'arc_beacon', 'lamp', 'press'];
const tile = (dx, dy, type = 'wall', tier) => ({ dx, dy, type, ...(tier && { tier }) });
const base = (...items) => ({ name: 'Rampart', items });
const order = (cx, cy, type = 'wall') => ({ cx, cy, type });
const standing = (cx, cy, fields) => ({ ...order(cx, cy), team: 0, ...fields });
const state = (scrap = 100, structs = []) => ({
  heroes: [{ team: 0, kind: 'cog', alive: true }],
  teams: [{ scrap }],
  structs,
});
const all = base(...types.map((type, x) => tile(x, 0, type)));
const sim = { canBuild, buildCost, upgradeCost, structAt };

test('a stamp says how many of its pieces the Scrap covers', () => {
  const s = state(), bp = base(tile(0, 0), tile(1, 0), tile(2, 0, 'turret'));
  const cover = (scrap) => { s.teams[0].scrap = scrap; return stampCoverage(previewBlueprint(s, 0, bp, 8, 3, { canBuild: (o, i, type) => (buildCost('cog', type) > scrap ? 'scrap' : null), buildCost, upgradeCost }), scrap); };
  const wall = buildCost('cog', 'wall'), turret = buildCost('cog', 'turret');
  assert.deepEqual(cover(0), { covered: 0, wanted: 3 });
  assert.deepEqual(cover(wall), { covered: 1, wanted: 3 });
  assert.deepEqual(cover(turret + wall), { covered: 2, wanted: 3 });
  assert.deepEqual(cover(turret + 2 * wall), { covered: 3, wanted: 3 });
});

test('starter library has unique, immutable, normalized and usable layouts', () => {
  assert.deepEqual(BLUEPRINT_STRUCT_TYPES, types);
  assert.ok(STARTER_BLUEPRINTS.length >= 5);
  const built = (id) => new Set(STARTER_BLUEPRINTS.find((bp) => bp.id === id).items.map((i) => i.type));
  assert.deepEqual(built('storm_bastion'), new Set(['frost', 'arc_beacon', 'wall', 'turret']));
  assert.deepEqual(built('foundry_loop'), new Set(['press', 'relay', 'lamp', 'wall']));
  assert.equal(new Set(STARTER_BLUEPRINTS.map((bp) => bp.id)).size, STARTER_BLUEPRINTS.length);
  for (const bp of STARTER_BLUEPRINTS) {
    assert.ok(bp.builtIn && bp.name && bp.desc && bp.id);
    assert.ok(bp.items.length > 1);
    assert.deepEqual(validateBlueprint(bp), { ...bp, builtIn: false });
    assert.throws(() => { bp.items[0].dx = 123; }, TypeError);
  }
  assert.deepEqual(new Set(STARTER_BLUEPRINTS.flatMap((bp) => bp.items.map((i) => i.type))), new Set(types));
});

test('anchor rounds coordinates, canonicalizes zero and rejects invalid cells', () => {
  assert.deepEqual(normalizeAnchor(2.6, -0.1), { cx: 3, cy: 0 });
  assert.deepEqual(normalizeAnchor({ cx: -3.2, cy: 2.1 }), { cx: -3, cy: 2 });
  for (const n of [null, '1', Infinity, NaN, 1e40]) assert.equal(normalizeAnchor(n, 0), null);
});

test('capture excludes temporary, dead, unfinished and enemy structures and uses circular distance', () => {
  const structs = [
    standing(10, 12), standing(7, 10, { type: 'turret', tier: 3 }),
    standing(10, 7, { type: 'relay', wait: 0, ttl: 0 }),
    standing(12, 12), standing(13, 13), standing(14, 10),
    standing(9, 10, { team: 1 }), standing(10, 9, { wait: 0.1 }),
    standing(10, 11, { ttl: 8 }), standing(11, 10, { hp: 0 }),
    standing(10, 10, { type: 'mystery' }), null,
  ];
  const original = structuredClone(structs);
  const expected = [tile(0, -3, 'relay'), tile(-3, 0, 'turret'), tile(0, 2), tile(2, 2)];
  const bp = captureBlueprint(structs, 0, 10, 10, 3, { name: '  East  ' });
  assert.equal(bp.name, 'East');
  assert.deepEqual(bp.items, expected);
  assert.deepEqual(structs, original);
  expected[1].tier = 3;
  assert.deepEqual(captureBlueprint(structs, 0, 10, 10, 3, { includeTier: true }).items, expected);
  assert.deepEqual(captureBlueprint(structs, 0, 10, 10, 0).items, []);
  assert.deepEqual(captureBlueprint(structs, 0, 10, 10, -2).items, []);
});

test('crowded captures retain the closest 64 in deterministic row order', () => {
  const cells = Array.from({ length: 169 }, (_, i) => standing(i % 13, Math.floor(i / 13)));
  const bp = captureBlueprint(cells, 0, 6, 6);
  assert.equal(bp.items.length, 64);
  assert.deepEqual(bp, captureBlueprint(cells.reverse(), 0, 6, 6));
  assert.deepEqual(bp.items, [...bp.items].sort((a, b) => a.dy - b.dy || a.dx - b.dx));
  assert.ok(bp.items.every(({ dx, dy }) => dx * dx + dy * dy <= 20));
  assert.ok(bp.items.some((t) => t.dx === 0 && t.dy === 0));
});

test('validation rejects empty or malformed data and sanitizes names, ids and tiles', () => {
  for (const raw of [null, 2, '{', '{}', 'null', [], base(), base(null, {}), { items: 'wall' }]) {
    assert.equal(validateBlueprint(raw), null);
  }
  const raw = {
    name: '\u0000 <North>\u202e  corner\n', desc: 'a'.repeat(500), id: '__proto__',
    builtIn: true, junk: true, items: [
      tile(1, 0, 'constructor'), tile(1, 0, '__proto__'), tile(-1000, 2),
      tile(0.5, 2), tile('1', 2), tile(0, Infinity), tile(1, 0, 'mortar', 10),
      { ...tile(0, -1, 'wall', 2), hacked: true }, tile(0, -1, 'turret', 3),
    ],
  };
  const bp = validateBlueprint(raw);
  assert.deepEqual(bp, {
    name: 'North corner', desc: 'a'.repeat(160), id: '', builtIn: false,
    items: [tile(0, -1, 'wall', 2), tile(1, 0, 'mortar')],
  });
  assert.deepEqual(validateBlueprint(JSON.stringify(raw)), bp);
  assert.deepEqual(validateBlueprint(bp), bp);
  assert.equal(validateBlueprint(' '.repeat(100000) + JSON.stringify(bp)), null);
  const huge = base(...Array.from({ length: 100 }, (_, i) => tile(i % 10, Math.floor(i / 10))));
  assert.equal(validateBlueprint(huge).items.length, 64);
});

test('clockwise rotation, inverse, reflection and four-turn identities preserve tiers and metadata', () => {
  const custom = validateBlueprint(base(tile(2, 1, 'turret', 3), tile(-1, 0)));
  for (const bp of [...STARTER_BLUEPRINTS, custom]) {
    let turned = bp;
    for (let i = 0; i < 4; i++) turned = rotateBlueprint(turned);
    assert.deepEqual(turned, bp);
    assert.deepEqual(rotateBlueprint(bp, -1), rotateBlueprint(bp, 7));
    assert.deepEqual(rotateBlueprint(bp, 0), bp);
    assert.deepEqual(mirrorBlueprint(mirrorBlueprint(bp)), bp);
    assert.deepEqual(mirrorBlueprint(mirrorBlueprint(bp, 'y'), 'y'), bp);
    assert.deepEqual(mirrorBlueprint(mirrorBlueprint(bp, 'y')), rotateBlueprint(bp, 2));
    assert.notEqual(turned.items[0], bp.items[0]);
  }
  assert.deepEqual(rotateBlueprint(custom).items, [tile(0, -1), tile(-1, 2, 'turret', 3)]);
  assert.deepEqual(mirrorBlueprint(custom).items, [tile(1, 0), tile(-2, 1, 'turret', 3)]);
  assert.deepEqual(mirrorBlueprint(custom, 'y').items, [tile(2, -1, 'turret', 3), tile(-1, 0)]);
});

test('bounds, statistics and estimates use inclusive cells and cumulative upgrade prices', () => {
  const bp = base(tile(1, -3), tile(-2, 2, 'wall', 3), tile(0, 1, 'turret'));
  const bounds = { minX: -2, maxX: 1, minY: -3, maxY: 2, width: 4, height: 6 };
  assert.deepEqual(blueprintBounds(bp), bounds);
  assert.equal(blueprintBounds(base()).width, 0);
  assert.deepEqual(blueprintStats(bp), { count: 3, byType: { wall: 2, turret: 1 }, bounds, totalCost: 85 });
  assert.equal(blueprintCostEstimate(all), 400);
  assert.equal(blueprintCostEstimate(all, () => 2), 22);
  const hero = { kind: 'cog', relics: ['fortifier'] };
  assert.equal(blueprintCostEstimate(bp, hero, sim),
    2 * buildCost('cog', 'wall', hero) + buildCost('cog', 'turret', hero) +
    upgradeCost('cog', 'wall', 2, hero) + upgradeCost('cog', 'wall', 3, hero));
});

test('diff distinguishes tier and type changes, moves and unchanged tiles', () => {
  const before = base(tile(0, 0), tile(1, 0), tile(2, 0), tile(3, 0));
  const after = base(tile(1, 0, 'wall', 2), tile(2, 0, 'shield'), tile(3, 0), tile(4, 0));
  assert.deepEqual(diffBlueprints(before, after), {
    added: [tile(4, 0)], removed: [tile(0, 0)], same: [tile(3, 0)],
    changed: [
      { before: tile(1, 0), after: tile(1, 0, 'wall', 2) },
      { before: tile(2, 0), after: tile(2, 0, 'shield') },
    ],
  });
});

test('preview uses the actual sim against a serialized snapshot and quotes only the next tier', () => {
  const game = createGame(1);
  const slot = game.heroes.findIndex((h) => h.kind === 'cog');
  const hero = game.heroes[slot];
  const cx = Math.floor(hero.x / CELL), cy = Math.floor(hero.y / CELL);
  hero.relics.push('fortifier');
  addStruct(game, 'wall', hero.team, cx, cy).tier = 2;
  game.teams[hero.team].scrap = 100;
  const wire = JSON.parse(snapshot(game));
  const before = structuredClone(wire);
  const bp = base(tile(0, 0, 'wall', 3), tile(1, 0, 'turret', 2), tile(18, 0));
  const result = previewBlueprint(wire, slot, bp, cx, cy, sim);
  const up = upgradeCost('cog', 'wall', 3, hero);
  const build = buildCost('cog', 'turret', hero);
  assert.deepEqual(result, {
    items: [
      { ...order(cx, cy), action: 'upgrade', reason: null, cost: up },
      { ...order(cx + 1, cy, 'turret'), action: 'build', reason: null, cost: build },
      { ...order(cx + 18, cy), action: 'blocked', reason: 'range', cost: 0 },
    ],
    totalCost: up + build, buildCount: 1, upgradeCount: 1, blockedCount: 1,
    affordable: true, orders: [order(cx, cy), order(cx + 1, cy, 'turret')],
  });
  assert.deepEqual(wire, before);
});

test('preview defaults distinguish matching, stronger, unfinished, foreign and mismatched cells', () => {
  const s = state(10, [
    standing(1, 1), standing(2, 1, { tier: 3 }), standing(3, 1, { wait: 1 }),
    standing(4, 1, { team: 1 }), standing(5, 1, { type: 'shield' }),
    standing(6, 1, { ttl: 5 }), standing(7, 1, { tier: 1 }),
  ]);
  const bp = base(...Array.from({ length: 7 }, (_, i) => tile(i, 0, 'wall', i ? 2 : 1)));
  const result = previewBlueprint(s, 0, bp, 1, 1);
  assert.deepEqual(result.items.map((i) => i.action),
    ['same', 'same', 'blocked', 'blocked', 'blocked', 'blocked', 'upgrade']);
  assert.deepEqual(result.orders, [order(7, 1)]);
  assert.equal(result.affordable, true);
  assert.equal(result.totalCost, 10);
  assert.equal(result.blockedCount, 4);
  assert.equal(previewBlueprint(s, 1, bp, 1, 1).blockedCount, 7);
  assert.deepEqual(previewBlueprint(s, 0, bp, NaN, 1).orders, []);
});

test('affordability checks combined price and honors sim scrap refusals', () => {
  const bp = base(tile(0, 0), tile(1, 0));
  assert.equal(previewBlueprint(state(19), 0, bp, 8, 3).affordable, false);
  assert.equal(previewBlueprint(state(20), 0, bp, 8, 3).affordable, true);
  const result = previewBlueprint(state(4), 0, bp, 8, 3, {
    canBuild: (s, slot, type, cx) => cx === 8 ? 'scrap' : false,
  });
  assert.equal(result.affordable, false);
  assert.equal(result.totalCost, 10);
  assert.equal(result.blockedCount, 2);
  assert.deepEqual(result.items.map((i) => i.reason), ['scrap', 'blocked']);
  assert.deepEqual(result.orders, []);
});

test('preview safely rejects invalid quotes and negative map cells without a simulation', () => {
  const bp = base(tile(-1, 0), tile(0, 0), tile(1, 0, 'spikes'));
  const result = previewBlueprint(state(), 0, bp, 0, 0, {
    buildCost: (_, type) => type === 'spikes' ? 15 : NaN,
  });
  assert.deepEqual(result.items.map((item) => item.reason), ['bounds', 'cost', null]);
  assert.equal(result.totalCost, 15);
  assert.deepEqual(result.orders, [order(1, 0, 'spikes')]);
});

test('queue bounds each incoming stamp and preserves earlier batches ahead of new defenses', () => {
  const q = createBlueprintQueue();
  const orders = Array.from({ length: 100 }, (_, i) => order(i, 2));
  assert.equal(q.enqueue(orders), 64);
  assert.equal(q.enqueue([order(2, 3, 'turret')]), 1);
  assert.deepEqual(q.next(), orders[0]);
  assert.equal(q.snapshot().at(-1).type, 'turret');
  assert.equal(q.cancel(), 64);
});

test('queue prioritizes defenses, filters non-orders and drains one independent cell per tick', () => {
  const q = createBlueprintQueue();
  assert.equal(q.isEmpty(), true);
  const items = [
    order(1, 1), order(2, 1, 'frost'), order(3, 1, 'turret'), order(2, 1),
    { ...order(4, 1), action: 'same' }, { ...order(5, 1), action: 'blocked' },
    order(1.1, 2), order(5, 1, '__proto__'), null,
  ];
  assert.equal(q.enqueue(items), 3);
  assert.equal(q.enqueue([order(1, 1)]), 0);
  q.snapshot()[0].type = 'wall';
  items[1].cy = 17;
  assert.deepEqual(q.next(), order(3, 1, 'turret'));
  assert.equal(q.remaining(), 2);
  assert.deepEqual(q.next(), order(2, 1, 'frost'));
  assert.deepEqual(q.next(), order(1, 1));
  assert.equal(q.next(), null);
  assert.equal(q.isEmpty(), true);
  const result = previewBlueprint(state(999), 0, all, 1, 1);
  assert.equal(q.enqueue(result.orders), 11);
  assert.equal(q.cancel(), 11);
  assert.equal(q.next(), null);
  assert.equal(q.enqueue(result.items), 11);
  q.clear();
  assert.deepEqual(q.snapshot(), []);
  q.enqueue([order(1, 1, 'press'), order(2, 1, 'lamp'), order(3, 1, 'arc_beacon'), order(4, 1, 'turret')]);
  assert.deepEqual(q.snapshot().map((o) => o.type), ['turret', 'arc_beacon', 'lamp', 'press']);
});

test('storm_bastion and foundry_loop starter blueprints form their adjacency synergies', () => {
  const materialize = (id) => {
    const bp = STARTER_BLUEPRINTS.find((b) => b.id === id);
    return bp.items.map((item, i) => ({
      id: i + 1, team: 0, type: item.type, cx: 10 + item.dx, cy: 10 + item.dy, wait: 0, ttl: 0, hp: 100, max: 100,
    }));
  };
  assert.ok(computeAdjacencies(materialize('storm_bastion')).links.some((l) => l.kind === 'storm_grid'));
  assert.ok(computeAdjacencies(materialize('foundry_loop')).links.some((l) => l.kind === 'foundry_loop'));
});

function memory() {
  const map = new Map();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => map.set(key, value),
    removeItem: (key) => map.delete(key),
  };
}

test('store isolates starter and custom objects, persists edits, enforces capacity and protects imports', () => {
  const storage = memory(), opts = { key: 'bases', maxSaved: 2 };
  const store = createBlueprintStore(storage, opts);
  assert.deepEqual(store.list(), STARTER_BLUEPRINTS);
  const first = store.list()[0];
  first.items.length = 0;
  assert.ok(store.get(first.id).items.length);
  assert.equal(store.rename(first.id, 'New'), false);
  assert.equal(store.remove(first.id), false);
  const saved = store.save(STARTER_BLUEPRINTS[0]);
  assert.notEqual(saved.id, first.id);
  assert.equal(saved.builtIn, false);
  saved.name = 'Private';
  assert.notEqual(store.get(saved.id).name, 'Private');
  assert.equal(store.rename(saved.id, '  North  '), true);
  assert.equal(store.rename(saved.id, ' '), false);
  const imported = store.importBlueprint(store.exportBlueprint(saved.id));
  assert.notEqual(imported.id, saved.id);
  assert.equal(imported.name, 'North');
  assert.equal(store.save(all), null);
  assert.equal(store.importBlueprint(store.exportBlueprint(first.id)), null);
  assert.equal(store.save({ ...imported, name: 'South' }).name, 'South');
  assert.equal(store.get(saved.id).name, 'North');
  const reloaded = createBlueprintStore(storage, opts);
  assert.deepEqual(reloaded.list(), store.list());
  assert.equal(reloaded.remove(imported.id), true);
  assert.equal(reloaded.remove(imported.id), false);
  assert.equal(reloaded.get(imported.id), null);
  assert.equal(reloaded.exportBlueprint(imported.id), null);
  reloaded.clearSaved();
  assert.equal(storage.getItem(opts.key), null);
  assert.deepEqual(createBlueprintStore(storage, opts).list(), STARTER_BLUEPRINTS);
});

test('corrupt storage and invalid imports never replace starters or exceed the configured cap', () => {
  const storage = memory();
  const key = 'emberhold-blueprints-v1';
  for (const value of ['{', 'null', 'false', '{}', '[null, {}, 1]']) {
    storage.setItem(key, value);
    const store = createBlueprintStore(storage);
    assert.deepEqual(store.list(), STARTER_BLUEPRINTS);
    assert.equal(store.importBlueprint(value), null);
    assert.equal(store.save(base()), null);
  }
  const custom = { ...all, id: 'custom_1', builtIn: true };
  storage.setItem(key, JSON.stringify([
    STARTER_BLUEPRINTS[0], null, custom, { ...custom, name: 'Duplicate' }, { ...custom, id: 'other' },
  ]));
  const store = createBlueprintStore(storage, { maxSaved: 1 });
  assert.equal(store.list().length, STARTER_BLUEPRINTS.length + 1);
  assert.equal(store.get(custom.id).builtIn, false);
  assert.equal(store.get(custom.id).name, 'Rampart');
  assert.equal(createBlueprintStore(null, { maxSaved: 0 }).save(all), null);
});

test('blocked reads, quota errors and failed clears leave an editable in-memory store', () => {
  const fail = () => { throw new Error('storage disabled'); };
  for (const storage of [null, { getItem: fail, setItem: fail, removeItem: fail }]) {
    const store = createBlueprintStore(storage);
    const saved = store.save(all);
    assert.deepEqual(store.get(saved.id), saved);
    assert.equal(store.rename(saved.id, 'East'), true);
    assert.equal(store.get(saved.id).name, 'East');
    assert.equal(store.remove(saved.id), true);
    store.clearSaved();
    assert.deepEqual(store.list(), STARTER_BLUEPRINTS);
  }
});
