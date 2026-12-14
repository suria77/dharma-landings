const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const toast = (t) => { const e = $('#toast'); e.textContent = t; e.style.display = 'block'; clearTimeout(e._t); e._t = setTimeout(() => (e.style.display = 'none'), 3200); };
const fecha = (s) => (s ? new Date(s.replace(' ', 'T') + (s.includes('Z') ? '' : 'Z')).toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: '2-digit' }) : '');

async function api(ruta, opt = {}) {
  const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const tmo = ctl ? setTimeout(() => ctl.abort(), 15000) : null;
  let r;
  try { r = await fetch('/api/admin/' + ruta, { ...opt, signal: ctl ? ctl.signal : undefined, credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: opt.body ? JSON.stringify(opt.body) : undefined }); }
  catch (e) { throw new Error('el servidor no responde (' + e.message + ')'); }
  finally { if (tmo) clearTimeout(tmo); }
  const d = await r.json().catch(() => ({}));
  if (r.status === 401) { mostrarLogin(); throw new Error('sesion'); }
  if (!r.ok) throw new Error(d.error || 'Error ' + r.status);
  return d;
}

// ---------- Acceso ----------
let configurado = true;
async function inicio() {
  try {
    const e = await api('estado');
    configurado = e.configurado;
    if (e.sesion) return entrarApp();
    mostrarLogin();
    $('#eLogin').textContent = '';
  } catch (err) {
    if (err.message === 'sesion') return;
    mostrarLogin();
    $('#eLogin').textContent = 'No se puede abrir el panel: ' + err.message;
  }
}
function mostrarLogin() {
  $('#vApp').classList.add('oculto'); $('#vLogin').classList.remove('oculto');
  $('#primera').classList.toggle('oculto', configurado);
  $('#bEntrar').textContent = configurado ? 'Entrar' : 'Crear contraseña y entrar';
}
$('#bVer').onclick = () => { const p = $('#pass'); const oculto = p.style.webkitTextSecurity !== 'none'; p.style.webkitTextSecurity = oculto ? 'none' : 'disc'; $('#bVer').textContent = oculto ? 'Ocultar' : 'Ver'; };
$('#fLogin').onsubmit = async (ev) => {
  ev.preventDefault();
  $('#eLogin').textContent = '';
  try {
    if (configurado) await api('entrar', { method: 'POST', body: { password: $('#pass').value } });
    else await api('instalar', { method: 'POST', body: { codigo: $('#codigo').value.trim(), password: $('#pass').value } });
    entrarApp();
  } catch (e) { $('#eLogin').textContent = e.message; }
};

function entrarApp() {
  $('#vLogin').classList.add('oculto'); $('#vApp').classList.remove('oculto');
  cargarGrupos(); verTab('resumen');
}

// ---------- Pestañas ----------
$$('nav button').forEach((b) => (b.onclick = () => verTab(b.dataset.t)));
function verTab(t) {
  $$('nav button').forEach((b) => b.classList.toggle('on', b.dataset.t === t));
  $$('main > section').forEach((s) => s.classList.toggle('oculto', s.id !== 't-' + t));
  ({ resumen: cargarResumen, contactos: cargarContactos, landings: cargarLandings, ajustes: cargarAjustes }[t] || (() => {}))();
}
let GRUPOS = [];
async function cargarGrupos() {
  GRUPOS = await api('grupos');
  $('#dlGrupos').innerHTML = GRUPOS.map((g) => `<option value="${esc(g)}">`).join('');
  $('#cGrupo').innerHTML = '<option value="">Todos los grupos</option>' + GRUPOS.map((g) => `<option>${esc(g)}</option>`).join('');
}

// ---------- Resumen ----------
async function cargarResumen() {
  const d = await api('resumen');
  const conv = (l) => (l.vistas ? Math.round((l.altas / l.vistas) * 100) + '%' : '—');
  $('#t-resumen').innerHTML = `
  ${!d.sender ? '<div class="aviso">Sender aún no está conectado: los contactos se guardan aquí, pero todavía no pasan a Sender. Ve a <b>Ajustes</b> para conectarlo.</div>' : ''}
  ${d.sender_error ? `<div class="aviso">Último error con Sender: ${esc(d.sender_error)}</div>` : ''}
  <div class="kpis">
    <div class="kpi"><b>${d.activos || 0}</b><span>contactos activos</span></div>
    <div class="kpi"><b>${d.semana || 0}</b><span>nuevos esta semana</span></div>
    <div class="kpi"><b>${d.bajas || 0}</b><span>bajas</span></div>
    <div class="kpi"><b>${d.landings.filter((l) => l.activa).length}</b><span>landings publicadas</span></div>
  </div>
  <div class="card"><h2>Landings</h2><div class="tabla"><table><thead><tr><th>Landing</th><th>Grupo</th><th>Visitas</th><th>Altas</th><th>Conversión</th></tr></thead><tbody>
  ${d.landings.map((l) => `<tr><td><b>${esc(l.titulo)}</b><br><span class="chip ${l.activa ? 'verde' : 'gris'}">${l.activa ? 'Publicada' : 'Borrador'}</span> <span class="muted">/${esc(l.slug)}</span></td><td>${esc(l.grupo)}</td><td>${l.vistas}</td><td>${l.altas}</td><td><b>${conv(l)}</b></td></tr>`).join('')}
  </tbody></table></div></div>
  <div class="card"><h2>Grupos</h2><div class="tabla"><table><thead><tr><th>Grupo</th><th>Activos</th><th>Total</th><th></th></tr></thead><tbody>
  ${d.grupos.map((g) => `<tr><td><b>${esc(g.grupo)}</b></td><td>${g.activos}</td><td>${g.n}</td><td><a class="btn sec peq" href="/api/admin/exportar?grupo=${encodeURIComponent(g.grupo)}">CSV</a> <a class="btn sec peq" href="/api/admin/exportar?formato=sender&grupo=${encodeURIComponent(g.grupo)}">CSV Sender</a></td></tr>`).join('') || '<tr><td colspan="4" class="muted">Todavía no hay contactos.</td></tr>'}
  </tbody></table></div></div>`;
}

// ---------- Contactos ----------
let pag = 0, totalC = 0, tBuscar;
async function cargarContactos() {
  const p = new URLSearchParams({ grupo: $('#cGrupo').value, q: $('#cBuscar').value, estado: $('#cEstado').value, p: pag });
  const d = await api('contactos?' + p);
  totalC = d.total;
  $('#cTotal').textContent = `${d.total} contacto${d.total === 1 ? '' : 's'}`;
  $('#cPag').textContent = `Página ${pag + 1} de ${Math.max(1, Math.ceil(d.total / 50))}`;
  $('#cExport').href = '/api/admin/exportar?' + new URLSearchParams({ grupo: $('#cGrupo').value, activos: $('#cEstado').value === 'baja' ? '0' : '1' });
  $('#cFilas').innerHTML = d.filas.map((c) => `<tr><td><b>${esc(c.email)}</b>${c.estado === 'baja' ? ' <span class="chip rojo">baja</span>' : ''}</td><td>${esc(c.nombre)}</td>
    <td>${String(c.grupos || '').split('|').filter(Boolean).map((g) => `<span class="chip">${esc(g)}</span>`).join('')}</td><td class="muted">${fecha(c.creado)}</td>
    <td><button class="btn sec peq" data-e="${esc(c.email)}">Editar</button></td></tr>`).join('') || '<tr><td colspan="5" class="muted">No hay contactos con ese filtro.</td></tr>';
  $$('#cFilas button').forEach((b) => (b.onclick = () => abrirContacto(d.filas.find((c) => c.email === b.dataset.e))));
}
$('#cBuscar').oninput = () => { clearTimeout(tBuscar); tBuscar = setTimeout(() => { pag = 0; cargarContactos(); }, 300); };
$('#cGrupo').onchange = $('#cEstado').onchange = () => { pag = 0; cargarContactos(); };
$('#cAnt').onclick = () => { if (pag > 0) { pag--; cargarContactos(); } };
$('#cSig').onclick = () => { if ((pag + 1) * 50 < totalC) { pag++; cargarContactos(); } };
$('#cNuevo').onclick = () => abrirContacto(null);

function abrirContacto(c) {
  $('#dcEmail').value = (c && c.email) || ''; $('#dcEmail').readOnly = !!c;
  $('#dcNombre').value = (c && c.nombre) || '';
  $('#dcGrupos').value = String((c && c.grupos) || '').split('|').filter(Boolean).join(', ');
  $('#dcEstado').value = (c && c.estado) || 'activo';
  $('#dcInfo').textContent = c ? `Origen: ${c.origen || '—'} · Consentimiento: ${c.consentimiento || '—'}` : '';
  $('#dcBorrar').classList.toggle('oculto', !c);
  $('#dContacto').showModal();
}
$('#dcGuardar').onclick = async () => {
  try {
    await api('contacto', { method: 'POST', body: { email: $('#dcEmail').value, nombre: $('#dcNombre').value, grupos: $('#dcGrupos').value.split(','), estado: $('#dcEstado').value, reemplazar: true } });
    $('#dContacto').close(); toast('Contacto guardado'); cargarGrupos(); cargarContactos();
  } catch (e) { toast(e.message); }
};
$('#dcBorrar').onclick = async () => {
  if (!confirm('¿Borrar este contacto del todo? (derecho de supresión). No se puede deshacer.')) return;
  await api('contacto?email=' + encodeURIComponent($('#dcEmail').value), { method: 'DELETE' });
  $('#dContacto').close(); toast('Contacto borrado'); cargarContactos();
};

// ---------- Landings ----------
let LANDINGS = [];
async function cargarLandings() {
  LANDINGS = await api('landings');
  $('#lLista').innerHTML = LANDINGS.map((l) => `<div class="l-item">${l.imagen_url ? `<img src="${esc(l.imagen_url)}" alt="">` : '<img alt="">'}
    <div class="info"><h3>${esc(l.titulo)}</h3><p class="muted">/${esc(l.slug)} · grupo <b>${esc(l.grupo)}</b> · ${l.idioma === 'en' ? 'inglés' : 'español'}</p>
    <span class="chip ${l.activa ? 'verde' : 'gris'}">${l.activa ? 'Publicada' : 'Borrador'}</span>${!l.descarga_url ? '<span class="chip rojo">falta enlace de descarga</span>' : ''}${/mailerlite/.test(l.descarga_url || '') ? '<span class="chip oro">PDF alojado en MailerLite: cámbialo por Drive</span>' : ''}</div>
    <div class="acc"><a class="btn sec peq" target="_blank" href="/${esc(l.slug)}${l.activa ? '' : '?preview=1'}">${l.activa ? 'Abrir' : 'Vista previa'}</a>
    ${l.activa ? `<button class="btn sec peq" data-copiar="${esc(l.slug)}">Copiar enlace</button>` : ''}<button class="btn peq" data-ed="${esc(l.slug)}">Editar</button></div></div>`).join('');
  $$('[data-ed]').forEach((b) => (b.onclick = () => abrirLanding(LANDINGS.find((l) => l.slug === b.dataset.ed))));
  $$('[data-copiar]').forEach((b) => (b.onclick = async () => { await navigator.clipboard.writeText(location.origin + '/' + b.dataset.copiar); toast('Enlace copiado'); }));
}
$('#lNueva').onclick = () => abrirLanding(null);
const CAMPOS = ['titulo', 'antetitulo', 'subtitulo', 'texto', 'imagen_url', 'descarga_url', 'grupo', 'boton', 'gracias_titulo', 'gracias_texto', 'cta2_texto', 'cta2_url', 'idioma', 'color'];
let slugOriginal = null;
function abrirLanding(l) {
  slugOriginal = (l && l.slug) || null;
  $('#dlTit').textContent = l ? 'Editar landing' : 'Nueva landing';
  CAMPOS.forEach((k) => ($('#f_' + k).value = (l && l[k] != null ? l[k] : (k === 'idioma' ? 'es' : k === 'color' ? '#7e22c5' : ''))));
  let p = []; try { p = JSON.parse((l && l.puntos) || '[]'); } catch (_e) {}
  $('#f_puntos').value = p.join('\n');
  $('#f_slug').value = (l && l.slug) || '';
  $('#f_activa').checked = !!(l && l.activa);
  $('#dlBorrar').classList.toggle('oculto', !l);
  $('#dlErr').textContent = '';
  actualizarUrl();
  $('#dLanding').showModal();
}
const slugify = (s) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
function actualizarUrl() { $('#f_url').textContent = location.origin + '/' + ($('#f_slug').value || '…'); }
$('#f_slug').oninput = actualizarUrl;
$('#f_titulo').oninput = () => { if (!slugOriginal) { $('#f_slug').value = slugify($('#f_titulo').value).slice(0, 50); actualizarUrl(); } };
$('#dlGuardar').onclick = async () => {
  const d = { slug: slugify($('#f_slug').value), slug_original: slugOriginal, activa: $('#f_activa').checked ? 1 : 0, puntos: $('#f_puntos').value.split('\n').map((x) => x.trim()).filter(Boolean) };
  CAMPOS.forEach((k) => (d[k] = $('#f_' + k).value.trim()));
  try { await api('landing', { method: 'PUT', body: d }); $('#dLanding').close(); toast('Landing guardada'); cargarGrupos(); cargarLandings(); }
  catch (e) { $('#dlErr').textContent = e.message; }
};
$('#dlBorrar').onclick = async () => {
  if (!confirm('¿Borrar esta landing? Los contactos que ya trajo se quedan.')) return;
  await api('landing?slug=' + encodeURIComponent(slugOriginal), { method: 'DELETE' });
  $('#dLanding').close(); toast('Landing borrada'); cargarLandings();
};

// ---------- Importar ----------
let FILAS = [];
function parseCSV(txt) {
  const filas = []; let f = [], c = '', q = false;
  const sep = (txt.split('\n')[0].match(/;/g) || []).length > (txt.split('\n')[0].match(/,/g) || []).length ? ';' : ',';
  for (let i = 0; i < txt.length; i++) {
    const ch = txt[i];
    if (q) { if (ch === '"' && txt[i + 1] === '"') { c += '"'; i++; } else if (ch === '"') q = false; else c += ch; }
    else if (ch === '"') q = true;
    else if (ch === sep) { f.push(c); c = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && txt[i + 1] === '\n') i++; f.push(c); filas.push(f); f = []; c = ''; }
    else c += ch;
  }
  if (c || f.length) { f.push(c); filas.push(f); }
  return filas.filter((r) => r.some((x) => x.trim()));
}
$('#iArchivo').onchange = async () => {
  const file = $('#iArchivo').files[0]; if (!file) return;
  const filas = parseCSV((await file.text()).replace(/^﻿/, ''));
  const cab = filas.shift().map((h) => h.toLowerCase().trim());
  const idx = (re) => cab.findIndex((h) => re.test(h));
  const iE = idx(/e-?mail|subscriber|correo/), iN = idx(/^(name|nombre|first ?name)$/), iG = idx(/group|grupo/), iS = idx(/status|estado/), iD = idx(/subscribed|creado|date|fecha/);
  if (iE < 0) { $('#iPrevia').textContent = 'No encuentro la columna de email en ese archivo.'; return; }
  FILAS = filas.map((r) => ({ email: r[iE], nombre: iN >= 0 ? r[iN] : '', grupos: iG >= 0 ? r[iG] : '', estado: iS >= 0 ? r[iS] : '', creado: iD >= 0 && /^\d{4}-\d{2}-\d{2}/.test(r[iD] || '') ? r[iD].slice(0, 19) : null }));
  $('#iPrevia').textContent = `${FILAS.length} filas listas. Columnas: email = «${cab[iE]}»${iN >= 0 ? `, nombre = «${cab[iN]}»` : ''}${iG >= 0 ? `, grupos = «${cab[iG]}»` : ''}.`;
  $('#iBoton').disabled = !FILAS.length;
};
$('#iBoton').onclick = async () => {
  $('#iBoton').disabled = true; let n = 0, m = 0;
  for (let i = 0; i < FILAS.length; i += 20) {
    $('#iPrevia').textContent = `Importando… ${i}/${FILAS.length}`;
    const r = await api('importar', { method: 'POST', body: { filas: FILAS.slice(i, i + 20), grupo: $('#iGrupo').value.trim(), origen: $('#iOrigen').value.trim() } });
    n += r.importados; m += r.descartados;
  }
  $('#iPrevia').textContent = `Hecho: ${n} contactos importados${m ? `, ${m} descartados por email no válido` : ''}.`;
  toast('Importación terminada'); cargarGrupos();
};

// ---------- Ajustes ----------
async function cargarAjustes() {
  const a = await api('ajustes');
  $('#aSenderEstado').className = 'aviso' + (a.sender_key ? ' ok' : '');
  $('#aSenderEstado').innerHTML = a.sender_key ? 'Sender conectado (clave ' + esc(a.sender_key) + ').' + (a.sender_error ? '<br>Último error: ' + esc(a.sender_error) : '') : 'Sender no está conectado todavía.';
  $('#aWebhook').value = a.webhook;
  $('#aPend').textContent = a.sender_key ? ('Pendientes de subir: ' + a.pendientes + (a.con_error ? ' · con error: ' + a.con_error : '')) : '';
  $('#aFirmaB').textContent = a.firma ? 'Cambiar clave de firma (ya guardada)' : 'Guardar clave de firma';
}
$('#aGuardar').onclick = async () => {
  try { await api('ajustes', { method: 'POST', body: { sender_key: $('#aKey').value } }); toast('Sender conectado'); $('#aKey').value = ''; cargarAjustes(); }
  catch (e) { toast(e.message); }
};
$('#aQuitar').onclick = async () => { if (confirm('¿Desconectar Sender?')) { await api('ajustes', { method: 'POST', body: { sender_key: '' } }); cargarAjustes(); } };
$('#aFirmaB').onclick = async () => { try { await api('ajustes', { method: 'POST', body: { sender_secret: $('#aFirma').value } }); $('#aFirma').value = ''; toast('Guardada'); cargarAjustes(); } catch (e) { toast(e.message); } };
let subiendo = false;
function esperar(seg, texto) {
  return new Promise(function (ok) {
    var n = seg;
    (function tic() {
      $('#aProgreso').textContent = texto + ' · siguiente tanda en ' + n + ' s';
      if (n <= 0) return ok();
      n--; setTimeout(tic, 1000);
    })();
  });
}
async function subirTodo(reintentar) {
  if (subiendo) return;
  subiendo = true;
  let hechos = 0, errores = 0, primera = true, vacias = 0;
  try {
    for (let i = 0; i < 400; i++) {
      const r = await api('sender/sincronizar', { method: 'POST', body: { reintentar: primera && reintentar } });
      primera = false;
      hechos += r.hechos; errores += r.errores;
      const txt = 'Subidos: ' + hechos + ' · pendientes: ' + r.pendientes + (errores ? ' · con error: ' + errores : '');
      $('#aProgreso').textContent = txt;
      if (r.pendientes === 0) break;
      if (r.parar) { vacias = r.hechos === 0 ? vacias + 1 : 0; if (vacias > 6) { $('#aProgreso').textContent = txt + ' · Sender sigue pidiendo esperar; vuelve a pulsar en unos minutos'; break; } await esperar((r.espera || 65) + 5, txt + ' · Sender pide ir más despacio, espero'); continue; }
      if (r.hechos === 0 && r.errores === 0) break;
      await esperar(22, txt);
    }
  } catch (e) { toast(e.message); }
  subiendo = false;
  cargarAjustes();
}
$('#aSync').onclick = () => {
  if (!confirm('Se subirán a Sender todos los contactos activos, cada uno a su grupo. No se envía ningún correo. ¿Seguimos?')) return;
  subirTodo(false);
};
$('#aReint').onclick = () => subirTodo(true);
$('#aPassB').onclick = async () => { try { await api('ajustes', { method: 'POST', body: { nueva_password: $('#aPass').value } }); $('#aPass').value = ''; toast('Contraseña cambiada'); } catch (e) { toast(e.message); } };
$('#aSalir').onclick = async () => { await api('salir', { method: 'POST' }); location.reload(); };

inicio();
