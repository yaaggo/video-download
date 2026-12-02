import { tmpdir } from 'node:os';
import path from 'node:path';
import { rm } from 'node:fs/promises';
import { createApp } from './src/app.js';
import { createYtdlp } from './src/ytdlp.js';

const PORT = Number(process.env.PORT || 8787);
const allowedOrigins = (process.env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean);
const tmpRoot = path.join(tmpdir(), 'video-download');
await rm(tmpRoot, { recursive: true, force: true }); // leftovers from a previous run

const ytdlp = createYtdlp({ bin: process.env.YTDLP_PATH || 'yt-dlp', tmpRoot });
const server = createApp({ password: process.env.PASSWORD, allowedOrigins, ytdlp });

// YouTube changes often: keep yt-dlp fresh.
const update = async () => console.log('[yt-dlp]', await ytdlp.selfUpdate());
update();
setInterval(update, 24 * 60 * 60_000).unref();

server.listen(PORT, '127.0.0.1', () => {
  console.log(`Servidor em http://127.0.0.1:${PORT}`);
  console.log('Origens permitidas:', allowedOrigins.join(', ') || '(nenhuma)');
});
