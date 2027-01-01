import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGamepad, menuStep } from '../public/gamepad.js';

const disconnected = {
  connected: false, active: false, mx: 0, my: 0, aim: null, fire: false, use: false,
  q: false, r: false, pause: false, draft: false, place: false, cancel: false,
  buildToggle: false, remove: false, buildDelta: 0,
  sprint: false, pingWheel: false, pingVec: null, scoreboard: false, blueprint: false, settings: false,
  navX: 0, navY: 0, confirm: false, back: false,
};
const idle = { ...disconnected, connected: true };
const pressed = { pressed: true };

function controller(options) {
  const gp = { axes: [], buttons: [] };
  const { poll } = createGamepad({ getGamepads: () => [gp] }, options);
  return { gp, poll };
}

test('missing or blocked gamepad access returns neutral input', () => {
  for (const nav of [null, {}, { getGamepads() { throw new Error('blocked'); } }]) {
    assert.deepEqual(createGamepad(nav).poll(), disconnected);
  }
});

test('poll skips empty and disconnected slots and selects the first available pad', () => {
  const pads = [null, { connected: false, axes: [1] }, null];
  const { poll } = createGamepad({ getGamepads: () => pads });
  assert.deepEqual(poll(0), disconnected);
  pads.push({}, { connected: true, axes: [-1] });
  assert.deepEqual(poll(1), idle);
  pads[3] = null;
  assert.deepEqual(poll(2), { ...idle, active: true, mx: -1 });
});

test('movement uses a radial deadzone, smooth rescaling and unit diagonal speed', () => {
  const { gp, poll } = controller();
  for (const axes of [[-0.1, 0.1], [0, -0.18]]) {
    gp.axes = axes;
    assert.deepEqual(poll(0), idle);
  }
  gp.axes = [0.15, -0.15];
  const small = poll(1);
  assert.ok(small.mx > 0 && small.mx === -small.my);
  gp.axes = [0, -0.59];
  assert.ok(Math.abs(poll(2).my + 0.5) < 1e-9);
  gp.axes = [-1, 1];
  const { mx, my } = poll(3);
  assert.ok(mx < 0 && mx === -my);
  assert.ok(Math.abs(Math.hypot(mx, my) - 1) < 1e-9);
});

test('aim respects the radial deadzone and treats zero radians as active', () => {
  const { gp, poll } = controller();
  gp.axes = [0, 0, 0.15, -0.2];
  assert.deepEqual(poll(0), idle);
  gp.axes = [0, 0, 0.26, 0];
  assert.deepEqual(poll(1), { ...idle, active: true, aim: 0 });
  gp.axes = [0, 0, -0.2, -0.2];
  assert.equal(poll(2).aim, -3 * Math.PI / 4);
});

test('non-finite axes are ignored independently', () => {
  const { gp, poll } = controller();
  gp.axes = [NaN, Infinity, -Infinity, NaN];
  assert.deepEqual(poll(0), idle);
  gp.axes = [NaN, 1, -Infinity, -1];
  assert.deepEqual(poll(1), { ...idle, active: true, my: 1, aim: -Math.PI / 2 });
});

test('fire uses a strict analog threshold with a pressed fallback, and fire and use repeat', () => {
  const { gp, poll } = controller();
  gp.buttons[7] = { pressed: true, value: 0.35 };
  gp.buttons[2] = { value: 1 };
  assert.deepEqual(poll(0), idle);
  gp.buttons[7] = { pressed: false, value: 0.351 };
  gp.buttons[2] = pressed;
  const held = { ...idle, active: true, fire: true, use: true };
  assert.deepEqual(poll(1), held);
  assert.deepEqual(poll(3000), held);
  gp.buttons[7] = pressed;
  assert.deepEqual(poll(3001), held);
});

test('each one-shot fires only on a fresh press', () => {
  for (const [button, action, also] of [
    [4, 'q'], [5, 'r'], [9, 'pause'], [8, 'draft'], [3, 'draft'],
    [0, 'place', { confirm: true }], [1, 'cancel', { back: true }],
    [12, 'buildToggle', { navY: -1 }], [13, 'remove', { navY: 1 }],
    [10, 'sprint'], [17, 'blueprint'],
  ]) {
    const { gp, poll } = controller();
    const expected = { ...idle, active: true, [action]: true, ...also };
    gp.buttons[button] = pressed;
    assert.deepEqual(poll(0), expected);
    assert.deepEqual(poll(1), { ...idle, active: true });
    assert.deepEqual(poll(2500), idle);
    gp.buttons[button] = null;
    assert.deepEqual(poll(2501), idle);
    gp.buttons[button] = pressed;
    assert.deepEqual(poll(2502), expected);
  }
});

test('draft tracks both buttons independently when presses overlap', () => {
  const { gp, poll } = controller();
  gp.buttons[8] = gp.buttons[3] = pressed;
  assert.equal(poll(0).draft, true);
  assert.equal(poll(1).draft, false);
  gp.buttons[3] = null;
  assert.equal(poll(2).draft, false);
  gp.buttons[3] = pressed;
  assert.equal(poll(3).draft, true);
});

test('D-pad steps once per press and opposing directions cancel', () => {
  const { gp, poll } = controller();
  gp.buttons[14] = pressed;
  assert.deepEqual(poll(0), { ...idle, active: true, buildDelta: -1, navX: -1 });
  assert.equal(poll(1).buildDelta, 0);
  gp.buttons[14] = null;
  gp.buttons[15] = pressed;
  assert.equal(poll(2).buildDelta, 1);
  assert.equal(poll(3).buildDelta, 0);
  gp.buttons[14] = pressed;
  assert.equal(poll(4).buildDelta, 0);
  gp.buttons = [];
  poll(5);
  gp.buttons[14] = gp.buttons[15] = pressed;
  assert.equal(poll(6).buildDelta, 0);
  assert.equal(poll(7).buildDelta, 0);
});

test('activity expires exactly 2500 ms after the most recent input', () => {
  const { gp, poll } = controller();
  assert.equal(poll(0).active, false);
  gp.axes = [0.5];
  assert.equal(poll(20).active, true);
  gp.axes = [];
  gp.buttons[2] = pressed;
  assert.equal(poll(2000).active, true);
  gp.buttons = [];
  assert.equal(poll(4499).active, true);
  assert.equal(poll(4500).active, false);
});

test('disconnect clears activity and rearms button edges on reconnect', () => {
  const { gp, poll } = controller();
  gp.buttons[4] = pressed;
  assert.equal(poll(0).q, true);
  gp.connected = false;
  assert.deepEqual(poll(1), disconnected);
  gp.connected = true;
  assert.equal(poll(2).q, true);
  assert.equal(poll(3).q, false);
  gp.connected = false;
  assert.deepEqual(poll(4), disconnected);
  gp.connected = true;
  gp.buttons = [];
  assert.deepEqual(poll(5), idle);
});

test('LT sprints on a fresh pull, past the same threshold as the trigger', () => {
  const { gp, poll } = controller();
  gp.buttons[6] = { value: 0.35 };
  assert.equal(poll(0).sprint, false);
  gp.buttons[6] = { value: 0.36 };
  assert.equal(poll(1).sprint, true);
  assert.equal(poll(2).sprint, false, 'held: once');
  gp.buttons[6] = { value: 0 };
  poll(3);
  gp.buttons[6] = pressed;
  assert.equal(poll(4).sprint, true, 'a digital LT works too');
});

test('LT + D-pad down opens Settings in either order, and neither sprints again nor removes', () => {
  const lFirst = controller();
  lFirst.gp.buttons[6] = { value: 1 };
  lFirst.poll(0);
  lFirst.gp.buttons[13] = pressed;
  const chord = lFirst.poll(1);
  assert.deepEqual([chord.settings, chord.remove, chord.sprint, chord.navY], [true, false, false, 1]);
  assert.equal(lFirst.poll(2).settings, false, 'once per chord');
  const downFirst = controller();
  downFirst.gp.buttons[13] = pressed;
  const alone = downFirst.poll(0);
  assert.deepEqual([alone.remove, alone.settings], [true, false]);
  downFirst.gp.buttons[6] = { value: 1 };
  const late = downFirst.poll(1);
  assert.deepEqual([late.settings, late.sprint, late.remove], [true, false, false]);
});

test('LT + D-pad up opens blueprints in either order, and is neither Sprint nor Build mode', () => {
  const lFirst = controller();
  lFirst.gp.buttons[6] = { value: 1 };
  assert.equal(lFirst.poll(0).sprint, true);
  lFirst.gp.buttons[12] = pressed;
  const chord = lFirst.poll(1);
  assert.deepEqual([chord.blueprint, chord.buildToggle, chord.sprint], [true, false, false]);
  assert.equal(lFirst.poll(2).blueprint, false, 'once per chord');

  const upFirst = controller();
  upFirst.gp.buttons[12] = pressed;
  assert.equal(upFirst.poll(0).buildToggle, true);
  upFirst.gp.buttons[6] = { value: 1 };
  const late = upFirst.poll(1);
  assert.deepEqual([late.blueprint, late.sprint, late.buildToggle], [true, false, false]);

  const both = controller();
  both.gp.buttons[6] = { value: 1 };
  both.gp.buttons[12] = pressed;
  const same = both.poll(0);
  assert.deepEqual([same.blueprint, same.sprint, same.buildToggle], [true, false, false], 'pressed on the same frame');

  const custom = controller({ blueprintButton: 16, scoreboardButton: 8 });
  custom.gp.buttons[16] = pressed;
  assert.equal(custom.poll(0).blueprint, true, 'the button can be moved');
});

test('holding R3 opens the ping wheel: the right stick picks a slice and does not aim', () => {
  const { gp, poll } = controller();
  gp.buttons[11] = pressed;
  gp.axes = [0, 0, 0.1, 0.1];
  assert.deepEqual(poll(0), { ...idle, active: true, pingWheel: true, pingVec: { dx: 0, dy: 0 } });
  gp.axes = [0, 0, 0.6, -0.8];
  const r = poll(1);
  assert.deepEqual([r.pingWheel, r.pingVec, r.aim], [true, { dx: 0.6, dy: -0.8 }, null]);
  assert.equal(poll(2).pingWheel, true, 'held, not an edge');
  gp.buttons[11] = null;
  const after = poll(3);
  assert.deepEqual([after.pingWheel, after.pingVec, after.aim], [false, null, Math.atan2(-0.8, 0.6)]);
});

test('the scoreboard is held on Guide and leaves the draft button alone', () => {
  const { gp, poll } = controller();
  gp.buttons[16] = pressed;
  assert.deepEqual(poll(0), { ...idle, active: true, scoreboard: true });
  assert.equal(poll(1).scoreboard, true);
  gp.buttons[8] = pressed;
  const r = poll(2);
  assert.deepEqual([r.scoreboard, r.draft], [true, true]);
  const moved = controller({ scoreboardButton: 8 });
  moved.gp.buttons[8] = pressed;
  assert.deepEqual([moved.poll(0).scoreboard, moved.poll(1).scoreboard], [true, true]);
});

test('menu navigation steps once per press and opposite directions cancel', () => {
  const { gp, poll } = controller();
  gp.buttons[13] = pressed;
  assert.equal(poll(0).navY, 1);
  assert.equal(poll(1).navY, 0);
  gp.buttons[12] = pressed;
  assert.equal(poll(2).navY, 0, 'both held');
  gp.buttons = [];
  poll(3);
  gp.buttons[15] = pressed;
  assert.equal(poll(4).navX, 1);
});

test('a menu steps left and right through its items in order, and up and down to the nearest in the next row', () => {
  const box = (left, top, width = 40, height = 20) => ({ left, top, width, height });
  const rects = [box(0, 0), box(50, 0), box(100, 0), box(0, 30), box(90, 30, 60), box(0, 60, 150)]; // 0 1 2 / 3 4 / 5
  const walk = (from, ...steps) => steps.reduce((at, [dx, dy]) => menuStep(rects, at, dx, dy), from);
  assert.equal(walk(-1, [0, 1]), 0, 'the first press lands on the first item');
  assert.equal(walk(9, [1, 0]), 0, 'as does one from an item that is gone');
  assert.equal(walk(0, [-1, 0]), 0);
  assert.equal(walk(2, [1, 0]), 3, 'the end of a row goes on to the next, so nothing is out of reach');
  assert.equal(walk(5, [1, 0]), 5);
  assert.equal(walk(2, [0, 1]), 4);
  assert.equal(walk(0, [0, 1], [0, 1]), 5);
  assert.equal(walk(4, [0, -1]), 2);
  assert.equal(walk(1, [0, -1]), 1, 'the top row stays put');
  assert.equal(walk(5, [0, 1]), 5);
  assert.equal(menuStep([], 0, 0, 1), 0);
});

test('a disconnect also forgets a held LT', () => {
  const { gp, poll } = controller();
  gp.buttons[6] = pressed;
  assert.equal(poll(0).sprint, true);
  gp.connected = false;
  poll(1);
  gp.connected = true;
  assert.equal(poll(2).sprint, true);
});
