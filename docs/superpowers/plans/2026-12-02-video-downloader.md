# Video Downloader Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Site estático na Vercel + servidor Node no PC que baixa do YouTube com yt-dlp/ffmpeg.

**Architecture:** `web/` (HTML/CSS/JS puros) fala direto, via CORS, com `server/` (Node `http` nativo, sem deps) exposto por Tailscale Funnel. Jobs com id UUID, progresso por SSE, arquivo enviado uma vez e apagado.

**Tech Stack:** Node 22 (`node:test`, `--env-file`), yt-dlp, ffmpeg, HTML/CSS/JS.

**Spec:** `docs/superpowers/specs/2026-12-02-video-downloader-design.md`

## Global Constraints
- Zero dependências npm, no servidor e no site.
- Site < 30 KB sem a fonte; cores/raios/curvas do visor (ver spec).
- Textos em português, curtos.
- Só URLs de `youtube.com`, `www.youtube.com`, `m.youtube.com`, `music.youtube.com`, `youtu.be`.
- MP3: 128 / 192 / 320 kbps. Máx. 2 jobs simultâneos. Job expira em 30 min.
- `server/.env` nunca é commitado (`PASSWORD`, `PORT=8787`, `ALLOWED_ORIGINS`).

## Review Focus
- Link com playlist (`&list=`) → baixa só o vídeo (`--no-playlist`).
- Título com acento/emoji/`"` → nome do arquivo correto (`filename*=UTF-8''`).
- Senha errada → 401 e o site volta a pedir a senha.
- PC offline → site mostra "PC offline" em vez de travar.
- Arquivo pedido duas vezes ou após expirar → 404, temporário apagado.

---

### Task 1: Núcleo do servidor (validação, args do yt-dlp, jobs)
**Files:** `server/src/validate.js`, `server/src/formats.js`, `server/src/jobs.js`, `server/test/core.test.js`
**Produces:**
- `parseYouTubeUrl(input: string) -> string | null` (URL normalizada ou null)
- `buildDownloadArgs({format: 'mp3'|'mp4', quality: number, outDir: string}) -> string[]`
- `isValidRequest({format, quality}) -> boolean`
- `pickHeights(info) -> number[]` (alturas únicas, crescente, de formatos com vídeo)
- `createJobStore({ttlMs, maxConcurrent, run}) -> {create(params) -> job, get(id), take(id), cleanup()}`
- [ ] Testes: hosts aceitos/recusados; mp4 1080 → contém `-S res:1080,vcodec:h264,acodec:aac` e `--merge-output-format mp4`; mp3 192 → `-x --audio-format mp3 --audio-quality 192K`; ambos com `--no-playlist`; `take` só funciona uma vez; concorrência ≤ 2.
- [ ] Implementar, rodar `node --test`, commit.

### Task 2: yt-dlp runner + rotas HTTP
**Files:** `server/src/ytdlp.js`, `server/src/app.js`, `server/index.js`, `server/test/app.test.js`, `server/.env.example`, `server/start.ps1`
**Produces:** `createApp({password, allowedOrigins, ytdlp, jobs}) -> http.Server`; rotas `GET /health`, `GET /info?url=`, `POST /jobs`, `GET /jobs/:id/events`, `GET /jobs/:id/file`.
- [ ] Testes com ytdlp falso: 401 sem senha; CORS só para origem permitida; `/info` com URL inválida → 400; job completo → SSE `done` → arquivo com `Content-Disposition` UTF-8 → segunda vez 404.
- [ ] Implementar (`yt-dlp -U` no início e a cada 24 h), rodar testes, commit.

### Task 3: Site
**Files:** `web/index.html`, `web/styles.css`, `web/app.js`, `web/config.js`
- [ ] Tela única conforme spec; estados senha/offline/erro; verificar no navegador em 375 px e desktop; commit.

### Task 4: Ponta a ponta + GitHub
- [ ] Rodar servidor + site local, baixar um MP4 e um MP3 reais.
- [ ] README com passos de Tailscale Funnel e Vercel; criar repo privado `video-download`, push.
