// The campaign's cutscene player: the letterbox, the chapter card and the speaker over a live match, and the camera that
// goes to where the scene is. The match itself is the picture: the server holds it still while `campaign.cutscene` is in
// the snapshot, and this module only frames it. Nine scenes of Book II have a painted plate instead, between the bars.
//
// createCutscenePlayer builds its DOM the way hud.js does (createElement and textContent only) and returns
// { root, update(cutscene, { isHost }), skip(), destroy() }. cutsceneCamera is pure. Nothing here reads the clock.
import { SPEAKERS } from './campaign-lore.js';
import { THAW_SCENES, drawCutsceneBackdrop, drawPortrait } from './campaign-art.js';

/** Milliseconds for the camera to cover about two thirds of what is left of the way. */
export const CUTSCENE_CAMERA_MS = 450;
const PORTRAIT_PX = 64;
const PLATE_MS = 66, PLATE_AREA = 480 * 270; // a plate is painted 15 times a second, on about this many pixels whatever the shape of the window

/**
 * Where the camera is after dtMs more of a cutscene: `from` ({ x, y } in world units, other fields kept) eased towards
 * (cutscene.camX, cutscene.camY), quickly at first and settling. It snaps when within half a unit. With no cutscene, or
 * one with no finite target, it gives a copy of `from` unchanged. Never changes `from`.
 */
export function cutsceneCamera(cutscene, from, dtMs) {
  const at = { ...from, x: Number.isFinite(from?.x) ? from.x : 0, y: Number.isFinite(from?.y) ? from.y : 0 };
  if (!cutscene || !Number.isFinite(cutscene.camX) || !Number.isFinite(cutscene.camY)) return at;
  if (!Number.isFinite(from?.x) || !Number.isFinite(from?.y)) return { ...at, x: cutscene.camX, y: cutscene.camY }; // nowhere to ease from
  const dx = cutscene.camX - at.x, dy = cutscene.camY - at.y;
  const k = dtMs > 0 ? 1 - Math.exp(-dtMs / CUTSCENE_CAMERA_MS) : 0;
  if (Math.hypot(dx, dy) * (1 - k) < 0.5) return { ...at, x: cutscene.camX, y: cutscene.camY };
  return { ...at, x: at.x + dx * k, y: at.y + dy * k };
}

/** How much of a cutscene is left, 1 down to 0: ttl over maxTtl. A cutscene with no length counts as all of it. */
export function cutsceneProgress(cutscene) {
  if (!cutscene || !(cutscene.maxTtl > 0) || !Number.isFinite(cutscene.ttl)) return 1;
  return Math.max(0, Math.min(1, cutscene.ttl / cutscene.maxTtl));
}

/** The name and title to show for a speaker key. A key SPEAKERS does not have is shown as itself. */
export function cutsceneSpeaker(key) {
  if (typeof key !== 'string' || !key) return null;
  const who = Object.hasOwn(SPEAKERS, key) ? SPEAKERS[key] : null;
  return { id: key, name: who?.name ?? key, title: who?.title ?? '', color: who?.colorToken ?? '--gold' };
}

// The player's own rules, in the page's tokens only (no colour is written here). They go in a <style> at the head of
// <head>, before the page's stylesheet, so the page can override any of them.
export const CUTSCENE_CSS = `
.cutscene { position: fixed; inset: 0; z-index: 40; display: grid; grid-template: auto 1fr auto / minmax(0, 1fr) /* else a long title is wider than a phone, and pushes Skip off it */; pointer-events: none; font-family: var(--pix, monospace); color: var(--text); }
.cutscene[hidden] { display: none; }
.cutsceneBar { background: var(--film); min-height: 12vh; display: flex; align-items: center; gap: var(--s16, 16px); padding: var(--s8, 8px) var(--s24, 24px); }
.cutsceneStage { position: relative; min-height: 0; overflow: hidden; }
.cutscenePlate { position: absolute; inset: 0; width: 100%; height: 100%; image-rendering: pixelated; }
.cutscenePlate[hidden] { display: none; }
.cutsceneTop { border-bottom: var(--in, 2px) solid var(--edge); justify-content: space-between; }
.cutsceneBottom { border-top: var(--in, 2px) solid var(--edge); }
.cutsceneHeading { display: flex; flex-direction: column; gap: var(--s4, 4px); min-width: 0; }
.cutsceneTitle { margin: 0; font-size: var(--l, 32px); color: var(--gold); text-transform: uppercase; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.cutsceneSub { margin: 0; font-size: var(--m, 16px); color: var(--dim); }
.cutscenePortrait { width: ${PORTRAIT_PX}px; height: ${PORTRAIT_PX}px; image-rendering: pixelated; border: var(--in, 2px) solid var(--edge); background: var(--panel); flex: none; }
.cutsceneWho { display: flex; flex-direction: column; gap: var(--s2, 2px); min-width: 0; flex: 1; }
.cutsceneName { font-size: var(--m, 16px); color: var(--speaker, var(--gold)); }
.cutsceneRole { font-size: var(--s, 12px); color: var(--dim); }
.cutsceneTrack { height: var(--s4, 4px); background: var(--panel); border: 1px solid var(--edge); }
.cutsceneFill { height: 100%; background: var(--gold); width: 100%; }
.cutsceneSkip { pointer-events: auto; flex: none; }
.cutsceneHint { font-size: var(--s, 12px); color: var(--dim); flex: none; }
`;
const STYLE_ID = 'cutsceneStyle';

function el(doc, tag, className, text) {
  const node = doc.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

/** Put CUTSCENE_CSS in the document once, ahead of the page's own stylesheet. Does nothing where there is no <head>. */
function installStyle(doc) {
  const head = doc?.head;
  if (!head || typeof doc.getElementById !== 'function' || doc.getElementById(STYLE_ID)) return;
  const style = el(doc, 'style', '', CUTSCENE_CSS);
  style.id = STYLE_ID;
  if (typeof head.prepend === 'function') head.prepend(style); else head.append(style);
}

/**
 * The cutscene overlay. container: the element it is added to. callbacks.onSkip(): the host pressed Skip (the client
 * sends the host action). document: the document to build with (default: the page's).
 *
 * update(cutscene, { isHost, now }): show `campaign.cutscene` ({ id, title, subtitle, speaker, ttl, maxTtl, skippable });
 * undefined or null hides it. Only the host of a skippable scene gets the Skip button; anyone else is told who can skip.
 * `now` (ms, optional) makes the portrait blink and moves a plate. The DOM is touched only where something changed.
 * skip(): what the Skip button does, for the keys and a controller; false if this player cannot.
 * destroy(): take it out of the page.
 */
export function createCutscenePlayer({ container, callbacks = {}, document: doc = globalThis.document } = {}) {
  installStyle(doc);
  const root = el(doc, 'div', 'cutscene');
  root.setAttribute('role', 'region');
  root.setAttribute('aria-label', 'Cutscene');
  root.hidden = true;

  const top = el(doc, 'div', 'cutsceneBar cutsceneTop');
  const heading = el(doc, 'div', 'cutsceneHeading');
  const title = el(doc, 'h2', 'cutsceneTitle');
  const sub = el(doc, 'p', 'cutsceneSub');
  heading.append(title, sub);
  const skip = el(doc, 'button', 'btn cutsceneSkip', 'Skip');
  skip.type = 'button';
  skip.append(el(doc, 'span', 'keyhint', ' (Esc)'));
  skip.hidden = true;
  const hint = el(doc, 'span', 'cutsceneHint', 'The host can skip');
  hint.hidden = true;
  top.append(heading, skip, hint);

  const stage = el(doc, 'div', 'cutsceneStage');
  const plate = el(doc, 'canvas', 'cutscenePlate');
  plate.setAttribute('aria-hidden', 'true');
  plate.hidden = true;
  stage.append(plate);

  const bottom = el(doc, 'div', 'cutsceneBar cutsceneBottom');
  const portrait = el(doc, 'canvas', 'cutscenePortrait');
  portrait.width = PORTRAIT_PX; portrait.height = PORTRAIT_PX;
  portrait.setAttribute('aria-hidden', 'true');
  portrait.hidden = true;
  const who = el(doc, 'div', 'cutsceneWho');
  const name = el(doc, 'span', 'cutsceneName');
  const role = el(doc, 'span', 'cutsceneRole');
  const track = el(doc, 'div', 'cutsceneTrack');
  const fill = el(doc, 'div', 'cutsceneFill');
  track.append(fill);
  who.append(name, role, track);
  bottom.append(portrait, who);

  root.append(top, stage, bottom);
  container?.append(root);

  /** Skip the scene, if this player can. Returns whether they could. */
  const onSkip = () => {
    if (root.hidden || skip.hidden) return false;
    callbacks.onSkip?.();
    return true;
  };
  skip.addEventListener('click', onSkip);

  // What is on screen now, so that update writes only what differs.
  const shown = { id: undefined, title: null, sub: null, speaker: undefined, pct: -1, skip: null, blink: null, frame: null };
  const text = (node, key, value) => { if (shown[key] !== value) { shown[key] = value; node.textContent = value; node.hidden = !value; } };
  const paint = (speaker, now) => {
    const ctx = typeof portrait.getContext === 'function' ? portrait.getContext('2d') : null;
    if (ctx) drawPortrait(ctx, speaker, 0, 0, PORTRAIT_PX, { t: now });
  };

  // The plate's clock starts with the scene, so a player who comes in late sees it as far on as everyone else does.
  let began = 0;
  const paintPlate = (id, now) => {
    const ctx = typeof plate.getContext === 'function' ? plate.getContext('2d') : null;
    if (!ctx) return;
    const w = stage.clientWidth || 480, h = stage.clientHeight || 270, k = Math.min(1, Math.sqrt(PLATE_AREA / (w * h))), pw = Math.round(w * k), ph = Math.round(h * k);
    if (plate.width !== pw) plate.width = pw;
    if (plate.height !== ph) plate.height = ph;
    drawCutsceneBackdrop(ctx, id, pw, ph, now - began);
  };

  return {
    root,
    skip: onSkip,
    update(cutscene, { isHost = false, now = 0 } = {}) {
      if (!cutscene) {
        if (!root.hidden) root.hidden = true;
        shown.id = undefined;
        return;
      }
      if (root.hidden) root.hidden = false;
      const clock = Number.isFinite(now) ? now : 0, painted = THAW_SCENES.includes(cutscene.id);
      if (shown.id !== cutscene.id) {
        shown.id = cutscene.id; shown.frame = null; plate.hidden = !painted;
        began = clock - (1 - cutsceneProgress(cutscene)) * (cutscene.maxTtl > 0 ? cutscene.maxTtl : 0) * 1000;
      }
      const frame = Math.floor(clock / PLATE_MS);
      if (painted && shown.frame !== frame) { shown.frame = frame; paintPlate(cutscene.id, clock); }
      text(title, 'title', typeof cutscene.title === 'string' ? cutscene.title : '');
      text(sub, 'sub', typeof cutscene.subtitle === 'string' ? cutscene.subtitle : '');

      const speaker = cutsceneSpeaker(cutscene.speaker), blink = Math.floor(clock / 140);
      if (shown.speaker !== speaker?.id) {
        shown.speaker = speaker?.id;
        portrait.hidden = !speaker; who.hidden = !speaker && !(cutscene.maxTtl > 0);
        name.textContent = speaker?.name ?? ''; role.textContent = speaker?.title ?? ''; role.hidden = !speaker?.title;
        who.style?.setProperty?.('--speaker', `var(${speaker?.color ?? '--gold'})`);
        shown.blink = null;
      }
      if (speaker && shown.blink !== blink) { shown.blink = blink; paint(speaker.id, now); }

      const pct = Math.round(cutsceneProgress(cutscene) * 100);
      if (shown.pct !== pct) { shown.pct = pct; fill.style?.setProperty?.('width', `${pct}%`); }

      const can = cutscene.skippable === true ? (isHost ? 'host' : 'guest') : 'none';
      if (shown.skip !== can) { shown.skip = can; skip.hidden = can !== 'host'; hint.hidden = can !== 'guest'; }
    },
    destroy() {
      skip.removeEventListener?.('click', onSkip);
      root.remove?.();
    },
  };
}
