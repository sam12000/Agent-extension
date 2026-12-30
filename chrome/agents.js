// Profils d'agents : un agent par squad + un orchestrateur E2E multi-sites.
// Tout est modifiable dans la page « Agents » (agents.html) et stocké uniquement dans ce navigateur.
// Les prompts de base sont aussi modifiables (mode expert), avec retour aux valeurs d'origine.

const FRONT_URL = 'https://example.com';

const DEFAULT_SITES = [
  { id: 'front', label: 'Site principal', url: FRONT_URL + '/accueil', account: 'client' },
  { id: 'bo', label: 'Back-office préparation', url: '', account: 'bo' }
];

const DEFAULT_ACCOUNTS = [
  { id: 'client', label: 'Client de test (site)', email: '', password: '' },
  { id: 'bo', label: 'Préparateur back-office', email: '', password: '' },
  { id: 'pro', label: 'Professionnel (site)', email: '', password: '', kind: 'professionnel' }
];

// Périmètres indicatifs : à adapter par chaque squad dans la page Agents.
const SQUADS = [
  ['accueil', '🏠', 'Accueil & Services Client', "Page d'accueil, header/footer, choix et recherche du magasin, création de compte, connexion, mot de passe oublié, espace client (infos personnelles, adresses), FAQ, contact et service client."],
  ['avantages', '🎁', 'Avantages & Promotions', "Carte de fidélité, cagnotte, bons d'achat, coupons, codes promo, offres personnalisées, prospectus et promotions affichées (prix barrés, lots, % de remise), application des avantages au panier."],
  ['experience', '✨', 'Expérience & Optimisation', "Navigation et ergonomie, recherche et autocomplétion, filtres et tris, recommandations, personnalisation, performances perçues, accessibilité (audit WCAG), cohérence mobile / desktop."],
  ['emerch', '🛍️', 'Emerch', "E-merchandising : bannières, carrousels, opérations commerciales, pages événementielles, mises en avant produits, ordre et pertinence des produits dans les listes, cohérence entre animation et offre."],
  ['gestion-ecom', '⚙️', 'Gestion e-commerce', "Paramétrage e-commerce : magasins et services ouverts (drive, livraison), créneaux disponibles, règles de prix et de stock affichées, catalogue actif, contenus éditoriaux, messages d'information client."],
  ['offre', '🏷️', "Exposition de l'offre", "Catalogue : rayons, listes produits (PLP), fiches produits (PDP), prix, prix au kilo, disponibilité et ruptures, informations produit (ingrédients, Nutri-Score, allergènes), images, variantes."],
  ['tunnel', '🛒', "Tunnel d'achat", "Panier (ajout, quantités, suppression), choix du mode de retrait (drive, livraison), choix du créneau, récapitulatif, minimum de commande, frais, validation de la commande jusqu'au paiement (exclu)."],
  ['commande', '📦', 'Gestion Commande', "Confirmation de commande, suivi et statuts, historique des commandes, modification et annulation dans les délais, factures, e-mails et notifications de commande (vérification manuelle)."],
  ['prepa', '🚚', 'Préparation et Livraison', "Back-office de préparation : liste des commandes à préparer, picking, substitutions et ruptures, passage aux statuts « préparée » / « prête », retrait drive, livraison à domicile, créneaux et tournées."],
  ['paiement', '💳', 'Paiement & Valorisation', "Moyens de paiement (cartes de test du PSP uniquement), 3-D Secure, pré-autorisation, valorisation finale après préparation (ajustement du montant, substitutions), remboursements, paiement avec cagnotte."]
];

const DEFAULT_AGENTS = [
  ...SQUADS.map(([id, icon, name, scope]) => ({
    id, icon, name, kind: 'squad',
    scope,
    jiraJql: '',                    // ex. project = ECOM AND component = "Tunnel d'achat" AND statusCategory != 3
    sites: ['front'],
    designRules: '',                // consignes métier ajoutées au prompt de conception
    execHints: '',                  // conseils ajoutés au prompt d'exécution
    testData: ''                    // jeux de données conseillés
  })),
  {
    id: 'juridique', icon: '⚖️', name: 'Juridique e-commerce', kind: 'legal',
    scope: "Conformité juridique des pages e-commerce : mentions légales, CGV, informations précontractuelles, droit de rétractation, bouton de commande avec obligation de paiement, prix et réductions, cookies et consentement, RGPD, médiation, avis. Référentiel et gravité : Options → ⚖️ Juridique e-commerce.",
    jiraJql: '',
    sites: ['front'],
    designRules: 'Chaque cas juridique cite la règle (article du Code de la consommation, LCEN, RGPD ou recommandation CNIL) et une preuve observable sur la page.',
    execHints: 'Ne valide jamais une commande : arrête-toi à la page récapitulative et vérifie le libellé du bouton.',
    testData: ''
  },
  {
    id: 'orchestrateur', icon: '🎯', name: 'Orchestrateur E2E', kind: 'orchestrator',
    scope: "Parcours de bout en bout traversant plusieurs squads et plusieurs sites : client (accueil, recherche, offre, promotions, panier, créneau, paiement de test) puis back-office (préparation, valorisation) puis retour client (suivi de commande).",
    jiraJql: '',
    sites: ['front', 'bo'],
    designRules: "Construis des scénarios E2E enchaînant les squads dans l'ordre du parcours réel. Chaque étape indique la squad responsable (champ squad) et le site sur lequel elle se joue (champ site : front ou bo). Capture les données à transmettre entre sites (numéro de commande, montant, créneau) avec une étape « Noter le numéro de commande » et réutilise-les sous la forme {{var.nom}}.",
    execHints: "Quand une étape demande de noter une valeur (numéro de commande, montant…), lis-la sur la page et enregistre-la avec l'action store avant de conclure l'étape.",
    testData: 'Paiement : uniquement les cartes de test du prestataire de paiement de la recette.'
  },
  {
    id: 'mecanicien', icon: '🔧', name: 'Mécanicien (diagnostic)', kind: 'mechanic',
    scope: "Diagnostic des exécutions bloquées ou en échec : explication du blocage à partir des constats, solutions ou contournements, et mise à jour proposée des cas, du jeu de test et des statuts QA-ALM. Aucune modification sans approbation. Prompt : Options → 🧠 Prompts de l’IA (Mécanicien).",
    jiraJql: '',
    sites: ['front', 'bo'],
    designRules: 'Pour chaque blocage, sépare le constat (preuve) de l’hypothèse (cause à vérifier). Un contournement ne masque jamais un défaut produit.',
    execHints: '',
    testData: ''
  },
  {
    id: 'analyste', icon: '🔬', name: 'Analyste QA (analyse de bug)', kind: 'analyst',
    scope: "Analyse d’un bug à partir d’un constat, d’un défaut, d’un ticket ou d’une reproduction humaine : observe la page (appels service, erreurs, événements, état de l’élément), relie l’action, l’appel, l’erreur et le message vu, explique la cause en langage simple et la localise. Jamais de modification de la page, aucune valeur saisie conservée, aucune création sans validation. Prompt (avis IA facultatif) : Options → 🧠 Prompts de l’IA (Analyste).",
    jiraJql: '',
    sites: ['front', 'bo'],
    designRules: 'Sépare toujours le constat (preuve observée) de l’hypothèse (cause à vérifier). Une cause n’est « haute confiance » que si une action, un appel ou une erreur observés l’expliquent.',
    execHints: '',
    testData: ''
  }
];

// ---------------- Prompts de base (modifiables en mode expert) ----------------
const BASE_PROMPTS = {
  design: null,     // null = valeur d'origine (TC_SYSTEM_JIRA / TC_SYSTEM_LOCAL dans testcases.js)
  execution: null   // null = valeur d'origine (AGENT_SYSTEM dans sidepanel.js)
};

async function getAgentsConfig() {
  const { agentsCfg } = await chrome.storage.local.get('agentsCfg');
  const cfg = agentsCfg || {};
  return {
    agents: (() => {
      const list = Array.isArray(cfg.agents) && cfg.agents.length ? cfg.agents : JSON.parse(JSON.stringify(DEFAULT_AGENTS));
      // Configurations existantes : l’agent juridique est ajouté une fois, sans écraser les réglages déjà saisis
      if (!list.some(a => a.id === 'juridique')) list.push(JSON.parse(JSON.stringify(DEFAULT_AGENTS.find(a => a.id === 'juridique'))));
      if (!list.some(a => a.id === 'mecanicien')) list.push(JSON.parse(JSON.stringify(DEFAULT_AGENTS.find(a => a.id === 'mecanicien'))));
      if (!list.some(a => a.id === 'analyste')) list.push(JSON.parse(JSON.stringify(DEFAULT_AGENTS.find(a => a.id === 'analyste'))));
      return list;
    })(),
    sites: Array.isArray(cfg.sites) && cfg.sites.length ? cfg.sites : JSON.parse(JSON.stringify(DEFAULT_SITES)),
    activeId: cfg.activeId || 'tunnel',
    basePrompts: { ...BASE_PROMPTS, ...(cfg.basePrompts || {}) }
  };
}

async function saveAgentsConfig(cfg) {
  // Mode équipe : agents, prompts et sites verrouillés hors session administratrice (l'agent sélectionné reste libre)
  if (typeof teamProtect === 'function') ({ agentsCfg: cfg } = await teamProtect({ agentsCfg: cfg }));
  await chrome.storage.local.set({ agentsCfg: cfg });
}

async function getActiveAgent() {
  const cfg = await getAgentsConfig();
  return cfg.agents.find(a => a.id === cfg.activeId) || cfg.agents[0];
}

/** Comptes de test : compatibilité avec l'ancien compte unique (creds) = compte « client ». */
async function getAccounts() {
  const { accounts, creds = {} } = await chrome.storage.local.get(['accounts', 'creds']);
  const list = Array.isArray(accounts) && accounts.length ? accounts : JSON.parse(JSON.stringify(DEFAULT_ACCOUNTS));
  const client = list.find(a => a.id === 'client');
  if (client && !client.email && creds.email) { client.email = creds.email; client.password = creds.password; }
  return list;
}

/** Hôtes autorisés supplémentaires déduits des sites configurés. */
async function siteHosts() {
  const { sites } = await getAgentsConfig();
  return sites.map(s => { try { return new URL(s.url).hostname; } catch (_) { return null; } }).filter(Boolean);
}

async function resolveSite(siteId) {
  const { sites } = await getAgentsConfig();
  return sites.find(s => s.id === siteId) || (await resolveEnvSite(siteId)) || null;
}

/* ---- Environnements de navigation (Options → Périmètre) : un environnement par défaut, les autres à renseigner ---- */
const ENV_PRESETS = [
  { id: 'int', label: 'Recette', url: 'https://example.com/', enabled: true, active: true, isDefault: true },
  { id: 'hml', label: 'Environnement 2', url: '', enabled: false, active: false },
  { id: 'ppr', label: 'Environnement 3', url: '', enabled: false, active: false }
];
/** Liste des environnements et domaines (copie). Le domaine par défaut est toujours présent. */
async function getScopeEnvs() {
  const { scope = {} } = await chrome.storage.local.get('scope');
  const list = Array.isArray(scope.envs) ? scope.envs.map(e => ({ ...e })) : [];
  ENV_PRESETS.forEach(p => { if (!list.some(e => e.id === p.id || (p.isDefault && e.isDefault))) list.push({ ...p }); });
  return list;
}
/** Environnement actif : celui coché « actif », sinon le premier coché avec une URL. */
async function activeEnv() {
  const list = await getScopeEnvs();
  return list.find(e => e.active && e.enabled && e.url) || list.find(e => e.enabled && e.url) || ENV_PRESETS[0];
}
/** « recette », « hml »… utilisés par l'IA comme identifiant de site. */
async function resolveEnvSite(id) {
  let key = String(id || '').toLowerCase();
  if (typeof envPin !== 'undefined' && envPin && (await getScopeEnvs()).some(x => x.id === key)) key = envPin.id; // exécution verrouillée : jamais un autre environnement
  const e = (await getScopeEnvs()).find(x => x.id === key);
  return e && e.url ? { id: e.id, label: e.label, url: e.url, account: 'client' } : null;
}

/** Bloc ajouté au prompt d'exécution : périmètre, règles métier, données de test et environnement de la squad. */
async function agentExecContext(agent) {
  const authCtx = (typeof authBtnContext === 'function' ? await authBtnContext() : '') + (typeof yopOverlayContext === 'function' ? await yopOverlayContext() : '');
  if (!agent) return authCtx;
  const cut = (t, n) => { t = String(t || '').trim(); return t.length > n ? t.slice(0, n) + '…' : t; };
  let env = null; try { env = await activeEnv(); } catch (_) { /* défaut */ }
  return [
    `\nSQUAD ${agent.icon || ''} ${agent.name} — périmètre : ${cut(agent.scope, 600)}`,
    agent.execHints ? `CONSEILS DE LA SQUAD :\n${cut(agent.execHints, 1500)}` : '',
    agent.designRules ? `RÈGLES MÉTIER DE LA SQUAD (pour juger les attendus) :\n${cut(agent.designRules, 1500)}` : '',
    agent.testData ? `DONNÉES DE TEST CONSEILLÉES (valeurs à n'utiliser que si le cas les cite) :\n${cut(agent.testData, 800)}` : '',
    env && env.url ? `ENVIRONNEMENT ACTIF : ${env.label || env.id} — ${env.url}` : '',
    authCtx
  ].filter(Boolean).join('\n');
}

/** Bloc ajouté au prompt de conception selon l'agent actif. */
async function agentDesignContext(agent) {
  try { const nl = typeof learnActiveCount === 'function' ? await learnActiveCount() : 0; if (nl && typeof add === 'function') add('sys', `🧠 Apprentissage pris en compte à la rédaction : ${nl} repérage(s) du site (arborescence prioritaire, exploration logique sinon).`); } catch (_) { /* information seulement */ }
  const { sites } = await getAgentsConfig();
  const usable = sites.filter(s => (agent.sites || ['front']).includes(s.id));
  return [
    `\n\nAGENT ACTIF : ${agent.icon || ''} ${agent.name}${agent.kind === 'orchestrator' ? ' (orchestrateur de parcours E2E multi-squads et multi-sites)' : agent.kind === 'legal' ? ' (agent juridique e-commerce : cas de conformité, pas de parcours fonctionnel)' : agent.kind === 'mechanic' ? ' (mécanicien : diagnostic des exécutions bloquées, contournements et mises à jour proposées, sans rien appliquer sans approbation)' : ' (squad)'}`,
    `PÉRIMÈTRE : ${agent.scope}`,
    `Concentre les cas sur ce périmètre${agent.kind === 'orchestrator' ? '' : " ; signale dans \"uncovered\" ce qui relève d'une autre squad"}.`,
    `SITES DISPONIBLES (champ \"site\" d'une étape ; l'URL de départ du cas = site de la 1re étape) :\n` + usable.map(s => `- ${s.id} : ${s.label}${s.url ? ' — ' + s.url : ' — URL non renseignée'} (identifiants : {{email:${s.account || 'client'}}} / {{password:${s.account || 'client'}}})`).join('\n'),
    agent.kind === 'orchestrator'
      ? `SQUADS (champ "squad" de chaque étape) : ${SQUADS.map(s => s[2]).join(' · ')}.\nFormat des étapes pour les scénarios E2E : {"action":"…","expected":"…","site":"front|bo","squad":"Tunnel d'achat"}. Pour transmettre une valeur entre sites, ajoute une étape « Noter le numéro de commande affiché » puis utilise {{var.numero_commande}} dans les étapes suivantes. Préfère peu de cas E2E longs (1 à 3) plutôt que beaucoup de cas courts.`
      : '',
    (typeof kbContext === 'function' ? await kbContext(agent, 12000) : (typeof knowledgeContext === 'function' ? await knowledgeContext(12000) : '')),
    agent.designRules ? `RÈGLES MÉTIER / CONSIGNES DE LA SQUAD :\n${agent.designRules}` : '',
    agent.testData ? `DONNÉES DE TEST CONSEILLÉES :\n${agent.testData}` : '',
    typeof YOP_DESIGN_HINT !== 'undefined' ? YOP_DESIGN_HINT : '',
    typeof authBtnContext === 'function' ? await authBtnContext() : '',
    typeof yopCreateContext === 'function' ? await yopCreateContext() : ''
  ].filter(Boolean).join('\n');
}
