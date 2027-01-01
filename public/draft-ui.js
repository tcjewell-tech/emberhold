// The draft's screen: the maps with their votes, a row per team filling in, the heroes, whose turn it is and the clock.
// It draws the view the server sends (draft.js draftView) and only asks: the server says what happened.
import { ALL_HERO_IDS, HEROES, HERO_ASPECTS, MAPS, TEAMS, TEAM_SIZE, teamOf } from './sim.js';
import { el, btn } from './hud.js';

/**
 * portrait(kind, team, aspect): a canvas of the hero. extra: a node kept at the foot (the loadouts).
 * callbacks: onVote(map), onChoose(kind, aspect), onLock(kind, aspect), onLeave().
 */
export function createDraftUI({ container, portrait, extra = null, callbacks = {} }) {
  const root = el('section', 'draftScreen');
  const title = el('h2');
  const clock = el('b', 'draftClock');
  const head = el('div', 'draftHead');
  head.append(title, clock, btn('Leave room', () => callbacks.onLeave?.())); // the sheet covers the room's own button, and Escape does not close it
  const note = el('p', 'note');
  note.setAttribute('role', 'status');
  const maps = el('div', 'draftMaps');
  const teams = el('div', 'draftTeams');
  const heroes = el('div', 'draftHeroes');
  const foot = el('div', 'draftFoot');
  root.append(head, note, maps, teams, heroes, foot);
  if (extra) root.append(extra);
  container.append(root);
  let view = null, drawn = '';

  const teamName = (k) => `Team ${TEAMS[k].name}`;
  const nameAt = (slot) => (slot === view.you ? 'You' : view.players[slot]?.name ?? 'Bot');

  /** A button that keeps the keyboard's place through a redraw. */
  function key(id, label, onClick, cls) {
    const b = btn(label, onClick, cls);
    b.dataset.key = id;
    return b;
  }

  function headline() {
    const { phase, turn } = view;
    if (phase === 'map') return 'Vote for a map';
    if (!turn) return 'The match is starting';
    if (turn.slot === view.you) return turn.ban ? 'Your ban: one hero nobody may play' : 'Your pick';
    return `${teamName(teamOf(turn.slot))}: ${nameAt(turn.slot)} ${turn.ban ? 'bans' : 'picks'}`;
  }

  function drawMaps() {
    if (view.phase !== 'map') return maps.replaceChildren(el('p', '', `Map: ${MAPS[view.map].name}`));
    maps.replaceChildren(...view.maps.map((id, i) => {
      const votes = view.votes[i];
      const b = key(`map${i}`, `${MAPS[id].name} · ${votes} ${votes === 1 ? 'vote' : 'votes'}`, () => callbacks.onVote?.(i), 'draftMap');
      b.setAttribute('aria-pressed', String(view.vote === i));
      b.disabled = view.you < 0;
      return b;
    }));
  }

  function drawTeams() {
    teams.replaceChildren(...Array.from({ length: view.teams }, (_, team) => {
      const row = el('div', 'draftTeam');
      row.style.setProperty('--team', TEAMS[team].color);
      row.append(el('b', 'teamName', teamName(team)));
      for (let k = 0; k < TEAM_SIZE; k++) {
        const slot = team * TEAM_SIZE + k, pick = view.picks[slot], cell = el('div', 'draftSeat');
        cell.classList.toggle('turn', view.turn?.slot === slot);
        cell.classList.toggle('mine', view.you === slot);
        if (pick) cell.append(portrait(pick.kind, team, pick.aspect));
        cell.append(el('span', '', view.players[slot] ? `${nameAt(slot)}${view.players[slot].gone ? ' (gone)' : ''}` : 'Bot'), el('em', '', pick ? HEROES[pick.kind].name : '…'));
        row.append(cell);
      }
      return row;
    }));
  }

  /** The hero shown as ours: the ban pointed at on our banning turn, else our pick or the one we mean to have. */
  const current = () => (view.turn?.ban && view.turn.slot === view.you
    ? view.hover && { kind: view.hover, aspect: 0 }
    : view.picks[view.you] ?? view.choice);

  function drawHeroes() {
    const mine = current(), team = view.you < 0 ? 0 : teamOf(view.you), banning = view.turn?.ban && view.turn.slot === view.you;
    heroes.replaceChildren(...ALL_HERO_IDS.map((kind) => {
      const banned = view.bans.includes(kind);
      const taken = !banning && Object.entries(view.picks).some(([slot, p]) => Number(slot) !== view.you && teamOf(Number(slot)) === team && p.kind === kind);
      const b = key(`hero-${kind}`, '', () => callbacks.onChoose?.(kind, mine?.kind === kind ? mine.aspect : 0), 'draftHero');
      b.append(portrait(kind, team, mine?.kind === kind ? mine.aspect : 0), el('span', '', HEROES[kind].name));
      if (banned || (taken && view.you >= 0)) b.append(el('em', '', banned ? 'Banned' : 'Taken'));
      b.setAttribute('aria-pressed', String(mine?.kind === kind));
      b.disabled = view.you < 0 || banned || taken || Boolean(view.picks[view.you]);
      return b;
    }));
  }

  function drawFoot() {
    const mine = current(), turn = view.turn?.slot === view.you ? view.turn : null;
    const parts = [];
    if (mine && !turn?.ban) {
      const aspects = HERO_ASPECTS[mine.kind].map((a, i) => {
        const b = key(`aspect${i}`, i ? a.name : 'Standard', () => callbacks.onChoose?.(mine.kind, i), 'aspect');
        b.title = a.desc;
        b.setAttribute('aria-pressed', String(mine.aspect === i));
        b.disabled = view.you < 0 || Boolean(view.picks[view.you]);
        return b;
      });
      parts.push(el('span', 'fieldLabel', 'Aspect'), ...aspects);
    }
    if (turn) {
      const lock = key('lock', mine ? `${turn.ban ? 'Ban' : 'Lock in'} ${HEROES[mine.kind].name}` : turn.ban ? 'Point at a hero to ban' : 'Choose a hero',
        () => mine && callbacks.onLock?.(mine.kind, mine.aspect), 'primary');
      lock.disabled = !mine || view.bans.includes(mine.kind);
      parts.push(lock);
    }
    foot.replaceChildren(...parts);
  }

  return {
    update(next) {
      view = next;
      clock.textContent = view.phase === 'done' ? '' : `${view.clock} s`;
      const sig = JSON.stringify({ ...view, clock: 0 }); // the clock alone does not redraw the rest
      if (sig === drawn) return;
      drawn = sig;
      const focus = document.activeElement?.dataset?.key;
      title.textContent = headline();
      note.textContent = view.you < 0 ? 'You are watching. You get a bot\'s seat when the match starts.'
        : [view.bans.length && `Banned: ${view.bans.map((k) => HEROES[k].name).join(', ')}.`,
          view.phase !== 'map' && !view.picks[view.you] && !view.turn?.ban && 'Point at a hero early: if your time runs out you get it.'].filter(Boolean).join(' ');
      drawMaps();
      drawTeams();
      drawHeroes();
      drawFoot();
      if (focus) root.querySelector(`[data-key="${focus}"]`)?.focus?.();
    },
  };
}
