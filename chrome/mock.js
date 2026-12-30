// 🪄 Agent Mock API (sans IA) : observe les appels fetch / XHR d'une page, les relie à l'événement utilisateur qui les a déclenchés
// (clic, envoi de formulaire, saisie…), à l'élément qui avait le focus et à la page, PROPOSE ce qu'il est utile de simuler (mock),
// puis applique les simulations choisies à la page ouverte et les exporte (Playwright, MSW, JSON, carte Markdown).
// Respect des données : jamais d'en-têtes ni de cookies ; corps de requête réduit aux NOMS de champs ; réponses JSON tronquées et masquées
// (jetons, mots de passe, e-mails, cartes…) ; rien n'est envoyé hors de l'ordinateur. Aucun appel n'est modifié tant que l'on n'applique pas de mock.

/** Exécuté DANS la page (monde MAIN) : pose les crochets une fois, applique les règles, rend les appels capturés depuis le dernier passage. */
function mockTick(rules, setRules) {
  if (!window.__qaMock) {
    const S = window.__qaMock = { q: [], rules: [], lastEv: null, on: true };
    const SENS = /(token|password|passwd|pwd|secret|authorization|auth|jwt|session|cookie|api[_-]?key|mail|iban|card|cvv|cvc|pan|phone|tel|birth|ssn|nir)/i;
    const cssOf = (el) => {
      if (!el || !el.tagName) return '';
      if (el.id) return '#' + (window.CSS && CSS.escape ? CSS.escape(el.id) : el.id);
      for (const a of ['data-testid', 'data-test', 'data-qa', 'data-cy']) { const v = el.getAttribute(a); if (v) return '[' + a + '="' + v + '"]'; }
      const n = el.getAttribute('name'); const t = el.tagName.toLowerCase();
      if (n) return t + '[name="' + n + '"]';
      const c = (el.getAttribute('class') || '').split(/\s+/).filter(x => x && !/\d{3,}/.test(x)).slice(0, 2).join('.');
      return t + (c ? '.' + c : '');
    };
    const labelOf = (el) => {
      if (!el || !el.tagName) return '';
      const t = el.tagName.toLowerCase();
      if (/^(input|textarea|select)$/.test(t)) { const ty = (el.getAttribute('type') || '').toLowerCase(); const l = el.getAttribute('aria-label') || el.getAttribute('placeholder') || el.getAttribute('name') || ''; return (ty === 'password' ? 'mot de passe' : (l || t)).slice(0, 60); }
      return (el.getAttribute('aria-label') || el.innerText || el.getAttribute('title') || el.getAttribute('alt') || '').replace(/\s+/g, ' ').trim().slice(0, 60);
    };
    const target = (e) => { let el = e.target; if (el && el.nodeType !== 1) el = el.parentElement; return el && el.closest ? (el.closest('button,a,[role=button],input,select,textarea,summary,label') || el) : el; };
    const evRec = (type) => (e) => { try { const el = target(e); S.lastEv = { t: Date.now(), type, sel: cssOf(el), label: labelOf(el), tag: el && el.tagName ? el.tagName.toLowerCase() : '' }; } catch (_) { /* ignoré */ } };
    ['click', 'submit', 'change', 'focusin', 'keydown'].forEach(tp => document.addEventListener(tp, tp === 'keydown' ? (e) => { if (e.key === 'Enter') evRec('enter')(e); } : evRec(tp), true));
    const mask = (v, d) => {
      if (d > 5) return '…';
      if (Array.isArray(v)) { const o = v.slice(0, 3).map(x => mask(x, d + 1)); if (v.length > 3) o.push('…(' + v.length + ' éléments)'); return o; }
      if (v && typeof v === 'object') { const o = {}; Object.keys(v).slice(0, 40).forEach(k => { o[k] = SENS.test(k) ? '«masqué»' : mask(v[k], d + 1); }); return o; }
      if (typeof v === 'string') return v.length > 120 ? v.slice(0, 120) + '…' : v;
      return v;
    };
    const shape = (body) => {
      try {
        if (!body) return '';
        if (typeof body === 'string') { try { return Object.keys(JSON.parse(body) || {}).slice(0, 30).join(','); } catch (_) { return Array.from(new URLSearchParams(body).keys()).slice(0, 30).join(','); } }
        if (body instanceof FormData) return Array.from(body.keys()).slice(0, 30).join(',');
        if (body instanceof URLSearchParams) return Array.from(body.keys()).slice(0, 30).join(',');
      } catch (_) { /* corps illisible */ }
      return '';
    };
    const sampleOf = (txt, ct) => { if (!/json/i.test(ct || '') && !/^\s*[\[{]/.test(txt || '')) return ''; try { return JSON.stringify(mask(JSON.parse(txt), 0)).slice(0, 3500); } catch (_) { return ''; } };
    const urlParts = (u) => { try { const x = new URL(String(u), location.href); return { host: x.host, path: x.pathname, qk: Array.from(x.searchParams.keys()).slice(0, 20), scheme: x.protocol }; } catch (_) { return { host: '', path: String(u).slice(0, 120), qk: [], scheme: '' }; } };
    const push = (r) => { if (S.q.length < 600) S.q.push(r); };
    const ctxOf = () => {
      const ev = S.lastEv, ae = document.activeElement;
      return { ev: ev ? { type: ev.type, sel: ev.sel, label: ev.label, tag: ev.tag, dt: Date.now() - ev.t } : null, focus: ae && ae !== document.body ? { sel: cssOf(ae), label: labelOf(ae) } : null, page: location.pathname + (location.hash || '') };
    };
    const matchRule = (m, u) => {
      const p = urlParts(u);
      return S.rules.find(r => r.on !== false && (r.m === '*' || r.m === m) && (!r.host || r.host === p.host) && new RegExp('^' + r.path + '$').test(p.path));
    };
    const fake = (r) => ({ status: r.fail ? 0 : r.status, body: r.body == null ? '' : String(r.body), ct: r.ct || 'application/json', delay: r.delay || 0 });
    const of = window.fetch;
    if (typeof of === 'function') window.fetch = function (input, init) {
      const url = typeof input === 'string' ? input : (input && input.url) || String(input);
      const m = String((init && init.method) || (input && input.method) || 'GET').toUpperCase();
      const t0 = Date.now(), c = ctxOf(), up = urlParts(url), rb = shape(init && init.body);
      const rule = S.rules.length ? matchRule(m, url) : null;
      if (rule) {
        const f = fake(rule);
        return new Promise((res, rej) => setTimeout(() => {
          push({ t: t0, m, ...up, st: rule.fail ? 0 : f.status, ms: Date.now() - t0, ct: f.ct, kb: Math.round(f.body.length / 102.4) / 10, rb, rs: '', mocked: true, kind: 'fetch', ...c });
          if (rule.fail) rej(new TypeError('Failed to fetch')); else res(new Response(f.status === 204 ? null : f.body, { status: f.status, headers: { 'content-type': f.ct } }));
        }, f.delay));
      }
      return of.apply(this, arguments).then((res) => {
        try {
          const ct = res.headers.get('content-type') || '';
          const rec = { t: t0, m, ...up, st: res.status, ms: Date.now() - t0, ct: ct.split(';')[0], kb: 0, rb, rs: '', mocked: false, kind: 'fetch', ...c };
          const len = Number(res.headers.get('content-length')) || 0;
          if (/json|text/i.test(ct) && len < 300000) res.clone().text().then(tx => { rec.kb = Math.round(tx.length / 102.4) / 10; rec.rs = sampleOf(tx, ct); push(rec); }).catch(() => push(rec));
          else { rec.kb = Math.round(len / 102.4) / 10; push(rec); }
        } catch (_) { /* ignoré */ }
        return res;
      }, (err) => { try { push({ t: t0, m, ...up, st: 0, ms: Date.now() - t0, ct: '', kb: 0, rb, rs: '', mocked: false, kind: 'fetch', ...c }); } catch (_) { /* ignoré */ } throw err; });
    };
    const oo = XMLHttpRequest.prototype.open, os = XMLHttpRequest.prototype.send;
    XMLHttpRequest.prototype.open = function (m, u) { this.__qm = { m: String(m || 'GET').toUpperCase(), u: String(u) }; return oo.apply(this, arguments); };
    XMLHttpRequest.prototype.send = function (b) {
      const x = this, q = x.__qm || { m: 'GET', u: '' }, t0 = Date.now(), c = ctxOf(), up = urlParts(q.u), rb = shape(b);
      const rule = S.rules.length ? matchRule(q.m, q.u) : null;
      if (rule) {
        const f = fake(rule);
        setTimeout(() => {
          const def = (k, v) => { try { Object.defineProperty(x, k, { configurable: true, get: () => v }); } catch (_) { /* propriété figée */ } };
          def('readyState', 4); def('status', rule.fail ? 0 : f.status); def('statusText', rule.fail ? '' : 'OK'); def('responseText', rule.fail ? '' : f.body); def('response', rule.fail ? '' : f.body); def('responseURL', String(q.u));
          x.getResponseHeader = (h) => /^content-type$/i.test(h) ? f.ct : null; x.getAllResponseHeaders = () => 'content-type: ' + f.ct + '\r\n';
          push({ t: t0, m: q.m, ...up, st: rule.fail ? 0 : f.status, ms: Date.now() - t0, ct: f.ct, kb: Math.round(f.body.length / 102.4) / 10, rb, rs: '', mocked: true, kind: 'xhr', ...c });
          ['readystatechange', rule.fail ? 'error' : 'load', 'loadend'].forEach(n => { try { const ev = new Event(n); if (typeof x['on' + n] === 'function') x['on' + n](ev); x.dispatchEvent(ev); } catch (_) { /* écouteur en erreur */ } });
        }, f.delay);
        return;
      }
      x.addEventListener('loadend', () => { try { const ct = (x.getResponseHeader('content-type') || ''); let tx = ''; try { tx = x.responseType === '' || x.responseType === 'text' ? x.responseText : ''; } catch (_) { tx = ''; } push({ t: t0, m: q.m, ...up, st: x.status, ms: Date.now() - t0, ct: ct.split(';')[0], kb: Math.round(tx.length / 102.4) / 10, rb, rs: sampleOf(tx, ct), mocked: false, kind: 'xhr', ...c }); } catch (_) { /* ignoré */ } });
      return os.apply(this, arguments);
    };
    // Appels partis avant la pose des crochets (chargement de la page) : lus une fois, sans déclencheur ni réponse
    try { performance.getEntriesByType('resource').filter(e => /fetch|xmlhttprequest/.test(e.initiatorType)).forEach(e => { const up = urlParts(e.name); push({ t: Math.round(performance.timeOrigin + e.startTime), m: 'GET', ...up, st: e.responseStatus || 0, ms: Math.round(e.duration), ct: '', kb: Math.round((e.encodedBodySize || 0) / 102.4) / 10, rb: '', rs: '', mocked: false, kind: 'chargement', ev: null, focus: null, page: location.pathname }); }); } catch (_) { /* non supporté */ }
  }
  const S = window.__qaMock;
  if (setRules) S.rules = Array.isArray(rules) ? rules : [];
  const out = S.q; S.q = [];
  return { url: location.href, active: S.rules.filter(r => r.on !== false).length, calls: out };
}

// ---------------- Analyse (sans IA) ----------------
const MOCK_TRACK = /(google-analytics|googletagmanager|doubleclick|facebook\.(com|net)|hotjar|segment\.(io|com)|mixpanel|amplitude|clarity\.ms|criteo|tiktok|snapchat|adsrvr|taboola|outbrain|sentry\.io|datadoghq|newrelic|onetrust|cookielaw|tealium|piwik|matomo|optimizely|fullstory|logrocket|\/collect\b|\/track\b|\/analytics\b|\/beacon\b)/i;
const MOCK_PAY = /(pay(ment)?s?\b|checkout|3ds|3d-?secure|stripe|adyen|paypal|braintree|klarna|mollie|worldpay|cybersource|authoriz|\/charge|order\/(confirm|place|submit)|transaction)/i;
const MOCK_AUTH = /(login|signin|sign-in|logout|\/token|oauth|\/auth\b|\/session|password|otp|2fa|captcha|register|signup)/i;
const MOCK_SC = {
  ok: ['✅ Succès (réponse capturée)', 'La réponse observée est rejouée telle quelle.'],
  empty: ['📭 Réponse vide', 'Liste ou objet vide : teste les écrans « aucun résultat ».'],
  e500: ['💥 Erreur 500', 'Panne du serveur : teste le message d’erreur et la reprise.'],
  e401: ['🔒 401 non autorisé', 'Session expirée : teste la redirection vers la connexion.'],
  e422: ['⚠ 422 validation', 'Données refusées : teste les messages sous les champs.'],
  e429: ['⏱ 429 trop de requêtes', 'Teste le message d’attente et le nouvel essai.'],
  slow: ['🐢 Lent (3 s)', 'Réponse retardée : teste l’indicateur de chargement et les délais.'],
  off: ['📴 Réseau coupé', 'L’appel échoue sans réponse : teste le mode hors ligne.'],
  blk: ['🚫 Bloquer (204)', 'Appel neutralisé : écarte le bruit (mesure, publicité) des tests.']
};
const MOCK_TYPES = { track: 'Mesure / tiers', pay: 'Paiement', auth: 'Connexion', write: 'Écriture', read: 'Lecture' };
const mockPg = (s) => `<span data-no-i18n>${mockEsc(s)}</span>`;   // texte venant de la page testée : jamais traduit
const mockEsc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
/** Chemin normalisé : identifiants numériques, UUID et jetons longs → « :id ». */
function mockNormPath(p) { return String(p || '/').split('/').map(s => (/^\d{2,}$/.test(s) || /^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(s) || /^[0-9a-f]{16,}$/i.test(s) || /^[A-Za-z0-9_-]{22,}$/.test(s) && /\d/.test(s)) ? ':id' : s).join('/') || '/'; }
function mockType(g) {
  const u = g.host + g.path;
  if (MOCK_TRACK.test(u)) return 'track';
  if (MOCK_PAY.test(u)) return 'pay';
  if (MOCK_AUTH.test(u)) return 'auth';
  return g.m === 'GET' || g.m === 'HEAD' ? 'read' : 'write';
}
/** Regroupe les appels par terminaison (méthode + domaine + chemin normalisé) et prépare les propositions. */
function mockGroups(calls, firstHost) {
  const map = new Map();
  for (const c of calls) {
    if (c.scheme && !/^https?:$/.test(c.scheme)) continue;
    const path = mockNormPath(c.path), key = c.m + ' ' + c.host + path;
    let g = map.get(key);
    if (!g) { g = { key, m: c.m, host: c.host, path, n: 0, st: {}, ms: 0, maxMs: 0, kb: 0, sample: '', rb: '', ct: '', mocked: 0, trig: new Map(), pages: new Set(), thirdParty: !!firstHost && c.host !== firstHost }; map.set(key, g); }
    g.n++; g.st[c.st] = (g.st[c.st] || 0) + 1; g.ms += c.ms || 0; g.maxMs = Math.max(g.maxMs, c.ms || 0); g.kb = Math.max(g.kb, c.kb || 0);
    if (c.rs && !g.sample && c.st < 400) g.sample = c.rs; if (c.rb && !g.rb) g.rb = c.rb; if (c.ct && !g.ct) g.ct = c.ct; if (c.mocked) g.mocked++;
    g.pages.add(c.page || '/');
    const tk = c.ev ? c.ev.type + '|' + (c.ev.label || c.ev.sel) : (c.kind === 'chargement' ? 'chargement|' : 'auto|');
    let tr = g.trig.get(tk); if (!tr) { tr = { ev: c.ev, focus: c.focus, kind: c.kind, page: c.page || '/', n: 0 }; g.trig.set(tk, tr); } tr.n++;
  }
  const arr = [...map.values()];
  arr.forEach(g => { g.type = mockType(g); g.avg = g.n ? Math.round(g.ms / g.n) : 0; g.status = Object.keys(g.st).map(Number).sort((a, b) => b - a)[0] || 0; g.prop = mockPropose(g); g.sc = g.prop.sc[0]; g.active = false; });
  return arr.sort((a, b) => (a.type === 'track') - (b.type === 'track') || b.n - a.n);
}
/** Ce qu'il est utile de simuler pour cet appel, avec la raison. */
function mockPropose(g) {
  const bad = Object.keys(g.st).some(s => Number(s) >= 400 || Number(s) === 0);
  if (g.type === 'track') return { sc: ['blk', 'off'], why: 'Appel de mesure ou de service tiers : à neutraliser pour des tests rapides, stables et sans pollution des statistiques.' };
  if (g.type === 'pay') return { sc: ['ok', 'e422', 'e500', 'slow', 'off'], why: 'Paiement : à simuler en recette (jamais de vraie transaction) avec succès, refus de carte, panne et lenteur.' };
  if (g.type === 'auth') return { sc: ['ok', 'e401', 'e429', 'e500'], why: 'Connexion : simuler le succès, l’échec d’identifiants, la limite de tentatives et l’expiration de session.' };
  if (g.type === 'write') return { sc: ['ok', 'e422', 'e500', 'slow', 'off'], why: 'Écriture : évite de modifier de vraies données et permet de tester les refus de validation et les pannes.' };
  const l = ['ok', 'empty', 'e500'];
  if (g.maxMs > 800) l.push('slow');
  return { sc: l, why: bad ? 'Cet appel a déjà échoué pendant la capture : rejouez l’erreur de façon fiable.' : 'Lecture : vérifier l’affichage avec des données connues, vides, ou en panne' + (g.maxMs > 800 ? ' ; appel lent (' + g.maxMs + ' ms) à tester avec latence.' : '.') };
}
/** Règle appliquée à la page pour le scénario choisi. */
function mockRuleOf(g, sc, bodyOverride) {
  const base = { m: g.m, host: g.host, path: g.path.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/:id/g, '[^/]+'), key: g.key, sc, on: true };
  const okBody = bodyOverride != null ? bodyOverride : (g.sample || (g.m === 'GET' ? '{}' : '{"ok":true}'));
  const emptyOf = (b) => { try { const j = JSON.parse(b); if (Array.isArray(j)) return '[]'; if (j && typeof j === 'object') { const o = {}; Object.keys(j).forEach(k => { o[k] = Array.isArray(j[k]) ? [] : (j[k] && typeof j[k] === 'object' ? {} : j[k]); }); return JSON.stringify(o); } } catch (_) { /* non JSON */ } return '{}'; };
  const okSt = g.status && g.status < 300 ? g.status : (g.m === 'POST' ? 201 : 200);
  switch (sc) {
    case 'ok': return { ...base, status: okSt, body: okBody, ct: 'application/json', delay: 0 };
    case 'empty': return { ...base, status: 200, body: emptyOf(okBody), ct: 'application/json', delay: 0 };
    case 'e500': return { ...base, status: 500, body: '{"error":"Internal Server Error"}', ct: 'application/json', delay: 0 };
    case 'e401': return { ...base, status: 401, body: '{"error":"Unauthorized"}', ct: 'application/json', delay: 0 };
    case 'e422': return { ...base, status: 422, body: '{"error":"Validation failed","errors":[]}', ct: 'application/json', delay: 0 };
    case 'e429': return { ...base, status: 429, body: '{"error":"Too Many Requests"}', ct: 'application/json', delay: 0 };
    case 'slow': return { ...base, status: okSt, body: okBody, ct: 'application/json', delay: 3000 };
    case 'off': return { ...base, status: 0, body: '', ct: '', delay: 0, fail: true };
    default: return { ...base, status: 204, body: '', ct: '', delay: 0 };
  }
}
const mockUrlRe = (r) => (r.host ? 'https?://' + r.host.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') : '[^/]+') + r.path;
function mockPlaywright(rules) {
  const L = ["import { test } from '@playwright/test';", '', '// Simulations (mock) générées par QA007 — à adapter : les réponses sont des exemples réduits et masqués.', "test.beforeEach(async ({ page }) => {"];
  rules.forEach(r => {
    L.push(`  // ${r.m} ${r.host}${r.path.replace(/\[\^\/\]\+/g, ':id').replace(/\\/g, '')} — ${(MOCK_SC[r.sc] || [r.sc])[0]}`);
    L.push(`  await page.route(new RegExp(${JSON.stringify('^' + mockUrlRe(r) + '(\\?.*)?$')}), async (route) => {`);
    if (r.m !== '*') L.push(`    if (route.request().method() !== ${JSON.stringify(r.m)}) return route.fallback();`);
    if (r.delay) L.push(`    await new Promise((res) => setTimeout(res, ${r.delay}));`);
    if (r.fail) L.push("    return route.abort('failed');");
    else L.push(`    return route.fulfill({ status: ${r.status}, contentType: ${JSON.stringify(r.ct || 'application/json')}, body: ${JSON.stringify(r.body || '')} });`);
    L.push('  });');
  });
  L.push('});', '');
  return L.join('\n');
}
function mockMsw(rules) {
  const L = ["import { http, HttpResponse, delay } from 'msw';", '', '// Simulations (mock) générées par QA007 — réponses réduites et masquées, à compléter.', 'export const handlers = ['];
  rules.forEach(r => {
    const verb = r.m === '*' ? 'all' : r.m.toLowerCase();
    L.push(`  http.${verb}(${JSON.stringify('https://' + r.host + r.path.replace(/\[\^\/\]\+/g, ':id').replace(/\\/g, ''))}, async () => {`);
    if (r.delay) L.push(`    await delay(${r.delay});`);
    if (r.fail) L.push('    return HttpResponse.error();');
    else if (r.status === 204 || !r.body) L.push(`    return new HttpResponse(null, { status: ${r.status || 204} });`);
    else L.push(`    return new HttpResponse(${JSON.stringify(r.body)}, { status: ${r.status}, headers: { 'content-type': ${JSON.stringify(r.ct || 'application/json')} } });`);
    L.push('  }),');
  });
  L.push('];', '');
  return L.join('\n');
}
function mockMapMd(groups, sel) {
  const byPage = new Map();
  groups.forEach(g => g.trig.forEach(t => { const pk = t.page || '/'; if (!byPage.has(pk)) byPage.set(pk, new Map()); const m = byPage.get(pk); const k = t.ev ? `${t.ev.type} « ${t.ev.label || t.ev.sel} »` : (t.kind === 'chargement' ? 'au chargement de la page' : 'sans action de l’utilisateur'); if (!m.has(k)) m.set(k, { focus: t.focus, calls: [] }); m.get(k).calls.push(g); }));
  const L = ['# Carte des événements et des appels API', '', '_Générée par QA007. Les valeurs sensibles ne sont pas relevées._', ''];
  byPage.forEach((evs, page) => {
    L.push(`## Page ${page}`, '');
    evs.forEach((v, k) => {
      L.push(`### ${k}${v.focus && v.focus.label ? ` — focus : ${v.focus.label}` : ''}`);
      v.calls.forEach(g => L.push(`- \`${g.m} ${g.host}${g.path}\` — ${MOCK_TYPES[g.type]}, statut ${g.status || 'échec'}, ${g.avg} ms${sel.get(g.key) ? ` — mock : ${(MOCK_SC[sel.get(g.key)] || [''])[0]}` : ''}`));
      L.push('');
    });
  });
  return L.join('\n');
}
function mockDownload(name, text, type) {
  const b = new Blob([text], { type: type || 'text/plain' }), a = document.createElement('a');
  a.href = URL.createObjectURL(b); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}

// ---------------- Interface ----------------
async function openMockApiCard() {
  const FS = 'border:1px solid var(--bd);border-radius:8px;padding:6px 10px;margin:8px 0';
  const card = add('plan card-in', `<h3>🪄 Mock API — événements, appels et simulations</h3>
    <div class="meta">Sans IA. Observe les appels réseau de la page ouverte, les relie à l’action qui les a déclenchés (clic, formulaire, saisie), au champ qui avait le focus et à la page, puis <b>propose ce qu’il faut simuler</b>. Aucun appel n’est modifié tant que vous n’appliquez pas de simulation.</div>
    <fieldset style="${FS}"><legend><b>① Capture</b></legend>
      <div class="acts"><button class="primary" data-mk="start" title="Démarre l’observation des appels réseau de la page ouverte">⏺ Démarrer la capture</button><button data-mk="stop" title="Arrête l’observation (les appels déjà relevés sont gardés)" disabled>⏹ Arrêter</button><button data-mk="clear" title="Efface les appels relevés">🧹 Vider</button></div>
      <div class="meta" data-mk="log">Naviguez et utilisez la page : chaque appel est relevé avec son déclencheur.</div></fieldset>
    <fieldset style="${FS}"><legend><b>② Événements → appels (par page)</b></legend><div data-mk="map" class="meta">Rien de capturé pour l’instant.</div></fieldset>
    <fieldset style="${FS}"><legend><b>③ Propositions de simulation</b></legend>
      <div data-mk="props" class="meta">Les appels capturés apparaîtront ici avec ce qu’il est utile de simuler.</div>
      <div class="acts"><button class="primary" data-mk="apply" title="Applique les simulations cochées à la page ouverte : les appels correspondants reçoivent la réponse choisie" disabled>▶ Appliquer à la page</button><button data-mk="unapply" title="Remet la page en réel : plus aucun appel n’est simulé" disabled>↩ Retirer les simulations</button></div></fieldset>
    <fieldset style="${FS}"><legend><b>④ Exports</b></legend>
      <div class="acts"><button data-mk="pw" title="Télécharge les simulations cochées sous forme de test Playwright (page.route)" disabled>🎭 Playwright (.spec.ts)</button><button data-mk="msw" title="Télécharge les simulations cochées sous forme de handlers MSW" disabled>🧩 MSW (handlers.js)</button><button data-mk="json" title="Télécharge les règles de simulation cochées en JSON" disabled>📄 JSON (mocks.json)</button><button data-mk="md" title="Télécharge la carte des événements, du focus, des pages et des appels API" disabled>🗺 Carte (.md)</button></div></fieldset>`, true);
  const q = (k) => card.querySelector(`[data-mk=${k}]`);
  let tabId = null, timer = null, calls = [], groups = [], firstHost = '', applied = false;
  const sel = new Map(), on = new Map(), bodies = new Map();
  const rulesNow = () => groups.filter(g => on.get(g.key)).map(g => mockRuleOf(g, sel.get(g.key) || g.sc, bodies.get(g.key)));
  const run = async (rules, set) => { const [r] = await chrome.scripting.executeScript({ target: { tabId }, world: 'MAIN', func: mockTick, args: [rules || [], !!set] }); return r && r.result; };
  function renderMap() {
    const el = q('map'); if (!groups.length) { el.textContent = 'Rien de capturé pour l’instant.'; return; }
    const byPage = new Map();
    groups.forEach(g => g.trig.forEach(t => { const pk = t.page || '/'; if (!byPage.has(pk)) byPage.set(pk, new Map()); const m = byPage.get(pk); const k = t.ev ? t.ev.type + '|' + (t.ev.label || t.ev.sel) : (t.kind === 'chargement' ? 'chargement|' : 'auto|'); if (!m.has(k)) m.set(k, { ev: t.ev, focus: t.focus, kind: t.kind, calls: [] }); m.get(k).calls.push(g); }));
    el.innerHTML = [...byPage.entries()].map(([page, evs]) => `<div style="margin:4px 0"><b>📄 ${mockEsc(page)}</b>${[...evs.values()].map(v => `<div style="border-left:3px solid var(--accent,#6d5dfc);padding:2px 8px;margin:3px 0"><div>${v.ev ? `<b>${mockEsc(v.ev.type)}</b> « ${mockPg(v.ev.label || v.ev.sel)} »` : (v.kind === 'chargement' ? '<b>chargement</b> de la page' : '<b>sans action</b> de l’utilisateur')}${v.focus && v.focus.label ? ` <span class="meta">· <span>focus :</span> ${mockPg(v.focus.label)}</span>` : ''}</div>${v.calls.map(g => `<div class="meta">→ <code>${mockEsc(g.m)} ${mockEsc(g.host + g.path)}</code> ${g.status >= 400 || !g.status ? '❌' : '✔'} ${g.status ? g.status : '<span>échec</span>'} · ${g.avg} ms${g.mocked ? ' · 🪄 <span>simulé</span>' : ''}</div>`).join('')}</div>`).join('')}</div>`).join('');
  }
  function renderProps() {
    const el = q('props'); if (!groups.length) { el.textContent = 'Les appels capturés apparaîtront ici avec ce qu’il est utile de simuler.'; return; }
    el.innerHTML = groups.map((g, i) => `<div style="border:1px solid var(--bd);border-radius:8px;padding:6px 8px;margin:5px 0;${g.type === 'track' ? 'opacity:.85' : ''}">
      <label style="display:flex;gap:6px;align-items:flex-start;font-weight:400"><input type="checkbox" data-mki="${i}" ${on.get(g.key) ? 'checked' : ''} style="width:auto;margin-top:3px">
        <span><b>${mockEsc(g.m)}</b> <code style="word-break:break-all">${mockEsc(g.host + g.path)}</code> <span class="meta">· <span>${mockEsc(MOCK_TYPES[g.type])}</span>${g.thirdParty ? ' · <span>tiers</span>' : ''} · ${g.n} <span>appel(s)</span> · ${g.status ? g.status : '<span>échec</span>'} · ${g.avg} ms</span></span></label>
      <div class="meta">💡 ${mockEsc(g.prop.why)}</div>
      <div class="acts" style="align-items:center"><select data-mks="${i}" aria-label="Scénario">${[['Proposés', g.prop.sc], ['Autres', Object.keys(MOCK_SC).filter(k => !g.prop.sc.includes(k))]].filter(x => x[1].length).map(([lb, ks]) => `<optgroup label="${lb}">${ks.map(k => `<option value="${k}" ${k === (sel.get(g.key) || g.sc) ? 'selected' : ''} title="${mockEsc(MOCK_SC[k][1])}">${mockEsc(MOCK_SC[k][0])}</option>`).join('')}</optgroup>`).join('')}</select>
      ${g.sample ? `<details><summary class="meta">Réponse capturée (réduite)</summary><textarea data-mkb="${i}" rows="4" style="width:100%;font-family:monospace;font-size:11px">${mockEsc(bodies.has(g.key) ? bodies.get(g.key) : g.sample)}</textarea></details>` : ''}</div></div>`).join('');
    const has = groups.length > 0; ['pw', 'msw', 'json', 'md'].forEach(k => { q(k).disabled = !has; });
    q('apply').disabled = !groups.some(g => on.get(g.key)); q('unapply').disabled = !applied;
  }
  async function poll() {
    try {
      const r = await run(applied ? rulesNow() : null, false); if (!r) return;
      if (r.calls && r.calls.length) { calls = calls.concat(r.calls).slice(-2000); regroup(); }
      q('log').textContent = `⏺ Capture en cours · ${calls.length} appel(s) · ${groups.length} point(s) d’accès${applied ? ` · 🪄 ${r.active} simulation(s) active(s)` : ''}`;
    } catch (e) { stop(); q('log').textContent = '❌ Capture arrêtée : ' + e.message; }
  }
  function regroup() {
    const keep = new Map(groups.map(g => [g.key, g.mocked]));
    groups = mockGroups(calls, firstHost);
    groups.forEach(g => { if (!sel.has(g.key)) sel.set(g.key, g.sc); if (!on.has(g.key)) on.set(g.key, g.type === 'track'); });
    renderMap(); renderProps();
  }
  function stop() { if (timer) clearInterval(timer); timer = null; q('start').disabled = false; q('stop').disabled = true; }
  q('start').onclick = async () => {
    const tab = await getTab();
    if (!tab || !/^https?:/.test(tab.url || '')) { add('err', '🪄 La capture ne lit que les pages web (http/https).'); return; }
    tabId = tab.id; try { firstHost = new URL(tab.url).host; } catch (_) { firstHost = ''; }
    q('start').disabled = true; q('stop').disabled = false;
    await poll(); timer = setInterval(poll, 1200);
  };
  q('stop').onclick = () => { stop(); q('log').textContent = `⏹ Capture arrêtée · ${calls.length} appel(s).`; };
  q('clear').onclick = () => { calls = []; groups = []; sel.clear(); on.clear(); bodies.clear(); renderMap(); renderProps(); q('log').textContent = 'Capture vidée.'; };
  card.addEventListener('change', (e) => {
    const c = e.target.closest('[data-mki]'), s = e.target.closest('[data-mks]'), b = e.target.closest('[data-mkb]');
    if (c) { on.set(groups[+c.dataset.mki].key, c.checked); q('apply').disabled = !groups.some(g => on.get(g.key)); if (applied) q('apply').click(); }
    if (s) { sel.set(groups[+s.dataset.mks].key, s.value); if (applied) q('apply').click(); }
    if (b) { bodies.set(groups[+b.dataset.mkb].key, b.value); if (applied) q('apply').click(); }
  });
  q('apply').onclick = async () => {
    if (tabId == null) { const t = await getTab(); tabId = t && t.id; } if (tabId == null) return;
    applied = true; try { const r = await run(rulesNow(), true); q('log').textContent = `🪄 ${r ? r.active : 0} simulation(s) appliquée(s) à la page : relancez l’action pour voir le résultat.`; } catch (e) { applied = false; q('log').textContent = '❌ ' + e.message; }
    q('unapply').disabled = !applied;
  };
  q('unapply').onclick = async () => { applied = false; try { await run([], true); } catch (_) { /* onglet fermé */ } q('log').textContent = '↩ Simulations retirées (la page est de nouveau réelle).'; q('unapply').disabled = true; };
  const sels = () => { const m = new Map(); groups.forEach(g => { if (on.get(g.key)) m.set(g.key, sel.get(g.key) || g.sc); }); return m; };
  q('pw').onclick = () => mockDownload('mocks.spec.ts', mockPlaywright(rulesNow()), 'text/plain');
  q('msw').onclick = () => mockDownload('handlers.js', mockMsw(rulesNow()), 'text/javascript');
  q('json').onclick = () => mockDownload('mocks.json', JSON.stringify({ version: 1, rules: rulesNow() }, null, 2), 'application/json');
  q('md').onclick = () => mockDownload('carte-evenements-api.md', mockMapMd(groups, sels()), 'text/markdown');
  card.__mockApi = { groups: () => groups, rules: rulesNow, sel, on };
  return card;
}
const _mkBtn = typeof document !== 'undefined' && document.getElementById('mockApiBtn');
if (_mkBtn) _mkBtn.onclick = () => openMockApiCard();
