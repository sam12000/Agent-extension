// 🧪 Mock réseau — moteur (service worker Chrome / Edge). Interception des appels réseau d'UN onglet, via chrome.debugger (domaine Fetch) :
// réponse simulée, panne réseau, redirection, en-têtes de requête modifiés, délai. Les règles viennent du panneau (Outils → Mock réseau).
// Garde-fous : refus sur un hôte de production ; jamais de requête Jira ; le journal ne garde ni en-têtes, ni corps, ni valeurs de paramètres d'URL.
// Firefox n'a pas chrome.debugger : le module répond « indisponible » (aucune interception).
(function () {
  const g = self;
  const SK = 'qaMockSess', RK = 'qaMockSets', LK = 'qaMockLog';
  const hasDbg = () => !!(g.chrome && chrome.debugger);
  // Chrome : l'API n'existe qu'une fois la permission facultative « debugger » accordée → écouteurs posés dès qu'elle est là (au démarrage du service worker ou à l'octroi)
  const canDbg = () => { try { return hasDbg() || ((chrome.runtime.getManifest().optional_permissions || []).includes('debugger') || (chrome.runtime.getManifest().permissions || []).includes('debugger')); } catch (_) { return false; } };
  const store = () => (chrome.storage.session || chrome.storage.local);
  let LOG = null, logTimer = null;
  // Appels observés (XHR / fetch) de l'onglet : sert à pré-remplir une règle. Session seulement (jamais exporté), effacé à l'arrêt ; ni en-têtes sensibles ni corps de requête.
  const NK = 'qaMockSeen'; let SEEN = null, seenTimer = null; const PEND = {};
  let seenP = null;
  const seenLoad = async () => { if (SEEN) return SEEN; if (!seenP) seenP = (async () => { try { SEEN = (await store().get(NK))[NK] || {}; } catch (_) { SEEN = {}; } return SEEN; })(); return seenP; };
  const seenSave = () => { if (seenTimer) return; seenTimer = setTimeout(() => { seenTimer = null; try { store().set({ [NK]: SEEN }); } catch (_) { /* quota */ } }, 500); };
  const cleanUrl = (u) => { try { const x = new URL(u); return { url: x.origin + x.pathname, q: !!x.search }; } catch (_) { return { url: String(u).split('?')[0], q: false }; } };
  async function seenEvent(tabId, method, p) {
    if (method === 'Network.requestWillBeSent') {
      const t = p.type; if (t !== 'XHR' && t !== 'Fetch') return; const u = p.request && p.request.url; if (!u || !/^https?:/i.test(u) || isJira(u)) return;
      PEND[p.requestId] = { tabId, m: String(p.request.method || 'GET').toUpperCase(), ...cleanUrl(u) };
    } else if (method === 'Network.responseReceived') {
      const e = PEND[p.requestId]; if (!e) return; const r = p.response || {}; e.st = r.status; e.mime = r.mimeType || '';
      const h = r.headers || {}; const k = Object.keys(h).find((x) => x.toLowerCase() === 'content-type'); e.ct = k ? String(h[k]).slice(0, 120) : e.mime;
    } else if (method === 'Network.loadingFinished' || method === 'Network.loadingFailed') {
      const e = PEND[p.requestId]; delete PEND[p.requestId]; if (!e) return;
      if (method === 'Network.loadingFailed') e.st = 0;
      else if (/json|text|xml/i.test(e.mime || '') && (p.encodedDataLength || 0) < 300000) {
        try { const b = await chrome.debugger.sendCommand({ tabId }, 'Network.getResponseBody', { requestId: p.requestId }); if (b && !b.base64Encoded) e.body = String(b.body || '').slice(0, 20000); } catch (_) { /* corps indisponible */ }
      }
      const S = await seenLoad(); const L = S[tabId] || (S[tabId] = []); const key = e.m + ' ' + e.url; const i = L.findIndex((x) => x.k === key);
      const it = { k: key, m: e.m, url: e.url, q: e.q, st: e.st, ct: e.ct || '', body: e.body || '', n: 1, t: Date.now() };
      if (i >= 0) { it.n = L[i].n + 1; if (!it.body) it.body = L[i].body; L.splice(i, 1); } L.push(it); if (L.length > 80) L.shift(); seenSave();
    }
  }

  const normPat = (p) => { p = String(p || '').trim(); return !p ? '' : (/^(\*|https?:|wss?:)/i.test(p) ? p : '*' + p); };
  const reOf = (p) => new RegExp('^' + normPat(p).replace(/[.+^${}()|[\]\\?]/g, '\\$&').replace(/\*/g, '.*') + '$', 'i');
  const fetchPat = (p) => normPat(p).replace(/[\\?]/g, '\\$&');
  const maskUrl = (u) => { try { const x = new URL(u); return x.origin + x.pathname + (x.search ? '?…' : ''); } catch (_) { return String(u).split('?')[0]; } };
  const b64 = (s) => { const b = new TextEncoder().encode(String(s ?? '')); let r = ''; for (let i = 0; i < b.length; i += 0x8000) r += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000)); return btoa(r); };
  const lines = (t) => String(t || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const isJira = (u) => /(^|\.)atlassian\.net$|\/rest\/api\/|\/rest\/agile\//i.test((() => { try { const x = new URL(u); return x.hostname + x.pathname; } catch (_) { return String(u); } })());

  async function sessions() { try { return (await store().get(SK))[SK] || {}; } catch (_) { return {}; } }
  async function setSessions(s) { try { await store().set({ [SK]: s }); } catch (_) { /* session indisponible */ } }
  async function getSets() { try { return (await chrome.storage.local.get(RK))[RK] || { sets: [], cur: null }; } catch (_) { return { sets: [], cur: null }; } }
  async function rulesOf(setId, ids) { const d = await getSets(); const s = (d.sets || []).find((x) => x.id === setId); const L = s ? (s.rules || []).filter((r) => r && r.url && (ids && ids.length ? ids.includes(r.id) : r.on !== false)) : []; return L; }

  let logP = null;
  async function logLoad() { if (LOG) return LOG; if (!logP) logP = (async () => { try { LOG = (await chrome.storage.local.get(LK))[LK] || []; } catch (_) { LOG = []; } return LOG; })(); return logP; }
  async function logPush(e) {
    const L = await logLoad(); L.push(e); if (L.length > 300) L.splice(0, L.length - 300);
    if (!logTimer) logTimer = setTimeout(() => { logTimer = null; try { chrome.storage.local.set({ [LK]: LOG }); } catch (_) { /* quota */ } }, 600);
  }

  async function applyPatterns(tabId) {
    const s = (await sessions())[tabId]; if (!s) return;
    if (s.mode === 'page') return pagePush(tabId);
    const rules = await rulesOf(s.setId, s.ruleIds);
    const pats = [...new Set(rules.map((r) => fetchPat(r.url)).filter(Boolean))];
    const tgt = { tabId };
    try {
      if (!pats.length) { await chrome.debugger.sendCommand(tgt, 'Fetch.disable'); return; }
      await chrome.debugger.sendCommand(tgt, 'Fetch.enable', { patterns: pats.map((urlPattern) => ({ urlPattern, requestStage: 'Request' })) });
    } catch (_) { /* onglet fermé */ }
  }

  async function start(tabId, setId, mode, ruleIds) {
    initListeners(); initPageListeners();
    let tab; try { tab = await chrome.tabs.get(tabId); } catch (_) { return { ok: false, error: 'Onglet introuvable.' }; }
    if (!/^https?:/i.test(tab.url || '')) return { ok: false, error: 'Ouvre d’abord le site de recette dans cet onglet (adresse http ou https).' };
    try { const h = typeof llmProdHostFor === 'function' ? await llmProdHostFor(tab.url) : ''; if (h) return { ok: false, error: `🚫 ${h} est un hôte de PRODUCTION : le mock réseau est refusé (aucune requête réelle ne doit être simulée).` }; } catch (_) { /* hôtes non vérifiables : on continue */ }
    if (!hasDbg() || mode === 'page') return pageStart(tabId, setId, tab, ruleIds);
    const tgt = { tabId };
    try { await chrome.debugger.attach(tgt, '1.3'); } catch (e) { if (!/already attached/i.test(e.message || '')) return { ok: false, error: 'Débogage impossible : ' + (e.message || e) }; }
    try { await chrome.debugger.sendCommand(tgt, 'Network.enable', { maxPostDataSize: 0 }); } catch (_) { /* observation facultative */ }
    { const D = await seenLoad(); delete D[tabId]; seenSave(); }
    const S = await sessions(); S[tabId] = { setId, since: Date.now(), url: maskUrl(tab.url), ruleIds: ruleIds || null }; await setSessions(S);
    await applyPatterns(tabId);
    return { ok: true };
  }
  async function stop(tabId) {
    const S = await sessions(); const had = !!S[tabId]; const wasPage = had && S[tabId].mode === 'page'; delete S[tabId]; await setSessions(S);
    if (wasPage) { try { await chrome.scripting.executeScript({ target: { tabId, allFrames: true }, world: 'MAIN', func: () => { if (window.__qaMk) window.__qaMk.rules = []; } }); } catch (_) { /* onglet fermé */ } }
    { const D = await seenLoad(); if (D[tabId]) { delete D[tabId]; seenSave(); } }
    if (hasDbg()) { try { await chrome.debugger.sendCommand({ tabId }, 'Network.disable'); } catch (_) { /* déjà détaché */ } try { await chrome.debugger.sendCommand({ tabId }, 'Fetch.disable'); } catch (_) { /* déjà détaché */ } try { await chrome.debugger.detach({ tabId }); } catch (_) { /* déjà détaché */ } }
    return { ok: true, had };
  }

  const CORS = (reqHeaders) => {
    const o = Object.keys(reqHeaders || {}).find((k) => k.toLowerCase() === 'origin');
    const h = [{ name: 'Access-Control-Allow-Origin', value: o ? reqHeaders[o] : '*' }, { name: 'Access-Control-Allow-Headers', value: '*' }, { name: 'Access-Control-Allow-Methods', value: 'GET,POST,PUT,PATCH,DELETE,OPTIONS' }];
    if (o) h.push({ name: 'Access-Control-Allow-Credentials', value: 'true' });
    return h;
  };
  const sleep = (ms) => new Promise((r) => setTimeout(r, Math.max(0, Math.min(60000, +ms || 0))));

  async function onPaused(tabId, p) {
    const tgt = { tabId }, id = p.requestId;
    const send = (m, a) => chrome.debugger.sendCommand(tgt, m, a).catch(() => { /* requête déjà traitée */ });
    const req = p.request || {};
    try {
      const s = (await sessions())[tabId];
      if (!s || isJira(req.url)) { await send('Fetch.continueRequest', { requestId: id }); return; }
      const rules = await rulesOf(s.setId, s.ruleIds);
      const method = String(req.method || 'GET').toUpperCase();
      const hit = rules.find((r) => (!r.method || r.method === 'ANY' || r.method === method) && reOf(r.url).test(req.url));
      if (!hit) {
        // Préflight CORS d'une URL simulée : on répond nous-mêmes, sinon le navigateur bloque la réponse simulée
        if (method === 'OPTIONS' && rules.some((r) => r.action === 'mock' && reOf(r.url).test(req.url))) { await send('Fetch.fulfillRequest', { requestId: id, responseCode: 204, responseHeaders: CORS(req.headers), body: '' }); return; }
        await send('Fetch.continueRequest', { requestId: id }); return;
      }
      const ent = { t: Date.now(), rid: hit.id, method, url: maskUrl(req.url), rule: hit.note || hit.url, action: hit.action, res: '' };
      if (hit.delay && hit.action !== 'fail') await sleep(hit.delay);
      if (hit.action === 'mock') {
        const st = Math.min(599, Math.max(100, +hit.status || 200));
        const hs = lines(hit.headers).map((l) => { const i = l.indexOf(':'); return i > 0 ? { name: l.slice(0, i).trim(), value: l.slice(i + 1).trim() } : null; }).filter(Boolean);
        const has = (n) => hs.some((h) => h.name.toLowerCase() === n);
        if (!has('content-type')) { let j = true; try { JSON.parse(hit.body || ''); } catch (_) { j = false; } hs.push({ name: 'Content-Type', value: j ? 'application/json; charset=utf-8' : 'text/plain; charset=utf-8' }); }
        CORS(req.headers).forEach((h) => { if (!has(h.name.toLowerCase())) hs.push(h); });
        await send('Fetch.fulfillRequest', { requestId: id, responseCode: st, responseHeaders: hs, body: b64(hit.body || '') });
        ent.res = 'simulé ' + st;
      } else if (hit.action === 'fail') {
        if (hit.delay) await sleep(hit.delay);
        await send('Fetch.failRequest', { requestId: id, errorReason: ['Failed', 'TimedOut', 'InternetDisconnected', 'ConnectionRefused', 'ConnectionReset', 'AddressUnreachable'].includes(hit.error) ? hit.error : 'Failed' });
        ent.res = 'panne ' + (hit.error || 'Failed');
      } else if (hit.action === 'redirect' && /^https?:/i.test(hit.redirect || '') && !isJira(hit.redirect)) {
        await send('Fetch.continueRequest', { requestId: id, url: hit.redirect }); ent.res = 'redirigé';
      } else if (hit.action === 'headers') {
        let hs = Object.entries(req.headers || {}).map(([name, value]) => ({ name, value }));
        lines(hit.hdrEdits).forEach((l) => {
          if (l[0] === '-') { const n = l.slice(1).trim().toLowerCase(); hs = hs.filter((h) => h.name.toLowerCase() !== n); return; }
          const i = l.indexOf(':'); if (i < 1) return; const name = l.slice(0, i).trim(), value = l.slice(i + 1).trim();
          hs = hs.filter((h) => h.name.toLowerCase() !== name.toLowerCase()); hs.push({ name, value });
        });
        await send('Fetch.continueRequest', { requestId: id, headers: hs }); ent.res = 'en-têtes modifiés';
      } else { await send('Fetch.continueRequest', { requestId: id }); ent.res = hit.action === 'delay' ? 'retardé ' + (hit.delay || 0) + ' ms' : 'passé'; }
      await logPush(ent);
    } catch (_) { await send('Fetch.continueRequest', { requestId: id }); }
  }

  // ===== Mode « page » (sans permission de débogage) : on remplace fetch et XMLHttpRequest DANS la page (monde MAIN). =====
  // Limites assumées : pas les images/scripts/CSS ni les service workers ; un appel parti avant l'injection n'est pas vu (recharger l'onglet après activation).
  function pageInstall(rules) {
    const W = window; if (!W.__qaMk) {
      const K = W.__qaMk = { rules: [] };
      const post = (ev) => { try { W.postMessage({ __qaMock: 1, ev }, '*'); } catch (_) { /* page fermée */ } };
      const sleep = (ms) => new Promise((r) => setTimeout(r, Math.max(0, Math.min(60000, +ms || 0))));
      const abs = (u) => { try { return new URL(u, location.href).href; } catch (_) { return String(u); } };
      const find = (m, u) => K.rules.find((r) => (!r.method || r.method === 'ANY' || r.method === m) && new RegExp(r.rx, 'i').test(u));
      const mask = (u) => { try { const x = new URL(u); return x.origin + x.pathname + (x.search ? '?…' : ''); } catch (_) { return String(u).split('?')[0]; } };
      const hdrs = (t) => String(t || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
      const mockOf = (hit) => { const st = Math.min(599, Math.max(200, +hit.status || 200)); const h = {}; hdrs(hit.headers).forEach((l) => { const i = l.indexOf(':'); if (i > 0) h[l.slice(0, i).trim()] = l.slice(i + 1).trim(); }); if (!Object.keys(h).some((k) => k.toLowerCase() === 'content-type')) { let j = true; try { JSON.parse(hit.body || ''); } catch (_) { j = false; } h['Content-Type'] = j ? 'application/json; charset=utf-8' : 'text/plain; charset=utf-8'; } return { st, h, body: String(hit.body || '') }; };
      const hit1 = (hit, m, u, res) => post({ k: 'hit', rid: hit.rid, m, url: mask(u), rule: hit.note || hit.url, action: hit.action, res });
      const seen = (m, u, st, ct, body) => post({ k: 'seen', m, url: abs(u), st, ct, body });
      const of = W.fetch;
      W.fetch = async function (input, init) {
        let u, m; try { u = abs(typeof input === 'string' || input instanceof URL ? String(input) : input.url); m = String((init && init.method) || (input && input.method) || 'GET').toUpperCase(); } catch (_) { return of.apply(this, arguments); }
        const hit = find(m, u);
        if (!hit) { const r = await of.apply(this, arguments); try { const ct = r.headers.get('content-type') || ''; let b = ''; if (/json|text|xml/i.test(ct)) b = (await r.clone().text()).slice(0, 20000); seen(m, u, r.status, ct, b); } catch (_) { /* observation facultative */ } return r; }
        if (hit.delay && hit.action !== 'fail') await sleep(hit.delay);
        if (hit.action === 'mock') { const x = mockOf(hit); hit1(hit, m, u, 'simulé ' + x.st); return new Response([204, 205, 304].includes(x.st) ? null : x.body, { status: x.st, headers: x.h }); }
        if (hit.action === 'fail') { if (hit.delay) await sleep(hit.delay); hit1(hit, m, u, 'panne ' + (hit.error || 'Failed')); throw new TypeError('Failed to fetch'); }
        if (hit.action === 'redirect' && /^https?:/i.test(hit.redirect || '')) { hit1(hit, m, u, 'redirigé'); return of.call(this, hit.redirect, init); }
        if (hit.action === 'headers') { const h = new Headers((init && init.headers) || (input && input.headers) || {}); hdrs(hit.hdrEdits).forEach((l) => { if (l[0] === '-') { h.delete(l.slice(1).trim()); return; } const i = l.indexOf(':'); if (i > 0) h.set(l.slice(0, i).trim(), l.slice(i + 1).trim()); }); hit1(hit, m, u, 'en-têtes modifiés'); return of.call(this, input, Object.assign({}, init || {}, { headers: h })); }
        hit1(hit, m, u, hit.action === 'delay' ? 'retardé ' + (hit.delay || 0) + ' ms' : 'passé'); return of.apply(this, arguments);
      };
      const P = XMLHttpRequest.prototype, oOpen = P.open, oSend = P.send, oSet = P.setRequestHeader;
      P.open = function (m, u) { this.__qa = { m: String(m).toUpperCase(), u: abs(u), a: arguments }; return oOpen.apply(this, arguments); };
      P.setRequestHeader = function () { return oSet.apply(this, arguments); };
      const fire = (x, t) => { try { x.dispatchEvent(new ProgressEvent(t)); } catch (_) { /* ancien navigateur */ } };
      const finish = (x, st, h, body) => {
        const def = (k, v) => Object.defineProperty(x, k, { configurable: true, get: () => v });
        def('readyState', 4); def('status', st); def('statusText', ''); def('responseURL', x.__qa.u);
        def('responseText', body); def('response', x.responseType === 'json' ? (() => { try { return JSON.parse(body); } catch (_) { return null; } })() : body);
        x.getAllResponseHeaders = () => Object.entries(h).map(([k, v]) => k + ': ' + v).join('\r\n') + '\r\n';
        x.getResponseHeader = (n) => { const k = Object.keys(h).find((y) => y.toLowerCase() === String(n).toLowerCase()); return k ? h[k] : null; };
        try { x.dispatchEvent(new Event('readystatechange')); } catch (_) { /* ok */ } fire(x, 'load'); fire(x, 'loadend');
      };
      P.send = function (b) {
        const q = this.__qa, x = this; if (!q) return oSend.apply(this, arguments);
        const hit = find(q.m, q.u), args = arguments;
        if (!hit) { x.addEventListener('loadend', () => { try { seen(q.m, q.u, x.status, x.getResponseHeader('content-type') || '', (x.responseType === '' || x.responseType === 'text') ? String(x.responseText || '').slice(0, 20000) : ''); } catch (_) { /* ok */ } }); return oSend.apply(this, args); }
        const go = async () => {
          if (hit.delay && hit.action !== 'fail') await sleep(hit.delay);
          if (hit.action === 'mock') { const r = mockOf(hit); hit1(hit, q.m, q.u, 'simulé ' + r.st); finish(x, r.st, r.h, r.body); }
          else if (hit.action === 'fail') { if (hit.delay) await sleep(hit.delay); hit1(hit, q.m, q.u, 'panne ' + (hit.error || 'Failed')); Object.defineProperty(x, 'readyState', { configurable: true, get: () => 4 }); Object.defineProperty(x, 'status', { configurable: true, get: () => 0 }); try { x.dispatchEvent(new Event('readystatechange')); } catch (_) { /* ok */ } fire(x, 'error'); fire(x, 'loadend'); }
          else if (hit.action === 'redirect' && /^https?:/i.test(hit.redirect || '')) { hit1(hit, q.m, q.u, 'redirigé'); oOpen.call(x, q.m, hit.redirect, true); oSend.apply(x, args); }
          else { if (hit.action === 'headers') hdrs(hit.hdrEdits).forEach((l) => { const i = l.indexOf(':'); if (l[0] !== '-' && i > 0) { try { oSet.call(x, l.slice(0, i).trim(), l.slice(i + 1).trim()); } catch (_) { /* ok */ } } }); hit1(hit, q.m, q.u, hit.action === 'delay' ? 'retardé ' + (hit.delay || 0) + ' ms' : hit.action === 'headers' ? 'en-têtes ajoutés' : 'passé'); oSend.apply(x, args); }
        };
        go(); 
      };
    }
    W.__qaMk.rules = rules;
  }
  function pageRelay() {
    if (window.__qaMkRelay) return; window.__qaMkRelay = 1;
    window.addEventListener('message', (e) => { const d = e.data; if (e.source !== window || !d || d.__qaMock !== 1 || !d.ev) return; try { chrome.runtime.sendMessage({ type: 'mock:page', ev: d.ev }); } catch (_) { /* extension rechargée */ } });
  }
  async function pagePush(tabId) {
    const s = (await sessions())[tabId]; if (!s || s.mode !== 'page') return;
    const rules = (await rulesOf(s.setId, s.ruleIds)).map((r) => ({ rid: r.id, method: r.method, rx: reOf(r.url).source, url: r.url, note: r.note, action: r.action, status: r.status, delay: r.delay, headers: r.headers, body: r.body, error: r.error, redirect: r.redirect, hdrEdits: r.hdrEdits }));
    try {
      await chrome.scripting.executeScript({ target: { tabId, allFrames: true }, func: pageRelay, injectImmediately: true });
      await chrome.scripting.executeScript({ target: { tabId, allFrames: true }, world: 'MAIN', func: pageInstall, args: [rules], injectImmediately: true });
    } catch (_) { /* page protégée ou en cours de navigation */ }
  }
  async function pageStart(tabId, setId, tab, ruleIds) {
    const S = await sessions(); S[tabId] = { setId, since: Date.now(), url: maskUrl(tab.url), mode: 'page', ruleIds: ruleIds || null }; await setSessions(S);
    { const D = await seenLoad(); delete D[tabId]; seenSave(); }
    await pagePush(tabId);
    return { ok: true, mode: 'page' };
  }
  async function pageEvent(tabId, ev) {
    const s = (await sessions())[tabId]; if (!s || s.mode !== 'page' || !ev) return;
    const cut = (v, n) => String(v == null ? '' : v).slice(0, n);
    if (ev.k === 'hit') { await logPush({ t: Date.now(), rid: cut(ev.rid, 40), method: cut(ev.m, 10), url: cut(ev.url, 300), rule: cut(ev.rule, 120), action: cut(ev.action, 12), res: cut(ev.res, 60) }); return; }
    if (ev.k === 'seen') {
      const u = String(ev.url || ''); if (!/^https?:/i.test(u) || isJira(u)) return; const c = cleanUrl(u), m = cut(ev.m, 10).toUpperCase();
      const S = await seenLoad(); const L = S[tabId] || (S[tabId] = []); const key = m + ' ' + c.url; const i = L.findIndex((x) => x.k === key);
      const it = { k: key, m, url: c.url, q: c.q, st: +ev.st || 0, ct: cut(ev.ct, 120), body: cut(ev.body, 20000), n: 1, t: Date.now() };
      if (i >= 0) { it.n = L[i].n + 1; if (!it.body) it.body = L[i].body; L.splice(i, 1); } L.push(it); if (L.length > 80) L.shift(); seenSave();
    }
  }
  let pwired = false;
  function initPageListeners() {
    if (pwired) return; pwired = true;
    try { chrome.tabs.onRemoved.addListener(async (tabId) => { const S = await sessions(); if (S[tabId]) { delete S[tabId]; await setSessions(S); } }); } catch (_) { /* onglets indisponibles */ }
    try { chrome.tabs.onUpdated.addListener((tabId, info) => { if (info.status === 'loading') sessions().then((S) => { if (S[tabId] && S[tabId].mode === 'page') pagePush(tabId); }); }); } catch (_) { /* onglets indisponibles */ }
    try { chrome.storage.onChanged.addListener((c, a) => { if (a === 'local' && c[RK]) sessions().then((S) => Object.keys(S).forEach((t) => { if (S[t].mode === 'page') pagePush(+t); })); }); } catch (_) { /* stockage indisponible */ }
  }
  initPageListeners();

  let wired = false;
  function initListeners() {
    if (wired || !hasDbg()) return; wired = true;
    chrome.debugger.onEvent.addListener((src, method, params) => { if (src.tabId == null) return; if (method === 'Fetch.requestPaused') onPaused(src.tabId, params); else if (method.startsWith('Network.')) seenEvent(src.tabId, method, params).catch(() => { /* observation facultative */ }); });
    chrome.debugger.onDetach.addListener(async (src) => { if (src.tabId == null) return; const S = await sessions(); if (S[src.tabId]) { delete S[src.tabId]; await setSessions(S); } });
    try { chrome.tabs.onRemoved.addListener(async (tabId) => { const S = await sessions(); if (S[tabId]) { delete S[tabId]; await setSessions(S); } }); } catch (_) { /* onglets indisponibles */ }
    try { chrome.tabs.onUpdated.addListener((tabId, info) => { if (info.status === 'loading') applyPatterns(tabId); }); } catch (_) { /* onglets indisponibles */ }
    try { chrome.storage.onChanged.addListener((c, a) => { if (a === 'local' && c[RK]) sessions().then((S) => Object.keys(S).forEach((t) => applyPatterns(+t))); }); } catch (_) { /* stockage indisponible */ }
  }
  initListeners();
  try { chrome.permissions.onAdded.addListener(() => initListeners()); } catch (_) { /* permissions indisponibles */ }

  g.qaMockMsg = async function (msg, sender) {
    if (msg.type === 'mock:page') { if (sender && sender.tab) await pageEvent(sender.tab.id, msg.ev); return { ok: true }; }
    if (msg.type === 'mock:start') return start(msg.tabId, msg.setId, msg.mode, msg.ruleIds);
    if (msg.type === 'mock:stop') return stop(msg.tabId);
    if (msg.type === 'mock:status') { const S = await sessions(); return { ok: true, avail: true, dbg: hasDbg(), sess: S, log: (await logLoad()).slice(-120) }; }
    if (msg.type === 'mock:seen') { const D = await seenLoad(); return { ok: true, seen: (D[msg.tabId] || []).slice().reverse() }; }
    if (msg.type === 'mock:seenclear') { const D = await seenLoad(); delete D[msg.tabId]; seenSave(); return { ok: true }; }
    if (msg.type === 'mock:clear') { LOG = []; try { await chrome.storage.local.set({ [LK]: [] }); } catch (_) { /* quota */ } return { ok: true }; }
    return { ok: false };
  };
})();
