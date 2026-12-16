// Utilidades compartidas: HTML, seguridad, sesiones, Sender
export const LOGO = '/img/logo-dharma-eterno.png';
export const MARCA = 'Dharma Eterno';
export const CONTACTO = 'dharmaeterno@dharmaeterno.com';

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', ...headers } });

export const html = (body, status = 200) =>
  new Response(body, { status, headers: { 'content-type': 'text/html; charset=utf-8' } });

export const emailValido = (e) => /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,24}$/.test(String(e || '').trim());
export const normEmail = (e) => String(e || '').trim().toLowerCase();

export async function ajuste(db, clave) {
  const r = await db.prepare('SELECT valor FROM ajustes WHERE clave=?').bind(clave).first();
  return r ? r.valor : null;
}
export async function setAjuste(db, clave, valor) {
  await db.prepare('INSERT INTO ajustes(clave,valor) VALUES(?,?) ON CONFLICT(clave) DO UPDATE SET valor=excluded.valor').bind(clave, valor).run();
}

// ---------- Criptografía ----------
const enc = new TextEncoder();
const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export function aleatorio(n = 32) {
  const a = new Uint8Array(n); crypto.getRandomValues(a); return b64(a);
}
export async function hashPassword(pass, salt) {
  const key = await crypto.subtle.importKey('raw', enc.encode(pass), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: enc.encode(salt), iterations: 100000, hash: 'SHA-256' }, key, 256);
  return b64(bits);
}
export async function hmac(secret, msg) {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return b64(await crypto.subtle.sign('HMAC', key, enc.encode(msg)));
}
export async function secreto(db) {
  let s = await ajuste(db, 'secreto');
  if (!s) { s = aleatorio(32); await setAjuste(db, 'secreto', s); }
  return s;
}
export async function tokenBaja(db, email) {
  return (await hmac(await secreto(db), 'baja:' + normEmail(email))).slice(0, 24);
}

// ---------- Sesión de administración ----------
export async function crearSesion(db) {
  const exp = Date.now() + 1000 * 60 * 60 * 24 * 30; // 30 días
  const firma = await hmac(await secreto(db), 'sesion:' + exp);
  return `${exp}.${firma}`;
}
export async function sesionValida(request, db) {
  const cookie = request.headers.get('cookie') || '';
  const m = cookie.match(/(?:^|;\s*)de_admin=([^;]+)/);
  if (!m) return false;
  const [exp, firma] = decodeURIComponent(m[1]).split('.');
  if (!exp || !firma || Number(exp) < Date.now()) return false;
  return firma === (await hmac(await secreto(db), 'sesion:' + exp));
}
export const cookieSesion = (valor, maxAge = 2592000) =>
  `de_admin=${encodeURIComponent(valor)}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${maxAge}`;

// ---------- Sender (envío de correos) ----------
const SENDER = 'https://api.sender.net/v2';
async function sender(key, path, method = 'GET', body) {
  const r = await fetch(SENDER + path, {
    method,
    headers: { authorization: 'Bearer ' + key, accept: 'application/json', 'content-type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const txt = await r.text();
  let data = null; try { data = txt ? JSON.parse(txt) : null; } catch (e) { data = txt; }
  return { ok: r.ok, status: r.status, data, espera: parseInt(r.headers.get('retry-after') || '0', 10) || 0 };
}
export async function senderCuenta(key) { return sender(key, '/groups?page=1'); }

// Grupo de Sender con el mismo nombre que el grupo de aquí (se busca o se crea una vez y se recuerda)
export async function senderGrupo(db, key, grupo) {
  const clave = 'sender_grupo:' + grupo;
  const id = await ajuste(db, clave);
  if (id) return id;
  let pagina = 1, ultima = 1, hallado = null;
  do {
    const r = await sender(key, '/groups?page=' + pagina);
    if (!r.ok) throw new Error('Sender grupos: ' + r.status + ' ' + JSON.stringify(r.data).slice(0, 200));
    hallado = (r.data.data || []).find((g) => g.title === grupo);
    ultima = (r.data.meta && r.data.meta.last_page) || 1;
    pagina++;
  } while (!hallado && pagina <= ultima);
  if (!hallado) {
    const c = await sender(key, '/groups', 'POST', { title: grupo });
    if (!c.ok) throw new Error('Sender crear grupo: ' + c.status + ' ' + JSON.stringify(c.data).slice(0, 200));
    hallado = c.data.data;
  }
  await setAjuste(db, clave, String(hallado.id));
  return String(hallado.id);
}
async function senderEnviar(key, email, nombre, ids, disparar) {
  const cuerpo = { email, groups: ids, trigger_automation: !!disparar };
  if (nombre) cuerpo.firstname = nombre;
  let r = await sender(key, '/subscribers', 'POST', cuerpo);
  if (!r.ok && r.status !== 429) {
    // si ya existía, se actualiza en vez de crear
    const u = { groups: ids, subscriber_status: 'ACTIVE' };
    if (nombre) u.firstname = nombre;
    const r2 = await sender(key, '/subscribers/' + encodeURIComponent(email), 'PATCH', u);
    if (r2.ok) r = r2;
  }
  return r;
}
export async function senderAlta(db, email, nombre, grupos, disparar = true) {
  const key = await ajuste(db, 'sender_key');
  if (!key) return { omitido: true };
  const ids = [];
  for (const g of grupos) ids.push(await senderGrupo(db, key, g));
  const r = await senderEnviar(key, email, nombre, ids, disparar);
  if (!r.ok) throw new Error('Sender alta: ' + r.status + ' ' + JSON.stringify(r.data).slice(0, 300));
  await db.prepare("UPDATE contactos SET brevo_sync='sender '||datetime('now') WHERE email=?").bind(email).run();
  return { ok: true };
}
export async function senderBaja(db, email) {
  const key = await ajuste(db, 'sender_key');
  if (!key) return;
  await sender(key, '/subscribers/' + encodeURIComponent(email), 'PATCH', { subscriber_status: 'UNSUBSCRIBED' });
}
// Sube un lote de contactos activos que aún no están en Sender (sin disparar automatizaciones)
export async function senderLote(db, key, cuantos = 20) {
  const filas = (await db.prepare(`SELECT c.email, c.nombre, GROUP_CONCAT(g.grupo,'|') grupos
    FROM contactos c JOIN contacto_grupos g ON g.email=c.email
    WHERE c.estado='activo' AND COALESCE(c.brevo_sync,'') NOT LIKE 'sender%' AND COALESCE(c.brevo_sync,'')<>'ERR'
    GROUP BY c.email LIMIT ?`).bind(cuantos).all()).results;
  let hechos = 0, errores = 0, ultimoError = '', parar = false, espera = 0;
  for (const f of filas) {
    if (parar) break;
    try {
      const ids = [];
      for (const g of String(f.grupos).split('|')) ids.push(await senderGrupo(db, key, g));
      const r = await senderEnviar(key, f.email, f.nombre || '', ids, false);
      if (r.status === 429) { parar = true; espera = r.espera || 65; ultimoError = 'Sender pide ir más despacio (429)'; break; }
      if (!r.ok) throw new Error(r.status + ' ' + JSON.stringify(r.data).slice(0, 200));
      await db.prepare("UPDATE contactos SET brevo_sync='sender '||datetime('now') WHERE email=?").bind(f.email).run();
      hechos++;
    } catch (e) {
      errores++; ultimoError = f.email.replace(/^(.).*@/, '$1***@') + ': ' + String(e.message).slice(0, 200);
      await db.prepare("UPDATE contactos SET brevo_sync='ERR' WHERE email=?").bind(f.email).run();
    }
  }
  const pend = await db.prepare(`SELECT COUNT(*) n FROM contactos WHERE estado='activo' AND COALESCE(brevo_sync,'') NOT LIKE 'sender%' AND COALESCE(brevo_sync,'')<>'ERR'`).first();
  return { hechos, errores, ultimoError, pendientes: pend.n, parar, espera };
}
export async function hmacHex(secret, msg) {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const buf = new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(msg)));
  return Array.from(buf).map((x) => x.toString(16).padStart(2, '0')).join('');
}

// ---------- Estadísticas ----------
export async function contar(db, slug, campo) {
  const dia = new Date().toISOString().slice(0, 10);
  await db.prepare(`INSERT INTO visitas(slug,dia,${campo}) VALUES(?,?,1) ON CONFLICT(slug,dia) DO UPDATE SET ${campo}=${campo}+1`).bind(slug, dia).run();
}

// ---------- Plantilla visual común ----------
export const FUENTES = '<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,500;0,600;0,700;1,500&family=Lato:wght@400;700&display=swap" rel="stylesheet">';

export function pagina({ titulo, descripcion = '', imagen = '', cuerpo, color = '#7e22c5', idioma = 'es', noindex = false }) {
  return `<!DOCTYPE html><html lang="${esc(idioma)}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(titulo)}</title><meta name="description" content="${esc(descripcion)}">
<meta property="og:title" content="${esc(titulo)}"><meta property="og:description" content="${esc(descripcion)}">${imagen ? `<meta property="og:image" content="${esc(imagen)}"><meta name="twitter:card" content="summary_large_image">` : ''}
${noindex ? '<meta name="robots" content="noindex">' : ''}<link rel="icon" href="${LOGO}">${FUENTES}
<link rel="stylesheet" href="/estilo.css"><style>:root{--acento:${esc(color)}}</style></head><body>${cuerpo}
<footer class="pie"><img src="${LOGO}" alt="${MARCA}" class="pie-logo" loading="lazy"><p>${MARCA} · <a href="/privacidad">${idioma === 'en' ? 'Privacy' : 'Privacidad'}</a> · <a href="mailto:${CONTACTO}">${CONTACTO}</a></p></footer></body></html>`;
}

// Aviso por correo a Dharma Eterno en cada descarga de PDF (una por envío del formulario)
export async function senderAviso(db, { email, titulo, grupo, nuevo }) {
  const key = await ajuste(db, 'sender_key');
  if (!key) return;
  const total = await db.prepare("SELECT COUNT(*) n FROM contactos WHERE estado='activo'").first();
  const r = await sender(key, '/message/send', 'POST', {
    from: { email: CONTACTO, name: 'Avisos Dharma Eterno' },
    to: { email: CONTACTO, name: MARCA },
    subject: `${nuevo ? 'Nuevo suscriptor' : 'Nueva descarga'} · ${titulo}`,
    html: `<div style="font-family:Arial,sans-serif;font-size:17px;line-height:1.6;color:#222">
<p><b>${nuevo ? 'Tienes un nuevo suscriptor' : 'Un suscriptor que ya tenías ha descargado otro PDF'}</b></p>
<p>PDF: <b>${esc(titulo)}</b><br>Correo: ${esc(email)}<br>Grupo: ${esc(grupo)}</p>
<p>Contactos activos en tu base de las landings: ${total.n}</p></div>`
  });
  if (!r.ok) throw new Error('Sender aviso: ' + r.status + ' ' + JSON.stringify(r.data).slice(0, 300));
}
