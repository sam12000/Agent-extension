// 🛡 Module Cyber : analyse PASSIVE des failles de sécurité visibles côté navigateur, selon les normes cochées
// (OWASP Top 10, OWASP ASVS niveau 1, ANSSI, CNIL / RGPD, PCI DSS côté navigateur).
//  - Page : la page ouverte (en-têtes HTTP lus par une requête GET, document, cookies lisibles, stockage local).
//  - Exploration : pages du même domaine lues en GET (au plus N), à partir de l'adresse donnée (domaine ou domaine/chemin).
//  - Par page : règle du module 🎯 Page avec le contrôle « 🛡 Cyber » et ses normes.
// Aucune attaque : pas d'injection, pas de force brute, pas d'envoi de formulaire, pas de requête autre que GET.
// Les valeurs sensibles (jetons, cookies, secrets) ne sont jamais affichées ni envoyées : seulement leur nom ou leur forme.
// Les défauts sont proposés puis créés dans QA-ALM seulement après approbation (un défaut par contrôle, pages regroupées).

/** Faits du document (auto-suffisant : exécuté dans la page ou sur un document lu en GET). Jamais de valeur sensible. */
function cyberDocFacts(docArg, urlArg) {
  const doc = docArg || document; const live = !docArg;
  const pageUrl = urlArg || (live ? location.href : '');
  let pu; try { pu = new URL(pageUrl); } catch (_) { pu = null; }
  const abs = (u) => { try { return new URL(u, pageUrl).href; } catch (_) { return ''; } };
  const out = { url: pageUrl, https: !!pu && pu.protocol === 'https:', forms: [], mixed: [], extScripts: [], extNoSri: [], inlineScripts: 0, blankNoOpener: 0, urlSensitive: [], comments: [], errors: [], libs: [], storageTokens: [], jsCookies: [], metaCsp: '' };
  doc.querySelectorAll('form').forEach(f => {
    const action = abs(f.getAttribute('action') || pageUrl); const pw = f.querySelector('input[type=password]');
    out.forms.push({ action: action.split('?')[0], method: (f.getAttribute('method') || 'get').toLowerCase(), password: !!pw, pwAuto: pw ? (pw.getAttribute('autocomplete') || '') : '', httpAction: /^http:/i.test(action), card: !!f.querySelector('input[autocomplete^="cc-"], input[name*="card" i], input[name*="cvv" i], input[name*="cvc" i]') });
  });
  if (out.https) doc.querySelectorAll('script[src],img[src],iframe[src],link[rel=stylesheet][href],audio[src],video[src],source[src]').forEach(e => { const u = e.getAttribute('src') || e.getAttribute('href') || ''; if (/^http:\/\//i.test(abs(u))) out.mixed.push(e.tagName.toLowerCase() + ' ' + abs(u).slice(0, 120)); });
  doc.querySelectorAll('script').forEach(s => {
    const src = s.getAttribute('src');
    if (!src) { if ((s.textContent || '').trim()) out.inlineScripts++; return; }
    const a = abs(src); let o = ''; try { o = new URL(a).origin; } catch (_) { o = ''; }
    if (pu && o && o !== pu.origin) { out.extScripts.push(a.slice(0, 160)); if (!s.getAttribute('integrity')) out.extNoSri.push(a.slice(0, 160)); }
  });
  doc.querySelectorAll('a[target=_blank][href]').forEach(a => { const rel = (a.getAttribute('rel') || '').toLowerCase(); let o = ''; try { o = new URL(abs(a.getAttribute('href'))).origin; } catch (_) { o = ''; } if (pu && o && o !== pu.origin && !/noopener|noreferrer/.test(rel)) out.blankNoOpener++; });
  const SENS = /^(token|access_token|auth|password|passwd|pwd|secret|session|sessionid|sid|jwt|api_?key|email|mail|iban|card)$/i;
  const scanUrl = (u) => { try { new URL(u).searchParams.forEach((v, k) => { if (SENS.test(k) && v && !out.urlSensitive.includes(k)) out.urlSensitive.push(k); }); } catch (_) { /* adresse invalide */ } };
  scanUrl(pageUrl); doc.querySelectorAll('a[href]').forEach(a => { if (out.urlSensitive.length < 8) scanUrl(abs(a.getAttribute('href'))); });
  const SECRET = /(api[_-]?key|secret|password|passwd|private[_-]?key|access[_-]?token|aws_access_key_id|BEGIN (RSA|EC|OPENSSH) PRIVATE)/i;
  const walker = doc.createTreeWalker(doc.documentElement || doc, 128 /* NodeFilter.SHOW_COMMENT */);
  for (let n = walker.nextNode(), k = 0; n && k < 400; n = walker.nextNode(), k++) { const m = String(n.nodeValue || '').match(SECRET); if (m && out.comments.length < 5) out.comments.push(m[1].toLowerCase()); }
  const txt = ((doc.body && doc.body.innerText) || (doc.body && doc.body.textContent) || '').slice(0, 200000);
  [[/Traceback \(most recent call last\)/, 'trace Python'], [/at [\w.$]+\([\w./-]+\.java:\d+\)/, 'trace Java'], [/Fatal error:|Warning: .+ on line \d+/, 'erreur PHP'], [/SQLSTATE\[|You have an error in your SQL syntax|ORA-\d{5}/, 'erreur SQL'], [/Exception in thread|System\.\w+Exception|NullReferenceException/, 'exception .NET / Java'], [/Index of \//, 'liste de répertoire']].forEach(([re, l]) => { if (re.test(txt)) out.errors.push(l); });
  const meta = doc.querySelector('meta[http-equiv="Content-Security-Policy" i]'); if (meta) out.metaCsp = meta.getAttribute('content') || '';
  if (live) {
    try { const jq = window.jQuery && window.jQuery.fn && window.jQuery.fn.jquery; if (jq) out.libs.push(['jQuery', jq]); } catch (_) { /* absent */ }
    try { if (window.angular && window.angular.version) out.libs.push(['AngularJS', window.angular.version.full]); } catch (_) { /* absent */ }
    try { const bs = window.bootstrap && window.bootstrap.Tooltip && window.bootstrap.Tooltip.VERSION; if (bs) out.libs.push(['Bootstrap', bs]); } catch (_) { /* absent */ }
    try { if (window.Vue && window.Vue.version) out.libs.push(['Vue', window.Vue.version]); } catch (_) { /* absent */ }
    const JWT = /^eyJ[\w-]{8,}\.[\w-]{8,}\.[\w-]{8,}$/, TOKK = /token|jwt|auth|session|bearer|refresh/i;
    [['localStorage', window.localStorage], ['sessionStorage', window.sessionStorage]].forEach(([nm, st]) => { try { for (let i = 0; i < st.length && i < 300; i++) { const k = st.key(i); const v = String(st.getItem(k) || ''); if (JWT.test(v) || (TOKK.test(k) && v.length > 20)) out.storageTokens.push(nm + ' : ' + k); } } catch (_) { /* stockage refusé */ } });
    try { String(document.cookie || '').split(/;\s*/).filter(Boolean).forEach(c => { const k = c.split('=')[0]; if (/sess|auth|token|jwt|sid|login|remember/i.test(k)) out.jsCookies.push(k); }); } catch (_) { /* cookies refusés */ }
  } else {
    doc.querySelectorAll('script[src]').forEach(s => { const m = String(s.getAttribute('src')).match(/jquery[.-]?(\d+\.\d+\.\d+)/i); if (m) out.libs.push(['jQuery', m[1]]); const a = String(s.getAttribute('src')).match(/angular(?:js)?[/.-](1\.\d+\.\d+)/i); if (a) out.libs.push(['AngularJS', a[1]]); });
  }
  return out;
}

/** En-têtes HTTP de la page (requête GET, cookies du navigateur). */
async function cyberHeaders(url) {
  try {
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 12000);
    const r = await fetch(url, { credentials: 'include', cache: 'no-store', redirect: 'follow', signal: ctl.signal }); clearTimeout(t);
    const h = {}; r.headers.forEach((v, k) => { h[k.toLowerCase()] = v; });
    const html = /text\/html/i.test(h['content-type'] || '') ? await r.text() : '';
    return { ok: true, status: r.status, finalUrl: r.url, h, html };
  } catch (e) { return { ok: false, error: e.message, h: {}, html: '' }; }
}
const verLt = (a, b) => { const x = String(a).split('.').map(n => parseInt(n, 10) || 0), y = String(b).split('.').map(n => parseInt(n, 10) || 0); for (let i = 0; i < 3; i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) < (y[i] || 0); } return false; };

/** Contrôles : id, libellé, gravité, normes et référence, évaluation sur { h, f, extra }. */
const CYBER_CHECKS = [
  { id: 'https', label: 'Page servie en HTTPS', grav: 'Critique', norms: { owasp: 'A02 Défaillances cryptographiques', asvs: 'V9.1.1', anssi: 'R1 — HTTPS partout', pci: 'Exig. 4.2.1', cnil: 'Sécurité des données' },
    ev: ({ f }) => f.https ? null : { constat: 'La page est servie en HTTP : les échanges (dont cookies et saisies) circulent en clair.', reco: 'Servir tout le site en HTTPS et rediriger HTTP vers HTTPS.' } },
  { id: 'hsts', label: 'HSTS (Strict-Transport-Security)', grav: 'Majeure', norms: { owasp: 'A05 Mauvaise configuration', asvs: 'V14.4.5', anssi: 'R2 — HSTS', pci: 'Exig. 4.2.1' },
    ev: ({ h, f }) => { if (!f.https) return null; const v = h['strict-transport-security'] || ''; const m = v.match(/max-age=(\d+)/i); if (!v) return { constat: 'En-tête Strict-Transport-Security absent.', reco: 'Ajouter « Strict-Transport-Security: max-age=31536000; includeSubDomains ».' }; if (!m || +m[1] < 15552000) return { constat: `HSTS trop court (${v}).`, reco: 'max-age d’au moins 6 mois (15552000), idéalement 1 an.' }; return null; } },
  { id: 'csp', label: 'Politique de sécurité du contenu (CSP)', grav: 'Majeure', norms: { owasp: 'A03 Injection (XSS)', asvs: 'V14.4.3', anssi: 'R5 — CSP', pci: 'Exig. 6.4.3' },
    ev: ({ h, f }) => { const v = h['content-security-policy'] || f.metaCsp || ''; if (!v) return { constat: 'Aucune Content-Security-Policy.', reco: 'Définir une CSP (default-src \'self\', script-src avec liste blanche ou nonces).' }; const weak = []; if (/script-src[^;]*'unsafe-inline'/i.test(v) || (!/script-src/i.test(v) && /default-src[^;]*'unsafe-inline'/i.test(v))) weak.push('\'unsafe-inline\''); if (/'unsafe-eval'/i.test(v)) weak.push('\'unsafe-eval\''); if (/(script-src|default-src)[^;]*\s\*(\s|;|$)/i.test(v)) weak.push('joker *'); return weak.length ? { constat: `CSP présente mais permissive : ${weak.join(', ')}.`, reco: 'Retirer unsafe-inline / unsafe-eval / * des sources de scripts (nonces ou hash).', grav: 'Mineure' } : null; } },
  { id: 'frame', label: 'Protection contre le clickjacking', grav: 'Majeure', norms: { owasp: 'A05 Mauvaise configuration', asvs: 'V14.4.7', anssi: 'R6 — anti-clickjacking' },
    ev: ({ h }) => (h['x-frame-options'] || /frame-ancestors/i.test(h['content-security-policy'] || '')) ? null : { constat: 'Ni X-Frame-Options ni CSP frame-ancestors : la page peut être affichée dans un cadre d’un autre site.', reco: 'Ajouter « Content-Security-Policy: frame-ancestors \'self\' » (ou X-Frame-Options: DENY).' } },
  { id: 'nosniff', label: 'X-Content-Type-Options: nosniff', grav: 'Mineure', norms: { owasp: 'A05 Mauvaise configuration', asvs: 'V14.4.4', anssi: 'R7 — en-têtes de sécurité' },
    ev: ({ h }) => /nosniff/i.test(h['x-content-type-options'] || '') ? null : { constat: 'En-tête X-Content-Type-Options: nosniff absent.', reco: 'Ajouter « X-Content-Type-Options: nosniff ».' } },
  { id: 'referrer', label: 'Referrer-Policy', grav: 'Mineure', norms: { asvs: 'V14.4.6', anssi: 'R7 — en-têtes de sécurité', cnil: 'Fuite de données vers des tiers' },
    ev: ({ h }) => { const v = h['referrer-policy'] || ''; if (!v) return { constat: 'Referrer-Policy absente (le navigateur applique sa valeur par défaut).', reco: 'Ajouter « Referrer-Policy: strict-origin-when-cross-origin ».', grav: 'Info' }; return /unsafe-url|no-referrer-when-downgrade/i.test(v) ? { constat: `Referrer-Policy permissive (${v}) : l’adresse complète part vers les sites tiers.`, reco: 'Utiliser strict-origin-when-cross-origin ou no-referrer.' } : null; } },
  { id: 'permissions', label: 'Permissions-Policy', grav: 'Info', norms: { anssi: 'R7 — en-têtes de sécurité', asvs: 'V14.4' },
    ev: ({ h }) => h['permissions-policy'] ? null : { constat: 'Permissions-Policy absente (caméra, micro, géolocalisation… non restreints).', reco: 'Ajouter une Permissions-Policy limitant les API non utilisées.' } },
  { id: 'disclosure', label: 'Divulgation de version serveur', grav: 'Mineure', norms: { owasp: 'A05 Mauvaise configuration', asvs: 'V14.3.3', anssi: 'R8 — minimiser l’exposition' },
    ev: ({ h }) => { const l = []; if (/\d/.test(h.server || '')) l.push('Server: ' + h.server); if (h['x-powered-by']) l.push('X-Powered-By: ' + h['x-powered-by']); if (h['x-aspnet-version']) l.push('X-AspNet-Version: ' + h['x-aspnet-version']); return l.length ? { constat: 'Version technique exposée : ' + l.join(' · '), reco: 'Masquer les versions dans les en-têtes Server / X-Powered-By.' } : null; } },
  { id: 'cors', label: 'CORS trop ouvert', grav: 'Majeure', norms: { owasp: 'A01 Contrôle d’accès', asvs: 'V14.5.3' },
    ev: ({ h }) => (h['access-control-allow-origin'] === '*' && /true/i.test(h['access-control-allow-credentials'] || '')) ? { constat: 'Access-Control-Allow-Origin: * avec Allow-Credentials: true.', reco: 'Restreindre les origines autorisées à une liste précise.' } : (h['access-control-allow-origin'] === '*' ? { constat: 'Access-Control-Allow-Origin: * sur la page.', reco: 'Vérifier que cette page ne renvoie aucune donnée personnelle ; sinon restreindre les origines.', grav: 'Info' } : null) },
  { id: 'mixed', label: 'Contenu mixte (HTTP dans une page HTTPS)', grav: 'Majeure', norms: { owasp: 'A02 Défaillances cryptographiques', asvs: 'V14.4', anssi: 'R1 — HTTPS partout', pci: 'Exig. 4.2.1' },
    ev: ({ f }) => f.mixed.length ? { constat: `${f.mixed.length} ressource(s) chargée(s) en HTTP : ${f.mixed.slice(0, 3).join(' · ')}`, reco: 'Charger toutes les ressources en HTTPS.' } : null },
  { id: 'forms', label: 'Formulaires sensibles', grav: 'Critique', norms: { owasp: 'A02 Défaillances cryptographiques', asvs: 'V2.1 / V8.2', anssi: 'R3 — authentification', pci: 'Exig. 4.2.1' },
    ev: ({ f }) => { const l = []; f.forms.forEach(x => { if (x.httpAction && (x.password || x.card)) l.push(`formulaire ${x.password ? 'de mot de passe' : 'de carte'} envoyé en HTTP (${x.action})`); else if ((x.password || x.card) && x.method === 'get') l.push(`formulaire ${x.password ? 'de mot de passe' : 'de carte'} en méthode GET (valeurs dans l’adresse)`); }); if (!f.https && f.forms.some(x => x.password || x.card)) l.push('saisie de mot de passe ou de carte sur une page HTTP'); return l.length ? { constat: l.join(' ; '), reco: 'Envoyer les formulaires sensibles en POST et en HTTPS uniquement.' } : null; } },
  { id: 'pwauto', label: 'Saisie du mot de passe (autocomplete)', grav: 'Info', norms: { asvs: 'V2.1.11', anssi: 'R3 — authentification' },
    ev: ({ f }) => { const bad = f.forms.filter(x => x.password && x.pwAuto && !/current-password|new-password|on/i.test(x.pwAuto)); return bad.length ? { constat: `Champ mot de passe avec autocomplete="${bad[0].pwAuto}" : les gestionnaires de mots de passe sont gênés.`, reco: 'Utiliser autocomplete="current-password" ou "new-password".' } : null; } },
  { id: 'sri', label: 'Scripts tiers sans contrôle d’intégrité (SRI)', grav: 'Mineure', norms: { owasp: 'A08 Intégrité des logiciels', asvs: 'V14.2.3', pci: 'Exig. 6.4.3 (scripts des pages de paiement)' },
    ev: ({ f, extra }) => { if (!f.extNoSri.length) return null; const pay = extra && extra.payPage; return { constat: `${f.extNoSri.length} script(s) externe(s) sans attribut integrity : ${f.extNoSri.slice(0, 3).join(' · ')}`, reco: 'Ajouter integrity + crossorigin sur les scripts tiers figés, ou les inventorier et les autoriser (PCI DSS 6.4.3 sur les pages de paiement).', grav: pay ? 'Majeure' : 'Mineure' }; } },
  { id: 'noopener', label: 'Liens target=_blank sans rel=noopener', grav: 'Info', norms: { owasp: 'A05 Mauvaise configuration', asvs: 'V14.5' },
    ev: ({ f }) => f.blankNoOpener ? { constat: `${f.blankNoOpener} lien(s) vers un autre site en target=_blank sans rel="noopener" (protégé par défaut dans les navigateurs récents).`, reco: 'Ajouter rel="noopener noreferrer".' } : null },
  { id: 'urlparams', label: 'Données sensibles dans les adresses', grav: 'Majeure', norms: { owasp: 'A04 Conception non sécurisée', asvs: 'V8.3.1', cnil: 'Minimisation des données', anssi: 'R4 — données dans les URL' },
    ev: ({ f }) => f.urlSensitive.length ? { constat: `Paramètre(s) sensible(s) dans des adresses : ${f.urlSensitive.join(', ')} (valeurs non affichées).`, reco: 'Ne jamais passer jeton, mot de passe ou e-mail dans l’adresse : utiliser POST ou un en-tête.' } : null },
  { id: 'comments', label: 'Secrets dans les commentaires HTML', grav: 'Majeure', norms: { owasp: 'A05 Mauvaise configuration', asvs: 'V14.3.1' },
    ev: ({ f }) => f.comments.length ? { constat: `Commentaire(s) HTML contenant : ${[...new Set(f.comments)].join(', ')} (contenu non affiché).`, reco: 'Retirer les commentaires techniques et les secrets du HTML livré.' } : null },
  { id: 'errors', label: 'Messages d’erreur techniques', grav: 'Majeure', norms: { owasp: 'A05 Mauvaise configuration', asvs: 'V7.4.1', anssi: 'R8 — minimiser l’exposition' },
    ev: ({ f }) => f.errors.length ? { constat: 'Erreur technique visible : ' + [...new Set(f.errors)].join(', ') + '.', reco: 'Afficher une page d’erreur générique ; garder le détail dans les journaux serveur.' } : null },
  { id: 'libs', label: 'Bibliothèques JavaScript obsolètes', grav: 'Majeure', norms: { owasp: 'A06 Composants vulnérables', asvs: 'V14.2.1', pci: 'Exig. 6.3.3' },
    ev: ({ f }) => { const l = []; f.libs.forEach(([n, v]) => { if (n === 'jQuery' && verLt(v, '3.5.0')) l.push(`jQuery ${v} (< 3.5.0, failles XSS connues)`); if (n === 'AngularJS') l.push(`AngularJS ${v} (fin de support)`); if (n === 'Bootstrap' && verLt(v, '3.4.1')) l.push(`Bootstrap ${v} (< 3.4.1)`); }); return l.length ? { constat: l.join(' ; '), reco: 'Mettre à jour la bibliothèque (ou la remplacer si elle n’est plus maintenue).' } : null; } },
  { id: 'storage', label: 'Jetons dans le stockage du navigateur', grav: 'Mineure', norms: { owasp: 'A07 Identification et authentification', asvs: 'V3.2.3' },
    ev: ({ f }) => f.storageTokens.length ? { constat: 'Jeton(s) lisible(s) par le JavaScript : ' + f.storageTokens.slice(0, 5).join(' · ') + ' (valeurs non affichées).', reco: 'Préférer un cookie HttpOnly + Secure + SameSite pour la session.' } : null },
  { id: 'cookies', label: 'Cookies de session accessibles au JavaScript', grav: 'Majeure', norms: { owasp: 'A07 Identification et authentification', asvs: 'V3.4.2', anssi: 'R9 — cookies sécurisés', cnil: 'Sécurité des données' },
    ev: ({ f }) => f.jsCookies.length ? { constat: 'Cookie(s) de session lisible(s) par le JavaScript (pas HttpOnly) : ' + f.jsCookies.slice(0, 5).join(', ') + '.', reco: 'Poser les cookies de session avec HttpOnly, Secure et SameSite=Lax/Strict.' } : null },
  { id: 'cache', label: 'Mise en cache d’une page sensible', grav: 'Mineure', norms: { asvs: 'V8.2.1', pci: 'Exig. 3.3' },
    ev: ({ h, f }) => (f.forms.some(x => x.password || x.card) && !/no-store/i.test(h['cache-control'] || '')) ? { constat: 'Page avec saisie de mot de passe ou de carte sans Cache-Control: no-store.', reco: 'Ajouter « Cache-Control: no-store » sur les pages sensibles.' } : null },
  { id: 'securitytxt', label: 'Fichier security.txt', grav: 'Info', norms: { anssi: 'R10 — signalement des vulnérabilités' },
    ev: ({ extra }) => extra && extra.securityTxt === false ? { constat: 'Pas de /.well-known/security.txt : aucun contact publié pour signaler une faille.', reco: 'Publier un security.txt (RFC 9116) avec un contact.' } : null }
];

/** Évalue les contrôles des normes retenues sur les faits d'une page. */
function cyberEvaluate(h, f, norms, extra = {}) {
  const res = [];
  for (const c of CYBER_CHECKS) {
    const refs = norms.filter(n => c.norms[n]).map(n => ({ n, ref: c.norms[n] }));
    if (!refs.length) continue;
    let r = null; try { r = c.ev({ h: h || {}, f, extra }); } catch (_) { r = null; }
    res.push({ id: c.id, label: c.label, refs, statut: r ? 'ko' : 'ok', grav: r ? (r.grav || c.grav) : c.grav, constat: r ? r.constat : '', reco: r ? r.reco : '' });
  }
  return res;
}
const CYBER_COL = { Critique: '#b91c1c', Majeure: '#ea580c', Mineure: '#2563eb', Info: '#6b7280' };

/** Analyse de la page ouverte (onglet) selon les normes. */
async function cyberAnalyzeTab(tabId, norms) {
  const tab = await chrome.tabs.get(tabId);
  if (!/^https?:/.test(tab.url || '')) throw new Error('Ouvre d’abord une page du site (http/https).');
  const hd = await cyberHeaders(tab.url);
  let f = null;
  // Monde principal de la page : nécessaire pour voir les bibliothèques (window.jQuery…) ; sinon monde isolé
  for (const world of ['MAIN', 'ISOLATED']) { if (f) break; try { const [r] = await chrome.scripting.executeScript({ target: { tabId }, world, func: cyberDocFacts, args: [null, tab.url] }); f = r && r.result; } catch (_) { f = null; } }
  if (!f && hd.html) f = cyberDocFacts(new DOMParser().parseFromString(hd.html, 'text/html'), tab.url);
  if (!f) throw new Error('Page non lisible (injection refusée et HTML indisponible).');
  const extra = { payPage: /paiement|payment|checkout|commande/i.test(tab.url) || f.forms.some(x => x.card), securityTxt: await cyberSecurityTxt(tab.url) };
  return { url: tab.url, title: tab.title || '', status: hd.status, headersOk: hd.ok, results: cyberEvaluate(hd.h, f, norms, extra), at: new Date().toISOString() };
}
const _cyberStxt = {};
async function cyberSecurityTxt(url) {
  let o; try { o = new URL(url).origin; } catch (_) { return null; }
  if (o in _cyberStxt) return _cyberStxt[o];
  try { const r = await fetch(o + '/.well-known/security.txt', { cache: 'no-store' }); _cyberStxt[o] = r.ok && /contact:/i.test(await r.text()); } catch (_) { _cyberStxt[o] = null; }
  return _cyberStxt[o];
}
/** Exploration : pages du même domaine (et du chemin de départ) lues en GET, contrôles sur chacune. */
async function cyberExplore(start, norms, max = 25, onLog = () => {}) {
  let s0; try { s0 = new URL(start); } catch (_) { throw new Error('Adresse de départ invalide.'); }
  const scope = s0.pathname.replace(/\/+$/, '') || '/';
  const inScope = (p) => scope === '/' || p === scope || p.startsWith(scope + '/');
  const norm = (u) => { try { const x = new URL(u); x.hash = ''; return x.href.replace(/\/$/, x.pathname === '/' ? '/' : ''); } catch (_) { return null; } };
  const first = norm(s0.href); const seen = new Set([first]), queue = [first], pages = [];
  const stxt = await cyberSecurityTxt(first);
  while (queue.length && pages.length < max) {
    const u = queue.shift(); onLog(`🛡 ${pages.length + 1}/${max} : ${u}`);
    const hd = await cyberHeaders(u);
    if (!hd.ok || !hd.html) { pages.push({ url: u, status: hd.status || 0, error: hd.error || 'pas de HTML', results: [] }); continue; }
    const doc = new DOMParser().parseFromString(hd.html, 'text/html');
    const f = cyberDocFacts(doc, hd.finalUrl || u);
    pages.push({ url: u, status: hd.status, results: cyberEvaluate(hd.h, f, norms, { payPage: /paiement|payment|checkout/i.test(u) || f.forms.some(x => x.card), securityTxt: stxt }) });
    doc.querySelectorAll('a[href]').forEach(a => { let x; try { x = new URL(a.getAttribute('href'), u); } catch (_) { return; } if (x.origin !== s0.origin || !/^https?:$/.test(x.protocol) || /\.(pdf|jpe?g|png|gif|svg|zip|css|js|xml|json)$/i.test(x.pathname) || !inScope(x.pathname.replace(/\/+$/, '') || '/')) return; x.search = ''; const n = norm(x.href); if (n && !seen.has(n)) { seen.add(n); queue.push(n); } });
  }
  // un constat par contrôle, pages regroupées
  const by = {};
  pages.forEach(pg => pg.results.filter(r => r.statut === 'ko').forEach(r => { const b = by[r.id] = by[r.id] || { ...r, pages: [] }; if (cyberGravRank(r.grav) < cyberGravRank(b.grav)) b.grav = r.grav; b.pages.push({ url: pg.url, constat: r.constat }); }));
  return { start: first, scope, pages, findings: Object.values(by), truncated: queue.length > 0, at: new Date().toISOString() };
}

function cyberTableHtml(rows, minG, multi) {
  const shown = rows.filter(r => r.statut === 'ok' || cyberGravRank(r.grav) <= cyberGravRank(minG));
  return `<table class="ihm" style="font-size:12px;width:100%"><thead><tr><th></th><th>Contrôle</th><th>Statut</th><th>Gravité</th><th>Normes</th><th>Constat et correction</th></tr></thead><tbody>
    ${shown.sort((a, b) => (a.statut === 'ok') - (b.statut === 'ok') || cyberGravRank(a.grav) - cyberGravRank(b.grav)).map(r => `<tr><td>${r.statut === 'ko' ? `<input type="checkbox" data-cyk="${esc(r.id)}" checked style="width:auto">` : ''}</td><td>${esc(r.label)}</td><td>${r.statut === 'ko' ? '<b style="color:#b91c1c">❌ faille</b>' : '<b style="color:#15803d">✅ conforme</b>'}</td><td>${r.statut === 'ko' ? `<b style="color:${CYBER_COL[r.grav]}">${esc(r.grav)}</b>` : ''}</td><td class="meta">${r.refs.map(x => `${esc(cyberNormLbl(x.n).split(' — ')[0])} ${esc(x.ref)}`).join('<br>')}</td><td>${r.statut === 'ko' ? `${esc(r.constat)}<div class="meta">✔ ${esc(r.reco)}</div>${multi && r.pages ? `<details><summary class="meta" style="cursor:pointer">${r.pages.length} page(s)</summary>${r.pages.slice(0, 40).map(p => `<div class="meta"><code>${esc(p.url)}</code></div>`).join('')}</details>` : ''}` : ''}</td></tr>`).join('')}</tbody></table>`;
}
/** Carte de résultat : tableau, approbation puis création des défauts QA-ALM (un par contrôle). */
function cyberResultCard(title, rows, cfg, ctx) {
  const ko = rows.filter(r => r.statut === 'ko' && cyberGravRank(r.grav) <= cyberGravRank(cfg.minGravite));
  const el = add('bot cyber', `<b>${title}</b> <span class="meta">· normes : ${cfg.norms.map(cyberNormLbl).map(esc).join(', ')} · analyse passive</span>
    <div style="margin:4px 0">${ko.length ? `<b style="color:#b91c1c">⚠ ${ko.length} faille(s) à traiter</b>` : '<b style="color:#15803d">✅ Aucune faille au-dessus du seuil</b>'} <span class="meta">(${rows.filter(r => r.statut === 'ok').length} contrôle(s) conforme(s))</span></div>
    ${cyberTableHtml(rows, cfg.minGravite, !!ctx.multi)}
    <div class="acts">${ko.length ? '<button class="primary" data-cy="bugs">🐞 Approuver et créer les défauts cochés</button>' : ''}<button data-cy="recap" title="Tableau d’exécution : localiser, rejouer, confirmer, valider et déclarer le bug de chaque faille">📋 Tableau d’exécution</button><button data-cy="csv">⬇ CSV</button><button data-cy="html">🌐 Rapport d’exécution (HTML)</button></div><div class="meta" data-cy="st"></div>`, true);
  const q = (k) => el.querySelector(`[data-cy=${k}]`);
  q('html').onclick = () => download(cyberReportHtml(rows, cfg, ctx), 'cyber-rapport-execution.html', 'text/html');
  q('csv').onclick = () => { const Q = (v) => '"' + String(v ?? '').replace(/"/g, '""') + '"'; download(['Contrôle;Statut;Gravité;Normes;Constat;Correction;Pages', ...rows.map(r => [r.label, r.statut === 'ko' ? 'Faille' : 'Conforme', r.statut === 'ko' ? r.grav : '', r.refs.map(x => cyberNormLbl(x.n) + ' ' + x.ref).join(' | '), r.constat, r.reco, (r.pages || []).map(p => p.url).join(' ')].map(Q).join(';'))].join('\n'), 'cyber-' + (ctx.multi ? 'exploration' : 'page') + '.csv', 'text/csv'); };
  if (q('recap')) q('recap').onclick = () => {
    if (!ko.length) { q('st').textContent = '⚠ Aucune faille à afficher.'; return; }
    const list = ko.map(r => ({ source: '🛡 Cyber › ' + r.label, gravite: r.grav, titre: r.label, attendu: r.reco || '', obtenu: r.constat, norme: (r.refs || []).map(x => cyberNormLbl(x.n) + ' ' + x.ref).join(' ; '), sel: '', url: ctx.url || (r.pages && r.pages[0] && r.pages[0].url) || '', details: (r.pages && r.pages.length ? ['Page(s) : ' + r.pages.slice(0, 4).map(p => p.url).join(' ; ')] : []).concat(['Analyse passive : aucune attaque']) }));
    modRecapCard({ title: '📋 Tableau d’exécution — Cyber', ctx: { module: 'Cyber', title: 'Cyber — ' + title.replace(/<[^>]+>/g, ''), url: ctx.url || '' }, list, after: el });
  };
  if (q('bugs')) q('bugs').onclick = async (ev) => {
    const btn = ev.currentTarget;
    const pick = ko.filter(r => { const c = el.querySelector(`[data-cyk="${r.id}"]`); return c && c.checked; });
    if (!pick.length) { q('st').textContent = '⚠ Coche au moins une faille.'; return; }
    btn.disabled = true; const ids = [];
    const tbl = cyberTableHtml(rows, cfg.minGravite, !!ctx.multi);
    for (const r of pick) {
      const pagesTxt = (r.pages || [{ url: ctx.url }]).map(p => '- ' + p.url).join('\n');
      const a = { type: 'Cyber', titre: `[Cyber] ${r.label} — ${r.constat.slice(0, 90)}`, gravite: r.grav === 'Critique' ? 'Bloquante' : r.grav, url: ctx.url || (r.pages && r.pages[0] && r.pages[0].url) || '',
        anomaly: `Contrôle : ${r.label}\nNormes : ${r.refs.map(x => cyberNormLbl(x.n) + ' ' + x.ref).join(' ; ')}\nConstat : ${r.constat}\nCorrection attendue : ${r.reco}\nPage(s) :\n${pagesTxt}\n\nAnalyse passive (aucune attaque) du module 🛡 Cyber, à confirmer par l’équipe sécurité.`,
        etapes: `1. Ouvrir ${ctx.url || (r.pages && r.pages[0] && r.pages[0].url) || 'la page'}\n2. Observer les en-têtes HTTP / le document (outils de développement)`, attendu: r.reco, obtenu: r.constat };
      if (typeof bugWithGlobal === 'function') bugWithGlobal(a, title.replace(/<[^>]+>/g, ''), tbl, '');
      try { const d = await createDefectFromAnomaly(a, ''); ids.push(d.id); } catch (e) { q('st').textContent = '❌ ' + e.message; }
    }
    q('st').innerHTML = `✔ ${ids.length} défaut(s) créé(s) dans QA-ALM : ${ids.map(esc).join(', ')}.`;
    if (typeof bugHtmlButton === 'function') bugHtmlButton(q('st'), ids);
  };
  try { if (typeof recapCyberAttach === 'function') recapCyberAttach(rows, cfg, ctx); } catch (_) { /* récapitulatif facultatif */ }
  return el;
}

/** Page du module 🛡 Cyber : normes, seuil, analyse de la page ou exploration. */
async function openCyberCard() {
  const cfg = await getCyberConfig();
  const card = add('plan card-in', `<h3>🛡 Cyber — analyse des failles de sécurité</h3>
    <div class="meta">Analyse <b>passive</b> : en-têtes HTTP, cookies et stockage lisibles, formulaires, contenus mixtes, scripts tiers, bibliothèques, messages d’erreur. Aucune attaque (pas d’injection, de force brute ni d’envoi de formulaire). À utiliser uniquement sur des sites que tu es autorisée à tester. Les défauts sont créés dans QA-ALM seulement après ton approbation.</div>
    <fieldset style="border:1px solid var(--bd);border-radius:8px;padding:6px 10px;margin:8px 0"><legend><b>📚 Normes de sécurité</b> <span class="meta">(enregistrées aussitôt, utilisées aussi par 🎯 Page et la conception des cas)</span></legend>
      ${CYBER_NORMS.map(([k, l]) => `<label style="display:flex;gap:6px;font-weight:400"><input type="checkbox" data-cyn="${k}" ${cfg.norms.includes(k) ? 'checked' : ''} style="width:auto"> ${esc(l)}</label>`).join('')}
      <label>Gravité minimale signalée<select data-cy="grav">${CYBER_GRAV.map(g => `<option ${g === cfg.minGravite ? 'selected' : ''}>${g}</option>`).join('')}</select></label>
    </fieldset>
    <div class="ihm-pane maq"><div class="ihm-band">1 · PAGE OUVERTE</div><div class="meta">Analyse la page affichée dans l’onglet (avec ses cookies et son stockage).</div><div class="acts"><button class="primary" data-cy="page">🛡 Analyser la page</button></div></div>
    <div class="ihm-pane cmp"><div class="ihm-band">2 · EXPLORATION DU SITE</div><div class="meta">Lit en GET les pages du même domaine (et du chemin de départ s’il y en a un), puis regroupe les failles par contrôle.</div>
      <label>Adresse de départ<input data-cy="start" placeholder="https://www.site.fr/ ou https://www.site.fr/compte"></label>
      <label>Pages analysées au plus<input data-cy="max" type="number" min="1" max="200" value="${cfg.maxPages}" style="width:90px"></label>
      <div class="acts"><button class="primary" data-cy="explore">🧭 Explorer et analyser</button></div><div class="meta" data-cy="log"></div></div>`, true);
  const q = (k) => card.querySelector(`[data-cy=${k}]`);
  getTab().then(t => { if (t && /^https?:/.test(t.url || '') && !q('start').value) q('start').value = new URL(t.url).origin + '/'; }).catch(() => {});
  card.querySelectorAll('[data-cyn]').forEach(c => c.addEventListener('change', () => cyberSaveCfg({ norms: [...card.querySelectorAll('[data-cyn]:checked')].map(x => x.dataset.cyn) })));
  q('grav').addEventListener('change', () => cyberSaveCfg({ minGravite: q('grav').value }));
  q('max').addEventListener('change', () => cyberSaveCfg({ maxPages: Math.max(1, Math.min(200, +q('max').value || 25)) }));
  q('page').onclick = async (ev) => {
    const b = ev.currentTarget; const c = await getCyberConfig(); if (!c.norms.length) { add('err', '🛡 Coche au moins une norme.'); return; }
    b.disabled = true; const op = typeof opStart === 'function' ? opStart('🛡 Analyse cyber de la page') : null;
    try { const tab = await getTab(); const r = await cyberAnalyzeTab(tab.id, c.norms); cyberResultCard(`🛡 Analyse cyber — ${esc(r.title || r.url)}`, r.results, c, { url: r.url }); }
    catch (e) { add('err', '🛡 ' + esc(e.message)); }
    finally { b.disabled = false; if (op && typeof opEnd === 'function') opEnd(op); }
  };
  q('explore').onclick = async (ev) => {
    const b = ev.currentTarget; const c = await getCyberConfig(); if (!c.norms.length) { add('err', '🛡 Coche au moins une norme.'); return; }
    const start = q('start').value.trim(); if (!start) { q('log').textContent = '⚠ Indique l’adresse de départ.'; return; }
    b.disabled = true; const op = typeof opStart === 'function' ? opStart('🛡 Exploration cyber') : null;
    try {
      const r = await cyberExplore(start, c.norms, Math.max(1, Math.min(200, +q('max').value || c.maxPages)), (m) => { q('log').textContent = m; });
      q('log').textContent = `✔ ${r.pages.length} page(s) analysée(s)${r.truncated ? ' (limite atteinte)' : ''} · ${r.findings.length} contrôle(s) en faille.`;
      const okRows = CYBER_CHECKS.filter(x => c.norms.some(n => x.norms[n]) && !r.findings.some(f => f.id === x.id)).map(x => ({ id: x.id, label: x.label, refs: c.norms.filter(n => x.norms[n]).map(n => ({ n, ref: x.norms[n] })), statut: 'ok', grav: x.grav }));
      cyberResultCard(`🛡 Exploration cyber — ${esc(r.start)} (${r.pages.length} page(s))`, [...r.findings.map(f => ({ ...f, statut: 'ko' })), ...okRows], c, { multi: true, url: '' });
    } catch (e) { q('log').textContent = '❌ ' + e.message; }
    finally { b.disabled = false; if (op && typeof opEnd === 'function') opEnd(op); }
  };
  return card;
}
const _cyBtn = typeof document !== 'undefined' && document.getElementById('cyberBtn');
if (_cyBtn) _cyBtn.onclick = () => openCyberCard();
