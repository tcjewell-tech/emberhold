import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { RELICS, SYNERGIES } from '../public/sim.js';
import * as lore from '../public/campaign-lore.js';

const {
  SPEAKERS, MISSION_SCRIPTS, SALVAGE_RECORDS, REMEMBRANCE_LORE, TRAVELER_JOURNAL,
  ISLAND_REGIONS, CANON_TIMELINE, getDialogue, getRecord, listRecordsForMission,
} = lore;

const root = join(import.meta.dirname, '..');
const source = readFileSync(join(root, 'public/campaign-lore.js'), 'utf8');

const MISSIONS = {
  '187D': ['p1_cradle', 'p2_first_night', 'p3_sundering'],
  '262D': ['c01_landfall', 'c02_the_count', 'c03_the_mantle', 'c04_blood_moon', 'c05_wellfire',
    'c06_the_anvil', 'c07_colossus', 'c08_the_raid', 'c09_matriarch', 'c10_the_stakes',
    'c11_sovereign', 'c12_citadel'],
  '263D': ['c13_pear_whip', 'c14_mooring', 'c15_the_eighty_six', 'c16_three_weights', 'c17_sunk_marches', 'c18_unburnt_band', 'c19_ilkas_voice', 'c20_first_thaw'],
  tales: ['t01_sunken_causeway', 't02_caldera_vents', 't03_overgrown_terraces', 't04_iron_and_void', 't05_barge_ghost', 't06_drowned_bell'],
};
const ALL_IDS = Object.values(MISSIONS).flat();
const STANDARD = ['start', 'phase_1', 'phase_2', 'phase_3', 'first_blood', 'ember_low',
  'boss_arrival', 'secondary_done', 'victory', 'defeat'];
const DRAMATIC = ['second_wind', 'sund_hammer', 'provident_crate', 'blood_moon_rise', 'wellfire_pull',
  'altar_offering', 'forge_temper', 'sovereign_whisper', 'patch_tear', 'refuse_hammer', 'crew_rally',
  'convoy_spotted', 'vent_eruption', 'specialist_ambush', 'weaver_split'];

const missions = Object.values(MISSION_SCRIPTS);
const comms = (m) => Object.values(m.commsByTrigger).flat();
const lines = (m) => [...m.briefing, ...comms(m), ...m.debriefing];
const filled = (value, label) => assert.ok(typeof value === 'string' && value.trim(), label);

test('the 29 missions are present, in order, with their era', () => {
  assert.deepEqual(Object.keys(MISSION_SCRIPTS), ALL_IDS);
  for (const [era, ids] of Object.entries(MISSIONS)) {
    for (const id of ids) {
      assert.equal(MISSION_SCRIPTS[id].id, id);
      assert.equal(MISSION_SCRIPTS[id].era, era, id);
    }
  }
});

test('each mission has its fields, a real canon source and a real region', () => {
  for (const m of missions) {
    for (const key of ['title', 'subtitle', 'act', 'region', 'summary', 'canonSource']) filled(m[key], `${m.id}.${key}`);
    assert.ok(['prologue', 'I', 'II', 'III', 'IV', 'V', 'VI', 'tales'].includes(m.act), m.id);
    assert.ok(existsSync(join(root, m.canonSource)), `${m.id}: ${m.canonSource}`);
    assert.ok(Object.hasOwn(ISLAND_REGIONS, m.region), `${m.id}: ${m.region}`);
    assert.ok(m.briefing.length >= 4 && m.briefing.length <= 8, `${m.id} briefing ${m.briefing.length}`);
    assert.ok(m.debriefing.length >= 3 && m.debriefing.length <= 6, `${m.id} debriefing ${m.debriefing.length}`);
    for (const line of m.briefing) filled(line.beat, `${m.id} beat`);
  }
});

test('each mission has the standard triggers, and each dramatic trigger is used', () => {
  for (const m of missions) {
    for (const trigger of STANDARD) assert.ok(m.commsByTrigger[trigger]?.length, `${m.id}.${trigger}`);
    for (const [trigger, list] of Object.entries(m.commsByTrigger)) assert.ok(list.length, `${m.id}.${trigger}`);
  }
  for (const trigger of DRAMATIC) assert.ok(missions.some((m) => m.commsByTrigger[trigger]), trigger);
});

test('every line has a known speaker, its portrait, and short radio text', () => {
  for (const m of missions) {
    for (const line of lines(m)) {
      assert.ok(Object.hasOwn(SPEAKERS, line.speaker), `${m.id}: ${line.speaker}`);
      assert.equal(line.portrait, SPEAKERS[line.speaker].portrait);
      filled(line.tone, `${m.id} tone`);
      filled(line.text, `${m.id} text`);
    }
    for (const line of comms(m)) assert.ok(line.text.length <= 140, `${m.id} (${line.text.length}): ${line.text}`);
  }
});

test('speakers have a full entry and cover the cast', () => {
  const cast = ['wren', 'tamsin', 'corin', 'dessa', 'anvil', 'dart', 'patch', 'cog', 'forge', 'idris',
    'thessa', 'onwe', 'sovereign', 'traveler', 'cinder', 'prism', 'bramble', 'colossus', 'matriarch',
    'leviathan', 'void_weaver', 'narrator', 'joss', 'ilka', 'bess', 'provident', 'chorus', 'hollow_star', 'kestrel', 'loom', 'vesper'];
  for (const id of cast) assert.ok(SPEAKERS[id], id);
  for (const [id, s] of Object.entries(SPEAKERS)) {
    assert.equal(s.id, id);
    for (const key of ['name', 'title', 'role', 'faction', 'era', 'portrait', 'tone']) filled(s[key], `${id}.${key}`);
    assert.match(s.colorToken, /^--[a-z]+$/, id);
    assert.ok(cast.includes(s.portrait), `${id} portrait ${s.portrait}`);
  }
});

test('speakers stay inside their era', () => {
  for (const m of missions) {
    for (const line of lines(m)) {
      const { era } = SPEAKERS[line.speaker];
      if (era === 'both') continue;
      if (m.era === '187D') assert.equal(era, '187D', `${m.id}: ${line.speaker}`);
      if (m.era === '262D') assert.ok(!['tales', '263D'].includes(era), `${m.id}: ${line.speaker}`);
      if (m.era === '263D') assert.notEqual(era, 'tales', `${m.id}: ${line.speaker}`);
    }
  }
});

test('the 22 Salvage Records are complete and match their missions', () => {
  const records = Object.values(SALVAGE_RECORDS);
  assert.equal(records.length, 22);
  records.forEach((r, i) => {
    assert.equal(SALVAGE_RECORDS[r.id], r);
    assert.equal(r.index, i + 1);
    assert.ok(r.id.startsWith(`rec_${String(i + 1).padStart(2, '0')}_`), r.id);
    for (const key of ['title', 'archivalHeader', 'sourceDate', 'author', 'summary', 'marginNote']) filled(r[key], `${r.id}.${key}`);
    assert.ok(r.paragraphs.length, r.id);
    for (const p of r.paragraphs) filled(p, r.id);
    assert.ok(existsSync(join(root, r.sourceFile)), r.sourceFile);
    assert.ok(MISSION_SCRIPTS[r.unlockMissionId], r.unlockMissionId); // two chapters give two records: the engine's own list has both
  });
  for (const m of missions) {
    if (m.recordUnlocked !== null) assert.equal(SALVAGE_RECORDS[m.recordUnlocked].unlockMissionId, m.id);
  }
});

test('Remembrance covers every Relic in the sim, and keeps classic apart from traveler echoes', () => {
  const classicDuos = ['stormfire', 'bloodforged', 'gatling', 'architect'];
  const ids = Object.keys(RELICS);
  assert.deepEqual(Object.keys(REMEMBRANCE_LORE).sort(), [...ids, ...classicDuos].sort());
  ids.forEach((id, i) => {
    const entry = REMEMBRANCE_LORE[id];
    assert.equal(entry.name, RELICS[id].name);
    assert.equal(entry.echoType, i < 12 ? 'classic' : 'traveler_echo', id);
    filled(entry.owner, id);
    filled(entry.memory, id);
  });
  for (const id of classicDuos) {
    assert.deepEqual(REMEMBRANCE_LORE[id].req, SYNERGIES[id].req);
    assert.equal(REMEMBRANCE_LORE[id].echoType, 'classic');
  }
});

test('expansion names stay out of the classic campaign', () => {
  const expansion = /\bCinder\b(?! Tide)|\bPrism\b|\bBramble\b(?!-mail)|Flame Mortar|Scrap Relay|Jump Pad|Convoy|Leviathan|Void Weaver|Merchant/;
  for (const m of missions.filter((x) => x.era !== 'tales')) {
    const text = [m.title, m.subtitle, m.summary, ...lines(m).map((l) => l.text)].join('\n');
    assert.doesNotMatch(text, expansion, m.id);
  }
  for (const r of Object.values(SALVAGE_RECORDS)) assert.doesNotMatch(JSON.stringify(r), expansion, r.id);
});

test('the traveler journal frames the six tales', () => {
  assert.deepEqual(Object.keys(TRAVELER_JOURNAL), MISSIONS.tales);
  for (const [id, entry] of Object.entries(TRAVELER_JOURNAL)) {
    assert.equal(entry.missionId, id);
    for (const key of ['id', 'title', 'teller', 'setting', 'caveat']) filled(entry[key], `${id}.${key}`);
    assert.ok(entry.paragraphs.length, id);
  }
});

test('the War Table regions have positions and era text', () => {
  assert.deepEqual(Object.keys(ISLAND_REGIONS).sort(), ['brazier_rise', 'breakwater_point', 'greenstep',
    'hearthvein', 'hearthwell', 'provident', 'ringwater', 'slagfields', 'sunk_marches', 'travelers_dock']);
  for (const [id, r] of Object.entries(ISLAND_REGIONS)) {
    assert.equal(r.id, id);
    filled(r.name, id);
    filled(r.tooltip, id);
    for (const n of [r.nx, r.ny]) assert.ok(n >= 0 && n <= 1, id);
    assert.ok(Object.values(r.eras).length, id);
  }
});

test('the timeline runs from The Fall to the Thaw of 263 D.', () => {
  const years = CANON_TIMELINE.map((t) => t.year).filter((y) => y !== null);
  assert.deepEqual(years, [...years].sort((a, b) => a - b));
  assert.equal(years[0], 0);
  assert.equal(years.at(-1), 263);
  for (const t of CANON_TIMELINE) for (const key of ['id', 'title', 'text']) filled(t[key], `${t.id}.${key}`);
  const at262 = CANON_TIMELINE.filter((t) => t.year === 262).map((t) => `${t.title} ${t.text}`).join(' ');
  const at263 = CANON_TIMELINE.filter((t) => t.year === 263).map((t) => t.text).join(' ');
  for (const fact of [/Rootlight/, /Cinder-Spires/, /eighty-six/, /three Hearth Lamps/i, /[Ff]our ballast coils/, /eight people/, /Corin Marrow dies/, /263 years/]) assert.match(at263, fact);
  for (const fact of [/312th/, /16th|Sixteenth/, /94|[Nn]inety-four/]) assert.match(at262, fact);
});

test('lookups return the data, and cleanly nothing for unknown ids', () => {
  assert.equal(getDialogue('p1_cradle', 'start'), MISSION_SCRIPTS.p1_cradle.commsByTrigger.start);
  assert.equal(getRecord('rec_01_fall'), SALVAGE_RECORDS.rec_01_fall);
  assert.deepEqual(listRecordsForMission('c01_landfall'), [SALVAGE_RECORDS.rec_01_fall]);
  for (const bad of ['nope', 'constructor', '__proto__', undefined]) {
    assert.deepEqual(getDialogue(bad, 'start'), []);
    assert.deepEqual(getDialogue('p1_cradle', bad), []);
    assert.equal(getRecord(bad), null);
    assert.deepEqual(listRecordsForMission(bad), []);
  }
});

test('canon names are spelled right', () => {
  for (const name of ['Orrin Brask', 'Sael Venn', 'Imre Tallow', 'Nell Wick', 'Maren Holt', 'Hearthwright',
    'Tidewarden', 'Seedkeeper', 'Brazier Rise', 'Breakwater Point', 'Greenstep', 'Ringwater']) {
    assert.ok(source.includes(name), name);
  }
});

test('the three open questions of canon are answered in the last two missions of Book I', () => {
  const textOf = (id) => lines(MISSION_SCRIPTS[id]).map((l) => l.text).join('\n');
  assert.match(textOf('c11_sovereign'), /[Cc]ome home/);
  assert.match(textOf('c11_sovereign'), /symptom/);
  assert.match(`${textOf('c12_citadel')}\n${MISSION_SCRIPTS.c12_citadel.summary}`, /blank|not told|left open|whether/i);
});

test('the module is plain data: no DOM, clock, randomness, links or long dashes', () => {
  assert.doesNotMatch(source, /Math\.random|Date\.now|\bdocument\.\w|\bwindow\.\w|innerHTML/m);
  const imports = [...source.matchAll(/^import .*from '(.+)';$/gm)].map((m) => m[1]);
  assert.ok(imports.every((f) => /^\.\/campaign-lore-\w+\.js$/.test(f)), String(imports)); // its own later chapters only
  assert.doesNotMatch(source, /https?:\/\//);
  assert.doesNotMatch(source, /[\u2013\u2014]/);
});
