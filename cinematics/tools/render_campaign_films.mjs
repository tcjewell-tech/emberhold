// Renders the four campaign films from compositions/*.html to public/*.mp4, with no window and no HyperFrames.
//   node cinematics/tools/render_campaign_films.mjs [film ...] [--stills <folder>] [--at <seconds>[,<seconds>]]
// It serves this folder on 127.0.0.1, opens each composition in headless Chrome or Edge over the DevTools
// protocol, steps it one frame at a time and pipes the canvas to ffmpeg. The same input gives the same frames.
// --stills also writes each film's showcase frame as <folder>/<film>.png; with --at it writes only the frames at
// those times (<film>@<seconds>.png) and no MP4. Needs ffmpeg and Chrome or Edge (CHROME_PATH names another).
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join, resolve, sep } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..'), PUBLIC = resolve(ROOT, '..', 'public'), FPS = 30;
const SHOWCASE = { crossing: 9.4, greenstep: 17, hearthwell: 17.2, citadel: 19 }; // each film's showcase frame, in seconds
const BROWSERS = [process.env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/microsoft-edge'];
const TYPES = { '.js': 'text/javascript', '.png': 'image/png', '.ttf': 'font/ttf' };
// The films use one paused GSAP timeline with one tween (PX.film). This stands in for it, so no frame waits on a CDN.
const GSAP = 'window.gsap = { timeline: () => { const tw = []; return { to(o, v) { tw.push([o, v]); return this; }, seek(t) { for (const [o, v] of tw) { o.t = v.t * Math.min(1, Math.max(0, t / v.duration)); v.onUpdate(); } return this; } }; } };';

const args = process.argv.slice(2), flag = (name) => { const i = args.indexOf(name); return i < 0 ? null : args.splice(i, 2)[1]; };
const stills = flag('--stills'), at = flag('--at')?.split(',').map(Number), films = args.length ? args : Object.keys(SHOWCASE);
for (const id of films) if (!existsSync(join(ROOT, 'compositions', `${id}.html`))) throw new Error(`no composition "${id}"`);
if (at && !stills) throw new Error('--at needs --stills <folder>');
const exe = BROWSERS.find((p) => p && existsSync(p));
if (!exe) throw new Error('found no Chrome or Edge: set CHROME_PATH');

async function hostPage(id) {
  const html = (await readFile(join(ROOT, 'compositions', `${id}.html`), 'utf8')).replace(/<\/?template>/g, '').replace(/<script src="https?:[^"]*"><\/script>/g, '');
  return `<!doctype html><meta charset="utf-8"><base href="/"><body style="margin:0;background:#000"><script>${GSAP}</script>${html}`;
}
const server = createServer(async (req, res) => {
  try {
    const path = decodeURIComponent(new URL(req.url, 'http://x').pathname), film = path.match(/^\/film\/([\w-]+)$/);
    if (film) { res.writeHead(200, { 'content-type': 'text/html' }); return res.end(await hostPage(film[1])); }
    const file = resolve(ROOT, '.' + path);
    if (!file.startsWith(ROOT + sep) || !TYPES[extname(file)]) throw new Error('not served');
    res.writeHead(200, { 'content-type': TYPES[extname(file)] }); res.end(await readFile(file));
  } catch { res.writeHead(404); res.end(); }
});

/** A DevTools connection: send(method, params, sessionId) resolves with the result. */
function devtools(url) {
  const ws = new WebSocket(url), waiting = new Map(); let n = 0;
  const open = new Promise((ok, no) => { ws.onopen = ok; ws.onerror = () => no(new Error('no DevTools socket')); });
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data), w = waiting.get(m.id);
    if (m.method === 'Runtime.exceptionThrown') console.error('page error:', m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
    if (w) { waiting.delete(m.id); m.error ? w.no(new Error(`${w.method}: ${m.error.message}`)) : w.ok(m.result); }
  };
  ws.onclose = () => { for (const w of waiting.values()) w.no(new Error('the browser went away')); waiting.clear(); };
  return { close: () => ws.close(), send: async (method, params = {}, sessionId) => { await open; return new Promise((ok, no) => { waiting.set(++n, { ok, no, method }); ws.send(JSON.stringify({ id: n, method, params, sessionId })); }); } };
}

let chrome, profile, cdp, ffmpeg;
try {
  await once(server.listen(0, '127.0.0.1'), 'listening');
  const origin = `http://127.0.0.1:${server.address().port}`;
  profile = await mkdtemp(join(tmpdir(), 'emberhold-films-'));
  chrome = spawn(exe, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--mute-audio', 'about:blank'], { stdio: 'ignore', windowsHide: true });
  const portFile = join(profile, 'DevToolsActivePort');
  for (let i = 0; !existsSync(portFile); i++) { if (i > 150 || chrome.exitCode !== null) throw new Error('the browser did not start'); await new Promise((r) => setTimeout(r, 100)); }
  const [port, path] = (await readFile(portFile, 'utf8')).trim().split('\n');
  cdp = devtools(`ws://127.0.0.1:${port}${path}`);

  for (const id of films) {
    const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
    const run = async (expression) => {
      const r = await cdp.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }, sessionId);
      if (r.exceptionDetails) throw new Error(`${id}: ${r.exceptionDetails.exception?.description ?? r.exceptionDetails.text}`);
      return r.result.value;
    };
    await cdp.send('Runtime.enable', {}, sessionId);
    // Navigate only once attached, and wait for it: a script sent while the blank page is still being replaced is lost with it.
    const nav = await cdp.send('Page.navigate', { url: `${origin}/film/${id}` }, sessionId);
    if (nav.errorText) throw new Error(`${id}: ${nav.errorText}`);
    // PX.film puts the timeline up once the art and the font are in; then each frame is its picture for that time alone.
    const length = Number(await run(`new Promise((ok, no) => { const t0 = Date.now(), i = setInterval(() => {
      if (window.__timelines?.[${JSON.stringify(id)}]) { clearInterval(i); ok(document.querySelector('[data-composition-id]').dataset.duration); }
      else if (Date.now() - t0 > 30000) { clearInterval(i); no(new Error('the film did not load: a missing picture or a script error')); } }, 50); })`));
    await run(`window.__frame = (t, scale = 1) => { window.__timelines[${JSON.stringify(id)}].seek(t); const c = document.getElementById(${JSON.stringify(id + '-screen')}); let out = c;
      if (scale > 1) { out = document.createElement('canvas'); out.width = c.width * scale; out.height = c.height * scale; const g = out.getContext('2d'); g.imageSmoothingEnabled = false; g.drawImage(c, 0, 0, out.width, out.height); }
      return out.toDataURL('image/png').slice(22); }`);
    const frame = async (t, scale) => Buffer.from(await run(`__frame(${t}, ${scale})`), 'base64');
    const still = async (t, name) => { await mkdir(stills, { recursive: true }); await writeFile(join(stills, name), await frame(t, 2)); console.log(`${join(stills, name)}  (${id} at ${t} s)`); };

    if (at) { for (const t of at) await still(t, `${id}@${t}.png`); }
    else {
      const out = join(PUBLIC, `${id}.mp4`), total = Math.round(length * FPS), err = [];
      // 480x270 art pixels, shown four to one as the composition's own canvas is, then the encode cinematics/README.md gives.
      ffmpeg = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', FPS, '-c:v', 'png', '-i', '-', '-i', join(ROOT, 'assets', 'audio', `${id}.mp3`),
        '-vf', 'scale=1920:1080:flags=neighbor,scale=960:540:flags=area:out_color_matrix=bt709,format=yuv420p', '-af', `volume=0.28,afade=t=in:d=0.02,afade=t=out:st=${length - 0.02}:d=0.02`,
        '-c:v', 'libx264', '-preset', 'slow', '-crf', '24', '-pix_fmt', 'yuv420p', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv',
        '-c:a', 'aac', '-b:a', '128k', '-ar', '48000', '-t', length, '-movflags', '+faststart', out].map(String), { stdio: ['pipe', 'ignore', 'pipe'], windowsHide: true });
      ffmpeg.stderr.on('data', (d) => err.push(d)); ffmpeg.stdin.on('error', () => {}); // a dead ffmpeg is reported by its exit code below
      const done = once(ffmpeg, 'close');
      for (let n = 0; n < total && ffmpeg.exitCode === null; n++) if (!ffmpeg.stdin.write(await frame(n / FPS, 1))) await once(ffmpeg.stdin, 'drain');
      ffmpeg.stdin.end();
      const [code] = await done; ffmpeg = null;
      if (code) throw new Error(`ffmpeg failed on ${id}: ${Buffer.concat(err)}`);
      console.log(`${out}  (${total} frames, ${length} s)`);
      if (stills) await still(SHOWCASE[id] ?? length / 2, `${id}.png`);
    }
    await cdp.send('Target.closeTarget', { targetId });
  }
} finally { // whatever happened, leave no browser, server, encoder or folder behind
  ffmpeg?.kill();
  if (chrome) {
    const gone = chrome.exitCode !== null ? null : once(chrome, 'exit');
    await cdp?.send('Browser.close').catch(() => {}); cdp?.close();
    if (gone && !await Promise.race([gone.then(() => true), new Promise((r) => setTimeout(r, 5000, false))])) {
      if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(chrome.pid), '/T', '/F'], { windowsHide: true }); else chrome.kill('SIGKILL');
      await gone;
    }
  }
  server.close(); server.closeAllConnections();
  if (profile) await rm(profile, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 });
}
