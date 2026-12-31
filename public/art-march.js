// The Cradle March's pixel art, drawn in code like the rest: the chain track, the Mooring Anchors and the Cradle with the one
// Ember burning in it. art.js hands over its colours and primitives once (bindMarchArt) and spreads createMarchArt's painters
// into its own, as it does with art-thaw.js.
import { TEAMS } from './sim.js';
import { MARCH, trackPoint } from './march.js';

let INK, STEEL, GOLD, ALARM, GOOD, HOT, WHITE, PX, lit, hash;
/** art.js hands over its colours and drawing primitives as it loads. Nothing here may run before this. */
export function bindMarchArt(kit) {
  ({ INK, STEEL, GOLD, ALARM, GOOD, HOT, WHITE, PX, lit, hash } = kit);
}

const IRON = '#4b536e', PLATE = '#5c6f8f', SHEEN = '#c3ccdb', SLAG = '#3a3140', CINDER = '#5a4a4c', AMBER = '#ffb03a', PALE = '#fff4b8';
const LINK = 9; // art pixels from one link of the track's chain to the next

/** The March's painters for one canvas. Positions are art pixels on it. */
export function createMarchArt({ g, S, ring, meter, shadow, glow, pip }) {
  const alpha = (a, paint) => { g.globalAlpha = a; paint(); g.globalAlpha = 1; };
  /** One link of heavy chain, lying flat (every other one) or on its edge. */
  const link = (x, y, flat, col) => {
    if (flat) { S.R(x - 3, y - 2, 7, 5, INK); S.R(x - 2, y - 1, 5, 3, col); S.R(x - 1, y, 3, 1, INK); S.R(x - 2, y - 1, 5, 1, lit(col, 0.35)); }
    else { S.R(x - 2, y - 1, 5, 3, INK); S.R(x - 1, y, 3, 1, lit(col, -0.2)); }
  };
  /** A light chain from (x0, y0) to (x1, y1), hanging `sag` art pixels down in its middle. */
  const chain = (x0, y0, x1, y1, sag, col = STEEL) => {
    const n = Math.max(2, Math.round(Math.hypot(x1 - x0, y1 - y0) / 3));
    for (let k = 0; k <= n; k++) {
      const u = k / n, x = x0 + (x1 - x0) * u, y = y0 + (y1 - y0) * u + sag * 4 * u * (1 - u);
      S.R(x - 1, y - 1, 3, 3, INK); S.R(x, y, k % 2 ? 1 : 2, 1, k % 2 ? SHEEN : col);
    }
  };
  /** Tongues of the Ember's fire, w wide and h tall, the foot at (x, y). */
  const flame = (x, y, w, h, col, f) => { for (let j = 0; j < h; j++) { const u = j / h, ww = Math.max(1, Math.round(w * (1 - u ** 1.5))); S.R(x - ww / 2 + Math.sin(f + u * 4) * u * 3, y - j, ww, 1, col); } };

  return {
    /**
     * A leg of the track, flat on the ground: a bed of slag with a chain down it, from mid-arena to a team's Hearthstone.
     * along: how far out the Cradle stands on this leg (0 when it stands on another); the chain is hot behind it.
     * X and Y turn world units into art pixels, and (w, h) is the canvas, so only what is on it is drawn.
     */
    marchTrack(team, along, X, Y, w, h, t = 0) {
      const a = trackPoint(team, 0), b = trackPoint(team, MARCH.leg), len = Math.hypot(b.x - a.x, b.y - a.y) * PX, n = Math.floor(len / LINK);
      const x0 = X(a.x), y0 = Y(a.y), dx = (b.x - a.x) * PX, dy = (b.y - a.y) * PX;
      for (let k = 2; k < n - 3; k++) { // it stops short of the bowl
        const u = k / n, x = Math.round(x0 + dx * u), y = Math.round(y0 + dy * u);
        if (x < -12 || y < -12 || x > w + 12 || y > h + 12) continue;
        alpha(0.5, () => { S.E(x, y + 1, 8 + hash(k, team) * 3, 5 + hash(team, k) * 2, SLAG); });
        alpha(0.6, () => { S.R(x - 9 + hash(k, 3) * 4, y - 3 + hash(k, 5) * 7, 2, 1, CINDER); S.R(x + 5 + hash(k, 7) * 4, y - 3 + hash(k, 9) * 7, 2, 1, CINDER); });
        const hot = u * MARCH.leg < along;
        link(x, y, k % 2 === 0, hot ? (Math.floor(t / 200 + k) % 5 ? HOT : AMBER) : IRON);
      }
    },
    /** A Mooring Anchor: two iron posts beside the track with a ring bolt between them, lit in its team's colour once the Cradle has passed. (px, py) is the track's way across, a unit vector. */
    marchAnchor(team, x, y, px, py, open, t = 0) {
      const T = TEAMS[team].color;
      if (open) alpha(0.5, () => ring(x, y, MARCH.anchorReach * PX, T, { gap: 6, a0: t / 4000 }));
      for (const side of [-1, 1]) {
        const ax = Math.round(x + px * 17 * side), ay = Math.round(y + py * 13 * side);
        shadow(ax, ay + 2, 8);
        S.E(ax, ay + 1, 6, 3, INK); S.E(ax, ay, 5, 2.5, PLATE);
        S.R(ax - 3, ay - 12, 7, 13, INK); S.R(ax - 2, ay - 11, 5, 11, IRON); S.R(ax - 2, ay - 11, 1, 11, SHEEN);
        S.R(ax - 5, ay - 14, 11, 4, INK); S.R(ax - 4, ay - 13, 9, 2, PLATE); S.R(ax - 4, ay - 13, 9, 1, SHEEN); // the horns a chain is made fast to
        S.R(ax - 2, ay - 8, 5, 3, INK); S.R(ax - 1, ay - 7, 3, 1, open ? T : '#343b55');
        if (open) { glow(ax, ay - 7, 12, T, 0.4); flame(ax, ay - 14, 4, 6, T, t / 110 + side); }
      }
    },
    /** The ring heroes haul from, flat on the ground: in the colour of the team hauling, gold while nobody is, steel while the chains are down. */
    marchRing(M, x, y, t = 0) {
      const col = M.locked ? STEEL : TEAMS[M.haul]?.color ?? GOLD, on = M.haul >= 0;
      if (on) alpha(0.1, () => S.E(x, y, MARCH.ring * PX, MARCH.ring * PX, col));
      alpha(M.locked ? 0.35 : 0.85, () => ring(x, y, MARCH.ring * PX, col, { gap: on ? 2 : 4, a0: on ? t / 1500 : 0, thick: on ? 2 : 1 }));
    },
    /**
     * The Cradle: the one Ember in a heavy iron frame on runners. M is the snapshot's `march`. haulers: the art pixels of
     * the heroes hauling it, each with a taut chain. With nobody at them the chains hang; at night they are staked down.
     */
    marchCradle(M, x, y, haulers, t = 0) {
      const frac = M.hp / M.max, f = t / 110, size = 0.55 + 0.45 * frac;
      shadow(x, y + 7, 32);
      if (M.locked) for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { // chains down: each corner made fast to a stake
        const ex = x + sx * 38, ey = y + 2 + sy * 17;
        chain(x + sx * 18, y - 2 + sy * 5, ex, ey, 5);
        S.R(ex - 2, ey - 6, 5, 8, INK); S.R(ex - 1, ey - 5, 3, 6, IRON); S.R(ex - 1, ey - 5, 3, 1, SHEEN);
      }
      glow(x, y - 14, 62, HOT, 0.34 + 0.05 * Math.sin(t / 240));
      for (const sy of [5, 9]) { S.R(x - 26, y + sy - 1, 52, 4, INK); S.R(x - 25, y + sy, 50, 2, sy > 5 ? IRON : lit(IRON, -0.3)); S.R(x - 25, y + sy, 50, 1, PLATE); } // two runners, turned up at the ends
      for (const s of [-1, 1]) { S.R(x + s * 26 - 2, y + 2, 5, 8, INK); S.R(x + s * 26 - 1, y + 3, 3, 6, PLATE); }
      for (const [bx, up] of [[-17, 26], [17, 26]]) { S.R(x + bx - 3, y - up, 7, up + 5, INK); S.R(x + bx - 2, y - up + 1, 5, up + 3, lit(IRON, -0.25)); } // the far posts
      S.E(x, y - 3, 23, 9, INK); S.E(x, y - 3, 22, 8, IRON); S.E(x, y - 5, 21, 7, PLATE); S.E(x, y - 5, 17, 5, '#2b1a1c');
      for (let c = 0; c < 11; c++) S.R(x - 14 + c * 2.6, y - 7 + hash(c, 3) * 4, 2, 1, hash(c, Math.floor(f) + 9) < 0.5 ? HOT : AMBER);
      flame(x, y - 3, 28 * size, 46 * size + (Math.floor(f) % 3), lit(HOT, -0.35), f); flame(x, y - 3, 22 * size, 37 * size, HOT, f + 1.3); flame(x, y - 3, 14 * size, 27 * size, AMBER, f + 2.1); flame(x, y - 3, 6 * size, 15 * size, PALE, f + 0.4);
      for (let c = 0; c < 6; c++) { const u = ((Math.floor(f) + c * 5) % 18) / 18; S.R(x - 11 + hash(c, 2) * 22 + Math.sin(u * 6 + c) * 3, y - 32 * size - u * 28, 1, 1, u < 0.5 ? GOLD : HOT); }
      S.R(x - 24, y - 2, 48, 7, INK); S.R(x - 23, y - 1, 46, 5, IRON); S.R(x - 23, y - 1, 46, 1, SHEEN); S.R(x - 23, y + 3, 46, 1, lit(IRON, -0.35)); // the near rail, riveted
      for (let k = -20; k <= 20; k += 8) S.R(x + k, y + 1, 2, 1, WHITE);
      for (const bx of [-22, 22]) { S.R(x + bx - 3, y - 24, 7, 30, INK); S.R(x + bx - 2, y - 23, 5, 28, PLATE); S.R(x + bx - 2, y - 23, 1, 28, SHEEN); S.R(x + bx - 4, y - 27, 9, 5, INK); S.R(x + bx - 3, y - 26, 7, 3, IRON); S.R(x + bx - 3, y - 26, 7, 1, SHEEN); } // the near posts, capped
      if (!M.locked && !haulers.length) for (const s of [-1, 1]) chain(x + s * 22, y - 20, x + s * 31, y + 9, 3);
      for (const p of haulers) chain(x + (p.x < x ? -22 : 22), y - 17, p.x, p.y - 9, 1, TEAMS[M.haul].color); // taut, from the near posts
      if (frac < 0.35 && Math.floor(t / 160) % 2) alpha(0.35, () => S.E(x, y - 6, 24, 14, ALARM)); // near breaking: it flashes red
      if (M.leg >= 0) pip(M.leg, x - 31, y + 18);
      meter(x - 24, y + 17, 48, frac, frac > 0.6 ? GOOD : frac > 0.3 ? GOLD : ALARM, 3);
    },
  };
}
