// ⚖️ Agent juridique — compléments de la page du module :
//  1. 🔗 Pages et parcours liés à chaque référentiel (legalCfg.refPages = { ref: { pages: "url par ligne", scn: id } }) :
//     chaque page est ouverte et contrôlée avec SES règles ; un parcours (scénario sauvegardé) est rejoué avec le contrôle
//     juridique à chaque nouvelle page, limité aux règles qui le citent.
//  2. 🧭 Test juridique d'un parcours (scénario, adresses ou étapes décrites) : contrôle à chaque nouvelle page.
//  3. 🦶 Tests des liens du pied de page (module 🎯 Page uniquement) : présence des liens obligatoires, page cible joignable (statut HTTP), libellé,
//     cohérence avec la page ouverte ; bugs avec capture du pied de page et tableau global.
// Lecture seule sur le site : navigation uniquement, aucun clic ni saisie (sauf parcours rejoué par l'exécution habituelle).

/** Pages liées : URL absolues (les chemins « /cgv » sont résolus sur le site de l'onglet). */
function legalLinkedTargets(cfg, origin) {
  const byUrl = new Map(), byScn = new Map();
  for (const ref of cfg.refs || []) {
    const t = (cfg.refPages || {})[ref]; if (!t) continue;
    for (const line of String(t.pages || '').split(/\n+/).map(x => x.trim()).filter(Boolean)) {
      let u; try { u = new URL(line, origin).href.split('#')[0]; } catch (_) { continue; }
      if (!/^https?:/.test(u)) continue;
      if (!byUrl.has(u)) byUrl.set(u, []); byUrl.get(u).push(ref);
    }
    if (t.scn) { if (!byScn.has(t.scn)) byScn.set(t.scn, []); byScn.get(t.scn).push(ref); }
  }
  return { pages: [...byUrl].map(([url, refs]) => ({ url, refs })), scns: [...byScn].map(([id, refs]) => ({ id, refs })) };
}

/** Résultat juridique d'une page (audit IA + contrôle IHM) avec défauts proposés, création après approbation. */
function legalShowPageResult(audit, ihm, auditErr, cfg, title) {
  const proposed = legalDefectsFrom(audit, ihm || { checks: [], url: audit && audit.url }, cfg);
  const url = (audit && audit.url) || (ihm && ihm.url) || '';
  const el = add('bot legal', (title ? `<h3>${title}</h3>` : '') + legalAgentHtml({ audit, ihm: ihm || { checks: [], url }, auditErr, proposed }), true);
  const create = el.querySelector('[data-lg=create]');
  if (create) create.onclick = async () => {
    const picked = [...el.querySelectorAll('[data-lg-pick]')].filter(c => c.checked).map(c => proposed[+c.dataset.lgPick]);
    if (!picked.length) return add('sys', 'Aucun défaut coché.');
    create.disabled = true;
    const made = await legalCreateDefects(picked, url);
    create.replaceWith(Object.assign(document.createElement('div'), { className: 'meta', textContent: `✔ ${made.filter(m => !m.dup).length} défaut(s) créé(s) dans QA-ALM, ${made.filter(m => m.dup).length} déjà existant(s) : ${made.map(m => m.id).join(', ')}` }));
  };
  const alm = el.querySelector('[data-lg=alm]'); if (alm) alm.onclick = () => chrome.tabs.create({ url: chrome.runtime.getURL('qa-alm.html') });
  return el;
}

/** ▶ Contrôle des pages et parcours liés aux référentiels cochés. */
async function legalRunLinked(btn) {
  const cfg = await getLegalConfig();
  const tab = await getTab().catch(() => null);
  if (!tab || !/^https?:/.test(tab.url || '')) { add('err', '⚖️ Ouvre d’abord une page du site à contrôler (http/https).'); return; }
  const { pages, scns } = legalLinkedTargets(cfg, new URL(tab.url).origin);
  if (!pages.length && !scns.length) { add('sys', '⚖️ Aucune page ni aucun parcours lié aux règles cochées : renseigne « 🔗 Pages / parcours » sous chaque référentiel.'); return; }
  if (btn) btn.disabled = true;
  const label = (refs) => refs.map(r => (LEGAL_REFS.find(x => x[0] === r) || [r, r])[1]).join(' · ');
  try {
    add('sys', `⚖️ Contrôle des pages liées : ${pages.length} page(s)${scns.length ? ` et ${scns.length} parcours` : ''}.`);
    for (let k = 0; k < pages.length; k++) {
      const p = pages[k], sub = { ...cfg, refs: p.refs };
      const opId = typeof opStart === 'function' ? opStart(`⚖️ Page liée ${k + 1}/${pages.length}`) : null;
      try {
        await ihmGoto(tab.id, p.url);
        let audit = null, auditErr = '', ihm = null;
        try { ihm = await runLegalIhm(tab.id, sub); } catch (e) { ihm = null; }
        if (ihm) ihm.checks = ihm.checks.filter(c => !c.ref || p.refs.includes(c.ref) || p.refs.includes(LEGAL_IHM_REF[c.id]));
        try { audit = await runLegalAudit(tab.id, sub); } catch (e) { auditErr = e.message; }
        legalShowPageResult(audit, ihm, auditErr, sub, `🔗 Page liée ${k + 1}/${pages.length} — ${legalEsc(p.url)}<div class="meta">Règles contrôlées : ${legalEsc(label(p.refs))}</div>`);
      } catch (e) { add('err', `⚖️ ${p.url} : ${e.message}`); }
      finally { if (opId != null && typeof opEnd === 'function') opEnd(opId); }
    }
    for (const s of scns) {
      const sc = typeof getScenario === 'function' ? await getScenario(s.id) : null;
      if (!sc) { add('err', '⚖️ Parcours introuvable (scénario supprimé ?) pour : ' + label(s.refs)); continue; }
      add('sys', `⚖️ Parcours « ${esc(sc.name)} » : contrôle juridique à chaque nouvelle page (${esc(label(s.refs))}).`);
      window.legalRunOverride = { refs: s.refs };
      try { await replayScenario(sc, 'juridique'); } finally { window.legalRunOverride = null; }
    }
    add('sys', '⚖️ Contrôle des pages et parcours liés terminé.');
  } finally { if (btn) btn.disabled = false; }
}

// ---------- 🧭 Test juridique d'un parcours ----------
/** Exécute un parcours (scénario sauvegardé, adresses ou étapes décrites) avec le contrôle juridique des règles cochées à chaque nouvelle page. */
async function legalRunParcours(btn, { scnId = '', text = '', out = null } = {}) {
  const cfg = await getLegalConfig();
  const say = (t) => { if (out) out.textContent = t; };
  if (!(cfg.refs || []).length) { say('⚠ Coche au moins une règle du référentiel.'); return null; }
  if (typeof run !== 'undefined' && run) { say('⚠ Une exécution est en cours : lance le parcours après son arrêt.'); return null; }
  const lines = String(text || '').split(/\n+/).map(x => x.trim()).filter(Boolean);
  if (!scnId && !lines.length) { say('⚠ Choisis un scénario ou décris le parcours (une étape ou une adresse par ligne).'); return null; }
  const tab = await getTab().catch(() => null);
  if (!tab || !/^https?:/.test(tab.url || '')) { say('⚠ Ouvre d’abord une page du site (http/https).'); return null; }
  if (btn) btn.disabled = true;
  const refsLbl = cfg.refs.map(r => (LEGAL_REFS.find(x => x[0] === r) || [r, r])[1]).join(' · ');
  if (typeof legalSeen !== 'undefined') legalSeen = new Set(); // chaque page du parcours est contrôlée, même déjà vue
  window.legalRunOverride = { refs: cfg.refs, parcours: true };
  let res = null;
  try {
    if (scnId) {
      const sc = typeof getScenario === 'function' ? await getScenario(scnId) : null;
      if (!sc) { say('⚠ Scénario introuvable (supprimé ?).'); return null; }
      add('sys', `🧭⚖️ Parcours « ${esc(sc.name)} » testé juridiquement : contrôle à chaque nouvelle page (${esc(refsLbl)}).`);
      say('⏳ Parcours en cours…');
      res = await replayScenario(sc, 'juridique');
    } else if (lines.every(l => /^(https?:\/\/|\/)/i.test(l))) {
      // Parcours d'adresses : chaque page est ouverte puis contrôlée
      add('sys', `🧭⚖️ Parcours de ${lines.length} page(s) testé juridiquement (${esc(refsLbl)}).`);
      for (let k = 0; k < lines.length; k++) {
        let u; try { u = new URL(lines[k], tab.url).href; } catch (_) { add('err', '⚖️ Adresse invalide : ' + lines[k]); continue; }
        say(`⏳ Page ${k + 1}/${lines.length} : ${u}`);
        await ihmGoto(tab.id, u);
        let ihm = null, audit = null, err = '';
        try { ihm = await runLegalIhm(tab.id, cfg); } catch (_) { ihm = null; }
        try { audit = await runLegalAudit(tab.id, cfg); } catch (e) { err = e.message; }
        legalShowPageResult(audit, ihm, err, cfg, `🧭 Parcours — page ${k + 1}/${lines.length} — ${legalEsc(u)}`);
      }
      res = { pages: lines.length };
    } else {
      // Parcours décrit : plan exécuté par l'agent (règles habituelles : pas de paiement), contrôle juridique à chaque nouvelle page
      const S = (a) => ({ action: a, expected: 'L’étape est réalisée et la page affichée', src: a, srcExpected: 'L’étape est réalisée et la page affichée', site: null, squad: null, hint: '', figma: null });
      const p = { title: 'Parcours juridique', preconditions: 'Contrôle juridique à chaque nouvelle page', startUrl: tab.url, steps: lines.map(S), vars: {}, hints: [] };
      try { const ag = await getActiveAgent(); p.agent = ag ? { id: ag.id, name: ag.name } : null; } catch (_) { /* agent inconnu */ }
      add('sys', `🧭⚖️ Parcours décrit (${lines.length} étape(s)) testé juridiquement : contrôle à chaque nouvelle page (${esc(refsLbl)}).`);
      say('⏳ Parcours en cours…');
      res = await execute(p, renderPlan(p, false));
    }
    const n = typeof legalSeen !== 'undefined' ? legalSeen.size : 0;
    say(`✔ Parcours terminé${n ? ` : ${n} page(s) contrôlée(s)` : ''}. Les constats de chaque page sont dans le fil, avec la proposition de défauts.`);
    add('sys', `⚖️ Test juridique du parcours terminé${n ? ` : ${n} page(s) contrôlée(s)` : ''}.`);
    return res;
  } catch (e) { say('❌ ' + e.message); return null; }
  finally { window.legalRunOverride = null; if (btn) btn.disabled = false; }
}

// ---------- 🦶 Liens du pied de page (utilisés par le module 🎯 Page) ----------
const LEGAL_FOOTER_REQ = [
  { id: 'mentions', label: 'Mentions légales', re: /mentions?\s+l[ée]gales|informations?\s+l[ée]gales|\bl[ée]gal\b|legal\s+notice/i, hre: /mention|legal|juridique/i, ref: 'mentions', grav: 'Critique' },
  { id: 'cgv', label: 'Conditions générales de vente', re: /\bcgv\b|\bcgu\b|conditions\s+g[ée]n[ée]rales|terms/i, hre: /cgv|cgu|conditions-g|terms/i, ref: 'cgv', grav: 'Critique' },
  { id: 'rgpd', label: 'Politique de confidentialité / données personnelles', re: /confidentialit|donn[ée]es\s+personnelles|vie\s+priv[ée]e|privacy|rgpd|protection\s+des\s+donn/i, hre: /confidential|donnees|donn[ée]es|vie-privee|privacy|rgpd/i, ref: 'rgpd', grav: 'Majeure' },
  { id: 'cookies', label: 'Gestion des cookies', re: /cookie|traceur|consentement|pr[ée]f[ée]rences\s+(de\s+)?(confidentialit|publicit)/i, hre: /cookie|traceur|consent/i, ref: 'cookies', grav: 'Majeure' },
  { id: 'mediation', label: 'Médiateur de la consommation', re: /m[ée]diat(eur|ion)/i, hre: /mediat/i, ref: 'mediation', grav: 'Majeure' },
  { id: 'access', label: 'Accessibilité : état de conformité', re: /accessibilit/i, hre: /accessib|rgaa|a11y/i, ref: null, grav: 'Majeure' },
  { id: 'contact', label: 'Contact / service client', re: /contact|service\s+client|\baide\b|\bfaq\b|nous\s+[ée]crire/i, hre: /contact|service-client|aide|faq/i, ref: null, grav: 'Mineure' }
];
/** Un lien (libellé, adresse, aria-label) correspond-il à l'exigence ? */
function legalReqMatch(req, l) {
  let h = ''; try { h = decodeURIComponent(String(l.raw || l.h || '')); } catch (_) { h = String(l.raw || l.h || ''); }
  h = h.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  return req.re.test(l.t || '') || req.re.test(l.aria || '') || !!(req.hre && /^(https?:|\/)/i.test(h) && req.hre.test(h.replace(/^https?:\/\/[^/]+/i, '')));
}
const LEGAL_WARN_RE = /^(page cible à vérifier|lien présent mais masqué|bouton)/;
/** Exécuté dans la page : liens du pied de page (tous les pieds de page réels, barre légale, shadow DOM) + liens légaux ailleurs sur la page. pats = [{id, src, fl, hsrc}] */
function __legalFooterInPage(pats) {
  const vis = (el) => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none'; };
  const deep = (root, sel, out) => { out = out || []; root.querySelectorAll(sel).forEach(e => out.push(e)); root.querySelectorAll('*').forEach(e => { if (e.shadowRoot) deep(e.shadowRoot, sel, out); }); return out; };
  const docH = Math.max(document.body ? document.body.scrollHeight : 0, document.documentElement.scrollHeight, 1);
  const absTop = (el) => el.getBoundingClientRect().top + window.scrollY;
  // 1. pieds de page « réels » : balise footer / role=contentinfo, puis conteneurs nommés footer / legal / bottom hors fenêtres, cartes et cookies
  const noise = /(^|[\s_-])(modal|dialog|popup|popin|drawer|card|panel|toast|banner|table|form|widget|sheet|dropdown|tooltip)([\s_-]|$)/i;
  const strong = [...deep(document, 'footer,[role=contentinfo]')].filter(f => !f.closest('dialog,[role=dialog],[aria-modal=true]'));
  const named = deep(document, '[class*=footer i],[id*=footer i],[class*=legal i],[id*=legal i],[class*=bottom-bar i],[class*=colophon i],[class*=baseline i],[class*=mentions i],[class*=pied i]')
    .filter(f => !strong.some(o => o === f || o.contains(f)) && !noise.test((f.className && f.className.baseVal === undefined ? f.className : '') + ' ' + (f.id || '')) && !f.closest('dialog,[role=dialog],[aria-modal=true]') && absTop(f) > docH * 0.45);
  const all = [...strong, ...named];
  const top = all.filter(f => !all.some(o => o !== f && o.contains(f)));
  const grab = (root, where) => deep(root, 'a[href],button,[role=button],[role=link]').map(a => {
    const img = a.querySelector && a.querySelector('img[alt],svg title');
    const t = (a.innerText || a.textContent || a.getAttribute('aria-label') || a.title || (img && (img.alt || img.textContent)) || '').replace(/\s+/g, ' ').trim().slice(0, 100);
    const isA = a.tagName === 'A' && a.getAttribute('href') != null;
    return { t, aria: (a.getAttribute('aria-label') || a.title || '').slice(0, 100), h: isA ? a.href : '', raw: isA ? a.getAttribute('href') : '', kind: isA ? 'a' : 'button', blank: a.target === '_blank', rel: a.rel || '', vis: vis(a), where, y: Math.round(absTop(a)) };
  });
  const links = []; top.forEach(f => grab(f, 'footer').forEach(l => links.push(l)));
  // 2. liens légaux ailleurs sur la page (en-tête, bandeau, bas de page hors balise footer)
  const re = pats.map(p => ({ id: p.id, re: new RegExp(p.src, p.fl), hre: p.hsrc ? new RegExp(p.hsrc, 'i') : null }));
  const inFoot = (el) => top.some(f => f.contains(el));
  const extra = grab(document, 'page').filter((l) => {
    if (links.some(x => x.h === l.h && x.t === l.t && x.y === l.y)) return false;
    let h = ''; try { h = decodeURIComponent(l.raw || ''); } catch (_) { h = l.raw || ''; }
    h = h.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    return re.some(r => r.re.test(l.t) || r.re.test(l.aria) || (r.hre && l.kind === 'a' && r.hre.test(h.replace(/^https?:\/\/[^/]+/i, ''))));
  });
  return { found: top.length > 0, tag: top.length ? top.map(f => f.tagName.toLowerCase() + (f.id ? '#' + f.id : (typeof f.className === 'string' && f.className ? '.' + f.className.trim().split(/\s+/)[0] : ''))).slice(0, 3).join(' + ') : '', links, extra: extra.slice(0, 80), docH };
}
/** Descend jusqu'en bas (pieds de page chargés au défilement), puis lit les liens. */
async function legalReadFooter(tabId) {
  const pats = LEGAL_FOOTER_REQ.map(r => ({ id: r.id, src: r.re.source, fl: r.re.flags, hsrc: r.hre ? r.hre.source : '' }));
  const down = () => chrome.scripting.executeScript({ target: { tabId }, func: () => { window.scrollTo(0, document.documentElement.scrollHeight); try { window.dispatchEvent(new Event('scroll')); } catch (_) { /* ignoré */ } return document.documentElement.scrollHeight; } });
  let h0 = 0;
  for (let i = 0; i < 3; i++) { const [r] = await down(); const h = r && r.result; await sleep(700); if (h === h0) break; h0 = h; }
  const [inj] = await chrome.scripting.executeScript({ target: { tabId }, func: __legalFooterInPage, args: [pats] });
  return inj && inj.result;
}
/** Vérifie une adresse : statut HTTP, adresse finale, titre de la page cible. */
async function legalCheckUrl(u) {
  if (/^(mailto|tel|sms):/i.test(u)) return { status: 'n/a', ok: true, note: 'lien ' + u.split(':')[0] };
  if (!/^https?:/i.test(u)) return { status: 'n/a', ok: false, note: 'lien non navigable (' + String(u).slice(0, 30) + ')' };
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 12000);
  try {
    const r = await fetch(u, { method: 'GET', redirect: 'follow', credentials: 'include', signal: ctl.signal, cache: 'no-store' });
    let title = '';
    if (/text\/html/i.test(r.headers.get('content-type') || '')) { const txt = (await r.text()).slice(0, 60000); const m = txt.match(/<title[^>]*>([\s\S]*?)<\/title>/i); title = m ? m[1].replace(/\s+/g, ' ').trim().slice(0, 120) : ''; }
    return { status: r.status, ok: r.ok, final: r.url, title, redirected: r.redirected };
  } catch (e) { return { status: 'erreur', ok: false, note: e.name === 'AbortError' ? 'délai dépassé (12 s)' : 'injoignable : ' + e.message }; }
  finally { clearTimeout(t); }
}
const legalNormTxt = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
/** Teste les liens du pied de page de la page ouverte et affiche le tableau avec bugs. */
async function legalFooterTest(btn, out) {
  const cfg = await getLegalConfig();
  const tab = await getTab().catch(() => null);
  if (!tab || !/^https?:/.test(tab.url || '')) { out.innerHTML = '<div class="meta">⚠ Ouvre d’abord la page à contrôler (http/https).</div>'; return null; }
  if (btn) btn.disabled = true;
  out.innerHTML = '<div class="meta">🦶 Lecture du pied de page…</div>';
  try {
    const f = await legalReadFooter(tab.id);
    if (!f || (!f.found && !(f.extra || []).length)) { out.innerHTML = '<div class="meta">❌ Aucun pied de page ni lien légal trouvé sur cette page (balise footer, role=contentinfo, barre légale, shadow DOM). Si le pied de page est dans une iframe ou chargé très tard, attends son affichage et relance.</div>'; return null; }
    if (!f.found) f.links = f.extra, f.tag = 'page entière (aucune balise de pied de page détectée)';
    const shot = await captureTab(tab.windowId);
    const links = []; const seen = new Set();
    for (const l of f.links) { const k = l.h + '|' + l.t; if (seen.has(k)) continue; seen.add(k); links.push(l); }
    const rows = [];
    for (let i = 0; i < links.length; i++) {
      out.innerHTML = `<div class="meta">🦶 Vérification des liens du pied de page : ${i + 1}/${links.length}…</div>`;
      const l = links[i];
      const noUrl = l.kind === 'button' || !l.h || /^javascript:/i.test(l.h) || /#$/.test(l.raw || '');
      const chk = noUrl ? { status: 'n/a', ok: true, note: 'bouton / action de la page : pas d’adresse à vérifier' } : await legalCheckUrl(l.h);
      const pb = [];
      if (noUrl) pb.push('bouton : ouvre un panneau, non vérifié par HTTP');
      if (!l.vis) pb.push('lien présent mais masqué à l’écran (menu ou accordéon replié ?)');
      if (!chk.ok) pb.push(chk.status === 'erreur' || chk.status === 'n/a' ? (chk.note || 'lien en erreur') : `page cible en erreur (HTTP ${chk.status})`);
      if (!l.t) pb.push('libellé vide : le lien n’est pas compréhensible');
      if (l.blank && !/noopener|noreferrer/.test(l.rel) && /^https?:/.test(l.h) && new URL(l.h).origin !== new URL(tab.url).origin) pb.push('ouverture dans un nouvel onglet sans rel="noopener"');
      const req = LEGAL_FOOTER_REQ.find(r => legalReqMatch(r, l));
      if (req && chk.ok && chk.title && !req.re.test(chk.title) && !legalNormTxt(chk.title).includes(legalNormTxt(l.t).split(' ')[0])) pb.push(`page cible à vérifier : titre « ${chk.title} »`);
      rows.push({ n: i + 1, t: l.t, h: l.h, status: chk.status, final: chk.final && chk.final !== l.h ? chk.final : '', title: chk.title || chk.note || '', req: req ? req.label : '', pb, ko: pb.some(p => !LEGAL_WARN_RE.test(p)), warn: pb.length > 0 });
    }
    // Liens obligatoires attendus (selon les référentiels cochés ; accessibilité et contact toujours)
    const wanted = LEGAL_FOOTER_REQ.filter(r => !r.ref || (cfg.refs || []).includes(r.ref));
    const inFooter = (r) => links.some(l => legalReqMatch(r, l));
    // Présent ailleurs que dans le pied de page : signalé en « à vérifier », pas en lien absent
    const outside = wanted.filter(r => !inFooter(r)).map(r => ({ req: r.label, id: r.id, link: (f.extra || []).find(l => legalReqMatch(r, l)) })).filter(o => o.link);
    const missing = wanted.filter(r => !inFooter(r) && !outside.some(o => o.id === r.id));
    const res = { url: tab.url, title: tab.title, tag: f.tag, rows, missing, outside, noFooter: !f.found, shot, at: new Date().toISOString() };
    legalFooterRender(res, out);
    return res;
  } catch (e) { out.innerHTML = '<div class="meta">❌ Test des liens impossible : ' + esc(e.message) + '</div>'; return null; }
  finally { if (btn) btn.disabled = false; }
}
function legalFooterTableHtml(res) {
  const st = (r) => r.ko ? '<b style="color:#b91c1c">❌ KO</b>' : r.warn ? '<b style="color:#b45309">⚠ À vérifier</b>' : '<b style="color:#15803d">✅ OK</b>';
  return `<table class="ihm" style="font-size:12px;width:100%"><thead><tr><th>N°</th><th>Libellé</th><th>Lien obligatoire</th><th>Statut HTTP</th><th>Page cible</th><th>Résultat</th></tr></thead><tbody>${res.rows.map(r => `<tr><td>${r.n}</td><td>${esc(r.t || '(vide)')}<div class="meta" style="word-break:break-all">${esc(r.h)}</div></td><td>${esc(r.req || '—')}</td><td>${esc(String(r.status))}</td><td>${esc(r.title)}${r.final ? `<div class="meta">→ ${esc(r.final)}</div>` : ''}</td><td>${st(r)}${r.pb.length ? `<div class="meta">${r.pb.map(esc).join(' ; ')}</div>` : ''}</td></tr>`).join('')}${res.missing.map(m => `<tr><td>—</td><td><i>absent</i></td><td>${esc(m.label)}</td><td>—</td><td>—</td><td><b style="color:#b91c1c">❌ Lien obligatoire absent</b></td></tr>`).join('')}</tbody></table>`;
}
function legalFooterRender(res, out) {
  const ko = res.rows.filter(r => r.ko), warn = res.rows.filter(r => r.warn && !r.ko);
  const bugs = [...res.missing.map(m => ({ kind: 'missing', m })), ...ko.map(r => ({ kind: 'ko', r }))];
  out.innerHTML = `<div style="margin-top:4px"><b>${bugs.length ? '❌ ' + bugs.length + ' problème(s)' : '✅ Liens du pied de page conformes'}</b> <span class="meta">${res.rows.length} lien(s) testé(s) dans ${esc(res.tag || 'footer')}${warn.length ? ` · ${warn.length} à vérifier` : ''} · ${esc(res.url)}</span></div>
    ${res.noFooter ? '<div class="meta" style="color:#b45309">⚠ Aucune balise de pied de page détectée (footer / role=contentinfo) : les liens ont été cherchés sur toute la page. Un vrai pied de page balisé aide aussi l’accessibilité.</div>' : ''}
    ${(res.outside || []).length ? `<div class="meta" style="color:#b45309">⚠ Présent hors du pied de page : ${res.outside.map(o => esc(o.req) + ' (« ' + esc(o.link.t || o.link.h) + ' »)').join(' · ')}</div>` : ''}
    ${res.shot ? `<details style="margin:4px 0"><summary class="meta" style="cursor:pointer">🖼 Capture du pied de page (jointe aux bugs)</summary><img src="${res.shot}" alt="Pied de page" style="max-width:100%;border:1px solid var(--bd);border-radius:6px"></details>` : ''}
    ${legalFooterTableHtml(res)}
    <div class="acts">${bugs.length ? `<button class="primary" data-lf="bugs">🐞 Créer les bugs (${bugs.length})</button>` : ''}<button data-lf="recap" title="Tableau d’exécution : localiser, rejouer, confirmer, valider et déclarer le bug de chaque lien">📋 Tableau d’exécution</button><button data-lf="csv">⬇ CSV</button></div>`;
  { const rb = out.querySelector('[data-lf=recap]'); if (rb) rb.onclick = () => {
    if (!bugs.length) { return; }
    const q2 = (h) => 'a[href="' + String(h || '').replace(/"/g, '\\"') + '"]';
    modRecapCard({ title: '📋 Tableau d’exécution — Pied de page légal', ctx: { module: 'Juridique', title: 'Pied de page légal — ' + res.url, url: res.url },
      list: bugs.map(b => b.kind === 'missing' ? { source: '⚖️ Pied de page', gravite: b.m.grav, titre: 'Lien obligatoire absent : ' + b.m.label, attendu: 'Le pied de page propose un lien « ' + b.m.label + ' »', obtenu: 'Lien absent du pied de page', sel: 'footer, [role=contentinfo]', img: res.shot || '', details: [], _m: b.m }
        : { source: '⚖️ Pied de page', gravite: 'Majeure', titre: 'Lien « ' + (b.r.t || b.r.h) + ' » en erreur', attendu: 'Le lien ouvre une page valide (HTTP 200) dont le contenu correspond au libellé', obtenu: b.r.pb.join(' ; ') + ' — HTTP ' + b.r.status, sel: q2(b.r.h), img: res.shot || '', details: ['Adresse : ' + b.r.h, b.r.final ? 'Redirection vers : ' + b.r.final : ''].filter(Boolean), _r: b.r }),
      replay: async (f) => { if (f._m) return { state: 'unknown', why: 'relance le contrôle du pied de page pour revérifier un lien absent' }; try { const rp = await fetch(f._r.h, { method: 'GET', redirect: 'follow' }); return { state: rp.ok ? 'fixed' : 'repro', via: 'HTTP ' + rp.status }; } catch (e) { return { state: 'repro', via: 'requête en échec : ' + String(e.message || e).slice(0, 50) }; } } });
  }; }
  const anoOf = (b) => {
    const title = b.kind === 'missing' ? `[Juridique][Footer] Lien obligatoire absent : ${b.m.label}` : `[Juridique][Footer] Lien « ${b.r.t || b.r.h} » en erreur`;
    const an = {
      type: 'Juridique', titre: title, gravite: b.kind === 'missing' ? b.m.grav : 'Majeure', preconditions: '',
      repro: `1. Ouvrir ${res.url}\n2. Descendre jusqu’au pied de page\n3. ${b.kind === 'missing' ? `Chercher le lien « ${b.m.label} »` : `Cliquer sur « ${b.r.t || b.r.h} »`}`,
      attendu: b.kind === 'missing' ? `Le pied de page propose un lien « ${b.m.label} » accessible sur chaque page` : 'Le lien ouvre une page valide (HTTP 200) dont le contenu correspond au libellé',
      obtenu: b.kind === 'missing' ? 'Lien absent du pied de page' : `${b.r.pb.join(' ; ')}\nAdresse : ${b.r.h}${b.r.final ? '\nRedirection vers : ' + b.r.final : ''}\nStatut HTTP : ${b.r.status}`,
      url: res.url, preuves: [`Pied de page : ${res.tag || 'footer'}`, `${res.rows.length} lien(s) testé(s) le ${new Date(res.at).toLocaleString((self.qaLoc ? self.qaLoc() : 'fr-FR'))}`],
      screenshot: res.shot || null, etape: 0, env: { date: new Date().toLocaleString((self.qaLoc ? self.qaLoc() : 'fr-FR')), navigateur: 'Chrome', os: navigator.platform || '', resolution: '', compte: 'n/a', url: res.url }
    };
    return typeof bugWithGlobal === 'function' ? bugWithGlobal(an, 'Tableau global des liens du pied de page', legalFooterTableHtml(res)) : an;
  };
  const bb = out.querySelector('[data-lf=bugs]');
  if (bb) bb.onclick = async () => {
    bb.disabled = true; let n = 0, d = 0; const ids = [];
    try {
      for (const b of bugs) { const r = await createA11yDefect(anoOf(b)); r.dup ? d++ : n++; ids.push(r.id); }
      bb.textContent = `✔ ${n} bug(s) créé(s) dans QA-ALM${d ? ` · ${d} déjà existant(s)` : ''}`;
      if (typeof bugHtmlButton === 'function') bugHtmlButton(bb, ids, `⬇ ${ids.length} bug(s) en HTML + tableau global`);
    } catch (e) { bb.disabled = false; add('err', 'Bugs impossibles : ' + e.message); }
  };
  out.querySelector('[data-lf=csv]').onclick = () => {
    const q = (v) => '"' + String(v ?? '').replace(/"/g, '""') + '"';
    download(['N°;Libellé;Adresse;Lien obligatoire;Statut HTTP;Page cible;Résultat;Problèmes', ...res.rows.map(r => [r.n, r.t, r.h, r.req, r.status, r.title, r.ko ? 'KO' : r.warn ? 'À vérifier' : 'OK', r.pb.join(' ; ')].map(q).join(';')), ...res.missing.map(m => ['', '', '', m.label, '', '', 'Absent', 'Lien obligatoire absent'].map(q).join(';'))].join('\n'), 'liens-footer-' + new Date().toISOString().slice(0, 10) + '.csv', 'text/csv');
  };
}
