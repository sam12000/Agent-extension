// Accès Jira Cloud DIRECT depuis l'extension — 🔒 LECTURE SEULE.
// Seules des requêtes GET vers une liste blanche d'URL de l'API REST v3 sont possibles :
// aucune fonction de ce fichier ne peut créer, modifier, commenter ou transitionner un ticket.
//
// Deux modes d'authentification :
//  - « session » : réutilise ta session Jira ouverte dans Chrome (aucun secret à saisir) ;
//  - « token »   : e-mail + jeton API Atlassian (idéalement un jeton à scopes limité à read:jira-work).

const JIRA_READ_PATHS = [
  /^\/rest\/api\/3\/myself$/,
  /^\/rest\/api\/3\/field$/,
  /^\/rest\/api\/3\/issue\/[A-Z][A-Z0-9_]+-\d+$/,
  /^\/rest\/api\/3\/search\/jql$/,
  /^\/rest\/api\/3\/project\/search$/,
  /^\/rest\/api\/3\/filter\/favourite$/,
  /^\/rest\/api\/3\/issue\/picker$/,
  /^\/rest\/api\/3\/attachment\/content\/\d+$/,       // image jointe au ticket (attendu en capture) — lecture
  /^\/rest\/api\/3\/attachment\/thumbnail\/\d+$/,
  // Xray (Server / Data Center) : lecture des étapes d’un test — GET uniquement
  /^\/rest\/raven\/1\.0\/api\/test\/[A-Z][A-Z0-9_]+-\d+\/step$/
];

const jqlStr = (t) => '"' + String(t).replace(/["\\]/g, '\\$&') + '"';

async function getJiraConfig() {
  const { jira = {} } = await chrome.storage.local.get('jira');
  const cfg = { site: '', auth: 'session', email: '', token: '', project: '', mcpUrl: 'https://mcp.atlassian.com/v1/mcp', mcpAuth: 'bearer', ...jira };
  // Plusieurs projets possibles (jira.projects) ; « project » (ancien format) reste le premier, pour compatibilité
  const list = Array.isArray(jira.projects) ? jira.projects : String(jira.project || '').split(/[\s,;]+/);
  cfg.projects = [...new Set(list.map(p => String(p).trim().toUpperCase()).filter(Boolean))];
  cfg.project = cfg.projects[0] || '';
  return cfg;
}

function jiraBase(site) {
  const s = String(site || '').trim().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
  if (!s) throw new Error('Site Jira non configuré (Options → Jira) — ex. monentreprise.atlassian.net');
  return 'https://' + s;
}

/**
 * Périmètre projet (Options → Jira → « Projet à tester ») : si un projet est choisi, l’extension
 * ne lit que les tickets de ce projet. Les recherches JQL sont bornées par `project = "CLE"`,
 * les accès à une clé d’un autre projet sont refusés. Aucun projet choisi = pas de limite.
 */
function jiraApplyScope(path, params, project) {
  const Ps = (Array.isArray(project) ? project : String(project || '').split(/[\s,;]+/)).map(p => String(p).trim().toUpperCase()).filter(Boolean);
  if (!Ps.length) return params;
  const P = Ps.join(', ');
  const keyMatch = path.match(/\/(?:issue|test)\/([A-Z][A-Z0-9_]+)-\d+/);
  if (keyMatch && !Ps.includes(keyMatch[1])) throw new Error('Hors périmètre Jira : ' + keyMatch[1] + '-… n’appartient pas aux projets à tester (' + P + ').');
  if (path === '/rest/api/3/issue/picker') throw new Error('Recherche libre Jira désactivée : un projet à tester est défini (' + P + ').');
  if (path === '/rest/api/3/search/jql') {
    const out = { ...params };
    const jql = String(out.jql || '').trim();
    const m = jql.match(/^([\s\S]*?)(\s+ORDER\s+BY\s+[\s\S]*)?$/i);
    const base = (m && m[1] ? m[1] : '').trim();
    const tail = (m && m[2]) || '';
    out.jql = (Ps.length === 1 ? 'project = ' + jqlStr(Ps[0]) : 'project in (' + Ps.map(jqlStr).join(', ') + ')') + (base ? ' AND (' + base + ')' : '') + tail;
    return out;
  }
  return params;
}

/** Unique point d'accès réseau à Jira : GET uniquement, chemins en liste blanche. */
async function jiraGet(path, params = {}, opts = {}) {
  if (!JIRA_READ_PATHS.some(re => re.test(path))) throw new Error('Appel Jira refusé (hors liste blanche lecture) : ' + path);
  const cfg = await getJiraConfig();
  params = jiraApplyScope(path, params, cfg.projects);
  if (cfg.auth === 'mcp') { if (opts.binary) throw new Error('Pièces jointes non disponibles via MCP : passe en « jeton API ».'); return jiraMcpGet(path, params, cfg); }
  const url = new URL(jiraBase(cfg.site) + path);
  Object.entries(params).forEach(([k, v]) => { if (v != null) url.searchParams.set(k, v); });
  const headers = { Accept: opts.binary ? '*/*' : 'application/json' };
  let credentials = 'include';
  if (cfg.auth === 'pat') {
    if (!cfg.token) throw new Error('Jeton personnel (PAT) Jira manquant (Options → Jira)');
    headers.Authorization = 'Bearer ' + cfg.token; credentials = 'omit';
  }
  if (cfg.auth === 'token') {
    if (!cfg.email || !cfg.token) throw new Error('E-mail ou jeton API Jira manquant (Options → Jira)');
    headers.Authorization = 'Basic ' + btoa(unescape(encodeURIComponent(cfg.email + ':' + cfg.token)));
    credentials = 'omit';
  }
  let res;
  try {
    res = await fetch(url.toString(), { method: 'GET', headers, credentials, cache: 'no-store' });
  } catch (e) {
    throw new Error('Jira injoignable (' + url.host + ') : ' + e.message);
  }
  if (res.status === 401 || res.status === 403) {
    throw new Error(cfg.auth === 'session'
      ? (isPrivateContext()
        ? 'Jira refuse l’accès en navigation privée (session non partagée) : passe en « jeton API » dans les Options → Jira.'
        : 'Jira refuse l’accès : ouvre ' + url.host + ' dans un onglet et connecte-toi, ou passe en mode « jeton API » dans les Options.')
      : (cfg.auth === 'pat' ? 'Jira refuse le jeton personnel (PAT) : vérifie sa validité et son droit de lecture.' : 'Jira refuse le jeton API (e-mail, jeton ou scopes read:jira-work à vérifier).'));
  }
  if (res.status === 404) throw new Error('Introuvable dans Jira (clé inexistante ou pas de droit de lecture) : ' + path.split('/').pop());
  if (opts.binary) { if (!res.ok) throw new Error('Jira ' + res.status + ' : pièce jointe illisible'); return res.blob(); }
  const txt = await res.text();
  if (!res.ok) throw new Error('Jira ' + res.status + ' : ' + txt.slice(0, 200));
  if (/^\s*</.test(txt)) throw new Error('Jira a renvoyé une page HTML (session expirée ?) : reconnecte-toi à Jira dans un onglet.');
  return JSON.parse(txt);
}

async function jiraTestConnection() {
  const me = await jiraGet('/rest/api/3/myself');
  return me.displayName || me.emailAddress || me.accountId;
}

// ---- Atlassian Document Format → texte lisible ----
function adfToText(node, depth = 0) {
  if (!node) return '';
  if (typeof node === 'string') return node;
  const kids = (n) => (n.content || []).map(c => adfToText(c, depth + 1)).join('');
  switch (node.type) {
    case 'doc': return (node.content || []).map(c => adfToText(c, depth)).join('\n').replace(/\n{3,}/g, '\n\n').trim();
    case 'paragraph': return kids(node) + '\n';
    case 'heading': return '\n' + '#'.repeat(node.attrs?.level || 2) + ' ' + kids(node) + '\n';
    case 'text': { const href = (node.marks || []).find(m => m.type === 'link' && m.attrs && m.attrs.href); const t = node.text || ''; return href && href.attrs.href !== t ? `${t} (${href.attrs.href})` : t; }
    case 'hardBreak': return '\n';
    case 'bulletList': return (node.content || []).map(li => '- ' + adfToText(li, depth + 1).trim()).join('\n') + '\n';
    case 'orderedList': return (node.content || []).map((li, i) => `${i + 1}. ` + adfToText(li, depth + 1).trim()).join('\n') + '\n';
    case 'listItem': return kids(node);
    case 'taskList': return (node.content || []).map(t => '- [ ] ' + adfToText(t, depth + 1).trim()).join('\n') + '\n';
    case 'taskItem': return kids(node);
    case 'table': return (node.content || []).map(r => adfToText(r, depth + 1)).join('') + '\n';
    case 'tableRow': return '| ' + (node.content || []).map(c => adfToText(c, depth + 1).trim().replace(/\n/g, ' ')).join(' | ') + ' |\n';
    case 'tableHeader': case 'tableCell': return kids(node);
    case 'codeBlock': return '```\n' + kids(node) + '\n```\n';
    case 'blockquote': case 'panel': case 'expand': case 'nestedExpand': return kids(node);
    case 'mention': return '@' + (node.attrs?.text || '').replace(/^@/, '');
    case 'emoji': return node.attrs?.text || '';
    case 'inlineCard': case 'blockCard': return node.attrs?.url || '';
    case 'status': return '[' + (node.attrs?.text || '') + ']';
    case 'date': return node.attrs?.timestamp ? new Date(+node.attrs.timestamp).toLocaleDateString((self.qaLoc ? self.qaLoc() : 'fr-FR')) : '';
    case 'rule': return '\n---\n';
    case 'mediaSingle': case 'mediaGroup': case 'media': return '[image]';
    default: return kids(node);
  }
}
const fieldText = (v) => v == null ? '' : typeof v === 'string' ? v : (v.type === 'doc' ? adfToText(v) : Array.isArray(v) ? v.map(fieldText).join(', ') : (v.value || v.name || v.displayName || JSON.stringify(v)));

// ---- Détection des champs « Critères d'acceptation » (champ personnalisé selon les instances) ----
let _acFieldsCache = null;
async function acceptanceFields() {
  if (_acFieldsCache) return _acFieldsCache;
  try {
    const fields = await jiraGet('/rest/api/3/field');
    _acFieldsCache = fields.filter(f => /crit[eè]res?\s*d.?acceptation|acceptance\s*criteria|crit[eè]res?\s*de\s*recette|definition\s*of\s*done/i.test(f.name)).map(f => ({ id: f.id, name: f.name }));
  } catch (_) { _acFieldsCache = []; }
  return _acFieldsCache;
}

const ISSUE_FIELDS = ['summary', 'description', 'issuetype', 'status', 'priority', 'labels', 'components', 'fixVersions', 'parent', 'subtasks', 'issuelinks', 'comment', 'attachment'];

/** Lit une US et son contexte (critères, sous-tâches, liens, commentaires, bugs liés). */
async function fetchStory(key) {
  if (typeof pmActive === 'function') { const pc = await pmActive(); if (pc) return pmFetchStory(pc, key); }   // outil de gestion de projet externe actif (Options → 🔌)
  key = key.toUpperCase();
  const acf = await acceptanceFields();
  const issue = await jiraGet('/rest/api/3/issue/' + key, { fields: ISSUE_FIELDS.concat(acf.map(f => f.id)).join(','), expand: 'names' });
  const f = issue.fields || {};
  const ac = acf.map(x => ({ name: x.name, text: fieldText(f[x.id]).trim() })).filter(x => x.text);
  const links = (f.issuelinks || []).map(l => {
    const o = l.outwardIssue || l.inwardIssue; if (!o) return null;
    return { key: o.key, type: o.fields?.issuetype?.name || '', summary: o.fields?.summary || '', status: o.fields?.status?.name || '', relation: l.outwardIssue ? l.type?.outward : l.type?.inward };
  }).filter(Boolean);
  let bugs = links.filter(l => /bug|anomal|d[ée]faut/i.test(l.type)).map(l => `${l.key} : ${l.summary} (${l.status})`);
  try {
    const r = await jiraGet('/rest/api/3/search/jql', { jql: `issue in linkedIssues(${jqlStr(key)}) AND statusCategory != 3`, fields: 'summary,status,issuetype', maxResults: 30 });
    (r.issues || []).filter(b => /bug|anomal|d[ée]faut|incident/i.test(b.fields?.issuetype?.name || '')).forEach(b => { const s = `${b.key} : ${b.fields.summary} (${b.fields.status?.name})`; if (!bugs.includes(s)) bugs.push(s); });
  } catch (_) { /* type « Bug »/« Anomalie » absent de l'instance : on garde les liens */ }
  // Liens Figma : description, critères et TOUS les commentaires (texte complet, avant troncature)
  const figma = typeof parseFigmaLinks === 'function' ? parseFigmaLinks([fieldText(f.description), ...ac.map(x => x.text), ...((f.comment && f.comment.comments) || []).map(c => fieldText(c.body))].join('\n')) : [];
  const comments = ((f.comment && f.comment.comments) || []).map(c => `${c.author?.displayName || '?'} (${(c.created || '').slice(0, 10)}) : ${fieldText(c.body).trim()}`);
  return {
    key: issue.key,
    url: jiraBase((await getJiraConfig()).site) + '/browse/' + issue.key,
    summary: f.summary || '',
    type: f.issuetype?.name || '',
    status: f.status?.name || '',
    priority: f.priority?.name || '',
    labels: f.labels || [],
    components: (f.components || []).map(c => c.name),
    parent: f.parent ? `${f.parent.key} ${f.parent.fields?.summary || ''}` : '',
    description: fieldText(f.description).trim(),
    acceptance: ac,
    subtasks: (f.subtasks || []).map(s => `${s.key} ${s.fields?.summary || ''} (${s.fields?.status?.name || ''})`),
    linkItems: links, // liens structurés { key, type, summary, status, relation } (détection des cas à tester)
    subtaskItems: (f.subtasks || []).map(s => ({ key: s.key, type: s.fields?.issuetype?.name || '', summary: s.fields?.summary || '', status: s.fields?.status?.name || '' })),
    links: links.map(l => `${l.relation || 'lié à'} ${l.key} [${l.type}] ${l.summary} (${l.status})`),
    linkedBugs: bugs,
    comments,
    attachments: (f.attachment || []).map(a => a.filename),
    images: (f.attachment || []).filter(a => /^image\//.test(a.mimeType || '')).map(a => ({ id: String(a.id), filename: a.filename, mime: a.mimeType, size: a.size || 0 })),
    figma
  };
}

/** Recherche JQL (10 US max). */
async function searchStoryKeys(jql, max = 10) {
  if (typeof pmActive === 'function') { const pc = await pmActive(); if (pc) return pmSearchKeys(pc, jql, max); }
  const r = await jiraGet('/rest/api/3/search/jql', { jql, fields: 'summary', maxResults: max });
  return { keys: (r.issues || []).map(i => i.key), more: !r.isLast && r.nextPageToken ? true : false };
}

/** Texte compact d'une US pour le modèle de conception de tests. */
function storyToPrompt(s) {
  return [
    `=== ${s.key} — ${s.summary} ===`,
    `Type : ${s.type} · Statut : ${s.status} · Priorité : ${s.priority}${s.components.length ? ' · Composants : ' + s.components.join(', ') : ''}${s.labels.length ? ' · Labels : ' + s.labels.join(', ') : ''}`,
    s.parent ? `Epic / parent : ${s.parent}` : '',
    '', 'DESCRIPTION :', s.description || '(vide)',
    ...s.acceptance.map(a => `\n${a.name.toUpperCase()} :\n${a.text}`),
    s.subtasks.length ? '\nSOUS-TÂCHES :\n' + s.subtasks.join('\n') : '',
    s.links.length ? '\nTICKETS LIÉS :\n' + s.links.join('\n') : '',
    s.linkedBugs.length ? '\nBUGS OUVERTS LIÉS :\n' + s.linkedBugs.join('\n') : '',
    s.comments.length ? '\nCOMMENTAIRES (précisions PO / recette) :\n' + s.comments.join('\n') : '',
    s.attachments.length ? '\nPièces jointes (non lues) : ' + s.attachments.join(', ') : '',
    typeof ticketExpectedPrompt === 'function' ? ticketExpectedPrompt([s.description, ...s.acceptance.map(a => a.name + ' :\n' + a.text), ...s.comments].join('\n\n')) : ''
  ].filter(x => x !== '').join('\n');
}

/** Extrait les clés et/ou la JQL d'une saisie utilisateur. */
/** Extrait d'un texte les références Jira, y compris dans des liens copiés depuis le navigateur :
 *  …/browse/COL-11520, …?selectedIssue=COL-11520, …/issues/?jql=…, …?filter=12345. */
function extractJiraRefs(text) {
  let rest = String(text || ''); const orig = rest;
  const keys = []; let jql = null, filterId = null;
  const KEY = /^[A-Z][A-Z0-9_]+-\d+$/;
  rest = rest.replace(/https?:\/\/[^\s,;]+/gi, (u) => {
    try {
      const url = new URL(u);
      const p = url.searchParams;
      if (p.get('jql')) jql = p.get('jql');
      if (p.get('filter') && /^\d+$/.test(p.get('filter'))) filterId = p.get('filter');
      const sel = (p.get('selectedIssue') || '').toUpperCase(); if (KEY.test(sel)) keys.push(sel);
      const m = url.pathname.toUpperCase().match(/\/(?:BROWSE|ISSUES?)\/([A-Z][A-Z0-9_]+-\d+)/); if (m) keys.push(m[1]);
    } catch (_) { /* lien illisible : ignoré */ }
    return ' ';
  });
  (rest.toUpperCase().match(/\b[A-Z][A-Z0-9_]+-\d+\b/g) || []).forEach(k => keys.push(k));
  rest = rest.replace(/\b[A-Za-z][A-Za-z0-9_]+-\d+\b/g, ' ').replace(/[\s,;]+/g, ' ').trim();
  if (window.__pmExt && typeof pmRefsFromText === 'function') pmRefsFromText(orig).forEach(k => keys.push(k));   // outil externe : liens, #123, numéro seul
  return { keys: [...new Set(keys)], jql, filterId, rest };
}

function parseJiraInput(text) {
  const t = String(text).trim();
  const refs = extractJiraRefs(t);
  if (refs.jql) return { jql: refs.jql, keys: [] };
  if (refs.filterId) return { jql: 'filter = ' + refs.filterId, keys: [] };
  const looksJql = /\b(project|sprint|epic|parent|labels?|issuetype|type|status|fixVersion|component|assignee|key)\s*(=|!=|in|~|is)\s*/i.test(t) && !/^https?:/i.test(t);
  if (looksJql) return { jql: t, keys: [] };
  return { jql: null, keys: refs.keys };
}

// ======================= Recherche Jira (lecture seule) =======================

async function listProjects() {
  const r = await jiraGet('/rest/api/3/project/search', { maxResults: 100, orderBy: 'name' });
  return (r.values || []).map(p => ({ key: p.key, name: p.name }));
}

async function favouriteFilters() {
  const r = await jiraGet('/rest/api/3/filter/favourite');
  return (Array.isArray(r) ? r : []).map(f => ({ id: f.id, name: f.name, jql: f.jql }));
}


/** Construit la JQL à partir des critères du formulaire (ou renvoie la JQL avancée telle quelle). */
/** JQL de recherche, filtrée par squad (q.squadJql = JQL de base de l'agent) puis par les autres critères. */
function buildSearchJql(q) {
  const base = buildSearchJqlBase(q);
  const sq = String(q.squadJql || '').trim().replace(/\s+ORDER BY[\s\S]*$/i, '');
  if (!sq) return base;
  const core = base.replace(/\s+ORDER BY[\s\S]*$/i, '');
  return '(' + sq + ') AND (' + core + ') ORDER BY updated DESC';
}
function buildSearchJqlBase(q) {
  if (q.jql && q.jql.trim()) return q.jql.trim();
  const refs = extractJiraRefs(q.text);
  if (refs.jql) return refs.jql;
  if (refs.filterId) return `filter = ${refs.filterId} ORDER BY updated DESC`;
  const parts = [];
  const text = refs.rest;
  if (refs.keys.length && text) parts.push(`(key in (${refs.keys.join(', ')}) OR text ~ ${jqlStr(text)})`);
  else if (refs.keys.length) parts.push(`key in (${refs.keys.join(', ')})`);
  else if (text) parts.push(`text ~ ${jqlStr(text)}`);
  const qp = (Array.isArray(q.project) ? q.project : String(q.project || '').split(/[\s,;]+/)).filter(Boolean);
  if (qp.length === 1) parts.push(`project = ${jqlStr(qp[0])}`);
  else if (qp.length > 1) parts.push(`project in (${qp.map(jqlStr).join(', ')})`);
  // Types : filtrés côté extension (les noms varient selon les instances et feraient échouer la JQL)
  if (q.type === 'story' || q.type === 'bug') parts.push('issuetype in standardIssueTypes()');
  // Catégories de statut : identifiants stables (2 = À faire, 4 = En cours, 3 = Terminé)
  if (q.status === 'todo') parts.push('statusCategory = 2');
  else if (q.status === 'progress') parts.push('statusCategory = 4');
  else if (q.status === 'done') parts.push('statusCategory = 3');
  else if (q.status === 'open') parts.push('statusCategory != 3');
  if (q.sprint) parts.push('sprint in openSprints()');
  if (q.mine) parts.push('assignee = currentUser()');
  if (!parts.length) parts.push('updated >= -30d');
  return parts.join(' AND ') + ' ORDER BY updated DESC';
}

const SEARCH_FIELDS = 'summary,status,issuetype,priority,assignee,updated,parent,labels,components,created,resolutiondate';
/** Sprint (actif de préférence) d'un ticket : le champ Sprint varie selon l'instance, on le repère par sa forme. */
function issueSprint(i) {
  let best = null;
  for (const v of Object.values(i.fields || {})) {
    for (const x of (Array.isArray(v) ? v : [v])) {
      if (x && typeof x === 'object' && !Array.isArray(x) && 'state' in x && ('startDate' in x || 'endDate' in x || 'boardId' in x)) {
        const s = { name: x.name || '', state: String(x.state || '').toLowerCase(), start: x.startDate || '', end: x.endDate || '' };
        if (!best || s.state === 'active') best = s;
      }
    }
  }
  return best;
}
function issueRow(i) {
  return {
    key: i.key,
    created: i.fields?.created || '',
    resolved: i.fields?.resolutiondate || '',
    sprint: issueSprint(i),
    summary: i.fields?.summary || '',
    type: i.fields?.issuetype?.name || '',
    status: i.fields?.status?.name || '',
    statusCat: i.fields?.status?.statusCategory?.key || '',
    priority: i.fields?.priority?.name || '',
    assignee: i.fields?.assignee?.displayName || 'Non assigné',
    updated: i.fields?.updated || '',
    parent: i.fields?.parent ? i.fields.parent.key : '',
    labels: Array.isArray(i.fields?.labels) ? i.fields.labels : [],
    components: Array.isArray(i.fields?.components) ? i.fields.components.map(c => c.name) : []
  };
}

/** US liée à une application mobile (Android / iOS) : hors périmètre d’exécution web, mais ses cas peuvent être rédigés. */
const APP_STORY_RE = /\b(android|ios|iphone|ipad|app(?:lication)? mobile|mobile app|appli(?:cation)? (?:native|mobile)|app native|application native)\b/i;
function isAppStory(i) {
  return APP_STORY_RE.test([i.summary, (i.labels || []).join(' '), (i.components || []).join(' ')].join(' '));
}

/** Recherche paginée : renvoie { jql, issues:[{key,summary,type,status,statusCat,priority,assignee,updated}], next }. */
async function searchIssues(q, nextPageToken) {
  // Clés ou liens de tickets seuls : lecture directe de chaque ticket, sans appliquer les filtres (type, statut, assigné…)
  const refs = extractJiraRefs(q.text);
  if (!(q.jql && q.jql.trim()) && !refs.jql && !refs.filterId && refs.keys.length && !refs.rest && !nextPageToken) {
    const issues = [], missing = [];
    for (const k of refs.keys.slice(0, 25)) {
      try { issues.push(issueRow(await jiraGet('/rest/api/3/issue/' + k, { fields: SEARCH_FIELDS }))); }
      catch (e) { missing.push(k + ' : ' + e.message.replace(/^Introuvable dans Jira[^:]*: .*$/, 'introuvable ou pas de droit de lecture')); }
    }
    return { jql: 'Lecture directe dans Jira : ' + refs.keys.join(', ') + ' (filtres ignorés pour une recherche par clé)', issues, missing, next: null };
  }
  const jql = buildSearchJql(q);
  const r = await jiraGet('/rest/api/3/search/jql', { jql, maxResults: 25, nextPageToken: nextPageToken || null, fields: q.fields || SEARCH_FIELDS });
  const TYPE_RE = { story: /story|récit|user|fonctionnalit|feature|exigence|besoin/i, bug: /bug|anomal|d[ée]faut|incident/i, epic: /epic|épopée/i, test: TEST_TYPE_RE };
  const byKey = refs.keys.length > 0;
  const raw = (r.issues || []).filter(i => byKey || !TYPE_RE[q.type] || q.jql || TYPE_RE[q.type].test(i.fields?.issuetype?.name || ''));
  return { jql, issues: raw.map(issueRow), next: r.isLast === false || r.nextPageToken ? r.nextPageToken || null : null };
}

// ======================= Tests Jira / Xray (lecture seule) =======================
// Un ticket de test (type « Test » d’Xray, ou « Cas de test ») devient un cas avec ses étapes.
// Source 1 : étapes Xray (Server / Data Center) via l’API raven, en GET.
// Source 2 (repli) : étapes écrites dans la description Jira (listes numérotées, « action => résultat »).
// Xray Cloud n’est pas lisible par cette liste blanche : les étapes viennent alors de la description.
const TEST_TYPE_RE = /^(test|test case|cas de test|sc[ée]nario de test|tnr)$/i;
const isTestType = (name) => TEST_TYPE_RE.test(String(name || '').trim());
/** Étiquettes (labels) qui désignent un ticket de test, sans dépendre d'Xray. Modifiables (stockage jiraTestTags). */
const JIRA_TEST_TAGS_DEFAULT = ['test', 'tests', 'tnr', 'recette', 'cas-de-test', 'cas_de_test', 'qa-test', 'test-case', 'testcase'];
let JIRA_TEST_TAGS = JIRA_TEST_TAGS_DEFAULT.slice();
async function jiraLoadTestTags() { try { const { jiraTestTags } = await chrome.storage.local.get('jiraTestTags'); if (Array.isArray(jiraTestTags) && jiraTestTags.length) JIRA_TEST_TAGS = jiraTestTags.map(x => String(x).trim().toLowerCase()).filter(Boolean); } catch (_) { /* défaut */ } return JIRA_TEST_TAGS; }
async function jiraSaveTestTags(list) { const l = [...new Set((list || []).map(x => String(x).trim().toLowerCase()).filter(Boolean))]; JIRA_TEST_TAGS = l.length ? l : JIRA_TEST_TAGS_DEFAULT.slice(); await chrome.storage.local.set({ jiraTestTags: JIRA_TEST_TAGS }); return JIRA_TEST_TAGS; }
if (typeof chrome !== 'undefined' && chrome.storage) jiraLoadTestTags();
/** Ticket de test : type « Test » (Xray ou non) OU étiquette de test. `i` = { type, labels }. */
const isTestTicket = (i) => !!i && (isTestType(i.type) || (i.labels || []).some(l => JIRA_TEST_TAGS.includes(String(l).trim().toLowerCase())));
/** Sépare des clés en tickets de test (exécutables tels quels) et autres tickets (US à rédiger). */
async function jiraSplitTests(keys) {
  const tests = [], others = [];
  for (const k of keys) {
    try { const f = (await jiraGet('/rest/api/3/issue/' + k.toUpperCase(), { fields: 'summary,issuetype,labels' })).fields || {}; const row = { key: k.toUpperCase(), summary: f.summary || '', type: f.issuetype?.name || '', labels: f.labels || [] }; (isTestTicket(row) ? tests : others).push(row.key); }
    catch (_) { others.push(k.toUpperCase()); }
  }
  return { tests, others };
}

/** Découpe « action => résultat attendu » (ou « Résultat attendu : … ») pour une ligne de description. */
function splitStepLine(line) {
  const m = String(line).match(/^(.*?)\s*(?:=>|→|-->|Résultat attendu\s*:|Resultat attendu\s*:|Attendu\s*:|Expected\s*:)\s*(.*)$/i);
  return m ? { action: m[1].trim(), expected: m[2].trim() } : { action: String(line).trim(), expected: '' };
}

/** Étapes lisibles dans un texte Jira (description, champ, commentaire) : listes, « Étape 1 : … », Gherkin (Given/When/Then, Étant donné/Quand/Alors), « Action : … / Résultat attendu : … », tableaux. */
function parseTestStepsFromText(text) {
  const steps = [];
  const lines = String(text || '').split('\n').map(l => l.trim()).filter(Boolean);
  const gher = /^(given|when|then|and|but|étant donné|etant donne|étant donnée|soit|quand|lorsque|alors|et|mais)(?=[\s,:]|$)[\s,:]*(.*)$/i;
  const hasGher = lines.some(l => /^(given|when|then|étant donné|etant donne|soit|quand|lorsque|alors)(?=[\s,:]|$)/i.test(l));
  const expRe = /^(r[ée]sultat attendu|expected(?: result)?|attendu|r[ée]sultat)\s*:\s*(.+)$/i;
  let header = null, lastThen = false;
  const addExp = (txt) => { const l = steps[steps.length - 1]; if (l) l.expected = l.expected ? l.expected + ' ; ' + txt : txt; };
  for (const raw of lines) {
    if (/^\|/.test(raw)) {
      const cells = raw.replace(/^\||\|$/g, '').split('|').map(c => c.trim());
      if (/action|étape|step/i.test(cells[0]) && /r[ée]sultat|expected|attendu/i.test(cells.slice(1).join(' '))) { header = true; continue; }
      if (/^[-:\s]+$/.test(cells.join(''))) continue;
      if (header && cells.length >= 2) steps.push({ action: cells[0], expected: cells[1] });
      continue;
    }
    header = null;
    const em = raw.match(expRe);
    if (em && steps.length) { addExp(em[2].trim()); continue; }
    if (hasGher) {
      const g = raw.match(gher);
      if (g) {
        const kw = g[1].toLowerCase(), rest = g[2].trim() || raw;
        if (/^(then|alors)$/.test(kw)) { if (steps.length) addExp(rest); else steps.push({ action: raw, expected: '' }); lastThen = true; continue; }
        if (/^(and|but|et|mais)$/.test(kw)) { if (lastThen && steps.length) addExp(rest); else steps.push({ action: raw, expected: '' }); continue; }
        lastThen = false; steps.push({ action: raw, expected: '' }); continue;
      }
    }
    const st = raw.match(/^(?:[ée]tape|step|action)\s*\d*\s*[:.\-)]\s*(.+)$/i);
    if (st) { steps.push(splitStepLine(st[1])); continue; }
    const m = raw.match(/^(?:\d+[.)]|[-*]|\[ \])\s+(.+)$/);
    if (m) steps.push(splitStepLine(m[1]));
  }
  return steps.filter(s => s.action);
}

/** Étapes Xray (Server / DC) : tableau d’objets { step, data, result }. */
async function fetchXrayTestSteps(key) {
  const r = await jiraGet('/rest/raven/1.0/api/test/' + key + '/step');
  const arr = Array.isArray(r) ? r : (r && Array.isArray(r.steps) ? r.steps : []);
  return arr.map(s => ({ action: String(s.step || s.action || '').trim(), data: String(s.data || '').trim(), expected: String(s.result || s.expected || '').trim() })).filter(s => s.action);
}

/**
 * Texte d'un ticket de test réduit à ses ÉTAPES : si une section « Étapes / Steps / Scénario / Procédure » existe, seule elle est lue ;
 * sinon les sections « Critères d'acceptation / Acceptance criteria / Definition of done » sont retirées. Les critères d'acceptation ne servent jamais à construire un test.
 */
function jiraStepsOnlyText(text) {
  const lines = String(text || '').split('\n');
  const stepsH = /^(?:[ée]tapes?(?: de test)?|steps?(?: to reproduce| de test)?|test steps|sc[ée]nario(?: de test)?|proc[ée]dure(?: de test)?|d[ée]roulement(?: du test)?|actions?)$/i;
  const acH = /^(?:crit[èe]res?(?: d['’]acceptation| d['’]acceptance)?|acceptance criteria|conditions? (?:de )?satisfaction|definition of done|dod|ac|r[èe]gles? de gestion)$/i;
  const clean = (l) => l.trim().replace(/^#{1,6}\s*/, '').replace(/^h[1-6]\.\s*/i, '').replace(/^\*+|\*+$/g, '').replace(/[:：]\s*$/, '').trim();
  const isHeading = (l) => /^#{1,6}\s+\S/.test(l.trim()) || /^h[1-6]\.\s/i.test(l.trim()) || /^\*\*[^*]{2,60}\*\*\s*:?$/.test(l.trim()) || /^[^.!?|\-*\d][^.!?|]{1,58}[:：]$/.test(l.trim());
  let sec = 'other'; const out = [];
  for (const l of lines) {
    if (l.trim() && isHeading(l)) { const h = clean(l); sec = stepsH.test(h) ? 'steps' : acH.test(h) ? 'ac' : 'other'; out.push({ sec: 'head', l }); continue; }
    out.push({ sec, l });
  }
  const hasSteps = out.some(o => o.sec === 'steps');
  return out.filter(o => o.sec !== 'head' && (hasSteps ? o.sec === 'steps' : o.sec !== 'ac')).map(o => o.l).join('\n');
}

/**
 * Fonction injectée dans la page Jira (et ses cadres, Xray Cloud affiche son tableau dans un iframe) : lit le tableau d'étapes
 * « Action / Données / Résultat attendu » tel qu'il est affiché. Fait défiler la liste pour lire aussi les étapes non encore rendues.
 */
async function __xrayTableRead() {
  const norm = (s) => String(s || '').replace(/\s+/g, ' ').trim();
  const KIND = [['action', /^(action|[ée]tape|step)$/i], ['data', /^(donn[ée]es?|data|jeu de donn[ée]es)$/i], ['expected', /^(r[ée]sultat attendu|expected result|expected|r[ée]sultat)$/i]];
  const kindOf = (e) => { if (e.children.length) return null; const t = norm(e.textContent); if (!t || t.length > 20) return null; const k = KIND.find(([, re]) => re.test(t)); return k ? k[0] : null; };
  const result = new Map();
  const scrapeTables = () => {
    document.querySelectorAll('table').forEach(tb => {
      const heads = [...tb.querySelectorAll('th')].map(h => norm(h.textContent)); if (heads.length < 2) return;
      const ia = heads.findIndex(h => KIND[0][1].test(h)), id = heads.findIndex(h => KIND[1][1].test(h)), ie = heads.findIndex(h => KIND[2][1].test(h)); if (ia < 0 || ie < 0) return;
      [...tb.querySelectorAll('tbody tr')].forEach((tr, i) => { const c = [...tr.children].map(x => norm(x.innerText)); if (c[ia]) result.set('t' + i + c[ia], { n: i + 1, action: c[ia], data: id >= 0 ? c[id] || '' : '', expected: c[ie] || '' }); });
    });
  };
  const scrapeDivs = () => {
    const all = [...document.querySelectorAll('body *')], labs = all.map(e => [e, kindOf(e)]).filter(([, k]) => k);
    const acts = labs.filter(([, k]) => k === 'action').map(([e]) => e), count = (el, k) => labs.filter(([e, kk]) => kk === k && el.contains(e)).length;
    for (const A of acts) {
      let R = A.parentElement; while (R && !(count(R, 'expected') >= 1)) R = R.parentElement; if (!R || count(R, 'action') !== 1) continue;
      let R2 = R; while (R2.parentElement && count(R2.parentElement, 'action') === 1 && R2.parentElement !== document.body) R2 = R2.parentElement;
      const valueOf = (kind) => {
        const L = labs.find(([e, k]) => k === kind && R.contains(e)); if (!L) return ''; const lab = L[0]; const lt = norm(lab.textContent);
        let c = lab.parentElement; while (c && c !== R && norm(c.innerText) === lt) c = c.parentElement;
        const others = KIND.filter(([k]) => k !== kind).some(([k]) => labs.some(([e, kk]) => kk === k && c.contains(e)));
        let v = others ? norm((lab.nextElementSibling || {}).innerText) : norm(c.innerText).replace(lt, '').trim();
        if (!v) v = [...c.querySelectorAll('textarea,input')].map(x => x.value).join(' ').trim();
        return v;
      };
      const action = valueOf('action'); if (!action) continue;
      const num = [...R2.querySelectorAll('*')].find(e => !e.children.length && /^\d{1,3}$/.test(norm(e.textContent)));
      result.set('d' + action, { n: num ? +norm(num.textContent) : result.size + 1, action, data: valueOf('data'), expected: valueOf('expected') });
    }
  };
  const scan = () => { scrapeTables(); scrapeDivs(); };
  scan();
  if (result.size) {
    // liste défilante / virtualisée : on fait défiler pour lire toutes les étapes
    const first = [...document.querySelectorAll('body *')].find(e => kindOf(e) === 'action'); let sc = first;
    while (sc && !(sc.scrollHeight > sc.clientHeight + 8 && /(auto|scroll)/.test(getComputedStyle(sc).overflowY))) sc = sc.parentElement;
    if (sc) { const top0 = sc.scrollTop; sc.scrollTop = 0; for (let i = 0; i < 60; i++) { await new Promise(r => setTimeout(r, 180)); scan(); const prev = sc.scrollTop; sc.scrollTop += Math.max(120, sc.clientHeight * 0.8); if (sc.scrollTop === prev) break; } await new Promise(r => setTimeout(r, 180)); scan(); sc.scrollTop = top0; }
  }
  return [...result.values()].sort((a, b) => a.n - b.n);
}

/** Clé de ticket lue dans l'URL d'un onglet Jira (/browse/KEY, selectedIssue=KEY, /issues/KEY). */
function jiraKeyFromUrl(url) { const m = String(url || '').match(/\/browse\/([A-Z][A-Z0-9_]+-\d+)|[?&]selectedIssue=([A-Z][A-Z0-9_]+-\d+)|\/issues\/([A-Z][A-Z0-9_]+-\d+)/i); return m ? (m[1] || m[2] || m[3]).toUpperCase() : ''; }

/** Lit le tableau d'étapes (Xray Cloud notamment) dans un onglet où le ticket est ouvert. Retourne [] si le ticket n'est ouvert nulle part. */
async function jiraStepsFromTabs(key, tabId) {
  let tabs = [];
  try { tabs = tabId ? [await chrome.tabs.get(tabId)] : (await chrome.tabs.query({})).filter(t => jiraKeyFromUrl(t.url) === key.toUpperCase()); } catch (_) { return []; }
  let best = [];
  for (const t of tabs) {
    try {
      const res = await chrome.scripting.executeScript({ target: { tabId: t.id, allFrames: true }, func: __xrayTableRead });
      for (const r of res) if (Array.isArray(r.result) && r.result.length > best.length) best = r.result;
    } catch (_) { /* onglet inaccessible */ }
  }
  return best.map(x => ({ action: String(x.action || '').trim(), data: String(x.data || '').trim(), expected: String(x.expected || '').trim() })).filter(x => x.action);
}

let _xrayOff = false; // Xray absent de l'instance (404) : on ne réessaie plus pour chaque ticket
/** Lit un ticket de test, Xray ou non. Sources essayées dans l'ordre : Xray, champ d'étapes, description, commentaires, sous-tâches. */
async function fetchJiraTest(key, opts) {
  key = key.toUpperCase();
  const issue = await jiraGet('/rest/api/3/issue/' + key, { fields: '*all', expand: 'names' });
  const f = issue.fields || {}, names = issue.names || {};
  const description = jiraStepsOnlyText(fieldText(f.description)).trim(); // hors critères d'acceptation
  let steps = [], source = '', warning = '';
  if (!_xrayOff) {
    try { steps = await fetchXrayTestSteps(key); if (steps.length) source = 'Xray'; }
    catch (e) { if (/Introuvable|404/.test(e.message)) _xrayOff = true; }
  }
  if (!steps.length) { const ts = await jiraStepsFromTabs(key, opts && opts.tabId); if (ts.length) { steps = ts; source = 'Tableau Xray lu dans l’onglet Jira'; } }
  const tryText = (txt, label) => { if (steps.length) return; const st = parseTestStepsFromText(txt).map(x => ({ ...x, data: '' })); if (st.length) { steps = st; source = label; } };
  if (!steps.length) {
    for (const [id, nm] of Object.entries(names)) { if (steps.length) break; if (/^customfield_/.test(id) && /steps?|[ée]tapes?|proc[ée]dure|sc[ée]nario|actions?/i.test(nm) && !/crit[èe]res?|acceptance|acceptation/i.test(nm) && f[id]) tryText(jiraStepsOnlyText(fieldText(f[id])), 'Champ « ' + nm + ' »'); }
  }
  tryText(description, 'Description');
  if (!steps.length) for (const c of ((f.comment && f.comment.comments) || [])) { tryText(jiraStepsOnlyText(fieldText(c.body)), 'Commentaire'); if (steps.length) break; }
  if (!steps.length && (f.subtasks || []).length) { steps = f.subtasks.map(t => ({ action: String(t.fields?.summary || '').trim(), data: '', expected: '' })).filter(x => x.action); if (steps.length) source = 'Sous-tâches'; }
  if (!steps.length) warning = 'Aucune étape structurée trouvée (ni Xray, ni champ d’étapes, description, commentaire ou sous-tâche). Xray Cloud : ouvre le ticket dans Jira (onglet « Détails du test ») puis relance, l’outil lit le tableau Action / Données / Résultat attendu affiché.';
  const cfg = await getJiraConfig();
  const siteHost = String(cfg.site).replace(/^https?:\/\//, '').replace(/\/.*$/, '');
  const urlM = (description + '\n' + steps.map(x => x.action + ' ' + x.data).join('\n')).match(/https?:\/\/[^\s)>\]"'<]+/g) || [];
  const startUrl = (urlM.find(u => { try { return new URL(u).host !== siteHost && !/atlassian\.net/.test(u); } catch (_) { return false; } }) || '').replace(/[.,;]+$/, '');
  return {
    key: issue.key,
    url: (cfg.site ? jiraBase(cfg.site) : 'https://jira.invalid') + '/browse/' + issue.key,
    summary: f.summary || issue.key,
    type: f.issuetype?.name || '',
    status: f.status?.name || '',
    priority: f.priority?.name || '',
    labels: f.labels || [],
    parent: f.parent ? f.parent.key : '',
    description,
    startUrl,
    steps,
    source,
    warning
  };
}

/** Dernier recours, sur confirmation : l'IA découpe le texte du ticket en étapes SANS en inventer (aucune rédaction de cas). */
async function jiraStepsByAI(t) {
  const txt = [t.summary, t.description].filter(Boolean).join('\n\n').slice(0, 6000);
  const r = parseJSON(await callLLM('Tu découpes le texte d’un ticket de test en étapes exécutables dans un navigateur. N’invente AUCUNE étape ni résultat attendu : reprends uniquement ce que le ticket dit. Si le ticket ne décrit aucune action exécutable, renvoie {"steps":[]}. Réponds en JSON strict : {"steps":[{"action":"…","data":"…","expected":"…"}]}', [{ role: 'user', content: txt }], { maxTokens: 1500 }));
  return (r.steps || []).map(x => ({ action: String(x.action || '').trim(), data: String(x.data || '').trim(), expected: String(x.expected || '').trim() })).filter(x => x.action);
}

/** Test Jira → cas au format de l’agent (TC) : sans appel LLM, statut « validated ». */
function jiraTestToCase(t) {
  return {
    id: 'JT-' + t.key,
    storyKey: t.parent || null,
    title: t.summary,
    criteria: [],
    type: 'Nominal',
    priority: /^(highest|critical|bloquant|haute|high)$/i.test(t.priority) ? 'P1' : 'P2',
    owner: '',
    preconditions: '',
    data: '',
    startUrl: t.startUrl || '',
    proof: true, // ticket de test : capture d'écran à chaque étape
    automatable: true,
    source: 'Jira' + (t.source ? ' · ' + t.source : '') + ' · ' + t.key,
    steps: (t.steps || []).map(s => ({ action: s.action, data: s.data || '', expected: s.expected || '' })),
    status: 'validated'
  };
}

// ======================= Mode navigation privée =======================
/** Vrai si l’extension s’exécute dans une fenêtre privée (Chrome : inIncognitoContext ; Firefox : navigation privée). */
function isPrivateContext() {
  try {
    const api = (typeof browser !== 'undefined' && browser.extension) ? browser.extension : (typeof chrome !== 'undefined' ? chrome.extension : null);
    return !!(api && api.inIncognitoContext);
  } catch (_) { return false; }
}
/** Note affichée dans les écrans Jira quand on est en privé. */
function privateModeNote(cfg) {
  if (!isPrivateContext()) return '';
  return cfg && /^(token|pat|mcp)$/.test(cfg.auth)
    ? '🕶 Navigation privée : jeton API actif, aucune session du navigateur requise.'
    : '🕶 Navigation privée : la session Jira du navigateur n’y est pas partagée. Passe en « jeton API » (Options → Jira) ou connecte-toi à Jira dans cette fenêtre.';
}

// ======================= Reproduction d’une anomalie (un seul cas) =======================
// Un bug / une anomalie devient UN cas de reproduction : les étapes de reproduction de la description,
// et le résultat attendu comme vérification finale. Le résultat constaté est rappelé dans les préconditions.
const isBugType = (name) => /bug|anomal|d[ée]faut|incident/i.test(String(name || ''));
const REPRO_HDR = /^(?:#+\s*)?(?:\*\*)?\s*(?:[ée]tapes?\s+(?:de\s+)?(?:reproduction|pour\s+reproduire)|steps?\s+to\s+reproduce|reproduction|reproduire)\s*(?:\*\*)?\s*:?\s*$/i;
const EXPECTED_HDR = /^(?:#+\s*)?(?:\*\*)?\s*(?:r[ée]sultats?\s+attendus?|comportement\s+attendu|expected\s+(?:result|behaviou?r))\s*(?:\*\*)?\s*:?\s*(.*)$/i;
const ACTUAL_HDR = /^(?:#+\s*)?(?:\*\*)?\s*(?:r[ée]sultats?\s+(?:obtenus?|constat[ée]s?|observ[ée]s?)|comportement\s+(?:obtenu|constat[ée]|observ[ée])|actual\s+(?:result|behaviou?r))\s*(?:\*\*)?\s*:?\s*(.*)$/i;
const OTHER_HDR = /^(?:#+\s|(?:environnement|pi[eè]ces?\s+jointes?|attachments?|contexte|donn[ée]es?|pr[ée]conditions?|s[ée]v[ée]rit[ée]|priorit[ée]|version|navigateur)\s*:)/i;

/** Lit la description d’une anomalie : étapes de reproduction, résultat attendu, résultat constaté. */
function parseBugRepro(text) {
  const out = { steps: [], expected: '', actual: '' };
  let state = 'none';
  const lines = String(text || '').split('\n').map(l => l.trim());
  for (const raw of lines) {
    if (!raw) continue;
    if (REPRO_HDR.test(raw)) { state = 'steps'; continue; }
    let m = raw.match(EXPECTED_HDR);
    if (m) { state = 'exp'; if (m[1]) out.expected = (out.expected ? out.expected + ' ' : '') + m[1].trim(); continue; }
    m = raw.match(ACTUAL_HDR);
    if (m) { state = 'act'; if (m[1]) out.actual = (out.actual ? out.actual + ' ' : '') + m[1].trim(); continue; }
    if (OTHER_HDR.test(raw)) { state = 'none'; continue; }
    if (state === 'steps') {
      const body = raw.replace(/^(?:\d+[.)]|[-*]|\[ \])\s+/, '');
      if (body) out.steps.push(splitStepLine(body));
    } else if (state === 'exp') out.expected = (out.expected ? out.expected + ' ' : '') + raw;
    else if (state === 'act') out.actual = (out.actual ? out.actual + ' ' : '') + raw;
  }
  out.steps = out.steps.filter(s => s.action);
  return out;
}

/** Lit l’anomalie et construit son cas de reproduction. */
async function fetchJiraBugRepro(key) {
  key = key.toUpperCase();
  const issue = await jiraGet('/rest/api/3/issue/' + key, { fields: 'summary,description,issuetype,status,priority,parent', expand: 'names' });
  const f = issue.fields || {};
  const description = fieldText(f.description).trim();
  let r = parseBugRepro(description);
  // Attendu absent des rubriques classiques : détection élargie (Comportement souhaité, Gherkin « Alors », tableau, critères…)
  if (!r.expected && typeof ticketExpected === 'function') { const xs = ticketExpected(description).filter(x => !/^Exigence/.test(x.source)); if (xs.length) r.expected = xs.map(x => x.text).join(' ; '); }
  let source = r.steps.length ? 'Étapes de reproduction' : '';
  if (!r.steps.length) {
    const alt = parseTestStepsFromText(description);
    if (alt.length) { r.steps = alt; source = 'Liste de la description'; }
  }
  let warning = '';
  if (!r.steps.length) { r.steps = [{ action: 'Reproduire : ' + (f.summary || key), expected: '' }]; source = 'Résumé seul'; warning = 'Aucune étape de reproduction dans la description : cas réduit au résumé, à compléter.'; }
  return {
    key: issue.key,
    url: jiraBase((await getJiraConfig()).site) + '/browse/' + issue.key,
    summary: f.summary || issue.key,
    type: f.issuetype?.name || '',
    status: f.status?.name || '',
    priority: f.priority?.name || '',
    parent: f.parent ? f.parent.key : '',
    description,
    steps: r.steps,
    expected: r.expected,
    actual: r.actual,
    source,
    warning
  };
}

/** Anomalie → UN cas de reproduction (étapes + vérification du résultat attendu), statut « validated ». */
function bugReproToCase(b) {
  const steps = (b.steps || []).map(s => ({ action: s.action, data: s.data || '', expected: s.expected || '' }));
  if (b.expected) {
    const last = steps[steps.length - 1];
    if (last && !last.expected) last.expected = b.expected;
    else if (!last || last.expected !== b.expected) steps.push({ action: 'Vérifier le résultat attendu', data: '', expected: b.expected });
  }
  return {
    id: 'BR-' + b.key,
    storyKey: b.parent || null,
    title: 'Reproduction ' + b.key + ' — ' + b.summary,
    criteria: [],
    type: 'Non-régression',
    priority: /^(highest|critical|bloquant|haute|high)$/i.test(b.priority) ? 'P1' : 'P2',
    owner: '',
    preconditions: 'Anomalie ' + b.key + ' à reproduire.' + (b.actual ? ' Résultat constaté dans Jira : ' + b.actual : ''),
    data: '',
    startUrl: '',
    automatable: true,
    source: 'Jira · anomalie · ' + b.key + (b.source ? ' · ' + b.source : ''),
    steps,
    status: 'validated'
  };
}

// Agents Rovo retirés (3.126) : la liste mémorisée par la 3.124 est effacée.
try { if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) { const pr = chrome.storage.local.remove('rovoAgents'); if (pr && pr.catch) pr.catch(() => {}); } } catch (_) { /* stockage indisponible */ }
/** Image jointe au ticket → data URL (réduite) pour la lecture de l'attendu par l'IA. */
async function jiraImageData(img) {
  const blob = await jiraGet('/rest/api/3/attachment/content/' + img.id, {}, { binary: true });
  return await new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.onerror = () => rej(new Error('image illisible')); fr.readAsDataURL(blob); });
}
