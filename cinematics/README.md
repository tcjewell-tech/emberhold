# Emberhold cinematics

Three 16-bit films, made with [HyperFrames](https://hyperframes.heygen.com) (it turns a web page into a video, frame by frame).

| Film | Length | What happens |
| --- | --- | --- |
| `sundering` | 51.5 s | The game's opening: the star breaks, the ash comes, Maren Holt strikes the Ember in three |
| `nightfall` | 39.6 s | The battle opens: dusk, the Tide, the five heroes, the first blow on the hold |
| `last-ember` | 56 s | The battle closes: the Sovereign falls, two fires go home, a new Day 1 |

## Render

From this folder, `npx hyperframes render --quality delivery -o renders/emberhold-cinematics.mp4` makes the full cut.
The films start at 0, 51.5 and 91.1 seconds of it; cut there for single files.

The game plays small copies from `public/`. 960x540 is two pixels to each art pixel, so nothing is lost. For each film:

```bash
ffmpeg -i renders/sundering.mp4 -vf scale=960:540:flags=area -c:v libx264 -preset slow -crf 24 -pix_fmt yuv420p -c:a aac -b:a 128k -movflags +faststart ../public/sundering.mp4
```

## Files

- `compositions/*.html`: one film each. Every shot is a function of the time.
- `px.js`: the renderer. 480x270 art pixels, 15-bit colour, parallax, Mode 7, dither, particles.
- `assets/art/`: plates and sprites, cut from the painted originals by `tools/cut_sprites.py`.
- `assets/audio/`: the soundtracks, made by `tools/score.py` from the game's own themes (`tools/export_themes.mjs` reads them out of `public/sound.js`). Hits are timed to the picture: move a shot and you must move its sound.
- `assets/fonts/`: Silkscreen, the game's HUD font, with its licence.
