// EHREP1 records simulation inputs, never snapshots or network messages.
// Tick n is the input that advances state n to state n + 1. A missing slot
// keeps its last input. A present slot supplies a complete sample ({} stops).
// Feed the same quantized samples to the original sim for bit-exact playback.
import { checkpointOf } from './campaign.js';
import { ARENA, BOSS_IDS, CORE_DEF, ENEMIES, REWIND_TICKS, RULES_VERSION, SHRINE_DEF, TEAMS, heroDef, reshape } from './sim.js';

// Version 2 adds a skipped day and a shot's aimTick to the inputs. A file that holds neither is still
// written as version 1, so an older browser can play it, and a version 1 file plays as it always did.
export const REPLAY_VERSION = 2;
export const REPLAY_SPEEDS = Object.freeze([0.5, 1, 2, 4]);
export const CAMERA_MODES = Object.freeze(['director', 'follow', 'free']);

const MAGIC = 'EHREP1';
const MARKERS = ['wave', 'boss', 'ember', 'capture', 'eclipse', 'end'];
const MAX_TICKS = 60 * 60 * 60 * 24;
const MAX_SLOTS = 64;
const MAX_MARKERS = 16384;
const MAX_FILE = 64 * 1024 * 1024;
// Reserve space for the bounded header, options, summary and a last
// complete frame, even if every metadata character needs JSON escaping.
const MAX_PAYLOAD = MAX_FILE - 2 * 1024 * 1024;
const MAX_CACHE = 24 * 1024 * 1024;
const MAX_CHECKPOINTS = 96;
const unsafe = new Set(['__proto__', 'constructor', 'prototype']);
const encoder = new TextEncoder();
const clone = value => JSON.parse(JSON.stringify(value));
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const integer = (n, min, max) => Number.isInteger(n) && n >= min && n <= max;
const bytes = s => encoder.encode(s).length;
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

function requireValid(condition, reason) {
  if (!condition) throw new Error(reason);
}

// Keep user-supplied metadata as data, including when an already-parsed file
// comes from a drag/drop handler. Limit the whole tree as well as its depth.
function metadata(value, budget = 65536) {
  function visit(v, depth) {
    requireValid(depth <= 12 && --budget >= 0, 'metadata_too_large');
    if (typeof v === 'string') {
      budget -= v.length;
      requireValid(budget >= 0, 'metadata_too_large');
      return v;
    }
    if (v === null || typeof v === 'boolean' || Number.isFinite(v)) return v;
    if (Array.isArray(v)) {
      requireValid(v.length <= budget, 'metadata_too_large');
      return v.map(item => visit(item, depth + 1));
    }
    requireValid(object(v), 'invalid_metadata');
    const copy = {};
    for (const key of Object.keys(v)) {
      if (unsafe.has(key) || v[key] === undefined) continue;
      budget -= key.length;
      copy[key] = visit(v[key], depth + 1);
    }
    return copy;
  }
  return visit(value, 0);
}

// FNV-1a over the UTF-8 JSON preceding the checksum field. This detects
// damaged files. Imported orders are independently validated below.
function checksum(json) {
  let hash = 0x811c9dc5;
  for (const byte of encoder.encode(json)) {
    hash = Math.imul(hash ^ byte, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

// Wire layout: [tick, [slot, mask, ...values], ...]. Values follow the
// bit order below. Movement and aim are fixed-point integers. Flag orders
// need only a bit, while held booleans need a value to encode releases.
const HELD = ['mx', 'my', 'aim', 'fire', 'use'];
const FLAGS = ['q', 'r', 'sprint', 'reroll', 'skipDay'];
const ORDERS = ['build', 'remove', 'pick', 'ping', 'pingPos', 'aimTick'];
const FIELDS_V1 = [...HELD, 'q', 'r', 'sprint', 'reroll', 'build', 'remove', 'pick', 'ping', 'pingPos'];
const FIELDS = [...FIELDS_V1, 'aimTick', 'skipDay']; // a bit's place is the format: add new ones at the end
const maxMask = version => (1 << (version === 1 ? FIELDS_V1 : FIELDS).length) - 1;
const idle = () => ({ mx: 0, my: 0, aim: 0, fire: false, use: false });
const identifier = v => typeof v === 'string' && /^[a-z][a-z0-9_]{0,47}$/.test(v) && !unsafe.has(v);
const coordinate = n => Number.isFinite(n) && Math.abs(n) <= 65536;
const cell = n => integer(n, -4096, 4096);

function orderValue(key, v) {
  switch (key) {
    case 'build':
    case 'remove': {
      if (!object(v) || !cell(v.cx) || !cell(v.cy)) return;
      if (key === 'remove') return { cx: v.cx, cy: v.cy };
      if (identifier(v.type)) return { type: v.type, cx: v.cx, cy: v.cy };
      return;
    }
    case 'pick':
      if (integer(v, 0, 15)) return v;
      return;
    case 'ping':
      if (identifier(v)) return v;
      return;
    case 'pingPos':
      if (object(v) && coordinate(v.x) && coordinate(v.y)) return { x: v.x, y: v.y };
      return;
    case 'aimTick':
      if (integer(v, 1, REWIND_TICKS)) return v;
  }
}

function quantize(key, input) {
  if (key === 'fire' || key === 'use') return Number(input === true);
  const v = Number.isFinite(input) ? input : 0;
  if (key === 'aim') {
    const angle = Math.abs(v) > 2 * Math.PI ? Math.atan2(Math.sin(v), Math.cos(v)) : v;
    return Math.round(angle * 10000) || 0;
  }
  return Math.round(clamp(v, -1, 1) * 1000) || 0;
}

function sample(slot, input, previous) {
  const values = [slot, 0];
  const next = {};
  let bit = 1;
  for (const key of HELD) {
    const v = quantize(key, input[key]);
    next[key] = v;
    if (previous?.[key] !== v) {
      values[1] |= bit;
      values.push(v);
    }
    bit <<= 1;
  }
  for (const key of FIELDS.slice(HELD.length)) {
    const value = FLAGS.includes(key) ? undefined : orderValue(key, input[key]);
    if (FLAGS.includes(key)) {
      if (input[key] === true) values[1] |= bit;
    } else if (value !== undefined) {
      values[1] |= bit;
      values.push(value);
    }
    bit <<= 1;
  }
  return { next, values };
}

function validateSample(row, limitMask) {
  requireValid(Array.isArray(row) && integer(row[0], 0, MAX_SLOTS - 1), 'invalid_slot');
  const mask = row[1];
  requireValid(integer(mask, 1, limitMask), 'invalid_mask');
  let index = 2;
  const copy = [row[0], mask];
  for (let i = 0; i < FIELDS.length; i++) {
    if (!(mask & (1 << i))) continue;
    const key = FIELDS[i];
    if (FLAGS.includes(key)) continue;
    const v = row[index++];
    if (HELD.includes(key)) {
      const limit = i < 2 ? 1000 : i === 2 ? 62832 : 1;
      requireValid(integer(v, i < 3 ? -limit : 0, limit), 'invalid_held');
      copy.push(v);
    } else {
      const order = orderValue(key, v);
      requireValid(order !== undefined, 'invalid_order');
      copy.push(order);
    }
  }
  requireValid(index === row.length, 'invalid_sample');
  return copy;
}

function validateDeltas(deltas, totalTicks, version) {
  requireValid(Array.isArray(deltas) && deltas.length <= totalTicks, 'invalid_deltas');
  let last = -1;
  return deltas.map(delta => {
    requireValid(Array.isArray(delta) && integer(delta.length, 2, MAX_SLOTS + 1), 'invalid_delta');
    const tick = delta[0];
    requireValid(integer(tick, last + 1, totalTicks - 1), 'invalid_tick');
    last = tick;
    const result = [tick];
    let slot = -1;
    for (let i = 1; i < delta.length; i++) {
      const row = validateSample(delta[i], maxMask(version));
      requireValid(row[0] > slot, 'invalid_slot_order');
      result.push(row);
      slot = row[0];
    }
    return result;
  });
}

function validateMarkers(markers, totalTicks) {
  requireValid(Array.isArray(markers) && markers.length <= MAX_MARKERS, 'invalid_markers');
  let last = 0;
  return markers.map(marker => {
    requireValid(object(marker) && MARKERS.includes(marker.type), 'invalid_marker');
    requireValid(integer(marker.tick, last, totalTicks), 'invalid_marker_tick');
    last = marker.tick;
    return { tick: marker.tick, type: marker.type, data: metadata(marker.data, 4096) };
  });
}

function validateBase({ version, seed, header, opts, tickRate }) {
  requireValid(integer(seed, -2147483648, 4294967295), 'invalid_seed');
  requireValid(integer(tickRate, 1, 240), 'invalid_tick_rate');
  requireValid(object(header) && object(opts), 'invalid_header');
  return {
    version,
    magic: MAGIC,
    header: metadata(header),
    seed,
    opts: metadata(opts),
    tickRate,
  };
}

function validateSummary(summary, totalTicks) {
  if (summary === null) return null;
  requireValid(object(summary) && summary.durationTicks === totalTicks, 'invalid_summary');
  requireValid(summary.winner === null || integer(summary.winner, -1, MAX_SLOTS - 1), 'invalid_winner');
  requireValid(integer(summary.wave, 0, MAX_TICKS), 'invalid_wave');
  requireValid(object(summary.stats) || Array.isArray(summary.stats), 'invalid_stats');
  return metadata(summary);
}

// Check the envelope before expanding compressed controls. Only metadata
// allows extensions. Misspelled or unexpected fields elsewhere can
// otherwise make an edited file look as if it passed the integrity check.
const FILE_KEYS = new Set([
  'version', 'magic', 'header', 'seed', 'opts', 'tickRate',
  'totalTicks', 'deltas', 'markers', 'summary', 'checksum',
]);

function readEnvelope(raw) {
  const json = typeof raw === 'string' ? raw : JSON.stringify(raw);
  requireValid(typeof json === 'string' && json.length <= MAX_FILE, 'invalid_size');
  requireValid(bytes(json) <= MAX_FILE, 'invalid_size');
  const source = JSON.parse(json);
  requireValid(object(source) && source.magic === MAGIC, 'invalid_magic');
  requireValid(integer(source.version, 1, REPLAY_VERSION), 'unsupported_version');
  requireValid(Object.keys(source).every(k => FILE_KEYS.has(k) || unsafe.has(k)), 'invalid_field');
  return source;
}

// The live simulation can consume recorder.getLastInputs() instead of
// rounding the same controls a second time. Slot copies are made only if
// requested by the host. Neither sim nor bot code can modify the archive.
function liveSamples(previous, lastDelta) {
  const inputs = [];
  for (let i = 0; i < previous.length; i++) {
    const held = previous[i];
    if (!held) continue;
    inputs[i] = {
      mx: held.mx / 1000,
      my: held.my / 1000,
      aim: held.aim / 10000,
      fire: !!held.fire,
      use: !!held.use,
    };
  }
  if (lastDelta) {
    for (let k = 1; k < lastDelta.length; k++) {
      const row = lastDelta[k];
      const orders = readSample(row, inputs);
      Object.assign(inputs[row[0]], orders);
    }
  }
  return inputs;
}

export function createReplayRecorder({
  seed = 1,
  opts = {},
  header = {},
  tickRate = 60,
  maxTicks = 60 * 60 * 60,
} = {}) {
  // The rules go in the header, where a browser from before them still takes the file.
  const base = validateBase({ version: 1, seed, header: { ...header, rules: RULES_VERSION }, opts, tickRate });
  requireValid(integer(maxTicks, 0, MAX_TICKS), 'invalid_max_ticks');
  const deltas = []; // each as its JSON text: as arrays a match takes about 15 times the memory
  const markers = [];
  const previous = [];
  let totalTicks = 0;
  let lastMarker = 0;
  let summary = null;
  let payloadBytes = 0;
  let lastDelta = null;

  function recordTick(tick, inputs = []) {
    if (summary || !integer(tick, totalTicks, maxTicks - 1)) return false;
    if (payloadBytes >= MAX_PAYLOAD) return false;
    if (!inputs || typeof inputs !== 'object') return false;
    const delta = [tick];
    for (const key of Object.keys(inputs)) {
      const slot = Number(key);
      if (!integer(slot, 0, MAX_SLOTS - 1) || String(slot) !== key) continue;
      const input = inputs[key];
      if (input == null && !previous[slot]) continue;
      const { next, values } = sample(slot, input ?? {}, previous[slot]);
      previous[slot] = next;
      if (values[1] > maxMask(1)) base.version = REPLAY_VERSION;
      if (values[1]) delta.push(values);
    }
    lastDelta = delta.length > 1 ? delta : null;
    if (lastDelta) {
      // Delta strings are identifiers drawn from the ASCII alphabet.
      const text = JSON.stringify(delta);
      payloadBytes += text.length + Number(deltas.length > 0);
      deltas.push(text);
    }
    totalTicks = tick + 1;
    return true;
  }

  function recordEvent(tick, type, data = null) {
    if (summary || !integer(tick, 0, maxTicks) || !MARKERS.includes(type)) return false;
    if (payloadBytes >= MAX_PAYLOAD) return false;
    if (markers.length >= MAX_MARKERS) return false;
    const marker = { tick, type, data: metadata(data, 4096) };
    payloadBytes += bytes(JSON.stringify(marker)) + Number(markers.length > 0);
    markers.push(marker);
    lastMarker = Math.max(lastMarker, tick);
    return true;
  }

  /** The file, joined from the deltas as they are kept: the server never has to turn a whole match back into arrays. */
  function toText() {
    const head = JSON.stringify({ ...base, totalTicks: Math.max(totalTicks, lastMarker) });
    const tail = JSON.stringify({ markers: markers.slice().sort((a, b) => a.tick - b.tick), summary });
    const body = `${head.slice(0, -1)},"deltas":[${deltas.join(',')}],${tail.slice(1)}`;
    return `${body.slice(0, -1)},"checksum":"${checksum(body)}"}`;
  }
  const toObject = () => JSON.parse(toText());

  /** Close the recording with its summary. */
  function seal({ durationTicks, winner = null, wave = 0, stats = {} } = {}) {
    if (summary) return;
    const duration = integer(durationTicks, 0, maxTicks) ? durationTicks : 0;
    const end = Math.max(totalTicks, duration, lastMarker);
    const result = validateSummary({ durationTicks: end, winner, wave, stats }, end);
    totalTicks = end;
    summary = result;
  }

  function finalize(result) {
    seal(result);
    return toObject();
  }

  function sizeEstimate() {
    const envelope = {
      ...base,
      totalTicks: Math.max(totalTicks, lastMarker),
      deltas: [],
      markers: [],
      summary,
      checksum: '00000000',
    };
    return payloadBytes + bytes(JSON.stringify(envelope));
  }

  return {
    recordTick,
    recordEvent,
    seal,
    finalize,
    getLastInputs: () => liveSamples(previous, lastDelta),
    tickCount: () => totalTicks,
    sizeEstimate,
    toObject,
    toText,
  };
}

export function exportReplay(rec) {
  return typeof rec?.toText === 'function' ? rec.toText() : JSON.stringify(rec);
}

export function parseReplay(raw) {
  try {
    const source = readEnvelope(raw);
    const { totalTicks, summary } = source;
    requireValid(integer(totalTicks, 0, MAX_TICKS), 'invalid_duration');
    requireValid(typeof source.checksum === 'string' && /^[a-f0-9]{8}$/.test(source.checksum), 'invalid_checksum');
    const body = {
      ...validateBase(source),
      totalTicks,
      deltas: validateDeltas(source.deltas, totalTicks, source.version),
      markers: validateMarkers(source.markers, totalTicks),
      summary: validateSummary(summary, totalTicks),
    };
    const actual = checksum(JSON.stringify(body));
    requireValid(actual === source.checksum, 'checksum_mismatch');
    return { ok: true, replay: { ...body, checksum: actual } };
  } catch (error) {
    return { ok: false, error: error instanceof SyntaxError ? 'invalid_json' : error?.message || 'invalid_replay' };
  }
}

// A cursor points at the next delta yet to be consumed. Never put orders
// in held: seeking past a build must not cause a second build.
function readSample(row, held) {
  const [slot, mask] = row;
  const input = held[slot] ??= idle();
  const orders = {};
  let index = 2;
  for (let i = 0; i < FIELDS.length; i++) {
    if (!(mask & (1 << i))) continue;
    const key = FIELDS[i];
    if (i < HELD.length) {
      const v = row[index++];
      input[key] = i < 2 ? v / 1000 : i === 2 ? v / 10000 : !!v;
    } else if (FLAGS.includes(key)) {
      orders[key] = true;
    } else {
      const v = row[index++];
      orders[key] = object(v) ? { ...v } : v;
    }
  }
  return orders;
}

function inputsAt(deltas, cursor, tick) {
  const { held } = cursor;
  const orders = [];
  while (cursor.index < deltas.length && deltas[cursor.index][0] <= tick) {
    const delta = deltas[cursor.index++];
    for (let i = 1; i < delta.length; i++) {
      const row = delta[i];
      const instant = readSample(row, held);
      if (delta[0] === tick) orders[row[0]] = instant;
    }
  }
  // JSON checkpoints turn sparse holes into nulls. Recreate the same
  // sparse array regardless of whether this read follows a cache hit.
  const inputs = [];
  for (let i = 0; i < held.length; i++) {
    if (held[i]) inputs[i] = { ...held[i], ...orders[i] };
  }
  return inputs;
}

const distance = (a, b) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
const positioned = o => Number.isFinite(o?.x) && Number.isFinite(o?.y);
const active = o => positioned(o) && !o.dead && o.alive !== false && !(o.hp <= 0);
const target = (o, reason) => ({ x: o.x, y: o.y, reason });

function directorFocus(state = {}) {
  const center = positioned(state.arena) ? state.arena : ARENA;
  const heroes = (state.heroes ?? []).filter(active);
  const enemies = (state.enemies ?? []).filter(active);
  let best = null;
  let score = -Infinity;

  function consider(o, reason, weight) {
    if (!positioned(o) || weight < score) return;
    if (weight === score) {
      const diff = distance(o, center) - distance(best, center);
      if (diff > 0 || (!diff && (o.x > best.x || (o.x === best.x && o.y >= best.y)))) return;
    }
    best = target(o, reason);
    score = weight;
  }

  for (const e of enemies) {
    if (!(e.boss || BOSS_IDS.includes(e.type))) continue;
    if (e.slamming || e.slam === true || (Number.isFinite(e.slam) && e.slam >= 0 && e.slam <= 1)) {
      consider(e, 'boss', 1);
    }
  }
  for (const fx of state.fx ?? []) {
    if (fx.kind === 'ring' && fx.team === -1) consider(fx, 'boss', 2);
  }
  if (best) return best;

  function contest(o, reason, radius) {
    if (!positioned(o)) return;
    const nearby = heroes.filter(h => distance(h, o) <= radius ** 2);
    if (o.contested || new Set(nearby.map(h => h.team)).size > 1) {
      consider(o, reason, nearby.length);
    }
  }
  contest(state.core, 'core', CORE_DEF.radius);
  contest(state.shrine, 'shrine', SHRINE_DEF.radius);
  if (best) return best;
  if (state.march) return target(state.march, 'cradle'); // the one Ember of a March, by day and by night

  for (const [team, t] of (state.teams ?? []).entries()) {
    const ember = t.ember;
    if (t.alive === false || !active(ember)) continue;
    const raids = heroes.filter(h => h.team !== team && distance(h, ember) <= 320 ** 2);
    const fraction = ember.hp / ember.max;
    if (raids.length) consider(ember, 'raid', 100 + raids.length - (fraction || 0));
    else if (fraction <= 0.35 && (ember.hit || enemies.some(e => distance(e, ember) <= 280 ** 2))) {
      consider(ember, 'ember', 1 - fraction);
    }
  }
  if (best) return best;

  for (const h of heroes) {
    let nearby = 0;
    for (const e of enemies) {
      if (distance(h, e) < 300 ** 2) nearby += BOSS_IDS.includes(e.type) ? 4 : 1;
    }
    for (const other of heroes) {
      if (other.team !== h.team && distance(h, other) < 300 ** 2) nearby += 2;
    }
    if (nearby) consider(h, 'battle', nearby);
  }
  for (const shot of state.shots ?? []) consider(shot, 'battle', 0);
  if (best) return best;
  for (const t of state.teams ?? []) if (t.alive !== false && active(t.ember)) consider(t.ember, 'ember', 1 - t.ember.hp / t.ember.max || 0); // a quiet moment: an Ember, the worst off, rather than empty ground
  return best ?? target(center, 'center');
}

export function createReplayPlayer(replay, {
  createGameFn,
  stepFn,
  checkpointEvery = 600,
} = {}) {
  const parsed = parseReplay(replay);
  requireValid(parsed.ok, parsed.error);
  requireValid(typeof createGameFn === 'function' && typeof stepFn === 'function', 'missing_sim');
  requireValid(integer(checkpointEvery, 1, MAX_TICKS), 'invalid_checkpoint_interval');
  const { seed, opts, tickRate, totalTicks, deltas, markers } = parsed.replay;
  const cache = new Map();
  const missions = new Map(); // tick -> the mission's own checkpoint there, for a Retry checkpoint after it
  let cacheBytes = 0;
  let hits = 0;
  let simulatedTicks = 0;
  let playing = false;
  let speed = 1;
  let fraction = 0;
  let tick = 0;
  let cursor = { index: 0, held: [] };
  let state = createGameFn(seed, clone(opts));

  /** Keep the world at tick n for later seeks. When full, the one that leaves the smallest gap goes, so the rest still span the match. */
  function checkpoint(n, state, cursor) {
    if (n % checkpointEvery !== 0 || cache.has(n)) return;
    // Serialized storage protects checkpoints against in-place sim changes,
    // and lets us bound their cost even for unusually large late waves.
    const json = JSON.stringify({ state, cursor });
    const size = json.length * 2;
    if (size > MAX_CACHE) return;
    while (cacheBytes + size > MAX_CACHE || cache.size >= MAX_CHECKPOINTS) {
      const kept = [...cache.keys()].sort((a, b) => a - b);
      const gap = i => (kept[i + 1] ?? totalTicks) - (kept[i - 1] ?? 0);
      const spare = kept[kept.reduce((best, _, i) => gap(i) < gap(best) ? i : best, 0)];
      cacheBytes -= cache.get(spare).length * 2;
      cache.delete(spare);
      missions.delete(spare);
    }
    cache.set(n, json);
    missions.set(n, checkpointOf(state));
    cacheBytes += size;
  }

  function closest(goal) {
    let found = 0;
    for (const n of cache.keys()) {
      if (n <= goal && n > found) found = n;
    }
    return found;
  }

  function restore(n) {
    if (n === 0) {
      state = createGameFn(seed, clone(opts));
      cursor = { index: 0, held: [] };
    } else {
      ({ state, cursor } = JSON.parse(cache.get(n)));
      state = reshape(state);
      if (missions.get(n)) checkpointOf(state, missions.get(n));
      hits++;
    }
    tick = n;
  }

  function runTo(goal) {
    if (goal < tick || goal - tick > 1) {
      const n = closest(goal);
      if (goal < tick || n > tick) restore(n);
    }
    while (tick < goal) {
      const inputs = inputsAt(deltas, cursor, tick);
      const next = stepFn(state, inputs, 1 / tickRate);
      if (object(next)) state = next;
      simulatedTicks++;
      tick++;
      checkpoint(tick, state, cursor);
    }
    if (tick >= totalTicks) {
      fraction = 0;
      playing = false;
    }
    return state;
  }

  function seek(to) {
    if (!Number.isFinite(to)) return state;
    fraction = 0;
    return runTo(clamp(Math.floor(to), 0, totalTicks));
  }

  function stepFrame(deltaTicks = 1) {
    return Number.isFinite(deltaTicks) ? seek(tick + Math.trunc(deltaTicks)) : state;
  }

  // realDt is elapsed time in seconds supplied by the caller.
  function advance(realDt) {
    if (!playing || !Number.isFinite(realDt) || realDt <= 0) return state;
    fraction += realDt * speed * tickRate;
    const whole = Math.floor(fraction + 1e-9);
    if (whole > 0) {
      fraction = Math.max(0, fraction - whole);
      runTo(Math.min(tick + whole, totalTicks));
    }
    return state;
  }

  function getInputsAt(n) {
    if (!integer(n, 0, totalTicks - 1)) return [];
    const at = closest(n);
    const from = tick <= n && tick >= at ? clone(cursor)
      : at ? JSON.parse(cache.get(at)).cursor : { index: 0, held: [] };
    return inputsAt(deltas, from, n);
  }

  function cameraTarget(world = state, mode = 'director', slot = 0) {
    if (mode === 'free') return null;
    const hero = world.heroes?.[slot];
    if (mode === 'follow' && positioned(hero)) return target(hero, 'follow');
    return directorFocus(world);
  }

  function play() {
    playing = tick < totalTicks;
    return playing;
  }

  function pause() {
    playing = false;
    return playing;
  }

  function reset() {
    pause();
    fraction = 0;
    restore(0);
    return state;
  }

  function stats() {
    return {
      tick,
      totalTicks,
      tickRate,
      speed,
      playing,
      checkpoints: cache.size,
      checkpointBytes: cacheBytes,
      checkpointHits: hits,
      simulatedTicks,
      deltaCount: deltas.length,
    };
  }

  return {
    play,
    pause,
    toggle: () => playing ? pause() : play(),
    isPlaying: () => playing,
    setSpeed(mult) {
      if (REPLAY_SPEEDS.includes(mult)) speed = mult;
      return speed;
    },
    getSpeed: () => speed,
    seek,
    stepFrame,
    advance,
    getState: () => state,
    getTick: () => tick,
    getTotalTicks: () => totalTicks,
    getProgress: () => totalTicks ? tick / totalTicks : 0,
    getMarkers: () => clone(markers),
    getInputsAt,
    findHighlights: () => findHighlights(parsed.replay, { createGameFn, stepFn, visit: checkpoint }), // its walk fills the checkpoints, so a jump to a highlight is quick
    directorFocus: (world = state) => directorFocus(world),
    cameraTarget,
    reset,
    stats,
  };
}

// The library is a single, newest-first document. A failed write must
// leave the previous document (including any would-be evictions) intact.
export function createReplayLibrary(storage = null, {
  key = 'emberhold-replays-v1',
  maxReplays = 12,
  maxBytes = 1500000,
} = {}) {
  let entries = [];
  const capacity = integer(maxReplays, 1, 1000) ? maxReplays : 12;
  const budget = integer(maxBytes, 1, MAX_FILE) ? maxBytes : 1500000;

  function nameOf(name, fallback) {
    return typeof name === 'string' && name.trim() ? name.trim().slice(0, 96) : fallback;
  }

  function load() {
    try {
      const json = storage?.getItem(key);
      if (!json || json.length > budget || bytes(json) > budget) return;
      const records = JSON.parse(json);
      if (!Array.isArray(records)) return;
      for (const row of records) {
        if (entries.length >= capacity) break;
        if (!object(row) || typeof row.id !== 'string' || row.id.length > 64) continue;
        if (entries.some(e => e.id === row.id)) continue;
        const result = parseReplay(row.replay);
        if (!result.ok) continue;
        try {
          const meta = object(row.meta) ? metadata(row.meta, 2048) : {};
          entries.push({
            id: row.id,
            name: nameOf(row.name, 'Replay'),
            meta,
            replay: result.replay,
          });
        } catch {
          // One damaged label cannot hide the other matches.
        }
      }
    } catch {
      entries = [];
    }
  }
  load();

  function commit(next, json) {
    try {
      if (storage) {
        if (!next.length && storage.removeItem) storage.removeItem(key);
        else storage.setItem(key, json);
      }
      entries = next;
      return true;
    } catch {
      return false;
    }
  }

  function save(rawOrRec, meta = {}) {
    try {
      const raw = typeof rawOrRec?.toObject === 'function' ? rawOrRec.toObject() : rawOrRec;
      const result = parseReplay(raw);
      if (!result.ok) return result;
      const { replay } = result;
      const details = metadata(meta, 2048);
      if (!object(details)) return { ok: false, error: 'invalid_metadata' };
      const name = nameOf(details.name, nameOf(replay.header.name, 'Replay'));
      delete details.name;
      let id = replay.checksum;
      let suffix = 0;
      while (entries.some(row => row.id === id)) id = replay.checksum + '-' + (++suffix);
      const row = { id, name, meta: details, replay };
      const next = [row, ...entries.slice(0, capacity - 1)];
      let json = JSON.stringify(next);
      while (bytes(json) > budget && next.length > 1) {
        next.pop();
        json = JSON.stringify(next);
      }
      if (bytes(json) > budget) return { ok: false, error: 'too_large' };
      if (!commit(next, json)) return { ok: false, error: 'storage_full' };
      return { ok: true, id };
    } catch {
      return { ok: false, error: 'invalid_replay' };
    }
  }

  function list() {
    return entries.map(({ id, name, meta, replay }) => ({
      id,
      name,
      meta: clone(meta),
      seed: replay.seed,
      tickRate: replay.tickRate,
      totalTicks: replay.totalTicks,
      duration: replay.totalTicks / replay.tickRate,
      header: clone(replay.header),
      summary: clone(replay.summary),
      size: bytes(JSON.stringify(replay)),
    }));
  }

  function get(id) {
    const row = entries.find(entry => entry.id === id);
    return row ? clone(row.replay) : null;
  }

  function remove(id) {
    const next = entries.filter(row => row.id !== id);
    return next.length < entries.length && commit(next, JSON.stringify(next));
  }

  function rename(id, name) {
    const label = nameOf(name, '');
    if (!label || !entries.some(row => row.id === id)) return false;
    const next = entries.map(row => row.id === id ? { ...row, name: label } : row);
    const json = JSON.stringify(next);
    return bytes(json) <= budget && commit(next, json);
  }

  return {
    list,
    get,
    save,
    remove,
    rename,
    clear: () => commit([], '[]'),
  };
}

/** Pass ticks and a tick rate, or seconds alone. */
export function formatReplayTime(ticks, tickRate = 1) {
  const seconds = Number.isFinite(ticks) && tickRate > 0 ? Math.max(0, Math.floor(ticks / tickRate)) : 0;
  const hours = Math.floor(seconds / 3600);
  const pad = n => String(n).padStart(2, '0');
  const minutes = pad(Math.floor(seconds / 60) % 60);
  return (hours ? hours + ':' : '') + minutes + ':' + pad(seconds % 60);
}

export function replayTimelineSummary(replay) {
  const { totalTicks, tickRate, markers, deltas, summary } = replay;
  const counts = Object.fromEntries(MARKERS.map(type => [type, 0]));
  const waves = [];
  const chapters = [];
  let chapter = null;
  for (const marker of markers) {
    counts[marker.type]++;
    if (marker.type === 'wave' || !chapter) {
      // Pre-wave markers belong to the opening chapter. A wave at tick
      // zero starts the first chapter directly, with no empty prologue.
      if (chapter) chapter.endTick = marker.tick;
      chapter = {
        startTick: marker.type === 'wave' ? marker.tick : 0,
        endTick: totalTicks,
        wave: marker.type === 'wave' ? waves.length + 1 : 0,
        bosses: [],
        captures: [],
        fallen: [],
        eclipse: null,
      };
      chapters.push(chapter);
    }
    switch (marker.type) {
      case 'boss':
        chapter.bosses.push(marker.tick);
        break;
      case 'capture':
        chapter.captures.push(marker.tick);
        break;
      case 'ember':
        chapter.fallen.push(marker.tick);
        break;
      case 'eclipse':
        chapter.eclipse = marker.data?.kind ?? marker.data?.eclipse ?? marker.data;
        break;
    }
    if (marker.type !== 'wave') continue;
    const { tick, data } = marker;
    chapter.wave = data?.wave ?? (typeof data === 'number' ? data : waves.length + 1);
    waves.push({
      tick,
      wave: chapter.wave,
      time: formatReplayTime(tick, tickRate),
      progress: totalTicks ? tick / totalTicks : 0,
    });
  }
  for (const part of chapters) {
    part.duration = (part.endTick - part.startTick) / tickRate;
    part.time = formatReplayTime(part.startTick, tickRate);
  }
  return {
    totalTicks,
    tickRate,
    duration: totalTicks / tickRate,
    time: formatReplayTime(totalTicks, tickRate),
    markerCount: markers.length,
    counts,
    waves,
    chapters,
    deltaCount: deltas.length,
    winner: summary?.winner ?? null,
    wave: summary?.wave ?? waves.at(-1)?.wave ?? 0,
  };
}

// Integrate held spans directly from the changes. Even a very long idle
// stretch contributes one subtraction, with no need to run the simulation.
export function computeInputStats(replay, slot = null) {
  const held = [];
  const bySlot = {};
  const last = [];
  const pressed = {}; // the tick each slot last gave each bare order
  function blank() {
    return {
      changes: 0,
      movingTicks: 0,
      fireTicks: 0,
      useTicks: 0,
      actions: 0,
      ...Object.fromEntries([...FLAGS, ...ORDERS].map(key => [key, 0])),
    };
  }

  function accumulate(i, tick) {
    const input = held[i];
    if (input) {
      const duration = tick - last[i];
      if (input.mx || input.my) bySlot[i].movingTicks += duration;
      if (input.fire) bySlot[i].fireTicks += duration;
      if (input.use) bySlot[i].useTicks += duration;
    }
    last[i] = tick;
  }

  for (const delta of replay.deltas) {
    for (let k = 1; k < delta.length; k++) {
      const row = delta[k];
      const i = row[0];
      if (slot !== null && i !== slot) continue;
      const stats = bySlot[i] ??= blank();
      accumulate(i, delta[0]);
      const orders = readSample(row, held);
      stats.changes++;
      for (const key of Object.keys(orders)) {
        if (FLAGS.includes(key)) { // a bot holds Q or R down tick after tick: one press
          const before = (pressed[i] ??= {})[key];
          pressed[i][key] = delta[0];
          if (before === delta[0] - 1) continue;
        }
        stats[key]++;
        if (key !== 'pingPos' && key !== 'aimTick') stats.actions++; // each is part of another order
      }
    }
  }
  const total = blank();
  for (const [i, stats] of Object.entries(bySlot)) {
    accumulate(i, replay.totalTicks);
    for (const key of Object.keys(total)) total[key] += stats[key];
  }
  return slot === null ? { ...total, bySlot } : total;
}

const HIGHLIGHTS = 12;
export const HIGHLIGHT_CLIP = { before: 5, after: 3 }; // seconds of play either side of a moment
const LOW_EMBER = 0.15;
const STREAK = { kills: 3, seconds: 4 };

/**
 * Watches a match one tick at a time and notes its moments, each with a score. Call it with the world after every
 * step; `moments` holds what it has found.
 */
function createMomentWatcher(world, tickRate) {
  const moments = [];
  const note = (score, tick, kind, label, team, slot = null) => moments.push({ score, tick, kind, label, team, slot });
  const heroName = h => `${TEAMS[h.team].name} ${heroDef(h).name}`;
  const downed = h => h.stats.kills + h.stats.pvp;
  const hearts = world.teams.map(T => ({ alive: T.alive, hp: T.ember.hp, low: null, standing: 5, stand: null }));
  const hands = world.heroes.map(h => ({ kills: h.stats.kills, pvp: h.stats.pvp, recent: [], best: null }));
  let phase = world.phase, bosses = [], core = null;

  /** A run of kills is noted once, at its height, when it dies out. */
  function streaks(s, tick, over) {
    s.heroes.forEach((h, i) => {
      const hand = hands[i], rivals = h.stats.pvp - hand.pvp, fresh = downed(h) - hand.kills - hand.pvp;
      for (let n = 0; n < fresh; n++) hand.recent.push({ tick, rival: n < rivals });
      [hand.kills, hand.pvp] = [h.stats.kills, h.stats.pvp];
      while (hand.recent.length && tick - hand.recent[0].tick > STREAK.seconds * tickRate) hand.recent.shift();
      const n = hand.recent.length;
      if (fresh && n >= STREAK.kills) {
        const down = hand.recent.filter(k => k.rival).length;
        // A rival hero is worth far more than the night's small fry, which fall by the dozen.
        const score = Math.min(95, down * 28 + (n - down) * 2);
        if (!hand.best || score > hand.best.score) hand.best = { score, tick, n, down };
      }
      if (hand.best && (n < STREAK.kills || over)) {
        const { score, tick: at, n: most, down } = hand.best;
        note(score, at, 'streak', `${heroName(h)}: ${most} kills in ${STREAK.seconds} s${down ? `, ${down} of them heroes` : ''}`, h.team, i);
        hand.best = null;
      }
    });
  }

  /** An Ember that falls, one brought low that is still there when the day or night turns, and a hero left alone who lives. */
  function teams(s, tick, turned) {
    s.teams.forEach((T, k) => {
      const E = hearts[k], up = s.heroes.filter(h => h.team === k && h.alive), share = T.ember.hp / T.ember.max;
      if (E.alive && !T.alive) note(100, tick, 'ember', `${TEAMS[k].name} Ember fell`, k);
      if (T.alive && share < LOW_EMBER && T.ember.hp < E.hp && !(E.low?.share <= share)) E.low = { tick, share };
      if (E.low && turned) {
        if (T.alive) note(60 + 30 * (1 - E.low.share / LOW_EMBER), E.low.tick, 'save', `${TEAMS[k].name} Ember saved at ${Math.max(1, Math.round(E.low.share * 100))}%`, k);
        E.low = null;
      }
      if (s.phase === 'night' && up.length === 1 && E.standing > 1) E.stand = { tick, h: up[0] };
      else if (E.stand && (up.length !== 1 || turned)) {
        const { h, tick: from } = E.stand, seconds = (tick - from) / tickRate;
        if (h.alive && seconds >= 1) note(40 + Math.min(40, seconds * 2), tick, 'stand', `${heroName(h)} stood alone for ${Math.round(seconds)} s`, k, h.i);
        E.stand = null;
      }
      Object.assign(E, { alive: T.alive, hp: T.ember.hp, standing: up.length });
    });
  }

  function tyrants(s, tick, before) {
    for (const e of bosses) {
      if (!e.dead) continue;
      const h = s.heroes.find((o, i) => downed(o) > before[i]);
      note(80, tick, 'boss', `${ENEMIES[e.type].name} fell${h ? ` to ${heroName(h)}` : ''}`, h?.team ?? e.team, h?.i ?? null);
    }
    bosses = s.enemies.filter(e => ENEMIES[e.type].boss && !e.mini && !e.mirage && !e.dead);
  }

  /** A Core one team was filling and another took whole. One cut short by the dusk is not taken. */
  function cores(s, tick) {
    if (core && !s.core && s.phase === 'day') {
      const taker = s.teams.findIndex((T, k) => T.coreBuff && !core.buffs[k]);
      const [peak, rival] = core.most.reduce((top, prog, k) => k !== taker && prog > top[0] ? [prog, k] : top, [0, -1]);
      const share = peak / CORE_DEF.captureTime;
      if (taker >= 0 && share >= 0.25) note(45 + share * 35, tick, 'steal', `${TEAMS[taker].name} took the Core from ${TEAMS[rival].name}`, taker);
    }
    if (!s.core) return void (core = null);
    core ??= { most: s.teams.map(() => 0), buffs: [] };
    core.buffs = s.teams.map(T => T.coreBuff);
    if (s.core.team >= 0) core.most[s.core.team] = Math.max(core.most[s.core.team], s.core.prog);
  }

  return {
    moments,
    see(s, tick, last) {
      const turned = s.phase !== phase || last;
      tyrants(s, tick, hands.map(hand => hand.kills + hand.pvp));
      cores(s, tick);
      teams(s, tick, turned);
      streaks(s, tick, last);
      phase = s.phase;
    },
  };
}

/**
 * Plays a replay through once and picks its best moments: up to twelve bookmarks { tick, kind, label, team, slot } in
 * time order, far enough apart that no two clips overlap. A generator, so that a long match does not freeze the page:
 * each next() runs a few ticks and gives the share done, and the last returns the list. `visit` is shown the world on the way.
 */
export function* findHighlights(replay, { createGameFn, stepFn, visit = () => {}, slice = 10 }) {
  const { seed, opts, tickRate, totalTicks, deltas } = replay;
  const cursor = { index: 0, held: [] };
  let world = createGameFn(seed, clone(opts));
  const watcher = createMomentWatcher(world, tickRate);
  for (let tick = 1; tick <= totalTicks; tick++) {
    const next = stepFn(world, inputsAt(deltas, cursor, tick - 1), 1 / tickRate);
    if (object(next)) world = next;
    watcher.see(world, tick, tick === totalTicks);
    visit(tick, world, cursor);
    if (tick % slice === 0) yield tick / totalTicks;
  }
  const picked = [];
  for (const m of watcher.moments.sort((a, b) => b.score - a.score || a.tick - b.tick)) {
    if (picked.length >= HIGHLIGHTS) break;
    if (picked.every(p => Math.abs(p.tick - m.tick) >= (HIGHLIGHT_CLIP.before + HIGHLIGHT_CLIP.after) * tickRate)) picked.push(m);
  }
  return picked.sort((a, b) => a.tick - b.tick).map(({ score, ...bookmark }) => bookmark);
}

/** Jumps a player between highlights. While it is watching, `step` (called after each advance) moves on when a clip ends. */
export function createHighlightReel(player, tickRate) {
  let clips = [];
  let at = -1; // the clip being watched
  const start = i => {
    player.seek(clips[i].start);
    player.play();
  };
  const stop = () => { at = -1; };
  return {
    load(highlights) {
      clips = highlights.map(h => ({ start: Math.max(0, h.tick - HIGHLIGHT_CLIP.before * tickRate), end: Math.min(player.getTotalTicks(), h.tick + HIGHLIGHT_CLIP.after * tickRate) }));
    },
    /** To the start of the clip after this moment, or round to the first. */
    next() {
      if (!clips.length) return;
      const i = Math.max(0, clips.findIndex(c => c.start > player.getTick()));
      if (at >= 0) at = i;
      start(i);
    },
    watch(on) {
      if (!on || !clips.length) return stop();
      start(at = 0);
    },
    step() {
      if (at < 0 || player.getTick() < clips[at].end) return;
      if (at + 1 < clips.length) return start(++at);
      stop();
      player.pause();
    },
    stop,
    watching: () => at >= 0,
  };
}
