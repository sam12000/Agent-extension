// ♿ Tableau d'exécution de l'accessibilité : une ligne par élément en défaut, avec
// Critère / norme testé · Résultat attendu · Constat · Localisation · ↻ Rejouer · ☑ Confirmation · ✔ Validation · 🐞 Déclaration de bug.
// Enchaînement : constat → confirmation (réel ou faux positif) → validation → déclaration (QA-ALM ; Jira reste en lecture seule).

function a11yNormOf(v) {
  const wc = (typeof a11yWcagOf === 'function' ? a11yWcagOf(v.tags) : '').split(', ').filter(Boolean);
  const rg = typeof RGAA_AXE_MAP !== 'undefined' && RGAA_AXE_MAP[v.id] ? RGAA_AXE_MAP[v.id] : [];
  const lvl = (v.tags || []).includes('wcag2aaa') ? 'AAA' : (v.tags || []).some(t => /^wcag2aa$|^wcag21aa$|^wcag22aa$/.test(t)) ? 'AA' : (v.tags || []).some(t => /^wcag2a$|^wcag21a$/.test(t)) ? 'A' : '';
  return { wcag: wc, rgaa: rg, level: lvl, label: (wc.length ? 'WCAG ' + wc.join(', ') + (lvl ? ' (niveau ' + lvl + ')' : '') : 'Bonne pratique') + (rg.length ? ' · RGAA ' + rg.slice(0, 4).join(', ') : '') + ' · règle ' + v.id };
}

/** Lignes : un élément par ligne (violations) ; les points « à vérifier » sont listés à part, jamais comptés comme échec. */
function a11yRecapRows(audit) {
  const items = a11yItems(audit), rows = [];
  items.forEach(it => {
    const v = audit.violations[it.vi], nd = (v.nodes || [])[it.ni] || {}, nm = a11yNormOf(v), ex = typeof a11yExplain === 'function' ? a11yExplain(v) : { corriger: '' };
    rows.push({ n: it.n, vi: it.vi, rule: v.id, impact: v.impact, norm: nm, attendu: (typeof axeFr === 'function' ? axeFr(v) : v.help) || v.id, corriger: ex.corriger || '',
      constat: (it.summary || '').replace(/\s+/g, ' ').trim() || 'Élément en défaut', html: it.html || '', sel: it.sel || '', rect: it.rect || null, item: it,
      conf: '', val: false, defect: '', replay: '' });
  });
  return rows;
}

function a11yRecapCard(audit, tab, focus, post) {
  const rows = a11yRecapRows(audit); if (!rows.length) return null;
  const E = esc, IMP = { critical: '🔴 critique', serious: '🟠 grave', moderate: '🟡 modéré', minor: '⚪ mineur' };
  const cell = 'border:1px solid #ccc;padding:3px 5px;vertical-align:top';
  // ⚙ Colonnes du tableau : afficher / masquer, renommer, ajouter une colonne libre (ex. « Avis PO »), supprimer ; mémorisé et repris par l'export CSV et le HTML des bugs
  const BASE = [['crit', 'Critère / norme testé'], ['att', 'Résultat attendu'], ['con', 'Constat'], ['loc', 'Localisation (lien)'], ['pre', 'Preuve'], ['rej', 'Rejouer'], ['conf', 'Confirmation'], ['val', 'Validation'], ['bug', 'Déclaration de bug']];
  let colCfg = { hidden: [], names: {}, custom: [] };
  const colsAll = () => [...BASE.map(([k, t]) => ({ k, t: colCfg.names[k] || t })), ...colCfg.custom.map(c => ({ k: c.k, t: c.t, custom: true }))];
  const colsVis = () => colsAll().filter(c => !colCfg.hidden.includes(c.k) && (c.k !== 'pre' || (audit.proofs && Object.keys(audit.proofs).length)));
  const colSave = async () => { try { await chrome.storage.local.set({ a11yRecapCols: colCfg }); } catch (_) { /* non mémorisé */ } };
  const head = () => colsVis().map(c => c.t);
  const flt = {};
  const CATK = ['crit', 'rej', 'conf', 'val', 'bug'];
  const rejLbl = (r) => !r.replayState ? 'non rejoué' : r.replayState === 'repro' ? '🔁 reproduit' : r.replayState === 'fixed' ? '✅ corrigé' : '❓ indéterminé';
  const cellText = (r, k) => ({ crit: r.norm.label + ' · ' + (IMP[r.impact] || r.impact), att: r.attendu + ' ' + r.corriger, con: r.constat + ' ' + (r.note || '') + ' ' + r.html, loc: r.sel + (r.rect ? ` x ${r.rect.x} y ${r.rect.y}` : ''), pre: audit.proofs && audit.proofs[r.sel] ? 'preuve jointe' : 'sans preuve', rej: rejLbl(r), conf: r.conf === 'real' ? 'confirmé réel' : r.conf === 'fp' ? 'faux positif' : 'à confirmer', val: r.val ? 'validé' : 'à valider', bug: r.defect ? 'déclaré ' + r.defect : r.conf === 'fp' ? 'sans objet' : 'non déclaré' }[k] ?? ((r.extra && r.extra[k]) || ''));
  const passes = (r) => rowsPass(flt, (k) => cellText(r, k), CATK);
  const fopts = () => Object.fromEntries(CATK.map(k => [k, rowsDistinct(rows.filter(r => !r.deleted), (r) => cellText(r, k))]));
  const theadHtml = () => `<tr><th style="${cell};background:#eef2ff">Ligne</th>${head().map(h => `<th style="${cell};background:#eef2ff;text-align:left">${E(h)}</th>`).join('')}</tr>` + rowsFilterTr(colsVis(), flt, 1, 0, fopts());
  const body = () => rows.map((r, i) => {
    if (r.deleted || !passes(r)) return '';
    const loc = `<code style="font-size:11px;word-break:break-all">${E(r.sel)}</code>${r.rect ? `<div class="meta">x ${r.rect.x} · y ${r.rect.y} · ${r.rect.w}×${r.rect.h} px</div>` : ''}<button data-ar="loc" title="Repérer cet élément dans la page">📍</button><div>${typeof a11yLocLinkHtml === 'function' ? a11yLocLinkHtml(audit.url, r.sel, r.html) : ''}</div>`;
    const conf = r.conf === 'real' ? '☑ réel' : r.conf === 'fp' ? '✖ faux positif' : '<button data-ar="real">☑ Confirmer</button> <button data-ar="fp">✖ Faux positif</button>';
    const val = r.val ? '✔ validé' : `<button data-ar="val" ${r.conf ? '' : 'disabled'} title="${r.conf ? 'Valider cette décision' : 'Confirme d’abord le constat'}">✔ Valider</button>`;
    const bug = r.conf === 'fp' ? '<span class="meta">sans objet</span>' : r.defect ? `🐞 ${E(r.defect)} <button data-ar="html" title="Version web (HTML) du bug">🌐</button> <button data-ar="brep" title="✏ Modifier le rapport du bug (champs, note, tableau global, versions)">✏📄</button>` : `<button data-ar="bug" ${r.conf === 'real' && r.val ? '' : 'disabled'} title="Après confirmation et validation">🐞 Déclarer</button>`;
    const C = {
      crit: `<b>${E(r.norm.label)}</b><div class="meta">${IMP[r.impact] || E(r.impact)}</div>`,
      att: `${E(r.attendu)}${r.corriger ? `<div class="meta">Correction : ${E(String(r.corriger).slice(0, 160))}</div>` : ''}`,
      con: `${E(r.constat.slice(0, 240))}${rowsEditBadge(r)}${r.html ? `<div class="meta"><code>${E(r.html.slice(0, 120))}</code></div>` : ''}`,
      loc: `${loc}`,
      pre: (typeof a11yProofHtml === 'function' && a11yProofHtml(audit, r.sel)) || '<span class="meta">—</span>',
      rej: `<button data-ar="rej" title="Relancer cette règle sur la page${focus ? ' (bloc ' + E(focus) + ')' : ''}">↻</button>${r.replay ? `<div class="meta">${E(r.replay)}</div>` : ''}`,
      conf: `${conf}`,
      val: `${val}`,
      bug: `${bug}`,
    };
    return `<tr data-ri="${i}"><td style="${cell};white-space:nowrap"><button data-ar="edit" title="Corriger ce constat, ajouter une note">✏</button> <button data-ar="del" title="Retirer cette ligne du rapport">🗑</button></td>${colsVis().map(c => `<td style="${cell}">${c.custom ? `<textarea data-ax="${E(c.k)}" rows="1" style="width:100%;min-width:90px">${E(r.extra && r.extra[c.k] || '')}</textarea>` : C[c.k]}</td>`).join('')}</tr>`
      + (r.editing ? rowsEditTr(r, colsVis().length + 1, [{ k: 'attendu', label: 'Résultat attendu' }, { k: 'constat', label: 'Constat' }], false) : '');
  }).join('');
  const nOk = () => rows.filter(r => r.conf === 'real' && r.val).length;
  const iconBtn = 'width:auto;margin:0 0 0 6px;padding:2px 9px;font-size:17px;line-height:1.2;border-radius:8px;background:var(--bg,#f4f4f6);border:1px solid var(--bd,#ccc);cursor:pointer';
  const el = post(`<b>♿ Tableau d’exécution — accessibilité</b> <span data-blkexp style="white-space:nowrap"><button type="button" data-ar="blkrep" aria-label="Exporter le rapport d’exécution${focus ? ' du bloc ' + E(focus) : ''}" title="📄 Rapport d’exécution${focus ? ' du bloc ' + E(focus) : ' (page entière)'} — HTML" style="${iconBtn}">📄</button><button type="button" data-ar="blkbug" aria-label="Exporter le rapport de bugs${focus ? ' du bloc ' + E(focus) : ''}" title="🐞 Rapport de bugs${focus ? ' du bloc ' + E(focus) : ' (page entière)'} — HTML, un par constat non écarté" style="${iconBtn}">🐞</button></span><div class="meta">${rows.length} élément(s) en défaut${focus ? ' · bloc <code>' + E(focus) + '</code> (résultat lié au lancement de ce bloc)' : ''}. Parcours : constat → ☑ confirmation → ✔ validation → 🐞 déclaration (QA-ALM ; Jira reste en lecture seule).</div>
    <div style="overflow-x:auto"><table data-artab style="border-collapse:collapse;font-size:12px;min-width:860px;width:100%">${theadHtml()}${body()}</table></div>
    <div class="acts"><button data-ar="allreal">☑ Tout confirmer</button><button data-ar="allval">✔ Valider les confirmés</button><button data-ar="allbug">🐞 Déclarer les validés</button><button data-ar="htmlall">🌐 Bugs déclarés en HTML</button><button data-ar="csv">⬇ Tableau (CSV)</button><button data-ar="cols">⚙ Colonnes</button><button data-ar="fclear">✖ Effacer les filtres</button><button data-ar="restore">↺ Restaurer les lignes supprimées</button></div><div data-acols style="display:none;border:1px solid var(--bd);border-radius:6px;padding:6px;margin-top:4px"></div><div class="meta" data-ast></div>`);
  if (!el || !el.querySelector) return el;
  const st = (t) => { el.querySelector('[data-ast]').textContent = t; }, tb = () => el.querySelector('[data-artab]');
  const redraw = () => { const t = tb(); t.innerHTML = theadHtml() + body(); };
  const colsPanel = () => {
    const p = el.querySelector('[data-acols]'); if (!p) return;
    p.innerHTML = `<div class="meta"><b>⚙ Colonnes du tableau</b> : afficher, renommer, ajouter une colonne libre (ex. « Avis PO »). Reprises par l’export CSV et le HTML des bugs.</div>${colsAll().map(c => `<div style="display:flex;gap:6px;align-items:center;margin:2px 0" data-ck="${E(c.k)}"><input type="checkbox" data-ar="cshow" style="width:auto" ${colCfg.hidden.includes(c.k) ? '' : 'checked'}><input data-ar="cname" value="${E(c.t)}" style="flex:1">${c.custom ? '<button data-ar="cdel" title="Supprimer cette colonne">🗑</button>' : ''}</div>`).join('')}<div class="acts"><input data-ar="cnew" placeholder="Nouvelle colonne (ex. Avis PO)" style="flex:1"><button data-ar="cadd">➕ Ajouter</button><button data-ar="creset">↺ Par défaut</button></div>`;
  };
  chrome.storage.local.get('a11yRecapCols').then(o => { const sv = o && o.a11yRecapCols; if (sv) { colCfg = { hidden: sv.hidden || [], names: sv.names || {}, custom: sv.custom || [] }; redraw(); } }).catch(() => { /* configuration par défaut */ });
  const declare = async (r) => {
    if (!audit.screenshot) { try { const t = await chrome.tabs.get(tab.id); audit.screenshot = await captureTab(t.windowId); } catch (_) { /* onglet fermé : défaut sans capture */ } }
    let a = a11yAnomalyFrom(audit, audit.violations[r.vi]);
    a.repro = (a.repro || '') + `\nÉlément : ${r.sel}${r.rect ? ` (x ${r.rect.x}, y ${r.rect.y}, ${r.rect.w}×${r.rect.h} px)` : ''}${focus ? `\nRésultat lié au lancement du bloc : ${focus}` : ''}${r.note ? `\nNote de la testeuse : ${r.note}` : ''}${r.edited ? `\nConstat ajusté par la testeuse : ${r.constat}` : ''}\nConstat confirmé et validé par la testeuse (tableau d’exécution).`;
    { const LK = typeof a11yLocHref === 'function' ? a11yLocHref(audit.url, r.sel, r.html) : { href: '' }; if (LK.href) a.repro += `\nLien vers la localisation : ${LK.href}`; if (typeof a11yLinkedCrit === 'function') a.repro += `\nCritères liés : ${a11yLinkedCrit(audit.violations[r.vi]).text}`; if (audit.proofs && audit.proofs[r.sel]) { a.screenshot = audit.proofs[r.sel]; if (audit.proofsBefore && audit.proofsBefore[r.sel]) a.screenshotBefore = audit.proofsBefore[r.sel]; if (typeof a11yProofMetaTxt === 'function' && a11yProofMetaTxt(audit, r.sel)) a.repro += '\n' + a11yProofMetaTxt(audit, r.sel); a.preuves = [...(a.preuves || []), 'Preuve : capture de l’élément ' + r.sel]; } }
    if (typeof bugWithGlobal === 'function') a = bugWithGlobal(a, 'Tableau d’exécution — accessibilité', tb().outerHTML + (typeof a11yGlobalTableHtml === 'function' ? a11yGlobalTableHtml([audit]) : ''), '');
    const d = await createA11yDefect(a); rows.filter(x => x.vi === r.vi && x.conf === 'real' && x.val).forEach(x => { x.defect = d.id; }); return d.id;
  };
  const count = () => { const n = rows.filter(r => !r.deleted).length, m = rows.filter(r => !r.deleted && passes(r)).length; return m === n ? '' : `🔎 ${m} / ${n} ligne(s) affichée(s)`; };
  el.addEventListener('input', (ev) => { const t = ev.target; if (t.matches && t.matches('[data-af]')) { flt[t.dataset.af] = t.value; const tb2 = tb(); [...tb2.querySelectorAll('tr')].slice(2).forEach(x => x.remove()); tb2.insertAdjacentHTML('beforeend', body()); st(count()); } });
  const onEdit = async (ev) => {
    const t = ev.target;
    if (t.matches && t.matches('textarea[data-ax]')) { const tr = t.closest('tr'), r = rows[+tr.dataset.ri]; r.extra = r.extra || {}; r.extra[t.dataset.ax] = t.value; t.defaultValue = t.value; t.textContent = t.value; return; }
    if (t.matches && t.matches('input[data-ar=cname]')) { const ck = t.closest('[data-ck]').dataset.ck, v = t.value.trim().slice(0, 40); if (!v) return; const c = colCfg.custom.find(x => x.k === ck); if (c) c.t = v; else colCfg.names[ck] = v; await colSave(); redraw(); }
  };
  el.addEventListener('change', onEdit);
  el.addEventListener('click', async (ev) => {
    const ob = ev.target.closest && ev.target.closest('[data-ed]');
    if (ob) { const tr = ob.closest('tr'), r = rows[+tr.previousElementSibling.dataset.ri]; if (ob.dataset.ed === 'ok') rowsEditRead(tr, r, false); r.editing = false; redraw(); return; }
    const b = ev.target.closest && ev.target.closest('[data-ar]'); if (!b) return; const k = b.dataset.ar, tr = b.closest('tr'), r = tr && tr.dataset.ri != null ? rows[+tr.dataset.ri] : null;
    try {
      if (k === 'cols') { const p = el.querySelector('[data-acols]'); p.style.display = p.style.display === 'none' ? 'block' : 'none'; if (p.style.display === 'block') colsPanel(); return; }
      if (k === 'cshow' || k === 'cname' || k === 'cdel' || k === 'cadd' || k === 'creset') {
        const ck = b.closest('[data-ck]') && b.closest('[data-ck]').dataset.ck;
        if (k === 'cshow') { colCfg.hidden = colCfg.hidden.filter(x => x !== ck); if (!b.checked) { if (colsVis().length <= 1) { b.checked = true; st('⚠ Garde au moins une colonne.'); return; } colCfg.hidden.push(ck); } }
        else if (k === 'cdel') { colCfg.custom = colCfg.custom.filter(c => c.k !== ck); colCfg.hidden = colCfg.hidden.filter(x => x !== ck); rows.forEach(x => { if (x.extra) delete x.extra[ck]; }); }
        else if (k === 'cadd') { const inp = el.querySelector('[data-ar=cnew]'), t = inp.value.trim(); if (!t) { st('⚠ Donne un nom à la colonne.'); return; } colCfg.custom.push({ k: 'x' + Date.now().toString(36), t: t.slice(0, 40) }); }
        else if (k === 'creset') colCfg = { hidden: [], names: {}, custom: [] };
        if (k !== 'cname') { await colSave(); colsPanel(); redraw(); }
        return;
      }
      if (k === 'blkrep') { download(a11yFullReportHtml(audit, { focus }), 'a11y-rapport-execution-' + (String(focus || 'page').replace(/[^\w-]+/g, '-').slice(0, 40) || 'page') + '.html', 'text/html'); st('📄 Rapport d’exécution' + (focus ? ' du bloc ' + focus : '') + ' exporté.'); return; }
      if (k === 'blkbug') {
        const list = rows.filter(x => !x.deleted && x.conf !== 'fp'); if (!list.length) { st('⚠ Aucun constat à exporter pour ce bloc.'); return; }
        const ctx = { module: 'Accessibilité', title: 'Bugs accessibilité' + (focus ? ' — bloc ' + focus : '') + ' — ' + (audit.url || tab.url || ''), url: audit.url || tab.url || '' };
        const fs = list.map(x => ({ source: '♿ ' + x.norm.label, gravite: ({ critical: 'Critique', serious: 'Majeure', moderate: 'Mineure', minor: 'Info' })[x.impact] || 'Mineure', titre: (x.rule || '') + ' — ' + String(x.constat || '').slice(0, 120), attendu: x.attendu || '', obtenu: x.constat || '', norme: typeof a11yLinkedCrit === 'function' && x.item ? a11yLinkedCrit(x.item).text : x.norm.label, sel: x.sel || '', html: x.html || '', img: (audit.proofs && audit.proofs[x.sel]) || '', imgBefore: (audit.proofsBefore && audit.proofsBefore[x.sel]) || '' }));
        anoDownload(anomaliesFichesHtml(fs.map((f, i) => modAnomalyOf(ctx, f, i)), { title: ctx.title }), 'a11y-bugs-' + (String(focus || 'page').replace(/[^\w-]+/g, '-').slice(0, 40) || 'page') + '.html'); st('🐞 Rapport de bugs' + (focus ? ' du bloc ' + focus : '') + ' exporté (' + list.length + ' constat(s)).'); return;
      }
      if (k === 'fclear') { Object.keys(flt).forEach(x => delete flt[x]); redraw(); st(''); return; }
      if (k === 'edit' && r) { r.editing = !r.editing; redraw(); return; }
      if (k === 'del' && r) { r.deleted = true; redraw(); st('🗑 Ligne retirée du rapport (↺ Restaurer dans les boutons).'); return; }
      if (k === 'restore') { rows.forEach(x => { x.deleted = false; }); redraw(); st('↺ Lignes restaurées.'); return; }
      if (k === 'real' && r) { r.conf = 'real'; redraw(); }
      else if (k === 'fp' && r) { r.conf = 'fp'; r.val = true; redraw(); }
      else if (k === 'val' && r) { r.val = true; redraw(); }
      else if (k === 'loc' && r) { const x = await a11yLocate(tab.id, { action: 'one', items: [{ n: r.item.n, rule: r.item.rule, impact: r.item.impact, help: r.item.help, sel: r.item.sel, html: r.item.html, summary: r.item.summary, kind: r.item.kind, type: r.item.type }] }); st(x.found ? '📍 Élément repéré dans la page (repère numéroté).' : '⚠ Élément introuvable (iframe, shadow DOM ou disparu).'); }
      else if (k === 'bug' && r) { b.disabled = true; const id = await declare(r); redraw(); st(`🐞 ${id} créé dans QA-ALM (🌐 = version web HTML).`); }
      else if (k === 'html' && r) await downloadDefectsHtml([r.defect], 'bug-' + r.defect);
      else if (k === 'brep' && r) await bugReportEditor(r.defect, el.querySelector('[data-ast]') || el.firstElementChild);
      else if (k === 'rej' && r) {
        b.disabled = true; st('↻ Relance de la règle ' + r.rule + '…');
        const d = await a11yReplayRow(tab, r), hh = new Date().toLocaleTimeString((self.qaLoc ? self.qaLoc() : 'fr-FR'));
        r.replayState = d.state; r.replay = (d.state === 'repro' ? '🔁 reproduit' : d.state === 'fixed' ? '✅ corrigé : non reproduit' : '❓ indéterminé : ' + d.why) + (d.via ? ' (' + d.via + ')' : '') + ' · ' + hh; redraw(); st(r.replay);
      }
      else if (k === 'allreal') { rows.forEach(x => { if (!x.conf) x.conf = 'real'; }); redraw(); }
      else if (k === 'allval') { rows.forEach(x => { if (x.conf === 'real') x.val = true; }); redraw(); st(nOk() + ' constat(s) validé(s).'); }
      else if (k === 'allbug') { const todo = rows.filter(x => x.conf === 'real' && x.val && !x.defect); if (!todo.length) { st('⚠ Aucun constat confirmé ET validé à déclarer.'); return; } const ids = new Set(); for (const x of todo) if (!x.defect) ids.add(await declare(x)); redraw(); st(`🐞 ${ids.size} bug(s) : ${[...ids].join(', ')} (un bug par règle, éléments regroupés).`); }
      else if (k === 'htmlall') { const ids = [...new Set(rows.map(x => x.defect).filter(Boolean))]; if (!ids.length) { st('⚠ Aucun bug déclaré pour l’instant.'); return; } await downloadDefectsHtml(ids); }
      else if (k === 'csv') { const Q = (v) => '"' + String(v ?? '').replace(/"/g, '""') + '"'; download('﻿' + [head().join(';'), ...rows.filter(r => !r.deleted).map(r => { const V = { crit: r.norm.label, att: r.attendu, con: r.constat + (r.note ? ' [note : ' + r.note + ']' : ''), loc: r.sel + (r.rect ? ` (x ${r.rect.x}, y ${r.rect.y}, ${r.rect.w}x${r.rect.h})` : '') + (typeof a11yLocHref === 'function' && a11yLocHref(audit.url, r.sel, r.html).href ? ' | lien : ' + a11yLocHref(audit.url, r.sel, r.html).href : ''), pre: audit.proofs && audit.proofs[r.sel] ? 'preuve dans le rapport HTML' : '', rej: r.replay, conf: r.conf === 'real' ? 'confirmé' : r.conf === 'fp' ? 'faux positif' : 'à confirmer', val: r.val ? 'validé' : 'à valider', bug: r.defect }; return colsVis().map(c => c.custom ? (r.extra && r.extra[c.k]) || '' : V[c.k]).map(Q).join(';'); })].join('\n'), 'a11y-tableau-execution.csv', 'text/csv'); }
    } catch (e) { st('❌ ' + e.message); }
  });
  el.__rows = rows;
  return el;
}

/** Rejeu d'un constat avec diagnostic en trois états : 🔁 reproduit · ✅ corrigé · ❓ indéterminé (élément introuvable, page changée). */
async function a11yReplayRow(tab, r) {
  const [inj] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: (sel) => { try { return { found: !!document.querySelector(sel) }; } catch (_) { return { found: null }; } }, args: [r.sel] });
  const f = (inj && inj.result) || {};
  const html60 = String(r.html || '').slice(0, 60), same = (n) => n.sel === r.sel || (html60 && String(n.html || '').slice(0, 60) === html60);
  if (f.found === false) return { state: 'unknown', why: 'élément introuvable (page changée, iframe ou contenu dynamique)' };
  if (/^qa-/.test(r.rule)) {          // contrôles clavier / lecteur d'écran : on relance l'analyse complète de la page
    const cfg = { ...(await getA11yConfig()), categories: [], keyboard: true, reader: true };
    const x = await runA11yKbdSr(tab.id, cfg); if (!x) return { state: 'unknown', why: 'analyse clavier / lecteur indisponible sur cette page' };
    const v = (x.violations || []).find(v => v.id === r.rule);
    return { state: v && (v.nodes || []).some(same) ? 'repro' : 'fixed', via: 'analyse clavier / lecteur', checked: (x.verif && x.verif.checked) || 0 };
  }
  const a = await runA11yAudit(tab.id, { selector: r.sel, rules: [r.rule], highlight: false });       // 1. sur l'élément lui-même
  if ((a.violations.find(v => v.id === r.rule) || { nodes: [] }).nodes.length) return { state: 'repro', via: 'élément ciblé' };
  const b = await runA11yAudit(tab.id, { rules: [r.rule], highlight: false });                           // 2. contre-vérification sur la page entière (règles qui dépendent du contexte)
  const v2 = b.violations.find(v => v.id === r.rule);
  return { state: v2 && (v2.nodes || []).some(same) ? 'repro' : 'fixed', via: 'page entière' };
}
