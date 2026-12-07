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
const fmtDate = d => {
  if (!d) return '';
  try {
    const dt = d.length === 10 ? new Date(d + 'T12:00:00') : new Date(d);
    if (isNaN(dt)) return esc(d);
    return dt.toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' });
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

window.closeM = () => {
  if (pickerMap) {
    try { pickerMap.remove(); } catch {}
    pickerMap = null;
  }
  const m = $('#modal');
  if (m) m.innerHTML = '';
};

// ---------- Inyección de fuentes, Leaflet Maps, librerías y estilos Mimo Gift ----------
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
    html, body {
      margin: 0; padding: 0; min-height: 100vh;
      font-family: var(--sans);
      color: var(--ivory);
      background: radial-gradient(circle at 20% 10%, #a32c30 0%, #7c1d21 42%, #4a0e13 100%) fixed;
      overflow-x: hidden;
    }

    /* Partículas bokeh flotantes */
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

    /* Tipografía editorial */
    .serif { font-family: var(--serif); }
    .italic { font-style: italic; }
    .micro {
      font-size: 11px; letter-spacing: 0.18em; text-transform: uppercase;
      color: var(--gold); font-weight: 600;
    }

    /* Tarjetas Mimo Glass */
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

    /* Código de color Catalina (Azul) vs Sebastian (Rosa) */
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

    /* Scroll Reveal */
    .reveal {
      opacity: 0;
      transform: translateY(30px) scale(0.97);
      transition: opacity 0.7s cubic-bezier(0.22, 1, 0.36, 1), transform 0.7s cubic-bezier(0.22, 1, 0.36, 1);
    }
    .reveal.visible {
      opacity: 1;
      transform: translateY(0) scale(1);
    }

    /* Botones */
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

    /* Inputs y formularios */
    .inp, .txt {
      width: 100%; background: rgba(24, 4, 7, 0.58);
      border: 1px solid rgba(253, 246, 238, 0.22);
      color: var(--ivory); border-radius: 14px; padding: 12px 14px;
      font-family: var(--sans); font-size: 14px; outline: none;
      margin-bottom: 10px;
    }
    .inp:focus, .txt:focus { border-color: var(--gold); }
    .txt { min-height: 88px; resize: vertical; }
    label.lbl { display: block; font-size: 12px; color: var(--ivory-soft); margin-bottom: 5px; font-weight: 600; }

    /* Barra superior y perfil */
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

    /* Reproductor Disco Dorado Mimo */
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

    /* Sobre con esquinas tipo visor y sello de lacre */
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

    /* Galería Polaroid Editorial */
    .photo-grid { display: grid; grid-template-columns: 1fr; gap: 18px; }
    .polaroid-card {
      border-radius: 20px; overflow: hidden; border: 1px solid var(--ivory-faint);
      background: rgba(34, 6, 10, 0.55); transition: transform 0.3s ease;
    }
    .polaroid-card img {
      width: 100%; max-height: 360px; object-fit: cover; display: block; cursor: zoom-in;
    }
    .polaroid-meta { padding: 14px 16px; }

    /* Mapa Interactivo Mimo Gift */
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

    /* Cupones / Vales */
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

    /* Botón evasivo */
    .question-arena {
      position: relative; min-height: 150px;
      display: flex; flex-direction: column; align-items: center; justify-content: center;
      padding: 16px 8px; overflow: hidden;
    }
    .btn-no-evasive {
      transition: transform 0.26s cubic-bezier(0.34, 1.56, 0.64, 1);
      position: relative; z-index: 5;
    }

    /* Pantalla bloqueo y selector */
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

    /* Botón flotante Te Extraño */
    .fab-miss {
      position: fixed; bottom: 18px; right: 18px; z-index: 40;
      background: linear-gradient(135deg, #fdf6ee, #f7dfbe);
      color: #7c1d21; border: none; border-radius: 999px;
      padding: 13px 18px; font-weight: 800; font-size: 13px;
      box-shadow: 0 12px 30px rgba(0,0,0,0.45);
      cursor: pointer; display: flex; align-items: center; gap: 7px;
      animation: pulseHalo 2.8s infinite;
    }

    /* Modal y Toast */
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
    try { swReg = await navigator.serviceWorker.register('./sw.js'); } catch {}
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

// ---------- Capa de datos blindada (auto-adapta columnas faltantes en Supabase) ----------
const DB = {
  async list(t) {
    if (sb) {
      const { data, error } = await sb.from(t).select('*').order('created_at', { ascending: true });
      if (!error && data) return data;
    }
    return LS('t_' + t) || [];
  },

  async add(t, r) {
    const fullRow = { ...r };
    const extraMeta = {
      created_by: fullRow.created_by || currentUser || 'sebastian',
      memory_date: fullRow.memory_date || fullRow.date || '',
      caption: fullRow.caption || fullRow.description || fullRow.title || '',
      description: fullRow.description || fullRow.caption || '',
      lat: fullRow.lat ?? null,
      lng: fullRow.lng ?? null,
      click_message: fullRow.click_message || '',
      maps_url: fullRow.maps_url || ''
    };

    if (sb) {
      let attemptRow = { ...fullRow };
      // Garantiza compatibilidad si la tabla usa 'title' o 'note' en lugar de 'caption'
      if (t === 'recuerdos' && !attemptRow.title && attemptRow.caption) {
        attemptRow.title = attemptRow.caption;
      }

      let data = null;
      let error = null;

      // Reintenta eliminando automáticamente cualquier columna que no exista en la tabla de Supabase
      for (let tries = 0; tries < 8; tries++) {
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
    if (sb) {
      const { error } = await sb.from(t).update(p).eq('id', id);
      if (error) throw new Error(error.message);
      return;
    }
    const a = LS('t_' + t) || [];
    const found = a.find(x => String(x.id) === String(id));
    if (found) Object.assign(found, p);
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

// Guarda metadatos completos (autor azul/rosa, fecha, coordenadas, mensaje secreto del pin)
async function saveItemMeta(table, id, meta) {
  try {
    const curData = (C && C.data) ? { ...C.data } : {};
    const allMeta = curData.meta ? { ...curData.meta } : {};
    allMeta[`${table}_${id}`] = meta;
    curData.meta = allMeta;
    await DB.setCfg({ data: curData });
  } catch (e) {
    console.warn('Meta sync:', e);
  }
}

function getItemMeta(table, item) {
  const fromCfg = C?.data?.meta?.[`${table}_${item.id}`] || {};
  return {
    created_by: item.created_by || fromCfg.created_by || 'sebastian',
    memory_date: item.memory_date || item.date || fromCfg.memory_date || '',
    caption: item.caption || fromCfg.caption || item.title || item.description || '',
    description: item.description || fromCfg.description || item.note || '',
    lat: item.lat ?? fromCfg.lat ?? null,
    lng: item.lng ?? fromCfg.lng ?? null,
    click_message: item.click_message || fromCfg.click_message || '',
    maps_url: item.maps_url || fromCfg.maps_url || ''
  };
}

// ---------- Estado global ----------
let C = null;
let unlocked = false;
let currentUser = sessionStorage.getItem('mimo_user') || null; // 'catalina' | 'sebastian'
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
  pinHint: 'Una fecha o palabra especial para los dos 💕',
  loveReasons: [
    'Tu sonrisa iluminando cada momento juntos',
    'La paz que siento cuando estoy contigo',
    'Tu forma tan única y bonita de ver la vida'
  ],
  photos: [], // { file?, url?, caption, date }
  places: [], // { title, description, date, lat, lng, click_message }
  vales: [
    { title: 'Vale por una cena romántica', description: 'Tú eliges el lugar o yo cocino tu plato favorito.' },
    { title: 'Vale por un masaje relajante', description: 'Sin límite de tiempo y con cero afanes.' },
    { title: 'Vale por una escapada sorpresa', description: 'Tú solo alistas una chaqueta y yo me encargo del plan.' },
    { title: 'Vale por "Hoy tienes toda la razón"', description: 'Comodín válido en cualquier momento, sin réplica.' }
  ],
  question: '¿Quieres ser mi novia?',
  yesText: 'Sí, acepto ❤️'
};

let D = { ...defaultDraft, ...(LS('mimo_draft_v3') || {}) };
const saveDraft = () => {
  const safeCopy = {
    ...D,
    photos: (D.photos || []).map(p => ({ url: p.url || '', caption: p.caption || '', date: p.date || '' }))
  };
  put('mimo_draft_v3', safeCopy);
};

// ---------- Audio de fondo continuo ----------
function setupAudio(url) {
  if (!url) return;
  if (bgAudio && bgAudio.src === url) return;
  if (bgAudio) bgAudio.pause();
  bgAudio = new Audio(url);
  bgAudio.loop = true;
  bgAudio.preload = 'auto';
  bgAudio.addEventListener('timeupdate', () => {
    const fill = $('#vinyl-fill');
    if (fill && bgAudio.duration) {
      fill.style.width = `${(bgAudio.currentTime / bgAudio.duration) * 100}%`;
    }
  });
  bgAudio.addEventListener('play', () => {
    isPlaying = true;
    const d = $('#vinyl-disc');
    const b = $('#vinyl-btn');
    if (d) d.classList.add('spin');
    if (b) b.textContent = '❚❚';
  });
  bgAudio.addEventListener('pause', () => {
    isPlaying = false;
    const d = $('#vinyl-disc');
    const b = $('#vinyl-btn');
    if (d) d.classList.remove('spin');
    if (b) b.textContent = '▶';
  });
}

function playMusicNow() {
  const url = C?.data?.songUrl || D.songUrl;
  if (!url) return;
  setupAudio(url);
  if (bgAudio) bgAudio.play().catch(err => console.warn('Autoplay diferido:', err));
}

window.toggleMusic = () => {
  const url = C?.data?.songUrl || D.songUrl;
  if (!url) { toast('No hay canción configurada aún'); return; }
  setupAudio(url);
  if (bgAudio.paused) bgAudio.play().catch(() => toast('Toca de nuevo para reproducir'));
  else bgAudio.pause();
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

// ---------- Suscripción en tiempo real a "Te extraño" y cambios ----------
function subscribeRealtime() {
  if (!sb) return;
  sb.channel('nuestra-historia-live')
    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'app_config', filter: 'id=eq.1' }, (payload) => {
      const prevBeats = C?.data?.heartbeats?.length || 0;
      C = payload.new;
      const newBeats = C?.data?.heartbeats || [];
      if (newBeats.length > prevBeats) {
        const last = newBeats[newBeats.length - 1];
        if (last && last.from !== currentUser) {
          const senderName = last.from === 'catalina' ? (C?.data?.her || 'Catalina') : (C?.data?.his || 'Sebastian');
          triggerLocalNotification(`💌 ${senderName} te extraña`, last.message || 'Te envió un latido de amor');
          toast(`💌 ${senderName}: "${last.message}"`);
        }
      }
      if (unlocked && currentUser) renderMain();
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'recuerdos' }, async () => {
      state.recuerdos = await DB.list('recuerdos');
      if (unlocked && currentUser) renderMain();
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'vales' }, async () => {
      state.vales = await DB.list('vales');
      if (unlocked && currentUser) renderMain();
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'lugares' }, async () => {
      state.lugares = await DB.list('lugares');
      if (unlocked && currentUser) renderMain();
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'cartas' }, async () => {
      state.cartas = await DB.list('cartas');
      if (unlocked && currentUser) renderMain();
    })
    .subscribe();
}

// ============================================================================
// PANTALLA 1: BLOQUEO CON CLAVE SECRETA
// ============================================================================
function renderLockScreen() {
  const his = C?.data?.his || 'Sebastian';
  const her = C?.data?.her || 'Catalina';
  const hint = C?.pin_hint || 'Ingresa nuestra clave secreta';

  $('#root').innerHTML = `
    <div class="lock-screen">
      <div class="mimo-card" style="width:100%;max-width:410px;text-align:center;padding:34px 24px;">
        <div class="micro" style="margin-bottom:8px;">Página de Amor Privada</div>
        <h1 class="serif" style="font-size:32px;margin:0 0 6px;">${esc(his)} <span class="italic" style="color:var(--gold);">&amp;</span> ${esc(her)}</h1>
        <p style="font-size:13px;color:var(--ivory-soft);margin:0 0 22px;">Un espacio creado solo para nosotros dos</p>

        <div class="heart-padlock">🔒</div>
        <p style="font-size:13px;color:var(--gold);margin:0 0 14px;">💡 Pista: ${esc(hint)}</p>

        <form id="unlock-form">
          <input id="pin-input" class="inp" type="password" inputmode="text" autocomplete="off"
            placeholder="Escribe la clave secreta..." style="text-align:center;font-size:17px;letter-spacing:0.12em;" required />
          <button type="submit" class="btn-ivory" style="width:100%;margin-top:6px;">
            Desbloquear nuestro mundo ✨
          </button>
        </form>
      </div>
    </div>
  `;

  $('#unlock-form').onsubmit = async (e) => {
    e.preventDefault();
    playMusicNow();

    const val = ($('#pin-input').value || '').trim();
    if (!val) return;
    const h = await hashPin(val);
    if (!C?.access_pin || h === C.access_pin) {
      unlocked = true;
      if (currentUser) renderMain();
      else renderProfileSelector();
    } else {
      const box = $('.mimo-card');
      box.classList.remove('shake');
      void box.offsetWidth;
      box.classList.add('shake');
      toast('Clave incorrecta, inténtalo de nuevo 🥺', true);
    }
  };
}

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
        <h2 class="serif" style="font-size:28px;margin:0 0 8px;">¿Quién está viendo la app hoy?</h2>
        <p style="font-size:13px;color:var(--ivory-soft);margin:0 0 6px;">
          Todo lo que subas o crees quedará marcado con tu color especial
        </p>

        <div class="profile-choice">
          <div class="profile-card cat" onclick="selectProfile('catalina')">
            <div style="font-size:38px;margin-bottom:8px;">💙</div>
            <div class="serif" style="font-size:22px;font-weight:700;color:#bae6fd;">${esc(her)}</div>
            <div style="font-size:11px;color:#7dd3fc;margin-top:6px;">Recuerdos en Azul</div>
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

window.selectProfile = (who) => {
  currentUser = who;
  sessionStorage.setItem('mimo_user', who);
  playMusicNow();
  renderMain();
};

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
  window.L.tileLayer('https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png', {
    attribution: '&copy; OpenStreetMap'
  }).addTo(mainMap);

  const bounds = [];
  state.lugares.forEach((l, idx) => {
    const meta = getItemMeta('lugares', l);
    const lat = parseFloat(meta.lat);
    const lng = parseFloat(meta.lng);
    if (!isNaN(lat) && !isNaN(lng)) {
      const isCatItem = meta.created_by === 'catalina';
      const marker = window.L.marker([lat, lng], { icon: createPinIcon(isCatItem) }).addTo(mainMap);
      const msgText = meta.click_message || meta.description || l.description || '';
      const dateStr = fmtDate(meta.memory_date || l.created_at);
      marker.bindPopup(`
        <div style="min-width:190px;max-width:240px;">
          <div style="font-size:10px;text-transform:uppercase;letter-spacing:0.12em;color:#e5b567;font-weight:700;">
            ${isCatItem ? `💙 ${esc(her)}` : `🩷 ${esc(his)}`} · ${esc(dateStr)}
          </div>
          <div style="font-family:'Playfair Display',serif;font-size:16px;font-weight:700;margin:3px 0 5px;">
            📍 ${esc(l.title)}
          </div>
          ${meta.description ? `<div style="font-size:12px;opacity:0.88;margin-bottom:6px;">${esc(meta.description)}</div>` : ''}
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

  box.innerHTML = `
    <div class="place-reveal-box ${isCatItem ? 'by-catalina' : 'by-sebastian'}">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:6px;">
        <span style="font-size:11px;color:var(--gold);font-weight:700;">📅 ${fmtDate(meta.memory_date || l.created_at)}</span>
        <span class="author-badge ${isCatItem ? 'catalina' : 'sebastian'}">${isCatItem ? `💙 ${esc(her)}` : `🩷 ${esc(his)}`}</span>
      </div>
      <h3 class="serif" style="font-size:20px;margin:0 0 6px;">📍 ${esc(l.title)}</h3>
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

// ============================================================================
// PANTALLA 3: EXPERIENCIA PRINCIPAL MIMO GIFT + DIARIO DE AMOR
// ============================================================================
function renderMain() {
  const cfgData = C?.data || {};
  const his = cfgData.his || 'Sebastian';
  const her = cfgData.her || 'Catalina';
  const isOfficial = Boolean(C?.is_girlfriend);
  const counterStart = isOfficial ? (C?.official_date || cfgData.startDate) : (cfgData.startDate || C?.created_at);
  const counterLabel = isOfficial ? 'Juntos oficialmente desde hace' : 'Nuestra historia comenzó hace';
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
      <!-- Barra superior con perfil activo y notificaciones -->
      <div class="top-bar">
        <button class="user-pill ${isCat ? 'catalina' : 'sebastian'}" onclick="renderProfileSelector()" title="Cambiar perfil">
          ${isCat ? `💙 ${esc(her)}` : `🩷 ${esc(his)}`} ▾
        </button>
        <div style="display:flex;gap:6px;align-items:center;">
          ${!notifGranted ? `<button class="btn-ghost" style="padding:6px 11px;font-size:11px;" onclick="requestPushPermission()">🔔 Activar avisos</button>` : `<span style="font-size:11px;color:var(--gold);padding-right:6px;">🔔 Activo</span>`}
          <button class="btn-ghost" style="padding:6px 11px;font-size:11px;" onclick="openMissYouModal()">💌 Te extraño</button>
        </div>
      </div>

      ${!isStandalone ? `
        <div class="mimo-card" style="padding:12px 16px;font-size:12px;display:flex;align-items:center;justify-content:space-between;gap:10px;border-color:rgba(229,181,103,0.4);">
          <span>📲 En Safari toca <b>Compartir (⬆️) → "Agregar a inicio"</b> para fijarla como app nativa.</span>
        </div>
      ` : ''}

      ${lastReceived ? `
        <div class="mimo-card reveal ${lastReceived.from === 'catalina' ? 'by-catalina' : 'by-sebastian'}" style="padding:14px 18px;display:flex;align-items:center;justify-content:space-between;gap:12px;">
          <div>
            <div class="micro" style="font-size:10px;">💌 Latido recibido de ${esc(partnerName)}</div>
            <div style="font-size:14px;font-weight:600;margin-top:3px;">"${esc(lastReceived.message)}"</div>
            <div style="font-size:11px;color:var(--ivory-soft);margin-top:2px;">${fmtTime(lastReceived.at)}</div>
          </div>
          <button class="btn-ivory" style="padding:8px 14px;font-size:12px;" onclick="sendQuickBeat('¡Yo también te extraño muchísimo! 🥺❤️')">Responder</button>
        </div>
      ` : ''}

      <!-- Cabecera y Contador en vivo Mimo Gift -->
      <header class="reveal" style="text-align:center;padding:12px 6px 20px;">
        <div class="micro" style="margin-bottom:8px;">Nuestra Historia</div>
        <h1 class="serif" style="font-size:38px;line-height:1.15;margin:0 0 12px;font-weight:700;">
          ${esc(his)} <span class="italic" style="color:var(--gold);font-weight:400;">&amp;</span> ${esc(her)}
        </h1>
        <p class="serif italic" style="font-size:17px;color:var(--ivory-soft);margin:0 0 6px;">${counterLabel}</p>
        <div id="counter-main" class="serif italic" style="font-size:24px;font-weight:600;color:var(--ivory);">Calculando...</div>
        <div id="counter-sub" style="font-size:14px;letter-spacing:0.14em;color:var(--gold);margin-top:4px;font-weight:600;">00h 00m 00s</div>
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
      <section class="envelope-box reveal">
        <span class="corner tl"></span><span class="corner tr"></span>
        <span class="corner bl"></span><span class="corner br"></span>
        <div class="micro">Mensaje Privado</div>
        ${!letterOpen ? `
          <div class="wax-seal" onclick="toggleLetter(true)" title="Toca para romper el sello">❤️</div>
          <button class="btn-ghost" style="letter-spacing:0.14em;font-size:11px;text-transform:uppercase;" onclick="toggleLetter(true)">
            Abrir carta
          </button>
        ` : `
          <div class="letter-paper">
            ${esc(cfgData.letter || 'Desde que llegaste a mi vida todo tiene más sentido. Gracias por cada risa, cada mirada y cada momento juntos.')}
            <div style="margin-top:16px;text-align:right;">
              <button class="btn-ghost" style="color:#7c1d21;border-color:rgba(124,29,33,0.3);font-size:12px;" onclick="toggleLetter(false)">
                Cerrar carta
              </button>
            </div>
          </div>
        `}
      </section>

      <!-- Tarjeta editorial "Lo que más amo de..." -->
      <section class="mimo-card reveal" style="text-align:center;">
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

      <!-- Módulo "Te extraño" directo -->
      <section class="mimo-card reveal" style="text-align:center;">
        <div class="micro" style="margin-bottom:6px;">Conexión Instantánea</div>
        <h2 class="serif" style="font-size:23px;margin:0 0 8px;">¿Pensando en ${esc(partnerName)}?</h2>
        <p style="font-size:13px;color:var(--ivory-soft);margin:0 0 16px;">
          Envíale una notificación directa a su celular con un toque
        </p>
        <div style="display:flex;flex-wrap:wrap;justify-content:center;gap:8px;">
          <button class="btn-ivory" onclick="sendQuickBeat('Te extraño mucho 🥺💌')">💌 Te extraño</button>
          <button class="btn-ghost" onclick="sendQuickBeat('Necesito un abrazo tuyo 🫂')">🫂 Necesito un abrazo</button>
          <button class="btn-ghost" onclick="openMissYouModal()">✍️ Mensaje personalizado</button>
        </div>
      </section>

      <!-- Galería de Fotos del Diario Compartido -->
      <section class="mimo-card reveal">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:14px;">
          <div>
            <div class="micro">Nuestros Recuerdos</div>
            <h2 class="serif" style="font-size:24px;margin:4px 0 0;">Galería de momentos</h2>
          </div>
          <button class="btn-ivory" style="padding:9px 15px;font-size:12px;" onclick="openAddPhotoModal()">+ Subir foto</button>
        </div>

        <div class="photo-grid">
          ${state.recuerdos.length === 0 ? `
            <p style="font-size:13px;color:var(--ivory-soft);text-align:center;padding:18px 0;">
              Aún no hay fotos publicadas. ¡Sube la primera arriba! 📸
            </p>
          ` : state.recuerdos.map((item, idx) => {
            const meta = getItemMeta('recuerdos', item);
            const isCatItem = meta.created_by === 'catalina';
            const imgUrl = item.url || item.image_url || '';
            const caption = meta.caption || item.title || 'Recuerdo especial';
            const mDate = fmtDate(meta.memory_date || item.created_at);
            return `
              <article class="polaroid-card reveal ${isCatItem ? 'by-catalina' : 'by-sebastian'}">
                <img src="${esc(imgUrl)}" alt="${esc(caption)}" loading="lazy" onclick="openLightbox(${idx})" />
                <div class="polaroid-meta">
                  <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:6px;">
                    <span style="font-size:11px;color:var(--gold);font-weight:600;">📅 ${esc(mDate)}</span>
                    <span class="author-badge ${isCatItem ? 'catalina' : 'sebastian'}">
                      ${isCatItem ? `💙 ${esc(her)}` : `🩷 ${esc(his)}`}
                    </span>
                  </div>
                  <p style="margin:0;font-size:14px;line-height:1.5;color:var(--ivory);">${esc(caption)}</p>
                </div>
              </article>
            `;
          }).join('')}
        </div>
      </section>

      <!-- Mapa Interactivo de Lugares Especiales -->
      <section class="mimo-card reveal">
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
          return `
            <div class="mimo-card ${isCatItem ? 'by-catalina' : 'by-sebastian'}" style="padding:14px 16px;margin-bottom:10px;cursor:pointer;" onclick="focusPlaceOnMap(${idx})">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:4px;">
                <strong style="font-size:15px;">📍 ${esc(l.title)}</strong>
                <span class="author-badge ${isCatItem ? 'catalina' : 'sebastian'}">${isCatItem ? `💙 ${esc(her)}` : `🩷 ${esc(his)}`}</span>
              </div>
              <div style="font-size:11px;color:var(--gold);margin-bottom:4px;">📅 ${fmtDate(meta.memory_date || l.created_at)}</div>
              <p style="margin:0;font-size:13px;color:var(--ivory-soft);line-height:1.45;">${esc(meta.description || l.description || '')}</p>
            </div>
          `;
        }).join('')}
      </section>

      <!-- Cartas y Notas del Diario -->
      <section class="mimo-card reveal">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:14px;">
          <div>
            <div class="micro">Palabras del Corazón</div>
            <h2 class="serif" style="font-size:24px;margin:4px 0 0;">Cartas y notas</h2>
          </div>
          <button class="btn-ivory" style="padding:9px 15px;font-size:12px;" onclick="openAddCartaModal()">+ Escribir nota</button>
        </div>

        ${state.cartas.length === 0 ? `
          <p style="font-size:13px;color:var(--ivory-soft);text-align:center;padding:12px 0;">
            Aquí aparecerán las cartas y dedicatorias que se escriban el uno al otro ✍️
          </p>
        ` : state.cartas.map(c => {
          const meta = getItemMeta('cartas', c);
          const isCatItem = meta.created_by === 'catalina';
          return `
            <div class="mimo-card ${isCatItem ? 'by-catalina' : 'by-sebastian'}" style="padding:16px;margin-bottom:12px;">
              <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
                <strong class="serif" style="font-size:17px;">${esc(c.title || 'Nota de amor')}</strong>
                <span class="author-badge ${isCatItem ? 'catalina' : 'sebastian'}">${isCatItem ? `💙 ${esc(her)}` : `🩷 ${esc(his)}`}</span>
              </div>
              <p style="margin:0 0 8px;font-size:14px;line-height:1.6;white-space:pre-wrap;">${esc(c.content || c.body || meta.caption)}</p>
              <div style="font-size:11px;color:var(--ivory-soft);">${fmtDate(c.created_at)}</div>
            </div>
          `;
        }).join('')}
      </section>

      <!-- Cuponera de Vales de Amor -->
      <section class="mimo-card reveal">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:14px;">
          <div>
            <div class="micro">Cuponera Interactiva</div>
            <h2 class="serif" style="font-size:24px;margin:4px 0 0;">Vales de amor</h2>
          </div>
          <button class="btn-ivory" style="padding:9px 15px;font-size:12px;" onclick="openAddValeModal()">+ Crear vale</button>
        </div>

        ${state.vales.map(v => {
          const meta = getItemMeta('vales', v);
          const isCatItem = meta.created_by === 'catalina';
          const used = Boolean(v.redeemed || v.used);
          return `
            <div class="vale-ticket ${isCatItem ? 'by-catalina' : 'by-sebastian'}">
              <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;margin-bottom:6px;">
                <strong class="serif" style="font-size:18px;">🎟️ ${esc(v.title)}</strong>
                <span class="author-badge ${isCatItem ? 'catalina' : 'sebastian'}">${isCatItem ? `💙 ${esc(her)}` : `🩷 ${esc(his)}`}</span>
              </div>
              <p style="margin:0 0 12px;font-size:13px;color:var(--ivory-soft);line-height:1.5;">${esc(meta.description || v.description || '')}</p>
              ${used
                ? `<span class="vale-stamp">CANJEADO ✨</span>`
                : `<button class="btn-gold" onclick="redeemVale('${esc(v.id)}')">Canjear este vale ✨</button>`
              }
            </div>
          `;
        }).join('')}
      </section>

      <!-- Pregunta Final con botón "No" evasivo -->
      <section class="mimo-card reveal" style="text-align:center;padding:28px 20px;">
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
        </div>
      </section>

      <!-- Pie de página discreto -->
      <footer style="text-align:center;padding:10px 0 20px;font-size:12px;color:var(--ivory-soft);">
        Hecho con amor para ${esc(his)} &amp; ${esc(her)} ·
        <span style="text-decoration:underline;cursor:pointer;" onclick="openEditSettings()">Editar configuración</span>
      </footer>
    </div>

    <button class="fab-miss" onclick="openMissYouModal()">💌 Te extraño</button>
  `;

  startLiveCounter(counterStart);
  initScrollReveal();
  bindEvasiveNoButton();
  setTimeout(() => {
    initMainMap();
    renderSelectedPlaceCard();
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
    toast('¡Felicidades! Oficialmente novios ❤️🎉');
    renderMain();
  } catch (e) {
    toast(e.message, true);
  }
};

// ---------- Interacciones de Carta, Razones y Vales ----------
window.toggleLetter = (open) => { letterOpen = open; renderMain(); };
window.nextLoveReason = () => { loveIdx += 1; renderMain(); };

window.redeemVale = async (id) => {
  try {
    await DB.upd('vales', id, { redeemed: true });
    state.vales = await DB.list('vales');
    if (window.confetti) window.confetti({ particleCount: 80, spread: 65, origin: { y: 0.7 } });
    toast('¡Vale canjeado con éxito! ✨🎟️');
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
  setTimeout(() => { missCooldown = false; }, 15000);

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

// ---------- Modales Colaborativos (Subir Foto, Punto en el Mapa, Vale, Nota, Lightbox) ----------
window.openAddPhotoModal = () => {
  const isCat = currentUser === 'catalina';
  $('#modal').innerHTML = `
    <div class="modal-backdrop" onclick="if(event.target===this)closeM()">
      <div class="modal-box">
        <span class="author-badge ${isCat ? 'catalina' : 'sebastian'}" style="margin-bottom:8px;">
          ${isCat ? '💙 Subiendo como Catalina (Tarjeta Azul)' : '🩷 Subiendo como Sebastian (Tarjeta Rosa)'}
        </span>
        <h3 class="serif" style="font-size:24px;margin:4px 0 12px;">Nuevo recuerdo en el diario 📸</h3>
        <form id="add-photo-form">
          <label class="lbl">Selecciona una foto</label>
          <input id="new-photo-file" class="inp" type="file" accept="image/*" required />
          <label class="lbl">Fecha del momento</label>
          <input id="new-photo-date" class="inp" type="date" value="${new Date().toISOString().slice(0, 10)}" required />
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

  $('#add-photo-form').onsubmit = async (e) => {
    e.preventDefault();
    const btn = $('#btn-save-photo');
    const file = $('#new-photo-file').files[0];
    const mDate = $('#new-photo-date').value;
    const cap = $('#new-photo-cap').value.trim();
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
        created_by: currentUser || 'sebastian'
      });
      state.recuerdos = await DB.list('recuerdos');
      toast('¡Foto añadida al diario! 📸');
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
  const item = state.recuerdos[idx];
  if (!item) return;
  const meta = getItemMeta('recuerdos', item);
  const isCatItem = meta.created_by === 'catalina';
  const his = C?.data?.his || 'Sebastian';
  const her = C?.data?.her || 'Catalina';
  const imgUrl = item.url || item.image_url || '';

  $('#modal').innerHTML = `
    <div class="modal-backdrop" onclick="if(event.target===this)closeM()">
      <div class="modal-box" style="padding:14px;">
        <img src="${esc(imgUrl)}" style="width:100%;max-height:66vh;object-fit:contain;border-radius:16px;display:block;background:#120204;" />
        <div style="padding:12px 4px 4px;">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
            <span style="font-size:12px;color:var(--gold);font-weight:600;">📅 ${fmtDate(meta.memory_date || item.created_at)}</span>
            <span class="author-badge ${isCatItem ? 'catalina' : 'sebastian'}">${isCatItem ? `💙 ${esc(her)}` : `🩷 ${esc(his)}`}</span>
          </div>
          <p style="margin:0 0 12px;font-size:15px;line-height:1.55;">${esc(meta.caption || item.title || '')}</p>
          <div style="text-align:right;">
            <button class="btn-ivory" style="padding:8px 16px;font-size:12px;" onclick="closeM()">Cerrar</button>
          </div>
        </div>
      </div>
    </div>
  `;
};

// Modal para añadir un punto en el mapa con fecha, historia y mensaje secreto al darle clic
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
      window.L.tileLayer('https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png', {
        attribution: '&copy; OpenStreetMap'
      }).addTo(pickerMap);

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
          <label class="lbl">Título del vale</label>
          <input id="vale-title" class="inp" placeholder="Ej: Vale por un postre sorpresa" required />
          <label class="lbl">¿En qué consiste?</label>
          <textarea id="vale-desc" class="txt" placeholder="Describe qué incluye este comodín..." required></textarea>
          <div style="display:flex;gap:8px;justify-content:flex-end;">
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
      await DB.add('vales', {
        title: $('#vale-title').value.trim(),
        description: $('#vale-desc').value.trim(),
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
    if (C?.access_pin && h !== C.access_pin) {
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

// ============================================================================
// PANTALLA 4: ASISTENTE DE CONFIGURACIÓN INICIAL (7 PASOS CON MAPA)
// ============================================================================
let wizLat = 4.6533;
let wizLng = -74.0836;
let wizMarker = null;

function initWizardMap() {
  const el = $('#wiz-love-map');
  if (!el || !window.L) return;
  if (wizardMap) {
    try { wizardMap.remove(); } catch {}
    wizardMap = null;
  }
  wizardMap = window.L.map(el).setView([wizLat, wizLng], 12);
  window.L.tileLayer('https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png', {
    attribution: '&copy; OpenStreetMap'
  }).addTo(wizardMap);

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

  // Dibujar pines ya añadidos en el wizard
  (D.places || []).forEach(pl => {
    if (pl.lat && pl.lng) {
      window.L.marker([pl.lat, pl.lng], { icon: createPinIcon(false) })
        .addTo(wizardMap)
        .bindPopup(`<b>${esc(pl.title)}</b><br>${esc(pl.click_message || '')}`);
    }
  });
}

window.addWizardPlace = () => {
  const title = ($('#wiz-place-title')?.value || '').trim();
  const date = $('#wiz-place-date')?.value || D.startDate;
  const description = ($('#wiz-place-desc')?.value || '').trim();
  const click_message = ($('#wiz-place-msg')?.value || '').trim();
  if (!title) {
    toast('Escribe el nombre del lugar primero 📍', true);
    return;
  }
  D.places = D.places || [];
  D.places.push({ title, date, description, click_message, lat: wizLat, lng: wizLng });
  saveDraft();
  toast('Punto añadido al mapa 📍✨');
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
      <h2 class="serif" style="font-size:26px;margin:0 0 12px;">3. Fotos con fecha y descripción 📸</h2>
      <p style="font-size:12px;color:var(--ivory-soft);margin:0 0 10px;">
        Se comprimen automáticamente para subir rápido desde iPhone o PC.
      </p>
      <input id="w-photo-files" class="inp" type="file" accept="image/*" multiple />
      <div id="w-photo-list">
        ${(D.photos || []).map((p, i) => `
          <div class="mimo-card" style="padding:12px;margin-bottom:10px;">
            <div style="font-size:12px;color:var(--gold);margin-bottom:6px;">Foto #${i + 1} ${p.file ? `(${esc(p.file.name)})` : ''}</div>
            <input class="inp" type="date" value="${esc(p.date || D.startDate)}" onchange="D.photos[${i}].date=this.value;saveDraft();" />
            <input class="inp" placeholder="Descripción o recuerdo de esta foto..." value="${esc(p.caption || '')}" oninput="D.photos[${i}].caption=this.value;saveDraft();" />
          </div>
        `).join('')}
      </div>
    `;
  } else if (step === 3) {
    bodyHtml = `
      <h2 class="serif" style="font-size:26px;margin:0 0 8px;">4. Lugares en el mapa 📍</h2>
      <p style="font-size:12px;color:var(--ivory-soft);margin:0 0 10px;">
        Toca el mapa para ubicar el punto, escribe qué pasó allí y el mensaje secreto al darle clic.
      </p>
      <div id="wiz-love-map" class="picker-map-box"></div>
      <div id="wiz-coords-lbl" style="font-size:11px;color:var(--gold);margin-bottom:8px;">📍 ${wizLat}, ${wizLng}</div>

      <input id="wiz-place-title" class="inp" placeholder="Nombre del lugar (Ej: Café donde nos vimos)" />
      <input id="wiz-place-date" class="inp" type="date" value="${esc(D.startDate)}" />
      <textarea id="wiz-place-desc" class="txt" style="min-height:62px;" placeholder="Lo que sucedió en este lugar..."></textarea>
      <textarea id="wiz-place-msg" class="txt" style="min-height:62px;" placeholder="💌 Mensaje especial cuando se le dé clic en el sitio..."></textarea>
      <button type="button" class="btn-gold" style="width:100%;justify-content:center;margin-bottom:12px;" onclick="addWizardPlace()">
        + Guardar este punto en el mapa 📍
      </button>

      ${(D.places || []).map((pl, idx) => `
        <div class="mimo-card by-sebastian" style="padding:10px 12px;margin-bottom:8px;font-size:12px;">
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <strong>📍 ${esc(pl.title)}</strong>
            <button type="button" class="btn-ghost" style="padding:3px 8px;font-size:10px;" onclick="D.places.splice(${idx},1);saveDraft();renderWizard();">Quitar</button>
          </div>
          <div style="color:var(--gold);font-size:11px;">📅 ${fmtDate(pl.date)}</div>
          <div style="margin-top:3px;">${esc(pl.description)}</div>
          ${pl.click_message ? `<div style="font-style:italic;color:#fbcfe8;margin-top:3px;">💌 “${esc(pl.click_message)}”</div>` : ''}
        </div>
      `).join('')}
    `;
  } else if (step === 4) {
    bodyHtml = `
      <h2 class="serif" style="font-size:26px;margin:0 0 12px;">5. Canción de fondo ♪</h2>
      <label class="lbl">Título de la canción</label>
      <input id="w-song-title" class="inp" value="${esc(D.songTitle)}" />
      <label class="lbl">Sube un archivo MP3 / M4A (hasta 15 MB)</label>
      <input id="w-song-file" class="inp" type="file" accept="audio/*" />
      <label class="lbl">O pega el enlace directo al archivo .mp3</label>
      <input id="w-song-url" class="inp" placeholder="https://.../cancion.mp3" value="${esc(D.songUrl)}" />
    `;
  } else if (step === 5) {
    bodyHtml = `
      <h2 class="serif" style="font-size:26px;margin:0 0 12px;">6. Vales de amor iniciales 🎟️</h2>
      <p style="font-size:12px;color:var(--ivory-soft);margin:0 0 10px;">Luego ambos podrán crear más vales desde la app.</p>
      <div id="w-vales-list">
        ${(D.vales || []).map((v, i) => `
          <div class="mimo-card" style="padding:12px;margin-bottom:8px;">
            <input class="inp" value="${esc(v.title)}" oninput="D.vales[${i}].title=this.value;saveDraft();" />
            <input class="inp" value="${esc(v.description)}" oninput="D.vales[${i}].description=this.value;saveDraft();" />
          </div>
        `).join('')}
      </div>
      <button type="button" class="btn-ghost" onclick="D.vales.push({title:'',description:''});saveDraft();renderWizard();">+ Añadir otro vale</button>
    `;
  } else if (step === 6) {
    bodyHtml = `
      <h2 class="serif" style="font-size:26px;margin:0 0 12px;">7. Clave secreta y Publicar 🔒</h2>
      <label class="lbl">Pregunta final</label>
      <input id="w-question" class="inp" value="${esc(D.question)}" />
      <label class="lbl">Asigna la clave secreta para entrar a la app</label>
      <input id="w-pin" class="inp" type="text" placeholder="Ej: 0417" required />
      <label class="lbl">Pista de la clave</label>
      <input id="w-hint" class="inp" value="${esc(D.pinHint)}" />
      <div id="publish-progress" style="font-size:13px;color:var(--gold);margin:10px 0;font-weight:600;"></div>
    `;
  }

  $('#root').innerHTML = `
    <div class="wrap">
      <div class="mimo-card">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
          <span class="micro">Configuración Inicial</span>
          <span style="font-size:12px;color:var(--gold);">Paso ${step + 1} de ${totalSteps}</span>
        </div>
        <div style="height:5px;background:rgba(253,246,238,0.15);border-radius:99px;overflow:hidden;margin-bottom:18px;">
          <div style="height:100%;width:${pct}%;background:var(--gold);transition:width 0.3s ease;"></div>
        </div>

        ${bodyHtml}

        <div style="display:flex;justify-content:space-between;gap:10px;margin-top:18px;">
          ${step > 0 ? `<button type="button" class="btn-ghost" onclick="wizardNav(-1)">← Atrás</button>` : `<span></span>`}
          ${step < totalSteps - 1
            ? `<button type="button" class="btn-ivory" onclick="wizardNav(1)">Siguiente →</button>`
            : `<button id="btn-final-publish" type="button" class="btn-ivory" onclick="publishApp()">Finalizar y Publicar ✨</button>`
          }
        </div>
      </div>
    </div>
  `;

  if (step === 2 && $('#w-photo-files')) {
    $('#w-photo-files').onchange = (e) => {
      const files = [...e.target.files];
      files.forEach(f => D.photos.push({ file: f, url: '', date: D.startDate, caption: '' }));
      renderWizard();
    };
  }
  if (step === 3) {
    setTimeout(initWizardMap, 50);
  }
}

function captureWizardStep() {
  if (step === 0) {
    D.his = ($('#w-his')?.value || 'Sebastian').trim();
    D.her = ($('#w-her')?.value || 'Catalina').trim();
    D.startDate = $('#w-date')?.value || D.startDate;
  } else if (step === 1) {
    D.letter = $('#w-letter')?.value || '';
    D.loveReasons = ($('#w-reasons')?.value || '').split('\n').map(s => s.trim()).filter(Boolean);
  } else if (step === 4) {
    D.songTitle = ($('#w-song-title')?.value || 'Nuestra canción').trim();
    const u = ($('#w-song-url')?.value || '').trim();
    if (/youtube\.com|youtu\.be/i.test(u)) {
      toast('⚠️ Los enlaces de YouTube no suenan directo; sube un MP3 o pega enlace .mp3', true);
    } else {
      D.songUrl = u;
    }
    const af = $('#w-song-file')?.files?.[0];
    if (af) D.songFile = af;
  } else if (step === 6) {
    D.question = ($('#w-question')?.value || '¿Quieres ser mi novia?').trim();
    D.pinHint = ($('#w-hint')?.value || '').trim();
  }
  saveDraft();
}

window.wizardNav = (dir) => {
  captureWizardStep();
  step = Math.max(0, Math.min(6, step + dir));
  renderWizard();
};

window.publishApp = async () => {
  if (isPublishing) return;
  captureWizardStep();

  const rawPin = ($('#w-pin')?.value || '').trim();
  if (!rawPin) {
    toast('Escribe una clave secreta antes de publicar 🔒', true);
    return;
  }

  isPublishing = true;
  const btn = $('#btn-final-publish');
  const prog = $('#publish-progress');
  if (btn) { btn.disabled = true; btn.textContent = 'Publicando...'; }

  try {
    // 1. Subir canción si seleccionó archivo
    let finalSongUrl = D.songUrl || '';
    if (D.songFile) {
      if (prog) prog.textContent = '1/5 Subiendo canción de fondo... ♪';
      finalSongUrl = await DB.up('audio', D.songFile);
    }

    // 2. Subir fotos y guardar en recuerdos (con auto-adaptación de columnas)
    if (prog) prog.textContent = `2/5 Guardando ${D.photos.length} fotos en la nube... 📸`;
    for (const p of D.photos) {
      let url = p.url;
      if (p.file) {
        url = await DB.up('fotos', p.file);
        p.url = url;
        p.file = null;
      }
      if (url) {
        await DB.add('recuerdos', {
          url,
          caption: p.caption || 'Nuestro recuerdo ❤️',
          title: p.caption || 'Nuestro recuerdo ❤️',
          memory_date: p.date || D.startDate,
          created_by: 'sebastian'
        });
      }
    }

    // 3. Guardar lugares en el mapa
    if (prog) prog.textContent = `3/5 Guardando ${(D.places || []).length} puntos del mapa... 📍`;
    for (const pl of (D.places || [])) {
      if (pl.title && pl.title.trim()) {
        await DB.add('lugares', {
          title: pl.title.trim(),
          description: (pl.description || '').trim(),
          maps_url: `https://www.google.com/maps?q=${pl.lat},${pl.lng}`,
          lat: pl.lat,
          lng: pl.lng,
          click_message: (pl.click_message || '').trim(),
          memory_date: pl.date || D.startDate,
          created_by: 'sebastian'
        });
      }
    }

    // 4. Guardar vales iniciales
    if (prog) prog.textContent = '4/5 Guardando cuponera de vales... 🎟️';
    for (const v of (D.vales || [])) {
      if (v.title && v.title.trim()) {
        await DB.add('vales', {
          title: v.title.trim(),
          description: (v.description || '').trim(),
          redeemed: false,
          created_by: 'sebastian'
        });
      }
    }

    // 5. Sellar app_config con upsert
    if (prog) prog.textContent = '5/5 Sellando app con tu clave secreta... 🔒';
    const hashed = await hashPin(rawPin);
    await DB.setCfg({
      is_configured: true,
      access_pin: hashed,
      pin_hint: D.pinHint,
      is_girlfriend: false,
      data: {
        his: D.his,
        her: D.her,
        startDate: D.startDate,
        songTitle: D.songTitle,
        songUrl: finalSongUrl,
        letter: D.letter,
        loveReasons: D.loveReasons,
        question: D.question,
        yesText: D.yesText,
        heartbeats: [],
        meta: C?.data?.meta || {}
      }
    });

    state.recuerdos = await DB.list('recuerdos');
    state.vales = await DB.list('vales');
    state.lugares = await DB.list('lugares');
    state.cartas = await DB.list('cartas');

    isPublishing = false;
    toast('¡App publicada con éxito! 🎉❤️');
    renderLockScreen();
  } catch (err) {
    isPublishing = false;
    if (btn) { btn.disabled = false; btn.textContent = 'Reintentar Publicar ✨'; }
    if (prog) prog.textContent = '⚠️ ' + err.message;
    toast(err.message, true);
  }
};

// ============================================================================
// ARRANQUE DE LA APLICACIÓN
// ============================================================================
(async function boot() {
  injectAssets();
  await initPWA();

  $('#root').innerHTML = `
    <div class="lock-screen">
      <div style="text-align:center;">
        <div class="heart-padlock">❤️</div>
        <p class="serif italic" style="font-size:18px;color:var(--ivory-soft);">Cargando nuestra historia...</p>
      </div>
    </div>
  `;

  try {
    C = await DB.cfg();
    if (C && C.is_configured) {
      const [rec, lug, val, car] = await Promise.all([
        DB.list('recuerdos'),
        DB.list('lugares'),
        DB.list('vales'),
        DB.list('cartas')
      ]);
      state.recuerdos = rec;
      state.lugares = lug;
      state.vales = val;
      state.cartas = car;
      subscribeRealtime();
      renderLockScreen();
    } else {
      renderWizard();
    }
  } catch (e) {
    console.error('Boot error:', e);
    renderWizard();
  }
})();
