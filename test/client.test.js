// Nothing here runs the browser client. These catch the breakages reading the files can:
// an import the modules do not export, a page element the script expects and the page lacks.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CAMPAIGN_NOTES } from '../public/campaign-ui.js';
import { CUTSCENE_CSS } from '../public/campaign-cutscene.js';
import { existsSync, readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const client = read('public/client.js'), page = read('public/index.html');

test('client.js parses', () => {
  // The other tests here read the file as text, so a line that is not JavaScript would pass them all. It cannot be imported without a page; it can be parsed.
  const run = spawnSync(process.execPath, ['--check', fileURLToPath(new URL('../public/client.js', import.meta.url))], { encoding: 'utf8' });
  assert.equal(run.status, 0, run.stderr);
});

test('client.js imports only names its modules export', async () => {
  const imports = [...client.matchAll(/import \{([^}]+)\} from '\.\/([\w-]+\.js)'/g)];
  assert.ok(imports.length >= 3, 'found the import lines');
  for (const [, names, file] of imports) {
    const mod = await import(`../public/${file}`);
    for (const name of names.split(',').map((n) => n.trim())) assert.ok(name in mod, `${file} does not export ${name}`);
  }
});

test('every page element client.js asks for by id exists in index.html', () => {
  const ids = new Set([...client.matchAll(/\$\('([\w-]+)'\)/g)].map((m) => m[1]));
  assert.ok(ids.size > 10, 'found the lookups');
  for (const id of ids) assert.ok(page.includes(`id="${id}"`), `index.html has no element with id "${id}"`);
});

test('every film the client plays or the page offers is in public/', () => {
  const ids = [...client.matchAll(/firstFilm\('([\w-]+)'/g), ...page.matchAll(/data-film="([\w-]+)"/g)].map((m) => m[1]);
  assert.equal(new Set(ids).size, 3);
  assert.equal(ids.length, 6, 'each plays by itself once and can be watched again');
  for (const id of ids) assert.ok(existsSync(new URL(`../public/${id}.mp4`, import.meta.url)), id);
});

test('the preview configs start the real server', () => {
  const { configurations } = JSON.parse(read('.claude/launch.json'));
  for (const c of configurations) assert.equal(c.runtimeArgs[0], 'server.js', c.name);
});

test('the client has a key for every call the sim knows, shows its new keys on the page, and leaves F to scavenging', async () => {
  const { PINGS } = await import('../public/sim.js');
  const keyed = client.match(/CALL_KEYS = \{([^}]+)\}/)[1], said = client.match(/CALLS = \{([^}]+)\}/)[1];
  assert.deepEqual([...keyed.matchAll(/Key\w: '(\w+)'/g)].map((m) => m[1]).sort(), [...PINGS].sort(), 'a key for each call, and no other');
  for (const kind of PINGS) assert.ok(said.includes(`${kind}:`), `nothing to say for the call "${kind}"`);
  for (const k of ['T', 'Z', 'X', 'C', '?', 'M', 'F', 'U', 'P', 'N', '5', 'Shift']) assert.ok(page.includes(`<kbd>${k}</kbd>`), `the page does not show the ${k} key`);
  assert.ok(client.includes("use = keys.has('KeyF')") && client.includes("e.code === 'KeyT'"), 'F scavenges; auto-fire is on T');
  assert.match(client, /contrast: false, autofire: false, rings: true/, 'the three new settings and what they start as');
});

test('the master volume is a number from 0 to 1, and only a number in that range changes it', async () => {
  const { createSound } = await import('../public/sound.js');
  const sound = createSound();
  assert.equal(sound.volume(0.4), 0.4);
  for (const junk of [-0.1, 1.5, NaN, '0.9', null, undefined]) assert.equal(sound.volume(junk), 0.4, `${junk} is not a volume`);
  assert.equal(sound.volume(0), 0);
  assert.doesNotThrow(() => sound.play('Build'), 'at volume 0 nothing is played: here, with no audio to play on, that would throw');
  assert.equal(sound.volume(1), 1);
});

test('every structure has a build button and every hero\'s gun has a sound', async () => {
  const { STRUCTS, HEROES } = await import('../public/sim.js');
  const { createSound } = await import('../public/sound.js');
  for (const type of Object.keys(STRUCTS)) assert.ok(page.includes(`data-type="${type}"`), `no build button for ${type}`);
  const names = createSound().names;
  for (const h of Object.values(HEROES)) assert.ok(names.includes(h.gun.name), `no sound called ${h.gun.name}`);
});

test('noise sound effects reuse one pre-built buffer instead of allocating per shot', async (t) => {
  let buffers = 0;
  const param = () => ({ value: 0, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} });
  const node = () => ({ connect() {}, start() {}, stop() {}, gain: param(), frequency: param(), delayTime: param(), Q: param() });
  globalThis.AudioContext = class {
    constructor() { this.sampleRate = 48000; this.currentTime = 0; this.state = 'running'; this.destination = {}; }
    createBiquadFilter() { return node(); }
    createDelay() { return node(); }
    createGain() { return node(); }
    createOscillator() { return node(); }
    createBufferSource() { return node(); }
    createBuffer(_ch, len) { buffers++; return { getChannelData: () => new Float32Array(len) }; }
  };
  t.after(() => delete globalThis.AudioContext);
  const { createSound } = await import('../public/sound.js');
  const sound = createSound();
  for (let k = 0; k < 5; k++) sound.play('Scattergun');
  sound.play('Hit');
  assert.equal(buffers, 1, 'one shared noise buffer for all noise effects');
});

test('the stylesheet uses its own tokens: no stray colours, spacing from one scale', () => {
  const css = page.slice(page.indexOf('<style>'), page.indexOf('</style>')), rules = css.slice(css.indexOf('}') + 1); // everything after :root
  assert.deepEqual(rules.match(/#[0-9a-f]{3,8}\b|rgba?\(/gi) ?? [], [], 'a colour written outside :root');
  const steps = new Set(['0', '2px', '4px', '8px', '12px', '16px', '24px']);
  for (const [, list] of rules.matchAll(/(?:padding|gap)[a-z-]*:\s*([^;]+);/g)) for (const v of list.match(/-?\d+px|\b0\b/g) ?? []) assert.ok(steps.has(v), `${v} is not a spacing step`);
  assert.equal((rules.match(/!important/g) ?? []).length, 1, 'only [hidden] may use !important');
});

test('the HUD and the world share their status colours and the first mood', async () => {
  const { MOODS } = await import('../public/art.js'), art = read('public/art.js');
  const root = (name) => new RegExp(`--${name}: (#[0-9a-f]{6})`).exec(page)[1];
  for (const k of ['panel', 'panel2', 'edge']) assert.equal(root(k), MOODS[0][k], `--${k} is not Frostfall's`);
  for (const k of ['bad', 'good', 'gold']) assert.ok(art.includes(root(k)), `art.js does not use --${k}`);
});

test('the client prices a structure for the hero who builds it, and sends a Relic pick the server will read', async () => {
  const { RELICS, SYNERGIES } = await import('../public/sim.js'), server = read('server.js');
  const costs = [...client.matchAll(/buildCost\(([^)]*)\)/g)].map((m) => m[1]);
  assert.ok(costs.length >= 3, 'found the calls');
  for (const args of costs) assert.match(args, /, h$/, `buildCost(${args}) leaves out the hero, so a Fortifier's discount would not show`);
  for (const order of ['pick', 'reroll']) assert.ok(client.includes(`sendInput({ ${order}:`) && server.includes(`m.${order}`), `the ${order} order is sent and read`);
  assert.match(client, /draftOpenedAt < 350/, 'a click in the first 350 ms after the tray opens is not a pick');
  for (const S of Object.values(SYNERGIES)) for (const id of S.req) assert.ok(id in RELICS, `the synergy ${S.name} needs a Relic the draft never offers: ${id}`);
});

test('the page has the trophy, pause, mode and end-screen pieces, and the client the modules and keys behind them', async () => {
  const { ACHIEVEMENTS } = await import('../public/achievements.js'), server = read('server.js');
  for (const id of ['corner', 'achBtn', 'pauseBtn', 'gear', 'achToast', 'achievements', 'pauseOverlay', 'resumeBtn', 'endUnlocks', 'endBreakdown', 'endChart', 'endSources', 'endless', 'citadel', 'march', 'daily', 'stake', 'rank']) {
    assert.ok(page.includes(`id="${id}"`), `index.html has no element with id "${id}"`);
  }
  assert.match(page, /<canvas id="endChart" width="360" height="120"/, 'the chart is 360 by 120 art pixels');
  assert.ok(page.includes(`Trophies 0/${ACHIEVEMENTS.length}`), 'the trophy button starts at none of them all');
  assert.ok(page.indexOf('id="end"') < page.indexOf('id="corner"') && page.indexOf('id="scores"') < page.indexOf('id="corner"'), 'the corner comes after the sheets that hide it (a sibling rule)');
  for (const file of ['achievements.js', 'gamepad.js', 'telemetry.js']) assert.ok(client.includes(`from './${file}'`), `client.js does not import ${file}`);
  for (const made of ['const trophies = createAchievementStore(undefined, ', 'const telemetry = createRunTelemetry()', 'const gamepad = createGamepad()']) assert.ok(client.includes(made), made);
  assert.ok(client.includes("e.code === 'KeyU'") && client.includes("e.code === 'KeyP'"), 'U opens the Codex and P pauses');
  assert.ok(client.includes("send({ t: 'pause' })") && server.includes("m.t === 'pause'"), 'the pause order is sent and read');
  assert.ok(client.includes('sound.pauseMusic(') && client.includes('gamepad.poll(now)'), 'a pause stops the music, and the controller is read every frame');
  // Trophies and the chart count only the snapshots of a seat the server has confirmed: both calls sit inside that test, and nowhere else.
  const gated = client.slice(client.indexOf('if (slot >= 0 && confirmed)'), client.indexOf('hear(m.s);'));
  for (const call of ['telemetry.observe(trophySnap, m.s, slot)', 'trophies.observe(trophySnap, m.s, slot, { pinged: localPinged, level: localLevel,']) {
    assert.ok(gated.includes(call) && client.split(call).length === 2, `${call} is made once, for a confirmed seat`);
  }
  const join = client.match(/takeSeat\(\{ t: 'join', slot: i, key,([^}]+)\}\)/)[1];
  for (const opt of ['endless', 'citadel', 'march', 'stake', 'daily']) assert.ok(join.includes(`${opt}:`) && server.includes(opt), `the join order carries ${opt}, and the server reads it`);
});

test('every sound the client plays is one sound.js makes', async () => {
  const { createSound } = await import('../public/sound.js');
  const names = createSound().names;
  // The name is the first argument: every capitalised word in quotes there (a choice between two sounds has both).
  const played = [...client.matchAll(/sound\.play\(([^,)]+)/g)].flatMap((m) => [...m[1].matchAll(/'([A-Z][^']*)'/g)].map((q) => q[1]));
  const fx = [...client.match(/const FX_SOUND = \{([^}]+)\}/)[1].matchAll(/: '([^']+)'/g)].map((m) => m[1]);
  assert.ok(played.length > 20 && fx.length > 10, 'found the sounds');
  for (const name of [...played, ...fx]) assert.ok(names.includes(name), `sound.js has no sound called ${name}`);
  for (const name of ['Achievement', 'Shrine', 'Frost', 'BossSpawn', 'Blink', 'Pause', 'Sprint', 'ScrapDrop', 'Tier3']) assert.ok([...played, ...fx].includes(name), `the client never plays ${name}`);
});

test('the client works out an empowered Relic exactly as the sim does, where it predicts', async () => {
  const { heroFireMult, hasRelic, isEmpowered, BOSS_IDS } = await import('../public/sim.js');
  const relicMult = new Function('hasRelic', 'isEmpowered', `return ${client.match(/const relicMult = ([^\n]+);/)[1]}`)(hasRelic, isEmpowered);
  // heroFireMult is the sim's own relicBonus for Rapid Bolt, with no Overdrive and no Gatling: the two must agree to the last bit
  for (const h of [{ relics: [], empowered: [] }, { relics: ['rapidbolt'], empowered: [] }, { relics: ['rapidbolt'], empowered: ['rapidbolt'] }, { relics: ['pierce'], empowered: ['rapidbolt'] }]) {
    assert.equal(relicMult(h, 'rapidbolt', 1.15), heroFireMult({ ...h, overdrive: 0 }), JSON.stringify(h));
  }
  for (const [id, base] of [['rapidbolt', 1.12], ['overcharge', 0.82], ['fortifier', 1.2]]) assert.ok(client.includes(`relicMult(h, '${id}', ${base})`), `${id} is predicted with the sim's number`);
  const wind = client.match(/const WINDUP = \{([^\n]+)\};/)[1];
  for (const id of BOSS_IDS) assert.ok(wind.includes(`${id}: [`), `no warning ring for the ${id}`);
  assert.ok(client.includes('BOSS_IDS.includes(e.type)'), 'any of the bosses brings the boss music');
});

test('review fixes wire boss shield bar, sovereignStep telegraph, and buildType-gated gamepad remove', () => {
  assert.ok(page.includes('id="bossShield"') && page.includes('--shield:'), 'boss shield element and token');
  assert.ok(client.includes('enemyShieldMax(s, boss)') && client.includes('enemyShieldMax(s, e)'), 'boss and enemy shield max');
  assert.ok(client.includes('sovereignStep(s, e)'), 'Sovereign blink telegraph previews landing spot');
  assert.ok(client.includes('if (gp.remove && buildType)'), 'gamepad remove is gated on build mode');
  assert.ok(client.includes('if (draftOpen)') && client.includes('padReroll'), 'gamepad navigates, picks and rerolls Relic drafts');
});

test('skipDay, smart auto-fire, auto-scavenge and recycle refund tooltip are wired', () => {
  assert.ok(page.includes('id="skipDay"') && client.includes("send({ t: 'skipDay' })") && client.includes("e.code === 'KeyN'"), 'skip day control');
  assert.ok(client.includes('function targetInRange(') && client.includes('targetInRange(latest, latest.heroes[slot])'), 'auto-fire checks targets in range');
  assert.ok(client.includes('nearWreck(latest, at) || nearWreck(latest, h)'), 'auto-scavenge runs on desktop and touch');
  assert.ok(client.includes('refundAmount(over, s.t)'), 'recycle refund shown in hint');
});

test('Sprint is on Shift and a button of its own, sent as the order the server reads and run at once', () => {
  const server = read('server.js');
  assert.ok(page.includes('<kbd>Shift</kbd> sprint') && /<button id="sprint"[^>]*><kbd>Shift<\/kbd><span class="num">Ready<\/span><\/button>/.test(page), 'the key on the controls line, and a button whose last child is its state');
  assert.ok(client.includes("e.code === 'ShiftLeft' || e.code === 'ShiftRight'") && client.includes("$('sprint').onpointerdown = sprint"), 'both Shift keys and the button ask for it');
  assert.ok(client.includes('sendInput({ sprint: true })') && server.includes('m.sprint === true'), 'the sprint order is sent and read');
  assert.ok(client.includes('h.sprintCd > 0 || fresh(sprintAt)') && client.includes('if (m.acks[slot] >= sprintSeq) sprintAt = -1e9;'), 'not while it cools or one is on its way; the stand-in ends with the server\'s word');
  assert.ok(client.includes("spells.cast({ kind: 'sprint', r: 26, x: me.x, y: me.y, team: h.team, owner: slot }, now)"), 'its burst is drawn at once, with our slot so the server\'s copy is hidden');
  assert.ok(client.includes('heroSpeed({ ...h, x: me.x, y: me.y, sprint }, latest, mx, my)'), 'the predicted steps are the sim\'s own, sprinting');
  assert.ok(client.includes("'.key, #draft, #draftToggle, #sprint'"), 'the Sprint button plays its own sound, not the click');
  assert.match(client.match(/const FX_SOUND = \{([^}]+)\}/)[1], /sprint: 'Sprint', scrapdrop: 'ScrapDrop'/, 'another hero\'s Sprint and a Scrap drop landing are heard');
});

test('a third tier is priced, predicted and drawn as the sim builds it', async () => {
  const sim = await import('../public/sim.js'), art = read('public/art.js');
  const { TIER2, TIER3, upgradeCost, hasRelic, isEmpowered } = sim;
  assert.ok(TIER3 > TIER2 && upgradeCost('anvil', 'turret', 3) > upgradeCost('anvil', 'turret', 2), 'the third tier is more, and costs more');
  assert.ok(client.split('upgradeCost(h.kind,').length - 1 >= 3, 'mayBuild, place and the hint all price an upgrade by its tier');
  assert.ok(client.includes("sound.play(nextTier === 3 ? 'Tier3' : up ? 'Upgrade'") && client.includes("sound.play(st.tier === 3 ? 'Tier3' : 'Upgrade'"), 'our own and a teammate\'s third tier have its sound');
  assert.ok(client.includes('if (st.tier === 3) stand(st.y + CELL / 2 + 0.1, () => art.tier3(x, y, now))') && client.includes('if (third) art.tier3(x, y, now)') && art.includes('tier3(x, y, t = 0)'), 'red brackets on the structure and on the ghost of the upgrade');
  assert.ok(client.includes('const tiered = new Map()'), 'the highest tier seen of each structure');
  // place's sum of the stand-in's health, run against the sim: a Turret built and upgraded twice, plain and by a Fortifier.
  const relicMult = new Function('hasRelic', 'isEmpowered', `return ${client.match(/const relicMult = ([^\n]+);/)[1]}`)(hasRelic, isEmpowered);
  const sum = client.match(/const prevMult = [^\n]+\n\s*const hp = [^\n]+/);
  assert.ok(sum, 'found the sum in place');
  const predict = new Function('up', 'base', 'h', 'TIER2', 'TIER3', 'relicMult', `${sum[0]}\nreturn { hp, nextTier };`);
  for (const relics of [[], ['fortifier']]) {
    const s = sim.createGame(7), h = s.heroes[0], near = [-3, -2, -1, 0, 1, 2, 3];
    Object.assign(h, { relics, empowered: [] });
    s.teams[0].scrap = 999;
    const [cx, cy] = near.flatMap((j) => near.map((i) => [sim.cellOf(h.x) + i, sim.cellOf(h.y) + j])).find(([x, y]) => sim.canBuild(s, 0, 'turret', x, y) === null);
    for (const tier of [1, 2, 3]) {
      const up = sim.structAt(s, cx, cy), want = predict(up, sim.STRUCTS.turret.hp, h, TIER2, TIER3, relicMult), scrap = s.teams[0].scrap;
      const inputs = [];
      inputs[0] = { build: { type: 'turret', cx, cy } };
      sim.step(s, inputs, 1 / 60);
      const st = sim.structAt(s, cx, cy);
      assert.equal(st.tier ?? 1, tier, 'the sim built this tier');
      assert.deepEqual([want.nextTier, want.hp], [tier, st.max], `tier ${tier}${relics.length ? ' with Fortifier' : ''}: the stand-in has the health the sim gives`);
      assert.equal(scrap - s.teams[0].scrap, up ? upgradeCost(h.kind, 'turret', tier, h) : sim.buildCost(h.kind, 'turret', h), 'and it costs what the client counts as spent');
    }
  }
});

test('the Core Blessing is fired with, shown and announced; a Scrap drop falls in and is gold on the map', async () => {
  const { heroFireMult, CORE_BUFF, createGame } = await import('../public/sim.js');
  assert.equal(client.split('heroFireMult(h, latest)').length - 1, 2, 'the crosshair and our own gun both fire at the blessed rate');
  assert.ok(!client.includes('heroFireMult(h)'), 'and nowhere without the match');
  const s = createGame(7), h = s.heroes[0];
  s.teams[h.team].coreBuff = 1;
  assert.equal(heroFireMult(h, s), CORE_BUFF.rate, 'which is the sim\'s, given the match');
  assert.ok(client.includes('T.coreBuff > 0') && client.includes("el('b', 'buff',") && page.includes('  .buff {'), 'a gold badge in the player panel while our team is blessed');
  assert.ok(client.includes('coreBuff: s.teams[h.team].coreBuff > 0') && client.includes('sprint: mine && fresh(sprintAt)'), 'the hero is drawn blessed, and sprinting from the press');
  assert.match(client, /f\.kind === 'capture'\) say\([^\n]*coreBuff > 0 \? ': Core Blessing until dawn'/, 'the capture is announced with its Blessing');
  assert.ok(client.includes('art.wreck(X(w.x), Y(w.y) - fall, Boolean(w.drop), now)') && client.includes('dropBorn.set(w.id,'), 'a new drop falls in');
  assert.ok(client.includes("dot(w, w.drop ? 3 : 2, w.drop ? GOLD : '#a8744f')"), 'and is a larger gold dot on the map');
  assert.match(client, /scrapdrop: \{ n: \d+, [^}]*jolt: 0,/, 'its sparks do not jolt the camera');
  assert.ok(client.includes("f.kind === 'scrapdrop') later(() => boom('scrapdrop', f))"), 'thrown when it lands');
});

test('the field of view is a saved Low/Medium/High setting snapped to whole device pixels', () => {
  assert.ok(/<label class="slide">Field of view<b id="fovText" class="num"><\/b><input type="range" id="fov" min="0" max="2" step="1"><\/label>/.test(page), 'the three-stop slider in Settings');
  assert.match(client, /numbers: true, fov: 'medium' \}/, 'it starts at Medium');
  for (const label of ['Low', 'Medium', 'High']) assert.ok(client.includes(`label: '${label}'`), `missing ${label} preset`);
  assert.ok(client.includes('prefs.fov = fovOf(prefs.fov)') && client.includes('FOV_MODES'), 'saved values normalize to a preset');
  assert.ok(client.includes("$('fov').oninput") && client.includes("$('fovText').textContent = mode.label"), 'moving it is kept and labelled');
  const fit = client.slice(client.indexOf('function fit()'), client.indexOf('function wear('));
  assert.ok(fit.includes('const basePx = Math.max(1, Math.ceil(Math.max((innerWidth * dpr) / VIEW.w, (innerHeight * dpr) / VIEW.h)));'), 'whole device pixels per art pixel');
  assert.ok(fit.includes('zoom = px / dpr;'), 'every preset stays on whole device pixels');
  assert.ok(client.includes('const ox = Math.round(cam.x * PX) - Math.floor(W / 2) + jolt(), oy = Math.round(cam.y * PX) - Math.floor(H / 2) + jolt();'), 'camera rounding matches hero rounding on odd canvas dimensions');
});

test('leave match / main menu buttons send leave and handle left from the server', () => {
  const server = read('server.js');
  for (const id of ['leaveBtn', 'pauseLeaveBtn', 'endMenuBtn']) assert.ok(page.includes(`id="${id}"`), `index.html has no ${id}`);
  assert.ok(client.includes("send({ t: 'leave' })") && client.includes("m.t === 'left'") && server.includes("m.t === 'leave'"), 'leave order and left acknowledgement are wired');
});

test('a missed draft waits, and past the Relic cap a draft offers Mastery cards the sim knows', async () => {
  const { MASTERY_CHOICES } = await import('../public/sim.js'), { createSound } = await import('../public/sound.js');
  const look = client.match(/const MASTERY_LOOK = \{([^}]+)\}/)[1];
  for (const id of Object.keys(MASTERY_CHOICES)) assert.ok(look.includes(`${id}: [`), `no card look for the Mastery choice ${id}`);
  for (const [, icon, name] of look.matchAll(/\['(\w+)', '(\w+)'\]/g)) {
    assert.ok(createSound().names.includes(name), `sound.js has no sound called ${name}`);
    assert.ok(read('public/art.js').includes(`  ${icon}(s) {`), `art.js has no trophy icon called ${icon}`);
  }
  assert.ok(client.includes('MASTERY_CHOICES[id]') && page.includes('id="draftTitle"'), 'the cards and the tray title');
  assert.ok(client.includes("'Mastery Draft' : 'Dawn Relic Draft'") && client.includes('h?.pendingDrafts > 0'), 'the title names the kind and the queue');
  assert.ok(client.includes("`${kind} draft${queued ? ` (+${queued})` : ''}`"), 'the pill names them too');
  assert.ok(client.includes('$(\'rerollBtn\').hidden = Boolean(d.mastery)'), 'a Mastery draft has no reroll');
  assert.ok(client.includes('`${kind}:${d.choices}:${queued}`'), 'the next of two alike drafts still opens deaf to clicks');
  assert.ok(page.includes('Day 1 has none: the first comes after Night 1'), 'hero select says when the first draft comes');
});

test('an Anvil\'s lunge and a Cog\'s quicker build are predicted as the sim has them', () => {
  const anvil = client.slice(client.indexOf("if (h.kind === 'anvil') {"), client.indexOf("} else spells.cast({ kind, r: d.q.r ?? 22, ...at }, now);"));
  assert.ok(anvil.indexOf('vanguardLunge(latest, me, mx, my)') < anvil.indexOf("spells.cast({ kind: 'ring', r: d.q.r, x: me.x, y: me.y"), 'the Shockwave goes out from where the lunge ends');
  assert.ok(client.includes("(STRUCTS[type].buildTime ?? 0) * (h.kind === 'cog' ? 0.7 : 1)"), 'a Cog builds in 30% less time');
});

test('Goldrush, Ember Unity, a hero\'s tempo and haste, and a tempered structure are shown and heard', async () => {
  const { createSound } = await import('../public/sound.js'), art = read('public/art.js'), names = createSound().names;
  assert.match(client.match(/const FX_SOUND = \{([^}]+)\}/)[1], /goldrush: 'Goldrush', unity: 'Unity'/, 'both are heard');
  for (const name of ['Goldrush', 'Unity']) assert.ok(names.includes(name), `sound.js has no sound called ${name}`);
  assert.match(client, /goldrush: \{ n: \d+, [^}]*jolt: 0,/, 'a Goldrush does not jolt the camera');
  assert.match(client, /unity: \{ n: \d+, [^}]*jolt: 0,/, 'nor does an Ember Unity');
  assert.ok(client.includes("f.kind === 'goldrush' || f.kind === 'unity') later(() => boom(f.kind, f))"), 'their sparks are thrown');
  assert.ok(client.includes("f.kind === 'goldrush' && f.team === team) badge(") && client.includes("f.kind === 'unity' && f.team === team) badge('Ember Unity active!'"), 'and our own team is told');
  assert.ok(client.includes('T.goldrush > 0 && `Goldrush ${Math.ceil(T.goldrush)}s`') && client.includes('T.unity > 0 && `Unity ${Math.ceil(T.unity)}s`'), 'their timers in the player panel');
  assert.ok(page.includes('#relicBar em.gold { color: var(--gold); }'), 'in gold');
  assert.ok(client.includes('unity: s.teams[h.team].unity > 0, goldrush: s.teams[h.team].goldrush > 0, tempo: h.tempo > 0, haste: h.haste > 0'), 'the hero is drawn with all four');
  assert.ok(client.includes('if (st.temper > 0)') && client.includes('art.tempered(x, y, now)') && art.includes('tempered(x, y, t = 0)'), 'a tempered structure wears its rim');
});

test('the client, hud.js and theater.js build their pages without parsing markup or running strings', () => {
  for (const file of ['public/client.js', 'public/hud.js', 'public/theater.js', 'public/expedition-ui.js']) {
    const src = read(file);
    for (const banned of ['innerHTML', 'outerHTML', 'insertAdjacentHTML', 'eval(', 'new Function']) assert.ok(!src.includes(banned), `${file} uses ${banned}`);
  }
});

test('a move to another room starts the timeline and every predictor afresh', () => {
  const reset = client.slice(client.indexOf('function resetNet() {'), client.indexOf('function connect() {'));
  for (const fresh of ['timeline = createTimeline()', 'me = createPredictor()', 'gun = createGunPredictor()', 'builder = createBuildPredictor()', 'remover = createRemovePredictor()', 'spells = createFxPredictor()', 'trophySnap = null', 'dropBorn.clear()']) {
    assert.ok(reset.includes(fresh), `resetNet does ${fresh}`);
  }
  assert.ok(client.includes('const moved = (next) => {') && client.includes('    resetNet();'), 'moving room resets');
  for (const msg of ['roomJoined', 'leftRoom', 'kicked']) {
    const handler = client.slice(client.indexOf(`m.t === '${msg}'`), client.indexOf('} else if', client.indexOf(`m.t === '${msg}'`)));
    assert.ok(handler.includes('moved('), `${msg} moves us`);
  }
});

test('removals, a Cog\'s Sentry and a shot\'s tick are predicted or sent as net.js and the server expect', () => {
  assert.ok(client.includes('remover.order(seq, cx, cy, performance.now(), st)') && client.includes('remover.heard(m.s.structs, now, m.done[slot] ?? -1)'), 'a removal is hidden at once and brought back if refused');
  assert.ok(client.includes('builder.overlay(s.structs).filter((st) => !remover.hides(st))'), 'the drawn structures are the server\'s with ours added and ours removed');
  assert.ok(client.includes('builder.orderSentry(qSeq,'), 'a Sentry is drawn at once');
  assert.match(client, /send\(\{ t: 'input', .*aim: me\.aim, .*aimTick: timeline\.aimTick\(\)/, 'each aim goes out with the tick we were drawing');
  assert.ok(client.includes('hiddenFire.tick(ms, held, fireMult)'), 'a hidden tab still fires a held trigger');
});

test('the world is drawn with its map, zones, convoy, links, calls and the Solar Flare\'s weather', () => {
  assert.ok(client.includes('ground(mood, terrainMap)') && client.includes('generateMap(s.map, s.mapSeed)'), 'the map\'s terrain');
  for (const painter of ['art.grove(', 'art.hazard(', 'art.zone(', 'art.convoy(', 'art.conduit(', 'art.pingBeacon(', 'art.pingWheel(']) assert.ok(client.includes(painter), `draw calls ${painter}`);
  assert.ok(client.includes("art.weather(s.solar ? 'solar_flare' : s.eclipse, W, H, now)"), 'a Solar Flare day has its weather');
  assert.ok(client.includes('computeAdjacencies(s.structs)'), 'adjacency links from the sim\'s own rule');
});

test('the match insights, the trend chart, a blueprint\'s thumbnail and the map\'s air reach the page', () => {
  assert.ok(client.includes("import { buildMatchInsights } from './analytics.js'") && client.includes('insights = buildMatchInsights(s, report, slot), mvp = s.heroes[insights.mvp?.slot]') && client.includes('insights: { ...insights, awards:'), 'the end screen is given the insights, and its heading names their MVP');
  assert.ok(client.includes('if (prefs.shake) art.ambient(s.map, W, H, now)'), 'the map\'s air is drawn, and stilled with screen shake');
  assert.match(client, /createBlueprintUI\(\{[^]{0,400}?art: \(c\) => createArt\(c\.getContext\('2d'\)\)/, 'the blueprint cards get an art factory');
  assert.equal((client.match(/art: canvasArt/g) ?? []).length, 3, 'and so do the three timelines: the end screen\'s, an Expedition stage\'s and a mission\'s');
  for (const cls of ['.trend', '.bpThumb', '.insights', '.grade', '.award']) assert.ok(page.includes(cls), `the stylesheet paints ${cls}`);
});

test('a dropped line goes back to its room, typing is not playing, and the small review fixes hold', () => {
  assert.ok(client.includes('const was = room?.code;') && client.includes("send({ t: 'join', slot, key, match: matchId, playerName: playerName(), ...(matchRoom && { code: matchRoom, passcode: roomTried = roomPass }) });"), 'a reconnect names its match, its player and the room it fell out of, with its passcode');
  assert.ok(client.includes('roomTried = message.passcode;') && client.includes('roomTried = run.passcode;'), 'the War Table and the Expedition sheet leave a locked room\'s passcode for the way back');
  assert.ok(client.includes('const back = seated && !confirmed;') && client.includes('campAsked = back;'), 'a seat asked for and refused is not followed by another one in a different run');
  assert.ok(client.includes('if (campOutcome) showDebrief(campOutcome, campGains);'), 'an open debrief follows the host\'s crown');
  assert.ok(/if \(confirmed\) \{\s+\[matchId, matchRoom\] = \[m\.match, m\.info\?\.code\];/.test(client), 'the match to come back to, and its room, are those we hold a seat in, however often the line drops');
  for (const why of ['restarted', 'ended']) assert.match(client, new RegExp(`\\n  ${why}: '[^']+Pick a hero`), `a match that is gone (${why}) is explained, with what to do next`);
  assert.ok(client.includes("else if (slot < 0 && was && !room) send({ ...(spare?.room === was ? { t: 'join', slot: spare.slot, match: '' } : { t: 'joinRoom' }), code: was, key, passcode: roomTried = roomPass"), 'so does one who had not picked a seat, or waits in one for a draft');
  assert.ok(client.includes("roomPass = m.room.locked ? roomTried : ''") && (client.match(/roomPass = '';/g) ?? []).length === 2, 'the passcode is kept only while in a locked room');
  assert.ok(client.includes('if ((slot >= 0 || kept) && !confirmed) unseat();'), 'a room that will not have us back sends us to hero select');
  assert.ok(client.includes('if (slot >= 0 && !(stood && frozen)) killFeed.observe('), 'the kill feed reads our own running match only');
  assert.ok(client.includes("on?.tagName === 'INPUT' && !/^(checkbox|radio|range|button|submit)$/.test(on.type)"), 'keys typed into a field are the field\'s');
  assert.ok(client.includes('else myPicks = { ...myPicks, [i]: { kind, aspect } }') && client.includes('.filter(([i]) => !m.humans[i])'), 'a hero picked for the open match outlives its lobby messages');
  assert.ok(client.includes('if (!bpStamp) return false;'), 'a long press with nothing armed is left to touch.js as a build press');
  assert.ok(client.includes("const won = r.medal && r.medal !== 'none';"), 'no medal, no Medal sound');
  assert.ok(client.includes('!(gp.navX || gp.navY || gp.confirm)) return;'), 'an idle controller leaves the focus alone');
  assert.ok(client.includes('if (sig !== tutorialSig) tutorialUI.update(r);'), 'the tutorial panel is rewritten only when it changes');
  assert.ok(!client.includes('copyText'), 'hud.js does the copying and says how it went: the client does not copy a second time');
});

test('the music and sound follow the map, the danger and each boss, and world sounds are panned', () => {
  assert.ok(client.includes('panFromWorld(o.x, cam.x,'), 'stereo pan from where the sound is');
  assert.ok(client.includes('sound.biome(s?.map ?? null)') && client.includes('sound.intensity('), 'the map\'s bed and the stems');
  assert.ok(client.includes('`boss_${boss.type}`'), 'each boss its leitmotif');
  assert.ok(client.includes('sound.stinger(s.winner === team)'), 'a stinger at the end');
});

test('blueprints, the Replay Theater and scenarios are wired and counted for the trophies', () => {
  assert.ok(client.includes("e.code === 'KeyK'") && page.includes('Blueprints<span class="keyhint"> (K)</span>'), 'K opens the blueprint library');
  assert.ok(client.includes("trophies.recordExternal('blueprint_stamp')") && client.includes('bpQueue.enqueue(plan.orders)'), 'a stamp queues its pieces and counts');
  assert.ok(client.includes('createReplayPlayer(replay, { createGameFn: createGame, stepFn: step })'), 'a replay is played through the sim itself');
  assert.ok(client.includes("trophies.recordExternal('replay_watch')"), 'watching one counts');
  assert.ok(client.includes("trophies.recordExternal('scenario_medal', { medal: r.medal, golds:") && client.includes("trophies.recordExternal('loadout_save')") && client.includes('evaluateScenarioMedal(s.scenario, s)'), 'a medal counts');
  assert.ok(client.includes("latest.sandbox === true") && client.includes("send({ t: 'sandboxCmd', cmd })"), 'the sandbox drawer shows only for a sandbox and sends its commands');
  for (const ui of ['createRoomLobbyUI', 'createLeaderboardUI', 'createRosterUI', 'createBlueprintUI', 'createKillFeedUI', 'createSpectatorUI', 'createPostMatchUI', 'createProfileTransferUI', 'createReplayTheaterUI', 'createTutorialUI', 'createScenariosUI', 'createSandboxUI']) {
    assert.ok(client.includes(`${ui}({`), `the client builds ${ui}`);
  }
});

test('a controller and a thumb reach the new pieces: Sprint, the ping wheel, scores, blueprints and sheets', () => {
  for (const wired of ['if (gp.sprint) sprint()', 'if (gp.blueprint)', 'pad?.pingWheel', 'aimWheel(pad.pingVec.dx, pad.pingVec.dy)', 'pad?.scoreboard', 'menuStep(items']) assert.ok(client.includes(wired), `the controller: ${wired}`);
  for (const gesture of ['onPingStart:', 'onPingMove:', 'onPingEnd:', 'onBlueprintStamp:', 'onScoreboard:']) assert.ok(client.includes(gesture), `the touch layer: ${gesture}`);
});

test('quick help is written from every table the expansion added', () => {
  for (const table of ['ALL_HERO_IDS.map', 'HERO_ASPECTS[k]', 'Object.values(STRUCTS)', 'Object.values(RELICS)', 'Object.values(SYNERGIES)', 'BOSS_IDS.map', 'MAP_IDS.map', 'ECLIPSE_IDS.length', 'Object.values(SHRINES)', 'PINGS.map']) {
    assert.ok(client.includes(table), `showHelp reads ${table}`);
  }
});

test('the review fixes of the client wave hold: rooms, prediction, sight, drawing and the end screen', () => {
  const has = (text, why) => assert.ok(client.includes(text), why);
  // Rooms: only what changed goes to the server, so it can clear a Citadel; the browser is filled on connect; a guest's pick waits for the join; a kick names either kind of member.
  has("send({ t: 'roomConfig', mutators: patch })", 'a mutator change sends only the patch');
  assert.ok(!client.includes('...room?.mutators, ...patch'), 'not the whole set laid under it');
  has("ws.onopen = () => send({ t: 'listRooms' })", 'the room list is asked for on every connect');
  has('if (room && (room.host || slot === i || lobby?.seat === i)) send({ t: \'selectHero\'', 'only a host, or a member for their own seat, sends selectHero');
  has("Number.isInteger(target) ? { t: 'kick', slot: target } : { t: 'kick', targetId: target?.targetId }", 'a kick by slot or by member id');
  // A new room starts the tutorial panel and the adjacency links afresh.
  const reset = client.slice(client.indexOf('function resetNet()'), client.indexOf('function connect()'));
  for (const piece of ['tutorialProgress = {}', 'tutorialShut = false', "linkMemo = { key: '', list: [] }"]) assert.ok(reset.includes(piece), `resetNet: ${piece}`);
  has('const k = `${s.mapSeed}:${s.sv}:${s.structs.length}`', 'the links are keyed by the map too');
  // Our own steps: the frame's dt for Glacier ice, and a root holds us as a stun does.
  has('moveHero(latest, me, mx * v, my * v, dt)', 'the prediction walks with dt');
  has('h.stun > 0 || h.root > 0 ? 0', 'a root stops the predicted walk');
  // Abilities and shots: a Machinist's Sentry, Prism's blink (held by a root), pierce counts and bounces.
  assert.ok(!client.includes("h.kind === 'cog' && h.aspect !== 1"), "a Machinist's Sentry is predicted too");
  has("prism: 'blink'", "Prism's Q is drawn at once");
  has("MOVING_Q.has(h.kind) && h.root > 0", 'a rooted hero predicts no moving Q');
  has('blink(latest, me, mx, my, d.q.dist)', "Prism's blink moves the predicted hero");
  has('(sh.pierce || 0) + (canPierce ? 1 : 0)', 'a rail pierces as many as the gun says');
  has("(sh.bounces || 0) + (ricochet ? 1 : 0)", 'a chakram bounces');
  // Scavenging, Auto-fire and the boss bar.
  has('scavRange(h) ** 2', "auto-scavenge reaches as far as the sim's own scavRange");
  assert.ok(!/\bSCAV_RANGE\b/.test(client), 'no fixed reach left');
  const target = client.slice(client.indexOf('function targetInRange('), client.indexOf('function sendInput('));
  assert.ok(target.indexOf('s.pvp === false') > 0 && target.indexOf('s.pvp === false') < target.indexOf('s.structs.some'), 'Auto-fire ignores rival structures and Embers with PvP off');
  has('ENEMIES[e.type]?.boss && !e.mini', "a Twin Moon's mini-Colossi do not take the boss bar");
  assert.ok(!/const enemyShieldMax = /.test(client), "the sim's own enemyShieldMax, not a copy");
  // Sight: the sim's own visible(), only while we play.
  has('visible(s, eye, o, r)', "rivals are hidden by the sim's own sight test");
  has('ECLIPSES.phantom_fog.minimap', "the Fog's minimap radius");
  has("if (!own || own.out || theater || s.phase === 'over') return null", 'spectating, a replay and the end screen see everything');
  // Structures: the clock for the moving pieces, and a Jump Pad flat on the ground.
  has("FLAT_STRUCTS = new Set(['spikes', 'jumppad'])", 'a Jump Pad is drawn flat');
  has('art[st.type](st, x, y, now)', 'every structure painter is given the clock');
  // The end screen: the hero's id for the share line, and one chart, not two.
  has('hero: latest.heroes[slot]?.kind', 'the share summary is given the hero id formatShareSummary reads');
  has("$('endBreakdown').hidden = true", 'the old chart steps aside for the Overview');
});

test('the kill feed clears the stacked corner, and a name is as long as the server keeps', () => {
  const narrow = page.match(/@media \(max-width: 1292px\) \{[^\n]*#killFeed \{ top: (\d+)px; \}/);
  assert.ok(narrow, 'under 1292px the kill feed is moved down');
  assert.ok(Number(narrow[1]) >= 120, 'below the three stacked corner buttons');
  assert.ok(narrow[0].includes('body:not(.touch) #hud:not([hidden]) ~ #killFeed'), 'only in a match, and not on touch, where the corner stays a row');
  assert.ok(page.includes('id="playerName" type="text" maxlength="24"'), 'the name box takes the 24 letters the server keeps');
});

test('in a mission the kill feed is on the left, clear of the mission strip on the right', () => {
  assert.ok(page.includes('body:not(.touch) #hud:not([hidden]) ~ #campaignHud:not([hidden]) ~ #killFeed { left: var(--s8); right: auto; top: 196px; }'), 'under the squad');
  const [hud, strip, feed] = ['<div id="hud"', '<div id="campaignHud"', '<div id="killFeed"'].map((tag) => page.indexOf(tag));
  assert.ok(hud > 0 && hud < strip && strip < feed, 'the rule reads the page in this order');
  assert.match(page, /\.mate \{[^}]*white-space: nowrap;/, 'Bramble at R 100% stays on one line, so the squad panel does not grow down onto the feed');
});

test('on a touch screen the mission strip leaves the build bar clear: goals under it, the kill feed and speech on the left', () => {
  assert.ok(page.includes('body.touch #campaignHud { top: 232px; transform: none; }'), 'under the build bar, which is at the top right on touch');
  assert.ok(page.includes('body.touch .campComms { position: fixed; left: var(--s8); top: 184px; width: 216px; }'), 'who is speaking has the free left side, clear of the bar a story scene draws over the top');
  assert.ok(page.includes('body.touch #killFeed { left: var(--s8); right: auto; top: 64px; }'), 'six lines of the feed end above it, and in every other match too it is off the build bar');
  assert.ok(page.includes('#campaignHud:not([hidden]) ~ #killFeed .killFeed, #sandboxDrawer:not([hidden]) ~ #killFeed .killFeed, body.touch .killFeed { justify-items: start; text-align: left; }'), 'its lines start at the left edge');
  const short = page.slice(page.indexOf('@media (max-height: 520px) {'));
  assert.ok(short.slice(0, 1200).includes('.campHud .campObj.optional { display: none; }'), 'a phone on its side has no room for the bonus goals');
});

test('a story scene has the screen: the match\'s panels go while it plays, and a trophy toast stays over its bars', () => {
  assert.ok(client.includes("document.body.classList.toggle('scene', Boolean(mission?.cutscene));"), 'the page knows when a scene plays, and when it is over');
  assert.match(page, /body\.scene :is\(#hud, #corner, #campaignHud, #killFeed\) \{ visibility: hidden; \}/);
  const over = Number(page.match(/body\.scene #achToast \{ z-index: (\d+); \}/)?.[1]), bars = Number(CUTSCENE_CSS.match(/z-index: (\d+)/)[1]);
  assert.ok(over > bars, 'the toast is over the bars');
});

test('on a touch screen a trophy toast comes in under the build bar, on a tablet and on a phone', () => {
  const short = page.indexOf('@media (max-height: 520px) {'), tablet = page.indexOf('body.touch #achToast { top: 232px; }'), phone = page.indexOf('body.touch #achToast { top: 140px; }');
  assert.ok(tablet > 0 && tablet < short && short < phone, 'the short screen has the last word');
});

test('in a mission a trophy toast comes in on the left, off the goals, and is not seen as it changes sides', () => {
  const rule = page.match(/#campaignHud:not\(\[hidden\]\) ~ #achToast \{ ([^}]*) \}/)?.[1] ?? '';
  for (const part of ['left: var(--s8);', 'right: auto;', 'top: auto;', 'bottom: ']) assert.ok(rule.includes(part), part);
  assert.ok(page.includes('#campaignHud:not([hidden]) ~ #achToast:not(.show) { transform: translateX(calc(-100% - 24px)); }'), 'it waits off the left edge');
  assert.ok(page.indexOf('<div id="campaignHud"') < page.indexOf('<div id="achToast"'), 'the strip stands before it in the page, as the rule needs');
  assert.match(page, /#achToast \{[^}]*opacity: 0;[^}]*transition: transform 0\.3s, opacity 0\.3s; \}/, 'away it is clear, so its way from one side to the other as a mission begins or ends is not seen');
  assert.match(page, /#achToast\.show \{ transform: none; opacity: 1; \}/);
  assert.ok(page.includes('body:not(.scene) #campaignHud:not([hidden]) ~ #achToast { bottom: 66px; }'), 'a small phone\'s low place is not used in a scene, whose bottom bar is there');
});

test('back after a dropped line, the answer that we already hold a seat does not throw us out of the mission', () => {
  const seated = client.indexOf("m.t === 'denied' && m.why === 'seated'"), thrownOut = client.indexOf("} else if (m.t === 'denied') {");
  assert.ok(seated > 0 && seated < thrownOut, 'read before the refusals that lead to hero select');
});

test('lore fragments are drawn, heard and mapped, and the Codex reads the Chronicles the store keeps', async () => {
  const { LORE_FRAGMENT_DEF } = await import('../public/sim.js');
  const { LORE_CATEGORIES } = await import('../public/achievements.js');
  assert.ok(LORE_FRAGMENT_DEF && LORE_CATEGORIES.length > 0, 'the sim and the store export what the client reads');
  const draw = client.slice(client.indexOf('function draw('), client.indexOf('function draw(') + 40000);
  assert.ok(draw.includes('s.lore ?? []') && draw.includes('art.lore(p, X(p.x), Y(p.y), now)'), 'draw paints each fragment in view');
  const minimap = client.slice(client.indexOf('function minimap()'), client.indexOf('function minimap()') + 2000);
  assert.ok(minimap.includes('for (const p of s.lore ?? []) dot('), 'the minimap marks each fragment');
  assert.ok(client.includes("lore: 'Lore'") && /\blore: \{[^}]*jolt: 0[^}]*\}/.test(client), 'a fragment taken has its sound and its sparks, with no jolt');
  assert.ok(client.includes("boom('lore', f)") && client.includes("popText(f.x, f.y - 44, 'LORE', GOLD, true, 1000)"), 'hear() throws the sparks, and calls out our own pickup');
  const gated = client.slice(client.indexOf('if (slot >= 0 && confirmed)'), client.indexOf('hear(m.s);'));
  assert.ok(gated.includes('showLore()') && client.split('trophies.consumeLore()').length === 2, 'discoveries are read once, for a confirmed seat');
  const codex = client.slice(client.indexOf('function showCodex('), client.indexOf("$('achBtn').onclick"));
  for (const piece of ['codexView', 'LORE_CATEGORIES.map', 'LORE_CATEGORY_LABELS[id]', 't.loreCount', 't.loreTotal', "'loreGrid'", 'loreCard', "'loreBody'"]) assert.ok(codex.includes(piece), `showCodex has ${piece}`);
  const help = client.slice(client.indexOf('function showHelp('), client.indexOf("$('helpOpen').onclick"));
  assert.ok(help.includes('LORE_FRAGMENT_DEF.spawnDelay') && help.includes('LORE_FRAGMENT_DEF.ttl'), 'quick help is written from LORE_FRAGMENT_DEF');
  assert.match(client, /^import \{[^}]*\bLORE_FRAGMENT_DEF\b[^}]*\} from '\.\/sim\.js';/m, 'and imports it: without it the help sheet throws');
  const css = page.slice(page.indexOf('<style>'), page.indexOf('</style>'));
  for (const rule of ['.loreGrid {', '.loreCard {', '.loreCard.done', '.loreCard.secret', '.loreBody {']) assert.ok(css.includes(rule), `index.html styles ${rule}`);
  assert.ok(page.includes('Trophies 0/124'), 'the trophy button counts all 124');
});

test('icons, manifest, social metadata, banners and splash art exist with declared sizes', () => {
  const pngDims = (buf) => {
    assert.deepEqual([...buf.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10], 'PNG signature');
    return `${buf.readUInt32BE(16)}x${buf.readUInt32BE(20)}`;
  };
  const assetPath = (urlPath) => new URL(`../public${urlPath}`, import.meta.url);
  for (const token of ['manifest.webmanifest', 'favicon.ico', 'favicon.svg', 'apple-touch-icon.png', 'og:image', 'twitter:image', 'art-desktop-banner.webp', 'art-mobile-banner.webp', 'art-mobile-splash.webp']) {
    assert.ok(page.includes(token), `index.html references ${token}`);
  }
  const refs = new Set([...page.matchAll(/(?:href|src|srcset|content)="(\/(?:assets\/[\w-]+\.(?:png|webp|svg|ico)|favicon\.(?:ico|svg)|apple-touch-icon\.png|manifest\.webmanifest))"/g)].map((m) => m[1]));
  assert.ok(refs.size >= 10, 'found icon and art references in index.html');
  for (const ref of refs) assert.ok(existsSync(assetPath(ref)), `missing referenced asset public${ref}`);

  const manifest = JSON.parse(read('public/manifest.webmanifest'));
  assert.ok(manifest.icons.some((i) => i.purpose === 'any') && manifest.icons.some((i) => i.purpose === 'maskable'), 'manifest has any and maskable icons');
  assert.ok(manifest.screenshots.some((s) => s.form_factor === 'wide') && manifest.screenshots.some((s) => s.form_factor === 'narrow'), 'manifest has wide and narrow screenshots');
  for (const item of [...manifest.icons, ...manifest.screenshots]) {
    const file = assetPath(item.src);
    assert.ok(existsSync(file), `manifest asset missing: ${item.src}`);
    assert.equal(pngDims(readFileSync(file)), item.sizes, `${item.src} dimensions match manifest`);
  }

  const ico = readFileSync(assetPath('/favicon.ico'));
  assert.equal(ico.readUInt16LE(0), 0, 'ICO reserved');
  assert.equal(ico.readUInt16LE(2), 1, 'ICO type');
  assert.equal(ico.readUInt16LE(4), 3, 'ICO has 3 entries');
  const icoSizes = [];
  for (let i = 0; i < 3; i++) {
    const base = 6 + i * 16, size = ico.readUInt32LE(base + 8), offset = ico.readUInt32LE(base + 12);
    icoSizes.push(pngDims(ico.subarray(offset, offset + size)));
  }
  assert.deepEqual(icoSizes, ['16x16', '32x32', '48x48'], 'favicon.ico holds 16, 32 and 48 PNGs');
  assert.ok(client.includes("meta[name=\"theme-color\"]"), 'wear() updates theme-color meta');
});

test('the campaign wiring: packs before the auto-join, the next mission from the save, and a refusal in words', () => {
  const join = client.slice(client.indexOf('room?.campaign && slot < 0 && m.running'), client.indexOf("m.t === 'joined'"));
  assert.match(join, /campAsked = true;\s+campaignPacks\(\)\.then\([\s\S]*ws\.readyState !== 1[\s\S]*slot >= 0\) return;[\s\S]*t: 'join'/);
  assert.match(client, /campaignStore\.launch\(nextMissionId\(campOutcome\?\.missionId\), \{ maxPlayers: room\.maxPlayers \}\)/);
  const denials = /const LAUNCH_DENIALS = \[(.*?)\]/.exec(client)[1].match(/\w+/g);
  assert.ok(denials.includes('rooms'));
  for (const why of denials) assert.ok(Object.hasOwn(CAMPAIGN_NOTES, why), `no words for ${why}`);
});

test('the Thaw\'s three structures are on the build bar, on 9, 0 and -, and in the help text', async () => {
  const { STRUCTS } = await import('../public/sim.js');
  const labels = [...page.matchAll(/data-type="(\w+)"><span>\w+<\/span><kbd>(.)<\/kbd>/g)].map((m) => [m[1], m[2]]);
  const [keys, codes] = new Function(`${client.match(/const BUILD_KEYS = [^\n]+/)[0]}\nreturn [BUILD_KEYS, BUILD_CODES];`)();
  assert.deepEqual(labels, Object.keys(STRUCTS).map((type, k) => [type, keys[k]]), 'each button wears the key that picks it, in the order of STRUCTS');
  assert.deepEqual(codes.slice(-3), ['Digit9', 'Digit0', 'Minus']);
  assert.ok(client.includes('Object.keys(STRUCTS)[BUILD_CODES.indexOf(e.code)]'), 'and the key handler reads that list');
  for (const type of Object.keys(STRUCTS)) assert.ok(page.includes(`.bpCell-${type} {`), `no blueprint colour for ${type}`);
  assert.ok(client.includes(`limit: 'Max ${STRUCTS.lamp.maxPerTeam} Hearth Lamps per team'`), 'the hint says why a fourth Lamp is refused');
  for (const id of ['controls', 'touchtip']) assert.match(page.slice(page.indexOf(`id="${id}"`)), /^[\s\S]{0,1800}Arc[\s\S]{0,40}Lamp[\s\S]{0,40}Press/, `#${id} names all three`);
});

test('the Thaw\'s maps, bosses, effects and Trio Resonances reach the screen', async () => {
  const { BOSS_IDS } = await import('../public/sim.js');
  for (const call of ["s.map === 'marches' && s.tideLevel > 0) art.tideOverlay(terrainMap, s.tideLevel, now)", "s.map === 'barge') art.conveyorOverlay(terrainMap, now)", "s.map === 'hearthvein') art.crystalOverlay(terrainMap, now)"]) {
    const at = client.indexOf(call);
    assert.ok(at > client.indexOf('ctx.drawImage(ground(mood, terrainMap)') && at < client.indexOf('const standing = []'), `${call} is drawn over the ground and under everything that stands`);
  }
  const wind = client.match(/const WINDUP = \{([^\n]+)\};/)[1];
  assert.ok(BOSS_IDS.includes('chorus') && wind.includes('chorus: [null,') && wind.includes("hollow_star: ['beam', 0"), 'the Chorus has no countdown on the wire; the Hollow Star charges a beam');
  assert.ok(client.includes('trioOf(h).active.map(trioBadge)') && client.includes('trioCrestIcon(id)') && page.includes('canvas.trioCrest'), 'the crest is on the Relic bar');
  const sounds = client.match(/const FX_SOUND = \{([^}]+)\}/)[1];
  const kinds = [...read('public/sim.js').matchAll(/addFx\(s, '(\w+)'/g)].map((m) => m[1]);
  for (const kind of kinds) assert.ok(new RegExp(`\\b${kind}: '`).test(sounds) || ['fall', 'brood'].includes(kind), `the ${kind} effect makes no sound`);
});

test('a Bastion Resonance\'s third tier and a Tide Resonance\'s Q are predicted as the sim has them', async () => {
  const { classicKit } = await import('../public/campaign.js');
  const sim = await import('../public/sim.js');
  const line = client.match(/const full = ([^;]+);/)[1], full = new Function('nextTier', 'hp', 'h', 'trioOf', `return ${line};`);
  const relics = Object.keys(sim.RELICS).filter((id) => sim.computeTrioResonances([id]).counts.bastion && id !== 'fortifier').slice(0, 3);
  const s = sim.createGame(7), h = s.heroes[0], near = [-3, -2, -1, 0, 1, 2, 3];
  Object.assign(h, { relics, empowered: [] });
  assert.deepEqual(sim.computeTrioResonances(h).active, ['bastion']);
  s.teams[0].scrap = 999;
  const [cx, cy] = near.flatMap((j) => near.map((i) => [sim.cellOf(h.x) + i, sim.cellOf(h.y) + j])).find(([x, y]) => sim.canBuild(s, 0, 'turret', x, y) === null);
  for (const [tier, mult] of [[1, 1], [2, sim.TIER2], [3, sim.TIER3]]) {
    sim.step(s, [{ build: { type: 'turret', cx, cy } }], 1 / 60);
    const st = sim.structAt(s, cx, cy);
    st.wait = 0;
    assert.equal(full(tier, sim.STRUCTS.turret.hp * mult, h, sim.computeTrioResonances), st.max, `tier ${tier}`);
  }
  assert.ok(client.includes("relicMult(h, 'overcharge', 0.82) * (trioOf(h).effects.qHasteMult ?? 1)"));
  // A mission of Book I has no Resonances, for the sim or for what we predict of it.
  const trioOf = (latest) => new Function('computeTrioResonances', 'classicKit', 'latest', `return ${client.match(/const trioOf = (.+?);/)[1]};`)(sim.computeTrioResonances, classicKit, latest)(h);
  assert.deepEqual(trioOf(s).active, ['bastion']);
  assert.deepEqual(trioOf({ campaign: { canonLock: true, missionId: 'c01_landfall' } }).active, []);
});

test('a Shockwave and a Surge are drawn in the shape the sim hits: an Aspect\'s own lunge, cone and width', async () => {
  const sim = await import('../public/sim.js'), { createPredictor } = await import('../public/net.js');
  const src = client.match(/function shaped\(f, s\) \{\r?\n[\s\S]+?\r?\n\}/)[0], shaped = new Function('heroDef', `${src}\nreturn shaped;`)(sim.heroDef);
  const readies = client.match(/Object\.assign\(me, \{ team: h\.team[^\n]+?\}\);/)[0];
  for (const [kind, aspect] of [['anvil', 0], ['anvil', 1], ['anvil', 2], ['loom', 0], ['loom', 1]]) {
    const s = sim.createGame(7), h = s.heroes[0];
    Object.assign(h, { kind, aspect, x: 1500, y: 1500, aim: 0, qCd: 0 });
    const me = createPredictor(), from = h.x;
    me.place(h); // the very first frame: follow has not walked it yet
    if (kind === 'anvil') { new Function('me', 'h', readies)(me, h); sim.vanguardLunge(s, me, 0, 0); }
    const foes = [0, 0.5, 0.7, 0.9, 1.1, 3].map((a) => [a, sim.spawnEnemy(s, 'breaker', 1, from + (me.x - from) + Math.cos(a) * 120, 1500 + Math.sin(a) * 120) ?? s.enemies.at(-1)]);
    for (const [a, e] of foes) Object.assign(e, { x: me.x + Math.cos(a) * 120, y: 1500 + Math.sin(a) * 120, stun: 5, hp: 260 });
    sim.step(s, s.heroes.map((o) => ({ mx: 0, my: 0, aim: 0, q: o === h })), 1 / 60);
    assert.ok(Math.abs(me.x - h.x) < 0.01, `${kind} ${aspect}: predicted at ${me.x}, the sim says ${h.x}`);
    const shot = JSON.parse(sim.snapshot(s)), f = shaped(shot.fx.find((o) => o.owner === 0), shot);
    for (const [a, e] of foes) assert.equal(e.hp < 260, f.cone === undefined || a <= f.cone / 2, `${kind} ${aspect}: at ${a} rad, drawn ${f.cone} wide`);
  }
});

test('a Solar Flare is told on its day, and is over at dusk', () => {
  const nightEclipse = new Function(`return ${client.match(/const nightEclipse = (.+?);\r?\n/)[1]};`)();
  assert.equal(nightEclipse({ phase: 'night', eclipse: 'solar_flare' }), null);
  assert.equal(nightEclipse({ phase: 'night', eclipse: 'iron_tide' }), 'iron_tide');
  assert.equal(nightEclipse({ phase: 'day', eclipse: null }), null);
});

test('the night an Ember fell in does not count as held, for any viewer', async () => {
  const sim = await import('../public/sim.js'), { createExpedition, stagePlan, STAGE_NIGHTS } = await import('../public/expedition.js');
  const { nightsHeld: held } = await import('../public/telemetry.js');
  const over = (wave, opts, end) => { // the nights each team's player reads, from the snapshot of a match played to its end by the sim
    const g = sim.createGame(7, opts);
    for (const T of g.teams.slice(1)) T.ember.hp = 0;
    sim.step(g, []);
    for (let n = 0; n < wave; n++) { sim.startDay(g); sim.startNight(g); }
    end(g);
    sim.step(g, []);
    assert.equal(g.phase, 'over');
    const shot = JSON.parse(sim.snapshot(g));
    return [0, 1, 2].map(() => held(shot));
  };
  const falls = (g) => { g.teams[0].ember.hp = 0; }, atDawn = (g) => { Object.assign(g, { spawn: [], enemies: [] }); };
  assert.deepEqual(over(5, { endless: true }, falls), [4, 4, 4], 'the last Ember wins an endless match, and still did not hold its last night');
  assert.deepEqual(over(1, { endless: true }, falls), [0, 0, 0]);
  assert.deepEqual(over(5, { endless: true }, (g) => { sim.startDay(g); falls(g); }), [5, 5, 5], 'lost by day: every night so far was held');
  assert.equal(over(STAGE_NIGHTS, stagePlan(createExpedition({ seed: 5 })).opts, atDawn)[0], STAGE_NIGHTS, 'an Expedition stage is won at dawn, in the tick that ends its last night');
});

test('the day\'s banner says raid only where a rival can be raided', async () => {
  const { createGame } = await import('../public/sim.js'), { getMission } = await import('../public/campaign.js');
  const [, absent, canRaid] = client.match(/const absent = (.+);\r?\n[^]+?const canRaid = (.+);\r?\n/);
  const raid = new Function('getMission', `const absent = ${absent}; return ${canRaid};`)(getMission), s = createGame(3);
  assert.equal(raid(s, 0), true);
  assert.equal(raid({ ...s, pvp: false }, 0), false);
  assert.equal(raid({ ...s, citadel: true }, 0), false);
  assert.equal(raid({ ...s, campaign: { team: 0, missionId: 'p2_first_night' } }, 0), false, 'a mission of our team alone');
  assert.equal(raid({ ...s, campaign: { team: 2, missionId: 'c03_the_mantle' } }, 2), true, 'one with a rival');
  for (const T of s.teams.slice(1)) T.alive = false;
  assert.equal(raid(s, 0), false, 'the last Ember of an endless match');
});

test('on touch a Q is drawn down the aim that goes out with it', () => {
  const at = client.indexOf('function sendInput('), source = client.slice(at, client.indexOf('\n/**', at));
  const order = (auto, move) => { // the aim the cast was drawn with, and the one sent
    const me = { aim: 0, known: false, sent() {} }, seen = [];
    const names = { slot: 0, paused: false, theater: null, latest: { heroes: [{}] }, moveVec: () => move, cast: () => seen.push(me.aim), me, seq: 0, prefs: {}, targetInRange: () => false,
      mouse: {}, pad: null, buildType: null, wheel: null, keys: new Set(), $: () => ({}), nearWreck: () => false, touch: { used: true }, botInput: () => auto, firing: false, ws: { readyState: 1 },
      send: (m) => seen.push(m.aim), timeline: { aimTick: () => 0 } };
    new Function(...Object.keys(names), `${source}; sendInput({ q: true });`)(...Object.values(names));
    return seen;
  };
  assert.deepEqual(order({ fire: true, aim: -1.5 }, [0, 0]), [-1.5, -1.5], 'its target');
  assert.deepEqual(order({ fire: false }, [0, 1]), [Math.PI / 2, Math.PI / 2], 'the way it walks');
});

test('a predicted Ricochet looks for its next target as far as the sim does, empowered too', async () => {
  const S = await import('../public/sim.js');
  const range = new Function('sh', 'def', 'h', 'RELICS', 'isEmpowered', `return ${client.match(/const range = (sh\.bounces > .+?);\r?\n/)[1]};`);
  const bounces = (empowered, gap) => { // does a real shot go on from its first target to one this far behind it?
    const g = S.createGame(7), [h, first, second] = [g.heroes[1], g.heroes[6], g.heroes[11]];
    Object.assign(h, { x: 1500, y: 1500, relics: ['ricochet'], empowered: empowered ? ['ricochet'] : [] });
    g.heroes.forEach((o, i) => o !== h && Object.assign(o, { x: 300, y: 300 + i * 30 }));
    Object.assign(first, { x: 1560, y: 1500, hp: 5000, max: 5000 });
    Object.assign(second, { x: 1560 + gap, y: 1500, hp: 5000, max: 5000 });
    S.step(g, g.heroes.map((o) => ({ mx: 0, my: 0, aim: 0, fire: o === h })), 1 / 60);
    for (let n = 0; n < 60 && g.shots[0]?.ricochet; n++) S.step(g, [], 1 / 60);
    return Boolean(g.shots[0] && !g.shots[0].ricochet);
  };
  for (const empowered of [false, true]) {
    const r = range({ bounces: 0 }, {}, { empowered: empowered ? ['ricochet'] : [], relics: ['ricochet'] }, S.RELICS, S.isEmpowered);
    assert.equal(bounces(empowered, r - 30), true, `empowered ${empowered}: a foe inside ${r}`);
    assert.equal(bounces(empowered, r + 30), false, `empowered ${empowered}: a foe past ${r}`);
  }
});
