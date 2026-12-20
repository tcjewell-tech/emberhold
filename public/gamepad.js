const MOVE_DEADZONE = 0.18;
const AIM_DEADZONE = 0.25;
const ACTIVE_MS = 2500;
const TRIGGER = 0.35;

function firstGamepad(nav) {
  try {
    return nav?.getGamepads?.()?.find(gp => gp && gp.connected !== false);
  } catch {
    // The browser can expose getGamepads but deny access to it.
    return null;
  }
}

function axis(value) {
  return Number.isFinite(value) ? value : 0;
}

function pulled(button) {
  return (button?.value ?? (button?.pressed ? 1 : 0)) > TRIGGER;
}

const NEUTRAL = {
  connected: false, active: false, mx: 0, my: 0, aim: null, fire: false, use: false,
  q: false, r: false, pause: false, draft: false, place: false, cancel: false,
  buildToggle: false, remove: false, buildDelta: 0,
  sprint: false, pingWheel: false, pingVec: null, scoreboard: false, blueprint: false,
  navX: 0, navY: 0, confirm: false, back: false,
};

/**
 * Poll the first connected standard controller once per frame.
 * options.scoreboardButton (default 16, Guide) is held for the scoreboard; options.blueprintButton
 * (default 17) opens blueprints, as does LT + D-pad up. The menu fields (navX, navY, confirm, back)
 * are rising edges read from the same buttons as the game's, for the caller to use while a sheet is open.
 */
export function createGamepad(nav = globalThis.navigator, options = {}) {
  const scoreboardButton = options.scoreboardButton ?? 16;
  const blueprintButton = options.blueprintButton ?? 17;
  const held = [];
  let lastActiveAt = -Infinity, ltHeld = false;

  function poll(now = performance.now()) {
    const gp = firstGamepad(nav);
    if (!gp) {
      held.length = 0;
      ltHeld = false;
      lastActiveAt = -Infinity;
      return { ...NEUTRAL };
    }

    const x = axis(gp.axes?.[0]), y = axis(gp.axes?.[1]);
    const mag = Math.hypot(x, y);
    const speed = Math.min(1, (mag - MOVE_DEADZONE) / (1 - MOVE_DEADZONE));
    const mx = speed > 0 ? x / mag * speed : 0;
    const my = speed > 0 ? y / mag * speed : 0;
    const rx = axis(gp.axes?.[2]), ry = axis(gp.axes?.[3]);
    const stick = Math.hypot(rx, ry) > AIM_DEADZONE;

    const fire = pulled(gp.buttons?.[7]);
    const use = gp.buttons?.[2]?.pressed === true;
    function rising(i) {
      const down = gp.buttons?.[i]?.pressed === true;
      const edge = down && !held[i];
      held[i] = down;
      return edge;
    }

    const q = rising(4), r = rising(5), pause = rising(9);
    // Sample both draft buttons even when the first one fires.
    const back = rising(8), yButton = rising(3);
    const draft = back || yButton;
    const place = rising(0), cancel = rising(1);
    const up = rising(12), remove = rising(13);
    const left = rising(14), right = rising(15);
    const buildDelta = held[14] && held[15] ? 0 : Number(right) - Number(left);

    // LT is Sprint, and the modifier for LT + D-pad up (blueprints), so pressing up while it is held is not Build mode.
    const lt = pulled(gp.buttons?.[6]), ltEdge = lt && !ltHeld;
    ltHeld = lt;
    const l3 = rising(10), blueButton = rising(blueprintButton);
    const sprint = l3 || (ltEdge && !held[12]);
    const blueprint = blueButton || (lt && up) || (ltEdge && held[12]);
    const buildToggle = up && !lt;

    const pingWheel = gp.buttons?.[11]?.pressed === true;
    const pingVec = pingWheel ? (stick ? { dx: rx, dy: ry } : { dx: 0, dy: 0 }) : null;
    const aim = stick && !pingWheel ? Math.atan2(ry, rx) : null; // the right stick picks a slice while the wheel is open
    const scoreboard = gp.buttons?.[scoreboardButton]?.pressed === true;

    const navX = buildDelta;
    const navY = held[12] && held[13] ? 0 : Number(remove) - Number(up);

    if (speed > 0 || aim !== null || fire || use || q || r || pause || draft ||
        place || cancel || up || remove || left || right || lt || l3 || blueButton || pingWheel || scoreboard) {
      lastActiveAt = now;
    }
    return {
      connected: true, active: now - lastActiveAt < ACTIVE_MS, mx, my, aim, fire, use,
      q, r, pause, draft, place, cancel, buildToggle, remove, buildDelta,
      sprint, pingWheel, pingVec, scoreboard, blueprint,
      navX, navY, confirm: place, back: cancel,
    };
  }

  return { poll };
}

/**
 * Focus for a grid of count items, cols to a row (Codex cards, Settings, Help, Blueprints, hero select).
 * move(dx, dy) steps within the grid and stops at its edges; apply(reading) takes a poll() result.
 */
export function createMenuNavigator({ count = 0, cols = 1 } = {}) {
  let index = 0;
  count = Math.max(0, count | 0);
  cols = Math.max(1, cols | 0);
  const clamp = () => (index = Math.max(0, Math.min(index, count - 1)));
  const nav = {
    get index() { return index; },
    move(dx, dy) {
      if (count <= 0) return (index = 0);
      const col = index % cols;
      if (dx) index += Math.max(-col, Math.min(cols - 1 - col, Math.sign(dx))); // no wrapping onto the next row
      if (dy) {
        const to = index + Math.sign(dy) * cols;
        if (to >= 0 && to < count) index = to;
        else if (dy > 0 && Math.floor(index / cols) < Math.floor((count - 1) / cols)) index = count - 1; // onto a short last row
      }
      return clamp();
    },
    set(i) {
      index = Number.isInteger(i) ? i : 0;
      return count > 0 ? clamp() : (index = 0);
    },
    resize(n, c = cols) {
      count = Math.max(0, n | 0);
      cols = Math.max(1, c | 0);
      return count > 0 ? clamp() : (index = 0);
    },
    apply(reading) {
      if (reading?.navX || reading?.navY) nav.move(reading.navX, reading.navY);
      return { index, confirm: reading?.confirm === true, back: reading?.back === true };
    },
  };
  return nav;
}
