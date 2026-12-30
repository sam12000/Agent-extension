// ▶ Bloc « Exécution » : récapitulatif VIVANT de tout ce qui est renseigné dans la carte d'un module (page testée, cases cochées, listes choisies, champs remplis),
// affiché juste avant le bouton qui lance l'exécution. Ajouté automatiquement aux cartes de modules (classe card-in) ; la carte « Tickets de test » le place elle-même.
// Rien n'est lu en dehors de la carte ; les champs de type mot de passe, clé ou jeton ne sont jamais repris.
(function () {
  if (typeof document === 'undefined') return;
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const SECRET = /pass|mot de passe|token|jeton|secret|cl[ée] ?(api|secr)|apikey|api-key/i;
  const short = (v, n = 70) => { v = String(v || '').replace(/\s+/g, ' ').trim(); return v.length > n ? v.slice(0, n) + '…' : v; };
  const labelOf = (el) => {
    const lb = el.closest('label'); let t = '';
    if (lb) { const c = lb.cloneNode(true); c.querySelectorAll('input,select,textarea,button,option').forEach(x => x.remove()); t = c.textContent; }
    if (!t.trim() && el.id) { const l2 = document.querySelector(`label[for="${el.id}"]`); if (l2) t = l2.textContent; }
    return short(t || el.getAttribute('aria-label') || el.title || el.placeholder || '', 80).replace(/[:：]\s*$/, '');
  };
  /** Lignes du récapitulatif : [[bloc, [texte…]]…] */
  function scan(card, host, skip) {
    const groups = new Map();
    card.querySelectorAll('input,select,textarea').forEach((el) => {
      if (host.contains(el) || el.disabled || el.type === 'hidden' || el.type === 'password' || el.type === 'file' || el.type === 'radio' && !el.checked) return;
      if (skip && el.matches(skip)) return;
      if (el.closest('[data-eb-skip]')) return;
      const lab = labelOf(el); if (SECRET.test(lab) || SECRET.test(el.name || '') || SECRET.test(el.id || '')) return;
      let line = '';
      if (el.type === 'checkbox') { if (!el.checked) return; line = '☑ ' + (lab || 'option cochée'); }
      else if (el.tagName === 'SELECT') { const o = el.options[el.selectedIndex]; if (!o || !o.value && (!o.text.trim() || /^[—–-]/.test(o.text.trim()))) return; line = (lab ? lab + ' : ' : '') + short(o.text, 60); }
      else if (el.type === 'radio') line = '◉ ' + (lab || el.value);
      else { if (!String(el.value || '').trim()) return; line = (lab ? lab + ' : ' : '') + short(el.value); }
      const fs = el.closest('fieldset'); const g = fs && fs.querySelector(':scope>legend') ? short([...fs.querySelector(':scope>legend').childNodes].filter(n=>n.nodeType===3||(n.nodeType===1&&n.tagName==='B')).map(n=>n.textContent).join(''), 50) : 'Général';
      if (!groups.has(g)) groups.set(g, []); groups.get(g).push(line);
    });
    return [...groups.entries()];
  }
  /** Monte le bloc dans `card`. o : { title?, extra?: async () => [[intitulé, texte]…], skip?: sélecteur CSS à ignorer, anchor?: élément avant lequel insérer } */
  function execBlockMount(card, o = {}) {
    if (!card || card.querySelector('[data-eb]')) return null;
    // o.into : le récapitulatif est posé dans un bloc existant (le bloc « Exécution » de la carte), sans fieldset imbriqué
    const fs = document.createElement(o.into ? 'div' : 'fieldset'); fs.dataset.eb = '1';
    if (!o.into) fs.style.cssText = 'border:1px solid var(--bd);border-radius:8px;padding:6px 10px;margin:8px 0';
    fs.innerHTML = `${o.into ? '' : `<legend><b>${esc(o.title || '▶ Exécution — ce qui sera lancé')}</b></legend>`}<div class="meta">Récapitulatif de ce qui est renseigné dans les autres blocs ; il se met à jour tout seul. Vérifie-le avant de lancer.</div><div data-eb-list></div>`;
    let anchor = o.anchor;
    if (!anchor) { const prim = [...card.querySelectorAll('button.primary')].find(b => !fs.contains(b)); anchor = prim ? (prim.closest('.acts') || prim) : null; }
    // Bloc indépendant : jamais imbriqué dans un autre bloc (fieldset) de la carte → posé avant le bloc de premier niveau qui contient le bouton de lancement
    if (!o.into && anchor) { let top = null, n = anchor.parentNode; while (n && n !== card) { if (n.tagName === 'FIELDSET') top = n; n = n.parentNode; } if (top) anchor = top; }
    if (o.into) o.into.appendChild(fs);
    else if (anchor && anchor.parentNode) anchor.parentNode.insertBefore(fs, anchor); else card.appendChild(fs);
    const list = fs.querySelector('[data-eb-list]'); let tm = null, busy = false;
    const draw = async () => {
      if (busy) return; busy = true;
      try {
        const rows = [];
        try { const t = typeof getTab === 'function' ? await getTab() : null; if (t && /^https?:/i.test(t.url || '')) rows.push(['Page testée', [short(t.url, 90)]]); } catch (_) { /* onglet inconnu */ }
        if (typeof o.extra === 'function') { try { (await o.extra() || []).forEach(([k, v]) => { if (v != null && v !== '') rows.push([k, Array.isArray(v) ? v : [v]]); }); } catch (_) { /* extra facultatif */ } }
        scan(card, fs, o.skip).forEach(([g, l]) => rows.push([g, l]));
        const h = rows.length ? rows.map(([g, l]) => `<div style="margin:3px 0"><b>${esc(g)}</b><ul style="margin:2px 0 2px 16px;padding:0;font-size:12px">${l.slice(0, 14).map(x => `<li>${esc(x)}</li>`).join('')}${l.length > 14 ? `<li class="meta">… +${l.length - 14}</li>` : ''}</ul></div>`).join('') : '<div class="meta">Rien n’est encore renseigné.</div>';
        if (list._h !== h) { list._h = h; list.innerHTML = h; }
      } finally { busy = false; }
    };
    const later = () => { clearTimeout(tm); tm = setTimeout(draw, 250); };
    ['input', 'change', 'click'].forEach(ev => card.addEventListener(ev, later));
    new MutationObserver(later).observe(card, { childList: true, subtree: true });
    draw(); return fs;
  }
  window.execBlockMount = execBlockMount;
  // Montage automatique sur les cartes de modules (hors cartes qui le placent elles-mêmes ou qui n'ont rien à lancer)
  const auto = (card) => {
    if (!card.matches || !card.matches('.card-in') || card.dataset.ebDone || card.dataset.ebOff) return;
    setTimeout(() => {
      if (card.dataset.ebDone || card.querySelector('[data-eb]')) return;
      const nCtl = card.querySelectorAll('input:not([type=hidden]),select,textarea').length, hasRun = !!card.querySelector('button.primary');
      if (!card.querySelector('h3') || nCtl < 2 || !hasRun || card.querySelector('table,[data-mtab]') || card.dataset.lpe || card.dataset.pe) return;
      card.dataset.ebDone = '1'; execBlockMount(card);
    }, 600);
  };
  new MutationObserver((ms) => ms.forEach(m => m.addedNodes.forEach(n => { if (n.nodeType === 1) { auto(n); n.querySelectorAll && n.querySelectorAll('.card-in').forEach(auto); } }))).observe(document.body, { childList: true, subtree: true });
})();
