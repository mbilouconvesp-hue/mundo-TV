// TV Mundo para PC: interface e leitor
const API = 'https://iptv-org.github.io/api';
const CACHE_MAX_AGE = 24 * 60 * 60 * 1000;
const FAVORITES = '__fav__';

const $ = (id) => document.getElementById(id);
const regionNames = new Intl.DisplayNames(['pt-PT'], { type: 'region' });
const collator = new Intl.Collator('pt-PT');

const state = {
  channels: [],
  countries: [], // { code, name, channels }
  byId: new Map(),
  selectedCountry: null,
  current: null, // canal a tocar
  sourceIndex: 0,
  failed: new Set(),
  favorites: new Set(loadFavorites()),
};
let hls = null;

// ---------- Utilitários ----------
const iso = (code) => (code.toUpperCase() === 'UK' ? 'GB' : code.toUpperCase());
function countryName(code) {
  try {
    const n = regionNames.of(iso(code));
    return n && n !== iso(code) ? n : code;
  } catch (_) {
    return code;
  }
}
function flagImg(code) {
  const img = document.createElement('img');
  img.className = 'flag';
  img.alt = '';
  img.loading = 'lazy';
  img.src = `https://flagcdn.com/w40/${iso(code).toLowerCase()}.png`;
  img.onerror = () => (img.style.visibility = 'hidden');
  return img;
}
function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}
function loadFavorites() {
  try {
    return JSON.parse(localStorage.getItem('favoritos') || '[]');
  } catch (_) {
    return [];
  }
}
function saveFavorites() {
  try {
    localStorage.setItem('favoritos', JSON.stringify([...state.favorites]));
  } catch (_) {}
}
function setStatus(text, kind) {
  const s = $('status');
  s.textContent = text || '';
  s.className = kind || 'muted';
}

// ---------- Dados ----------
async function fetchJson(url) {
  const r = await fetch(url, { cache: 'no-store' });
  if (!r.ok) throw new Error(`HTTP ${r.status} em ${url}`);
  return r.json();
}

async function loadChannels(force) {
  const cache = await window.tv.readCache();
  if (!force && cache && Date.now() - cache.time < CACHE_MAX_AGE) return cache.channels;
  try {
    $('loading-text').textContent = 'A descarregar a lista de canais… (pode demorar uns segundos)';
    const [ch, st] = await Promise.all([fetchJson(`${API}/channels.json`), fetchJson(`${API}/streams.json`)]);
    const channels = TVData.buildChannels(ch, st);
    await window.tv.writeCache({ time: Date.now(), channels });
    return channels;
  } catch (e) {
    if (cache) return cache.channels; // sem rede: usa a cache antiga
    throw e;
  }
}

function indexChannels(channels) {
  state.channels = channels.slice().sort((a, b) => collator.compare(a.name, b.name));
  state.byId = new Map(state.channels.map((c) => [c.id, c]));
  const groups = new Map();
  for (const c of state.channels) {
    if (!groups.has(c.country)) groups.set(c.country, []);
    groups.get(c.country).push(c);
  }
  state.countries = [...groups].map(([code, list]) => ({ code, name: countryName(code), channels: list }));
  state.countries.sort((a, b) => (a.code === 'PT' ? -1 : b.code === 'PT' ? 1 : collator.compare(a.name, b.name)));
}

async function init(force) {
  $('loading').classList.remove('hidden');
  try {
    indexChannels(await loadChannels(force));
    renderCountries();
    if (!state.selectedCountry) selectCountry(state.favorites.size ? FAVORITES : 'PT');
    else selectCountry(state.selectedCountry);
    $('loading').classList.add('hidden');
  } catch (e) {
    $('loading-text').textContent =
      'Não foi possível descarregar a lista de canais. Verifica a ligação à internet e carrega em ↻.\n' + e.message;
    $('loading').querySelector('.spinner').classList.add('hidden');
    const btn = el('button', null, '↻ Tentar outra vez');
    btn.onclick = () => location.reload();
    $('loading').appendChild(btn);
  }
}

// ---------- Listas ----------
function countryItem(c) {
  const li = el('li');
  li.dataset.code = c.code;
  li.appendChild(flagImg(c.code));
  const main = el('div', 'main');
  main.append(el('div', 'name', c.name), el('div', 'sub', `${c.channels.length} ${c.channels.length === 1 ? 'canal' : 'canais'}`));
  li.appendChild(main);
  li.onclick = () => selectCountry(c.code);
  return li;
}

function channelItem(ch, showFlag) {
  const li = el('li');
  li.dataset.id = ch.id;
  if (showFlag) li.appendChild(flagImg(ch.country));
  const main = el('div', 'main');
  const best = ch.streams.reduce((m, s) => Math.max(m, TVData.qualityValue(s.quality)), 0);
  const info = [best ? `${best}p` : null, ch.streams.length > 1 ? `${ch.streams.length} fontes` : null,
    ch.streams.every((s) => s.geo) ? 'pode estar geo-bloqueado' : null].filter(Boolean).join(' · ');
  main.append(el('div', 'name', ch.name), el('div', 'sub', info || ' '));
  li.appendChild(main);
  if (state.favorites.has(ch.id)) li.appendChild(el('span', 'fav', '♥'));
  if (state.current && state.current.id === ch.id) li.classList.add('active');
  li.onclick = () => play(ch);
  return li;
}

function renderCountries() {
  const q = $('search').value.trim().toLowerCase();
  const ul = $('countries');
  ul.innerHTML = '';
  if (!q && state.favorites.size) {
    const li = el('li');
    li.dataset.code = FAVORITES;
    li.appendChild(el('span', 'star', '★'));
    const main = el('div', 'main');
    main.append(el('div', 'name', 'Favoritos'), el('div', 'sub', `${state.favorites.size} canais`));
    li.appendChild(main);
    li.onclick = () => selectCountry(FAVORITES);
    ul.appendChild(li);
  }
  for (const c of state.countries) {
    if (!q || c.name.toLowerCase().includes(q) || c.code.toLowerCase() === q) ul.appendChild(countryItem(c));
  }
  markActiveCountry();
  if (q) renderSearchChannels(q);
}

function markActiveCountry() {
  for (const li of $('countries').children) li.classList.toggle('active', li.dataset.code === state.selectedCountry);
}

function renderSearchChannels(q) {
  const list = state.channels.filter((c) => c.name.toLowerCase().includes(q));
  $('channels-title').textContent = `Canais com "${$('search').value.trim()}" (${list.length})`;
  const ul = $('channels');
  ul.innerHTML = '';
  list.slice(0, 500).forEach((c) => ul.appendChild(channelItem(c, true)));
  if (!list.length) ul.appendChild(el('li', 'group', 'Sem resultados'));
}

function selectCountry(code) {
  state.selectedCountry = code;
  markActiveCountry();
  let title, list, showFlag;
  if (code === FAVORITES) {
    title = '★ Favoritos';
    list = state.channels.filter((c) => state.favorites.has(c.id));
    showFlag = true;
  } else {
    const c = state.countries.find((x) => x.code === code);
    title = c ? `${c.name} (${c.channels.length})` : code;
    list = c ? c.channels : [];
    showFlag = false;
  }
  $('channels-title').textContent = title;
  const ul = $('channels');
  ul.innerHTML = '';
  list.forEach((c) => ul.appendChild(channelItem(c, showFlag)));
  if (!list.length) ul.appendChild(el('li', 'group', 'Sem canais'));
}

function refreshChannelList() {
  const q = $('search').value.trim().toLowerCase();
  if (q) renderSearchChannels(q);
  else selectCountry(state.selectedCountry);
}

// ---------- Leitor ----------
function stopPlayer() {
  if (hls) {
    hls.destroy();
    hls = null;
  }
  const v = $('video');
  v.removeAttribute('src');
  v.load();
}

function play(ch) {
  state.current = ch;
  state.sourceIndex = 0;
  state.failed = new Set();
  $('now-title').textContent = ch.name;
  ['fav-btn', 'fs-btn'].forEach((id) => $(id).classList.remove('hidden'));
  $('site-btn').classList.toggle('hidden', !ch.website);
  updateFavButton();
  renderSources();
  refreshChannelList();
  playSource(0);
}

async function playSource(i) {
  const ch = state.current;
  if (!ch) return;
  state.sourceIndex = i;
  renderSources();
  const s = ch.streams[i];
  stopPlayer();
  $('overlay').textContent = 'A carregar…';
  $('overlay').classList.remove('hidden');
  setStatus(`Fonte ${i + 1} de ${ch.streams.length}${s.geo ? ' · pode estar geo-bloqueada' : ''}`);
  await window.tv.setStreamHeaders({ referrer: s.referrer, userAgent: s.userAgent });

  const v = $('video');
  const isHls = /\.m3u8(\?|$)/i.test(s.url) || !/\.(mp4|webm|mpd)(\?|$)/i.test(s.url);
  if (isHls && window.Hls && Hls.isSupported()) {
    hls = new Hls({ manifestLoadingMaxRetry: 1, levelLoadingMaxRetry: 2, fragLoadingMaxRetry: 2 });
    hls.on(Hls.Events.ERROR, (_e, data) => {
      if (data.fatal) failSource(i, data.details);
    });
    hls.loadSource(s.url);
    hls.attachMedia(v);
  } else {
    v.src = s.url;
    v.onerror = () => failSource(i, 'erro de reprodução');
  }
  v.play().catch(() => {});
}

function failSource(i, reason) {
  const ch = state.current;
  if (!ch || state.sourceIndex !== i) return;
  state.failed.add(i);
  console.warn('Fonte falhou', ch.name, i, reason);
  const next = ch.streams.findIndex((_, j) => j > i && !state.failed.has(j));
  if (next >= 0) {
    playSource(next);
  } else {
    stopPlayer();
    renderSources();
    $('overlay').textContent = 'Este canal não está disponível agora.';
    setStatus('Nenhuma fonte funcionou. O canal pode estar offline ou bloqueado no teu país. Experimenta mais tarde.', 'err');
  }
}

function renderSources() {
  const ch = state.current;
  const ul = $('sources');
  ul.innerHTML = '';
  if (!ch) return;
  ch.streams.forEach((s, i) => {
    const tags = [s.quality, s.geo ? 'geo-bloqueado?' : null, s.not247 ? 'não emite 24h' : null].filter(Boolean);
    const li = el('li', null, `Fonte ${i + 1}${tags.length ? ' · ' + tags.join(' · ') : ''}${state.failed.has(i) ? ' · falhou' : ''}`);
    if (i === state.sourceIndex) li.classList.add('active');
    if (state.failed.has(i)) li.classList.add('failed');
    li.onclick = () => {
      state.failed.delete(i);
      playSource(i);
    };
    ul.appendChild(li);
  });
}

function updateFavButton() {
  const on = state.current && state.favorites.has(state.current.id);
  $('fav-btn').textContent = on ? '♥ Favorito' : '♡ Favorito';
  $('fav-btn').classList.toggle('on', !!on);
}

function toggleFullscreen() {
  const wrap = $('video-wrap');
  if (document.fullscreenElement) document.exitFullscreen();
  else wrap.requestFullscreen().catch(() => {});
}

// ---------- Eventos ----------
$('video').addEventListener('playing', () => $('overlay').classList.add('hidden'));
$('video').addEventListener('dblclick', toggleFullscreen);
$('fs-btn').onclick = toggleFullscreen;
$('site-btn').onclick = () => state.current?.website && window.tv.openExternal(state.current.website);
$('fav-btn').onclick = () => {
  const id = state.current?.id;
  if (!id) return;
  state.favorites.has(id) ? state.favorites.delete(id) : state.favorites.add(id);
  saveFavorites();
  updateFavButton();
  renderCountries();
  refreshChannelList();
};
$('refresh').onclick = () => init(true);

let searchTimer;
$('search').addEventListener('input', () => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => {
    renderCountries();
    if (!$('search').value.trim()) selectCountry(state.selectedCountry);
  }, 150);
});

document.addEventListener('keydown', (e) => {
  if (e.target === $('search')) return;
  if (e.key === 'f' || e.key === 'F') toggleFullscreen();
  if (e.key === ' ') {
    e.preventDefault();
    const v = $('video');
    v.paused ? v.play() : v.pause();
  }
});

init(false);
