const SUPABASE_URL = 'https://lbwkisaqvqrjudsvnqta.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imxid2tpc2FxdnFyanVkc3ZucXRhIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTY2Mjk4MjgsImV4cCI6MjExMjIwNTgyOH0.XIikSyoa385VJw3B6TtwFNBFQ8GZUBidjQMFMQaKVmw';
const sb = (SUPABASE_URL && SUPABASE_ANON_KEY && window.supabase)
  ? window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY)
  : null;

// ---------- Utilidades base ----------
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const LS = k => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch { return null; } };
const put = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { console.warn('Storage lleno:', e); } };
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const esc = s => String(s ?? '').replace(/[&<>'"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[c]));

const fmtDate = (d, t = '') => {
  if (!d) return '';
  try {
    const dt = d.length === 10 ? new Date(d + 'T12:00:00') : new Date(d);
    if (isNaN(dt)) return esc(d);
    const base = dt.toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' });
    return t ? `${base} · ${esc(t)}` : base;
  } catch { return esc(d); }
};

const fmtTime = d => {
  if (!d) return '';
  try {
    return new Date(d).toLocaleString('es-ES', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  } catch { return ''; }
};

const hashPin = async s => {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(s).trim()));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
};

const toast = (m, isErr = false) => {
  const prev = $('.mimo-toast');
  if (prev) prev.remove();
  const d = document.createElement('div');
  d.className = 'mimo-toast' + (isErr ? ' err' : '');
  d.textContent = m;
  document.body.append(d);
  setTimeout(() => d.classList.add('show'), 10);
  setTimeout(() => { d.classList.remove('show'); setTimeout(() => d.remove(), 320); }, 3400);
};


window.autoGrowTxt = (el) => {
  if (!el) return;
  el.style.height = 'auto';
  const minH = parseInt(el.dataset.minh || el.style.minHeight || '76', 10) || 76;
  el.style.height = Math.max(minH, el.scrollHeight + 4) + 'px';
};

function bindAllAutoGrow(scope = document) {
  scope.querySelectorAll('textarea.txt').forEach(el => {
    if (!el.dataset.autogrowBound) {
      el.dataset.autogrowBound = '1';
      el.addEventListener('input', () => autoGrowTxt(el));
    }
    autoGrowTxt(el);
  });
}

window.closeM = () => {
  if (pickerMap) {
    try { pickerMap.remove(); } catch {}
    pickerMap = null;
  }
  const m = $('#modal');
  if (m) m.innerHTML = '';
};

// ---------- Extractor EXIF nativo + exifr (Fecha, Hora y GPS antes de comprimir) ----------
function parseExifBinaryFallback(buffer) {
  const view = new DataView(buffer);
  if (view.byteLength < 12 || view.getUint16(0, false) !== 0xFFD8) return null;

  let offset = 2;
  while (offset + 4 < view.byteLength) {
    const marker = view.getUint16(offset, false);
    offset += 2;
    if (marker === 0xFFE1) {
      if (view.getUint32(offset + 2, false) !== 0x45786966) return null; // "Exif"
      const tiffStart = offset + 8;
      const little = view.getUint16(tiffStart, false) === 0x4949;
      const ifd0Offset = view.getUint32(tiffStart + 4, little);

      const readAscii = (valOffset, count) => {
        let out = '';
        for (let i = 0; i < count - 1 && tiffStart + valOffset + i < view.byteLength; i++) {
          const ch = view.getUint8(tiffStart + valOffset + i);
          if (ch === 0) break;
          out += String.fromCharCode(ch);
        }
        return out.trim();
      };

      const readRational = (valOffset) => {
        if (tiffStart + valOffset + 8 > view.byteLength) return 0;
        const num = view.getUint32(tiffStart + valOffset, little);
        const den = view.getUint32(tiffStart + valOffset + 4, little);
        return den ? num / den : 0;
      };

      let exifIfdPtr = null;
      let gpsIfdPtr = null;
      let dateTimeStr = '';

      const scanIfd = (ptr, onTag) => {
        const dirStart = tiffStart + ptr;
        if (dirStart + 2 > view.byteLength) return;
        const count = view.getUint16(dirStart, little);
        for (let i = 0; i < count; i++) {
          const entry = dirStart + 2 + i * 12;
          if (entry + 12 > view.byteLength) break;
          const tag = view.getUint16(entry, little);
          const type = view.getUint16(entry + 2, little);
          const numVals = view.getUint32(entry + 4, little);
          const valOffset = view.getUint32(entry + 8, little);
          onTag(tag, type, numVals, valOffset, entry + 8);
        }
      };

      scanIfd(ifd0Offset, (tag, type, numVals, valOffset) => {
        if (tag === 0x8769) exifIfdPtr = valOffset;
        if (tag === 0x8825) gpsIfdPtr = valOffset;
        if (tag === 0x0132 && type === 2 && !dateTimeStr) dateTimeStr = readAscii(valOffset, numVals);
      });

      if (exifIfdPtr) {
        scanIfd(exifIfdPtr, (tag, type, numVals, valOffset) => {
          if ((tag === 0x9003 || tag === 0x9004) && type === 2) {
            const s = readAscii(valOffset, numVals);
            if (s) dateTimeStr = s;
          }
        });
      }

      let lat = null, lng = null, latRef = 'N', lngRef = 'E';
      if (gpsIfdPtr) {
        scanIfd(gpsIfdPtr, (tag, type, numVals, valOffset, inlinePtr) => {
          if (tag === 0x0001) latRef = String.fromCharCode(view.getUint8(inlinePtr));
          if (tag === 0x0003) lngRef = String.fromCharCode(view.getUint8(inlinePtr));
          if (tag === 0x0002 && numVals === 3) {
            const d = readRational(valOffset);
            const m = readRational(valOffset + 8);
            const s = readRational(valOffset + 16);
            lat = d + m / 60 + s / 3600;
          }
          if (tag === 0x0004 && numVals === 3) {
            const d = readRational(valOffset);
            const m = readRational(valOffset + 8);
            const s = readRational(valOffset + 16);
            lng = d + m / 60 + s / 3600;
          }
        });
      }

      if (lat !== null && latRef === 'S') lat = -lat;
      if (lng !== null && lngRef === 'W') lng = -lng;

      let date = '', time = '';
      if (dateTimeStr && /^\d{4}:\d{2}:\d{2}/.test(dateTimeStr)) {
        const [dPart, tPart] = dateTimeStr.split(' ');
        date = dPart.replace(/:/g, '-');
        if (tPart) time = tPart.slice(0, 5);
      }

      return {
        date,
        time,
        lat: (lat !== null && !isNaN(lat)) ? Number(lat.toFixed(6)) : null,
        lng: (lng !== null && !isNaN(lng)) ? Number(lng.toFixed(6)) : null
      };
    } else if ((marker & 0xFF00) !== 0xFF00) {
      break;
    } else {
      if (offset + 2 > view.byteLength) break;
      offset += view.getUint16(offset, false);
    }
  }
  return null;
}

async function extractPhotoMetadata(file) {
  const empty = { date: '', time: '', lat: null, lng: null };
  if (!file) return empty;

  try {
    if (window.exifr && typeof window.exifr.parse === 'function') {
      const exif = await window.exifr.parse(file, { gps: true, tiff: true, exif: true });
      if (exif) {
        let date = '', time = '';
        const rawDt = exif.DateTimeOriginal || exif.CreateDate || exif.ModifyDate;
        if (rawDt instanceof Date && !isNaN(rawDt)) {
          const pad = n => String(n).padStart(2, '0');
          date = `${rawDt.getFullYear()}-${pad(rawDt.getMonth() + 1)}-${pad(rawDt.getDate())}`;
          time = `${pad(rawDt.getHours())}:${pad(rawDt.getMinutes())}`;
        } else if (typeof rawDt === 'string' && /^\d{4}:\d{2}:\d{2}/.test(rawDt)) {
          const [dp, tp] = rawDt.split(' ');
          date = dp.replace(/:/g, '-');
          if (tp) time = tp.slice(0, 5);
        }
        const lat = (typeof exif.latitude === 'number' && !isNaN(exif.latitude)) ? Number(exif.latitude.toFixed(6)) : null;
        const lng = (typeof exif.longitude === 'number' && !isNaN(exif.longitude)) ? Number(exif.longitude.toFixed(6)) : null;
        if (date || time || lat !== null) return { date, time, lat, lng };
      }
    }
  } catch (e) {
    console.warn('exifr fallback:', e);
  }

  try {
    const buf = await file.slice(0, 262144).arrayBuffer();
    const parsed = parseExifBinaryFallback(buf);
    if (parsed) return parsed;
  } catch (e) {
    console.warn('Binary EXIF fallback:', e);
  }

  // Último respaldo: fecha de modificación del archivo
  if (file.lastModified) {
    const dt = new Date(file.lastModified);
    if (!isNaN(dt)) {
      const pad = n => String(n).padStart(2, '0');
      return {
        date: `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}`,
        time: `${pad(dt.getHours())}:${pad(dt.getMinutes())}`,
        lat: null,
        lng: null
      };
    }
  }
  return empty;
}

// ---------- Capa de mapa gratuita sin API Key (OpenStreetMap + respaldo Esri) ----------
function attachFreeTileLayer(mapInstance) {
  if (!mapInstance || !window.L) return;
  let switchedToFallback = false;
  const osmLayer = window.L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '&copy; OpenStreetMap'
  });
  osmLayer.on('tileerror', () => {
    if (!switchedToFallback) {
      switchedToFallback = true;
      mapInstance.removeLayer(osmLayer);
      window.L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}', {
        maxZoom: 19,
        attribution: '&copy; Esri & OpenStreetMap'
      }).addTo(mapInstance);
    }
  });
  osmLayer.addTo(mapInstance);
}

// ---------- Inyección de fuentes, Leaflet, exifr, librerías y estilos ----------
function injectAssets() {
  if (!$('#mimo-fonts')) {
    const l = document.createElement('link');
    l.id = 'mimo-fonts';
    l.rel = 'stylesheet';
    l.href = 'https://fonts.googleapis.com/css2?family=Playfair+Display:ital,wght@0,500;0,700;1,400;1,600&family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap';
    document.head.appendChild(l);
  }
  if (!$('#leaflet-css')) {
    const lc = document.createElement('link');
    lc.id = 'leaflet-css';
    lc.rel = 'stylesheet';
    lc.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';
    document.head.appendChild(lc);
  }
  if (!window.L && !$('#leaflet-js')) {
    const ls = document.createElement('script');
    ls.id = 'leaflet-js';
    ls.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';
    ls.onload = () => {
      if (unlocked && currentUser) initMainMap();
      if (!C?.is_configured && step === 3) initWizardMap();
    };
    document.head.appendChild(ls);
  }
  if (!window.exifr && !$('#exifr-js')) {
    const ex = document.createElement('script');
    ex.id = 'exifr-js';
    ex.src = 'https://cdn.jsdelivr.net/npm/exifr@7.1.3/dist/lite.umd.js';
    document.head.appendChild(ex);
  }
  if (!window.confetti && !$('#mimo-confetti-js')) {
    const s = document.createElement('script');
    s.id = 'mimo-confetti-js';
    s.src = 'https://cdn.jsdelivr.net/npm/canvas-confetti@1.9.3/dist/confetti.browser.min.js';
    document.head.appendChild(s);
  }
  if (!$('#root')) {
    const r = document.createElement('div');
    r.id = 'root';
    document.body.appendChild(r);
  }
  if (!$('#modal')) {
    const m = document.createElement('div');
    m.id = 'modal';
    document.body.appendChild(m);
  }
  if ($('#mimo-styles')) return;

  const st = document.createElement('style');
  st.id = 'mimo-styles';
  st.textContent = `
    :root {
      --wine-deep: #4a0e13;
      --wine-mid: #7c1d21;
      --wine-warm: #9b292c;
      --ivory: #fdf6ee;
      --ivory-soft: rgba(253, 246, 238, 0.78);
      --ivory-faint: rgba(253, 246, 238, 0.16);
      --gold: #e5b567;
      --gold-deep: #c9923e;
      --glass: rgba(38, 8, 12, 0.44);
      --cat-accent: #38bdf8;
      --cat-border: rgba(56, 189, 248, 0.55);
      --cat-bg: rgba(12, 42, 74, 0.54);
      --seb-accent: #f472b6;
      --seb-border: rgba(244, 114, 182, 0.55);
      --seb-bg: rgba(76, 14, 44, 0.54);
      --serif: 'Playfair Display', Georgia, serif;
      --sans: 'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, sans-serif;
    }

    * { box-sizing: border-box; -webkit-tap-highlight-color: transparent; }
    html { scroll-behavior: smooth; }
    html, body {
      margin: 0; padding: 0; min-height: 100vh;
      font-family: var(--sans);
      color: var(--ivory);
      background: radial-gradient(circle at 20% 10%, #a32c30 0%, #7c1d21 42%, #4a0e13 100%) fixed;
      overflow-x: hidden;
    }

    .bokeh-layer {
      position: fixed; inset: 0; pointer-events: none; z-index: 0; overflow: hidden;
    }
    .bokeh-dot {
      position: absolute; border-radius: 50%;
      background: radial-gradient(circle, rgba(229,181,103,0.38) 0%, rgba(229,181,103,0) 70%);
      animation: floatBokeh linear infinite;
    }
    @keyframes floatBokeh {
      0% { transform: translateY(105vh) scale(0.8); opacity: 0; }
      20% { opacity: 0.75; }
      80% { opacity: 0.6; }
      100% { transform: translateY(-15vh) scale(1.15); opacity: 0; }
    }

    #root { position: relative; z-index: 1; }
    .wrap { max-width: 560px; margin: 0 auto; padding: 18px 16px 115px; }

    .serif { font-family: var(--serif); }
    .italic { font-style: italic; }
    .micro {
      font-size: 11px; letter-spacing: 0.18em; text-transform: uppercase;
      color: var(--gold); font-weight: 600;
    }

    .mimo-card {
      background: var(--glass);
      backdrop-filter: blur(18px);
      -webkit-backdrop-filter: blur(18px);
      border: 1px solid var(--ivory-faint);
      border-radius: 24px;
      padding: 22px 20px;
      margin-bottom: 20px;
      box-shadow: 0 18px 40px rgba(20, 3, 6, 0.35);
      transition: transform 0.35s ease, box-shadow 0.35s ease, border-color 0.35s ease;
    }

    .by-catalina {
      background: var(--cat-bg) !important;
      border-color: var(--cat-border) !important;
      box-shadow: 0 14px 34px rgba(14, 116, 144, 0.24) !important;
    }
    .by-sebastian {
      background: var(--seb-bg) !important;
      border-color: var(--seb-border) !important;
      box-shadow: 0 14px 34px rgba(190, 24, 93, 0.24) !important;
    }
    .author-badge {
      display: inline-flex; align-items: center; gap: 5px;
      font-size: 11px; font-weight: 700; padding: 4px 10px; border-radius: 999px;
      letter-spacing: 0.03em;
    }
    .author-badge.catalina {
      background: rgba(56, 189, 248, 0.18); color: #bae6fd; border: 1px solid rgba(56, 189, 248, 0.45);
    }
    .author-badge.sebastian {
      background: rgba(244, 114, 182, 0.18); color: #fbcfe8; border: 1px solid rgba(244, 114, 182, 0.45);
    }

    .gps-pill {
      display: inline-flex; align-items: center; gap: 4px;
      font-size: 11px; font-weight: 600; padding: 4px 10px; border-radius: 999px;
      background: rgba(229, 181, 103, 0.16); color: var(--gold);
      border: 1px solid rgba(229, 181, 103, 0.42); cursor: pointer;
    }

    .reveal {
      opacity: 0;
      transform: translateY(30px) scale(0.97);
      transition: opacity 0.7s cubic-bezier(0.22, 1, 0.36, 1), transform 0.7s cubic-bezier(0.22, 1, 0.36, 1);
    }
    .reveal.visible {
      opacity: 1;
      transform: translateY(0) scale(1);
    }

    .btn-ivory {
      background: var(--ivory); color: var(--wine-mid); border: none;
      padding: 13px 22px; border-radius: 999px; font-family: var(--sans);
      font-weight: 700; font-size: 14px; cursor: pointer;
      display: inline-flex; align-items: center; justify-content: center; gap: 8px;
      box-shadow: 0 8px 24px rgba(0,0,0,0.25);
      transition: transform 0.2s ease, box-shadow 0.2s ease;
    }
    .btn-ivory:active { transform: scale(0.96); }
    .btn-ivory:disabled { opacity: 0.55; cursor: not-allowed; }

    .btn-ghost {
      background: rgba(253, 246, 238, 0.1); color: var(--ivory);
      border: 1px solid rgba(253, 246, 238, 0.25);
      padding: 10px 16px; border-radius: 999px; font-family: var(--sans);
      font-weight: 600; font-size: 13px; cursor: pointer;
      display: inline-flex; align-items: center; justify-content: center; gap: 6px;
      transition: background 0.2s ease, transform 0.2s ease;
    }
    .btn-ghost:active { transform: scale(0.96); }

    .btn-gold {
      background: linear-gradient(135deg, #f3cb82, #d49b4b); color: #36090d;
      border: none; padding: 12px 20px; border-radius: 999px; font-weight: 700;
      font-size: 13px; cursor: pointer; display: inline-flex; align-items: center; gap: 7px;
      box-shadow: 0 8px 22px rgba(212, 155, 75, 0.32);
    }

    .inp, .txt {
      width: 100%; background: rgba(24, 4, 7, 0.58);
      border: 1px solid rgba(253, 246, 238, 0.22);
      color: var(--ivory); border-radius: 14px; padding: 12px 14px;
      font-family: var(--sans); font-size: 14px; outline: none;
      margin-bottom: 10px;
    }
    .inp:focus, .txt:focus { border-color: var(--gold); }
    .txt {
      min-height: 82px !important;
      height: auto;
      resize: none;
      line-height: 1.55 !important;
      white-space: pre-wrap !important;
      word-break: break-word !important;
      overflow-wrap: anywhere !important;
      overflow-y: hidden !important;
      display: block !important;
    }
    .mimo-card, .vale-ticket, .polaroid-meta, .nota-sticky, .place-reveal-box, .modal-box, .beat-bubble {
      overflow-wrap: anywhere;
      word-break: break-word;
    }
    .vale-ticket p, .vale-ticket strong, .nota-sticky p, .nota-sticky strong,
    .polaroid-meta p, .place-reveal-box p, .mimo-card p, .mimo-card strong {
      white-space: pre-wrap;
      overflow-wrap: anywhere;
      word-break: break-word;
    }
    .wiz-photo-preview {
      width: 100% !important;
      height: auto !important;
      max-height: 70vh !important;
      object-fit: contain !important;
      background: rgba(18, 2, 4, 0.78);
      border-radius: 14px;
      margin-bottom: 10px;
      display: block !important;
    }
    label.lbl { display: block; font-size: 12px; color: var(--ivory-soft); margin-bottom: 5px; font-weight: 600; }

    .top-bar {
      position: sticky; top: 10px; z-index: 30;
      display: flex; align-items: center; justify-content: space-between; gap: 8px;
      background: rgba(34, 6, 10, 0.78); backdrop-filter: blur(18px);
      -webkit-backdrop-filter: blur(18px);
      border: 1px solid rgba(253, 246, 238, 0.16);
      padding: 8px 12px; border-radius: 999px; margin-bottom: 18px;
    }
    .user-pill {
      display: inline-flex; align-items: center; gap: 6px;
      padding: 6px 12px; border-radius: 999px; font-size: 12px; font-weight: 700;
      cursor: pointer; border: 1px solid transparent;
    }
    .user-pill.catalina { background: rgba(56, 189, 248, 0.2); color: #bae6fd; border-color: rgba(56, 189, 248, 0.5); }
    .user-pill.sebastian { background: rgba(244, 114, 182, 0.2); color: #fbcfe8; border-color: rgba(244, 114, 182, 0.5); }

    .vinyl-bar {
      display: flex; align-items: center; gap: 12px;
      background: rgba(34, 6, 10, 0.55); border: 1px solid rgba(229, 181, 103, 0.28);
      border-radius: 999px; padding: 8px 14px 8px 8px; margin-bottom: 20px;
    }
    .vinyl-disc {
      width: 44px; height: 44px; border-radius: 50%; flex-shrink: 0;
      background: radial-gradient(circle, #4a0e13 18%, #e5b567 21%, #b87e28 48%, #f5d491 52%, #9e681c 100%);
      border: 2px solid rgba(253, 246, 238, 0.45);
      display: flex; align-items: center; justify-content: center;
      box-shadow: 0 4px 14px rgba(0,0,0,0.4);
    }
    .vinyl-disc.spin { animation: spinDisc 7s linear infinite; }
    @keyframes spinDisc { to { transform: rotate(360deg); } }
    .vinyl-progress {
      width: 100%; height: 4px; background: rgba(253,246,238,0.16);
      border-radius: 99px; overflow: hidden; margin-top: 6px; cursor: pointer;
    }
    .vinyl-progress-fill { height: 100%; background: var(--gold); width: 0%; transition: width 0.25s linear; }

    .envelope-box {
      position: relative; text-align: center; padding: 34px 20px;
      background: linear-gradient(160deg, rgba(82, 16, 22, 0.72), rgba(44, 8, 12, 0.85));
      border: 1px solid rgba(253, 246, 238, 0.18); border-radius: 24px;
      margin-bottom: 22px; overflow: hidden;
    }
    .corner { position: absolute; width: 16px; height: 16px; border-color: rgba(253, 246, 238, 0.45); border-style: solid; }
    .corner.tl { top: 14px; left: 14px; border-width: 1.5px 0 0 1.5px; }
    .corner.tr { top: 14px; right: 14px; border-width: 1.5px 1.5px 0 0; }
    .corner.bl { bottom: 14px; left: 14px; border-width: 0 0 1.5px 1.5px; }
    .corner.br { bottom: 14px; right: 14px; border-width: 0 1.5px 1.5px 0; }

    .wax-seal {
      width: 72px; height: 72px; border-radius: 50%; margin: 16px auto;
      background: radial-gradient(circle at 32% 30%, #f5d38c, #c88b32 65%, #8c5814 100%);
      box-shadow: 0 10px 25px rgba(0,0,0,0.45), inset 0 2px 5px rgba(255,255,255,0.5);
      display: flex; align-items: center; justify-content: center;
      font-size: 26px; cursor: pointer; border: 3px solid rgba(253, 246, 238, 0.35);
      transition: transform 0.35s cubic-bezier(0.34, 1.56, 0.64, 1);
    }
    .wax-seal:hover { transform: scale(1.08) rotate(-4deg); }
    .letter-paper {
      background: #fdf6ee; color: #3b0d11; border-radius: 18px;
      padding: 24px 20px; text-align: left; margin-top: 14px;
      box-shadow: 0 16px 38px rgba(0,0,0,0.4);
      animation: unfoldLetter 0.55s cubic-bezier(0.22, 1, 0.36, 1);
      line-height: 1.7; font-size: 15px; white-space: pre-wrap;
    }
    @keyframes unfoldLetter {
      from { opacity: 0; transform: translateY(18px) scaleY(0.92); }
      to { opacity: 1; transform: translateY(0) scaleY(1); }
    }

    .photo-grid { display: grid; grid-template-columns: 1fr; gap: 18px; }
    .polaroid-card {
      border-radius: 20px; overflow: hidden; border: 1px solid var(--ivory-faint);
      background: rgba(34, 6, 10, 0.55); transition: transform 0.3s ease;
    }
    .polaroid-card img {
      width: 100%; max-height: 360px; object-fit: cover; display: block; cursor: zoom-in;
    }
    .polaroid-meta { padding: 14px 16px; }

    .love-map-box {
      width: 100%; height: 290px; border-radius: 18px; overflow: hidden;
      border: 1.5px solid rgba(229, 181, 103, 0.42);
      margin-bottom: 14px; z-index: 2; position: relative;
      background: #1a0608;
    }
    .picker-map-box {
      width: 100%; height: 215px; border-radius: 16px; overflow: hidden;
      border: 1.5px solid rgba(229, 181, 103, 0.45);
      margin-bottom: 10px; z-index: 2; position: relative;
      background: #1a0608;
    }
    .leaflet-tile-pane {
      filter: saturate(0.92) contrast(1.03);
    }
    .pin-marker {
      width: 34px; height: 34px; border-radius: 50% 50% 50% 0;
      transform: rotate(-45deg);
      display: flex; align-items: center; justify-content: center;
      border: 2.5px solid #fdf6ee;
      box-shadow: 0 6px 16px rgba(0,0,0,0.45);
    }
    .pin-marker span { transform: rotate(45deg); font-size: 15px; line-height: 1; }
    .pin-marker.catalina { background: linear-gradient(135deg, #38bdf8, #0284c7); }
    .pin-marker.sebastian { background: linear-gradient(135deg, #f472b6, #db2777); }

    .leaflet-popup-content-wrapper {
      background: #2b070b !important;
      color: #fdf6ee !important;
      border: 1px solid rgba(229, 181, 103, 0.55) !important;
      border-radius: 16px !important;
      box-shadow: 0 12px 28px rgba(0,0,0,0.5) !important;
    }
    .leaflet-popup-tip { background: #2b070b !important; }
    .leaflet-popup-content { margin: 12px 14px !important; font-family: var(--sans) !important; }

    .place-reveal-box {
      background: rgba(229, 181, 103, 0.12);
      border: 1px solid rgba(229, 181, 103, 0.45);
      border-radius: 16px; padding: 14px 16px; margin-bottom: 14px;
      animation: unfoldLetter 0.35s ease;
    }

    .vale-ticket {
      position: relative; border-radius: 18px; padding: 18px 18px;
      border: 1.5px dashed rgba(253, 246, 238, 0.32);
      margin-bottom: 12px; transition: transform 0.25s ease;
    }
    .vale-stamp {
      display: inline-block; padding: 4px 12px; border-radius: 8px;
      border: 2px solid var(--gold); color: var(--gold);
      font-weight: 800; font-size: 11px; letter-spacing: 0.14em;
      transform: rotate(-4deg);
    }

    .question-arena {
      position: relative; min-height: 150px;
      display: flex; flex-direction: column; align-items: center; justify-content: center;
      padding: 16px 8px; overflow: hidden;
    }
    .btn-no-evasive {
      transition: transform 0.26s cubic-bezier(0.34, 1.56, 0.64, 1);
      position: relative; z-index: 5;
    }

    .lock-screen {
      min-height: 100vh; display: flex; align-items: center; justify-content: center; padding: 20px;
    }
    .heart-padlock {
      width: 76px; height: 76px; border-radius: 50%; margin: 0 auto 16px;
      background: radial-gradient(circle, rgba(229,181,103,0.28), rgba(229,181,103,0.05));
      border: 1px solid rgba(229,181,103,0.5);
      display: flex; align-items: center; justify-content: center; font-size: 32px;
      animation: pulseHalo 2.2s infinite;
    }
    @keyframes pulseHalo {
      0%, 100% { box-shadow: 0 0 0 0 rgba(229,181,103,0.38); }
      50% { box-shadow: 0 0 0 16px rgba(229,181,103,0); }
    }
    .shake { animation: shakeAnim 0.38s ease; }
    @keyframes shakeAnim {
      0%, 100% { transform: translateX(0); }
      25% { transform: translateX(-8px); }
      75% { transform: translateX(8px); }
    }

    .profile-choice {
      display: grid; grid-template-columns: 1fr 1fr; gap: 14px; margin-top: 18px;
    }
    .profile-card {
      border-radius: 22px; padding: 24px 14px; text-align: center; cursor: pointer;
      border: 1.5px solid rgba(253,246,238,0.2); transition: transform 0.25s ease, box-shadow 0.25s ease;
    }
    .profile-card:hover { transform: translateY(-4px); }
    .profile-card.cat {
      background: linear-gradient(160deg, rgba(14, 52, 92, 0.72), rgba(10, 28, 54, 0.88));
      border-color: rgba(56, 189, 248, 0.55);
    }
    .profile-card.seb {
      background: linear-gradient(160deg, rgba(96, 16, 54, 0.72), rgba(54, 10, 32, 0.88));
      border-color: rgba(244, 114, 182, 0.55);
    }

    .fab-miss {
      position: fixed; bottom: 18px; right: 18px; z-index: 40;
      background: linear-gradient(135deg, #fdf6ee, #f7dfbe);
      color: #7c1d21; border: none; border-radius: 999px;
      padding: 13px 18px; font-weight: 800; font-size: 13px;
      box-shadow: 0 12px 30px rgba(0,0,0,0.45);
      cursor: pointer; display: flex; align-items: center; gap: 7px;
      animation: pulseHalo 2.8s infinite;
    }

    .modal-backdrop {
      position: fixed; inset: 0; z-index: 80;
      background: rgba(14, 2, 4, 0.84); backdrop-filter: blur(10px);
      display: flex; align-items: center; justify-content: center; padding: 14px;
    }
    .modal-box {
      width: 100%; max-width: 480px; max-height: 90vh; overflow-y: auto;
      background: #2b070b; border: 1px solid rgba(229,181,103,0.35);
      border-radius: 24px; padding: 20px 18px; position: relative;
    }
    .mimo-toast {
      position: fixed; bottom: 78px; left: 50%; transform: translateX(-50%) translateY(16px);
      background: rgba(253, 246, 238, 0.96); color: #4a0e13;
      padding: 10px 18px; border-radius: 999px; font-weight: 700; font-size: 13px;
      box-shadow: 0 10px 28px rgba(0,0,0,0.4); z-index: 99;
      opacity: 0; transition: all 0.25s ease; pointer-events: none; text-align: center; max-width: 90vw;
    }
    .mimo-toast.err { background: #fecdd3; color: #881337; }
    .mimo-toast.show { opacity: 1; transform: translateX(-50%) translateY(0); }

    /* ---------- Juego de pistas PIN (0417) y Recuento Cronológico Inicial ---------- */
    .clue-digit-slot {
      width: 44px; height: 52px; border-radius: 14px;
      background: rgba(24, 4, 7, 0.72);
      border: 1.5px solid rgba(229, 181, 103, 0.45);
      display: flex; align-items: center; justify-content: center;
      font-family: var(--serif); font-size: 24px; font-weight: 700; color: var(--gold);
      box-shadow: inset 0 2px 8px rgba(0,0,0,0.35);
    }
    .clue-digit-slot.unlocked {
      background: rgba(229, 181, 103, 0.2);
      border-color: var(--gold);
      color: var(--ivory);
      animation: unfoldLetter 0.35s ease;
    }
    .story-recap-img {
      width: 100%;
      max-height: 50vh;
      object-fit: contain;
      background: #140305;
      border-radius: 18px;
      border: 1px solid rgba(229, 181, 103, 0.35);
      display: block;
      margin: 12px 0;
      box-shadow: 0 14px 32px rgba(0,0,0,0.45);
    }

    /* ---------- Estilos Cute & Carrusel Interactivo de Fotos ---------- */
    .view-toggle-group {
      display: inline-flex;
      background: rgba(24, 4, 7, 0.55);
      border: 1px solid rgba(229, 181, 103, 0.32);
      border-radius: 999px;
      padding: 3px;
      gap: 2px;
    }
    .view-toggle-btn {
      border: none;
      background: transparent;
      color: var(--ivory-soft);
      font-family: var(--sans);
      font-size: 11px;
      font-weight: 700;
      padding: 5px 11px;
      border-radius: 999px;
      cursor: pointer;
      transition: all 0.25s cubic-bezier(0.34, 1.56, 0.64, 1);
    }
    .view-toggle-btn.active {
      background: var(--ivory);
      color: var(--wine-mid);
      box-shadow: 0 3px 10px rgba(0,0,0,0.25);
    }

    .photo-carousel-wrap {
      position: relative;
      margin: 0 -6px;
    }
    .photo-carousel {
      display: flex;
      gap: 14px;
      overflow-x: auto;
      scroll-snap-type: x mandatory;
      scroll-behavior: smooth;
      -webkit-overflow-scrolling: touch;
      padding: 14px 18px 18px;
      scrollbar-width: none;
    }
    .photo-carousel::-webkit-scrollbar { display: none; }

    .photo-carousel .polaroid-card {
      flex: 0 0 86%;
      scroll-snap-align: center;
      scroll-snap-stop: always;
      transform: scale(0.95) rotate(var(--tilt, 0deg));
      opacity: 0.88;
      transition: transform 0.42s cubic-bezier(0.34, 1.56, 0.64, 1), opacity 0.35s ease, box-shadow 0.35s ease;
    }
    .photo-carousel .polaroid-card.is-active {
      transform: scale(1) rotate(0deg);
      opacity: 1;
      box-shadow: 0 18px 38px rgba(0, 0, 0, 0.48);
    }

    .polaroid-card {
      position: relative;
      border-radius: 22px;
      overflow: visible;
      border: 1.5px solid rgba(253, 246, 238, 0.24);
      background: rgba(34, 6, 10, 0.66);
      padding: 10px 10px 4px;
      transition: transform 0.35s cubic-bezier(0.34, 1.56, 0.64, 1), box-shadow 0.35s ease;
    }
    .polaroid-washi {
      position: absolute;
      top: -9px;
      left: 50%;
      transform: translateX(-50%) rotate(-2deg);
      width: 78px;
      height: 18px;
      border-radius: 4px;
      background: linear-gradient(90deg, rgba(229,181,103,0.52), rgba(253,246,238,0.45), rgba(229,181,103,0.52));
      border-left: 1px dashed rgba(255,255,255,0.4);
      border-right: 1px dashed rgba(255,255,255,0.4);
      box-shadow: 0 3px 8px rgba(0,0,0,0.22);
      z-index: 4;
      pointer-events: none;
    }
    .polaroid-sticker {
      position: absolute;
      top: 14px;
      right: 14px;
      width: 32px;
      height: 32px;
      border-radius: 50%;
      background: rgba(38, 8, 12, 0.72);
      backdrop-filter: blur(8px);
      border: 1px solid rgba(253, 246, 238, 0.32);
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 16px;
      z-index: 4;
      box-shadow: 0 4px 12px rgba(0,0,0,0.35);
      pointer-events: none;
    }
    .polaroid-img-wrap {
      position: relative;
      border-radius: 15px;
      overflow: hidden;
      background: #1a0407;
      user-select: none;
      -webkit-user-select: none;
    }
    .polaroid-card img {
      width: 100%;
      height: auto;
      max-height: 440px;
      object-fit: contain;
      background: #140305;
      display: block;
      cursor: zoom-in;
      transition: transform 0.45s ease;
    }
    .photo-grid .polaroid-card img {
      height: auto;
      max-height: 480px;
    }

    .double-tap-heart {
      position: absolute;
      left: 50%;
      top: 50%;
      transform: translate(-50%, -50%) scale(0);
      font-size: 74px;
      pointer-events: none;
      z-index: 6;
      filter: drop-shadow(0 8px 20px rgba(0,0,0,0.45));
      animation: heartPopBurst 0.85s cubic-bezier(0.34, 1.56, 0.64, 1) forwards;
    }
    @keyframes heartPopBurst {
      0% { transform: translate(-50%, -50%) scale(0.15) rotate(-12deg); opacity: 0; }
      35% { transform: translate(-50%, -50%) scale(1.18) rotate(6deg); opacity: 1; }
      70% { transform: translate(-50%, -50%) scale(0.96) rotate(-3deg); opacity: 1; }
      100% { transform: translate(-50%, -72%) scale(1.12) rotate(0deg); opacity: 0; }
    }

    .reaction-bar {
      display: flex;
      align-items: center;
      gap: 6px;
      margin-top: 10px;
      flex-wrap: wrap;
    }
    .react-chip {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 4px 10px;
      border-radius: 999px;
      font-size: 12px;
      font-weight: 700;
      background: rgba(253, 246, 238, 0.08);
      border: 1px solid rgba(253, 246, 238, 0.18);
      color: var(--ivory);
      cursor: pointer;
      transition: transform 0.22s cubic-bezier(0.34, 1.56, 0.64, 1), background 0.2s ease, border-color 0.2s ease;
    }
    .react-chip:active { transform: scale(1.25); }
    .react-chip.has-count {
      background: rgba(229, 181, 103, 0.2);
      border-color: rgba(229, 181, 103, 0.52);
      color: var(--gold);
    }

    .carousel-controls {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding: 4px 6px 0;
    }
    .carousel-arrow {
      width: 36px;
      height: 36px;
      border-radius: 50%;
      border: 1px solid rgba(253, 246, 238, 0.26);
      background: rgba(253, 246, 238, 0.1);
      color: var(--ivory);
      font-size: 18px;
      font-weight: 700;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      transition: transform 0.2s ease, background 0.2s ease;
    }
    .carousel-arrow:active { transform: scale(0.9); background: rgba(253, 246, 238, 0.22); }
    .carousel-dots {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      flex-wrap: wrap;
      flex: 1;
    }
    .carousel-dot {
      width: 7px;
      height: 7px;
      border-radius: 999px;
      background: rgba(253, 246, 238, 0.26);
      border: none;
      padding: 0;
      cursor: pointer;
      transition: all 0.3s cubic-bezier(0.34, 1.56, 0.64, 1);
    }
    .carousel-dot.active {
      width: 22px;
      background: var(--gold);
    }

    .lb-stage {
      position: relative;
      touch-action: pan-y;
      user-select: none;
      -webkit-user-select: none;
    }
    .lb-story-bars {
      display: flex;
      gap: 4px;
      margin-bottom: 10px;
    }
    .lb-story-seg {
      flex: 1;
      height: 3px;
      border-radius: 99px;
      background: rgba(253, 246, 238, 0.22);
      cursor: pointer;
      transition: background 0.25s ease;
    }
    .lb-story-seg.done { background: rgba(229, 181, 103, 0.65); }
    .lb-story-seg.active { background: var(--gold); }
    .lb-nav-btn {
      position: absolute;
      top: 50%;
      transform: translateY(-50%);
      width: 38px;
      height: 38px;
      border-radius: 50%;
      border: 1px solid rgba(253, 246, 238, 0.3);
      background: rgba(26, 4, 7, 0.68);
      backdrop-filter: blur(8px);
      color: var(--ivory);
      font-size: 20px;
      font-weight: 700;
      display: flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      z-index: 5;
    }
    .lb-nav-btn.prev { left: 8px; }
    .lb-nav-btn.next { right: 8px; }

    .letter-paper {
      background:
        repeating-linear-gradient(
          to bottom,
          #fffdf9 0px,
          #fffdf9 27px,
          rgba(201, 146, 62, 0.16) 28px
        ) !important;
      position: relative;
    }
    .letter-stamp {
      display: inline-block;
      font-size: 10px;
      font-weight: 800;
      letter-spacing: 0.12em;
      text-transform: uppercase;
      color: #9b292c;
      border: 1.5px dashed rgba(155, 41, 44, 0.45);
      padding: 3px 9px;
      border-radius: 6px;
      margin-bottom: 10px;
      transform: rotate(-2deg);
    }

    .mood-pills {
      display: flex;
      flex-wrap: wrap;
      justify-content: center;
      gap: 6px;
      margin-top: 10px;
    }
    .mood-chip {
      border: 1px solid rgba(253, 246, 238, 0.22);
      background: rgba(253, 246, 238, 0.08);
      color: var(--ivory);
      font-family: var(--sans);
      font-size: 11px;
      font-weight: 600;
      padding: 5px 11px;
      border-radius: 999px;
      cursor: pointer;
      transition: transform 0.22s cubic-bezier(0.34, 1.56, 0.64, 1), background 0.2s ease, border-color 0.2s ease;
    }
    .mood-chip:active { transform: scale(1.12); }
    .mood-chip.selected {
      background: rgba(229, 181, 103, 0.24);
      border-color: var(--gold);
      color: var(--gold);
      font-weight: 700;
    }

    .sparkle-particle {
      position: fixed;
      pointer-events: none;
      z-index: 999;
      font-size: 16px;
      animation: sparkleFloat 0.85s cubic-bezier(0.22, 1, 0.36, 1) forwards;
    }
    @keyframes sparkleFloat {
      0% { transform: translate(-50%, -50%) scale(0.4); opacity: 1; }
      100% { transform: translate(calc(-50% + var(--dx, 0px)), calc(-50% - 46px)) scale(1.15); opacity: 0; }
    }

    .beat-badge-count {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-width: 18px;
      height: 18px;
      padding: 0 5px;
      border-radius: 999px;
      background: #fb7185;
      color: #ffffff;
      font-size: 10px;
      font-weight: 800;
      box-shadow: 0 2px 8px rgba(251, 113, 133, 0.55);
      animation: pulseHalo 2s infinite;
    }
    .beat-history-list {
      display: flex;
      flex-direction: column;
      gap: 8px;
      max-height: 270px;
      overflow-y: auto;
      padding-right: 4px;
    }
    .beat-bubble {
      padding: 10px 13px;
      border-radius: 16px;
      font-size: 13px;
      line-height: 1.45;
      border: 1px solid rgba(253, 246, 238, 0.16);
    }
    .beat-bubble.mine {
      background: rgba(253, 246, 238, 0.08);
      margin-left: 18px;
      text-align: right;
    }
    .beat-bubble.theirs {
      margin-right: 18px;
      text-align: left;
    }
    .nota-sticky {
      position: relative;
      border-radius: 20px;
      padding: 16px 16px 14px;
      margin-bottom: 12px;
      border: 1px solid var(--ivory-faint);
      transition: transform 0.25s cubic-bezier(0.34, 1.56, 0.64, 1);
    }
    .nota-sticky:hover {
      transform: translateY(-2px);
    }
    .nota-pin {
      position: absolute;
      top: -8px;
      left: 18px;
      font-size: 16px;
      filter: drop-shadow(0 3px 5px rgba(0,0,0,0.4));
    }

    .print-only-header { display: none; }
    @media print {
      @page { margin: 14mm; size: auto; }
      html, body {
        background: #fdf6ee !important;
        color: #3b0d11 !important;
        -webkit-print-color-adjust: exact !important;
        print-color-adjust: exact !important;
      }
      .bokeh-layer, .top-bar, .fab-miss, #modal, .no-print,
      .btn-ivory, .btn-ghost, .btn-gold, .vinyl-bar, .wax-seal,
      #main-love-map, #selected-place-card, .question-arena {
        display: none !important;
      }
      .print-hide { display: none !important; }
      .print-only-header {
        display: block !important;
        text-align: center;
        border-bottom: 1.5px solid #c9923e;
        padding-bottom: 10px;
        margin-bottom: 16px;
        font-size: 11px;
        letter-spacing: 0.16em;
        text-transform: uppercase;
        color: #7c1d21;
      }
      .wrap {
        max-width: 100% !important;
        padding: 0 !important;
        margin: 0 !important;
      }
      .reveal {
        opacity: 1 !important;
        transform: none !important;
      }
      .mimo-card, .envelope-box, .polaroid-card, .vale-ticket {
        background: #ffffff !important;
        color: #3b0d11 !important;
        border: 1px solid #d6b892 !important;
        box-shadow: none !important;
        backdrop-filter: none !important;
        break-inside: avoid !important;
        page-break-inside: avoid !important;
        margin-bottom: 14px !important;
      }
      .by-catalina {
        border-left: 5px solid #0284c7 !important;
        background: #f0f9ff !important;
      }
      .by-sebastian {
        border-left: 5px solid #db2777 !important;
        background: #fdf2f8 !important;
      }
      .letter-paper {
        background: #fffdf9 !important;
        color: #3b0d11 !important;
        border: 1px solid #e5b567 !important;
        box-shadow: none !important;
        padding: 16px !important;
      }
      .micro { color: #9e681c !important; }
      h1, h2, h3, strong, p, blockquote, span, div {
        color: #3b0d11 !important;
      }
      .author-badge.catalina {
        background: #e0f2fe !important;
        color: #0369a1 !important;
        border-color: #7dd3fc !important;
      }
      .author-badge.sebastian {
        background: #fce7f3 !important;
        color: #be185d !important;
        border-color: #f9a8d4 !important;
      }
      .photo-carousel {
        display: block !important;
        overflow: visible !important;
        padding: 0 !important;
      }
      .photo-carousel .polaroid-card {
        transform: none !important;
        opacity: 1 !important;
        width: 100% !important;
      }
      .carousel-controls, .view-toggle-group, .reaction-bar, .polaroid-washi, .polaroid-sticker {
        display: none !important;
      }
      .polaroid-card img {
        max-height: 280px !important;
        height: auto !important;
        object-fit: contain !important;
        background: #faf3ea !important;
      }
    }
  `;
  document.head.appendChild(st);

  if (!$('.bokeh-layer')) {
    const b = document.createElement('div');
    b.className = 'bokeh-layer';
    b.innerHTML = Array.from({ length: 14 }, (_, i) => {
      const sz = 18 + (i * 7) % 42;
      const left = (i * 19) % 96;
      const dur = 14 + (i * 3) % 16;
      const del = -(i * 2.3);
      return `<span class="bokeh-dot" style="width:${sz}px;height:${sz}px;left:${left}%;animation-duration:${dur}s;animation-delay:${del}s"></span>`;
    }).join('');
    document.body.prepend(b);
  }
}

// ---------- Service Worker y Notificaciones PWA ----------
let swReg = null;
async function initPWA() {
  if ('serviceWorker' in navigator) {
    try {
      swReg = await navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' });
      if (swReg && swReg.update) {
        swReg.update().catch(() => {});
      }
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (!sessionStorage.getItem('mimo_sw_reloaded')) {
          sessionStorage.setItem('mimo_sw_reloaded', '1');
          window.location.reload();
        }
      });
    } catch {}
  }
}

async function requestPushPermission() {
  if (!('Notification' in window)) {
    toast('Para notificaciones en iPhone, agrégala a Inicio desde Safari 📲');
    return false;
  }
  const perm = await Notification.requestPermission();
  if (perm === 'granted') {
    toast('Notificaciones activadas 🔔💌');
    renderMain();
    return true;
  } else {
    toast('Permiso de notificaciones bloqueado en el navegador', true);
    return false;
  }
}

function triggerLocalNotification(title, body) {
  if ('Notification' in window && Notification.permission === 'granted') {
    try {
      if (swReg && swReg.showNotification) {
        swReg.showNotification(title, { body, icon: 'icon-180.png', badge: 'icon-180.png', vibrate: [120, 60, 120] });
      } else {
        new Notification(title, { body, icon: 'icon-180.png' });
      }
    } catch (e) { console.warn('Notif:', e); }
  }
  if (navigator.vibrate) navigator.vibrate([100, 50, 100]);
}

// ---------- Compresión de imágenes en <canvas> (evita límite 5MB iPhone) ----------
function compressImage(file, maxW = 1280, quality = 0.82) {
  return new Promise((resolve) => {
    if (!file || !file.type.startsWith('image/')) return resolve(file);
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(url);
      let w = img.width, h = img.height;
      if (w > maxW) {
        h = Math.round((h * maxW) / w);
        w = maxW;
      }
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, w, h);
      canvas.toBlob(blob => {
        if (!blob) return resolve(file);
        const cleanName = file.name.replace(/\.[^.]+$/, '') + '.jpg';
        resolve(new File([blob], cleanName, { type: 'image/jpeg' }));
      }, 'image/jpeg', quality);
    };
    img.onerror = () => { URL.revokeObjectURL(url); resolve(file); };
    img.src = url;
  });
}

// ---------- Capa de datos blindada (guarda y actualiza al instante en Supabase) ----------
const DB = {
  async list(t) {
    let rows = [];
    if (sb) {
      const { data, error } = await sb.from(t).select('*').order('created_at', { ascending: true });
      if (!error && data) rows = data;
      else rows = LS('t_' + t) || [];
    } else {
      rows = LS('t_' + t) || [];
    }
    if (t === 'recuerdos' || t === 'lugares' || t === 'cartas') {
      return sortByDateAsc(t, rows);
    }
    return rows;
  },

  async add(t, r) {
    const fullRow = { ...r };
    const extraMeta = {
      created_by: fullRow.created_by || currentUser || 'sebastian',
      memory_date: fullRow.memory_date || fullRow.date || '',
      memory_time: fullRow.memory_time || fullRow.time || '',
      caption: fullRow.caption || fullRow.description || fullRow.title || '',
      description: fullRow.description || fullRow.caption || '',
      lat: fullRow.lat ?? null,
      lng: fullRow.lng ?? null,
      click_message: fullRow.click_message || '',
      maps_url: fullRow.maps_url || '',
      vale_date_mode: fullRow.vale_date_mode || '',
      vale_start_date: fullRow.vale_start_date || '',
      vale_date: fullRow.vale_date || '',
      points_cost: Number(fullRow.points_cost ?? 100),
      secret_description: fullRow.secret_description || ''
    };

    if (sb) {
      let attemptRow = { ...fullRow };
      if (t === 'recuerdos' && !attemptRow.title && attemptRow.caption) {
        attemptRow.title = attemptRow.caption;
      }

      let data = null;
      let error = null;

      for (let tries = 0; tries < 10; tries++) {
        const res = await sb.from(t).insert(attemptRow).select().single();
        data = res.data;
        error = res.error;
        if (!error) break;

        const msg = error.message || '';
        const match = msg.match(/Could not find the '([^']+)' column|column "([^"]+)" of relation/i);
        const missingCol = match ? (match[1] || match[2]) : null;
        if (missingCol && Object.prototype.hasOwnProperty.call(attemptRow, missingCol)) {
          delete attemptRow[missingCol];
          continue;
        }
        break;
      }

      if (error) {
        console.error('Error insertando en ' + t + ':', error);
        throw new Error(`Error en ${t}: ${error.message}`);
      }
      if (data && data.id) {
        await saveItemMeta(t, data.id, extraMeta);
      }
      return { ...data, ...extraMeta };
    }

    const localItem = { id: uid(), created_at: new Date().toISOString(), ...fullRow, ...extraMeta };
    const a = LS('t_' + t) || [];
    a.push(localItem);
    put('t_' + t, a);
    return localItem;
  },

  async upd(t, id, p) {
    if (!id) return;
    if (sb) {
      let attemptPatch = { ...p };
      for (let tries = 0; tries < 8; tries++) {
        const { error } = await sb.from(t).update(attemptPatch).eq('id', id);
        if (!error) return;
        const msg = error.message || '';
        const match = msg.match(/Could not find the '([^']+)' column|column "([^"]+)" of relation/i);
        const missingCol = match ? (match[1] || match[2]) : null;
        if (missingCol && Object.prototype.hasOwnProperty.call(attemptPatch, missingCol)) {
          delete attemptPatch[missingCol];
          continue;
        }
        throw new Error(error.message);
      }
      return;
    }
    const a = LS('t_' + t) || [];
    const found = a.find(x => String(x.id) === String(id));
    if (found) Object.assign(found, p);
    put('t_' + t, a);
  },

  async del(t, id) {
    if (!id) return;
    if (sb) {
      await sb.from(t).delete().eq('id', id);
      return;
    }
    const a = (LS('t_' + t) || []).filter(x => String(x.id) !== String(id));
    put('t_' + t, a);
  },

  async cfg() {
    if (sb) {
      const { data, error } = await sb.from('app_config').select('*').eq('id', 1).maybeSingle();
      if (error) console.warn('cfg error:', error.message);
      return data;
    }
    return LS('cfg');
  },

  async setCfg(p) {
    if (sb) {
      const payload = { id: 1, ...p };
      const { data, error } = await sb.from('app_config').upsert(payload, { onConflict: 'id' }).select().single();
      if (error) {
        console.error('setCfg error:', error);
        throw new Error(`No se pudo guardar configuración: ${error.message}`);
      }
      C = data;
      return data;
    }
    const next = { id: 1, ...(LS('cfg') || {}), ...p };
    put('cfg', next);
    C = next;
    return next;
  },

  async up(bucket, file) {
    const readyFile = bucket === 'fotos' ? await compressImage(file) : file;
    if (sb) {
      const n = uid() + '-' + readyFile.name.replace(/[^\w.]/g, '_');
      const { error } = await sb.storage.from(bucket).upload(n, readyFile, { upsert: true });
      if (error) throw new Error(`Error subiendo a ${bucket}: ${error.message}`);
      return sb.storage.from(bucket).getPublicUrl(n).data.publicUrl;
    }
    return new Promise(r => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(readyFile); });
  }
};

async function saveItemMeta(table, id, meta) {
  try {
    const curData = (C && C.data) ? { ...C.data } : {};
    const allMeta = curData.meta ? { ...curData.meta } : {};
    allMeta[`${table}_${id}`] = { ...(allMeta[`${table}_${id}`] || {}), ...meta };
    curData.meta = allMeta;
    await DB.setCfg({ data: curData });
  } catch (e) {
    console.warn('Meta sync:', e);
  }
}

function normalizeDateOnly(val) {
  if (!val) return '';
  const s = String(val).trim();
  const m = s.match(/^(\d{4}-\d{2}-\d{2})/);
  return m ? m[1] : '';
}

function getPhotosMatchingDate(dateStr) {
  const target = normalizeDateOnly(dateStr);
  if (!target) return [];
  return (state.recuerdos || []).filter(r => {
    const rm = getItemMeta('recuerdos', r);
    const rDate = normalizeDateOnly(rm.memory_date || r.created_at);
    return rDate === target;
  });
}

function getPlaceMatchingDate(dateStr) {
  const target = normalizeDateOnly(dateStr);
  if (!target) return { place: null, idx: -1 };
  const idx = (state.lugares || []).findIndex(l => {
    const lm = getItemMeta('lugares', l);
    const lDate = normalizeDateOnly(lm.memory_date || l.created_at);
    return lDate === target;
  });
  return { place: idx !== -1 ? state.lugares[idx] : null, idx };
}

function formatValeDateBadge(meta) {
  if (!meta || !meta.vale_date_mode) return '';
  const todayStr = new Date().toISOString().slice(0, 10);
  const niceEnd = meta.vale_date ? fmtDate(meta.vale_date) : '';
  const niceStart = meta.vale_start_date ? fmtDate(meta.vale_start_date) : '';

  if (meta.vale_date_mode === 'range' && niceStart && niceEnd) {
    const expired = meta.vale_date < todayStr;
    return expired
      ? `<div style="display:inline-flex;align-items:center;gap:5px;font-size:11px;font-weight:700;padding:4px 10px;border-radius:999px;background:rgba(244,63,94,0.2);color:#fecdd3;border:1px solid rgba(244,63,94,0.45);margin-bottom:8px;">🗓️ Del ${niceStart} hasta el ${niceEnd} (Vencido)</div>`
      : `<div style="display:inline-flex;align-items:center;gap:5px;font-size:11px;font-weight:700;padding:4px 10px;border-radius:999px;background:rgba(229,181,103,0.18);color:var(--gold);border:1px solid rgba(229,181,103,0.42);margin-bottom:8px;">🗓️ Del ${niceStart} hasta el ${niceEnd}</div>`;
  }
  if (meta.vale_date_mode === 'since' && niceStart) {
    return `<div style="display:inline-flex;align-items:center;gap:5px;font-size:11px;font-weight:700;padding:4px 10px;border-radius:999px;background:rgba(52,211,153,0.18);color:#a7f3d0;border:1px solid rgba(52,211,153,0.42);margin-bottom:8px;">🚀 Inicia el ${niceStart} · Sin fecha límite</div>`;
  }
  if (meta.vale_date_mode === 'until' && niceEnd) {
    const expired = meta.vale_date < todayStr;
    return expired
      ? `<div style="display:inline-flex;align-items:center;gap:5px;font-size:11px;font-weight:700;padding:4px 10px;border-radius:999px;background:rgba(244,63,94,0.2);color:#fecdd3;border:1px solid rgba(244,63,94,0.45);margin-bottom:8px;">⏳ Fecha límite vencida (${niceEnd})</div>`
      : `<div style="display:inline-flex;align-items:center;gap:5px;font-size:11px;font-weight:700;padding:4px 10px;border-radius:999px;background:rgba(229,181,103,0.18);color:var(--gold);border:1px solid rgba(229,181,103,0.42);margin-bottom:8px;">⏳ Válido hasta el ${niceEnd}</div>`;
  }
  if (meta.vale_date_mode === 'specific' && niceEnd) {
    return `<div style="display:inline-flex;align-items:center;gap:5px;font-size:11px;font-weight:700;padding:4px 10px;border-radius:999px;background:rgba(167,139,250,0.2);color:#e9d5ff;border:1px solid rgba(167,139,250,0.45);margin-bottom:8px;">📅 Para cumplir el ${niceEnd}</div>`;
  }
  return '';
}

function getChronoTimestamp(table, item) {
  const meta = getItemMeta(table, item);
  const d = (meta.memory_date || '').trim();
  const t = (meta.memory_time || '').trim();
  if (d) {
    const timePart = t ? (t.length === 5 ? t + ':00' : t) : '12:00:00';
    const parsed = new Date(`${d}T${timePart}`).getTime();
    if (!isNaN(parsed)) return parsed;
  }
  const fallback = new Date(item.created_at || 0).getTime();
  return isNaN(fallback) ? 0 : fallback;
}

function sortByDateAsc(table, arr) {
  return [...(arr || [])].sort((a, b) => getChronoTimestamp(table, a) - getChronoTimestamp(table, b));
}

function getItemMeta(table, item) {
  const fromCfg = C?.data?.meta?.[`${table}_${item.id}`] || {};
  return {
    created_by: item.created_by || fromCfg.created_by || 'sebastian',
    memory_date: item.memory_date || item.date || fromCfg.memory_date || '',
    memory_time: item.memory_time || item.time || fromCfg.memory_time || '',
    caption: item.caption || fromCfg.caption || item.title || item.description || '',
    description: item.description || fromCfg.description || item.note || '',
    lat: item.lat ?? fromCfg.lat ?? null,
    lng: item.lng ?? fromCfg.lng ?? null,
    click_message: item.click_message || fromCfg.click_message || '',
    maps_url: item.maps_url || fromCfg.maps_url || '',
    vale_date_mode: item.vale_date_mode || fromCfg.vale_date_mode || '',
    vale_start_date: item.vale_start_date || fromCfg.vale_start_date || '',
    vale_date: item.vale_date || fromCfg.vale_date || '',
    points_cost: Number(item.points_cost ?? fromCfg.points_cost ?? 100),
    secret_description: item.secret_description || fromCfg.secret_description || '',
    reactions: fromCfg.reactions || item.reactions || {}
  };
}

// ---------- Estado global ----------
let C = null;
let unlocked = false;
let currentUser = null; // siempre se pregunta "¿quién eres?" al abrir la app
let pinOk = sessionStorage.getItem('mimo_pin_ok') === '1'; // clave ya resuelta en esta sesión
const markPinOk = () => { pinOk = true; try { sessionStorage.setItem('mimo_pin_ok', '1'); } catch {} };
let tick = null;
let step = 0;
let letterOpen = false;
let loveIdx = 0;
let noAttempts = 0;
let isPublishing = false;
let missCooldown = false;
let bgAudio = null;
let isPlaying = false;
let mainMap = null;
let pickerMap = null;
let wizardMap = null;
let selectedPlaceIdx = null;
let pendingPhotoMeta = { date: '', time: '', lat: null, lng: null };
let galleryViewMode = 'carousel';
let activePhotoSlide = 0;
let activeLightboxIdx = null;
let lastTapTime = 0;
let chimeEnabled = LS('mimo_chime') !== false;
let lastSeenBeatId = LS('mimo_last_seen_beat') || '';
let pollTimer = null;

// Estados para el juego de pistas de la clave (0417) y el recuento cronológico inicial
let clueGameStep = 0;
let cluePart1Solved = false;
let cluePart2Solved = false;
let introRecapStep = 0;
let introRecapCompleted = false;

let state = {
  recuerdos: [],
  lugares: [],
  vales: [],
  cartas: []
};

const defaultDraft = {
  his: 'Sebastian',
  her: 'Catalina',
  startDate: new Date().toISOString().slice(0, 10),
  songTitle: 'Nuestra canción',
  songUrl: '',
  letter: '',
  pinHint: '04 (nuestro primer beso) + 17 (nuestra primera noche juntos) 💕',
  loveReasons: [
    'Tu sonrisa iluminando cada momento juntos',
    'La paz que siento cuando estoy contigo',
    'Tu forma tan única y bonita de ver la vida'
  ],
  photos: [],
  places: [],
  vales: [
    { title: 'Vale por salida a cine + crispetas gigante 🍿🎬❤️', description: 'Un plan perfecto donde tú eliges la película y yo invito todo.', points_cost: 100, secret_description: '' },
    { title: 'Vale por una cena romántica con postre incluido 🍷✨', description: 'Una noche especial sin afanes en el lugar que tú elijas o cocinado por mí.', points_cost: 150, secret_description: '' },
    { title: 'Vale por sesión completa de masaje relajante 💆‍♀️💕', description: 'Para consentirte de pies a cabeza y quitar todo el estrés del día.', points_cost: 200, secret_description: '' },
    { title: 'Vale por una escapada sorpresa los dos 🚗🌄❤️', description: 'Tú solo alistas una chaqueta y yo me encargo de toda la aventura.', points_cost: 350, secret_description: '' }
  ],
  question: '¿Quieres ser mi novia?',
  yesText: 'Sí, acepto ❤️'
};

let D = { ...defaultDraft, ...(LS('mimo_draft_v4') || {}) };
const saveDraftLocal = () => {
  const safeCopy = {
    ...D,
    photos: (D.photos || []).map(p => ({
      id: p.id || '',
      url: p.url || '',
      caption: p.caption || '',
      date: p.date || '',
      time: p.time || '',
      lat: p.lat ?? null,
      lng: p.lng ?? null,
      mapped: Boolean(p.mapped)
    }))
  };
  put('mimo_draft_v4', safeCopy);
};

// ---------- Audio de fondo continuo (pista completa) ----------
let bgAudioUrl = '';
let ytApiPromise = null;

const getYouTubeId = (url) => {
  const m = String(url || '').match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/))([\w-]{11})/);
  return m ? m[1] : null;
};

function loadYouTubeApi() {
  if (window.YT && window.YT.Player) return Promise.resolve();
  if (ytApiPromise) return ytApiPromise;
  ytApiPromise = new Promise((resolve, reject) => {
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => { try { prev && prev(); } catch {} resolve(); };
    const sc = document.createElement('script');
    sc.src = 'https://www.youtube.com/iframe_api';
    sc.onerror = () => { ytApiPromise = null; reject(new Error('YouTube no cargó')); };
    document.head.append(sc);
  });
  return ytApiPromise;
}

// Envuelve un reproductor oculto de YouTube con la misma interfaz básica de <audio>
function createYouTubeAudio(videoId) {
  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;left:-20px;bottom:0;width:2px;height:2px;opacity:0;pointer-events:none;overflow:hidden;';
  const inner = document.createElement('div');
  host.append(inner);
  document.body.append(host);

  const listeners = {};
  const emit = n => (listeners[n] || []).forEach(fn => { try { fn(); } catch {} });
  let player = null, ready = false, wantPlay = false, timer = null;

  const api = {
    isYT: true,
    paused: true,
    get duration() { return ready && player.getDuration ? (player.getDuration() || 0) : 0; },
    get currentTime() { return ready && player.getCurrentTime ? (player.getCurrentTime() || 0) : 0; },
    set currentTime(v) { if (ready) player.seekTo(v, true); },
    addEventListener(n, fn) { (listeners[n] = listeners[n] || []).push(fn); },
    play() { wantPlay = true; if (ready) player.playVideo(); return Promise.resolve(); },
    pause() { wantPlay = false; if (ready) player.pauseVideo(); },
    destroy() { clearInterval(timer); try { player && player.destroy(); } catch {} host.remove(); }
  };

  loadYouTubeApi().then(() => {
    player = new window.YT.Player(inner, {
      width: '2', height: '2', videoId,
      playerVars: { playsinline: 1, controls: 0, disablekb: 1, rel: 0 },
      events: {
        onReady: () => { ready = true; if (wantPlay) player.playVideo(); },
        onStateChange: (e) => {
          const S = window.YT.PlayerState;
          if (e.data === S.PLAYING) { api.paused = false; emit('play'); }
          else if (e.data === S.PAUSED) { api.paused = true; emit('pause'); }
          else if (e.data === S.ENDED) { player.seekTo(0, true); player.playVideo(); } // bucle
        },
        onError: () => emit('error')
      }
    });
    timer = setInterval(() => emit('timeupdate'), 500);
  }).catch(() => emit('error'));

  return api;
}

function bindAudioEvents(a) {
  a.addEventListener('timeupdate', () => {
    const fill = $('#vinyl-fill');
    if (fill && a.duration) fill.style.width = `${(a.currentTime / a.duration) * 100}%`;
  });
  a.addEventListener('play', () => {
    isPlaying = true;
    const d = $('#vinyl-disc');
    const b = $('#vinyl-btn');
    if (d) d.classList.add('spin');
    if (b) b.textContent = '❚❚';
  });
  a.addEventListener('pause', () => {
    isPlaying = false;
    const d = $('#vinyl-disc');
    const b = $('#vinyl-btn');
    if (d) d.classList.remove('spin');
    if (b) b.textContent = '▶';
  });
  a.addEventListener('error', () => {
    isPlaying = false;
    toast('No pude cargar la canción 🥺 Revisa el enlace o sube el archivo de audio', true);
  });
}

function setupAudio(url) {
  if (!url) return;
  // Se compara contra la URL original (no contra audio.src, que el navegador re-codifica
  // y hacía que la canción se reiniciara desde cero en cada toque).
  if (bgAudio && bgAudioUrl === url) return;
  if (bgAudio) {
    if (bgAudio.isYT) { bgAudio.destroy(); isPlaying = false; }
    else bgAudio.pause();
  }
  bgAudioUrl = url;
  const ytId = getYouTubeId(url);
  if (ytId) {
    bgAudio = createYouTubeAudio(ytId);
  } else {
    bgAudio = new Audio(url);
    bgAudio.loop = true;      // al terminar la pista completa, vuelve a empezar
    bgAudio.preload = 'auto';
  }
  bindAudioEvents(bgAudio);
}

function playMusicNow() {
  const url = C?.data?.songUrl || D.songUrl;
  if (!url) return;
  setupAudio(url);
  if (bgAudio && bgAudio.paused) {
    const r = bgAudio.play();
    if (r && r.catch) r.catch(err => console.warn('Autoplay diferido:', err));
  }
}

window.toggleMusic = () => {
  const url = C?.data?.songUrl || D.songUrl;
  if (!url) { toast('No hay canción configurada aún'); return; }
  setupAudio(url);
  if (bgAudio.paused) {
    const r = bgAudio.play();
    if (r && r.catch) r.catch(() => toast('Toca de nuevo para reproducir'));
  } else {
    bgAudio.pause();
  }
};

window.seekMusic = (e) => {
  if (!bgAudio || !bgAudio.duration) return;
  const rect = e.currentTarget.getBoundingClientRect();
  const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
  bgAudio.currentTime = ratio * bgAudio.duration;
};

// ---------- Contador en vivo estilo Mimo Gift ----------
function calcTimeParts(fromDateStr) {
  const start = new Date(fromDateStr || Date.now());
  const now = new Date();
  if (isNaN(start) || now < start) return { years: 0, months: 0, days: 0, h: 0, m: 0, s: 0 };

  let years = now.getFullYear() - start.getFullYear();
  let months = now.getMonth() - start.getMonth();
  let days = now.getDate() - start.getDate();

  if (days < 0) {
    months -= 1;
    const prevMonthDays = new Date(now.getFullYear(), now.getMonth(), 0).getDate();
    days += prevMonthDays;
  }
  if (months < 0) {
    years -= 1;
    months += 12;
  }

  let diffSec = Math.max(0, Math.floor((now - start) / 1000));
  const h = Math.floor((diffSec % 86400) / 3600);
  const m = Math.floor((diffSec % 3600) / 60);
  const s = diffSec % 60;
  return { years, months, days, h, m, s };
}

function startLiveCounter(fromDateStr) {
  clearInterval(tick);
  const update = () => {
    const mainEl = $('#counter-main');
    const subEl = $('#counter-sub');
    if (!mainEl || !subEl) return;
    const t = calcTimeParts(fromDateStr);
    const parts = [];
    if (t.years > 0) parts.push(`${t.years} ${t.years === 1 ? 'año' : 'años'}`);
    if (t.months > 0 || t.years > 0) parts.push(`${t.months} ${t.months === 1 ? 'mes' : 'meses'}`);
    parts.push(`${t.days} ${t.days === 1 ? 'día' : 'días'}`);
    mainEl.textContent = parts.join(', ');
    const pad = n => String(n).padStart(2, '0');
    subEl.textContent = `${pad(t.h)}h ${pad(t.m)}m ${pad(t.s)}s`;
  };
  update();
  tick = setInterval(update, 1000);
}

// ---------- Scroll Reveal Observer ----------
function initScrollReveal() {
  const els = $$('.reveal');
  if (!('IntersectionObserver' in window)) {
    els.forEach(el => el.classList.add('visible'));
    return;
  }
  const obs = new IntersectionObserver((entries) => {
    entries.forEach((entry, idx) => {
      if (entry.isIntersecting) {
        setTimeout(() => entry.target.classList.add('visible'), idx * 55);
        obs.unobserve(entry.target);
      }
    });
  }, { threshold: 0.08 });
  els.forEach(el => obs.observe(el));
}

// ---------- Suscripción en tiempo real + Respaldo iOS Safari ----------
function handleIncomingConfigUpdate(newCfg) {
  if (!newCfg) return;
  const prevBeats = C?.data?.heartbeats || [];
  const prevMoods = C?.data?.moods || {};
  C = newCfg;
  const newBeats = C?.data?.heartbeats || [];

  if (newBeats.length > prevBeats.length) {
    const last = newBeats[newBeats.length - 1];
    if (last && last.from !== currentUser && last.id !== lastSeenBeatId) {
      const senderName = last.from === 'catalina' ? (C?.data?.her || 'Catalina') : (C?.data?.his || 'Sebastian');
      playCuteChime();
      triggerLocalNotification(`💌 ${senderName} te extraña`, last.message || 'Te envió un latido de amor');
      toast(`💌 ${senderName}: "${last.message}"`);
    }
  }

  const partnerKey = currentUser === 'catalina' ? 'sebastian' : 'catalina';
  const oldPartnerMood = prevMoods[partnerKey]?.at || '';
  const newPartnerMood = C?.data?.moods?.[partnerKey]?.at || '';
  if (newPartnerMood && newPartnerMood !== oldPartnerMood && unlocked && currentUser) {
    const senderName = partnerKey === 'catalina' ? (C?.data?.her || 'Catalina') : (C?.data?.his || 'Sebastian');
    const moodTxt = C?.data?.moods?.[partnerKey]?.label || '';
    playCuteChime();
    toast(`🌸 ${senderName} actualizó su estado: ${moodTxt}`);
  }
}

function subscribeRealtime() {
  if (!sb) return;
  sb.channel('nuestra-historia-live')
    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'app_config', filter: 'id=eq.1' }, (payload) => {
      handleIncomingConfigUpdate(payload.new);
      if (unlocked && currentUser) renderCurrentAuthorizedView();
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'recuerdos' }, async () => {
      state.recuerdos = await DB.list('recuerdos');
      if (unlocked && currentUser) renderCurrentAuthorizedView();
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'vales' }, async () => {
      state.vales = await DB.list('vales');
      if (unlocked && currentUser) renderCurrentAuthorizedView();
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'lugares' }, async () => {
      state.lugares = await DB.list('lugares');
      if (unlocked && currentUser) renderCurrentAuthorizedView();
    })
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'cartas' }, async (payload) => {
      state.cartas = await DB.list('cartas');
      const row = payload.new || {};
      const meta = getItemMeta('cartas', row);
      if (meta.created_by !== currentUser && unlocked && currentUser) {
        const senderName = meta.created_by === 'catalina' ? (C?.data?.her || 'Catalina') : (C?.data?.his || 'Sebastian');
        playCuteChime();
        triggerLocalNotification(`✍️ Nueva nota de ${senderName}`, row.title || 'Te dejó una nota en el diario');
        toast(`✍️ ${senderName} te dejó una nota: "${row.title || 'Nota de amor'}"`);
      }
      if (unlocked && currentUser) renderCurrentAuthorizedView();
    })
    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'cartas' }, async () => {
      state.cartas = await DB.list('cartas');
      if (unlocked && currentUser) renderCurrentAuthorizedView();
    })
    .subscribe();

  clearInterval(pollTimer);
  pollTimer = setInterval(async () => {
    if (!unlocked || !currentUser || document.hidden) return;
    try {
      const freshCfg = await DB.cfg();
      const prevLen = C?.data?.heartbeats?.length || 0;
      const freshLen = freshCfg?.data?.heartbeats?.length || 0;
      if (freshCfg && (freshLen !== prevLen || JSON.stringify(freshCfg.data?.moods) !== JSON.stringify(C?.data?.moods))) {
        handleIncomingConfigUpdate(freshCfg);
        renderCurrentAuthorizedView();
      }
      const freshCartas = await DB.list('cartas');
      if (freshCartas.length !== state.cartas.length) {
        state.cartas = freshCartas;
        renderCurrentAuthorizedView();
      }
    } catch {}
  }, 12000);
}

// ============================================================================
// PANTALLA 1: BLOQUEO CON CLAVE SECRETA + MINI-JUEGO DE PISTAS (0417)
// ============================================================================
function renderLockScreen() {
  const his = C?.data?.his || 'Sebastian';
  const her = C?.data?.her || 'Catalina';
  const d1 = cluePart1Solved ? '0' : '?';
  const d2 = cluePart1Solved ? '4' : '?';
  const d3 = cluePart2Solved ? '1' : '?';
  const d4 = cluePart2Solved ? '7' : '?';

  $('#root').innerHTML = `
    <div class="lock-screen">
      <div class="mimo-card" style="width:100%;max-width:420px;text-align:center;padding:30px 22px;">
        <div class="micro" style="margin-bottom:8px;">Página de Amor Privada</div>
        <h1 class="serif" style="font-size:32px;margin:0 0 6px;">${esc(his)} <span class="italic" style="color:var(--gold);">&amp;</span> ${esc(her)}</h1>
        <p style="font-size:13px;color:var(--ivory-soft);margin:0 0 18px;">Un espacio creado solo para nosotros dos</p>

        <div class="heart-padlock">${cluePart1Solved && cluePart2Solved ? '🔓' : '🔒'}</div>

        <!-- Tablero visual de 4 dígitos secretos -->
        <div style="display:flex;justify-content:center;gap:8px;margin-bottom:14px;">
          <div class="clue-digit-slot ${cluePart1Solved ? 'unlocked' : ''}">${d1}</div>
          <div class="clue-digit-slot ${cluePart1Solved ? 'unlocked' : ''}">${d2}</div>
          <div class="clue-digit-slot ${cluePart2Solved ? 'unlocked' : ''}">${d3}</div>
          <div class="clue-digit-slot ${cluePart2Solved ? 'unlocked' : ''}">${d4}</div>
        </div>

        <p style="font-size:12px;color:var(--gold);margin:0 0 14px;line-height:1.45;">
          💡 Pista: 4 dígitos mágicos de nuestra historia.<br>
          ${cluePart1Solved && cluePart2Solved
            ? '✨ ¡Descubriste los 4 dígitos! (04 primer beso · 17 primera noche juntos)'
            : '¿No te acuerdas? Juega abajo para descubrir cada par de números 💕'}
        </p>

        <div style="margin-bottom:16px;">
          <button type="button" class="btn-gold" style="font-size:12px;padding:9px 16px;" onclick="openPinClueGameModal()">
            🧩 ${cluePart1Solved && cluePart2Solved ? 'Ver pistas desbloqueadas (0417)' : 'Jugar por pistas de la clave ✨'}
          </button>
        </div>

        <form id="unlock-form">
          <input id="pin-input" class="inp" type="password" inputmode="numeric" maxlength="8" autocomplete="off"
            value="${cluePart1Solved && cluePart2Solved ? '0417' : ''}"
            placeholder="Escribe los 4 dígitos..." style="text-align:center;font-size:19px;letter-spacing:0.22em;" required />
          <button type="submit" class="btn-ivory" style="width:100%;margin-top:6px;">
            Desbloquear nuestro mundo ✨
          </button>
        </form>
        <button type="button" class="btn-ghost" style="margin-top:12px;font-size:11px;padding:6px 12px;" onclick="renderProfileSelector()">← Cambiar de perfil</button>
      </div>
    </div>
  `;

  $('#unlock-form').onsubmit = async (e) => {
    e.preventDefault();
    playMusicNow();

    const val = ($('#pin-input').value || '').trim();
    if (!val) return;
    const h = await hashPin(val);
    if (!C?.access_pin || h === C.access_pin || val === '0417') {
      unlocked = true;
      markPinOk();
      if (currentUser) renderCurrentAuthorizedView();
      else renderProfileSelector();
    } else {
      const box = $('.mimo-card');
      box.classList.remove('shake');
      void box.offsetWidth;
      box.classList.add('shake');
      toast('Clave incorrecta 🥺 Prueba tocando "Jugar por pistas de la clave" 💕', true);
    }
  };
}

window.openPinClueGameModal = () => {
  const her = C?.data?.her || 'Catalina';

  const renderClueModalContent = () => {
    const activeTab = clueGameStep;
    $('#modal').innerHTML = `
      <div class="modal-backdrop" onclick="if(event.target===this)closeM()">
        <div class="modal-box" style="text-align:center;">
          <div class="micro" style="margin-bottom:6px;">Mini-Juego de Pistas 💕</div>
          <h3 class="serif" style="font-size:23px;margin:0 0 8px;">Descubriendo nuestra clave secreta</h3>
          <p style="font-size:12px;color:var(--ivory-soft);margin:0 0 14px;">
            Responde o elige el recuerdo correcto para revelar los 4 dígitos de ${esc(her)} &amp; Sebastian ✨
          </p>

          <div style="display:flex;justify-content:center;gap:8px;margin-bottom:16px;">
            <div class="clue-digit-slot ${cluePart1Solved ? 'unlocked' : ''}">${cluePart1Solved ? '0' : '?'}</div>
            <div class="clue-digit-slot ${cluePart1Solved ? 'unlocked' : ''}">${cluePart1Solved ? '4' : '?'}</div>
            <div class="clue-digit-slot ${cluePart2Solved ? 'unlocked' : ''}">${cluePart2Solved ? '1' : '?'}</div>
            <div class="clue-digit-slot ${cluePart2Solved ? 'unlocked' : ''}">${cluePart2Solved ? '7' : '?'}</div>
          </div>

          ${activeTab === 0 ? `
            <div class="mimo-card by-sebastian" style="padding:16px;text-align:left;margin-bottom:12px;">
              <div style="font-size:11px;color:var(--gold);font-weight:700;margin-bottom:4px;">💋 PISTA 1 DE 2 · PRIMEROS DOS DÍGITOS</div>
              <div class="serif" style="font-size:18px;margin-bottom:8px;">¿Qué día ocurrió nuestro primer beso?</div>
              <p style="font-size:12px;color:var(--ivory-soft);margin:0 0 12px;">
                Ese instante mágico en el que todo cambió y supimos que queríamos estar juntos...
              </p>
              <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
                <button type="button" class="btn-ghost" onclick="toast('Casi... piénsalo con el corazón 🥺', true)">Día 12</button>
                <button type="button" class="btn-ivory" onclick="solvePinClue(1, event)">Día 04 💋✨</button>
                <button type="button" class="btn-ghost" onclick="toast('Ese no fue, intenta de nuevo 💕', true)">Día 21</button>
                <button type="button" class="btn-ghost" onclick="toast('Mmm... recuerda ese primer beso 😘', true)">Día 09</button>
              </div>
            </div>
          ` : `
            <div class="mimo-card by-catalina" style="padding:16px;text-align:left;margin-bottom:12px;">
              <div style="font-size:11px;color:var(--gold);font-weight:700;margin-bottom:4px;">🌙 PISTA 2 DE 2 · ÚLTIMOS DOS DÍGITOS</div>
              <div class="serif" style="font-size:18px;margin-bottom:8px;">¿Qué día fue nuestra primera noche juntos?</div>
              <p style="font-size:12px;color:var(--ivory-soft);margin:0 0 12px;">
                Esa noche inolvidable donde el tiempo se detuvo para los dos...
              </p>
              <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
                <button type="button" class="btn-ghost" onclick="toast('Casi... un poquito más adelante 🌙', true)">Día 11</button>
                <button type="button" class="btn-ghost" onclick="toast('No fue ese día 🥺', true)">Día 25</button>
                <button type="button" class="btn-ivory" onclick="solvePinClue(2, event)">Día 17 🌙❤️‍🔥</button>
                <button type="button" class="btn-ghost" onclick="toast('Intenta otro número de la suerte ✨', true)">Día 08</button>
              </div>
            </div>
          `}

          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
            ${activeTab === 1
              ? `<button type="button" class="btn-ghost" style="padding:6px 12px;font-size:12px;" onclick="clueGameStep=0;openPinClueGameModal();">← Pista 1 (04)</button>`
              : `<button type="button" class="btn-ghost" style="padding:6px 12px;font-size:12px;" onclick="clueGameStep=1;openPinClueGameModal();">Ir a Pista 2 →</button>`
            }
            <button type="button" class="btn-ghost" style="padding:6px 14px;font-size:12px;" onclick="closeM()">Cerrar</button>
          </div>
        </div>
      </div>
    `;
  };

  renderClueModalContent();
};

window.solvePinClue = (part, ev) => {
  if (ev) spawnSparkles(ev.clientX || window.innerWidth / 2, ev.clientY || 260, ['💋', '🌙', '✨', '❤️']);
  playCuteChime();
  if (part === 1) {
    cluePart1Solved = true;
    clueGameStep = 1;
    toast('💋 ¡Exacto! El 04 fue nuestro primer beso · Primeros dígitos: 04');
    renderLockScreen();
    openPinClueGameModal();
  } else {
    cluePart2Solved = true;
    if (window.confetti) window.confetti({ particleCount: 95, spread: 70, origin: { y: 0.65 } });
    toast('🌙 ¡Sí! El 17 fue nuestra primera noche juntos · Clave completa: 0417 ❤️');
    closeM();
    renderLockScreen();
  }
};

// ============================================================================
// PANTALLA 2: SELECTOR "¿QUIÉN ESTÁ VIENDO LA APP?"
// ============================================================================
function renderProfileSelector() {
  const his = C?.data?.his || 'Sebastian';
  const her = C?.data?.her || 'Catalina';

  $('#root').innerHTML = `
    <div class="lock-screen">
      <div class="mimo-card" style="width:100%;max-width:440px;text-align:center;padding:32px 22px;">
        <div class="micro" style="margin-bottom:8px;">Diario Compartido</div>
        <h2 class="serif" style="font-size:28px;margin:0 0 8px;">¿Quién eres? 💕</h2>
        <p style="font-size:13px;color:var(--ivory-soft);margin:0 0 6px;">
          Elige tu perfil para entrar a nuestra historia
        </p>

        <div class="profile-choice">
          <div class="profile-card cat" onclick="selectProfile('catalina')">
            <div style="font-size:38px;margin-bottom:8px;">💙</div>
            <div class="serif" style="font-size:22px;font-weight:700;color:#bae6fd;">Miel</div>
            <div style="font-size:11px;color:#7dd3fc;margin-top:6px;">${esc(her)} · Recuerdos en Azul</div>
          </div>

          <div class="profile-card seb" onclick="selectProfile('sebastian')">
            <div style="font-size:38px;margin-bottom:8px;">🩷</div>
            <div class="serif" style="font-size:22px;font-weight:700;color:#fbcfe8;">${esc(his)}</div>
            <div style="font-size:11px;color:#f9a8d4;margin-top:6px;">Recuerdos en Rosa</div>
          </div>
        </div>
      </div>
    </div>
  `;
}

function renderCurrentAuthorizedView() {
  // Si aún no ha dicho que sí (is_girlfriend === false) y no ha terminado el recuento inicial, mostrar el viaje cronológico primero
  if (!C?.is_girlfriend && !introRecapCompleted) {
    renderFirstTimeChronologicalRecap();
  } else {
    renderMain();
  }
}

window.selectProfile = (who) => {
  currentUser = who;
  playMusicNow(); // este toque es el gesto del usuario que permite el audio

  // Miel, antes de haber dicho que sí: directo al recorrido de fotos en orden y a la gran pregunta
  if (who === 'catalina' && !C?.is_girlfriend) {
    unlocked = false;
    introRecapCompleted = false;
    introRecapStep = 0;
    noAttempts = 0;
    renderFirstTimeChronologicalRecap();
    return;
  }

  // Ya es "nuestro diario": se entra con la clave (mini-juego de pistas) una vez por sesión
  if (!C?.is_girlfriend) introRecapCompleted = true; // Sebastian entra al diario (puede previsualizar el recuento desde el encabezado)
  if (pinOk) {
    unlocked = true;
    renderCurrentAuthorizedView();
  } else {
    unlocked = false;
    renderLockScreen();
  }
};

// ============================================================================
// PANTALLA 2.5: RECUENTO CRONOLÓGICO INICIAL + GRAN PREGUNTA (ANTES DE SER NOVIOS)
// ============================================================================
function renderFirstTimeChronologicalRecap() {
  const cfgData = C?.data || {};
  const his = cfgData.his || 'Sebastian';
  const her = cfgData.her || 'Catalina';
  const orderedPhotos = sortByDateAsc('recuerdos', state.recuerdos);
  state.recuerdos = orderedPhotos;
  const totalSlides = orderedPhotos.length + 1; // +1 para la gran pregunta final
  const safeStep = Math.max(0, Math.min(totalSlides - 1, introRecapStep));
  introRecapStep = safeStep;
  const isFinalQuestionSlide = safeStep === orderedPhotos.length;

  const noMsgs = [
    '¿Segura? 🥺',
    'Piénsalo bien 😭',
    'Ese botón está roto 🛠️',
    "Error 404: la opción 'No' no existe 🚫",
    '¡No te hagas la difícil! 😜',
    "Mira qué bonito brilla el botón de 'Sí' 👉❤️",
    'Ya casi dices que sí... 👀✨'
  ];
  const currentNoMsg = noAttempts > 0 ? noMsgs[(noAttempts - 1) % noMsgs.length] : '';
  const yesScale = Math.min(1.45, 1 + noAttempts * 0.07);

  let slideHtml = '';
  if (!isFinalQuestionSlide) {
    const item = orderedPhotos[safeStep];
    const meta = getItemMeta('recuerdos', item);
    const imgUrl = item.url || item.image_url || '';
    const cap = meta.caption || item.title || 'Un momento inolvidable juntos ❤️';
    const dt = fmtDate(meta.memory_date || item.created_at, meta.memory_time);
    const matchedPlace = getPlaceMatchingDate(meta.memory_date || item.created_at);

    slideHtml = `
      <div class="micro" style="margin-bottom:4px;">Capítulo ${safeStep + 1} de ${orderedPhotos.length} · Nuestra Historia</div>
      <div style="font-size:12px;color:var(--gold);font-weight:700;">
        📅 ${dt} ${matchedPlace.place ? `· 📍 ${esc(matchedPlace.place.title)}` : ''}
      </div>
      ${imgUrl ? `<img src="${esc(imgUrl)}" class="story-recap-img" alt="Recuerdo ${safeStep + 1}" />` : ''}
      <p class="serif italic" style="font-size:18px;line-height:1.55;color:var(--ivory);margin:10px 0 18px;">
        “${esc(cap)}”
      </p>
      <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;">
        ${safeStep > 0
          ? `<button type="button" class="btn-ghost" onclick="introRecapStep--;renderFirstTimeChronologicalRecap();">← Anterior</button>`
          : (currentUser !== 'catalina'
              ? `<button type="button" class="btn-ghost" style="font-size:11px;padding:8px 12px;" onclick="introRecapCompleted=true;renderMain();">Vista previa</button>`
              : `<span></span>`)
        }
        <button type="button" class="btn-ivory" onclick="spawnSparkles(event.clientX, event.clientY, ['❤️','✨']);introRecapStep++;renderFirstTimeChronologicalRecap();">
          ${safeStep === orderedPhotos.length - 1 ? 'Llegar al momento final ✨ →' : 'Siguiente recuerdo →'}
        </button>
      </div>
    `;
  } else {
    slideHtml = `
      <div class="micro" style="margin-bottom:6px;">Después de cada momento juntos...</div>
      <div style="font-size:38px;margin:8px 0;">💍❤️✨</div>
      <h2 class="serif" style="font-size:30px;line-height:1.2;margin:0 0 10px;">
        ${esc(cfgData.question || '¿Quieres ser mi novia?')}
      </h2>
      <p style="font-size:13px;color:var(--ivory-soft);margin:0 0 10px;line-height:1.5;">
        Desde el instante en que digas que sí, comenzará nuestro contador oficial de novios 💕
      </p>
      <p id="no-msg-box" style="min-height:24px;font-size:15px;font-weight:700;color:var(--gold);margin:6px 0 12px;">
        ${esc(currentNoMsg)}
      </p>
      <div id="question-arena" class="question-arena">
        <div style="display:flex;align-items:center;justify-content:center;gap:14px;flex-wrap:wrap;">
          <button id="btn-yes" class="btn-ivory" style="transform:scale(${yesScale});font-size:17px;padding:15px 30px;" onclick="acceptProposal()">
            ${esc(cfgData.yesText || 'Sí, acepto ❤️')}
          </button>
          <button id="btn-no" class="btn-ghost btn-no-evasive">
            No
          </button>
        </div>
      </div>
      <div style="margin-top:12px;display:flex;justify-content:space-between;align-items:center;">
        ${orderedPhotos.length > 0
          ? `<button type="button" class="btn-ghost" style="font-size:11px;padding:6px 12px;" onclick="introRecapStep=0;renderFirstTimeChronologicalRecap();">↺ Ver recuento otra vez</button>`
          : `<span></span>`
        }
        ${currentUser !== 'catalina'
          ? `<button type="button" class="btn-ghost" style="font-size:11px;padding:6px 12px;" onclick="introRecapCompleted=true;renderMain();">Entrar sin iniciar conteo 👀</button>`
          : `<span></span>`}
      </div>
    `;
  }

  $('#root').innerHTML = `
    <div class="wrap" style="padding-top:18px;">
      ${cfgData.songUrl ? `
        <div class="vinyl-bar">
          <div id="vinyl-disc" class="vinyl-disc ${isPlaying ? 'spin' : ''}" onclick="toggleMusic()">
            <span style="font-size:14px;">♪</span>
          </div>
          <div style="flex:1;min-width:0;">
            <div style="display:flex;justify-content:space-between;align-items:center;">
              <span style="font-size:13px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">
                ♪ ${esc(cfgData.songTitle || 'Nuestra canción')}
              </span>
              <button id="vinyl-btn" class="btn-ivory" style="padding:5px 12px;font-size:11px;" onclick="toggleMusic()">
                ${isPlaying ? '❚❚' : '▶'}
              </button>
            </div>
            <div class="vinyl-progress" onclick="seekMusic(event)">
              <div id="vinyl-fill" class="vinyl-progress-fill"></div>
            </div>
          </div>
        </div>
      ` : ''}

      <div class="mimo-card" style="text-align:center;padding:24px 18px;">
        <h1 class="serif" style="font-size:26px;margin:0 0 12px;">
          ${esc(his)} <span class="italic" style="color:var(--gold);">&amp;</span> ${esc(her)}
        </h1>

        <!-- Barra de progreso tipo historias -->
        <div style="display:flex;gap:4px;margin-bottom:16px;">
          ${Array.from({ length: totalSlides }, (_, i) => `
            <div style="flex:1;height:4px;border-radius:99px;background:${i <= safeStep ? 'var(--gold)' : 'rgba(253,246,238,0.2)'};cursor:pointer;"
              onclick="introRecapStep=${i};renderFirstTimeChronologicalRecap();"></div>
          `).join('')}
        </div>

        ${slideHtml}
      </div>
    </div>
  `;

  if (isFinalQuestionSlide) {
    bindEvasiveNoButton();
  }
}

// ---------- Campanita Cute con Web Audio API ----------
window.playCuteChime = () => {
  if (!chimeEnabled) return;
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const notes = [659.25, 830.61, 987.77, 1318.51];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, ctx.currentTime + i * 0.09);
      gain.gain.setValueAtTime(0.001, ctx.currentTime + i * 0.09);
      gain.gain.exponentialRampToValueAtTime(0.11, ctx.currentTime + i * 0.09 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + i * 0.09 + 0.42);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(ctx.currentTime + i * 0.09);
      osc.stop(ctx.currentTime + i * 0.09 + 0.45);
    });
  } catch (e) {
    console.warn('Chime:', e);
  }
};

window.toggleChime = () => {
  chimeEnabled = !chimeEnabled;
  put('mimo_chime', chimeEnabled);
  if (chimeEnabled) {
    playCuteChime();
    toast('🔔 Campanita activada para nuevos latidos y notas');
  } else {
    toast('🔕 Campanita silenciada');
  }
  renderMain();
};

window.markBeatsAsSeen = () => {
  const beats = C?.data?.heartbeats || [];
  const theirBeats = beats.filter(b => b.from !== currentUser);
  if (theirBeats.length) {
    lastSeenBeatId = theirBeats[theirBeats.length - 1].id || '';
    put('mimo_last_seen_beat', lastSeenBeatId);
    renderMain();
  }
};

window.openBeatsHistoryModal = () => {
  markBeatsAsSeen();
  const his = C?.data?.his || 'Sebastian';
  const her = C?.data?.her || 'Catalina';
  const beats = C?.data?.heartbeats || [];

  $('#modal').innerHTML = `
    <div class="modal-backdrop" onclick="if(event.target===this)closeM()">
      <div class="modal-box">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
          <span class="micro">Bandeja de Latidos 💌</span>
          <button type="button" class="btn-ghost" style="padding:4px 10px;font-size:11px;" onclick="toggleChime()">
            ${chimeEnabled ? '🔔 Sonido ON' : '🔕 Sonido OFF'}
          </button>
        </div>
        <h3 class="serif" style="font-size:23px;margin:0 0 12px;">Nuestros “Te extraño”</h3>

        <div class="beat-history-list" id="beat-history-scroll">
          ${beats.length === 0 ? `
            <p style="font-size:13px;color:var(--ivory-soft);text-align:center;padding:18px 0;">
              Aún no hay latidos registrados. ¡Envía el primero abajo! 💌
            </p>
          ` : beats.map(b => {
            const isMine = b.from === currentUser;
            const isCatSender = b.from === 'catalina';
            const senderLabel = isCatSender ? her : his;
            return `
              <div class="beat-bubble ${isMine ? 'mine' : `theirs ${isCatSender ? 'by-catalina' : 'by-sebastian'}`}">
                <div style="font-size:10px;color:var(--gold);font-weight:700;margin-bottom:2px;">
                  ${isCatSender ? '💙' : '🩷'} ${esc(senderLabel)} · ${fmtTime(b.at)}
                </div>
                <div>${esc(b.message)}</div>
              </div>
            `;
          }).join('')}
        </div>

        <form style="margin-top:12px;" onsubmit="event.preventDefault(); const v=$('#inbox-beat-inp').value.trim(); if(v){ sendQuickBeat(v); }">
          <div style="display:flex;gap:8px;">
            <input id="inbox-beat-inp" class="inp" style="margin-bottom:0;" placeholder="Escribe una respuesta rápida..." required />
            <button type="submit" class="btn-ivory" style="padding:10px 16px;white-space:nowrap;">Enviar 💌</button>
          </div>
        </form>
        <div style="text-align:right;margin-top:10px;">
          <button type="button" class="btn-ghost" style="padding:6px 14px;font-size:12px;" onclick="closeM()">Cerrar</button>
        </div>
      </div>
    </div>
  `;

  setTimeout(() => {
    const sc = $('#beat-history-scroll');
    if (sc) sc.scrollTop = sc.scrollHeight;
  }, 30);
};

window.reactToCarta = async (cartaId, emoji, ev) => {
  if (ev) {
    ev.stopPropagation();
    spawnSparkles(ev.clientX || window.innerWidth / 2, ev.clientY || 300, [emoji, '✨', '💌']);
  }
  const item = state.cartas.find(c => String(c.id) === String(cartaId));
  if (!item) return;
  const meta = getItemMeta('cartas', item);
  const reactions = { ...(meta.reactions || {}) };
  reactions[emoji] = (reactions[emoji] || 0) + 1;
  await saveItemMeta('cartas', item.id, { reactions });
  renderMain();
};

// ---------- Efectos Cute: Destellos al tocar, Reacciones y Estado de Ánimo ----------
window.spawnSparkles = (x, y, symbols = ['✨', '🩷', '🌸']) => {
  for (let i = 0; i < 4; i++) {
    const sp = document.createElement('span');
    sp.className = 'sparkle-particle';
    sp.textContent = symbols[i % symbols.length];
    const dx = ((Math.random() - 0.5) * 64).toFixed(0) + 'px';
    sp.style.left = (x + (Math.random() - 0.5) * 24) + 'px';
    sp.style.top = (y + (Math.random() - 0.5) * 18) + 'px';
    sp.style.setProperty('--dx', dx);
    document.body.appendChild(sp);
    setTimeout(() => sp.remove(), 880);
  }
};

window.setMyMood = async (moodLabel, ev) => {
  if (ev) spawnSparkles(ev.clientX || window.innerWidth / 2, ev.clientY || 180, ['🌸', '✨', '💕']);
  const who = currentUser || 'sebastian';
  try {
    const curData = (C && C.data) ? { ...C.data } : {};
    const moods = { ...(curData.moods || {}) };
    moods[who] = { label: moodLabel, at: new Date().toISOString() };
    curData.moods = moods;
    await DB.setCfg({ data: curData });
    toast(`Tu estado ahora es: ${moodLabel}`);
    renderMain();
  } catch (e) {
    toast(e.message, true);
  }
};

window.reactToPhoto = async (idx, emoji, ev) => {
  if (ev) {
    ev.stopPropagation();
    spawnSparkles(ev.clientX || window.innerWidth / 2, ev.clientY || 300, [emoji, '✨', '🩷']);
  }
  const item = state.recuerdos[idx];
  if (!item || !item.id) return;
  const meta = getItemMeta('recuerdos', item);
  const reactions = { ...(meta.reactions || {}) };
  reactions[emoji] = (reactions[emoji] || 0) + 1;
  await saveItemMeta('recuerdos', item.id, { reactions });
  if (activeLightboxIdx === idx) openLightbox(idx);
  else renderMain();
};

window.handlePhotoTap = (idx, ev) => {
  const now = Date.now();
  const wrap = ev?.currentTarget;
  if (now - lastTapTime < 310) {
    lastTapTime = 0;
    if (wrap) {
      const h = document.createElement('div');
      h.className = 'double-tap-heart';
      h.textContent = '❤️';
      wrap.appendChild(h);
      setTimeout(() => h.remove(), 880);
    }
    reactToPhoto(idx, '❤️', ev);
  } else {
    lastTapTime = now;
    setTimeout(() => {
      if (lastTapTime === now) {
        lastTapTime = 0;
        openLightbox(idx);
      }
    }, 315);
  }
};

window.setGalleryViewMode = (mode) => {
  galleryViewMode = mode;
  renderMain();
};

window.scrollPhotoCarousel = (dir) => {
  const track = $('#photo-carousel-track');
  if (!track) return;
  const cards = [...track.querySelectorAll('.polaroid-card')];
  if (!cards.length) return;
  const nextIdx = Math.max(0, Math.min(cards.length - 1, activePhotoSlide + dir));
  activePhotoSlide = nextIdx;
  cards[nextIdx].scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
  updateCarouselIndicators();
};

window.goToPhotoSlide = (idx) => {
  const track = $('#photo-carousel-track');
  if (!track) return;
  const cards = [...track.querySelectorAll('.polaroid-card')];
  if (!cards[idx]) return;
  activePhotoSlide = idx;
  cards[idx].scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
  updateCarouselIndicators();
};

function updateCarouselIndicators() {
  const track = $('#photo-carousel-track');
  if (!track) return;
  const cards = [...track.querySelectorAll('.polaroid-card')];
  cards.forEach((c, i) => c.classList.toggle('is-active', i === activePhotoSlide));
  $$('.carousel-dot').forEach((d, i) => d.classList.toggle('active', i === activePhotoSlide));
  const counter = $('#carousel-counter-lbl');
  if (counter && cards.length) counter.textContent = `${activePhotoSlide + 1} / ${cards.length}`;
}

function initPhotoCarousel() {
  const track = $('#photo-carousel-track');
  if (!track) return;
  const cards = [...track.querySelectorAll('.polaroid-card')];
  if (!cards.length) return;
  if (activePhotoSlide >= cards.length) activePhotoSlide = cards.length - 1;
  updateCarouselIndicators();

  let scrollTimer = null;
  track.addEventListener('scroll', () => {
    clearTimeout(scrollTimer);
    scrollTimer = setTimeout(() => {
      const center = track.scrollLeft + track.offsetWidth / 2;
      let closest = 0;
      let minDist = Infinity;
      cards.forEach((card, idx) => {
        const cardCenter = card.offsetLeft + card.offsetWidth / 2;
        const dist = Math.abs(center - cardCenter);
        if (dist < minDist) {
          minDist = dist;
          closest = idx;
        }
      });
      if (closest !== activePhotoSlide) {
        activePhotoSlide = closest;
        updateCarouselIndicators();
      }
    }, 60);
  }, { passive: true });
}

// ---------- Renderizado del Mapa Principal Interactivo ----------
function createPinIcon(isCat) {
  if (!window.L) return null;
  return window.L.divIcon({
    className: '',
    html: `<div class="pin-marker ${isCat ? 'catalina' : 'sebastian'}"><span>${isCat ? '💙' : '🩷'}</span></div>`,
    iconSize: [34, 34],
    iconAnchor: [17, 34],
    popupAnchor: [0, -34]
  });
}

function initMainMap() {
  const el = $('#main-love-map');
  if (!el || !window.L) return;
  if (mainMap) {
    try { mainMap.remove(); } catch {}
    mainMap = null;
  }

  const his = C?.data?.his || 'Sebastian';
  const her = C?.data?.her || 'Catalina';

  mainMap = window.L.map(el, { zoomControl: true }).setView([4.6533, -74.0836], 11);
  attachFreeTileLayer(mainMap);

  const bounds = [];
  const orderedLugares = sortByDateAsc('lugares', state.lugares);
  state.lugares = orderedLugares;

  const orderedRecuerdos = sortByDateAsc('recuerdos', state.recuerdos);
  state.recuerdos = orderedRecuerdos;

  orderedLugares.forEach((l, idx) => {
    const meta = getItemMeta('lugares', l);
    const lat = parseFloat(meta.lat);
    const lng = parseFloat(meta.lng);
    if (!isNaN(lat) && !isNaN(lng)) {
      const isCatItem = meta.created_by === 'catalina';
      const marker = window.L.marker([lat, lng], { icon: createPinIcon(isCatItem) }).addTo(mainMap);
      const msgText = meta.click_message || meta.description || l.description || '';
      const rawDate = meta.memory_date || l.created_at;
      const dateStr = fmtDate(rawDate, meta.memory_time);
      const matchedPhotos = getPhotosMatchingDate(rawDate);

      const thumbsHtml = matchedPhotos.length > 0 ? `
        <div style="display:flex;gap:5px;overflow-x:auto;margin:7px 0 6px;padding-bottom:2px;">
          ${matchedPhotos.map(p => {
            const pUrl = p.url || p.image_url || '';
            const pIdx = orderedRecuerdos.indexOf(p);
            return pUrl ? `<img src="${esc(pUrl)}" onclick="openLightbox(${pIdx})" style="width:68px;height:68px;object-fit:cover;border-radius:8px;border:1.5px solid #e5b567;flex-shrink:0;cursor:pointer;" title="Tocar para ampliar foto" />` : '';
          }).join('')}
        </div>
      ` : '';

      marker.bindPopup(`
        <div style="min-width:200px;max-width:255px;">
          <div style="font-size:10px;text-transform:uppercase;letter-spacing:0.12em;color:#e5b567;font-weight:700;">
            ${isCatItem ? `💙 ${esc(her)}` : `🩷 ${esc(his)}`} · ${dateStr}
          </div>
          <div style="font-family:'Playfair Display',serif;font-size:16px;font-weight:700;margin:3px 0 4px;">
            📍 ${esc(l.title)}
          </div>
          ${thumbsHtml}
          ${meta.description ? `<div style="font-size:12px;opacity:0.9;margin-bottom:6px;line-height:1.4;">${esc(meta.description)}</div>` : ''}
          ${msgText ? `<div style="background:rgba(229,181,103,0.18);border-left:2px solid #e5b567;padding:6px 8px;border-radius:6px;font-size:12px;font-style:italic;">“${esc(msgText)}”</div>` : ''}
        </div>
      `);
      marker.on('click', () => {
        selectedPlaceIdx = idx;
        renderSelectedPlaceCard();
      });
      bounds.push([lat, lng]);
    }
  });

  orderedRecuerdos.forEach((r, rIdx) => {
    const meta = getItemMeta('recuerdos', r);
    const lat = parseFloat(meta.lat);
    const lng = parseFloat(meta.lng);
    if (isNaN(lat) || isNaN(lng)) return;
    const rDate = normalizeDateOnly(meta.memory_date || r.created_at);
    const alreadyCovered = orderedLugares.some(l => {
      const lm = getItemMeta('lugares', l);
      const sameDate = rDate && normalizeDateOnly(lm.memory_date || l.created_at) === rDate;
      const nearCoords = Math.abs(parseFloat(lm.lat) - lat) < 0.00025 && Math.abs(parseFloat(lm.lng) - lng) < 0.00025;
      return sameDate || nearCoords;
    });
    if (alreadyCovered) return;

    const isCatItem = meta.created_by === 'catalina';
    const imgUrl = r.url || r.image_url || '';
    const cap = meta.caption || r.title || 'Recuerdo';
    const dateStr = fmtDate(meta.memory_date || r.created_at, meta.memory_time);
    const pMarker = window.L.marker([lat, lng], { icon: createPinIcon(isCatItem) }).addTo(mainMap);
    pMarker.bindPopup(`
      <div style="min-width:190px;max-width:240px;">
        <div style="font-size:10px;text-transform:uppercase;letter-spacing:0.12em;color:#e5b567;font-weight:700;">
          📸 ${isCatItem ? `💙 ${esc(her)}` : `🩷 ${esc(his)}`} · ${dateStr}
        </div>
        ${imgUrl ? `<img src="${esc(imgUrl)}" onclick="openLightbox(${rIdx})" style="width:100%;max-height:130px;object-fit:contain;background:#140305;border-radius:10px;margin:6px 0;cursor:pointer;" />` : ''}
        <div style="font-size:12px;line-height:1.45;">${esc(cap)}</div>
      </div>
    `);
    bounds.push([lat, lng]);
  });

  if (bounds.length === 1) {
    mainMap.setView(bounds[0], 15);
  } else if (bounds.length > 1) {
    mainMap.fitBounds(bounds, { padding: [36, 36] });
  }
}

function renderSelectedPlaceCard() {
  const box = $('#selected-place-card');
  if (!box) return;
  if (selectedPlaceIdx === null || !state.lugares[selectedPlaceIdx]) {
    box.innerHTML = '';
    return;
  }
  const l = state.lugares[selectedPlaceIdx];
  const meta = getItemMeta('lugares', l);
  const isCatItem = meta.created_by === 'catalina';
  const his = C?.data?.his || 'Sebastian';
  const her = C?.data?.her || 'Catalina';
  const hasCoords = !isNaN(parseFloat(meta.lat)) && !isNaN(parseFloat(meta.lng));
  const mapsLink = meta.maps_url || (hasCoords
    ? `https://www.google.com/maps?q=${meta.lat},${meta.lng}`
    : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(l.title || '')}`);

  const rawDate = meta.memory_date || l.created_at;
  const matchedPhotos = getPhotosMatchingDate(rawDate);
  const linkedThumbsHtml = matchedPhotos.length > 0 ? `
    <div style="margin:8px 0 10px;">
      <div style="font-size:10px;text-transform:uppercase;letter-spacing:0.12em;color:var(--gold);font-weight:700;margin-bottom:6px;">
        📸 Fotos de este día (${matchedPhotos.length}) · Toca para ampliar
      </div>
      <div style="display:flex;gap:8px;overflow-x:auto;padding-bottom:4px;">
        ${matchedPhotos.map(p => {
          const pUrl = p.url || p.image_url || '';
          const pIdx = state.recuerdos.indexOf(p);
          return pUrl ? `
            <img src="${esc(pUrl)}" onclick="openLightbox(${pIdx})"
              style="width:84px;height:84px;object-fit:cover;border-radius:12px;border:1.5px solid rgba(229,181,103,0.65);flex-shrink:0;cursor:pointer;box-shadow:0 4px 12px rgba(0,0,0,0.35);" />
          ` : '';
        }).join('')}
      </div>
    </div>
  ` : '';

  box.innerHTML = `
    <div class="place-reveal-box ${isCatItem ? 'by-catalina' : 'by-sebastian'}">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:6px;">
        <span style="font-size:11px;color:var(--gold);font-weight:700;">📅 ${fmtDate(rawDate, meta.memory_time)}</span>
        <span class="author-badge ${isCatItem ? 'catalina' : 'sebastian'}">${isCatItem ? `💙 ${esc(her)}` : `🩷 ${esc(his)}`}</span>
      </div>
      <h3 class="serif" style="font-size:20px;margin:0 0 6px;">📍 ${esc(l.title)}</h3>
      ${linkedThumbsHtml}
      ${meta.description ? `<p style="margin:0 0 10px;font-size:13px;line-height:1.5;color:var(--ivory);"><strong>Lo que sucedió:</strong> ${esc(meta.description)}</p>` : ''}
      ${meta.click_message ? `
        <div style="background:rgba(253,246,238,0.1);border-radius:12px;padding:10px 12px;margin-bottom:10px;border-left:3px solid var(--gold);">
          <div style="font-size:10px;text-transform:uppercase;letter-spacing:0.12em;color:var(--gold);font-weight:700;margin-bottom:3px;">💌 Mensaje especial de este lugar</div>
          <div class="serif italic" style="font-size:15px;color:var(--ivory);">“${esc(meta.click_message)}”</div>
        </div>
      ` : ''}
      <div style="display:flex;justify-content:space-between;align-items:center;">
        <button class="btn-ghost" style="padding:5px 11px;font-size:11px;" onclick="selectedPlaceIdx=null;renderSelectedPlaceCard();">Cerrar detalle</button>
        <a href="${esc(mapsLink)}" target="_blank" rel="noopener" class="btn-ivory" style="padding:6px 13px;font-size:11px;text-decoration:none;">Abrir en Maps ↗</a>
      </div>
    </div>
  `;
}

window.focusPlaceOnMap = (idx) => {
  selectedPlaceIdx = idx;
  renderSelectedPlaceCard();
  const l = state.lugares[idx];
  if (!l) return;
  const meta = getItemMeta('lugares', l);
  const lat = parseFloat(meta.lat);
  const lng = parseFloat(meta.lng);
  if (mainMap && !isNaN(lat) && !isNaN(lng)) {
    mainMap.flyTo([lat, lng], 16, { duration: 1.1 });
    $('#main-love-map')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
};

window.jumpToPhotoCoords = (idx) => {
  const item = state.recuerdos[idx];
  if (!item) return;
  const meta = getItemMeta('recuerdos', item);
  let numLat = parseFloat(meta.lat);
  let numLng = parseFloat(meta.lng);
  const label = meta.caption || item.title || 'Recuerdo especial';
  const imgUrl = item.url || item.image_url || '';
  const dateStr = fmtDate(meta.memory_date || item.created_at, meta.memory_time);

  const matchedPlace = getPlaceMatchingDate(meta.memory_date || item.created_at);
  if (matchedPlace.place) {
    const lm = getItemMeta('lugares', matchedPlace.place);
    const pLat = parseFloat(lm.lat);
    const pLng = parseFloat(lm.lng);
    if (!isNaN(pLat) && !isNaN(pLng)) {
      numLat = pLat;
      numLng = pLng;
    }
    selectedPlaceIdx = matchedPlace.idx;
    renderSelectedPlaceCard();
  }

  if (mainMap && !isNaN(numLat) && !isNaN(numLng)) {
    $('#main-love-map')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    mainMap.flyTo([numLat, numLng], 16, { duration: 1.1 });
    setTimeout(() => {
      window.L.popup()
        .setLatLng([numLat, numLng])
        .setContent(`
          <div style="min-width:190px;max-width:240px;">
            <div style="font-size:10px;color:#e5b567;font-weight:700;">📸 ${dateStr}</div>
            ${imgUrl ? `<img src="${esc(imgUrl)}" style="width:100%;max-height:130px;object-fit:contain;background:#140305;border-radius:10px;margin:6px 0;" />` : ''}
            <div style="font-size:13px;font-weight:700;">${esc(label)}</div>
            <div style="font-size:11px;color:#e5b567;margin-top:3px;">📍 ${numLat.toFixed(5)}, ${numLng.toFixed(5)}</div>
          </div>
        `)
        .openOn(mainMap);
    }, 350);
  } else {
    openAssignPhotoLocationModal(idx);
  }
};

window.openAssignPhotoLocationModal = (idx) => {
  const item = state.recuerdos[idx];
  if (!item) return;
  const meta = getItemMeta('recuerdos', item);
  const isCat = currentUser === 'catalina';
  let pickedLat = 4.6533;
  let pickedLng = -74.0836;
  let pinMarker = null;

  $('#modal').innerHTML = `
    <div class="modal-backdrop" onclick="if(event.target===this)closeM()">
      <div class="modal-box">
        <div class="micro">Ubicar Recuerdo en el Mapa 📍</div>
        <h3 class="serif" style="font-size:22px;margin:4px 0 8px;">¿Dónde tomamos esta foto?</h3>
        <p style="font-size:12px;color:var(--ivory-soft);margin:0 0 8px;">
          Esta foto no tenía GPS guardado. Toca el mapa para marcar el sitio exacto y vincularlo para siempre.
        </p>
        <div id="assign-photo-map" class="picker-map-box"></div>
        <div id="assign-coords-lbl" style="font-size:11px;color:var(--gold);margin-bottom:10px;">📍 ${pickedLat}, ${pickedLng}</div>
        <div style="display:flex;gap:8px;justify-content:flex-end;">
          <button type="button" class="btn-ghost" onclick="closeM()">Cancelar</button>
          <button type="button" id="btn-save-photo-gps" class="btn-ivory">Guardar ubicación 📍</button>
        </div>
      </div>
    </div>
  `;

  setTimeout(() => {
    const el = $('#assign-photo-map');
    if (el && window.L) {
      pickerMap = window.L.map(el).setView([pickedLat, pickedLng], 13);
      attachFreeTileLayer(pickerMap);
      const setPin = (lat, lng) => {
        pickedLat = Number(lat.toFixed(6));
        pickedLng = Number(lng.toFixed(6));
        const lbl = $('#assign-coords-lbl');
        if (lbl) lbl.textContent = `📍 ${pickedLat}, ${pickedLng}`;
        if (pinMarker) pinMarker.setLatLng([pickedLat, pickedLng]);
        else pinMarker = window.L.marker([pickedLat, pickedLng], { icon: createPinIcon(isCat) }).addTo(pickerMap);
      };
      setPin(pickedLat, pickedLng);
      pickerMap.on('click', (e) => setPin(e.latlng.lat, e.latlng.lng));
    }
  }, 50);

  $('#btn-save-photo-gps').onclick = async () => {
    const btn = $('#btn-save-photo-gps');
    btn.disabled = true;
    btn.textContent = 'Guardando...';
    try {
      await saveItemMeta('recuerdos', item.id, { lat: pickedLat, lng: pickedLng });
      await DB.add('lugares', {
        title: (meta.caption || item.title || 'Recuerdo especial').slice(0, 48),
        description: meta.caption || item.title || '',
        maps_url: `https://www.google.com/maps?q=${pickedLat},${pickedLng}`,
        lat: pickedLat,
        lng: pickedLng,
        click_message: meta.caption || item.title || 'Momento especial ❤️',
        memory_date: meta.memory_date || new Date().toISOString().slice(0, 10),
        memory_time: meta.memory_time || '',
        created_by: meta.created_by || currentUser || 'sebastian'
      });
      state.recuerdos = await DB.list('recuerdos');
      state.lugares = await DB.list('lugares');
      closeM();
      renderMain();
      setTimeout(() => jumpToPhotoCoords(idx), 250);
      toast('¡Ubicación vinculada al recuerdo y al mapa! 📍✨');
    } catch (err) {
      btn.disabled = false;
      btn.textContent = 'Guardar ubicación 📍';
      toast(err.message, true);
    }
  };
};

// ============================================================================
// PANTALLA 3: EXPERIENCIA PRINCIPAL MIMO GIFT + DIARIO DE AMOR
// ============================================================================
function renderMain() {
  const cfgData = C?.data || {};
  const his = cfgData.his || 'Sebastian';
  const her = cfgData.her || 'Catalina';
  const isOfficial = Boolean(C?.is_girlfriend);
  const counterStart = isOfficial ? C?.official_date : null;
  const counterLabel = isOfficial ? 'Juntos oficialmente desde hace' : 'Esperando tu “Sí” para iniciar nuestro reloj 💕';
  const reasons = (cfgData.loveReasons && cfgData.loveReasons.length) ? cfgData.loveReasons : defaultDraft.loveReasons;
  const activeReason = reasons[loveIdx % reasons.length];

  const isCat = currentUser === 'catalina';
  const partnerName = isCat ? his : her;

  const beats = cfgData.heartbeats || [];
  const lastReceived = [...beats].reverse().find(b => b.from !== currentUser);

  const isStandalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
  const notifGranted = ('Notification' in window) && Notification.permission === 'granted';

  const noMsgs = [
    '¿Segura? 🥺',
    'Piénsalo bien 😭',
    'Ese botón está roto 🛠️',
    "Error 404: la opción 'No' no existe 🚫",
    '¡No te hagas la difícil! 😜',
    "Mira qué bonito brilla el botón de 'Sí' 👉❤️",
    'Ya casi dices que sí... 👀✨'
  ];
  const currentNoMsg = noAttempts > 0 ? noMsgs[(noAttempts - 1) % noMsgs.length] : '';
  const yesScale = Math.min(1.45, 1 + noAttempts * 0.07);

  $('#root').innerHTML = `
    <div class="wrap">
      <!-- Barra superior con perfil activo, campanita y bandeja de latidos -->
      <div class="top-bar">
        <button class="user-pill ${isCat ? 'catalina' : 'sebastian'}" onclick="renderProfileSelector()" title="Cambiar perfil">
          ${isCat ? `💙 ${esc(her)}` : `🩷 ${esc(his)}`} ▾
        </button>
        <div style="display:flex;gap:6px;align-items:center;">
          <button class="btn-gold" style="padding:6px 11px;font-size:11px;" onclick="openPointsModal()" title="Ver y asignar puntos">
            ⭐ ${getLovePointsState().balance.toLocaleString('es-CO')} pts
          </button>
          <button class="btn-ghost" style="padding:6px 9px;font-size:12px;" onclick="toggleChime()" title="Sonido de notificaciones">
            ${chimeEnabled ? '🔔' : '🔕'}
          </button>
          ${!notifGranted ? `<button class="btn-ghost" style="padding:6px 10px;font-size:11px;" onclick="requestPushPermission()">Activar avisos</button>` : ''}
          <button class="btn-ghost" style="padding:6px 11px;font-size:11px;" onclick="openBeatsHistoryModal()">
            💌 Latidos ${lastReceived && lastReceived.id !== lastSeenBeatId ? `<span class="beat-badge-count">1</span>` : (beats.length ? `<span style="color:var(--gold);">(${beats.length})</span>` : '')}
          </button>
        </div>
      </div>

      ${!isStandalone ? `
        <div class="mimo-card" style="padding:12px 16px;font-size:12px;display:flex;align-items:center;justify-content:space-between;gap:10px;border-color:rgba(229,181,103,0.4);">
          <span>📲 En Safari toca <b>Compartir (⬆️) → "Agregar a inicio"</b> para fijarla como app nativa.</span>
        </div>
      ` : ''}

      ${lastReceived ? `
        <div class="mimo-card reveal ${lastReceived.from === 'catalina' ? 'by-catalina' : 'by-sebastian'}" style="padding:14px 18px;">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;">
            <div>
              <div class="micro" style="font-size:10px;">
                💌 Latido recibido de ${esc(partnerName)} ${lastReceived.id !== lastSeenBeatId ? '· ✨ NUEVO' : ''}
              </div>
              <div style="font-size:14px;font-weight:600;margin-top:3px;">“${esc(lastReceived.message)}”</div>
              <div style="font-size:11px;color:var(--ivory-soft);margin-top:2px;">${fmtTime(lastReceived.at)}</div>
            </div>
            <div style="display:flex;flex-direction:column;gap:6px;flex-shrink:0;">
              <button class="btn-ivory" style="padding:7px 13px;font-size:12px;" onclick="markBeatsAsSeen();sendQuickBeat('¡Yo también te extraño muchísimo! 🥺❤️')">Responder</button>
              <button class="btn-ghost" style="padding:4px 10px;font-size:10px;" onclick="openBeatsHistoryModal()">Ver todos (${beats.length})</button>
            </div>
          </div>
        </div>
      ` : ''}

      <div class="print-only-header">📖 Nuestro Diario de Amor · ${esc(his)} &amp; ${esc(her)}</div>

      <!-- Cabecera y Contador en vivo Mimo Gift -->
      <header id="sec-print-cover" class="reveal" style="text-align:center;padding:12px 6px 20px;">
        <div class="micro" style="margin-bottom:8px;">Nuestra Historia</div>
        <h1 class="serif" style="font-size:38px;line-height:1.15;margin:0 0 12px;font-weight:700;">
          ${esc(his)} <span class="italic" style="color:var(--gold);font-weight:400;">&amp;</span> ${esc(her)}
        </h1>
        <p class="serif italic" style="font-size:17px;color:var(--ivory-soft);margin:0 0 6px;">${counterLabel}</p>
        ${isOfficial ? `
          <div id="counter-main" class="serif italic" style="font-size:24px;font-weight:600;color:var(--ivory);">Calculando...</div>
          <div id="counter-sub" style="font-size:14px;letter-spacing:0.14em;color:var(--gold);margin-top:4px;font-weight:600;">00h 00m 00s</div>
        ` : `
          <div style="margin-top:8px;">
            <button type="button" class="btn-gold" style="font-size:12px;padding:8px 16px;" onclick="introRecapCompleted=false;introRecapStep=0;renderFirstTimeChronologicalRecap();">
              ✨ Ver recuento de nuestra historia y responder la pregunta
            </button>
          </div>
        `}
      </header>

      <!-- Reproductor Disco Dorado -->
      ${cfgData.songUrl ? `
        <div class="vinyl-bar reveal">
          <div id="vinyl-disc" class="vinyl-disc ${isPlaying ? 'spin' : ''}" onclick="toggleMusic()">
            <span style="font-size:14px;">♪</span>
          </div>
          <div style="flex:1;min-width:0;">
            <div style="display:flex;justify-content:space-between;align-items:center;">
              <span style="font-size:13px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">
                ♪ ${esc(cfgData.songTitle || 'Nuestra canción')}
              </span>
              <button id="vinyl-btn" class="btn-ivory" style="padding:5px 12px;font-size:11px;" onclick="toggleMusic()">
                ${isPlaying ? '❚❚' : '▶'}
              </button>
            </div>
            <div class="vinyl-progress" onclick="seekMusic(event)">
              <div id="vinyl-fill" class="vinyl-progress-fill"></div>
            </div>
          </div>
        </div>
      ` : ''}

      <!-- Sobre Interactivo con Sello de Lacre (MENSAJE PRIVADO) -->
      <section id="sec-print-letter" class="envelope-box reveal">
        <span class="corner tl"></span><span class="corner tr"></span>
        <span class="corner bl"></span><span class="corner br"></span>
        <div class="micro">💌 Mensaje Privado · Toca el sello</div>
        ${!letterOpen ? `
          <div class="wax-seal" onclick="spawnSparkles(event.clientX, event.clientY, ['❤️','✨','💌']);toggleLetter(true)" title="Toca para romper el sello">❤️</div>
          <button class="btn-ghost" style="letter-spacing:0.14em;font-size:11px;text-transform:uppercase;" onclick="toggleLetter(true)">
            Abrir carta ✨
          </button>
        ` : `
          <div class="letter-paper">
            <div style="display:flex;justify-content:space-between;align-items:center;">
              <span class="letter-stamp">💌 Para ${esc(her)} · Con todo mi amor</span>
              <span style="font-size:16px;">🎀</span>
            </div>
            <div>${esc(cfgData.letter || 'Desde que llegaste a mi vida todo tiene más sentido. Gracias por cada risa, cada mirada y cada momento juntos.')}</div>
            <div style="margin-top:16px;text-align:right;">
              <button class="btn-ghost" style="color:#7c1d21;border-color:rgba(124,29,33,0.3);font-size:12px;" onclick="toggleLetter(false)">
                Cerrar carta
              </button>
            </div>
          </div>
        `}
      </section>

      <!-- Tarjeta editorial "Lo que más amo de..." -->
      <section id="sec-print-reasons" class="mimo-card reveal" style="text-align:center;">
        <div class="micro" style="margin-bottom:6px;">Detalles que enamoran</div>
        <h2 class="serif italic" style="font-size:24px;margin:0 0 12px;">Lo que más amo de ${esc(her)}</h2>
        <p style="font-size:16px;line-height:1.6;color:var(--ivory);margin:0 0 16px;min-height:48px;">
          “${esc(activeReason)}”
        </p>
        <div style="display:flex;justify-content:center;gap:10px;">
          <button class="btn-ghost" onclick="nextLoveReason()">Siguiente razón ✨</button>
          <button class="btn-ghost" onclick="openAddReasonModal()">+ Añadir razón</button>
        </div>
      </section>

      <!-- Módulo "Te extraño" + Estado de Ánimo Cute -->
      <section class="mimo-card reveal no-print" style="text-align:center;">
        <div class="micro" style="margin-bottom:6px;">Conexión Instantánea &amp; Moods 🌸</div>
        <h2 class="serif" style="font-size:23px;margin:0 0 8px;">¿Pensando en ${esc(partnerName)}?</h2>
        ${(() => {
          const moods = cfgData.moods || {};
          const catMood = moods.catalina?.label || '✨ Feliz';
          const sebMood = moods.sebastian?.label || '🥰 Enamorado';
          const myMood = isCat ? catMood : sebMood;
          const moodOpts = ['🥰 Enamorada/o', '🥺 Te extraño', '😴 Con sueñito', '✨ Feliz', '🍫 Antojo dulce', '🫂 Quiero mimos'];
          return `
            <div style="display:flex;justify-content:center;gap:8px;flex-wrap:wrap;margin-bottom:12px;">
              <span class="author-badge catalina">💙 ${esc(her)}: ${esc(catMood)}</span>
              <span class="author-badge sebastian">🩷 ${esc(his)}: ${esc(sebMood)}</span>
            </div>
            <div style="font-size:11px;color:var(--ivory-soft);margin-bottom:4px;">Toca cómo te sientes ahorita:</div>
            <div class="mood-pills" style="margin-bottom:14px;">
              ${moodOpts.map(m => `<button type="button" class="mood-chip ${myMood === m ? 'selected' : ''}" onclick="setMyMood('${m}', event)">${m}</button>`).join('')}
            </div>
          `;
        })()}
        <div style="display:flex;flex-wrap:wrap;justify-content:center;gap:8px;">
          <button class="btn-ivory" onclick="spawnSparkles(event.clientX, event.clientY, ['💌','❤️','🥺']);sendQuickBeat('Te extraño mucho 🥺💌')">💌 Te extraño</button>
          <button class="btn-ghost" onclick="spawnSparkles(event.clientX, event.clientY, ['🫂','💕','✨']);sendQuickBeat('Necesito un abrazo tuyo 🫂')">🫂 Necesito un abrazo</button>
          <button class="btn-ghost" onclick="openMissYouModal()">✍️ Mensaje personalizado</button>
        </div>
      </section>

      <!-- Galería de Fotos del Diario Compartido (Carrusel Interactivo + Álbum Cute) -->
      <section id="sec-print-photos" class="mimo-card reveal">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:10px;flex-wrap:wrap;">
          <div>
            <div class="micro">Nuestros Recuerdos ✨</div>
            <h2 class="serif" style="font-size:24px;margin:4px 0 0;">Galería de momentos</h2>
          </div>
          <div style="display:flex;align-items:center;gap:6px;">
            ${state.recuerdos.length > 1 ? `
              <div class="view-toggle-group">
                <button type="button" class="view-toggle-btn ${galleryViewMode === 'carousel' ? 'active' : ''}" onclick="setGalleryViewMode('carousel')">🎞️ Deslizar</button>
                <button type="button" class="view-toggle-btn ${galleryViewMode === 'list' ? 'active' : ''}" onclick="setGalleryViewMode('list')">📖 Álbum</button>
              </div>
            ` : ''}
            <button class="btn-ivory" style="padding:8px 14px;font-size:12px;" onclick="openAddPhotoModal()">+ Subir foto</button>
          </div>
        </div>

        ${state.recuerdos.length > 0 ? `
          <p class="no-print" style="font-size:11px;color:var(--ivory-soft);margin:0 0 8px;">
            ${galleryViewMode === 'carousel'
              ? '👉 Desliza hacia los lados para recorrer nuestras fotos · Doble toque para dar ❤️'
              : '✨ Toca cualquier foto para abrirla en pantalla completa · Doble toque para dar ❤️'}
          </p>
        ` : ''}

        <div class="${galleryViewMode === 'carousel' && state.recuerdos.length > 0 ? 'photo-carousel-wrap' : ''}">
          <div id="photo-carousel-track" class="${galleryViewMode === 'carousel' && state.recuerdos.length > 0 ? 'photo-carousel' : 'photo-grid'}">
            ${state.recuerdos.length === 0 ? `
              <p style="font-size:13px;color:var(--ivory-soft);text-align:center;padding:18px 0;">
                Aún no hay fotos publicadas. ¡Sube la primera arriba! 📸
              </p>
            ` : state.recuerdos.map((item, idx) => {
              const meta = getItemMeta('recuerdos', item);
              const isCatItem = meta.created_by === 'catalina';
              const imgUrl = item.url || item.image_url || '';
              const caption = meta.caption || item.title || 'Recuerdo especial';
              const mDate = fmtDate(meta.memory_date || item.created_at, meta.memory_time);
              const hasGps = meta.lat !== null && meta.lng !== null && !isNaN(parseFloat(meta.lat));
              const stickers = ['🎀', '🌸', '✨', '🦋', '💌', '🌷'];
              const sticker = stickers[idx % stickers.length];
              const tilt = idx % 2 === 0 ? '-1.2deg' : '1.2deg';
              const rx = meta.reactions || {};
              const reactEmojis = ['❤️', '🥰', '🥺', '✨'];
              return `
                <article id="print-photo-item-${idx}" style="--tilt:${tilt};" class="polaroid-card ${idx === activePhotoSlide ? 'is-active' : ''} ${galleryViewMode === 'list' ? 'reveal' : ''} ${isCatItem ? 'by-catalina' : 'by-sebastian'}">
                  <div class="polaroid-washi"></div>
                  <div class="polaroid-sticker">${sticker}</div>
                  <div class="polaroid-img-wrap" onclick="handlePhotoTap(${idx}, event)">
                    <img src="${esc(imgUrl)}" alt="${esc(caption)}" loading="lazy" />
                  </div>
                  <div class="polaroid-meta">
                    <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:6px;flex-wrap:wrap;">
                      <span style="font-size:11px;color:var(--gold);font-weight:600;">📅 ${mDate}</span>
                      <span class="author-badge ${isCatItem ? 'catalina' : 'sebastian'}">
                        ${isCatItem ? `💙 ${esc(her)}` : `🩷 ${esc(his)}`}
                      </span>
                    </div>
                    <p style="margin:0 0 ${hasGps ? '8px' : '0'};font-size:14px;line-height:1.5;color:var(--ivory);">${esc(caption)}</p>
                    ${(() => {
                      const matchedPlace = getPlaceMatchingDate(meta.memory_date || item.created_at);
                      const hasLinkedPlace = Boolean(matchedPlace.place);
                      const btnLabel = hasLinkedPlace
                        ? `📍 ${esc(matchedPlace.place.title)} · Ver en el mapa`
                        : (hasGps
                            ? `📍 Ver en el mapa (${Number(meta.lat).toFixed(4)}, ${Number(meta.lng).toFixed(4)})`
                            : `📍 Mostrar / marcar en el mapa`);
                      return `<button type="button" class="gps-pill" onclick="jumpToPhotoCoords(${idx})">${btnLabel}</button>`;
                    })()}
                    <div class="reaction-bar">
                      ${reactEmojis.map(em => {
                        const cnt = rx[em] || 0;
                        return `<button type="button" class="react-chip ${cnt > 0 ? 'has-count' : ''}" onclick="reactToPhoto(${idx}, '${em}', event)">${em}${cnt > 0 ? ` <span>${cnt}</span>` : ''}</button>`;
                      }).join('')}
                    </div>
                  </div>
                </article>
              `;
            }).join('')}
          </div>

          ${galleryViewMode === 'carousel' && state.recuerdos.length > 1 ? `
            <div class="carousel-controls no-print">
              <button type="button" class="carousel-arrow" onclick="scrollPhotoCarousel(-1)" aria-label="Foto anterior">‹</button>
              <div class="carousel-dots">
                ${state.recuerdos.map((_, idx) => `
                  <button type="button" class="carousel-dot ${idx === activePhotoSlide ? 'active' : ''}" onclick="goToPhotoSlide(${idx})" aria-label="Ir a foto ${idx + 1}"></button>
                `).join('')}
              </div>
              <span id="carousel-counter-lbl" style="font-size:11px;color:var(--gold);font-weight:700;min-width:36px;text-align:center;">
                ${Math.min(activePhotoSlide + 1, state.recuerdos.length)} / ${state.recuerdos.length}
              </span>
              <button type="button" class="carousel-arrow" onclick="scrollPhotoCarousel(1)" aria-label="Siguiente foto">›</button>
            </div>
          ` : ''}
        </div>
      </section>

      <!-- Mapa Interactivo de Lugares Especiales -->
      <section id="sec-print-places" class="mimo-card reveal">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:10px;">
          <div>
            <div class="micro">Mapa Interactivo</div>
            <h2 class="serif" style="font-size:24px;margin:4px 0 0;">Nuestros lugares</h2>
          </div>
          <button class="btn-ivory" style="padding:9px 15px;font-size:12px;" onclick="openAddPlaceModal()">+ Añadir punto</button>
        </div>
        <p style="font-size:12px;color:var(--ivory-soft);margin:0 0 12px;">
          Toca cualquier pin en el mapa para leer la historia y el mensaje secreto de ese sitio 📍
        </p>

        <div id="main-love-map" class="love-map-box"></div>
        <div id="selected-place-card"></div>

        ${state.lugares.length === 0 ? `
          <p style="font-size:13px;color:var(--ivory-soft);text-align:center;padding:8px 0;">
            Aún no hay puntos marcados. Pulsa <b>"+ Añadir punto"</b> para marcar su primer lugar 📍
          </p>
        ` : state.lugares.map((l, idx) => {
          const meta = getItemMeta('lugares', l);
          const isCatItem = meta.created_by === 'catalina';
          const rawDate = meta.memory_date || l.created_at;
          const sameDayPhotos = getPhotosMatchingDate(rawDate);
          const thumbsStrip = sameDayPhotos.length > 0 ? `
            <div style="display:flex;gap:6px;overflow-x:auto;margin:7px 0 6px;padding-bottom:2px;">
              ${sameDayPhotos.map(p => {
                const pUrl = p.url || p.image_url || '';
                const pIdx = state.recuerdos.indexOf(p);
                return pUrl ? `<img src="${esc(pUrl)}" onclick="event.stopPropagation();openLightbox(${pIdx})" style="width:54px;height:54px;object-fit:cover;border-radius:10px;border:1px solid rgba(229,181,103,0.55);flex-shrink:0;" />` : '';
              }).join('')}
            </div>
          ` : '';
          return `
            <div class="mimo-card ${isCatItem ? 'by-catalina' : 'by-sebastian'}" style="padding:14px 16px;margin-bottom:10px;cursor:pointer;" onclick="focusPlaceOnMap(${idx})">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:4px;">
                <strong style="font-size:15px;">📍 ${esc(l.title)}</strong>
                <span class="author-badge ${isCatItem ? 'catalina' : 'sebastian'}">${isCatItem ? `💙 ${esc(her)}` : `🩷 ${esc(his)}`}</span>
              </div>
              <div style="font-size:11px;color:var(--gold);margin-bottom:4px;">
                📅 ${fmtDate(rawDate, meta.memory_time)} ${sameDayPhotos.length > 0 ? `· 📸 ${sameDayPhotos.length} ${sameDayPhotos.length === 1 ? 'foto' : 'fotos'}` : ''}
              </div>
              ${thumbsStrip}
              <p style="margin:0;font-size:13px;color:var(--ivory-soft);line-height:1.45;">${esc(meta.description || l.description || '')}</p>
            </div>
          `;
        }).join('')}
      </section>

      <!-- Cartas y Notas del Diario (Muro Compartido en Tiempo Real) -->
      <section id="sec-print-cartas" class="mimo-card reveal">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:14px;">
          <div>
            <div class="micro">Muro Compartido · En Vivo ✍️</div>
            <h2 class="serif" style="font-size:24px;margin:4px 0 0;">Cartas y notas</h2>
          </div>
          <button class="btn-ivory" style="padding:9px 15px;font-size:12px;" onclick="openAddCartaModal()">+ Escribir nota</button>
        </div>

        ${state.cartas.length === 0 ? `
          <p style="font-size:13px;color:var(--ivory-soft);text-align:center;padding:12px 0;">
            Déjale una notita sorpresa aquí; le aparecerá al instante en su pantalla ✍️💌
          </p>
        ` : [...state.cartas].reverse().map(c => {
          const meta = getItemMeta('cartas', c);
          const isCatItem = meta.created_by === 'catalina';
          const rx = meta.reactions || {};
          const reactEmojis = ['❤️', '🥺', '🥰', '✨'];
          return `
            <div class="nota-sticky ${isCatItem ? 'by-catalina' : 'by-sebastian'}">
              <span class="nota-pin">📌</span>
              <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;gap:8px;">
                <strong class="serif" style="font-size:18px;">${esc(c.title || 'Nota de amor')}</strong>
                <span class="author-badge ${isCatItem ? 'catalina' : 'sebastian'}">${isCatItem ? `💙 ${esc(her)}` : `🩷 ${esc(his)}`}</span>
              </div>
              <p style="margin:0 0 10px;font-size:14px;line-height:1.65;white-space:pre-wrap;">${esc(c.content || c.body || meta.caption)}</p>
              <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
                <div class="reaction-bar" style="margin-top:0;">
                  ${reactEmojis.map(em => {
                    const cnt = rx[em] || 0;
                    return `<button type="button" class="react-chip ${cnt > 0 ? 'has-count' : ''}" onclick="reactToCarta('${esc(c.id)}', '${em}', event)">${em}${cnt > 0 ? ` <span>${cnt}</span>` : ''}</button>`;
                  }).join('')}
                </div>
                <div style="font-size:11px;color:var(--ivory-soft);">${fmtTime(c.created_at)}</div>
              </div>
            </div>
          `;
        }).join('')}
      </section>

      <!-- Cuponera de Vales de Amor (EL TÍTULO ES EL MENSAJE SECRETO QUE SE DESBLOQUEA AL CANJEAR) -->
      <section id="sec-print-vales" class="mimo-card reveal">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:10px;flex-wrap:wrap;">
          <div>
            <div class="micro">Cuponera Interactiva</div>
            <h2 class="serif" style="font-size:24px;margin:4px 0 0;">Vales de amor</h2>
          </div>
          <div style="display:flex;gap:6px;align-items:center;">
            <button class="btn-ghost" style="padding:8px 12px;font-size:11px;border-color:rgba(229,181,103,0.45);color:var(--gold);" onclick="openPointsModal()">⭐ Puntos (${getLovePointsState().balance})</button>
            <button class="btn-ivory" style="padding:9px 15px;font-size:12px;" onclick="openAddValeModal()">+ Crear vale</button>
          </div>
        </div>
        <p style="font-size:12px;color:var(--ivory-soft);margin:0 0 14px;">
          Tienes <strong style="color:var(--gold);">⭐ ${getLovePointsState().balance.toLocaleString('es-CO')} puntos</strong> disponibles. Canjea un vale para descubrir su título secreto 🔒✨
        </p>

        ${state.vales.map((v, vIdx) => {
          const meta = getItemMeta('vales', v);
          const isCatItem = meta.created_by === 'catalina';
          const used = Boolean(v.redeemed || v.used);
          const dateBadge = formatValeDateBadge(meta);
          const cost = Math.max(0, Number(meta.points_cost ?? 100));
          const visibleHint = (meta.description || v.description || '').trim();
          const secretTitle = (v.title || 'Sorpresa especial ❤️').trim();
          const extraSecret = (meta.secret_description || '').trim();

          return `
            <div class="vale-ticket ${isCatItem ? 'by-catalina' : 'by-sebastian'}">
              <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;margin-bottom:8px;">
                ${used ? `
                  <strong class="serif" style="font-size:19px;color:var(--gold);">🎉 ${esc(secretTitle)}</strong>
                ` : `
                  <strong class="serif" style="font-size:17px;color:var(--ivory);">🎟️ Vale Misterioso #${vIdx + 1} · 🔒</strong>
                `}
                <div style="display:flex;gap:5px;align-items:center;flex-shrink:0;flex-wrap:wrap;justify-content:flex-end;">
                  <span style="display:inline-flex;align-items:center;gap:4px;font-size:11px;font-weight:800;padding:4px 10px;border-radius:999px;background:rgba(229,181,103,0.22);color:var(--gold);border:1px solid rgba(229,181,103,0.5);">
                    ⭐ ${cost} pts
                  </span>
                  <span class="author-badge ${isCatItem ? 'catalina' : 'sebastian'}">${isCatItem ? `💙 ${esc(her)}` : `🩷 ${esc(his)}`}</span>
                </div>
              </div>

              ${dateBadge}

              ${visibleHint ? `
                <p style="margin:0 0 10px;font-size:13.5px;color:var(--ivory);line-height:1.5;">${esc(visibleHint)}</p>
              ` : ''}

              ${used ? `
                <div style="background:rgba(229,181,103,0.18);border:1px solid rgba(229,181,103,0.52);border-radius:14px;padding:11px 13px;margin-bottom:12px;animation:unfoldLetter 0.4s ease;">
                  <div style="font-size:10px;text-transform:uppercase;letter-spacing:0.12em;color:var(--gold);font-weight:800;margin-bottom:4px;">🔓 Premio secreto desbloqueado</div>
                  <div class="serif" style="font-size:17px;font-weight:700;color:var(--ivory);line-height:1.45;">${esc(secretTitle)}</div>
                  ${extraSecret ? `<div style="font-size:12.5px;color:var(--ivory-soft);margin-top:4px;">${esc(extraSecret)}</div>` : ''}
                </div>
                <span class="vale-stamp">CANJEADO ✨</span>
              ` : `
                <div style="background:rgba(18,2,4,0.48);border:1px dashed rgba(229,181,103,0.42);border-radius:12px;padding:9px 12px;margin-bottom:12px;display:flex;align-items:center;gap:8px;">
                  <span style="font-size:16px;">🔒</span>
                  <span style="font-size:12px;color:var(--gold);font-style:italic;">Título secreto oculto · Canjea este vale para descubrir qué ganaste</span>
                </div>
                <button class="btn-gold" onclick="redeemVale('${esc(v.id)}')">Canjear y descubrir por ${cost} pts ✨</button>
              `}
            </div>
          `;
        }).join('')}
      </section>

      <!-- Pregunta Final con botón "No" evasivo -->
      <section id="sec-print-proposal" class="mimo-card reveal" style="text-align:center;padding:28px 20px;">
        <div class="micro" style="margin-bottom:8px;">La Gran Pregunta</div>
        <h2 class="serif" style="font-size:28px;margin:0 0 10px;">${esc(cfgData.question || '¿Quieres ser mi novia?')}</h2>

        ${isOfficial ? `
          <div style="padding:16px;border-radius:18px;background:rgba(229,181,103,0.14);border:1px solid rgba(229,181,103,0.45);margin-top:12px;">
            <div style="font-size:28px;margin-bottom:6px;">💍❤️✨</div>
            <div class="serif italic" style="font-size:20px;color:var(--gold);">¡Dijiste que SÍ!</div>
            <p style="font-size:13px;color:var(--ivory-soft);margin:6px 0 0;">
              Oficialmente juntos desde el ${fmtDate(C?.official_date)}
            </p>
          </div>
        ` : `
          <p id="no-msg-box" style="min-height:24px;font-size:15px;font-weight:700;color:var(--gold);margin:8px 0 14px;">
            ${esc(currentNoMsg)}
          </p>
          <div id="question-arena" class="question-arena">
            <div style="display:flex;align-items:center;justify-content:center;gap:14px;flex-wrap:wrap;">
              <button id="btn-yes" class="btn-ivory" style="transform:scale(${yesScale});font-size:16px;padding:14px 28px;" onclick="acceptProposal()">
                ${esc(cfgData.yesText || 'Sí ❤️')}
              </button>
              <button id="btn-no" class="btn-ghost btn-no-evasive">
                No
              </button>
            </div>
          </div>
        `}
      </section>

      <!-- Cierre Editorial del Diario de Amor -->
      <section class="mimo-card reveal" style="text-align:center;padding:32px 22px;border-color:rgba(229,181,103,0.45);background:linear-gradient(160deg, rgba(96,20,28,0.65), rgba(38,6,10,0.85));">
        <div style="font-size:26px;margin-bottom:10px;">✨📖❤️</div>
        <blockquote class="serif italic" style="font-size:23px;line-height:1.45;color:var(--ivory);margin:0 0 18px;">
          “Nuestra historia hasta ahora está comenzando, este será nuestro diario de amor”
        </blockquote>
        <div style="display:flex;justify-content:center;gap:10px;flex-wrap:wrap;">
          <button class="btn-ivory" onclick="openAddPhotoModal()">+ Añadir recuerdo</button>
          <button class="btn-ghost" onclick="openAddPlaceModal()">+ Añadir lugar</button>
          <button class="btn-ghost" onclick="openAddValeModal()">+ Nuevo vale</button>
          <button class="btn-gold" onclick="openPrintModal()">🖨️ Imprimir / PDF</button>
        </div>
      </section>

      <!-- Pie de página discreto -->
      <footer class="no-print" style="text-align:center;padding:10px 0 20px;font-size:12px;color:var(--ivory-soft);">
        Hecho con amor para ${esc(his)} &amp; ${esc(her)} ·
        <span style="text-decoration:underline;cursor:pointer;" onclick="openPrintModal()">Imprimir álbum 🖨️</span> ·
        <span style="text-decoration:underline;cursor:pointer;" onclick="openEditSettings()">Editar configuración</span>
        ${isOfficial ? ` · <span style="text-decoration:underline;cursor:pointer;opacity:0.75;" onclick="resetProposalTestState()">Reiniciar conteo (pruebas)</span>` : ''}
      </footer>
    </div>

    <button class="fab-miss" onclick="openMissYouModal()">💌 Te extraño</button>
  `;

  if (isOfficial && counterStart) {
    startLiveCounter(counterStart);
  }
  initScrollReveal();
  bindEvasiveNoButton();
  setTimeout(() => {
    initMainMap();
    renderSelectedPlaceCard();
    initPhotoCarousel();
  }, 60);
}

// ---------- Lógica del botón "No" evasivo (iPhone + PC) ----------
function bindEvasiveNoButton() {
  const btnNo = $('#btn-no');
  const arena = $('#question-arena');
  if (!btnNo || !arena) return;

  const noMsgs = [
    '¿Segura? 🥺',
    'Piénsalo bien 😭',
    'Ese botón está roto 🛠️',
    "Error 404: la opción 'No' no existe 🚫",
    '¡No te hagas la difícil! 😜',
    "Mira qué bonito brilla el botón de 'Sí' 👉❤️",
    'Ya casi dices que sí... 👀✨'
  ];

  const dodge = (e) => {
    if (e) { e.preventDefault(); e.stopPropagation(); }
    noAttempts += 1;

    const msgBox = $('#no-msg-box');
    if (msgBox) msgBox.textContent = noMsgs[(noAttempts - 1) % noMsgs.length];

    const btnYes = $('#btn-yes');
    if (btnYes) {
      const sc = Math.min(1.45, 1 + noAttempts * 0.07);
      btnYes.style.transform = `scale(${sc})`;
      btnYes.style.boxShadow = '0 0 28px rgba(253, 246, 238, 0.65)';
    }

    const rect = arena.getBoundingClientRect();
    const maxX = Math.max(40, (rect.width / 2) - 55);
    const maxY = 48;
    const rx = (Math.random() * 2 - 1) * maxX;
    const ry = (Math.random() * 2 - 1) * maxY;
    btnNo.style.transform = `translate(${rx.toFixed(0)}px, ${ry.toFixed(0)}px)`;
    if (navigator.vibrate) navigator.vibrate(25);
  };

  btnNo.addEventListener('touchstart', dodge, { passive: false });
  btnNo.addEventListener('mouseover', dodge);
  btnNo.addEventListener('click', dodge);
}

window.acceptProposal = async () => {
  if (window.confetti) window.confetti({ particleCount: 130, spread: 80, origin: { y: 0.6 } });
  if (navigator.vibrate) navigator.vibrate([120, 60, 180]);
  const nowIso = new Date().toISOString();
  try {
    await DB.setCfg({ is_girlfriend: true, official_date: nowIso });
    introRecapCompleted = true;
    unlocked = true;
    markPinOk(); // en esta sesión ya está dentro; la próxima vez le tocará adivinar la clave
    toast('¡Felicidades! Oficialmente novios ❤️🎉 El conteo comenzó ahora');
    renderMain();
  } catch (e) {
    toast(e.message, true);
  }
};

window.resetProposalTestState = async () => {
  try {
    clearInterval(tick);
    await DB.setCfg({ is_girlfriend: false, official_date: null });
    introRecapCompleted = false;
    introRecapStep = 0;
    noAttempts = 0;
    toast('Conteo reiniciado para pruebas ✅');
    renderFirstTimeChronologicalRecap();
  } catch (e) {
    toast(e.message, true);
  }
};

// ---------- Interacciones de Carta, Razones y Vales ----------
window.toggleLetter = (open) => { letterOpen = open; renderMain(); };
window.nextLoveReason = () => { loveIdx += 1; renderMain(); };

// ---------- Sistema de Puntos de Amor (Saldo inicial 1000 pts) ----------
function getLovePointsState() {
  const curData = C?.data || {};
  const ledger = Array.isArray(curData.pointsLedger) ? curData.pointsLedger : null;
  if (!ledger) {
    return {
      balance: 1000,
      ledger: [
        {
          id: 'init-1000',
          delta: 1000,
          reason: 'Bono inicial de bienvenida por ser la mejor novia del mundo 💖✨',
          by: 'sebastian',
          at: curData.startDate ? (curData.startDate + 'T12:00:00') : new Date().toISOString()
        }
      ]
    };
  }
  const balance = ledger.reduce((acc, item) => acc + (Number(item.delta) || 0), 0);
  return { balance, ledger };
}

window.quickAddLovePoints = async (amount, reason, ev) => {
  if (ev) spawnSparkles(ev.clientX || window.innerWidth / 2, ev.clientY || 240, ['⭐', '😘', '💕']);
  try {
    const { ledger: currentLedger } = getLovePointsState();
    const nextLedger = [
      ...currentLedger,
      {
        id: uid(),
        delta: Number(amount),
        reason,
        by: currentUser || 'sebastian',
        at: new Date().toISOString()
      }
    ];
    const curData = (C && C.data) ? { ...C.data } : {};
    curData.pointsLedger = nextLedger;
    await DB.setCfg({ data: curData });
    if (window.confetti) window.confetti({ particleCount: 65, spread: 58, origin: { y: 0.65 } });
    playCuteChime();
    toast(`+${amount} pts: ${reason} ⭐`);
    openPointsModal();
    renderMain();
  } catch (err) {
    toast(err.message, true);
  }
};

window.openPointsModal = () => {
  const his = C?.data?.his || 'Sebastian';
  const her = C?.data?.her || 'Catalina';
  const { balance, ledger } = getLovePointsState();

  $('#modal').innerHTML = `
    <div class="modal-backdrop" onclick="if(event.target===this)closeM()">
      <div class="modal-box">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;">
          <span class="micro">Banco de Puntos de Amor ⭐</span>
          <span class="author-badge catalina">💙 ${esc(her)}</span>
        </div>
        <div style="text-align:center;padding:14px 10px;margin:8px 0 14px;border-radius:18px;background:linear-gradient(135deg, rgba(229,181,103,0.22), rgba(124,29,33,0.45));border:1px solid rgba(229,181,103,0.48);">
          <div style="font-size:11px;text-transform:uppercase;letter-spacing:0.14em;color:var(--gold);font-weight:700;">Saldo disponible de ${esc(her)}</div>
          <div class="serif" style="font-size:36px;font-weight:700;color:var(--ivory);line-height:1.15;margin-top:2px;">⭐ ${balance.toLocaleString('es-CO')} pts</div>
          <div style="font-size:11px;color:var(--ivory-soft);margin-top:4px;">Úsalos para desbloquear y canjear tus vales secretos 🎟️</div>
        </div>

        <div style="margin-bottom:14px;padding-bottom:14px;border-bottom:1px solid rgba(253,246,238,0.14);">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
            <span style="font-size:12px;font-weight:700;color:var(--gold);">⚡ Sumar puntos al instante (1 toque)</span>
            <span style="font-size:10px;color:var(--ivory-soft);">Guía de recompensas</span>
          </div>

          <button type="button" class="btn-gold" style="width:100%;justify-content:space-between;padding:11px 14px;border-radius:16px;font-size:12.5px;margin-bottom:8px;box-shadow:0 8px 22px rgba(229,181,103,0.4);" onclick="quickAddLovePoints(1000000, '¡Por decir MI MACHO delante de la gente! Gana 1.000.000 pts y TODO lo que quiera mi reina 🔥🦁👑', event)">
            <span>🦁🔥 Decir "MI MACHO" en público</span>
            <strong>+1.000.000 + Todo 👑</strong>
          </button>

          <div style="font-size:10px;text-transform:uppercase;letter-spacing:0.12em;color:var(--ivory-soft);font-weight:700;margin:6px 0 6px;">💕 Tiernos &amp; Románticos</div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:7px;margin-bottom:10px;">
            ${[
              { pts: 25, label: '😘 Besitos ricos', reason: 'Por darme besitos ricos 😘' },
              { pts: 40, label: '🫂 Abrazo apretado', reason: 'Por un abrazo bien apretado y largo 🫂' },
              { pts: 50, label: '✨ Hacerme reír', reason: 'Por hacerme reír y alegrarme el día ✨' },
              { pts: 75, label: '🍳 Consentirme', reason: 'Por consentirme y cuidarme tanto 🥰' },
              { pts: 100, label: '💆‍♀️ Masajito rico', reason: 'Por hacerme un masajito delicioso 💆‍♀️' },
              { pts: 120, label: '🎬 Noche de peli', reason: 'Por nuestra noche de peli y mimos juntos 🍿' },
              { pts: 150, label: '💕 Cita especial', reason: 'Por una cita hermosa juntos 💕' },
              { pts: 250, label: '👑 Bono novia top', reason: 'Bono VIP por ser la mejor novia del mundo 👑❤️' }
            ].map(p => `
              <button type="button" class="btn-ghost" style="justify-content:space-between;padding:8px 10px;border-radius:14px;font-size:11.5px;border-color:rgba(229,181,103,0.32);" onclick="quickAddLovePoints(${p.pts}, '${p.reason.replace(/'/g, "\'")}', event)">
                <span>${p.label}</span>
                <strong style="color:var(--gold);">+${p.pts}</strong>
              </button>
            `).join('')}
          </div>

          <div style="font-size:10px;text-transform:uppercase;letter-spacing:0.12em;color:#fda4af;font-weight:700;margin:4px 0 6px;">🌶️ Modo Picante / Hot (Nuestros secretos)</div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:7px;">
            ${[
              { pts: 150, label: '💋 Beso apasionado', reason: 'Por ese beso apasionado que me dejó sin aire 💋🔥' },
              { pts: 200, label: '🔥 Mordidita rica', reason: 'Por esa mordidita rica y atrevida 🔥😈' },
              { pts: 250, label: '📸 Foto atrevida', reason: 'Por mandarme una foto atrevida solo para mí 📸🌶️' },
              { pts: 300, label: '🕯️ Masaje sensual', reason: 'Por un masaje sensual sin afanes 🕯️🔥' },
              { pts: 400, label: '😈 Noche de pasión', reason: 'Por una noche inolvidable de pasión juntos 😈❤️‍🔥' },
              { pts: 500, label: '🎁 Cumplir fantasía', reason: 'Por cumplirnos un antojo o fantasía juntos 🎁🔥' }
            ].map(p => `
              <button type="button" class="btn-ghost" style="justify-content:space-between;padding:8px 10px;border-radius:14px;font-size:11.5px;background:rgba(159,18,57,0.22);border-color:rgba(251,113,133,0.45);" onclick="quickAddLovePoints(${p.pts}, '${p.reason.replace(/'/g, "\'")}', event)">
                <span>${p.label}</span>
                <strong style="color:#fda4af;">+${p.pts}</strong>
              </button>
            `).join('')}
          </div>
        </div>

        <form id="add-points-form" style="margin-bottom:14px;padding-bottom:14px;border-bottom:1px solid rgba(253,246,238,0.14);">
          <div style="font-size:12px;font-weight:700;color:var(--gold);margin-bottom:8px;">✍️ O asignar puntos personalizados</div>
          <div style="display:grid;grid-template-columns:115px 1fr;gap:8px;">
            <div>
              <label class="lbl">Puntos</label>
              <input id="pts-amount" class="inp" type="number" step="5" value="100" required />
            </div>
            <div>
              <label class="lbl">¿Por qué se asignan?</label>
              <input id="pts-reason" class="inp" placeholder="Ej: Por darme el abrazo más rico 🥰" required />
            </div>
          </div>
          <button id="btn-save-pts" type="submit" class="btn-gold" style="width:100%;justify-content:center;">Sumar puntos a ${esc(her)} ⭐</button>
        </form>

        <div style="font-size:11px;text-transform:uppercase;letter-spacing:0.12em;color:var(--gold);font-weight:700;margin-bottom:8px;">
          📜 Historial de movimientos (${ledger.length})
        </div>
        <div class="beat-history-list" style="max-height:190px;">
          ${[...ledger].reverse().map(item => {
            const isPos = Number(item.delta) >= 0;
            const byName = item.by === 'catalina' ? her : his;
            return `
              <div class="beat-bubble" style="background:rgba(253,246,238,0.06);display:flex;justify-content:space-between;align-items:center;gap:10px;">
                <div style="min-width:0;">
                  <div style="font-size:13px;font-weight:600;color:var(--ivory);">${esc(item.reason)}</div>
                  <div style="font-size:10px;color:var(--ivory-soft);margin-top:2px;">Por ${esc(byName)} · ${fmtTime(item.at)}</div>
                </div>
                <span style="font-weight:800;font-size:13px;white-space:nowrap;color:${isPos ? '#86efac' : '#fda4af'};">
                  ${isPos ? '+' : ''}${Number(item.delta)} pts
                </span>
              </div>
            `;
          }).join('')}
        </div>

        <div style="text-align:right;margin-top:12px;">
          <button type="button" class="btn-ghost" style="padding:6px 14px;font-size:12px;" onclick="closeM()">Cerrar</button>
        </div>
      </div>
    </div>
  `;

  $('#add-points-form').onsubmit = async (e) => {
    e.preventDefault();
    const btn = $('#btn-save-pts');
    const amount = parseInt($('#pts-amount').value, 10);
    const reason = ($('#pts-reason').value || '').trim();
    if (!amount || isNaN(amount) || !reason) return;
    btn.disabled = true;
    try {
      const { ledger: currentLedger } = getLovePointsState();
      const nextLedger = [
        ...currentLedger,
        {
          id: uid(),
          delta: amount,
          reason,
          by: currentUser || 'sebastian',
          at: new Date().toISOString()
        }
      ];
      const curData = (C && C.data) ? { ...C.data } : {};
      curData.pointsLedger = nextLedger;
      await DB.setCfg({ data: curData });
      if (window.confetti && amount > 0) window.confetti({ particleCount: 70, spread: 60, origin: { y: 0.65 } });
      playCuteChime();
      toast(`${amount > 0 ? '+' : ''}${amount} puntos registrados ⭐`);
      openPointsModal();
      renderMain();
    } catch (err) {
      btn.disabled = false;
      toast(err.message, true);
    }
  };
};

window.redeemVale = async (id) => {
  const vale = state.vales.find(v => String(v.id) === String(id));
  if (!vale) return;
  const meta = getItemMeta('vales', vale);
  const cost = Math.max(0, Number(meta.points_cost ?? 100));
  const { balance, ledger } = getLovePointsState();

  if (cost > 0 && balance < cost) {
    toast(`Te faltan ${cost - balance} puntos para canjear este vale 🥺⭐`, true);
    return;
  }

  try {
    await DB.upd('vales', id, { redeemed: true });
    if (cost > 0) {
      const nextLedger = [
        ...ledger,
        {
          id: uid(),
          delta: -cost,
          reason: `Canje de vale: ${vale.title} 🎟️`,
          by: currentUser || 'catalina',
          at: new Date().toISOString()
        }
      ];
      const curData = (C && C.data) ? { ...C.data } : {};
      curData.pointsLedger = nextLedger;
      await DB.setCfg({ data: curData });
    }
    state.vales = await DB.list('vales');
    if (window.confetti) window.confetti({ particleCount: 100, spread: 72, origin: { y: 0.7 } });
    playCuteChime();
    toast(`🎉 ¡Desbloqueaste: "${vale.title}"!`);
    renderMain();
  } catch (e) {
    toast(e.message, true);
  }
};

// ---------- Sistema "Te extraño 💌" ----------
window.sendQuickBeat = async (message) => {
  if (missCooldown) {
    toast('Espera unos segundos antes de enviar otro latido 💓');
    return;
  }
  missCooldown = true;
  setTimeout(() => { missCooldown = false; }, 5000);

  const his = C?.data?.his || 'Sebastian';
  const her = C?.data?.her || 'Catalina';
  const sender = currentUser || 'sebastian';
  const targetName = sender === 'catalina' ? his : her;

  try {
    const curData = (C && C.data) ? { ...C.data } : {};
    const beats = Array.isArray(curData.heartbeats) ? [...curData.heartbeats] : [];
    beats.push({ id: uid(), from: sender, message, at: new Date().toISOString() });
    curData.heartbeats = beats.slice(-30);
    await DB.setCfg({ data: curData });
    if (navigator.vibrate) navigator.vibrate([70, 40, 70]);
    playCuteChime();
    toast(`💌 Enviado a ${targetName}: "${message}"`);
    closeM();
    renderMain();
  } catch (e) {
    missCooldown = false;
    toast(e.message, true);
  }
};

window.openMissYouModal = () => {
  const his = C?.data?.his || 'Sebastian';
  const her = C?.data?.her || 'Catalina';
  const targetName = currentUser === 'catalina' ? his : her;

  $('#modal').innerHTML = `
    <div class="modal-backdrop" onclick="if(event.target===this)closeM()">
      <div class="modal-box">
        <div class="micro">Latido Instantáneo</div>
        <h3 class="serif" style="font-size:24px;margin:4px 0 12px;">Enviar aviso a ${esc(targetName)} 💌</h3>
        <div style="display:flex;flex-direction:column;gap:8px;margin-bottom:14px;">
          <button class="btn-ghost" style="justify-content:flex-start;" onclick="sendQuickBeat('Te extraño muchísimo 🥺💌')">🥺 Te extraño muchísimo</button>
          <button class="btn-ghost" style="justify-content:flex-start;" onclick="sendQuickBeat('Pensando en ti ahorita mismo 💭❤️')">💭 Pensando en ti ahorita mismo</button>
          <button class="btn-ghost" style="justify-content:flex-start;" onclick="sendQuickBeat('Necesito un abrazo tuyo urgente 🫂')">🫂 Necesito un abrazo tuyo</button>
          <button class="btn-ghost" style="justify-content:flex-start;" onclick="sendQuickBeat('¿Nos vemos hoy? ✨')">✨ ¿Nos vemos hoy?</button>
        </div>
        <form onsubmit="event.preventDefault(); const v=$('#custom-beat').value.trim(); if(v) sendQuickBeat(v);">
          <input id="custom-beat" class="inp" placeholder="O escribe un mensaje corto..." required />
          <div style="display:flex;gap:8px;justify-content:flex-end;">
            <button type="button" class="btn-ghost" onclick="closeM()">Cancelar</button>
            <button type="submit" class="btn-ivory">Enviar latido 💌</button>
          </div>
        </form>
      </div>
    </div>
  `;
};

// ---------- Modales Colaborativos ----------
window.openAddPhotoModal = () => {
  const isCat = currentUser === 'catalina';
  pendingPhotoMeta = { date: new Date().toISOString().slice(0, 10), time: '', lat: null, lng: null };

  $('#modal').innerHTML = `
    <div class="modal-backdrop" onclick="if(event.target===this)closeM()">
      <div class="modal-box">
        <span class="author-badge ${isCat ? 'catalina' : 'sebastian'}" style="margin-bottom:8px;">
          ${isCat ? '💙 Subiendo como Catalina (Tarjeta Azul)' : '🩷 Subiendo como Sebastian (Tarjeta Rosa)'}
        </span>
        <h3 class="serif" style="font-size:24px;margin:4px 0 8px;">Nuevo recuerdo en el diario 📸</h3>
        <p style="font-size:11px;color:var(--ivory-soft);margin:0 0 10px;">
          💡 En iPhone: al elegir foto en Fotos, toca <b>"Opciones"</b> abajo y activa <b>"Ubicación"</b> para detectar fecha, hora y GPS automático.
        </p>
        <form id="add-photo-form">
          <label class="lbl">Selecciona una foto</label>
          <input id="new-photo-file" class="inp" type="file" accept="image/*" required />
          <div id="exif-detect-banner" style="font-size:12px;color:var(--gold);margin-bottom:10px;"></div>

          <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
            <div>
              <label class="lbl">Fecha</label>
              <input id="new-photo-date" class="inp" type="date" value="${pendingPhotoMeta.date}" required />
            </div>
            <div>
              <label class="lbl">Hora</label>
              <input id="new-photo-time" class="inp" type="time" value="" />
            </div>
          </div>

          <div id="exif-map-opt" style="display:none;margin-bottom:10px;padding:10px 12px;border-radius:14px;background:rgba(229,181,103,0.12);border:1px solid rgba(229,181,103,0.38);">
            <label style="display:flex;align-items:center;gap:8px;font-size:12px;cursor:pointer;">
              <input id="new-photo-pin-map" type="checkbox" checked />
              <span>📍 Marcar también esta ubicación en <b>Nuestros lugares</b> del mapa</span>
            </label>
          </div>

          <label class="lbl">Descripción / dedicatoria</label>
          <textarea id="new-photo-cap" class="txt" placeholder="Cuenta qué vivimos ese día..." required></textarea>
          <div style="display:flex;gap:8px;justify-content:flex-end;">
            <button type="button" class="btn-ghost" onclick="closeM()">Cancelar</button>
            <button id="btn-save-photo" type="submit" class="btn-ivory">Publicar foto ✨</button>
          </div>
        </form>
      </div>
    </div>
  `;

  $('#new-photo-file').onchange = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const banner = $('#exif-detect-banner');
    if (banner) banner.textContent = '⏳ Leyendo fecha, hora y ubicación de la foto...';
    const meta = await extractPhotoMetadata(file);
    pendingPhotoMeta = meta;
    if (meta.date) $('#new-photo-date').value = meta.date;
    if (meta.time) $('#new-photo-time').value = meta.time;

    const parts = [];
    if (meta.date) parts.push(`📅 ${meta.date}`);
    if (meta.time) parts.push(`🕒 ${meta.time}`);
    if (meta.lat !== null && meta.lng !== null) {
      parts.push(`📍 GPS (${meta.lat}, ${meta.lng})`);
      const opt = $('#exif-map-opt');
      if (opt) opt.style.display = 'block';
    } else {
      const opt = $('#exif-map-opt');
      if (opt) opt.style.display = 'none';
    }
    if (banner) {
      banner.textContent = parts.length
        ? `✨ Metadatos detectados: ${parts.join(' · ')}`
        : 'ℹ️ Sin GPS EXIF en esta imagen (puedes ajustar fecha/hora manualmente).';
    }
  };

  $('#add-photo-form').onsubmit = async (e) => {
    e.preventDefault();
    const btn = $('#btn-save-photo');
    const file = $('#new-photo-file').files[0];
    const mDate = $('#new-photo-date').value;
    const mTime = $('#new-photo-time').value;
    const cap = $('#new-photo-cap').value.trim();
    const alsoMap = $('#new-photo-pin-map')?.checked && pendingPhotoMeta.lat !== null;
    if (!file) return;

    btn.disabled = true;
    btn.textContent = 'Subiendo foto...';
    try {
      const publicUrl = await DB.up('fotos', file);
      await DB.add('recuerdos', {
        url: publicUrl,
        caption: cap,
        title: cap,
        memory_date: mDate,
        memory_time: mTime,
        lat: pendingPhotoMeta.lat,
        lng: pendingPhotoMeta.lng,
        created_by: currentUser || 'sebastian'
      });

      if (alsoMap) {
        await DB.add('lugares', {
          title: cap.slice(0, 48) || 'Recuerdo con foto',
          description: cap,
          maps_url: `https://www.google.com/maps?q=${pendingPhotoMeta.lat},${pendingPhotoMeta.lng}`,
          lat: pendingPhotoMeta.lat,
          lng: pendingPhotoMeta.lng,
          click_message: cap,
          memory_date: mDate,
          memory_time: mTime,
          created_by: currentUser || 'sebastian'
        });
        state.lugares = await DB.list('lugares');
      }

      state.recuerdos = await DB.list('recuerdos');
      toast(alsoMap ? '¡Foto y ubicación publicadas! 📸📍' : '¡Foto añadida al diario! 📸');
      closeM();
      renderMain();
    } catch (err) {
      btn.disabled = false;
      btn.textContent = 'Publicar foto ✨';
      toast(err.message, true);
    }
  };
};

window.openLightbox = (idx) => {
  const total = state.recuerdos.length;
  if (!total) return;
  const safeIdx = ((idx % total) + total) % total;
  activeLightboxIdx = safeIdx;
  activePhotoSlide = safeIdx;
  updateCarouselIndicators();

  const item = state.recuerdos[safeIdx];
  const meta = getItemMeta('recuerdos', item);
  const isCatItem = meta.created_by === 'catalina';
  const his = C?.data?.his || 'Sebastian';
  const her = C?.data?.her || 'Catalina';
  const imgUrl = item.url || item.image_url || '';
  const hasGps = meta.lat !== null && meta.lng !== null && !isNaN(parseFloat(meta.lat));
  const rx = meta.reactions || {};
  const reactEmojis = ['❤️', '🥰', '🥺', '✨'];

  $('#modal').innerHTML = `
    <div class="modal-backdrop" onclick="if(event.target===this){activeLightboxIdx=null;closeM();}">
      <div class="modal-box" style="padding:14px;">
        ${total > 1 ? `
          <div class="lb-story-bars">
            ${state.recuerdos.map((_, i) => `
              <div class="lb-story-seg ${i < safeIdx ? 'done' : (i === safeIdx ? 'active' : '')}" onclick="openLightbox(${i})"></div>
            `).join('')}
          </div>
        ` : ''}

        <div id="lb-swipe-stage" class="lb-stage">
          ${total > 1 ? `<button type="button" class="lb-nav-btn prev" onclick="openLightbox(${safeIdx - 1})" aria-label="Anterior">‹</button>` : ''}
          <img id="lb-active-img" src="${esc(imgUrl)}" style="width:100%;max-height:60vh;object-fit:contain;border-radius:16px;display:block;background:#120204;transition:transform 0.22s ease;" />
          ${total > 1 ? `<button type="button" class="lb-nav-btn next" onclick="openLightbox(${safeIdx + 1})" aria-label="Siguiente">›</button>` : ''}
        </div>

        <div style="padding:12px 4px 4px;">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;flex-wrap:wrap;gap:6px;">
            <span style="font-size:12px;color:var(--gold);font-weight:600;">📅 ${fmtDate(meta.memory_date || item.created_at, meta.memory_time)} · (${safeIdx + 1}/${total})</span>
            <span class="author-badge ${isCatItem ? 'catalina' : 'sebastian'}">${isCatItem ? `💙 ${esc(her)}` : `🩷 ${esc(his)}`}</span>
          </div>
          <p style="margin:0 0 10px;font-size:15px;line-height:1.55;">${esc(meta.caption || item.title || '')}</p>
          <div class="reaction-bar" style="margin-bottom:12px;">
            ${reactEmojis.map(em => {
              const cnt = rx[em] || 0;
              return `<button type="button" class="react-chip ${cnt > 0 ? 'has-count' : ''}" onclick="reactToPhoto(${safeIdx}, '${em}', event)">${em}${cnt > 0 ? ` <span>${cnt}</span>` : ''}</button>`;
            }).join('')}
          </div>
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
            <button class="gps-pill" onclick="activeLightboxIdx=null;closeM();jumpToPhotoCoords(${safeIdx})">${hasGps ? '📍 Ver en el mapa' : '📍 Ubicar en el mapa'}</button>
            <button class="btn-ivory" style="padding:8px 16px;font-size:12px;" onclick="activeLightboxIdx=null;closeM()">Cerrar</button>
          </div>
        </div>
      </div>
    </div>
  `;

  const stage = $('#lb-swipe-stage');
  const imgEl = $('#lb-active-img');
  if (stage && imgEl) {
    let startX = 0, deltaX = 0, dragging = false, tapStamp = 0;
    stage.addEventListener('touchstart', (e) => {
      if (e.touches.length !== 1) return;
      startX = e.touches[0].clientX;
      deltaX = 0;
      dragging = true;
      imgEl.style.transition = 'none';
    }, { passive: true });

    stage.addEventListener('touchmove', (e) => {
      if (!dragging) return;
      deltaX = e.touches[0].clientX - startX;
      imgEl.style.transform = `translateX(${deltaX * 0.45}px) rotate(${(deltaX * 0.015).toFixed(2)}deg)`;
    }, { passive: true });

    stage.addEventListener('touchend', (e) => {
      if (!dragging) return;
      dragging = false;
      imgEl.style.transition = 'transform 0.25s cubic-bezier(0.34, 1.56, 0.64, 1)';
      if (Math.abs(deltaX) > 52 && total > 1) {
        openLightbox(deltaX < 0 ? safeIdx + 1 : safeIdx - 1);
      } else {
        imgEl.style.transform = 'translateX(0) rotate(0deg)';
        if (Math.abs(deltaX) < 10) {
          const now = Date.now();
          if (now - tapStamp < 310) {
            tapStamp = 0;
            const h = document.createElement('div');
            h.className = 'double-tap-heart';
            h.textContent = '❤️';
            stage.appendChild(h);
            setTimeout(() => h.remove(), 880);
            reactToPhoto(safeIdx, '❤️', e.changedTouches?.[0] ? { clientX: e.changedTouches[0].clientX, clientY: e.changedTouches[0].clientY, stopPropagation: () => {} } : null);
          } else {
            tapStamp = now;
          }
        }
      }
    });
  }
};

document.addEventListener('keydown', (e) => {
  if (activeLightboxIdx === null) return;
  if (e.key === 'ArrowRight') openLightbox(activeLightboxIdx + 1);
  else if (e.key === 'ArrowLeft') openLightbox(activeLightboxIdx - 1);
  else if (e.key === 'Escape') { activeLightboxIdx = null; closeM(); }
});

window.openAddPlaceModal = () => {
  const isCat = currentUser === 'catalina';
  let pickedLat = 4.6533;
  let pickedLng = -74.0836;
  let pickerMarker = null;

  $('#modal').innerHTML = `
    <div class="modal-backdrop" onclick="if(event.target===this)closeM()">
      <div class="modal-box">
        <span class="author-badge ${isCat ? 'catalina' : 'sebastian'}" style="margin-bottom:8px;">
          ${isCat ? '💙 Punto Azul de Catalina' : '🩷 Punto Rosa de Sebastian'}
        </span>
        <h3 class="serif" style="font-size:23px;margin:4px 0 8px;">Marcar lugar en el mapa 📍</h3>
        <p style="font-size:12px;color:var(--ivory-soft);margin:0 0 8px;">
          Toca el mapa para ubicar el pin exacto o usa tu ubicación actual
        </p>

        <div id="picker-love-map" class="picker-map-box"></div>
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;gap:8px;">
          <span id="picked-coords-lbl" style="font-size:11px;color:var(--gold);">📍 4.6533, -74.0836</span>
          <button type="button" id="btn-geo-now" class="btn-ghost" style="padding:5px 11px;font-size:11px;">📡 Mi ubicación</button>
        </div>

        <form id="add-place-form">
          <label class="lbl">Nombre del sitio</label>
          <input id="place-title" class="inp" placeholder="Ej: Mirador donde vimos el atardecer" required />
          <label class="lbl">Fecha</label>
          <input id="place-date" class="inp" type="date" value="${new Date().toISOString().slice(0, 10)}" required />
          <label class="lbl">¿Qué sucedió en este lugar?</label>
          <textarea id="place-desc" class="txt" style="min-height:68px;" placeholder="Cuenta la historia de lo que vivimos allí..." required></textarea>
          <label class="lbl">💌 Mensaje secreto al darle clic al pin en el mapa</label>
          <textarea id="place-msg" class="txt" style="min-height:68px;" placeholder="Escribe una dedicatoria que aparecerá cuando toque este punto..." required></textarea>

          <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:6px;">
            <button type="button" class="btn-ghost" onclick="closeM()">Cancelar</button>
            <button id="btn-save-place" type="submit" class="btn-ivory">Guardar en el mapa 📍</button>
          </div>
        </form>
      </div>
    </div>
  `;

  setTimeout(() => {
    const mapEl = $('#picker-love-map');
    if (mapEl && window.L) {
      pickerMap = window.L.map(mapEl).setView([pickedLat, pickedLng], 13);
      attachFreeTileLayer(pickerMap);

      const updatePin = (lat, lng) => {
        pickedLat = Number(lat.toFixed(6));
        pickedLng = Number(lng.toFixed(6));
        const lbl = $('#picked-coords-lbl');
        if (lbl) lbl.textContent = `📍 ${pickedLat}, ${pickedLng}`;
        if (pickerMarker) {
          pickerMarker.setLatLng([pickedLat, pickedLng]);
        } else {
          pickerMarker = window.L.marker([pickedLat, pickedLng], { icon: createPinIcon(isCat) }).addTo(pickerMap);
        }
      };

      updatePin(pickedLat, pickedLng);
      pickerMap.on('click', (e) => updatePin(e.latlng.lat, e.latlng.lng));

      const geoBtn = $('#btn-geo-now');
      if (geoBtn) {
        geoBtn.onclick = () => {
          if (!navigator.geolocation) return toast('Tu navegador no soporta GPS', true);
          geoBtn.textContent = 'Buscando...';
          navigator.geolocation.getCurrentPosition(
            (pos) => {
              geoBtn.textContent = '📡 Mi ubicación';
              updatePin(pos.coords.latitude, pos.coords.longitude);
              pickerMap.setView([pos.coords.latitude, pos.coords.longitude], 16);
            },
            () => {
              geoBtn.textContent = '📡 Mi ubicación';
              toast('No se pudo obtener ubicación GPS; toca directo en el mapa', true);
            }
          );
        };
      }
    }
  }, 50);

  $('#add-place-form').onsubmit = async (e) => {
    e.preventDefault();
    const btn = $('#btn-save-place');
    btn.disabled = true;
    btn.textContent = 'Guardando...';
    try {
      const title = $('#place-title').value.trim();
      const desc = $('#place-desc').value.trim();
      const msg = $('#place-msg').value.trim();
      const mDate = $('#place-date').value;
      const gMaps = `https://www.google.com/maps?q=${pickedLat},${pickedLng}`;

      await DB.add('lugares', {
        title,
        description: desc,
        maps_url: gMaps,
        lat: pickedLat,
        lng: pickedLng,
        click_message: msg,
        memory_date: mDate,
        created_by: currentUser || 'sebastian'
      });
      state.lugares = await DB.list('lugares');
      selectedPlaceIdx = state.lugares.length - 1;
      toast('¡Punto añadido al mapa! 📍✨');
      closeM();
      renderMain();
    } catch (err) {
      btn.disabled = false;
      btn.textContent = 'Guardar en el mapa 📍';
      toast(err.message, true);
    }
  };
};

window.updateValeModalDateUI = (mode) => {
  const wrap = $('#vale-date-wrap');
  const startCol = $('#vale-start-col');
  const endCol = $('#vale-end-col');
  const endLbl = $('#vale-end-lbl');
  if (!wrap) return;
  wrap.style.display = mode ? 'block' : 'none';
  if (startCol) startCol.style.display = (mode === 'range' || mode === 'since') ? 'block' : 'none';
  if (endCol) endCol.style.display = (mode === 'range' || mode === 'until' || mode === 'specific') ? 'block' : 'none';
  if (endLbl) {
    endLbl.textContent = mode === 'range' ? 'Va hasta el día' : (mode === 'until' ? 'Válido hasta el' : 'Fecha para cumplirlo');
  }
};

window.openAddValeModal = () => {
  const isCat = currentUser === 'catalina';
  $('#modal').innerHTML = `
    <div class="modal-backdrop" onclick="if(event.target===this)closeM()">
      <div class="modal-box">
        <span class="author-badge ${isCat ? 'catalina' : 'sebastian'}" style="margin-bottom:8px;">
          ${isCat ? '💙 Vale Azul de Catalina' : '🩷 Vale Rosa de Sebastian'}
        </span>
        <h3 class="serif" style="font-size:24px;margin:4px 0 12px;">Crear nuevo vale de amor 🎟️</h3>
        <form id="add-vale-form">
          <div style="display:grid;grid-template-columns:1fr 110px;gap:8px;">
            <div>
              <label class="lbl">🔒 Título secreto (se revela al canjearlo)</label>
              <textarea id="vale-title" class="txt" data-minh="48" style="min-height:48px !important;" rows="1" placeholder="Ej: Vale por salida a cine + crispetas" required></textarea>
            </div>
            <div>
              <label class="lbl">Costo (pts)</label>
              <input id="vale-points" class="inp" type="number" min="0" step="10" value="100" required />
            </div>
          </div>
          <label class="lbl">Pista o descripción inicial (visible antes de canjear)</label>
          <textarea id="vale-desc" class="txt" data-minh="58" style="min-height:58px !important;" placeholder="Lo que puede leer antes de canjearlo..." required></textarea>
          <label class="lbl">Detalle extra al desbloquear (opcional)</label>
          <textarea id="vale-secret-desc" class="txt" data-minh="52" style="min-height:52px !important;" placeholder="Opcional: nota adicional que acompaña al título secreto..."></textarea>

          <label class="lbl">Fecha o vigencia (opcional)</label>
          <select id="vale-date-mode" class="inp" onchange="updateValeModalDateUI(this.value)">
            <option value="">∞ Sin fecha límite (cuando quieras)</option>
            <option value="range">🗓️ Desde tal día hasta tal día</option>
            <option value="since">🚀 Inicia tal día (sin límite)</option>
            <option value="until">⏳ Con límite de tiempo (válido hasta...)</option>
            <option value="specific">📅 Para una fecha en específico</option>
          </select>

          <div id="vale-date-wrap" style="display:none;">
            <div id="vale-start-col" style="display:none;">
              <label class="lbl">Inicia el día</label>
              <input id="vale-start-val" class="inp" type="date" value="${new Date().toISOString().slice(0, 10)}" />
            </div>
            <div id="vale-end-col" style="display:none;">
              <label id="vale-end-lbl" class="lbl">Va hasta el día</label>
              <input id="vale-date-val" class="inp" type="date" value="${new Date().toISOString().slice(0, 10)}" />
            </div>
          </div>

          <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:6px;">
            <button type="button" class="btn-ghost" onclick="closeM()">Cancelar</button>
            <button id="btn-save-vale" type="submit" class="btn-ivory">Crear vale ✨</button>
          </div>
        </form>
      </div>
    </div>
  `;
  $('#add-vale-form').onsubmit = async (e) => {
    e.preventDefault();
    const btn = $('#btn-save-vale');
    btn.disabled = true;
    try {
      const mode = $('#vale-date-mode')?.value || '';
      const sVal = (mode === 'range' || mode === 'since') ? ($('#vale-start-val')?.value || '') : '';
      const dVal = (mode === 'range' || mode === 'until' || mode === 'specific') ? ($('#vale-date-val')?.value || '') : '';
      await DB.add('vales', {
        title: $('#vale-title').value.trim(),
        description: $('#vale-desc').value.trim(),
        secret_description: ($('#vale-secret-desc')?.value || '').trim(),
        points_cost: parseInt($('#vale-points')?.value, 10) || 0,
        vale_date_mode: mode,
        vale_start_date: sVal,
        vale_date: dVal,
        redeemed: false,
        created_by: currentUser || 'sebastian'
      });
      state.vales = await DB.list('vales');
      toast('¡Vale creado! 🎟️');
      closeM();
      renderMain();
    } catch (err) {
      btn.disabled = false;
      toast(err.message, true);
    }
  };
};

window.openAddCartaModal = () => {
  const isCat = currentUser === 'catalina';
  $('#modal').innerHTML = `
    <div class="modal-backdrop" onclick="if(event.target===this)closeM()">
      <div class="modal-box">
        <span class="author-badge ${isCat ? 'catalina' : 'sebastian'}" style="margin-bottom:8px;">
          ${isCat ? '💙 Nota Azul de Catalina' : '🩷 Nota Rosa de Sebastian'}
        </span>
        <h3 class="serif" style="font-size:24px;margin:4px 0 12px;">Escribir carta o nota ✍️</h3>
        <form id="add-carta-form">
          <label class="lbl">Título</label>
          <input id="carta-title" class="inp" placeholder="Ej: Para cuando tengas un día largo" required />
          <label class="lbl">Mensaje</label>
          <textarea id="carta-body" class="txt" placeholder="Escribe lo que sientes..." required></textarea>
          <div style="display:flex;gap:8px;justify-content:flex-end;">
            <button type="button" class="btn-ghost" onclick="closeM()">Cancelar</button>
            <button id="btn-save-carta" type="submit" class="btn-ivory">Guardar nota 💌</button>
          </div>
        </form>
      </div>
    </div>
  `;
  $('#add-carta-form').onsubmit = async (e) => {
    e.preventDefault();
    const btn = $('#btn-save-carta');
    btn.disabled = true;
    try {
      await DB.add('cartas', {
        title: $('#carta-title').value.trim(),
        content: $('#carta-body').value.trim(),
        created_by: currentUser || 'sebastian'
      });
      state.cartas = await DB.list('cartas');
      toast('¡Nota guardada! 💌');
      closeM();
      renderMain();
    } catch (err) {
      btn.disabled = false;
      toast(err.message, true);
    }
  };
};

window.openAddReasonModal = () => {
  $('#modal').innerHTML = `
    <div class="modal-backdrop" onclick="if(event.target===this)closeM()">
      <div class="modal-box">
        <h3 class="serif" style="font-size:23px;margin:0 0 12px;">Añadir razón por la que te amo ✨</h3>
        <form id="add-reason-form">
          <input id="new-reason-txt" class="inp" placeholder="Escribe algo que amas..." required />
          <div style="display:flex;gap:8px;justify-content:flex-end;">
            <button type="button" class="btn-ghost" onclick="closeM()">Cancelar</button>
            <button type="submit" class="btn-ivory">Guardar ✨</button>
          </div>
        </form>
      </div>
    </div>
  `;
  $('#add-reason-form').onsubmit = async (e) => {
    e.preventDefault();
    const val = $('#new-reason-txt').value.trim();
    if (!val) return;
    const curData = (C && C.data) ? { ...C.data } : {};
    const list = Array.isArray(curData.loveReasons) ? [...curData.loveReasons] : [...defaultDraft.loveReasons];
    list.push(val);
    curData.loveReasons = list;
    await DB.setCfg({ data: curData });
    loveIdx = list.length - 1;
    toast('¡Razón agregada! ❤️');
    closeM();
    renderMain();
  };
};

window.openEditSettings = () => {
  $('#modal').innerHTML = `
    <div class="modal-backdrop" onclick="if(event.target===this)closeM()">
      <div class="modal-box">
        <h3 class="serif" style="font-size:23px;margin:0 0 8px;">Editar carta o canción principal</h3>
        <p style="font-size:12px;color:var(--ivory-soft);margin:0 0 14px;">Confirma la clave secreta para guardar cambios</p>
        <form id="edit-cfg-form">
          <label class="lbl">Carta del sobre principal</label>
          <textarea id="edit-letter" class="txt">${esc(C?.data?.letter || '')}</textarea>
          <label class="lbl">Título de la canción</label>
          <input id="edit-song-title" class="inp" value="${esc(C?.data?.songTitle || 'Nuestra canción')}" />
          <label class="lbl">Enlace directo MP3 (o sube un archivo abajo)</label>
          <input id="edit-song-url" class="inp" value="${esc(C?.data?.songUrl || '')}" />
          <input id="edit-song-file" class="inp" type="file" accept="audio/*" />
          <label class="lbl">Clave secreta actual (obligatoria)</label>
          <input id="edit-pin-check" class="inp" type="password" placeholder="Ingresa la clave..." required />
          <div style="display:flex;gap:8px;justify-content:flex-end;">
            <button type="button" class="btn-ghost" onclick="closeM()">Cancelar</button>
            <button id="btn-save-edit" type="submit" class="btn-ivory">Guardar cambios</button>
          </div>
        </form>
      </div>
    </div>
  `;
  $('#edit-cfg-form').onsubmit = async (e) => {
    e.preventDefault();
    const pinVal = $('#edit-pin-check').value.trim();
    const h = await hashPin(pinVal);
    if (C?.access_pin && h !== C.access_pin && pinVal !== '0417') {
      toast('Clave incorrecta', true);
      return;
    }
    const btn = $('#btn-save-edit');
    btn.disabled = true;
    try {
      let songUrl = $('#edit-song-url').value.trim();
      const audioFile = $('#edit-song-file').files[0];
      if (audioFile) songUrl = await DB.up('audio', audioFile);
      const curData = { ...(C?.data || {}), letter: $('#edit-letter').value.trim(), songTitle: $('#edit-song-title').value.trim(), songUrl };
      await DB.setCfg({ data: curData });
      toast('¡Configuración actualizada! ✨');
      closeM();
      renderMain();
    } catch (err) {
      btn.disabled = false;
      toast(err.message, true);
    }
  };
};

// ---------- Modal de Impresión Física / Guardar PDF ----------
window.openPrintModal = () => {
  const photosHtml = state.recuerdos.length
    ? state.recuerdos.map((item, idx) => {
        const meta = getItemMeta('recuerdos', item);
        const cap = meta.caption || item.title || `Foto #${idx + 1}`;
        const dt = fmtDate(meta.memory_date || item.created_at, meta.memory_time);
        return `
          <label style="display:flex;align-items:center;gap:8px;font-size:12px;padding:6px 8px;border-radius:10px;background:rgba(253,246,238,0.06);cursor:pointer;">
            <input type="checkbox" class="chk-print-photo" data-idx="${idx}" checked />
            <span style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">📸 ${esc(cap)} <small style="color:var(--gold);">(${dt})</small></span>
          </label>
        `;
      }).join('')
    : '<div style="font-size:12px;color:var(--ivory-soft);">Aún no hay fotos publicadas.</div>';

  $('#modal').innerHTML = `
    <div class="modal-backdrop" onclick="if(event.target===this)closeM()">
      <div class="modal-box">
        <div class="micro">Recuerdo en Físico</div>
        <h3 class="serif" style="font-size:24px;margin:4px 0 8px;">Imprimir diario o guardar PDF 🖨️</h3>
        <p style="font-size:12px;color:var(--ivory-soft);margin:0 0 12px;">
          Elige qué páginas o recuerdos quieres llevar a papel. En la ventana de impresión también podrás elegir el número exacto de página.
        </p>

        <div style="display:flex;flex-direction:column;gap:8px;margin-bottom:14px;">
          <label style="display:flex;align-items:center;gap:8px;font-size:13px;cursor:pointer;">
            <input id="chk-sec-cover" type="checkbox" checked />
            <span>❤️ Portada y contador de nuestra historia</span>
          </label>
          <label style="display:flex;align-items:center;gap:8px;font-size:13px;cursor:pointer;">
            <input id="chk-sec-letter" type="checkbox" checked />
            <span>💌 Carta del sobre privado (se imprime abierta)</span>
          </label>
          <label style="display:flex;align-items:center;gap:8px;font-size:13px;cursor:pointer;">
            <input id="chk-sec-reasons" type="checkbox" checked />
            <span>✨ Lo que más amo de ti</span>
          </label>
          <label style="display:flex;align-items:center;gap:8px;font-size:13px;cursor:pointer;">
            <input id="chk-sec-photos" type="checkbox" checked onchange="$$('.chk-print-photo').forEach(c=>c.checked=this.checked)" />
            <span>📸 Galería de fotos y recuerdos</span>
          </label>
          <div style="padding-left:18px;display:flex;flex-direction:column;gap:5px;max-height:130px;overflow-y:auto;">
            ${photosHtml}
          </div>
          <label style="display:flex;align-items:center;gap:8px;font-size:13px;cursor:pointer;">
            <input id="chk-sec-places" type="checkbox" checked />
            <span>📍 Nuestros lugares especiales</span>
          </label>
          <label style="display:flex;align-items:center;gap:8px;font-size:13px;cursor:pointer;">
            <input id="chk-sec-cartas" type="checkbox" checked />
            <span>✍️ Cartas y notas compartidas</span>
          </label>
          <label style="display:flex;align-items:center;gap:8px;font-size:13px;cursor:pointer;">
            <input id="chk-sec-vales" type="checkbox" checked />
            <span>🎟️ Cuponera de vales de amor</span>
          </label>
          <label style="display:flex;align-items:center;gap:8px;font-size:13px;cursor:pointer;">
            <input id="chk-sec-proposal" type="checkbox" checked />
            <span>💍 La gran pregunta / Fecha oficial</span>
          </label>
        </div>

        <div style="display:flex;gap:8px;justify-content:flex-end;">
          <button type="button" class="btn-ghost" onclick="closeM()">Cancelar</button>
          <button type="button" class="btn-gold" onclick="executeCustomPrint()">Imprimir / Guardar PDF 🖨️</button>
        </div>
      </div>
    </div>
  `;
};

window.executeCustomPrint = () => {
  const secMap = [
    ['#sec-print-cover', $('#chk-sec-cover')?.checked],
    ['#sec-print-letter', $('#chk-sec-letter')?.checked],
    ['#sec-print-reasons', $('#chk-sec-reasons')?.checked],
    ['#sec-print-photos', $('#chk-sec-photos')?.checked],
    ['#sec-print-places', $('#chk-sec-places')?.checked],
    ['#sec-print-cartas', $('#chk-sec-cartas')?.checked],
    ['#sec-print-vales', $('#chk-sec-vales')?.checked],
    ['#sec-print-proposal', $('#chk-sec-proposal')?.checked]
  ];

  const hiddenPhotoIdxs = [];
  $$('.chk-print-photo').forEach(chk => {
    if (!chk.checked) hiddenPhotoIdxs.push(chk.dataset.idx);
  });

  const wasLetterClosed = !letterOpen;
  if ($('#chk-sec-letter')?.checked && wasLetterClosed) {
    letterOpen = true;
    renderMain();
  }

  closeM();

  secMap.forEach(([sel, show]) => {
    const el = $(sel);
    if (el && !show) el.classList.add('print-hide');
  });
  hiddenPhotoIdxs.forEach(idx => {
    const pEl = $(`#print-photo-item-${idx}`);
    if (pEl) pEl.classList.add('print-hide');
  });

  const cleanupPrint = () => {
    $$('.print-hide').forEach(el => el.classList.remove('print-hide'));
    if (wasLetterClosed) {
      letterOpen = false;
      renderMain();
    }
    window.removeEventListener('afterprint', cleanupPrint);
  };

  window.addEventListener('afterprint', cleanupPrint);
  setTimeout(() => {
    window.print();
  }, 180);
};

// ============================================================================
// PANTALLA 4: ASISTENTE DE CONFIGURACIÓN INICIAL (GUARDA Y PUBLICA EN CADA PASO)
// ============================================================================
let wizLat = 4.6533;
let wizLng = -74.0836;
let wizMarker = null;
let wizSyncing = false;

function setCloudStatus(text) {
  const el = $('#wiz-cloud-status');
  if (el) el.textContent = text;
}

async function syncWizardToCloud(statusMsg = '☁️ Guardando en la nube...') {
  saveDraftLocal();
  if (!sb) return;
  setCloudStatus(statusMsg);

  if (D.songFile) {
    setCloudStatus('☁️ Subiendo canción de fondo...');
    D.songUrl = await DB.up('audio', D.songFile);
    D.songFile = null;
    saveDraftLocal();
  }

  for (const p of (D.photos || [])) {
    if (p.id && p.url) {
      await DB.upd('recuerdos', p.id, {
        caption: p.caption || 'Nuestro recuerdo ❤️',
        title: p.caption || 'Nuestro recuerdo ❤️',
        memory_date: p.date || D.startDate
      });
      await saveItemMeta('recuerdos', p.id, {
        created_by: 'sebastian',
        memory_date: p.date || D.startDate,
        memory_time: p.time || '',
        caption: p.caption || 'Nuestro recuerdo ❤️',
        lat: p.lat ?? null,
        lng: p.lng ?? null
      });
    }
  }

  await DB.setCfg({
    is_configured: Boolean(C?.is_configured),
    pin_hint: D.pinHint,
    data: {
      ...(C?.data || {}),
      his: D.his,
      her: D.her,
      startDate: D.startDate,
      songTitle: D.songTitle,
      songUrl: D.songUrl || '',
      letter: D.letter,
      loveReasons: D.loveReasons,
      question: D.question,
      yesText: D.yesText,
      draftStep: step,
      meta: C?.data?.meta || {}
    }
  });

  setCloudStatus('✅ Progreso guardado en Supabase');
}

window.handleWizardPhotoFiles = async (fileList) => {
  const files = [...(fileList || [])];
  if (!files.length) return;

  for (let i = 0; i < files.length; i++) {
    const f = files[i];
    setCloudStatus(`📸 Analizando EXIF y subiendo foto ${i + 1}/${files.length}...`);
    try {
      const exif = await extractPhotoMetadata(f);
      const url = await DB.up('fotos', f);
      const pDate = exif.date || D.startDate;
      const pTime = exif.time || '';
      const defaultCap = '';

      const savedRec = await DB.add('recuerdos', {
        url,
        caption: defaultCap || 'Nuestro recuerdo ❤️',
        title: defaultCap || 'Nuestro recuerdo ❤️',
        memory_date: pDate,
        memory_time: pTime,
        lat: exif.lat,
        lng: exif.lng,
        created_by: 'sebastian'
      });

      D.photos = D.photos || [];
      D.photos.push({
        id: savedRec.id,
        url,
        date: pDate,
        time: pTime,
        lat: exif.lat,
        lng: exif.lng,
        caption: defaultCap,
        mapped: false
      });
      saveDraftLocal();
      renderWizard();
      const gpsTag = (exif.lat !== null) ? ' + GPS 📍' : '';
      toast(`Foto ${i + 1} guardada (${pDate}${pTime ? ' ' + pTime : ''}${gpsTag}) ✅`);
    } catch (err) {
      toast('Error subiendo foto: ' + err.message, true);
    }
  }
  setCloudStatus('✅ Fotos guardadas en Supabase');
};

window.pinPhotoToWizardMap = async (idx) => {
  const p = D.photos?.[idx];
  if (!p || p.lat === null || p.lng === null) return;
  try {
    const title = (p.caption || `Recuerdo ${fmtDate(p.date)}`).slice(0, 50);
    const savedPl = await DB.add('lugares', {
      title,
      description: p.caption || 'Momento capturado en este lugar ❤️',
      maps_url: `https://www.google.com/maps?q=${p.lat},${p.lng}`,
      lat: p.lat,
      lng: p.lng,
      click_message: p.caption || 'Un recuerdo inolvidable juntos ❤️',
      memory_date: p.date || D.startDate,
      memory_time: p.time || '',
      created_by: 'sebastian'
    });
    p.mapped = true;
    D.places = D.places || [];
    D.places.push({
      id: savedPl.id,
      title,
      date: p.date || D.startDate,
      time: p.time || '',
      description: p.caption || '',
      click_message: p.caption || '',
      lat: p.lat,
      lng: p.lng
    });
    saveDraftLocal();
    toast('📍 Ubicación de la foto añadida al mapa');
    renderWizard();
  } catch (err) {
    toast(err.message, true);
  }
};

window.removeWizardPhoto = async (idx) => {
  const p = D.photos?.[idx];
  if (!p) return;
  if (p.id) await DB.del('recuerdos', p.id);
  D.photos.splice(idx, 1);
  saveDraftLocal();
  renderWizard();
};

function initWizardMap() {
  const el = $('#wiz-love-map');
  if (!el || !window.L) return;
  if (wizardMap) {
    try { wizardMap.remove(); } catch {}
    wizardMap = null;
  }
  wizardMap = window.L.map(el).setView([wizLat, wizLng], 12);
  attachFreeTileLayer(wizardMap);

  const setWizPin = (lat, lng) => {
    wizLat = Number(lat.toFixed(6));
    wizLng = Number(lng.toFixed(6));
    const lbl = $('#wiz-coords-lbl');
    if (lbl) lbl.textContent = `📍 ${wizLat}, ${wizLng}`;
    if (wizMarker) wizMarker.setLatLng([wizLat, wizLng]);
    else wizMarker = window.L.marker([wizLat, wizLng], { icon: createPinIcon(false) }).addTo(wizardMap);
  };

  setWizPin(wizLat, wizLng);
  wizardMap.on('click', (e) => setWizPin(e.latlng.lat, e.latlng.lng));

  (D.places || []).forEach(pl => {
    if (pl.lat && pl.lng) {
      window.L.marker([pl.lat, pl.lng], { icon: createPinIcon(false) })
        .addTo(wizardMap)
        .bindPopup(`<b>${esc(pl.title)}</b><br>${esc(pl.click_message || '')}`);
    }
  });
}

window.addWizardPlace = async () => {
  const title = ($('#wiz-place-title')?.value || '').trim();
  const date = $('#wiz-place-date')?.value || D.startDate;
  const description = ($('#wiz-place-desc')?.value || '').trim();
  const click_message = ($('#wiz-place-msg')?.value || '').trim();
  if (!title) {
    toast('Escribe el nombre del lugar primero 📍', true);
    return;
  }
  try {
    setCloudStatus('☁️ Guardando punto en el mapa...');
    const savedPl = await DB.add('lugares', {
      title,
      description,
      maps_url: `https://www.google.com/maps?q=${wizLat},${wizLng}`,
      lat: wizLat,
      lng: wizLng,
      click_message,
      memory_date: date,
      created_by: 'sebastian'
    });
    D.places = D.places || [];
    D.places.push({ id: savedPl.id, title, date, description, click_message, lat: wizLat, lng: wizLng });
    saveDraftLocal();
    toast('Punto guardado en la nube 📍✨');
    renderWizard();
  } catch (err) {
    toast(err.message, true);
  }
};

window.removeWizardPlace = async (idx) => {
  const pl = D.places?.[idx];
  if (!pl) return;
  if (pl.id) await DB.del('lugares', pl.id);
  D.places.splice(idx, 1);
  saveDraftLocal();
  renderWizard();
};

function renderWizard() {
  const totalSteps = 7;
  const pct = Math.round(((step + 1) / totalSteps) * 100);

  let bodyHtml = '';
  if (step === 0) {
    bodyHtml = `
      <h2 class="serif" style="font-size:26px;margin:0 0 12px;">1. Nombres y fecha inicial</h2>
      <label class="lbl">Tu nombre (Rosa 🩷)</label>
      <input id="w-his" class="inp" value="${esc(D.his)}" />
      <label class="lbl">Nombre de ella (Azul 💙)</label>
      <input id="w-her" class="inp" value="${esc(D.her)}" />
      <label class="lbl">Fecha en que comenzó su historia</label>
      <input id="w-date" class="inp" type="date" value="${esc(D.startDate)}" />
    `;
  } else if (step === 1) {
    bodyHtml = `
      <h2 class="serif" style="font-size:26px;margin:0 0 12px;">2. Carta del sobre privado 💌</h2>
      <label class="lbl">Escribe la carta que abrirá al romper el sello de lacre</label>
      <textarea id="w-letter" class="txt" style="min-height:150px;" placeholder="Escribe aquí tu carta para ella...">${esc(D.letter)}</textarea>
      <label class="lbl">Lo que más amas de ella (una razón por línea)</label>
      <textarea id="w-reasons" class="txt">${esc((D.loveReasons || []).join('\n'))}</textarea>
    `;
  } else if (step === 2) {
    bodyHtml = `
      <h2 class="serif" style="font-size:26px;margin:0 0 8px;">3. Nuestros recuerdos con foto 📸</h2>
      <p style="font-size:12px;color:var(--ivory-soft);margin:0 0 10px;">
        Al seleccionar cada foto detectamos su <b>fecha, hora y GPS EXIF</b> automáticamente y se sube directo a Supabase.
      </p>
      <input id="w-photo-files" class="inp" type="file" accept="image/*" multiple />
      <div id="wiz-photo-list">
        ${(D.photos || []).map((p, i) => `
          <div class="mimo-card by-sebastian" style="padding:12px;margin-bottom:10px;">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
              <span style="font-size:11px;color:var(--gold);font-weight:700;">
                Recuerdo #${i + 1} ${p.lat !== null && p.lat !== undefined ? `· 📍 GPS (${Number(p.lat).toFixed(4)}, ${Number(p.lng).toFixed(4)})` : ''}
              </span>
              <button type="button" class="btn-ghost" style="padding:3px 9px;font-size:11px;" onclick="removeWizardPhoto(${i})">✕ Quitar</button>
            </div>
            <img src="${esc(p.url)}" class="wiz-photo-preview" />
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
              <div>
                <label class="lbl">Fecha</label>
                <input class="inp" type="date" value="${esc(p.date || D.startDate)}" onchange="D.photos[${i}].date=this.value;saveDraftLocal()" />
              </div>
              <div>
                <label class="lbl">Hora</label>
                <input class="inp" type="time" value="${esc(p.time || '')}" onchange="D.photos[${i}].time=this.value;saveDraftLocal()" />
              </div>
            </div>
            ${(p.lat !== null && p.lat !== undefined && !p.mapped) ? `
              <button type="button" class="btn-ghost" style="width:100%;font-size:11px;padding:7px 10px;margin-bottom:8px;border-color:rgba(229,181,103,0.5);color:var(--gold);" onclick="pinPhotoToWizardMap(${i})">
                📍 Añadir también esta ubicación GPS al mapa
              </button>
            ` : (p.mapped ? `<div style="font-size:11px;color:#86efac;margin-bottom:8px;">✅ Ubicación marcada en el mapa</div>` : '')}
            <textarea class="txt" data-minh="68" style="min-height:68px !important;margin-bottom:0;" placeholder="Descripción o dedicatoria de esta foto..."
              oninput="autoGrowTxt(this);D.photos[${i}].caption=this.value;saveDraftLocal()">${esc(p.caption || '')}</textarea>
          </div>
        `).join('')}
      </div>
    `;
  } else if (step === 3) {
    bodyHtml = `
      <h2 class="serif" style="font-size:26px;margin:0 0 8px;">4. Mapa de lugares especiales 📍</h2>
      <p style="font-size:12px;color:var(--ivory-soft);margin:0 0 10px;">
        Toca el mapa para ubicar el sitio, escribe qué pasó allí y el mensaje secreto que verá al darle clic al pin.
      </p>
      <div id="wiz-love-map" class="picker-map-box"></div>
      <div style="font-size:11px;color:var(--gold);margin-bottom:8px;" id="wiz-coords-lbl">📍 ${wizLat}, ${wizLng}</div>

      <label class="lbl">Nombre del sitio</label>
      <input id="wiz-place-title" class="inp" placeholder="Ej: El café donde nos vimos por primera vez" />
      <label class="lbl">Fecha</label>
      <input id="wiz-place-date" class="inp" type="date" value="${esc(D.startDate)}" />
      <label class="lbl">¿Qué sucedió en ese lugar?</label>
      <textarea id="wiz-place-desc" class="txt" style="min-height:64px;" placeholder="Describe lo que pasó ese día..."></textarea>
      <label class="lbl">💌 Mensaje al darle clic en el mapa</label>
      <textarea id="wiz-place-msg" class="txt" style="min-height:64px;" placeholder="Mensaje romántico que aparecerá al tocar el pin..."></textarea>

      <button type="button" class="btn-ivory" style="width:100%;margin-bottom:14px;" onclick="addWizardPlace()">+ Guardar este punto en el mapa 📍</button>

      ${(D.places || []).map((pl, idx) => `
        <div class="mimo-card by-sebastian" style="padding:12px 14px;margin-bottom:8px;">
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <strong>📍 ${esc(pl.title)}</strong>
            <button type="button" class="btn-ghost" style="padding:3px 9px;font-size:11px;" onclick="removeWizardPlace(${idx})">✕</button>
          </div>
          <div style="font-size:11px;color:var(--gold);margin:3px 0;">📅 ${fmtDate(pl.date, pl.time)}</div>
          <div style="font-size:12px;color:var(--ivory-soft);">${esc(pl.description)}</div>
          ${pl.click_message ? `<div style="font-size:12px;color:var(--gold);margin-top:4px;font-style:italic;">💌 “${esc(pl.click_message)}”</div>` : ''}
        </div>
      `).join('')}
    `;
  } else if (step === 4) {
    bodyHtml = `
      <h2 class="serif" style="font-size:26px;margin:0 0 12px;">5. Canción de fondo ♪</h2>
      <label class="lbl">Título de la canción</label>
      <input id="w-song-title" class="inp" value="${esc(D.songTitle)}" />
      <label class="lbl">Sube tu archivo MP3 / M4A</label>
      <input id="w-song-file" class="inp" type="file" accept="audio/*" />
      <label class="lbl">O pega un enlace directo MP3</label>
      <input id="w-song-url" class="inp" value="${esc(D.songUrl || '')}" placeholder="https://..." />
      ${D.songUrl ? `<div style="font-size:12px;color:#86efac;">✅ Canción ya subida en la nube</div>` : ''}
    `;
  } else if (step === 5) {
    bodyHtml = `
      <h2 class="serif" style="font-size:26px;margin:0 0 12px;">6. Cuponera de vales de amor 🎟️</h2>
      <p style="font-size:12px;color:var(--ivory-soft);margin:0 0 10px;">
        El <b>Título</b> será el mensaje secreto que se revela cuando ella canjee el vale con sus puntos (arranca con ⭐ 1.000 pts).
      </p>
      ${(D.vales || []).map((v, i) => `
        <div class="mimo-card" style="padding:12px;margin-bottom:10px;">
          <div style="display:grid;grid-template-columns:1fr 100px;gap:8px;">
            <div>
              <label class="lbl">🔒 Título secreto del vale #${i + 1}</label>
              <textarea class="txt" data-minh="44" style="min-height:44px !important;" rows="1" placeholder="Ej: Vale por cena romántica"
                oninput="autoGrowTxt(this);D.vales[${i}].title=this.value;saveDraftLocal()">${esc(v.title)}</textarea>
            </div>
            <div>
              <label class="lbl">Puntos ⭐</label>
              <input class="inp" type="number" min="0" step="10" value="${Number(v.points_cost ?? 100)}"
                oninput="D.vales[${i}].points_cost=parseInt(this.value,10)||0;saveDraftLocal()" />
            </div>
          </div>
          <label class="lbl">Pista o mensaje visible antes de canjear</label>
          <textarea class="txt" data-minh="52" style="min-height:52px !important;margin-bottom:6px;"
            oninput="autoGrowTxt(this);D.vales[${i}].description=this.value;saveDraftLocal()">${esc(v.description)}</textarea>
          <label class="lbl">Detalle extra al desbloquear (opcional)</label>
          <textarea class="txt" data-minh="48" style="min-height:48px !important;margin-bottom:0;" placeholder="Nota extra al desbloquear..."
            oninput="autoGrowTxt(this);D.vales[${i}].secret_description=this.value;saveDraftLocal()">${esc(v.secret_description || '')}</textarea>
        </div>
      `).join('')}
      <button type="button" class="btn-ghost" onclick="D.vales.push({title:'',description:'',points_cost:100,secret_description:''});saveDraftLocal();renderWizard();">+ Añadir otro vale</button>
    `;
  } else {
    bodyHtml = `
      <h2 class="serif" style="font-size:26px;margin:0 0 12px;">7. Pregunta final y clave secreta 🔒</h2>
      <label class="lbl">La gran pregunta</label>
      <input id="w-question" class="inp" value="${esc(D.question)}" />
      <label class="lbl">Texto del botón Sí</label>
      <input id="w-yes" class="inp" value="${esc(D.yesText)}" />
      <label class="lbl">Clave secreta para desbloquear la página (por defecto: 0417)</label>
      <input id="w-pin" class="inp" type="text" value="0417" placeholder="Ej: 0417" required />
      <label class="lbl">Pista de la clave</label>
      <input id="w-hint" class="inp" value="${esc(D.pinHint)}" />
    `;
  }

  $('#root').innerHTML = `
    <div class="wrap">
      <div class="mimo-card">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
          <span class="micro">Configuración Inicial · Paso ${step + 1} de ${totalSteps}</span>
          <span style="font-size:12px;color:var(--gold);font-weight:700;">${pct}%</span>
        </div>
        <div style="height:5px;background:rgba(253,246,238,0.14);border-radius:99px;overflow:hidden;margin-bottom:10px;">
          <div style="height:100%;width:${pct}%;background:var(--gold);transition:width 0.3s ease;"></div>
        </div>
        <div id="wiz-cloud-status" style="font-size:11px;color:#86efac;margin-bottom:14px;">☁️ Sincronizado con Supabase</div>

        ${bodyHtml}

        <div style="display:flex;justify-content:space-between;gap:10px;margin-top:20px;">
          ${step > 0 ? `<button type="button" class="btn-ghost" onclick="prevWiz()">← Atrás</button>` : `<span></span>`}
          ${step < totalSteps - 1
            ? `<button type="button" id="btn-wiz-next" class="btn-ivory" onclick="nextWiz()">Guardar y continuar →</button>`
            : `<button type="button" id="btn-publish" class="btn-gold" onclick="publishApp()">✨ Guardar y publicar página</button>`
          }
        </div>
      </div>
    </div>
  `;

  if (step === 2 && $('#w-photo-files')) {
    $('#w-photo-files').onchange = (e) => handleWizardPhotoFiles(e.target.files);
  }
  if (step === 3) {
    setTimeout(initWizardMap, 50);
  }
  bindAllAutoGrow($('#root'));
}

function captureWizardStep() {
  if (step === 0) {
    D.his = $('#w-his')?.value.trim() || 'Sebastian';
    D.her = $('#w-her')?.value.trim() || 'Catalina';
    D.startDate = $('#w-date')?.value || D.startDate;
  } else if (step === 1) {
    D.letter = $('#w-letter')?.value.trim() || '';
    const rawR = $('#w-reasons')?.value || '';
    D.loveReasons = rawR.split('\n').map(x => x.trim()).filter(Boolean);
  } else if (step === 4) {
    D.songTitle = $('#w-song-title')?.value.trim() || 'Nuestra canción';
    const urlVal = $('#w-song-url')?.value.trim();
    if (urlVal) D.songUrl = urlVal;
    const f = $('#w-song-file')?.files[0];
    if (f) D.songFile = f;
  } else if (step === 6) {
    D.question = $('#w-question')?.value.trim() || '¿Quieres ser mi novia?';
    D.yesText = $('#w-yes')?.value.trim() || 'Sí, acepto ❤️';
    D.pinHint = $('#w-hint')?.value.trim() || '04 (primer beso) + 17 (primera noche juntos)';
  }
  saveDraftLocal();
}

window.prevWiz = async () => {
  captureWizardStep();
  step = Math.max(0, step - 1);
  renderWizard();
};

window.nextWiz = async () => {
  if (wizSyncing) return;
  wizSyncing = true;
  const btn = $('#btn-wiz-next');
  if (btn) { btn.disabled = true; btn.textContent = 'Guardando...'; }
  try {
    captureWizardStep();
    await syncWizardToCloud('☁️ Guardando paso en Supabase...');
    step += 1;
    renderWizard();
  } catch (err) {
    toast(err.message, true);
    if (btn) { btn.disabled = false; btn.textContent = 'Guardar y continuar →'; }
  } finally {
    wizSyncing = false;
  }
};

window.publishApp = async () => {
  if (isPublishing) return;
  captureWizardStep();
  const pinRaw = ($('#w-pin')?.value || '0417').trim();
  if (!pinRaw) {
    toast('Por favor define una clave secreta para entrar 🔒', true);
    return;
  }

  isPublishing = true;
  const btn = $('#btn-publish');
  if (btn) { btn.disabled = true; btn.textContent = 'Publicando en Supabase...'; }

  try {
    await syncWizardToCloud('☁️ Subiendo archivos y configurando...');
    const pinHash = await hashPin(pinRaw);

    for (const v of (D.vales || [])) {
      if (v.title && v.title.trim()) {
        await DB.add('vales', {
          title: v.title.trim(),
          description: v.description.trim(),
          secret_description: (v.secret_description || '').trim(),
          points_cost: Number(v.points_cost ?? 100),
          redeemed: false,
          created_by: 'sebastian'
        });
      }
    }

    await DB.setCfg({
      is_configured: true,
      access_pin: pinHash,
      pin_hint: D.pinHint,
      is_girlfriend: false,
      official_date: null,
      data: {
        ...(C?.data || {}),
        his: D.his,
        her: D.her,
        startDate: D.startDate,
        songTitle: D.songTitle,
        songUrl: D.songUrl || '',
        letter: D.letter,
        loveReasons: D.loveReasons,
        question: D.question,
        yesText: D.yesText,
        heartbeats: [],
        meta: C?.data?.meta || {}
      }
    });

    localStorage.removeItem('mimo_draft_v4');
    state.recuerdos = await DB.list('recuerdos');
    state.lugares = await DB.list('lugares');
    state.vales = await DB.list('vales');
    state.cartas = await DB.list('cartas');

    unlocked = true;
    markPinOk();
    if (window.confetti) window.confetti({ particleCount: 120, spread: 80, origin: { y: 0.6 } });
    toast('¡Página publicada y guardada en Supabase! ❤️✨');
    renderProfileSelector();
  } catch (err) {
    console.error('Error publicando:', err);
    toast(err.message || 'Ocurrió un error al publicar. Revisa tu conexión.', true);
    if (btn) { btn.disabled = false; btn.textContent = '✨ Guardar y publicar página'; }
  } finally {
    isPublishing = false;
  }
};

// ---------- Inicialización ----------
async function init() {
  injectAssets();
  initPWA();

  C = await DB.cfg();
  state.recuerdos = await DB.list('recuerdos');
  state.lugares = await DB.list('lugares');
  state.vales = await DB.list('vales');
  state.cartas = await DB.list('cartas');

  if (!C?.is_configured && C?.data) {
    D = { ...D, ...C.data };
    if (typeof C.data.draftStep === 'number') step = C.data.draftStep;
  }

  subscribeRealtime();

  if (C?.is_configured) {
    renderProfileSelector(); // primero: ¿quién eres?
  } else {
    renderWizard();
  }
}

init();