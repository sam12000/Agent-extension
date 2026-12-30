// ☐ Aucune option cochée d'office : dans les cartes de module, les cases à cocher (options) démarrent décochées.
// Seuls restent cochés les choix que TU as faits toi-même (clic réel), mémorisés par case. Les tableaux, les résultats,
// les listes générées après coup (cas, pages, écarts) et les verrous de sécurité ne sont pas touchés.
(function () {
  const KEY = 'userChecks', WINDOW_MS = 2500;
  let mine = null; const ready = (async () => { try { mine = (await chrome.storage.local.get(KEY))[KEY] || {}; } catch (_) { mine = {}; } })();
  let saveT = null; const save = () => { clearTimeout(saveT); saveT = setTimeout(() => { try { chrome.storage.local.set({ [KEY]: mine }); } catch (_) { /* ignoré */ } }, 300); };
  const titleOf = (card) => ((card.querySelector('h3,h4,b') || {}).textContent || '').replace(/\s+/g, ' ').trim().slice(0, 40);
  const idOf = (cb, card) => titleOf(card) + '§' + [...cb.attributes].filter(a => /^(data-|id$|name$|value$)/.test(a.name)).map(a => a.name + '=' + a.value).join('|') + '§' + ((cb.closest('label') || {}).textContent || '').replace(/\s+/g, ' ').trim().slice(0, 40);
  const eligible = (cb) => cb.type === 'checkbox' && !cb.disabled && !cb.closest('table,[data-mtab],.res-block,dialog,[data-keep-checked],.qa-dlg');
  function sweep(root) {
    const cards = new Set(); if (root.nodeType !== 1) return;
    const own = root.closest && root.closest('.card-in'); if (own) cards.add(own);
    if (root.matches && root.matches('.card-in')) cards.add(root); root.querySelectorAll && root.querySelectorAll('.card-in').forEach(c => cards.add(c));
    cards.forEach((card) => {
      if (!card.__qaT0) { card.__qaT0 = Date.now(); [400, 1000, 1800, 2400].forEach(ms => setTimeout(() => { try { sweep(card); } catch (_) { /* ignoré */ } }, ms)); } if (Date.now() - card.__qaT0 > WINDOW_MS) return;
      card.querySelectorAll('input[type=checkbox]').forEach((cb) => {
        if (!eligible(cb)) return;
        const id = idOf(cb, card); const want = id in mine ? !!mine[id] : false;
        if (cb.checked !== want) { cb.checked = want; cb.dispatchEvent(new Event('change', { bubbles: true })); }   // non fiable : ne compte pas comme choix de l'utilisatrice
      });
    });
  }
  document.addEventListener('change', (e) => {
    const cb = e.target; if (!e.isTrusted || !cb || cb.type !== 'checkbox') return; const card = cb.closest('.card-in'); if (!card || !eligible(cb)) return;
    mine[idOf(cb, card)] = cb.checked; save();
  }, true);
  ready.then(() => {
    const box = document.getElementById('msgs') || document.body;
    new MutationObserver((ms) => { ms.forEach(m => m.addedNodes.forEach(n => { try { sweep(n); } catch (_) { /* ignoré */ } })); }).observe(box, { childList: true, subtree: true });
    box.querySelectorAll('.card-in').forEach(c => { try { sweep(c); } catch (_) { /* ignoré */ } });
  });
})();
