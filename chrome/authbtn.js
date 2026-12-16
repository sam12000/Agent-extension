// 🔐 Libellés des boutons de connexion et de création de compte, par type de compte (Options → Connexion).
// Les agents (exécution, conception des cas, création de compte yopmail) et le Smoke Runner s'y réfèrent : ils cherchent ces libellés EXACTS en priorité.

const AUTH_TYPES = [
  { id: 'client', icon: '👤', label: 'Particulier', login: 'Se connecter', create: 'Créer un compte', loginSubmit: '', createSubmit: '' },
  { id: 'pro', icon: '🏢', label: 'Professionnel', login: 'Se connecter', create: 'Créer un compte professionnel', loginSubmit: '', createSubmit: '' },
  { id: 'google', icon: '🔵', label: 'Google', login: 'Continuer avec Google', create: 'Continuer avec Google', loginSubmit: '', createSubmit: '' },
  { id: 'apple', icon: '🍎', label: 'Apple', login: 'Continuer avec Apple', create: 'Continuer avec Apple', loginSubmit: '', createSubmit: '' }
];
const AUTH_KINDS = [
  { k: 'login', label: 'Bouton de connexion', hint: 'Celui qui ouvre / lance la connexion (ex. « Se connecter », « Mon compte »)' },
  { k: 'create', label: 'Bouton de création de compte', hint: 'Celui qui ouvre / lance l’inscription (ex. « Créer un compte »)' },
  { k: 'loginSubmit', label: 'Validation de la connexion (facultatif)', hint: 'Bouton du formulaire de connexion si son libellé diffère ; vide = même libellé que la connexion' },
  { k: 'createSubmit', label: 'Validation de la création (facultatif)', hint: 'Bouton du formulaire d’inscription si son libellé diffère ; vide = même libellé que la création' }
];
let AUTH_BTN_CACHE = null;

/** Configuration complète (valeurs par défaut pour ce qui n'est pas renseigné). */
async function authBtnGet() {
  let saved = {};
  try { saved = (await chrome.storage.local.get('authBtnCfg')).authBtnCfg || {}; } catch (_) { /* défauts */ }
  const out = {};
  AUTH_TYPES.forEach(t => { out[t.id] = {}; AUTH_KINDS.forEach(({ k }) => { const v = (saved[t.id] && typeof saved[t.id][k] === 'string') ? saved[t.id][k].trim() : ''; out[t.id][k] = v || (k.endsWith('Submit') ? '' : t[k]); }); });
  return out;
}
async function authBtnLoad() { AUTH_BTN_CACHE = await authBtnGet(); return AUTH_BTN_CACHE; }
/** Libellé configuré (synchrone, après authBtnLoad) ; les libellés de validation retombent sur celui de l'accès. */
function authBtnSync(type, kind) {
  const c = AUTH_BTN_CACHE || {}, t = AUTH_TYPES.find(x => x.id === type); if (!t) return '';
  const v = c[type] ? c[type][kind] : t[kind];
  if (v) return v;
  if (kind === 'loginSubmit') return authBtnSync(type, 'login');
  if (kind === 'createSubmit') return authBtnSync(type, 'create');
  return '';
}
/** Bloc de consigne pour les prompts des agents. */
async function authBtnContext() {
  const c = await authBtnGet();
  const lines = AUTH_TYPES.map(t => {
    const x = c[t.id], parts = [];
    if (x.login) parts.push(`connexion « ${x.login} »`);
    if (x.create) parts.push(`création de compte « ${x.create} »`);
    if (x.loginSubmit && x.loginSubmit !== x.login) parts.push(`validation de la connexion « ${x.loginSubmit} »`);
    if (x.createSubmit && x.createSubmit !== x.create) parts.push(`validation de la création « ${x.createSubmit} »`);
    return parts.length ? `- ${t.label} : ${parts.join(' · ')}` : '';
  }).filter(Boolean);
  return lines.length ? `\nBOUTONS DE CONNEXION ET DE CRÉATION DE COMPTE (libellés exacts configurés par la testeuse, par type de compte) : cherche et clique EN PRIORITÉ ces libellés, sans les traduire ni les remplacer par un synonyme. Seulement s'ils sont introuvables sur la page, applique la règle de blocage (libellé voisin visible) et signale l'écart.\n${lines.join('\n')}` : '';
}
if (chrome.storage && chrome.storage.onChanged) chrome.storage.onChanged.addListener((c, a) => { if (a === 'local' && c.authBtnCfg) authBtnLoad(); });
authBtnLoad();
