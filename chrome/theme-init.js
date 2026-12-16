// Thème de l'extension : « auto » (suit le système), « light » ou « dark ».
// Préférence gardée dans le localStorage de l'extension ET dans chrome.storage.local (partagé avec la navigation privée,
// dont le localStorage est vide : sans cela le thème retombait sur « auto » et suivait la fenêtre privée, toujours sombre).
// En navigation privée, « auto » reprend l'apparence vue dans une fenêtre normale (qaThemeSeen) au lieu du thème sombre imposé par Chrome.
function qaApplyTheme(v) {
  const el = document.documentElement;
  if (v === 'light' || v === 'dark') el.setAttribute('data-theme', v); else el.removeAttribute('data-theme');
}
/** Enregistre le choix pour toutes les fenêtres (normales et privées). */
function qaSaveTheme(v) {
  try { if (v === 'auto') localStorage.removeItem('qaTheme'); else localStorage.setItem('qaTheme', v); } catch (_) { /* stockage indisponible */ }
  try { chrome.storage.local.set({ qaTheme: v }); } catch (_) { /* hors extension */ }
}
(function () {
  let v = 'auto';
  try { v = localStorage.getItem('qaTheme') || 'auto'; } catch (_) { /* stockage indisponible : thème automatique */ }
  qaApplyTheme(v);
  let inc = false, st = null;
  try { inc = !!(chrome.extension && chrome.extension.inIncognitoContext); st = chrome.storage && chrome.storage.local; } catch (_) { /* hors extension */ }
  if (!st) return;
  const seenNow = () => (window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches) ? 'dark' : 'light';
  st.get(['qaTheme', 'qaThemeSeen']).then((o) => {
    const chosen = o.qaTheme || (v !== 'auto' ? v : 'auto');
    if (!inc) {
      // Fenêtre normale : mémoriser le choix et l'apparence réelle pour les fenêtres privées.
      try { localStorage.setItem('qaThemeSeenLocal', seenNow()); } catch (_) { /* ignoré */ }
      const patch = { qaThemeSeen: chosen === 'auto' ? seenNow() : chosen };
      if (v !== 'auto' && o.qaTheme !== v) patch.qaTheme = v;
      st.set(patch);
      if (o.qaTheme && o.qaTheme !== v) { qaApplyTheme(o.qaTheme); reapply(); }
      return;
    }
    // Navigation privée : même apparence que la fenêtre normale.
    const eff = chosen !== 'auto' ? chosen : (o.qaThemeSeen || 'light');
    qaApplyTheme(eff); reapply();
  }).catch(() => { /* lecture impossible : on garde le thème appliqué */ });
  function reapply() { try { if (typeof uiGetColors === 'function' && typeof uiApplyColors === 'function') uiGetColors().then(uiApplyColors); } catch (_) { /* ignoré */ } }
})();
