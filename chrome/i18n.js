/* i18n.js — Langue de l’outil : interface, exécution, rapports, options.
 * Principe : le français est la langue source. Une langue choisie traduit le texte affiché (DOM), les rapports téléchargés
 * (HTML / Markdown) et les consignes envoyées à l’IA. Dictionnaire anglais intégré ; toute autre langue = « pack » généré
 * par l’IA (textes d’interface uniquement, jamais de données de page), mis en cache et exportable. */
(function (g) {
  'use strict';
  if (g.__qaI18n) return;
  g.__qaI18n = true;
  // [code, nom natif, nom anglais (pour l’IA), droite-à-gauche]
  const LANGS = [
    ['fr', 'Français', 'French'], ['en', 'English', 'English'], ['es', 'Español', 'Spanish'], ['pt', 'Português', 'Portuguese'],
    ['de', 'Deutsch', 'German'], ['it', 'Italiano', 'Italian'], ['nl', 'Nederlands', 'Dutch'], ['ca', 'Català', 'Catalan'],
    ['gl', 'Galego', 'Galician'], ['eu', 'Euskara', 'Basque'], ['sv', 'Svenska', 'Swedish'], ['da', 'Dansk', 'Danish'],
    ['nb', 'Norsk bokmål', 'Norwegian'], ['fi', 'Suomi', 'Finnish'], ['is', 'Íslenska', 'Icelandic'], ['pl', 'Polski', 'Polish'],
    ['cs', 'Čeština', 'Czech'], ['sk', 'Slovenčina', 'Slovak'], ['sl', 'Slovenščina', 'Slovenian'], ['hr', 'Hrvatski', 'Croatian'],
    ['sr', 'Српски', 'Serbian'], ['bs', 'Bosanski', 'Bosnian'], ['bg', 'Български', 'Bulgarian'], ['ro', 'Română', 'Romanian'],
    ['hu', 'Magyar', 'Hungarian'], ['el', 'Ελληνικά', 'Greek'], ['tr', 'Türkçe', 'Turkish'], ['ru', 'Русский', 'Russian'],
    ['uk', 'Українська', 'Ukrainian'], ['be', 'Беларуская', 'Belarusian'], ['lt', 'Lietuvių', 'Lithuanian'], ['lv', 'Latviešu', 'Latvian'],
    ['et', 'Eesti', 'Estonian'], ['sq', 'Shqip', 'Albanian'], ['mk', 'Македонски', 'Macedonian'], ['mt', 'Malti', 'Maltese'],
    ['ga', 'Gaeilge', 'Irish'], ['cy', 'Cymraeg', 'Welsh'], ['lb', 'Lëtzebuergesch', 'Luxembourgish'], ['br', 'Brezhoneg', 'Breton'],
    ['ar', 'العربية', 'Arabic', 1], ['he', 'עברית', 'Hebrew', 1], ['fa', 'فارسی', 'Persian', 1], ['ur', 'اردو', 'Urdu', 1],
    ['hi', 'हिन्दी', 'Hindi'], ['bn', 'বাংলা', 'Bengali'], ['ta', 'தமிழ்', 'Tamil'], ['te', 'తెలుగు', 'Telugu'], ['mr', 'मराठी', 'Marathi'],
    ['gu', 'ગુજરાતી', 'Gujarati'], ['kn', 'ಕನ್ನಡ', 'Kannada'], ['ml', 'മലയാളം', 'Malayalam'], ['pa', 'ਪੰਜਾਬੀ', 'Punjabi'], ['ne', 'नेपाली', 'Nepali'],
    ['si', 'සිංහල', 'Sinhala'], ['th', 'ไทย', 'Thai'], ['vi', 'Tiếng Việt', 'Vietnamese'], ['id', 'Bahasa Indonesia', 'Indonesian'],
    ['ms', 'Bahasa Melayu', 'Malay'], ['fil', 'Filipino', 'Filipino'], ['km', 'ខ្មែរ', 'Khmer'], ['lo', 'ລາວ', 'Lao'], ['my', 'မြန်မာ', 'Burmese'],
    ['zh-CN', '简体中文', 'Simplified Chinese'], ['zh-TW', '繁體中文', 'Traditional Chinese'], ['ja', '日本語', 'Japanese'], ['ko', '한국어', 'Korean'],
    ['mn', 'Монгол', 'Mongolian'], ['kk', 'Қазақша', 'Kazakh'], ['uz', 'Oʻzbekcha', 'Uzbek'], ['az', 'Azərbaycanca', 'Azerbaijani'],
    ['ka', 'ქართული', 'Georgian'], ['hy', 'Հայերեն', 'Armenian'], ['sw', 'Kiswahili', 'Swahili'], ['af', 'Afrikaans', 'Afrikaans'],
    ['am', 'አማርኛ', 'Amharic'], ['yo', 'Yorùbá', 'Yoruba'], ['zu', 'isiZulu', 'Zulu'], ['ha', 'Hausa', 'Hausa'], ['ht', 'Kreyòl ayisyen', 'Haitian Creole'],
    ['la', 'Latina', 'Latin'], ['eo', 'Esperanto', 'Esperanto']
  ];
  const info = (c) => LANGS.find((l) => l[0] === c) || LANGS[0];
  let LANG = 'fr';
  try { const v = g.localStorage && g.localStorage.getItem('qaLang'); if (v && LANGS.some((l) => l[0] === v)) LANG = v; } catch (_) { /* stockage indisponible */ }
  let CACHE = {};
  let selfWrite = 0;
  const norm = (s) => String(s).replace(/\s+/g, ' ').trim();
  const isRtl = (c) => !!info(c)[3];

  // ---------- Dictionnaires ----------
  let compiled = null; // { map, tpls:[{re, first, to}] } pour la langue active
  function tplToRe(fr) {
    const parts = fr.split(/\{(\d)\}/); // lit, idx, lit, idx…
    let src = '^'; const order = []; let first = '';
    for (let i = 0; i < parts.length; i++) {
      if (i % 2 === 0) { const lit = parts[i]; if (lit.length > first.length) first = lit; src += lit.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
      else { order.push(+parts[i]); src += '([\\s\\S]*?)'; }
    }
    return { re: new RegExp(src + '$'), order, first: norm(first) };
  }
  function compile() {
    const map = Object.create(null); const tpls = [];
    const addTpl = (fr, to) => { try { const t = tplToRe(fr); tpls.push({ re: t.re, order: t.order, first: t.first.length >= 3 ? t.first : '', to }); } catch (_) { /* modèle invalide ignoré */ } };
    const add = (obj, tp) => { for (const k in obj) map[k] = obj[k]; (tp || []).forEach(([a, b]) => addTpl(a, b)); };
    if (LANG === 'en') { add(g.QA_I18N_EN || {}, g.QA_I18N_EN_TPL); }
    else if (LANG !== 'fr') { add(g.QA_I18N_EN || {}, g.QA_I18N_EN_TPL); } // repli anglais pour les textes non encore traduits dans cette langue
    const c = CACHE[LANG];
    if (LANG !== 'fr' && c) { for (const k in c) { if (/\{\d\}/.test(k)) addTpl(k, c[k]); else map[k] = c[k]; } }
    tpls.sort((a, b) => b.first.length - a.first.length);
    compiled = { map, tpls };
  }
  function lookup(core) {
    if (LANG === 'fr') return undefined;
    if (!compiled) compile();
    const v = compiled.map[core];
    if (v !== undefined) return v;
    const ts = compiled.tpls;
    for (let i = 0; i < ts.length; i++) {
      const t = ts[i];
      if (t.first && core.indexOf(t.first) < 0) continue;
      const m = t.re.exec(core);
      if (m) { const vals = {}; t.order.forEach((n, j) => { vals[n] = m[j + 1]; }); return t.to.replace(/\{(\d)\}/g, (x, n) => (vals[n] !== undefined ? vals[n] : x)); }
    }
    return undefined;
  }
  /** Traduit une chaîne française (null si aucune traduction connue → texte inchangé). */
  function tr(s) {
    if (LANG === 'fr' || s == null) return s;
    const str = String(s); const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(str);
    if (!m[2]) return str;
    let core = norm(m[2]); let v = lookup(core);
    if (v === undefined) { const mk = /^((?:#{1,6} |[-*] |\d+\. |> |\*\*|[•·] )+)([\s\S]+)$/.exec(core); if (mk) { const w = lookup(mk[2]); if (w !== undefined) v = mk[1] + w; } }
    return v === undefined || v === core ? str : m[1] + v + m[3];
  }

  // ---------- DOM ----------
  const SKIP = new Set(['SCRIPT', 'STYLE', 'TEXTAREA', 'CODE', 'PRE', 'NOSCRIPT', 'SVG', 'CANVAS', 'KBD']);
  const ATTRS = ['placeholder', 'title', 'aria-label', 'alt', 'data-why'];
  let busy = false;
  const skipEl = (el) => { for (let e = el; e && e.nodeType === 1; e = e.parentNode) { if (SKIP.has(e.tagName) || e.getAttribute('translate') === 'no' || e.hasAttribute('data-i18n-skip') || e.isContentEditable) return true; } return false; };
  function doText(n) {
    const rec = n.__i18n; const d = n.data;
    if (rec && rec.t === d) return;
    const out = tr(d);
    if (out !== d) { n.data = out; n.__i18n = { o: d, t: out }; if (LAZY && LANG !== 'en' && !(CACHE[LANG] && CACHE[LANG][norm(d)] !== undefined) && frLike(d)) lazyAdd(d, n, null); }
    else { if (rec) n.__i18n = null; if (LAZY && frLike(d)) lazyAdd(d, n, null); }
  }
  function doAttrs(el) {
    if (!el.getAttribute) return;
    for (const a of ATTRS) {
      const v = el.getAttribute(a); if (v == null) continue;
      const rec = el.__i18na && el.__i18na[a];
      if (rec && rec.t === v) continue;
      const out = tr(v);
      if (out !== v) { el.__i18na = el.__i18na || {}; el.__i18na[a] = { o: v, t: out }; el.setAttribute(a, out); if (LAZY && LANG !== 'en' && !(CACHE[LANG] && CACHE[LANG][norm(v)] !== undefined) && frLike(v)) lazyAdd(v, el, a); } else { if (rec) el.__i18na[a] = null; if (LAZY && frLike(v)) lazyAdd(v, el, a); }
    }
    if (el.tagName === 'INPUT' && /^(button|submit|reset)$/.test(el.type) && el.value) { const out = tr(el.value); if (out !== el.value) el.value = out; }
  }
  function walk(root) {
    if (!root) return;
    if (root.nodeType === 3) { if (!skipEl(root.parentNode)) doText(root); return; }
    if (root.nodeType !== 1 && root.nodeType !== 9 && root.nodeType !== 11) return;
    if (root.nodeType === 1 && skipEl(root)) return;
    if (root.nodeType === 1) doAttrs(root);
    const tw = document.createTreeWalker(root, 1 | 4, { acceptNode: (n) => (n.nodeType === 1 && (SKIP.has(n.tagName) || n.getAttribute('translate') === 'no' || n.hasAttribute('data-i18n-skip')) ? 2 : 1) });
    let n; while ((n = tw.nextNode())) { if (n.nodeType === 3) doText(n); else doAttrs(n); }
  }
  function restore(root) {
    const tw = document.createTreeWalker(root || document.documentElement, 1 | 4);
    let n; while ((n = tw.nextNode())) {
      if (n.nodeType === 3) { const r = n.__i18n; if (r && r.t === n.data) n.data = r.o; n.__i18n = null; }
      else if (n.__i18na) { for (const a in n.__i18na) { const r = n.__i18na[a]; if (r && n.getAttribute(a) === r.t) n.setAttribute(a, r.o); } n.__i18na = null; }
    }
  }
  function applyDoc() {
    if (typeof document === 'undefined' || !document.documentElement) return;
    busy = true;
    try {
      restore(document.documentElement);
      const de = document.documentElement; de.setAttribute('lang', LANG); de.setAttribute('dir', isRtl(LANG) ? 'rtl' : 'ltr');
      if (LANG !== 'fr') walk(document.documentElement);
    } finally { busy = false; }
  }
  let obs = null; let queue = new Set(); let sched = false;
  function flush() {
    sched = false; const items = [...queue]; queue = new Set(); if (LANG === 'fr') return;
    busy = true; try { items.forEach((it) => { if (it.isConnected !== false) walk(it); }); } finally { busy = false; }
  }
  function startObserver() {
    if (obs || typeof MutationObserver === 'undefined' || typeof document === 'undefined') return;
    obs = new MutationObserver((recs) => {
      if (LANG === 'fr') return;
      for (const r of recs) {
        if (r.type === 'characterData') { const n = r.target; if (!(n.__i18n && n.__i18n.t === n.data)) queue.add(n); }
        else if (r.type === 'attributes') queue.add(r.target);
        else r.addedNodes.forEach((a) => queue.add(a));
      }
      if (queue.size && !sched) { sched = true; setTimeout(flush, 30); }
    });
    obs.observe(document.documentElement, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  }


  // ---------- Traduction à la volée (textes absents du dictionnaire) ----------
  // Les textes d’interface français encore non traduits (noms d’agents, explications, listes, infobulles…) sont traduits
  // à la demande par l’IA configurée, sinon par le traducteur local de Chrome, puis mémorisés dans le pack de la langue.
  // Zones exclues : fil de résultats du panneau, lignes de tableaux QA-ALM, champs saisis (aucune donnée de page, de compte ou de ticket).
  const FR_RE = /[àâäçéèêëîïôöùûüÿœ]|\b(le|la|les|des|du|une|pour|avec|sans|dans|est|sont|pas|cette|vos|votre|aucun|aucune|tous|toutes|ajouter|supprimer|choisir|ouvrir|fermer|lancer|valider|enregistrer|annuler|créer|modifier|exporter|importer|rapport|règle|nom|et|ou)\b/i;
  const frLike = (t) => { t = String(t); return t.length > 2 && t.length <= 600 && /[A-Za-zÀ-ÿ]{3}/.test(t) && !/^(https?:|[\w.-]+@|[#.][\w-]+$|\{\{)/.test(t.trim()) && FR_RE.test(t); };
  const NOLAZY = /sidepanel\.html/.test((g.location && g.location.pathname) || '') ? '#msgs, [data-user]' : /qa-alm\.html/.test((g.location && g.location.pathname) || '') ? 'tbody, [data-user]' : '[data-user]';
  // Zones de résultats : seuls les textes d’interface connus (liste source figée) sont traduisibles, jamais une donnée de site ou de ticket.
  let SRCSET = null; const srcSet = () => SRCSET || (SRCSET = new Set([...(g.QA_I18N_SRC || []), ...Object.keys(g.QA_I18N_EN || {})].map((x) => norm(x))));
  let LAZY = true; const lazyTried = new Map(); const lazyFailed = new Set(); const pend = new Map(); let lazyTimer = null; let lazyBatches = 0; let lazySave = null;
  function lazyAdd(core, node, attr) {
    const key = norm(core); if (!key || lazyFailed.has(key) || LANG === 'fr') return;
    const el = node.nodeType === 3 ? node.parentNode : node;
    try { if (el && el.closest && el.closest(NOLAZY) && !(srcSet().has(key) && !el.closest('[data-user]'))) return; if (el && el.closest && el.closest('input, select[multiple]') && node.nodeType !== 3) { /* attributs d’un champ : autorisés */ } } catch (_) { return; }
    let rec = pend.get(key); if (!rec) { const c = (lazyTried.get(key) || 0) + 1; if (c > 2) return; lazyTried.set(key, c); rec = new Set(); pend.set(key, rec); }
    rec.add({ n: node, a: attr });
    if (!lazyTimer) lazyTimer = setTimeout(lazyFlush, 700);
  }
  const aiReady = async () => { try { const o = await chrome.storage.local.get('llm'); const l = o.llm || {}; const p = l.provider || 'anthropic'; if (p === 'custom') return !!l.customBaseUrl && (l.customAuth === 'none' || !!l.customKey); return !!l[p + 'Key']; } catch (_) { return false; } };
  const TCODE = { 'zh-CN': 'zh', 'zh-TW': 'zh-Hant', nb: 'no', fil: 'tl' };
  const LT = {};
  async function localTr(code) {
    if (!g.Translator || typeof g.Translator.create !== 'function') return null;
    if (LT[code] !== undefined) return LT[code];
    const tgt = TCODE[code] || code;
    try {
      const av = await g.Translator.availability({ sourceLanguage: 'fr', targetLanguage: tgt });
      if (av === 'unavailable') return (LT[code] = null);
      const t = await g.Translator.create({ sourceLanguage: 'fr', targetLanguage: tgt });
      return (LT[code] = t);
    } catch (e) { if (!/NotAllowed|activation/i.test(String(e && (e.name + e.message)))) LT[code] = null; return null; }
  }
  async function localBatch(items, code) {
    const t = await localTr(code); if (!t) return null;
    const out = [];
    for (const s of items) { let r = null; try { r = await t.translate(s); } catch (_) { r = null; } out.push(typeof r === 'string' && phKey(r) === phKey(s) && r.trim() ? r : null); }
    return out;
  }
  /** Traduit un lot : IA configurée (via le service worker, qui porte le moteur IA) sinon traducteur local. Retourne un tableau (null = non traduit) ou null. */
  async function engineBatch(items, code) {
    if (await aiReady()) {
      try { const r = await chrome.runtime.sendMessage({ type: 'qa:i18nTr', code, items }); if (r && Array.isArray(r.out)) return r.out; } catch (_) { /* repli local */ }
      if (typeof g.callLLM === 'function') { try { return await translateBatch(items, code); } catch (_) { /* repli local */ } }
    }
    return localBatch(items, code);
  }
  async function lazyFlush() {
    lazyTimer = null; if (LANG === 'fr' || !pend.size) return;
    const code = LANG; const keys = [...pend.keys()].slice(0, 30);
    if (lazyBatches >= 80) { LAZY = false; return; }
    lazyBatches++;
    const nodes = new Map(keys.map((k) => { const v = pend.get(k); pend.delete(k); return [k, v]; }));
    let arr = null; try { arr = await engineBatch(keys, code); } catch (_) { arr = null; }
    if (code !== LANG) return;
    CACHE[code] = CACHE[code] || {}; let got = 0;
    keys.forEach((k, i) => { const v = arr && arr[i]; if (typeof v === 'string' && v.trim() && phKey(v) === phKey(k)) { if (v !== k) { CACHE[code][k] = v; got++; } else lazyFailed.add(k); } else lazyFailed.add(k); });
    if (got) {
      compiled = null; busy = true;
      try { nodes.forEach((set) => set.forEach((r) => { const n = r.n; if (!n || n.isConnected === false) return; if (r.a) { const q = n.__i18na && n.__i18na[r.a]; if (q && n.getAttribute(r.a) === q.t) { const o2 = tr(q.o); if (o2 !== q.t) { n.setAttribute(r.a, o2); n.__i18na[r.a] = o2 !== q.o ? { o: q.o, t: o2 } : null; } } else doAttrs(n); } else { const q = n.__i18n; if (q && q.t === n.data) { const o2 = tr(q.o); if (o2 !== q.t) { n.data = o2; n.__i18n = o2 !== q.o ? { o: q.o, t: o2 } : null; } } else doText(n); } })); } finally { busy = false; }
      clearTimeout(lazySave); lazySave = setTimeout(() => { selfWrite = Date.now(); try { chrome.storage.local.set({ qaI18nCache: CACHE }); } catch (_) { /* hors extension */ } }, 1500);
    }
    if (pend.size && !lazyTimer) lazyTimer = setTimeout(lazyFlush, 400);
  }
  const lazyPending = () => pend.size;

  // ---------- Rapports (HTML / Markdown) et IA ----------
  function trHtml(html) {
    if (LANG === 'fr' || typeof DOMParser === 'undefined') return html;
    try {
      const doc = new DOMParser().parseFromString(html, 'text/html');
      const tw = doc.createTreeWalker(doc.documentElement, 1 | 4);
      const skip = (e) => { for (; e && e.nodeType === 1; e = e.parentNode) if (SKIP.has(e.tagName) || e.getAttribute('translate') === 'no') return true; return false; };
      let n; while ((n = tw.nextNode())) {
        if (n.nodeType === 3) { if (!skip(n.parentNode)) { const o = tr(n.data); if (o !== n.data) n.data = o; } }
        else { for (const a of ATTRS) { const v = n.getAttribute(a); if (v) { const o = tr(v); if (o !== v) n.setAttribute(a, o); } } }
      }
      doc.documentElement.setAttribute('lang', LANG); doc.documentElement.setAttribute('dir', isRtl(LANG) ? 'rtl' : 'ltr');
      return '<!DOCTYPE html>\n' + doc.documentElement.outerHTML;
    } catch (_) { return html; }
  }
  function trText(txt) {
    if (LANG === 'fr') return txt;
    // Une ligne Markdown est traduite en entier, sinon par morceaux (gras, tableaux, tirets cadratins, « libellé : valeur »).
    const part = (x) => { const m = /^(\s*(?:[-*#>]+\s+|\d+\.\s+)?)([\s\S]*?)(\s*)$/.exec(x); const core = m[2]; if (!core) return x; const t = tr(core); return m[1] + (t !== core ? t : core.replace(/^([^:]{2,40} :)(\s+)([\s\S]+)$/, (a, k, sp, v) => { const tk = tr(k); return (tk !== k ? tk : k) + sp + (tr(v) || v); })) + m[3]; };
    return String(txt).split('\n').map((l) => { const w = tr(l); return w.split(/(\*\*[^*]+\*\*|\s\|\s|\s—\s)/).map((q) => { if (/^\*\*[^*]+\*\*$/.test(q)) return '**' + part(q.slice(2, -2)) + '**'; return part(q); }).join(''); }).join('\n');
  }
  function patchDownloads() {
    if (typeof HTMLAnchorElement === 'undefined' || HTMLAnchorElement.prototype.__qaI18n) return;
    const oc = HTMLAnchorElement.prototype.click; HTMLAnchorElement.prototype.__qaI18n = true;
    HTMLAnchorElement.prototype.click = function () {
      const a = this;
      if (LANG !== 'fr' && !a.__i18nDone && a.download && /^blob:/.test(a.href) && /\.(html?|md|markdown|txt)$/i.test(a.download)) {
        fetch(a.href).then((r) => r.blob()).then((b) => b.text().then((t) => {
          const out = /\.html?$/i.test(a.download) ? trHtml(t) : trText(t);
          a.href = URL.createObjectURL(new Blob([out], { type: b.type || 'text/plain' })); a.__i18nDone = true; oc.call(a);
        })).catch(() => { a.__i18nDone = true; oc.call(a); });
        return;
      }
      return oc.call(a);
    };
  }
  /** Consigne ajoutée aux demandes envoyées à l’IA (vide en français). */
  function llmDirective() {
    if (LANG === 'fr') return '';
    const nm = info(LANG)[2];
    return `\n\nLANGUE DE L’OUTIL : ${nm} (${LANG}). Rédige en ${nm} tous les textes destinés à l’utilisateur (constats, descriptions, explications, résumés, titres d’anomalie, messages). Ne traduis jamais : les clés et valeurs d’énumération JSON, les sélecteurs, le code, les URL, ni les libellés et textes affichés par le site testé (ils servent à retrouver les éléments).`;
  }

  // ---------- Stockage, changement de langue ----------
  async function loadStore() {
    try {
      const o = await chrome.storage.local.get(['qaLang', 'qaI18nCache']);
      if (o.qaLang && LANGS.some((l) => l[0] === o.qaLang)) LANG = o.qaLang;
      CACHE = o.qaI18nCache || {};
    } catch (_) { /* hors extension */ }
    compiled = null;
  }
  async function setLang(code) {
    if (!LANGS.some((l) => l[0] === code)) code = 'fr';
    LANG = code; compiled = null;
    try { g.localStorage && g.localStorage.setItem('qaLang', code); } catch (_) { /* stockage indisponible */ }
    try { await chrome.storage.local.set({ qaLang: code }); } catch (_) { /* hors extension */ }
    applyDoc();
    try { document.dispatchEvent(new CustomEvent('qa-lang', { detail: code })); } catch (_) { /* hors page */ }
  }
  const ready = loadStore().then(() => { try { localStorage.setItem('qaLang', LANG); } catch (_) { /* ignoré */ } });
  try {
    chrome.storage.onChanged.addListener((ch, area) => {
      if (area !== 'local') return;
      if (ch.qaLang || ch.qaI18nCache) {
        if (ch.qaI18nCache && !ch.qaLang && Date.now() - selfWrite < 4000) return; // écho de notre propre écriture : CACHE est déjà à jour (le remplacer perdait des entrées et relançait les traductions)
        if (ch.qaLang && ch.qaLang.newValue) LANG = ch.qaLang.newValue;
        if (ch.qaI18nCache) CACHE = ch.qaI18nCache.newValue || {};
        compiled = null; applyDoc();
      }
    });
  } catch (_) { /* hors extension */ }

  // ---------- Packs de langue générés par l’IA ----------
  const srcAll = () => { const set = new Set(); (g.QA_I18N_SRC || []).forEach((s) => set.add(s)); Object.keys(g.QA_I18N_EN || {}).forEach((s) => set.add(s)); (g.QA_I18N_EN_TPL || []).forEach((p) => set.add(p[0])); return [...set]; };
  const srcCore = () => { const set = new Set(); Object.keys(g.QA_I18N_EN || {}).forEach((s) => set.add(s)); (g.QA_I18N_EN_TPL || []).forEach((p) => set.add(p[0])); return [...set]; };
  function missing(code, scope) {
    const have = CACHE[code] || {}; const list = scope === 'all' ? srcAll() : srcCore(); const bi = code === 'en' ? (g.QA_I18N_EN || {}) : {};
    const tplSet = code === 'en' ? new Set((g.QA_I18N_EN_TPL || []).map((p) => p[0])) : null;
    return list.filter((s) => have[s] === undefined && bi[s] === undefined && !(tplSet && tplSet.has(s)));
  }
  function coverage(code) {
    const have = CACHE[code] || {}; const core = srcCore(); const all = srcAll();
    const bi = code === 'en' ? (g.QA_I18N_EN || {}) : {}; const tp = code === 'en' ? new Set((g.QA_I18N_EN_TPL || []).map((p) => p[0])) : new Set(); const hv = (s) => have[s] !== undefined || bi[s] !== undefined || tp.has(s);
    const c = core.filter(hv).length; const a = all.filter(hv).length;
    return { core: c, coreTotal: core.length, all: a, allTotal: all.length };
  }
  const phKey = (s) => (String(s).match(/\{\{[^}]*\}\}|\{\d\}/g) || []).sort().join('|');
  async function translateBatch(items, code) {
    const nm = info(code)[2];
    const system = `Tu es traducteur de logiciel (interface d’une extension de test QA). Traduis chaque chaîne du français vers : ${nm} (${code}). Conserve exactement : les emojis et symboles, les marqueurs {0} {1} {2}, les accolades {{…}}, les noms de produits et sigles (QA007, Jira, Xray, Figma, n8n, Playwright, yopmail, RGAA, WCAG, API, CI, TNR, JSON, CSV, HTML, Markdown, Smoke, axe-core…). Garde un ton concis d’interface. Réponds UNIQUEMENT par un tableau JSON de chaînes, de même longueur et dans le même ordre que l’entrée, sans texte autour.`;
    const r = await g.callLLM(system, [{ role: 'user', content: JSON.stringify(items) }], { maxTokens: 4096, allowProd: true, noLang: true });
    const txt = typeof r === 'string' ? r : (r && (r.text || r.content)) || '';
    const a = txt.indexOf('['); const b = txt.lastIndexOf(']');
    let arr; try { arr = JSON.parse(txt.slice(a, b + 1)); } catch (_) { arr = null; }
    if (!Array.isArray(arr) || arr.length !== items.length || arr.some((x) => typeof x !== 'string')) return null;
    return arr;
  }
  /** Génère / complète le pack de la langue. scope : 'core' (≈2 400 textes d’interface) ou 'all'. */
  async function buildPack(code, opts = {}) {
    if (code === 'fr') return { done: 0, left: 0 };
    const useLocal = opts.engine === 'local';
    if (!useLocal && typeof g.callLLM !== 'function') throw new Error('Modèle IA indisponible dans cette page : lance la traduction depuis les Options.');
    if (!useLocal && typeof g.llmRunStart === 'function') g.llmRunStart();
    const todo = missing(code, opts.scope || 'core'); const size = opts.batch || (useLocal ? 25 : 50); let done = 0; let fail = 0;
    CACHE[code] = CACHE[code] || {};
    for (let i = 0; i < todo.length; i += size) {
      if (opts.signal && opts.signal.aborted) break;
      const chunk = todo.slice(i, i + size);
      const put = (items, arr) => { items.forEach((s, j) => { if (phKey(s) === phKey(arr[j]) && arr[j].trim()) { CACHE[code][s] = arr[j]; done++; } else fail++; }); };
      let arr = null;
      if (useLocal) {
        const r = await localBatch(chunk, code); if (!r) throw new Error('Traducteur local indisponible pour cette langue (Chrome 138 ou plus récent requis).');
        r.forEach((v, j) => { if (v && v !== chunk[j]) { CACHE[code][chunk[j]] = v; done++; } else fail++; });
      } else {
      try { arr = await translateBatch(chunk, code); } catch (e) { if (/401|403|clé|key|Plafond|plafond/i.test(String(e && e.message))) throw e; arr = null; }
      if (arr) put(chunk, arr);
      else { for (const s of chunk) { try { const one = await translateBatch([s], code); if (one) put([s], one); else fail++; } catch (e) { fail++; if (/401|403|Plafond|plafond/i.test(String(e && e.message))) throw e; } } }
      }
      selfWrite = Date.now();
      try { await chrome.storage.local.set({ qaI18nCache: CACHE }); } catch (_) { /* quota ou hors extension */ }
      compiled = null; if (LANG === code) applyDoc();
      if (opts.onProgress) opts.onProgress({ done: Math.min(i + size, todo.length), total: todo.length, ok: done, fail });
    }
    return { done, left: missing(code, opts.scope || 'core').length, fail };
  }
  function exportPack(code) { return JSON.stringify({ qaLangPack: 1, lang: code, name: info(code)[1], strings: CACHE[code] || {} }, null, 1); }
  async function importPack(json) {
    const o = typeof json === 'string' ? JSON.parse(json) : json;
    if (!o || o.qaLangPack !== 1 || !LANGS.some((l) => l[0] === o.lang) || typeof o.strings !== 'object') throw new Error('Ce fichier n’est pas un pack de langue QA007.');
    CACHE[o.lang] = Object.assign(CACHE[o.lang] || {}, o.strings);
    try { await chrome.storage.local.set({ qaI18nCache: CACHE }); } catch (_) { /* hors extension */ }
    compiled = null; if (LANG === o.lang) applyDoc();
    return { lang: o.lang, count: Object.keys(o.strings).length };
  }
  async function clearPack(code) { delete CACHE[code]; try { await chrome.storage.local.set({ qaI18nCache: CACHE }); } catch (_) { /* hors extension */ } compiled = null; if (LANG === code) applyDoc(); }

  /** Lance (en arrière-plan, dans le service worker) la traduction de tous les textes manquants de la langue. */
  async function autoBuild(code, opts) {
    code = code || LANG; if (code === 'fr') return { started: false, why: 'fr' };
    const total = missing(code, 'all').length; if (!total) return { started: false, why: 'complet' };
    if (await aiReady()) { try { const r = await chrome.runtime.sendMessage({ type: 'qa:i18nBuild', code }); return r || { started: false }; } catch (e) { return { started: false, why: String(e && e.message || e) }; } }
    // Pas d’IA configurée : traducteur local de Chrome (page ouverte nécessaire ; le reste est traduit à la volée).
    if (!g.Translator) return { started: false, why: 'noai' };
    if (opts && opts.local === false) return { started: false, why: 'noai-lazy' };
    const t = await localTr(code); if (!t) return { started: false, why: 'noai-local' };
    const prog = (o) => { try { chrome.storage.local.set({ qaLangProg: Object.assign({ code, total, running: true, at: Date.now() }, o) }); } catch (_) { /* hors extension */ } };
    prog({ done: 0, ok: 0, fail: 0 });
    buildPack(code, { scope: 'all', engine: 'local', onProgress: (p) => prog({ done: p.done, ok: p.ok, fail: p.fail }) })
      .then((r) => prog({ running: false, done: total, ok: r.done, fail: r.fail, left: r.left })).catch((e) => prog({ running: false, error: String((e && e.message) || e).slice(0, 200) }));
    return { started: true, total, local: true };
  }
  const stopBuild = () => { try { return chrome.runtime.sendMessage({ type: 'qa:i18nStop' }); } catch (_) { return null; } };

  // ---------- API globale ----------
  g.qaI18n = { translateBatch, aiReady, lazyPending, localAvailable: () => !!g.Translator, LANGS, info, ready, tr, setLang, get lang() { return LANG; }, applyDoc, trHtml, trText, llmDirective, buildPack, autoBuild, stopBuild, missing, coverage, exportPack, importPack, clearPack, isRtl, loadStore };
  g.qaT = tr;
  g.qaLangCode = () => LANG;
  g.qaLangDirective = llmDirective;
  g.qaLoc = () => (LANG === 'en' ? 'en-GB' : LANG);
  if (typeof document !== 'undefined') {
    const start = () => { patchDownloads(); startObserver(); ready.then(() => applyDoc()); };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
  }
})(typeof self !== 'undefined' ? self : globalThis);
