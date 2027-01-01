// The Expedition Gauntlet's screens: the sheet that starts a run, and the one between its stages, which is the
// Waystation while the run goes on and the score once it is over.
// As in hud.js: nodes are built with createElement and textContent only, no colour is written here, and nothing
// talks to the server. What the player asks for goes out through callbacks.
import { el, clear, btn, buildShareUrl, copyText, formatDuration, heroAspectLabel, leaderboardCells, sortLeaderboard } from './hud.js';
import { BLESSINGS, STAGES, STAGE_NIGHTS, VOWS, VOW_SCORE, WAYSTATION, expeditionActionError, scoreExpedition } from './expedition.js';
import { ENEMIES, HEROES, MAPS, RELICS, TEAM_SIZE } from './sim.js';

const EMBER = 1500;
const plural = (n, one) => `${n} ${n === 1 ? one : one + 's'}`;

/** What the server said no with, in words: the `error` of an expeditionResult and the `why` of a denied startExpedition. */
const NOTES = {
  bad: 'That could not be done.', closed: 'The Waystation is closed.', seat: 'Take a seat first.', done: 'That is already done.',
  offer: 'That is not on offer here.', not_host: 'Only the host can do that.', whole: 'The Ember is whole already.',
  salvage: 'Not enough Salvage.', busy: 'Too many orders at once. Try again.', key: 'The server did not know this browser. Reload the page.',
  full: 'The server has no room for another run right now.', rooms: 'Too many rooms are open on your network. Leave one, or try again soon.',
};
export const expeditionNote = (code) => (Object.hasOwn(NOTES, code) ? NOTES[code] : 'The server said no.');

/** A row of buttons of which one is chosen. */
function pick(options, value, onPick) {
  const row = el('div', 'expRow'), buttons = options.map(([v, label]) => btn(label, () => choose(v)));
  function choose(v) {
    options.forEach(([o], i) => {
      buttons[i].setAttribute('aria-pressed', String(o === v));
      buttons[i].classList.toggle('selected', o === v);
    });
    onPick(v);
  }
  row.append(...buttons);
  choose(value);
  return row;
}
function section(title, ...nodes) {
  const box = el('section', 'expBox');
  box.append(el('h3', '', title), ...nodes);
  return box;
}

/**
 * createExpeditionSheet({ container, art, callbacks }) -> { update({ week, choices, slot }), board(entries), status(text) }
 *   art.portrait(kind, team, frame, aspect) -> canvas
 *   callbacks: onLaunch({ weekly, slot, public, maxPlayers, passcode }), onClose()
 */
export function createExpeditionSheet({ container, art, callbacks }) {
  let weekly = true, friends = false, slot = 0;
  const about = el('p', '', '');
  const heroes = el('div', 'expRow');
  const players = el('select');
  for (let n = 2; n <= TEAM_SIZE; n++) players.append(Object.assign(el('option', '', `Up to ${n} players`), { value: String(n) }));
  players.value = String(TEAM_SIZE);
  players.setAttribute('aria-label', 'Players');
  const listed = Object.assign(el('input'), { type: 'checkbox' }), pass = Object.assign(el('input'), { type: 'text', maxLength: 64, placeholder: 'No passcode' });
  const listedBox = el('label', 'tick'), passBox = el('label', 'field');
  listedBox.append(listed, el('span', '', 'Show in the room list'));
  passBox.append(el('span', 'fieldLabel', 'Passcode'), pass);
  const company = el('div', 'expRow');
  company.append(players, listedBox, passBox);
  const status = el('p', 'status bad'), board = el('div'), week = el('h3');
  status.setAttribute('role', 'status');

  const head = el('div', 'campHead');
  head.append(el('h2', '', 'Expedition'), btn('Close', callbacks.onClose, 'close'));
  const run = pick([[true, 'Weekly Expedition'], [false, 'Free run']], weekly, (v) => {
    weekly = v;
    about.textContent = v ? 'The same maps, Tyrants and offers for everybody this week. Your score goes on the board below.' : 'A new run every time. It is not ranked.';
  });
  const who = pick([[false, 'Alone, with four bots'], [true, 'With friends']], friends, (v) => {
    friends = v;
    company.hidden = !v;
  });
  const boardBox = el('section', 'expBox');
  boardBox.append(week, board);
  container.append(
    head,
    el('p', '', `${STAGES} stages of ${STAGE_NIGHTS} nights, each on another map. All of you guard one Ember against the AI, and a Tyrant comes on the last night of every stage. Your Relics, and the wounds of the Ember, go with you. Your structures stay behind. Between stages you rest at a Waystation. If the Ember falls, the run is over.`),
    section('Run', run, about), section('Your hero', heroes), section('Party', who, company),
    btn('Start the Expedition', () => callbacks.onLaunch({ weekly, slot, public: friends && listed.checked, maxPlayers: friends ? Number(players.value) : 1, passcode: friends ? pass.value : '' }), 'primary expGo'),
    status, boardBox,
  );

  return {
    /** choices: the kind and Aspect picked for each of Team Amber's seats on hero select. */
    update(view) {
      slot = view.slot;
      status.textContent = '';
      week.textContent = `Board of ${view.week}`;
      const cards = view.choices.map(({ kind, aspect }, i) => {
        const b = btn('', () => {
          slot = i;
          cards.forEach((c, k) => c.setAttribute('aria-pressed', String(k === i)));
        }, 'expHero');
        b.append(art.portrait(kind, 0, 0, aspect), el('span', '', HEROES[kind].name));
        b.title = heroAspectLabel(kind, aspect);
        b.setAttribute('aria-pressed', String(i === slot));
        return b;
      });
      clear(heroes).append(...cards);
    },
    status(text) { status.textContent = text; },
    board(entries) {
      const rows = sortLeaderboard(entries).slice(0, 10).map(leaderboardCells);
      if (!rows.length) return void clear(board).append(el('p', 'empty', 'Nobody has finished a run this week.'));
      const table = el('table'), headRow = el('tr'), top = el('thead'), body = el('tbody');
      headRow.append(...['#', 'Player', 'Hero', 'Nights', 'Score', 'Time'].map((t) => el('th', '', t)));
      top.append(headRow);
      for (const r of rows) {
        const tr = el('tr');
        tr.append(...[r.rank, r.player, r.hero, r.wave, r.score, r.time].map((t) => el('td', '', t)));
        body.append(tr);
      }
      table.append(top, body);
      clear(board).append(table);
    },
  };
}

/**
 * createExpeditionCamp({ container, unlocks, art, callbacks }) -> { update(run, { slot, host, names, invite, baseUrl, rematch }), tick() }
 *   run      the lobby's expedition: the run's record, `ready`, the slots ready to set out, and `leaves`, the seconds until it goes on without a host who is not
 *   tick     counts those seconds down; call it about once a second
 *   names    who plays each of the five heroes: 'You', a player's name, or '' for a bot
 *   invite   the room's code when friends may join, else ''
 *   unlocks  the client's own strip of the trophies this run unlocked, which it keeps up to date
 *   art      portrait as above, and relicBadge(id, kit) -> canvas
 *   callbacks: onAction(action), onNewRun(), onLeave(), onKick(slot) (the host's, of a player the Waystation waits for)
 */
export function createExpeditionCamp({ container, unlocks, art, callbacks }) {
  let shown = '', at = '', give = null, take = null, view = null, leaves = 0;
  const late = el('div', 'expRow expLate'), lateText = el('p'); // kept through a redraw, and counted down without one
  const act = (action) => callbacks.onAction(action);

  const relicLine = (id, kit) => {
    const text = el('span');
    text.append(el('b', '', RELICS[id].name), el('small', '', RELICS[id].text));
    return [art.relicBadge(id, kit), text];
  };
  /** A button that says why it cannot be pressed. */
  const deal = (label, action, title = '') => {
    const { run, slot, host } = view, error = expeditionActionError(run, slot, action, host), b = btn(label, () => act(action));
    b.disabled = error !== null;
    b.title = error ? expeditionNote(error) : title;
    return b;
  };
  const card = (name, text, button) => {
    const box = el('div', 'expCard');
    box.append(el('b', '', name), el('p', 'note', text), button);
    return box;
  };

  function route(run) {
    const list = el('ol', 'expRoute');
    for (let i = 0; i < STAGES; i++) {
      const cleared = i < run.felled, lost = run.status === 'lost' && i === run.stage, next = run.status === 'waystation' && i === run.stage + 1;
      const stop = el('li', cleared ? 'done' : lost ? 'lost' : next ? 'next' : '');
      stop.append(
        el('b', '', `Stage ${i + 1}: ${MAPS[run.maps[i]].name}`), el('span', '', `Tyrant: ${ENEMIES[run.tyrants[i]].name}`),
        el('em', '', cleared ? 'Cleared' : lost ? 'Lost here' : next ? 'Next' : run.status === 'lost' ? 'Not reached' : 'Ahead'),
      );
      list.append(stop);
    }
    return list;
  }
  function party(run, names, ready) {
    const list = el('ul', 'expParty');
    run.kit.forEach((kit, i) => {
      const row = el('li'), relics = el('span', 'expRelics');
      relics.append(...kit.relics.map((id) => art.relicBadge(id, kit)));
      if (!kit.relics.length) relics.append(el('em', '', 'No Relics'));
      row.append(art.portrait(kit.kind, 0, 0, kit.aspect), el('b', '', HEROES[kit.kind].name), el('span', '', names[i] || 'Bot'), relics);
      if (ready) {
        const state = el('div', 'expRow');
        if (view.host && names[i] && i !== view.slot) state.append(btn('Kick', () => callbacks.onKick(i), 'kick'));
        state.append(el('em', !names[i] || ready.includes(i) ? 'good' : '', !names[i] || ready.includes(i) ? 'Ready' : 'Not ready'));
        row.append(state);
      }
      list.append(row);
    });
    return list;
  }
  const carried = (run) => [...run.blessings.map((id) => BLESSINGS[id]), ...run.vows.map((id) => VOWS[id])].map((row) => `${row.name}: ${row.text}`);

  function waystation() {
    const { run, slot, host, names, invite } = view, { offers } = run, kit = run.kit[slot], done = offers.reforged[slot];
    const head = el('div', 'campHead');
    head.append(el('h2', '', 'Waystation'), el('span', '', `Stage ${run.stage + 1} of ${STAGES} is cleared. ${ENEMIES[run.tyrants[run.stage]].name} is down.`), el('b', 'expSalvage', `${run.salvage} Salvage (+${run.earned})`));

    const forge = section('Relic Reforge');
    if (done) forge.append(el('p', 'note', 'You have reforged a Relic here. You can do it again at the next Waystation.'));
    else if (!kit.relics.length) forge.append(el('p', 'note', 'You hold no Relic to swap.'));
    else {
      const swap = deal('Swap', { type: 'reforge', give, take });
      swap.disabled = !(give && take);
      swap.title = '';
      const column = (title, ids, chosen, set) => {
        const box = el('div', 'expChoices');
        box.append(el('b', '', title), ...ids.map((id) => {
          const b = btn('', () => { set(id); draw(); }, 'expRelic');
          b.append(...relicLine(id, kit));
          b.dataset.id = `${title}:${id}`;
          b.setAttribute('aria-pressed', String(id === chosen));
          return b;
        }));
        return box;
      };
      const pair = el('div', 'expPair');
      pair.append(column('Give', kit.relics, give, (id) => (give = id)), column('Take', offers.relics[slot], take, (id) => (take = id)));
      forge.append(el('p', 'note', 'Swap one of your Relics for one of these three. It is free, once for each hero. An empowered Relic stays empowered.'), pair, swap);
    }

    const blessings = el('div', 'expCards'), vows = el('div', 'expCards');
    for (const id of offers.blessings) blessings.append(card(BLESSINGS[id].name, BLESSINGS[id].text, run.blessings.includes(id) ? el('em', 'good', 'Bought') : deal(`Buy: ${BLESSINGS[id].cost} Salvage`, { type: 'bless', id })));
    for (const id of offers.vows) vows.append(card(VOWS[id].name, VOWS[id].text, run.vows.includes(id) ? el('em', 'good', 'Sworn') : deal('Swear it', { type: 'vow', id })));
    const fire = el('div', 'expRow');
    fire.append(el('b', '', `Ember ${run.ember} / ${EMBER}`), deal(`Mend ${WAYSTATION.kindle}: ${WAYSTATION.kindleCost} Salvage`, { type: 'kindle' }));
    const right = el('div', 'expSide'), have = carried(run);
    right.append(
      ...(host ? [] : [el('p', 'note', 'The host spends the Salvage and swears the Vows, for everybody.')]),
      section('Kindling', fire),
      section('Barge Blessings', el('p', 'note', 'Each one lasts for the rest of the run.'), blessings),
      section('Shroud Vows', el('p', 'note', `A curse for the rest of the run. Each hero can hold one more Relic, and the score is multiplied by ${VOW_SCORE}. One at each Waystation.`), vows),
      ...(have.length ? [section('With you', ...have.map((text) => el('p', 'note', text)))] : []),
    );

    const left = el('div', 'expSide'), cols = el('div', 'expCols');
    left.append(forge, section('Your party', party(run, names, run.ready)));
    cols.append(left, right);
    const mine = run.ready.includes(slot), waiting = names.filter((name, i) => name && !run.ready.includes(i)).length, foot = el('div', 'expRow');
    const go = btn(mine ? `Waiting for ${plural(waiting, 'player')}. Not ready yet?` : 'Set out', () => act({ type: 'ready', on: !mine }), mine ? '' : 'primary');
    go.dataset.id = 'go';
    const share = invite && btn('Copy the invite link', async () => {
      const url = buildShareUrl(view.baseUrl, invite);
      share.textContent = (await copyText(url)) ? 'Link copied' : url;
    });
    foot.append(go, ...(invite ? [share] : []), btn('Leave the run', callbacks.onLeave, 'leave'));
    return [head, route(run), cols, foot];
  }

  function ending() {
    const { run, slot, names, rematch } = view, score = scoreExpedition(run), won = run.status === 'won';
    const head = el('div', 'campHead');
    head.append(el('h2', won ? '' : 'bad', won ? 'Expedition complete' : 'The Ember is lost'), el('span', '', `${run.week ? `Weekly Expedition ${run.week}` : 'Free run'} · ${plural(run.nights, 'night')} held in ${formatDuration(run.seconds)}`));
    const sum = el('table', 'expScore'), body = el('tbody');
    const line = (label, value, cls = '') => {
      const tr = el('tr', cls);
      tr.append(el('td', '', label), el('td', '', value));
      body.append(tr);
    };
    for (const p of score.parts) line(p.label, String(p.points));
    if (run.vows.length) line(plural(run.vows.length, 'Shroud Vow'), `x ${score.mult}`);
    line('Score', String(score.total), 'total');
    sum.append(body);
    const relics = el('div', 'expChoices'), kit = run.kit[slot], have = carried(run);
    for (const id of kit.relics) {
      const row = el('div', 'expRelic');
      row.append(...relicLine(id, kit));
      relics.append(row);
    }
    if (!kit.relics.length) relics.append(el('p', 'note', 'None this time.'));
    const left = el('div', 'expSide'), right = el('div', 'expSide'), cols = el('div', 'expCols'), foot = el('div', 'expRow');
    left.append(section('Score', sum), section('Your party', party(run, names)));
    right.append(section('Your Relics', relics), ...(have.length ? [section('Blessings and Vows', ...have.map((text) => el('p', 'note', text)))] : []));
    cols.append(left, right);
    foot.append(btn(rematch?.needed > 1 ? `${rematch.voted ? 'Voted' : 'New run'} (${rematch.votes}/${rematch.needed})` : 'New run', callbacks.onNewRun, 'primary'), btn('Main menu', callbacks.onLeave));
    return [head, route(run), cols, foot];
  }

  function draw() {
    const held = container.contains(document.activeElement) ? document.activeElement.dataset.id : undefined;
    const [head, stops, ...rest] = view.run.status === 'waystation' ? waystation() : ending();
    late.hidden = !leaves;
    clear(late).append(lateText, ...(view.host ? [btn('More time', () => act({ type: 'ready', on: false }))] : []));
    if (view.host) late.lastChild.dataset.id = 'more';
    tick();
    clear(container).append(head, late, stops, unlocks, ...rest);
    if (held) [...container.querySelectorAll('button')].find((b) => b.dataset.id === held)?.focus(); // a redraw leaves the keyboard where it was
  }

  function tick() {
    if (!leaves) return;
    const left = Math.max(0, Math.ceil((leaves - performance.now()) / 1000));
    lateText.textContent = view.host ? `Everybody else is ready. The run goes on in ${left} s, ready or not.` : `Waiting for the host. The run goes on in ${left} s, ready or not.`;
  }

  return {
    tick,
    update({ leaves: seconds, ...run }, seat) {
      leaves = seconds === undefined ? 0 : performance.now() + seconds * 1000;
      tick();
      const now = JSON.stringify([run, seat, leaves > 0]), stop = `${run.seed}:${run.stage}:${run.status}`;
      if (now === shown) return;
      const arrived = stop !== at;
      if (arrived) give = take = null;
      [shown, at, view] = [now, stop, { run, ...seat }];
      draw();
      if (arrived) container.focus(); // so the next Tab lands on the sheet's first button, not on the HUD's behind it
    },
  };
}
