// Emberhold browser client: sends this player's input and draws the snapshots the server
// sends back. No rules live here: canBuild, moveHero and shotHit are the sim's own, imported
// to colour the build ghost and to predict this player's own steps, shots and builds.
import { WORLD, CELL, TEAMS, HEROES, HERO_IDS, STRUCTS, ENEMIES, EMBER_R, HERO_R, BUILD_RANGE, NO_BUILD_NEAR_RIVAL, SCAV_RANGE, SCAV_TIME, canBuild, buildCost, structAt, TIER2, ECLIPSES, CORE_DEF, coreContestants, ashShield, moveHero, dash, shotHit, heroFireMult, heroSpeed, canCast, inArena, ARENA, POWERUPS, TEAM_SIZE, teamOf } from './sim.js';
import { interpolate } from './interp.js';
import { createTimeline, createPredictor, createGunPredictor, createBuildPredictor, createFxPredictor, createUnpacker } from './net.js';
import { PX, TILE, MOODS, GOLD, ALARM, PIPS, setPalette, ground, heroSprite, achievementIcon, createArt } from './art.js';
import { createSound } from './sound.js';
import { createTouch } from './touch.js';
import { botInput, nextPiece } from './bots.js';
import { ACHIEVEMENT_CATEGORIES, CATEGORY_LABELS, createAchievementStore, selectedTitle } from './achievements.js';

const $ = (id) => document.getElementById(id);
const el = (tag, cls = '', text = '') => Object.assign(document.createElement(tag), { className: cls, textContent: text });
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const canvas = $('game'), ctx = canvas.getContext('2d'), art = createArt(ctx), sound = createSound();
const shadeCanvas = document.createElement('canvas'), shade = shadeCanvas.getContext('2d');
const mini = $('minimap').getContext('2d');
const trophies = createAchievementStore(); // this player's achievements, kept in this browser (see the trophies section)

const VIEW = { w: 704, h: 440 }; // the most art pixels any screen shows, so a big monitor is no advantage
const FX_SOUND = { ring: 'Shockwave', dash: 'Dash', heal: 'Mend', down: 'Hero down', scrap: 'Scavenge', ult: 'Ultimate', pop: 'Hit', blast: 'Hit', power: 'Power-up', capture: 'Power-up', fix: 'Build' };
const WHY = {
  down: 'You are down', range: 'Too far away', occupied: 'Occupied', ember: 'Too close to an Ember',
  rival: 'Too close to a rival Ember', unit: 'Something is standing there', scrap: 'Not enough Scrap', bounds: 'Out over the water',
};
// A call to the bots on our team: the key that makes it, and what the badge says while it stands.
const CALL_KEYS = { KeyZ: 'defend', KeyX: 'core', KeyC: 'raid' };
const CALLS = { defend: 'Bots called home to defend', core: 'Bots called to the Core', raid: 'Bots called to raid' };

let ws, slot = -1, lobby = null, latest = null, humans = [], seq = 0, timeline = createTimeline();
const key = crypto.getRandomValues(new Uint32Array(4)).join('-'); // proves a reconnecting player is the one who held the seat
const snaps = []; // recent snapshots, each with the server time (ms) it shows
const cam = { x: WORLD.w / 2, y: WORLD.h / 2, scale: 1 };
let watch = -1; // once our Ember is lost: the hero slot the camera follows, 100 + team for that team's Ember, or -1 to fly free
const me = createPredictor(); // this player's hero, predicted locally
const gun = createGunPredictor(), builder = createBuildPredictor(); // and its shots and the structures it orders
let firing = false; // is the trigger held (and the line up): our gun fires while it is
const spells = createFxPredictor(); // the bursts of our own Q and R
let qAt = -1e9, rAt = -1e9, qSeq = 0, rSeq = 0; // when we last showed our own Q and R ahead of the server (ms), and the inputs that carried them
const fresh = (at) => performance.now() - at < 1000; // still waiting for the server's word on it (a second at most, if the line has died)
const keys = new Set();
const mouse = { x: innerWidth / 2, y: innerHeight / 2, wx: 0, wy: 0, left: false, right: false };
const seen = { phase: '', wave: -1, alive: [true, true, true], core: false };
let buildType = null, ghostWhy = null, lastOrder = '', dark = 0, lastFrame = performance.now(), zoom = 2, mood = -1, bannerUntil = 0;
const heard = { id: 0, phase: '', hp: 0, hitAt: 0, aegis: [] }, strides = new Map();
// The big moments throw sparks and jolt the camera. Both are for show only: they live here, not in the match.
// n sparks start `spread` world units out from the point (lifted `lift`), fly at up to `speed`, rise at `up` and last `life` s;
// `size` is their width in art pixels and `jolt` how far the camera is knocked when it happens mid-screen.
const BOOM = {
  fall: { n: 110, speed: 600, life: 1.6, jolt: 8, size: 3, spread: 12, lift: 20, up: 70, cols: ['#ffffff', '#55505a'] }, // an Ember goes out; its team's colour is added
  colossus: { n: 70, speed: 400, life: 1.2, jolt: 5, size: 3, spread: 24, lift: 0, up: 50, cols: ['#e58cff', '#b79cff', '#ffffff'] },
  slam: { n: 16, speed: 220, life: 0.6, jolt: 2.5, size: 2, spread: 50, lift: 0, up: 0, cols: ['#e58cff', '#d9cdb8'] },
  down: { n: 12, speed: 160, life: 0.6, jolt: 0, size: 2, spread: 0, lift: 14, up: 30, cols: ['#ff6b6b', '#ffffff'] },
  aegis: { n: 14, speed: 30, life: 0.9, jolt: 1.5, size: 2, spread: 44, lift: 20, up: 90, cols: ['#bfe9ff', '#ffffff'] }, // motes shed by the ring Aegis draws round a hero
};
const sparks = [];
let shake = 0;
let alarmUntil = 0; // our Ember was hurt a moment ago: until this time (ms), mark its bar and point the way home if it is off screen

// ---------------------------------------------------------------- connection

const send = (m) => ws.readyState === 1 && ws.send(JSON.stringify(m));

function connect() {
  ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}`);
  timeline = createTimeline(); // a new connection may be a new server, with its clock back at zero
  snaps.length = 0;
  let seated = false, confirmed = false;
  ws.onclose = (ev) => {
    confirmed = false;
    trophySnap = null;
    localPinged = false;
    $('offline').textContent = ev.code === 1013 ? 'The server is full. Trying again…' : 'Connection lost. Reconnecting…';
    $('offline').hidden = false;
    setTimeout(connect, 1500);
  };
  ws.binaryType = 'arraybuffer';
  const feed = createUnpacker((m) => {
    if (m.t === 'state') {
      latest = m.s;
      humans = m.humans;
      const at = (m.n * 1000) / 60;
      timeline.arrive(at, performance.now());
      snaps.push({ at, s: m.s });
      if (snaps.length > 30) snaps.shift();
      if (slot >= 0 && m.s.heroes[slot].alive) me.heard(m.acks[slot], m.s.heroes[slot]);
      if (slot >= 0) gun.heard(m.s.shots, slot, m.s.nextId - 1, performance.now()); // not while watching: Turret and AI shots have owner -1
      builder.heard(m.s.structs, performance.now(), m.done[slot] ?? -1); // done: the last of our inputs whose orders the server has tried
      if (m.acks[slot] >= qSeq) qAt = -1e9; // its word on our Q is in this snapshot, spent or refused: stop standing in for it
      if (m.acks[slot] >= rSeq) rAt = -1e9;
      spells.heard(m.s.fx, heard.id, performance.now());
      if (slot >= 0 && confirmed) { // what we did since the last snapshot, for the trophies; before onState, so a win's are on the end screen it puts up
        if (trophySnap && m.s.t < trophySnap.t) localPinged = false;
        award(trophies.observe(trophySnap, m.s, slot, { orders: builder.list(), pinged: localPinged }));
        localPinged = false;
        trophySnap = m.s;
      }
      hear(m.s);
      onState(m.s);
    } else if (m.t === 'lobby') {
      $('offline').hidden = true;
      lobby = m;
      humans = m.humans;
      if (!m.running) {
        latest = null;
        trophySnap = null;
        localPinged = false;
        trophies.resetRun();
        snaps.length = 0;
      }
      if (slot >= 0 && !seated) {
        seated = true; // reconnected: ask for our hero back, once
        send({ t: 'join', slot, key });
      }
      renderSelect();
    } else if (m.t === 'joined') {
      seated = true;
      confirmed = true;
      slot = m.slot;
      trophySnap = null; // the trophies count from here: not what a bot did in this seat before us
      localPinged = false;
      me.known = false;
      $('select').hidden = true;
      $('hud').hidden = false;
      setupHud();
    } else if (m.t === 'denied') {
      confirmed = false;
      trophySnap = null;
      localPinged = false;
      if (slot >= 0) { // our hero was not there to take back: choose again
        slot = -1;
        $('select').hidden = false;
        $('hud').hidden = true;
      }
      $('note').textContent =
        m.why === 'taken' ? 'Someone just took that hero. Pick another.' : m.why === 'out' ? 'That team has already fallen. Pick another.' : 'Could not join that slot.';
    }
  });
  ws.onmessage = (ev) => feed(ev.data);
}

const who = (i) => (i === slot ? 'You' : humans[i] ? 'Player' : 'Bot');
/** A team's name, led in high contrast by the shape that marks what is its own on the map. */
const teamName = (k) => (prefs.contrast ? `${PIPS[k]} ` : '') + TEAMS[k].name;

// ---------------------------------------------------------------- screens

function renderSelect() {
  $('endless').disabled = lobby.running; // the mode is whatever the match in progress was started with
  if (lobby.running) $('endless').checked = lobby.endless;
  $('teams').replaceChildren(
    ...TEAMS.map((T, team) => {
      const col = el('div', 'team');
      col.style.setProperty('--team', T.color);
      col.append(el('h3', '', `Team ${teamName(team)}`));
      HERO_IDS.forEach((kind, k) => {
        const i = team * TEAM_SIZE + k, d = HEROES[kind], fallen = lobby.out[team];
        const card = el('button', 'card');
        card.disabled = fallen || lobby.humans[i];
        const head = el('header');
        head.append(el('b', '', d.name), el('em', '', fallen ? 'Fallen' : lobby.humans[i] ? 'Taken' : 'Bot'));
        const line = (label, text) => {
          const row = el('small');
          row.append(el('b', '', label), ` ${text}`);
          return row;
        };
        card.append(heroSprite(kind, team), head, el('small', '', `${d.role} · ${d.gun.name} · ${d.hp} health`), line(`Q ${d.q.name}:`, d.q.text), line(`R ${d.r.name}:`, d.r.text), line('Passive:', d.passive));
        card.onclick = () => send({ t: 'join', slot: i, key, endless: $('endless').checked });
        col.append(card);
      });
      return col;
    }),
  );
}

function setupHud() {
  const team = teamOf(slot), d = HEROES[HERO_IDS[slot % TEAM_SIZE]];
  $('embers').replaceChildren(
    ...TEAMS.map((T, k) => {
      const box = el('div', 'ember'), top = el('span'), bar = el('div', 'bar');
      box.style.setProperty('--team', T.color);
      top.append(el('b', '', teamName(k) + (k === team ? ' (you)' : '')), el('em', 'num'));
      bar.append(el('i'));
      box.append(top, bar);
      return box;
    }),
  );
  $('squad').style.setProperty('--team', TEAMS[team].color);
  $('squad').replaceChildren(
    ...HERO_IDS.map((kind) => {
      const row = el('div', 'mate'), name = el('span'), bar = el('div', 'bar');
      name.append(el('b', '', HEROES[kind].name), ' ', el('em'));
      bar.append(el('i'));
      row.append(name, el('em', 'num'), bar);
      return row;
    }),
  );
  $('me').style.setProperty('--team', TEAMS[team].color);
  $('meName').textContent = heroLine(d);
  $('q').children[1].textContent = d.q.name;
  $('r').children[1].textContent = d.r.name;
}

function scoreTable(s) {
  const table = el('table'), head = el('tr'), body = el('tbody');
  for (const t of ['Hero', 'Played by', 'Damage', 'Healed or repaired', 'Scrap found', 'AI kills', 'Hero kills', 'Deaths']) head.append(el('th', '', t));
  s.teams.forEach((T, k) => {
    const title = el('tr', 'teamrow'), cell = el('td', '', `Team ${teamName(k)}${T.alive ? '' : ' (fallen)'}`);
    title.style.setProperty('--team', TEAMS[k].color);
    cell.colSpan = 8;
    title.append(cell);
    body.append(title);
    for (const h of s.heroes.filter((o) => o.team === k)) {
      const row = el('tr', h.i === slot ? 'you' : ''), st = h.stats;
      for (const v of [HEROES[h.kind].name, who(h.i), Math.round(st.dmg), Math.round(st.heal), st.scrap, st.kills, st.pvp, st.deaths]) row.append(el('td', 'num', String(v)));
      body.append(row);
    }
  });
  const thead = el('thead');
  thead.append(head);
  table.append(thead, body);
  return table;
}

/** How close to the middle of the screen something is: 1 there, 0 from 900 world units away. */
const near = (o) => clamp(1 - Math.hypot(o.x - cam.x, o.y - cam.y) / 900, 0, 1);

/** Sparks flying out from a world point, and a camera jolt that is weaker the further off it is (but never under `least` of it). */
function boom(kind, o, extra = [], least = 0) {
  const B = BOOM[kind], cols = [...extra, ...B.cols];
  for (let k = 0; k < B.n; k++) {
    const a = Math.random() * Math.PI * 2, d = B.spread * (0.6 + 0.4 * Math.random()), v = B.speed * (0.25 + 0.75 * Math.random());
    sparks.push({
      x: o.x + Math.cos(a) * d, y: o.y + Math.sin(a) * d * 0.7 - B.lift, vx: Math.cos(a) * v, vy: Math.sin(a) * v * 0.7 - B.up,
      life: B.life, t: B.life * (0.5 + 0.5 * Math.random()), col: cols[k % cols.length], size: B.size + (k % 3 === 0),
    });
  }
  if (sparks.length > 400) sparks.splice(0, sparks.length - 400);
  if (prefs.shake) shake = Math.max(shake, B.jolt * Math.max(least, near(o)));
}
/** The picture runs a little behind the news (see the timeline), so a boom waits that long and goes off when it is seen to happen. */
const later = (fn) => setTimeout(fn, Math.max(0, snaps.at(-1).at - timeline.at(performance.now())));

/** Play what changed since the last snapshot: new shots and effects near the camera, the turn of day, our Ember being hit. */
function hear(s) {
  const team = teamOf(slot), mine = slot >= 0 ? s.teams[team] : null;
  if (heard.id && mine) { // not on the first snapshot, when everything is new
    const guns = new Map();
    for (const sh of s.shots) {
      if (sh.id <= heard.id || gun.hides(sh.id)) continue; // a shot we predicted was heard when we fired it
      const name = sh.owner >= 0 ? HEROES[s.heroes[sh.owner].kind].gun.name : sh.team < 0 ? 'Spit' : 'Turret', k = name + sh.owner;
      guns.set(k, [name, Math.max(guns.get(k)?.[1] ?? 0, near(sh) * (sh.owner === slot ? 1 : 0.6))]); // one sound per shooter, not per pellet
    }
    [...guns.values()].sort((a, b) => b[1] - a[1]).slice(0, 4).forEach(([name, vol]) => sound.play(name, vol));
    let pops = 0;
    for (const f of s.fx) {
      if (f.id <= heard.id || spells.hides(f.id)) continue; // our own Q or R was heard when we pressed it
      if (f.kind === 'fall') sound.play('Ember lost', 0.7);
      else if (FX_SOUND[f.kind] && ((f.kind !== 'pop' && f.kind !== 'blast') || pops++ < 2)) sound.play(FX_SOUND[f.kind], near(f) * (f.kind === 'pop' ? 0.5 : 1));
      if (f.kind === 'capture') say(`Team ${TEAMS[f.team].name} took the Core`);
      if (f.kind === 'fall') later(() => boom('fall', f, [TEAMS[f.team].color, TEAMS[f.team].color], 0.35)); // felt, a little, wherever you are
      else if (f.kind === 'pop' && f.r >= ENEMIES.colossus.r * 2) later(() => boom('colossus', f));
      else if (f.kind === 'ring' && f.team < 0) later(() => boom('slam', f)); // a Colossus's ground-slam
      else if (f.kind === 'down') later(() => boom('down', f, [TEAMS[f.team].color]));
    }
    s.teams.forEach((T, k) => { // Aegis going up: motes rise off every hero it covers
      if (T.aegis > (heard.aegis[k] ?? 0)) for (const h of s.heroes) if (h.team === k && h.alive) later(() => boom('aegis', h.i === slot && me.known ? me : h));
      heard.aegis[k] = T.aegis;
    });
    if (s.phase !== heard.phase) {
      if (s.phase === 'night') sound.play('Night falls');
      else if (s.phase === 'day') sound.play('Dawn');
      else if (s.phase === 'over') sound.play(s.winner === team ? 'Victory' : 'Ember lost');
    }
    const now = performance.now();
    if (mine.ember.hp < heard.hp && now > heard.hitAt + 900) {
      heard.hitAt = now;
      sound.play('Ember hit', 0.8);
    }
    if (mine.ember.hp < heard.hp) {
      alarmUntil = now + 1500;
      badge('Ember under attack', 1500, 'bad');
    }
    // A teammate's new structure. Our own was heard when we ordered it (see place).
    if (s.structs.some((st) => st.id > heard.id && st.team === team && st.ttl === 0 && !builder.has(st.cx, st.cy))) sound.play('Build', 0.7);
  }
  Object.assign(heard, { id: s.nextId - 1, phase: s.phase, hp: mine ? mine.ember.hp : 0 });
}

function say(text) {
  $('banner').textContent = text;
  $('banner').style.opacity = 1;
  bannerUntil = performance.now() + 3500;
}

/**
 * A short badge under the banner for something that is otherwise only heard, so that it reaches a player with the sound
 * off or who cannot hear it. The same badge again keeps the one that is up for `ms` more, rather than adding another.
 */
function badge(text, ms = 4000, cls = '') {
  const b = [...$('badges').children].find((o) => o.textContent === text) || $('badges').appendChild(el('b', cls, text));
  clearTimeout(b.timer);
  b.timer = setTimeout(() => b.remove(), ms);
}

/** React to changes between snapshots: phase banners, fallen teams, the end screen. */
function onState(s) {
  if (slot < 0) return;
  const team = teamOf(slot);
  if (s.phase !== seen.phase || s.wave !== seen.wave) {
    if (s.phase === 'night') say(s.eclipse ? `Night ${s.wave}, ${ECLIPSES[s.eclipse].name}: ${ECLIPSES[s.eclipse].text}` : `Night ${s.wave}: defend your Ember`);
    else if (s.phase === 'day') say(`Day ${s.wave + 1}: scavenge, build, raid`);
    if (s.phase === 'night' && s.eclipse) badge(`Eclipse dusk: ${ECLIPSES[s.eclipse].name}`);
  }
  const call = s.teams[team].ping; // a teammate's call shows here as our own does
  if (call && call.ttl > (seen.call ?? 0)) badge(CALLS[call.kind], call.ttl * 1000); // its clock has gone up, not down: made, or made again
  seen.call = call?.ttl;
  s.teams.forEach((T, k) => {
    if (!T.alive && seen.alive[k]) say(k !== team ? `Team ${TEAMS[k].name} has fallen` : touch.used ? 'Your Ember is lost. Tap Q or R to follow the survivors.' : 'Your Ember is lost. Q and E follow the survivors, WASD flies the camera.');
    seen.alive[k] = T.alive;
  });
  if (s.core && !seen.core) badge('Core active');
  seen.core = s.core !== null;
  const left = s.teams.filter((T) => T.alive).length;
  if (s.endless && left === 1 && seen.left > 1 && s.teams[team].alive) say('Yours is the last Ember. Hold out as long as you can.');
  seen.left = left;
  if (s.phase !== 'over' && seen.phase === 'over') { // played again: a new run, with nothing unlocked in it yet
    runUnlocks.length = 0;
    showRun();
  }
  if (s.phase === 'over' && seen.phase !== 'over') {
    $('result').textContent = s.winner < 0 ? 'No Ember survives' : `Team ${TEAMS[s.winner].name} ${s.endless ? 'held out longest' : 'wins'}`;
    $('resultSub').textContent = s.endless ? `Endless mode: the last Ember fell after ${s.wave} ${s.wave === 1 ? 'night' : 'nights'}` : s.winner === team ? 'Your Ember holds' : 'Your Ember is lost';
    $('endScores').replaceChildren(scoreTable(s));
    setBuild(null);
  }
  $('end').hidden = s.phase !== 'over';
  seen.phase = s.phase;
  seen.wave = s.wave;
}

function hud() {
  const s = latest, h = s.heroes[slot], T = s.teams[h.team], d = HEROES[h.kind];
  const width = (node, frac) => (node.querySelector('i').style.width = `${clamp(frac, 0, 1) * 100}%`);
  $('phaseName').textContent = s.phase === 'night' ? `Night ${s.wave}` : s.phase === 'day' ? `Day ${s.wave + 1}` : 'Match over';
  const left = s.enemies.length + s.pending;
  // Under an Eclipse its name leads the line, and the count is cut short to keep it on one.
  $('phaseInfo').textContent = s.phase === 'night' ? (s.eclipse ? `${ECLIPSES[s.eclipse].name} · ${left} left` : `${left} AI ${left === 1 ? 'enemy' : 'enemies'} left`) : s.phase === 'day' ? `Night falls in ${Math.ceil(s.timer)}s` : '';

  [...$('embers').children].forEach((box, k) => {
    const E = s.teams[k];
    box.classList.toggle('fallen', !E.alive);
    box.classList.toggle('hit', k === h.team && performance.now() < alarmUntil);
    box.querySelector('em').textContent = E.alive ? Math.ceil(E.ember.hp) : 'Fallen';
    width(box, E.ember.hp / E.ember.max);
  });
  [...$('squad').children].forEach((row, k) => {
    const o = s.heroes[h.team * TEAM_SIZE + k];
    row.classList.toggle('down', !o.alive);
    row.firstChild.lastChild.textContent = who(o.i).toLowerCase();
    row.children[1].textContent = o.out ? 'out' : o.alive ? `ult ${Math.floor(o.ult)}%` : `back in ${Math.ceil(o.respawn)}s`;
    width(row, o.hp / o.max);
  });

  const buffs = ['rush', 'fury'].filter((k) => h[k] > 0).map((k) => ` · ${POWERUPS[k].name} ${Math.ceil(h[k])}s`).join('');
  $('meHp').textContent = h.out ? 'Out' : h.alive ? `${Math.ceil(h.hp)} / ${h.max}${h.shieldMax ? ` + ${Math.ceil(h.shield)} shield` : ''}${buffs}` : `Back in ${Math.ceil(h.respawn)}s`;
  width($('hp'), h.hp / h.max);
  // A Q or R we have just pressed reads as used at once, for the second it takes the server to say so (or not).
  const qCd = h.qCd > 0 ? h.qCd : fresh(qAt) ? d.q.cd - (performance.now() - qAt) / 1000 : 0, ult = fresh(rAt) && h.ult >= 100 ? 0 : h.ult;
  $('q').classList.toggle('ready', h.alive && qCd <= 0);
  $('q').lastChild.textContent = qCd > 0 ? `${qCd.toFixed(1)}s` : 'Ready';
  $('r').classList.toggle('ready', h.alive && ult >= 100);
  $('r').lastChild.textContent = ult >= 100 ? 'Ready' : `${Math.floor(ult)}% charged`;

  const scrap = Math.max(0, T.scrap - builder.cost()); // what we have just ordered is already spent
  $('scrap').lastChild.textContent = scrap;
  for (const b of $('build').querySelectorAll('button[data-type]')) {
    const cost = buildCost(h.kind, b.dataset.type);
    b.lastChild.textContent = `${cost} Scrap`;
    b.classList.toggle('poor', scrap < cost);
    b.classList.toggle('on', buildType === b.dataset.type);
  }

  const nearWreck = h.alive && s.wrecks.some((w) => Math.hypot(w.x - h.x, w.y - h.y) < SCAV_RANGE);
  $('hint').textContent = buildType
    ? `${ghostWhy ? `${WHY[ghostWhy]}. ` : ''}${touch.used ? 'Drag onto the ground and let go to build' : 'Left-click places, right-click removes, Esc stops building'}`
    : nearWreck && !touch.used ? 'Hold F to scavenge' : '';
  if (performance.now() > bannerUntil) $('banner').style.opacity = 0;
  if (!$('scores').hidden) $('scores').firstElementChild.replaceChildren(scoreTable(s));
}

function minimap() {
  const s = latest, k = 180 / WORLD.w;
  const dot = (o, size, color) => {
    mini.fillStyle = color;
    mini.fillRect(o.x * k - size / 2, o.y * k - size / 2, size, size);
  };
  mini.clearRect(0, 0, 180, 170);
  mini.strokeStyle = 'rgba(255,255,255,0.25)';
  mini.beginPath();
  mini.arc(ARENA.x * k, ARENA.y * k, ARENA.r * k, 0, 7);
  mini.stroke();
  for (const st of s.structs) dot(st, 2, `${TEAMS[st.team].color}99`);
  for (const w of s.wrecks) dot(w, 2, '#a8744f');
  for (const p of s.pickups) dot(p, 3, '#ffffff');
  if (s.core) dot(s.core, 6, GOLD);
  for (const e of s.enemies) dot(e, e.type === 'colossus' ? 4 : 2, '#b79cff');
  s.teams.forEach((T, i) => {
    if (!T.alive) return;
    mini.fillStyle = TEAMS[i].color;
    mini.beginPath();
    mini.arc(T.ember.x * k, T.ember.y * k, 5, 0, 7);
    mini.fill();
  });
  for (const h of s.heroes) if (h.alive) dot(h, h.i === slot ? 5 : 3, h.i === slot ? '#ffffff' : TEAMS[h.team].color);
  const hw = innerWidth / 2 / cam.scale, hh = innerHeight / 2 / cam.scale;
  mini.strokeStyle = 'rgba(255,255,255,0.5)';
  mini.strokeRect((cam.x - hw) * k, (cam.y - hh) * k, hw * 2 * k, hh * 2 * k);
}

// ---------------------------------------------------------------- input

function moveVec() {
  if (touch.move.mag) return [touch.move.x, touch.move.y];
  const mx = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
  const my = (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0) - (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0);
  const len = Math.hypot(mx, my) || 1;
  return [mx / len, my / len];
}

/** Held state goes out 30 times a second; one-shot orders (q, r, shoot, build, remove) ride along at once. */
function sendInput(extra) {
  if (slot < 0) return;
  const [mx, my] = moveVec();
  if (extra?.q || extra?.r) cast(extra, mx, my); // before me.sent: a predicted Dash is part of where we say we were
  me.sent(++seq);
  let fire = (mouse.left || prefs.autofire) && !buildType, use = keys.has('KeyF'); // auto-fire: the trigger stays down by itself
  if (touch.used && latest) {
    // On touch the hero aims, fires and scavenges by itself, picking targets as the bots do, so thumbs are free to move and build.
    const h = latest.heroes[slot], auto = botInput(latest, slot, false);
    fire = auto.fire;
    use = h.alive && latest.wrecks.some((w) => Math.hypot(w.x - h.x, w.y - h.y) < SCAV_RANGE);
    if (fire) me.aim = auto.aim;
    else if (mx || my) me.aim = Math.atan2(my, mx); // nothing to shoot: face the way we walk
  }
  firing = fire && ws.readyState === 1; // nothing fires on screen while the connection is down
  send({ t: 'input', seq, mx, my, aim: me.aim, use, ...extra });
}

/**
 * Our own Q or R, shown the moment it is pressed: its sound and burst, the HUD's cooldown and, for Dart, the Dash
 * itself by the sim's own rule. The server still decides whether it happened; if not, a Dash is put back when it answers.
 */
function cast({ q, r }, mx, my) {
  const h = latest?.heroes[slot], now = performance.now();
  if (!h || !me.known || ws.readyState !== 1 || latest.phase === 'over') return;
  const d = HEROES[h.kind], at = { x: me.x, y: me.y, team: h.team, owner: slot };
  if (r && canCast(latest, h, 'r') && !fresh(rAt)) {
    rAt = now;
    rSeq = seq + 1; // the input about to go out
    spells.cast({ kind: 'ult', r: 70, ...at }, now);
    sound.play(FX_SOUND.ult);
  }
  const kind = { anvil: 'ring', dart: 'dash', patch: 'heal', forge: 'fix' }[h.kind]; // Cog's Sentry has no burst
  if (!q || !kind || fresh(qAt) || !canCast(latest, { ...h, ...at }, 'q')) return; // asked of where we stand now, not where the server last saw us
  qAt = now;
  qSeq = seq + 1;
  spells.cast({ kind, r: d.q.r ?? 22, ...at }, now);
  sound.play(FX_SOUND[kind]);
  if (h.kind === 'dart') {
    me.team = h.team;
    dash(latest, me, mx, my);
  }
}

/** canBuild, counting what we have ordered and not yet heard back about: those cells are taken and their Scrap is spent. */
function mayBuild(type, cx, cy) {
  if (builder.has(cx, cy)) return 'occupied';
  const h = latest.heroes[slot], why = canBuild(latest, slot, type, cx, cy);
  return why === null && latest.teams[h.team].scrap - builder.cost() < buildCost(h.kind, type) ? 'scrap' : why;
}

/** Order a structure and show it at once. The server's answer, a round trip later, confirms it or takes it away again. */
function place(type, cx, cy) {
  const h = latest.heroes[slot], up = structAt(latest, cx, cy), hp = STRUCTS[type].hp * (up ? TIER2 : 1); // on a structure of ours it is an upgrade (mayBuild let it through)
  sendInput({ build: { type, cx, cy } });
  builder.place({ type, team: h.team, cx, cy, seq, x: cx * CELL + CELL / 2, y: cy * CELL + CELL / 2, hp, max: hp, aim: up ? up.aim : 0, ttl: 0, wait: up ? 0 : STRUCTS[type].buildTime ?? 0, cost: buildCost(h.kind, type), ...(up && { tier: 2 }) }, performance.now());
  sound.play('Build', 0.7);
}

/** Our Ember is lost: send the camera to the next (dir 1) or the one before (-1) of the Embers and heroes still in the match. */
function spectate(dir) {
  if (!latest?.heroes[slot]?.out || latest.phase === 'over') return false;
  const list = latest.teams.flatMap((T, t) => (T.alive ? [100 + t, ...latest.heroes.filter((o) => o.team === t).map((o) => o.i)] : []));
  if (!list.length) return false;
  const k = list.indexOf(watch);
  watch = list[k < 0 ? (dir > 0 ? 0 : list.length - 1) : (k + dir + list.length) % list.length];
  say(watch >= 100 ? `Watching Team ${TEAMS[watch - 100].name}'s Ember` : `Watching ${TEAMS[teamOf(watch)].name} ${HEROES[latest.heroes[watch].kind].name} (${who(watch).toLowerCase()})`);
  return true;
}

function setBuild(type) {
  buildType = type;
  ghostWhy = null;
  canvas.style.cursor = type ? 'cell' : 'crosshair';
}

/** In build mode, place (left button) or remove (right button) at the cell under the cursor; dragging paints. */
function order() {
  if (!buildType || !latest || slot < 0) return;
  const at = toWorld(mouse.x, mouse.y);
  const cx = Math.floor(at.x / CELL), cy = Math.floor(at.y / CELL);
  const key = `${mouse.left}${buildType}${cx},${cy}`;
  if (key === lastOrder) return;
  // Only a press upgrades, never a drag: painting a line of Walls must not spend Scrap on the Walls it crosses.
  if (mouse.left && (lastOrder === '' || !structAt(latest, cx, cy)) && mayBuild(buildType, cx, cy) === null) place(buildType, cx, cy);
  else if (mouse.right) sendInput({ remove: { cx, cy } });
  else return;
  lastOrder = key;
}

addEventListener('keydown', (e) => { // the Codex opens from the hero select screen too, where the keys below do nothing yet
  if (e.repeat) return;
  if (e.code === 'KeyU') showCodex($('achievements').hidden);
  else if (e.code === 'Escape' && !$('achievements').hidden) {
    showCodex(false);
    e.stopImmediatePropagation();
  }
});
addEventListener('keydown', (e) => {
  if (slot < 0) return;
  if (e.code === 'Tab') {
    e.preventDefault();
    if ($('scores').hidden && latest) $('scores').firstElementChild.replaceChildren(scoreTable(latest));
    $('scores').hidden = !latest;
  }
  if (e.repeat) return;
  keys.add(e.code);
  if (e.code === 'KeyM') say(sound.toggle() ? 'Sound off' : 'Sound on'), showSettings();
  if (e.code === 'KeyT') say(flip('autofire') ? 'Auto-fire on' : 'Auto-fire off'); // F is taken: it scavenges
  if (e.key === '?') showHelp($('help').hidden);
  if (e.code === 'KeyQ') spectate(-1);
  else if ((e.code === 'KeyE' || e.code === 'Space') && spectate(1)) e.preventDefault();
  if (e.code === 'Escape') setBuild(null), showHelp(false);
  else if (/^Digit[1-9]$/.test(e.code)) {
    const type = Object.keys(STRUCTS)[e.code.at(-1) - 1]; // 1 Wall, 2 Turret, 3 Spikes, 4 Shield: the build bar's order
    if (type) setBuild(buildType === type ? null : type);
  }
  const ping = CALL_KEYS[e.code]; // the badge for it comes back with the snapshot, as it does for a teammate's
  if (ping) localPinged = true;
  sendInput({ q: e.code === 'KeyQ', r: e.code === 'KeyR', ...(ping && { ping }) }); // changes go out at once, not on the next 33 ms beat
});
addEventListener('keyup', (e) => {
  keys.delete(e.code);
  if (e.code === 'Tab') $('scores').hidden = true;
  sendInput();
});
addEventListener('blur', () => {
  keys.clear();
  mouse.left = mouse.right = false;
  $('scores').hidden = true;
});
addEventListener('mousemove', (e) => {
  mouse.x = e.clientX;
  mouse.y = e.clientY;
  if (mouse.left || mouse.right) order(); // paint while dragging
});
addEventListener('mouseup', (e) => {
  if (e.button === 0) mouse.left = false;
  if (e.button === 2) mouse.right = false;
  sendInput();
});
canvas.addEventListener('mousedown', (e) => {
  mouse.x = e.clientX; // a press can arrive without a move before it (touchpads, automation)
  mouse.y = e.clientY;
  if (e.button === 0) mouse.left = true;
  if (e.button === 2) mouse.right = true;
  lastOrder = '';
  order();
  if (e.button === 0 && !touch.used) spectate(1);
  sendInput();
});
canvas.addEventListener('contextmenu', (e) => e.preventDefault());

// Touch: a stick for moving; aim, fire and scavenge are automatic (see sendInput).
// Building on touch takes one of two styles, picked under Settings:
//   drag: drag from Wall, Turret or Spikes onto the ground; a ghost follows the thumb and it is placed on release.
//   auto: one Auto-build button places the next piece of the base layout the bot Cog builds.
let removing = false, dragging = null;
// shake starts off for anyone whose system asks for less motion. contrast: colourblind-safe team colours and a shape for each team.
// autofire: the gun fires without the mouse button held. rings: the range circles drawn while building.
const prefs = { build: 'drag', shake: !matchMedia('(prefers-reduced-motion: reduce)').matches, contrast: false, autofire: false, rings: true };
try { Object.assign(prefs, JSON.parse(localStorage.getItem('emberhold-prefs') || '{}')); } catch { /* defaults */ }
setPalette(prefs.contrast);
const touch = createTouch(canvas, {
  building: () => buildType !== null && !dragging,
  point(x, y, down) {
    Object.assign(mouse, { x, y, left: down && !removing, right: down && removing });
    if (down) order();
    else lastOrder = '';
  },
});
if (matchMedia('(pointer: coarse)').matches) document.body.classList.add('touch');
// These answer the press itself, not a click: a phone makes no click from a second finger while a thumb is steering.
$('q').onpointerdown = () => spectate(1) || sendInput({ q: true });
$('r').onpointerdown = () => spectate(-1) || sendInput({ r: true });
$('rm').onpointerdown = () => $('rm').classList.toggle('on', (removing = !removing));
for (const b of $('build').querySelectorAll('button[data-type]')) {
  b.onclick = () => setBuild(buildType === b.dataset.type ? null : b.dataset.type);
  b.addEventListener('touchstart', (e) => {
    e.preventDefault();
    dragging = { id: e.changedTouches[0].identifier };
    setBuild(b.dataset.type);
    mouse.x = -1e4; // no ghost until the thumb is over the ground
  }, { passive: false });
}
addEventListener('touchmove', (e) => {
  const t = dragging && [...e.changedTouches].find((t) => t.identifier === dragging.id);
  if (!t) return;
  e.preventDefault();
  Object.assign(mouse, { x: t.clientX, y: t.clientY - 40 }); // the ghost sits just above the thumb, where it can be seen
}, { passive: false });
const drop = (e) => {
  const t = dragging && [...e.changedTouches].find((t) => t.identifier === dragging.id);
  if (!t) return;
  dragging = null;
  const onGround = document.elementFromPoint(t.clientX, t.clientY) === canvas;
  if (onGround && latest && slot >= 0) {
    Object.assign(mouse, { x: t.clientX, y: t.clientY - 40, left: !removing, right: removing });
    follow(0); // world position of the release point
    lastOrder = '';
    order();
    if (ghostWhy && !removing) say(WHY[ghostWhy]);
  }
  mouse.left = mouse.right = false;
  setBuild(null);
};
addEventListener('touchend', drop);
addEventListener('touchcancel', drop);
$('auto').onpointerdown = () => {
  if (!latest || slot < 0) return;
  const h = latest.heroes[slot], piece = h.alive ? nextPiece(latest, h) : null;
  if (!h.alive) say('You are down');
  else if (!piece) say('Nothing to build: save up more Scrap');
  else if (!piece.ready) say('Go closer to your Ember to build');
  else if (mayBuild(piece.type, piece.cx, piece.cy) === null) place(piece.type, piece.cx, piece.cy); // else it is already on its way
};

function showSettings() {
  for (const b of $('settings').querySelectorAll('[data-build]')) b.classList.toggle('on', b.dataset.build === prefs.build);
  const onOff = (id, label, on, note) => {
    $(id).textContent = `${label}: ${on ? 'on' : 'off'}`;
    if (note) $(id).append(el('small', '', note));
  };
  onOff('soundSet', 'Sound', !sound.muted());
  onOff('shakeSet', 'Screen shake', prefs.shake);
  onOff('contrastSet', 'High contrast', prefs.contrast, `Colourblind-safe team colours, and a shape for each team: ${TEAMS.map((T, k) => `${PIPS[k]} ${T.name}`).join(', ')}`);
  onOff('fireSet', 'Auto-fire', prefs.autofire, 'Your gun fires without the mouse button held (T)');
  onOff('ringsSet', 'Build range rings', prefs.rings, 'While building: how far you can build, where rival Embers forbid it, and what the piece will reach');
  $('volume').value = Math.round(sound.volume() * 100);
  $('volText').textContent = `${$('volume').value}%`;
  document.body.classList.toggle('autobuild', prefs.build === 'auto');
}
$('gear').onclick = () => { $('settings').hidden = !$('settings').hidden; showSettings(); };
$('settingsDone').onclick = () => ($('settings').hidden = true);
$('soundSet').onclick = () => { sound.toggle(); showSettings(); };
$('volume').oninput = () => { sound.volume($('volume').value / 100); showSettings(); };
$('volume').onchange = () => sound.play('Build'); // let go of the slider: hear how loud that is
const keep = () => {
  try { localStorage.setItem('emberhold-prefs', JSON.stringify(prefs)); } catch { /* not remembered */ }
  showSettings();
};
/** Turn one on-or-off setting over, remember it, and say what it now is. */
const flip = (k) => {
  prefs[k] = !prefs[k];
  keep();
  return prefs[k];
};
$('shakeSet').onclick = () => {
  shake = 0; // stop one that is under way
  flip('shake');
};
$('fireSet').onclick = () => flip('autofire');
$('ringsSet').onclick = () => flip('rings');
$('contrastSet').onclick = () => {
  setPalette(flip('contrast'));
  if (lobby) renderSelect(); // both carry team colours and names
  if (slot >= 0) setupHud();
};

/** Quick help: the heroes, upgrades, Eclipses and keys on one sheet, written from the sim's own tables so it cannot fall behind them. */
function showHelp(open) {
  $('help').hidden = !open;
  if (!open) return;
  const line = (lead, text) => {
    const p = el('p');
    p.append(el('b', '', lead), ` ${text}`);
    return p;
  };
  const done = el('button', '', 'Close');
  done.id = 'helpDone';
  done.onclick = () => showHelp(false);
  $('help').firstElementChild.replaceChildren(
    el('h2', '', 'Quick help'),
    el('h3', '', 'Heroes'),
    ...Object.values(HEROES).map((d) => line(`${d.name} (${d.role}).`, `Q ${d.q.name}: ${d.q.text}. R ${d.r.name}: ${d.r.text}.${d.passive === 'None' ? '' : ` Passive: ${d.passive}.`}`)),
    el('h3', '', 'Tier-2 upgrades'),
    line('Build the same structure again on your own finished one.', `For its cost again it is mended and has ${TIER2} times its health and ${TIER2} times what it does: a Turret's damage, Spikes' damage, a Shield Generator's barrier. Once for each structure; gold corners mark it.`),
    el('h3', '', 'Eclipses, every third night'),
    ...Object.values(ECLIPSES).map((E) => line(`${E.name}.`, `${E.text}.`)),
    el('h3', '', 'Keys'),
    line('T', 'auto-fire on or off.'), line('Z, X, C', 'call your bots home to defend, to the Core, or to raid, for a few seconds.'), line('M', 'sound on or off.'), line('U', 'your trophies.'), line('?', 'this sheet.'),
    done,
  );
}
$('helpOpen').onclick = () => showHelp(true);
for (const b of $('settings').querySelectorAll('[data-build]')) b.onclick = () => {
  prefs.build = b.dataset.build;
  keep();
};
showSettings();

// ---------------------------------------------------------------- trophies
// The rules are in achievements.js, which is shown every snapshot (see connect). Here: the Codex sheet, the button
// that opens it, the toast for a trophy just unlocked, and the strip of this run's on the end screen.

const runUnlocks = [], toasts = []; // unlocked in this match; and those still waiting for their turn as a toast
let trophySnap = null, codexTab = 'all', toasting = false, eraseUntil = 0, localPinged = false, toastHideTimer = 0, toastNextTimer = 0; // trophySnap: the last snapshot the store was shown

/** A trophy's icon on a canvas of its own: the painted one is kept by art.js, and a page shows the same icon in several places. */
function trophyIcon(id) {
  const c = Object.assign(document.createElement('canvas'), { width: 16, height: 16 });
  c.getContext('2d').drawImage(achievementIcon(id), 0, 0);
  return c;
}
/** Our hero as the HUD names it, with the title the player wears. */
function heroLine(d) {
  return `${d.name} the ${selectedTitle(trophies).name} · ${d.role}`;
}

/** Everything outside the Codex that shows a count or the title. */
function showTrophies() {
  const t = trophies.snapshot();
  $('achBtn').textContent = `Trophies ${t.unlockedCount}/${t.total}`;
  $('rank').textContent = `Your title: ${t.titleName}`;
  if (slot >= 0) $('meName').textContent = heroLine(HEROES[HERO_IDS[slot % TEAM_SIZE]]);
  if (!$('achievements').hidden) showCodex(true);
}
function showRun() {
  const chip = (a) => {
    const box = el('span');
    box.title = a.desc;
    box.append(trophyIcon(a.icon), a.name);
    return box;
  };
  $('endUnlocks').replaceChildren(...(runUnlocks.length ? [el('b', '', 'Unlocked this run'), ...runUnlocks.map(chip)] : []));
}

/** list: what observe says this snapshot unlocked, nearly always nothing. */
function award(list) {
  if (!list.length) return;
  runUnlocks.push(...list);
  toasts.push(...list);
  showTrophies();
  showRun();
  if (!toasting) toast();
}
/** One toast at a time: several trophies unlocked together take their turns. It takes no clicks, so nothing under it is blocked. */
function toast() {
  clearTimeout(toastHideTimer);
  clearTimeout(toastNextTimer);
  const a = toasts.shift(), box = $('achToast'), text = el('div');
  toasting = a !== undefined;
  if (!a) return;
  text.append(el('em', '', 'Trophy unlocked'), el('b', '', a.name), el('small', '', a.desc));
  box.replaceChildren(trophyIcon(a.icon), text);
  box.classList.add('show');
  toastHideTimer = setTimeout(() => {
    box.classList.remove('show');
    toastNextTimer = setTimeout(toast, 400); // once it has slid away
  }, 3600);
  sound.play('Achievement'); // last: a browser with no sound to play must still take the toast away
}

/** The Codex: how far along, the title worn, the nearest goals, and every trophy by category. Written afresh from the store each time. */
function showCodex(open) {
  $('achievements').hidden = !open;
  if (!open) {
    eraseUntil = 0;
    return;
  }
  const t = trophies.snapshot();
  const bar = (frac) => {
    const b = el('div', 'bar');
    b.append(el('i'));
    b.firstChild.style.width = `${clamp(frac, 0, 1) * 100}%`;
    return b;
  };
  const button = (text, cls, click) => Object.assign(el('button', cls, text), { onclick: click });
  const row = (cls, ...parts) => {
    const r = el('div', cls);
    r.append(...parts);
    return r;
  };
  const card = (c, cls = '') => {
    const box = el('div', `ach ${c.unlockedAt ? 'done' : cls}`);
    box.append(trophyIcon(c.icon), el('b', '', c.name), el('small', '', c.desc));
    if (c.unlockedAt) box.append(el('em', '', `Unlocked ${new Date(c.unlockedAt).toLocaleDateString()}`));
    else if (c.hidden) box.append(el('em', '', 'Secret'));
    else box.append(bar(c.progress / c.target), el('em', 'num', `${c.progress} / ${c.target}`));
    return box;
  };
  const tab = (id, label, cards) => button(`${label} ${cards.filter((c) => c.unlockedAt).length}/${cards.length}`, codexTab === id ? 'on' : '', () => {
    codexTab = id;
    showCodex(true);
  });
  // Erasing takes two clicks within four seconds: the first only arms the button, which then says what the second will do.
  const armed = performance.now() < eraseUntil;
  const erase = button(armed ? 'Click again to erase every trophy' : 'Reset progress', armed ? 'warn' : '', () => {
    if (armed && performance.now() < eraseUntil) {
      trophies.reset();
      runUnlocks.length = 0;
      toasts.length = 0;
      clearTimeout(toastHideTimer);
      clearTimeout(toastNextTimer);
      toasting = false;
      $('achToast').classList.remove('show');
      showRun();
    }
    eraseUntil = armed ? 0 : performance.now() + 4000;
    showTrophies();
    if (!armed) setTimeout(() => $('achievements').hidden || showCodex(true), 4100); // not clicked again: the button goes back to what it said
  });
  $('achievements').firstElementChild.replaceChildren(
    row('row ends', el('h2', '', 'Trophy Codex'), el('b', 'num', `${t.unlockedCount} / ${t.total} Unlocked · ${Math.round((t.unlockedCount / t.total) * 100)}%`), button('Close', 'go', () => showCodex(false))), // Close up here: on a phone the foot of the sheet is a long scroll away
    bar(t.unlockedCount / t.total),
    row('row', el('h3', '', 'Title'), ...t.titles.map((T) => Object.assign(button(T.unlocked ? T.name : `${T.name} (${T.at})`, T.id === t.titleId ? 'on' : '', () => trophies.selectTitle(T.id) && showTrophies()), { disabled: !T.unlocked, title: T.unlocked ? 'Wear this title' : `Opens at ${T.at} trophies` }))),
    ...(t.nextUp.length ? [el('h3', '', 'Next up'), row('achs', ...t.nextUp.map((c) => card(c, 'next')))] : []),
    row('row', tab('all', 'All', t.cards), ...ACHIEVEMENT_CATEGORIES.map((id) => tab(id, CATEGORY_LABELS[id], t.cards.filter((c) => c.category === id)))),
    row('achs', ...t.cards.filter((c) => codexTab === 'all' || c.category === codexTab).map((c) => card(c))),
    row('row', erase),
  );
}
$('achBtn').onclick = () => showCodex($('achievements').hidden);
showTrophies();

$('again').onclick = () => send({ t: 'restart' });
setInterval(sendInput, 33);

// ---------------------------------------------------------------- camera and prediction

const toWorld = (px, py) => ({ x: cam.x + (px - innerWidth / 2) / cam.scale, y: cam.y + (py - innerHeight / 2) / cam.scale });

/** s: the state being drawn, where anything the camera follows is found. */
function follow(dt, s) {
  const h = slot >= 0 ? latest.heroes[slot] : null;
  const [mx, my] = moveVec();
  if (h && h.alive) {
    watch = -1;
    if (!me.known) me.place(h);
    else {
      // Walk by the sim's own rule, so rival Walls stop the prediction just as they stop the server.
      const v = h.stun > 0 ? 0 : heroSpeed({ ...h, x: me.x, y: me.y }, latest, mx, my) * dt; // from where we predict ourselves, as Triage asks which way we walk
      me.team = h.team;
      moveHero(latest, me, mx * v, my * v);
      me.settle(dt);
    }
    cam.x = me.x;
    cam.y = me.y;
  } else {
    me.known = false;
    if (!h || h.out) {
      // Spectating: the camera follows what spectate() chose until WASD takes it back, or that team falls too.
      const o = watch < 0 || mx || my ? null : watch >= 100 ? s.teams[watch - 100].alive && s.teams[watch - 100].ember : !s.heroes[watch].out && s.heroes[watch];
      if (!o) watch = -1;
      cam.x = o ? o.x : cam.x + mx * 900 * dt;
      cam.y = o ? o.y : cam.y + my * 900 * dt;
    }
  }
  cam.scale = zoom * PX;
  const hw = innerWidth / 2 / cam.scale, hh = innerHeight / 2 / cam.scale;
  cam.x = clamp(cam.x, Math.min(hw, WORLD.w / 2), Math.max(WORLD.w - hw, WORLD.w / 2));
  cam.y = clamp(cam.y, Math.min(hh, WORLD.h / 2), Math.max(WORLD.h - hh, WORLD.h / 2));
  Object.assign(mouse, { wx: toWorld(mouse.x, mouse.y).x, wy: toWorld(mouse.x, mouse.y).y });
  if (!touch.used) me.aim = Math.atan2(mouse.wy - me.y, mouse.wx - me.x); // on touch, sendInput aims
}

// ---------------------------------------------------------------- drawing

function fit() {
  // A whole number of screen pixels to each art pixel, so the art stays crisp.
  // On a phone that means whole device pixels: its CSS pixels are several device pixels wide.
  const dpr = devicePixelRatio || 1;
  zoom = Math.max(1, Math.ceil(Math.max((innerWidth * dpr) / VIEW.w, (innerHeight * dpr) / VIEW.h))) / dpr;
  const w = Math.ceil(innerWidth / zoom), h = Math.ceil(innerHeight / zoom);
  if (canvas.width === w && canvas.height === h) return;
  canvas.width = shadeCanvas.width = w;
  canvas.height = shadeCanvas.height = h;
  canvas.style.width = `${w * zoom}px`;
  canvas.style.height = `${h * zoom}px`;
}

/** Each match wears the mood its seed picked (s.mood); the HUD panels take its colours too. */
function wear(k) {
  if (k === mood) return;
  mood = k;
  for (const v of ['panel', 'panel2', 'edge']) document.documentElement.style.setProperty(`--${v}`, MOODS[k][v]);
}

/** Night: darken the screen, with pools of light round Embers, heroes, Turrets and shots. */
function nightfall(s, X, Y, shots) {
  dark += ((s.phase === 'night' ? 1 : 0) - dark) * 0.04;
  if (dark < 0.02) return;
  shade.globalCompositeOperation = 'source-over';
  shade.clearRect(0, 0, shadeCanvas.width, shadeCanvas.height);
  shade.fillStyle = `rgba(${MOODS[mood].night},${0.76 * dark})`;
  shade.fillRect(0, 0, shadeCanvas.width, shadeCanvas.height);
  shade.globalCompositeOperation = 'destination-out';
  const light = (x, y, r) => {
    if (x < -r || y < -r || x > shadeCanvas.width + r || y > shadeCanvas.height + r) return;
    const g = shade.createRadialGradient(x, y, r * 0.25, x, y, r);
    g.addColorStop(0, 'rgba(0,0,0,1)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    shade.fillStyle = g;
    shade.fillRect(x - r, y - r, r * 2, r * 2);
  };
  for (const T of s.teams) if (T.alive) light(X(T.ember.x), Y(T.ember.y) - 6, 230);
  for (const h of s.heroes) if (h.alive) h.i === slot && me.known ? light(X(me.x), Y(me.y) - 6, 150) : light(X(h.x), Y(h.y) - 6, 95);
  for (const st of s.structs) if (st.type === 'turret' || st.type === 'shield') light(X(st.x), Y(st.y), 65);
  for (const sh of shots) light(X(sh.x), Y(sh.y), 16);
  ctx.drawImage(shadeCanvas, 0, 0);
}

/** Build mode: the cell under the cursor, green if it can be built on, and the build range. */
function drawGhost(X, Y) {
  const h = latest.heroes[slot];
  if (!h.alive) return;
  const cx = Math.floor(mouse.wx / CELL), cy = Math.floor(mouse.wy / CELL), x = X(cx * CELL), y = Y(cy * CELL);
  ghostWhy = mayBuild(buildType, cx, cy);
  const col = ghostWhy ? '#ff6b6b' : structAt(latest, cx, cy) ? GOLD : '#7dffa8'; // gold: this press would upgrade what stands here
  ctx.globalAlpha = 0.3;
  art.S.R(x, y, TILE, TILE, col);
  ctx.globalAlpha = 1;
  art.S.R(x, y, TILE, 1, col); art.S.R(x, y + TILE - 1, TILE, 1, col); art.S.R(x, y, 1, TILE, col); art.S.R(x + TILE - 1, y, 1, TILE, col);
  if (!prefs.rings) return;
  art.ring(X(me.x), Y(me.y), BUILD_RANGE * PX, 'rgba(255,255,255,0.4)', { gap: 5 });
  latest.teams.forEach((T, k) => T.alive && k !== h.team && art.ring(X(T.ember.x), Y(T.ember.y), NO_BUILD_NEAR_RIVAL * PX, 'rgba(255,107,107,0.5)', { gap: 5 })); // no building inside a rival's ring
  const reach = STRUCTS[buildType].range ?? STRUCTS[buildType].radius; // a Turret's gun, a Shield Generator's field
  if (reach) art.ring(x + TILE / 2, y + TILE / 2, reach * PX, 'rgba(125,255,168,0.6)', { gap: 3 });
}

function draw(s, now) {
  const W = canvas.width, H = canvas.height;
  ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = '#10131f';
  ctx.fillRect(0, 0, W, H);
  if (!s) return;
  wear(s.mood);
  // The camera moves a whole art pixel at a time, so nothing shimmers as it scrolls.
  const jolt = () => Math.round((Math.random() * 2 - 1) * shake);
  const ox = Math.round(cam.x * PX - W / 2) + jolt(), oy = Math.round(cam.y * PX - H / 2) + jolt();
  const X = (v) => Math.round(v * PX) - ox, Y = (v) => Math.round(v * PX) - oy;
  const inView = (o, pad = 40) => { const x = X(o.x), y = Y(o.y); return x > -pad && y > -pad && x < W + pad && y < H + pad; };
  ctx.drawImage(ground(mood), -ox, -oy);

  // Everything that stands on the ground, drawn back to front so nearer things overlap farther ones.
  const standing = [];
  const stand = (y, paint) => standing.push([y, paint]);
  if (s.core && inView(s.core, 140)) { // gold while it is nobody's or tied, else the colour of the team whose progress is in it
    const c = s.core, { teams, lead } = coreContestants(s); // the sim's own test of who is in the ring
    const col = c.team >= 0 && (teams < 2 || lead >= 0) ? TEAMS[c.team].color : GOLD;
    art.coreRing(X(c.x), Y(c.y), c.prog / CORE_DEF.captureTime, col, now); // flat on the ground: under everything
    stand(c.y, () => art.core(X(c.x), Y(c.y), col, now));
  }
  builder.shown(s.structs);
  for (const st of [...s.structs, ...builder.list()]) { // with what we have ordered, until the server's own takes its place
    if (!inView(st)) continue;
    const x = X(st.cx * CELL), y = Y(st.cy * CELL);
    if (st.type === 'spikes') art.spikes(st, x, y); // flat on the ground: under everything
    else stand(st.y + CELL / 2, () => art[st.type](st, x, y));
    if (st.tier === 2) stand(st.y + CELL / 2 + 0.1, () => art.tier2(x, y)); // over its own structure, under whatever stands in front
    if (st.type === 'shield' && !(st.wait > 0)) art.field(st, x, y, now); // flat too, so it never tints whoever stands behind it
  }
  for (const p of s.pickups) if (inView(p)) stand(p.y, () => art.pickup(p, X(p.x), Y(p.y), now));
  for (const w of s.wrecks) {
    if (!inView(w)) continue;
    stand(w.y, () => art.wreck(X(w.x), Y(w.y)));
    const picker = s.heroes.find((h) => h.alive && h.scavId === w.id && h.scav > 0);
    if (picker) stand(w.y + 1, () => art.ring(X(w.x), Y(w.y), 17, TEAMS[picker.team].color, { turn: picker.scav / SCAV_TIME, a0: -Math.PI / 2, thick: 2 }));
  }
  s.teams.forEach((T, k) => inView(T.ember, 120) && stand(T.ember.y + 12, () => art.ember(k, X(T.ember.x), Y(T.ember.y), T.ember.hp / T.ember.max, T.alive, now)));
  for (const e of s.enemies) if (inView(e)) stand(e.y, () => art.enemy(e, X(e.x), Y(e.y) + ENEMIES[e.type].r * PX * 0.6, now, ashShield(s)));
  for (const h of s.heroes) {
    if (!h.alive) continue;
    const mine = h.i === slot && me.known, p = mine ? me : h;
    // A hero is mid-stride for a moment after it last moved.
    const was = strides.get(h.i);
    if (!was || Math.hypot(p.x - was.x, p.y - was.y) > 0.4) strides.set(h.i, { x: p.x, y: p.y, until: was ? now + 140 : 0 });
    if (inView(p)) stand(p.y, () => art.hero(h, X(p.x), Y(p.y) + 7, mine ? me.aim : h.aim, { walking: now < strides.get(h.i).until, mine, t: now, aegis: s.teams[h.team].aegis > 0 }));
  }
  standing.sort((a, b) => a[0] - b[0]).forEach(([, paint]) => paint());

  s.teams.forEach((T, k) => T.alive && inView(T.ember, 160) && art.glow(X(T.ember.x), Y(T.ember.y) - 8, 90 + 60 * dark, TEAMS[k].color, 0.2));
  const shots = [...s.shots.filter((sh) => !gun.hides(sh.id)), ...gun.shots]; // our own are drawn where we predict them, not where the server last saw them
  nightfall(s, X, Y, shots);
  if (dark > 0.3) for (const e of s.enemies) if (inView(e)) art.eyes(e, X(e.x), Y(e.y) + ENEMIES[e.type].r * PX * 0.6); // a wave is seen coming
  for (const sh of shots) if (inView(sh)) art.shot(sh, X(sh.x), Y(sh.y));
  for (const f of [...s.fx.filter((f) => !spells.hides(f.id)), ...spells.list()]) if (inView(f, 200)) art.fx(f, X(f.x), Y(f.y), f.r * PX);
  for (const p of sparks) if (inView(p)) art.spark(p, X(p.x), Y(p.y));
  if (buildType && slot >= 0) drawGhost(X, Y);
  const home = slot >= 0 && now < alarmUntil ? s.teams[teamOf(slot)].ember : null;
  if (home && !inView(home, 0)) { // our Ember is being hurt out of sight: an arrow at the edge of the open view points the way back
    const dx = home.x - cam.x, dy = home.y - cam.y;
    // The edge is drawn in from the HUD's panels (their sizes are CSS pixels: left 250, right 40, top 200 with its banner and badges, bottom 190), so no panel covers the arrow.
    const rx = Math.max(30, W / 2 - (dx < 0 ? 250 : 40) / zoom), ry = Math.max(30, H / 2 - (dy < 0 ? 200 : 190) / zoom);
    const k = Math.min(rx / Math.abs(dx || 1e-9), ry / Math.abs(dy || 1e-9));
    art.pointer(W / 2 + dx * k, H / 2 + dy * k, Math.atan2(dy, dx), ALARM, now);
  }
  if (touch.used && slot >= 0 && me.known) art.ring(X(me.x), Y(me.y), HEROES[s.heroes[slot].kind].gun.range * PX, 'rgba(255,255,255,0.4)', { gap: 4 }); // how far the automatic gun reaches
}

function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - lastFrame) / 1000);
  lastFrame = now;
  fit();
  if (!latest) return draw(null, now);
  if (!snaps.length) return; // reconnecting: the last picture stays up until the new connection's first snapshot
  // Draw a moment a little behind the newest snapshot: blend the two either side of it.
  const at = timeline.at(now);
  let k = snaps.length - 1;
  while (k > 0 && snaps[k].at > at) k--;
  const a = snaps[k], b = snaps[k + 1], shown = b ? interpolate(a.s, b.s, (at - a.at) / (b.at - a.at)) : a.s;
  follow(dt, shown);
  if (slot >= 0) { // our own gun fires here, on screen at once, and orders each volley from the server, whose copies are hidden when they arrive
    const h = latest.heroes[slot], can = firing && h.alive && me.known && !(h.stun > 0) && latest.phase !== 'over';
    const from = can ? { x: me.x, y: me.y, aim: me.aim, team: h.team } : null, def = HEROES[h.kind];
    if (gun.step(dt, now, from, def.gun, heroFireMult(h), (sh) => !inArena(sh.x, sh.y) || shotHit(latest, sh) !== null)) {
      sound.play(def.gun.name);
      sendInput({ shoot: true });
    }
  }
  spells.step(dt);
  for (const p of sparks) { // they slow as they fly and sink a little, like embers
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vx *= 1 - 2.5 * dt;
    p.vy += (60 - 2.5 * p.vy) * dt;
    p.t -= dt;
  }
  for (let k = sparks.length - 1; k >= 0; k--) if (sparks[k].t <= 0) sparks.splice(k, 1);
  shake = shake < 0.4 ? 0 : shake * 0.5 ** (dt / 0.12); // halves every 120 ms
  draw(shown, now);
  if (slot >= 0 && (mouse.left || mouse.right)) order(); // the hero may have walked a new cell under a held cursor
}

connect();
requestAnimationFrame(frame);
// The HUD and minimap refresh on a clock, not per frame, so they read the same at any frame rate.
setInterval(() => {
  if (!latest || slot < 0) return;
  hud();
  minimap();
}, 100);
