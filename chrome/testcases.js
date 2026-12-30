// Conception de cas de test à partir des US Jira (lecture seule via n8n) + exports.
// Formats : CSV Excel (1 ligne par étape), Gherkin FR, dossier HTML (matrice de couverture), JSON.

// Consigne utilisée quand n8n est désactivé (US collée à la main, sans accès Jira)

// Consigne utilisée quand l'extension a lu elle-même les US dans Jira (contenu fourni dans le message)
const TC_SYSTEM_JIRA = TC_SYSTEM_LOCAL
  .replace(/LECTURE JIRA : indisponible[^\n]*/, "LECTURE JIRA : déjà faite par l'extension, en lecture seule. Le contenu complet de chaque US (description, critères d'acceptation, sous-tâches, tickets liés, bugs ouverts liés, commentaires du PO) est fourni dans le message entre lignes « === CLÉ — titre === ». Exploite tout ce contenu ; reprends la clé Jira de chaque US dans storyKey et dans les identifiants des cas.");

// Règles d'ordre et d'enchaînement des cas (ajoutées à toute consigne de conception, même personnalisée)
const TC_FLOW_RULES = `

ORDRE CHRONOLOGIQUE ET ENCHAÎNEMENT DES CAS (obligatoire)
- Classe les cas dans l'ordre du parcours utilisateur (ex. connexion → recherche → fiche produit → panier → créneau → paiement → confirmation), puis les cas alternatifs/négatifs à l'endroit du parcours qu'ils concernent.
- Ne répète PAS dans chaque cas ce qu'un cas précédent a déjà fait. Un cas qui démarre exactement là où le cas précédent s'arrête déclare "dependsOn":"<ID de ce cas>", ne contient QUE ses propres étapes (pas de nouvelle connexion, recherche ni ajout au panier) et met "startUrl":null ; ses préconditions commencent par « Suite de <ID> ».
- "dependsOn" ne vise qu'un cas placé AVANT dans la liste (idéalement le précédent) ; les chaînes sont linéaires.
- Repars de zéro ("dependsOn":null, "startUrl" renseignée, étapes de préparation incluses) UNIQUEMENT si nécessaire : état initial différent (non connecté, panier vide, autre compte ou site), cas négatif ou limite qui laisserait la page en erreur, autre US ou autre parcours.
- Un cas négatif qui laisse la page dans un état d'erreur ne sert jamais de point de départ (aucun cas ne dépend de lui).
- Ajoute "dependsOn" (ID ou null) à chaque cas du JSON.

ROBUSTESSE DES ÉTAPES (obligatoire, pour éviter les blocages en exécution)
- Chaque étape = UNE action + UN résultat attendu observable (texte, élément, URL, état). Pas d'étape qui enchaîne plusieurs actions dont la suivante dépend de la réussite de la première.
- Une étape ne suppose jamais un état non établi : si le cas exige d'être connecté, qu'un panier soit vide ou qu'un produit soit disponible, ajoute une étape de préparation explicite avant.
- Anticipe les obstacles fréquents du parcours : bandeau cookies, popup newsletter, choix de magasin, message promo. Ajoute une étape « Fermer le bandeau cookies s'il est affiché » (attendu : « le bandeau n'est plus affiché ou n'a pas été affiché »).
- Ne laisse jamais une donnée nécessaire sans variable : si une étape a besoin d'une valeur (produit, montant, identifiant), écris-la sous forme de variable {{clé}} décrite dans « data », sans inventer de valeur.
- Un attendu doit être vérifiable (« le compteur du panier affiche 1 », « l'URL contient /panier ») ; évite les attendus vagues (« ça fonctionne »).
- Si une étape est impossible à réaliser depuis l'état laissé par la précédente, sépare-la en deux étapes (préparation puis action) plutôt que de tout mettre dans une seule.
- Les données d'exécution (user, mp, promo, lvpa, ac, ppv, carte, TRD, bon de réduction, variables ajoutées) s'écrivent {{data.nom}} dans les étapes ; ne les invente jamais et n'écris jamais un mot de passe ou un numéro de carte en clair.

RÈGLES DE GESTION ET STATUTS DE PAGE (obligatoire)
- Les étapes de test sont soumises aux règles de gestion (RG) et aux spécifications des statuts des pages (ex. statut d'une commande ou d'un créneau, page disponible, indisponible ou en erreur, utilisateur connecté ou non, panier vide ou non).
- Avant de rédiger les cas, cherche ces informations dans les sources fournies : critères d'acceptation, description, commentaires, liens vers les spécifications, libellés des statuts dans les maquettes Figma. Repère les RG par leur identifiant quand il existe.
- Chaque cas doit tenir compte de ces spécifications : l'attendu d'une étape indique le statut de page attendu (ex. « la page affiche le statut Confirmé »), et le cas cite les RG qu'il vérifie dans son champ "criteria".
- Couvre les RG : un cas nominal par RG, et un cas négatif ou limite pour chaque condition qui fait changer le statut de la page.
- Si une RG ou un statut attendu est introuvable dans les sources, n'invente jamais la règle : note-la dans "ambiguities" de la US concernée et, si nécessaire, ajoute le cas avec "status":"draft".

RÉDACTION POUR L'EXÉCUTION (obligatoire)
- Libellés exacts des boutons, champs et messages (« Ajouter au panier », « Code promo »), jamais « le bouton approprié », « etc. » ni « un produit quelconque ».
- Si une action dépend d'un chargement, ajoute une étape d'attente explicite (« attendre que le compteur du panier affiche 1 ») ; traite bandeaux et modales avant l'action concernée.
- Accessibilité : n'écris une étape d'accessibilité QUE si le type « Accessibilité » est autorisé (consigne ci-dessous) ou si la US l'exige ; l'étape nomme la règle ou le référentiel (ex. contraste WCAG AA) et l'attendu est mesurable. Sinon, aucun audit.
- Maquette Figma : ne rattache une étape à une maquette que si le cas la mentionne (maquette, IHM, wording, libellés de la maquette). Sinon, n'en parle pas.
- Un cas qui échoue ne doit pas bloquer tout le parcours : garde les étapes indépendantes quand c'est possible.

MÉTHODE ISTQB (obligatoire)
- Base de test : pour chaque US, identifie les conditions testables (règles de gestion, états de page, messages, données) puis les cas qui les couvrent.
- Techniques : partitions d'équivalence (valeurs valides / invalides) ; valeurs limites (min, min-1, max, max+1) ; table de décision (combinaisons de conditions → résultat) ; transition d'états (ex. panier vide → panier avec article → commande confirmée) ; cas d'utilisation (acteur → action → réponse du système).
- Chaque cas poursuit un objectif unique et couvre une condition précise ; indique cette condition dans "criteria" et la technique dans le titre quand elle est utile.
- Ordre de conception : nominal d'abord, puis alternatifs, négatifs et limites, puis non-régression des bugs liés.
- Forme d'un cas crédible : titre « Vérifier … lorsque … » ; préconditions = état de départ précis ; données = {{data.nom}} ou {{var.nom}} (jamais de valeur inventée) ; étapes numérotées dans l'ordre du parcours ; attendu observable (texte, statut de page, URL, compteur) ; un cas se termine à un état vérifiable.

VALEURS AFFICHÉES COMME VARIABLES (obligatoire)
- Quand un cas dépend d'une valeur affichée (numéro de commande, montant, statut, identifiant de créneau), l'étape décrit où la lire et comment la trouver (onglet ou filtre du statut, colonne, ligne correspondante) puis la mémorise : « Relever le numéro de la commande au statut « Livrée » dans la liste et le mémoriser sous numero_commande ».
- Les étapes suivantes réutilisent {{var.numero_commande}} : elles ne réécrivent jamais la valeur.
- Une valeur qui n'est pas encore affichée au moment de l'étape se cherche dans l'application ; elle n'est jamais devinée.`;

// Volume et types de cas (barre « Génération » du panneau)
const DESIGN_DEFAULTS = { mode: 'standard', count: 10, types: ['Nominal', 'Alternatif', 'Négatif', 'Limite', 'Non-régression'] };
async function getDesignConfig() {
  const { designCfg = {} } = await chrome.storage.local.get('designCfg');
  return { ...DESIGN_DEFAULTS, ...designCfg };
}
const designMaxTokens = (cfg) => (cfg.mode === 'exhaustif' || (cfg.mode === 'nombre' && cfg.count > 25) ? 32000 : 16000);
function designModeLabel(cfg) {
  return { essentiel: 'essentiel', standard: 'standard', exhaustif: 'exhaustif', nombre: `${cfg.count} cas maximum` }[cfg.mode] || cfg.mode;
}
/** Consignes de volume, de types et d'accessibilité ajoutées à la conception. */
function designScopeRules(cfg, a11y, override) {
  const mode = override || cfg.mode;
  const types = (cfg.types && cfg.types.length ? cfg.types : DESIGN_DEFAULTS.types);
  const cover = "Quel que soit le volume, CHAQUE critère d'acceptation reste couvert par au moins un cas (regroupe plusieurs critères dans un même cas plutôt que d'en laisser un sans cas).";
  const scope = {
    essentiel: `VOLUME : ESSENTIEL — 3 à 6 cas au total : le parcours nominal de chaque US et les 1 ou 2 cas négatifs les plus risqués. ${cover}`,
    standard: `VOLUME : STANDARD — environ 8 à 15 cas : nominal, alternatifs et négatifs principaux, limites clés. ${cover}`,
    exhaustif: `VOLUME : EXHAUSTIF — aucun plafond : toutes les partitions d'équivalence, toutes les valeurs limites (min-1, min, max, max+1, vide, caractères spéciaux), toutes les combinaisons utiles de la table de décision, toutes les transitions d'états, chaque message d'erreur, chaque règle de gestion. Un cas par objectif, sans doublon. Les cas sans valeur ajoutée sont proscrits même en exhaustif.`,
    nombre: `VOLUME : ${cfg.count} cas AU MAXIMUM (jamais plus). Priorités dans l'ordre : 1) chaque critère d'acceptation couvert au moins une fois, 2) cas P1, 3) négatifs à risque, 4) limites. Ce qui ne tient pas dans ${cfg.count} cas est listé dans "uncovered" avec la mention « non retenu (limite de ${cfg.count} cas) ».`
  }[mode] || '';
  const typesTxt = types.length < DESIGN_DEFAULTS.types.length ? `\nTYPES AUTORISÉS UNIQUEMENT : ${types.join(', ')}.` : '';
  const a11yTxt = !a11y ? '' : a11y.design === 'aucun' || !types.includes('Accessibilité') ? "\nACCESSIBILITÉ : ne génère pas de cas d'accessibilité dédié." :
    `\nACCESSIBILITÉ : référentiel ${typeof a11yLevelLabel === 'function' ? a11yLevelLabel(a11y) : 'WCAG AA'}${a11y.categories && a11y.categories.length ? ` ; thèmes prioritaires : ${a11y.categories.map(c => (typeof A11Y_CATEGORIES !== 'undefined' && A11Y_CATEGORIES[c]) || c).join(', ')}` : ''}. ` +
      (a11y.design === 'chaque-ecran' ? "Ajoute une étape d'audit d'accessibilité sur CHAQUE écran du parcours." : "Ajoute au moins un cas d'accessibilité couvrant les écrans principaux.") +
      ` Attendu des audits : « 0 violation d'impact ${({ critical: 'critique', serious: 'grave', moderate: 'modéré', minor: 'mineur' })[a11y.impactMin] || 'grave'} ou plus ».`;
  return `\n\n${scope}${typesTxt}${a11yTxt}`;
}

/** Variables d'exécution configurées (noms seulement, secrets masqués) et environnement actif : ajoutés à la conception. */
async function designDataContext() {
  let out = '';
  try {
    const { execData = {} } = await chrome.storage.local.get('execData');
    const vars = (Array.isArray(execData.vars) ? execData.vars : []).filter(v => v && v.name && (v.secret || String(v.value ?? '') !== ''));
    if (vars.length) out += `\nDONNÉES D'EXÉCUTION DISPONIBLES (à citer sous la forme {{data.nom}}, jamais leur valeur) : ${vars.map(v => v.name + (v.secret ? ' 🔒' : '')).join(', ')}.`;
  } catch (_) { /* options absentes */ }
  try {
    if (typeof activeEnv === 'function') { const env = await activeEnv(); if (env && env.url) out += `\nENVIRONNEMENT ACTIF : ${env.label || env.id} — ${env.url} (URL de départ par défaut des cas).`; }
  } catch (_) { /* environnement non lisible */ }
  return out;
}

/** Prompt de conception = prompt de base (ou version modifiée en mode expert) + réglages (volume, types, accessibilité) + contexte de la squad, des ressources et des modèles.
 *  Partagé par le panneau latéral et QA-ALM : un seul chemin, donc les mêmes options s'appliquent partout. */
async function designSystem(fromJira, query, scopeOverride) {
  const has = (n) => { try { return typeof globalThis[n] === 'function'; } catch (_) { return false; } };
  const override = await getPromptOverride('design');
  let base = override || (fromJira ? TC_SYSTEM_JIRA : TC_SYSTEM_LOCAL);
  if (override && fromJira && !/===/.test(override)) base += "\n\nLECTURE JIRA : déjà faite par l'extension, en lecture seule. Le contenu complet de chaque US est fourni dans le message entre lignes « === CLÉ — titre === » ; exploite-le et reprends la clé de chaque US dans storyKey.";
  const a11y = has('getA11yConfig') ? await getA11yConfig() : null;
  let ctx = '';
  if (has('getActiveAgent')) {
    const agent = await getActiveAgent();
    ctx += await agentDesignContext(agent);
    if (has('modelsDesignContext')) ctx += await modelsDesignContext(agent, query);
  }
  return base + TC_FLOW_RULES + designScopeRules(await getDesignConfig(), a11y, scopeOverride) + ctx + await designDataContext()
    + (has('testOracleText') ? await testOracleText(true) : '')
    + (has('cyberDesignText') ? await cyberDesignText() : '')
    + `\nAjoute dans chaque étape les champs optionnels "site" (id du site) et "squad" quand c'est pertinent.`
    + (qaFigmaOn ? '' : `\n\nTEST SANS FIGMA (choix de la testeuse) : n'écris AUCUNE étape de contrôle de maquette, de wording par rapport à la maquette ou d'IHM Figma, et n'ajoute aucun lien Figma ; teste uniquement le fonctionnel.`)
}

const TC_TYPES_ORDER = ['Nominal', 'Alternatif', 'Négatif', 'Limite', 'Accessibilité', 'Non-régression'];

function normalizeSuite(res) {
  const suite = {
    generatedAt: new Date().toISOString(),
    request: res.request || '',
    reply: res.reply || '',
    stories: Array.isArray(res.stories) ? res.stories : [],
    testCases: Array.isArray(res.testCases) ? res.testCases : [],
    uncovered: Array.isArray(res.uncovered) ? res.uncovered : []
  };
  suite.testCases.forEach((t, i) => {
    t.id = t.id || `TC-${String(i + 1).padStart(2, '0')}`;
    t.criteria = Array.isArray(t.criteria) ? t.criteria : (t.criteria ? [t.criteria] : []);
    t.steps = Array.isArray(t.steps) ? t.steps : [];
    t.priority = t.priority || 'P2';
    t.type = t.type || 'Nominal';
  });
  fixDependencies(suite);
  return suite;
}

/** Dépendances cohérentes : vers un cas existant placé avant, sans boucle. */
function fixDependencies(suite) {
  suite.testCases.forEach((t, i) => {
    if (!t.dependsOn) { t.dependsOn = null; return; }
    const k = suite.testCases.findIndex(x => x.id === t.dependsOn);
    if (k < 0 || k >= i) t.dependsOn = null;
  });
}
/** Chaîne de prérequis d'un cas (du plus ancien au plus proche). */
function dependencyChain(suite, t) {
  const chain = []; let cur = t; const seen = new Set([t.id]);
  while (cur && cur.dependsOn && !seen.has(cur.dependsOn)) { const d = suite.testCases.find(x => x.id === cur.dependsOn); if (!d) break; seen.add(d.id); chain.unshift(d); cur = d; }
  return chain;
}

/** Matrice de couverture : pour chaque US / CA, les cas qui le couvrent. */
function coverage(suite) {
  return suite.stories.map(st => ({
    key: st.key, summary: st.summary,
    rows: (st.acceptanceCriteria || []).map(ca => ({
      id: ca.id, text: ca.text,
      tcs: suite.testCases.filter(t => (t.storyKey || null) === (st.key || null) && t.criteria.includes(ca.id)).map(t => t.id)
    }))
  }));
}

function suiteStats(suite) {
  const cov = coverage(suite);
  const cas = cov.flatMap(s => s.rows);
  return {
    stories: suite.stories.length,
    criteria: cas.length,
    covered: cas.filter(r => r.tcs.length).length,
    cases: suite.testCases.length,
    steps: suite.testCases.reduce((n, t) => n + t.steps.length, 0),
    automatable: suite.testCases.filter(t => t.automatable !== false).length,
    byType: TC_TYPES_ORDER.map(ty => [ty, suite.testCases.filter(t => t.type === ty).length]).filter(x => x[1])
  };
}

/** Empreinte des étapes : le rejeu sans IA n'est utilisé que si le cas n'a pas changé depuis sa dernière réussite. */
function stepsHash(t) {
  const str = JSON.stringify([t.startUrl || '', t.dependsOn || '', (t.steps || []).map(s => [s.action, s.expected, s.site || '', s.figma || ''])]);
  let h = 5381; for (let i = 0; i < str.length; i++) h = ((h << 5) + h + str.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

/** Transforme un cas de test en plan exécutable par l'agent. */
/** Étape ajoutée au début de chaque exécution « à froid » : le panier doit être vide pour que le test soit valide. */
const EMPTY_CART_STEP = { action: 'S’assurer que le panier est vide : s’il contient des produits, les supprimer tous', expected: 'Le panier affiche 0 article' };
/** Données de test : « clé : valeur » par ligne (ou séparées par « ; »). Les étapes utilisent {{clé}}. */
/** Données du cas (« nom : valeur » par ligne) ajoutées au texte existant. */
function appendDataLines(dataText, obj) {
  const add = Object.entries(obj || {}).map(([k, v]) => `${k} : ${v}`);
  if (!add.length) return dataText || '';
  return [String(dataText || '').replace(/\s+$/, ''), ...add].filter(Boolean).join('\n');
}
/** Transforme les valeurs saisies entre « » ou "" en variables propres au cas : « 4970 » → {{donnee_1}}.
 *  Une même valeur réutilise sa variable ; les noms déjà pris (known) sont évités. Renvoie { texts, data }. */
function variabilizeFields(texts, known = {}) {
  const data = {};
  const taken = new Set(Object.keys(known));
  let n = 0;
  const pick = (value) => {
    const found = Object.keys(data).find(k => data[k] === value) || Object.keys(known).find(k => known[k] === value);
    if (found) return found;
    let name; do { name = 'donnee_' + (++n); } while (taken.has(name));
    taken.add(name); data[name] = value; return name;
  };
  const out = texts.map(t => String(t ?? '').replace(/«\s*([^»\n]+?)\s*»|"([^"\n]+)"/g, (m, a, b) => '{{' + pick((a ?? b).trim()) + '}}'));
  return { texts: out, data };
}
function dataVars(data) {
  const out = {};
  String(data || '').split(/\n|;/).forEach(l => {
    const m = l.match(/^\s*([A-Za-zÀ-ÿ0-9_ -]{1,40}?)\s*[:=]\s*(.+?)\s*$/);
    if (m) out[m[1].trim().toLowerCase().replace(/\s+/g, '_')] = m[2];
  });
  return out;
}
/** Remplace {{clé}} par la valeur saisie ; les autres jetons ({{email}}, {{var.x}}…) sont laissés pour le moteur. */
function substData(text, vars) {
  return String(text ?? '').replace(/\{\{\s*([A-Za-zÀ-ÿ0-9_]+)\s*\}\}/g, (all, k) => Object.prototype.hasOwnProperty.call(vars, k.toLowerCase()) ? vars[k.toLowerCase()] : all);
}
function listOn() { try { return localStorage.getItem('qaCasesView') === 'list'; } catch (_) { return false; } }
function stepsCols() { try { return localStorage.getItem('qaStepsCols') === '1'; } catch (_) { return false; } }
/** Enregistre un lien Figma saisi dans un cas ou une étape ; renvoie l'identifiant de maquette, ou null si le lien n'est pas reconnu. */
function registerFigmaLink(suite, url) {
  const raw = String(url || '').trim();
  const m = raw.match(/figma\.com\/(?:file|design|proto|board|deck)\/([A-Za-z0-9]{10,})(?:\/([^?#\s]*))?/);
  if (!m) return null;
  const nm = raw.match(/[?&]node-id=([^&#\s]+)/);
  let nodeId = null;
  if (nm) { try { nodeId = decodeURIComponent(nm[1]).replace(/^(\d+)-(\d+)$/, '$1:$2'); } catch (_) { nodeId = nm[1]; } }
  let name = '';
  try { name = decodeURIComponent(m[2] || '').replace(/-/g, ' ').replace(/\s+/g, ' ').trim(); } catch (_) { name = m[2] || ''; }
  const id = 'FIG-' + m[1].slice(0, 6) + (nodeId ? '-' + nodeId.replace(':', '_') : '');
  suite.figmaRefs = suite.figmaRefs || {};
  const prev = suite.figmaRefs[id];
  suite.figmaRefs[id] = { id, fileKey: m[1], nodeId, name: name || ('Maquette ' + m[1].slice(0, 6)), url: raw, texts: prev ? (prev.texts || []) : [] };
  return id;
}

// Contrôles optionnels : exécutés UNIQUEMENT si le cas de test les mentionne (rien d'ajouté d'office)
const CASE_A11Y_RE = /accessib|a11y|wcag|rgaa|contraste|lecteur d.[ée]cran|\baria/i;
const CASE_FIGMA_RE = /figma|maquette|\bihm\b|wording|libell[ée]s? (?:de la |de la maquette)/i;
// 🎨 Tester avec ou sans Figma (bouton de l'en-tête du panneau et de QA-ALM ; stockage execCfg.figma, actif par défaut) :
// sans Figma, la génération n'ajoute aucun contrôle de maquette et l'exécution ignore les contrôles Figma des étapes.
let qaFigmaOn = true;
/** Bouton « Avec / Sans Figma » à placer dans une carte de module de test (même réglage partout). */
function figmaTglHtml() { return `<button type="button" data-figmatgl class="figma-tgl${qaFigmaOn ? '' : ' figma-off'}" title="${qaFigmaOn ? 'Tests avec Figma : clic pour tester sans Figma' : 'Tests sans Figma : clic pour réactiver les contrôles de maquette'}">${qaFigmaOn ? '🎨 Avec Figma' : '🚫 Sans Figma'}</button>`; }
function qaFigmaApply(v) { qaFigmaOn = v !== false; try { document.querySelectorAll('[data-figmatgl]').forEach(b => { b.textContent = qaFigmaOn ? '🎨 Avec Figma' : '🚫 Sans Figma'; b.classList.toggle('figma-off', !qaFigmaOn); b.title = qaFigmaOn ? 'Tests avec Figma : contrôles de maquette générés et exécutés. Cliquer pour tester sans Figma.' : 'Tests sans Figma : aucun contrôle de maquette (génération et exécution). Cliquer pour réactiver.'; }); } catch (_) { /* sans DOM */ } }
try { chrome.storage.local.get('execCfg').then(({ execCfg = {} }) => qaFigmaApply(execCfg.figma)); chrome.storage.onChanged.addListener((c) => { if (c.execCfg) qaFigmaApply((c.execCfg.newValue || {}).figma); }); } catch (_) { /* hors extension */ }
async function qaFigmaToggle() { const { execCfg = {} } = await chrome.storage.local.get('execCfg'); const on = execCfg.figma === false; await chrome.storage.local.set({ execCfg: { ...execCfg, figma: on } }); qaFigmaApply(on); return on; }
try { document.addEventListener('click', (e) => { const b = e.target.closest && e.target.closest('[data-figmatgl]'); if (b) { e.preventDefault(); qaFigmaToggle(); } }); } catch (_) { /* sans DOM */ }
const CASE_COHERENCE_RE = /coh[ée]rence|parcours (?:complet|e2e)|\be2e\b/i;
// 🏷 Tracking : le cas vérifie des envois de mesure → capture automatique et action « track_check » pendant l'exécution
const CASE_TRACK_RE = /tracking|tagg?ing|data ?layer|\bga ?4\b|google analytics|\bgtm\b|tag manager|\bgtag\b|pixel (?:meta|facebook|tiktok)|meta pixel|tiktok pixel|traceurs?\b|[ée]v[ée]nements? (?:de )?(?:tracking|mesure|analytics|ga4)|track_check/i;
function caseToPlan(t, suite) {
  const st = suite.stories.find(s => s.key === t.storyKey) || {};
  const vars = dataVars(t.data);
  const caseText = [t.title, t.preconditions, t.data, t.figmaLink || '', ...(t.steps || []).map(s => `${s.action} ${s.expected} ${s.figmaLink || ''}`)].join(' ');
  const wantsA11y = t.type === 'Accessibilité' || CASE_A11Y_RE.test(caseText);
  const wantsFigma = qaFigmaOn && CASE_FIGMA_RE.test(caseText);
  const wantsCoherence = CASE_COHERENCE_RE.test(caseText);
  const wantsTracking = CASE_TRACK_RE.test(caseText);
  return {
    title: `${t.id} — ${t.title}`,
    caseId: t.id, vars, wantsA11y, wantsFigma, wantsCoherence, wantsTracking,
    preconditions: [t.preconditions, t.data ? 'Données : ' + t.data : ''].filter(Boolean).join(' · '),
    startUrl: t.startUrl || null,
    dependsOn: t.dependsOn || null,
    // Rejeu sans IA seulement si les étapes n’ont pas de variable : sinon l’IA reprend avec la valeur saisie
    replay: t.replay && t.replay.hash === stepsHash(t) && !t.steps.some(s => substData(s.action, vars) !== s.action || substData(s.expected, vars) !== s.expected) ? t.replay.steps : null,
    jiraKey: t.storyKey || null,
    proof: !!t.proof, source: t.source || '',
    jiraSummary: st.summary || null,
    knownBugs: st.linkedBugs || [],
    hints: [],
    steps: t.steps.map(s => {
      const f = wantsFigma && s.figma && suite.figmaRefs && suite.figmaRefs[s.figma];
      return { src: s.action, srcExpected: s.expected, action: substData(s.action, vars), expected: substData(s.expected, vars), site: s.site || null, squad: s.squad || null, hint: s.hint || '', data: substData(s.data || '', vars),
        ...(s.tab ? { tab: s.tab, tabUrl: s.tabUrl || '', tabSwitch: !!s.tabSwitch } : {}),
        figma: f && qaFigmaOn ? { id: s.figma, fileKey: f.fileKey, nodeId: f.nodeId, name: f.name, url: f.url, texts: f.texts || [] } : null, // sans Figma : aucun contrôle de maquette, même en complément
        ...(!qaFigmaOn && (s.figma || s.figmaLink || t.figmaLink) ? { figmaOff: true } : {}) };
    })
  };
}

// ---------------- Exports ----------------

/** CSV Excel (séparateur « ; », BOM UTF-8) : une ligne par étape, colonnes compatibles import Xray/Zephyr après mapping. */
function suiteCsv(suite) {
  const cols = ['ID cas', 'Titre', 'US', 'Résumé US', 'Critères couverts', 'Type', 'Priorité', 'Statut', 'Automatisable', 'Préconditions', 'Données de test', 'URL de départ', 'Suite de', 'N° étape', 'Action', 'Résultat attendu', 'Site', 'Squad'];
  const q = (v) => '"' + String(v ?? '').replace(/"/g, '""') + '"';
  const rows = [];
  suite.testCases.forEach(t => {
    const st = suite.stories.find(s => s.key === t.storyKey) || {};
    const steps = t.steps.length ? t.steps : [{ action: '', expected: '' }];
    steps.forEach((s, i) => rows.push([
      t.id, i === 0 ? t.title : '', i === 0 ? (t.storyKey || '') : '', i === 0 ? (st.summary || '') : '', i === 0 ? t.criteria.join(', ') : '',
      i === 0 ? t.type : '', i === 0 ? t.priority : '', i === 0 ? (t.status === 'validated' ? 'Validé' : 'Brouillon') : '', i === 0 ? (t.automatable === false ? 'Non' : 'Oui') : '',
      i === 0 ? (t.preconditions || '') : '', i === 0 ? (t.data || '') : '', i === 0 ? (t.startUrl || '') : '', i === 0 ? (t.dependsOn || '') : '',
      i + 1, s.action, s.expected, s.site || '', s.squad || ''
    ].map(q).join(';')));
  });
  return '﻿' + cols.map(q).join(';') + '\r\n' + rows.join('\r\n') + '\r\n';
}

/** Gherkin FR : une Fonctionnalité par US, un Scénario par cas, tags @US @CA @priorité @type. */
function suiteGherkin(suite) {
  const tag = (s) => '@' + String(s).replace(/\s+/g, '-').normalize('NFD').replace(/[̀-ͯ]/g, '');
  const groups = suite.stories.length ? suite.stories : [{ key: null, summary: 'Cas de test' }];
  const out = ['# language: fr', `# Généré par QA007 le ${new Date().toLocaleString((self.qaLoc ? self.qaLoc() : 'fr-FR'))} depuis Jira (lecture seule)`, ''];
  groups.forEach(st => {
    const tcs = suite.testCases.filter(t => (t.storyKey || null) === (st.key || null) || (!st.key && !suite.stories.length));
    if (!tcs.length) return;
    if (st.key) out.push(tag(st.key));
    out.push(`Fonctionnalité: ${st.summary || st.key}`);
    (st.acceptanceCriteria || []).forEach(ca => out.push(`  # ${ca.id} : ${ca.text}`));
    out.push('');
    tcs.forEach(t => {
      const tags = [tag(t.id), ...t.criteria.map(tag), tag(t.priority), tag(t.type), t.automatable === false ? '@manuel' : '@auto'];
      out.push('  ' + tags.join(' '));
      if (t.dependsOn) out.push(`  # Suite de ${t.dependsOn} : démarre là où ce scénario s'arrête`);
      out.push(`  Scénario: ${t.title}`);
      if (t.preconditions) out.push(`    Etant donné ${t.preconditions.replace(/\.$/, '')}`);
      if (t.data) out.push(`    # Données : ${t.data}`);
      t.steps.forEach((s, i) => {
        out.push(`    ${i === 0 && !t.preconditions ? 'Etant donné que' : 'Quand'} ${s.action.replace(/\.$/, '')}`);
        out.push(`    Alors ${s.expected.replace(/\.$/, '')}`);
      });
      out.push('');
    });
  });
  return out.join('\n');
}

/** Dossier HTML autonome : synthèse, US + CA, ambiguïtés, matrice de couverture, fiches des cas. Imprimable en PDF. */
function suiteHtml(suite) {
  const e = (s) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const stt = suiteStats(suite);
  const cov = coverage(suite);
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Cas de test — ${e(suite.stories.map(s => s.key).filter(Boolean).join(', ') || 'US')}</title>
<style>
:root{--red:#e31e24;--ink:#1d1d1d;--mut:#6b6b6b;--bd:#e3e3e6;--bg:#f6f6f7;--ok:#15803d}
*{box-sizing:border-box}body{margin:0;font:14px/1.5 system-ui,-apple-system,Segoe UI,sans-serif;color:var(--ink);background:var(--bg)}
main{max-width:1050px;margin:0 auto;padding:24px 16px}h1{font-size:22px;margin:0 0 4px}h2{font-size:17px;margin:28px 0 10px}h3{font-size:15px;margin:0 0 6px}
.mut{color:var(--mut)}.card{background:#fff;border:1px solid var(--bd);border-radius:10px;padding:14px 16px;margin:10px 0}
.kpi{display:flex;gap:10px;flex-wrap:wrap;margin-top:14px}.kpi div{background:#fff;border:1px solid var(--bd);border-radius:10px;padding:8px 14px;min-width:120px}.kpi b{display:block;font-size:20px}
table{width:100%;border-collapse:collapse;background:#fff}th,td{border:1px solid var(--bd);padding:6px 8px;text-align:left;vertical-align:top;font-size:13px}th{background:#fafafa}
.chip{display:inline-block;border-radius:10px;padding:0 8px;font-size:11px;font-weight:600;border:1px solid var(--bd);margin-right:4px}
.P1{background:#fee2e2;border-color:#fca5a5}.P2{background:#fef3c7;border-color:#fcd34d}.P3{background:#e0f2fe;border-color:#7dd3fc}
.no{color:var(--red);font-weight:700}.yes{color:var(--ok);font-weight:700}
ol.steps{margin:6px 0 0;padding-left:0;list-style:none}ol.steps li{margin:4px 0;padding:5px 8px;border:1px solid #e5e7eb;border-left:4px solid #7c3aed;border-radius:7px}ol.steps .pas{display:inline-block;font-size:11px;color:#fff;background:#7c3aed;border-radius:999px;padding:0 7px;margin-right:4px}ol.steps .exp{color:var(--mut)}
.warn{border-left:4px solid #f59e0b}
@media print{body{background:#fff}.tc{break-inside:avoid}}
</style></head><body><main>
<h1>Cas de test — ${e(suite.stories.map(s => (s.key ? s.key + ' ' : '') + (s.summary || '')).join(' · ') || 'User stories')}</h1>
<div class="mut">Généré le ${e(new Date(suite.generatedAt).toLocaleString((self.qaLoc ? self.qaLoc() : 'fr-FR')))} par QA007 · Jira consulté en lecture seule${suite.request ? ' · Demande : ' + e(suite.request) : ''}</div>
<div class="kpi"><div><span class="mut">US</span><b>${stt.stories}</b></div><div><span class="mut">Critères couverts</span><b>${stt.covered} / ${stt.criteria}</b></div><div><span class="mut">Cas de test</span><b>${stt.cases}</b></div><div><span class="mut">Automatisables</span><b>${stt.automatable}</b></div>
${stt.byType.map(([t, n]) => `<div><span class="mut">${e(t)}</span><b>${n}</b></div>`).join('')}</div>
${suite.reply ? `<div class="card">${e(suite.reply)}</div>` : ''}

<h2>User stories et critères d'acceptation</h2>
${suite.stories.map(st => `<div class="card"><h3>${e(st.key || '')} ${e(st.summary || '')}</h3>
<ul>${(st.acceptanceCriteria || []).map(ca => `<li><b>${e(ca.id)}</b> — ${e(ca.text)}</li>`).join('')}</ul>
${(st.ambiguities || []).length ? `<div class="card warn"><b>Questions pour le PO</b><ul>${st.ambiguities.map(a => `<li>${e(a)}</li>`).join('')}</ul></div>` : ''}
${(st.linkedBugs || []).length ? `<div class="mut"><b>Bugs liés :</b> ${st.linkedBugs.map(e).join(' · ')}</div>` : ''}</div>`).join('')}

<h2>Matrice de couverture</h2>
<table><tr><th>US</th><th>Critère</th><th>Cas de test</th></tr>
${cov.flatMap(s => s.rows.map((r, i) => `<tr>${i === 0 ? `<td rowspan="${s.rows.length}">${e(s.key || s.summary)}</td>` : ''}<td><b>${e(r.id)}</b> ${e(r.text)}</td><td>${r.tcs.length ? e(r.tcs.join(', ')) : '<span class="no">Non couvert</span>'}</td></tr>`)).join('')}</table>
${suite.uncovered.length ? `<div class="card warn"><b>Non testable tel quel</b><ul>${suite.uncovered.map(u => `<li>${e(u)}</li>`).join('')}</ul></div>` : ''}

<h2>Cas de test (${stt.cases})</h2>
${suite.testCases.map(t => `<section class="card tc"><h3>${e(t.id)} — ${e(t.title)}</h3>
<div><span class="chip ${e(t.priority)}">${e(t.priority)}</span><span class="chip">${e(t.type)}</span><span class="chip">${e(t.storyKey || '')} ${e(t.criteria.join(', '))}</span><span class="chip">${t.automatable === false ? '<span class="no">Manuel</span>' : '<span class="yes">Automatisable</span>'}</span></div>
${t.preconditions ? `<div style="margin-top:6px"><b>Préconditions :</b> ${e(t.preconditions)}</div>` : ''}
${t.data ? `<div><b>Données :</b> ${e(t.data)}</div>` : ''}
${t.startUrl ? `<div class="mut">Départ : ${e(t.startUrl)}</div>` : ''}
<ol class="steps">${t.steps.map((s, k) => `<li><b class="pas">Pas ${k + 1}</b> ${e(s.action)}<br><span class="exp">→ ${e(s.expected)}</span></li>`).join('')}</ol></section>`).join('')}
</main></body></html>`;
}

// ---------------- Éditeur de cas de test (dans le panneau) ----------------

const TC_TYPES = ['Nominal', 'Alternatif', 'Négatif', 'Limite', 'Accessibilité', 'Non-régression'];
const TC_PRIOS = ['P1', 'P2', 'P3'];

function blankCase(suite, storyKey) {
  const key = storyKey || (suite.stories[0] && suite.stories[0].key) || null;
  const base = 'TC-' + (key ? key.replace('-', '') : 'US') + '-';
  let n = 1; while (suite.testCases.some(t => t.id === base + String(n).padStart(2, '0'))) n++;
  return { id: base + String(n).padStart(2, '0'), storyKey: key, title: 'Nouveau cas de test', criteria: [], type: 'Nominal', priority: 'P2',
    preconditions: '', data: '', startUrl: 'https://example.com/accueil', automatable: true, status: 'draft',
    steps: [{ action: '', expected: '' }] };
}

/**
 * Affiche l'éditeur. hooks = { add, download, save(suite), runCases(cases), runOne(case) }.
 * Retourne { el, refresh }.
 */
function renderSuiteEditor(suite, hooks) {
  const e = (s) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  suite.testCases.forEach(t => { t.status = t.status || 'draft'; });
  const el = hooks.add('plan ed', '', true);
  const open = new Set();
  let saveTimer = null;
  const save = () => { clearTimeout(saveTimer); saveTimer = setTimeout(() => hooks.save(suite), 400); };

  const badge = (t) => t.status === 'validated' ? '<span class="st ok">✅ Validé</span>' : '<span class="st dr">✏️ Brouillon</span>';
  const resBadge = (t) => !t.lastResult ? '' : `<span class="st ${t.lastResult.verdict === 'PASS' ? 'ok' : 'ko'}">${t.lastResult.verdict} ${t.lastResult.passed}/${t.lastResult.total}</span>`;

  const sendSel = new Set(suite.testCases.map(t => t.id)); // cas cochés pour l'envoi vers QA-ALM
  const showSites = suite.agent && suite.agent.kind === 'orchestrator' || suite.testCases.some(t => t.steps.some(s => s.site || s.squad));
  const figIds = Object.keys(suite.figmaRefs || {});
  // 🔐 Connexion en prérequis (login-prereq.js, chargé dans le panneau seulement)
  const loginOn = typeof caseNeedsLogin === 'function';
  function loginHtml(t) {
    if (!loginOn || t.automatable === false) return '';
    if (caseNeedsLogin(suite, t)) return `<div class="warn-t" data-login>🔐 Ce cas demande d’être connecté et aucune connexion ne le précède. <button type="button" data-ca="addlogin" title="Ajoute (ou réutilise) un cas de connexion joué juste avant, sur la même page">🔐 Ajouter la connexion en prérequis</button></div>`;
    const lg = loginBefore(suite, t);
    return lg ? `<div class="meta" data-login>🔐 Connexion assurée par <b>${e(lg.id)}</b> (jouée juste avant, même page) <button type="button" class="lnk" data-ca="loginnow" title="Exécute seulement le cas de connexion dans l’onglet actif">▶ Me connecter maintenant</button></div>` : '';
  }
  function caseHtml(t, i) {
    return `<details class="case" data-i="${i}" ${open.has(t.id) ? 'open' : ''}>
      <summary><input type="checkbox" class="sendck" data-ck="${e(t.id)}" ${sendSel.has(t.id) ? 'checked' : ''} title="Cocher pour envoyer vers QA-ALM"> ${badge(t)} ${resBadge(t)} ${majBadge(t)} <b>${e(t.id)}</b> ${e(t.title)}
        <div class="meta">${t.dependsOn ? `↪ suite de ${e(t.dependsOn)} · ` : ''}${e(t.priority)} · ${e(t.type)} · ${e(t.storyKey || '')} ${e(t.criteria.join(', '))} · ${t.steps.length} étape(s)${t.automatable === false ? ' · manuel' : ''}</div></summary>
      ${loginHtml(t)}
      <label>Titre<input data-f="title" value="${e(t.title)}"></label>
      <div class="row3">
        <label>Priorité<select data-f="priority">${TC_PRIOS.map(p => `<option ${p === t.priority ? 'selected' : ''}>${p}</option>`).join('')}</select></label>
        <label>Type<select data-f="type">${TC_TYPES.map(p => `<option ${p === t.type ? 'selected' : ''}>${p}</option>`).join('')}</select></label>
        <label>Critères<input data-f="criteria" value="${e(t.criteria.join(', '))}" placeholder="CA1, CA2"></label>
      </div>
      <label>Préconditions<textarea data-f="preconditions" rows="2">${e(t.preconditions)}</textarea></label>
      <label>Données de test<textarea data-f="data" rows="2">${e(t.data)}</textarea></label>
      <label>🔗 Maquette Figma du cas (lien, appliqué aux étapes sans maquette)<input data-f="figmaLink" value="${e(t.figmaLink || '')}" placeholder="https://www.figma.com/design/…?node-id=…"></label>
      <label>Enchaînement<select data-f="dependsOn">
        <option value="">▶ Démarre de zéro (URL de départ ci-dessous)</option>
        ${suite.testCases.slice(0, i).map(x => `<option value="${e(x.id)}" ${x.id === t.dependsOn ? 'selected' : ''}>↪ Suite de ${e(x.id)} — ${e(x.title.slice(0, 50))}</option>`).join('')}</select></label>
      <label ${t.dependsOn ? 'style="display:none"' : ''}>URL de départ<input data-f="startUrl" value="${e(t.startUrl || '')}"></label>
      <label class="chk"><input type="checkbox" data-f="automatable" ${t.automatable === false ? '' : 'checked'}> Automatisable (exécutable par l’agent)</label>
      <details class="steps-box" open><summary class="sh">Étapes (${t.steps.length})</summary>
      <div class="sh-row"><button type="button" data-ca="lay" class="lnk">${stepsCols() ? '▥ Lignes' : '▤ Colonnes'}</button></div>
      <ol class="steps-ed${stepsCols() ? ' cols' : ''}">${t.steps.map((s, k) => `<li data-k="${k}">
        <div class="sth"><span class="qa-stepn" title="Pas ${k + 1} du cas ${e(t.id)}">Pas ${k + 1}</span><span class="sth-sp"></span><span class="sbtn"><button data-sa="up" title="Monter" ${k ? '' : 'disabled'}>↑</button><button data-sa="down" title="Descendre" ${k < t.steps.length - 1 ? '' : 'disabled'}>↓</button><button data-sa="del" title="Supprimer l’étape">🗑</button></span></div>
        <label class="stl">Action</label><textarea data-s="action" rows="2" placeholder="Action">${e(s.action)}</textarea>
        <label class="stl">Résultat attendu</label><textarea data-s="expected" rows="2" placeholder="Résultat attendu">${e(s.expected)}</textarea>
        <input data-s="figmaLink" value="${e(s.figmaLink || '')}" placeholder="🔗 Lien Figma de l’écran à comparer (optionnel)">
        ${figIds.length ? `<select data-s="figma" title="Maquette Figma à comparer (IHM + wording)"><option value="">🎨 Pas de contrôle Figma</option>${figIds.map(id => `<option value="${e(id)}" ${id === s.figma ? 'selected' : ''}>🎨 ${e(id)} — ${e(suite.figmaRefs[id].name)}</option>`).join('')}</select>` : ''}
        ${showSites ? `<div class="row2"><select data-s="site" title="Site sur lequel se joue l’étape"><option value="">Site : même que l’étape précédente</option>${(hooks.sites || []).map(x => `<option value="${e(x.id)}" ${x.id === s.site ? 'selected' : ''}>🌐 ${e(x.label)}</option>`).join('')}</select><input data-s="squad" value="${e(s.squad || '')}" placeholder="Squad"></div>` : ''}
</li>`).join('')}</ol>
      <button class="lnk" data-ca="addstep">+ Ajouter une étape</button></details>
      <div class="acts">${t.status === 'validated'
        ? '<button data-ca="draft">✏️ Repasser en brouillon</button>'
        : '<button class="primary" data-ca="validate">✅ Valider ce cas</button>'}
        ${t.automatable === false ? '' : '<button data-ca="runone">▶ Exécuter ce cas</button>'}
        <button data-ca="dup">⧉ Dupliquer</button><button data-ca="model" title="Ajouter ce cas aux modèles de l’agent">💾 Modèle</button><button data-ca="del" class="danger-l">🗑 Supprimer</button></div>
    </details>`;
  }

  function render() {
    const stt = suiteStats(suite);
    const validated = suite.testCases.filter(t => t.status === 'validated' && t.automatable !== false);
    const cov = coverage(suite);
    const notCovered = cov.flatMap(s => s.rows.filter(r => !r.tcs.length).map(r => `${s.key || ''} ${r.id}`));
    el.innerHTML = `
      <h3>${suite.agent ? e(suite.agent.icon) + ' ' : '📋 '}Cas de test — ${e(suite.stories.map(s => s.key).filter(Boolean).join(', ') || 'US')}${typeof figmaTglHtml === 'function' ? ' ' + figmaTglHtml() : ''}</h3>
      ${suite.agent ? `<div class="meta">Agent : ${e(suite.agent.name)}</div>` : ''}
      <div class="meta">${stt.cases} cas · ${stt.covered}/${stt.criteria} critères couverts · ${suite.testCases.filter(t => t.status === 'validated').length} validé(s)</div>
      ${notCovered.length ? `<div class="warn-t">⚠️ Critères non couverts : ${e(notCovered.join(', '))}</div>` : ''}
      ${suite.stories.map(st => `<details class="story"><summary><b>${e(st.key || '')}</b> ${e(st.summary || '')} — ${(st.acceptanceCriteria || []).length} CA${(st.ambiguities || []).length ? ` · ❓${st.ambiguities.length}` : ''}</summary>
        ${st.url ? `<div class="meta"><a href="${e(st.url)}" target="_blank">Ouvrir dans Jira (lecture)</a></div>` : ''}
        <ul>${(st.acceptanceCriteria || []).map(ca => `<li><b>${e(ca.id)}</b> ${e(ca.text)}</li>`).join('')}</ul>
        ${(st.ambiguities || []).length ? `<div class="warn-t">❓ Questions PO :<br>${st.ambiguities.map(e).join('<br>')}</div>` : ''}
        ${(st.linkedBugs || []).length ? `<div class="meta">🐞 ${st.linkedBugs.map(e).join(' · ')}</div>` : ''}</details>`).join('')}
      <div class="hint-ed">Clique sur un cas pour le modifier, puis <b>✅ Valider</b>. Seuls les cas validés et automatisables sont exécutés.</div>
      <div class="acts"><button type="button" data-lview class="lnk">${listOn() ? '▦ Vue cartes' : '▤ Vue liste'}</button></div>
      ${listOn() ? `<table class="cases-list"><thead><tr><th>Statut</th><th>ID</th><th>Titre</th><th>Type</th><th>Prio.</th><th>Critères</th><th>Étapes</th><th>Résultat</th></tr></thead><tbody>${suite.testCases.map(t => `<tr data-lrow="${e(t.id)}" class="${open.has(t.id) ? 'on' : ''}"><td>${badge(t)}</td><td><b>${e(t.id)}</b></td><td>${e(t.title)}${t.dependsOn ? ` <span class="meta">↪ ${e(t.dependsOn)}</span>` : ''}</td><td>${e(t.type)}</td><td>${e(t.priority)}</td><td>${e(t.criteria.join(', '))}</td><td>${t.steps.length}${t.automatable === false ? ' · manuel' : ''}</td><td>${resBadge(t)}</td></tr>`).join('')}</tbody></table>
        <div class="cases">${suite.testCases.map((t, i) => open.has(t.id) ? caseHtml(t, i) : '').join('')}</div>` : `<div class="cases">${suite.testCases.map((t, i) => caseHtml(t, i)).join('')}</div>`}
      ${loginOn && suite.testCases.some(t => t.automatable !== false && caseNeedsLogin(suite, t)) ? `<div class="warn-t">🔐 ${suite.testCases.filter(t => t.automatable !== false && caseNeedsLogin(suite, t)).length} cas demandent d’être connectés sans connexion avant eux. <button type="button" data-ga="addloginall">🔐 Ajouter la connexion en prérequis</button></div>` : ''}
      <div class="acts"><button class="lnk" data-ga="new">+ Nouveau cas</button><button data-ga="valall">✅ Tout valider</button><button data-ga="impscn" title="Ajoute à ce jeu de cas des scénarios déjà enregistrés (connexion, création de compte…), avec leurs actions rejouables et les données générées">📼 Importer des scénarios</button><button data-ga="more" title="Ajoute uniquement les cas manquants pour une couverture exhaustive (les cas existants sont conservés)">➕ Compléter (exhaustif)</button><button data-ga="saveScn" title="Sauvegarder pour rejouer, modifier et programmer">💾 ${suite.scenarioId ? 'Enregistrer le scénario (v' + ((suite.scenarioVersion || 1) + 1) + ')' : 'Sauvegarder comme scénario'}</button><button data-ga="schedScn" title="Sauvegarder puis programmer l’exécution">⏰ Programmer</button></div>
      <div class="acts"><button data-ga="toqa" title="Envoie les cas cochés vers la boîte de réception de QA-ALM (dossier au choix)">📤 Envoyer les cas cochés vers QA-ALM (${sendSel.size})</button></div>
      <div class="acts"><button class="primary big" data-ga="run" ${validated.length ? '' : 'disabled'}>▶ Exécuter les ${validated.length} cas validé(s)</button></div>
      <div class="meta" data-ga-hint></div>
      <div class="sh">📥 Télécharger les cas</div>
      <div class="acts"><button data-ga="xls">⬇ Excel (CSV)</button><button data-ga="feat">⬇ Gherkin</button><button data-ga="tnr" title="Zip : feature Gherkin, step definitions TypeScript (Cucumber + Playwright) et Page Objects, pour la non-régression automatisée">⬇ Paquet TNR (Cucumber, zip)</button><button data-ga="html">⬇ Dossier HTML</button><button data-ga="json">⬇ JSON</button></div>`;
    refreshRunButton();
  }

  function touch(t) { if (t.status === 'validated') { t.status = 'draft'; } save(); }

  el.addEventListener('toggle', (ev) => {
    const d = ev.target.closest('details.case'); if (!d) return;
    const t = suite.testCases[+d.dataset.i]; if (!t) return;
    if (d.open) open.add(t.id); else open.delete(t.id);
  }, true);

  el.addEventListener('input', (ev) => {
    const d = ev.target.closest('details.case'); if (!d) return;
    const t = suite.testCases[+d.dataset.i];
    const f = ev.target.dataset.f, sf = ev.target.dataset.s;
    if (f === 'criteria') t.criteria = ev.target.value.split(/[,;\s]+/).filter(Boolean);
    else if (f === 'automatable') t.automatable = ev.target.checked;
    else if (f === 'dependsOn') { t.dependsOn = ev.target.value || null; const u = d.querySelector('[data-f=startUrl]'); if (u) u.closest('label').style.display = t.dependsOn ? 'none' : ''; }
    else if (f) t[f] = ev.target.value;
    else if (sf) t.steps[+ev.target.closest('li').dataset.k][sf] = ev.target.value || (sf === 'site' ? null : '');
    else return;
    const wasValidated = t.status === 'validated';
    touch(t);
    if (wasValidated) { const b = d.querySelector('summary .st'); if (b) { b.className = 'st dr'; b.textContent = '✏️ Brouillon'; } const a = d.querySelector('[data-ca=draft]'); if (a) { a.outerHTML = '<button class="primary" data-ca="validate">✅ Valider ce cas</button>'; } refreshRunButton(); }
  });
  el.addEventListener('change', (ev) => {
    if (ev.target.matches('input.sendck')) { ev.target.checked ? sendSel.add(ev.target.dataset.ck) : sendSel.delete(ev.target.dataset.ck); return; }
    if (ev.target.matches('[data-f=figmaLink],[data-s=figmaLink]')) { applyFigmaLink(ev.target); return; }
    if (ev.target.matches('select,[type=checkbox]')) ev.target.dispatchEvent(new Event('input', { bubbles: true }));
  });
  /** Lien Figma saisi : enregistré comme maquette du cas ou de l'étape, puis disponible dans les menus. */
  function applyFigmaLink(target) {
    const d = target.closest('details.case'); if (!d) return;
    const t = suite.testCases[+d.dataset.i]; if (!t) return;
    const url = target.value.trim();
    let id = null;
    if (url) { id = registerFigmaLink(suite, url); if (!id) { hooks.add('err', 'Lien Figma non reconnu (attendu : https://www.figma.com/design/…).'); return; } }
    if (target.dataset.f === 'figmaLink') {
      t.figmaLink = url;
      if (id) t.steps.forEach(st => { if (!st.figma) st.figma = id; });
    } else {
      const st = t.steps[+target.closest('li').dataset.k];
      st.figmaLink = url; st.figma = id;
    }
    touch(t);
    render();
  }

  function refreshRunButton() {
    const val = suite.testCases.filter(t => t.status === 'validated' && t.automatable !== false);
    const manual = suite.testCases.filter(t => t.status === 'validated' && t.automatable === false);
    const drafts = suite.testCases.filter(t => t.status !== 'validated');
    const prereq = new Set(); val.forEach(t => dependencyChain(suite, t).forEach(x => { if (!val.includes(x)) prereq.add(x.id); }));
    const b = el.querySelector('[data-ga=run]');
    if (b) { b.textContent = `▶ Exécuter les ${val.length} cas validé(s)${prereq.size ? ` (+${prereq.size} prérequis)` : ''}`; b.disabled = !val.length; }
    const h = el.querySelector('[data-ga-hint]'); if (!h) return;
    const msg = [];
    if (!val.length) msg.push(manual.length ? `⚠️ Les ${manual.length} cas validé(s) sont « manuels » (non automatisables) : ouvre-les et coche « Automatisable » pour les confier à l’agent.` : 'Valide au moins un cas automatisable (✅ Valider ce cas ou ✅ Tout valider) pour activer l’exécution.');
    else if (manual.length) msg.push(`ℹ️ ${manual.length} cas manuel(s) validé(s) ne seront pas joués par l’agent (${manual.map(t => t.id).join(', ')}).`);
    if (prereq.size) msg.push(`↪ Prérequis joués automatiquement avant les cas qui en dépendent : ${[...prereq].join(', ')}.`);
    if (val.length && drafts.length) msg.push(`${drafts.length} cas encore en brouillon (non exécutés).`);
    h.textContent = msg.join(' ');
  }

  el.addEventListener('click', (ev) => {
    const lv = ev.target.closest('[data-lview]');
    if (lv) { try { localStorage.setItem('qaCasesView', listOn() ? 'cards' : 'list'); } catch (_) { /* préférence non sauvegardée */ } render(); return; }
    const lr = ev.target.closest('tr[data-lrow]');
    if (lr) { const id = lr.dataset.lrow; if (open.has(id)) open.delete(id); else open.add(id); render(); return; }
    const b = ev.target.closest('button'); if (!b) return;
    const d = b.closest('details.case');
    const t = d ? suite.testCases[+d.dataset.i] : null;
    if (b.dataset.sa && t) {
      ev.preventDefault();
      const k = +b.closest('li').dataset.k;
      if (b.dataset.sa === 'del') { t.steps.splice(k, 1); if (!t.steps.length) t.steps.push({ action: '', expected: '' }); }
      if (b.dataset.sa === 'up' && k > 0) [t.steps[k - 1], t.steps[k]] = [t.steps[k], t.steps[k - 1]];
      if (b.dataset.sa === 'down' && k < t.steps.length - 1) [t.steps[k + 1], t.steps[k]] = [t.steps[k], t.steps[k + 1]];
      touch(t); render(); return;
    }
    if (b.dataset.ca && t) {
      ev.preventDefault();
      if (b.dataset.ca === 'lay') {
        const ol = b.closest('.sh-row').nextElementSibling; const on = !ol.classList.contains('cols');
        ol.classList.toggle('cols', on); b.textContent = on ? '▥ Lignes' : '▤ Colonnes';
        try { localStorage.setItem('qaStepsCols', on ? '1' : '0'); } catch (_) { /* préférence non sauvegardée */ }
        return;
      }
      switch (b.dataset.ca) {
        case 'addstep': t.steps.push({ action: '', expected: '' }); touch(t); break;
        case 'validate': {
          const empty = t.steps.findIndex(s => !s.action.trim() || !s.expected.trim());
          if (!t.title.trim() || empty >= 0) { alert(`Impossible de valider ${t.id} : ${!t.title.trim() ? 'titre vide' : 'l’étape ' + (empty + 1) + ' n’a pas d’action ou de résultat attendu'}.`); return; }
          t.status = 'validated'; t.validatedAt = new Date().toISOString(); open.delete(t.id); save(); break;
        }
        case 'draft': t.status = 'draft'; save(); break;
        case 'dup': { const c = JSON.parse(JSON.stringify(t)); const nb = blankCase(suite, t.storyKey); c.id = nb.id; c.title = t.title + ' (copie)'; c.status = 'draft'; delete c.lastResult; suite.testCases.splice(+d.dataset.i + 1, 0, c); open.add(c.id); save(); break; }
        case 'del': {
          const deps = suite.testCases.filter(x => x.dependsOn === t.id);
          const msg = `Supprimer ${t.id} ?${deps.length ? `\n${deps.map(x => x.id).join(', ')} en dépend : ${t.dependsOn ? 'ils seront rattachés à ' + t.dependsOn : 'ils démarreront de zéro (pense à leur ajouter les étapes de préparation)'}.` : ''}`;
          // Confirmation dans le panneau ; rien n'est supprimé si on annule
          (typeof panelConfirm === 'function' ? panelConfirm(msg, { ok: 'Supprimer' }) : Promise.resolve(confirm(msg))).then(ok => {
            if (!ok) return;
            deps.forEach(x => { x.dependsOn = t.dependsOn || null; if (!x.dependsOn && !x.startUrl) x.startUrl = t.startUrl; });
            const k = suite.testCases.indexOf(t); if (k >= 0) suite.testCases.splice(k, 1); save(); render();
          });
          return;
        }
        case 'model': if (hooks.saveModel) hooks.saveModel(t, b); return;
        case 'addlogin': {
          b.disabled = true;
          addLoginPrereq(suite, t).then(r => {
            open.add(t.id); save(); render();
            hooks.add('sys', r.created ? `🔐 Cas de connexion ${r.login.id} ajouté avant ${r.root.id} (validé) : ${r.root.id} démarrera connecté, sur la même page.` : `🔐 ${r.root.id} est maintenant la suite de ${r.login.id} (connexion déjà présente dans les cas).`);
            if (r.warn) hooks.add('err', '⚠ ' + r.warn);
          }).catch(err => { b.disabled = false; hooks.add('err', 'Connexion non ajoutée : ' + err.message); });
          return;
        }
        case 'loginnow': { const lg = loginBefore(suite, t); if (lg && hooks.runCases) hooks.runCases([lg]); return; }
        case 'runone': if (t.status !== 'validated') { alert('Valide d’abord ce cas (✅ Valider ce cas).'); return; } hooks.runCases([t]); return;
      }
      render(); return;
    }
    if (b.dataset.ga) {
      const name = 'cas-de-test-' + (suite.stories.map(s => s.key).filter(Boolean).join('-') || 'us') + '-' + new Date().toISOString().slice(0, 10);
      switch (b.dataset.ga) {
        case 'toqa': {
          const cases = suite.testCases.filter(c => sendSel.has(c.id));
          if (!cases.length) { hooks.add('err', 'Coche au moins un cas à envoyer.'); break; }
          if (hooks.sendToAlm) hooks.sendToAlm(cases, suite);
          break;
        }
        case 'addloginall': {
          b.disabled = true;
          (async () => {
            const done = [], warns = new Set();
            for (const t of suite.testCases.slice()) if (t.automatable !== false && caseNeedsLogin(suite, t)) { const r = await addLoginPrereq(suite, t); done.push(r.root.id); if (r.warn) warns.add(r.warn); }
            save(); render();
            hooks.add('sys', `🔐 Connexion ajoutée en prérequis de : ${[...new Set(done)].join(', ')} (jouée juste avant, même page).`);
            warns.forEach(w => hooks.add('err', '⚠ ' + w));
          })().catch(err => { b.disabled = false; hooks.add('err', 'Connexion non ajoutée : ' + err.message); });
          break;
        }
        case 'impscn': {
          if (typeof sipMount !== 'function') break;
          let h = el.querySelector('[data-sip-host]'); if (h) { h.remove(); break; }
          h = document.createElement('div'); h.dataset.sipHost = '1'; b.closest('.acts').after(h);
          sipMount(null, { host: h, key: 'Editor', name: 'Scénarios importés', actions: [{ label: '➕ Ajouter ces cas au jeu de cas', primary: true, needsIdle: false, fn: async (cases) => {
            const ids = new Set(suite.testCases.map(t => t.id));
            cases.forEach(c => { let id = c.id, n = 2; while (ids.has(id)) id = c.id + '-' + n++; c.id = id; ids.add(id); suite.testCases.push(c); open.delete(c.id); });
            save(); render(); } }] });
          break;
        }
        case 'new': { const c = blankCase(suite); suite.testCases.push(c); open.add(c.id); save(); render(); break; }
        case 'valall': {
          const bad = suite.testCases.filter(t => !t.title.trim() || t.steps.some(s => !s.action.trim() || !s.expected.trim()));
          suite.testCases.forEach(t => { if (!bad.includes(t)) { t.status = 'validated'; t.validatedAt = new Date().toISOString(); } });
          if (bad.length) alert(`${bad.length} cas incomplet(s) restent en brouillon : ${bad.map(t => t.id).join(', ')}`);
          open.clear(); save(); render(); break;
        }
        case 'run': hooks.runCases(suite.testCases.filter(t => t.status === 'validated' && t.automatable !== false)); break;
        case 'xls': hooks.download(suiteCsv(suite), name + '.csv', 'text/csv'); break;
        case 'feat': hooks.download(suiteGherkin(suite), name + '.feature'); break;
        case 'tnr': {
          const titre = suite.stories.map(s => s.summary || s.key).filter(Boolean).join(' · ') || 'Tests de non-régression';
          const b = tnrBundle(suite, { name, title: titre });
          if (!b.included.length) { alert('Aucun cas à automatiser : exécute d’abord les cas validés (verdict PASS) pour que QA007 enregistre les sélecteurs.'); break; }
          hooks.download(tnrZip(b.files), name + '-tnr.zip', 'application/zip');
          alert(`Paquet TNR : ${b.included.length} cas inclus.` + (b.skipped.length ? `\nNon inclus (pas de rejeu réussi ou manuels) : ${b.skipped.join(', ')}` : ''));
          break;
        }
        case 'html': hooks.download(suiteHtml(suite), name + '.html', 'text/html'); break;
        case 'json': hooks.download(JSON.stringify(suite, null, 2), name + '.json', 'application/json'); break;
        case 'more': if (hooks.more) hooks.more(suite); break;
        case 'saveScn': if (hooks.saveScenario) hooks.saveScenario(suite).then(() => render()); break;
        case 'schedScn': if (hooks.scheduleScenario) hooks.scheduleScenario(suite).then(() => render()); break;
      }
    }
  });

  render();
  return { el, refresh: () => { render(); save(); } };
}
