// Bot heroes. botInput() looks at the match and returns the same input object a human
// client sends, so bots play by exactly the rules players do. It keeps no memory.
import { TEAM_SIZE, heroDef, visible, nearerMid, mapTerrain, inArena, RELIC_IDS, STRUCTS, ENEMIES, ELITES, SYNERGIES, hasRelic, TEAMS, ARENA, CELL, EMBER_R, scavRange, SCAV_TIME, CORE_DEF, SHRINES, SHRINE_DEF, ECLIPSES, volatileBlast, coreContestants, canBuild, buildCost, post, structAt, nearest, nearestHostile, enemyDmg, dist2, sovereignStep } from './sim.js';

import { BOT_DIFFICULTIES } from './rooms.js';
import { nearestGrove, groveStatus, terrainRaycast, terrainBlocked } from './maps.js';
import { campaignBotDirective } from './campaign.js';
import { emberOf, marchBotOrder, marchPost, MARCH, STAND_OFF } from './march.js';

// Best first. Completing a duo moves a choice up fifteen places: ten in the lists as written here, which the Thaw's eight make half as long again.
const PRIORITY = {
  anvil: ['thorns', 'vampiric', 'overcharge', 'salvager', 'capacitor', 'rapidbolt', 'executioner', 'hollowpoint', 'pierce', 'arc_coil', 'swiftstep', 'fortifier'],
  dart: ['rapidbolt', 'swiftstep', 'capacitor', 'salvager', 'vampiric', 'thorns', 'overcharge', 'executioner', 'arc_coil', 'pierce', 'hollowpoint', 'fortifier'],
  patch: ['overcharge', 'capacitor', 'swiftstep', 'rapidbolt', 'hollowpoint', 'pierce', 'arc_coil', 'vampiric', 'thorns', 'executioner', 'salvager', 'fortifier'],
  cog: ['fortifier', 'salvager', 'pierce', 'rapidbolt', 'hollowpoint', 'capacitor', 'overcharge', 'arc_coil', 'executioner', 'swiftstep', 'vampiric', 'thorns'],
  forge: ['overcharge', 'swiftstep', 'capacitor', 'pierce', 'rapidbolt', 'hollowpoint', 'executioner', 'arc_coil', 'salvager', 'fortifier', 'thorns', 'vampiric'],
  // In flamethrower range, health and healing on a kill buy more time to keep the pack burning.
  cinder: ['thorns', 'vampiric', 'capacitor', 'swiftstep', 'hollowpoint', 'arc_coil', 'overcharge', 'executioner', 'rapidbolt', 'salvager', 'fortifier', 'pierce'],
  // The marksman's rail already outdamages every other gun from beyond their reach: it drafts to stay alive, damage last.
  prism: ['swiftstep', 'vampiric', 'capacitor', 'overcharge', 'salvager', 'thorns', 'fortifier', 'rapidbolt', 'hollowpoint', 'arc_coil', 'executioner', 'pierce'],
  bramble: ['rapidbolt', 'arc_coil', 'hollowpoint', 'overcharge', 'executioner', 'capacitor', 'swiftstep', 'vampiric', 'pierce', 'thorns', 'fortifier', 'salvager'],
  // Loom and Vesper work through their Q, so its cooldown comes first. Kestrel lives on its gun and its legs.
  loom: ['capacitor', 'swiftstep', 'overcharge', 'rapidbolt', 'thorns', 'vampiric', 'arc_coil', 'hollowpoint', 'salvager', 'pierce', 'executioner', 'fortifier'],
  vesper: ['capacitor', 'overcharge', 'swiftstep', 'rapidbolt', 'fortifier', 'hollowpoint', 'arc_coil', 'vampiric', 'salvager', 'thorns', 'pierce', 'executioner'],
  kestrel: ['rapidbolt', 'swiftstep', 'executioner', 'capacitor', 'hollowpoint', 'vampiric', 'overcharge', 'pierce', 'salvager', 'arc_coil', 'thorns', 'fortifier'],
};
// Interleave the expansion picks by role. The tail includes every remaining
// option in catalog order so a new card never gets the implicit rank -1.
const specials = {
  anvil: ['aegis_weave', 'phase_cloak', 'ember_heart', 'adrenaline', 'cryo_core', 'scrap_magnet'],
  dart: ['aegis_weave', 'adrenaline', 'scrap_magnet', 'bounty_hunter', 'ricochet', 'siege_breaker'],
  patch: ['ricochet', 'chrono_shard', 'aegis_weave', 'cryo_core', 'ember_heart', 'phase_cloak'],
  cog: ['tesla_pylon', 'scrap_magnet', 'bounty_hunter', 'ricochet', 'siege_breaker', 'cryo_core'],
  forge: ['chrono_shard', 'ember_heart', 'aegis_weave', 'tesla_pylon', 'siege_breaker', 'ricochet'],
  cinder: ['aegis_weave', 'cryo_core', 'berserker', 'ricochet', 'chrono_shard', 'phase_cloak'],
  prism: ['aegis_weave', 'phase_cloak', 'adrenaline', 'scrap_magnet', 'chrono_shard', 'ricochet'],
  bramble: ['cryo_core', 'ricochet', 'chrono_shard', 'adrenaline', 'aegis_weave', 'bounty_hunter'],
  loom: ['chrono_shard', 'aegis_weave', 'cryo_core', 'ricochet', 'adrenaline', 'phase_cloak'],
  vesper: ['chrono_shard', 'aegis_weave', 'ember_heart', 'cryo_core', 'ricochet', 'phase_cloak'],
  kestrel: ['adrenaline', 'aegis_weave', 'bounty_hunter', 'ricochet', 'scrap_magnet', 'phase_cloak'],
};
// The Thaw's eight, best first for each hero: every third place from the fourth, after the picks above are in.
const thaw = {
  anvil: ['barge_anchor', 'graft_sap', 'pyre_brand', 'tidestone', 'shatter_lens', 'slag_capacitor', 'echo_chime', 'hearth_compass'],
  dart: ['hearth_compass', 'slag_capacitor', 'tidestone', 'shatter_lens', 'echo_chime', 'pyre_brand', 'graft_sap', 'barge_anchor'],
  patch: ['graft_sap', 'echo_chime', 'tidestone', 'barge_anchor', 'hearth_compass', 'slag_capacitor', 'shatter_lens', 'pyre_brand'],
  cog: ['graft_sap', 'barge_anchor', 'tidestone', 'echo_chime', 'slag_capacitor', 'shatter_lens', 'pyre_brand', 'hearth_compass'],
  forge: ['graft_sap', 'barge_anchor', 'echo_chime', 'tidestone', 'slag_capacitor', 'pyre_brand', 'shatter_lens', 'hearth_compass'],
  cinder: ['pyre_brand', 'graft_sap', 'barge_anchor', 'shatter_lens', 'tidestone', 'slag_capacitor', 'echo_chime', 'hearth_compass'],
  prism: ['shatter_lens', 'tidestone', 'hearth_compass', 'echo_chime', 'slag_capacitor', 'pyre_brand', 'graft_sap', 'barge_anchor'],
  bramble: ['shatter_lens', 'pyre_brand', 'echo_chime', 'tidestone', 'graft_sap', 'barge_anchor', 'slag_capacitor', 'hearth_compass'],
  loom: ['echo_chime', 'tidestone', 'pyre_brand', 'shatter_lens', 'graft_sap', 'barge_anchor', 'slag_capacitor', 'hearth_compass'],
  vesper: ['graft_sap', 'shatter_lens', 'echo_chime', 'pyre_brand', 'tidestone', 'barge_anchor', 'slag_capacitor', 'hearth_compass'],
  kestrel: ['hearth_compass', 'shatter_lens', 'tidestone', 'echo_chime', 'slag_capacitor', 'pyre_brand', 'graft_sap', 'barge_anchor'],
};
for (const [kind, order] of Object.entries(PRIORITY)) {
  const preferred = specials[kind];
  for (let n = 0; n < preferred.length; n++) order.splice(4 + 2 * n, 0, preferred[n]);
  for (let n = 0; n < thaw[kind].length; n++) order.splice(3 + 3 * n, 0, thaw[kind][n]);
  order.push(...RELIC_IDS.filter(id => !order.includes(id)));
}

function draftPick(s, h) {
  if (h.draft.mastery) {
    const { choices } = h.draft, em = emberOf(s, h.team);
    return choices.indexOf(em.hp < em.max * 0.75 ? 'mend_ember' : choices.includes('empower') ? 'empower' : 'scrap');
  }
  let best = 0, score = Infinity;
  h.draft.choices.forEach((id, i) => {
    const duo = Object.values(SYNERGIES).some(({ req }) => req.includes(id) && req.every((r) => r === id || hasRelic(h, r)));
    const rank = PRIORITY[h.kind].indexOf(id) - (duo ? 15 : 0);
    if (rank < score || rank === score && duo) {
      best = i;
      score = rank;
    }
  });
  return best;
}

const SIGHT = 520;
const LEASH = 280; // how far from their Ember bots will chase at night
const ALARM = 450; // by day, a hostile this close to an Ember calls its team's bots home to defend it
// A Volatile night. An AI enemy down to BOMB_HP, or to BOMB_SHARE of its own health if that is more (a late Breaker has
// hundreds), is about to burst: keep out of its reach. SHRUG and STAY are the share of its health and barrier a bot will
// let the bursts in reach cost it rather than move: at full health, and with a life to save or a Fortify running.
// BERTH: how much wider a Forge on its way to a repair keeps clear, since it is too slow to step back out in time.
const BOMB_HP = 30, BOMB_SHARE = 0.16, BOMB_CAP = 125, SHRUG = 0.3, STAY = 0.6, BERTH = 30;
const AEGIS_WORTH = 0.35; // a Forge spends Aegis when the wave that is landing would cost the squad this share of its health while it lasts
// The share of its health a medic needs to step into a contested Core, and the lower share it stays on with once the progress
// there is its team's own. Without the gap it would step out at 54% and back in at 56%, every time it Mended itself.
const TIP_HP = 0.55, TIP_STAY = 0.4;
const PICK_NEAR_RING = 80; // how far outside the Core's ring a bot holding it will step for a power-up
const LEASH2 = LEASH * LEASH, SIGHT2 = SIGHT * SIGHT, PICK_RANGE2 = 260 * 260, PICK_LEASH2 = (LEASH + 100) ** 2;
const gap = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
function closerTo(h, candidate, current) {
  if (!current) return true;
  const delta = dist2(h.x, h.y, candidate.x, candidate.y) - dist2(h.x, h.y, current.x, current.y);
  return delta < 0 || delta === 0 && nearerMid(candidate, current);
}

/**
 * The base a bot Cog builds, in order: Turrets, two Shield Generators, a Wall ring (the side
 * facing mid-map first), Spikes in its four corner gates, more Turrets, two more Shield
 * Generators. The gates are at the corners, each with a Turret behind it, so no rival base
 * has a straight shot through one. The four generators' fields cover every guard post.
 * The cells are the same for all three teams, but every group of pieces goes up nearest mid-map first, whichever way
 * that is for the team: listed in one fixed order, Azure spiked the gate facing mid-map first and Jade its own seventh.
 * A square base cannot be turned to face mid-map as the guard posts and wrecks are, so that much is left uneven:
 * Amber meets the middle with a flat side, Azure and Jade with a corner 15 degrees off the line.
 */
const BLUEPRINTS = TEAMS.map((T) => {
  const ex = T.x / CELL, ey = T.y / CELL;
  const fromMid = ([dx, dy]) => Math.hypot(T.x + (dx + 0.5) * CELL - ARENA.x, T.y + (dy + 0.5) * CELL - ARENA.y);
  const group = (type, cells) => [...cells].sort((a, b) => fromMid(a) - fromMid(b)).map(([dx, dy]) => ({ type, cx: ex + dx, cy: ey + dy }));
  const walls = [], gates = [];
  for (let dx = -5; dx <= 4; dx++) for (let dy = -5; dy <= 4; dy++) {
    if (dx !== -5 && dx !== 4 && dy !== -5 && dy !== 4) continue;
    const corner = (dx <= -4 || dx >= 3) && (dy <= -4 || dy >= 3);
    (corner ? gates : walls).push([dx, dy]);
  }
  const base = [
    ...group('turret', [[2, 2], [-3, -3], [-3, 2], [2, -3]]),
    ...group('shield', [[1, 1], [-2, -2]]),
    ...group('wall', walls),
    ...group('spikes', gates),
    ...group('turret', [[3, -1], [-4, 0], [0, 3], [-1, -4]]),
    ...group('shield', [[-2, 1], [1, -2]]),
    ...group('frost', [[-3, 3], [2, -4]]),
  ];
  // With the base standing, what comes in goes on upgrading it (up: true): the guns first, then the fields, Walls and Spikes.
  const ups = ['turret', 'shield', 'frost', 'wall', 'spikes'].flatMap((type) => base.filter((p) => p.type === type).map((p) => ({ ...p, up: true })));
  // Finish the original upgrade pass first. Keep the jump lane off guard posts.
  return [...base, ...ups, ...group('relay', [[-2, 2]]), ...group('mortar', [[-2, 3]]),
    ...group('jumppad', [[0, -6]])];
});

// Scrap a bot leaves in the pool when a human is on its team, so that it never takes the last of what they are saving.
// A team with 80 or more is free to spend: no piece costs more than 45, so that follows from the reserve by itself.
export const RESERVE = 35;

/** The next blueprint piece, missing or not yet upgraded, that the team can afford and still keep `reserve` Scrap; or null (save up, or nothing left).
 * site: in a March, the Anchor or the Cradle to build the same base round. */
export function nextPiece(s, h, reserve = 0, site = TEAMS[h.team]) {
  const dx = Math.round((site.x - TEAMS[h.team].x) / CELL), dy = Math.round((site.y - TEAMS[h.team].y) / CELL);
  for (const b of BLUEPRINTS[h.team]) {
    const p = dx || dy ? { ...b, cx: b.cx + dx, cy: b.cy + dy } : b;
    if (s.disabledStructs?.includes(p.type)) continue;
    const st = structAt(s, p.cx, p.cy);
    if (p.up ? !st || st.team !== h.team || st.type !== p.type || (st.tier ?? 1) >= 2 : st) continue;
    if (s.teams[h.team].scrap - reserve < buildCost(h.kind, p.type, h)) return null;
    const why = canBuild(s, h.i, p.type, p.cx, p.cy);
    if (why === null || why === 'range') return { ...p, ready: why === null };
  }
  return null;
}

/**
 * May this bot give an order to build this tick? Every bot of a tick reads the same Scrap, so two builders of one team would
 * both spend it, and the second order on a cell be an upgrade. They take turns, a tick each. A player who builds has a turn that goes unused.
 */
function myTurn(s, h) {
  const crew = s.heroes.filter((o) => o.team === h.team && o.alive && (o.kind === 'cog' || s.march && o.kind === 'forge')); // in a March the Forge builds too
  return crew.length < 2 || crew[Math.round(s.t * 60) % crew.length] === h;
}

/** The rival Ember to raid: the next team round, unless the other rival's Ember is clearly (20%) weaker. */
function raidTarget(s, h) {
  if (s.pvp === false || s.march) return null;
  const home = s.teams[h.team].ember;
  let best = null, score = Infinity;
  for (const T of s.teams) {
    if (!T.alive || T.ember === home) continue;
    const cross = (home.x - ARENA.x) * (T.ember.y - ARENA.y) - (home.y - ARENA.y) * (T.ember.x - ARENA.x);
    const v = T.ember.hp / T.ember.max + (cross < 0 ? 0.2 : 0);
    if (v < score || v === score && closerTo(h, T.ember, best)) {
      score = v;
      best = T.ember;
    }
  }
  return best;
}

/** The nearest wreck this bot can reach, strip and carry home before dark, skipping ones a teammate is closer to. */
function pickWreck(s, h, em, maxFromHome) {
  const speed = heroDef(h).speed;
  let best = null, score = Infinity;
  for (const w of s.wrecks) {
    const d = gap(h, w), back = gap(w, em);
    if (back > maxFromHome || s.timer < (d + back) / speed + SCAV_TIME + 4) continue;
    let v = d;
    const d2 = d * d;
    for (const o of s.heroes) if (o !== h && o.alive && o.team === h.team && dist2(o.x, o.y, w.x, w.y) < d2) v += 250;
    if (v < score || v === score && nearerMid(w, best)) {
      score = v;
      best = w;
    }
  }
  return best;
}

/**
 * What to shoot when no unit is in reach: a rival Ember in range (anything standing in the
 * line of fire takes the hits first, which is how a breach gets made), else the nearest
 * rival Wall or Turret.
 */
function rivalThing(s, h, range, sight) {
  if (s.pvp === false) return null;
  const emberR2 = (range + EMBER_R) ** 2;
  for (let k = 0; k < s.teams.length && !s.march; k++) {
    const T = s.teams[k];
    if (k !== h.team && T.alive && dist2(h.x, h.y, T.ember.x, T.ember.y) < emberR2 && visible(s, h, T.ember, sight + EMBER_R)) return T.ember;
  }
  return nearest(s.structs, h.x, h.y, range, (st) => st.team !== h.team && st.type !== 'spikes' && visible(s, h, st, sight));
}

// The share of a foe's health a bot counts when it picks a target. Less: it must die first. More: shots at it are largely
// wasted (an Aegis-Husk seen from its plated front, the Chorus while its Anvil stance shrugs most of a hit off).
const URGENT = { hexer: 0.23, sapper: 0.38, leech: 0.35, obelisk_bearer: 0.3, tetherer: 0.3 };
function urgency(h, o) {
  const d = ENEMIES[o.type];
  if (o.type === 'burrower') return o.tunnel ? 0.18 : 1;
  if (o.tetherTarget) return 0.15; // it has a hero on its line
  if (d.frontArc !== undefined && Math.cos(Math.atan2(h.y - o.y, h.x - o.x) - o.aim) > Math.cos(d.frontArc / 2)) return 1 / (1 - d.frontalDR);
  const stance = d.stanceRules?.[o.stance];
  if (stance) return stance.taken ? 1 / stance.taken : stance.regen ? 0.6 : 1;
  return URGENT[o.type] ?? 1;
}

/**
 * The hostile unit in range with the least health left after weighting elite threats. Of two with the same (two rival
 * Darts, both unhurt) it is the nearer, never the one that comes first in the list of heroes: that favoured the last team.
 */
function weakestHostile(s, h, range, sight, rivals = s.pvp !== false) {
  let best = null, bestD2 = Infinity, bestHp = Infinity;
  const r2 = range * range;
  for (const o of s.enemies) {
    const d2 = dist2(h.x, h.y, o.x, o.y);
    if (d2 > r2 || o.dead || !visible(s, h, o, sight)) continue;
    const hp = o.hp * urgency(h, o) * (o.elite ? 0.55 : 1); // favour dangerous elites, but still finish nearly dead foes
    if (d2 <= r2 && (hp < bestHp || (hp === bestHp && (d2 < bestD2 || d2 === bestD2 && nearerMid(o, best))))) {
      bestHp = hp;
      best = o;
      bestD2 = d2;
    }
  }
  // A rival hero only from where it could see us and answer: a long gun picks off AI enemies past SIGHT, never a hero that cannot reply.
  const heroR2 = Math.min(r2, SIGHT2);
  for (const o of s.heroes) {
    if (!rivals || !o.alive || o.team === h.team) continue;
    const d2 = dist2(h.x, h.y, o.x, o.y);
    if (d2 <= heroR2 && visible(s, h, o, sight) && (o.hp < bestHp || (o.hp === bestHp && (d2 < bestD2 || d2 === bestD2 && nearerMid(o, best))))) {
      bestHp = o.hp;
      best = o;
      bestD2 = d2;
    }
  }
  return best;
}

const nearestRivalTurret = (s, h, range, sight) => s.pvp === false ? null :
  nearest(s.structs, h.x, h.y, range, st => st.team !== h.team &&
    (st.type === 'turret' || st.type === 'mortar') && visible(s, h, st, sight));

function crowd(s, h, r) {
  const r2 = r * r;
  let n = 0;
  for (const e of s.enemies) if (dist2(h.x, h.y, e.x, e.y) < r2) n++;
  for (const o of s.heroes) if (s.pvp !== false && o.alive && o.team !== h.team && dist2(h.x, h.y, o.x, o.y) < r2) n++;
  return n;
}

/** Damage a second that the AI enemies now in reach of this team's living heroes can deal them: the size of the wave that is landing at this moment. */
function incoming(s, team) {
  const reach = (e, r) => {
    const r2 = r * r;
    for (const m of s.heroes) if (m.team === team && m.alive && dist2(m.x, m.y, e.x, e.y) < r2) return true;
    return false;
  };
  let dps = 0;
  for (const e of s.enemies) {
    const d = ENEMIES[e.type];
    if (reach(e, d.range ?? d.r + 60)) dps += enemyDmg(s, e.type) * d.rate * (ELITES[e.elite]?.dmgMult ?? 1);
    if (d.slam && reach(e, d.slam.r)) dps += enemyDmg(s, e.type) / d.slam.every;
    if (d.blink && reach(e, d.blink.r + 160)) dps += enemyDmg(s, e.type) / d.blink.every;
    if (d.brood && reach(e, d.brood.range)) dps += enemyDmg(s, e.type) / d.brood.every;
  }
  return dps;
}

// A deterministic escape vector, even for a hero exactly on the warning's centre.
function away(h, danger) {
  const dx = h.x - danger.x, dy = h.y - danger.y;
  if (dx || dy) return { x: h.x + dx, y: h.y + dy };
  return { x: h.x + Math.cos(h.aim), y: h.y + Math.sin(h.aim) };
}

function escapeHazard(s, h, skill) {
  const margin = 18 * skill.reaction;
  for (const v of s.hazards ?? []) if (gap(h, v) < v.r + margin) return away(h, v);
  for (const z of s.zones ?? []) {
    if ((z.kind === 'solar' || z.kind === 'shroud_meteor') && gap(h, z) < z.r + margin) return away(h, z);
    if (z.kind === 'salvo' && z.team !== h.team && s.pvp !== false && gap(h, z) < z.r + margin) return away(h, z);
    if (z.kind === 'mortar' && z.team !== h.team && s.pvp !== false && gap(h, z) < STRUCTS.mortar.splashR + margin) {
      // A shell is aimed at the hero itself, so "away from its centre" sent a raider on towards the base it raids. Home is the way out of the Mortar's reach.
      const em = emberOf(s, h.team);
      return gap(em, z) < STRUCTS.mortar.splashR + margin ? away(h, z) : em;
    }
    if (z.kind === 'orbital' && z.team !== h.team && s.pvp !== false) {
      // A rival Prism's marked lane: step sideways out of it before the beam lands, as anyone watching the mark would.
      const r = heroDef(s.heroes[z.owner]).r, c = Math.cos(z.aim), t = Math.sin(z.aim);
      const x = h.x - z.x, y = h.y - z.y, along = x * c + y * t, side = y * c - x * t;
      if (along >= -margin && along <= r.range + margin && Math.abs(side) <= r.width / 2 + margin + 12) {
        const sign = side >= 0 ? 1 : -1;
        return { x: h.x - t * sign, y: h.y + c * sign };
      }
    }
  }
  for (const e of s.enemies) {
    if (e.dead) continue;
    if (e.type === 'sapper' && gap(h, e) < ENEMIES.sapper.fuse.r + margin) return away(h, e);
    if (e.tunnel && gap(h, e.tunnel) < ENEMIES.burrower.tunnel.r + margin) return away(h, e.tunnel);
    if (e.beam) {
      const b = ENEMIES[e.type].beam, d = gap(h, e);
      if (d > b.range + margin) continue;
      const angle = Math.atan2(h.y - e.y, h.x - e.x);
      const relative = Math.atan2(Math.sin(angle - e.beam.aim), Math.cos(angle - e.beam.aim));
      const half = Math.atan2(b.width + margin, d);
      if (relative < -half || relative > e.beam.start + b.sweep - e.beam.aim + half) continue;
      // Sidestep behind the sweeping edge, or clear the tip when closer to it.
      if (d > b.range * 0.7) return away(h, e);
      return { x: h.x + Math.sin(angle), y: h.y - Math.cos(angle) };
    }
  }
  return null;
}

function detour(s, h, goal) {
  const map = mapTerrain(s);
  const obstruction = terrainRaycast(map, h.x, h.y, goal.x, goal.y);
  if (!obstruction) return goal;
  const p = obstruction.pillar;
  const theta = Math.atan2(goal.y - h.y, goal.x - h.x);
  const side = (p.x - h.x) * Math.sin(theta) - (p.y - h.y) * Math.cos(theta);
  for (const sign of [side < 0 ? -1 : 1, side < 0 ? 1 : -1]) {
    const x = p.x - sign * Math.sin(theta) * (p.r + CELL * 1.5);
    const y = p.y + sign * Math.cos(theta) * (p.r + CELL * 1.5);
    if (inArena(x, y) && !terrainBlocked(map, Math.floor(x / CELL), Math.floor(y / CELL))) return { x, y };
  }
  return goal;
}

/** spend: whether this bot may use its team's Scrap (false when a human is on the team). */
export function botInput(s, i, spend = true, difficulty = s.botDifficulty ?? 'standard', reserve = 0) {
  // The original server supplies the human team's numeric Scrap reserve in the fourth slot.
  if (typeof difficulty === 'number') {
    reserve = difficulty;
    difficulty = s.botDifficulty ?? 'standard';
  }
  const skill = Object.hasOwn(BOT_DIFFICULTIES, difficulty) ? BOT_DIFFICULTIES[difficulty] : BOT_DIFFICULTIES.standard;
  if (skill.spend < 1) reserve += Math.ceil((1 - skill.spend) * RESERVE);
  const h = s.heroes[i];
  const out = { mx: 0, my: 0, aim: h.aim, fire: false, use: false, q: false, r: false, build: null, remove: null };
  if (h.draft) out.pick = draftPick(s, h);
  if (!h.alive) return out;
  const def = heroDef(h), gun = def.gun, em = emberOf(s, h.team);
  const shrine = s.shrine?.kind === 'merchant_anvil' && s.teams[h.team].scrap < SHRINES.merchant_anvil.costs.repair ? null : s.shrine;
  const night = s.phase === 'night';
  const ping = s.teams[h.team].ping;
  const rally = ping?.kind === 'boss' && nearest(s.enemies, h.x, h.y, Infinity, e => !e.dead && !e.mirage && ENEMIES[e.type].boss);
  const sight = Math.max(SIGHT, gun.range) * skill.reaction;
  // The Cradle is every team's Ember at night: while the Tide is in sight, a bot leaves rival heroes alone.
  const tide = s.march && night ? nearest(s.enemies, h.x, h.y, sight, (e) => !e.dead && visible(s, h, e, sight)) : null;
  const foe = tide ?? nearestHostile(s, h.team, h.x, h.y, sight, null, null, h.kind);
  const foeD = foe ? gap(h, foe) : Infinity;
  const hurt = h.hp < h.max * 0.35;
  // What a player on the team has called for, while the call stands: 'defend' brings every bot home, wherever it is; 'core'
  // and 'raid' send every roaming bot, the Cog and the Forge too, to the Core (if one stands) or to the Ember the team raids.
  // In the campaign the mission may call too, or name a place (order.x, order.y); a player's call comes before its call.
  const order = s.campaign ? campaignBotDirective(s, i) : s.march ? marchBotOrder(s, h) : null;
  const call = s.teams[h.team].ping?.kind ?? order?.call;
  // By day, anyone close enough to help comes home when something hostile reaches the Ember.
  const defend = night || call === 'defend' || (dist2(h.x, h.y, em.x, em.y) < 1200 * 1200 && nearestHostile(s, h.team, em.x, em.y, ALARM) !== null);

  // Where to be. A healthy bot with nothing to defend and time to get home roams: builds, raids or scavenges.
  // Two things send a bot straight to its goal, past the firing band it would otherwise hold round a foe:
  // transit, on its way to something that matters more than the fight (home when hurt, a patient, a repair), with no detour;
  // hold, keeping its team's count in the Core's ring, where a power-up beside the ring is still worth the step.
  let goal = s.march ? marchPost(s, h, hurt && !night ? STAND_OFF : 0) : post(h.team, h.i % TEAM_SIZE), stopAt = 12, wreck = null, transit = hurt, hold = false, raiding = call === 'raid';
  const striker = h.kind === 'dart' || h.kind === 'prism' || h.kind === 'kestrel';
  const front = h.kind === 'anvil' || h.kind === 'cinder';
  // Anvil and Dart can break off a raid with Fortify and Dash. Cinder and
  // Prism guard and scavenge unless called out, with Prism also hunting convoys.
  const raider = (h.kind === 'anvil' || h.kind === 'dart') && s.wave >= 1;
  let medic = null, patient = null, patientFrac = Infinity, mateNear300 = false, dartMate = null, guard = null;
  for (const o of s.heroes) {
    if (o.team !== h.team || !o.alive || o === h) continue;
    if (o.kind === 'patch' && closerTo(h, o, medic)) medic = o;
    if ((o.kind === 'dart' || o.kind === 'prism' || o.kind === 'kestrel') && closerTo(h, o, dartMate)) dartMate = o;
    if ((o.kind === 'anvil' || o.kind === 'cinder') && o.hp >= o.max * 0.5 && closerTo(h, o, guard)) guard = o;
    if (h.kind === 'patch' && !hurt && o.hp < o.max * 0.6 && dist2(h.x, h.y, o.x, o.y) < 500 * 500) {
      const f = o.hp / o.max;
      if (f < patientFrac || f === patientFrac && closerTo(h, o, patient)) {
        patientFrac = f;
        patient = o;
      }
    }
    if ((h.kind === 'forge' || h.kind === 'anvil') && !defend && !mateNear300 && dist2(h.x, h.y, o.x, o.y) < 300 * 300) mateNear300 = true;
  }
  // Raiders usually turn back at half health or when exposed. Anvil stays in front
  // of a nearby teammate against rival heroes until hurt, then sprints home.
  // It does not charge into a whole team, though: two more rival heroes about it than its own side, and it holds at gun range.
  let odds = 0;
  if ((h.kind === 'anvil' && mateNear300 || striker) && foe?.i !== undefined && !defend) {
    for (const o of s.heroes) if (o.alive && dist2(h.x, h.y, o.x, o.y) < 450 * 450) odds += o.team === h.team ? -1 : 1;
  }
  const screening = h.kind === 'anvil' && foe?.i !== undefined && mateNear300 && !hurt && odds < 2;
  const exposed = h.shieldMax > 0 && h.shield === 0 && h.hp < h.max * 0.75;
  // A front-liner raids as its striker's bodyguard: away from home among rival heroes with no healthy striker beside it, it turns back too.
  const guarded = dartMate && dartMate.hp >= dartMate.max * 0.72 && dist2(h.x, h.y, dartMate.x, dartMate.y) < 300 * 300;
  const regroup = foe?.i !== undefined && (striker ? h.hp < h.max * 0.72 || odds >= 2 : front && !guarded && gap(h, em) > LEASH &&
    !(s.core && gap(h, s.core) < CORE_DEF.radius + gun.range)); // in gun range of the Core's ring it holds or fights for it (the `lost` rule)
  const ready = !exposed && !regroup && h.hp >= h.max * (raider ? 0.5 : 0.35);
  const roam = !defend && (screening || ready) && s.timer > gap(h, em) / def.speed + 3;

  // Meet heavy attackers just outside the wall ring, or peel a closer threat off the Ember or a teammate.
  const intercept = h.kind === 'anvil' && defend && !hurt && gap(h, em) < LEASH
    ? nearest(s.enemies, em.x, em.y, LEASH + 80, (e) => !e.dead && (
      e.type === 'breaker' || e.type === 'burrower' || e.elite || gap(e, em) < 110 ||
      s.heroes.some((o) => o !== h && o.team === h.team && o.alive && dist2(e.x, e.y, o.x, o.y) < 75 ** 2)))
    : null;

  // A Forge defending home goes to the most broken Wall, Turret, Shield Generator or Frost Pylon near its Ember to Reforge it,
  // stepping back into its firing band briefly (when Reforge has > 5.5 s left) before walking to the next damaged piece.
  let broken = null;
  if (h.kind === 'forge' && !hurt && h.qCd <= 5.5 && defend) {
    let brokenFrac = Infinity;
    for (const st of s.structs) {
      if (st.team !== h.team || st.hp >= st.max * 0.7 || dist2(st.x, st.y, em.x, em.y) >= LEASH2) continue;
      const value = st.type === 'mortar' || st.type === 'relay' ? -0.15 : st.type === 'jumppad' ? 0.25 : 0;
      const f = st.hp / st.max + (st.type === 'spikes' ? 1 : value);
      if (f < brokenFrac || (f === brokenFrac && gap(h, st) < gap(h, broken))) {
        brokenFrac = f;
        broken = st;
      }
    }
  }
  // A Forge out on its own is slow and no match for raiders: with a rival hero in sight and no teammate beside it, it goes home.
  let outmatched = false;
  if (h.kind === 'forge' && !defend && !mateNear300) {
    for (const o of s.heroes) {
      if (s.pvp !== false && o.alive && o.team !== h.team && dist2(h.x, h.y, o.x, o.y) < SIGHT2) {
        outmatched = true;
        break;
      }
    }
  }
  // The Core is decided by numbers (coreContestants), so a roaming bot counts heads: inRing, its teammates standing in
  // the ring, and rivalTop, the most that any one rival team has there.
  const ring = s.core && roam ? coreContestants(s) : null;
  const inRing = ring ? ring.n[h.team] - (dist2(h.x, h.y, s.core.x, s.core.y) <= CORE_DEF.radius * CORE_DEF.radius ? 1 : 0) : 0;
  let rivalTop = 0;
  if (ring) for (let k = 0; k < ring.n.length; k++) if (k !== h.team && ring.n[k] > rivalTop) rivalTop = ring.n[k];
  // A medic can tip it: where its teammates in the ring do not lead without it but would tie or lead with it, it goes in
  // and stands there, healing from inside, unless a teammate elsewhere is nearly gone. It stands just inside the rim, as far
  // from the fight as it can be and still count, and only with the health to take what reaches it there (TIP_HP, TIP_STAY).
  const tip = h.kind === 'patch' && inRing > 0 && inRing <= rivalTop && inRing + 1 >= rivalTop
    && h.hp >= h.max * (s.core.team === h.team ? TIP_STAY : TIP_HP) && !(patient && patient.hp < patient.max * 0.3);
  const mateNearCore = (mult) => {
    const r2 = (CORE_DEF.radius * mult) ** 2;
    for (const o of s.heroes) if (o.team === h.team && o.alive && o !== h && dist2(o.x, o.y, s.core.x, s.core.y) < r2) return true;
    return false;
  };
  const point = ping?.pingPos ?? ping;
  const called = point && Number.isFinite(point.x) && Number.isFinite(point.y) && inArena(point.x, point.y) ? point : null;
  const caller = s.heroes[ping?.by];
  const assist = called ?? (caller?.team === h.team && caller.alive ? caller : null);
  const grove = s.map === 'spire' && hurt ? nearestGrove(mapTerrain(s), h.x, h.y) : null;
  // Intercept from the edge of gun range and screen the strikers with a Forge.
  // Once the Core opens, leave the convoy to anyone already in firing range.
  const escort = s.convoy && ((h.kind === 'forge' || h.kind === 'patch') && dartMate || h.kind === 'cog' && !nextPiece(s, h, reserve));
  const convoy = roam && (raider || h.kind === 'prism' || escort) && !call && s.convoy && (!s.core || gap(h, s.convoy) <= gun.range) &&
    gap(h, s.convoy) < def.speed * (s.convoy.ttl ?? 30);
  // An order needs a hero that is not hurt, and Cinder's retreat one that is, so the two never compete.
  if (order && !hurt && Number.isFinite(order.x) && Number.isFinite(order.y)) {
    goal = order;
    stopAt = order.stopAt ?? 40;
    transit = order.transit !== false;
    hold = order.hold === true;
    raiding ||= order.raid === true;
    for (const site of spend && order.sites || []) {
      const piece = nextPiece(s, h, reserve, site);
      if (!piece) continue;
      if (piece.ready && myTurn(s, h)) out.build = { type: piece.type, cx: piece.cx, cy: piece.cy };
      break;
    }
  } else if (h.kind === 'cinder' && defend && hurt && !h.shield && foe && foeD < Math.max(gun.range, ENEMIES[foe.type]?.range ?? 0)) {
    // Don't stop for Mend or a grove while exposed. Spitters can still hit
    // Cinder just beyond flamethrower range, so back out of their reach too.
    goal = away(h, foe);
    stopAt = 0;
  } else if (grove && gap(h, grove) < 550 && !groveStatus(grove, s.heroes).contested) {
    goal = grove;
    stopAt = grove.r * 0.55;
    transit = true;
  } else if (assist && !hurt && (call === 'heal' && h.kind === 'patch' || call === 'build' && h.kind === 'cog')) {
    goal = assist;
    stopAt = h.kind === 'patch' ? def.q.r * 0.55 : 55;
    transit = true;
  } else if (rally && !hurt) {
    goal = rally;
    stopAt = gun.range * 0.7;
    transit = true;
  } else if (convoy) {
    goal = s.convoy;
    stopAt = gun.range * (striker ? 0.88 : 0.75);
    transit = foeD > gun.range * 0.55;
  } else if (intercept) {
    goal = intercept;
    stopAt = 105;
    transit = true;
  } else if (tip) {
    goal = s.core;
    stopAt = CORE_DEF.radius * 0.85;
    hold = true; // backing off to its gun's range would take it out of the ring and give the lead away
  } else if (patient || broken) {
    goal = patient || broken; // a medic's first job is to get Mend in reach of whoever needs it most; a Forge's, Reforge
    stopAt = def.q.r * 0.6;
    transit = true;
  } else if (hurt && defend && medic) {
    goal = medic; // badly hurt in a fight: fall back to the medic rather than trade shots
    stopAt = heroDef(medic).q.r * 0.6;
  } else if (roam && !call && s.wave >= 2 && h.kind === 'forge' && dartMate && (s.core || shrine) &&
      gap(dartMate, em) > LEASH) {
    // Keep a field on a committed raider, moving into a contested objective together.
    goal = dartMate;
    stopAt = STRUCTS.shield.radius * 0.7;
    transit = true;
  } else if (outmatched) {
    transit = true; // straight home to its post, shooting back but not stopping to duel
  } else if (roam) {
    const piece = spend && h.kind === 'cog' && !call ? nextPiece(s, h, reserve) : null;
    // The Dart leads the raid. An Anvil goes only as its bodyguard: alone it is too slow to get back out.
    const lead = front ? dartMate : null;
    const rival = call === 'raid' || (raider && (lead || striker && guard)) ? raidTarget(s, h) : null; // a striker raids only with its bodyguard up
    // While the Core stands it is worth more than a raid: the Dart and the Anvil go and hold it, and the medic joins them once one is there.
    // In the tutorial it is left for the player, whose step it is, unless they call for it.
    const core = s.core && call !== 'raid' && (call === 'core' || (s.scenario !== 'tutorial' && (raider || (h.kind === 'patch' && mateNearCore(2))))) ? s.core : null;
    if (piece) {
      goal = em; // every blueprint cell is in build range from the Ember itself
      if (piece.ready && myTurn(s, h)) out.build = { type: piece.type, cx: piece.cx, cy: piece.cy };
    } else if (core) {
      goal = core;
      stopAt = CORE_DEF.radius * 0.5;
      // The Anvil is the hero built to stand its ground: it walks into the ring and holds it against whoever comes, where the
      // others back off to their guns' range, and so out of it. It gives the ring up as any raider does: its shield broken,
      // hurt enough to turn for home, or lost: two or more of one rival team hold the ring and no teammate is near. An Anvil
      // that held then would walk in alone to be outnumbered; without it, it fights them from its gun's range as anyone does.
      const lost = ring.lead >= 0 && ring.lead !== h.team && ring.n[ring.lead] >= 2 && !mateNearCore(2.5);
      hold = h.kind === 'anvil' && !lost;
    } else if (shrine && raider && call !== 'raid' && em.hp > em.max * 0.5 && h.hp >= h.max * 0.65) {
      goal = shrine;
      stopAt = SHRINE_DEF.radius * 0.6;
      transit = h.kind === 'anvil' || foeD >= gun.range * 0.45; // Dart draws back when a rival closes in
    } else if (rival) {
      raiding = true;
      goal = rival;
      // A raid plinks at the outer Walls and Turrets from just outside the alarm: one step nearer brings the whole rival team home.
      stopAt = Math.max(gun.range * 0.85, ALARM + 20);
      if (lead) { // a step ahead of the Dart, between it and what it is raiding, but no nearer than the Dart may go
        const t = Math.max(0, Math.min(50, gap(lead, rival) - ALARM - 20)) / (gap(lead, rival) || 1);
        goal = { x: lead.x + (rival.x - lead.x) * t, y: lead.y + (rival.y - lead.y) * t };
        stopAt = 40;
      }
    } else if ((wreck = pickWreck(s, h, em, h.kind === 'dart' ? Infinity : 900))) {
      goal = wreck;
      stopAt = scavRange(h) - 15;
    }
  }

  // A power-up close by is worth a short detour, unless the bot is busy healing or hurt and heading for help.
  if (!transit && s.pickups?.length) {
    let pick = null, pickD2 = PICK_RANGE2;
    for (const p of s.pickups) {
      const d2 = dist2(h.x, h.y, p.x, p.y);
      if (d2 < pickD2 && (!night || dist2(p.x, p.y, em.x, em.y) < PICK_LEASH2)) {
        pickD2 = d2;
        pick = p;
      }
    }
    if (pick && (!hold || gap(pick, s.core ?? s.march) < (s.core ? CORE_DEF.radius : MARCH.ring) + PICK_NEAR_RING)) {
      goal = pick;
      stopAt = 0;
    }
  }

  // What to shoot: the weakest hostile unit in range (finish kills), else a rival Turret, Ember or Wall in range.
  // Rival Walls and Turrets are worth shots only on a raid: one passed on the way to a wreck or the Core is left standing.
  // Fog limits sight, not weapon reach. A short-range gun must be able to
  // return fire against a target already visible within its firing band.
  const turret = foeD <= gun.range || !raiding ? null : nearestRivalTurret(s, h, gun.range, sight);
  const focus = rally && gap(h, rally) < gun.range && visible(s, h, rally, sight) ? rally : null;
  const cargo = convoy && foeD > gun.range * 0.55 && gap(h, s.convoy) < gun.range && visible(s, h, s.convoy, sight) ? s.convoy : null;
  // An Obelisk in range comes down before the pack it hastens, unless something is already at the bot's throat.
  const obelisk = s.zones && foeD > gun.range * 0.45 ? nearest(s.zones, h.x, h.y, gun.range, (z) => z.kind === 'obelisk' && visible(s, h, z, sight)) : null;
  let target = focus || cargo || obelisk || (foeD <= gun.range ? weakestHostile(s, h, gun.range, sight, s.pvp !== false && !tide) : null) || turret || (raiding ? rivalThing(s, h, gun.range, sight) : null);
  if (target?.turrets?.length) target = nearest(target.turrets, h.x, h.y, gun.range, () => true) ?? target;
  if (target) {
    out.aim = Math.atan2(target.y - h.y, target.x - h.x);
    out.fire = true;
    if (skill.reaction < 1) {
      const phase = s.t * 4 + h.x / 270 + h.y / 270;
      out.aim += Math.sin(phase) * (skill.aimSpread - 1) * 0.3;
      if (Math.cos(phase) > skill.reaction) out.fire = false;
    } else if (skill.reaction > 1 && target.type && ENEMIES[target.type] && !target.stun && !target.root) {
      const d = gap(h, target), home = emberOf(s, target.team);
      const lead = Math.min(0.4, d / gun.speed) * ENEMIES[target.type].speed / Math.max(1, gap(target, home));
      out.aim = Math.atan2(target.y - h.y + (home.y - target.y) * lead, target.x - h.x + (home.x - target.x) * lead);
    }
  }

  // Called to raid an Ember with nothing standing in front of it, a gun too short for it from outside the alarm walks on until it reaches.
  if (call === 'raid' && (!target || target === goal)) stopAt = Math.min(stopAt, gun.range);

  // How to move: hold a firing band around a foe worth fighting, or around a Turret we outrange; otherwise head for the goal.
  let to = goal;
  if (!transit && !hold) {
    if (foe && (defend || (roam && foeD < gun.range * 1.1))) {
      stopAt = 12;
      if (roam && screening) to = foeD > def.q.r * 0.8 ? foe : h;
      else if (foeD > gun.range * 0.8) to = foe;
      else if (foeD < gun.range * 0.45) to = { x: 2 * h.x - foe.x, y: 2 * h.y - foe.y };
      else to = h;
      if ((night || call === 'defend') && dist2(h.x, h.y, em.x, em.y) > LEASH2) to = goal; // called home from far off, it comes rather than fight where it stands
    } else if (turret && roam && gun.range > STRUCTS.turret.range + 20) {
      const d = gap(h, turret);
      stopAt = 0;
      to = d < STRUCTS.turret.range + 10 ? { x: 2 * h.x - turret.x, y: 2 * h.y - turret.y } : d > gun.range - 10 ? turret : h;
    }
  }
  if (s.eclipse === 'volatile') {
    // Whatever else it was doing, a bot backs out of the bursts it cannot afford. A hurt bot affords none; one at full
    // health shrugs off a small one; a medic at a teammate who is nearly gone, and a Fortified Anvil, stay for anything
    // that leaves them health to spare; a Forge on its way to a repair affords none and keeps a wider berth.
    const reach = ECLIPSES.volatile.r + (broken ? BERTH : 0), reach2 = reach * reach;
    let bombCount = 0, bomb = null, bombD2 = Infinity;
    for (const e of s.enemies) {
      // Even a late Colossus must be within a few volleys of death to prompt a retreat.
      if (e.dead || e.hp > Math.min(BOMB_CAP, Math.max(BOMB_HP, e.max * BOMB_SHARE))) continue;
      const d2 = dist2(h.x, h.y, e.x, e.y);
      if (d2 < reach2) {
        bombCount++;
        if (d2 < bombD2) {
          bombD2 = d2;
          bomb = e;
        }
      }
    }
    const saving = (patient && patient.hp < patient.max * 0.3) || h.fortify > 0;
    const nerve = broken ? 0 : saving ? STAY : h.hp >= h.max ? SHRUG : 0;
    if (bombCount * volatileBlast(s) * (h.fortify > 0 ? def.r.taken : 1) > nerve * (h.hp + h.shield)) {
      to = { x: 2 * h.x - bomb.x, y: 2 * h.y - bomb.y };
      stopAt = 0;
    }
  }
  const slam = ENEMIES.colossus.slam.r + 25, blink = ENEMIES.sovereign.blink.r + 25, bossReach = Math.max(slam, blink + 160);
  if (foeD < bossReach && !(h.kind === 'anvil' && h.fortify > 0)) {
    const boss = nearest(s.enemies, h.x, h.y, bossReach, (e) => !e.dead && (
      (e.slam <= 1 && gap(h, e) < slam) || (e.blink <= 1 && gap(h, sovereignStep(s, e)) < blink)
    ));
    if (boss) {
      out.sprint = true;
      const angle = Math.atan2(h.y - boss.y, h.x - boss.x);
      to = { x: h.x + Math.cos(angle), y: h.y + Math.sin(angle) };
      stopAt = 0;
    }
  }
  if (regroup && !defend) {
    to = em;
    stopAt = 110;
    out.sprint = true;
  }
  const danger = escapeHazard(s, h, skill);
  if (danger) {
    to = danger;
    stopAt = 0;
    out.sprint = true;
  }
  if (s.map === 'ruin') to = detour(s, h, to);
  const dx = to.x - h.x, dy = to.y - h.y, d = Math.hypot(dx, dy);
  if (d > stopAt && d > 0) {
    if (hurt) out.sprint = true;
    out.mx = dx / d;
    out.my = dy / d;
  } else if (wreck && to === wreck) out.use = true;

  // Abilities. The sim ignores q on cooldown and r without a full charge.
  if (h.kind === 'anvil') {
    const close = foeD < def.q.r * 0.8 ? crowd(s, h, def.q.r) : 0;
    out.q = (intercept && !out.sprint && gap(h, intercept) < def.q.r + def.q.lunge - 10) || close >= 2 || (close === 1 && foe.i !== undefined);
    // Fortify answers being hurt by anything that can reach it, guns at range included, not only a crowd at arm's length.
    out.r = (h.hp < h.max * 0.6 && foeD < SIGHT) || (foeD < 250 && crowd(s, h, 250) >= 4);
  } else if (h.kind === 'dart') {
    out.q = foeD < 90 || (regroup && !defend);
    out.r = foeD < gun.range;
  } else if (h.kind === 'patch') {
    const qr2 = def.q.r * def.q.r;
    let down = false, low = 0;
    for (const o of s.heroes) {
      if (o.team !== h.team || o.out) continue;
      if (!o.alive) down = true;
      else if (!out.q && o.hp < o.max * 0.65 && dist2(h.x, h.y, o.x, o.y) <= qr2) out.q = true;
      if (o.hp < o.max * 0.4) low++;
    }
    out.r = down || low >= 2;
  } else if (h.kind === 'forge') {
    const qr2 = def.q.r * def.q.r;
    for (const st of s.structs) {
      if (st.team === h.team && (st.type !== 'spikes' || !broken || broken.type === 'spikes') && st.hp < st.max * 0.7 && dist2(h.x, h.y, st.x, st.y) <= qr2) {
        out.q = true;
        break;
      }
    }
    // Aegis goes up as a wave lands, not after it has done its damage: when six seconds of the AI enemies in reach
    // would cost the squad AEGIS_WORTH of the health it has left. Against rival heroes it still waits for two teammates to be badly hurt.
    if (h.ult >= 100) {
      let hpSum = 0, low = 0;
      for (const o of s.heroes) {
        if (o.team !== h.team || !o.alive) continue;
        hpSum += o.hp + o.shield;
        if (o.hp < o.max * 0.5) low++;
      }
      out.r = low >= 2 || incoming(s, h.team) * def.r.time >= AEGIS_WORTH * hpSum;
    }
  } else if (h.kind === 'cinder') {
    out.q = foeD <= def.q.range;
    // Supernova is saved for a pack: three burning AI enemies in reach, or a burning rival hero.
    out.r = s.enemies.filter(e => !e.dead && e.burn && gap(h, e) < def.r.r).length >= 3 ||
      !!nearest(s.heroes, h.x, h.y, def.r.r, o => o.team !== h.team && o.alive && o.burn);
  } else if (h.kind === 'prism') {
    out.q = foeD < 155 || !!danger;
    if (out.q && !danger && !h.qCd && foeD > 0 && foeD < 155) {
      out.mx = (h.x - foe.x) / foeD;
      out.my = (h.y - foe.y) / foeD;
    }
    out.r = !!target && (foeD < gun.range || !!focus);
  } else if (h.kind === 'bramble') {
    out.q = foeD < def.q.range + def.q.triggerR;
    out.r = crowd(s, h, def.r.r * 1.7) >= 3 || s.shots.some(sh =>
      sh.team !== h.team && gap(sh, h) < def.r.r + 180 && (sh.x - h.x) * sh.vx + (sh.y - h.y) * sh.vy < 0);
  } else if (h.kind === 'loom' || h.kind === 'vesper' || h.kind === 'kestrel') {
    // Their casts land on the nearest foe down the aim, so each counts the pack round the unit it is aiming at.
    const unit = target && (target.i !== undefined || ENEMIES[target.type]) ? target : null;
    const pack = (r) => unit ? crowd(s, { x: unit.x, y: unit.y, team: h.team }, r) : 0;
    const q = def.q;
    if (h.kind === 'loom') {
      out.q = foeD < q.range * 0.85;
      out.r = pack(def.r.r) >= 4;
    } else if (h.kind === 'vesper') {
      out.q = foeD < gun.range;
      // Canopy Bloom is for a pack in its reach, or for two hurt teammates standing in it.
      let low = 0;
      for (const o of s.heroes) if (o.team === h.team && o.alive && o.hp < o.max * 0.5 && dist2(h.x, h.y, o.x, o.y) <= def.r.r ** 2) low++;
      out.r = low >= 2 || crowd(s, h, def.r.r) >= 4;
    } else {
      // The hook lands Kestrel beside what it marks, so it is a finisher: a lone target the hit and a volley will kill, while healthy.
      out.q = !!unit && unit.i === undefined && unit.hp <= q.dmg + gun.dmg * gun.pellets && h.hp >= h.max * 0.75 && gap(h, unit) < q.range && pack(200) <= 2;
      out.r = pack(def.r.r * 1.3) >= 3 || !!focus;
    }
  } else if (h.kind === 'cog') {
    out.q = foeD < 400 && !s.disabledStructs?.includes('turret');
    for (const st of s.structs) {
      if (st.team === h.team && st.type !== 'spikes' && st.hp < st.max * 0.5) {
        out.r = true;
        break;
      }
    }
  }
  if (h.root) {
    out.mx = out.my = 0;
    out.sprint = false;
  } else if (skill.macro > 1 && d > 600 && !foe && !h.sprintCd) out.sprint = true;
  return out;
}
