import { html, pagina, esc, normEmail, tokenBaja, senderBaja } from './_lib.js';

const caja = (titulo, texto, extra = '') => pagina({
  titulo, noindex: true,
  cuerpo: `<main class="simple"><div class="tarjeta"><h1>${titulo}</h1><p>${texto}</p>${extra}</div></main>`,
});

export async function onRequestGet({ request, env }) {
  const u = new URL(request.url);
  const e = normEmail(u.searchParams.get('e')), t = u.searchParams.get('t') || '';
  if (!e || t !== await tokenBaja(env.DB, e)) return html(caja('Enlace no válido', 'Escríbenos a dharmaeterno@dharmaeterno.com y te damos de baja a mano.'), 400);
  return html(caja('Darte de baja', `¿Quieres dejar de recibir correos de Dharma Eterno en <b>${esc(e)}</b>?`,
    `<form method="post"><input type="hidden" name="e" value="${esc(e)}"><input type="hidden" name="t" value="${esc(t)}"><button class="boton">Sí, darme de baja</button></form>`));
}

export async function onRequestPost({ request, env }) {
  const f = await request.formData();
  const e = normEmail(f.get('e')), t = String(f.get('t') || '');
  if (!e || t !== await tokenBaja(env.DB, e)) return html(caja('Enlace no válido', 'Escríbenos y te damos de baja a mano.'), 400);
  await env.DB.prepare("UPDATE contactos SET estado='baja', baja=datetime('now') WHERE email=?").bind(e).run();
  try { await senderBaja(env.DB, e); } catch {}
  return html(caja('Hecho', 'Ya no recibirás más correos. Gracias por el camino compartido. Om Shanti 🙏'));
}
