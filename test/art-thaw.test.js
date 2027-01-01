// A smoke test of the Thaw's drawing code against a stand-in for the canvas, as art.test.js is for the rest. It cannot say
// whether anything looks right. It catches a painter that throws, one that draws nothing, and a rectangle no pixel grid can hold.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TEAMS, clamp } from '../public/sim.js';
import * as thaw from '../public/art-thaw.js';

const PX = 0.5, INK = '#1b1d2e', GOLD = '#ffd84d', HEX = /^#[0-9a-f]{6}$/;
const RELICS = ['pyre_brand', 'graft_sap', 'tidestone', 'barge_anchor', 'shatter_lens', 'echo_chime', 'slag_capacitor', 'hearth_compass'];
const TRIOS = ['pyre', 'bastion', 'hunter', 'tide'], THAW_HEROES = ['loom', 'vesper', 'kestrel'], CLASSIC_FIVE = ['anvil', 'dart', 'patch', 'cog', 'forge'];
const ENEMY_KINDS = ['warden_husk', 'obelisk_bearer', 'tetherer', 'chorus', 'hollow_star'], STRUCT_KINDS = ['arc_beacon', 'lamp', 'press'];
const ZONES = ['breakwater', 'maelstrom', 'rootling', 'canopy', 'salvo', 'obelisk', 'shroud_meteor', 'living_grove', 'blossom'];
const FX = ['breakwater', 'maelstrom', 'rootling', 'canopy', 'harpoon', 'salvo', 'arc_chain', 'repair_spark', 'foghorn', 'tether', 'obelisk', 'stance_shift', 'ring_break', 'shroud_meteor', 'tide_surge', 'crystal_pulse', 'grove_bloom'];

/** A 2D context that accepts anything and counts what it was asked to fill, as in art.test.js. */
function fakeCanvas(width = 0, height = 0) {
  const made = { fills: 0 };
  const ctx = new Proxy({ globalAlpha: 1 }, {
    get: (t, k) => (k in t ? t[k] : (...a) => {
      if (k === 'fillRect' || k === 'fill') made.fills++;
      if (k === 'drawImage') { assert.ok(a[0]?.getContext, 'drawImage was given a canvas'); made.fills++; }
      return k === 'getImageData' ? { data: new Uint8ClampedArray(a[2] * a[3] * 4) } : ctx;
    }),
    set: (t, k, v) => ((t[k] = v), true),
  });
  return { ctx, made, canvas: { width, height, getContext: () => ctx } };
}

// The kit art.js hands over. art.js keeps its helpers to itself, so these stand in for them, and the pen is stricter than the real
// one: it rounds x and y but not w and h, so a size that is not a whole number would blur, and a wrong colour would paint black.
const rgb = (c) => { assert.match(c, HEX, `"${c}" is a colour`); return [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)); };
const mix = (a, b, t) => { const B = rgb(b); return '#' + rgb(a).map((v, i) => Math.round(clamp(v + (B[i] - v) * t, 0, 255)).toString(16).padStart(2, '0')).join(''); };
const lit = (c, t) => mix(c, t < 0 ? '#000000' : '#ffffff', Math.abs(t));
const frac = (v) => v - Math.floor(v);
function pen(ctx, seen = () => {}) {
  const R = (x, y, w, h, col) => {
    assert.ok(Number.isFinite(x) && Number.isFinite(y), `a place on the canvas: ${x}, ${y}`);
    assert.ok(Number.isInteger(w) && Number.isInteger(h) && w > 0 && h > 0, `whole art pixels: ${w} x ${h}`);
    assert.match(col, HEX, `"${col}" is a colour`);
    seen(Math.round(x), Math.round(y), w, h);
    ctx.fillRect(Math.round(x), Math.round(y), w, h);
  };
  const E = (cx, cy, rx, ry, col) => { // as art.js has it: a flat shape draws nothing
    assert.ok([cx, cy, rx, ry].every(Number.isFinite), `an ellipse: ${rx} x ${ry} at ${cx}, ${cy}`);
    for (let y = Math.ceil(cy - ry); y <= cy + ry; y++) { const half = rx * Math.sqrt(Math.max(0, 1 - ((y - cy) / ry) ** 2)), x0 = Math.round(cx - half), x1 = Math.round(cx + half); if (x1 > x0) R(x0, y, x1 - x0, 1, col); }
  };
  return { R, E, ball: (cx, cy, rx, ry, col) => { E(cx + 0.6, cy + 0.6, rx, ry, lit(col, -0.3)); E(cx - 0.4, cy - 0.4, rx - 0.8, ry - 0.8, col); E(cx - rx * 0.35, cy - ry * 0.4, rx * 0.3, ry * 0.25, lit(col, 0.35)); } };
}

const cache = new Map();
function sprite(key, w, h, draw) {
  if (cache.has(key)) return cache.get(key);
  assert.ok(Number.isInteger(w) && Number.isInteger(h), `${key} is a whole number of pixels`);
  const { ctx, made, canvas } = fakeCanvas(w, h);
  draw(pen(ctx));
  assert.ok(made.fills > 0, `the sprite ${key} is empty`);
  cache.set(key, canvas);
  return canvas;
}
thaw.bindThawArt({
  INK, STEEL: '#8d99b3', SKIN: '#f2c79c', GOLD, ALARM: '#ff5d5d', GOOD: '#6fdc8c', ICE: '#7ee8ff', HOT: '#ff9a3d', VIOLET: '#c47dff', WHITE: '#ffffff', EMERALD: '#5dffa0', MAGENTA: '#ff5dc8',
  PX, lit, mix, sprite, pen, hash: (x, y) => frac(Math.sin(x * 12.9898 + y * 78.233) * 43758.5453), scatterX: (k) => frac(k * 0.754877666), scatterY: (k) => frac(k * 0.569840291),
  newCanvas: (w, h) => fakeCanvas(w, h).canvas, wrap: (a, half) => { const m = 2 * half; return ((((a + half) % m) + m) % m) - half; },
});

/** createThawArt on a counting canvas; drew asserts that a call painted something, and returns what the call returned. */
function painters({ marked = false } = {}) {
  const { ctx, made } = fakeCanvas(), S = pen(ctx);
  const art = thaw.createThawArt({
    g: ctx, S,
    ring: (x, y, r, col) => { assert.ok([x, y, r].every(Number.isFinite), 'a ring has a place and a size'); S.R(x + r, y, 1, 1, col); },
    meter: (x, y, w, u, col) => { assert.ok(Number.isFinite(u), 'a meter has a level'); S.R(x, y, w, 2, col); },
    shadow: (x, y) => S.R(x, y, 1, 1, INK), glow: (x, y, r, col) => { S.R(x, y, 1, 1, col); ctx.globalAlpha = 1; },
    pip: (team, x, y) => { if (marked) S.R(x, y, 2, 2, TEAMS[team].color); }, star: (x, y) => S.R(x, y, 1, 1, '#ffffff'),
    heroSprite: (kind, team, f = 0) => sprite(`hero${kind}${team}${f}`, 26, 31, (s) => s.R(0, 0, 1, 1, INK)),
  });
  const fills = (paint) => { const before = made.fills; paint(); return made.fills - before; };
  const drew = (what, paint) => { let out; assert.ok(fills(() => (out = paint())) > 0, `${what} drew nothing`); assert.equal(ctx.globalAlpha, 1, `${what} left the canvas see-through`); return out; };
  return { art, drew, fills };
}
/** What a painter puts on a bare sprite: how many rectangles, and the box they fill. */
function onSprite(paint) {
  const { ctx } = fakeCanvas(); let n = 0, x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const result = paint(pen(ctx, (x, y, w, h) => { n++; x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x + w - 1); y1 = Math.max(y1, y + h - 1); }));
  return { n, x0, y0, x1, y1, result };
}
const TIMES = [0, 137, 1000, 98765.4];

test('the module exports what art.js wires in, and nothing else', () => {
  assert.deepEqual(Object.keys(thaw).sort(), ['THAW_CONDUIT_COL', 'THAW_ENEMY_ART', 'THAW_HERO_ART', 'THAW_HERO_WIDE', 'THAW_RELIC_ICONS', 'bindThawArt', 'createThawArt', 'thawAspectTrim', 'trioCrestIcon']);
});

test('each Thaw hero has a body and a width, and stays on the 26 x 31 sprite', () => {
  assert.deepEqual(Object.keys(thaw.THAW_HERO_ART), THAW_HEROES);
  assert.deepEqual(Object.keys(thaw.THAW_HERO_WIDE), THAW_HEROES);
  for (const kind of THAW_HEROES) for (const { color } of TEAMS) {
    const box = onSprite((s) => thaw.THAW_HERO_ART[kind](s, 13, color));
    assert.ok(box.n > 20, `${kind} drew ${box.n}`);
    assert.ok(box.x0 >= 0 && box.y0 >= 0 && box.x1 < 26 && box.y1 < 31, `${kind} spills off its sprite: ${JSON.stringify(box)}`);
  }
});

test('an aspect trim draws for the eight Thaw pairs only, and says when it does not know one', () => {
  for (const kind of [...THAW_HEROES, ...CLASSIC_FIVE, 'nobody']) for (const aspect of [0, 1, 2]) for (const team of [0, 1, 2]) {
    const known = aspect === (THAW_HEROES.includes(kind) ? 1 : CLASSIC_FIVE.includes(kind) ? 2 : -1);
    const box = onSprite((s) => thaw.thawAspectTrim(s, kind, team, thaw.THAW_HERO_WIDE[kind] ?? 6.5, 13, aspect));
    assert.equal(box.result, known, `${kind} aspect ${aspect}`);
    assert.equal(box.n > 5, known, `${kind} aspect ${aspect} drew ${box.n}`);
    if (known) assert.ok(box.x0 >= 0 && box.y0 >= 0 && box.x1 < 26 && box.y1 < 31, `${kind} aspect ${aspect} spills off its sprite: ${JSON.stringify(box)}`);
  }
});

test('every AI enemy draws in both steps, stunned or not, inside its sprite, with its eyes on it', () => {
  assert.deepEqual(Object.keys(thaw.THAW_ENEMY_ART), ENEMY_KINDS);
  for (const [kind, art] of Object.entries(thaw.THAW_ENEMY_ART)) {
    assert.equal(!!art.boss, kind === 'chorus' || kind === 'hollow_star', kind);
    assert.ok(art.eye[0] >= 0 && art.eye[0] < art.w / 2 && art.eye[1] >= 0 && art.eye[1] < art.h, `${kind} has its left eye on its left half`);
    for (const f of [0, 1]) for (const stunned of [false, true]) {
      const box = onSprite((s) => art.draw(s, f, stunned));
      assert.ok(box.n > 20, `${kind} drew ${box.n}`);
      assert.ok(box.x0 >= 0 && box.y0 >= 0 && box.x1 < art.w && box.y1 < art.h, `${kind} ${f} spills off its sprite: ${JSON.stringify(box)}`);
    }
  }
});

test('each Relic has an icon of its own with a pixel free all round for the outline', () => {
  assert.deepEqual(Object.keys(thaw.THAW_RELIC_ICONS), RELICS);
  const canvases = RELICS.map((id) => {
    const box = onSprite(thaw.THAW_RELIC_ICONS[id]);
    assert.ok(box.n > 5 && box.x0 >= 1 && box.y0 >= 1 && box.x1 <= 14 && box.y1 <= 14, `${id}: ${JSON.stringify(box)}`);
    return sprite('icon' + id, 16, 16, thaw.THAW_RELIC_ICONS[id]);
  });
  assert.equal(new Set(canvases).size, RELICS.length);
});

test('each Trio Resonance has a crest, cached as a 16 x 16 icon and drawn on the canvas', () => {
  const { art, drew } = painters(), icons = TRIOS.map(thaw.trioCrestIcon);
  assert.equal(new Set(icons).size, TRIOS.length);
  TRIOS.forEach((id, k) => {
    assert.equal(thaw.trioCrestIcon(id), icons[k], `${id} is painted once`);
    assert.deepEqual([icons[k].width, icons[k].height], [16, 16]);
    for (const t of TIMES) drew(`the ${id} crest`, () => art.trioCrest(40, 40, id, t));
  });
  for (const odd of ['unknown', 'toString', undefined]) assert.ok(!icons.includes(thaw.trioCrestIcon(odd)), `${odd} gets the bare shield`);
});

test('the three structures draw new, building, damaged and at each tier, and carry their team\'s shape in high contrast', () => {
  const plain = painters(), marked = painters({ marked: true });
  const states = { base: {}, building: { wait: 1 }, damaged: { hp: 60 }, 'nearly gone': { hp: 10 }, 'tier 2': { tier: 2 }, 'tier 3': { tier: 3 }, 'a damaged tier 3': { tier: 3, hp: 30 } };
  for (const type of STRUCT_KINDS) for (const [state, change] of Object.entries(states)) for (const team of [0, 1, 2]) {
    const st = { type, team, hp: 100, max: 100, wait: 0, tier: 1, ...change };
    for (const t of TIMES) {
      plain.drew(`${state} ${type}`, () => plain.art[type](st, 40, 40, t));
      assert.ok(marked.fills(() => marked.art[type](st, 40, 40, t)) > plain.fills(() => plain.art[type](st, 40, 40, t)), `${state} ${type} carries its team's shape`);
    }
    plain.drew(`${state} ${type} with no clock`, () => plain.art[type](st, 40, 40));
  }
  for (const type of STRUCT_KINDS) for (const team of [0, 1, 2]) {
    const bodies = [`${type}${team}|1|true`, `${type}${team}|2|true`, `${type}${team}|3|true`, `${type}${team}|1|false`];
    for (const key of bodies) assert.ok(cache.has(key), `${key} has a body of its own`);
  }
});

test('blueprint tiles draw for the three structures at every size, and no others', () => {
  const { art, drew, fills } = painters();
  for (const c of [4, 5, 7, 9, 12, 16, 24]) {
    for (const type of STRUCT_KINDS) drew(`a ${c} pixel ${type}`, () => art.thawBlueprintTile(type, 3, 3, c - 1, c, Math.max(1, Math.floor(c / 4)), Math.floor(c / 2), GOLD));
    assert.equal(fills(() => art.thawBlueprintTile('wall', 3, 3, c - 1, c, 1, 2, GOLD)), 0);
  }
});

test('each status shows on a hero and on a boss, and nothing shows without one', () => {
  const { art, drew, fills } = painters();
  for (const u of [{ soaked: 1 }, { marked: 1 }, { pollen: 1 }, { pollen: 2 }, { pollen: 3 }, { tethered: 1 }, { soaked: 1, marked: 1, pollen: 3, tethered: 1 }]) for (const t of TIMES) for (const [top, size] of [[12, 1], [40, 2]]) drew(JSON.stringify(u), () => art.thawStatus(u, 50, 50, t, top, size));
  for (const u of [{}, { soaked: 0, marked: 0, pollen: 0, tethered: 0 }, { soaked: undefined, marked: undefined, pollen: undefined, tethered: undefined }]) assert.equal(fills(() => art.thawStatus(u, 50, 50, 500)), 0);
});

test('what each AI enemy carries is drawn over it', () => {
  const { art, drew, fills } = painters();
  const over = (e, t) => { const { h, boss } = thaw.THAW_ENEMY_ART[e.type], scale = boss ? 2 : 1, H = h * scale; art.thawEnemyOver({ id: 1, x: 100, y: 100, hp: 5, max: 9, ...e }, 50, 50, t, 50 - H / 2, H, H / 2, scale); };
  const shown = {
    'a husk\'s shield': { type: 'warden_husk', aim: 0.8 }, 'a tether': { type: 'tetherer', tetherTarget: { x: 180, y: 140 } }, 'a soaked bearer': { type: 'obelisk_bearer', soaked: 1 },
    'the Anvil stance': { type: 'chorus', stance: 'anvil' }, 'the Dart stance': { type: 'chorus', stance: 'dart' }, 'the Patch stance': { type: 'chorus', stance: 'patch' },
    'three rings': { type: 'hollow_star', rings: [1, 1, 1], spin: 0.4 }, 'one ring, by the clock': { type: 'hollow_star', rings: [0, 5, 0] },
    'a beam winding up': { type: 'hollow_star', rings: [0, 0, 0], beam: { aim: 0.3, age: -0.6, start: 0 } }, 'a beam': { type: 'hollow_star', rings: [0, 0, 0], beam: { aim: 0.3, age: 0.5, start: 0 } },
  };
  for (const [what, e] of Object.entries(shown)) for (const t of TIMES) drew(what, () => over(e, t));
  // A slot number for a target, as a snapshot may hold before the client has looked it up, is no place to draw to.
  for (const e of [{ type: 'tetherer' }, { type: 'tetherer', tetherTarget: 3 }]) assert.equal(fills(() => over(e, 500)), 0);
});

test('every zone draws from its bare fields and from full ones; an unknown kind is left to the caller', () => {
  const { art, drew, fills } = painters();
  for (const kind of ZONES) for (const t of TIMES) {
    assert.equal(drew(`a bare ${kind}`, () => art.thawZone({ kind }, 200, 200, t)), true);
    for (const ttl of [2, 0.4, 0]) for (const team of [0, 1, 2]) assert.equal(drew(`a ${kind} with ${ttl} s left`, () => art.thawZone({ kind, id: 7, team, r: 133.3, aim: 2, ttl, windup: 1, hp: 20, max: 70 }, 200.4, 199.7, t)), true);
  }
  assert.equal(fills(() => assert.ok(!art.thawZone({ kind: 'wormhole' }, 200, 200, 0))), 0);
});

test('both shrines draw, by kind or by type; an unknown one is left to the caller', () => {
  const { art, drew, fills } = painters();
  for (const kind of ['root_shrine', 'barge_beacon']) for (const t of TIMES) { assert.equal(drew(kind, () => art.thawShrine({ kind }, 60, 60, t)), true); assert.equal(drew(kind, () => art.thawShrine({ type: kind }, 60, 60, t)), true); }
  assert.equal(fills(() => assert.ok(!art.thawShrine({ kind: 'shrine_of_nothing' }, 60, 60, 0))), 0);
});

test('all 17 bursts draw from start to end, aimed or not; an unknown kind is left to the caller', () => {
  const { art, drew, fills } = painters();
  assert.equal(FX.length, 17);
  for (const kind of FX) for (const p of [0, 0.02, 0.3, 0.6, 0.98]) for (const aim of [undefined, 2.2]) for (const r of [8, 47.5]) {
    const paint = () => art.thawFx({ kind, id: 5, team: 1, aim }, 100, 100, r * (0.3 + 0.7 * p), r, p, GOLD);
    assert.equal(drew(`${kind} at ${p}`, paint), true);
  }
  assert.equal(fills(() => assert.ok(!art.thawFx({ kind: 'boom' }, 100, 100, 5, 10, 0.5, GOLD))), 0);
});

test('each new synergy has a dim and a bright conduit colour', () => {
  const { art } = painters();
  assert.deepEqual(Object.keys(thaw.THAW_CONDUIT_COL), ['storm_grid', 'forward_bastion', 'foundry_loop', 'catapult_battery']);
  for (const [kind, pair] of Object.entries(thaw.THAW_CONDUIT_COL)) { assert.equal(pair.length, 2); for (const col of pair) assert.match(col, HEX); assert.ok(art.thawConduitColor(kind), kind); }
  for (const odd of ['unknown', 'toString', undefined]) assert.ok(!art.thawConduitColor(odd), `${odd} is not the Thaw's`);
});

test('a Breakwater Surge is painted as wide and as far as it hits, whichever Aspect sent it', () => {
  const spots = [], ctx = fakeCanvas().ctx;
  const art = thaw.createThawArt({ g: ctx, S: pen(ctx, (x, y, w, h) => spots.push([x + w / 2, y + h / 2])) });
  for (const cone of [1.6, 1.2]) for (const aim of [0, 2.2]) for (const paint of [
    () => art.thawFx({ kind: 'breakwater', id: 5, team: 1, aim, cone }, 300, 300, 130, 130, 0.98, GOLD),
    () => art.thawZone({ kind: 'breakwater', id: 5, team: 1, aim, cone, r: 130 / PX, ttl: 0.2 }, 300, 300, 400),
  ]) {
    spots.length = 0;
    paint();
    const off = spots.map(([x, y]) => Math.abs(Math.atan2(Math.sin(Math.atan2(y - 300, x - 300) - aim), Math.cos(Math.atan2(y - 300, x - 300) - aim))));
    assert.ok(spots.length && Math.max(...off) <= cone / 2 + 0.06 && Math.max(...off) >= cone / 2 - 0.06, `${cone} wide: painted to ${Math.max(...off)}`);
    assert.ok(spots.every(([x, y]) => Math.hypot(x - 300, y - 300) <= 134), 'and no further than it reaches');
  }
});
