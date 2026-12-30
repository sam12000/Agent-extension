// 🏋 Test de charge « à la JMeter » (module ⏱ Performance) — complète la mesure de page (Web Vitals) sans la refaire :
//  - Plan de test : requêtes HTTP GET (échantillonneurs), une adresse par ligne (la page ouverte par défaut).
//  - Groupe d'utilisateurs : de N utilisateurs au départ jusqu'au maximum choisi (20 au plus : mode fumée), montée en charge, itérations ou durée,
//    vitesse (lente, normale, rapide, maximale ou réflexion personnalisée) et débit maximal en requêtes par seconde.
//  - Assertions : codes HTTP acceptés, temps de réponse maximal, texte attendu dans la réponse.
//  - Résultats : rapport agrégé (échantillons, moyenne, médiane, 90 / 95 / 99 %, min, max, % d'erreur, débit, Ko/s),
//    graphe temps de réponse et utilisateurs actifs dans le temps, erreurs détaillées (arbre de résultats).
//  - Exports : JTL / CSV lisible par JMeter, plan .jmx pour rejouer dans JMeter, rapport HTML.
// Garde-fous : GET uniquement, domaines autorisés seulement (Options → Domaines), 2 000 requêtes au plus, sans cookies, refus des hôtes de production et yopmail, confirmation,
// arrêt à tout moment. À réserver aux environnements de recette.

// Mode fumée seulement : la vraie charge se fait avec k6 (référence de l'équipe), sur un injecteur dédié.
const PL_MAX_USERS = 20, PL_MAX_REQ = 2000, PL_WARN_USERS = 20, PL_MAX_INFLIGHT = 8;
/** Raison de refus d'un tir (hôte de production, yopmail, protection anti-bot) ; chaîne vide si autorisé. */
async function plForbidden(urls) {
  const g = (typeof llmProdGuardCfg === 'function') ? await llmProdGuardCfg() : { hosts: [] };
  let hosts = g.hosts || [];
  try { (await getScopeEnvs()).filter(e => e.url && (/^(prod|prd|production)$/i.test(String(e.id)) || /^(prod|prd|production)$/i.test(String(e.label || '')))).forEach(e => { try { hosts = hosts.concat(new URL(e.url).hostname); } catch (_) { /* url invalide */ } }); } catch (_) { /* ignoré */ }
  for (const u of urls) {
    let h = ''; try { h = new URL(u).hostname; } catch (_) { return `adresse invalide : ${u}`; }
    if (/yopmail|datadome|captcha-delivery/i.test(h)) return `${h} : tir refusé (boîte jetable ou protection anti-bot).`;
    if (typeof llmIsProdHost === 'function' && llmIsProdHost(h, hosts)) return `${h} : hôte de production, tir refusé. Pour une charge réelle, utilise k6 sur un environnement de recette dédié.`;
  }
  return '';
}
const plMax = (a) => { let m = -Infinity; for (const x of a) if (x > m) m = x; return m; }, plMin = (a) => { let m = Infinity; for (const x of a) if (x < m) m = x; return m; };
/** Vitesse : temps de réflexion entre deux requêtes d'un utilisateur (± variation). */
const PL_SPEEDS = { lente: ['🐢 Lente', 3000, 1000], normale: ['🚶 Normale', 1000, 300], rapide: ['🏃 Rapide', 300, 100], max: ['⚡ Maximale (sans pause)', 0, 0], perso: ['⚙ Personnalisée', null, null] };
const PL_DEFAULT = { startUsers: 1, users: 5, rampUp: 5, speed: 'perso', rps: 0, mode: 'iter', iterations: 5, duration: 30, think: 500, thinkVar: 200, codes: '200-399', maxMs: 3000, text: '', urls: '' };
async function plGetCfg() { try { const { perfLoadCfg } = await chrome.storage.local.get('perfLoadCfg'); return { ...PL_DEFAULT, ...(perfLoadCfg || {}) }; } catch (_) { return { ...PL_DEFAULT }; } }
const plPct = (sorted, p) => sorted.length ? sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil(p / 100 * sorted.length) - 1))] : 0;
const plCodeOk = (code, spec) => String(spec || '200-399').split(',').some(part => { const m = part.trim().match(/^(\d{3})(?:\s*-\s*(\d{3}))?$/); return m ? code >= +m[1] && code <= +(m[2] || m[1]) : false; });
const plLabel = (u) => { try { const x = new URL(u); return x.pathname + (x.search ? '?…' : ''); } catch (_) { return u; } };

/** Rapport agrégé, colonnes du « Aggregate Report » de JMeter. */
function plAggregate(samples) {
  const by = new Map(); samples.forEach(s => { if (!by.has(s.label)) by.set(s.label, []); by.get(s.label).push(s); });
  const row = (label, l) => {
    const t = l.map(s => s.elapsed).sort((a, b) => a - b); const span = (plMax(l.map(s => s.ts + s.elapsed)) - plMin(l.map(s => s.ts))) / 1000 || 1;
    return { label, n: l.length, avg: Math.round(t.reduce((a, b) => a + b, 0) / l.length), med: plPct(t, 50), p90: plPct(t, 90), p95: plPct(t, 95), p99: plPct(t, 99), min: t[0], max: t[t.length - 1], err: Math.round(l.filter(s => !s.success).length / l.length * 1000) / 10, tput: Math.round(l.length / span * 100) / 100, kbs: Math.round(l.reduce((a, s) => a + s.bytes, 0) / 1024 / span * 10) / 10 };
  };
  const rows = [...by].map(([k, l]) => row(k, l));
  if (samples.length) rows.push({ ...row('TOTAL', samples), total: true });
  return rows;
}
/** Graphe SVG : temps de réponse moyen par seconde (ligne) et utilisateurs actifs (aire). */
function plChart(samples, maxMs) {
  if (!samples.length) return '';
  const t0 = plMin(samples.map(s => s.ts)); const secs = new Map();
  samples.forEach(s => { const k = Math.floor((s.ts - t0) / 1000); const v = secs.get(k) || { sum: 0, n: 0, users: 0, err: 0 }; v.sum += s.elapsed; v.n++; v.users = Math.max(v.users, s.active || 0); if (!s.success) v.err++; secs.set(k, v); });
  const n = plMax(secs.keys()) + 1, W = 360, Hh = 120, P = 26;
  const yMax = Math.max(maxMs || 0, ...[...secs.values()].map(v => v.sum / v.n)) * 1.1 || 1, uMax = Math.max(1, ...[...secs.values()].map(v => v.users));
  const x = (k) => P + (n <= 1 ? 0 : k / (n - 1) * (W - P - 6)), y = (v) => Hh - 16 - v / yMax * (Hh - 26), yu = (u) => Hh - 16 - u / uMax * (Hh - 26);
  const pts = [...secs].sort((a, b) => a[0] - b[0]);
  const line = pts.map(([k, v], i) => `${i ? 'L' : 'M'}${x(k).toFixed(1)},${y(v.sum / v.n).toFixed(1)}`).join('');
  const area = `M${x(pts[0][0])},${Hh - 16}` + pts.map(([k, v]) => `L${x(k).toFixed(1)},${yu(v.users).toFixed(1)}`).join('') + `L${x(pts[pts.length - 1][0])},${Hh - 16}Z`;
  const errs = pts.filter(([, v]) => v.err).map(([k, v]) => `<circle cx="${x(k).toFixed(1)}" cy="${y(v.sum / v.n).toFixed(1)}" r="3" fill="#dc2626"><title>${v.err} erreur(s) à ${k} s</title></circle>`).join('');
  const lim = maxMs ? `<line x1="${P}" x2="${W - 6}" y1="${y(maxMs).toFixed(1)}" y2="${y(maxMs).toFixed(1)}" stroke="#dc2626" stroke-dasharray="4 3"/><text x="${W - 8}" y="${(y(maxMs) - 3).toFixed(1)}" text-anchor="end" font-size="9" fill="#dc2626">seuil ${maxMs} ms</text>` : '';
  return `<svg viewBox="0 0 ${W} ${Hh}" role="img" aria-label="Temps de réponse moyen par seconde et utilisateurs actifs" style="width:100%;max-width:520px;height:auto;background:var(--card);border:1px solid var(--bd);border-radius:8px">
    <path d="${area}" fill="rgba(124,58,237,.12)" stroke="none"/><path d="${line}" fill="none" stroke="#2563eb" stroke-width="1.8"/>${errs}${lim}
    <line x1="${P}" x2="${W - 6}" y1="${Hh - 16}" y2="${Hh - 16}" stroke="#94a3b8"/><text x="${P}" y="10" font-size="9" fill="#475569">${Math.round(yMax)} ms</text><text x="${P}" y="${Hh - 4}" font-size="9" fill="#475569">0 s</text><text x="${W - 6}" y="${Hh - 4}" font-size="9" text-anchor="end" fill="#475569">${n} s</text>
    <text x="${W - 6}" y="10" font-size="9" text-anchor="end" fill="#7c3aed">${uMax} utilisateur(s) max</text></svg>
    <div class="meta">— temps de réponse moyen (bleu) · utilisateurs actifs (violet) · erreurs (points rouges)</div>`;
}
/** JTL CSV (format CSV des résultats de JMeter). */
function plJtl(samples) {
  const Q = (v) => /[",\n]/.test(String(v)) ? '"' + String(v).replace(/"/g, '""') + '"' : String(v);
  return ['timeStamp,elapsed,label,responseCode,responseMessage,threadName,dataType,success,failureMessage,bytes,sentBytes,grpThreads,allThreads,URL,Latency,IdleTime,Connect',
    ...samples.map(s => [s.ts, s.elapsed, s.label, s.code || 'Non HTTP response code', s.msg || '', 'Groupe 1-' + s.user, 'text', s.success, s.fail || '', s.bytes, 0, s.active || 0, s.active || 0, s.url, s.latency, 0, 0].map(Q).join(','))].join('\n');
}
/** Plan JMeter (.jmx) équivalent, pour rejouer la charge dans JMeter (variables réglables). */
function plJmx(cfg, urls) {
  const X = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const samplers = urls.map(u => { let x; try { x = new URL(u); } catch (_) { return ''; }
    return `<HTTPSamplerProxy guiclass="HttpTestSampleGui" testclass="HTTPSamplerProxy" testname="${X(plLabel(u))}" enabled="true"><stringProp name="HTTPSampler.domain">${X(x.hostname)}</stringProp><stringProp name="HTTPSampler.port">${X(x.port)}</stringProp><stringProp name="HTTPSampler.protocol">${X(x.protocol.replace(':', ''))}</stringProp><stringProp name="HTTPSampler.path">${X(x.pathname + x.search)}</stringProp><stringProp name="HTTPSampler.method">GET</stringProp><boolProp name="HTTPSampler.follow_redirects">true</boolProp><boolProp name="HTTPSampler.use_keepalive">true</boolProp><elementProp name="HTTPsampler.Arguments" elementType="Arguments"><collectionProp name="Arguments.arguments"/></elementProp></HTTPSamplerProxy>
        <hashTree>${cfg.text ? `<ResponseAssertion guiclass="AssertionGui" testclass="ResponseAssertion" testname="Texte attendu" enabled="true"><collectionProp name="Asserion.test_strings"><stringProp name="0">${X(cfg.text)}</stringProp></collectionProp><stringProp name="Assertion.test_field">Assertion.response_data</stringProp><intProp name="Assertion.test_type">16</intProp></ResponseAssertion><hashTree/>` : ''}<DurationAssertion guiclass="DurationAssertionGui" testclass="DurationAssertion" testname="Temps maximal" enabled="true"><stringProp name="DurationAssertion.duration">${+cfg.maxMs || 3000}</stringProp></DurationAssertion><hashTree/></hashTree>`; }).join('\n        ');
  return `<?xml version="1.0" encoding="UTF-8"?>
<!-- Généré par QA007 (⏱ Performance → test de charge) le ${new Date().toLocaleString((self.qaLoc ? self.qaLoc() : 'fr-FR'))}. À lancer en recette uniquement.
     Utilisateurs : ${+cfg.startUsers || 1} au départ → ${+cfg.users} au maximum en ${+cfg.rampUp} s (le groupe JMeter standard monte de 0 au maximum). -->
<jmeterTestPlan version="1.2" properties="5.0" jmeter="5.6.3">
  <hashTree>
    <TestPlan guiclass="TestPlanGui" testclass="TestPlan" testname="QA007 — test de charge" enabled="true"><boolProp name="TestPlan.functional_mode">false</boolProp><elementProp name="TestPlan.user_defined_variables" elementType="Arguments"><collectionProp name="Arguments.arguments"/></elementProp></TestPlan>
    <hashTree>
      <ThreadGroup guiclass="ThreadGroupGui" testclass="ThreadGroup" testname="Utilisateurs virtuels" enabled="true">
        <stringProp name="ThreadGroup.on_sample_error">continue</stringProp>
        <elementProp name="ThreadGroup.main_controller" elementType="LoopController" guiclass="LoopControlPanel" testclass="LoopController"><boolProp name="LoopController.continue_forever">false</boolProp><stringProp name="LoopController.loops">${cfg.mode === 'duration' ? -1 : +cfg.iterations}</stringProp></elementProp>
        <stringProp name="ThreadGroup.num_threads">\${__P(users,${+cfg.users})}</stringProp><stringProp name="ThreadGroup.ramp_time">${+cfg.rampUp}</stringProp>
        <boolProp name="ThreadGroup.scheduler">${cfg.mode === 'duration'}</boolProp><stringProp name="ThreadGroup.duration">${cfg.mode === 'duration' ? +cfg.duration : ''}</stringProp><stringProp name="ThreadGroup.delay"></stringProp>
      </ThreadGroup>
      <hashTree>
        <CookieManager guiclass="CookiePanel" testclass="CookieManager" testname="Cookies" enabled="true"><collectionProp name="CookieManager.cookies"/><boolProp name="CookieManager.clearEachIteration">false</boolProp></CookieManager><hashTree/>
        ${cfg.rps > 0 ? `<ConstantThroughputTimer guiclass="TestBeanGUI" testclass="ConstantThroughputTimer" testname="Débit maximal" enabled="true"><intProp name="calcMode">2</intProp><doubleProp><name>throughput</name><value>${+cfg.rps * 60}</value><savedValue>0.0</savedValue></doubleProp></ConstantThroughputTimer><hashTree/>` : ''}
        <UniformRandomTimer guiclass="UniformRandomTimerGui" testclass="UniformRandomTimer" testname="Temps de réflexion" enabled="true"><stringProp name="ConstantTimer.delay">${+cfg.think}</stringProp><stringProp name="RandomTimer.range">${+cfg.thinkVar}</stringProp></UniformRandomTimer><hashTree/>
        ${samplers}
        <ResultCollector guiclass="StatVisualizer" testclass="ResultCollector" testname="Rapport agrégé" enabled="true"><boolProp name="ResultCollector.error_logging">false</boolProp><stringProp name="filename"></stringProp></ResultCollector><hashTree/>
      </hashTree>
    </hashTree>
  </hashTree>
</jmeterTestPlan>
`;
}
/** Lance la charge : utilisateurs virtuels en parallèle, montée en charge, itérations ou durée. */
async function plRun(cfg, urls, onTick, ctl) {
  const samples = []; let active = 0; const t0 = Date.now();
  const start = Math.max(1, Math.min(cfg.users, cfg.startUsers || 1));
  let slot = 0; const gap = cfg.rps > 0 ? 1000 / cfg.rps : 0; // débit maximal (toutes requêtes confondues)
  const pace = async () => { if (!gap) return; const now = Date.now(); const at = Math.max(now, slot); slot = at + gap; if (at > now) await new Promise(r => setTimeout(r, at - now)); };
  const endAt = cfg.mode === 'duration' ? t0 + cfg.duration * 1000 : Infinity;
  // Plafond de requêtes simultanées : au-delà, le navigateur refuse (ERR_INSUFFICIENT_RESOURCES) ; l'utilisateur virtuel attend son tour
  let inflight = 0; const waiters = [];
  const acquire = () => inflight < PL_MAX_INFLIGHT ? (inflight++, Promise.resolve()) : new Promise(r => waiters.push(r));
  const release = () => { const w = waiters.shift(); if (w) w(); else inflight--; };
  const one = async (u, user) => {
    await acquire();
    const ts = Date.now(), p0 = performance.now(); let code = 0, msg = '', bytes = 0, latency = 0, fail = '', text = '';
    try {
      const ac = new AbortController(); const to = setTimeout(() => ac.abort(), 30000); ctl.abortCtl.add(ac);
      const r = await fetch(u, { credentials: 'omit', cache: 'no-store', redirect: 'follow', signal: ac.signal });
      latency = Math.round(performance.now() - p0); code = r.status; msg = r.statusText || '';
      const buf = await r.arrayBuffer(); bytes = buf.byteLength; clearTimeout(to); ctl.abortCtl.delete(ac);
      if (cfg.text) { try { text = new TextDecoder().decode(buf); } catch (_) { text = ''; } }
    } catch (e) { fail = e.name === 'AbortError' ? (ctl.stop ? 'arrêté' : 'délai dépassé (30 s)') : String(e.message || e); }
    const elapsed = Math.round(performance.now() - p0);
    if (!fail && !plCodeOk(code, cfg.codes)) fail = `code ${code} hors de ${cfg.codes}`;
    if (!fail && cfg.maxMs && elapsed > cfg.maxMs) fail = `temps ${elapsed} ms > ${cfg.maxMs} ms`;
    if (!fail && cfg.text && !text.includes(cfg.text)) fail = `texte « ${cfg.text} » absent`;
    release();
    samples.push({ ts, elapsed, latency, label: plLabel(u), url: u, code, msg, bytes, success: !fail, fail, user, active });
    onTick(samples);
  };
  const vu = async (user) => {
    if (user > start && cfg.rampUp > 0) await new Promise(r => setTimeout(r, (user - start) / Math.max(1, cfg.users - start) * cfg.rampUp * 1000));
    active++;
    for (let it = 0; !ctl.stop && (cfg.mode === 'duration' ? Date.now() < endAt : it < cfg.iterations); it++) {
      for (const u of urls) {
        if (ctl.stop || samples.length >= PL_MAX_REQ || Date.now() >= endAt) break;
        await pace(); if (ctl.stop) break;
        await one(u, user);
        const th = Math.max(0, cfg.think + (Math.random() * 2 - 1) * cfg.thinkVar);
        if (th) await new Promise(r => setTimeout(r, th));
      }
      if (samples.length >= PL_MAX_REQ) break;
    }
    active--;
  };
  ctl.activeRef = () => active;
  await Promise.all(Array.from({ length: cfg.users }, (_, i) => vu(i + 1)));
  return { samples, t0, t1: Date.now() };
}
function plReportTable(rows) {
  const C = (v, ok) => `<td style="text-align:right;padding:3px 6px${ok === false ? ';color:#b91c1c;font-weight:700' : ''}">${v}</td>`;
  return `<table class="ihm" style="font-size:11.5px;width:100%"><thead><tr><th>Libellé</th><th>Échant.</th><th>Moy.</th><th>Méd.</th><th>90 %</th><th>95 %</th><th>99 %</th><th>Min</th><th>Max</th><th>% err.</th><th>Débit /s</th><th>Ko/s</th></tr></thead><tbody>${rows.map(r => `<tr${r.total ? ' style="font-weight:700;border-top:2px solid var(--bd)"' : ''}><td>${esc(r.label)}</td>${C(r.n)}${C(r.avg)}${C(r.med)}${C(r.p90)}${C(r.p95)}${C(r.p99)}${C(r.min)}${C(r.max)}${C(r.err + ' %', r.err ? false : undefined)}${C(r.tput)}${C(r.kbs)}</tr>`).join('')}</tbody></table>`;
}
/** Rubrique « 🏋 Test de charge » ajoutée à la carte ⏱ Performance. */
async function perfLoadMount(card) {
  if (!card || card.querySelector('[data-pl]')) return;
  const c = await plGetCfg(); const tab = await getTab().catch(() => null);
  const box = document.createElement('details'); box.dataset.pl = '1'; box.className = 'pl-box';
  box.innerHTML = `<summary><b>🏋 Test de charge</b> <span class="meta">— à la JMeter : plusieurs utilisateurs virtuels sur des requêtes HTTP, rapport agrégé, export JTL et .jmx</span></summary>
    <div class="meta">Complète la mesure de la page (au-dessus) : ici, le serveur est sollicité par des requêtes GET en parallèle. Mode fumée : domaines autorisés seulement, ${PL_MAX_USERS} utilisateurs et ${PL_MAX_REQ} requêtes au plus, sans cookies, jamais sur la production ni yopmail. Pour une vraie charge : k6.</div>
    <label>Requêtes HTTP (une adresse par ligne)<textarea data-plc="urls" rows="3" placeholder="https://www.site.fr/&#10;https://www.site.fr/recherche?q=lait">${esc(c.urls || (tab && /^https?:/.test(tab.url || '') ? tab.url : ''))}</textarea></label>
    <div class="pl-grid">
      <label>Utilisateurs au départ<input type="number" data-plc="startUsers" min="1" max="${PL_MAX_USERS}" value="${c.startUsers || 1}"></label>
      <label>Utilisateurs max<input type="number" data-plc="users" min="1" max="${PL_MAX_USERS}" value="${c.users}" title="Nombre maximal d’utilisateurs virtuels atteint après la montée en charge (${PL_MAX_USERS} au plus)"></label>
      <label>Montée en charge (s)<input type="number" data-plc="rampUp" min="0" max="600" value="${c.rampUp}"></label>
      <label>Arrêt<select data-plc="mode"><option value="iter" ${c.mode === 'iter' ? 'selected' : ''}>après N itérations</option><option value="duration" ${c.mode === 'duration' ? 'selected' : ''}>après une durée</option></select></label>
      <label>Itérations par utilisateur<input type="number" data-plc="iterations" min="1" max="200" value="${c.iterations}"></label>
      <label>Durée (s)<input type="number" data-plc="duration" min="5" max="900" value="${c.duration}"></label>
      <label>Vitesse<select data-plc="speed">${Object.entries(PL_SPEEDS).map(([k, [l, t, v]]) => `<option value="${k}" ${c.speed === k ? 'selected' : ''}>${l}${t != null ? ' — ' + (t ? (t / 1000).toLocaleString((self.qaLoc ? self.qaLoc() : 'fr-FR')) + ' s ± ' + (v / 1000).toLocaleString((self.qaLoc ? self.qaLoc() : 'fr-FR')) + ' s' : 'aucune pause') : ''}</option>`).join('')}</select></label>
      <label>Débit max (requêtes / s)<input type="number" data-plc="rps" min="0" max="500" step="0.5" value="${c.rps || 0}" title="0 = sans limite. Plafonne le nombre total de requêtes par seconde, tous utilisateurs confondus"></label>
      <label>Temps de réflexion (ms) ± variation<span style="display:flex;gap:4px"><input type="number" data-plc="think" min="0" max="60000" value="${c.think}"><input type="number" data-plc="thinkVar" min="0" max="60000" value="${c.thinkVar}"></span></label>
    </div>
    <div class="pl-grid">
      <label>Codes HTTP acceptés<input data-plc="codes" value="${esc(c.codes)}" placeholder="200-399"></label>
      <label>Temps de réponse max (ms)<input type="number" data-plc="maxMs" min="0" value="${c.maxMs}"></label>
      <label>Texte attendu dans la réponse<input data-plc="text" value="${esc(c.text)}" placeholder="(facultatif)"></label>
    </div>
    <div class="acts"><button class="primary" data-pla="run">▶ Lancer la charge</button><button data-pla="stop" disabled>⏹ Arrêter</button><button data-pla="jmx" title="Plan JMeter équivalent, à ouvrir dans JMeter">⬇ Plan JMeter (.jmx)</button></div>
    <div class="meta" data-pl-st></div><div data-pl-out></div>`;
  const anchor = card.querySelector('[data-perf-status]'); if (anchor) anchor.before(box); else card.appendChild(box);
  const q = (k) => box.querySelector(`[data-plc=${k}]`);
  const read = () => { const n = (k, lo, hi) => Math.max(lo, Math.min(hi, parseInt(q(k).value, 10) || 0)); const users = n('users', 1, PL_MAX_USERS); return { startUsers: Math.min(users, n('startUsers', 1, PL_MAX_USERS)), users, speed: q('speed').value, rps: Math.max(0, Math.min(500, parseFloat(q('rps').value) || 0)), rampUp: n('rampUp', 0, 600), mode: q('mode').value, iterations: n('iterations', 1, 200), duration: n('duration', 5, 900), think: n('think', 0, 60000), thinkVar: n('thinkVar', 0, 60000), codes: q('codes').value.trim() || '200-399', maxMs: n('maxMs', 0, 600000), text: q('text').value, urls: q('urls').value }; };
  const applySpeed = () => { const sp = PL_SPEEDS[q('speed').value]; const perso = !sp || sp[1] == null; q('think').disabled = q('thinkVar').disabled = !perso; if (!perso) { q('think').value = sp[1]; q('thinkVar').value = sp[2]; } };
  applySpeed();
  box.addEventListener('change', (ev) => { if (ev.target === q('speed')) applySpeed(); if (ev.target === q('users') && +q('startUsers').value > +q('users').value) q('startUsers').value = q('users').value; chrome.storage.local.set({ perfLoadCfg: read() }).catch(() => {}); });
  const st = (t) => { box.querySelector('[data-pl-st]').textContent = t; };
  let ctl = null, last = null;
  box.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-pla]'); if (!b) return;
    const k = b.dataset.pla, cfg = read();
    const urls = cfg.urls.split(/\n+/).map(x => x.trim()).filter(x => /^https?:\/\//i.test(x));
    if (k === 'stop') { if (ctl) { ctl.stop = true; ctl.abortCtl.forEach(a => a.abort()); st('⏹ Arrêt demandé : fin des requêtes en cours…'); } return; }
    if (!urls.length) { st('⚠ Indique au moins une adresse http(s).'); return; }
    if (k === 'jmx') { download(plJmx(cfg, urls), 'qa-agent-charge.jmx', 'application/xml'); st('✔ Plan JMeter exporté (utilisateurs réglables : jmeter -Jusers=…).'); return; }
    if (k === 'csv' && last) { download(plJtl(last.samples), 'qa-agent-charge.jtl.csv', 'text/csv'); return; }
    if (k === 'html' && last) { download(last.html, 'qa-agent-charge.html', 'text/html'); return; }
    if (k !== 'run') return;
    { const why = await plForbidden(urls); if (why) { st('🚫 ' + why); return; } }
    for (const u of urls) { if (typeof isAllowedUrl === 'function' && !(await isAllowedUrl(u))) { st(`⚠ ${u} n’est pas dans les domaines autorisés (Options → Domaines autorisés) : charge refusée.`); return; } }
    const est = cfg.mode === 'iter' ? Math.min(PL_MAX_REQ, cfg.users * cfg.iterations * urls.length) : `jusqu’à ${PL_MAX_REQ}`;
    const spl = (PL_SPEEDS[cfg.speed] || PL_SPEEDS.perso)[0];
    const ok = typeof panelConfirm === 'function' ? await panelConfirm(`🏋 Lancer la charge ?\n${cfg.startUsers < cfg.users ? cfg.startUsers + ' → ' : ''}${cfg.users} utilisateur(s) virtuel(s), montée en ${cfg.rampUp} s, vitesse ${spl}${cfg.rps ? ', ' + cfg.rps + ' requête(s)/s au plus' : ''}, ${cfg.mode === 'iter' ? cfg.iterations + ' itération(s)' : cfg.duration + ' s'} sur ${urls.length} adresse(s) : ${est} requête(s) GET.${cfg.users > PL_WARN_USERS ? `\n⚠ Plus de ${PL_WARN_USERS} utilisateurs depuis ton navigateur : il limite les connexions simultanées par site, la charge réelle peut être plus faible.` : ''}${cfg.users > 1000 ? `\n💡 Au-delà de 1 000 utilisateurs, ton poste devient le goulot : pour mesurer vraiment ${cfg.users.toLocaleString((self.qaLoc ? self.qaLoc() : 'fr-FR'))} utilisateurs, exporte le plan .jmx et lance-le dans JMeter sur un injecteur dédié (jmeter -n -t qa-agent-charge.jmx -Jusers=${cfg.users}).` : ''}\nÀ réserver à un environnement de recette.`, { ok: 'Lancer', cancel: 'Annuler' }) : true;
    if (!ok) return;
    ctl = { stop: false, abortCtl: new Set() };
    b.disabled = true; box.querySelector('[data-pla=stop]').disabled = false;
    const out = box.querySelector('[data-pl-out]'); out.innerHTML = '';
    let lastDraw = 0;
    const res = await plRun(cfg, urls, (samples) => { if (Date.now() - lastDraw < 500) return; lastDraw = Date.now(); const er = samples.filter(s => !s.success).length; st(`⏳ ${samples.length} requête(s) · ${ctl.activeRef ? ctl.activeRef() : '?'} utilisateur(s) actif(s) · ${er} erreur(s)`); }, ctl);
    b.disabled = false; box.querySelector('[data-pla=stop]').disabled = true;
    const agg = plAggregate(res.samples), tot = agg.find(r => r.total) || {};
    const errs = res.samples.filter(s => !s.success);
    const errH = errs.length ? `<details><summary class="meta" style="cursor:pointer">❌ ${errs.length} erreur(s) — détail</summary>${[...new Map(errs.map(s => [s.label + '|' + s.fail, s])).values()].slice(0, 30).map(s => `<div class="meta"><code>${esc(s.label)}</code> · ${esc(s.fail)} (${errs.filter(x => x.label === s.label && x.fail === s.fail).length}×)</div>`).join('')}</details>` : '';
    const verdict = !res.samples.length ? '⚠ Aucune requête jouée' : tot.err ? `❌ ${tot.err} % d’erreurs` : (cfg.maxMs && tot.p95 > cfg.maxMs ? `⚠ 95 % des réponses en ${tot.p95} ms (> ${cfg.maxMs} ms)` : `✅ Aucune erreur · 95 % des réponses en ${tot.p95} ms`);
    out.innerHTML = `<div style="margin:6px 0"><b>${verdict}</b> <span class="meta">· ${res.samples.length} requête(s) en ${Math.round((res.t1 - res.t0) / 100) / 10} s${ctl.stop ? ' · arrêté avant la fin' : ''}</span></div>${plReportTable(agg)}${plChart(res.samples, cfg.maxMs)}${errH}
      <div class="acts"><button data-pla="csv">⬇ Résultats JTL (CSV JMeter)</button><button data-pla="html">⬇ Rapport HTML</button><button data-pla="jmx">⬇ Plan JMeter (.jmx)</button></div>`;
    last = { samples: res.samples, html: `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Test de charge — QA007</title><style>body{font:13px system-ui;margin:24px;--card:#fff;--bd:#ddd}table{border-collapse:collapse;width:100%}th,td{border-bottom:1px solid #ddd;padding:4px 6px}th{text-align:left}.meta{color:#666;font-size:12px}</style></head><body><h1>🏋 Test de charge</h1><p>${esc(new Date(res.t0).toLocaleString((self.qaLoc ? self.qaLoc() : 'fr-FR')))} · ${cfg.startUsers < cfg.users ? cfg.startUsers + ' → ' : ''}${cfg.users} utilisateur(s) max, montée ${cfg.rampUp} s, vitesse ${esc((PL_SPEEDS[cfg.speed] || PL_SPEEDS.perso)[0])}${cfg.rps ? ', ≤ ' + cfg.rps + ' req/s' : ''}, ${cfg.mode === 'iter' ? cfg.iterations + ' itération(s)' : cfg.duration + ' s'}, réflexion ${cfg.think} ± ${cfg.thinkVar} ms · assertions : codes ${esc(cfg.codes)}${cfg.maxMs ? ', ≤ ' + cfg.maxMs + ' ms' : ''}${cfg.text ? ', texte « ' + esc(cfg.text) + ' »' : ''}</p><p><b>${verdict}</b></p>${plReportTable(agg)}${plChart(res.samples, cfg.maxMs)}${errH.replace('<details>', '<details open>')}<p class="meta">Généré par QA007 (lecture GET uniquement).</p></body></html>` };
    st(`✔ Charge terminée : ${res.samples.length} requête(s).`);
  });
}
