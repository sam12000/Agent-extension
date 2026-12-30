// Rapports d'exécution HTML autonomes (un fichier, sans dépendance) pour les modules : accessibilité (complet), juridique, cybersécurité, IHM/design, performance.
// Chaque rapport : en-tête (page, date, version de l'outil), verdict face à l'attendu, synthèse, détail avec preuves, limites.
const rhE = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const RH_CSS = `body{font:14px/1.45 system-ui,sans-serif;max-width:1100px;margin:20px auto;padding:0 14px;color:#111}h1{font-size:22px}h2{font-size:17px;margin-top:26px;border-top:2px solid #ddd;padding-top:10px}h3{font-size:14px;margin:14px 0 4px}
table{border-collapse:collapse;width:100%;margin:6px 0;font-size:13px}caption{text-align:left;font-weight:600;padding:4px 0}th,td{border:1px solid #ccc;padding:4px 6px;text-align:left;vertical-align:top}th{background:#f4f4f5}
.ok{color:#15803d;font-weight:600}.ko{color:#b91c1c;font-weight:600}.bl{color:#a16207;font-weight:600}.mut{color:#555;font-size:12px}code,pre{font:12px ui-monospace,Consolas,monospace;word-break:break-all;white-space:pre-wrap}pre{background:#f4f4f5;padding:6px;border-radius:4px}
.card{border:1px solid #ccc;border-radius:6px;padding:8px 10px;margin:8px 0;break-inside:avoid}.pill{display:inline-block;border-radius:10px;padding:0 8px;color:#fff;font-size:12px}.kpi{display:flex;gap:10px;flex-wrap:wrap;margin:8px 0}.kpi div{border:1px solid #ccc;border-radius:6px;padding:6px 12px;text-align:center}.kpi b{display:block;font-size:20px}
img.shot{max-width:100%;border:1px solid #ccc}a:focus,button:focus{outline:3px solid #2563eb}@media print{body{max-width:none}h2{break-after:avoid}}`;
function rhShell(title, icon, meta, body) {
  const ver = (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.getManifest) ? chrome.runtime.getManifest().version : '';
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${rhE(title)}</title><style>${RH_CSS}</style></head><body><main>
<h1>${icon} ${rhE(title)}</h1><p class="mut">${meta.map(([k, v]) => `<b>${rhE(k)} :</b> ${rhE(v)}`).join('<br>')}<br><b>Généré le :</b> ${rhE(new Date().toLocaleString((self.qaLoc ? self.qaLoc() : 'fr-FR')))}${ver ? ' · QA007 ' + rhE(ver) : ''}</p>
${body}<p class="mut" style="margin-top:24px">Rapport automatique : à relire et valider par une personne avant diffusion.</p></main></body></html>`;
}
const rhTable = (cap, head, rows, cls) => rows.length ? `<table><caption>${rhE(cap)}</caption><tr>${head.map(h => `<th scope="col">${rhE(h)}</th>`).join('')}</tr>${rows.map(r => `<tr>${r.map((c, i) => `<td${cls && cls[i] ? ` class="${cls[i](c)}"` : ''}>${c && c.__raw ? c.__raw : rhE(c)}</td>`).join('')}</tr>`).join('')}</table>` : '';
const rhRaw = (h) => ({ __raw: h });

/** Rapport d'exécution accessibilité complet.
 *  o = { expected, met, why[], focus, pt (tableau de preuve), free[{consigne,r}], shot, html, avis{n:'ok|fp|rev'}, criteria[{text,verdict}] } */
function a11yFullReportHtml(audit, o = {}) {
  const IMP = { critical: 'critique', serious: 'grave', moderate: 'modéré', minor: 'mineur' }, COL = { critical: '#b91c1c', serious: '#ea580c', moderate: '#ca8a04', minor: '#2563eb' };
  const items = typeof a11yItems === 'function' ? a11yItems(audit) : [];
  const counts = {}; (audit.violations || []).forEach(v => { counts[v.impact] = (counts[v.impact] || 0) + (v.count || (v.nodes || []).length || 1); });
  const blockingN = (audit.violations || []).filter(v => typeof a11yIsBlocking === 'function' && a11yIsBlocking(v.impact, audit.impactMin)).length;
  const met = o.met !== undefined ? o.met : blockingN === 0;
  const expected = o.expected || `Aucune violation d’impact ${IMP[audit.impactMin || 'serious']} ou plus`;
  const hasProof = !!(audit.proofs && Object.keys(audit.proofs).length && typeof a11yProofHtml === 'function');
  const avisLbl = { ok: '✅ Confirmé', fp: '🚫 Faux positif', rev: '🔎 À revoir' };
  let k2 = 0; const H = (t) => `<h2>${++k2}. ${t}</h2>`;
  let b = `${H('Verdict face à l’attendu')}<div class="card"><p><b>Attendu :</b> ${rhE(expected)}</p><p><b>Résultat :</b> <span class="${met ? 'ok' : 'ko'}">${met ? '✅ attendu atteint' : '❌ attendu non atteint'}</span></p>${(o.why || []).length ? `<p><b>Pourquoi :</b> ${o.why.map(rhE).join(' ; ')}.</p>` : (met ? '' : `<p><b>Pourquoi :</b> ${blockingN} type(s) de violation bloquante(s).</p>`)}</div>`;
  b += `${H('Synthèse')}<div class="kpi"><div><b>${(audit.violations || []).length}</b>type(s) de bug</div><div><b>${items.length}</b>localisation(s)</div><div><b>${audit.passes ?? '—'}</b>règle(s) conforme(s)</div><div><b>${(audit.incomplete || []).length}</b>à vérifier à la main</div></div>`;
  b += rhTable('Répartition par impact', ['Impact', 'Occurrences'], ['critical', 'serious', 'moderate', 'minor'].filter(k => counts[k]).map(k => [rhRaw(`<span class="pill" style="background:${COL[k]}">${IMP[k]}</span>`), counts[k]]));
  if (o.criteria && o.criteria.length) b += rhTable('Critères d’acceptation', ['Critère', 'Résultat'], o.criteria.map(c => [c.text, c.verdict || '—']));
  b += `${H('Tableau global des constats (positionnement)')}` + (items.length ? rhTable('Un constat par ligne : position = sélecteur CSS + coordonnées dans la page', ['N°', 'Type', 'Impact', 'Règle', 'Constat', 'Critères liés (WCAG · RGAA)', 'Position (sélecteur)', 'Coordonnées', 'Lien vers la localisation', ...(hasProof ? ['Preuve'] : []), ...(o.avis ? ['Avis'] : [])],
    items.map(it => { const v = (audit.violations || [])[it.vi] || {}, rc = it.rect; return [it.n, it.type || '', IMP[it.impact] || it.impact, rhRaw(`<a href="${rhE(v.helpUrl || '#')}">${rhE(it.rule)}</a>`), it.help, typeof a11yLinkedCrit === 'function' ? a11yLinkedCrit(v).text : (v.tags || []).join(', '), rhRaw(`<code>${rhE(it.sel)}</code>`), rc ? `x ${Math.round(rc.x ?? rc.left ?? 0)}, y ${Math.round(rc.y ?? rc.top ?? 0)} · ${Math.round(rc.w ?? rc.width ?? 0)}×${Math.round(rc.h ?? rc.height ?? 0)}` : '—', rhRaw(typeof a11yLocLinkHtml === 'function' ? a11yLocLinkHtml(audit.url, it.sel, it.html) : '—'), ...(hasProof ? [rhRaw(a11yProofHtml(audit, it.sel) || '<span class="mut">—</span>')] : []), ...(o.avis ? [avisLbl[o.avis[it.n]] || 'Non validé'] : [])]; })) : '<p class="ok">Aucun constat.</p>');
  b += `${H('Détail et preuves par règle')}` + ((audit.violations || []).length ? audit.violations.map(v => `<div class="card"><h3><span class="pill" style="background:${COL[v.impact] || '#555'}">${rhE(IMP[v.impact] || v.impact)}</span> <a href="${rhE(v.helpUrl || '#')}">${rhE(v.id)}</a> — ${rhE(typeof axeFr === 'function' ? axeFr(v) : (v.help || ''))} <span class="mut">(${v.count || (v.nodes || []).length} localisation(s) · ${rhE((v.tags || []).join(', '))})</span></h3>${(v.nodes || []).map(n => `<p><b>Élément :</b> <code>${rhE(n.sel || n.target || '')}</code></p><p><b>Localisation :</b> ${typeof a11yLocLinkHtml === 'function' ? a11yLocLinkHtml(audit.url, n.sel || n.target || '', n.html) : '—'} · <b>Critères liés :</b> ${rhE(typeof a11yLinkedCrit === 'function' ? a11yLinkedCrit(v).text : '')}</p><pre>${rhE(n.html || '')}</pre>${typeof a11yProofHtml === 'function' ? a11yProofHtml(audit, n.sel || n.target || '') : ''}<p class="mut">${rhE(String(n.summary || '').replace(/\n/g, ' '))}</p>`).join('')}</div>`).join('') : '<p class="ok">Aucune violation détectée par axe-core.</p>');
  if (o.free && o.free.length) b += `${H('Vérifications IA (consignes libres)')}` + o.free.map(f => `<div class="card"><h3>🎯 ${rhE(f.consigne)} — <span class="${f.r.verdict === 'conforme' ? 'ok' : 'ko'}">${rhE(f.r.verdict)}</span></h3>${(f.r.constats || []).map(c => `<p><b>${rhE(c.element || '')}</b> — ${rhE(c.probleme || '')}${c.correction ? ' ➜ ' + rhE(c.correction) : ''}</p>`).join('') || '<p class="mut">Aucun constat.</p>'}<p class="mut">Avis de l’IA à confirmer par une personne.</p></div>`).join('');
  if (o.pt && typeof a11yProofTableHtml === 'function') b += `${H('Tableau de preuve : HTML et CSS comparés à l’attendu')}${a11yProofTableHtml(o.pt, false)}`;
  if (o.shot) b += `${H('Preuve visuelle')}<img class="shot" alt="Capture du bloc audité" src="${o.shot}">`;
  if (o.html) b += `${H('Données HTML du bloc')}<pre>${rhE(o.html)}</pre>`;
  if ((audit.incomplete || []).length) b += `${H('À vérifier à la main')}` + rhTable('Contrôles non concluants', ['Règle', 'Occurrences', 'Description'], audit.incomplete.map(v => [v.id, v.count, typeof axeFr === 'function' ? axeFr(v) : (v.help || '')]));
  if (audit.kbd) b += `${H('Navigation au clavier')}<p>${rhE(audit.kbd.focusable)} élément(s) atteignable(s) · lien d’évitement ${audit.kbd.skipLink ? 'présent' : 'non repéré'}.</p>`;
  if (audit.reader && typeof a11ySrMarkdown === 'function') { const m = a11ySrMarkdown(audit); if (m) b += `${H('Parcours lecteur d’écran')}<pre>${rhE(m)}</pre>`; }
  if (audit.verif && audit.verif.dropped && audit.verif.dropped.length) b += `<h2>Constats écartés après vérification (faux positifs)</h2>` + rhTable('Constats écartés par la vérification automatique', ['Contrôle', 'Élément', 'Raison'], audit.verif.dropped.slice(0, 80).map(d => [d.id, rhRaw('<code>' + rhE(d.sel) + '</code>'), d.reason]));
  b += `<h2>Limites</h2><p class="mut">Un audit automatique couvre environ un tiers des critères WCAG ; le focus clavier réel, la pertinence des alternatives textuelles et le parcours au lecteur d’écran restent à vérifier manuellement. Niveau : ${rhE(audit.level || '?')}${audit.fallbackFrom ? ' · axe-core indisponible, analyse IA de secours' : ''}.</p>`;
  return rhShell('Rapport d’exécution — Accessibilité', '♿', [['Page', audit.url || ''], ['Bloc audité', o.focus || 'page entière'], ['Niveau', audit.level || '?']], b);
}

function legalReportHtml(res, o = {}) {
  const f = res.findings || [];
  const b = `<h2>1. Synthèse</h2><div class="kpi"><div><b>${f.length}</b>écart(s)</div><div><b>${(res.manual || []).length}</b>à vérifier à la main</div></div><p>Référentiel : ${rhE((res.refs || []).join(' · '))}</p>
<h2>2. Constats et preuves</h2>${f.length ? rhTable('Écarts constatés', ['Gravité', 'Règle', 'Constat', 'Preuve (texte relevé)', 'Recommandation'], f.map(x => [x.gravite, x.regle, x.constat, '« ' + (x.preuve || '') + ' »', x.recommandation || ''])) : '<p class="ok">Aucun écart constaté sur les éléments visibles.</p>'}
${(res.manual || []).length ? `<h2>3. À vérifier à la main</h2><ul>${res.manual.map(m => `<li>${rhE(m)}</li>`).join('')}</ul>` : ''}<h2>Limites</h2><p class="mut">Aide à la recette, pas un avis juridique : à faire valider par l’équipe juridique.</p>`;
  return rhShell('Rapport d’exécution — Audit juridique', '⚖️', [['Page', res.url || '']], b);
}

function cyberReportHtml(rows, cfg, ctx) {
  const ko = rows.filter(r => r.statut === 'ko');
  const b = `<h2>1. Synthèse</h2><div class="kpi"><div><b>${ko.length}</b>faille(s)</div><div><b>${rows.length - ko.length}</b>conforme(s)</div></div><p>Normes : ${rhE((cfg.norms || []).join(', '))} · analyse passive.</p>
<h2>2. Contrôles</h2>${rhTable('Résultat par contrôle', ['Contrôle', 'Statut', 'Gravité', 'Normes', 'Constat', 'Correction', 'Pages'], rows.map(r => [r.label, r.statut === 'ko' ? 'Faille' : 'Conforme', r.statut === 'ko' ? r.grav : '', (r.refs || []).map(x => x.ref || x.n).join(' | '), r.constat || '', r.reco || '', (r.pages || []).map(p => p.url).join(' ; ')]), [null, (c) => c === 'Faille' ? 'ko' : 'ok'])}`;
  return rhShell('Rapport d’exécution — Cybersécurité', '🛡', [['Périmètre', ctx && ctx.multi ? 'exploration multi-pages' : 'page courante']], b);
}

function ihmReportHtml(list, meta = {}) {
  const b = `<h2>1. Synthèse</h2><div class="kpi"><div><b>${list.length}</b>écart(s) design</div></div><h2>2. Constats</h2>${list.length ? rhTable('Écarts IHM / maquette', ['Gravité', 'Catégorie', 'Élément', 'Maquette', 'Page', 'Constat'], list.map(c => [c.gravite, c.categorie, c.element, c.figma || '', c.page || '', c.constat])) : '<p class="ok">Aucun écart.</p>'}`;
  return rhShell('Rapport d’exécution — IHM / design', '🎨', [['Page', meta.url || '']], b);
}

function perfReportHtml(log, thresh) {
  const keys = ['lcp', 'fcp', 'ttfb', 'cls', 'inp', 'tbt', 'kb', 'req'];
  const b = `<h2>1. Mesures</h2>${rhTable('Une ligne par mesure', ['Date', 'Page', ...keys.map(k => (typeof PERF_LABEL !== 'undefined' && PERF_LABEL[k]) || k), 'Nœuds DOM'], log.map(m => { const v = typeof perfValues === 'function' ? perfValues(m) : {}; return [m.at, m.url, ...keys.map(k => v[k] == null ? '' : v[k]), m.dom ? m.dom.nodes : '']; }))}<p class="mut">Seuils : ${rhE(JSON.stringify(thresh || {}))}</p>`;
  return rhShell('Rapport d’exécution — Performance', '⚡', [['Mesures', log.length + ' mesure(s)']], b);
}

function rhDownload(content, name, mime) {
  if (typeof download === 'function') return download(content, name, mime);
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([content], { type: mime + ';charset=utf-8' })); a.download = name; document.body.appendChild(a); a.click(); a.remove();
}
// Boutons « Rapport d'exécution » insérés dans du HTML déjà rendu (ex. audit juridique) : un seul écouteur délégué
document.addEventListener('click', (ev) => {
  const b = ev.target.closest && ev.target.closest('button[data-rh]'); if (!b) return;
  const last = window.__rhLast || {};
  if (b.dataset.rh === 'legal' && last.legal) rhDownload(legalReportHtml(last.legal), 'juridique-rapport-execution.html', 'text/html');
  if ((b.dataset.rh === 'legal-loc' || b.dataset.rh === 'legal-ano') && last.legal) {
    const res = last.legal, ctx = { module: 'Juridique', title: 'Audit juridique — ' + (res.url || ''), url: res.url || '', rule: (res.refs || []).join(' · ') };
    const list = (res.findings || []).map(f => ({ source: '⚖️ Juridique — ' + (f.regle || ''), gravite: f.gravite || 'Majeure', titre: f.regle || 'Écart juridique', attendu: f.recommandation || '', obtenu: f.constat || '', norme: (res.refs || []).join(' · '), preuve: f.preuve || '', html: f.preuve ? '<x>' + f.preuve + '</x>' : '' }));
    if (b.dataset.rh === 'legal-loc') rhDownload(modReportHtml(ctx, list), 'juridique-rapport-execution-localisation.html', 'text/html');
    else if (!list.length) b.textContent = '✅ Aucun écart : rien à exporter';
    else anoDownload(anomaliesFichesHtml(list.map((f, i) => modAnomalyOf(ctx, f, i)), { title: ctx.title }), 'anomalies-juridique.html');
  }
});
