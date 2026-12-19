// Puente: el navegador habla solo con este dominio (fuera de Cloudflare) y esta función,
// desde el servidor, reenvía el alta al sistema principal (base de datos + Sender).
// Así el formulario sigue funcionando aunque el operador bloquee las IPs de Cloudflare.
export default async function handler(req, res) {
  if (req.method !== 'POST') { res.status(405).json({ ok: false, error: 'metodo' }); return; }
  try {
    const cuerpo = typeof req.body === 'string' ? req.body : JSON.stringify(req.body || {});
    const r = await fetch('https://landings.dharmaeterno.com/api/alta', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: cuerpo,
    });
    const txt = await r.text();
    res.status(r.status).setHeader('content-type', 'application/json').send(txt);
  } catch (e) {
    res.status(502).json({ ok: false, error: 'puente' });
  }
}
