(() => {
  const API = String(window.SERVER_URL || '').replace(/\/$/, '');
  const $ = (id) => document.getElementById(id);
  const el = {
    status: $('status'), statusText: $('statusText'), lock: $('lock'), pw: $('pw'), lockMsg: $('lockMsg'),
    form: $('form'), url: $('url'), paste: $('paste'), clear: $('clear'), preview: $('preview'), thumb: $('thumb'),
    title: $('title'), sub: $('sub'), qualities: $('qualities'), go: $('go'), goText: $('goText'), fill: $('fill'), msg: $('msg'),
  };
  const YT = /^(https?:\/\/)?((www|m|music)\.)?(youtube\.com|youtu\.be)\/\S+/i;
  const MP3 = [128, 192, 320];
  let password = localStorage.getItem('pw') || '';
  let info = null, infoFor = '', infoCtrl = null, busy = false, timer = 0;

  const api = (path, opts = {}) => fetch(API + path, {
    ...opts, headers: { Authorization: `Bearer ${password}`, ...(opts.headers || {}) },
  });

  function setStatus(state, text) { el.status.dataset.state = state; el.statusText.textContent = text; }
  function say(text, err = false) { el.msg.textContent = text; el.msg.classList.toggle('err', err); }
  function show(view) { el.lock.hidden = view !== 'lock'; el.form.hidden = view !== 'form'; }

  async function check() {
    setStatus('checking', 'conectando');
    try {
      const r = await api('/health');
      if (r.status === 401) { setStatus('online', 'PC online'); return lock(password ? 'Senha incorreta.' : ''); }
      if (!r.ok) throw 0;
      setStatus('online', 'PC online');
      show('form');
      return true;
    } catch {
      setStatus('offline', 'PC offline');
      show(password ? 'form' : 'lock');
      if (password) say('O PC está desligado ou sem internet.', true);
      return false;
    }
  }

  function lock(message) {
    show('lock');
    el.lockMsg.textContent = message || '';
    el.lockMsg.classList.toggle('err', !!message);
    setTimeout(() => el.pw.focus(), 50);
  }

  el.lock.addEventListener('submit', async (e) => {
    e.preventDefault();
    password = el.pw.value;
    localStorage.setItem('pw', password);
    if (await check()) { el.pw.value = ''; say(''); el.url.focus(); }
  });

  // ---- link + info ----
  function fmtDuration(s) {
    if (!s && s !== 0) return '';
    const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = Math.floor(s % 60);
    return (h ? `${h}:${String(m).padStart(2, '0')}` : m) + ':' + String(sec).padStart(2, '0');
  }

  function resetInfo() {
    info = null; infoFor = '';
    infoCtrl?.abort();
    el.preview.dataset.state = 'empty';
    el.thumb.classList.remove('ok');
    renderQualities();
  }

  async function loadInfo(link) {
    if (link === infoFor) return;
    infoFor = link; info = null;
    infoCtrl?.abort();
    infoCtrl = new AbortController();
    el.preview.dataset.state = 'loading';
    el.thumb.classList.remove('ok');
    renderQualities();
    say('');
    try {
      const r = await api('/info?url=' + encodeURIComponent(link), { signal: infoCtrl.signal });
      const data = await r.json().catch(() => ({}));
      if (r.status === 401) return lock('Senha incorreta.');
      if (!r.ok) throw new Error(data.error || 'Não deu para ler esse link.');
      if (link !== infoFor) return;
      info = data;
      el.title.textContent = data.title || 'Sem título';
      el.sub.textContent = [data.uploader, fmtDuration(data.duration)].filter(Boolean).join(' · ');
      el.thumb.onload = () => el.thumb.classList.add('ok');
      el.thumb.src = data.thumbnail || '';
      el.preview.dataset.state = 'ready';
      renderQualities();
    } catch (err) {
      if (err.name === 'AbortError') return;
      el.preview.dataset.state = 'empty';
      infoFor = '';
      say(err instanceof TypeError ? 'O PC está desligado ou sem internet.' : err.message, true);
      if (err instanceof TypeError) setStatus('offline', 'PC offline');
    }
  }

  function onUrlChange() {
    const v = el.url.value.trim();
    el.clear.hidden = !v; el.paste.hidden = !!v;
    clearTimeout(timer);
    if (!v) { resetInfo(); say(''); return; }
    if (!YT.test(v)) { resetInfo(); say('Esse não parece um link do YouTube.', true); return; }
    timer = setTimeout(() => loadInfo(v), 350);
  }
  el.url.addEventListener('input', onUrlChange);
  el.url.addEventListener('paste', () => setTimeout(onUrlChange, 0));

  el.paste.addEventListener('click', async () => {
    try {
      el.url.value = (await navigator.clipboard.readText()).trim();
      onUrlChange();
    } catch { el.url.focus(); say('Toque no campo e cole o link.'); }
  });
  el.clear.addEventListener('click', () => { el.url.value = ''; onUrlChange(); el.url.focus(); });

  // ---- format + quality ----
  const format = () => el.form.elements.format.value;
  const label = (h) => (h >= 2160 ? '4K' : h >= 1440 ? '2K' : `${h}p`);
  let chosen = { mp4: null, mp3: 192 };

  function renderQualities() {
    const f = format();
    const list = f === 'mp3' ? MP3 : (info?.heights || []).filter((h) => h >= 144);
    el.qualities.textContent = '';
    if (!list.length) {
      el.qualities.innerHTML = `<span class="empty">${info ? 'Nenhuma qualidade disponível' : 'Cole um link para ver as qualidades'}</span>`;
    } else {
      if (!list.includes(chosen[f])) {
        chosen[f] = f === 'mp3' ? 192 : ([...list].reverse().find((h) => h <= 1080) ?? list[0]);
      }
      for (const q of list) {
        const chip = document.createElement('label');
        chip.className = 'chip';
        chip.innerHTML = `<input type="radio" name="quality" value="${q}"${q === chosen[f] ? ' checked' : ''}><span>${f === 'mp3' ? q + ' kbps' : label(q)}</span>`;
        el.qualities.append(chip);
      }
    }
    el.go.disabled = busy || !info;
  }
  el.form.addEventListener('change', (e) => {
    if (e.target.name === 'format') renderQualities();
    if (e.target.name === 'quality') chosen[format()] = Number(e.target.value);
  });

  // ---- download ----
  function progress(p, text) {
    el.fill.style.setProperty('--p', p / 100);
    el.goText.textContent = text;
  }
  function finish(text, err) {
    busy = false;
    el.go.classList.remove('busy');
    progress(0, 'Baixar');
    el.go.disabled = !info;
    say(text, err);
  }

  el.form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (busy || !info) return;
    busy = true;
    el.go.disabled = true;
    el.go.classList.add('busy');
    progress(0, 'Preparando…');
    say('');
    try {
      const r = await api('/jobs', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: infoFor, format: format(), quality: chosen[format()] }),
      });
      const data = await r.json().catch(() => ({}));
      if (r.status === 401) { finish(''); return lock('Senha incorreta.'); }
      if (!r.ok) throw new Error(data.error || 'Não deu para começar.');
      follow(data.id);
    } catch (err) {
      finish(err instanceof TypeError ? 'O PC está desligado ou sem internet.' : err.message, true);
    }
  });

  function follow(id) {
    const es = new EventSource(`${API}/jobs/${id}/events`);
    es.onmessage = (ev) => {
      const s = JSON.parse(ev.data);
      if (s.status === 'queued') progress(0, 'Na fila…');
      else if (s.status === 'converting' || (s.status === 'downloading' && s.progress >= 99)) progress(100, 'Finalizando…');
      else if (s.status === 'downloading') progress(s.progress, `Baixando ${s.progress}%`);
      else if (s.status === 'done') {
        es.close();
        progress(100, 'Pronto');
        const a = document.createElement('a');
        a.href = `${API}/jobs/${id}/file`;
        a.rel = 'noopener';
        document.body.append(a); a.click(); a.remove();
        setTimeout(() => finish('Download iniciado. Confira a pasta Downloads.'), 900);
      } else if (s.status === 'error') { es.close(); finish(s.error || 'Não deu para baixar.', true); }
    };
    es.onerror = () => { es.close(); if (busy) finish('A conexão com o PC caiu.', true); };
  }

  // ---- start ----
  renderQualities();
  if (!API || API.includes('SEU-PC')) {
    setStatus('offline', 'sem servidor');
    show('form');
    say('Configure o endereço do servidor em config.js.', true);
  } else if (!password) { check().then((ok) => ok || lock('')); }
  else check();
})();
