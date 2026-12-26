// 🔌 Branchement à un outil de gestion de projet (tickets / user stories), LECTURE SEULE.
// Jira reste l'outil intégré (réglages « Jira » des Options) ; tout autre outil (GitHub, GitLab, Azure DevOps, Trello, Redmine, YouTrack ou une API
// quelconque) se décrit par une adresse, une authentification et la correspondance des champs : l'extension lit alors les tickets comme elle lit ceux de Jira.
// Règles : requêtes GET uniquement, jamais de cookies du navigateur, jeton conservé seulement dans ce navigateur, jamais écrit dans un rapport ni un journal.
// Les préréglages sont indicatifs : ils suivent la documentation publique de chaque outil et se corrigent dans le formulaire si l'instance diffère.

const PM_PRESETS = {
  github: { name: 'GitHub Issues', base: 'https://api.github.com', auth: 'bearer', project: 'propriétaire/dépôt', ticketPath: '/repos/{project}/issues/{key}', searchPath: '/search/issues?q={query}+repo:{project}+is:issue&per_page={max}', listPath: 'items',
    commentsPath: '/repos/{project}/issues/{key}/comments?per_page=30', commentMap: { author: 'user.login', date: 'created_at', text: 'body' }, keyPattern: '^#?\\d+$',
    map: { key: 'number', title: 'title', description: 'body', status: 'state', type: 'labels.0.name', url: 'html_url', labels: 'labels[].name' }, hint: 'Projet = propriétaire/dépôt. Jeton à droits de lecture sur les tickets seulement.' },
  gitlab: { name: 'GitLab Issues', base: 'https://gitlab.com/api/v4', auth: 'header', authName: 'PRIVATE-TOKEN', project: 'identifiant ou groupe/projet', ticketPath: '/projects/{project_enc}/issues/{key}', searchPath: '/projects/{project_enc}/issues?search={query}&per_page={max}', listPath: '',
    commentsPath: '/projects/{project_enc}/issues/{key}/notes?per_page=30', commentMap: { author: 'author.name', date: 'created_at', text: 'body' }, keyPattern: '^#?\\d+$',
    map: { key: 'iid', title: 'title', description: 'description', status: 'state', type: 'issue_type', url: 'web_url', labels: 'labels' }, hint: 'Projet = identifiant numérique ou chemin groupe/projet. Jeton à portée read_api.' },
  azure: { name: 'Azure DevOps (éléments de travail)', base: 'https://dev.azure.com/organisation', auth: 'basic', project: 'nom du projet', ticketPath: '/{project}/_apis/wit/workitems/{key}?$expand=all&api-version=7.1', searchPath: '', listPath: '', keyPattern: '^#?\\d+$',
    map: { key: 'id', title: 'fields.System.Title', description: 'fields.System.Description', acceptance: 'fields.Microsoft.VSTS.Common.AcceptanceCriteria', status: 'fields.System.State', type: 'fields.System.WorkItemType', priority: 'fields.Microsoft.VSTS.Common.Priority', url: '_links.html.href', labels: 'fields.System.Tags' },
    hint: 'Authentification Basic : laisser l’identifiant vide, mettre le jeton d’accès personnel (lecture) comme secret. La recherche par requête exige une écriture POST : non utilisée, lecture par numéro seulement.' },
  trello: { name: 'Trello (cartes)', base: 'https://api.trello.com', auth: 'query', authName: 'key', authName2: 'token', project: '', ticketPath: '/1/cards/{key}?fields=name,desc,shortUrl,labels,idShort', searchPath: '/1/search?query={query}&modelTypes=cards&cards_limit={max}', listPath: 'cards', keyPattern: '^[A-Za-z0-9]{8}$',
    commentsPath: '', map: { key: 'idShort', title: 'name', description: 'desc', status: '', type: '', url: 'shortUrl', labels: 'labels[].name' }, hint: 'Clé API dans « Identifiant », jeton dans « Secret ». Numéro = identifiant court de la carte (8 caractères) ou son idShort.' },
  redmine: { name: 'Redmine', base: 'https://redmine.exemple.org', auth: 'header', authName: 'X-Redmine-API-Key', project: '', ticketPath: '/issues/{key}.json?include=journals', searchPath: '/issues.json?subject=~{query}&limit={max}', listPath: 'issues', keyPattern: '^#?\\d+$',
    map: { key: 'issue.id', title: 'issue.subject', description: 'issue.description', status: 'issue.status.name', type: 'issue.tracker.name', priority: 'issue.priority.name', url: '', labels: '' }, journalsPath: 'issue.journals', hint: 'Clé API personnelle (Mon compte) comme secret.' },
  youtrack: { name: 'YouTrack', base: 'https://exemple.youtrack.cloud', auth: 'bearer', project: '', ticketPath: '/api/issues/{key}?fields=idReadable,summary,description,created,resolved,project(shortName),customFields(name,value(name))', searchPath: '/api/issues?query={query}&fields=idReadable,summary&$top={max}', listPath: '', keyPattern: '^[A-Za-z][A-Za-z0-9_]+-\\d+$',
    map: { key: 'idReadable', title: 'summary', description: 'description', status: '', type: '', url: '', labels: '' }, hint: 'Jeton permanent (profil → Sécurité) comme secret.' },
  generic: { name: 'Autre outil (API REST JSON)', base: 'https://', auth: 'bearer', project: '', ticketPath: '/tickets/{key}', searchPath: '', listPath: '', keyPattern: '^[A-Za-z0-9_#-]+$',
    map: { key: 'id', title: 'title', description: 'description', status: 'status', type: 'type', priority: 'priority', url: 'url', labels: 'labels' }, hint: 'Décrire l’adresse du ticket ({key} = numéro) et le nom de chaque champ dans la réponse JSON (chemins à points : fields.status.name, labels[].name).' }
};
const PM_AUTHS = { none: 'Aucune', bearer: 'Jeton porteur (Bearer)', basic: 'Basic (identifiant + secret)', header: 'En-tête personnalisé', query: 'Paramètres dans l’adresse' };

async function pmGetCfg() {
  try { const { pmCfg } = await chrome.storage.local.get('pmCfg'); const c = pmCfg && typeof pmCfg === 'object' ? pmCfg : {}; return { active: c.active || 'jira', connectors: Array.isArray(c.connectors) ? c.connectors : [] }; }
  catch (_) { return { active: 'jira', connectors: [] }; }
}
async function pmSaveCfg(cfg) { await chrome.storage.local.set({ pmCfg: cfg }); pmSync(cfg); }
/** Connecteur externe actif (null = Jira, l'outil intégré). */
async function pmActive() { const c = await pmGetCfg(); if (c.active === 'jira') return null; return c.connectors.find(x => x.id === c.active) || null; }
function pmNewConnector(preset) {
  const p = PM_PRESETS[preset] || PM_PRESETS.generic;
  return { id: 'pm' + Date.now().toString(36), preset, name: p.name, base: p.base, auth: { type: p.auth, user: '', name: p.authName || '', name2: p.authName2 || '', secret: '' }, project: '', ticketPath: p.ticketPath, searchPath: p.searchPath, listPath: p.listPath, commentsPath: p.commentsPath || '', journalsPath: p.journalsPath || '', commentMap: { ...(p.commentMap || {}) }, keyPattern: p.keyPattern, map: { ...p.map } };
}

// ---------- Lecture d'un chemin à points : a.b.0.c, labels[].name ----------
function pmGet(obj, path) {
  if (!path) return undefined; let cur = [obj], multi = false;
  for (const seg of String(path).split('.')) {
    const arr = /^(.*)\[\]$/.exec(seg), name = arr ? arr[1] : seg; const next = [];
    for (const c of cur) { if (c == null) continue; const v = name === '' ? c : c[name]; if (arr) { if (Array.isArray(v)) { multi = true; next.push(...v); } } else next.push(v); }
    cur = next;
  }
  return multi ? cur.filter(x => x != null) : cur[0];
}
/** Texte brut d'une valeur (HTML retiré, objets aplatis). */
function pmText(v) {
  if (v == null) return '';
  if (Array.isArray(v)) return v.map(pmText).filter(Boolean).join(', ');
  if (typeof v === 'object') return pmText(v.name || v.displayName || v.title || v.text || v.value || v.login || '');
  let s = String(v);
  if (/<[a-z][\s\S]*>/i.test(s)) s = s.replace(/<(br|\/p|\/div|\/li|\/h\d)\s*\/?>/gi, '\n').replace(/<li[^>]*>/gi, '- ').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
  return s.replace(/\n{3,}/g, '\n\n').trim();
}

// ---------- Requêtes (GET seulement) ----------
function pmUrl(c, tpl, vars) {
  let p = String(tpl || ''); const v = { ...vars, project: c.project || '', project_enc: encodeURIComponent(c.project || '') };
  p = p.replace(/\{(\w+)\}/g, (_, k) => (k === 'project_enc' || k === 'project') ? String(v[k] || '') : encodeURIComponent(String(v[k] == null ? '' : v[k])));
  const base = String(c.base || '').replace(/\/+$/, '');
  let u; try { u = new URL(base + (p.startsWith('/') ? p : '/' + p)); } catch (_) { throw new Error('Adresse invalide : vérifiez l’adresse de base et le chemin.'); }
  const local = /^(localhost|127\.0\.0\.1)$/.test(u.hostname);
  if (u.protocol !== 'https:' && !(u.protocol === 'http:' && local)) throw new Error('Seules les adresses https sont acceptées (http uniquement pour localhost).');
  return u;
}
async function pmFetch(c, tpl, vars) {
  const u = pmUrl(c, tpl, vars), a = c.auth || { type: 'none' }, h = { Accept: 'application/json' };
  const sec = a.secret || '';
  if (a.type === 'bearer' && sec) h.Authorization = 'Bearer ' + sec;
  else if (a.type === 'basic' && sec) h.Authorization = 'Basic ' + btoa(unescape(encodeURIComponent((a.user || '') + ':' + sec)));
  else if (a.type === 'header' && sec && a.name) h[a.name] = sec;
  else if (a.type === 'query' && sec) { if (a.name) u.searchParams.set(a.name, a.user || ''); if (a.name2) u.searchParams.set(a.name2, sec); else if (a.name) u.searchParams.set(a.name, sec); }
  const ac = new AbortController(), to = setTimeout(() => ac.abort(), 20000);
  try {
    const r = await fetch(u.href, { method: 'GET', headers: h, credentials: 'omit', redirect: 'follow', signal: ac.signal });
    if (!r.ok) throw new Error(r.status === 401 || r.status === 403 ? 'Accès refusé (' + r.status + ') : vérifiez le jeton et ses droits de lecture.' : r.status === 404 ? 'Introuvable (404) : vérifiez le numéro, le projet et l’adresse.' : 'Réponse ' + r.status + ' de l’outil.');
    const tx = await r.text(); try { return JSON.parse(tx); } catch (_) { throw new Error('La réponse n’est pas du JSON : vérifiez l’adresse (API, pas la page web).'); }
  } catch (e) { throw new Error(e.name === 'AbortError' ? 'Délai dépassé (20 s).' : String(e.message || e).replace(new RegExp((a.secret || '\u0000').replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g'), '***')); }
  finally { clearTimeout(to); }
}
const pmCleanKey = (k) => String(k || '').trim().replace(/^#/, '');

/** Ticket au format interne de l'extension (celui que produit fetchStory pour Jira). */
async function pmFetchStory(c, keyIn) {
  const key = pmCleanKey(keyIn), m = c.map || {};
  const raw = await pmFetch(c, c.ticketPath, { key });
  const g = (k) => pmGet(raw, m[k]);
  let comments = [];
  try {
    if (c.commentsPath) { const cr = await pmFetch(c, c.commentsPath, { key }); const list = Array.isArray(cr) ? cr : (pmGet(cr, c.listPath) || []); const cm = c.commentMap || {}; comments = list.slice(0, 30).map(x => `${pmText(pmGet(x, cm.author)) || '?'} (${String(pmGet(x, cm.date) || '').slice(0, 10)}) : ${pmText(pmGet(x, cm.text))}`); }
    else if (c.journalsPath) comments = (pmGet(raw, c.journalsPath) || []).filter(j => j.notes).slice(0, 30).map(j => `${pmText(j.user) || '?'} (${String(j.created_on || '').slice(0, 10)}) : ${pmText(j.notes)}`);
  } catch (_) { /* commentaires facultatifs */ }
  const description = pmText(g('description')), acc = pmText(g('acceptance'));
  const labels = [].concat(g('labels') == null ? [] : g('labels')).flatMap(x => typeof x === 'string' ? x.split(/;\s*/) : [pmText(x)]).filter(Boolean);
  let url = pmText(g('url')); if (!url) { try { url = new URL(c.base).origin; } catch (_) { url = ''; } }
  const story = {
    key: pmText(g('key')) || key, url, summary: pmText(g('title')), type: pmText(g('type')), status: pmText(g('status')), priority: pmText(g('priority')), labels, components: [], parent: '',
    description, acceptance: acc ? [{ name: 'Critères d’acceptation', text: acc }] : [], subtasks: [], linkItems: [], subtaskItems: [], links: [], linkedBugs: [], comments, attachments: [], images: [], figma: []
  };
  if (typeof parseFigmaLinks === 'function') story.figma = parseFigmaLinks([description, acc, ...comments].join('\n'));
  if (!story.summary && !story.description) throw new Error('Ticket lu mais aucun champ reconnu : vérifiez la correspondance des champs (titre, description).');
  return story;
}
/** Recherche par texte libre (l'outil doit offrir une recherche en GET). */
async function pmSearchKeys(c, query, max = 10) {
  if (!c.searchPath) throw new Error('Cet outil n’a pas de recherche en lecture seule configurée : saisissez directement les numéros de ticket.');
  const raw = await pmFetch(c, c.searchPath, { query: String(query || '').trim(), max });
  const list = Array.isArray(raw) ? raw : (pmGet(raw, c.listPath) || []);
  const kp = (c.map || {}).key;
  const keys = list.slice(0, max).map(x => pmText(pmGet(x, kp)) || pmText(x.id)).filter(Boolean);
  return { keys, more: list.length > max };
}
/** Test de connexion : un ticket si on en donne un, sinon la recherche (ou l'adresse de base). */
async function pmTest(c, key) {
  try {
    if (key) { const s = await pmFetchStory(c, key); return { ok: true, text: `✔ Ticket lu : ${s.key} — ${s.summary}${s.status ? ' (' + s.status + ')' : ''}` }; }
    if (c.searchPath) { const r = await pmSearchKeys(c, '', 3); return { ok: true, text: `✔ Connexion établie : ${r.keys.length} ticket(s) renvoyé(s) par la recherche.` }; }
    return { ok: false, text: 'Saisissez un numéro de ticket pour tester (cet outil n’a pas de recherche configurée).' };
  } catch (e) { return { ok: false, text: '❌ ' + e.message }; }
}

/** Références de tickets de l'outil externe reconnues dans un texte : liens vers un ticket, « #123 », ou le numéro seul. */
function pmRefsFromText(text) {
  const s = String(text || ''), out = [];
  (s.match(/https?:\/\/[^\s,;]+/gi) || []).forEach(u => { const m = u.match(/\/(?:issues|work_items|workitems\/edit|_workitems\/edit|issue)\/(\d+)/i) || u.match(/\/c\/([A-Za-z0-9]{8})(?:[\/-]|$)/); if (m) out.push(m[1]); });
  (s.replace(/https?:\/\/[^\s,;]+/gi, ' ').match(/(?:^|[\s,;(])#(\d+)\b/g) || []).forEach(x => out.push(x.replace(/\D/g, '')));
  const only = s.trim(); if (window.__pmKeyRe && /^#?[A-Za-z0-9_-]+$/.test(only) && new RegExp('^(?:' + window.__pmKeyRe.source + ')$').test(only)) out.push(pmCleanKey(only));
  return [...new Set(out)];
}

// ---------- Drapeaux synchrones pour le reste de l'extension ----------
function pmSync(cfg) {
  const c = cfg && cfg.active !== 'jira' ? (cfg.connectors || []).find(x => x.id === cfg.active) : null;
  window.__pmExt = !!c; try { window.__pmKeyRe = c && c.keyPattern ? new RegExp(String(c.keyPattern).replace(/^\^/, '').replace(/\$$/, '')) : null; } catch (_) { window.__pmKeyRe = null; }
}
if (typeof chrome !== 'undefined' && chrome.storage) {
  pmGetCfg().then(pmSync);
  try { chrome.storage.onChanged.addListener((ch, area) => { if (area === 'local' && ch.pmCfg) pmGetCfg().then(pmSync); }); } catch (_) { /* hors extension */ }
}
