// The four campaign films: each file CAMPAIGN_FILMS names is in public/, is an MP4 a browser can start at once,
// and is the size and shape cinematics/tools/render_campaign_films.mjs makes from its composition.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { CAMPAIGN_FILMS } from '../public/campaign.js';

const IDS = ['crossing', 'greenstep', 'hearthwell', 'citadel'], MB = 1024 * 1024;
const at = (path) => new URL(`../${path}`, import.meta.url);
const hasProbe = spawnSync('ffprobe', ['-version'], { windowsHide: true }).status === 0;
/** The seconds a composition says it runs. */
const length = (id) => Number(/data-composition-id="([\w-]+)"[^>]*data-duration="([\d.]+)"/.exec(readFileSync(at(`cinematics/compositions/${id}.html`), 'utf8'))?.[2]);

test('CAMPAIGN_FILMS names the four campaign films, each with its file in public/', () => {
  const films = Object.values(CAMPAIGN_FILMS).filter((f) => f.kind === 'campaign');
  assert.deepEqual(films.map((f) => f.id), IDS);
  for (const f of films) {
    assert.equal(f.src, `${f.id}.mp4`);
    assert.ok(existsSync(at(`public/${f.src}`)), `public/${f.src} is missing`);
  }
});

test('each film is a compact MP4 with its index at the front', () => {
  for (const id of IDS) {
    const file = readFileSync(at(`public/${id}.mp4`)), size = statSync(at(`public/${id}.mp4`)).size;
    assert.equal(file.toString('latin1', 4, 8), 'ftyp', `${id}.mp4 does not start with an ftyp box`);
    assert.ok(['isom', 'mp42', 'iso5', 'avc1'].includes(file.toString('latin1', 8, 12)), `${id}.mp4 has an unknown brand`);
    const moov = file.indexOf('moov'), mdat = file.indexOf('mdat');
    assert.ok(moov > 0 && moov < mdat, `${id}.mp4 was not written with +faststart`);        // or the film cannot start until it has all arrived
    assert.ok(size >= 0.5 * MB && size <= 6 * MB, `${id}.mp4 is ${(size / MB).toFixed(2)} MB`);
  }
});

test('each film has a composition of its own name and a sane length', () => {
  for (const id of IDS) {
    const html = readFileSync(at(`cinematics/compositions/${id}.html`), 'utf8');
    assert.match(html, new RegExp(`data-composition-id="${id}"`));
    assert.match(html, new RegExp(`id="${id}-screen"`));
    assert.ok(length(id) >= 15 && length(id) <= 25, `${id} runs ${length(id)} s`);
  }
});

test('each film is 960 by 540 H.264 yuv420p with a sound track, as long as its composition', { skip: !hasProbe && 'ffprobe is not installed' }, () => {
  for (const id of IDS) {
    const out = spawnSync('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', at(`public/${id}.mp4`).pathname.replace(/^\/(\w:)/, '$1')], { encoding: 'utf8', windowsHide: true });
    assert.equal(out.status, 0, out.stderr);
    const { streams, format } = JSON.parse(out.stdout), v = streams.find((s) => s.codec_type === 'video'), a = streams.find((s) => s.codec_type === 'audio');
    assert.deepEqual([v.codec_name, v.width, v.height, v.pix_fmt, v.r_frame_rate], ['h264', 960, 540, 'yuv420p', '30/1'], id);
    assert.equal(a?.codec_name, 'aac', `${id}.mp4 has no AAC sound track`);
    assert.ok(Math.abs(Number(format.duration) - length(id)) < 0.15, `${id}.mp4 runs ${format.duration} s, its composition ${length(id)} s`);
  }
});
