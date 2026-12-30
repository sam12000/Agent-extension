// 🕵️ Exploratoire — repères « agent en cours », pop-up de fin, format distinct des blocs Résultats,
// et AGENT AUDITEUR (baseline du site : rayons + quelques fiches produit, comparaison à une référence).
// Lecture seule : aucune saisie, aucun ajout au panier, aucune validation de formulaire.
(function () {
  const PURPLE = '#7c3aed';
  // ───────────── Style des blocs « Résultats » (distinct des blocs d'exécution / de configuration) ─────────────
  const css = document.createElement('style');
  css.textContent = `.res-block{border:2px solid #0f766e!important;border-left:8px solid #0f766e!important;background:var(--card,#fff);padding-top:0!important;overflow:hidden}
    .res-block .res-band{margin:0 -10px 6px;padding:4px 10px;background:#0f766e;color:#fff;font-weight:800;font-size:12px;letter-spacing:.06em}
    .res-block.res-cmp{border-color:#b45309!important}.res-block.res-cmp .res-band{background:#b45309}
    .au-wrap{overflow:auto;max-height:260px;border:1px solid var(--bd);border-radius:6px;margin:4px 0}
    .au-wrap table{border-collapse:collapse;font-size:12px;width:100%;min-width:420px}.au-wrap td,.au-wrap th{border:1px solid var(--bd);padding:3px 6px;text-align:left;vertical-align:top}
    .au-wrap th{background:#eef2ff;position:sticky;top:0}`;
  (document.head || document.documentElement).appendChild(css);

  // ───────────── Repère sur la page testée : « 🤖 Agent … — en cours » en gras ─────────────
  function agentMarkPage(label, state, detail) {
    let b = document.getElementById('qa-agent-badge');
    if (!label) { if (b) b.remove(); return; }
    if (!b) {
      b = document.createElement('div'); b.id = 'qa-agent-badge'; b.setAttribute('data-qa-ignore', '1'); b.setAttribute('aria-hidden', 'true');
      b.style.cssText = 'position:fixed;top:8px;right:8px;z-index:2147483647;pointer-events:none;font:700 14px/1.3 system-ui,sans-serif;color:#fff;border:2px solid #fff;border-radius:10px;padding:6px 12px;box-shadow:0 4px 14px rgba(0,0,0,.4)';
      (document.body || document.documentElement).appendChild(b);
    }
    b.style.background = state === 'done' ? '#15803d' : '#7c3aed';
    const t = '🤖 ' + label + ' — ' + (state === 'done' ? 'terminé' : 'en cours') + (detail ? ' · ' + detail : '');
    if (b.textContent !== t) b.textContent = t;
  }
  async function agentMarkInject(tabId, label, state, detail) { try { await chrome.scripting.executeScript({ target: { tabId }, func: agentMarkPage, args: [label, state || 'run', detail || ''] }); } catch (_) { /* page protégée */ } }
  /** Affiche le repère et le maintient (il disparaît à chaque changement de page). Retourne l'arrêt. */
  function agentMarkStart(tabId, label, detail) {
    agentMarkInject(tabId, label, 'run', detail);
    const iv = setInterval(() => agentMarkInject(tabId, label, 'run', detail), 1500);
    return async (done) => { clearInterval(iv); if (done) { await agentMarkInject(tabId, label, 'done', detail); await new Promise(r => setTimeout(r, 1500)); } await agentMarkInject(tabId, ''); };
  }
  window.agentMarkStart = agentMarkStart; window.agentMarkInject = agentMarkInject;

  if (typeof exploClickAll === 'function') { const o = exploClickAll; exploClickAll = async function (tab, ...a) { const stop = agentMarkStart(tab.id, 'Agent Exploratoire', 'clics'); try { return await o.call(this, tab, ...a); } finally { await stop(true); } }; }
  if (typeof exploRunGuided === 'function') { const o = exploRunGuided; exploRunGuided = async function (tab, ...a) { const stop = agentMarkStart(tab.id, 'Agent Exploratoire', 'parcours guidé'); try { return await o.call(this, tab, ...a); } finally { await stop(true); } }; }

  // ───────────── Pop-up de fin + bloc Résultats au format distinct ─────────────
  function agentDonePopup(agent, summary, target) {
    if (typeof panelConfirm !== 'function') return;
    panelConfirm(`🤖 ${agent} a terminé son exécution.\n${summary}\nLes résultats sont prêts.`, { ok: '📊 Afficher les résultats', cancel: 'Plus tard' }).then((yes) => {
      if (yes && target && target.scrollIntoView) { window.__keepScroll = Date.now() + 4000; target.scrollIntoView({ block: 'start', behavior: 'smooth' }); target.style.boxShadow = '0 0 0 4px #0f766e66'; setTimeout(() => { target.style.boxShadow = ''; }, 2500); }
    });
  }
  window.agentDonePopup = agentDonePopup;
  if (typeof exploResultCard === 'function') {
    const o = exploResultCard;
    exploResultCard = function (title, rows, cfg, ctx) {
      const el = o.call(this, title, rows, cfg, ctx);
      try {
        el.classList.add('res-block'); el.insertAdjacentHTML('afterbegin', '<div class="res-band">📊 RÉSULTATS — ' + esc((ctx && ctx.agent) || 'Agent Exploratoire') + '</div>');
        const ko = rows.filter(r => r.statut === 'ko').length;
        if (window.__exploBatch) { window.__exploBatch.ko += ko; window.__exploBatch.cards.push(el); return el; }
        agentDonePopup((ctx && ctx.agent) || 'Agent Exploratoire', ko ? `${ko} écart(s) relevé(s).` : 'Aucun écart relevé.', el);
      } catch (_) { /* présentation facultative */ }
      return el;
    };
  }

  // ───────────── Agent auditeur ─────────────
  const AUDIT_KEY = 'auditBaselines';
  const EXCL = /(compte|connexion|login|identif|panier|cart|contact|aide|faq|mentions|cgv|cgu|newsletter|magasin|store|favori|inscri|mon-|livraison|retour|cookies|confidentialit|accessibilit|plan-du-site|recrut|carri|presse)/i;
  /** Dans la page : rayons du menu et liens produit (carte avec prix). */
  function auditCollectPage() {
    const origin = location.origin; const here = location.origin + location.pathname.replace(/\/+$/, '');
    const abs = (a) => { try { const u = new URL(a.getAttribute('href'), location.href); if (!/^https?:$/.test(u.protocol) || u.origin !== origin) return null; u.hash = ''; return u.href; } catch (_) { return null; } };
    const txt = (a) => (a.innerText || a.getAttribute('aria-label') || a.title || '').replace(/\s+/g, ' ').trim();
    const price = /\d[\d\s.,]*\s?(€|EUR)|€\s?\d/;
    const prodHref = /(produit|product|\/p\/|\/p-|\/article|\/item|\/fiche|\/dp\/)/i;
    const products = [], rayons = [], seenP = new Set(), seenR = new Set();
    document.querySelectorAll('a[href]').forEach((a) => {
      const h = abs(a); if (!h) return; const key = h.split('?')[0].replace(/\/+$/, '');
      if (key === here) return;
      const inMenu = !!a.closest('nav,header,footer,[role=navigation],.menu,#menu,.navigation');
      let card = a, hasPrice = false; if (!inMenu) for (let i = 0; i < 4 && card; i++) { if (card.querySelectorAll('a[href]').length > 4) break; if (price.test(card.innerText || '')) { hasPrice = true; break; } card = card.parentElement; }
      if (hasPrice || (!inMenu && prodHref.test(h))) { if (!seenP.has(key)) { seenP.add(key); products.push({ href: h, text: txt(a).slice(0, 60) || 'produit' }); } return; }
      const t = txt(a); if (inMenu && t.length >= 2 && t.length <= 40 && !seenR.has(key) && !/^(accueil|home)$/i.test(t)) { seenR.add(key); rayons.push({ href: h, text: t }); }
    });
    const home = !!document.querySelector('header a[href="/"],a[href="' + origin + '/"],a[href="' + origin + '"]');
    return { rayons: rayons.slice(0, 60), products: products.slice(0, 30), home };
  }
  const cleanUrl = (u) => { try { const x = new URL(u); x.hash = ''; [...x.searchParams.keys()].forEach(k => { if (/^(utm_|gclid|fbclid|msclkid)|token|session|sid$|auth|key|pass/i.test(k)) x.searchParams.delete(k); }); return x.pathname.replace(/\/+$/, '') + (x.search || '') || '/'; } catch (_) { return String(u).split('#')[0].slice(0, 120); } };
  const store = {
    async all() { try { return (await chrome.storage.local.get(AUDIT_KEY))[AUDIT_KEY] || {}; } catch (_) { return {}; } },
    async set(origin, patch) { const a = await store.all(); a[origin] = { ...(a[origin] || {}), ...patch }; await chrome.storage.local.set({ [AUDIT_KEY]: a }); }
  };

  async function auditRun(start, c, o, onLog) {
    let s0; try { s0 = new URL(start); } catch (_) { throw new Error('Adresse de départ invalide.'); }
    if (!/^https?:$/.test(s0.protocol)) throw new Error('Adresse http(s) attendue.');
    const pages = []; const notes = []; const usedProd = new Set(); let nProd = 0;
    const visit = async (url, kind, rayon) => {
      onLog(`🕵️ ${pages.length + 1} · ${kind}${rayon ? ' « ' + rayon + ' »' : ''} : ${url}`);
      try {
        const pg = await exploReadUrl(url, c, async (tid) => { await agentMarkInject(tid, 'Agent auditeur', 'run', kind); const [r] = await chrome.scripting.executeScript({ target: { tabId: tid }, func: auditCollectPage }); return r && r.result; });
        pg.kind = kind; pg.rayon = rayon || ''; pg.requestedUrl = url; pg.col = pg.extra || { rayons: [], products: [] }; pages.push(pg); return pg;
      } catch (e) { const pg = { url, requestedUrl: url, title: '', results: [], error: e.message, kind, rayon: rayon || '', col: { rayons: [], products: [] }, notes: [] }; pages.push(pg); return pg; }
    };
    const home = await visit(s0.href, 'accueil', '');
    const rayons = (home.col.rayons || []).filter(r => !EXCL.test(r.href + ' ' + r.text)).slice(0, o.maxRayons);
    if (!rayons.length) notes.push('⚠ Aucun rayon détecté dans le menu de la page d’accueil : seule l’accueil est auditée.');
    for (const ry of rayons) {
      const rg = await visit(ry.href, 'rayon', ry.text);
      let k = 0;
      for (const p of (rg.col.products || [])) {
        if (k >= o.perRayon || nProd >= o.maxProducts) break;
        const key = p.href.split('?')[0]; if (usedProd.has(key)) continue; usedProd.add(key);
        await visit(p.href, 'produit', ry.text); k++; nProd++;
      }
      if (nProd >= o.maxProducts && o.maxProducts > 0) notes.push(`ℹ Limite de ${o.maxProducts} fiche(s) produit atteinte : les rayons suivants sont lus sans fiche produit.`);
    }
    // Statut HTTP de chaque page auditée
    const urls = pages.map(p => p.requestedUrl); const bad = (await exploCheckLinks(urls, urls.length)).bad; const badMap = new Map(bad.map(b => [b.url, b.status]));
    const idxOf = {}; pages.forEach(p => { const kk = p.kind + '|' + p.rayon; idxOf[kk] = (idxOf[kk] || 0) + 1; p.key = p.kind === 'produit' ? `produit|${p.rayon}|${idxOf[kk]}` : cleanUrl(p.requestedUrl); p.status = p.error ? -1 : (badMap.get(p.requestedUrl) || 200); });
    const site = await exploSiteChecks(s0.origin);
    const by = {}; const add1 = (r, url) => { const b = by[r.id] = by[r.id] || { ...r, pages: [] }; if (exploGravRank(r.grav) < exploGravRank(b.grav)) b.grav = r.grav; b.pages.push({ url, constat: r.constat }); };
    pages.forEach(pg => (pg.results || []).filter(r => r.statut === 'ko').forEach(r => add1(r, pg.url)));
    site.filter(r => r.statut === 'ko').forEach(r => add1(r, s0.origin + '/'));
    const okRows = [...pages.flatMap(p => p.results || []), ...site].filter(r => r.statut === 'ok' && !by[r.id]).filter((r, i, a) => a.findIndex(x => x.id === r.id) === i);
    const baseline = { v: 1, at: new Date().toISOString(), origin: s0.origin, params: { ...o }, norms: c.norms, pages: pages.map(p => ({ key: p.key, kind: p.kind, rayon: p.rayon, url: cleanUrl(p.requestedUrl), title: String(p.title || '').slice(0, 90), status: p.status, ko: (p.results || []).filter(r => r.statut === 'ko').map(r => ({ id: r.id, label: r.label, grav: r.grav, constat: String(r.constat || '').slice(0, 140) })) })), site: site.filter(r => r.statut === 'ko').map(r => ({ id: r.id, label: r.label, grav: r.grav })) };
    return { origin: s0.origin, pages, findings: Object.values(by), okRows, notes, baseline };
  }

  /** Compare deux baselines : écarts nouveaux / corrigés / persistants, pages ajoutées ou disparues, statuts changés. */
  function auditCompare(ref, cur) {
    const mp = (b) => new Map(b.pages.map(p => [p.key, p]));
    const R = mp(ref), C = mp(cur); const out = { added: [], removed: [], status: [], fresh: [], fixed: [], same: 0 };
    C.forEach((p, k) => { if (!R.has(k)) out.added.push(p); }); R.forEach((p, k) => { if (!C.has(k)) out.removed.push(p); });
    C.forEach((p, k) => { const r = R.get(k); if (!r) return; if (r.status !== p.status) out.status.push({ key: k, from: r.status, to: p.status, title: p.title });
      const rs = new Set(r.ko.map(x => x.id)), cs = new Set(p.ko.map(x => x.id));
      p.ko.forEach(x => { if (!rs.has(x.id)) out.fresh.push({ page: p, ...x }); else out.same++; }); r.ko.forEach(x => { if (!cs.has(x.id)) out.fixed.push({ page: p, ...x }); }); });
    const rsite = new Set((ref.site || []).map(x => x.id)), csite = new Set((cur.site || []).map(x => x.id));
    (cur.site || []).forEach(x => { if (!rsite.has(x.id)) out.fresh.push({ page: { key: 'site', kind: 'site', url: '/' }, ...x }); }); (ref.site || []).forEach(x => { if (!csite.has(x.id)) out.fixed.push({ page: { key: 'site', kind: 'site', url: '/' }, ...x }); });
    return out;
  }
  const dt = (iso) => new Date(iso).toLocaleString((self.qaLoc ? self.qaLoc() : 'fr-FR'));
  function compareHtml(ref, cur, d) {
    const pl = (p) => `${esc(p.kind)}${p.rayon ? ' · ' + esc(p.rayon) : ''}<div class="meta">${esc(p.url || p.key)}</div>`;
    const tbl = (head, rows) => rows.length ? `<div class="au-wrap"><table><tr>${head.map(h => `<th>${h}</th>`).join('')}</tr>${rows.join('')}</table></div>` : '<div class="meta">Aucun.</div>';
    const sect = (t, n, body, open) => `<details ${open ? 'open' : ''} style="margin:4px 0"><summary style="cursor:pointer"><b>${t}</b> (${n})</summary>${body}</details>`;
    return `<div class="res-band">⚖️ COMPARAISON À LA BASELINE DE RÉFÉRENCE</div>
      <div class="meta">Référence du ${esc(dt(ref.at))} · audit du ${esc(dt(cur.at))} · <b style="color:${d.fresh.length ? '#b91c1c' : '#15803d'}">${d.fresh.length ? '⚠ ' + d.fresh.length + ' régression(s)' : '✔ aucune régression'}</b> · ${d.fixed.length} corrigé(s) · ${d.same} persistant(s)</div>
      ${sect('🔴 Nouveaux écarts', d.fresh.length, tbl(['Page', 'Contrôle', 'Gravité', 'Constat'], d.fresh.map(x => `<tr><td>${pl(x.page)}</td><td>${esc(x.label)}</td><td>${esc(x.grav)}</td><td>${esc(x.constat || '')}</td></tr>`)), true)}
      ${sect('✅ Écarts corrigés', d.fixed.length, tbl(['Page', 'Contrôle', 'Gravité'], d.fixed.map(x => `<tr><td>${pl(x.page)}</td><td>${esc(x.label)}</td><td>${esc(x.grav)}</td></tr>`)))}
      ${sect('🔀 Statut HTTP modifié', d.status.length, tbl(['Page', 'Avant', 'Après'], d.status.map(x => `<tr><td>${esc(x.key)}<div class="meta">${esc(x.title || '')}</div></td><td>${esc(x.from)}</td><td>${esc(x.to)}</td></tr>`)), d.status.length > 0)}
      ${sect('➕ Pages ajoutées', d.added.length, tbl(['Page', 'Titre'], d.added.map(p => `<tr><td>${pl(p)}</td><td>${esc(p.title)}</td></tr>`)))}
      ${sect('➖ Pages disparues', d.removed.length, tbl(['Page', 'Titre'], d.removed.map(p => `<tr><td>${pl(p)}</td><td>${esc(p.title)}</td></tr>`)), d.removed.length > 0)}`;
  }

  async function mountAudit(card) {
    const cfg = await getExploConfig();
    const A = { maxProducts: cfg.auditMaxProducts ?? 10, perRayon: cfg.auditPerRayon ?? 1, maxRayons: cfg.auditMaxRayons ?? 12 };
    const pane = document.createElement('div'); pane.className = 'ihm-pane cmp'; pane.dataset.audit = '1';
    pane.innerHTML = `<div class="ihm-band">4 · 🕵️ AGENT AUDITEUR (baseline du site)</div>
      <div class="meta">Parcourt le site en <b>lecture seule</b> : accueil, rayons du menu, et <b>un nombre limité de fiches produit</b> (jamais toutes). Le résultat est une <b>baseline</b> (pages, statuts HTTP, écarts des contrôles) que l’on compare ensuite aux audits suivants.</div>
      <label>Adresse de départ<input data-au="start" placeholder="https://www.site.fr/"></label>
      <label>Fiches produit au total (maximum)<input data-au="maxp" type="number" min="0" max="50" value="${A.maxProducts}" style="width:90px"></label>
      <label>Fiches produit par rayon<input data-au="per" type="number" min="1" max="3" value="${A.perRayon}" style="width:90px"></label>
      <label>Rayons audités (maximum)<input data-au="maxr" type="number" min="1" max="40" value="${A.maxRayons}" style="width:90px"></label>
      <div class="meta">Les normes cochées plus haut s’appliquent ; sans norme cochée, l’audit relève seulement la structure (pages, rayons, fiches) et les statuts HTTP. Aucun clic, aucune saisie, aucun ajout au panier.</div>
      <div class="acts"><button class="primary" data-au="run">🕵️ Lancer l’audit</button><button data-au="show">📌 Baseline de référence</button></div>
      <div class="meta" data-au="log"></div>`;
    card.appendChild(pane);
    const q = (k) => pane.querySelector(`[data-au=${k}]`);
    getTab().then(t => { if (t && /^https?:/.test(t.url || '') && !q('start').value) q('start').value = new URL(t.url).origin + '/'; }).catch(() => {});
    const num = (k, key, lo, hi, def) => q(k).addEventListener('change', () => { const v = Math.max(lo, Math.min(hi, +q(k).value || def)); q(k).value = v; exploSaveCfg({ [key]: v }); });
    num('maxp', 'auditMaxProducts', 0, 50, 10); num('per', 'auditPerRayon', 1, 3, 1); num('maxr', 'auditMaxRayons', 1, 40, 12);
    const dl = (obj, name) => download(JSON.stringify(obj, null, 2), name, 'application/json');
    q('show').onclick = async () => {
      const start = q('start').value.trim(); let origin = ''; try { origin = new URL(start).origin; } catch (_) { q('log').textContent = '⚠ Indique l’adresse du site.'; return; }
      const e = (await store.all())[origin];
      if (!e || !e.ref) { q('log').textContent = 'ℹ Aucune baseline de référence pour ce site : lance un audit puis « ⭐ Définir comme référence ».'; return; }
      const el = add('bot res-block', `<div class="res-band">📌 BASELINE DE RÉFÉRENCE — ${esc(origin)}</div><div class="meta">Enregistrée le ${esc(dt(e.ref.at))} · ${e.ref.pages.length} page(s) · ${e.ref.pages.reduce((n, p) => n + p.ko.length, 0)} écart(s)</div>
        <div class="au-wrap"><table><tr><th>Page</th><th>HTTP</th><th>Écarts</th></tr>${e.ref.pages.map(p => `<tr><td>${esc(p.kind)}${p.rayon ? ' · ' + esc(p.rayon) : ''}<div class="meta">${esc(p.url)}</div></td><td>${esc(p.status)}</td><td>${p.ko.length}</td></tr>`).join('')}</table></div>
        <div class="acts"><button data-au2="json">⬇ Exporter (JSON)</button><button data-au2="del">🗑 Supprimer la référence</button></div><div class="meta" data-au2="st"></div>`, true);
      el.addEventListener('click', async (ev) => { const b = ev.target.closest('[data-au2]'); if (!b) return;
        if (b.dataset.au2 === 'json') dl(e.ref, 'baseline-' + new URL(origin).hostname + '.json');
        else if (b.dataset.au2 === 'del' && await panelConfirm('Supprimer la baseline de référence de ' + origin + ' ?', { ok: 'Supprimer' })) { await store.set(origin, { ref: null }); el.querySelector('[data-au2=st]').textContent = '🗑 Référence supprimée.'; } });
    };
    q('run').onclick = async (ev) => {
      const b = ev.currentTarget; const c = await getExploConfig();
      const start = q('start').value.trim(); if (!start) { q('log').textContent = '⚠ Indique l’adresse de départ.'; return; }
      const o = { maxProducts: Math.max(0, Math.min(50, +q('maxp').value || 0)), perRayon: Math.max(1, Math.min(3, +q('per').value || 1)), maxRayons: Math.max(1, Math.min(40, +q('maxr').value || 12)) };
      b.disabled = true; const op = typeof opStart === 'function' ? opStart('🕵️ Agent auditeur') : null;
      try {
        const r = await auditRun(start, { ...c, clickAll: false }, o, (m) => { q('log').textContent = m; });
        const errs = r.pages.filter(p => p.error); const nProd = r.pages.filter(p => p.kind === 'produit').length;
        q('log').textContent = `✔ ${r.pages.length - errs.length} page(s) auditée(s) (1 accueil, ${r.pages.filter(p => p.kind === 'rayon').length} rayon(s), ${nProd} fiche(s) produit)${errs.length ? ` · ${errs.length} illisible(s)` : ''}.`;
        const prev = (await store.all())[r.origin] || {}; await store.set(r.origin, { last: r.baseline });
        const resEl = exploResultCard(`🕵️ Audit du site — ${esc(r.origin)} (${r.pages.length} page(s))`, [...r.findings, ...r.okRows], c, { multi: true, url: '', notes: r.notes, agent: 'Agent auditeur', stepsHtml: '' });
        const bar = add('bot res-block', `<div class="res-band">📌 BASELINE — ${esc(r.origin)}</div><div class="meta">${prev.ref ? 'Une référence existe (' + esc(dt(prev.ref.at)) + ').' : 'Aucune référence enregistrée pour ce site.'} Cet audit est mémorisé comme « dernier audit ».</div>
          <div class="acts"><button class="primary" data-au2="ref">⭐ Définir cet audit comme baseline de référence</button><button data-au2="json">⬇ Exporter la baseline (JSON)</button></div><div class="meta" data-au2="st"></div>`, true);
        bar.addEventListener('click', async (ev) => { const x = ev.target.closest('[data-au2]'); if (!x) return;
          if (x.dataset.au2 === 'json') dl(r.baseline, 'baseline-' + new URL(r.origin).hostname + '-' + r.baseline.at.slice(0, 10) + '.json');
          else if (x.dataset.au2 === 'ref') { if (prev.ref && !(await panelConfirm('Remplacer la baseline de référence du ' + dt(prev.ref.at) + ' par cet audit ?', { ok: 'Remplacer' }))) return; await store.set(r.origin, { ref: r.baseline }); bar.querySelector('[data-au2=st]').textContent = '⭐ Baseline de référence enregistrée.'; } });
        if (resEl && resEl.parentNode) { resEl.parentNode.insertBefore(bar, resEl); }
        if (prev.ref) { const d = auditCompare(prev.ref, r.baseline); const cmp = add('bot res-block res-cmp', compareHtml(prev.ref, r.baseline, d), true); bar.parentNode.insertBefore(cmp, resEl); }
      } catch (e) { q('log').textContent = '❌ ' + e.message; }
      finally { b.disabled = false; if (op && typeof opEnd === 'function') opEnd(op); }
    };
  }
  // ───────────── Exécution globale : blocs activables / grisés + un seul bouton ─────────────
  const css2 = document.createElement('style');
  css2.textContent = `.pane-tg{float:right;font-weight:700;font-size:11px;display:inline-flex;gap:4px;align-items:center;cursor:pointer;background:#fff3;border-radius:10px;padding:1px 8px;letter-spacing:0}.pane-tg input{width:auto;margin:0}
    .ihm-pane.pane-off{opacity:.5;filter:grayscale(.85)}.ihm-pane.pane-off .ihm-band{filter:grayscale(1)}
    .xg{border:2px solid #2563eb;border-radius:10px;margin:8px 0;overflow:hidden}.xg .xg-band{background:#2563eb;color:#fff;font-weight:800;font-size:11px;letter-spacing:.4px;padding:5px 10px}
    .xg .xg-body{padding:6px 10px}.xg ul{margin:4px 0 4px 16px;padding:0;font-size:12.5px}.xg li.off{color:#6b7280}.xg li.warn{color:#b45309}`;
  (document.head || document.documentElement).appendChild(css2);
  async function mountRunAll(card) {
    const defs = [
      { id: 'page', num: '1', lbl: 'Page ouverte', run: '[data-ex=page]', log: '[data-ex=plog]', sum: (c) => { const ca = c.querySelector('[data-exo=clickAll]'); return 'page de l’onglet actif' + (ca && ca.checked ? ' + clic sur les éléments cliquables (' + ((c.querySelector('[data-ex=cmax]') || {}).value || '?') + ' max)' : ''); } },
      { id: 'site', num: '2', lbl: 'Site', run: '[data-ex=site]', log: '[data-ex=log]', sum: (c) => { const v = (c.querySelector('[data-ex=start]') || {}).value; return v ? v + ' · ' + ((c.querySelector('[data-ex=max]') || {}).value || '?') + ' page(s) au plus' : null; } },
      { id: 'guide', num: '3', lbl: 'Parcours guidé', run: '[data-ex=guided]', log: '[data-ex=glog]', sum: (c) => { const n = String((c.querySelector('[data-ex=guide]') || {}).value || '').split('\n').filter(x => x.trim()).length; return n ? n + ' étape(s)' : null; } },
      { id: 'audit', num: '4', lbl: 'Agent auditeur', run: '[data-au=run]', log: '[data-au=log]', sum: (c) => { const g = (k) => (c.querySelector('[data-au=' + k + ']') || {}).value; return g('start') ? g('start') + ' · ' + g('maxp') + ' fiche(s) au total, ' + g('per') + ' par rayon, ' + g('maxr') + ' rayon(s)' : null; } }
    ];
    const panes = [...card.querySelectorAll('.ihm-pane')];
    defs.forEach((d, i) => {
      const pane = panes[i]; if (!pane) return; d.pane = pane; const band = pane.querySelector('.ihm-band'); if (!band) return;
      band.insertAdjacentHTML('beforeend', `<label class="pane-tg" title="Coché : ce bloc sera lancé par le bouton « Lancer les blocs activés ». Décoché : bloc grisé, non exécuté."><input type="checkbox" data-pn="${d.id}"> Inclure dans l’exécution</label>`);
      d.tg = band.querySelector('[data-pn]');
    });
    card.dataset.ebOff = '1'; card.dataset.ebDone = '1'; const dropEb = () => { const old = card.querySelector('[data-eb]'); if (old) old.remove(); }; dropEb(); [300, 900, 2000].forEach(ms => setTimeout(dropEb, ms));
    const box = document.createElement('div'); box.className = 'xg'; box.dataset.xg = '1';
    box.innerHTML = `<div class="xg-band">▶ EXÉCUTION — blocs activés</div><div class="xg-body"><div class="meta">Active les blocs à lancer avec « Inclure dans l’exécution » (un bloc grisé n’est pas exécuté), puis lance-les tous d’un coup : ils s’exécutent dans l’ordre 1 → 4 avec leurs réglages.</div>
      <div data-xg="list"></div><div class="acts"><button class="primary" data-xg="run">▶ Lancer les blocs activés</button></div><div class="meta" data-xg="st"></div></div>`;
    card.appendChild(box); const xq = (k) => box.querySelector(`[data-xg=${k}]`);
    const norms = () => [...card.querySelectorAll('[data-exn]:checked')].length;
    const on = (d) => !!(d.tg && d.tg.checked);
    const refresh = () => {
      defs.forEach(d => { if (!d.pane) return; const o = on(d); d.pane.classList.toggle('pane-off', !o); [...d.pane.children].forEach(ch => { if (!ch.classList.contains('ihm-band')) { if (o) ch.removeAttribute('inert'); else ch.setAttribute('inert', ''); } }); });
      const act = defs.filter(on); const lines = defs.map(d => { if (!d.pane) return ''; if (!on(d)) return `<li class="off">⚪ ${d.num} · ${d.lbl} — grisé, non exécuté</li>`; const s = d.sum(card); return s ? `<li>✅ ${d.num} · <b>${d.lbl}</b> — ${esc(s)}</li>` : `<li class="warn">⚠ ${d.num} · <b>${d.lbl}</b> — à compléter (adresse ou étapes manquantes)</li>`; });
      const ax = ['axe', 'cyber', 'legal'].filter(k => (card.querySelector('[data-exo=' + k + ']') || {}).checked).map(k => ({ axe: 'axe-core', cyber: 'cyber passif', legal: 'pied de page' }[k]));
      xq('list').innerHTML = `<ul>${lines.join('')}</ul><div class="meta">Normes communes : ${norms() ? norms() + ' cochée(s)' : 'aucune'}${ax.length ? ' · ' + ax.join(', ') : ''}${!norms() && !ax.length ? ' (les blocs 1 à 3 demandent au moins une norme ; le bloc 4 fonctionne sans)' : ''}.</div>`;
      xq('run').disabled = !act.length; xq('run').textContent = act.length ? `▶ Lancer les ${act.length} bloc(s) activé(s)` : '▶ Aucun bloc activé'; if (!act.length) xq('st').textContent = '';
    };
    card.addEventListener('change', refresh); card.addEventListener('input', refresh); [600, 1500, 2800].forEach(ms => setTimeout(refresh, ms)); refresh();
    const clickWait = async (btn) => {
      btn.click(); let started = false; for (let i = 0; i < 30; i++) { await new Promise(r => setTimeout(r, 100)); if (btn.disabled) { started = true; break; } }
      if (!started) return; const t0 = Date.now(); while (btn.disabled && Date.now() - t0 < 2400000) await new Promise(r => setTimeout(r, 400));
    };
    xq('run').onclick = async () => {
      const act = defs.filter(on); if (!act.length) return; xq('run').disabled = true; window.__exploBatch = { ko: 0, cards: [] }; const rep = [];
      try {
        for (const d of act) {
          xq('st').innerHTML = `⏳ Bloc ${d.num} · ${esc(d.lbl)} (${act.indexOf(d) + 1}/${act.length})…`;
          const btn = card.querySelector(d.run); if (!btn) { rep.push(`⚠ ${d.num} · ${d.lbl} : bouton introuvable`); continue; }
          await clickWait(btn); const lg = (card.querySelector(d.log) || {}).textContent || '';
          rep.push(`${/^[⚠❌]/.test(lg.trim()) ? '⚠' : '✔'} ${d.num} · ${d.lbl}${lg.trim() ? ' — ' + lg.trim().slice(0, 140) : ''}`);
        }
      } finally {
        const b = window.__exploBatch; window.__exploBatch = null; xq('run').disabled = false;
        xq('st').innerHTML = rep.map(esc).join('<br>');
        agentDonePopup('Agent Exploratoire', `${act.length} bloc(s) exécuté(s) · ${b.ko} écart(s) relevé(s).`, b.cards[0] || box);
      }
    };
  }
  window.auditCompare = auditCompare; window.auditRun = auditRun;
  if (typeof openExploCard === 'function') { const o = openExploCard; openExploCard = async function () { const card = await o.apply(this, arguments); try { await mountAudit(card); await mountRunAll(card); } catch (e) { console.error('auditeur', e); } return card; }; }
})();
