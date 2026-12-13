import { html, pagina, CONTACTO } from './_lib.js';

const ES = `<h1>Política de privacidad</h1>
<p><b>Responsable:</b> Dharma Eterno (Carlos “Suria” Pombo). Contacto: <a href="mailto:${CONTACTO}">${CONTACTO}</a>.</p>
<p><b>Qué datos recogemos:</b> tu nombre (si lo escribes) y tu correo electrónico, junto con la fecha y la página desde la que te suscribiste.</p>
<p><b>Para qué:</b> enviarte el material gratuito que has pedido y, después, correos sobre meditación, música, poesía y sabiduría espiritual, incluidas presentaciones de nuestros packs y cursos.</p>
<p><b>Base legal:</b> tu consentimiento, que das al marcar la casilla del formulario. Puedes retirarlo en cualquier momento.</p>
<p><b>Quién trata los datos por nosotros:</b> Cloudflare (alojamiento de esta web y de la base de datos) y Sender (envío de correos). Ambos actúan como encargados del tratamiento con las garantías que exige el RGPD. No vendemos ni cedemos tus datos a nadie.</p>
<p><b>Cuánto tiempo:</b> mientras sigas suscrito. Si te das de baja, dejamos de escribirte y solo conservamos lo imprescindible para respetar tu baja.</p>
<p><b>Tus derechos:</b> puedes acceder, rectificar, suprimir u oponerte al uso de tus datos, y pedir su portabilidad, escribiendo a <a href="mailto:${CONTACTO}">${CONTACTO}</a>. Todos los correos incluyen un enlace para darte de baja. Si crees que no hemos atendido bien tu solicitud, puedes reclamar ante la Agencia Española de Protección de Datos (aepd.es).</p>`;

const EN = `<h1>Privacy policy</h1>
<p><b>Controller:</b> Dharma Eterno (Carlos “Suria” Pombo), Spain. Contact: <a href="mailto:${CONTACTO}">${CONTACTO}</a>.</p>
<p><b>Data we collect:</b> your name (if you provide it) and your email address, with the date and the page where you subscribed.</p>
<p><b>Purpose:</b> to send you the free material you requested and, afterwards, emails about meditation, music, poetry and spiritual wisdom, including our packs and courses.</p>
<p><b>Legal basis:</b> your consent, given by ticking the box on the form. You can withdraw it at any time.</p>
<p><b>Processors:</b> Cloudflare (website and database hosting) and Sender (email delivery), both under GDPR safeguards. We never sell or share your data.</p>
<p><b>Retention:</b> while you remain subscribed. If you unsubscribe we stop emailing you and keep only what is needed to respect that choice.</p>
<p><b>Your rights:</b> access, rectification, erasure, objection and portability: write to <a href="mailto:${CONTACTO}">${CONTACTO}</a>. Every email has an unsubscribe link. You may also complain to the Spanish Data Protection Agency (aepd.es).</p>`;

export async function onRequestGet({ request }) {
  const en = new URL(request.url).searchParams.get('lang') === 'en';
  return html(pagina({ titulo: en ? 'Privacy policy' : 'Política de privacidad', idioma: en ? 'en' : 'es',
    cuerpo: `<main class="simple"><div class="tarjeta legal">${en ? EN : ES}</div></main>` }));
}
