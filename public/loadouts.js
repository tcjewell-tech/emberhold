// Loadout presets: up to 8 named picks (hero, Aspect, blueprint, title) kept in this browser and carried in the
// profile string. The store and planLoadout are free of the DOM; createLoadoutUI is the row on hero select and in a draft.
import { ALL_HERO_IDS, HEROES, HERO_ASPECTS } from './sim.js';
import { cleanLoadouts, MAX_LOADOUTS } from './rooms.js';
import { el, btn } from './hud.js';

const KEY = 'emberhold-loadouts-v1';

export function createLoadoutStore(storage = null) {
  let rows = [];
  try { rows = cleanLoadouts(JSON.parse(storage?.getItem(KEY) ?? '[]')); } catch { /* starts empty */ }
  const keep = (next) => {
    rows = next;
    try { storage?.setItem(KEY, JSON.stringify(rows)); } catch { /* kept for this visit only */ }
  };
  const list = () => rows.map((r) => ({ ...r }));
  return {
    list,
    /** Adds the preset, or replaces the one of its name. { ok, name, replaced } or { ok: false, error: 'name' | 'full' }. */
    save(preset) {
      const [row] = cleanLoadouts([preset]);
      if (!row) return { ok: false, error: 'name' };
      const at = rows.findIndex((r) => r.name === row.name);
      if (at < 0 && rows.length >= MAX_LOADOUTS) return { ok: false, error: 'full' };
      keep(at < 0 ? [...rows, row] : rows.map((r, i) => (i === at ? row : r)));
      return { ok: true, name: row.name, replaced: at >= 0 };
    },
    /** { ok } or { ok: false, error: 'name' | 'used' }: a blank name, or one another preset has. */
    rename(from, to) {
      const at = rows.findIndex((r) => r.name === from);
      const [row] = at < 0 ? [] : cleanLoadouts([{ ...rows[at], name: to }]);
      if (!row) return { ok: false, error: 'name' };
      if (rows.some((r, i) => i !== at && r.name === row.name)) return { ok: false, error: 'used' };
      keep(rows.map((r, i) => (i === at ? row : r)));
      return { ok: true };
    },
    remove(name) {
      keep(rows.filter((r) => r.name !== name));
    },
    /** An imported profile's presets: never replaces or removes one of ours. Returns how many were added. */
    merge(incoming) {
      const added = cleanLoadouts(incoming).filter((row) => !rows.some((r) => r.name === row.name)).slice(0, MAX_LOADOUTS - rows.length);
      if (added.length) keep([...rows, ...added]);
      return added.length;
    },
  };
}

/**
 * What applying a preset can do here: the hero and Aspect (null if refused), the blueprint (null if none or gone) and a
 * line for each part that cannot be had. refuse(kind) says why a hero is not to be had now, or ''.
 */
export function planLoadout(preset, { blueprints = [], refuse = () => '' } = {}) {
  const problems = [];
  let pick = null, blueprint = null;
  if (!ALL_HERO_IDS.includes(preset.hero)) problems.push('There is no such hero.');
  else if (refuse(preset.hero)) problems.push(refuse(preset.hero));
  else pick = { kind: preset.hero, aspect: preset.aspect < HERO_ASPECTS[preset.hero].length ? preset.aspect : 0 };
  if (preset.blueprintName) { // the name decides: a saved id can mean another blueprint in another browser
    const same = blueprints.filter((b) => b.name === preset.blueprintName);
    blueprint = same.find((b) => b.id === preset.blueprint) ?? same[0] ?? null;
    if (!blueprint) problems.push(`The blueprint ${preset.blueprintName} is gone.`);
  }
  return { pick, blueprint, problems };
}

/**
 * current(): the { hero, aspect, title } a save takes. apply(preset): does it, and returns the lines of what it could not.
 * blueprints(): the library to choose from.
 */
export function createLoadoutUI({ store, blueprints, current, apply }) {
  const root = el('section', 'loadouts');
  root.setAttribute('aria-label', 'Loadouts');
  const name = el('input');
  name.setAttribute('maxlength', '24');
  name.setAttribute('placeholder', 'Loadout name');
  name.setAttribute('aria-label', 'Loadout name');
  const plan = el('select');
  plan.setAttribute('aria-label', 'Blueprint to keep in the loadout');
  const list = el('ul', 'loadoutList');
  const status = el('p', 'status');
  status.setAttribute('role', 'status');

  const tell = (text, bad = false) => {
    status.textContent = text;
    status.className = bad ? 'status bad' : 'status good';
  };

  function save() {
    const bp = blueprints().find((b) => b.id === plan.value);
    const res = store.save({ ...current(), name: name.value, blueprint: bp?.id ?? '', blueprintName: bp?.name ?? '' });
    if (!res.ok) return tell(res.error === 'full' ? `You have ${MAX_LOADOUTS} loadouts. Delete one first.` : 'Type a name for the loadout first.', true);
    name.value = '';
    render();
    tell(`${res.replaced ? 'Updated' : 'Saved'} ${res.name}.`);
  }

  function row(preset) {
    const li = el('li');
    const use = btn(preset.name, () => {
      const problems = apply(preset);
      plan.value = blueprints().find((b) => b.name === preset.blueprintName)?.id ?? '';
      tell(problems.length ? `Loaded ${preset.name}, except: ${problems.join(' ')}` : `Loaded ${preset.name}.`, problems.length > 0);
    }, 'use');
    use.title = [HEROES[preset.hero]?.name ?? preset.hero, preset.blueprintName].filter(Boolean).join(' · ');
    const rename = btn('Rename', () => {
      const res = store.rename(preset.name, name.value);
      if (!res.ok) return tell(res.error === 'used' ? 'Another loadout has that name already. Type a different one.' : 'Type a new name in the box above, then press Rename.', true);
      name.value = '';
      render();
      tell('Renamed.');
    }, 'small');
    rename.setAttribute('aria-label', `Rename ${preset.name}`);
    let sure = false; // asked twice: a deleted preset cannot be had back
    const drop = btn('Delete', () => {
      if (!sure) {
        sure = true;
        drop.textContent = 'Sure?';
        return;
      }
      store.remove(preset.name);
      render();
      tell(`Deleted ${preset.name}.`);
    }, 'small');
    drop.addEventListener('blur', () => { sure = false; drop.textContent = 'Delete'; });
    drop.setAttribute('aria-label', `Delete ${preset.name}`);
    li.append(use, rename, drop);
    return li;
  }

  function fill() {
    const chosen = plan.value;
    plan.replaceChildren(...[{ id: '', name: 'No blueprint' }, ...blueprints()].map((b) => {
      const option = el('option', '', b.name);
      option.value = b.id;
      return option;
    }));
    plan.value = blueprints().some((b) => b.id === chosen) ? chosen : '';
  }
  plan.addEventListener('focus', fill); // the library may have gained or lost one since

  function render() {
    fill();
    list.replaceChildren(...store.list().map(row));
  }

  const form = el('div', 'loadoutForm');
  form.append(el('h3', '', 'Loadouts'), name, plan, btn('Save pick', save));
  root.append(form, list, status);
  render();
  return { root, render };
}
