// Agent Tracking : même logique que l’agent accessibilité (♿).
//  - constat de la page affichée : traceurs chargés (GA4, GTM, Adobe, Meta…), gestionnaire de consentement (CMP),
//    bannière visible, requêtes de mesure partant au chargement, cookies déposés, événements dataLayer ;
//  - tickets Jira tagués tracking (lecture seule) avec un bouton « Tester » qui envoie la US au chat (cas de tracking).
// Lecture seule : aucune donnée n’est écrite dans Jira. Le constat est déterministe (aucun appel IA).

const TRK_DEFAULTS = { enabled: true, labels: ['tracking', 'tagging', 'analytics'] };
const TRK_OFF_MSG = 'Tests de tracking désactivés (Options → 🏷 Tracking).';

async function getTrackingConfig() {
  try {
    const { trackingCfg } = await chrome.storage.local.get('trackingCfg');
    const c = { ...TRK_DEFAULTS, ...(trackingCfg || {}) };
    c.labels = (Array.isArray(c.labels) ? c.labels : String(c.labels || '').split(',')).map(x => String(x).trim()).filter(Boolean);
    return c;
  } catch (_) { return { ...TRK_DEFAULTS }; }
}
async function trackingOn() { return (await getTrackingConfig()).enabled !== false; }

/** JQL des tickets tagués tracking (labels configurables dans Options). */
function trackingJql(cfg) {
  const labels = (cfg.labels && cfg.labels.length ? cfg.labels : TRK_DEFAULTS.labels).map(l => '"' + l.replace(/"/g, '') + '"');
  return `labels in (${labels.join(', ')}) ORDER BY updated DESC`;
}

/**
 * Lecture de la page affichée. Fonction autonome : elle est injectée par chrome.scripting.executeScript,
 * donc elle ne doit référencer aucune fonction de l’extension.
 */
function trackingExtractInPage() {
  const scripts = [...document.scripts];
  const srcs = scripts.map(s => s.src || '').filter(Boolean);
  const inline = scripts.filter(s => !s.src).map(s => s.textContent || '').join('\n').slice(0, 200000);
  // Les noms de fournisseurs et de CMP sont cherchés dans les URL des scripts et le DOM/window (jamais dans le texte inline,
  // où un simple mot peut apparaître dans du code ou un commentaire). Seuls les identifiants (G-, GTM-, AW-) lisent le texte inline.
  const srcHay = srcs.join('\n');
  const hay = srcHay + '\n' + inline;
  const vendors = [];
  const add = (name, found, detail) => { if (found) vendors.push({ name, detail: detail || '' }); };
  const gaIds = [...new Set(hay.match(/G-[A-Z0-9]{6,12}/g) || [])];
  add('Google Analytics 4', gaIds.length > 0 || typeof window.gtag === 'function', gaIds.length ? 'ID ' + gaIds.join(', ') : 'gtag présent');
  const gtmIds = [...new Set(hay.match(/GTM-[A-Z0-9]{4,10}/g) || [])];
  add('Google Tag Manager', gtmIds.length > 0 || Array.isArray(window.dataLayer), gtmIds.join(', ') || 'dataLayer présent');
  add('Google Ads', /AW-\d{6,}/.test(hay), '');
  add('Adobe Analytics / Launch', /adobedtm|omtrdc|demdex/.test(srcHay) || !!window._satellite, '');
  add('AT Internet (Xiti)', /xiti|atinternet/.test(srcHay) || !!window.xtparam, '');
  add('Meta Pixel', /fbevents\.js|connect\.facebook\.net/.test(srcHay) || typeof window.fbq === 'function', '');
  add('TikTok Pixel', /analytics\.tiktok/.test(srcHay) || !!window.ttq, '');
  add('Hotjar', /hotjar/.test(srcHay) || !!window.hj, '');
  add('Criteo', /criteo/.test(srcHay) || !!window.criteo_q, '');
  add('Microsoft Clarity', /clarity\.ms/.test(srcHay) || !!window.clarity, '');
  const cmps = [];
  const cmp = (name, found) => { if (found) cmps.push(name); };
  cmp('Didomi', !!window.Didomi || /didomi/i.test(srcHay) || !!document.getElementById('didomi-host'));
  cmp('OneTrust', !!window.OneTrust || !!document.getElementById('onetrust-banner-sdk') || /onetrust|cookielaw/i.test(srcHay));
  cmp('Tarteaucitron', !!window.tarteaucitron || /tarteaucitron/i.test(srcHay) || !!document.getElementById('tarteaucitronRoot'));
  cmp('Axeptio', !!window.axeptio || /axeptio/i.test(srcHay) || !!document.getElementById('axeptio_overlay'));
  cmp('Usercentrics', !!window.UC_UI || /usercentrics/i.test(srcHay));
  const bannerSel = '#onetrust-banner-sdk, #tarteaucitronRoot, #didomi-host, #axeptio_overlay, [id*="cookie" i][class*="banner" i], [class*="cookie" i][role="dialog"]';
  const banner = [...document.querySelectorAll(bannerSel)].some(e => e.getClientRects().length > 0);
  const cookies = document.cookie.split(';').map(c => c.split('=')[0].trim()).filter(Boolean);
  const hitRe = /google-analytics\.com|analytics\.google\.com|facebook\.com\/tr|omtrdc\.net|demdex\.net|xiti\.com|at-o\.net|analytics\.tiktok\.com|hotjar\.com|clarity\.ms|criteo\.com|doubleclick\.net/;
  const hitNames = performance.getEntriesByType('resource').map(e => e.name).filter(n => hitRe.test(n));
  const hits = [...new Set(hitNames.map(n => { try { const u = new URL(n); return u.host + u.pathname; } catch (_) { return n; } }))];
  const dl = Array.isArray(window.dataLayer) ? window.dataLayer.filter(x => x && typeof x === 'object' && x.event).map(x => String(x.event)).slice(0, 40) : null;
  // Localisation des constats : où dans la page (script, élément, cookie, requête, dataLayer)
  const locations = [];
  const cssSel = (e) => e.id ? '#' + CSS.escape(e.id) : e.tagName.toLowerCase() + (typeof e.className === 'string' && e.className.trim() ? '.' + e.className.trim().split(/\s+/).slice(0, 2).map(c => CSS.escape(c)).join('.') : '');
  const VENDOR_RE = { 'Google Analytics 4': /google-analytics|googletagmanager|gtag/, 'Google Tag Manager': /googletagmanager/, 'Google Ads': /googleadservices|doubleclick|googleads/, 'Adobe Analytics / Launch': /adobedtm|omtrdc|demdex|satellite/, 'AT Internet (Xiti)': /xiti|atinternet/, 'Meta Pixel': /fbevents|connect\.facebook/, 'TikTok Pixel': /analytics\.tiktok/, 'Hotjar': /hotjar/, 'Criteo': /criteo/, 'Microsoft Clarity': /clarity\.ms/ };
  vendors.forEach(v => {
    const re = VENDOR_RE[v.name]; if (!re) return;
    let n = 0;
    scripts.forEach((s, i) => { if (s.src && re.test(s.src) && n < 3) { n++; locations.push({ constat: v.name, type: 'script', ou: (s.closest('head') ? 'dans <head>' : 'dans <body>') + ', script n°' + (i + 1), detail: s.src.slice(0, 220), selector: null }); } });
    if (!n) { const idx = scripts.findIndex(s => !s.src && re.test(s.textContent || '')); if (idx >= 0) locations.push({ constat: v.name, type: 'script inline', ou: 'script n°' + (idx + 1), detail: v.detail || '', selector: null }); }
  });
  const CMP_SEL = { Didomi: '#didomi-host', OneTrust: '#onetrust-banner-sdk', Tarteaucitron: '#tarteaucitronRoot', Axeptio: '#axeptio_overlay' };
  cmps.forEach(c => { const sel = CMP_SEL[c]; const e = sel && document.querySelector(sel); if (e) locations.push({ constat: c + ' (CMP)', type: 'élément', ou: e.getClientRects().length ? 'visible' : 'présent, masqué', detail: sel, selector: sel }); else locations.push({ constat: c + ' (CMP)', type: 'script', ou: 'détecté via script ou window', detail: '', selector: null }); });
  const bEl = [...document.querySelectorAll(bannerSel)].find(e => e.getClientRects().length > 0);
  if (bEl) locations.push({ constat: 'Bannière de consentement', type: 'élément', ou: 'affichée à l’arrivée', detail: cssSel(bEl), selector: cssSel(bEl) });
  hits.slice(0, 10).forEach(u => locations.push({ constat: 'Requête de mesure', type: 'réseau', ou: 'ressource chargée', detail: u, selector: null }));
  cookies.filter(c => /^(_ga|_fbp|_tt_|_hj|_gcl)/.test(c)).forEach(c => locations.push({ constat: 'Cookie de mesure', type: 'cookie', ou: 'document.cookie', detail: c, selector: null }));
  if (Array.isArray(window.dataLayer)) locations.push({ constat: 'dataLayer', type: 'window', ou: 'window.dataLayer', detail: (dl || []).length + ' événement(s) au chargement', selector: null });
  return {
    url: location.href, title: document.title, at: new Date().toISOString(),
    vendors, cmps, banner, cookies, hits: hits.slice(0, 60), hitCount: hitNames.length,
    dataLayerPresent: Array.isArray(window.dataLayer), dataLayerEvents: dl, locations: locations.slice(0, 80)
  };
}

/** Surbrillance d’un constat sur la page (exécutée dans l’onglet audité). */
function trackingHighlightInPage(selector) {
  document.querySelectorAll('.__trk_hl').forEach(n => n.remove());
  let el = null; try { el = document.querySelector(selector); } catch (_) { el = null; }
  if (!el) return { ok: false, msg: 'élément absent de la page' };
  el.scrollIntoView({ block: 'center', behavior: 'smooth' });
  const r = el.getBoundingClientRect();
  const box = document.createElement('div'); box.className = '__trk_hl';
  box.style.cssText = `position:fixed;left:${r.left - 4}px;top:${r.top - 4}px;width:${r.width + 8}px;height:${r.height + 8}px;border:3px solid #7c3aed;border-radius:6px;background:#7c3aed22;z-index:2147483646;pointer-events:none`;
  document.documentElement.appendChild(box); setTimeout(() => box.remove(), 4000);
  return { ok: true, msg: 'surligné' };
}

/** Constat déterministe à partir de la lecture de la page. */
function trackingConstat(d) {
  const out = [];
  const add = (gravite, titre, detail) => out.push({ gravite, titre, detail });
  const analytics = d.vendors.filter(v => !/Ads|Criteo|TikTok|Meta/.test(v.name));
  if (!d.vendors.length) add('Info', 'Aucun traceur détecté sur la page', 'Vérifie que la page doit bien être mesurée.');
  if (d.vendors.length && !d.cmps.length) add('Critique', 'Traceurs chargés sans gestionnaire de consentement détecté', d.vendors.map(v => v.name).join(', '));
  if (d.banner && d.hitCount > 0) add('Critique', 'Requêtes de mesure envoyées alors qu’une bannière de consentement est affichée', d.hits.join(' · '));
  if (d.banner && d.cookies.some(c => /^(_ga|_fbp|_tt_|_hj|_gcl)/.test(c))) add('Majeure', 'Cookies de mesure présents avant choix de l’utilisateur', d.cookies.filter(c => /^(_ga|_fbp|_tt_|_hj|_gcl)/.test(c)).join(', '));
  if (analytics.some(v => /Analytics|Adobe|AT Internet/.test(v.name)) && d.hitCount === 0) add('Info', 'Aucune requête de mesure observée au chargement', 'Vérifie après une interaction (clic, ajout au panier) : les événements partent parfois plus tard.');
  if (d.dataLayerPresent && (!d.dataLayerEvents || !d.dataLayerEvents.length)) add('Info', 'dataLayer présent mais sans événement au chargement', 'Les événements peuvent être poussés après interaction.');
  if (d.dataLayerEvents && d.dataLayerEvents.length && !d.dataLayerEvents.includes('page_view') && !d.dataLayerEvents.some(e => /view|pageview/i.test(e))) add('Majeure', 'Aucun événement de type page_view dans le dataLayer', 'Événements présents : ' + d.dataLayerEvents.join(', '));
  if (!out.length) add('OK', 'Aucun écart de tracking relevé au chargement', '');
  return out;
}

const trkEsc = (s) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
/** Actions vérifiées sur la page, avec le résultat et le statut (tout en français). */
function trackingRows(d) {
  const measure = (c) => /^(_ga|_fbp|_tt_|_hj|_gcl)/.test(c);
  const mCookies = d.cookies.filter(measure);
  const dl = d.dataLayerEvents || [];
  return [
    { action: 'Détecter les traceurs (scripts, DOM, window)', resultat: d.vendors.length ? d.vendors.map(v => v.name + (v.detail ? ' (' + v.detail + ')' : '')).join(' · ') : 'Aucun traceur détecté', statut: 'Info' },
    { action: 'Vérifier le gestionnaire de consentement (CMP)', resultat: d.cmps.length ? 'Détecté : ' + d.cmps.join(', ') : 'Non détecté', statut: d.vendors.length && !d.cmps.length ? 'Écart' : 'OK' },
    { action: 'Vérifier la bannière de consentement à l’arrivée', resultat: d.banner ? 'Bannière affichée' : 'Aucune bannière visible', statut: 'Info' },
    { action: 'Compter les requêtes de mesure au chargement', resultat: d.hitCount + ' requête(s)' + (d.banner && d.hitCount > 0 ? ' alors que la bannière est affichée' : ''), statut: d.banner && d.hitCount > 0 ? 'Écart' : 'OK' },
    { action: 'Lire les cookies de mesure avant tout choix', resultat: mCookies.length ? mCookies.join(', ') : 'Aucun cookie de mesure', statut: d.banner && mCookies.length ? 'Écart' : 'OK' },
    { action: 'Lire le dataLayer (événements poussés)', resultat: !d.dataLayerPresent ? 'dataLayer absent' : (dl.length ? dl.join(', ') : 'Présent, aucun événement au chargement'), statut: d.dataLayerPresent && !dl.some(e => /view|pageview/i.test(e)) ? 'Écart' : 'Info' }
  ];
}

const TRK_STATUS = { OK: '#15803d', Écart: '#e31e24', Info: '#6b6b6b', Critique: '#e31e24', Majeure: '#d97706' };

/** Carte HTML : tableau « action / résultat / statut », puis les constats. */
function trackingHtml(d, cs) {
  const badge = (g) => TRK_STATUS[g] || '#6b6b6b';
  const rows = trackingRows(d).map(r => `<tr><td style="padding:4px 6px;border-bottom:1px solid #eee">${trkEsc(r.action)}</td><td style="padding:4px 6px;border-bottom:1px solid #eee">${trkEsc(r.resultat)}</td><td style="padding:4px 6px;border-bottom:1px solid #eee;white-space:nowrap"><b style="color:${badge(r.statut)}">${trkEsc(r.statut)}</b></td></tr>`).join('');
  const locRow = (l, i) => `<div class="meta" style="margin:3px 0">📍 <b>${trkEsc(l.constat)}</b> — ${trkEsc(l.type)} · ${trkEsc(l.ou)}${l.detail ? ' · <span style="word-break:break-all">' + trkEsc(l.detail) + '</span>' : ''}${l.selector ? ' <button data-trkloc="' + i + '" style="font-size:11px">Voir sur la page</button>' : ''}</div>`;
  // Requêtes de mesure de la page : au-delà de 3, le reste se déplie / se replie
  const allLocs = d.locations || [];
  const reqIdx = allLocs.map((l, i) => l.constat === 'Requête de mesure' ? i : -1).filter(i => i >= 0);
  const folded = new Set(reqIdx.slice(3));
  const locs = allLocs.map((l, i) => folded.has(i) ? '' : locRow(l, i)).join('') + (folded.size ? `<details style="margin:3px 0"><summary style="cursor:pointer;font-size:12px">▾ Déplier / replier les ${folded.size} autre(s) requête(s) de mesure (${reqIdx.length} sur la page)</summary>${[...folded].map(i => locRow(allLocs[i], i)).join('')}</details>` : '');
  return `<h3>🏷 Tracking — ${trkEsc(d.title || d.url)}</h3>
  <div class="meta">${trkEsc(d.url)}</div>
  <table style="width:100%;border-collapse:collapse;font-size:12px;margin:6px 0"><tr><th style="text-align:left;padding:4px 6px;border-bottom:2px solid #ccc">Action</th><th style="text-align:left;padding:4px 6px;border-bottom:2px solid #ccc">Résultat</th><th style="text-align:left;padding:4px 6px;border-bottom:2px solid #ccc">Statut</th></tr>${rows}</table>
  <div style="margin-top:6px"><b>Constats</b></div>
  ${locs ? '<div style="margin-top:8px"><b>Localisation des constats</b></div>' + locs : ''}
  ${cs.map(c => `<div style="border-left:3px solid ${badge(c.gravite)};padding:3px 8px;margin:4px 0"><b style="color:${badge(c.gravite)}">${trkEsc(c.gravite)}</b> — ${trkEsc(c.titre)}${c.detail ? '<div class="meta">' + trkEsc(c.detail) + '</div>' : ''}</div>`).join('')}`;
}

/** Texte français du constat, relu par le Mécanicien. */
function trackingSummary(d, cs) {
  const rows = trackingRows(d).map(r => `- ${r.action} : ${r.resultat} [${r.statut}]`);
  const cons = cs.map(c => `- ${c.gravite} : ${c.titre}${c.detail ? ' — ' + c.detail : ''}`);
  return [`Constat tracking — ${d.title || ''} (${d.url})`, 'Actions et résultats :', ...rows, 'Constats :', ...cons].join('\n').slice(0, 6000);
}

/** Mémorise le dernier constat affiché pour le Mécanicien. */
async function rememberTrackingAudit(d, cs) {
  try { await chrome.storage.local.set({ lastTrackingAudit: { at: new Date().toISOString(), url: d.url || '', summary: trackingSummary(d, cs) } }); } catch (_) { /* stockage indisponible */ }
}

/** Options → 🏷 Tracking : lie les champs de la page Options à la configuration (si la page les contient). */
function bindTrackingOptions() {
  const en = document.getElementById('trkEnabled'), lb = document.getElementById('trkLabels');
  if (!en || !lb) return;
  getTrackingConfig().then(c => { en.checked = c.enabled !== false; lb.value = c.labels.join(', '); });
  const save = async () => {
    const labels = lb.value.split(',').map(x => x.trim()).filter(Boolean);
    await chrome.storage.local.set({ trackingCfg: { enabled: en.checked, labels: labels.length ? labels : TRK_DEFAULTS.labels } });
  };
  en.addEventListener('change', save);
  lb.addEventListener('change', save);
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bindTrackingOptions);
else bindTrackingOptions();
