import http from 'node:http';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { createHash, timingSafeEqual } from 'node:crypto';
import path from 'node:path';
import { parseYouTubeUrl } from './validate.js';
import { isValidRequest } from './formats.js';
import { createJobStore } from './jobs.js';

const MIME = { '.mp4': 'video/mp4', '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.webm': 'video/webm' };
const hash = (s) => createHash('sha256').update(String(s)).digest();

export function createApp({ password, allowedOrigins = [], ytdlp, ttlMs = 30 * 60_000, maxConcurrent = 2 }) {
  if (!password) throw new Error('PASSWORD não definida');
  const expected = hash(password);
  const jobs = createJobStore({
    ttlMs, maxConcurrent,
    run: (job, update) => ytdlp.download(job, update),
    onExpire: (job) => ytdlp.cleanup(job),
  });

  const authorized = (req) => {
    const m = /^Bearer (.+)$/.exec(req.headers.authorization || '');
    return !!m && timingSafeEqual(hash(m[1]), expected);
  };

  function cors(req, res) {
    const origin = req.headers.origin;
    if (origin && allowedOrigins.includes(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      res.setHeader('Access-Control-Expose-Headers', 'Content-Disposition, Content-Length');
      res.setHeader('Access-Control-Max-Age', '86400');
    }
    res.setHeader('Vary', 'Origin');
  }

  const json = (res, status, body) => {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(body));
  };

  async function readJson(req) {
    let body = '';
    for await (const chunk of req) {
      body += chunk;
      if (body.length > 10_000) throw new Error('grande demais');
    }
    return JSON.parse(body);
  }

  function events(req, res, job) {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no', Connection: 'keep-alive',
    });
    const send = (state) => {
      res.write(`data: ${JSON.stringify(state)}\n\n`);
      if (state.status === 'done' || state.status === 'error') finish();
    };
    const beat = setInterval(() => res.write(': ping\n\n'), 15_000);
    let unsubscribe = () => {};
    let closed = false;
    function finish() {
      if (closed) return;
      closed = true;
      clearInterval(beat);
      unsubscribe();
      res.end();
    }
    req.on('close', finish);
    unsubscribe = jobs.subscribe(job, send);
    send(jobs.publicState(job));
  }

  async function sendFile(res, job) {
    const name = path.basename(job.filePath).normalize('NFC');
    const ext = path.extname(name).toLowerCase();
    let size;
    try { size = (await stat(job.filePath)).size; } catch {
      Promise.resolve(ytdlp.cleanup(job)).catch(() => {});
      return json(res, 404, { error: 'Arquivo não encontrado.' });
    }
    const ascii = name.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_');
    res.writeHead(200, {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Content-Length': size,
      'Content-Disposition': `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`,
      'Cache-Control': 'no-store',
    });
    const stream = createReadStream(job.filePath);
    stream.pipe(res);
    res.on('close', () => { stream.destroy(); Promise.resolve(ytdlp.cleanup(job)).catch(() => {}); });
  }

  async function handle(req, res) {
    cors(req, res);
    if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }
    const url = new URL(req.url, 'http://x');
    const parts = url.pathname.split('/').filter(Boolean);

    // Job-id routes: the unguessable id is the credential (EventSource/navigation can't send headers).
    if (parts[0] === 'jobs' && parts.length === 3 && req.method === 'GET') {
      if (parts[2] === 'events') {
        const job = jobs.get(parts[1]);
        return job ? events(req, res, job) : json(res, 404, { error: 'Download não encontrado.' });
      }
      if (parts[2] === 'file') {
        const job = jobs.take(parts[1]);
        return job ? sendFile(res, job) : json(res, 404, { error: 'Download expirou ou já foi baixado.' });
      }
    }

    if (!authorized(req)) return json(res, 401, { error: 'Senha incorreta.' });

    if (url.pathname === '/health' && req.method === 'GET') return json(res, 200, { ok: true });

    if (url.pathname === '/info' && req.method === 'GET') {
      const target = parseYouTubeUrl(url.searchParams.get('url'));
      if (!target) return json(res, 400, { error: 'Link do YouTube inválido.' });
      try { return json(res, 200, await ytdlp.getInfo(target)); } catch (e) { return json(res, 422, { error: e.message }); }
    }

    if (url.pathname === '/jobs' && req.method === 'POST') {
      let body;
      try { body = await readJson(req); } catch { return json(res, 400, { error: 'Pedido inválido.' }); }
      const target = parseYouTubeUrl(body?.url);
      const params = { url: target, format: body?.format, quality: body?.quality };
      if (!target || !isValidRequest(params)) return json(res, 400, { error: 'Pedido inválido.' });
      const job = jobs.create(params);
      return json(res, 201, { id: job.id });
    }

    json(res, 404, { error: 'Não encontrado.' });
  }

  const server = http.createServer((req, res) => {
    handle(req, res).catch((e) => {
      console.error(e);
      if (!res.headersSent) json(res, 500, { error: 'Erro no servidor.' });
      else res.end();
    });
  });
  server.on('close', () => jobs.clear());
  return server;
}
