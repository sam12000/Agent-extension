// 🗂 Sessions : une conversation par onglet. La liste dépliante (sous la barre de session) liste les sessions ouvertes, permet d'y revenir (↩ Ouvrir : l'onglet
// passe au premier plan et sa conversation s'affiche) et d'en supprimer une (ou toutes les autres) sans vider les autres onglets.

// La liste n'est plus une carte ajoutée au fil (elle restait figée sur l'état du moment) : c'est un volet dépliant
// unique sous la barre de session (#sessPanel), redessiné à chaque changement (onglet ouvert, fermé, renommé, session
// supprimée ou vidée, bascule de session).
function sessPanelEl() {
  let pn = document.getElementById('sessPanel');
  const msgs = document.getElementById('msgs'); if (!msgs) return null;
  if (!pn) {
    pn = document.createElement('div'); pn.id = 'sessPanel'; pn.hidden = true;
    pn.style.cssText = 'background:#f0fdfa;border-bottom:1px solid #67e8f9;padding:6px 10px;font-size:12px;max-height:45vh;overflow:auto';
    pn.innerHTML = '<div style="display:flex;align-items:center;gap:6px"><b style="flex:1">🗂 Sessions ouvertes</b><button type="button" data-se="close" title="Replier la liste">▴ Replier</button></div><div class="meta">Une session = la conversation d’un onglet. Clique une session pour y revenir. Supprimer une session ne touche ni aux scénarios ni aux résultats.</div><div data-se="list"></div><div class="acts" data-se="bulk"></div>';
    msgs.parentNode.insertBefore(pn, msgs);
    const openFrom = async (id) => {
      const ok = await openSession(id);
      if (ok === 'busy') add('sys', '⏳ Une exécution est en cours : la session s’ouvrira à la fin de l’exécution.');
      else if (!ok) { add('err', 'Onglet fermé : session introuvable.'); sessRefreshAll(); }
    };
    pn.addEventListener('keydown', (e) => { const r = e.target.closest('[data-se-row]'); if (r && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); openFrom(+r.dataset.seRow); } });
    pn.addEventListener('click', async (e) => {
      const b = e.target.closest('button');
      if (!b) { const r = e.target.closest('[data-se-row]'); if (r) openFrom(+r.dataset.seRow); return; }
      if (b.dataset.se === 'close') { sessPanelToggle(false); return; }
      if (b.dataset.seOpen !== undefined && b.dataset.seOpen !== '') { openFrom(+b.dataset.seOpen); return; }
      if (b.dataset.seDel !== undefined) { if (b.dataset.cur === '1') await sessClearCurrent(); else await sessDelete(+b.dataset.seDel); return; }
      if (b.dataset.se === 'others') {
        if (!(await panelConfirm('Supprimer toutes les autres sessions ?', { ok: 'Supprimer' }))) return;
        for (const [id, s] of [...tabSessions]) if (id !== curTab) { try { s.box.remove(); } catch (_) { /* déjà retiré */ } tabSessions.delete(id); }
        sessPrev = null; sessRefreshAll();
      }
    });
  }
  return pn;
}
let sessPanelSeq = 0;
async function sessPanelDraw() {
  const pn = document.getElementById('sessPanel'); if (!pn || pn.hidden) return;
  const seq = ++sessPanelSeq;
  const items = [{ id: curTab, current: true, box: msgBox }];
  for (const [id, s] of tabSessions) if (id !== curTab) items.push({ id, current: false, box: s.box });
  for (const it of items) {
    it.n = it.box ? it.box.children.length : 0;
    try { const t = it.id != null ? await chrome.tabs.get(it.id) : null; it.title = t ? (t.title || t.url || 'Onglet') : 'Session de ce panneau'; it.url = t && t.url ? new URL(t.url).host : ''; } catch (_) { it.title = '(onglet fermé)'; it.url = ''; it.closed = true; }
  }
  if (seq !== sessPanelSeq) return; // un dessin plus récent est en cours
  pn.querySelector('[data-se=list]').innerHTML = items.map(it => `<div class="mdl"${it.current || it.closed || it.id == null ? '' : ` data-se-row="${it.id}" role="button" tabindex="0" title="Revenir sur cette session (onglet et conversation)" style="cursor:pointer"`}><b>${it.current ? '🟢 ' : ''}${esc(String(it.title).slice(0, 60))}</b> <span class="meta">${esc(it.url)} · ${it.n} message(s)${it.current ? ' · session affichée' : ''}</span>
      <div class="acts">${it.current ? '' : `<button class="primary" data-se-open="${it.id == null ? '' : it.id}" ${it.closed ? 'disabled title="Onglet fermé"' : ''}>↩ Ouvrir</button>`}<button data-se-del="${it.id == null ? '' : it.id}" data-cur="${it.current ? 1 : 0}" ${it.current && (run || runTabId != null) ? 'disabled title="Exécution en cours"' : ''}>${it.current ? '🧹 Vider la session' : '🗑 Supprimer'}</button></div></div>`).join('');
  const others = items.length - 1;
  pn.querySelector('[data-se=bulk]').innerHTML = others ? `<button data-se="others">🗑 Supprimer les ${others} autre(s) session(s)</button>` : '<span class="meta">Aucune autre session ouverte.</span>';
}
/** Déplie / replie la liste des sessions (open : true, false ou bascule). */
function sessPanelToggle(open) {
  const pn = sessPanelEl(); if (!pn) return null;
  pn.hidden = open === undefined ? !pn.hidden : !open;
  sessPanelDraw().catch(() => {}); sessBarDraw().catch(() => {});
  return pn;
}
/** Compatibilité : le bouton 🗂 de l'en-tête déplie maintenant la liste vivante (plus de carte figée dans le fil). */
function openSessionsCard() { return sessPanelToggle(true); }

// ---------- Suppression / vidage : confirmation dans le panneau, puis mise à jour de toutes les vues ----------
/** Redessine la liste des sessions et la barre de session. */
function sessRefreshAll() {
  sessPanelDraw().catch(() => {});
  if (typeof sessBarDraw === 'function') sessBarDraw().catch(() => {});
}
/** Supprime la session d'un autre onglet (sa conversation) ; l'onglet lui-même reste ouvert. */
async function sessDelete(id) {
  if (id === curTab) return sessClearCurrent();
  const s = tabSessions.get(id); if (!s) { sessRefreshAll(); return false; }
  let t = null; try { t = await chrome.tabs.get(id); } catch (_) { /* fermé */ }
  if (!(await panelConfirm(`Supprimer la session de « ${String((t && (t.title || t.url)) || 'cet onglet').slice(0, 60)} » ?\nSa conversation est effacée ; l’onglet reste ouvert.`, { ok: 'Supprimer' }))) return false;
  try { s.box.remove(); } catch (_) { /* déjà retiré */ }
  tabSessions.delete(id); if (sessPrev === id) sessPrev = null;
  sessRefreshAll(); add('sys', '🗑 Session supprimée.');
  return true;
}
/** 🧹 Vide la session affichée (messages, plan, cas en cours d'édition) — la session reste ouverte. */
async function sessClearCurrent() {
  if (run || runTabId != null) { add('sys', '⏳ Une exécution est en cours : vide la session après son arrêt.'); return false; }
  if (!(await panelConfirm('Vider la session affichée (messages, plan, cas en cours d’édition) ?', { ok: 'Vider' }))) return false;
  $('reset').click(); add('sys', '🧹 Session vidée.'); sessRefreshAll();
  return true;
}

/** Revient sur une session : met son onglet au premier plan (et sa fenêtre) puis affiche sa conversation dans le panneau. */
async function openSession(tabId) {
  let t; try { t = await chrome.tabs.get(tabId); } catch (_) { return false; }
  try { await chrome.tabs.update(tabId, { active: true }); } catch (_) { return false; }
  try { if (chrome.windows && chrome.windows.update) await chrome.windows.update(t.windowId, { focused: true }); } catch (_) { /* fenêtre déjà au premier plan */ }
  if (run || runTabId != null) { pendingTab = tabId; return 'busy'; }
  switchSession(tabId, true);
  if (typeof add === 'function') add('sys', '↩ Session de l’onglet « ' + String(t.title || t.url || 'onglet').slice(0, 60) + ' » ouverte.');
  return true;
}

// ---------- Barre de session (supprimée en 3.102 à la demande : plus d'affichage permanent des sessions) ----------
let sessPrev = null;
async function sessBarDraw() {
  const old = document.getElementById('sessBar'); if (old) old.remove(); // plus de barre permanente : la liste 🗂 de l'en-tête suffit
}
(() => {
  if (typeof switchSession !== 'function') return;
  const orig = switchSession;
  switchSession = function (tabId, force) {
    const cur = () => (typeof curTab !== 'undefined' ? curTab : null);
    const before = cur();
    const r = orig.apply(this, arguments);
    if (cur() !== before && before != null) sessPrev = before;
    sessRefreshAll();
    return r;
  };
  setTimeout(() => sessBarDraw().catch(() => {}), 800);
  // Mise à jour en direct : onglet fermé, ouvert ou renommé
  if (chrome.tabs) {
    const later = () => setTimeout(sessRefreshAll, 150);
    if (chrome.tabs.onRemoved) chrome.tabs.onRemoved.addListener((id) => { if (sessPrev === id) sessPrev = null; later(); });
    if (chrome.tabs.onCreated) chrome.tabs.onCreated.addListener(later);
    if (chrome.tabs.onUpdated) chrome.tabs.onUpdated.addListener((id, info) => { if ((info.title || info.url) && (id === curTab || tabSessions.has(id))) later(); });
  }
})();
