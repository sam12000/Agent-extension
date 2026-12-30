// 🔭 Exploratoire — session de test exploratoire PASSIVE basée sur des normes générales (ISO/IEC 25010, heuristiques de Nielsen,
// WCAG 2.2 / RGAA, bonnes pratiques web et SEO, performance Core Web Vitals, OWASP / RGPD via les modules existants).
// Aucun cas de test n'est créé : on lance l'exploration sur la page ouverte ou sur un site, on obtient des constats rattachés à une norme,
// on choisit ceux qui deviennent des défauts QA-ALM (après approbation). Aucune attaque, aucun envoi de formulaire.

const EXPLO_NORMS = [
  ['iso25010', 'ISO/IEC 25010 — fiabilité, efficacité, utilisabilité (qualité produit)'],
  ['nielsen', 'Heuristiques de Nielsen — utilisabilité'],
  ['wcag', 'WCAG 2.2 / RGAA — accessibilité (contrôles rapides)'],
  ['web', 'Bonnes pratiques web et SEO (balises, liens, 404)'],
  ['perf', 'Performance — Core Web Vitals (LCP, CLS, poids, DOM)'],
  ['usab', 'Utilisabilité humaine — logique des pages, repères, retours (monkey test)'],
  ['robust', 'Robustesse et cohérence des données — formats, doublons, états contradictoires']
];
/** Normes déjà couvertes en détail par un autre module : l’exploratoire n’en fait qu’un contrôle rapide. */
const EXPLO_NORM_COVER = { wcag: '♿ détaillé dans le module Accessibilité', web: '🔎 détaillé dans les modules Page / SEO', perf: '⚡ détaillé dans le module Performance' };
const EXPLO_GRAV = ['Critique', 'Majeure', 'Mineure', 'Info'];
const exploGravRank = (g) => Math.max(0, EXPLO_GRAV.indexOf(g));
const EXPLO_NORM_LBL = { iso25010: 'ISO/IEC 25010', nielsen: 'Nielsen', wcag: 'WCAG 2.2 / RGAA', web: 'Bonnes pratiques web', perf: 'Core Web Vitals', usab: 'Utilisabilité (logique humaine)', robust: 'Robustesse / cohérence des données', owasp: 'OWASP / cyber', legal: 'Juridique e-commerce' };
const EXPLO_DEFAULT = { norms: ['iso25010', 'nielsen', 'usab', 'robust'], axe: false, cyber: false, legal: false, ai: false, forms: false, clickAll: false, clickMax: 30, depth: 1, clickTotal: 80, popup: 'close', deep: true, view: 'common', minGravite: 'Mineure', maxPages: 8, links: true };

async function getExploConfig() { try { return { ...EXPLO_DEFAULT, ...((await chrome.storage.local.get('exploCfg')).exploCfg || {}) }; } catch (_) { return { ...EXPLO_DEFAULT }; } }
let _exploSaveQ = Promise.resolve();
/** Enregistrement en file : deux réglages modifiés coup sur coup ne s'écrasent pas. */
function exploSaveCfg(patch) { _exploSaveQ = _exploSaveQ.then(async () => { const c = { ...(await getExploConfig()), ...patch }; await chrome.storage.local.set({ exploCfg: c }); return c; }).catch(() => {}); return _exploSaveQ; }

/** Exécuté dans la page : relevé de faits (aucune modification de la page, aucun clic). */
function exploPageFacts() {
  const all = (s) => [...document.querySelectorAll(s)];
  const vis = (el) => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none'; };
  const text = (document.body && document.body.innerText) || '';
  const f = { url: location.href, title: document.title || '', lang: document.documentElement.lang || '', textLen: text.trim().length };
  const meta = (n) => (document.querySelector(`meta[name="${n}"]`) || {}).content || '';
  f.metaDesc = meta('description'); f.robots = meta('robots'); f.viewport = meta('viewport');
  f.canonical = (document.querySelector('link[rel=canonical]') || {}).href || '';
  f.ogTitle = !!document.querySelector('meta[property="og:title"]');
  f.h1 = all('h1').filter(vis).length;
  const lv = all('h1,h2,h3,h4,h5,h6').filter(vis).map(h => +h.tagName[1]); f.headingJumps = lv.filter((l, i) => i && l - lv[i - 1] > 1).length;
  const imgs = all('img'); f.imgs = imgs.length;
  f.imgNoAlt = imgs.filter(i => vis(i) && i.getAttribute('alt') === null && i.getAttribute('role') !== 'presentation').length;
  f.imgBroken = imgs.filter(i => i.complete && i.naturalWidth === 0 && (i.currentSrc || i.src) && vis(i)).map(i => (i.currentSrc || i.src).slice(0, 120)).slice(0, 8);
  const bad = []; const re = /\bundefined\b|\bNaN\b|\[object Object\]|\{\{[^}]{1,40}\}\}|lorem ipsum|\bnull\s?(€|%)/gi; let m;
  while ((m = re.exec(text)) && bad.length < 6) bad.push(text.slice(Math.max(0, m.index - 25), m.index + m[0].length + 25).replace(/\s+/g, ' '));
  f.badText = bad;
  f.overflowX = document.documentElement.scrollWidth > document.documentElement.clientWidth + 2;
  f.dom = document.getElementsByTagName('*').length;
  const ids = {}; all('[id]').forEach(e => { ids[e.id] = (ids[e.id] || 0) + 1; }); f.dupIds = Object.keys(ids).filter(k => ids[k] > 1).slice(0, 6);
  // champs sans nom accessible
  const named = (el) => !!(el.getAttribute('aria-label') || el.getAttribute('aria-labelledby') || el.getAttribute('title') || (el.id && document.querySelector(`label[for="${CSS.escape(el.id)}"]`)) || el.closest('label'));
  const fields = all('input:not([type=hidden]):not([type=submit]):not([type=button]):not([type=image]):not([type=reset]),select,textarea').filter(vis);
  f.fields = fields.length; f.fieldNoLabel = fields.filter(e => !named(e)).length; f.fieldPlaceholderOnly = fields.filter(e => !named(e) && e.getAttribute('placeholder')).length;
  f.fieldNoType = all('input[type=text],input:not([type])').filter(e => vis(e) && /mail|tel|phone|postal|zip/i.test((e.name || '') + (e.id || '') + (e.placeholder || ''))).length;
  const nameOf = (e) => (e.innerText || e.textContent || e.getAttribute('aria-label') || e.title || (e.querySelector('img[alt]') || {}).alt || '').replace(/\s+/g, ' ').trim();
  f.buttonNoName = all('button,[role=button],input[type=submit],input[type=button]').filter(e => vis(e) && !nameOf(e) && !e.value && !e.getAttribute('aria-labelledby')).length;
  const links = all('a[href]').filter(vis); f.linkCount = links.length;
  f.linkNoName = links.filter(a => !nameOf(a) && !a.getAttribute('aria-labelledby')).length;
  f.linkGeneric = links.filter(a => /^(cliquez ici|ici|en savoir plus|lire la suite|voir plus|more|click here)$/i.test(nameOf(a))).length;
  f.blankNoRel = links.filter(a => a.target === '_blank' && !/noopener|noreferrer/.test(a.rel || '') && (() => { try { return new URL(a.href).origin !== location.origin; } catch (_) { return false; } })()).length;
  f.emptyHref = links.filter(a => /^(#|javascript:)/i.test(a.getAttribute('href') || '') && !a.getAttribute('role') && !a.getAttribute('aria-controls') && !a.getAttribute('aria-expanded')).length;
  f.mixed = all('img[src^="http:"],script[src^="http:"],link[href^="http:"],iframe[src^="http:"]').length * (location.protocol === 'https:' ? 1 : 0);
  f.formInsecure = all('form[action^="http:"]').length * (location.protocol === 'https:' ? 1 : 0);
  f.main = all('main,[role=main]').length; f.nav = all('nav,[role=navigation]').length;
  f.skipLink = all('a[href^="#"]').slice(0, 5).some(a => /contenu|content|principal|main/i.test(nameOf(a)));
  f.zoomBlocked = /user-scalable\s*=\s*(no|0)|maximum-scale\s*=\s*1(\.0)?\b/i.test(f.viewport);
  f.search = !!document.querySelector('input[type=search],[role=search],input[name=q],input[name*=search i],input[placeholder*=cherch i]');
  f.smallTargets = all('button,[role=button],input[type=checkbox],input[type=radio],select').filter(e => { if (!vis(e)) return false; const r = e.getBoundingClientRect(); return r.width < 24 || r.height < 24; }).length;
  f.priceDot = (text.match(/\d+\.\d{2}\s?€/g) || []).length;
  f.errorTitle = /\b404\b|introuvable|not found|erreur|error/i.test(f.title) || /^(404|oups|page introuvable)/i.test(text.trim().slice(0, 40));
  f.forms = all('form').length; f.pwd = all('input[type=password]').length;
  f.hasPrice = /\d\s?€|€\s?\d/.test(text);
  // performance
  try {
    const n = performance.getEntriesByType('navigation')[0] || {};
    f.perf = { ttfb: Math.round(n.responseStart || 0), dcl: Math.round(n.domContentLoadedEventEnd || 0), load: Math.round(n.loadEventEnd || 0) };
    const res = performance.getEntriesByType('resource'); f.perf.requests = res.length; f.perf.kb = Math.round(res.reduce((s, r) => s + (r.transferSize || 0), 0) / 1024);
    const obs = (type) => { try { const o = new PerformanceObserver(() => {}); o.observe({ type, buffered: true }); const r = o.takeRecords(); o.disconnect(); return r; } catch (_) { return []; } };
    const lcp = obs('largest-contentful-paint'); f.perf.lcp = lcp.length ? Math.round(lcp[lcp.length - 1].startTime) : null;
    f.perf.cls = +obs('layout-shift').filter(e => !e.hadRecentInput).reduce((s, e) => s + e.value, 0).toFixed(3);
  } catch (_) { f.perf = null; }
  // liens internes (pour l'exploration du site)
  const origin = location.origin; const seen = new Set(); f.internal = [];
  links.forEach(a => { try { const u = new URL(a.href); u.hash = ''; if (u.origin === origin && /^https?:$/.test(u.protocol) && !seen.has(u.href)) { seen.add(u.href); f.internal.push(u.href); } } catch (_) { /* adresse invalide */ } });
  f.internal = f.internal.slice(0, 250);
  // ── Utilisabilité humaine et cohérence des données (aucune modification de la page) ──
  try {
    const price = /(\d[\d\s.]*[,.]\d{1,2}|\d+)\s?(€|EUR|\$|£)/;
    const num = (t) => { const m = String(t).match(/(\d[\d\s.]*[,.]\d{1,2}|\d+)/); if (!m) return NaN; let v = m[1].replace(/\s/g, ''); v = v.includes(',') ? v.replace(/\./g, '').replace(',', '.') : v; return parseFloat(v); };
    f.pathDepth = location.pathname.split('/').filter(Boolean).length;
    f.homeLink = all('a[href]').some(a => { try { const u = new URL(a.href); return u.origin === location.origin && (u.pathname === '/' || u.pathname === ''); } catch (_) { return false; } });
    f.breadcrumb = !!document.querySelector('[aria-label*="fil" i],[aria-label*="breadcrumb" i],.breadcrumb,.breadcrumbs,[class*=breadcrumb i],[class*=ariane i],[itemtype*=BreadcrumbList]');
    f.formNoSubmit = all('form').filter(vis).filter(fm => fm.querySelectorAll('input:not([type=hidden]):not([type=search]),select,textarea').length >= 2 && !fm.querySelector('button:not([type=button]):not([type=reset]),input[type=submit],input[type=image],[role=button]')).length;
    const req = all('input[required],select[required],textarea[required],[aria-required=true]').filter(vis);
    const marked = (e) => { const lb = e.closest('label') || (e.id && document.querySelector(`label[for="${CSS.escape(e.id)}"]`)); return /\*|obligatoire|requis|required/i.test((lb && lb.textContent) || ''); };
    f.reqCount = req.length; f.reqMarked = req.filter(marked).length; f.reqNote = /champs? (marqu|obligatoire|requis)|\*\s*(champ|obligatoire)|required fields/i.test(text);
    f.emptySec = [...new Set(all('h2,h3').filter(vis).filter(h => { if (h.closest('nav,header,footer,[class*=slider],[class*=carousel],[class*=swiper],[class*=slick],[class*=tab],[class*=accordion],[aria-hidden=true]')) return false; const n = h.nextElementSibling; if (!n) return false; const cs = getComputedStyle(n); if (cs.display === 'none' || cs.visibility === 'hidden' || cs.position === 'absolute') return false; return !(n.innerText || '').trim() && !n.querySelector('img,svg,video,iframe,canvas,input,select,button,a'); }).map(h => (h.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 60)).filter(Boolean))].slice(0, 6);
    const priceLeaves = all('*').filter(e => e.children.length === 0 && /^\d[\d\s.,]*\s?(€|\$|£)$/.test((e.textContent || '').trim()) && vis(e)).length; f.priceLeaves = priceLeaves;
    f.zeroResults = /\b(0|aucun)\s+(résultat|produit|article)s?\b/i.test(text) && priceLeaves >= 3;
    const dts = []; if (/\b\d{1,2}\/\d{1,2}\/\d{2,4}\b/.test(text)) dts.push('jj/mm/aaaa'); if (/\b\d{4}-\d{2}-\d{2}\b/.test(text)) dts.push('aaaa-mm-jj'); if (/\b\d{1,2}\s(janv|févr|mars|avr|mai|juin|juil|août|sept|oct|nov|déc)\w*\.?\s\d{4}/i.test(text)) dts.push('1 janvier 2025'); if (/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.? \d{1,2},? \d{4}\b/i.test(text)) dts.push('Jan 1, 2025'); f.dateFmts = (dts.length === 2 && dts.includes('jj/mm/aaaa') && dts.includes('1 janvier 2025')) ? [] : dts;
    const cur = new Set(); (text.match(/\d\s?(€|\$|£|EUR\b|USD\b|GBP\b)|(€|\$|£)\s?\d/g) || []).forEach(m => cur.add(/€|EUR/.test(m) ? '€' : /\$|USD/.test(m) ? '$' : '£')); f.currencies = [...cur];
    f.emptyValues = (text.match(/^\s*(prix|quantit\w*|total|ref\w*|stock|statut|date|nom|e-?mail|téléphone)\s*:\s*(?:[-—–]|n\/?a|nc|null|undefined)?\s*$/gim) || []).map(x => x.trim()).slice(0, 6);
    f.mojibake = (text.match(/.{0,15}(Ã[©¨ ªâ®´¹»§]|â€[™œ“”¦]|Â[ °«»]|\uFFFD).{0,15}/g) || []).map(x => x.replace(/\s+/g, ' ')).slice(0, 4);
    f.rawEntities = (text.match(/.{0,15}(&(amp|nbsp|lt|gt|quot|#\d+);|<\/?(br|p|div|span|b|strong)\s*\/?>).{0,15}/gi) || []).map(x => x.replace(/\s+/g, ' ')).slice(0, 4);
    let dup = 0, scanned = 0; for (const p of all('ul,ol,div')) { const ch = [...p.children]; if (ch.length < 4 || ch.length > 80) continue; if (++scanned > 300) break; const seen = {}; ch.forEach(c => { if (!vis(c)) return; const t = (c.innerText || '').replace(/\s+/g, ' ').trim(); if (t.length < 25) return; seen[t] = (seen[t] || 0) + 1; }); dup += Object.values(seen).filter(n => n > 1).length; } f.dupCards = Math.min(dup, 99);
    f.numBad = all('input[type=number]').filter(vis).filter(e => { const v = parseFloat(e.value), mn = e.min !== '' ? +e.min : null, mx = e.max !== '' ? +e.max : null; return (mn != null && mx != null && mn > mx) || (!isNaN(v) && ((mn != null && v < mn) || (mx != null && v > mx))); }).length;
    f.selDup = all('select').filter(vis).filter(sl => { const t = [...sl.options].map(o => o.text.trim().toLowerCase()).filter(Boolean); return new Set(t).size < t.length; }).length;
    f.imgDistort = imgs.filter(i => { if (!vis(i) || !i.naturalWidth) return false; const r = i.getBoundingClientRect(); if (r.width < 40 || r.height < 40) return false; const k = (r.width / r.height) / (i.naturalWidth / i.naturalHeight); return Math.abs(k - 1) > 0.15 && ['fill', ''].includes(getComputedStyle(i).objectFit); }).length;
    const outTxt = /(^|[^a-zà-ÿ])(épuisé|rupture de stock|indisponible|out of stock)([^a-zà-ÿ]|$)/i.test(text); const adds = all('button,input[type=submit],[role=button]').filter(vis).filter(b => /ajouter au panier|add to cart/i.test(nameOf(b) || b.value || ''));
    f.stockConflict = outTxt && adds.length === 1 && !adds[0].disabled && adds[0].getAttribute('aria-disabled') !== 'true';
    f.promoBad = all('del,s,strike').filter(vis).filter(d => { const a = num(d.textContent); if (isNaN(a) || !price.test(d.textContent)) return false; const par = d.parentElement; if (!par) return false; const rest = (par.innerText || '').replace(d.innerText, ''); const m = rest.match(price); return !!m && num(m[0]) >= a; }).length;
  } catch (_) { /* relevé partiel : les contrôles concernés restent conformes */ }
  return f;
}

const exploN = (n) => `${n} élément${n > 1 ? 's' : ''}`;
/** Contrôles : chacun est rattaché à une ou plusieurs normes ; test(f, cfg) renvoie null si conforme, sinon { constat, reco }. */
const EXPLO_CHECKS = [
  { id: 'title', label: 'Titre de page renseigné', grav: 'Majeure', norms: { wcag: 'WCAG 2.4.2', web: 'SEO : balise title', nielsen: 'H1 — visibilité de l’état' }, test: (f) => (!f.title.trim() ? { constat: 'La page n’a pas de balise <title>.', reco: 'Donner à chaque page un titre unique qui décrit son contenu.' } : f.title.trim().length < 8 ? { constat: `Titre très court : « ${f.title} ».`, reco: 'Utiliser un titre explicite (page, marque).' } : null) },
  { id: 'lang', label: 'Langue de la page déclarée', grav: 'Majeure', norms: { wcag: 'WCAG 3.1.1', web: 'HTML : attribut lang' }, test: (f) => (!f.lang ? { constat: 'L’attribut lang de <html> est absent.', reco: 'Ajouter lang="fr" sur <html> (lecteurs d’écran, traduction, SEO).' } : null) },
  { id: 'h1', label: 'Un seul titre principal (h1)', grav: 'Mineure', norms: { wcag: 'WCAG 1.3.1', web: 'SEO : balise h1', nielsen: 'H4 — cohérence' }, test: (f) => (f.h1 === 0 ? { constat: 'Aucun titre h1 visible.', reco: 'Ajouter un h1 qui nomme la page.' } : f.h1 > 1 ? { constat: `${f.h1} titres h1 visibles.`, reco: 'Garder un seul h1 par page.' } : null) },
  { id: 'headings', label: 'Hiérarchie des titres sans saut', grav: 'Mineure', norms: { wcag: 'WCAG 1.3.1' }, test: (f) => (f.headingJumps ? { constat: `${f.headingJumps} saut(s) de niveau de titre (ex. h2 puis h4).`, reco: 'Respecter l’ordre h1 > h2 > h3 sans niveau manquant.' } : null) },
  { id: 'metadesc', label: 'Meta description', grav: 'Info', norms: { web: 'SEO : meta description' }, test: (f) => (!f.metaDesc ? { constat: 'Pas de meta description.', reco: 'Ajouter une description de 70 à 160 caractères.' } : null) },
  { id: 'canonical', label: 'Adresse canonique', grav: 'Info', norms: { web: 'SEO : link canonical' }, test: (f) => (!f.canonical ? { constat: 'Pas de balise link rel="canonical".', reco: 'Déclarer l’adresse canonique pour éviter les doublons de contenu.' } : null) },
  { id: 'noindex', label: 'Page indexable', grav: 'Majeure', norms: { web: 'SEO : meta robots' }, test: (f) => (/noindex/i.test(f.robots) ? { constat: `La page est en « ${f.robots} ».`, reco: 'Vérifier que ce n’est pas voulu sur cette page publique.' } : null) },
  { id: 'viewport', label: 'Adaptation mobile (viewport)', grav: 'Majeure', norms: { iso25010: 'ISO 25010 — portabilité / adaptabilité', web: 'Mobile-friendly' }, test: (f) => (!f.viewport ? { constat: 'Pas de balise meta viewport.', reco: 'Ajouter <meta name="viewport" content="width=device-width, initial-scale=1">.' } : null) },
  { id: 'zoom', label: 'Zoom non bloqué', grav: 'Majeure', norms: { wcag: 'WCAG 1.4.4 / 1.4.10' }, test: (f) => (f.zoomBlocked ? { constat: `Le viewport bloque le zoom (« ${f.viewport} »).`, reco: 'Retirer user-scalable=no et maximum-scale=1.' } : null) },
  { id: 'overflow', label: 'Pas de défilement horizontal', grav: 'Mineure', norms: { iso25010: 'ISO 25010 — utilisabilité', wcag: 'WCAG 1.4.10 (reflow)', nielsen: 'H4 — cohérence' }, test: (f) => (f.overflowX ? { constat: 'La page déborde horizontalement dans cette largeur d’écran.', reco: 'Corriger le débordement (éléments à largeur fixe, images, tableaux).' } : null) },
  { id: 'imgbroken', label: 'Images affichées', grav: 'Majeure', norms: { iso25010: 'ISO 25010 — fiabilité', nielsen: 'H9 — erreurs' }, test: (f) => (f.imgBroken.length ? { constat: `${exploN(f.imgBroken.length)} image(s) cassée(s) : ${f.imgBroken.slice(0, 3).join(' ; ')}`, reco: 'Corriger les adresses d’images ou prévoir une image de secours.' } : null) },
  { id: 'imgalt', label: 'Images avec alternative textuelle', grav: 'Majeure', norms: { wcag: 'WCAG 1.1.1' }, test: (f) => (f.imgNoAlt ? { constat: `${exploN(f.imgNoAlt)} image(s) visible(s) sans attribut alt.`, reco: 'Renseigner alt (alt="" si purement décorative).' } : null) },
  { id: 'badtext', label: 'Pas de texte technique ou de remplissage affiché', grav: 'Majeure', norms: { iso25010: 'ISO 25010 — fiabilité', nielsen: 'H2 — langage de l’utilisateur' }, test: (f) => (f.badText.length ? { constat: 'Texte technique visible : ' + f.badText.slice(0, 3).map(t => `« …${t}… »`).join(' ; '), reco: 'Corriger les données non résolues (undefined, NaN, {{…}}, lorem ipsum).' } : null) },
  { id: 'emptypage', label: 'Page non vide', grav: 'Critique', norms: { iso25010: 'ISO 25010 — fiabilité' }, test: (f) => (f.textLen < 80 ? { constat: `Page quasi vide (${f.textLen} caractères de texte).`, reco: 'Vérifier le chargement du contenu (erreur JavaScript, appel API en échec).' } : null) },
  { id: 'errorpage', label: 'Page d’erreur affichée', grav: 'Majeure', norms: { iso25010: 'ISO 25010 — fiabilité', nielsen: 'H9 — erreurs' }, test: (f) => (f.errorTitle ? { constat: `La page ressemble à une page d’erreur (titre : « ${f.title} »).`, reco: 'Vérifier l’adresse ouverte ou corriger l’erreur serveur.' } : null) },
  { id: 'fieldlabel', label: 'Champs de formulaire étiquetés', grav: 'Majeure', norms: { wcag: 'WCAG 1.3.1 / 3.3.2', nielsen: 'H6 — reconnaissance plutôt que rappel' }, test: (f) => (f.fieldNoLabel ? { constat: `${exploN(f.fieldNoLabel)} champ(s) sans étiquette${f.fieldPlaceholderOnly ? ` (dont ${f.fieldPlaceholderOnly} avec seulement un placeholder)` : ''}.`, reco: 'Associer un <label> visible à chaque champ ; le placeholder ne remplace pas l’étiquette.' } : null) },
  { id: 'fieldtype', label: 'Types de champ adaptés (e-mail, téléphone)', grav: 'Mineure', norms: { nielsen: 'H5 — prévention des erreurs', iso25010: 'ISO 25010 — utilisabilité' }, test: (f) => (f.fieldNoType ? { constat: `${exploN(f.fieldNoType)} champ(s) e-mail / téléphone / code postal en type texte.`, reco: 'Utiliser type="email", "tel" et inputmode pour le bon clavier mobile et la validation.' } : null) },
  { id: 'btnname', label: 'Boutons avec nom', grav: 'Majeure', norms: { wcag: 'WCAG 4.1.2 / 2.4.6' }, test: (f) => (f.buttonNoName ? { constat: `${exploN(f.buttonNoName)} bouton(s) sans texte ni nom accessible.`, reco: 'Ajouter un texte ou aria-label (boutons-icônes).' } : null) },
  { id: 'linkname', label: 'Liens avec nom', grav: 'Majeure', norms: { wcag: 'WCAG 2.4.4 / 4.1.2' }, test: (f) => (f.linkNoName ? { constat: `${exploN(f.linkNoName)} lien(s) sans texte ni nom accessible.`, reco: 'Ajouter un texte ou aria-label (liens-icônes).' } : null) },
  { id: 'linkgeneric', label: 'Libellés de lien explicites', grav: 'Mineure', norms: { wcag: 'WCAG 2.4.4', nielsen: 'H2 — langage de l’utilisateur' }, test: (f) => (f.linkGeneric ? { constat: `${exploN(f.linkGeneric)} lien(s) intitulé(s) « cliquez ici », « en savoir plus »…`, reco: 'Préciser la destination dans le libellé.' } : null) },
  { id: 'emptyhref', label: 'Liens avec une vraie destination', grav: 'Mineure', norms: { iso25010: 'ISO 25010 — fiabilité', wcag: 'WCAG 4.1.2' }, test: (f) => (f.emptyHref ? { constat: `${exploN(f.emptyHref)} lien(s) avec href="#" ou javascript: sans rôle de bouton.`, reco: 'Utiliser un <button> pour une action, un vrai lien pour une destination.' } : null) },
  { id: 'dupids', label: 'Identifiants uniques', grav: 'Mineure', norms: { wcag: 'WCAG 4.1.1', web: 'HTML valide' }, test: (f) => (f.dupIds.length ? { constat: `Identifiants en double : ${f.dupIds.join(', ')}.`, reco: 'Rendre chaque id unique (les étiquettes et aria-* en dépendent).' } : null) },
  { id: 'landmarks', label: 'Repères de page (main, nav)', grav: 'Mineure', norms: { wcag: 'WCAG 1.3.1 / 2.4.1', nielsen: 'H7 — flexibilité' }, test: (f) => (!f.main ? { constat: 'Aucune zone <main> ou role="main".', reco: 'Baliser le contenu principal avec <main>.' } : null) },
  { id: 'skiplink', label: 'Lien d’évitement', grav: 'Info', norms: { wcag: 'WCAG 2.4.1 / RGAA 12.7' }, test: (f) => (!f.skipLink ? { constat: 'Pas de lien « Aller au contenu » parmi les premiers liens.', reco: 'Ajouter un lien d’évitement en tête de page.' } : null) },
  { id: 'targets', label: 'Zones de clic suffisantes', grav: 'Info', norms: { wcag: 'WCAG 2.5.8 (24 × 24 px)', nielsen: 'H5 — prévention des erreurs' }, test: (f) => (f.smallTargets > 3 ? { constat: `${exploN(f.smallTargets)} contrôle(s) de moins de 24 × 24 px.`, reco: 'Agrandir les zones cliquables (ou les espacer).' } : null) },
  { id: 'blank', label: 'Liens externes sécurisés', grav: 'Mineure', norms: { web: 'rel="noopener"', iso25010: 'ISO 25010 — sécurité' }, test: (f) => (f.blankNoRel ? { constat: `${exploN(f.blankNoRel)} lien(s) externe(s) en nouvel onglet sans rel="noopener".`, reco: 'Ajouter rel="noopener noreferrer".' } : null) },
  { id: 'mixed', label: 'Pas de contenu mixte http / https', grav: 'Majeure', norms: { iso25010: 'ISO 25010 — sécurité', web: 'HTTPS partout' }, test: (f) => ((f.mixed || f.formInsecure) ? { constat: `${f.mixed} ressource(s) chargée(s) en http${f.formInsecure ? ` ; ${f.formInsecure} formulaire(s) envoyé(s) en http` : ''} sur une page https.`, reco: 'Servir toutes les ressources et formulaires en https.' } : null) },
  { id: 'price', label: 'Format des prix cohérent avec la langue', grav: 'Mineure', norms: { nielsen: 'H4 — cohérence et standards', iso25010: 'ISO 25010 — utilisabilité' }, test: (f) => ((f.priceDot && /^fr/i.test(f.lang)) ? { constat: `${f.priceDot} prix affiché(s) avec un point décimal (ex. 12.50 €) sur une page en français.`, reco: 'Afficher 12,50 € (virgule, espace avant €).' } : null) },
  { id: 'search', label: 'Recherche accessible', grav: 'Info', norms: { nielsen: 'H7 — flexibilité et efficacité' }, test: (f) => ((!f.search && f.linkCount > 25) ? { constat: 'Page riche en liens sans champ de recherche détecté.', reco: 'Proposer une recherche visible sur un site e-commerce.' } : null) },
  { id: 'lcp', label: 'LCP (affichage du contenu principal)', grav: 'Majeure', norms: { perf: 'Core Web Vitals : LCP ≤ 2,5 s' }, test: (f) => ((f.perf && f.perf.lcp && f.perf.lcp > 2500) ? { constat: `LCP mesuré : ${(f.perf.lcp / 1000).toFixed(1)} s (bon ≤ 2,5 s, mauvais > 4 s).`, reco: 'Optimiser l’image / le bloc principal (poids, priorité de chargement, serveur).' } : null) },
  { id: 'cls', label: 'CLS (stabilité visuelle)', grav: 'Majeure', norms: { perf: 'Core Web Vitals : CLS ≤ 0,1', nielsen: 'H1 — visibilité de l’état' }, test: (f) => ((f.perf && f.perf.cls > 0.1) ? { constat: `CLS mesuré : ${f.perf.cls} (bon ≤ 0,1).`, reco: 'Réserver la place des images, bannières et polices pour éviter les sauts de mise en page.' } : null) },
  { id: 'ttfb', label: 'Temps de réponse du serveur', grav: 'Mineure', norms: { perf: 'TTFB ≤ 800 ms' }, test: (f) => ((f.perf && f.perf.ttfb > 800) ? { constat: `TTFB : ${f.perf.ttfb} ms.`, reco: 'Réduire le temps de réponse serveur (cache, CDN).' } : null) },
  { id: 'weight', label: 'Poids et nombre de requêtes', grav: 'Mineure', norms: { perf: 'Budget de performance', iso25010: 'ISO 25010 — efficacité' }, test: (f) => ((f.perf && (f.perf.kb > 5000 || f.perf.requests > 150)) ? { constat: `${f.perf.requests} requêtes, ${(f.perf.kb / 1024).toFixed(1)} Mo transférés.`, reco: 'Réduire le poids (images, scripts tiers) et regrouper les requêtes.' } : null) },
  { id: 'dom', label: 'Taille du DOM', grav: 'Info', norms: { perf: 'Lighthouse : DOM < 1 500 nœuds', iso25010: 'ISO 25010 — efficacité' }, test: (f) => (f.dom > 3000 ? { constat: `${f.dom} éléments dans le DOM.`, reco: 'Alléger la structure (listes virtualisées, composants inutiles).' } : null) }
];

/** Évalue les faits d'une page : une ligne par contrôle des normes cochées. */
function exploEvaluate(f, norms) {
  return EXPLO_CHECKS.filter(c => norms.some(n => c.norms[n])).map(c => {
    const r = c.test(f);
    return { id: c.id, bid: c.id, label: c.label, grav: c.grav, refs: norms.filter(n => c.norms[n]).map(n => ({ n, ref: c.norms[n] })), statut: r ? 'ko' : 'ok', constat: r ? r.constat : '', reco: r ? r.reco : '' };
  });
}

/** Contrôles du site (une fois) : robots.txt, sitemap, page 404. */
async function exploSiteChecks(origin) {
  const out = [];
  const get = async (p) => { try { const r = await fetch(origin + p, { cache: 'no-store', redirect: 'follow' }); return { status: r.status, ok: r.ok, text: r.ok ? (await r.text()).slice(0, 4000) : '' }; } catch (_) { return { status: 0, ok: false, text: '' }; } };
  const rb = await get('/robots.txt');
  out.push({ id: 'robots', label: 'robots.txt présent', grav: 'Info', refs: [{ n: 'web', ref: 'SEO : robots.txt' }], statut: rb.ok ? 'ok' : 'ko', constat: rb.ok ? '' : `robots.txt introuvable (HTTP ${rb.status || 'erreur'}).`, reco: 'Publier un robots.txt (et y déclarer le sitemap).' });
  const sm = rb.ok && /sitemap:\s*(\S+)/i.test(rb.text) ? { ok: true } : await get('/sitemap.xml');
  out.push({ id: 'sitemap', label: 'Sitemap déclaré', grav: 'Info', refs: [{ n: 'web', ref: 'SEO : sitemap.xml' }], statut: sm.ok ? 'ok' : 'ko', constat: sm.ok ? '' : 'Aucun sitemap déclaré dans robots.txt ni à /sitemap.xml.', reco: 'Publier un sitemap XML.' });
  const nf = await get('/qa-agent-page-introuvable-' + Math.random().toString(36).slice(2, 8));
  out.push({ id: 'soft404', label: 'Page inexistante : erreur 404 claire', grav: 'Mineure', refs: [{ n: 'iso25010', ref: 'ISO 25010 — fiabilité' }, { n: 'nielsen', ref: 'H9 — aider à reconnaître les erreurs' }, { n: 'web', ref: 'SEO : soft 404' }], statut: nf.status === 404 ? 'ok' : 'ko', constat: nf.status === 404 ? '' : `Une adresse inexistante répond HTTP ${nf.status || 'erreur'} au lieu de 404.`, reco: 'Renvoyer le code 404 avec une page d’aide (recherche, liens utiles).' });
  return out;
}

const _exploLinkCache = {};
/** Vérifie un échantillon de liens internes (GET, 4 en parallèle). Retourne les liens en erreur. */
async function exploCheckLinks(urls, max = 20) {
  const sample = urls.slice(0, max); const bad = [];
  const one = async (u) => {
    if (u in _exploLinkCache) return _exploLinkCache[u];
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 10000);
    try { const r = await fetch(u, { cache: 'no-store', redirect: 'follow', credentials: 'include', signal: ctl.signal }); return (_exploLinkCache[u] = r.ok ? 0 : r.status); }
    catch (_) { return (_exploLinkCache[u] = -1); } finally { clearTimeout(t); }
  };
  for (let i = 0; i < sample.length; i += 4) {
    const part = sample.slice(i, i + 4); const res = await Promise.all(part.map(one));
    res.forEach((s, k) => { if (s) bad.push({ url: part[k], status: s }); });
  }
  return { checked: sample.length, bad };
}

/** Lit un onglet : défilement (contenus chargés au scroll), faits, puis retour en haut. */
async function exploReadTab(tabId, cfg) {
  try { await chrome.scripting.executeScript({ target: { tabId }, func: () => { window.scrollTo(0, document.documentElement.scrollHeight); window.dispatchEvent(new Event('scroll')); } }); await sleep(900); } catch (_) { /* défilement impossible */ }
  const [r] = await chrome.scripting.executeScript({ target: { tabId }, func: exploPageFacts });
  try { await chrome.scripting.executeScript({ target: { tabId }, func: () => window.scrollTo(0, 0) }); } catch (_) { /* ignoré */ }
  const f = r && r.result; if (!f) throw new Error('page non lisible (injection refusée)');
  const results = exploEvaluate(f, cfg.norms);
  try { const kos = results.filter(r => r.statut === 'ko').map(r => r.id); if (kos.length && typeof exploLoc === 'function') { const [lr] = await chrome.scripting.executeScript({ target: { tabId }, func: exploLoc, args: ['list', kos] }); const m = (lr && lr.result) || {}; results.forEach(r => { if (m[r.id]) r.loc = m[r.id]; r.pageUrl = f.url; }); } } catch (_) { /* localisation facultative */ }
  // Modules existants, facultatifs et isolés : l'échec de l'un ne bloque pas les autres
  const notes = [];
  if (cfg.axe && cfg.norms.includes('wcag') && typeof runA11yAudit === 'function') {
    try {
      const au = await runA11yAudit(tabId, {});
      (au.violations || []).forEach(v => results.push({ id: 'axe-' + v.id, label: 'axe-core : ' + (v.help || v.id), grav: ({ critical: 'Critique', serious: 'Majeure', moderate: 'Mineure', minor: 'Info' }[v.impact] || 'Majeure'), refs: [{ n: 'wcag', ref: 'axe-core ' + v.id }], statut: 'ko', constat: `${v.merged || (v.nodes && v.nodes.length) || 1} localisation(s) : ${String(v.description || v.help || v.id).slice(0, 160)}`, reco: v.helpUrl || 'Voir le module ♿ Accessibilité.', locSels: (v.nodes || []).map(n => n.sel || n.target).filter(Boolean).slice(0, 4) }));
    } catch (e) { notes.push('♿ axe-core : ' + e.message); }
  }
  if (cfg.cyber && typeof cyberAnalyzeTab === 'function') {
    try {
      const cc = await getCyberConfig(); const cy = await cyberAnalyzeTab(tabId, cc.norms.length ? cc.norms : ['owasp']);
      cy.results.filter(x => x.statut === 'ko').forEach(x => results.push({ id: 'cy-' + x.id, label: '🛡 ' + x.label, grav: x.grav, refs: [{ n: 'owasp', ref: (x.refs || []).map(y => y.ref).join(' · ') || 'OWASP' }], statut: 'ko', constat: x.constat, reco: x.reco }));
    } catch (e) { notes.push('🛡 cyber : ' + e.message); }
  }
  if (cfg.legal && typeof legalReadFooter === 'function') {
    try {
      const lf = await legalReadFooter(tabId); const links = [...(lf.links || [])];
      const lc = await getLegalConfig().catch(() => ({ refs: [] }));
      LEGAL_FOOTER_REQ.filter(rq => !rq.ref || (lc.refs || []).includes(rq.ref)).forEach(rq => {
        const inFoot = links.some(l => legalReqMatch(rq, l)); const elsewhere = (lf.extra || []).some(l => legalReqMatch(rq, l));
        if (!inFoot) results.push({ id: 'legal-' + rq.id, label: '⚖️ ' + rq.label, grav: elsewhere ? 'Info' : rq.grav, refs: [{ n: 'legal', ref: 'Pied de page e-commerce' }], statut: 'ko', constat: elsewhere ? 'Présent ailleurs que dans le pied de page.' : 'Lien absent du pied de page.', reco: `Prévoir le lien « ${rq.label} » dans le pied de page.` });
      });
    } catch (e) { notes.push('⚖️ pied de page : ' + e.message); }
  }
  return { url: f.url, title: f.title, facts: f, results, notes };
}

/** Ouvre une adresse dans une fenêtre séparée non focalisée, la lit puis la referme. */
/** Attend la fin du chargement de l'onglet puis laisse la page se stabiliser. */
async function exploSettle(tabId, ms = 9000) { await sleep(700); const t0 = Date.now(); while (Date.now() - t0 < ms) { try { const t = await chrome.tabs.get(tabId); if (t.status === 'complete') break; } catch (_) { return; } await sleep(250); } await sleep(900); }
async function exploReadUrl(url, cfg, after) {
  const w = await chrome.windows.create({ url, focused: false, type: 'normal', width: 1280, height: 900 });
  const tabId = w.tabs && w.tabs[0] && w.tabs[0].id;
  try {
    const t0 = Date.now(); await sleep(500);
    while (Date.now() - t0 < 20000) { const t = await chrome.tabs.get(tabId); if (t.status === 'complete') break; await sleep(300); }
    await sleep(1500);
    const out = await exploReadTab(tabId, cfg);
    if (after) { try { out.extra = await after(tabId); } catch (e) { out.notes = [...(out.notes || []), '🖱 clics : ' + e.message]; } }
    return out;
  } finally { try { await chrome.windows.remove(w.id); } catch (_) { /* déjà fermée */ } }
}

/** Exploration d'un site : pages du même domaine (et du chemin de départ), contrôles par page + contrôles du site. */
async function exploRunSite(start, cfg, max, onLog = () => {}) {
  let s0; try { s0 = new URL(start); } catch (_) { throw new Error('Adresse de départ invalide.'); }
  if (!/^https?:$/.test(s0.protocol)) throw new Error('Adresse http(s) attendue.');
  const scope = s0.pathname.replace(/\/+$/, '') || '/';
  const inScope = (u) => { try { const p = new URL(u).pathname.replace(/\/+$/, '') || '/'; return scope === '/' || p === scope || p.startsWith(scope + '/'); } catch (_) { return false; } };
  const skip = /\.(pdf|jpe?g|png|gif|svg|webp|zip|css|js|xml|json|mp4|ico)(\?|$)/i;
  const first = (() => { const x = new URL(s0.href); x.hash = ''; return x.href; })();
  const seen = new Set([first]), queue = [first], pages = [];
  const site = await exploSiteChecks(s0.origin); const clickLog = [];
  while (queue.length && pages.length < max) {
    const u = queue.shift(); onLog(`🔭 ${pages.length + 1}/${max} : ${u}`); const pi = pages.length;
    try {
      const pg = await exploReadUrl(u, cfg, cfg.clickAll ? (tid) => exploClickAll({ id: tid, url: u }, cfg, { max: Math.min(cfg.clickMax || 15, 15), popup: cfg.popup, forms: cfg.forms, deep: false }, onLog, `p${pi}c`) : null); pg.requestedUrl = u;
      if (pg.extra) { pg.results.push(...pg.extra.rows); clickLog.push(...pg.extra.log); pg.notes = [...(pg.notes || []), ...pg.extra.notes]; }
      if (cfg.links) { onLog(`🔗 liens de ${u}`); const lk = await exploCheckLinks(pg.facts.internal.filter(x => !skip.test(x)), 20); lk.bad.forEach(b => pg.results.push({ id: 'brokenlink', label: 'Liens internes valides', grav: 'Majeure', refs: [{ n: 'iso25010', ref: 'ISO 25010 — fiabilité' }, { n: 'web', ref: 'SEO : liens cassés' }, { n: 'nielsen', ref: 'H9 — erreurs' }], statut: 'ko', constat: `${b.url} → ${b.status === -1 ? 'injoignable' : 'HTTP ' + b.status}`, reco: 'Corriger ou retirer le lien.', target: b.url })); pg.linksChecked = lk.checked; }
      pages.push(pg);
      pg.facts.internal.forEach(x => { if (!seen.has(x) && !skip.test(x) && inScope(x) && seen.size < 600) { seen.add(x); queue.push(x); } });
    } catch (e) { pages.push({ url: u, title: '', results: [], error: e.message, notes: [] }); }
  }
  const by = {};
  const add1 = (r, url) => { const b = by[r.id + (r.id === 'brokenlink' ? '' : '')] = by[r.id] || { ...r, pages: [] }; if (exploGravRank(r.grav) < exploGravRank(b.grav)) b.grav = r.grav; b.pages.push({ url, constat: r.constat }); if (!b.loc && r.loc) b.loc = r.loc; };
  pages.forEach(pg => pg.results.filter(r => r.statut === 'ko').forEach(r => add1(r, pg.url)));
  site.filter(r => r.statut === 'ko').forEach(r => add1(r, s0.origin + '/'));
  const okIds = new Set(); [...pages.flatMap(p => p.results), ...site].forEach(r => { if (r.statut === 'ok' && !by[r.id]) okIds.add(r.id); });
  const okRows = [...pages.flatMap(p => p.results), ...site].filter(r => r.statut === 'ok' && !by[r.id]).filter((r, i, a) => a.findIndex(x => x.id === r.id) === i);
  return { start: first, scope, pages, findings: Object.values(by), okRows, clickLog, truncated: queue.length > 0, at: new Date().toISOString() };
}


// ───────────── Parcours guidé : clics sur des liens et boutons selon la demande ─────────────
const EXPLO_RISK = /\b(pay(er|ez|ment)?|paiement|commander|valider (la |ma )?commande|confirmer (la |ma )?commande|acheter maintenant|supprimer|effacer|r[ée]silier|se d[ée]sabonner|d[ée]sinscri|fermer (le |mon )?compte|delete|remove account)\b/i;

/** Dans la page : trouve l'élément cliquable dont le nom visible correspond au texte demandé, puis clique (sauf action sensible). */
function exploClickInPage(want, allowForms, riskSrc, opt) {
  opt = opt || {};
  const norm = (x) => String(x || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
  const w = norm(want); if (!w) return { ok: false, reason: 'texte vide' };
  const risk = new RegExp(riskSrc, 'i');
  const vis = (el) => { const r = el.getBoundingClientRect(); const st = getComputedStyle(el); return r.width > 0 && r.height > 0 && st.visibility !== 'hidden' && st.display !== 'none' && st.pointerEvents !== 'none'; };
  const names = (el) => [el.innerText, el.getAttribute('aria-label'), el.title, el.value, (el.querySelector('img[alt]') || {}).alt, el.getAttribute('data-testid')].map(norm).filter(Boolean);
  const cands = [...document.querySelectorAll('a[href],button,[role=button],[role=link],[role=tab],[role=menuitem],summary,input[type=button],input[type=submit],[onclick]')].filter(vis);
  let best = null, bestScore = 0;
  cands.forEach(el => {
    if (opt.href !== undefined && opt.href !== '' && ((el.closest('a[href]') || {}).href || '') !== opt.href) return;
    names(el).forEach(n => {
      let sc = 0; if (n === w) sc = 4; else if (opt.exact) sc = 0; else if (n.startsWith(w)) sc = 3; else if (n.includes(w) && n.length < w.length * 3 + 12) sc = 2; else if (n.includes(w)) sc = 1;
      if (sc && (sc > bestScore || (sc === bestScore && best && n.length < best.n.length))) { best = { el, n }; bestScore = sc; }
    });
  });
  if (!best) return { ok: false, reason: 'aucun lien ni bouton visible ne porte ce nom' };
  const el = best.el; const shown = (el.innerText || el.getAttribute('aria-label') || el.title || el.value || '').replace(/\s+/g, ' ').trim().slice(0, 80);
  if (risk.test(shown) || risk.test(best.n)) return { ok: false, blocked: true, name: shown, reason: 'action sensible (paiement, commande, suppression…) : non cliquée par sécurité' };
  const isSubmit = (el.tagName === 'BUTTON' && !!el.form && el.type === 'submit') || (el.tagName === 'INPUT' && el.type === 'submit');
  if (isSubmit && !allowForms) return { ok: false, blocked: true, name: shown, reason: 'bouton d’envoi de formulaire : non cliqué (option « autoriser les validations de formulaire » décochée)' };
  const before = { url: location.href, sig: document.body.innerText.length + ':' + document.getElementsByTagName('*').length + ':' + document.querySelectorAll('dialog[open],[role=dialog],[aria-modal=true]').length };
  window.__qaExplErr = []; addEventListener('error', (e) => window.__qaExplErr.push(String(e.message || e).slice(0, 160))); addEventListener('unhandledrejection', (e) => window.__qaExplErr.push('promesse rejetée : ' + String((e.reason && e.reason.message) || e.reason).slice(0, 140)));
  window.__qaExplBefore = before;
  el.scrollIntoView({ block: 'center' });
  const a = el.closest('a[href]'); if (a && a.target === '_blank') a.target = '_self';
  const href = a ? a.href : '';
  try { el.style.outline = '3px solid #7c3aed'; el.style.outlineOffset = '2px'; el.style.fontWeight = '700'; } catch (_) { /* repère visuel facultatif */ }
  el.click();
  return { ok: true, name: shown, tag: el.tagName.toLowerCase(), href };
}
/** Après le clic : adresse, effet visible, erreurs JavaScript, code HTTP de la page. */
function exploAfterClick() {
  const b = window.__qaExplBefore; const nav = (performance.getEntriesByType('navigation')[0] || {});
  const sig = document.body ? document.body.innerText.length + ':' + document.getElementsByTagName('*').length + ':' + document.querySelectorAll('dialog[open],[role=dialog],[aria-modal=true]').length : '';
  return { url: location.href, title: document.title, sameDoc: !!b, changed: b ? (b.url !== location.href || b.sig !== sig) : true, errors: window.__qaExplErr || [], status: nav.responseStatus || 0, dialog: !![...document.querySelectorAll('dialog[open],[role=dialog],[role=alertdialog],[aria-modal=true]')].find(d => { const r = d.getBoundingClientRect(); return r.width > 0 && r.height > 0; }),
    dialogNoClose: (() => { const d = [...document.querySelectorAll('dialog[open],[role=dialog],[role=alertdialog],[aria-modal=true]')].find(x => { const r = x.getBoundingClientRect(); return r.width > 0 && r.height > 0; }); if (!d) return false; return !d.querySelector('[aria-label*=ferm i],[aria-label*=close i],[title*=ferm i],[title*=close i],[class*=close i],[data-dismiss],[data-bs-dismiss]') && ![...d.querySelectorAll('button,[role=button],a')].some(b => /^(×|✕|x|fermer|close|annuler|non merci|plus tard|refuser|ok)$/i.test((b.innerText || b.getAttribute('aria-label') || '').trim())); })() };
}

/** Étapes depuis la demande : une par ligne (« clique sur "Panier" », « retour », « défiler »), sinon libellé brut. */
function exploParseGuide(text) {
  const clean = (x) => x.replace(/^[\s"'«»“”‘’]+|[\s"'«»“”‘’.;]+$/g, '').trim();
  return String(text || '').split(/\n+|;/).map(l => l.trim()).filter(Boolean).slice(0, 15).map(raw => {
    const l = raw.replace(/^\s*(\d+[.)]|[-•*])\s*/, '').replace(/^(puis|ensuite|et)\s+/i, '');
    if (/^(retour|reviens?|revenir|page pr[ée]c[ée]dente|back)\b/i.test(l)) return { do: 'back', text: '', raw };
    if (/^(d[ée]file[rz]?|scroll|descend(?:s|re)?)/i.test(l)) return { do: 'scroll', text: '', raw };
    const q = l.match(/["«“]([^"»”]+)["»”]/);
    const m = l.match(/^(?:clique[rz]?|clic|ouvre[rz]?|ouvrir|va(?:s)?|aller|appuie[rz]?|presse[rz]?|s[ée]lectionne[rz]?|choisi[rs]?(?:sez)?|d[ée]plie[rz]?|teste[rz]?)(?:\s+(?:sur|vers|dans|le|la|les|l['’]|au|aux|un|une))*\s+(.+)$/i);
    return { do: 'click', text: clean(q ? q[1] : (m ? m[1].replace(/^(le |la |les |l['’]|lien |bouton |onglet |menu |rubrique |page )+/i, '') : l)), raw };
  }).filter(s => s.do !== 'click' || s.text);
}
async function exploPlanAI(text) {
  if (typeof callLLM !== 'function') throw new Error('IA indisponible');
  const sys = 'Tu transformes une demande de test exploratoire en étapes de navigation. Réponds UNIQUEMENT par un JSON {"steps":[{"do":"click|back|scroll","text":"libellé visible exact du lien ou du bouton"}]}. 15 étapes au plus. Seulement des clics sur des liens et boutons, un retour arrière ou un défilement. Aucune saisie, aucun paiement.';
  const raw = await callLLM(sys, [{ role: 'user', content: text }], { maxTokens: 700 });
  const j = (typeof parseJSON === 'function' ? parseJSON(raw) : JSON.parse(String(raw).replace(/^[^{]*|[^}]*$/g, '')));
  return (j.steps || []).filter(x => x && ['click', 'back', 'scroll'].includes(x.do)).slice(0, 15).map(x => ({ do: x.do, text: String(x.text || ''), raw: x.do + ' ' + (x.text || '') }));
}

/** Exécute le parcours sur l'onglet actif : un contrôle complet de la page après chaque étape. */
async function exploRunGuided(tab, steps, cfg, allowForms, onLog = () => {}) {
  const rows = []; const log = []; const notes = []; let cur = tab.url;
  const riskSrc = EXPLO_RISK.source;
  const settle = () => exploSettle(tab.id);
  const first = await exploReadTab(tab.id, cfg); notes.push(...first.notes);
  first.results.forEach(r => rows.push({ ...r, step: 0, stepLabel: 'Page de départ', pages: r.statut === 'ko' ? [{ url: first.url, constat: r.constat }] : undefined, path: '' }));
  const trail = [`Ouvrir ${first.url}`];
  for (let i = 0; i < steps.length; i++) {
    const st = steps[i]; const n = i + 1; const from = cur; onLog(`▶ étape ${n}/${steps.length} : ${st.do} ${st.text}`);
    const ent = { n, action: st.do === 'click' ? `clic « ${st.text} »` : st.do === 'back' ? 'retour arrière' : 'défilement', result: '', url: cur };
    const bad = (id, label, grav, constat, reco) => rows.push({ id: `s${n}-${id}`, group: 'Parcours (clics)', replay: st.do === 'click' ? { url: from, text: st.text } : undefined, label: `Étape ${n} · ${label}`, grav, refs: [{ n: 'iso25010', ref: 'ISO 25010 — fiabilité' }, { n: 'nielsen', ref: 'H1 / H9 — état du système et erreurs' }], statut: 'ko', constat, reco, step: n, pages: [{ url: cur, constat }], path: trail.join('\n') });
    try {
      if (st.do === 'back') { await chrome.tabs.goBack(tab.id); await settle(); }
      else if (st.do === 'scroll') { await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: () => window.scrollBy(0, Math.round(innerHeight * 0.9)) }); await sleep(600); }
      else {
        const [c] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, world: 'MAIN', func: exploClickInPage, args: [st.text, allowForms, riskSrc] });
        const r = (c && c.result) || { ok: false, reason: 'page non accessible' };
        if (!r.ok) {
          ent.result = r.blocked ? `⛔ ${r.reason}` : `❌ ${r.reason}`;
          if (r.blocked) rows.push({ id: `s${n}-blocked`, group: 'Parcours (clics)', label: `Étape ${n} · Action non exécutée`, grav: 'Info', refs: [{ n: 'web', ref: 'Garde-fou de l’agent' }], statut: 'ko', constat: `« ${r.name || st.text} » : ${r.reason}`, reco: 'À vérifier à la main si nécessaire.', step: n, pages: [{ url: cur, constat: r.reason }], path: trail.join('\n') });
          else bad('notfound', `« ${st.text} » introuvable`, 'Majeure', `Aucun lien ni bouton visible nommé « ${st.text} » sur ${cur}.`, 'Vérifier le libellé demandé, ou que l’élément s’affiche bien (menu fermé, contenu non chargé, élément masqué).');
          log.push(ent); continue;
        }
        trail.push(`Cliquer sur « ${r.name || st.text} »`); await settle();
      }
      const [a] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, world: 'MAIN', func: exploAfterClick }).catch(() => [null]);
      const info = (a && a.result) || null; const t = await chrome.tabs.get(tab.id); cur = t.url || cur; ent.url = cur;
      if (st.do === 'click' && info) {
        if (info.sameDoc && !info.changed) bad('noeffect', `« ${st.text} » sans effet visible`, 'Mineure', `Le clic sur « ${st.text} » n’a changé ni l’adresse ni le contenu de la page.`, 'Vérifier que l’élément déclenche bien une action (lien mort, bouton inactif, chargement bloqué).');
        if (info.status >= 400) bad('http', `Page en erreur HTTP ${info.status}`, 'Majeure', `Après « ${st.text} », la page ${cur} répond HTTP ${info.status}.`, 'Corriger la destination du lien ou l’erreur serveur.');
        (info.errors || []).slice(0, 3).forEach((e, k) => bad('js' + k, 'Erreur JavaScript après le clic', 'Majeure', e, 'Corriger l’erreur dans la console du navigateur.'));
      }
      ent.result = ent.result || (st.do === 'click' ? `✅ cliqué → ${cur.slice(0, 90)}` : '✅ fait');
      if (st.do !== 'scroll') {
        const pg = await exploReadTab(tab.id, cfg); notes.push(...pg.notes);
        pg.results.filter(r => r.statut === 'ko').forEach(r => rows.push({ ...r, id: `s${n}-${r.id}`, label: `Étape ${n} · ${r.label}`, step: n, pages: [{ url: pg.url, constat: r.constat }], path: trail.join('\n') }));
      }
    } catch (e) { ent.result = '❌ ' + e.message; bad('err', 'Étape non exécutée', 'Majeure', e.message, 'Réessayer ; vérifier que la page autorise l’extension.'); }
    log.push(ent);
  }
  // contrôles conformes : une ligne par contrôle de la page de départ
  const okRows = rows.filter(r => r.statut === 'ok' && !rows.some(k => k.statut === 'ko' && k.id.endsWith('-' + r.id)));
  return { rows: [...rows.filter(r => r.statut === 'ko'), ...okRows.filter((r, i, a) => a.findIndex(x => x.id === r.id) === i)], log, notes: [...new Set(notes)], start: first.url, end: cur };
}
function exploStepsHtml(log) {
  return `<details open style="margin:6px 0"><summary class="meta" style="cursor:pointer"><b>🧭 Parcours exécuté (${log.length} étape${log.length > 1 ? 's' : ''})</b></summary><div class="tblwrap"><table class="ihm" style="font-size:12px;width:100%"><thead><tr><th>#</th><th>Action</th><th>Résultat</th></tr></thead><tbody>${log.map(e => `<tr><td>${e.n}</td><td>${esc(e.action)}${e.url ? `<div class="meta">${esc(e.url)}</div>` : ''}</td><td>${esc(e.result)}</td></tr>`).join('')}</tbody></table></div></details>`;
}

// ───────────── Cliquer sur tout ce qui est cliquable ─────────────
/** Dans la page : liste les liens et boutons à cliquer (même domaine, visibles, sans action sensible). */
function exploListClickables(avoidOverlay, riskSrc, allowForms) {
  const norm = (x) => String(x || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
  const risk = new RegExp(riskSrc, 'i');
  const vis = (el) => { const r = el.getBoundingClientRect(); const st = getComputedStyle(el); return r.width > 0 && r.height > 0 && st.visibility !== 'hidden' && st.display !== 'none' && st.pointerEvents !== 'none'; };
  const OV = 'dialog,[role=dialog],[role=alertdialog],[aria-modal=true],[class*=cookie i],[class*=consent i],[id*=cookie i],[id*=consent i],[class*=gdpr i],[id*=onetrust],[id*=didomi],[id*=tarteaucitron],[class*=modal i],[class*=popup i],[class*=overlay i]';
  const skipped = { risky: 0, external: 0, forms: 0, overlay: 0, unnamed: 0 }; const seen = new Set(); const items = [];
  document.querySelectorAll('a[href],button,[role=button],[role=link],[role=tab],[role=menuitem],summary,input[type=button],input[type=submit]').forEach(el => {
    if (!vis(el)) return;
    const name = (el.innerText || el.getAttribute('aria-label') || el.title || el.value || (el.querySelector('img[alt]') || {}).alt || '').replace(/\s+/g, ' ').trim().slice(0, 80);
    if (!name) { skipped.unnamed++; return; }
    const a = el.closest('a[href]'); const href = a ? a.href : '';
    if (a) { let u; try { u = new URL(href); } catch (_) { return; } if (!/^https?:$/.test(u.protocol)) return; if (u.origin !== location.origin) { skipped.external++; return; } if (a.hasAttribute('download')) return; }
    if (risk.test(name)) { skipped.risky++; return; }
    const isSubmit = (el.tagName === 'BUTTON' && !!el.form && el.type === 'submit') || (el.tagName === 'INPUT' && el.type === 'submit');
    if (isSubmit && !allowForms) { skipped.forms++; return; }
    if (avoidOverlay && el.closest(OV)) { skipped.overlay++; return; }
    const key = norm(name) + '|' + href; if (seen.has(key)) return; seen.add(key);
    items.push({ name, href, kind: a ? 'lien' : 'bouton' });
  });
  return { items, skipped };
}
/** Dans la page : ferme les pop-ups visibles (jamais « Accepter » : le choix de consentement reste à l'humain). */
function exploDismissPopups() {
  const norm = (x) => String(x || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
  const vis = (el) => { const r = el.getBoundingClientRect(); const st = getComputedStyle(el); return r.width > 0 && r.height > 0 && st.visibility !== 'hidden' && st.display !== 'none'; };
  const OV = 'dialog[open],[role=dialog],[role=alertdialog],[aria-modal=true],[class*=cookie i],[class*=consent i],[id*=cookie i],[id*=consent i],[class*=gdpr i],[id*=onetrust],[id*=didomi],[id*=tarteaucitron],[class*=modal i],[class*=popup i],[class*=overlay i]';
  const cont = [...document.querySelectorAll(OV)].filter(el => el !== document.body && el !== document.documentElement && vis(el) && (/^(fixed|absolute|sticky)$/.test(getComputedStyle(el).position) || el.matches('dialog,[role=dialog],[role=alertdialog],[aria-modal=true]')));
  let n = 0;
  cont.forEach(c => {
    const btns = [...c.querySelectorAll('button,a,[role=button],input[type=button]')].filter(vis);
    const nm = (b) => norm(b.innerText || b.getAttribute('aria-label') || b.title || b.value || '');
    const lbl = (b) => norm(b.getAttribute('aria-label') || b.title || '');
    const pick = btns.find(b => /(tout refuser|continuer sans accepter|refuser|reject|decline|non merci|no thanks|pas maintenant|plus tard|not now|ignorer|dismiss)/.test(nm(b)))
      || btns.find(b => /^(x|×|✕|✖|fermer|close|j'ai compris|compris)$/.test(nm(b)) || /fermer|close|dismiss/.test(lbl(b)));
    if (pick) { try { pick.click(); n++; } catch (_) { /* ignoré */ } }
  });
  if (!n && cont.length) document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', keyCode: 27, bubbles: true }));
  return n;
}
/** Clique un à un sur les liens et boutons de l'onglet (retour à la page de départ après chaque navigation). */
async function exploClickAll(tab, cfg, o, onLog = () => {}, tag = 'c') {
  const rows = [], log = [], notes = []; const riskSrc = EXPLO_RISK.source; const startUrl = tab.url;
  const maxPage = o.max || 30, depthMax = Math.max(1, Math.min(3, o.depth || 1)), totalMax = o.total || 80;
  const run = async (func, args, main) => { const [r] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func, args: args || [], ...(main ? { world: 'MAIN' } : {}) }); return r && r.result; };
  const dismiss = async () => { try { return (await run(exploDismissPopups)) || 0; } catch (_) { return 0; } };
  const goTo = async (u) => { const cur = (await chrome.tabs.get(tab.id)).url; if (cur !== u) { await chrome.tabs.update(tab.id, { url: u }); await exploSettle(tab.id); } if (o.popup === 'close') await dismiss(); };
  let backChecks = 0; const queue = [{ url: startUrl, depth: 1, trail: [`Ouvrir ${startUrl}`] }]; const seenPages = new Set([startUrl]); let k = 0; let capped = false; const seenDest = new Set([startUrl]);
  while (queue.length) {
    const pg = queue.shift();
    if (k >= totalMax) { capped = true; break; }
    try { await goTo(pg.url); } catch (e) { notes.push(`🖱 ${pg.url} : ${e.message}`); continue; }
    const lst = (await run(exploListClickables, [o.popup === 'avoid', riskSrc, !!o.forms]).catch(() => null)) || { items: [], skipped: {} };
    const items = lst.items.slice(0, maxPage); const sk = lst.skipped || {};
    notes.push(`🖱 Niveau ${pg.depth} · ${pg.url} : ${lst.items.length} cliquable(s)${lst.items.length > items.length ? `, ${items.length} cliqué(s)` : ''} ; ignorés : ${sk.external || 0} externe(s), ${sk.risky || 0} sensible(s), ${sk.forms || 0} formulaire(s), ${sk.overlay || 0} pop-up.`);
    for (const it of items) {
      if (k >= totalMax) { capped = true; break; }
      k++; onLog(`🖱 niveau ${pg.depth} · ${k} : ${it.name}`);
      const ent = { n: k, depth: pg.depth, action: `niveau ${pg.depth} · clic ${it.kind} « ${it.name} »`, result: '', url: pg.url };
      try {
        await goTo(pg.url);
        const r = await run(exploClickInPage, [it.name, !!o.forms, riskSrc, { href: it.href || '', exact: true }], true);
        if (!r || !r.ok) { ent.result = '⏭ ' + ((r && r.reason) || 'introuvable'); log.push(ent); continue; }
        await exploSettle(tab.id, 8000);
        const info = await run(exploAfterClick, [], true).catch(() => null);
        const dest = (await chrome.tabs.get(tab.id)).url || pg.url;
        ent.result = `✅ → ${dest.slice(0, 90)}`;
        const path = [...pg.trail, `Cliquer sur le ${it.kind} « ${it.name} »`].join('\n');
        const base = { group: 'Parcours (clics)', depth: pg.depth, replay: { url: pg.url, text: it.name, href: it.href || '' }, step: k, path };
        const bad = (id, label, grav, constat, reco) => rows.push({ ...base, id: `${tag}${k}-${id}`, label: `🖱 N${pg.depth} « ${it.name} » · ${label}`, grav, refs: [{ n: 'iso25010', ref: 'ISO 25010 — fiabilité' }, { n: 'nielsen', ref: 'H1 / H9 — état du système et erreurs' }], statut: 'ko', constat, reco, pages: [{ url: dest, constat }], loc: { n: 1, items: [{ sel: '', txt: `${it.kind || 'élément'} « ${it.name} » (page ${pg.url})` }] } });
        if (info) {
          if (info.sameDoc && !info.changed && !info.dialog) bad('noeffect', 'sans effet visible', 'Mineure', `Le clic sur le ${it.kind} « ${it.name} » n’a changé ni l’adresse ni le contenu de ${pg.url}.`, 'Vérifier que l’élément déclenche bien une action (lien mort, bouton inactif).');
          if (info.status >= 400) bad('http', `page en erreur HTTP ${info.status}`, 'Majeure', `Le ${it.kind} « ${it.name} » mène à ${dest} qui répond HTTP ${info.status}.`, 'Corriger la destination ou l’erreur serveur.');
          (info.errors || []).slice(0, 2).forEach((e, j) => bad('js' + j, 'erreur JavaScript', 'Majeure', e, 'Corriger l’erreur dans la console du navigateur.'));
          if (info.dialog && info.dialogNoClose && cfg.norms.some((n) => ['usab', 'nielsen'].includes(n))) bad('noclose', 'pop-up sans moyen de fermer', 'Majeure', `Le clic sur le ${it.kind} « ${it.name} » ouvre une fenêtre modale sans bouton Fermer, croix ni action de sortie visible.`, 'Ajouter un bouton Fermer (et la touche Échap) à la fenêtre.');
          if (info.dialog) { ent.result += ' · pop-up ouvert'; if (o.popup === 'close') { const n = await dismiss(); ent.result += n ? ' puis fermé' : ' (non fermé : Échap envoyé)'; } }
        }
        if (dest !== pg.url && /^https?:/.test(dest) && backChecks < 5 && cfg.norms.some((n) => ['usab', 'nielsen'].includes(n))) {
          try { backChecks++; await chrome.tabs.goBack(tab.id); await exploSettle(tab.id, 6000); const back = (await chrome.tabs.get(tab.id)).url || '';
            if (back !== pg.url) { bad('back', 'bouton Retour inefficace', 'Majeure', `Après le clic sur « ${it.name} », le bouton Retour du navigateur ramène à ${back.slice(0, 90)} au lieu de ${pg.url.slice(0, 90)}.`, 'Vérifier les redirections et les manipulations d’historique (pushState / replace) qui piègent le retour.'); } else { await chrome.tabs.goForward(tab.id); await exploSettle(tab.id, 6000); } }
          catch (_) { /* pas d'historique : contrôle ignoré */ }
        }
        let newPage = false;
        if (dest !== pg.url && !seenDest.has(dest) && /^https?:/.test(dest)) {
          seenDest.add(dest); newPage = (info ? info.status < 400 : true) && new URL(dest).origin === new URL(startUrl).origin;
          if (o.deep) { const px = await exploReadTab(tab.id, { ...cfg, axe: false, cyber: false, legal: false }); px.results.filter(x => x.statut === 'ko').forEach(x => rows.push({ ...x, bid: x.id, id: `${tag}${k}-${x.id}`, label: `🖱 N${pg.depth} « ${it.name} » → ${x.label}`, group: 'Parcours (clics)', depth: pg.depth, pages: [{ url: px.url, constat: x.constat }], path })); }
        }
        if (newPage && pg.depth < depthMax && !seenPages.has(dest)) { seenPages.add(dest); queue.push({ url: dest, depth: pg.depth + 1, trail: [...pg.trail, `Cliquer sur le ${it.kind} « ${it.name} »`] }); }
      } catch (e) { ent.result = '❌ ' + e.message; }
      log.push(ent);
    }
  }
  if (capped) notes.push(`🖱 Limite de ${totalMax} clics au total atteinte : exploration partielle.`);
  try { await goTo(startUrl); } catch (_) { /* ignoré */ }
  return { rows, log, notes, pagesSeen: [...seenPages], clicks: k };
}

// ───────────── Normes : ce que la norme demande, pour comprendre l'écart ─────────────
const EXPLO_WHY = {
  title: 'Chaque page doit avoir un titre unique et explicite : il s’affiche dans l’onglet, les favoris et les résultats de recherche, et un lecteur d’écran l’annonce en premier (WCAG 2.4.2).',
  lang: 'La langue de la page doit être déclarée pour que les lecteurs d’écran prononcent correctement le texte et que le navigateur propose la bonne traduction (WCAG 3.1.1).',
  h1: 'Une page a un seul titre principal (h1) qui nomme son contenu : il structure la page pour les lecteurs d’écran et le référencement.',
  headings: 'Les niveaux de titres se suivent sans saut (h1, h2, h3) pour que le plan de page reste compréhensible (WCAG 1.3.1).',
  metadesc: 'La meta description est le texte affiché sous le lien dans les moteurs de recherche ; absente, le moteur en choisit une au hasard.',
  canonical: 'L’adresse canonique indique quelle version d’une page est la référence et évite les contenus dupliqués.',
  noindex: 'Une page publique en noindex disparaît des moteurs de recherche : à vérifier que c’est voulu.',
  viewport: 'Sans balise viewport, un mobile affiche la page en version bureau réduite : illisible sans zoom (adaptabilité, ISO 25010).',
  zoom: 'L’utilisateur doit pouvoir agrandir le texte jusqu’à 200 % sans perte de contenu : bloquer le zoom exclut les personnes malvoyantes (WCAG 1.4.4).',
  overflow: 'Le contenu doit tenir à 320 px de large sans défilement horizontal (WCAG 1.4.10, reflow).',
  imgbroken: 'Une image qui ne s’affiche pas dégrade la confiance et l’usage : la fiabilité du produit est en cause (ISO 25010).',
  imgalt: 'Toute image porteuse d’information a une alternative textuelle ; une image décorative a alt="" (WCAG 1.1.1).',
  badtext: 'Un texte comme « undefined », « NaN » ou « {{nom}} » montre une donnée non résolue : défaut de fiabilité visible par l’utilisateur.',
  emptypage: 'Une page quasi vide indique un contenu qui n’a pas chargé (erreur JavaScript, appel API en échec).',
  errorpage: 'Une page d’erreur affichée à la place du contenu attendu est un défaut de fiabilité ; Nielsen H9 demande des erreurs évitées ou bien expliquées.',
  fieldlabel: 'Chaque champ a une étiquette visible liée au champ : le placeholder disparaît à la saisie et n’est pas annoncé de façon fiable (WCAG 1.3.1, 3.3.2).',
  fieldtype: 'Un type adapté (email, tel) affiche le bon clavier mobile et valide la saisie : prévention des erreurs (Nielsen H5).',
  btnname: 'Un bouton doit avoir un nom accessible (texte ou aria-label) pour être compris et activé au lecteur d’écran ou à la voix (WCAG 4.1.2).',
  linkname: 'Un lien doit avoir un nom accessible : un lien-icône sans texte est annoncé « lien » sans destination (WCAG 2.4.4).',
  linkgeneric: 'Le libellé d’un lien doit décrire sa destination : « cliquez ici » ne dit rien hors contexte (WCAG 2.4.4).',
  emptyhref: 'Un lien href="#" ou javascript: n’a pas de destination : utiliser un bouton pour une action, un vrai lien pour une navigation (WCAG 4.1.2).',
  dupids: 'Les identifiants doivent être uniques : étiquettes, aria-* et ancres s’appuient dessus (WCAG 4.1.1).',
  landmarks: 'Les repères de page (main, nav) permettent aux utilisateurs de lecteur d’écran de sauter directement au contenu (WCAG 1.3.1, 2.4.1).',
  skiplink: 'Un lien d’évitement permet de passer le menu au clavier et d’atteindre le contenu (WCAG 2.4.1, RGAA 12.7).',
  targets: 'Les zones cliquables font au moins 24 × 24 px pour être activées sans erreur au doigt ou à la souris (WCAG 2.5.8).',
  blank: 'Un lien externe en nouvel onglet sans rel="noopener" laisse la page ouverte contrôler l’onglet d’origine.',
  mixed: 'Charger une ressource en http sur une page https expose l’utilisateur (contenu mixte) et déclenche des alertes du navigateur.',
  price: 'En français, le prix s’écrit 12,50 € (virgule décimale) : cohérence avec les conventions de l’utilisateur (Nielsen H4).',
  search: 'Sur un site riche en produits, une recherche visible accélère la tâche de l’utilisateur (Nielsen H7).',
  lcp: 'Core Web Vitals : le plus grand élément visible doit s’afficher en 2,5 s au plus ; au-delà de 4 s la note est mauvaise.',
  cls: 'Core Web Vitals : la mise en page ne doit pas sauter pendant le chargement ; le cumul doit rester sous 0,1.',
  ttfb: 'Le serveur doit répondre en moins de 800 ms pour ne pas retarder tout le reste de l’affichage.',
  weight: 'Un budget de performance limite le poids et le nombre de requêtes pour que la page reste rapide sur mobile.',
  dom: 'Un DOM de plus de 1 500 à 3 000 éléments ralentit le rendu et la mémoire, surtout sur mobile.',
  robots: 'Le fichier robots.txt indique aux moteurs de recherche ce qu’ils peuvent parcourir et où se trouve le sitemap.',
  sitemap: 'Le sitemap liste les pages à indexer ; il aide les moteurs à découvrir tout le site.',
  soft404: 'Une adresse inexistante doit renvoyer le code 404 : sinon les moteurs l’indexent et l’utilisateur ne sait pas qu’il s’est trompé (Nielsen H9).',
  brokenlink: 'Un lien interne ne doit pas mener à une erreur : fiabilité (ISO 25010) et référencement (liens cassés).',
  noeffect: 'Un élément cliquable doit produire un effet visible : sinon l’utilisateur croit que le site est cassé (Nielsen H1, visibilité de l’état du système).',
  http: 'Un lien doit mener à une page disponible : un code HTTP 400 ou plus signale une destination en erreur (ISO 25010, fiabilité).',
  notfound: 'L’élément demandé n’a pas été trouvé : soit le libellé est différent, soit l’élément n’est pas affiché (menu fermé, contenu non chargé).',
  blocked: 'Garde-fou de l’agent : les actions de paiement, de commande ou de suppression ne sont jamais déclenchées automatiquement.'
};
const exploBid = (r) => r.bid || String(r.id).replace(/^(?:s|c|p\d+c)\d+-/, '');
function exploWhy(r) {
  const b = exploBid(r);
  if (EXPLO_WHY[b]) return EXPLO_WHY[b];
  if (/^js\d*$/.test(b)) return 'Une erreur JavaScript non gérée casse une fonction de la page : défaut de fiabilité (ISO 25010) que l’utilisateur subit sans message.';
  if (b.startsWith('axe-')) return 'Règle d’accessibilité axe-core rattachée aux critères WCAG 2.2 / RGAA : sans cela, une personne utilisant un lecteur d’écran, le clavier ou ayant une vision réduite ne peut pas utiliser correctement l’élément.';
  if (b.startsWith('cy-')) return 'Contrôle de sécurité passif rattaché à OWASP, ANSSI ou CNIL : un en-tête ou un réglage manquant laisse une surface d’attaque ouverte côté navigateur.';
  if (b.startsWith('legal-')) return 'Un site e-commerce français doit donner accès aux mentions légales, CGV, politique de confidentialité, cookies et médiateur (LCEN, Code de la consommation, RGPD).';
  return 'Écart par rapport à la norme citée : voir la référence.';
}

/** Rejoue l'écart pour le confirmer : relit la page (ou rejoue le clic) puis dit si l'écart est reproduit. */
async function exploRetest(r, cfg) {
  const bid = exploBid(r); const url = (r.pages && r.pages[0] && r.pages[0].url) || '';
  try {
    if (r.replay) {
      const w = await chrome.windows.create({ url: r.replay.url, focused: false, type: 'normal', width: 1280, height: 900 }); const tabId = w.tabs[0].id;
      try {
        await exploSettle(tabId, 15000); await sleep(800);
        const [c] = await chrome.scripting.executeScript({ target: { tabId }, world: 'MAIN', func: exploClickInPage, args: [r.replay.text, !!cfg.forms, EXPLO_RISK.source, r.replay.href ? { href: r.replay.href, exact: true } : {}] });
        const cr = c && c.result;
        if (!cr || !cr.ok) return { state: bid === 'notfound' ? 'confirmed' : 'notrepro', note: bid === 'notfound' ? '' : 'élément introuvable lors du retest' };
        await exploSettle(tabId, 8000);
        const [a] = await chrome.scripting.executeScript({ target: { tabId }, world: 'MAIN', func: exploAfterClick }); const i = (a && a.result) || {};
        const ko = bid === 'notfound' ? false : bid === 'noeffect' ? (i.sameDoc && !i.changed && !i.dialog) : bid === 'http' ? i.status >= 400 : /^js/.test(bid) ? (i.errors || []).length > 0 : false;
        return { state: ko ? 'confirmed' : 'notrepro' };
      } finally { try { await chrome.windows.remove(w.id); } catch (_) { /* fermée */ } }
    }
    if (bid === 'brokenlink' || bid === 'http') { const u = r.target || url; const lk = await exploCheckLinks([u], 1); return { state: lk.bad.length ? 'confirmed' : 'notrepro', note: lk.bad.length ? `HTTP ${lk.bad[0].status}` : '' }; }
    if (['robots', 'sitemap', 'soft404'].includes(bid)) { const o = new URL(url || r.pageUrl || '').origin; const res = await exploSiteChecks(o); const x = res.find(z => z.id === bid); return { state: x && x.statut === 'ko' ? 'confirmed' : 'notrepro' }; }
    if (bid === 'blocked' || !url) return { state: 'error', note: 'rien à rejouer pour ce constat' };
    const c2 = { ...cfg, norms: ['iso25010', 'nielsen', 'wcag', 'web', 'perf'], axe: bid.startsWith('axe-'), cyber: bid.startsWith('cy-'), legal: bid.startsWith('legal-') };
    const pg = await exploReadUrl(url, c2);
    const hit = pg.results.find(z => z.id === bid);
    return { state: hit && hit.statut === 'ko' ? 'confirmed' : 'notrepro', note: hit && hit.statut === 'ko' ? '' : 'page relue dans une fenêtre neuve (sans l’état de ta session)' };
  } catch (e) { return { state: 'error', note: e.message }; }
}

function exploNormLbl(n) { return EXPLO_NORM_LBL[n] || n; }
const EXPLO_ST = { confirmed: '<b style="color:#b91c1c">✅ Confirmé au retest</b>', notrepro: '<b style="color:#6b7280">⚪ Non reproduit</b>', running: '⏳ Retest en cours…', error: '<b style="color:#b45309">⚠ Retest impossible</b>' };
function exploRefsHtml(r) { return (r.refs || []).map(x => `<b>${esc(exploNormLbl(x.n))}</b> · ${esc(x.ref)}`).join('<br>'); }
/** Tableau des écarts : norme et ce qu'elle demande, écart constaté, statut de confirmation. */
function exploTable(list, o = {}) {
  const sel = o.sel || new Set(); const multi = !!o.multi;
  return `<div class="tblwrap" style="overflow-x:auto"><table class="ihm" style="font-size:12px;width:100%;min-width:900px"><thead><tr>${o.plain ? '' : '<th></th>'}<th>Contrôle</th><th>Gravité</th><th>Norme et ce qu’elle demande</th><th>Écart constaté</th><th>📍 Localisation</th>${o.plain ? '' : '<th>📸 Preuves</th>'}<th>Confirmation</th></tr></thead><tbody>
    ${[...list].sort((a, b) => exploGravRank(a.grav) - exploGravRank(b.grav)).map(r => `<tr>${o.plain ? '' : `<td><input type="checkbox" data-exk="${esc(r.id)}" ${sel.has(r.id) ? 'checked' : ''} style="width:auto"></td>`}<td>${esc(r.label)}</td><td>${esc(r.grav)}</td>
    <td>${exploRefsHtml(r)}<div class="meta">📖 ${esc(exploWhy(r))}</div></td>
    <td>${esc(r.constat)}${r.reco ? `<div class="meta">➜ ${esc(r.reco)}</div>` : ''}${multi && r.pages && r.pages.length > 1 ? `<div class="meta">${r.pages.length} page(s) : ${r.pages.slice(0, 3).map(p => esc(p.url)).join(' ; ')}${r.pages.length > 3 ? '…' : ''}</div>` : ''}</td>
    <td>${typeof exploLocHtml === 'function' ? exploLocHtml(r, { plain: o.plain }) : ''}</td>${o.plain ? '' : `<td>${r.proofBusy ? '⏳ captures…' : (typeof exploProofHtml === 'function' ? exploProofHtml(r) : '')}<div><button type="button" data-pf="${esc(r.id)}">📸 Preuves</button></div></td>`}
    <td>${EXPLO_ST[r.st] || '❔ À confirmer'}${r.stNote ? `<div class="meta">${esc(r.stNote)}</div>` : ''}${r.stAt ? `<div class="meta">${esc(r.stAt)}</div>` : ''}${o.plain || r.st === 'running' ? '' : `<div><button type="button" data-rt="${esc(r.id)}">🔁 Retester</button></div><div><button type="button" data-bh="${esc(r.id)}" title="Télécharger la fiche de ce bug en HTML (localisation, preuves, étapes)">🌐 Bug HTML</button></div><div><button type="button" data-rcf="${esc(r.id)}" title="Ce n’est pas un bug : le contrôle est déclaré conforme (il passe dans les contrôles conformes, hors rapports de bugs)">✅ Conforme, pas un bug</button></div><div><button type="button" data-rdel="${esc(r.id)}" title="Retire ce constat de la liste">🗑 Supprimer le constat</button></div>`}</td></tr>`).join('')}</tbody></table></div>`;
}
function exploGroupKey(r, view) {
  if (view === 'page') return (r.pages && r.pages[0] && r.pages[0].url) || '(site)';
  return r.group || exploNormLbl((r.refs && r.refs[0] && r.refs[0].n) || 'web');
}
/** Pistes de session exploratoire (charte) déduites de ce que la page contient : à explorer à la main, aucun test créé. */
function exploCharters(f) {
  const c = [];
  if (!f) return c;
  if (f.forms || f.fields) c.push('Formulaires : valeurs limites, champs vides, caractères spéciaux, copier-coller, retour arrière, double envoi.');
  if (f.pwd) c.push('Authentification : mauvais mot de passe, champ masqué / affiché, réinitialisation, verrouillage, retour après connexion.');
  if (f.hasPrice) c.push('Prix : cohérence entre liste, fiche, panier et récapitulatif ; arrondis, promotions, unités.');
  if (f.search) c.push('Recherche : mot vide, accents, faute de frappe, pluriel, aucun résultat, tri et filtres.');
  c.push('Navigation : retour arrière du navigateur, actualisation en cours de parcours, ouverture dans un nouvel onglet, liens du pied de page.');
  c.push('Affichage : redimensionner la fenêtre (mobile / tablette / bureau), zoom 200 %, navigation au clavier seul.');
  c.push('Résilience : connexion lente ou coupée, session expirée, JavaScript ou cookies refusés.');
  return c;
}


/** Statistiques de conformité par norme : contrôles conformes et écarts, taux. */
function exploStats(rows, minG) {
  const ko = rows.filter(r => r.statut === 'ko' && exploGravRank(r.grav) <= exploGravRank(minG)); const ok = rows.filter(r => r.statut === 'ok');
  const by = {}; const bump = (r, k) => { const labels = r.group && /Parcours/.test(r.group) ? ['Parcours (clics)'] : [...new Set((r.refs && r.refs.length ? r.refs : [{ n: 'web' }]).map(x => exploNormLbl(x.n)))]; labels.forEach(l => { by[l] = by[l] || { ok: 0, ko: 0 }; by[l][k]++; }); };
  ok.forEach(r => bump(r, 'ok')); ko.forEach(r => bump(r, 'ko'));
  return { ko, ok, by, total: ko.length + ok.length, rate: ko.length + ok.length ? Math.round(ok.length * 100 / (ko.length + ok.length)) : 100, hidden: rows.filter(r => r.statut === 'ko').length - ko.length };
}
function exploSynthHtml(rows, cfg) {
  const st = exploStats(rows, cfg.minGravite);
  return `<div class="meta" style="margin:4px 0"><b>📊 Synthèse d’exécution</b> · ${st.total} contrôle(s) : <b style="color:#15803d">${st.ok.length} conforme(s)</b> · <b style="color:#b91c1c">${st.ko.length} écart(s)</b> · conformité ${st.rate} %${st.hidden ? ` · ${st.hidden} écart(s) sous le seuil de gravité non comptés` : ''}</div>
  <div class="tblwrap"><table class="ihm" style="font-size:12px"><thead><tr><th>Norme / type</th><th>Conformes</th><th>Écarts</th><th>Conformité</th></tr></thead><tbody>${Object.entries(st.by).map(([k, v]) => `<tr><td>${esc(k)}</td><td>${v.ok}</td><td>${v.ko}</td><td>${Math.round(v.ok * 100 / Math.max(1, v.ok + v.ko))} %</td></tr>`).join('')}</tbody></table></div>`;
}
/** Rapport global d'exécution autonome (HTML) : mode all = avec et sans bug, bugs = écarts seuls, ok = conformes seuls. */
function exploReportHtml(title, rows, cfg, ctx, mode) {
  const st = exploStats(rows, cfg.minGravite); const e = (x) => esc(String(x ?? ''));
  const when = new Date().toLocaleString((self.qaLoc ? self.qaLoc() : 'fr-FR')); const log = ctx.log || []; const pages = ctx.pages || [];
  const gr = EXPLO_GRAV.map(g => [g, st.ko.filter(r => r.grav === g).length]);
  const conf = st.ko.filter(r => r.st === 'confirmed').length, nrp = st.ko.filter(r => r.st === 'notrepro').length;
  const rowKo = (r) => `<tr><td>${e(r.label)}</td><td>${e(r.grav)}</td><td>${(r.refs || []).map(x => `<b>${e(exploNormLbl(x.n))}</b> · ${e(x.ref)}`).join('<br>')}<div class="m">📖 ${e(exploWhy(r))}</div></td><td>${e(r.constat)}<div class="m">➜ ${e(r.reco)}</div>${(r.pages || []).slice(0, 3).map(p => `<div class="m"><a href="${e(p.url)}">${e(p.url)}</a></div>`).join('')}</td><td>${typeof exploLocHtml === 'function' ? exploLocHtml(r, { plain: true }) : ''}</td><td>${typeof exploProofHtml === 'function' ? exploProofHtml(r, { plain: true, big: false }).replace(/data-zoom="[^"]*"/g, '').replace(/style="width:110px[^"]*"/g, 'style="width:260px;border:1px solid #ccc"') : ''}</td><td>${r.st === 'confirmed' ? '✅ Confirmé au retest' : r.st === 'notrepro' ? '⚪ Non reproduit' : '❔ À confirmer'}${r.defect ? `<div class="m">Défaut ${e(r.defect)}</div>` : ''}</td></tr>`;
  const sections = [];
  if (mode !== 'ok') sections.push(`<h2>❌ Écarts (avec bug) — ${st.ko.length}</h2>${st.ko.length ? `<table><thead><tr><th>Contrôle</th><th>Gravité</th><th>Norme et ce qu’elle demande</th><th>Écart constaté</th><th>📍 Localisation</th><th>📸 Preuves (avant / après)</th><th>Confirmation</th></tr></thead><tbody>${[...st.ko].sort((a, b) => exploGravRank(a.grav) - exploGravRank(b.grav)).map(rowKo).join('')}</tbody></table>` : '<p>Aucun écart.</p>'}`);
  if (mode !== 'bugs') sections.push(`<h2>✅ Contrôles conformes (sans bug) — ${st.ok.length}</h2>${st.ok.length ? `<table><thead><tr><th>Contrôle</th><th>Normes</th></tr></thead><tbody>${st.ok.map(r => `<tr><td>${e(r.label)}</td><td>${(r.refs || []).map(x => e(exploNormLbl(x.n) + ' · ' + x.ref)).join('<br>')}</td></tr>`).join('')}</tbody></table>` : '<p>Aucun.</p>'}`);
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Rapport exploratoire</title><style>body{font:14px/1.5 system-ui,sans-serif;margin:24px;max-width:1100px;color:#111}h1{font-size:22px}h2{font-size:17px;margin-top:26px;border-bottom:1px solid #ddd;padding-bottom:4px}table{border-collapse:collapse;width:100%;margin:8px 0;font-size:13px}th,td{border:1px solid #ddd;padding:6px 8px;text-align:left;vertical-align:top}th{background:#f3f4f6}.m{color:#555;font-size:12px;margin-top:2px}.k{display:inline-block;margin:4px 10px 4px 0;padding:8px 14px;border-radius:8px;background:#f3f4f6}.k b{font-size:20px;display:block}.ko{color:#b91c1c}.ok{color:#15803d}</style></head><body>
<h1>🔭 Rapport global d’exécution — exploration</h1><p>${e(title.replace(/<[^>]+>/g, ''))}<br>Généré le ${e(when)} · Normes : ${cfg.norms.map(n => e(exploNormLbl(n))).join(', ')}${cfg.axe ? ', axe-core' : ''}${cfg.cyber ? ', cyber' : ''}${cfg.legal ? ', pied de page' : ''} · Gravité minimale : ${e(cfg.minGravite)}</p>
<div><span class="k"><b>${st.total}</b>contrôles</span><span class="k ok"><b>${st.ok.length}</b>conformes</span><span class="k ko"><b>${st.ko.length}</b>écarts</span><span class="k"><b>${st.rate} %</b>conformité</span><span class="k"><b>${pages.length || 1}</b>page(s)</span><span class="k"><b>${log.length}</b>clic(s)</span></div>
<p>Écarts par gravité : ${gr.map(([g, n]) => `${e(g)} ${n}`).join(' · ')} · Confirmés au retest : ${conf} · Non reproduits : ${nrp} · Non retestés : ${st.ko.length - conf - nrp}${st.hidden ? ` · ${st.hidden} écart(s) sous le seuil non comptés` : ''}</p>
${sections.join('')}
${pages.length ? '' : ''}<h2>📄 Pages testées</h2>${typeof exploPagesHtml === 'function' ? exploPagesHtml(rows, ctx, { plain: false }) : ''}
<h2>📊 Conformité par norme</h2><table><thead><tr><th>Norme / type</th><th>Conformes</th><th>Écarts</th><th>Conformité</th></tr></thead><tbody>${Object.entries(st.by).map(([k, v]) => `<tr><td>${e(k)}</td><td>${v.ok}</td><td>${v.ko}</td><td>${Math.round(v.ok * 100 / Math.max(1, v.ok + v.ko))} %</td></tr>`).join('')}</tbody></table>
${pages.length > 1 ? `<h2>📄 Pages explorées (${pages.length})</h2><ul>${pages.map(p => `<li>${e(p.url)}${p.error ? ` — illisible : ${e(p.error)}` : ''}</li>`).join('')}</ul>` : ''}
${log.length ? `<h2>🖱 Parcours de clics (${log.length})</h2><table><thead><tr><th>#</th><th>Action</th><th>Page</th><th>Résultat</th></tr></thead><tbody>${log.map(l => `<tr><td>${e(l.n)}</td><td>${e(l.action)}</td><td>${e(l.url)}</td><td>${e(l.result)}</td></tr>`).join('')}</tbody></table>` : ''}
<p class="m">Exploration passive du module 🔭 Exploratoire de l’agent QA : aucun test écrit, constats à confirmer par l’équipe.</p></body></html>`;
}

function exploResultCard(title, rows, cfg, ctx) {
  rows.forEach(r => { r.bid = r.bid || exploBid(r); });
  const koAll = () => rows.filter(r => r.statut === 'ko' && exploGravRank(r.grav) <= exploGravRank(cfg.minGravite));
  const sel = new Set(koAll().map(r => r.id)); let view = cfg.view || 'common'; let first = true;
  const ko0 = koAll(); const count = (g) => ko0.filter(r => r.grav === g).length;
  const el = add('bot explo', `<b>${title}</b> <span class="meta">· normes : ${cfg.norms.map(exploNormLbl).map(esc).join(', ')}${cfg.axe ? ', axe-core' : ''}${cfg.cyber ? ', cyber' : ''}${cfg.legal ? ', pied de page' : ''} · exploration passive, aucun test créé</span>
    <div style="margin:4px 0">${ko0.length ? `<b style="color:#b91c1c">⚠ ${ko0.length} écart(s)</b> <span class="meta">(${EXPLO_GRAV.map(g => count(g) ? count(g) + ' ' + g.toLowerCase() : '').filter(Boolean).join(', ')})</span>` : '<b style="color:#15803d">✅ Aucun écart au-dessus du seuil</b>'} <span class="meta">· ${rows.filter(r => r.statut === 'ok').length} contrôle(s) conforme(s)</span></div>
    ${(ctx.notes || []).length ? `<div class="meta" style="color:#b45309">${ctx.notes.map(esc).join('<br>')}</div>` : ''}
    <div class="acts" style="margin:4px 0"><label style="display:inline-flex;gap:4px;align-items:center;font-weight:400">Résultats
      <select data-ex="view"><option value="common" ${view === 'common' ? 'selected' : ''}>en commun (un seul tableau)</option><option value="type" ${view === 'type' ? 'selected' : ''}>par type de norme (repliable)</option><option value="page" ${view === 'page' ? 'selected' : ''}>par page (repliable)</option></select></label>
      <button type="button" data-ex="fold">⊟ Replier / déplier</button></div>
    <div data-ex="tbl" style="border:2px solid #0f766e;border-radius:8px;padding:4px;background:var(--card,#fff)"></div>
    <details data-ex="pagesbox" open style="margin:6px 0"><summary class="meta" style="cursor:pointer"><b>📄 Pages testées</b></summary><div data-ex="pages"></div></details>
    <div data-ex="synth"></div>
    ${ctx.stepsHtml ? `<details style="margin:6px 0"><summary class="meta" style="cursor:pointer"><b>🖱 Détail du parcours</b></summary>${ctx.stepsHtml}</details>` : ''}
    ${ctx.charters && ctx.charters.length ? `<details style="margin:6px 0"><summary class="meta" style="cursor:pointer">🧭 Pistes à explorer à la main (${ctx.charters.length})</summary><ul class="meta-list">${ctx.charters.map(x => `<li>${esc(x)}</li>`).join('')}</ul></details>` : ''}
    <div class="meta">Coche les écarts à garder, puis <b>🔁 Retester</b> pour les confirmer (la page est relue, ou le clic rejoué, dans une fenêtre neuve) avant de créer les défauts. Un écart « non reproduit » est décoché.</div>
    <div class="acts">${ko0.length ? '<button type="button" data-ex="retestSel">🔁 Retester les écarts cochés</button><button type="button" data-ex="retestTc">🔁 Rejouer en masse les constats à confirmer</button><button type="button" data-ex="proofAll" title="Ouvre chaque page dans une fenêtre à part et prend une capture avant puis après (élément encadré), 12 écarts au plus">📸 Ajouter les preuves (avant / après)</button><button class="primary" type="button" data-ex="bugs">🐞 Approuver et créer les défauts cochés</button>' : ''}<button type="button" data-ex="recap" title="Tableau d’exécution : localiser, rejouer, confirmer, valider et déclarer le bug de chaque écart">📋 Tableau d’exécution</button><button type="button" data-ex="csv">⬇ CSV</button></div>
    <div class="acts"><label style="display:inline-flex;gap:4px;align-items:center;font-weight:400">Rapport global<select data-ex="rmode"><option value="all">avec et sans bug (tout)</option><option value="bugs">avec bug seulement (écarts)</option><option value="ok">sans bug seulement (conformes)</option></select></label><button type="button" data-ex="report">📄 Télécharger le rapport (HTML)</button></div><div class="meta" data-ex="st"></div>`, true);
  const q = (k) => el.querySelector(`[data-ex=${k}]`); const tbl = q('tbl');
  const draw = () => {
    const openG = new Set([...tbl.querySelectorAll('details[data-g]')].filter(d => d.open).map(d => d.dataset.g));
    const ko = koAll(); const ok = rows.filter(r => r.statut === 'ok'); let html = '';
    if (!ko.length) html += '<div class="meta">Aucun écart à afficher.</div>';
    else if (view === 'common') html += exploTable(ko, { sel, multi: ctx.multi });
    else {
      const g = {}; ko.forEach(r => { (g[exploGroupKey(r, view)] = g[exploGroupKey(r, view)] || []).push(r); });
      html += Object.entries(g).sort((a, b) => Math.min(...a[1].map(r => exploGravRank(r.grav))) - Math.min(...b[1].map(r => exploGravRank(r.grav))) || a[0].localeCompare(b[0])).map(([k, l]) => `<details data-g="${esc(k)}" ${first || openG.has(k) ? 'open' : ''} style="margin:4px 0"><summary style="cursor:pointer"><b>${esc(k)}</b> <span class="meta">· ${l.length} écart(s) : ${EXPLO_GRAV.map(x => l.filter(r => r.grav === x).length ? l.filter(r => r.grav === x).length + ' ' + x.toLowerCase() : '').filter(Boolean).join(', ')}</span></summary>${exploTable(l, { sel, multi: ctx.multi })}</details>`).join('');
    }
    if (ok.length) html += `<details data-g="__ok" ${openG.has('__ok') ? 'open' : ''} style="margin:4px 0"><summary class="meta" style="cursor:pointer">✅ ${ok.length} contrôle(s) conforme(s)</summary><ul class="meta-list">${ok.map(r => `<li>${esc(r.label)}${r.conforme ? ' <b style="color:#15803d">✅ déclaré conforme (pas de bug)</b>' : ''} <span class="meta">— ${(r.refs || []).map(x => esc(exploNormLbl(x.n) + ' ' + x.ref)).join(' ; ')}</span></li>`).join('')}</ul></details>`;
    tbl.innerHTML = html; first = false; q('synth').innerHTML = exploSynthHtml(rows, cfg); if (typeof exploPagesHtml === 'function') { const pb = q('pages'); const ph = exploPagesHtml(rows, ctx); if (pb) pb.innerHTML = ph || '<div class="meta">Page de l’onglet testé.</div>'; }
  };
  draw();
  const byId = (id) => rows.find(r => r.id === id);
  const retest = async (r) => { r.st = 'running'; draw(); const res = await exploRetest(r, cfg); r.st = res.state; r.stNote = res.note || ''; r.stAt = new Date().toLocaleString((self.qaLoc ? self.qaLoc() : 'fr-FR')); if (res.state === 'notrepro') sel.delete(r.id); if (res.state === 'confirmed') sel.add(r.id); draw(); if (res.state === 'confirmed' && !r.proof) await proofOne(r); };
  const proofOne = async (r) => { if (typeof exploProofFor !== 'function') return; r.proofBusy = true; draw(); try { const pr = await exploProofFor(r, ctx); if (pr) r.proof = pr; } catch (_) { /* capture indisponible */ } r.proofBusy = false; draw(); };
  tbl.addEventListener('change', (e) => { const c = e.target.closest('[data-exk]'); if (c) { if (c.checked) sel.add(c.dataset.exk); else sel.delete(c.dataset.exk); } });
  tbl.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-rt]'); if (b) { const r = byId(b.dataset.rt); if (r) retest(r); return; }
    const cf = e.target.closest('[data-rcf]'); if (cf) { const r = byId(cf.dataset.rcf); if (r && await panelConfirm(`Déclarer « ${r.label} » conforme (pas de bug) ?\nLe constat quitte la liste des écarts et des défauts à créer ; il reste visible dans les contrôles conformes.`, { ok: 'Conforme, pas un bug', cancel: 'Annuler' })) { r.statut = 'ok'; r.conforme = true; r.constatInitial = r.constat; r.constat = ''; r.st = undefined; sel.delete(r.id); draw(); q('st').textContent = `✅ « ${r.label} » déclaré conforme (pas de bug).`; document.dispatchEvent(new CustomEvent('qa-constat-removed', { detail: { id: r.id } })); } return; }
    const dl = e.target.closest('[data-rdel]'); if (dl) { const r = byId(dl.dataset.rdel); if (r && await panelConfirm(`Supprimer le constat « ${r.label} » de la liste ?\nIl ne sera plus dans les rapports ni dans les défauts à créer.`, { ok: 'Supprimer', cancel: 'Annuler' })) { const k = rows.indexOf(r); if (k >= 0) rows.splice(k, 1); sel.delete(r.id); draw(); q('st').textContent = `🗑 Constat « ${r.label} » supprimé.`; document.dispatchEvent(new CustomEvent('qa-constat-removed', { detail: { id: r.id } })); } return; }
    const l = e.target.closest('[data-loc]'); if (l) { const r = byId(l.dataset.loc); if (r && typeof exploHighlight === 'function') { const t = await getTab().catch(() => null); const x = await exploHighlight(r, t).catch(() => ({ found: false })); q('st').textContent = x.found ? '📍 Élément repéré dans la page (cadre rouge, 6 s).' : '⚠ ' + (x.why || 'élément introuvable (page changée ou contenu dynamique).'); } return; }
    const h = e.target.closest('[data-bh]'); if (h) { const r = byId(h.dataset.bh); if (r && typeof exploBugHtml === 'function') download(exploBugHtml(r, ctx, cfg), 'bug-' + String(r.id).replace(/[^\w-]+/g, '-').slice(0, 50) + '-' + new Date().toISOString().slice(0, 10) + '.html', 'text/html'); return; }
    const pf = e.target.closest('[data-pf]'); if (pf) { const r = byId(pf.dataset.pf); if (r) { q('st').textContent = '📸 Captures avant / après en cours…'; await proofOne(r); q('st').textContent = r.proof && (r.proof.before || r.proof.after) ? '📸 Preuves ajoutées.' : '⚠ Capture indisponible (fenêtre non visible ou page protégée).'; } return; }
    const z = e.target.closest('[data-zoom]'); if (z) { const r = byId(z.dataset.zoom.split(':')[0]); const src = r && r.proof && (z.dataset.zoom.endsWith('Avant') ? r.proof.before : r.proof.after); if (src) { try { const bl = await (await fetch(src)).blob(); window.open(URL.createObjectURL(bl), '_blank'); } catch (_) { /* ignoré */ } } }
  });
  if (q('proofAll')) q('proofAll').onclick = async (ev) => { const b = ev.currentTarget; const pick = koAll().filter(r => !r.proof).slice(0, 12); if (!pick.length) { q('st').textContent = '✔ Tous les écarts affichés ont déjà leurs preuves.'; return; } b.disabled = true; let k = 0; for (const r of pick) { k++; q('st').textContent = `📸 Preuves ${k}/${pick.length} : ${r.label}`; await proofOne(r); } const n = pick.filter(r => r.proof && (r.proof.before || r.proof.after)).length; q('st').textContent = `📸 ${n}/${pick.length} écart(s) avec preuves${n < pick.length ? ' (captures indisponibles pour les autres : fenêtre non visible ou page protégée)' : ''}.`; b.disabled = false; };
  q('view').addEventListener('change', () => { view = q('view').value; exploSaveCfg({ view }); first = true; draw(); });
  q('fold').onclick = () => { const ds = [...tbl.querySelectorAll('details')]; const anyOpen = ds.some(d => d.open); ds.forEach(d => { d.open = !anyOpen; }); };
  q('report').onclick = () => { download(exploReportHtml(title, rows, cfg, ctx, q('rmode').value), 'rapport-exploratoire-' + new Date().toISOString().slice(0, 10) + '.html', 'text/html'); };
  q('csv').onclick = () => { const Q = (v) => '"' + String(v ?? '').replace(/"/g, '""') + '"'; download(['Contrôle;Statut;Gravité;Normes;Ce que demande la norme;Constat;Correction;Confirmation;Pages', ...rows.map(r => [r.label, r.statut === 'ko' ? 'À corriger' : 'Conforme', r.statut === 'ko' ? r.grav : '', (r.refs || []).map(x => exploNormLbl(x.n) + ' ' + x.ref).join(' | '), r.statut === 'ko' ? exploWhy(r) : '', r.constat || '', r.reco || '', r.st === 'confirmed' ? 'Confirmé au retest' : r.st === 'notrepro' ? 'Non reproduit' : (r.statut === 'ko' ? 'À confirmer' : ''), (r.pages || []).map(p => p.url).join(' | ')].map(Q).join(';'))].join('\n'), 'exploratoire.csv', 'text/csv'); };
  q('recap').onclick = () => {
    const ko = koAll(); if (!ko.length) { q('st').textContent = '⚠ Aucun écart à afficher.'; return; }
    const list = ko.map(r => { const u0 = (r.pages && r.pages[0] && r.pages[0].url) || ctx.url || '';
      return { source: '🔭 Exploratoire › ' + r.label, gravite: r.grav === 'Critique' ? 'Critique' : r.grav, titre: r.label, attendu: r.reco || exploWhy(r), obtenu: r.constat, norme: (r.refs || []).map(x => exploNormLbl(x.n) + ' ' + x.ref).join(' ; '), sel: r.sel || '', html: '', url: u0,
        details: [...(r.target ? ['Cible : ' + r.target] : []), ...(r.pages && r.pages.length ? [r.pages.length + ' page(s) : ' + r.pages.slice(0, 4).map(p => p.url).join(' ; ')] : []), ...(r.path ? ['Parcours : ' + r.path.split('\n').join(' › ')] : [])], conf: r.st === 'confirmed' ? 'real' : '', _r: r }; });
    modRecapCard({ title: '📋 Tableau d’exécution — Exploratoire', ctx: { module: 'Exploratoire', title: 'Exploratoire — ' + title.replace(/<[^>]+>/g, ''), url: ctx.url || '' }, list, after: el,
      replay: async (f) => { const r = f._r; r.st = 'running'; const res = await exploRetest(r, cfg); r.st = res.state; r.stNote = res.note || ''; r.stAt = new Date().toLocaleString((self.qaLoc ? self.qaLoc() : 'fr-FR')); draw(); return { state: res.state === 'confirmed' ? 'repro' : res.state === 'notrepro' ? 'fixed' : 'unknown', why: res.note || 'retest impossible', via: 'page relue dans une fenêtre neuve' }; } });
  };
  if (q('retestTc')) q('retestTc').onclick = () => { const tc = koAll().filter(r => r.st !== 'confirmed'); if (!tc.length) { q('st').textContent = '✔ Rien à confirmer : tous les écarts affichés sont déjà confirmés.'; return; } sel.clear(); tc.forEach(r => sel.add(r.id)); draw(); q('retestSel').click(); };
  if (q('retestSel')) q('retestSel').onclick = async (ev) => {
    const b = ev.currentTarget; const pick = koAll().filter(r => sel.has(r.id)); if (!pick.length) { q('st').textContent = '⚠ Coche au moins un écart.'; return; }
    b.disabled = true; let k = 0;
    for (const r of pick) { k++; q('st').textContent = `🔁 Retest ${k}/${pick.length} : ${r.label}`; await retest(r); }
    const c = pick.filter(r => r.st === 'confirmed').length; q('st').textContent = `✔ Retest terminé : ${c} confirmé(s), ${pick.filter(r => r.st === 'notrepro').length} non reproduit(s), ${pick.filter(r => r.st === 'error').length} impossible(s).`; b.disabled = false;
  };
  if (q('bugs')) q('bugs').onclick = async (ev) => {
    const btn = ev.currentTarget; const pick = koAll().filter(r => sel.has(r.id));
    if (!pick.length) { q('st').textContent = '⚠ Coche au moins un écart.'; return; }
    const untested = pick.filter(r => r.st !== 'confirmed');
    if (untested.length && !btn.dataset.warned) { btn.dataset.warned = '1'; q('st').textContent = `⚠ ${untested.length} écart(s) coché(s) ne sont pas confirmés par un retest. Clique encore pour les créer quand même, ou lance « 🔁 Retester les écarts cochés ».`; return; }
    btn.disabled = true; const ids = []; const tbH = exploTable(koAll(), { plain: true, multi: ctx.multi });
    for (const r of pick) {
      const u0 = (r.pages && r.pages[0] && r.pages[0].url) || ctx.url || ''; const pagesTxt = (r.pages && r.pages.length ? r.pages : [{ url: ctx.url }]).map(p => '- ' + p.url).join('\n');
      const a = { type: 'Exploratoire', screenshot: (r.proof && (r.proof.after || r.proof.before)) || undefined, titre: `[Exploratoire] ${r.label} — ${String(r.constat).slice(0, 90)}`, gravite: r.grav === 'Critique' ? 'Bloquante' : (r.grav === 'Info' ? 'Mineure' : r.grav), url: u0,
        anomaly: `Contrôle : ${r.label}\nNormes : ${(r.refs || []).map(x => exploNormLbl(x.n) + ' ' + x.ref).join(' ; ')}\nCe que demande la norme : ${exploWhy(r)}\nÉcart constaté : ${r.constat}\nCorrection attendue : ${r.reco}\nConfirmation : ${r.st === 'confirmed' ? 'reproduit au retest le ' + r.stAt : 'non retesté'}\nPage(s) :\n${pagesTxt}\n\nExploration du module 🔭 Exploratoire (aucun test écrit), à confirmer par l’équipe.`,
        etapes: r.path ? r.path.split('\n').map((x, k) => `${k + 1}. ${x}`).join('\n') + `\n${r.path.split('\n').length + 1}. Observer le point signalé (${r.label})` : `1. Ouvrir ${u0 || 'la page'}\n2. Observer le point signalé (${r.label})`, attendu: r.reco, obtenu: r.constat };
      if (typeof bugWithGlobal === 'function') bugWithGlobal(a, title.replace(/<[^>]+>/g, ''), tbH, '');
      try { const d = await createDefectFromAnomaly(a, ''); ids.push(d.id); r.defect = d.id; } catch (e) { q('st').textContent = '❌ ' + e.message; }
    }
    q('st').innerHTML = `✔ ${ids.length} défaut(s) créé(s) dans QA-ALM : ${ids.map(esc).join(', ')}.`;
    if (typeof bugHtmlButton === 'function') bugHtmlButton(q('st'), ids);
    delete btn.dataset.warned;
  };
  return el;
}

/** Page du module 🔭 Exploratoire. */
async function openExploCard() {
  const cfg = await getExploConfig();
  const card = add('plan card-in', `<h3>🔭 Exploratoire — session basée sur les normes</h3>
    <div class="meta">Lance une exploration <b>sans écrire de test</b> : la page ou le site est lu, comparé à des normes générales, et les écarts sont listés avec leur référence. <b>Passif</b> : aucun clic, aucun envoi de formulaire. Les défauts ne sont créés qu’après ton approbation.</div>
    <fieldset style="border:1px solid var(--bd);border-radius:8px;padding:6px 10px;margin:8px 0"><legend><b>📚 Normes appliquées</b> <span class="meta">(enregistrées aussitôt)</span></legend>
      ${EXPLO_NORMS.map(([k, l]) => `<label style="display:flex;gap:6px;font-weight:400"><input type="checkbox" data-exn="${k}" ${cfg.norms.includes(k) ? 'checked' : ''} style="width:auto"> ${esc(l)}${EXPLO_NORM_COVER[k] ? ` <span class="meta">(contrôle rapide — ${esc(EXPLO_NORM_COVER[k])})</span>` : ''}</label>`).join('')}
      <div class="meta" style="margin-top:4px">Ajouter les modules existants à la session :</div>
      <label style="display:flex;gap:6px;font-weight:400"><input type="checkbox" data-exo="axe" ${cfg.axe ? 'checked' : ''} style="width:auto"> ♿ axe-core (accessibilité détaillée)</label>
      <label style="display:flex;gap:6px;font-weight:400"><input type="checkbox" data-exo="cyber" ${cfg.cyber ? 'checked' : ''} style="width:auto"> 🛡 Cyber passif (OWASP, en-têtes, cookies)</label>
      <label style="display:flex;gap:6px;font-weight:400"><input type="checkbox" data-exo="legal" ${cfg.legal ? 'checked' : ''} style="width:auto"> ⚖️ Liens légaux du pied de page</label>
      <label>Gravité minimale signalée<select data-ex="grav">${EXPLO_GRAV.map(g => `<option ${g === cfg.minGravite ? 'selected' : ''}>${g}</option>`).join('')}</select></label>
    </fieldset>
    <div class="ihm-pane maq"><div class="ihm-band">1 · PAGE OUVERTE</div><div class="meta">Explore la page affichée dans l’onglet (avec ta session).</div>
      <label style="display:flex;gap:6px;font-weight:400"><input type="checkbox" data-exo="clickAll" ${cfg.clickAll ? 'checked' : ''} style="width:auto"> 🖱 Cliquer aussi sur tous les liens et boutons cliquables (même domaine)</label>
      <div data-ex="clickOpts" style="margin-left:22px">
        <label>Nombre maximum d’éléments cliqués<input data-ex="cmax" type="number" min="1" max="100" value="${cfg.clickMax}" style="width:90px"></label>
        <label>Profondeur de clic<select data-ex="depth"><option value="1" ${cfg.depth === 1 ? 'selected' : ''}>1 · éléments de la page de départ</option><option value="2" ${cfg.depth === 2 ? 'selected' : ''}>2 · puis éléments des pages atteintes</option><option value="3" ${cfg.depth === 3 ? 'selected' : ''}>3 · et encore une page plus loin</option></select></label>
        <label>Nombre maximum de clics au total<input data-ex="ctot" type="number" min="1" max="300" value="${cfg.clickTotal}" style="width:90px"></label>
        <label>Pop-ups (cookies, fenêtres modales)<select data-ex="popup"><option value="close" ${cfg.popup === 'close' ? 'selected' : ''}>les fermer (Refuser / Fermer / Échap, jamais « Accepter »)</option><option value="avoid" ${cfg.popup === 'avoid' ? 'selected' : ''}>les éviter (ne pas cliquer dedans)</option></select></label>
        <label style="display:flex;gap:6px;font-weight:400"><input type="checkbox" data-exo="deep" ${cfg.deep ? 'checked' : ''} style="width:auto"> Contrôler aussi les normes des pages atteintes</label>
        <div class="meta">Chaque clic se fait dans ton onglet actif, qui revient à la page de départ après chaque navigation. Jamais cliqués : paiement, commande, suppression, liens externes ; envois de formulaire refusés sauf case cochée dans le parcours guidé.</div>
      </div>
      <div class="acts"><button class="primary" data-ex="page">🔭 Explorer la page</button></div><div class="meta" data-ex="plog"></div></div>
    <div class="ihm-pane cmp"><div class="ihm-band">2 · SITE</div><div class="meta">Lit les pages du même domaine (et du chemin de départ) dans une fenêtre à part, une par une, puis regroupe les constats.</div>
      <label>Adresse de départ<input data-ex="start" placeholder="https://www.site.fr/ ou https://www.site.fr/produits"></label>
      <label>Pages explorées au plus<input data-ex="max" type="number" min="1" max="40" value="${cfg.maxPages}" style="width:90px"></label>
      <label style="display:flex;gap:6px;font-weight:400"><input type="checkbox" data-exo="links" ${cfg.links ? 'checked' : ''} style="width:auto"> Vérifier un échantillon de liens internes (20 par page)</label>
      <div class="meta">Avec « 🖱 Cliquer sur tous… » coché ci-dessus, chaque page du site est aussi cliquée (15 éléments au plus par page).</div>
      <div class="acts"><button class="primary" data-ex="site">🧭 Explorer le site</button></div><div class="meta" data-ex="log"></div></div>
    <div class="ihm-pane maq"><div class="ihm-band">3 · PARCOURS GUIDÉ (CLICS SELON TA DEMANDE)</div><div class="meta">Décris ce que l’agent doit ouvrir : il clique sur les <b>liens et boutons</b> demandés dans l’onglet actif, puis contrôle chaque page atteinte avec les normes cochées. Une étape par ligne.</div>
      <label>Ta demande<textarea data-ex="guide" rows="5" placeholder='clique sur "Nouveautés"&#10;clique sur le premier produit&#10;clique sur "Ajouter au panier"&#10;clique sur "Panier"&#10;retour'></textarea></label>
      <label style="display:flex;gap:6px;font-weight:400"><input type="checkbox" data-exo="ai" ${cfg.ai ? 'checked' : ''} style="width:auto"> 🤖 Laisser l’IA transformer ma demande en étapes (phrase libre)</label>
      <label style="display:flex;gap:6px;font-weight:400"><input type="checkbox" data-exo="forms" ${cfg.forms ? 'checked' : ''} style="width:auto"> Autoriser les boutons d’envoi de formulaire</label>
      <div class="meta">Toujours refusés par sécurité : payer, commander, supprimer, résilier, se désabonner. Aucune saisie de texte. Le parcours se déroule dans <b>ton onglet actif</b> (il change de page).</div>
      <div class="acts"><button class="primary" data-ex="guided">▶ Lancer le parcours</button></div><div class="meta" data-ex="glog"></div></div>`, true);
  const q = (k) => card.querySelector(`[data-ex=${k}]`);
  getTab().then(t => { if (t && /^https?:/.test(t.url || '') && !q('start').value) q('start').value = new URL(t.url).origin + '/'; }).catch(() => {});
  card.querySelectorAll('[data-exn]').forEach(c => c.addEventListener('change', () => exploSaveCfg({ norms: [...card.querySelectorAll('[data-exn]:checked')].map(x => x.dataset.exn) })));
  card.querySelectorAll('[data-exo]').forEach(c => c.addEventListener('change', () => exploSaveCfg({ [c.dataset.exo]: c.checked })));
  q('grav').addEventListener('change', () => exploSaveCfg({ minGravite: q('grav').value }));
  q('cmax').addEventListener('change', () => exploSaveCfg({ clickMax: Math.max(1, Math.min(100, +q('cmax').value || 30)) }));
  q('depth').addEventListener('change', () => exploSaveCfg({ depth: +q('depth').value || 1 }));
  q('ctot').addEventListener('change', () => exploSaveCfg({ clickTotal: Math.max(1, Math.min(300, +q('ctot').value || 80)) }));
  q('popup').addEventListener('change', () => exploSaveCfg({ popup: q('popup').value }));
  const optsShow = () => { q('clickOpts').style.display = card.querySelector('[data-exo=clickAll]').checked ? '' : 'none'; };
  card.querySelector('[data-exo=clickAll]').addEventListener('change', optsShow); optsShow();
  q('max').addEventListener('change', () => exploSaveCfg({ maxPages: Math.max(1, Math.min(40, +q('max').value || 8)) }));
  const guard = async () => { const c = await getExploConfig(); if (!c.norms.length && !c.axe && !c.cyber && !c.legal) { add('err', '🔭 Coche au moins une norme.'); return null; } return c; };
  q('page').onclick = async (ev) => {
    const b = ev.currentTarget; const c = await guard(); if (!c) return;
    b.disabled = true; const op = typeof opStart === 'function' ? opStart('🔭 Exploration de la page') : null;
    try {
      const tab = await getTab(); if (!/^https?:/.test((tab && tab.url) || '')) throw new Error('Ouvre d’abord une page du site (http/https).');
      const pg = await exploReadTab(tab.id, c);
      const site = await exploSiteChecks(new URL(tab.url).origin);
      const rows = [...pg.results, ...site]; const notes = [...pg.notes]; let stepsHtml = ''; let clickLog = []; let pagesSeen = [pg.url];
      if (c.clickAll && typeof prodActiveGate === 'function' && !(await prodActiveGate('Exploration avec clic sur tout ce qui est cliquable'))) c.clickAll = false;
      if (c.clickAll) {
        const ca = await exploClickAll({ id: tab.id, url: tab.url }, c, { max: c.clickMax, depth: c.depth, total: c.clickTotal, popup: c.popup, forms: c.forms, deep: c.deep }, (m) => { q('plog').textContent = m; });
        rows.push(...ca.rows); notes.push(...ca.notes); stepsHtml = exploStepsHtml(ca.log); clickLog = ca.log; pagesSeen = ca.pagesSeen;
      }
      q('plog').textContent = '';
      exploResultCard(`🔭 Exploration — ${esc(pg.title || pg.url)}`, rows, c, { url: pg.url, notes, stepsHtml, log: clickLog, pages: pagesSeen.map(u => ({ url: u })), multi: !!c.clickAll, charters: exploCharters(pg.facts) });
    } catch (e) { add('err', '🔭 ' + esc(e.message)); }
    finally { b.disabled = false; if (op && typeof opEnd === 'function') opEnd(op); }
  };
  q('site').onclick = async (ev) => {
    const b = ev.currentTarget; const c = await guard(); if (!c) return;
    const start = q('start').value.trim(); if (!start) { q('log').textContent = '⚠ Indique l’adresse de départ.'; return; }
    b.disabled = true; const op = typeof opStart === 'function' ? opStart('🔭 Exploration du site') : null;
    try {
      const r = await exploRunSite(start, c, Math.max(1, Math.min(40, +q('max').value || c.maxPages)), (m) => { q('log').textContent = m; });
      const errs = r.pages.filter(p => p.error);
      q('log').textContent = `✔ ${r.pages.length - errs.length} page(s) explorée(s)${errs.length ? ` · ${errs.length} illisible(s)` : ''}${r.truncated ? ' (limite atteinte)' : ''} · ${r.findings.length} contrôle(s) à corriger.`;
      { let lb = q('log').parentNode.querySelector('[data-learn-site]'); if (lb) lb.remove();
        if (typeof addSiteMap === 'function' && r.pages.length) {
          lb = document.createElement('button'); lb.type = 'button'; lb.dataset.learnSite = '1'; lb.textContent = '🧠 Alimenter l’apprentissage (architecture du site)'; lb.style.marginTop = '6px';
          lb.onclick = async () => { lb.disabled = true; try { let h = ''; try { h = new URL(r.start).host; } catch (_) { /* ignoré */ } await addSiteMap('Architecture ' + h, siteMapText(r), '🔭 Exploratoire › Site'); lb.textContent = '✔ Architecture ajoutée à l’apprentissage'; } catch (er) { lb.textContent = '⚠ ' + er.message; lb.disabled = false; } };
          q('log').insertAdjacentElement('afterend', lb); } }
      exploResultCard(`🔭 Exploration du site — ${esc(r.start)} (${r.pages.length} page(s))`, [...r.findings, ...r.okRows], c, { multi: true, url: '', stepsHtml: r.clickLog && r.clickLog.length ? exploStepsHtml(r.clickLog) : '', log: r.clickLog || [], pages: r.pages.map(p => ({ url: p.url, title: p.title, error: p.error })), notes: [...errs.map(p => p.url + ' : ' + p.error), ...r.pages.flatMap(p => p.notes || [])].slice(0, 6) });
    } catch (e) { q('log').textContent = '❌ ' + e.message; }
    finally { b.disabled = false; if (op && typeof opEnd === 'function') opEnd(op); }
  };
  q('guided').onclick = async (ev) => {
    const b = ev.currentTarget; const c = await guard(); if (!c) return;
    const txt = q('guide').value.trim(); if (!txt) { q('glog').textContent = '⚠ Décris les clics à faire (une étape par ligne).'; return; }
    b.disabled = true; const op = typeof opStart === 'function' ? opStart('🔭 Parcours guidé') : null;
    try {
      const tab = await getTab(); if (!/^https?:/.test((tab && tab.url) || '')) throw new Error('Ouvre d’abord une page du site (http/https).');
      let steps; if (c.ai) { q('glog').textContent = '🤖 Lecture de ta demande…'; try { steps = await exploPlanAI(txt); } catch (e) { q('glog').textContent = '⚠ IA indisponible (' + e.message + ') : lecture ligne par ligne.'; } }
      if (!steps || !steps.length) steps = exploParseGuide(txt);
      if (!steps.length) throw new Error('Aucune étape comprise.');
      const r = await exploRunGuided(tab, steps, c, !!c.forms, (m) => { q('glog').textContent = m; });
      const ko = r.rows.filter(x => x.statut === 'ko').length;
      q('glog').textContent = `✔ ${steps.length} étape(s) jouée(s) · ${ko} constat(s).`;
      exploResultCard(`🔭 Parcours guidé — ${esc(r.start)} → ${esc(r.end)}`, r.rows, c, { multi: true, url: r.start, notes: r.notes.slice(0, 6), stepsHtml: exploStepsHtml(r.log), log: r.log, pages: [{ url: r.start }, { url: r.end }], charters: [] });
    } catch (e) { q('glog').textContent = '❌ ' + e.message; }
    finally { b.disabled = false; if (op && typeof opEnd === 'function') opEnd(op); }
  };
  return card;
}
const _exBtn = typeof document !== 'undefined' && document.getElementById('exploBtn');
if (_exBtn) _exBtn.onclick = () => openExploCard();
