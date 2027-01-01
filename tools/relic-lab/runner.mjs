// Plays bot-only matches for the Relic Lab and writes one JSON line per match to stdout.
//
//   node tools/relic-lab/runner.mjs 200 1            200 matches from seed 1
//   node tools/relic-lab/runner.mjs 200 1 --app      the same, and stops when stdin closes (how the Relic Lab starts it)
//
// Every rule comes from public/. The only thing changed is which offered Relic a bot takes: a seeded random one of
// the three, sent as `pick` in the normal input object. Lines come out in seed order whichever worker finishes first.
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { availableParallelism, constants, setPriority } from 'node:os';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import * as S from '../../public/sim.js';
import { botInput } from '../../public/bots.js';

const LIMIT = 3600; // seconds of match time after which a match counts as unfinished, as in test/balance.test.js
const NOBODY = 3; // `winner` when no team won

// All three teams field the same five heroes, so a match is not decided by who got the better lineup.
// The first is the classic five; the others are the squads of test/balance.test.js, which between them hold every hero.
export const SQUADS = [
  S.HERO_IDS,
  ['cinder', 'dart', 'vesper', 'cog', 'forge'],
  ['anvil', 'prism', 'patch', 'cog', 'loom'],
  ['anvil', 'kestrel', 'patch', 'cog', 'bramble'],
];

/** 0, 1 or 2, from the match seed, the hero's slot and how many Relic drafts it has had. Never touches the match RNG. */
export function randomPick(seed, slot, nth) {
  let x = 0x9e3779b9;
  for (const part of [seed, slot, nth]) { // each part is stirred in fully before the next, so nearby seeds share nothing
    x = Math.imul(x ^ part, 0x85ebca6b);
    x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
    x ^= x >>> 16;
  }
  x = Math.imul(x ^ (x >>> 16), 0x21f0aaad);
  x = Math.imul(x ^ (x >>> 15), 0x735a2d97);
  return Math.floor((((x ^ (x >>> 15)) >>> 0) / 2 ** 32) * 3);
}

/** One match. drafts: [slot, day, offered, offered, offered, which one was taken] in the order they were taken. */
export function playMatch(seed) {
  const squad = SQUADS[seed % SQUADS.length], map = S.MAP_IDS[seed % S.MAP_IDS.length];
  const heroChoices = {};
  for (let i = 0; i < S.TEAMS.length * S.TEAM_SIZE; i++) heroChoices[i] = { kind: squad[i % S.TEAM_SIZE], aspect: 0 };
  const g = S.createGame(seed, { map, heroChoices }), drafts = [], had = g.heroes.map(() => 0);
  while (g.phase !== 'over' && g.t < LIMIT) {
    const taken = [];
    const inputs = g.heroes.map((h) => {
      const inp = botInput(g, h.i);
      if (!h.draft || h.draft.mastery || h.out) return inp;
      const offer = h.draft.choices;
      if (offer.length !== 3) throw new Error(`seed ${seed}: a draft offered ${offer.length} Relics, and the method needs 3`);
      const pick = randomPick(seed, h.i, had[h.i]++);
      taken.push({ h, id: offer[pick], row: [h.i, g.wave, ...offer.map((id) => S.RELIC_IDS.indexOf(id)), pick] });
      return { ...inp, pick, reroll: false };
    });
    S.step(g, inputs, 1 / 60);
    for (const { h, id, row } of taken) {
      if (!S.hasRelic(h, id)) throw new Error(`seed ${seed}: hero ${h.i} did not get ${id}`);
      drafts.push(row);
    }
  }
  return {
    type: 'match', seed, winner: g.winner >= 0 && g.winner !== null ? g.winner : NOBODY, seconds: Math.round(g.t),
    heroes: g.heroes.map((h) => S.ALL_HERO_IDS.indexOf(h.kind)), drafts,
  };
}

/** What the Relic Lab needs to name things. rules: a short fingerprint of the game's own files, so two runs can be told apart. */
function header(matches, seed, workers) {
  const dir = new URL('../../public/', import.meta.url), hash = createHash('sha256');
  for (const f of readdirSync(dir).filter((f) => f.endsWith('.js')).sort()) hash.update(f).update(readFileSync(new URL(f, dir), 'utf8').replaceAll('\r\n', '\n'));
  return {
    type: 'start', matches, seed, workers, rules: hash.digest('hex').slice(0, 8),
    relics: S.RELIC_IDS.map((id) => S.RELICS[id].name), texts: S.RELIC_IDS.map((id) => S.RELICS[id].text),
    duos: Object.values(S.SYNERGIES).map((d) => ({ name: d.name, a: S.RELIC_IDS.indexOf(d.req[0]), b: S.RELIC_IDS.indexOf(d.req[1]), text: d.text })),
    heroes: S.ALL_HERO_IDS.map((id) => S.HEROES[id].name),
  };
}

function main([countArg, seedArg, ...flags]) {
  const matches = Number(countArg), first = Number(seedArg);
  if (!Number.isInteger(matches) || matches < 1 || !Number.isInteger(first) || first < 0 || first + matches > 2 ** 31) {
    console.error('Usage: node runner.mjs <match count, 1 or more> <first seed, 0 or more> [--app]');
    process.exit(2);
  }
  try { setPriority(constants.priority.PRIORITY_BELOW_NORMAL); } catch { /* only a courtesy to whatever else is running */ }
  process.stdout.on('error', () => process.exit(0)); // whoever was reading has gone
  if (flags.includes('--app')) process.stdin.on('error', () => process.exit(0)).on('end', () => process.exit(0)).resume();
  const workers = Math.min(matches, Math.max(1, availableParallelism() >> 1)); // half the cores: the PC stays usable
  const line = (o) => process.stdout.write(`${JSON.stringify(o)}\n`);
  line(header(matches, first, workers));

  const waiting = new Map(); // finished early, held until every seed before it is out
  let next = first, due = first;
  const end = first + matches;
  for (let k = 0; k < workers; k++) {
    const w = new Worker(new URL(import.meta.url), { workerData: 'relic-lab' });
    const more = () => (next < end ? w.postMessage(next++) : w.terminate());
    w.on('error', (e) => { console.error(e.stack ?? e); process.exit(1); });
    w.on('message', (r) => {
      waiting.set(r.seed, r);
      for (; waiting.has(due); due++) {
        line(waiting.get(due));
        waiting.delete(due);
      }
      if (due === end) line({ type: 'end', matches });
      more();
    });
    more();
  }
}

if (!isMainThread && workerData === 'relic-lab') parentPort.on('message', (seed) => parentPort.postMessage(playMatch(seed)));
else if (isMainThread && import.meta.main) main(process.argv.slice(2));
