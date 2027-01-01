import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  MARKER_TYPES, markerLabel, markerPositions, buildSparklinePath, replayCardInfo, replayErrorText,
  replayDownload, replayOverview, replayStatRows, tutorialViewModel, scenarioCardList, medalTally,
  SANDBOX_GROUPS, groupSandboxCommands, validateSandboxArgs, sandboxResultText, REGULAR_ENEMY_IDS,
  drawSparkline, createReplayTheaterUI, createTutorialUI, createScenariosUI, createSandboxUI,
} from '../public/theater.js';
import { createForgeUI } from '../public/forge-ui.js';
import { encodeForge, sanitizeForge } from '../public/challenge-forge.js';
import { createReplayRecorder, parseReplay, REPLAY_SPEEDS, CAMERA_MODES } from '../public/replay.js';
import {
  TUTORIAL_STEPS, SCENARIO_IDS, SANDBOX_COMMANDS, evaluateTutorial, createScenarioStore, applySandboxCommand,
} from '../public/scenarios.js';
import {
  createGame, addStruct, BOSS_IDS, ECLIPSE_IDS, RELIC_IDS, ALL_HERO_IDS, MAP_IDS, ENEMIES, RULES_VERSION,
} from '../public/sim.js';

// ---- A minimal DOM: just what theater.js touches ----------------------------

class FakeNode {
  constructor(tag, doc) {
    this.tagName = tag.toUpperCase();
    this.ownerDocument = doc;
    this.children = [];
    this.attributes = {};
    this.listeners = {};
    this.style = {};
    this.hidden = false;
    this.parentNode = null;
    this.ctx = null;
    this._text = '';
    const set = this.classes = new Set();
    this.classList = {
      add: (...names) => names.forEach(n => set.add(n)),
      remove: (...names) => names.forEach(n => set.delete(n)),
      toggle: (n, force) => {
        const on = force === undefined ? !set.has(n) : !!force;
        if (on) set.add(n);
        else set.delete(n);
        return on;
      },
      contains: n => set.has(n),
    };
  }
  appendChild(node) {
    node.parentNode = this;
    this.children.push(node);
    return node;
  }
  replaceChildren(...nodes) {
    this.children = [];
    this._text = '';
    nodes.forEach(n => this.appendChild(n));
  }
  remove() {
    if (this.parentNode) this.parentNode.children = this.parentNode.children.filter(n => n !== this);
    this.parentNode = null;
  }
  set textContent(v) {
    this.children = [];
    this._text = String(v);
  }
  get textContent() {
    return this._text + this.children.map(c => c.textContent).join('');
  }
  setAttribute(k, v) { this.attributes[k] = String(v); }
  getAttribute(k) { return Object.hasOwn(this.attributes, k) ? this.attributes[k] : null; }
  addEventListener(type, fn) { (this.listeners[type] ??= []).push(fn); }
  dispatch(type, extra = {}) { return (this.listeners[type] ?? []).map(fn => fn({ type, target: this, ...extra })); }
  click() { return this.dispatch('click'); }
  getContext() { return this.ctx; }
}

function fakeDom() {
  const doc = { createElement: tag => new FakeNode(tag, doc) };
  return new FakeNode('div', doc);
}
function all(root, pred, out = []) {
  if (pred(root)) out.push(root);
  for (const kid of root.children) all(kid, pred, out);
  return out;
}
const acts = (root, act) => all(root, n => n.getAttribute('data-act') === act);
const act = (root, act) => {
  const found = acts(root, act);
  assert.ok(found.length, `no element with data-act=${act}`);
  return found[0];
};
const visible = node => {
  for (let n = node; n; n = n.parentNode) if (n.hidden) return false;
  return true;
};
function spy() {
  const calls = {};
  const callbacks = new Proxy({}, {
    get: (_, name) => (...args) => { (calls[name] ??= []).push(args); },
    has: () => true,
  });
  return { calls, callbacks };
}

function recorded() {
  const rec = createReplayRecorder({ seed: 5, header: { name: 'Night run', map: 'caldera' }, tickRate: 10 });
  for (let i = 0; i < 120; i++) {
    rec.recordTick(i, [{ mx: i < 60 ? 1 : 0, fire: i % 2 === 0, q: i === 10, sprint: i === 20 }]);
  }
  rec.recordEvent(0, 'wave', { wave: 1 });
  rec.recordEvent(40, 'boss', { type: 'colossus' });
  rec.recordEvent(70, 'eclipse', { kind: 'blood_moon' });
  rec.recordEvent(90, 'capture', { team: 1 });
  rec.recordEvent(110, 'ember', { team: 2 });
  return rec.finalize({ winner: 0, wave: 3 });
}

// ---- Static checks -------------------------------------------------------------

test('theater.js builds no HTML from strings, runs no code from strings and colours nothing inline', () => {
  const src = readFileSync(new URL('../public/theater.js', import.meta.url), 'utf8');
  for (const banned of [/innerHTML/, /outerHTML/, /insertAdjacentHTML/, /\beval\s*\(/, /new\s+Function/, /document\.write/]) {
    assert.doesNotMatch(src, banned);
  }
  assert.doesNotMatch(src, /#[0-9a-f]{3,8}\b/i, 'no hex colour literals');
  assert.doesNotMatch(src, /\b(rgba?|hsla?)\s*\(/i, 'no rgb()/hsl() colour literals');
  const styled = [...src.matchAll(/\.style\.([a-zA-Z]+)\s*=/g)].map(m => m[1]);
  assert.ok(styled.length > 0);
  assert.deepEqual([...new Set(styled)].sort(), ['left', 'width'], 'inline style only positions and sizes');
});

// ---- Pure helpers --------------------------------------------------------------

test('markerPositions sorts, clamps to 0..100, labels and survives an empty or hostile timeline', () => {
  const markers = [
    { tick: 75, type: 'capture', data: { team: 1 } },
    { tick: 0, type: 'wave', data: { wave: 1 } },
    { tick: 50, type: 'boss', data: { type: 'colossus' } },
    { tick: 150, type: 'ember', data: { team: 0 } },
    { tick: -8, type: 'eclipse', data: { kind: 'blood_moon' } },
    { tick: 100, type: 'end' },
    { tick: 20, type: 'bogus' },
    { tick: NaN, type: 'wave' },
    null,
  ];
  const out = markerPositions(markers, 100);
  assert.deepEqual(out.map(m => [m.tick, m.pct, m.type]), [
    [0, 0, 'wave'], [0, 0, 'eclipse'], [50, 50, 'boss'], [75, 75, 'capture'], [150, 100, 'ember'],
  ]);
  assert.deepEqual(out.map(m => m.label), ['Wave 1', 'Eclipse: Blood Moon', 'Boss: Colossus', 'Azure took the Core', 'Amber Ember fell']);
  assert.ok(out.every(m => m.cls === `th-marker-${m.type}`));
  assert.ok(markerPositions(markers, 0).every(m => m.pct === 0));
  assert.ok(markerPositions(markers, NaN).every(m => m.pct === 0));
  assert.deepEqual(markerPositions(null, 100), []);
  assert.equal(markerPositions([{ tick: 1, type: 'wave' }], 3)[0].pct, 33.33);
  assert.deepEqual(MARKER_TYPES, ['wave', 'boss', 'ember', 'capture', 'eclipse']);
  // Replay data is untrusted: Object's own members never become names.
  assert.equal(markerLabel('boss', { type: 'constructor' }), 'Boss');
  assert.equal(markerLabel('eclipse', '__proto__'), 'Eclipse');
  assert.equal(markerLabel('wave', 4), 'Wave 4');
  assert.equal(markerLabel('capture', { team: 7 }), 'Team 8 took the Core');
  assert.equal(markerLabel('end'), 'Match end');
});

test('buildSparklinePath maps values into the box, top for the highest, and handles edge cases', () => {
  const empty = buildSparklinePath([], 100, 20);
  assert.deepEqual(empty, { points: [], svg: '', min: 0, max: 0, last: null });
  const path = buildSparklinePath([0, 5, 10, NaN, 'x', 5], 100, 20, 2);
  assert.equal(path.points.length, 4);
  assert.deepEqual(path.points[0], { x: 2, y: 18 });
  assert.deepEqual(path.points[2], { x: 66, y: 2 });
  assert.deepEqual(path.points[3], { x: 98, y: 10 });
  assert.equal(path.min, 0);
  assert.equal(path.max, 10);
  assert.equal(path.last, 5);
  assert.equal(path.svg, '2,18 34,10 66,2 98,10');
  const flat = buildSparklinePath([7, 7, 7], 50, 10);
  assert.ok(flat.points.every(p => p.y === 5));
  const one = buildSparklinePath([3], 40, 10, 4);
  assert.deepEqual(one.points, [{ x: 4, y: 5 }, { x: 36, y: 5 }]);
  const tight = buildSparklinePath([1, 2], 4, 4, 50);
  assert.ok(tight.points.every(p => p.x >= 0 && p.x <= 4 && p.y >= 0 && p.y <= 4));
  assert.deepEqual(buildSparklinePath(null, 10, 10).points, []);
  assert.ok(buildSparklinePath([1, 2], -5, NaN).points.every(p => Number.isFinite(p.x) && Number.isFinite(p.y)));
});

test('replayCardInfo formats a library row and falls back for missing fields', () => {
  const info = replayCardInfo({
    id: 'abc', name: '  Big win  ', meta: { map: 'ruin', date: '2026-12-01T10:00:00Z' },
    header: { rules: RULES_VERSION }, tickRate: 60, totalTicks: 60 * 125, summary: { winner: 1, wave: 7 }, size: 2048,
  });
  assert.deepEqual(
    { ...info, subtitle: undefined },
    { id: 'abc', title: 'Big win', map: 'Sunken Ruin', duration: '02:05', winner: 'Azure won', wave: 'Wave 7',
      sizeKB: '2.0 KB', date: '2026-12-01', rules: '', subtitle: undefined },
  );
  assert.equal(info.subtitle, 'Sunken Ruin · 02:05 · Azure won · Wave 7 · 2.0 KB · 2026-12-01');
  const bare = replayCardInfo(null);
  assert.equal(bare.title, 'Replay');
  assert.equal(bare.winner, 'No result');
  assert.equal(bare.duration, '00:00');
  assert.equal(bare.map, '');
  assert.equal(replayCardInfo({ summary: { winner: -1, wave: 0 }, header: { name: 'Hdr', map: 'glacier' } }).winner, 'No winner');
  assert.equal(replayCardInfo({ header: { name: 'Hdr', map: 'toString' } }).map, '');
  assert.equal(replayCardInfo({ meta: { date: 'not a date' } }).date, '');
});

test('replayOverview and replayStatRows summarise a real recording', () => {
  const replay = recorded();
  const view = replayOverview(replay, { slot: 0 });
  assert.equal(view.totalTicks, 120);
  assert.equal(view.tickRate, 10);
  assert.equal(view.winner, 0);
  assert.equal(view.markers, replay.markers);
  const rows = Object.fromEntries(replayStatRows(view.stats, view.totalTicks, view.tickRate).map(r => [r.label, r.value]));
  assert.equal(rows.Hero, undefined);
  assert.equal(replayStatRows(replayOverview(replay, { slot: 0, hero: 'Amber Anvil' }).stats, 120, 10)[0].value, 'Amber Anvil');
  assert.equal(rows.Abilities, '1');
  assert.equal(rows.Sprints, '1');
  assert.equal(rows.Moving, '50%');
  assert.equal(rows.APM, String(Math.round(view.stats.actions / (12 / 60))));
  assert.deepEqual(replayStatRows(null, 10), []);
  assert.ok(replayStatRows({ movingTicks: 999 }, 0).every(r => r.value === '0' || r.value === '0%'));
});

test('a replay made with other rules says so, in its row and over the player', () => {
  const now = recorded(), row = (header) => replayCardInfo({ header }).subtitle;
  const made = (header) => replayOverview({ ...now, header }).rulesNote;
  assert.equal(now.header.rules, RULES_VERSION, 'the recorder stamps it');
  assert.equal(made(now.header), '');
  assert.match(made({}), /older rules.*may not match/, 'a file from before the number');
  assert.match(made({ rules: RULES_VERSION - 1 }), /older rules/);
  assert.match(made({ rules: RULES_VERSION + 1 }), /newer rules/, 'a page left open over an update');
  assert.ok(row({}).endsWith('Older rules') && !row(now.header).includes('rules'));
  const ui = createReplayTheaterUI({ container: fakeDom() }), note = act(ui.root, 'rules-note');
  assert.equal(note.hidden, true);
  ui.update(replayOverview({ ...now, header: {} }));
  assert.equal(note.hidden, false);
  assert.match(note.textContent, /older rules/);
  ui.clear();
  assert.equal(note.hidden, true);
});

test('replayDownload names a safe .ehrep that parses back, and errors read as words', () => {
  const replay = recorded();
  const file = replayDownload(replay, '../../etc/pass wd<script>');
  assert.match(file.filename, /^[\w.-]+\.ehrep$/);
  assert.ok(!file.filename.startsWith('.'));
  assert.equal(replayDownload(replay, '   ').filename, 'replay.ehrep');
  assert.equal(parseReplay(file.text).ok, true);
  assert.match(replayErrorText('checksum_mismatch'), /damaged/);
  assert.match(replayErrorText('invalid_marker_tick'), /invalid marker tick/);
  assert.match(replayErrorText(undefined), /unknown error/);
  assert.match(replayErrorText('constructor'), /constructor/);
});

test('tutorialViewModel follows evaluateTutorial step by step to the completion state', () => {
  const blank = tutorialViewModel(null);
  assert.equal(blank.total, 5);
  assert.equal(blank.pct, 0);
  assert.deepEqual(blank.items.map(i => i.status), ['active', 'pending', 'pending', 'pending', 'pending']);
  assert.deepEqual(blank.items.map(i => i.id), TUTORIAL_STEPS.map(s => s.id));
  assert.equal(blank.title, TUTORIAL_STEPS[0].title);

  const s = createGame(2);
  const h = s.heroes[0];
  let progress = {};
  const next = (orders) => {
    const result = evaluateTutorial(s, 0, progress, orders);
    progress = result.nextProgress;
    return tutorialViewModel(result);
  };
  next(); // the first look records where the hero started
  h.x += 60;
  h.sprintCd = 5;
  let vm = next();
  assert.deepEqual(vm.items.map(i => i.badge), ['Done', 'Now', 'Next', 'Next', 'Next']);
  assert.equal(vm.pct, 20);
  assert.equal(vm.progressText, '1 / 5');
  assert.equal(vm.currentId, 'scavenge_build');
  assert.equal(vm.hint, TUTORIAL_STEPS[1].hint);
  h.stats.scrap = 20;
  assert.match(next().hint, /Still missing: a defense/);
  const wall = addStruct(s, 'wall', 0, Math.floor(h.x / 40), Math.floor(h.y / 40));
  wall.by = 0;
  vm = next([wall]);
  assert.equal(vm.currentId, 'relic_draft');
  assert.equal(vm.completed, 2);

  const finished = tutorialViewModel({ steps: TUTORIAL_STEPS.map(step => ({ ...step, completed: true })), guide: { progress: 0.5 } });
  assert.equal(finished.done, true);
  assert.equal(finished.pct, 100);
  assert.equal(finished.title, 'Tutorial complete');
  assert.equal(finished.stepPct, 0);
  // A later step done out of order stays done; the first open one is current.
  const mixed = tutorialViewModel({ steps: TUTORIAL_STEPS.map((step, i) => ({ ...step, completed: i === 3 })), guide: { progress: 2 } });
  assert.deepEqual(mixed.items.map(i => i.status), ['active', 'pending', 'pending', 'done', 'pending']);
  assert.equal(mixed.stepPct, 100);
});

test('scenarioCardList shows all fourteen challenges with medals, targets and a medal tally out of 42', () => {
  const none = scenarioCardList(null);
  assert.deepEqual(none.map(c => c.id), [...SCENARIO_IDS]);
  assert.ok(none.every(c => c.medal === 'none' && c.attempts === 0 && c.bestText === 'Not attempted'));
  assert.deepEqual(medalTally(none), { earned: 0, total: 42, text: '0 / 42', bronze: 0, silver: 0, gold: 0 });

  const store = createScenarioStore(null);
  store.record('boss_rush', { value: 5 });
  store.record('zero_turrets', { value: 4 });
  store.record('zero_turrets', { value: 1 });
  store.record('relic_rush', { value: 3 });
  store.record('core_blitz', { value: 0 });
  const cards = scenarioCardList(store);
  const by = Object.fromEntries(cards.map(c => [c.id, c]));
  assert.equal(by.boss_rush.medal, 'gold');
  assert.equal(by.zero_turrets.medal, 'silver');
  assert.equal(by.zero_turrets.attempts, 2);
  assert.equal(by.zero_turrets.attemptsText, '2 attempts');
  assert.equal(by.zero_turrets.bestText, 'Best: 4 nights');
  assert.equal(by.relic_rush.medal, 'bronze');
  assert.equal(by.core_blitz.medal, 'none');
  assert.equal(by.core_blitz.attemptsText, '1 attempt');
  assert.deepEqual(by.boss_rush.targets.map(t => t.text), ['Bronze: 1 boss', 'Silver: 3 bosses', 'Gold: 5 bosses']);
  assert.ok(by.boss_rush.targets.every(t => t.earned));
  assert.equal(by.zero_turrets.nextTarget, 'Gold: 7 nights');
  assert.equal(by.solo_medic.roleName, 'Patch');
  assert.equal(by.iron_siege.diffLabel, 'Expert');
  assert.equal(by.glass_cannon.rulesSummary, '60% starting HP · Double damage dealt and taken');
  assert.deepEqual(medalTally(cards), { earned: 6, total: 42, text: '6 / 42', bronze: 1, silver: 1, gold: 1 });

  // A store that throws or lies about medals cannot break or inflate the cards.
  assert.equal(scenarioCardList({ list() { throw new Error('boom'); } }).length, 14);
  const liar = scenarioCardList({ list: () => [{ id: 'boss_rush', attempts: 1, bestMetric: 0, bestMedal: 'gold' }] });
  assert.equal(liar[0].medal, 'none');
});

test('groupSandboxCommands puts every command in exactly one of the four sections', () => {
  const groups = groupSandboxCommands();
  assert.deepEqual(groups.map(g => g.title), ['Economy & State', 'Spawn Units', 'World Events', 'Hero Tools']);
  const ids = groups.flatMap(g => g.commands.map(c => c.id));
  assert.equal(ids.length, new Set(ids).size);
  assert.deepEqual([...ids].sort(), SANDBOX_COMMANDS.map(c => c.id).sort());
  assert.deepEqual(groups[1].commands.map(c => c.id), ['spawn_enemy', 'spawn_boss', 'spawn_dummy', 'clear_enemies']);
  assert.equal(groups[0].commands[0].label, 'Infinite Scrap');
  assert.equal(SANDBOX_GROUPS.length, 4);
  assert.deepEqual(groupSandboxCommands([{ id: 'heal_all', label: 'x' }, null, { id: 'nope' }])[0].commands.map(c => c.id), ['heal_all']);
});

test('validateSandboxArgs refuses unknown orders and values, and clamps numbers to the server range', () => {
  assert.deepEqual(validateSandboxArgs('nuke_everything'), { ok: false, error: 'unknown_command' });
  assert.deepEqual(validateSandboxArgs('constructor'), { ok: false, error: 'unknown_command' });
  assert.deepEqual(validateSandboxArgs('heal_all', { x: 1 }), { ok: false, error: 'unexpected_arg' });
  assert.deepEqual(validateSandboxArgs('heal_all', [1]), { ok: false, error: 'invalid_args' });
  assert.deepEqual(validateSandboxArgs('heal_all', null), { ok: true, cmd: { id: 'heal_all', params: {} } });
  assert.deepEqual(validateSandboxArgs('spawn_enemy', { type: 'breaker', count: '99' }).cmd.params, { type: 'breaker', count: 32 });
  assert.deepEqual(validateSandboxArgs('spawn_enemy', { type: 'skitter', count: 0 }).cmd.params, { type: 'skitter', count: 1 });
  assert.equal(validateSandboxArgs('spawn_enemy', { type: 'skitter', count: '2.6' }).cmd.params.count, 3);
  assert.equal(validateSandboxArgs('spawn_enemy', { type: 'skitter', count: 'lots' }).error, 'invalid_count');
  assert.equal(validateSandboxArgs('spawn_enemy', { type: 'colossus' }).error, 'invalid_type');
  assert.equal(validateSandboxArgs('spawn_boss', { type: 'skitter' }).error, 'invalid_type');
  assert.equal(validateSandboxArgs('spawn_boss', { type: 'void_weaver' }).ok, true);
  assert.deepEqual(validateSandboxArgs('jump_wave', { wave: '12' }).cmd.params, { wave: 12 });
  assert.deepEqual(validateSandboxArgs('jump_wave', { wave: 5000 }).cmd.params, { wave: 999 });
  assert.equal(validateSandboxArgs('jump_wave', { wave: '' }).error, 'invalid_wave');
  assert.equal(validateSandboxArgs('jump_wave', {}).error, 'invalid_wave');
  assert.equal(validateSandboxArgs('jump_wave', { wave: Infinity }).error, 'invalid_wave');
  assert.deepEqual(validateSandboxArgs('set_eclipse', { eclipse: 'none' }).cmd.params, { eclipse: null });
  assert.equal(validateSandboxArgs('set_eclipse', { eclipse: 'twin_moon' }).cmd.params.eclipse, 'twin_moon');
  assert.equal(validateSandboxArgs('set_eclipse', { eclipse: 'apocalypse' }).error, 'invalid_eclipse');
  assert.equal(validateSandboxArgs('grant_relic', { relic: 'chrono_shard' }).ok, true);
  assert.equal(validateSandboxArgs('grant_relic', { relic: '__proto__' }).error, 'invalid_relic');
  assert.equal(validateSandboxArgs('toggle_godmode', { enabled: 'yes' }).error, 'invalid_enabled');
  assert.deepEqual(validateSandboxArgs('infinite_scrap', { enabled: false }).cmd.params, { enabled: false });
  assert.deepEqual(validateSandboxArgs('spawn_dummy', { hp: 1e12 }).cmd.params, { hp: 1000000 });
  assert.deepEqual(validateSandboxArgs('spawn_core', { x: undefined }).cmd.params, {});
  assert.deepEqual(REGULAR_ENEMY_IDS, Object.keys(ENEMIES).filter(id => !ENEMIES[id].boss));
  assert.match(sandboxResultText({ ok: true }, 'Heal'), /Heal: done/);
  assert.match(sandboxResultText({ ok: false, error: 'enemy_limit' }), /Too many/);
  assert.match(sandboxResultText({ ok: false, error: 'weird_thing' }, 'Spawn'), /Spawn failed \(weird thing\)/);
});

test('every order the drawer can validate is one the sim\'s sandbox handler accepts', () => {
  const orders = [
    ['infinite_scrap', { enabled: true }], ['heal_all'], ['jump_wave', { wave: '3' }],
    ['set_eclipse', { eclipse: 'volatile' }], ['spawn_enemy', { type: 'sapper', count: 40 }],
    ['spawn_boss', { type: 'leviathan' }], ['spawn_dummy'], ['clear_enemies'], ['spawn_core'],
    ['spawn_shrine'], ['spawn_convoy'], ['grant_relic', { relic: 'pierce' }],
    ['toggle_godmode', { enabled: true }], ['reset_cooldowns'], ['toggle_day_night'],
  ];
  assert.equal(new Set(orders.map(o => o[0])).size, SANDBOX_COMMANDS.length);
  for (const [id, args] of orders) {
    const s = createGame(19, { sandbox: true });
    const checked = validateSandboxArgs(id, args);
    assert.equal(checked.ok, true, id);
    const result = applySandboxCommand(s, 0, JSON.parse(JSON.stringify(checked.cmd)));
    assert.equal(result.ok, true, `${id}: ${result.error}`);
  }
});

test('drawSparkline skips a canvas without a 2D context and otherwise strokes in a CSS token', () => {
  assert.equal(drawSparkline(null, [1, 2]), false);
  assert.equal(drawSparkline({ width: 10, height: 10 }, [1, 2]), false);
  assert.equal(drawSparkline({ getContext() { throw new Error('no'); } }, [1, 2]), false);
  const log = [];
  const ctx = new Proxy({}, {
    get: (target, key) => key in target ? target[key] : (...args) => log.push([key, ...args]),
    set: (target, key, value) => { target[key] = value; log.push(['set', key, value]); return true; },
  });
  const canvas = { width: 40, height: 10, getContext: kind => kind === '2d' ? ctx : null };
  const saved = globalThis.getComputedStyle;
  try {
    globalThis.getComputedStyle = () => ({ getPropertyValue: name => name === '--good' ? ' var-good-value ' : '' });
    assert.equal(drawSparkline(canvas, { values: [1, 3, 2] }, { token: '--good' }), true);
    assert.equal(ctx.strokeStyle, 'var-good-value');
    assert.ok(log.some(([k]) => k === 'stroke'));
    assert.equal(log.filter(([k]) => k === 'lineTo').length, 2);
    drawSparkline(canvas, [1, 2], { token: '--missing' });
    assert.equal(ctx.strokeStyle, 'currentColor');
  } finally {
    globalThis.getComputedStyle = saved;
  }
  log.length = 0;
  assert.equal(drawSparkline(canvas, []), true);
  assert.deepEqual(log.map(([k]) => k), ['clearRect']);
});

// ---- Replay Theater ------------------------------------------------------------

test('replay theater transport reports presses and shows the state it is given', () => {
  const container = fakeDom();
  const { calls, callbacks } = spy();
  const ui = createReplayTheaterUI({ container, callbacks });
  assert.equal(container.children[0], ui.root);
  ui.update({ playing: false, speed: 1, tick: 30, totalTicks: 120, tickRate: 10, cameraMode: 'follow', followLabel: 'Amber Dart' });
  const play = act(ui.root, 'play');
  assert.equal(play.textContent, 'Play');
  play.click();
  assert.deepEqual(calls.onPlayPause, [[true]]);
  ui.update({ playing: true });
  assert.equal(play.textContent, 'Pause');
  assert.equal(play.getAttribute('aria-pressed'), 'true');
  assert.equal(act(ui.root, 'timecode').textContent, '00:03 / 00:12');

  const steps = Object.fromEntries(acts(ui.root, 'step').map(n => [n.getAttribute('data-step'), n]));
  steps['-1s'].click();
  steps['+1s'].click();
  steps['-1f'].click();
  steps['+1f'].click();
  assert.deepEqual(calls.onSeek, [[20], [40]]);
  assert.deepEqual(calls.onStepFrame, [[-1], [1]]);
  ui.update({ tick: 4 });
  steps['-1s'].click();
  ui.update({ tick: 115 });
  steps['+1s'].click();
  assert.deepEqual(calls.onSeek.slice(2), [[0], [120]]);

  const speeds = acts(ui.root, 'speed');
  assert.deepEqual(speeds.map(n => n.textContent), ['0.5×', '1×', '2×', '4×']);
  speeds[3].click();
  assert.deepEqual(calls.onSetSpeed, [[REPLAY_SPEEDS[3]]]);
  ui.update({ speed: 2 });
  assert.deepEqual(speeds.map(n => n.getAttribute('aria-pressed')), ['false', 'false', 'true', 'false']);

  const scrub = act(ui.root, 'scrub');
  assert.equal(scrub.max, '120');
  assert.equal(scrub.value, '115');
  scrub.value = '77';
  scrub.dispatch('input');
  scrub.value = '999';
  scrub.dispatch('input');
  assert.deepEqual(calls.onSeek.slice(-2), [[77], [120]]);
  scrub.dispatch('pointerdown');
  ui.update({ tick: 10 });
  assert.equal(scrub.value, '999', 'no jump under the pointer while dragging');
  scrub.dispatch('change');
  ui.update({ tick: 10 });
  assert.equal(scrub.value, '10');

  const cams = acts(ui.root, 'camera');
  assert.deepEqual(cams.map(n => n.textContent), ['Director', 'Follow', 'Free']);
  assert.deepEqual(cams.map(n => n.getAttribute('aria-pressed')), ['false', 'true', 'false']);
  assert.ok(ui.root.textContent.includes('Amber Dart'));
  cams[2].click();
  assert.deepEqual(calls.onSetCamera, [[CAMERA_MODES[2]]]);
  act(ui.root, 'follow-prev').click();
  act(ui.root, 'follow-next').click();
  assert.deepEqual(calls.onFollowDelta, [[-1], [1]]);
  ui.update({ cameraMode: 'director' });
  assert.ok(!ui.root.textContent.includes('Amber Dart'));
  act(ui.root, 'close').click();
  assert.equal(calls.onClose.length, 1);
});

test('replay theater draws marker ticks that jump to their moment', () => {
  const container = fakeDom();
  const { calls, callbacks } = spy();
  const ui = createReplayTheaterUI({ container, callbacks });
  const replay = recorded();
  ui.update({ ...replayOverview(replay, { slot: 0 }), tick: 0 });
  const markers = acts(ui.root, 'marker');
  assert.deepEqual(markers.map(n => n.getAttribute('data-type')), ['wave', 'boss', 'eclipse', 'capture', 'ember']);
  assert.deepEqual(markers.map(n => n.style.left), ['0%', '33.33%', '58.33%', '75%', '91.67%']);
  assert.ok(markers[1].classes.has('th-marker-boss'));
  assert.match(markers[1].getAttribute('aria-label'), /Boss: Colossus at 00:04/);
  markers[1].click();
  assert.deepEqual(calls.onSeek, [[40]]);

  // Frame updates do not rebuild the marker row.
  ui.update({ tick: 50 });
  assert.equal(acts(ui.root, 'marker')[0], markers[0]);
  ui.update({ markers: [...replay.markers] });
  assert.notEqual(acts(ui.root, 'marker')[0], markers[0]);

});

test('replay theater shows the search for highlights, then marks and lists them', () => {
  const { calls, callbacks } = spy();
  const ui = createReplayTheaterUI({ container: fakeDom(), callbacks });
  ui.update({ totalTicks: 1200, tickRate: 10, highlights: [], finding: 0.426, stats: replayOverview(recorded()).stats });
  const next = act(ui.root, 'highlight-next'), watch = act(ui.root, 'highlight-watch');
  assert.equal(act(ui.root, 'highlights-toggle').textContent, 'Highlights (finding, 42%)');
  assert.deepEqual([next.disabled, watch.disabled], [true, true]);
  const highlights = [{ tick: 30, kind: 'save', label: 'Amber Ember saved at 9%', team: 0, slot: null }, { tick: 600, kind: 'constructor', label: '<b>odd</b>', team: 1, slot: 7 }];
  ui.update({ highlights, finding: null });
  assert.deepEqual([next.disabled, watch.disabled], [false, false]);
  const rows = acts(ui.root, 'highlight'), marks = acts(ui.root, 'bookmark');
  assert.deepEqual(rows.map(n => n.textContent), ['00:03 Amber Ember saved at 9%', '01:00 <b>odd</b>']);
  assert.deepEqual(marks.map(n => n.style.left), ['2.5%', '50%']);
  assert.deepEqual(marks.map(n => [n.classes.has('th-marker-ember'), n.classes.has('th-marker-end')]), [[true, false], [false, true]]);
  assert.equal(marks[0].getAttribute('aria-label'), 'Highlight: Amber Ember saved at 9% at 00:03');
  rows[0].click();
  marks[1].click();
  assert.deepEqual(calls.onSeek, [[0], [550]], 'five seconds before the moment');
  ui.update({ tick: 9 });
  assert.equal(acts(ui.root, 'highlight')[0], rows[0], 'not built again each frame');
  next.click();
  watch.click();
  ui.update({ watching: true });
  assert.equal(watch.getAttribute('aria-pressed'), 'true');
  watch.click();
  assert.equal(calls.onNextHighlight.length, 1);
  assert.deepEqual(calls.onWatchHighlights, [[true], [false]]);
  const toggle = act(ui.root, 'highlights-toggle');
  assert.match(toggle.textContent, /Highlights \(\d+\)/);
  toggle.click();
  assert.equal(toggle.getAttribute('aria-expanded'), 'false');
  assert.equal(visible(rows[0]), false);
  ui.update({ highlights: [] });
  assert.ok(ui.root.textContent.includes('No highlights in this replay.'));
  assert.ok(createReplayTheaterUI({ container: fakeDom() }).root.textContent.includes('Open Library to load a replay.'), 'nothing loaded yet');
  assert.ok(ui.root.textContent.includes('Abilities'));
});

test('replay theater sparklines are created per series, updated and removed', () => {
  const container = fakeDom();
  const ui = createReplayTheaterUI({ container });
  ui.update({ series: [{ id: 'ember', label: 'Ember HP', values: [1500, 1200, 900.4] }, { id: 'scrap', values: [] }] });
  let sparks = all(ui.root, n => n.getAttribute('data-series'));
  assert.deepEqual(sparks.map(n => n.getAttribute('data-series')), ['ember', 'scrap']);
  assert.match(sparks[0].textContent, /Ember HP.*900/);
  ui.update({ series: [{ id: 'ember', label: 'Ember HP', values: [10] }] });
  sparks = all(ui.root, n => n.getAttribute('data-series'));
  assert.equal(sparks.length, 1);
  assert.match(sparks[0].textContent, /10$/);
});

test('replay library lists, loads, exports, renames and deletes with a confirming second press', () => {
  const container = fakeDom();
  const { calls, callbacks } = spy();
  const ui = createReplayTheaterUI({ container, callbacks });
  const toggle = act(ui.root, 'library-toggle');
  assert.equal(visible(act(ui.root, 'import')), false);
  toggle.click();
  assert.equal(visible(act(ui.root, 'import')), true);
  assert.ok(ui.root.textContent.includes('No saved replays yet.'));
  ui.renderLibrary([
    { id: 'r1', name: 'First <b>night</b>', header: { map: 'spire' }, tickRate: 60, totalTicks: 3600, summary: { winner: 2, wave: 4 }, size: 4096 },
    { id: 'r2', name: 'Second', header: {}, tickRate: 60, totalTicks: 60, summary: null, size: 10 },
  ]);
  const rows = all(ui.root, n => n.getAttribute('data-id') && n.tagName === 'LI');
  assert.equal(rows.length, 2);
  assert.ok(rows[0].textContent.includes('First <b>night</b>'), 'names stay text');
  assert.ok(rows[0].textContent.includes('Overgrown Spire · 01:00 · Jade won · Wave 4 · 4.0 KB'));
  act(rows[0], 'load').click();
  act(rows[1], 'export').click();
  const current = act(ui.root, 'export-current'), play = act(ui.root, 'play');
  assert.deepEqual([current.disabled, play.disabled], [true, true], 'no replay is loaded');
  ui.update({ totalTicks: 60, tick: 30, stats: { actions: 9 } });
  assert.deepEqual([current.disabled, play.disabled], [false, false]);
  current.click();
  ui.clear();
  assert.deepEqual([current.disabled, play.disabled, act(ui.root, 'timecode').textContent], [true, true, '00:00 / 00:00'], 'a closed replay leaves nothing behind');
  assert.deepEqual(calls.onOpenReplay, [['r1']]);
  assert.deepEqual(calls.onExportReplay, [['r2'], [null]]);
  const input = act(rows[1], 'rename-input');
  act(rows[1], 'rename').click();
  assert.equal(calls.onRenameReplay, undefined, 'unchanged name is not sent');
  input.value = '   ';
  act(rows[1], 'rename').click();
  assert.equal(calls.onRenameReplay, undefined, 'blank name is not sent');
  input.value = '  Better name ';
  act(rows[1], 'rename').click();
  assert.deepEqual(calls.onRenameReplay, [['r2', 'Better name']]);
  const del = act(rows[0], 'delete');
  del.click();
  assert.equal(calls.onDeleteReplay, undefined);
  assert.equal(del.textContent, 'Confirm delete');
  del.click();
  assert.deepEqual(calls.onDeleteReplay, [['r1']]);
});

test('replay import rejects corrupt .ehrep text and files with a banner and passes only verified replays', async () => {
  const container = fakeDom();
  const { calls, callbacks } = spy();
  const ui = createReplayTheaterUI({ container, callbacks });
  const banner = act(ui.root, 'import-error');
  const box = act(ui.root, 'import-text');
  assert.equal(banner.hidden, true);

  act(ui.root, 'import').click();
  assert.equal(banner.hidden, false);
  assert.match(banner.textContent, /Paste a replay/);

  box.value = '{not json';
  act(ui.root, 'import').click();
  assert.match(banner.textContent, /not valid replay JSON/);

  const good = recorded();
  const tampered = JSON.parse(JSON.stringify(good));
  tampered.seed = 6;
  box.value = JSON.stringify(tampered);
  assert.equal(ui.importText(box.value).error, 'checksum_mismatch');
  assert.match(banner.textContent, /damaged/);
  box.value = JSON.stringify({ ...good, magic: 'NOPE' });
  act(ui.root, 'import').click();
  assert.match(banner.textContent, /not an Emberhold replay/);
  assert.equal(calls.onImportReplay, undefined);

  box.value = `  ${JSON.stringify(good)}\n`;
  act(ui.root, 'import').click();
  assert.equal(banner.hidden, true);
  assert.equal(box.value, '');
  assert.equal(calls.onImportReplay.length, 1);
  assert.equal(calls.onImportReplay[0][0].checksum, good.checksum);

  assert.equal((await ui.importFile({ size: 10, text: async () => '[]' })).error, 'invalid_magic');
  assert.equal((await ui.importFile({ size: 1e9, text: async () => JSON.stringify(good) })).error, 'invalid_size');
  assert.equal((await ui.importFile({ size: 10, text: async () => { throw new Error('io'); } })).error, 'unreadable');
  assert.equal((await ui.importFile(null)).error, 'unreadable');
  assert.equal((await ui.importFile({ size: 10, text: async () => exportGood(good) })).ok, true);
  assert.equal(calls.onImportReplay.length, 2);

  // The file picker path clears itself after reading.
  const picker = act(ui.root, 'import-file');
  picker.files = [{ size: 5, text: async () => 'junk' }];
  picker.value = 'C:\\fakepath\\x.ehrep';
  picker.dispatch('change');
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(picker.value, '');
  assert.match(banner.textContent, /not valid replay JSON/);
});
const exportGood = replay => JSON.stringify(replay);

// ---- Tutorial ------------------------------------------------------------------

test('tutorial checklist marks steps done, active and pending and shows the banner at the end', () => {
  const container = fakeDom();
  const { calls, callbacks } = spy();
  const ui = createTutorialUI({ container, callbacks });
  const steps = all(ui.root, n => n.getAttribute('data-step'));
  assert.deepEqual(steps.map(n => n.getAttribute('data-step')), TUTORIAL_STEPS.map(s => s.id));
  const banner = all(ui.root, n => n.classes.has('th-banner'))[0];
  const bar = all(ui.root, n => n.getAttribute('role') === 'progressbar')[0];
  assert.equal(banner.hidden, true);
  assert.ok(steps[0].classes.has('th-active'));
  assert.equal(steps[0].getAttribute('aria-current'), 'step');
  assert.equal(bar.getAttribute('aria-valuenow'), '0');

  const s = createGame(2);
  const start = evaluateTutorial(s, 0, {}).nextProgress;
  s.heroes[0].x += 60;
  s.heroes[0].sprintCd = 3;
  const vm = ui.update(evaluateTutorial(s, 0, start));
  assert.equal(vm.completed, 1);
  assert.ok(steps[0].classes.has('th-done'));
  assert.ok(!steps[0].classes.has('th-active'), 'old status class is removed');
  assert.ok(steps[1].classes.has('th-active'));
  assert.ok(steps[2].classes.has('th-pending'));
  assert.equal(steps[0].children[0].textContent, 'Done');
  assert.equal(steps[1].children[0].textContent, 'Now');
  assert.equal(bar.getAttribute('aria-valuenow'), '20');
  assert.equal(bar.children[0].style.width, '20%');
  assert.ok(ui.root.textContent.includes(TUTORIAL_STEPS[1].hint));
  assert.ok(ui.root.textContent.includes('1 / 5'));

  ui.update({ steps: TUTORIAL_STEPS.map(step => ({ ...step, completed: true })) });
  assert.equal(banner.hidden, false);
  assert.equal(act(ui.root, 'skip').hidden, true);
  assert.ok(steps.every(n => n.classes.has('th-done')));
  act(ui.root, 'restart').click();
  act(ui.root, 'close').click();
  assert.equal(calls.onRestart.length, 1);
  assert.equal(calls.onClose.length, 1);
  ui.update(null);
  act(ui.root, 'skip').click();
  assert.equal(calls.onSkip.length, 1);
});

// ---- Challenges ----------------------------------------------------------------

test('challenge browser lists tutorial, sandbox and all fourteen challenge cards with a medal counter', () => {
  const container = fakeDom();
  const { calls, callbacks } = spy();
  const store = createScenarioStore(null);
  store.record('glass_cannon', { value: 8 });
  store.record('volatile_gauntlet', { value: 2 });
  const ui = createScenariosUI({ container, store, callbacks });
  const cards = all(ui.root, n => n.tagName === 'ARTICLE' && n.getAttribute('data-id'));
  assert.deepEqual(cards.map(n => n.getAttribute('data-id')), [...SCENARIO_IDS]);
  assert.equal(act(ui.root, 'medal-count').textContent, 'Medals 4 / 42');
  const glass = cards[SCENARIO_IDS.indexOf('glass_cannon')];
  assert.equal(act(glass, 'medal').textContent, 'Gold');
  assert.ok(glass.textContent.includes('Hard'));
  assert.ok(glass.textContent.includes('Dart'));
  assert.ok(glass.textContent.includes('Bronze: 2 nights'));
  assert.ok(glass.textContent.includes('1 attempt · Best: 8 nights'));
  assert.equal(all(glass, n => n.classes.has('th-earned')).length, 3);
  const boss = cards[0];
  assert.equal(act(boss, 'medal').textContent, 'No medal');
  assert.ok(boss.textContent.includes('Not attempted'));

  for (const card of cards) act(card, 'launch').click();
  assert.deepEqual(calls.onLaunch.map(a => a[0]), [...SCENARIO_IDS]);
  act(ui.root, 'launch-tutorial').click();
  assert.equal(calls.onLaunchTutorial.length, 1);

  const map = act(ui.root, 'sandbox-map');
  const hero = act(ui.root, 'sandbox-hero');
  assert.deepEqual(map.children.map(o => o.value), MAP_IDS);
  assert.deepEqual(hero.children.map(o => o.value), ALL_HERO_IDS);
  act(ui.root, 'launch-sandbox').click();
  map.value = 'caldera';
  hero.value = 'prism';
  act(ui.root, 'launch-sandbox').click();
  map.value = 'atlantis';
  hero.value = 'nobody';
  act(ui.root, 'launch-sandbox').click();
  assert.deepEqual(calls.onLaunchSandbox, [
    [{ map: MAP_IDS[0], hero: ALL_HERO_IDS[0] }],
    [{ map: 'caldera', hero: 'prism' }],
    [{ map: MAP_IDS[0], hero: ALL_HERO_IDS[0] }],
  ]);

  store.record('boss_rush', { value: 3 });
  const { tally } = ui.refresh();
  assert.equal(tally.text, '6 / 42');
  assert.equal(act(ui.root, 'medal-count').textContent, 'Medals 6 / 42');
  assert.equal(ui.refresh(null).tally.earned, 0);
  act(ui.root, 'close').click();
  assert.equal(calls.onClose.length, 1);
});

// ---- Sandbox drawer ------------------------------------------------------------

test('Enter in the challenge code box loads the code, as Load code does', () => {
  const ui = createForgeUI({ container: fakeDom() }), box = act(ui.root, 'forge-code');
  box.value = encodeForge(sanitizeForge({ title: 'Long Night' }));
  box.dispatch('keydown', { key: 'a' });
  assert.equal(act(ui.root, 'forge-status').textContent, '');
  box.dispatch('keydown', { key: 'Enter' });
  assert.equal(act(ui.root, 'forge-status').textContent, 'Loaded Long Night. Press Play.');
});

test('sandbox drawer stays hidden outside the sandbox and only a literal true shows it', () => {
  const container = fakeDom();
  const ui = createSandboxUI({ container });
  assert.equal(ui.root.hidden, true);
  for (const value of ['yes', 1, {}, 'true', null, undefined]) {
    ui.setVisible(value);
    assert.equal(ui.root.hidden, true, String(value));
  }
  ui.setVisible(true);
  assert.equal(ui.root.hidden, false);
  const s = createGame(3);
  ui.sync(s, 0);
  assert.equal(ui.root.hidden, true);
  s.sandbox = 'true';
  ui.sync(s, 0);
  assert.equal(ui.root.hidden, true);
  s.sandbox = true;
  s.teams[0].infiniteScrap = true;
  s.heroes[0].godmode = true;
  ui.sync(s, 0);
  assert.equal(ui.root.hidden, false);
  assert.equal(act(ui.root, 'infinite_scrap').getAttribute('aria-pressed'), 'true');
  assert.equal(act(ui.root, 'toggle_godmode').getAttribute('aria-pressed'), 'true');
});

test('sandbox drawer groups its controls and sends only validated commands', () => {
  const container = fakeDom();
  const { calls, callbacks } = spy();
  const ui = createSandboxUI({ container, callbacks });
  ui.setVisible(true);
  const groups = all(ui.root, n => n.getAttribute('data-group'));
  assert.deepEqual(groups.map(g => g.children[0].textContent), ['Economy & State', 'Spawn Units', 'World Events', 'Hero Tools']);
  for (const spec of SANDBOX_COMMANDS) assert.equal(acts(ui.root, spec.id).length, 1, spec.id);

  assert.deepEqual(act(ui.root, 'eclipse-select').children.map(o => o.value), ['none', ...ECLIPSE_IDS]);
  assert.equal(act(ui.root, 'eclipse-select').children.length, 10);
  assert.deepEqual(act(ui.root, 'enemy-select').children.map(o => o.value), REGULAR_ENEMY_IDS);
  assert.deepEqual(act(ui.root, 'boss-select').children.map(o => o.value), BOSS_IDS);
  assert.equal(act(ui.root, 'relic-select').children.length, 32);
  assert.deepEqual(act(ui.root, 'relic-select').children.map(o => o.value), RELIC_IDS);

  const status = act(ui.root, 'status');
  act(ui.root, 'heal_all').click();
  assert.deepEqual(calls.onCommand.at(-1), [{ id: 'heal_all', params: {} }]);
  assert.equal(status.textContent, 'Heal heroes and Embers…');
  ui.setStatus({ ok: true });
  assert.equal(status.textContent, 'Heal heroes and Embers: done.');
  assert.ok(status.classes.has('th-ok'));

  act(ui.root, 'enemy-select').value = 'breaker';
  act(ui.root, 'enemy-count').value = '50';
  act(ui.root, 'spawn_enemy').click();
  assert.deepEqual(calls.onCommand.at(-1), [{ id: 'spawn_enemy', params: { type: 'breaker', count: 32 } }]);
  act(ui.root, 'boss-select').value = 'sovereign';
  act(ui.root, 'spawn_boss').click();
  assert.deepEqual(calls.onCommand.at(-1), [{ id: 'spawn_boss', params: { type: 'sovereign' } }]);
  act(ui.root, 'wave-input').value = '7';
  act(ui.root, 'jump_wave').click();
  assert.deepEqual(calls.onCommand.at(-1), [{ id: 'jump_wave', params: { wave: 7 } }]);
  act(ui.root, 'set_eclipse').click();
  assert.deepEqual(calls.onCommand.at(-1), [{ id: 'set_eclipse', params: { eclipse: null } }]);
  act(ui.root, 'relic-select').value = 'arc_coil';
  act(ui.root, 'grant_relic').click();
  assert.deepEqual(calls.onCommand.at(-1), [{ id: 'grant_relic', params: { relic: 'arc_coil' } }]);
  act(ui.root, 'infinite_scrap').click();
  assert.deepEqual(calls.onCommand.at(-1), [{ id: 'infinite_scrap', params: { enabled: true } }]);
  for (const id of ['toggle_day_night', 'spawn_dummy', 'clear_enemies', 'spawn_core', 'spawn_shrine', 'spawn_convoy', 'reset_cooldowns', 'toggle_godmode']) {
    act(ui.root, id).click();
  }
  assert.equal(calls.onCommand.length, 15);

  // A bad value never leaves the page; the status line says why.
  const sent = calls.onCommand.length;
  act(ui.root, 'wave-input').value = 'abc';
  act(ui.root, 'jump_wave').click();
  act(ui.root, 'enemy-select').value = 'colossus';
  act(ui.root, 'spawn_enemy').click();
  assert.equal(calls.onCommand.length, sent);
  assert.ok(status.classes.has('th-error'));
  assert.match(status.textContent, /Pick an enemy/);
  ui.setStatus({ ok: false, error: 'duplicate_relic' });
  assert.match(status.textContent, /already has that Relic/);

  const collapse = act(ui.root, 'collapse');
  collapse.click();
  assert.deepEqual(calls.onToggleCollapse, [[true]]);
  assert.equal(collapse.getAttribute('aria-expanded'), 'false');
  assert.equal(visible(act(ui.root, 'heal_all')), false);
  collapse.click();
  assert.equal(visible(act(ui.root, 'heal_all')), true);
  act(ui.root, 'reset-arena').click();
  act(ui.root, 'exit').click();
  assert.equal(calls.onResetArena.length, 1);
  assert.equal(calls.onExit.length, 1);
});

test('controllers refuse to start without a container', () => {
  for (const create of [createReplayTheaterUI, createTutorialUI, createScenariosUI, createSandboxUI]) {
    assert.throws(() => create({}), /theater_needs_container/);
  }
});
