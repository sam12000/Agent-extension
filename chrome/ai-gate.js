// 🔒 Modules et blocs qui exigent une IA : sans modèle d’IA configuré (Options → Modèle d’IA : clé API, ou modèle local compatible OpenAI),
// ils restent visibles mais GRISÉS avec une explication ; tout ce qui fonctionne sans IA (contrôles passifs, audits, rejeu) reste utilisable.
// Aucun appel réseau : seule la configuration locale est lue. Dès qu’une IA est configurée, le grisage disparaît sans recharger.
(function () {
  'use strict';
  if (window.__qaAiGate) return; window.__qaAiGate = true;
  // Modules entiers (boutons de l’en-tête et modes du panneau) : pourquoi l’IA est indispensable
  const MODULES = {
    modeE2E: 'Les parcours de bout en bout sont pilotés pas à pas par l’IA (lecture de la page, choix de l’action).',
    modeBuild: 'Construire un scénario en direct s’appuie sur l’IA pour comprendre la page et proposer les étapes.',
    modeTabs: 'Le parcours multi-onglets est piloté par l’IA (site, yopmail, back-office).',
    scoutBtn: 'L’Explorateur est un agent conversationnel : il ne fonctionne qu’avec une IA.',
    jtBtn: 'L’exécution de tickets de test Jira est pilotée par l’IA, étape par étape.',
    modeTc: 'La transformation d’un ticket en cas de test est faite par l’IA.',
    modeLearn: 'Apprendre depuis un enregistrement ou une vidéo demande l’IA pour comprendre les actions.',
    modeRun: 'Le mode libre fait exécuter une consigne en langage naturel par l’IA.'
  };
  window.QA_AI_ONLY_IDS = Object.keys(MODULES);   // utilisé par license.js (essai : modules sans IA seulement)
  // Blocs (boutons) à l’intérieur des modules : sélecteur → pourquoi
  const BLOCKS = [
    ['[data-b-go="genfree"], [data-b-go="recgen"], [data-b-go="genvideo"], [data-b-go="suggest"], [data-bsrc="free"], [data-bsrc="video"]', 'Générer ou suggérer des étapes est fait par l’IA. Tu peux toujours ajouter les étapes à la main.'],
    ['[data-vcgo="free"], [data-vcgo="recgen"], [data-vcgo="video"], [data-vcsrc="free"], [data-vcsrc="video"]', 'Générer un test depuis un texte, un enregistrement ou une vidéo est fait par l’IA.'],
    ['[data-l="analyze"]', 'L’analyse de la vidéo est faite par l’IA.'],
    ['[data-au="skgo"]', 'L’extraction de compétences est faite par l’IA.'],
    ['[data-e2esrc="free"]', 'La génération libre d’un parcours est faite par l’IA.'],
    ['[data-bs="go"], [data-bs="again"], [data-bs="apply"]', 'Comprendre le besoin est fait par l’IA.'],
    ['[data-tc="detect"]', 'La détection des cas dans les tickets saisis est faite par l’IA.'],
    ['#ihmDetail', 'La comparaison du design (maquette ou image ↔ page, avec ou sans bloc ciblé) est faite par l’IA. Les contrôles locaux de textes de « Valider la maquette » restent disponibles.'],
    ['[data-an2="ai"]', 'L’explication rédigée par l’IA est facultative : l’analyse, la cause probable, les preuves et le Bug HTML fonctionnent sans IA.'],
    ['[data-rg="ai"]', 'La proposition de verdicts par critère est faite par l’IA. Tu peux juger chaque critère à la main.'],
    ['[data-tg="read"]', 'La lecture de la capture de l’attendu du tracking est faite par l’IA (image → événements attendus).'],
    ['#sbGo', 'L’analyse des tickets Jira pour proposer des fiches de la base du site est faite par l’IA.'],
    ['[data-exo="ai"]', 'Transformer une phrase libre en étapes est fait par l’IA : sans IA, utilise les étapes lues ligne à ligne.'],
    ['#genFolder, #genCases, #e2eGenJira, #e2eGenFree', 'La génération des cas de test est faite par l’agent IA. Tu peux toujours créer les cas à la main.'],
    ['[data-needs-ai]', 'Cette fonction est faite par l’IA.']
  ];
  const HELP = 'Nécessite une IA configurée (Options → Modèle d’IA : clé API ou modèle local).';
  let ready = true; let timer = null;
  const css = document.createElement('style');
  css.textContent = '.qa-ai-off{opacity:.45!important;filter:grayscale(1);cursor:not-allowed!important}.qa-ai-off *{cursor:not-allowed!important}.qa-ai-off::after{content:" 🔒"}.hl-item.qa-ai-off::after{content:""}.qa-ai-note{display:block;font-size:11px;color:#92400e;margin-top:2px}.qa-ai-toast{position:fixed;left:12px;right:12px;bottom:14px;z-index:2147483000;background:#1f2937;color:#fff;border-radius:10px;padding:10px 12px;font:13px system-ui,sans-serif;box-shadow:0 4px 18px rgba(0,0,0,.35)}.qa-ai-toast button{margin:8px 8px 0 0;width:auto}';
  document.head.appendChild(css);
  async function aiOn() {
    try {
      if (window.qaI18n && window.qaI18n.aiReady) return await window.qaI18n.aiReady();
      const o = await chrome.storage.local.get('llm'); const l = o.llm || {}; const p = l.provider || 'anthropic';
      if (p === 'custom') return !!l.customBaseUrl && (l.customAuth === 'none' || !!l.customKey);
      return !!l[p + 'Key'];
    } catch (_) { return true; }
  }
  const T = (s) => (window.qaT ? window.qaT(s) : s);
  function mark(el, why, on) {
    if (!el || !el.classList) return;
    if (on) {
      if (el.classList.contains('qa-ai-off')) return;
      el.classList.add('qa-ai-off'); el.setAttribute('aria-disabled', 'true'); el.dataset.aiWhy = why;
      if (el.title !== undefined) { el.dataset.aiTitle = el.title || ''; el.title = '🔒 ' + T(why) + ' ' + T(HELP); }
      if (el.classList.contains('hl-item')) { const tx = el.querySelector('.hl-txt'); if (tx && !tx.querySelector('.qa-ai-note')) { const n = document.createElement('em'); n.className = 'qa-ai-note'; n.textContent = '🔒 ' + T(HELP); tx.appendChild(n); } }
    } else if (el.classList.contains('qa-ai-off')) {
      el.classList.remove('qa-ai-off'); el.removeAttribute('aria-disabled'); delete el.dataset.aiWhy;
      if (el.dataset.aiTitle !== undefined) { el.title = el.dataset.aiTitle; delete el.dataset.aiTitle; }
      const nt = el.querySelector('.qa-ai-note'); if (nt) nt.remove();
    }
  }
  function apply() {
    const off = !ready;
    Object.keys(MODULES).forEach((id) => {
      const b = document.getElementById(id); if (!b) return;
      mark(b, MODULES[id], off);
      const it = b.closest('.hl-item'); if (it) mark(it, MODULES[id], off);
    });
    BLOCKS.forEach(([sel, why]) => document.querySelectorAll(sel).forEach((el) => mark(el, why, off)));
    // Anciens blocs devenus inutiles si l’IA a été configurée entre-temps
    if (!off) document.querySelectorAll('.qa-ai-off').forEach((el) => mark(el, '', false));
    document.documentElement.dataset.aiOff = off ? '1' : '0';
  }
  async function refresh() { ready = await aiOn(); apply(); }
  function toast(why) {
    document.querySelectorAll('.qa-ai-toast').forEach((n) => n.remove());
    const d = document.createElement('div'); d.className = 'qa-ai-toast'; d.setAttribute('role', 'alert'); d.setAttribute('data-user', '');
    d.innerHTML = '<b></b><div style="margin-top:4px"></div><div style="margin-top:4px;opacity:.85"></div>';
    d.children[0].textContent = '🔒 ' + T('Fonction grisée : aucune IA configurée');
    d.children[2].textContent = T('Ce qui marche sans IA : audits d’accessibilité, juridique, cyber, tracking, contrôles de page, exploratoire, rejeu de scénarios sauvegardés, comparaison de versions.');
    d.children[1].textContent = T(why) + ' ' + T(HELP);
    const o = document.createElement('button'); o.textContent = T('⚙ Ouvrir les Options'); o.onclick = () => { try { chrome.runtime.openOptionsPage(); } catch (_) { window.open(chrome.runtime.getURL('options.html')); } d.remove(); };
    const c = document.createElement('button'); c.textContent = T('Fermer'); c.onclick = () => d.remove();
    d.append(o, c); document.body.appendChild(d); setTimeout(() => d.remove(), 12000);
  }
  // Un clic (ou Entrée/Espace) sur un élément grisé n’exécute rien : il explique pourquoi.
  const block = (e) => {
    const t = e.target && e.target.closest ? e.target.closest('.qa-ai-off') : null; if (!t) return;
    if (e.type === 'keydown' && e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault(); e.stopImmediatePropagation(); toast(t.dataset.aiWhy || '');
  };
  document.addEventListener('click', block, true); document.addEventListener('keydown', block, true);
  const schedule = () => { if (timer) return; timer = setTimeout(() => { timer = null; if (!ready) apply(); }, 250); };
  new MutationObserver(schedule).observe(document.documentElement, { childList: true, subtree: true });
  document.addEventListener('qa-lang', () => { document.querySelectorAll('.qa-ai-off').forEach((el) => { const w = el.dataset.aiWhy; if (w && el.title !== undefined) el.title = '🔒 ' + T(w) + ' ' + T(HELP); const n = el.querySelector('.qa-ai-note'); if (n) n.textContent = '🔒 ' + T(HELP); }); });
  try { chrome.storage.onChanged.addListener((c, a) => { if (a === 'local' && c.llm) refresh(); }); } catch (_) { /* hors extension */ }
  window.qaAiGate = { refresh, isOff: () => !ready };
  refresh(); setTimeout(refresh, 1200);
})();
