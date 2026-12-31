import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AGGRO, ARENA, CELL, COLS, TEAMS, TEAM_SIZE, WORLD, post } from '../public/sim.js';
import {
  MAP_IDS, MAPS, generateMap, validateMapState, mapSummary, biomePropLayout,
  terrainBlockingCells, terrainBlocked, hasLineOfSight, terrainRaycast, zoneAt, isSafeSpawnCell,
  inBrush, onIce, nearestGrove, nearestVent, iceDriftVelocity, mapVisionRange, mapCanSee,
  activeMapHazards, stepMapHazards, groveStatus, ventTiming,
  inFloodedTide, onViaduct, conveyorForce, craneTiming, nearCrystalVein, inRootFissure,
} from '../public/maps.js';

const DT = 1 / 60;
const TURN = 2 * Math.PI / 3;
const FEATURES = [
  'pillars', 'bridges', 'ice', 'brush', 'groves', 'vents',
  'tidalFlats', 'viaducts', 'conveyors', 'cranePads', 'crystals', 'rootFissures',
];
const roundTrip = (v) => JSON.parse(JSON.stringify(v));
const gap = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-8, `${a} != ${b}`);
const center = (cx, cy) => ({ x: (cx + 0.5) * CELL, y: (cy + 0.5) * CELL });
const idx = ({ cx, cy }) => cy * COLS + cx;
const grid = (p) => [Math.floor(p.x / CELL), Math.floor(p.y / CELL)];

function turn(p) {
  const a = Math.atan2(p.y - ARENA.y, p.x - ARENA.x) + TURN;
  const d = gap(p, ARENA);
  return { x: ARENA.x + d * Math.cos(a), y: ARENA.y + d * Math.sin(a) };
}

test('biome catalogue and fallback match the classic arena', () => {
  assert.deepEqual(MAP_IDS, ['glacier', 'ruin', 'caldera', 'spire', 'marches', 'barge', 'hearthvein']);
  assert.deepEqual(Object.keys(MAPS), MAP_IDS);
  assert.deepEqual(MAP_IDS.map((id) => MAPS[id].name), [
    'Glacier Basin', 'Sunken Ruin', 'Cinder Caldera', 'Overgrown Spire',
    'The Sunk Marches', 'The Provident Deck', 'The Hearthvein Rift',
  ]);
  assert.deepEqual(MAP_IDS.slice(4).map((id) => [MAPS[id].mood, MAPS[id].ambientTrack, MAPS[id].featureFlags]), [
    [1, 'marches', { tidalFlats: true, viaducts: true }],
    [0, 'barge', { conveyors: true, cranePads: true }],
    [2, 'hearthvein', { crystals: true, rootFissures: true }],
  ]);
  for (const id of MAP_IDS) {
    const d = MAPS[id];
    assert.ok(d.tagline && d.description && d.ambientTrack);
    assert.ok(Number.isInteger(d.mood) && d.mood >= 0 && d.mood <= 2);
    assert.deepEqual(Object.keys(d.palette), ['ground', 'shadow', 'edge', 'accent', 'water']);
    assert.ok(Object.values(d.palette).every((v) => /^#[0-9a-f]{6}$/i.test(v)));
  }
  const glacier = generateMap('glacier', 17);
  for (const id of [undefined, null, '', 'unknown', '__proto__', 'toString', ['ruin']]) {
    assert.deepEqual(generateMap(id, 17), glacier);
  }
  assert.deepEqual(glacier.bounds, { ...ARENA, ...WORLD });
  assert.equal(glacier.safeZones.length, 4);
  for (const p of [ARENA, ...TEAMS]) {
    const safe = glacier.safeZones.find((z) => gap(z, p) === 0);
    assert.equal(safe.r, p === ARENA ? 180 : 6 * CELL);
  }
});

for (const id of MAP_IDS) {
  test(`${id} is deterministic, JSON-safe, seed-sensitive and independently owned`, () => {
    const a = generateMap(id, 1001);
    const b = generateMap(id, 1001);
    const c = generateMap(id, 1002);
    assert.deepEqual(a, b);
    assert.deepEqual(roundTrip(a), a);
    assert.deepEqual(a.props, biomePropLayout(a));
    assert.notDeepEqual(a.props, c.props);
    assert.notDeepEqual(FEATURES.flatMap((k) => a[k]), FEATURES.flatMap((k) => c[k]));
    const summary = mapSummary(a);
    for (const key of FEATURES) {
      assert.equal(summary[key], a[key].length);
      assert.equal(a[key].length > 0, Boolean(MAPS[id].featureFlags[key]));
    }
    assert.equal(summary.blockedCells, terrainBlockingCells(a).length);
    // One layout for every map: the same keys in the same order.
    assert.deepEqual(Object.keys(a), Object.keys(generateMap('glacier', 1001)));
    a.props[0].x++;
    a.safeZones[0].r = 0;
    a.hazards.elapsed = 10;
    assert.deepEqual(b, generateMap(id, 1001));
  });

  test(`${id} rotates complete features including radii, deck sizes, headings and timings`, () => {
    for (const seed of [-2147483648, -42, 0, 1, 7, 999, 2147483647]) {
      const m = generateMap(id, seed);
      assert.deepEqual(validateMapState(roundTrip(m)), { ok: true, errors: [] });
      for (const key of [...FEATURES, 'props']) {
        const list = m[key];
        assert.equal(list.length % 3, 0);
        for (const p of list) {
          const rotated = turn(p);
          const q = list.find((other) => gap(other, rotated) < 1e-8);
          assert.ok(q && q !== p, `missing rotation of ${key} for seed ${seed}`);
          const same = { ...q, x: p.x, y: p.y };
          if (p.angle !== undefined) {
            // A heading turns a third with its deck.
            close(Math.cos(q.angle), Math.cos(p.angle + TURN));
            close(Math.sin(q.angle), Math.sin(p.angle + TURN));
            same.angle = p.angle;
          }
          assert.equal(p.angle !== undefined, key === 'viaducts' || key === 'conveyors');
          assert.deepEqual(same, p);
          if (key === 'pillars') {
            const area = (pillar) => terrainBlockingCells({ pillars: [pillar] }).length;
            assert.equal(area(p), area(q));
          }
        }
      }
    }
  });

  test(`${id} keeps whole features out of safe zones and the sea across seeds`, () => {
    for (let seed = 0; seed < 120; seed++) {
      const m = generateMap(id, seed);
      const check = validateMapState(m);
      assert.ok(check.ok, `${id} seed ${seed}: ${check.errors.join(', ')}`);
      for (const p of FEATURES.flatMap((key) => m[key])) {
        assert.ok(gap(p, ARENA) >= 180 + p.r);
        assert.ok(gap(p, ARENA) + p.r <= ARENA.r);
        for (const t of TEAMS) assert.ok(gap(p, t) > 6 * CELL + p.r);
      }
      const cells = terrainBlockingCells(m);
      assert.equal(cells.length > 0, id === 'ruin');
      for (const { cx, cy } of cells) {
        const p = center(cx, cy);
        const pad = CELL / Math.SQRT2;
        assert.ok(gap(p, ARENA) >= 180 + pad);
        assert.ok(gap(p, ARENA) + pad <= ARENA.r);
        for (const t of TEAMS) assert.ok(gap(p, t) > 6 * CELL + pad);
      }
    }
  });
}

test('Ruin raster is sorted, unique and matches every cell query', () => {
  const m = generateMap('ruin', 104);
  const cells = terrainBlockingCells(m);
  const indices = cells.map(idx);
  assert.deepEqual(indices, [...new Set(indices)].sort((a, b) => a - b));
  const blocked = new Set(indices);
  for (let cy = 0; cy < WORLD.h / CELL; cy++) for (let cx = 0; cx < COLS; cx++) {
    const { x, y } = center(cx, cy);
    const solid = blocked.has(cy * COLS + cx);
    assert.equal(terrainBlocked(m, cx, cy), solid);
    assert.equal(zoneAt(m, x, y).blocked, solid);
    assert.equal(hasLineOfSight(m, x, y, x, y), !solid);
    if (solid) assert.ok(!isSafeSpawnCell(m, cx, cy));
  }
  cells[0].cx = -1;
  assert.deepEqual(terrainBlockingCells(m).map(idx), indices);
});

test('Ember squares, all guard posts and straight Core approaches stay walkable', () => {
  for (let seed = 0; seed < 64; seed++) {
    const m = generateMap('ruin', seed);
    for (const [i, e] of TEAMS.entries()) {
      for (const dx of [-1, 0]) for (const dy of [-1, 0]) {
        assert.equal(terrainBlocked(m, e.x / CELL + dx, e.y / CELL + dy), false);
      }
      for (let k = 0; k < TEAM_SIZE; k++) {
        const p = post(i, k);
        assert.equal(zoneAt(m, p.x, p.y).kind, 'ground');
        assert.ok(!terrainBlocked(m, ...grid(p)));
      }
      assert.ok(hasLineOfSight(m, e.x, e.y, ARENA.x, ARENA.y));
      // Check an actual four-neighbour path on the grid, independent of LOS.
      let [cx, cy] = grid(e);
      const [tx, ty] = grid(ARENA);
      while (cx !== tx || cy !== ty) {
        const toward = [Math.sign(tx - cx), Math.sign(ty - cy)];
        const next = [center(cx + toward[0], cy), center(cx, cy + toward[1])];
        const cross = (p) => Math.abs((p.x - e.x) * (ARENA.y - e.y) - (p.y - e.y) * (ARENA.x - e.x));
        if (cy === ty || (cx !== tx && cross(next[0]) <= cross(next[1]))) cx += toward[0];
        else cy += toward[1];
        assert.ok(!terrainBlocked(m, cx, cy));
      }
    }
  }
});

test('Ruin bridges are radial walkable rectangles between pillar banks', () => {
  const m = generateMap('ruin', 821);
  for (const b of m.bridges) {
    const dx = (b.x - ARENA.x) / gap(b, ARENA), dy = (b.y - ARENA.y) / gap(b, ARENA);
    const at = (u, v) => zoneAt(m, b.x + u * dx - v * dy, b.y + u * dy + v * dx);
    assert.equal(at(0, 0).zone, b);
    for (const side of [-1, 1]) {
      assert.ok(at(side * (b.length / 2 - 1), b.width / 2 - 1).bridge);
      assert.ok(!at(side * (b.length / 2 + 1), 0).bridge);
      assert.ok(!at(0, side * (b.width / 2 + 1)).bridge);
      assert.ok(at(0, side * 170).blocked);
    }
    assert.ok(isSafeSpawnCell(m, ...grid(b)));
  }
});

test('terrain rays hit the first occupied square from either direction and stop vision', () => {
  const mapState = generateMap('ruin', 21);
  const p = mapState.pillars[0];
  for (const [dx, dy] of [[160, 0], [0, 160], [120, 120], [-120, 120]]) {
    const a = { x: p.x - dx, y: p.y - dy, team: 0 };
    const b = { x: p.x + dx, y: p.y + dy, team: 1 };
    for (const [s, t] of [[a, b], [b, a]]) {
      const ray = [s.x, s.y, t.x, t.y];
      assert.ok(!hasLineOfSight(mapState, ...ray));
      assert.equal(mapVisionRange({ mapState }, s, t), 0);
      assert.ok(!mapCanSee({ mapState }, s, t));
      const hit = terrainRaycast(mapState, ...ray);
      assert.equal(hit.pillar, p);
      assert.ok(hit.t > 0 && hit.t < 0.5);
      close(hit.x, s.x + (t.x - s.x) * hit.t);
      close(hit.y, s.y + (t.y - s.y) * hit.t);
      assert.ok(terrainBlocked(mapState, hit.cx, hit.cy));
      assert.ok(hasLineOfSight(generateMap('glacier'), ...ray));
    }
  }
  const one = { pillars: [{ x: 220, y: 220, r: 5 }] };
  assert.ok(hasLineOfSight(one, 180, 219, 199, 219));
  assert.ok(!hasLineOfSight(one, 180, 220, 220, 180)); // corner
  assert.equal(terrainRaycast(one, 100, 220, 300, 220).t, 0.5);
  assert.equal(terrainRaycast(one, 220, 220, 300, 220).t, 0);
});

// ---------------------------------------------------------- terrain rules

test('zone queries distinguish the shoreline, open ground and neutral spawn clearance', () => {
  const m = generateMap('caldera');
  assert.deepEqual(zoneAt(m, ARENA.x, ARENA.y), {
    kind: 'ground', zone: null, inArena: true, ice: false, brush: false,
    grove: false, bridge: false, vent: false, tidalFlat: false, viaduct: false,
    conveyor: false, cranePad: false, crystal: false, rootFissure: false, blocked: false,
  });
  assert.ok(zoneAt(m, ARENA.x + ARENA.r, ARENA.y).inArena);
  const water = zoneAt(m, ARENA.x + ARENA.r + 1, ARENA.y);
  assert.equal(water.kind, 'water');
  assert.equal(water.inArena, false);
  for (const p of [ARENA, ...TEAMS, ...m.vents]) assert.ok(!isSafeSpawnCell(m, ...grid(p)));
  for (const [cx, cy] of [[-1, 40], [12, 1.5], [0, 0], [COLS, 0], [45, 85]]) {
    assert.ok(!isSafeSpawnCell(m, cx, cy));
  }
  assert.ok(isSafeSpawnCell(m, 45, 33));
  for (const v of m.vents) {
    assert.equal(nearestVent(m, v.x, v.y), v);
    assert.equal(zoneAt(m, v.x, v.y).zone, v);
    assert.ok(zoneAt(m, v.x, v.y).vent);
  }
  assert.equal(nearestGrove(m, 0, 0), null);
});

test('nearest-zone ties resolve geometrically even when the array is reversed', () => {
  const m = generateMap('spire', 523);
  const nearest = nearestGrove(m, ARENA.x, ARENA.y);
  m.groves.reverse();
  assert.equal(nearestGrove(m, ARENA.x, ARENA.y), nearest);
  const a = { x: 1600, y: 1800 }, b = { x: 1400, y: 1800 };
  assert.equal(nearestVent({ vents: [b, a] }, 1500, 1800), a);
});

test('Glacier coasts, brakes and turns continuously, with immediate control on snow', () => {
  const m = generateMap('glacier', 820);
  const p = m.ice[0];
  assert.ok(onIce(m, p.x + p.r, p.y));
  assert.ok(!onIce(m, p.x + p.r + 0.01, p.y));
  assert.equal(zoneAt(m, p.x, p.y).kind, 'ice');
  assert.ok(!inBrush(m, p.x, p.y));
  const unit = { x: p.x, y: p.y, vx: 160, vy: 0 };
  const original = { ...unit };
  const brake = iceDriftVelocity(m, unit, 0, 0, DT);
  close(brake.vx, 160 * (1 - MAPS.glacier.iceFriction));
  assert.equal(brake.vy, 0);
  const turn = iceDriftVelocity(m, unit, 0, -160, 0.1);
  assert.ok(turn.vx > 0 && turn.vx < brake.vx && turn.vy < 0 && turn.vy > -160);
  const half = iceDriftVelocity(m, unit, 0, -160, 0.05);
  const both = iceDriftVelocity(m, { ...unit, ...half }, 0, -160, 0.05);
  close(both.vx, turn.vx);
  close(both.vy, turn.vy);
  assert.deepEqual(iceDriftVelocity(m, unit, -160, 0, 0), { vx: 160, vy: 0 });
  assert.deepEqual(iceDriftVelocity(m, { ...unit, ...ARENA }, -160, 0, DT), { vx: -160, vy: 0 });
  assert.deepEqual(unit, original);
  assert.deepEqual(terrainBlockingCells(m), []);
});

test('Spire brush caps rival sight, shortens AI aggro and preserves allied sight', () => {
  const mapState = generateMap('spire', 31);
  const state = { mapState };
  const p = mapState.brush[0];
  const target = { x: p.x, y: p.y, team: 1, kind: 'dart' };
  const rival = { x: p.x - 250, y: p.y, team: 0, visionRange: 600 };
  const ally = { ...rival, team: 1 };
  const enemy = { x: p.x + 115, y: p.y, team: 1, type: 'skitter' };
  assert.ok(inBrush(mapState, p.x, p.y));
  assert.ok(zoneAt(mapState, p.x, p.y).brush);
  assert.ok(!inBrush(mapState, rival.x, rival.y));
  assert.equal(mapVisionRange(state, rival, target), MAPS.spire.brushRevealRange);
  assert.ok(!mapCanSee(state, rival, target));
  assert.ok(mapCanSee(state, { ...rival, x: p.x + MAPS.spire.brushRevealRange }, target));
  assert.equal(mapVisionRange(state, ally, target), ally.visionRange);
  assert.equal(mapVisionRange(state, enemy, target), AGGRO * MAPS.spire.brushAggroMult);
  assert.ok(!mapCanSee(state, enemy, target));
  assert.ok(mapCanSee(state, target, rival));
  assert.equal(mapVisionRange(state, enemy, rival), AGGRO);
});

test('Phantom Fog halves effective sight after brush concealment and never reveals a blocked target', () => {
  const state = { mapState: generateMap('spire', 789), eclipse: 'phantom_fog' };
  const p = state.mapState.brush[0];
  const a = { team: 0, x: p.x + 70, y: p.y, visionRange: 500 };
  const b = { team: 1, x: p.x, y: p.y };
  assert.equal(mapVisionRange(state, a, b), MAPS.spire.brushRevealRange / 2);
  assert.ok(!mapCanSee(state, a, b));
  assert.ok(mapCanSee({ ...state, eclipse: null }, a, b));
  assert.equal(mapVisionRange(state, { ...a, type: 'breaker', visionRange: 200 }, b),
    100 * MAPS.spire.brushAggroMult);
  assert.equal(mapVisionRange({ eclipse: 'phantom_fog' }, a, b), 250);
  assert.equal(mapVisionRange({ eclipse: 'blood_moon' }, a, b), 500);
  state.mapState = generateMap('ruin', 1);
  const q = state.mapState.pillars[0];
  assert.equal(mapVisionRange(state, { ...a, x: q.x - 120, y: q.y }, { ...b, x: q.x + 120, y: q.y }), 0);
});

// ---------------------------------------------------------- Caldera nights

function night(seed = 4) {
  return { mapState: generateMap('caldera', seed), phase: 'night', t: 193.5, heroes: [], enemies: [] };
}

test('vent warning, single impact and cooldown hit only live units in the blast', () => {
  const state = night();
  const v = state.mapState.vents[0];
  const d = MAPS.caldera;
  const live = { x: v.x, y: v.y, alive: true, hp: 50 };
  state.heroes = [live, { ...live, alive: false }, { ...live, out: true }, { ...live, x: v.x + v.r + 1 }];
  state.enemies = [{ x: v.x + v.r, y: v.y, hp: 80 }, { ...live, dead: true }, { ...live, hp: 0 }];
  const before = roundTrip(state);
  const hits = [], fx = [], blasts = [];
  const hooks = {
    onHazardDamageHero: (...args) => hits.push(['hero', ...args]),
    onHazardDamageEnemy: (...args) => hits.push(['enemy', ...args]),
    onFx: (...args) => fx.push(args),
    onEruption: (vent) => blasts.push(vent),
  };
  stepMapHazards(state, DT, hooks);
  assert.equal(state.hazards.length, 3);
  assert.ok(state.hazards.every((h) => h.phase === 'telegraph'));
  assert.deepEqual(fx[0], ['ventTelegraph', v.x, v.y, v.r, d.ventTelegraph]);
  assert.equal(fx.length, 3);
  assert.deepEqual(ventTiming(v, 0), { phase: 'telegraph', remaining: d.ventTelegraph, nextBlast: d.ventTelegraph });
  stepMapHazards(state, d.ventTelegraph - 2 * DT, hooks);
  assert.equal(hits.length, 0);
  stepMapHazards(state, DT, hooks);
  assert.deepEqual(blasts, state.mapState.vents.slice(0, 3));
  assert.deepEqual(fx[3], ['ventEruption', v.x, v.y, v.r, d.ventDuration]);
  assert.deepEqual(hits, [
    ['hero', live, d.ventDamageHero, v],
    ['enemy', state.enemies[0], d.ventDamageEnemy, v],
  ]);
  assert.ok(state.hazards.every((h) => h.phase === 'eruption'));
  assert.deepEqual(activeMapHazards(state.mapState), state.hazards);
  assert.equal(mapSummary(state.mapState).activeHazards, 3);
  stepMapHazards(state, d.ventDuration / 2, hooks);
  assert.equal(hits.length, 2);
  stepMapHazards(state, d.ventDuration / 2, hooks);
  assert.equal(fx.length, 6);
  assert.ok('hazards' in state && state.hazards === undefined);
  assert.equal(ventTiming(v, d.ventTelegraph + d.ventDuration).phase, 'cooldown');
  assert.deepEqual(state.heroes, before.heroes);
  assert.deepEqual(state.enemies, before.enemies);
  assert.equal(state.t, before.t);
});

test('dawn cancels pending vents, clears the clock and grants the next night a full warning', () => {
  const state = night();
  let eruptions = 0;
  const hooks = { onEruption: () => eruptions++ };
  stepMapHazards(state, MAPS.caldera.ventTelegraph - DT, hooks);
  state.phase = 'day';
  stepMapHazards(state, 50, hooks);
  assert.deepEqual(state.mapState.hazards, {});
  assert.ok('hazards' in state && state.hazards === undefined);
  state.phase = 'night';
  stepMapHazards(state, 2 * DT, hooks);
  assert.equal(eruptions, 0);
  assert.equal(state.hazards[0].phase, 'telegraph');
  state.phase = 'over';
  stepMapHazards(state, 10, hooks);
  assert.equal(state.hazards, undefined);
  assert.equal(eruptions, 0);
});

test('large steps, 60 Hz steps and a JSON restore replay the same staggered events', () => {
  function run(dt, count, restore = false) {
    let state = night();
    const events = [];
    const hooks = { onFx: (...args) => events.push(args) };
    for (let i = 0; i < count; i++) {
      stepMapHazards(state, dt, hooks);
      if (restore && i === 311) state = roundTrip(state);
    }
    return { events, active: state.hazards };
  }
  const seconds = 2 * MAPS.caldera.ventCycle + MAPS.caldera.ventTelegraph;
  const full = run(seconds, 1);
  assert.deepEqual(run(DT, seconds * 60, true), full);
  assert.deepEqual(run(0.25, seconds * 4), full);
  assert.equal(full.events.length, 2 * (2 * 9 + 3));
  assert.equal(full.active[0].phase, 'eruption');
  const vents = night().mapState.vents;
  for (const [i, v] of vents.entries()) {
    assert.equal(full.events.filter(([kind, x, y]) =>
      kind === 'ventEruption' && x === v.x && y === v.y).length, i < 3 ? 3 : 2);
  }
});

// ----------------------------------------------------------- grove control

test('a held grove heals injured allies up to their caps, halts when contested and resumes immediately', () => {
  const mapState = generateMap('spire', 41);
  const g = mapState.groves[0];
  assert.equal(nearestGrove(mapState, g.x, g.y), g);
  assert.equal(zoneAt(mapState, g.x, g.y).kind, 'grove');
  assert.ok(!inBrush(mapState, g.x, g.y));
  const a = { x: g.x, y: g.y, team: 0, hp: 50, max: 100, alive: true };
  const b = { ...a, hp: 99, x: g.x + g.r };
  const rival = { ...a, team: 2, hp: 100, x: g.x + g.r + 1 };
  const state = {
    mapState, phase: 'day', enemies: [{ x: g.x, y: g.y, team: 1 }],
    heroes: [a, b, rival, { ...a, alive: false }, { ...a, hp: 0 }, { ...a, out: true, team: 1 }],
  };
  const healed = [];
  const hooks = {
    onGroveHealHero(h, amount, grove) {
      assert.equal(grove, g);
      healed.push([h, amount]);
      h.hp += amount;
    },
  };
  assert.deepEqual(groveStatus(g, state.heroes), {
    owner: 0, contested: false, occupants: 2, healPerSec: MAPS.spire.groveHealPerSec,
  });
  stepMapHazards(state, 0.5, hooks);
  assert.deepEqual(healed, [[a, 4], [b, 1]]);
  assert.equal(b.hp, b.max);
  rival.x = g.x;
  state.phase = 'night';
  assert.deepEqual(groveStatus(g, state.heroes), { owner: null, contested: true, occupants: 3, healPerSec: 0 });
  stepMapHazards(state, 4, hooks);
  assert.equal(healed.length, 2);
  rival.alive = false;
  stepMapHazards(state, 0.25, hooks);
  assert.equal(a.hp, 56);
  a.x += 300;
  stepMapHazards(state, 1, hooks);
  assert.equal(healed.length, 3);
  a.x = g.x;
  state.phase = 'over';
  stepMapHazards(state, 1, hooks);
  assert.equal(healed.length, 3);
  assert.ok(!('hazards' in state) && !('tideLevel' in state));
  assert.deepEqual(groveStatus(g, []), { owner: null, contested: false, occupants: 0, healPerSec: 0 });
});

test('different teams can hold separate groves and fractional healing is independent of step size', () => {
  const run = (dt, count) => {
    const mapState = generateMap('spire');
    const heroes = mapState.groves.map(({ x, y }, team) => ({ x, y, team, hp: 12, max: 100 }));
    for (let i = 0; i < count; i++) {
      stepMapHazards({ mapState, heroes }, dt, { onGroveHealHero(h, amount) { h.hp += amount; } });
    }
    return heroes;
  };
  const batch = run(2, 1);
  const steps = run(DT, 120);
  for (const [i, h] of batch.entries()) {
    close(h.hp, 12 + 2 * MAPS.spire.groveHealPerSec);
    close(steps[i].hp, h.hp);
  }
});

// ------------------------------------------------------------ Thaw biomes

test('Marches flats flood only at night and a radial viaduct stays dry above its flat', () => {
  const m = generateMap('marches', 77);
  for (const deck of m.viaducts) {
    const flat = m.tidalFlats.find((f) => gap(f, deck) < 1e-6);
    assert.ok(flat && flat.r * 2 < deck.length && flat.r > deck.width);
    const c = Math.cos(deck.angle), s = Math.sin(deck.angle);
    const at = (u, v) => [deck.x + u * c - v * s, deck.y + u * s + v * c];
    // The long axis points along the lane.
    close(Math.abs(c * (deck.x - ARENA.x) + s * (deck.y - ARENA.y)), gap(deck, ARENA));
    assert.ok(onViaduct(m, ...at(0, 0)));
    assert.equal(zoneAt(m, ...at(0, 0)).zone, deck);
    assert.deepEqual([zoneAt(m, ...at(0, 0)).kind, zoneAt(m, ...at(0, 0)).tidalFlat], ['viaduct', true]);
    for (const side of [-1, 1]) {
      assert.ok(onViaduct(m, ...at(side * (deck.length / 2 - 1), side * (deck.width / 2 - 1))));
      assert.ok(!onViaduct(m, ...at(side * (deck.length / 2 + 1), 0)));
      const wade = at(0, side * (deck.width / 2 + 1));
      assert.ok(!onViaduct(m, ...wade));
      assert.equal(zoneAt(m, ...wade).zone, flat);
      assert.deepEqual([zoneAt(m, ...wade).kind, zoneAt(m, ...wade).viaduct], ['tidalFlat', false]);
      assert.ok(inFloodedTide(m, ...wade, 'night'));
      assert.ok(inFloodedTide(m, ...wade, 1));
      for (const dry of ['day', 'over', undefined, 0, 0.25]) assert.ok(!inFloodedTide(m, ...wade, dry));
    }
    assert.ok(!inFloodedTide(m, ...at(0, 0), 'night'));
  }
  assert.ok(!inFloodedTide(m, ARENA.x, ARENA.y, 'night'));
  const flat = m.tidalFlats.at(-1);
  assert.ok(inFloodedTide(m, flat.x + flat.r, flat.y, 'night'));
  assert.ok(!inFloodedTide(m, flat.x + flat.r + 0.01, flat.y, 'night'));
  assert.ok(!inFloodedTide(generateMap('glacier'), flat.x, flat.y, 'night'));
  assert.ok(!inFloodedTide(undefined, flat.x, flat.y, 'night') && !onViaduct(undefined, 0, 0));
  assert.equal(MAPS.marches.tideSpeedMult, 0.7);
  assert.equal(MAPS.glacier.tideSpeedMult, 1);

  const state = { mapState: m, phase: 'night', heroes: [], enemies: [] };
  stepMapHazards(state, DT);
  assert.equal(state.tideLevel, 1);
  for (let seed = 1; seed <= 500; seed++) {
    const sample = generateMap('marches', seed);
    for (const deck of sample.viaducts) {
      const flat = sample.tidalFlats.find((f) => gap(f, deck) < 1e-6);
      assert.ok(flat && flat.r * 2 < deck.length, `seed ${seed}: flat radius ${flat?.r} vs length ${deck.length}`);
      const c = Math.cos(deck.angle), s = Math.sin(deck.angle);
      for (const u of [-flat.r, -flat.r / 2, 0, flat.r / 2, flat.r]) {
        assert.ok(!inFloodedTide(sample, deck.x + u * c, deck.y + u * s, 1), `seed ${seed}: wet centreline at ${u}`);
      }
    }
  }
  state.phase = 'day';
  stepMapHazards(state, DT);
  assert.equal(state.tideLevel, 0);
  assert.ok(!('hazards' in state));
  assert.deepEqual(m.hazards, {});
  assert.deepEqual(activeMapHazards(m), []);
});

test('Barge belts push along their heading and stop at their edges', () => {
  const m = generateMap('barge', 9);
  const still = { vx: 0, vy: 0 };
  for (const b of m.conveyors) {
    const c = Math.cos(b.angle), s = Math.sin(b.angle);
    const at = (u, v) => [b.x + u * c - v * s, b.y + u * s + v * c];
    assert.equal(b.speed, MAPS.barge.conveyorSpeed);
    assert.deepEqual(conveyorForce(m, ...at(0, 0)), { vx: b.speed * c, vy: b.speed * s });
    assert.deepEqual(conveyorForce(m, ...at(b.length / 2 - 1, 1 - b.width / 2)), conveyorForce(m, b.x, b.y));
    assert.deepEqual(conveyorForce(m, ...at(b.length / 2 + 1, 0)), still);
    assert.deepEqual(conveyorForce(m, ...at(0, b.width / 2 + 1)), still);
    assert.equal(zoneAt(m, b.x, b.y).zone, b);
    assert.deepEqual([zoneAt(m, b.x, b.y).kind, zoneAt(m, b.x, b.y).conveyor], ['conveyor', true]);
  }
  // Lane belts run along the lane and the others across it, each trio at one pace round the Core.
  const [lane, , , ring] = m.conveyors;
  const radial = (b) => (Math.cos(b.angle) * (b.x - ARENA.x) + Math.sin(b.angle) * (b.y - ARENA.y)) / gap(b, ARENA);
  close(Math.abs(radial(lane)), 1);
  close(radial(ring), 0);
  assert.deepEqual(conveyorForce(m, ARENA.x, ARENA.y), still);
  assert.deepEqual(conveyorForce(generateMap('ruin'), lane.x, lane.y), still);
  assert.deepEqual(conveyorForce(undefined, lane.x, lane.y), still);
});

test('a crane warns its pad, drops once on live units, leaves a crate and rests until its next cycle', () => {
  const state = { mapState: generateMap('barge', 9), phase: 'night', t: 40, heroes: [], enemies: [] };
  const m = state.mapState, d = MAPS.barge;
  const [pad, p1, p2, late] = m.cranePads;
  assert.deepEqual([d.craneDamageHero, d.craneScrap], [45, 12]);
  assert.deepEqual(craneTiming(pad, 0), { phase: 'telegraph', remaining: d.craneTelegraph, nextDrop: d.craneTelegraph });
  const landing = craneTiming(pad, d.craneTelegraph);
  assert.deepEqual([landing.phase, landing.nextDrop], ['drop', d.craneTelegraph + d.craneCycle]);
  close(landing.remaining, d.craneDuration);
  assert.equal(craneTiming(pad, d.craneTelegraph + d.craneDuration).phase, 'cooldown');
  assert.deepEqual(craneTiming(late, 0), { phase: 'cooldown', remaining: late.offset, nextDrop: late.offset + d.craneTelegraph });
  assert.equal(craneTiming(late, late.offset).phase, 'telegraph');
  for (const p of m.cranePads) {
    assert.equal(zoneAt(m, p.x, p.y).zone, p);
    assert.ok(zoneAt(m, p.x, p.y).cranePad);
    assert.ok(!isSafeSpawnCell(m, ...grid(p)));
  }

  const hero = { x: pad.x, y: pad.y, alive: true, hp: 100 };
  const enemy = { x: pad.x + pad.r, y: pad.y, hp: 60 };
  state.heroes = [hero, { ...hero, x: pad.x + pad.r + 1 }, { ...hero, alive: false }];
  state.enemies = [enemy, { ...enemy, hp: 0 }];
  const before = roundTrip(state);
  const log = [];
  const hooks = {
    onFx: (...args) => log.push(args),
    onHazardDamageHero: (...args) => log.push(['hero', ...args]),
    onHazardDamageEnemy: (...args) => log.push(['enemy', ...args]),
    onCraneCrate: (p) => log.push(['crate', p]),
  };
  stepMapHazards(state, DT, hooks);
  assert.deepEqual(log, [pad, p1, p2].map((p) => ['craneTelegraph', p.x, p.y, p.r, d.craneTelegraph]));
  assert.deepEqual(state.hazards, [pad, p1, p2].map((p, padId) => (
    { kind: 'crane', phase: 'telegraph', padId, x: p.x, y: p.y, r: p.r })));
  log.length = 0;
  stepMapHazards(state, d.craneTelegraph, hooks);
  const drop = (p) => ['craneDrop', p.x, p.y, p.r, d.craneDuration];
  assert.deepEqual(log, [
    drop(pad), ['hero', hero, d.craneDamageHero, pad], ['enemy', enemy, d.craneDamageEnemy, pad], ['crate', pad],
    drop(p1), ['crate', p1], drop(p2), ['crate', p2],
  ]);
  assert.ok(state.hazards.every((h) => h.phase === 'drop'));
  assert.deepEqual(activeMapHazards(m), state.hazards);
  assert.equal(mapSummary(m).activeHazards, 3);
  stepMapHazards(state, d.craneDuration, hooks);
  assert.equal(log.length, 8);
  assert.ok('hazards' in state && state.hazards === undefined);
  // The second trio takes its turn half a cycle later.
  log.length = 0;
  stepMapHazards(state, late.offset + d.craneTelegraph - m.hazards.elapsed, hooks);
  assert.deepEqual(log.map(([kind]) => kind),
    ['craneTelegraph', 'craneTelegraph', 'craneTelegraph', 'craneDrop', 'crate', 'craneDrop', 'crate', 'craneDrop', 'crate']);
  assert.deepEqual(state.hazards.map((h) => h.padId), [3, 4, 5]);
  assert.ok(validateMapState(roundTrip(m)).ok);
  state.phase = 'day';
  stepMapHazards(state, 5, hooks);
  assert.deepEqual(m.hazards, {});
  assert.equal(state.hazards, undefined);
  assert.equal(log.length, 9);
  assert.deepEqual(state.heroes, before.heroes);
  assert.deepEqual(state.enemies, before.enemies);
});

test('crane events are the same in one long step, in 60 Hz steps and after a JSON restore', () => {
  function run(dt, count, restore = false) {
    let state = { mapState: generateMap('barge', 4), phase: 'night', heroes: [], enemies: [] };
    const events = [];
    const hooks = { onFx: (...args) => events.push(args), onCraneCrate: (p) => events.push(['crate', p.x, p.y]) };
    for (let i = 0; i < count; i++) {
      stepMapHazards(state, dt, hooks);
      if (restore && i === 311) state = roundTrip(state);
    }
    return { events, active: state.hazards };
  }
  const seconds = 2 * MAPS.barge.craneCycle + MAPS.barge.craneTelegraph;
  const full = run(seconds, 1);
  assert.deepEqual(run(DT, seconds * 60, true), full);
  assert.deepEqual(run(0.25, seconds * 4), full);
  assert.equal(full.events.filter(([kind]) => kind === 'crate').length, 3 * 3 + 3 * 2);
  assert.equal(full.active[0].phase, 'drop');
});

test('Hearthvein fissures mend every living hero in them and each crystal reports with the step', () => {
  const mapState = generateMap('hearthvein', 12);
  const f = mapState.rootFissures[0], c = mapState.crystals[0];
  assert.ok(inRootFissure(mapState, f.x + f.r, f.y));
  assert.ok(!inRootFissure(mapState, f.x + f.r + 0.01, f.y));
  assert.ok(!inRootFissure(generateMap('spire'), f.x, f.y) && !inRootFissure(undefined, f.x, f.y));
  assert.deepEqual([zoneAt(mapState, f.x, f.y).kind, zoneAt(mapState, f.x, f.y).rootFissure], ['rootFissure', true]);
  assert.equal(zoneAt(mapState, c.x, c.y).zone, c);
  assert.ok(zoneAt(mapState, c.x, c.y).crystal);
  assert.equal(MAPS.hearthvein.crystalRange, 120);
  assert.equal(nearCrystalVein(mapState, c.x + 120, c.y), c);
  assert.equal(nearCrystalVein(mapState, c.x, c.y - 120.01), null);
  assert.equal(nearCrystalVein(mapState, c.x, c.y - 120.01, 121), c);
  assert.equal(nearCrystalVein(mapState, ARENA.x, ARENA.y), null);
  assert.equal(nearCrystalVein(generateMap('spire'), c.x, c.y), null);
  assert.equal(nearCrystalVein(undefined, c.x, c.y), null);
  // A tie at the Core resolves by position, not by the order of the list.
  const tie = nearCrystalVein(mapState, ARENA.x, ARENA.y, 2000);
  mapState.crystals.reverse();
  assert.equal(nearCrystalVein(mapState, ARENA.x, ARENA.y, 2000), tie);
  mapState.crystals.reverse();

  const a = { x: f.x, y: f.y, team: 0, hp: 50, max: 100, alive: true };
  const rival = { ...a, team: 2, hp: 99.5, x: f.x + f.r };
  const state = {
    mapState, phase: 'night', enemies: [{ x: f.x, y: f.y, hp: 10 }],
    heroes: [a, rival, { ...a, alive: false }, { ...a, hp: 100 }, { ...a, x: f.x + f.r + 1 }],
  };
  const healed = [], pulses = [];
  const hooks = {
    onFissureHealHero(h, amount, fissure) {
      assert.equal(fissure, f);
      healed.push([h, amount]);
      h.hp += amount;
    },
    onCrystalPulse: (crystal, dt) => pulses.push([crystal, dt]),
  };
  stepMapHazards(state, 0.5, hooks);
  assert.deepEqual(healed.map(([h]) => h), [a, rival]);
  close(a.hp, 50 + 0.5 * MAPS.hearthvein.fissureHealPerSec);
  assert.equal(MAPS.hearthvein.fissureHealPerSec, 3);
  assert.equal(rival.hp, rival.max);
  assert.deepEqual(pulses, mapState.crystals.map((k) => [k, 0.5]));
  state.phase = 'day';
  for (let i = 0; i < 30; i++) stepMapHazards(state, DT, hooks);
  close(a.hp, 53);
  assert.equal(healed.length, 2 + 30);
  state.phase = 'over';
  stepMapHazards(state, 1, hooks);
  assert.equal(healed.length, 32);
  assert.equal(pulses.length, 31 * mapState.crystals.length);
  assert.ok(!('hazards' in state) && !('tideLevel' in state));
});

test('missing maps, inactive biomes, invalid steps and absent callbacks do not change unrelated state', () => {
  for (const state of [{}, { t: 7, heroes: [] }, ...['glacier', 'ruin', 'barge', 'hearthvein'].map((id) => ({ mapState: generateMap(id) }))]) {
    const before = roundTrip(state);
    stepMapHazards(state, DT);
    assert.deepEqual(state, before);
  }
  for (const dt of [0, -1, NaN, Infinity]) {
    const s = night();
    stepMapHazards(s, dt);
    assert.deepEqual(s, night());
  }
  for (const id of ['spire', 'caldera', 'barge', 'hearthvein']) {
    const mapState = generateMap(id);
    const { x, y } = mapState.groves[0] ?? mapState.vents[0] ?? mapState.cranePads[0] ?? mapState.rootFissures[0];
    const hero = { x, y, hp: 40, max: 50 };
    const state = { phase: 'night', heroes: [hero], mapState };
    stepMapHazards(state, 2);
    assert.equal(hero.hp, 40);
    assert.ok(validateMapState(roundTrip(mapState)).ok);
  }
});

test('validation rejects broken geometry, corrupt protections, unbalanced rotations and overlapping warnings', () => {
  for (const bad of [null, {}, { id: 'ruin' }, { id: 'toString' }]) {
    assert.equal(validateMapState(bad).ok, false);
  }
  for (const [id, corrupt] of [
    ['glacier', (m) => m.ice[0].x++],
    ['glacier', (m) => m.ice.splice(1, 1)],
    ['glacier', (m) => m.safeZones.pop()],
    ['glacier', (m) => { m.bounds.w = 3000; }],
    ['ruin', (m) => Object.assign(m.pillars[0], { x: TEAMS[0].x, y: TEAMS[0].y })],
    ['ruin', (m) => m.bridges.push(...roundTrip(m.bridges))],
    ['ruin', (m) => { m.bridges[0].width = -5; }],
    ['spire', (m) => Object.assign(m.groves[0], ARENA)],
    ['spire', (m) => { m.brush[0].r = Infinity; }],
    ['spire', (m) => { m.props[0] = null; }],
    ['caldera', (m) => { m.hazards.elapsed = -1; }],
    ['caldera', (m) => { m.vents[0].offset = 3; }],
    ['caldera', (m) => m.vents.forEach((v) => { v.offset = 0; })],
    ['caldera', (m) => m.vents.slice(3, 6).forEach((v) => { v.offset = 1; })],
    ['marches', (m) => { m.viaducts[0].angle += 0.1; }],
    ['marches', (m) => { m.viaducts[0].length += 10; }],
    ['marches', (m) => m.viaducts.forEach((d) => { d.x += 200; })],
    ['marches', (m) => m.tidalFlats[0].x++],
    ['marches', (m) => { m.hazards.elapsed = 1; }],
    ['barge', (m) => { m.conveyors[0].speed = 0; }],
    ['barge', (m) => { m.conveyors[3].angle = NaN; }],
    ['barge', (m) => { m.cranePads[0].offset = 3; }],
    ['barge', (m) => m.cranePads.forEach((p) => { p.offset = 0; })],
    ['barge', (m) => m.cranePads.forEach((p) => { p.r = 60; })],
    ['hearthvein', (m) => Object.assign(m.crystals[0], ARENA)],
    ['hearthvein', (m) => m.rootFissures.splice(0, 1)],
    ['hearthvein', (m) => m.ice.push(...roundTrip(m.crystals))],
  ]) {
    const m = generateMap(id, 2);
    corrupt(m);
    const result = validateMapState(m);
    assert.ok(!result.ok && result.errors.length, String(corrupt));
  }
});
