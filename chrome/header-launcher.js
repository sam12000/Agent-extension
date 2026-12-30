// 🧭 En-tête allégé : au lieu de ~28 boutons alignés, l'en-tête garde l'identité, l'agent et les commandes globales ;
// les modules sont rangés dans trois familles (Exécuter, Contrôler, Outils) qui s'ouvrent en liste avec une phrase
// d'explication, plus un raccourci par module ouvert (✕ le ferme ; un module fermé disparaît de l'en-tête) et QA-ALM. Réglages rapides (Figma, rythme,
// replier, sessions des modules) dans « ⋯ ». Les boutons d'origine sont déplacés, pas recréés : leurs actions,
// leurs identifiants et la règle « une page par module » restent inchangés. Un module masqué (Options → Mes modules
// ou équipe) disparaît aussi de sa famille ; une famille vide disparaît.
(function () {
  const H = document.querySelector('header'); if (!H || H.dataset.hl) return; H.dataset.hl = '1';
  const mb = document.getElementById('mecaBtn'); if (mb) mb.addEventListener('click', () => { if (typeof window.mecaOpen === 'function') window.mecaOpen(); });
  const $id = (i) => document.getElementById(i);
  const GROUPS = [
    { k: 'exec', icon: '▶', name: 'Exécuter', ids: [['modeE2E', 'Parcours de bout en bout, tests choisis par squad'], ['modeBuild', 'Construire un scénario pas à pas, en direct'], ['modeTabs', 'Parcours entre plusieurs onglets (site, yopmail, back-office)'], ['modeVer', 'Comparer deux versions ou deux exécutions'], ['pinBtn', 'Garder l’agent sur l’onglet actif'], ['scoutBtn', 'L’Explorateur : agent explorateur en conversation libre']] },
    { k: 'ctrl', icon: '🔎', name: 'Contrôler', ids: [['audit', 'Accessibilité de la page (axe-core, lecteur d’écran)'], ['legalAgent', 'Conformité juridique e-commerce'], ['cyberBtn', 'Failles de sécurité visibles (analyse passive)'], ['exploBtn', 'Exploration selon les normes, sans écrire de test'], ['trackBtn', 'Traceurs : exploratoire et ciblé'], ['ihmBtn', 'Écran comparé à sa maquette Figma'], ['pageCtlBtn', 'Contrôles assignés à une page']] },
    { k: 'tools', icon: '🧰', name: 'Outils', ids: [['yopBtn', 'Comptes de test yopmail'], ['jtBtn', 'Exécuter des tickets de test Jira sans rédaction'], ['tagsBtn', 'Pages testées et retour de chaque module'], ['mecaBtn', 'Mécanicien : diagnostic, lecture de la page, anomalie, retours'], ['anaBtn', 'Analyste : analyse un bug, explique la cause en langage simple et la localise'], ['mockBtn', 'Mock réseau : simuler, retarder ou couper des appels (recette)'], ['mockApiBtn', 'Mock API : appels réseau reliés aux événements, au focus et aux pages ; propositions de simulation (sans IA)'], ['skillBtn', 'Compétences apprises (admin)']] }
  ];
  const NAMES = { modeE2E: '🔗 Parcours E2E', modeBuild: '🧱 Construire', modeTabs: '🪟 Multi-onglets', modeVer: '🔀 Versions', pinBtn: '📌 Épingler', audit: '♿ Accessibilité', legalAgent: '⚖️ Juridique', cyberBtn: '🛡 Cyber', autoBtn: '🎭 Automatisation Playwright', jtBtn: '🧪 Tickets de test', scoutBtn: '🧭 L’Explorateur', exploBtn: '🔭 Exploratoire', trackBtn: '🏷 Tracking', ihmBtn: '🎨 IHM', pageCtlBtn: '🎯 Page', yopBtn: '📧 Comptes de test', pwBtn: '🎭 Automatisation Playwright', tagsBtn: '📑 Pages testées', mockBtn: '🧪 Mock réseau', mockApiBtn: '🪄 Mock API', anaBtn: '🔬 Analyste QA', mecaBtn: '🔧 Mécanicien', skillBtn: '🎓 Apprentissage' };
  // ---- Ligne 2 : familles, récents, QA-ALM ----
  const row = document.createElement('div'); row.className = 'hl-row';
  const pops = {};
  const mkPop = (k, label) => { const p = document.createElement('div'); p.className = 'hl-pop'; p.hidden = true; p.dataset.hlpop = k; p.setAttribute('role', 'menu'); p.setAttribute('aria-label', label); H.appendChild(p); pops[k] = p; return p; };
  GROUPS.forEach(g => {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'hl-fam'; b.dataset.hlfam = g.k; b.setAttribute('aria-expanded', 'false'); b.innerHTML = `${g.icon} ${g.name} <span class="hl-car">▾</span>`;
    row.appendChild(b);
    const p = mkPop(g.k, g.name);
    g.ids.forEach(([id, desc]) => {
      const ob = $id(id); if (!ob) return;
      const it = document.createElement('div'); it.className = 'hl-item'; it.dataset.hlitem = id;
      it.innerHTML = `<div class="hl-txt"><b>${NAMES[id] || ob.textContent}</b><span>${desc}</span></div>`;
      it.prepend(ob); ob.classList.add('hl-btn');
      if (id === 'audit' && $id('auditLevel')) it.appendChild($id('auditLevel'));
      const tx = it.querySelector('.hl-txt'); tx.tabIndex = 0; tx.setAttribute('role', 'menuitem'); tx.title = ob.title || '';
      tx.addEventListener('click', () => { ob.click(); setTimeout(close, 0); });
      tx.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); ob.click(); setTimeout(close, 0); } });
      p.appendChild(it);
    });
  });
  const rec = document.createElement('div'); rec.className = 'hl-rec'; rec.setAttribute('aria-label', 'Modules ouverts'); row.appendChild(rec);
  const alm = $id('almBtn'); if (alm) row.appendChild(alm);
  const dsc = $id('discBtn'); if (dsc) row.appendChild(dsc);
  const lu = $id('legalUpd'); if (lu) row.appendChild(lu);
  // ---- « ⋯ » réglages rapides ----
  const more = document.createElement('button'); more.type = 'button'; more.className = 'hl-more'; more.dataset.hlfam = 'more'; more.title = 'Réglages rapides : Figma, rythme d’exécution, replier, sessions des modules'; more.setAttribute('aria-expanded', 'false'); more.textContent = '⋯';
  const pm = mkPop('more', 'Réglages rapides');
  [['figmaTgl', 'Tester avec ou sans la maquette Figma'], ['speedSel', 'Rythme d’exécution : 🐢 démonstration, ▶ normal, ⚡ rapide'], ['foldAll', 'Replier ou déplier tous les modules affichés'], ['resetMods', 'Supprimer les sessions de tous les modules ouverts']].forEach(([id, desc]) => {
    const el = $id(id); if (!el) return;
    const it = document.createElement('div'); it.className = 'hl-item'; it.dataset.hlitem = id;
    it.innerHTML = `<div class="hl-txt"><span>${desc}</span></div>`; it.prepend(el); pm.appendChild(it);
  });
  const stop = $id('stop'), search = $id('searchBtn');
  if (search) H.insertBefore(more, search); else H.appendChild(more);
  if (stop) row.appendChild(stop);
  H.appendChild(row);
  // ---- Ouvrir / fermer ----
  const close = () => { Object.values(pops).forEach(p => { p.hidden = true; }); H.querySelectorAll('[data-hlfam]').forEach(b => b.setAttribute('aria-expanded', 'false')); };
  H.addEventListener('click', (e) => {
    const f = e.target.closest('[data-hlfam]');
    if (f) { const p = pops[f.dataset.hlfam]; const open = p.hidden; close(); if (open) { p.hidden = false; f.setAttribute('aria-expanded', 'true'); const first = p.querySelector('.hl-item:not([hidden]) .hl-txt, .hl-item:not([hidden]) button, .hl-item:not([hidden]) select'); if (first) first.focus({ preventScroll: true }); } return; }
    const it = e.target.closest('.hl-pop .hl-item button'); if (it && it.id !== 'figmaTgl') setTimeout(close, 0);
  });
  document.addEventListener('click', (e) => { if (!H.contains(e.target)) close(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
  // ---- Modules ouverts : un raccourci par page de module présente dans le fil ; fermé (session supprimée) = retiré ----
  const ALL = GROUPS.flatMap(g => g.ids.map(x => x[0]));
  const drawRec = () => {
    const box = document.getElementById('msgs');
    const open = box ? [...new Set([...box.querySelectorAll('.m[data-mod]')].map(c => c.dataset.mod))].filter(id => ALL.includes(id) && $id(id) && $id(id).style.display !== 'none') : [];
    rec.innerHTML = open.map(id => `<button type="button" class="hl-chip" data-hlr="${id}" title="Revenir à ${(NAMES[id] || id).replace(/"/g, '&quot;')} (module ouvert)">${NAMES[id] || id}<span class="hl-x" data-hlx="${id}" role="button" aria-label="Fermer ce module" title="Fermer ce module (supprime sa session)">✕</span></button>`).join('');
    rec.title = open.length ? 'Modules ouverts dans cette session' : '';
  };
  rec.addEventListener('click', (e) => {
    const x = e.target.closest('[data-hlx]');
    if (x) { e.stopPropagation(); const card = document.querySelector(`#msgs .m[data-mod="${x.dataset.hlx}"]`); if (card && typeof modDelete === 'function') modDelete(card); else if (card) card.remove(); setTimeout(drawRec, 50); return; }
    const c = e.target.closest('[data-hlr]'); if (c) { const ob = $id(c.dataset.hlr); if (ob) ob.click(); }
  });
  const msgsEl = document.getElementById('msgs');
  if (msgsEl) new MutationObserver(() => { clearTimeout(drawRec._t); drawRec._t = setTimeout(drawRec, 60); }).observe(msgsEl, { childList: true, subtree: true });
  // ---- Visibilité : un module masqué disparaît de sa famille, une famille vide disparaît ----
  const sync = () => {
    H.querySelectorAll('.hl-item').forEach(it => { const ob = it.firstElementChild; it.hidden = !!ob && (ob.style.display === 'none' || ob.hidden); it.classList.toggle('on', !!ob && ob.classList.contains('act')); });
    GROUPS.forEach(g => { const f = H.querySelector(`[data-hlfam="${g.k}"]`); if (f) f.hidden = !pops[g.k].querySelector('.hl-item:not([hidden])'); });
    drawRec();
  };
  const mo = new MutationObserver(sync);
  H.querySelectorAll('.hl-item > :first-child').forEach(el => mo.observe(el, { attributes: true, attributeFilter: ['style', 'hidden', 'class'] }));
  sync();
  window.hlSync = sync;
})();

// 🧭 Options de lancement (verrouillage de l'environnement, paiement, panier) : regroupées dans une ligne repliée qui
// résume l'état ; le paiement autorisé reste visible en rouge même replié.
(function () {
  const opts = [...document.querySelectorAll('.hint.dockopt')]; if (!opts.length || document.getElementById('dockOpts')) return;
  const d = document.createElement('details'); d.id = 'dockOpts'; d.className = 'hint dockopt dock-opts';
  const sum = document.createElement('summary'); d.appendChild(sum);
  opts[0].parentNode.insertBefore(d, opts[0]);
  opts.forEach(o => { o.classList.remove('dockopt'); d.appendChild(o); });
  const st = () => {
    const env = document.getElementById('envLockRun'), pay = document.getElementById('payRun'), cart = document.getElementById('emptyCartRun');
    const parts = [env && env.checked ? '🔒 environnement verrouillé' : '🔓 environnement libre'];
    if (cart && cart.checked) parts.push('🛒 panier vidé avant');
    const fc = [['fcCalc', '🧮 calcul'], ['fcCart', '🛒 panier vérifié']].filter(x => document.getElementById(x[0]) && document.getElementById(x[0]).checked).map(x => x[1]); const fp = document.getElementById('fcPay'), fs = document.getElementById('fcShip'); if (fp && fp.value) fc.push('💳 ' + fp.value); if (fs && fs.value) fc.push('🚚 ' + fs.value); if (fc.length) parts.push(fc.join(' + '));
    sum.innerHTML = `Options de ce lancement : ${parts.join(', ')}${pay && pay.checked ? ' <b class="dock-pay">💳 paiement autorisé</b>' : ''}`;
    d.classList.toggle('dock-paying', !!(pay && pay.checked));
  };
  d.addEventListener('change', st); st();
})();

// 🎨 Icônes de l'en-tête : jeu d'icônes au trait (même épaisseur, couleur du texte) à la place des émojis de tailles
// inégales — commandes globales, familles, modules des listes et raccourcis des modules ouverts.
(function () {
  const P = {
    agentCfg: '<path d="M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1"/><circle cx="15" cy="6" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="18" r="2"/>',
    more: '<circle cx="5" cy="12" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="19" cy="12" r="1.2"/>',
    searchBtn: '<circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4.2-4.2"/>',
    helpBtn: '<circle cx="12" cy="12" r="9"/><path d="M9.6 9.4a2.5 2.5 0 1 1 3.4 2.4c-.7.3-1 .8-1 1.5v.4"/><path d="M12 17.2h.01"/>',
    sessBtn: '<rect x="4" y="4" width="16" height="6.5" rx="1.6"/><rect x="4" y="13.5" width="16" height="6.5" rx="1.6"/>',
    reset: '<path d="M3.5 12a8.5 8.5 0 1 0 2.6-6.1"/><path d="M3.5 4.5v4.5H8"/>',
    almBtn: '<rect x="5.5" y="4" width="13" height="17" rx="2"/><path d="M9 4V2.8h6V4M9 10h6M9 14h6M9 18h3.5"/>',
    exec: '<path d="M7.5 4.5l11 7.5-11 7.5z"/>',
    ctrl: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.9-3.9M8 11l2 2 4-4"/>',
    tools: '<rect x="3" y="8" width="18" height="12" rx="2"/><path d="M9 8V5.5h6V8M3 13.5h18"/>',
    modeE2E: '<circle cx="5" cy="6" r="2"/><circle cx="19" cy="18" r="2"/><path d="M7 6h7a3 3 0 0 1 0 6h-4a3 3 0 0 0 0 6h7"/>',
    modeBuild: '<rect x="3" y="13" width="8" height="8" rx="1.2"/><rect x="13" y="13" width="8" height="8" rx="1.2"/><rect x="8" y="3" width="8" height="8" rx="1.2"/>',
    modeTabs: '<rect x="3" y="6" width="18" height="14" rx="2"/><path d="M3 10h18M8 6V3.5h8V6"/>',
    modeVer: '<circle cx="6" cy="6" r="2"/><circle cx="18" cy="18" r="2"/><path d="M6 8v6a4 4 0 0 0 4 4h6M18 16v-6a4 4 0 0 0-4-4H8"/>',
    pinBtn: '<path d="M12 16.5V21M6 16.5h12l-2-5V5h1V3H7v2h1v6.5z"/>',
    audit: '<circle cx="12" cy="4.6" r="1.8"/><path d="M5 8.5h14M12 8.5v5.5M9 21l3-7 3 7"/>',
    legalAgent: '<path d="M12 3v17M7.5 20.5h9M5 7h14"/><path d="M5 7l-2.6 5.5a2.8 2.8 0 0 0 5.2 0zM19 7l-2.6 5.5a2.8 2.8 0 0 0 5.2 0z"/>',
    scoutBtn: '<path d="M3 2.500l5.200 4.700Q12 6 15.800 7.200L21 2.500l-.800 9Q20 15.500 16.500 18.500L12 22l-4.500-3.500Q4 15.500 3.800 11.500z"/><path d="M7.500 12.200l2.600 1M16.500 12.200l-2.600 1"/><path d="M10.500 17.200h3L12 18.800z"/>',
    jtBtn: '<path d="M9 3h6M10 3v6l-5 9a2 2 0 0 0 2 3h10a2 2 0 0 0 2-3l-5-9V3"/><path d="M8 15h8"/>',
    autoBtn: '<rect x="5" y="8" width="14" height="10" rx="2"/><path d="M12 8V5M9 13h.01M15 13h.01"/>',
    exploBtn: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l5 5"/><path d="M8.5 11h5M11 8.5v5"/>',
    cyberBtn: '<path d="M12 3l7.5 3v5.6c0 4.7-3.2 7.8-7.5 9.4-4.3-1.6-7.5-4.7-7.5-9.4V6z"/><path d="M9 12l2 2 4-4"/>',
    mockApiBtn: '<path d="M5 19l9-9M13 6l1-3 1 3 3 1-3 1-1 3-1-3-3-1zM17 14l.7-2 .7 2 2 .7-2 .7-.7 2-.7-2-2-.7z"/>',
    trackBtn: '<path d="M3.5 11.5V4h7.5l9.5 9.5-7.5 7.5z"/><circle cx="7.6" cy="8" r="1.4"/>',
    ihmBtn: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18M9.5 9v11"/>',
    pageCtlBtn: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r=".8"/>',
    yopBtn: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3.5 7l8.5 6 8.5-6"/>',
    pwBtn: '<path d="M8.5 8l-4 4 4 4M15.5 8l4 4-4 4M13.5 5l-3 14"/>',
    tagsBtn: '<path d="M6.5 3h11v18l-5.5-3.8L6.5 21z"/>',
    mecaBtn: '<path d="M14.5 6.2a4 4 0 0 0-5.3 5.3L3.5 17.2l3.3 3.3 5.7-5.7a4 4 0 0 0 5.3-5.3l-2.5 2.5-2.4-.6-.6-2.4z"/>',
    anaBtn: '<circle cx="10" cy="10" r="6"/><path d="M15 15l6 6"/><path d="M7.5 10h2l1-2.5 1.5 5 1-2.5h1"/>',
    mockBtn: '<path d="M9 3h6M10 3v6l-5 9a2 2 0 0 0 1.8 3h10.4A2 2 0 0 0 19 18l-5-9V3"/><path d="M7.5 15h9"/>',
    skillBtn: '<path d="M2.5 9.5L12 5l9.5 4.5L12 14z"/><path d="M6.5 11.5v4.3c3 2 8 2 11 0v-4.3M21.5 9.5v5"/>'
  };
  const svg = (k, s = 16) => P[k] ? `<svg class="qi" viewBox="0 0 24 24" width="${s}" height="${s}" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[k]}</svg>` : '';
  window.qaIcon = svg;
  const H = document.querySelector('header'); if (!H) return;
  // commandes globales : icône + nom accessible (le titre reste l'info-bulle)
  ['agentCfg', 'searchBtn', 'helpBtn', 'sessBtn', 'reset', 'mecaBtn'].forEach(id => { const b = document.getElementById(id); if (!b || b.closest('.hl-pop')) return; if (!b.getAttribute('aria-label')) b.setAttribute('aria-label', (b.title || id).split(/[:(]/)[0].trim()); b.innerHTML = svg(id, 17); b.classList.add('qi-btn'); });
  const more = H.querySelector('.hl-more'); if (more) { more.setAttribute('aria-label', 'Réglages rapides'); more.innerHTML = svg('more', 17); more.classList.add('qi-btn'); }
  const alm = document.getElementById('almBtn'); if (alm) { alm.innerHTML = svg('almBtn', 15) + '<span>QA-ALM</span>'; alm.classList.add('qi-lbl'); }
  // familles
  H.querySelectorAll('.hl-fam').forEach(f => { const k = f.dataset.hlfam; const name = f.textContent.replace(/[▾▸]/g, '').replace(/^[^\p{L}]+/u, '').trim(); f.innerHTML = `${svg(k, 15)}<span>${name}</span><span class="hl-car">▾</span>`; });
  // modules des listes : tuile d'icône, nom sans émoji
  H.querySelectorAll('.hl-pop .hl-item').forEach(it => {
    const id = it.dataset.hlitem; if (!P[id]) return;
    const b = it.querySelector('.hl-txt b'); if (b) b.textContent = b.textContent.replace(/^[^\p{L}]+/u, '').trim();
    const t = document.createElement('span'); t.className = 'hl-ic'; t.innerHTML = svg(id, 18); it.insertBefore(t, it.querySelector('.hl-txt'));
  });
  // raccourcis des modules ouverts : icône au trait devant le nom
  const rec = H.querySelector('.hl-rec');
  const deco = () => rec && rec.querySelectorAll('.hl-chip:not([data-qi])').forEach(c => { const id = c.dataset.hlr; c.dataset.qi = '1'; if (!P[id]) return; const first = c.firstChild; if (first && first.nodeType === 3) first.textContent = first.textContent.replace(/^[^\p{L}]+/u, ''); c.insertAdjacentHTML('afterbegin', svg(id, 13)); });
  if (rec) { new MutationObserver(deco).observe(rec, { childList: true }); deco(); }
})();
