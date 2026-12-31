// The Thaw biomes' painters, run in Node against a stand-in for the canvas, as art.test.js does. It cannot say whether
// anything looks right; it catches a painter that throws, one that draws nothing, and one that draws the same thing forever.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { ARENA } from '../public/sim.js';
import { bindThawBiomes, clearThawBiomes, paintThawTerrain, createThawBiomeArt, THAW_BIOME_SPECKS, THAW_MAP_IDS } from '../public/art-thaw-biomes.js';

/** A 2D context that accepts anything, counts its fills and keeps where each rectangle went. */
function fakeCanvas() {
  const made = { fills: 0, rects: [] };
  const ctx = new Proxy({}, {
    get: (t, k) => (k in t ? t[k] : (...a) => {
      if (k === 'fillRect' || k === 'fill') made.fills++;
      if (k === 'fillRect') made.rects.push([...a, t.fillStyle, t.globalAlpha]);
      return k === 'getImageData' ? { data: new Uint8ClampedArray(a[2] * a[3] * 4).fill(150) } : ctx;
    }),
    set: (t, k, v) => ((t[k] = v), true),
  });
  return { ctx, made };
}

// art.js keeps its primitives to itself, so these are stand-ins of the same shape.
const wrap = (v, m) => ((v % m) + m) % m;
const pen = (c) => ({
  R(x, y, w, h, col) {
    for (const v of [x, y, w, h]) assert.ok(Number.isFinite(v), `a rectangle at ${[x, y, w, h]}`);
    assert.match(String(col), /^#[0-9a-f]{6}$/, 'a colour');
    c.fillStyle = col; c.fillRect(Math.round(x), Math.round(y), w, h);
  },
  E(cx, cy, rx, ry, col) { this.R(cx - rx, cy - ry, Math.round(rx * 2), Math.round(ry * 2), col); },
  ball(cx, cy, rx, ry, col) { this.E(cx, cy, rx, ry, col); },
});
const KIT = {
  INK: '#1b1e30', STEEL: '#8794ab', SKIN: '#eec39a', GOLD: '#ffd84d', ALARM: '#ff5d5d', GOOD: '#5fe07f', ICE: '#7ee8ff', HOT: '#ff9a4d', VIOLET: '#c47dff', WHITE: '#ffffff', EMERALD: '#7dffa8', MAGENTA: '#ff7ad9',
  PX: 0.5, lit: (c) => c, mix: (a) => a, sprite: () => ({}), newCanvas: () => ({}), pen, wrap,
  hash: (x, y) => { let h = (x * 374761393 + y * 668265263) | 0; h = (h ^ (h >> 13)) * 1274126177 | 0; return ((h ^ (h >> 16)) >>> 0) / 4294967296; },
  scatterX: (k) => (0.5 + k * 0.7548776662466927) % 1, scatterY: (k) => (0.5 + k * 0.5698402909980532) % 1,
};
before(() => bindThawBiomes(KIT));

const at = (dx, dy, more) => ({ x: ARENA.x + dx, y: ARENA.y + dy, ...more });
const props = (...kinds) => [...kinds, 'something new'].flatMap((kind, k) => [0, 1, 2, 3].map((variant) => at(-500 + k * 90, 600 + variant * 40, { kind, variant, r: 16 })));
const safeZones = [at(0, 0, { kind: 'core', r: 180 }), { kind: 'ember', x: 1800, y: 720, r: 240 }, { kind: 'ember', x: 2760, y: 2360, r: 240 }];
const MAPS = {
  marches: { id: 'marches', seed: 1, safeZones, props: props('barnacleRock', 'driftwood', 'tidalPool'), tidalFlats: [at(0, -500, { r: 150 }), at(500, 200, { r: 120 })],
    viaducts: [at(0, -500, { width: 120, length: 400, r: 209 }), at(500, 200, { width: 120, length: 400, r: 209, angle: 0.52 }), at(-500, 200, { width: 120, length: 400, r: 209, angle: Math.PI })] }, // the first with no angle: along its lane
  barge: { id: 'barge', seed: 1, safeZones, props: props('rivetPlate', 'cargoCrate', 'mooringBollard'), cranePads: [at(400, -300, { r: 80, offset: 0 })],
    conveyors: [0, Math.PI / 2, 2.6, -0.7].map((angle, k) => at(-400 + k * 260, 200, { width: 96, length: 280, r: 148, speed: k % 2 ? -70 : 70, angle })) },
  hearthvein: { id: 'hearthvein', seed: 1, safeZones, props: props('glassSpire', 'pearRoot', 'veinShard'), crystals: [at(-300, -400, { r: 50 }), at(300, 400, { r: 64 })], rootFissures: [at(500, -300, { r: 105 })] },
};
const paint = (map) => { const { ctx, made } = fakeCanvas(); return { known: paintThawTerrain(ctx, pen(ctx), map), ...made }; };

/** The overlays on a fresh canvas: what one call painted, as text to compare, and what it returned. */
function drawn(name, ...args) {
  const { ctx, made } = fakeCanvas(), S = pen(ctx);
  const ring = (x, y, r, col, { gap = 1, a0 = 0 } = {}) => { for (let k = 0; k < TAU * r; k += gap) S.R(x + Math.cos(a0 + k / r) * r, y + Math.sin(a0 + k / r) * r, 1, 1, col); };
  const glow = (x, y, r, col, a) => { ctx.globalAlpha = a; S.E(x, y, r, r, col); ctx.globalAlpha = 1; };
  const back = createThawBiomeArt({ g: ctx, S, ring, shadow() {}, glow })[name](...args);
  if (made.fills) assert.equal(ctx.globalAlpha, 1, `${name} puts the alpha back`);
  for (const r of made.rects) assert.ok(r[5] === undefined || (r[5] >= 0 && r[5] <= 1), `${name}: alpha ${r[5]}`);
  return { back, fills: made.fills, rects: made.rects, text: JSON.stringify(made.rects) };
}
const TAU = Math.PI * 2;

test('each Thaw map has its ground, features and props painted, and any other map is left alone', () => {
  assert.deepEqual(THAW_MAP_IDS, ['marches', 'barge', 'hearthvein']);
  assert.deepEqual(Object.keys(THAW_BIOME_SPECKS), THAW_MAP_IDS);
  for (const id of THAW_MAP_IDS) {
    const full = paint(MAPS[id]), bare = paint({ id }), empty = paint(Object.fromEntries(Object.entries(MAPS[id]).map(([k, v]) => [k, Array.isArray(v) ? [] : v])));
    assert.equal(full.known, true, id);
    assert.equal(bare.known, true, `${id} with no feature lists at all`);
    assert.equal(empty.known, true, `${id} with empty ones`);
    for (const key of Object.keys(MAPS[id]).filter((k) => Array.isArray(MAPS[id][k]) && k !== 'safeZones')) {
      assert.ok(full.fills > paint({ ...MAPS[id], [key]: [] }).fills, `${id}: its ${key} add to the picture`);
    }
  }
  const other = paint({ id: 'glacier', ice: [], props: [] });
  assert.equal(other.known, false);
  assert.equal(other.fills, 0);
});

test('a feature is painted at its world position times PX', () => {
  const p = at(500, -300, { r: 80, offset: 0 }), without = new Set(paint({ id: 'barge' }).rects.map(String));
  const own = paint({ id: 'barge', cranePads: [p] }).rects.filter((r) => !without.has(String(r)));
  assert.ok(own.length > 100);
  for (const [x, y] of own) assert.ok(Math.hypot(x - p.x * KIT.PX, y - p.y * KIT.PX) < (p.r * KIT.PX + 4) * 1.5, `${x},${y} is on the pad`);
});

test('the tide stays out at 0, moves and foams at a half and at full, and leaves the viaducts dry', () => {
  const map = MAPS.marches;
  for (const level of [0, -1, undefined, NaN]) assert.equal(drawn('tideOverlay', map, level, 500).fills, 0, `level ${level}`);
  for (const level of [0.5, 1]) {
    const a = drawn('tideOverlay', map, level, 500), b = drawn('tideOverlay', map, level, 900);
    assert.ok(a.fills > 200, `level ${level} drew ${a.fills}`);
    assert.ok(a.rects.some((r) => r[4] === KIT.WHITE), 'whitecaps');
    assert.notEqual(a.text, b.text, `level ${level} moves`);
  }
  const width = (level) => drawn('tideOverlay', { id: 'marches', tidalFlats: [map.tidalFlats[0]] }, level, 0).rects.reduce((sum, r) => sum + r[2], 0);
  assert.ok(width(1) > width(0.5) * 1.5, 'the water spreads as it rises');
  // The first viaduct runs straight up the view across the first flat: nothing lands on its deck, a pixel in from the walls.
  const f = map.viaducts[0], left = (f.x - f.width / 2) * KIT.PX + 1, right = (f.x + f.width / 2) * KIT.PX - 1, top = (f.y - f.length / 2) * KIT.PX, foot = (f.y + f.length / 2) * KIT.PX;
  const over = drawn('tideOverlay', map, 1, 500).rects.filter(([x, y, w]) => y > top && y < foot && x < right && x + w > left && x > left - 100 && x < right + 100);
  assert.deepEqual(over.filter(([x, , w]) => Math.min(x + w, right) - Math.max(x, left) > 4), [], 'the deck stays dry');
  for (const other of [MAPS.barge, { id: 'glacier' }, undefined, { id: 'marches' }]) assert.equal(drawn('tideOverlay', other, 1, 500).fills, 0);
});

test('the belts run the way their speed says, and the crystals and roots move; an empty map or another one draws nothing', () => {
  for (const [name, map, other] of [['conveyorOverlay', MAPS.barge, MAPS.hearthvein], ['crystalOverlay', MAPS.hearthvein, MAPS.barge]]) {
    const a = drawn(name, map, 100), b = drawn(name, map, 190);
    assert.ok(a.fills > 50 && b.fills > 50, `${name} drew ${a.fills}, ${b.fills}`);
    assert.notEqual(a.text, b.text, `${name} moves`);
    assert.ok(drawn(name, map).fills > 50, `${name} with no time given`);
    for (const none of [other, { id: map.id }, { id: map.id, conveyors: [], crystals: [], rootFissures: [] }, undefined]) assert.equal(drawn(name, none, 100).fills, 0);
  }
  // A chevron's bright tip on a level belt goes right at a positive speed and left at a negative one.
  const tip = (speed, t) => { const p = at(0, 0, { width: 96, length: 280, r: 148, angle: 0, speed }); const xs = drawn('conveyorOverlay', { id: 'barge', conveyors: [p] }, t).rects.filter((r) => r[4] === '#fff4b8' && r[1] === Math.round(p.y * KIT.PX - 0.5)).map((r) => r[0]); return xs[1]; };
  assert.ok(tip(70, 200) > tip(70, 100)); assert.ok(tip(-70, 200) < tip(-70, 100));
});

test('an overlay skips what the camera has out of view', () => {
  const { ctx, made } = fakeCanvas(), S = pen(ctx);
  ctx.canvas = { width: 480, height: 300 };
  const art = createThawBiomeArt({ g: ctx, S, ring() {}, shadow() {}, glow() {} }), belt = MAPS.barge.conveyors[0];
  ctx.getTransform = () => ({ a: 1, d: 1, e: 5000, f: 5000 });
  art.conveyorOverlay(MAPS.barge, 0); art.crystalOverlay(MAPS.hearthvein, 0); art.tideOverlay(MAPS.marches, 1, 0);
  assert.equal(made.fills, 0);
  ctx.getTransform = () => ({ a: 1, d: 1, e: 240 - belt.x * KIT.PX, f: 150 - belt.y * KIT.PX });
  art.conveyorOverlay(MAPS.barge, 0);
  assert.ok(made.fills > 0);
});

test('the two Eclipses have weather and the three biomes have air, all moving; anything else is not theirs', () => {
  for (const [name, known, unknown] of [['weatherThaw', ['shroud_fall', 'tide_surge'], ['blood_moon', '', undefined]], ['ambientThaw', THAW_MAP_IDS, ['glacier', '', undefined]]]) {
    for (const id of known) {
      const a = drawn(name, id, 480, 300, 1000), b = drawn(name, id, 480, 300, 1400);
      assert.equal(a.back, true, id);
      assert.ok(a.fills > 20, `${id} drew ${a.fills}`);
      assert.notEqual(a.text, b.text, `${id} moves`);
      for (const t of [0, 7e4, 1.8e12]) assert.equal(drawn(name, id, 704, 440, t).back, true, `${id} at ${t} ms`);
    }
    for (const id of unknown) { const none = drawn(name, id, 480, 300, 1000); assert.equal(none.back, false); assert.equal(none.fills, 0); }
  }
});

test('emptying the caches changes nothing that is drawn', () => {
  const was = drawn('crystalOverlay', MAPS.hearthvein, 800).text;
  assert.doesNotThrow(clearThawBiomes); clearThawBiomes();
  assert.equal(drawn('crystalOverlay', MAPS.hearthvein, 800).text, was);
});
