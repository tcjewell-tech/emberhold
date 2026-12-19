// A smoke test of the browser's drawing code, run in Node against a stand-in for the canvas. It cannot say
// whether anything looks right; it catches a module that no longer loads, a painter that throws, and a thing
// the game can hold that nothing can draw. interp.js and touch.js have their own tests of what they compute.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { STRUCTS, ENEMIES, HEROES, HERO_IDS, POWERUPS, RELIC_IDS, ELITE_IDS, ECLIPSES, TEAMS, CELL, createGame, addStruct, spawnEnemy } from '../public/sim.js';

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
  for (const file of ['art', 'interp', 'touch', 'sound', 'net', 'bots', 'sim']) await import(`../public/${file}.js`);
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
  assert.deepEqual(Object.keys(HEROES), HERO_IDS, 'and there is no hero the loop above missed');
  TEAMS.forEach((_, k) => { art.ember(k, 60, 60, 0.5, true, 300); art.ember(k, 60, 60, 0, false, 300); });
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
  assert.deepEqual(RELIC_IDS, ['hollowpoint', 'rapidbolt', 'pierce', 'vampiric', 'overcharge', 'thorns', 'swiftstep', 'salvager', 'fortifier', 'executioner', 'capacitor', 'arc_coil'], 'the relics this test was written for');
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

  assert.deepEqual(Object.keys(ECLIPSES), ['blood_moon', 'iron_tide', 'ash_storm', 'volatile'], 'the Eclipses this test was written for');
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
    for (const [x, y, w] of first) if (w < 100) assert.ok(x >= -2 && x <= 480 && y >= 0 && y <= 270 + 5, `${eclipse}: a fleck at ${x}, ${y}`);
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
  assert.deepEqual(ACHIEVEMENT_ICONS, ['sword', 'wall', 'crown', 'coin', 'gem', 'target', 'skull', 'shield', 'heart', 'fort', 'core', 'moon', 'flag', 'fire', 'star', 'trophy', 'lock', 'relic', 'boss', 'shrine']);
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
