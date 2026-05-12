'use strict';

const CALIL_APPKEY = '6623f407ecabacf30d80680d26412bee';
const CALIL_LIBRARY_API = 'https://api.calil.jp/library';
const NOMINATIM_API = 'https://nominatim.openstreetmap.org/search';

// Leaflet is loaded from CDN in index.html
let map = null;
let markers = [];
let currentLibraries = [];
let activeIndex = -1;

// ── DOM refs ──────────────────────────────────────────────────────────────────
const addressInput = document.getElementById('addressInput');
const searchBtn    = document.getElementById('searchBtn');
const locationBtn  = document.getElementById('locationBtn');
const limitSelect  = document.getElementById('limitSelect');
const statusBar    = document.getElementById('statusBar');
const libraryList  = document.getElementById('libraryList');
const resultCount  = document.getElementById('resultCount');
const emptyState   = document.getElementById('emptyState');
const modal        = document.getElementById('modal');
const modalClose   = document.getElementById('modalClose');
const modalBody    = document.getElementById('modalBody');

// ── Leaflet map ───────────────────────────────────────────────────────────────
function initMap(lat, lng) {
  if (map) {
    map.setView([lat, lng], 14);
    return;
  }
  map = L.map('map').setView([lat, lng], 14);
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    maxZoom: 19,
  }).addTo(map);
}

function clearMarkers() {
  markers.forEach(m => m.remove());
  markers = [];
}

function createMarkerIcon(index, isActive) {
  const color = isActive ? '#e74c3c' : '#2c5f8a';
  const html = `
    <div style="
      background:${color};
      width:28px;height:28px;border-radius:50% 50% 50% 0;
      transform:rotate(-45deg);border:3px solid #fff;
      box-shadow:0 2px 6px rgba(0,0,0,0.3);
    ">
      <span style="
        display:block;transform:rotate(45deg);text-align:center;
        line-height:22px;font-size:10px;color:#fff;font-weight:bold;
      ">${index + 1}</span>
    </div>`;
  return L.divIcon({ html, className: '', iconSize: [28, 28], iconAnchor: [14, 28] });
}

function placeMarkers(libraries, centerLat, centerLng) {
  clearMarkers();
  initMap(centerLat, centerLng);

  const bounds = [[centerLat, centerLng]];

  libraries.forEach((lib, i) => {
    if (!lib.geocode) return;
    const [lat, lng] = lib.geocode.split(',').map(Number);
    if (isNaN(lat) || isNaN(lng)) return;

    bounds.push([lat, lng]);
    const marker = L.marker([lat, lng], { icon: createMarkerIcon(i, false) })
      .addTo(map)
      .bindPopup(`<strong>${lib.formal}</strong><br>${lib.address || ''}`);

    marker.on('click', () => {
      setActive(i);
      scrollToItem(i);
    });

    markers.push(marker);
    lib._markerIndex = markers.length - 1;
  });

  if (bounds.length > 1) {
    map.fitBounds(bounds, { padding: [40, 40], maxZoom: 15 });
  }
}

function setActive(index) {
  // Update list
  document.querySelectorAll('.library-item').forEach((el, i) => {
    el.classList.toggle('active', i === index);
  });

  // Update markers
  currentLibraries.forEach((lib, i) => {
    const mi = lib._markerIndex;
    if (mi === undefined) return;
    markers[mi]?.setIcon(createMarkerIcon(i, i === index));
  });

  activeIndex = index;

  // Pan map to marker
  const lib = currentLibraries[index];
  if (lib?.geocode) {
    const [lat, lng] = lib.geocode.split(',').map(Number);
    if (!isNaN(lat)) {
      map?.panTo([lat, lng]);
      markers[lib._markerIndex]?.openPopup();
    }
  }
}

function scrollToItem(index) {
  const items = document.querySelectorAll('.library-item');
  items[index]?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

// ── Status bar ────────────────────────────────────────────────────────────────
function showStatus(msg, type = 'info', spinner = false) {
  statusBar.className = `status-bar ${type}`;
  statusBar.innerHTML = spinner
    ? `<div class="spinner"></div><span>${msg}</span>`
    : `<span>${msg}</span>`;
  statusBar.classList.remove('hidden');
}

function hideStatus() {
  statusBar.classList.add('hidden');
}

// ── Calil Library API ─────────────────────────────────────────────────────────
async function fetchLibraries(lat, lng, limit) {
  const params = new URLSearchParams({
    appkey: CALIL_APPKEY,
    geocode: `${lng},${lat}`,
    limit: String(limit),
  });
  const url = `${CALIL_LIBRARY_API}?${params}`;

  let res;
  try {
    res = await fetch(url, { signal: AbortSignal.timeout(15000) });
  } catch (err) {
    if (err.name === 'TimeoutError') throw new Error('タイムアウト：APIの応答がありませんでした');
    throw new Error(`ネットワークエラー：${err.message}`);
  }

  if (!res.ok) {
    throw new Error(`APIエラー (${res.status})：${res.statusText}`);
  }

  const text = await res.text();

  if (text.includes('Host not in allowlist')) {
    throw new Error(
      'APIキーのドメイン制限エラー：カーリル開発者ページ (calil.jp/api/dashboard/) で ' +
      'このサイトのドメイン（localhost 等）を許可リストに追加してください'
    );
  }

  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('APIレスポンスの解析に失敗しました');
  }

  if (!Array.isArray(data)) {
    throw new Error('予期しないAPIレスポンス形式です');
  }
  return data;
}

// ── Geocoding via Nominatim ───────────────────────────────────────────────────
async function geocodeAddress(address) {
  const params = new URLSearchParams({
    q: address + ' 日本',
    format: 'json',
    limit: '1',
    'accept-language': 'ja',
  });
  const res = await fetch(`${NOMINATIM_API}?${params}`, {
    headers: { 'User-Agent': 'LibraryFinderApp/1.0' },
  });
  if (!res.ok) throw new Error('ジオコーディングに失敗しました');
  const data = await res.json();
  if (!data.length) throw new Error(`「${address}」が見つかりませんでした`);
  return { lat: parseFloat(data[0].lat), lng: parseFloat(data[0].lon), display: data[0].display_name };
}

// ── Render library list ───────────────────────────────────────────────────────
const TYPE_LABELS = {
  '0': '都道府県立',
  '1': '市区町村立',
  '2': '大学図書館',
  '3': 'その他',
};

function renderList(libraries) {
  libraryList.innerHTML = '';
  emptyState.classList.add('hidden');

  if (!libraries.length) {
    emptyState.classList.remove('hidden');
    resultCount.classList.add('hidden');
    return;
  }

  resultCount.textContent = `${libraries.length} 件の図書館が見つかりました`;
  resultCount.classList.remove('hidden');

  libraries.forEach((lib, i) => {
    const li = document.createElement('li');
    li.className = 'library-item';

    const typeLabel = TYPE_LABELS[lib.libtype] || lib.libtype || '';
    const tel = lib.tel ? `<span>☎ ${lib.tel}</span>` : '';
    const url = lib.url_pc ? `<span>🌐 ウェブサイトあり</span>` : '';
    const geocode = lib.geocode || '';

    li.innerHTML = `
      <div class="lib-type-badge">${typeLabel}</div>
      <div class="lib-name">${i + 1}. ${lib.formal}</div>
      <div class="lib-address">📍 ${lib.address || '住所情報なし'}</div>
      <div class="lib-meta">${tel}${url}</div>
    `;

    li.addEventListener('click', () => {
      setActive(i);
      openModal(lib, i);
    });

    libraryList.appendChild(li);
  });

  applyBudouXToPage();
}

// ── Modal ─────────────────────────────────────────────────────────────────────
function openModal(lib, index) {
  const typeLabel = TYPE_LABELS[lib.libtype] || lib.libtype || '—';
  const googleMapsUrl = lib.geocode
    ? `https://www.google.com/maps/search/?api=1&query=${lib.geocode.split(',').reverse().join(',')}`
    : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(lib.address || lib.formal)}`;

  modalBody.innerHTML = `
    <div class="modal-lib-name">${index + 1}. ${lib.formal}</div>
    <div class="modal-row">
      <span class="modal-label">種別</span>
      <span class="modal-value">${typeLabel}</span>
    </div>
    <div class="modal-row">
      <span class="modal-label">住所</span>
      <span class="modal-value">${lib.address || '—'}</span>
    </div>
    <div class="modal-row">
      <span class="modal-label">電話</span>
      <span class="modal-value">${lib.tel || '—'}</span>
    </div>
    <div class="modal-row">
      <span class="modal-label">FAX</span>
      <span class="modal-value">${lib.fax || '—'}</span>
    </div>
    <div class="modal-row">
      <span class="modal-label">都道府県</span>
      <span class="modal-value">${lib.pref || '—'}</span>
    </div>
    <div class="modal-row">
      <span class="modal-label">市区町村</span>
      <span class="modal-value">${lib.city || '—'}</span>
    </div>
    ${lib.url_pc ? `
    <div class="modal-row">
      <span class="modal-label">URL</span>
      <span class="modal-value"><a href="${lib.url_pc}" target="_blank" rel="noopener">${lib.url_pc}</a></span>
    </div>` : ''}
    <div class="modal-actions">
      <a href="${googleMapsUrl}" target="_blank" rel="noopener" class="btn btn-primary">Google マップで開く</a>
      ${lib.url_pc ? `<a href="${lib.url_pc}" target="_blank" rel="noopener" class="btn btn-secondary">図書館サイト</a>` : ''}
    </div>
  `;

  modal.classList.remove('hidden');
  applyBudouXToPage();
}

modalClose.addEventListener('click', () => modal.classList.add('hidden'));
modal.addEventListener('click', (e) => {
  if (e.target === modal) modal.classList.add('hidden');
});

// ── Search orchestration ──────────────────────────────────────────────────────
async function search(lat, lng, label) {
  const limit = parseInt(limitSelect.value, 10);

  showStatus(`${label} 周辺の図書館を検索中...`, 'info', true);
  searchBtn.disabled = true;
  locationBtn.disabled = true;

  try {
    initMap(lat, lng);
    const libraries = await fetchLibraries(lat, lng, limit);
    currentLibraries = libraries;
    renderList(libraries);
    placeMarkers(libraries, lat, lng);

    if (libraries.length) {
      showStatus(`${label} 周辺で ${libraries.length} 件の図書館が見つかりました`, 'success');
    } else {
      showStatus('この周辺に図書館が見つかりませんでした', 'info');
    }
  } catch (err) {
    showStatus(err.message, 'error');
  } finally {
    searchBtn.disabled = false;
    locationBtn.disabled = false;
  }
}

// ── Event handlers ────────────────────────────────────────────────────────────
searchBtn.addEventListener('click', async () => {
  const address = addressInput.value.trim();
  if (!address) {
    showStatus('住所または地名を入力してください', 'error');
    return;
  }
  try {
    showStatus(`「${address}」を検索中...`, 'info', true);
    const { lat, lng, display } = await geocodeAddress(address);
    await search(lat, lng, address);
  } catch (err) {
    showStatus(err.message, 'error');
  }
});

addressInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') searchBtn.click();
});

locationBtn.addEventListener('click', () => {
  if (!navigator.geolocation) {
    showStatus('このブラウザは位置情報に対応していません', 'error');
    return;
  }
  showStatus('現在地を取得中...', 'info', true);
  locationBtn.disabled = true;
  navigator.geolocation.getCurrentPosition(
    async (pos) => {
      const { latitude: lat, longitude: lng } = pos.coords;
      addressInput.value = '';
      await search(lat, lng, '現在地');
      locationBtn.disabled = false;
    },
    (err) => {
      locationBtn.disabled = false;
      const msgs = {
        1: '位置情報の使用が拒否されました',
        2: '位置情報を取得できませんでした',
        3: '位置情報の取得がタイムアウトしました',
      };
      showStatus(msgs[err.code] || '位置情報の取得に失敗しました', 'error');
    },
    { timeout: 10000, enableHighAccuracy: false }
  );
});

// ── Init: show empty state ────────────────────────────────────────────────────
emptyState.classList.remove('hidden');

// ── Load Leaflet CSS + JS ─────────────────────────────────────────────────────
(function loadLeaflet() {
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';
  document.head.appendChild(link);

  const script = document.createElement('script');
  script.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';
  document.head.appendChild(script);
})();

// ── Load BudouX (Japanese word-wrap) ─────────────────────────────────────────
let budouXParser = null;
(function loadBudouX() {
  const script = document.createElement('script');
  script.src = 'https://unpkg.com/budoux/bundle/budoux.min.js';
  script.onload = () => {
    budouXParser = budoux.loadDefaultJapaneseParser();
    applyBudouXToPage();
  };
  document.head.appendChild(script);
})();

function applyBudouXToPage() {
  if (!budouXParser) return;
  document.querySelectorAll('.lib-name, .lib-address, .modal-lib-name, .modal-value').forEach(el => {
    budouXParser.applyElement(el);
  });
}
