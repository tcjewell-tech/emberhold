import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createLoadoutStore, planLoadout } from '../public/loadouts.js';
import { encodeProfile, decodeProfile, MAX_LOADOUTS } from '../public/rooms.js';

const memory = () => {
  const kept = new Map();
  return { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => void kept.set(k, v) };
};
const preset = (name, extra = {}) => ({ name, hero: 'anvil', aspect: 0, blueprint: '', blueprintName: '', title: '', ...extra });

test('presets are saved, replaced by name, renamed, deleted, kept, and held to eight', () => {
  const storage = memory(), store = createLoadoutStore(storage);
  assert.equal(store.save(preset('  ')).error, 'name');
  assert.ok(store.save(preset('Wall')).ok);
  assert.equal(store.save(preset('Wall', { hero: 'cog' })).replaced, true);
  assert.deepEqual(createLoadoutStore(storage).list(), [preset('Wall', { hero: 'cog' })]);
  for (let i = 1; i < MAX_LOADOUTS; i++) store.save(preset(`n${i}`));
  assert.equal(store.save(preset('one more')).error, 'full');
  assert.equal(store.rename('Wall', ' ').error, 'name');
  assert.equal(store.rename('Wall', 'n1').error, 'used');
  assert.ok(store.rename('Wall', 'Gate').ok);
  store.remove('Gate');
  assert.equal(store.list().length, MAX_LOADOUTS - 1);
  assert.deepEqual(createLoadoutStore({ getItem: () => '{not json' }).list(), []);
});

test('a profile carries loadouts, and merging them never replaces or deletes ours', () => {
  const res = decodeProfile(encodeProfile({ loadouts: [preset('Wall', { hero: 'loom' }), preset('New'), { junk: 1 }] }));
  assert.equal(res.version, 2);
  const store = createLoadoutStore(memory());
  store.save(preset('Wall'));
  assert.equal(store.merge(res.data.loadouts), 1);
  assert.deepEqual(store.list().map((r) => [r.name, r.hero]), [['Wall', 'anvil'], ['New', 'anvil']]);
  assert.equal(store.merge(Array.from({ length: 20 }, (_, i) => preset(`m${i}`))), MAX_LOADOUTS - 2);
  assert.equal(store.merge([preset('late')]), 0);
});

test('applying says what it cannot have and does the rest', () => {
  const blueprints = [{ id: 'custom_1', name: 'Other' }, { id: 'custom_2', name: 'Ring' }];
  const ring = preset('a', { aspect: 1, blueprint: 'custom_1', blueprintName: 'Ring' });
  assert.deepEqual(planLoadout(ring, { blueprints }), { pick: { kind: 'anvil', aspect: 1 }, blueprint: blueprints[1], problems: [] });
  const taken = planLoadout(ring, { blueprints: [], refuse: () => 'Anvil is taken.' });
  assert.equal(taken.pick, null);
  assert.deepEqual(taken.problems, ['Anvil is taken.', 'The blueprint Ring is gone.']);
  assert.equal(planLoadout(preset('b', { hero: 'nobody' })).pick, null);
  assert.equal(planLoadout(preset('c', { aspect: 9 })).pick.aspect, 0);
});
