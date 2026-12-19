const MOVE_DEADZONE = 0.18;
const AIM_DEADZONE = 0.25;
const ACTIVE_MS = 2500;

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

/** Poll the first connected standard controller once per frame. */
export function createGamepad(nav = globalThis.navigator) {
  const held = [];
  let lastActiveAt = -Infinity;

  function poll(now = performance.now()) {
    const gp = firstGamepad(nav);
    if (!gp) {
      held.length = 0;
      lastActiveAt = -Infinity;
      return {
        connected: false, active: false, mx: 0, my: 0, aim: null, fire: false, use: false,
        q: false, r: false, pause: false, draft: false, place: false, cancel: false,
        buildToggle: false, remove: false, buildDelta: 0,
      };
    }

    const x = axis(gp.axes?.[0]), y = axis(gp.axes?.[1]);
    const mag = Math.hypot(x, y);
    const speed = Math.min(1, (mag - MOVE_DEADZONE) / (1 - MOVE_DEADZONE));
    const mx = speed > 0 ? x / mag * speed : 0;
    const my = speed > 0 ? y / mag * speed : 0;
    const rx = axis(gp.axes?.[2]), ry = axis(gp.axes?.[3]);
    const aim = Math.hypot(rx, ry) > AIM_DEADZONE ? Math.atan2(ry, rx) : null;

    const trigger = gp.buttons?.[7];
    const fire = (trigger?.value ?? (trigger?.pressed ? 1 : 0)) > 0.35;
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
    const buildToggle = rising(12), remove = rising(13);
    const left = rising(14), right = rising(15);
    const buildDelta = held[14] && held[15] ? 0 : Number(right) - Number(left);

    if (speed > 0 || aim !== null || fire || use || q || r || pause || draft ||
        place || cancel || buildToggle || remove || left || right) {
      lastActiveAt = now;
    }
    return {
      connected: true, active: now - lastActiveAt < ACTIVE_MS, mx, my, aim, fire, use,
      q, r, pause, draft, place, cancel, buildToggle, remove, buildDelta,
    };
  }

  return { poll };
}
