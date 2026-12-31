import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  THAW_AMBIENT_THEME_NAMES, THAW_BIOMES, THAW_BOSS_THEME_NAMES, THAW_THEMES, THAW_VARY_PITCH, thawEffects,
} from '../public/sound-thaw.js';

const NAMES = [
  'Pressure Lance', 'Spore Repeater', 'Rivet Carbine',
  'SurgeWave', 'Vortex', 'Rootling', 'Bloom', 'Harpoon', 'Salvo', 'ArcBeacon', 'LampWarmth', 'ScrapPress',
  'Foghorn', 'Tether', 'Obelisk', 'StanceShift', 'RingBreak', 'TideSurge', 'ShroudMeteor', 'Resonance', 'GroveBloom',
];

test('every theme has a tempo, eight full bars and sixteen-step bass and arp', () => {
  assert.deepEqual(Object.keys(THAW_THEMES), [...THAW_AMBIENT_THEME_NAMES, ...THAW_BOSS_THEME_NAMES]);
  assert.deepEqual(THAW_BOSS_THEME_NAMES, ['boss_chorus', 'boss_hollow_star']);
  for (const [name, theme] of Object.entries(THAW_THEMES)) {
    assert.ok(theme.bpm > 0, name);
    assert.match(theme.bass, /^r[rof.]{15}$/, `${name} bass opens on its root`);
    assert.match(theme.arp, /^[0-3.]{16}$/, `${name} arp`);
    assert.equal(theme.bars.length, 8, name);
    for (const [root, intervals, lead] of theme.bars) {
      assert.ok(Number.isInteger(root) && root > 0, name);
      assert.ok(intervals.length === 4 && intervals.every(Number.isInteger), name);
      assert.equal(lead.length, 8, name);
      assert.ok(lead.every((n) => Number.isInteger(n) && n >= 0 && n < 128), name);
    }
  }
});

test('the three new biomes each have a bed', () => {
  assert.deepEqual(THAW_BIOMES, ['marches', 'barge', 'hearthvein']);
});

test('all the effects play finite, positive, well-timed notes', () => {
  const notes = [];
  // The same shapes as sound.js's note, seq and chord.
  const note = (n) => notes.push({ type: 'triangle', to: n.f, at: 0, len: 0.1, vol: 0.2, attack: 0.008, hold: 0, ...n });
  const seq = (fs, step, extra = {}) => fs.forEach((f, k) => f && note({ f, at: k * step, len: step * 1.8, ...extra }));
  const chord = (fs, extra) => fs.forEach((f) => note({ f, ...extra }));
  const effects = thawEffects({ note, seq, chord });
  assert.deepEqual(Object.keys(effects), NAMES);
  for (const name of THAW_VARY_PITCH) assert.ok(NAMES.includes(name), name);
  for (const name of NAMES) {
    notes.length = 0;
    effects[name]();
    assert.ok(notes.length > 0, name);
    for (const n of notes) {
      const what = `${name} ${JSON.stringify(n)}`;
      assert.ok(['sine', 'square', 'triangle', 'sawtooth', 'noise'].includes(n.type), what);
      for (const x of [n.f, n.to, n.len, n.vol]) assert.ok(Number.isFinite(x) && x > 0, what);
      assert.ok(n.f >= 20 && n.to >= 20 && n.vol <= 1, what);
      assert.ok(Number.isFinite(n.at) && n.at >= 0, what);
      assert.ok(n.attack >= 0 && n.attack < n.len, what);
      assert.ok(n.hold === 0 || (n.hold >= n.attack && n.hold < n.len), what);
    }
  }
});
