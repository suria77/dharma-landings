import { html, pagina, esc, LOGO } from './_lib.js';

// Portada: todos los regalos gratuitos activos (sirve como "link in bio")
export async function onRequestGet({ env }) {
  const { results } = await env.DB.prepare("SELECT slug,titulo,subtitulo,imagen_url,idioma FROM landings WHERE activa=1 AND idioma='es' ORDER BY creada DESC").all();
  const cuerpo = `<main class="portada">
  <header class="portada-cab"><img src="${LOGO}" alt="Dharma Eterno"><h1>Regalos para el camino</h1>
  <p>PDF gratuitos de Dharma Eterno: sabiduría de maestros, mitología sagrada y prácticas para el día a día.</p></header>
  <div class="rejilla">${results.map((l) => `<a class="ficha" href="/${esc(l.slug)}">
    ${l.imagen_url ? `<img src="${esc(l.imagen_url)}" alt="" loading="lazy">` : '<div class="ficha-sin">✦</div>'}
    <div><h2>${esc(l.titulo)}</h2>${l.subtitulo ? `<p>${esc(l.subtitulo)}</p>` : ''}<span>Descargar gratis →</span></div></a>`).join('') || '<p>Pronto habrá nuevos regalos.</p>'}
  </div></main>`;
  return html(pagina({ titulo: 'Regalos gratuitos · Dharma Eterno', descripcion: 'PDF gratuitos de espiritualidad, meditación y sabiduría de los maestros.', cuerpo }));
}
