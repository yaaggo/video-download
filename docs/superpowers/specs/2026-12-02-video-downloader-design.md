# Video Downloader — design

## Intenção
Um site simples para o Yago e a mãe dele (em outra casa) baixarem vídeos do YouTube:
colar o link, escolher MP3 ou MP4, escolher a qualidade, baixar. Precisa funcionar
igualmente bem no PC e no celular. Visual minimalista, preto, seguindo a identidade
do projeto visor (`D:\visor-gta`). Deve ser leve.

## Objetivos
- Fluxo de 3 passos: link → formato/qualidade → download.
- MP4 em qualquer qualidade que o vídeo tenha; MP3 de verdade.
- Funciona fora de casa (a mãe acessa pela internet dela).
- Totalmente responsivo; no celular o arquivo vai para Downloads/Arquivos.

## Não-objetivos
- Playlists, canais, outros sites além do YouTube (yt-dlp suporta, mas não é foco).
- Contas de usuário, histórico, fila de vários downloads.
- Uso público.

## Anti-objetivos
- Site aberto para qualquer um usar a internet/PC do Yago.
- Página pesada (framework, dezenas de dependências).
- Reencodar vídeo à toa (gasta CPU e demora).

## Restrições
- A Vercel não baixa do YouTube de forma confiável (IP de datacenter é bloqueado) e
  não tem ffmpeg prático. Então ela só hospeda o site.
- O download roda no PC do Yago (Windows 11, IP residencial). Se o PC estiver
  desligado, o site mostra "servidor offline".
- Arquivos grandes não podem passar pela Vercel (limites e banda): o navegador fala
  direto com o PC.

## Abordagens consideradas
1. **Site na Vercel + servidor de download no PC via túnel** — escolhida. Grátis,
   IP residencial (quase sem bloqueio), qualidade total. Custo: PC ligado.
2. Site na Vercel + VPS — sempre ligado, mas IP de datacenter é bloqueado; exige
   cookies e manutenção, e custa.
3. Tudo na Vercel — limitado a 360p e sem MP3 real; quebra com frequência.

Um Raspberry Pi Pico (RP2040) foi descartado: é microcontrolador, não roda Linux.
O servidor é portável para um Pi 3/4/5/Zero 2 W ou notebook depois, sem mudar o site.

## Arquitetura

```
[navegador: PC ou celular]
   │  página estática
   ├──────────────► Vercel (web/)
   │  API + arquivo (direto, com CORS)
   └──────────────► URL pública fixa do túnel ──► servidor no PC (server/)
                                                     ├─ yt-dlp.exe
                                                     └─ ffmpeg.exe
```

### Site (`web/`, na Vercel)
- HTML + CSS + JS puros, sem build e sem framework. Alvo: < 30 KB no total (sem a fonte).
- Uma tela só:
  1. Campo de link (aceita colar; botão "colar" no celular via Clipboard API quando disponível).
  2. Ao colar um link válido, busca as informações: miniatura, título, duração.
  3. Alternância MP3 / MP4 (controle segmentado).
  4. Qualidade: MP4 → alturas disponíveis no vídeo (ex.: 360p, 720p, 1080p, 4K);
     MP3 → 128 / 192 / 320 kbps.
  5. Botão "Baixar" → barra de progresso (baixando → convertendo → pronto) → o arquivo baixa sozinho.
- Senha compartilhada: pedida uma vez, guardada no `localStorage`.
- Estados: PC offline, senha errada, link inválido, vídeo indisponível, erro no download.
- A URL do servidor fica num `config.js` do site.

### Identidade visual (tirada do visor)
- Fundo `#0a0a0a`; superfícies `#111111` / `#181818` / `#1b1b1b`; hover `#1f1f1f`.
- Bordas `#242424` (forte `#333333`); texto `#ededed`; secundário `#8b8b8b`; apagado `#555555`.
- Ação principal: fundo `#fafafa`, texto `#0a0a0a`.
- Fonte Inter Variable (fallback `system-ui`); raios 8 / 12 / 18 / 26 px.
- Sombra de "ilha": `0 0 0 1px #ffffff12, 0 12px 40px #0008`.
- Movimento: curvas `--out` e `--spring` do visor, 160–380 ms; respeitar `prefers-reduced-motion`.
- Mobile: alvos de toque ≥ 44 px, inputs com fonte ≥ 16 px (sem zoom no iOS), safe-area, `100dvh`.

### Servidor (`server/`, no PC)
- Node.js, sem dependências npm (módulo `http` nativo). Chama `yt-dlp.exe` e `ffmpeg.exe`.
- Endpoints. `/health`, `/info` e `POST /jobs` exigem a senha no header `Authorization`.
  `EventSource` e o download por navegação não conseguem enviar headers, então
  `/events` e `/file` são autorizados pelo próprio `id` do job: aleatório (UUID v4),
  válido por 30 min, e o arquivo só pode ser baixado uma vez.
  - `GET /health` → ok (o site usa para saber se o PC está online).
  - `GET /info?url=` → título, miniatura, duração, alturas disponíveis.
  - `POST /jobs` `{url, format: "mp3"|"mp4", quality}` → `{id}`.
  - `GET /jobs/:id/events` → progresso por SSE (porcentagem e fase).
  - `GET /jobs/:id/file` → envia o arquivo com `Content-Disposition: attachment`
    e apaga o temporário depois de enviar (ou após 30 min, se ninguém buscar).
- MP4: prefere H.264 + AAC até 1080p (toca em qualquer celular, WhatsApp etc.) e só
  junta (`-c copy`), sem reencodar. Acima de 1080p o YouTube só tem VP9/AV1: junta
  em MP4 sem reencodar.
- MP3: extrai o áudio e converte com ffmpeg na taxa escolhida; coloca título e capa.
- CORS liberado só para o domínio do site na Vercel (e localhost em desenvolvimento).
- No máximo 2 downloads ao mesmo tempo.
- Limitar URLs a domínios do YouTube (`youtube.com`, `youtu.be`, `music.youtube.com`).

### Túnel
- **Tailscale Funnel** (decisão minha): grátis, URL HTTPS fixa
  (`https://<nome-do-pc>.<tailnet>.ts.net`), sem precisar comprar domínio nem abrir porta.
- Alternativa se o Funnel ficar lento: Cloudflare Tunnel com domínio próprio (~R$ 60/ano).
  O túnel rápido grátis da Cloudflare muda de URL a cada reinício, por isso não serve.

### Rodar e manter
- Instalação no PC: `winget` para yt-dlp, ffmpeg, Node e Tailscale.
- Script `start.ps1` que sobe servidor + Funnel; opção de iniciar com o Windows (Agendador de Tarefas).
- yt-dlp precisa de atualização frequente (o YouTube muda): o servidor roda `yt-dlp -U`
  ao iniciar e uma vez por dia.

## Consumo estimado no PC
- Parado: ~50–80 MB de RAM, CPU ~0%.
- MP4: dominado pela internet; juntar áudio e vídeo leva alguns segundos.
- MP3: um núcleo por alguns segundos para uma música de 4 min.
- Internet: cada download passa duas vezes pela conexão de casa (baixa do YouTube, depois
  sobe para quem pediu). Para a mãe, a velocidade de **upload** da casa do Yago é o gargalo.
- Disco: só temporário; apagado depois do envio.

## Decisões deixadas para quem constrói
- Estrutura interna dos arquivos e nomes de funções.
- Texto exato das mensagens (em português, curto).
- Ícones (SVG inline, sem biblioteca).
