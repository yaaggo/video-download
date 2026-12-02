# video-download

Site: https://video-download-henna.vercel.app

Site minimalista para baixar vídeos do YouTube em MP4 ou MP3, no PC e no celular.

- `web/` — o site (HTML/CSS/JS puros), hospedado na Vercel.
- `server/` — servidor no seu PC (Node, sem dependências) que baixa com **yt-dlp** e **ffmpeg**.
  O site fala direto com ele pela internet via **Tailscale Funnel**.

```
navegador ──► Vercel (site)
    └───────► https://seu-pc.tailnet.ts.net ──► servidor no PC ──► yt-dlp + ffmpeg
```

## 1. Preparar o PC (uma vez)

```powershell
winget install OpenJS.NodeJS.LTS yt-dlp.yt-dlp Gyan.FFmpeg Tailscale.Tailscale
```

Copie `server/.env.example` para `server/.env` e defina:

- `PASSWORD` — a senha que você e quem mais usar vão digitar no site.
- `ALLOWED_ORIGINS` — o endereço do site na Vercel (ex.: `https://video-download.vercel.app`).

Teste:

```powershell
cd server; npm test; .\start.ps1
```

Para iniciar escondido ao entrar no Windows: `.\start.ps1 -Install`. Ele fica nos ícones ocultos
da barra de tarefas (clique direito: Abrir site, Ver log, Reiniciar servidor, Desligar).

## 2. Expor o servidor (Tailscale Funnel)

1. Abra o Tailscale e entre com sua conta (grátis).
2. No painel do Tailscale, em **Access controls**, habilite o Funnel quando ele pedir.
3. Rode:

```powershell
tailscale funnel --bg 8787
```

Ele mostra a URL pública, algo como `https://meu-pc.tail1234.ts.net`. O `--bg` mantém
o túnel ligado mesmo após reiniciar o PC.

## 3. Publicar o site (Vercel)

1. Coloque a URL do Funnel em `web/config.js`.
2. Na Vercel: **Add New → Project → importe este repositório**. O `vercel.json` já
   aponta para a pasta `web/`; não precisa configurar build.
3. Coloque a URL final do site em `ALLOWED_ORIGINS` no `server/.env` e reinicie o servidor.

## Uso

Abra o site, digite a senha (uma vez por aparelho), cole o link, escolha MP4/MP3 e a
qualidade, toque em **Baixar**. Se o PC estiver desligado, o site mostra "PC offline".

## Desenvolvimento local

```powershell
cd server; node --env-file=.env index.js     # servidor em 127.0.0.1:8787
python -m http.server 5500 --directory web   # site em http://localhost:5500
```

Com `ALLOWED_ORIGINS` incluindo `http://localhost:5500`.

> Para uso pessoal. Baixar vídeos pode violar os termos de uso do YouTube.
