import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { stickVector, createRadialTouchController, createTapHoldMachine, bindTouchButton, createTouch, PING_HOLD_MS } from '../public/touch.js';

test('a thumb stick gives a direction and how far it is pushed, and ignores a resting thumb', () => {
  assert.deepEqual(stickVector(3, -4), { x: 0, y: 0, mag: 0 }, 'a small wobble is nothing');
  const half = stickVector(25, 0);
  assert.deepEqual([half.x, half.y, half.mag], [1, 0, 0.5]);
  const far = stickVector(0, -400);
  assert.deepEqual([far.x, far.y, far.mag], [0, -1, 1], 'dragging past the rim is still full speed, not more');
  const diag = stickVector(30, 30);
  assert.ok(Math.abs(Math.hypot(diag.x, diag.y) - 1) < 1e-9, 'the direction is always unit length');
});

test('the stick\'s radius and dead zone can be set', () => {
  assert.deepEqual(stickVector(40, 0, 80), { x: 1, y: 0, mag: 0.5 }, 'a wider stick needs a longer drag');
  assert.equal(stickVector(100, 0, 80).mag, 1);
  assert.equal(stickVector(10, 0, 50, 0.1).mag, 0.2, 'a smaller dead zone lets a short drag through');
  assert.equal(stickVector(10, 0, 50, 0.3).mag, 0, 'a larger one holds it back');
  assert.equal(stickVector(15, 0, 50, 0.3).mag, 0.3, 'the edge of the dead zone counts');
  assert.deepEqual(stickVector(0, 0, 50, 0), { x: 0, y: 0, mag: 0 }, 'no drag is no direction, even with no dead zone');
});

test('the ping wheel opens where it starts, reports the drag from there, and ends with the direction or a cancel', () => {
  const seen = [];
  const w = createRadialTouchController({ deadzone: 20, onStart: (p) => seen.push(['start', p]), onMove: (v) => seen.push(['move', v]), onEnd: (v) => seen.push(['end', v]) });
  assert.equal(w.active, false);
  assert.equal(w.pingMove(5, 5), null, 'nothing to drag');
  assert.equal(w.pingEnd(), null, 'nothing to end');
  w.pingStart(100, 100);
  assert.equal(w.active, true);
  assert.deepEqual(w.pingMove(130, 60), { dx: 30, dy: -40 });
  assert.deepEqual(w.pingEnd(), { dx: 30, dy: -40, cancelled: false });
  assert.equal(w.active, false);
  assert.deepEqual(seen, [['start', { x: 100, y: 100 }], ['move', { dx: 30, dy: -40 }], ['end', { dx: 30, dy: -40, cancelled: false }]]);

  w.pingStart(0, 0);
  w.pingMove(10, 10);
  assert.equal(w.pingEnd().cancelled, true, 'let go near the centre: no call');
  w.pingStart(0, 0);
  w.pingMove(0, 90);
  assert.deepEqual(w.cancel(), { dx: 0, dy: 90, cancelled: true }, 'cancel() wins over a long drag');
  w.pingStart(0, 0);
  w.pingMove(50, 0);
  seen.length = 0;
  w.pingStart(200, 200);
  assert.deepEqual(seen.map(([k]) => k), ['end', 'start'], 'a new start cancels the open wheel first');
  assert.equal(seen[0][1].cancelled, true);
});

test('a long press opens the ping wheel; a short one, or one that wanders, does not', () => {
  const opened = [];
  const w = createRadialTouchController({ holdMs: 400, slop: 10, onStart: (p) => opened.push(p) });
  w.press(50, 50, 0);
  assert.equal(w.pending, true);
  assert.equal(w.tick(399), false, 'not yet');
  assert.equal(w.release(), null, 'lifted too soon: nothing');
  assert.equal(w.pending, false);
  assert.equal(w.tick(1000), false, 'and a lifted press never opens later');

  w.press(50, 50, 0);
  w.drag(70, 50, 100);
  assert.equal(w.pending, false, 'wandered 20 px: it is a drag, not a hold');
  assert.equal(w.tick(1000), false);

  w.press(50, 50, 0);
  w.drag(55, 53, 200);
  assert.equal(w.pending, true, 'a little wobble still rests');
  w.drag(56, 53, 450);
  assert.equal(w.active, true, 'a move after the hold time opens it too');
  assert.deepEqual(opened, [{ x: 50, y: 50 }], 'where the finger landed');
  assert.deepEqual(w.drag(50, 100, 500), { dx: 0, dy: 50 }, 'then dragging steers it');
  assert.deepEqual(w.release(), { dx: 0, dy: 50, cancelled: false });

  w.press(0, 0, 0);
  assert.equal(w.tick(400), true);
  w.cancel();
  assert.equal(w.active || w.pending, false);
});

test('a button tells a tap from a hold, and a cancelled press is neither', () => {
  const got = [];
  const m = createTapHoldMachine({ onTap: () => got.push('tap'), onHold: () => got.push('hold') });
  m.down();
  assert.equal(m.up(), true);
  m.down();
  assert.equal(m.hold(), true);
  assert.equal(m.hold(), false, 'held once');
  assert.equal(m.up(), false, 'a held press is no tap');
  m.down();
  m.cancel();
  assert.equal(m.up(), false);
  assert.equal(m.hold(), false, 'nothing to hold');
  assert.deepEqual(got, ['tap', 'hold']);
});

/** A stand-in element that keeps its listeners. */
function element() {
  const on = {};
  return {
    on,
    addEventListener: (type, f) => (on[type] = f),
    removeEventListener: (type, f) => on[type] === f && delete on[type],
    fire: (type, e = {}) => on[type]?.({ type, preventDefault() {}, ...e }),
  };
}

test('bindTouchButton: a tap on lift, a hold after holdMs, and unbinding stops both', () => {
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    const got = [], el = element();
    const off = bindTouchButton(el, { onTap: () => got.push('tap'), onHold: () => got.push('hold'), holdMs: 300 });
    el.fire('touchstart');
    mock.timers.tick(100);
    el.fire('touchend');
    el.fire('touchstart');
    mock.timers.tick(300);
    assert.deepEqual(got, ['tap', 'hold']);
    el.fire('touchend');
    el.fire('touchstart');
    el.fire('touchcancel');
    mock.timers.tick(1000);
    assert.deepEqual(got, ['tap', 'hold'], 'the browser took that one');
    el.fire('touchstart');
    off();
    mock.timers.tick(1000);
    assert.deepEqual(Object.keys(el.on), [], 'every listener removed');
    assert.deepEqual(got, ['tap', 'hold'], 'and the waiting hold with them');

    const taps = [], plain = element();
    bindTouchButton(plain, { onTap: () => taps.push(1) });
    plain.fire('touchstart');
    mock.timers.tick(5000);
    plain.fire('touchend');
    assert.deepEqual(taps, [1], 'with no hold to wait for, a long press is a tap');
  } finally {
    mock.timers.reset();
  }
});

/** createTouch on a stand-in page. Each finger: { identifier, clientX, clientY }. */
function page(opts = {}) {
  const canvas = element(), knob = { style: {} }, stick = { hidden: true, style: {}, firstElementChild: knob };
  const saved = { document: globalThis.document, innerWidth: globalThis.innerWidth };
  globalThis.document = { getElementById: () => stick, body: { classList: { add() {} } } };
  globalThis.innerWidth = 1000;
  const calls = { point: [], ping: [], stamp: [], board: 0 };
  let build = false;
  const state = createTouch(canvas, {
    building: () => build, point: (x, y, down) => calls.point.push([x, y, down]),
    onPingStart: (x, y) => calls.ping.push(['start', x, y]), onPingMove: (v) => calls.ping.push(['move', v]), onPingEnd: (v) => calls.ping.push(['end', v]),
    onBlueprintStamp: (x, y) => calls.stamp.push([x, y]), onScoreboard: () => calls.board++, ...opts,
  });
  const touch = (type, fingers, all = fingers) => canvas.fire(type, { changedTouches: fingers, touches: all });
  return { state, stick, calls, touch, building: (b) => (build = b), restore: () => Object.assign(globalThis, saved) };
}
const finger = (identifier, clientX, clientY) => ({ identifier, clientX, clientY });

test('createTouch: the stick uses the radius and dead zone it was given', () => {
  const p = page({ radius: 100, deadzone: 0.25 });
  try {
    p.touch('touchstart', [finger(1, 100, 400)]);
    assert.equal(p.stick.hidden, false);
    p.touch('touchmove', [finger(1, 120, 400)]);
    assert.equal(p.state.move.mag, 0, '20 of 100 is inside a 0.25 dead zone');
    p.touch('touchmove', [finger(1, 150, 400)]);
    assert.deepEqual(p.state.move, { x: 1, y: 0, mag: 0.5 });
    p.touch('touchend', [finger(1, 150, 400)]);
    assert.deepEqual(p.state.move, { x: 0, y: 0, mag: 0 });
    assert.equal(p.stick.hidden, true);
  } finally { p.restore(); }
});

test('createTouch: a second finger held opens the ping wheel and steers it; a quick tap or a cancel calls nothing', () => {
  mock.timers.enable({ apis: ['setTimeout'] });
  const p = page();
  try {
    p.touch('touchstart', [finger(1, 100, 400)]); // the stick
    p.touch('touchstart', [finger(2, 700, 300)]);
    mock.timers.tick(100);
    p.touch('touchend', [finger(2, 700, 300)]);
    mock.timers.tick(PING_HOLD_MS);
    assert.deepEqual(p.calls.ping, [], 'a tap is not a hold');

    p.touch('touchstart', [finger(3, 700, 300)]);
    mock.timers.tick(PING_HOLD_MS);
    p.touch('touchmove', [finger(3, 760, 300)]);
    p.touch('touchend', [finger(3, 760, 300)]);
    assert.deepEqual(p.calls.ping, [['start', 700, 300], ['move', { dx: 60, dy: 0 }], ['end', { dx: 60, dy: 0, cancelled: false }]]);

    p.calls.ping.length = 0;
    p.touch('touchstart', [finger(4, 700, 300)]);
    mock.timers.tick(PING_HOLD_MS);
    p.touch('touchmove', [finger(4, 700, 380)]);
    p.touch('touchcancel', [finger(4, 700, 380)]);
    assert.deepEqual(p.calls.ping.at(-1), ['end', { dx: 0, dy: 80, cancelled: true }], 'the browser took the finger');

    p.calls.ping.length = 0;
    p.touch('touchstart', [finger(5, 700, 300)]);
    p.touch('touchmove', [finger(5, 760, 300)]);
    mock.timers.tick(PING_HOLD_MS);
    assert.deepEqual(p.calls.ping, [], 'a finger that moved off at once is a drag');
    p.touch('touchend', [finger(5, 760, 300)]);
  } finally { p.restore(); mock.timers.reset(); }
});

test('createTouch: the wheel stays shut when switched off, and building keeps its fingers', () => {
  mock.timers.enable({ apis: ['setTimeout'] });
  let on = false;
  const p = page({ pingWheelActive: () => on, onBlueprintStamp: undefined });
  try {
    p.touch('touchstart', [finger(1, 100, 400)]);
    p.touch('touchstart', [finger(2, 700, 300)]);
    mock.timers.tick(PING_HOLD_MS * 2);
    assert.deepEqual(p.calls.ping, [], 'switched off');
    p.touch('touchend', [finger(2, 700, 300)]);
    on = true;
    p.building(true);
    p.touch('touchstart', [finger(3, 700, 300)]);
    mock.timers.tick(PING_HOLD_MS * 2);
    assert.deepEqual(p.calls.ping, [], 'a finger while building points at a cell');
    assert.deepEqual(p.calls.point[0], [700, 300, true]);
  } finally { p.restore(); mock.timers.reset(); }
});

test('createTouch: a long press while building stamps a Blueprint there; a drag along a line does not', () => {
  mock.timers.enable({ apis: ['setTimeout'] });
  const p = page();
  try {
    p.building(true);
    p.touch('touchstart', [finger(1, 800, 300)]);
    mock.timers.tick(PING_HOLD_MS);
    assert.deepEqual(p.calls.stamp, [[800, 300]]);
    assert.deepEqual(p.calls.point, [], 'holding to stamp does not place a stray single structure first');
    p.touch('touchend', [finger(1, 800, 300)]);
    p.touch('touchstart', [finger(2, 800, 300)]);
    p.touch('touchmove', [finger(2, 860, 300)]);
    mock.timers.tick(PING_HOLD_MS);
    p.touch('touchend', [finger(2, 860, 300)]);
    assert.deepEqual(p.calls.stamp, [[800, 300]], 'dragging a wall is not stamping');
    assert.deepEqual(p.calls.point.at(-1), [860, 300, false]);
  } finally { p.restore(); mock.timers.reset(); }
});

test('createTouch: a long press with no Blueprint to stamp is an ordinary build press', () => {
  mock.timers.enable({ apis: ['setTimeout'] });
  const p = page({ onBlueprintStamp: () => false });
  try {
    p.building(true);
    p.touch('touchstart', [finger(1, 800, 300)]);
    mock.timers.tick(PING_HOLD_MS);
    assert.deepEqual(p.calls.point, [[800, 300, true]], 'the piece is placed where the finger rests');
    p.touch('touchmove', [finger(1, 860, 300)]);
    assert.deepEqual(p.calls.point.at(-1), [860, 300, true], 'and the same finger can drag a line on');
    p.touch('touchend', [finger(1, 860, 300)]);
    assert.deepEqual(p.calls.point.at(-1), [860, 300, false], 'until it lifts');
    assert.equal(p.calls.point.length, 3, 'lifting does not press a second time');
  } finally { p.restore(); mock.timers.reset(); }
});

test('createTouch: three fingers down open the scoreboard', () => {
  const p = page();
  try {
    p.touch('touchstart', [finger(1, 100, 400)], [finger(1, 100, 400)]);
    p.touch('touchstart', [finger(2, 600, 300)], [finger(1, 100, 400), finger(2, 600, 300)]);
    assert.equal(p.calls.board, 0);
    p.touch('touchstart', [finger(3, 650, 300)], [finger(1, 100, 400), finger(2, 600, 300), finger(3, 650, 300)]);
    assert.equal(p.calls.board, 1);
  } finally { p.restore(); }
});

test('createTouch still works with only the two options it always took', () => {
  const p = page({ onPingStart: undefined, onPingMove: undefined, onPingEnd: undefined, onBlueprintStamp: undefined, onScoreboard: undefined });
  try {
    p.touch('touchstart', [finger(1, 100, 400)]);
    p.touch('touchmove', [finger(1, 125, 400)]);
    assert.deepEqual(p.state.move, { x: 1, y: 0, mag: 0.5 }, 'the old 50 px stick');
    p.touch('touchstart', [finger(2, 700, 300)], [finger(1, 100, 400), finger(2, 700, 300), finger(3, 1, 1)]);
    p.touch('touchend', [finger(2, 700, 300)]);
    assert.equal(p.state.used, true);
  } finally { p.restore(); }
});

test('createTouch: a finger held on our hero opens the build wheel, never builds, and walks if it wanders first', () => {
  mock.timers.enable({ apis: ['setTimeout'] });
  const opened = [];
  const p = page({ buildAt: (x) => x > 500, onBuildStart: (x, y) => opened.push([x, y]) });
  try {
    p.building(true);
    p.touch('touchstart', [finger(1, 700, 300)]);
    mock.timers.tick(PING_HOLD_MS);
    assert.deepEqual(opened, [[700, 300]]);
    p.touch('touchmove', [finger(1, 790, 300)]);
    assert.equal(p.state.move.mag, 0, 'it steers the wheel, not the hero');
    p.touch('touchend', [finger(1, 790, 300)]);
    assert.deepEqual(p.calls.ping.at(-1), ['end', { dx: 90, dy: 0, cancelled: false }]);
    assert.deepEqual(p.calls.point, [], 'no build press');

    p.touch('touchstart', [finger(2, 700, 300)]);
    p.touch('touchmove', [finger(2, 760, 300)]);
    mock.timers.tick(PING_HOLD_MS);
    assert.equal(opened.length, 1, 'a drag is the stick, not a hold');
    assert.equal(p.state.move.x, 1);
    p.touch('touchend', [finger(2, 760, 300)]);
    assert.equal(p.state.move.mag, 0);
  } finally {
    p.restore();
    mock.timers.reset();
  }
});
