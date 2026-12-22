// A small 16-bit renderer for the cinematics: 480x270 art pixels, 15-bit colour, whole-pixel sprites, one 4x4
// square of screen for each. Every picture is a function of the time alone, so HyperFrames can seek to any frame.
(() => {
  if (window.PX) return;
  const W = 480, H = 270, TOP = 20, BOT = 234; // the picture sits between the letterbox bars
  const BAYER = (() => {
    let b = [[0, 2], [3, 1]];
    for (let k = 0; k < 2; k++) {
      const n = b.length;
      b = Array.from({ length: n * 2 }, (_, y) => Array.from({ length: n * 2 }, (_, x) => 4 * b[y % n][x % n] + [[0, 2], [3, 1]][y < n ? 0 : 1][x < n ? 0 : 1]));
    }
    return Float32Array.from(b.flat(), (v) => v / 64 - 0.5);
  })();
  const bayer = (x, y) => BAYER[(y & 7) * 8 + (x & 7)];
  const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, k) => a + (b - a) * k;
  const ramp = (t, a, b) => clamp((t - a) / (b - a));
  const ease = (t) => { t = clamp(t); return t * t * (3 - 2 * t); };
  function rng(seed) { return () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

  // --- pictures: { w, h, d (RGB floats), a (0 or 1, sprites only) }
  const art = {};
  function pixels(img, x, y, w, h, ax = w / 2) {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, -x, -y);
    const s = g.getImageData(0, 0, w, h).data, d = new Float32Array(w * h * 3), a = new Uint8Array(w * h);
    for (let i = 0; i < w * h; i++) { d[i * 3] = s[i * 4]; d[i * 3 + 1] = s[i * 4 + 1]; d[i * 3 + 2] = s[i * 4 + 2]; a[i] = s[i * 4 + 3] > 127 ? 1 : 0; }
    return { w, h, d, a, ax };
  }
  /** Load the named files of window.ART: a plate gives art.name, a sheet art.name[frame]. */
  async function load(names) {
    const font = new FontFace('Silkscreen', 'url(assets/fonts/Silkscreen.ttf)');
    document.fonts.add(await font.load());
    await Promise.all(names.map(async (name) => {
      if (art[name]) return;
      const img = new Image(); img.src = `assets/art/${name}.png`; await img.decode();
      const cells = window.ART[name];
      art[name] = cells ? cells.map((c) => pixels(img, ...c)) : pixels(img, 0, 0, img.width, img.height);
    }));
  }

  // --- the frame
  let f = new Float32Array(W * H * 3), spare = new Float32Array(W * H * 3);
  const clear = (c = [0, 0, 0]) => { for (let i = 0; i < f.length; i += 3) { f[i] = c[0]; f[i + 1] = c[1]; f[i + 2] = c[2]; } };
  function mixAt(i, c, k) { f[i] += (c[0] - f[i]) * k; f[i + 1] += (c[1] - f[i + 1]) * k; f[i + 2] += (c[2] - f[i + 2]) * k; }
  /** A camera on a plate: x, y the top left corner in plate pixels. */
  function view(p, x = 0, y = 0, zoom = 1) {
    if (zoom === 1) { x = Math.round(x); y = Math.round(y); }
    for (let v = 0; v < H; v++) {
      const py = clamp(Math.floor(y + v / zoom), 0, p.h - 1);
      for (let u = 0; u < W; u++) {
        const j = (py * p.w + clamp(Math.floor(x + u / zoom), 0, p.w - 1)) * 3, i = (v * W + u) * 3;
        f[i] = p.d[j]; f[i + 1] = p.d[j + 1]; f[i + 2] = p.d[j + 2];
      }
    }
  }
  /** A strip of a plate, rows y0 to y1, scrolled and wrapped: one layer of a parallax. */
  function layer(p, scroll, y0, y1, dy = 0, py = 0, px = 0) {
    for (let v = Math.max(0, y0 + dy); v < Math.min(H, y1 + dy); v++) for (let u = 0; u < W; u++) {
      let sx = Math.floor(u + scroll); const m = p.w * 2; sx = ((sx % m) + m) % m; if (sx >= p.w) sx = m - 1 - sx; // mirrored, so the seam never shows
      const j = (clamp(v - dy + py, 0, p.h - 1) * p.w + sx) * 3, i = (v * W + u + px) * 3; f[i] = p.d[j]; f[i + 1] = p.d[j + 1]; f[i + 2] = p.d[j + 2];
    }
  }
  /** Draw a sprite with (x, y) at its bottom centre, or its centre with { mid }. mix blends to the tint; mul lights it; dye recolours it by its brightness. */
  function blit(s, x, y, { flip = false, scale = 1, sx = scale, sy = scale, alpha = 1, tint, mix = 0, dye, mul, mid = false, clip = H, dissolve = 0 } = {}) {
    if (!s || alpha <= 0) return;
    const w = Math.max(1, Math.round(s.w * sx)), h = Math.max(1, Math.round(s.h * sy)), x0 = Math.round(x - (flip ? s.w - s.ax : s.ax) * sx), y0 = Math.round(y - (mid ? h / 2 : h));
    for (let v = Math.max(0, -y0); v < Math.min(h, Math.min(H, clip) - y0); v++) {
      const py = Math.min(s.h - 1, Math.floor(v * s.h / h));
      for (let u = Math.max(0, -x0); u < Math.min(w, W - x0); u++) {
        const px = Math.min(s.w - 1, Math.floor(u * s.w / w)), j = py * s.w + (flip ? s.w - 1 - px : px);
        if (!s.a[j] || (dissolve && bayer(px, py) + 0.5 < dissolve)) continue;
        let r = s.d[j * 3], g = s.d[j * 3 + 1], b = s.d[j * 3 + 2];
        if (dye) { const l = Math.min(1, (r + g + b) / 560), e = Math.max(0, l - 0.5) * 2, d = Math.min(1, l * 2); r = lerp(dye[0] * d, 255, e); g = lerp(dye[1] * d, 255, e); b = lerp(dye[2] * d, 255, e); }
        if (mul) { r *= mul[0]; g *= mul[1]; b *= mul[2]; }
        if (mix) { r += (tint[0] - r) * mix; g += (tint[1] - g) * mix; b += (tint[2] - b) * mix; }
        mixAt(((y0 + v) * W + x0 + u) * 3, [r, g, b], alpha);
      }
    }
  }
  /** A stepped additive light, the way colour math on a console steps. */
  function glow(x, y, r, c, k = 1, sx = 1, bands = 7) {
    for (let v = Math.max(0, Math.floor(y - r)); v < Math.min(H, y + r); v++) for (let u = Math.max(0, Math.floor(x - r * sx)); u < Math.min(W, x + r * sx); u++) {
      const d = 1 - Math.hypot((u - x) / sx, v - y) / r; if (d <= 0) continue;
      const q = clamp(Math.round(d ** 1.5 * bands + bayer(u, v) * 0.9) / bands) * k, i = (v * W + u) * 3;
      f[i] += c[0] * q; f[i + 1] += c[1] * q; f[i + 2] += c[2] * q;
    }
  }
  function dot(x, y, c, s = 1, k = 1) {
    x = Math.floor(x); y = Math.floor(y);
    for (let v = y; v < y + s; v++) for (let u = x; u < x + s; u++) if (u >= 0 && u < W && v >= 0 && v < H) mixAt((v * W + u) * 3, c, k);
  }
  function line(x0, y0, x1, y1, c, w = 1, k = 1) {
    const n = Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))) || 1;
    for (let i = 0; i <= n; i++) dot(lerp(x0, x1, i / n) - (w >> 1), lerp(y0, y1, i / n) - (w >> 1), c, w, k);
  }
  const each = (y0, y1, fn) => { for (let v = Math.max(0, Math.floor(y0)); v < Math.min(H, Math.ceil(y1)); v++) for (let u = 0; u < W; u++) fn(u, v, (v * W + u) * 3); };
  function ring(x, y, r, c, w = 3, squash = 0.35, k = 1) { each(y - r * squash - w, y + r * squash + w, (u, v, i) => { if (Math.abs(Math.hypot(u - x, (v - y) / squash) - r) < w) mixAt(i, c, k); }); }
  function disc(x, y, r, c, k = 1) { each(y - r, y + r + 1, (u, v, i) => { if ((u - x) ** 2 + (v - y) ** 2 < r * r) mixAt(i, c, k); }); }
  function rect(x, y, w, h, c, k = 1) { each(y, y + h, (u, v, i) => { if (u >= x && u < x + w) mixAt(i, c, k); }); }
  const shade = (m) => { for (let i = 0; i < f.length; i += 3) { f[i] *= m[0]; f[i + 1] *= m[1]; f[i + 2] *= m[2]; } };
  /** A palette fade: sixteen steps, from the colour at 0 to the picture at 1. */
  function fade(k, c = [0, 0, 0]) { k = Math.round(clamp(k) * 15) / 15; if (k < 1) for (let i = 0; i < f.length; i += 3) mixAt(i, c, 1 - k); }
  /** A flash of light: k of it added to the picture, which whites out at 1. */
  function flare(k, c = [255, 250, 230]) { if (k > 0) for (let i = 0; i < f.length; i += 3) { f[i] += c[0] * k; f[i + 1] += c[1] * k; f[i + 2] += c[2] * k; } }
  function remap(fn) { // move pixels: fn gives where each one comes from
    spare.set(f);
    for (let v = 0; v < H; v++) for (let u = 0; u < W; u++) { const [x, y] = fn(u, v), j = (clamp(y, 0, H - 1) * W + clamp(x, 0, W - 1)) * 3, i = (v * W + u) * 3; f[i] = spare[j]; f[i + 1] = spare[j + 1]; f[i + 2] = spare[j + 2]; }
  }
  const mosaic = (n) => { n = Math.floor(n); if (n > 1) remap((u, v) => [Math.floor(u / n) * n + (n >> 1), Math.floor(v / n) * n + (n >> 1)]); };
  /** Shift each line of the screen by its own amount: heat, water, and a Tyrant's step. */
  function wobble(t, amp, y0 = 0, y1 = H, freq = 0.12, speed = 6) { if (amp >= 0.5) remap((u, v) => [v < y0 || v >= y1 ? u : u + Math.round(amp * Math.sin(v * freq + t * speed)), v]); }
  function water(y0, y1, t, amp = 2) { remap((u, v) => { if (v < y0 || v >= y1) return [u, v]; const k = (v - y0) / (y1 - y0); return [u + Math.round((amp * k + 0.6) * Math.sin(v * 0.9 + t * (1.2 + k))), v]; }); }
  function shake(t, amp) { if (amp >= 0.5) { const i = Math.floor(t * 30), x = Math.round(amp * Math.sin(i * 2.7)), y = Math.round(amp * Math.cos(i * 3.9)); remap((u, v) => [u + x, v + y]); } }
  /** The map as a floor seen in perspective (Mode 7). Gives back a function from map points to [x, y, scale] on screen. */
  function mode7(m, cx, cy, ang, height, horizon = 70, fov = 300, sea = [8, 16, 38], fogC = [26, 22, 56]) {
    const s = Math.sin(ang), c = Math.cos(ang);
    for (let v = Math.max(0, Math.floor(horizon) + 1); v < H; v++) {
      const z = height * fov / (v - horizon), fog = Math.round(clamp((z - 620) / 900) * 8) / 8;
      for (let u = 0; u < W; u++) {
        const lx = (u - W / 2) * z / fov, x = Math.floor(cx + c * lx + s * z), y = Math.floor(cy + s * lx - c * z), i = (v * W + u) * 3;
        if (x >= 0 && x < m.w && y >= 0 && y < m.h) { const j = (y * m.w + x) * 3; f[i] = m.d[j]; f[i + 1] = m.d[j + 1]; f[i + 2] = m.d[j + 2]; }
        else { f[i] = sea[0]; f[i + 1] = sea[1]; f[i + 2] = sea[2]; }
        if (fog) mixAt(i, fogC, fog);
      }
    }
    return (x, y) => { const dx = x - cx, dy = y - cy, z = s * dx - c * dy, q = c * dx + s * dy; return z > 12 ? [W / 2 + q * fov / z, horizon + height * fov / z, fov / z] : null; };
  }

  // --- particles with no memory: where each is depends on the time alone
  const FIRE = [[255, 244, 170], [255, 170, 50], [220, 70, 25]];
  function motes(n, seed = 1) {
    const r = rng(seed), u = Array.from({ length: n }, () => [r(), r(), r(), r(), r()]);
    return {
      snow(t, c = [205, 216, 245], vx = -26, vy = 34, k = 0.9) { for (const [a, b, z, p] of u) { const v = 0.4 + z, x = a * W + vx * v * t + 6 * Math.sin(t * 1.3 + p * 6), y = b * H + vy * v * t; dot(((x % W) + W) % W, ((y % H) + H) % H, c, z > 0.88 ? 2 : 1, k * (0.4 + 0.6 * z)); } },
      embers(t, x, y, w = 30, h = 110, c = FIRE, rate = 1) { for (const [a, b, z, p, q] of u) { const k = (t * rate * (0.25 + 0.4 * z) + p) % 1; dot(x + (a - 0.5) * w * (1 + k) + 10 * Math.sin(t * 2 + q * 6) * k, y - k * h * (0.5 + b * 0.7), c[Math.min(2, Math.floor(k * 3))], z > 0.8 && k < 0.4 ? 2 : 1, 1 - k * 0.6); } },
      burst(t, x, y, speed = 90, life = 0.8, c = FIRE, g = 80, up = 0) { if (t < 0 || t >= life) return; for (const [a, b, z] of u) { const k = t / life, v = speed * (0.3 + b * 0.9); if (k < 0.5 + z * 0.5) dot(x + Math.cos(a * 6.283) * v * t, y + Math.sin(a * 6.283) * v * t * 0.7 - up * t + g * t * t, c[Math.min(2, Math.floor(k * 3))], z > 0.55 && k < 0.6 ? 2 : 1); } },
      flow(t, path, c, w = 8) { for (const [a, b, z, p, q] of u) { const k = (t * (0.35 + 0.3 * z) + p) % 1, at = path(k); if (at) dot(at[0] + (a - 0.5) * w * 2, at[1] + (b - 0.5) * w - 3 * Math.abs(Math.sin(t * 5 + q * 6)), z > 0.6 ? [255, 252, 225] : c, z > 0.75 ? 2 : 1, 0.95); } },
    };
  }

  // --- lettering, in the game's own HUD face, cut to hard pixels
  const words = new Map();
  function letters(s, size) {
    const key = size + s; if (words.has(key)) return words.get(key);
    const c = document.createElement('canvas'), g = c.getContext('2d'); g.font = `${size}px Silkscreen`; c.width = Math.ceil(g.measureText(s).width) + 4; c.height = Math.ceil(size * 1.3);
    g.font = `${size}px Silkscreen`; g.textBaseline = 'alphabetic'; g.fillStyle = '#fff'; g.fillText(s, 0, size);
    const p = g.getImageData(0, 0, c.width, c.height).data, on = new Uint8Array(c.width * c.height); for (let i = 0; i < on.length; i++) on[i] = p[i * 4 + 3] > 110 ? 1 : 0;
    const m = { w: c.width, h: c.height, on }; words.set(key, m); return m;
  }
  /** One line of text; y is its baseline, n how many of its letters show. */
  function text(s, x, y, { c = [245, 238, 220], size = 16, align = 'c', k = 1, n = s.length, back = [16, 11, 28] } = {}) {
    if (n <= 0 || k <= 0) return; const m = letters(s, size), stop = n >= s.length ? m.w : letters(s.slice(0, n), size).w - 4;
    x = Math.round(x - (align === 'c' ? m.w / 2 : align === 'r' ? m.w : 0)); y = Math.round(y - size);
    for (const [dx, dy, q] of back ? [[1, 1, back], [2, 2, back], [0, 0, c]] : [[0, 0, c]]) for (let v = 0; v < m.h; v++) for (let u = 0; u < stop; u++) if (m.on[v * m.w + u]) dot(x + u + dx, y + v + dy, q, 1, k);
  }
  /** A logo: gold bands top to bottom, a dark outline and slab, and a glint at shine (0 to 1). */
  function title(s, x, y, { size = 56, k = 1, shine = -1, cols = [[255, 250, 200], [255, 200, 70], [225, 100, 35], [130, 34, 34]], edge = [22, 9, 26] } = {}) {
    if (k <= 0) return; const m = letters(s, size); x = Math.round(x - m.w / 2 + 2); y = Math.round(y - size); let lo = m.h, hi = 0;
    for (let v = 0; v < m.h; v++) for (let u = 0; u < m.w; u++) if (m.on[v * m.w + u]) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
    for (let v = lo; v <= hi; v++) for (let u = 0; u < m.w; u++) if (m.on[v * m.w + u]) for (let dy = -2; dy <= 5; dy++) for (let dx = -2; dx <= 2; dx++) dot(x + u + dx, y + v + dy, edge, 1, k >= 1 ? 1 : k * 0.25);
    for (let v = lo; v <= hi; v++) for (let u = 0; u < m.w; u++) if (m.on[v * m.w + u]) {
      const q = clamp(Math.floor((v - lo) / (hi - lo + 1) * cols.length + bayer(u, v) * 0.9), 0, cols.length - 1), lit = Math.abs(u + (v - lo) * 0.6 - shine * (m.w + m.h)) < 7;
      dot(x + u, y + v, lit ? [255, 255, 248] : cols[q], 1, k);
    }
  }
  /** Captions: [from, to, line, second line], typed on letter by letter in the lower bar. */
  function captions(list, t) {
    for (const [a, b, ...rows] of list) if (t >= a && t < b) {
      let n = Math.floor((t - a) * 26); const k = Math.min(1, (b - t) / 0.3);
      rows.forEach((s, i) => { text(s, W / 2, (rows.length > 1 ? 250 : 257) + i * 15, { n, k }); n -= s.length; });
    }
  }
  function bars() { each(0, TOP, (u, v, i) => { f[i] = f[i + 1] = f[i + 2] = 0; }); each(BOT, H, (u, v, i) => { f[i] = f[i + 1] = f[i + 2] = 0; }); }
  /** Put the frame on the canvas in five bits a channel, dithered where a blend falls between two colours. */
  function present(canvas) {
    const g = canvas.getContext('2d'), im = g.createImageData(W, H), d = im.data;
    for (let v = 0, i = 0, j = 0; v < H; v++) for (let u = 0; u < W; u++, i += 3, j += 4) {
      const b = bayer(u, v) * 0.6 + 0.5;
      for (let q = 0; q < 3; q++) d[j + q] = Math.floor(clamp(Math.floor(clamp(f[i + q], 0, 255) / 255 * 31 + b), 0, 31) / 31 * 255); d[j + 3] = 255;
    }
    g.putImageData(im, 0, 0);
  }
  /** Mount a film: load its art, then give HyperFrames a timeline that draws the frame for its own time. */
  function film(id, length, names, draw) {
    load(names).then(() => {
      const canvas = document.getElementById(id + '-screen'), at = { t: 0 }, paint = () => { draw(at.t); present(canvas); };
      const tl = gsap.timeline({ paused: true }); tl.to(at, { t: length, duration: length, ease: 'none', onUpdate: paint }, 0);
      paint(); window.__timelines = window.__timelines || {}; window.__timelines[id] = tl;
    });
  }
  window.PX = { W, H, TOP, BOT, art, film, clamp, lerp, ramp, ease, rng, clear, view, layer, blit, glow, dot, line, ring, disc, rect, shade, fade, flare, mosaic, wobble, water, shake, mode7, motes, text, title, captions, bars, remap, FIRE };
})();
