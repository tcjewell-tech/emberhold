"""Shrink the generated pictures to true art pixels: plates to assets/art/*.png, magenta sheets to strips of
sprites with their places in assets/art/art.js.   python tools/cut_sprites.py <folder of generated PNGs>
Needs pillow and numpy."""
import json, os, sys
import numpy as np
from PIL import Image
RAW, OUT = sys.argv[1], os.path.join(os.path.dirname(__file__), '..', 'assets', 'art')
grid = lambda a: np.round(np.asarray(a, np.float32) / 255 * 31) / 31 * 255          # fifteen-bit colour

def plate(name, w, colors=160):
    im = Image.open(f'{RAW}/{name}.png').convert('RGB')
    im = im.resize((w, round(w * im.height / im.width)), Image.BOX).quantize(colors, dither=0).convert('RGB')
    Image.fromarray(grid(im).astype(np.uint8)).save(f'{OUT}/{name}.png', optimize=True)

def spans(on, n):
    """Cut a row of cells at its n - 1 widest empty gaps."""
    idx = np.flatnonzero(on); lo, hi = idx[0], idx[-1] + 1; gaps = []; s = None
    for i in range(lo, hi):
        if not on[i]: s = i if s is None else s
        elif s is not None: gaps.append((i - s, (i + s) // 2)); s = None
    e = [lo, *sorted(c for _, c in sorted(gaps)[::-1][:n - 1]), hi]
    assert len(e) == n + 1, f'found {len(e) - 1} cells, wanted {n}'
    return list(zip(e, e[1:]))

def sheet(name, rows, cols, height, out=None, even=False, feet=True, colors=160, cuts=None):
    a = np.asarray(Image.open(f'{RAW}/{name}.png').convert('RGB'), np.float32); r, g, b = a[..., 0], a[..., 1], a[..., 2]
    on = ~((np.minimum(r, b) - g > 95) & (np.abs(r - b) < 60)); cells = []
    for y0, y1 in spans(on.sum(1) > 2, rows):
        n = on.shape[1]
        for x0, x1 in [(int(n * p), int(n * q)) for p, q in zip(cuts, cuts[1:])] if cuts else [(n * i // cols, n * (i + 1) // cols) for i in range(cols)] if even else spans(on[y0:y1].sum(0) > 1, cols):
            c, m = a[y0:y1, x0:x1], on[y0:y1, x0:x1]
            if not even: q, v = np.flatnonzero(m.sum(0) > 1), np.flatnonzero(m.sum(1) > 1); c, m = c[v[0]:v[-1] + 1, q[0]:q[-1] + 1], m[v[0]:v[-1] + 1, q[0]:q[-1] + 1]
            cells.append((c, m))
    k = height / max(c.shape[0] for c, _ in cells); done = []
    for c, m in cells:
        size = (max(1, round(c.shape[1] * k)), max(1, round(c.shape[0] * k))); m = m.astype(np.float32); box = lambda p: np.asarray(Image.fromarray(p).resize(size, Image.BOX))
        sm = box(m); px = np.stack([box(c[..., i] * m) for i in range(3)], -1) / np.maximum(sm, 1e-3)[..., None]
        px = grid(Image.fromarray(np.clip(px, 0, 255).astype(np.uint8)).quantize(colors, dither=0).convert('RGB')).astype(np.uint8); al = sm > 0.5
        low = np.flatnonzero(al[-max(3, size[1] // 12):].any(0))                      # stand a figure on its feet, not on its middle
        done.append((np.dstack([px, np.uint8(al * 255)]), int((low[0] + low[-1]) // 2) if feet else size[0] // 2))
    W = sum(p.shape[1] for p, _ in done); H = max(p.shape[0] for p, _ in done); strip = np.zeros((H, W, 4), np.uint8); x = 0; at = []
    for p, ax in done: h, w = p.shape[:2]; strip[:h, x:x + w] = p; at.append([x, 0, w, h, ax]); x += w
    Image.fromarray(strip).save(f'{OUT}/{out or name}.png', optimize=True); ART[out or name] = at

ART = {}
for p in ('sea', 'isle', 'fallen', 'forge', 'hold', 'field', 'dawn', 'block'): plate(f'p_{p}', 560)
plate('p_map', 1024, 128)
for c in ('anvil', 'dart', 'patch', 'cog', 'forge'): plate(f'c_{c}', 520)
sheet('s_flame', 1, 6, 74, even=True, feet=False, colors=24); sheet('s_flame', 1, 6, 176, 's_blaze', even=True, feet=False, colors=24)
sheet('s_heroes', 2, 5, 62); sheet('s_backs', 1, 5, 84)
sheet('s_colossus', 1, 3, 196); sheet('s_colossus', 1, 3, 138, 's_colossus_far')
sheet('s_tide', 2, 4, 36, feet=False); sheet('s_tide', 2, 4, 66, 's_tide_near', feet=False)
sheet('s_sovereign', 1, 3, 150, feet=False); sheet('s_maren', 1, 3, 138); sheet('s_wren', 1, 3, 164); sheet('s_ships', 1, 4, 64, feet=False, cuts=(0, .272, .5, .7575, 1))
with open(f'{OUT}/art.js', 'w', newline='\n') as f: f.write('// Written by tools/cut_sprites.py: [x, y, w, h, foot x] of each frame in its strip.\nwindow.ART = ' + json.dumps(ART).replace('], "', '],\n"') + ';\n')
print({k: [c[2:] for c in v] for k, v in ART.items()})
