// 🔐 Connexion en prérequis : un cas qui demande d'être connecté (« utilisateur connecté », « espace client », « mes commandes »…)
// reçoit en un clic un cas de connexion joué juste avant lui, dans la même page (enchaînement « suite de »).
// Les identifiants ne sont jamais écrits : le cas utilise {{email:id}} / {{password:id}} du compte de test (⚙ Agents → Comptes),
// et les libellés de boutons configurés dans Options → Connexion (authbtn.js).

const LOGIN_NEED_RE = /(^|[^A-Za-zÀ-ÿ])(connect[ée]e?s?|authentifi[ée]e?s?|logu[ée]e?s?|loggu?[ée]e?s?)(?![A-Za-zÀ-ÿ])|espace client|mon compte|mes commandes|ma cagnotte|mes listes|mes adresses|mes informations personnelles|historique des commandes|mes favoris/i;
const LOGIN_NOT_RE = /\b(non|sans (?:être )?|pas)\s*connect|invit[ée]|anonyme|d[ée]connect/i;
const LOGIN_TITLE_RE = /(^|[^A-Za-zÀ-ÿ])(connexion|se connecter|login|authentification|s’identifier|s'identifier)(?![A-Za-zÀ-ÿ])/i;

/** Texte utile d'un cas (titre, préconditions, étapes). */
function caseLoginText(t) {
  return [t.title, t.preconditions, ...(t.steps || []).map(s => s.action + ' ' + (s.expected || ''))].filter(Boolean).join('\n');
}
/** Cas de connexion (réutilisable comme prérequis) : marqué, ou titre « connexion » avec saisie d'un mot de passe ; jamais un cas négatif. */
function isLoginCase(t) {
  if (!t) return false;
  if (t.loginPrereq) return true;
  if (t.type === 'Négatif' || /erron|invalide|incorrect|[ée]chou|refus|bloqu/i.test(t.title || '')) return false;
  return LOGIN_TITLE_RE.test(t.title || '') && (t.steps || []).some(s => /mot de passe|password/i.test(s.action || ''));
}
/** Cas de connexion déjà joué avant ce cas (dans sa chaîne de prérequis). */
function loginBefore(suite, t) {
  return dependencyChain(suite, t).find(isLoginCase) || null;
}
/** Le cas demande d'être connecté et aucune connexion ne le précède. */
function caseNeedsLogin(suite, t) {
  if (!t || isLoginCase(t) || LOGIN_TITLE_RE.test(t.title || '')) return false;
  const txt = caseLoginText(t);
  if (LOGIN_NOT_RE.test(txt) && !/(^|[^A-Za-zÀ-ÿ])connect[ée]e?s? (avec|sur|au|à)/i.test(txt)) return false;
  return LOGIN_NEED_RE.test(txt) && !loginBefore(suite, t);
}

/** Type de compte déduit du cas : professionnel, Google, Apple, sinon particulier. */
function loginKindOf(t) {
  const x = caseLoginText(t);
  if (/professionnel|compte pro\b|\bB2B\b/i.test(x)) return 'pro';
  if (/google/i.test(x)) return 'google';
  if (/apple/i.test(x)) return 'apple';
  return 'client';
}

/** Construit le cas de connexion (étapes avec libellés configurés et identifiants en variables). */
function buildLoginCase(suite, t, acc, kind) {
  const nb = blankCase(suite, t.storyKey);
  const lbl = (k) => (typeof authBtnSync === 'function' ? authBtnSync(kind, k) : '') || (k === 'login' || k === 'loginSubmit' ? 'Se connecter' : '');
  const accId = acc ? acc.id : 'client';
  const social = kind === 'google' || kind === 'apple';
  const steps = social
    ? [{ action: `Cliquer sur « ${lbl('login')} »`, expected: 'La fenêtre de connexion ' + (kind === 'google' ? 'Google' : 'Apple') + ' s’ouvre' },
       { action: 'Se connecter avec le compte ' + (kind === 'google' ? 'Google' : 'Apple') + ' de test (action manuelle si le fournisseur la demande)', expected: 'Le retour sur le site se fait automatiquement' },
       { action: 'Vérifier que l’utilisateur est connecté', expected: 'L’espace client (ou le prénom de l’utilisateur) est visible dans l’en-tête' }]
    : [{ action: `Cliquer sur « ${lbl('login')} »`, expected: 'Le formulaire de connexion s’affiche' },
       { action: `Saisir l’adresse e-mail {{email:${accId}}} et le mot de passe {{password:${accId}}}`, expected: 'Les deux champs sont remplis' },
       { action: `Cliquer sur « ${lbl('loginSubmit')} »`, expected: 'L’utilisateur est connecté : l’espace client (ou son prénom) est visible dans l’en-tête' }];
  return {
    ...nb, title: 'Connexion — ' + (acc ? acc.label : 'compte de test'), type: 'Nominal', priority: 'P1', criteria: [],
    preconditions: 'Utilisateur déconnecté. Compte de test « ' + (acc ? acc.label : accId) + ' » renseigné dans ⚙ Agents → Comptes.',
    data: '', startUrl: t.startUrl || nb.startUrl, status: 'validated', validatedAt: new Date().toISOString(),
    automatable: true, loginPrereq: true, loginAccount: accId, steps
  };
}

/**
 * Ajoute la connexion en prérequis du cas : réutilise un cas de connexion de la suite (placé avant), sinon en crée un.
 * Le cas racine de la chaîne devient « suite de » la connexion : il démarre connecté, sur la même page.
 * Renvoie { login, created, warn }.
 */
async function addLoginPrereq(suite, t) {
  const chain = dependencyChain(suite, t);
  const root = chain[0] || t;
  const rootIdx = suite.testCases.indexOf(root);
  const blocked = new Set([t.id, ...chain.map(x => x.id)]);
  const kind = loginKindOf(t);
  let accounts = [];
  try { accounts = typeof getAccounts === 'function' ? await getAccounts() : []; } catch (_) { accounts = []; }
  const acc = kind === 'pro' ? (accounts.find(a => a.id === 'pro' || a.kind === 'professionnel') || accounts.find(a => a.id === 'client'))
    : accounts.find(a => a.id === 'client') || accounts[0] || null;
  // Réutilisation : un cas de connexion existant qui ne dépend pas lui-même du cas (pas de boucle)
  let login = suite.testCases.find(x => isLoginCase(x) && !blocked.has(x.id) && !dependencyChain(suite, x).some(y => blocked.has(y.id)));
  let created = false;
  if (login) {
    const li = suite.testCases.indexOf(login);
    if (li > rootIdx) { suite.testCases.splice(li, 1); suite.testCases.splice(suite.testCases.indexOf(root), 0, login); }
  } else {
    login = buildLoginCase(suite, root, acc, kind);
    suite.testCases.splice(rootIdx, 0, login);
    created = true;
  }
  root.dependsOn = login.id;
  if (typeof fixDependencies === 'function') fixDependencies(suite);
  const social = kind === 'google' || kind === 'apple';
  const warn = !social && (!acc || !acc.email || !acc.password) ? 'Compte de test « ' + (acc ? acc.label : 'client') + ' » incomplet : renseigne l’e-mail et le mot de passe dans ⚙ Agents → Comptes avant l’exécution.' : '';
  return { login, created, warn, root };
}
