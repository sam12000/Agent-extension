// 🌐 Langue de l'interface + profil d'usage (Options → « 🌐 Langue & contexte d'usage », sélecteur du panneau et du popup).
// • La langue choisie s'applique (1) aux réponses et rapports de l'IA (voir profile.js, ajouté à chaque appel du modèle) et (2) à l'interface :
//   les textes affichés sont traduits par le modèle d'IA configuré, par lots, puis gardés dans ce navigateur (storage « i18n_<langue> ») :
//   la première ouverture d'une langue demande donc une clé IA ; les suivantes réutilisent le cache.
// • Le français (langue d'origine) n'est jamais traduit. Le guide d'utilisation est traduit comme l'interface.
// Dépend de profile.js (QA_LANGS) et de llm.js (callLLM, parseJSON).
(() => {
  if (window.__QA_I18N__ || typeof QA_LANGS === 'undefined') return;
  window.__QA_I18N__ = true;
  const SKIP_TAG = new Set(['SCRIPT', 'STYLE', 'TEXTAREA', 'INPUT', 'CODE', 'PRE', 'NOSCRIPT', 'IFRAME', 'OPTGROUP_X']);
  const ATTRS = ['title', 'placeholder', 'aria-label'];
  const BATCH = 40, MAXLEN = 700;
  let lang = 'fr', cache = {}, dirty = false, pending = new Set(), prio = new Set(), timer = null, busy = false, retryAt = 0, errShown = false, applying = false, obs = null;
  const origText = new WeakMap();   // nœud texte -> { src, out }
  const origAttr = new WeakMap();   // élément -> { attr: { src, out } }

  const store = (k) => chrome.storage.local.get(k);
  const hasLetter = (s) => /\p{L}/u.test(s);
  const eligible = (src) => src.length >= 2 && src.length <= MAXLEN && hasLetter(src) && !/^https?:\/\/\S*$/i.test(src);

  function skipEl(el, attrsOnly) {
    for (let e = el; e && e.nodeType === 1; e = e.parentElement) {
      if ((!attrsOnly && SKIP_TAG.has(e.tagName.toUpperCase())) || e.isContentEditable || e.hasAttribute('data-no-i18n') || e.id === 'uiLangSel' || e.id === 'optLang') return true;
    }
    return false;
  }
  function langName() { return qaLangName(lang); }

  let total = 0, doneN = 0, pill = null;
  function showPill(txt) {
    if (!pill) { pill = document.createElement('div'); pill.setAttribute('data-no-i18n', ''); pill.setAttribute('role', 'status'); pill.style.cssText = 'position:fixed;left:10px;bottom:10px;z-index:99998;background:#1e293b;color:#fff;padding:5px 11px;border-radius:999px;font:12px system-ui;box-shadow:0 2px 10px #0004;pointer-events:none'; document.body.appendChild(pill); }
    pill.textContent = txt;
  }
  function hidePill() { if (pill) { pill.remove(); pill = null; } }
  async function translateBatch(todo) {
    const sys = `You translate the user interface of a software testing tool from French to ${langName()}. Input: a JSON array of UI strings. Output: ONLY a JSON array of the same length and order, each item the translation of the item at the same position. Keep emojis, punctuation, line breaks, placeholders such as {{x}} or {0}, numbers, keyboard keys and product names (QA Agent, Jira, Figma, Xray, Playwright, n8n, yopmail, QA-ALM, WCAG, RGAA, axe) unchanged. Short and natural, as in a real product UI. Never add commentary.`;
    const r = await callLLM(sys, [{ role: 'user', content: JSON.stringify(todo) }], { maxTokens: 6000, noAdapt: true, allowProd: true, noStats: true });
    const txt = typeof r === 'string' ? r : (r && (r.text || r.content)) || '';
    const t0 = String(txt).replace(/^```(?:json)?\s*|\s*```\s*$/g, ''), i0 = t0.indexOf('['), i1 = t0.lastIndexOf(']');
    const out = JSON.parse(i0 >= 0 && i1 > i0 ? t0.slice(i0, i1 + 1) : t0);
    if (Array.isArray(out) && out.length === todo.length) todo.forEach((x, i) => { if (typeof out[i] === 'string' && out[i].trim()) cache[x] = out[i]; });
    else todo.forEach(x => { cache[x] = x; });   // réponse inexploitable : on garde l'original (pas de boucle)
    dirty = true;
  }
  async function flush() {
    timer = null;
    if (busy || lang === 'fr') return;
    if (Date.now() < retryAt) { if (pending.size) timer = setTimeout(flush, retryAt - Date.now() + 50); return; }
    busy = true;
    try {
      if (!(await qaAiConfigured())) { pending.clear(); retryAt = Date.now() + 5000; if (!errShown && lang !== 'en') { errShown = true; notice('🌐 ' + 'Pour traduire l’interface, configure d’abord un modèle d’IA (Options → Modèle d’IA). Les réponses de l’IA suivront ensuite la langue choisie. / Configure an AI model first (Options → AI model) to translate the interface.'); } return; }
      while (pending.size) {
        // les textes visibles d'abord ; 3 lots de 60 en parallèle
        const all = [...pending].filter(x => cache[x] === undefined);
        all.sort((x, y) => (prio.has(y) ? 1 : 0) - (prio.has(x) ? 1 : 0));
        pending.clear();
        if (!all.length) break;
        total += all.length;
        const lots = []; for (let i = 0; i < all.length; i += 60) lots.push(all.slice(i, i + 60));
        let failed = null;
        for (let i = 0; i < lots.length; i += 3) {
          await Promise.all(lots.slice(i, i + 3).map(async (lot) => {
            try { await translateBatch(lot); doneN += lot.length; }
            catch (e) { failed = failed || e; lot.forEach(x => pending.add(x)); }
          }));
          showPill('🌐 ' + doneN + ' / ' + total); scanAll(); await saveCache();
          if (failed) break;
        }
        if (failed) {
          retryAt = Date.now() + 60000;
          if (!errShown) { errShown = true; notice('🌐 Traduction de l’interface indisponible : ' + String(failed && failed.message || failed).slice(0, 160) + ' — Options → Modèle d’IA.'); }
          break;
        }
      }
    } finally { busy = false; if (!pending.size) { total = 0; doneN = 0; hidePill(); } else schedule(); }
  }
  async function saveCache() { if (!dirty) return; dirty = false; try { const own = {}; for (const k in cache) { if (!(lang === 'en' && window.QA_I18N_EN && window.QA_I18N_EN[k] === cache[k])) own[k] = cache[k]; } await chrome.storage.local.set({ ['i18n_' + lang]: own }); } catch (_) { /* quota : le cache se reconstruira */ } }
  function schedule() { if (!timer && pending.size) timer = setTimeout(flush, 250); }

  function notice(msg) {
    const d = document.createElement('div'); d.setAttribute('role', 'status'); d.setAttribute('data-no-i18n', '');
    d.style.cssText = 'position:fixed;left:8px;right:8px;bottom:8px;z-index:99999;background:#1e293b;color:#fff;padding:8px 12px;border-radius:8px;font:12px system-ui;box-shadow:0 2px 10px #0004';
    d.textContent = msg; document.body.appendChild(d); setTimeout(() => d.remove(), 9000);
  }

  const norm = (s) => s.replace(/[\u00a0\u202f\u2009]/g, ' ').replace(/\s+/g, ' ').replace(/[’‘]/g, "'").trim();
  let ncache = {};
  let ncnum = {}, fragList = null;
  const NUMRE = /\d+(?:[.,]\d+)?/g;
  function numLook(s) {
    if (!/\d/.test(s)) return undefined;
    const nums = s.match(NUMRE) || []; const tpl = norm(s).replace(NUMRE, '#'); const v = ncnum[tpl];
    if (v === undefined) return undefined;
    let i = 0; return v.replace(/#/g, () => (i < nums.length ? nums[i++] : '#'));
  }
  /** Phrases à trous : remplace les fragments connus (les plus longs d'abord) ; sert aux messages et rapports composés. */
  function fragTr(s) {
    const F = (window.QA_I18N_EN_FRAG && lang === 'en') ? window.QA_I18N_EN_FRAG : null; if (!F) return undefined;
    if (!/[éèêàùçôîûœ]|\b(le|la|les|des|du|une|et|ou|pour|dans|sur|avec|est|sont|pas|non|aucun|aucune|attendu|lancer|ajouter|ouvrir|de|type|violation)\b|\(s\)/i.test(s)) return undefined;
    if (!fragList) fragList = Object.keys(F).sort((a, b) => b.length - a.length);
    let out = s, hit = false;
    for (const k of fragList) { if (k.length <= out.length && out.indexOf(k) >= 0) { out = out.split(k).join(F[k]); hit = true; } }
    return hit ? out : undefined;
  }
  const look0 = (src) => { let v = cache[src]; if (v !== undefined) return v; v = ncache[norm(src)]; if (v !== undefined) return v; v = numLook(src); if (v !== undefined) return v; return fragTr(src); };
  /** Même recherche, puis sans les pictogrammes / puces / signes qui précèdent ou suivent le texte (« 📍 Localiser », « Corriger : »). */
  const look = (src) => {
    let v = look0(src); if (v !== undefined) return v;
    const m = src.match(/^([^A-Za-zÀ-ÿ0-9]*)([\s\S]*?)([^A-Za-zÀ-ÿ0-9…)»]*)$/);
    if (m && m[1] && src.length - m[1].length >= 2) { const w = look0(src.slice(m[1].length)); if (w !== undefined) return m[1] + w; }   // puce / pictogramme seulement devant (garde le point final)
    if (m && m[2] && (m[1] || m[3]) && m[2].length >= 2) { const w = look0(m[2]); if (w !== undefined) return m[1] + w + m[3]; }
    return undefined;
  };
  function lead(s) { return (s.match(/^\s*/) || [''])[0]; }
  function trail(s) { return (s.match(/\s*$/) || [''])[0]; }
  function handleText(n) {
    const cur = n.nodeValue; if (!cur || !cur.trim()) return;
    let rec = origText.get(n);
    if (rec && cur === rec.out && rec.done) return;           // déjà traité par nous
    const src = cur.trim(); if (!eligible(src)) return;
    if (!rec || cur !== rec.out) { rec = { src, out: cur, done: false }; origText.set(n, rec); }
    const tr = look(src);
    if (tr !== undefined) { rec.done = true; if (tr !== src) { const v = lead(cur) + tr + trail(cur); rec.out = v; n.nodeValue = v; } }
    else { pending.add(src); try { const r = n.parentElement && n.parentElement.getBoundingClientRect(); if (r && r.bottom > 0 && r.top < innerHeight && r.width > 0) prio.add(src); } catch (_) {} }
  }
  function handleAttrs(el) {
    if (el.nodeType !== 1) return;
    let rec = origAttr.get(el);
    for (const a of ATTRS) {
      const cur = el.getAttribute(a); if (!cur) continue;
      if (rec && rec[a] && rec[a].out === cur && rec[a].done) continue;
      const src = cur.trim(); if (!eligible(src)) continue;
      rec = rec || {}; if (!rec[a] || rec[a].out !== cur) { rec[a] = { src, out: cur, done: false }; origAttr.set(el, rec); }
      const tr = look(src);
      if (tr !== undefined) { rec[a].done = true; if (tr !== src) { rec[a].out = tr; el.setAttribute(a, tr); } } else pending.add(src);
    }
  }
  function scan(root) {
    if (lang === 'fr' || !root) return;
    applying = true;
    try {
      if (root.nodeType === 3) { if (!skipEl(root.parentElement)) handleText(root); }
      else if (root.nodeType === 1 && !skipEl(root)) {
        const w = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, null);
        let n = root;
        handleAttrs(root);
        while ((n = w.nextNode())) {
          if (n.nodeType === 1) { if (!skipEl(n, true)) handleAttrs(n); }
          else if (!skipEl(n.parentElement)) handleText(n);
        }
      }
    } finally { applying = false; }
    schedule();
  }
  function scanAll() { if (document.body) scan(document.body); }

  function startObserver() {
    if (obs) return;
    obs = new MutationObserver((ms) => {
      if (applying || lang === 'fr') return;
      for (const m of ms) {
        if (m.type === 'childList') m.addedNodes.forEach(n => scan(n));
        else if (m.type === 'characterData') scan(m.target);
        else if (m.type === 'attributes') { if (!skipEl(m.target, true)) { applying = true; try { handleAttrs(m.target); } finally { applying = false; } schedule(); } }
      }
    });
    obs.observe(document.documentElement, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  }

  function applyDir() {
    const info = qaLangInfo(lang);
    document.documentElement.lang = lang === 'fr' ? 'fr' : lang;
    document.documentElement.dir = info.rtl ? 'rtl' : 'ltr';
  }

  async function activate(code) {
    lang = code || 'fr'; applyDir();
    { const ol = document.getElementById('optLang'); if (ol) { const v = ol.value; fillSelect(ol, v); } }
    if (lang === 'fr') return;
    const r = await store('i18n_' + lang); cache = Object.assign({}, r['i18n_' + lang] || {}, lang === 'en' && window.QA_I18N_EN ? window.QA_I18N_EN : {});   // anglais : dictionnaire intégré, sans IA
    ncache = {}; ncnum = {}; fragList = null; for (const k in cache) { const nk = norm(k); if (!(nk in ncache)) ncache[nk] = cache[k]; if (/\d/.test(nk)) { const tk = nk.replace(NUMRE, '#'); if (tk !== nk && !(tk in ncnum) && (cache[k].match(NUMRE) || []).length === (nk.match(NUMRE) || []).length) ncnum[tk] = cache[k].replace(NUMRE, '#'); } }
    if (lang === 'en' || cache[document.title]) { const tt = look(document.title); if (tt) document.title = tt; }
    startObserver(); scanAll(); hintSync();
  }
  /** Le texte « replié, clic pour déplier » vient d'un pseudo-élément CSS : on le lit dans un span caché traduit comme le reste. */
  function hintSync() {
    const el = document.getElementById('qaFoldHint'); if (!el) return;
    const set = () => { const v = (el.textContent || '').trim(); if (v) document.documentElement.style.setProperty('--qa-fold-hint', JSON.stringify(' · ' + v)); };
    set(); if (!el.__qaHint) { el.__qaHint = 1; try { new MutationObserver(set).observe(el, { childList: true, characterData: true, subtree: true }); } catch (_) {} }
  }

  /** Change la langue (interface + IA). Retour au français = rechargement de la page (les textes d'origine reviennent). */
  async function setLang(code) {
    const prev = lang;
    await chrome.storage.local.set({ uiLang: code }); if (typeof qaInvalidateProfile === 'function') qaInvalidateProfile();
    if (code === 'fr' || prev !== 'fr') { location.reload(); return; }
    errShown = false; retryAt = 0; await activate(code);
  }
  window.qaSetLang = setLang;
  window.qaUiLang = () => lang;

  /** Traduit un document généré (rapport HTML, Markdown, texte) dans la langue choisie ; le français est rendu tel quel. */
  window.qaTrDoc = async function (content, type) {
    if (lang === 'fr' || typeof content !== 'string' || !content) return content;
    const ty = String(type || '');
    const isHtml = /html/i.test(ty) || /^\s*<(!doctype|html)/i.test(content);
    if (!isHtml && !/^text\/(plain|markdown)|markdown/i.test(ty)) return content;
    const miss = new Set(), tasks = [];
    const tr1 = (s) => { const k = s.trim(); if (!eligible(k) || !/\p{L}/u.test(k)) return null; const v = look(k); if (v === undefined) { miss.add(k); return { k }; } return { k, v }; };
    const fixLine = (line) => { const m = line.match(/^(\s*(?:#{1,6}\s+|[-*]\s+|\d+\.\s+|>\s+)?)([\s\S]*?)(\s*)$/); const lead = m[1], core = m[2], tail = m[3]; if (!core) return () => line;
      const whole = line.trim(); if (whole !== core && eligible(whole)) { const w = look(whole); if (w !== undefined) { const l0 = (line.match(/^\s*/) || [''])[0], t0 = (line.match(/\s*$/) || [''])[0]; return () => l0 + w + t0; } }
      if (core.indexOf('|') >= 0) { const cells = core.split('|').map(c => ({ c, r: tr1(c) })); return () => lead + cells.map(x => { if (!x.r) return x.c; const v = x.r.v !== undefined ? x.r.v : (cache[x.r.k] !== undefined ? cache[x.r.k] : x.r.k); const l = (x.c.match(/^\s*/) || [''])[0], rt = (x.c.match(/\s*$/) || [''])[0]; return l + v + rt; }).join('|') + tail; }
      const r = tr1(core); return () => { if (!r) return line; const v = r.v !== undefined ? r.v : (cache[r.k] !== undefined ? cache[r.k] : r.k); return lead + v + tail; }; };
    const textFix = (s) => { if (s.indexOf('\n') >= 0) { const fs = s.split('\n').map(fixLine); return () => fs.map(f => f()).join('\n'); } const f = fixLine(s); return f; };
    let doc = null; const nodes = [];
    if (isHtml) {
      doc = new DOMParser().parseFromString(content, 'text/html');
      const w = doc.createTreeWalker(doc.documentElement, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT); let n;
      while ((n = w.nextNode())) {
        if (n.nodeType === 3) { const tg = n.parentElement && n.parentElement.tagName; if (tg === 'SCRIPT' || tg === 'STYLE') continue; if (n.nodeValue.trim()) nodes.push([n, textFix(n.nodeValue)]); }
        else for (const a of ['title', 'alt', 'placeholder', 'aria-label']) { const v = n.getAttribute(a); if (v && v.trim()) nodes.push([{ el: n, a }, textFix(v)]); }
      }
    }
    const plain = isHtml ? null : textFix(content);
    if (miss.size && lang !== 'en' && (await qaAiConfigured())) {
      const all = [...miss].filter(x => cache[x] === undefined);
      for (let i = 0; i < all.length; i += 60) { try { await translateBatch(all.slice(i, i + 60)); } catch (_) { break; } }
      try { await saveCache(); } catch (_) {}
    }
    if (!isHtml) return plain();
    for (const [n, f] of nodes) { const v = f(); if (n.nodeType === 3) n.nodeValue = v; else n.el.setAttribute(n.a, v); }
    doc.documentElement.setAttribute('lang', lang);
    return '<!DOCTYPE html>\n' + doc.documentElement.outerHTML;
  };

  /** Remplit un <select> avec toutes les langues (« Autre langue… » = saisie libre dans les Options). */
  function fillSelect(sel, cur, compact) {
    sel.textContent = '';
    let dn = null; if (lang !== 'fr') { try { dn = new Intl.DisplayNames([lang, 'en'], { type: 'language' }); } catch (_) { try { dn = new Intl.DisplayNames(['en'], { type: 'language' }); } catch (__) {} } }
    const gloss = (l) => { if (!dn) return l[1]; try { return dn.of(l[0]) || l[1]; } catch (_) { return l[1]; } };   // 3.190.6 : nom de la langue dans la langue de l'interface
    for (const l of QA_LANGS) { const o = document.createElement('option'); o.value = l[0]; const g = gloss(l); o.textContent = compact ? l[2] : l[2] + (l[2] !== g ? ' — ' + g : ''); sel.appendChild(o); }
    if (cur && !QA_LANGS.some(l => l[0] === cur)) { const o = document.createElement('option'); o.value = cur; o.textContent = cur; sel.appendChild(o); }
    sel.value = cur || 'fr';
  }

  // ---- Options : bloc « Langue & contexte d'usage »
  async function mountOptions() {
    const box = document.getElementById('i18nBox'); if (!box || box.dataset.ready) return; box.dataset.ready = '1'; box.textContent = '';
    const p = await qaGetProfile();
    const grp = box;
    const mk = (tag, txt, attrs) => { const e = document.createElement(tag); if (txt) e.textContent = txt; Object.assign(e, attrs || {}); return e; };
    const lab = (t, f) => { const l = mk('label', t); l.htmlFor = f; return l; };
    const small = (t) => mk('small', t);
    // langue
    const sel = mk('select', '', { id: 'optLang' }); fillSelect(sel, p.lang);
    const other = mk('input', '', { id: 'optLangOther', type: 'text', placeholder: 'Autre langue (ex. Occitan, Klingon…)' }); other.style.marginTop = '6px';
    const lmsg = mk('small', '', {}); lmsg.id = 'optLangMsg';
    grp.append(lab('Langue de l’interface et des réponses de l’IA', 'optLang'), sel, other,
      small('Les cas de test, constats et rapports rédigés par l’IA suivent cette langue. L’interface et le guide d’utilisation sont traduits : l’anglais est intégré (sans IA) ; les autres langues utilisent le modèle d’IA configuré (clé requise la première fois, puis mise en cache dans ce navigateur). Le français est la langue d’origine, sans traduction.'), lmsg);
    sel.addEventListener('change', async () => { lmsg.textContent = '⏳ …'; await setLang(sel.value); lmsg.textContent = '✔'; });
    other.addEventListener('change', async () => { const v = other.value.trim().slice(0, 40); if (!v) return; await setLang(v); });
    // profil
    const kind = mk('select', '', { id: 'optKind' });
    QA_PRODUCT_KINDS.forEach(k => { const o = mk('option', k[1]); o.value = k[0]; kind.appendChild(o); }); kind.value = p.kind;
    const name = mk('input', '', { id: 'optProdName', type: 'text', placeholder: 'ex. Mon application (facultatif)', value: p.name });
    const desc = mk('textarea', '', { id: 'optProdDesc', rows: 4, style: 'width:100%;box-sizing:border-box;', placeholder: 'Contexte utile aux agents : public visé, vocabulaire métier, parcours clés, règles de gestion, particularités (facultatif)' }); desc.value = p.desc;
    const pmsg = mk('small', '', {});
    const hr = mk('hr'); hr.style.margin = '14px 0';
    grp.append(hr, lab('Type de produit testé', 'optKind'), kind, lab('Nom du produit (facultatif)', 'optProdName'), name, lab('Description / contexte métier (facultatif)', 'optProdDesc'), desc,
      small('Ces informations restent dans ce navigateur et sont seulement ajoutées aux consignes envoyées au modèle d’IA que tu as choisi. Elles adaptent les agents à ton activité (e-commerce, SaaS, intranet, santé, éducation…) sans modifier les prompts d’origine.'), pmsg);
    const save = async () => {
      qaInvalidateProfile();
      await chrome.storage.local.set({ qaProfile: { kind: kind.value, name: name.value.trim(), desc: desc.value.trim() } });
      qaInvalidateProfile(); pmsg.textContent = '✔ Enregistré'; setTimeout(() => { pmsg.textContent = ''; }, 2500);
    };
    [kind, name, desc].forEach(e => e.addEventListener('change', save));
  }

  // ---- Panneau / popup / QA-ALM : petit sélecteur 🌐
  function mountPicker() {
    const host = document.querySelector('body > header') || document.querySelector('header'); if (!host || document.getElementById('uiLangSel')) return;
    const sel = document.createElement('select'); sel.id = 'uiLangSel'; sel.title = 'Langue de l’interface et des réponses de l’IA / Language'; sel.setAttribute('aria-label', 'Language');
    sel.style.cssText = 'border:0;border-radius:6px;font-size:11px;padding:2px;width:88px;flex:0 0 auto'; fillSelect(sel, lang, true);
    sel.addEventListener('change', () => setLang(sel.value));
    (host.querySelector('.hl-row') || host).appendChild(sel);
  }

  (async () => {
    try {
      const r = await store('uiLang'); const code = r.uiLang || 'fr';
      if (code !== 'fr') await activate(code); else applyDir();
      if (document.body && document.body.classList.contains('opt-page')) await mountOptions();
      else if (!/guide\.html$/.test(location.pathname)) mountPicker();
      if (lang !== 'fr') scanAll();
    } catch (e) { console.warn('i18n :', e); }
  })();
})();
