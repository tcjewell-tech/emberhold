// The Challenge Forge: a player's own challenge, as plain data and as a short code to share. scenarios.js runs it.
// Pure and headless. sim.js imports scenarios.js, which imports this, so sim's tables are read inside functions only.
import * as sim from './sim.js';
import { label, checksum, encodeBytes, decodeBytes } from './rooms.js';

const PREFIX = 'EHSC1.';
const MAX_CODE = 400; // our own codes stay under 300
const STORE_CAP = 50;

export const FORGE_GOALS = Object.freeze({
  nights: { name: 'Survive nights', max: 15, one: 'night', many: 'nights', verb: 'survive' },
  tyrants: { name: 'Fall Tyrants', max: 10, one: 'Tyrant', many: 'Tyrants', verb: 'fall' },
  cores: { name: 'Take Cores', max: 8, one: 'Core', many: 'Cores', verb: 'take' },
  relics: { name: 'Gather Relics', max: 4, one: 'Relic', many: 'Relics', verb: 'gather' }, // gold is twice this, and a hero holds eight
});

/** A code carries these in this order. `hero` and `eclipse` are '' when free. */
export const FORGE_DEFAULTS = Object.freeze({
  title: 'My challenge', map: 'glacier', stake: 0, eclipse: '', hero: '', aspect: 0, banned: Object.freeze([]),
  scrap: 60, day: 50, waves: 100, tyrants: false, goal: 'nights', target: 3,
});
export const FORGE_LIMITS = Object.freeze({ title: 24, scrap: [0, 500], day: [15, 120], waves: [50, 200] });
const CORE_DAY = 25; // the shortest day for Take Cores: a Core comes 12 s in and takes 6 s to fill, and dusk ends it

const record = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const whole = (v, [low, high], fallback) => {
  const n = typeof v === 'string' && v.trim() ? Number(v) : v;
  return Number.isFinite(n) ? Math.max(low, Math.min(high, Math.trunc(n))) : fallback;
};

/** A definition rebuilt with known types and bounds, from a form, a code or a replay file. */
export function sanitizeForge(raw) {
  const d = FORGE_DEFAULTS, L = FORGE_LIMITS;
  const read = key => record(raw) && Object.hasOwn(raw, key) ? raw[key] : undefined;
  const pick = (key, list, fallback = d[key]) => list.includes(read(key)) ? read(key) : fallback;
  const hero = pick('hero', sim.ALL_HERO_IDS);
  const goal = pick('goal', Object.keys(FORGE_GOALS));
  const banned = Array.isArray(read('banned')) ? read('banned') : [];
  return {
    title: label(read('title'), L.title) || d.title,
    map: pick('map', sim.MAP_IDS),
    stake: whole(read('stake'), [0, sim.STAKES.length - 1], d.stake),
    eclipse: pick('eclipse', sim.ECLIPSE_IDS),
    hero,
    aspect: hero ? whole(read('aspect'), [0, sim.HERO_ASPECTS[hero].length - 1], 0) : 0,
    banned: Object.keys(sim.STRUCTS).filter(type => banned.includes(type)),
    scrap: whole(read('scrap'), L.scrap, d.scrap),
    day: whole(read('day'), goal === 'cores' ? [CORE_DAY, L.day[1]] : L.day, d.day),
    waves: whole(read('waves'), L.waves, d.waves),
    tyrants: read('tyrants') === true,
    goal,
    target: whole(read('target'), [1, FORGE_GOALS[goal].max], Math.min(d.target, FORGE_GOALS[goal].max)),
  };
}

// The banned structures travel as one number: a bit for each, in the order of the build keys, which only ever grows.
function pack(def) {
  const types = Object.keys(sim.STRUCTS);
  return JSON.stringify(Object.keys(FORGE_DEFAULTS).map(key =>
    key === 'banned' ? def.banned.reduce((mask, type) => mask | (1 << types.indexOf(type)), 0) : def[key]));
}

function unpack(json) {
  const list = JSON.parse(json);
  if (!Array.isArray(list)) throw new TypeError('not_a_list');
  const raw = Object.fromEntries(Object.keys(FORGE_DEFAULTS).map((key, i) => [key, list[i]]));
  raw.banned = Object.keys(sim.STRUCTS).filter((type, i) => raw.banned & (1 << i));
  return sanitizeForge(raw);
}

/** EHSC1.<base64url JSON>.<FNV-1a of the encoded payload>, as a profile string is made. */
export function encodeForge(def) {
  const payload = encodeBytes(new TextEncoder().encode(pack(sanitizeForge(def))));
  return PREFIX + payload + '.' + checksum(payload);
}

/** { ok: true, def } or { ok: false, error }. A code is taken whole or not at all. */
export function decodeForge(value) {
  const fail = error => ({ ok: false, error });
  if (typeof value !== 'string' || value.length > MAX_CODE) return fail('format');
  const text = value.trim();
  if (!text.startsWith('EHSC')) return fail('format');
  if (!text.startsWith(PREFIX)) return fail('version');
  const match = /^([\w-]+)\.([0-9a-f]{8})$/.exec(text.slice(PREFIX.length));
  if (!match) return fail('format');
  if (checksum(match[1]) !== match[2]) return fail('checksum');
  try {
    const json = new TextDecoder('utf-8', { fatal: true }).decode(decodeBytes(match[1]));
    const def = unpack(json);
    return pack(def) === json ? { ok: true, def } : fail('data'); // anything we would have changed
  } catch {
    return fail('data');
  }
}

export const FORGE_ERRORS = Object.freeze({
  format: 'That is not a challenge code.',
  version: 'That code is from another version of the game.',
  checksum: 'That code is damaged. Copy the whole line.',
  data: 'That code asks for something this game does not have.',
});

/** What createGame needs. `pick`: the hero of a player whose challenge leaves it free. */
export function forgeOpts(def, pick) {
  return { scenario: 'forge', forge: sanitizeForge(def), ...(pick && { pick: { kind: pick.kind, aspect: pick.aspect ?? 0 } }) };
}

/** Bronze at the goal, silver half as far again, gold twice as far, and always past silver. */
export function forgeMedals(def) {
  const n = sanitizeForge(def).target;
  const silver = n + Math.ceil(n / 2);
  return { bronze: n, silver, gold: Math.max(n * 2, silver + 1) };
}

const amount = (n, goal) => `${n} ${n === 1 ? FORGE_GOALS[goal].one : FORGE_GOALS[goal].many}`;

/** The whole challenge in plain words. */
export function forgeSummary(raw) {
  const def = sanitizeForge(raw), medals = forgeMedals(def), g = FORGE_GOALS[def.goal];
  const hero = def.hero ? `${sim.HEROES[def.hero].name} (${sim.HERO_ASPECTS[def.hero][def.aspect].name})` : 'any hero you like';
  const banned = def.banned.map(type => sim.STRUCTS[type].name).join(', ');
  return [
    `${g.verb[0].toUpperCase()}${g.verb.slice(1)} ${amount(def.target, def.goal)} on ${sim.MAPS[def.map].name}, at ${sim.STAKES[def.stake].name}.`,
    def.goal === 'cores' ? 'Two rival teams want them too.' : 'Your team stands alone.',
    `You play ${hero}.`,
    `You start with ${def.scrap} Scrap, days last ${def.day} seconds and waves are ${def.waves}% of the usual size.`,
    def.eclipse ? `Every night is under ${sim.ECLIPSES[def.eclipse].name}.` : 'Eclipses come as the Stake brings them.',
    def.tyrants ? 'A Tyrant walks every night.' : '',
    banned ? `Banned: ${banned}.` : 'Everything can be built.',
    `Bronze at ${medals.bronze}, silver at ${medals.silver}, gold at ${medals.gold}.`,
  ].filter(Boolean).join(' ');
}

/** The player's best on each code, kept in this browser. The newest fifty. */
export function createForgeStore(storage = null, { key = 'emberhold-forge-v1' } = {}) {
  let rows = [];
  /** Another tab may have written since: its rows first, as the newer, each with the higher best, then those only we hold. */
  function sync() {
    try {
      const parsed = JSON.parse(storage?.getItem(key) ?? '[]');
      if (!Array.isArray(parsed)) return;
      const disk = parsed.filter(r => typeof r?.code === 'string' && Number.isSafeInteger(r.best));
      rows = [
        ...disk.map(r => ({ ...r, best: Math.max(r.best, rows.find(o => o.code === r.code)?.best ?? 0) })),
        ...rows.filter(r => !disk.some(o => o.code === r.code)),
      ].slice(0, STORE_CAP);
    } catch {
      // Disabled storage and broken JSON add nothing.
    }
  }
  sync();
  const medalOf = (code, best) => {
    const decoded = decodeForge(code);
    if (!decoded.ok) return 'none';
    return Object.entries(forgeMedals(decoded.def)).reduce((medal, [tier, at]) => best >= at ? tier : medal, 'none');
  };
  function get(code) {
    const row = rows.find(r => r.code === code);
    return row ? { code, best: row.best, medal: medalOf(code, row.best) } : null;
  }
  function record(code, value) {
    if (!decodeForge(code).ok || !Number.isSafeInteger(value) || value < 0) return null;
    sync();
    const best = Math.max(value, get(code)?.best ?? 0);
    rows = [{ code, best }, ...rows.filter(r => r.code !== code)].slice(0, STORE_CAP);
    try {
      storage?.setItem(key, JSON.stringify(rows));
    } catch {
      // Keep it for this session.
    }
    return get(code);
  }
  return { get, record };
}
