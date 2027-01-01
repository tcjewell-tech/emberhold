// The story campaign's screens: the War Table (save slots, the island map, the two books, the acts and their missions,
// the mission briefing, the choice of a doctrine, the Hold's upgrades, the Relic Vault, the Salvage Record and the films), the strip a mission
// shows over the match (phase, objectives, the comms box, the horn), and the debrief when it ends.
//
// As in hud.js, every node is built with createElement, textContent and replaceChildren: no markup strings, so a
// save's name or a line from the wire can never become markup. No colour is written here either: a speaker's
// colour reaches CSS as the --speaker variable, set to one of the page's own tokens, and everything else is a
// class the stylesheet paints.
//
// The view-model helpers are pure and exported, so Node tests them without a page. The controllers need only
// document.createElement and a container. Each returns { root, update, destroy }, keeps no timers (the client
// passes a clock to update), and never talks to the server: what the player asks for goes out through callbacks.

import { el, clear, btn, copyText, formatDuration, heroAspectLabel, buildShareUrl } from './hud.js';
import {
  CAMPAIGN_ACTS, CAMPAIGN_FILMS, DIFFICULTIES, DOCTRINES, HOLD_UPGRADES, MEDALS, MISSION_IDS, RECORD_IDS, TALE_IDS, SAVE_SLOTS,
  getMission, missionHeroes, nextMissionId, usesDoctrine, vaultSize,
} from './campaign.js';
import {
  SPEAKERS, MISSION_SCRIPTS, SALVAGE_RECORDS, REMEMBRANCE_LORE, TRAVELER_JOURNAL, ISLAND_REGIONS, getDialogue,
} from './campaign-lore.js';
import { drawPortrait, drawIslandWarTable, hitTestWarTable } from './campaign-art.js';
import { HEROES, HERO_ASPECTS, HERO_IDS, RELICS, STRUCTS } from './sim.js';

// ---- Small shared pieces ------------------------------------------------------------------------

const isRecord = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const count = (n) => (Number.isFinite(n) && n > 0 ? Math.floor(n) : 0);
const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;
const list = (v) => (Array.isArray(v) ? v : []);
/** A table lookup that a wire string such as "constructor" cannot reach past. */
const own = (table, key) => (typeof key === 'string' && isRecord(table) && Object.hasOwn(table, key) ? table[key] : undefined);
/** Text from the wire or a save on one line, without control or direction-override characters. */
function plain(value, limit = 160) {
  if (typeof value !== 'string') return '';
  const clean = value.slice(0, limit * 4).replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g, ' ');
  return Array.from(clean.replace(/\s+/g, ' ').trim()).slice(0, limit).join('').trim();
}

function setText(node, text) {
  const t = String(text);
  if (node.textContent !== t) node.textContent = t;
}
function toggleClass(node, cls, on) {
  if (node.classList.contains(cls) !== on) node.classList.toggle(cls, on);
}
function pressed(node, on) {
  node.setAttribute('aria-pressed', String(on));
  toggleClass(node, 'selected', on);
  return node;
}
function show(node, on) {
  if (node.hidden !== !on) node.hidden = !on;
}
/** A label over a control, as the other sheets lay their fields out. */
function field(label, control) {
  const wrap = el('label', 'field');
  wrap.append(el('span', 'fieldLabel', label), control);
  return wrap;
}
function textInput(cls, attrs = {}) {
  const node = el('input', cls);
  node.type = 'text';
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, String(value));
  return node;
}
function tickBox(label, checked, onChange) {
  const wrap = el('label', 'tick'), box = el('input');
  box.type = 'checkbox';
  box.checked = checked;
  box.addEventListener('change', () => onChange(box.checked));
  wrap.append(box, el('span', '', label));
  return { wrap, box };
}
const call = (fn, ...args) => (typeof fn === 'function' ? fn(...args) : undefined);

// ---- Words --------------------------------------------------------------------------------------

export const ERA_LABELS = Object.freeze({ '187D': '187 D.', '262D': '262 D.', '263D': '263 D.', tales: "Travelers' Tales" });
/** The two books of the story. The tales are told beside both. */
export const BOOKS = Object.freeze({ 1: 'Book I', 2: 'Book II: The Long Thaw' });
const BOOK_ONE_END = 'c12_citadel', BOOK_TWO_START = 'c13_pear_whip';
const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V', 'VI'];
const MEDAL_NAMES = Object.freeze({ none: 'No medal', bronze: 'Bronze', silver: 'Silver', gold: 'Gold' });
export const medalLabel = (medal) => own(MEDAL_NAMES, medal) ?? MEDAL_NAMES.none;
const medalOf = (medal) => (MEDALS.includes(medal) ? medal : 'none');

/** The horn's calls, in the order the buttons stand. */
export const HORN_LABELS = Object.freeze({ hearth: 'Hearth', well: 'Well', raid: 'Raid', level: 'Level' });
const HORN_HINTS = Object.freeze({
  hearth: 'Two short notes: everyone home to the Ember.',
  well: 'One falling note: everyone to the Well.',
  raid: 'One long rising note: go out and raid.',
  level: 'One long level note: every hold, together.',
});

/** What the server said no with, in words: the `why` of a denied startCampaign and the `error` of a campaignResult. */
export const CAMPAIGN_NOTES = Object.freeze({
  bad: 'That mission could not be started.',
  key: 'The server did not know this browser. Reload the page.',
  full: 'The server has no room for another campaign right now.',
  slow_down: 'Too many rooms are open from your address. Leave one, or wait a minute and try again.',
  rooms: 'Too many rooms are open on your network. Leave one, or try again soon.',
  not_host: 'Only the host can do that.',
  campaign: 'The mission sets the rules of this room.',
  canon: 'The story fixes the heroes of this mission. Turn on the Traveler\'s Pack to take another.',
  out: 'That hold is not in this mission.',
  no_campaign: 'No mission is running.',
  not_seated: 'Take a seat first.',
  paused: 'The mission is paused.',
  busy: 'Too many orders at once. Try again.',
  nothing_said: 'Nobody is speaking.',
  no_cutscene: 'No scene is playing.',
  not_skippable: 'This scene cannot be skipped.',
  won: 'The mission is won.',
  no_checkpoint: 'No checkpoint is kept yet.',
  not_won: 'Win this mission first.',
  last_mission: 'That was the last mission.',
  doctrine: 'The next mission needs a doctrine, and this browser has no save to choose one in. Go back to the War Table.',
  over: 'The mission is over.',
  no_such_call: 'The horn has no such call here.',
  cooling: 'The horn-blower needs a breath.',
  tales_need_it: 'A Travelers\' Tale needs the Traveler\'s Pack.',
});
export const campaignNote = (code) => own(CAMPAIGN_NOTES, code) ?? 'The server said no.';

const UPGRADE_HINTS = Object.freeze({
  empty: 'Start a save first.', unknown: 'Not for sale.', owned: 'Owned', salvage: 'Not enough Salvage.',
});

// ---- Pure view-models ---------------------------------------------------------------------------

/** A speaker for a comms box: its name, title and the page token that colours it. An unknown key shows itself. */
export function speakerView(key) {
  const s = own(SPEAKERS, key), id = plain(typeof key === 'string' ? key : '', 40);
  if (!s) return { id, name: id || 'Unknown', title: '', token: '--gold', known: false };
  return { id: s.id, name: s.name, title: s.title ?? '', token: /^--[a-z0-9-]+$/.test(s.colorToken ?? '') ? s.colorToken : '--gold', known: true };
}

/** One line of dialogue as the boxes show it. */
function dialogueLine(raw) {
  const who = speakerView(raw?.speaker);
  return { speaker: who, portrait: typeof raw?.portrait === 'string' ? raw.portrait : who.id, tone: typeof raw?.tone === 'string' ? raw.tone : '', text: plain(raw?.text, 600) };
}

/** The act tabs: Prologue (187 D.), Acts I to IV (262 D.), Acts V and VI (263 D.) and the Travelers' Tales. book: 1, 2, or null for the tales, which both books show. */
export function campaignActTabs() {
  return CAMPAIGN_ACTS.map((a, k) => {
    const tales = a.era === 'tales';
    const label = tales ? "Travelers' Tales" : k === 0 ? 'Prologue' : `Act ${ROMAN[a.number ?? k] ?? k}`;
    return { id: a.id, label, era: ERA_LABELS[a.era] ?? '', title: a.title, pack: tales, book: tales ? null : a.book, missions: [...a.missions] };
  });
}

const isDone = (store, id) => Boolean(store?.active?.()?.missions?.[id]);
/** The line under the two books: what opens the second, or that it is open and not begun. '' once it is under way. */
export function bookNote(store, book) {
  const end = getMission(BOOK_ONE_END).title;
  if (!isDone(store, BOOK_ONE_END)) return book === 2 ? `Book II opens when ${end} is done.` : '';
  if (isDone(store, BOOK_TWO_START)) return '';
  return book === 2 ? 'The Citadel stands, and its fire has not been struck. The story goes on here, on the twenty-eighth night.' : 'The story goes on. Book II, The Long Thaw, is open.';
}

/** Why a mission cannot be played from this save, in words, or '' when it can. */
export function lockHint(store, missionId) {
  const m = getMission(missionId), slot = store?.active?.();
  if (!m) return 'Unknown mission.';
  if (!slot) return 'Start a save to play.';
  if (store.isUnlocked(missionId)) return '';
  if (m.act === 'tales') {
    if (!slot.travelerPack) return 'Turn on the Traveler\'s Pack to hear this tale.';
    return isDone(store, m.after) ? 'Choose a doctrine first.' : `Told after ${getMission(m.after)?.title ?? 'its chapter'}.`;
  }
  const act = CAMPAIGN_ACTS.find((a) => a.id === m.act), all = CAMPAIGN_ACTS.filter((a) => a.era !== 'tales').flatMap((a) => a.missions);
  const before = getMission(all[all.indexOf(m.id) - 1]);
  if (usesDoctrine(m) && before && slot.missions?.[before.id]) return 'Choose a doctrine first.';
  return before ? `Finish ${before.title} first.` : `Finish ${act?.title ?? 'the act before'} first.`;
}

/** The missions of one act as the list shows them. */
export function missionRows(store, actId) {
  const act = CAMPAIGN_ACTS.find((a) => a.id === actId) ?? CAMPAIGN_ACTS[0], slot = store?.active?.() ?? null, next = store?.nextMission?.() ?? null;
  return act.missions.map((id, k) => {
    const m = getMission(id), medal = medalOf(slot?.missions?.[id]?.medal), locked = !slot || !store.isUnlocked(id);
    return {
      id, number: k + 1, title: m?.title ?? id, summary: m?.summary ?? '', medal, done: medal !== 'none', locked,
      hint: locked ? lockHint(store, id) : '', next: id === next, tale: m?.era === 'tales',
      best: slot?.missions?.[id]?.best ? formatDuration(slot.missions[id].best) : '', ironVow: slot?.missions?.[id]?.ironVow === true,
    };
  });
}

/** The state drawIslandWarTable and hitTestWarTable read, from the active save. */
export function warTableState(store, view = {}) {
  const slot = store?.active?.() ?? null, next = store?.nextMission?.() ?? null;
  const act = CAMPAIGN_ACTS.find((a) => a.id === view.actId), book = act?.era === 'tales' ? (view.book === 2 ? 2 : 1) : act?.book ?? 1;
  const missions = CAMPAIGN_ACTS.flatMap((a) => a.missions).map((id) => {
    const medal = medalOf(slot?.missions?.[id]?.medal);
    return { id, medal, done: medal !== 'none', locked: !slot || !store.isUnlocked(id), active: id === next };
  });
  return {
    missions, selected: typeof view.selected === 'string' ? view.selected : null, hover: view.hover ?? null,
    book, era: act?.era === '187D' ? '187D' : book === 2 ? '263D' : '262D', dock: { locked: !slot?.travelerPack },
  };
}

/** The kinds of objective that are guards: true so far, and able to go back to false. */
const GUARD_KINDS = ['ember', 'cradle', 'deaths'];
function guardIds(missionId) {
  const m = getMission(missionId), ids = new Set();
  for (const o of [...list(m?.bonus), ...list(m?.phases).flatMap((p) => list(p?.objectives))]) if (GUARD_KINDS.includes(o?.kind)) ids.add(o.id);
  return ids;
}

/**
 * The objectives of a mission's snapshot (or of its outcome), a row each. state: 'done', 'open', and for a guard
 * 'holding' (true so far) or 'missed'. A guard is never 'done' before the mission ends, because it can still break.
 * One the mission stopped waiting for says 'done', not a count that falls short.
 */
export function objectiveRows(campaign) {
  const guards = guardIds(campaign?.missionId), over = Boolean(campaign?.outcome);
  return list(campaign?.objectives).filter(isRecord).map((o) => {
    const guard = guards.has(o.id), done = o.done === true, target = count(o.target), cur = Math.min(count(o.cur), target || count(o.cur));
    const state = guard ? (done ? (over ? 'done' : 'holding') : 'missed') : done ? 'done' : 'open';
    const tally = guard ? (done ? (over ? 'held' : 'holding') : 'missed') : target > 1 && !(done && cur < target) ? `${cur}/${target}` : done ? 'done' : '';
    return { id: plain(String(o.id ?? ''), 40), label: plain(o.label, 80), state, tally, optional: o.optional === true, guard };
  });
}

/** The horn calls a mission has: the snapshot's own list if it carries one, else the mission record's. */
export function hornCalls(campaign) {
  const calls = Array.isArray(campaign?.horns) ? campaign.horns : getMission(campaign?.missionId)?.horns ?? ['hearth', 'well', 'raid'];
  return Object.keys(HORN_LABELS).filter((id) => calls.includes(id));
}

/** The Hold's upgrades for the active save: what each costs, what it needs and whether Buy would work. */
export function upgradeRows(store) {
  const slot = store?.active?.() ?? null;
  return HOLD_UPGRADES.map((u) => {
    const error = typeof store?.upgradeError === 'function' ? store.upgradeError(u.id) : 'empty', needs = getMission(u.needs.mission)?.title ?? u.needs.mission;
    const hint = error === 'mission' ? `Finish ${needs} first.` : error === 'medals' ? `Needs ${plural(u.needs.medals, 'medal point')}.` : own(UPGRADE_HINTS, error) ?? '';
    return {
      id: u.id, name: u.name, desc: u.desc, cost: u.cost, owned: error === 'owned', canBuy: error === null, error, hint,
      needs: u.needs.medals ? `${needs} · ${plural(u.needs.medals, 'medal point')}` : needs, have: slot?.salvage ?? 0,
    };
  });
}

/** The three doctrines for the active save: whose each is, what they want, what it does, and whether it may be chosen now. */
export function doctrineRows(store) {
  const chosen = store?.active?.()?.doctrine ?? null;
  return DOCTRINES.map((d) => {
    const error = typeof store?.doctrineError === 'function' ? store.doctrineError(d.id) : 'empty';
    return { id: d.id, name: d.name, captain: speakerView(d.speaker), want: d.want, desc: d.desc, chosen: d.id === chosen, canChoose: error === null && d.id !== chosen, error };
  });
}

const holdName = (hold) => (typeof hold === 'string' ? hold : typeof hold?.name === 'string' ? hold.name : '');
/** A Remembrance (a Relic and whose it was) as the Vault and the Codex show it. */
function remembrance(id) {
  const lore = own(REMEMBRANCE_LORE, id), relic = own(RELICS, id);
  return {
    id, name: lore?.name ?? relic?.name ?? id, text: relic?.text ?? '', owner: lore?.owner ?? '', hold: holdName(lore?.hold),
    ledger: lore?.ledger ?? '', memory: lore?.memory ?? '', kind: lore?.kind ?? 'relic', req: list(lore?.req),
  };
}

/** The Relic Vault of the active save: every Remembrance in it, and how many shelves a mission carries. */
export function vaultRows(store) {
  const slot = store?.active?.() ?? null, shelves = vaultSize(slot?.upgrades ?? []);
  const rows = list(slot?.vault).map((id) => ({ ...remembrance(id), equipped: slot.equipped.includes(id) }));
  return { shelves, equipped: list(slot?.equipped).length, rows };
}

/** The equipped list after a press on one Relic: off if it was on; on, and the oldest off if every shelf is full. */
export function toggleEquip(equipped, id, shelves) {
  const now = list(equipped).filter((v) => v !== id);
  if (now.length !== list(equipped).length) return now;
  return [...now, id].slice(-Math.max(1, count(shelves)));
}

/**
 * Everything the Salvage Record Codex holds, in three shelves: the Salvage Records, the Remembrances and the
 * Traveler's Journal. An entry the save has not earned is listed sealed, with how it is opened.
 */
export function codexEntries(store) {
  const slot = store?.active?.() ?? null, records = list(slot?.records), vault = list(slot?.vault);
  const salvage = RECORD_IDS.map((id, k) => {
    const r = own(SALVAGE_RECORDS, id), unlocked = records.includes(id), from = getMission(r?.unlockMissionId)?.title;
    return {
      id, shelf: 'record', unlocked, number: r?.index ?? k + 1, title: unlocked ? r?.title ?? id : `Record ${r?.index ?? k + 1}`,
      header: r?.archivalHeader ?? '', date: r?.sourceDate ?? '', author: r?.author ?? '', summary: r?.summary ?? '',
      paragraphs: unlocked ? list(r?.paragraphs) : [], note: unlocked ? r?.marginNote ?? '' : '',
      hint: unlocked ? '' : from ? `Sealed. Recovered in ${from}.` : 'Sealed.',
    };
  });
  const remembrances = Object.keys(REMEMBRANCE_LORE).map((id) => {
    const r = remembrance(id), unlocked = r.kind === 'synergy' ? r.req.length > 0 && r.req.every((v) => vault.includes(v)) : vault.includes(id);
    return {
      id, shelf: 'remembrance', unlocked, title: r.name, header: r.ledger, date: '', author: r.owner, summary: r.text,
      paragraphs: unlocked && r.memory ? [r.memory] : [], note: unlocked && r.hold ? `Hold: ${r.hold}` : '',
      hint: unlocked ? '' : r.kind === 'synergy' ? 'Two Remembrances that answer each other. Recover both.' : 'Not yet in the Vault.',
    };
  });
  const journal = TALE_IDS.map((missionId, k) => {
    const j = own(TRAVELER_JOURNAL, missionId), unlocked = records.includes(j?.id);
    return {
      id: j?.id ?? missionId, shelf: 'journal', unlocked, number: k + 1, title: unlocked ? j?.title ?? missionId : `Tale ${k + 1}`,
      header: j?.setting ?? '', date: '', author: j?.teller ?? '', summary: '', paragraphs: unlocked ? list(j?.paragraphs) : [],
      note: unlocked ? j?.caveat ?? '' : '', hint: unlocked ? '' : `Sealed. Told in ${getMission(missionId)?.title ?? 'a Travelers\' Tale'}.`,
    };
  });
  return { salvage, remembrances, journal, found: salvage.filter((e) => e.unlocked).length, total: salvage.length };
}

/** The films gallery: every film of the campaign, and whether this save has reached it. */
export function filmRows(store) {
  const slot = store?.active?.() ?? null;
  return Object.values(CAMPAIGN_FILMS).map((f) => {
    const m = getMission(f.mission), seen = f.kind === 'canon' || Boolean(slot?.missions?.[f.mission]) || (f.when === 'start' && Boolean(store?.isUnlocked?.(f.mission)));
    const mission = m?.title ?? (f.when === 'skirmish' ? 'Skirmish ending' : f.mission ?? '');
    return { id: f.id, title: f.title, kind: f.kind, when: f.when, mission, open: seen, hint: seen ? '' : `Plays in ${m?.title ?? 'a later mission'}.` };
  });
}

/** The save slots bar: three rows, an empty one saying so. */
export function slotRows(store) {
  const rows = list(store?.list?.());
  return Array.from({ length: SAVE_SLOTS }, (_, index) => {
    const r = rows[index];
    if (!r || r.empty) return { index, empty: true, active: Boolean(r?.active), name: `Slot ${index + 1}`, detail: 'Empty' };
    const diff = own(DIFFICULTIES, r.difficulty)?.name ?? 'Veteran';
    return {
      index, empty: false, active: r.active, name: plain(r.name, 24) || 'Keeper', difficulty: diff,
      detail: `${diff} · ${plural(r.done, 'mission')} · ${plural(r.medals, 'medal point')} · ${plural(r.records, 'record')}`,
    };
  });
}

/** All that counts for the medal: the mission's bonus, and what its phases ask but do not insist on. */
const medalGoals = (m) => [...new Set([...list(m.bonus), ...list(m.phases).flatMap((p) => list(p?.objectives)).filter((o) => o?.optional === true || o?.orElse)].map((o) => plain(o?.label, 80)).filter(Boolean))];

/** The briefing of one mission: its script, where it is, who speaks and what the story recommends. */
export function briefingView(store, missionId) {
  const m = getMission(missionId), script = own(MISSION_SCRIPTS, missionId), slot = store?.active?.() ?? null;
  if (!m) return null;
  const region = own(ISLAND_REGIONS, script?.region), eras = region?.eras ?? {}, era = m.era === 'tales' ? '262D' : m.era;
  return {
    id: m.id, title: m.title, subtitle: script?.subtitle ?? '', era: ERA_LABELS[m.era] ?? '', summary: m.summary ?? script?.summary ?? '',
    region: region ? { name: region.name, tooltip: region.tooltip ?? '', lore: eras[era] ?? eras['262D'] ?? eras['263D'] ?? '' } : null,
    lines: list(script?.briefing).map(dialogueLine), bonus: medalGoals(m),
    hero: Number.isInteger(m.hero) && m.hero >= 0 && m.hero < HERO_IDS.length ? m.hero : 0,
    ready: list(m.phases).length > 0, locked: !slot || !store.isUnlocked(missionId), hint: lockHint(store, missionId),
    tale: m.era === 'tales', medal: medalOf(slot?.missions?.[missionId]?.medal),
  };
}

const LATE_TRAVELERS = ['kestrel', 'loom', 'vesper'];
/**
 * The heroes a seat may be given in a mission: the five of the story, and with the Traveler's Pack on its travelers.
 * The three of Book II come only where the mission lets them in and once a tale has put them in the save's `pack`.
 */
export function mantleChoices(travelerPack, mission = null, pack = []) {
  return missionHeroes(mission, travelerPack).filter((kind) => !LATE_TRAVELERS.includes(kind) || pack.includes(kind)).map((kind) => ({
    kind, name: HEROES[kind].name, role: HEROES[kind].role ?? '', traveler: !HERO_IDS.includes(kind),
    // campaign.js takes a classic hero's Thaw third only in a mission with the Thaw's kit
    aspects: list(own(HERO_ASPECTS, kind)).slice(0, mission?.thawKit ? 3 : 2).map((a, index) => ({ index, name: a.name, label: heroAspectLabel(kind, index) })),
  }));
}

const REWARD_NAMES = (id) => own(HEROES, id)?.name ?? own(STRUCTS, id)?.name ?? id;
const recordTitle = (id) => own(SALVAGE_RECORDS, id)?.title ?? Object.values(TRAVELER_JOURNAL).find((j) => j.id === id)?.title ?? id;

/** What a win opens beyond the next mission: the second book, the captains' question, or the end of it. */
const INVITES = Object.freeze({
  [BOOK_ONE_END]: 'The story does not end here. Book II, The Long Thaw, goes on from the twenty-eighth night.',
  c16_three_weights: 'Three captains, three answers. The next mission begins with a choice between them.',
  c20_first_thaw: 'The Long Thaw is told. From now on you can change your doctrine at the War Table whenever you like.',
});

/**
 * A finished mission as the debrief shows it. outcome: the server's campaignOutcome. gains: what the save took from
 * it (store.recordResult's answer), or null for a guest with no save, who is shown what was earned and told so.
 */
export function debriefView(outcome, gains = null) {
  if (!isRecord(outcome)) return null;
  const m = getMission(outcome.missionId), won = outcome.outcome === 'victory', medal = won ? medalOf(outcome.medal) : 'none';
  const objectives = objectiveRows({ missionId: outcome.missionId, objectives: outcome.objectives, outcome: outcome.outcome || 'defeat' });
  const saved = isRecord(gains), rewards = [];
  if (won) {
    const salvage = saved ? count(gains.salvage) : count(outcome.salvage);
    if (salvage) rewards.push({ kind: 'salvage', label: 'Salvage', text: `+${salvage}` });
    else if (saved) rewards.push({ kind: 'salvage', label: 'Salvage', text: 'Already paid for this medal' });
    for (const id of list(saved ? gains.records : outcome.recordsUnlocked)) rewards.push({ kind: 'record', label: 'Salvage Record', text: recordTitle(id) });
    for (const id of list(saved ? gains.relics : outcome.relicRewards)) rewards.push({ kind: 'relic', label: 'Relic for the Vault', text: remembrance(id).name });
    for (const id of list(saved && !gains.first ? [] : outcome.upgradesEarned)) rewards.push({ kind: 'upgrade', label: 'Hold upgrade opened', text: HOLD_UPGRADES.find((u) => u.id === id)?.name ?? id });
    for (const id of list(saved ? gains.pack : outcome.packUnlocks)) rewards.push({ kind: 'pack', label: 'Traveler\'s Pack', text: REWARD_NAMES(id) });
  }
  const script = own(MISSION_SCRIPTS, outcome.missionId), st = isRecord(outcome.stats) ? outcome.stats : {};
  const lines = [...list(getDialogue(outcome.missionId, won ? 'victory' : 'defeat')), ...(won ? list(script?.debriefing) : [])].map(dialogueLine).filter((l) => l.text);
  return {
    missionId: m?.id ?? null, title: m?.title ?? 'Mission', won, medal, heading: won ? 'Victory' : 'Defeat',
    difficulty: own(DIFFICULTIES, outcome.difficulty)?.name ?? 'Veteran', failure: won ? '' : plain(typeof outcome.failure === 'string' ? outcome.failure : '', 120),
    objectives, done: objectives.filter((o) => o.state === 'done').length, rewards, lines, saved,
    newBest: saved && gains.first === true,
    stats: [
      ['Time', formatDuration(count(st.seconds))], ['Kills', String(count(st.kills))], ['Falls', String(count(st.deaths))],
      ['Ember', `${Math.min(100, count(st.ember))}%`], ['Retries', String(count(st.retries))],
    ],
    canNext: won && Boolean(m && nextMissionId(m.id)), canRetry: !won, invite: won ? own(INVITES, m?.id) ?? '' : '',
  };
}

/** A finished mission in three plain lines: for the tests, and for whoever wants to copy it. */
export function formatCampaignSummary(outcome, gains = null) {
  const v = debriefView(outcome, gains);
  if (!v) return '';
  const head = [v.title, v.difficulty, v.heading, ...(v.won ? [`${medalLabel(v.medal)} medal`] : [])].join(' · ');
  const st = Object.fromEntries(v.stats);
  const play = `Objectives ${v.done}/${v.objectives.length} · ${st.Time} · ${plural(Number(st.Kills), 'kill')} · ${plural(Number(st.Falls), 'fall')} · Ember ${st.Ember}`;
  const got = v.rewards.length ? v.rewards.map((r) => (r.kind === 'salvage' ? `${r.text} Salvage` : `${r.label}: ${r.text}`)).join(' · ') : v.won ? 'Nothing new' : v.failure || 'The hold fell';
  return [head, play, v.saved || !v.won ? got : `${got} · not saved: no save slot`].join('\n');
}

// ---- Shared DOM pieces --------------------------------------------------------------------------

/** A speaker's portrait on a canvas of its own, `size` across. */
function portraitCanvas(speakerId, size = 48, opts) {
  const c = el('canvas', 'portrait');
  c.width = c.height = size;
  c.setAttribute('aria-hidden', 'true');
  drawPortrait(c.getContext?.('2d') ?? null, speakerId, 0, 0, size, opts);
  return c;
}

function medalBadge(medal) {
  const m = medalOf(medal), node = el('span', m === 'none' ? 'medal medal-none' : `medal medal-${m}`, m === 'none' ? '' : medalLabel(m));
  if (m !== 'none') node.setAttribute('title', `${medalLabel(m)} medal`);
  return node;
}

/** A line of dialogue: the portrait, who speaks (in their colour) and what they say. */
function dialogueRow(line, size = 48) {
  const row = el('div', 'campLine'), who = el('div', 'campWho');
  row.style.setProperty('--speaker', `var(${line.speaker.token})`);
  who.append(el('b', 'campName', line.speaker.name));
  if (line.speaker.title) who.append(el('em', 'campTitle', line.speaker.title));
  const words = el('div', 'campWords');
  words.append(who, el('p', 'campText', line.text));
  row.append(portraitCanvas(line.portrait, size, { tone: line.tone }), words);
  return row;
}

/** An objective as a list item: its state is a class the stylesheet paints, and a word for a reader that sees none. */
function objectiveItem(o) {
  const li = el('li', `campObj ${o.state}${o.optional ? ' optional' : ''}`);
  li.append(el('span', 'campObjLabel', o.optional ? `Bonus: ${o.label}` : o.label));
  if (o.tally) li.append(el('span', 'campObjTally', o.tally));
  return li;
}

/** Three buttons, one a difficulty, the chosen one pressed. onPick is given the id. */
function difficultyPicker(current, onPick) {
  const wrap = el('div', 'campDiff'), row = el('div', 'row'), chosen = own(DIFFICULTIES, current) ?? DIFFICULTIES.veteran;
  for (const d of Object.values(DIFFICULTIES)) {
    const b = pressed(btn(d.name, () => onPick(d.id), 'campDiffBtn'), d.id === chosen.id);
    b.setAttribute('title', d.desc);
    row.append(b);
  }
  wrap.append(row, el('p', 'note', chosen.desc));
  return wrap;
}

/** The three doctrines side by side: whose each is, what they want, what it does, and one button. onChosen() is called after a choice is saved. */
function doctrineCards(store, onChosen) {
  const wrap = el('div', 'campDoctrines');
  for (const d of doctrineRows(store)) {
    const card = el('section', `campDoctrine${d.chosen ? ' chosen' : ''}`), who = el('div', 'campDoctrineWho'), names = el('div', 'campWords');
    card.style.setProperty('--speaker', `var(${d.captain.token})`);
    names.append(el('b', 'campName', d.captain.name), el('em', 'campTitle', d.captain.title));
    who.append(portraitCanvas(d.captain.id, 64), names);
    const pick = btn(d.chosen ? 'Chosen' : 'Choose', () => { if (store.chooseDoctrine(d.id).ok) onChosen(d); }, d.canChoose ? 'primary campChoose' : 'campChoose');
    pick.setAttribute('aria-label', `${d.chosen ? 'Chosen' : 'Choose'}: ${d.name}`);
    pick.disabled = !d.canChoose;
    card.append(who, el('h3', '', d.name), el('p', 'campText', `“${d.want}”`), el('p', 'campDoctrineDoes', d.desc), pick);
    wrap.append(card);
  }
  return wrap;
}
const DOCTRINE_NOTE = 'The cutting goes up whichever you choose. What changes is how your hold fights: in every mission of Act VI and the two tales beside it. Your choice stands until First Thaw is done.';

// ---- The Salvage Record Codex -------------------------------------------------------------------

const CODEX_SHELVES = Object.freeze([['salvage', 'The Salvage Record'], ['remembrances', 'Remembrances'], ['journal', "The Traveler's Journal"]]);

/**
 * The Codex: the Salvage Records with their archival headers and margin notes, the Remembrances (whose each
 * Relic was) and the Traveler's Journal, read from the active save.
 * createSalvageCodexUI({ container, store }) -> { root, update(), destroy() }
 */
export function createSalvageCodexUI({ container, store } = {}) {
  const root = el('div', 'campCodex');
  const tally = el('p', 'note'), shelves = el('div', 'campShelves'), reader = el('article', 'campReader');
  root.append(tally, shelves, reader);
  container?.append(root);
  let chosen = null;

  function read(entry) {
    clear(reader);
    if (!entry) return;
    reader.append(el('h3', 'campReaderTitle', entry.title));
    if (!entry.unlocked) return void reader.append(el('p', 'empty', entry.hint));
    if (entry.header) reader.append(el('p', 'campArchive', entry.header));
    const meta = [entry.date, entry.author].filter(Boolean).join(' · ');
    if (meta) reader.append(el('p', 'campMeta', meta));
    if (entry.summary) reader.append(el('p', 'campSummary', entry.summary));
    for (const text of entry.paragraphs) reader.append(el('p', 'campPara', text));
    if (entry.note) {
      const aside = el('aside', 'campMargin');
      aside.append(el('b', '', entry.shelf === 'journal' ? 'Caveat' : 'In the margin'), el('p', '', entry.note));
      reader.append(aside);
    }
  }

  function update() {
    const data = codexEntries(store), all = CODEX_SHELVES.flatMap(([key]) => data[key]);
    const entry = all.find((e) => e.id === chosen) ?? all.find((e) => e.unlocked) ?? all[0] ?? null;
    chosen = entry?.id ?? null;
    setText(tally, `${data.found} of ${data.total} Salvage Records recovered.`);
    clear(shelves);
    for (const [key, title] of CODEX_SHELVES) {
      const shelf = el('section', 'campShelf'), entries = el('div', 'campEntries');
      for (const e of data[key]) {
        const b = btn(e.shelf === 'record' ? `${e.number}. ${e.title}` : e.title, () => { chosen = e.id; update(); }, e.unlocked ? 'campEntry' : 'campEntry sealed');
        entries.append(pressed(b, e.id === chosen));
      }
      shelf.append(el('h3', '', title), entries);
      shelves.append(shelf);
    }
    read(entry);
  }

  update();
  return { root, update, destroy: () => root.remove() };
}

// ---- The War Table ------------------------------------------------------------------------------

const HUB_TABS = Object.freeze([['table', 'War Table'], ['hold', 'Hold Upgrades'], ['vault', 'Relic Vault'], ['codex', 'Salvage Record'], ['films', 'Films']]);
const MAP_SIZE = 400; // the island's canvas, square: its art is drawn two pixels to the block at this size
const PASSCODE_MAX = 24;

/**
 * The campaign's hub sheet.
 * createWarTableUI({ container, store, art, callbacks }) -> { root, update(state), destroy() }
 *   store      createCampaignStore's
 *   art        optional: (canvas) => a kit with warTable(w, h, state, now), as createCampaignArt gives. Without it
 *              the island is drawn with drawIslandWarTable on the canvas's own context.
 *   callbacks  onLaunch(message): a startCampaign message, with `passcode`; the client adds its key and name and sends.
 *              onFilm(id): play one of CAMPAIGN_FILMS. onClose(). onCreate(): a save was begun.
 *   update({ now, room, guest, status, kind, refresh, baseUrl }): now is a clock in ms for the map; room the campaign room
 *              we are in ({ code }): a mission begun here is that room's next one, and its host's to begin; guest: we are not
 *              its host; status a line to show (kind 'good' or 'bad'); refresh: true
 *              reads the save again (after a result was recorded, a profile imported or the mission packs loaded).
 */
export function createWarTableUI({ container, store, art, callbacks = {} } = {}) {
  const root = el('div', 'campHub ui');
  let tab = 'table', book = 1, choosing = false, actId = CAMPAIGN_ACTS[0].id, wins = 0, selected = null, hover = null, pinned = '', now = 0, room = null, guest = false, baseUrl = null;
  let armed = -1, editing = -1, renaming = false;
  const draft = { name: '', difficulty: 'veteran', travelerPack: false };
  const pick = { seat: 0, kind: HERO_IDS[0], aspect: 0, coop: false, players: HERO_IDS.length, passcode: '', open: false };

  // -- the frame
  const head = el('div', 'campHead'), salvage = el('span', 'campSalvage');
  const close = btn('Close', () => call(callbacks.onClose), 'close');
  head.append(el('h2', '', 'The War Table'), salvage, close);
  const slotsBar = el('div', 'campSlots'), tabs = el('div', 'tabs'), status = el('p', 'status'), roomBox = el('div', 'campRoom');
  status.setAttribute('role', 'status');
  tabs.setAttribute('role', 'tablist');
  const body = el('div', 'campBody');
  root.append(head, slotsBar, tabs, status, roomBox, body);

  // -- the War Table tab: the island, the acts and their missions, the briefing
  const canvas = el('canvas', 'campMapCanvas');
  canvas.width = canvas.height = MAP_SIZE;
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', 'The island of Emberhold. The missions are also in the list beside it.');
  const kit = typeof art === 'function' ? art(canvas) : null, ctx = kit ? null : canvas.getContext?.('2d') ?? null;
  const tip = el('p', 'campTip');
  const mapBox = el('div', 'campMap');
  mapBox.append(canvas, tip);
  const bookTabs = el('div', 'tabs campBooks'), bookLine = el('p', 'campBookNote');
  bookTabs.setAttribute('role', 'tablist');
  const actTabs = el('div', 'tabs campActs'), actTitle = el('p', 'campActTitle'), missions = el('ol', 'campMissions'), drawer = el('div', 'campBriefing');
  actTabs.setAttribute('role', 'tablist');
  const side = el('div', 'campSide');
  side.append(bookTabs, bookLine, actTabs, actTitle, missions, drawer);
  const tablePane = el('section', 'campPane campTable');
  tablePane.append(mapBox, side);

  const doctrinePane = el('section', 'campPane'); // stands in the table's place while the captains wait for an answer
  const holdPane = el('section', 'campPane campHold'), vaultPane = el('section', 'campPane campVault'), filmsPane = el('section', 'campPane campFilms');
  const codexPane = el('section', 'campPane'), codex = createSalvageCodexUI({ container: codexPane, store });
  const panes = { table: tablePane, hold: holdPane, vault: vaultPane, codex: codexPane, films: filmsPane };
  body.append(...Object.values(panes), doctrinePane);

  function say(text, kind = '') {
    setText(status, text);
    toggleClass(status, 'good', kind === 'good');
    toggleClass(status, 'bad', kind === 'bad');
  }
  /** A press that is not the second press on Erase puts Erase away again. */
  const does = (fn) => () => { armed = -1; fn(); refresh(); };
  const slot = () => store?.active?.() ?? null;
  const countWins = () => Object.values(slot()?.missions ?? {}).reduce((n, m) => n + count(m.clears), 0);

  // -- save slots
  function newSaveForm(index) {
    const form = el('div', 'campNew'), name = textInput('campNameInput', { maxlength: 24, placeholder: 'Keeper', 'aria-label': 'Save name' });
    name.value = draft.name;
    name.addEventListener('input', () => { draft.name = name.value; });
    const pack = tickBox('Traveler\'s Pack', draft.travelerPack, (on) => { draft.travelerPack = on; });
    const create = btn('Begin the vigil', does(() => {
      const made = store.create(index, { name: plain(name.value, 24), difficulty: draft.difficulty, travelerPack: draft.travelerPack });
      Object.assign(draft, { name: '', difficulty: 'veteran', travelerPack: false });
      editing = -1;
      resetView();
      if (made) {
        say('Save started.', 'good');
        call(callbacks.onCreate);
      }
      else say('That save could not be started: the slot has changed in another tab.', 'bad');
    }), 'primary');
    const row = el('div', 'row');
    row.append(create, btn('Cancel', does(() => { editing = -1; })));
    form.append(field('Name', name), difficultyPicker(draft.difficulty, (id) => { draft.name = name.value; draft.difficulty = id; refresh(); }), pack.wrap, row);
    return form;
  }

  function renderSlots() {
    clear(slotsBar);
    for (const r of slotRows(store)) {
      const card = el('div', `campSlot${r.active && !r.empty ? ' active' : ''}${r.empty ? ' empty' : ''}`);
      card.append(el('b', 'campSlotName', r.name), el('span', 'campSlotDetail', r.detail));
      const row = el('div', 'row');
      if (editing === r.index) card.append(newSaveForm(r.index));
      else if (r.empty) row.append(btn('New save', does(() => { editing = r.index; renaming = false; }), 'primary'));
      else {
        if (!r.active) row.append(btn('Select', does(() => { store.select(r.index); renaming = false; resetView(); })));
        else if (renaming) {
          const name = textInput('campNameInput', { maxlength: 24, 'aria-label': 'New name' });
          name.value = r.name;
          row.append(name, btn('Save name', does(() => { store.configure({ name: plain(name.value, 24) || r.name }); renaming = false; }), 'primary'), btn('Cancel', does(() => { renaming = false; })));
        } else row.append(btn('Rename', does(() => { renaming = true; })));
        // Erase takes two presses on the same slot: the first only arms it, and any other press puts it away.
        const erase = btn(armed === r.index ? 'Erase for good?' : 'Erase', () => {
          if (armed !== r.index) armed = r.index;
          else {
            store.erase(r.index);
            armed = -1;
            renaming = false;
            resetView();
            say('Save erased.');
          }
          refresh();
        }, armed === r.index ? 'danger' : '');
        row.append(erase);
      }
      if (row.children.length) card.append(row);
      slotsBar.append(card);
    }
  }

  // -- tabs
  function renderTabs() {
    clear(tabs);
    for (const [id, label] of HUB_TABS) {
      const b = btn(label, does(() => { tab = id; }), 'tab');
      b.setAttribute('role', 'tab');
      b.setAttribute('aria-selected', String(id === tab));
      tabs.append(pressed(b, id === tab));
    }
    for (const [id, pane] of Object.entries(panes)) show(pane, id === tab && !(id === 'table' && choosing));
    show(doctrinePane, tab === 'table' && choosing);
    setText(salvage, slot() ? `Salvage ${slot().salvage}` : '');
  }

  // -- acts and missions
  function resetView() {
    wins = countWins();
    openAct(getMission(store?.nextMission?.() ?? MISSION_IDS.at(slot() ? -1 : 0)).act); // with the story told, its last act
    choosing = store?.needsDoctrine?.() === true;
  }
  /** The act shown, and the book it is in; the tales are in whichever book is open. */
  function openAct(id) {
    actId = id;
    book = campaignActTabs().find((a) => a.id === id)?.book ?? book;
    selected = null;
  }
  function choose(id) {
    const m = getMission(id);
    if (!m) return;
    openAct(m.act);
    selected = id;
    tab = 'table';
    Object.assign(pick, { seat: Number.isInteger(m.hero) ? m.hero : 0, aspect: 0 });
    pick.kind = HERO_IDS[pick.seat] ?? HERO_IDS[0];
  }

  function renderActs() {
    clear(bookTabs);
    for (const n of [1, 2]) {
      const b = btn(BOOKS[n], does(() => { if (n !== book) { const all = campaignActTabs().filter((a) => a.book === n); openAct((all.find((a) => a.missions.includes(store?.nextMission?.())) ?? all[0]).id); } }), 'tab');
      b.setAttribute('role', 'tab');
      b.setAttribute('aria-selected', String(n === book));
      bookTabs.append(pressed(b, n === book));
    }
    const note = bookNote(store, book);
    setText(bookLine, note);
    show(bookLine, Boolean(note));
    clear(actTabs);
    for (const a of campaignActTabs().filter((v) => (v.book ?? book) === book)) {
      const b = btn(a.label, does(() => openAct(a.id)), a.pack ? 'tab pack' : 'tab');
      b.setAttribute('role', 'tab');
      b.setAttribute('aria-selected', String(a.id === actId));
      b.setAttribute('title', a.pack ? `${a.title} · Expansion Pack` : `${a.title} · ${a.era}`);
      actTabs.append(pressed(b, a.id === actId));
    }
    const a = campaignActTabs().find((v) => v.id === actId);
    setText(actTitle, a ? (a.pack ? `${a.title} · Expansion Pack · tales told at the Travelers' Dock` : `${a.label} · ${a.title} · ${a.era}`) : '');
  }

  function renderMissions() {
    clear(missions);
    show(missions, !selected);
    if (selected) return;
    if (actId === 'tales' && slot()) {
      const li = el('li');
      li.append(packSwitch());
      missions.append(li);
    }
    if (actId === 'act6_skyward' && isDone(store, 'c16_three_weights')) {
      const li = el('li', 'campMission'), line = el('div', 'row ends'), now = doctrineRows(store).find((d) => d.chosen);
      line.append(el('span', '', now ? `Doctrine: ${now.name}` : 'The captains are waiting for an answer.'), openDoctrines(now ? 'The three doctrines' : 'Choose a doctrine', !now));
      li.append(line);
      if (now) li.append(el('p', 'campMissionSum', now.desc));
      missions.append(li);
    }
    for (const r of missionRows(store, actId)) {
      const li = el('li', `campMission${r.locked ? ' locked' : ''}${r.done ? ' done' : ''}${r.next ? ' next' : ''}`);
      const open = btn(`${r.number}. ${r.title}`, does(() => choose(r.id)), 'campMissionBtn');
      const line = el('div', 'row ends');
      line.append(open, medalBadge(r.medal));
      li.append(line, el('p', 'campMissionSum', r.locked ? r.hint : r.summary));
      if (r.next && !r.locked) li.append(el('span', 'tag', 'Next'));
      if (r.best) li.append(el('span', 'campBest', `Best ${r.best}${r.ironVow ? ' · Iron Vow kept' : ''}`));
      missions.append(li);
    }
  }

  // -- the choice of a doctrine
  const openDoctrines = (label, first) => btn(label, does(() => { choosing = true; }), first ? 'primary campDoctrineBtn' : 'campDoctrineBtn');
  function renderDoctrines() {
    clear(doctrinePane);
    if (!choosing) return;
    const top = el('div', 'row ends');
    top.append(el('h3', 'campBriefTitle', 'Three captains, three answers'), btn('Back to missions', does(() => { choosing = false; }), 'campBack'));
    const free = isDone(store, 'c20_first_thaw');
    doctrinePane.append(top, el('p', 'note', free ? 'The Long Thaw is told, so you can change this whenever you like.' : DOCTRINE_NOTE), doctrineCards(store, (d) => {
      choosing = false;
      say(`Chosen: ${d.name}.`, 'good');
      does(() => {})();
    }));
  }

  // -- the briefing drawer
  function mantlePicker(v) {
    const box = el('div', 'campMantle'), seats = el('div', 'row'), pack = Boolean(slot()?.travelerPack) || v.tale;
    const choices = mantleChoices(pack, getMission(v.id), slot()?.pack);
    if (!choices.some((c) => c.kind === pick.kind)) pick.kind = HERO_IDS[pick.seat] ?? HERO_IDS[0]; // the pack went off under a traveler
    HERO_IDS.forEach((kind, seat) => {
      const b = btn(seat === v.hero ? `${HEROES[kind].name} · Story` : HEROES[kind].name, does(() => Object.assign(pick, { seat, kind, aspect: 0 })), 'campSeat');
      b.setAttribute('title', seat === v.hero ? 'The mantle the story gives you here.' : `Take ${HEROES[kind].name}'s place in the five.`);
      seats.append(pressed(b, seat === pick.seat));
    });
    const hero = el('select', 'campHeroPick');
    for (const c of choices) {
      const option = el('option', '', c.traveler ? `${c.name} (Traveler)` : c.name);
      option.value = c.kind;
      hero.append(option);
    }
    hero.value = pick.kind;
    hero.addEventListener('change', does(() => { if (choices.some((c) => c.kind === hero.value)) Object.assign(pick, { kind: hero.value, aspect: 0 }); }));
    const aspects = el('div', 'row');
    for (const a of choices.find((c) => c.kind === pick.kind)?.aspects ?? []) {
      aspects.append(pressed(btn(a.name, does(() => { pick.aspect = a.index; }), 'campAspect'), a.index === pick.aspect));
    }
    box.append(el('h4', '', 'Mantle'), seats, field('Hero in that place', hero), aspects, el('p', 'note', `You go as ${heroAspectLabel(pick.kind, pick.aspect)}. Bots keep the other places.`));
    return box;
  }

  function partyPicker() {
    const box = el('div', 'campParty'), row = el('div', 'row');
    const players = el('select', 'campPlayers');
    for (let n = Math.max(2, count(room?.players)); n <= HERO_IDS.length; n++) {
      const option = el('option', '', `${n} players`);
      option.value = String(n);
      players.append(option);
    }
    players.value = String(pick.players);
    players.addEventListener('change', () => { pick.players = Math.min(HERO_IDS.length, Math.max(2, Number(players.value) || 2)); });
    if (room) {
      box.append(el('h4', '', 'Company'));
      if (!guest) box.append(field('Seats for players', players));
      return box.append(el('p', 'note', `Everyone in room ${plain(room.code, 8)} goes along. The code stays the same.`)), box;
    }
    row.append(pressed(btn('Solo', does(() => { pick.coop = false; }), 'campSolo'), !pick.coop), pressed(btn('Drop-in Co-op', does(() => { pick.coop = true; }), 'campCoop'), pick.coop));
    box.append(el('h4', '', 'Company'), row);
    if (!pick.coop) return box.append(el('p', 'note', 'You and four bots. You can pause.')), box;
    const code = textInput('campPasscode', { maxlength: PASSCODE_MAX, placeholder: 'none', autocomplete: 'off', 'aria-label': 'Passcode (optional)' });
    code.value = pick.passcode;
    code.addEventListener('input', () => { pick.passcode = code.value; });
    const open = tickBox('List the room for anyone to join', pick.open, (on) => { pick.open = on; });
    box.append(field('Seats for players', players), field('Passcode (optional)', code), open.wrap, el('p', 'note', 'Friends join with the room link at any time and take a bot\'s place.'));
    return box;
  }

  function launch() {
    const v = briefingView(store, selected);
    if (!v || v.locked || !v.ready) return;
    const message = store.launch(selected, { slot: pick.seat, heroKind: pick.kind, aspect: pick.aspect, maxPlayers: room || pick.coop ? pick.players : 1, public: pick.coop && pick.open });
    if (!message) return void say('That mission is not open yet.', 'bad');
    say(`Setting out: ${v.title}.`, 'good');
    call(callbacks.onLaunch, { ...message, passcode: pick.coop ? pick.passcode.slice(0, PASSCODE_MAX) : '' });
  }

  /** The Traveler's Pack is the save's own switch. A tale is told only with it on, so on an open tale it is `fixed`. */
  function packSwitch(fixed = false) {
    const on = slot().travelerPack, box = el('div', 'campPack');
    const pack = tickBox('Traveler\'s Pack: let the travelers\' heroes and works onto the island', on, (yes) => { armed = -1; store.configure({ travelerPack: yes }); refresh(); });
    pack.box.disabled = fixed;
    box.append(el('h4', '', 'Travelers\' Tales'), pack.wrap, el('p', 'note', on
      ? 'Told as the boats tell it. Cinder, Prism and Bramble may take a mantle, and in Book II so may Kestrel, Loom and Vesper once their tales are told. The Record marks the run as a tale.'
      : 'Off: the vigil as the Salvage Record has it. The five of the story, and nothing the Record does not name.'));
    return box;
  }

  function renderBriefing() {
    clear(drawer);
    const v = selected ? briefingView(store, selected) : null;
    show(drawer, Boolean(v));
    if (!v) return;
    const top = el('div', 'row ends'), title = el('h3', 'campBriefTitle', v.title);
    top.append(title, medalBadge(v.medal), btn('Back to missions', does(() => { selected = null; }), 'campBack'));
    drawer.append(top, el('p', 'campBriefSub', [v.subtitle, v.subtitle.includes(v.era) ? '' : v.era].filter(Boolean).join(' · ')), el('p', 'campBriefSum', v.summary));
    if (v.region) {
      const place = el('div', 'campRegion');
      place.append(el('b', '', v.region.name), el('p', '', v.region.tooltip));
      if (v.region.lore) place.append(el('p', 'campRegionLore', v.region.lore));
      drawer.append(place);
    }
    if (v.locked) {
      drawer.append(el('p', 'empty', v.hint));
      if (v.tale && slot()) drawer.append(packSwitch());
      if (store?.needsDoctrine?.() && usesDoctrine(getMission(v.id))) drawer.append(openDoctrines('Choose a doctrine', true));
      return;
    }
    const talk = el('div', 'campDialogue');
    for (const line of v.lines) talk.append(dialogueRow(line));
    if (v.lines.length) drawer.append(talk);
    if (v.bonus.length) {
      const bonus = el('ul', 'campBonus');
      for (const text of v.bonus) bonus.append(el('li', '', text));
      drawer.append(el('h4', '', 'For the medal'), bonus);
    }
    const s = slot(), setup = el('div', 'campSetup');
    const diff = el('div', 'campDiffBox');
    diff.append(el('h4', '', 'Difficulty'), difficultyPicker(s.difficulty, (id) => { armed = -1; store.configure({ difficulty: id }); refresh(); }));
    setup.append(mantlePicker(v), diff, partyPicker(), packSwitch(v.tale));
    drawer.append(setup);
    const go = btn(v.ready ? (room ? 'Set out with the crew' : pick.coop ? 'Open the room and set out' : 'Set out') : 'Not yet written', launch, 'primary campLaunch');
    go.disabled = !v.ready || Boolean(room && guest);
    drawer.append(go);
    if (room && guest) drawer.append(el('p', 'note', 'The host of your room picks the mission.'));
    if (!v.ready) drawer.append(el('p', 'note', 'This chapter comes with a later part of the campaign.'));
  }

  // -- the Hold, the Vault, the films
  function renderHold() {
    clear(holdPane);
    const s = slot();
    if (!s) return void holdPane.append(el('p', 'empty', 'Start a save to furnish the Hold.'));
    holdPane.append(el('p', 'campBalance', `Salvage in hand: ${s.salvage}. An upgrade is bought once for this save and holds in every mission.`));
    const grid = el('div', 'campUpgrades');
    for (const u of upgradeRows(store)) {
      const card = el('div', `campUpgrade${u.owned ? ' owned' : ''}${u.canBuy ? ' open' : ''}`);
      const buy = btn(u.owned ? 'Owned' : `Buy · ${u.cost} Salvage`, does(() => {
        const r = store.buyUpgrade(u.id);
        say(r.ok ? `${u.name} is yours.` : u.hint || 'Not for sale.', r.ok ? 'good' : 'bad');
      }), u.canBuy ? 'primary' : '');
      buy.disabled = !u.canBuy;
      card.append(el('b', '', u.name), el('p', '', u.desc), el('span', 'campNeeds', `Needs: ${u.needs}`), buy);
      if (u.hint && !u.owned) card.append(el('span', 'campHint', u.hint));
      grid.append(card);
    }
    holdPane.append(grid);
  }

  function renderVault() {
    clear(vaultPane);
    const s = slot();
    if (!s) return void vaultPane.append(el('p', 'empty', 'Start a save to open the Vault.'));
    const v = vaultRows(store);
    vaultPane.append(el('p', 'campBalance', `${v.equipped} of ${plural(v.shelves, 'shelf', 'shelves')} filled. What stands on a shelf goes into a mission with you.`));
    if (!v.rows.length) return void vaultPane.append(el('p', 'empty', 'The Vault is empty. Win a mission with Silver or better to recover a Remembrance.'));
    const grid = el('div', 'campRelics');
    for (const r of v.rows) {
      const card = el('div', `campRelic${r.equipped ? ' equipped' : ''}`);
      const toggle = btn(r.equipped ? 'Carried' : 'Carry', does(() => { store.equip(toggleEquip(slot().equipped, r.id, v.shelves)); }), 'campCarry');
      card.append(el('b', '', r.name), el('span', 'campRelicText', r.text), pressed(toggle, r.equipped));
      if (r.owner) card.append(el('em', 'campOwner', r.owner));
      if (r.memory) card.append(el('p', 'campMemory', r.memory));
      grid.append(card);
    }
    vaultPane.append(grid);
  }

  function renderFilms() {
    clear(filmsPane);
    filmsPane.append(el('p', 'note', 'The films of the campaign. One that this copy of the game does not carry yet is passed over.'));
    const grid = el('div', 'campFilmGrid');
    for (const f of filmRows(store)) {
      const b = btn(f.title, () => call(callbacks.onFilm, f.id), 'campFilm');
      b.setAttribute('data-campaign-film', f.id); // an attribute of its own: the page wires the three skirmish films by theirs
      b.disabled = !f.open;
      const card = el('div', 'campFilmCard');
      const note = !f.open ? f.hint : f.when === 'skirmish' ? `${f.mission} · classic vigil` : `${f.mission} · ${f.when === 'start' ? 'opening' : 'ending'}`;
      card.append(b, el('span', 'campFilmNote', note));
      grid.append(card);
    }
    filmsPane.append(grid);
  }

  // -- the room, once the server has made it
  function renderRoom() {
    clear(roomBox);
    const code = plain(typeof room?.code === 'string' ? room.code : '', 8);
    show(roomBox, Boolean(code));
    if (!code) return;
    const url = buildShareUrl(baseUrl ?? globalThis.location?.href ?? '', code);
    roomBox.append(el('b', 'campRoomCode', `Room ${code}`));
    if (!url) return;
    const link = textInput('campRoomLink', { readonly: '', 'aria-label': 'Room link' });
    link.value = url;
    roomBox.append(link, btn('Copy link', async () => say(await copyText(url) ? 'Room link copied.' : 'Copy the link from the box.', 'good'), 'campCopy'));
  }

  // -- the island
  const mapState = () => warTableState(store, { selected, hover, actId, book });
  function drawMap() {
    if (tab !== 'table' || choosing || root.hidden) return;
    if (kit?.warTable) kit.warTable(MAP_SIZE, MAP_SIZE, mapState(), now);
    else drawIslandWarTable(ctx, MAP_SIZE, MAP_SIZE, mapState(), now);
  }
  /** The point of the canvas's own pixels under a mouse event, whatever size the page shows the canvas at. */
  function pointOf(e) {
    const box = canvas.getBoundingClientRect?.();
    if (box?.width > 0 && box?.height > 0) return [(e.clientX - box.left) * MAP_SIZE / box.width, (e.clientY - box.top) * MAP_SIZE / box.height];
    return [e.offsetX, e.offsetY];
  }
  function tipFor(hit) {
    if (!hit) return pinned;
    if (hit.kind === 'mission') {
      const m = getMission(hit.id), hint = lockHint(store, hit.id), medal = medalOf(slot()?.missions?.[hit.id]?.medal);
      return `${m?.title ?? hit.id}${hint ? ` · ${hint}` : medal !== 'none' ? ` · ${medalLabel(medal)}` : ' · open'}`;
    }
    const r = own(ISLAND_REGIONS, hit.id);
    if (hit.kind === 'dock') return `${r?.name ?? 'The Travelers\' Dock'}: ${slot()?.travelerPack ? 'the boats are in. Travelers\' Tales are told here.' : 'no boats today. The Traveler\'s Pack brings them.'}`;
    return r ? `${r.name}: ${r.tooltip}` : '';
  }
  canvas.addEventListener('mousemove', (e) => {
    const hit = hitTestWarTable(...pointOf(e), MAP_SIZE, MAP_SIZE, mapState());
    if (hit?.kind === hover?.kind && hit?.id === hover?.id) return;
    hover = hit;
    toggleClass(canvas, 'hot', hit?.kind === 'mission' || hit?.kind === 'dock');
    setText(tip, tipFor(hit));
    drawMap();
  });
  canvas.addEventListener('mouseleave', () => {
    hover = null;
    toggleClass(canvas, 'hot', false);
    setText(tip, pinned);
    drawMap();
  });
  canvas.addEventListener('click', (e) => {
    const hit = hitTestWarTable(...pointOf(e), MAP_SIZE, MAP_SIZE, mapState());
    if (!hit) return;
    armed = -1;
    if (hit.kind === 'mission') choose(hit.id);
    else if (hit.kind === 'dock') openAct('tales');
    pinned = hit.kind === 'mission' ? '' : tipFor(hit);
    refresh();
  });

  function refresh() {
    renderSlots();
    renderTabs();
    renderRoom();
    if (tab === 'table') { renderActs(); renderMissions(); renderBriefing(); renderDoctrines(); setText(tip, tipFor(hover)); }
    else if (tab === 'hold') renderHold();
    else if (tab === 'vault') renderVault();
    else if (tab === 'codex') codex.update();
    else renderFilms();
    drawMap();
  }

  function update(state = {}) {
    if (Number.isFinite(state.now)) now = state.now;
    if (typeof state.baseUrl === 'string') baseUrl = state.baseUrl;
    if (typeof state.status === 'string') say(state.status, state.kind);
    const code = state.room === undefined ? room?.code : state.room?.code, visitor = state.guest ?? guest;
    if (state.refresh || code !== room?.code || visitor !== guest) {
      if (state.room !== undefined) room = state.room;
      guest = visitor;
      if (room?.maxPlayers > 1) pick.players = room.maxPlayers;
      armed = -1;
      if (state.refresh && (!selected || countWins() !== wins || store?.needsDoctrine?.())) resetView();
      refresh();
    } else drawMap();
  }

  container?.append(root);
  resetView();
  refresh();
  return { root, update, destroy: () => { codex.destroy(); root.remove(); } };
}

// ---- The mission's strip over the match ---------------------------------------------------------

const COMMS_FACE = 40; // the comms portrait, in page pixels: small enough to leave the fight in view

/**
 * What a mission shows over the match: the phase and its objectives, the comms box, the horn and the checkpoint.
 * It is a small docked column that takes no part of the screen's middle and blocks nothing.
 * createCampaignHudUI({ container, callbacks }) -> { root, update(campaign, { isHost, slot, room, baseUrl, unsaved }), destroy() }
 *   callbacks  onAction(action, call?): 'advanceComms', 'retryCheckpoint', or 'triggerHorn' with the call. onSave(): start a save.
 *   update     campaign: the snapshot's `campaign` (nothing hides it all). isHost: may advance and retry.
 *              slot: our hero's, -1 when watching (only a seated player blows the horn). room: { code } of a
 *              co-op room, shown as a tag that copies its link. unsaved: we have no save, so there is a button to start one.
 */
export function createCampaignHudUI({ container, callbacks = {} } = {}) {
  const root = el('div', 'campHud ui');
  root.hidden = true;
  const act = (action, word) => () => call(callbacks.onAction, action, word);

  const strip = el('div', 'campStrip panel'), phase = el('b', 'campPhase'), objectives = el('ul', 'campObjs');
  const roomTag = btn('', null, 'campRoomTag');
  const saveTag = btn('Start a save', () => call(callbacks.onSave), 'campSaveTag');
  saveTag.setAttribute('title', 'You have no campaign save, and nothing you earn is kept without one.');
  strip.append(phase, objectives, roomTag, saveTag);

  const comms = el('div', 'campComms panel'), face = el('canvas', 'portrait'), name = el('b', 'campName'), title = el('em', 'campTitle');
  const words = el('p', 'campText'), left = el('i', 'campTtl'), advance = btn('Next', act('advanceComms'), 'campAdvance');
  face.width = face.height = COMMS_FACE;
  face.setAttribute('aria-hidden', 'true');
  comms.setAttribute('role', 'status');
  advance.setAttribute('title', 'Go on to the next line (host)');
  const who = el('div', 'campWho'), said = el('div', 'campWords');
  who.append(name, title, advance);
  said.append(who, words, left);
  comms.append(face, said);

  const horn = el('div', 'campHorn panel'), retry = btn('Retry checkpoint', act('retryCheckpoint'), 'campRetry warn');
  retry.setAttribute('title', 'Go back to the last checkpoint (host)');
  root.append(strip, comms, horn, retry);
  container?.append(root);

  let shownObjs = '', shownHorn = '', shownComms = '', shownRoom = '', link = '';
  roomTag.addEventListener('click', () => { if (link) copyText(link); });

  function update(campaign, { isHost = false, slot = -1, room = null, baseUrl = null, unsaved = false } = {}) {
    const on = isRecord(campaign) && !campaign.outcome; // at the end the debrief has the screen
    show(root, on);
    if (!on) return;

    setText(phase, [ERA_LABELS[campaign.era], plain(campaign.phaseLabel, 60)].filter(Boolean).join(' · '));
    const rows = objectiveRows(campaign), key = JSON.stringify(rows);
    if (key !== shownObjs) {
      shownObjs = key;
      clear(objectives);
      for (const o of rows) objectives.append(objectiveItem(o));
    }

    const code = plain(typeof room?.code === 'string' ? room.code : '', 8);
    if (code !== shownRoom) {
      shownRoom = code;
      link = code ? buildShareUrl(baseUrl ?? globalThis.location?.href ?? '', code) : '';
      setText(roomTag, code ? `Room ${code}` : '');
      roomTag.setAttribute('title', link ? 'Copy the room link for a friend' : '');
    }
    show(roomTag, Boolean(code));
    show(saveTag, unsaved);

    const c = isRecord(campaign.comms) ? campaign.comms : null;
    show(comms, Boolean(c));
    if (c) {
      const id = `${c.id}|${c.speaker}|${c.text}`;
      if (id !== shownComms) {
        shownComms = id;
        const speaker = speakerView(c.speaker);
        comms.style.setProperty('--speaker', `var(${speaker.token})`);
        setText(name, speaker.name);
        setText(title, speaker.title);
        setText(words, plain(c.text, 400));
        drawPortrait(face.getContext?.('2d') ?? null, typeof c.portrait === 'string' ? c.portrait : speaker.id, 0, 0, COMMS_FACE, { tone: c.tone });
      }
      const share = c.maxTtl > 0 ? Math.max(0, Math.min(1, c.ttl / c.maxTtl)) : 0;
      left.style.setProperty('--left', `${Math.round(share * 100)}%`);
      show(advance, isHost);
    } else shownComms = '';

    const calls = slot >= 0 ? hornCalls(campaign) : [], hornKey = calls.join(',');
    if (hornKey !== shownHorn) {
      shownHorn = hornKey;
      clear(horn);
      if (calls.length) horn.append(el('span', 'campHornLabel', 'Horn'));
      for (const id of calls) {
        const b = btn(HORN_LABELS[id], act('triggerHorn', id), 'campCall');
        b.setAttribute('title', HORN_HINTS[id]);
        horn.append(b);
      }
    }
    show(horn, calls.length > 0);
    show(retry, isHost && campaign.checkpointReady === true);
  }

  return { root, update, destroy: () => root.remove() };
}

// ---- The debrief --------------------------------------------------------------------------------

/**
 * The sheet a mission ends on: Victory or Defeat, the medal, the objectives, what was gained, and what its people say.
 * createDebriefUI({ container, unlocks, charts, store, callbacks }) -> { root, update(outcome, gains, { isHost, crew, doctrine }), destroy() }
 *   unlocks    optional: the client's own strip of the trophies this mission unlocked, which it keeps up to date
 *   charts     optional: the client's own timeline of the mission, last on the sheet
 *   store      optional, createCampaignStore's: when its save must choose a doctrine before the next mission, Next Mission
 *              shows the three here and goes on once one is chosen, so a co-op crew stays together in its room.
 *   callbacks  onAction('requestNext' | 'retryCheckpoint'): the host's. onLeave(): out of the room. onTable(): the War Table, without leaving. onExportReplay(): optional.
 *              onSave(): start a save and put this win in it.
 *   update     outcome: the server's campaignOutcome (nothing hides the sheet). gains: store.recordResult's answer,
 *              or null for a player with no save, who is shown what was earned and that it was not saved. crew: others are in the room, so the War Table
 *              opens without leaving them. doctrine: the match's own, if it has one.
 */
export function createDebriefUI({ container, unlocks = null, charts = null, store = null, callbacks = {} } = {}) {
  const root = el('div', 'campDebrief ui');
  root.hidden = true;
  container?.append(root);
  let shown = '';

  function update(outcome, gains = null, { isHost = false, crew = false, doctrine = null } = {}) {
    const v = debriefView(outcome, gains);
    show(root, Boolean(v));
    if (!v) return void (shown = '');
    const key = JSON.stringify([outcome, gains, isHost, crew, doctrine]);
    if (key === shown) return;
    shown = key;
    const next = () => {
      if (!store?.needsDoctrine?.() || !usesDoctrine(getMission(nextMissionId(v.missionId)))) return void call(callbacks.onAction, 'requestNext');
      const top = el('div', 'row ends');
      const back = () => { shown = ''; update(outcome, gains, { isHost, crew, doctrine }); };
      top.append(el('h3', 'campBriefTitle', 'Three captains, three answers'), btn('Back', back, 'campBack'));
      clear(root);
      const cards = doctrineCards(store, () => { back(); call(callbacks.onAction, 'requestNext'); });
      root.append(top, el('p', 'note', DOCTRINE_NOTE), cards);
      cards.querySelector('button').focus(); // the button that was pressed is gone
    };
    clear(root);
    toggleClass(root, 'won', v.won);
    toggleClass(root, 'lost', !v.won);

    const head = el('div', 'campDebriefHead'), names = el('div', 'campDebriefNames');
    names.append(el('h2', v.won ? 'good' : 'bad', v.heading), el('p', 'campDebriefTitle', `${v.title} · ${v.difficulty}`));
    head.append(names, medalBadge(v.medal));
    root.append(head);
    if (v.failure) root.append(el('p', 'campFailure', v.failure));

    const goals = el('ul', 'campObjs');
    for (const o of v.objectives) goals.append(objectiveItem(o));
    root.append(el('h3', '', `Objectives ${v.done}/${v.objectives.length}`), goals);

    const stats = el('dl', 'campStats');
    for (const [label, value] of v.stats) {
      const cell = el('div', 'campStat');
      cell.append(el('dt', '', label), el('dd', '', value));
      stats.append(cell);
    }
    root.append(stats);

    if (v.won) {
      const gained = el('ul', 'campRewards');
      for (const r of v.rewards) {
        const li = el('li', `campReward ${r.kind}`);
        li.append(el('span', 'campRewardLabel', r.label), el('b', '', r.text));
        gained.append(li);
      }
      root.append(el('h3', '', 'Gained'), v.rewards.length ? gained : el('p', 'empty', 'Nothing new this time.'));
      if (!v.saved) {
        const keep = el('div', 'row');
        keep.append(el('p', 'note', 'Not saved: you have no save here.'), btn('Start a save and keep this', () => call(callbacks.onSave), 'primary'));
        root.append(keep);
      }
    }

    if (unlocks) root.append(unlocks);
    if (v.lines.length) {
      const talk = el('div', 'campDialogue');
      for (const line of v.lines) talk.append(dialogueRow(line, COMMS_FACE));
      root.append(talk);
    }

    if (v.invite) root.append(el('p', 'campBookNote', v.invite));
    const row = el('div', 'row campDebriefActs');
    // A tale's next tale may still be shut behind its chapter or a doctrine, and then there is nowhere to go on to. A crew whose match has a doctrine goes on with that one.
    const after = nextMissionId(v.missionId), lent = Boolean(doctrine) && usesDoctrine(getMission(after));
    const shut = Boolean(after && store?.active?.()) && !store.isUnlocked(after) && !lent && !(store.needsDoctrine() && store.nextMission() === after);
    if (isHost && v.canNext && !shut) row.append(btn('Next Mission', next, 'primary'));
    if (isHost && v.canRetry) row.append(btn('Retry Checkpoint', () => call(callbacks.onAction, 'retryCheckpoint'), 'primary'));
    if (callbacks.onExportReplay) row.append(btn('Export Replay', () => call(callbacks.onExportReplay)));
    row.append(btn('War Table', () => call(crew ? callbacks.onTable : callbacks.onLeave)));
    if (crew) row.append(btn('Leave room', () => call(callbacks.onLeave)));
    root.append(row);
    if (v.canRetry) root.append(el('p', 'note', 'Each retry mends the fire, and the Tide comes back weaker.'));
    if (isHost && v.canNext && shut) root.append(el('p', 'note', `The next mission is still shut in your save. ${lockHint(store, after)}`));
    if (!isHost) root.append(el('p', 'note', 'The host chooses what comes next.'));
    if (charts) root.append(charts);
  }

  return { root, update, destroy: () => root.remove() };
}
