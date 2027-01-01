// The menus and overlays around the match: the room browser and its mutator bar, the leaderboards, the
// eight-hero roster, the blueprint library, the kill feed, the spectator strip and the post-match analytics.
//
// Every node is built with createElement, textContent and replaceChildren: no markup strings, so text from
// the wire (room names, player names, pasted JSON) can never become markup. No colour is written here
// either: a team's colour reaches CSS as the --team variable (from TEAMS, so High contrast follows it), and
// everything else is a class the stylesheet paints with its own tokens (var(--gold), var(--good), var(--bad)).
//
// The formatting and view-model helpers are pure and exported, so Node tests them without a page; the
// controllers need only document.createElement and a container. Each controller returns { root, ... },
// keeps no timers, and touches the DOM only when what it shows has changed.

import {
  ALL_HERO_IDS, HERO_IDS, HEROES, HERO_ASPECTS, MAP_IDS, MAPS, STRUCTS, BOT_DIFFICULTIES, MUTATOR_DEFAULTS,
  sanitizeMutators, TEAMS, TEAM_SIZE, STAKES, SCENARIOS, teamOf, buildCost, upgradeCost,
  RELICS, SYNERGIES, TRIO_RESONANCES, heroDef, createGame,
} from './sim.js';
import { formatRoomCode, validateCode, validateRoomName, diffMutators, decodeProfile, MAX_PROFILE_LENGTH } from './rooms.js';
import { STARTER_BLUEPRINTS, rotateBlueprint, mirrorBlueprint, validateBlueprint, blueprintStats, blueprintCostEstimate } from './blueprints.js';
import { PING_WHEEL } from './pings.js';
import { ACHIEVEMENTS, TITLES } from './achievements.js';

// ---- Small shared pieces ------------------------------------------------------------------------

const MAX_SAFE = Number.MAX_SAFE_INTEGER;
const isRecord = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const finite = (n, fallback = 0) => (Number.isFinite(n) ? n : fallback);
const count = (n) => (Number.isFinite(n) && n > 0 ? Math.floor(n) : 0);
const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0); // code units, so the order is the same on every machine
const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;
/** A table lookup that a wire string such as "constructor" cannot reach past. */
const own = (table, key) => (typeof key === 'string' && Object.hasOwn(table, key) ? table[key] : undefined);
/** Text from the wire on one line, without control or direction-override characters, cut by code point. */
function plain(value, limit = 120) {
  if (typeof value !== 'string') return '';
  const clean = value.slice(0, limit * 4).replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g, ' ');
  return Array.from(clean.replace(/\s+/g, ' ').trim()).slice(0, limit).join('').trim();
}

// ---- DOM helpers --------------------------------------------------------------------------------

/** A new element with an optional class list and text. Text is always set as text, never parsed. */
export function el(tag, cls = '', text = '') {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text !== '' && text != null) node.textContent = String(text);
  return node;
}

/** Empties a node and hands it back. */
export function clear(node) {
  node?.replaceChildren();
  return node;
}

/** A type="button" button, so it never submits a surrounding form. */
export function btn(label, onClick, cls = '') {
  const b = el('button', cls, label);
  b.type = 'button';
  if (typeof onClick === 'function') b.addEventListener('click', onClick);
  return b;
}

/** Writes only when the text changed, so a panel updated 30 times a second is left alone when it is still. */
function setText(node, text) {
  const t = String(text);
  if (node.textContent !== t) node.textContent = t;
}

function toggleClass(node, cls, on) {
  if (node.classList.contains(cls) !== on) node.classList.toggle(cls, on);
}

/** A status line: its text, coloured good or bad by class. */
function say(node, text, kind = '') {
  setText(node, text);
  toggleClass(node, 'good', kind === 'good');
  toggleClass(node, 'bad', kind === 'bad');
}

function statusLine(cls = 'status') {
  const p = el('p', cls);
  p.setAttribute('role', 'status');
  return p;
}

function input(type, cls = '', attrs = {}) {
  const node = el('input', cls);
  node.type = type;
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, String(value));
  return node;
}

function choice(options, value, cls = '') {
  const node = el('select', cls);
  for (const [v, label] of options) {
    const option = el('option', '', label);
    option.value = String(v);
    node.append(option);
  }
  node.value = String(value);
  return node;
}

function field(label, control, cls = 'field') {
  const wrap = el('label', cls);
  wrap.append(el('span', 'fieldLabel', label), control);
  return wrap;
}

/** A team's colour as the --team variable the stylesheet reads, plus a class for rules that need one. */
function paintTeam(node, team) {
  if (!TEAMS[team]) return node;
  node.classList.add(`team-${team}`);
  node.style.setProperty('--team', TEAMS[team].color);
  return node;
}

function pressed(node, on) {
  node.setAttribute('aria-pressed', String(on));
  toggleClass(node, 'selected', on);
}

/** Copies text with the async clipboard. False when there is none, it is refused, or there is nothing to copy. */
export async function copyText(text, clipboard = globalThis.navigator?.clipboard) {
  if (typeof text !== 'string' || !text || typeof clipboard?.writeText !== 'function') return false;
  try {
    await clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

// ---- Formatting ---------------------------------------------------------------------------------

/** m:ss, or h:mm:ss past an hour. A missing time (the leaderboard keeps unknown ones at MAX_SAFE) is a dash. */
export function formatDuration(sec) {
  if (!Number.isFinite(sec) || sec < 0 || sec >= MAX_SAFE) return '—';
  const total = Math.floor(sec), h = Math.floor(total / 3600), m = Math.floor(total / 60) % 60;
  const ss = String(total % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}

const oneDecimal = (x) => (Math.floor(x * 10) / 10).toFixed(1).replace(/\.0$/, '');
/** Scrap and other running totals: 1,234 below ten thousand, then 12.3k and 1.5M, rounded down so it never overstates. */
export function formatScrap(n) {
  const v = count(n);
  if (v >= 1e6) return oneDecimal(v / 1e6) + 'M';
  if (v >= 1e4) return oneDecimal(v / 1e3) + 'k';
  return String(v).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

const TEAM_MODES = { 1: 'Citadel', 2: 'Duel', 3: 'Classic' };
const mapName = (id) => own(MAPS, id)?.name ?? String(id ?? '');
const stakeShort = (n) => (STAKES[n]?.name ?? `Stake ${n}`).split(' · ')[0];

export const MUTATOR_LABELS = Object.freeze({
  teams: 'Mode', map: 'Map', startScrap: 'Start Scrap', dayLength: 'Day length', pvp: 'PvP', botDifficulty: 'Bots',
  seed: 'Seed', lagComp: 'Lag compensation', endless: 'Endless', stake: 'Stake', daily: 'Daily', citadel: 'Citadel', march: 'Cradle March',
  maxPlayers: 'Players', draftPick: 'Draft',
});
// The order of the mutator bar. daily, citadel and maxPlayers come from the mode and the join, not the bar.
const BAR_KEYS = ['teams', 'map', 'startScrap', 'dayLength', 'pvp', 'botDifficulty', 'seed', 'lagComp', 'endless', 'march', 'stake', 'draftPick'];

function mutatorValue(key, v) {
  switch (key) {
    case 'teams': return TEAM_MODES[v] ?? String(v);
    case 'map': return mapName(v);
    case 'startScrap': return formatScrap(v);
    case 'dayLength': return `${v} s`;
    case 'botDifficulty': return own(BOT_DIFFICULTIES, v)?.name ?? String(v);
    case 'seed': return v == null ? 'Random' : String(v);
    case 'stake': return v ? stakeShort(v) : 'None';
    case 'daily': return v || 'Off';
    default: return typeof v === 'boolean' ? (v ? 'On' : 'Off') : String(v);
  }
}

const stakeGames = new Map(); // Stake -> a match under it, for the sim's own numbers: made once each, as it takes a while
/** A room's settings as its next match will have them: the Stake sets the Scrap and the day where the host has not. */
export function matchMutators(mutators) {
  const m = sanitizeMutators(mutators);
  if (!stakeGames.has(m.stake)) stakeGames.set(m.stake, createGame(1, { stake: m.stake }));
  const game = stakeGames.get(m.stake);
  m.startScrap ??= game.teams[0].scrap;
  m.dayLength ??= game.dayLength;
  return m;
}

/** Every bar setting of a room as { key, label, value, text }, as its next match will have it. */
export function describeMutators(mutators) {
  const m = matchMutators(mutators);
  return BAR_KEYS.map((key) => ({ key, label: MUTATOR_LABELS[key], value: m[key], text: mutatorValue(key, m[key]) }));
}

/** A badge for each setting that differs from the defaults: the mode, map and Stake read alone, the rest keep a label. */
export function formatMutatorBadges(mutators, defaults = MUTATOR_DEFAULTS) {
  const diff = diffMutators(mutators, defaults);
  if (diff.teams === 1) delete diff.citadel; // the mode badge already says Citadel
  return Object.keys(diff).map((key) => {
    const v = diff[key];
    const text = key === 'teams' || key === 'map' ? mutatorValue(key, v)
      : key === 'stake' ? (v ? stakeShort(v) : 'No Stake')
        : `${MUTATOR_LABELS[key]}: ${mutatorValue(key, v)}`;
    return { key, text };
  });
}

/**
 * The link that brings a friend to a room: the page's own address with nothing but ?room=CODE (and the match
 * seed, if one is set). Every other part of the current address is dropped, so a passcode can never ride along.
 * '' for a code that cannot be a room or an address that is not http(s).
 */
export function buildShareUrl(baseUrl, roomCode, seed = null) {
  const code = formatRoomCode(roomCode);
  if (!validateCode(code)) return '';
  let url;
  try {
    url = new URL(baseUrl);
  } catch {
    return '';
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return '';
  url.username = '';
  url.password = '';
  url.search = '';
  url.hash = '';
  url.searchParams.set('room', code);
  if (Number.isSafeInteger(seed)) url.searchParams.set('seed', String(seed));
  return url.href;
}

/** The map of a room in the list: '' for the open match while none is running, as whoever joins picks it. */
const roomMap = (room) => (room?.mutators?.map === '' ? '' : sanitizeMutators(room?.mutators).map);

/** The short tags a room row shows: mode, map, then what makes it unusual. */
export function roomTags(room) {
  const m = sanitizeMutators(room?.mutators), map = roomMap(room);
  const tags = [TEAM_MODES[m.teams], ...(map ? [mapName(map)] : [])];
  if (m.endless) tags.push('Endless');
  if (m.march) tags.push('Cradle March');
  if (m.stake) tags.push(stakeShort(m.stake));
  if (m.daily) tags.push('Daily');
  if (!m.pvp) tags.push('PvE');
  if (Number.isInteger(room?.expedition)) tags.push(`Expedition, stage ${room.expedition}`);
  if (room?.status && room.status !== 'lobby') tags.push(room.status === 'over' ? 'Match over' : 'In match');
  return tags;
}

const isFull = (room) => count(room.players) >= finite(room.maxPlayers, Infinity);

/**
 * The rooms (summarizeRoom records) that match a query, joinable first, then the busiest, then by code.
 * query: a search string, or { text, map, hideLocked, hideFull }. Every word must appear in the room's name,
 * code or tags. Rows without a usable code are dropped.
 */
export function filterRooms(rooms, query = '') {
  const q = typeof query === 'string' ? { text: query } : isRecord(query) ? query : {};
  const words = plain(q.text ?? '', 64).toLowerCase().split(' ').filter(Boolean);
  const list = Array.isArray(rooms) ? rooms.filter((r) => isRecord(r) && formatRoomCode(r.code)) : [];
  return list.filter((r) => {
    if (q.map && roomMap(r) !== q.map) return false;
    if (q.hideLocked && r.locked) return false;
    if (q.hideFull && isFull(r)) return false;
    const hay = [plain(r.name, 40), formatRoomCode(r.code), ...roomTags(r)].join(' ').toLowerCase();
    return words.every((w) => hay.includes(w));
  }).sort((a, b) => isFull(a) - isFull(b) || count(b.players) - count(a.players) || cmp(formatRoomCode(a.code), formatRoomCode(b.code)));
}

// ---- Leaderboards -------------------------------------------------------------------------------

const SORTS = {
  score: (a, b) => b.score - a.score || b.wave - a.wave || a.seconds - b.seconds,
  wave: (a, b) => b.wave - a.wave || b.score - a.score || a.seconds - b.seconds,
  time: (a, b) => a.seconds - b.seconds || b.wave - a.wave || b.score - a.score, // the quickest first; unknown times last
};
export const LEADERBOARD_SORTS = Object.freeze(Object.keys(SORTS));

/** Copies of the entries ranked by score, wave or time, each with its rank. Ties fall to the player's name, then the id. */
export function sortLeaderboard(entries, sortBy = 'score') {
  const by = SORTS[sortBy] ?? SORTS.score;
  const rows = (Array.isArray(entries) ? entries : []).filter(isRecord).map((e) => ({
    ...e,
    player: plain(e.player, 24),
    wave: count(e.wave),
    score: count(e.score),
    seconds: Number.isFinite(e.seconds) && e.seconds >= 0 ? e.seconds : MAX_SAFE,
  }));
  rows.sort((a, b) => by(a, b) || cmp(a.player, b.player) || cmp(String(a.id ?? ''), String(b.id ?? '')));
  return rows.map((row, i) => ({ ...row, rank: i + 1 }));
}

/** The boards a leaderboard can show: today's Daily, Classic, Endless and one for each scenario. */
export function defaultBoards(today) {
  return [`daily:${today}`, 'classic', 'endless', ...Object.keys(SCENARIOS).map((id) => `scenario:${id}`)];
}

export function boardLabel(board) {
  if (board === 'classic') return 'Classic';
  if (board === 'endless') return 'Endless';
  if (typeof board !== 'string') return '';
  if (board.startsWith('daily:')) return `Daily ${board.slice(6)}`;
  if (board.startsWith('expedition:')) return `Weekly Expedition ${board.slice(11)}`;
  if (board.startsWith('scenario:')) return own(SCENARIOS, board.slice(9))?.name ?? board.slice(9);
  return board;
}

/** "Anvil · Battering Ram". aspect: an index as the sim keeps it, or an aspect id as the leaderboard may. */
export function heroAspectLabel(kind, aspect) {
  const hero = own(HEROES, kind);
  if (!hero) return '—';
  const list = own(HERO_ASPECTS, kind);
  const chosen = Number.isInteger(aspect) ? list?.[aspect] : list?.find((a) => a.id === aspect);
  const name = (chosen ?? list?.[0])?.name;
  return name ? `${hero.name} · ${name}` : hero.name;
}

const MEDAL_NAMES = { gold: 'Gold', silver: 'Silver', bronze: 'Bronze' };
/** The text of one ranked row, column by column. */
export function leaderboardCells(entry) {
  const medal = own(MEDAL_NAMES, entry?.medal) ?? '';
  return {
    rank: String(count(entry?.rank)),
    player: plain(entry?.player, 24) || 'Unknown',
    title: plain(entry?.title, 64),
    hero: heroAspectLabel(entry?.hero, entry?.aspect),
    map: mapName(entry?.map),
    wave: String(count(entry?.wave)),
    score: formatScrap(entry?.score),
    time: formatDuration(entry?.seconds),
    medal,
    medalClass: medal ? `medal medal-${entry.medal}` : '',
    verified: entry?.verified === true,
  };
}

// ---- Roster -------------------------------------------------------------------------------------

/** The teams a seat may be taken on: Team Amber alone in a Citadel, the first two in a Duel, all three otherwise. */
export function seatTeams(mutators) {
  const m = sanitizeMutators(mutators);
  return TEAMS.slice(0, m.citadel ? 1 : m.teams).map((_, k) => k);
}

const seatKind = (heroChoices, slot) => {
  const c = heroChoices?.[slot];
  return ALL_HERO_IDS.includes(c?.kind) ? c.kind : HERO_IDS[((slot % TEAM_SIZE) + TEAM_SIZE) % TEAM_SIZE] ?? HERO_IDS[0];
};

/** One decimal at most: an Aspect's share of a number need not be whole. */
const short = (n) => String(Math.round(n * 10) / 10);

/** A Q's or R's text with an Aspect's numbers in it: plain is the hero's own ability, which the text was written for, and mine the Aspect's. */
export function abilityText(plain, mine) {
  let text = plain.text;
  for (const [key, n] of Object.entries(plain)) {
    if (typeof n === 'number' && mine[key] !== n) text = text.replace(new RegExp(`(?<![\\d.])${n}(?![\\d.%])`), short(mine[key]));
  }
  return text;
}

/**
 * One card for each hero, with all of its Aspects. The card of the hero chosen for the seat
 * (heroChoices[slot], or the seat's own hero when nothing is chosen, as the sim does) is selected and carries
 * the chosen aspect; any other carries the one it is showing (by kind, else its first). Its numbers are that Aspect's.
 */
export function heroRosterCards(heroChoices, slot = 0, showing = {}) {
  const at = Number.isInteger(slot) && slot >= 0 ? slot : 0;
  const chosen = seatKind(heroChoices, at);
  const want = heroChoices?.[at]?.aspect;
  const chosenAspect = Number.isInteger(want) && HERO_ASPECTS[chosen][want] ? want : 0;
  return ALL_HERO_IDS.map((kind) => {
    const aspect = kind === chosen ? chosenAspect : showing[kind] ?? 0, d = heroDef({ kind, aspect }), plain = HEROES[kind];
    return {
      kind, name: d.name, role: d.role, hp: d.hp, speed: d.speed, gun: d.gun.name, passive: d.passive,
      q: { name: d.q.name, cd: d.q.cd ?? null, text: abilityText(plain.q, d.q) },
      r: { name: d.r.name, text: abilityText(plain.r, d.r) },
      aspects: HERO_ASPECTS[kind].map((a, index) => ({ index, id: a.id, name: a.name, roleTag: a.roleTag, desc: a.desc })),
      selected: kind === chosen,
      aspect,
    };
  });
}

// ---- Blueprints ---------------------------------------------------------------------------------

const ROLE_ORDER = ['Defense', 'Offense', 'Control', 'Support', 'Economy', 'Mobility'];
const ROLE_OF = { wall: 'Defense', spikes: 'Defense', turret: 'Offense', mortar: 'Offense', frost: 'Control', shield: 'Support', relay: 'Economy', jumppad: 'Mobility', arc_beacon: 'Offense', lamp: 'Support', press: 'Economy' };
const CELL_LETTER = { wall: 'W', turret: 'T', spikes: 'S', shield: 'G', frost: 'F', mortar: 'M', relay: 'R', jumppad: 'J', arc_beacon: 'A', lamp: 'L', press: 'P' };

/**
 * What a blueprint card shows: size, tile count, roles and the Scrap to build it from bare ground for this
 * hero (Cog's discount and a Fortifier Relic count), with the undiscounted cost beside it. rows is the layout
 * as a grid of { type, tier } or null, and anchor the placement cell within it. null for an unusable layout.
 */
export function blueprintCardInfo(bp, heroKind = null, hero = null) {
  const clean = validateBlueprint(bp);
  if (!clean) return null;
  const stats = blueprintStats(clean);
  const who = hero ?? (heroKind ? { kind: heroKind } : null);
  const { minX, minY, width, height } = stats.bounds;
  const rows = Array.from({ length: height }, () => Array(width).fill(null));
  for (const item of clean.items) rows[item.dy - minY][item.dx - minX] = { type: item.type, tier: item.tier ?? 1 };
  return {
    id: clean.id, name: clean.name, desc: clean.desc, builtIn: bp?.builtIn === true,
    width, height, count: stats.count, byType: stats.byType,
    cost: blueprintCostEstimate(clean, who, { buildCost, upgradeCost }), baseCost: stats.totalCost,
    tags: ROLE_ORDER.filter((role) => Object.keys(stats.byType).some((type) => ROLE_OF[type] === role)),
    rows, anchor: { x: -minX, y: -minY },
  };
}

// ---- Post-match, spectating and the feed --------------------------------------------------------

export const SOURCE_KEYS = Object.freeze(['gun', 'ability', 'relic', 'struct', 'mitigated', 'heal']);
const SOURCE_LABELS = { gun: 'Guns', ability: 'Abilities', relic: 'Relics', struct: 'Structures', mitigated: 'Mitigated', heal: 'Healing' };

/**
 * The end screen's bars from a telemetry summary (its teamBreakdown) or a bare { gun, ability, ... } record.
 * pct is each source's share of the whole; width is its bar against the largest, which fills its track.
 */
export function formatSourceBreakdown(summary) {
  const src = isRecord(summary?.teamBreakdown) ? summary.teamBreakdown : isRecord(summary) ? summary : {};
  const values = SOURCE_KEYS.map((key) => Math.max(0, finite(src[key])));
  const total = values.reduce((a, b) => a + b, 0), most = Math.max(0, ...values);
  return {
    authoritative: summary?.authoritative === true,
    total,
    rows: SOURCE_KEYS.map((key, i) => ({
      key, label: SOURCE_LABELS[key], value: values[i], text: formatScrap(values[i]),
      pct: total ? Math.round((values[i] / total) * 1000) / 10 : 0,
      width: most ? Math.round((values[i] / most) * 100) : 0,
    })),
  };
}

const BUFFS = [['overclock', 'Overclock'], ['aegis', 'Aegis'], ['coreBuff', 'Blessed'], ['goldrush', 'Goldrush'], ['unity', 'Unity']];
/** The spectator strip's line for each team of a snapshot: Ember health, Scrap, heroes standing, buffs, Ultimates ready. */
export function formatSpectatorTeams(state) {
  const teams = Array.isArray(state?.teams) ? state.teams.slice(0, TEAMS.length) : [];
  const heroes = Array.isArray(state?.heroes) ? state.heroes : [];
  return teams.map((T, team) => {
    const ember = state.march ?? T?.ember, max = finite(ember?.max), hp = Math.max(0, finite(ember?.hp)); // a March has one Ember for all
    const squad = heroes.filter((h) => h?.team === team);
    const up = squad.filter((h) => h.alive && !h.out && finite(h.hp) > 0);
    return {
      team, name: TEAMS[team].name, out: !T?.alive,
      emberPct: max > 0 ? Math.round(Math.min(1, hp / max) * 100) : 0,
      scrap: count(T?.scrap), scrapText: formatScrap(T?.scrap),
      heroesAlive: up.length, heroesTotal: squad.length,
      buffs: BUFFS.filter(([key]) => finite(T?.[key]) > 0).map(([, label]) => label),
      ultReady: up.filter((h) => finite(h.ult) >= 100).length,
    };
  });
}

/** What the camera follows, by the client's own `watch`: a hero slot, 100 + team for that Ember, or -1 to fly free. */
export function spectatorTargetLabel(state, watch) {
  if (!Number.isInteger(watch) || watch < 0) return 'Free camera';
  if (watch >= 100) return TEAMS[watch - 100] ? `${TEAMS[watch - 100].name} Ember` : 'Free camera';
  const h = state?.heroes?.[watch], d = own(HEROES, h?.kind);
  return d ? `${TEAMS[h.team]?.name ?? ''} ${d.name}`.trim() : 'Free camera';
}

export const KILL_FEED_KINDS = Object.freeze(['kill', 'pvp', 'boss', 'ember', 'core', 'shrine', 'convoy', 'eclipse', 'streak', 'ping']);
const FEED_FADE = 1.5; // seconds left when an entry starts to fade

/** One entry of createKillFeed (pings.js) as the feed draws it, or null for a kind it does not show. */
export function formatKillFeedEntry(item) {
  if (!isRecord(item) || !KILL_FEED_KINDS.includes(item.kind)) return null;
  const kind = item.kind, ttl = finite(item.ttl, Infinity);
  const slice = kind === 'ping' ? PING_WHEEL.find((p) => p.id === item.ping) : null;
  return {
    id: Number.isSafeInteger(item.id) ? item.id : null,
    kind,
    cls: `kf-${kind}`,
    text: plain(item.text, 120) || kind,
    tag: slice?.short ?? '',
    team: Number.isInteger(item.team) && TEAMS[item.team] ? item.team : null,
    fading: ttl < FEED_FADE,
  };
}

/** Deaths (telemetry's { x, y, ally }) with our team's, the rivals' or both kept. */
export function filterDeaths(deaths, { ally = true, enemy = true } = {}) {
  return (Array.isArray(deaths) ? deaths : []).filter((d) =>
    isRecord(d) && Number.isFinite(d.x) && Number.isFinite(d.y) && (d.ally ? ally : enemy));
}

/** A one-line summary of a run to paste anywhere: no names but the game's own. */
export function formatShareSummary(report, { team = null, won = null, hero = null } = {}) {
  const r = isRecord(report) ? report : {};
  const parts = ['Emberhold'];
  if (TEAMS[team]) parts.push(`Team ${TEAMS[team].name}`);
  if (own(HEROES, hero)) parts.push(HEROES[hero].name);
  if (Number.isFinite(r.nightsHeld)) parts.push(`Held ${plural(count(r.nightsHeld), 'night')}`);
  if (won === true) parts.push('Victory');
  if (won === false) parts.push('Defeat');
  parts.push(`${formatScrap(r.totalMyDmg)} damage`, `${formatScrap(r.totalScrapEarned)} Scrap`);
  if (Number.isFinite(r.teamDeaths)) parts.push(plural(count(r.teamDeaths), 'ally fall', 'ally falls'));
  return parts.join(' · ');
}

const PROFILE_ERRORS = {
  empty: 'Paste a profile string first.',
  size: 'That text is too long to be a profile.',
  version: 'This is not an Emberhold profile: a profile starts with EHP2 (or the older EHP1).',
  format: 'The profile string is cut short or damaged.',
  checksum: 'The checksum does not match: part of the string was lost or changed while it was copied.',
  data: 'The profile string could not be read.',
  nothing: 'This profile holds no trophies, loadouts or Daily Run record.',
};
export const profileErrorMessage = (code) => own(PROFILE_ERRORS, code) ?? PROFILE_ERRORS.data;

/**
 * Checks pasted Codex text before it is imported: { ok, error, message } and, when it is good, how many of
 * the trophies it carries and the title it wears. decodeProfile does the real work; this only names the result.
 */
export function validateProfileImportText(str) {
  const fail = (error) => ({ ok: false, error, message: profileErrorMessage(error), trophies: 0, title: null });
  if (typeof str !== 'string' || !str.trim()) return fail('empty');
  if (str.length > MAX_PROFILE_LENGTH) return fail('size');
  const res = decodeProfile(str);
  if (!res.ok) return fail(res.error);
  const a = res.data.achievements;
  const loadouts = res.data.loadouts?.length ?? 0;
  if (a === undefined && res.data.dailyBest === undefined && !loadouts) return fail('nothing');
  const marks = Array.isArray(a) ? a : isRecord(a?.unlocked) ? a.unlocked : isRecord(a) ? a : {};
  const has = Array.isArray(marks) ? (id) => marks.includes(id) : (id) => Boolean(own(marks, id));
  const trophies = ACHIEVEMENTS.filter((t) => has(t.id)).length;
  const title = TITLES.find((t) => t.id === (a?.title ?? res.data.title))?.name ?? null;
  return {
    ok: true, error: null, trophies, title,
    message: `A good profile: ${trophies} of ${ACHIEVEMENTS.length} trophies${title ? `, wearing ${title}` : ''}${loadouts ? `, with ${plural(loadouts, 'loadout', 'loadouts')}` : ''}.`,
  };
}

// ---- Room browser and mutator bar ---------------------------------------------------------------

/**
 * The people in a room, for its panel: the server's `members` (seated or not, each with an opaque `id`), or, from an
 * older server, its `seats` (the seated only). Each row: { id, name, host, slot, where, target }, where `target` is
 * what a host's Kick sends (the slot of a seated member, { targetId } for one not yet seated, null when it cannot be named).
 */
export function roomMembers(info) {
  const r = isRecord(info) ? info : {};
  const rows = Array.isArray(r.members) ? r.members : Array.isArray(r.seats) ? r.seats.map((x) => ({ ...x, id: null })) : [];
  return rows.filter(isRecord).map((m) => {
    const slot = Number.isInteger(m.slot) && m.slot >= 0 && m.slot < TEAMS.length * TEAM_SIZE ? m.slot : null;
    const id = Number.isSafeInteger(m.id) ? m.id : null;
    return {
      id, slot, host: m.host === true, name: plain(m.playerName, 24) || 'Player',
      where: slot === null ? 'Choosing a hero' : `Team ${TEAMS[teamOf(slot)].name}`,
      target: slot !== null ? slot : id !== null ? { targetId: id } : null,
    };
  });
}

/**
 * The room browser, the Create Room form and the room you are in with its share link and mutator bar.
 * callbacks: onListRooms(), onCreateRoom({ name, passcode, public, map }), onJoinRoom(code, passcode),
 * onLeaveRoom(), onUpdateConfig(patch), onOpenLeaderboard(), onShareLink(url), onOpenTheater(),
 * onOpenScenarios(), onOpenBlueprints(), onStartDraft(), onKick(target) (a host's Kick: the member's slot, or { targetId } for one not seated). A passcode is read from its box when sent and the box emptied:
 * this module keeps it nowhere and never puts it in a link.
 */
export function createRoomLobbyUI({ container = null, callbacks = {}, baseUrl = globalThis.location?.href ?? 'http://localhost:3000/' } = {}) {
  const cb = callbacks;
  const root = el('section', 'roomLobby');
  root.setAttribute('aria-label', 'Rooms');
  const status = statusLine();
  let rooms = [], pendingJoin = '', hostMode = null, shownMutators = '', rules = null; // rules: the room's settings as it has them

  // The browser.
  const search = input('search', 'roomSearch', { placeholder: 'Search rooms', 'aria-label': 'Search rooms', maxlength: 64 });
  const mapFilter = choice([['', 'Any map'], ...MAP_IDS.map((id) => [id, mapName(id)])], '', 'roomMapFilter');
  mapFilter.setAttribute('aria-label', 'Map');
  const hideFull = input('checkbox', 'hideFull');
  const list = el('ul', 'roomList');
  for (const control of [search, mapFilter, hideFull]) control.addEventListener(control === search ? 'input' : 'change', drawRooms);
  const tools = el('div', 'roomTools');
  tools.append(search, mapFilter, field('Hide full', hideFull, 'check'), btn('Refresh', () => cb.onListRooms?.(), 'refresh'));

  // The passcode prompt sits outside the list, so a refresh of the list does not wipe what is being typed.
  const prompt = el('div', 'joinPrompt');
  prompt.hidden = true;
  const promptTitle = el('span', 'promptTitle');
  const pass = input('password', 'passcode', { autocomplete: 'off', maxlength: 64, 'aria-label': 'Room passcode' });
  pass.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') submitJoin();
    if (e.key === 'Escape') hidePrompt();
  });
  prompt.append(promptTitle, pass, btn('Join', submitJoin, 'join'), btn('Cancel', hidePrompt));

  // The Create Room form.
  const nameIn = input('text', 'newRoomName', { maxlength: 40, placeholder: 'Room name', autocomplete: 'off' });
  const passIn = input('password', 'newRoomPass', { maxlength: 64, placeholder: 'Passcode (optional)', autocomplete: 'new-password' });
  const pub = input('checkbox', 'newRoomPublic');
  pub.checked = true;
  const mapIn = choice(MAP_IDS.map((id) => [id, mapName(id)]), MUTATOR_DEFAULTS.map, 'newRoomMap');
  const create = el('div', 'createRoom');
  create.append(el('h3', '', 'Create a room'), field('Name', nameIn), field('Passcode', passIn), field('Listed publicly', pub, 'check'),
    field('Map', mapIn), btn('Create room', createRoom, 'primary'));

  // The room we are in.
  const roomPanel = el('div', 'currentRoom');
  roomPanel.hidden = true;
  const roomTitle = el('h3', 'roomTitle');
  const hostBadge = el('span', 'badge host', 'Host');
  const roomInfo = el('p', 'roomInfo');
  const people = el('ul', 'roomMembers');
  people.setAttribute('aria-label', 'Players in the room');
  const shareIn = input('text', 'shareLink', { readonly: '', 'aria-label': 'Share link' });
  const badges = el('div', 'mutatorBadges');
  const bar = el('div', 'mutatorBar');
  const rulesNote = el('p', 'note');
  const controls = {};
  const head = el('div', 'roomHead');
  head.append(roomTitle, hostBadge);
  const share = el('div', 'share');
  share.append(shareIn, btn('Copy link', copyLink));
  const draftBox = el('div', 'draftStart');
  const draftNote = el('p', 'note');
  const draftBtn = btn('Start draft', () => cb.onStartDraft?.(), 'primary');
  draftBox.hidden = true;
  draftBox.append(draftNote, draftBtn);
  roomPanel.append(head, roomInfo, people, share, badges, draftBox, rulesNote, bar, btn('Leave room', () => cb.onLeaveRoom?.(), 'leave'));

  const links = el('nav', 'lobbyLinks');
  links.append(btn('Leaderboards', () => cb.onOpenLeaderboard?.()), btn('Theater', () => cb.onOpenTheater?.()),
    btn('Scenarios', () => cb.onOpenScenarios?.()), btn('Blueprints', () => cb.onOpenBlueprints?.()));

  const browser = el('div', 'roomBrowser');
  browser.append(el('h3', '', 'Rooms'), tools, list, prompt);
  root.append(roomPanel, browser, create, links, status);
  container?.append(root);

  function setStatus(text, kind = '') {
    say(status, text, kind);
  }

  function roomRow(room) {
    const code = formatRoomCode(room.code), full = isFull(room);
    const li = el('li', 'roomRow');
    const top = el('div', 'roomHead');
    top.append(el('strong', 'roomName', plain(room.name, 40) || 'Unnamed room'), el('span', 'roomCode', code));
    if (room.locked) top.append(el('span', 'badge lock', 'Locked'));
    const info = el('div', 'roomTags');
    info.append(el('span', 'players', `${count(room.players)}/${count(room.maxPlayers)}`));
    for (const tag of roomTags(room)) info.append(el('span', 'tag', tag));
    const join = btn(full ? 'Full' : 'Join', () => (room.locked ? askPasscode(room) : cb.onJoinRoom?.(code, '')), 'join');
    join.disabled = full;
    join.setAttribute('aria-label', `Join ${plain(room.name, 40) || code}`);
    li.append(top, info, join);
    return li;
  }

  function drawRooms() {
    const shown = filterRooms(rooms, { text: search.value, map: mapFilter.value, hideFull: hideFull.checked });
    if (pendingJoin && !rooms.some((r) => formatRoomCode(r?.code) === pendingJoin)) hidePrompt();
    list.replaceChildren(...(shown.length ? shown.map(roomRow)
      : [el('li', 'empty', rooms.length ? 'No rooms match your search.' : 'No open rooms yet. Create one below.')]));
  }

  function askPasscode(room) {
    pendingJoin = formatRoomCode(room.code);
    setText(promptTitle, `Passcode for ${plain(room.name, 40) || pendingJoin}`);
    prompt.hidden = false;
    pass.focus?.();
  }

  function hidePrompt() {
    pendingJoin = '';
    pass.value = '';
    prompt.hidden = true;
  }

  function submitJoin() {
    if (!pendingJoin) return;
    const code = pendingJoin, secret = pass.value;
    hidePrompt(); // the passcode leaves with the request and stays nowhere
    cb.onJoinRoom?.(code, secret);
  }

  function createRoom() {
    const name = nameIn.value.trim() || 'Emberhold room'; // a controller cannot type one
    if (!validateRoomName(name)) return setStatus('Give the room a name of 1 to 40 letters.', 'bad');
    const passcode = passIn.value;
    passIn.value = '';
    cb.onCreateRoom?.({ name, passcode, public: pub.checked, map: mapIn.value });
    setStatus(`Creating ${name}…`);
  }

  async function copyLink() {
    const url = shareIn.value;
    if (!url) return;
    cb.onShareLink?.(url);
    const ok = await copyText(url);
    setStatus(ok ? 'Link copied.' : 'Could not copy: select the link and copy it yourself.', ok ? 'good' : 'bad');
    if (!ok) shareIn.select?.();
  }

  function buildBar(isHost) {
    for (const key of Object.keys(controls)) delete controls[key];
    clear(bar);
    shownMutators = '';
    if (!isHost) return;
    const add = (key, control) => {
      controls[key] = control;
      control.addEventListener('change', () => send(key));
      bar.append(field(MUTATOR_LABELS[key], control));
    };
    add('teams', choice(Object.entries(TEAM_MODES).map(([n, name]) => [n, name]), 3));
    add('map', choice(MAP_IDS.map((id) => [id, mapName(id)]), MUTATOR_DEFAULTS.map));
    add('startScrap', input('number', '', { min: 0, max: 500, step: 5 }));
    add('dayLength', input('number', '', { min: 15, max: 120, step: 5 }));
    add('pvp', input('checkbox'));
    add('botDifficulty', choice(Object.entries(BOT_DIFFICULTIES).map(([id, d]) => [id, d.name]), MUTATOR_DEFAULTS.botDifficulty));
    add('seed', input('text', '', { inputmode: 'numeric', placeholder: 'Random', maxlength: 16 }));
    add('lagComp', input('checkbox'));
    add('endless', input('checkbox'));
    add('march', input('checkbox'));
    add('stake', choice(STAKES.map((s) => [s.id, s.name]), 0));
    add('draftPick', input('checkbox'));
  }

  function readControl(key) {
    const c = controls[key];
    if (c.type === 'checkbox') return c.checked;
    if (['seed', 'startScrap', 'dayLength'].includes(key)) return c.value.trim() === '' ? null : Number(c.value.trim()); // blank: not the host's to say
    return ['teams', 'stake'].includes(key) ? Number(c.value) : c.value;
  }

  function send(key) {
    const value = readControl(key);
    if (key === 'seed' && value !== null && !Number.isSafeInteger(value)) {
      return setStatus('A seed is a whole number, or blank for a random one.', 'bad');
    }
    if (controls[key].type === 'number') controls[key].value = String(matchMutators({ ...rules, [key]: value })[key]); // as the match will have it: syncBar leaves a box in use alone
    cb.onUpdateConfig?.({ [key]: value }); // the server cleans it with sanitizeMutators and echoes the room back
  }

  function syncBar(m) {
    for (const [key, c] of Object.entries(controls)) {
      if (c === document.activeElement && ['number', 'text'].includes(c.type)) continue; // never overwrite what the host is typing
      if (c.type === 'checkbox') c.checked = m[key] === true;
      else if (c.value !== String(m[key] ?? '')) c.value = m[key] == null ? '' : String(m[key]);
    }
    controls.endless.disabled = m.citadel; // a Citadel is never endless
  }

  function showReadOnly(m) {
    const sig = JSON.stringify(m);
    if (sig === shownMutators) return;
    shownMutators = sig;
    const dl = el('dl', 'mutatorList');
    for (const row of describeMutators(m)) dl.append(el('dt', '', row.label), el('dd', '', row.text));
    bar.replaceChildren(dl);
  }

  /** Everyone in the room, seated or still choosing; a host may kick anyone but another host (themself). */
  function drawMembers(info, isHost) {
    const rows = roomMembers(info), sig = JSON.stringify([isHost, rows]);
    if (people.dataset.sig === sig) return;
    people.dataset.sig = sig;
    people.replaceChildren(...rows.map((m) => {
      const li = el('li', 'roomMember');
      li.append(el('span', 'memberName', m.name), el('span', 'memberSeat', m.where));
      if (m.host) li.append(el('span', 'badge host', 'Host'));
      if (isHost && !m.host && m.target !== null) {
        const kick = btn('Kick', () => cb.onKick?.(m.target), 'kick');
        kick.setAttribute('aria-label', `Kick ${m.name}`);
        li.append(kick);
      }
      return li;
    }));
    people.hidden = !rows.length;
  }

  /** roomInfo: summarizeRoom (or summarizeLobby) of the room we are in, or null when we are in none. */
  function update(info, isHost = false) {
    if (!isRecord(info) || !formatRoomCode(info.code)) {
      roomPanel.hidden = true;
      return;
    }
    const code = formatRoomCode(info.code), m = rules = sanitizeMutators(info.mutators);
    roomPanel.hidden = false;
    hostBadge.hidden = !isHost;
    setText(roomTitle, `${plain(info.name, 40) || 'Room'} · ${code}`);
    setText(roomInfo, [`${count(info.players)}/${count(info.maxPlayers)} players`, info.locked && 'Locked',
      info.public === false && 'Unlisted', info.status && info.status !== 'lobby' && (info.status === 'over' ? 'Match over' : 'In match')].filter(Boolean).join(' · '));
    drawMembers(info, Boolean(isHost));
    // The server refuses every setting of these rooms, and the ones it sends are not what the match plays by.
    const ruler = info.campaign ? 'mission' : info.expedition ? 'Expedition' : info.scenario ? 'scenario' : '';
    bar.hidden = badges.hidden = Boolean(ruler);
    rulesNote.hidden = !ruler;
    setText(rulesNote, ruler && `The ${ruler} sets the rules of this room.`);
    draftBox.hidden = !m.draftPick || info.status !== 'lobby';
    draftBtn.hidden = !isHost;
    draftBtn.disabled = !info.seats?.length;
    setText(draftNote, isHost ? 'Draft is on. Everyone takes a seat below, then you start the draft.' : 'Draft is on. Take a seat below. The host starts the draft.');
    const url = buildShareUrl(baseUrl, code, m.seed);
    if (shareIn.value !== url) shareIn.value = url;
    if (hostMode !== Boolean(isHost)) {
      hostMode = Boolean(isHost);
      buildBar(hostMode);
    }
    if (hostMode) syncBar(matchMutators(m));
    else showReadOnly(matchMutators(m));
    const sig = formatMutatorBadges(m).map((b) => b.text);
    if (badges.dataset.sig !== sig.join('|')) {
      badges.dataset.sig = sig.join('|');
      badges.replaceChildren(...sig.map((text) => el('span', 'badge mutator', text)));
    }
  }

  function renderRooms(next) {
    rooms = Array.isArray(next) ? next : [];
    drawRooms();
  }

  drawRooms();
  return { root, update, renderRooms, setStatus, destroy: () => root.remove() };
}

// ---- Leaderboard modal --------------------------------------------------------------------------

const BOARD_COLUMNS = ['#', 'Player', 'Hero / Aspect', 'Map', 'Wave', 'Score', 'Time', 'Medal'];

/**
 * The Daily, Classic, Endless and scenario boards. callbacks: onSelectBoard(board), onRefresh(board), onClose().
 * The page answers with setLoading(), setEntries(entries, board) or setError(message); an answer for a board
 * no longer shown is ignored.
 */
export function createLeaderboardUI({ container = null, callbacks = {}, today = new Date().toISOString().slice(0, 10) } = {}) {
  const cb = callbacks;
  const root = el('section', 'leaderboard');
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-label', 'Leaderboards');
  let boards = defaultBoards(today), board = boards[0], sortBy = 'score', entries = [], phase = 'empty', error = '';

  const tabs = el('div', 'boardTabs');
  tabs.setAttribute('role', 'tablist');
  const sorts = el('div', 'sortToggle');
  sorts.setAttribute('role', 'group');
  sorts.setAttribute('aria-label', 'Sort by');
  const sortButtons = LEADERBOARD_SORTS.map((key) => {
    const b = btn(key[0].toUpperCase() + key.slice(1), () => {
      sortBy = key;
      drawSorts();
      drawRows();
    }, 'sort');
    b.dataset.sort = key;
    return b;
  });
  sorts.append(...sortButtons);
  const table = el('table', 'boardTable');
  const headRow = el('tr');
  headRow.append(...BOARD_COLUMNS.map((name) => {
    const th = el('th', '', name);
    th.setAttribute('scope', 'col');
    return th;
  }));
  const thead = el('thead');
  thead.append(headRow);
  const body = el('tbody');
  table.append(thead, body);
  const top = el('div', 'boardHead');
  top.append(el('h2', '', 'Leaderboards'), sorts, btn('Refresh', refresh, 'refresh'), btn('Close', () => cb.onClose?.(), 'close'));
  root.append(top, tabs, table);
  container?.append(root);

  function drawTabs() {
    tabs.replaceChildren(...boards.map((b) => {
      const tab = btn(boardLabel(b), () => show(b), 'tab');
      tab.setAttribute('role', 'tab');
      tab.setAttribute('aria-selected', String(b === board));
      toggleClass(tab, 'selected', b === board);
      return tab;
    }));
  }

  function drawSorts() {
    for (const b of sortButtons) pressed(b, b.dataset.sort === sortBy);
  }

  function stateRow(text, cls) {
    const tr = el('tr', 'state');
    const td = el('td', cls, text);
    td.colSpan = BOARD_COLUMNS.length;
    tr.append(td);
    return tr;
  }

  function entryRow(entry) {
    const c = leaderboardCells(entry), tr = el('tr');
    const player = el('td', 'player');
    player.append(el('strong', '', c.player));
    if (c.title) player.append(el('span', 'title', c.title));
    const medal = el('td', 'medalCell');
    if (c.medal) medal.append(el('span', c.medalClass, c.medal));
    if (c.verified) medal.append(el('span', 'badge good', 'Verified'));
    tr.append(el('td', 'rank', c.rank), player, el('td', '', c.hero), el('td', '', c.map), el('td', 'num', c.wave),
      el('td', 'num', c.score), el('td', 'num', c.time), medal);
    return tr;
  }

  function drawRows() {
    if (phase === 'loading') return body.replaceChildren(stateRow('Loading…', 'loading'));
    if (phase === 'error') return body.replaceChildren(stateRow(`Could not load this board: ${error}`, 'bad'));
    const rows = sortLeaderboard(entries, sortBy);
    body.replaceChildren(...(rows.length ? rows.map(entryRow) : [stateRow('No runs on this board yet.', 'empty')]));
  }

  function show(next) {
    if (!boards.includes(next)) return;
    board = next;
    phase = 'loading';
    drawTabs();
    drawRows();
    cb.onSelectBoard?.(board);
  }

  function refresh() {
    setLoading();
    cb.onRefresh?.(board);
  }

  function setLoading() {
    phase = 'loading';
    drawRows();
  }

  function setEntries(list, forBoard = board) {
    if (forBoard !== board) return;
    entries = Array.isArray(list) ? list : [];
    phase = 'ready';
    drawRows();
  }

  function setError(message) {
    error = plain(String(message ?? ''), 120) || 'no answer';
    phase = 'error';
    drawRows();
  }

  function setBoards(list) {
    const valid = (Array.isArray(list) ? list : []).filter((b) => typeof b === 'string' && boardLabel(b));
    boards = valid.length ? valid : defaultBoards(today);
    if (!boards.includes(board)) board = boards[0];
    drawTabs();
  }

  drawTabs();
  drawSorts();
  drawRows();
  return {
    root, show, refresh, setLoading, setEntries, setError, setBoards,
    get board() { return board; },
    get sortBy() { return sortBy; },
    destroy: () => root.remove(),
  };
}

// ---- Roster -------------------------------------------------------------------------------------

/**
 * The seat Play takes: on the team with the fewest players that has one open, the chosen seat's own team where
 * they are equal. There the seat of the same number, else the first open one. open, players: true by slot. -1 for none.
 */
export function bestSeat(open, players, from = 0) {
  const own = teamOf(from), seats = (team) => Array.from({ length: TEAM_SIZE }, (_, k) => team * TEAM_SIZE + k);
  const count = (team) => seats(team).filter((i) => players[i]).length;
  const [team] = TEAMS.map((_, k) => k).filter((k) => seats(k).some((i) => open[i]))
    .sort((a, b) => count(a) - count(b) || (b === own) - (a === own) || a - b);
  if (team === undefined) return -1;
  const same = team * TEAM_SIZE + from % TEAM_SIZE;
  return open[same] ? same : seats(team).find((i) => open[i]);
}

/**
 * The heroes as cards, each with its Standard and other Aspects, above a seat picker for the teams
 * the match allows. art: optional, { heroSprite(kind, team, f, aspect) } from art.js for the portraits.
 * callbacks: onSelectHero(slot, kind, aspect), onSelectSeat(slot), onPlay(seat, kind, aspect).
 * update({ heroChoices, slot, mutators, taken, play }): heroChoices by slot as createGame takes them; taken[slot]
 * true for a seat another player holds; play: the seat the chosen hero's Play button takes, -1 for no button.
 */
export function createRosterUI({ container = null, art = null, callbacks = {} } = {}) {
  const cb = callbacks;
  const root = el('section', 'roster');
  root.setAttribute('aria-label', 'Choose a hero');
  const seats = el('div', 'seatPicker');
  const grid = el('div', 'heroGrid');
  root.append(seats, grid);
  container?.append(root);
  let view = { heroChoices: [], slot: 0, mutators: null, taken: [], play: -1, note: '' };
  const showing = {}; // the aspect each unchosen card is showing, by kind

  const openSeat = (teams) => {
    for (const team of teams) {
      for (let k = 0; k < TEAM_SIZE; k++) if (!view.taken?.[team * TEAM_SIZE + k]) return team * TEAM_SIZE + k;
    }
    return teams[0] * TEAM_SIZE;
  };

  function portrait(kind, team, aspect) {
    try {
      const node = typeof art?.heroSprite === 'function' ? art.heroSprite(kind, team, 0, aspect) : null;
      if (node) {
        const frame = el('div', 'heroSprite');
        frame.append(node);
        return frame;
      }
    } catch { /* no portrait: the letter stands in */ }
    return el('div', 'heroSprite placeholder', HEROES[kind].name[0]);
  }

  function line(label, text) {
    const p = el('p', 'line');
    p.append(el('b', '', `${label}: `), el('span', '', text));
    return p;
  }

  function drawSeats(teams) {
    seats.replaceChildren(...teams.map((team) => {
      const row = paintTeam(el('div', 'seatRow'), team);
      row.setAttribute('role', 'group');
      row.setAttribute('aria-label', `Team ${TEAMS[team].name}`);
      row.append(el('span', 'teamName', `Team ${TEAMS[team].name}`));
      for (let k = 0; k < TEAM_SIZE; k++) {
        const slot = team * TEAM_SIZE + k, mine = slot === view.slot;
        const seat = btn(HEROES[seatKind(view.heroChoices, slot)].name, () => {
          view.slot = slot;
          cb.onSelectSeat?.(slot);
          draw();
        }, 'seat');
        pressed(seat, mine);
        seat.disabled = Boolean(view.taken?.[slot]) && !mine;
        row.append(seat);
      }
      return row;
    }));
  }

  function heroCard(card, team) {
    const { aspect } = card, a = card.aspects[aspect];
    const box = el('article', 'heroCard');
    toggleClass(box, 'selected', card.selected);
    box.dataset.kind = card.kind;
    const head = el('div', 'heroTop');
    head.append(portrait(card.kind, team, aspect));
    if (card.selected && view.play >= 0) {
      head.append(playButton(card.kind, aspect, 'primary play'));
    } else if (card.selected && view.note) head.append(el('p', 'note', view.note));
    box.append(head, el('h3', '', card.name), el('p', 'role', a.roleTag && a.roleTag !== card.role ? `${card.role} · ${a.roleTag}` : card.role),
      el('p', 'stats', `${Math.ceil(card.hp)} health · speed ${short(card.speed)} · ${card.gun}`),
      line('Passive', card.passive), line(`Q ${card.q.name}`, card.q.text), line(`R ${card.r.name}`, card.r.text));
    const switcher = el('div', 'aspectSwitch');
    switcher.setAttribute('role', 'group');
    switcher.setAttribute('aria-label', `${card.name} Aspect`);
    for (const option of card.aspects) {
      const b = btn(option.index ? option.name : 'Standard', () => {
        showing[card.kind] = option.index;
        if (card.selected) choose(card.kind, option.index); // the chosen hero's aspect follows the switch
        else draw();
      }, 'aspect');
      b.title = option.desc;
      pressed(b, option.index === aspect);
      switcher.append(b);
    }
    const pick = btn(card.selected ? 'Chosen' : `Pick ${card.name}`, () => choose(card.kind, aspect), 'pick');
    pressed(pick, card.selected);
    box.append(switcher, el('p', 'aspectDesc', `${a.name}: ${a.desc}`), pick);
    if (card.selected && view.play >= 0) box.append(playButton(card.kind, aspect, 'primary play low')); // in a short window the card's head is out of sight once a hero is picked
    return box;
  }

  function playButton(kind, aspect, cls) {
    const play = btn('Play', () => cb.onPlay?.(view.play, kind, aspect), cls);
    play.append(el('em', '', `Team ${TEAMS[teamOf(view.play)].name}`));
    return play;
  }

  function choose(kind, aspect) {
    showing[kind] = aspect;
    const choices = Array.isArray(view.heroChoices) ? view.heroChoices.slice() : { ...view.heroChoices };
    choices[view.slot] = { kind, aspect }; // shown at once; the server's lobby echo replaces it
    view.heroChoices = choices;
    cb.onSelectHero?.(view.slot, kind, aspect);
    draw();
  }

  function draw() {
    const teams = seatTeams(view.mutators);
    if (!Number.isInteger(view.slot) || !teams.includes(teamOf(view.slot))) view.slot = openSeat(teams);
    drawSeats(teams);
    grid.replaceChildren(...heroRosterCards(view.heroChoices, view.slot, showing).map((card) => heroCard(card, teamOf(view.slot))));
  }

  function update(next = {}) {
    view = { ...view, ...(isRecord(next) ? next : {}) };
    draw();
  }

  draw();
  return { root, update, get slot() { return view.slot; }, destroy: () => root.remove() };
}

// ---- Blueprint library and editor ---------------------------------------------------------------

const BP_THUMB_W = 48, BP_THUMB_H = 32;

/**
 * The starter and saved blueprints with a tile preview, and the tools to turn, mirror, save, rename, delete,
 * stamp, export and import them. store: createBlueprintStore (blueprints.js); without one the starters are
 * shown read-only. callbacks: onCapture(name) (may return the captured blueprint to save), onRotate(bp),
 * onMirror(bp, axis), onStamp(bp), onExport(bp, json), onImport(bp), onClose().
 * Turning and mirroring change a working copy; Save keeps it (a starter is saved as a new copy).
 * art: an optional canvas => art factory; with it each card carries art.blueprintPreview's thumbnail.
 */
export function createBlueprintUI({ container = null, store = null, callbacks = {}, art = null } = {}) {
  const cb = callbacks;
  const root = el('section', 'blueprints');
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-label', 'Blueprints');
  let draft = null, dirty = false, armedDelete = false, who = { heroKind: null, hero: null, live: true };
  const library = () => (store ? store.list() : STARTER_BLUEPRINTS.map((bp) => ({ ...bp, items: bp.items.map((i) => ({ ...i })) })));

  const status = statusLine();
  const listEl = el('ul', 'bpList');
  const capName = input('text', 'bpCaptureName', { maxlength: 40, placeholder: 'Name for a new capture', autocomplete: 'off' });
  const capture = el('div', 'bpCapture');
  const captureBtn = btn('Capture near me', doCapture), needsMatch = el('p', 'note', 'Stamp and Capture near me work in a match: take a seat first.');
  capture.append(capName, captureBtn, needsMatch);

  const title = el('h3', 'bpTitle');
  const meta = el('p', 'bpMeta');
  const desc = el('p', 'bpDesc');
  const tags = el('div', 'bpTags');
  const preview = el('div', 'bpPreview');
  const rotate = btn('Rotate 90°', () => transform(rotateBlueprint(draft, 1), () => cb.onRotate?.(draft)));
  const mirrorX = btn('Mirror ↔', () => transform(mirrorBlueprint(draft, 'x'), () => cb.onMirror?.(draft, 'x')));
  const mirrorY = btn('Mirror ↕', () => transform(mirrorBlueprint(draft, 'y'), () => cb.onMirror?.(draft, 'y')));
  const saveBtn = btn('Save', save);
  const stamp = btn('Stamp', () => {
    cb.onStamp?.(draft);
    setStatus(`Blueprint mode: place ${draft.name} on the map.`, 'good');
  }, 'primary');
  const exportBtn = btn('Export JSON', doExport);
  const renameIn = input('text', 'bpRename', { maxlength: 40, placeholder: 'New name', autocomplete: 'off' });
  const renameBtn = btn('Rename', rename);
  const deleteBtn = btn('Delete', remove, 'danger');
  const exportBox = el('textarea', 'bpExport');
  exportBox.readOnly = true;
  exportBox.setAttribute('aria-label', 'Exported blueprint JSON');
  const importBox = el('textarea', 'bpImport');
  importBox.setAttribute('placeholder', 'Paste blueprint JSON here');
  importBox.setAttribute('aria-label', 'Blueprint JSON to import');
  const importBtn = btn('Import', doImport);

  const actions = el('div', 'bpActions');
  actions.append(rotate, mirrorX, mirrorY, saveBtn, stamp, exportBtn);
  const manage = el('div', 'bpManage');
  manage.append(renameIn, renameBtn, deleteBtn);
  const detail = el('div', 'bpDetail');
  detail.append(title, meta, desc, tags, preview, actions, manage, exportBox);
  const transfer = el('div', 'bpTransfer');
  transfer.append(importBox, importBtn);
  const head = el('div', 'bpHead');
  head.append(el('h2', '', 'Blueprints'), btn('Close', () => cb.onClose?.(), 'close'));
  root.append(head, capture, listEl, detail, transfer, status);
  container?.append(root);

  function setStatus(text, kind = '') {
    say(status, text, kind);
  }

  const metaText = (info) => `${info.width}×${info.height} · ${plural(info.count, 'tile')} · ${info.cost} Scrap`
    + (info.cost !== info.baseCost ? ` (${info.baseCost} base)` : '');

  function gridNode(info) {
    const grid = el('div', 'bpGrid');
    grid.style.setProperty('--bp-cols', String(info.width));
    grid.setAttribute('role', 'img');
    grid.setAttribute('aria-label', `${info.name}: ${plural(info.count, 'tile')}, ${info.width} by ${info.height}`);
    info.rows.forEach((row, y) => row.forEach((cell, x) => {
      const c = el('div', cell ? `bpCell bpCell-${cell.type}` : 'bpCell bpCell-empty', cell ? CELL_LETTER[cell.type] : '');
      if (cell) {
        c.title = own(STRUCTS, cell.type)?.name ?? cell.type;
        if (cell.tier > 1) c.classList.add(`bpTier-${cell.tier}`);
      }
      if (x === info.anchor.x && y === info.anchor.y) c.classList.add('bpAnchor');
      grid.append(c);
    }));
    return grid;
  }

  function drawList() {
    listEl.replaceChildren(...library().map((bp) => {
      const info = blueprintCardInfo(bp, who.heroKind, who.hero);
      if (!info) return null;
      const li = el('li', 'bpCard');
      const mine = draft?.id === bp.id;
      toggleClass(li, 'selected', mine);
      const pick = btn(info.name, () => select(bp.id), 'bpPick');
      pick.setAttribute('aria-pressed', String(mine));
      const tagRow = el('span', 'bpTags');
      tagRow.append(...info.tags.map((t) => el('span', 'tag', t)));
      if (typeof art === 'function') { // the game's own picture of it: art is canvas => createArt(canvas.getContext('2d'))
        const thumb = el('canvas', 'bpThumb');
        thumb.width = BP_THUMB_W;
        thumb.height = BP_THUMB_H;
        thumb.setAttribute('aria-hidden', 'true');
        art(thumb)?.blueprintPreview?.(bp, BP_THUMB_W, BP_THUMB_H, who.hero?.team ?? 0);
        li.append(thumb);
      }
      li.append(pick, el('span', info.builtIn ? 'tag starter' : 'tag saved', info.builtIn ? 'Starter' : 'Saved'), el('span', 'bpMeta', metaText(info)), tagRow);
      return li;
    }).filter(Boolean));
  }

  function drawDetail() {
    const info = draft && blueprintCardInfo(draft, who.heroKind, who.hero);
    for (const b of [rotate, mirrorX, mirrorY, exportBtn]) b.disabled = !info;
    stamp.disabled = !info || !who.live;
    captureBtn.disabled = !who.live;
    needsMatch.hidden = who.live;
    const saved = Boolean(info) && !draft.builtIn && Boolean(store);
    saveBtn.disabled = !info || !store || (saved && !dirty);
    setText(saveBtn, draft?.builtIn ? 'Save copy' : 'Save');
    renameBtn.disabled = renameIn.disabled = !saved;
    deleteBtn.disabled = !saved;
    setText(deleteBtn, armedDelete ? 'Confirm delete' : 'Delete');
    if (!info) {
      setText(title, 'Pick a blueprint');
      setText(meta, '');
      setText(desc, '');
      clear(tags);
      clear(preview);
      return;
    }
    setText(title, info.name + (dirty ? ' (changed)' : ''));
    setText(meta, metaText(info));
    setText(desc, info.desc);
    tags.replaceChildren(...info.tags.map((t) => el('span', 'tag', t)));
    preview.replaceChildren(gridNode(info));
  }

  function render() {
    drawList();
    drawDetail();
  }

  function select(id) {
    draft = library().find((bp) => bp.id === id) ?? null;
    dirty = false;
    armedDelete = false;
    exportBox.value = '';
    render();
  }

  function transform(next, notify) {
    if (!draft) return;
    draft = next;
    dirty = true;
    notify();
    drawDetail();
    setStatus(store ? 'Changed. Save to keep it.' : 'Changed for this stamp.');
  }

  function save() {
    if (!draft || !store) return;
    const kept = store.save(draft);
    if (!kept) return setStatus('The library is full: delete a saved blueprint first.', 'bad');
    draft = kept;
    dirty = false;
    render();
    setStatus(`Saved ${kept.name}.`, 'good');
  }

  function rename() {
    if (!draft || draft.builtIn || !store) return;
    if (!store.rename(draft.id, renameIn.value)) return setStatus('A name needs at least one letter.', 'bad');
    draft = { ...draft, name: store.get(draft.id)?.name ?? draft.name };
    renameIn.value = '';
    render();
    setStatus(`Renamed to ${draft.name}.`, 'good');
  }

  function remove() {
    if (!draft || draft.builtIn || !store) return;
    if (!armedDelete) {
      armedDelete = true;
      drawDetail();
      return setStatus(`Press Confirm delete to remove ${draft.name} for good.`, 'bad');
    }
    const name = draft.name;
    store.remove(draft.id);
    draft = null;
    armedDelete = false;
    render();
    setStatus(`Deleted ${name}.`);
  }

  async function doExport() {
    if (!draft) return;
    const json = JSON.stringify(validateBlueprint(draft)); // cleaned, and never marked as a starter
    exportBox.value = json;
    cb.onExport?.(draft, json);
    setStatus(await copyText(json) ? 'Blueprint JSON copied.' : 'Blueprint JSON is in the box below: copy it from there.', 'good');
  }

  function doImport() {
    const text = importBox.value;
    if (!text.trim()) return setStatus('Paste blueprint JSON first.', 'bad');
    const valid = validateBlueprint(text);
    if (!valid) return setStatus('That is not a blueprint: it needs an "items" list of known structures with whole-cell offsets.', 'bad');
    const bp = store ? store.importBlueprint(text) : valid;
    if (!bp) return setStatus('The library is full: delete a saved blueprint first.', 'bad');
    importBox.value = '';
    draft = bp;
    dirty = false;
    render();
    cb.onImport?.(bp);
    setStatus(`Imported ${bp.name}.`, 'good');
  }

  function doCapture() {
    const name = plain(capName.value, 40);
    const got = cb.onCapture?.(name);
    if (got === undefined) return; // the page captures in its own time and calls refresh()
    const bp = validateBlueprint(isRecord(got) ? { ...got, name: got.name || name } : null);
    if (!bp) return setStatus('Nothing to capture here: stand near your own finished structures.', 'bad');
    const kept = store ? store.save(bp) : bp;
    if (!kept) return setStatus('The library is full: delete a saved blueprint first.', 'bad');
    capName.value = '';
    draft = kept;
    dirty = false;
    render();
    setStatus(`Captured ${kept.name}.`, 'good');
  }

  /** who: { heroKind, hero } for the costs shown (Cog builds for less, a Fortifier Relic too); live: whether we are in a match, with ground to stamp and capture. */
  function update(next = {}) {
    who = { heroKind: next.heroKind ?? who.heroKind, hero: next.hero ?? who.hero, live: next.live ?? who.live };
    render();
  }

  render();
  return { root, update, refresh: render, select, get draft() { return draft; }, destroy: () => root.remove() };
}

// ---- Kill feed ----------------------------------------------------------------------------------

/** Up to six entries from createKillFeed's items(). update(items) rebuilds only when the entries change. */
export function createKillFeedUI({ container = null } = {}) {
  const root = el('ol', 'killFeed');
  root.setAttribute('aria-live', 'polite');
  root.setAttribute('aria-relevant', 'additions');
  container?.append(root);
  let signature = '', shown = [];
  const nodes = new Map();

  function entryNode(r) {
    const li = el('li', `kf ${r.cls}`);
    if (r.team !== null) paintTeam(li, r.team);
    if (r.tag) li.append(el('span', 'tag', r.tag));
    li.append(el('span', 'text', r.text));
    return li;
  }

  function update(items) {
    const rows = (Array.isArray(items) ? items : []).map(formatKillFeedEntry).filter(Boolean).slice(0, 6);
    const keys = rows.map((r, i) => `${r.id ?? `n${i}`}|${r.kind}|${r.text}`);
    const sig = keys.join('\n');
    if (sig !== signature) {
      signature = sig;
      shown = rows.map((r, i) => nodes.get(keys[i]) ?? entryNode(r));
      nodes.clear();
      shown.forEach((li, i) => nodes.set(keys[i], li));
      root.replaceChildren(...shown);
    }
    rows.forEach((r, i) => toggleClass(shown[i], 'kf-fading', r.fading));
  }

  return { root, update, clear: () => update([]), destroy: () => root.remove() };
}

// ---- Spectator strip ----------------------------------------------------------------------------

/**
 * Shown while our Ember is lost (our hero is out) or in spectator mode: a line for each team and the camera's
 * buttons. callbacks: onPrev(), onNext(), onFreeCam(), onExit(). update(state, { slot, spectator, watch }).
 */
export function createSpectatorUI({ container = null, callbacks = {} } = {}) {
  const cb = callbacks;
  const root = el('section', 'spectator');
  root.setAttribute('aria-label', 'Spectating');
  root.hidden = true;
  const target = el('strong', 'specTarget');
  const strip = el('div', 'specStrip');
  const camera = el('div', 'specControls');
  camera.append(btn('Prev', () => cb.onPrev?.()), btn('Next', () => cb.onNext?.()), btn('Free Cam', () => cb.onFreeCam?.()),
    btn('Exit', () => cb.onExit?.(), 'leave'));
  const head = el('div', 'specHead');
  head.append(el('span', 'specLabel', 'Watching'), target);
  root.append(head, strip, camera);
  container?.append(root);
  let blocks = [];

  function block(team) {
    const node = paintTeam(el('div', 'specTeam'), team);
    const b = {
      node, name: el('b', 'specName', TEAMS[team].name), fill: el('div', 'fill'), ember: el('span', 'specEmber'),
      scrap: el('span', 'specScrap'), heroes: el('span', 'specHeroes'), ult: el('span', 'specUlt'), buffs: el('span', 'specBuffs'), buffSig: null,
    };
    const track = el('div', 'bar');
    track.setAttribute('role', 'presentation');
    track.append(b.fill);
    node.append(b.name, track, b.ember, b.scrap, b.heroes, b.ult, b.buffs);
    return b;
  }

  function fill(b, t) {
    toggleClass(b.node, 'out', t.out);
    const width = `${t.emberPct}%`;
    if (b.fill.style.width !== width) b.fill.style.width = width;
    setText(b.ember, t.out ? 'Ember lost' : `Ember ${t.emberPct}%`);
    setText(b.scrap, `${t.scrapText} Scrap`);
    setText(b.heroes, `${t.heroesAlive}/${t.heroesTotal} up`);
    setText(b.ult, t.ultReady ? `${t.ultReady} Ult ready` : '');
    const sig = t.buffs.join('|');
    if (sig !== b.buffSig) {
      b.buffSig = sig;
      b.buffs.replaceChildren(...t.buffs.map((name) => el('span', 'badge buff', name)));
    }
  }

  function update(state, { slot = -1, spectator = false, watch = -1 } = {}) {
    const active = spectator === true || state?.heroes?.[slot]?.out === true;
    if (root.hidden === active) root.hidden = !active;
    if (!active) return;
    setText(target, spectatorTargetLabel(state, watch));
    const teams = formatSpectatorTeams(state);
    if (blocks.length !== teams.length) {
      blocks = teams.map((t) => block(t.team));
      strip.replaceChildren(...blocks.map((b) => b.node));
    }
    teams.forEach((t, i) => fill(blocks[i], t));
  }

  return { root, update, destroy: () => root.remove() };
}

// ---- Post-match analytics -----------------------------------------------------------------------

const TAB_LABELS = { overview: 'Overview', heatmap: 'Heatmap', export: 'Export', profile: 'Profile' };
const HEAT_W = 288, HEAT_H = 272; // WORLD's proportions, small enough for the end sheet
const TREND_W = 288, TREND_H = 72;
const TREND_EDGE = 3 / TREND_W; // the empty edge art.analyticsChart leaves on each side of its bars
const MARK = 16, MARK_GAP = 4; // a milestone's badge on the timeline
const NIGHT_W = 32; // room for one night's number, "N28"

const MILESTONES = {
  relic: ['Relic', RELICS], empowered: ['Relic empowered', RELICS], duo: ['Duo', SYNERGIES], trio: ['Trio', TRIO_RESONANCES],
};
/** Telemetry's milestones in words: "Night 3, 1:42: Duo, Bound in Ash". The clock is the match's own, from its start. nightsBefore: an Expedition's earlier stages, which count their own nights. */
export function formatMilestones(milestones, nightsBefore = 0) {
  return (Array.isArray(milestones) ? milestones : []).filter(isRecord).map((m) => {
    const [label, table] = own(MILESTONES, m.kind) ?? [];
    const what = table ? `${label}, ${own(table, m.id)?.name ?? plain(m.id, 40)}` : m.kind === 'tier' ? `First Tier ${count(m.id)} structure` : 'Down';
    return { ...m, text: `${m.day ? `Day ${count(m.wave - nightsBefore) + 1}` : `Night ${count(m.wave - nightsBefore)}`}, ${formatDuration(m.t)}: ${what}` };
  });
}

/**
 * Where a report's milestones and night numbers go under a trend chart `width` wide, in px. The chart gives each wave a
 * slot of one width however long it lasted, so a moment stands in its wave's slot by how much of that wave had run.
 * Each mark takes the first lane with room for it, so no two touch. marks: { x (its centre), lane } in the milestones' order,
 * null for one from before the chart begins (a mission taken back to its checkpoint).
 */
export function layoutMilestones(report, width = TREND_W) {
  const waves = report?.waveMarkers ?? [], edge = TREND_EDGE * width, slot = (width - 2 * edge) / Math.max(1, waves.length), ends = [];
  const marks = (report?.milestones ?? []).map(({ t }) => {
    if (t < waves[0]?.t) return null;
    const i = Math.max(0, waves.findLastIndex((w) => w.t <= t)), from = waves[i]?.t ?? 0, to = waves[i + 1]?.t ?? finite(report.seenTo);
    const ran = to > from ? Math.min(1, Math.max(0, (t - from) / (to - from))) : 0;
    const x = Math.min(width - MARK / 2, Math.max(MARK / 2, edge + (i + ran) * slot));
    let lane = ends.findIndex((end) => end + MARK_GAP <= x - MARK / 2);
    if (lane < 0) lane = ends.length;
    ends[lane] = x + MARK / 2;
    return { x, lane };
  });
  const every = Math.max(1, Math.ceil(NIGHT_W / slot));
  const night = (w) => w.wave - finite(report.nightsBefore), day = (w, i) => !w.wave || (i === 0 && report.opensByDay); // the first may be only a day
  const nights = waves.map((w, i) => ({ x: edge + (i + 0.5) * slot, text: day(w, i) ? `D${night(w) + 1}` : `N${night(w)}` })).filter((_, i) => i % every === 0);
  return { marks, nights, lanes: ends.length };
}

/**
 * analytics.js's buildMatchInsights as the Overview's rows: this player's grade, each award with who took it
 * (`mine` for the hero in `slot`) and the plain lines. Null for anything that is not an insights object.
 */
export function formatMatchInsights(insights, slot = -1) {
  if (!isRecord(insights)) return null;
  const g = isRecord(insights.playerGrade) ? insights.playerGrade : null;
  return {
    grade: g ? plain(g.grade, 2) : '',
    gradeNote: g ? `${count(g.score)} ${count(g.score) === 1 ? 'point' : 'points'} · ${plain(g.roleMetric?.label, 60)} ${finite(g.roleMetric?.value)}` : '',
    awards: (Array.isArray(insights.awards) ? insights.awards : []).filter(isRecord).map((a) => ({
      name: plain(a.name, 40),
      text: `${TEAMS[a.team]?.name ?? 'Team'} ${own(HEROES, a.kind)?.name ?? 'Hero'}${a.who ? ` (${plain(a.who, 24)})` : ''} · ${plain(a.label, 80)}`,
      mine: a.slot === slot,
    })),
    lines: (Array.isArray(insights.lines) ? insights.lines : []).map((l) => plain(l, 200)).filter(Boolean),
  };
}

/**
 * The match wave by wave with this player's milestones under it, and the same milestones as a list, which is what a
 * screen reader gets. art: as createPostMatchUI's, a factory only. badge(milestone): its picture, or null for a letter.
 */
export function createTimelineUI({ container = null, art = null, badge = null } = {}) {
  const root = el('div', 'runTimeline'), chart = el('div', 'timelineChart');
  const trend = el('canvas', 'trend');
  trend.width = TREND_W;
  trend.height = TREND_H;
  trend.setAttribute('role', 'img');
  trend.setAttribute('aria-label', 'Scrap earned and Ember health, wave by wave');
  const nights = el('div', 'timelineNights'), marks = el('div', 'timelineMarks');
  for (const row of [nights, marks]) row.setAttribute('aria-hidden', 'true');
  chart.append(trend, nights, marks, el('p', 'note', 'Bars: Scrap. Line: Ember health. D: day, N: night. Dots: red Boss, violet Eclipse.'));
  const story = el('div', 'milestoneBox'), items = el('ol', 'milestones'), earlier = el('p', 'note');
  story.append(el('h3', '', 'Your milestones'), el('p', 'note', 'Each time counts from the start of the match.'), items, earlier);
  root.append(chart, story);
  container?.append(root);
  let report = null, painter = null;

  function markOf(m) {
    const node = el('span', `mark mark-${m.kind}`), picture = badge?.(m);
    if (picture) node.append(picture);
    else node.append(m.kind === 'down' ? 'X' : m.kind === 'tier' ? String(m.id) : (own(MILESTONES, m.kind)?.[1][m.id]?.name ?? '?')[0]);
    node.title = m.text;
    return node;
  }

  /** Percentages across, so a chart that shrinks keeps its marks in place until this runs again for the new width. */
  function place(width) {
    const at = layoutMilestones(report, width), left = (x) => `${(100 * x) / width}%`;
    marks.style.height = `${at.lanes * (MARK + MARK_GAP)}px`;
    at.marks.forEach((m, i) => {
      marks.children[i].hidden = !m;
      if (!m) return;
      marks.children[i].style.left = left(m.x);
      marks.children[i].style.top = `${m.lane * (MARK + MARK_GAP)}px`;
    });
    nights.replaceChildren(...at.nights.map((n) => {
      const label = el('span', '', n.text);
      label.style.left = left(n.x);
      return label;
    }));
  }

  function update(next) {
    report = isRecord(next) ? next : null;
    // A painter made for the trend's own canvas: an art object handed in ready-made draws on another one.
    if (!painter && typeof art === 'function') painter = art(trend);
    const waves = Array.isArray(report?.waves) ? report.waves : [], list = formatMilestones(report?.milestones, finite(report?.nightsBefore));
    chart.hidden = waves.length < 2 || typeof painter?.analyticsChart !== 'function'; // one wave is no trend
    if (!chart.hidden) {
      trend.getContext?.('2d')?.clearRect(0, 0, TREND_W, TREND_H);
      painter.analyticsChart(waves, TREND_W, TREND_H);
    }
    marks.replaceChildren(...list.map(markOf));
    items.replaceChildren(...list.map((m) => {
      const row = el('li'), icon = markOf(m);
      icon.setAttribute('aria-hidden', 'true');
      row.append(icon, el('span', '', m.text));
      return row;
    }));
    setText(earlier, report?.earlierDowns ? `${plural(report.earlierDowns, 'earlier down')} not shown.` : '');
    story.hidden = !list.length;
    root.hidden = chart.hidden && story.hidden;
    place(chart.clientWidth || TREND_W);
  }

  // The sheet is filled before it is shown, and a window can change: the lanes are worked out again for the width there is.
  // It watches the trend, whose size the lanes do not change, and waits a frame: taller lanes can still bring the sheet a scroll bar, which narrows the trend.
  if (typeof ResizeObserver === 'function') new ResizeObserver(() => requestAnimationFrame(() => chart.clientWidth && place(chart.clientWidth))).observe(trend);
  update(null);
  return { root, update };
}

/**
 * The end screen's tabs over a telemetry report (createRunTelemetry().buildReport()): Overview, Heatmap,
 * Export, and Profile when a profileStore (the achievement store) is given.
 * art: an art object with heatmap(deaths, w, h) drawing on this panel's canvas, or a function that makes one
 * from that canvas (canvas => createArt(canvas.getContext('2d'))). callbacks: onExportReplay(), onCopyCsv(csv),
 * onCopySummary(text), onTab(name), onProfileImported(result).
 * update(report, { team, won, hero, slot, insights }): insights is analytics.js's buildMatchInsights, shown
 * at the head of the Overview; the trend chart (art.analyticsChart) is drawn only when art is a factory. badge: as createTimelineUI's.
 */
export function createPostMatchUI({ container = null, art = null, badge = null, callbacks = {}, profileStore = null } = {}) {
  const cb = callbacks;
  const root = el('section', 'postMatch');
  root.setAttribute('aria-label', 'Match analytics');
  const names = ['overview', 'heatmap', 'export', ...(profileStore ? ['profile'] : [])];
  const tabBar = el('div', 'tabs');
  tabBar.setAttribute('role', 'tablist');
  const tabButtons = {}, panes = {};
  for (const name of names) {
    const b = btn(TAB_LABELS[name], () => selectTab(name), 'tab');
    b.setAttribute('role', 'tab');
    tabButtons[name] = b;
    panes[name] = el('div', `pane pane-${name}`);
    panes[name].setAttribute('role', 'tabpanel');
  }
  tabBar.append(...names.map((n) => tabButtons[n]));
  root.append(tabBar, ...names.map((n) => panes[n]));
  container?.append(root);
  let report = null, info = {}, tab = 'overview', painter = null;
  const filter = { ally: true, enemy: true };

  // Overview.
  const authBadge = el('span', 'badge');
  const stats = el('dl', 'runStats');
  const sources = el('div', 'sources');
  const insightsBox = el('div', 'insights');
  const timeline = createTimelineUI({ art, badge });
  panes.overview.append(authBadge, insightsBox, stats, timeline.root, sources);

  // Heatmap.
  const canvas = el('canvas', 'heatmap');
  canvas.width = HEAT_W;
  canvas.height = HEAT_H;
  canvas.setAttribute('role', 'img');
  const toggles = el('div', 'heatFilters');
  const allyBtn = btn('Allies', () => flip('ally'), 'filter');
  const enemyBtn = btn('Rivals', () => flip('enemy'), 'filter');
  toggles.append(allyBtn, enemyBtn);
  const legend = el('div', 'heatLegend');
  legend.append(el('span', 'heat-low', 'Fewer'), el('span', 'heat-bar'), el('span', 'heat-high', 'More falls'));
  const heatNote = el('p', 'heatNote');
  panes.heatmap.append(toggles, canvas, legend, heatNote);

  // Export.
  const exportStatus = statusLine();
  const summaryPreview = el('p', 'shareSummary');
  const csvBtn = btn('Copy CSV report', copyCsv);
  panes.export.append(btn('Export Replay (.ehrep)', () => cb.onExportReplay?.(), 'primary'), btn('Leave and watch the replay', () => cb.onWatchReplay?.()), csvBtn,
    btn('Copy Share Summary', copySummary), summaryPreview, exportStatus);

  if (profileStore) {
    createProfileTransferUI({ container: panes.profile, store: profileStore, onImported: (res) => cb.onProfileImported?.(res) });
  }

  function drawOverview() {
    const b = formatSourceBreakdown(report);
    setText(authBadge, b.authoritative ? 'Server totals' : 'Estimated from snapshots');
    toggleClass(authBadge, 'good', b.authoritative);
    const r = report ?? {};
    const pairs = [...(r.nightsHeld === null ? [] : [['Nights held', String(count(r.nightsHeld))]]), ['Team damage', formatScrap(r.totalTeamDmg)],
      ['Your damage', formatScrap(r.totalMyDmg)], ['Scrap earned', formatScrap(r.totalScrapEarned)],
      ['Your peak DPS', formatScrap(r.myPeakDps)]];
    stats.replaceChildren(...pairs.map(([k, v]) => {
      const pair = el('div'); // the two stay together when the row wraps
      pair.append(el('dt', '', k), el('dd', '', v));
      return pair;
    }));
    sources.replaceChildren(...b.rows.map((row) => {
      const line = el('div', `srcRow src-${row.key}`);
      const fillBar = el('div', 'fill');
      fillBar.style.width = `${row.width}%`;
      const track = el('div', 'bar');
      track.append(fillBar);
      line.append(el('span', 'srcLabel', row.label), track, el('span', 'srcValue', `${row.text} · ${row.pct}%`));
      return line;
    }));

    const ins = formatMatchInsights(info.insights, info.slot);
    insightsBox.hidden = !ins;
    if (ins) {
      const head = el('p', 'gradeRow');
      if (ins.grade) head.append(el('b', `grade grade-${ins.grade}`, ins.grade), ` ${ins.gradeNote}`);
      const awards = el('ul', 'awards');
      awards.append(...ins.awards.map((a) => {
        const li = el('li', a.mine ? 'award mine' : 'award');
        li.append(el('b', '', a.name), ` ${a.text}`);
        return li;
      }));
      insightsBox.replaceChildren(head, awards, ...ins.lines.map((l) => el('p', 'insight', l)));
    }
    timeline.update(report);
  }

  function getPainter() {
    if (!painter && art) painter = typeof art === 'function' ? art(canvas) : art;
    return typeof painter?.heatmap === 'function' ? painter : null;
  }

  function drawHeatmap() {
    pressed(allyBtn, filter.ally);
    pressed(enemyBtn, filter.enemy);
    const all = filterDeaths(report?.deaths), deaths = filterDeaths(all, filter);
    const allies = all.filter((d) => d.ally).length;
    canvas.setAttribute('aria-label', `Where heroes fell: ${plural(deaths.length, 'fall')} shown`);
    const paint = getPainter();
    canvas.hidden = !paint;
    if (paint) {
      canvas.getContext?.('2d')?.clearRect(0, 0, canvas.width, canvas.height);
      paint.heatmap(deaths, canvas.width, canvas.height);
    }
    setText(heatNote, !all.length ? 'No hero fell in this match.'
      : `${plural(allies, 'ally fall', 'ally falls')} · ${plural(all.length - allies, 'rival fall', 'rival falls')}`
        + (paint ? '' : ' (the map needs the game\'s art).'));
  }

  function drawExport() {
    csvBtn.disabled = !report?.csv;
    setText(summaryPreview, report ? formatShareSummary(report, info) : '');
  }

  function flip(key) {
    filter[key] = !filter[key];
    drawHeatmap();
  }

  async function copyCsv() {
    const csv = typeof report?.csv === 'string' ? report.csv : '';
    if (!csv) return;
    cb.onCopyCsv?.(csv);
    const ok = await copyText(csv);
    say(exportStatus, ok ? 'CSV report copied.' : 'Could not copy the CSV report.', ok ? 'good' : 'bad');
  }

  async function copySummary() {
    const text = formatShareSummary(report, info);
    setText(summaryPreview, text);
    cb.onCopySummary?.(text);
    const ok = await copyText(text);
    say(exportStatus, ok ? 'Summary copied.' : 'Could not copy: select the summary above.', ok ? 'good' : 'bad');
  }

  function selectTab(name) {
    if (!names.includes(name)) return;
    tab = name;
    for (const n of names) {
      tabButtons[n].setAttribute('aria-selected', String(n === tab));
      toggleClass(tabButtons[n], 'selected', n === tab);
      panes[n].hidden = n !== tab;
    }
    if (tab === 'heatmap') drawHeatmap();
    cb.onTab?.(tab);
  }

  function update(next, nextInfo = {}) {
    report = isRecord(next) ? next : null;
    info = isRecord(nextInfo) ? nextInfo : {};
    drawOverview();
    drawHeatmap();
    drawExport();
  }

  selectTab('overview');
  update(null);
  return { root, update, selectTab, canvas, get tab() { return tab; }, destroy: () => root.remove() };
}

// ---- Profile transfer ---------------------------------------------------------------------------

/**
 * Export and import of the Codex profile string. store: the achievement store (exportProfile, importProfile).
 * The pasted text is checked as it is typed; Import asks once for confirmation, because an import merges into
 * this browser's trophies and cannot be undone. onImported(result) follows a successful import.
 */
export function createProfileTransferUI({ container = null, store = null, onImported = null } = {}) {
  const root = el('div', 'profileTransfer');
  const out = el('textarea', 'profileOut');
  out.readOnly = true;
  out.setAttribute('aria-label', 'Your profile string');
  const outStatus = statusLine();
  const inBox = el('textarea', 'profileIn');
  inBox.setAttribute('placeholder', 'Paste a profile string (EHP2.…)');
  inBox.setAttribute('aria-label', 'Profile string to import');
  const check = statusLine('profileCheck');
  const importBtn = btn('Import profile', doImport, 'primary');
  importBtn.disabled = true;
  const note = el('p', 'note', 'Importing merges trophies, the title, loadouts and the Daily Run best into this browser. It cannot be undone, so export your own profile first if you might want it back.');
  let armed = false;

  inBox.addEventListener('input', () => {
    disarm();
    const v = validateProfileImportText(inBox.value);
    say(check, inBox.value.trim() ? v.message : '', v.ok ? 'good' : 'bad');
    importBtn.disabled = !v.ok;
  });

  const exportPart = el('div', 'profileExport');
  exportPart.append(el('h3', '', 'Export'), btn('Export profile', doExport), out, btn('Copy', copyOut), outStatus);
  const importPart = el('div', 'profileImport');
  importPart.append(el('h3', '', 'Import'), inBox, note, importBtn, check);
  root.append(exportPart, importPart);
  container?.append(root);

  function disarm() {
    armed = false;
    setText(importBtn, 'Import profile');
  }

  function doExport() {
    if (typeof store?.exportProfile !== 'function') return say(outStatus, 'Profiles are not available here.', 'bad');
    try {
      out.value = store.exportProfile();
      say(outStatus, 'Your profile string is ready: copy it somewhere safe.', 'good');
    } catch {
      say(outStatus, 'This profile is too large to export.', 'bad');
    }
  }

  async function copyOut() {
    if (!out.value) doExport();
    const ok = await copyText(out.value);
    say(outStatus, ok ? 'Profile copied.' : 'Could not copy: select the text and copy it yourself.', ok ? 'good' : 'bad');
  }

  function doImport() {
    const v = validateProfileImportText(inBox.value);
    if (!v.ok) return say(check, v.message, 'bad');
    if (typeof store?.importProfile !== 'function') return say(check, 'Profiles are not available here.', 'bad');
    if (!armed) {
      armed = true;
      setText(importBtn, 'Confirm import');
      return say(check, `${v.message} Press Confirm import to merge it into this browser.`, 'good');
    }
    disarm();
    const res = store.importProfile(inBox.value);
    if (!res?.ok) return say(check, profileErrorMessage(res?.error === 'empty' ? 'nothing' : res?.error), 'bad');
    inBox.value = '';
    importBtn.disabled = true;
    const n = Array.isArray(res.unlocked) ? res.unlocked.length : 0;
    const added = res.loadoutsAdded ? ` and ${plural(res.loadoutsAdded, 'new loadout', 'new loadouts')}` : '';
    say(check, `Imported: ${plural(n, 'new trophy', 'new trophies')}${added}.`, 'good');
    onImported?.(res);
  }

  return { root, exportProfile: doExport, destroy: () => root.remove() };
}
