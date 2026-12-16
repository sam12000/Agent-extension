// 🚨 Alerte PRODUCTION : prévient quand l'onglet suivi est un hôte de production (accès limité).
//  - bandeau rouge permanent sous l'en-tête (clignote une fois à l'apparition) ;
//  - fonctions IA coupées par callLLM (garde dans llm.js), test de charge refusé (perf-load.js) ;
//  - contrôles passifs permis ; exécution de plans et clic sur tout (exploratoire) demandent une confirmation explicite, une fois par hôte.
const PROD_LIMITS = [
  'IA désactivée (aucune donnée de page ni capture envoyée)',
  'pas de test de charge, pas de création de compte, pas de paiement ni de validation de commande',
  'lecture et contrôles passifs : accessibilité, cyber, exploratoire sans formulaire, tracking'
];
const prodAcked = new Set();
/** Hôte de production de l'onglet suivi (chaîne vide si l'onglet n'est pas en production). */
async function prodHostOfTab() {
  try { const t = await getTab(); return t && t.url ? await llmProdHostFor(t.url) : ''; } catch (_) { return ''; }
}
/** Confirmation avant une action active sur la production. Renvoie true si on peut continuer (hors production : toujours true). */
async function prodActiveGate(label) {
  const host = await prodHostOfTab();
  if (!host || prodAcked.has(host)) return true;
  const ok = typeof askConfirm === 'function' ? await askConfirm(`🚨 PRODUCTION (${host}) — accès limité.\n« ${label} » va interagir avec le site réel (clics, navigation). Aucune donnée ne doit être créée ni modifiée. Continuer ?`) : false;
  if (ok) prodAcked.add(host);
  else if (typeof add === 'function') add('sys', `⛔ ${label} annulé : production (${host}) non confirmée.`);
  return ok;
}
(function () {
  const bar = document.createElement('div'); bar.id = 'prodBanner'; bar.hidden = true; bar.setAttribute('role', 'alert');
  bar.style.cssText = 'background:#fee2e2;color:#7f1d1d;border-bottom:3px solid #dc2626;padding:6px 10px;font-size:12px;position:sticky;top:0;z-index:50';
  const h = document.querySelector('header'); if (h && h.parentNode) h.parentNode.insertBefore(bar, h.nextSibling); else document.body.prepend(bar);
  let seq = 0, last = '';
  async function refresh() {
    const my = ++seq;
    try {
      const host = await prodHostOfTab();
      if (my !== seq) return;
      bar.hidden = !host;
      if (host) {
        bar.innerHTML = `<b>🚨 TEST EN PRODUCTION — accès limité</b> <span style="opacity:.85">(${host.replace(/</g, '&lt;')})</span><ul style="margin:3px 0 0 16px;padding:0;font-weight:400">${PROD_LIMITS.map(l => `<li>${l}</li>`).join('')}</ul>`;
        if (last !== host) { last = host; try { bar.animate([{ opacity: .3 }, { opacity: 1 }, { opacity: .3 }, { opacity: 1 }], { duration: 1200 }); } catch (_) { /* animation indisponible */ } }
      } else last = '';
    } catch (_) { /* onglet indisponible */ }
  }
  try { chrome.tabs.onActivated.addListener(refresh); chrome.tabs.onUpdated.addListener((id, info) => { if (info.url || info.status === 'complete') refresh(); }); chrome.storage.onChanged.addListener((c) => { if (c.aiGuard || c.scope) refresh(); }); } catch (_) { /* hors extension */ }
  refresh();
})();
