import {
  json, ajuste, setAjuste, hashPassword, aleatorio, crearSesion, sesionValida, cookieSesion,
  emailValido, normEmail, brevoCuenta, brevoImportar, brevoAlta, tokenBaja, secreto, hmac,
} from '../../_lib.js';

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const CAMPOS = ['titulo', 'antetitulo', 'subtitulo', 'texto', 'puntos', 'imagen_url', 'boton', 'descarga_url', 'gracias_titulo', 'gracias_texto', 'grupo', 'idioma', 'activa', 'cta2_texto', 'cta2_url', 'color'];
const csvCelda = (v) => { const s = String(v ?? ''); return /[",;\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };

export async function onRequest(ctx) {
  const { request, env, params } = ctx;
  const db = env.DB;
  const ruta = (params.ruta || []).join('/');
  const m = request.method;
  const url = new URL(request.url);
  const body = async () => { try { return await request.json(); } catch { return {}; } };

  // ---------- Acceso ----------
  if (ruta === 'estado') {
    return json({ configurado: !!(await ajuste(db, 'admin_hash')), sesion: await sesionValida(request, db) });
  }
  if (ruta === 'instalar' && m === 'POST') {
    if (await ajuste(db, 'admin_hash')) return json({ error: 'Ya está configurado' }, 400);
    const d = await body();
    if (!d.codigo || d.codigo !== (await ajuste(db, 'codigo_instalacion'))) return json({ error: 'Código de instalación incorrecto' }, 403);
    if (!d.password || String(d.password).length < 8) return json({ error: 'La contraseña debe tener al menos 8 caracteres' }, 400);
    const sal = aleatorio(16);
    await setAjuste(db, 'admin_sal', sal);
    await setAjuste(db, 'admin_hash', await hashPassword(d.password, sal));
    await db.prepare("DELETE FROM ajustes WHERE clave='codigo_instalacion'").run();
    return json({ ok: true }, 200, { 'set-cookie': cookieSesion(await crearSesion(db)) });
  }
  if (ruta === 'entrar' && m === 'POST') {
    const d = await body();
    const sal = await ajuste(db, 'admin_sal'), hash = await ajuste(db, 'admin_hash');
    await new Promise((r) => setTimeout(r, 400));
    if (!hash || (await hashPassword(String(d.password || ''), sal)) !== hash) return json({ error: 'Contraseña incorrecta' }, 403);
    return json({ ok: true }, 200, { 'set-cookie': cookieSesion(await crearSesion(db)) });
  }
  if (ruta === 'salir') return json({ ok: true }, 200, { 'set-cookie': cookieSesion('', 0) });

  // Webhook de Brevo (bajas hechas desde los correos de Brevo)
  if (ruta === 'brevo-webhook' && m === 'POST') {
    if (url.searchParams.get('k') !== (await hmac(await secreto(db), 'webhook')).slice(0, 20)) return json({ error: 'no' }, 403);
    const d = await body();
    const eventos = Array.isArray(d) ? d : [d];
    for (const ev of eventos) {
      const e = normEmail(ev.email);
      if (e && /unsub|spam|hard/i.test(ev.event || '')) await db.prepare("UPDATE contactos SET estado='baja', baja=datetime('now') WHERE email=?").bind(e).run();
    }
    return json({ ok: true });
  }

  if (!(await sesionValida(request, db))) return json({ error: 'sesion' }, 401);

  // ---------- Resumen ----------
  if (ruta === 'resumen') {
    const tot = await db.prepare("SELECT COUNT(*) total, SUM(estado='activo') activos, SUM(estado='baja') bajas, SUM(creado>=datetime('now','-7 day')) semana FROM contactos").first();
    const grupos = (await db.prepare("SELECT g.grupo, COUNT(*) n, SUM(c.estado='activo') activos FROM contacto_grupos g JOIN contactos c ON c.email=g.email GROUP BY g.grupo ORDER BY n DESC").all()).results;
    const landings = (await db.prepare("SELECT l.slug,l.titulo,l.grupo,l.activa,l.idioma,COALESCE(SUM(v.vistas),0) vistas,COALESCE(SUM(v.altas),0) altas FROM landings l LEFT JOIN visitas v ON v.slug=l.slug GROUP BY l.slug ORDER BY l.activa DESC, l.titulo").all()).results;
    return json({ ...tot, grupos, landings, brevo: !!(await ajuste(db, 'brevo_key')), brevo_error: await ajuste(db, 'brevo_ultimo_error') });
  }
  if (ruta === 'grupos') {
    const r = (await db.prepare('SELECT grupo FROM contacto_grupos UNION SELECT grupo FROM landings ORDER BY 1').all()).results;
    return json(r.map((x) => x.grupo));
  }

  // ---------- Contactos ----------
  if (ruta === 'contactos' && m === 'GET') {
    const grupo = url.searchParams.get('grupo') || '', q = (url.searchParams.get('q') || '').toLowerCase(), estado = url.searchParams.get('estado') || '';
    const pag = Math.max(0, Number(url.searchParams.get('p') || 0));
    const where = [], args = [];
    if (grupo) { where.push('c.email IN (SELECT email FROM contacto_grupos WHERE grupo=?)'); args.push(grupo); }
    if (q) { where.push('(c.email LIKE ? OR lower(c.nombre) LIKE ?)'); args.push(`%${q}%`, `%${q}%`); }
    if (estado) { where.push('c.estado=?'); args.push(estado); }
    const w = where.length ? 'WHERE ' + where.join(' AND ') : '';
    const total = (await db.prepare(`SELECT COUNT(*) n FROM contactos c ${w}`).bind(...args).first()).n;
    const filas = (await db.prepare(`SELECT c.*, (SELECT group_concat(grupo,'|') FROM contacto_grupos g WHERE g.email=c.email) grupos FROM contactos c ${w} ORDER BY c.creado DESC LIMIT 50 OFFSET ?`).bind(...args, pag * 50).all()).results;
    return json({ total, filas });
  }
  if (ruta === 'contacto' && m === 'POST') {
    const d = await body();
    const e = normEmail(d.email);
    if (!emailValido(e)) return json({ error: 'Email no válido' }, 400);
    const grupos = (d.grupos || []).map((g) => String(g).trim()).filter(Boolean);
    const st = [db.prepare(`INSERT INTO contactos(email,nombre,origen,consentimiento) VALUES(?,?,'manual',?) ON CONFLICT(email) DO UPDATE SET nombre=COALESCE(NULLIF(excluded.nombre,''),contactos.nombre)`).bind(e, d.nombre || '', 'añadido a mano ' + new Date().toISOString())];
    if (d.reemplazar) st.push(db.prepare('DELETE FROM contacto_grupos WHERE email=?').bind(e));
    for (const g of grupos) st.push(db.prepare('INSERT OR IGNORE INTO contacto_grupos(email,grupo,landing) VALUES(?,?,?)').bind(e, g, 'manual'));
    if (d.estado) st.push(db.prepare("UPDATE contactos SET estado=?, baja=CASE WHEN ?='baja' THEN datetime('now') ELSE NULL END WHERE email=?").bind(d.estado, d.estado, e));
    await db.batch(st);
    if (grupos.length && d.estado !== 'baja') { try { await brevoAlta(db, e, d.nombre || '', grupos); } catch {} }
    return json({ ok: true });
  }
  if (ruta === 'contacto' && m === 'DELETE') {
    const e = normEmail(url.searchParams.get('email'));
    await db.batch([db.prepare('DELETE FROM contacto_grupos WHERE email=?').bind(e), db.prepare('DELETE FROM contactos WHERE email=?').bind(e)]);
    return json({ ok: true });
  }
  if (ruta === 'exportar') {
    const grupo = url.searchParams.get('grupo') || '';
    const soloActivos = url.searchParams.get('activos') !== '0';
    const args = []; let w = soloActivos ? "WHERE c.estado='activo'" : '';
    if (grupo) { w += (w ? ' AND ' : 'WHERE ') + 'c.email IN (SELECT email FROM contacto_grupos WHERE grupo=?)'; args.push(grupo); }
    const filas = (await db.prepare(`SELECT c.email,c.nombre,c.estado,c.origen,c.creado,c.consentimiento,(SELECT group_concat(grupo,'|') FROM contacto_grupos g WHERE g.email=c.email) grupos FROM contactos c ${w} ORDER BY c.creado`).bind(...args).all()).results;
    const cab = ['email', 'nombre', 'grupos', 'estado', 'origen', 'creado', 'consentimiento'];
    const csv = '﻿' + [cab.join(','), ...filas.map((f) => cab.map((k) => csvCelda(f[k])).join(','))].join('\n');
    const nombre = `contactos-${(grupo || 'todos').toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${new Date().toISOString().slice(0, 10)}.csv`;
    return new Response(csv, { headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="${nombre}"` } });
  }
  if (ruta === 'importar' && m === 'POST') {
    const d = await body();
    const extra = String(d.grupo || '').trim();
    let n = 0, malos = 0; const st = [];
    for (const f of (d.filas || []).slice(0, 25)) {
      const e = normEmail(f.email);
      if (!emailValido(e)) { malos++; continue; }
      const estado = /baja|unsub/i.test(f.estado || '') ? 'baja' : 'activo';
      st.push(db.prepare(`INSERT INTO contactos(email,nombre,estado,origen,consentimiento,creado) VALUES(?,?,?,?,?,COALESCE(?,datetime('now'))) ON CONFLICT(email) DO UPDATE SET nombre=COALESCE(NULLIF(excluded.nombre,''),contactos.nombre)`)
        .bind(e, f.nombre || '', estado, d.origen || 'importado', f.consentimiento || 'importado de ' + (d.origen || 'CSV'), f.creado || null));
      const grupos = String(f.grupos || '').split(/[|;,]/).map((g) => g.trim()).filter(Boolean);
      if (extra) grupos.push(extra);
      for (const g of grupos) st.push(db.prepare('INSERT OR IGNORE INTO contacto_grupos(email,grupo,landing) VALUES(?,?,?)').bind(e, g, 'importado'));
      n++;
    }
    for (let i = 0; i < st.length; i += 90) await db.batch(st.slice(i, i + 90));
    return json({ ok: true, importados: n, descartados: malos });
  }

  // ---------- Landings ----------
  if (ruta === 'landings' && m === 'GET') return json((await db.prepare('SELECT * FROM landings ORDER BY activa DESC, titulo').all()).results);
  if (ruta === 'landing' && m === 'PUT') {
    const d = await body();
    const slug = String(d.slug || '').toLowerCase().trim();
    if (!SLUG.test(slug)) return json({ error: 'La dirección solo puede llevar letras minúsculas, números y guiones (ej.: pdf-rumi)' }, 400);
    if (['admin', 'privacidad', 'baja', 'api'].includes(slug)) return json({ error: 'Esa dirección está reservada' }, 400);
    if (!d.titulo || !d.grupo) return json({ error: 'Faltan el título o el grupo' }, 400);
    if (Number(d.activa) && !d.descarga_url) return json({ error: 'Para publicarla necesita el enlace de descarga (Google Drive)' }, 400);
    if (Array.isArray(d.puntos)) d.puntos = JSON.stringify(d.puntos);
    if (!['es', 'en'].includes(d.idioma)) d.idioma = 'es';
    if (!d.color) d.color = '#7e22c5';
    for (const k of CAMPOS) if (d[k] === '') d[k] = null;
    const vals = CAMPOS.map((k) => (k === 'activa' ? (Number(d.activa) ? 1 : 0) : d[k] ?? null));
    if (d.slug_original && d.slug_original !== slug) {
      await db.prepare('UPDATE landings SET slug=? WHERE slug=?').bind(slug, d.slug_original).run();
      await db.prepare('UPDATE visitas SET slug=? WHERE slug=?').bind(slug, d.slug_original).run();
    }
    await db.prepare(`INSERT INTO landings(slug,${CAMPOS.join(',')}) VALUES(?,${CAMPOS.map(() => '?').join(',')})
      ON CONFLICT(slug) DO UPDATE SET ${CAMPOS.map((k) => `${k}=excluded.${k}`).join(',')}, actualizada=datetime('now')`).bind(slug, ...vals).run();
    return json({ ok: true, slug });
  }
  if (ruta === 'landing' && m === 'DELETE') {
    await db.prepare('DELETE FROM landings WHERE slug=?').bind(url.searchParams.get('slug')).run();
    return json({ ok: true });
  }

  // ---------- Ajustes y Brevo ----------
  if (ruta === 'ajustes' && m === 'GET') {
    const key = await ajuste(db, 'brevo_key');
    const wh = (await hmac(await secreto(db), 'webhook')).slice(0, 20);
    return json({ brevo_key: key ? key.slice(0, 8) + '…' + key.slice(-4) : '', webhook: `${url.origin}/api/admin/brevo-webhook?k=${wh}`, brevo_error: await ajuste(db, 'brevo_ultimo_error') });
  }
  if (ruta === 'ajustes' && m === 'POST') {
    const d = await body();
    if (d.brevo_key !== undefined) {
      const k = String(d.brevo_key).trim();
      if (k) {
        const r = await brevoCuenta(k);
        if (!r.ok) return json({ error: 'Brevo no acepta esa clave (' + r.status + ')' }, 400);
        await setAjuste(db, 'brevo_key', k);
        return json({ ok: true, cuenta: r.data.email, plan: (r.data.plan || []).map((p) => p.type).join(', ') });
      }
      await db.prepare("DELETE FROM ajustes WHERE clave='brevo_key' OR clave LIKE 'brevo_lista:%' OR clave='brevo_carpeta'").run();
      return json({ ok: true });
    }
    if (d.nueva_password) {
      if (String(d.nueva_password).length < 8) return json({ error: 'Mínimo 8 caracteres' }, 400);
      const sal = aleatorio(16);
      await setAjuste(db, 'admin_sal', sal); await setAjuste(db, 'admin_hash', await hashPassword(d.nueva_password, sal));
      return json({ ok: true });
    }
    return json({ error: 'nada que guardar' }, 400);
  }
  if (ruta === 'brevo/sincronizar' && m === 'POST') {
    const key = await ajuste(db, 'brevo_key');
    if (!key) return json({ error: 'Primero guarda la clave de Brevo en Ajustes' }, 400);
    const d = await body();
    const grupos = d.grupo ? [d.grupo] : (await db.prepare('SELECT DISTINCT grupo FROM contacto_grupos').all()).results.map((r) => r.grupo);
    const informe = [];
    for (const g of grupos) {
      const cs = (await db.prepare("SELECT c.email,c.nombre FROM contactos c JOIN contacto_grupos g ON g.email=c.email WHERE g.grupo=? AND c.estado='activo'").bind(g).all()).results;
      if (!cs.length) continue;
      try { await brevoImportar(db, key, g, cs); informe.push({ grupo: g, enviados: cs.length }); }
      catch (e) { informe.push({ grupo: g, error: String(e.message).slice(0, 200) }); }
    }
    await db.prepare("UPDATE contactos SET brevo_sync=datetime('now') WHERE estado='activo'").run();
    return json({ ok: true, informe });
  }
  if (ruta === 'enlace-baja') {
    const e = normEmail(url.searchParams.get('email'));
    return json({ url: `${url.origin}/baja?e=${encodeURIComponent(e)}&t=${await tokenBaja(db, e)}` });
  }

  return json({ error: 'ruta desconocida' }, 404);
}
