// node --test tools/relic-lab/runner.test.mjs   (two real matches, each played twice: about half a minute)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { RELIC_IDS } from '../../public/sim.js';
import { playMatch, randomPick } from './runner.mjs';

const SCRIPT = new URL('./runner.mjs', import.meta.url);

test('the three places in an offer are taken equally often, whatever the last or next pick was', () => {
  const places = [0, 0, 0], pairs = Array(9).fill(0), seats = Array(9).fill(0);
  let n = 0;
  for (let seed = 1; seed <= 2000; seed++) for (let slot = 0; slot < 15; slot++) for (let nth = 0; nth < 6; nth++, n++) {
    const pick = randomPick(seed, slot, nth);
    places[pick]++;
    pairs[pick * 3 + randomPick(seed, slot, nth + 1)]++;
    seats[pick * 3 + randomPick(seed, (slot + 1) % 15, nth)]++;
  }
  for (const counts of [places, pairs, seats]) {
    const want = n / counts.length;
    for (const c of counts) assert.ok(Math.abs(c - want) < 4.5 * Math.sqrt(want), `${counts}`);
  }
});

test('a run repeats exactly, comes out in seed order, and matches a match played alone', async () => {
  const child = spawn(process.execPath, [SCRIPT.pathname.replace(/^\/(\w:)/, '$1'), '2', '9'], { stdio: ['ignore', 'pipe', 'inherit'], windowsHide: true });
  let text = '';
  for await (const chunk of child.stdout) text += chunk;
  const [start, a, b, end, ...rest] = text.trim().split('\n').map((l) => JSON.parse(l));
  assert.deepEqual([start.type, start.matches, start.seed, end.type, rest.length], ['start', 2, 9, 'end', 0]);
  assert.equal(start.relics.length, RELIC_IDS.length);
  assert.deepEqual([a, b], [playMatch(9), playMatch(10)]);
  for (const [slot, , ...d] of a.drafts) assert.ok(slot < 15 && new Set(d.slice(0, 3)).size === 3 && d[3] < 3);
});

test('bad numbers are refused', async () => {
  for (const args of [[], ['0', '1'], ['5', 'x'], ['1.5', '1'], ['5', '-1']]) {
    const child = spawn(process.execPath, [SCRIPT.pathname.replace(/^\/(\w:)/, '$1'), ...args], { stdio: 'ignore', windowsHide: true });
    assert.equal(await new Promise((done) => child.on('exit', done)), 2);
  }
});
