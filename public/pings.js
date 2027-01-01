import { ECLIPSES, STRUCTS } from './sim.js';

// Screen coordinates, radians clockwise from the positive x axis.
// Half-open sectors share endpoints. Zero belongs to the first sector.
const tau = Math.PI * 2;
const definitions = [
  ['defend', 'Z', 'Defend', 'DEF', 'Defend the Ember!', '#ff5d5d', true],
  ['core', 'X', 'Core', 'CORE', 'Take the Core!', '#ffd84d', false],
  ['raid', 'C', 'Raid', 'RAID', 'Raid enemy Ember!', '#ffb347', false],
  ['build', 'V', 'Build', 'BLD', 'Build here!', '#5ab0ff', false],
  ['heal', 'G', 'Need Heal', 'HEAL', 'Need healing!', '#5fe07f', true],
  ['boss', 'H', 'Boss', 'BOSS', 'Focus the boss!', '#c47dff', true],
];

const angle = (i) => tau * i / definitions.length;
export const PING_WHEEL = Object.freeze(definitions.map((row, index) => {
  const [id, key, label, short, badge, color, urgent] = row;
  return Object.freeze({
    id,
    index,
    key,
    label,
    short,
    badge,
    color,
    angleStart: angle(index),
    angleEnd: angle(index + 1),
    angleMid: angle(index + 0.5),
    urgent,
  });
}));

/** The quick build wheel: a sector for each structure, in the build bar's order. */
export const BUILD_WHEEL = Object.freeze(Object.keys(STRUCTS).map((id, index, all) => Object.freeze(
  { id, index, angleStart: (tau * index) / all.length, angleEnd: (tau * (index + 1)) / all.length, angleMid: (tau * (index + 0.5)) / all.length })));

const byId = new Map(PING_WHEEL.map((slice) => [slice.id, slice]));
const byKey = new Map(PING_WHEEL.map((slice) => [slice.key, slice]));

export function sliceById(id) {
  return byId.get(id) ?? null;
}

/** Accept KeyboardEvent.code ("KeyZ") and single-letter key labels. */
export function sliceByKey(code) {
  if (typeof code !== 'string') return null;
  const key = code.toUpperCase().replace(/^KEY/, '');
  return byKey.get(key) ?? null;
}

export function sliceFromVector(dx, dy, deadzone = 0.25, slices = PING_WHEEL) {
  if (!Number.isFinite(dx) || !Number.isFinite(dy)) return null;
  if (!Number.isFinite(deadzone) || deadzone < 0 || (!dx && !dy)) return null;
  if (Math.hypot(dx, dy) < deadzone) return null;
  const raw = Math.atan2(dy, dx);
  const theta = raw < 0 ? raw + tau : raw;
  // atan2(sin(a), cos(a)) can land a few ulps before a shared edge.
  for (const slice of slices) {
    if (theta < slice.angleEnd - 1e-14) return slice;
  }
  return slices[0];
}

const validTeam = (team) => Number.isSafeInteger(team) && team >= 0;
const validTime = (time) => Number.isFinite(time) && time >= 0;
const positive = (n) => Number.isFinite(n) && n > 0;
const capacity = (n, fallback) => Number.isSafeInteger(n) && n >= 0 ? n : fallback;
const positioned = (p) => Number.isFinite(p?.x) && Number.isFinite(p?.y);
const copy = (entry) => ({ ...entry });
// Repeated 1/60 s steps can leave a few femtoseconds on an expired entry.
const expiryTolerance = 1e-9;

// A team carries a single optional call. Counting down the same call is not a
// new event. Older snapshots have no identity or coordinates, only kind/ttl.
function newCall(was, ping) {
  if (!was || was.kind !== ping.kind) return true;
  if (ping.id != null) return ping.id !== was.id;
  if (ping.createdAt != null) return ping.createdAt !== was.createdAt;
  return ping.by !== was.by || ping.x !== was.x || ping.y !== was.y || ping.ttl > was.ttl;
}

function liveCall(ping) {
  return sliceById(ping?.kind) && (ping.ttl == null || positive(ping.ttl));
}

/**
 * Durations, createdAt and snapshot now are in seconds. A caller can submit
 * local calls with push, or feed authoritative team calls directly. Each team
 * gets its own capacity so other teams cannot crowd out friendly markers.
 *
 * push returns a detached marker or null when refused. active() returns all
 * teams in creation order, while active(team) limits rendering to one team.
 * Use clear() before ingesting a different match, even if its ids overlap.
 * @param {{maxActive?: number, ttl?: number, cooldown?: number}} [options]
 */
export function createPingTracker({ maxActive = 12, ttl = 8, cooldown = 0.6 } = {}) {
  const limit = capacity(maxActive, 12);
  const duration = positive(ttl) ? ttl : 8;
  const delay = validTime(cooldown) ? cooldown : 0.6;
  const calls = [];
  const senders = new Map();
  const observed = new Map();
  let serial = 1;
  let clock = 0;

  function prune() {
    for (let i = calls.length - 1; i >= 0; i--) {
      if (calls[i].ttl <= expiryTolerance) calls.splice(i, 1);
    }
    for (const [key, until] of senders) {
      if (until - clock <= expiryTolerance) senders.delete(key);
    }
  }

  function insert(ping, authoritative, now) {
    if (!limit || !liveCall(ping) || !validTeam(ping.team) || !positioned(ping)) return null;
    const { team, kind, x, y } = ping;
    const by = typeof ping.by === 'string' || Number.isSafeInteger(ping.by) ? ping.by : null;
    // Anonymous server calls have no reliable caller to rate-limit.
    const sender = by == null ? null : team + ':' + by;
    if (!authoritative && sender && senders.get(sender) > clock) return null;

    const exists = (id) => calls.some((call) => call.team === team && call.id === id);
    let id = ping.id;
    if (typeof id === 'string' || Number.isSafeInteger(id)) {
      if (exists(id)) return null;
    } else {
      do {
        id = 'ping-' + serial++;
      } while (exists(id));
    }
    const maxTtl = positive(ping.maxTtl) ? ping.maxTtl : duration;
    const remaining = Math.min(ping.ttl ?? maxTtl, maxTtl);
    const entry = {
      id,
      team,
      kind,
      x,
      y,
      by,
      ttl: remaining,
      maxTtl,
      createdAt: validTime(ping.createdAt) ? ping.createdAt : now,
    };

    const peers = calls.filter((call) => call.team === team);
    if (peers.length >= limit) calls.splice(calls.indexOf(peers[0]), 1);
    calls.push(entry);
    if (!authoritative && sender && delay) senders.set(sender, clock + delay);
    return entry;
  }

  function push(ping) {
    const entry = insert(ping, false, clock);
    return entry ? copy(entry) : null;
  }

  function step(dt) {
    if (!positive(dt)) return;
    clock += dt;
    for (const call of calls) call.ttl -= dt;
    prune();
  }

  function active(team) {
    prune();
    return calls.filter((call) => team == null || call.team === team).map(copy);
  }

  function reconcile(team, ping) {
    const previous = observed.get(team);
    if (previous && !newCall(previous.ping, ping)) {
      // Never lengthen a marker on a repeated or delayed snapshot.
      if (positive(ping.ttl)) previous.entry.ttl = Math.min(previous.entry.ttl, ping.ttl);
      previous.ping = copy(ping);
      return true;
    }
    if (ping.id == null) return false;
    // A caller may already have drawn this id locally. Reconcile the server
    // echo in place without playing the badge or sound a second time.
    const echo = calls.find((call) => call.team === team && call.id === ping.id);
    if (!echo) return false;
    if (positioned(ping)) {
      echo.x = ping.x;
      echo.y = ping.y;
    }
    echo.kind = ping.kind;
    if (positive(ping.ttl)) echo.ttl = Math.min(echo.ttl, ping.ttl);
    observed.set(team, { ping: copy(ping), entry: echo });
    return true;
  }

  /**
   * Return just the new calls for sounds and badges. A fresh call may replace
   * the team's badge before an older marker has faded. Keep both markers.
   * For legacy calls lacking map coordinates, use the team's Ember if known.
   */
  function ingestTeamPings(teams, now = clock) {
    if (!Array.isArray(teams) || !validTime(now)) return [];
    const added = [];
    for (const [team, previous] of observed) {
      if (!liveCall(teams[team]?.ping)) {
        previous.entry.ttl = 0;
        observed.delete(team);
      }
    }
    prune();
    teams.forEach((T, team) => {
      const ping = T?.ping;
      if (!liveCall(ping) || reconcile(team, ping)) return;
      // Invalid coordinates should never be mistaken for a legacy call.
      const legacy = ping.x == null && ping.y == null;
      const pos = legacy ? T.ember : ping;
      if (!positioned(pos)) return;
      const entry = insert({ ...ping, team, x: pos.x, y: pos.y }, true, now);
      if (entry) {
        observed.set(team, { ping: copy(ping), entry });
        added.push(copy(entry));
      }
    });
    return added;
  }

  function clear() {
    calls.length = 0;
    senders.clear();
    observed.clear();
    serial = 1;
    clock = 0;
  }

  return { push, active, step, ingestTeamPings, clear };
}

const feedKinds = new Set([
  'kill', 'pvp', 'ember', 'boss', 'shrine', 'core', 'convoy', 'eclipse', 'streak', 'ping',
]);

const bossNames = {
  colossus: 'Colossus',
  matriarch: 'Hive Matriarch',
  sovereign: 'Ash Sovereign',
  leviathan: 'Iron Leviathan',
  void_weaver: 'Void Weaver',
  chorus: 'The Chorus',
  hollow_star: 'The Hollow Star',
};
const teamNames = ['Amber', 'Azure', 'Jade'];
const teamName = (team) => teamNames[team] ?? 'Team ' + team;
const title = (id) => typeof id === 'string' && id
  ? id.split('_').map((word) => word.charAt(0).toUpperCase() + word.slice(1)).join(' ') : 'Hero';

function heroEvents(prev, next, emit, names, me) {
  for (const [index, hero] of (next.heroes ?? []).entries()) {
    const before = prev.heroes?.[index];
    if (!hero || !before || before.team !== hero.team || before.kind !== hero.kind) continue;
    const by = hero.i ?? index;
    const team = hero.team;
    const name = names[by] ? names[by] + ' (' + title(hero.kind) + ')' : title(hero.kind);
    // The sim credits kills and pvp independently. A skipped snapshot can
    // contain several kills. Never infer a victim from a simultaneous death.
    for (const [counter, kind, noun] of [
      ['kills', 'kill', 'kill'],
      ['pvp', 'pvp', 'rival down'],
    ]) {
      const count = hero.stats?.[counter] - before.stats?.[counter];
      if (!Number.isSafeInteger(count) || count <= 0) continue;
      if (kind === 'kill' && me >= 0 && by !== me) continue;
      const label = kind === 'pvp' && count > 1 ? 'rivals down' : noun;
      const suffix = kind === 'kill' && count > 1 ? 's' : '';
      emit({ kind, team, by, count, text: name + ' · ' + count + ' ' + label + suffix });
    }

    // The reward cadence is five through 20, then every ten. Show the
    // highest milestone crossed even when a snapshot skipped its exact value.
    const streak = hero.streak ?? 0;
    const interval = streak > 20 ? 10 : 5;
    const milestone = Math.floor(streak / interval) * interval;
    if (milestone > (before.streak ?? 0)) {
      emit({ kind: 'streak', team, by, count: milestone, text: name + ' · ' + milestone + ' streak' });
    }
  }
}

function isBoss(enemy) {
  return Boolean(enemy && !enemy.mirage && (enemy.boss === true || Object.hasOwn(bossNames, enemy.type)));
}

function bossEvents(prev, next, emit) {
  if (!Array.isArray(prev.enemies) || !Array.isArray(next.enemies)) return;
  const bosses = (enemies) => new Map(enemies.filter(isBoss).map((e) => [e.id, e]));
  const before = bosses(prev.enemies);
  const after = bosses(next.enemies);
  for (const [id, enemy] of after) {
    if (before.has(id)) continue;
    const name = bossNames[enemy.type] ?? title(enemy.type);
    emit({ kind: 'boss', team: enemy.team, boss: enemy.type, text: name + ' approaching' });
  }
  for (const [id, enemy] of before) {
    if (after.has(id)) continue;
    // Disappearance also happens when an Ember falls. Avoid awarding a kill.
    const name = bossNames[enemy.type] ?? title(enemy.type);
    emit({ kind: 'boss', team: enemy.team, boss: enemy.type, text: name + ' gone' });
  }
}

// FX persist across several snapshots. The previous nextId is the first id
// that could have been issued since then. Small fixture states can omit it.
function freshEffects(prev, next) {
  const fx = next.fx ?? [];
  if (Number.isSafeInteger(prev.nextId)) return fx.filter((f) => f.id >= prev.nextId);
  const seen = new Set((prev.fx ?? []).map((f) => f.id));
  return fx.filter((f) => !seen.has(f.id));
}

function objectiveEvents(prev, next, emit) {
  const reported = new Set();
  function report(kind, team, text) {
    const key = kind + ':' + team;
    if (reported.has(key)) return;
    reported.add(key);
    emit({ kind, team, text });
  }

  // A vanished shrine or Core can simply be dusk. Only credit a team when
  // an effect or a newly acquired Core buff identifies the recipient.
  for (const fx of freshEffects(prev, next)) {
    const team = fx.team;
    if (!validTeam(team)) continue;
    const name = teamName(team);
    switch (fx.kind) {
      case 'capture':
        report('core', team, name + (next.phase === 'night' ? ' earned Core Scrap' : ' took the Core'));
        break;
      case 'shrine':
        report('shrine', team, name + ' claimed the shrine');
        break;
      case 'convoy':
        report('convoy', team, name + ' secured the convoy');
        break;
      case 'fall':
        report('ember', team, name + ' Ember fell');
        break;
    }
  }

  for (const [team, T] of (next.teams ?? []).entries()) {
    const before = prev.teams?.[team];
    if (!T || !before) continue;
    const name = teamName(team);
    if (T.coreBuff > 0 && !before.coreBuff) report('core', team, name + ' took the Core');
    if ((before.alive && T.alive === false) || (before.ember?.hp > 0 && T.ember?.hp <= 0)) {
      report('ember', team, name + ' Ember fell');
    }
  }

  if (!prev.convoy && next.convoy) {
    emit({ kind: 'convoy', text: 'Convoy approaching' });
  } else if (prev.convoy && next.convoy === null && ![...reported].some((key) => key.startsWith('convoy:'))) {
    emit({ kind: 'convoy', text: 'Convoy gone' });
  }

  if (next.eclipse && next.eclipse !== prev.eclipse) {
    emit({ kind: 'eclipse', eclipse: next.eclipse, text: 'Eclipse · ' + (ECLIPSES[next.eclipse]?.name ?? title(next.eclipse)) });
  }
}

function pingEvents(prev, next, myTeam, emit) {
  for (const [team, T] of (next.teams ?? []).entries()) {
    if (myTeam != null && team !== myTeam) continue;
    const ping = T?.ping;
    if (!liveCall(ping) || !newCall(prev.teams?.[team]?.ping, ping)) continue;
    const slice = sliceById(ping.kind);
    emit({ kind: 'ping', team, by: ping.by, ping: ping.kind, text: slice.badge });
  }
}

function crossedMatchBoundary(prev, next) {
  return next.t < prev.t || next.wave < prev.wave ||
    (prev.mapSeed != null && next.mapSeed != null && next.mapSeed !== prev.mapSeed) || // not s.seed: that is the RNG's state and changes with every draw

    (prev.mood != null && next.mood != null && prev.mood !== next.mood);
}

/**
 * A newest-first feed. Feed consecutive authoritative snapshots to observe,
 * once per pair, and advance the fade separately with step(dt) in seconds.
 * Global events are visible to everyone. Orders only reach their own team.
 * observe returns all new entries in emission order, even if the display cap
 * was exceeded. Use items() for the visible subset. names: slot -> the name of
 * the player there, for those to be told by name. me: our slot; the AI kills of
 * the other heroes are then left out.
 * @param {{maxItems?: number, ttl?: number}} [options]
 */
export function createKillFeed({ maxItems = 6, ttl = 7 } = {}) {
  const limit = capacity(maxItems, 6);
  const duration = positive(ttl) ? ttl : 7;
  const events = [];
  let serial = 1;

  function push(event) {
    if (!limit || !feedKinds.has(event?.kind)) return null;
    const maxTtl = event.ttl ?? duration;
    if (!positive(maxTtl)) return null;
    const entry = {
      id: serial++,
      kind: event.kind,
      text: typeof event.text === 'string' ? event.text.slice(0, 120) : title(event.kind),
      ttl: maxTtl,
      maxTtl,
    };
    // Retain only the small display fields. Never retain an entire snapshot.
    if (validTeam(event.team)) entry.team = event.team;
    if (Number.isSafeInteger(event.count)) entry.count = event.count;
    for (const key of ['by', 'boss', 'eclipse', 'ping']) {
      const value = event[key];
      if (typeof value === 'string') entry[key] = value.slice(0, 48);
      else if (Number.isSafeInteger(value)) entry[key] = value;
    }
    events.unshift(entry);
    if (events.length > limit) events.pop();
    return copy(entry);
  }

  function step(dt) {
    if (!positive(dt)) return;
    for (let i = events.length - 1; i >= 0; i--) {
      events[i].ttl -= dt;
      if (events[i].ttl <= expiryTolerance) events.splice(i, 1);
    }
  }

  function clear() {
    events.length = 0;
    serial = 1;
  }

  function observe(prev, next, myTeam, names = {}, me = -1) {
    if (!next) return [];
    if (!prev || crossedMatchBoundary(prev, next)) {
      clear();
      return [];
    }
    const added = [];
    function emit(event) {
      // One line for a hero's AI kills while it lasts, so they do not push the news out.
      const old = event.kind === 'kill' ? events.findIndex((e) => e.kind === 'kill' && e.by === event.by) : -1;
      if (old >= 0) {
        event.count += events.splice(old, 1)[0].count;
        event.text = event.text.replace(/\d+ kills?$/, event.count + ' kills');
      }
      const entry = push(event);
      if (entry) added.push(entry);
    }
    heroEvents(prev, next, emit, names, me);
    bossEvents(prev, next, emit);
    objectiveEvents(prev, next, emit);
    pingEvents(prev, next, myTeam, emit);
    return added;
  }

  return {
    push,
    observe,
    step,
    items: () => events.map(copy),
    clear,
  };
}
