// 📑 Repères des pages testées : chaque onglet ouvert ou testé par l'agent est repéré, avec le(s) module(s) qui l'ont
// testé et leur retour (en cours, conforme, écarts). Deux affichages :
//  - dans la page : un petit repère « 🧪 QA007 » (coin bas gauche, shadow DOM fermé : invisible pour les tests,
//    l'accessibilité et les instantanés de l'agent), repliable, masquable par l'option « Repère visible dans les pages » ;
//  - dans le panneau : la page du module 📑 Pages testées (liste, aller à l'onglet, retirer le repère).
// Les modules sont repérés en enveloppant leurs fonctions de lancement (exécution, page, cyber, accessibilité, juridique,
// tracking, IHM, performance) : aucun changement dans leur logique. Charger ce fichier en dernier.

const QA_TAG_KEY = 'qaPageTags';
let qaTags = {}; // { [tabId]: { tabId, url, title, at, mods: { [module]: { state, detail, at } } } }
let qaTagBadge = true;
const QA_TAG_ST = { run: ['⏳', 'en cours', '#2563eb'], ok: ['✅', 'conforme', '#15803d'], ko: ['❌', 'écarts', '#b91c1c'], done: ['✔', 'terminé', '#475569'] };
(async () => { try { const s = await chrome.storage.local.get([QA_TAG_KEY, 'qaTagCfg']); qaTags = s[QA_TAG_KEY] || {}; qaTagBadge = !(s.qaTagCfg && s.qaTagCfg.badge === false); await qaTagPrune(); } catch (_) { /* stockage */ } })();
async function qaTagPrune() {
  for (const id of Object.keys(qaTags)) { try { await chrome.tabs.get(+id); } catch (_) { delete qaTags[id]; } }
  try { await chrome.storage.local.set({ [QA_TAG_KEY]: qaTags }); } catch (_) { /* stockage */ }
}
/** Repère l'onglet : module, état (run | ok | ko | done) et détail court. */
async function qaTag(tabId, mod, state, detail) {
  if (tabId == null) return;
  let t = null; try { t = await chrome.tabs.get(tabId); } catch (_) { return; }
  if (!/^https?:/.test(t.url || '')) return;
  const e = qaTags[tabId] = qaTags[tabId] || { tabId, mods: {} };
  Object.assign(e, { url: t.url, title: t.title || '', at: Date.now() });
  e.mods[mod] = { state, detail: String(detail || '').slice(0, 140), at: Date.now() };
  try { await chrome.storage.local.set({ [QA_TAG_KEY]: qaTags }); } catch (_) { /* stockage */ }
  qaTagBadgeShow(tabId);
  qaTagRenderList();
}
async function qaTagTabNow() { try { const t = typeof getTab === 'function' ? await getTab() : null; return t ? t.id : null; } catch (_) { return null; } }

/** Repère dans la page (fonction auto-suffisante, injectée). */
function qaTagInPage(data) {
  let host = document.getElementById('qa-agent-tag');
  if (!data) { if (host) host.remove(); return; }
  if (!host) { host = document.createElement('div'); host.id = 'qa-agent-tag'; host.setAttribute('aria-hidden', 'true'); host.style.cssText = 'position:fixed;left:8px;bottom:8px;z-index:2147483646;all:initial;position:fixed;left:8px;bottom:8px;z-index:2147483646'; (document.body || document.documentElement).appendChild(host); host.__sr = host.attachShadow({ mode: 'closed' }); }
  const sr = host.__sr; if (!sr) return;
  const open = host.dataset.open !== '0';
  sr.innerHTML = `<style>.b{font:12px/1.35 system-ui,sans-serif;color:#0f172a;background:#fff;border:2px solid #7c3aed;border-radius:10px;box-shadow:0 4px 14px rgba(0,0,0,.18);max-width:320px;overflow:hidden}
    .h{display:flex;align-items:center;gap:6px;padding:4px 8px;background:#7c3aed;color:#fff;font-weight:700;cursor:pointer}.h span{flex:1}.x{cursor:pointer;opacity:.85}
    .l{padding:4px 8px}.r{display:flex;gap:6px;align-items:baseline;margin:2px 0}.r b{white-space:nowrap}.d{color:#475569;font-size:11px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:190px}</style>
    <div class="b"><div class="h" data-t="1"><span>🧪 QA007 · page testée (${data.mods.length})</span><span class="x" data-x="1" title="Masquer jusqu’au prochain chargement">✕</span></div>
    ${open ? `<div class="l">${data.mods.map(m => `<div class="r"><span>${m.icon}</span><b style="color:${m.color}">${m.mod}</b><span class="d">${m.label}${m.detail ? ' · ' + m.detail : ''}</span></div>`).join('')}<div class="r"><a href="#" data-back="1" style="color:#15803d;font-weight:700;text-decoration:underline" title="Retourne à l’onglet qui a lancé l’agent (exécution en cours ou résultats) et rouvre son panneau">↩ Page de l’agent (exécution / résultats)</a></div></div>` : ''}</div>`;
  const bk = sr.querySelector('[data-back]'); if (bk) bk.onclick = (e) => { e.preventDefault(); e.stopPropagation(); try { chrome.runtime.sendMessage({ type: 'qa:panelAct', act: 'back' }); } catch (_) { /* extension rechargée */ } };
  sr.querySelector('[data-t]').onclick = (e) => { if (e.target.dataset.x) { host.remove(); return; } host.dataset.open = open ? '0' : '1'; qaTagInPage(data); };
}
async function qaTagBadgeShow(tabId) {
  const e = qaTags[tabId];
  const data = qaTagBadge && e ? { mods: Object.entries(e.mods).sort((a, b) => b[1].at - a[1].at).map(([mod, v]) => ({ mod, icon: (QA_TAG_ST[v.state] || QA_TAG_ST.done)[0], label: (QA_TAG_ST[v.state] || QA_TAG_ST.done)[1], color: (QA_TAG_ST[v.state] || QA_TAG_ST.done)[2], detail: v.detail })) } : null;
  try { await chrome.scripting.executeScript({ target: { tabId }, func: qaTagInPage, args: [data] }); } catch (_) { /* page protégée */ }
}
// Rechargement / navigation d'un onglet repéré : le repère revient (adresse mise à jour)
try { chrome.tabs.onUpdated.addListener((id, ch) => { if (!qaTags[id]) return; if (ch.status === 'complete') { chrome.tabs.get(id).then(t => { qaTags[id].url = t.url; qaTags[id].title = t.title || ''; qaTagRenderList(); }).catch(() => {}); qaTagBadgeShow(id); } }); chrome.tabs.onRemoved.addListener((id) => { if (qaTags[id]) { delete qaTags[id]; chrome.storage.local.set({ [QA_TAG_KEY]: qaTags }).catch(() => {}); qaTagRenderList(); } }); } catch (_) { /* hors extension */ }

// ---- Enveloppes des lancements des modules ----
function qaTagWrap(name, mod, getTabId, judge) {
  const orig = window[name]; if (typeof orig !== 'function' || orig.__qaTag) return;
  const w = async function (...args) {
    let tabId = null; try { tabId = await getTabId(args); } catch (_) { tabId = null; }
    if (tabId != null) qaTag(tabId, mod, 'run', '');
    try {
      const res = await orig.apply(this, args);
      if (tabId != null) { let j = null; try { j = judge(res); } catch (_) { j = null; } qaTag(tabId, mod, j ? j[0] : 'done', j ? j[1] : ''); }
      return res;
    } catch (e) { if (tabId != null) qaTag(tabId, mod, 'ko', 'erreur : ' + String(e.message || e).slice(0, 80)); throw e; }
  };
  w.__qaTag = true; window[name] = w;
}
function qaTagInstall() {
  const argTab = (a) => a[0];
  qaTagWrap('runPlan', '▶ Exécution', async () => (typeof runTabId !== 'undefined' && runTabId != null ? runTabId : qaTagTabNow()), (r) => r ? [r.verdict === 'PASS' ? 'ok' : 'ko', `${(r.plan && r.plan.title) || ''} — ${r.verdict}`.replace(/^ — /, '')] : null);
  qaTagWrap('pcRun', '🎯 Page', async (a) => (a[1] && a[1].tab ? a[1].tab.id : qaTagTabNow()), () => ['done', 'contrôles de la page']);
  qaTagWrap('cyberAnalyzeTab', '🛡 Cyber', argTab, (r) => { const n = r.results.filter(x => x.statut === 'ko').length; return [n ? 'ko' : 'ok', n ? n + ' faille(s)' : 'aucune faille']; });
  qaTagWrap('runA11yAudit', '♿ Accessibilité', argTab, (r) => { const n = (r && r.violations || []).length; return [n ? 'ko' : 'ok', n ? n + ' type(s) de constat' : 'aucun constat']; });
  qaTagWrap('runLegalAudit', '⚖️ Juridique', argTab, (r) => { const n = (r && r.findings || []).length; return [n ? 'ko' : 'ok', n ? n + ' constat(s)' : 'conforme']; });
  qaTagWrap('trkCaptureEnsure', '🏷 Tracking', argTab, () => ['run', 'capture des envois']);
  qaTagWrap('ihmRun', '🎨 IHM', () => qaTagTabNow(), () => ['done', 'comparaison à la maquette']);
  qaTagWrap('perfMeasure', '⏱ Performance', argTab, () => ['done', 'mesure faite']);
}
qaTagInstall();

// ---- 📑 Page du module dans le panneau ----
function qaTagListHtml() {
  const rows = Object.values(qaTags).sort((a, b) => b.at - a.at);
  if (!rows.length) return '<div class="meta">Aucune page testée pour l’instant : chaque page ouverte ou testée par un module apparaîtra ici.</div>';
  return `<table class="ihm" style="font-size:12px;width:100%"><thead><tr><th>Page</th><th>Module(s) et retour</th><th></th></tr></thead><tbody>${rows.map(e => `<tr><td><b>${esc(String(e.title || '').slice(0, 60))}</b><div class="meta" style="word-break:break-all">${esc(e.url)}</div><div class="meta">${new Date(e.at).toLocaleTimeString((self.qaLoc ? self.qaLoc() : 'fr-FR'))}</div></td>
    <td>${Object.entries(e.mods).sort((a, b) => b[1].at - a[1].at).map(([m, v]) => { const s = QA_TAG_ST[v.state] || QA_TAG_ST.done; return `<div>${s[0]} <b style="color:${s[2]}">${esc(m)}</b> <span class="meta">${s[1]}${v.detail ? ' · ' + esc(v.detail) : ''}</span></div>`; }).join('')}</td>
    <td><button data-qt="go" data-id="${e.tabId}" title="Aller à cet onglet">👁</button> <button data-qt="rm" data-id="${e.tabId}" title="Retirer le repère de cette page">🧹</button></td></tr>`).join('')}</tbody></table>`;
}
function qaTagRenderList() { document.querySelectorAll('[data-qtlist]').forEach(x => { x.innerHTML = qaTagListHtml(); }); }
async function openTagsCard() {
  const card = add('plan card-in', `<h3>📑 Pages testées par l’agent</h3>
    <div class="meta">Chaque onglet ouvert ou testé par un module est repéré : le module, son état (⏳ en cours, ✅ conforme, ❌ écarts, ✔ terminé) et un détail. Dans la page, un repère « 🧪 QA007 » (coin bas gauche) donne le même retour ; il n’est vu ni par les tests, ni par l’audit d’accessibilité, ni par l’agent.</div>
    <label style="display:flex;gap:6px;font-weight:400"><input type="checkbox" data-qt="badge" ${qaTagBadge ? 'checked' : ''} style="width:auto"> Repère visible dans les pages</label>
    <div data-qtlist>${qaTagListHtml()}</div>
    <div class="acts"><button data-qt="clear">🧹 Retirer tous les repères</button></div>`, true);
  card.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-qt]'); if (!b || b.tagName !== 'BUTTON') return;
    const id = +b.dataset.id;
    if (b.dataset.qt === 'go') { try { const t = await chrome.tabs.update(id, { active: true }); await chrome.windows.update(t.windowId, { focused: true }); } catch (_) { add('err', 'Onglet fermé.'); } }
    if (b.dataset.qt === 'rm') { delete qaTags[id]; await chrome.storage.local.set({ [QA_TAG_KEY]: qaTags }); try { await chrome.scripting.executeScript({ target: { tabId: id }, func: qaTagInPage, args: [null] }); } catch (_) { /* onglet fermé */ } qaTagRenderList(); }
    if (b.dataset.qt === 'clear') { for (const k of Object.keys(qaTags)) { try { await chrome.scripting.executeScript({ target: { tabId: +k }, func: qaTagInPage, args: [null] }); } catch (_) { /* onglet fermé */ } } qaTags = {}; await chrome.storage.local.set({ [QA_TAG_KEY]: qaTags }); qaTagRenderList(); }
  });
  card.querySelector('[data-qt=badge]').addEventListener('change', async (e) => { qaTagBadge = e.target.checked; await chrome.storage.local.set({ qaTagCfg: { badge: qaTagBadge } }); for (const k of Object.keys(qaTags)) qaTagBadgeShow(+k); });
  return card;
}
const _tagsBtn = document.getElementById('tagsBtn');
if (_tagsBtn) _tagsBtn.onclick = () => openTagsCard();
