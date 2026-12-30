// ✏ Rapport HTML modifiable + versionnement. Tant que le rapport n'est pas finalisé (brouillon), on peut le modifier ; chaque
// enregistrement crée une version (V1, V2…). Un rapport « final » est verrouillé : le modifier crée une nouvelle version dérivée.
// Stockage : un instantané de l'audit (sans capture) + la liste des versions (modifications seulement) ; le HTML est régénéré à la demande.

const REP_MAX_VERSIONS = 25;
const repKey = (audit, focus) => { let p = 'page'; try { const u = new URL(audit.url); p = u.origin + u.pathname; } catch (_) { /* url invalide */ } return 'a11y|' + p + '|' + (focus || ''); };
async function repDocs() { try { return (await chrome.storage.local.get('reportDocs')).reportDocs || {}; } catch (_) { return {}; } }
async function repPut(docs) { await chrome.storage.local.set({ reportDocs: docs }); }
const repSnap = (audit) => JSON.parse(JSON.stringify({ ...audit, screenshot: undefined }));

/** Rapport HTML d'une version : audit filtré (éléments exclus retirés) + titre, introduction, commentaires, conclusion, bandeau de version. */
function repBuildHtml(audit, focus, ed, meta) {
  const hide = new Set(ed.hidden || []), items = a11yItems(audit);
  const a2 = JSON.parse(JSON.stringify({ ...audit, screenshot: audit.screenshot }));
  a2.violations = a2.violations.map((v, vi) => ({ ...v, nodes: (v.nodes || []).filter((nd, ni) => { const it = items.find(x => x.vi === vi && x.ni === ni); return !(it && hide.has(it.n)); }) })).filter(v => (v.nodes || []).length);
  let h = a11yFullReportHtml(a2, { focus });
  const E = rhE;
  if (ed.title) { h = h.replace(/(<h1>)[\s\S]*?(<\/h1>)/, `$1♿ ${E(ed.title)}$2`).replace(/<title>[\s\S]*?<\/title>/, `<title>${E(ed.title)}</title>`); }
  const ban = `<p style="border-left:4px solid #6366f1;background:#eef2ff;padding:6px 10px"><b>Version V${meta.v}</b> — ${meta.status === 'final' ? '🔒 finale' : '✏ brouillon'} · enregistrée le ${E(new Date(meta.at).toLocaleString((self.qaLoc ? self.qaLoc() : 'fr-FR')))}${meta.from ? ' · dérivée de V' + meta.from : ''}${hide.size ? ' · ' + hide.size + ' élément(s) exclu(s) du rapport' : ''}</p>${ed.intro ? `<h2>Introduction</h2><p>${E(ed.intro).replace(/\n/g, '<br>')}</p>` : ''}`;
  const i1 = h.indexOf('</p>'); h = i1 >= 0 ? h.slice(0, i1 + 4) + ban + h.slice(i1 + 4) : h.replace('<main>', '<main>' + ban);
  const notes = items.filter(it => (ed.notes || {})[it.n] && !hide.has(it.n));
  const tail = (notes.length ? `<h2>Commentaires de la testeuse</h2><table><caption>Commentaires par élément</caption><tr><th scope="col">#</th><th scope="col">Règle</th><th scope="col">Localisation</th><th scope="col">Commentaire</th></tr>${notes.map(it => `<tr><td>${it.n}</td><td>${E(it.rule)}</td><td><code>${E(it.sel)}</code></td><td>${E(ed.notes[it.n]).replace(/\n/g, '<br>')}</td></tr>`).join('')}</table>` : '') + (ed.conclusion ? `<h2>Conclusion</h2><p>${E(ed.conclusion).replace(/\n/g, '<br>')}</p>` : '');
  const i2 = h.lastIndexOf('<h2>Limites</h2>'); if (tail) h = i2 >= 0 ? h.slice(0, i2) + tail + h.slice(i2) : h.replace('</main>', tail + '</main>');
  return h;
}

/** Éditeur de rapport : carte dans la conversation. */
async function repEditorCard(audit, focus, post) {
  const key = repKey(audit, focus), items = a11yItems(audit);
  let docs = await repDocs(), doc = docs[key] || { snap: repSnap(audit), versions: [] };
  let cur = doc.versions[doc.versions.length - 1] || null;          // version chargée dans l'éditeur
  const ed = () => cur ? JSON.parse(JSON.stringify(cur.edits)) : { title: 'Rapport d’exécution — accessibilité', intro: '', conclusion: '', notes: {}, hidden: [] };
  const E = esc; let state = ed();
  const lock = () => cur && cur.status === 'final';
  const paint = () => `<div class="meta">${cur ? `Version chargée : <b>V${cur.v}</b> ${cur.status === 'final' ? '🔒 finale (verrouillée : enregistrer crée une nouvelle version dérivée)' : '✏ brouillon (modifiable)'}` : 'Nouveau rapport (aucune version enregistrée)'}${doc.versions.length ? ` · ${doc.versions.length} version(s)` : ''}</div>
    <label>Titre du rapport<input data-re="title" value="${E(state.title)}"></label>
    <label>Introduction (contexte, périmètre)<textarea data-re="intro" rows="3">${E(state.intro)}</textarea></label>
    <div class="meta" style="margin-top:6px"><b>Éléments</b> : décoche pour exclure du rapport, ajoute un commentaire.</div>
    <div style="max-height:260px;overflow:auto;border:1px solid var(--bd);border-radius:6px;padding:4px">${items.map(it => `<div data-rn="${it.n}" style="margin-bottom:6px"><label style="display:flex;gap:6px;font-weight:400"><input type="checkbox" data-re="inc" style="width:auto" ${(state.hidden || []).includes(it.n) ? '' : 'checked'}> <span><b>#${it.n}</b> ${E(it.rule)} <code style="font-size:11px">${E(it.sel)}</code></span></label><textarea data-re="note" rows="1" placeholder="Commentaire sur cet élément (facultatif)">${E((state.notes || {})[it.n] || '')}</textarea></div>`).join('')}</div>
    <label>Conclusion<textarea data-re="conclusion" rows="3">${E(state.conclusion)}</textarea></label>
    <div class="acts"><button class="primary" data-re="save">💾 Enregistrer (nouvelle version)</button><button data-re="final">🔒 Finaliser</button><button data-re="dl">⬇ Télécharger le HTML</button><button data-re="hist">🕘 Historique</button></div><div class="meta" data-rst></div><div data-rhist></div>`;
  const el = post(`<b>✏ Modifier le rapport HTML — accessibilité${focus ? ' (bloc ' + E(focus) + ')' : ''}</b><div data-rbody>${paint()}</div>`);
  if (!el || !el.querySelector) return el;
  const body = () => el.querySelector('[data-rbody]'), st = (t) => { const s = el.querySelector('[data-rst]'); if (s) s.textContent = t; };
  const read = () => {
    const b = body(); state.title = b.querySelector('[data-re=title]').value.trim(); state.intro = b.querySelector('[data-re=intro]').value; state.conclusion = b.querySelector('[data-re=conclusion]').value;
    state.notes = {}; state.hidden = [];
    b.querySelectorAll('[data-rn]').forEach(d => { const n = +d.dataset.rn, t = d.querySelector('[data-re=note]').value.trim(); if (t) state.notes[n] = t; if (!d.querySelector('[data-re=inc]').checked) state.hidden.push(n); });
  };
  const save = async (status) => {
    read(); docs = await repDocs(); doc = docs[key] || { snap: repSnap(audit), versions: [] };
    const v = Math.max(0, ...doc.versions.map(x => x.v)) + 1, rec = { v, at: new Date().toISOString(), status, edits: JSON.parse(JSON.stringify(state)), from: cur && cur.status === 'final' ? cur.v : 0 };   // dérivée de V(n) seulement si on part d'une version finale
    doc.versions.push(rec); if (doc.versions.length > REP_MAX_VERSIONS) { const i = doc.versions.findIndex(x => x.status !== 'final'); doc.versions.splice(i >= 0 ? i : 0, 1); }
    docs[key] = doc; await repPut(docs); cur = rec; return rec;
  };
  const html = (rec) => repBuildHtml(JSON.parse(JSON.stringify(doc.snap)), focus, rec.edits, rec);
  const name = (rec) => 'a11y-rapport-V' + rec.v + (rec.status === 'final' ? '-final' : '-brouillon') + '.html';
  el.addEventListener('click', async (ev) => {
    const b = ev.target.closest && ev.target.closest('[data-re],[data-rv]'); if (!b) return;
    try {
      if (b.dataset.rv) {   // historique : ⬇ télécharger / ✏ rouvrir
        const rec = doc.versions.find(x => x.v === +b.dataset.v); if (!rec) return;
        if (b.dataset.rv === 'dl') download(html(rec), name(rec), 'text/html');
        else { cur = rec; state = ed(); body().innerHTML = paint(); st(`V${rec.v} chargée${rec.status === 'final' ? ' (finale : un enregistrement créera une version dérivée)' : ''}.`); }
        return;
      }
      const k = b.dataset.re;
      if (k === 'save') { b.disabled = true; const rec = await save('draft'); body().innerHTML = paint(); st(`✔ Version V${rec.v} enregistrée (brouillon).`); }
      else if (k === 'final') { const rec = await save('final'); body().innerHTML = paint(); st(`🔒 V${rec.v} finalisée : verrouillée, téléchargement lancé.`); download(html(rec), name(rec), 'text/html'); }
      else if (k === 'dl') { read(); const rec = cur && JSON.stringify(cur.edits) === JSON.stringify(state) ? cur : { v: (cur ? cur.v : 0) + 1, status: 'draft', at: new Date().toISOString(), edits: state, from: 0 }; download(repBuildHtml(JSON.parse(JSON.stringify(doc.snap)), focus, rec.edits, rec), cur && rec === cur ? name(rec) : 'a11y-rapport-non-enregistre.html', 'text/html'); st(rec === cur ? '' : 'ℹ Téléchargé sans enregistrer (aucune version créée).'); }
      else if (k === 'hist') {
        docs = await repDocs(); doc = docs[key] || doc; const h = el.querySelector('[data-rhist]');
        h.innerHTML = doc.versions.length ? `<table style="width:100%;font-size:12px;border-collapse:collapse"><tr><th>Version</th><th>Statut</th><th>Date</th><th>Contenu</th><th></th></tr>${[...doc.versions].reverse().map(x => `<tr><td><b>V${x.v}</b>${x.from ? ' ← V' + x.from : ''}</td><td>${x.status === 'final' ? '🔒 finale' : '✏ brouillon'}</td><td>${E(new Date(x.at).toLocaleString((self.qaLoc ? self.qaLoc() : 'fr-FR')))}</td><td>${Object.keys(x.edits.notes || {}).length} commentaire(s) · ${(x.edits.hidden || []).length} exclu(s)</td><td><button data-rv="dl" data-v="${x.v}">⬇</button> <button data-rv="open" data-v="${x.v}">✏ ouvrir</button></td></tr>`).join('')}</table>` : '<div class="meta">Aucune version enregistrée.</div>';
      }
    } catch (e) { st('❌ ' + e.message); }
  });
  return el;
}
