// Ressources d’apprentissage du site à tester : fichiers importés par la testeuse (txt, md, csv, json, html…)
// qui décrivent les mécanismes et fonctions du site (parcours, règles métier, libellés, messages d’erreur).
// Ils sont lus par l’agent : conception des cas, exécution, mécanicien et parcours smoke.
// Stockage : chrome.storage.local « knowledge » (dans ce navigateur uniquement). Aucun envoi ailleurs que vers le modèle choisi.

const KNOW_KEY = 'knowledge';
const KNOW_EXT = ['txt', 'md', 'csv', 'json', 'html', 'htm', 'feature', 'yaml', 'yml'];
const KNOW_MAX_FILE = 200 * 1024;      // taille max d’un fichier
const KNOW_MAX_TOTAL = 3 * 1024 * 1024; // total stocké

async function listKnowledge() {
  try { const r = await chrome.storage.local.get(KNOW_KEY); return Array.isArray(r[KNOW_KEY]) ? r[KNOW_KEY] : []; }
  catch (_) { return []; }
}

/** Importe des fichiers. Renvoie { added, rejected } ; un fichier refusé ne bloque pas les autres. */
async function addKnowledgeFiles(files, kind) {
  const list = await listKnowledge();
  let total = list.reduce((n, x) => n + (x.size || 0), 0);
  const added = [], rejected = [];
  for (const f of Array.from(files || [])) {
    const ext = (f.name.split('.').pop() || '').toLowerCase();
    if (!KNOW_EXT.includes(ext)) { rejected.push({ name: f.name, reason: 'format non lisible (' + (ext || 'sans extension') + ')' }); continue; }
    if (f.size > KNOW_MAX_FILE) { rejected.push({ name: f.name, reason: 'fichier trop volumineux (max 200 Ko)' }); continue; }
    if (total + f.size > KNOW_MAX_TOTAL) { rejected.push({ name: f.name, reason: 'espace de ressources plein (max 3 Mo)' }); continue; }
    const text = await f.text();
    const item = { id: 'k' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), name: f.name, ext, size: f.size, text, at: new Date().toLocaleString((self.qaLoc ? self.qaLoc() : 'fr-FR')), ...(kind ? { kind } : {}) };
    list.push(item); total += f.size; added.push(item);
  }
  if (added.length) await chrome.storage.local.set({ [KNOW_KEY]: list });
  return { added, rejected };
}

async function removeKnowledge(id) {
  const list = (await listKnowledge()).filter(x => x.id !== id);
  await chrome.storage.local.set({ [KNOW_KEY]: list });
}

/** Bloc de contexte transmis au modèle (vide s’il n’y a aucune ressource). */
// ---------- Consignes de la testeuse (mises à jour proposées par le Mécanicien pour éviter les blocages) ----------
// Stockage : chrome.storage.local « userRules ». Portée : tous · smoke (parcours smoke) · libre (scénario libre) · agents.
// Type : consigne (règle à respecter) · popin (libellé du bouton qui ferme une popin bloquante, cliqué par le parcours smoke).
const RULE_PORTEES = ['tous', 'smoke', 'libre', 'agents'];
async function listUserRules() {
  try { const r = await chrome.storage.local.get('userRules'); return Array.isArray(r.userRules) ? r.userRules : []; }
  catch (_) { return []; }
}
async function addUserRules(list) {
  const cur = await listUserRules();
  const now = new Date().toISOString();
  const keys = new Set(cur.map(r => r.portee + '|' + r.texte.toLowerCase()));
  const fresh = [];
  (list || []).forEach((r, i) => {
    const texte = String((r && r.texte) || '').trim().slice(0, 300);
    const portee = RULE_PORTEES.includes(r && r.portee) ? r.portee : 'tous';
    const key = portee + '|' + texte.toLowerCase();
    if (!texte || keys.has(key)) return;
    keys.add(key);
    fresh.push({ id: 'R-' + Date.now().toString(36) + i, portee, type: r.type === 'popin' ? 'popin' : 'consigne', texte, explication: String(r.explication || '').slice(0, 300), at: now, source: 'mécanicien' });
  });
  if (fresh.length) await chrome.storage.local.set({ userRules: cur.concat(fresh) });
  return fresh.length;
}
async function removeUserRule(id) {
  const cur = await listUserRules();
  await chrome.storage.local.set({ userRules: cur.filter(r => r.id !== id) });
}
async function rulesContext() {
  const rules = await listUserRules();
  if (!rules.length) return '';
  return '## CONSIGNES DE LA TESTEUSE (à respecter pour éviter les blocages)\n' +
    rules.map(r => `- [${r.portee}${r.type === 'popin' ? ' · popin' : ''}] ${r.texte}${r.explication ? ' — ' + r.explication : ''}`).join('\n') + '\n\n';
}

async function knowledgeContext(maxChars = 12000, opts = {}) {
  const on = (k) => opts[k] !== false; // opts : { rules, funcs, files } — tout actif par défaut (réglé dans Options › Base de connaissances)
  const rules = on('rules') ? await rulesContext() : '';
  const funcs = on('funcs') ? await functionsContext() : '';
  const list = on('files') ? await listKnowledge() : [];
  if (!list.length) return rules + funcs;
  let out = rules + funcs;
  const rep = list.filter(x => x.kind === 'reperage');
  if (rep.length) {
    out += '## APPRENTISSAGE : ARBORESCENCE DU SITE (repérage — SOURCE PRIORITAIRE à la rédaction ET à l’exécution)\n'
      + 'RÈGLES : (1) Appuie-toi D’ABORD sur cette arborescence : rédaction = construis les parcours rubrique → page à partir d’elle ; exécution = rejoins la page par la rubrique connue (menu, liens « mène à »), et si l’information ou le statut cherché n’est pas sur la page, retourne en arrière ou ouvre la rubrique indiquée ici. (2) Si la rubrique ou la page voulue n’y figure PAS (ou si elle est introuvable sur le site réel), ne t’arrête pas : fais l’exploration logique habituelle (menu, liens visibles, recherche, bon sens du parcours) comme tu le ferais sans apprentissage, sans inventer d’URL ; note simplement que ce chemin n’était pas appris. (3) Une page apprise absente du site réel = constat à signaler.\n';
    for (const k of rep) { const b = `\n### ${k.name}\n${k.text.slice(0, 6000)}\n`; if (out.length + b.length > Math.max(maxChars * 0.6, 4500)) break; out += b; }
    out += '\n';
  }
  out += '## RESSOURCES D’APPRENTISSAGE DU SITE (importées par la testeuse : mécanismes et fonctions à respecter)\n';
  for (const k of list.filter(x => x.kind !== 'reperage')) {
    const block = `\n### ${k.name}\n${k.text}\n`;
    if (out.length + block.length > maxChars) {
      const room = maxChars - out.length - 40;
      if (room > 200) out += block.slice(0, room) + '\n[… ressource tronquée]\n';
      break;
    }
    out += block;
  }
  return out;
}


// ---------- 🧭 Repérage du site : architecture (pages, rubriques, liens) alimentée à la main, par import ou depuis le module 🔭 Exploratoire › Site ----------
/** Texte d'architecture (arborescence par rubrique) à partir du résultat d'une exploration de site (exploRunSite). */
function siteMapText(r) {
  const pages = (r.pages || []).filter(p => !p.error && p.url);
  const rel = (u) => { try { const x = new URL(u); return (x.pathname || '/') + (x.search ? x.search.slice(0, 40) : ''); } catch (_) { return u; } };
  let origin = ''; try { origin = new URL(r.start).origin; } catch (_) { /* ignoré */ }
  const groups = {};
  pages.forEach(p => { const path = rel(p.url); const seg = '/' + (path.split('/')[1] || ''); (groups[seg] = groups[seg] || []).push({ p, path }); });
  let out = `Site : ${origin}\nExploré le ${new Date(r.at || Date.now()).toLocaleString((self.qaLoc ? self.qaLoc() : 'fr-FR'))} · ${pages.length} page(s)${r.truncated ? ' (exploration limitée : d’autres pages existent)' : ''}\n`;
  Object.keys(groups).sort().forEach(seg => {
    out += `\nRubrique ${seg}\n`;
    groups[seg].forEach(({ p, path }) => {
      const f = p.facts || {};
      const links = (f.internal || []).map(rel).filter(x => x !== path).slice(0, 10);
      out += `- ${path} — « ${String(p.title || f.title || '').slice(0, 80)} »${f.forms ? ` · ${f.forms} formulaire(s)` : ''}${links.length ? `\n    mène à : ${links.join(', ')}` : ''}\n`;
    });
  });
  return out.slice(0, 14000);
}
/** Convertit une liste d'URL (une par ligne) ou un texte libre en texte d'architecture lisible. */
function siteMapFromUrls(text) {
  const urls = String(text || '').split(/\r?\n/).map(x => x.trim()).filter(x => /^https?:\/\//i.test(x));
  if (urls.length < 2) return String(text || '').trim();
  const g = {}; let origin = '';
  urls.forEach(u => { try { const x = new URL(u); origin = origin || x.origin; const seg = '/' + (x.pathname.split('/')[1] || ''); (g[seg] = g[seg] || []).push(x.pathname + x.search); } catch (_) { /* ignoré */ } });
  return `Site : ${origin}\n` + Object.keys(g).sort().map(s => `\nRubrique ${s}\n` + g[s].map(p => '- ' + p).join('\n')).join('\n');
}
/** 🔔 Notification : apprentissage terminé ET pris en compte (bandeau dans la page + notification du navigateur). */
function learnNotify(item, total) {
  const msg = `Apprentissage terminé et pris en compte : « ${item.name} » (${total} repérage(s) actif(s)). L’agent suivra cette arborescence à la rédaction et à l’exécution des tests.`;
  try {
    if (typeof document !== 'undefined' && document.body) {
      const t = document.createElement('div'); t.setAttribute('role', 'status'); t.textContent = '🧠✔ ' + msg;
      t.style.cssText = 'position:fixed;left:8px;right:8px;bottom:12px;z-index:99999;background:#059669;color:#fff;padding:10px 14px;border-radius:10px;font-size:13px;box-shadow:0 4px 16px rgba(0,0,0,.3);cursor:pointer';
      t.onclick = () => t.remove(); document.body.appendChild(t); setTimeout(() => t.remove(), 9000);
    }
  } catch (_) { /* bandeau indisponible */ }
  try { if (typeof chrome !== 'undefined' && chrome.notifications) chrome.notifications.create('qa-learn-' + Date.now(), { type: 'basic', iconUrl: 'icons/icon128.png', title: '🧠 Apprentissage terminé', message: msg.slice(0, 250) }); } catch (_) { /* notifications indisponibles */ }
}
/** Nombre de repérages actifs (pour indiquer qu'ils sont pris en compte). */
async function learnActiveCount() { try { return (await listKnowledge()).filter(x => x.kind === 'reperage').length; } catch (_) { return 0; } }

/** Ajoute (ou met à jour, même nom) un repérage dans la base d'apprentissage. */
async function addSiteMap(name, text, source, extra) {
  text = String(text || '').trim(); name = String(name || '').trim() || 'Repérage du site';
  if (!text) throw new Error('Repérage vide.');
  if (text.length > KNOW_MAX_FILE) text = text.slice(0, KNOW_MAX_FILE);
  const list = (await listKnowledge()).filter(x => !(x.kind === 'reperage' && x.name === name));
  const total = list.reduce((n, x) => n + (x.size || 0), 0);
  if (total + text.length > KNOW_MAX_TOTAL) throw new Error('Espace d’apprentissage plein (max 3 Mo) : retire une ressource.');
  list.push({ id: 'k' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), name, ext: 'txt', size: text.length, text, at: new Date().toLocaleString((self.qaLoc ? self.qaLoc() : 'fr-FR')), kind: 'reperage', source: source || 'saisie', ...(extra || {}) });
  await chrome.storage.local.set({ [KNOW_KEY]: list });
  const item = list[list.length - 1];
  learnNotify(item, list.filter(x => x.kind === 'reperage').length);
  return item;
}
/** Interface Options › Apprentissage : ajout d'un repérage (saisie, import, URL), liste et suppression. */
function renderSiteMapBox(box) {
  if (!box) return;
  box.textContent = '';
  const mk = (tag, css, txt) => { const e = document.createElement(tag); if (css) e.style.cssText = css; if (txt) e.textContent = txt; return e; };
  const hint = mk('div', 'font-size:12px;margin-bottom:6px', 'Alimente la compréhension du site : architecture, rubriques, pages clés, URL (une par ligne ou arborescence libre). Ces repérages sont lus par l’agent à chaque conception et exécution pour savoir où aller. Tu peux aussi les créer depuis 🔭 Exploratoire › Site (bouton « 🧠 Alimenter l’apprentissage »).');
  const name = mk('input'); name.placeholder = 'Nom (ex. Architecture du site)'; name.style.cssText = 'width:100%;margin-bottom:4px';
  const ta = mk('textarea'); ta.rows = 6; ta.style.cssText = 'width:100%;font-family:monospace;font-size:12px'; ta.placeholder = 'Rubrique /courses\n- /courses/panier — Panier\n- /courses/livraison — Choix du mode de livraison\n\n(ou colle une liste d’URL, une par ligne)';
  const file = mk('input'); file.type = 'file'; file.accept = '.txt,.md,.csv,.json,.html,.htm,.xml,.yaml,.yml'; file.style.cssText = 'margin:4px 0';
  const msg = mk('div', 'font-size:12px;margin:6px 0');
  const add = mk('button', '', '➕ Ajouter ce repérage'); add.type = 'button';
  const listEl = mk('ul', 'font-size:13px;padding-left:18px');
  const refresh = async () => {
    const reps = (await listKnowledge()).filter(x => x.kind === 'reperage');
    listEl.textContent = '';
    if (!reps.length) listEl.appendChild(mk('li', '', 'Aucun repérage enregistré.'));
    reps.forEach(x => {
      const li = mk('li'); li.appendChild(mk('span', '', `${x.name} (${Math.round(x.size / 1024 * 10) / 10} Ko · ${x.source || 'saisie'} · ${x.at}) `));
      const del = mk('button', '', '🗑'); del.type = 'button'; del.title = 'Supprimer ce repérage (irréversible)';
      del.onclick = async () => { await removeKnowledge(x.id); refresh(); };
      li.appendChild(del); listEl.appendChild(li);
    });
  };
  file.onchange = async () => { const f = file.files[0]; if (!f) return; if (f.size > KNOW_MAX_FILE) { msg.textContent = '⚠ Fichier trop volumineux (max 200 Ko).'; file.value = ''; return; } ta.value = await f.text(); if (!name.value) name.value = f.name.replace(/\.[^.]+$/, ''); file.value = ''; };
  add.onclick = async () => { try { await addSiteMap(name.value, siteMapFromUrls(ta.value), 'saisie / import'); msg.textContent = '✔ Repérage ajouté : l’agent le lira dès la prochaine conception ou exécution.'; ta.value = ''; name.value = ''; refresh(); } catch (e) { msg.textContent = '⚠ ' + e.message; } };
  box.append(hint, name, ta, file, add, msg, listEl);
  refresh();
}

/** Interface : zone d’import, liste des ressources, suppression. */
function renderKnowledgeBox(box) {
  if (!box) return;
  box.textContent = '';
  const input = document.createElement('input');
  input.type = 'file'; input.multiple = true;
  input.accept = KNOW_EXT.map(e => '.' + e).join(',');
  const msg = document.createElement('div');
  msg.style.cssText = 'font-size:12px;margin:6px 0';
  const listEl = document.createElement('ul');
  listEl.style.cssText = 'font-size:13px;padding-left:18px';
  const refresh = async () => {
    const list = await listKnowledge();
    const total = list.reduce((n, x) => n + (x.size || 0), 0);
    listEl.textContent = '';
    if (!list.length) { const li = document.createElement('li'); li.textContent = 'Aucune ressource importée.'; listEl.appendChild(li); }
    list.forEach(k => {
      const li = document.createElement('li');
      const t = document.createElement('span'); t.textContent = `${k.name} (${Math.round(k.size / 1024 * 10) / 10} Ko · ${k.at}) `;
      const del = document.createElement('button'); del.type = 'button'; del.textContent = '🗑'; del.title = 'Retirer cette ressource';
      del.addEventListener('click', async () => { await removeKnowledge(k.id); refresh(); });
      li.append(t, del); listEl.appendChild(li);
    });
    msg.textContent = `${list.length} ressource(s) · ${Math.round(total / 1024)} Ko sur ${KNOW_MAX_TOTAL / 1024 / 1024} Mo`;
  };
  input.addEventListener('change', async () => {
    const r = await addKnowledgeFiles(input.files);
    input.value = '';
    await refresh();
    if (r.rejected.length) msg.textContent = '⚠ Non importé : ' + r.rejected.map(x => x.name + ' (' + x.reason + ')').join(' ; ');
  });
  const hint = document.createElement('div');
  hint.className = 'mut';
  hint.style.cssText = 'font-size:12px';
  hint.textContent = 'Formats : ' + KNOW_EXT.join(', ') + ' · 200 Ko max par fichier. Décris les mécanismes du site (parcours, règles, libellés, messages d’erreur) : ils guident la conception, l’exécution et le diagnostic.';
  box.append(hint, input, msg, listEl);
  refresh();
}

// ---------- Fonctions à apprendre : fiches par type + instructions d’exécution (lues par l’agent à chaque conception et exécution) ----------
const FUNC_TYPES = {
  connexion: { label: 'Connexion', guide: 'Utilise uniquement le compte de test défini (jamais un identifiant inventé). Vérifie l’état connecté (compte affiché) avant toute action qui en dépend. Ne montre jamais le mot de passe dans un constat ni dans un rapport. En cas d’échec, recopie le message affiché tel quel et arrête le parcours au lieu de réessayer en boucle.' },
  calcul: { label: 'Calcul', guide: 'Calcule la valeur attendue à partir des règles fournies (prix × quantité, remise, frais de port, seuils de livraison, arrondis) et écris la formule dans le constat. Compare à la valeur affichée sans arrondir plus que la règle ne l’indique ; un écart supérieur à 0,01 € (ou à la tolérance donnée) est une anomalie candidate, à valider.' },
  logique: { label: 'Logique de test', guide: 'Traduis chaque règle en condition (si… alors…). Pour chaque règle, couvre le cas nominal, la valeur limite (juste dedans), la valeur juste dehors et une combinaison de deux conditions. Un cas de test par règle, avec les données utilisées et le résultat attendu écrit avant l’exécution.' },
  exploratoire: { label: 'Test exploratoire', guide: 'Travaille avec une mission (charte) et une durée, dans le périmètre donné. Note chaque observation (action, résultat, doute) au fur et à mesure. Ne conclus pas PASS ou FAIL sans preuve : les comportements suspects deviennent des anomalies candidates à valider. Ne valide jamais de paiement ni de commande définitive.' },
  autre: { label: 'Autre fonction', guide: '' }
};
const FUNC_KEY = 'functionSheets';
// Fiche intégrée (non supprimable) : identification de la page de connexion. Lue par l’agent et le Smoke.
const BUILTIN_FUNC_SHEETS = [
  {
    id: 'B-connexion-page', type: 'connexion', nom: 'Identification de la page de connexion', integree: true,
    description: 'Localiser la véritable page de connexion d’un site avant toute tentative d’authentification.',
    regles: '1. À l’ouverture d’un site, examiner d’abord son en-tête (Header). 2. Rechercher prioritairement une icône utilisateur, personne ou profil. 3. Rechercher les libellés « Mon compte », « Mon espace », « Connexion », « Se connecter », « Login », « Sign in ». 4. Cliquer sur l’icône ou le lien du compte. 5. Attendre le chargement de la nouvelle page. 6. Vérifier qu’il s’agit bien d’une page d’authentification. 7. Identifier les champs e-mail et mot de passe uniquement après cette vérification. 8. Si l’icône n’est pas visible, examiner le menu principal, les menus déroulants et le pied de page. 9. Si plusieurs possibilités existent, privilégier le lien explicitement associé au compte utilisateur.',
    exemples: 'Interdictions : ne jamais confondre un formulaire de newsletter avec un formulaire de connexion ; ne jamais remplir un champ e-mail simplement parce qu’il est visible ; ignorer les blocs « Inscrivez-vous à notre newsletter » ; ne jamais cliquer sur « S’inscrire » pour une inscription commerciale ; ne jamais considérer une page comme authentifiée sans preuve de connexion. Apprentissage : page newsletter → ignorer et utiliser « Mon compte » de l’en-tête ; silhouette en haut à droite → cliquer et examiner ; page avec « E-mail » et « Mot de passe » → vérifier l’authentification avant de saisir ; aucun accès au compte identifiable → signaler « page de connexion introuvable » et arrêter, sans remplir un mauvais formulaire. Critères de validation : newsletter ignorée ; icône compte recherchée en premier ; page de connexion identifiée avant toute saisie ; aucune tentative de connexion sur un mauvais formulaire.',
    at: 'intégrée'
  }
];

async function listFunctionSheets() {
  try { const r = await chrome.storage.local.get(FUNC_KEY); return Array.isArray(r[FUNC_KEY]) ? r[FUNC_KEY] : []; }
  catch (_) { return []; }
}
async function addFunctionSheet(f) {
  const type = FUNC_TYPES[f && f.type] ? f.type : 'autre';
  const nom = String((f && f.nom) || '').trim().slice(0, 120);
  if (!nom) throw new Error('Donne un nom à la fonction (ex. « Connexion compte client »).');
  const sheet = {
    id: 'F-' + Date.now().toString(36),
    type, nom,
    description: String(f.description || '').trim().slice(0, 2000),
    regles: String(f.regles || '').trim().slice(0, 2000),
    exemples: String(f.exemples || '').trim().slice(0, 2000),
    at: new Date().toISOString()
  };
  const list = await listFunctionSheets();
  list.push(sheet);
  await chrome.storage.local.set({ [FUNC_KEY]: list });
  return sheet;
}
async function removeFunctionSheet(id) {
  const list = await listFunctionSheets();
  await chrome.storage.local.set({ [FUNC_KEY]: list.filter(x => x.id !== id) });
}
/** Bloc lu par l’agent : instructions d’exécution par type de fonction + fiches de la testeuse. */
async function functionsContext() {
  const sheets = BUILTIN_FUNC_SHEETS.concat(await listFunctionSheets());
  const types = Object.keys(FUNC_TYPES).filter(k => k !== 'autre' && FUNC_TYPES[k].guide);
  let out = '## FONCTIONS DU SITE : INSTRUCTIONS D’APPRENTISSAGE ET D’EXÉCUTION\n';
  types.forEach(k => { out += `- ${FUNC_TYPES[k].label} : ${FUNC_TYPES[k].guide}\n`; });
  if (sheets.length) {
    out += '\nFiches de fonctions fournies par la testeuse :\n';
    sheets.forEach(f => {
      out += `### ${(FUNC_TYPES[f.type] || FUNC_TYPES.autre).label} — ${f.nom}${f.integree ? ' (intégrée)' : ''}\n`;
      if (f.description) out += `Description : ${f.description}\n`;
      if (f.regles) out += `Règles : ${f.regles}\n`;
      if (f.exemples) out += `Exemples (entrée → attendu) : ${f.exemples}\n`;
    });
  }
  const { execCfg = {} } = await chrome.storage.local.get('execCfg').catch(() => ({}));
  if (execCfg.loginNotes) out += 'Consignes de la testeuse pour la page de connexion : ' + String(execCfg.loginNotes).slice(0, 1000) + '\n';
  const gxRules = (Array.isArray(execCfg.loginGuardExtra) ? execCfg.loginGuardExtra : []).filter(r => r && r.on !== false && r.value);
  if (gxRules.length) out += 'Règles supplémentaires de connexion (ajoutées par la testeuse) : ' + gxRules.slice(0, 20).map(r => (r.name ? r.name + ' : ' : '') + String(r.value).slice(0, 300)).join(' ; ') + '\n';
  return out + '\n';
}

/** Page Agents : formulaire de fiche (type, nom, description, règles, exemples) et liste des fiches. */
function renderFunctionBox(box) {
  if (!box) return;
  box.textContent = '';
  const mk = (tag, props = {}, text) => { const n = document.createElement(tag); Object.assign(n, props); if (text != null) n.textContent = text; return n; };
  const typeSel = mk('select');
  Object.keys(FUNC_TYPES).forEach(k => typeSel.appendChild(mk('option', { value: k }, FUNC_TYPES[k].label)));
  const guide = mk('div', { className: 'mut' }); guide.style.cssText = 'font-size:12px;margin:4px 0';
  const showGuide = () => { guide.textContent = FUNC_TYPES[typeSel.value].guide || 'Aucune consigne particulière pour ce type.'; };
  typeSel.addEventListener('change', showGuide); showGuide();
  const nom = mk('input', { type: 'text', placeholder: 'Nom (ex. Connexion compte client, Calcul frais de port)' });
  const desc = mk('textarea', { rows: 2, placeholder: 'Description : ce que fait la fonction sur le site' });
  const regles = mk('textarea', { rows: 3, placeholder: 'Règles : ex. « livraison offerte dès 60 € ; frais 4,90 € en dessous »' });
  const exemples = mk('textarea', { rows: 2, placeholder: 'Exemples (entrée → attendu) : ex. « panier 58 € → frais 4,90 € »' });
  const msg = mk('div', { className: 'mut' }); msg.style.cssText = 'font-size:12px;margin:4px 0';
  const add = mk('button', { type: 'button' }, '➕ Ajouter la fonction');
  const listEl = mk('ul'); listEl.style.cssText = 'font-size:13px;padding-left:18px';
  const refresh = async () => {
    const list = await listFunctionSheets();
    listEl.textContent = '';
    BUILTIN_FUNC_SHEETS.forEach(f => {
      const li = mk('li');
      li.append(mk('span', {}, `[${FUNC_TYPES[f.type].label}] ${f.nom} (intégrée, non supprimable)`));
      listEl.appendChild(li);
    });
    if (!list.length) listEl.appendChild(mk('li', {}, 'Aucune fonction ajoutée par la testeuse.'));
    list.forEach(f => {
      const li = mk('li');
      li.append(mk('span', {}, `[${FUNC_TYPES[f.type].label}] ${f.nom}`));
      const del = mk('button', { type: 'button' }, '🗑'); del.title = 'Retirer';
      del.addEventListener('click', async () => { await removeFunctionSheet(f.id); refresh(); });
      li.append(' ', del); listEl.appendChild(li);
    });
  };
  add.addEventListener('click', async () => {
    try {
      await addFunctionSheet({ type: typeSel.value, nom: nom.value, description: desc.value, regles: regles.value, exemples: exemples.value });
      nom.value = ''; desc.value = ''; regles.value = ''; exemples.value = '';
      msg.textContent = '✔ Fonction enregistrée : l’agent la lira à la conception et à l’exécution.';
      refresh();
    } catch (e) { msg.textContent = '❌ ' + e.message; }
  });
  box.append(mk('label', {}, 'Type de fonction'), typeSel, guide, nom, desc, regles, exemples, add, msg, listEl);
  refresh();
}
