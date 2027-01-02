// The Expedition Gauntlet: three stages of three nights on three maps, with the party's kit carried from one to the next.
// Pure and headless, like sim.js: no DOM, no clock, no Math.random. sim.js and this file import each other, so nothing
// here may touch `sim.` while the module loads; it is read inside functions only (as campaign.js does).
// A run is a plain JSON record. Every choice in it comes from its seed, and every step below returns a new record.
import * as sim from './sim.js';
import { computeRunScore } from './rooms.js';
import { loreHash } from './lore.js';

export const STAGES = 3;
export const STAGE_NIGHTS = 3;
const PARTY = 5; // Team Amber's five heroes, slots 0 to 4
const EMBER = 1500; // a whole Ember (EMBER_HP in sim.js)
const KIT_RELICS = 8; // the most Relics a hero can hold

/** Prices in Salvage, and what a cleared stage pays: a sum of its own, and a share of the Scrap left over. */
export const WAYSTATION = Object.freeze({ clear: 60, scrapShare: 0.25, scrapMost: 60, kindleCost: 25, kindle: 300 });

/** Barge Blessings: bought once, they hold for the rest of the run. */
export const BLESSINGS = Object.freeze({
  guns: { name: 'Moored Guns', cost: 45, text: 'Every stage starts with two Tier 2 Turrets', turrets: 2 },
  timbers: { name: 'Tarred Timbers', cost: 35, text: '+15% health for everything you build', structHp: 1.15 },
  ferry: { name: "Ferryman's Coin", cost: 30, text: "Each hero's first death in a stage costs no respawn wait" },
  stores: { name: 'Barge Stores', cost: 40, text: 'Every stage starts with 60 more Scrap', scrap: 60 },
  rations: { name: 'Winter Rations', cost: 40, text: '+15% health for every hero', heroHp: 1.15 },
  whetstone: { name: 'Black Whetstone', cost: 45, text: '+10% damage for every hero', heroDmg: 1.1 },
  lanterns: { name: 'Spare Lanterns', cost: 30, text: 'Days last 12 s longer', day: 12 },
  tinder: { name: 'Dry Tinder', cost: 35, text: 'Every dawn mends the Ember by 100', dawnMend: 100 },
});
/** Shroud Vows: a curse for the rest of the run, paid for with a Relic slot for every hero and a better score. */
export const VOWS = Object.freeze({
  ash: { name: 'Ashen Sky', text: 'Every night is an Ash Storm' },
  bare: { name: 'Bare Ground', text: 'Nobody can build Walls' },
  marked: { name: 'Marked', text: 'Two more elites every night, from the first', elites: 2 },
  dusk: { name: 'Early Dusk', text: 'Days last 15 s less', day: -15 },
  crown: { name: 'Heavy Crown', text: 'Tyrants have 40% more health', tyrantHp: 1.4 },
});
export const VOW_SCORE = 1.4; // what each Vow multiplies the score by
export const SCORE = Object.freeze({ night: 200, tyrant: 500, ember: 0.5 }); // points for a night held, a Tyrant felled, a point of the Ember's health

/**
 * How hard each of the nine nights is, on the scale of level() in sim.js. It climbs fast while the party has no Relics, then
 * slowly: every stage starts on bare ground, so a climb as steep as a Citadel's would end every run on the first night of a stage.
 */
const LEVELS = [3, 4.5, 6, 6.5, 6.9, 7.2, 7.2, 7.3, 7.6];
export const expeditionLevel = (s) => LEVELS[Math.max(1, Math.min(LEVELS.length, s.wave)) - 1];
const SUPPLIES = 250; // Scrap a stage starts with for each stage behind the party, to raise a base in time

const isRecord = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const known = (list, table) => (Array.isArray(list) ? Object.keys(table).filter((id) => list.includes(id)) : []);

/** The ISO week a moment (ms) falls in, by UTC: "2027-W01". The week belongs to the year its Thursday is in. */
export function isoWeek(ms) {
  const day = 86400e3, date = new Date(ms), thursday = new Date(ms + (4 - (date.getUTCDay() || 7)) * day), year = thursday.getUTCFullYear();
  const n = Math.floor((Date.UTC(year, thursday.getUTCMonth(), thursday.getUTCDate()) - Date.UTC(year, 0, 1)) / (7 * day)) + 1;
  return `${year}-W${String(n).padStart(2, '0')}`;
}

/** n different entries of a list, by the run's seed. Each use has a salt of its own, so one draw never moves another. */
function draw(list, n, seed, salt) {
  const pool = [...list], out = [];
  while (out.length < n && pool.length) out.push(pool.splice(Math.floor(loreHash(seed, salt * 16 + out.length) * pool.length), 1)[0]);
  return out;
}

/**
 * A new run. A week's run has the week's own seed, so it is the same for everybody. `felled` counts the stages cleared, each
 * with its Tyrant; `slain` says the Tyrant of the stage the run was lost in had fallen too.
 */
export function createExpedition({ seed = 1, week = '' } = {}) {
  const from = week ? sim.dailySeed(`expedition:${week}`) : seed | 0;
  return {
    seed: from, week, status: 'stage', stage: 0,
    maps: draw(sim.MAP_IDS, STAGES, from, 1), tyrants: draw(sim.BOSS_IDS, STAGES, from, 2),
    salvage: 0, earned: 0, blessings: [], vows: [], ember: EMBER, kit: null, offers: null, lastEclipse: null,
    nights: 0, felled: 0, slain: false, seconds: 0, stats: { kills: 0, pvp: 0, scrap: 0, dmg: 0, heal: 0 },
  };
}

/** What createGame needs for the run's stage: { seed, opts }. A replay of the stage needs nothing else. */
export function stagePlan(run) {
  const { stage, blessings, vows, ember, kit, lastEclipse } = run;
  return {
    seed: Math.floor(loreHash(run.seed, 1000 + stage) * 0x7fffffff),
    opts: { citadel: true, map: run.maps[stage], expedition: { stage, tyrant: run.tyrants[stage], blessings, vows, ember, ...(kit && { kit }), ...(lastEclipse && { lastEclipse }) } },
  };
}

/** createGame's options may come out of a replay file, so they are rebuilt with known types; null is no stage at all. */
export function sanitizeStage(raw) {
  if (!isRecord(raw) || !Number.isInteger(raw.stage) || raw.stage < 0 || raw.stage >= STAGES || !sim.BOSS_IDS.includes(raw.tyrant)) return null;
  const kit = Array.isArray(raw.kit) ? raw.kit.slice(0, PARTY).map((k) => {
    const relics = [...new Set(Array.isArray(k?.relics) ? k.relics : [])].filter((id) => sim.RELIC_IDS.includes(id)).slice(0, KIT_RELICS);
    return {
      kind: k?.kind, aspect: k?.aspect, relics, // createGame checks the kind and the Aspect, as it does a roster pick's
      empowered: relics.filter((id) => Array.isArray(k.empowered) && k.empowered.includes(id)),
      drafts: (Array.isArray(k?.drafts) ? k.drafts : []).slice(0, PARTY).map((cap) => (cap === 8 ? 8 : 6)),
    };
  }) : null;
  const ember = Number.isFinite(raw.ember) ? Math.max(1, Math.min(EMBER, raw.ember)) : EMBER;
  return { stage: raw.stage, tyrant: raw.tyrant, blessings: known(raw.blessings, BLESSINGS), vows: known(raw.vows, VOWS), ember, kit, lastEclipse: sim.ECLIPSE_IDS.includes(raw.lastEclipse) ? raw.lastEclipse : null };
}

/** What the run's Blessings and Vows set `key` to, all together: a multiplier's product or an amount's sum. Neutral with no run. */
const every = (s) => (s?.expedition ? [...s.expedition.blessings.map((id) => BLESSINGS[id]), ...s.expedition.vows.map((id) => VOWS[id])] : []);
export const runMult = (s, key) => every(s).reduce((n, row) => n * (row[key] ?? 1), 1);
export const runSum = (s, key) => every(s).reduce((n, row) => n + (row[key] ?? 0), 0);
export const hasBlessing = (s, id) => Boolean(s.expedition?.blessings.includes(id));
export const hasVow = (s, id) => Boolean(s.expedition?.vows.includes(id));

// Where Moored Guns stand: the first free cells of these, counted from the Ember's corner, the side facing mid-map first.
const GUN_CELLS = [[2, 2], [-3, 2], [2, -3], [-3, -3], [3, 0], [-4, 0]];

/** Makes a fresh Citadel match the run's stage: the nights go on from the last stage's, and the party brings its kit. */
export function beginStage(s, stage, { grantRelic, addStruct, dealDraft }) {
  const { kit, ember, lastEclipse, ...tag } = stage, T = s.teams[0];
  s.expedition = { ...tag, last: (stage.stage + 1) * STAGE_NIGHTS };
  s.wave = stage.stage * STAGE_NIGHTS;
  s.lastEclipse = lastEclipse; // the last stage's, so that two in a row still differ
  s.dayLength += runSum(s, 'day');
  s.timer = s.dayLength;
  T.scrap += runSum(s, 'scrap') + stage.stage * SUPPLIES;
  T.ember.hp = ember;
  if (hasVow(s, 'bare')) s.disabledStructs = ['wall'];
  const dmg = runMult(s, 'heroDmg');
  for (const h of s.heroes) {
    if (h.team !== 0) continue;
    h.hp = h.max = Math.round(h.max * runMult(s, 'heroHp'));
    if (dmg !== 1) h.damageDealtMult = dmg;
    const mine = kit?.[h.i];
    if (!mine) continue;
    for (const id of mine.relics) grantRelic(h, id, false);
    for (const id of mine.empowered) grantRelic(h, id, true);
    for (const cap of mine.drafts) dealDraft(s, h, cap);
  }
  let guns = runSum(s, 'turrets');
  for (const [dx, dy] of GUN_CELLS) {
    const cx = T.ember.x / sim.CELL + dx, cy = T.ember.y / sim.CELL + dy;
    if (!guns || ['terrain', 'bounds', 'occupied'].includes(sim.canBuild(s, 0, 'turret', cx, cy))) continue;
    const st = addStruct(s, 'turret', 0, cx, cy);
    st.tier = 2;
    st.hp = st.max = st.max * sim.TIER2 * runMult(s, 'structHp');
    st.cost = 0; // a gift: recycling it pays nothing
    guns--;
  }
}

/** A hero as the next stage will need it. A draft still open or waiting is owed there, under the cap it was dealt with. */
const kitOf = (h) => ({
  kind: h.kind, aspect: h.aspect ?? 0, relics: [...h.relics], empowered: [...h.empowered],
  drafts: h.draft ? [h.draft.mastery ? 6 : 8, ...(h.pendingCaps ?? [])] : [],
});

/** The run after its stage's match is over: on to a Waystation, won, or lost. */
export function finishStage(run, game) {
  if (run.status !== 'stage' || game.phase !== 'over') return run;
  const cleared = game.winner === 0, tyrant = (o) => o.type === run.tyrants[run.stage] && !o.dead && !o.mini && !o.mirage, party = game.heroes.slice(0, PARTY), T = game.teams[0], stats = { ...run.stats };
  for (const h of party) for (const key in stats) stats[key] += Math.round(h.stats[key]);
  const next = {
    ...run, stats, kit: party.map(kitOf), ember: Math.round(T.ember.hp), seconds: run.seconds + Math.round(game.t),
    nights: run.nights + Math.max(0, game.wave - run.stage * STAGE_NIGHTS - (game.dusk === undefined ? 0 : 1)), // the night it fell in was not held
    felled: run.felled + Number(cleared), lastEclipse: game.lastEclipse,
    slain: !cleared && game.wave >= game.expedition.last && !game.spawn.some(tyrant) && !game.enemies.some(tyrant),
  };
  if (!cleared) return { ...next, status: 'lost' };
  if (run.stage === STAGES - 1) return { ...next, status: 'won' };
  const earned = WAYSTATION.clear + Math.min(WAYSTATION.scrapMost, Math.floor(T.scrap * WAYSTATION.scrapShare)), salt = 10 + run.stage * 10;
  return {
    ...next, status: 'waystation', salvage: run.salvage + earned, earned,
    offers: {
      blessings: draw(Object.keys(BLESSINGS).filter((id) => !run.blessings.includes(id)), 3, run.seed, salt),
      vows: draw(Object.keys(VOWS).filter((id) => !run.vows.includes(id)), 2, run.seed, salt + 1),
      vowed: false,
      relics: next.kit.map((k, i) => draw(sim.RELIC_IDS.filter((id) => !k.relics.includes(id)), 3, run.seed, salt + 2 + i)),
      reforged: next.kit.map(() => false),
    },
  };
}

/** A Waystation order as a client may send it, rebuilt with known types; null is not one. `ready` is the server's to count. */
export function readExpeditionAction(raw) {
  if (!isRecord(raw)) return null;
  if (raw.type === 'reforge') return sim.RELIC_IDS.includes(raw.give) && sim.RELIC_IDS.includes(raw.take) ? { type: 'reforge', give: raw.give, take: raw.take } : null;
  if (raw.type === 'bless') return Object.hasOwn(BLESSINGS, raw.id) ? { type: 'bless', id: raw.id } : null;
  if (raw.type === 'vow') return Object.hasOwn(VOWS, raw.id) ? { type: 'vow', id: raw.id } : null;
  if (raw.type === 'kindle') return { type: 'kindle' };
  return raw.type === 'ready' && typeof raw.on === 'boolean' ? { type: 'ready', on: raw.on } : null;
}

/** Why the hero in this slot may not do that now, or null. A player reforges their own hero; the host spends for everybody. */
export function expeditionActionError(run, slot, action, host) {
  if (!action) return 'bad';
  if (run?.status !== 'waystation') return 'closed';
  if (!Number.isInteger(slot) || slot < 0 || slot >= PARTY) return 'seat';
  const { offers } = run;
  if (action.type === 'ready') return null;
  if (action.type === 'reforge') {
    if (offers.reforged[slot]) return 'done';
    return run.kit[slot].relics.includes(action.give) && offers.relics[slot].includes(action.take) ? null : 'offer';
  }
  if (!host) return 'not_host';
  if (action.type === 'kindle') return run.ember >= EMBER ? 'whole' : run.salvage < WAYSTATION.kindleCost ? 'salvage' : null;
  if (action.type === 'vow') return offers.vowed ? 'done' : offers.vows.includes(action.id) ? null : 'offer';
  if (run.blessings.includes(action.id)) return 'done';
  return !offers.blessings.includes(action.id) ? 'offer' : run.salvage < BLESSINGS[action.id].cost ? 'salvage' : null;
}

/** The run after an order expeditionActionError let through. */
export function applyExpeditionAction(run, slot, action) {
  const { offers } = run;
  if (action.type === 'reforge') {
    const swap = (list) => list.map((id) => (id === action.give ? action.take : id)); // in place, and so an empowered one stays empowered
    return {
      ...run, kit: run.kit.map((k, i) => (i === slot ? { ...k, relics: swap(k.relics), empowered: swap(k.empowered) } : k)),
      offers: { ...offers, reforged: offers.reforged.map((done, i) => done || i === slot) },
    };
  }
  if (action.type === 'kindle') return { ...run, salvage: run.salvage - WAYSTATION.kindleCost, ember: Math.min(EMBER, run.ember + WAYSTATION.kindle) };
  if (action.type === 'vow') return { ...run, vows: [...run.vows, action.id], offers: { ...offers, vowed: true } };
  if (action.type === 'bless') return { ...run, salvage: run.salvage - BLESSINGS[action.id].cost, blessings: [...run.blessings, action.id] };
  return run;
}

/** Off to the next stage. */
export const setOut = (run) => (run.status === 'waystation' ? { ...run, status: 'stage', stage: run.stage + 1, offers: null } : run);

/** The score and how it adds up: { parts: [{ label, points }], sum, mult, total }. */
export function scoreExpedition(run) {
  const tyrants = run.felled + Number(run.slain), parts = [
    { label: `${run.nights} of ${STAGES * STAGE_NIGHTS} nights held`, points: run.nights * SCORE.night },
    { label: `${tyrants} of ${STAGES} Tyrants felled`, points: tyrants * SCORE.tyrant },
    { label: `${run.ember} Ember health left`, points: Math.floor(run.ember * SCORE.ember) },
    { label: 'What the party did', points: computeRunScore({ stats: run.stats }) },
  ];
  const sum = parts.reduce((n, p) => n + p.points, 0), mult = VOW_SCORE ** run.vows.length;
  return { parts, sum, mult: Math.round(mult * 100) / 100, total: Math.round(sum * mult) };
}

/** "Stage 2 of 3, night 1", from a match of the run. By day it names the day before that night. */
export function stageLabel(s) {
  const n = Math.max(1, s.wave + Number(s.phase === 'day') - s.expedition.stage * STAGE_NIGHTS);
  return `Stage ${s.expedition.stage + 1} of ${STAGES}, ${s.phase === 'day' ? 'day' : 'night'} ${n}`;
}
