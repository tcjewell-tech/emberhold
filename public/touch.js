// Touch controls: a stick appears under the thumb and moves the hero. Aiming, firing and
// scavenging are automatic on touch (see client.js), so a phone player's hands are free to
// move and build. Touch still only produces the same input a keyboard and mouse do, so the
// rules never know which a player is using.
//
// The gestures beyond the stick (a long press for the ping wheel, a long press in build mode
// to stamp a Blueprint, a press-and-hold on a button) are small state machines with no DOM in
// them, so Node can test them; createTouch and bindTouchButton only wire them to events.

export const PING_HOLD_MS = 450; // how long a finger rests before a press becomes a hold
const SLOP = 12; // px a resting finger may wander and still be resting

/** A thumb dragged (dx, dy) from where it landed: a unit direction, and how far (0 to 1). Small drags count as nothing. */
export function stickVector(dx, dy, radius = 50, dead = 0.18) {
  const d = Math.hypot(dx, dy), mag = Math.min(1, d / radius);
  return mag < dead || d === 0 ? { x: 0, y: 0, mag: 0 } : { x: dx / d, y: dy / d, mag };
}

/**
 * The radial ping wheel. pingStart(x, y) opens it where the finger is, pingMove(x, y) reports the drag from there as
 * { dx, dy }, and pingEnd() closes it with { dx, dy, cancelled }: cancelled when the finger came back inside
 * `deadzone` px of the centre, or when cancel() closed it. press/drag/release/tick are the long press that opens it:
 * a finger that rests `holdMs` without wandering more than `slop` px. t is any clock in ms.
 */
export function createRadialTouchController({ holdMs = PING_HOLD_MS, slop = SLOP, deadzone = 24, onStart, onMove, onEnd } = {}) {
  let origin = null, last = null, press = null;
  const vec = () => ({ dx: last.x - origin.x, dy: last.y - origin.y });
  const api = {
    get active() { return origin !== null; },
    get pending() { return press !== null; },
    pingStart(x, y) {
      if (origin) api.pingEnd(true);
      press = null;
      origin = { x, y };
      last = { x, y };
      onStart?.({ x, y });
    },
    pingMove(x, y) {
      if (!origin) return null;
      last = { x, y };
      const v = vec();
      onMove?.(v);
      return v;
    },
    pingEnd(cancel = false) {
      if (!origin) return null;
      const v = vec(), out = { ...v, cancelled: cancel || Math.hypot(v.dx, v.dy) < deadzone };
      origin = last = null;
      onEnd?.(out);
      return out;
    },
    cancel() {
      press = null;
      return api.pingEnd(true);
    },
    press(x, y, t) { press = { x, y, t }; },
    /** The finger moved: drags an open wheel, or gives up a long press that wandered. */
    drag(x, y, t) {
      if (origin) return api.pingMove(x, y);
      if (press && Math.hypot(x - press.x, y - press.y) > slop) press = null;
      else api.tick(t);
      return null;
    },
    /** The finger lifted: closes an open wheel (its result), or drops a press too short to open one (null). */
    release() {
      press = null;
      return api.pingEnd();
    },
    /** Opens the wheel once a press has rested long enough. Returns whether it opened. */
    tick(t) {
      if (!press || t - press.t < holdMs) return false;
      api.pingStart(press.x, press.y);
      return true;
    },
  };
  return api;
}

/**
 * A button's tap and hold, as a state machine: down() when the finger lands, hold() when it has rested holdMs (a
 * timer's job), up() when it lifts, cancel() when the browser takes it away. A press that was held calls onHold once
 * and never onTap; one lifted sooner calls onTap. A cancelled press calls neither.
 */
export function createTapHoldMachine({ onTap, onHold } = {}) {
  let state = 'idle'; // idle, down, held
  return {
    get state() { return state; },
    down() { state = 'down'; },
    hold() {
      if (state !== 'down') return false;
      state = 'held';
      onHold?.();
      return true;
    },
    up() {
      const tapped = state === 'down';
      state = 'idle';
      if (tapped) onTap?.();
      return tapped;
    },
    cancel() { state = 'idle'; },
  };
}

/**
 * Binds a tap and a hold to an element's touches. Without onHold a press is always a tap, at once on lift.
 * Returns a function that unbinds it.
 */
export function bindTouchButton(el, { onTap, onHold, holdMs = PING_HOLD_MS } = {}) {
  const m = createTapHoldMachine({ onTap, onHold });
  let timer = null;
  const stop = () => { clearTimeout(timer); timer = null; };
  const start = (e) => {
    e.preventDefault?.();
    m.down();
    stop();
    if (onHold) timer = setTimeout(() => { timer = null; m.hold(); }, holdMs);
  };
  const up = (e) => { e.preventDefault?.(); stop(); m.up(); };
  const cancel = () => { stop(); m.cancel(); };
  el.addEventListener('touchstart', start, { passive: false });
  el.addEventListener('touchend', up);
  el.addEventListener('touchcancel', cancel);
  return () => {
    cancel();
    el.removeEventListener('touchstart', start);
    el.removeEventListener('touchend', up);
    el.removeEventListener('touchcancel', cancel);
  };
}

/**
 * Listens for touches on the canvas. The first finger down is the move stick. While
 * building() is true, any other finger points at a build cell: point(x, y, down).
 * Returns live state: used (any touch seen) and move {x, y, mag}.
 *
 * Options beyond those two, all optional: radius and deadzone (the stick's, as stickVector takes them); pingHoldMs;
 * onPingStart(x, y), onPingMove({ dx, dy }) and onPingEnd({ dx, dy, cancelled }), the ping wheel opened by a long press
 * of a finger that is neither the stick nor building, while pingWheelActive (a boolean or a function; on by default when
 * onPingStart is given); onBlueprintStamp(x, y), a long press of the building finger; onScoreboard(), three fingers down.
 * buildAt(x, y) and onBuildStart(x, y): a finger held where buildAt says (on our own hero) opens the build wheel there,
 * steered and closed through onPingMove and onPingEnd. Such a finger never builds; with no stick held it is the stick
 * until the wheel opens, so a thumb that lands on the hero and drags still walks.
 */
export function createTouch(canvas, {
  building, point, radius = 50, deadzone = 0.18, pingHoldMs = PING_HOLD_MS,
  onPingStart, onPingMove, onPingEnd, onScoreboard, onBlueprintStamp, pingWheelActive, buildAt, onBuildStart,
}) {
  const state = { used: false, move: { x: 0, y: 0, mag: 0 } };
  let stick = null, pointer = null, pinger = null; // { id, x0, y0 } and two finger ids
  let pingTimer = null, stampTimer = null, stampAt = null, opener = null; // opener: which wheel the pinger's hold opens
  const wheelOn = () => !!onPingStart && (typeof pingWheelActive === 'function' ? pingWheelActive() : pingWheelActive ?? true);
  const wheel = createRadialTouchController({
    holdMs: pingHoldMs,
    onStart: ({ x, y }) => {
      if (stick && stick.id === pinger) { // it steers the wheel now, not the hero
        state.move = { x: 0, y: 0, mag: 0 };
        show();
      }
      opener?.(x, y);
    },
    onMove: (v) => onPingMove?.(v),
    onEnd: (v) => onPingEnd?.(v),
  });
  const clock = () => performance.now();
  const el = document.getElementById('stick');
  const show = (dx = 0, dy = 0) => {
    el.hidden = !stick;
    if (!stick) return;
    const k = Math.min(1, radius / (Math.hypot(dx, dy) || 1));
    el.style.left = `${stick.x0}px`;
    el.style.top = `${stick.y0}px`;
    el.firstElementChild.style.transform = `translate(${dx * k}px, ${dy * k}px)`;
  };
  let pointerDeferred = false, pointerStamped = false;
  const stopStamp = () => { clearTimeout(stampTimer); stampTimer = stampAt = null; };
  const stopPing = () => { clearTimeout(pingTimer); pingTimer = null; };
  const hold = (t, open) => {
    pinger = t.identifier;
    opener = open;
    wheel.press(t.clientX, t.clientY, clock());
    pingTimer = setTimeout(() => { pingTimer = null; wheel.tick(Infinity); }, pingHoldMs); // the timer firing is the hold
  };
  canvas.addEventListener('touchstart', (e) => {
    e.preventDefault(); // also stops the browser inventing mouse clicks from taps
    state.used = true;
    document.body.classList.add('touch');
    if (e.touches.length === 3) {
      onScoreboard?.();
      return;
    }
    for (const t of e.changedTouches) {
      if (pinger === null && onBuildStart && buildAt?.(t.clientX, t.clientY)) {
        if (!stick) {
          stick = { id: t.identifier, x0: t.clientX, y0: t.clientY };
          show();
        }
        hold(t, onBuildStart);
      } else if (building() && pointer === null && (stick || t.clientX > innerWidth / 2)) {
        // In build mode a tap builds. With no stick held, a touch on the left half still starts the stick, so you can walk.
        pointer = t.identifier;
        pointerStamped = false;
        if (onBlueprintStamp) {
          pointerDeferred = true;
          stampAt = { x: t.clientX, y: t.clientY };
          stampTimer = setTimeout(() => {
            const { x, y } = stampAt;
            stopStamp();
            pointerDeferred = false;
            if (onBlueprintStamp(x, y) === false) point(x, y, true); // nothing to stamp: an ordinary press, begun late
            else pointerStamped = true;
          }, pingHoldMs);
        } else {
          pointerDeferred = false;
          point(t.clientX, t.clientY, true);
        }
      } else if (!stick) {
        stick = { id: t.identifier, x0: t.clientX, y0: t.clientY };
        show();
      } else if (pinger === null && !building() && wheelOn()) {
        hold(t, onPingStart);
      }
    }
  }, { passive: false });
  canvas.addEventListener('touchmove', (e) => {
    e.preventDefault();
    for (const t of e.changedTouches) {
      if (t.identifier === pointer) {
        if (pointerStamped) continue;
        if (stampAt && Math.hypot(t.clientX - stampAt.x, t.clientY - stampAt.y) > SLOP) {
          const start = stampAt;
          stopStamp();
          if (pointerDeferred) {
            pointerDeferred = false;
            point(start.x, start.y, true);
          }
        }
        if (!pointerDeferred) point(t.clientX, t.clientY, true);
        continue;
      }
      if (t.identifier === pinger) {
        wheel.drag(t.clientX, t.clientY, clock());
        if (!wheel.pending) stopPing();
        if (wheel.active) continue;
        if (!wheel.pending && t.identifier === stick?.id) pinger = null; // it wandered off the hero: only a stick now
      }
      if (t.identifier === stick?.id) {
        const dx = t.clientX - stick.x0, dy = t.clientY - stick.y0;
        state.move = stickVector(dx, dy, radius, deadzone);
        show(dx, dy);
      }
    }
  }, { passive: false });
  const end = (e) => {
    const cancelled = e.type === 'touchcancel';
    for (const t of e.changedTouches) {
      if (t.identifier === pointer) {
        const deferred = pointerDeferred, stamped = pointerStamped, start = stampAt;
        pointer = null;
        pointerDeferred = false;
        pointerStamped = false;
        stopStamp();
        if (stamped) continue;
        if (deferred && !cancelled && start) point(start.x, start.y, true);
        point(t.clientX, t.clientY, false);
        continue;
      }
      if (t.identifier === pinger) {
        pinger = null;
        stopPing();
        if (cancelled) wheel.cancel();
        else wheel.release();
      }
      if (t.identifier === stick?.id) {
        stick = null;
        state.move = { x: 0, y: 0, mag: 0 };
        show();
      }
    }
  };
  canvas.addEventListener('touchend', end);
  canvas.addEventListener('touchcancel', end);
  return state;
}
