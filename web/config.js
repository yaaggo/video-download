// Endereço do servidor no seu PC (Tailscale Funnel). Troque pelo seu, ex.:
// 'https://meu-pc.tail1234.ts.net'
window.SERVER_URL = /^(localhost|127\.0\.0\.1)$/.test(location.hostname)
  ? 'http://127.0.0.1:8787'
  : 'https://phastos.tail76b851.ts.net';
