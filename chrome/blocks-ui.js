// 🎨 Blocs des modules : chaque bloc (fieldset) a sa couleur et son design, se déplie / se replie (clic sur le titre) et SE DÉPLACE dans son module
// (⬆ ⬇, glisser la poignée ⠿, ou Alt+↑ / Alt+↓ sur le titre) ; l'ordre choisi est mémorisé par module, « ↺ Ordre d'origine » le rétablit.
// L'état replié est mémorisé par module et par bloc dans ce navigateur. Aucun contenu n'est déplacé hors du bloc : les modules continuent de fonctionner à l'identique.
(function () {
  if (typeof document === 'undefined') return;
  const PAL = ['#7c3aed', '#2563eb', '#059669', '#d97706', '#db2777', '#0891b2', '#65a30d', '#dc2626'];
  let state = {}; try { state = JSON.parse(localStorage.getItem('blkFold') || '{}'); } catch (_) { state = {}; }
  const save = () => { try { localStorage.setItem('blkFold', JSON.stringify(state)); } catch (_) { /* stockage indisponible */ } };
  const st = document.createElement('style');
  st.textContent = `fieldset[data-blk]{border:1px solid color-mix(in srgb,var(--blk) 45%,transparent)!important;border-left:5px solid var(--blk)!important;border-radius:10px!important;background:color-mix(in srgb,var(--blk) 7%,transparent);padding:4px 10px 8px!important;transition:background .15s}
fieldset[data-blk]>legend{background:var(--blk);color:#fff;border-radius:99px;padding:2px 12px;margin-left:2px;cursor:pointer;user-select:none;font-size:12.5px}
fieldset[data-blk]>legend b{color:#fff}
fieldset[data-blk]>legend::after{content:' ▾';font-size:11px}
fieldset[data-blk].blk-closed>legend::after{content:' ▸'}
fieldset[data-blk].blk-closed{background:color-mix(in srgb,var(--blk) 3%,transparent);padding-bottom:2px!important}
fieldset[data-blk].blk-closed>.blk-body{display:none}
fieldset[data-blk]>legend:focus-visible{outline:2px solid var(--blk);outline-offset:2px}
fieldset[data-blk]>legend .blk-mv{display:inline-flex;gap:2px;margin-left:8px;vertical-align:middle}
fieldset[data-blk]>legend .blk-mv span{cursor:pointer;opacity:.85;padding:0 3px;border-radius:4px;font-size:11px;line-height:16px}
fieldset[data-blk]>legend .blk-mv span:hover{background:rgba(255,255,255,.25);opacity:1}
fieldset[data-blk]>legend .blk-mv .blk-grip{cursor:grab}
[data-mv].blk-dragging{opacity:.45}
[data-mv].blk-over-before{box-shadow:0 -3px 0 0 var(--blk,#7c3aed)}
[data-mv].blk-over-after{box-shadow:0 3px 0 0 var(--blk,#7c3aed)}
.blk-submv{display:flex;gap:2px;justify-content:flex-end;margin:0 0 2px;font-size:11px}.blk-submv span,summary .blk-mv span{cursor:pointer;padding:0 4px;border:1px solid var(--bd);border-radius:6px;font-size:11px;opacity:.85}.blk-submv span:hover,summary .blk-mv span:hover{opacity:1;background:var(--code,#f3f0ff)}summary .blk-mv{display:inline-flex;gap:2px;margin-left:8px}
.blk-bar{display:flex;gap:6px;justify-content:flex-end;margin:4px 0 0}.blk-bar button{font-size:11px;padding:1px 8px;border-radius:99px;background:transparent;color:inherit;border:1px solid var(--bd);cursor:pointer}`;
  document.head.appendChild(st);
  const cardOf = (fs) => fs.closest('.m, .card-in, .plan') || fs.parentElement;
  const keyOf = (fs, leg) => ((cardOf(fs).querySelector('h3') || {}).textContent || 'module').trim().slice(0, 40) + '|' + leg.textContent.replace(/[▾▸]/g, '').trim().slice(0, 50);
  function set(fs, open) {
    fs.classList.toggle('blk-closed', !open);
    const l = fs.querySelector(':scope>legend'); if (l) l.setAttribute('aria-expanded', open ? 'true' : 'false');
  }
  // ---- Déplacement des blocs dans leur module ----
  let ord = {}; try { ord = JSON.parse(localStorage.getItem('blkOrder') || '{}'); } catch (_) { ord = {}; }
  const saveOrd = () => { try { localStorage.setItem('blkOrder', JSON.stringify(ord)); } catch (_) { /* stockage indisponible */ } };
  const cardKey = (c) => ((c.querySelector('h3') || {}).textContent || 'module').trim().slice(0, 40);
  /** Groupes de blocs frères (même parent) d'un module : seuls ces blocs-là s'échangent leur place. */
  const groupsOf = (card) => { const m = new Map(); card.querySelectorAll('[data-mv]').forEach(f => { if (cardOf(f) !== card) return; if (!m.has(f.parentNode)) m.set(f.parentNode, []); m.get(f.parentNode).push(f); }); return [...m.values()]; };
  const persist = (card) => { const ck = cardKey(card); groupsOf(card).forEach((g, gi) => { ord[ck + '|g' + gi] = g.map(f => f.dataset.blkKey); }); saveOrd(); };
  /** Remet les blocs d'un groupe dans l'ordre voulu, sans toucher aux éléments qui ne sont pas des blocs. */
  function reorder(group, keys) {
    const want = keys.map(k => group.find(f => f.dataset.blkKey === k)).filter(Boolean).concat(group.filter(f => !keys.includes(f.dataset.blkKey)));
    if (want.every((f, i) => f === group[i])) return;
    const marks = group.map(f => { const c = document.createComment('blk'); f.parentNode.insertBefore(c, f); return c; });
    want.forEach((f, i) => marks[i].parentNode.insertBefore(f, marks[i]));
    marks.forEach(c => c.remove());
  }
  function applyOrder(card) { const ck = cardKey(card); groupsOf(card).forEach((g, gi) => { const saved = ord[ck + '|g' + gi]; if (saved) reorder(g, saved); }); }
  function move(fs, dir) {
    const card = cardOf(fs), g = (groupsOf(card).find(x => x.includes(fs)) || []), i = g.indexOf(fs), o = g[i + dir]; if (!o) return;
    if (dir < 0) o.parentNode.insertBefore(fs, o); else o.parentNode.insertBefore(fs, o.nextSibling);
    persist(card); fs.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    const l = fs.querySelector(':scope>legend, :scope>summary, :scope .blk-submv span'); if (l && l.focus) l.focus();
  }
  let dragFs = null;
  function addMove(fs, leg) {
    const mv = document.createElement('span'); mv.className = 'blk-mv';
    const mk = (txt, title, fn) => { const b = document.createElement('span'); b.textContent = txt; b.title = title; b.setAttribute('role', 'button'); b.setAttribute('aria-label', title); b.onclick = (e) => { e.stopPropagation(); e.preventDefault(); fn(); }; return b; };
    const grip = mk('⠿', 'Glisser pour déplacer ce bloc', () => {}); grip.className = 'blk-grip'; grip.draggable = true;
    grip.addEventListener('dragstart', (e) => { dragFs = fs; fs.classList.add('blk-dragging'); try { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', 'blk'); e.dataTransfer.setDragImage(fs, 12, 12); } catch (_) { /* navigateur sans dataTransfer */ } e.stopPropagation(); });
    grip.addEventListener('dragend', () => { fs.classList.remove('blk-dragging'); document.querySelectorAll('.blk-over-before,.blk-over-after').forEach(x => x.classList.remove('blk-over-before', 'blk-over-after')); dragFs = null; });
    mv.append(mk('⬆', 'Monter ce bloc', () => move(fs, -1)), mk('⬇', 'Descendre ce bloc', () => move(fs, 1)), grip);
    if (leg.tagName === 'SUMMARY' || leg.tagName === 'LEGEND') leg.appendChild(mv); else { const bar = document.createElement('div'); bar.className = 'blk-submv'; mv.className = ''; mv.style.display = 'contents'; bar.appendChild(mv); leg.insertBefore(bar, leg.firstChild); }
    leg.addEventListener('keydown', (e) => { if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) { e.preventDefault(); move(fs, e.key === 'ArrowUp' ? -1 : 1); } });
  }
  const overOf = (e) => { if (!dragFs) return null; let t = e.target.closest && e.target.closest('[data-mv]'); while (t && t.parentNode !== dragFs.parentNode) t = t.parentNode && t.parentNode.closest ? t.parentNode.closest('[data-mv]') : null; return (t && t !== dragFs && cardOf(t) === cardOf(dragFs)) ? t : null; };
  document.addEventListener('dragover', (e) => { const t = overOf(e); if (!t) return; e.preventDefault(); const r = t.getBoundingClientRect(), before = e.clientY < r.top + r.height / 2; t.classList.toggle('blk-over-before', before); t.classList.toggle('blk-over-after', !before); });
  document.addEventListener('dragleave', (e) => { const t = e.target.closest && e.target.closest('[data-mv]'); if (t && !t.contains(e.relatedTarget)) t.classList.remove('blk-over-before', 'blk-over-after'); });
  document.addEventListener('drop', (e) => { const t = overOf(e); if (!t) return; e.preventDefault(); const r = t.getBoundingClientRect(); if (e.clientY < r.top + r.height / 2) t.parentNode.insertBefore(dragFs, t); else t.parentNode.insertBefore(dragFs, t.nextSibling); t.classList.remove('blk-over-before', 'blk-over-after'); persist(cardOf(dragFs)); });
  function resetOrder(card) {
    const ck = cardKey(card); Object.keys(ord).forEach(k => { if (k.startsWith(ck + '|g')) delete ord[k]; }); saveOrd();
    groupsOf(card).forEach(g => reorder(g, [...g].sort((a, b) => (+a.dataset.blk) - (+b.dataset.blk)).map(f => f.dataset.blkKey)));
  }
  function enhance(fs) {
    if (fs.dataset.blk) return;
    const leg = fs.querySelector(':scope>legend'); if (!leg) return;
    const card = cardOf(fs), sibs = [...card.querySelectorAll('fieldset')];
    const i = Math.max(0, sibs.indexOf(fs));
    fs.dataset.blk = String(i); fs.style.setProperty('--blk', PAL[i % PAL.length]);
    const body = document.createElement('div'); body.className = 'blk-body';
    [...fs.childNodes].forEach(n => { if (n !== leg) body.appendChild(n); });
    fs.appendChild(body);
    leg.tabIndex = 0; leg.setAttribute('role', 'button'); leg.title = 'Cliquer pour replier / déplier ce bloc';
    const k = keyOf(fs, leg); fs.dataset.blkKey = k; fs.dataset.mv = '1';
    addMove(fs, leg);
    set(fs, state[k] === true);   // 3.190.5 : blocs repliés par défaut à l'ouverture d'un module
    const toggle = () => { const open = fs.classList.contains('blk-closed'); set(fs, open); state[k] = open; save(); };
    leg.addEventListener('click', toggle);
    leg.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); } });
    // barre « Tout déplier / Tout replier » une seule fois par module, avant le premier bloc
    if (sibs.length > 1 && sibs[0] === fs && !card.querySelector('.blk-bar')) {
      const bar = document.createElement('div'); bar.className = 'blk-bar';
      const mk = (txt, open) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = txt; b.onclick = () => card.querySelectorAll('fieldset[data-blk]').forEach(f => { set(f, open); const l = f.querySelector(':scope>legend'); if (l) { state[f.dataset.blkKey || keyOf(f, l)] = open; } save(); }); return b; };
      bar.append(mk('▾ Tout déplier', true), mk('▸ Tout replier', false));
      const rs = document.createElement('button'); rs.type = 'button'; rs.textContent = '↺ Ordre d’origine'; rs.title = 'Rétablir l’ordre d’origine des blocs de ce module'; rs.onclick = () => resetOrder(card); bar.append(rs);
      fs.parentNode.insertBefore(bar, fs);
    }
  }
  /** Sous-blocs : volets dépliables (details) et lignes de squad E2E, déplaçables dans leur bloc comme les blocs. */
  function enhanceSub(el) {
    if (el.dataset.mv) return;
    const host = el.tagName === 'DETAILS' ? el.querySelector(':scope>summary') : el;
    if (!host) return;
    const label = (host.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 50); if (!label) return;
    el.dataset.blkKey = 'sub|' + label; el.dataset.mv = '1'; el.dataset.blk = String([...el.parentNode.children].indexOf(el));
    addMove(el, host);
  }
  const run = () => {
    const fresh = [...document.querySelectorAll('fieldset:not([data-blk])')];
    const subs = [...document.querySelectorAll('.plan details:not([data-mv]), .plan .e2e-row:not([data-mv])')].filter(d => !d.closest('.blk-submv'));
    if (!fresh.length && !subs.length) return;
    fresh.forEach(enhance); subs.forEach(enhanceSub);
    new Set([...fresh, ...subs].map(f => f.dataset.mv ? cardOf(f) : null).filter(Boolean)).forEach(applyOrder);
  };
  new MutationObserver(run).observe(document.body, { childList: true, subtree: true });
  run();
})();
