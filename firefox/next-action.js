// 👉 Guidage de l'action suivante : après chaque clic sur un bouton d'action, le bouton à utiliser ensuite passe en gras et
// clignote quelques instants (bouton apparu suite à l'action, sinon bouton suivant de la même carte, de préférence principal).
// Purement visuel : aucun clic n'est déclenché automatiquement.
(() => {
  const ROOT_SEL = '#msgs, main, body';
  const SKIP = '.fold-btn, .mod-reset, .res-del, .trk-bin, [data-rc], .x, .lnkdel, [data-rm], [data-tgdel], [aria-label="Fermer"], #meca-host *';
  let before = null, lastNext = null, timer = null;
  const root = () => document.querySelector(ROOT_SEL);
  const usable = (b) => b && b.isConnected && !b.disabled && !b.hidden && b.getClientRects().length && getComputedStyle(b).visibility !== 'hidden' && !b.closest('[hidden], .folded .fold-body') && !b.matches(SKIP);
  const clear = () => { if (lastNext) { lastNext.classList.remove('qa-next', 'qa-next-blink', 'qa-done-blink', 'qa-done'); lastNext.removeAttribute('data-qa-done'); lastNext = null; } };
  function mark(b, done) {
    clear(); lastNext = b;
    b.classList.add('qa-next', done ? 'qa-done-blink' : 'qa-next-blink'); if (done) { b.classList.add('qa-done'); b.dataset.qaDone = '1'; if (!b.title) b.title = 'Tâche terminée : action suivante'; }
    setTimeout(() => b.classList.remove('qa-next-blink', 'qa-done-blink'), 2600); // 3 clignotements, puis reste en gras
    clearTimeout(timer); timer = setTimeout(clear, done ? 60000 : 15000);
  }
  // ✅ Fin d'une tâche longue (exécution, tracking, IA…) : le bouton à utiliser ensuite passe en VERT.
  // Une tâche longue = une opération en cours (bandeau ⏳) ou une exécution a démarré dans les 5 s ; sa fin = plus rien en cours,
  // et de nouveaux boutons apparus depuis le clic (carte de résultat).
  let task = null;
  const busy = () => { const op = document.getElementById('opStatus'); return (op && !op.hidden) || (typeof run !== 'undefined' && !!run); };
  function watchTask(clicked) {
    if (task) task.obs.disconnect();
    const t = { t0: Date.now(), before, clicked, sawBusy: false };
    const check = () => {
      if (Date.now() - t.t0 > 15 * 60000) return stop();
      if (busy()) { t.sawBusy = true; return; }
      if (!t.sawBusy) { if (Date.now() - t.t0 > 5000) stop(); return; } // action courte : guidage habituel (bleu)
      const fresh = [...(root() || document).querySelectorAll('button')].filter(b => usable(b) && !t.before.has(b) && b !== clicked && !b.closest('#opStatus'));
      if (!fresh.length) return;
      const cards = [...new Set(fresh.map(b => b.closest('.m, .card, section, fieldset')).filter(Boolean))];
      const last = cards[cards.length - 1]; const inLast = last ? fresh.filter(b => last.contains(b)) : fresh;
      const nb = inLast.find(b => b.classList.contains('primary')) || inLast[0];
      if (nb) { mark(nb, true); stop(); }
    };
    const stop = () => { t.obs.disconnect(); clearInterval(t.iv); if (task === t) task = null; };
    let pend = false;
    t.obs = new MutationObserver(() => { if (pend) return; pend = true; setTimeout(() => { pend = false; check(); }, 300); });
    t.obs.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden', 'disabled'] });
    t.iv = setInterval(check, 1000);
    task = t;
  }
  function pick(clicked, card) {
    const all = [...(root() || document).querySelectorAll('button')].filter(usable);
    // 1. bouton apparu suite à l'action (le plus récent, de préférence principal)
    const fresh = all.filter(b => before && !before.has(b) && b !== clicked);
    const fp = fresh.filter(b => b.classList.contains('primary'));
    if (fp.length) return fp[0];
    if (fresh.length) return fresh[0];
    // 2. bouton suivant dans la même carte (principal d'abord)
    if (!card || !clicked.isConnected) return null;
    const inCard = [...card.querySelectorAll('button')].filter(usable);
    const after = inCard.slice(inCard.indexOf(clicked) + 1);
    return after.find(b => b.classList.contains('primary')) || after[0] || null;
  }
  document.addEventListener('click', (e) => {
    const b = e.target.closest && e.target.closest('button');
    if (!b || b.matches(SKIP) || !b.closest('.m, .card, section, fieldset, main')) return;
    before = new Set((root() || document).querySelectorAll('button'));
  }, true);
  document.addEventListener('click', (e) => {
    const b = e.target.closest && e.target.closest('button');
    if (!b || b.matches(SKIP) || !before) return;
    const card = b.closest('.m, .card, section, fieldset');
    if (b === lastNext || (lastNext && lastNext.dataset.qaDone)) clear(); // nouvelle action : l'ancien repère (vert compris) s'efface
    watchTask(b);
    const tryPick = (n) => { if (lastNext && lastNext.dataset.qaDone) return; const nb = pick(b, card); if (nb && !busy()) mark(nb); else if (!nb && n < 3) setTimeout(() => tryPick(n + 1), 700); };
    setTimeout(() => tryPick(0), 450);
  });
  const st = document.createElement('style');
  st.textContent = 'button.qa-next{font-weight:800!important;outline:2px solid #2563eb;outline-offset:1px}button.qa-next-blink{animation:qanextblink .85s ease-in-out 3}@keyframes qanextblink{0%,100%{box-shadow:0 0 0 0 rgba(37,99,235,0)}50%{box-shadow:0 0 0 5px rgba(37,99,235,.45);background-color:#dbeafe}}';
  st.textContent += 'button.qa-done{background:#16a34a!important;border-color:#15803d!important;color:#fff!important;outline-color:#15803d}button.qa-done-blink{animation:qadoneblink .85s ease-in-out 3}@keyframes qadoneblink{0%,100%{box-shadow:0 0 0 0 rgba(22,163,74,0)}50%{box-shadow:0 0 0 6px rgba(22,163,74,.45)}}@media (prefers-reduced-motion: reduce){button.qa-next-blink,button.qa-done-blink{animation:none}}';
  (document.head || document.documentElement).appendChild(st);
  window.qaNextAction = { mark, clear, watchTask };
})();
