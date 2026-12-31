import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../public/lore.js';
import * as S from '../public/sim.js';
import { MAP_IDS } from '../public/maps.js';
import { thawContentManifest } from '../public/content-thaw.js';

const icons = ['sword', 'wall', 'crown', 'coin', 'gem', 'target', 'skull', 'shield', 'heart', 'fort', 'core',
  'moon', 'flag', 'fire', 'star', 'trophy', 'lock', 'relic', 'boss', 'shrine', 'map', 'convoy', 'blueprint',
  'replay', 'medal', 'prism', 'flame', 'bramble', 'scroll', 'book'];
const specialists = ['leech', 'sapper', 'hexer', 'burrower', 'warden_husk', 'obelisk_bearer', 'tetherer'];

test('loreHash is a repeatable, independently salted Mulberry32 draw in [0, 1)', () => {
  for (const seed of [0, 1, -1, 0x7fffffff, -0x80000000]) {
    assert.equal(L.loreHash(seed), L.loreHash(seed, 0));
    const rolls = Array.from({ length: 256 }, (_, salt) => L.loreHash(seed, salt));
    assert.ok(rolls.every(n => n >= 0 && n < 1));
    assert.ok(new Set(rolls).size > 250);
    for (let i = rolls.length - 1; i >= 0; i--) assert.equal(L.loreHash(seed, i), rolls[i]);
  }
  assert.notEqual(L.loreHash(1, 2), L.loreHash(2, 2));
});

test('the sim shares the immutable fragment rules and source vocabulary with the journal', () => {
  assert.equal(S.LORE_FRAGMENT_DEF, L.LORE_FRAGMENT_DEF);
  assert.equal(S.LORE_FRAGMENT_SOURCES, L.LORE_FRAGMENT_SOURCES);
  assert.ok(Object.isFrozen(L.LORE_FRAGMENT_DEF) && Object.isFrozen(L.LORE_FRAGMENT_SOURCES));
  assert.deepEqual(L.LORE_FRAGMENT_DEF, { ttl: 75, maxActive: 4, magnetR: 95, pickupR: 26,
    spawnDelay: 16, wreckChance: 0.35, dropChance: 0.5, minEmberDist: 300 });
  assert.deepEqual(L.LORE_FRAGMENT_SOURCES, ['map', 'wreck', 'drop', 'convoy', 'boss', 'shrine', 'core', 'fog']);
});

test('104 unique, profile-safe entries are indexed in reading order, with one secret origin', () => {
  assert.equal(L.LORE_ENTRIES.length, 104);
  assert.equal(new Set(L.LORE_IDS).size, 104);
  assert.deepEqual(L.LORE_IDS, L.LORE_ENTRIES.map(e => e.id));
  assert.deepEqual([...L.LORE_BY_ID.values()], L.LORE_ENTRIES);
  for (const id of L.LORE_IDS) assert.match(id, /^[a-z0-9_]{1,64}$/);
  assert.deepEqual(Object.keys(L.LORE_CATEGORY_LABELS), L.LORE_CATEGORIES);
  assert.deepEqual(L.LORE_CATEGORIES.map(cat => L.LORE_ENTRIES.filter(e => e.category === cat).length), [13, 11, 46, 14, 9, 11]);
  const sizes = { maps: 7, shrines: 5, convoy: 1, heroes: 11, relics: 32, synergies: 14, bosses: 7,
    specialists: 7, eclipses: 9, field_notes: 5, thaw: 5, origin: 1, bestiary: 14 };
  for (const [group, count] of Object.entries(sizes)) {
    assert.equal(L.LORE_GROUPS[group].length, count);
    if (group !== 'bestiary') assert.deepEqual(L.LORE_GROUPS[group], L.LORE_ENTRIES.filter(e => e.group === group).map(e => e.id));
  }
  assert.deepEqual(L.LORE_GROUPS.bestiary, [...L.LORE_GROUPS.bosses, ...L.LORE_GROUPS.specialists]);
  assert.deepEqual(L.LORE_GROUPS.convoy, ['lore_convoy_manifest']);
  assert.deepEqual(L.LORE_ENTRIES.filter(e => e.secret).map(e => e.id), ['lore_origin_first_ember']);
  assert.equal(L.LORE_BY_ID.get('lore_origin_first_ember').hint, 'Seek the oldest memory beneath the Core.');
});

test('the journal covers live content tables and supported icons, reporting omissions by name', () => {
  assert.deepEqual(L.validateLoreCatalog(), []);
  assert.deepEqual(L.validateLoreCatalog({ maps: S.MAP_IDS, heroes: S.ALL_HERO_IDS, relics: S.RELIC_IDS,
    synergies: S.SYNERGIES, bosses: S.BOSS_IDS, specialists, shrines: S.SHRINE_IDS, eclipses: S.ECLIPSE_IDS, icons }), []);
  const errors = L.validateLoreCatalog({ maps: ['missing'], synergies: ['missing'], icons: icons.filter(i => i !== 'scroll') });
  for (const name of ['lore_map_missing', 'lore_duo_missing', 'scroll']) assert.ok(errors.some(e => e.includes(name)));
});

test('the journal covers every Thaw definition', () => {
  const { heroes, relics, synergies, bosses, enemies, shrines, eclipses } = thawContentManifest();
  assert.deepEqual(L.validateLoreCatalog({ maps: MAP_IDS, heroes, relics, synergies, bosses,
    specialists: enemies, shrines, eclipses, icons }), []);
});

test('loreIdFor accepts only supported kinds and live keys', () => {
  const tables = { map: S.MAP_IDS, shrine: S.SHRINE_IDS, hero: S.ALL_HERO_IDS, relic: S.RELIC_IDS,
    duo: Object.keys(S.SYNERGIES), boss: S.BOSS_IDS, enemy: specialists, eclipse: S.ECLIPSE_IDS };
  for (const [kind, ids] of Object.entries(tables)) {
    for (const key of ids) assert.equal(L.loreIdFor(kind, key), `lore_${kind}_${key}`);
    assert.equal(L.loreIdFor(kind, 'unknown'), null);
  }
  assert.equal(L.loreIdFor('note', '1'), null);
  assert.equal(L.loreIdFor('origin', 'first_ember'), null);
  assert.equal(L.loreIdFor('relic_arc', 'coil'), null);
  assert.equal(L.loreIdFor('hero', undefined), null);
});

test('field notes fill gaps in order with either collection type and stop before the secret', () => {
  const ids = [1, 2, 3, 4, 5].map(i => `lore_note_${i}`);
  assert.deepEqual(L.LORE_GROUPS.field_notes, ids);
  for (const empty of [undefined, null, [], new Set()]) assert.equal(L.nextUnseenFieldNote(empty), ids[0]);
  const seen = [ids[2], ids[0], 'lore_hero_dart'];
  assert.equal(L.nextUnseenFieldNote(seen), ids[1]);
  assert.equal(L.nextUnseenFieldNote(new Set(seen)), ids[1]);
  assert.equal(L.nextUnseenFieldNote(ids), null);
  assert.equal(L.nextUnseenFieldNote(new Set(ids)), null);
});
