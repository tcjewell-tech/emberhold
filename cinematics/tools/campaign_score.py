"""The four campaign soundtracks: the campaign's own loops (CAMPAIGN_THEMES in public/campaign-sound.js) and the game's
(themes.json), on the instruments of score.py, with the hits placed on the picture: move a shot and you must move its sound.
   python tools/campaign_score.py [film ...]   Needs numpy, scipy, ffmpeg and node. `uv run tools/campaign_score.py` fetches the first two."""
# /// script
# dependencies = ["numpy", "scipy"]
# ///
import json, os, pathlib, subprocess, sys
import numpy as np
DIR = pathlib.Path(__file__).resolve().parent
# score.py's instruments, drums and Mix. Importing it would render its own three films, so its last two lines are left out.
kit = {'__file__': str(DIR / 'score.py')}
exec(compile((DIR / 'score.py').read_text(encoding='utf8').split('\nFILMS = ')[0], kit['__file__'], 'exec'), kit)
globals().update({k: v for k, v in kit.items() if not k.startswith('__')})
js = f"import({json.dumps((DIR.parents[1] / 'public' / 'campaign-sound.js').as_uri())}).then((m) => console.log(JSON.stringify(m.CAMPAIGN_THEMES)))"
TH.update(json.loads(subprocess.run(['node', '-e', js], check=True, capture_output=True, text=True).stdout))

class Film(Mix):
    def save(s, name, fade=1.4):
        n = int(.02 * SR); up = np.linspace(0, 1, n)[:, None]; s.dry[:n] *= up; s.wet[:n] *= up     # 20 ms in, so the first sample is silence
        super().save(name, max(fade, .02))                                                          # and Mix.save fades the end out to silence
def held(m, t, notes, d, inst, v=.12):
    for n, p in zip(notes, (0, -.4, .4, .2, -.2)): m.add(t, inst(hz(n), d), v, p)
sea = lambda d: filt(noise(d), 500) * (1 + np.sin(T(d) * 2.2)) * env(d, .5, 1.5)

def crossing():
    m = Film(20); B = 6.4 / 3; bpm = 240 / B                                                        # three bars to each of the first two shots
    m.add(0, wind(20), .14); m.add(0, sea(13), .06)
    m.theme('campaign_crossing', 0, 3, bpm=bpm, lead=bell, lv=.12, drums=False, pad=.07, arp=.07, low=0)
    m.add(1, crash(2), .08); [m.add(1 + i * .12, bell(hz(n), 1), .08, p) for i, (n, p) in enumerate(((69, -.5), (76, .5), (81, 0)))]         # the title
    m.add(6.2, whoosh(.5, 400, 5000), .25); m.theme('campaign_crossing', 6.4, 3, 3, bpm=bpm, lead=strings, lv=.24, drums='', pad=.11, arp=.1, low=.22)
    [m.add(6.4 + i * B / 2, timp(55), .28) for i in range(6)]
    held(m, 12.8, (33, 45, 52), 1.5, choir, .14); [m.add(12.9 + i * .3, kick(), .2 + .04 * i) for i in range(4)]; m.add(13.1, riser(1.), .35)   # the cradle, dark
    m.add(14.1, boom(3), .8); m.add(14.1, crash(3), .3); m.add(14.1, clang(4, 392), .14); m.add(14.1, crackle(5.9), .16)                        # and lit
    m.theme('campaign_crossing', 14.1, 3, 6, bpm=240 / (5.9 / 3), lead=brass, lv=.24, pad=.13, arp=.1, low=.3, chorus=.12); m.save('crossing', 1.4)

def greenstep():
    m = Film(20); bpm = 75                                                                          # 3.2 s a bar: two bars a shot, and a lamp on each half beat
    m.add(0, wind(20), .09); m.add(0, sea(20), .05)
    m.theme('campaign_greenstep', 0, 2, bpm=bpm, lead=bell, lv=.12, drums=False, pad=.08, arp=.09, low=.14)
    m.add(1, crash(2), .06); [m.add(1 + i * .12, bell(hz(n), 1), .08, p) for i, (n, p) in enumerate(((67, -.5), (74, .5), (79, 0)))]         # the title
    m.theme('campaign_greenstep', 6.4, 2, 2, bpm=bpm, lead=strings, lv=.22, drums=False, pad=.11, arp=.1, low=.2, chorus=.1)
    m.theme('campaign_greenstep', 12.8, 2, 4, bpm=bpm, lead=strings, lv=.24, drums=False, pad=.13, arp=.1, low=.24, chorus=.14)
    for i, n in enumerate((67, 71, 74, 76, 79, 83, 86)): m.add(14.4 + i * .4, bell(hz(n), 1), .13, -.6 + i * .2); m.add(14.4 + i * .4, harp(hz(n + 12), .1), .08, -.6 + i * .2)   # seven lamps
    m.add(17.6, boom(1.8, 50), .35); m.add(17.6, whoosh(.6, 600, 7000), .22); held(m, 17.6, (55, 62, 67, 71), 2., choir, .12); m.add(17.6, crackle(2.4), .12)   # the hold's fire
    m.save('greenstep', 1.5)

def hearthwell():
    m = Film(20)
    m.add(0, wind(7.5), .14); m.add(0, crackle(7), .16); held(m, 0, (38, 50, 57), 6.2, choir, .13); [m.add(.2 + i * 1.45, timp(73), .2) for i in range(5)]   # the Wellfire
    m.add(1, crash(2), .1); m.add(1, boom(2, 45), .3); m.theme('campaign_wartable', 1, 2, bpm=240 / 2.9, lead=bell, lv=.13, drums=False, pad=.09, arp=.08, low=.18)
    m.add(6.6, whoosh(.5, 300, 4000), .25); m.add(6.8, crackle(6.4), .14); [held(m, 6.8 + i * 3.2, c, 3.1, choir, .12) for i, c in enumerate(((38, 45, 53), (34, 41, 50)))]   # the anvil
    for t, f, p in ((8., 523, 0), (8.7, 659, .5), (9.4, 784, -.5)): m.add(t, clang(1.6, f), .16, p); m.add(t, shot(1200, .08, .2), .06, p)   # three sparks, as it was struck
    m.add(9, howl(2.6, 170), .07); m.add(11.2, riser(2.), .4); [m.add(11.2 + i * .25, kick(), .18 + .03 * i) for i in range(8)]
    m.add(13.2, boom(3, 30), .9); m.add(13.2, crash(3), .32); m.add(13.3, roar(2.2, 44), .16); m.add(13.2, crackle(6.8), .12)                 # the Blood Moon
    m.theme('eclipse', 13.2, 4, lead=brass, lv=.2, pad=.12, arp=.07, low=.32, chorus=.1); [m.add(13.2 + q, howl(1.2, f), .08, p) for q, f, p in ((1.7, 360, .6), (3.6, 300, -.5), (5.2, 420, .2))]
    m.save('hearthwell', 1.6)

def citadel():
    m = Film(22.5)
    m.add(0, crackle(6.5), .16); held(m, 0, (38, 45, 51, 56), 3., strings, .12); [m.add(.3 + i * .6, timp(73), .22) for i in range(5)]; m.add(.7, riser(1.1), .18)   # the hammer, up
    m.add(1.75, whoosh(.5, 300, 3000)[::-1], .22); m.add(3.3, clang(3, 784), .2, 0, .5); held(m, 3.3, (50, 57, 62, 66), 3., choir, .14)                           # and down
    [m.add(3.9 + i * .42, bell(hz(n), 1), .1, p) for i, (n, p) in enumerate(((74, 0), (78, -.4), (81, .4), (86, 0), (81, .3), (78, -.3)))]
    B = 8.1 / 4; m.theme('campaign_citadel', 6.5, 4, bpm=240 / B, lead=strings, lv=.2, pad=.1, arp=.08, low=.26)                                               # the lanterns
    [m.add(6.5 + i * B / 4, filt(noise(.09), 500) * env(.09, .002, .05), .12 + .012 * i, .4 * np.sin(i)) for i in range(16)]
    m.add(12.4, riser(1.), .3); m.add(13.4, boom(2, 45), .5); m.add(13.4, whoosh(.6, 600, 7000), .3); m.add(13.4, crackle(9.1), .14)
    C = 14.6; B = 1.75; m.add(C, crash(3), .32); m.add(C, boom(3), .6)                                                                                         # the whole fire: the name lands on its third bar
    m.theme('campaign_citadel', C, 4, 4, bpm=240 / B, lead=brass, lv=.24, pad=.13, arp=.1, low=.3, chorus=.14)
    m.add(17.6, riser(.5), .2); m.add(18.1, crash(3), .35); m.add(18.1, boom(3), .7); m.add(18.1, clang(4, 392), .15)
    [held(m, C + 4 * B, (38, 50, 57, 62, 66), 1.4, x, .12) for x in (brass, choir)]; m.save('citadel', 1.3)

FILMS = {'crossing': crossing, 'greenstep': greenstep, 'hearthwell': hearthwell, 'citadel': citadel}
for k in sys.argv[1:] or FILMS: FILMS[k]()
