// Options → 🎨 Apparence : palettes, couleurs au choix et import d'un modèle de design de référence (ui-theme.js).
(function () {
  const anchor = document.getElementById('uiTheme'); if (!anchor) return;
  const grp = anchor.closest('.grp'); const box = document.createElement('div'); box.id = 'uiColorsBox'; grp.appendChild(box);
  const e = (s) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  async function draw(msg) {
    const cur = { ...UI_PRESETS.encre, ...((await uiGetColors()) || {}) };
    box.innerHTML = `<label style="margin-top:12px">Couleurs de l’extension</label>
      <div style="display:flex;flex-wrap:wrap;gap:6px;margin:4px 0 8px">${Object.entries(UI_PRESETS).map(([k, p]) => `<button type="button" data-uip="${k}" title="${e(p.name)}" style="display:inline-flex;align-items:center;gap:6px;background:#fff;color:#1d1d1d;border:1px solid ${cur.hdr === p.hdr && cur.accent === p.accent ? p.accent : '#d4d4d8'};border-radius:999px;padding:4px 10px 4px 4px;font-weight:600"><span style="width:22px;height:22px;border-radius:50%;background:linear-gradient(135deg,${p.hdr} 50%,${p.accent} 50%)"></span>${e(p.name)}</button>`).join('')}</div>
      <div style="display:grid;grid-template-columns:auto 1fr;gap:6px 10px;align-items:center;max-width:460px">${UI_KEYS.map(([k, l]) => `<input type="color" data-uic="${k}" value="${e(cur[k])}" style="width:44px;height:30px;padding:0;border:1px solid #d4d4d8;border-radius:6px"><span style="font-size:13px">${e(l)} <code style="font-size:11px;color:#6b6b6b">${e(cur[k])}</code></span>`).join('')}</div>
      <div style="margin:10px 0 4px;padding:8px 10px;border-radius:10px;background:${e(cur.bg)};border:1px solid #e3e3e6;max-width:460px"><div style="background:${e(cur.hdr)};color:${uiOn(cur.hdr)};border-radius:8px;padding:6px 10px;font-weight:700;font-size:12px">Aperçu de l’en-tête</div><div style="margin-top:6px;background:${e(cur.modopen)};border-left:3px solid ${e(cur.accent)};border-radius:6px;padding:6px 10px;font-size:12px">Module ouvert <button type="button" style="margin-left:6px;background:${e(cur.accent)};color:${uiOn(cur.accent)};border:0;border-radius:6px;padding:2px 8px;font-weight:700">Action</button></div></div>
      <label style="margin-top:10px">Modèle de design de référence</label>
      <div style="font-size:12px;color:var(--mut);margin-bottom:4px">Importe les jetons de couleur de ton design system (JSON W3C, Style Dictionary, Figma Tokens) ou un fichier CSS avec des variables (<code>--primary: #…</code>) : les couleurs principales, d’accent et de fond sont reprises.</div>
      <input type="file" data-uif accept=".json,.css,application/json,text/css" style="max-width:460px">
      <div style="display:flex;gap:8px;margin-top:8px"><button type="button" data-uir>↺ Couleurs par défaut</button></div>
      <div data-uim style="font-size:13px;margin-top:6px">${msg || ''}</div>`;
  }
  const save = async (patch, msg) => { const cur = (await uiGetColors()) || {}; const next = { ...UI_PRESETS.encre, ...cur, ...patch }; delete next.name; await chrome.storage.local.set({ uiColors: next }); uiApplyColors(next); await draw(msg); };
  box.addEventListener('click', async (ev) => {
    const p = ev.target.closest('[data-uip]'); if (p) { const pr = { ...UI_PRESETS[p.dataset.uip] }; delete pr.name; await save(pr, `✔ Palette « ${e(UI_PRESETS[p.dataset.uip].name)} » appliquée.`); return; }
    if (ev.target.closest('[data-uir]')) { await chrome.storage.local.remove('uiColors'); uiApplyColors(null); await draw('✔ Couleurs par défaut rétablies.'); }
  });
  box.addEventListener('change', async (ev) => {
    const c = ev.target.closest('[data-uic]'); if (c) { await save({ [c.dataset.uic]: c.value }, '✔ Couleur enregistrée (appliquée aussitôt).'); return; }
    const f = ev.target.closest('[data-uif]'); if (f && f.files[0]) {
      try { const t = await f.files[0].text(); const r = uiFromDesign(t, f.files[0].name); const patch = {}; ['hdr', 'accent', 'modopen', 'bg'].forEach(k => { if (r[k]) patch[k] = r[k]; });
        await save(patch, `✔ Modèle « ${e(f.files[0].name)} » importé : ${r.found} couleur(s) reprise(s) sur ${r.total} jeton(s) de couleur.`); }
      catch (err) { const m = box.querySelector('[data-uim]'); if (m) m.textContent = '❌ ' + err.message; }
    }
  });
  draw();
})();
