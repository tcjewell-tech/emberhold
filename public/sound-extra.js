// The rest of Emberhold's score and effects: the newer guns and systems, a
// leitmotif for each boss, an ambient bed for each biome, the stems that
// thicken any loop as the fight tightens, and the stereo helpers.
// Everything here is data or pure functions; sound.js owns the AudioContext,
// the one shared noise buffer and the buses, and plays what this file describes.

// ---------------------------------------------------------------------------
// Stereo

/** Pan for a sound at world x seen by a camera at camX with a view viewW wide: -1 (left edge) to 1 (right edge). */
export function panFromWorld(entityX, camX, viewW) {
  if (!(viewW > 0)) return 0;
  const p = (entityX - camX) / (viewW * 0.5);
  return Number.isFinite(p) ? Math.max(-1, Math.min(1, p)) : 0;
}

/** A pan worth routing through a StereoPannerNode: a finite number away from 0, clamped to [-1, 1]; otherwise 0. */
export function cleanPan(pan) {
  return typeof pan === 'number' && Number.isFinite(pan) && pan !== 0 ? Math.max(-1, Math.min(1, pan)) : 0;
}

// ---------------------------------------------------------------------------
// Music: chord shapes and themes in the same bar format as sound.js
// ([bass root, chord intervals, eight lead notes], MIDI, 0 rests).
// Extra fields a theme may carry, all read by playStep in sound.js:
//   lead  the lead's wave (default sine when warm, else triangle)
//   warm  long soft bass and quiet hats, as the menu has
//   heavy louder bass and kick, extra hats, as the boss theme has
//   drums true (the full kit), 'soft' (a heartbeat kick only) or false (none)
//   pad   hold the bar's chord on a slow sine swell from each downbeat

const maj = [0, 4, 7, 12], min = [0, 3, 7, 12], dom7 = [0, 4, 7, 10], min7 = [0, 3, 7, 10];
const maj7 = [0, 4, 7, 11], sus2 = [0, 2, 7, 12], sus4 = [0, 5, 7, 12];
const dim = [0, 3, 6, 9], aug = [0, 4, 8, 12], fifth = [0, 7, 12, 19];

// Each boss has its own motif, stated in bar one and answered through the phrase.
const BOSS_THEMES = {
  // Colossus: a stomping D minor figure, three hammer blows and a step down.
  boss_colossus: {
    bpm: 140, heavy: true, lead: 'square',
    bass: 'r..r..r.r...r.o.', arp: '0...0...0...2.1.',
    bars: [
      [38, fifth, [74, 0, 0, 74, 77, 0, 76, 74]],
      [34, maj, [70, 0, 0, 70, 74, 0, 72, 70]],
      [36, maj, [72, 0, 0, 72, 76, 0, 74, 72]],
      [33, dom7, [73, 0, 76, 0, 79, 0, 0, 0]],
      [38, fifth, [74, 0, 0, 74, 81, 0, 79, 77]],
      [34, maj, [77, 0, 76, 0, 74, 0, 70, 0]],
      [31, min, [79, 0, 77, 0, 74, 0, 70, 0]],
      [33, dom7, [76, 0, 73, 0, 69, 0, 0, 0]],
    ],
  },
  // Matriarch: E Phrygian, a half-step crawl over a skittering arpeggio.
  boss_matriarch: {
    bpm: 150, heavy: true,
    bass: 'r.r.o.r.r.r.f.o.', arp: '0123210301232103',
    bars: [
      [40, min, [76, 77, 76, 0, 74, 76, 0, 0]],
      [41, maj, [77, 0, 76, 77, 79, 0, 77, 0]],
      [38, min, [74, 76, 74, 0, 72, 74, 0, 0]],
      [40, min, [76, 0, 71, 0, 72, 0, 71, 0]],
      [40, min, [76, 77, 76, 0, 83, 0, 81, 79]],
      [36, maj, [79, 0, 77, 76, 77, 0, 76, 0]],
      [41, maj7, [77, 0, 81, 0, 84, 0, 83, 81]],
      [40, sus4, [83, 0, 0, 81, 77, 0, 76, 0]],
    ],
  },
  // Sovereign: C harmonic minor, a courtly fanfare with a diminished climb.
  boss_sovereign: {
    bpm: 148, heavy: true, lead: 'square',
    bass: 'r...f...r.r.o...', arp: '0.1.2.3.2.1.0.3.',
    bars: [
      [36, min, [72, 0, 79, 0, 75, 0, 72, 0]],
      [32, maj, [80, 0, 79, 0, 77, 0, 75, 0]],
      [38, dim, [77, 0, 80, 0, 83, 0, 86, 0]],
      [31, dom7, [83, 0, 79, 0, 74, 0, 71, 0]],
      [36, min, [72, 0, 79, 0, 84, 0, 87, 0]],
      [29, min, [80, 0, 77, 0, 72, 0, 68, 0]],
      [32, maj7, [79, 0, 75, 0, 72, 0, 79, 0]],
      [31, dom7, [83, 0, 86, 0, 89, 0, 0, 0]],
    ],
  },
  // Leviathan: slow swells on low E, long notes rolling over a wide arpeggio.
  boss_leviathan: {
    bpm: 138, heavy: true,
    bass: 'r.....o.r.....f.', arp: '0..1..2..3..2..1',
    bars: [
      [28, min, [64, 0, 0, 0, 67, 0, 0, 71]],
      [36, maj, [72, 0, 0, 0, 71, 0, 67, 0]],
      [38, maj, [69, 0, 0, 0, 66, 0, 0, 62]],
      [35, dom7, [63, 0, 66, 0, 71, 0, 0, 0]],
      [28, min, [64, 0, 0, 0, 71, 0, 0, 76]],
      [36, maj7, [76, 0, 0, 0, 71, 0, 72, 0]],
      [33, min, [72, 0, 0, 0, 69, 0, 64, 0]],
      [35, dom7, [75, 0, 0, 0, 71, 0, 0, 0]],
    ],
  },
  // Void Weaver: whole-tone and diminished, no home key, a glassy sine on top.
  boss_void_weaver: {
    bpm: 156, heavy: true, lead: 'sine',
    bass: 'r..r.o..r..r.f..', arp: '0.3.1.2.0.3.1.2.',
    bars: [
      [37, aug, [73, 0, 77, 0, 81, 0, 85, 0]],
      [39, aug, [75, 0, 79, 0, 83, 0, 87, 0]],
      [35, dim, [83, 0, 80, 0, 77, 0, 74, 0]],
      [34, dim, [82, 0, 0, 79, 76, 0, 73, 0]],
      [37, aug, [85, 0, 81, 0, 77, 0, 73, 72]],
      [33, dim, [81, 0, 84, 0, 87, 0, 90, 0]],
      [38, aug, [86, 0, 82, 0, 78, 0, 0, 74]],
      [36, dim, [84, 0, 81, 0, 78, 0, 75, 0]],
    ],
  },
};

// Daytime beds for each map: slow, drumless (the Caldera keeps a heartbeat), padded.
const AMBIENT_THEMES = {
  // Glacier: E major sevenths and suspensions, high bell-like sines.
  ambient_glacier: {
    bpm: 64, warm: true, drums: false, pad: true, lead: 'sine',
    bass: 'r.......o.......', arp: '0...2...3...2...',
    bars: [
      [40, maj7, [83, 0, 0, 0, 88, 0, 0, 0]],
      [45, sus2, [81, 0, 0, 83, 0, 0, 0, 0]],
      [37, min7, [80, 0, 0, 0, 76, 0, 0, 0]],
      [42, sus4, [78, 0, 0, 0, 0, 0, 83, 0]],
      [40, maj7, [83, 0, 0, 0, 87, 0, 88, 0]],
      [45, maj7, [88, 0, 0, 0, 85, 0, 0, 0]],
      [44, min7, [83, 0, 0, 80, 0, 0, 0, 0]],
      [47, sus4, [78, 0, 0, 0, 0, 0, 0, 0]],
    ],
  },
  // Ruin: D Dorian, a worn triangle tune over open stone.
  ambient_ruin: {
    bpm: 72, warm: true, drums: false, pad: true, lead: 'triangle',
    bass: 'r.....f.........', arp: '0.....1...2.....',
    bars: [
      [38, min7, [74, 0, 0, 77, 0, 0, 76, 0]],
      [43, dom7, [74, 0, 0, 0, 71, 0, 0, 0]],
      [38, min7, [77, 0, 0, 81, 0, 0, 79, 0]],
      [36, maj, [76, 0, 0, 0, 72, 0, 0, 0]],
      [38, min7, [74, 0, 0, 77, 0, 0, 81, 0]],
      [43, dom7, [83, 0, 0, 81, 0, 0, 77, 0]],
      [41, maj7, [76, 0, 0, 0, 77, 0, 0, 0]],
      [40, min7, [74, 0, 0, 0, 0, 0, 0, 0]],
    ],
  },
  // Caldera: C Phrygian over a slow heartbeat, the flat second always close.
  ambient_caldera: {
    bpm: 70, warm: true, drums: 'soft', pad: true, lead: 'triangle',
    bass: 'r..r............', arp: '0.......1.......',
    bars: [
      [36, fifth, [72, 0, 0, 73, 0, 0, 72, 0]],
      [37, maj, [73, 0, 0, 0, 77, 0, 0, 0]],
      [36, fifth, [75, 0, 0, 73, 72, 0, 0, 0]],
      [34, min, [70, 0, 0, 0, 73, 0, 0, 0]],
      [36, fifth, [72, 0, 0, 73, 0, 0, 79, 0]],
      [37, maj7, [80, 0, 0, 77, 0, 0, 73, 0]],
      [39, maj, [79, 0, 0, 0, 75, 0, 0, 0]],
      [37, maj, [77, 0, 0, 73, 72, 0, 0, 0]],
    ],
  },
  // Spire: F Lydian, the raised fourth floating over airy sevenths.
  ambient_spire: {
    bpm: 78, warm: true, drums: false, pad: true, lead: 'sine',
    bass: 'r.......f.......', arp: '0..1..2..3..2..1',
    bars: [
      [41, maj7, [77, 0, 81, 0, 83, 0, 84, 0]],
      [43, maj, [83, 0, 0, 79, 0, 0, 74, 0]],
      [41, maj7, [84, 0, 83, 0, 81, 0, 77, 0]],
      [38, min7, [81, 0, 0, 0, 77, 0, 0, 0]],
      [41, maj7, [77, 0, 81, 0, 84, 0, 88, 0]],
      [43, maj, [86, 0, 83, 0, 79, 0, 0, 0]],
      [45, min7, [84, 0, 0, 81, 0, 0, 76, 0]],
      [43, sus4, [79, 0, 0, 0, 0, 0, 0, 0]],
    ],
  },
};

export const EXTRA_THEMES = { ...BOSS_THEMES, ...AMBIENT_THEMES };
export const BOSS_THEME_NAMES = Object.keys(BOSS_THEMES);
export const AMBIENT_THEME_NAMES = Object.keys(AMBIENT_THEMES);
/** The map ids that have a bed, `ambient_<id>` each. */
export const BIOMES = AMBIENT_THEME_NAMES.map((name) => name.slice('ambient_'.length));

// ---------------------------------------------------------------------------
// Adaptive stems: three layers fade in over any loop as `intensity` (0 to 1) rises.
// Each comes in over its own band, so a little danger adds weight underneath and
// only real danger (an Ember under 40%, say) brings the whole band in.

export const STEMS = {
  sub: { from: 0.2, to: 0.6, vol: 0.2 },      // a sine an octave under the bass on each beat
  perc: { from: 0.3, to: 0.8, vol: 0.06 },    // sixteenth shakers, a kick for the slow loops, a fill
  counter: { from: 0.45, to: 0.85, vol: 0.04 }, // a saw line answering the lead's rests
};
const GATE = 0.02; // a stem quieter than this is not played at all
const SHAKER = 7200;
const hz = (midi) => 440 * 2 ** ((midi - 69) / 12);
const clamp01 = (x) => Math.max(0, Math.min(1, x));
const smoothstep = (a, b, x) => { const k = clamp01((x - a) / (b - a)); return k * k * (3 - 2 * k); };

/** How loud each stem is at a mix level: 0 (silent) to 1, rising smoothly through its band. */
export function stemLevels(intensity) {
  const x = Number.isFinite(intensity) ? clamp01(intensity) : 0;
  return {
    sub: smoothstep(STEMS.sub.from, STEMS.sub.to, x),
    perc: smoothstep(STEMS.perc.from, STEMS.perc.to, x),
    counter: smoothstep(STEMS.counter.from, STEMS.counter.to, x),
  };
}

/** One sixteenth's move of the playing mix towards the target: tension rises over about a bar and lingers on the way down. */
export function easeIntensity(mix, target) {
  const next = mix + (target - mix) * (target > mix ? 0.08 : 0.025);
  return Math.abs(target - next) < 1e-3 ? target : next;
}

/** The stem notes for one sixteenth of a theme, as synth options (sound.js plays each at the step's time). */
export function stemNotes(theme, step, tick, levels) {
  const i = step % 16, barIndex = Math.floor(step / 16) % theme.bars.length;
  const [root, intervals, lead] = theme.bars[barIndex];
  const notes = [];
  if (levels.sub > GATE && i % 4 === 0) {
    const r = root - 12 >= 24 ? root - 12 : root; // never below an audible floor
    notes.push({ type: 'sine', f: hz(r), len: tick * 3.6, hold: tick * 2, vol: STEMS.sub.vol * levels.sub });
  }
  if (levels.counter > GATE && i % 4 === 2) {
    // On the off-beat eighths: climb the chord in the lead's rests, sit under it when it sings.
    const tone = intervals[(i >> 2) % intervals.length];
    const f = hz(root + (lead[i / 2] ? 12 : 24) + tone);
    notes.push({ type: 'sawtooth', f, len: tick * 1.7, attack: 0.012, hold: tick * 0.6, vol: STEMS.counter.vol * levels.counter });
  }
  if (levels.perc > GATE && theme.drums !== false) {
    const soft = theme.drums === 'soft' ? 0.5 : 1;
    if (i % 2 === 1) notes.push({ type: 'noise', f: SHAKER, len: 0.035, attack: 0.002, vol: STEMS.perc.vol * levels.perc * soft });
    if (soft === 1 && levels.perc > 0.5) {
      if (theme.bpm < 136 && i % 8 === 0) notes.push({ type: 'sine', f: 140, to: 44, len: 0.16, vol: 0.14 * levels.perc });
      // A falling tom fill across the last beat of the phrase.
      if (barIndex === theme.bars.length - 1 && i >= 12) {
        const f = 260 - (i - 12) * 40;
        notes.push({ type: 'triangle', f, to: f * 0.55, len: tick * 1.2, attack: 0.002, vol: 0.09 * levels.perc });
      }
    }
  }
  return notes;
}

// ---------------------------------------------------------------------------
// Effects. `extraEffects` is handed sound.js's own note helpers, so every sound
// here shares its pitch, gain, pan and the one noise buffer.

/** Guns among these get the same small random pitch change per shot as the older guns. */
export const EXTRA_VARY_PITCH = ['Flamethrower', 'Railgun', 'Chakram', 'Flame', 'Beam'];

/** The fanfare for the end of a match. */
export const stingerFor = (won) => (won ? 'Victory' : 'Defeat');

export function extraEffects({ note, seq, chord }) {
  // A tune with rhythm: [frequency (0 rests), length in beats] pairs.
  const melody = (notes, beat, extra = {}) => {
    let at = extra.at ?? 0;
    for (const [f, beats] of notes) {
      if (f) note({ len: beats * beat * 1.5, hold: beats * beat * 0.6, ...extra, f, at });
      at += beats * beat;
    }
  };
  const roll = (count, gap, extra) => {
    for (let k = 0; k < count; k++) note({ type: 'noise', f: 1400, len: 0.06, attack: 0.002, at: k * gap, ...extra, vol: (extra.vol ?? 0.12) * (0.5 + 0.5 * k / count) });
  };
  return {
    // --- Guns ---
    // A roaring breath of filtered noise over a low crackle; fired six times a second, so short.
    Flamethrower: () => {
      note({ type: 'noise', f: 700, to: 1700, attack: 0.012, len: 0.13, vol: 0.28 });
      note({ type: 'sawtooth', f: 92, to: 70, attack: 0.006, len: 0.11, vol: 0.05 });
    },
    // A rising charge whine, a hard crack and a heavy low tail.
    Railgun: () => {
      note({ type: 'square', f: 420, to: 3300, attack: 0.002, len: 0.06, vol: 0.05 });
      note({ type: 'noise', f: 5200, to: 700, attack: 0.002, at: 0.05, len: 0.2, vol: 0.42 });
      note({ type: 'sine', f: 96, to: 38, at: 0.05, len: 0.3, vol: 0.36 });
      note({ type: 'sine', f: 2637, to: 1319, at: 0.05, len: 0.22, vol: 0.06 });
    },
    // A spinning blade: alternating whirr tones and a thin swish.
    Chakram: () => {
      seq([988, 1319, 988, 1319], 0.022, { type: 'sine', attack: 0.002, len: 0.05, vol: 0.09 });
      note({ type: 'noise', f: 2800, to: 4200, attack: 0.01, len: 0.11, vol: 0.18 });
    },

    // --- Gameplay ---
    // Something catches fire: a soft whoomp and a lingering lick of flame.
    Flame: () => {
      note({ type: 'noise', f: 380, to: 1200, attack: 0.03, hold: 0.08, len: 0.38, vol: 0.3 });
      note({ type: 'sawtooth', f: 74, to: 62, attack: 0.02, len: 0.32, vol: 0.06 });
    },
    // A ring of energy bursts outward: a sweep up, a shimmer and a fading wash.
    Nova: () => {
      note({ type: 'sine', f: 220, to: 1760, attack: 0.004, len: 0.3, vol: 0.22 });
      note({ type: 'noise', f: 2400, to: 260, attack: 0.004, len: 0.45, vol: 0.34 });
      chord([880, 1319, 1760], { type: 'sine', at: 0.08, attack: 0.01, len: 0.5, vol: 0.06 });
    },
    // A falling whistle from the sky, then the strike.
    Orbital: () => {
      note({ type: 'sine', f: 2600, to: 320, attack: 0.05, hold: 0.25, len: 0.5, vol: 0.12 });
      note({ type: 'noise', f: 260, to: 120, at: 0.5, attack: 0.003, len: 0.7, vol: 0.55 });
      note({ type: 'sine', f: 88, to: 30, at: 0.5, len: 0.7, vol: 0.45 });
      note({ type: 'square', f: 1760, to: 220, at: 0.5, attack: 0.002, len: 0.12, vol: 0.06 });
    },
    // A trap springs shut: a metallic clack and a twang.
    Snare: () => {
      note({ type: 'square', f: 1250, to: 600, attack: 0.001, len: 0.04, vol: 0.08 });
      note({ type: 'noise', f: 3600, attack: 0.001, len: 0.06, vol: 0.26 });
      note({ f: 330, to: 150, at: 0.035, attack: 0.002, len: 0.2, vol: 0.18 });
    },
    // A shot glances back off a barrier: a bright upward ping.
    Reflect: () => {
      note({ type: 'sine', f: 1568, to: 2093, attack: 0.002, len: 0.13, vol: 0.15 });
      note({ type: 'sine', f: 2349, at: 0.03, attack: 0.002, len: 0.16, vol: 0.09 });
      note({ type: 'noise', f: 4800, attack: 0.001, len: 0.03, vol: 0.14 });
    },
    // A shield or frozen foe breaks: a glassy burst and tumbling shards.
    Shatter: () => {
      note({ type: 'noise', f: 5200, to: 2400, attack: 0.001, len: 0.22, vol: 0.34 });
      seq([2637, 3520, 2093, 2794, 1760], 0.026, { type: 'sine', attack: 0.001, len: 0.09, vol: 0.08 });
    },
    // A shell leaves the tube with a thump and arcs away whistling.
    Mortar: () => {
      note({ type: 'sine', f: 130, to: 48, attack: 0.002, len: 0.16, vol: 0.42 });
      note({ type: 'noise', f: 520, to: 260, attack: 0.002, len: 0.12, vol: 0.3 });
      note({ type: 'sine', f: 1400, to: 2100, at: 0.12, attack: 0.04, len: 0.4, vol: 0.05 });
    },
    // A spring pad launches a hero: a rising boing.
    JumpPad: () => {
      note({ f: 196, to: 784, attack: 0.004, len: 0.22, vol: 0.22 });
      note({ type: 'square', f: 392, to: 1568, attack: 0.003, len: 0.12, vol: 0.05 });
      note({ type: 'noise', f: 900, to: 2400, attack: 0.01, len: 0.14, vol: 0.12 });
    },
    // A relay hands power on: a quick electric chirp up the chord.
    Relay: () => {
      seq([880, 1319, 1760], 0.03, { type: 'square', attack: 0.001, len: 0.05, vol: 0.05 });
      note({ type: 'noise', f: 4200, attack: 0.001, len: 0.05, vol: 0.12 });
    },
    // Two structures link: a fifth that settles into an octave.
    Adjacency: () => {
      chord([659, 988], { type: 'sine', attack: 0.004, len: 0.2, vol: 0.1 });
      note({ type: 'sine', f: 1319, at: 0.09, attack: 0.004, len: 0.32, vol: 0.1 });
    },
    // A sapper's fuse fizzes, then clicks.
    Sapper: () => {
      note({ type: 'noise', f: 6000, to: 4200, attack: 0.05, hold: 0.2, len: 0.32, vol: 0.18 });
      note({ type: 'square', f: 240, to: 180, at: 0.3, attack: 0.001, len: 0.05, vol: 0.08 });
    },
    // A curse takes hold: two detuned falling tones beating against each other.
    Hex: () => {
      note({ type: 'sawtooth', f: 311, to: 277, attack: 0.04, hold: 0.2, len: 0.55, vol: 0.06 });
      note({ type: 'sine', f: 466, to: 415, attack: 0.04, hold: 0.2, len: 0.55, vol: 0.1 });
      note({ type: 'sine', f: 470, to: 411, attack: 0.04, hold: 0.2, len: 0.55, vol: 0.08 });
    },
    // Something digs in: a gritty underground rumble.
    Burrow: () => {
      note({ type: 'noise', f: 260, to: 110, attack: 0.04, hold: 0.2, len: 0.5, vol: 0.4 });
      note({ type: 'sine', f: 72, to: 40, attack: 0.03, len: 0.5, vol: 0.3 });
    },
    // Life is drawn out: a long downward suck.
    Leech: () => {
      note({ type: 'sine', f: 880, to: 220, attack: 0.02, hold: 0.15, len: 0.42, vol: 0.12 });
      note({ f: 440, to: 110, attack: 0.02, hold: 0.15, len: 0.42, vol: 0.12 });
    },
    // A sustained beam: a buzzing saw held under hiss.
    Beam: () => {
      note({ type: 'sawtooth', f: 1180, to: 1120, attack: 0.01, hold: 0.25, len: 0.36, vol: 0.05 });
      note({ type: 'noise', f: 2800, attack: 0.01, hold: 0.25, len: 0.36, vol: 0.16 });
    },
    // One becomes two: a tone that forks up and down.
    Split: () => {
      note({ type: 'sine', f: 600, to: 300, attack: 0.003, len: 0.22, vol: 0.13 });
      note({ type: 'sine', f: 600, to: 1200, attack: 0.003, len: 0.22, vol: 0.13 });
      note({ type: 'noise', f: 1500, attack: 0.001, len: 0.06, vol: 0.16 });
    },
    // A convoy rolls in: a low brass horn over rumbling wheels.
    Convoy: () => {
      chord([147, 185, 220], { type: 'sawtooth', attack: 0.06, hold: 0.32, len: 0.7, vol: 0.04 });
      note({ type: 'noise', f: 180, attack: 0.08, hold: 0.4, len: 0.8, vol: 0.22 });
    },
    // A vent erupts: a roaring upward blast, a deep boom and falling cinders.
    Eruption: () => {
      note({ type: 'noise', f: 180, to: 1300, attack: 0.05, hold: 0.25, len: 0.85, vol: 0.5 });
      note({ type: 'sine', f: 62, to: 30, len: 0.8, vol: 0.45 });
      seq([0, 0, 0, 2200, 0, 1800, 2600], 0.07, { type: 'noise', attack: 0.001, len: 0.04, vol: 0.12 });
    },

    // --- Calls and UI ---
    // A teammate's call: a light two-note ping.
    Ping: () => seq([1047, 1568], 0.07, { type: 'sine', attack: 0.003, len: 0.14, vol: 0.12 }),
    // An urgent call ("defend"): higher, three sharp beeps.
    PingUrgent: () => {
      seq([1568, 1568, 2093], 0.075, { type: 'square', attack: 0.002, len: 0.07, vol: 0.07 });
      note({ type: 'sine', f: 3136, at: 0.15, attack: 0.002, len: 0.12, vol: 0.06 });
    },
    // A blueprint is placed: pencil taps on a rising line.
    Blueprint: () => {
      seq([523, 784, 659, 1047], 0.05, { attack: 0.003, len: 0.1, vol: 0.12 });
      seq([4000, 0, 4000, 0], 0.05, { type: 'noise', attack: 0.001, len: 0.02, vol: 0.08 });
    },
    // A medal is earned: a quick climb into a bright held chord.
    Medal: () => {
      seq([784, 988, 1175, 1568], 0.06, { type: 'square', attack: 0.002, vol: 0.07 });
      chord([1568, 1976, 2349], { type: 'sine', at: 0.24, attack: 0.01, hold: 0.2, len: 0.7, vol: 0.08 });
    },
    // A page turns, then a glassy Dadd9 arpeggio rises over an open fifth.
    Lore: () => {
      note({ type: 'noise', f: 3200, to: 2200, attack: 0.012, len: 0.14, vol: 0.11 });
      chord([294, 440], { type: 'triangle', at: 0.04, attack: 0.04, hold: 0.14, len: 0.64, vol: 0.055 });
      seq([0, 587, 740, 880, 1319], 0.085, { type: 'sine', attack: 0.006, len: 0.36, vol: 0.09 });
    },
    // The match is won: a brass call and a held major chord over a drum roll.
    Victory: () => {
      roll(8, 0.04, { vol: 0.12 });
      melody([[523, 1], [523, 1], [523, 1], [698, 3], [880, 3], [784, 2], [880, 1], [1047, 6]], 0.09,
        { type: 'square', at: 0.32, attack: 0.006, vol: 0.075 });
      melody([[262, 3], [349, 6], [392, 3], [523, 6]], 0.09, { at: 0.32, attack: 0.01, vol: 0.16 });
      chord([523, 659, 784, 1047], { type: 'sine', at: 1.4, attack: 0.05, hold: 0.6, len: 1.5, vol: 0.1 });
    },
    // The match is lost: a slow chromatic fall over a cold minor chord and wind.
    Defeat: () => {
      melody([[392, 2], [370, 2], [349, 2], [330, 2], [262, 6]], 0.16, { attack: 0.02, vol: 0.18 });
      chord([110, 131, 165], { type: 'sine', at: 0.3, attack: 0.3, hold: 1, len: 2.2, vol: 0.12 });
      note({ type: 'noise', f: 340, to: 140, attack: 0.5, hold: 0.8, len: 2, vol: 0.18 });
    },
    // A scenario begins: a snare roll and a rising open fifth.
    ScenarioStart: () => {
      roll(10, 0.035, { vol: 0.1 });
      melody([[196, 2], [294, 2], [392, 4]], 0.11, { type: 'square', at: 0.35, attack: 0.008, vol: 0.06 });
      chord([196, 294], { at: 0.57, attack: 0.02, hold: 0.3, len: 0.8, vol: 0.12 });
    },
    // Scrubbing through a replay: a short tape chirp.
    ReplayScrub: () => {
      note({ type: 'square', f: 320, to: 1250, attack: 0.002, len: 0.05, vol: 0.035 });
      note({ type: 'noise', f: 2000, to: 4200, attack: 0.002, len: 0.05, vol: 0.08 });
    },
  };
}
