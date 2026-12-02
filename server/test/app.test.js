import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, mkdir, access } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createApp } from '../src/app.js';

const ORIGIN = 'https://baixar.vercel.app';
let server, base, tmpRoot;
const AUTH = { Authorization: 'Bearer segredo' };

const fakeYtdlp = {
  async getInfo(url) {
    if (url.includes('bad')) throw new Error('Vídeo indisponível.');
    return { title: 'Música "boa" ção 🎵', thumbnail: 'https://i.ytimg.com/x.jpg', duration: 200, uploader: 'X', heights: [360, 720, 1080] };
  },
  async download(job, update) {
    update({ status: 'downloading', progress: 50 });
    job.dir = path.join(tmpRoot, job.id);
    await mkdir(job.dir, { recursive: true });
    const filePath = path.join(job.dir, 'Música boa – ção 🎵.mp3');
    await writeFile(filePath, 'abc');
    update({ status: 'converting' });
    update({ status: 'done', progress: 100, filePath });
  },
  async cleanup() {},
};

before(async () => {
  tmpRoot = await mkdtemp(path.join(tmpdir(), 'vd-'));
  server = createApp({ password: 'segredo', allowedOrigins: [ORIGIN], ytdlp: fakeYtdlp, ttlMs: 60_000 });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => { server.closeAllConnections(); server.close(); });

test('requires the password', async () => {
  assert.equal((await fetch(`${base}/health`)).status, 401);
  assert.equal((await fetch(`${base}/health`, { headers: { Authorization: 'Bearer errada' } })).status, 401);
  assert.equal((await fetch(`${base}/health`, { headers: AUTH })).status, 200);
});

test('CORS only for allowed origin, preflight ok', async () => {
  const ok = await fetch(`${base}/health`, { method: 'OPTIONS', headers: { Origin: ORIGIN } });
  assert.equal(ok.status, 204);
  assert.equal(ok.headers.get('access-control-allow-origin'), ORIGIN);
  const bad = await fetch(`${base}/health`, { headers: { ...AUTH, Origin: 'https://evil.com' } });
  assert.equal(bad.headers.get('access-control-allow-origin'), null);
});

test('/info validates the url', async () => {
  const r = await fetch(`${base}/info?url=${encodeURIComponent('https://vimeo.com/1')}`, { headers: AUTH });
  assert.equal(r.status, 400);
  const good = await fetch(`${base}/info?url=${encodeURIComponent('https://youtu.be/abc')}`, { headers: AUTH });
  assert.equal(good.status, 200);
  assert.deepEqual((await good.json()).heights, [360, 720, 1080]);
  const bad = await fetch(`${base}/info?url=${encodeURIComponent('https://youtu.be/bad')}`, { headers: AUTH });
  assert.equal(bad.status, 422);
  assert.equal((await bad.json()).error, 'Vídeo indisponível.');
});

test('POST /jobs rejects bad requests', async () => {
  const post = (body) => fetch(`${base}/jobs`, { method: 'POST', headers: { ...AUTH, 'Content-Type': 'application/json' }, body });
  assert.equal((await post(JSON.stringify({ url: 'https://youtu.be/a', format: 'wav', quality: 1 }))).status, 400);
  assert.equal((await post('not json')).status, 400);
  assert.equal((await fetch(`${base}/jobs`, { method: 'POST', body: '{}' })).status, 401);
});

test('job flow: events, file with utf-8 name, only once', async () => {
  const r = await fetch(`${base}/jobs`, {
    method: 'POST', headers: { ...AUTH, 'Content-Type': 'application/json' },
    body: JSON.stringify({ url: 'https://youtu.be/abc', format: 'mp3', quality: 192 }),
  });
  assert.equal(r.status, 201);
  const { id } = await r.json();

  const ev = await fetch(`${base}/jobs/${id}/events`);
  assert.equal(ev.headers.get('content-type'), 'text/event-stream');
  const text = await ev.text(); // stream closes after done
  assert.match(text, /"status":"done"/);

  const f = await fetch(`${base}/jobs/${id}/file`);
  assert.equal(f.status, 200);
  assert.equal(f.headers.get('content-type'), 'audio/mpeg');
  const cd = f.headers.get('content-disposition');
  assert.match(cd, /^attachment; filename="[^"]*"; filename\*=UTF-8''/);
  assert.ok(decodeURIComponent(cd.split("UTF-8''")[1]).includes('Música boa – ção 🎵.mp3'));
  assert.equal(await f.text(), 'abc');

  assert.equal((await fetch(`${base}/jobs/${id}/file`)).status, 404);
  assert.equal((await fetch(`${base}/jobs/nope/events`)).status, 404);
});
