// Utilidades compartidas: HTML, seguridad, sesiones, Brevo
export const LOGO = 'https://storage.mlcdn.com/account_image/13066/VjBNIc3mQATXnF81epfoBBEthIdqyD5W842S2KUt.png';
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

// ---------- Brevo ----------
const BREVO = 'https://api.brevo.com/v3';
async function brevo(key, path, method = 'GET', body) {
  const r = await fetch(BREVO + path, {
    method,
    headers: { 'api-key': key, accept: 'application/json', 'content-type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const txt = await r.text();
  let data = null; try { data = txt ? JSON.parse(txt) : null; } catch { data = txt; }
  return { ok: r.ok, status: r.status, data };
}
export async function brevoCuenta(key) { return brevo(key, '/account'); }

async function brevoCarpeta(db, key) {
  let id = await ajuste(db, 'brevo_carpeta');
  if (id) return Number(id);
  const lista = await brevo(key, '/contacts/folders?limit=50&offset=0');
  const existente = lista.ok && (lista.data.folders || []).find((f) => f.name === 'Dharma Eterno');
  if (existente) id = existente.id;
  else {
    const c = await brevo(key, '/contacts/folders', 'POST', { name: 'Dharma Eterno' });
    if (!c.ok) throw new Error('Brevo carpeta: ' + JSON.stringify(c.data));
    id = c.data.id;
  }
  await setAjuste(db, 'brevo_carpeta', String(id));
  return Number(id);
}
export async function brevoLista(db, key, grupo) {
  const clave = 'brevo_lista:' + grupo;
  const id = await ajuste(db, clave);
  if (id) return Number(id);
  const carpeta = await brevoCarpeta(db, key);
  // ¿ya existe una lista con ese nombre?
  const ls = await brevo(key, `/contacts/folders/${carpeta}/lists?limit=50&offset=0`);
  let lista = ls.ok && (ls.data.lists || []).find((l) => l.name === grupo);
  if (!lista) {
    const c = await brevo(key, '/contacts/lists', 'POST', { name: grupo, folderId: carpeta });
    if (!c.ok) throw new Error('Brevo lista: ' + JSON.stringify(c.data));
    lista = c.data;
  }
  await setAjuste(db, clave, String(lista.id));
  return Number(lista.id);
}
export async function brevoAlta(db, email, nombre, grupos) {
  const key = await ajuste(db, 'brevo_key');
  if (!key) return { omitido: true };
  const listIds = [];
  for (const g of grupos) listIds.push(await brevoLista(db, key, g));
  const attributes = {};
  if (nombre) { attributes.FIRSTNAME = nombre; attributes.NOMBRE = nombre; }
  let r = await brevo(key, '/contacts', 'POST', { email, attributes, listIds, updateEnabled: true });
  if (!r.ok && r.data && /NOMBRE/.test(JSON.stringify(r.data))) {
    delete attributes.NOMBRE; // si el atributo NOMBRE no existe en Brevo
    r = await brevo(key, '/contacts', 'POST', { email, attributes, listIds, updateEnabled: true });
  }
  if (!r.ok) throw new Error('Brevo alta: ' + JSON.stringify(r.data));
  await db.prepare("UPDATE contactos SET brevo_sync=datetime('now') WHERE email=?").bind(email).run();
  return { ok: true };
}
export async function brevoBaja(db, email) {
  const key = await ajuste(db, 'brevo_key');
  if (!key) return;
  await brevo(key, '/contacts/' + encodeURIComponent(email), 'PUT', { emailBlacklisted: true });
}
export async function brevoImportar(db, key, grupo, contactos) {
  const listId = await brevoLista(db, key, grupo);
  const jsonBody = contactos.map((c) => ({ email: c.email, attributes: c.nombre ? { FIRSTNAME: c.nombre } : {} }));
  const r = await brevo(key, '/contacts/import', 'POST', { jsonBody, listIds: [listId], updateExistingContacts: true, emptyContactsAttributes: false });
  if (!r.ok) throw new Error('Brevo import: ' + JSON.stringify(r.data));
  return r.data;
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
