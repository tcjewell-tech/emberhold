// Writes the music tables of public/sound.js and sound-extra.js to themes.json for score.py.   node tools/export_themes.mjs <repo root>
import { readFileSync, writeFileSync } from 'node:fs'; import { pathToFileURL } from 'node:url';
const root = process.argv[2]; const { EXTRA_THEMES } = await import(pathToFileURL(root + '/public/sound-extra.js'));
const src = readFileSync(root + '/public/sound.js', 'utf8'); const n = src.replaceAll('\r', ''), a = n.indexOf('const major'), b = n.indexOf('\n};\n', a) + 4;
const t = new Function('EXTRA_THEMES', n.slice(a, b) + ';return themes')(EXTRA_THEMES); writeFileSync(new URL('themes.json', import.meta.url), JSON.stringify(t)); console.log(Object.keys(t).join(' '));
