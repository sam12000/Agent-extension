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
  const fiche = (d) => `<section class="bug"><h2>🐞 ${bugEsc(d.id)} — ${bugEsc(d.title)}</h2>
<table class="kv"><tr><th>Gravité</th><td>${bugEsc(d.sev || '')}</td></tr><tr><th>Statut</th><td>${bugEsc(d.status || '')}</td></tr><tr><th>Type</th><td>${bugEsc(d.kind || '')}</td></tr>${d.url ? `<tr><th>Page</th><td><a href="${bugEsc(d.url)}">${bugEsc(d.url)}</a></td></tr>` : ''}<tr><th>Date</th><td>${bugEsc(d.date || '')}</td></tr>${d.jira ? `<tr><th>Référence Jira</th><td>${bugEsc(d.jira)}</td></tr>` : ''}${d.caseId ? `<tr><th>Cas QA-ALM</th><td>${bugEsc(d.caseId)}</td></tr>` : ''}</table>
<h3>Description</h3><pre>${bugEsc(d.desc || '')}</pre>
${(Array.isArray(d.images) && d.images.length ? d.images : (d.shot ? [d.shot] : [])).filter(u => String(u).startsWith('data:image/')).map((u, k, all) => `<h3>${all.length > 1 ? 'Image ' + (k + 1) + ((d.imageNames || [])[k] ? ' — ' + bugEsc(d.imageNames[k]) : '') : 'Capture'}</h3><img src="${u}" alt="Image ${k + 1} de l’anomalie ${bugEsc(d.id)}">`).join('')}</section>`;
  // un tableau global par page (dédoublonné quand plusieurs bugs viennent du même audit)
  const seen = new Set(), globals = [];
  list.forEach(d => { if (d.globalHtml && !seen.has(d.globalHtml)) { seen.add(d.globalHtml); globals.push(d); } });
  const when = new Date().toLocaleString('fr-FR');
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>${bugEsc(title || (list.length === 1 ? list[0].id + ' — ' + list[0].title : list.length + ' bugs'))}</title>
<style>body{font:13px system-ui,Segoe UI,Arial,sans-serif;margin:24px;color:#222;max-width:1100px}h1{font-size:20px}h2{font-size:16px;margin:18px 0 6px}h3{font-size:14px;margin:12px 0 4px}
table{border-collapse:collapse;width:100%}th,td{border-bottom:1px solid #ddd;padding:5px 6px;text-align:left;vertical-align:top}table.kv th{width:150px;color:#555}
pre{white-space:pre-wrap;background:#f7f7f7;padding:8px;border-radius:6px;font:12px ui-monospace,Consolas,monospace}img{max-width:100%;border:1px solid #ddd;border-radius:6px}
section.bug{border:1px solid #e5e7eb;border-radius:10px;padding:8px 14px;margin:12px 0}section.global{border-top:3px solid #7c3aed;margin-top:22px;padding-top:6px}.meta{color:#666;font-size:12px}.tag{display:inline-block;background:#eef;border-radius:10px;padding:1px 7px;margin:2px;font-size:11px}
${css}</style></head><body>
<h1>🐞 ${list.length === 1 ? 'Bug ' + bugEsc(list[0].id) : bugEsc(list.length) + ' bugs'} — QA Agent</h1><p class="meta">Généré le ${bugEsc(when)}. Fiche(s) du bug puis tableau global de la page testée.</p>
${list.map(fiche).join('\n')}
${globals.map(d => `<section class="global"><h2>📊 ${bugEsc(d.globalTitle || 'Tableau global de la page')}</h2>${d.url ? `<p class="meta">Page : ${bugEsc(d.url)}</p>` : ''}${d.globalHtml}</section>`).join('\n')}
<p class="meta">Détecté par QA Agent (recette). À joindre au ticket Jira si besoin.</p></body></html>`;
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
  b.title = 'Version HTML du bug : fiche, capture et tableau global de la page';
  b.onclick = async (ev) => { ev.preventDefault(); ev.stopPropagation(); try { await downloadDefectsHtml(b.dataset.bughtml.split(',')); } catch (e) { if (typeof add === 'function') add('err', 'Bug HTML impossible : ' + e.message); } };
  return b;
}
