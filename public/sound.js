// Emberhold's score and effects, made on the spot from tones and filtered noise.
// Everything runs through a low-pass filter and a short echo so it sits soft rather than shrill.
// The newer effects, the boss leitmotifs, the biome beds and the adaptive stems are in sound-extra.js.
// The Thaw's beds, boss themes and effects are in sound-thaw.js.
// The campaign's loops, horn-calls and chimes are in campaign-sound.js.
import {
  EXTRA_THEMES, EXTRA_VARY_PITCH, BIOMES, cleanPan, easeIntensity, extraEffects, stemLevels, stemNotes, stingerFor,
} from './sound-extra.js';
import { THAW_THEMES, THAW_VARY_PITCH, THAW_BIOMES, thawEffects } from './sound-thaw.js';
import { CAMPAIGN_SOUNDS, CAMPAIGN_THEMES } from './campaign-sound.js';

export { panFromWorld } from './sound-extra.js';

// MIDI pitches. Each bar pairs a bass root and chord intervals with eight lead
// notes (0 rests). Each bass letter (root, fifth, octave) or chord index
// triggers on a sixteenth. Dots leave space.
const major = [0, 4, 7, 12], minor = [0, 3, 7, 12], seventh = [0, 4, 7, 10];
const themes = {
  menu: {
    bpm: 96, warm: true, bass: 'r.......f...o...', arp: '0...1.2.3...2.1.',
    bars: [
      [36, major, [76, 0, 79, 0, 84, 0, 83, 79]],
      [33, minor, [81, 0, 0, 76, 0, 0, 72, 0]],
      [29, major, [69, 0, 72, 0, 76, 0, 74, 72]],
      [31, seventh, [71, 0, 0, 74, 0, 79, 0, 0]],
      [36, major, [76, 0, 79, 0, 84, 0, 88, 0]],
      [33, minor, [86, 84, 0, 81, 0, 0, 76, 0]],
      [29, major, [77, 0, 81, 0, 79, 0, 76, 0]],
      [31, seventh, [74, 0, 0, 71, 72, 0, 0, 0]],
    ],
  },
  day: {
    bpm: 112, bass: 'r.....f.o...f...', arp: '..0.1.2...3.2.1.',
    bars: [
      [38, major, [74, 0, 78, 81, 0, 86, 0, 81]],
      [33, major, [85, 0, 81, 0, 76, 0, 0, 76]],
      [35, minor, [78, 0, 83, 0, 86, 85, 83, 0]],
      [31, major, [79, 0, 0, 74, 0, 71, 74, 0]],
      [38, major, [74, 0, 78, 81, 0, 86, 0, 88]],
      [31, major, [90, 0, 86, 83, 0, 79, 0, 0]],
      [33, seventh, [81, 0, 85, 0, 88, 0, 85, 81]],
      [38, major, [86, 0, 0, 0, 0, 0, 81, 78]],
    ],
  },
  night: {
    bpm: 136, bass: 'r..r..o.r..r..f.', arp: '0.2.1.2.3.2.1.2.',
    bars: [
      [40, minor, [76, 0, 0, 83, 0, 79, 78, 0]],
      [36, major, [76, 0, 0, 79, 84, 0, 83, 0]],
      [31, major, [79, 0, 0, 74, 0, 79, 83, 0]],
      [38, major, [81, 0, 78, 0, 74, 0, 0, 78]],
      [40, minor, [76, 0, 0, 83, 0, 86, 88, 0]],
      [36, major, [84, 0, 0, 83, 79, 0, 76, 0]],
      [33, minor, [81, 0, 0, 84, 83, 0, 81, 0]],
      [35, seventh, [78, 0, 75, 0, 71, 0, 75, 0]],
    ],
  },
  eclipse: {
    bpm: 144, bass: 'r.r...o.r.r...f.', arp: '02.12.3102.12.31',
    bars: [
      [33, minor, [81, 0, 80, 81, 84, 0, 83, 0]],
      [29, major, [81, 0, 0, 77, 76, 0, 72, 0]],
      [38, minor, [74, 0, 77, 81, 86, 0, 84, 0]],
      [40, seventh, [83, 0, 80, 0, 76, 0, 77, 80]],
      [33, minor, [81, 0, 80, 81, 88, 0, 84, 0]],
      [38, minor, [86, 0, 0, 81, 77, 0, 74, 0]],
      [29, major, [77, 0, 81, 84, 89, 0, 88, 0]],
      [40, seventh, [86, 0, 83, 0, 80, 0, 0, 76]],
    ],
  },
  boss: {
    bpm: 152, heavy: true, bass: 'r.rrr...r.rrf.o.', arp: '0.02..1.0.02..3.',
    bars: [
      [38, minor, [74, 0, 0, 74, 81, 0, 0, 0]],
      [39, major, [75, 0, 0, 75, 82, 0, 81, 0]],
      [38, minor, [74, 0, 0, 74, 81, 0, 86, 0]],
      [33, seventh, [85, 0, 81, 0, 76, 0, 0, 0]],
      [34, major, [82, 0, 0, 82, 89, 0, 86, 0]],
      [31, minor, [79, 0, 0, 79, 86, 0, 82, 0]],
      [39, major, [87, 0, 86, 0, 82, 0, 79, 0]],
      [33, seventh, [81, 0, 0, 76, 73, 0, 0, 0]],
    ],
  },
  ...EXTRA_THEMES,
  ...THAW_THEMES,
  ...CAMPAIGN_THEMES,
};
const hz = (midi) => 440 * 2 ** ((midi - 69) / 12);
const varyPitch = new Set(['Pulse rifle', 'Scattergun', 'Needler', 'Rivet gun', 'Nailgun', 'Turret', 'Spit', 'Hit', ...EXTRA_VARY_PITCH, ...THAW_VARY_PITCH]);
const biomes = [...BIOMES, ...THAW_BIOMES];

export function createSound() {
  let ac, out, bus, noiseBuf, scale = 1, pitch = 1, muted = false, master = 1;
  // intensity is the target the caller sets; mix is what the stems play, eased towards it a sixteenth at a time.
  let intensity = 0, mix = 0, biomeId = null;
  let musicGain, timer, currentMode = 'off', musicVol = 0.35, musicMuted = false;
  let step = 0, nextTime = 0, musicPaused = false;
  const lastPlayed = new Map();
  const level = (v) => typeof v === 'number' && v >= 0 && v <= 1;
  function save(key, value) {
    try { localStorage.setItem(key, String(value)); } catch { /* not remembered */ }
  }
  try {
    muted = localStorage.getItem('emberhold-muted') === '1';
    const kept = Number(localStorage.getItem('emberhold-volume') ?? 1);
    if (level(kept)) master = kept;
    musicMuted = localStorage.getItem('emberhold-music-muted') === '1';
    const savedMusic = localStorage.getItem('emberhold-music-vol');
    if (savedMusic?.trim() && level(Number(savedMusic))) musicVol = Number(savedMusic);
  } catch { /* private window: start unmuted, at full volume */ }

  function setup() {
    ac = new AudioContext();
    const lp = ac.createBiquadFilter(), delay = ac.createDelay(), fb = ac.createGain(), wet = ac.createGain();
    lp.type = 'lowpass'; lp.frequency.value = 3400; delay.delayTime.value = 0.13; fb.gain.value = 0.28; wet.gain.value = 0.3;
    let sink = ac.destination;
    if (typeof ac.createDynamicsCompressor === 'function') {
      const lim = ac.createDynamicsCompressor();
      lim.threshold.value = -3;
      lim.knee.value = 6;
      lim.ratio.value = 12;
      lim.attack.value = 0.003;
      lim.release.value = 0.1;
      lim.connect(ac.destination);
      sink = lim;
    }
    lp.connect(sink); lp.connect(delay); delay.connect(fb); fb.connect(delay); delay.connect(wet); wet.connect(sink);
    out = lp;
    noiseBuf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  function synth(bus, t, { type = 'triangle', f = 440, to = f, len = 0.1, vol = 0.2, attack = 0.008, hold = 0 }) {
    const gain = ac.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(vol, t + attack);
    if (hold) gain.gain.setValueAtTime(vol, t + hold);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + len);
    gain.connect(bus);
    let src;
    if (type === 'noise') {
      const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 0.8;
      bp.frequency.setValueAtTime(f, t);
      bp.frequency.exponentialRampToValueAtTime(to, t + len);
      src = ac.createBufferSource(); src.buffer = noiseBuf; src.loop = true; src.connect(bp); bp.connect(gain);
      src.start(t, Math.random()); src.stop(t + len + 0.02);
      return;
    }
    src = ac.createOscillator(); src.type = type; src.frequency.setValueAtTime(f, t); src.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + len); src.connect(gain);
    src.start(t); src.stop(t + len + 0.02);
  }
  function note({ f, to = f, at = 0, vol = 0.2, ...options }) {
    synth(bus, ac.currentTime + at, { ...options, f: f * pitch, to: to * pitch, vol: vol * scale });
  }
  const seq = (notes, step, extra = {}) => notes.forEach((f, k) => f && note({ f, at: k * step, len: step * 1.8, ...extra }));
  const chord = (fs, extra) => fs.forEach((f) => note({ f, ...extra }));
  const SFX = {
    'Pulse rifle': () => { note({ type: 'square', f: 720, to: 260, len: 0.07, vol: 0.07 }); note({ f: 360, to: 130, len: 0.09, vol: 0.15 }); },
    Scattergun: () => { note({ type: 'noise', f: 1100, len: 0.16, vol: 0.5 }); note({ f: 150, to: 50, len: 0.16, vol: 0.4 }); },
    Needler: () => note({ type: 'sine', f: 1300, to: 700, len: 0.06, vol: 0.14 }),
    'Rivet gun': () => { note({ type: 'noise', f: 900, len: 0.05, vol: 0.3 }); note({ type: 'square', f: 180, to: 90, len: 0.1, vol: 0.12 }); },
    Nailgun: () => { note({ type: 'noise', f: 2600, len: 0.04, vol: 0.25 }); note({ f: 240, to: 160, len: 0.06, vol: 0.18 }); },
    Turret: () => note({ f: 300, to: 180, len: 0.06, vol: 0.12 }),
    Spit: () => note({ type: 'sine', f: 220, to: 420, len: 0.1, vol: 0.14 }),
    Hit: () => note({ type: 'noise', f: 2400, len: 0.05, vol: 0.3 }),
    Dash: () => { note({ type: 'noise', f: 1800, len: 0.18, vol: 0.2 }); note({ type: 'sine', f: 260, to: 1100, len: 0.16, vol: 0.18 }); },
    Sprint: () => {
      note({ type: 'noise', f: 550, to: 3200, attack: 0.025, hold: 0.09, len: 0.15, vol: 0.32 });
      note({ type: 'square', f: 330, to: 1320, attack: 0.003, hold: 0.055, len: 0.09, vol: 0.055 });
    },
    Shockwave: () => { note({ type: 'noise', f: 320, len: 0.5, vol: 0.6 }); note({ type: 'sine', f: 130, to: 34, len: 0.5, vol: 0.5 }); },
    Mend: () => seq([523, 659, 784, 1047], 0.07, { type: 'sine', vol: 0.2 }),
    Ultimate: () => { chord([196, 294, 392], { len: 0.5, vol: 0.16 }); note({ type: 'sine', f: 392, to: 1568, len: 0.4, vol: 0.14 }); },
    Build: () => { note({ type: 'noise', f: 700, len: 0.05, vol: 0.3 }); seq([220, 330], 0.06, { vol: 0.22 }); },
    Scavenge: () => seq([880, 1175, 1568], 0.05, { type: 'sine', vol: 0.12 }),
    ScrapDrop: () => {
      // A short, inharmonic overtone gives each falling ping a metallic strike.
      seq([1319, 988, 659], 0.065, { attack: 0.002, len: 0.32, vol: 0.14 });
      seq([3050, 2285, 1525], 0.065, { type: 'sine', attack: 0.002, len: 0.12, vol: 0.075 });
    },
    Goldrush: () => {
      // Two quick rising pairs, each struck with a high square overtone.
      seq([1047, 1319, 0, 1568, 2093], 0.045, { attack: 0.002, len: 0.24, vol: 0.14 });
      seq([2390, 0, 0, 3190], 0.045, { type: 'square', attack: 0.001, len: 0.055, vol: 0.045 });
    },
    'Power-up': () => seq([659, 784, 988, 1319], 0.045, { type: 'square', vol: 0.08 }),
    'Hero down': () => seq([392, 330, 262, 196], 0.11, { vol: 0.22 }),
    'Ember hit': () => { note({ type: 'sine', f: 96, to: 60, len: 0.3, vol: 0.5 }); note({ type: 'noise', f: 400, len: 0.2, vol: 0.25 }); },
    'Night falls': () => { chord([110, 165], { type: 'sine', len: 1.6, vol: 0.2 }); seq([330, 311, 262, 247, 196], 0.2, { vol: 0.2 }); },
    Dawn: () => { chord([131, 196], { type: 'sine', len: 1.4, vol: 0.18 }); seq([262, 330, 392, 523, 659], 0.13, { vol: 0.2 }); },
    'Ember lost': () => { seq([196, 185, 165, 147, 131, 98], 0.2, { vol: 0.25 }); note({ type: 'noise', f: 200, len: 1.4, vol: 0.3 }); },
    Telegraph: () => {
      note({ f: 43, to: 139, attack: 0.56, len: 0.8, vol: 0.36 });
      note({ type: 'noise', f: 120, to: 950, attack: 0.63, len: 0.8, vol: 0.32 });
    },
    Relic: () => {
      seq([523, 659, 784, 988, 1175, 1568], 0.065, { type: 'square', vol: 0.065 });
      chord([1047, 1568, 2093], { type: 'sine', at: 0.325, len: 0.72, vol: 0.1 });
    },
    Synergy: () => {
      chord([196, 247, 294, 370, 440], { attack: 0.04, hold: 0.23, len: 0.85, vol: 0.095 });
      seq([392, 494, 587, 740, 880, 1175, 1568], 0.06, { type: 'square', vol: 0.06 });
    },
    Upgrade: () => {
      note({ type: 'noise', f: 2600, attack: 0.002, len: 0.065, vol: 0.26 });
      chord([947, 2180], { type: 'sine', len: 0.18, vol: 0.14 });
      chord([784, 1175], { at: 0.09, len: 0.42, vol: 0.16 });
    },
    Tier3: () => {
      seq([587, 740, 880], 0.08, { hold: 0.22, len: 0.82, vol: 0.105 });
      seq([1174, 1480, 1760], 0.08, { type: 'sine', attack: 0.003, len: 0.48, vol: 0.085 });
    },
    Arc: () => {
      note({ type: 'square', f: 1490, to: 133, len: 0.085, vol: 0.085 });
      note({ type: 'noise', f: 3000, to: 630, len: 0.12, vol: 0.28 });
    },
    Streak: () => {
      seq([784, 1047, 1319, 1568], 0.04, { type: 'square', vol: 0.07 });
      note({ f: 2093, at: 0.12, len: 0.22, vol: 0.14 });
    },
    Elite: () => {
      note({ type: 'sawtooth', f: 98, to: 110, attack: 0.04, hold: 0.19, len: 0.52, vol: 0.13 });
      note({ f: 147, to: 165, attack: 0.04, hold: 0.19, len: 0.56, vol: 0.22 });
    },
    Crit: () => {
      chord([1397, 2371], { type: 'sine', attack: 0.002, len: 0.19, vol: 0.16 });
      note({ type: 'noise', f: 3100, len: 0.04, vol: 0.18 });
    },
    Achievement: () => {
      seq([523, 659, 784, 1047, 1319, 1568], 0.07, { type: 'square', vol: 0.09 });
      chord([523, 784, 1047], { at: 0.45, len: 0.7, vol: 0.14 });
    },
    Unity: () => {
      // Hold the open fifth under the octave and major third.
      seq([196, 294, 392, 494], 0.115, { hold: 0.42, len: 0.95, vol: 0.115 });
      seq([392, 588, 784, 988], 0.115, { type: 'square', hold: 0.075, len: 0.32, vol: 0.045 });
    },
    Shrine: () => {
      seq([294, 440, 554, 659, 880], 0.08, { attack: 0.045, hold: 0.16, len: 1.1, vol: 0.095 });
      chord([1760, 1765, 2637], { type: 'sine', at: 0.32, len: 0.95, vol: 0.055 });
    },
    Frost: () => {
      note({ type: 'noise', f: 3300, to: 1800, attack: 0.002, len: 0.09, vol: 0.28 });
      seq([2349, 3136, 1760], 0.035, { type: 'sine', attack: 0.002, len: 0.28, vol: 0.11 });
    },
    BossSpawn: () => {
      note({ type: 'sine', f: 110, to: 36, len: 0.48, vol: 0.48 });
      note({ type: 'sawtooth', f: 69, to: 73, attack: 0.07, hold: 0.38, len: 1.1, vol: 0.16 });
      note({ type: 'square', f: 104, to: 110, attack: 0.1, hold: 0.38, len: 1, vol: 0.085 });
    },
    Blink: () => {
      note({ f: 1047, to: 196, attack: 0.003, hold: 0.04, len: 0.06, vol: 0.16 });
      note({ f: 196, to: 1568, at: 0.055, hold: 0.06, len: 0.1, vol: 0.16 });
      note({ type: 'noise', f: 3200, at: 0.11, attack: 0.002, len: 0.055, vol: 0.2 });
    },
    Pause: () => seq([659, 494], 0.055, { type: 'sine', attack: 0.004, vol: 0.12 }),
    Click: () => note({ type: 'square', f: 880, to: 660, attack: 0.003, len: 0.045, vol: 0.045 }),
    ...extraEffects({ note, seq, chord }),
    ...thawEffects({ note, seq, chord }),
    // The campaign's are lists of notes. Each goes through `note`, so they share the pitch, gain, pan and the one noise buffer.
    ...Object.fromEntries(Object.entries(CAMPAIGN_SOUNDS).map(([name, notes]) => [name, () => notes.forEach(note)])),
  };

  function playStep(theme, t, tick) {
    const i = step % 16;
    const [root, intervals, lead] = theme.bars[Math.floor(step / 16)];
    const bass = theme.bass[i], arp = theme.arp[i];
    const { warm, heavy, drums = true } = theme;
    if (bass !== '.') {
      const offset = bass === 'o' ? 12 : bass === 'f' ? 7 : 0;
      const len = tick * (warm ? 3.6 : theme.bass[i + 1] === '.' ? 1.8 : 0.95);
      synth(musicGain, t, { f: hz(root + offset), len, hold: len * 0.55, vol: heavy ? 0.22 : 0.17 });
    }
    if (arp !== '.') {
      synth(musicGain, t, { type: 'square', f: hz(root + 12 + intervals[arp]),
        len: tick * 1.35, hold: tick * 0.35, vol: warm ? 0.035 : 0.05 });
    }
    if (i % 2 === 0 && lead[i / 2]) {
      const len = tick * (lead[i / 2 + 1] ? 1.85 : 3.6);
      synth(musicGain, t, { type: theme.lead ?? (warm ? 'sine' : 'triangle'), f: hz(lead[i / 2]),
        len, attack: 0.018, hold: len * 0.55, vol: 0.125 });
    }
    // A bed holds its chord on a slow swell from each downbeat.
    if (theme.pad && i === 0) {
      for (const k of [1, 2, 3]) {
        synth(musicGain, t, { type: 'sine', f: hz(root + 12 + intervals[k]), len: tick * 15.5, attack: tick * 3, hold: tick * 8, vol: 0.03 });
      }
    }
    // Backbeat, alternating hats, and a falling kick on the combat downbeats.
    if (drums === true) {
      if (i % 8 === 4) {
        synth(musicGain, t, { type: 'noise', f: 1350, len: 0.14, vol: warm ? 0.045 : 0.15 });
      } else if (i % 2 === 0 || (heavy && i % 4 === 3)) {
        synth(musicGain, t, { type: 'noise', f: 4600, len: 0.055, attack: 0.002,
          vol: warm ? 0.03 : i % 4 === 2 ? 0.09 : 0.06 });
      }
      if (theme.bpm >= 136 && (i % 8 === 0 || (heavy && i % 8 === 3))) {
        synth(musicGain, t, { type: 'sine', f: 144, to: 42, len: 0.18, vol: heavy ? 0.25 : 0.15 });
      }
    } else if (drums === 'soft' && i % 8 === 0) {
      synth(musicGain, t, { type: 'sine', f: 92, to: 40, len: 0.24, vol: 0.12 }); // a heartbeat
    }
    mix = easeIntensity(mix, intensity);
    for (const n of stemNotes(theme, step, tick, stemLevels(mix))) synth(musicGain, t, n);
  }
  // Day on a map with a bed plays the bed; every other mode is its own theme.
  const playing = () => themes[currentMode === 'day' && biomeId ? `ambient_${biomeId}` : currentMode];
  function restart() {
    stopLoop();
    step = 0;
    syncMusic();
  }

  // The timer fills a short queue. The audio clock sets the actual note times.
  function schedule() {
    const theme = playing(), tick = 15 / theme.bpm, now = ac.currentTime;
    if (nextTime < now) nextTime = now; // never replay a backlog after a stall
    while (nextTime < now + 0.12) {
      playStep(theme, nextTime, tick);
      nextTime += tick;
      step = (step + 1) % (theme.bars.length * 16);
    }
  }
  function setMusicGain(value) {
    const param = musicGain.gain, from = param.value, now = ac.currentTime;
    param.cancelScheduledValues?.(now);
    param.setValueAtTime(from, now);
    param.linearRampToValueAtTime(value, now + 0.025);
  }
  function stopLoop() {
    if (timer == null) return;
    clearInterval(timer);
    timer = undefined;
    // Let the short scheduled tails finish on a silent bus, even on a rapid restart.
    setMusicGain(0);
    musicGain = undefined;
  }
  function syncMusic() {
    if (!ac || !themes[currentMode]) return;
    if (musicPaused || muted || musicMuted || !master || !musicVol || (typeof document !== 'undefined' && document.hidden)) {
      stopLoop();
      return;
    }
    if (timer != null) {
      setMusicGain(master * musicVol);
      return;
    }
    musicGain = ac.createGain();
    musicGain.gain.value = master * musicVol;
    musicGain.connect(out);
    nextTime = ac.currentTime + 0.01;
    schedule();
    timer = setInterval(schedule, 25);
  }
  function music(mode) {
    if (typeof mode !== 'string' || mode === currentMode) return;
    if (!Object.hasOwn(themes, mode) && !['off', 'victory', 'over'].includes(mode)) return;
    stopLoop();
    step = 0;
    if (typeof document !== 'undefined') {
      if (themes[mode] && !themes[currentMode]) document.addEventListener('visibilitychange', syncMusic);
      if (!themes[mode] && themes[currentMode]) document.removeEventListener('visibilitychange', syncMusic);
    }
    currentMode = mode;
    syncMusic();
  }
  const api = {
    names: Object.keys(SFX),
    /** Every mode music() loops; 'victory', 'over' and 'off' are silence. */
    themes: Object.keys(themes),
    /**
     * vol: 0 to 1, how loud this one is (distance from the camera, say).
     * pan: -1 (left) to 1 (right), say from panFromWorld; 0 or no StereoPannerNode plays it centred.
     */
    play(name, vol = 1, pan = 0) {
      if (muted || !Number.isFinite(vol) || vol * master <= 0.03 || !Object.hasOwn(SFX, name)) return;
      if (!ac) {
        setup();
        syncMusic();
      }
      if (ac.state === 'suspended') ac.resume(); // browsers hold audio until the first click or key
      const now = ac.currentTime;
      if (now - (lastPlayed.get(name) ?? -Infinity) < 0.025) return;
      lastPlayed.set(name, now);
      scale = Math.min(1, vol) * master;
      pitch = varyPitch.has(name) ? 0.97 + Math.random() * 0.06 : 1;
      bus = out;
      const p = cleanPan(pan);
      if (p && typeof ac.createStereoPanner === 'function') {
        bus = ac.createStereoPanner(); // one per burst, dropped with its last voice
        bus.pan.value = p;
        bus.connect(out);
      }
      SFX[name]();
    },
    /** The end-of-match fanfare: Victory when won, else Defeat. */
    stinger(won, vol = 1) {
      api.play(stingerFor(won), vol);
    },
    /**
     * How tense the music is, 0 to 1 (an Ember under 40%, a boss near): the sub-bass, percussion and
     * counter-melody stems fade in as it rises. A finite number is clamped and set; returns the target.
     */
    intensity(v) {
      if (Number.isFinite(v)) intensity = Math.max(0, Math.min(1, v));
      return intensity;
    },
    /** Pick the map whose ambient bed plays by day (one of BIOMES or THAW_BIOMES); null for none. Anything else is ignored. */
    biome(mapId) {
      const next = mapId === null ? null : biomes.includes(mapId) ? mapId : biomeId;
      if (next !== biomeId) {
        biomeId = next;
        if (currentMode === 'day') restart();
      }
      return biomeId;
    },
    /** The master volume, 0 to 1. Given a number in that range it is set, and remembered, first. */
    volume(v) {
      if (level(v)) {
        master = v;
        save('emberhold-volume', v);
        syncMusic();
      }
      return master;
    },
    muted: () => muted,
    /** Flip sound on or off; returns true when now muted. */
    toggle() {
      muted = !muted;
      save('emberhold-muted', muted ? '1' : '0');
      syncMusic();
      return muted;
    },
    music,
    musicMode: () => currentMode,
    pauseMusic(paused) {
      if (typeof paused !== 'boolean' || musicPaused === paused) return;
      musicPaused = paused;
      syncMusic();
    },
    musicVolume(v) {
      if (Number.isFinite(v)) {
        musicVol = Math.max(0, Math.min(1, v));
        save('emberhold-music-vol', musicVol);
        syncMusic();
      }
      return musicVol;
    },
    musicMuted: () => musicMuted,
    toggleMusic() {
      musicMuted = !musicMuted;
      save('emberhold-music-muted', musicMuted ? '1' : '0');
      syncMusic();
      return musicMuted;
    },
    stopMusic: () => music('off'),
  };
  return api;
}
