(() => {
  const f = document.getElementById('alta');
  if (!f) return;
  const err = f.querySelector('.error');
  const btn = f.querySelector('button');
  const textoBoton = btn.textContent;
  f.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    err.hidden = true;
    const email = f.email.value.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { f.email.focus(); err.hidden = false; return; }
    if (!f.consent.checked) { f.consent.focus(); f.consent.parentElement.style.color = '#9b1c1c'; return; }
    btn.disabled = true; btn.textContent = window.__T.enviando;
    try {
      const r = await fetch('/api/alta', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ slug: f.dataset.slug, email, nombre: f.nombre.value.trim(), consent: true, web: f.web.value, t: Date.now() - window.__T0 }),
      });
      const d = await r.json();
      if (!r.ok || !d.ok) throw new Error(d.error || 'error');
      const g = document.getElementById('gracias');
      const a = document.getElementById('descarga');
      if (d.descarga) a.href = d.descarga; else a.hidden = true;
      f.hidden = true; g.hidden = false;
      g.scrollIntoView({ behavior: 'smooth', block: 'center' });
    } catch (e) {
      err.hidden = false; btn.disabled = false; btn.textContent = textoBoton;
    }
  });
})();
