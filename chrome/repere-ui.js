// Repères dans la page de l'agent : un 📍 (localisation) ou un lien ouvert depuis un résultat
//  - fige le lien / le bouton utilisé (📌, reste visible et repérable),
//  - fait clignoter le bloc d'origine (carte + ligne du tableau),
//  - garde le panneau à la même position (pas de saut vers le bas quand un message est ajouté),
//  - ↩ « Revenir au bloc d'origine » en un clic.
// Aussi : repli / fermeture (avec ce qui en dépend) des résultats de l’Explorateur.
(function () {
  const HIT = '[data-ar="loc"],[data-loc],[data-rc="loc"],[data-pcloc],button[title*="Repérer"],button[data-a="loc"],a[href]:not([href^="#"])';
  const scroller = (el) => { for (let n = el; n && n !== document.body; n = n.parentElement) { if (n.scrollHeight > n.clientHeight + 4 && /(auto|scroll)/.test(getComputedStyle(n).overflowY)) return n; } return document.getElementById('msgs'); };
  let last = null;

  document.addEventListener('click', (e) => {
    const t = e.target && e.target.closest && e.target.closest(HIT); if (!t) return;
    const block = t.closest('.m, .wolf-b'); if (!block) return;
    const sc = scroller(block), top = sc ? sc.scrollTop : 0;
    window.__keepScroll = Date.now() + 8000;
    if (sc) [0, 120, 500, 1200, 2500].forEach(ms => setTimeout(() => { if (Date.now() < window.__keepScroll) sc.scrollTop = top; }, ms));
    // 1. fige le lien / le bouton
    t.classList.add('lnk-frozen'); t.dataset.frozen = '1';
    if (t.tagName === 'A' && !t.dataset.frozenTitle) { t.dataset.frozenTitle = '1'; t.title = (t.title ? t.title + ' · ' : '') + '📌 lien figé : ouvert depuis ce bloc'; }
    if (t.tagName === 'BUTTON') t.setAttribute('aria-pressed', 'true');
    // 2. fait clignoter le bloc d'origine (ligne de tableau + carte)
    const row = t.closest('tr') || t.closest('li');
    [row, block].forEach(x => { if (!x) return; x.classList.remove('blk-flash'); void x.offsetWidth; x.classList.add('blk-flash'); setTimeout(() => x.classList.remove('blk-flash'), 4200); });
    document.querySelectorAll('.blk-origin').forEach(x => x.classList.remove('blk-origin'));
    (row || block).classList.add('blk-origin'); last = { block, row, t };
    showBack();
  }, true);

  document.addEventListener('click', (e) => { const w = e.target && e.target.closest && e.target.closest('.wolf-b[data-wid]'); if (w && e.target.closest('button,a,[data-a],[data-ar],[data-rc]')) window.__wfClick = { id: w.dataset.wid, at: Date.now() }; }, true);

  function showBack() {
    let b = document.getElementById('blkBack');
    if (!b) { b = document.createElement('button'); b.id = 'blkBack'; b.type = 'button'; b.textContent = '↩ Revenir au bloc d’origine'; b.title = 'Revenir au résultat d’où vient la localisation ou le lien'; document.body.appendChild(b);
      b.onclick = () => { if (!last || !last.block.isConnected) { b.remove(); return; } window.__keepScroll = 0; (last.row && last.row.isConnected ? last.row : last.block).scrollIntoView({ block: 'center', behavior: 'smooth' }); [last.row, last.block].forEach(x => { if (!x) return; x.classList.remove('blk-flash'); void x.offsetWidth; x.classList.add('blk-flash'); setTimeout(() => x.classList.remove('blk-flash'), 4200); }); }; }
    b.hidden = false; clearTimeout(showBack.t); showBack.t = setTimeout(() => { b.hidden = true; }, 60000);
  }

  // ---- Résultats de l’Explorateur : repli + fermeture (avec les résultats qui en dépendent) ----
  function wolfFold(d) {
    if (!d || d.dataset.wf || !d.classList.contains('bot') || (d.textContent || '').length < 250 || d.classList.contains('typing')) return;
    d.dataset.wf = '1';
    const body = document.createElement('div'); body.className = 'wf-body'; while (d.firstChild) body.appendChild(d.firstChild);
    const t = body.querySelector('h3,h4,b,strong'); const title = ((t ? t.textContent : body.textContent) || '').trim().replace(/\s+/g, ' ').slice(0, 70) || 'Résultat';
    const head = document.createElement('div'); head.className = 'wf-head';
    head.innerHTML = '<span class="wf-title"></span><button type="button" class="wf-fold" aria-expanded="true" title="Replier / déplier ce résultat">▾</button><button type="button" class="wf-close" title="Fermer ce résultat et ceux qui en dépendent" aria-label="Fermer ce résultat">✕</button>';
    head.querySelector('.wf-title').textContent = title;
    const set = (open) => { d.classList.toggle('wf-folded', !open); head.querySelector('.wf-fold').setAttribute('aria-expanded', String(open)); };
    head.querySelector('.wf-fold').onclick = (ev) => { ev.stopPropagation(); set(d.classList.contains('wf-folded')); };
    head.querySelector('.wf-title').onclick = () => { if (d.classList.contains('wf-folded')) set(true); };
    head.querySelector('.wf-close').onclick = (ev) => { ev.stopPropagation(); const nx = []; for (let n = d.nextElementSibling; n && n.dataset.wfFrom === d.dataset.wid; n = n.nextElementSibling) nx.push(n); nx.forEach(x => x.remove()); d.remove(); };
    d.append(head, body);
    if (!d.dataset.wid) d.dataset.wid = 'w' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
  }
  const hook = () => { const box = document.querySelector('[data-w=msgs]') || document.querySelector('.wolf-msgs'); if (!box || box.__wf) return !!box && box.__wf; box.__wf = true;
    new MutationObserver((ms) => ms.forEach(m => m.addedNodes.forEach(n => { if (n.nodeType === 1 && n.classList.contains('wolf-b')) { if (window.__wfClick && Date.now() - window.__wfClick.at < 30000 && !n.classList.contains('me')) n.dataset.wfFrom = window.__wfClick.id; queueMicrotask(() => wolfFold(n)); } }))).observe(box, { childList: true }); return true; };
  new MutationObserver(() => { hook(); }).observe(document.body, { childList: true, subtree: true });
  window.wolfFold = wolfFold;
})();
