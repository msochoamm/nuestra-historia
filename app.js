const SUPABASE_URL = 'https://lbwkisaqvqrjudsvnqta.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imxid2tpc2FxdnFyanVkc3ZucXRhIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTY2Mjk4MjgsImV4cCI6MjExMjIwNTgyOH0.XIikSyoa385VJw3B6TtwFNBFQ8GZUBidjQMFMQaKVmw';
const sb = (SUPABASE_URL && SUPABASE_ANON_KEY) ? supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY) : null;

const $ = s => document.querySelector(s);
const LS = k => JSON.parse(localStorage.getItem(k) || 'null');
const put = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { toast('Almacenamiento local lleno'); } };
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const fmt = d => d ? new Date(d).toLocaleString('es', { dateStyle: 'medium', timeStyle: 'short' }) : '';
const hash = async s => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map(b => b.toString(16).padStart(2, '0')).join('');
const H = h => { $('#root').innerHTML = h; window.lucide && lucide.createIcons(); };
const toast = m => { const d = document.createElement('div'); d.className = 'toast'; d.textContent = m; document.body.append(d); setTimeout(() => d.remove(), 2600); };
window.closeM = () => { $('#modal').innerHTML = ''; };

// ---------- Capa de datos (Supabase o localStorage) ----------
const DB = {
  async list(t) { if (sb) { const { data } = await sb.from(t).select('*').order('created_at'); return data || []; } return LS('t_' + t) || []; },
  async add(t, r) {
    if (sb) { const { data, error } = await sb.from(t).insert(r).select().single(); if (error) toast(error.message); return data; }
    r = { id: uid(), created_at: new Date().toISOString(), ...r }; const a = LS('t_' + t) || []; a.push(r); put('t_' + t, a); return r;
  },
  async upd(t, id, p) {
    if (sb) { await sb.from(t).update(p).eq('id', id); return; }
    const a = LS('t_' + t) || []; Object.assign(a.find(x => x.id == id), p); put('t_' + t, a);
  },
  async cfg() { if (sb) { const { data } = await sb.from('app_config').select('*').eq('id', 1).maybeSingle(); return data; } return LS('cfg'); },
  async setCfg(p) { if (sb) { const { error } = await sb.from('app_config').upsert({ id: 1, ...p }); if (error) toast(error.message); } else put('cfg', { id: 1, ...(LS('cfg') || {}), ...p }); },
  async up(bucket, file) {
    if (sb) {
      const n = uid() + '-' + file.name.replace(/[^\w.]/g, '_');
      const { error } = await sb.storage.from(bucket).upload(n, file); if (error) { toast(error.message); throw error; }
      return sb.storage.from(bucket).getPublicUrl(n).data.publicUrl;
    }
    return new Promise(r => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(file); });
  }
};

// ---------- Estado ----------
let C = null, tick = null, map = null, step = 0, tab = 'home';
let D = LS('draft') || {
  photos: [], pins: [], vales: [], use12: true,
  q: '¿Quieres ser mi novia?', yes: 'Sí', env: 'Ábrelo cuando estés sola 💌',
  nos: 'No\n¿Segura?\nPiénsalo bien 🥺\nEse botón está roto\nIntenta con el otro 😏'
};
const save = () => put('draft', D);

const span = (a, b) => { let s = Math.max(0, Math.floor((b - a) / 1000)); const d = Math.floor(s / 86400); s %= 86400; return `${d}d ${Math.floor(s / 3600)}h ${Math.floor(s % 3600 / 60)}m ${s % 60}s`; };
const startTick = (id, from) => { clearInterval(tick); const f = () => { const e = $('#' + id); if (e) e.textContent = span(new Date(from || Date.now()), new Date()); }; f(); tick = setInterval(f, 1000); };

async function boot() {
  C = await DB.cfg();
  if (!C || !C.is_configured) return wizard();
  C.data = C.data || {};
  if (localStorage.getItem('ok') !== C.access_pin) return lock();
  app();
}

// ---------- ESTADO 1: Asistente creador ----------
const F = (l, k, t = 'text') => `<label>${l}${t == 'area' ? `<textarea data-k="${k}" rows="6">${esc(D[k])}</textarea>` : `<input data-k="${k}" type="${t}" value="${esc(D[k])}">`}</label>`;
const S = [
  () => F('Mi nombre', 'me') + F('Su nombre', 'her') + F('Título de la portada', 'title') + F('Fecha y hora en que nos conocimos', 'met', 'datetime-local'),
  () => F('Texto exterior del sobre', 'env') + F('Cuerpo de la carta', 'letter', 'area') + F('Firma', 'sign'),
  () => `<label>Subir fotos<input type="file" id="ph" accept="image/*" multiple></label>` + D.photos.map((p, i) => `<div class="row"><img src="${p.url}"><div><input data-pi="${i}" data-pf="fecha" type="date" value="${p.fecha || ''}"><input data-pi="${i}" data-pf="pie" placeholder="Pie de foto" value="${esc(p.pie)}"></div></div>`).join(''),
  () => `<label>Audio MP3<input type="file" id="au1" accept="audio/*"></label>` + F('…o URL del audio', 'audio') + F('Título de la canción', 'song') + F('Letra completa', 'lyrics', 'area'),
  () => `<div id="map"></div><p class="sub">Toca el mapa para poner un pin</p>` + D.pins.map((p, i) => `<div class="row"><span>📍 ${esc(p.titulo)} ${esc(p.fecha || '')}</span><button class="ghost" data-dp="${i}">✕</button></div>`).join(''),
  () => `<div class="row"><input id="nv" placeholder="Vale por una cena"><button id="av">+</button></div>` + D.vales.map((v, i) => `<div class="row"><span>🎟️ ${esc(v)}</span><button class="ghost" data-dv="${i}">✕</button></div>`).join('') + `<label class="chk"><input type="checkbox" data-kc="use12" ${D.use12 ? 'checked' : ''}> Activar "12 meses sin repetir"</label>`,
  () => F('Pregunta final', 'q') + F('Texto del botón afirmativo', 'yes') + F('Frases del botón "No" (una por línea)', 'nos', 'area'),
  () => `<p>${esc(D.me)} 💗 ${esc(D.her)}</p><p>${D.photos.length} fotos · ${D.pins.length} lugares · ${D.vales.length} vales</p><div id="qr"></div><button id="pub">Finalizar y Publicar</button>`
];
const INIT = {
  4: () => mkMap('map', D.pins, ll => {
    const titulo = prompt('Título del lugar (ej. Dónde nos conocimos)'); if (!titulo) return;
    D.pins.push({ titulo, fecha: prompt('Fecha (AAAA-MM-DD)') || '', nota: prompt('Nota') || '', lat: ll.lat, lng: ll.lng }); save(); wizard();
  }),
  5: () => { $('#av').onclick = () => { const v = $('#nv').value.trim(); if (v) { D.vales.push(v); save(); wizard(); } }; },
  7: () => {
    new QRCode($('#qr'), { text: location.href.split('#')[0], width: 140, height: 140 });
    $('#pub').onclick = () => {
      $('#modal').innerHTML = `<div class="ov"><div><h3>🔒 Asigna la clave secreta para entrar a la app</h3>
      <input id="pk1" type="password" placeholder="PIN de 4 dígitos o contraseña">
      <input id="pk2" type="password" placeholder="Confirma la clave">
      <input id="pkh" placeholder="Pista de la clave (opcional)">
      <button id="pg">🔒 Guardar Clave y Publicar App</button><button class="ghost" onclick="closeM()">Cancelar</button></div></div>`;
      $('#pg').onclick = publish;
    };
  }
};

function wizard() {
  H(`<div class="bar"><i style="width:${(step + 1) * 12.5}%"></i></div><h2>Paso ${step + 1} de 8</h2>
  <section class="card">${S[step]()}</section>
  <div class="nav">${step ? '<button class="ghost" id="bk">Atrás</button>' : '<span></span>'}${step < 7 ? '<button id="nx">Siguiente</button>' : ''}</div>
  <button class="fab" id="pv">👁️ Vista Previa en Vivo</button>`);
  if ($('#bk')) $('#bk').onclick = () => { step--; wizard(); scrollTo(0, 0); };
  if ($('#nx')) $('#nx').onclick = () => { step++; wizard(); scrollTo(0, 0); };
  $('#pv').onclick = preview;
  INIT[step] && INIT[step]();
}

function preview() {
  $('#modal').innerHTML = `<div class="ov"><div><button class="x" onclick="closeM()">✕</button>
  <h1>${esc(D.title)}</h1><p class="sub">${esc(D.me)} 💗 ${esc(D.her)}</p>
  <div class="cnt">${D.met ? span(new Date(D.met), new Date()) : '—'}</div>
  <div class="env open"><div class="front">${esc(D.env)}</div><div class="paper">${esc(D.letter)}\n\n${esc(D.sign)}</div></div>
  <div class="grid">${D.photos.map(p => `<figure><img src="${p.url}"><figcaption>${esc(p.pie)}</figcaption></figure>`).join('')}</div>
  <p>🎵 ${esc(D.song)}</p><p>📍 ${D.pins.length} lugares · 🎟️ ${D.vales.length} vales</p>
  <h3>${esc(D.q)}</h3><div class="nav"><button>${esc(D.yes)}</button><button class="ghost">No</button></div></div></div>`;
}

async function publish() {
  const a = $('#pk1').value, b = $('#pk2').value;
  if (a.length < 4) return toast('La clave debe tener mínimo 4 caracteres');
  if (a !== b) return toast('Las claves no coinciden');
  $('#pg').disabled = true; $('#pg').textContent = 'Publicando…';
  const { photos, pins, vales, ...data } = D;
  const h = await hash(a);
  await DB.setCfg({ is_configured: true, access_pin: h, pin_hint: $('#pkh').value, is_girlfriend: false, data });
  for (const p of photos) await DB.add('recuerdos', { url: p.url, fecha: p.fecha || null, pie: p.pie || '' });
  for (const p of pins) await DB.add('lugares', { titulo: p.titulo, fecha: p.fecha || null, nota: p.nota, lat: p.lat, lng: p.lng });
  for (const v of vales) await DB.add('vales', { texto: v });
  if (data.letter) await DB.add('cartas', { titulo: data.env || 'Carta', cuerpo: data.letter + '\n\n' + (data.sign || ''), autor: data.me || '' });
  localStorage.removeItem('ok'); localStorage.removeItem('draft');
  closeM(); step = 0; boot();
}

// ---------- ESTADO 2: Pantalla de bloqueo ----------
function lock() {
  H(`<div class="lock"><h1>${esc(C.data.title || 'Nuestra historia')}</h1><p style="font-size:42px;margin:10px">🔒</p>
  <input id="pin" type="password" placeholder="Clave" autocomplete="off">
  <p class="hint">${C.pin_hint ? 'Pista: ' + esc(C.pin_hint) : ''}</p><button id="go">Entrar</button></div>`);
  const t = async () => {
    if (await hash($('#pin').value) === C.access_pin) { localStorage.setItem('ok', C.access_pin); app(); }
    else { const i = $('#pin'); i.classList.remove('shake'); void i.offsetWidth; i.classList.add('shake'); navigator.vibrate && navigator.vibrate(200); i.value = ''; }
  };
  $('#go').onclick = t; $('#pin').onkeydown = e => e.key == 'Enter' && t();
}

// ---------- ESTADO 3: App publicada ----------
const T = [['home', 'Inicio', 'heart'], ['cartas', 'Cartas', 'mail'], ['gal', 'Fotos', 'image'], ['mapa', 'Mapa', 'map-pin'], ['vales', 'Vales', 'ticket'], ['citas', 'Citas', 'calendar-heart'], ['q', 'Pregunta', 'sparkles']];
const go = t => { tab = t; app(); scrollTo(0, 0); };

async function app() {
  const vis = C.is_girlfriend ? T : T.filter(t => ['home', 'q'].includes(t[0]));
  if (!vis.find(t => t[0] == tab)) tab = 'home';
  const au = $('#au'); if (C.data.audio && au.getAttribute('src') !== C.data.audio) au.src = C.data.audio;
  H(`<header><span>${esc(C.data.title)}</span><button class="ic" id="gear">⚙️</button></header><div id="view"></div>
  ${C.data.audio ? `<div class="player"><button id="pp">${au.paused ? '▶️' : '⏸️'}</button><span>🎵 ${esc(C.data.song || 'Nuestra canción')}</span><button class="ghost" id="ly">Letra</button></div>` : ''}
  <nav>${vis.map(t => `<button data-t="${t[0]}" class="${t[0] == tab ? 'on' : ''}"><i data-lucide="${t[2]}"></i>${t[1]}</button>`).join('')}</nav>`);
  document.querySelectorAll('nav button').forEach(b => b.onclick = () => go(b.dataset.t));
  if ($('#pp')) $('#pp').onclick = () => { au.paused ? au.play() : au.pause(); $('#pp').textContent = au.paused ? '▶️' : '⏸️'; };
  if ($('#ly')) $('#ly').onclick = () => { $('#modal').innerHTML = `<div class="ov"><div><button class="x" onclick="closeM()">✕</button><h3>${esc(C.data.song)}</h3><p class="pre">${esc(C.data.lyrics)}</p></div></div>`; };
  $('#gear').onclick = settings;
  await V[tab]();
  window.lucide && lucide.createIcons();
}

async function settings() {
  const p = prompt('Ingresa la clave para abrir ajustes'); if (p === null) return;
  if (await hash(p) !== C.access_pin) return alert('Clave incorrecta');
  const a = prompt('1 = Cambiar clave\n2 = Editar título\n3 = Editar carta');
  if (a == 1) {
    const n = prompt('Nueva clave (mínimo 4 caracteres)');
    if (n && n.length >= 4) { const h = await hash(n); await DB.setCfg({ access_pin: h, pin_hint: prompt('Nueva pista (opcional)') || '' }); localStorage.setItem('ok', h); C = await DB.cfg(); toast('Clave actualizada'); }
  } else if (a == 2 || a == 3) {
    const k = a == 2 ? 'title' : 'letter'; const v = prompt('Nuevo texto', C.data[k]);
    if (v) { const data = { ...C.data, [k]: v }; await DB.setCfg({ data }); C.data = data; }
  }
  app();
}

const V = {};
V.home = async () => {
  const g = C.is_girlfriend;
  $('#view').innerHTML = `<h1>${esc(C.data.me)} 💗 ${esc(C.data.her)}</h1><p class="sub">${g ? 'Novios desde hace' : 'Desde que nos conocimos'}</p><div class="cnt" id="cn"></div>
  <div class="env" id="env"><div class="front">${esc(C.data.env)}</div><div class="paper">${esc(C.data.letter)}\n\n${esc(C.data.sign)}</div></div>
  <p class="sub">Toca el sobre para abrirlo</p>${g ? '' : '<div class="nav"><span></span><button id="toq">Continuar →</button></div>'}`;
  startTick('cn', g ? C.official_date : C.data.met);
  $('#env').onclick = e => e.currentTarget.classList.toggle('open');
  if ($('#toq')) $('#toq').onclick = () => go('q');
};

V.cartas = async () => {
  const l = await DB.list('cartas');
  $('#view').innerHTML = `<h2>Buzón de cartas</h2><div class="card"><input id="ct" placeholder="Título"><textarea id="cb" rows="5" placeholder="Escribe tu carta…"></textarea><input id="ca" placeholder="De parte de…"><button id="cs">Guardar carta</button></div>
  ${l.slice().reverse().map(c => `<div class="card"><b>${esc(c.titulo)}</b><br><small>${esc(c.autor)} · ${fmt(c.created_at)}</small><p class="pre">${esc(c.cuerpo)}</p></div>`).join('')}`;
  $('#cs').onclick = async () => { if (!$('#cb').value.trim()) return; await DB.add('cartas', { titulo: $('#ct').value || 'Sin título', cuerpo: $('#cb').value, autor: $('#ca').value }); V.cartas(); };
};

V.gal = async () => {
  const l = await DB.list('recuerdos');
  $('#view').innerHTML = `<h2>Recuerdos</h2><label>Subir fotos<input type="file" id="gu" accept="image/*" multiple></label><button id="st">▶ Reproducir como Video (Modo Historia)</button>
  <div class="grid">${l.map(r => `<figure><img src="${r.url}"><figcaption>${esc(r.pie)} ${esc(r.fecha || '')}</figcaption></figure>`).join('')}</div>`;
  $('#gu').onchange = async e => { for (const f of e.target.files) await DB.add('recuerdos', { url: await DB.up('fotos', f), fecha: new Date().toISOString().slice(0, 10), pie: '' }); V.gal(); };
  $('#st').onclick = story;
};

async function story() {
  const p = await DB.list('recuerdos'); if (!p.length) return toast('Aún no hay fotos');
  let i = 0; const m = $('#modal');
  m.innerHTML = `<div class="story"><img id="si"><p id="sc"></p><button class="x" id="sx">✕</button></div>`;
  const show = () => { const r = p[i++ % p.length], im = $('#si'); im.src = r.url; im.style.animation = 'none'; void im.offsetWidth; im.style.animation = 'kb 6s ease-out forwards'; $('#sc').textContent = (r.pie || '') + (r.fecha ? ' · ' + r.fecha : ''); };
  show(); const t = setInterval(show, 5000);
  const au = $('#au'); if (au.getAttribute('src')) au.play();
  $('#sx').onclick = () => { clearInterval(t); m.innerHTML = ''; };
}

function mkMap(el, pts, onTap) {
  if (map) map.remove();
  map = L.map(el).setView(pts.length ? [pts[0].lat, pts[0].lng] : [20, -30], pts.length ? 12 : 2);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { attribution: '© OpenStreetMap' }).addTo(map);
  pts.forEach(p => L.marker([p.lat, p.lng]).addTo(map).bindPopup(`<b>${esc(p.titulo)}</b><br>${esc(p.fecha || '')}<br>${esc(p.nota || '')}`));
  if (onTap) map.on('click', e => onTap(e.latlng));
}

V.mapa = async () => {
  const l = await DB.list('lugares'); let adding = false;
  $('#view').innerHTML = `<h2>Nuestros lugares</h2><div id="map"></div><button id="al">+ Agregar nuevo lugar</button>`;
  mkMap('map', l, async ll => {
    if (!adding) return; adding = false;
    const titulo = prompt('Título del lugar'); if (!titulo) return;
    await DB.add('lugares', { titulo, fecha: prompt('Fecha (AAAA-MM-DD)') || null, nota: prompt('Nota') || '', lat: ll.lat, lng: ll.lng }); V.mapa();
  });
  $('#al').onclick = () => { adding = true; toast('Toca el mapa donde quieras el pin'); };
};

V.vales = async () => {
  const l = await DB.list('vales');
  $('#view').innerHTML = `<h2>Cuponera de vales</h2><div class="row"><input id="nv" placeholder="Nuevo vale"><button id="av">+</button></div>
  ${l.map(v => `<div class="card vale ${v.canjeado_at ? 'used' : ''}"><span>🎟️ ${esc(v.texto)}</span>${v.canjeado_at ? `<small>Canjeado ${fmt(v.canjeado_at)}</small>` : `<button data-c="${v.id}">Canjear vale</button>`}</div>`).join('')}`;
  $('#av').onclick = async () => { if ($('#nv').value.trim()) { await DB.add('vales', { texto: $('#nv').value.trim() }); V.vales(); } };
  document.querySelectorAll('[data-c]').forEach(b => b.onclick = async () => { await DB.upd('vales', b.dataset.c, { canjeado_at: new Date().toISOString() }); V.vales(); });
};

const I12 = [
 ['Picnic al atardecer', 'Lo simple y al aire libre baja la presión y deja hablar.', 'Elige un parque, lleva manta, fruta y su bebida favorita; llega 1 hora antes del ocaso.', 'Una playlist compartida y una carta corta escondida en la cesta.', 'Si llueve, hazlo en el suelo de casa con luces cálidas.'],
 ['Cine en casa con fuerte de mantas', 'Es íntimo, barato y personalizable.', 'Arma el fuerte, elige 2 películas, prepara palomitas dulces y saladas.', 'Entradas impresas con el nombre de ella.', 'Si no coinciden gustos, alternen: una elige cada uno.'],
 ['Cenar cocinando juntos', 'Hacer algo en equipo crea complicidad.', 'Escoge una receta nueva, compren juntos y repartan tareas.', 'Mantel, velas y delantales a juego.', 'Si se quema, pidan algo y rían del desastre.'],
 ['Caminata con sesión de fotos', 'Moverse juntos suelta la conversación.', 'Elige un sendero fácil, lleva agua y turnen la cámara.', 'Imprime la mejor foto y regálala al final.', 'Si hay mal clima, cambia a un centro comercial o museo.'],
 ['Noche de juegos de mesa', 'La competencia sana rompe la rutina.', 'Elige 3 juegos, define un premio simbólico y apaguen los celulares.', 'El premio es un vale de la cuponera.', 'Si alguien se frustra, cambien a un juego cooperativo.'],
 ['Museo o galería', 'Comentar arte revela cómo piensa el otro.', 'Elige exposición, entren sin prisa y cada uno escoge su obra favorita.', 'Compra una postal de la obra que eligió ella.', 'Si está cerrado, visita un mural o librería.'],
 ['Desayuno sorpresa', 'Un gesto inesperado vale más que uno caro.', 'Prepara su desayuno favorito y llévalo temprano.', 'Una nota con un motivo por el que la quieres.', 'Si ella no está, déjalo con una nota en la puerta.'],
 ['Clase juntos (baile o cerámica)', 'Aprender juntos genera recuerdos nuevos.', 'Reserva una clase de prueba y vayan sin expectativas.', 'Guarda el resultado como recuerdo.', 'Si da pena, el humor es parte del plan.'],
 ['Noche de estrellas', 'El silencio y el cielo crean intimidad.', 'Busca un lugar oscuro, lleva mantas y chocolate caliente.', 'Nombra una estrella con una fecha de ustedes.', 'Si está nublado, usa una app de constelaciones en casa.'],
 ['Día de cartas y playlist', 'Poner en palabras lo que se siente fortalece el vínculo.', 'Cada uno escribe una carta y arma 10 canciones de su historia.', 'Léanlas en voz alta, frente a frente.', 'Si cuesta escribir, empiecen con "Me enamoré de ti cuando…".'],
 ['Explorar un café o mercado nuevo', 'La novedad compartida activa la curiosidad.', 'Elige una zona desconocida y prueben algo que nunca hayan probado.', 'Califiquen cada cosa del 1 al 10 y guarden la lista.', 'Si no gusta, buscan helado como plan B.'],
 ['Recrear la primera cita', 'Volver al origen emociona y se vuelve broma privada.', 'Repite lugar, ropa y orden de la primera cita.', 'Lleva una foto del día que se conocieron.', 'Si el lugar cerró, recréalo en casa con detalles.']
];

V.citas = async () => {
  const l = await DB.list('citas');
  const row = c => `<div class="card"><b>${esc(c.titulo)}</b> <small>${esc(c.fecha || '')}</small>${c.foto_url ? `<img src="${c.foto_url}">` : ''}${c.hecha ? '' : `<button data-h="${c.id}">Marcar cumplida</button><label>Subir foto y cerrar<input type="file" accept="image/*" data-f="${c.id}"></label>`}</div>`;
  $('#view').innerHTML = `<h2>Agenda de citas</h2><div class="card"><input id="cn1" placeholder="Nueva cita"><input id="cd" type="date"><button id="ac">Agregar</button></div>
  <h3>Pendientes</h3>${l.filter(c => !c.hecha).map(row).join('') || '<p class="sub">Nada pendiente</p>'}
  <h3>Cumplidas</h3>${l.filter(c => c.hecha).map(row).join('') || '<p class="sub">Aún ninguna</p>'}
  ${C.data.use12 ? `<h3>12 meses sin repetir</h3>${I12.map((x, i) => `<details class="card"><summary>${i + 1}. ${x[0]}</summary><p><b>Por qué funciona:</b> ${x[1]}</p><p><b>Paso a paso:</b> ${x[2]}</p><p><b>El detalle que lo cambia todo:</b> ${x[3]}</p><p><b>Qué hacer si sale mal:</b> ${x[4]}</p></details>`).join('')}` : ''}`;
  $('#ac').onclick = async () => { if ($('#cn1').value.trim()) { await DB.add('citas', { titulo: $('#cn1').value.trim(), fecha: $('#cd').value || null }); V.citas(); } };
  document.querySelectorAll('[data-h]').forEach(b => b.onclick = async () => { await DB.upd('citas', b.dataset.h, { hecha: true }); V.citas(); });
  document.querySelectorAll('[data-f]').forEach(i => i.onchange = async e => { await DB.upd('citas', i.dataset.f, { hecha: true, foto_url: await DB.up('fotos', e.target.files[0]) }); V.citas(); });
};

V.q = async () => {
  if (C.is_girlfriend) {
    $('#view').innerHTML = `<div class="card cert" id="cert"><h2>Certificado Oficial de Novios</h2><p>${esc(C.data.me)} 💗 ${esc(C.data.her)}</p><p>Oficialmente novios desde</p><h3>${fmt(C.official_date)}</h3><div id="qr"></div><p>${esc(C.data.title)}</p></div><button onclick="print()">Guardar en PDF</button>`;
    new QRCode($('#qr'), { text: location.href.split('#')[0], width: 120, height: 120 });
    return;
  }
  $('#view').innerHTML = `<h1>${esc(C.data.q)}</h1><div class="nav" style="min-height:120px;align-items:center"><button id="yes">${esc(C.data.yes)}</button><button class="ghost" id="no">No</button></div>`;
  const nos = (C.data.nos || 'No').split('\n').filter(Boolean); let n = 0; const nb = $('#no');
  const run = e => {
    e.preventDefault(); nb.textContent = nos[n++ % nos.length]; nb.style.position = 'fixed';
    nb.style.left = Math.random() * Math.max(10, innerWidth - nb.offsetWidth - 20) + 10 + 'px';
    nb.style.top = Math.random() * Math.max(10, innerHeight - nb.offsetHeight - 160) + 60 + 'px';
  };
  ['mouseover', 'touchstart', 'click'].forEach(v => nb.addEventListener(v, run, { passive: false }));
  $('#yes').onclick = async () => {
    const d = new Date().toISOString();
    await DB.setCfg({ is_girlfriend: true, official_date: d });
    C.is_girlfriend = true; C.official_date = d;
    confetti({ particleCount: 220, spread: 100, origin: { y: .6 } });
    setTimeout(() => confetti({ particleCount: 150, spread: 120, origin: { y: .4 } }), 600);
    setTimeout(app, 1500);
  };
};

// ---------- Eventos globales del asistente ----------
document.addEventListener('input', e => {
  const t = e.target;
  if (t.dataset.k) { D[t.dataset.k] = t.value; save(); }
  else if (t.dataset.pi) { D.photos[t.dataset.pi][t.dataset.pf] = t.value; save(); }
});
document.addEventListener('change', async e => {
  const t = e.target;
  if (t.dataset.kc) { D[t.dataset.kc] = t.checked; save(); }
  else if (t.id == 'ph') { for (const f of t.files) D.photos.push({ url: await DB.up('fotos', f) }); save(); wizard(); }
  else if (t.id == 'au1' && t.files[0]) { D.audio = await DB.up('audio', t.files[0]); save(); toast('Audio cargado ✔'); }
});
document.addEventListener('click', e => {
  const t = e.target;
  if (t.dataset.dp) { D.pins.splice(t.dataset.dp, 1); save(); wizard(); }
  if (t.dataset.dv) { D.vales.splice(t.dataset.dv, 1); save(); wizard(); }
});

boot();
