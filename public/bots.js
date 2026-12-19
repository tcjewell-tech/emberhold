// Bot heroes. botInput() looks at the match and returns the same input object a human
// client sends, so bots play by exactly the rules players do. It keeps no memory.
import { HEROES, HERO_IDS, STRUCTS, ENEMIES, ELITES, SYNERGIES, hasRelic, TEAMS, ARENA, CELL, EMBER_R, SCAV_RANGE, SCAV_TIME, CORE_DEF, SHRINE_DEF, ECLIPSES, volatileBlast, coreContestants, canBuild, buildCost, post, structAt, nearest, nearestHostile, enemyDmg, dist2, sovereignStep } from './sim.js';

// Best first. Completing a duo moves a choice up six places.
const PRIORITY = {
  anvil: ['thorns', 'vampiric', 'overcharge', 'salvager', 'capacitor', 'rapidbolt', 'executioner', 'hollowpoint', 'pierce', 'arc_coil', 'swiftstep', 'fortifier'],
  dart: ['rapidbolt', 'swiftstep', 'capacitor', 'salvager', 'vampiric', 'thorns', 'overcharge', 'executioner', 'arc_coil', 'pierce', 'hollowpoint', 'fortifier'],
  patch: ['overcharge', 'capacitor', 'swiftstep', 'rapidbolt', 'hollowpoint', 'pierce', 'arc_coil', 'vampiric', 'thorns', 'executioner', 'salvager', 'fortifier'],
  cog: ['fortifier', 'salvager', 'pierce', 'rapidbolt', 'hollowpoint', 'capacitor', 'overcharge', 'arc_coil', 'executioner', 'swiftstep', 'vampiric', 'thorns'],
  forge: ['overcharge', 'swiftstep', 'capacitor', 'pierce', 'rapidbolt', 'hollowpoint', 'executioner', 'arc_coil', 'salvager', 'fortifier', 'thorns', 'vampiric'],
};

function draftPick(s, h) {
  if (h.draft.mastery) {
    const { choices } = h.draft, em = s.teams[h.team].ember;
    return choices.indexOf(em.hp < em.max * 0.75 ? 'mend_ember' : choices.includes('empower') ? 'empower' : 'scrap');
  }
  let best = 0, score = Infinity;
  h.draft.choices.forEach((id, i) => {
    const duo = Object.values(SYNERGIES).some(({ req }) => req.includes(id) && req.every((r) => r === id || hasRelic(h, r)));
    const rank = PRIORITY[h.kind].indexOf(id) - (duo ? 6 : 0);
    if (rank < score) {
      best = i;
      score = rank;
    }
  });
  return best;
}

const SIGHT = 520;
const LEASH = 280; // how far from their Ember bots will chase at night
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
  return [...base, ...ups];
});

// Scrap a bot leaves in the pool when a human is on its team, so that it never takes the last of what they are saving.
// A team with 80 or more is free to spend: no piece costs more than 45, so that follows from the reserve by itself.
export const RESERVE = 35;

/** The next blueprint piece, missing or not yet upgraded, that the team can afford and still keep `reserve` Scrap; or null (save up, or nothing left). */
export function nextPiece(s, h, reserve = 0) {
  for (const p of BLUEPRINTS[h.team]) {
    const st = structAt(s, p.cx, p.cy);
    if (p.up ? !st || st.team !== h.team || st.type !== p.type || (st.tier ?? 1) >= 2 : st) continue;
    if (s.teams[h.team].scrap - reserve < buildCost(h.kind, p.type, h)) return null;
    const why = canBuild(s, h.i, p.type, p.cx, p.cy);
    if (why === null || why === 'range') return { ...p, ready: why === null };
  }
  return null;
}

/** The rival Ember to raid: the next team round, unless the other rival's Ember is clearly (20%) weaker. */
function raidTarget(s, h) {
  let best = null, score = Infinity;
  for (const step of [1, 2]) {
    const T = s.teams[(h.team + step) % 3];
    const v = T.ember.hp / T.ember.max + (step - 1) * 0.2;
    if (T.alive && v < score) {
      score = v;
      best = T.ember;
    }
  }
  return best;
}

/** The nearest wreck this bot can reach, strip and carry home before dark, skipping ones a teammate is closer to. */
function pickWreck(s, h, em, maxFromHome) {
  const speed = HEROES[h.kind].speed;
  let best = null, score = Infinity;
  for (const w of s.wrecks) {
    const d = gap(h, w), back = gap(w, em);
    if (back > maxFromHome || s.timer < (d + back) / speed + SCAV_TIME + 4) continue;
    let v = d;
    const d2 = d * d;
    for (const o of s.heroes) if (o !== h && o.alive && o.team === h.team && dist2(o.x, o.y, w.x, w.y) < d2) v += 250;
    if (v < score) {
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
function rivalThing(s, h, range) {
  const emberR2 = (range + EMBER_R) ** 2;
  for (let k = 0; k < s.teams.length; k++) {
    const T = s.teams[k];
    if (k !== h.team && T.alive && dist2(h.x, h.y, T.ember.x, T.ember.y) < emberR2) return T.ember;
  }
  return nearest(s.structs, h.x, h.y, range, (st) => st.team !== h.team && st.type !== 'spikes');
}

/**
 * The hostile unit in range with the least health left after weighting elite threats. Of two with the same (two rival
 * Darts, both unhurt) it is the nearer, never the one that comes first in the list of heroes: that favoured the last team.
 */
function weakestHostile(s, h, range) {
  let best = null, bestD2 = Infinity, bestHp = Infinity;
  const r2 = range * range;
  for (const o of s.enemies) {
    const d2 = dist2(h.x, h.y, o.x, o.y);
    const hp = o.elite ? o.hp * 0.55 : o.hp; // favour dangerous elites, but still finish nearly dead foes
    if (d2 <= r2 && (hp < bestHp || (hp === bestHp && d2 < bestD2))) {
      bestHp = hp;
      best = o;
      bestD2 = d2;
    }
  }
  for (const o of s.heroes) {
    if (!o.alive || o.team === h.team) continue;
    const d2 = dist2(h.x, h.y, o.x, o.y);
    if (d2 <= r2 && (o.hp < bestHp || (o.hp === bestHp && d2 < bestD2))) {
      bestHp = o.hp;
      best = o;
      bestD2 = d2;
    }
  }
  return best;
}

const nearestRivalTurret = (s, h, range) => nearest(s.structs, h.x, h.y, range, (st) => st.team !== h.team && st.type === 'turret');

function crowd(s, h, r) {
  const r2 = r * r;
  let n = 0;
  for (const e of s.enemies) if (dist2(h.x, h.y, e.x, e.y) < r2) n++;
  for (const o of s.heroes) if (o.alive && o.team !== h.team && dist2(h.x, h.y, o.x, o.y) < r2) n++;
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

/** spend: whether this bot may use its team's Scrap (false when a human is on the team). */
export function botInput(s, i, spend = true, reserve = 0) {
  const h = s.heroes[i];
  const out = { mx: 0, my: 0, aim: h.aim, fire: false, use: false, q: false, r: false, build: null, remove: null };
  if (h.draft) out.pick = draftPick(s, h);
  if (!h.alive) return out;
  const def = HEROES[h.kind], gun = def.gun, em = s.teams[h.team].ember;
  const night = s.phase === 'night';
  const foe = nearestHostile(s, h.team, h.x, h.y, SIGHT);
  const foeD = foe ? gap(h, foe) : Infinity;
  const hurt = h.hp < h.max * 0.35;
  // What a player on the team has called for, while the call stands: 'defend' brings every bot home, wherever it is; 'core'
  // and 'raid' send every roaming bot, the Cog and the Forge too, to the Core (if one stands) or to the Ember the team raids.
  const call = s.teams[h.team].ping?.kind;
  // By day, anyone close enough to help comes home when something hostile reaches the Ember.
  const defend = night || call === 'defend' || (dist2(h.x, h.y, em.x, em.y) < 1200 * 1200 && nearestHostile(s, h.team, em.x, em.y, 450) !== null);

  // Where to be. A healthy bot with nothing to defend and time to get home roams: builds, raids or scavenges.
  // Two things send a bot straight to its goal, past the firing band it would otherwise hold round a foe:
  // transit, on its way to something that matters more than the fight (home when hurt, a patient, a repair), with no detour;
  // hold, keeping its team's count in the Core's ring, where a power-up beside the ring is still worth the step.
  let goal = post(h.team, HERO_IDS.indexOf(h.kind)), stopAt = 12, wreck = null, transit = hurt, hold = false;
  const raider = (h.kind === 'anvil' || h.kind === 'dart') && s.wave >= 1;
  let medic = null, patient = null, patientFrac = Infinity, mateNear300 = false, dartMate = null;
  for (const o of s.heroes) {
    if (o.team !== h.team || !o.alive || o === h) continue;
    if (o.kind === 'patch') medic = o;
    if (o.kind === 'dart') dartMate = o;
    if (h.kind === 'patch' && !hurt && o.hp < o.max * 0.6 && dist2(h.x, h.y, o.x, o.y) < 500 * 500) {
      const f = o.hp / o.max;
      if (f < patientFrac) {
        patientFrac = f;
        patient = o;
      }
    }
    if ((h.kind === 'forge' || h.kind === 'anvil') && !defend && !mateNear300 && dist2(h.x, h.y, o.x, o.y) < 300 * 300) mateNear300 = true;
  }
  // Raiders usually turn back at half health or when exposed. Anvil stays in front
  // of a nearby teammate against rival heroes until hurt, then sprints home.
  const screening = h.kind === 'anvil' && foe?.i !== undefined && mateNear300 && !hurt;
  const exposed = h.shieldMax > 0 && h.shield === 0 && h.hp < h.max * 0.75;
  const ready = !exposed && h.hp >= h.max * (raider ? 0.5 : 0.35);
  const roam = !defend && (screening || ready) && s.timer > gap(h, em) / def.speed + 3;

  // Meet heavy attackers just outside the wall ring, or peel a closer threat off the Ember or a teammate.
  const intercept = h.kind === 'anvil' && defend && !hurt && gap(h, em) < LEASH
    ? nearest(s.enemies, em.x, em.y, LEASH + 80, (e) => !e.dead && (
      e.type === 'breaker' || e.elite || gap(e, em) < 110 ||
      s.heroes.some((o) => o !== h && o.team === h.team && o.alive && dist2(e.x, e.y, o.x, o.y) < 75 ** 2)))
    : null;

  // A Forge defending home goes to the most broken Wall, Turret, Shield Generator or Frost Pylon near its Ember to Reforge it,
  // stepping back into its firing band briefly (when Reforge has > 5.5 s left) before walking to the next damaged piece.
  let broken = null;
  if (h.kind === 'forge' && !hurt && h.qCd <= 5.5 && defend) {
    let brokenFrac = Infinity;
    for (const st of s.structs) {
      if (st.team !== h.team || st.hp >= st.max * 0.7 || dist2(st.x, st.y, em.x, em.y) >= LEASH2) continue;
      const f = st.hp / st.max + (st.type === 'spikes' ? 1 : 0);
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
      if (o.alive && o.team !== h.team && dist2(h.x, h.y, o.x, o.y) < SIGHT2) {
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
  if (intercept) {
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
    stopAt = HEROES.patch.q.r * 0.6;
  } else if (outmatched) {
    transit = true; // straight home to its post, shooting back but not stopping to duel
  } else if (roam) {
    const piece = spend && h.kind === 'cog' && !call ? nextPiece(s, h, reserve) : null;
    // The Dart leads the raid. An Anvil goes only as its bodyguard: alone it is too slow to get back out.
    const lead = h.kind === 'anvil' ? dartMate : null;
    const rival = call === 'raid' || (raider && (lead || h.kind === 'dart')) ? raidTarget(s, h) : null;
    // While the Core stands it is worth more than a raid: the Dart and the Anvil go and hold it, and the medic joins them once one is there.
    const core = s.core && call !== 'raid' && (call === 'core' || raider || (h.kind === 'patch' && mateNearCore(2))) ? s.core : null;
    if (piece) {
      goal = em; // every blueprint cell is in build range from the Ember itself
      if (piece.ready) out.build = { type: piece.type, cx: piece.cx, cy: piece.cy };
    } else if (core) {
      goal = core;
      stopAt = CORE_DEF.radius * 0.5;
      // The Anvil is the hero built to stand its ground: it walks into the ring and holds it against whoever comes, where the
      // others back off to their guns' range, and so out of it. It gives the ring up as any raider does: its shield broken,
      // hurt enough to turn for home, or lost: two or more of one rival team hold the ring and no teammate is near. An Anvil
      // that held then would walk in alone to be outnumbered; without it, it fights them from its gun's range as anyone does.
      const lost = ring.lead >= 0 && ring.lead !== h.team && ring.n[ring.lead] >= 2 && !mateNearCore(2.5);
      hold = h.kind === 'anvil' && !lost;
    } else if (s.shrine && raider && call !== 'raid' && em.hp > em.max * 0.5 && h.hp >= h.max * 0.65) {
      goal = s.shrine;
      stopAt = SHRINE_DEF.radius * 0.6;
      transit = h.kind === 'anvil' || foeD >= gun.range * 0.45; // Dart draws back when a rival closes in
    } else if (rival) {
      goal = rival;
      stopAt = gun.range * 0.85;
      if (lead) { // a step ahead of the Dart, between it and what it is raiding
        const t = 50 / (gap(lead, rival) || 1);
        goal = { x: lead.x + (rival.x - lead.x) * t, y: lead.y + (rival.y - lead.y) * t };
        stopAt = 40;
      }
    } else if ((wreck = pickWreck(s, h, em, h.kind === 'dart' ? Infinity : 900))) {
      goal = wreck;
      stopAt = SCAV_RANGE - 15;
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
    if (pick && (!hold || dist2(pick.x, pick.y, s.core.x, s.core.y) < (CORE_DEF.radius + PICK_NEAR_RING) ** 2)) {
      goal = pick;
      stopAt = 0;
    }
  }

  // What to shoot: the weakest hostile unit in range (finish kills), else a rival Turret, Ember or Wall in range.
  const turret = foeD <= gun.range ? null : nearestRivalTurret(s, h, gun.range);
  const target = (foeD <= gun.range ? weakestHostile(s, h, gun.range) : null) || turret || rivalThing(s, h, gun.range);
  if (target) {
    out.aim = Math.atan2(target.y - h.y, target.x - h.x);
    out.fire = true;
  }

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
    out.q = foeD < 90;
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
  } else {
    out.q = foeD < 400;
    for (const st of s.structs) {
      if (st.team === h.team && st.type !== 'spikes' && st.hp < st.max * 0.5) {
        out.r = true;
        break;
      }
    }
  }
  return out;
}
