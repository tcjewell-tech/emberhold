// Shared lobby rules, portable profiles and in-memory leaderboards. Room records
// are private to the server. Send summarizeRoom(room) across the wire instead.

export const MUTATOR_DEFAULTS = Object.freeze({
  teams: 3,
  startScrap: null, // not chosen: the match sets it, by its Stake
  dayLength: null,
  pvp: true,
  botDifficulty: 'standard',
  map: 'glacier',
  endless: false,
  citadel: false,
  march: false,
  stake: 0,
  daily: '',
  seed: null,
  lagComp: true,
  maxPlayers: 15,
  draftPick: false, // a map vote, bans and picks before each of the room's matches (draft.js)
});

export const BOT_DIFFICULTIES = Object.freeze({
  casual: Object.freeze({ name: 'Casual', aimSpread: 1.35, reaction: 0.72, spend: 0.85, macro: 0.75 }),
  standard: Object.freeze({ name: 'Standard', aimSpread: 1, reaction: 1, spend: 1, macro: 1 }),
  veteran: Object.freeze({ name: 'Veteran', aimSpread: 0.75, reaction: 1.2, spend: 1.15, macro: 1.25 }),
});

const MAPS = ['glacier', 'ruin', 'caldera', 'spire', 'marches', 'barge', 'hearthvein'];
const TEAM_SIZE = 5;
const MAX_INT = Number.MAX_SAFE_INTEGER;
const unsafeKey = key => key === '__proto__' || key === 'prototype' || key === 'constructor';
const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const own = (obj, key) => isRecord(obj) && Object.hasOwn(obj, key) ? obj[key] : undefined;

function integer(value, min, max, fallback = min) {
  return Number.isFinite(value) ? Math.max(min, Math.min(max, Math.trunc(value))) : fallback;
}

function flag(value, fallback) {
  return typeof value === 'boolean' ? value : fallback;
}

// Keep display text on one line and strip directional overrides. Slice by code
// point so truncation never splits an emoji into two surrogate halves.
export function label(value, limit) {
  if (typeof value !== 'string') return '';
  const clean = value.slice(0, limit * 4).replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g, ' ');
  return Array.from(clean.trim().replace(/\s+/g, ' ')).slice(0, limit).join('').trim();
}

function identifier(value) {
  return typeof value === 'string' && /^[a-zA-Z0-9_-]{1,64}$/.test(value)
    && !unsafeKey(value) && !Object.hasOwn(Object.prototype, value) ? value : '';
}

function calendarDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return '';
  const [year, month, day] = value.split('-').map(Number);
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const days = [0, 31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return year > 0 && day > 0 && day <= days[month] ? value : '';
}

/** Only own, known fields cross the boundary. A single team always plays Citadel. */
export function sanitizeMutators(raw) {
  const d = MUTATOR_DEFAULTS;
  const read = key => own(raw, key);
  const teams = [1, 2, 3].includes(read('teams')) ? read('teams') : d.teams;
  const citadel = teams === 1 || read('citadel') === true;
  const march = read('march') === true; // a March ends on its own terms, so it is never endless nor the day's run
  const difficulty = read('botDifficulty');
  return {
    teams: citadel ? 1 : teams,
    startScrap: integer(read('startScrap'), 0, 500, d.startScrap),
    dayLength: integer(read('dayLength'), 15, 120, d.dayLength),
    pvp: flag(read('pvp'), d.pvp),
    botDifficulty: typeof difficulty === 'string' && Object.hasOwn(BOT_DIFFICULTIES, difficulty)
      ? difficulty : d.botDifficulty,
    map: MAPS.includes(read('map')) ? read('map') : d.map,
    endless: !citadel && !march && read('endless') === true,
    citadel,
    march,
    stake: integer(read('stake'), 0, 5),
    daily: march ? '' : calendarDate(read('daily')),
    seed: Number.isSafeInteger(read('seed')) ? read('seed') : null,
    lagComp: flag(read('lagComp'), d.lagComp),
    maxPlayers: integer(read('maxPlayers'), 1, 15, d.maxPlayers),
    draftPick: flag(read('draftPick'), d.draftPick),
  };
}

/** A compact patch containing just the settings different from the baseline. */
export function diffMutators(raw, baseline = MUTATOR_DEFAULTS) {
  const current = sanitizeMutators(raw);
  const previous = sanitizeMutators(baseline);
  const diff = {};
  for (const key of Object.keys(current)) {
    if (current[key] !== previous[key]) diff[key] = current[key];
  }
  return diff;
}

function patchedMutators(current, patch) {
  const next = { ...current };
  for (const key of Object.keys(next)) {
    const value = own(patch, key);
    if (value !== undefined) next[key] = value;
  }
  // Switching from Citadel via one control must also undo its implied fields.
  if (current.citadel) {
    if ([2, 3].includes(own(patch, 'teams')) && own(patch, 'citadel') !== true) next.citadel = false;
    if (own(patch, 'citadel') === false && own(patch, 'teams') === undefined) next.teams = 3;
    if (own(patch, 'endless') === true && own(patch, 'citadel') === undefined && own(patch, 'teams') !== 1) {
      next.citadel = false;
      if (next.teams === 1) next.teams = 3;
    }
  }
  if (own(patch, 'endless') === true && own(patch, 'march') !== true) next.march = false; // the last box ticked wins
  return sanitizeMutators(next);
}

// ---- Rooms ---------------------------------------------------------------

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const CODE_SPACE = ALPHABET.length ** 4;
const MAX_PASSCODE = 64;
const validKey = key => typeof key === 'string' && key.length <= 64 && key.trim().length > 0;

export function formatRoomCode(value) {
  if (typeof value !== 'string' || value.length > 32) return '';
  const code = value.trim();
  return /^[a-zA-Z0-9]{4}$/.test(code) ? code.toUpperCase() : '';
}

export function validateCode(value) {
  const code = formatRoomCode(value);
  return code === 'MAIN' || (code.length === 4 && [...code].every(ch => ALPHABET.includes(ch)));
}

export function validateRoomName(value) {
  const name = label(value, 40);
  return !!name && name === value.trim();
}

function codeFromIndex(index) {
  let code = '';
  for (let i = 0; i < 4; i++) {
    code = ALPHABET[index % ALPHABET.length] + code;
    index = Math.floor(index / ALPHABET.length);
  }
  return code;
}

function randomFraction() {
  return globalThis.crypto.getRandomValues(new Uint32Array(1))[0] / 4294967296;
}

// A reproducible room sequence for local sessions. Game seeds in mutators are
// independent of room codes, so the same Daily Run can have many rooms.
function seededRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

// Always compare the full fixed width, including length. JS runtimes do not
// guarantee timing at machine level. Never truncate an oversized credential.
function matchesPasscode(expected, candidate) {
  if (typeof candidate !== 'string' || candidate.length > MAX_PASSCODE) return false;
  let difference = expected.length ^ candidate.length;
  for (let i = 0; i < MAX_PASSCODE; i++) {
    difference |= expected.charCodeAt(i) ^ candidate.charCodeAt(i);
  }
  return difference === 0;
}

const seatCount = mutators => mutators.teams * TEAM_SIZE;
const capacity = mutators => Math.min(mutators.maxPlayers, seatCount(mutators));
// Places taken: the members, and those whose line dropped and who may be back.
const headcount = room => new Set([...room.members.keys(), ...room.away.keys()]).size;

/** Public, detached data only. Even gameRef may contain connection secrets. */
export function summarizeRoom(room) {
  return {
    code: room.code,
    name: room.name,
    public: room.public,
    locked: !!room.passcode,
    status: room.status,
    players: headcount(room),
    maxPlayers: capacity(room.mutators),
    createdAt: room.createdAt,
    lastActiveAt: room.lastActiveAt,
    mutators: sanitizeMutators(room.mutators),
    ...(isRecord(room.campaign) && { campaign: campaignTag(room.campaign) }),
  };
}

// What a room list may say of a campaign room: the mission it is on. The server sets it; other rooms carry nothing.
function campaignTag(raw) {
  return { missionId: identifier(raw.missionId), act: identifier(raw.act), title: label(raw.title, 40), difficulty: identifier(raw.difficulty), travelerPack: raw.travelerPack === true };
}

export function shareUrlQuery(room) {
  const code = formatRoomCode(typeof room === 'string' ? room : room?.code);
  return validateCode(code) ? '?room=' + code : '';
}

export function rematchStatus(room) {
  const voters = room.members.size;
  const needed = room.unanimous ? voters : Math.floor(voters / 2) + 1;
  const votes = room.rematchVotes.size;
  return { votes, needed, ready: voters > 0 && votes >= needed };
}

/** A fuller view for room members. The host badge never needs to be inferred
 * from a token on the client. Leave unseated members out of the slot list. */
export function summarizeLobby(room) {
  const seats = [];
  for (const [slot, seat] of room.seats) {
    seats.push({
      slot,
      playerName: seat.playerName,
      kind: seat.kind,
      aspect: seat.aspect,
      connected: seat.connected,
      host: seat.key === room.hostKey,
      voted: room.rematchVotes.has(seat.key),
    });
  }
  seats.sort((a, b) => a.slot - b.slot);
  return {
    ...summarizeRoom(room),
    seats,
    rematch: rematchStatus(room),
    unanimous: room.unanimous,
  };
}

// Simulation snapshots use indices, while content summaries use aspect IDs.
function aspectValue(value) {
  if (value === 0 || value === 1 || value === 2) return value;
  if (value == null || value === '') return '';
  return identifier(value) || null;
}

function heroChoice(choice) {
  const kind = identifier(own(choice, 'kind'));
  const aspect = aspectValue(own(choice, 'aspect'));
  if (!kind || aspect === null) return null;
  return { kind, aspect };
}

/**
 * create/get/ensure return private records or null. join returns an explicit
 * denial or success. Seat and config edits return booleans. A member can be in
 * the lobby without a seat, and a reconnect with the same key is idempotent.
 * The caller owns status and gameRef and drives cleanup from its existing tick.
 * Pass the authenticated connection's key to edits. transferHost and deleteRoom
 * are administrative operations for the server. pruneIdle returns removed codes
 * so callers can also dispose of any resources they keep outside the manager.
 */
export function createRoomManager({
  maxRooms = 32, idleGraceMs = 60000, nowFn = () => Date.now(), rngFn = null, seed = null,
} = {}) {
  const rooms = new Map();
  const limit = integer(maxRooms, 0, CODE_SPACE + 1, 32);
  const grace = integer(idleGraceMs, 0, MAX_INT, 60000);
  const random = rngFn ?? (Number.isSafeInteger(seed) ? seededRandom(seed) : randomFraction);
  const touch = room => { room.lastActiveAt = nowFn(); };
  const getRoom = code => rooms.get(formatRoomCode(code)) ?? null;

  function unusedCode() {
    const fraction = random();
    if (!(fraction >= 0 && fraction < 1) || !Number.isFinite(fraction)) return null;
    const start = Math.floor(fraction * CODE_SPACE);
    // Linear probing also terminates with an injected constant RNG.
    for (let i = 0; i <= rooms.size && i < CODE_SPACE; i++) {
      const code = codeFromIndex((start + i) % CODE_SPACE);
      if (!rooms.has(code)) return code;
    }
    return null;
  }

  function createRoom(opts = {}) {
    if (!isRecord(opts) || rooms.size >= limit) return null;
    const requested = own(opts, 'code');
    const code = requested === undefined ? unusedCode() : formatRoomCode(requested);
    if (!validateCode(code) || rooms.has(code)) return null;
    const passcode = own(opts, 'passcode') ?? '';
    if (typeof passcode !== 'string' || passcode.length > MAX_PASSCODE) return null;
    const hostKey = own(opts, 'hostKey') ?? '';
    if (hostKey !== '' && !validKey(hostKey)) return null;
    const now = nowFn();
    const room = {
      code,
      public: flag(own(opts, 'public'), true),
      passcode,
      hostKey,
      name: label(own(opts, 'name'), 40) || (code === 'MAIN' ? 'Main' : code),
      createdAt: now,
      lastActiveAt: now,
      mutators: sanitizeMutators(own(opts, 'mutators')),
      members: new Map(), // key -> { playerName, slot }
      away: new Map(), // key -> the place kept for a member whose line dropped. The server fills and empties it
      seats: new Map(),
      heroChoices: new Map(),
      rematchVotes: new Set(),
      unanimous: own(opts, 'unanimous') === true,
      status: 'lobby',
      gameRef: null,
    };
    rooms.set(code, room);
    return room;
  }

  function ensureRoom(code, opts = {}) {
    if (!validateCode(code)) return null;
    return getRoom(code) ?? createRoom({ ...opts, code });
  }

  function deleteRoom(code) {
    const room = getRoom(code);
    return !!room && room.code !== 'MAIN' && rooms.delete(room.code);
  }

  function listPublic() {
    return Array.from(rooms.values()).filter(room => room.public).map(summarizeRoom);
  }

  function joinRoom(code, request) {
    const room = getRoom(code);
    if (!room) return { ok: false, error: 'missing' };
    const key = own(request, 'key');
    if (!validKey(key)) return { ok: false, error: 'key' };
    if (room.passcode && !matchesPasscode(room.passcode, own(request, 'passcode'))) {
      return { ok: false, error: 'passcode' };
    }
    const existing = room.members.get(key);
    if (!existing && !room.away.has(key) && headcount(room) >= capacity(room.mutators)) return { ok: false, error: 'full' };
    const playerName = label(own(request, 'playerName'), 24) || existing?.playerName || 'Player';
    const slot = existing?.slot ?? null;
    room.members.set(key, { playerName, slot });
    if (slot !== null) Object.assign(room.seats.get(slot), { playerName, connected: true });
    if (!room.hostKey) room.hostKey = key;
    touch(room);
    return { ok: true, code: room.code, slot, host: key === room.hostKey };
  }

  function transferHost(code, newHostKey) {
    const room = getRoom(code);
    if (!room) return false;
    const next = newHostKey === undefined
      ? [...room.members.keys()].find(key => key !== room.hostKey)
      : newHostKey;
    if (!room.members.has(next)) return false;
    room.hostKey = next;
    touch(room);
    return true;
  }

  function vacate(room, slot) {
    room.seats.delete(slot);
    room.heroChoices.delete(slot);
  }

  function leaveRoom(code, key) {
    const room = getRoom(code);
    const member = room?.members.get(key);
    if (!member) return false;
    if (member.slot !== null) vacate(room, member.slot);
    room.members.delete(key);
    room.rematchVotes.delete(key);
    if (key === room.hostKey) room.hostKey = room.members.keys().next().value ?? '';
    touch(room);
    return true;
  }

  function kick(code, hostKey, targetKey) {
    const room = getRoom(code);
    return !!room && !!hostKey && hostKey === room.hostKey && targetKey !== hostKey && leaveRoom(code, targetKey);
  }

  function assignSeat(code, key, slot, choice) {
    const room = getRoom(code);
    const member = room?.members.get(key);
    if (!member || !Number.isInteger(slot) || slot < 0 || slot >= seatCount(room.mutators)) return false;
    if (room.seats.has(slot) && room.seats.get(slot).key !== key) return false;
    const hero = heroChoice(choice);
    if (!hero) return false;
    // Validate the destination before releasing the old seat.
    if (member.slot !== null) vacate(room, member.slot);
    member.slot = slot;
    room.seats.set(slot, { key, playerName: member.playerName, ...hero, connected: true });
    room.heroChoices.set(slot, hero);
    touch(room);
    return true;
  }

  function selectHero(code, key, slot, choice) {
    const room = getRoom(code);
    const seat = room?.seats.get(slot);
    if (!seat || seat.key !== key) return false;
    const hero = heroChoice(choice);
    if (!hero) return false;
    Object.assign(seat, hero);
    room.heroChoices.set(slot, hero);
    touch(room);
    return true;
  }

  /** Accept a flat mutator patch or { mutators, name, public, passcode }. */
  function updateConfig(code, key, patch) {
    const room = getRoom(code);
    if (!room || !key || room.hostKey !== key || !isRecord(patch)) return false;
    const mutators = patchedMutators(room.mutators, own(patch, 'mutators') ?? patch);
    if (headcount(room) > capacity(mutators)) return false;
    for (const slot of room.seats.keys()) if (slot >= seatCount(mutators)) return false;
    const passcode = own(patch, 'passcode');
    if (passcode !== undefined && (typeof passcode !== 'string' || passcode.length > MAX_PASSCODE)) return false;
    const name = own(patch, 'name');
    if (name !== undefined && !validateRoomName(name)) return false;
    room.mutators = mutators;
    room.public = flag(own(patch, 'public'), room.public);
    room.passcode = passcode ?? room.passcode;
    if (name !== undefined) room.name = name.trim();
    const unanimous = flag(own(patch, 'unanimous'), room.unanimous);
    if (unanimous !== room.unanimous) room.rematchVotes.clear();
    room.unanimous = unanimous;
    touch(room);
    return true;
  }

  function voteRematch(code, key) {
    const room = getRoom(code);
    if (!room?.members.has(key)) return null;
    room.rematchVotes.add(key);
    touch(room);
    return rematchStatus(room);
  }

  function clearRematchVotes(code) {
    const room = getRoom(code);
    if (!room) return false;
    room.rematchVotes.clear();
    touch(room);
    return true;
  }

  function pruneIdle() {
    const now = nowFn();
    const removed = [];
    for (const room of rooms.values()) {
      if (room.members.size || now - room.lastActiveAt < grace) continue;
      if (deleteRoom(room.code)) removed.push(room.code);
    }
    return removed;
  }

  return {
    createRoom, getRoom, ensureRoom, deleteRoom, listPublic,
    joinRoom, leaveRoom, assignSeat, selectHero, updateConfig, kick,
    voteRematch, clearRematchVotes, transferHost, pruneIdle,
    validateCode, shareUrlQuery,
  };
}

// ---- Profile interchange -------------------------------------------------

export const PROFILE_VERSION = 2;
export const MAX_PROFILE_LENGTH = 65536;
const PREFIX = 'EHP' + PROFILE_VERSION + '.';
const PREFIXES = ['EHP1.', PREFIX]; // every version this build reads
const BASE64URL = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const utf8 = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true });

/** FNV-1a of the UTF-8 bytes, returned as an unsigned integer. */
export function fnv1a32(text) {
  let hash = 0x811c9dc5;
  for (const byte of utf8.encode(text)) {
    hash = Math.imul(hash ^ byte, 0x01000193);
  }
  return hash >>> 0;
}

export function checksum(payload) {
  return fnv1a32(payload).toString(16).padStart(8, '0');
}

// Unpadded RFC 4648 URL alphabet. Only the residual bits survive each shift.
export function encodeBytes(bytes) {
  let result = '';
  let bits = 0;
  let pending = 0;
  for (const byte of bytes) {
    pending = (pending << 8) | byte;
    bits += 8;
    while (bits >= 6) {
      bits -= 6;
      result += BASE64URL[(pending >>> bits) & 63];
    }
  }
  if (bits) result += BASE64URL[(pending << (6 - bits)) & 63];
  return result;
}

export function decodeBytes(payload) {
  if (payload.length % 4 === 1) throw new Error('Invalid base64url length');
  const bytes = new Uint8Array(Math.floor(payload.length * 6 / 8));
  let written = 0;
  let bits = 0;
  let pending = 0;
  for (const ch of payload) {
    const value = BASE64URL.indexOf(ch);
    if (value < 0) throw new Error('Invalid base64url character');
    pending = (pending << 6) | value;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      bytes[written++] = pending >>> bits;
    }
  }
  if (pending & ((1 << bits) - 1)) throw new Error('Nonzero padding bits');
  return bytes;
}

// Only copy data properties with portable keys. In particular, never call a
// supplied toJSON hook or pass through a prototype setter on a nested record.
function profileKey(key) {
  return !unsafeKey(key) && /^[\w.:-]{1,64}$/.test(key) &&
    !/^(key|hostKey|passcode|password|token|toJSON)$/i.test(key);
}

function profileTree(value, budget, depth = 0) {
  if (--budget.left < 0 || depth > 8) throw new RangeError('Profile too complex');
  if (typeof value === 'boolean' || value === null) return value;
  if (typeof value === 'string') return label(value, 256);
  if (typeof value === 'number') {
    return Number.isFinite(value) && Math.abs(value) <= MAX_INT ? value : undefined;
  }
  if (Array.isArray(value)) {
    const result = [];
    for (const item of value) {
      const copy = profileTree(item, budget, depth + 1);
      if (copy !== undefined) result.push(copy);
    }
    return result;
  }
  if (!isRecord(value)) return undefined;
  const result = {};
  for (const key of Object.keys(value)) {
    if (!profileKey(key)) continue;
    const child = Object.getOwnPropertyDescriptor(value, key).value;
    const copy = profileTree(child, budget, depth + 1);
    if (copy !== undefined) result[key] = copy;
  }
  return result;
}

function cleanCounts(record, allowLists = false) {
  const result = {};
  for (const [key, value] of Object.entries(record)) {
    if (Number.isFinite(value)) result[key] = integer(value, 0, MAX_INT);
    if (allowLists && Array.isArray(value)) {
      result[key] = [...new Set(value.filter(item => identifier(item)))];
    }
  }
  return result;
}

// Support both an array of unlock IDs and the richer achievement-store
// snapshot. Counts and timestamps are non-negative safe integers.
function cleanAchievements(value) {
  if (Array.isArray(value)) return [...new Set(value.filter(item => identifier(item)))];
  const result = {};
  for (const [key, item] of Object.entries(value)) {
    switch (key) {
      case 'unlocked':
      case 'progress':
        if (isRecord(item)) result[key] = cleanCounts(item);
        break;
      case 'stats':
        if (isRecord(item)) result.stats = cleanCounts(item, true);
        break;
      case 'title':
        if (item === null || identifier(item)) result.title = item;
        break;
      case 'resetAt':
        result.resetAt = integer(item, 0, MAX_INT);
        break;
      default:
        // A flat map of ID to timestamp or unlocked flag.
        if (!identifier(key)) break;
        if (typeof item === 'boolean') result[key] = item;
        if (Number.isFinite(item)) result[key] = integer(item, 0, MAX_INT);
    }
  }
  return result;
}

function cleanDailyBest(record) {
  if (Object.hasOwn(record, 'date')) {
    const date = calendarDate(record.date);
    return date ? { date, best: integer(record.best, 0, MAX_INT) } : {};
  }
  // Also accept a history indexed by UTC day.
  const history = {};
  for (const [date, value] of Object.entries(record)) {
    if (calendarDate(date) && Number.isFinite(value)) history[date] = integer(value, 0, MAX_INT);
  }
  return history;
}

// The scenario store saves a dictionary and exposes an array through list().
// Both forms travel through profiles. The store recomputes medals from metrics
// on restore, so exported labels never unlock a reward by themselves.
function cleanScenario(row) {
  if (!isRecord(row)) return null;
  const result = {};
  if (identifier(row.id)) result.id = row.id;
  for (const key of ['attempts', 'completions', 'bestMetric', 'score', 'wave']) {
    if (Object.hasOwn(row, key)) result[key] = integer(row[key], 0, MAX_INT);
  }
  if (result.attempts !== undefined && result.completions !== undefined) {
    result.completions = Math.min(result.attempts, result.completions);
  }
  for (const key of ['medal', 'bestMedal']) {
    if (Object.hasOwn(row, key)) result[key] = medalName(row[key]);
  }
  return result;
}

function cleanScenarios(value) {
  if (Array.isArray(value)) {
    const rows = [];
    for (const item of value) {
      const row = cleanScenario(item);
      if (row?.id) rows.push(row);
      else if (identifier(item)) rows.push(item);
    }
    return rows;
  }
  const rows = {};
  for (const [id, item] of Object.entries(value)) {
    if (!identifier(id)) continue;
    const row = cleanScenario(item);
    if (row) rows[id] = row;
    else if (Number.isFinite(item)) rows[id] = integer(item, 0, MAX_INT);
    else if (typeof item === 'string') rows[id] = medalName(item);
  }
  return rows;
}

function cleanPrefs(record) {
  const prefs = {};
  for (const [key, value] of Object.entries(record)) {
    if (key === 'build') {
      if (value === 'drag' || value === 'auto') prefs.build = value;
    } else if (key === 'fov') {
      if (['low', 'medium', 'high'].includes(value)) prefs.fov = value;
    } else if (['shake', 'contrast', 'autofire', 'rings', 'numbers'].includes(key)) {
      if (typeof value === 'boolean') prefs[key] = value;
    } else if (typeof value === 'boolean' || typeof value === 'string' || Number.isFinite(value)) {
      prefs[key] = value;
    }
  }
  return prefs;
}

// The campaign store's saves. Only their shape is bounded here: this file knows no mission, record or upgrade, so
// createCampaignStore drops the ids it does not know when it imports them.
function cleanCampaign(value) {
  const ids = list => Array.isArray(list) ? [...new Set(list.filter(item => identifier(item)))].slice(0, 64) : [];
  const slots = (Array.isArray(value.slots) ? value.slots : []).slice(0, 3).map(slot => {
    if (!isRecord(slot)) return null;
    const missions = {};
    for (const [id, m] of Object.entries(isRecord(slot.missions) ? slot.missions : {})) {
      if (!identifier(id) || !isRecord(m)) continue;
      missions[id] = { medal: medalName(m.medal), clears: integer(m.clears, 0, MAX_INT), best: integer(m.best, 0, MAX_INT), ironVow: m.ironVow === true, paid: integer(m.paid, 0, MAX_INT) };
    }
    return {
      name: label(slot.name, 24), born: integer(slot.born, 0, 2 ** 32), difficulty: identifier(slot.difficulty), travelerPack: slot.travelerPack === true,
      salvage: integer(slot.salvage, 0, MAX_INT), missions, records: ids(slot.records), upgrades: ids(slot.upgrades),
      vault: ids(slot.vault), equipped: ids(slot.equipped), pack: ids(slot.pack), doctrine: ids([slot.doctrine])[0] ?? null,
    };
  });
  return { version: integer(value.version, 1, MAX_INT), active: integer(value.active, 0, 2), slots };
}

/** Loadout presets (loadouts.js): a name, a hero, an Aspect, the blueprint to use and a title. A row without a name or a hero is dropped. */
export function cleanLoadouts(value) {
  const rows = [];
  for (const row of Array.isArray(value) ? value : []) {
    const name = label(own(row, 'name'), 24), hero = identifier(own(row, 'hero'));
    if (!name || !hero || rows.some(r => r.name === name)) continue;
    rows.push({
      name, hero, aspect: integer(own(row, 'aspect'), 0, 9, 0), blueprint: identifier(own(row, 'blueprint')),
      blueprintName: label(own(row, 'blueprintName'), 40), title: identifier(own(row, 'title')),
    });
    if (rows.length === MAX_LOADOUTS) break;
  }
  return rows;
}
export const MAX_LOADOUTS = 8;

/**
 * Preserve sparse exports. Achievement stores and blueprint/scenario formats
 * can evolve independently, so their structured data is bounded recursively.
 * Local settings, counters and the daily record have narrower shapes.
 */
export function sanitizeProfile(data) {
  if (!isRecord(data)) throw new TypeError('Expected a profile object');
  const result = {};
  const budget = { left: 4096 };
  for (const key of ['achievements', 'stats', 'dailyBest', 'scenarios', 'blueprints', 'prefs', 'career', 'campaign']) {
    const value = own(data, key);
    const list = ['achievements', 'scenarios', 'blueprints'].includes(key) && Array.isArray(value);
    if (!list && !isRecord(value)) continue;
    const copy = profileTree(value, budget);
    switch (key) {
      case 'achievements': result.achievements = cleanAchievements(copy); break;
      case 'stats': result.stats = cleanCounts(copy, true); break;
      case 'career': result.career = cleanCounts(copy); break;
      case 'dailyBest': result.dailyBest = cleanDailyBest(copy); break;
      case 'scenarios': result.scenarios = cleanScenarios(copy); break;
      case 'prefs': result.prefs = cleanPrefs(copy); break;
      case 'campaign': result.campaign = cleanCampaign(copy); break;
      default: result[key] = copy;
    }
  }
  const loadouts = own(data, 'loadouts');
  if (Array.isArray(loadouts)) result.loadouts = cleanLoadouts(loadouts);
  const title = own(data, 'title');
  if (title === null || typeof title === 'string') result.title = title === null ? null : label(title, 64);
  const exportedAt = own(data, 'exportedAt');
  if (Number.isSafeInteger(exportedAt) && exportedAt >= 0) result.exportedAt = exportedAt;
  return result;
}

/** EHP2.<base64url JSON>.<FNV-1a of the encoded payload>. The checksum
 * detects copy mistakes. Imported progress is always untrusted. */
export function encodeProfile(data) {
  const bytes = utf8.encode(JSON.stringify(sanitizeProfile(data)));
  if (PREFIX.length + Math.ceil(bytes.length * 4 / 3) + 9 > MAX_PROFILE_LENGTH) {
    throw new RangeError('Profile too large');
  }
  const payload = encodeBytes(bytes);
  return PREFIX + payload + '.' + checksum(payload);
}

export function decodeProfile(str) {
  if (typeof str !== 'string') return { ok: false, error: 'format' };
  if (str.length > MAX_PROFILE_LENGTH) return { ok: false, error: 'size' };
  const text = str.trim();
  const prefix = PREFIXES.find(p => text.startsWith(p));
  if (!prefix) return { ok: false, error: 'version' };
  const separator = text.length - 9;
  const digest = text.slice(separator + 1);
  if (separator <= prefix.length || text[separator] !== '.' || !/^[0-9a-f]{8}$/i.test(digest)) {
    return { ok: false, error: 'format' };
  }
  const payload = text.slice(prefix.length, separator);
  if (checksum(payload) !== digest.toLowerCase()) return { ok: false, error: 'checksum' };
  try {
    const raw = JSON.parse(decoder.decode(decodeBytes(payload)));
    return { ok: true, data: sanitizeProfile(raw), version: Number(prefix[3]) };
  } catch {
    return { ok: false, error: 'data' };
  }
}

// ---- Leaderboards --------------------------------------------------------

const MEDALS = ['none', 'bronze', 'silver', 'gold'];

function boardName(board) {
  if (board === 'classic' || board === 'endless') return board;
  if (typeof board !== 'string' || board.length > 73) return '';
  if (board.startsWith('daily:') && calendarDate(board.slice(6))) return board;
  if (board.startsWith('scenario:') && identifier(board.slice(9))) return board;
  if (/^expedition:\d{4}-W(?:0[1-9]|[1-4]\d|5[0-3])$/.test(board)) return board; // a Weekly Expedition's, by its ISO week
  return '';
}

function medalName(value) {
  if (Number.isInteger(value)) return MEDALS[value] ?? 'none';
  const medal = typeof value === 'string' ? value.toLowerCase() : '';
  return MEDALS.includes(medal) ? medal : 'none';
}

/** Optional points for callers without a scenario-specific score. Each stake
 * adds 10% to combat, healing and collected Scrap. Wave ranks separately. */
export function computeRunScore(run) {
  const stats = own(run, 'stats') ?? run;
  const count = key => integer(own(stats, key), 0, 1000000000);
  const points = count('kills') * 10 + count('pvp') * 50 + count('scrap')
    + Math.floor((count('dmg') + count('heal')) / 100);
  return Math.floor(points * (10 + integer(own(run, 'stake'), 0, 5)) / 10);
}

// A code-unit comparison avoids host-specific locale ordering for perfect ties.
function compareText(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}

function comparePerformance(a, b) {
  return MEDALS.indexOf(b.medal) - MEDALS.indexOf(a.medal)
    || b.wave - a.wave
    || b.score - a.score
    || a.seconds - b.seconds
    || a.recordedAt - b.recordedAt;
}

export function compareRuns(a, b) {
  return comparePerformance(a, b) || compareText(a.player, b.player) || compareText(a.id, b.id);
}

function sanitizeEntry(raw) {
  const read = key => own(raw, key);
  const board = boardName(read('board'));
  const player = label(read('player'), 24);
  if (!board || !player) return null;
  const id = read('id');
  if (id !== undefined && !identifier(id)) return null;
  const seconds = read('seconds');
  const date = board.startsWith('daily:') ? board.slice(6) : calendarDate(read('date'));
  return {
    id,
    board,
    player,
    title: label(read('title'), 64),
    hero: identifier(read('hero')),
    aspect: aspectValue(read('aspect')) ?? '',
    map: MAPS.includes(read('map')) ? read('map') : MUTATOR_DEFAULTS.map,
    stake: integer(read('stake'), 0, 5),
    wave: integer(read('wave'), 0, MAX_INT),
    score: integer(read('score'), 0, MAX_INT),
    // An unknown duration must never beat a recorded time.
    seconds: Number.isFinite(seconds) && seconds >= 0 && seconds <= MAX_INT ? seconds : MAX_INT,
    medal: medalName(read('medal')),
    date,
    recordedAt: integer(read('recordedAt'), 0, MAX_INT),
    verified: read('verified') === true,
  };
}

const playerId = name => name.normalize('NFC').toLowerCase();

/**
 * One personal best per normalized player name per board. IDs are global.
 * The caller supplies recordedAt and is responsible for setting verified only
 * on authoritative results. All returned entries are detached flat copies.
 */
export function createLeaderboard({ maxEntries = 100 } = {}) {
  const limit = integer(maxEntries, 0, MAX_INT, 100);
  const boards = new Map();
  const byId = new Map();
  let serial = 0;

  function nextId() {
    let id;
    do {
      id = 'run-' + ++serial;
    } while (byId.has(id));
    return id;
  }

  function trim(rows) {
    const excess = rows.splice(limit);
    for (const entry of excess) byId.delete(entry.id);
    return excess.length;
  }

  function submit(raw) {
    const entry = sanitizeEntry(raw);
    if (!entry || !limit) return null;
    const rows = boards.get(entry.board) ?? [];
    const identity = playerId(entry.player);
    const duplicate = byId.get(entry.id);
    if (duplicate && (duplicate.board !== entry.board || playerId(duplicate.player) !== identity)) {
      return null;
    }
    const previous = rows.findIndex(row => playerId(row.player) === identity);
    if (previous >= 0) {
      if (comparePerformance(entry, rows[previous]) >= 0) return null;
      byId.delete(rows[previous].id);
      rows.splice(previous, 1);
    }
    entry.id ??= nextId();
    if (rows.length >= limit && compareRuns(entry, rows.at(-1)) >= 0) {
      return null;
    }
    const ahead = rows.findIndex(row => compareRuns(entry, row) < 0);
    rows.splice(ahead < 0 ? rows.length : ahead, 0, entry);
    byId.set(entry.id, entry);
    boards.set(entry.board, rows);
    trim(rows);
    return { ...entry };
  }

  function getBoard(board, options = {}) {
    const count = integer(own(options, 'limit'), 0, limit, limit);
    const rows = boards.get(board) ?? [];
    return rows.slice(0, count).map(row => ({ ...row }));
  }

  function listBoards() {
    return [...boards.keys()].sort(compareText);
  }

  function getPlayerBest(board, player) {
    const identity = playerId(label(player, 24));
    const best = boards.get(board)?.find(row => playerId(row.player) === identity);
    return best ? { ...best } : null;
  }

  function remove(id) {
    const entry = byId.get(id);
    if (!entry) return false;
    const rows = boards.get(entry.board);
    rows.splice(rows.indexOf(entry), 1);
    if (!rows.length) boards.delete(entry.board);
    byId.delete(id);
    return true;
  }

  function prune() {
    let removed = 0;
    for (const rows of boards.values()) removed += trim(rows);
    return removed;
  }

  function toJSON() {
    return { version: 1, entries: listBoards().flatMap(board => getBoard(board)) };
  }

  // Replace only after the envelope has been validated. Reuse submit to
  // re-rank and enforce the receiving store's limits even on hand-edited data.
  function loadJSON(raw) {
    if (typeof raw === 'string') {
      try {
        raw = JSON.parse(raw);
      } catch {
        return false;
      }
    }
    const entries = Array.isArray(raw) ? raw : own(raw, 'entries');
    if (!Array.isArray(entries) || (!Array.isArray(raw) && own(raw, 'version') !== 1)) return false;
    boards.clear();
    byId.clear();
    serial = 0;
    for (const entry of entries) submit(entry);
    return true;
  }

  return { submit, getBoard, listBoards, getPlayerBest, remove, prune, toJSON, loadJSON };
}
