// Run totals count only intervals we observed. Squad shares use the server's
// scoreboard so a reconnect doesn't change the relative contributions.
const bosses = new Set(['colossus', 'matriarch', 'sovereign', 'leviathan', 'void_weaver', 'chorus', 'hollow_star']); // BOSS_IDS, kept here so this module needs no sim
const breakdownKeys = ['gun', 'ability', 'relic', 'struct', 'heal', 'mitigated'];
const MAX_DEATHS = 512;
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

/**
 * Feed consecutive server snapshots, using null for prev on connection. When a snapshot carries
 * matchStats (sim.js), its team totals are the authoritative breakdown and its structure damage
 * replaces the estimate; without it the estimate from hero scores and enemy health stands.
 */
export function createRunTelemetry() {
  const waves = new Map(), samples = [], deaths = [], deathKeys = new Set(), waveMarkers = [];
  let sources, squadDamage, lastSlot, lastT, eliminated, teamBreakdown, authoritative;
  let myWindow, teamWindow, myPeakDps, teamPeakDps, wavesSurvived;

  function reset() {
    waves.clear();
    samples.length = deaths.length = waveMarkers.length = 0;
    deathKeys.clear();
    teamBreakdown = breakdown(null);
    authoritative = false;
    sources = { myGun: 0, myAbilities: 0, structures: 0, teammates: 0 };
    squadDamage = [];
    lastSlot = lastT = null;
    eliminated = false;
    myWindow = teamWindow = myPeakDps = teamPeakDps = wavesSurvived = 0;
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
      reset();
      prev = null;
    }
    const me = next.heroes?.[slot], team = next.teams?.[me?.team];
    if (!me || !team) return;
    const stale = lastT !== null && prev?.t < lastT;
    lastSlot = slot;
    lastT = next.t;
    if (eliminated) return;
    eliminated = team.alive === false;
    squadDamage = squadShares(next.heroes, me.team, eliminated);

    // Wave 0 is opening prep. Wave N covers night N and the following day.
    // As on the results screen, count nights reached, including the last stand.
    const wave = positive(next.wave);
    wavesSurvived = Math.max(wavesSurvived, wave);
    if (!waves.has(wave)) {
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
    if (stale || !was || was.team !== me.team || !Number.isFinite(prev.t) || prev.t > next.t) return;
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
    row.scrapEarned += Number.isFinite(scrap) ? positive(scrap) : gathered;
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
      myPeakDps, teamPeakDps, totalTeamDmg, totalMyDmg, totalScrapEarned, wavesSurvived,
      authoritative, teamBreakdown: { ...teamBreakdown },
      mitigated: teamBreakdown.mitigated, heal: teamBreakdown.heal, relicDmg: teamBreakdown.relic,
      deaths: deaths.map((d) => ({ ...d })),
      teamDeaths: deaths.reduce((n, d) => n + d.ally, 0), enemyDeaths: deaths.reduce((n, d) => n + !d.ally, 0),
      waveMarkers: waveMarkers.map((m) => ({ ...m })),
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
