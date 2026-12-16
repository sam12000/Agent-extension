// 💬 Infobulles : au survol, chaque icône / bouton sans explication affiche son utilité (et un libellé pour les lecteurs d'écran).
// Ne remplace jamais un title existant. Dictionnaire d'abord (les plus précis en premier), à défaut le libellé complet du bouton.
(function () {
  if (typeof document === 'undefined') return;
  const D = [
    [/^↗\s*Ouvrir/, 'Ouvrir cette page dans l’onglet d’exécution'], [/^📌/, 'Épingler : l’agent reste sur cet onglet même si tu en regardes un autre'], [/^✔\s*Je suis/, 'Confirmer que tu es sur la page à tester'], [/^⏭/, 'Passer ce cas'], [/^↩/, 'Annuler / remettre à décider'],
    [/^🔎\s*Jira/, 'Jira : lire des tickets, leurs liens et le sprint (lecture seule — rien n’est écrit dans Jira)'],
    [/^📋\s*Ticket\s*→/, 'Ticket → cas : transformer un ticket ou une US en cas de test à relire et valider'],
    [/^🎬\s*Apprendre/, 'Apprendre : montrer un parcours (enregistrement) pour en tirer un cas de test'],
    [/^📚\s*Mod[èe]les/, 'Modèles : cas de test réutilisables rattachés à la squad active'],
    [/^🗂\s*Sc[ée]narios/, 'Scénarios : cas sauvegardés, à rejouer, modifier, programmer ou assembler'],
    [/^🧪\s*Libre/, 'Mode libre : décrire un test en langage naturel et le faire exécuter par l’agent'],
    [/^➤$/, 'Envoyer le message à l’agent'], [/^■\s*Stop/, 'Arrêter l’exécution en cours'],
    [/^⬆$/, 'Monter (un cran plus haut)'], [/^⬇$/, 'Descendre (un cran plus bas)'], [/^⠿$/, 'Poignée : glisser pour déplacer ce bloc'],
    [/^✖$|^✕$|^🗑/, 'Supprimer cet élément (il n’est plus enregistré)'],
    [/^➕/, 'Ajouter'], [/^✏/, 'Modifier'], [/^💾/, 'Enregistrer'], [/^▶/, 'Lancer / exécuter'], [/^⏹/, 'Arrêter'], [/^⏸/, 'Mettre en pause'], [/^⏺/, 'Démarrer l’enregistrement des actions faites sur la page'],
    [/^↻|^🔄/, 'Actualiser / mettre à jour'], [/^↺/, 'Rétablir l’état d’origine'],
    [/^📋\s*Copier|^📋$/, 'Copier dans le presse-papiers'], [/^⬇\s*Rapport|^⬇\s*Export|^⬇/, 'Télécharger le fichier'], [/^⬆\s*Import/, 'Importer un fichier'], [/^📦/, 'Télécharger un projet complet (.zip)'],
    [/^📥/, 'Récupérer (importer / reprendre depuis l’onglet)'], [/^📤/, 'Envoyer / exporter'],
    [/^🔍/, 'Analyser / détecter'], [/^🔎/, 'Rechercher'], [/^👁/, 'Voir / prévisualiser'], [/^📊/, 'Afficher le rapport'], [/^🕘/, 'Historique des exécutions'],
    [/^✅/, 'Valider'], [/^❌/, 'Refuser / rejeter'], [/^⚠/, 'Attention : point à vérifier'], [/^ℹ/, 'Informations sur ce module'], [/^⚙/, 'Paramètres / options'],
    [/^🎭/, 'Playwright : exporter les tests pour la CI/CD'], [/^🔗/, 'Test E2E : parcours de bout en bout entre squads'], [/^♿/, 'Accessibilité (RGAA / WCAG)'], [/^⚖/, 'Juridique e-commerce'],
    [/^🏷/, 'Tracking (balises de mesure)'], [/^🎨/, 'IHM / maquette Figma'], [/^🔀/, 'Versions : comparer et apprendre entre deux versions'], [/^🧠/, 'Apprentissage / IA'], [/^🎯/, 'Page ciblée / parcours E2E'],
    [/^🧭/, 'Pages à tester : détection et validation avant exécution'], [/^🧩/, 'Construire à partir de cas existants'], [/^📼/, 'Scénarios / tests enregistrés'], [/^🎫/, 'Ticket Jira'], [/^💳/, 'Paiement (carte de test, recette uniquement)'],
    [/^🔧/, 'Mécanicien : diagnostiquer et réparer l’extension'], [/^📑/, 'Rapport / contrôle comparé'], [/^🧪/, 'Tester'], [/^🎥/, 'Vidéo'], [/^🔒/, 'Verrouillé / protégé'], [/^📌/, 'Épingler'], [/^🧐/, 'Constats / irritants']
  ];
  const tip = (el) => {
    if (el.title || el.dataset.noTip) return;
    const t = (el.textContent || '').replace(/\s+/g, ' ').trim(); if (!t || t.length > 90) return;
    const hit = D.find(([re]) => re.test(t));
    let title = hit ? hit[1] : '';
    if (hit && t.length > 3 && !/^[^\p{L}]+$/u.test(t)) title = t.replace(/^[^\p{L}\p{N}]+/u, '').slice(0, 60) + ' — ' + title.charAt(0).toLowerCase() + title.slice(1);
    if (!title && t.length > 12) title = t;                        // libellé long potentiellement coupé
    if (!title && /^[^\p{L}\p{N}]{1,3}$/u.test(t)) title = 'Bouton « ' + t + ' »';
    if (!title) return;
    el.title = title; if (!el.getAttribute('aria-label') && /^[^\p{L}\p{N}]{1,3}$/u.test(t)) el.setAttribute('aria-label', title.split(' — ')[0]);
  };
  const SEL = 'button:not([title]),summary:not([title]),[role=button]:not([title]),.blk-mv span:not([title]),a.lnk:not([title])';
  const run = (root) => { (root.querySelectorAll ? root.querySelectorAll(SEL) : []).forEach(tip); if (root.matches && root.matches(SEL)) tip(root); };
  new MutationObserver((ms) => ms.forEach(m => m.addedNodes.forEach(n => { if (n.nodeType === 1) run(n); }))).observe(document.body, { childList: true, subtree: true });
  run(document.body);
})();
