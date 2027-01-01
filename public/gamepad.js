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
  sprint: false, pingWheel: false, pingVec: null, scoreboard: false, blueprint: false, settings: false,
  navX: 0, navY: 0, confirm: false, back: false,
};

/**
 * Poll the first connected standard controller once per frame.
 * options.scoreboardButton (default 16, Guide) is held for the scoreboard; options.blueprintButton
 * (default 17) opens blueprints, as does LT + D-pad up; LT + D-pad down opens Settings. The menu fields (navX, navY, confirm, back)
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
    const up = rising(12), down = rising(13);
    const left = rising(14), right = rising(15);
    const buildDelta = held[14] && held[15] ? 0 : Number(right) - Number(left);

    // LT is Sprint, and the modifier for LT + D-pad up (blueprints) and down (Settings), so those are not Build mode and Remove while it is held.
    const lt = pulled(gp.buttons?.[6]), ltEdge = lt && !ltHeld;
    ltHeld = lt;
    const l3 = rising(10), blueButton = rising(blueprintButton);
    const sprint = l3 || (ltEdge && !held[12] && !held[13]);
    const blueprint = blueButton || (lt && up) || (ltEdge && held[12]);
    const buildToggle = up && !lt, remove = down && !lt;
    const settings = (lt && down) || (ltEdge && held[13]);

    const pingWheel = gp.buttons?.[11]?.pressed === true;
    const pingVec = pingWheel ? (stick ? { dx: rx, dy: ry } : { dx: 0, dy: 0 }) : null;
    const aim = stick && !pingWheel ? Math.atan2(ry, rx) : null; // the right stick picks a slice while the wheel is open
    const scoreboard = gp.buttons?.[scoreboardButton]?.pressed === true;

    const navX = buildDelta;
    const navY = held[12] && held[13] ? 0 : Number(down) - Number(up);

    if (speed > 0 || aim !== null || fire || use || q || r || pause || draft ||
        place || cancel || up || down || left || right || lt || l3 || blueButton || pingWheel || scoreboard) {
      lastActiveAt = now;
    }
    return {
      connected: true, active: now - lastActiveAt < ACTIVE_MS, mx, my, aim, fire, use,
      q, r, pause, draft, place, cancel, buildToggle, remove, buildDelta,
      sprint, pingWheel, pingVec, scoreboard, blueprint, settings,
      navX, navY, confirm: place, back: cancel,
    };
  }

  return { poll };
}

/**
 * Where a D-pad press takes the focus. rects: each item's box on the screen, in page order; from: the item it is on
 * (-1 for none yet, which goes to the first). Left and right take the item before or after, so every item can be reached;
 * up and down take the nearest item in the nearest row that way, and stay put at the edge.
 */
export function menuStep(rects, from, dx, dy) {
  if (from < 0 || from >= rects.length) return 0;
  if (dx) return Math.max(0, Math.min(from + Math.sign(dx), rects.length - 1));
  const mid = (r) => [r.left + r.width / 2, r.top + r.height / 2], [x, y] = mid(rects[from]), dir = Math.sign(dy);
  let best = from, least = Infinity;
  rects.forEach((r, i) => {
    const [cx, cy] = mid(r), down = (cy - y) * dir;
    if (down <= rects[from].height / 2) return; // the same row, or the other way
    const far = down * 4 + Math.abs(cx - x); // a row counts for more than a column
    if (far < least) [best, least] = [i, far];
  });
  return best;
}
