// ⏱ Onglet Performance du panneau (test exploratoire) — la logique de mesure est dans perf.js.
let perfCard = null;

async function perfRenderCard() {
  if (!perfCard || !document.body.contains(perfCard)) return;
  const cfg = await getPerfConfig(), log = (await perfLogGet()).filter(m => m.tabId === perfCard._tab), keys = cfg.metrics;
  const cell = (m, k) => { const v = perfValues(m)[k]; return `<td title="${esc(PERF_HELP[k])}">${PERF_DOT[perfRate(k, v, cfg.thresh)]} ${esc(perfFmt(k, v))}</td>`; };
  const rows = log.slice(0, 30).map((m, i) => `<tr data-i="${i}" style="cursor:pointer"><td title="${esc(m.url)}">${esc(perfPath(m.url)).slice(0, 38)}<div class="meta">${new Date(m.at).toLocaleTimeString((self.qaLoc ? self.qaLoc() : 'fr-FR'))}${m.runs > 1 ? ' · médiane de ' + m.runs : ''}</div></td>${keys.map(k => cell(m, k)).join('')}</tr>`).join('');
  perfCard.querySelector('[data-perf-body]').innerHTML = log.length
    ? `<div style="overflow:auto"><table style="border-collapse:collapse;font-size:11.5px;width:100%"><thead><tr><th style="text-align:left">Page</th>${keys.map(k => `<th title="${esc(PERF_HELP[k])}">${PERF_LABEL[k]}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table></div><div class="meta">Clique sur une ligne pour le détail. 🟢 bon · 🟠 à améliorer · 🔴 mauvais (seuils Core Web Vitals).</div><div data-perf-detail></div>`
    : '<div class="meta">Aucune mesure : navigue sur le site puis clique sur « Mesurer la page » (ou active le suivi automatique).</div>';
  const auto = perfCard.querySelector('[data-perf-auto]'); if (auto) auto.checked = !!cfg.auto;
}

function perfDetail(m, cfg) {
  const res = m.res || { byType: {}, third: { hosts: [] }, slow: [], big: [] };
  const types = Object.entries(res.byType).sort((a, b) => b[1].bytes - a[1].bytes).map(([t, v]) => `${t} : ${v.n} · ${Math.round(v.bytes / 1024)} ko`).join(' | ');
  const li = (r) => `<li><span title="${esc(r.url)}">${esc(r.url.replace(/^https?:\/\//, '').slice(0, 60))}</span> — ${r.ms} ms · ${r.kb} ko${r.third ? ' · tiers' : ''}</li>`;
  const bad = (cfg.metrics || PERF_KEYS).filter(k => ['mid', 'poor'].includes(perfRate(k, perfValues(m)[k], cfg.thresh)));
  const diag = perfDiagnose(m, cfg.thresh).filter(r => (cfg.metrics || PERF_KEYS).includes(r.key)), sum = perfSummary(diag);
  const bg = { good: '#dcfce7', mid: '#fef3c7', poor: '#fee2e2' }[sum.level];
  const lecture = `<div style="background:${bg};color:#111;border-radius:8px;padding:8px 10px;margin:6px 0;font-weight:600">${esc(sum.text)}</div>
    <div class="meta" style="margin-bottom:4px">Lecture des résultats — pour chaque mesure : la <b>norme</b>, le <b>constat</b> avec l’écart à la limite, puis l’<b>explication probable</b> et une piste. Survole le nom pour la définition.</div>` +
    diag.map(r => `<div style="border:1px solid var(--bd);border-left:4px solid ${{ good: '#16a34a', mid: '#d97706', poor: '#dc2626', na: '#9ca3af' }[r.rate]};border-radius:6px;padding:6px 8px;margin:5px 0">
      <div style="display:flex;justify-content:space-between;gap:8px"><b title="${esc(r.def)}">${PERF_DOT[r.rate]} ${esc(r.nom)}</b><span><b>${esc(r.valeur)}</b> · ${esc(r.verdict)}</span></div>
      <div class="meta">📏 Norme : ${esc(r.norme)}</div>
      <div>📌 ${esc(r.constat)}</div>
      ${r.why ? `<div class="meta">🔎 Pourquoi : ${esc(r.why)}</div>` : ''}${r.fix ? `<div class="meta">🛠 Piste : ${esc(r.fix)}</div>` : ''}</div>`).join('');
  return `<div style="border-top:1px solid var(--bd);margin-top:6px;padding-top:6px">
    <b>${esc(perfPath(m.url))}</b> <span class="meta">${esc(m.title || '')}${m.cold ? ' · chargement à froid' : ''}</span>
    ${lecture}
    <div class="meta"><b>Détails techniques</b></div>
    <div class="meta">Chargement : ${m.nav ? `DCL ${m.nav.dcl} ms · load ${m.nav.load} ms · DNS ${m.nav.dns} ms · connexion ${m.nav.connect} ms` : '—'} · ${m.dom ? m.dom.nodes + ' nœuds DOM' : ''}${m.heapMb ? ' · mémoire JS ' + m.heapMb + ' Mo' : ''}${m.longTasks != null ? ' · ' + m.longTasks + ' tâche(s) longue(s)' : ''}</div>
    ${m.lcp ? `<div class="meta">Élément LCP : ${esc(m.lcp.el || m.lcp.url || '—')}</div>` : ''}
    <div class="meta">Par type : ${esc(types) || '—'}</div>
    <div class="meta">Tiers : ${res.third.n} requête(s) · ${res.third.kb} ko — ${res.third.hosts.map(h => esc(h.host) + ' (' + h.n + ')').join(', ') || 'aucun'}</div>
    <div style="margin-top:4px"><b>Plus lentes</b><ul style="margin:2px 0 4px 16px;padding:0">${res.slow.map(li).join('')}</ul><b>Plus lourdes</b><ul style="margin:2px 0 4px 16px;padding:0">${res.big.map(li).join('')}</ul></div>
    <div class="acts">${bad.map(k => `<button data-perf-bug="${k}">🐞 Bug ${PERF_LABEL[k]}</button>`).join('') || '<span class="meta">✅ Toutes les métriques sont dans les seuils.</span>'}<button data-perf-cp>📋 Copier le rapport</button></div></div>`;
}

async function perfShow(i) {
  if (!perfCard) return;
  const log = (await perfLogGet()).filter(m => m.tabId === perfCard._tab), cfg = await getPerfConfig(), m = log[i]; if (!m) return;
  perfCard._m = m; const box = perfCard.querySelector('[data-perf-detail]'); if (box) box.innerHTML = perfDetail(m, cfg);
}
async function perfMeasureNow(reload, st) {
  const tab = await chrome.tabs.get(perfCard._tab), cfg = await getPerfConfig();
  const runs = Math.max(1, Math.min(5, +cfg.runs || 1)), wait = Math.max(0, Math.min(15000, +cfg.waitMs || 0));
  const list = [];
  for (let i = 0; i < runs; i++) {
    // plusieurs passages : la page est rechargée entre deux mesures (sans cache si « à froid »)
    if (reload || i > 0) { if (st) st(`⏳ Passage ${i + 1}/${runs} : rechargement${reload ? ' sans cache' : ''}…`); await chrome.tabs.reload(tab.id, { bypassCache: !!reload }); await new Promise(r => setTimeout(r, 600)); await waitReady(tab.id); await new Promise(r => setTimeout(r, wait)); }
    else if (st && runs > 1) st(`⏳ Passage 1/${runs}…`);
    list.push(await perfMeasure(tab.id));
  }
  const m = perfMedian(list);
  m.tabId = tab.id; m.cold = !!reload; m.cfg = { runs, waitMs: wait };
  await perfLogAdd(m);
  await perfRenderCard();
  await perfShow(0);
  try { if (typeof recapPerfAttach === 'function') recapPerfAttach(m, cfg); } catch (_) { /* récapitulatif facultatif */ }
  return m;
}

async function openPerfCard() {
  if (perfCard && document.body.contains(perfCard)) perfCard.remove();
  const _ptab = await getTab();
  perfCard = add('plan card-in', `<h3>⏱ Performance <span class="meta" style="font-weight:400">— test exploratoire</span></h3>
    <div class="meta">Mesure la page affichée pendant que tu navigues (Web Vitals, poids, requêtes lentes). Lecture seule, sans IA.</div>
    <div class="acts" style="margin:6px 0"><button class="primary" data-perf="now">📏 Mesurer la page</button><button data-perf="cold" title="Recharge sans cache puis mesure (chargement à froid)">⟳ Recharger à froid + mesurer</button><button data-perf="html" title="Rapport d’exécution HTML des mesures">🌐 Rapport HTML</button><button data-perf="ano" title="Anomalies HTML des mesures hors seuil">⬇ Anomalies HTML</button><button data-perf="csv">⬇ CSV</button><button data-perf="json">⬇ JSON</button><button data-perf="clear">🗑 Vider</button></div>
    <label style="display:flex;gap:6px;align-items:center;font-weight:400"><input type="checkbox" data-perf-auto style="width:auto"> Suivi automatique : mesurer chaque page à la fin de son chargement</label>
    <details data-perf-cfgbox style="margin:6px 0;border:1px solid var(--bd);border-radius:8px;padding:4px 8px"><summary style="cursor:pointer"><b>⚙ Paramétrage de la mesure</b> <span class="meta" data-perf-cfgsum></span></summary><div data-perf-cfg></div></details>
    <div data-perf-status class="meta"></div><div data-perf-body></div>`, true);
  const drawCfg = async () => {
    const c = await getPerfConfig(), box = perfCard.querySelector('[data-perf-cfg]');
    const fmtT = (k, i) => c.thresh[k][i];
    box.innerHTML = `<div class="meta" style="margin:4px 0">Réglages enregistrés aussitôt, utilisés par chaque mesure (et le suivi automatique). Les seuils par défaut sont ceux des Core Web Vitals (Google).</div>
      <b style="font-size:12px">Métriques suivies</b> <span class="meta">(colonnes, lecture et bugs)</span>
      <div style="display:flex;flex-wrap:wrap;gap:4px 12px;font-size:12px;margin:3px 0">${PERF_KEYS.map(k => `<label style="font-weight:400;white-space:nowrap" title="${esc(PERF_HELP[k])}"><input type="checkbox" data-pcm="${k}" ${c.metrics.includes(k) ? 'checked' : ''} style="width:auto"> ${PERF_LABEL[k]}</label>`).join('')}</div>
      <b style="font-size:12px">Seuils</b> <span class="meta">(🟢 bon jusqu’à · 🔴 mauvais au-delà de ; ms, ko ou nombre ; CLS sans unité)</span>
      <table style="font-size:11.5px;border-collapse:collapse;margin:3px 0"><tr><th style="text-align:left;padding:2px 6px">Métrique</th><th>🟢 ≤</th><th>🔴 &gt;</th></tr>${PERF_KEYS.map(k => `<tr><td style="padding:2px 6px" title="${esc(PERF_HELP[k])}">${PERF_LABEL[k]}</td><td><input type="number" step="any" min="0" data-pct="${k}:0" value="${fmtT(k, 0)}" style="width:80px;margin:0"></td><td><input type="number" step="any" min="0" data-pct="${k}:1" value="${fmtT(k, 1)}" style="width:80px;margin:0"></td></tr>`).join('')}</table>
      <div style="display:flex;flex-wrap:wrap;gap:6px 14px;align-items:center;font-size:12px">
        <label style="font-weight:400">Passages par mesure (médiane) <select data-pcf="runs" style="width:auto">${[1, 2, 3, 5].map(n => `<option value="${n}" ${+c.runs === n ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
        <label style="font-weight:400">Attente après chargement (ms) <input type="number" min="0" max="15000" step="250" data-pcf="waitMs" value="${c.waitMs}" style="width:90px;margin:0"></label>
        <label style="font-weight:400"><input type="checkbox" data-pcf="coldDefault" ${c.coldDefault ? 'checked' : ''} style="width:auto"> « 📏 Mesurer » à froid (sans cache) par défaut</label>
      </div>
      <label style="font-size:12px;font-weight:400">Suivi automatique : ne mesurer que les pages dont l’adresse contient <span class="meta">(vide = toutes ; plusieurs : séparées par des virgules)</span><input data-pcf="autoFilter" value="${esc(c.autoFilter || '')}" placeholder="/produit, /panier" style="margin:2px 0"></label>
      <div class="acts"><button type="button" data-perf="cfgreset">↺ Valeurs par défaut</button></div>`;
    perfCard.querySelector('[data-perf-cfgsum]').textContent = `— ${c.metrics.length} métrique(s) · ${c.runs} passage(s) · attente ${c.waitMs} ms${c.coldDefault ? ' · à froid' : ''}${c.autoFilter ? ' · suivi : ' + c.autoFilter : ''}`;
  };
  const saveCfg = async () => {
    const c = await getPerfConfig(), box = perfCard.querySelector('[data-perf-cfg]');
    const thresh = { ...c.thresh }; box.querySelectorAll('[data-pct]').forEach(i => { const [k, j] = i.dataset.pct.split(':'); const v = parseFloat(String(i.value).replace(',', '.')); if (!isNaN(v)) { thresh[k] = thresh[k].slice(); thresh[k][+j] = v; } });
    PERF_KEYS.forEach(k => { if (thresh[k][1] < thresh[k][0]) thresh[k] = [thresh[k][0], thresh[k][0]]; });
    const metrics = [...box.querySelectorAll('[data-pcm]:checked')].map(i => i.dataset.pcm);
    const f = (k) => box.querySelector(`[data-pcf=${k}]`);
    await chrome.storage.local.set({ perfCfg: { ...c, thresh, metrics: metrics.length ? metrics : PERF_KEYS.slice(), runs: +f('runs').value || 1, waitMs: Math.max(0, Math.min(15000, +f('waitMs').value || 0)), coldDefault: f('coldDefault').checked, autoFilter: f('autoFilter').value.trim() } });
    await drawCfg(); await perfRenderCard(); if (perfCard._m) { const cc = await getPerfConfig(); const d = perfCard.querySelector('[data-perf-detail]'); if (d) d.innerHTML = perfDetail(perfCard._m, cc); }
  };
  perfCard.querySelector('[data-perf-cfg]').addEventListener('change', (e) => { if (e.target.closest('[data-pct],[data-pcm],[data-pcf]')) saveCfg(); });
  drawCfg();
  if (typeof perfLoadMount === 'function') perfLoadMount(perfCard); // 🏋 test de charge (à la JMeter)
  const st = (t) => { perfCard.querySelector('[data-perf-status]').textContent = t; };
  perfCard._tab = _ptab.id;
  perfCard.querySelector('[data-perf-status]').textContent = '📌 Liée à l’onglet : ' + (_ptab.title || _ptab.url || '').slice(0, 60);
  perfCard.addEventListener('change', async (e) => {
    if (!e.target.matches('[data-perf-auto]')) return;
    const c = await getPerfConfig(); await chrome.storage.local.set({ perfCfg: { ...c, auto: e.target.checked } });
    st(e.target.checked ? '▶ Suivi automatique activé : une mesure est ajoutée après chaque chargement de page.' : '⏹ Suivi automatique désactivé.');
  });
  perfCard.addEventListener('click', async (e) => {
    const tr = e.target.closest('tr[data-i]');
    if (tr) { await perfShow(+tr.dataset.i); return; }
    const bug = e.target.closest('[data-perf-bug]');
    if (bug && perfCard._m) {
      bug.disabled = true;
      try { const cfg = await getPerfConfig(), r = await createA11yDefect(perfAnomalyFrom(perfCard._m, bug.dataset.perfBug, cfg.thresh)); bug.textContent = r.dup ? `✔ ${r.id} existe déjà` : `✔ ${r.id} créé dans QA-ALM`; }
      catch (err) { bug.disabled = false; st('❌ Création du bug impossible : ' + err.message); }
      return;
    }
    if (e.target.closest('[data-perf-cp]') && perfCard._m) {
      const cfg = await getPerfConfig();
      await navigator.clipboard.writeText(perfReportText(perfCard._m, cfg.thresh));
      e.target.textContent = '✔ Copié'; return;
    }
    const b = e.target.closest('button[data-perf]'); if (!b) return;
    const k = b.dataset.perf;
    try {
      if (k === 'cfgreset') { const c = await getPerfConfig(); await chrome.storage.local.set({ perfCfg: { ...PERF_DEFAULT_CFG, auto: c.auto, thresh: { ...PERF_DEFAULT_THRESH } } }); await drawCfg(); await perfRenderCard(); st('↺ Paramétrage remis aux valeurs par défaut.'); return; }
      if (k === 'now' || k === 'cold') { b.disabled = true; const cold = k === 'cold' || (k === 'now' && (await getPerfConfig()).coldDefault); st(cold ? '⏳ Rechargement sans cache puis mesure…' : '⏳ Mesure en cours…'); const m = await perfMeasureNow(cold, st); st('✔ Mesure ajoutée : ' + perfPath(m.url)); b.disabled = false; }
      else if (k === 'csv') { const log = (await perfLogGet()).filter(m => m.tabId === perfCard._tab), cfg = await getPerfConfig(); download(perfCsv(log, cfg.thresh), 'performance-' + new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-') + '.csv', 'text/csv'); }
      else if (k === 'html') { const log = (await perfLogGet()).filter(m => m.tabId === perfCard._tab); download(perfReportHtml(log, (await getPerfConfig()).thresh), 'performance-rapport-execution.html', 'text/html'); }
      else if (k === 'ano') { const log = (await perfLogGet()).filter(m => m.tabId === perfCard._tab), cfg = await getPerfConfig(); const last = log[log.length - 1]; const list = perfFindings(last, cfg.thresh); if (!list.length) { st('✅ Aucune mesure hors seuil sur la dernière mesure : pas d’anomalie à exporter.'); } else { const ctx = { module: 'Performance', title: 'Performance — ' + (last.url || ''), url: last.url || '' }; anoDownload(anomaliesFichesHtml(list.map((f, i) => modAnomalyOf(ctx, f, i)), { title: ctx.title }), 'anomalies-performance.html'); } }
      else if (k === 'json') { download(JSON.stringify((await perfLogGet()).filter(m => m.tabId === perfCard._tab), null, 2), 'performance-' + new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-') + '.json', 'application/json'); }
      else if (k === 'clear') { if (!(await panelConfirm('Vider l’historique des mesures ?', { ok: 'Vider' }))) return; await chrome.storage.local.set({ perfLog: [] }); await perfRenderCard(); }
    } catch (err) { b.disabled = false; st('❌ ' + err.message); }
  });
  await perfRenderCard();
}

// Suivi automatique : mesure de l'onglet piloté à la fin de chaque chargement (si activé dans la carte)
(function perfAutoWatch() {
  const last = new Map();
  chrome.tabs.onUpdated.addListener(async (tabId, info, tab) => {
    if (info.status !== 'complete' || !tab.url || !/^https?:/.test(tab.url)) return;
    try {
      const cfg = await getPerfConfig(); if (!cfg.auto) return;
      const flt = String(cfg.autoFilter || '').split(',').map(x => x.trim()).filter(Boolean); if (flt.length && !flt.some(x => tab.url.includes(x))) return; // filtre du suivi automatique
      if (!perfCard || !document.body.contains(perfCard) || perfCard._tab !== tabId) return; // seule la carte de cet onglet est alimentée
      if (last.get(tabId) === tab.url && Date.now() - (last.get(tabId + ':t') || 0) < 5000) return;
      last.set(tabId, tab.url); last.set(tabId + ':t', Date.now());
      await new Promise(r => setTimeout(r, Math.max(0, +cfg.waitMs || 0))); // laisse finir l'affichage (LCP, décalages) — délai réglable
      const m = await perfMeasure(tabId); m.tabId = tabId;
      await perfLogAdd(m); await perfRenderCard(); await perfShow(0);
    } catch (_) { /* page non mesurable */ }
  });
})();

const _perfBtn = document.getElementById('modePerf');
if (_perfBtn) { _perfBtn.onclick = () => openPerfCard(); moduleOn('perf').then(on => { if (!on) _perfBtn.style.display = 'none'; }); }

/** Constats de performance : une mesure « rouge » (hors seuil) = un constat (même format que les autres modules). */
function perfFindings(m, thresh) {
  if (!m || typeof perfValues !== 'function') return [];
  const v = perfValues(m), T = thresh || (typeof PERF_DEFAULT_THRESH !== 'undefined' ? PERF_DEFAULT_THRESH : {}); const out = [];
  Object.keys(v).forEach(k => { const r = perfRate(k, v[k], thresh); if (r === 'poor' || r === 'mid') { const t = T[k] || []; out.push({ source: '⚡ Performance', gravite: r === 'poor' ? 'Majeure' : 'Mineure', titre: `${(PERF_LABEL || {})[k] || k} hors seuil`, attendu: `${(PERF_LABEL || {})[k] || k} ≤ ${t[0]}${r === 'poor' ? '' : ' (bon) / ≤ ' + t[1] + ' (acceptable)'}`, obtenu: `${(PERF_LABEL || {})[k] || k} = ${v[k]}`, norme: 'Core Web Vitals (web.dev)', sel: k === 'lcp' && m.lcp && m.lcp.el ? m.lcp.el : '' }); } });
  return out;
}
