// Comptes de test jetables avec yopmail (boîtes publiques, sans inscription).
// ⚠️ Une boîte yopmail est lisible par n'importe qui connaissant son nom : uniquement pour des comptes de RECETTE,
// jamais pour des données réelles. Les adresses générées sont aléatoires pour limiter les collisions.

const YOP_DOMAIN = 'yopmail.com';
const YOP_PREFIX = 'qa'; // début obligatoire de chaque adresse yopmail générée

function yopRand(n, chars) {
  const a = new Uint32Array(n); crypto.getRandomValues(a);
  return [...a].map(x => chars[x % chars.length]).join('');
}

/** Génère une identité de test : { login, email, password, inbox }. */
function genYopmail(prefix = 'qa') {
  const d = new Date();
  const day = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
  const clean = String(prefix || 'qa').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '').slice(0, 12) || 'qa';
  const login = `${YOP_PREFIX}-${clean}-${day}-${yopRand(5, 'abcdefghijkmnpqrstuvwxyz23456789')}`; // toute adresse générée commence par « qa »
  // Mot de passe robuste : majuscule, minuscule, chiffre, caractère spécial
  const password = yopRand(1, 'ABCDEFGHJKLMNPQRSTUVWXYZ') + yopRand(6, 'abcdefghijkmnpqrstuvwxyz') + yopRand(3, '23456789') + yopRand(1, '!@#$%*?') + yopRand(1, 'ABCDEFGHJKLMNPQRSTUVWXYZ');
  return { login, email: `${login}@${YOP_DOMAIN}`, password, inbox: yopInbox(login) };
}

const yopInbox = (loginOrEmail) => `https://yopmail.com/fr/?login=${encodeURIComponent(String(loginOrEmail).split('@')[0])}`;
const isYopmail = (email) => /@yopmail\.(com|fr|net)$/i.test(String(email || ''));

/** Ajoute un compte yopmail à la liste des comptes de test (id yop-N). */
async function addYopAccount(identity, label) {
  const list = await getAccounts();
  let n = 1; while (list.some(a => a.id === 'yop-' + n)) n++;
  const acc = { id: 'yop-' + n, label: label || ('Yopmail créé le ' + new Date().toLocaleString((self.qaLoc ? self.qaLoc() : 'fr-FR'))), email: identity.email, password: identity.password, yopmail: true, createdAt: new Date().toISOString() };
  list.push(acc);
  await chrome.storage.local.set({ accounts: list });
  return acc;
}

// ---- Données de création de compte (nom, prénom, date de naissance, SIRET…) : variables {{data.creation_<nom>}} ----
const YOP_FIELDS_DEFAULT = [
  { name: 'civilite', label: 'Civilité', value: 'Madame', types: ['client', 'pro'] },
  { name: 'nom', label: 'Nom', value: 'Testeur', types: ['client', 'pro'] },
  { name: 'prenom', label: 'Prénom', value: 'Recette', types: ['client', 'pro'] },
  { name: 'date_naissance', label: 'Date de naissance', value: '01/01/1990', types: ['client', 'pro'] },
  { name: 'telephone', label: 'Téléphone', value: '0612345678', types: ['client', 'pro'] },
  { name: 'raison_sociale', label: 'Raison sociale', value: 'Société de test QA', types: ['pro'] },
  { name: 'siret', label: 'SIRET', value: '', types: ['pro'] },
  { name: 'fonction', label: 'Fonction', value: 'Responsable achats', types: ['pro'] }
];
const yopSlug = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
/** SIRET de test valide (14 chiffres, clé de Luhn), généré aléatoirement. */
function yopLuhnSiret() {
  const d = (yopRand(13, '0123456789')).split('').map(Number); d[0] = d[0] || 1;
  for (let c = 0; c < 10; c++) { const all = [...d, c]; const total = all.reduce((t, x, i) => { const pos = all.length - 1 - i; const v = pos % 2 === 1 ? x * 2 : x; return t + (v > 9 ? v - 9 : v); }, 0); if (total % 10 === 0) return all.join(''); }
  return d.join('') + '0';
}
const YOP_SAMPLES = { nom: ['Durand', 'Martin', 'Bernard', 'Moreau'], prenom: ['Camille', 'Alex', 'Sacha', 'Dominique'], fonction: ['Gérant', 'Responsable achats', 'Directeur'], raison_sociale: ['Boulangerie Test QA', 'Restauration Recette SARL', 'Traiteur QA SAS'] };
/** Valeurs de test cohérentes pour les champs connus (les champs personnalisés sont conservés). */
function yopSampleRows(rows) {
  const pick = (a) => a[Math.floor(Math.random() * a.length)];
  const y = 1960 + Math.floor(Math.random() * 40), m = 1 + Math.floor(Math.random() * 12), dd = 1 + Math.floor(Math.random() * 28);
  return rows.map(r => {
    const v = { ...r };
    if (r.name === 'siret') v.value = yopLuhnSiret();
    else if (r.name === 'date_naissance') v.value = `${String(dd).padStart(2, '0')}/${String(m).padStart(2, '0')}/${y}`;
    else if (r.name === 'telephone') v.value = '06' + yopRand(8, '0123456789');
    else if (YOP_SAMPLES[r.name]) v.value = pick(YOP_SAMPLES[r.name]);
    return v;
  });
}
async function getYopCreate() {
  const { yopCreate } = await chrome.storage.local.get('yopCreate');
  if (Array.isArray(yopCreate) && yopCreate.length) return yopCreate;
  return YOP_FIELDS_DEFAULT.map(r => ({ ...r, types: [...r.types], value: r.name === 'siret' ? yopLuhnSiret() : r.value }));
}
async function saveYopCreate(rows) {
  const seen = new Set();
  const clean = (rows || []).map(r => ({ name: yopSlug(r.name || r.label), label: String(r.label || r.name || '').trim(), value: String(r.value ?? ''), types: Array.isArray(r.types) && r.types.length ? r.types : ['client', 'pro'] }))
    .filter(r => r.name && !seen.has(r.name) && seen.add(r.name));
  await chrome.storage.local.set({ yopCreate: clean }); return clean;
}
const yopRowsFor = (rows, typeId) => (rows || []).filter(r => r.value !== '' && (r.types || []).includes(typeId));
/** « Données de création : Nom = Durand ; … » pour la demande ou le prompt d'exécution. */
function yopCreateLine(rows, typeId) {
  const l = yopRowsFor(rows, typeId); if (!l.length) return '';
  // Variables (et non valeurs figées) : une donnée modifiée dans 📧 pendant l'exécution est reprise dès l'étape suivante
  return ' Données de création à saisir dans le formulaire (garde ces variables telles quelles dans les étapes, elles sont remplacées à l’exécution) : ' + l.map(r => `${r.label || r.name} = {{data.creation_${r.name}}}`).join(' ; ') + '.';
}
/** Variables d'exécution (fusionnées dans {{data.*}}) : {{data.creation_nom}}… */
async function yopCreateVars() {
  const { yopCreate } = await chrome.storage.local.get('yopCreate');
  const out = {}; (Array.isArray(yopCreate) ? yopCreate : []).forEach(r => { if (r && r.name && r.value !== '' && r.value != null) out['creation_' + r.name] = { value: String(r.value), secret: false }; });
  return out;
}
/** Contexte ajouté aux prompts d'agents quand un compte doit être créé. */
/** 🪟 Création en overlay (réglage du 📧) : reprise par la conception des cas ET par l'exécution. */
async function yopOverlayContext() {
  let ov = ''; try { const { sxOverlay } = await chrome.storage.local.get('sxOverlay'); if (sxOverlay && sxOverlay.on) ov = `\nCRÉATION DE COMPTE EN OVERLAY : le site n'a pas de page de formulaire ; la création se fait dans une fenêtre superposée${sxOverlay.opener ? ' ouverte par « ' + sxOverlay.opener + ' »' : ''}, écran par écran (${String(sxOverlay.screens || '').split(/\n+/).filter(Boolean).map((l, i) => 'écran ' + (i + 1) + ' : ' + l.trim()).join(' ; ')}). Une étape par écran rempli puis « Continuer » ; rester dans l'overlay ; carte de fidélité saisie seulement si {{data.creation_carte_fidelite}} existe, sinon option sans carte.`; } catch (_) { ov = ''; }
  return ov;
}
async function yopCreateContext() {
  const m = await yopCreateVars(); const k = Object.keys(m);
  const ov = await yopOverlayContext();
  if (!k.length) return ov;
  return ov + '\nDONNÉES DE CRÉATION DE COMPTE (variables {{data.creation_<champ>}} pour tout formulaire d’inscription ; dans les étapes, écris la VARIABLE et non la valeur : elle est remplacée à l’exécution et peut être modifiée pendant le test) : ' + k.map(n => `{{data.${n}}} (actuellement ${m[n].value})`).join(' ; ');
}

/** Bloc de consignes pour les agents (conception + exécution). */
const YOP_DESIGN_HINT = `\nCOMPTES DE TEST JETABLES (yopmail) : pour tout cas de création de compte / inscription, utilise l'adresse {{yopmail.email}} et le mot de passe {{yopmail.password}} (générés automatiquement à l'exécution, une identité par exécution). Si un e-mail de confirmation est attendu, ajoute une étape « Ouvrir la boîte {{yopmail.inbox}} et cliquer sur le lien de confirmation du dernier e-mail », puis une étape de retour sur le site pour se connecter avec ces identifiants.`;


/** Types de compte à créer sur le site : particulier (yopmail), professionnel, Apple, Google.
 *  Apple / Google : l'authentification se fait sur la page du fournisseur ; l'agent ne saisit jamais d'identifiants là-bas (need_human). */
/** Libellé de bouton configuré (Options → Connexion) ; vide si authbtn.js n'est pas chargé. */
const AB = (type, kind) => (typeof authBtnSync === 'function' ? authBtnSync(type, kind) : '');
const abTxt = (type) => { const c = AB(type, 'create'), s = AB(type, 'createSubmit'); return (c ? ` Le bouton de création de compte s'appelle « ${c} »` : '') + (s && s !== c ? ` et celui qui valide le formulaire « ${s} »` : '') + (c ? '.' : ''); };
const ACCOUNT_TYPES = [
  { id: 'client', icon: '👤', label: 'Particulier (e-mail yopmail)', help: 'Inscription classique avec une adresse jetable yopmail et confirmation par e-mail.',
    request: (o = {}) => "Créer un compte client sur le site avec l'adresse {{yopmail.email}} et le mot de passe {{yopmail.password}}," + abTxt('client') + " Valider l'e-mail de confirmation reçu dans la boîte {{yopmail.inbox}}, puis se connecter avec ce nouveau compte et vérifier l'accès à l'espace client." + (o.fields ? yopCreateLine(o.fields, 'client') : '') },
  { id: 'pro', icon: '🏢', label: 'Professionnel', help: 'Inscription via le parcours professionnel du site (raison sociale, SIRET…), avec une adresse yopmail. Renseigne des valeurs de test fictives ci-dessous si le site les contrôle.',
    request: (o = {}) => "Créer un compte PROFESSIONNEL sur le site (parcours « professionnel » / « entreprise », pas le formulaire particulier) avec l'adresse {{yopmail.email}} et le mot de passe {{yopmail.password}}"
      + (o.company ? `, raison sociale « ${o.company} »` : '') + (o.siret ? `, SIRET ${o.siret}` : '')
      + "." + abTxt('pro') + (o.fields ? yopCreateLine(o.fields, 'pro') : '') + " Pour tout autre champ professionnel (adresse…), utilise uniquement les valeurs du champ Données du cas ; si elles manquent, demande-les. Valider l'e-mail de confirmation reçu dans la boîte {{yopmail.inbox}}, se connecter, puis vérifier que l'espace connecté est bien celui d'un compte professionnel (libellés, accès pro)." },
  { id: 'google', icon: '🔵', label: 'Google', help: 'Bouton « Continuer avec Google ». La connexion Google (e-mail, mot de passe, validation en 2 étapes) reste à faire par toi, avec un compte Google de test dédié : l’agent s’arrête à ce moment puis reprend.',
    request: () => "Créer un compte sur le site avec le bouton « " + (AB('google', 'create') || 'Continuer avec Google') + " » (ou « Se connecter avec Google »). Dès que la fenêtre ou la page d'authentification Google s'ouvre, NE SAISIS AUCUN identifiant ni mot de passe : renvoie need_human pour que la testeuse se connecte elle-même avec un compte Google de test. Une fois revenu sur le site, vérifier que le compte est créé et connecté (nom ou e-mail affiché, accès à l'espace client)." },
  { id: 'apple', icon: '🍎', label: 'Apple', help: 'Bouton « Continuer avec Apple ». La connexion Apple (identifiant Apple, code de validation) reste à faire par toi, avec un identifiant Apple de test : l’agent s’arrête à ce moment puis reprend.',
    request: () => "Créer un compte sur le site avec le bouton « " + (AB('apple', 'create') || 'Continuer avec Apple') + " » (ou « Se connecter avec Apple »). Dès que la fenêtre ou la page d'authentification Apple s'ouvre, NE SAISIS AUCUN identifiant ni mot de passe : renvoie need_human pour que la testeuse se connecte elle-même avec un identifiant Apple de test. Si Apple propose de masquer l'e-mail, laisse le choix à la testeuse. Une fois revenu sur le site, vérifier que le compte est créé et connecté (nom ou e-mail affiché, accès à l'espace client)." }
];

/** Le texte (titre, préconditions, étapes) décrit-il une création de compte / inscription ? Sert à ajouter les consignes dédiées à tout le cas. */
function isAccountCreationText(t) {
  return /cr[ée]ation de compte|cr[ée]er (un |son |mon |le )?compte|inscri(re|ption|s-?toi|vez)|s['’]inscrire|nouveau compte|nouveau client|ouvrir un compte|compte pro|yopmail|\{\{yopmail\./i.test(String(t || ''));
}
