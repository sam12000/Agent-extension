// 👥 Mode équipe : paramètres communs verrouillés, modifiables uniquement par l'administratrice.
// Source de la configuration d'équipe, par ordre de priorité :
//   1. politique Chrome Enterprise (chrome.storage.managed, clé « teamConfig ») — non modifiable par les postes ;
//   2. fichier team-config.json placé dans le dossier de l'extension partagée ;
//   3. version plus récente publiée à l'URL de mise à jour indiquée dans ce fichier (lecture GET, facultatif).
// Les membres gardent la main sur leurs paramètres PERSONNELS (clés API, jetons Jira/Figma/n8n, comptes de test,
// mémoire, dossier de dépôt). Les paramètres d'équipe sont réappliqués à chaque ouverture.
// ⚠️ Garde-fou d'organisation, pas une protection cryptographique : une personne qui modifie elle-même les fichiers
// de l'extension peut le contourner. Pour un verrouillage strict, déployer via une politique Chrome Enterprise.

const TEAM_FIELDS = {
  agentsCfg: { except: ['activeId'] },                     // agents, prompts, sites (l'agent sélectionné reste libre)
  scope: { all: true },                                    // domaines autorisés
  jira: { only: ['site', 'auth'] },
  n8n: { only: ['enabled', 'baseUrl', 'pollJobs', 'sendResults', 'inbox'] },
  figma: { only: ['teamId', 'visual', 'coherence'] },
  llm: { only: ['provider', 'anthropicModel', 'geminiModel', 'openaiModel', 'mistralModel', 'customBaseUrl', 'customAuth', 'customModel', 'customQuery', 'execProvider', 'execModel'] },
  resultsStore: { only: ['auto'] },
  a11yCfg: { all: true }                                   // référentiel d'accessibilité de l'équipe
};
const TEAM_ADMIN_HOURS = 8;

function teamPick(key, value) {
  const spec = TEAM_FIELDS[key]; if (!spec || value == null) return undefined;
  if (spec.all) return JSON.parse(JSON.stringify(value));
  const out = {};
  if (spec.only) spec.only.forEach(k => { if (k in value) out[k] = value[k]; });
  else Object.keys(value).forEach(k => { if (!(spec.except || []).includes(k)) out[k] = value[k]; });
  return JSON.parse(JSON.stringify(out));
}
/** Superpose les valeurs d'équipe sur les valeurs locales (les champs personnels sont conservés). */
function teamOverlay(key, local, team) {
  if (team === undefined) return local;
  const spec = TEAM_FIELDS[key];
  if (spec.all) return JSON.parse(JSON.stringify(team));
  return { ...(local || {}), ...JSON.parse(JSON.stringify(team)) };
}

let _teamCache;
// Une seule lecture à la fois : au démarrage du panneau, une dizaine de modules la demandent en même temps
let _teamPromise = null;
async function getTeamConfig(refresh) {
  if (_teamCache !== undefined && !refresh) return _teamCache;
  if (_teamPromise && !refresh) return _teamPromise;
  _teamPromise = _readTeamConfig();
  try { return await _teamPromise; } finally { _teamPromise = null; }
}
async function _readTeamConfig() {
  let cfg = null, source = null;
  try {
    if (chrome.storage.managed) {
      const m = await chrome.storage.managed.get('teamConfig');
      if (m && m.teamConfig) { cfg = typeof m.teamConfig === 'string' ? JSON.parse(m.teamConfig) : m.teamConfig; source = 'politique Chrome Enterprise'; }
    }
  } catch (_) { /* pas de politique */ }
  if (!cfg) {
    try { const r = await fetch(chrome.runtime.getURL('team-config.json'), { cache: 'no-store' }); if (r.ok) { cfg = await r.json(); source = 'fichier team-config.json de l’extension'; } } catch (_) { /* pas de fichier : mode individuel */ }
  }
  if (cfg && cfg.format === 'qa-agent-team') {
    const { teamRemote } = await chrome.storage.local.get('teamRemote');
    if (teamRemote && teamRemote.teamId === cfg.teamId && (teamRemote.version || 0) > (cfg.version || 0) && teamRemote.adminHash && cfg.adminHash && teamRemote.adminHash.hash === cfg.adminHash.hash) {
      cfg = teamRemote; source += ' (mise à jour v' + teamRemote.version + ' depuis l’URL d’équipe)';
    }
    cfg._source = source;
  } else cfg = null;
  _teamCache = cfg;
  return cfg;
}

async function isTeamAdmin() {
  try { const { teamAdmin } = await chrome.storage.session.get('teamAdmin'); return !!(teamAdmin && teamAdmin.until > Date.now()); }
  catch (_) { return false; }
}
async function teamLocked() { return !!(await getTeamConfig()) && !(await isTeamAdmin()); }

/** Réapplique les paramètres d'équipe (sauf pendant une session administratrice). */
async function applyTeamConfig() {
  const team = await getTeamConfig();
  if (!team || await isTeamAdmin()) return false;
  const keys = Object.keys(team.settings || {}).filter(k => TEAM_FIELDS[k]);
  const local = await chrome.storage.local.get(keys);
  const upd = {};
  keys.forEach(k => {
    const merged = teamOverlay(k, local[k], teamPick(k, team.settings[k]));
    if (JSON.stringify(merged) !== JSON.stringify(local[k])) upd[k] = merged;
  });
  if (Object.keys(upd).length) await chrome.storage.local.set(upd);
  return true;
}

/** À appeler avant chaque écriture de paramètres : remet les valeurs d'équipe si l'utilisateur n'est pas admin. */
async function teamProtect(obj) {
  const team = await getTeamConfig();
  if (!team || await isTeamAdmin()) return obj;
  const out = { ...obj };
  Object.keys(out).forEach(k => { if (TEAM_FIELDS[k] && team.settings && team.settings[k] !== undefined) out[k] = teamOverlay(k, out[k], teamPick(k, team.settings[k])); });
  return out;
}

// ---------------- Mot de passe administratrice (PBKDF2-SHA-256) ----------------
const _hex = (buf) => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
async function teamHash(password, salt, iterations = 210000) {
  salt = salt || _hex(crypto.getRandomValues(new Uint8Array(16)));
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: new TextEncoder().encode(salt), iterations }, key, 256);
  return { salt, iterations, hash: _hex(bits) };
}
async function teamUnlock(password) {
  const team = await getTeamConfig();
  if (!team) throw new Error('Aucune configuration d’équipe');
  if (!team.adminHash) throw new Error('Cette configuration ne prévoit pas de déverrouillage (gérée par la politique de l’entreprise).');
  const h = await teamHash(password, team.adminHash.salt, team.adminHash.iterations);
  if (h.hash !== team.adminHash.hash) throw new Error('Mot de passe administratrice incorrect');
  await chrome.storage.session.set({ teamAdmin: { at: Date.now(), until: Date.now() + TEAM_ADMIN_HOURS * 3600e3 } });
  return true;
}
async function teamLockNow() { try { await chrome.storage.session.remove('teamAdmin'); } catch (_) { /* rien */ } await applyTeamConfig(); }

/** Construit team-config.json à partir des paramètres actuels (création ou nouvelle version). */
async function buildTeamConfig({ name, adminName, adminEmail, password, updateUrl }) {
  const prev = await getTeamConfig();
  if (prev && !(await isTeamAdmin())) throw new Error('Déverrouille d’abord en tant qu’administratrice.');
  if (!prev && !password) throw new Error('Choisis un mot de passe administratrice.');
  const local = await chrome.storage.local.get(Object.keys(TEAM_FIELDS));
  // Agents, prompts et sites : valeurs d'origine incluses même si elles n'ont jamais été modifiées
  if (!local.agentsCfg && typeof getAgentsConfig === 'function') local.agentsCfg = await getAgentsConfig();
  const settings = {};
  Object.keys(TEAM_FIELDS).forEach(k => { const v = teamPick(k, local[k]); if (v !== undefined) settings[k] = v; });
  // Membres autorisés (accès nominatif) : brouillon admin s'il existe, sinon ceux déjà publiés
  const draftMembers = await getMembersDraft();
  const members = Array.isArray(draftMembers) ? draftMembers : (prev && Array.isArray(prev.members) ? prev.members : []);
  const modulesDraft = await getModulesDraft();
  const modules = modulesDraft || (prev && prev.modules) || {};
  return {
    format: 'qa-agent-team',
    members,
    modules,
    access: { required: members.length > 0 },
    teamId: prev ? prev.teamId : 'team-' + _hex(crypto.getRandomValues(new Uint8Array(6))),
    name: name || (prev && prev.name) || 'Équipe QA',
    admin: { name: adminName || (prev && prev.admin && prev.admin.name) || '', email: adminEmail || (prev && prev.admin && prev.admin.email) || '' },
    version: ((prev && prev.version) || 0) + 1,
    updatedAt: new Date().toISOString(),
    updateUrl: updateUrl !== undefined ? updateUrl : (prev && prev.updateUrl) || '',
    adminHash: password ? await teamHash(password) : prev.adminHash,
    settings
  };
}

/** Récupère une version plus récente à l'URL d'équipe (GET) — appelé par le service worker. */
async function teamCheckUpdate() {
  const team = await getTeamConfig(true);
  if (!team || !team.updateUrl || !/^https:\/\//i.test(team.updateUrl)) return null;
  try {
    const r = await fetch(team.updateUrl, { cache: 'no-store' });
    if (!r.ok) return null;
    const nw = await r.json();
    if (nw.format !== 'qa-agent-team' || nw.teamId !== team.teamId || !nw.adminHash || nw.adminHash.hash !== team.adminHash.hash || (nw.version || 0) <= (team.version || 0)) return null;
    await chrome.storage.local.set({ teamRemote: nw });
    await getTeamConfig(true);
    await applyTeamConfig();
    return nw.version;
  } catch (_) { return null; }
}

/** Bandeau + verrouillage des champs d'une page d'options. `selectors` : champs d'équipe à désactiver. */
async function teamLockUI(selectors, bannerHost) {
  const team = await getTeamConfig();
  const admin = await isTeamAdmin();
  document.querySelectorAll('.team-banner').forEach(b => b.remove());
  if (!team) return { team: null, admin: false };
  const b = document.createElement('div');
  b.className = 'team-banner';
  b.style.cssText = `padding:10px 12px;border-radius:8px;margin:10px 0;font-size:13px;${admin ? 'background:#ecfdf5;border:1px solid #6ee7b7' : 'background:#f5f3ff;border:1px solid #c4b5fd'}`;
  const ex = (x) => String(x ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  b.innerHTML = admin
    ? `🔓 <b>Mode administratrice</b> — équipe « ${ex(team.name)} » (v${ex(team.version)}). Tes modifications restent locales tant que tu n’as pas publié une nouvelle version (Options → 👥 Équipe).`
    : `🔒 Paramètres gérés par l’équipe « ${ex(team.name)} » (v${ex(team.version)}${team.admin && team.admin.name ? ', administratrice : ' + ex(team.admin.name) : ''}). Seuls tes paramètres personnels sont modifiables. <a href="options.html#team">Déverrouiller</a>`;
  (bannerHost || document.body).prepend(b);
  const lock = () => document.querySelectorAll(selectors).forEach(el => { if (!admin) { el.disabled = true; el.title = 'Paramètre d’équipe (verrouillé)'; } });
  lock();
  if (!admin && !window.__teamObs) { window.__teamObs = new MutationObserver(lock); window.__teamObs.observe(document.body, { childList: true, subtree: true }); }
  return { team, admin };
}


// ---------------- Accès nominatif : membres autorisés par l'administratrice ----------------
// Chaque membre a un e-mail et un mot de passe personnel (jamais stocké en clair : PBKDF2 comme le mot de passe admin).
// Quand la liste n'est pas vide, l'extension demande une connexion avant tout usage.
// ⚠️ Même limite que le mode équipe : garde-fou côté poste, pas un verrou serveur.
const MEMBER_MIN_CODE = 8;
const MEMBER_SESSION_HOURS = 12;
const teamEsc = (x) => String(x ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const normEmail = (e) => String(e || '').trim().toLowerCase();

async function getMembersDraft() {
  try { const { teamMembersDraft } = await chrome.storage.local.get('teamMembersDraft'); return Array.isArray(teamMembersDraft) ? teamMembersDraft : null; }
  catch (_) { return null; }
}
async function teamMembers() { const t = await getTeamConfig(); return (t && Array.isArray(t.members)) ? t.members : []; }

/** Ajoute un membre au brouillon (publié avec la prochaine version). Réservé à l'administratrice. */
async function addTeamMember({ name, email, code }) {
  if ((await getTeamConfig()) && !(await isTeamAdmin())) throw new Error('Réservé à l’administratrice.');
  const e = normEmail(email);
  if (!name || !name.trim()) throw new Error('Nom obligatoire.');
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)) throw new Error('Adresse e-mail invalide.');
  if (!code || code.length < MEMBER_MIN_CODE) throw new Error(`Mot de passe : ${MEMBER_MIN_CODE} caractères minimum.`);
  const draft = (await getMembersDraft()) || (await teamMembers()).map(m => ({ ...m }));
  if (draft.some(m => normEmail(m.email) === e)) throw new Error('Cette adresse est déjà autorisée.');
  draft.push({ name: name.trim(), email: e, code: await teamHash(code) });
  await chrome.storage.local.set({ teamMembersDraft: draft });
  return draft.length;
}
/** Retire un membre du brouillon (effectif après publication). */
async function removeTeamMember(email) {
  if ((await getTeamConfig()) && !(await isTeamAdmin())) throw new Error('Réservé à l’administratrice.');
  const draft = ((await getMembersDraft()) || (await teamMembers())).filter(m => normEmail(m.email) !== normEmail(email));
  await chrome.storage.local.set({ teamMembersDraft: draft });
  return draft.length;
}

async function memberLogin(email, code) {
  const e = normEmail(email);
  const m = (await teamMembers()).find(x => normEmail(x.email) === e);
  if (!m || !m.code || !code) throw new Error('E-mail ou mot de passe incorrect.');
  const h = await teamHash(code, m.code.salt, m.code.iterations);
  if (h.hash !== m.code.hash) throw new Error('E-mail ou mot de passe incorrect.');
  await chrome.storage.session.set({ memberSession: { email: e, name: m.name, until: Date.now() + MEMBER_SESSION_HOURS * 3600e3 } });
  return { email: e, name: m.name };
}
async function memberLogout() { try { await chrome.storage.session.remove('memberSession'); } catch (_) { /* rien */ } }

/** { open: true } si aucune connexion requise (ou admin déverrouillée), { email, name } si membre connecté, null sinon. */
async function currentMember() {
  const team = await getTeamConfig();
  if (!team || !team.access || !team.access.required) return { open: true };
  if (await isTeamAdmin()) return { open: true, admin: true };
  try {
    const { memberSession } = await chrome.storage.session.get('memberSession');
    if (!memberSession || memberSession.until <= Date.now()) return null;
    // Retiré de la liste dans une version plus récente : la session tombe
    const still = (team.members || []).some(m => normEmail(m.email) === memberSession.email);
    return still ? memberSession : null;
  } catch (_) { return null; }
}

/** Bloc de connexion (e-mail + mot de passe) : membres autorisés, et déverrouillage administratrice. */
function loginCardHTML(p, teamName) {
  return `<div style="font-weight:700;font-size:15px;margin-bottom:4px">🔐 Connexion</div>
  <div style="font-size:12.5px;color:#666;margin-bottom:8px">Équipe « ${teamEsc(teamName)} » : accès réservé aux personnes autorisées par l’administratrice.</div>
  <form id="${p}Form" style="display:flex;flex-direction:column;gap:4px">
    <label style="margin:6px 0 0">E-mail</label>
    <input id="${p}Email" type="email" autocomplete="username" required style="width:100%;box-sizing:border-box">
    <label style="margin:6px 0 0">Mot de passe</label>
    <input id="${p}Pw" type="password" autocomplete="current-password" required style="width:100%;box-sizing:border-box">
    <button type="submit" style="background:#7c3aed;color:#fff;margin-top:8px">Se connecter</button>
    <div id="${p}Err" style="color:#b91c1c;font-size:13px;min-height:16px"></div>
  </form>
  <details style="margin-top:10px;font-size:12.5px"><summary>Administratrice : déverrouiller</summary>
    <form id="${p}AdmForm" style="display:flex;gap:6px;margin-top:6px">
      <input id="${p}AdmPw" type="password" placeholder="Mot de passe administratrice" autocomplete="current-password" style="flex:1;box-sizing:border-box">
      <button type="submit" style="background:#fff;color:#1d1d1d;border:1px solid #ccc;margin-top:0">Déverrouiller</button>
    </form>
    <div id="${p}AdmErr" style="color:#b91c1c;font-size:13px"></div>
  </details>`;
}
/** Branche les formulaires du bloc de connexion. onOk() est appelé après une connexion réussie. */
function bindLoginCard(p, onOk) {
  const f = document.getElementById(p + 'Form');
  f.onsubmit = async (e) => {
    e.preventDefault();
    try { await memberLogin(document.getElementById(p + 'Email').value, document.getElementById(p + 'Pw').value); onOk(); }
    catch (err) { document.getElementById(p + 'Err').textContent = err.message; }
  };
  const a = document.getElementById(p + 'AdmForm');
  a.onsubmit = async (e) => {
    e.preventDefault();
    try { await teamUnlock(document.getElementById(p + 'AdmPw').value); onOk(); }
    catch (err) { document.getElementById(p + 'AdmErr').textContent = err.message; }
  };
}

/** Accès nominatif : si des membres sont autorisés et que personne n'est connecté, un écran de connexion bloque l'extension.
 *  Renvoie true si l'accès est ouvert. */
async function teamGateUI() {
  if (await currentMember()) return true;
  const team = await getTeamConfig();
  if (document.getElementById('memberGate')) return false;
  const g = document.createElement('div');
  g.id = 'memberGate';
  g.style.cssText = 'position:fixed;inset:0;z-index:99999;background:#f5f6f8;display:flex;align-items:flex-start;justify-content:center;padding:24px 14px;overflow:auto;font:14px system-ui,sans-serif;color:#1d1d1d';
  g.innerHTML = `<div style="width:100%;max-width:340px;background:#fff;border:1px solid #e4e6eb;border-radius:12px;padding:18px;box-shadow:0 1px 3px rgba(16,24,40,.08)">${loginCardHTML('mg', team && team.name)}</div>`;
  document.body.appendChild(g);
  bindLoginCard('mg', () => location.reload());
  return false;
}

/** Page Options : tant que personne n'est connecté (et que l'accès est nominatif), seul le bloc de connexion est affiché. */
async function teamLoginPage() {
  const team = await getTeamConfig();
  if (!team || !team.access || !team.access.required) return true;
  if (await currentMember()) {
    const me = await currentMember();
    if (me && me.email) {
      const bar = document.createElement('div');
      bar.id = 'loginBar';
      bar.style.cssText = 'background:#ecfdf5;border:1px solid #6ee7b7;border-radius:10px;padding:8px 12px;margin:10px 0;font-size:13px;display:flex;justify-content:space-between;align-items:center;gap:8px';
      bar.innerHTML = `<span>✅ Connecté : <b>${teamEsc(me.name)}</b> (${teamEsc(me.email)})</span><button id="loginOut" type="button" style="background:#fff;color:#1d1d1d;border:1px solid #ccc">Se déconnecter</button>`;
      document.body.insertBefore(bar, document.body.firstChild);
      document.getElementById('loginOut').onclick = async () => { await memberLogout(); location.reload(); };
    }
    return true;
  }
  const card = document.createElement('div');
  card.id = 'loginBlock';
  card.style.cssText = 'background:#fff;border:2px solid #7c3aed;border-radius:12px;padding:18px;margin:16px auto;max-width:360px;box-shadow:0 1px 3px rgba(16,24,40,.08)';
  card.innerHTML = loginCardHTML('lb', team.name);
  document.body.insertBefore(card, document.body.firstChild);
  document.body.dataset.loginLocked = '1';
  [...document.body.children].forEach(el => { if (el !== card && el.tagName !== 'SCRIPT' && el.id !== 'memberGate') el.style.display = 'none'; });
  bindLoginCard('lb', () => location.reload());
  return false;
}

// ---------------- Modules visibles (choisis par l'administratrice) ----------------
// Tout est visible par défaut. L'administratrice (déverrouillée) voit toujours tout : elle peut ainsi réactiver un module.
const MODULE_LABELS = {
  tc: '📋 Ticket → cas de test', jira: '🔎 Jira (lecture)', learn: '🎬 Apprendre par démonstration', models: '📚 Modèles',
  scn: '🗂 Scénarios', run: '🧪 Chat libre', perf: '⏱ Performance (test exploratoire)', e2e: '🔗 Test E2E (parcours multi-squads)', ver: '🔀 Comparaison de versions', build: '🧱 Construire un scénario', tabs: '🪟 Multi-onglets', pin: '📌 Épingler l’agent à l’onglet', aide: '❓ Aide et manuel',
  a11y: '♿ Accessibilité', legal: '⚖️ Juridique e-commerce', cyber: '🛡 Cyber (failles de sécurité)', mockapi: '🪄 Mock API (simulation des appels)', explo: '🔭 Exploratoire (normes générales)', playwright: '🎭 Playwright (exports)', vitesse: '⚡ Vitesse d’exécution', profils: '👤 Profils de connexion', figma: '🎨 Figma', n8n: '🔌 Automatisation n8n',
  depot: '💾 Dépôt local', memory: '🧠 Mémoire des tests', agents: '🤖 Agents, sites et comptes',
  mecanicien: '🔧 Mécanicien (diagnostic et correctifs)', pagectl: '🎯 Contrôles par page', scout: '🧭 L’Explorateur (agent explorateur)',
  tracking: '🏷 Tracking', ihm: '🎨 IHM (maquette Figma)', yop: '📧 Comptes de test', tags: '📑 Pages testées', mock: '🧪 Mock réseau', analyste: '🔬 Analyste QA (analyse de bug)', alm: '📋 QA-ALM'
};
async function getModulesDraft() {
  try { const { teamModulesDraft } = await chrome.storage.local.get('teamModulesDraft'); return teamModulesDraft && typeof teamModulesDraft === 'object' ? teamModulesDraft : null; }
  catch (_) { return null; }
}
/** true si le module doit être affiché pour la personne connectée. */
/** Mes modules affichés (Options → 🧩 Mes modules) : choix personnel, appliqué aussitôt, aussi pour l'administratrice. */
async function getMyModules() { try { const { myModules } = await chrome.storage.local.get('myModules'); return myModules && typeof myModules === 'object' ? myModules : {}; } catch (_) { return {}; } }
async function moduleOn(key) {
  if ((await getMyModules())[key] === false) return false; // masqué par moi-même (admin comprise)
  const team = await getTeamConfig();
  if (!team || !team.modules || team.modules[key] === undefined) return true;
  if (await isTeamAdmin()) return true;
  return team.modules[key] !== false;
}
