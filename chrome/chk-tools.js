// ☑ Outils de cases à cocher : « Tout cocher / Tout décocher » (case maître à état partiel) et détection des cases qui ne se cliquent pas
// (désactivée, de taille nulle, recouverte par un autre élément, ou qui ne change pas d'état au clic). Aucun gestionnaire en ligne (CSP).
(function () {
  if (window.chkEnhance) return;
  const st = document.createElement('style');
  st.textContent = `.chk-master{display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin:4px 0 6px;padding:3px 6px;border-radius:6px;background:var(--bg,#f4f4f6);font-size:12px}
  .chk-master label{display:inline-flex;gap:5px;align-items:center;font-weight:700;margin:0}
  .chk-master button{font-size:11px;padding:1px 8px;border-radius:99px;background:transparent;color:inherit;border:1px solid var(--bd,#ccc);cursor:pointer;width:auto;margin:0}
  .chk-bad{outline:2px dashed #dc2626!important;outline-offset:2px}
  [data-pc=form] label>input[type=checkbox]{flex:none;width:16px!important;height:16px!important;margin:1px 0 0!important;align-self:flex-start}`;
  document.head.appendChild(st);
  const boxes = (root, sel) => [...root.querySelectorAll(sel)].filter(c => !c.disabled || true);
  /** Détecte les cases non cliquables d'un groupe visible. Retourne [{el, why}] et les entoure en rouge. */
  window.chkAudit = (root, sel) => {
    const bad = [];
    boxes(root, sel).forEach(c => {
      c.classList.remove('chk-bad'); c.removeAttribute('data-chkwhy');
      if (!c.getClientRects().length) return; // bloc replié : contrôlé à l'ouverture
      let why = '';
      const r = c.getBoundingClientRect(), cs = getComputedStyle(c);
      if (c.disabled) why = 'désactivée';
      else if (cs.pointerEvents === 'none') why = 'clic bloqué par le style (pointer-events)';
      else if (r.width < 8 || r.height < 8) why = 'taille nulle ou trop petite';
      else {
        c.scrollIntoView({ block: 'nearest' });
        const r2 = c.getBoundingClientRect(); const e = document.elementFromPoint(r2.left + r2.width / 2, r2.top + r2.height / 2);
        if (e && e !== c && !(e.closest && c.closest('label') && e.closest('label') === c.closest('label'))) why = 'recouverte par ' + e.tagName.toLowerCase();
        else { const b = c.checked; c.click(); const ch = c.checked !== b; if (c.checked !== b) c.click(); if (!ch) why = 'ne change pas d’état au clic'; }
      }
      if (why) { c.classList.add('chk-bad'); c.dataset.chkwhy = why; c.title = '⚠ ' + why; bad.push({ el: c, why }); }
    });
    return bad;
  };
  const name = (c) => ((c.closest('label') || {}).textContent || c.dataset.pcwn || c.dataset.pccy || c.dataset.pcref || '?').trim().replace(/\s+/g, ' ').slice(0, 45);
  /** Ajoute « Tout cocher / Tout décocher » au-dessus du groupe de cases `sel` (dans `root`) et contrôle leur cliquabilité. */
  window.chkEnhance = (root, sel, label) => {
    const list = [...root.querySelectorAll(sel)]; if (!list.length) return;
    const host = list[0].closest('div'); if (!host || host.previousElementSibling && host.previousElementSibling.classList.contains('chk-master')) return;
    const bar = document.createElement('div'); bar.className = 'chk-master';
    bar.innerHTML = `<label><input type="checkbox" data-chkall> Tout cocher / décocher</label><button type="button" data-chk="on">Tout cocher</button><button type="button" data-chk="off">Tout décocher</button><span class="meta" data-chkinfo></span>`;
    host.before(bar);
    const master = bar.querySelector('[data-chkall]'), info = bar.querySelector('[data-chkinfo]');
    const live = () => list.filter(c => !c.disabled); 
    const sync = () => { const l = live(), n = l.filter(c => c.checked).length; master.checked = !!l.length && n === l.length; master.indeterminate = n > 0 && n < l.length; info.textContent = n + ' / ' + l.length + ' cochée(s)'; };
    const setAll = (v) => { live().forEach(c => { if (c.checked !== v) { c.checked = v; c.dispatchEvent(new Event('change', { bubbles: true })); } }); sync(); };
    master.addEventListener('change', () => setAll(master.checked));
    bar.querySelectorAll('[data-chk]').forEach(b => b.addEventListener('click', () => setAll(b.dataset.chk === 'on')));
    list.forEach(c => c.addEventListener('change', sync)); sync();
    const audit = () => { const bad = window.chkAudit(root, sel); sync(); if (bad.length && window.qaNeed) window.qaNeed(`${bad.length} case(s) de « ${label || 'ce groupe'} » ne se cliquent pas : ` + bad.slice(0, 4).map(x => name(x.el) + ' (' + x.why + ')').join(' ; '), bar); return bad; };
    const det = host.closest('details'); if (det) det.addEventListener('toggle', () => { if (det.open) setTimeout(audit, 50); }); else setTimeout(audit, 50);
    if (det && det.open) setTimeout(audit, 50);
    bar.__audit = audit;
  };
})();
