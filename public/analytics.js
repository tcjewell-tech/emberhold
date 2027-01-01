// Post-match and replay analytics: awards, role grades, the wave economy, death hotspots and the summary
// lines the end screen shows. Pure and headless: it reads a snapshot (state) and the telemetry summary
// (`createRunTelemetry().summary()`), never the page, the clock or an unseeded random source, so the same match always
// reads the same way, in the browser, in Node and over a replay.
import { ALL_HERO_IDS, HEROES, TEAMS, ARENA, WORLD, teamOf, heroSynergies } from './sim.js';

const num = (v) => (Number.isFinite(v) ? v : 0);
const pos = (v) => Math.max(0, num(v));
const list = (v) => (Array.isArray(v) ? v : []);
const round = (v, places = 0) => { const k = 10 ** places; return Math.round(num(v) * k) / k; };
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const centreDist = (p) => Math.hypot(num(p?.x) - ARENA.x, num(p?.y) - ARENA.y);
const teamName = (t) => TEAMS[t]?.name ?? 'Unknown';
const heroName = (h) => HEROES[h?.kind]?.name ?? 'Hero';
const roleOf = (h) => HEROES[h?.kind]?.role ?? null;
const stats = (h) => h?.stats ?? {};
const teamIndex = (h) => (Number.isInteger(h?.team) ? h.team : Number.isInteger(h?.i) ? teamOf(h.i) : -1);
const emberStands = (state, team) => {
  const T = state?.teams?.[team];
  return Boolean(T) && T.alive !== false && pos(T.ember?.hp) > 0;
};
const minutesOf = (state) => Math.max(0, num(state?.t)) / 60;

/** Real heroes only: a corrupt entry (no kind we know) is skipped rather than allowed to throw. */
function heroesOf(state) {
  return list(state?.heroes)
    .map((h, i) => (h && typeof h === 'object' && ALL_HERO_IDS.includes(h.kind) ? { ...h, i: Number.isInteger(h.i) ? h.i : i } : null))
    .filter(Boolean);
}

/**
 * Orders candidates best first. Equal values go to the hero nearer mid-map (the arena's centre), so a tie never
 * falls to whoever has the lower slot or team; the slot decides only between heroes standing on the same point.
 */
function rank(candidates, value) {
  return candidates
    .map((h) => ({ h, v: num(value(h)), d: centreDist(h) }))
    .sort((a, b) => b.v - a.v || a.d - b.d || a.h.i - b.h.i);
}

export const AWARDS = {
  siegebreaker: { id: 'siegebreaker', name: 'Siegebreaker', desc: 'Most rival heroes taken down', icon: 'sword', tone: 'red' },
  guardian_angel: { id: 'guardian_angel', name: 'Guardian Angel', desc: 'Most healing and repairs', icon: 'heart', tone: 'green' },
  scrap_baron: { id: 'scrap_baron', name: 'Scrap Baron', desc: 'Most Scrap gathered', icon: 'gear', tone: 'gold' },
  boss_slayer: { id: 'boss_slayer', name: 'Boss Slayer', desc: 'Top damage on a team that faced a boss night', icon: 'skull', tone: 'purple' },
  fortress_architect: { id: 'fortress_architect', name: 'Fortress Architect', desc: 'Built the strongest standing defence', icon: 'tower', tone: 'blue' },
  clutch_survivor: { id: 'clutch_survivor', name: 'Clutch Survivor', desc: 'Still standing at the end with the fewest downs', icon: 'shield', tone: 'teal' },
  relic_master: { id: 'relic_master', name: 'Relic Master', desc: 'Most Relics, empowerments and Duo Synergies', icon: 'gem', tone: 'violet' },
  sharpshooter: { id: 'sharpshooter', name: 'Sharpshooter', desc: 'Most damage per shot fired', icon: 'target', tone: 'orange' },
  team_mvp: { id: 'team_mvp', name: 'Team MVP', desc: 'Best all-round performance of the match', icon: 'crown', tone: 'gold' },
};

/** What makes a structure count: its tier and how much of its health is left. */
const structValue = (st) => (st.tier === 3 ? 2.2 : st.tier === 2 ? 1.5 : 1) * (pos(st.max) > 0 ? Math.min(1, pos(st.hp) / st.max) : 1);

/** Each team's standing defence: the summed value of its finished, living pieces, and where they stand. */
function fortresses(state) {
  const byTeam = new Map();
  for (const st of list(state?.structs)) {
    if (!st || st.dead || !Number.isInteger(st.team) || pos(st.wait) > 0 || pos(st.ttl) > 0) continue;
    const f = byTeam.get(st.team) ?? { value: 0, count: 0, x: 0, y: 0 };
    f.value += structValue(st);
    f.count++;
    f.x += num(st.x);
    f.y += num(st.y);
    byTeam.set(st.team, f);
  }
  for (const f of byTeam.values()) { f.x /= f.count; f.y /= f.count; }
  return byTeam;
}

function bossNights(summary, state) {
  const nights = list(summary?.waves).filter((w) => w?.boss).length;
  if (nights) return nights;
  return list(state?.enemies).some((e) => e && /^(colossus|matriarch|sovereign|leviathan|void_weaver|chorus|hollow_star)$/.test(e.type)) ? 1 : 0;
}

const relicScore = (h) => list(h.relics).length + 0.5 * list(h.empowered).length + 2 * heroSynergies({ relics: list(h.relics) }).length;
const perShot = (h) => (pos(h.shotsFired) >= 20 ? pos(stats(h).dmg) / h.shotsFired : 0);

/** One award row, or null when nobody earned it (every candidate scored zero). */
function grant(id, ranked, label) {
  const top = ranked[0];
  if (!top || top.v <= 0) return null;
  const { name, desc, icon, tone } = AWARDS[id];
  return { awardId: id, name, desc, icon, tone, slot: top.h.i, team: teamIndex(top.h), kind: top.h.kind, value: round(top.v, 2), label: label(top) };
}

/**
 * The awards of a finished match. Each goes to one hero, the best by its own measure, ties to the hero nearer
 * mid-map. An award nobody earned (no rival kills, no shots, no boss night) is left out, so the list may be short.
 */
export function computeMatchAwards(state, telemetrySummary) {
  const heroes = heroesOf(state);
  if (!heroes.length) return [];
  const awards = [];
  const add = (row) => row && awards.push(row);

  add(grant('siegebreaker', rank(heroes, (h) => pos(stats(h).pvp)), (t) => `${t.v} rival takedown${t.v === 1 ? '' : 's'}`));
  add(grant('guardian_angel', rank(heroes, (h) => pos(stats(h).heal)), (t) => `${Math.round(t.v)} healed or repaired`));
  add(grant('scrap_baron', rank(heroes, (h) => pos(stats(h).scrap)), (t) => `${Math.round(t.v)} Scrap gathered`));

  const nights = bossNights(telemetrySummary, state);
  if (nights) {
    const facing = heroes.filter((h) => emberStands(state, teamIndex(h)) || pos(state?.wave) >= 5);
    add(grant('boss_slayer', rank(facing, (h) => pos(stats(h).dmg)), (t) => `${Math.round(t.v)} damage across ${nights} boss night${nights === 1 ? '' : 's'}`));
  }

  // Structures carry no builder: the strongest defence is credited to its team's Engineer, else to the
  // teammate standing nearest the middle of that defence.
  const forts = fortresses(state);
  const best = [...forts.entries()].sort((a, b) => b[1].value - a[1].value || centreDist(a[1]) - centreDist(b[1]))[0];
  if (best) {
    const [team, fort] = best;
    const mates = heroes.filter((h) => teamIndex(h) === team);
    const builder = mates.find((h) => roleOf(h) === 'Engineer') ??
      mates.map((h) => ({ h, d: Math.hypot(num(h.x) - fort.x, num(h.y) - fort.y) })).sort((a, b) => a.d - b.d || a.h.i - b.h.i)[0]?.h;
    if (builder) add(grant('fortress_architect', [{ h: builder, v: fort.value }], () => `${fort.count} structure${fort.count === 1 ? '' : 's'} standing`));
  }

  const standing = heroes.filter((h) => h.alive !== false && !h.out && pos(h.hp) > 0 && emberStands(state, teamIndex(h)));
  // Fewest downs first; among equals, the one with more takedowns made the clutch plays.
  add(grant('clutch_survivor', rank(standing, (h) => 1000 - 100 * pos(stats(h).deaths) + pos(stats(h).kills) + pos(stats(h).pvp)),
    (t) => `${pos(stats(t.h).deaths)} down${pos(stats(t.h).deaths) === 1 ? '' : 's'}, still standing`));
  add(grant('relic_master', rank(heroes, relicScore), (t) => `${plural(list(t.h.relics).length, 'Relic')}, ${plural(heroSynergies({ relics: list(t.h.relics) }).length, 'Duo')}`));
  add(grant('sharpshooter', rank(heroes, perShot), (t) => `${round(t.v, 1)} damage a shot`));

  const graded = rank(heroes, (h) => gradeHeroPerformance(h, state).score);
  add(grant('team_mvp', graded, (t) => `${gradeHeroPerformance(t.h, state).grade} grade, ${Math.round(t.v)} points`));
  return awards;
}

/**
 * Per-role benchmarks for a minute of play: a benchmark scores two thirds of the marks on its measure, and CAP of them all. `w` weighs each
 * measure (damage, healing, Scrap, takedowns), `metric` names the one the grade leads with. The benchmarks are
 * the bots' own averages (12 mixed-roster balance matches, seeds 500 to 511; the Thaw roles from the same seeds
 * with the Thaw squads), so playing as well as a bot scores about 67 before downs and the share bonus: a B to an A.
 */
const ROLE_PROFILES = {
  Vanguard: { metric: 'takedowns', label: 'Takedowns a minute', bench: { dmg: 1080, heal: 30, scrap: 2, take: 3.5 }, w: { dmg: 2, heal: 0, scrap: 0, take: 3 } },
  Striker: { metric: 'dmg', label: 'Damage a minute', bench: { dmg: 1030, heal: 10, scrap: 28, take: 4.9 }, w: { dmg: 4, heal: 0, scrap: 1, take: 2 } },
  Medic: { metric: 'heal', label: 'Healing a minute', bench: { dmg: 860, heal: 200, scrap: 22, take: 4.2 }, w: { dmg: 1, heal: 4, scrap: 0.5, take: 0.5 } },
  Engineer: { metric: 'scrap', label: 'Scrap a minute', bench: { dmg: 920, heal: 20, scrap: 17, take: 4.4 }, w: { dmg: 1, heal: 0.5, scrap: 3, take: 0.5 } },
  Support: { metric: 'heal', label: 'Repairs and healing a minute', bench: { dmg: 890, heal: 820, scrap: 27, take: 4.4 }, w: { dmg: 1.5, heal: 3, scrap: 1, take: 0.5 } },
  Pyromancer: { metric: 'dmg', label: 'Damage a minute', bench: { dmg: 1550, heal: 10, scrap: 47, take: 4.7 }, w: { dmg: 4, heal: 0, scrap: 0.5, take: 1.5 } },
  Marksman: { metric: 'dmg', label: 'Damage a minute', bench: { dmg: 1220, heal: 10, scrap: 32, take: 6 }, w: { dmg: 3.5, heal: 0, scrap: 0.5, take: 2 } },
  Controller: { metric: 'takedowns', label: 'Takedowns a minute', bench: { dmg: 1220, heal: 10, scrap: 39, take: 3.6 }, w: { dmg: 2, heal: 0, scrap: 0.5, take: 2.5 } },
  'Bio-Alchemist': { metric: 'heal', label: 'Healing a minute', bench: { dmg: 1480, heal: 270, scrap: 27, take: 5.6 }, w: { dmg: 2, heal: 3, scrap: 0.5, take: 1 } },
  'Aerial Skirmisher': { metric: 'dmg', label: 'Damage a minute', bench: { dmg: 1650, heal: 20, scrap: 35, take: 6.6 }, w: { dmg: 3, heal: 0, scrap: 0.5, take: 2.5 } },
};
const CAP = 1.5; // past one and a half benchmarks a measure stops adding, so one stat cannot carry a grade
const GRADES = [['S', 85], ['A', 65], ['B', 45], ['C', -Infinity]];

/** A team's totals of the per-hero stats, for the share bonus of `gradeHeroPerformance`. */
function teamTotals(state, team) {
  const t = { dmg: 0, heal: 0, scrap: 0, size: 0 };
  for (const h of heroesOf(state)) {
    if (teamIndex(h) !== team) continue;
    t.dmg += pos(stats(h).dmg);
    t.heal += pos(stats(h).heal);
    t.scrap += pos(stats(h).scrap);
    t.size++;
  }
  return t;
}

/**
 * A role-aware grade for one hero: its per-minute damage, healing, Scrap and takedowns, each against its role's
 * benchmark and weighed by what the role is for, less a penalty for downs, plus a bonus for carrying more than its
 * share of the team's main stat. `teamStats` ({ dmg, heal, scrap, size }) defaults to the hero's team in `state`.
 * A hero with no stats, no time played or a kind we do not know grades C with a score of 0, never NaN.
 */
export function gradeHeroPerformance(hero, state, teamStats = null) {
  const profile = ROLE_PROFILES[roleOf(hero)];
  const minutes = minutesOf(state);
  const st = stats(hero);
  const takedowns = pos(st.kills) + 3 * pos(st.pvp);
  const roleMetric = { key: profile?.metric ?? 'none', label: profile?.label ?? 'No role', value: 0 };
  if (!profile || minutes <= 0) return { grade: 'C', score: 0, highlights: [], roleMetric };

  const rate = { dmg: pos(st.dmg) / minutes, heal: pos(st.heal) / minutes, scrap: pos(st.scrap) / minutes, take: takedowns / minutes };
  let weighted = 0, weights = 0;
  for (const key of Object.keys(profile.w)) {
    weighted += profile.w[key] * Math.min(CAP, rate[key] / profile.bench[key]);
    weights += profile.w[key];
  }
  let score = (weighted / weights / CAP) * 100;
  // Each down costs a share of a ten-minute match, so the same five downs weigh less over a long match.
  const deathsPerTen = pos(st.deaths) / Math.max(1, minutes / 10);
  score -= Math.min(30, deathsPerTen * 6);

  const metricKey = { takedowns: 'take', dmg: 'dmg', heal: 'heal', scrap: 'scrap' }[profile.metric];
  const team = teamStats ?? teamTotals(state, teamIndex(hero));
  const teamMain = metricKey === 'take' ? 0 : pos(team?.[metricKey]);
  const share = teamMain > 0 ? pos(st[metricKey]) / teamMain : 0;
  const fair = 1 / Math.max(1, num(team?.size) || 5);
  if (share > fair) score += Math.min(10, ((share - fair) / fair) * 10);
  score = Math.max(0, Math.min(100, score));

  roleMetric.value = round(rate[metricKey], 1);
  const highlights = [];
  if (rate[metricKey] >= profile.bench[metricKey]) highlights.push(`${profile.label}: ${round(rate[metricKey], 1)} (above the ${roleOf(hero)} mark)`);
  if (share >= 0.4) highlights.push(`Carried ${Math.round(share * 100)}% of the team's ${metricKey === 'scrap' ? 'Scrap' : metricKey === 'heal' ? 'healing' : 'damage'}`);
  if (pos(st.pvp) >= 3) highlights.push(`${st.pvp} rival takedowns`);
  if (pos(st.deaths) === 0 && minutes >= 5) highlights.push('Never went down');
  if (hero.alive === false || hero.out) highlights.push('Fell before the end');

  score = round(score);
  return { grade: GRADES.find(([, min]) => score >= min)[0], score, highlights, roleMetric };
}

/**
 * The wave by wave economy from the telemetry summary: Scrap earned against damage dealt (`efficiency`, damage for
 * each Scrap), the Ember's health change each wave, the wave that hurt most and how the run was paced. Empty or
 * missing waves give zeros and an empty list, never NaN. `state` fills in the nights reached when telemetry saw none.
 */
export function analyzeWaveEconomy(telemetrySummary, state = null) {
  const rows = list(telemetrySummary?.waves).filter((w) => w && Number.isFinite(w.wave)).sort((a, b) => a.wave - b.wave);
  let previous = 1, totalScrap = 0, totalDmg = 0, totalSeconds = 0;
  const waves = rows.map((w) => {
    const scrap = pos(w.scrapEarned), dmg = pos(w.teamDmg), hp = Math.min(1, pos(w.emberHpPct));
    const delta = round(hp - previous, 3);
    previous = hp;
    totalScrap += scrap;
    totalDmg += dmg;
    totalSeconds += pos(w.duration);
    // Threat: Ember health lost, more for a boss or an Eclipse night.
    const threat = round(Math.max(0, -delta) * 100 + (w.boss ? 25 : 0) + (w.eclipse ? 15 : 0), 1);
    return { wave: w.wave, scrap, dmg: round(dmg), efficiency: round(scrap > 0 ? dmg / scrap : 0, 2), emberHpPct: round(hp, 3), emberDelta: delta,
      threat, seconds: round(pos(w.duration), 1), boss: w.boss ?? null, eclipse: w.eclipse ?? null };
  });
  const peak = waves.reduce((top, w) => (!top || w.threat > top.threat ? w : top), null);
  const nights = Math.max(waves.length ? waves[waves.length - 1].wave : 0, pos(telemetrySummary?.wavesSurvived), pos(state?.wave));
  return {
    waves,
    totalScrap: round(totalScrap),
    avgScrapPerWave: round(waves.length ? totalScrap / waves.length : 0, 1),
    efficiency: round(totalScrap > 0 ? totalDmg / totalScrap : 0, 2),
    peakThreatWave: peak && peak.threat > 0 ? peak.wave : null,
    emberDeltas: waves.map((w) => w.emberDelta),
    pacing: pacing(waves, totalSeconds, nights),
  };
}

function pacing(waves, totalSeconds, nights) {
  const avgWaveSeconds = round(waves.length ? totalSeconds / waves.length : 0, 1);
  if (waves.length < 2) return { nights, avgWaveSeconds, trend: 'steady', insight: waves.length ? 'Too short a run to read a trend.' : 'No waves recorded.' };
  const third = Math.max(1, Math.floor(waves.length / 3));
  const early = waves.slice(0, third).reduce((n, w) => n + w.emberDelta, 0) / third;
  const late = waves.slice(-third).reduce((n, w) => n + w.emberDelta, 0) / third;
  const trend = late < -0.08 && late < early ? 'collapsing' : late > 0.02 && late > early ? 'recovering' : 'steady';
  const insight = {
    collapsing: `The Ember lost ground faster in the last ${third === 1 ? 'wave' : `${third} waves`}: build up before the late nights.`,
    recovering: 'The Ember was mended faster than it was hurt late on: the defence held.',
    steady: 'Ember health held a steady line from wave to wave.',
  }[trend];
  return { nights, avgWaveSeconds, trend, insight };
}

/** The arena's named zones: the Core ring at mid-map, each Ember's perimeter, and the lanes between. */
const CORE_ZONE = ARENA.r * 0.3;
const PERIMETER = 560;
const HOTSPOT_SPREAD = 200; // deaths closer than this to a hotspot belong to it rather than start their own
export function zoneOf(x, y) {
  if (Math.hypot(x - ARENA.x, y - ARENA.y) <= CORE_ZONE) return 'Center Core';
  let best = null, bestD = PERIMETER;
  for (const T of TEAMS) {
    const d = Math.hypot(x - T.x, y - T.y);
    if (d <= bestD) { best = T; bestD = d; }
  }
  return best ? `${best.name} Perimeter` : 'Outer Lanes';
}

function deathPoint(d) {
  const p = Array.isArray(d) ? { x: d[0], y: d[1], team: d[2], slot: d[3], t: d[4] } : d;
  if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) return null;
  return { x: Math.min(WORLD.w, Math.max(0, p.x)), y: Math.min(WORLD.h, Math.max(0, p.y)), team: Number.isInteger(p.team) ? p.team : -1 };
}

/**
 * Groups death points into at most `clusters` hotspots by k-means, seeded deterministically (points sorted by
 * position, then farthest-point picks from the one nearest mid-map), so the same deaths in any order give the same
 * hotspots. Each is named by the zone its centre lies in. Sorted by count, ties nearer mid-map first.
 */
export function computeDeathHotspots(deaths, clusters = 4) {
  const pts = list(deaths).map(deathPoint).filter(Boolean).sort((a, b) => a.x - b.x || a.y - b.y || a.team - b.team);
  const k = Math.min(pts.length, Math.max(1, Math.floor(num(clusters)) || 1));
  if (!pts.length) return [];

  const centres = [rank(pts.map((p, i) => ({ ...p, i })), () => 0)[0].h];
  while (centres.length < k) {
    let far = null, farD = -1;
    for (const p of pts) {
      const d = Math.min(...centres.map((c) => (p.x - c.x) ** 2 + (p.y - c.y) ** 2));
      if (d > farD) { far = p; farD = d; }
    }
    if (farD < HOTSPOT_SPREAD ** 2) break; // the rest lie within one hotspot of a centre already
    centres.push(far);
  }
  let assign = [];
  for (let iter = 0; iter < 20; iter++) {
    const next = pts.map((p) => {
      let best = 0;
      for (let c = 1; c < centres.length; c++) {
        if ((p.x - centres[c].x) ** 2 + (p.y - centres[c].y) ** 2 < (p.x - centres[best].x) ** 2 + (p.y - centres[best].y) ** 2) best = c;
      }
      return best;
    });
    const settled = next.every((c, i) => c === assign[i]);
    assign = next;
    centres.forEach((c, ci) => {
      const mine = pts.filter((_, i) => assign[i] === ci);
      if (mine.length) centres[ci] = { x: mine.reduce((n, p) => n + p.x, 0) / mine.length, y: mine.reduce((n, p) => n + p.y, 0) / mine.length };
    });
    if (settled) break;
  }

  return centres.map((c, ci) => {
    const mine = pts.filter((_, i) => assign[i] === ci);
    const teamCounts = TEAMS.map((_, t) => mine.filter((p) => p.team === t).length);
    return { zone: zoneOf(c.x, c.y), x: round(c.x), y: round(c.y), count: mine.length, share: round(mine.length / pts.length, 3), teamCounts };
  }).filter((h) => h.count > 0).sort((a, b) => b.count - a.count || centreDist(a) - centreDist(b));
}

/**
 * Everything the post-match summary needs in one object: the MVP, this player's grade, the awards, the death
 * hotspots, the wave economy and a few plain lines that say what happened. `slot` is this player's hero.
 */
export function buildMatchInsights(state, telemetrySummary, slot) {
  const awards = computeMatchAwards(state, telemetrySummary);
  const me = heroesOf(state).find((h) => h.i === slot) ?? null;
  const playerGrade = me ? gradeHeroPerformance(me, state) : null;
  const deaths = list(telemetrySummary?.deaths).length ? telemetrySummary.deaths : list(state?.matchStats?.deaths);
  const hotspots = computeDeathHotspots(deaths);
  const economy = analyzeWaveEconomy(telemetrySummary, state);
  const mvp = awards.find((a) => a.awardId === 'team_mvp') ?? null;

  const lines = [];
  if (me && playerGrade) lines.push(`${heroName(me)} (${roleOf(me)}) graded ${playerGrade.grade}: ${playerGrade.roleMetric.label.toLowerCase()} ${playerGrade.roleMetric.value}.`);
  if (mvp) lines.push(mvp.slot === slot ? 'You were the match MVP.' : `MVP: ${teamName(mvp.team)} ${heroName(mvp)} (${mvp.label}).`);
  const mine = awards.filter((a) => a.slot === slot && a.awardId !== 'team_mvp');
  if (mine.length) lines.push(`Your awards: ${mine.map((a) => a.name).join(', ')}.`);
  const waves = economy.waves.filter((w) => w.wave > 0).length; // wave 0 is the first day, before any night
  if (economy.waves.length) lines.push(`${economy.totalScrap} Scrap${waves ? ` over ${waves} wave${waves === 1 ? '' : 's'}` : ''}, ${economy.efficiency} damage for each Scrap.`);
  if (economy.peakThreatWave !== null) lines.push(`Wave ${economy.peakThreatWave} hit the Ember hardest.`);
  if (hotspots[0] && hotspots[0].count >= 2) lines.push(`Most downs came in ${hotspots[0].zone} (${Math.round(hotspots[0].share * 100)}%).`);
  if (economy.waves.length >= 2) lines.push(economy.pacing.insight);
  return { mvp, playerGrade, awards, hotspots, economy, lines };
}
