// 🐞 Version HTML des bugs (accessibilité, tracking, IHM) : fiche du bug + tableau global de la page testée.
// Le tableau global est enregistré avec le défaut QA-ALM (sans la capture, déjà stockée à part) ; le HTML complet
// est reconstruit à la demande (panneau : « ⬇ Bug HTML » ; QA-ALM : bouton HTML de l'anomalie).
const BUG_GLOBAL_MAX = 250000;
const bugEsc = (s) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/** Nettoie un fragment d'interface pour un rapport : sans boutons, champs, scripts ; blocs repliables ouverts. */
function bugClean(html) {
  return String(html || '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<div class="acts"[^>]*>[\s\S]*?<\/div>/gi, '')
    .replace(/<button[\s\S]*?<\/button>/gi, '')
    .replace(/<(input|select|textarea)\b[^>]*>/gi, '')
    .replace(/\son[a-z]+="[^"]*"/gi, '')
    .replace(/<details(?![^>]*\bopen\b)/gi, '<details open');
}

/** Joint le tableau global de la page à l'anomalie (titre, HTML nettoyé, styles éventuels). */
function bugWithGlobal(a, title, html, css) {
  const g = bugClean(html);
  if (g && g.length <= BUG_GLOBAL_MAX) Object.assign(a, { globalTitle: title, globalHtml: g, globalCss: String(css || '').slice(0, 20000) });
  return a;
}

/** Rapport HTML autonome d'un ou plusieurs défauts QA-ALM, avec le(s) tableau(x) global(aux) de la page. */
function defectsHtml(defs, title) {
  const list = (defs || []).filter(Boolean);
  const css = [...new Set(list.map(d => d.globalCss).filter(Boolean))].join('\n');
  const fiche = (d0) => { const d = bugApplyReport(d0), R = d0.report || null, hid = (R && R.edits && R.edits.hide) || [], lab = (R && R.edits && R.edits.labels) || {}, cust = (R && R.edits && R.edits.custom) || []; const row = (k, dl, v) => (hid.includes(k) || v === '' || v == null) ? '' : `<tr><th>${bugEsc(lab[k] || dl)}</th><td>${v}</td></tr>`; return `<section class="bug"><h2>🐞 ${bugEsc(d.id)} — ${bugEsc(d.title)}</h2>${R ? `<p class="meta">✏ Rapport modifié par la testeuse — version V${R.v}${R.final ? ' (finale 🔒)' : ' (brouillon)'}${R.edits && R.edits.decision ? ' · décision : ' + bugEsc(R.edits.decision) : ''}</p>` : ''}
<table class="kv">${row('sev', 'Gravité', bugEsc(d.sev || ''))}${row('status', 'Statut', bugEsc(d.status || ''))}${row('kind', 'Type', bugEsc(d.kind || ''))}${row('url', 'Page', d.url ? `<a href="${bugEsc(d.url)}">${bugEsc(d.url)}</a>` : '')}${row('date', 'Date', bugEsc(d.date || ''))}${row('jira', 'Référence Jira', bugEsc(d.jira || ''))}${row('caseId', 'Cas QA-ALM', bugEsc(d.caseId || ''))}${cust.map(c => `<tr><th>${bugEsc(c.label)}</th><td>${bugEsc(c.value || '')}</td></tr>`).join('')}</table>
<h3>Description</h3><pre>${bugEsc(d.desc || '')}</pre>${R && R.edits && R.edits.note ? `<h3>Note de la testeuse</h3><pre>${bugEsc(R.edits.note)}</pre>` : ''}${R && R.edits && R.edits.comment ? `<h3>Commentaire</h3><pre>${bugEsc(R.edits.comment)}</pre>` : ''}
${(Array.isArray(d.images) && d.images.length ? d.images : (d.shot ? [d.shot] : [])).filter((u, ix) => !((R && R.edits && R.edits.hideImages) || []).includes(ix)).filter(u => String(u).startsWith('data:image/')).map((u, k, all) => `<h3>${all.length > 1 ? 'Image ' + (k + 1) + ((d.imageNames || [])[k] ? ' — ' + bugEsc(d.imageNames[k]) : '') : 'Capture'}</h3><img src="${String(u).replace(/[^A-Za-z0-9+\/=:;,.\-]/g, '')}" alt="Image ${k + 1} de l’anomalie ${bugEsc(d.id)}">`).join('')}</section>`; };
  // un tableau global par page (dédoublonné quand plusieurs bugs viennent du même audit)
  const seen = new Set(), globals = [];
  // un bug seul = fiche individuelle, sans le tableau global des constats ; le tableau global n'apparaît que dans l'export de plusieurs bugs
  list.forEach(d => { if (list.length === 1 && !(d.report && d.report.edits && d.report.edits.includeGlobal)) return; if (d.globalHtml && !seen.has(d.globalHtml)) { seen.add(d.globalHtml); globals.push(d); } });
  const when = new Date().toLocaleString((self.qaLoc ? self.qaLoc() : 'fr-FR'));
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>${bugEsc(title || (list.length === 1 ? list[0].id + ' — ' + list[0].title : list.length + ' bugs'))}</title>
<style>body{font:13px system-ui,Segoe UI,Arial,sans-serif;margin:24px;color:#222;max-width:1100px}h1{font-size:20px}h2{font-size:16px;margin:18px 0 6px}h3{font-size:14px;margin:12px 0 4px}
table{border-collapse:collapse;width:100%}th,td{border-bottom:1px solid #ddd;padding:5px 6px;text-align:left;vertical-align:top}table.kv th{width:150px;color:#555}
pre{white-space:pre-wrap;background:#f7f7f7;padding:8px;border-radius:6px;font:12px ui-monospace,Consolas,monospace}img{max-width:100%;border:1px solid #ddd;border-radius:6px}
section.bug{border:1px solid #e5e7eb;border-radius:10px;padding:8px 14px;margin:12px 0}section.global{border-top:3px solid #7c3aed;margin-top:22px;padding-top:6px}.meta{color:#666;font-size:12px}.tag{display:inline-block;background:#eef;border-radius:10px;padding:1px 7px;margin:2px;font-size:11px}
${css}</style></head><body>
<h1>🐞 ${list.length === 1 ? 'Bug ' + bugEsc(list[0].id) : bugEsc(list.length) + ' bugs'} — QA007</h1><p class="meta">Généré le ${bugEsc(when)}. ${list.length > 1 ? 'Fiches des bugs puis tableau global de la page testée.' : 'Fiche individuelle du bug.'}</p>
${list.map(fiche).join('\n')}
${globals.map(d => `<section class="global"><h2>📊 ${bugEsc(d.globalTitle || 'Tableau global de la page')}</h2>${d.url ? `<p class="meta">Page : ${bugEsc(d.url)}</p>` : ''}${d.globalHtml}</section>`).join('\n')}
<p class="meta">Détecté par QA007 (recette). À joindre au ticket Jira si besoin.</p></body></html>`;
}

/** Télécharge la version HTML des défauts (ids QA-ALM). */
async function downloadDefectsHtml(ids, name) {
  const { almProject } = await chrome.storage.local.get('almProject');
  const allDefs = (almProject && almProject.defects) || [];
  // tableau global partagé (même audit) : enregistré une fois, les autres bugs y renvoient (globalRef)
  const defs = allDefs.filter(d => ids.includes(d.id)).map(d => { if (d.globalHtml || !d.globalRef) return d; const g = allDefs.find(x => x.id === d.globalRef); return g ? { ...d, globalTitle: g.globalTitle, globalHtml: g.globalHtml, globalCss: g.globalCss } : d; });
  if (!defs.length) throw new Error('bug introuvable dans QA-ALM');
  const html = defectsHtml(defs);
  const fname = (name || (defs.length === 1 ? 'bug-' + defs[0].id : 'bugs-' + defs.length)) + '-' + new Date().toISOString().slice(0, 10) + '.html';
  if (typeof download === 'function') download(html, fname, 'text/html');
  else { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([html], { type: 'text/html' })); a.download = fname; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }
  return fname;
}

/** Ajoute (ou met à jour) un bouton « ⬇ Bug HTML » à côté d'un bouton de création de bug. */
function bugHtmlButton(after, ids, label) {
  if (!after || !ids || !ids.length) return null;
  const key = ids.join(',');
  let b = after.nextElementSibling && after.nextElementSibling.dataset && after.nextElementSibling.dataset.bughtml !== undefined ? after.nextElementSibling : null;
  if (!b) { b = document.createElement('button'); b.type = 'button'; b.dataset.bughtml = ''; after.after(b); }
  b.dataset.bughtml = key; b.textContent = label || (ids.length > 1 ? `⬇ ${ids.length} bugs en HTML` : '⬇ Bug HTML');
  b.title = ids.length > 1 ? 'Version HTML des bugs : fiches, captures et tableau global de la page' : 'Version HTML du bug : fiche individuelle et capture (sans le tableau global)';
  if (ids.length === 1) { let eb = b.nextElementSibling && b.nextElementSibling.dataset && b.nextElementSibling.dataset.bugedit !== undefined ? b.nextElementSibling : null;
    if (!eb) { eb = document.createElement('button'); eb.type = 'button'; eb.dataset.bugedit = ''; b.after(eb); }
    eb.dataset.bugedit = ids[0]; eb.textContent = '✏ Modifier le rapport'; eb.title = 'Modifier la fiche avant export (champs, colonnes, note, tableau global) : versions V1…Vn, brouillon puis finale 🔒';
    eb.onclick = (ev) => { ev.preventDefault(); ev.stopPropagation(); bugReportEditor(ids[0], eb); }; }
  b.onclick = async (ev) => { ev.preventDefault(); ev.stopPropagation(); try { await downloadDefectsHtml(b.dataset.bughtml.split(',')); } catch (e) { if (typeof add === 'function') add('err', 'Bug HTML impossible : ' + e.message); } };
  return b;
}


// ---------- ✏ Modifier le rapport du bug (même mécanique que le tracking : champs, colonnes, note, décision, versions, finale 🔒) ----------
const BUG_FIELDS = [['sev', 'Gravité'], ['status', 'Statut'], ['kind', 'Type'], ['url', 'Page'], ['date', 'Date'], ['jira', 'Référence Jira'], ['caseId', 'Cas QA-ALM']];
/** Défaut + modifications de la testeuse (titre, gravité, statut, description) : sert au HTML sans toucher au défaut QA-ALM d'origine. */
function bugApplyReport(d) {
  const e = d && d.report && d.report.edits; if (!e) return d;
  const o = { ...d };
  ['title', 'sev', 'status', 'desc'].forEach(k => { if (e[k] != null && e[k] !== '') o[k] = e[k]; });
  return o;
}
async function bugReportSave(id, fn) {
  const { almProject } = await chrome.storage.local.get('almProject');
  const d = ((almProject && almProject.defects) || []).find(x => x.id === id); if (!d) throw new Error('bug introuvable dans QA-ALM');
  fn(d); await chrome.storage.local.set({ almProject }); return d;
}
async function bugReportEditor(id, anchor) {
  const host = anchor.parentElement; let box = host.querySelector(':scope > [data-bugeditor="' + id + '"]');
  if (box) { box.remove(); return; }
  const { almProject } = await chrome.storage.local.get('almProject');
  const d = ((almProject && almProject.defects) || []).find(x => x.id === id); if (!d) { if (typeof add === 'function') add('err', 'Bug introuvable dans QA-ALM'); return; }
  const R = d.report || { v: 0, final: false, edits: {}, history: [] };
  const E0 = R.edits || {}; const st = { ...E0, hide: [...(E0.hide || [])], labels: { ...(E0.labels || {}) }, custom: (E0.custom || []).map(c => ({ ...c })), hideImages: [...(E0.hideImages || [])] };
  const imgs = (Array.isArray(d.images) && d.images.length ? d.images : (d.shot ? [d.shot] : [])).filter(u => String(u).startsWith('data:image/'));
  const lock = !!R.final, dis = lock ? 'disabled' : '', E = bugEsc;
  box = document.createElement('div'); box.dataset.bugeditor = id; box.style.cssText = 'border:1px solid #c7d2fe;border-radius:8px;padding:8px;margin:6px 0;background:#f8faff;font-size:12px';
  const draw = () => {
    const eff = bugApplyReport({ ...d, report: { edits: st } });
    box.innerHTML = `<b>✏ Rapport du bug ${E(id)}</b> <span class="meta">— ${R.v ? 'version V' + R.v + (R.final ? ' finale 🔒 (non modifiable : « Nouvelle version » pour la rouvrir)' : ' (brouillon)') : 'pas encore enregistré (V1 à l’enregistrement)'} · le bug QA-ALM d’origine n’est pas modifié</span>
<div style="display:grid;grid-template-columns:110px 1fr;gap:4px;margin-top:6px;align-items:center">
<label>Titre</label><input data-be="title" value="${E(eff.title || '')}" ${dis}>
<label>Gravité</label><input data-be="sev" value="${E(eff.sev || '')}" ${dis}>
<label>Statut</label><input data-be="status" value="${E(eff.status || '')}" ${dis}>
<label>Description</label><textarea data-be="desc" rows="4" ${dis}>${E(eff.desc || '')}</textarea>
<label>Note testeuse</label><textarea data-be="note" rows="2" ${dis} placeholder="Ajoutée au rapport (« Note de la testeuse »)">${E(st.note || '')}</textarea>
<label>Commentaire</label><textarea data-be="comment" rows="2" ${dis}>${E(st.comment || '')}</textarea>
<label>Décision</label><select data-be="decision" ${dis}>${['', 'À corriger', 'À arbitrer', 'Accepté (ne pas corriger)', 'Faux positif'].map(x => `<option ${x === (st.decision || '') ? 'selected' : ''}>${E(x)}</option>`).join('')}</select></div>
<div style="margin-top:6px"><b>Champs de la fiche</b> <span class="meta">(afficher / renommer)</span>${BUG_FIELDS.map(([k, l]) => `<div data-bf="${k}" style="display:flex;gap:6px;align-items:center;margin:2px 0"><input type="checkbox" data-be="show" style="width:auto" ${st.hide.includes(k) ? '' : 'checked'} ${dis}><input data-be="lab" value="${E(st.labels[k] || l)}" ${dis}></div>`).join('')}
${st.custom.map((c, i) => `<div data-bc="${i}" style="display:flex;gap:6px;align-items:center;margin:2px 0"><input data-be="clab" value="${E(c.label)}" placeholder="Champ" ${dis}><input data-be="cval" value="${E(c.value || '')}" placeholder="Valeur" ${dis}><button type="button" data-be="cdel" ${dis} title="Supprimer ce champ">🗑</button></div>`).join('')}
<button type="button" data-be="cadd" ${dis}>➕ Ajouter un champ libre</button></div>
<div style="margin-top:6px"><label><input type="checkbox" data-be="glob" style="width:auto" ${st.includeGlobal ? 'checked' : ''} ${dis || (d.globalHtml || d.globalRef ? '' : 'disabled')}> Inclure le tableau global des constats de la page (par défaut : fiche individuelle seule)</label></div>
${imgs.length ? `<div style="margin-top:4px"><b>Images</b> ${imgs.map((u, i) => `<label style="margin-right:8px"><input type="checkbox" data-be="img" data-i="${i}" style="width:auto" ${st.hideImages.includes(i) ? '' : 'checked'} ${dis}> ${i + 1}</label>`).join('')}</div>` : ''}
${(R.history || []).length ? `<details style="margin-top:6px"><summary>🕘 Historique (${R.history.length})</summary>${R.history.map(h => `<div class="meta">V${h.v} — ${E(h.at)}${h.final ? ' · finale 🔒' : ''}${h.what ? ' · ' + E(h.what) : ''}</div>`).join('')}</details>` : ''}
<div style="margin-top:8px;display:flex;gap:6px;flex-wrap:wrap"><button type="button" data-be="save" ${dis}>💾 Enregistrer (brouillon)</button><button type="button" data-be="final" ${dis}>🔒 Enregistrer comme finale</button><button type="button" data-be="newv" ${lock ? '' : 'disabled'}>🆕 Nouvelle version</button><button type="button" data-be="html">⬇ Rapport HTML</button><button type="button" data-be="close">Fermer</button></div><div class="meta" data-be="msg" aria-live="polite"></div>`;
  };
  const read = () => {
    const g = (k) => { const x = box.querySelector(`[data-be="${k}"]`); return x ? x.value : ''; };
    ['title', 'sev', 'status', 'desc'].forEach(k => { const v = g(k).trim(); st[k] = v !== String(d[k] || '').trim() ? v : ''; });
    st.note = g('note').trim(); st.comment = g('comment').trim(); st.decision = g('decision');
    st.hide = []; st.labels = {}; box.querySelectorAll('[data-bf]').forEach(r => { const k = r.dataset.bf, def = (BUG_FIELDS.find(x => x[0] === k) || [])[1]; if (!r.querySelector('[data-be=show]').checked) st.hide.push(k); const l = r.querySelector('[data-be=lab]').value.trim(); if (l && l !== def) st.labels[k] = l; });
    st.custom = [...box.querySelectorAll('[data-bc]')].map(r => ({ label: r.querySelector('[data-be=clab]').value.trim(), value: r.querySelector('[data-be=cval]').value.trim() })).filter(c => c.label);
    const gl = box.querySelector('[data-be=glob]'); st.includeGlobal = !!(gl && gl.checked);
    st.hideImages = [...box.querySelectorAll('[data-be=img]')].filter(x => !x.checked).map(x => Number(x.dataset.i));
  };
  const msg = (t) => { const m = box.querySelector('[data-be=msg]'); if (m) m.textContent = t; };
  const commit = async (final) => {
    read();
    const at = new Date().toLocaleString((self.qaLoc ? self.qaLoc() : 'fr-FR'));
    await bugReportSave(id, (def) => { const r = def.report || { v: 0, final: false, edits: {}, history: [] }; if (!r.v) r.v = 1; r.edits = JSON.parse(JSON.stringify(st)); r.final = !!final; r.at = at; r.history = (r.history || []).filter(h => h.v !== r.v).concat([{ v: r.v, at, final: !!final, what: final ? 'finale' : 'brouillon' }]); def.report = r; Object.assign(R, r); });
    draw(); msg(final ? `🔒 V${R.v} enregistrée comme finale.` : `💾 V${R.v} enregistrée (brouillon).`);
  };
  draw();
  box.addEventListener('click', async (ev) => {
    const b = ev.target.closest && ev.target.closest('button[data-be]'); if (!b) return; ev.preventDefault(); ev.stopPropagation();
    const k = b.dataset.be;
    try {
      if (k === 'close') { box.remove(); return; }
      if (k === 'cadd') { read(); st.custom.push({ label: '', value: '' }); draw(); return; }
      if (k === 'cdel') { read(); const i = Number(b.closest('[data-bc]').dataset.bc); st.custom.splice(i, 1); draw(); return; }
      if (k === 'save') await commit(false);
      else if (k === 'final') { const ok = typeof panelConfirm === 'function' ? await panelConfirm('🔒 Enregistrer ce rapport comme finale ? Il ne sera plus modifiable (une nouvelle version reste possible).', { ok: 'Finaliser', cancel: 'Annuler' }) : true; if (ok) await commit(true); }
      else if (k === 'newv') { await bugReportSave(id, (def) => { const r = def.report; r.v += 1; r.final = false; r.history = (r.history || []).concat([{ v: r.v, at: new Date().toLocaleString((self.qaLoc ? self.qaLoc() : 'fr-FR')), final: false, what: 'dérivée de V' + (r.v - 1) }]); Object.assign(R, r); }); draw(); msg(`🆕 V${R.v} ouverte (brouillon dérivé).`); }
      else if (k === 'html') { if (!R.final) await commit(false); await downloadDefectsHtml([id]); }
    } catch (e) { msg('⚠ ' + e.message); }
  });
  anchor.after(box);
}
