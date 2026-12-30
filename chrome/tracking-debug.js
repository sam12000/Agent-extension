/* 🏷 Tracking (module fusionné) : débogueur en direct des envois de mesure (GA4, GTM, Meta, TikTok, Adobe…) et des pushs dataLayer
   de l’onglet actif, à la manière d’un débogueur d’analytics. Lecture seule : aucune donnée n’est envoyée ailleurs. */

// Exécuté DANS la page (monde MAIN) : pose les crochets une seule fois et renvoie les événements capturés depuis le dernier appel.
function trkDbgTick() {
  if (!window.__trkDbgOn) {
    window.__trkDbgOn = true; window.__trkDbgQ = [];
    const VEND = [[/google-analytics\.com|analytics\.google\.com|\/g\/collect/, 'Google Analytics 4'], [/googletagmanager/, 'Google Tag Manager'],
      [/doubleclick|googleadservices|googleads/, 'Google Ads'], [/facebook\.com\/tr|connect\.facebook/, 'Meta Pixel'], [/analytics\.tiktok/, 'TikTok Pixel'],
      [/omtrdc|demdex|adobedtm/, 'Adobe'], [/xiti|atinternet/, 'AT Internet'], [/hotjar/, 'Hotjar'], [/clarity\.ms/, 'Microsoft Clarity'], [/criteo/, 'Criteo']];
    const vendorOf = (u) => { for (const [re, n] of VEND) if (re.test(String(u || ''))) return n; return ''; };
    const paramsOf = (u, body) => {
      const o = {};
      try { const x = new URL(String(u), location.href); x.searchParams.forEach((v, k) => { if (Object.keys(o).length < 60) o[k] = String(v).slice(0, 200); }); } catch (_) { /* URL relative invalide */ }
      if (typeof body === 'string' && body.length < 6000) { try { new URLSearchParams(body).forEach((v, k) => { if (!(k in o) && Object.keys(o).length < 60) o[k] = String(v).slice(0, 200); }); } catch (_) { /* corps non formulaire */ } }
      return o;
    };
    const push = (q) => { if (window.__trkDbgQ.length < 500) window.__trkDbgQ.push(q); };
    const onCall = (type, u, body) => {
      const v = vendorOf(u); if (!v) return;
      const p = paramsOf(u, body);
      // GA4 : nom d’événement dans « en » ; Meta : « ev » ; Universal : « t » (ex. pageview)
      push({ t: Date.now(), vendor: v, type, url: String(u).split('?')[0].slice(0, 200), event: p.en || p.ev || p.t || '', params: p });
    };
    const of = window.fetch;
    if (typeof of === 'function') window.fetch = function (input, init) { try { onCall('requête', typeof input === 'string' ? input : (input && input.url), init && init.body); } catch (_) { /* ignoré */ } return of.apply(this, arguments); };
    const oo = XMLHttpRequest.prototype.open, os = XMLHttpRequest.prototype.send;
    XMLHttpRequest.prototype.open = function (m, u) { this.__trkU = u; return oo.apply(this, arguments); };
    XMLHttpRequest.prototype.send = function (b) { try { onCall('requête', this.__trkU, typeof b === 'string' ? b : null); } catch (_) { /* ignoré */ } return os.apply(this, arguments); };
    if (navigator.sendBeacon) { const ob = navigator.sendBeacon.bind(navigator); navigator.sendBeacon = function (u, d) { try { onCall('beacon', u, typeof d === 'string' ? d : null); } catch (_) { /* ignoré */ } return ob(u, d); }; }
    // Envois partis AVANT la pose des crochets (chargement de la page) : lus une fois dans la liste des ressources
    try { performance.getEntriesByType('resource').forEach(e => { if (vendorOf(e.name)) onCall('chargement', e.name, null); }); } catch (_) { /* non supporté */ }
    try { new PerformanceObserver(list => list.getEntries().forEach(e => { if (['img', 'beacon', 'ping', 'other'].includes(e.initiatorType) && vendorOf(e.name)) onCall('pixel', e.name, null); })).observe({ type: 'resource', buffered: false }); } catch (_) { /* non supporté */ }
    const hookDL = () => {
      const dl = window.dataLayer; if (!Array.isArray(dl) || dl.__trk) return; dl.__trk = true;
      const flat = (o) => Object.fromEntries(Object.entries(o || {}).filter(([k]) => k !== 'event').slice(0, 40).map(([k, v]) => [k, v && typeof v === 'object' ? JSON.stringify(v).slice(0, 1500) : String(v).slice(0, 200)]));
      const dlEv = (a, type) => {
        try {
          if (!a || typeof a !== 'object') return;
          // gtag('event', 'add_to_cart', {...}) pousse un objet « arguments » : [ 'event', nom, paramètres ]
          if (typeof a.length === 'number' && a[0] !== undefined) { if (a[0] === 'event' && a[1]) push({ t: Date.now(), vendor: 'dataLayer', type: type + ' (gtag)', url: '', event: String(a[1]), params: flat(a[2]) }); return; }
          push({ t: Date.now(), vendor: 'dataLayer', type, url: '', event: a.event ? String(a.event) : '(sans event)', params: flat(a) });
        } catch (_) { /* ignoré */ }
      };
      dl.slice(0, 100).forEach(a => dlEv(a, 'dataLayer (au chargement)')); // poussés avant la capture
      const p0 = dl.push;
      dl.push = function () {
        for (const a of arguments) dlEv(a, 'dataLayer');
        return p0.apply(this, arguments);
      };
    };
    hookDL(); // tout de suite si le dataLayer existe, sinon dès qu'il apparaît
    window.__trkDbgDL = setInterval(hookDL, 800);
  }
  const q = window.__trkDbgQ || []; window.__trkDbgQ = [];
  return { url: location.href, events: q };
}


// ---------- Traceurs à tester (choix GTM, Meta, GA4…) ----------
const TRK_VENDORS = ['Google Analytics 4', 'Google Tag Manager', 'Google Ads', 'Meta Pixel', 'TikTok Pixel', 'Adobe', 'AT Internet', 'Hotjar', 'Microsoft Clarity', 'Criteo', 'dataLayer'];
const TRK_ALIAS = [[/ga ?4|google analytics|analytics/i, 'Google Analytics 4'], [/gtm|tag ?manager/i, 'Google Tag Manager'], [/google ?ads|adwords|doubleclick|gads/i, 'Google Ads'],
  [/meta|facebook|\bfb\b/i, 'Meta Pixel'], [/tiktok/i, 'TikTok Pixel'], [/adobe|omniture|demdex|analytics adobe/i, 'Adobe'], [/at ?internet|xiti/i, 'AT Internet'],
  [/hotjar/i, 'Hotjar'], [/clarity/i, 'Microsoft Clarity'], [/criteo/i, 'Criteo'], [/data ?layer/i, 'dataLayer']];
/** Nom canonique d’un traceur (« GA4 », « META », « GTM »… → libellé de la liste). */
function trkVendorOf(s) {
  const t = String(s || '').trim(); if (!t) return '';
  const exact = TRK_VENDORS.find(v => v.toLowerCase() === t.toLowerCase()); if (exact) return exact;
  for (const [re, n] of TRK_ALIAS) if (re.test(t)) return n;
  return t;
}
let trkVendSel = new Set(TRK_VENDORS);
let trkCard = null, trkLastPage = null;
let trkFilter = ''; // filtre texte du débogueur (événement, paramètre, valeur, page)
const trkFilterOk = (e) => !trkFilter || [e.event, e.type, e.page, e.url, ...Object.entries(e.params || {}).map(([k, v]) => k + '=' + v)].join(' ').toLowerCase().includes(trkFilter);
async function trkLoadSel() {
  try { const { trkVendors } = await chrome.storage.local.get('trkVendors'); if (Array.isArray(trkVendors)) trkVendSel = new Set(trkVendors); } catch (_) { /* stockage indisponible */ }
}
function trkSaveSel() { try { chrome.storage.local.set({ trkVendors: [...trkVendSel] }); } catch (_) { /* stockage indisponible */ } }
trkLoadSel();
// 🎯 Traceurs à tester dans l'onglet ciblé : filtre propre au ciblé (indépendant des cases de l'exploratoire), tous par défaut
let trkTgVendSel = new Set(TRK_VENDORS);
let trkTgRun = false; // vrai pendant une exécution ciblée : les vérifications track_check ne regardent que ces traceurs
const trkTgVendOk = (v) => !v || trkTgVendSel.has(v) || (v === 'dataLayer' && trkTgVendSel.has('Google Tag Manager')) || (v === 'Google Tag Manager' && trkTgVendSel.has('dataLayer'));
(async () => { try { const { trkTargetVendors } = await chrome.storage.local.get('trkTargetVendors'); if (Array.isArray(trkTargetVendors)) trkTgVendSel = new Set(trkTargetVendors); } catch (_) { /* stockage indisponible */ } })();
function trkTgSaveSel() { try { chrome.storage.local.set({ trkTargetVendors: [...trkTgVendSel] }); } catch (_) { /* stockage indisponible */ } }

// ---------- Débogueur en direct ----------
let trkDbgTimer = null, trkDbgEvents = [], trkDbgTabId = null;
const TRKDBG_MAX = 1000;
const TRK_FOLD = 3;                 // au-delà de 3 requêtes pour une page : repli / dépli
const trkOpenPages = new Set();     // pages dont la liste est dépliée
const trkPageKey = (u) => { try { const x = new URL(u); return x.origin + x.pathname.replace(/\/+$/, ''); } catch (_) { return String(u || ''); } };
const trkHms = (t) => new Date(t).toLocaleTimeString((self.qaLoc ? self.qaLoc() : 'fr-FR'));
function trkDbgRender() {
  if (!trkCard) return;
  const box = trkCard.querySelector('#trkDbgList'), sum = trkCard.querySelector('#trkDbgSum'), cov = trkCard.querySelector('#trkCover');
  if (!box) return;
  const seen = {};
  trkDbgEvents.forEach(e => { seen[e.vendor] = (seen[e.vendor] || 0) + 1; });
  const shown = trkDbgEvents.filter(e => (trkVendSel.has(e.vendor) || (e.vendor === 'dataLayer' && trkVendSel.has('Google Tag Manager'))) && trkFilterOk(e)).slice(-200).reverse();
  if (sum) sum.textContent = trkDbgEvents.length + ' événement(s) capturé(s) · ' + shown.length + ' affiché(s) selon les traceurs cochés' + (trkFilter ? ' et le filtre « ' + trkFilter + ' »' : '');
  if (cov) cov.innerHTML = TRK_VENDORS.filter(v => trkVendSel.has(v)).map(v => {
    const n = seen[v] || 0; const onPage = trkLastPage && (trkLastPage.vendors || []).some(x => trkVendorOf(x.name) === v);
    const st = n ? '✅ capturé ×' + n : (onPage ? '🟡 détecté sur la page, rien capturé' : '⚪ non vu');
    return `<div>${trkEsc(v)} — ${st}</div>`;
  }).join('') || 'Aucun traceur coché.';
  // Vue « Analytics Debugger » : liste chronologique groupée par page (badge coloré par traceur), fiche détaillée au clic
  const groups = new Map();
  shown.forEach(e => { const k = trkPageKey(e.page || ''); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(e); });
  const row = (e) => {
    const i = trkDbgEvents.indexOf(e), sel = e === trkSelEv, np = Object.keys(e.params || {}).length;
    return `<div class="trk-row" data-trki="${i}" style="display:flex;gap:6px;align-items:center;padding:3px 4px;border-bottom:1px solid var(--bd,#eee);cursor:pointer;font-size:12px${sel ? ';background:#ede9fe' : ''}" title="Voir le détail">
      <span class="meta" style="min-width:56px">${trkHms(e.t)}</span>${trkBadge(e.vendor)}<span class="meta" style="min-width:52px">${trkEsc(trkKind(e))}</span><b style="flex:1;word-break:break-all">${trkEsc(e.event || '(sans nom)')}</b><span class="meta">${np} param.</span></div>`;
  };
  box.innerHTML = [...groups].map(([page, list]) => {
    const big = list.length > TRK_FOLD, open = trkOpenPages.has(page);
    const head = `<div style="font-weight:600;font-size:12px;margin-top:6px;padding:3px 4px;background:var(--soft,#f6f6f7);border-radius:4px;display:flex;gap:6px;align-items:center;flex-wrap:wrap"><span style="word-break:break-all">📄 ${trkEsc(page || 'page inconnue')}</span><span class="meta">${list.length} envoi(s)</span>${big ? `<button class="lnk" data-trkpg="${trkEsc(page)}" style="font-size:11px">${open ? '▴ Replier' : '▾ Tout afficher (' + list.length + ')'}</button>` : ''}</div>`;
    return head + (big && !open ? list.slice(0, TRK_FOLD) : list).map(row).join('');
  }).join('') || '<div class="meta">Rien à afficher : démarre la capture puis navigue ou déclenche une action.</div>';
  trkDetailRender();
}

// ---------- Fiche détaillée d'un envoi (onglets : Paramètres, Brut, Requête, dataLayer) ----------
let trkSelEv = null, trkDetTab = 'params';
const TRK_COLORS = { 'Google Analytics 4': '#f9ab00', 'Google Tag Manager': '#4285f4', dataLayer: '#4285f4', 'Google Ads': '#34a853', 'Meta Pixel': '#1877f2', 'TikTok Pixel': '#111111', Adobe: '#eb1000' };
function trkBadge(v) { const c = TRK_COLORS[v] || '#6b6b6b'; const short = { 'Google Analytics 4': 'GA4', 'Google Tag Manager': 'GTM', dataLayer: 'dataLayer', 'Google Ads': 'Ads', 'Meta Pixel': 'Meta', 'TikTok Pixel': 'TikTok' }[v] || v; return `<span style="background:${c};color:#fff;border-radius:4px;padding:0 5px;font-size:10.5px;font-weight:700;white-space:nowrap">${trkEsc(short)}</span>`; }
function trkKind(e) { const t = String(e.type || ''); return /gtag/.test(t) ? 'gtag' : /dataLayer/.test(t) ? (/chargement/.test(t) ? 'dL·load' : 'dL.push') : t || 'hit'; }
/** Classe les paramètres comme Analytics Debugger : événement, utilisateur, page / session, e-commerce, autres. */
function trkParamGroups(e) {
  const g = { 'Événement': [], 'Utilisateur': [], 'Page et session': [], 'E-commerce': [], 'Autres': [] };
  const PAGE = /^(dl|dt|dr|ul|sr|vp|de|page_location|page_title|page_referrer|language|sid|sct|seg|_s|_p|tid|gtm|v|cid|_et|_ss|_fv|_nsi)$/;
  Object.entries(e.params || {}).forEach(([k, v]) => {
    const row = [k, v];
    if (/^(ep|epn)\./.test(k) || k === 'en') g['Événement'].push(row);
    else if (/^(up|upn)\./.test(k) || /^(uid|user_id|_uip)$/.test(k)) g['Utilisateur'].push(row);
    else if (/^pr\d+$|^ecommerce$|^items$|^(cu|currency|value|transaction_id|coupon|shipping|tax)$/.test(k) || /^ep\.(currency|value|transaction_id)$/.test(k)) g['E-commerce'].push(row);
    else if (PAGE.test(k)) g['Page et session'].push(row);
    else g[e.vendor === 'dataLayer' ? 'Événement' : 'Autres'].push(row);
  });
  return g;
}
/** Articles e-commerce : chaînes GA4 « pr1=id…~nm… » ou tableau items du dataLayer → lignes de tableau. */
function trkItems(e) {
  const out = [];
  Object.entries(e.params || {}).forEach(([k, v]) => {
    if (/^pr\d+$/.test(k)) { const it = {}; String(v).split('~').forEach(p => { const m = p.match(/^([a-z]{2})(.*)$/); if (m) it[{ id: 'item_id', nm: 'item_name', br: 'item_brand', ca: 'item_category', va: 'item_variant', pr: 'price', qt: 'quantity', cp: 'coupon', ln: 'item_list_name', lp: 'index' }[m[1]] || m[1]] = decodeURIComponent(m[2]); }); out.push(it); }
    if ((k === 'ecommerce' || k === 'items') && /^[[{]/.test(String(v))) { try { const o = JSON.parse(v); const arr = Array.isArray(o) ? o : (o.items || (o.purchase && o.purchase.products) || (o.add && o.add.products) || []); if (Array.isArray(arr)) arr.forEach(x => { if (x && typeof x === 'object') out.push(x); }); } catch (_) { /* JSON tronqué */ } }
  });
  return out.slice(0, 50);
}
/** Bloc « Analytics Debugger » d'un envoi (HTML autonome, styles en ligne) : en-tête (badge, événement, heure, type, page),
 *  paramètres classés (événement, utilisateur, page et session, e-commerce), tableau des articles, puis JSON brut. Réutilisé dans le
 *  comparatif, les résultats d'exécution et les rapports téléchargés. opts.open : paramètres dépliés ; opts.hl : clés à surligner. */
function trkHitHtml(e, opts = {}) {
  if (!e) return '';
  const hl = opts.hl || new Set();
  const kv = (rows) => '<table style="width:100%;border-collapse:collapse;font-size:11.5px">' + rows.map(([k, v]) => `<tr${hl.has(k) || hl.has(String(k).replace(/^(ep|epn|up|upn)\./, '')) ? ' style="background:#fef3c7"' : ''}><td style="white-space:nowrap;vertical-align:top;padding:2px 6px;border-bottom:1px solid #eee"><b>${trkEsc(k)}</b></td><td style="word-break:break-all;padding:2px 6px;border-bottom:1px solid #eee">${trkEsc(String(v).slice(0, 400))}</td></tr>`).join('') + '</table>';
  const g = trkParamGroups(e), items = trkItems(e);
  const groups = Object.entries(g).filter(([, rows]) => rows.length).map(([n, rows]) => `<div style="margin-top:4px;font-weight:600;font-size:11.5px">${trkEsc(n)} <span style="color:#6b6b6b;font-weight:400">(${rows.length})</span></div>` + kv(rows)).join('') || '<div style="color:#6b6b6b;font-size:11.5px">Aucun paramètre.</div>';
  const cols = items.length ? [...new Set(items.flatMap(x => Object.keys(x)))].slice(0, 10) : [];
  const itemsHtml = items.length ? `<div style="margin-top:4px;font-weight:600;font-size:11.5px">🛒 Articles (${items.length})</div><div style="overflow:auto"><table style="border-collapse:collapse;font-size:11px;min-width:100%"><tr>${cols.map(c => `<th style="text-align:left;padding:2px 5px;border-bottom:2px solid #ccc">${trkEsc(c)}</th>`).join('')}</tr>${items.map(it => '<tr>' + cols.map(c => `<td style="padding:2px 5px;border-bottom:1px solid #eee">${trkEsc(typeof it[c] === 'object' ? JSON.stringify(it[c]) : it[c] ?? '')}</td>`).join('') + '</tr>').join('')}</table></div>` : '';
  const head = `<div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap">${trkBadge(e.vendor)}<b style="word-break:break-all">${trkEsc(e.event || '(sans nom)')}</b><span style="color:#6b6b6b;font-size:11.5px">${e.t ? trkHms(e.t) + ' · ' : ''}${trkEsc(trkKind(e))}${e.page ? ' · ' + trkEsc(String(e.page).slice(0, 120)) : ''}</span></div>`;
  const raw = `<details style="margin-top:3px"><summary style="cursor:pointer;color:#6b6b6b;font-size:11.5px">🧾 Brut (JSON)${e.url ? ' et requête' : ''}</summary><pre style="white-space:pre-wrap;word-break:break-all;font-size:10.5px;background:#f6f6f7;padding:6px;border-radius:6px;max-height:240px;overflow:auto">${trkEsc(JSON.stringify({ traceur: e.vendor, type: e.type, evenement: e.event, page: e.page, requete: e.url || undefined, parametres: e.params }, null, 2))}</pre></details>`;
  return `<div style="border:1px solid #e5e7eb;border-left:4px solid ${TRK_COLORS[e.vendor] || '#6b6b6b'};border-radius:6px;padding:5px 7px;margin:3px 0">${head}<details ${opts.open ? 'open' : ''} style="margin-top:3px"><summary style="cursor:pointer;color:#6b6b6b;font-size:11.5px">📋 Paramètres (${Object.keys(e.params || {}).length})${items.length ? ' · 🛒 ' + items.length + ' article(s)' : ''}</summary>${groups}${itemsHtml}</details>${raw}</div>`;
}
/** Rapport HTML autonome des envois capturés (vue Analytics Debugger, groupés par page). */
function trkHitsReportHtml(hits, title) {
  const groups = new Map(); hits.forEach(e => { const k = trkPageKey(e.page || ''); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(e); });
  const counts = {}; hits.forEach(e => { counts[e.vendor] = (counts[e.vendor] || 0) + 1; });
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>${trkEsc(title)}</title><style>body{font:13px system-ui,Segoe UI,Arial;margin:24px;color:#222;max-width:1100px}h1{font-size:20px}h2{font-size:14px;background:#f6f6f7;padding:4px 8px;border-radius:6px;word-break:break-all}</style></head><body>
<h1>🏷 ${trkEsc(title)}</h1><p style="color:#6b6b6b">${hits.length} envoi(s) · ${Object.entries(counts).map(([v, n]) => trkBadge(v) + ' ×' + n).join(' ')} · ${trkEsc(new Date().toLocaleString((self.qaLoc ? self.qaLoc() : 'fr-FR')))} · QA007 (lecture seule)</p>
${[...groups].map(([pg, list]) => `<h2>📄 ${trkEsc(pg || 'page inconnue')} — ${list.length} envoi(s)</h2>` + list.map(e => trkHitHtml(e, { open: true })).join('')).join('')}
</body></html>`;
}
function trkDetailRender() {
  const det = trkCard && trkCard.querySelector('#trkDbgDetail'); if (!det) return;
  const e = trkSelEv && trkDbgEvents.includes(trkSelEv) ? trkSelEv : null;
  if (!e) { det.innerHTML = trkDbgEvents.length ? '<div class="meta" style="margin-top:6px">👆 Clique sur un envoi pour voir son détail (paramètres, brut, requête).</div>' : ''; return; }
  const kv = (rows) => rows.length ? '<table style="width:100%;border-collapse:collapse;font-size:11.5px">' + rows.map(([k, v]) => `<tr><td style="white-space:nowrap;vertical-align:top;padding:2px 6px;border-bottom:1px solid var(--bd,#eee)"><b>${trkEsc(k)}</b></td><td style="word-break:break-all;padding:2px 6px;border-bottom:1px solid var(--bd,#eee)">${trkEsc(String(v))}</td></tr>`).join('') + '</table>' : '<div class="meta">—</div>';
  const tabs = [['params', '📋 Paramètres'], ['brut', '🧾 Brut (JSON)'], ['req', '🔗 Requête'], ['dl', '🧱 dataLayer']].filter(([k]) => k !== 'req' || e.url).filter(([k]) => k !== 'dl' || e.vendor === 'dataLayer');
  if (!tabs.some(t => t[0] === trkDetTab)) trkDetTab = 'params';
  let body = '';
  if (trkDetTab === 'params') {
    const g = trkParamGroups(e), items = trkItems(e);
    body = Object.entries(g).filter(([, rows]) => rows.length).map(([n, rows]) => `<div style="margin-top:6px;font-weight:600;font-size:12px">${trkEsc(n)} <span class="meta">(${rows.length})</span></div>` + kv(rows)).join('') || '<div class="meta">Aucun paramètre.</div>';
    if (items.length) { const cols = [...new Set(items.flatMap(x => Object.keys(x)))].slice(0, 10); body += `<div style="margin-top:6px;font-weight:600;font-size:12px">🛒 Articles (${items.length})</div><div style="overflow:auto"><table style="border-collapse:collapse;font-size:11px;min-width:100%"><tr>${cols.map(c => `<th style="text-align:left;padding:2px 5px;border-bottom:2px solid #ccc">${trkEsc(c)}</th>`).join('')}</tr>${items.map(it => '<tr>' + cols.map(c => `<td style="padding:2px 5px;border-bottom:1px solid #eee">${trkEsc(typeof it[c] === 'object' ? JSON.stringify(it[c]) : it[c] ?? '')}</td>`).join('') + '</tr>').join('')}</table></div>`; }
  } else if (trkDetTab === 'brut') {
    body = `<pre style="white-space:pre-wrap;word-break:break-all;font-size:11px;background:var(--soft,#f6f6f7);padding:6px;border-radius:6px;max-height:260px;overflow:auto">${trkEsc(JSON.stringify({ heure: new Date(e.t).toISOString(), traceur: e.vendor, type: e.type, evenement: e.event, page: e.page, requete: e.url || undefined, parametres: e.params }, null, 2))}</pre>`;
  } else if (trkDetTab === 'req') {
    let rows = []; try { const u = new URL(e.url); rows = [['Hôte', u.host], ['Chemin', u.pathname], ...[...u.searchParams.entries()]]; } catch (_) { rows = [['Requête', e.url]]; }
    body = kv(rows);
  } else if (trkDetTab === 'dl') {
    const o = {}; Object.entries(e.params || {}).forEach(([k, v]) => { try { o[k] = /^[[{]/.test(v) ? JSON.parse(v) : v; } catch (_) { o[k] = v; } });
    body = `<pre style="white-space:pre-wrap;word-break:break-all;font-size:11px;background:var(--soft,#f6f6f7);padding:6px;border-radius:6px;max-height:260px;overflow:auto">${trkEsc(JSON.stringify({ event: e.event, ...o }, null, 2))}</pre>`;
  }
  det.innerHTML = `<div style="border:1px solid var(--bd,#ddd);border-radius:8px;padding:6px 8px;margin-top:6px">
    <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap">${trkBadge(e.vendor)}<b style="word-break:break-all">${trkEsc(e.event || '(sans nom)')}</b><span class="meta">${trkHms(e.t)} · ${trkEsc(trkKind(e))} · ${trkEsc(e.page || '')}</span>
    <span style="flex:1"></span><button class="lnk" data-trkdet="copy" title="Copier l’envoi en JSON">📋 Copier</button><button class="lnk" data-trkdet="close" title="Fermer le détail">✕</button></div>
    <div class="acts" style="margin:4px 0">${tabs.map(([k, l]) => `<button data-trkdet="${k}" ${k === trkDetTab ? 'class="primary"' : ''} style="font-size:11px">${l}</button>`).join('')}</div>${body}</div>`;
}
async function trkDbgPoll() {
  if (trkDbgTabId == null) return;
  try {
    const [inj] = await chrome.scripting.executeScript({ target: { tabId: trkDbgTabId }, world: 'MAIN', func: trkDbgTick });
    const r = inj && inj.result; if (!r) return;
    if (r.events && r.events.length) { r.events.forEach(e => { e.page = e.page || r.url; }); trkDbgEvents = trkDbgEvents.concat(r.events).slice(-TRKDBG_MAX); trkDbgRender(); }
  } catch (e) { trkDbgStop(); add('err', 'Capture arrêtée : ' + e.message); }
}
function trkDbgStop() { if (trkDbgTimer) clearInterval(trkDbgTimer); trkDbgTimer = null; }
async function trkDbgStart() {
  const tab = await getTab();
  if (!/^https?:/.test(tab.url || '')) { add('err', '🏷 La capture ne lit que des pages web (http/https).'); return; }
  trkDbgTabId = tab.id; trkDbgStop();
  await trkDbgPoll();
  trkDbgTimer = setInterval(trkDbgPoll, 1000);
  add('sys', '🏷 Capture démarrée sur « ' + (tab.title || tab.url) + ' ». Navigue ou déclenche une action : les envois apparaissent en direct.');
}

// ---------- Capture pilotée par l'exécution (cas ou ticket de tracking) ----------
/** Démarre (ou bascule) la capture sur l'onglet piloté, sans message : utilisé par l'agent d'exécution. */
async function trkCaptureEnsure(tabId) {
  if (tabId == null) return;
  if (trkDbgTabId !== tabId || !trkDbgTimer) { trkDbgTabId = tabId; trkDbgStop(); trkDbgTimer = setInterval(trkDbgPoll, 1000); }
  await trkDbgPoll();
}
/** Mode ciblé : ne garde que les envois des événements demandés (et de la page demandée si le plan en précise une) —
 *  les options de l'exploratoire (traceurs cochés, filtre) ne s'appliquent pas. */
function trkTargetHits(plan, evts) {
  const names = new Set((plan || []).map(p => String(p.event || '').toLowerCase()).filter(Boolean));
  const pages = (plan || []).map(p => String(p.page || p.pageUrl || '').trim()).filter(Boolean);
  return (evts || []).filter(e => trkTgVendOk(e.vendor) && names.has(String(e.event || '').toLowerCase()) && (!pages.length || pages.some(pg => String(e.page || e.url || '').includes(pg))));
}
/** 🔄 Réinitialise la session de tracking (capture, débogueur, filtre, demande ciblée en cours) pour une nouvelle session. */
async function trkResetSession() {
  trkDbgStop(); trkDbgEvents = []; trkSelEv = null; trkFilter = ''; trkDbgTabId = null;
  try { await chrome.storage.local.remove(['trkTargetDraft']); } catch (_) { /* stockage */ }
  if (trkCard && document.body.contains(trkCard)) {
    const f = trkCard.querySelector('[data-trk=filter]'); if (f) f.value = '';
    const cmp = trkCard.querySelector('#trkCmpOut'); if (cmp) cmp.innerHTML = '';
    const det = trkCard.querySelector('#trkDbgDetail'); if (det) det.innerHTML = '';
    const pl = trkCard.querySelector('#trkPlan'); if (pl) pl.value = '';
    const cible = trkCard.querySelector('[data-trkcible]');
    if (cible && cible.childElementCount && typeof trkTargetPane === 'function') { cible.innerHTML = ''; trkTargetPane(cible); }
    trkDbgRender();
  }
}
/**
 * Vérifie qu'un événement de mesure est parti depuis `since` (action « track_check » de l'agent d'exécution).
 * Attend jusqu'à ~4 s que l'envoi arrive. Renvoie { passed, found, diffs, vendor, summary }.
 */
async function trkCheckOnTab(tabId, spec, since) {
  const exp = { vendor: spec.vendor ? trkVendorOf(spec.vendor) : '', event: String(spec.event || '').trim(), params: {} };
  Object.entries(spec.params && typeof spec.params === 'object' ? spec.params : {}).forEach(([k, v]) => { exp.params[String(k)] = String(v); });
  if (!exp.event) return { passed: false, found: false, diffs: [], summary: 'track_check : nom d’événement manquant' };
  await trkCaptureEnsure(tabId);
  let best = null;
  for (let n = 0; n < 9; n++) {
    const pool = trkDbgEvents.filter(e => (!since || e.t >= since - 1500) && (!trkTgRun || trkTgVendOk(e.vendor)));
    best = trkMatchOne(exp, pool);
    if (best && !best.diffs.length) break;
    await new Promise(r => setTimeout(r, 500)); await trkDbgPoll();
  }
  const seen = [...new Set(trkDbgEvents.filter(e => !since || e.t >= since - 1500).map(e => e.event).filter(Boolean))].slice(0, 15);
  if (!best) return { passed: false, found: false, diffs: [], expected: exp, seen, summary: `Événement « ${exp.event} »${exp.vendor ? ' (' + exp.vendor + ')' : ''} non capturé. Envois vus : ${seen.join(', ') || 'aucun'}` };
  const ok = !best.diffs.length;
  const e = best.e;
  const raw = { vendor: e.vendor, type: e.type, event: e.event, t: e.t, page: e.page || '', url: e.url || '', params: e.params || {} };
  return { passed: ok, found: true, diffs: best.diffs, vendor: best.e.vendor, expected: exp, raw,
    summary: ok ? `Événement « ${exp.event} » capturé (${best.e.vendor})${Object.keys(exp.params).length ? ', paramètres conformes' : ''}`
      : `Événement « ${exp.event} » capturé (${best.e.vendor}) avec écart : ` + best.diffs.map(d => `${d.k} attendu « ${d.v} », reçu « ${d.got} »`).join(' ; ') };
}

// ---------- Constat de la page (audit déterministe) ----------
async function trkAudit() {
  const tab = await getTab();
  if (!/^https?:/.test(tab.url || '')) { add('err', '🏷 Le constat tracking ne lit que des pages web (http/https).'); return; }
  const wait = add('sys', '🏷 Constat tracking sur la page « ' + (tab.title || tab.url) + ' »…');
  try {
    const [inj] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: trackingExtractInPage });
    wait.remove();
    const d = inj && inj.result;
    if (!d) throw new Error('la page n’a pas renvoyé de lecture');
    trkLastPage = d; trkDbgRender();
    const cs = trackingConstat(d);
    await rememberTrackingAudit(d, cs);
    const el = add('bot', trackingHtml(d, cs) + '<div class="acts"><button data-trk="json">⬇ JSON</button></div>', true);
    el.querySelector('[data-trk=json]').onclick = () => download(JSON.stringify({ constat: cs, lecture: d }, null, 2), 'tracking-' + slug(new URL(d.url).pathname || 'page') + '.json', 'application/json');
    el.querySelectorAll('[data-trkloc]').forEach(b => { b.onclick = async () => {
      const loc = (d.locations || [])[+b.dataset.trkloc]; if (!loc || !loc.selector) return;
      try { const [r] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: trackingHighlightInPage, args: [loc.selector] }); add('sys', r && r.result && r.result.ok ? '📍 Constat « ' + loc.constat + ' » surligné sur la page' : '📍 ' + (r && r.result ? r.result.msg : 'surlignage impossible')); } catch (e) { add('err', 'Surlignage impossible : ' + e.message); }
    }; });
  } catch (e) { wait.remove(); add('err', 'Constat tracking impossible : ' + e.message); }
}

// ---------- Plan de tracking CSV / Excel ----------
const trkUnx = (x) => String(x).replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
const trkNorm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
function trkCsvRows(text, sep) {
  const rows = []; let row = [], cur = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
    else if (c === '"') q = true;
    else if (c === sep) { row.push(cur); cur = ''; }
    else if (c === '\n') { row.push(cur); rows.push(row); row = []; cur = ''; }
    else if (c !== '\r') cur += c;
  }
  if (cur !== '' || row.length) { row.push(cur); rows.push(row); }
  return rows.filter(r => r.some(x => x.trim()));
}
async function trkZip(buf) {
  const dv = new DataView(buf), u8 = new Uint8Array(buf);
  let eocd = -1;
  for (let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 65557); i--) { if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; } }
  if (eocd < 0) throw new Error('archive Excel invalide');
  const count = dv.getUint16(eocd + 10, true);
  let p = dv.getUint32(eocd + 16, true);
  const out = [];
  for (let n = 0; n < count && p + 46 <= buf.byteLength; n++) {
    if (dv.getUint32(p, true) !== 0x02014b50) break;
    const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true);
    const nlen = dv.getUint16(p + 28, true), xlen = dv.getUint16(p + 30, true), clen = dv.getUint16(p + 32, true);
    const lho = dv.getUint32(p + 42, true);
    const name = new TextDecoder().decode(u8.subarray(p + 46, p + 46 + nlen));
    p += 46 + nlen + xlen + clen;
    const start = lho + 30 + dv.getUint16(lho + 26, true) + dv.getUint16(lho + 28, true);
    const data = u8.subarray(start, start + csize);
    let bytes = null;
    if (method === 0) bytes = data;
    else if (method === 8 && typeof DecompressionStream === 'function') bytes = new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
    if (bytes) out.push({ name, bytes });
  }
  return out;
}
/** Première feuille d’un classeur .xlsx → lignes de texte. */
async function trkXlsxRows(buf) {
  const ents = await trkZip(buf), dec = (b) => new TextDecoder().decode(b);
  const ss = [], sst = ents.find(e => /xl\/sharedStrings\.xml$/.test(e.name));
  if (sst) for (const m of dec(sst.bytes).matchAll(/<si>([\s\S]*?)<\/si>/g)) ss.push([...m[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map(t => trkUnx(t[1])).join(''));
  const sheets = ents.filter(e => /xl\/worksheets\/sheet\d+\.xml$/.test(e.name)).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  if (!sheets.length) throw new Error('aucune feuille trouvée dans le classeur');
  const colIdx = (ref, fallback) => ref ? [...ref].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1 : fallback;
  const rows = [];
  for (const r of dec(sheets[0].bytes).matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)) {
    const arr = [];
    let k = 0;
    for (const c of r[1].matchAll(/<c ([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const attrs = c[1], body = c[2] || '';
      const ref = (attrs.match(/r="([A-Z]+)\d+"/) || [])[1];
      const t = (attrs.match(/t="(\w+)"/) || [])[1];
      let val;
      if (t === 's') val = ss[+((body.match(/<v>([\s\S]*?)<\/v>/) || [])[1])] ?? '';
      else if (t === 'inlineStr') val = [...body.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map(x => trkUnx(x[1])).join('');
      else val = trkUnx((body.match(/<v>([\s\S]*?)<\/v>/) || [])[1] || '');
      arr[colIdx(ref, k)] = val; k = (colIdx(ref, k)) + 1;
    }
    rows.push(Array.from(arr, v => v ?? ''));
  }
  return rows;
}
/** Lit le plan : colonnes Traceur (optionnel), Événement (obligatoire), Paramètres (optionnel : clé=valeur ; clé=valeur). */
function trkPlanFromRows(rows) {
  if (!rows.length) throw new Error('fichier vide');
  const head = rows[0].map(trkNorm);
  const col = (names) => head.findIndex(h => names.includes(h));
  const iV = col(['traceur', 'vendor', 'outil', 'tag']), iE = col(['evenement', 'event', 'nom evenement', 'nom', 'name']), iP = col(['parametres', 'params', 'parameters', 'parametre']);
  if (iE < 0) throw new Error('colonne « Événement » introuvable (en-tête attendu : Traceur ; Événement ; Paramètres)');
  return rows.slice(1).map(r => {
    const event = String(r[iE] || '').trim(); if (!event) return null;
    const params = {};
    String(iP >= 0 ? (r[iP] || '') : '').split(/[;|]/).forEach(kv => { const m = kv.match(/^\s*([^=]+?)\s*=\s*(.*?)\s*$/); if (m) params[m[1]] = m[2]; });
    return { vendor: iV >= 0 ? trkVendorOf(r[iV]) : '', event, params };
  }).filter(Boolean);
}
/** Valeur d'un paramètre dans un envoi capturé : nom exact, préfixes GA4 (ep., epn., up.), raccourcis GA4 (cu, dl, dt),
 *  sinon recherche dans les objets JSON du dataLayer (ex. ecommerce.currency). */
const TRK_GA4_SHORT = { currency: 'cu', page_location: 'dl', page_title: 'dt', page_referrer: 'dr', language: 'ul' };
function trkParamGet(e, k) {
  const ps = (e && e.params) || {};
  for (const c of [k, 'ep.' + k, 'epn.' + k, 'up.' + k, 'upn.' + k, TRK_GA4_SHORT[k]]) if (c && ps[c] !== undefined) return ps[c];
  const deep = (o, d) => { if (!o || typeof o !== 'object' || d > 5) return undefined; if (Object.prototype.hasOwnProperty.call(o, k) && typeof o[k] !== 'object') return o[k]; for (const v of Object.values(o)) { const r = deep(v, d + 1); if (r !== undefined) return r; } return undefined; };
  for (const v of Object.values(ps)) { if (typeof v !== 'string' || !/^[[{]/.test(v)) continue; try { const r = deep(JSON.parse(v), 0); if (r !== undefined) return String(r); } catch (_) { /* JSON tronqué */ } }
  return undefined;
}
/** Égalité tolérante : casse et espaces ignorés, nombres comparés en valeur (12.5 = 12.50). */
function trkSame(got, exp) {
  const a = String(got).trim(), b = String(exp).trim();
  if (a.toLowerCase() === b.toLowerCase()) return true;
  const na = Number(a.replace(',', '.')), nb = Number(b.replace(',', '.'));
  return a !== '' && b !== '' && !isNaN(na) && !isNaN(nb) && na === nb;
}
/** Le traceur capturé correspond-il au traceur attendu ? GTM et dataLayer sont équivalents. */
function trkVendorOk(got, exp) {
  if (!exp) return true;
  if (got === exp) return true;
  const g = (v) => (v === 'Google Tag Manager' || v === 'dataLayer') ? 'gtm' : v;
  return g(got) === g(exp);
}
/** Meilleur envoi capturé pour un attendu : { e, diffs } ou null. */
function trkMatchOne(p, pool, used) {
  let best = null;
  pool.forEach((e, i) => {
    if ((used && used.has(i)) || String(e.event || '').toLowerCase() !== String(p.event || '').toLowerCase() || !trkVendorOk(e.vendor, p.vendor)) return;
    const diffs = Object.entries(p.params || {}).map(([k, v]) => { const got = trkParamGet(e, k); return got === undefined ? { k, v, got: '(absent)' } : (trkSame(got, v) ? null : { k, v, got }); }).filter(Boolean);
    if (!best || diffs.length < best.diffs.length) best = { i, e, diffs };
  });
  return best;
}
/** Compare le plan attendu aux événements capturés (traceurs cochés de l'exploratoire, sauf opts.all : mode ciblé). */
function trkCompare(plan, evts, opts = {}) {
  const pool = opts.all ? evts.filter(e => trkTgVendOk(e.vendor)) : evts.filter(e => trkVendSel.has(e.vendor) || (e.vendor === 'dataLayer' && trkVendSel.has('Google Tag Manager')));
  const used = new Set(), found = [], missing = [];
  for (const p of plan) {
    const best = trkMatchOne(p, pool, used);
    if (!best) { missing.push(p); continue; }
    used.add(best.i); found.push({ p, e: best.e, diffs: best.diffs });
  }
  const extra = new Map();
  pool.forEach((e, i) => { if (used.has(i)) return; const k = e.vendor + ' · ' + e.event; extra.set(k, { vendor: e.vendor, event: e.event, n: (extra.get(k) || { n: 0 }).n + 1 }); });
  return { found, missing, extra: [...extra.values()] };
}
function trkCmpHtml(r) {
  const ok = r.found.filter(f => !f.diffs.length).length, ec = r.found.length - ok;
  const tbl = (head, rows) => '<table style="width:100%;border-collapse:collapse;font-size:12px;margin:4px 0 8px">' + head + rows + '</table>';
  const th = (xs) => '<tr>' + xs.map(x => '<th style="text-align:left;padding:3px 6px;border-bottom:2px solid #ccc">' + x + '</th>').join('') + '</tr>';
  const td = (x) => '<td style="padding:3px 6px;border-bottom:1px solid #eee;vertical-align:top">' + x + '</td>';
  let h = '<div><b>Résultat de la comparaison</b></div>';
  h += '<div class="meta">✅ ' + ok + ' conforme(s) · 🟠 ' + ec + ' avec écart de paramètre(s) · ❌ ' + r.missing.length + ' manquant(s) · ⚠ ' + r.extra.length + ' inattendu(s)</div>';
  if (r.found.length) {
    const rows = r.found.map(f => '<tr>' + td(trkEsc(f.e.vendor)) + td('<b>' + trkEsc(f.e.event) + '</b>') +
      td(f.diffs.length ? '<b style="color:#d97706">Écart</b>' : '<b style="color:#15803d">OK</b>') +
      td(f.diffs.map(d => trkEsc(d.k) + ' : attendu « ' + trkEsc(d.v) + ' », reçu « ' + trkEsc(d.got) + ' »').join('<br>') || '—') + '</tr>').join('');
    h += '<div style="margin-top:6px"><b>Attendus trouvés</b></div>' + tbl(th(['Traceur', 'Événement', 'Statut', 'Écarts']), rows);
  }
  if (r.missing.length) {
    const rows = r.missing.map(m => '<tr>' + td(trkEsc(m.vendor || '—')) + td('<b>' + trkEsc(m.event) + '</b>') + td('<b style="color:#e31e24">Absent de la capture</b>') + '</tr>').join('');
    h += '<div style="margin-top:6px"><b>Attendus manquants</b></div>' + tbl(th(['Traceur', 'Événement', 'Statut']), rows);
  }
  if (r.extra.length) {
    const rows = r.extra.map(x => '<tr>' + td(trkEsc(x.vendor)) + td(trkEsc(x.event)) + td(String(x.n)) + '</tr>').join('');
    h += '<div style="margin-top:6px"><b>Inattendus (capturés, absents du plan)</b></div>' + tbl(th(['Traceur', 'Événement', 'Occurrences']), rows);
  }
  return h;
}
async function trkPlanFile(file) {
  const out = trkCard && trkCard.querySelector('#trkCmpOut'); if (!out) return;
  if (!trkDbgEvents.length) { out.innerHTML = '<div class="meta">Démarre la capture et déclenche les actions avant de comparer : la comparaison porte sur les événements capturés.</div>'; return; }
  out.innerHTML = '<div class="meta">Lecture du fichier « ' + trkEsc(file.name) + ' »…</div>';
  try {
    let rows;
    if (/\.xlsx$/i.test(file.name)) rows = await trkXlsxRows(await file.arrayBuffer());
    else { const text = (await file.text()).replace(/^\uFEFF/, ''); const first = text.slice(0, 1000); const sep = (first.split(';').length > first.split(',').length) ? ';' : ','; rows = trkCsvRows(text, sep); }
    const plan = trkPlanFromRows(rows);
    if (!plan.length) { out.innerHTML = '<div class="meta">Aucune ligne d’événement dans le fichier.</div>'; return; }
    out.innerHTML = trkCmpHtml(trkCompare(plan, trkDbgEvents));
  } catch (e) { out.innerHTML = '<div class="meta">❌ Lecture impossible : ' + trkEsc(e.message) + '</div>'; }
}

// ---------- Carte fusionnée (bouton 🏷 Tracking) ----------
function trkOpen() {
  const el = add('plan card-in', `<h3>🏷 Tracking</h3>
    <div class="acts" style="margin:2px 0 0;justify-content:flex-end"><button type="button" data-trk="reset" title="Supprime la session de tracking : capture, débogueur, filtre et demande ciblée effacés, page du module retirée (🏷 rouvre une nouvelle session)">🗑 Supprimer la session</button></div>
    <div class="trk-tabs"><button type="button" data-trktab="explo" class="trk-t explo on"><span class="ic">🔎</span><span><b>Exploratoire</b><small>Observer librement ce que la page envoie</small></span></button><button type="button" data-trktab="cible" class="trk-t cible"><span class="ic">🎯</span><span><b>Ciblé</b><small>Ticket Jira ou capture de l’attendu → verdict</small></span></button></div>
    <div data-trkpane="explo" class="trk-pane explo"><div class="trk-band">🔎 MODE EXPLORATOIRE — observation libre, lecture seule</div>
      <div class="meta">Observer librement ce que la page envoie : constat de la page, débogueur en direct (GA4, GTM, Meta, TikTok, Adobe…) avec choix des traceurs et filtre, comparaison à un plan de tracking. Lecture seule.</div>
      <fieldset style="border:1px solid var(--bd,#ddd);border-radius:8px;padding:6px 10px;margin:8px 0"><legend><b>1. 📄 Constat de la page</b></legend>
        <div class="meta">Traceurs chargés, gestionnaire de consentement, bannière, cookies et envois au chargement.</div>
        <div class="acts"><button data-trk="audit">📄 Faire le constat</button></div>
      </fieldset>
      <fieldset style="border:1px solid var(--bd,#ddd);border-radius:8px;padding:6px 10px;margin:8px 0"><legend><b>2. 🎛 Traceurs à tester</b></legend>
      <div id="trkVendBox" style="display:flex;flex-wrap:wrap;gap:4px 10px;font-size:12px">${TRK_VENDORS.map(v => `<label style="white-space:nowrap"><input type="checkbox" data-trkv="${trkEsc(v)}" ${trkVendSel.has(v) ? 'checked' : ''} style="width:auto"> ${trkEsc(v)}</label>`).join('')}</div>
      <div id="trkCover" class="meta" style="margin-top:4px"></div>
      </fieldset>
      <fieldset style="border:1px solid var(--bd,#ddd);border-radius:8px;padding:6px 10px;margin:8px 0"><legend><b>3. 🐞 Débogueur en direct (vue Analytics Debugger)</b></legend>
      <div class="acts"><button class="primary" data-trk="start">▶ Démarrer</button><button data-trk="stop">⏹ Arrêter</button><button data-trk="clear">🗑 Vider</button><button data-trk="json">⬇ JSON</button><button data-trk="html" title="Rapport HTML des envois affichés, vue Analytics Debugger">⬇ Rapport HTML</button></div>
      <input data-trk="filter" placeholder="🔍 Filtrer : événement, paramètre, valeur ou page (ex. add_to_cart, currency=EUR, /panier)" style="width:100%;font-size:12px;margin:4px 0" value="${trkEsc(trkFilter)}">
      <div id="trkDbgSum" class="meta"></div>
      <div id="trkDbgList" style="max-height:280px;overflow:auto;margin-top:4px;border:1px solid var(--bd,#eee);border-radius:6px"></div>
      <div id="trkDbgDetail"></div>
      </fieldset>
      <fieldset style="border:1px solid var(--bd,#ddd);border-radius:8px;padding:6px 10px;margin:8px 0"><legend><b>4. 📑 Comparer à un plan de tracking</b></legend>
      <div class="meta">Fichier CSV ou Excel (.xlsx), une ligne par événement attendu. Colonnes : <b>Traceur</b> (optionnel), <b>Événement</b> (obligatoire), <b>Paramètres</b> (optionnel, sous la forme clé=valeur, séparées par <b>|</b> : ex. currency=EUR|value=12.5).</div>
      <input type="file" id="trkPlan" accept=".csv,.txt,.xlsx" style="font-size:12px;margin-top:4px">
      <div id="trkCmpOut" style="margin-top:6px"></div>
      </fieldset>
    </div>
    <div data-trkpane="cible" class="trk-pane cible" hidden><div class="trk-band">🎯 MODE CIBLÉ — comparaison à l’attendu d’un ticket ou d’une capture, preuve et verdict</div><div data-trkcible></div></div>`, true);
  trkCard = el;
  const tabs = el.querySelectorAll('[data-trktab]');
  let cibleReady = false;
  tabs.forEach(b => b.addEventListener('click', () => {
    tabs.forEach(x => { x.classList.toggle('on', x === b); });
    el.querySelectorAll('[data-trkpane]').forEach(p => { p.hidden = p.dataset.trkpane !== b.dataset.trktab; });
    if (b.dataset.trktab === 'cible' && !cibleReady && typeof trkTargetPane === 'function') { cibleReady = true; trkTargetPane(el.querySelector('[data-trkcible]')); }
    try { chrome.storage.local.set({ trkLastTab: b.dataset.trktab }); } catch (_) { /* stockage */ }
  }));
  // Rouvre le dernier onglet utilisé (ex. 🎯 ciblé : la dernière demande y est restaurée)
  chrome.storage.local.get('trkLastTab').then(({ trkLastTab }) => { if (trkLastTab === 'cible') { const t = el.querySelector('[data-trktab=cible]'); if (t) t.click(); } }).catch(() => {});
  el.querySelector('#trkDbgDetail').addEventListener('click', async (ev) => {
    const b = ev.target.closest('[data-trkdet]'); if (!b) return;
    const k = b.dataset.trkdet, e = trkSelEv;
    if (k === 'close') { trkSelEv = null; trkDbgRender(); return; }
    if (k === 'copy') { if (e) { try { await navigator.clipboard.writeText(JSON.stringify(e, null, 2)); b.textContent = '✔ Copié'; } catch (_) { b.textContent = '⚠ Copie impossible'; } } return; }
    trkDetTab = k; trkDetailRender();
  });
  el.querySelector('#trkDbgList').addEventListener('click', (ev) => {
    const r = ev.target.closest('[data-trki]');
    if (r && !ev.target.closest('[data-trkpg]')) { trkSelEv = trkDbgEvents[+r.dataset.trki] || null; trkDbgRender(); return; }
    const b = ev.target.closest('[data-trkpg]'); if (!b) return;
    const k = b.dataset.trkpg; if (trkOpenPages.has(k)) trkOpenPages.delete(k); else trkOpenPages.add(k);
    trkDbgRender();
  });
  el.querySelector('[data-trk=audit]').onclick = trkAudit;
  el.querySelector('[data-trk=start]').onclick = trkDbgStart;
  el.querySelector('[data-trk=stop]').onclick = () => { trkDbgStop(); add('sys', '⏹ Capture arrêtée (les événements restent affichés).'); };
  el.querySelector('[data-trk=reset]').onclick = async () => { if (typeof modDelete === 'function' && el.dataset.mod) { await modDelete(el); return; } await trkResetSession(); add('sys', '🗑 Session de tracking supprimée : capture vidée, nouvelle demande prête.'); };
  el.querySelector('[data-trk=clear]').onclick = () => { trkDbgEvents = []; trkSelEv = null; trkDbgRender(); };
  el.querySelector('[data-trk=json]').onclick = () => download(JSON.stringify(trkDbgEvents.filter(trkFilterOk), null, 2), 'tracking-debug-' + new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-') + '.json', 'application/json');
  el.querySelector('[data-trk=html]').onclick = () => { const hits = trkDbgEvents.filter(e => (trkVendSel.has(e.vendor) || (e.vendor === 'dataLayer' && trkVendSel.has('Google Tag Manager'))) && trkFilterOk(e)); if (!hits.length) { add('sys', 'Rien à exporter : aucun envoi affiché.'); return; } download(trkHitsReportHtml(hits, 'Envois de tracking capturés' + (trkFilter ? ' — filtre « ' + trkFilter + ' »' : '')), 'tracking-envois-' + new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-') + '.html', 'text/html'); };
  el.querySelector('[data-trk=filter]').addEventListener('input', (ev) => { trkFilter = ev.target.value.trim().toLowerCase(); trkDbgRender(); });
  el.querySelectorAll('[data-trkv]').forEach(cb => cb.onchange = () => { if (cb.checked) trkVendSel.add(cb.dataset.trkv); else trkVendSel.delete(cb.dataset.trkv); trkSaveSel(); trkDbgRender(); });
  el.querySelector('#trkPlan').onchange = (ev) => { const f = ev.target.files && ev.target.files[0]; if (f) trkPlanFile(f); };
  trkDbgRender();
  return el;
}
const trkBtn = document.getElementById('trackBtn');
if (trkBtn) trkBtn.onclick = async () => {
  if (run) return;
  if (!(await trackingOn())) { add('sys', TRK_OFF_MSG); return; }
  trkOpen();
};
