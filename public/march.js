// The Cradle March: one whole Ember rides a chain cradle, and the teams haul it home. This file holds the mode's numbers,
// its track, its step and its outcome. sim.js calls it only while a state has s.march. The two files import each other, so
// nothing here reads sim.js while it loads.

import { ARENA, TEAMS, TEAM_SIZE, addFx, contestants, dist2, nearest, post, spawnRing } from './sim.js';

export const MARCH = {
  leg: 1100, // how long every leg counts as. Azure's and Jade's Hearthstones stand 1% further out than Amber's, and nobody pays for it
  ring: 170, // a living hero this close to the Cradle hauls it
  pace: [0, 2.4, 3.9, 5.1], escortPace: [0, 1.6, 2.5, 3.3], // units a second for one hauler, two, and three or more
  anchors: [220, 440, 660, 880], // how far along each leg its Mooring Anchors stand
  anchorReach: 200, // how far round an open Anchor its team may build
  clear: 60, // no structure goes up closer to the Cradle than this
  fortify: 360, // this close to the Cradle anyone may build, a rival's Hearthstone near or not
  hp: 10000, escortHp: 4000,
  broken: 0.5, // the share of its health a broken Cradle is thrown back to mid-arena with
  mend: 0.35, // the share of its health the dawn gives back
  tide: { size: 0.7, power: 1, escort: 3.5 }, // three teams' Tides come at one Cradle, so there are fewer AI enemies in each; how many times as strong every one is, there and in an escort
  lastNight: 8, // the dawn after it ends a versus match
  ash: { at: 14, count: 3, perNight: 0.5, max: 6, dist: 420 }, // the Ash squad of an escort's day, from the second on: seconds into the day, how many, how far off
};

/** The Ember a team's heroes keep and its AI enemies want: the Cradle in a March, else the one on its Hearthstone. The one test of it. */
export const emberOf = (s, team) => s.march ?? s.teams[team].ember;

/** How many times as tough, and as hard-hitting, an AI enemy is in a March. */
export const marchTide = (s) => (s.citadel ? MARCH.tide.escort : MARCH.tide.power);

/** A point of a leg: 0 is mid-arena, MARCH.leg the team's Hearthstone. A straight line, which the Ruin's bridges keep clear of pillars. */
export function trackPoint(team, along) {
  const T = TEAMS[team] ?? ARENA, u = along / MARCH.leg;
  return { x: ARENA.x + (T.x - ARENA.x) * u, y: ARENA.y + (T.y - ARENA.y) * u };
}

/** leg: whose leg it stands on (-1: dead centre), along: how far out. haul: the team hauling it now (-1: nobody). locked: its chains are down for the night. */
export function createMarch(escort = false) {
  const hp = escort ? MARCH.escortHp : MARCH.hp;
  return { x: ARENA.x, y: ARENA.y, hp, max: hp, shield: undefined, leg: -1, along: 0, haul: -1, locked: false };
}

const place = (M, leg, along) => Object.assign(M, { leg: along > 0 ? leg : -1, along, ...trackPoint(leg, along) });

/** The Mooring Anchors the Cradle has passed on this team's leg: their team may build round each. */
export const openAnchors = (s, team) =>
  s.march?.leg === team ? MARCH.anchors.filter((a) => a <= s.march.along).map((a) => trackPoint(team, a)) : [];

export const anchorReach = (s, team, x, y) => openAnchors(s, team).some((p) => dist2(p.x, p.y, x, y) <= MARCH.anchorReach ** 2);
export const nearCradle = (s, x, y, r) => s.march !== undefined && dist2(s.march.x, s.march.y, x, y) < r * r;

/** Haul the Cradle d units towards a team's Hearthstone: off a rival's leg first, then out along its own. */
export function haul(s, team, d) {
  const M = s.march, open = openAnchors(s, team).length;
  if (M.leg === team || M.leg < 0) place(M, team, Math.min(MARCH.leg, M.along + d));
  else if (M.along > d) place(M, M.leg, M.along - d);
  else place(M, team, d - M.along);
  const now = openAnchors(s, team);
  if (now.length > open) addFx(s, 'anchor', now.at(-1).x, now.at(-1).y, MARCH.anchorReach, team);
}

export function marchStep(s, dt) {
  const M = s.march;
  if (s.phase !== 'day') return;
  const elapsed = s.dayLength - s.timer, A = MARCH.ash;
  if (s.citadel && s.wave >= 1 && elapsed >= A.at && elapsed - dt < A.at) {
    spawnRing(s, M, 0, 'spitter', Math.min(A.max, Math.floor(A.count + (s.wave - 1) * A.perNight)), A.dist);
  }
  const { n, lead } = contestants(s, M, MARCH.ring);
  // By day only an escort has AI enemies after the Cradle: Ash in the ring counts against the haulers.
  const ash = s.citadel ? s.enemies.filter((e) => !e.dead && dist2(e.x, e.y, M.x, M.y) <= MARCH.ring ** 2).length : 0;
  M.haul = lead >= 0 && n[lead] > ash ? lead : -1;
  if (M.haul >= 0) haul(s, M.haul, (s.citadel ? MARCH.escortPace : MARCH.pace)[Math.min(n[lead], 3)] * dt);
}

export function marchDusk(s) {
  Object.assign(s.march, { haul: -1, locked: true });
  addFx(s, 'cradle_lock', s.march.x, s.march.y, 90, -1);
}

export function marchDawn(s) {
  const M = s.march;
  M.locked = false;
  M.hp = Math.min(M.max, M.hp + M.max * MARCH.mend);
}

/** Only AI enemies hurt the Cradle, and only while it is chained down for the night. */
export function hurtCradle(s, dmg) {
  const M = s.march;
  if (!M.locked || M.hp <= 0) return;
  M.hp = Math.max(0, M.hp - dmg);
  if (M.hp > 0) return;
  addFx(s, 'cradle_break', M.x, M.y, 200, -1);
  if (s.citadel) return; // an escort ends here (marchEnd)
  place(M, 0, 0);
  M.hp = M.max * MARCH.broken;
}

/** null while the March goes on, else { winner, how }: 'home', 'nights' or 'broken'. A winner of -1 is a draw, or an escort lost. */
export function marchEnd(s) {
  const M = s.march;
  if (M.along >= MARCH.leg) return { winner: M.leg, how: 'home' };
  if (s.citadel) return M.hp <= 0 ? { winner: -1, how: 'broken' } : null;
  return s.phase !== 'night' && s.wave >= MARCH.lastNight ? { winner: M.leg, how: 'nights' } : null;
}

const NEST = 3; // this many rival Turrets by the Cradle keep a bot away
export const STAND_OFF = 480; // how far it then stands, or falls back when hurt

/** A bot's guard post round the Cradle, or `back` units from it towards its own Hearthstone. */
export function marchPost(s, h, back = 0) {
  const M = s.march, home = TEAMS[h.team], p = post(h.team, h.i % TEAM_SIZE), d = Math.hypot(home.x - M.x, home.y - M.y);
  const k = Math.min(1, back / (d || 1));
  return { x: p.x + (M.x - home.x) * (1 - k), y: p.y + (M.y - home.y) * (1 - k) };
}

/** Where a bot that is not hurt should be by day, as an order for botInput, and where its engineers build. null: do as in any match. */
export function marchBotOrder(s, h) {
  const M = s.march, home = TEAMS[h.team], near = (o, p, r) => dist2(o.x, o.y, p.x, p.y) < r * r;
  // One at a time they would only feed whoever holds the Cradle: back from the dead, a bot waits at home until three can go, or are there.
  const band = s.heroes.filter((o) => o.team === h.team && o.alive && (near(o, home, 500) || near(o, M, 500))).length;
  if (!s.citadel && band < 3 && near(h, home, 500) && !near(h, M, 700)) return { ...post(h.team, h.i % TEAM_SIZE), stopAt: 12, transit: false };
  // Round a rival's nest of guns it stands off, on its own side and out of their reach, and shoots what it can see from there.
  const guns = s.structs.filter((st) => st.team !== h.team && st.type === 'turret' && near(st, M, 300)).length;
  if (s.pvp !== false && guns >= NEST) {
    return { ...marchPost(s, h, STAND_OFF), stopAt: 20, transit: true, raid: true };
  }
  if (s.phase !== 'day') return null;
  const at = { x: M.x, y: M.y, stopAt: MARCH.ring * 0.5, transit: false, hold: false, raid: true };
  if (h.kind === 'anvil' || h.kind === 'cinder' || h.kind === 'loom') {
    const { n } = contestants(s, M, MARCH.ring);
    return { ...at, hold: Math.max(...n) - n[h.team] < 2 }; // two short of a rival's count it fights them from its gun's range instead
  }
  if (h.kind === 'cog' || h.kind === 'forge') {
    const open = openAnchors(s, h.team).sort((a, b) => dist2(h.x, h.y, a.x, a.y) - dist2(h.x, h.y, b.x, b.y));
    return { ...at, sites: s.timer < 20 ? [M] : open };
  }
  if (h.kind !== 'dart' && h.kind !== 'kestrel') return null;
  if (h.hp < h.max * 0.7) return { ...marchPost(s, h, STAND_OFF), stopAt: 20, transit: true }; // a light hunter wins no trade it starts hurt
  const prey = s.pvp === false ? null : nearest(s.heroes, M.x, M.y, MARCH.ring + 1, (o) => o.alive && o.team !== h.team);
  return prey && { ...at, x: prey.x, y: prey.y };
}
