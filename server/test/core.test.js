import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseYouTubeUrl } from '../src/validate.js';
import { buildDownloadArgs, isValidRequest, pickHeights, MP3_QUALITIES } from '../src/formats.js';
import { createJobStore } from '../src/jobs.js';

test('parseYouTubeUrl accepts youtube hosts', () => {
  for (const u of [
    'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
    'https://youtube.com/watch?v=dQw4w9WgXcQ&list=PL123',
    'https://m.youtube.com/watch?v=dQw4w9WgXcQ',
    'https://music.youtube.com/watch?v=dQw4w9WgXcQ',
    'https://youtu.be/dQw4w9WgXcQ',
    'https://www.youtube.com/shorts/dQw4w9WgXcQ',
    'youtu.be/dQw4w9WgXcQ',
    '  https://youtu.be/dQw4w9WgXcQ  ',
  ]) {
    assert.ok(parseYouTubeUrl(u), u);
  }
});

test('parseYouTubeUrl rejects other hosts and garbage', () => {
  for (const u of ['', 'hello', 'https://vimeo.com/1', 'https://youtube.com.evil.com/watch?v=x',
    'file:///c:/x', 'https://evilyoutube.com/watch?v=x', null, undefined]) {
    assert.equal(parseYouTubeUrl(u), null, String(u));
  }
});

test('mp4 args prefer h264/aac at the chosen height and merge to mp4', () => {
  const args = buildDownloadArgs({ format: 'mp4', quality: 1080, outDir: 'C:/tmp/x' });
  const s = args.join(' ');
  assert.match(s, /-S res:1080,vcodec:h264,acodec:aac/);
  assert.match(s, /--merge-output-format mp4/);
  assert.ok(args.includes('--no-playlist'));
});

test('mp3 args extract audio at bitrate', () => {
  const s = buildDownloadArgs({ format: 'mp3', quality: 192, outDir: 'C:/tmp/x' }).join(' ');
  assert.match(s, /-x --audio-format mp3 --audio-quality 192K/);
  assert.match(s, /--no-playlist/);
});

test('yt-dlp output is forced to utf-8 (accented titles on Windows)', () => {
  for (const format of ['mp3', 'mp4']) {
    assert.match(buildDownloadArgs({ format, quality: 192, outDir: 'x' }).join(' '), /--encoding utf-8/);
  }
});

test('isValidRequest', () => {
  assert.ok(isValidRequest({ format: 'mp3', quality: 320 }));
  assert.ok(isValidRequest({ format: 'mp4', quality: 720 }));
  assert.ok(!isValidRequest({ format: 'mp3', quality: 999 }));
  assert.ok(!isValidRequest({ format: 'mp4', quality: 'abc' }));
  assert.ok(!isValidRequest({ format: 'wav', quality: 128 }));
  assert.deepEqual(MP3_QUALITIES, [128, 192, 320]);
});

test('pickHeights returns unique sorted video heights', () => {
  const info = { formats: [
    { vcodec: 'none', height: null }, { vcodec: 'avc1', height: 720 },
    { vcodec: 'vp9', height: 1080 }, { vcodec: 'avc1', height: 720 },
    { vcodec: 'avc1', height: 144 }, { vcodec: 'images', height: 90, format_note: 'storyboard' },
  ] };
  assert.deepEqual(pickHeights(info), [144, 720, 1080]);
});

test('job store: take works once, concurrency is limited', async () => {
  let running = 0, peak = 0;
  const releases = [];
  const store = createJobStore({
    ttlMs: 60_000, maxConcurrent: 2,
    run: (job, update) => new Promise((resolve) => {
      running++; peak = Math.max(peak, running);
      releases.push(() => { running--; update({ status: 'done', filePath: 'x' }); resolve(); });
    }),
  });
  const jobs = [store.create({}), store.create({}), store.create({})];
  await new Promise((r) => setImmediate(r));
  assert.equal(running, 2);
  assert.equal(jobs[2].status, 'queued');
  releases.shift()();
  await new Promise((r) => setImmediate(r));
  assert.equal(running, 2);
  releases.forEach((f) => f());
  await new Promise((r) => setImmediate(r));
  assert.equal(peak, 2);
  assert.equal(store.get(jobs[0].id).status, 'done');
  assert.ok(store.take(jobs[0].id));
  assert.equal(store.take(jobs[0].id), null);
  assert.equal(store.get('nope'), null);
});

test('job store: run errors mark job as error', async () => {
  const store = createJobStore({ ttlMs: 1000, maxConcurrent: 1, run: async () => { throw new Error('boom'); } });
  const job = store.create({});
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(store.get(job.id).status, 'error');
});
