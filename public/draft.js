// A room's draft before its match: a map vote, one ban a team where teams meet, then the picks. Pure and plain JSON:
// the server runs it (draftAct, draftTick) and sends draftView to the room. Its chance comes from the match's seed alone.
import { ALL_HERO_IDS, HERO_IDS, HERO_ASPECTS, MAP_IDS, TEAM_SIZE, teamOf } from './sim.js';

export const DRAFT_TIME = 20; // seconds for the map vote, and for each ban and pick
const MAP_CHOICES = 3;

/** `list` in the order the seed puts it (mulberry32, its own stream: the match's is not touched). */
function shuffled(list, seed) {
  let state = seed | 0;
  const next = () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(next() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** The hero and Aspect a client asks for, or null if there is no such pair. */
function heroPick(kind, aspect = 0) {
  return ALL_HERO_IDS.includes(kind) && Number.isInteger(aspect) && aspect >= 0 && aspect < HERO_ASPECTS[kind].length ? { kind, aspect } : null;
}

/**
 * teams: how many play (1 to 3). players: the seated, as { slot, name, choice? } (choice: the { kind, aspect } they had
 * picked, which a timeout takes if it is still free). Which team picks first is the seed's.
 */
export function createDraft({ seed, teams, players }) {
  const d = {
    seed: seed | 0, teams, phase: 'map', clock: DRAFT_TIME, maps: shuffled(MAP_IDS, seed).slice(0, MAP_CHOICES), map: null,
    players: {}, order: [], turn: 0, bans: [], picks: {}, hover: null, // hover: the hero the banning player points at
  };
  for (const p of players) {
    d.players[p.slot] = { name: p.name, choice: heroPick(p.choice?.kind, p.choice?.aspect), vote: null, gone: false };
  }
  const first = shuffled(Array.from({ length: teams }, (_, k) => k), seed ^ 0x5eed);
  const seats = first.map((team) => Object.keys(d.players).map(Number).filter((slot) => teamOf(slot) === team).sort((a, b) => a - b));
  // Each team with a player bans one hero (its first seat speaks); a team of bots has nobody to ask. A lone team has no rival.
  if (teams > 1) for (const mine of seats) if (mine.length) d.order.push({ ban: true, slot: mine[0] });
  for (let round = 0; round < TEAM_SIZE; round++) { // seat order that snakes between the teams: A B C, C B A, ...
    for (const mine of round % 2 ? [...seats].reverse() : seats) if (mine[round] !== undefined) d.order.push({ ban: false, slot: mine[round] });
  }
  return d;
}

/** May this slot's team still take the hero: not banned, and nobody on the team has it. */
export function heroFree(d, slot, kind) {
  return !d.bans.includes(kind) && !Object.entries(d.picks).some(([other, p]) => Number(other) !== slot && teamOf(Number(other)) === teamOf(slot) && p.kind === kind);
}

/** Whose turn it is ({ ban, slot }), or null. */
export const draftTurn = (d) => (d.phase === 'ban' || d.phase === 'pick' ? d.order[d.turn] : null);

function phaseOfTurn(d) {
  d.hover = null;
  d.clock = DRAFT_TIME;
  const turn = d.order[d.turn];
  if (turn) d.phase = turn.ban ? 'ban' : 'pick';
  else finish(d);
}

/** Bots take the seats nobody sits in: each the classic hero of its place if the team lacks it, so the usual five stand. */
function finish(d) {
  d.phase = 'done';
  d.clock = 0;
  for (let slot = 0; slot < d.teams * TEAM_SIZE; slot++) {
    if (d.picks[slot]) continue;
    const free = (kind) => heroFree(d, slot, kind);
    d.picks[slot] = { kind: [HERO_IDS[slot % TEAM_SIZE], ...HERO_IDS, ...ALL_HERO_IDS].find(free), aspect: 0 };
  }
}

function closeVote(d) {
  const count = d.maps.map((_, i) => Object.values(d.players).filter((p) => p.vote === i).length);
  const tied = d.maps.filter((_, i) => count[i] === Math.max(...count));
  d.map = tied[(d.seed >>> 0) % tied.length];
  d.turn = 0;
  phaseOfTurn(d);
}

/** The turn's time is up: the ban pointed at, or the pick the player has, else the first free hero. */
function timeOut(d) {
  const { ban, slot } = d.order[d.turn];
  if (ban) {
    if (d.hover) d.bans.push(d.hover);
  } else {
    const want = d.players[slot].choice;
    d.picks[slot] = want && heroFree(d, slot, want.kind) ? { ...want } : { kind: ALL_HERO_IDS.find((k) => heroFree(d, slot, k)), aspect: 0 };
  }
  d.turn++;
  phaseOfTurn(d);
}

/**
 * A player who has dropped is not waited for: the vote goes on without them and their turns time out at once.
 * With everybody gone the clock runs as usual instead, so that one coming back finds their turn still there.
 */
function settle(d) {
  const all = Object.values(d.players);
  const here = all.filter((p) => !p.gone);
  if (all.length && !here.length) return;
  if (d.phase === 'map' && here.every((p) => p.vote !== null)) closeVote(d);
  while (draftTurn(d) && d.players[draftTurn(d).slot].gone) timeOut(d);
}

export function draftTick(d, dt) {
  if (d.phase === 'done' || !(dt > 0)) return;
  settle(d);
  if (d.phase === 'done') return;
  d.clock -= dt;
  if (d.clock > 0) return;
  if (d.phase === 'map') closeVote(d);
  else timeOut(d);
  settle(d);
}

/**
 * What the player in `slot` asks for: { type: 'vote', map: index }, { type: 'choose', kind, aspect } (the hero they
 * mean to have, or point to ban: any time) or { type: 'lock', kind, aspect } (ban or pick it, on their turn).
 * Answers whether it was taken; anything else changes nothing.
 */
export function draftAct(d, slot, action) {
  const player = d.players[slot], turn = draftTurn(d);
  if (!player || player.gone || d.phase === 'done') return false;
  if (action?.type === 'vote') {
    if (d.phase !== 'map' || !Number.isInteger(action.map) || action.map < 0 || action.map >= d.maps.length) return false;
    player.vote = action.map;
    settle(d);
    return true;
  }
  if (action?.type !== 'choose' && action?.type !== 'lock') return false;
  const pick = heroPick(action.kind, action.aspect ?? 0), mine = turn?.slot === slot;
  if (!pick) return false;
  if (action.type === 'choose') {
    if (mine && turn.ban) {
      if (d.bans.includes(pick.kind)) return false;
      d.hover = pick.kind;
    } else player.choice = pick;
    return true;
  }
  if (!mine) return false;
  if (turn.ban) {
    if (d.bans.includes(pick.kind)) return false;
    d.bans.push(pick.kind);
  } else {
    if (!heroFree(d, slot, pick.kind)) return false;
    d.picks[slot] = pick;
    player.choice = pick;
  }
  d.turn++;
  phaseOfTurn(d);
  settle(d);
  return true;
}

/** A player's line has dropped (gone), or they are back. */
export function draftGone(d, slot, gone) {
  if (d.players[slot]) d.players[slot].gone = gone;
  if (gone) settle(d);
}

/** The draft as the player in `you` sees it (-1: a watcher): the choice and the hero pointed at are their own alone. */
export function draftView(d, you = -1) {
  const turn = draftTurn(d);
  return {
    phase: d.phase, clock: Math.max(0, Math.ceil(d.clock)), teams: d.teams, maps: d.maps, map: d.map,
    votes: d.maps.map((_, i) => Object.values(d.players).filter((p) => p.vote === i).length),
    bans: d.bans, picks: d.picks, turn: turn ? { ...turn } : null, hover: turn?.slot === you ? d.hover : null,
    players: Object.fromEntries(Object.entries(d.players).map(([slot, p]) => [slot, { name: p.name, gone: p.gone }])),
    you: d.players[you] ? you : -1, vote: d.players[you]?.vote ?? null, choice: d.players[you]?.choice ?? null,
  };
}
