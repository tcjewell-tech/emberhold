import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSound } from '../public/sound.js';

function mockAudio(t) {
  const storage = new Map(), listeners = new Set(), timers = new Map();
  const contexts = [], sources = [], buffers = [];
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
    storage, contexts, sources, buffers, timers, listeners,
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
