// hud.js: its pure helpers, then each controller against a tiny stand-in for the DOM (createElement and
// the few node methods hud.js uses), and a static check that the file builds no markup and writes no colour.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { ALL_HERO_IDS, HERO_ASPECTS, HEROES, MAPS, SCENARIOS, TEAMS, createGame } from '../public/sim.js';
import { diffMutators, encodeProfile } from '../public/rooms.js';
import { STARTER_BLUEPRINTS, createBlueprintStore, blueprintCostEstimate, validateBlueprint } from '../public/blueprints.js';
import { createAchievementStore, ACHIEVEMENTS } from '../public/achievements.js';
import { buildMatchInsights } from '../public/analytics.js';
import * as hud from '../public/hud.js';

// ---- A stand-in DOM ------------------------------------------------------------------------------

let mutations = 0;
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
    const style = { width: '' };
    style.setProperty = (k, v) => { style[k] = String(v); };
    this.style = style;
    const classes = this.classes;
    this.classList = {
      add: (...c) => c.forEach((x) => classes.add(x)),
      remove: (...c) => c.forEach((x) => classes.delete(x)),
      contains: (c) => classes.has(c),
      toggle: (c, on = !classes.has(c)) => { if (on) classes.add(c); else classes.delete(c); mutations++; return on; },
    };
  }
  get className() { return [...this.classes].join(' '); }
  set className(v) { this.classes.clear(); String(v).split(/\s+/).filter(Boolean).forEach((c) => this.classes.add(c)); }
  get textContent() { return this.children.map((c) => c.textContent).join(''); }
  set textContent(v) { mutations++; this.detachAll(); if (v !== '') this.attach(new FakeText(String(v))); }
  detachAll() { for (const c of this.children) c.parent = null; this.children = []; }
  attach(n) { if (typeof n === 'string') n = new FakeText(n); n.remove?.(); n.parent = this; this.children.push(n); }
  append(...nodes) { mutations++; nodes.forEach((n) => this.attach(n)); }
  replaceChildren(...nodes) { mutations++; this.detachAll(); nodes.forEach((n) => this.attach(n)); }
  remove() { if (this.parent) this.parent.children.splice(this.parent.children.indexOf(this), 1); this.parent = null; }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
  addEventListener(type, fn) { (this.listeners[type] ??= []).push(fn); }
  dispatch(type, extra = {}) { for (const fn of this.listeners[type] ?? []) fn({ type, target: this, ...extra }); }
  click() { if (!this.disabled) this.dispatch('click'); }
  focus() {}
  select() {}
  getContext() { return { clearRect: () => { this.cleared = (this.cleared ?? 0) + 1; } }; }
}
globalThis.document = { createElement: (tag) => new FakeNode(tag), activeElement: null };

const elements = (root) => root.children.filter((c) => c instanceof FakeNode).flatMap((c) => [c, ...elements(c)]);
const byClass = (root, cls) => elements(root).filter((n) => n.classList.contains(cls));
const byTag = (root, tag) => elements(root).filter((n) => n.tagName === tag.toUpperCase());
const button = (root, text) => byTag(root, 'button').find((b) => b.textContent === text);
const tick = () => new Promise((r) => setImmediate(r));
const memoryStorage = () => {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
};
const spy = () => {
  const calls = [];
  const fn = (...a) => { calls.push(a); };
  fn.calls = calls;
  return fn;
};

// ---- Static checks -------------------------------------------------------------------------------

test('hud.js builds no markup from strings and writes no colour literal', async () => {
  const src = await readFile(new URL('../public/hud.js', import.meta.url), 'utf8');
  for (const banned of [/\binnerHTML\b/, /\bouterHTML\b/, /\binsertAdjacentHTML\b/, /\beval\s*\(/, /\bnew\s+Function\b/, /document\.write/]) {
    assert.doesNotMatch(src, banned, `hud.js must not use ${banned}`);
  }
  assert.doesNotMatch(src, /#[0-9a-fA-F]{3,8}\b/, 'no hex colour literal');
  assert.doesNotMatch(src, /\b(rgba?|hsla?)\s*\(/, 'no rgb() or hsl() colour literal');
});

test('every name hud.js imports exists in the module it names', async () => {
  const src = await readFile(new URL('../public/hud.js', import.meta.url), 'utf8');
  const imports = [...src.matchAll(/import\s*\{([^}]+)\}\s*from\s*'([^']+)'/g)];
  assert.ok(imports.length >= 5);
  for (const [, names, from] of imports) {
    const mod = await import(new URL(from, new URL('../public/hud.js', import.meta.url)));
    for (const name of names.split(',').map((n) => n.trim()).filter(Boolean)) {
      assert.notEqual(mod[name], undefined, `${from} exports ${name}`);
    }
  }
});

// ---- Pure helpers --------------------------------------------------------------------------------

test('el, clear and btn build safe nodes', () => {
  const p = hud.el('p', 'a b', '<b>not markup</b>');
  assert.equal(p.tagName, 'P');
  assert.equal(p.className, 'a b');
  assert.equal(p.textContent, '<b>not markup</b>');
  assert.equal(p.children.length, 1, 'set as one text node');
  assert.equal(hud.el('div').className, '');
  assert.equal(hud.el('span', '', 0).textContent, '0');
  const box = hud.el('div');
  box.append(hud.el('i'), hud.el('i'));
  assert.equal(hud.clear(box), box);
  assert.equal(box.children.length, 0);
  const hit = spy();
  const b = hud.btn('Go', hit, 'primary');
  assert.equal(b.type, 'button');
  b.click();
  assert.equal(hit.calls.length, 1);
  assert.ok(b.classList.contains('primary'));
});

test('copyText uses the clipboard it is given and reports failure', async () => {
  const wrote = [];
  assert.equal(await hud.copyText('x', { writeText: async (t) => wrote.push(t) }), true);
  assert.deepEqual(wrote, ['x']);
  assert.equal(await hud.copyText('x', { writeText: async () => { throw new Error('denied'); } }), false);
  assert.equal(await hud.copyText('x', null), false);
  assert.equal(await hud.copyText('', { writeText: async () => {} }), false);
});

test('formatDuration and formatScrap', () => {
  assert.equal(hud.formatDuration(0), '0:00');
  assert.equal(hud.formatDuration(65.9), '1:05');
  assert.equal(hud.formatDuration(3725), '1:02:05');
  for (const bad of [-1, NaN, Infinity, Number.MAX_SAFE_INTEGER, '60', null]) assert.equal(hud.formatDuration(bad), '—');
  assert.equal(hud.formatScrap(0), '0');
  assert.equal(hud.formatScrap(999), '999');
  assert.equal(hud.formatScrap(9999), '9,999');
  assert.equal(hud.formatScrap(12345), '12.3k');
  assert.equal(hud.formatScrap(10000), '10k');
  assert.equal(hud.formatScrap(1_500_000), '1.5M');
  assert.equal(hud.formatScrap(-5), '0');
  assert.equal(hud.formatScrap('lots'), '0');
});

test('mutator badges show only what differs from the defaults', () => {
  assert.deepEqual(hud.formatMutatorBadges({}), []);
  const texts = hud.formatMutatorBadges({ teams: 2, map: 'ruin', pvp: false, stake: 3, seed: 42, botDifficulty: 'veteran', startScrap: 120 }).map((b) => b.text);
  assert.deepEqual(texts.sort(), ['Bots: Veteran', MAPS.ruin.name, 'Duel', 'PvP: Off', 'Seed: 42', 'Stake III', 'Start Scrap: 120'].sort());
  const citadel = hud.formatMutatorBadges({ teams: 1 });
  assert.deepEqual(citadel.map((b) => b.text), ['Citadel'], 'one badge, not a second for citadel');
  const back = hud.formatMutatorBadges({ stake: 0 }, { stake: 2 });
  assert.deepEqual(back.map((b) => b.text), ['No Stake']);
  const rows = hud.describeMutators({ teams: 2, seed: null, dayLength: 30 });
  assert.deepEqual(rows.map((r) => r.key), ['teams', 'map', 'startScrap', 'dayLength', 'pvp', 'botDifficulty', 'seed', 'lagComp', 'endless', 'march', 'stake', 'draftPick']);
  assert.equal(rows.find((r) => r.key === 'teams').text, 'Duel');
  assert.equal(rows.find((r) => r.key === 'seed').text, 'Random');
  assert.equal(rows.find((r) => r.key === 'dayLength').text, '30 s');
  assert.equal(rows.find((r) => r.key === 'pvp').text, 'On');
  assert.equal(hud.describeMutators({ dayLength: 9999 }).find((r) => r.key === 'dayLength').value, 120, 'cleaned as the server does');
});

test('a room shows the Scrap and the day its Stake sets, unless the host set them', () => {
  for (const stake of [0, 2, 5]) {
    const g = createGame(1, { stake }), m = hud.matchMutators({ stake });
    assert.deepEqual([m.startScrap, m.dayLength], [g.teams[0].scrap, g.dayLength], `Stake ${stake}`);
  }
  assert.deepEqual([hud.matchMutators({ stake: 5, startScrap: 200, dayLength: 90 })].map((m) => [m.startScrap, m.dayLength]), [[200, 90]]);
  const own = { stake: 5, startScrap: 60, dayLength: 50 }, m = hud.matchMutators(own), g = createGame(1, { mutators: diffMutators(own) });
  assert.deepEqual([m.startScrap, m.dayLength, g.teams[0].scrap, g.dayLength], [60, 50, 60, 50], 'the usual numbers, chosen over the Stake\'s');
});

test('a number the host types is shown as the match will have it, and a blank gives it back to the Stake', () => {
  const onUpdateConfig = spy(), ui = hud.createRoomLobbyUI({ callbacks: { onUpdateConfig }, baseUrl: 'http://localhost:3000/' });
  ui.update({ code: 'ABCD', name: 'Den', mutators: { stake: 5 } }, true);
  const [scrap, day] = byClass(ui.root, 'mutatorBar')[0].children.flatMap((f) => f.children).filter((c) => c.type === 'number');
  for (const [box, typed, shown, sent] of [[scrap, '9999', '500', { startScrap: 9999 }], [scrap, '60', '60', { startScrap: 60 }], [day, '1', '15', { dayLength: 1 }], [scrap, '', '45', { startScrap: null }]]) {
    box.value = typed;
    box.dispatch('change');
    assert.equal(box.value, shown);
    assert.deepEqual(onUpdateConfig.calls.at(-1)[0], sent);
  }
});

test('buildShareUrl carries only the room (and seed), never a passcode', () => {
  assert.equal(hud.buildShareUrl('http://host:3000/play?pass=secret&x=1#frag', 'abcd'), 'http://host:3000/play?room=ABCD');
  assert.equal(hud.buildShareUrl('https://user:pw@example.com/', 'WXYZ', 77), 'https://example.com/?room=WXYZ&seed=77');
  assert.equal(hud.buildShareUrl('https://example.com/', 'MAIN'), 'https://example.com/?room=MAIN');
  assert.equal(hud.buildShareUrl('https://example.com/', 'AB'), '', 'too short');
  assert.equal(hud.buildShareUrl('https://example.com/', 'ABC1'), '', '1 is not in the room alphabet');
  assert.equal(hud.buildShareUrl('javascript:alert(1)', 'ABCD'), '');
  assert.equal(hud.buildShareUrl('not a url', 'ABCD'), '');
  assert.equal(hud.buildShareUrl('https://example.com/', 'ABCD', 1.5), 'https://example.com/?room=ABCD', 'a fractional seed is left out');
});

const ROOMS = [
  { code: 'AAAA', name: 'Ice Party', locked: false, status: 'lobby', players: 2, maxPlayers: 15, mutators: { map: 'glacier' } },
  { code: 'BBBB', name: 'Duel Night', locked: true, status: 'lobby', players: 1, maxPlayers: 10, mutators: { teams: 2, map: 'caldera' } },
  { code: 'CCCC', name: 'Packed', locked: false, status: 'playing', players: 5, maxPlayers: 5, mutators: { teams: 1, map: 'spire', stake: 2 } },
  { code: 'DDDD', name: 'Busy', locked: false, status: 'lobby', players: 9, maxPlayers: 15, mutators: { endless: true, pvp: false } },
  { code: '!!', name: 'Broken' },
  null,
];

test('filterRooms searches name, code and tags, filters and sorts joinable rooms first', () => {
  assert.deepEqual(hud.filterRooms(ROOMS).map((r) => r.code), ['DDDD', 'AAAA', 'BBBB', 'CCCC'], 'busiest first, full last, broken rows dropped');
  assert.deepEqual(hud.filterRooms(ROOMS, 'duel').map((r) => r.code), ['BBBB']);
  assert.deepEqual(hud.filterRooms(ROOMS, 'cccc').map((r) => r.code), ['CCCC']);
  assert.deepEqual(hud.filterRooms(ROOMS, 'citadel in match').map((r) => r.code), ['CCCC']);
  assert.deepEqual(hud.filterRooms(ROOMS, 'endless pve').map((r) => r.code), ['DDDD']);
  assert.deepEqual(hud.filterRooms(ROOMS, { map: 'caldera' }).map((r) => r.code), ['BBBB']);
  assert.deepEqual(hud.filterRooms(ROOMS, { hideLocked: true, hideFull: true }).map((r) => r.code), ['DDDD', 'AAAA']);
  assert.deepEqual(hud.filterRooms('nope'), []);
  const idle = { code: 'MAIN', name: 'Main', mutators: { map: '' } };
  assert.deepEqual([hud.roomTags(idle), hud.filterRooms([idle], { map: 'glacier' })], [['Classic'], []], 'an open match nobody plays has no map yet');
  assert.deepEqual(hud.roomTags(ROOMS[2]), ['Citadel', MAPS.spire.name, 'Stake II', 'In match']);
});

const ENTRIES = [
  { id: 'a', player: 'Zed', hero: 'anvil', aspect: 1, map: 'ruin', wave: 9, score: 500, seconds: 600, medal: 'gold', verified: true },
  { id: 'b', player: 'Amy', hero: 'prism', aspect: 'parallax', map: 'glacier', wave: 12, score: 400, seconds: 900 },
  { id: 'c', player: 'Bo', hero: 'dart', aspect: 0, map: 'caldera', wave: 12, score: 400, seconds: 300 },
  { id: 'd', player: 'Cy', hero: 'cog', wave: 3, score: 900 },
];

test('sortLeaderboard ranks by score, wave or time and never mutates its input', () => {
  const before = JSON.stringify(ENTRIES);
  assert.deepEqual(hud.sortLeaderboard(ENTRIES, 'score').map((e) => e.id), ['d', 'a', 'c', 'b']);
  assert.deepEqual(hud.sortLeaderboard(ENTRIES, 'wave').map((e) => e.id), ['c', 'b', 'a', 'd']);
  assert.deepEqual(hud.sortLeaderboard(ENTRIES, 'time').map((e) => e.id), ['c', 'a', 'b', 'd'], 'an unknown time is last');
  assert.deepEqual(hud.sortLeaderboard(ENTRIES, 'bogus').map((e) => e.id), ['d', 'a', 'c', 'b']);
  assert.deepEqual(hud.sortLeaderboard(ENTRIES).map((e) => e.rank), [1, 2, 3, 4]);
  const tie = hud.sortLeaderboard([{ id: '2', player: 'b', score: 1 }, { id: '1', player: 'a', score: 1 }]);
  assert.deepEqual(tie.map((e) => e.player), ['a', 'b'], 'ties fall to the name');
  assert.equal(JSON.stringify(ENTRIES), before);
  assert.deepEqual(hud.sortLeaderboard(null), []);
  assert.deepEqual(hud.LEADERBOARD_SORTS, ['score', 'wave', 'time']);
});

test('board labels, hero and aspect labels and leaderboard cells', () => {
  const boards = hud.defaultBoards('2026-12-19');
  assert.deepEqual(boards.slice(0, 3), ['daily:2026-12-19', 'classic', 'endless']);
  assert.equal(boards.length, 3 + Object.keys(SCENARIOS).length);
  assert.equal(hud.boardLabel('daily:2026-12-19'), 'Daily 2026-12-19');
  assert.equal(hud.boardLabel('classic'), 'Classic');
  const firstScenario = Object.keys(SCENARIOS)[0];
  assert.equal(hud.boardLabel(`scenario:${firstScenario}`), SCENARIOS[firstScenario].name);
  assert.equal(hud.boardLabel('scenario:constructor'), 'constructor', 'no prototype lookups');
  assert.equal(hud.heroAspectLabel('anvil', 1), `Anvil · ${HERO_ASPECTS.anvil[1].name}`);
  assert.equal(hud.heroAspectLabel('prism', 'parallax'), `Prism · ${HERO_ASPECTS.prism[1].name}`);
  assert.equal(hud.heroAspectLabel('dart', 0), `Dart · ${HERO_ASPECTS.dart[0].name}`);
  assert.equal(hud.heroAspectLabel('anvil', 2), `Anvil · ${HERO_ASPECTS.anvil[2].name}`, 'a third Aspect by index');
  assert.equal(hud.heroAspectLabel('anvil', HERO_ASPECTS.anvil[2].id), `Anvil · ${HERO_ASPECTS.anvil[2].name}`, 'and by id');
  assert.equal(hud.heroAspectLabel('cinder', 2), `Cinder · ${HERO_ASPECTS.cinder[0].name}`, 'an index the hero lacks');
  assert.equal(hud.heroAspectLabel('anvil', 'length'), `Anvil · ${HERO_ASPECTS.anvil[0].name}`);
  assert.equal(hud.heroAspectLabel('nobody', 0), '—');
  assert.equal(hud.heroAspectLabel('constructor', 0), '—');
  const c = hud.leaderboardCells({ ...ENTRIES[0], rank: 1, player: 'Zed\u202e\u0007' });
  assert.equal(c.player, 'Zed');
  assert.equal(c.map, MAPS.ruin.name);
  assert.equal(c.time, '10:00');
  assert.equal(c.medal, 'Gold');
  assert.equal(c.medalClass, 'medal medal-gold');
  assert.equal(c.verified, true);
  assert.equal(hud.leaderboardCells({ medal: 'toString' }).medal, '');
});

test('heroRosterCards lists all eleven heroes with their 27 Aspects', () => {
  const cards = hud.heroRosterCards([], 0);
  assert.deepEqual(cards.map((c) => c.kind), ALL_HERO_IDS);
  assert.equal(cards.length, 11);
  assert.equal(cards.flatMap((c) => c.aspects).length, 27);
  for (const card of cards) {
    assert.equal(card.name, HEROES[card.kind].name);
    assert.equal(card.role, HEROES[card.kind].role);
    assert.equal(card.aspects[1].name, HERO_ASPECTS[card.kind][1].name);
    assert.equal(card.aspects[1].desc, HERO_ASPECTS[card.kind][1].desc);
    assert.ok(card.q.text && card.r.text && card.passive);
  }
  assert.equal(cards.find((c) => c.selected).kind, 'anvil', 'seat 0 defaults to Anvil');
  assert.equal(hud.heroRosterCards([], 7).find((c) => c.selected).kind, 'patch', 'seat 7 is Patch by default');
  const chosen = hud.heroRosterCards({ 3: { kind: 'prism', aspect: 1 } }, 3).filter((c) => c.selected);
  assert.equal(chosen.length, 1);
  assert.equal(chosen[0].kind, 'prism');
  assert.equal(chosen[0].aspect, 1);
  const picked = (kind, aspect) => hud.heroRosterCards({ 0: { kind, aspect } }, 0).find((c) => c.selected).aspect;
  assert.equal(picked('anvil', 2), 2, 'a third Aspect is kept');
  assert.equal(picked('cinder', 2), 0);
  assert.equal(picked('anvil', -1), 0);
  assert.equal(picked('anvil', 'length'), 0);
  assert.equal(hud.heroRosterCards({ 0: { kind: 'hacker' } }, 0).find((c) => c.selected).kind, 'anvil');
});

test('a roster card shows the numbers of the Aspect it is on, in its stats and in its texts', () => {
  const on = (kind, aspect) => hud.heroRosterCards([], 7, { [kind]: aspect }).find((c) => c.kind === kind);
  const ram = on('anvil', 1);
  assert.deepEqual([ram.aspect, ram.hp, Math.round(ram.speed * 10) / 10], [1, 324, 181.5]);
  assert.match(ram.r.text, /^4\.5 s: take 75% less damage/);
  assert.match(on('loom', 1).r.text, /^4 s: a vortex/);
  assert.match(on('vesper', 1).r.text, /^7 s: .* 9 HP\/s/);
  assert.match(on('forge', 1).q.text, /by 154, .* for 5 s and grant allies 25 shield/);
  assert.match(on('cog', 1).r.text, /2x faster for 6 s/);
  const chosen = hud.heroRosterCards({ 0: { kind: 'patch', aspect: 1 } }, 0).find((c) => c.selected);
  assert.match(chosen.q.text, /^Heal 60 HP, .* \+20% speed for 2\.5 s/);
  for (const kind of ALL_HERO_IDS) assert.deepEqual([on(kind, 0).q.text, on(kind, 0).r.text], [HEROES[kind].q.text, HEROES[kind].r.text], `${kind}'s plain kit reads as written`);
});

test('seatTeams honours Citadel and Duel', () => {
  assert.deepEqual(hud.seatTeams(null), [0, 1, 2]);
  assert.deepEqual(hud.seatTeams({ teams: 2 }), [0, 1]);
  assert.deepEqual(hud.seatTeams({ teams: 1 }), [0]);
  assert.deepEqual(hud.seatTeams({ citadel: true }), [0]);
});

test('blueprintCardInfo measures, prices and lays out a blueprint', () => {
  const box = STARTER_BLUEPRINTS.find((b) => b.id === 'citadel_box');
  const info = hud.blueprintCardInfo(box);
  assert.equal(info.width, 7);
  assert.equal(info.height, 7);
  assert.equal(info.count, box.items.length);
  assert.equal(info.builtIn, true);
  assert.equal(info.cost, blueprintCostEstimate(box));
  assert.equal(info.cost, info.baseCost);
  assert.deepEqual(info.tags, ['Defense', 'Offense']);
  assert.deepEqual(info.anchor, { x: 3, y: 3 });
  assert.equal(info.rows[3][3], null, 'the middle is open ground');
  assert.equal(info.rows[1][1].type, 'turret');
  assert.equal(info.rows.flat().filter(Boolean).length, info.count);
  const cog = hud.blueprintCardInfo(box, 'cog');
  assert.ok(cog.cost < info.cost, 'Cog builds for less');
  assert.equal(hud.blueprintCardInfo(box, null, { kind: 'anvil', relics: ['fortifier'] }).cost < info.cost, true, 'a Fortifier Relic too');
  const tiered = hud.blueprintCardInfo({ name: 'T', items: [{ dx: 0, dy: 0, type: 'turret', tier: 3 }, { dx: 2, dy: 0, type: 'relay' }] });
  assert.equal(tiered.rows[0][0].tier, 3);
  assert.equal(tiered.rows[0][1], null);
  assert.deepEqual(tiered.tags, ['Offense', 'Economy']);
  assert.equal(tiered.cost, 40 + 40 + 60 + 45);
  assert.equal(hud.blueprintCardInfo({ items: [{ dx: 0, dy: 0, type: 'nuke' }] }), null);
  assert.equal(hud.blueprintCardInfo(null), null);
});

test('blueprintCardInfo tags and draws the Thaw structures', () => {
  const info = hud.blueprintCardInfo({ name: 'Thaw', items: [{ dx: 0, dy: 0, type: 'arc_beacon' }, { dx: 1, dy: 0, type: 'lamp' }, { dx: 2, dy: 0, type: 'press' }] });
  assert.deepEqual(info.tags, ['Offense', 'Support', 'Economy']);
  assert.equal(info.cost, info.baseCost);
  const ui = hud.createBlueprintUI({});
  button(ui.root, 'Storm Bastion').click();
  assert.equal(byClass(ui.root, 'bpCell-arc_beacon')[0].textContent, 'A');
  button(ui.root, 'Foundry Loop').click();
  assert.equal(byClass(ui.root, 'bpCell-lamp')[0].textContent, 'L');
  assert.equal(byClass(ui.root, 'bpCell-press')[0].textContent, 'P');
});

test('formatSourceBreakdown turns telemetry totals into bars', () => {
  const b = hud.formatSourceBreakdown({ authoritative: true, teamBreakdown: { gun: 600, ability: 200, relic: 0, struct: 100, mitigated: 50, heal: 50 } });
  assert.equal(b.authoritative, true);
  assert.equal(b.total, 1000);
  assert.deepEqual(b.rows.map((r) => r.key), hud.SOURCE_KEYS);
  assert.deepEqual(b.rows.map((r) => r.pct), [60, 20, 0, 10, 5, 5]);
  assert.deepEqual(b.rows.map((r) => r.width), [100, 33, 0, 17, 8, 8]);
  assert.equal(b.rows[0].label, 'Guns');
  const bare = hud.formatSourceBreakdown({ gun: -5, heal: NaN });
  assert.equal(bare.total, 0);
  assert.equal(bare.authoritative, false);
  assert.ok(bare.rows.every((r) => r.pct === 0 && r.width === 0));
  assert.equal(hud.formatSourceBreakdown(null).rows.length, 6);
});

test('formatSpectatorTeams reads each team from a snapshot', () => {
  const s = createGame(1);
  let teams = hud.formatSpectatorTeams(s);
  assert.equal(teams.length, 3);
  assert.deepEqual(teams.map((t) => t.name), TEAMS.map((T) => T.name));
  assert.ok(teams.every((t) => t.emberPct === 100 && t.heroesAlive === 5 && t.heroesTotal === 5 && !t.out && t.ultReady === 0));
  assert.equal(teams[0].scrapText, '60');
  s.teams[1].ember.hp = s.teams[1].ember.max / 2;
  s.teams[1].aegis = 3;
  s.teams[1].coreBuff = 1;
  s.heroes[5].ult = 100;
  s.heroes[6].alive = false;
  teams = hud.formatSpectatorTeams(s);
  assert.equal(teams[1].emberPct, 50);
  assert.deepEqual(teams[1].buffs, ['Aegis', 'Blessed']);
  assert.equal(teams[1].ultReady, 1);
  assert.equal(teams[1].heroesAlive, 4);
  const citadel = hud.formatSpectatorTeams(createGame(1, { citadel: true }));
  assert.deepEqual(citadel.map((t) => t.out), [false, true, true]);
  assert.deepEqual(hud.formatSpectatorTeams(null), []);
  assert.equal(hud.spectatorTargetLabel(s, -1), 'Free camera');
  assert.equal(hud.spectatorTargetLabel(s, 101), 'Azure Ember');
  assert.equal(hud.spectatorTargetLabel(s, 0), 'Amber Anvil');
  assert.equal(hud.spectatorTargetLabel(s, 99), 'Free camera');
});

test('formatKillFeedEntry classes each kind and drops unknown ones', () => {
  for (const kind of hud.KILL_FEED_KINDS) assert.equal(hud.formatKillFeedEntry({ id: 1, kind, text: 'x', ttl: 5 }).cls, `kf-${kind}`);
  assert.equal(hud.KILL_FEED_KINDS.length, 10);
  assert.equal(hud.formatKillFeedEntry({ kind: 'rumour', text: 'x' }), null);
  assert.equal(hud.formatKillFeedEntry('kill'), null);
  const ping = hud.formatKillFeedEntry({ id: 2, kind: 'ping', ping: 'defend', text: 'Defend\u0000 the\nEmber!', team: 1, ttl: 1 });
  assert.equal(ping.tag, 'DEF');
  assert.equal(ping.text, 'Defend the Ember!');
  assert.equal(ping.team, 1);
  assert.equal(ping.fading, true);
  const plainKill = hud.formatKillFeedEntry({ kind: 'kill', team: 9, ttl: 6 });
  assert.equal(plainKill.team, null);
  assert.equal(plainKill.fading, false);
  assert.equal(plainKill.text, 'kill');
  assert.equal(plainKill.id, null);
});

test('filterDeaths and formatShareSummary', () => {
  const deaths = [{ x: 1, y: 2, ally: true }, { x: 3, y: 4, ally: false }, { x: NaN, y: 1, ally: true }, null];
  assert.equal(hud.filterDeaths(deaths).length, 2);
  assert.equal(hud.filterDeaths(deaths, { ally: false }).length, 1);
  assert.equal(hud.filterDeaths(deaths, { enemy: false })[0].ally, true);
  assert.deepEqual(hud.filterDeaths(null), []);
  const text = hud.formatShareSummary({ nightsHeld: 7, totalMyDmg: 12345, totalScrapEarned: 800, teamDeaths: 1 }, { team: 2, hero: 'bramble', won: true });
  assert.equal(text, 'Emberhold · Team Jade · Bramble · Held 7 nights · Victory · 12.3k damage · 800 Scrap · 1 ally fall');
  assert.equal(hud.formatShareSummary(null), 'Emberhold · 0 damage · 0 Scrap');
});

test('validateProfileImportText names every way a paste can fail', () => {
  assert.equal(hud.validateProfileImportText('').error, 'empty');
  assert.equal(hud.validateProfileImportText(null).error, 'empty');
  assert.equal(hud.validateProfileImportText('hello').error, 'version');
  assert.equal(hud.validateProfileImportText('EHP1.abc').error, 'format');
  assert.equal(hud.validateProfileImportText('EHP1.' + 'A'.repeat(70000)).error, 'size');
  const good = encodeProfile({ achievements: { unlocked: { first_blood: 5, scrapper: 9, not_a_trophy: 1 }, title: 'kindled' }, title: 'kindled' });
  const ok = hud.validateProfileImportText(`  ${good}\n`);
  assert.equal(ok.ok, true);
  assert.equal(ok.trophies, 2);
  assert.equal(ok.title, 'Kindled');
  assert.match(ok.message, new RegExp(`2 of ${ACHIEVEMENTS.length} trophies`));
  const tampered = good.slice(0, -1) + (good.endsWith('0') ? '1' : '0');
  assert.equal(hud.validateProfileImportText(tampered).error, 'checksum');
  assert.equal(hud.validateProfileImportText(encodeProfile({ prefs: { shake: true } })).error, 'nothing');
  const fresh = createAchievementStore(memoryStorage()).exportProfile();
  assert.equal(hud.validateProfileImportText(fresh).ok, true);
  assert.equal(hud.profileErrorMessage('bogus'), hud.profileErrorMessage('data'));
});

// ---- Controllers ---------------------------------------------------------------------------------

test('room lobby: browser, passcode prompt and create form', () => {
  const cb = { onListRooms: spy(), onJoinRoom: spy(), onCreateRoom: spy(), onOpenLeaderboard: spy(), onOpenTheater: spy(), onOpenScenarios: spy(), onOpenBlueprints: spy() };
  const container = hud.el('div');
  const ui = hud.createRoomLobbyUI({ container, callbacks: cb, baseUrl: 'http://localhost:3000/' });
  assert.equal(container.children[0], ui.root);
  assert.equal(byClass(ui.root, 'empty')[0].textContent, 'No open rooms yet. Create one below.');
  ui.renderRooms(ROOMS);
  assert.equal(byClass(ui.root, 'roomRow').length, 4);
  assert.equal(byClass(ui.root, 'lock').length, 1);
  const full = byClass(ui.root, 'roomRow').find((r) => r.textContent.includes('Packed'));
  assert.equal(button(full, 'Full').disabled, true);

  const search = byClass(ui.root, 'roomSearch')[0];
  search.value = 'ice';
  search.dispatch('input');
  assert.equal(byClass(ui.root, 'roomRow').length, 1);
  button(byClass(ui.root, 'roomRow')[0], 'Join').click();
  assert.deepEqual(cb.onJoinRoom.calls.at(-1), ['AAAA', '']);

  search.value = 'duel';
  search.dispatch('input');
  button(byClass(ui.root, 'roomRow')[0], 'Join').click();
  const prompt = byClass(ui.root, 'joinPrompt')[0];
  assert.equal(prompt.hidden, false);
  const pass = byClass(ui.root, 'passcode')[0];
  pass.value = 'hunter2';
  ui.renderRooms(ROOMS); // a refresh keeps the prompt and what is typed
  assert.equal(pass.value, 'hunter2');
  pass.dispatch('keydown', { key: 'Enter' });
  assert.deepEqual(cb.onJoinRoom.calls.at(-1), ['BBBB', 'hunter2']);
  assert.equal(pass.value, '', 'the passcode is not kept');
  assert.equal(prompt.hidden, true);

  button(ui.root, 'Refresh').click();
  assert.equal(cb.onListRooms.calls.length, 1);
  button(ui.root, 'Create room').click();
  assert.equal(cb.onCreateRoom.calls.pop()[0].name, 'Emberhold room', 'a room left unnamed gets a name: a controller cannot type one');
  byClass(ui.root, 'newRoomName')[0].value = 'x'.repeat(41);
  button(ui.root, 'Create room').click();
  assert.equal(cb.onCreateRoom.calls.length, 0, 'a name must fit');
  assert.ok(byClass(ui.root, 'status')[0].classList.contains('bad'));
  byClass(ui.root, 'newRoomName')[0].value = '  Friday Siege ';
  byClass(ui.root, 'newRoomPass')[0].value = 'pw';
  byClass(ui.root, 'newRoomMap')[0].value = 'ruin';
  button(ui.root, 'Create room').click();
  assert.deepEqual(cb.onCreateRoom.calls[0][0], { name: 'Friday Siege', passcode: 'pw', public: true, map: 'ruin' });
  assert.equal(byClass(ui.root, 'newRoomPass')[0].value, '');
  for (const [label, fn] of [['Leaderboards', 'onOpenLeaderboard'], ['Theater', 'onOpenTheater'], ['Scenarios', 'onOpenScenarios'], ['Blueprints', 'onOpenBlueprints']]) {
    button(ui.root, label).click();
    assert.equal(cb[fn].calls.length, 1, label);
  }
});

test('room lobby: the room panel, share link and host-aware mutator bar', async () => {
  const cb = { onUpdateConfig: spy(), onLeaveRoom: spy(), onShareLink: spy() };
  const ui = hud.createRoomLobbyUI({ callbacks: cb, baseUrl: 'http://localhost:3000/?pass=leak' });
  const panel = byClass(ui.root, 'currentRoom')[0];
  assert.equal(panel.hidden, true);
  const room = { code: 'abcd', name: 'Ours', locked: true, public: false, status: 'lobby', players: 3, maxPlayers: 10, mutators: { teams: 2, map: 'caldera', seed: 5 } };
  ui.update(room, false);
  assert.equal(panel.hidden, false);
  assert.equal(byClass(ui.root, 'roomTitle')[0].textContent, 'Ours · ABCD');
  assert.equal(byClass(ui.root, 'host')[0].hidden, true);
  assert.equal(byClass(ui.root, 'shareLink')[0].value, 'http://localhost:3000/?room=ABCD&seed=5');
  assert.equal(byTag(byClass(ui.root, 'mutatorList')[0], 'dt').length, 12, 'read-only for a guest');
  assert.equal(byTag(byClass(ui.root, 'mutatorBar')[0], 'select').length, 0);
  assert.deepEqual(byClass(ui.root, 'mutator').map((b) => b.textContent).sort(), ['Duel', MAPS.caldera.name, 'Seed: 5'].sort());
  const quiet = mutations;
  ui.update(room, false);
  assert.equal(mutations, quiet, 'an unchanged room leaves the page alone');

  ui.update(room, true);
  assert.equal(byClass(ui.root, 'host')[0].hidden, false);
  const bar = byClass(ui.root, 'mutatorBar')[0];
  const selects = byTag(bar, 'select'), inputs = byTag(bar, 'input');
  assert.equal(selects.length + inputs.length, 12);
  const teams = selects[0];
  assert.equal(teams.value, '2');
  teams.value = '1';
  teams.dispatch('change');
  assert.deepEqual(cb.onUpdateConfig.calls.at(-1), [{ teams: 1 }]);
  const seed = inputs.find((i) => i.getAttribute('placeholder') === 'Random');
  assert.equal(seed.value, '5');
  seed.value = '12x';
  seed.dispatch('change');
  assert.equal(cb.onUpdateConfig.calls.length, 1, 'a bad seed is not sent');
  seed.value = '';
  seed.dispatch('change');
  assert.deepEqual(cb.onUpdateConfig.calls.at(-1), [{ seed: null }]);
  const pvp = inputs.find((i) => i.type === 'checkbox');
  pvp.checked = false;
  pvp.dispatch('change');
  assert.deepEqual(cb.onUpdateConfig.calls.at(-1), [{ pvp: false }]);
  ui.update({ ...room, mutators: { teams: 1 } }, true);
  const endless = inputs.filter((i) => i.type === 'checkbox')[2];
  assert.equal(endless.disabled, true, 'a Citadel cannot be endless');

  button(ui.root, 'Copy link').click();
  await tick();
  assert.deepEqual(cb.onShareLink.calls[0], ['http://localhost:3000/?room=ABCD']);
  const copied = byClass(ui.root, 'status')[0]; // Node has no clipboard, so the fallback shows
  assert.equal(copied.textContent, 'Could not copy: select the link and copy it yourself.');
  assert.ok(copied.classList.contains('bad'));
  button(ui.root, 'Leave room').click();
  assert.equal(cb.onLeaveRoom.calls.length, 1);
  ui.update(null);
  assert.equal(panel.hidden, true);
});

test('leaderboard: tabs, sorting, states and stale answers', () => {
  const cb = { onSelectBoard: spy(), onRefresh: spy(), onClose: spy() };
  const ui = hud.createLeaderboardUI({ callbacks: cb, today: '2026-12-19' });
  const tabs = byClass(ui.root, 'tab');
  assert.equal(tabs.length, 3 + Object.keys(SCENARIOS).length);
  assert.equal(tabs[0].getAttribute('aria-selected'), 'true');
  assert.equal(byTag(ui.root, 'th').map((t) => t.textContent).join('|'), '#|Player|Hero / Aspect|Map|Wave|Score|Time|Medal');
  assert.equal(byClass(ui.root, 'empty')[0].textContent, 'No runs on this board yet.');
  ui.setEntries(ENTRIES);
  const players = () => byClass(ui.root, 'player').map((td) => byTag(td, 'strong')[0].textContent);
  assert.deepEqual(players(), ['Cy', 'Zed', 'Bo', 'Amy']);
  assert.equal(byClass(ui.root, 'good').length, 1, 'one verified run');
  assert.equal(byClass(ui.root, 'medal-gold').length, 1);
  button(ui.root, 'Wave').click();
  assert.equal(ui.sortBy, 'wave');
  assert.deepEqual(players(), ['Bo', 'Amy', 'Zed', 'Cy']);
  assert.equal(button(ui.root, 'Wave').getAttribute('aria-pressed'), 'true');
  button(ui.root, 'Classic').click();
  assert.equal(ui.board, 'classic');
  assert.deepEqual(cb.onSelectBoard.calls.at(-1), ['classic']);
  assert.equal(byClass(ui.root, 'loading').length, 1);
  ui.setEntries([{ player: 'Late', score: 1 }], 'daily:2026-12-19');
  assert.equal(byClass(ui.root, 'loading').length, 1, 'an answer for another board is ignored');
  ui.setError('timeout');
  assert.match(byClass(ui.root, 'bad')[0].textContent, /timeout/);
  button(ui.root, 'Refresh').click();
  assert.deepEqual(cb.onRefresh.calls[0], ['classic']);
  button(ui.root, 'Close').click();
  assert.equal(cb.onClose.calls.length, 1);
  ui.setBoards(['classic', 'endless']);
  assert.equal(byClass(ui.root, 'tab').length, 2);
});

test('roster: eleven cards, 27 Aspect buttons, seats by mode', () => {
  const cb = { onSelectHero: spy(), onSelectSeat: spy() };
  const drawn = [];
  const art = { heroSprite: (kind, team, f, aspect) => { drawn.push([kind, team, aspect]); return hud.el('canvas'); } };
  const ui = hud.createRosterUI({ art, callbacks: cb });
  assert.equal(byClass(ui.root, 'heroCard').length, 11);
  assert.equal(byClass(ui.root, 'aspect').length, 27);
  assert.deepEqual(byClass(ui.root, 'heroCard').map((c) => c.dataset.kind), ALL_HERO_IDS);
  assert.equal(drawn.length, 11);
  assert.equal(byClass(ui.root, 'seatRow').length, 3);
  assert.equal(byClass(ui.root, 'seat').length, 15);
  const cinder = byClass(ui.root, 'heroCard').find((c) => c.dataset.kind === 'cinder');
  const altName = HERO_ASPECTS.cinder[1].name;
  assert.ok(button(cinder, 'Standard'));
  assert.ok(button(cinder, altName));
  button(cinder, altName).click(); // shows the alternate without choosing it
  assert.equal(cb.onSelectHero.calls.length, 0);
  const cinder2 = byClass(ui.root, 'heroCard').find((c) => c.dataset.kind === 'cinder');
  assert.match(byClass(cinder2, 'aspectDesc')[0].textContent, new RegExp(altName));
  button(cinder2, 'Pick Cinder').click();
  assert.deepEqual(cb.onSelectHero.calls.at(-1), [0, 'cinder', 1]);
  const chosen = byClass(ui.root, 'heroCard').find((c) => c.classList.contains('selected'));
  assert.equal(chosen.dataset.kind, 'cinder');
  button(chosen, 'Standard').click(); // the chosen hero's aspect follows the switch
  assert.deepEqual(cb.onSelectHero.calls.at(-1), [0, 'cinder', 0]);

  const anvil = () => byClass(ui.root, 'heroCard').find((c) => c.dataset.kind === 'anvil');
  button(anvil(), HERO_ASPECTS.anvil[2].name).click();
  button(anvil(), 'Pick Anvil').click();
  assert.deepEqual(cb.onSelectHero.calls.at(-1), [0, 'anvil', 2], 'the third Aspect is passed through');

  ui.update({ mutators: { teams: 2 }, taken: { 6: true } });
  assert.equal(byClass(ui.root, 'seatRow').length, 2);
  const seats = byClass(ui.root, 'seat');
  assert.equal(seats[6].disabled, true, 'a seat another player holds');
  seats[7].click();
  assert.deepEqual(cb.onSelectSeat.calls.at(-1), [7]);
  assert.equal(ui.slot, 7);
  ui.update({ mutators: { teams: 1 } });
  assert.equal(byClass(ui.root, 'seatRow').length, 1, 'a Citadel seats Team Amber only');
  assert.equal(ui.slot, 0, 'moved to an open Amber seat');
  const plainUi = hud.createRosterUI({});
  assert.equal(byClass(plainUi.root, 'placeholder').length, 11, 'a letter stands in without art');
});

test('roster: Play takes an open seat on the team with the fewest players, as the chosen hero', () => {
  const all = Array(15).fill(true), none = Array(15).fill(false), at = (...on) => none.map((_, i) => on.includes(i));
  const free = (players) => players.map((p) => !p);
  assert.equal(hud.bestSeat(all, none, 7), 7, 'an empty match: the chosen seat');
  assert.equal(hud.bestSeat(free(at(0, 6)), at(0, 6), 2), 12, 'Jade has nobody yet');
  assert.equal(hud.bestSeat(free(at(0, 5, 10)), at(0, 5, 10), 5), 6, 'all equal: the own team, and its first open seat');
  assert.equal(hud.bestSeat(at(1, 3), at(0, 2, 4), 9), 1, 'a Citadel: only Amber is open');
  assert.equal(hud.bestSeat(none, all, 0), -1, 'a full match');

  const cb = { onPlay: spy() }, ui = hud.createRosterUI({ callbacks: cb });
  assert.equal(byClass(ui.root, 'play').length, 0, 'no button without a seat to take');
  ui.update({ heroChoices: { 0: { kind: 'cinder', aspect: 1 } }, play: 12 });
  const [play, low, ...more] = byClass(ui.root, 'play');
  assert.ok(low.classList.contains('low') && !more.length, 'on the chosen card only: at its head, and at its foot for a short window');
  assert.match(play.textContent, /^Play.*Team Jade$/);
  play.click();
  assert.deepEqual(cb.onPlay.calls, [[12, 'cinder', 1]]);
  ui.update({ play: -1, note: 'Not in this match' });
  assert.equal(byClass(ui.root, 'play').length, 0);
  assert.match(ui.root.textContent, /Not in this match/, 'a hero the running match does not have is not promised');
});

test('blueprints: preview, transform, save, rename, delete, export and import', async () => {
  const cb = { onRotate: spy(), onMirror: spy(), onStamp: spy(), onExport: spy(), onImport: spy(), onCapture: spy() };
  const store = createBlueprintStore(memoryStorage());
  const ui = hud.createBlueprintUI({ store, callbacks: cb });
  assert.equal(byClass(ui.root, 'bpCard').length, STARTER_BLUEPRINTS.length);
  assert.equal(button(ui.root, 'Stamp').disabled, true, 'nothing picked yet');
  button(ui.root, 'Turret Corner').click();
  assert.equal(ui.draft.id, 'turret_corner');
  let cells = byClass(ui.root, 'bpCell');
  assert.equal(cells.length, 9);
  assert.equal(byClass(ui.root, 'bpCell-wall').length, 5);
  assert.equal(byClass(ui.root, 'bpCell-turret')[0].textContent, 'T');
  assert.equal(byClass(ui.root, 'bpAnchor').length, 1);
  assert.equal(byClass(ui.root, 'bpGrid')[0].style['--bp-cols'], '3');
  assert.equal(button(ui.root, 'Delete').disabled, true, 'a starter cannot be deleted');

  const firstRow = () => byClass(ui.root, 'bpGrid')[0].children.slice(0, 3).map((c) => c.className.match(/bpCell-(\w+)/)[1]);
  assert.deepEqual(firstRow(), ['wall', 'wall', 'wall']);
  button(ui.root, 'Mirror ↕').click();
  assert.deepEqual(cb.onMirror.calls[0][1], 'y');
  assert.deepEqual(firstRow(), ['wall', 'empty', 'empty']);
  button(ui.root, 'Rotate 90°').click();
  assert.equal(cb.onRotate.calls.length, 1);
  assert.match(byClass(ui.root, 'bpTitle')[0].textContent, /changed/);
  button(ui.root, 'Stamp').click();
  assert.equal(cb.onStamp.calls[0][0], ui.draft);

  button(ui.root, 'Save copy').click();
  const saved = store.list().filter((b) => !b.builtIn);
  assert.equal(saved.length, 1);
  assert.equal(ui.draft.id, saved[0].id);
  assert.equal(byClass(ui.root, 'bpCard').length, STARTER_BLUEPRINTS.length + 1);
  assert.equal(button(ui.root, 'Save').disabled, true, 'nothing new to save');

  byClass(ui.root, 'bpRename')[0].value = 'My Corner';
  button(ui.root, 'Rename').click();
  assert.equal(store.get(saved[0].id).name, 'My Corner');

  await button(ui.root, 'Export JSON').dispatch('click');
  await tick();
  const json = byClass(ui.root, 'bpExport')[0].value;
  assert.equal(validateBlueprint(json).name, 'My Corner');
  assert.equal(JSON.parse(json).builtIn, false);
  assert.equal(cb.onExport.calls[0][1], json);

  button(ui.root, 'Delete').click();
  assert.equal(button(ui.root, 'Confirm delete').disabled, false);
  assert.equal(store.list().length, STARTER_BLUEPRINTS.length + 1, 'the first press only asks');
  button(ui.root, 'Confirm delete').click();
  assert.equal(store.list().length, STARTER_BLUEPRINTS.length);
  assert.equal(ui.draft, null);

  const importBox = byClass(ui.root, 'bpImport')[0];
  importBox.value = '{"items":[{"dx":0,"dy":0,"type":"laser"}]}';
  button(ui.root, 'Import').click();
  assert.ok(byClass(ui.root, 'status')[0].classList.contains('bad'));
  importBox.value = json;
  button(ui.root, 'Import').click();
  assert.equal(cb.onImport.calls.length, 1);
  assert.equal(ui.draft.name, 'My Corner');
  assert.equal(importBox.value, '');

  const capturing = hud.createBlueprintUI({ store, callbacks: { onCapture: (name) => ({ name, items: [{ dx: 0, dy: 0, type: 'frost' }] }) } });
  byClass(capturing.root, 'bpCaptureName')[0].value = 'Pylon';
  button(capturing.root, 'Capture near me').click();
  assert.equal(capturing.draft.name, 'Pylon');
  assert.equal(byClass(capturing.root, 'bpCell-frost').length, 1);
  ui.select('turret_corner');
  ui.update({ live: false });
  const needs = [button(ui.root, 'Stamp'), button(ui.root, 'Capture near me')];
  assert.deepEqual(needs.map((b) => b.disabled), [true, true], 'nowhere to stamp or capture before a match');
  assert.match(ui.root.textContent, /take a seat first/);
  ui.update({ live: true });
  assert.deepEqual(needs.map((b) => b.disabled), [false, false]);
  const empty = hud.createBlueprintUI({ callbacks: { onCapture: () => ({ items: [] }) } });
  button(empty.root, 'Capture near me').click();
  assert.ok(byClass(empty.root, 'status')[0].classList.contains('bad'));
  assert.equal(byClass(empty.root, 'bpCard').length, STARTER_BLUEPRINTS.length, 'starters without a store');
  assert.equal(button(empty.root, 'Save').disabled, true);

  ui.update({ heroKind: 'cog' });
  button(ui.root, 'Citadel Box').click();
  assert.match(byClass(byClass(ui.root, 'bpDetail')[0], 'bpMeta')[0].textContent, /base\)/, 'Cog sees the discounted price beside the base one');
});

test('kill feed: six entries at most, classed by kind, and still when unchanged', () => {
  const ui = hud.createKillFeedUI({});
  const items = Array.from({ length: 8 }, (_, i) => ({ id: i + 1, kind: hud.KILL_FEED_KINDS[i], text: `event ${i}`, ttl: 5, team: i % 3 }));
  ui.update(items);
  const rows = byTag(ui.root, 'li');
  assert.equal(rows.length, 6);
  assert.ok(rows[0].classList.contains('kf-kill'));
  assert.ok(rows[1].classList.contains('kf-pvp'));
  assert.equal(rows[0].style['--team'], TEAMS[0].color);
  const before = mutations;
  ui.update(items.map((i) => ({ ...i })));
  assert.equal(mutations, before, 'no DOM writes for the same entries');
  ui.update(items.map((i, n) => (n === 0 ? { ...i, ttl: 0.5 } : i)));
  assert.ok(rows[0].classList.contains('kf-fading'));
  assert.equal(byTag(ui.root, 'li')[0], rows[0], 'the same node is kept');
  ui.update([{ id: 99, kind: 'boss', text: 'Colossus approaching', ttl: 7 }, ...items]);
  assert.equal(byTag(ui.root, 'li')[1], rows[0], 'existing entries are reused as new ones arrive');
  ui.update([{ kind: 'mystery' }]);
  assert.equal(byTag(ui.root, 'li').length, 0);
});

test('spectator strip: hidden until our hero is out, then a line for each team', () => {
  const cb = { onPrev: spy(), onNext: spy(), onFreeCam: spy(), onExit: spy() };
  const ui = hud.createSpectatorUI({ callbacks: cb });
  const s = createGame(3);
  ui.update(s, { slot: 0 });
  assert.equal(ui.root.hidden, true);
  s.heroes[0].out = true;
  s.teams[2].goldrush = 10;
  ui.update(s, { slot: 0, watch: 102 });
  assert.equal(ui.root.hidden, false);
  assert.equal(byClass(ui.root, 'specTarget')[0].textContent, 'Jade Ember');
  const teams = byClass(ui.root, 'specTeam');
  assert.equal(teams.length, 3);
  assert.equal(teams[0].style['--team'], TEAMS[0].color);
  assert.equal(byClass(teams[0], 'specEmber')[0].textContent, 'Ember 100%');
  assert.equal(byClass(teams[0], 'specHeroes')[0].textContent, '4/5 up');
  assert.equal(byClass(teams[2], 'buff')[0].textContent, 'Goldrush');
  assert.equal(byClass(teams[1], 'fill')[0].style.width, '100%');
  const before = mutations;
  ui.update(s, { slot: 0, watch: 102 });
  assert.equal(mutations, before, 'no DOM writes for the same snapshot');
  s.teams[1].ember.hp = 0;
  s.teams[1].alive = false;
  ui.update(s, { slot: 0, watch: -1 });
  assert.ok(teams[1].classList.contains('out'));
  assert.equal(byClass(teams[1], 'specEmber')[0].textContent, 'Ember lost');
  assert.equal(byClass(ui.root, 'specTarget')[0].textContent, 'Free camera');
  for (const [label, fn] of [['Prev', 'onPrev'], ['Next', 'onNext'], ['Free Cam', 'onFreeCam'], ['Exit', 'onExit']]) {
    button(ui.root, label).click();
    assert.equal(cb[fn].calls.length, 1, label);
  }
  ui.update(createGame(1), { spectator: true });
  assert.equal(ui.root.hidden, false, 'spectator mode shows it without a seat');
});

const REPORT = {
  authoritative: false, nightsHeld: 4, totalTeamDmg: 20000, totalMyDmg: 5000, totalScrapEarned: 300, myPeakDps: 88,
  teamBreakdown: { gun: 300, ability: 100, relic: 50, struct: 50, mitigated: 0, heal: 0 }, teamDeaths: 1,
  deaths: [{ x: 100, y: 200, ally: true }, { x: 900, y: 900, ally: false }, { x: 950, y: 920, ally: false }],
  csv: 'wave,teamDmg\n1,100',
};

test('post-match: tabs, source bars, heatmap filters and exports', async () => {
  const painted = [];
  const factory = (canvas) => ({ heatmap: (deaths, w, h) => painted.push({ n: deaths.length, w, h, canvas }) });
  const cb = { onExportReplay: spy(), onWatchReplay: spy(), onCopyCsv: spy(), onCopySummary: spy(), onTab: spy() };
  const ui = hud.createPostMatchUI({ art: factory, callbacks: cb });
  assert.deepEqual(byClass(ui.root, 'tab').map((t) => t.textContent), ['Overview', 'Heatmap', 'Export']);
  assert.equal(ui.tab, 'overview');
  ui.update(REPORT, { team: 1, hero: 'forge', won: false });
  const rows = byClass(ui.root, 'srcRow');
  assert.equal(rows.length, 6);
  assert.equal(byClass(rows[0], 'fill')[0].style.width, '100%');
  assert.equal(byClass(rows[1], 'srcValue')[0].textContent, '100 · 20%');
  assert.equal(byClass(ui.root, 'badge')[0].textContent, 'Estimated from snapshots');
  assert.equal(byTag(ui.root, 'dd')[0].textContent, '4');

  button(ui.root, 'Heatmap').click();
  assert.equal(ui.tab, 'heatmap');
  assert.deepEqual(cb.onTab.calls.at(-1), ['heatmap']);
  assert.equal(byClass(ui.root, 'pane-heatmap')[0].hidden, false);
  assert.equal(byClass(ui.root, 'pane-overview')[0].hidden, true);
  assert.equal(painted.at(-1).n, 3);
  assert.equal(painted.at(-1).canvas, ui.canvas, 'the painter is made for the panel\'s own canvas');
  assert.equal(painted.at(-1).w, ui.canvas.width);
  button(ui.root, 'Allies').click();
  assert.equal(painted.at(-1).n, 2, 'rival falls only');
  assert.equal(button(ui.root, 'Allies').getAttribute('aria-pressed'), 'false');
  assert.equal(byClass(ui.root, 'heatNote')[0].textContent, '1 ally fall · 2 rival falls');

  button(ui.root, 'Export').click();
  button(ui.root, 'Export Replay (.ehrep)').click();
  assert.equal(cb.onExportReplay.calls.length, 1);
  button(ui.root, 'Leave and watch the replay').click();
  assert.equal(cb.onWatchReplay.calls.length, 1);
  button(ui.root, 'Copy CSV report').click();
  await tick();
  assert.deepEqual(cb.onCopyCsv.calls[0], [REPORT.csv]);
  button(ui.root, 'Copy Share Summary').click();
  await tick();
  assert.match(cb.onCopySummary.calls[0][0], /^Emberhold · Team Azure · Forge · Held 4 nights · Defeat/);
  assert.equal(byClass(ui.root, 'shareSummary')[0].textContent, cb.onCopySummary.calls[0][0]);

  ui.update(null);
  assert.equal(button(ui.root, 'Copy CSV report').disabled, true);
  const bare = hud.createPostMatchUI({});
  bare.selectTab('heatmap');
  bare.update(REPORT);
  assert.equal(bare.canvas.hidden, true, 'no art, no map');
  assert.match(byClass(bare.root, 'heatNote')[0].textContent, /art/);
  const withArtObject = hud.createPostMatchUI({ art: { heatmap: (d) => painted.push({ n: d.length }) } });
  withArtObject.update(REPORT);
  assert.equal(painted.at(-1).n, 3);
});

test('post-match: the insights, the trend chart and a blueprint card\'s thumbnail use the game\'s own analytics and art', () => {
  const g = createGame(7);
  g.t = 600;
  Object.assign(g.heroes[0].stats, { dmg: 9000, kills: 40, pvp: 3 });
  const report = { ...REPORT, waves: [{ wave: 1, scrapEarned: 120, teamDmg: 4000, emberHpPct: 1, duration: 60 }, { wave: 2, scrapEarned: 80, teamDmg: 6000, emberHpPct: 0.6, duration: 60, boss: 'colossus' }] };
  const insights = buildMatchInsights(g, report, 0);
  const view = hud.formatMatchInsights(insights, 0);
  assert.match(view.grade, /^[SABC]$/);
  assert.ok(view.awards.some((a) => a.mine), 'this player\'s awards are marked');
  assert.ok(view.awards.find((a) => a.name === 'Siegebreaker').text.startsWith(`${TEAMS[0].name} ${HEROES.anvil.name} · 3 rival takedowns`));
  assert.ok(hud.formatMatchInsights({ awards: [{ kind: 'anvil', team: 0, label: 'x', who: 'Annika' }] }).awards[0].text.endsWith(`${HEROES.anvil.name} (Annika) · x`), 'a player\'s award has their name');
  assert.equal(hud.formatMatchInsights(null), null);
  for (const [score, text] of [[1, '1 point · Kills 2'], [2, '2 points · Kills 2']]) assert.equal(hud.formatMatchInsights({ playerGrade: { grade: 'C', score, roleMetric: { label: 'Kills', value: 2 } } }).gradeNote, text);
  assert.deepEqual(hud.formatMatchInsights({ awards: [{ kind: 'constructor', team: 9 }], lines: [5, 'ok'] }), { grade: '', gradeNote: '', awards: [{ name: '', text: 'Team Hero · ', mine: false }], lines: ['ok'] });

  const charts = [];
  const ui = hud.createPostMatchUI({ art: (canvas) => ({ heatmap: () => {}, analyticsChart: (waves, w, h) => charts.push({ n: waves.length, w, h, canvas }) }) });
  const trend = byClass(ui.root, 'trend')[0];
  assert.equal(byClass(ui.root, 'insights')[0].hidden, true, 'nothing to say before a match ends');
  assert.equal(trend.parent.hidden, true);
  ui.update(report, { team: 0, slot: 0, hero: 'anvil', won: true, insights });
  assert.equal(byClass(ui.root, 'insights')[0].hidden, false);
  assert.equal(byClass(ui.root, 'grade')[0].textContent, view.grade);
  assert.equal(byClass(ui.root, 'award').length, insights.awards.length);
  assert.ok(byClass(ui.root, 'mine').length >= 1);
  assert.deepEqual(byClass(ui.root, 'insight').map((p) => p.textContent), insights.lines);
  assert.deepEqual(charts.at(-1), { n: 2, w: trend.width, h: trend.height, canvas: trend });
  ui.update(REPORT, {});
  assert.equal(trend.parent.hidden, true, 'no waves, no chart');
  assert.equal(byClass(ui.root, 'insights')[0].hidden, true);

  const thumbs = [];
  const bp = hud.createBlueprintUI({ art: (canvas) => ({ blueprintPreview: (b, w, h, team) => thumbs.push({ id: b.id, w, h, team, canvas }) }) });
  assert.equal(thumbs.length, STARTER_BLUEPRINTS.length);
  assert.deepEqual(byClass(bp.root, 'bpThumb').map((c) => c.width), thumbs.map(() => 48));
  assert.equal(thumbs[0].team, 0);
  assert.equal(byClass(hud.createBlueprintUI({}).root, 'bpThumb').length, 0, 'no art, no thumbnails');
});

test('timeline: milestones in words, by night or day and the match clock', () => {
  assert.deepEqual(hud.formatMilestones([
    { kind: 'duo', id: 'stormfire', t: 102.6, wave: 3, day: false }, { kind: 'relic', id: 'pierce', t: 61, wave: 1, day: true },
    { kind: 'empowered', id: 'pierce', t: 3700, wave: 40, day: false }, { kind: 'trio', id: 'pyre', t: 0, wave: 0, day: true },
    { kind: 'tier', id: 2, t: 9, wave: 0, day: true }, { kind: 'down', id: null, t: 9, wave: 1, day: false },
  ]).map((m) => m.text), [
    'Night 3, 1:42: Duo, Stormfire', 'Day 2, 1:01: Relic, Pierce', 'Night 40, 1:01:40: Relic empowered, Pierce',
    'Day 1, 0:00: Trio, Pyre Resonance', 'Day 1, 0:09: First Tier 2 structure', 'Night 1, 0:09: Down',
  ]);
  assert.deepEqual(hud.formatMilestones(undefined), []);
});

test('timeline: marks stand in their wave by time, stay inside the chart and never touch, at any width', () => {
  const waveMarkers = [{ wave: 0, t: 0 }, { wave: 1, t: 40 }, { wave: 2, t: 140 }], at = (...ts) => ({ waveMarkers, seenTo: 200, milestones: ts.map((t) => ({ t })) });
  assert.deepEqual(hud.layoutMilestones(at(20, 40, 90, 170), 288).marks.map((m) => m.x), [50, 97, 144, 238], 'slots are of one width, whatever a wave lasted');
  assert.deepEqual(hud.layoutMilestones(at(0, 200), 288).marks.map((m) => m.x), [8, 280], 'the ends are not cut');
  assert.deepEqual(hud.layoutMilestones(at(50, 50, 50, 120), 288).marks.map((m) => m.lane), [0, 1, 2, 0], 'one moment, one lane each');
  const busy = { ...at(), waveMarkers: Array.from({ length: 60 }, (_, i) => ({ wave: i, t: i * 90 })), seenTo: 5400, milestones: Array.from({ length: 60 }, (_, i) => ({ t: (i * i * 1.5) % 5400 })).sort((a, b) => a.t - b.t) };
  for (const width of [200, 288, 576]) {
    const { marks, nights, lanes } = hud.layoutMilestones(busy, width);
    for (const [i, a] of marks.entries()) {
      assert.ok(a.x >= 8 && a.x <= width - 8 && a.lane < lanes);
      for (const b of marks.slice(i + 1)) assert.ok(a.lane !== b.lane || Math.abs(a.x - b.x) >= 16, `two marks touch at ${width}px`);
    }
    for (let i = 1; i < nights.length; i++) assert.ok(nights[i].x - nights[i - 1].x >= 32 - 1e-9, 'the night numbers do not run together');
  }
  assert.deepEqual(hud.layoutMilestones(at(), 288).nights.map((n) => n.text), ['D1', 'N1', 'N2']);
  assert.deepEqual(hud.layoutMilestones(null), { marks: [], nights: [], lanes: 0 });
  const stage = { waveMarkers: [{ wave: 3, t: 0 }, { wave: 4, t: 60 }], seenTo: 90, opensByDay: true, nightsBefore: 3 };
  assert.deepEqual(hud.layoutMilestones(stage).nights.map((n) => n.text), ['D1', 'N1'], "an Expedition's second stage counts its own");
  assert.equal(hud.formatMilestones([{ kind: 'down', id: null, t: 5, wave: 3, day: true }], 3)[0].text, 'Day 1, 0:05: Down');
  assert.deepEqual(hud.layoutMilestones({ ...stage, nightsBefore: 0 }).nights.map((n) => n.text), ['D4', 'N4'], 'a mission that opens on Day 4');
  assert.equal(hud.layoutMilestones({ waveMarkers: [{ wave: 3, t: 50 }], seenTo: 90, milestones: [{ t: 20 }] }).marks[0], null, 'from before the chart begins');
});

test('timeline: every mark on the chart is a line of the list too, and a match without any shows neither', () => {
  const picture = new FakeNode('canvas'), ui = hud.createTimelineUI({ art: () => ({ analyticsChart: () => {} }), badge: (m) => (m.kind === 'relic' ? new FakeNode('canvas') : null) });
  assert.equal(ui.root.hidden, true);
  const waves = [{ wave: 0 }, { wave: 1 }], waveMarkers = [{ wave: 0, t: 0 }, { wave: 1, t: 40 }];
  const milestones = [{ kind: 'relic', id: 'pierce', t: 50, wave: 1 }, { kind: 'duo', id: 'gatling', t: 50, wave: 1 }, { kind: 'down', id: null, t: 60, wave: 1 }];
  ui.update({ waves, waveMarkers, seenTo: 80, milestones, earlierDowns: 3 });
  assert.equal(byClass(ui.root, 'timelineMarks')[0].children.length, 3);
  assert.equal(byClass(ui.root, 'timelineMarks')[0].getAttribute('aria-hidden'), 'true', 'the list is what is read out');
  assert.deepEqual(byTag(ui.root, 'li').map((li) => li.children.at(-1).textContent), ['Night 1, 0:50: Relic, Pierce', 'Night 1, 0:50: Duo, Gatling', 'Night 1, 1:00: Down']);
  assert.deepEqual(byClass(ui.root, 'mark').slice(0, 3).map((m) => m.children[0].tagName ?? m.textContent), [picture.tagName, 'G', 'X']);
  assert.match(byClass(ui.root, 'milestoneBox')[0].textContent, /3 earlier downs not shown/);
  ui.update({ waves: waves.slice(0, 1), waveMarkers, seenTo: 80, milestones });
  assert.equal(byClass(ui.root, 'timelineChart')[0].hidden, true, 'one wave is no trend');
  assert.equal(ui.root.hidden, false, 'but the list still says what happened');
});

test('timeline: a new width moves the marks a frame later, and never the height of what is watched', (t) => {
  const was = [globalThis.ResizeObserver, globalThis.requestAnimationFrame], frames = [];
  t.after(() => { [globalThis.ResizeObserver, globalThis.requestAnimationFrame] = was; });
  let watched, resized;
  globalThis.ResizeObserver = class { constructor(fn) { resized = fn; } observe(node) { watched = node; } };
  globalThis.requestAnimationFrame = (fn) => frames.push(fn);
  const ui = hud.createTimelineUI({ art: () => ({ analyticsChart: () => {} }) });
  ui.update({ waves: [{ wave: 0 }, { wave: 1 }], waveMarkers: [{ wave: 0, t: 0 }, { wave: 1, t: 40 }], seenTo: 80, milestones: [50, 51, 52].map((at) => ({ kind: 'down', id: null, t: at, wave: 1 })) });
  const marks = byClass(ui.root, 'timelineMarks')[0], before = marks.style.height;
  assert.match(byClass(ui.root, 'timelineChart')[0].textContent, /Bars: Scrap\. Line: Ember health\./, 'the chart says what it draws');
  byClass(ui.root, 'timelineChart')[0].clientWidth = 2000;
  assert.equal(byClass(watched, 'timelineMarks').length, 0, 'the lanes are no part of it');
  resized();
  assert.equal(marks.style.height, before, 'not inside the observer');
  frames.forEach((fn) => fn());
  assert.notEqual(marks.style.height, before);
});

test('profile transfer: export, a checked paste, and an import that asks once', () => {
  const storage = memoryStorage();
  const store = createAchievementStore(storage);
  const imported = spy();
  const ui = hud.createPostMatchUI({ profileStore: store, callbacks: { onProfileImported: imported } });
  assert.deepEqual(byClass(ui.root, 'tab').map((t) => t.textContent), ['Overview', 'Heatmap', 'Export', 'Profile']);
  button(ui.root, 'Profile').click();
  const pane = byClass(ui.root, 'profileTransfer')[0];
  button(pane, 'Export profile').click();
  assert.match(byClass(pane, 'profileOut')[0].value, /^EHP2\./);

  const inBox = byClass(pane, 'profileIn')[0];
  const importBtn = byClass(pane, 'primary')[0];
  const check = byClass(pane, 'profileCheck')[0];
  assert.equal(importBtn.disabled, true);
  inBox.value = 'garbage';
  inBox.dispatch('input');
  assert.equal(importBtn.disabled, true);
  assert.ok(check.classList.contains('bad'));
  inBox.value = encodeProfile({ achievements: { unlocked: { first_blood: 1 } } });
  inBox.dispatch('input');
  assert.equal(importBtn.disabled, false);
  assert.ok(check.classList.contains('good'));
  importBtn.click();
  assert.equal(importBtn.textContent, 'Confirm import');
  assert.equal(imported.calls.length, 0, 'the first press only asks');
  importBtn.click();
  assert.equal(imported.calls.length, 1);
  assert.deepEqual(imported.calls[0][0].unlocked, ['first_blood']);
  assert.equal(check.textContent, 'Imported: 1 new trophy.');
  assert.equal(inBox.value, '');
  assert.match(byClass(pane, 'note')[0].textContent, /cannot be undone/);

  const failing = hud.createProfileTransferUI({ store: { exportProfile: () => { throw new RangeError('big'); }, importProfile: () => ({ ok: false, error: 'empty', unlocked: [] }) } });
  button(failing.root, 'Export profile').click();
  assert.match(byClass(failing.root, 'status')[0].textContent, /too large/);
  const box = byClass(failing.root, 'profileIn')[0];
  box.value = encodeProfile({ achievements: { unlocked: { first_blood: 1 } } });
  box.dispatch('input');
  const confirm = byClass(failing.root, 'primary')[0];
  confirm.click();
  confirm.click();
  assert.equal(byClass(failing.root, 'profileCheck')[0].textContent, hud.profileErrorMessage('nothing'));
});

test('room lobby: a room whose rules are set for it says so, and offers no settings', () => {
  const ui = hud.createRoomLobbyUI({});
  const panel = byClass(ui.root, 'currentRoom')[0], bar = byClass(panel, 'mutatorBar')[0], note = panel.children[panel.children.indexOf(bar) - 1];
  for (const [info, says] of [[{ campaign: { missionId: 'landfall' } }, /mission sets the rules/], [{ expedition: true }, /Expedition sets/], [{ scenario: 'tutorial' }, /scenario sets/]]) {
    ui.update({ code: 'ABCD', ...info }, true);
    assert.equal(bar.hidden, true);
    assert.equal(note.hidden, false);
    assert.match(note.textContent, says);
  }
  ui.update({ code: 'ABCD', scenario: null, expedition: false }, true);
  assert.equal(bar.hidden, false);
  assert.equal(note.hidden, true);
});

test('room lobby: every member is listed, seated or not, and a host kicks by slot or by id', () => {
  const members = [
    { id: 1, playerName: 'Hostess', host: true, slot: 0 },
    { id: 2, playerName: 'Seated', host: false, slot: 7 },
    { id: 3, playerName: 'Browsing', host: false, slot: null },
  ];
  assert.deepEqual(hud.roomMembers({ members }).map((m) => [m.name, m.where, m.target]),
    [['Hostess', `Team ${TEAMS[0].name}`, 0], ['Seated', `Team ${TEAMS[1].name}`, 7], ['Browsing', 'Choosing a hero', { targetId: 3 }]]);
  assert.deepEqual(hud.roomMembers({ seats: [{ slot: 4, playerName: 'Old', host: false }] }).map((m) => m.target), [4], 'an older server\'s seats still kick by slot');
  assert.deepEqual(hud.roomMembers(null), []);

  const cb = { onKick: spy() };
  const ui = hud.createRoomLobbyUI({ callbacks: cb, baseUrl: 'http://localhost:3000/' });
  const room = { code: 'abcd', name: 'Ours', players: 3, maxPlayers: 10, mutators: {}, members };
  ui.update(room, false);
  assert.equal(byClass(ui.root, 'roomMember').length, 3, 'the unseated member is listed too');
  assert.equal(byClass(ui.root, 'kick').length, 0, 'a guest kicks nobody');
  ui.update(room, true);
  const rows = byClass(ui.root, 'roomMember');
  assert.equal(button(rows[0], 'Kick'), undefined, 'not the host');
  button(rows[1], 'Kick').click();
  button(rows[2], 'Kick').click();
  assert.deepEqual(cb.onKick.calls, [[7], [{ targetId: 3 }]]);
  const quiet = mutations;
  ui.update(room, true);
  assert.equal(mutations, quiet, 'an unchanged member list leaves the page alone');
});
