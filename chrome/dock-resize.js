// ↕ Barre du bas ajustable : les options de lancement (modes, génération, verrouillage, paiement…) sont regroupées dans une zone
// dont la hauteur se règle en tirant la poignée ━━ (ou au clavier : flèches haut / bas sur la poignée). La zone de saisie reste toujours visible.
(function () {
  const first = document.getElementById('dockHint'), foot = document.querySelector('body > footer'), bar = document.getElementById('dockBar');
  if (!first || !foot || !bar || document.getElementById('dockScroll')) return;
  const wrap = document.createElement('div'); wrap.id = 'dockScroll';
  wrap.style.cssText = 'overflow-y:auto;overflow-x:hidden;flex:0 1 auto;min-height:0';
  first.parentNode.insertBefore(wrap, first);
  for (let n = first, nx; n && n !== foot; n = nx) { nx = n.nextSibling; wrap.appendChild(n); }
  const grip = document.createElement('div'); grip.id = 'dockGrip'; grip.tabIndex = 0; grip.setAttribute('role', 'separator'); grip.setAttribute('aria-orientation', 'horizontal'); grip.setAttribute('aria-label', 'Ajuster la hauteur de la barre du bas');
  grip.title = 'Tire pour agrandir ou réduire la barre du bas (double-clic : taille automatique)';
  grip.style.cssText = 'height:9px;cursor:ns-resize;background:var(--card);border-top:1px solid var(--bd);display:flex;align-items:center;justify-content:center;touch-action:none';
  grip.innerHTML = '<span style="width:44px;height:3px;border-radius:2px;background:#94a3b8"></span>';
  bar.parentNode.insertBefore(grip, bar);
  const KEY = 'dockH';
  const set = (h, save = true) => { if (h == null) { wrap.style.maxHeight = ''; wrap.style.height = ''; } else { h = Math.max(40, Math.min(h, innerHeight - 160)); wrap.style.height = ''; wrap.style.maxHeight = h + 'px'; } if (save) { try { chrome.storage.local.set({ [KEY]: h }); } catch (_) { /* hors extension */ } } };
  const cur = () => wrap.getBoundingClientRect().height;
  let y0 = 0, h0 = 0;
  const move = (e) => set(h0 + (y0 - e.clientY), false);
  const up = (e) => { document.removeEventListener('pointermove', move); document.removeEventListener('pointerup', up); set(cur() >= wrap.scrollHeight - 1 ? null : cur()); };
  grip.addEventListener('pointerdown', (e) => { e.preventDefault(); y0 = e.clientY; h0 = cur(); document.addEventListener('pointermove', move); document.addEventListener('pointerup', up); });
  grip.addEventListener('dblclick', () => set(null));
  grip.addEventListener('keydown', (e) => { if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); set(cur() + (e.key === 'ArrowUp' ? 30 : -30)); } });
  try { chrome.storage.local.get(KEY).then((v) => { if (v[KEY]) set(v[KEY], false); }); } catch (_) { /* défaut */ }
})();
