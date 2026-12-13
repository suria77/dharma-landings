import { esc, html, pagina, contar } from './_lib.js';

const RESERVADAS = new Set(['admin', 'privacidad', 'privacy', 'baja', 'api', 'estilo.css', 'landing.js', 'favicon.ico', 'robots.txt']);

export const T = {
  es: {
    nombre: 'Tu nombre', email: 'Tu correo electrónico',
    consent: 'Acepto recibir el PDF y los correos de Dharma Eterno (meditación, música y sabiduría espiritual). Puedo darme de baja cuando quiera. He leído la <a href="/privacidad" target="_blank">política de privacidad</a>.',
    enviando: 'Enviando…', error: 'Algo no ha ido bien. Revisa tu correo e inténtalo de nuevo.',
    gracias: '¡Gracias! Aquí tienes tu regalo', graciasTxt: 'Tu PDF ya está listo. Guárdalo en tu dispositivo para tenerlo siempre a mano.',
    descargar: 'Descargar PDF', gratis: 'Gratis', noSpam: 'Sin spam. Puedes darte de baja en un clic.',
    aviso: ['¡Gracias por confiar en nosotros!', 'Recibirás puntualmente nuestro boletín de temática espiritual.', 'Siempre podrás anular la suscripción desde el enlace de baja que aparece en la parte inferior de cada correo.'],
  },
  en: {
    nombre: 'Your name', email: 'Your email address',
    consent: 'I agree to receive the PDF and emails from Dharma Eterno (meditation, music and spiritual wisdom). I can unsubscribe at any time. I have read the <a href="/privacidad?lang=en" target="_blank">privacy policy</a>.',
    enviando: 'Sending…', error: 'Something went wrong. Please check your email and try again.',
    gracias: 'Thank you! Here is your gift', graciasTxt: 'Your PDF is ready. Save it on your device so you always have it at hand.',
    descargar: 'Download PDF', gratis: 'Free', noSpam: 'No spam. Unsubscribe in one click.',
    aviso: ['Thank you for trusting us!', 'You will regularly receive our newsletter on spiritual topics.', 'You can always unsubscribe using the unsubscribe link at the bottom of every email.'],
  },
};

export function renderLanding(l, preview = false) {
  const t = T[l.idioma] || T.es;
  let puntos = [];
  try { puntos = JSON.parse(l.puntos || '[]'); } catch { puntos = String(l.puntos || '').split('\n'); }
  puntos = puntos.map((p) => String(p).trim()).filter(Boolean);
  const parrafos = String(l.texto || '').split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);

  const cuerpo = `
<main class="landing">
  ${preview ? '<div class="aviso-preview">Vista previa · esta landing está en borrador</div>' : ''}
  <section class="hero">
    ${l.imagen_url ? `<div class="hero-img"><img src="${esc(l.imagen_url)}" alt="${esc(l.titulo)}"></div>` : ''}
    <div class="hero-txt">
      ${l.antetitulo ? `<p class="antetitulo">${esc(l.antetitulo)}</p>` : `<p class="antetitulo">${t.gratis}</p>`}
      <h1>${esc(l.titulo)}</h1>
      ${l.subtitulo ? `<p class="subtitulo">${esc(l.subtitulo)}</p>` : ''}
      <a href="#formulario" class="boton ir">${esc(l.boton || 'Quiero mi PDF gratis')} ↓</a>
    </div>
  </section>
  <section class="contenido">
    ${parrafos.map((p) => `<p>${esc(p).replace(/\n/g, '<br>')}</p>`).join('')}
    ${puntos.length ? `<ul class="puntos">${puntos.map((p) => `<li>${esc(p)}</li>`).join('')}</ul>` : ''}
  </section>
  <section class="caja-form" id="formulario">
    <form id="alta" novalidate data-slug="${esc(l.slug)}" data-lang="${esc(l.idioma)}">
      <label class="campo"><span>${t.nombre}</span><input name="nombre" autocomplete="given-name" maxlength="80"></label>
      <label class="campo"><span>${t.email}</span><input name="email" type="email" autocomplete="email" required maxlength="200"></label>
      <label class="oculto" aria-hidden="true">Web<input name="web" tabindex="-1" autocomplete="off"></label>
      <label class="consent"><input type="checkbox" name="consent" required><span>${t.consent}</span></label>
      <button type="submit" class="boton">${esc(l.boton || 'Quiero mi PDF gratis')}</button>
      <p class="nospam">${t.noSpam}</p>
      <p class="error" role="alert" hidden>${t.error}</p>
    </form>
    <div id="gracias" class="gracias" hidden>
      <div class="sello">✦</div>
      <h2>${esc(l.gracias_titulo || t.gracias)}</h2>
      <p>${esc(l.gracias_texto || t.graciasTxt)}</p>
      <a id="descarga" class="boton" href="#" target="_blank" rel="noopener">${t.descargar}</a>
      ${l.cta2_url ? `<a class="boton secundario" href="${esc(l.cta2_url)}" target="_blank" rel="noopener">${esc(l.cta2_texto || 'Descubre más')}</a>` : ''}
    </div>
  </section>
  <section class="aviso-final"><p class="av-t">${t.aviso[0]}</p><p>${t.aviso[1]}</p><p>${t.aviso[2]}</p></section>
</main>
<script>window.__T=${JSON.stringify({ enviando: t.enviando })};window.__T0=Date.now();</script>
<script src="/landing.js" defer></script>`;

  return pagina({
    titulo: l.titulo, descripcion: l.subtitulo || parrafos[0] || '', imagen: l.imagen_url,
    cuerpo, color: l.color || '#7e22c5', idioma: l.idioma, noindex: preview,
  });
}

export async function onRequestGet({ params, env, request, next }) {
  const slug = String(params.slug || '').toLowerCase();
  if (RESERVADAS.has(slug) || slug.includes('.')) return next();
  const l = await env.DB.prepare('SELECT * FROM landings WHERE slug=?').bind(slug).first();
  if (!l) return next();
  const url = new URL(request.url);
  const preview = !l.activa;
  if (preview && url.searchParams.get('preview') !== '1') return next();
  if (!preview) { try { await contar(env.DB, slug, 'vistas'); } catch {} }
  return html(renderLanding(l, preview));
}
