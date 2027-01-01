// campaign-ui.js: its pure view-models, then each controller against a tiny stand-in for the DOM (the one
// test/hud.test.js uses, with a canvas context that takes any call), and a static check that the file builds
// no markup, writes no colour and never uses the three skirmish films' own attribute.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { CAMPAIGN_ACTS, CAMPAIGN_FILMS, HOLD_UPGRADES, MISSION_IDS, RECORD_IDS, createCampaignStore, loadMissionPacks, getMission } from '../public/campaign.js';
import { warTableLayout } from '../public/campaign-art.js';
import { SPEAKERS, MISSION_SCRIPTS } from '../public/campaign-lore.js';
import { HERO_IDS, HEROES } from '../public/sim.js';
import * as ui from '../public/campaign-ui.js';

await loadMissionPacks();

// ---- A stand-in DOM ------------------------------------------------------------------------------

/** A 2D context that takes any call and any property, and counts the calls. */
function fakeContext() {
  const state = { calls: 0 };
  const ctx = new Proxy(state, {
    get: (t, k) => (k in t ? t[k] : (...args) => { t.calls++; void args; return ctx; }),
    set: (t, k, v) => { t[k] = v; return true; },
  });
  return ctx;
}
class FakeText {
  constructor(text) { this.textContent = text; this.parent = null; }
  remove() { if (this.parent) this.parent.children.splice(this.parent.children.indexOf(this), 1); this.parent = null; }
}
class FakeNode {
  constructor(tag) {
    this.tagName = tag.toUpperCase();
    this.children = [];
    this.parent = null;
    this.attrs = {};
    this.listeners = {};
    this.dataset = {};
    this.classes = new Set();
    this.hidden = false;
    this.disabled = false;
    this.value = '';
    this.checked = false;
    const style = {};
    style.setProperty = (k, v) => { style[k] = String(v); };
    this.style = style;
    const classes = this.classes;
    this.classList = {
      add: (...c) => c.forEach((x) => classes.add(x)),
      remove: (...c) => c.forEach((x) => classes.delete(x)),
      contains: (c) => classes.has(c),
      toggle: (c, on = !classes.has(c)) => { if (on) classes.add(c); else classes.delete(c); return on; },
    };
  }
  get className() { return [...this.classes].join(' '); }
  set className(v) { this.classes.clear(); String(v).split(/\s+/).filter(Boolean).forEach((c) => this.classes.add(c)); }
  get textContent() { return this.children.map((c) => c.textContent).join(''); }
  set textContent(v) { this.detachAll(); if (v !== '') this.attach(new FakeText(String(v))); }
  detachAll() { for (const c of this.children) c.parent = null; this.children = []; }
  attach(n) { if (typeof n === 'string') n = new FakeText(n); n.remove?.(); n.parent = this; this.children.push(n); }
  append(...nodes) { nodes.forEach((n) => this.attach(n)); }
  replaceChildren(...nodes) { this.detachAll(); nodes.forEach((n) => this.attach(n)); }
  remove() { if (this.parent) this.parent.children.splice(this.parent.children.indexOf(this), 1); this.parent = null; }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
  addEventListener(type, fn) { (this.listeners[type] ??= []).push(fn); }
  dispatch(type, extra = {}) { for (const fn of this.listeners[type] ?? []) fn({ type, target: this, ...extra }); }
  click() { if (!this.disabled) this.dispatch('click'); }
  querySelector(tag) { return elements(this).find((n) => n.tagName === tag.toUpperCase()) ?? null; }
  focus() { document.activeElement = this; }
  getContext() { return (this.ctx ??= fakeContext()); }
}
globalThis.document = { createElement: (tag) => new FakeNode(tag), activeElement: null };

const elements = (root) => root.children.filter((c) => c instanceof FakeNode).flatMap((c) => [c, ...elements(c)]);
const shown = (root) => root.children.filter((c) => c instanceof FakeNode && !c.hidden).flatMap((c) => [c, ...shown(c)]);
const byClass = (root, cls) => shown(root).filter((n) => n.classList.contains(cls));
const byTag = (root, tag) => shown(root).filter((n) => n.tagName === tag.toUpperCase());
const button = (root, text) => byTag(root, 'button').find((b) => b.textContent === text);
const text = (root) => root.textContent;
const memoryStorage = () => {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) };
};
const spy = () => {
  const calls = [];
  const fn = (...a) => { calls.push(a); };
  fn.calls = calls;
  return fn;
};

/** A won mission as the server reports it. */
const won = (missionId, extra = {}) => ({
  missionId, act: getMission(missionId).act, difficulty: 'veteran', outcome: 'victory', medal: 'gold',
  objectives: [{ id: 'a', label: 'Reach the rise', cur: 3, target: 3, done: true, optional: false }, { id: 'b', label: 'Spare the chain', cur: 0, target: 1, done: false, optional: true }],
  recordsUnlocked: [], upgradesEarned: HOLD_UPGRADES.filter((u) => u.needs.mission === missionId).map((u) => u.id), relicRewards: [], packUnlocks: [], salvage: 100, failure: null,
  stats: { seconds: 754, kills: 87, rivals: 0, deaths: 2, scrap: 300, damage: 1, healing: 1, ember: 93, nights: 1, retries: 0 }, ...extra,
});
function storeWith(...missions) {
  const store = createCampaignStore(memoryStorage());
  store.create(0, { name: 'Wren' });
  for (const id of missions) store.recordResult(won(id));
  return store;
}

// ---- Static checks -------------------------------------------------------------------------------

test('campaign-ui.js builds no markup from strings, writes no colour literal and never names data-film', async () => {
  const src = await readFile(new URL('../public/campaign-ui.js', import.meta.url), 'utf8');
  for (const banned of [/innerHTML/, /outerHTML/, /insertAdjacentHTML/, /\beval\s*\(/, /\bnew\s+Function\b/, /document\.write/]) {
    assert.doesNotMatch(src, banned, `campaign-ui.js must not use ${banned}`);
  }
  assert.doesNotMatch(src, /#[0-9a-fA-F]{3,8}\b/, 'no hex colour literal');
  assert.doesNotMatch(src, /\b(rgba?|hsla?)\s*\(/, 'no rgb() or hsl() colour literal');
  assert.doesNotMatch(src, /data-film=|dataset\.film\b|'data-film'/, 'the campaign uses data-campaign-film');
  assert.match(src, /'data-campaign-film'/);
});

test('every name campaign-ui.js imports exists in the module it names', async () => {
  const src = await readFile(new URL('../public/campaign-ui.js', import.meta.url), 'utf8');
  const imports = [...src.matchAll(/import\s*\{([^}]+)\}\s*from\s*'([^']+)'/g)];
  assert.ok(imports.length >= 5);
  for (const [, names, from] of imports) {
    const mod = await import(new URL(from, new URL('../public/campaign-ui.js', import.meta.url)));
    for (const name of names.split(',').map((n) => n.trim()).filter(Boolean)) assert.notEqual(mod[name], undefined, `${from} exports ${name}`);
  }
});

test('the module exports its four builders and the summary formatter', () => {
  for (const name of ['createWarTableUI', 'createCampaignHudUI', 'createDebriefUI', 'createSalvageCodexUI', 'formatCampaignSummary']) assert.equal(typeof ui[name], 'function', name);
});

// ---- Pure view-models ----------------------------------------------------------------------------

test('act tabs: the Prologue in 187 D., four acts in 262 D., two in 263 D., and the Travelers\' Tales pack', () => {
  const tabs = ui.campaignActTabs();
  assert.deepEqual(tabs.map((t) => t.label), ['Prologue', 'Act I', 'Act II', 'Act III', 'Act IV', 'Act V', 'Act VI', "Travelers' Tales"]);
  assert.equal(tabs[0].era, '187 D.');
  assert.ok(tabs.slice(1, 5).every((t) => t.era === '262 D.'));
  assert.deepEqual(tabs.map((t) => t.pack), [false, false, false, false, false, false, false, true]);
  assert.ok(tabs.slice(5, 7).every((t) => t.era === '263 D.'));
  assert.deepEqual(tabs.map((t) => t.book), [1, 1, 1, 1, 1, 2, 2, null]);
  assert.deepEqual(tabs.map((t) => t.id), CAMPAIGN_ACTS.map((a) => a.id));
});

test('speakerView names a known speaker with a page token, and shows an unknown key as itself', () => {
  const wren = ui.speakerView('wren');
  assert.deepEqual([wren.name, wren.title, wren.token, wren.known], [SPEAKERS.wren.name, SPEAKERS.wren.title, SPEAKERS.wren.colorToken, true]);
  assert.deepEqual(ui.speakerView('a_stranger'), { id: 'a_stranger', name: 'a_stranger', title: '', token: '--gold', known: false });
  assert.equal(ui.speakerView('constructor').known, false);
  assert.equal(ui.speakerView(null).name, 'Unknown');
});

test('mission rows carry medals and lock hints', () => {
  const none = createCampaignStore(memoryStorage());
  assert.equal(ui.lockHint(none, 'p1_cradle'), 'Start a save to play.');
  assert.ok(ui.missionRows(none, 'act0_prologue').every((r) => r.locked));
  const store = storeWith('p1_cradle');
  const rows = ui.missionRows(store, 'act0_prologue');
  assert.deepEqual(rows.map((r) => [r.medal, r.locked, r.next]), [['gold', false, false], ['none', false, true], ['none', true, false]]);
  assert.equal(rows[2].hint, `Finish ${getMission('p2_first_night').title} first.`);
  assert.equal(rows[0].best, '12:34');
  assert.match(ui.lockHint(store, 't01_sunken_causeway'), /Traveler's Pack/);
  store.configure({ travelerPack: true });
  assert.equal(ui.lockHint(store, 't01_sunken_causeway'), `Told after ${getMission(getMission('t01_sunken_causeway').after).title}.`);
  assert.equal(ui.lockHint(store, 'no_such_mission'), 'Unknown mission.');
});

test('warTableState gives the map every mission, the era of the act and the dock\'s lock', () => {
  const store = storeWith('p1_cradle');
  const state = ui.warTableState(store, { actId: 'act0_prologue', selected: 'p2_first_night' });
  assert.equal(state.missions.length, CAMPAIGN_ACTS.flatMap((a) => a.missions).length);
  assert.deepEqual(state.missions[0], { id: 'p1_cradle', medal: 'gold', done: true, locked: false, active: false });
  assert.equal(state.missions[1].active, true, 'the next mission is the one that beats');
  assert.deepEqual([state.era, state.selected, state.dock.locked], ['187D', 'p2_first_night', true]);
  assert.equal(ui.warTableState(store, { actId: 'act1_landfall' }).era, '262D');
  const seen = (view) => { const s = ui.warTableState(store, view); return [s.book, s.era]; };
  assert.deepEqual([seen({ actId: 'act6_skyward' }), seen({ actId: 'tales' }), seen({ actId: 'tales', book: 2 }), seen({})], [[2, '263D'], [1, '262D'], [2, '263D'], [1, '262D']]);
  store.configure({ travelerPack: true });
  assert.equal(ui.warTableState(store).dock.locked, false);
});

test('objective rows: a guard is holding or missed, never done before the end', () => {
  const objectives = [
    { id: 'hearth', label: 'Keep the Ember above 90%', cur: 95, target: 90, done: true, optional: true },
    { id: 'falls', label: 'No more than 2 falls', cur: 3, target: 2, done: false, optional: true },
    { id: 'lamps', label: 'Light the terrace lamps', cur: 1, target: 3, done: false },
    { id: 'door', label: 'Strip the tram door', cur: 30, target: 30, done: true },
    { id: 'relics', label: 'Everyone takes a Dawn Relic', cur: 4, target: 5, done: true },
  ];
  const rows = ui.objectiveRows({ missionId: 'c01_landfall', objectives });
  assert.deepEqual(rows.map((r) => [r.state, r.tally, r.guard]), [['holding', 'holding', true], ['missed', 'missed', true], ['open', '1/3', false], ['done', '30/30', false], ['done', 'done', false]]);
  assert.deepEqual(ui.objectiveRows({ missionId: 'c01_landfall', objectives, outcome: 'victory' }).map((r) => r.state), ['done', 'missed', 'open', 'done', 'done']);
  assert.deepEqual(ui.objectiveRows(null), []);
  assert.deepEqual(ui.objectiveRows({ objectives: 'no' }), []);
});

test('horn calls: Hearth, Well and Raid, and Level where the mission or the snapshot has it', () => {
  assert.deepEqual(ui.hornCalls({ missionId: 'c01_landfall' }), ['hearth', 'well', 'raid']);
  assert.deepEqual(ui.hornCalls({ missionId: 'c12_citadel' }), ['hearth', 'well', 'raid', 'level']);
  assert.deepEqual(ui.hornCalls({ missionId: 'c01_landfall', horns: ['level', 'hearth', 'bogus'] }), ['hearth', 'level']);
  assert.deepEqual(ui.hornCalls(null), ['hearth', 'well', 'raid']);
});

test('upgrade rows say what each needs and whether Buy would work', () => {
  const none = createCampaignStore(memoryStorage());
  assert.ok(ui.upgradeRows(none).every((u) => u.error === 'empty' && !u.canBuy));
  const store = storeWith('p1_cradle');
  const rows = ui.upgradeRows(store);
  assert.equal(rows.length, HOLD_UPGRADES.length);
  assert.deepEqual([rows[0].canBuy, rows[0].error, rows[0].cost], [true, null, 40]);
  assert.deepEqual([rows[1].canBuy, rows[1].error], [false, 'mission']);
  assert.match(rows[1].hint, /^Finish .+ first\.$/);
  store.buyUpgrade(rows[0].id);
  assert.deepEqual([ui.upgradeRows(store)[0].owned, ui.upgradeRows(store)[0].hint], [true, 'Owned']);
});

test('the Vault: its shelves, and a press that fills, empties or turns over a shelf', () => {
  const store = storeWith();
  store.recordResult(won('p1_cradle', { relicRewards: ['hollowpoint', 'pierce'] }));
  const v = ui.vaultRows(store);
  assert.deepEqual([v.shelves, v.equipped, v.rows.map((r) => r.id)], [1, 0, ['hollowpoint', 'pierce']]);
  assert.ok(v.rows[0].name && v.rows[0].text && v.rows[0].owner && v.rows[0].memory, 'a Remembrance has its bio');
  assert.deepEqual(ui.toggleEquip([], 'pierce', 1), ['pierce']);
  assert.deepEqual(ui.toggleEquip(['pierce'], 'pierce', 1), []);
  assert.deepEqual(ui.toggleEquip(['pierce'], 'hollowpoint', 1), ['hollowpoint'], 'a full shelf gives up its oldest');
  assert.deepEqual(ui.toggleEquip(['pierce'], 'hollowpoint', 2), ['pierce', 'hollowpoint']);
});

test('the Codex lists all 22 Salvage Records, the Remembrances and the Journal, sealed until earned', () => {
  const store = storeWith();
  let codex = ui.codexEntries(store);
  assert.deepEqual([codex.salvage.length, codex.journal.length, codex.found, codex.total], [22, 6, 0, 22]);
  assert.ok(codex.remembrances.length >= 12);
  assert.ok(codex.salvage.every((e) => !e.unlocked && e.paragraphs.length === 0 && /^Sealed/.test(e.hint)), 'a sealed record gives nothing away');
  store.recordResult(won('p1_cradle', { recordsUnlocked: [RECORD_IDS[0]], relicRewards: ['hollowpoint'] }));
  codex = ui.codexEntries(store);
  const first = codex.salvage[0];
  assert.equal(codex.found, 1);
  assert.ok(first.unlocked && first.header && first.author && first.paragraphs.length > 0 && first.note, 'its archival header and margin note');
  const relic = codex.remembrances.find((e) => e.id === 'hollowpoint');
  assert.ok(relic.unlocked && relic.paragraphs.length === 1 && relic.author);
  assert.equal(codex.remembrances.find((e) => e.id === 'pierce').unlocked, false);
});

test('films: the three the game ships are open, a campaign film opens with its mission', () => {
  const rows = ui.filmRows(storeWith());
  assert.deepEqual(rows.map((f) => f.id), Object.keys(CAMPAIGN_FILMS));
  const open = Object.fromEntries(rows.map((f) => [f.id, f.open]));
  assert.deepEqual([open.sundering, open.nightfall, open['last-ember'], open.crossing, open.greenstep], [true, true, true, true, false]);
  assert.match(rows.find((f) => f.id === 'greenstep').hint, /^Plays in /);
  assert.equal(rows.find((f) => f.id === 'last-ember').mission, 'Skirmish ending');
});

test('the briefing: script, region lore and the story\'s mantle', () => {
  const store = storeWith();
  const v = ui.briefingView(store, 'p1_cradle'), m = getMission('p1_cradle');
  assert.equal(v.title, m.title);
  assert.equal(v.hero, m.hero);
  assert.equal(v.lines.length, MISSION_SCRIPTS.p1_cradle.briefing.length);
  assert.ok(v.lines.every((l) => l.text && l.speaker.name));
  assert.ok(v.region.name && v.region.lore);
  assert.deepEqual([v.locked, v.ready, v.tale], [false, true, false]);
  for (const id of MISSION_IDS) { const b = ui.briefingView(store, id); assert.ok(!b.summary.includes(b.era), `${id}: the year is in the line above`); }
  const goals = ui.briefingView(store, 'c01_landfall').bonus;
  assert.ok(['Keep a hand on the lamp', 'Relight the low lamp'].every((l) => goals.includes(l)), 'a phase\'s optional objectives count for the medal');
  assert.ok(ui.briefingView(store, 'c04_blood_moon').bonus.includes('Kneel at the Blood Altar'), 'and so do its errands of the day');
  assert.equal(ui.briefingView(store, 'p2_first_night').locked, true);
  assert.equal(ui.briefingView(store, 'nope'), null);
  assert.deepEqual(ui.mantleChoices(false).map((c) => c.kind), HERO_IDS);
  assert.deepEqual(ui.mantleChoices(true).filter((c) => c.traveler).map((c) => c.kind), ['cinder', 'prism', 'bramble']);
  assert.ok(ui.mantleChoices(false).every((c) => c.aspects.length === 2));
});

test('debriefView and formatCampaignSummary', () => {
  const store = storeWith(), outcome = won('p1_cradle', { recordsUnlocked: [RECORD_IDS[0]], relicRewards: ['hollowpoint'] });
  const gains = store.recordResult(outcome), v = ui.debriefView(outcome, gains);
  assert.deepEqual([v.heading, v.won, v.medal, v.saved, v.canNext, v.canRetry, v.done], ['Victory', true, 'gold', true, true, false, 1]);
  assert.deepEqual(v.rewards.map((r) => r.kind), ['salvage', 'record', 'relic', 'upgrade']);
  assert.equal(v.rewards[0].text, '+100');
  assert.ok(v.lines.length > 0, 'its people speak');
  assert.equal(ui.formatCampaignSummary(outcome, gains).split('\n')[0], `${getMission('p1_cradle').title} · Veteran · Victory · Gold medal`);
  assert.match(ui.formatCampaignSummary(outcome, gains), /Objectives 1\/2 · 12:34 · 87 kills · 2 falls · Ember 93%\n\+100 Salvage · Salvage Record: /);
  // The same mission again pays nothing more, and says so.
  assert.equal(ui.debriefView(outcome, store.recordResult(outcome)).rewards[0].text, 'Already paid for this medal');
  assert.ok(!ui.debriefView(outcome, store.recordResult(outcome)).rewards.some((r) => r.kind === 'upgrade'), 'its upgrade opened the first time');
  // A guest has no save: what was earned is shown, and that it was not kept.
  assert.match(ui.formatCampaignSummary(outcome, null), /not saved: no save slot$/);
  const lost = ui.debriefView({ ...outcome, outcome: 'defeat', medal: 'none', failure: 'The cradle broke' });
  assert.deepEqual([lost.heading, lost.medal, lost.canNext, lost.canRetry, lost.rewards.length, lost.failure], ['Defeat', 'none', false, true, 0, 'The cradle broke']);
  assert.equal(ui.formatCampaignSummary({ ...outcome, outcome: 'defeat', failure: 'The cradle broke' }).split('\n')[2], 'The cradle broke');
  const end = ui.debriefView(won('c12_citadel'));
  assert.deepEqual([end.canNext, /Book II, The Long Thaw/.test(end.invite)], [true, true], 'the first book leads into the second');
  assert.deepEqual([ui.debriefView(won('c20_first_thaw')).canNext, v.invite], [false, ''], 'nothing follows the last mission');
  assert.equal(ui.formatCampaignSummary(null), '');
  assert.equal(ui.debriefView('x'), null);
});

test('campaignNote puts the server\'s refusals in words', () => {
  for (const code of ['bad', 'canon', 'not_host', 'cooling', 'no_checkpoint', 'last_mission', 'tales_need_it', 'doctrine']) assert.ok(ui.campaignNote(code).length > 8, code);
  assert.equal(ui.campaignNote('constructor'), 'The server said no.');
});

// ---- The War Table -------------------------------------------------------------------------------

function table(store = createCampaignStore(memoryStorage()), extra = {}) {
  const container = new FakeNode('div'), callbacks = { onLaunch: spy(), onFilm: spy(), onClose: spy(), onCreate: spy() };
  const hub = ui.createWarTableUI({ container, store, callbacks, ...extra });
  return { hub, root: hub.root, store, callbacks, container };
}
const tabBtn = (root, label) => byClass(root, 'tab').find((b) => b.textContent === label);

test('War Table: a save is made, renamed, selected and erased only on the second press', () => {
  const { root, store, callbacks } = table();
  assert.equal(byClass(root, 'campSlot').length, 3);
  assert.equal(byTag(root, 'button').filter((b) => b.textContent === 'New save').length, 3);

  byTag(root, 'button').filter((b) => b.textContent === 'New save')[1].click();
  const name = byClass(root, 'campNameInput')[0];
  name.value = '  Wren <b>Odell</b>  ';
  name.dispatch('input');
  button(root, 'Iron Vow').click(); // the form is drawn again: the name typed so far is kept
  assert.equal(byClass(root, 'campNameInput')[0].value, '  Wren <b>Odell</b>  ');
  const pack = byTag(root, 'input').find((n) => n.type === 'checkbox');
  assert.equal(pack.checked, false, 'the Traveler\'s Pack is off on a new save');
  button(root, 'Begin the vigil').click();
  assert.equal(callbacks.onCreate.calls.length, 1, 'the page hears of a new save');
  assert.deepEqual([store.activeIndex, store.active().name, store.active().difficulty, store.active().travelerPack], [1, 'Wren <b>Odell</b>', 'iron_vow', false]);
  assert.match(text(byClass(root, 'campSlot')[1]), /Wren <b>Odell<\/b>/, 'a name is text, never markup');
  assert.ok(byClass(root, 'campSlot')[1].classList.contains('active'));

  button(root, 'Rename').click();
  byClass(root, 'campNameInput')[0].value = 'Tamsin';
  button(root, 'Save name').click();
  assert.equal(store.active().name, 'Tamsin');

  store.create(2, { name: 'Second' });
  store.select(1);
  const { root: again, store: same } = table(store);
  button(again, 'Select').click();
  assert.equal(same.activeIndex, 2);

  // Erase: one press arms it, another press elsewhere puts it away, two presses in a row erase.
  const erase = () => byTag(again, 'button').filter((b) => /^Erase/.test(b.textContent));
  erase()[0].click();
  assert.equal(erase()[0].textContent, 'Erase for good?');
  assert.ok(erase()[0].classList.contains('danger'));
  tabBtn(again, 'Hold Upgrades').click();
  assert.deepEqual(erase().map((b) => b.textContent), ['Erase', 'Erase'], 'another press disarmed it');
  assert.equal(same.list().filter((s) => !s.empty).length, 2);
  erase()[0].click();
  erase()[0].click();
  assert.deepEqual(same.list().map((s) => s.empty), [true, true, false]);

  button(again, 'Close').click();
  assert.equal(callbacks.onClose.calls.length, 0, 'each table has its own callbacks');
});

test('War Table: act tabs, the mission list, medals and lock hints', () => {
  const { root } = table(storeWith('p1_cradle'));
  assert.deepEqual(byClass(root, 'campActs')[0].children.map((b) => b.textContent), ['Prologue', 'Act I', 'Act II', 'Act III', 'Act IV', "Travelers' Tales"]);
  assert.match(text(byClass(root, 'campActTitle')[0]), /Prologue · .+ · 187 D\./);
  const rows = byClass(root, 'campMission');
  assert.equal(rows.length, 3);
  assert.ok(byClass(rows[0], 'medal-gold').length === 1 && byClass(rows[0], 'medal-gold')[0].textContent === 'Gold');
  assert.ok(rows[1].classList.contains('next') && rows[2].classList.contains('locked'));
  assert.match(text(rows[2]), /Finish .+ first\./);
  tabBtn(root, "Travelers' Tales").click();
  assert.match(text(byClass(root, 'campActTitle')[0]), /Expansion Pack/);
  assert.ok(byClass(root, 'campMission').every((r) => r.classList.contains('locked') && /Traveler's Pack/.test(text(r))));
  tabBtn(root, 'Act I').click();
  assert.match(text(byClass(root, 'campActTitle')[0]), /262 D\./);
});

const BOOK_ONE = CAMPAIGN_ACTS.filter((a) => a.book === 1 && a.era !== 'tales').flatMap((a) => a.missions);
const upTo16 = () => storeWith(...BOOK_ONE, ...CAMPAIGN_ACTS.find((a) => a.id === 'act5_thaw').missions);

test('War Table: two books, the second shut until the first is done and then open by itself', () => {
  const books = (root) => byClass(root, 'campBooks')[0].children.map((b) => [b.textContent, b.getAttribute('aria-selected')]);
  const acts = (root) => byClass(root, 'campActs')[0].children.map((b) => b.textContent), note = (root) => byClass(root, 'campBookNote').map(text).join('');
  const early = table(storeWith('p1_cradle')).root;
  assert.deepEqual(books(early), [['Book I', 'true'], ['Book II: The Long Thaw', 'false']]);
  assert.equal(note(early), '');
  button(early, 'Book II: The Long Thaw').click();
  assert.deepEqual(acts(early), ['Act V', 'Act VI', "Travelers' Tales"]);
  assert.equal(note(early), `Book II opens when ${getMission('c12_citadel').title} is done.`);
  assert.ok(byClass(early, 'campMission').every((r) => r.classList.contains('locked')));
  tabBtn(early, "Travelers' Tales").click();
  assert.equal(books(early)[1][1], 'true', 'the tales are in both books');

  const { root } = table(storeWith(...BOOK_ONE));
  assert.equal(books(root)[1][1], 'true');
  assert.match(text(byClass(root, 'campActTitle')[0]), /^Act V · .+ · 263 D\./);
  assert.match(note(root), /The story goes on here/);
  button(root, 'Book I').click();
  assert.match(note(root), /Book II, The Long Thaw, is open/);
  assert.deepEqual(acts(root), ['Prologue', 'Act I', 'Act II', 'Act III', 'Act IV', "Travelers' Tales"]);
});

test('War Table: with the story told Book II opens on its last act, and an erased save goes back to the Prologue', () => {
  const store = storeWith(...MISSION_IDS);
  store.chooseDoctrine('alloy');
  const { root } = table(store), act = () => text(byClass(root, 'campActTitle')[0]);
  assert.match(act(), /^Act VI /);
  button(root, 'Erase').click();
  button(root, 'Erase for good?').click();
  assert.match(act(), /^Prologue /);
});

test('War Table: a win puts the old briefing away; a refresh without one keeps it', () => {
  const store = storeWith('p1_cradle'), { hub, root } = table(store);
  button(root, `2. ${getMission('p2_first_night').title}`).click();
  hub.update({ refresh: true });
  assert.equal(byClass(root, 'campBriefing').length, 1);
  store.recordResult(won('p2_first_night'));
  hub.update({ refresh: true });
  assert.equal(byClass(root, 'campBriefing').length, 0);
  assert.match(text(byClass(root, 'next')[0]), new RegExp(getMission('p3_sundering').title));
});

test('debrief: a tale whose chapter is not done yet is no Next Mission', () => {
  const store = storeWith('p1_cradle', 'p2_first_night', 'p3_sundering', 'c01_landfall', 'c02_the_count', 'c03_the_mantle');
  store.configure({ travelerPack: true });
  const debrief = ui.createDebriefUI({ container: new FakeNode('div'), store, callbacks: {} }), tale = won('t01_sunken_causeway');
  debrief.update(tale, store.recordResult(tale), { isHost: true });
  assert.equal(button(debrief.root, 'Next Mission'), undefined);
  for (const id of ['c04_blood_moon', 'c05_wellfire']) store.recordResult(won(id));
  debrief.update(tale, store.recordResult(tale), { isHost: true });
  assert.ok(button(debrief.root, 'Next Mission'));
});

test('debrief: Export Replay asks the client for the file', () => {
  const onExportReplay = spy(), debrief = ui.createDebriefUI({ container: new FakeNode('div'), callbacks: { onExportReplay } });
  debrief.update(won('p1_cradle'), null);
  button(debrief.root, 'Export Replay').click();
  assert.equal(onExportReplay.calls.length, 1);
});

test('War Table: the three captains ask before Act VI, and one press answers them', () => {
  const store = upTo16(), { root } = table(store), next = getMission('c17_sunk_marches');
  assert.equal(ui.lockHint(store, next.id), 'Choose a doctrine first.');
  assert.equal(ui.lockHint(store, 'c18_unburnt_band'), `Finish ${next.title} first.`);
  const cards = () => byClass(root, 'campDoctrine');
  assert.equal(cards().length, 3, 'the choice has the table by itself');
  assert.deepEqual(cards().map((c) => byTag(c, 'canvas').length), [1, 1, 1], 'a portrait each');
  for (const d of ui.doctrineRows(store)) assert.ok(d.captain.known && d.want && d.desc && d.canChoose, d.id);
  button(root, 'Back to missions').click();
  assert.equal(cards().length, 0);
  button(root, `1. ${next.title}`).click();
  assert.equal(byClass(root, 'campLaunch').length, 0);
  byClass(root, 'campDoctrineBtn')[0].click();
  byTag(cards()[1], 'button')[0].click();
  assert.equal(store.active().doctrine, 'seawall');
  assert.equal(cards().length, 0);
  assert.equal(byClass(root, 'campLaunch').length, 1, 'and the chapter behind it is open');
  button(root, 'Back to missions').click();
  assert.match(text(byClass(root, 'campMissions')[0]), /Doctrine: Tidewarden Seawall/);
  button(root, 'The three doctrines').click();
  assert.deepEqual(cards().map((c) => [byTag(c, 'button')[0].textContent, byTag(c, 'button')[0].disabled]), [['Choose', true], ['Chosen', true], ['Choose', true]], 'it stands');
});

test('debrief: after chapter 16 Next Mission asks for the doctrine and then goes on', () => {
  const store = upTo16(), onAction = spy(), charts = new FakeNode('div'), debrief = ui.createDebriefUI({ container: new FakeNode('div'), charts, store, callbacks: { onAction } }), root = debrief.root;
  debrief.update(won('c16_three_weights'), null, { isHost: true });
  assert.equal(root.children.at(-1), charts);
  button(root, 'Next Mission').click();
  assert.ok(!root.children.includes(charts), 'the doctrines stand alone');
  assert.equal(byClass(root, 'campDoctrine').length, 3);
  assert.equal(document.activeElement, byTag(byClass(root, 'campDoctrine')[0], 'button')[0], 'the keyboard is on the first of them');
  button(root, 'Back').click();
  assert.equal(byTag(root, 'h2')[0].textContent, 'Victory');
  assert.equal(onAction.calls.length, 0);
  button(root, 'Next Mission').click();
  byTag(byClass(root, 'campDoctrine')[2], 'button')[0].click();
  assert.deepEqual([store.active().doctrine, onAction.calls], ['graft', [['requestNext']]]);
  button(root, 'Next Mission').click();
  assert.equal(onAction.calls.length, 2, 'asked once');
  debrief.update(won('t04_iron_and_void'), null, { isHost: true });
  assert.equal(button(root, 'Next Mission'), undefined, 'the tale after it is told later');
  assert.match(text(root), /still shut in your save\. Turn on the Traveler's Pack/);
  store.configure({ travelerPack: true });
  debrief.update(won('t04_iron_and_void'), null, { isHost: true, doctrine: '' });
  assert.match(text(root), /still shut in your save\. Told after The Unburnt Band\./);
  debrief.update(won('t04_iron_and_void'), null, { isHost: true, doctrine: 'alloy' });
  assert.ok(button(root, 'Next Mission'), 'a crew that has a doctrine goes on under a host whose own save is behind');
});

test('War Table: Book II offers the third Aspect with its kit, and a traveler once a tale has given them', () => {
  const kinds = (id, pack, on = true) => ui.mantleChoices(on, getMission(id), pack).map((c) => c.kind).slice(5);
  assert.deepEqual(kinds('c13_pear_whip', []), ['cinder', 'prism', 'bramble']);
  assert.deepEqual(kinds('c13_pear_whip', ['kestrel']), ['cinder', 'prism', 'bramble', 'kestrel']);
  assert.deepEqual(kinds('c12_citadel', ['kestrel']), ['cinder', 'prism', 'bramble']);
  assert.deepEqual(kinds('c13_pear_whip', ['kestrel'], false), []);
  assert.deepEqual(['c15_the_eighty_six', 'c17_sunk_marches'].map((id) => ui.mantleChoices(false, getMission(id))[0].aspects.length), [2, 3]);
  assert.equal(ui.debriefView(won('t05_barge_ghost', { packUnlocks: ['kestrel', 'arc_beacon'] })).rewards.filter((r) => r.kind === 'pack').map((r) => r.text).join(), 'Kestrel,Arc Beacon');
});

test('War Table: the island is drawn, hovered and clicked through the art module\'s own layout', () => {
  const store = storeWith('p1_cradle'), { root, hub } = table(store);
  const canvas = byClass(root, 'campMapCanvas')[0], tip = byClass(root, 'campTip')[0];
  assert.deepEqual([canvas.width, canvas.height], [400, 400]);
  const drawn = canvas.ctx.calls;
  assert.ok(drawn > 50, 'the map was painted');
  hub.update({ now: 500 });
  assert.ok(canvas.ctx.calls > drawn, 'a new clock paints it again');

  const L = warTableLayout(400, 400, ui.warTableState(store, {})), pin = (id) => L.pins.find((p) => p.id === id);
  canvas.dispatch('mousemove', { offsetX: pin('p2_first_night').x, offsetY: pin('p2_first_night').y });
  assert.match(tip.textContent, new RegExp(`^${getMission('p2_first_night').title} · open`));
  assert.ok(canvas.classList.contains('hot'));
  canvas.dispatch('mousemove', { offsetX: pin('p3_sundering').x, offsetY: pin('p3_sundering').y });
  assert.match(tip.textContent, /Finish .+ first\./);
  canvas.dispatch('mousemove', { offsetX: L.regions.hearthwell.x, offsetY: L.regions.hearthwell.y });
  assert.match(tip.textContent, /^The Hearthwell: /);
  assert.equal(canvas.classList.contains('hot'), false);
  canvas.dispatch('mouseleave');
  assert.equal(tip.textContent, '');

  canvas.dispatch('click', { offsetX: L.dock.x + 2, offsetY: L.dock.y + 2 });
  assert.match(text(byClass(root, 'campActTitle')[0]), /Expansion Pack/, 'the dock opens the Travelers\' Tales');
  assert.match(tip.textContent, /Traveler's Pack brings them/);
  canvas.dispatch('click', { offsetX: pin('p2_first_night').x, offsetY: pin('p2_first_night').y });
  assert.equal(byClass(root, 'campBriefTitle')[0].textContent, getMission('p2_first_night').title);
  canvas.dispatch('click', { offsetX: 1, offsetY: 1 }); // the open sea: nothing
  assert.equal(byClass(root, 'campBriefTitle').length, 1);
});

test('War Table: an art kit, when given, paints the island', () => {
  const calls = [];
  const { hub } = table(storeWith(), { art: () => ({ warTable: (...a) => calls.push(a) }) });
  hub.update({ now: 7 });
  assert.ok(calls.length >= 2);
  assert.deepEqual([calls.at(-1)[0], calls.at(-1)[1], calls.at(-1)[3]], [400, 400, 7]);
});

test('War Table: the briefing has the script, the story\'s mantle by default and a free picker', () => {
  const store = storeWith('p1_cradle', 'p2_first_night', 'p3_sundering'), { root, callbacks } = table(store);
  const m = getMission('c01_landfall');
  assert.match(text(byClass(root, 'campActTitle')[0]), /^Act I/, 'the table opens on the next mission\'s act');
  button(root, `1. ${m.title}`).click();
  assert.equal(byClass(root, 'campMissions').length, 0, 'the drawer takes the list\'s place');
  const drawer = byClass(root, 'campBriefing')[0];
  assert.equal(byClass(drawer, 'campLine').length, MISSION_SCRIPTS.c01_landfall.briefing.length);
  assert.equal(byTag(byClass(drawer, 'campLine')[0], 'canvas').length, 1, 'each line has a portrait canvas');
  assert.ok(byTag(byClass(drawer, 'campLine')[0], 'canvas')[0].ctx.calls > 10, 'and it was drawn');
  assert.match(byClass(drawer, 'campLine')[0].style['--speaker'], /^var\(--[a-z-]+\)$/);
  assert.match(text(byClass(drawer, 'campRegion')[0]), /The Greenstep/);

  const seats = () => byClass(root, 'campSeat');
  assert.deepEqual(seats().map((b) => b.getAttribute('aria-pressed')), HERO_IDS.map((_, k) => String(k === m.hero)));
  assert.equal(seats()[m.hero].textContent, `${HEROES[HERO_IDS[m.hero]].name} · Story`);
  assert.deepEqual(byClass(root, 'campHeroPick')[0].children.map((o) => o.value), HERO_IDS, 'no travelers on a classic run');

  button(root, 'Set out').click();
  const solo = callbacks.onLaunch.calls[0][0];
  assert.deepEqual([solo.t, solo.missionId, solo.slot, solo.heroKind, solo.aspect, solo.maxPlayers, solo.public, solo.travelerPack, solo.passcode, solo.difficulty],
    ['startCampaign', 'c01_landfall', m.team * 5 + m.hero, HERO_IDS[m.hero], 0, 1, false, false, '', 'veteran']);

  seats()[4].click();
  const hero = byClass(root, 'campHeroPick')[0];
  hero.value = 'patch';
  hero.dispatch('change');
  byClass(root, 'campAspect')[1].click();
  button(root, 'Keeper').click();
  assert.equal(store.active().difficulty, 'keeper', 'the difficulty is the save\'s own');
  button(root, 'Set out').click();
  const free = callbacks.onLaunch.calls[1][0];
  assert.deepEqual([free.slot, free.heroKind, free.aspect, free.difficulty], [m.team * 5 + 4, 'patch', 1, 'keeper']);

  button(root, 'Back to missions').click();
  assert.equal(byClass(root, 'campBriefing').length, 0);
  assert.equal(byClass(root, 'campMission').length, CAMPAIGN_ACTS[1].missions.length);
});

test('War Table: the Travelers\' Tales have the Traveler\'s Pack switch where they ask for it, on the list and on a closed tale', () => {
  const store = storeWith(), { root } = table(store), tale = getMission('t01_sunken_causeway');
  const box = () => byTag(byClass(root, 'campPack')[0], 'input')[0];
  const turn = (on) => { box().checked = on; box().dispatch('change'); };
  assert.equal(byClass(root, 'campPack').length, 0, 'the story\'s own lists have no switch');
  button(root, 'Travelers\' Tales').click();
  assert.equal(box().checked, false);
  turn(true);
  assert.equal(store.active().travelerPack, true);
  assert.equal(box().checked, true, 'it stays where it was');
  assert.doesNotMatch(root.textContent, /Turn on the Traveler/);
  turn(false);
  button(root, `1. ${tale.title}`).click();
  assert.match(root.textContent, /Turn on the Traveler/);
  assert.equal(box().disabled, false);
  turn(true);
  assert.equal(store.active().travelerPack, true);
  assert.doesNotMatch(root.textContent, /Turn on the Traveler/);
});

test('War Table: drop-in co-op, a passcode, and the Traveler\'s Pack switch', () => {
  const store = storeWith(), { root, callbacks, hub } = table(store);
  button(root, `1. ${getMission('p1_cradle').title}`).click();
  const packBox = () => byTag(byClass(root, 'campPack')[0], 'input')[0];
  assert.equal(packBox().checked, false, 'off on a classic run');
  packBox().checked = true;
  packBox().dispatch('change');
  assert.equal(store.active().travelerPack, true);
  assert.deepEqual(byClass(root, 'campHeroPick')[0].children.map((o) => o.value).slice(5), ['cinder', 'prism', 'bramble']);
  const hero = byClass(root, 'campHeroPick')[0];
  hero.value = 'cinder';
  hero.dispatch('change');

  assert.equal(byClass(root, 'campPasscode').length, 0, 'solo asks for no passcode');
  button(root, 'Drop-in Co-op').click();
  const players = byClass(root, 'campPlayers')[0];
  assert.deepEqual([players.value, players.children.map((o) => o.value)], ['5', ['2', '3', '4', '5']], 'all five seats, unless the player asks for fewer');
  players.value = '4';
  players.dispatch('change');
  const code = byClass(root, 'campPasscode')[0];
  code.value = 'ember';
  code.dispatch('input');
  const listed = byTag(byClass(root, 'campParty')[0], 'input').find((n) => n.type === 'checkbox');
  listed.checked = true;
  listed.dispatch('change');
  button(root, 'Open the room and set out').click();
  const m = callbacks.onLaunch.calls[0][0];
  assert.deepEqual([m.maxPlayers, m.public, m.passcode, m.heroKind, m.travelerPack], [4, true, 'ember', 'cinder', true]);

  // The pack goes off under a traveler: the seat takes its own hero back.
  packBox().checked = false;
  packBox().dispatch('change');
  assert.equal(byClass(root, 'campHeroPick')[0].value, HERO_IDS[getMission('p1_cradle').hero]);

  // Once the server has made the room, its code and link are shown.
  assert.equal(byClass(root, 'campRoom').length, 0);
  hub.update({ room: { code: 'ABCD' }, baseUrl: 'https://example.test/play?x=1' });
  assert.equal(byClass(root, 'campRoomCode')[0].textContent, 'Room ABCD');
  assert.equal(byClass(root, 'campRoomLink')[0].value, 'https://example.test/play?room=ABCD');
  hub.update({ room: null });
  assert.equal(byClass(root, 'campRoom').length, 0);
  hub.update({ status: 'The story fixes the heroes of this mission.', kind: 'bad' });
  assert.ok(byClass(root, 'status')[0].classList.contains('bad'));
});

test('War Table: a locked mission shows why, and a chapter not yet written cannot be launched', () => {
  const store = storeWith('p1_cradle'), { root } = table(store);
  const L = warTableLayout(400, 400, ui.warTableState(store, {})), pin = L.pins.find((p) => p.id === 'p3_sundering');
  byClass(root, 'campMapCanvas')[0].dispatch('click', { offsetX: pin.x, offsetY: pin.y });
  assert.match(text(byClass(root, 'campBriefing')[0]), /Finish .+ first\./);
  assert.equal(byClass(root, 'campLaunch').length, 0);
  assert.equal(byClass(root, 'campLine').length, 0, 'a locked briefing gives nothing away');
  // Act II's pack is not in this tree yet: its missions have no phases to play.
  const unwritten = CAMPAIGN_ACTS.flatMap((a) => a.missions).find((id) => !getMission(id).phases?.length);
  if (unwritten) {
    const all = storeWith(...CAMPAIGN_ACTS.filter((a) => a.era !== 'tales').flatMap((a) => a.missions)), t = table(all);
    t.hub.update({ refresh: true });
    const p = warTableLayout(400, 400, ui.warTableState(all, {})).pins.find((v) => v.id === unwritten);
    byClass(t.root, 'campMapCanvas')[0].dispatch('click', { offsetX: p.x, offsetY: p.y });
    assert.equal(byClass(t.root, 'campLaunch')[0].disabled, true);
    byClass(t.root, 'campLaunch')[0].click();
    assert.equal(t.callbacks.onLaunch.calls.length, 0);
  }
});

test('War Table: the Hold sells an upgrade once, for Salvage', () => {
  const store = storeWith('p1_cradle'), { root } = table(store);
  tabBtn(root, 'Hold Upgrades').click();
  const cards = byClass(root, 'campUpgrade');
  assert.equal(cards.length, HOLD_UPGRADES.length);
  assert.match(text(byClass(root, 'campBalance')[0]), /Salvage in hand: 100\./);
  const buy = byTag(cards[0], 'button')[0];
  assert.equal(buy.textContent, `Buy · ${HOLD_UPGRADES[0].cost} Salvage`);
  assert.equal(byTag(cards[1], 'button')[0].disabled, true);
  assert.match(text(cards[1]), /Needs: .+ · 2 medal points/);
  buy.click();
  assert.deepEqual([store.active().upgrades, store.active().salvage], [[HOLD_UPGRADES[0].id], 100 - HOLD_UPGRADES[0].cost]);
  assert.equal(byTag(byClass(root, 'campUpgrade')[0], 'button')[0].textContent, 'Owned');
  assert.equal(byClass(root, 'campSalvage')[0].textContent, `Salvage ${100 - HOLD_UPGRADES[0].cost}`);
  assert.ok(byClass(root, 'status')[0].classList.contains('good'));
});

test('War Table: the Vault carries what its shelves hold', () => {
  const store = storeWith(), { root } = table(store);
  tabBtn(root, 'Relic Vault').click();
  assert.match(text(byClass(root, 'campVault')[0]), /The Vault is empty/);
  store.recordResult(won('p1_cradle', { relicRewards: ['hollowpoint', 'pierce'] }));
  tabBtn(root, 'Relic Vault').click();
  const carry = () => byClass(root, 'campCarry');
  assert.equal(carry().length, 2);
  carry()[0].click();
  assert.deepEqual(store.active().equipped, ['hollowpoint']);
  assert.deepEqual(carry().map((b) => [b.textContent, b.getAttribute('aria-pressed')]), [['Carried', 'true'], ['Carry', 'false']]);
  carry()[1].click();
  assert.deepEqual(store.active().equipped, ['pierce'], 'one shelf: the newer Relic takes it');
  carry()[1].click();
  assert.deepEqual(store.active().equipped, []);
  assert.match(text(byClass(root, 'campRelic')[0]), /Dace Unwin/, 'whose it was');
});

test('War Table: the Codex tab and the films gallery', () => {
  const store = storeWith();
  store.recordResult(won('p1_cradle', { recordsUnlocked: [RECORD_IDS[0]] }));
  const { root, callbacks } = table(store);
  tabBtn(root, 'Salvage Record').click();
  assert.equal(byClass(root, 'campEntry').length, 22 + ui.codexEntries(store).remembrances.length + 6);
  assert.match(text(byClass(root, 'campReader')[0]), /In the margin/);
  assert.equal(byClass(root, 'campArchive').length, 1, 'the archival header');
  byClass(root, 'campEntry')[1].click();
  assert.match(text(byClass(root, 'campReader')[0]), /^Record 2Sealed\./);

  tabBtn(root, 'Films').click();
  const films = byClass(root, 'campFilm');
  assert.deepEqual(films.map((b) => b.getAttribute('data-campaign-film')), Object.keys(CAMPAIGN_FILMS));
  assert.ok(elements(root).every((n) => n.getAttribute('data-film') === null && n.dataset.film === undefined), 'never the skirmish films\' attribute');
  films.find((b) => b.getAttribute('data-campaign-film') === 'crossing').click();
  films.find((b) => b.getAttribute('data-campaign-film') === 'citadel').click(); // not reached yet: disabled
  assert.match(text(byClass(root, 'campFilmCard').find((c) => byClass(c, 'campFilm')[0].getAttribute('data-campaign-film') === 'last-ember')), /Skirmish ending · classic vigil/);
  assert.deepEqual(callbacks.onFilm.calls, [['crossing']]);
  button(root, 'Close').click();
  assert.equal(callbacks.onClose.calls.length, 1);
});

test('createSalvageCodexUI stands by itself and reads the save again on update', () => {
  const store = storeWith(), container = new FakeNode('div');
  const codex = ui.createSalvageCodexUI({ container, store });
  assert.equal(container.children[0], codex.root);
  assert.match(text(codex.root), /0 of 22 Salvage Records recovered\./);
  store.recordResult(won('p1_cradle', { recordsUnlocked: [RECORD_IDS[0]] }));
  codex.update();
  assert.match(text(codex.root), /1 of 22 Salvage Records recovered\./);
  codex.destroy();
  assert.equal(container.children.length, 0);
});

// ---- The mission's strip -------------------------------------------------------------------------

const snapshot = (extra = {}) => ({
  missionId: 'c01_landfall', act: 'act1_landfall', era: '262D', team: 2, difficulty: 'veteran', phaseIndex: 0, phaseLabel: 'The seven terraces',
  objectives: [
    { id: 'lamps', label: 'Light the terrace lamps', cur: 1, target: 3, done: false, optional: false },
    { id: 'hearth', label: 'Keep the Ember above 90%', cur: 95, target: 90, done: true, optional: true },
    { id: 'falls', label: 'No more than 2 falls', cur: 3, target: 2, done: false, optional: true },
  ],
  checkpointReady: false, outcome: null, ...extra,
});

test('mission HUD: hidden outside a mission, then the phase and the objectives, guards holding or missed', () => {
  const container = new FakeNode('div'), hudUI = ui.createCampaignHudUI({ container, callbacks: {} });
  assert.equal(hudUI.root.hidden, true, 'a skirmish never sees it');
  hudUI.update(null, { isHost: true, slot: 3 });
  assert.equal(hudUI.root.hidden, true);
  hudUI.update(snapshot(), { isHost: false, slot: 11 });
  assert.equal(hudUI.root.hidden, false);
  assert.equal(byClass(hudUI.root, 'campPhase')[0].textContent, '262 D. · The seven terraces');
  const rows = byClass(hudUI.root, 'campObj');
  assert.deepEqual(rows.map((r) => ['open', 'holding', 'missed'].find((s) => r.classList.contains(s))), ['open', 'holding', 'missed']);
  assert.deepEqual(rows.map((r) => r.textContent), ['Light the terrace lamps1/3', 'Bonus: Keep the Ember above 90%holding', 'Bonus: No more than 2 fallsmissed']);
  const list = byClass(hudUI.root, 'campObjs')[0], before = list.children[0];
  hudUI.update(snapshot(), { isHost: false, slot: 11 });
  assert.equal(list.children[0], before, 'a still strip is left alone');
  hudUI.update(snapshot({ outcome: 'victory' }), { slot: 11 });
  assert.equal(hudUI.root.hidden, true, 'the debrief has the screen at the end');
});

test('mission HUD: the comms box, the horn and the checkpoint', () => {
  const onAction = spy(), hudUI = ui.createCampaignHudUI({ container: new FakeNode('div'), callbacks: { onAction } });
  const comms = { id: 4, speaker: 'wren', portrait: 'wren', tone: 'frank', text: 'I hold a lamp.', ttl: 3, maxTtl: 6 };
  hudUI.update(snapshot({ comms }), { isHost: false, slot: 11 });
  const box = byClass(hudUI.root, 'campComms')[0];
  assert.deepEqual([byClass(box, 'campName')[0].textContent, byClass(box, 'campTitle')[0].textContent, byClass(box, 'campText')[0].textContent], [SPEAKERS.wren.name, SPEAKERS.wren.title, 'I hold a lamp.']);
  assert.equal(box.style['--speaker'], `var(${SPEAKERS.wren.colorToken})`);
  assert.ok(byTag(box, 'canvas')[0].ctx.calls > 10, 'the portrait is drawn');
  assert.equal(elements(box).find((n) => n.classList.contains('campTtl')).style['--left'], '50%');
  assert.equal(byClass(box, 'campAdvance').length, 0, 'only the host goes on');
  assert.equal(byClass(hudUI.root, 'campRetry').length, 0);
  assert.deepEqual(byClass(hudUI.root, 'campCall').map((b) => b.textContent), ['Hearth', 'Well', 'Raid']);

  hudUI.update(snapshot({ comms: { ...comms, speaker: 'someone_new', portrait: undefined }, checkpointReady: true, horns: ['hearth', 'well', 'raid', 'level'] }), { isHost: true, slot: 11, room: { code: 'ABCD' }, baseUrl: 'https://example.test/' });
  assert.equal(byClass(box, 'campName')[0].textContent, 'someone_new', 'an unknown speaker is shown by its key');
  byClass(box, 'campAdvance')[0].click();
  byClass(hudUI.root, 'campRetry')[0].click();
  assert.deepEqual(byClass(hudUI.root, 'campCall').map((b) => b.textContent), ['Hearth', 'Well', 'Raid', 'Level']);
  assert.deepEqual(byClass(hudUI.root, 'campCall').map((b) => b.getAttribute('title')), [
    'Two short notes: everyone home to the Ember.',
    'One falling note: everyone to the Well.',
    'One long rising note: go out and raid.',
    'One long level note: every hold, together.',
  ]);
  byClass(hudUI.root, 'campCall')[3].click();
  byClass(hudUI.root, 'campCall')[1].click();
  assert.deepEqual(onAction.calls, [['advanceComms', undefined], ['retryCheckpoint', undefined], ['triggerHorn', 'level'], ['triggerHorn', 'well']]);
  assert.equal(byClass(hudUI.root, 'campRoomTag')[0].textContent, 'Room ABCD');

  hudUI.update(snapshot(), { slot: 2, unsaved: true });
  assert.ok(button(hudUI.root, 'Start a save'), 'a player with no save is told in the mission');
  hudUI.update(snapshot({ missionId: 'c12_citadel' }), { isHost: true, slot: 2 });
  assert.equal(button(hudUI.root, 'Start a save'), undefined);
  assert.equal(byClass(hudUI.root, 'campComms').length, 0, 'nobody speaking: no box');
  assert.equal(byClass(hudUI.root, 'campCall').length, 4, 'the Citadel has the long call');
  hudUI.update(snapshot(), { isHost: true, slot: -1 });
  assert.equal(byClass(hudUI.root, 'campHorn').length, 0, 'a watcher has no horn');
  hudUI.destroy();
});

// ---- The debrief ---------------------------------------------------------------------------------

test('debrief: victory, its medal, objectives, gains, lines and the host\'s buttons', () => {
  const onAction = spy(), onLeave = spy(), container = new FakeNode('div');
  const debrief = ui.createDebriefUI({ container, callbacks: { onAction, onLeave } });
  assert.equal(debrief.root.hidden, true);
  const store = storeWith(), outcome = won('p1_cradle', { recordsUnlocked: [RECORD_IDS[0]], relicRewards: ['hollowpoint'] }), gains = store.recordResult(outcome);
  debrief.update(outcome, gains, { isHost: true });
  const root = debrief.root;
  assert.equal(root.hidden, false);
  assert.equal(byTag(root, 'h2')[0].textContent, 'Victory');
  assert.ok(root.classList.contains('won'));
  assert.equal(byClass(root, 'medal-gold')[0].textContent, 'Gold');
  assert.deepEqual(byClass(root, 'campObj').map((r) => r.classList.contains('done')), [true, false]);
  assert.deepEqual(byClass(root, 'campReward').map((r) => r.textContent), ['Salvage+100', `Salvage Record${ui.codexEntries(store).salvage[0].title}`, 'Relic for the VaultHollow Point', `Hold upgrade opened${HOLD_UPGRADES[0].name}`]);
  assert.ok(byClass(root, 'campLine').length > 0 && byTag(byClass(root, 'campLine')[0], 'canvas').length === 1);
  assert.deepEqual(byTag(byClass(root, 'campDebriefActs')[0], 'button').map((b) => b.textContent), ['Next Mission', 'War Table']);
  const first = root.children[0];
  debrief.update(outcome, gains, { isHost: true });
  assert.equal(root.children[0], first, 'the same result is not built again');
  button(root, 'Next Mission').click();
  button(root, 'War Table').click();
  assert.deepEqual([onAction.calls, onLeave.calls.length], [[['requestNext']], 1]);
});

test('a crew stays together: War Table on the debrief leaves nobody, Leave room says what it does, and only the host sets out', () => {
  const onTable = spy(), onLeave = spy(), debrief = ui.createDebriefUI({ container: new FakeNode('div'), callbacks: { onTable, onLeave } });
  debrief.update(won('p1_cradle'), null, { isHost: true, crew: true });
  button(debrief.root, 'War Table').click();
  assert.deepEqual([onTable.calls.length, onLeave.calls.length], [1, 0]);
  button(debrief.root, 'Leave room').click();
  assert.equal(onLeave.calls.length, 1);

  const { root, callbacks, hub } = table(storeWith('p1_cradle'));
  hub.update({ room: { code: 'ABCD', players: 3, maxPlayers: 4 }, guest: true });
  button(root, `2. ${getMission('p2_first_night').title}`).click();
  assert.equal(button(root, 'Set out with the crew').disabled, true);
  assert.match(text(root), /The host of your room picks the mission\./);
  hub.update({ guest: false }); // the crown passed on
  const seats = byClass(root, 'campPlayers')[0];
  assert.deepEqual([seats.value, seats.children.map((o) => o.value)], ['4', ['3', '4', '5']], 'the room\'s seats, and no fewer than its players');
  seats.value = '5';
  seats.dispatch('change');
  button(root, 'Set out with the crew').click();
  const { missionId, maxPlayers } = callbacks.onLaunch.calls[0][0];
  assert.deepEqual([missionId, maxPlayers], ['p2_first_night', 5]);
});

test('debrief: defeat offers the checkpoint to the host, and a guest is told nothing was saved', () => {
  const onAction = spy(), onSave = spy(), debrief = ui.createDebriefUI({ container: new FakeNode('div'), callbacks: { onAction, onSave } }), root = debrief.root;
  debrief.update({ ...won('p2_first_night'), outcome: 'defeat', medal: 'none', failure: 'The Ember went out' }, null, { isHost: true });
  assert.equal(byTag(root, 'h2')[0].textContent, 'Defeat');
  assert.ok(root.classList.contains('lost') && !root.classList.contains('won'));
  assert.equal(byClass(root, 'campFailure')[0].textContent, 'The Ember went out');
  assert.equal(byClass(root, 'campReward').length, 0);
  assert.equal(byClass(root, 'medal-none').length, 1);
  button(root, 'Retry Checkpoint').click();
  assert.deepEqual(onAction.calls, [['retryCheckpoint']]);
  assert.equal(button(root, 'Next Mission'), undefined);

  debrief.update(won('p1_cradle'), null, { isHost: false });
  assert.deepEqual(byTag(byClass(root, 'campDebriefActs')[0], 'button').map((b) => b.textContent), ['War Table'], 'a guest only leaves');
  assert.match(text(root), /Not saved: you have no save here\./);
  button(root, 'Start a save and keep this').click();
  assert.equal(onSave.calls.length, 1);
  assert.match(text(root), /The host chooses what comes next\./);
  debrief.update(null);
  assert.equal(root.hidden, true);
});
