"""The three soundtracks: the game's own themes (themes.json, from export_themes.mjs) on console-style instruments,
with the hits placed on the picture.   python tools/score.py [film ...]   Needs numpy, scipy and ffmpeg."""
import json, os, subprocess, sys
import numpy as np
from scipy.signal import butter, sosfilt
from scipy.io import wavfile
SR = 44100; HERE = os.path.dirname(os.path.abspath(__file__)); TH = json.load(open(f'{HERE}/themes.json'))
rnd = np.random.default_rng(7); hz = lambda m: 440 * 2 ** ((m - 69) / 12)
def filt(x, f, kind='low', n=2): return sosfilt(butter(n, np.asarray(f) / (SR / 2), kind, output='sos'), x)
def T(d): return np.arange(int(d * SR)) / SR
def env(d, a=.01, r=.1, dec=None):
    t = T(d); e = np.minimum(1, t / a) * np.clip((d - t) / r, 0, 1); return e * np.exp(-t / dec) if dec else e
saw = lambda f, t, p=0.: 2 * ((f * t + p) % 1) - 1
# instruments: pitch in Hz, length in seconds
def strings(f, d): t = T(d + .35); return filt(sum(saw(f * k, t + .003 * np.sin(t * 5.2 + i) / 6, i * .37) for i, k in enumerate((.996, 1, 1.005))) / 3, min(9000, 900 + f * 3)) * env(d + .35, .14, .35)
def brass(f, d): t = T(d + .1); x = saw(f, t) * .6 + saw(f * 1.003, t, .3) * .5; e = env(d + .1, .03, .1); return (filt(x, min(8000, f * 5)) * .7 + filt(x, min(5000, f * 2)) * .4) * e * (1 + .03 * np.sin(t * 34))
def square(f, d): t = T(d + .05); return filt(np.sign(np.sin(6.2832 * f * t) - .4) * .5, 6000) * env(d + .05, .006, .05, d * 1.4 + .1)
def harp(f, d): t = T(1.1); return (np.sin(6.2832 * f * t) + .45 * np.sin(12.566 * f * t) * np.exp(-t * 6) + .2 * np.sin(18.85 * f * t) * np.exp(-t * 10)) * np.exp(-t * 4.5) * env(1.1, .003, .1)
def bell(f, d): t = T(2.6); return sum(a * np.sin(6.2832 * f * k * t) * np.exp(-t * q) for k, a, q in ((1, 1, 1.5), (2.01, .5, 2.4), (3.02, .22, 4), (5.4, .12, 7))) * env(2.6, .002, .2)
def bass(f, d): t = T(d + .06); return filt(saw(f, t) * .5 + np.sin(6.2832 * f * t) * .8, 700) * env(d + .06, .008, .06, .6)
def choir(f, d):
    t = T(d + .6); x = sum(saw(f * (1 + .004 * np.sin(t * (4.6 + i * .5) + i)) if False else f * k, t + .0004 * np.sin(t * (4.6 + i * .4) + i), i * .21) for i, k in enumerate((.994, 1, 1.006, 1.002))) / 4
    return (filt(x, (500, 900), 'band') * 1.5 + filt(x, (1000, 1400), 'band') * .8 + filt(x, (2500, 3100), 'band') * .3) * env(d + .6, .3, .6) * 1.6
# drums and effects
noise = lambda d: rnd.uniform(-1, 1, int(d * SR))
def sweep(a, b, d, k=5.): t = T(d); f = b + (a - b) * np.exp(-t * k); return np.sin(6.2832 * np.cumsum(f) / SR)
def kick(): return sweep(150, 45, .22, 22) * env(.22, .001, .1, .1)
def timp(f=73): d = 1.; return (sweep(f * 1.25, f, d, 18) + .3 * filt(noise(d), 400)) * env(d, .002, .3, .28)
def snare(): d = .2; return (filt(noise(d), 1500, 'high') * .7 + sweep(240, 170, d, 20) * .5) * env(d, .001, .05, .06)
def hat(): return filt(noise(.06), 7000, 'high') * env(.06, .001, .02, .02)
def crash(d=2.4): return filt(noise(d), 3200, 'high') * env(d, .002, .4, .6)
def boom(d=2.2, f=34): return np.tanh((sweep(130, f, d, 7) * 1.5 + filt(noise(d), 260) * 2 * np.exp(-T(d) * 3)) * env(d, .002, .5, .7) * 1.5)
def clang(d=4., f=523): t = T(d); return sum(a * np.sin(6.2832 * f * k * t + i) * np.exp(-t * q) for i, (k, a, q) in enumerate(((1, .8, 1.1), (2.76, .6, 1.8), (5.40, .4, 3.2), (8.93, .25, 6), (1.506, .3, 1.5)))) * env(d, .001, .5) + np.pad(filt(noise(.03), 3000, 'high') * .8, (0, int(d * SR) - int(.03 * SR)))
def whoosh(d=.6, lo=300, hi=4000):
    x = noise(d); t = T(d) / d; a, b = filt(x, (lo, lo * 3), 'band'), filt(x, (hi / 2.5, hi), 'band'); return (a * (1 - t) + b * t) * np.sin(np.pi * t) ** 1.5 * 2
def roar(d=2., f=52):
    t = T(d); x = np.tanh((saw(f * 1., t + .004 * np.sin(t * 23)) + saw(f * 1.49, t + .003 * np.sin(t * 31)) * .7 + filt(noise(d), 900) * 1.6) * 1.8); return filt(x, 1100) * np.sin(np.pi * np.minimum(1, t / d) ** .6) * (1 + .4 * np.sin(t * 60))
def howl(d=1.8, f=310): t = T(d); g = f * (1 + .55 * np.sin(np.pi * t / d) ** .8); return filt(np.sin(6.2832 * np.cumsum(g) / SR) + .3 * saw(1, np.cumsum(g) / SR), 1800) * np.sin(np.pi * t / d) ** 1.2
def wind(d): t = T(d); x = noise(d); return (filt(x, (220, 520), 'band') * (1 + .7 * np.sin(t * .9)) + filt(x, (700, 1300), 'band') * .5 * (1 + np.sin(t * 1.7 + 1))) * env(d, .8, 1.2)
def crackle(d): x = np.zeros(int(d * SR)); i = rnd.integers(0, len(x) - 400, int(d * 16)); [x.__setitem__(slice(q, q + 300), x[q:q + 300] + rnd.uniform(-1, 1, 300) * np.exp(-np.arange(300) / 50) * rnd.uniform(.2, 1)) for q in i]; return filt(x, 1200, 'high') + filt(noise(d), 240) * .5
def shot(f=900, d=.12, n=.5): return (np.sign(sweep(f, f * .25, d, 26)) * .4 + filt(noise(d), 2600) * n) * env(d, .001, .04, .05)
def gun(): d = .34; return np.tanh((filt(noise(d), 1700) * 2.4 + sweep(170, 60, d, 24)) * env(d, .001, .1, .08) * 1.6)
def beam(d): t = T(d); return filt(saw(110, t + .001 * np.sin(t * 90)) + saw(221, t) * .8 + np.sin(6.2832 * 880 * t) * .5 + filt(noise(d), 5000) * .5, 5000) * env(d, .02, .3)
def riser(d): t = T(d) / d; x = noise(d); return (filt(x, 900) * (1 - t) + filt(x, 1800, 'high') * t) * t ** 2.2 + sweep(200, 200, d) * 0

class Mix:
    def __init__(s, length): s.n = int(length * SR); s.dry = np.zeros((s.n + SR * 8, 2)); s.wet = np.zeros_like(s.dry)
    def add(s, t, x, v=.3, pan=0., echo=.35):
        i = int(max(0, t) * SR); x = x[:len(s.dry) - i]; st = np.outer(x, (np.sqrt((1 - pan) / 2), np.sqrt((1 + pan) / 2))) * v; s.dry[i:i + len(x)] += st; s.wet[i:i + len(x)] += st * echo
    def theme(s, name, t0, bars, start=0, bpm=None, lead=brass, lv=.2, drums=True, pad=.1, arp=.09, low=.26, up=0, chorus=0.):
        """Play bars of one of the game's loops: lead line, held chord, broken chord, bass and kit."""
        th = TH[name]; bpm = bpm or th['bpm']; beat = 60 / bpm; bar = beat * 4; six = beat / 4
        for b in range(bars):
            root, ch, notes = th['bars'][(start + b) % len(th['bars'])]; t = t0 + b * bar; root += up
            for i, n in enumerate(notes):
                if n:
                    k = next((j for j in range(1, 8 - i) if notes[i + j]), 8 - i); s.add(t + i * beat / 2, lead(hz(n + up), min(k, 4) * beat / 2 * .95), lv, .1)
                    if chorus: s.add(t + i * beat / 2, strings(hz(n + up - 12), min(k, 4) * beat / 2), chorus, -.25)
            for q, c in enumerate(ch[:3]):
                if pad: s.add(t, strings(hz(root + 24 + c), bar), pad, (-.5, 0, .5)[q])
                if pad and lead is not harp: s.add(t, choir(hz(root + 24 + c), bar * .9), pad * .55, (.4, -.4, 0)[q])
            for i, c in enumerate(th['arp']):
                if c != '.' and arp: s.add(t + i * six, harp(hz(root + 36 + ch[int(c)]), six), arp, .45 * np.sin(i))
            for i, c in enumerate(th['bass']):
                if c != '.' and low: s.add(t + i * six, bass(hz(root + {'r': 0, 'f': 7, 'o': 12}[c]), six * 1.7), low, 0, .1)
            if drums:
                for i in range(16):
                    if i in (0, 6, 8) or (th.get('heavy') and i in (3, 11)): s.add(t + i * six, kick(), .5, 0, .05)
                    if i in (4, 12) or (b % 4 == 3 and i in (13, 14, 15)): s.add(t + i * six, snare(), .26, .1, .3)
                    if i % 2 == 0: s.add(t + i * six, hat(), .1, -.3, .1)
                s.add(t, timp(hz(root + 12 if root < 36 else root)), .35, 0, .3)
        return t0 + bars * bar
    def save(s, name, fade=1.2):
        e = int(.17 * SR); buf = np.zeros(2)                                        # the console's echo: a delay line fed back through a soft filter
        w = s.wet.copy()
        for i in range(e, len(w), e): prev = w[i - e:i] * .46; seg = w[i:i + e]; seg += filt(prev.T, 3800, n=1).T[:len(seg)]
        out = np.zeros_like(s.dry); out += s.dry; out[e:] += w[:-e] * .9; out = out[:s.n]; out[-int(fade * SR):] *= np.linspace(1, 0, int(fade * SR))[:, None]
        out = np.tanh(out * 1.1); raw = f'{HERE}/{name}.wav'; wavfile.write(raw, SR, (out / np.abs(out).max() * .9 * 32767).astype(np.int16))
        subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', raw, '-af', 'highpass=f=28,loudnorm=I=-15:TP=-1.5:LRA=14', '-ar', '44100', '-b:a', '192k', f'{HERE}/../assets/audio/{name}.mp3'], check=True); os.remove(raw)

def sundering():
    m = Mix(51.5)
    m.add(0, wind(18), .16); m.theme('menu', 0, 4, lead=bell, lv=.13, drums=False, pad=.07, arp=.07, low=0)
    m.add(3.0, howl(1.2, 700), .04); [m.add(3.1 + i * .33, clang(1.2, 1500 + i * 210), .05, (-1) ** i * .5) for i in range(6)]
    m.add(6.0, whoosh(1.5, 500, 6000), .5); m.add(7.35, boom(3), .8); m.add(7.35, crash(), .22); m.add(8.2, filt(noise(2.), 500) * env(2., .7, 1.2), .25)
    m.theme('menu', 10, 3, 4, lead=strings, lv=.24, drums='', pad=.11, arp=.1, low=.22); [m.add(10 + i * 1.25, timp(65), .3) for i in range(6)]; m.add(10, filt(noise(7.5), 600) * (1 + np.sin(T(7.5) * 2.2)) * env(7.5, .5, .5), .06)
    m.add(17.5, crackle(8.5), .22); m.add(17.5, boom(), .5); m.theme('boss_colossus', 17.5, 5, lead=brass, lv=.22, pad=.12, arp=.05, low=.32)
    m.add(18.6, roar(2.6, 46), .3); [m.add(18.3 + i * .85, boom(1.1, 40), .3) for i in range(5)]; m.add(22.7, whoosh(.8), .3); m.add(23.5, boom(3, 28), 1.); m.add(23.5, crash(3), .35); m.add(23.6, roar(2.2, 40), .3)
    m.add(26, crackle(13), .16); [m.add(26 + i * 3.25, choir(hz(n), 3.2), .12, p) for i, c in enumerate(((38, 45, 53), (34, 41, 50), (36, 43, 52), (45, 52, 57))) for n, p in zip(c, (-.4, 0, .4))]
    [m.add(26 + i * 1.3, kick(), .3) for i in range(6)]
    m.add(31.4, clang(4, 523), .3); m.add(31.4, timp(55), .4); m.add(32.4, riser(1.), .3); m.add(33.4, clang(5, 523), .5); m.add(33.4, boom(3), .8); m.add(33.4, crash(3), .35)
    [m.add(33.7 + i * .16, bell(hz(n), 1), .1, p) for i, (n, p) in enumerate(((72, 0), (76, -.6), (79, .6), (84, 0), (88, -.6), (91, .6)))]; m.add(36.4, riser(2.6), .3)
    m.theme('menu', 39, 5, lead=brass, lv=.24, pad=.13, arp=.1, low=.28, chorus=.12)
    for t, p in ((40.25, 0), (41.5, .5), (42.75, -.5)): m.add(t, boom(1.6, 50), .45, p); m.add(t, whoosh(.5, 600, 7000), .3, p)
    m.add(45.25, crash(3), .35); m.add(45.25, boom(3), .7); m.add(45.25, clang(4, 392), .15); m.save('sundering', 1.6)

def nightfall():
    B = 60 / 136 * 4; m = Mix(39.6)
    m.add(0, wind(14.5), .24); m.add(0, crackle(9), .2); [m.add(i * 3, strings(hz(n), 3), .11, p) for i, c in enumerate(((40, 47, 55), (36, 43, 52), (35, 42, 51))) for n, p in zip(c, (-.4, 0, .4))]
    [m.add(1.5 + i * .9, bell(hz(n), 1), .09) for i, n in enumerate((76, 83, 79, 78, 76, 71, 75))]; [m.add(.75 * i, timp(41), .1 + .025 * i) for i in range(12)]
    m.add(9, wind(5.5), .2); m.add(9, choir(hz(28), 5), .3); m.add(9, choir(hz(34), 5), .16); [m.add(9.3 + i * .27, harp(hz(76 + (i * 7) % 11), .1), .05, rnd.uniform(-.9, .9)) for i in range(16)]
    [m.add(9.2 + i * .62, kick(), .3 + .03 * i) for i in range(8)]; m.add(11.3, howl(1.9, 250), .1, -.6); m.add(12.4, howl(1.8, 320), .12, .6); m.add(13.1, riser(1.4), .4)
    C = 14.5; m.theme('night', C, 5, lead=brass, lv=.24, pad=.11, arp=.08, low=.32)
    for i in range(5): m.add(C + i * B - .08, whoosh(.3, 900, 8000), .4, (-1) ** i * .5); m.add(C + i * B, crash(1.4), .22); m.add(C + i * B, boom(.9, 48), .4)
    m.add(C + .5, clang(.7, 240), .12); m.add(C + B * 4 + .4, clang(1.6, 420), .16); m.add(C + B * 3 + .5, shot(1500), .15); m.add(C + B * 2 + .5, bell(hz(88), 1), .12)
    D = C + 5 * B; m.theme('eclipse', D, 3, bpm=136, lead=square, lv=.12, pad=.12, arp=.08, low=.34, chorus=.1)
    [m.add(D + i * B / 12, filt(noise(.09), 500) * env(.09, .002, .05), .35 + .15 * (i % 3 == 0), .5 * np.sin(i)) for i in range(36)]; [m.add(D + q, howl(1., f), .09, p) for q, f, p in ((.4, 380, .6), (2.1, 300, -.4), (3.6, 420, .2))]
    E = D + 3 * B; m.theme('boss_colossus', E, 4, bpm=136, lead=brass, lv=.22, pad=.12, arp=.05, low=.34); m.add(E, crash(), .3)
    for i in range(6): m.add(E + .15 + i * .9, gun(), .5, -.3)
    for i in range(42): m.add(E + .1 + i * .125, shot(1300, .09, .3), .1, -.2)
    for i in range(16): m.add(E + .2 + i * .34, shot(700, .1, .7), .1, -.1)
    for i in range(18): m.add(E + .5 + i * .3, filt(noise(.3), 900) * env(.3, .002, .1, .09), .4, rnd.uniform(0, .7))
    m.add(E + 2.2, roar(1.8, 48), .3, .4); [m.add(E + 2.4 + i * .55, boom(.8, 42), .4, .4) for i in range(3)]; m.add(E + 4.4, whoosh(.7), .4); m.add(E + 5.2, boom(3.2, 26), 1.1); m.add(E + 5.2, crash(3), .4)
    F = E + 4 * B; m.add(F, boom(3.6, 30), .9); m.add(F, crash(3.4), .35); [m.add(F, brass(hz(n), 1.6), .16, p) for n, p in ((40, 0), (52, -.3), (59, .3), (64, 0), (71, .2))]; [m.add(F, choir(hz(n), 2.2), .16) for n in (52, 59, 64)]; m.save('nightfall', 1.5)
    print('nightfall marks', [round(x, 3) for x in (C, B, D, E, F)])

def lastember():
    B = 60 / 148 * 4; m = Mix(56)
    m.add(0, wind(11), .28); [m.add(t, choir(hz(n), 3.4), .17, p) for t, c in ((0, (36, 43, 51)), (3.2, (32, 39, 48)), (6.4, (38, 44, 53)), (9, (31, 43, 50))) for n, p in zip(c, (-.4, 0, .4))]; [m.add(i * 1.1, timp(33), .24) for i in range(10)]
    [m.add(.6 + i * .81, bell(hz(n), 1), .08) for i, n in enumerate((72, 79, 75, 72, 80, 79, 77, 75, 77, 80, 83, 86))]
    for t in (3.2, 5.0, 6.8): m.add(t - .3, whoosh(.45, 200, 2500)[::-1], .5); m.add(t, boom(1.8, 32), .6); m.add(t, choir(hz(66), .4), .12)
    [m.add(7.5 + d, choir(hz(n), 1.6), .16, p) for d, n, p in ((0, 55, -.7), (.06, 58, .7), (.12, 51, 0), (.03, 63, -.3), (.09, 48, .4))]; m.add(9.8, riser(1.2), .4)
    m.theme('boss_sovereign', 11, 4, lead=brass, lv=.24, pad=.13, arp=.08, low=.34); m.add(11, crash(), .3); m.add(10.9, whoosh(.3, 900, 8000), .4); m.add(12.6, beam(2.5), .24); m.add(12.6, boom(2), .7); m.add(15.1, crash(3), .35); m.add(15.1, boom(3), .8); m.add(15.2, whoosh(2., 400, 5000), .35)
    [m.add(15.4 + i * .1, clang(.8, 900 + 90 * i), .03, rnd.uniform(-.8, .8)) for i in range(16)]
    C = 17.5; m.add(C, wind(6), .14); [m.add(C + i * 2.75, strings(hz(n), 2.75), .13 + .02 * i, p) for i, c in enumerate(((33, 45, 52, 60), (29, 45, 53, 60), (36, 48, 55, 64), (31, 47, 55, 62))) for n, p in zip(c, (0, -.5, .5, .1))]
    for t, p in ((19.3, .6), (20.7, -.6)): m.add(t, sweep(420, 90, .9, 3) * env(.9, .01, .5), .16, p); m.add(t, timp(49), .5, p); m.add(t, filt(noise(1.2), 1500, 'high') * env(1.2, .02, 1), .07, p)
    [m.add(22 + i * .15, harp(hz((60, 64, 67, 72, 76, 79, 84, 88)[i % 8] + (12 if i > 24 else 0)), .1), .05 + .0025 * i, .7 * np.sin(i)) for i in range(42)]; m.add(25.4, riser(3.1), .5); m.add(25.2, boom(2.2, 45), .4)
    D = 28.5; m.theme('menu', D, 4, lead=strings, lv=.28, pad=.14, arp=.11, low=.26, chorus=.14, drums=False); m.add(D, crash(3), .35); m.add(D, boom(3), .6); [m.add(D + i * 2.5, timp(65), .35) for i in range(4)]; [m.add(D + i * 2.5, choir(hz(n + 12), 2.4), .1) for i, c in enumerate(((48, 52, 55), (45, 48, 52), (41, 45, 48), (43, 47, 50))) for n in c]
    m.add(D, crackle(20), .12); [m.add(38.7 + i * .62, bell(hz(n), 1), .12) for i, n in enumerate((76, 79, 84, 83, 79, 81, 76, 72, 69, 72, 76, 74, 71))]; [m.add(38.5 + i * 2.6, strings(hz(n), 2.6), .08, p) for i, c in enumerate(((48, 55, 64), (45, 52, 60), (41, 53, 57), (43, 50, 59))) for n, p in zip(c, (-.4, 0, .4))]; m.add(46.8, riser(1.95), .28)
    m.add(48.8, clang(6, 523), .7, 0, .6); [m.add(51.2, x(hz(n), 3.2), .1, p) for x in (strings, choir) for n, p in ((36, 0), (48, -.3), (55, .3), (64, 0), (67, .2))]; [m.add(51.9 + i * .45, bell(hz(n), 1), .13, p) for i, (n, p) in enumerate(((76, 0), (79, .5), (84, -.5)))]; m.save('last-ember', 1.4)

FILMS = {'sundering': sundering, 'nightfall': nightfall, 'last-ember': lastember}
for k in sys.argv[1:] or FILMS: FILMS[k]()
