// 🚀 Audit d'accessibilité : page du SITE à tester (jamais la page du ticket Jira) + bloc de lancement.
// La page est cherchée dans le texte (descriptif du ticket, besoin décrit) : adresses écrites, chemins écrits, pages nommées (« page panier »).
// Rien n'est inventé : une page nommée sans adresse n'est proposée que si un onglet déjà ouvert y correspond ; sinon la testeuse l'ouvre ou saisit l'adresse.

/** L'onglet est-il une page Jira / Atlassian (ticket) et non la page du site à tester ? */
function a11yIsJiraTab(t) {
  const u = (t && t.url) || ''; if (!u) return false;
  try { if (/(^|\.)atlassian\.(net|com)$/i.test(new URL(u).host)) return true; } catch (_) { return false; }
  return typeof jiraKeyFromUrl === 'function' && !!jiraKeyFromUrl(u);
}
const a11yIsJiraUrl = (u) => a11yIsJiraTab({ url: u });

/**
 * Pages du site citées dans un texte. tabs = onglets ouverts (non Jira). Fonction sans effet de bord.
 * @returns {Array<{url:string,label:string,origin:string,tabId?:number,missing?:boolean}>}
 */
function a11yPagesFromText(text, tabs) {
  const out = [], seen = new Set(), t = String(text || '');
  const add = (o) => { const k = o.url ? epNormUrl(o.url) : 'n:' + o.label; if (seen.has(k)) return; seen.add(k); out.push(o); };
  const det = epDetect([{ id: 'D', title: t, steps: [] }]);
  for (const pg of det.pages) {
    if (pg.url && !a11yIsJiraUrl(pg.url)) { add({ url: pg.url, label: pg.label, origin: 'écrite dans le texte' }); continue; }
    if (pg.url) continue;
    const tb = (tabs || []).find(x => epTabMatches(pg, x));
    if (tb) add({ url: tb.url, label: pg.label + ' · onglet ouvert', origin: 'page « ' + pg.named + ' » citée, retrouvée dans un onglet ouvert', tabId: tb.id });
    else add({ url: '', label: pg.label, origin: 'page citée sans adresse : ouvre-la ou saisis son adresse', missing: true });
  }
  // chemins relatifs (« /panier ») sans adresse complète dans le texte : site déduit d'un onglet ouvert (non Jira)
  if (!det.pages.some(p => p.url) && tabs && tabs[0]) {
    let base = ''; try { base = new URL(tabs[0].url).origin; } catch (_) { base = ''; }
    let m; EP_REL_RE.lastIndex = 0;
    while (base && (m = EP_REL_RE.exec(t))) { const rel = m[1].replace(/[.,;:]+$/, ''); if (rel.length > 2 && !/^\/(ou|et)$/i.test(rel)) add({ url: base + rel, label: rel, origin: 'chemin écrit dans le texte, site de l’onglet ouvert « ' + String(tabs[0].title || base).slice(0, 40) + ' »' }); }
  }
  return out.slice(0, 8);
}

/** Onglet ouvert (non Jira) affichant cette adresse. */
async function a11yTabForUrl(url) {
  const w = epNormUrl(url); if (!w) return null;
  return (await epTabs()).find(t => !a11yIsJiraTab(t) && epNormUrl(t.url) === w) || null;
}

/** Repère la page dans les onglets (sinon l'ouvre dans un NOUVEL onglet : l'onglet du ticket est conservé). Domaines autorisés uniquement. */
async function a11yOpenSitePage(url) {
  if (!/^https?:\/\//.test(url)) throw new Error('Adresse http(s) attendue.');
  if (a11yIsJiraUrl(url)) throw new Error('Cette adresse est celle d’un ticket Jira, pas celle du site à tester.');
  const have = await a11yTabForUrl(url);
  if (have) { await chrome.tabs.update(have.id, { active: true }); try { await chrome.windows.update(have.windowId, { focused: true }); } catch (_) { /* fenêtre */ } return { tab: have, opened: false }; }
  if (typeof isAllowedUrl === 'function' && !(await isAllowedUrl(url))) throw new Error('Domaine hors périmètre (Options › Domaines autorisés) : ' + url);
  const t = await chrome.tabs.create({ url, active: true });
  await new Promise((res) => { const to = setTimeout(res, 15000); const on = (id, ci) => { if (id === t.id && ci.status === 'complete') { chrome.tabs.onUpdated.removeListener(on); clearTimeout(to); res(); } }; chrome.tabs.onUpdated.addListener(on); });
  return { tab: await chrome.tabs.get(t.id), opened: true };
}

/** Texte d'un ticket Jira (lecture seule) servant à chercher la page. */
async function a11yTicketText(key) {
  const s = await fetchStory(key);
  return [s.summary, s.description, ...(s.acceptance || []).map(a => a.name + ' :\n' + a.text), ...(s.comments || []).map(c => c.replace(/^[^:]*\)\s*:\s*/, ''))].filter(Boolean).join('\n\n');
}
