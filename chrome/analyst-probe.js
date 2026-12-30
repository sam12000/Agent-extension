// 🔬 Analyste — sonde PASSIVE injectée dans la page testée (monde « MAIN »).
// Elle écoute seulement : appels fetch / XHR (méthode, chemin, statut, durée, message d'erreur du service), erreurs JavaScript,
// erreurs de chargement de fichiers, console, clics (description de l'élément), formulaires (validité, jamais les valeurs),
// messages d'alerte affichés, navigation, tâches longues. Elle ne modifie ni les requêtes ni les réponses.
// Jamais enregistrés : valeurs saisies, mots de passe, en-têtes, cookies, corps des requêtes (seulement les NOMS des champs JSON),
// valeurs des paramètres d'URL. Les e-mails, jetons, JWT et numéros longs sont masqués avant tout stockage.
// Ces fonctions sont sérialisées par chrome.scripting.executeScript : chacune doit rester autonome (aucune variable externe).

function anaProbeInstall() {
  if (window.__qaAna && window.__qaAna.v === 1) return { ok: true, already: true, inst: window.__qaAna.inst };
  const A = window.__qaAna = { v: 1, ev: [], n: 0, inst: Math.random().toString(36).slice(2, 8), orig: {}, off: [] };
  const MAX = 900;
  const scrub = (s, n) => {
    s = String(s == null ? '' : s)
      .replace(/eyJ[\w-]{8,}\.[\w-]{8,}\.[\w-]{4,}/g, '<jwt>')
      .replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, (m) => (/yopmail/i.test(m) ? m : '<e-mail>'))
      .replace(/\b[A-Za-z0-9_-]{32,}\b/g, '<jeton>')
      .replace(/\b(?:\d[ -]?){13,19}\b/g, '<n°>');
    return n ? s.slice(0, n) : s;
  };
  const push = (e) => { e.ts = Date.now(); e.i = A.n++; A.ev.push(e); if (A.ev.length > MAX) A.ev.shift(); };
  const cu = (u) => {
    try { const x = new URL(u, location.href); return { url: x.origin + x.pathname, q: [...x.searchParams.keys()].slice(0, 8).join(','), host: x.host, same: x.origin === location.origin }; }
    catch (_) { return { url: scrub(u, 200), q: '', host: '', same: true }; }
  };
  const INTER = 'a,button,input,select,textarea,summary,label,[role=button],[role=link],[role=tab],[role=menuitem],[role=checkbox],[role=switch],[onclick],[tabindex]';
  const path = (el) => {
    const parts = []; let n = el;
    for (let d = 0; n && n.nodeType === 1 && d < 4; d++, n = n.parentElement) {
      let s = n.tagName.toLowerCase();
      if (n.id) { parts.unshift(s + '#' + (window.CSS && CSS.escape ? CSS.escape(n.id) : n.id)); break; }
      const c = [...n.classList].filter((x) => x.length < 30).slice(0, 2); if (c.length) s += '.' + c.join('.');
      parts.unshift(s);
    }
    return parts.join(' > ');
  };
  const label = (el) => {
    const t = el.tagName.toLowerCase();
    const v = el.getAttribute('aria-label') || el.getAttribute('title') || el.getAttribute('alt') || '';
    if (t === 'input' || t === 'textarea' || t === 'select') {
      const id = el.id && document.querySelector('label[for="' + (window.CSS && CSS.escape ? CSS.escape(el.id) : el.id) + '"]');
      return scrub(v || (id && id.textContent) || el.placeholder || el.name || el.type || '', 50).trim();
    }
    return scrub((v || el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim(), 50);
  };
  const desc = (el) => {
    if (!el || el.nodeType !== 1) return null;
    return { tag: el.tagName.toLowerCase(), sel: path(el), text: label(el), role: el.getAttribute('role') || '', type: el.type || '', name: scrub(el.name || '', 40), dis: !!(el.disabled || el.getAttribute('aria-disabled') === 'true') };
  };
  const intern = (el) => (el && el.closest ? el.closest(INTER) : null);
  const on = (t, ev, fn, cap) => { t.addEventListener(ev, fn, cap); A.off.push(() => t.removeEventListener(ev, fn, cap)); };

  // ---- fetch (passe-plat : la promesse d'origine est rendue telle quelle, la lecture se fait sur un clone, à part) ----
  const readInto = (rec, ct, text) => {
    rec.size = text.length;
    if (rec.st >= 400) rec.err = scrub(text.replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim(), 300);
    else if (/json/i.test(ct)) {
      try {
        const j = JSON.parse(text);
        rec.empty = j == null || (Array.isArray(j) && !j.length) || (typeof j === 'object' && !Array.isArray(j) && !Object.keys(j).length);
        if (j && typeof j === 'object' && !Array.isArray(j)) rec.keys = Object.keys(j).slice(0, 10).join(',');
        if (Array.isArray(j)) rec.len = j.length;
        if (j && typeof j === 'object' && !Array.isArray(j)) {
          const bad = j.success === false || j.ok === false || /^(error|ko|fail(ed)?)$/i.test(String(j.status || '')) || (j.error != null && j.error !== false && j.error !== '') || (Array.isArray(j.errors) && j.errors.length);
          if (bad && rec.st >= 200 && rec.st < 300) rec.errbody = scrub(String(j.message || (typeof j.error === 'string' ? j.error : '') || (j.errors && j.errors[0] && (j.errors[0].message || j.errors[0])) || 'erreur annoncée'), 120);
          const arr = ['items', 'data', 'results', 'list', 'products', 'content'].map((k) => j[k]).find(Array.isArray); const tot = [j.total, j.count, j.totalCount, j.total_count].find((v) => typeof v === 'number');
          if (arr) rec.len = arr.length; if (tot != null) rec.total = tot;
        }
      } catch (_) { rec.badjson = true; }
    } else if (/html/i.test(ct) && /^\s*</.test(text)) rec.html = true;
  };
  if (typeof window.fetch === 'function') {
    const of = window.fetch; A.orig.fetch = of;
    window.fetch = function (input, init) {
      const t0 = performance.now();
      let m = 'GET', u = '';
      try { m = String((init && init.method) || (input && input.method) || 'GET').toUpperCase(); u = typeof input === 'string' ? input : (input && input.url) || String(input); } catch (_) { /* ignoré */ }
      const c = cu(u), rec = { k: 'net', via: 'fetch', m, url: c.url, q: c.q, host: c.host, same: c.same };
      try { if (init && typeof init.body === 'string' && /^\s*[{[]/.test(init.body)) { const j = JSON.parse(init.body); rec.rk = Array.isArray(j) ? '[…]' : Object.keys(j).slice(0, 12).join(','); } } catch (_) { /* corps non JSON */ }
      const p = of.apply(this, arguments);
      p.then((res) => {
        rec.st = res.status; rec.ms = Math.round(performance.now() - t0); rec.red = !!res.redirected;
        const ct = (res.headers.get('content-type') || ''); rec.ct = ct.slice(0, 60);
        const len = +(res.headers.get('content-length') || 0);
        if (/event-stream/i.test(ct) || len > 600000 || (res.status < 400 && !/json|html/i.test(ct))) { push(rec); return; }
        let cl = null; try { cl = res.clone(); } catch (_) { cl = null; }
        if (!cl) { push(rec); return; }
        Promise.resolve().then(() => cl.text()).then((tx) => { try { readInto(rec, ct, tx); } catch (_) { /* ignoré */ } push(rec); }, () => push(rec));
      }, (err) => { rec.st = 0; rec.ms = Math.round(performance.now() - t0); rec.err = scrub(err && err.message, 200); push(rec); });
      return p;
    };
  }
  // ---- XMLHttpRequest ----
  try {
    const XP = XMLHttpRequest.prototype, oo = XP.open, os = XP.send; A.orig.xo = oo; A.orig.xs = os;
    XP.open = function (m, u) { try { this.__qa = { m: String(m || 'GET').toUpperCase(), u: String(u) }; } catch (_) { /* ignoré */ } return oo.apply(this, arguments); };
    XP.send = function (body) {
      const x = this, q = x.__qa;
      if (q) {
        const t0 = performance.now(), c = cu(q.u), rec = { k: 'net', via: 'xhr', m: q.m, url: c.url, q: c.q, host: c.host, same: c.same };
        try { if (typeof body === 'string' && /^\s*[{[]/.test(body)) { const j = JSON.parse(body); rec.rk = Array.isArray(j) ? '[…]' : Object.keys(j).slice(0, 12).join(','); } } catch (_) { /* ignoré */ }
        let done = false;
        const fin = (why) => {
          if (done) return; done = true; rec.st = x.status || 0; rec.ms = Math.round(performance.now() - t0);
          if (why) rec.err = why;
          try {
            const ct = x.getResponseHeader('content-type') || ''; rec.ct = ct.slice(0, 60);
            if (x.status && (x.responseType === '' || x.responseType === 'text')) { const tx = String(x.responseText || ''); if (tx.length < 600000) readInto(rec, ct, tx); }
          } catch (_) { /* ignoré */ }
          push(rec);
        };
        x.addEventListener('loadend', () => fin(x.status ? '' : 'échec réseau'));
        x.addEventListener('timeout', () => { rec.timeout = true; fin('délai dépassé'); });
      }
      return os.apply(this, arguments);
    };
  } catch (_) { /* XHR indisponible */ }

  // ---- erreurs ----
  on(window, 'error', (e) => {
    const t = e.target;
    if (t && t !== window && t.tagName) {
      const src = t.src || t.href || ''; push({ k: 'res', tag: t.tagName.toLowerCase(), url: cu(src).url, same: cu(src).same });
    } else {
      push({ k: 'js', msg: scrub(e.message, 300), file: cu(e.filename || '').url, line: e.lineno || 0, col: e.colno || 0, stack: scrub((e.error && e.error.stack) || '', 600) });
    }
  }, true);
  on(window, 'unhandledrejection', (e) => {
    const r = e.reason; push({ k: 'rej', msg: scrub((r && (r.message || r)) || 'promesse rejetée', 300), stack: scrub((r && r.stack) || '', 600) });
  });
  on(document, 'securitypolicyviolation', (e) => { push({ k: 'csp', dir: e.violatedDirective, blocked: cu(e.blockedURI || '').url }); });
  ['error', 'warn'].forEach((lvl) => {
    const o = console[lvl]; if (typeof o !== 'function') return; A.orig['c' + lvl] = o;
    console[lvl] = function () {
      try {
        const a = [...arguments].map((x) => (x instanceof Error ? (x.message + ' ' + String(x.stack || '').split('\n')[1] || '') : (typeof x === 'object' ? (() => { try { return JSON.stringify(x).slice(0, 200); } catch (_) { return '[objet]'; } })() : String(x))));
        push({ k: 'con', lvl, msg: scrub(a.join(' '), 300) });
      } catch (_) { /* ignoré */ }
      return o.apply(this, arguments);
    };
  });

  // ---- actions de la personne ----
  on(document, 'click', (e) => {
    const t = e.target && e.target.nodeType === 1 ? e.target : null; if (!t || t.id === 'qa-ana-ctl') return;
    const el = intern(t) || t; const rec = { k: 'click', el: desc(el), inter: !!intern(t), x: Math.round(e.clientX), y: Math.round(e.clientY), trusted: !!e.isTrusted };
    try {
      // éléments cliquables sous le point : si le clic est tombé sur un calque non interactif, le dire
      const stack = document.elementsFromPoint(e.clientX, e.clientY).slice(0, 6);
      const under = stack.map(intern).find((x) => x && x !== intern(t));
      if (!rec.inter && under) { rec.cov = desc(t); rec.under = desc(under); }
      const cs = getComputedStyle(t); if (cs.pointerEvents === 'none') rec.pe = true;
    } catch (_) { /* ignoré */ }
    push(rec);
  }, true);
  const field = (e, k) => { const t = e.target; if (!t || t.nodeType !== 1 || !/^(INPUT|SELECT|TEXTAREA)$/.test(t.tagName)) return; push({ k, el: desc(t), valid: t.validity ? t.validity.valid : null, vmsg: scrub(t.validationMessage || '', 120), empty: !String(t.value || '').length }); };
  on(document, 'change', (e) => field(e, 'input'), true);
  on(document, 'invalid', (e) => field(e, 'invalid'), true);
  on(document, 'submit', (e) => {
    const f = e.target; let bad = 0; try { bad = [...f.elements].filter((x) => x.willValidate && x.validity && !x.validity.valid).length; } catch (_) { /* ignoré */ }
    push({ k: 'submit', form: desc(f), bad, defaultPrevented: !!e.defaultPrevented });
  }, true);

  // ---- ce que la page affiche : messages d'alerte / d'erreur, volume de changements ----
  try {
    let added = 0, removed = 0, timer = 0, alerts = [];
    const ALERT = '[role=alert],[aria-live=assertive],.alert,.error,.errors,.toast,.snackbar,.notification,.invalid-feedback,.message-error,[class*=error],[class*=toast],[class*=alert]';
    const mo = new MutationObserver((list) => {
      for (const m of list) {
        added += m.addedNodes.length; removed += m.removedNodes.length;
        m.addedNodes.forEach((n) => {
          if (n.nodeType !== 1) return;
          const hit = n.matches && n.matches(ALERT) ? n : (n.querySelector && n.querySelector(ALERT));
          const tx = hit && (hit.innerText || hit.textContent || '').replace(/\s+/g, ' ').trim();
          if (tx && tx.length > 2 && tx.length < 300) alerts.push({ text: scrub(tx, 160), sel: path(hit) });
        });
      }
      if (!timer) timer = setTimeout(() => { timer = 0; if (added || removed) push({ k: 'dom', add: added, rem: removed }); alerts.slice(0, 3).forEach((a) => push({ k: 'alert', text: a.text, sel: a.sel })); added = removed = 0; alerts = []; }, 250);
    });
    mo.observe(document.documentElement, { childList: true, subtree: true }); A.off.push(() => mo.disconnect());
  } catch (_) { /* ignoré */ }

  // ---- navigation, réseau, charge ----
  const nav = (type) => push({ k: 'nav', type, to: location.pathname });
  on(window, 'popstate', () => nav('popstate')); on(window, 'hashchange', () => nav('hash')); on(window, 'pagehide', () => nav('pagehide'));
  on(window, 'offline', () => push({ k: 'net-state', state: 'hors ligne' })); on(window, 'online', () => push({ k: 'net-state', state: 'en ligne' }));
  ['pushState', 'replaceState'].forEach((fn) => { const o = history[fn]; A.orig['h' + fn] = o; history[fn] = function () { const r = o.apply(this, arguments); nav('spa'); return r; }; });
  try { const po = new PerformanceObserver((l) => l.getEntries().forEach((x) => push({ k: 'lt', d: Math.round(x.duration) }))); po.observe({ type: 'longtask', buffered: false }); A.off.push(() => po.disconnect()); } catch (_) { /* non supporté */ }
  push({ k: 'probe', rs: document.readyState });
  on(document, 'DOMContentLoaded', () => push({ k: 'load', rs: 'interactive' })); on(window, 'load', () => push({ k: 'load', rs: 'complete' }));
  return { ok: true, inst: A.inst };
}

/** Lit les événements nouveaux depuis le curseur `from` (sans les effacer). */
function anaProbePull(from) {
  const A = window.__qaAna; if (!A) return { ok: false };
  return { ok: true, inst: A.inst, n: A.n, ev: A.ev.filter((e) => e.i >= from), url: location.href, title: document.title };
}

/** Remet la page comme avant (fetch, XHR, console, historique et écouteurs d'origine). */
function anaProbeStop() {
  const A = window.__qaAna; if (!A) return { ok: true };
  try { if (A.orig.fetch && window.fetch !== A.orig.fetch) window.fetch = A.orig.fetch; } catch (_) { /* ignoré */ }
  try { if (A.orig.xo) XMLHttpRequest.prototype.open = A.orig.xo; if (A.orig.xs) XMLHttpRequest.prototype.send = A.orig.xs; } catch (_) { /* ignoré */ }
  ['error', 'warn'].forEach((l) => { try { if (A.orig['c' + l]) console[l] = A.orig['c' + l]; } catch (_) { /* ignoré */ } });
  ['pushState', 'replaceState'].forEach((f) => { try { if (A.orig['h' + f]) history[f] = A.orig['h' + f]; } catch (_) { /* ignoré */ } });
  A.off.forEach((f) => { try { f(); } catch (_) { /* ignoré */ } });
  delete window.__qaAna; return { ok: true };
}

/** Photographie de la page SANS rien modifier : ressources en échec, images cassées, calques plein écran, état d'un élément (sélecteur CSS). */
async function anaPageScan(sel) {
  const out = { url: location.href, title: document.title, rs: document.readyState, res: [], imgs: [], overlays: [], el: null, nav: null, https: location.protocol === 'https:', mixed: [] };
  const scrub = (s, n) => String(s == null ? '' : s).replace(/eyJ[\w-]{8,}\.[\w-]{8,}\.[\w-]{4,}/g, '<jwt>').replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, (m) => (/yopmail/i.test(m) ? m : '<e-mail>')).replace(/\b[A-Za-z0-9_-]{32,}\b/g, '<jeton>').slice(0, n || 400);
  const cu = (u) => { try { const x = new URL(u, location.href); return { url: x.origin + x.pathname, same: x.origin === location.origin }; } catch (_) { return { url: scrub(u, 200), same: true }; } };
  try {
    const nv = performance.getEntriesByType('navigation')[0];
    if (nv) out.nav = { st: nv.responseStatus || 0, ttfb: Math.round(nv.responseStart - nv.requestStart), dcl: Math.round(nv.domContentLoadedEventEnd), load: Math.round(nv.loadEventEnd), type: nv.type };
    performance.getEntriesByType('resource').forEach((r) => {
      const st = r.responseStatus || 0, c = cu(r.name);
      if (st >= 400 || r.duration > 4000) out.res.push({ url: c.url, same: c.same, st, ms: Math.round(r.duration), kind: r.initiatorType });
      if (out.https && /^http:/i.test(r.name)) out.mixed.push(c.url);
    });
    out.res = out.res.slice(0, 30);
  } catch (_) { /* Resource Timing indisponible */ }
  try { document.querySelectorAll('img').forEach((im) => { if (im.complete && im.naturalWidth === 0 && (im.currentSrc || im.src)) out.imgs.push(cu(im.currentSrc || im.src).url); }); out.imgs = out.imgs.slice(0, 15); } catch (_) { /* ignoré */ }
  try {
    const vw = innerWidth, vh = innerHeight;
    [...document.querySelectorAll('body *')].forEach((e) => {
      const cs = getComputedStyle(e); if (cs.position !== 'fixed' && cs.position !== 'absolute') return;
      const r = e.getBoundingClientRect(); if (r.width * r.height < vw * vh * 0.5 || cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity === 0) return;
      const z = parseInt(cs.zIndex, 10) || 0; if (z < 10 && cs.position !== 'fixed') return;
      out.overlays.push({ sel: (e.id ? '#' + e.id : e.tagName.toLowerCase() + (e.classList[0] ? '.' + e.classList[0] : '')), z, text: scrub((e.innerText || '').replace(/\s+/g, ' ').trim(), 80), pe: cs.pointerEvents });
    });
    out.overlays = out.overlays.slice(0, 4);
  } catch (_) { /* ignoré */ }
  // ---- autres modules DevTools (lus seulement ; l'analyse ne les signale que s'ils posent problème) ----
  try {
    const P = out.dev = {};
    const get = (type) => new Promise((res) => { try { const po = new PerformanceObserver((l) => { res(l.getEntries()); po.disconnect(); }); po.observe({ type, buffered: true }); setTimeout(() => { try { po.disconnect(); } catch (_) { /* ok */ } res([]); }, 200); } catch (_) { res([]); } });
    const lcp = await get('largest-contentful-paint'); P.lcp = lcp.length ? Math.round(lcp[lcp.length - 1].startTime) : null;
    const ls = await get('layout-shift'); P.cls = +ls.filter((x) => !x.hadRecentInput).reduce((a, x) => a + x.value, 0).toFixed(3);
    try { let by = 0; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); by += k.length + String(localStorage.getItem(k) || '').length; } P.lsKeys = localStorage.length; P.lsBytes = by * 2; } catch (_) { P.lsBlocked = true; }
    try { const es = await navigator.storage.estimate(); P.usage = es.usage; P.quota = es.quota; } catch (_) { /* ok */ }
    P.cookies = document.cookie ? document.cookie.split(';').length : 0;
    try { P.sw = (await navigator.serviceWorker.getRegistrations()).length; } catch (_) { P.sw = 0; }
    P.secure = window.isSecureContext;
  } catch (_) { /* ignoré */ }
  if (sel) {
    try {
      const list = document.querySelectorAll(sel), e = list[0];
      out.el = { sel, count: list.length };
      if (e) {
        const r = e.getBoundingClientRect(), cs = getComputedStyle(e);
        out.el.visible = r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' && +cs.opacity > 0;
        out.el.rect = [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)];
        out.el.dis = !!(e.disabled || e.getAttribute('aria-disabled') === 'true'); out.el.ariaHidden = e.getAttribute('aria-hidden') === 'true';
        out.el.pe = cs.pointerEvents; out.el.display = cs.display; out.el.vis = cs.visibility; out.el.op = cs.opacity;
        out.el.text = scrub((e.innerText || e.textContent || '').replace(/\s+/g, ' ').trim(), 100);
        out.el.html = scrub(e.outerHTML.replace(/\svalue="[^"]*"/gi, ' value="…"').replace(/\s+/g, ' '), 400);
        if (r.width > 0 && r.height > 0) {
          const cx = Math.min(Math.max(r.x + r.width / 2, 0), innerWidth - 1), cy = Math.min(Math.max(r.y + r.height / 2, 0), innerHeight - 1);
          const top = document.elementFromPoint(cx, cy);
          if (top && top !== e && !e.contains(top) && !top.contains(e)) out.el.coveredBy = (top.id ? '#' + top.id : top.tagName.toLowerCase() + (top.classList[0] ? '.' + top.classList[0] : '')) + ' « ' + scrub((top.innerText || '').replace(/\s+/g, ' ').trim(), 40) + ' »';
        }
        for (let p = e.parentElement; p; p = p.parentElement) { const c = getComputedStyle(p); if (c.display === 'none' || c.visibility === 'hidden') { out.el.hiddenBy = (p.id ? '#' + p.id : p.tagName.toLowerCase() + (p.classList[0] ? '.' + p.classList[0] : '')); break; } }
        const f = e.form || e.closest('form'); if (f) { out.el.invalid = [...f.elements].filter((x) => x.willValidate && x.validity && !x.validity.valid).slice(0, 8).map((x) => ({ name: scrub(x.name || x.id || x.type, 40), msg: scrub(x.validationMessage, 100) })); }
      }
    } catch (_) { out.el = { sel, count: 0, err: 'sélecteur invalide' }; }
  }
  return out;
}
