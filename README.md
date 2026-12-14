# Landings y contactos · Dharma Eterno

Landings de captación (PDF gratis), base de contactos propia (Cloudflare D1) y envío con Sender.

- `/` portada con todos los PDF gratuitos publicados (sirve como enlace en la bio)
- `/<dirección>` cada landing
- `/admin` panel: contactos, grupos, landings, importar CSV, Sender
- `/privacidad` política de privacidad · `/baja` darse de baja

Publicación: Cloudflare Workers (Workers Builds) conectado a este repositorio. El nombre del proyecto debe ser `dharma-landings`. Los archivos estáticos salen de `public/` y la base de datos D1 se enlaza sola por `wrangler.jsonc`.
