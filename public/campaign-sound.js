// The campaign's score and effects: seven chiptune loops (the War Table, the Crossing, the Greenstep, the
// Sixteenth Citadel, the Travelers' Tales, and Book II's two, the Thaw and the Skyward Crossing), the four
// horn-calls of lore/canon.md section 6, the chimes of a mission (speech, a chapter, a checkpoint, an
// objective, a record, the two ends), and the five moments of Book II that have a sound of their own.
//
// Everything here is data or a pure function, as sound-extra.js is. sound.js owns the AudioContext, the
// one shared noise buffer and the buses: it spreads CAMPAIGN_THEMES into its themes and plays each
// entry of CAMPAIGN_SOUNDS with its own `note`, so a 'noise' voice here uses that one buffer too.

// ---------------------------------------------------------------------------
// Music, in the bar format of sound.js: [bass root, chord intervals, eight lead notes] (MIDI, 0 rests).
// Each loop is sixteen bars, an A phrase and a B phrase, so that it does not come round too soon.
// `lead`, `warm`, `heavy`, `drums` and `pad` are read by playStep in sound.js.

const maj = [0, 4, 7, 12], min = [0, 3, 7, 12], dom7 = [0, 4, 7, 10], min7 = [0, 3, 7, 10];
const maj7 = [0, 4, 7, 11], sus2 = [0, 2, 7, 12], sus4 = [0, 5, 7, 12], fifth = [0, 7, 12, 19];

export const CAMPAIGN_THEMES = {
  // The War Table: D Dorian, slow and warm over a heartbeat. It opens on the Hearth call's two short notes.
  campaign_wartable: {
    bpm: 84, warm: true, pad: true, drums: 'soft', lead: 'triangle',
    bass: 'r.......f...o...', arp: '0...1...2...3...',
    bars: [
      [38, min7, [81, 81, 0, 77, 0, 74, 0, 0]],
      [43, maj, [79, 0, 0, 74, 0, 71, 74, 0]],
      [36, maj7, [76, 76, 0, 72, 0, 79, 0, 0]],
      [33, min7, [76, 0, 72, 0, 69, 0, 0, 0]],
      [38, min7, [81, 81, 0, 84, 0, 86, 0, 0]],
      [34, maj7, [86, 0, 81, 0, 77, 0, 74, 0]],
      [36, maj, [76, 0, 79, 0, 84, 0, 83, 79]],
      [33, sus4, [81, 0, 0, 0, 0, 0, 0, 0]],
      [41, maj7, [77, 0, 81, 0, 84, 0, 81, 0]],
      [36, maj, [79, 0, 76, 0, 72, 0, 0, 0]],
      [43, maj, [74, 0, 79, 0, 83, 0, 79, 0]],
      [38, min, [81, 0, 0, 77, 74, 0, 0, 0]],
      [41, maj7, [77, 0, 81, 0, 84, 0, 88, 0]],
      [40, min7, [86, 0, 83, 0, 79, 0, 76, 0]],
      [33, dom7, [73, 0, 76, 0, 79, 0, 81, 0]],
      [38, sus2, [74, 0, 0, 0, 0, 0, 0, 0]],
    ],
  },
  // The Crossing, 187 D.: A minor, a rolling three-three-two bass under a square lead, as oars pull.
  campaign_crossing: {
    bpm: 104, lead: 'square',
    bass: 'r..f..o.r..f..o.', arp: '0.2.1.3.0.2.1.3.',
    bars: [
      [33, min, [69, 0, 72, 76, 0, 76, 74, 72]],
      [31, maj, [71, 0, 74, 79, 0, 79, 76, 74]],
      [29, maj, [72, 0, 77, 81, 0, 81, 79, 77]],
      [28, dom7, [76, 0, 0, 80, 83, 0, 80, 0]],
      [33, min, [81, 0, 84, 88, 0, 88, 86, 84]],
      [29, maj, [84, 0, 81, 77, 0, 77, 79, 81]],
      [31, maj, [83, 0, 79, 74, 0, 74, 76, 79]],
      [28, dom7, [76, 0, 80, 0, 83, 0, 0, 0]],
      [36, maj, [76, 0, 79, 84, 0, 0, 83, 79]],
      [31, maj, [74, 0, 79, 83, 0, 0, 79, 74]],
      [33, min, [72, 0, 76, 81, 0, 0, 79, 76]],
      [28, min, [71, 0, 0, 76, 79, 0, 0, 0]],
      [29, maj, [77, 0, 81, 84, 0, 0, 81, 77]],
      [36, maj, [76, 0, 79, 84, 0, 88, 0, 84]],
      [38, min, [86, 0, 81, 77, 0, 74, 0, 0]],
      [28, dom7, [80, 0, 83, 0, 88, 0, 0, 0]],
    ],
  },
  // The Greenstep: G major, drumless, a sine tune over held sevenths. The only soil on the island.
  campaign_greenstep: {
    bpm: 92, warm: true, pad: true, drums: false, lead: 'sine',
    bass: 'r.......f.......', arp: '0..1..2..3..2..1',
    bars: [
      [43, maj, [74, 0, 79, 0, 83, 0, 81, 79]],
      [40, min7, [79, 0, 0, 76, 0, 71, 0, 0]],
      [36, maj7, [76, 0, 79, 0, 83, 0, 84, 0]],
      [38, sus4, [81, 0, 0, 79, 78, 0, 0, 0]],
      [43, maj, [74, 0, 79, 0, 83, 0, 86, 0]],
      [40, min7, [88, 0, 86, 0, 83, 0, 79, 0]],
      [36, maj7, [79, 0, 76, 0, 72, 0, 76, 0]],
      [38, maj, [78, 0, 0, 0, 74, 0, 0, 0]],
      [45, min7, [76, 0, 81, 0, 84, 0, 0, 0]],
      [38, dom7, [78, 0, 81, 0, 84, 0, 81, 0]],
      [47, min7, [83, 0, 0, 78, 0, 74, 0, 0]],
      [40, min, [79, 0, 0, 76, 0, 0, 71, 0]],
      [36, maj, [72, 0, 76, 0, 79, 0, 84, 0]],
      [43, maj, [83, 0, 79, 0, 74, 0, 79, 0]],
      [45, min7, [81, 0, 0, 79, 76, 0, 0, 0]],
      [38, sus4, [79, 0, 0, 0, 78, 0, 0, 0]],
    ],
  },
  // The Sixteenth Citadel: a D major march with the full kit. Its first bar climbs as the Raid call does.
  campaign_citadel: {
    bpm: 126, heavy: true, lead: 'square',
    bass: 'r...r.f.r...o.f.', arp: '0.1.2.3.2.1.0.3.',
    bars: [
      [38, maj, [74, 0, 78, 0, 81, 0, 86, 0]],
      [43, maj, [83, 0, 0, 79, 83, 0, 86, 0]],
      [45, maj, [85, 0, 0, 81, 85, 0, 88, 0]],
      [38, maj, [86, 0, 0, 0, 81, 0, 78, 0]],
      [35, min, [78, 0, 74, 0, 78, 0, 83, 0]],
      [43, maj, [79, 0, 83, 0, 86, 0, 83, 0]],
      [40, min7, [79, 0, 76, 0, 83, 0, 79, 0]],
      [45, dom7, [81, 0, 85, 0, 88, 0, 0, 0]],
      [38, maj, [90, 0, 0, 86, 0, 81, 0, 0]],
      [42, min, [85, 0, 0, 81, 0, 78, 0, 0]],
      [43, maj, [83, 0, 0, 79, 0, 74, 79, 83]],
      [45, sus4, [86, 0, 0, 0, 85, 0, 0, 0]],
      [35, min, [78, 0, 83, 0, 86, 0, 90, 0]],
      [43, maj, [91, 0, 86, 0, 83, 0, 79, 0]],
      [45, dom7, [85, 0, 88, 0, 81, 0, 85, 0]],
      [38, fifth, [86, 0, 0, 0, 0, 0, 0, 74]],
    ],
  },
  // The Travelers' Tales: E Phrygian dominant, a sly tune told on a boat, never quite at home.
  campaign_tales: {
    bpm: 110, lead: 'triangle',
    bass: 'r..o..r.f..o..f.', arp: '..0.2...1.3..2..',
    bars: [
      [40, maj, [76, 0, 77, 80, 0, 77, 76, 0]],
      [41, maj, [77, 0, 81, 84, 0, 81, 77, 0]],
      [40, maj, [76, 0, 80, 83, 0, 80, 76, 0]],
      [38, min, [74, 0, 77, 0, 76, 0, 0, 0]],
      [40, maj, [88, 0, 89, 92, 0, 89, 88, 0]],
      [41, maj, [84, 0, 81, 77, 0, 81, 84, 0]],
      [38, min, [86, 0, 81, 77, 0, 74, 0, 0]],
      [40, dom7, [76, 0, 80, 0, 83, 0, 86, 0]],
      [45, min, [81, 0, 84, 0, 88, 0, 84, 81]],
      [43, maj, [79, 0, 83, 0, 86, 0, 83, 79]],
      [41, maj, [77, 0, 81, 0, 84, 0, 81, 77]],
      [40, maj, [76, 0, 0, 80, 83, 0, 0, 0]],
      [45, min, [81, 0, 84, 0, 88, 0, 93, 0]],
      [43, maj, [91, 0, 86, 0, 83, 0, 79, 0]],
      [41, maj7, [77, 0, 76, 0, 77, 0, 81, 0]],
      [40, dom7, [80, 0, 0, 76, 0, 0, 0, 0]],
    ],
  },
  // Act V, the Thaw: the Citadel's own key, D major, with the march gone out of it. It opens on the Hearth
  // call's two short notes, and keeps stopping to listen.
  campaign_thaw: {
    bpm: 88, warm: true, pad: true, drums: 'soft', lead: 'triangle',
    bass: 'r.....f...o.....', arp: '0...2...1...3...',
    bars: [
      [38, maj, [74, 74, 0, 78, 0, 81, 0, 0]],
      [35, min7, [78, 0, 74, 0, 71, 0, 0, 0]],
      [43, maj7, [71, 0, 74, 0, 78, 0, 79, 0]],
      [33, sus4, [76, 0, 0, 74, 0, 0, 73, 0]],
      [38, maj, [74, 74, 0, 78, 0, 81, 0, 86]],
      [42, min7, [85, 0, 81, 0, 78, 0, 0, 0]],
      [43, maj7, [83, 0, 79, 0, 74, 0, 78, 0]],
      [33, dom7, [76, 0, 79, 0, 81, 0, 0, 0]],
      [43, maj, [83, 0, 0, 81, 79, 0, 74, 0]],
      [38, maj, [78, 0, 0, 76, 74, 0, 0, 0]],
      [40, min7, [76, 0, 79, 0, 83, 0, 0, 0]],
      [33, sus4, [81, 0, 0, 0, 76, 0, 0, 0]],
      [35, min, [78, 0, 83, 0, 86, 0, 83, 0]],
      [43, maj7, [83, 0, 78, 0, 74, 0, 0, 0]],
      [33, dom7, [76, 0, 73, 0, 76, 0, 79, 0]],
      [38, sus2, [74, 0, 74, 0, 0, 0, 0, 0]],
    ],
  },
  // Act VI, the Skyward Crossing: a high sine tune over almost no bass. Its home, E, is only ever suspended,
  // until the last two bars bring in the third and the whole loop comes to rest.
  campaign_skyward: {
    bpm: 100, warm: true, pad: true, drums: false, lead: 'sine',
    bass: 'r...............', arp: '0..1..2..3......',
    bars: [
      [40, sus2, [83, 0, 0, 0, 88, 0, 0, 0]],
      [33, maj7, [85, 0, 0, 88, 0, 0, 0, 0]],
      [42, sus4, [83, 0, 85, 0, 90, 0, 0, 0]],
      [35, sus4, [88, 0, 0, 0, 90, 0, 0, 0]],
      [40, sus2, [83, 0, 0, 88, 0, 90, 0, 0]],
      [33, maj7, [92, 0, 88, 0, 85, 0, 0, 0]],
      [37, min7, [88, 0, 83, 0, 80, 0, 0, 0]],
      [35, sus4, [78, 0, 0, 0, 83, 0, 0, 0]],
      [33, maj7, [80, 0, 85, 0, 88, 0, 0, 0]],
      [37, min7, [88, 0, 0, 83, 0, 0, 0, 0]],
      [42, min7, [85, 0, 88, 0, 90, 0, 0, 0]],
      [35, sus4, [90, 0, 0, 88, 0, 0, 0, 0]],
      [33, maj7, [92, 0, 0, 90, 88, 0, 85, 0]],
      [42, min7, [88, 0, 0, 85, 0, 0, 81, 0]],
      [35, maj, [83, 0, 87, 0, 90, 0, 0, 0]],
      [40, maj, [92, 0, 0, 0, 88, 0, 0, 0]],
    ],
  },
};
export const CAMPAIGN_THEME_NAMES = Object.keys(CAMPAIGN_THEMES);

/** The loop for a mission's place in the story: its era and act, as the snapshot's `era` and `act` give them. */
export function campaignThemeFor(campaign) {
  if (!campaign || typeof campaign !== 'object') return 'campaign_wartable';
  if (campaign.era === 'tales') return 'campaign_tales';
  if (campaign.era === '187D') return 'campaign_crossing';
  if (campaign.act === 'act5_thaw') return 'campaign_thaw';
  if (campaign.act === 'act6_skyward') return 'campaign_skyward';
  return campaign.act === 'act4_citadel' ? 'campaign_citadel' : 'campaign_greenstep';
}

// ---------------------------------------------------------------------------
// Effects. Each is a list of notes in the options sound.js's `note` takes:
// { type ('triangle' by default; 'noise' is the shared buffer), f, to, at, len, vol, attack, hold }.

const seq = (freqs, step, extra = {}) => freqs.flatMap((f, k) => (f ? [{ len: step * 1.8, ...extra, f, at: (extra.at ?? 0) + k * step }] : []));
const chord = (freqs, extra = {}) => freqs.map((f) => ({ ...extra, f }));
/** A tune with rhythm: [frequency (0 rests), length in beats] pairs. */
const melody = (pairs, beat, extra = {}) => {
  let at = extra.at ?? 0;
  const notes = [];
  for (const [f, beats] of pairs) {
    if (f) notes.push({ len: beats * beat * 1.5, hold: beats * beat * 0.6, ...extra, f, at });
    at += beats * beat;
  }
  return notes;
};
const roll = (count, gap, vol, at = 0) => Array.from({ length: count }, (_, k) => ({ type: 'noise', f: 1400, len: 0.06, attack: 0.002, at: at + k * gap, vol: vol * (0.5 + (0.5 * k) / count) }));

/**
 * One note of the Keepers' horn: a sawtooth for the brass (the voice a test tells the call by), a triangle an
 * octave under it for the bore, and a breath of noise as it speaks.
 */
const horn = (f, to, len, at = 0, vol = 1) => [
  { type: 'sawtooth', f, to, at, len, attack: 0.045, hold: len * 0.72, vol: 0.085 * vol },
  { type: 'triangle', f: f / 2, to: to / 2, at, len, attack: 0.05, hold: len * 0.72, vol: 0.2 * vol },
  { type: 'noise', f: 620, to: 420, at, len: Math.min(0.16, len), attack: 0.03, vol: 0.07 * vol },
];

export const CAMPAIGN_SOUNDS = {
  // --- The horn-calls (canon section 6): Hearth is two short notes, Well one falling note, Raid one long rising note.
  HornHearth: [...horn(196, 196, 0.24), ...horn(196, 196, 0.24, 0.34)],
  HornWell: horn(294, 196, 0.95),
  HornRaid: horn(147, 294, 1.5),
  // The fourth call, sounded once, for the Sixteenth Citadel: a deep brass chord, held level.
  HornLevel: [
    ...[73.4, 110, 146.8, 185].flatMap((f) => horn(f, f, 2.3, 0, 0.8)),
    { type: 'sine', f: 36.7, len: 2.3, attack: 0.12, hold: 1.6, vol: 0.3 },
  ],

  // --- A mission's chimes
  // A line of speech arrives: two quick blips, as a lamp shutter clicks.
  CommsBlip: [
    ...seq([1175, 1568], 0.05, { type: 'square', attack: 0.002, len: 0.06, vol: 0.05 }),
    { type: 'noise', f: 3800, attack: 0.001, len: 0.025, vol: 0.07 },
  ],
  // A chapter opens: a drum roll, a rising open fifth on brass, and a held chord.
  ChapterStart: [
    ...roll(10, 0.04, 0.11),
    ...melody([[147, 2], [220, 2], [294, 5]], 0.12, { type: 'sawtooth', at: 0.4, attack: 0.02, vol: 0.06 }),
    ...melody([[73.4, 4], [147, 5]], 0.12, { at: 0.4, attack: 0.03, vol: 0.2 }),
    ...chord([294, 440, 587], { type: 'sine', at: 0.88, attack: 0.06, hold: 0.5, len: 1.4, vol: 0.07 }),
  ],
  // The next phase begins: a bar-line swell that settles on a fifth.
  PhaseChange: [
    { type: 'noise', f: 400, to: 2200, attack: 0.16, len: 0.3, vol: 0.14 },
    ...chord([392, 587], { at: 0.2, attack: 0.01, hold: 0.16, len: 0.6, vol: 0.13 }),
  ],
  // A checkpoint is kept: a lamp is trimmed, then two soft bells a fourth apart.
  Checkpoint: [
    { type: 'noise', f: 2600, attack: 0.002, len: 0.04, vol: 0.1 },
    ...seq([784, 1047], 0.11, { type: 'sine', attack: 0.004, len: 0.5, vol: 0.12 }),
    { type: 'sine', f: 2093, at: 0.11, attack: 0.004, len: 0.4, vol: 0.04 },
  ],
  // An objective is done: a quick rising triad and a tick.
  ObjectiveDone: [
    ...seq([659, 784, 988], 0.055, { type: 'square', attack: 0.002, len: 0.1, vol: 0.06 }),
    { f: 1319, at: 0.165, attack: 0.004, len: 0.32, vol: 0.13 },
  ],
  // A beacon takes: a soft whoomp of flame and a bell over it.
  BeaconLit: [
    { type: 'noise', f: 380, to: 1500, attack: 0.03, hold: 0.08, len: 0.36, vol: 0.26 },
    ...chord([880, 1319], { type: 'sine', at: 0.06, attack: 0.004, len: 0.6, vol: 0.09 }),
  ],
  // The chain cradle is struck: links clank, and the weight of it answers underneath.
  CradleHurt: [
    ...seq([1870, 1410], 0.045, { type: 'square', attack: 0.001, len: 0.05, vol: 0.05 }),
    { type: 'noise', f: 3000, to: 900, attack: 0.001, len: 0.09, vol: 0.2 },
    { type: 'sine', f: 110, to: 52, len: 0.26, vol: 0.34 },
  ],
  // A page joins the Salvage Record: paper turns, then a small climbing bell line.
  RecordUnlock: [
    { type: 'noise', f: 2400, to: 5200, attack: 0.04, hold: 0.1, len: 0.22, vol: 0.1 },
    ...seq([988, 1175, 1480, 1976], 0.07, { type: 'sine', at: 0.16, attack: 0.003, len: 0.34, vol: 0.1 }),
    ...chord([1480, 1976], { type: 'sine', at: 0.5, attack: 0.01, hold: 0.2, len: 0.8, vol: 0.05 }),
  ],
  // The mission is won: a brass fanfare that ends on the horn, level and whole.
  CampaignVictory: [
    ...roll(8, 0.04, 0.12),
    ...melody([[392, 1], [392, 1], [523, 2], [659, 2], [784, 4]], 0.1, { type: 'square', at: 0.32, attack: 0.006, vol: 0.07 }),
    ...melody([[196, 2], [262, 4], [392, 4]], 0.1, { at: 0.32, attack: 0.01, vol: 0.16 }),
    ...[196, 294, 392, 494].flatMap((f) => horn(f, f, 1.5, 1.3, 0.55)),
  ],
  // The mission is lost: the Well call's falling note twice, lower each time, and wind where the fire was.
  CampaignDefeat: [
    ...horn(294, 196, 0.8, 0, 0.9),
    ...horn(196, 131, 1.2, 0.85, 0.9),
    ...chord([98, 117, 147], { type: 'sine', at: 0.85, attack: 0.3, hold: 1, len: 2.2, vol: 0.1 }),
    { type: 'noise', f: 340, to: 140, at: 0.4, attack: 0.5, hold: 0.9, len: 2.3, vol: 0.17 },
  ],

  // --- Book II
  // The barge sounds: lower than any horn on the island, two pipes that no longer agree, and loose plate rattling.
  BargeHorn: [
    ...horn(55, 55, 3.2, 0, 0.95),
    ...horn(55.6, 55.6, 3.1, 0.06, 0.6),
    { type: 'sine', f: 55, len: 3.3, attack: 0.2, hold: 2.4, vol: 0.2 },
    ...seq(Array(14).fill(1100), 0.17, { type: 'noise', at: 0.7, attack: 0.002, len: 0.05, vol: 0.05 }),
  ],
  // A lamp takes: the shutter clicks, the wick catches, and a warm fifth stands in the glass.
  LampLit: [
    ...seq([2600, 3400], 0.07, { type: 'noise', attack: 0.001, len: 0.025, vol: 0.09 }),
    { type: 'noise', f: 300, to: 900, at: 0.14, attack: 0.05, hold: 0.06, len: 0.34, vol: 0.16 },
    ...chord([293.7, 440], { at: 0.18, attack: 0.12, hold: 0.7, len: 1.6, vol: 0.12 }),
    { type: 'sine', f: 880, at: 0.24, attack: 0.02, len: 0.9, vol: 0.06 },
  ],
  // The hearthstone cracks once, like a pond, a long way down. Then the root runs out along the ground.
  RootCrack: [
    { type: 'noise', f: 5200, to: 700, attack: 0.001, len: 0.1, vol: 0.26 },
    { type: 'sine', f: 190, to: 41, attack: 0.002, hold: 0.06, len: 0.7, vol: 0.4 },
    ...seq([2350, 1760, 1320], 0.06, { type: 'sine', at: 0.05, attack: 0.001, len: 0.4, vol: 0.05 }),
    ...seq([146.8, 220, 293.7, 370, 440, 587], 0.16, { at: 0.75, attack: 0.05, hold: 0.25, len: 1.1, vol: 0.1 }),
  ],
  // Three horns, one to a hold, come in one after another on the same note and hold it level till they stop together.
  HornsLevel: [73.4, 146.8, 293.7].flatMap((f, k) => horn(f, f, 3.8 - k * 0.45, k * 0.45, [1, 0.8, 0.55][k])),
  // The Shroud opens. No bang: a hush goes out, and a chord goes up, and does not stop anywhere.
  BlueSky: [
    { type: 'noise', f: 500, to: 2600, attack: 1.1, hold: 0.4, len: 3, vol: 0.08 },
    { type: 'sine', f: 73.4, attack: 0.6, hold: 2, len: 3.9, vol: 0.2 },
    ...[146.8, 220, 293.7, 370, 440, 587, 880, 1174.7].map((f, k) => ({ type: 'sine', f, at: k * 0.3, attack: 0.5, hold: 2.2 - k * 0.25, len: 3.9 - k * 0.3, vol: 0.09 - k * 0.006 })),
  ],
};
export const CAMPAIGN_SOUND_NAMES = Object.keys(CAMPAIGN_SOUNDS);

/** The sound of each horn-call (`call` in a campaignResult for triggerHorn); undefined for a call there is none of. */
export const HORN_SOUNDS = { hearth: 'HornHearth', well: 'HornWell', raid: 'HornRaid', level: 'HornLevel' };
export const hornSound = (call) => (typeof call === 'string' && Object.hasOwn(HORN_SOUNDS, call) ? HORN_SOUNDS[call] : undefined);

// ---------------------------------------------------------------------------
// Cues: which of the sounds above the change from one snapshot's `s.campaign` to the next asks for.

const CRADLE_STEPS = 10; // the cradle sounds as its health passes each tenth, not at every scratch
const tenth = (k) => (k && k.max > 0 ? Math.floor((Math.max(0, k.hp) / k.max) * CRADLE_STEPS - 1e-9) : 0);
const listOf = (v) => (Array.isArray(v) ? v : []);
// Book II's own moments. A scene is known by its id, a mark by its kind. Book I's lamps keep the sound they had.
const SCENE_CUES = new Map([['c13_horn', 'BargeHorn'], ['pear_bloom', 'RootCrack'], ['three_lamps', 'LampLit'], ['blue_sky', 'BlueSky']]);
const MARK_CUES = new Map([['lamp', 'LampLit'], ['root', 'RootCrack'], ['horn', 'BargeHorn']]);
const isBookTwo = (c) => c.act === 'act5_thaw' || c.act === 'act6_skyward';
const doneIds = (list) => new Set(listOf(list).filter((o) => o && o.done === true).map((o) => o.id));

/**
 * The names of the sounds to play, in order, for the step from `prev` to `next` (two values of `s.campaign`, either of
 * which may be absent). Pure: the same pair gives the same list, and neither is changed.
 *
 * - a mission begins (no `prev`, or another mission): ChapterStart, and nothing else
 * - the outcome is set: CampaignVictory or CampaignDefeat, and nothing else
 * - the phase moved on: PhaseChange
 * - an objective that was not done is done: ObjectiveDone (once, however many). Across a phase change only the
 *   optional ones are compared, because the phase's own list is a new one. A guard (Ember, cradle, falls) that
 *   comes back to "true so far" sounds too: the snapshot does not say which rows are guards.
 * - a beacon is lit: BeaconLit. In Book II a lamp, a root and a horn have a sound each, and horns that are held
 *   together are HornsLevel. Those can end their phase before the next snapshot, so a phase left behind with
 *   them still waiting sounds it too.
 * - one of Book II's great scenes opens: its own sound
 * - a record is unlocked: RecordUnlock
 * - a new line of speech (`comms.id`): CommsBlip
 * - the cradle's health fell past a tenth of its full health: CradleHurt
 * - a checkpoint was taken (`checkpointPhase` moved, or `checkpointReady` became true): Checkpoint
 */
export function campaignCues(prev, next) {
  if (!next || typeof next !== 'object') return [];
  if (!prev || typeof prev !== 'object' || prev.missionId !== next.missionId) return ['ChapterStart'];
  if (next.outcome !== prev.outcome && (next.outcome === 'victory' || next.outcome === 'defeat')) {
    return [next.outcome === 'victory' ? 'CampaignVictory' : 'CampaignDefeat'];
  }
  const cues = [], moved = next.phaseIndex !== prev.phaseIndex;
  if (moved) cues.push('PhaseChange');

  const was = listOf(prev.objectives), wasDone = doneIds(was), known = new Set(was.map((o) => o?.id));
  if (listOf(next.objectives).some((o) => o && o.done === true && known.has(o.id) && !wasDone.has(o.id) && (!moved || o.optional === true))) cues.push('ObjectiveDone');

  const waiting = listOf(prev.beacons).filter((b) => b && b.done !== true), now = doneIds(next.beacons);
  const lit = moved ? [] : waiting.filter((b) => now.has(b.id));
  if (!isBookTwo(next)) {
    if (lit.length) cues.push('BeaconLit');
  } else {
    const horns = (next.phaseIndex > prev.phaseIndex ? waiting : lit).filter((b) => b.kind === 'horn');
    if (horns.length > 1) cues.push('HornsLevel');
    else for (const b of lit) cues.push(MARK_CUES.get(b.kind) ?? 'BeaconLit');
    if (next.cutscene && next.cutscene.id !== prev.cutscene?.id && SCENE_CUES.has(next.cutscene.id)) cues.push(SCENE_CUES.get(next.cutscene.id));
  }
  if (listOf(next.unlockedRecords).length > listOf(prev.unlockedRecords).length) cues.push('RecordUnlock');
  if (next.comms && next.comms.id !== undefined && next.comms.id !== prev.comms?.id) cues.push('CommsBlip');
  if (prev.cradle && next.cradle && next.cradle.hp < prev.cradle.hp && tenth(next.cradle) < tenth(prev.cradle)) cues.push('CradleHurt');
  if (next.checkpointPhase !== prev.checkpointPhase || (next.checkpointReady === true && prev.checkpointReady !== true)) cues.push('Checkpoint');
  return [...new Set(cues)]; // three lamps in one step are one sound, and so are a root and the scene it opens
}
