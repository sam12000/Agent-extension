// Audit d'accessibilité axe-core (WCAG) exécuté dans l'onglet, avec surbrillance visible des violations.
// Chargé par sidepanel.html (fonctions globales).

const A11Y_TAGS = {
  wcag2a: ['wcag2a', 'wcag21a'],
  wcag2aa: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'],
  best: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice']
};
// Réglages d'accessibilité (Options → ♿ Accessibilité) — partageables en mode équipe
const A11Y_DEFAULTS = { enabled: true, proofEach: true, tool: 'axe', version: '2.2', level: 'AA', best: false, categories: [], exclude: '', impactMin: 'serious', auto: 'off', incomplete: true, design: 'auto', keyboard: true, reader: true };
const A11Y_CATEGORIES = {
  'cat.color': 'Couleurs et contrastes', 'cat.text-alternatives': 'Alternatives textuelles (images, icônes)', 'cat.forms': 'Formulaires et libellés',
  'cat.aria': 'ARIA', 'cat.name-role-value': 'Noms accessibles, rôles, états', 'cat.structure': 'Structure (titres, listes, landmarks)',
  'cat.semantics': 'Sémantique', 'cat.keyboard': 'Clavier et focus', 'cat.language': 'Langue', 'cat.tables': 'Tableaux',
  'cat.time-and-media': 'Médias et animations', 'cat.sensory-and-visual-cues': 'Indices sensoriels', 'cat.parsing': 'Code HTML'
};
/** Outils d’accessibilité proposés. Seul axe-core tourne dans l’extension (moteur embarqué, hors ligne). */
const A11Y_TOOLS = { axe: 'axe-core — moteur WCAG embarqué (hors ligne)' };
async function getA11yConfig() {
  const { a11yCfg = {} } = await chrome.storage.local.get('a11yCfg');
  const cfg = { ...A11Y_DEFAULTS, ...a11yCfg };
  if (!cfg.enabled || !A11Y_TOOLS[cfg.tool]) cfg.auto = 'off';
  return cfg;
}
/** Vrai si les tests d’accessibilité sont activés (Options → ♿ Accessibilité). */
async function a11yOn() { return (await getA11yConfig()).enabled !== false; }
const A11Y_OFF_MSG = 'Tests d’accessibilité désactivés (Options → ♿ Accessibilité).';
/** Étiquettes axe-core pour une version WCAG et un niveau (cumulatif : AA inclut A, AAA inclut AA). */
function a11yTags(cfg) {
  const lv = { A: ['a'], AA: ['a', 'aa'], AAA: ['a', 'aa', 'aaa'] }[cfg.level] || ['a', 'aa'];
  const t = lv.map(x => 'wcag2' + x);
  if (cfg.version >= '2.1') lv.filter(x => x !== 'aaa').forEach(x => t.push('wcag21' + x));
  if (cfg.version >= '2.2') lv.filter(x => x === 'aa').forEach(() => t.push('wcag22aa'));
  if (cfg.best) t.push('best-practice');
  return t;
}
function a11yLevelLabel(cfg) { return `WCAG ${cfg.version} ${cfg.level}${cfg.best ? ' + bonnes pratiques' : ''}${cfg.categories && cfg.categories.length ? ' · ' + cfg.categories.length + ' thème(s)' : ''}`; }
const IMPACT_RANK = { critical: 4, serious: 3, moderate: 2, minor: 1 };
const a11yIsBlocking = (impact, min) => (IMPACT_RANK[impact] || 0) >= (IMPACT_RANK[min || 'serious'] || 3);

const IMPACT_FR = { critical: 'critique', serious: 'grave', moderate: 'modéré', minor: 'mineur' };
// Libellés français des règles axe-core les plus courantes (les résultats s’affichent en français ; à défaut, le libellé anglais est signalé)
const AXE_FR = {
  'image-alt': 'Les images doivent avoir un texte alternatif',
  'input-image-alt': 'Les boutons image doivent avoir un texte alternatif',
  'svg-img-alt': 'Les images SVG doivent avoir un texte alternatif',
  'area-alt': 'Les zones cliquables d’image doivent avoir un texte alternatif',
  'role-img-alt': 'Les éléments role="img" doivent avoir un texte alternatif',
  'color-contrast': 'Le contraste entre le texte et le fond est insuffisant',
  'label': 'Les champs de formulaire doivent avoir un libellé',
  'select-name': 'Les listes déroulantes doivent avoir un nom accessible',
  'button-name': 'Les boutons doivent avoir un nom accessible',
  'link-name': 'Les liens doivent avoir un nom accessible',
  'frame-title': 'Les cadres (iframe) doivent avoir un titre',
  'html-has-lang': 'La page doit indiquer sa langue (attribut lang)',
  'html-lang-valid': 'La langue indiquée sur la page doit être valide',
  'document-title': 'La page doit avoir un titre',
  'heading-order': 'Les niveaux de titres doivent se suivre sans saut',
  'empty-heading': 'Les titres ne doivent pas être vides',
  'page-has-heading-one': 'La page doit avoir un titre de niveau 1',
  'list': 'Les listes doivent être correctement structurées',
  'listitem': 'Les éléments de liste doivent être dans une liste',
  'landmark-one-main': 'La page doit contenir une zone principale (main)',
  'region': 'Le contenu doit être dans des zones de page (repères)',
  'bypass': 'La page doit permettre d’éviter le contenu répété',
  'duplicate-id': 'Les identifiants (id) doivent être uniques',
  'duplicate-id-aria': 'Les identifiants utilisés par ARIA doivent être uniques',
  'aria-allowed-attr': 'Les attributs ARIA doivent être autorisés pour ce rôle',
  'aria-required-attr': 'Les attributs ARIA obligatoires doivent être présents',
  'aria-valid-attr-value': 'Les valeurs des attributs ARIA doivent être valides',
  'aria-valid-attr': 'Les attributs ARIA doivent être valides',
  'aria-roles': 'Les rôles ARIA doivent être valides',
  'aria-hidden-focus': 'Un élément masqué ne doit pas être accessible au clavier',
  'aria-hidden-body': 'Le contenu masqué ne doit pas contenir de texte',
  'nested-interactive': 'Les éléments interactifs ne doivent pas être imbriqués',
  'meta-viewport': 'Le zoom de la page ne doit pas être désactivé',
  'tabindex': 'Les valeurs tabindex positives sont à éviter',
  'scrollable-region-focusable': 'Une zone défilante doit être accessible au clavier',
  'th-has-data-cells': 'Les cellules d’en-tête doivent être associées à des données',
  'td-headers-attr': 'Les cellules de tableau doivent référencer des en-têtes valides',
  'video-caption': 'Les vidéos doivent avoir des sous-titres',
  'audio-caption': 'Les audios doivent avoir une transcription',
  'autocomplete-valid': 'L’attribut autocomplete doit être valide',
  'target-size': 'Les cibles tactiles doivent être assez grandes',
  'presentation-role-conflict': 'Un rôle de présentation ne doit pas entrer en conflit avec un attribut',
  'focus-order-semantics': 'L’ordre de navigation au clavier doit être logique'
};
const axeFr = (v) => AXE_FR[v.id] || ((v.help || v.id) + ' (libellé anglais)');
const IMPACT_ORDER = { critical: 0, serious: 1, moderate: 2, minor: 3 };

let axeLocale = null;
async function loadAxeLocale() {
  if (!axeLocale) axeLocale = await (await fetch(chrome.runtime.getURL('axe-fr.json'))).json();
  return axeLocale;
}

// Fonction exécutée DANS la page (monde isolé de l'extension, où axe.min.js a été injecté).
async function __runAxeInPage(opts) {
  try {
  /* global axe */
  if (opts.locale && !window.__axeLocaleSet) { axe.configure({ locale: opts.locale }); window.__axeLocaleSet = true; }
  const userEx = (opts.exclude || []).filter(sel => { try { return !!document.querySelector(sel); } catch (_) { return false; } }).map(sel => [sel]);
  // Le panneau et les cadres de surbrillance ne sont jamais audités
  const context = { include: [[opts.selector || ':root']], exclude: [...userEx, ['#__qa_a11y_live'], ['.__qa_a11y_box'], ['#__qa_a11y_global'], ['#__qa_a11y_loc'], ['.__qa_a11y_pin'], ['.__qa_a11y_hl']] };
  let live = null;
  if (opts.live) {
    // Panneau d'état visible dans la page dès le clic (« en cours » puis résultat)
    document.getElementById('__qa_a11y_live')?.remove();
    document.querySelectorAll('.__qa_a11y_box').forEach(b => b.remove());
    live = document.createElement('div');
    live.id = '__qa_a11y_live';
    live.style.cssText = 'position:fixed;top:12px;right:12px;z-index:2147483646;max-width:340px;background:#1e1b4b;color:#fff;font:13px/1.4 system-ui,sans-serif;padding:10px 12px;border-radius:10px;box-shadow:0 6px 20px rgba(0,0,0,.35)';
    live.innerHTML = '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px"><b>♿ Audit d’accessibilité</b><button type="button" style="all:unset;cursor:pointer;font-weight:700;padding:0 4px">✕</button></div><div class="__st">⏳ Analyse axe-core en cours…</div><div class="__det"></div>';
    live.querySelector('button').onclick = () => { live.remove(); document.querySelectorAll('.__qa_a11y_box').forEach(b => b.remove()); };
    document.body.appendChild(live);
  }
  const runOpts = { resultTypes: ['violations', 'incomplete', 'passes'] };
  if (opts.rules && opts.rules.length) runOpts.runOnly = { type: 'rule', values: opts.rules };
  else if (opts.categories && opts.categories.length) {
    // niveau ET thème : règles du niveau choisi, restreintes aux thèmes cochés
    const ids = axe.getRules(opts.tags).filter(r => r.tags.some(t => opts.categories.includes(t))).map(r => r.ruleId);
    runOpts.runOnly = { type: 'rule', values: ids.length ? ids : ['region'] };
  } else runOpts.runOnly = { type: 'tag', values: opts.tags };
  const r = await axe.run(context, runOpts);

  // Surbrillance visible des nœuds en violation
  document.querySelectorAll('.__qa_a11y_box').forEach(b => b.remove());
  if (opts.highlight) {
    const colors = { critical: '#b91c1c', serious: '#ea580c', moderate: '#ca8a04', minor: '#2563eb' };
    let n = 0;
    for (const v of r.violations) {
      for (const node of v.nodes.slice(0, 15)) {
        if (n++ > 80) break;
        let el;
        try { el = document.querySelector(node.target[node.target.length - 1]); } catch (_) { el = null; }
        if (!el) continue;
        const rect = el.getBoundingClientRect();
        const box = document.createElement('div');
        box.className = '__qa_a11y_box';
        const c = colors[v.impact] || '#7c3aed';
        box.style.cssText = `position:absolute;left:${rect.left + scrollX - 2}px;top:${rect.top + scrollY - 2}px;width:${rect.width + 4}px;height:${rect.height + 4}px;outline:3px dashed ${c};background:${c}18;z-index:2147483645;pointer-events:none`;
        const tag = document.createElement('div');
        tag.textContent = '♿ ' + v.id;
        tag.style.cssText = `position:absolute;top:-18px;left:0;background:${c};color:#fff;font:600 10px system-ui;padding:1px 5px;border-radius:4px;white-space:nowrap`;
        box.appendChild(tag);
        document.body.appendChild(box);
      }
    }
    // Retrait automatique pour ne pas gêner la suite du parcours (sauf audit live : fermé par le testeur)
    const keep = opts.keepMs ?? 6000;
    if (keep > 0) setTimeout(() => document.querySelectorAll('.__qa_a11y_box').forEach(b => b.remove()), keep);
  }
  if (live) {
    live.querySelector('.__st').textContent = r.violations.length ? `⚠ ${r.violations.length} règle(s) en violation` : '✅ Aucune violation détectée';
    const det = live.querySelector('.__det');
    r.violations.slice(0, 6).forEach(v => { const d = document.createElement('div'); d.style.cssText = 'margin-top:4px;font-size:12px'; d.textContent = `${v.impact || ''} · ${v.id} (${v.nodes.length})`; det.appendChild(d); });
    if (r.violations.length) { const h = document.createElement('div'); h.style.cssText = 'margin-top:6px;font-size:11px;opacity:.8'; h.textContent = 'Cadres pointillés = éléments concernés. ✕ pour les retirer.'; det.appendChild(h); }
  }

  // Localisation : sélecteur de l’élément, sa position sur la page (px) et son extrait (traduction française côté panneau)
  const deepQ = (sel, root = document) => { let el = null; try { el = root.querySelector(sel); } catch (_) { el = null; } if (el) return el; for (const h of root.querySelectorAll('*')) { if (h.shadowRoot) { const f = deepQ(sel, h.shadowRoot); if (f) return f; } } return null; };
  const slim = (list) => list.map(v => ({
    id: v.id, impact: v.impact, help: v.help, helpUrl: v.helpUrl,
    tags: v.tags.filter(t => /^wcag|best-practice/.test(t)),
    cats: v.tags.filter(t => /^cat\./.test(t)),
    count: v.nodes.length,
    nodes: v.nodes.slice(0, 12).map(n => {
      const sel = String(n.target[n.target.length - 1] ?? '');
      let rect = null;
      try { const el = deepQ(sel); if (el) { const b = el.getBoundingClientRect(); rect = { x: Math.round(b.left + scrollX), y: Math.round(b.top + scrollY), w: Math.round(b.width), h: Math.round(b.height) }; } } catch (_) { rect = null; }
      return { target: n.target.join(' '), sel, rect, html: n.html.slice(0, 200), summary: (n.failureSummary || '').slice(0, 300) };
    })
  }));
  return {
    url: location.href,
    testEngine: r.testEngine.version,
    violations: slim(r.violations),
    incomplete: slim(r.incomplete).slice(0, 15),
    passes: r.passes.length,
    passIds: r.passes.map(p => p.id),
    incompleteIds: r.incomplete.map(p => p.id),
    ruleIds: runOpts.runOnly.type === 'rule' && opts.categories && opts.categories.length ? runOpts.runOnly.values : null,
    excluded: userEx.map(x => x[0])
  };
  } catch (e) { return { __error: String((e && e.message) || e) }; }
}

/** Structure de la page (exécutée dans la page) : base de l'analyse IA de secours. */
function __domOutlineForA11y() {
  const sel = (el) => { const t = el.tagName.toLowerCase(); if (el.id) return t + '#' + el.id; const c = typeof el.className === 'string' ? el.className.trim().split(/\s+/)[0] : ''; return c ? t + '.' + c : t; };
  const txt = (el) => (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 80);
  const lines = [];
  const add = (l) => { if (lines.length < 500) lines.push(l); };
  add('lang=' + (document.documentElement.lang || 'absent'));
  add('title=' + (document.title || 'absent'));
  document.querySelectorAll('h1,h2,h3,h4,h5,h6').forEach(h => add('[' + h.tagName + '] ' + (txt(h) || 'VIDE')));
  document.querySelectorAll('img').forEach(i => add('[img] ' + sel(i) + ' alt=' + (i.hasAttribute('alt') ? (i.alt || 'VIDE') : 'ABSENT')));
  document.querySelectorAll('input,select,textarea').forEach(f => {
    if (f.type === 'hidden') return;
    const lab = (f.id && document.querySelector('label[for="' + f.id + '"]')) || f.closest('label') || f.getAttribute('aria-label') || f.getAttribute('aria-labelledby') || f.getAttribute('title');
    add('[' + f.tagName.toLowerCase() + (f.type ? ':' + f.type : '') + '] ' + sel(f) + ' label=' + (lab ? 'oui' : 'NON'));
  });
  document.querySelectorAll('button,[role=button]').forEach(b => add('[button] ' + sel(b) + ' nom=' + (txt(b) || b.getAttribute('aria-label') || b.getAttribute('title') || 'VIDE')));
  document.querySelectorAll('a[href]').forEach(a => {
    const img = a.querySelector('img');
    add('[a] ' + sel(a) + ' nom=' + (txt(a) || a.getAttribute('aria-label') || (img && img.alt) || a.getAttribute('title') || 'VIDE') + ' href=' + (a.getAttribute('href') || '').slice(0, 60));
  });
  document.querySelectorAll('iframe').forEach(f => add('[iframe] ' + sel(f) + ' title=' + (f.title || 'ABSENT')));
  document.querySelectorAll('[tabindex]').forEach(t => { if (parseInt(t.getAttribute('tabindex'), 10) > 0) add('[tabindex>0] ' + sel(t)); });
  add('landmarks=' + document.querySelectorAll('main,nav,header,footer,[role=main],[role=navigation],[role=banner],[role=contentinfo]').length);
  return { url: location.href, title: document.title, lang: document.documentElement.lang || '', text: lines.join('\n').slice(0, 12000) };
}

/** Moteur de secours : analyse IA de la structure (estimation, pas un moteur de règles). */
async function runAiA11yAudit(tabId, cfg) {
  const [{ result }] = await chrome.scripting.executeScript({ target: { tabId }, func: __domOutlineForA11y });
  if (!result) throw new Error('structure de la page illisible');
  const sys = `Tu es auditeur d'accessibilité web (référentiel WCAG ${cfg.version} ${cfg.level}). Analyse la structure de page fournie et signale les non-conformités probables. Réponds uniquement en JSON : {"violations":[{"id":"ex. image-alt","impact":"critical|serious|moderate|minor","help":"libellé court en français","wcag":"ex. 1.1.1","count":1,"nodes":[{"target":"sélecteur","summary":"explication courte"}]}]}. Ne signale que ce qui apparaît dans la structure ; en cas de doute, ne signale pas.`;
  const raw = await callLLM(sys, [{ role: 'user', content: `URL : ${result.url}\nTitre : ${result.title}\nLangue : ${result.lang}\n\nSTRUCTURE :\n${result.text}` }], { maxTokens: 3000 });
  const j = parseJSON(raw);
  const IMP = ['critical', 'serious', 'moderate', 'minor'];
  const violations = (Array.isArray(j.violations) ? j.violations : []).map(v => ({
    id: String(v.id || 'ia-regle'), impact: IMP.includes(v.impact) ? v.impact : 'moderate', help: String(axeFr(v) || v.id || ''), helpUrl: null,
    tags: v.wcag ? ['wcag' + String(v.wcag).replace(/\D/g, '')] : [], count: Number(v.count) || (v.nodes || []).length || 1,
    nodes: (v.nodes || []).slice(0, 12).map(n => ({ target: String(n.target || ''), sel: String(n.target || ''), rect: null, html: '', summary: String(n.summary || '') }))
  }));
  return { url: result.url, testEngine: 'IA (estimation, hors axe-core)', violations, incomplete: [], passes: 0, ruleIds: null, excluded: [], engine: 'ai' };
}

/** axe-core dans l'onglet : monde isolé, puis monde principal si l'injection échoue ; nouvel essai si la page charge. */
/** Teste l'injection d'un script minimal : relance une page endormie, redemande l'accès au site si Chrome le refuse. */
async function a11yProbe(tabId) {
  let tab = null, err = '';
  for (let k = 0; k < 3; k++) {
    try {
      tab = await chrome.tabs.get(tabId);
      if (tab.discarded) { await chrome.tabs.reload(tabId); await new Promise(r => setTimeout(r, 2500)); }
      const r = await chrome.scripting.executeScript({ target: { tabId }, func: () => location.href });
      return { ok: true, url: (r[0] && r[0].result) || (tab && tab.url) || '' };
    } catch (e) {
      err = String((e && e.message) || e);
      if (k === 0 && tab && /^https?:/.test(tab.url || '') && chrome.permissions && chrome.permissions.request) {
        try { await chrome.permissions.request({ origins: [new URL(tab.url).origin + '/*'] }); } catch (_) { /* refusé ou hors geste utilisateur */ }
      }
      await new Promise(r => setTimeout(r, 600));
    }
  }
  return { ok: false, err, url: (tab && tab.url) || '' };
}
function a11yAccessHelp(p) {
  const u = p.url || '';
  if (!/^https?:/.test(u)) return `Cette page ne peut pas être analysée (${u || 'adresse inconnue'}) : ouvre une page du site en http / https.`;
  return `Chrome refuse à l’extension l’accès à cette page (« ${p.err} »). À faire : chrome://extensions → QA007 → Détails → « Accès au site » = « Sur tous les sites » (pas « Au clic »), puis recharge la page (F5) et relance. Si le message persiste, une stratégie d’entreprise ou une extension de sécurité bloque probablement les extensions sur ${new URL(u).host} : demande à l’IT d’autoriser l’extension.`;
}
async function runAxeAudit(tabId, argsObj) {
  let lastErr = null;
  for (const world of [undefined, 'MAIN']) {
    const inj = world ? { world } : {};
    try {
      await chrome.scripting.executeScript({ target: { tabId }, files: ['axe.min.js'], ...inj });
      const [{ result }] = await chrome.scripting.executeScript({ target: { tabId }, func: __runAxeInPage, args: [argsObj], ...inj });
      if (result && result.__error) throw new Error(result.__error);
      if (result) return result;
      lastErr = new Error('pas de résultat (page en cours de chargement ?)');
    } catch (e) { lastErr = e; }
    await new Promise(r => setTimeout(r, 700));
  }
  throw lastErr;
}

/**
 * Lance un audit d'accessibilité sur l'onglet : axe-core d'abord, analyse IA de secours si axe échoue.
 * @param {number} tabId
 * @param {{level?: 'wcag2a'|'wcag2aa'|'best', rules?: string[], selector?: string, highlight?: boolean, live?: boolean}} o
 */
async function runA11yAudit(tabId, o = {}) {
  const cfg = { ...(await getA11yConfig()), ...(o.cfg || {}) };
  if (cfg.enabled === false || !A11Y_TOOLS[cfg.tool]) throw new Error(A11Y_OFF_MSG);
  // Ancien raccourci de l'en-tête (A / AA / AA+) : surcharge ponctuelle du niveau
  if (o.level === 'wcag2a') cfg.level = 'A'; else if (o.level === 'wcag2aa') cfg.level = 'AA'; else if (o.level === 'best') { cfg.level = 'AA'; cfg.best = true; } else if (o.level === 'wcag2aaa') cfg.level = 'AAA';
  const argsObj = {
    tags: a11yTags(cfg),
    categories: cfg.categories || [],
    exclude: String(cfg.exclude || '').split(',').map(x => x.trim()).filter(Boolean),
    rules: o.rules || null,
    selector: o.selector || null,
    highlight: o.highlight !== false,
    live: !!o.live,
    keepMs: o.live ? 0 : undefined,
    locale: await loadAxeLocale()
  };
  let result;
  // Accès à la page : Chrome peut refuser toute injection (accès au site « au clic », stratégie d'entreprise, page protégée). On le vérifie d'abord pour un message clair.
  const probe = await a11yProbe(tabId);
  if (!probe.ok) throw new Error(a11yAccessHelp(probe));
  if (o.noAxe) { // audit automatique décoché : on ne garde que les compléments demandés (clavier, lecteur d'écran)
    const tb = await chrome.tabs.get(tabId).catch(() => ({}));
    result = { excluded: [], incomplete: [], incompleteIds: [], passIds: [], passes: 0, ruleIds: null, testEngine: '(audit automatique décoché)', url: tb.url || probe.url, violations: [] };
  } else try { result = await runAxeAudit(tabId, argsObj); }
  catch (axeErr) {
    try { result = await runAiA11yAudit(tabId, cfg); result.fallbackFrom = axeErr.message; }
    catch (aiErr) { throw new Error(`axe-core n’a pas pu s’exécuter sur cette page (${axeErr.message}) ; l’analyse IA de secours non plus (${aiErr.message}). La page répond pourtant (${probe.url}) : recharge-la, ou vérifie qu’une extension de sécurité ou une politique de contenu ne bloque pas les scripts d’extension.`); }
  }
  result.level = a11yLevelLabel(cfg);
  result.impactMin = cfg.impactMin;
  result.tags = a11yTags(cfg);
  if (cfg.incomplete === false) result.incomplete = [];
  result.rules = o.rules || null;
  // Compléments du site testé : navigation au clavier et parcours lecteur d'écran (page entière uniquement)
  if (!o.rules && (!o.selector || o.kbdSr) && typeof runA11yKbdSr === 'function' && (cfg.keyboard !== false || cfg.reader !== false)) {
    try {
      const axeNodes = result.violations.flatMap(v => (v.nodes || []).map(n => ({ rule: v.id, sel: String(n.sel || n.target || '') })).filter(n => n.sel));
      let x = await runA11yKbdSr(tabId, { ...cfg, __axeNodes: axeNodes });
      if (x && o.selector) x = await a11yScopeKbdSr(tabId, o.selector, x);   // portée « bloc » : l'analyse parcourt la page, seuls les constats du bloc sont gardés
      if (x) { result.violations.push(...x.violations); result.verif = x.verif || null; result.kbd = x.kbd; result.reader = x.reader; result.transcript = x.transcript; result.transcriptSel = x.transcriptSel; result.transcriptBad = x.transcriptBad; result.srZones = x.zones || null; }
    } catch (e) { result.extraError = e.message; /* page non analysable : l'audit axe reste valable */ }
  }
  result.violations = a11yMergeViolations(result.violations); // un seul constat par type de bug sur la page
  return result;
}


// ---------- Fusion des constats : même page + même type de bug (règle axe) = un seul constat, avec le nombre de localisations ----------
/** Clé de page (chemin sans hash ni paramètres de suivi) : deux audits de la même page se fusionnent. */
function a11yPageKey(url) { try { const u = new URL(url); return u.origin + u.pathname.replace(/\/+$/, ''); } catch (_) { return String(url || ''); } }
/** Fusionne des violations de même règle : localisations dédoublonnées par sélecteur, compteur = nombre de localisations. */
function a11yMergeViolations(list) {
  const map = new Map();
  (list || []).forEach(v => {
    const k = v.id;
    let g = map.get(k);
    if (!g) { g = { ...v, nodes: [], __seen: new Set(), __extra: 0, merged: 0 }; map.set(k, g); }
    else { g.merged++; if ((IMPACT_RANK[v.impact] || 0) > (IMPACT_RANK[g.impact] || 0)) g.impact = v.impact; }
    (v.nodes || []).forEach(n => { const key = n.sel || n.target || n.html; if (!g.__seen.has(key)) { g.__seen.add(key); g.nodes.push(n); } });
    g.__extra = Math.max(g.__extra, (v.count || 0) - (v.nodes || []).length);
  });
  return [...map.values()].map(g => { const { __seen, __extra, ...v } = g; v.count = v.nodes.length + Math.max(0, __extra); return v; })
    .sort((a, b) => (IMPACT_ORDER[a.impact] ?? 9) - (IMPACT_ORDER[b.impact] ?? 9));
}
/** Fusionne des audits : regroupe par page puis par type de bug. Retourne [{ page, url, violations }]. */
function a11yMergeAudits(audits) {
  const pages = new Map();
  (audits || []).filter(Boolean).forEach(au => {
    const k = a11yPageKey(au.url);
    if (!pages.has(k)) pages.set(k, { page: k, url: au.url, audits: [], vio: [] });
    const p = pages.get(k); p.audits.push(au); p.vio.push(...(au.violations || []));
  });
  return [...pages.values()].map(p => ({ page: p.page, url: p.url, audits: p.audits, violations: a11yMergeViolations(p.vio) }));
}
/** Libellé « N localisation(s) ». */
const a11yLocLabel = (v) => `${v.count} localisation${v.count > 1 ? 's' : ''}`;

/** Anomalie (fiche bug) pour un type de bug fusionné d’un audit : utilisée par le rapport, QA-ALM et « Copier pour Jira ». */
function a11yAnomalyFrom(audit, v, extra = {}) {
  const wc = (v.tags || []).filter(t => /^wcag/.test(t)).join(', ');
  const nodes = v.nodes || [];
  return {
    type: 'Accessibilité',
    titre: `[QA][A11Y] ${axeFr(v)} (${v.id}, ${a11yLocLabel(v)})`,
    gravite: ({ critical: 'Majeure', serious: 'Majeure', moderate: 'Mineure', minor: 'Mineure' }[v.impact] || 'Majeure') + ' (à qualifier)',
    preconditions: '',
    repro: `1. Ouvrir ${audit.url}\n2. Lancer un audit d’accessibilité (${audit.level || 'WCAG AA'})`,
    attendu: `Conformité WCAG (${wc || v.id}) : 0 occurrence`,
    obtenu: `${a11yLocLabel(v)} en échec (impact ${IMPACT_FR[v.impact] || v.impact}). Localisations :\n` + nodes.slice(0, 10).map(n => `- ${n.sel || n.target} : ${String(n.html || '').slice(0, 160)}`).join('\n') + (v.count > 10 ? `\n- … et ${v.count - 10} autre(s)` : ''),
    url: audit.url,
    preuves: [`Règle axe-core : ${v.id} — ${v.helpUrl}`, ...nodes.slice(0, 5).map(n => `Élément en échec : ${n.sel || n.target} — ${String(n.html || '').slice(0, 300)}`)],
    screenshot: audit.screenshot || null,
    etape: 0,
    env: { date: new Date().toLocaleString((self.qaLoc ? self.qaLoc() : 'fr-FR')), navigateur: 'Chrome', os: navigator.platform || '', resolution: '', compte: 'n/a', url: audit.url },
    ...extra
  };
}

// Résumé compact pour l'IA (limite les tokens)
function a11ySummaryForLLM(r) {
  const seuil = `\nSeuil d'échec retenu par l'équipe : impact ${IMPACT_FR[r.impactMin || 'serious']} ou plus.`;
  return a11ySummaryCore(r) + (typeof a11ySrSummary === 'function' ? a11ySrSummary(r) : '') + seuil;
}
function a11ySummaryCore(r) {
  if (!r.violations.length) return `Audit axe-core ${r.level}${r.rules ? ' règles=' + r.rules.join(',') : ''} : 0 violation (${r.passes} règles OK, ${r.incomplete.length} à vérifier manuellement).`;
  return `Audit axe-core ${r.level}${r.rules ? ' règles=' + r.rules.join(',') : ''} : ${r.violations.length} règle(s) en violation\n` +
    r.violations.slice(0, 12).map(v => `- ${v.id} [${IMPACT_FR[v.impact] || v.impact}] ×${v.count} : ${axeFr(v)} (ex. ${v.nodes[0]?.sel || v.nodes[0]?.target || '?'}${v.nodes[0]?.rect ? ', x ' + v.nodes[0].rect.x + ' px, y ' + v.nodes[0].rect.y + ' px' : ''})`).join('\n') +
    (r.incomplete.length ? `\n${r.incomplete.length} point(s) à vérifier manuellement (incomplete).` : '');
}

/** Famille d'un constat : axe-core (par thème), clavier ou lecteur d'écran (contrôles simulés). */
function a11yKindOf(v) {
  if (/^qa-kbd-/.test(v.id)) return { kind: 'kbd', type: '⌨ Clavier (simulé)' };
  if (/^qa-sr-/.test(v.id)) return { kind: 'sr', type: '🔊 Lecteur d’écran (simulé)' };
  return { kind: 'axe', type: A11Y_CATEGORIES[(v.cats || [])[0]] || 'WCAG (axe-core)' };
}
// Occurrences numérotées (une par élément en violation) : même ordre pour le rendu et les repères sur la page
function a11yItems(r) {
  let n = 0; const out = [];
  (r.violations || []).forEach((v, vi) => (v.nodes || []).forEach((nd, ni) => out.push({
    n: ++n, vi, ni, rule: v.id, impact: v.impact, help: axeFr(v), sel: nd.sel || '', html: nd.html || '', summary: nd.summary || '', rect: nd.rect || null,
    kind: a11yKindOf(v).kind, type: a11yKindOf(v).type
  })));
  return out;
}

// Rendu HTML pour le chat : tableau action / résultat / statut (comme le tracking), puis chaque violation avec ses localisations
function a11yHtml(r) {
  const e = (s) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const items = a11yItems(r);
  const counts = r.violations.reduce((acc, v) => { acc[v.impact] = (acc[v.impact] || 0) + 1; return acc; }, {});
  const COLS = { critical: '#b91c1c', serious: '#ea580c', moderate: '#ca8a04', minor: '#2563eb' };
  const STAT = { OK: '#15803d', 'Écart': '#e31e24', Info: '#6b6b6b' };
  const th = 'text-align:left;padding:4px 6px;border-bottom:2px solid #ccc';
  const td = 'padding:4px 6px;border-bottom:1px solid #eee;vertical-align:top';
  const detail = ['critical', 'serious', 'moderate', 'minor'].filter(k => counts[k]).map(k => counts[k] + ' ' + IMPACT_FR[k]).join(', ');
  const checks = [
    ['Audit axe-core lancé', `niveau ${r.level || '?'}`, 'OK'],
    ['Règles conformes', `${r.passes} règle(s)`, 'OK'],
    ...(r.verif && (r.verif.checked || (r.verif.double && r.verif.double.tested)) ? [['Vérification anti faux positifs', `${r.verif.checked} constat(s) clavier / lecteur recontrôlé(s) : ${r.verif.dropped.length} écarté(s) comme faux positifs, ${r.verif.kept} confirmé(s)` + (r.verif.double && r.verif.double.tested ? ` · double vérification du focus (mesure élargie + clavier simulé Tab + feuilles de style) : ${r.verif.double.confirmed} confirmé(s), ${r.verif.double.dropped} écarté(s), ${r.verif.double.undecided} non tranché(s)` : '') + (r.verif.toCheck && r.verif.toCheck.length ? ` · ${r.verif.toCheck.length} point(s) non prouvé(s), à vérifier à la main (non comptés comme constats) : ${r.verif.toCheck.slice(0, 3).map((t) => t.sel).join(' ; ')}` : ''), 'Info']] : []),
    ...(r.kbd ? [['Navigation au clavier', `${r.kbd.focusable} élément(s) atteignable(s) · lien d’évitement ${r.kbd.skipLink ? 'oui' : 'non repéré'}`, 'Info']] : []),
    ...(r.reader ? [['Parcours lecteur d’écran', `${r.reader.announcements} annonce(s) · ${r.reader.landmarks} repère(s) · ${r.reader.liveRegions} zone(s) dynamique(s)`, 'Info']] : []),
    ['Types de bugs (fusionnés par page)', r.violations.length ? `${r.violations.length} type(s), ${items.length} localisation(s) (${detail})` : 'aucun', r.violations.length ? 'Écart' : 'OK'],
    ['À vérifier manuellement', `${r.incomplete.length} point(s)`, r.incomplete.length ? 'Info' : 'OK'],
    ['Moteur d’analyse', `axe-core ${r.testEngine}`, 'Info']
  ];
  const table = `<table style="width:100%;border-collapse:collapse;font-size:12px;margin:6px 0"><tr><th style="${th}">Action</th><th style="${th}">Résultat</th><th style="${th}">Statut</th></tr>${checks.map(([a, b, st]) => `<tr><td style="${td}">${e(a)}</td><td style="${td}">${e(b)}</td><td style="${td};white-space:nowrap"><b style="color:${STAT[st]}">${st}</b></td></tr>`).join('')}</table>`;
  const blocks = r.violations.map((v, vi) => {
    const its = items.filter(it => it.vi === vi);
    const rows = its.map(it => `<tr><td style="${td}">${it.n}</td><td style="${td}"><code style="font-size:11px;word-break:break-all">${e(it.sel || '?')}</code>${it.rect ? `<div class="meta">x ${it.rect.x} px · y ${it.rect.y} px</div>` : ''}</td><td style="${td}"><div style="font-size:11px">${e(it.summary)}</div><div class="meta" style="font-size:10px;word-break:break-all">${e(it.html)}</div></td><td style="${td};white-space:nowrap"><button class="lnk" data-loc="${it.n}">📍 Localiser</button></td></tr>`).join('');
    return `<details open style="margin:6px 0;border-left:3px solid ${COLS[v.impact] || '#6b6b6b'};padding-left:6px"><summary><b>${e(axeFr(v))}</b> <span class="meta">[${e(IMPACT_FR[v.impact] || v.impact)} · ${e(a11yLocLabel(v))} · ${e(v.id)}]</span> <a href="${e(v.helpUrl)}" target="_blank">doc</a> <button class="lnk" data-bug="${vi}" title="Créer un bug pour ce type de constat (toutes les localisations)">🐞 Créer le bug</button> <button class="lnk" data-bugcp="${vi}" title="Copier la fiche pour Jira (création manuelle)">📋 Copier pour Jira</button></summary><table style="width:100%;border-collapse:collapse;font-size:12px;margin-top:4px"><tr><th style="${th}">N°</th><th style="${th}">Localisation</th><th style="${th}">Détail</th><th style="${th}"></th></tr>${rows}</table></details>`;
  }).join('');
  const inc = r.incomplete.length ? `<div style="color:#6b6b6b;margin-top:4px">${r.incomplete.length} point(s) à vérifier manuellement (contrastes sur images, etc.).</div>` : '';
  const tools = items.length ? `<div class="acts"><button data-locall>📍 Afficher toutes les localisations</button><button data-locclr>🧹 Effacer les repères</button><button data-locglob title="Panneau récapitulatif et repères numérotés dans la page testée, filtrables par type">🌐 Tableau global sur la page</button><button class="primary" data-bugall title="Un bug par type de constat, avec le nombre de localisations">🐞 Créer les ${r.violations.length} bug(s) de l’audit</button></div>` : '';
  const sr = typeof a11ySrHtml === 'function' ? a11ySrHtml(r) : '';
  const glob = typeof a11yGlobalTableHtml === 'function' && r.violations.length ? a11yGlobalTableHtml([r]) : '';
  return `<h3>♿ Accessibilité — ${e(r.url)}</h3><div class="meta">niveau ${e(r.level || '')} · axe-core ${e(r.testEngine)}${r.kbd || r.reader ? ' · + clavier / lecteur d’écran' : ''}</div>${table}${glob}${blocks}${inc}${sr}${tools}`;
}

// Localisation sur la page : injectée par chrome.scripting (fonction autonome). Repère numéroté par élément, détail au clic.
function __a11yLocateInPage(payload) {
  const ROOT = '__qa_a11y_loc';
  const clear = () => { document.querySelectorAll('.__qa_a11y_hl,.__qa_a11y_pin').forEach(n => n.remove()); document.getElementById(ROOT)?.remove(); document.getElementById('__qa_a11y_global')?.remove(); };
  if (!payload || payload.action === 'clear') { clear(); return { ok: true, found: 0, missing: [] }; }
  const deepQ = (sel, root = document) => { let el = null; try { el = root.querySelector(sel); } catch (_) { el = null; } if (el) return el; for (const h of root.querySelectorAll('*')) { if (h.shadowRoot) { const f = deepQ(sel, h.shadowRoot); if (f) return f; } } return null; };
  const COL = { critical: '#b91c1c', serious: '#ea580c', moderate: '#ca8a04', minor: '#2563eb' };
  const IMP = { critical: 'critique', serious: 'grave', moderate: 'modéré', minor: 'mineur' };
  const show = (it) => {
    let c = document.getElementById(ROOT);
    if (!c) { c = document.createElement('div'); c.id = ROOT; document.body.appendChild(c); }
    c.style.cssText = 'position:fixed;right:12px;bottom:12px;z-index:2147483647;width:340px;max-height:50vh;overflow:auto;background:#fff;color:#1d1d1d;border:2px solid ' + (COL[it.impact] || '#7c3aed') + ';border-radius:10px;box-shadow:0 8px 24px #0005;padding:10px 12px;font:12px/1.45 system-ui,sans-serif';
    c.textContent = '';
    const h = document.createElement('div'); h.style.cssText = 'display:flex;justify-content:space-between;gap:8px;font-weight:700';
    const t = document.createElement('span'); t.textContent = '📍 Repère ' + it.n + ' · ' + (IMP[it.impact] || it.impact || '');
    const x = document.createElement('button'); x.textContent = '✕'; x.style.cssText = 'all:unset;cursor:pointer;padding:0 4px;font-weight:700'; x.onclick = () => c.remove();
    h.append(t, x); c.append(h);
    [['Type', it.type], ['Règle', it.rule], ['Problème', it.help], ['Détail', it.summary], ['Élément', it.sel], ['Position', it.where], ['Code', it.html]].forEach(([k, v]) => {
      if (!v) return;
      const d = document.createElement('div'); d.style.cssText = 'margin-top:4px';
      const b = document.createElement('b'); b.textContent = k + ' : ';
      const s = document.createElement('span'); s.textContent = v;
      if (k === 'Élément' || k === 'Code') s.style.cssText = 'font-family:monospace;font-size:11px;word-break:break-all';
      d.append(b, s); c.append(d);
    });
  };
  clear();
  const missing = []; let found = 0; let first = null;
  (payload.items || []).forEach(it => {
    const el = it && it.sel ? deepQ(it.sel) : null;
    if (!el) { missing.push(it && it.n); return; }
    const r = el.getBoundingClientRect();
    const x = r.left + scrollX, y = r.top + scrollY;
    it.where = 'x ' + Math.round(x) + ' px · y ' + Math.round(y) + ' px (' + Math.round(r.width) + ' × ' + Math.round(r.height) + ')';
    const col = COL[it.impact] || '#7c3aed';
    const box = document.createElement('div'); box.className = '__qa_a11y_hl';
    box.style.cssText = 'position:absolute;left:' + (x - 3) + 'px;top:' + (y - 3) + 'px;width:' + (r.width + 6) + 'px;height:' + (r.height + 6) + 'px;outline:3px solid ' + col + ';background:' + col + '1a;z-index:2147483645;pointer-events:none';
    const pin = document.createElement('div'); pin.className = '__qa_a11y_pin'; pin.textContent = String(it.n) + ({ kbd: '⌨', sr: '🔊' }[it.kind] || ''); pin.title = it.rule + ' — ' + it.help;
    pin.style.cssText = 'position:absolute;left:' + (x - 12) + 'px;top:' + (y - 12) + 'px;min-width:22px;height:22px;padding:0 5px;border-radius:11px;background:' + col + ';color:#fff;font:700 11px/22px system-ui;text-align:center;cursor:pointer;z-index:2147483646;box-shadow:0 2px 6px #0005';
    pin.addEventListener('click', (ev) => { ev.stopPropagation(); show(it); });
    document.body.appendChild(box); document.body.appendChild(pin);
    found++; if (!first) first = it;
  });
  if (payload.action === 'one' && first) { const el0 = deepQ(first.sel); if (el0) el0.scrollIntoView({ block: 'center', inline: 'center' }); show(first); }
  return { ok: true, found, missing };
}

async function a11yLocate(tabId, payload) {
  const [inj] = await chrome.scripting.executeScript({ target: { tabId }, func: __a11yLocateInPage, args: [payload] });
  return (inj && inj.result) || { ok: false, found: 0, missing: [] };
}

function a11yMarkdown(r, o = {}) {
  const L = [`# Audit d’accessibilité — ${r.url}`, '', `- Date : ${new Date().toLocaleString((self.qaLoc ? self.qaLoc() : 'fr-FR'))}`, `- Niveau : ${r.level}${r.rules ? ' (règles : ' + r.rules.join(', ') + ')' : ''}`, `- Moteur : axe-core ${r.testEngine}`, `- Règles conformes : ${r.passes}`, `- Règles en violation : ${r.violations.length}`, ''];
  if (r.violations.length) {
    L.push('| Type de bug | Impact | Localisations | Description | Critères liés (WCAG · RGAA) |', '|---|---|---|---|---|');
    r.violations.forEach(v => L.push(`| [${v.id}](${v.helpUrl}) | ${IMPACT_FR[v.impact] || v.impact} | ${v.count} | ${axeFr(v).replace(/\|/g, '/')} | ${typeof a11yLinkedCrit === 'function' ? a11yLinkedCrit(v).text.replace(/\|/g, '/') : v.tags.join(', ')} |`));
    L.push('', '## Détail');
    r.violations.forEach(v => {
      L.push('', `### ${v.id} — ${axeFr(v)}`);
      v.nodes.forEach(n => L.push(`- \`${n.target}\`\n  - HTML : \`${n.html.replace(/`/g, "'")}\`\n  - ${n.summary.replace(/\n/g, ' ')}${typeof a11yLocHref === 'function' && a11yLocHref(r.url, n.sel || n.target, n.html).href ? '\n  - Lien vers la localisation : ' + a11yLocHref(r.url, n.sel || n.target, n.html).href : ''}${r.proofs && r.proofs[n.sel || n.target] ? '\n  - Preuve : capture jointe au rapport HTML' : ''}`));
    });
  }
  if (r.incomplete.length) {
    L.push('', '## À vérifier manuellement');
    r.incomplete.forEach(v => L.push(`- ${v.id} (${v.count}) : ${axeFr(v)}`));
  }
  if (!o.noGlobal && typeof a11yGlobalMarkdown === 'function' && r.violations.length) L.push('', '## Tableau global des constats', '', a11yGlobalMarkdown([r]));
  if (typeof a11ySrMarkdown === 'function') { const m = a11ySrMarkdown(r); if (m) L.push(m); }
  L.push('', '> Un audit automatique couvre environ un tiers des critères WCAG ; le parcours lecteur d’écran et la pertinence des alternatives restent à vérifier manuellement.');
  return L.join('\n') + '\n';
}

/** Mémorise le dernier audit affiché : le Mécanicien peut le relire et l’expliquer (texte en français). */
async function rememberA11yAudit(r) {
  try { await chrome.storage.local.set({ lastA11yAudit: { at: new Date().toISOString(), url: r.url || '', summary: a11ySummaryForLLM(r).slice(0, 6000) } }); } catch (_) { /* stockage indisponible */ }
}


/** Portée « bloc » pour le clavier et le lecteur d'écran : ne garde que les constats et annonces situés DANS le bloc. */
async function a11yScopeKbdSr(tabId, selector, x) {
  const sels = [...new Set([...(x.violations || []).flatMap(v => (v.nodes || []).map(n => String(n.sel || n.target || ''))), ...(x.transcriptSel || []).map(String)].filter(Boolean))];
  let inb = {};
  try {
    const [r] = await chrome.scripting.executeScript({ target: { tabId }, args: [selector, sels], func: (root, list) => {
      const out = {}; let R = []; try { R = [...document.querySelectorAll(root)]; } catch (_) { return out; }
      for (const s of list) { try { const e = document.querySelector(s); out[s] = !!e && R.some(b => b === e || b.contains(e)); } catch (_) { out[s] = false; } }
      return out; } });
    inb = (r && r.result) || {};
  } catch (_) { inb = {}; }
  const keep = (n) => !!inb[String(n.sel || n.target || '')];
  const violations = (x.violations || []).map(v => { const nodes = (v.nodes || []).filter(keep); return { ...v, nodes, count: nodes.length }; }).filter(v => v.nodes.length);
  const idx = []; (x.transcript || []).forEach((_, i) => { if (inb[String((x.transcriptSel || [])[i] || '')]) idx.push(i); });
  const bad = new Set(x.transcriptBad || []);
  return { ...x, violations, transcript: idx.map(i => x.transcript[i]), transcriptSel: idx.map(i => x.transcriptSel[i]), transcriptBad: idx.map((i, k) => bad.has(i) ? k : -1).filter(k => k >= 0), zones: null };
}
