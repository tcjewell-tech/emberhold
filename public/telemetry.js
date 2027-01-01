// Run totals count only intervals we observed. Squad shares use the server's
// scoreboard so a reconnect doesn't change the relative contributions.
import { BOSS_IDS, computeTrioResonances, heroSynergies } from './sim.js';
import { classicKit } from './campaign.js';
import { STAGE_NIGHTS } from './expedition.js';

const bosses = new Set(BOSS_IDS);
const breakdownKeys = ['gun', 'ability', 'relic', 'struct', 'heal', 'mitigated'];
const MAX_DEATHS = 512;
const MAX_DOWNS = 20; // of our hero, on the timeline: everything else there can happen only once
const defenses = new Set(['turret', 'spikes', 'frost', 'mortar', 'arc_beacon']);
const abilities = new Set(['ring', 'ult', 'fix', 'nova', 'orbital', 'snare', 'reflect']);
const windowSeconds = 5;
const positive = (n) => Number.isFinite(n) && n > 0 ? n : 0;
const health = (e) => positive(e.hp) + positive(e.shield);

// Snapshots don't identify the attacker. Subtract all heroes' credited damage
// once across the arena, then allocate the remainder in proportion to HP and
// shield lost near our defenses. Missing enemies have no known final HP.
function structureDamage(prev, next, team, heroDamage) {
  if (!prev.enemies?.length || !next.enemies?.length) return 0;
  const local = next.structs?.filter((s) => s.team === team && s.hp > 0 && !(s.wait > 0) && defenses.has(s.type));
  if (!local?.length) return 0;
  const before = new Map(prev.enemies.map((e) => [e.id, health(e)]));
  let total = 0, nearby = 0;
  for (const e of next.enemies) {
    const lost = positive(before.get(e.id) - health(e));
    if (!lost) continue;
    total += lost;
    if (local.some((s) => (s.x - e.x) ** 2 + (s.y - e.y) ** 2 <= 320 ** 2)) nearby += lost;
  }
  // Both counters are sent to hundredths. Don't report floating-point
  // subtraction noise as a structure hit when the counters balance.
  const residual = Math.round((total - heroDamage) * 100) / 100;
  return residual > 0 ? residual * (nearby / total) : 0;
}

function squadShares(heroes, team, eliminated) {
  // Respawning heroes still contribute. Elimination marks the entire squad
  // out at once, but its final scoreboard is still useful after the run.
  const squad = heroes.filter((h) => h.team === team && (!h.out || eliminated));
  const total = squad.reduce((sum, h) => sum + positive(h.stats?.dmg), 0);
  return squad.map((h) => {
    const dmg = positive(h.stats?.dmg);
    return { kind: h.kind, dmg, pct: total ? 100 * (dmg / total) : 0 };
  });
}

// The server's own per-team totals (sim.js matchStats), copied with every number made safe.
function breakdown(stats) {
  const out = {};
  for (const key of breakdownKeys) out[key] = positive(stats?.[key]);
  return out;
}

const csvCell = (v) => (typeof v === 'number' ? String(Math.round(v * 100) / 100) : /[",\n]/.test(String(v ?? '')) ? `"${String(v).replace(/"/g, '""')}"` : String(v ?? ''));

/** What a hero and its team have reached, each as [kind, id]: Relics, the empowered ones, Duos, Trios, the best tier built. */
function reached(s, h) {
  const tier = (s.structs ?? []).reduce((top, st) => (st.team === h.team ? Math.max(top, st.tier ?? 1) : top), 1);
  return [
    ...(h.relics ?? []).map((id) => ['relic', id]), ...(h.empowered ?? []).map((id) => ['empowered', id]),
    ...heroSynergies(h).map((id) => ['duo', id]),
    ...(classicKit(s) ? [] : computeTrioResonances(h).active.map((id) => ['trio', id])), // Book I's missions have no Trios
    ...[2, 3].filter((n) => tier >= n).map((n) => ['tier', n]),
  ];
}

/** The nights an Ember was held, at the end of a match or at the last sight of a team that fell. The one it fell in was not, whoever won: the clock stands at nothing all night, and dawn winds it up. */
export const nightsHeld = (s) => (s.timer > 0 ? s.wave : Math.max(0, s.wave - 1));

/**
 * Feed consecutive server snapshots, using null for prev on connection. When a snapshot carries
 * matchStats (sim.js), its team totals are the authoritative breakdown and its structure damage
 * replaces the estimate; without it the estimate from hero scores and enemy health stands.
 */
export function createRunTelemetry() {
  const waves = new Map(), samples = [], deaths = [], deathKeys = new Set(), waveMarkers = [];
  const milestones = [], downs = [], known = new Set(); // known: every milestone reached, those from before we watched too
  let opensByDay, nightsBefore; // of the first wave we saw: whether it was a day, and the nights of an Expedition's earlier stages
  let sources, squadDamage, lastSlot, lastT, lastSeed, eliminated, teamBreakdown, authoritative;
  let myWindow, teamWindow, myPeakDps, teamPeakDps, wavesSurvived, held, seenTo, earlierDowns;

  function reset() {
    waves.clear();
    samples.length = deaths.length = waveMarkers.length = milestones.length = downs.length = 0;
    deathKeys.clear();
    known.clear();
    teamBreakdown = breakdown(null);
    authoritative = false;
    sources = { myGun: 0, myAbilities: 0, structures: 0, teammates: 0 };
    squadDamage = [];
    lastSlot = lastT = lastSeed = null;
    opensByDay = false;
    nightsBefore = 0;
    eliminated = false;
    myWindow = teamWindow = myPeakDps = teamPeakDps = wavesSurvived = held = seenTo = earlierDowns = 0;
  }

  /** was: our hero a snapshot ago, or null after a gap. What came in a gap came at a time we do not know, maybe by a bot's hand: it is known, not marked. */
  function recordMilestones(next, me, was) {
    const mark = (kind, id) => ({ kind, id, t: next.t, wave: positive(next.wave), day: next.phase === 'day' });
    for (const [kind, id] of reached(next, me)) {
      if (known.has(`${kind}:${id}`)) continue;
      known.add(`${kind}:${id}`);
      if (was) milestones.push(mark(kind, id));
    }
    if (!(me.stats?.deaths > was?.stats?.deaths)) return;
    downs.push(mark('down', null));
    if (downs.length > MAX_DOWNS) { downs.shift(); earlierDowns++; }
  }

  function recordPeak(t, myDmg, teamDmg) {
    while (samples.length && t - samples[0].t > windowSeconds) {
      const old = samples.shift();
      myWindow -= old.myDmg;
      teamWindow -= old.teamDmg;
    }
    if (!teamDmg) return;
    samples.push({ t, myDmg, teamDmg });
    myWindow += myDmg;
    teamWindow += teamDmg;
    myPeakDps = Math.max(myPeakDps, myWindow / windowSeconds);
    teamPeakDps = Math.max(teamPeakDps, teamWindow / windowSeconds);
  }

  function observe(prev, next, slot) {
    if (!Number.isFinite(next?.t)) return;
    if (lastT !== null && (slot !== lastSlot || next.t < lastT)) {
      // A mission taken back to its checkpoint: what came before that still came.
      const kept = slot === lastSlot && Number.isFinite(next.mapSeed) && next.mapSeed === lastSeed ? [...milestones, ...downs].filter((m) => m.t <= next.t) : [];
      reset();
      for (const m of kept) (m.kind === 'down' ? downs : milestones).push(m);
      for (const m of milestones) known.add(`${m.kind}:${m.id}`);
      prev = null;
    }
    const me = next.heroes?.[slot], team = next.teams?.[me?.team];
    if (!me || !team) return;
    const stale = lastT !== null && prev?.t < lastT;
    lastSlot = slot;
    lastT = next.t;
    lastSeed = next.mapSeed;
    if (eliminated) return;
    eliminated = team.alive === false;
    seenTo = next.t;
    squadDamage = squadShares(next.heroes, me.team, eliminated);

    // Wave 0 is opening prep. Wave N covers night N and the following day.
    // As on the results screen, count nights reached, including the last stand.
    const wave = positive(next.wave);
    wavesSurvived = Math.max(wavesSurvived, wave);
    held = eliminated && !waves.size ? null : nightsHeld(next); // it fell before we watched: on which night we cannot know
    if (!waves.has(wave)) {
      if (!waveMarkers.length) {
        opensByDay = next.phase === 'day';
        nightsBefore = next.expedition ? next.expedition.stage * STAGE_NIGHTS : 0;
      }
      waveMarkers.push({ wave, t: next.t });
      waves.set(wave, { wave, duration: 0, teamDmg: 0, myDmg: 0, scrapEarned: 0, kills: 0, emberHpPct: 0, eclipse: null, boss: null });
    }
    const row = waves.get(wave), ember = next.march ?? team.ember; // a March's one Ember rides its Cradle
    row.emberHpPct = ember?.max > 0 ? Math.min(1, positive(ember.hp) / ember.max) : 0;
    row.eclipse ??= next.eclipse ?? (next.solar ? 'solar_flare' : null);
    row.boss ??= next.enemies?.find((e) => e.hp > 0 && bosses.has(e.type))?.type ?? null;

    const stats = next.matchStats?.teams?.[me.team];
    if (stats) {
      authoritative = true;
      teamBreakdown = breakdown(stats);
    }
    recordDeaths(next.matchStats?.deaths, me.team, slot);

    const was = prev?.heroes?.[slot];
    const gap = stale || !was || was.team !== me.team || !Number.isFinite(prev.t) || prev.t > next.t;
    recordMilestones(next, me, gap ? null : was);
    if (gap) return;
    let myDmg = 0, teammates = 0, allHeroes = 0, gathered = 0;
    for (const [i, hero] of next.heroes.entries()) {
      const old = prev.heroes[i]?.stats;
      const dmg = positive(hero.stats?.dmg - old?.dmg);
      allHeroes += dmg;
      if (hero.team !== me.team) continue;
      if (i === slot) myDmg = dmg;
      else teammates += dmg;
      gathered += positive(hero.stats?.scrap - old?.scrap);
    }
    const ability = next.fx?.some((f) => f.id >= prev.nextId &&
      ((f.owner === slot && abilities.has(f.kind)) || (f.kind === 'arc' && f.team === me.team)));
    const before = prev.matchStats?.teams?.[me.team];
    const structures = stats && before ? positive(stats.struct - before.struct) : structureDamage(prev, next, me.team, allHeroes);
    const teamDmg = myDmg + teammates + structures;
    sources[ability ? 'myAbilities' : 'myGun'] += myDmg;
    sources.teammates += teammates;
    sources.structures += structures;

    const scrap = team.scrap - prev.teams?.[me.team]?.scrap;
    // shortcut: Scrap spent in the same snapshot still hides other income (bounties, Relays); a server-side total would end that.
    row.scrapEarned += Math.max(positive(scrap), gathered);
    row.kills += positive(me.stats?.kills - was.stats?.kills);
    row.duration += positive(next.t - prev.t);
    row.myDmg += myDmg;
    row.teamDmg += teamDmg;
    recordPeak(next.t, myDmg, teamDmg);
  }

  // The server keeps the last 64 downs; we keep every one we saw, once each.
  function recordDeaths(list, team, slot) {
    if (!Array.isArray(list)) return;
    for (const d of list) {
      if (!Array.isArray(d) || d.length < 5) continue;
      const [x, y, dTeam, dSlot, t] = d, key = `${dSlot}:${t}`;
      if (deathKeys.has(key)) continue;
      deathKeys.add(key);
      deaths.push({ x, y, team: dTeam, slot: dSlot, t, ally: dTeam === team, me: dSlot === slot });
      if (deaths.length > MAX_DEATHS) deathKeys.delete(`${deaths[0].slot}:${deaths.shift().t}`);
    }
  }

  function summary() {
    let totalTeamDmg = 0, totalMyDmg = 0, totalScrapEarned = 0;
    const timeline = Array.from(waves.values(), (row) => {
      totalTeamDmg += row.teamDmg;
      totalMyDmg += row.myDmg;
      totalScrapEarned += row.scrapEarned;
      const seconds = Math.max(1, row.duration);
      return { ...row, myDps: row.myDmg / seconds, teamDps: row.teamDmg / seconds };
    });
    return {
      waves: timeline, sources: { ...sources }, squadDamage: squadDamage.map((h) => ({ ...h })),
      myPeakDps, teamPeakDps, totalTeamDmg, totalMyDmg, totalScrapEarned, wavesSurvived, nightsHeld: held,
      authoritative, teamBreakdown: { ...teamBreakdown },
      mitigated: teamBreakdown.mitigated, heal: teamBreakdown.heal, relicDmg: teamBreakdown.relic,
      deaths: deaths.map((d) => ({ ...d })),
      teamDeaths: deaths.reduce((n, d) => n + d.ally, 0), enemyDeaths: deaths.reduce((n, d) => n + !d.ally, 0),
      waveMarkers: waveMarkers.map((m) => ({ ...m })), seenTo, // when each wave began, and when the last one ended for us
      milestones: [...milestones, ...downs].sort((a, b) => a.t - b.t).map((m) => ({ ...m })), earlierDowns, opensByDay, nightsBefore,
    };
  }

  /** One row a wave, header first, for a CSV export or an analytics table. */
  function csvRows() {
    const head = ['wave', 'duration', 'teamDmg', 'myDmg', 'teamDps', 'myDps', 'scrapEarned', 'kills', 'emberHpPct', 'eclipse', 'boss'];
    return [head, ...summary().waves.map((row) => head.map((k) => row[k] ?? ''))];
  }

  /** Everything the end screen's analytics tabs show, with the waves as CSV text. */
  function buildReport() {
    return { ...summary(), csv: csvRows().map((row) => row.map(csvCell).join(',')).join('\n') };
  }

  reset();
  return { observe, summary, reset, csvRows, buildReport };
}
