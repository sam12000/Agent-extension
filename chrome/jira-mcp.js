// 🔌 Jira par serveur MCP (Atlassian Rovo MCP) avec clé API — LECTURE SEULE.
// Utilisé quand Options › Jira › Connexion = « Serveur MCP Atlassian ». Les mêmes appels de lecture que l'API REST (ticket, recherche JQL,
// projets, profil) sont traduits en outils MCP de lecture ; tout outil d'écriture est refusé ici, quel que soit le serveur.
// Authentification : clé API / jeton porteur (Bearer) ou e-mail + jeton API (Basic). Aucune clé dans l'URL.

const JIRA_MCP_DEFAULT_URL = 'https://mcp.atlassian.com/v1/mcp';
const JIRA_MCP_WRITE_RE = /(create|edit|update|add|transition|delete|remove|assign|link|move|set|comment|worklog|upload|import|run|execute)/i;
const JIRA_MCP_READ_RE = /^(get|search|list|fetch|lookup|atlassianUserInfo|atlassianHome)/i;
const jiraMcpToolAllowed = (name) => JIRA_MCP_READ_RE.test(name) && !JIRA_MCP_WRITE_RE.test(name);
let __jiraMcp = null; // { key, session, cloudId, id }

function jiraMcpHeaders(cfg, session) {
  const h = { 'content-type': 'application/json', accept: 'application/json, text/event-stream' };
  if (cfg.mcpAuth === 'basic') {
    if (!cfg.email || !cfg.token) throw new Error('E-mail ou jeton API manquant pour le serveur MCP (Options → Jira)');
    h.Authorization = 'Basic ' + btoa(unescape(encodeURIComponent(cfg.email + ':' + cfg.token)));
  } else {
    if (!cfg.token) throw new Error('Clé API MCP manquante (Options → Jira)');
    h.Authorization = 'Bearer ' + cfg.token;
  }
  if (session) { h['Mcp-Session-Id'] = session; h['MCP-Protocol-Version'] = '2025-06-18'; }
  return h;
}
async function jiraMcpRpc(cfg, method, params, notify) {
  const st = __jiraMcp || (__jiraMcp = {});
  const url = (cfg.mcpUrl || JIRA_MCP_DEFAULT_URL).trim();
  if (!/^https:\/\//i.test(url)) throw new Error('Le serveur MCP doit être en https.');
  const id = notify ? undefined : (st.id = (st.id || 0) + 1);
  let res;
  try { res = await fetch(url, { method: 'POST', headers: jiraMcpHeaders(cfg, st.session), body: JSON.stringify({ jsonrpc: '2.0', ...(id ? { id } : {}), method, params: params || {} }), credentials: 'omit', cache: 'no-store' }); }
  catch (e) { throw new Error('Serveur MCP injoignable (' + new URL(url).host + ') : ' + e.message); }
  if (res.status === 401 || res.status === 403) throw new Error('Le serveur MCP refuse la clé (clé API, e-mail ou droits « lecture » à vérifier ; l’administrateur Atlassian doit autoriser les clés API pour MCP).');
  const sid = res.headers.get('mcp-session-id'); if (sid) st.session = sid;
  const txt = await res.text();
  if (!res.ok) throw new Error('MCP ' + res.status + ' : ' + txt.slice(0, 200));
  if (notify || !txt.trim()) return null;
  let msg = null;
  if (/^\s*[{[]/.test(txt)) msg = JSON.parse(txt);
  else for (const line of txt.split(/\r?\n/)) { if (!line.startsWith('data:')) continue; try { const j = JSON.parse(line.slice(5)); if (j.id === id || j.result || j.error) { msg = j; if (j.id === id) break; } } catch (_) { /* ligne non JSON */ } }
  if (!msg) throw new Error('Réponse MCP illisible.');
  if (msg.error) throw new Error('MCP : ' + (msg.error.message || JSON.stringify(msg.error)).slice(0, 200));
  return msg.result;
}
async function jiraMcpInit(cfg) {
  const key = (cfg.mcpUrl || '') + '|' + cfg.mcpAuth + '|' + (cfg.token || '').slice(-6);
  if (__jiraMcp && __jiraMcp.key === key && __jiraMcp.ready) return;
  __jiraMcp = { key };
  await jiraMcpRpc(cfg, 'initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'QA Agent (lecture seule)', version: '1' } });
  await jiraMcpRpc(cfg, 'notifications/initialized', {}, true).catch(() => {});
  __jiraMcp.ready = true;
}
async function jiraMcpTools(cfg) { await jiraMcpInit(cfg); const r = await jiraMcpRpc(cfg, 'tools/list', {}); return (r && r.tools) || []; }
/** Appelle un outil de LECTURE ; renvoie le JSON (ou le texte) du premier contenu. */
async function jiraMcpCall(cfg, name, args) {
  if (!jiraMcpToolAllowed(name)) throw new Error('Outil MCP refusé (lecture seule) : ' + name);
  await jiraMcpInit(cfg);
  const r = await jiraMcpRpc(cfg, 'tools/call', { name, arguments: args || {} });
  const text = ((r && r.content) || []).filter(c => c.type === 'text').map(c => c.text).join('\n');
  if (r && r.isError) throw new Error('MCP ' + name + ' : ' + text.slice(0, 200));
  try { return JSON.parse(text); } catch (_) { return r && r.structuredContent ? r.structuredContent : text; }
}
async function jiraMcpCloudId(cfg) {
  if (__jiraMcp && __jiraMcp.cloudId) return __jiraMcp.cloudId;
  const list = await jiraMcpCall(cfg, 'getAccessibleAtlassianResources', {});
  const arr = Array.isArray(list) ? list : (list && (list.resources || list.sites)) || [];
  if (!arr.length) throw new Error('Le serveur MCP ne voit aucun site Atlassian pour cette clé.');
  const host = String(cfg.site || '').replace(/^https?:\/\//, '').replace(/\/.*$/, '').toLowerCase();
  const hit = arr.find(s => host && String(s.url || '').toLowerCase().includes(host)) || arr[0];
  return (__jiraMcp.cloudId = hit.id || hit.cloudId);
}
/** Traduit un GET REST de la liste blanche en appel MCP de lecture, au même format de réponse que l'API REST. */
async function jiraMcpGet(path, params, cfg) {
  if (/^\/rest\/api\/3\/myself$/.test(path)) {
    const u = await jiraMcpCall(cfg, 'atlassianUserInfo', {}); return { displayName: u.name || u.displayName || u.email || 'compte MCP', emailAddress: u.email || '', accountId: u.account_id || u.accountId || '' };
  }
  const cloudId = await jiraMcpCloudId(cfg);
  let m;
  if ((m = path.match(/^\/rest\/api\/3\/issue\/([A-Z][A-Z0-9_]+-\d+)$/))) {
    const d = await jiraMcpCall(cfg, 'getJiraIssue', { cloudId, issueIdOrKey: m[1], ...(params.fields ? { fields: String(params.fields).split(',') } : {}), ...(params.expand ? { expand: params.expand } : {}) });
    return d && d.fields ? d : (d && d.issue) || d;
  }
  if (path === '/rest/api/3/search/jql') {
    const d = await jiraMcpCall(cfg, 'searchJiraIssuesUsingJql', { cloudId, jql: params.jql, maxResults: +params.maxResults || 50, ...(params.fields ? { fields: String(params.fields).split(',') } : {}) });
    return Array.isArray(d) ? { issues: d, isLast: true } : (d && d.issues ? d : { issues: [], isLast: true });
  }
  if (path === '/rest/api/3/project/search') {
    const d = await jiraMcpCall(cfg, 'getVisibleJiraProjects', { cloudId, action: 'view' });
    const arr = Array.isArray(d) ? d : (d && (d.values || d.projects)) || [];
    return { values: arr, isLast: true };
  }
  throw new Error('Non disponible via le serveur MCP (' + path.replace(/^\/rest\/(api\/3\/)?/, '') + ') : passe en « jeton API » pour cette fonction (champs, favoris, pièces jointes, Xray).');
}
