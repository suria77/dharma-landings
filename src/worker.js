// Punto de entrada: reparte cada petición a su módulo y deja el resto a los archivos estáticos (public/)
import * as portada from '../functions/index.js';
import * as landing from '../functions/[slug].js';
import * as alta from '../functions/api/alta.js';
import * as admin from '../functions/api/admin/[[ruta]].js';
import * as baja from '../functions/baja.js';
import * as privacidad from '../functions/privacidad.js';

const metodo = (mod, m) => mod['onRequest' + m[0] + m.slice(1).toLowerCase()] || mod.onRequest;

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const ruta = url.pathname.replace(/\/+$/, '') || '/';
    const m = request.method;
    const estatico = () => env.ASSETS.fetch(request);
    const contexto = (params = {}) => ({ request, env, params, next: estatico, waitUntil: (p) => ctx.waitUntil(p) });
    const llamar = async (mod, params) => {
      const fn = metodo(mod, m);
      return fn ? fn(contexto(params)) : new Response('Método no permitido', { status: 405 });
    };

    try {
      if (ruta === '/') return await llamar(portada);
      if (ruta === '/api/alta') return await llamar(alta);
      if (ruta === '/api/admin' || ruta.startsWith('/api/admin/')) {
        return await llamar(admin, { ruta: ruta.split('/').slice(3).filter(Boolean) });
      }
      if (ruta === '/baja') return await llamar(baja);
      if (ruta === '/privacidad') return await llamar(privacidad);
      if (/^\/[^/.]+$/.test(ruta) && (m === 'GET' || m === 'HEAD')) {
        return await landing.onRequestGet(contexto({ slug: decodeURIComponent(ruta.slice(1)) }));
      }
    } catch (e) {
      console.error('Error', e && e.stack || e);
      if (ruta.startsWith('/api/admin')) return new Response(JSON.stringify({ error: 'Error interno: ' + String((e && e.message) || e).slice(0, 200) }), { status: 500, headers: { 'content-type': 'application/json' } });
      return new Response('Error interno', { status: 500 });
    }
    return estatico();
  },
};
