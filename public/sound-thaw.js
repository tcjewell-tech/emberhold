// The Thaw's score and effects: a bed for each new biome, the themes of The
// Chorus and The Hollow Star, and the new guns, abilities and world sounds.
// Data and pure functions only; sound.js owns the AudioContext and plays them.

// Themes use the bar format of sound-extra.js: [bass root, chord intervals,
// eight lead notes] in MIDI, 0 rests.
const maj = [0, 4, 7, 12], min = [0, 3, 7, 12], dom7 = [0, 4, 7, 10], min7 = [0, 3, 7, 10];
const maj7 = [0, 4, 7, 11], dim = [0, 3, 6, 9], aug = [0, 4, 8, 12], fifth = [0, 7, 12, 19];
const maj9 = [0, 4, 11, 14]; // no fifth, so the pad (intervals 1 to 3) blooms 3rd, 7th and 9th

const BOSS_THEMES = {
  // The Chorus: D harmonic minor, a sung line over a walking bass and a close third voice.
  boss_chorus: {
    bpm: 146, heavy: true, lead: 'square',
    bass: 'r...o...r.f.o...', arp: '0.1.2.1.0.2.1.2.',
    bars: [
      [38, min, [74, 0, 77, 0, 76, 0, 73, 74]],
      [43, min, [79, 0, 82, 0, 81, 0, 79, 0]],
      [38, min, [77, 0, 76, 0, 74, 0, 73, 0]],
      [33, dom7, [76, 0, 73, 0, 70, 0, 69, 0]],
      [34, maj, [82, 0, 81, 82, 86, 0, 82, 0]],
      [41, aug, [81, 0, 85, 0, 89, 0, 85, 0]],
      [37, dim, [85, 0, 82, 0, 79, 0, 76, 0]],
      [33, dom7, [73, 0, 0, 74, 73, 0, 0, 0]],
    ],
  },
  // The Hollow Star: a bass in threes against an arpeggio in fours, a far glassy tune.
  boss_hollow_star: {
    bpm: 158, heavy: true, lead: 'sine',
    bass: 'r..r..r..r..r..o', arp: '0...2...1...3...',
    bars: [
      [35, min, [83, 0, 0, 90, 0, 0, 89, 0]],
      [36, maj7, [88, 0, 0, 84, 0, 0, 83, 0]],
      [35, min, [86, 0, 0, 83, 0, 0, 78, 0]],
      [41, dim, [89, 0, 0, 86, 0, 0, 83, 80]],
      [31, maj7, [91, 0, 0, 90, 0, 0, 86, 0]],
      [39, aug, [87, 0, 0, 91, 0, 0, 95, 0]],
      [36, maj7, [95, 0, 0, 91, 0, 0, 88, 0]],
      [42, dom7, [94, 0, 0, 88, 0, 0, 82, 0]],
    ],
  },
};

const AMBIENT_THEMES = {
  // Marches: E Dorian turning Aeolian, long swells that breathe in and out like a tide.
  ambient_marches: {
    bpm: 68, warm: true, drums: false, pad: true, lead: 'sine',
    bass: 'r.......f.......', arp: '0...1...2...1...',
    bars: [
      [40, min7, [71, 0, 0, 74, 76, 0, 0, 0]],
      [45, maj, [78, 0, 0, 0, 76, 0, 73, 0]],
      [40, min7, [74, 0, 76, 0, 79, 0, 0, 0]],
      [38, maj, [78, 0, 0, 0, 74, 0, 0, 0]],
      [36, maj7, [76, 0, 0, 79, 83, 0, 0, 0]],
      [38, maj, [81, 0, 0, 0, 78, 0, 74, 0]],
      [35, min7, [74, 0, 0, 0, 71, 0, 0, 0]],
      [40, min, [76, 0, 0, 0, 0, 0, 0, 0]],
    ],
  },
  // Barge: an iron drone on D, a brassy call far off and a clockwork tick.
  ambient_barge: {
    bpm: 84, warm: true, drums: 'soft', pad: true, lead: 'triangle',
    bass: 'r...r...r...r...', arp: '0.0.0.0.0.0.0.0.',
    bars: [
      [38, fifth, [62, 0, 0, 0, 69, 0, 0, 0]],
      [38, fifth, [67, 0, 65, 0, 62, 0, 0, 0]],
      [34, maj, [65, 0, 0, 0, 70, 0, 69, 0]],
      [36, maj, [67, 0, 0, 0, 0, 0, 64, 0]],
      [38, fifth, [69, 0, 0, 0, 74, 0, 0, 0]],
      [31, min, [70, 0, 69, 0, 67, 0, 0, 0]],
      [34, maj7, [69, 0, 0, 0, 65, 0, 0, 0]],
      [33, fifth, [64, 0, 0, 0, 0, 0, 0, 0]],
    ],
  },
  // Hearthvein: F# Lydian ninths, glass chimes and a warm bloom under them.
  ambient_hearthvein: {
    bpm: 74, warm: true, drums: false, pad: true, lead: 'sine',
    bass: 'r.......o.......', arp: '0..1..2..3......',
    bars: [
      [42, maj9, [85, 0, 0, 90, 0, 0, 89, 0]],
      [44, maj, [87, 0, 84, 0, 0, 0, 80, 0]],
      [42, maj9, [82, 0, 0, 85, 0, 89, 0, 0]],
      [39, min7, [90, 0, 0, 0, 87, 0, 0, 0]],
      [46, min7, [89, 0, 85, 0, 0, 0, 82, 0]],
      [44, maj, [84, 0, 0, 87, 0, 0, 92, 0]],
      [37, maj7, [89, 0, 0, 0, 84, 0, 0, 0]],
      [42, maj9, [85, 0, 0, 0, 0, 0, 0, 0]],
    ],
  },
};

export const THAW_THEMES = { ...AMBIENT_THEMES, ...BOSS_THEMES };
export const THAW_BOSS_THEME_NAMES = Object.keys(BOSS_THEMES);
export const THAW_AMBIENT_THEME_NAMES = Object.keys(AMBIENT_THEMES);
/** The map ids that have a bed, `ambient_<id>` each. */
export const THAW_BIOMES = THAW_AMBIENT_THEME_NAMES.map((name) => name.slice('ambient_'.length));

/** Sounds among these get the same small random pitch change per play as the guns. */
export const THAW_VARY_PITCH = ['Pressure Lance', 'Spore Repeater', 'Rivet Carbine', 'SurgeWave', 'ArcBeacon'];

/** Handed sound.js's own note helpers, as extraEffects is. */
export function thawEffects({ note, seq, chord }) {
  return {
    // --- Guns ---
    // A valve snaps open: a hard hiss of steam behind a narrow high jet.
    'Pressure Lance': () => {
      note({ type: 'noise', f: 4200, to: 900, attack: 0.002, len: 0.11, vol: 0.32 });
      note({ type: 'square', f: 1500, to: 420, attack: 0.002, len: 0.07, vol: 0.05 });
      note({ type: 'sine', f: 150, to: 60, attack: 0.002, len: 0.09, vol: 0.2 });
    },
    // A soft wet puff with a little pop; rapid fire, so short and light.
    'Spore Repeater': () => {
      note({ type: 'noise', f: 650, to: 320, attack: 0.004, len: 0.05, vol: 0.2 });
      note({ type: 'sine', f: 430, to: 760, attack: 0.002, len: 0.05, vol: 0.12 });
    },
    // A dry mechanical crack and the clink of the rivet.
    'Rivet Carbine': () => {
      note({ type: 'noise', f: 1800, attack: 0.001, len: 0.045, vol: 0.3 });
      note({ type: 'square', f: 260, to: 110, attack: 0.001, len: 0.08, vol: 0.09 });
      note({ type: 'sine', f: 2100, to: 1900, at: 0.035, attack: 0.001, len: 0.06, vol: 0.05 });
    },

    // --- Abilities and structures ---
    // A wall of water rolls out: a rising rush and a heavy swell.
    SurgeWave: () => {
      note({ type: 'noise', f: 260, to: 2200, attack: 0.09, hold: 0.18, len: 0.55, vol: 0.34 });
      note({ type: 'sine', f: 70, to: 140, attack: 0.05, len: 0.45, vol: 0.3 });
    },
    // Air pulled into a point: two tones spiralling down under a closing hiss.
    Vortex: () => {
      note({ type: 'sine', f: 720, to: 90, attack: 0.04, hold: 0.25, len: 0.6, vol: 0.14 });
      note({ type: 'sine', f: 745, to: 96, attack: 0.04, hold: 0.25, len: 0.6, vol: 0.1 });
      note({ type: 'noise', f: 3000, to: 300, attack: 0.15, len: 0.6, vol: 0.2 });
    },
    // A sprout creaks up out of the soil and chirps.
    Rootling: () => {
      note({ type: 'noise', f: 320, to: 700, attack: 0.03, len: 0.18, vol: 0.2 });
      note({ type: 'sawtooth', f: 98, to: 165, attack: 0.02, len: 0.2, vol: 0.05 });
      seq([659, 880], 0.06, { type: 'sine', at: 0.14, attack: 0.004, vol: 0.09 });
    },
    // Petals open: a gentle rising major chord.
    Bloom: () => {
      seq([523, 659, 784, 1175], 0.055, { type: 'sine', attack: 0.02, len: 0.34, vol: 0.09 });
      note({ type: 'noise', f: 2000, to: 3600, attack: 0.08, len: 0.3, vol: 0.07 });
    },
    // The launcher thumps and the line pays out behind the iron.
    Harpoon: () => {
      note({ type: 'sine', f: 160, to: 55, attack: 0.002, len: 0.14, vol: 0.34 });
      note({ type: 'noise', f: 1200, to: 2800, attack: 0.02, len: 0.24, vol: 0.18 });
      note({ type: 'square', f: 880, to: 1320, at: 0.04, attack: 0.02, len: 0.22, vol: 0.03 });
    },
    // Five tubes fire one after another.
    Salvo: () => {
      for (let k = 0; k < 5; k++) {
        note({ type: 'noise', f: 900, to: 380, at: k * 0.07, attack: 0.002, len: 0.09, vol: 0.26 });
        note({ type: 'sine', f: 180, to: 60, at: k * 0.07, attack: 0.002, len: 0.1, vol: 0.22 });
      }
    },
    // A beacon arcs: electric buzz and a crack.
    ArcBeacon: () => {
      note({ type: 'sawtooth', f: 620, to: 1240, attack: 0.004, len: 0.12, vol: 0.06 });
      note({ type: 'noise', f: 5000, to: 2600, attack: 0.001, len: 0.09, vol: 0.2 });
      seq([1760, 2349, 1976], 0.03, { type: 'square', attack: 0.001, len: 0.04, vol: 0.04 });
    },
    // A lamp's warmth settles over a friend: a soft low major swell.
    LampWarmth: () => {
      chord([262, 330, 392], { type: 'sine', attack: 0.14, hold: 0.3, len: 0.8, vol: 0.07 });
      note({ type: 'sine', f: 784, at: 0.18, attack: 0.1, len: 0.5, vol: 0.04 });
    },
    // The press comes down on scrap: a clank, a crunch and a hiss of release.
    ScrapPress: () => {
      note({ type: 'square', f: 140, to: 70, attack: 0.002, len: 0.14, vol: 0.14 });
      note({ type: 'noise', f: 2400, to: 700, attack: 0.001, len: 0.16, vol: 0.32 });
      note({ type: 'noise', f: 5200, at: 0.18, attack: 0.03, len: 0.22, vol: 0.12 });
    },

    // --- World, shrines, bosses and Eclipses ---
    // The Provident's horn: two long low brass blasts' worth of A, beating slowly.
    Foghorn: () => {
      chord([55, 55.6, 82.4, 110], { type: 'sawtooth', attack: 0.18, hold: 1.2, len: 1.9, vol: 0.07 });
      note({ type: 'sine', f: 55, attack: 0.2, hold: 1.2, len: 2, vol: 0.3 });
      note({ type: 'noise', f: 180, attack: 0.2, hold: 1, len: 1.7, vol: 0.12 });
    },
    // A line catches and pulls taut.
    Tether: () => {
      note({ type: 'sine', f: 330, to: 660, attack: 0.01, hold: 0.12, len: 0.3, vol: 0.14 });
      note({ type: 'triangle', f: 333, to: 668, attack: 0.01, hold: 0.12, len: 0.3, vol: 0.1 });
    },
    // Old stone wakes: a deep bell with an inharmonic ring.
    Obelisk: () => {
      note({ type: 'sine', f: 110, attack: 0.004, len: 1.3, vol: 0.28 });
      note({ type: 'sine', f: 303, attack: 0.004, len: 1, vol: 0.1 });
      note({ type: 'sine', f: 594, attack: 0.004, len: 0.6, vol: 0.05 });
    },
    // A boss changes stance: a grinding drop, then a sharp rise.
    StanceShift: () => {
      note({ type: 'sawtooth', f: 220, to: 92, attack: 0.02, len: 0.3, vol: 0.09 });
      note({ type: 'square', f: 147, to: 587, at: 0.24, attack: 0.01, len: 0.22, vol: 0.06 });
      note({ type: 'noise', f: 1600, at: 0.42, attack: 0.002, len: 0.14, vol: 0.24 });
    },
    // A guard ring breaks: a crack and falling shards over a thud.
    RingBreak: () => {
      note({ type: 'noise', f: 4600, to: 1400, attack: 0.001, len: 0.24, vol: 0.34 });
      seq([2349, 1760, 2093, 1319, 988], 0.04, { type: 'sine', attack: 0.001, len: 0.12, vol: 0.08 });
      note({ type: 'sine', f: 120, to: 45, attack: 0.002, len: 0.3, vol: 0.32 });
    },
    // The sea comes in: a long wash that swells and drags.
    TideSurge: () => {
      note({ type: 'noise', f: 200, to: 1100, attack: 0.6, hold: 0.9, len: 1.8, vol: 0.34 });
      note({ type: 'noise', f: 2600, to: 600, at: 0.7, attack: 0.3, len: 1.3, vol: 0.14 });
      note({ type: 'sine', f: 48, to: 72, attack: 0.4, hold: 0.8, len: 1.6, vol: 0.24 });
    },
    // A piece of the Shroud falls: a whistle down, then the strike.
    ShroudMeteor: () => {
      note({ type: 'sine', f: 2100, to: 240, attack: 0.08, hold: 0.3, len: 0.55, vol: 0.1 });
      note({ type: 'noise', f: 340, to: 90, at: 0.52, attack: 0.003, len: 0.75, vol: 0.52 });
      note({ type: 'sine', f: 76, to: 30, at: 0.52, attack: 0.003, len: 0.7, vol: 0.42 });
    },
    // Two glass tones ring in sympathy.
    Resonance: () => {
      chord([740, 744, 1109], { type: 'sine', attack: 0.06, hold: 0.3, len: 0.9, vol: 0.07 });
      note({ type: 'sine', f: 1661, at: 0.12, attack: 0.04, len: 0.6, vol: 0.04 });
    },
    // A grove bursts into leaf: a rustle and a climbing Lydian figure.
    GroveBloom: () => {
      note({ type: 'noise', f: 1400, to: 4000, attack: 0.1, hold: 0.2, len: 0.6, vol: 0.13 });
      seq([370, 466, 523, 554, 740], 0.08, { type: 'triangle', attack: 0.01, len: 0.3, vol: 0.09 });
      chord([740, 932, 1109], { type: 'sine', at: 0.42, attack: 0.05, hold: 0.2, len: 0.8, vol: 0.06 });
    },
  };
}
