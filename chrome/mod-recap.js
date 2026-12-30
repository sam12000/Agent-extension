// 📋 Tableau d'exécution GÉNÉRIQUE (même principe que celui de l'accessibilité) pour les constats de tous les modules et agents :
//  Contrôle · Attendu · Constat · Localisation (sélecteur, 📍 repérage dans la page, lien) · Preuve avant / après · Rejouer · Confirmation · Validation · Déclaration de bug.
// Un constat = { source, gravite, titre, attendu, obtenu, norme?, sel?, html?, url?, img?, imgBefore?, crops?, details?[], rect? } (même forme que modAnomalyOf).
// opts : { title, ctx:{module,title,url}, tab, replay?: async (finding) => { state:'repro'|'fixed'|'unknown', why?, via? }, post?: (html)=>element, after?: element }
const MRC_COL = { Critique: '#b91c1c', Majeure: '#c2410c', Mineure: '#a16207', Info: '#475569' };

/** Repère l'élément dans la page testée : cadre rouge numéroté pendant 6 s ; retourne { found }. */
async function modRecapLocate(tabId, f, n) {
  try {
    const [r] = await chrome.scripting.executeScript({ target: { tabId }, args: [f.sel || '', n || 0], func: (sel, n) => {
      let el = null; try { el = sel ? document.querySelector(sel) : null; } catch (_) { el = null; } if (!el) return { found: false };
      el.scrollIntoView({ block: 'center', inline: 'center' });
      const b = el.getBoundingClientRect(); const old = document.getElementById('__qa_loc'); if (old) old.remove();
      const box = document.createElement('div'); box.id = '__qa_loc';
      box.style.cssText = `position:fixed;left:${b.left - 5}px;top:${b.top - 5}px;width:${b.width + 10}px;height:${b.height + 10}px;border:3px solid #e11d48;border-radius:8px;box-shadow:0 0 0 2px #fff,0 0 0 6px rgba(225,29,72,.28);z-index:2147483647;pointer-events:none;box-sizing:border-box`;
      if (n) { const t = document.createElement('div'); t.textContent = String(n); t.style.cssText = 'position:absolute;left:-3px;top:-24px;background:#e11d48;color:#fff;font:700 13px/20px system-ui,sans-serif;padding:0 7px;border-radius:10px'; box.appendChild(t); }
      document.documentElement.appendChild(box); setTimeout(() => { try { box.remove(); } catch (_) { /* déjà retiré */ } }, 6000);
      return { found: true };
    } });
    return (r && r.result) || { found: false };
  } catch (_) { return { found: false }; }
}

/** Rejeu par défaut : sans contrôle rejouable propre au module, on dit honnêtement ce qui est vérifiable (élément présent ou non). */
async function modRecapReplayDefault(tab, f) {
  if (!f.sel) return { state: 'unknown', why: 'constat sans élément précis : relance le module pour le rejouer' };
  try {
    const [inj] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: (sel) => { try { return { found: !!document.querySelector(sel) }; } catch (_) { return { found: null }; } }, args: [f.sel] });
    const x = (inj && inj.result) || {};
    if (x.found === false) return { state: 'unknown', why: 'élément introuvable (page changée, iframe ou contenu dynamique)' };
    return { state: 'unknown', why: 'élément toujours présent ; ce contrôle n’a pas de rejeu automatique propre : relance le module pour le vérifier', via: 'présence de l’élément' };
  } catch (e) { return { state: 'unknown', why: String((e && e.message) || e).slice(0, 80) }; }
}

function modRecapCard(opts) {
  const o = opts || {}, E = (s) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const ctx = o.ctx || {}, rows = (o.list || []).map((f, i) => ({ f, n: i + 1, conf: f.conf || '', val: !!f.val, defect: '', replay: '', replayState: '' }));
  if (!rows.length) return null;
  const cell = 'border:1px solid #ccc;padding:3px 5px;vertical-align:top';
  const grav = (f) => (typeof mrGrav === 'function' ? mrGrav(f.gravite) : String(f.gravite || 'Majeure'));
  const rejLbl = (r) => !r.replayState ? 'non rejoué' : r.replayState === 'repro' ? '🔁 reproduit' : r.replayState === 'fixed' ? '✅ corrigé' : '❓ indéterminé';
  const tabOf = async () => o.tab || (typeof getTab === 'function' ? await getTab() : null);
  const url = () => ctx.url || '';
  const body = () => rows.map((r, i) => {
    if (r.deleted) return ''; const f = r.f, g = grav(f);
    const L = typeof a11yLocHref === 'function' ? a11yLocHref(f.url || url(), f.sel || '', f.html || '') : { href: '', label: '' };
    const loc = `${f.sel ? `<code style="font-size:11px;word-break:break-all">${E(f.sel)}</code>` : '<span class="meta">page entière (pas d’élément précis)</span>'}${f.rect ? `<div class="meta">x ${f.rect.x} · y ${f.rect.y} · ${f.rect.w}×${f.rect.h} px</div>` : ''}${f.sel ? ' <button data-mc="loc" title="Repérer cet élément dans la page">📍</button>' : ''}<div>${L.href ? `<a href="${E(L.href)}" target="_blank" rel="noopener">🔗 Ouvrir à l’endroit du constat</a><div class="meta">${E(L.label)}</div>` : '<span class="meta">lien indisponible</span>'}</div>`;
    const conf = r.conf === 'real' ? '☑ réel' : r.conf === 'fp' ? '✖ faux positif' : '<button data-mc="real">☑ Confirmer</button> <button data-mc="fp">✖ Faux positif</button>';
    const val = r.val ? '✔ validé' : `<button data-mc="val" ${r.conf ? '' : 'disabled'} title="${r.conf ? 'Valider cette décision' : 'Confirme d’abord le constat'}">✔ Valider</button>`;
    const bug = r.conf === 'fp' ? '<span class="meta">sans objet</span>' : r.defect ? `🐞 ${E(r.defect)} <button data-mc="html" title="Version web (HTML) du bug">🌐</button>` : `<button data-mc="bug" ${r.conf === 'real' && r.val ? '' : 'disabled'} title="Après confirmation et validation">🐞 Déclarer</button>`;
    const proof = typeof mrProofCell === 'function' ? mrProofCell(f) : '';
    return `<tr data-mi="${i}"><td style="${cell};white-space:nowrap">${r.n}<br><button data-mc="del" title="Retirer cette ligne">🗑</button></td>
      <td style="${cell}"><b>${E(f.source || ctx.module || '')}</b><div style="color:${MRC_COL[g] || '#111'};font-weight:700">${E(g)}</div>${f.norme ? `<div class="meta">${E(f.norme)}</div>` : ''}</td>
      <td style="${cell}">${E(f.attendu || '—')}</td>
      <td style="${cell}"><b>${E(String(f.titre || '').slice(0, 200))}</b><div>${E(String(f.obtenu || '').slice(0, 300))}</div>${(f.details || []).filter(Boolean).slice(0, 6).map(d => `<div class="meta">${E(String(d).slice(0, 220))}</div>`).join('')}</td>
      <td style="${cell}">${loc}</td><td style="${cell}">${proof}</td>
      <td style="${cell}"><button data-mc="rej" title="Rejouer ce contrôle">↻</button>${r.replay ? `<div class="meta">${E(r.replay)}</div>` : `<div class="meta">${rejLbl(r)}</div>`}</td>
      <td style="${cell}">${conf}</td><td style="${cell}">${val}</td><td style="${cell}">${bug}</td></tr>`;
  }).join('');
  const thead = `<tr>${['Ligne', 'Contrôle', 'Résultat attendu', 'Constat', 'Localisation (lien)', 'Preuve avant / après', 'Rejouer', 'Confirmation', 'Validation', 'Déclaration de bug'].map(h => `<th style="${cell};background:#eef2ff;text-align:left">${E(h)}</th>`).join('')}</tr>`;
  const html = `<div class="res-band">📊 EXÉCUTION ET RÉSULTATS</div><b>${E(o.title || '📋 Tableau d’exécution')}</b> <span class="meta" data-mst></span>
    <div style="overflow-x:auto"><table data-mtab style="border-collapse:collapse;font-size:12px;min-width:980px;width:100%">${thead}${body()}</table></div>
    <div class="acts"><button data-mc="allreal">☑ Tout confirmer</button><button data-mc="allval">✔ Valider les confirmés</button><button data-mc="allbug">🐞 Déclarer les validés</button><button data-mc="allrej">↻ Tout rejouer</button><button data-mc="allrejtc">↻ Rejouer les constats à confirmer</button><button data-mc="htmlall">🌐 Bugs déclarés en HTML</button><button data-mc="rep">📄 Rapport d’exécution (HTML)</button><button data-mc="csv">⬇ Tableau (CSV)</button><button data-mc="restore">↺ Restaurer</button></div>`;
  let el;
  if (typeof o.post === 'function') el = o.post(html);
  else if (typeof add === 'function') el = add('bot res-block', html, true);
  if (!el || !el.querySelector) return el;
  if (o.after && o.after.parentNode && el !== o.after) { try { o.after.parentNode.insertBefore(el, o.after.nextSibling); } catch (_) { /* reste en bas du fil */ } }
  const st = (t) => { const s = el.querySelector('[data-mst]'); if (s) s.textContent = t; }, tb = () => el.querySelector('[data-mtab]');
  const redraw = () => { tb().innerHTML = thead + body(); };
  const replayOne = async (r) => {
    const tab = await tabOf(); if (!tab) return { state: 'unknown', why: 'onglet testé introuvable' };
    try { return await (typeof o.replay === 'function' ? o.replay(r.f, tab) : modRecapReplayDefault(tab, r.f)) || { state: 'unknown', why: 'pas de résultat' }; }
    catch (e) { return { state: 'unknown', why: String((e && e.message) || e).slice(0, 100) }; }
  };
  const doReplay = async (r) => {
    const d = await replayOne(r), hh = new Date().toLocaleTimeString((self.qaLoc ? self.qaLoc() : 'fr-FR'));
    r.replayState = d.state; r.replay = (d.state === 'repro' ? '🔁 reproduit' : d.state === 'fixed' ? '✅ corrigé : non reproduit' : '❓ indéterminé : ' + (d.why || '')) + (d.via ? ' (' + d.via + ')' : '') + ' · ' + hh; return r.replay;
  };
  const declare = async (r) => {
    const f = r.f, tab = await tabOf();
    const a = modAnomalyOf({ ...ctx, url: f.url || ctx.url }, f, r.n - 1);
    a.repro += `\nConstat confirmé et validé par la testeuse (tableau d’exécution).${r.note ? '\nNote : ' + r.note : ''}${r.replay ? '\nRejeu : ' + r.replay : ''}`;
    if (!a.screenshot && tab && typeof captureTab === 'function') { try { a.screenshot = await captureTab(tab.windowId); } catch (_) { /* sans capture */ } }
    if (typeof bugWithGlobal === 'function') bugWithGlobal(a, o.title || 'Tableau d’exécution', tb().outerHTML, '');
    const d = typeof createA11yDefect === 'function' ? await createA11yDefect(a) : await createDefectFromAnomaly(a, '');
    r.defect = d.id; return d.id;
  };
  el.addEventListener('click', async (ev) => {
    const b = ev.target.closest && ev.target.closest('[data-mc]'); if (!b) return; const k = b.dataset.mc, tr = b.closest('tr'), r = tr && tr.dataset.mi != null ? rows[+tr.dataset.mi] : null;
    try {
      if (k === 'del' && r) { r.deleted = true; redraw(); st('🗑 Ligne retirée (↺ Restaurer).'); }
      else if (k === 'restore') { rows.forEach(x => { x.deleted = false; }); redraw(); }
      else if (k === 'real' && r) { r.conf = 'real'; redraw(); }
      else if (k === 'fp' && r) { r.conf = 'fp'; r.val = true; redraw(); }
      else if (k === 'val' && r) { r.val = true; redraw(); }
      else if (k === 'loc' && r) { const tab = await tabOf(); const x = tab ? await modRecapLocate(tab.id, r.f, r.n) : { found: false }; st(x.found ? '📍 Élément repéré dans la page (cadre rouge numéroté, 6 s).' : '⚠ Élément introuvable (page changée, iframe ou contenu dynamique).'); }
      else if (k === 'rej' && r) { b.disabled = true; st('↻ Rejeu…'); st(await doReplay(r)); redraw(); }
      else if (k === 'allrejtc') { const tc = rows.filter(x => !x.deleted && !x.conf); if (!tc.length) { st('✔ Aucun constat à confirmer.'); return; } b.disabled = true; let i = 0; for (const x of tc) { i++; st(`↻ Rejeu des constats à confirmer ${i}/${tc.length}…`); await doReplay(x); } redraw(); st(`↻ ${tc.length} constat(s) rejoué(s) : ${tc.filter(x => x.replayState === 'repro').length} reproduit(s), ${tc.filter(x => x.replayState === 'fixed').length} non reproduit(s).`); b.disabled = false; }
      else if (k === 'allrej') { b.disabled = true; let i = 0; for (const x of rows.filter(x => !x.deleted)) { i++; st(`↻ Rejeu ${i}…`); await doReplay(x); } redraw(); st('↻ Rejeu terminé.'); b.disabled = false; }
      else if (k === 'bug' && r) { b.disabled = true; const id = await declare(r); redraw(); st(`🐞 ${id} créé dans QA-ALM (🌐 = version web HTML).`); }
      else if (k === 'html' && r) await downloadDefectsHtml([r.defect], 'bug-' + r.defect);
      else if (k === 'allreal') { rows.forEach(x => { if (!x.conf) x.conf = 'real'; }); redraw(); }
      else if (k === 'allval') { rows.forEach(x => { if (x.conf === 'real') x.val = true; }); redraw(); st(rows.filter(x => x.conf === 'real' && x.val).length + ' constat(s) validé(s).'); }
      else if (k === 'allbug') { const todo = rows.filter(x => !x.deleted && x.conf === 'real' && x.val && !x.defect); if (!todo.length) { st('⚠ Aucun constat confirmé ET validé à déclarer.'); return; } const ids = []; for (const x of todo) ids.push(await declare(x)); redraw(); st(`🐞 ${ids.length} bug(s) : ${ids.join(', ')}`); }
      else if (k === 'htmlall') { const ids = [...new Set(rows.map(x => x.defect).filter(Boolean))]; if (!ids.length) { st('⚠ Aucun bug déclaré pour l’instant.'); return; } await downloadDefectsHtml(ids); }
      else if (k === 'rep') { const list = rows.filter(x => !x.deleted && x.conf !== 'fp').map(x => x.f); download(modReportHtml({ ...ctx, title: ctx.title || o.title }, list), 'rapport-execution-' + (typeof anoSlug === 'function' ? anoSlug(ctx.title || ctx.module) : 'module') + '.html', 'text/html'); st('📄 Rapport exporté.'); }
      else if (k === 'csv') { const Q = (v) => '"' + String(v ?? '').replace(/"/g, '""') + '"'; download('﻿' + [['Ligne', 'Contrôle', 'Gravité', 'Attendu', 'Constat', 'Sélecteur', 'Lien', 'Rejeu', 'Confirmation', 'Validation', 'Bug'].join(';'), ...rows.filter(x => !x.deleted).map(x => { const L = typeof a11yLocHref === 'function' ? a11yLocHref(x.f.url || url(), x.f.sel || '', x.f.html || '') : { href: '' }; return [x.n, x.f.source || '', grav(x.f), x.f.attendu || '', (x.f.titre || '') + ' — ' + (x.f.obtenu || ''), x.f.sel || '', L.href, x.replay || rejLbl(x), x.conf === 'real' ? 'confirmé réel' : x.conf === 'fp' ? 'faux positif' : 'à confirmer', x.val ? 'validé' : '', x.defect || ''].map(Q).join(';'); })].join('\n'), 'tableau-execution.csv', 'text/csv;charset=utf-8'); }
    } catch (e) { st('❌ ' + e.message); }
  });
  el.__rows = rows; return el;
}
