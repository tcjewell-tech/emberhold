// A smoke test of the browser's drawing code, run in Node against a stand-in for the canvas. It cannot say
// whether anything looks right; it catches a module that no longer loads, a painter that throws, and a thing
// the game can hold that nothing can draw. interp.js and touch.js have their own tests of what they compute.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { STRUCTS, ENEMIES, HEROES, ALL_HERO_IDS, POWERUPS, RELIC_IDS, ELITE_IDS, ECLIPSES, TEAMS, CELL, BOSS_IDS, MAP_IDS, ECLIPSE_IDS, createGame, addStruct, spawnEnemy } from '../public/sim.js';
import { generateMap } from '../public/maps.js';

// The Thaw's things, by name, so that what draws them is tested whatever the sim's tables hold.
const THAW_RELICS = ['pyre_brand', 'graft_sap', 'tidestone', 'barge_anchor', 'shatter_lens', 'echo_chime', 'slag_capacitor', 'hearth_compass'];
const THAW_HEROES = ['loom', 'vesper', 'kestrel'], CLASSIC_FIVE = ['anvil', 'dart', 'patch', 'cog', 'forge'], THAW_STRUCTS = ['arc_beacon', 'lamp', 'press'];
const THAW_ENEMIES = ['warden_husk', 'obelisk_bearer', 'tetherer', 'chorus', 'hollow_star'];
const THAW_ZONES = ['breakwater', 'maelstrom', 'rootling', 'canopy', 'salvo', 'obelisk', 'shroud_meteor', 'living_grove', 'blossom'];
const THAW_FX = ['breakwater', 'maelstrom', 'rootling', 'canopy', 'harpoon', 'salvo', 'arc_chain', 'repair_spark', 'foghorn', 'tether', 'obelisk', 'stance_shift', 'ring_break', 'shroud_meteor', 'tide_surge', 'crystal_pulse', 'grove_bloom'];
const THAW_ECLIPSES = ['shroud_fall', 'tide_surge'];

/** A 2D context that accepts anything and counts what it was asked to fill. Sprites are made on canvases like it. */
function fakeCanvas() {
  const made = { fills: 0 };
  const ctx = new Proxy({}, {
    get: (t, k) => (k in t ? t[k] : (...a) => {
      if (k === 'fillRect' || k === 'fill') made.fills++;
      return k === 'getImageData' ? { data: new Uint8ClampedArray(a[2] * a[3] * 4) } : ctx; // a gradient, a pattern: more of the same
    }),
    set: (t, k, v) => ((t[k] = v), true),
  });
  return { ctx, made, canvas: { width: 0, height: 0, getContext: () => ctx } };
}

test('every browser module but the client itself loads without a page', async () => {
  for (const file of ['art', 'art-extra', 'art-thaw', 'art-thaw-biomes', 'maps', 'interp', 'touch', 'sound', 'sound-thaw', 'net', 'bots', 'sim']) await import(`../public/${file}.js`);
});

test('the art module keeps its scale, and has a mood for every match', async () => {
  const { PX, TILE, MOODS } = await import('../public/art.js');
  assert.equal(TILE, CELL * PX, 'a tile is one grid cell in art pixels');
  for (const seed of [0, 1, 2, 3, -7, 123456]) assert.ok(MOODS[createGame(seed).mood], `seed ${seed} has a mood`);
  for (const m of MOODS) for (const k of ['g', 'hi', 'lo', 'det', 'water', 'panel', 'panel2', 'edge']) assert.match(m[k], /^#[0-9a-f]{6}$/, `${m.name}.${k} is a colour`);
});

test('high contrast swaps in the colourblind-safe team colours and marks what is a team\'s with its own shape; off puts both back', async (t) => {
  const { ctx, made } = fakeCanvas();
  globalThis.document = { createElement: () => fakeCanvas().canvas };
  t.after(() => delete globalThis.document);
  const { createArt, setPalette, PIPS } = await import('../public/art.js');
  t.after(() => setPalette(false));
  const art = createArt(ctx), plain = TEAMS.map((T) => T.color), g = createGame(1);
  const fills = (paint) => {
    const before = made.fills;
    paint();
    return made.fills - before;
  };
  assert.equal(new Set(PIPS).size, TEAMS.length, 'a different shape for each team');
  // What each thing that belongs to a team is drawn with: a structure of every kind, a hero, an Ember.
  const owned = [
    ...Object.keys(STRUCTS).map((type, k) => [type, ((st) => () => art[type](st, 10, 10))(addStruct(g, type, 2, 40 + k, 30))]),
    ['a Frost Pylon', () => art.frost({ team: 2, hp: 130, max: 130 }, 10, 10)], // by hand, so it is here whatever STRUCTS holds
    ['a Frost Pylon being built', () => art.frost({ team: 0, hp: 130, max: 130, wait: 1 }, 10, 10)],
    ['a hero', () => art.hero(g.heroes[7], 50, 50, 1, { walking: false, mine: false, t: 250, aegis: false })],
    ['an Ember', () => art.ember(1, 60, 60, 0.5, true, 300)],
  ];
  const bare = owned.map(([, paint]) => fills(paint));
  assert.equal(fills(() => art.pip(0, 10, 10)), 0, 'no shapes while it is off');

  setPalette(true);
  assert.deepEqual(TEAMS.map((T) => T.color), ['#ffb347', '#56b4e9', '#e66199']);
  const shapes = TEAMS.map((_, k) => fills(() => art.pip(k, 10, 10)));
  assert.ok(shapes.every((n) => n > 1), `every team has a shape: ${shapes}`);
  owned.forEach(([what, paint], k) => assert.ok(fills(paint) > bare[k], `${what} carries its team's shape`));

  setPalette(false);
  assert.deepEqual(TEAMS.map((T) => T.color), plain, 'the colours as they were');
  owned.forEach(([what, paint], k) => assert.equal(fills(paint), bare[k], `${what} is drawn as before`));
});

test('everything the game can hold has a painter, and each one draws without throwing', async (t) => {
  const { canvas, ctx, made } = fakeCanvas();
  globalThis.document = { createElement: () => fakeCanvas().canvas };
  t.after(() => delete globalThis.document);
  const { createArt, heroSprite, ground } = await import('../public/art.js');
  const art = createArt(ctx), g = createGame(1);
  const drew = (what, paint) => {
    const before = made.fills;
    paint();
    assert.ok(made.fills > before, `${what} drew nothing`);
  };

  for (const type of Object.keys(STRUCTS)) {
    assert.equal(typeof art[type], 'function', `no painter for the structure "${type}"`);
    const st = addStruct(g, type, 0, 40 + made.fills % 7, 30);
    drew(type, () => art[type](st, 10, 10));
    drew(`a damaged, upgraded ${type}`, () => art[type]({ ...st, tier: 2, hp: st.max * 0.3, wait: 0 }, 10, 10));
  }
  drew('the upgrade mark', () => art.tier2(10, 10));
  drew('the Core', () => art.core(80, 80, '#ffd35a', 700));
  for (const frac of [0, 0.4, 1]) drew(`the Core's ring at ${frac}`, () => art.coreRing(80, 80, frac, '#ffd35a', 700));
  drew('a shield field', () => art.field(g.structs.find((st) => st.type === 'shield'), 10, 10, 500));
  drew('a Sentry', () => art.turret({ ...g.structs.find((st) => st.type === 'turret'), ttl: 5 }, 10, 10));
  for (const a of [0, 1, 2, 3, 4, 5, 6]) drew(`the pointer at angle ${a}`, () => art.pointer(100, 100, a, '#ff6b6b', a * 300));

  for (const type of Object.keys(ENEMIES)) {
    const e = spawnEnemy(g, type, 0, 500, 500);
    art.enemy(e, 50, 50, 0); // a sprite, pasted with drawImage: nothing to count
    art.enemy({ ...e, stun: 1 }, 50, 50, 100);
    drew(`a ${type} with an Ash Storm's shield`, () => art.enemy({ ...e, shield: 20 }, 50, 50, 100, 43));
    drew(`the eyes of a ${type}`, () => art.eyes(e, 50, 50));
  }
  for (const h of g.heroes) {
    assert.ok(heroSprite(h.kind, h.team), `${h.kind} has a sprite`);
    for (const walking of [false, true]) art.hero({ ...h, shield: 20, shieldMax: 50 }, 50, 50, 1, { walking, mine: walking, t: 250, aegis: walking });
  }
  for (const kind of ALL_HERO_IDS) for (const team of [0, 1, 2]) for (const aspect of [0, 1, 2]) {
    assert.ok(heroSprite(kind, team, 0, aspect), `${kind} has a sprite`);
    art.hero({ ...g.heroes[team * 5], kind, aspect, shield: 20, shieldMax: 50 }, 50, 50, 1, { walking: aspect > 0, t: 250 });
  }
  assert.deepEqual(Object.keys(HEROES), ALL_HERO_IDS, 'and there is no hero the loops above missed');
  TEAMS.forEach((_, k) => { art.ember(k, 60, 60, 0.5, true, 300); art.ember(k, 60, 60, 0, false, 300); });
  const cradle = createGame(1, { march: true }).march, X = (v) => v / 2 - 800;
  for (const along of [0, 600]) TEAMS.forEach((_, k) => drew(`leg ${k} of the March's track`, () => art.marchTrack(k, along, X, X, 700, 440, 300)));
  for (const open of [false, true]) drew('a Mooring Anchor', () => art.marchAnchor(1, 60, 60, 0.5, 0.8, open, 300));
  for (const over of [{}, { haul: 2, leg: 1 }, { locked: true, hp: 900 }]) {
    drew('the Cradle\'s ring', () => art.marchRing({ ...cradle, ...over }, 90, 90, 300));
    drew('the Cradle', () => art.marchCradle({ ...cradle, ...over }, 90, 90, over.haul ? [{ x: 40, y: 70 }] : [], 300));
  }
  for (const kind of Object.keys(POWERUPS)) art.pickup({ kind, ttl: 2 }, 5, 5, 400);
  art.wreck(5, 5);
  drew('a shot', () => art.shot({ vx: 300, vy: 0, team: 0, owner: 1 }, 5, 5));
  for (const kind of ['ring', 'pop', 'heal', 'down', 'fall', 'power', 'blast', 'capture']) art.fx({ kind, team: 0, ttl: 0.2, r: 40 }, 5, 5, 20);
  drew('a spark', () => art.spark({ t: 0.1, life: 0.4, color: '#ffffff', size: 2 }, 5, 5));
  for (const mood of [0, 1, 2]) assert.ok(ground(mood), `mood ${mood} has ground`);
  assert.equal(canvas.width, 0, 'and nothing resized the screen');
});

test('the status colours are the HUD\'s own tokens', async () => {
  const { GOLD, ALARM } = await import('../public/art.js');
  const css = await readFile(new URL('../public/index.html', import.meta.url), 'utf8');
  const token = (name) => css.match(new RegExp(`--${name}: (#[0-9a-f]{6})`))[1];
  assert.equal(GOLD, token('gold'));
  assert.equal(ALARM, token('bad'));
});

test('every relic has an icon of its own, and an unknown one gets the star', async (t) => {
  const made = []; // what each canvas the module asks for was filled with
  globalThis.document = { createElement: () => { const f = fakeCanvas(); made.push(f.made); return f.canvas; } };
  t.after(() => delete globalThis.document);
  const { relicIcon, setPalette } = await import('../public/art.js');
  setPalette(false); // empties the sprite cache, so every icon below is painted here
  assert.deepEqual(RELIC_IDS, ['hollowpoint', 'rapidbolt', 'pierce', 'vampiric', 'overcharge', 'thorns', 'swiftstep', 'salvager', 'fortifier', 'executioner', 'capacitor', 'arc_coil',
    'cryo_core', 'ember_heart', 'ricochet', 'aegis_weave', 'bounty_hunter', 'adrenaline', 'siege_breaker', 'phase_cloak', 'tesla_pylon', 'scrap_magnet', 'berserker', 'chrono_shard', ...THAW_RELICS], 'the relics this test was written for');
  const star = relicIcon('no such relic');
  assert.ok(made.at(-1).fills > 3, 'the star drew nothing');
  for (const id of [...RELIC_IDS, 'no such relic', 'toString']) {
    const before = made.length, icon = relicIcon(id), fresh = made.length > before;
    assert.deepEqual([icon.width, icon.height], [16, 16], `${id}: 16 x 16`);
    if (fresh) assert.ok(made.at(-1).fills > 3, `${id} drew nothing`);
    assert.equal(relicIcon(id), icon, `${id} is painted once`);
    assert.equal(icon === star, !RELIC_IDS.includes(id), `${id}: its own picture, or the star`);
    assert.equal(fresh, RELIC_IDS.includes(id), `${id}: a new canvas only for a picture not yet made`);
  }
  assert.equal(new Set(RELIC_IDS.map(relicIcon)).size, RELIC_IDS.length, 'no two relics share a picture');
});

test('elites, hits, chill, the new pickup, bursts and shots each add to the picture', async (t) => {
  const { ctx, made } = fakeCanvas();
  globalThis.document = { createElement: () => fakeCanvas().canvas };
  t.after(() => delete globalThis.document);
  const { createArt } = await import('../public/art.js');
  const art = createArt(ctx), g = createGame(1);
  const fills = (paint) => {
    const before = made.fills;
    paint();
    return made.fills - before;
  };

  assert.ok(POWERUPS.surge, 'Surge is a power-up');
  assert.ok(fills(() => art.pickup({ kind: 'surge', ttl: 9, id: 1 }, 5, 5, 400)) > fills(() => art.pickup({ kind: 'not a power-up', ttl: 9, id: 1 }, 5, 5, 400)), 'Surge has its bolt, and an unknown kind is still drawn');

  assert.deepEqual(ELITE_IDS, ['plated', 'frenzied', 'frost'], 'the elites this test was written for');
  for (const type of Object.keys(ENEMIES)) {
    const e = { ...spawnEnemy(g, type, 0, 500, 500), elite: undefined }, plain = fills(() => art.enemy(e, 50, 50, 100));
    for (const elite of ELITE_IDS) for (const time of [0, 100, 990]) assert.ok(fills(() => art.enemy({ ...e, elite }, 50, 50, time)) > fills(() => art.enemy(e, 50, 50, time)), `a ${elite} ${type} at ${time} ms shows it`);
    assert.equal(fills(() => art.enemy({ ...e, elite: 'no such affix' }, 50, 50, 100)), plain, `a ${type} with an unknown affix is drawn plain`);
    assert.ok(fills(() => art.enemy(e, 50, 50, 100, undefined, { flash: true })) > plain, `a ${type} flashes when hit`);
    assert.equal(fills(() => art.enemy(e, 50, 50, 100, undefined, {})), plain, `and not otherwise`);
  }

  const h = g.heroes[3], still = { walking: false, mine: false, t: 250, aegis: false }, bare = fills(() => art.hero(h, 50, 50, 1, still));
  assert.ok(fills(() => art.hero({ ...h, chill: 1 }, 50, 50, 1, still)) > bare, 'a chilled hero wears frost');
  assert.ok(fills(() => art.hero(h, 50, 50, 1, { ...still, flash: true })) > bare, 'a hero flashes when hit');
  for (const time of [0, 899, 900, 1800]) assert.equal(fills(() => art.hero(h, 50, 50, 1, { ...still, t: time })), bare, 'breathing moves the sprite and adds nothing');
  art.hero(h, 50, 50, 1); // the options are optional

  const burst = (kind) => fills(() => art.fx({ kind, team: 0, ttl: 0.2, r: 40, id: 3 }, 50, 50, 20));
  for (const kind of ['arc', 'relic', 'streak']) assert.ok(burst(kind) > burst('ring'), `the ${kind} burst is more than a ring`);
  for (const ttl of [0.45, 0.3, 0.01]) for (const kind of ['arc', 'relic', 'streak', 'ring', 'dash', 'heal', 'fix', 'ult', 'pop', 'down', 'blast', 'scrap', 'power', 'capture', 'fall']) assert.ok(fills(() => art.fx({ kind, team: -1, ttl, r: 40 }, 50, 50, 20)) > 0, `${kind} at ${ttl}`);

  const shot = (sh) => fills(() => art.shot({ vx: 300, vy: 120, ...sh }, 50, 50));
  assert.ok(shot({ team: 1, pierce: 2 }) > shot({ team: 1 }), 'a piercing shot is a longer lance');
  assert.ok(shot({ team: -1 }) > 0 && shot({ team: -1 }) !== shot({ team: 1 }), 'a Spitter\'s glob is not a hero\'s shot');
  assert.ok(shot({ team: 0, vx: 0, vy: 0 }) > 0, 'a shot standing still is drawn too');
});

test('the telegraph, the weather, the muzzle flash, the crosshair and the pixel letters draw', async (t) => {
  const { ctx, made } = fakeCanvas();
  globalThis.document = { createElement: () => fakeCanvas().canvas };
  t.after(() => delete globalThis.document);
  const { createArt } = await import('../public/art.js');
  const art = createArt(ctx);
  const fills = (paint) => {
    const before = made.fills;
    paint();
    return made.fills - before;
  };

  for (const frac of [-1, 0, 0.5, 1, 7]) assert.ok(fills(() => art.telegraph(80, 80, 30, frac)) > 0, `a telegraph at ${frac}`);
  assert.ok(fills(() => art.telegraph(80, 80, 30, 0.5, '#ffd84d', 900)) > fills(() => art.telegraph(80, 80, 30, 0, '#ffd84d', 900)), 'it fills as the slam comes');
  assert.equal(fills(() => art.telegraph(80, 80, 30, 7)), fills(() => art.telegraph(80, 80, 30, 1)), 'and is full at 1, whatever it is given');

  assert.deepEqual(Object.keys(ECLIPSES), ['blood_moon', 'iron_tide', 'ash_storm', 'volatile', 'solar_flare', 'phantom_fog', 'twin_moon', ...THAW_ECLIPSES], 'the Eclipses this test was written for');
  assert.deepEqual(ECLIPSE_IDS, Object.keys(ECLIPSES));
  for (const eclipse of Object.keys(ECLIPSES)) for (const time of [0, 1234, 987654]) {
    assert.ok(fills(() => art.weather(eclipse, 480, 270, time)) > 10, `${eclipse} has weather at ${time} ms`);
    // Where every fleck lands: all of them inside the view, and the same again when asked again.
    const seen = [], real = ctx.fillRect;
    ctx.fillRect = (...a) => seen.push(a);
    art.weather(eclipse, 480, 270, time);
    const first = seen.splice(0);
    art.weather(eclipse, 480, 270, time);
    ctx.fillRect = real;
    assert.deepEqual(seen, first, `${eclipse} is the same picture for the same time`);
    for (const [x, y, w] of first) if (w < 100 && !THAW_ECLIPSES.includes(eclipse)) // falling slag and driven spray come in from outside the view
      assert.ok(x >= -2 && x <= 480 && y >= 0 && y <= 270 + 5, `${eclipse}: a fleck at ${x}, ${y}`);
  }
  for (const none of [null, undefined, '', 'no such eclipse']) assert.equal(fills(() => art.weather(none, 480, 270, 500)), 0, 'no weather on any other night');

  for (const aim of [0, 1, 2, 3, 4, 5, 6]) for (const time of [0, 40]) assert.ok(fills(() => art.muzzle(50, 50, aim, undefined, time)) > 4, `a muzzle flash at angle ${aim}`);
  const calm = fills(() => art.reticle(50, 50));
  assert.ok(calm > 0, 'a crosshair');
  assert.equal(fills(() => art.reticle(50, 50, '#ffffff', 5)), calm, 'cooling opens it and adds nothing');
  assert.ok(fills(() => art.reticle(50, 50, '#ffffff', 0.5, true)) > calm, 'a hit adds the X');

  // Two fills for each pixel of a letter: its outline, then its colour.
  const letters = (text, big) => fills(() => art.popText(50, 50, text, '#ffffff', big));
  assert.equal(letters('1'), 2 * 8, 'a 1 is eight pixels');
  assert.equal(letters('-'), 2 * 3);
  assert.equal(letters(' '), 0, 'a space is nothing');
  assert.equal(letters('~'), 0, 'and so is a character it has no letter for');
  assert.equal(letters('crit'), letters('CRIT'), 'small letters are read as capitals');
  assert.equal(letters('+12', true), letters('+12', false), 'big is the same pixels, larger');
  assert.equal(letters(42), letters('42'), 'a number is written as its digits');
  for (const ch of '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ+-!×%.') assert.ok(letters(ch) > 0, `there is a letter for ${ch}`);
  const glyphs = new Set();
  for (const ch of '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ+-!×%.') {
    const seen = [], real = ctx.fillRect;
    ctx.fillRect = (...a) => seen.push(a.join());
    art.popText(50, 50, ch);
    ctx.fillRect = real;
    glyphs.add(seen.join(' '));
  }
  assert.equal(glyphs.size, 42, 'and no two letters are alike');
});

test('every trophy has an icon of its own, and an unknown one gets the cup', async (t) => {
  const made = []; // what each canvas the module asks for was filled with
  globalThis.document = { createElement: () => { const f = fakeCanvas(); made.push(f.made); return f.canvas; } };
  t.after(() => delete globalThis.document);
  const { ACHIEVEMENT_ICONS, achievementIcon, setPalette } = await import('../public/art.js');
  setPalette(false); // empties the sprite cache, so every icon below is painted here
  assert.deepEqual(ACHIEVEMENT_ICONS, ['sword', 'wall', 'crown', 'coin', 'gem', 'target', 'skull', 'shield', 'heart', 'fort', 'core', 'moon', 'flag', 'fire', 'star', 'trophy', 'lock', 'relic', 'boss', 'shrine', 'map', 'convoy', 'blueprint', 'replay', 'medal', 'prism', 'flame', 'bramble', 'scroll', 'book']);
  const cup = achievementIcon('trophy');
  for (const id of [...ACHIEVEMENT_ICONS, 'no such trophy', 'toString', undefined]) {
    const before = made.length, icon = achievementIcon(id), fresh = made.length > before;
    assert.deepEqual([icon.width, icon.height], [16, 16], `${id}: 16 x 16`);
    if (fresh) assert.ok(made.at(-1).fills > 3, `${id} drew nothing`);
    assert.equal(achievementIcon(id), icon, `${id} is painted once`);
    assert.equal(icon === cup, id === 'trophy' || !ACHIEVEMENT_ICONS.includes(id), `${id}: its own picture, or the cup`);
  }
});

test('the bosses, frost and Brittle, the Frost Pylon, the shrines and their bursts each draw', async (t) => {
  const { ctx, made } = fakeCanvas();
  const sprites = []; // the size of every canvas a sprite was painted on
  globalThis.document = { createElement: () => { const f = fakeCanvas(); sprites.push(f.canvas); return f.canvas; } };
  t.after(() => delete globalThis.document);
  const { createArt, setPalette, GOLD } = await import('../public/art.js');
  setPalette(false); // empties the sprite cache, so the bosses are painted here
  const art = createArt(ctx);
  const fills = (paint) => {
    const before = made.fills;
    paint();
    return made.fills - before;
  };
  const rects = (paint) => { // every fillRect a painter makes, with the colour it was made in
    const seen = [], real = ctx.fillRect;
    ctx.fillRect = (...a) => seen.push([ctx.fillStyle, ...a]);
    paint();
    ctx.fillRect = real;
    return seen;
  };

  // Made by hand: this file must not wait for the sim to hold them.
  const breaker = { id: 1, type: 'breaker', hp: 50, max: 50 };
  for (const [type, w, h] of [['matriarch', 44, 38], ['sovereign', 36, 44]]) {
    const e = { id: 1, type, hp: 900, max: 900 }, before = sprites.length;
    for (const time of [0, 150]) for (const stun of [0, 1]) art.enemy({ ...e, stun }, 100, 100, time);
    const mine = sprites.slice(before);
    assert.equal(mine.length, 4, `${type}: two frames, each also stunned`);
    for (const c of mine) assert.deepEqual([c.width, c.height], [w, h], `${type} has a sprite of its own, not the Breaker's`);
    assert.ok(fills(() => art.enemy({ ...e, hp: 400 }, 100, 100, 0)) > fills(() => art.enemy(e, 100, 100, 0)), `a hurt ${type} shows its health`);
    assert.ok(fills(() => art.enemy({ ...e, shield: 20 }, 100, 100, 0, 40)) > 0, `a ${type} under an Ash Storm`);
    assert.ok(fills(() => art.enemy(e, 100, 100, 0, undefined, { flash: true })) > 0, `a ${type} flashes when hit`);
    const eyes = rects(() => art.eyes(e, 100, 100)), small = rects(() => art.eyes(breaker, 100, 100));
    assert.equal(eyes.length, 2, `${type} has two eyes`);
    assert.ok(eyes.every(([col]) => col === GOLD), 'in gold');
    assert.equal(eyes[0][1] + eyes[0][3] / 2 + eyes[1][1] + eyes[1][3] / 2, 200, 'one each side of its middle');
    assert.ok(eyes[0][3] > small[0][3] && eyes[0][2] < small[0][2], `a ${type} is drawn double size: larger eyes, and higher up`);
    assert.ok(eyes.every(([, , y]) => y > 102 - h * 2 && y < 100), 'and they are on its sprite');
  }

  for (const type of [...Object.keys(ENEMIES), 'matriarch', 'sovereign']) {
    const e = { id: 4, type, hp: 50, max: 50 };
    for (const time of [0, 100, 990]) {
      const plain = fills(() => art.enemy(e, 50, 50, time)), frost = fills(() => art.enemy({ ...e, frost: 0.5 }, 50, 50, time)), brittle = fills(() => art.enemy({ ...e, brittle: 0.5 }, 50, 50, time));
      assert.ok(frost > plain, `a ${type} slowed by frost shows it at ${time} ms`);
      assert.ok(brittle > plain, `a Brittle ${type} shows it at ${time} ms`);
      assert.ok(fills(() => art.enemy({ ...e, frost: 0.5, brittle: 0.5 }, 50, 50, time)) > Math.max(frost, brittle), 'and both at once are both drawn');
      assert.equal(fills(() => art.enemy({ ...e, frost: 0, brittle: 0 }, 50, 50, time)), plain, 'neither, once they have run out');
    }
    assert.ok(rects(() => art.enemy({ ...e, brittle: 1 }, 50, 50, 100)).some(([col]) => col === '#ffffff'), `a Brittle ${type}'s shards are tipped white`);
  }

  const pylon = { team: 1, type: 'frost', hp: 130, max: 130, cx: 40, cy: 30 }, whole = fills(() => art.frost(pylon, 10, 10));
  assert.ok(whole > 20, 'a Frost Pylon');
  assert.ok(fills(() => art.frost({ ...pylon, hp: 40 }, 10, 10)) > whole, 'a damaged one shows its health');
  assert.ok(fills(() => art.frost({ ...pylon, tier: 2, hp: 40 }, 10, 10)) > whole, 'so does an upgraded one');
  const building = rects(() => art.frost({ ...pylon, wait: 1 }, 10, 10));
  assert.ok(building.length > 20, 'one being built is drawn');
  assert.ok(!building.some(([col]) => col === '#7ee8ff'), 'in grey, with no ice in it yet');
  assert.ok(rects(() => art.frost(pylon, 10, 10)).some(([col]) => col === '#7ee8ff'), 'and in ice once it works');
  for (const time of [0, 500, 98765]) {
    const tier1 = fills(() => art.frostField(pylon, 10, 10, time));
    assert.ok(tier1 > 50, `a Frost Pylon's field at ${time} ms`);
    assert.ok(fills(() => art.frostField({ ...pylon, tier: 2 }, 10, 10, time)) > tier1, 'an upgraded one marks its field for Brittle');
    assert.ok(rects(() => art.frostField({ ...pylon, tier: 2 }, 10, 10, time)).some(([col]) => col === GOLD), 'in gold');
  }

  for (const kind of ['blood_altar', 'relic_forge']) for (const time of [0, 110, 777]) {
    assert.ok(fills(() => art.shrine({ kind }, 80, 80, '#5ab0ff', time)) > 20, `a ${kind} at ${time} ms`);
    assert.ok(rects(() => art.shrine({ kind }, 80, 80, '#5ab0ff', time)).some(([col]) => col === '#5ab0ff'), `a ${kind} wears the colour it is given`);
  }
  assert.ok(fills(() => art.shrine({ kind: 'blood_altar' }, 80, 80)) > 20, 'the colour and the time are optional');
  assert.notEqual(fills(() => art.shrine({ kind: 'blood_altar' }, 80, 80, GOLD, 0)), fills(() => art.shrine({ kind: 'relic_forge' }, 80, 80, GOLD, 0)), 'the two shrines are not one picture');
  assert.ok(fills(() => art.shrine({ kind: 'no such shrine' }, 80, 80)) > 20, 'and one this file has not heard of is still drawn');
  const empty = fills(() => art.shrineRing(80, 80, 0, GOLD, 700));
  assert.ok(empty > 20, 'a shrine\'s ring with nothing offered yet');
  assert.ok(fills(() => art.shrineRing(80, 80, 0.5, GOLD, 700)) > empty, 'it fills as the offering is made');
  assert.ok(fills(() => art.shrineRing(80, 80, 1, GOLD, 700)) > fills(() => art.shrineRing(80, 80, 0.5, GOLD, 700)), 'all the way round');
  assert.equal(fills(() => art.shrineRing(80, 80, 7, GOLD, 700)), fills(() => art.shrineRing(80, 80, 1, GOLD, 700)), 'and is full at 1, whatever it is given');
  assert.equal(fills(() => art.shrineRing(80, 80, -1, GOLD, 700)), empty);

  const burst = (kind, ttl = 0.2, team = 0) => fills(() => art.fx({ kind, team, ttl, r: 40, id: 3 }, 50, 50, 20));
  for (const kind of ['shrine', 'brood', 'blink']) {
    assert.ok(burst(kind) > burst('ring'), `the ${kind} burst is more than a ring`);
    for (const ttl of [0.45, 0.3, 0.01]) assert.ok(burst(kind, ttl, -1) > 0, `${kind} at ${ttl}`);
  }
  const colours = (kind, team) => new Set(rects(() => art.fx({ kind, team, ttl: 0.2, r: 40, id: 3 }, 50, 50, 20)).map(([col]) => col));
  assert.ok(colours('shrine', -1).has(GOLD), 'a shrine nobody\'s team took pays in gold');
  assert.ok(colours('shrine', 1).has(TEAMS[1].color) && !colours('shrine', 1).has(GOLD), 'and one a team took, in its colour');
  assert.ok(colours('brood', 0).has('#b9f27c'), 'a brood sac bursts in acid green, whoever\'s it was');
  assert.ok(colours('blink', 0).has('#c47dff') && colours('blink', 0).has('#ffb347'), 'a blink is violet, with orange at the ends of its streaks');
});

test('Tier 3, Deep Brittle, Sprint, the Core Blessing and a Scrap drop each draw, and leave what was there as it was', async (t) => {
  const { ctx, made } = fakeCanvas();
  const sprites = []; // every canvas a sprite was painted on
  globalThis.document = { createElement: () => { const f = fakeCanvas(); sprites.push(f.canvas); return f.canvas; } };
  t.after(() => delete globalThis.document);
  const { createArt, setPalette, GOLD, ALARM } = await import('../public/art.js');
  setPalette(false); // empties the sprite cache, so the wreck and the drop are painted here
  const art = createArt(ctx), g = createGame(1), INK = '#1b1e30', ICE = '#7ee8ff', WHITE = '#ffffff';
  const fills = (paint) => {
    const before = made.fills;
    paint();
    return made.fills - before;
  };
  const rects = (paint) => { // every fillRect a painter makes, with the colour it was made in
    const seen = [], real = ctx.fillRect;
    ctx.fillRect = (...a) => seen.push([ctx.fillStyle, ...a]);
    paint();
    ctx.fillRect = real;
    return seen;
  };
  const colours = (paint) => new Set(rects(paint).map(([col]) => col));

  // Tier 3: Tier 2's brackets in red, and a glint that goes round the four corners.
  const gold = rects(() => art.tier2(10, 10)), red = rects(() => art.tier3(10, 10, 750));
  assert.ok(gold.some(([col]) => col === GOLD) && !gold.some(([col]) => col === ALARM), 'Tier 2 is still gold');
  assert.deepEqual(red, gold.map(([col, ...at]) => [col === GOLD ? ALARM : col, ...at]), 'Tier 3 is the same brackets in red');
  assert.ok(red.some(([col]) => col === INK), 'outlined');
  const glints = new Set();
  for (const time of [0, 150, 300, 450]) {
    const lit = rects(() => art.tier3(10, 10, time)), white = lit.filter(([col]) => col === WHITE);
    assert.equal(lit.length, red.length + 2, `a glint at ${time} ms`);
    assert.equal(white.length, 2, 'in white');
    glints.add(white.join());
  }
  assert.equal(glints.size, 4, 'on each corner in turn');
  for (const time of [600, 1000, 1799]) assert.deepEqual(rects(() => art.tier3(10, 10, time)), red, `and none at ${time} ms`);
  assert.deepEqual(rects(() => art.tier3(10, 10)), rects(() => art.tier3(10, 10, 0)), 'the time is optional');

  // A Tier 3 Frost Pylon's field.
  const pylon = { team: 1, type: 'frost', hp: 130, max: 130, cx: 40, cy: 30 };
  for (const time of [0, 500, 98765]) {
    const plain = rects(() => art.frostField(pylon, 10, 10, time)), two = rects(() => art.frostField({ ...pylon, tier: 2 }, 10, 10, time)), three = rects(() => art.frostField({ ...pylon, tier: 3 }, 10, 10, time));
    const count = (list, colour) => list.filter(([col]) => col === colour).length;
    assert.ok(three.length > two.length && two.length > plain.length, `each tier adds to the field at ${time} ms`);
    assert.equal(count(two, GOLD), 12, 'Tier 2 keeps its ticks of gold');
    assert.equal(two.length - plain.length, 24, 'and nothing more');
    assert.equal(count(three, GOLD), 0, 'Tier 3 has none');
    assert.ok(count(three, ICE) > count(plain, ICE) && count(three, WHITE) > count(two, WHITE), 'but more ice and more white');
  }

  // Deep Brittle.
  for (const type of [...Object.keys(ENEMIES), 'matriarch', 'sovereign']) {
    const e = { id: 4, type, hp: 50, max: 50 };
    for (const time of [0, 100, 990]) {
      const plain = fills(() => art.enemy(e, 50, 50, time)), brittle = fills(() => art.enemy({ ...e, brittle: 0.5 }, 50, 50, time)), deep = fills(() => art.enemy({ ...e, deepBrittle: 0.5 }, 50, 50, time));
      assert.ok(deep > brittle && brittle > plain, `a ${type} that is Deep Brittle shows more than a Brittle one at ${time} ms`);
      assert.equal(fills(() => art.enemy({ ...e, brittle: 0.5, deepBrittle: 0.5 }, 50, 50, time)), deep, 'with both, the deeper is drawn in place of the other');
      assert.equal(fills(() => art.enemy({ ...e, deepBrittle: 0 }, 50, 50, time)), plain, 'and nothing once it has run out');
      const seen = colours(() => art.enemy({ ...e, deepBrittle: 1 }, 50, 50, time));
      assert.ok(seen.has(INK) && seen.has(ICE) && seen.has(WHITE), 'in ice and white, outlined');
    }
  }

  // Sprint and the Core Blessing.
  const h = g.heroes[3], still = { walking: false, mine: false, t: 250, aegis: false }, bare = fills(() => art.hero(h, 50, 50, 1, still));
  const sprinting = fills(() => art.hero({ ...h, sprint: 1 }, 50, 50, 1, still));
  assert.ok(sprinting > bare, 'a sprinting hero shows it');
  assert.equal(fills(() => art.hero(h, 50, 50, 1, { ...still, sprint: true })), sprinting, 'the same when the caller says so');
  assert.equal(fills(() => art.hero({ ...h, sprint: 0 }, 50, 50, 1, { ...still, sprint: false })), bare, 'and not otherwise');
  for (const time of [0, 250, 4321]) {
    assert.equal(fills(() => art.hero({ ...h, sprint: 1 }, 50, 50, 1, { ...still, t: time })), sprinting, `as much at ${time} ms`);
    const seen = colours(() => art.hero({ ...h, sprint: 1 }, 50, 50, 1, { ...still, t: time })), without = colours(() => art.hero(h, 50, 50, 1, { ...still, t: time }));
    assert.ok(seen.has(ICE) && seen.has(GOLD) && !without.has(ICE) && !without.has(GOLD), 'in cyan and gold');
    const blessed = fills(() => art.hero(h, 50, 50, 1, { ...still, t: time, coreBuff: true }));
    assert.ok(blessed > bare, `a blessed hero shows it at ${time} ms`);
    assert.ok(colours(() => art.hero(h, 50, 50, 1, { ...still, t: time, coreBuff: true })).has(GOLD), 'in gold');
    assert.ok(fills(() => art.hero({ ...h, sprint: 1 }, 50, 50, 1, { ...still, t: time, coreBuff: true })) > Math.max(blessed, sprinting), 'and both at once are both drawn');
  }
  assert.equal(fills(() => art.hero(h, 50, 50, 1, { ...still, coreBuff: false })), bare, 'no blessing, no halo');
  const behind = (dir) => rects(() => art.hero({ ...h, sprint: 1 }, 50, 50, 1, { ...still, dir })).map((r) => r.join()).join(' ');
  assert.equal(behind(undefined), behind(1), 'the streaks trail the way it aims, unless told the way it runs');
  assert.notEqual(behind(3), behind(1));

  // A wreck, and a Scrap drop.
  const before = sprites.length, wreck = rects(() => art.wreck(5, 5));
  assert.ok(wreck.length > 0 && wreck.every(([col]) => col === '#141a33'), 'a wreck is its shadow and its sprite, as it was');
  assert.deepEqual(rects(() => art.wreck(5, 5, false, 777)), wreck, 'whatever the time');
  for (const time of [0, 300, 700, 98765]) {
    const drop = rects(() => art.wreck(5, 5, true, time)), seen = new Set(drop.map(([col]) => col));
    assert.ok(drop.length > wreck.length, `a Scrap drop at ${time} ms`);
    assert.ok(seen.has(GOLD) && seen.has(WHITE), 'in gold, with white in it');
  }
  assert.deepEqual(sprites.slice(before).map((c) => [c.width, c.height]), [[48, 26], [24, 22]], 'the drop has a sprite of its own, painted once');
  assert.notDeepEqual(rects(() => art.wreck(5, 5, true, 0)), rects(() => art.wreck(5, 5, true, 300)), 'and it moves');
  assert.deepEqual(rects(() => art.wreck(5, 5, true)), rects(() => art.wreck(5, 5, true, 0)), 'the time is optional');

  // The two bursts.
  const burst = (kind, ttl = 0.2, team = 0) => fills(() => art.fx({ kind, team, ttl, r: 40, id: 3 }, 50, 50, 20));
  for (const kind of ['sprint', 'scrapdrop']) {
    assert.ok(burst(kind) > burst('ring'), `the ${kind} burst is more than a ring`);
    for (const ttl of [0.45, 0.3, 0.01]) for (const team of [-1, 0, 2]) assert.ok(burst(kind, ttl, team) > 0, `${kind} at ${ttl}`);
  }
  const of = (kind, team, ttl = 0.2) => colours(() => art.fx({ kind, team, ttl, r: 40, id: 3 }, 50, 50, 20));
  assert.ok(of('scrapdrop', 0, 0.45).has('#fff4b8') && !of('scrapdrop', 0, 0.2).has('#fff4b8'), 'a Scrap drop lands with a flash, which goes');
  for (const team of [-1, 1]) {
    assert.ok(of('sprint', team).has(ICE) && of('sprint', team).has(WHITE) && !of('sprint', team).has(TEAMS[1].color), 'a Sprint is cyan and white, whoever\'s it is');
    assert.ok(of('scrapdrop', team).has(GOLD) && of('scrapdrop', team).has(WHITE) && !of('scrapdrop', team).has(TEAMS[1].color), 'a Scrap drop lands in gold and white');
  }
});

test('Gold Rush, Unity, Tempo, Haste, Shred and a tempered structure each draw, and leave what was there as it was', async (t) => {
  const { ctx, made } = fakeCanvas();
  globalThis.document = { createElement: () => fakeCanvas().canvas };
  t.after(() => delete globalThis.document);
  const { createArt, setPalette, GOLD, ALARM } = await import('../public/art.js');
  setPalette(false);
  const art = createArt(ctx), g = createGame(1), INK = '#1b1e30', ICE = '#7ee8ff', WHITE = '#ffffff', EMERALD = '#7dffa8', VIOLET = '#c47dff', MAGENTA = '#ff7ad9', HOT = '#ff9a4d';
  const fills = (paint) => { const before = made.fills; paint(); return made.fills - before; };
  const rects = (paint) => {
    const seen = [], real = ctx.fillRect;
    ctx.fillRect = (...a) => seen.push([ctx.fillStyle, ...a]);
    paint();
    ctx.fillRect = real;
    return seen;
  };
  const colours = (paint) => new Set(rects(paint).map(([col]) => col));
  const hasAll = (set, list) => list.every((c) => set.has(c));

  // A tempered structure's rim.
  for (const time of [0, 400, 98765]) {
    const rim = colours(() => art.tempered(10, 10, time));
    assert.ok(hasAll(rim, [ICE, GOLD, WHITE, INK]), `a tempered rim in cyan and gold, with a white glint, outlined, at ${time} ms`);
    assert.equal(rects(() => art.tempered(10, 10, time)).length, rects(() => art.tempered(10, 10)).length, 'as much whenever');
    for (const tier of ['tier2', 'tier3']) assert.ok(fills(() => { art[tier](10, 10, time); art.tempered(10, 10, time); }) > fills(() => art[tier](10, 10, time)), `and it shows over ${tier}`);
  }
  assert.deepEqual(rects(() => art.tempered(10, 10)), rects(() => art.tempered(10, 10, 0)), 'the time is optional');
  assert.notDeepEqual(rects(() => art.tempered(10, 10, 0)), rects(() => art.tempered(10, 10, 400)), 'and the glint moves');

  // The two new gems.
  const unknown = fills(() => art.pickup({ kind: 'not a power-up', ttl: 9, id: 1 }, 50, 50, 400));
  for (const time of [0, 400, 1234]) {
    assert.ok(fills(() => art.pickup({ kind: 'goldrush', ttl: 9, id: 1 }, 50, 50, time)) > unknown, `Gold Rush has its coin at ${time} ms`);
    assert.ok(hasAll(colours(() => art.pickup({ kind: 'goldrush', ttl: 9, id: 1 }, 50, 50, time)), [GOLD, WHITE, INK]), 'in gold, with a shine');
    assert.ok(fills(() => art.pickup({ kind: 'unity', ttl: 9, id: 1 }, 50, 50, time)) > unknown, `Unity has its star and sparkles at ${time} ms`);
    assert.ok(hasAll(colours(() => art.pickup({ kind: 'unity', ttl: 9, id: 1 }, 50, 50, time)), [WHITE, GOLD, ICE, EMERALD]), 'a white star in the prism\'s colours');
  }
  assert.notDeepEqual(rects(() => art.pickup({ kind: 'unity', ttl: 9, id: 1 }, 50, 50, 0)), rects(() => art.pickup({ kind: 'unity', ttl: 9, id: 1 }, 50, 50, 300)), 'its sparkles turn');

  // Their bursts.
  const burst = (kind, ttl = 0.2, team = 0) => fills(() => art.fx({ kind, team, ttl, r: 40, id: 3 }, 50, 50, 20));
  const of = (kind, team, ttl = 0.2) => colours(() => art.fx({ kind, team, ttl, r: 40, id: 3 }, 50, 50, 20));
  for (const kind of ['goldrush', 'unity']) {
    assert.ok(burst(kind) > burst('ring'), `the ${kind} burst is more than a ring`);
    for (const ttl of [0.45, 0.3, 0.01]) for (const team of [-1, 0, 2]) assert.ok(burst(kind, ttl, team) > 0, `${kind} at ${ttl}`);
  }
  for (const team of [-1, 1]) {
    assert.ok(hasAll(of('goldrush', team), [GOLD, WHITE]) && !of('goldrush', team).has(TEAMS[1].color), 'Gold Rush bursts in gold and white, whoever\'s it is');
    assert.ok(hasAll(of('unity', team), [GOLD, ICE, EMERALD, VIOLET]) && !of('unity', team).has(TEAMS[1].color), 'Unity bursts in all four of the prism\'s colours');
  }

  // A hero under Unity, Gold Rush, Tempo and Haste.
  const h = g.heroes[3], still = { walking: false, mine: false, t: 250, aegis: false }, bare = fills(() => art.hero(h, 50, 50, 1, still));
  for (const time of [0, 250, 4321]) {
    const at = { ...still, t: time };
    const looks = { unity: [GOLD, ICE, EMERALD, VIOLET], goldrush: [GOLD, WHITE], tempo: [MAGENTA, WHITE], haste: [EMERALD, WHITE] };
    for (const [opt, cols] of Object.entries(looks)) {
      const on = fills(() => art.hero(h, 50, 50, 1, { ...at, [opt]: true }));
      assert.ok(on > bare, `a hero with ${opt} shows it at ${time} ms`);
      assert.ok(hasAll(colours(() => art.hero(h, 50, 50, 1, { ...at, [opt]: true })), cols), `${opt} in its colours`);
      assert.equal(fills(() => art.hero(h, 50, 50, 1, { ...at, [opt]: false })), fills(() => art.hero(h, 50, 50, 1, at)), `and no ${opt}, nothing`);
    }
    for (const field of ['tempo', 'haste']) assert.equal(fills(() => art.hero({ ...h, [field]: 2 }, 50, 50, 1, at)), fills(() => art.hero(h, 50, 50, 1, { ...at, [field]: true })), `h.${field} draws as the option does`);
    assert.ok(fills(() => art.hero(h, 50, 50, 1, { ...at, unity: true, goldrush: true, tempo: true, haste: true })) > fills(() => art.hero(h, 50, 50, 1, { ...at, unity: true })), 'all at once are all drawn');
  }
  assert.equal(fills(() => art.hero({ ...h, tempo: 0, haste: 0 }, 50, 50, 1, still)), bare, 'run out, they show nothing');

  // Shred.
  for (const type of [...Object.keys(ENEMIES), 'matriarch', 'sovereign']) {
    const e = { id: 4, type, hp: 50, max: 50 };
    for (const time of [0, 100, 990]) {
      const plain = fills(() => art.enemy(e, 50, 50, time)), shred = fills(() => art.enemy({ ...e, shred: 1 }, 50, 50, time));
      assert.ok(shred > plain, `a Shredded ${type} shows it at ${time} ms`);
      assert.ok(hasAll(colours(() => art.enemy({ ...e, shred: 1 }, 50, 50, time)), [HOT, ALARM, INK]) && !colours(() => art.enemy(e, 50, 50, time)).has(HOT), 'in orange and red, outlined');
      for (const other of ['frost', 'brittle', 'deepBrittle']) assert.ok(fills(() => art.enemy({ ...e, [other]: 0.5, shred: 1 }, 50, 50, time)) > fills(() => art.enemy({ ...e, [other]: 0.5 }, 50, 50, time)), `and it shows with ${other}`);
      assert.equal(fills(() => art.enemy({ ...e, shred: 0 }, 50, 50, time)), plain, 'and nothing once it has run out');
    }
  }
});

test('the expansion: every hero, aspect and status, every structure at every tier, every enemy and boss overlay, every map, burst and new painter draws', async (t) => {
  const { ctx, made } = fakeCanvas();
  globalThis.document = { createElement: () => fakeCanvas().canvas };
  t.after(() => delete globalThis.document);
  const { createArt, setPalette, heroSprite, ground } = await import('../public/art.js');
  setPalette(false);
  const art = createArt(ctx), g = createGame(1);
  const fills = (paint) => { const before = made.fills; paint(); return made.fills - before; };
  const drew = (what, paint) => assert.ok(fills(paint) > 0, `${what} drew nothing`);

  // Heroes: the three new ones have sprites of their own, an alternate aspect is a picture of its own, and each status shows.
  const anvil = heroSprite('anvil', 0);
  for (const kind of ['cinder', 'prism', 'bramble']) assert.notEqual(heroSprite(kind, 0), anvil, `${kind} is not drawn as another hero`);
  for (const kind of ALL_HERO_IDS) assert.notEqual(heroSprite(kind, 1, 0, 1), heroSprite(kind, 1, 0, 0), `${kind}'s alternate aspect has a picture of its own`);
  const h = g.heroes[3], still = { walking: false, mine: false, t: 250, aegis: false }, bare = fills(() => art.hero(h, 50, 50, 1, still));
  for (const [field, value] of [['burn', { owner: 0, ttl: 2 }], ['root', 1], ['snared', 2], ['weave', 1], ['adrenaline', 1], ['warp', 1]]) for (const time of [0, 333, 4321]) {
    assert.ok(fills(() => art.hero({ ...h, [field]: value }, 50, 50, 1, { ...still, t: time })) > bare, `a hero with ${field} shows it at ${time} ms`);
  }

  // Structures: every type, as it is built, whole, hurt, at Tier 2 and Tier 3, at any time.
  for (const type of Object.keys(STRUCTS)) {
    const st = addStruct(g, type, 1, 30, 30);
    for (const look of [st, { ...st, wait: 0 }, { ...st, wait: 0, hp: st.max * 0.3 }, { ...st, wait: 0, tier: 2 }, { ...st, wait: 0, tier: 3, hp: st.max * 0.5, cd: 1.5, aim: 2 }]) for (const time of [0, 500, 98765]) drew(`a ${type}`, () => art[type](look, 10, 10, time));
  }

  // Enemies: every type, and what the new ones carry over their sprites.
  assert.deepEqual(BOSS_IDS.filter((type) => !ENEMIES[type]?.boss), [], 'every boss is one');
  for (const type of Object.keys(ENEMIES)) {
    const e = { ...spawnEnemy(g, type, 0, 900, 900), turrets: undefined }; // a Leviathan is born with its turrets: drawn below
    drew(`a ${type}'s eyes`, () => art.eyes(e, 50, 50));
    for (const time of [0, 150, 990]) {
      const plain = fills(() => art.enemy(e, 50, 50, time));
      art.enemy({ ...e, stun: 1, elite: 'frenzied' }, 50, 50, time, 40, { flash: true });
      art.enemy({ ...e, mini: true }, 50, 50, time); art.eyes({ ...e, mini: true }, 50, 50);
      const carried = {
        hex: { hex: 2 }, root: { root: 1 }, snared: { snared: 2 }, burn: { burn: { owner: 0, ttl: 1 } },
        soaked: { soaked: 1 }, marked: { marked: 1 }, pollen: { pollen: 2 }, tethered: { tethered: 1 },
      };
      const over = THAW_ENEMIES.includes(type) ? carried : {
        ...carried,
        mirage: { mirage: 3 }, turrets: { turrets: [{ side: -1, hp: 260, cd: 0, x: e.x - 65, y: e.y }, { side: 1, hp: 90, cd: 0.4, x: e.x + 65, y: e.y }] },
        windup: { beam: { start: 0.3, aim: 0.3, age: -0.5 } }, sweep: { beam: { start: 0.3, aim: 1.1, age: 0.8 } }, fuse: { fuse: 0.4 }, channel: { channel: 0.6 },
        tunnel: { tunnel: { x: e.x + 120, y: e.y, ttl: 0.9 } },
      };
      for (const [what, add] of Object.entries(over)) assert.ok(fills(() => art.enemy({ ...e, ...add }, 50, 50, time)) > plain, `a ${type} with ${what} shows it at ${time} ms`);
    }
  }

  // Maps: each biome over each mood, the old call unchanged, and the snapshot's id and seed give the same picture.
  for (const mood of [0, 1, 2]) {
    const plain = ground(mood);
    assert.equal(ground(mood), plain, 'ground(mood) still gives the same canvas');
    for (const id of MAP_IDS) {
      const map = generateMap(id, 7), land = ground(mood, map);
      assert.ok(land && land !== plain, `${id} has its own ground in mood ${mood}`);
      assert.equal(ground(mood, { map: id, mapSeed: 7 }), land, `${id}: painted once, whichever way it is named`);
    }
  }
  setPalette(true); setPalette(false); // which empties the terrain too, and it can be painted again
  assert.ok(ground(0, { id: 'ruin', seed: 7 }));

  // The bursts the sim adds, at any point in their life.
  const KINDS = ['arc', 'beam', 'blast', 'brood', 'burrow', 'capture', 'convoy', 'dash', 'down', 'eruption', 'fall', 'fix', 'flame', 'goldrush', 'heal', 'hex', 'jump', 'leech', 'lore', 'mortar', 'nova', 'orbital', 'pop', 'power', 'reflect', 'relic', 'ring', 'scrap', 'scrapdrop', 'shatter', 'shrine', 'snare', 'split', 'sprint', 'streak', 'ult', 'unity', 'craneTelegraph', 'craneDrop', ...THAW_FX];
  const sim = await import('node:fs/promises').then((fs) => fs.readFile(new URL('../public/sim.js', import.meta.url), 'utf8'));
  const emitted = new Set([...sim.matchAll(/addFx\(s, '(\w+)'/g)].map((m) => m[1]));
  for (const kind of emitted) assert.ok(KINDS.includes(kind), `the sim adds a ${kind} burst this test does not draw`);
  const ring = fills(() => art.fx({ kind: 'ring', team: 0, ttl: 0.2, r: 40, id: 3 }, 50, 50, 20));
  for (const kind of KINDS) {
    const aim = kind === 'flame' || kind === 'orbital' ? 0.7 : undefined; // the two the sim gives a bearing
    for (const ttl of [1.1, 0.45, 0.3, 0.01, 0]) for (const team of [-1, 0, 2]) assert.ok(fills(() => art.fx({ kind, team, ttl, r: 40, id: 3, aim }, 50, 50, 20)) > 0, `${kind} at ${ttl}`);
    if (!['ring', 'dash', 'pop', 'blast', 'fall', 'orbital'].includes(kind)) assert.ok(fills(() => art.fx({ kind, team: 0, ttl: 0.2, r: 40, id: 3, aim }, 50, 50, 20)) > ring, `the ${kind} burst is more than a ring`);
  }

  // Cinder's flame is drawn where it hurts: ahead of the hero, within its cone, and not all round.
  const lit = [], fill = ctx.fillRect;
  ctx.fillRect = (...a) => lit.push(a);
  for (const ttl of [0.18, 0.09, 0]) art.fx({ kind: 'flame', team: 0, ttl, r: 235, id: 3, aim: 0, cone: 0.42 }, 200, 200, 117);
  ctx.fillRect = fill;
  assert.ok(lit.length && lit.every(([x, y]) => x >= 190 && x <= 325 && Math.abs(y - 200) <= Math.max(0, x - 200) * Math.tan(0.21) + 14), 'the flame keeps to its cone');
  // A Gatekeeper's Shockwave likewise: the slice it hits, and nothing behind it.
  lit.length = 0;
  ctx.fillRect = (...a) => lit.push(a);
  for (const ttl of [0.45, 0.2, 0]) art.fx({ kind: 'ring', team: 0, ttl, r: 155, id: 3, aim: 0, cone: 1.9 }, 200, 200, 77);
  ctx.fillRect = fill;
  assert.ok(lit.length && lit.every(([x, y]) => x >= 200 && Math.hypot(x - 200, y - 200) <= 80 && Math.abs(Math.atan2(y + 1 - 200, x + 1 - 200)) <= 0.95 + 0.25), 'the Shockwave keeps to its cone');
  // A lore fragment from every source, bobbing and blinking out in its last five seconds, and the burst when one is taken.
  for (const src of ['map', 'wreck', 'drop', 'convoy', 'boss', 'shrine', 'core', 'fog', 'unknown']) for (const time of [0, 140, 777, 98765]) {
    drew(`a lore fragment from ${src} at ${time} ms`, () => art.lore({ id: 5, src, ttl: 30 }, 80, 80, time));
    assert.equal(ctx.globalAlpha, 1, `a ${src} fragment leaves the alpha as it found it`);
  }
  const fragment = (src, ttl, time) => fills(() => art.lore({ id: 5, src, ttl }, 80, 80, time));
  assert.equal(fragment('map', 3, 150), 0, 'a fragment about to go blinks out');
  assert.ok(fragment('map', 3, 0) > 0, 'and back in');
  assert.ok(fragment('map', 30, 150) > 0, 'but not while it has time left');
  assert.equal(fragment('map', 30, 150), fragment('drop', 30, 150), 'the plain sources look alike');
  assert.equal(ctx.globalAlpha, 1);
  assert.ok(fills(() => art.fx({ kind: 'lore', team: 0, ttl: 0.2, r: 40, id: 3 }, 50, 50, 20)) > ring, 'taking a fragment is more than a ring');
  assert.equal(ctx.globalAlpha, 1, 'and the burst leaves the alpha as it found it');

  // Hazards, zones, conduits, the Convoy, the Merchant's Anvil, a grove, pings and the heatmap.
  for (const time of [0, 777, 98765]) {
    for (const phase of ['telegraph', 'drop']) drew(`a crane pad at ${phase}`, () => art.hazard({ kind: 'crane', phase, padId: 0, x: 900, y: 900, r: 80 }, 80, 80, time));
    for (const phase of ['telegraph', 'eruption', 'cooldown']) drew(`a vent at ${phase}`, () => art.hazard({ kind: 'vent', phase, ventId: 0, x: 900, y: 900, r: 70 }, 80, 80, time));
    for (const z of [{ kind: 'flameWall', aim: 1 }, { kind: 'nova', radius: 120 }, { kind: 'orbital', aim: 2, ttl: 0.3 }, { kind: 'dome', r: 175 }, { kind: 'mine' }, { kind: 'decoy', hp: 30 },
      { kind: 'mortar', ttl: 0.4, fromX: 700, fromY: 700, hot: true }, { kind: 'embers' }, { kind: 'solar', ttl: 0.8, r: 105 }, { kind: 'no such zone' }]) {
      drew(`a ${z.kind} zone`, () => art.zone({ id: 9, x: 900, y: 900, team: 1, owner: 6, ttl: 2, ...z }, 80, 80, time));
    }
    for (const kind of ['shatter_rounds', 'reinforced_plating', 'overcharged_relay', 'ember_conduit', 'no such link']) drew(`a ${kind} conduit`, () => art.conduit(10, 10, 60, 30, kind, time));
    drew('the Convoy', () => art.convoy({ id: 4, x: 1800, y: 1420, hp: 300, max: 720, ttl: 12 }, 80, 80, time));
    drew('the Merchant\'s Anvil', () => art.shrine({ kind: 'merchant_anvil' }, 80, 80, '#5ab0ff', time));
    drew('a grove', () => art.grove({ x: 900, y: 900, r: 95 }, 80, 80, time, '#5ab0ff'));
    for (const active of [-1, 0, 3, 5]) drew(`the ping wheel on ${active}`, () => art.pingWheel(100, 100, 30, active, time));
    for (const active of [-1, 0, 10]) drew(`the build wheel on ${active}`, () => art.buildWheel(100, 100, 64, (i, x, y) => art.wall({ type: 'wall', team: 0, hp: 1, max: 1, wait: 0 }, x - 10, y - 10, time), active, time));
    for (const kind of ['defend', 'core', 'raid', 'build', 'heal', 'boss', 'no such call']) drew(`a ${kind} beacon`, () => art.pingBeacon({ kind, x: 900, y: 900, by: 7, ttl: 6 }, 80, 80, time));
  }
  assert.ok(fills(() => art.shrine({ kind: 'merchant_anvil' }, 80, 80, '#5ab0ff', 0)) > 20, 'the Merchant\'s Anvil is a picture of its own');
  assert.notEqual(fills(() => art.shrine({ kind: 'merchant_anvil' }, 80, 80, '#5ab0ff', 0)), fills(() => art.shrine({ kind: 'relic_forge' }, 80, 80, '#5ab0ff', 0)));
  assert.equal(art.heatmap([], 120, 110), 0, 'nobody fell, nothing drawn');
  const deaths = [{ x: 1800, y: 1500 }, { x: 1810, y: 1510 }, [900, 2300], { x: NaN, y: 3 }, null];
  assert.ok(fills(() => art.heatmap(deaths, 120, 110, 4, 4)) > 0 && art.heatmap(deaths, 120, 110) >= 2, 'the deaths, hottest where two fell together');
});

test('the expansion\'s extra painters: each biome\'s air, every hero\'s aspect trim, blueprint thumbnails and the trend chart', async (t) => {
  const { ctx, made } = fakeCanvas();
  const sprites = []; // what each sprite canvas the module asks for was filled with
  globalThis.document = { createElement: () => { const f = fakeCanvas(); sprites.push(f.made); return f.canvas; } };
  t.after(() => delete globalThis.document);
  const { createArt, heroSprite, setPalette } = await import('../public/art.js');
  const { aspectTrim } = await import('../public/art-extra.js');
  const { thawAspectTrim } = await import('../public/art-thaw.js');
  const { STARTER_BLUEPRINTS } = await import('../public/blueprints.js');
  const art = createArt(ctx);
  const fills = (paint) => { const before = made.fills, out = paint(); return [made.fills - before, out]; };

  // The air of each biome, at any time; an unknown map gets none.
  assert.deepEqual(MAP_IDS, ['glacier', 'ruin', 'caldera', 'spire', 'marches', 'barge', 'hearthvein'], 'the maps this test was written for');
  for (const id of MAP_IDS) for (const time of [0, 777, 98765]) {
    const [n, known] = fills(() => art.ambient(id, 320, 180, time));
    assert.equal(known, true, `${id} is a biome`);
    assert.ok(n > 20, `${id} at ${time} ms has air of its own (${n} fills)`);
    assert.equal(ctx.globalAlpha, 1, `${id} leaves the alpha as it found it`);
  }
  for (const id of ['no such map', undefined]) assert.deepEqual(fills(() => art.ambient(id, 320, 180, 500)), [0, false], `${id}: nothing drawn`);

  // Every hero's alternate aspect wears gear of its own, all of it on the sprite.
  const WIDE = { anvil: 8, dart: 5.5, forge: 7, cinder: 6, prism: 5.5, bramble: 6.5, kestrel: 5.5 };
  const trace = (kind) => {
    const out = [], wide = WIDE[kind] ?? 6.5, inside = (x0, y0, x1, y1) => assert.ok(x0 >= 0 && y0 >= 0 && x1 <= 26 && y1 <= 31, `${kind}'s trim stays on its 26 x 31 sprite: ${[x0, y0, x1, y1]}`);
    const s = {
      R: (x, y, w, h, col) => { inside(Math.round(x), Math.round(y), Math.round(x) + w, Math.round(y) + h); out.push(`R${[Math.round(x), Math.round(y), w, h, col]}`); },
      E: (x, y, rx, ry, col) => { inside(x - rx, y - ry, x + rx, y + ry); out.push(`E${[x, y, rx, ry, col]}`); },
    };
    if (!thawAspectTrim(s, kind, 1, wide)) aspectTrim(s, kind, 1, wide);
    assert.ok(out.length > 5, `${kind} has a trim`);
    return out.join(';');
  };
  assert.equal(new Set([...ALL_HERO_IDS.map(trace), trace('no such hero')]).size, ALL_HERO_IDS.length + 1, 'every hero its own trim, and the sash for one with none');
  setPalette(false); // empties the sprite cache, so each sprite below is painted here
  const g = createGame(1);
  for (const kind of ALL_HERO_IDS) for (const team of [0, 1, 2]) {
    const plain = heroSprite(kind, team, 0, 0), plainFills = sprites.at(-1).fills, alt = heroSprite(kind, team, 0, 1);
    assert.notEqual(alt, plain, `${kind}'s aspects are two sprites`);
    assert.ok(sprites.at(-1).fills > plainFills, `${kind} of team ${team} at aspect 1 wears more than at aspect 0`);
    art.hero({ ...g.heroes[team * 5], kind, aspect: 1 }, 50, 50, 1, { walking: true, t: 250 });
  }

  // A blueprint's thumbnail: every structure has a tile of its own, and what is not a piece is left out.
  const every = Object.keys(STRUCTS).map((type, k) => ({ type, dx: k - 3, dy: (k % 3) - 1 }));
  const [bare, none] = fills(() => art.blueprintPreview({ items: [] }, 64, 48));
  assert.equal(none, 0, 'an empty blueprint has no pieces');
  assert.ok(bare > 0, 'but its card still has a ground and the anchor');
  for (const team of [0, 1, 2]) {
    const [n, count] = fills(() => art.blueprintPreview({ items: every }, 64, 48, team));
    assert.equal(count, every.length, `every structure is drawn for team ${team}`);
    assert.ok(n > bare + count, 'each one more than a dot');
  }
  for (const piece of every) assert.ok(fills(() => art.blueprintPreview([piece], 40, 40))[0] > bare, `a ${piece.type} has a tile`);
  for (const bp of STARTER_BLUEPRINTS) assert.equal(art.blueprintPreview(bp, 96, 72, 1), bp.items.length, `${bp.id}: all its pieces`);
  assert.equal(art.blueprintPreview([{ type: 'nope', dx: 0, dy: 0 }, { type: 'wall', dx: NaN, dy: 0 }, null, { type: 'wall', dx: 1, dy: 1 }], 32, 32), 1, 'only the real piece');
  assert.equal(art.blueprintPreview(undefined, 32, 32), 0);

  // The trend chart, with no waves, one, and many with bosses and Eclipses marked.
  assert.equal(art.analyticsChart([], 120, 60), 0, 'no waves, nothing charted');
  assert.equal(art.analyticsChart(undefined, 120, 60), 0);
  assert.ok(fills(() => art.analyticsChart([], 120, 60))[0] > 0, 'but the frame is drawn');
  const one = [{ wave: 0, scrapEarned: 40, emberHpPct: 1, boss: null, eclipse: null }];
  assert.equal(art.analyticsChart(one, 120, 60, 4, 4), 1, 'a single wave');
  const many = Array.from({ length: 12 }, (_, i) => ({ wave: i, scrapEarned: 20 + i * 15, emberHpPct: 1 - i / 14, boss: i % 5 === 4 ? 'colossus' : null, eclipse: i % 3 === 2 ? 'blood_moon' : null }));
  const unmarked = many.map((r) => ({ ...r, boss: null, eclipse: null }));
  const [marked, count] = fills(() => art.analyticsChart(many, 120, 60, 4, 4));
  assert.equal(count, many.length);
  assert.ok(marked > fills(() => art.analyticsChart(unmarked, 120, 60, 4, 4))[0], 'bosses and Eclipses are marked');
  assert.ok(fills(() => art.analyticsChart(many, 120, 60))[0] > fills(() => art.analyticsChart(one, 120, 60))[0], 'more waves, more chart');
  assert.equal(art.analyticsChart([{ scrapEarned: NaN, emberHpPct: 7 }, null, { scrapEarned: -5 }], 30, 20), 3, 'and bad rows do not break it');
});

test('the Thaw: its heroes and aspects, structures, enemies, statuses, zones, shrines, links, weather, air and bursts draw through art.js', async (t) => {
  const { ctx, made } = fakeCanvas();
  globalThis.document = { createElement: () => fakeCanvas().canvas };
  t.after(() => delete globalThis.document);
  const { createArt, setPalette, heroSprite, relicIcon, trioCrestIcon, ground } = await import('../public/art.js');
  setPalette(false);
  const art = createArt(ctx), g = createGame(1);
  const fills = (paint) => { const before = made.fills; paint(); return made.fills - before; };
  const drew = (what, paint) => { assert.ok(fills(paint) > 0, `${what} drew nothing`); assert.equal(ctx.globalAlpha, 1, `${what} leaves the alpha as it found it`); };
  const rects = (paint) => {
    const seen = [], real = ctx.fillRect;
    ctx.fillRect = (...a) => seen.push([ctx.fillStyle, ...a]);
    paint();
    ctx.fillRect = real;
    return seen;
  };
  const colours = (paint) => new Set(rects(paint).map(([col]) => col));

  // Heroes: no kind, team, step or aspect shares another's sprite.
  const looks = [];
  for (const kind of [...CLASSIC_FIVE, ...THAW_HEROES]) for (const team of [0, 1, 2]) for (const f of [0, 1, 2]) for (const aspect of [0, 1, 2]) {
    looks.push(heroSprite(kind, team, f, aspect));
    assert.equal(heroSprite(kind, team, f, aspect), looks.at(-1), 'painted once');
  }
  assert.equal(new Set(looks).size, looks.length, 'each has a sprite of its own');
  assert.equal(heroSprite('dart', 1, 0, undefined), heroSprite('dart', 1), 'no aspect is aspect 0');
  const h = g.heroes[3], still = { walking: false, t: 250 }, bare = fills(() => art.hero(h, 50, 50, 1, still));
  for (const kind of THAW_HEROES) for (const aspect of [0, 1, 2]) drew(`${kind} at aspect ${aspect}`, () => art.hero({ ...h, kind, aspect }, 50, 50, 1, still));
  for (const status of ['soaked', 'marked', 'pollen', 'tethered']) {
    assert.ok(fills(() => art.hero({ ...h, [status]: 1 }, 50, 50, 1, still)) > bare, `a hero shows ${status}`);
    assert.equal(fills(() => art.hero({ ...h, [status]: 0 }, 50, 50, 1, still)), bare, `and not once ${status} has run out`);
  }

  // Icons.
  const icons = [...THAW_RELICS, 'no such relic'].map(relicIcon), crests = ['pyre', 'bastion', 'hunter', 'tide', 'no such trio'].map(trioCrestIcon);
  assert.equal(new Set([...icons, ...crests]).size, icons.length + crests.length, 'every Relic and every Trio has a picture of its own');
  drew('a crest', () => art.trioCrest(40, 40, 'tide', 300));

  // Structures, at every tier, being built and hurt.
  for (const type of THAW_STRUCTS) for (const look of [{ wait: 1 }, {}, { tier: 2, hp: 60 }, { tier: 3, hp: 20 }]) drew(`a ${type}`, () => art[type]({ type, team: 1, hp: 100, max: 100, wait: 0, tier: 1, ...look }, 10, 10, 500));

  // Enemies, and the older ones under the Thaw's statuses.
  for (const type of [...THAW_ENEMIES, 'grunt', 'leviathan', 'colossus']) {
    const e = { id: 4, type, x: 900, y: 900, hp: 50, max: 50 }, plain = fills(() => art.enemy(e, 50, 50, 100));
    drew(`the eyes of a ${type}`, () => art.eyes(e, 50, 50));
    for (const add of [{ soaked: 1 }, { marked: 1 }, { pollen: 3 }, { tethered: 1 }, { burn: { owner: 0, ttl: 1 } }, { root: 1 }, { snared: 1 }, { hex: 1 }]) assert.ok(fills(() => art.enemy({ ...e, ...add }, 50, 50, 100)) > plain, `a ${type} shows ${Object.keys(add)}`);
  }
  const star = { id: 4, type: 'hollow_star', x: 900, y: 900, hp: 50, max: 50 };
  for (const age of [-0.5, 0.8]) {
    const seen = colours(() => art.enemy({ ...star, beam: { start: 0.3, aim: 0.6, age } }, 200, 200, 100));
    assert.ok(seen.has('#ffb03a') && !seen.has('#c47dff'), 'a Hollow Star\'s beam is its own fire, with no Void Weaver\'s violet over it');
  }

  // Zones, shrines and links: none is the stand-in an unknown kind gets.
  for (const time of [0, 777, 98765]) {
    const zone = (kind) => () => art.zone({ id: 9, kind, x: 900, y: 900, team: 1, ttl: 0.5 }, 200, 200, time);
    for (const kind of THAW_ZONES) { drew(`a ${kind} zone`, zone(kind)); assert.notDeepEqual(rects(zone(kind)), rects(zone('no such zone')), `${kind} is not the plain ring`); }
    const shrine = (kind) => () => art.shrine({ kind }, 80, 80, '#5ab0ff', time);
    for (const kind of ['root_shrine', 'barge_beacon']) { drew(`a ${kind}`, shrine(kind)); assert.notDeepEqual(rects(shrine(kind)), rects(shrine('relic_forge')), `${kind} is not the Relic Forge`); }
    const link = (kind) => rects(() => art.conduit(10, 10, 60, 30, kind, time));
    for (const kind of ['storm_grid', 'forward_bastion', 'foundry_loop', 'catapult_battery']) assert.notDeepEqual(link(kind), link('no such link'), `${kind} has colours of its own`);
  }

  // Maps: ground, air and what moves on it; weather.
  for (const id of ['marches', 'barge', 'hearthvein']) {
    assert.notEqual(ground(1, generateMap(id, 7)), ground(1), `${id} has its own ground`);
    for (const time of [0, 777, 98765]) { let known; drew(`${id}'s air`, () => (known = art.ambient(id, 320, 180, time))); assert.equal(known, true); }
  }
  drew('the tide', () => art.tideOverlay(generateMap('marches', 7), 1, 500));
  drew('the belts', () => art.conveyorOverlay(generateMap('barge', 7), 500));
  drew('the crystals', () => art.crystalOverlay(generateMap('hearthvein', 7), 500));
  for (const eclipse of THAW_ECLIPSES) for (const time of [0, 1234, 987654]) drew(`${eclipse}'s weather`, () => art.weather(eclipse, 480, 270, time));

  // Bursts: more than a ring, and in their own colour whoever's they are.
  const burst = (kind, ttl = 0.2, team = 0, aim) => () => art.fx({ kind, team, ttl, r: 40, id: 3, aim }, 50, 50, 20), ring = fills(burst('ring'));
  assert.equal(THAW_FX.length, 17);
  for (const kind of [...THAW_FX, 'craneTelegraph', 'craneDrop']) {
    for (const ttl of [1.5, 0.45, 0.01, 0]) for (const team of [-1, 0, 2]) for (const aim of [undefined, 0.7]) drew(`${kind} at ${ttl}`, burst(kind, ttl, team, aim));
    assert.ok(fills(burst(kind)) > ring, `the ${kind} burst is more than a ring`);
    assert.deepEqual(rects(burst(kind, 0.2, 0)), rects(burst(kind, 0.2, 1)), `${kind} is the same for every team`);
  }
});
