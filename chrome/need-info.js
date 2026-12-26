// ℹ Messages d'information clignotants : quand une action ne peut pas se faire parce qu'une condition manque (case à cocher, champ requis, page à choisir…),
// l'utilisatrice voit immédiatement POURQUOI.
//  • message d'avertissement (ligne « ⚠ … » d'une carte) : il clignote et reste visible ;
//  • clic sur un bouton grisé : un bandeau clignotant près du bouton donne la raison (attribut data-why, sinon title, sinon message générique).
// Les personnes qui demandent moins d'animations (prefers-reduced-motion) voient le même message, surligné et fixe.
(function () {
  if (window.qaNeed) return;
  const st = document.createElement('style');
  st.textContent = `@keyframes qaBlink{0%,100%{background:#fff3cd;box-shadow:0 0 0 2px #f59e0b}50%{background:#fecaca;box-shadow:0 0 0 3px #dc2626}}
  .qa-blink{animation:qaBlink .8s ease-in-out 5;background:#fff3cd;border-radius:6px;padding:3px 7px;color:#1f2937}
  .qa-need{margin:6px 0;font-size:12.5px;font-weight:600;border:1px solid #f59e0b}
  @media (prefers-reduced-motion:reduce){.qa-blink{animation:none;box-shadow:0 0 0 2px #dc2626}}
  button:disabled,input[type=button]:disabled{pointer-events:none}`;
  document.head.appendChild(st);
  const blink = (el) => { if (!el) return; el.classList.remove('qa-blink'); void el.offsetWidth; el.classList.add('qa-blink'); el.setAttribute('role', 'status'); try { el.scrollIntoView({ block: 'nearest' }); } catch (_) { /* hors écran */ } clearTimeout(el.__qb); el.__qb = setTimeout(() => el.classList.remove('qa-blink'), 6500); };
  let cur = null;
  /** Affiche un bandeau d'information clignotant près de `anchor` (bouton, case…) : qaNeed('Coche « J’ai relu l’attendu »', bouton). */
  window.qaNeed = (msg, anchor) => {
    if (cur) { cur.remove(); cur = null; }
    const d = document.createElement('div'); d.className = 'qa-need'; d.setAttribute('aria-live', 'polite'); d.textContent = 'ℹ️ ' + String(msg || 'Action indisponible : une condition n’est pas remplie (case à cocher, champ requis ou page à ouvrir).');
    const host = anchor && anchor.parentElement ? anchor.parentElement : document.body;
    host.insertBefore(d, anchor && anchor.parentElement ? anchor.nextSibling : null); cur = d; blink(d);
    setTimeout(() => { if (cur === d) { d.remove(); cur = null; } }, 9000);
    return d;
  };
  // Clic sur un bouton grisé (les boutons grisés ne reçoivent pas le clic : on cherche celui qui est sous le pointeur)
  document.addEventListener('click', (e) => {
    if (e.target.closest && e.target.closest('.qa-need')) return;
    const x = e.clientX, y = e.clientY; if (!(x || y)) return;
    for (const b of document.querySelectorAll('button:disabled')) {
      const r = b.getBoundingClientRect(); if (r.width < 2 || x < r.left || x > r.right || y < r.top || y > r.bottom) continue;
      window.qaNeed(b.dataset.why || b.title || '', b); return;
    }
  }, true);
  // Messages d'avertissement d'une carte (« ⚠ … » posé dans une ligne .meta) : ils clignotent
  const WARN = /^\s*(⚠|⛔)/;
  const check = (n) => { const el = n && (n.nodeType === 1 ? n : n.parentElement); const m = el && el.closest ? el.closest('.meta,[data-ac=msg],[data-rg=msg],[data-rg=msg2]') : null; if (m && WARN.test(m.textContent || '') && m.dataset.qaw !== m.textContent) { m.dataset.qaw = m.textContent; blink(m); } };
  new MutationObserver((ms) => ms.forEach(m => check(m.type === 'characterData' ? m.target : m.target))).observe(document.body, { childList: true, characterData: true, subtree: true });
})();
