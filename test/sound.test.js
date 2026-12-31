import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSound, panFromWorld } from '../public/sound.js';
import * as extra from '../public/sound-extra.js';
import { THAW_THEMES } from '../public/sound-thaw.js';

function mockAudio(t, { panner = false } = {}) {
  const storage = new Map(), listeners = new Set(), timers = new Map();
  const contexts = [], sources = [], buffers = [], panners = [];
  function install(key, value) {
    const original = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { configurable: true, value });
    t.after(() => {
      if (original) Object.defineProperty(globalThis, key, original);
      else delete globalThis[key];
    });
  }
  install('localStorage', {
    getItem: key => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, String(value)),
  });
  install('document', {
    hidden: false,
    addEventListener(event, fn) { assert.equal(event, 'visibilitychange'); listeners.add(fn); },
    removeEventListener(event, fn) { assert.equal(event, 'visibilitychange'); listeners.delete(fn); },
  });
  let id = 0;
  install('setInterval', fn => { timers.set(++id, fn); return id; });
  install('clearInterval', key => timers.delete(key));
  const param = () => ({
    value: 0,
    setValueAtTime(v) { assert.ok(Number.isFinite(v)); this.value = v; },
    linearRampToValueAtTime(v) { assert.ok(Number.isFinite(v)); this.value = v; },
    exponentialRampToValueAtTime(v) { assert.ok(Number.isFinite(v) && v > 0); this.end = v; },
  });
  const node = () => ({
    gain: param(), frequency: param(), delayTime: param(), Q: param(),
    connect(to) { this.output = to; },
    start(time) { this.time = time; sources.push(this); },
    stop(time) { assert.ok(time > this.time); },
  });
  install('AudioContext', class {
    constructor() {
      this.currentTime = 0;
      this.sampleRate = 48000;
      this.state = 'suspended';
      this.destination = {};
      if (panner) {
        this.createStereoPanner = () => {
          const p = { pan: param(), connect(to) { this.output = to; } };
          panners.push(p);
          return p;
        };
      }
      contexts.push(this);
    }
    resume() { this.state = 'running'; }
    createBiquadFilter() { return node(); }
    createDelay() { return node(); }
    createGain() { return node(); }
    createDynamicsCompressor() {
      const comp = { threshold: param(), knee: param(), ratio: param(), attack: param(), release: param(), connect(to) { this.output = to; } };
      this.limiter = comp;
      return comp;
    }
    createOscillator() { return node(); }
    createBufferSource() { return node(); }
    createBuffer(_channels, length) {
      const buffer = { getChannelData: () => new Float32Array(length) };
      buffers.push(buffer);
      return buffer;
    }
  });
  return {
    storage, contexts, sources, buffers, timers, listeners, panners,
    advance(seconds) {
      contexts[0].currentTime += seconds;
      for (const fn of timers.values()) fn();
    },
    hide(hidden) {
      document.hidden = hidden;
      for (const fn of listeners) fn();
    },
  };
}

test('new effects synthesize audio and all noise shares the percussion buffer', t => {
  const { sources, buffers, advance } = mockAudio(t);
  const sound = createSound();
  for (const name of [
    'Telegraph', 'Relic', 'Synergy', 'Upgrade', 'Arc', 'Streak', 'Elite', 'Crit', 'Click',
    'Achievement', 'Shrine', 'Frost', 'BossSpawn', 'Blink', 'Pause',
    'Sprint', 'ScrapDrop', 'Tier3', 'Goldrush', 'Unity',
  ]) {
    assert.ok(sound.names.includes(name), name);
    const before = sources.length;
    sound.play(name);
    assert.ok(sources.length > before, name);
    if (['Frost', 'Blink', 'Sprint'].includes(name)) assert.ok(sources.slice(before).some(s => s.buffer), name);
  }
  sound.play('Scattergun');
  sound.play('Hit');
  const before = sources.length;
  sound.music('night');
  for (let i = 0; i < 20; i++) advance(0.025);
  const band = sources.slice(before);
  assert.ok(band.some(s => s.type === 'triangle'));
  assert.ok(band.some(s => s.type === 'square'));
  assert.ok(band.some(s => s.buffer && s.output.frequency.value === 4600), 'hat');
  assert.ok(band.some(s => s.buffer && s.output.frequency.value === 1350), 'snare');
  assert.equal(buffers.length, 1);
  for (const s of sources.filter(s => s.buffer)) assert.equal(s.buffer, buffers[0]);
  sound.stopMusic();
});

test('Sprint sweeps both the filtered noise and the square zip upward', t => {
  const { sources } = mockAudio(t);
  createSound().play('Sprint');
  const noise = sources.find(s => s.buffer);
  const zip = sources.find(s => s.type === 'square');
  assert.equal(noise.output.type, 'bandpass');
  assert.ok(noise.output.frequency.end > noise.output.frequency.value);
  assert.ok(zip.frequency.end > zip.frequency.value);
});

test('ScrapDrop chimes descend and Tier3 rings out an ascending three-note chord', t => {
  const { sources } = mockAudio(t);
  const sound = createSound();
  for (const [name, pitches] of [['ScrapDrop', [1319, 988, 659]], ['Tier3', [587, 740, 880]]]) {
    const before = sources.length;
    sound.play(name);
    const notes = sources.slice(before).filter(s => s.type === 'triangle');
    assert.deepEqual(notes.map(s => s.frequency.value), pitches, name);
    assert.ok(notes[0].time < notes[1].time && notes[1].time < notes[2].time, name);
  }
});

test('Goldrush strikes two rising coin pairs with square accents', t => {
  const { sources } = mockAudio(t);
  createSound().play('Goldrush');
  const tones = sources.filter(s => s.type === 'triangle');
  const strikes = sources.filter(s => s.type === 'square');
  assert.deepEqual(tones.map(s => s.frequency.value), [1047, 1319, 1568, 2093]);
  assert.deepEqual(tones.map(s => s.time), [0, 0.045, 3 * 0.045, 0.18]);
  assert.deepEqual(strikes.map(s => s.time), [tones[0].time, tones[2].time]);
  assert.ok(strikes.every((s, i) => s.frequency.value > tones[i * 2].frequency.value));
});

test('Unity layers four ascending notes with octave accents', t => {
  const { sources } = mockAudio(t);
  createSound().play('Unity');
  const chord = sources.filter(s => s.type === 'triangle');
  const accents = sources.filter(s => s.type === 'square');
  assert.deepEqual(chord.map(s => s.frequency.value), [196, 294, 392, 494]);
  assert.ok(chord.every((s, i) => s.time === i * 0.115));
  assert.deepEqual(accents.map(s => [s.time, s.frequency.value]),
    chord.map(s => [s.time, s.frequency.value * 2]));
});

test('Sprint, ScrapDrop, Tier3, Goldrush and Unity respect mute, gain scaling and per-effect rate limits', t => {
  const { sources, advance } = mockAudio(t);
  const sound = createSound();
  const names = ['Sprint', 'ScrapDrop', 'Tier3', 'Goldrush', 'Unity'];
  sound.toggle();
  for (const name of names) sound.play(name);
  sound.toggle();
  sound.volume(0);
  for (const name of names) sound.play(name);
  assert.equal(sources.length, 0);

  const gains = () => sources.map(s => (s.buffer ? s.output.output : s.output).gain.value);
  sound.volume(1);
  for (const name of names) sound.play(name);
  const full = gains();
  assert.ok(full.length && full.every(v => v > 0));
  advance(0.02);
  for (const name of names) sound.play(name);
  assert.equal(sources.length, full.length);
  advance(0.01);
  sound.volume(0.5);
  for (const name of names) sound.play(name, 0.5);
  assert.deepEqual(gains().slice(full.length), full.map(v => v * 0.25));
});

test('Achievement plays the rising square arpeggio followed by a simultaneous chord', t => {
  const { sources } = mockAudio(t);
  createSound().play('Achievement');
  const arp = sources.slice(0, 6), chord = sources.slice(6);
  assert.deepEqual(arp.map(s => s.frequency.value), [523, 659, 784, 1047, 1319, 1568]);
  assert.ok(arp.every((s, i) => s.type === 'square' && s.time === i * 0.07));
  assert.deepEqual(chord.map(s => s.frequency.value), [523, 784, 1047]);
  assert.ok(chord.every(s => s.time === 0.45));
});

test('bursts are limited per effect, with bounded pitch variation for shots and hits', t => {
  const { sources, advance } = mockAudio(t);
  const sound = createSound();
  sound.play('Click'); // build noise before controlling the pitch draws
  t.mock.method(Math, 'random', () => 0);
  sound.play('Pulse rifle');
  sound.play('Hit');
  const count = sources.length;
  advance(0.02);
  sound.play('Pulse rifle');
  sound.play('Hit');
  assert.equal(sources.length, count);
  advance(0.01);
  Math.random.mock.mockImplementation(() => 1);
  sound.play('Pulse rifle');
  sound.play('Hit');
  assert.deepEqual(sources.filter(s => s.type === 'square').slice(1).map(s => s.frequency.value),
    [720 * 0.97, 720 * 1.03]);
  assert.deepEqual(sources.filter(s => s.buffer).map(s => s.output.frequency.value),
    [2400 * 0.97, 2400 * 1.03]);
});

test('music settings clamp finite numbers, ignore invalid values and persist independently', t => {
  const { storage, contexts } = mockAudio(t);
  const sound = createSound();
  assert.equal(sound.musicVolume(), 0.35);
  assert.equal(sound.musicMuted(), false);
  assert.equal(sound.musicVolume(-0.2), 0);
  assert.equal(sound.musicVolume(1.2), 1);
  assert.equal(sound.musicVolume(0.57), 0.57);
  for (const v of [NaN, Infinity, '0.9', null, undefined]) assert.equal(sound.musicVolume(v), 0.57);
  assert.equal(sound.toggleMusic(), true);
  assert.equal(storage.get('emberhold-music-vol'), '0.57');
  assert.equal(storage.get('emberhold-music-muted'), '1');
  const restored = createSound();
  assert.equal(restored.musicVolume(), 0.57);
  assert.equal(restored.musicMuted(), true);
  assert.equal(restored.muted(), false);
  assert.equal(restored.toggleMusic(), false);
  assert.equal(storage.get('emberhold-music-muted'), '0');
  assert.equal(contexts.length, 0);
});

test('music can be cancelled before unlock or enabled later after a muted start', t => {
  const { storage, contexts, timers, listeners, sources } = mockAudio(t);
  storage.set('emberhold-music-muted', '1');
  const sound = createSound();
  sound.music('menu');
  sound.stopMusic();
  assert.equal(listeners.size, 0);
  assert.equal(contexts.length, 0);
  sound.music('day');
  sound.play('Click');
  assert.equal(sources.length, 1);
  assert.equal(timers.size, 0);
  sound.toggleMusic();
  assert.equal(timers.size, 1);
  const firstBus = sources.find(s => s.type === 'triangle').output.output;
  sound.music('boss');
  assert.equal(firstBus.gain.value, 0);
  assert.equal(timers.size, 1);
  sound.stopMusic();
  assert.equal(timers.size, 0);
  assert.equal(listeners.size, 0);
});

test('music waits for audible play, switches tempo without stacking, and stops for fanfares', t => {
  const { contexts, timers, sources, listeners, advance } = mockAudio(t);
  const sound = createSound();
  assert.equal(sound.musicMode(), 'off');
  sound.music('menu');
  sound.volume(0);
  sound.play('Build');
  sound.volume(1);
  assert.equal(contexts.length, 0);
  assert.equal(timers.size, 0);
  sound.play('Click');
  assert.equal(contexts[0].state, 'running');
  assert.equal(timers.size, 1);
  for (const [mode, bpm] of Object.entries({ menu: 96, day: 112, night: 136, eclipse: 144, boss: 152 })) {
    if (mode !== 'menu') sources.length = 0;
    sound.music(mode);
    const timer = [...timers.keys()];
    sound.music(mode);
    sound.music('unknown');
    sound.music('constructor');
    assert.equal(sound.musicMode(), mode);
    assert.equal(timers.size, 1);
    assert.deepEqual([...timers.keys()], timer);
    assert.equal(listeners.size, 1);
    // Run a whole phrase and check the bass lands on the next downbeat.
    const start = sources.find(s => s.type === 'triangle').time;
    const end = start + 128 * 15 / bpm;
    while (contexts[0].currentTime < end) advance(0.025);
    assert.ok(sources.some(s => s.type === 'triangle' && Math.abs(s.time - end) < 1e-8), mode);
  }
  assert.equal(contexts.length, 1);
  for (const mode of ['victory', 'over', 'off']) {
    sound.music('day');
    sound.music(mode);
    assert.equal(sound.musicMode(), mode);
    assert.equal(timers.size, 0);
    assert.equal(listeners.size, 0);
    sound.play('Victory');
    assert.equal(timers.size, 0);
  }
});

test('pauseMusic silences queued notes, keeps effects live and resumes the same mode only once', t => {
  const { timers, sources, advance, hide } = mockAudio(t);
  const sound = createSound();
  sound.play('Click');
  sound.music('boss');
  const bus = sources.find(s => s.type === 'triangle').output.output;
  assert.equal(timers.size, 1);
  sound.pauseMusic(true);
  sound.pauseMusic(true);
  assert.equal(sound.musicMode(), 'boss');
  assert.equal(sound.musicMuted(), false);
  assert.equal(bus.gain.value, 0);
  assert.equal(timers.size, 0);
  const before = sources.length;
  sound.play('Pause');
  sound.musicVolume(0.6);
  sound.toggle();
  sound.toggle();
  hide(true);
  hide(false);
  advance(10);
  assert.equal(sources.length, before + 2, 'only the two pause tones played');
  assert.equal(timers.size, 0);

  sound.pauseMusic(false);
  assert.equal(sound.musicMode(), 'boss');
  assert.equal(timers.size, 1);
  const timer = [...timers.keys()], resumed = sources.length;
  sound.pauseMusic(false);
  assert.deepEqual([...timers.keys()], timer);
  assert.equal(sources.length, resumed);
  advance(0.1);
  assert.ok(sources.length > resumed);
  assert.equal(bus.gain.value, 0, 'the old queue stays silent');
  sound.pauseMusic(true);
  sound.stopMusic();
  sound.pauseMusic(false);
  assert.equal(timers.size, 0);
});

test('resuming music respects unlock, visibility, mute and volume controls', t => {
  const { contexts, timers, hide } = mockAudio(t);
  const sound = createSound();
  sound.music('day');
  sound.pauseMusic(true);
  sound.pauseMusic(false);
  assert.equal(contexts.length, 0);
  sound.pauseMusic(true);
  sound.play('Pause');
  assert.equal(timers.size, 0);
  for (const block of [
    hide, () => sound.toggle(), () => sound.toggleMusic(),
    blocked => sound.volume(blocked ? 0 : 1),
    blocked => sound.musicVolume(blocked ? 0 : 0.35),
  ]) {
    sound.pauseMusic(true);
    block(true);
    sound.pauseMusic(false);
    assert.equal(timers.size, 0);
    block(false);
    assert.equal(timers.size, 1);
  }
  sound.stopMusic();
});

test('master, music and visibility controls pause or resume one loop and teardown stays stopped', t => {
  const { timers, listeners, sources, hide, advance } = mockAudio(t);
  const sound = createSound();
  hide(true);
  sound.music('day');
  sound.play('Click');
  assert.equal(timers.size, 0);
  hide(false);
  assert.equal(timers.size, 1);
  const bus = sources.find(s => s.type === 'triangle').output.output;
  assert.equal(bus.output.type, 'lowpass');
  sound.volume(0.5);
  sound.musicVolume(0.6);
  assert.equal(bus.gain.value, 0.3);
  sound.toggleMusic();
  assert.equal(bus.gain.value, 0);
  assert.equal(timers.size, 0);
  sound.toggleMusic();
  assert.equal(timers.size, 1);
  hide(true);
  assert.equal(timers.size, 0);
  sound.musicVolume(0);
  hide(false);
  assert.equal(timers.size, 0);
  sound.musicVolume(0.5);
  assert.equal(timers.size, 1);
  sound.toggle();
  assert.equal(timers.size, 0);
  sound.toggle();
  assert.equal(timers.size, 1);
  const before = sources.length;
  advance(120);
  assert.ok(sources.length - before < 10, 'a stalled timer should not replay missed bars');
  sound.stopMusic();
  sound.stopMusic();
  hide(true);
  hide(false);
  sound.play('Build');
  assert.equal(sound.musicMode(), 'off');
  assert.equal(timers.size, 0);
  assert.equal(listeners.size, 0);
});

test('master output routes through a soft limiter when AudioContext supports DynamicsCompressorNode', t => {
  const { contexts } = mockAudio(t);
  createSound().play('Click');
  const lim = contexts[0].limiter;
  assert.ok(lim, 'limiter created');
  assert.equal(lim.threshold.value, -3);
  assert.equal(lim.knee.value, 6);
  assert.equal(lim.ratio.value, 12);
  assert.equal(lim.output, contexts[0].destination);
});

const GUNS = ['Flamethrower', 'Railgun', 'Chakram'];
const GAMEPLAY = [
  'Flame', 'Nova', 'Orbital', 'Snare', 'Reflect', 'Shatter', 'Mortar', 'JumpPad', 'Relay', 'Adjacency',
  'Sapper', 'Hex', 'Burrow', 'Leech', 'Beam', 'Split', 'Convoy', 'Eruption',
];
const UI = ['Ping', 'PingUrgent', 'Blueprint', 'Medal', 'Lore', 'Victory', 'Defeat', 'ScenarioStart', 'ReplayScrub'];
const THAW = [
  'Pressure Lance', 'Spore Repeater', 'Rivet Carbine',
  'SurgeWave', 'Vortex', 'Rootling', 'Bloom', 'Harpoon', 'Salvo', 'ArcBeacon', 'LampWarmth', 'ScrapPress',
  'Foghorn', 'Tether', 'Obelisk', 'StanceShift', 'RingBreak', 'TideSurge', 'ShroudMeteor', 'Resonance', 'GroveBloom',
];
const BOSSES = ['boss_colossus', 'boss_matriarch', 'boss_sovereign', 'boss_leviathan', 'boss_void_weaver', 'boss_chorus', 'boss_hollow_star'];
const BEDS = ['ambient_glacier', 'ambient_ruin', 'ambient_caldera', 'ambient_spire', 'ambient_marches', 'ambient_barge', 'ambient_hearthvein'];
const THEMES = { ...extra.EXTRA_THEMES, ...THAW_THEMES };
// The voice each stem is played on, told apart from the base band's.
const counterOf = (list) => list.filter((s) => s.type === 'sawtooth');
const shakerOf = (list) => list.filter((s) => s.buffer && s.output.frequency.value === 7200);
const subOf = (list) => list.filter((s) => s.type === 'sine' && s.frequency.value < 60 && s.frequency.end === s.frequency.value);

test('every new gun, gameplay and UI effect synthesizes audio and all noise reuses the one buffer', (t) => {
  const { sources, buffers, timers } = mockAudio(t);
  const sound = createSound();
  for (const name of [...GUNS, ...GAMEPLAY, ...UI, ...THAW]) {
    assert.ok(sound.names.includes(name), name);
    const before = sources.length;
    sound.play(name);
    assert.ok(sources.length > before, name);
    for (const s of sources.slice(before)) assert.ok(s.output, `${name} is connected`);
  }
  for (const name of ['Flamethrower', 'Railgun', 'Chakram', 'Eruption', 'Shatter', 'Victory']) assert.ok(sound.names.includes(name));
  assert.equal(buffers.length, 1);
  assert.ok(sources.filter((s) => s.buffer).length > 10);
  for (const s of sources.filter((s) => s.buffer)) assert.equal(s.buffer, buffers[0]);
  assert.equal(timers.size, 0, 'no effect starts a loop');
});

test('Lore rustles with shared noise and plays an ascending sine arpeggio', (t) => {
  const { sources, buffers } = mockAudio(t);
  createSound().play('Lore');
  const page = sources.find((s) => s.buffer);
  assert.ok(page);
  assert.equal(page.buffer, buffers[0]);
  assert.equal(page.output.type, 'bandpass');
  assert.notEqual(page.output.frequency.end, page.output.frequency.value);
  const chimes = sources.filter((s) => s.type === 'sine').sort((a, b) => a.time - b.time);
  assert.ok(chimes.length >= 3);
  for (let i = 1; i < chimes.length; i++) {
    assert.ok(chimes[i].time > chimes[i - 1].time);
    assert.ok(chimes[i].frequency.value > chimes[i - 1].frequency.value);
  }
});

test('new guns get the per-shot pitch variation, and an urgent ping sits higher than a plain one', (t) => {
  const { sources, advance } = mockAudio(t);
  const sound = createSound();
  sound.play('Click');
  t.mock.method(Math, 'random', () => 0);
  sound.play('Railgun');
  const low = sources.filter((s) => s.type === 'square').at(-1).frequency.value;
  advance(0.03);
  Math.random.mock.mockImplementation(() => 1);
  sound.play('Railgun');
  const high = sources.filter((s) => s.type === 'square').at(-1).frequency.value;
  assert.deepEqual([low, high], [420 * 0.97, 420 * 1.03]);
  const lance = [0, 1].map((r) => {
    advance(0.5);
    Math.random.mock.mockImplementation(() => r);
    const before = sources.length;
    sound.play('Pressure Lance');
    return sources.slice(before).find((s) => !s.buffer).frequency.value;
  });
  assert.ok(Math.abs(lance[1] / lance[0] - 1.03 / 0.97) < 1e-9, 'a Thaw gun varies as much');
  const pitch = (name) => {
    const before = sources.length;
    sound.play(name);
    return Math.max(...sources.slice(before).filter((s) => !s.buffer).map((s) => s.frequency.value));
  };
  assert.ok(pitch('PingUrgent') > pitch('Ping'));
});

test('a panned effect goes through one StereoPannerNode with the pan clamped, and centre or junk bypasses it', (t) => {
  const { sources, panners } = mockAudio(t, { panner: true });
  const sound = createSound();
  sound.play('Railgun', 1, 3);
  assert.equal(panners.length, 1);
  assert.equal(panners[0].pan.value, 1);
  assert.equal(panners[0].output.type, 'lowpass', 'the panner feeds the dry and echo bus');
  const voices = sources.map((s) => (s.buffer ? s.output.output : s.output));
  assert.ok(voices.every((g) => g.output === panners[0]), 'every voice of the burst is panned');
  sound.play('Hit', 1, -0.4);
  assert.equal(panners[1].pan.value, -0.4);
  sound.play('Chakram', 1, -9);
  assert.equal(panners[2].pan.value, -1);
  for (const [name, pan] of [['Ping', 0], ['Medal', NaN], ['Relay', '0.5'], ['Snare', Infinity], ['Nova', undefined]]) {
    const before = sources.length;
    sound.play(name, 1, pan);
    assert.equal(panners.length, 3, `${name} with pan ${pan} is not panned`);
    const g = sources[before].buffer ? sources[before].output.output : sources[before].output;
    assert.equal(g.output.type, 'lowpass', name);
  }
});

test('without StereoPannerNode a pan is ignored cleanly, and at volume 0 nothing plays at all', (t) => {
  const { sources, contexts } = mockAudio(t);
  const sound = createSound();
  sound.volume(0);
  for (const name of [...GUNS, ...GAMEPLAY, ...UI]) assert.doesNotThrow(() => sound.play(name, 1, 0.5));
  assert.equal(contexts.length, 0);
  sound.volume(1);
  assert.doesNotThrow(() => sound.play('Railgun', 1, 0.7));
  assert.ok(sources.length > 0);
  assert.ok(sources.every((s) => (s.buffer ? s.output.output : s.output).output.type === 'lowpass'));
});

test('panFromWorld is centred on the camera, reaches ±1 at the view edges and clamps beyond them', () => {
  assert.equal(panFromWorld, extra.panFromWorld, 'sound.js re-exports the one helper');
  assert.equal(panFromWorld(500, 500, 800), 0);
  assert.equal(panFromWorld(900, 500, 800), 1);
  assert.equal(panFromWorld(100, 500, 800), -1);
  assert.equal(panFromWorld(700, 500, 800), 0.5);
  assert.equal(panFromWorld(5000, 500, 800), 1);
  assert.equal(panFromWorld(-5000, 500, 800), -1);
  assert.equal(panFromWorld(NaN, 500, 800), 0);
  assert.equal(panFromWorld(600, NaN, 800), 0);
  assert.equal(panFromWorld(600, 500, NaN), 0);
  assert.equal(panFromWorld(500, 500, 0), 0, 'no view and no offset: centred');
  assert.equal(panFromWorld(600, 500, 0), 0, 'invalid view width: centred');
  assert.equal(panFromWorld(Infinity, 500, 800), 0, 'non-finite position: centred');
});

test('intensity clamps finite numbers, ignores anything else, and its stems rise smoothly through their bands', (t) => {
  mockAudio(t);
  const sound = createSound();
  assert.equal(sound.intensity(), 0);
  assert.equal(sound.intensity(0.5), 0.5);
  assert.equal(sound.intensity(2), 1);
  assert.equal(sound.intensity(-1), 0);
  assert.equal(sound.intensity(0.3), 0.3);
  for (const v of [NaN, Infinity, -Infinity, '0.9', null, undefined, {}]) assert.equal(sound.intensity(v), 0.3, String(v));

  assert.deepEqual(extra.stemLevels(0), { sub: 0, perc: 0, counter: 0 });
  assert.deepEqual(extra.stemLevels(1), { sub: 1, perc: 1, counter: 1 });
  assert.deepEqual(extra.stemLevels(NaN), { sub: 0, perc: 0, counter: 0 });
  let last = extra.stemLevels(0);
  for (let x = 0.05; x <= 1; x += 0.05) {
    const now = extra.stemLevels(x);
    for (const k of ['sub', 'perc', 'counter']) assert.ok(now[k] >= last[k], `${k} never falls as intensity rises`);
    last = now;
  }
  let mix = 0;
  const path = [];
  for (let k = 0; k < 200; k++) path.push(mix = extra.easeIntensity(mix, 1));
  assert.ok(path[0] < 0.1, 'no jump');
  assert.ok(path.every((v, k) => v <= 1 && (k === 0 || v >= path[k - 1])));
  assert.equal(path.at(-1), 1);
  assert.ok(extra.easeIntensity(1, 0) > 1 - extra.easeIntensity(0, 1), 'tension lingers on the way down');
});

test('high intensity layers sub-bass, shakers and a counter-melody on the loop; none play at 0', (t) => {
  const { sources, advance } = mockAudio(t);
  const sound = createSound();
  sound.play('Click');
  sound.music('night');
  for (let k = 0; k < 160; k++) advance(0.025);
  assert.ok(sources.length > 50, 'the band played');
  assert.equal(counterOf(sources).length, 0);
  assert.equal(shakerOf(sources).length, 0);
  assert.equal(subOf(sources).length, 0);

  assert.equal(sound.intensity(0.9), 0.9);
  sources.length = 0;
  for (let k = 0; k < 240; k++) advance(0.025);
  const counter = counterOf(sources), shaker = shakerOf(sources), sub = subOf(sources);
  assert.ok(counter.length > 4 && shaker.length > 4 && sub.length > 4, 'every stem joined');
  const gain = (s) => (s.buffer ? s.output.output : s.output).gain.value;
  assert.ok(gain(counter[0]) < gain(counter.at(-1)), 'the counter-melody swells in rather than cutting in');
  assert.ok(shaker.every((s) => s.buffer === sources.find((x) => x.buffer).buffer));

  // A low setting brings the sub-bass in alone.
  sound.intensity(0.4);
  for (let k = 0; k < 2000; k++) advance(0.025);
  sources.length = 0;
  for (let k = 0; k < 120; k++) advance(0.025);
  assert.ok(subOf(sources).length > 0);
  assert.equal(counterOf(sources).length, 0);
  sound.stopMusic();
});

test('each boss leitmotif and biome bed loops at its own tempo; beds have no kit, bosses do', (t) => {
  const { contexts, timers, sources, buffers, advance } = mockAudio(t);
  const sound = createSound();
  for (const name of [...BOSSES, ...BEDS, 'boss', 'menu', 'day', 'night', 'eclipse']) assert.ok(sound.themes.includes(name), name);
  for (const name of ['victory', 'over', 'off']) assert.ok(!sound.themes.includes(name));
  sound.play('Click');
  for (const name of [...BOSSES, ...BEDS]) {
    sources.length = 0;
    sound.music(name);
    assert.equal(sound.musicMode(), name);
    assert.equal(timers.size, 1);
    const theme = THEMES[name];
    const start = sources.find((s) => s.type === 'triangle').time;
    assert.equal(sources.find((s) => s.type === 'triangle').frequency.value, 440 * 2 ** ((theme.bars[0][0] - 69) / 12), `${name} opens on its root`);
    const end = start + theme.bars.length * 16 * 15 / theme.bpm;
    while (contexts[0].currentTime < end) advance(0.025);
    assert.ok(sources.some((s) => s.type === 'triangle' && Math.abs(s.time - end) < 1e-8), `${name} comes round to its downbeat`);
    const noise = sources.filter((s) => s.buffer);
    if (BEDS.includes(name)) assert.equal(noise.length, 0, `${name} is drumless`);
    else assert.ok(noise.length > 20, `${name} has its kit`);
  }
  assert.ok(sources.filter((s) => s.type === 'sine').length >= 3, 'the bed holds a pad');
  sound.music('boss');
  assert.equal(sound.musicMode(), 'boss');
  assert.equal(timers.size, 1);
  sound.stopMusic();
  assert.equal(timers.size, 0);
  assert.equal(buffers.length, 1);
});

test('biome swaps the day loop for its bed, ignores unknown maps and clears on null', (t) => {
  const { sources, timers } = mockAudio(t);
  const sound = createSound();
  const root = (midi) => 440 * 2 ** ((midi - 69) / 12);
  const firstBass = () => sources.find((s) => s.type === 'triangle').frequency.value;
  assert.equal(sound.biome('glacier'), 'glacier', 'set before the music starts');
  sound.play('Click');
  sound.music('day');
  assert.equal(firstBass(), root(40));
  assert.equal(sound.musicMode(), 'day');
  for (const junk of ['atlantis', 'constructor', '', 7, undefined]) assert.equal(sound.biome(junk), 'glacier');
  sources.length = 0;
  assert.equal(sound.biome('caldera'), 'caldera');
  assert.equal(timers.size, 1);
  assert.equal(firstBass(), root(36));
  for (const id of ['marches', 'barge', 'hearthvein']) {
    sources.length = 0;
    assert.equal(sound.biome(id), id);
    assert.equal(timers.size, 1);
    assert.equal(firstBass(), root(THAW_THEMES[`ambient_${id}`].bars[0][0]), `${id} plays its own bed`);
  }
  sources.length = 0;
  assert.equal(sound.biome(null), null);
  assert.equal(firstBass(), root(38), 'the plain day theme again');
  sound.music('night');
  sources.length = 0;
  sound.biome('spire');
  assert.equal(sources.length, 0, 'a biome change leaves the night loop alone');
  sound.stopMusic();
  assert.equal(timers.size, 0);
});

test('Victory and Defeat fanfares play once without a loop, and Defeat falls where Victory climbs', (t) => {
  const { sources, timers, advance } = mockAudio(t);
  const sound = createSound();
  const melodyOf = (name) => {
    const before = sources.length;
    sound.play(name);
    return sources.slice(before).filter((s) => !s.buffer && s.time < 1.2 && s.frequency.value > 250);
  };
  const win = melodyOf('Victory').filter((s) => s.type === 'square');
  assert.ok(win.length >= 6);
  assert.ok(win.at(-1).frequency.value > win[0].frequency.value);
  const lose = melodyOf('Defeat').filter((s) => s.type === 'triangle');
  assert.ok(lose.length >= 4);
  assert.ok(lose.at(-1).frequency.value < lose[0].frequency.value);
  assert.equal(extra.stingerFor(true), 'Victory');
  assert.equal(extra.stingerFor(false), 'Defeat');
  for (const [mode, won] of [['victory', true], ['over', false]]) {
    sound.music('night');
    sound.music(mode);
    assert.equal(timers.size, 0);
    advance(0.05); // past the per-effect rate limit
    const before = sources.length;
    const { stinger } = sound;
    stinger(won);
    assert.ok(sources.length > before);
    assert.equal(timers.size, 0, 'the stinger leaves no timer behind');
  }
});
