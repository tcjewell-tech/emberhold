// The "Make your own" tab of the challenges sheet: the form, the challenge in words, and its code.
// DOM only; every rule is challenge-forge.js's. Built as theater.js builds: no HTML strings, no inline colour.
import {
  FORGE_DEFAULTS, FORGE_GOALS, FORGE_LIMITS, FORGE_ERRORS,
  sanitizeForge, encodeForge, decodeForge, forgeSummary,
} from './challenge-forge.js';
import { kit } from './theater.js';
import { ALL_HERO_IDS, HEROES, HERO_ASPECTS, MAP_IDS, MAPS, ECLIPSE_IDS, ECLIPSES, STAKES, STRUCTS } from './sim.js';

const WAVE_SIZES = [50, 75, 100, 125, 150, 200];

export function createForgeUI({ container, store = null, callbacks = {} } = {}) {
  const { el, button, call, select, field } = kit(container, callbacks);
  const options = (node, list) => {
    node.replaceChildren(...list.map(([id, text]) => {
      const option = el('option', { text });
      option.value = String(id);
      return option;
    }));
  };
  const input = (act, type, attrs = {}) => el('input', { type, attrs: { 'data-act': act, ...attrs } });
  const number = (act, [min, max]) => input(act, 'number', { min, max, step: 1 });
  const heroes = ALL_HERO_IDS.map(id => [id, `${HEROES[id].name} · ${HEROES[id].role}`]);
  const aspects = id => (HERO_ASPECTS[id] ?? []).map((a, k) => [k, a.name]);

  const c = {
    title: input('forge-title', 'text', { maxlength: FORGE_LIMITS.title }),
    map: select('forge-map', MAP_IDS.map(id => [id, MAPS[id].name]), FORGE_DEFAULTS.map, 'Map'),
    stake: select('forge-stake', STAKES.map(s => [String(s.id), s.name]), '0', 'Stake'),
    eclipse: select('forge-eclipse', [['', 'As the Stake brings them'], ...ECLIPSE_IDS.map(id => [id, `Every night: ${ECLIPSES[id].name}`])], '', 'Eclipse'),
    hero: select('forge-hero', [['', 'Free choice'], ...heroes], '', 'Hero'),
    aspect: select('forge-aspect', [], '', 'Aspect'),
    goal: select('forge-goal', Object.entries(FORGE_GOALS).map(([id, g]) => [id, g.name]), FORGE_DEFAULTS.goal, 'Goal'),
    target: number('forge-target', [1, FORGE_GOALS.nights.max]),
    scrap: number('forge-scrap', FORGE_LIMITS.scrap),
    day: number('forge-day', FORGE_LIMITS.day),
    waves: select('forge-waves', WAVE_SIZES.map(n => [String(n), `${n}%`]), '100', 'Wave size'),
    tyrants: input('forge-tyrants', 'checkbox'),
  };
  const bans = Object.keys(STRUCTS).map(type => [type, input(`forge-ban-${type}`, 'checkbox')]);
  // The player's own hero, asked for only when the challenge leaves it free.
  const playHero = select('forge-play-hero', heroes, ALL_HERO_IDS[0], 'Play as');
  const playAspect = select('forge-play-aspect', aspects(ALL_HERO_IDS[0]), '0', 'Your Aspect');
  const playRow = el('div', { cls: 'th-row' }, field('Play as', playHero), field('Your Aspect', playAspect));

  const summary = el('p', { cls: 'th-desc', attrs: { 'data-act': 'forge-summary', 'aria-live': 'polite' } });
  const best = el('p', { cls: 'th-record', attrs: { 'data-act': 'forge-best' } });
  const code = input('forge-code', 'text', { 'aria-label': 'Challenge code', placeholder: 'Paste a challenge code', spellcheck: 'false' });
  const status = el('p', { cls: 'th-record', attrs: { 'data-act': 'forge-status', role: 'status' } });

  const raw = () => ({
    title: c.title.value, map: c.map.value, stake: c.stake.value, eclipse: c.eclipse.value,
    hero: c.hero.value, aspect: c.aspect.value, goal: c.goal.value, target: c.target.value,
    scrap: c.scrap.value, day: c.day.value, waves: c.waves.value, tyrants: !!c.tyrants.checked,
    banned: bans.filter(([, box]) => box.checked).map(([type]) => type),
  });
  const read = () => sanitizeForge(raw());

  function describe(def = read()) {
    summary.textContent = forgeSummary(def);
    const row = store?.get(encodeForge(def));
    best.textContent = row ? `Your best: ${row.best} (${row.medal === 'none' ? 'no medal' : row.medal})` : 'Not played yet';
  }

  function fill(def) {
    for (const key of ['title', 'map', 'eclipse', 'hero', 'goal']) c[key].value = def[key];
    for (const key of ['stake', 'target', 'scrap', 'day']) c[key].value = String(def[key]);
    // A code may carry a wave size the list does not offer: add it rather than change the challenge.
    options(c.waves, [...new Set([...WAVE_SIZES, def.waves])].sort((a, b) => a - b).map(n => [n, `${n}%`]));
    c.waves.value = String(def.waves);
    options(c.aspect, def.hero ? aspects(def.hero) : [['', 'Picked at Play']]);
    c.aspect.value = def.hero ? String(def.aspect) : '';
    c.aspect.disabled = !def.hero;
    c.target.max = String(FORGE_GOALS[def.goal].max);
    c.tyrants.checked = def.tyrants;
    for (const [type, box] of bans) box.checked = def.banned.includes(type);
    playRow.hidden = !!def.hero;
    describe(def);
  }

  function load(text) {
    const result = decodeForge(text);
    if (result.ok) fill(result.def);
    status.textContent = result.ok ? `Loaded ${result.def.title}. Press Play.` : FORGE_ERRORS[result.error];
    return result.ok;
  }

  function copy() {
    const text = encodeForge(read());
    code.value = text;
    code.select?.();
    const failed = () => { status.textContent = 'Copy the code from the box.'; };
    // A plain http address (a LAN game) has no clipboard.
    const clipboard = globalThis.navigator?.clipboard;
    if (!clipboard) return failed();
    clipboard.writeText(text).then(() => { status.textContent = 'Code copied.'; }, failed);
  }

  code.addEventListener('keydown', (e) => { if (e.key === 'Enter') load(code.value); });
  playHero.addEventListener('change', () => options(playAspect, aspects(playHero.value)));
  const root = el('div', { cls: 'forge' },
    el('div', { cls: 'forgeGrid' },
      field('Title', c.title), field('Map', c.map), field('Stake', c.stake), field('Eclipse', c.eclipse),
      field('Hero', c.hero), field('Aspect', c.aspect), field('Goal', c.goal), field('How many', c.target),
      field('Starting Scrap', c.scrap), field('Day length (s)', c.day), field('Wave size', c.waves),
      field('A Tyrant every night', c.tyrants)),
    el('fieldset', { cls: 'forgeBans' }, el('legend', { text: 'Banned structures' }),
      bans.map(([type, box]) => field(STRUCTS[type].name, box))),
    el('div', { cls: 'th-card' }, summary, best),
    playRow,
    el('div', { cls: 'th-row' },
      button('Play', 'forge-play', () => {
        const def = read();
        call('onPlay', encodeForge(def), def.hero ? null : { kind: playHero.value, aspect: Number(playAspect.value) || 0 });
      }),
      button('Copy code', 'forge-copy', copy)),
    el('div', { cls: 'th-row' }, code, button('Load code', 'forge-load', () => load(code.value))),
    status);
  // Typing only rewords the summary; a finished change also writes the cleaned values back.
  for (const node of Object.values(c)) {
    node.addEventListener('input', () => describe());
    node.addEventListener('change', () => fill(read()));
  }
  for (const [, box] of bans) box.addEventListener('change', () => describe());
  container.appendChild(root);
  fill(sanitizeForge(FORGE_DEFAULTS));

  return { root, load, refresh: () => describe() };
}
