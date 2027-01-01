// The campaign's art, cutscene player and sound, run in Node: the painters against a stand-in canvas that has only
// fillStyle, globalAlpha and fillRect (so anything else they call is an error), the player against a stand-in DOM, and
// the sounds against a stand-in AudioContext. It cannot say whether anything looks or sounds right.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { SPEAKERS, ISLAND_REGIONS } from '../public/campaign-lore.js';
import { CAMPAIGN_ACTS, CAMPAIGN_MISSIONS, TRAVELER_TALES, getMission } from '../public/campaign.js';
import * as art from '../public/campaign-art.js';
import * as scene from '../public/campaign-cutscene.js';
import * as snd from '../public/campaign-sound.js';
import { createSound } from '../public/sound.js';

// ---- stand-ins --------------------------------------------------------------------------------------------------

/** A context with nothing but what campaign-art.js says it uses. Every rectangle it is asked for is kept. */
function canvas() {
  const rects = [];
  const ctx = {
    fillStyle: '#000000', globalAlpha: 1,
    fillRect(x, y, w, h) {
      for (const v of [x, y, w, h]) assert.ok(Number.isFinite(v), `a rectangle of real numbers, not ${[x, y, w, h]}`);
      assert.ok(w > 0 && h > 0, `a rectangle with a size, not ${w} by ${h}`);
      assert.match(this.fillStyle, /^#[0-9a-f]{6}$/, 'a colour');
      assert.ok(this.globalAlpha >= 0 && this.globalAlpha <= 1);
      rects.push({ x, y, w, h, col: this.fillStyle, a: this.globalAlpha });
    },
  };
  return { ctx, rects, count(paint) { const before = rects.length; paint(); return rects.length - before; } };
}

/** As test/art.test.js has it: a context that takes anything, for createArt's own sprites. */
function looseCanvas() {
  const made = { fills: 0 };
  const ctx = new Proxy({}, {
    get: (t, k) => (k in t ? t[k] : (...a) => {
      if (k === 'fillRect' || k === 'fill') made.fills++;
      return k === 'getImageData' ? { data: new Uint8ClampedArray(a[2] * a[3] * 4) } : ctx;
    }),
    set: (t, k, v) => ((t[k] = v), true),
  });
  return { ctx, made, canvas: { width: 0, height: 0, getContext: () => ctx } };
}

let writes = 0; // every change the player makes to the stand-in DOM
class Node {
  #hidden = false; #text = '';
  constructor(tag) {
    this.tagName = tag.toUpperCase(); this.children = []; this.parent = null; this.attrs = {}; this.listeners = {}; this.className = ''; this.painted = 0;
    const style = {};
    style.setProperty = (k, v) => { writes++; style[k] = String(v); };
    this.style = style;
  }
  get hidden() { return this.#hidden; }
  set hidden(v) { writes++; this.#hidden = !!v; }
  get textContent() { return this.#text + this.children.map((c) => c.textContent).join(''); }
  set textContent(v) { writes++; this.#text = String(v); }
  append(...nodes) { for (const n of nodes) { writes++; n.remove(); n.parent = this; this.children.push(n); } }
  prepend(n) { writes++; n.remove(); n.parent = this; this.children.unshift(n); }
  remove() { if (this.parent) this.parent.children.splice(this.parent.children.indexOf(this), 1); this.parent = null; }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  addEventListener(type, fn) { (this.listeners[type] ??= []).push(fn); }
  removeEventListener(type, fn) { this.listeners[type] = (this.listeners[type] ?? []).filter((f) => f !== fn); }
  click() { for (const fn of this.listeners.click ?? []) fn({ type: 'click', target: this }); }
  getContext() { const c = canvas(); const fill = c.ctx.fillRect; c.ctx.fillRect = (...a) => { this.painted++; fill.apply(c.ctx, a); }; return c.ctx; }
}
const all = (root) => root.children.flatMap((c) => [c, ...all(c)]);
const one = (root, cls) => all(root).find((n) => n.className.split(' ').includes(cls));
function page() {
  const head = new Node('head'), body = new Node('body');
  return { head, body, createElement: (tag) => new Node(tag), getElementById: (id) => all(head).find((n) => n.id === id) ?? null };
}

function mockAudio(t) {
  const sources = [], buffers = [], timers = new Map(), contexts = [];
  const install = (key, value) => {
    const original = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { configurable: true, value });
    t.after(() => { if (original) Object.defineProperty(globalThis, key, original); else delete globalThis[key]; });
  };
  const storage = new Map();
  install('localStorage', { getItem: (k) => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, String(v)) });
  install('document', { hidden: false, addEventListener() {}, removeEventListener() {} });
  let id = 0;
  install('setInterval', (fn) => { timers.set(++id, fn); return id; });
  install('clearInterval', (key) => timers.delete(key));
  const param = () => ({
    value: 0,
    setValueAtTime(v) { assert.ok(Number.isFinite(v)); this.value = v; },
    linearRampToValueAtTime(v) { assert.ok(Number.isFinite(v)); this.value = v; },
    exponentialRampToValueAtTime(v) { assert.ok(Number.isFinite(v) && v > 0, `a ramp to ${v}`); },
  });
  const node = () => ({
    gain: param(), frequency: param(), delayTime: param(), Q: param(),
    connect(to) { this.output = to; },
    start(time) { this.time = time; sources.push(this); },
    stop(time) { assert.ok(time > this.time, 'a note stops after it starts'); },
  });
  install('AudioContext', class {
    constructor() { this.currentTime = 0; this.sampleRate = 48000; this.state = 'suspended'; this.destination = {}; contexts.push(this); }
    resume() { this.state = 'running'; }
    createBiquadFilter() { return node(); }
    createDelay() { return node(); }
    createGain() { return node(); }
    createDynamicsCompressor() { return { threshold: param(), knee: param(), ratio: param(), attack: param(), release: param(), connect() {} }; }
    createOscillator() { return node(); }
    createBufferSource() { return node(); }
    createBuffer(_channels, length) { const b = { getChannelData: () => new Float32Array(length) }; buffers.push(b); return b; }
  });
  return { sources, buffers, advance(seconds) { contexts[0].currentTime += seconds; for (const fn of timers.values()) fn(); } };
}

// ---- portraits --------------------------------------------------------------------------------------------------

const OUTLINE = '#0a0c18';
const inner = (cells) => cells.filter((_, i) => { const x = i % 32, y = Math.floor(i / 32); return x >= 2 && x < 30 && y >= 2 && y < 30 && !(x < 9 && y < 9); }); // clear of the frame and the emblem tab
const FALLBACK = art.portraitPixels('nobody at all', { tone: 'calm' });

test('every speaker of the story has a portrait of their own, outlined, shaded and unlike any other', () => {
  assert.deepEqual([...art.PORTRAIT_IDS].sort(), Object.keys(SPEAKERS).sort(), 'a portrait for every key of SPEAKERS, and no other');
  for (const [id, who] of Object.entries(SPEAKERS)) assert.ok(art.PORTRAIT_IDS.includes(who.portrait), `${id}'s portrait key ${who.portrait} can be drawn`);
  const seen = new Map();
  for (const id of art.PORTRAIT_IDS) {
    const cells = art.portraitPixels(id, { tone: 'calm' });
    assert.equal(cells.length, 32 * 32, id);
    for (const c of cells) assert.match(c, /^#[0-9a-f]{6}$/, `${id}: every cell a colour`);
    const body = inner(cells);
    assert.ok(body.filter((c) => c === OUTLINE).length >= 20, `${id} is outlined in ${OUTLINE}`);
    assert.ok(new Set(body).size >= 12, `${id} is shaded: ${new Set(body).size} colours`);
    assert.notDeepEqual(cells, FALLBACK, `${id} is not the plain bust`);
    const key = cells.join('');
    assert.ok(!seen.has(key), `${id} is not ${seen.get(key)} again`);
    seen.set(key, id);
    assert.equal(art.portraitPixels(id, { tone: 'calm' }), cells, `${id} is painted once and kept`);
  }
});

test('the heroes under another fire are their own pictures, not the Compact\'s', () => {
  for (const [variant, base] of [['azure_dart', 'dart'], ['amber_dart', 'dart'], ['azure_anvil', 'anvil'], ['amber_anvil', 'anvil']]) {
    const a = art.portraitPixels(variant, { tone: 'calm' }), b = art.portraitPixels(base, { tone: 'calm' });
    assert.ok(a.filter((c, i) => c !== b[i]).length > 60, `${variant} differs from ${base} by more than a recolour of one piece`);
  }
  assert.notDeepEqual(art.portraitPixels('azure_dart', { tone: 'calm' }), art.portraitPixels('amber_dart', { tone: 'calm' }));
  assert.notDeepEqual(art.portraitPixels('boatman', { tone: 'calm' }), art.portraitPixels('traveler', { tone: 'calm' }), 'the boatman is not the Oar-Hand');
});

test('the six tones are six lightings, and a face blinks and talks', () => {
  assert.deepEqual(art.PORTRAIT_TONE_IDS, ['calm', 'urgent', 'stern', 'warm', 'eerie', 'fierce']);
  for (const id of ['wren', 'anvil', 'sovereign', 'narrator']) {
    const lit = art.PORTRAIT_TONE_IDS.map((tone) => art.portraitPixels(id, { tone }).join(''));
    assert.equal(new Set(lit).size, 6, `${id} looks different in each tone`);
  }
  const calm = art.portraitPixels('wren', { tone: 'calm' });
  assert.notDeepEqual(art.portraitPixels('wren', { tone: 'calm', blink: true }), calm, 'eyes shut');
  assert.notDeepEqual(art.portraitPixels('wren', { tone: 'calm', talking: true }), calm, 'mouth open');
});

test('Corin at peace is a sitting of his own, and only his', () => {
  const corin = art.portraitPixels('corin', { tone: 'peaceful' });
  for (const tone of art.PORTRAIT_TONE_IDS) assert.ok(art.portraitPixels('corin', { tone }).filter((c, i) => c !== corin[i]).length > 100, `not his ${tone} one`);
  assert.deepEqual(art.portraitPixels('wren', { tone: 'peaceful' }), art.portraitPixels('wren', { tone: 'warm' }), 'for anyone else the word is a warm one');
});

test('a tone word of the lore is read as one of the six, else the speaker\'s own manner, else calm', () => {
  for (const [word, tone] of [['grim', 'stern'], ['urgent', 'urgent'], ['gentle', 'warm'], ['doubled', 'eerie'], ['hot', 'fierce'], ['measured', 'calm'], ['FIERCE', 'fierce'], ['dry, tired', 'stern']]) {
    assert.equal(art.portraitTone('nobody', word), tone, word);
  }
  for (const id of Object.keys(SPEAKERS)) {
    assert.ok(art.PORTRAIT_TONE_IDS.includes(art.portraitTone(id)), `${id}'s manner (${SPEAKERS[id].tone}) is a tone`);
    assert.equal(art.portraitTone(id, 'no such word'), art.portraitTone(id), 'an unknown word falls back to the speaker');
  }
  for (const odd of [undefined, null, 7, {}, 'constructor', 'toString', '']) assert.equal(art.portraitTone('nobody', odd), 'calm');
});

test('an unknown speaker is drawn as a plain bust and nothing throws', () => {
  const { ctx, count } = canvas();
  for (const odd of ['nobody at all', '', 'constructor', 'toString', '__proto__', 'hasOwnProperty', undefined, null, 42, {}, []]) {
    assert.deepEqual(art.portraitPixels(odd, { tone: 'calm' }), FALLBACK, `${String(odd)} gets the plain bust`);
    assert.ok(count(() => art.drawPortrait(ctx, odd, 0, 0, 64, { tone: 'eerie', t: 1234 })) > 50, `${String(odd)} is drawn`);
  }
  assert.ok(inner(FALLBACK).includes(OUTLINE), 'the plain bust is outlined too');
  assert.equal(art.drawPortrait(null, 'wren'), null, 'no context, no drawing');
});

test('drawPortrait fills its square, whole pixels when there is room, and never outside it', () => {
  for (const id of art.PORTRAIT_IDS) for (const [x, y, size] of [[0, 0, 32], [10, 20, 64], [3, 5, 70], [0, 0, 96], [7, 7, 20]]) {
    const { ctx, rects } = canvas();
    const box = art.drawPortrait(ctx, id, x, y, size, { tone: SPEAKERS[id].tone, t: 5000, talking: true });
    assert.ok(rects.length > 100, `${id} at ${size}: ${rects.length} rectangles`);
    assert.ok(box.x >= x && box.y >= y && box.x + box.size <= x + size + 1 && box.y + box.size <= y + size + 1, `${id} at ${size} stays in its square`);
    for (const r of rects) assert.ok(r.x >= box.x && r.y >= box.y && r.x + r.w <= box.x + box.size && r.y + r.h <= box.y + box.size, `${id} at ${size}: a rectangle outside`);
    const area = rects.reduce((sum, r) => sum + r.w * r.h, 0);
    assert.equal(area, box.size * box.size, `${id} at ${size} covers its square once`);
    if (size >= 32) for (const r of rects) assert.ok(Number.isInteger(r.x) && Number.isInteger(r.w), 'whole pixels');
  }
});

// ---- the War Table ----------------------------------------------------------------------------------------------

const actsOf = (book) => CAMPAIGN_ACTS.filter((a) => a.id !== 'tales' && a.book === book).flatMap((a) => a.missions);
const EVERY = [...CAMPAIGN_MISSIONS.filter((m) => actsOf(1).includes(m.id)), ...TRAVELER_TALES]; // the first chart's
const THAW_ONLY = ['sunk_marches', 'provident', 'hearthvein']; // places the first chart does not know of

test('the War Table has a pin for every mission and tale, each where the hit test finds it', () => {
  for (const [w, h] of [[480, 270], [960, 540], [400, 400], [240, 360]]) {
    const L = art.warTableLayout(w, h);
    assert.deepEqual(L.pins.map((p) => p.id).sort(), EVERY.map((m) => m.id).sort(), 'a pin each');
    assert.equal(new Set(L.pins.map((p) => `${p.x},${p.y}`)).size, L.pins.length, 'no two pins in one place');
    for (const p of L.pins) {
      assert.ok(p.x > 0 && p.y > 0 && p.x < w && p.y < h, `${p.id} is on the table at ${w} by ${h}`);
      assert.deepEqual(art.hitTestWarTable(p.x, p.y, w, h), { kind: 'mission', id: p.id }, `${p.id} at ${w} by ${h}`);
      assert.deepEqual(art.hitTestWarTable(p.x + 1, p.y - 1, w, h), { kind: 'mission', id: p.id }, 'and a pixel off its middle');
    }
    for (const tale of TRAVELER_TALES) assert.equal(L.pins.find((p) => p.id === tale.id).region, 'travelers_dock', 'a tale is at the dock');
    for (const p of L.pins.filter((q) => q.region !== 'travelers_dock')) assert.ok(Math.hypot(p.x - L.centre.x, p.y - L.centre.y) < L.R, `${p.id} stands on the island`);
  }
});

test('the hit test finds the places, the dock, the open ground and the surf, and nothing on the open sea', () => {
  const w = 960, h = 540, L = art.warTableLayout(w, h);
  assert.deepEqual(Object.keys(L.regions).sort(), Object.keys(ISLAND_REGIONS).filter((id) => !THAW_ONLY.includes(id)).sort());
  for (const id of ['hearthwell', 'brazier_rise', 'breakwater_point', 'greenstep', 'slagfields', 'ringwater']) {
    assert.deepEqual(art.hitTestWarTable(L.regions[id].x, L.regions[id].y, w, h), { kind: 'region', id }, id);
  }
  const k = L.dock;
  assert.deepEqual(art.hitTestWarTable(k.x + k.w / 2, k.y + k.h - 2, w, h), { kind: 'dock', id: 'travelers_dock' });
  assert.deepEqual(art.hitTestWarTable(L.regions.travelers_dock.x, L.regions.travelers_dock.y, w, h), { kind: 'dock', id: 'travelers_dock' });
  assert.deepEqual(art.hitTestWarTable(L.centre.x + L.R * 0.5, L.centre.y - L.R * 0.75, w, h), { kind: 'region', id: 'slagfields' }, 'open ground');
  assert.deepEqual(art.hitTestWarTable(L.centre.x + L.R + 6, L.centre.y, w, h), { kind: 'region', id: 'ringwater' }, 'the surf, just off the shelf');
  for (const [x, y] of [[2, 2], [w - 3, h - 3], [5, h / 2], [-40, -40], [w * 3, h]]) assert.equal(art.hitTestWarTable(x, y, w, h), null, `open sea at ${x}, ${y}`);
  for (const bad of [NaN, Infinity, undefined, null, 'x']) assert.equal(art.hitTestWarTable(bad, 10, w, h), null);
});

test('the table is drawn by the layout the hit test reads, whatever the state', () => {
  const states = [
    undefined, {}, { era: '187D' }, { dock: { locked: true } },
    { missions: [], hover: { kind: 'dock', id: 'travelers_dock' } },
    { missions: EVERY.map((m, k) => ({ id: m.id, medal: ['none', 'bronze', 'silver', 'gold'][k % 4], locked: k % 5 === 4, active: k === 2 })), selected: EVERY[3].id, hover: { kind: 'mission', id: EVERY[1].id } },
    { missions: [{ id: 'not a mission' }, { id: 'p1_cradle' }, { id: 'p1_cradle' }, null, { id: 7 }, { id: 'made_up', place: 'point', tale: true, medal: 'platinum' }], hover: { kind: 'region', id: 'ringwater' } },
    { hover: { kind: 'region', id: 'slagfields' } }, { hover: { kind: 'region', id: 'greenstep' } }, { hover: 'nonsense', missions: 'nonsense' },
  ];
  for (const state of states) for (const [w, h] of [[480, 270], [960, 540], [120, 90]]) for (const now of [0, 777, 123456]) {
    const { ctx, rects } = canvas();
    const L = art.drawIslandWarTable(ctx, w, h, state, now);
    assert.deepEqual(L, art.warTableLayout(w, h, state), 'the layout it drew by is the hit test\'s');
    assert.ok(rects.length > 400, `${rects.length} rectangles at ${w} by ${h}`);
    assert.ok(rects.some((r) => r.x <= 0 && r.y <= 0 && r.w >= w && r.h >= h), 'the sea covers the canvas');
  }
  assert.equal(art.drawIslandWarTable(null, 480, 270), null);
  for (const [w, h] of [[0, 0], [NaN, 10], [-5, 300]]) assert.doesNotThrow(() => art.drawIslandWarTable(canvas().ctx, w, h, {}, 0), `${w} by ${h}`);
});

test('a pin shows its medal, its lock, the mission to play and the mouse over it', () => {
  const id = 'p1_cradle', paint = (pin, extra = {}) => { const c = canvas(); art.drawIslandWarTable(c.ctx, 480, 270, { missions: [{ id, ...pin }], ...extra }, 500); return c.rects; };
  const plain = paint({});
  const starCol = { bronze: '#d08a4e', silver: '#cfd8e6', gold: '#ffd84d' };
  for (const [medal, stars] of [['bronze', 1], ['silver', 2], ['gold', 3]]) {
    assert.equal(paint({ medal }).length - plain.length, 1 + stars * 2, `${medal}: a bar and ${stars} stud${stars > 1 ? 's' : ''} of two rectangles`);
    assert.ok(paint({ medal }).filter((r) => r.col === starCol[medal]).length > plain.filter((r) => r.col === starCol[medal]).length, `${medal} is its own colour`);
  }
  assert.notEqual(paint({ locked: true }).length, plain.length, 'a lock');
  assert.ok(paint({ active: true }).length > plain.length + 10, 'a beacon pulse on the mission to play');
  assert.equal(paint({}, { selected: id }).length, paint({ active: true }).length, 'the selected mission beats the same way');
  assert.ok(paint({}, { hover: { kind: 'mission', id } }).length > plain.length, 'a glow under the mouse');
  assert.notDeepEqual(paint({ active: true }), (() => { const c = canvas(); art.drawIslandWarTable(c.ctx, 480, 270, { missions: [{ id, active: true }] }, 900); return c.rects; })(), 'and it moves with the clock');
});

test('in 187 D. the table shows one fire: the holds of Azure and Jade are not built yet', () => {
  const colours = (state) => { const c = canvas(); art.drawIslandWarTable(c.ctx, 480, 270, { missions: [], ...state }, 0); return new Set(c.rects.map((r) => r.col)); };
  const now = colours({}), then = colours({ era: '187D' });
  assert.ok(now.has('#5a7aa8') && !then.has('#5a7aa8'), 'no sea-wall at Breakwater Point');
  assert.ok(now.has('#7dbb55') && !then.has('#7dbb55'), 'no terraces at the Greenstep');
  assert.ok(then.has('#ffb347'), 'Brazier Rise burns');
});

test('Book II has a chart of its own, with its ten missions where the hit test finds them and nothing of Book I', () => {
  const state = { book: 2 }, ids = [...actsOf(2), ...TRAVELER_TALES.map((m) => m.id)].sort();
  for (const [w, h] of [[480, 270], [960, 540], [400, 400], [240, 360]]) {
    const L = art.warTableLayout(w, h, state);
    assert.deepEqual(L.pins.map((p) => p.id).sort(), ids, 'a pin each');
    for (const p of L.pins) {
      assert.ok(p.x - L.pinR > 0 && p.y - L.pinR > 0 && p.x + L.pinR < w && p.y + L.pinR < h, `${p.id} is on the table at ${w} by ${h}`);
      assert.deepEqual(art.hitTestWarTable(p.x, p.y, w, h, state), { kind: 'mission', id: p.id }, `${p.id} at ${w} by ${h}`);
      for (const q of L.pins) if (q !== p) assert.ok(Math.hypot(p.x - q.x, p.y - q.y) >= 2 * L.pinR, `${p.id} and ${q.id} do not overlap at ${w} by ${h}`);
    }
    for (const id of THAW_ONLY) assert.deepEqual(art.hitTestWarTable(L.regions[id].x, L.regions[id].y, w, h, state), { kind: 'region', id }, `${id} at ${w} by ${h}`);
    assert.deepEqual(art.hitTestWarTable(L.regions.travelers_dock.x, L.regions.travelers_dock.y, w, h, state), { kind: 'dock', id: 'travelers_dock' });
  }
  const both = [...CAMPAIGN_MISSIONS, ...TRAVELER_TALES].map((m) => ({ id: m.id }));
  assert.deepEqual(art.warTableLayout(480, 270, { book: 2, missions: both }).pins.map((p) => p.id).sort(), ids, 'the state may list both books');
  assert.deepEqual(art.warTableLayout(480, 270, { missions: both }).pins.map((p) => p.id).sort(), EVERY.map((m) => m.id).sort());
});

test('the Book II chart draws at any size, moves, and its sky opens as the story goes', () => {
  const paint = (done, now = 0, w = 480, h = 270) => { const c = canvas(); art.drawIslandWarTable(c.ctx, w, h, { book: 2, missions: actsOf(2).map((id) => ({ id, done: done.includes(id) })) }, now); return c.rects; };
  const [act5, act6] = CAMPAIGN_ACTS.filter((a) => a.book === 2).map((a) => a.missions);
  const skies = [[], act5.slice(0, 1), act5, [...act5, ...act6]].map((done) => JSON.stringify(paint(done).filter((r) => r.w * r.h < 480 * 270)));
  assert.equal(new Set(skies).size, 4, 'before the pear, after it, after Act V, and at the end');
  assert.notDeepEqual(paint([]), paint([], 900), 'it moves with the clock');
  for (const [w, h] of [[960, 540], [240, 360], [120, 90]]) assert.ok(paint(act5, 777, w, h).length > 400, `${w} by ${h}`);
  assert.ok(paint([])[0].w >= 480 && paint([])[0].h >= 270, 'the sea covers the canvas');
  for (const [w, h] of [[0, 0], [NaN, 10], [-5, 300]]) assert.doesNotThrow(() => paint([], 0, w, h), `${w} by ${h}`);
  assert.doesNotThrow(() => art.drawIslandWarTable(canvas().ctx, 480, 270, { book: 2, missions: 'nonsense', hover: 'nonsense' }, NaN));
});

// ---- in a mission -----------------------------------------------------------------------------------------------

test('the chain cradle and the beacons draw in every state, and nothing throws on a bad one', () => {
  const { ctx, count } = canvas();
  const cradles = [
    { x: 100, y: 100, hp: 400, max: 400, progress: 0, carriers: 0 }, { x: 100, y: 100, hp: 90, max: 400, progress: 0.5, carriers: 4 },
    { x: 100, y: 100, hp: 0, max: 400, progress: 1, carriers: 9 }, { x: 100, y: 100 }, { x: NaN, y: undefined, hp: 'x', max: 0 }, {},
  ];
  for (const c of cradles) for (const t of [0, 160, 5000]) assert.ok(count(() => art.drawCradle(ctx, c, t)) > 80, JSON.stringify(c));
  assert.ok(count(() => art.drawCradle(ctx, cradles[1], 160)) > count(() => art.drawCradle(ctx, cradles[0], 160)), 'a failing cradle that is carried shows more: the alarm and a thicker ring');
  const beacons = [
    { x: 50, y: 50, label: 'North lamp', kind: 'lamp', done: false }, { x: 50, y: 50, label: 'North lamp', kind: 'lamp', done: false, prog: 0.4 },
    { x: 50, y: 50, label: 'North lamp', kind: 'lamp', done: true }, { x: 50, y: 50, label: 'Hold bell', kind: 'bell', done: false, prog: 1.7 },
    { x: 50, y: 50, kind: 'bell', done: true }, { x: 50, y: 50, kind: 'something new', done: true, r: 40 }, { x: 50, y: 50, label: 42, prog: NaN }, {},
  ];
  for (const b of beacons) for (const t of [0, 220, 9999]) assert.ok(count(() => art.drawBeacon(ctx, b, t)) > 30, JSON.stringify(b));
  assert.ok(count(() => art.drawBeacon(ctx, beacons[1], 0)) > count(() => art.drawBeacon(ctx, beacons[0], 0)), 'progress fills the ring');
  for (const nothing of [null, undefined]) { assert.equal(count(() => art.drawCradle(ctx, nothing, 0)), 0); assert.equal(count(() => art.drawBeacon(ctx, nothing, 0)), 0); }
  assert.doesNotThrow(() => { art.drawCradle(null, cradles[0], 0); art.drawBeacon(null, beacons[0], 0); });
});

test('each of Book II\'s marks is a thing of its own, waiting, filling and done', () => {
  const paint = (b) => { const c = canvas(); art.drawBeacon(c.ctx, { x: 60, y: 60, ...b }, 400); return JSON.stringify(c.rects); };
  const seen = new Set(), kinds = ['pylon', 'coil', 'locker', 'horn', 'crate', 'root', 'lamp', 'bell'];
  for (const kind of kinds) for (const state of [{ done: false }, { done: false, prog: 0.5 }, { done: true }]) seen.add(paint({ kind, ...state }));
  assert.equal(seen.size, kinds.length * 3, 'no two alike');
});

test('a cradle that stands still is drawn as the mooring winch, on the last night and nowhere in Book I', () => {
  const at = { x: 100, y: 100, hp: 300, max: 400, progress: 0, carriers: 2 }, paint = (c) => { const k = canvas(); art.drawCradle(k.ctx, c, 300); return JSON.stringify(k.rects); };
  assert.notEqual(paint({ ...at, moored: true }), paint(at));
  assert.equal(paint({ ...at, moored: false }), paint(at));
  const c20 = getMission('c20_first_thaw'), last = c20.phases.findIndex((p) => p.id === 'mooring');
  const drawn = (missionId, phaseIndex, cam) => { const k = spyKit(); art.drawCampaignWorldOverlay(k, { campaign: { missionId, phaseIndex, cradle: at }, enemies: [] }, { w: 480, h: 270, ...cam }, 0); return k.calls; };
  const cradleOf = (calls) => calls.find((c) => c[0] === 'cradle')[1].moored, words = (calls) => calls.filter((c) => c[0] === 'popText').map((c) => c[3]);
  assert.ok(last >= 0);
  assert.equal(cradleOf(drawn(c20.id, last, { x: 100, y: 100 })), true);
  assert.deepEqual(words(drawn(c20.id, last, { x: 3000, y: 3000 })), ['MOORING'], 'and the arrow says so');
  for (const id of actsOf(1)) getMission(id).phases.forEach((_, k) => assert.equal(cradleOf(drawn(id, k, { x: 100, y: 100 })), false, `${id}, phase ${k}`));
  assert.equal(cradleOf(drawn('no such mission', 0, { x: 100, y: 100 })), false);
});

test('the Chorus and the Hollow Star have a name card like any Tyrant', () => {
  for (const [type, tone] of [['chorus', 'eerie'], ['hollow_star', 'fierce']]) {
    const kit = spyKit();
    assert.deepEqual(art.drawCampaignWorldOverlay(kit, { campaign: {}, enemies: [{ type, hp: 900, max: 900, x: 0, y: 0 }] }, { x: 0, y: 0, w: 480, h: 270 }, 0), [{ kind: 'boss', id: type }]);
    assert.deepEqual(kit.calls.filter((c) => c[0] === 'portrait').map((c) => [c[1], c[5].tone]), [[type, tone]]);
    assert.deepEqual(kit.calls.filter((c) => c[0] === 'popText').map((c) => c[3]), [SPEAKERS[type].name, SPEAKERS[type].title]);
  }
});

test('createArt\'s kit carries the campaign painters, and attachCampaignArt adds them to any kit', async (t) => {
  const { ctx, made } = looseCanvas();
  globalThis.document = { createElement: () => looseCanvas().canvas };
  t.after(() => delete globalThis.document);
  const { createArt } = await import('../public/art.js');
  const kit = createArt(ctx), fills = (paint) => { const before = made.fills; paint(); return made.fills - before; };
  for (const name of ['cradle', 'beacon', 'portrait', 'warTable', 'cutsceneBackdrop']) assert.equal(typeof kit[name], 'function', `art.${name}`);
  for (const name of ['hero', 'ember', 'popText', 'pointer', 'pingBeacon']) assert.equal(typeof kit[name], 'function', `art.${name} is still there`);
  assert.ok(fills(() => kit.cradle({ x: 60, y: 60, hp: 300, max: 400, progress: 0.2, carriers: 2 }, 100)) > 80);
  assert.ok(fills(() => kit.beacon({ x: 60, y: 60, kind: 'bell', label: 'Bell', done: false, prog: 0.5 }, 100)) > 30);
  assert.ok(fills(() => kit.portrait('tamsin', 4, 4, 48, { tone: 'warm' })) > 100);
  assert.ok(fills(() => kit.warTable(480, 270, { hover: { kind: 'dock', id: 'travelers_dock' } }, 100)) > 400);
  assert.equal(kit.cutsceneBackdrop('citadel', 480, 270, 100), 'citadel');

  const mine = { keep: 1 }, c = canvas();
  assert.equal(art.attachCampaignArt(mine, c.ctx), mine);
  assert.deepEqual(Object.keys(mine).sort(), ['beacon', 'cradle', 'cutsceneBackdrop', 'keep', 'portrait', 'warTable']);
  assert.ok(c.count(() => mine.portrait('cog', 0, 0, 32)) > 100);
  assert.deepEqual(Object.keys(art.createCampaignArt(c.ctx)).sort(), ['beacon', 'cradle', 'cutsceneBackdrop', 'portrait', 'warTable']);
});

/** A kit that only writes down what it was asked to draw. */
function spyKit() {
  const calls = [], note = (name) => (...a) => calls.push([name, ...a]);
  return { calls, cradle: note('cradle'), beacon: note('beacon'), portrait: note('portrait'), pointer: note('pointer'), popText: note('popText'), S: { R: note('R') } };
}

test('the world overlay puts the cradle and the beacons where the camera sees them, and points at what it cannot', () => {
  const s = { campaign: {
    cradle: { x: 1800, y: 1800, hp: 300, max: 400, progress: 0.3, carriers: 2 },
    beacons: [{ id: 'b1', x: 1700, y: 1760, kind: 'lamp', label: 'Lamp', done: false, prog: 0.2 }, { id: 'b2', x: 3000, y: 1800, kind: 'bell', done: false }, { id: 'b3', x: 300, y: 300, kind: 'bell', done: true }, { id: 'bad', x: NaN, y: 0 }, null],
  }, enemies: [] };
  const kit = spyKit(), drew = art.drawCampaignWorldOverlay(kit, s, { x: 1800, y: 1800, w: 480, h: 270 }, 1000);
  const of = (name) => kit.calls.filter((c) => c[0] === name);
  assert.deepEqual(of('cradle').map((c) => [c[1].x, c[1].y, c[1].hp, c[2]]), [[240, 135, 300, 1000]], 'a cradle at the camera\'s middle is drawn at the middle of the view, in art pixels');
  assert.deepEqual(of('beacon').map((c) => [c[1].id, c[1].x, c[1].y]), [['b1', 190, 115], ['b2', 840, 135], ['b3', -510, -615]]);
  assert.equal(s.campaign.cradle.x, 1800, 'the snapshot is left as it was');
  assert.deepEqual(drew, [{ kind: 'beacon', id: 'b1' }, { kind: 'beacon', id: 'b2' }, { kind: 'beacon', id: 'b3' }, { kind: 'cradle', id: 'cradle' }, { kind: 'pointer', id: 'b2' }]);
  const [, px, py, angle] = of('pointer')[0];
  assert.ok(px > 400 && px < 480 && Math.abs(py - 135) < 2 && Math.abs(angle) < 0.01, 'the arrow is at the right edge, pointing right');
  assert.deepEqual(of('popText').map((c) => c[3]), ['BELL'], 'and says what it points at');

  const far = spyKit(), off = art.drawCampaignWorldOverlay(far, s, { x: 600, y: 600, w: 480, h: 270 }, 0);
  assert.deepEqual(off.filter((d) => d.kind === 'pointer'), [{ kind: 'pointer', id: 'cradle' }, { kind: 'pointer', id: 'b1' }], 'the cradle out of sight is always pointed at, and the nearest dark beacon; a lit one never');
  for (const c of far.calls.filter((k) => k[0] === 'pointer')) assert.ok(c[1] >= 0 && c[1] <= 480 && c[2] >= 0 && c[2] <= 270, 'arrows stay in the view');

  const byCorner = spyKit();
  art.drawCampaignWorldOverlay(byCorner, s, { ox: 660, oy: 765, w: 480, h: 270 }, 1000);
  assert.deepEqual(byCorner.calls, kit.calls, 'a camera given by its corner in art pixels is the same view');
});

test('the world overlay names a Tyrant that is still unhurt, draws nothing outside a campaign, and needs no whole kit', () => {
  const boss = { type: 'colossus', hp: 900, max: 900, x: 1800, y: 1800 };
  const kit = spyKit(), drew = art.drawCampaignWorldOverlay(kit, { campaign: {}, enemies: [{ type: 'grunt', hp: 5, max: 5 }, boss] }, { x: 1800, y: 1800, w: 480, h: 270 }, 0);
  assert.deepEqual(drew, [{ kind: 'boss', id: 'colossus' }]);
  assert.deepEqual(kit.calls.filter((c) => c[0] === 'portrait').map((c) => [c[1], c[5].tone]), [['colossus', 'fierce']]);
  assert.deepEqual(kit.calls.filter((c) => c[0] === 'popText').map((c) => c[3]), [SPEAKERS.colossus.name, SPEAKERS.colossus.title]);
  const nameAt = (panels, type = 'colossus') => {
    const k = spyKit();
    art.drawCampaignWorldOverlay(k, { campaign: {}, enemies: [{ ...boss, type }] }, { x: 1800, y: 1800, w: 480, h: 384, panels: panels && (() => panels) }, 0);
    return k.calls.find((c) => c[0] === 'popText')[2];
  };
  const labels = (top, bottom) => ({ left: 0, right: 480, top, bottom }), bar = (left) => ({ left, right: 470, top: 56, bottom: 132 });
  assert.equal(nameAt([bar(380), labels(140, 187)]), nameAt(), 'on a wide touch screen the build bar stands beside the card and the labels lower down: it stays');
  assert.ok(nameAt([labels(33, 75)]) - 7 > 75, 'labels at its own height push the card, portrait and all, under them');
  assert.ok(nameAt([labels(140, 187), bar(292)]) - 7 > 187, 'a build bar over its right half does too, and then so do the labels under the bar');
  assert.equal(nameAt([bar(310)]), nameAt(), 'a short name ends before this build bar');
  assert.ok(nameAt([bar(310)], 'matriarch') - 7 > 132, 'a long one does not');
  for (const e of [{ ...boss, hp: 899 }, { ...boss, mirage: 3 }, { ...boss, mini: true }, { ...boss, type: 'brute' }, { ...boss, max: 0 }]) {
    assert.deepEqual(art.drawCampaignWorldOverlay(spyKit(), { campaign: {}, enemies: [e] }, { x: 0, y: 0, w: 480, h: 270 }, 0), [], JSON.stringify(e));
  }
  for (const s of [null, undefined, {}, { campaign: null }, { campaign: 'x' }, { enemies: [boss] }, { campaign: { cutscene: { title: 'The Colossus' } }, enemies: [boss] }]) { // a scene names its Tyrant itself
    const quiet = spyKit();
    assert.deepEqual(art.drawCampaignWorldOverlay(quiet, s, { x: 0, y: 0, w: 480, h: 270 }, 0), []);
    assert.equal(quiet.calls.length, 0);
  }
  const whole = { campaign: { cradle: { x: 9000, y: 9000, hp: 1, max: 2 }, beacons: [{ id: 'b', x: 10, y: 10 }] }, enemies: [boss] };
  assert.doesNotThrow(() => art.drawCampaignWorldOverlay({}, whole, undefined, NaN), 'a kit with no painters, no camera');
  assert.deepEqual(art.drawCampaignWorldOverlay(null, whole, {}, 0), []);
  const real = canvas(), made = art.attachCampaignArt({}, real.ctx);
  assert.ok(real.count(() => art.drawCampaignWorldOverlay(made, whole, { x: 100, y: 100, w: 480, h: 270 }, 400)) > 150, 'and with the real painters it draws');
});

// ---- scene plates -----------------------------------------------------------------------------------------------

test('Book II has nine plates', () => {
  assert.deepEqual([...art.THAW_SCENES].sort(), ['barge_deck', 'barge_descent', 'blue_sky', 'hearthvein', 'lockers', 'pear_bloom', 'sunk_marches', 'three_lamps', 'unburnt_band']);
  for (const id of art.THAW_SCENES) assert.ok(art.CUTSCENE_SCENES.includes(id), id);
});

test('every scene plate covers its canvas, moves with the clock, and an unknown scene is the island at dusk', () => {
  assert.deepEqual(art.CUTSCENE_SCENES.slice(0, 5), ['crossing', 'greenstep', 'hearthwell', 'citadel', 'blood_moon']);
  const pictures = new Set();
  for (const id of art.CUTSCENE_SCENES) {
    for (const [w, h] of [[480, 270], [960, 540], [200, 300], [40, 30]]) {
      const { ctx, rects } = canvas();
      assert.equal(art.drawCutsceneBackdrop(ctx, id, w, h, 1500), id);
      assert.ok(rects.length > 150, `${id} at ${w} by ${h}: ${rects.length} rectangles`);
      const covered = new Uint8Array(w * h); // every pixel of the canvas gets an opaque colour: nothing of the match shows through
      for (const r of rects) if (r.a === 1) for (let y = Math.max(0, r.y); y < Math.min(h, r.y + r.h); y++) covered.fill(1, y * w + Math.max(0, r.x), y * w + Math.min(w, r.x + r.w));
      const bare = covered.indexOf(0);
      assert.equal(bare, -1, `${id} at ${w} by ${h}: nothing painted at ${bare % w}, ${Math.floor(bare / w)}`);
    }
    const at = (t) => { const c = canvas(); art.drawCutsceneBackdrop(c.ctx, id, 480, 270, t); return JSON.stringify(c.rects); };
    assert.notEqual(at(0), at(700), `${id} moves`);
    assert.equal(at(700), at(700), `${id} is the same picture at the same moment`);
    pictures.add(at(0));
  }
  assert.equal(pictures.size, art.CUTSCENE_SCENES.length, 'no two scenes alike');
  const c = canvas();
  for (const odd of ['no such scene', undefined, null, 3, 'constructor', 'toString', {}]) assert.equal(art.drawCutsceneBackdrop(c.ctx, odd, 480, 270, 0), 'dusk', String(odd));
  assert.equal(art.drawCutsceneBackdrop(c.ctx, 'nightfall', 480, 270, 0), 'blood_moon', 'a film\'s id borrows a plate');
  assert.equal(art.drawCutsceneBackdrop(null, 'citadel', 480, 270, 0), null);
  for (const [w, h] of [[0, 0], [NaN, NaN], [-1, 50]]) assert.doesNotThrow(() => art.drawCutsceneBackdrop(c.ctx, 'crossing', w, h, NaN));
});

// ---- the cutscene camera and player -----------------------------------------------------------------------------

test('the cutscene camera eases to the scene, settles on it exactly, and leaves what it was given alone', () => {
  const cut = { camX: 1000, camY: 400 }, from = Object.freeze({ x: 0, y: 0, scale: 2 });
  let cam = from, last = Math.hypot(1000, 400);
  for (let k = 0; k < 400 && (cam.x !== 1000 || cam.y !== 400); k++) {
    cam = scene.cutsceneCamera(cut, cam, 1000 / 60);
    const left = Math.hypot(1000 - cam.x, 400 - cam.y);
    assert.ok(left < last, 'every frame is nearer');
    assert.ok(Math.abs(cam.y / cam.x - 0.4) < 1e-9 || left === 0, 'along the straight line');
    last = left;
    assert.equal(cam.scale, 2, 'the camera\'s other fields are kept');
  }
  assert.deepEqual(cam, { x: 1000, y: 400, scale: 2 }, 'it arrives, and exactly');
  const half = scene.cutsceneCamera(cut, from, scene.CUTSCENE_CAMERA_MS);
  assert.ok(half.x > 600 && half.x < 660, `about two thirds of the way after ${scene.CUTSCENE_CAMERA_MS} ms: ${half.x}`);
  const a = scene.cutsceneCamera(cut, from, 100), b = scene.cutsceneCamera(cut, scene.cutsceneCamera(cut, from, 50), 50);
  assert.ok(Math.abs(a.x - b.x) < 1e-9, 'one step of 100 ms is two of 50: the frame rate does not change the path');
  assert.deepEqual(scene.cutsceneCamera(cut, from, 0), { x: 0, y: 0, scale: 2 }, 'no time, no move');
  assert.deepEqual(scene.cutsceneCamera(cut, from, -50), { x: 0, y: 0, scale: 2 });
  for (const none of [undefined, null, {}, { camX: NaN, camY: 3 }, { camX: 5 }, { camX: '5', camY: '5' }]) {
    const out = scene.cutsceneCamera(none, from, 500);
    assert.deepEqual(out, { x: 0, y: 0, scale: 2 }, 'no scene to go to');
    assert.notEqual(out, from, 'a copy');
  }
  assert.deepEqual(scene.cutsceneCamera(cut, undefined, 16), { x: 1000, y: 400 }, 'with nowhere to start from it is simply there');
  assert.deepEqual(scene.cutsceneCamera(null, { x: NaN }, 16), { x: 0, y: 0 });
  assert.deepEqual(scene.cutsceneCamera({ camX: 10.2, camY: 10 }, { x: 10, y: 10 }, 1), { x: 10.2, y: 10 }, 'within half a unit it snaps');
});

test('the player shows a cutscene, hides with none, and lets only the host skip', () => {
  const doc = page();
  let skips = 0;
  const player = scene.createCutscenePlayer({ container: doc.body, callbacks: { onSkip: () => skips++ }, document: doc });
  const { root } = player, part = (cls) => one(root, cls);
  assert.equal(root.parent, doc.body);
  assert.equal(root.hidden, true, 'hidden until there is a cutscene');
  assert.equal(root.className, 'cutscene');
  assert.equal(doc.getElementById('cutsceneStyle').textContent, scene.CUTSCENE_CSS, 'its rules are in the page');

  const cut = { id: 'c1', camX: 1, camY: 2, title: 'The Raid', subtitle: 'Night 3, 262 D.', speaker: 'tamsin', ttl: 3, maxTtl: 4, skippable: true };
  player.update(cut, { isHost: true, now: 1000 });
  assert.equal(root.hidden, false);
  assert.equal(part('cutsceneTitle').textContent, 'The Raid');
  assert.equal(part('cutsceneSub').textContent, 'Night 3, 262 D.');
  assert.equal(part('cutsceneName').textContent, SPEAKERS.tamsin.name);
  assert.equal(part('cutsceneRole').textContent, SPEAKERS.tamsin.title);
  assert.equal(part('cutsceneWho').style['--speaker'], `var(${SPEAKERS.tamsin.colorToken})`);
  assert.equal(part('cutsceneFill').style.width, '75%');
  assert.equal(part('cutscenePortrait').hidden, false);
  assert.ok(part('cutscenePortrait').painted > 100, 'the speaker\'s portrait is painted');
  const skip = part('cutsceneSkip'), hint = part('cutsceneHint');
  assert.equal(skip.tagName, 'BUTTON');
  assert.ok(skip.className.split(' ').includes('btn'), 'the page\'s button');
  assert.deepEqual([skip.hidden, hint.hidden], [false, true], 'the host of a skippable scene has the button');
  skip.click();
  assert.equal(skips, 1);
  assert.equal(player.skip(), true, 'the keys and a controller skip the same way');
  assert.equal(skips--, 2);

  const before = writes, painted = part('cutscenePortrait').painted;
  player.update({ ...cut }, { isHost: true, now: 1000 });
  assert.equal(writes, before, 'the same cutscene again touches nothing');
  assert.equal(part('cutscenePortrait').painted, painted);
  player.update({ ...cut, ttl: 1 }, { isHost: true, now: 1000 });
  assert.equal(writes, before + 1, 'time passing moves only the bar');
  assert.equal(part('cutsceneFill').style.width, '25%');

  player.update(cut, { isHost: false });
  assert.deepEqual([skip.hidden, hint.hidden], [true, false], 'a guest is told who can skip');
  skip.click();
  assert.equal(player.skip(), false);
  assert.equal(skips, 1, 'and a hidden button skips nothing');
  player.update({ ...cut, skippable: false }, { isHost: true });
  assert.deepEqual([skip.hidden, hint.hidden], [true, true], 'a scene that cannot be skipped offers nothing');
  skip.click();
  assert.equal(skips, 1);

  player.update({ id: 'c2', speaker: 'someone_new', title: 7 });
  assert.equal(part('cutsceneName').textContent, 'someone_new', 'an unknown speaker is shown by its key');
  assert.equal(part('cutsceneRole').hidden, true);
  assert.equal(part('cutsceneTitle').hidden, true, 'a title that is not words is not shown');
  assert.equal(part('cutsceneFill').style.width, '100%');
  player.update({ id: 'c3', title: 'Dawn' });
  assert.equal(part('cutscenePortrait').hidden, true, 'no speaker, no portrait');
  assert.equal(part('cutsceneTitle').textContent, 'Dawn');

  for (const none of [undefined, null]) {
    player.update(cut, { isHost: true });
    assert.equal(root.hidden, false);
    player.update(none, { isHost: true });
    assert.equal(root.hidden, true, `${none} hides it`);
  }
  player.update(undefined);
  player.update(cut);
  assert.equal(root.hidden, false, 'update needs no second argument');

  const second = scene.createCutscenePlayer({ container: doc.body, document: doc });
  assert.equal(all(doc.head).filter((n) => n.id === 'cutsceneStyle').length, 1, 'the rules go in once');
  second.update({ id: 'x', skippable: true }, { isHost: true });
  assert.doesNotThrow(() => one(second.root, 'cutsceneSkip').click(), 'no callback, no error');
  player.destroy(); second.destroy();
  assert.equal(root.parent, null);
  assert.equal(doc.body.children.length, 0);
});

test('a scene of Book II is a painted plate over the match, and any other scene leaves the match in view', () => {
  const doc = page(), player = scene.createCutscenePlayer({ container: doc.body, document: doc }), plate = one(player.root, 'cutscenePlate');
  assert.equal(plate.hidden, true);
  assert.equal(plate.attrs['aria-hidden'], 'true', 'the words say what it shows');
  player.update({ id: 'blue_sky', title: '', ttl: 10, maxTtl: 10 }, { now: 1000 });
  assert.equal(plate.hidden, false);
  const first = plate.painted;
  assert.ok(first > 150, 'painted at once');
  player.update({ id: 'blue_sky', title: '', ttl: 10, maxTtl: 10 }, { now: 1001 });
  assert.equal(plate.painted, first, 'not at every frame of the page');
  player.update({ id: 'blue_sky', title: '', ttl: 9.8, maxTtl: 10 }, { now: 1200 });
  assert.ok(plate.painted > first, 'but it moves');
  for (const id of ['c13_board', 'citadel', 'constructor']) { player.update({ id, title: 'T', ttl: 4, maxTtl: 4 }, { now: 1300 }); assert.equal(plate.hidden, true, id); }
  player.destroy();
});

test('the player works on a page with no canvas, no head and no container', () => {
  const doc = page();
  delete doc.head; doc.createElement = (tag) => { const n = new Node(tag); n.getContext = undefined; return n; };
  const player = scene.createCutscenePlayer({ document: doc });
  assert.doesNotThrow(() => player.update({ id: 'c', speaker: 'wren', title: 'T', ttl: 1, maxTtl: 2, skippable: true }, { isHost: true, now: 5 }));
  assert.equal(one(player.root, 'cutsceneName').textContent, SPEAKERS.wren.name);
  assert.doesNotThrow(() => player.destroy());
});

test('cutscene helpers: how much is left, and who is speaking', () => {
  assert.equal(scene.cutsceneProgress({ ttl: 1, maxTtl: 4 }), 0.25);
  assert.equal(scene.cutsceneProgress({ ttl: 9, maxTtl: 4 }), 1);
  assert.equal(scene.cutsceneProgress({ ttl: -1, maxTtl: 4 }), 0);
  for (const odd of [null, undefined, {}, { ttl: 1 }, { ttl: 1, maxTtl: 0 }, { ttl: NaN, maxTtl: 2 }]) assert.equal(scene.cutsceneProgress(odd), 1);
  assert.deepEqual(scene.cutsceneSpeaker('corin'), { id: 'corin', name: SPEAKERS.corin.name, title: SPEAKERS.corin.title, color: SPEAKERS.corin.colorToken });
  assert.deepEqual(scene.cutsceneSpeaker('constructor'), { id: 'constructor', name: 'constructor', title: '', color: '--gold' });
  for (const none of [undefined, null, '', 4, {}]) assert.equal(scene.cutsceneSpeaker(none), null);
});

test('the player\'s rules use the page\'s tokens and write no colour of their own', () => {
  for (const token of ['--film', '--panel', '--gold', '--edge', '--text', '--dim']) assert.ok(scene.CUTSCENE_CSS.includes(`var(${token}`), token);
  assert.doesNotMatch(scene.CUTSCENE_CSS, /#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(/i, 'no colour outside the page\'s :root');
  assert.doesNotMatch(scene.CUTSCENE_CSS, /!important/);
});

test('the campaign\'s browser modules build no markup and run no text as code', async () => {
  for (const file of ['campaign-art.js', 'campaign-cutscene.js', 'campaign-sound.js']) {
    const src = await readFile(new URL(`../public/${file}`, import.meta.url), 'utf8');
    for (const banned of ['innerHTML', 'outerHTML', 'insertAdjacentHTML', 'eval(', 'new Function', 'document.write']) assert.ok(!src.includes(banned), `${file} has no ${banned}`);
    assert.doesNotMatch(src, /Math\.random|Date\.now|performance\.now/, `${file} is the same every time`);
  }
  const artSrc = await readFile(new URL('../public/campaign-art.js', import.meta.url), 'utf8');
  assert.doesNotMatch(artSrc, /\bdocument\b|\bwindow\b|createElement/, 'campaign-art.js is free of the DOM');
});

// ---- sound ------------------------------------------------------------------------------------------------------

const brass = (name) => snd.CAMPAIGN_SOUNDS[name].filter((n) => n.type === 'sawtooth');

test('the horn-calls are the canon\'s: Hearth two short notes, Well one falling, Raid one long rising, Level a deep chord', () => {
  const hearth = brass('HornHearth');
  assert.equal(hearth.length, 2, 'Hearth: two notes');
  assert.ok(hearth.every((n) => n.to === n.f && n.f === hearth[0].f), 'both level, on one pitch');
  assert.ok(hearth.every((n) => n.len <= 0.3), 'both short');
  assert.ok(hearth[1].at >= hearth[0].at + hearth[0].len, 'one after the other, with a gap');

  const well = brass('HornWell');
  assert.equal(well.length, 1, 'Well: one note');
  assert.ok(well[0].to < well[0].f, 'falling');

  const raid = brass('HornRaid');
  assert.equal(raid.length, 1, 'Raid: one note');
  assert.ok(raid[0].to > raid[0].f, 'rising');
  assert.ok(raid[0].len >= 1 && raid[0].len > well[0].len && raid[0].len > 4 * hearth[0].len, 'and long');

  const level = brass('HornLevel');
  assert.ok(level.length >= 3, 'Level: a chord');
  assert.ok(level.every((n) => n.at === 0 && n.to === n.f), 'sounded together, held');
  assert.equal(new Set(level.map((n) => n.f)).size, level.length, 'of different pitches');
  assert.ok(Math.min(...level.map((n) => n.f)) < 100, 'deep');
  assert.ok(level.every((n) => n.len >= 2), 'and the longest call of all');

  assert.deepEqual(snd.HORN_SOUNDS, { hearth: 'HornHearth', well: 'HornWell', raid: 'HornRaid', level: 'HornLevel' });
  for (const [call, name] of Object.entries(snd.HORN_SOUNDS)) assert.equal(snd.hornSound(call), name);
  for (const odd of ['retreat', 'constructor', undefined, null, 3]) assert.equal(snd.hornSound(odd), undefined);
});

test('every campaign sound is a list of real notes', () => {
  for (const name of ['HornHearth', 'HornWell', 'HornRaid', 'HornLevel', 'CommsBlip', 'ChapterStart', 'Checkpoint', 'ObjectiveDone', 'RecordUnlock', 'CampaignVictory', 'CampaignDefeat']) {
    assert.ok(snd.CAMPAIGN_SOUND_NAMES.includes(name), name);
  }
  assert.ok(snd.CAMPAIGN_SOUND_NAMES.length >= 11);
  for (const [name, notes] of Object.entries(snd.CAMPAIGN_SOUNDS)) {
    assert.ok(Array.isArray(notes) && notes.length > 0, name);
    for (const n of notes) {
      // What a note leaves out, sound.js's `note` fills in: it ends on the pitch it began on, and starts at once.
      const to = n.to ?? n.f, at = n.at ?? 0;
      if (n.type !== undefined) assert.ok(['sine', 'square', 'sawtooth', 'triangle', 'noise'].includes(n.type), `${name}: ${n.type}`);
      assert.ok(n.f > 0 && to > 0 && Number.isFinite(n.f) && Number.isFinite(to), `${name}: a pitch`);
      assert.ok(at >= 0 && n.len > 0 && n.vol > 0 && n.vol <= 0.5, `${name}: a time, a length and a level`);
    }
    assert.ok(Math.max(...notes.map((n) => (n.at ?? 0) + n.len)) <= 4, `${name} is over in four seconds`);
  }
  const fanfare = snd.CAMPAIGN_SOUNDS.CampaignVictory.filter((n) => n.type === 'square'), dirge = snd.CAMPAIGN_SOUNDS.CampaignDefeat.filter((n) => n.type !== 'noise');
  assert.ok(fanfare.at(-1).f > fanfare[0].f, 'victory climbs');
  assert.ok(Math.max(...dirge.map((n) => n.f)) < fanfare[0].f, 'defeat is low');
});

test('the seven campaign themes are whole loops in the game\'s own form', () => {
  assert.deepEqual(snd.CAMPAIGN_THEME_NAMES, ['campaign_wartable', 'campaign_crossing', 'campaign_greenstep', 'campaign_citadel', 'campaign_tales', 'campaign_thaw', 'campaign_skyward']);
  const tunes = new Set();
  for (const [name, th] of Object.entries(snd.CAMPAIGN_THEMES)) {
    assert.ok(th.bpm >= 60 && th.bpm <= 160, `${name}: ${th.bpm} bpm`);
    assert.match(th.bass, /^[rfo.]{16}$/, `${name}: a bar of bass`);
    assert.match(th.arp, /^[0-3.]{16}$/, `${name}: a bar of chord notes`);
    assert.ok(th.bars.length >= 8, `${name}: ${th.bars.length} bars`);
    for (const [root, chord, lead] of th.bars) {
      assert.ok(Number.isInteger(root) && root >= 24 && root <= 60, `${name}: a bass root`);
      assert.equal(chord.length, 4, `${name}: a chord of four`);
      assert.equal(lead.length, 8, `${name}: eight lead notes`);
      for (const n of lead) assert.ok(n === 0 || (Number.isInteger(n) && n >= 48 && n <= 96), `${name}: lead note ${n}`);
    }
    assert.ok(th.bars.flatMap((b) => b[2]).filter(Boolean).length >= th.bars.length * 2, `${name} has a melody`);
    tunes.add(JSON.stringify(th.bars));
  }
  assert.equal(tunes.size, 7, 'seven different tunes');
  assert.equal(snd.campaignThemeFor(undefined), 'campaign_wartable');
  assert.equal(snd.campaignThemeFor({ era: '187D', act: 'act0_prologue' }), 'campaign_crossing');
  assert.equal(snd.campaignThemeFor({ era: '262D', act: 'act1_landfall' }), 'campaign_greenstep');
  assert.equal(snd.campaignThemeFor({ era: '262D', act: 'act4_citadel' }), 'campaign_citadel');
  assert.equal(snd.campaignThemeFor({ era: 'tales', act: 'tales' }), 'campaign_tales');
  assert.equal(snd.campaignThemeFor({ era: '263D', act: 'act5_thaw' }), 'campaign_thaw');
  assert.equal(snd.campaignThemeFor({ era: '263D', act: 'act6_skyward' }), 'campaign_skyward');
  // Skyward keeps the third of its home chord, E, for the last bar: that is what makes it an arrival.
  const home = snd.CAMPAIGN_THEMES.campaign_skyward.bars.filter(([root]) => root === 40).map(([, notes]) => notes.includes(4));
  assert.deepEqual(home, [false, false, true]);
});

test('Book II\'s five sounds: the Level call is one long note, the barge is under every horn, and the sky has no bang', () => {
  for (const name of ['BargeHorn', 'LampLit', 'RootCrack', 'HornsLevel', 'BlueSky']) assert.ok(snd.CAMPAIGN_SOUND_NAMES.includes(name), name);
  const level = brass('HornsLevel'), end = (n) => (n.at ?? 0) + n.len;
  assert.equal(level.length, 3, 'a horn to a hold');
  for (const n of level) {
    assert.equal(n.to, n.f, 'neither rising nor falling');
    assert.ok(Number.isInteger(Math.round(Math.log2(n.f / level[0].f) * 100) / 100), 'the same note, whatever the octave');
    assert.ok(Math.abs(end(n) - end(level[0])) < 0.01 && n.len > 2.5, 'long, and they stop together');
  }
  const others = Object.values(snd.HORN_SOUNDS).flatMap((name) => brass(name).map((n) => Math.min(n.f, n.to)));
  assert.ok(Math.max(...brass('BargeHorn').map((n) => n.f)) < Math.min(...others), 'lower than any horn on the island');
  assert.ok(snd.CAMPAIGN_SOUNDS.BlueSky.every((n) => n.attack >= 0.5), 'nothing in the sky\'s sound starts at once');
});

test('sound.js plays every campaign sound and theme, and all their noise is the one shared buffer', (t) => {
  const { sources, buffers, advance } = mockAudio(t);
  const sound = createSound();
  for (const name of snd.CAMPAIGN_SOUND_NAMES) {
    assert.ok(sound.names.includes(name), `sound.names has ${name}`);
    const before = sources.length;
    sound.play(name);
    assert.equal(sources.length - before, snd.CAMPAIGN_SOUNDS[name].length, `${name}: a voice for each of its notes`);
  }
  assert.ok(sources.some((s) => s.buffer), 'the horns breathe: there is noise');
  sound.play('Scattergun'); sound.play('Hit');
  for (const name of snd.CAMPAIGN_THEME_NAMES) {
    assert.ok(sound.themes.includes(name), `sound.themes has ${name}`);
    const before = sources.length;
    sound.music(name);
    for (let i = 0; i < 80; i++) advance(0.025);
    assert.ok(sources.length > before + 8, `${name} plays: ${sources.length - before} notes in two seconds`);
  }
  sound.stopMusic();
  assert.equal(buffers.length, 1, 'one noise buffer for everything');
  for (const s of sources.filter((x) => x.buffer)) assert.equal(s.buffer, buffers[0]);
  for (const old of ['menu', 'day', 'night', 'eclipse', 'boss']) assert.ok(sound.themes.includes(old), `${old} is still a theme`);
  for (const old of ['Hit', 'Scattergun', 'Victory', 'Defeat', 'Ping']) assert.ok(sound.names.includes(old), `${old} is still a sound`);
});

test('campaignCues says what to play for what changed between two snapshots', () => {
  const base = {
    missionId: 'c01', phaseIndex: 1, outcome: null, checkpointPhase: 0, checkpointReady: false, unlockedRecords: ['r1'],
    objectives: [{ id: 'o1', done: false }, { id: 'o2', done: false, optional: true }, { id: 'guard', done: true }],
    beacons: [{ id: 'b1', done: false }, { id: 'b2', done: true }], cradle: { hp: 400, max: 400 }, comms: { id: 5 },
  };
  const next = (change) => ({ ...structuredClone(base), ...change });
  const cues = (change, from = base) => snd.campaignCues(from, next(change));

  assert.deepEqual(snd.campaignCues(base, structuredClone(base)), [], 'nothing changed, nothing plays');
  assert.deepEqual(snd.campaignCues(undefined, base), ['ChapterStart'], 'a campaign begins');
  assert.deepEqual(snd.campaignCues(null, base), ['ChapterStart']);
  assert.deepEqual(cues({ missionId: 'c02', phaseIndex: 0 }), ['ChapterStart'], 'another mission is a new chapter, and only that');
  for (const gone of [undefined, null]) assert.deepEqual(snd.campaignCues(base, gone), [], 'the campaign is gone');

  assert.deepEqual(cues({ phaseIndex: 2 }), ['PhaseChange']);
  assert.deepEqual(cues({ objectives: [{ id: 'o1', done: true }, { id: 'o2', done: false, optional: true }, { id: 'guard', done: true }] }), ['ObjectiveDone']);
  assert.deepEqual(cues({ objectives: [{ id: 'o1', done: false }, { id: 'o2', done: false, optional: true }, { id: 'guard', done: false }] }), [], 'a guard that falls is not a chime');
  assert.deepEqual(cues({ objectives: [{ id: 'new', done: true }] }), [], 'an objective that was not there before did not just finish');
  assert.deepEqual(cues({ beacons: [{ id: 'b1', done: true }, { id: 'b2', done: true }] }), ['BeaconLit']);
  assert.deepEqual(cues({ comms: { id: 6 } }), ['CommsBlip']);
  assert.deepEqual(cues({ comms: undefined }), [], 'a line that ends is silent');
  assert.deepEqual(cues({ comms: { id: 5, ttl: 1 } }), [], 'the same line still showing is silent');
  assert.deepEqual(cues({ unlockedRecords: ['r1', 'r2'] }), ['RecordUnlock']);
  assert.deepEqual(cues({ checkpointReady: true }), ['Checkpoint']);
  assert.deepEqual(cues({ checkpointPhase: 1 }), ['Checkpoint']);

  assert.deepEqual(cues({ cradle: { hp: 399, max: 400 } }), [], 'a scratch is silent');
  assert.deepEqual(cues({ cradle: { hp: 350, max: 400 } }, next({ cradle: { hp: 399, max: 400 } })), ['CradleHurt'], 'past a tenth of its health it sounds');
  assert.deepEqual(cues({ cradle: { hp: 330, max: 400 } }, next({ cradle: { hp: 350, max: 400 } })), [], 'more hurt inside the same tenth is silent');
  assert.deepEqual(cues({ cradle: { hp: 310, max: 400 } }, next({ cradle: { hp: 330, max: 400 } })), ['CradleHurt'], 'the next tenth sounds again');
  assert.deepEqual(cues({ cradle: { hp: 0, max: 400 } }), ['CradleHurt'], 'and all of it at once sounds once');
  assert.deepEqual(cues({ cradle: { hp: 400, max: 400 } }, next({ cradle: { hp: 200, max: 400 } })), [], 'mending is silent');

  assert.deepEqual(cues({ outcome: 'victory', phaseIndex: 2, comms: { id: 9 } }), ['CampaignVictory'], 'the end is the only thing heard');
  assert.deepEqual(cues({ outcome: 'defeat' }), ['CampaignDefeat']);
  assert.deepEqual(cues({ outcome: 'victory', comms: { id: 9 } }, next({ outcome: 'victory' })), ['CommsBlip'], 'once: not again on every later snapshot');

  for (const kind of ['lamp', 'bell']) assert.deepEqual(cues({ beacons: [{ id: 'b1', kind, done: true }] }), ['BeaconLit'], 'Book I keeps its one beacon sound');
  assert.deepEqual(cues({ cutscene: { id: 'pear_bloom' } }), [], 'and its scenes are silent');

  const thaw = { ...base, missionId: 'c13', act: 'act5_thaw', beacons: ['lamp', 'root', 'horn', 'horn', 'horn', 'coil'].map((kind, k) => ({ id: `m${k}`, kind, done: false })) };
  const inThaw = (change) => snd.campaignCues(thaw, { ...structuredClone(thaw), ...change }), light = (...on) => ({ beacons: thaw.beacons.map((b, k) => ({ ...b, done: on.includes(k) })) });
  assert.deepEqual([0, 1, 2, 5].map((k) => inThaw(light(k))), [['LampLit'], ['RootCrack'], ['BargeHorn'], ['BeaconLit']], 'a mark sounds as what it is');
  assert.deepEqual(inThaw(light(2, 3, 4)), ['HornsLevel'], 'horns held together are the Level call');
  assert.deepEqual(inThaw({ phaseIndex: 2, beacons: [] }), ['PhaseChange', 'HornsLevel'], 'also when they ended the phase between two snapshots');
  assert.deepEqual(inThaw({ phaseIndex: 0, beacons: [] }), ['PhaseChange'], 'but not when a checkpoint goes back');
  assert.deepEqual(inThaw({ ...light(1), cutscene: { id: 'pear_bloom' } }), ['RootCrack'], 'the root and the scene it opens crack once');
  for (const [id, cue] of [['c13_horn', 'BargeHorn'], ['three_lamps', 'LampLit'], ['blue_sky', 'BlueSky']]) {
    assert.deepEqual(inThaw({ cutscene: { id } }), [cue], id);
    assert.deepEqual(snd.campaignCues({ ...thaw, cutscene: { id } }, { ...thaw, cutscene: { id, ttl: 1 } }), [], `${id} sounds once`);
  }
  assert.deepEqual(inThaw({ cutscene: { id: 'c13_board' } }), [], 'a scene with no sound of its own');

  const many = cues({ phaseIndex: 2, comms: { id: 6 }, unlockedRecords: ['r1', 'r2'], objectives: [{ id: 'o2', done: true, optional: true }] });
  assert.deepEqual(many, ['PhaseChange', 'ObjectiveDone', 'RecordUnlock', 'CommsBlip'], 'several at once, in a fixed order');
  for (const cue of [...many, 'ChapterStart', 'BeaconLit', 'CradleHurt', 'Checkpoint', 'CampaignVictory', 'CampaignDefeat']) assert.ok(snd.CAMPAIGN_SOUND_NAMES.includes(cue), `${cue} is a sound`);
  assert.doesNotThrow(() => snd.campaignCues({ missionId: 'a' }, { missionId: 'a' }), 'bare snapshots');
  assert.doesNotThrow(() => snd.campaignCues({ missionId: 'a', objectives: 'x', beacons: null }, { missionId: 'a', objectives: null, beacons: 7, cradle: {}, comms: null }));
});
