import { spawn } from 'node:child_process';
import { mkdir, rm } from 'node:fs/promises';
import path from 'node:path';
import { buildDownloadArgs, pickHeights, ENCODING } from './formats.js';

const ENV = { ...process.env, PYTHONUTF8: '1', PYTHONIOENCODING: 'utf-8' };

function run(bin, args, { onLine } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(bin, args, { env: ENV, windowsHide: true });
    let out = '', err = '', buf = '';
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (d) => {
      out += d;
      if (!onLine) return;
      buf += d;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) { onLine(buf.slice(0, i).trim()); buf = buf.slice(i + 1); }
    });
    child.stderr.on('data', (d) => { err += d; });
    child.on('error', reject);
    child.on('close', (code) => {
      if (onLine && buf.trim()) onLine(buf.trim());
      code === 0 ? resolve(out) : reject(new Error(friendlyError(err)));
    });
  });
}

export function friendlyError(stderr = '') {
  const s = stderr.toLowerCase();
  if (s.includes('sign in to confirm') || s.includes('not a bot')) return 'O YouTube bloqueou o pedido. Tente de novo mais tarde.';
  if (s.includes('private video')) return 'Esse vídeo é privado.';
  if (s.includes('age') && s.includes('sign in')) return 'Esse vídeo pede login (restrição de idade).';
  if (s.includes('live event') || s.includes('is live')) return 'Transmissões ao vivo não são suportadas.';
  if (s.includes('unavailable') || s.includes('not available')) return 'Vídeo indisponível.';
  return 'Não deu para baixar esse vídeo.';
}

export function createYtdlp({ bin = 'yt-dlp', tmpRoot }) {
  return {
    async getInfo(url) {
      const out = await run(bin, [...ENCODING, '-J', '--no-playlist', '--no-warnings', url]);
      const info = JSON.parse(out);
      return {
        title: info.title, thumbnail: info.thumbnail, duration: info.duration ?? null,
        uploader: info.uploader ?? info.channel ?? null, heights: pickHeights(info),
      };
    },

    async download(job, update) {
      const { url, format, quality } = job.params;
      const outDir = path.join(tmpRoot, job.id);
      job.dir = outDir;
      await mkdir(outDir, { recursive: true });
      const streams = format === 'mp4' ? 2 : 1;
      let index = -1, last = 0, filePath = null;
      await run(bin, [...buildDownloadArgs({ format, quality, outDir }), url], {
        onLine(line) {
          if (line.startsWith('FILE ')) { filePath = line.slice(5); return; }
          const m = line.match(/^PROG\s+([\d.]+)%/);
          if (m) {
            const p = parseFloat(m[1]);
            // a new stream starts when the percentage drops back (video, then audio)
            if (index < 0 || p + 5 < last) index = Math.min(index + 1, streams - 1);
            last = p;
            update({ status: 'downloading', progress: Math.min(99, Math.round(((index + p / 100) / streams) * 100)) });
          } else if (/^\[(Merger|ExtractAudio|EmbedThumbnail|Metadata|ThumbnailsConvertor)\]/.test(line)) {
            update({ status: 'converting' });
          }
        },
      });
      if (!filePath) throw new Error('Não deu para baixar esse vídeo.');
      update({ status: 'done', progress: 100, filePath });
    },

    async cleanup(job) {
      if (job.dir) await rm(job.dir, { recursive: true, force: true });
    },

    async selfUpdate() {
      try { return (await run(bin, ['-U'])).trim().split('\n').pop(); } catch (e) { return e.message; }
    },
  };
}
