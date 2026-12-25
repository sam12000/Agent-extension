// 📊 Tableau récapitulatif des résultats d'exécution de l’Explorateur : regroupé par type d'agent et par critère,
// avec, pour chaque ligne : ↻ Rejouer · ✔ Valider · ☑ Confirmer · 🐞 Déclarer le bug (défaut créé dans QA-ALM, Jira reste en lecture seule).
// Valider = « ce résultat est correct tel quel » ; Confirmer = « l'échec est réel, ce n'est pas un faux positif » ; Déclarer n'est possible qu'après confirmation.

const RECAP_TYPES = { qa: '🤖 Agent de test (QA)', scenario: '🎞 Scénarios rejoués', a11y: '♿ Accessibilité', legal: '⚖️ Juridique', cyber: '🛡 Cyber', perf: '⚡ Performance' };

/** Lignes du récapitulatif : une par critère / attendu / constat. */
function recapRows(res) {
  const out = [];
  const crit = (st) => st.critere || st.title;
  res.forEach(r => {
    const st = r.step, bl = (st.blocs || []).join(' ; '), base = { type: st.type, step: st, bloc: bl, agent: st.agent || '' };
    if (r.runs && r.runs.length) {
      r.runs.forEach(u => {
        const bad = (u.steps || []).filter(s => s.status === 'fail');
        out.push({ ...base, crit: crit(st) + (r.runs.length > 1 ? ' — ' + String(u.plan && u.plan.title || u.caseId).replace(/^TC-[^—]+—\s*/, '') : ''), attendu: (u.steps || []).map(s => s.expected).filter(Boolean).slice(0, 4).join(' ; '), obtenu: bad.length ? bad.map(s => (s.action || '') + ' → ' + (s.reason || 'échec')).join(' ; ') : 'conforme', verdict: u.verdict === 'PASS' ? 'PASS' : 'FAIL', gravite: 'Majeure', url: u.startUrl || '', etapes: (u.steps || []).map((s, i) => `${i + 1}. ${s.action}`).join('\n') });
      });
    } else if (r.audits) {
      r.audits.forEach(x => {
        if (r.perRule) {   // module accessibilité : une ligne par règle (critère WCAG) enfreinte, groupée par impact
          const IMP = { critical: '1 · 🔴 Critique', serious: '2 · 🟠 Grave', moderate: '3 · 🟡 Modéré', minor: '4 · ⚪ Mineur' };
          x.a.violations.forEach(v => out.push({ ...base, group: IMP[v.impact] || '5 · Autre', bloc: x.bloc || '', crit: `${v.id} — ${typeof axeFr === 'function' ? axeFr(v) : v.help}` + ((v.tags || []).filter(t => /^wcag\d{3,}$/.test(t)).length ? ' (WCAG ' + v.tags.filter(t => /^wcag\d{3,}$/.test(t)).map(t => t.slice(4).split('').join('.').replace(/^(\d\.\d)\.(\d)\.(\d)$/, '$1.$2$3')).join(', ') + ')' : ''), attendu: 'aucun élément en violation de cette règle', obtenu: `${(v.nodes || []).length} élément(s) : ` + (v.nodes || []).slice(0, 3).map(nd => nd.sel).join(' ; '), verdict: 'FAIL', gravite: v.impact === 'critical' ? 'Bloquante' : v.impact === 'serious' ? 'Majeure' : v.impact === 'minor' ? 'Mineure' : 'Majeure', url: x.a.url || '', etapes: 'Ouvrir la page' + (x.bloc ? ', cibler le bloc ' + x.bloc : '') + ', lancer un audit axe-core, repérer la règle ' + v.id + ' : ' + (v.nodes || []).slice(0, 3).map(nd => nd.sel).join(' ; ') }));
          if (!x.a.violations.length) out.push({ ...base, bloc: x.bloc || '', crit: crit(st), attendu: 'aucune violation', obtenu: 'aucune violation détectée', verdict: 'PASS', gravite: 'Majeure', url: x.a.url || '', etapes: '' });
        } else {
        const blk = x.a.violations.filter(v => a11yIsBlocking(v.impact, x.a.impactMin));
        out.push({ ...base, bloc: x.bloc || '', crit: crit(st) + ' — violations bloquantes', attendu: 'aucune violation d’impact ' + (x.a.impactMin || 'serious') + ' ou plus', obtenu: blk.length ? blk.map(v => v.id + ' (' + v.impact + ')').slice(0, 6).join(', ') : 'aucune', verdict: blk.length ? 'FAIL' : 'PASS', gravite: blk.some(v => v.impact === 'critical') ? 'Bloquante' : 'Majeure', url: x.a.url || '', etapes: 'Ouvrir la page' + (x.bloc ? ', cibler le bloc ' + x.bloc : '') + ' et lancer un audit axe-core.' });
        (x.checks || []).forEach(c => out.push({ ...base, bloc: x.bloc || '', crit: crit(st) + ' — ' + (c.titre || 'attendu'), attendu: c.attendu, obtenu: c.r.verdict + ((c.r.constats || []).length ? ' : ' + c.r.constats.slice(0, 3).map(k => (k.element || '') + ' ' + (k.probleme || '')).join(' ; ') : ''), verdict: c.r.verdict === 'conforme' ? 'PASS' : c.r.verdict === 'non conforme' ? 'FAIL' : 'none', gravite: 'Majeure', url: x.a.url || '', etapes: 'Lire le code du bloc ' + (x.bloc || 'de la page') + ' et vérifier l’attendu.' }));
        }
      });
      (r.miss || []).forEach(b => out.push({ ...base, bloc: b, crit: crit(st), attendu: 'bloc présent sur la page', obtenu: 'bloc introuvable, non audité', verdict: 'none', gravite: 'Mineure', url: '', etapes: '' }));
    } else if (r.legal) {
      const f = r.legal.findings || [];
      if (!f.length) out.push({ ...base, crit: crit(st), attendu: 'aucun manquement juridique', obtenu: 'aucun constat', verdict: 'PASS', gravite: 'Majeure', url: r.legal.url || '', etapes: '' });
      f.forEach(x => out.push({ ...base, crit: x.regle || crit(st), attendu: x.recommandation || 'conforme à la règle', obtenu: x.constat || '', verdict: 'FAIL', gravite: x.gravite || 'Majeure', url: r.legal.url || '', etapes: 'Ouvrir ' + (r.legal.url || 'la page') + ' et contrôler la règle « ' + (x.regle || '') + ' ».' }));
    } else if (r.cyber) {
      const ko = r.cyber.rows.filter(x => x.statut === 'ko' && cyberGravRank(x.grav) <= cyberGravRank(r.cyber.cfg.minGravite));
      if (!ko.length) out.push({ ...base, crit: crit(st), attendu: 'aucune faille au-dessus du seuil', obtenu: 'aucune faille', verdict: 'PASS', gravite: 'Majeure', url: r.cyber.url || '', etapes: '' });
      ko.forEach(x => out.push({ ...base, crit: x.label, attendu: x.reco || '', obtenu: x.constat || '', verdict: 'FAIL', gravite: x.grav === 'Critique' ? 'Bloquante' : x.grav, url: r.cyber.url || '', etapes: 'Ouvrir ' + (r.cyber.url || 'la page') + ' et observer les en-têtes HTTP / le document.' }));
    } else if (r.perf) {
      Object.keys(r.perf.vals).filter(k => r.perf.rates[k] !== 'na').forEach(k => out.push({ ...base, crit: (typeof PERF_LABEL !== 'undefined' && PERF_LABEL[k]) || k, attendu: 'niveau « bon » ou « moyen »', obtenu: perfFmt(k, r.perf.vals[k]) + ' (' + r.perf.rates[k] + ')', verdict: r.perf.rates[k] === 'poor' ? 'FAIL' : 'PASS', gravite: 'Majeure', url: r.perf.m.url || '', etapes: 'Mesurer la page (LCP, FCP, TTFB, CLS, INP, TBT, poids, requêtes).' }));
    } else out.push({ ...base, crit: crit(st), attendu: '', obtenu: r.detail || '', verdict: r.verdict || 'none', gravite: 'Majeure', url: '', etapes: '' });
  });
  return out;
}

/** Carte récapitulative interactive. ctx = { source, say, post, rerun(step) }. */
function recapCard(res, ctx) {
  const rows = recapRows(res); if (!rows.length) return null;
  rows.forEach((r, i) => { r.i = i; r.state = r.verdict === 'PASS' ? 'ok' : 'todo'; r.defect = ''; });
  const cm = colsManager('recapCols', [['crit', 'Critère'], ['att', 'Attendu'], ['obt', 'Obtenu'], ['stat', 'Statut']], () => redraw());
  const E = esc, ic = { PASS: '✅', FAIL: '❌', none: '⚠' }, nF = rows.filter(r => r.verdict === 'FAIL').length;
  const gk = (r) => r.group || RECAP_TYPES[r.type] || r.type, groups = [...new Set(rows.map(gk))].sort();
  const flt = {};
  const lblOf = (r) => r.defect ? 'déclaré ' + r.defect : r.state === 'ok' ? 'validé' : r.state === 'conf' ? 'confirmé' : r.state === 'rej' ? 'rejoué' : 'à traiter';
  const CATK = ['crit', 'stat'];
  const cellText = (r, k) => ({ crit: r.crit, att: r.attendu, obt: r.obtenu + ' ' + (r.note || ''), stat: lblOf(r) }[k] ?? ((r.extra && r.extra[k]) || ''));
  const passes = (r) => rowsPass(flt, (k) => cellText(r, k), CATK);
  const fopts = () => Object.fromEntries(CATK.map(k => [k, rowsDistinct(rows.filter(r => !r.deleted), (r) => cellText(r, k))]));
  const theadHtml = () => `<tr>${cm.head().map(h => `<th>${E(h)}</th>`).join('')}<th>Actions</th></tr>` + rowsFilterTr(cm.vis(), flt, 0, 1, fopts());
  const body = () => groups.map(t => {
    const rs = rows.filter(r => gk(r) === t && !r.deleted && passes(r)), f = rs.filter(r => r.verdict === 'FAIL').length;
    if (!rs.length) return '';
    return `<tr><th colspan="${cm.vis().length + 1}" style="text-align:left;background:#eef2ff;border:1px solid #ccc">${E(t.replace(/^\d · /, ''))} <span class="meta">· ${rs.length} critère(s), ${f} échec(s)</span></th></tr>` + rs.map(r => {
      const lbl = r.defect ? '🐞 ' + E(r.defect) : r.state === 'ok' ? (r.verdict === 'PASS' ? '✔ validé' : '✔ validé') : r.state === 'conf' ? '☑ confirmé' : r.state === 'rej' ? '↻ rejoué (voir en bas)' : 'à traiter';
      if (r.deleted) return '';
      const C = {
        crit: `<b>${E(r.crit)}</b>${r.bloc ? `<div class="meta">🎯 lié au lancement du bloc <code>${E(r.bloc)}</code></div>` : ''}${r.agent ? `<div class="meta">agent : ${E(r.agent)}</div>` : ''}`,
        att: `${E(String(r.attendu).slice(0, 200))}`,
        obt: `${ic[r.verdict] || '⚠'} ${E(String(r.obtenu).slice(0, 260))}`,
        stat: `${lbl}`,
        act: `<button data-rc="rej" title="Rejouer l’étape">↻</button> <button data-rc="edit" title="Corriger ce constat, ajouter une note">✏</button> <button data-rc="del" title="Retirer cette ligne du rapport">🗑</button> <button data-rc="val" title="Valider : le résultat est correct" ${r.state === 'ok' ? 'disabled' : ''}>✔</button> ${r.verdict === 'FAIL' ? `<button data-rc="ahtml" title="Anomalie en HTML : fiche autonome à joindre au ticket">📄</button> <button data-rc="conf" title="Confirmer : l’échec est réel" ${r.state === 'conf' || r.defect ? 'disabled' : ''}>☑</button> <button data-rc="bug" title="Déclarer le bug dans QA-ALM (après confirmation)" ${r.state !== 'conf' || r.defect ? 'disabled' : ''}>🐞</button>${r.defect ? ` <button data-rc="html" title="Version web (HTML) du bug : fiche individuelle">🌐</button> <button data-rc="brep" title="✏ Modifier le rapport du bug (champs, note, tableau global, versions)">✏📄</button>` : ''}` : ''}`,
      };
      C.crit += rowsEditBadge(r);
      const TD = 'border:1px solid #ccc;padding:2px 4px';
      return `<tr data-ri="${r.i}">${cm.vis().map(c => `<td style="${TD}">${c.custom ? `<textarea data-ax="${E(c.k)}" rows="1" style="width:100%;min-width:90px">${E(r.extra && r.extra[c.k] || '')}</textarea>` : C[c.k]}</td>`).join('')}<td style="${TD};white-space:nowrap">${C.act}</td></tr>`
        + (r.editing ? rowsEditTr(r, cm.vis().length + 1, [{ k: 'crit', label: 'Critère', rows: 1 }, { k: 'attendu', label: 'Attendu' }, { k: 'obtenu', label: 'Obtenu' }], true) : '');
    }).join('');
  }).join('');
  const el = ctx.post(`<b>📊 Récapitulatif par type et par critère</b><div class="meta">${rows.length} critère(s) · ${nF} échec(s). ↻ rejouer · ✔ valider · ☑ confirmer l’échec · 🐞 déclarer le bug (QA-ALM ; Jira reste en lecture seule).</div><table data-rtab style="border-collapse:collapse;font-size:12px;width:100%">${theadHtml()}${body()}</table><div class="acts"><button data-rc="valall">✔ Valider tous les résultats conformes</button><button data-rc="bugall">🐞 Déclarer tous les échecs confirmés</button><button data-rc="htmlall">🌐 Tous les bugs déclarés en HTML</button><button data-rc="cols">⚙ Colonnes</button><button data-rc="fclear">✖ Effacer les filtres</button><button data-rc="restore">↺ Restaurer les lignes supprimées</button></div><div data-rcols style="display:none;border:1px solid var(--bd);border-radius:6px;padding:6px;margin-top:4px"></div><div class="meta" data-rst></div>`);
  if (!el || !el.querySelector) return el;
  const tb = () => el.querySelector('[data-rtab]'), st = (t) => { el.querySelector('[data-rst]').textContent = t; };
  const redraw = () => { const t = tb(); t.innerHTML = theadHtml() + body(); };
  cm.load();
  const declare = async (r) => {
    const a = { type: (RECAP_TYPES[r.type] || r.type).replace(/^\S+\s/, ''), titre: `[${(RECAP_TYPES[r.type] || r.type).replace(/^\S+\s/, '')}] ${r.crit}`.slice(0, 160), gravite: r.gravite, url: r.url,
      anomaly: `Critère : ${r.crit}\nAttendu : ${r.attendu}\nObtenu : ${r.obtenu}${r.note ? `\nNote de la testeuse : ${r.note}` : ''}${r.bloc ? `\nRésultat lié au lancement du bloc : ${r.bloc}` : ''}\nSource : ${ctx.source && ctx.source.src || 'l’Explorateur'}\n\nÉchec confirmé par la testeuse depuis le récapitulatif de l’Explorateur.`,
      etapes: r.etapes || '', attendu: r.attendu, obtenu: r.obtenu };
    if (typeof bugWithGlobal === 'function') bugWithGlobal(a, 'Récapitulatif des résultats d’exécution (' + (ctx.source && ctx.source.src || 'l’Explorateur') + ')', tb().outerHTML, '');
    const d = await createDefectFromAnomaly(a, ''); r.defect = d.id; return d.id;
  };
  el.addEventListener('input', (ev) => { const t = ev.target; if (t.matches && t.matches('[data-af]')) { flt[t.dataset.af] = t.value; const t2 = tb(); [...t2.querySelectorAll('tr')].slice(2).forEach(x => x.remove()); t2.insertAdjacentHTML('beforeend', body()); const n = rows.filter(r => !r.deleted).length, m = rows.filter(r => !r.deleted && passes(r)).length; st(m === n ? '' : `🔎 ${m} / ${n} ligne(s) affichée(s)`); } });
  el.addEventListener('change', async (ev) => {
    const t = ev.target;
    if (t.matches && t.matches('textarea[data-ax]')) { const r = rows[+t.closest('tr').dataset.ri]; r.extra = r.extra || {}; r.extra[t.dataset.ax] = t.value; t.defaultValue = t.value; t.textContent = t.value; }
    else if (t.matches && t.matches('[data-co=name],[data-co=show]')) { const x = await cm.handle(t, el, rows); if (x === true) redraw(); else if (x === 'min') st('⚠ Garde au moins une colonne.'); }
  });
  el.addEventListener('click', async (ev) => {
    const ob = ev.target.closest && ev.target.closest('[data-co],[data-ed]');
    if (ob && ob.dataset.ed) { const tr = ob.closest('tr'), prev = tr.previousElementSibling, r = rows[+prev.dataset.ri]; if (ob.dataset.ed === 'ok') rowsEditRead(tr, r, true); r.editing = false; redraw(); return; }
    if (ob && ob.dataset.co && ob.dataset.co !== 'show' && ob.dataset.co !== 'name' && ob.dataset.co !== 'new') { const x = await cm.handle(ob, el, rows); if (x === 'empty') st('⚠ Donne un nom à la colonne.'); else if (x) { el.querySelector('[data-rcols]').innerHTML = cm.panel(); redraw(); } return; }
    const b = ev.target.closest && ev.target.closest('[data-rc]'); if (!b) return; const k = b.dataset.rc, tr = b.closest('tr'), r = tr && tr.dataset.ri != null ? rows[+tr.dataset.ri] : null;
    try {
      if (k === 'val' && r) { r.state = 'ok'; redraw(); }
      else if (k === 'conf' && r) { r.state = 'conf'; redraw(); }
      else if (k === 'bug' && r) { b.disabled = true; const id = await declare(r); redraw(); st(`🐞 Défaut ${id} créé dans QA-ALM. 🌐 = version web (HTML).`); }
      else if (k === 'cols') { const p = el.querySelector('[data-rcols]'); p.style.display = p.style.display === 'none' ? 'block' : 'none'; if (p.style.display === 'block') p.innerHTML = cm.panel(); }
      else if (k === 'fclear') { Object.keys(flt).forEach(x => delete flt[x]); redraw(); st(''); }
      else if (k === 'edit' && r) { r.editing = !r.editing; redraw(); }
      else if (k === 'del' && r) { r.deleted = true; redraw(); st('🗑 Ligne retirée du rapport (↺ pour la restaurer).'); }
      else if (k === 'restore') { rows.forEach(x => { x.deleted = false; }); redraw(); st('↺ Lignes restaurées.'); }
      else if (k === 'ahtml' && r) { if (typeof anomalyHtmlDownload !== 'function') { st('⚠ Module anomalie HTML indisponible.'); return; } anomalyHtmlDownload({ id: r.defect || '', titre: `${r.crit} — non conforme`, module: r.agent || '', type: 'Non conformité', gravite: r.gravite || 'Majeure (à qualifier)', attendu: r.attendu, obtenu: r.obtenu, url: r.url || '', etape: r.step && r.step.id || '', preuves: r.bloc ? ['Bloc ciblé : ' + r.bloc] : [], screenshot: r.screenshot || (r.step && r.step.screenshot) || null }, { title: 'Récapitulatif par critère' }); st('✔ Fiche d’anomalie HTML téléchargée.'); }
      else if (k === 'html' && r) { await downloadDefectsHtml([r.defect], 'bug-' + r.defect); }
      else if (k === 'brep' && r) { await bugReportEditor(r.defect, el.querySelector('[data-rst]') || el.querySelector('table') || el.firstElementChild); }
      else if (k === 'htmlall') { const ids = rows.map(x => x.defect).filter(Boolean); if (!ids.length) { st('⚠ Aucun bug déclaré pour l’instant (☑ puis 🐞).'); return; } await downloadDefectsHtml(ids); }
      else if (k === 'rej' && r) { b.disabled = true; r.state = 'rej'; redraw(); st('↻ Étape relancée : le nouveau résultat s’affiche en bas.'); await ctx.rerun(r.step); }
      else if (k === 'valall') { rows.filter(x => x.verdict === 'PASS').forEach(x => { x.state = 'ok'; }); redraw(); st('✔ Résultats conformes validés.'); }
      else if (k === 'bugall') { const todo = rows.filter(x => x.verdict === 'FAIL' && x.state === 'conf' && !x.defect && !x.deleted); if (!todo.length) { st('⚠ Aucun échec confirmé (☑) à déclarer.'); return; } const ids = []; for (const x of todo) ids.push(await declare(x)); redraw(); st(`🐞 ${ids.length} défaut(s) créé(s) dans QA-ALM : ${ids.join(', ')}.`); }
    } catch (e) { st('❌ ' + e.message); }
  });
  el.__recap = rows;
  return el;
}

// ---- Branchements sur les modules (hors Explorateur) : le récapitulatif s'affiche en bas du résultat du module exécuté ----
const recapPost = (h) => add('bot', h, true);
/** Accessibilité : une ligne par règle enfreinte (critère), groupée par impact. Rejouer = relance l'audit (même bloc) et réaffiche carte + récapitulatif. */
function recapA11yAttach(audit, tab, focus) {
  return a11yRecapCard(audit, tab, focus, recapPost);
}
function recapCyberAttach(rows, cfg, ctx) {
  return recapCard([{ step: { id: 'C', title: 'Analyse cyber', type: 'cyber', blocs: [] }, cyber: { rows, cfg, url: ctx.url || '' }, verdict: 'none', detail: '' }], { source: { src: 'module cyber' }, post: recapPost, rerun: async () => {
    if (ctx.multi) throw new Error('relance l’exploration depuis la carte Cyber'); const t = await getTab(); const r = await cyberAnalyzeTab(t.id, cfg.norms); cyberResultCard(`🛡 Analyse cyber — ${esc(r.title || r.url)}`, r.results, cfg, { url: r.url }); } });
}
function recapLegalAttach(res, tab, cfg) {
  return recapCard([{ step: { id: 'J', title: 'Audit juridique', type: 'legal', blocs: [] }, legal: res, verdict: 'none', detail: '' }], { source: { src: 'module juridique' }, post: recapPost, rerun: async () => {
    const r = await runLegalAudit(tab.id, cfg); add('bot legal', legalResultHtml(r), true); recapLegalAttach(r, tab, cfg); } });
}
/** Performance : une ligne par mesure ; rejouer = nouvelle mesure de la page. */
function recapPerfAttach(m, cfg) {
  const vals = perfValues(m), keys = ['lcp', 'fcp', 'ttfb', 'cls', 'inp', 'tbt', 'kb', 'req'];
  return recapCard([{ step: { id: 'P', title: 'Mesure de performance', type: 'perf', blocs: [] }, perf: { m, vals, rates: Object.fromEntries(keys.map(k => [k, perfRate(k, vals[k], cfg.thresh)])) }, verdict: 'none', detail: '' }], { source: { src: 'module performance' }, post: recapPost, rerun: async () => { await perfMeasureNow(false); } });
}
