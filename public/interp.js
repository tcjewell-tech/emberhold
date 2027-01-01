// Blends two server snapshots so motion looks smooth between the 30 Hz updates.

const TELEPORT = 200; // further than this in one update means a respawn, not a walk: do not smear it across the map
const TELEPORT2 = TELEPORT * TELEPORT;
const indexes = new WeakMap();

function indexBy(list, key) {
  let map = indexes.get(list);
  if (!map) {
    map = new Map();
    for (const o of list) map.set(o[key], o);
    indexes.set(list, map);
  }
  return map;
}

function blend(prev, next, t, key) {
  if (!prev.length || !next.length) return next;
  const old = indexBy(prev, key);
  return next.map((n) => {
    const p = old.get(n[key]);
    if (!p) return n;
    const dx = n.x - p.x, dy = n.y - p.y;
    if (dx * dx + dy * dy > TELEPORT2) return n;
    const o = { ...n, x: p.x + dx * t, y: p.y + dy * t };
    if (n.aim !== undefined && p.aim !== undefined) o.aim = p.aim + Math.atan2(Math.sin(n.aim - p.aim), Math.cos(n.aim - p.aim)) * t; // the short way round
    return o;
  });
}

/** The newer snapshot, with heroes, AI enemies and shots placed t (0..1) of the way from the older one. */
export function interpolate(prev, next, t) {
  if (!prev || t >= 1) return next;
  t = Math.max(0, t);
  return {
    ...next,
    heroes: blend(prev.heroes, next.heroes, t, 'i'),
    enemies: blend(prev.enemies, next.enemies, t, 'id'),
    shots: blend(prev.shots, next.shots, t, 'id'),
  };
}
