import { json, emailValido, normEmail, senderAlta, senderAviso, contar } from '../_lib.js';

export async function onRequestPost({ request, env, waitUntil }) {
  let d;
  try { d = await request.json(); } catch { return json({ ok: false, error: 'datos' }, 400); }
  // Trampa anti-bots: un envío sospechoso no se registra, pero la persona sí recibe su PDF (nunca se queda sin descarga)
  const sospechoso = !!(d.web || (d.t && Number(d.t) < 1200));
  if (sospechoso) {
    const q = await env.DB.prepare('SELECT descarga_url FROM landings WHERE slug=? AND activa=1').bind(String(d.slug || '')).first();
    return json({ ok: true, descarga: q ? q.descarga_url : null });
  }

  const email = normEmail(d.email);
  const nombre = String(d.nombre || '').trim().slice(0, 80);
  if (!emailValido(email)) return json({ ok: false, error: 'email' }, 400);
  if (!d.consent) return json({ ok: false, error: 'consent' }, 400);

  const l = await env.DB.prepare('SELECT slug, titulo, grupo, descarga_url, idioma, activa FROM landings WHERE slug=?').bind(String(d.slug || '')).first();
  if (!l || !l.activa) return json({ ok: false, error: 'landing' }, 404);

  const consentimiento = `${new Date().toISOString()} · landing ${l.slug} · envío del formulario con el aviso de boletín y baja visible`;
  const yaEstaba = await env.DB.prepare('SELECT 1 FROM contactos WHERE email=?').bind(email).first();
  await env.DB.batch([
    env.DB.prepare(`INSERT INTO contactos(email,nombre,origen,consentimiento,idioma) VALUES(?,?,?,?,?)
      ON CONFLICT(email) DO UPDATE SET nombre=COALESCE(NULLIF(excluded.nombre,''),contactos.nombre), estado='activo', baja=NULL, consentimiento=excluded.consentimiento`)
      .bind(email, nombre, l.slug, consentimiento, l.idioma || 'es'),
    env.DB.prepare('INSERT OR IGNORE INTO contacto_grupos(email,grupo,landing) VALUES(?,?,?)').bind(email, l.grupo, l.slug),
  ]);

  // Sender y estadísticas en segundo plano: la persona recibe su PDF al instante
  waitUntil((async () => {
    try { await contar(env.DB, l.slug, 'altas'); } catch {}
    try { await senderAlta(env.DB, email, nombre, [l.grupo]); }
    catch (e) { await env.DB.prepare("INSERT INTO ajustes(clave,valor) VALUES('sender_ultimo_error',?) ON CONFLICT(clave) DO UPDATE SET valor=excluded.valor").bind(new Date().toISOString() + ' ' + String(e.message).slice(0, 400)).run(); }
    try { await senderAviso(env.DB, { email, titulo: l.titulo, grupo: l.grupo, nuevo: !yaEstaba }); }
    catch (e) { await env.DB.prepare("INSERT INTO ajustes(clave,valor) VALUES('aviso_ultimo_error',?) ON CONFLICT(clave) DO UPDATE SET valor=excluded.valor").bind(new Date().toISOString() + ' ' + String(e.message).slice(0, 400)).run(); }
  })());

  return json({ ok: true, descarga: l.descarga_url });
}
