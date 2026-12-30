// 🎯 Tracking ciblé : l'attendu vient d'un ticket Jira (lecture seule) et/ou d'une capture d'écran du plan de taggage.
// L'agent tracking joue le parcours, chaque envoi est vérifié et prouvé (envoi capturé + capture d'écran de la page),
// puis un comparatif « attendu ↔ exécution » permet de valider le ticket (procès-verbal) ou de créer un bug dans QA-ALM.
// Jira n'est jamais modifié : la validation produit un PV à joindre au ticket.

const TRK_PROOF_MAX = 6; // tickets dont les captures d'écran sont conservées

/** Réduit une capture d'écran (largeur max, JPEG) pour la garder en preuve sans saturer le stockage. */
async function trkShrink(dataUrl, maxW = 900, q = 0.6) {
  if (!dataUrl || !/^data:image\//.test(dataUrl)) return null;
  try {
    const img = await createImageBitmap(await (await fetch(dataUrl)).blob());
    const k = Math.min(1, maxW / img.width);
    const c = new OffscreenCanvas(Math.round(img.width * k), Math.round(img.height * k));
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    const b = await c.convertToBlob({ type: 'image/jpeg', quality: q });
    return await new Promise((res) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.onerror = () => res(dataUrl); fr.readAsDataURL(b); });
  } catch (_) { return dataUrl.length < 400000 ? dataUrl : null; }
}

/** Captures d'écran de preuve, mémorisées à part (les dernières seulement). */
async function trkProofShotsSave(key, rows, expectedShot) {
  try {
    const all = (await chrome.storage.local.get('trkProofShots')).trkProofShots || {};
    all[key] = { at: new Date().toISOString(), shots: rows.map(r => (r.proof && r.proof.shot) || null), expected: expectedShot || null };
    const keys = Object.keys(all).sort((a, b) => String(all[b].at).localeCompare(String(all[a].at))).slice(0, TRK_PROOF_MAX);
    await chrome.storage.local.set({ trkProofShots: Object.fromEntries(keys.map(k => [k, all[k]])) });
  } catch (_) { /* stockage plein : les preuves restent dans le rapport téléchargé */ }
}
const trkLight = (rows) => rows.map(r => ({ ...r, proof: r.proof ? { ...r.proof, shot: r.proof.shot ? '(capture conservée à part)' : null } : null }));

// ---------- Lecture de l'attendu depuis une capture d'écran (IA, vision) ----------
const TRK_SHOT_SYSTEM = `Tu lis une capture d'écran d'un plan de taggage, d'une spécification de tracking ou d'un ticket.
Extrais UNIQUEMENT les événements de mesure attendus qui y sont écrits, sans rien inventer ni compléter.
Réponds en JSON strict : {"events":[{"vendor":"GA4|GTM|Meta|TikTok|Adobe|…(vide si non précisé)","event":"nom_exact","params":{"clé":"valeur exacte"}}],"note":"ce qui est illisible ou ambigu"}.
Si une valeur n'est pas écrite (ex. un prix variable), n'ajoute pas le paramètre. Si aucun événement n'est lisible, renvoie {"events":[],"note":"…"}.`;
async function trkReadExpectedShot(dataUrl, hint) {
  const m = String(dataUrl).match(/^data:([^;]+);base64,(.+)$/);
  if (!m) throw new Error('image illisible');
  const raw = await callLLM(TRK_SHOT_SYSTEM, [{ role: 'user', content: [{ type: 'text', text: 'Capture de l’attendu du tracking.' + (hint ? ' Précision du testeur : ' + hint : '') }, { type: 'image', mime: m[1], data: m[2] }] }], { maxTokens: 2000 });
  const j = parseJSON(raw) || {};
  const plan = (Array.isArray(j.events) ? j.events : []).filter(x => x && x.event).map(x => {
    const params = {}; Object.entries(x.params && typeof x.params === 'object' ? x.params : {}).forEach(([k, v]) => { if (v !== '' && v != null) params[String(k)] = String(v); });
    return { vendor: x.vendor ? trkVendorOf(x.vendor) : '', event: String(x.event).trim(), params, source: 'capture de l’attendu', fromShot: true };
  });
  return { plan, note: j.note || '' };
}

// ---------- Exécution d'une cible (ticket et/ou capture) ----------
/**
 * L'agent tracking joue la cible sur l'onglet actif, vérifie chaque envoi, et affiche le comparatif avec preuves et décision.
 * target = { key, summary, story?, plan, source, url?, expectedShot? }
 */
async function trkRunTarget(target, onDone) {
  if (typeof run !== 'undefined' && run) { add('err', '🏷 Une exécution est déjà en cours : attends sa fin ou ⏹ Stop.'); return null; }
  const fullPlan = target.plan || [];
  if (!fullPlan.length) { add('err', '🏷 ' + target.key + ' : aucun événement attendu. Ajoute les contrôles (ticket, capture de l’attendu ou ➕), puis ▶ Exécuter.'); return null; }
  // Filtre « Traceurs à tester » du ciblé : les événements d'un traceur décoché ne sont ni exécutés ni comparés
  const vendLbl = TRK_VENDORS.filter(v => trkTgVendSel.has(v));
  if (!vendLbl.length) { add('err', '🏷 Coche au moins un traceur dans « Traceurs à tester ».'); return null; }
  const plan = fullPlan.filter(p => !p.vendor || trkTgVendOk(p.vendor));
  if (!plan.length) { add('err', '🏷 ' + target.key + ' : tous les événements attendus portent sur des traceurs décochés dans « Traceurs à tester ».'); return null; }
  let tab = null; try { tab = await getTab(); } catch (_) { /* onglet inconnu */ }
  const startUrl = tab && /^https?:/.test(tab.url || '') ? tab.url : '';
  if (!startUrl) { add('err', '🏷 Ouvre d’abord la page du site à tester dans l’onglet actif (http/https), puis ▶ Exécuter.'); return null; }
  const story = target.story || { summary: target.summary || '', description: plan.map(p => p.source || p.event).join('\n') };
  const t = trkTicketCase({ key: target.key, summary: target.summary }, story, plan, startUrl);
  const suite = { stories: [{ key: target.key, summary: target.summary || '', url: target.url || '' }], testCases: [t] };
  const p = caseToPlan(t, suite); p.wantsTracking = true; p.trackPlan = plan;
  add('sys', `🏷 Agent tracking : exécution de ${target.key} sur « ${tab.title || startUrl} » — ${plan.length} contrôle(s) : ${plan.map(x => x.event).join(', ')}.`);
  if (vendLbl.length < TRK_VENDORS.length) add('sys', `🎯 Traceurs testés : ${vendLbl.join(', ')}${fullPlan.length > plan.length ? ` · ${fullPlan.length - plan.length} événement(s) d’un traceur décoché non testé(s)` : ''}.`);
  trkTgRun = true;
  let r = null; try { r = await execute(p, renderPlan(p, false)); } finally { trkTgRun = false; }
  if (!r) return null;
  const tested = trkRowsFromRun(plan, r);
  const rows = fullPlan.map(x => plan.includes(x) ? tested[plan.indexOf(x)] : trkUntestedRow(x));
  await trkSaveResult(target, rows, { source: 'exécution', verdict: r.verdict, startedAt: r.startedAt, pageUrl: startUrl });
  const since = Date.parse(r.startedAt) - 2000;
  const hits = trkTargetHits(fullPlan, (typeof trkDbgEvents !== 'undefined' ? trkDbgEvents : []).filter(e => e.t >= since)).slice(-200); // seulement les événements demandés
  trkVerdictCard(target, rows, { run: r, pageUrl: startUrl, mode: 'exécution', hits }, onDone);
  if (onDone) onDone();
  return { rows, run: r };
}

/** Enregistre le résultat (sans les images) et les captures de preuve (à part). */
async function trkSaveResult(target, rows, meta) {
  const all = await trkStore('trkTicketResults', {});
  const prev = all[target.key] || {};
  all[target.key] = { ...prev, at: new Date().toISOString(), rows: trkLight(rows), summary: trkResultSummary(rows), extra: (target.plan || []).filter(x => x.manual), ...meta, decision: null, edits: null,
    bug: prev.bug || (prev.decision && prev.decision.type === 'bug' && prev.decision.bugId ? { id: prev.decision.bugId, at: prev.decision.at } : null), retests: prev.retests || [],
    demand: { summary: target.summary || '', source: target.source || '', url: target.url || '', targeted: true } };
  await trkSet({ trkTicketResults: all });
  await trkProofShotsSave(target.key, rows, target.expectedShot);
}

// ---------- Comparatif attendu ↔ exécution, preuves et décision ----------
const trkHm = (t) => { try { return new Date(t).toLocaleTimeString((self.qaLoc ? self.qaLoc() : 'fr-FR')); } catch (_) { return ''; } };
function trkParamsHtml(ps, hl) {
  const e = Object.entries(ps || {}); if (!e.length) return '<span class="meta">aucun paramètre</span>';
  return e.slice(0, 30).map(([k, v]) => `<div style="word-break:break-all${hl && hl.has(k) ? ';background:#fef3c7' : ''}"><b>${trkEsc(k)}</b>=${trkEsc(String(v).slice(0, 160))}</div>`).join('');
}
/** Tableau comparatif (HTML autonome, réutilisé dans le panneau et dans le rapport de preuve). */
/** Colonnes du comparatif (le rapport peut les renommer, masquer, ou en ajouter de libres). */
const TRK_COLS = [['num', '#'], ['expect', 'Attendu (demande)'], ['got', 'Capturé à l’exécution (preuve)'], ['gap', 'Écart'], ['status', 'Statut'], ['shot', 'Capture de la page']];
function trkColsOf(cfg, withShots) {
  cfg = cfg || {}; const hide = new Set(cfg.hide || []), lab = cfg.labels || {};
  return TRK_COLS.filter(([k]) => k !== 'shot' || withShots).concat((cfg.custom || []).map(c => [c.id, c.label, true]))
    .filter(([k]) => !hide.has(k)).map(([k, l, custom]) => ({ k, label: lab[k] || l, custom: !!custom }));
}
function trkCompareTableHtml(rows, withShots, cfg) {
  const cols = trkColsOf(cfg, withShots);
  const head = TRK_TH(cols.map(c => c.label));
  const body = rows.map((r, i) => {
    const pr = r.proof || {}, raw = pr.raw;
    const cell = {
      num: () => TRK_TD(String(i + 1) + (r.validated ? ' <span title="Constat validé par la testeuse">✔</span>' : '')),
      expect: () => TRK_TD(`<b>${trkEsc(r.event)}</b>${r.vendor ? ' · ' + trkEsc(r.vendor) : ''}<div style="margin-top:2px">${trkParamsHtml(r.params)}</div>${r.source ? `<div class="meta" style="margin-top:2px">Source : ${trkEsc(String(r.source).slice(0, 180))}</div>` : ''}`),
      got: () => { const keys = new Set([...(pr.diffs || []).map(d => d.k)]);
        return TRK_TD(raw ? (typeof trkHitHtml === 'function' ? trkHitHtml(raw, { hl: new Set([...keys, ...Object.keys(r.params || {})]), open: withShots === 'open' }) : `<b>${trkEsc(raw.event)}</b> · ${trkEsc(raw.vendor)}`)
          : `<span style="color:#e31e24">Aucun envoi « ${trkEsc(r.event)} »</span>${pr.seen && pr.seen.length ? `<div class="meta">Envois vus : ${trkEsc(pr.seen.join(', '))}</div>` : ''}`); },
      gap: () => TRK_TD(r.gapText != null && r.gapText !== '' ? trkEsc(r.gapText) + (r.note ? `<div class="meta">✏ ${trkEsc(r.note)}</div>` : '') : ((pr.diffs && pr.diffs.length) ? pr.diffs.map(d => `<div><b>${trkEsc(d.k)}</b> : attendu « ${trkEsc(d.v)} », reçu « ${trkEsc(d.got)} »</div>`).join('') : (r.statut === 'OK' && !r.note ? '—' : trkEsc(r.detail || '')))),
      status: () => TRK_TD('<b style="color:' + (TRK_ST[r.statut] || '#6b6b6b') + '">' + trkEsc(r.statut) + '</b>' + (r.edited ? '<div class="meta">✏ modifié</div>' : ''), 'white-space:nowrap'),
      shot: () => TRK_TD(pr.shot && /^data:image\//.test(pr.shot) ? `<img src="${String(pr.shot).replace(/[^A-Za-z0-9+\/=:;,.\-]/g, '')}" alt="Page au moment de la vérification" style="max-width:220px;border:1px solid #ddd;border-radius:4px">` : '<span class="meta">—</span>')
    };
    return '<tr>' + cols.map(c => c.custom ? TRK_TD(trkEsc(((r.cx || {})[c.k]) || '')) : cell[c.k]()).join('') + '</tr>';
  }).join('');
  return '<table style="width:100%;border-collapse:collapse;font-size:12px;margin:6px 0">' + head + body + '</table>';
}
/** Rapport de preuve autonome (HTML) : demande, comparatif, envois capturés, captures d'écran, décision. */
/** Applique les modifications de la testeuse aux constats : statut, note, écart réécrit, constat validé, colonnes libres, lignes supprimées. */
function trkApplyEdits(rows, edits) {
  if (!edits || !edits.rows) return rows;
  return rows.map((r, i) => { const e = edits.rows[i]; if (!e) return { ...r, _i: i }; if (e.deleted) return null;
    return { ...r, _i: i, event: e.event || r.event, statut: e.statut || r.statut, note: e.note || '', gapText: e.gap != null ? e.gap : r.gapText, validated: !!e.validated, cx: e.cx || r.cx,
      detail: [r.detail, e.note ? '✏ Note de recette : ' + e.note : ''].filter(Boolean).join(' · '), edited: !!(e.statut && e.statut !== r.statut) || !!e.note || e.gap != null || !!(e.event && e.event !== r.event) };
  }).filter(Boolean);
}
function trkProofHtml(target, rows, meta, decision, extra = {}) {
  rows = trkApplyEdits(rows, extra.edits); decision = (extra.edits && extra.edits.decision) || decision;
  const s = trkResultSummary(rows), v = trkVerdict(s);
  const when = new Date().toLocaleString((self.qaLoc ? self.qaLoc() : 'fr-FR'));
  const dec = decision === 'validé' ? '<p style="font-size:16px;color:#15803d"><b>✅ Ticket validé : tous les envois attendus sont conformes.</b></p>'
    : decision === 'bug' ? '<p style="font-size:16px;color:#e31e24"><b>🐞 Ticket non conforme : bug créé dans QA-ALM.</b></p>'
    : decision === 'corrigé' ? `<p style="font-size:16px;color:#15803d"><b>✅ Re-test conforme : le bug ${trkEsc((extra.bug && extra.bug.id) || '')} est validé comme corrigé, ticket validé.</b></p>`
    : decision === 'toujours KO' ? `<p style="font-size:16px;color:#e31e24"><b>❌ Re-test non conforme : le bug ${trkEsc((extra.bug && extra.bug.id) || '')} n’est pas validé (toujours présent), ticket non validé.</b></p>` : '';
  const retH = (extra.retests || []).length ? `<h2 style="font-size:15px">Vérifications du bug ${trkEsc((extra.bug && extra.bug.id) || '')}</h2><table><tr><th>Date</th><th>Résultat</th><th>Détail</th></tr>${extra.retests.map(x => `<tr><td>${trkEsc(new Date(x.at).toLocaleString((self.qaLoc ? self.qaLoc() : 'fr-FR')))}</td><td><b style="color:${x.ok ? '#15803d' : '#e31e24'}">${x.ok ? '✅ corrigé' : '❌ toujours présent'}</b></td><td>${trkEsc(x.detail || '')}</td></tr>`).join('')}</table>` : '';
  const comH = extra.edits && extra.edits.comment ? `<h2 style="font-size:15px">Commentaire de recette</h2><p style="white-space:pre-wrap;background:#fffbeb;border-left:4px solid #d97706;padding:8px">${trkEsc(extra.edits.comment)}</p>` : '';
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Preuve tracking ${trkEsc(target.key)}</title>
<style>body{font:13px system-ui,Segoe UI,Arial;margin:24px;color:#222}h1{font-size:20px}table{border-collapse:collapse;width:100%}th,td{border-bottom:1px solid #ddd;padding:6px;text-align:left;vertical-align:top}th{border-bottom:2px solid #999}.meta{color:#6b6b6b;font-size:11.5px}details summary{cursor:pointer}</style></head><body>
<h1>🏷 Preuve de recette tracking — ${trkEsc(target.key)}</h1>
<p><b>${trkEsc(target.summary || '')}</b><br><span class="meta">Source de l’attendu : ${trkEsc(target.source || '')}${target.url ? ' · <a href="' + trkEsc(target.url) + '">' + trkEsc(target.url) + '</a>' : ''} · Page testée : ${trkEsc((meta && meta.pageUrl) || '')} · ${trkEsc(when)} · QA007 (lecture seule Jira)</span></p>
${dec}${comH}${retH}${extra.edits ? '<p class="meta">✏ Rapport modifié par la testeuse le ' + trkEsc(new Date(extra.edits.at || Date.now()).toLocaleString((self.qaLoc ? self.qaLoc() : 'fr-FR'))) + ' (constats, colonnes ou statuts ajustés, signalés dans le comparatif).</p>' : ''}<p><b>Résultat : <span style="color:${v.color}">${trkEsc(v.txt)}</span></b> — ${s.ok} OK · ${s.ecart} écart(s) · ${s.absent} absent(s) · ${s.todo} non exécuté(s)${s.untested ? ` · ${s.untested} non testé(s) (traceur décoché)` : ''} / ${s.total}</p>
${target.expectedShot ? `<h2 style="font-size:15px">Attendu (capture fournie)</h2><img src="${target.expectedShot}" style="max-width:100%;border:1px solid #ddd">` : ''}
${target.story && target.story.description ? `<h2 style="font-size:15px">Demande du ticket</h2><pre style="white-space:pre-wrap;background:#f7f7f7;padding:8px;border-radius:6px">${trkEsc(String(target.story.description).slice(0, 4000))}</pre>` : ''}
<h2 style="font-size:15px">Comparatif attendu ↔ exécution</h2>${trkCompareTableHtml(rows, 'open', extra.edits && extra.edits.cols)}
${meta && meta.hits && meta.hits.length && typeof trkHitHtml === 'function' ? `<h2 style="font-size:15px">Envois capturés des événements demandés pendant le test — vue Analytics Debugger (${meta.hits.length})</h2>` + trkHitsByPage(meta.hits, true) : ''}
<h2 style="font-size:15px">Envois capturés (données brutes)</h2><pre style="white-space:pre-wrap;font-size:11px;background:#f7f7f7;padding:8px;border-radius:6px">${trkEsc(JSON.stringify(rows.map(r => ({ attendu: { event: r.event, vendor: r.vendor, params: r.params }, statut: r.statut, capture: r.proof && r.proof.raw })), null, 2))}</pre>
<p class="meta">Détecté par QA007. Les envois sont lus dans la page (dataLayer, gtag, requêtes vers les traceurs) ; à confirmer au besoin dans l’outil d’analytics.</p></body></html>`;
}

/** Envois groupés par page (blocs Analytics Debugger). */
function trkHitsByPage(hits, open) {
  const groups = new Map(); hits.forEach(e => { const k = trkPageKey(e.page || ''); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(e); });
  return [...groups].map(([pg, list]) => `<div style="font-weight:600;font-size:12px;margin-top:6px;padding:3px 6px;background:#f6f6f7;border-radius:4px;word-break:break-all">📄 ${trkEsc(pg || 'page inconnue')} — ${list.length} envoi(s)</div>` + list.map(e => trkHitHtml(e, { open })).join('')).join('');
}
/** Carte de résultat : comparatif avec preuves, puis décision (valider le ticket / créer un bug / rapport). */
function trkVerdictCard(target, rows, meta, onDone) {
  const s = trkResultSummary(rows), v = trkVerdict(s);
  const allOk = s.total > 0 && s.ok === s.total;
  const el = add('bot', `<b>🎯 Tracking ${trkEsc(target.key)} — comparatif attendu ↔ ${meta && meta.mode === 'capture' ? 'capture en cours' : 'exécution'}</b> <span class="meta">${trkEsc(target.summary || '')}</span>
    <div data-tv="sum"><b style="color:${v.color}">${trkEsc(v.txt)}</b> <span class="meta">· ${s.ok} OK · ${s.ecart} écart(s) · ${s.absent} absent(s) · ${s.todo} non exécuté(s)${s.untested ? ` · ${s.untested} non testé(s) (traceur décoché)` : ''} — source : ${trkEsc(target.source || '')}</span></div>
    <div data-tv="table">${trkCompareTableHtml(rows, true)}</div>
    ${meta && meta.hits && meta.hits.length && typeof trkHitHtml === 'function' ? `<details style="margin:6px 0"><summary style="cursor:pointer"><b>🐞 Envois capturés des événements demandés (${meta.hits.length})</b> <span class="meta">— vue Analytics Debugger</span></summary>${trkHitsByPage(meta.hits, false)}</details>` : ''}
    <div class="acts"><button class="primary" data-tv="ok" ${allOk ? '' : 'disabled title="Validation possible seulement si tous les envois attendus sont conformes"'}>✅ Valider le ticket (PV)</button><button class="danger" data-tv="bug" ${allOk ? 'disabled title="Aucun écart : rien à signaler"' : ''}>🐞 Créer un bug avec les preuves</button><button data-tv="rep">⬇ Rapport de preuve (HTML)</button><button data-tv="edit" title="Avant de valider : relire chaque constat (valider, corriger le statut ou l’écart, supprimer), éditer, renommer, masquer ou ajouter des colonnes du rapport">✏ Valider / modifier les constats</button><button data-tv="copy" title="Rapport en blocs modifiables, avec images, à copier-coller dans Jira, Confluence, un e-mail ou Word">📋 Rapport à copier-coller</button></div>
    <div data-tv="copybox"></div>
    <div data-tv="retest"></div><div data-tv="editor"></div>
    <div class="meta" data-tv="msg">Jira reste en lecture seule : la validation produit un procès-verbal à joindre au ticket ; le bug est créé dans QA-ALM avec la référence du ticket.</div>`, true);
  const msg = el.querySelector('[data-tv=msg]');
  const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
  const decide = async (d, bugId) => { const all = await trkStore('trkTicketResults', {}); if (all[target.key]) { all[target.key].decision = { type: d, at: new Date().toISOString(), ...(bugId ? { bugId } : {}) }; if (bugId) all[target.key].bug = { id: bugId, at: new Date().toISOString() }; await trkSet({ trkTicketResults: all }); } };
  const entry = async () => (await trkStore('trkTicketResults', {}))[target.key] || {};
  const ext = async () => { const e = await entry(); return { edits: e.edits || null, retests: e.retests || [], bug: e.bug || null }; };
  // 🔁 Vérification du bug créé lors d'une non-validation précédente : corrigé (bug validé) ou toujours présent (bug non validé), rapport mis à jour
  (async () => {
    const e = await entry(); const box = el.querySelector('[data-tv=retest]');
    if (!box || !e.bug || !e.bug.id || meta.fromHistory || s.total === 0 || (e.decision && e.decision.bugId === e.bug.id && e.decision.type === 'bug' && Date.parse(e.decision.at) > Date.parse(e.at || 0))) return;
    let d = null; try { const { almProject } = await chrome.storage.local.get('almProject'); d = ((almProject && almProject.defects) || []).find(x => x.id === e.bug.id) || null; } catch (_) { d = null; }
    if (d && /Fermée/.test(d.status || '')) return;
    const ko = rows.filter(r => r.statut !== 'OK' && r.statut !== 'Non testé');
    box.innerHTML = `<div class="trk-retest ${allOk ? 'ok' : 'ko'}"><b>🔁 Vérification du bug ${trkEsc(e.bug.id)}</b>${d ? ` <span class="meta">(QA-ALM : ${trkEsc(d.status || 'Ouverte')})</span>` : ''}
      <div>${allOk ? '✅ Le re-test est conforme : le bug peut être validé comme corrigé et le ticket validé.' : `❌ Le re-test n’est pas conforme : le bug n’est pas validé (toujours présent) — ${ko.map(r => trkEsc(r.event + ' ' + r.statut.toLowerCase())).join(', ')}.`}</div>
      <div class="acts">${allOk ? '<button class="primary" data-tv="fixed">✅ Valider la correction du bug et mettre à jour le rapport</button>' : '<button class="danger" data-tv="still">❌ Bug non validé : mettre à jour le bug et le rapport</button>'}</div></div>`;
    const apply = async (ok, btn) => {
      btn.disabled = true;
      const detail = ok ? 'tous les envois attendus conformes' : ko.map(r => `${r.event} : ${r.statut}${r.detail ? ' — ' + r.detail : ''}`).join(' ; ');
      const all = await trkStore('trkTicketResults', {}); const cur = all[target.key] || {};
      cur.retests = [...(cur.retests || []), { at: new Date().toISOString(), ok, detail: detail.slice(0, 500) }];
      cur.decision = { type: ok ? 'corrigé' : 'toujours KO', at: new Date().toISOString(), bugId: e.bug.id };
      all[target.key] = cur; await trkSet({ trkTicketResults: all });
      try {
        const { almProject } = await chrome.storage.local.get('almProject'); const def = almProject && (almProject.defects || []).find(x => x.id === e.bug.id);
        if (def) { if (ok) def.status = 'Corrigée'; else if (/Corrigée/.test(def.status || '')) def.status = 'Ouverte'; def.desc = (def.desc || '') + `\n\n🔁 Re-test du ${new Date().toLocaleString((self.qaLoc ? self.qaLoc() : 'fr-FR'))} : ${ok ? 'conforme, correction validée' : 'toujours non conforme (' + detail.slice(0, 300) + ')'}.`; await chrome.storage.local.set({ almProject }); }
      } catch (_) { /* QA-ALM indisponible : le rapport garde la vérification */ }
      download(trkProofHtml(target, rows, meta, ok ? 'corrigé' : 'toujours KO', await ext()), `preuve-tracking-${target.key}-retest-${stamp}.html`, 'text/html');
      msg.innerHTML = ok ? `✅ <b>Bug ${trkEsc(e.bug.id)} validé comme corrigé</b> (QA-ALM : Corrigée) ; rapport mis à jour et téléchargé (historique des vérifications).` : `❌ <b>Bug ${trkEsc(e.bug.id)} non validé</b> : il reste ouvert dans QA-ALM avec le résultat du re-test ; rapport mis à jour et téléchargé.`;
      if (onDone) onDone();
    };
    const bf = box.querySelector('[data-tv=fixed]'), bs = box.querySelector('[data-tv=still]');
    if (bf) bf.onclick = (ev) => apply(true, ev.currentTarget); if (bs) bs.onclick = (ev) => apply(false, ev.currentTarget);
    const bugBtn = el.querySelector('[data-tv=bug]'); if (bugBtn && !allOk) { bugBtn.disabled = true; bugBtn.title = `Un bug existe déjà pour ce ticket (${e.bug.id}) : utilise la vérification ci-dessus`; }
  })();
  // ✏ Valider / modifier les constats avant validation : par constat (valider, statut, écart, note, supprimer) et colonnes du rapport (renommer, masquer, ajouter, supprimer)
  const curRows = async () => trkApplyEdits(rows, (await ext()).edits);
  const refreshCard = async () => {
    const e = (await ext()).edits; const R2 = trkApplyEdits(rows, e); const s2 = trkResultSummary(R2), v2 = trkVerdict(s2); const ok2 = s2.total > 0 && s2.ok === s2.total;
    el.querySelector('[data-tv=table]').innerHTML = trkCompareTableHtml(R2, true, e && e.cols);
    el.querySelector('[data-tv=sum]').innerHTML = `<b style="color:${v2.color}">${trkEsc(v2.txt)}</b> <span class="meta">· ${s2.ok} OK · ${s2.ecart} écart(s) · ${s2.absent} absent(s) · ${s2.todo} non exécuté(s)${e ? ' · ✏ constats modifiés' : ''} — source : ${trkEsc(target.source || '')}</span>`;
    const bo = el.querySelector('[data-tv=ok]'), bb = el.querySelector('[data-tv=bug]');
    if (bo && !bo.dataset.done) { bo.disabled = !ok2; bo.title = ok2 ? '' : 'Validation possible seulement si tous les constats sont conformes'; }
    if (bb && !bb.dataset.done && !bb.title.startsWith('Un bug existe')) { bb.disabled = ok2; bb.title = ok2 ? 'Aucun écart : rien à signaler' : ''; }
  };
  el.querySelector('[data-tv=edit]').onclick = async () => {
    const ed = el.querySelector('[data-tv=editor]'); if (ed.innerHTML) { ed.innerHTML = ''; return; }
    const saved = (await ext()).edits;
    const st = saved ? JSON.parse(JSON.stringify(saved)) : { rows: {}, comment: '', decision: '', cols: {} };
    st.rows = st.rows || {}; st.cols = st.cols || {}; st.cols.hide = st.cols.hide || []; st.cols.labels = st.cols.labels || {}; st.cols.custom = st.cols.custom || [];
    const STS = ['OK', 'Écart', 'Absent', 'À vérifier', 'Non exécuté', 'Non testé'];
    const autoGap = (r) => (r.proof && r.proof.diffs && r.proof.diffs.length) ? r.proof.diffs.map(d => `${d.k} : attendu « ${d.v} », reçu « ${d.got} »`).join(' ; ') : (r.statut === 'OK' ? '' : (r.detail || ''));
    const collect = () => {
      ed.querySelectorAll('[data-tve-r]').forEach(tr => { const i = +tr.dataset.tveR; const g = (k) => tr.querySelector(`[data-f=${k}]`); const o = st.rows[i] = st.rows[i] || {};
        o.validated = g('val').checked; o.statut = g('st').value; o.event = g('ev').value.trim(); o.note = g('note').value.trim(); const gp = g('gap').value; o.gap = gp.trim() === autoGap(rows[i]).trim() ? null : gp;
        o.cx = {}; tr.querySelectorAll('[data-cx]').forEach(x => { if (x.value.trim()) o.cx[x.dataset.cx] = x.value.trim(); }); });
      ed.querySelectorAll('[data-tve-c]').forEach(c => { const k = c.dataset.tveC; const show = c.querySelector('[data-f=show]'), lab = c.querySelector('[data-f=lab]');
        if (show) { st.cols.hide = st.cols.hide.filter(x => x !== k); if (!show.checked) st.cols.hide.push(k); }
        const cu = st.cols.custom.find(x => x.id === k); if (cu) cu.label = lab.value.trim() || cu.label; else if (lab) { const def = (TRK_COLS.find(x => x[0] === k) || [])[1]; if (lab.value.trim() && lab.value.trim() !== def) st.cols.labels[k] = lab.value.trim(); else delete st.cols.labels[k]; } });
      st.comment = ed.querySelector('[data-tve=com]').value.trim(); st.decision = ed.querySelector('[data-tve=dec]').value;
    };
    const draw = () => {
      const cust = st.cols.custom;
      ed.innerHTML = `<div class="trk-edit"><b>✏ Valider et modifier les constats</b> <span class="meta">— avant validation du ticket ; les changements sont signalés dans le rapport (« modifié par la testeuse »)</span>
      <div style="overflow:auto"><table class="trk-edtab" style="width:100%;font-size:12px;border-collapse:collapse"><tr><th title="Constat relu et validé">✔</th><th>Événement</th><th>Statut</th><th>Écart / constat</th><th>Note</th>${cust.map(c => `<th>${trkEsc(c.label)}</th>`).join('')}<th></th></tr>
      ${rows.map((r, i) => { const o = st.rows[i] || {}; const del = !!o.deleted; return `<tr data-tve-r="${i}" class="${del ? 'trk-del' : ''}"><td><input type="checkbox" data-f="val" ${o.validated ? 'checked' : ''} aria-label="Constat ${i + 1} validé"></td>
        <td><input data-f="ev" value="${trkEsc(o.event || r.event)}" style="width:110px"></td>
        <td><select data-f="st">${STS.map(x => `<option ${(o.statut || r.statut) === x ? 'selected' : ''}>${x}</option>`).join('')}</select></td>
        <td><textarea data-f="gap" rows="2" style="width:100%;min-width:140px">${trkEsc(o.gap != null ? o.gap : autoGap(r))}</textarea></td>
        <td><input data-f="note" value="${trkEsc(o.note || '')}" placeholder="Note de recette" style="width:100%;min-width:100px"></td>
        ${cust.map(c => `<td><input data-cx="${trkEsc(c.id)}" value="${trkEsc(((o.cx || {})[c.id]) || '')}" style="width:100%;min-width:80px"></td>`).join('')}
        <td><button type="button" class="trk-bin" data-tve-del="${i}" title="${del ? 'Rétablir ce constat' : 'Supprimer ce constat du rapport'}" aria-label="${del ? 'Rétablir' : 'Supprimer'} le constat ${i + 1}">${del ? '↺' : '🗑'}</button></td></tr>`; }).join('')}</table></div>
      <div class="acts"><button type="button" data-tve="valall">✔ Tout valider</button></div>
      <fieldset style="margin:6px 0;border:1px solid var(--bd);border-radius:8px"><legend><b>Colonnes du rapport</b> <span class="meta">— afficher, renommer, ajouter ou supprimer</span></legend>
        ${TRK_COLS.map(([k, l]) => `<div data-tve-c="${k}" class="acts" style="align-items:center;margin:2px 0"><label class="c"><input type="checkbox" data-f="show" ${st.cols.hide.includes(k) ? '' : 'checked'}> afficher</label><input data-f="lab" value="${trkEsc(st.cols.labels[k] || l)}" aria-label="Titre de la colonne ${trkEsc(l)}" style="flex:1"></div>`).join('')}
        ${cust.map(c => `<div data-tve-c="${trkEsc(c.id)}" class="acts" style="align-items:center;margin:2px 0"><span class="meta">colonne libre</span><input data-f="lab" value="${trkEsc(c.label)}" style="flex:1"><button type="button" class="trk-bin" data-tve-cdel="${trkEsc(c.id)}" title="Supprimer cette colonne" aria-label="Supprimer la colonne ${trkEsc(c.label)}">🗑</button></div>`).join('')}
        <div class="acts" style="align-items:center"><input data-tve="newcol" placeholder="Nouvelle colonne (ex. Commentaire PO, Ticket lié)" style="flex:1"><button type="button" data-tve="addcol">➕ Ajouter la colonne</button></div></fieldset>
      <label>Commentaire de recette<textarea data-tve="com" rows="3" style="width:100%">${trkEsc(st.comment || '')}</textarea></label>
      <label>Décision affichée dans le rapport<select data-tve="dec"><option value="">— selon le résultat —</option>${[['validé', 'Ticket validé'], ['bug', 'Ticket non conforme (bug)'], ['corrigé', 'Bug corrigé (re-test conforme)'], ['toujours KO', 'Bug toujours présent']].map(([v, l]) => `<option value="${v}" ${st.decision === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      <div class="acts"><button class="primary" data-tve="apply">💾 Appliquer aux constats</button><button data-tve="save">⬇ Appliquer et télécharger le rapport</button><button data-tve="reset">↺ Annuler les modifications</button></div></div>`;
    };
    const store = async () => {
      collect(); const ed2 = { ...st, at: new Date().toISOString() };
      Object.keys(ed2.rows).forEach(i => { const o = ed2.rows[i], r = rows[i]; if (!o.deleted && !o.validated && o.statut === r.statut && !o.note && o.gap == null && (!o.event || o.event === r.event) && !Object.keys(o.cx || {}).length) delete ed2.rows[i]; });
      const all = await trkStore('trkTicketResults', {}); if (all[target.key]) { all[target.key].edits = ed2; await trkSet({ trkTicketResults: all }); }
      await refreshCard(); return ed2;
    };
    ed.onclick = async (ev) => { // une seule fois, même si l'éditeur est rouvert
      const b = ev.target.closest('button'); if (!b) return;
      if (b.dataset.tveDel != null) { collect(); const o = st.rows[b.dataset.tveDel] = st.rows[b.dataset.tveDel] || {}; o.deleted = !o.deleted; draw(); return; }
      if (b.dataset.tveCdel) { collect(); st.cols.custom = st.cols.custom.filter(c => c.id !== b.dataset.tveCdel); Object.values(st.rows).forEach(o => { if (o.cx) delete o.cx[b.dataset.tveCdel]; }); draw(); return; }
      const k = b.dataset.tve;
      if (k === 'addcol') { collect(); const n = ed.querySelector('[data-tve=newcol]').value.trim(); if (!n) return; st.cols.custom.push({ id: 'c' + Date.now().toString(36), label: n.slice(0, 60) }); draw(); return; }
      if (k === 'valall') { ed.querySelectorAll('[data-f=val]').forEach(x => { x.checked = true; }); return; }
      if (k === 'apply') { await store(); msg.innerHTML = '💾 Constats mis à jour : le comparatif et les boutons de validation en tiennent compte, les rapports suivants aussi.'; return; }
      if (k === 'save') { const ed2 = await store(); download(trkProofHtml(target, rows, meta, null, { ...(await ext()), edits: ed2 }), `preuve-tracking-${target.key}-modifie-${stamp}.html`, 'text/html'); msg.innerHTML = '✏ Rapport modifié enregistré et téléchargé : les prochains rapports de ce ticket reprennent ces modifications.'; return; }
      if (k === 'reset') { const all = await trkStore('trkTicketResults', {}); if (all[target.key]) { all[target.key].edits = null; await trkSet({ trkTicketResults: all }); } ed.innerHTML = ''; await refreshCard(); msg.textContent = '↺ Modifications des constats annulées.'; }
    };
    draw();
  };
  // 📋 Rapport à copier-coller : blocs modifiables avec images (HTML en styles en ligne), copiés en HTML + texte
  el.querySelector('[data-tv=copy]').onclick = async () => {
    const box = el.querySelector('[data-tv=copybox]'); if (box.innerHTML) { box.innerHTML = ''; return; }
    const x = await ext(); const R2 = trkApplyEdits(rows, x.edits);
    const shots = await (async () => { try { const a = (await chrome.storage.local.get('trkProofShots')).trkProofShots || {}; return a[target.key] || null; } catch (_) { return null; } })();
    if (typeof copyBlockOpen === 'function') copyBlockOpen(box, trkCopyBlockHtml(target, R2, meta, x, shots), 'Rapport tracking ' + target.key);
  };
  if ((meta && !meta.fromHistory)) refreshCard().catch(() => {});
  el.querySelector('[data-tv=rep]').onclick = async () => download(trkProofHtml(target, rows, meta, null, await ext()), `preuve-tracking-${target.key}-${stamp}.html`, 'text/html');
  el.querySelector('[data-tv=ok]').onclick = async (ev) => {
    ev.currentTarget.disabled = true; ev.currentTarget.dataset.done = '1';
    download(trkProofHtml(target, rows, meta, 'validé', await ext()), `PV-tracking-${target.key}-${stamp}.html`, 'text/html');
    await decide('validé');
    msg.innerHTML = `✅ <b>${trkEsc(target.key)} validé</b> : PV téléchargé (comparatif, envois capturés, captures d’écran). Joins-le au ticket dans Jira.`;
    if (onDone) onDone();
  };
  el.querySelector('[data-tv=bug]').onclick = async (ev) => {
    const btn = ev.currentTarget; btn.disabled = true;
    try {
      const xe = await ext(); const R2 = trkApplyEdits(rows, xe.edits); btn.dataset.done = '1'; const ko = R2.filter(r => r.statut !== 'OK' && r.statut !== 'Non testé');
      const shot = (ko.find(r => r.proof && r.proof.shot) || {}).proof;
      const fmt = (r) => `${r.event}${r.vendor ? ' (' + r.vendor + ')' : ''}${Object.keys(r.params || {}).length ? ' ' + Object.entries(r.params).map(([k, x]) => k + '=' + x).join(', ') : ''}`;
      const a = {
        type: 'Tracking', titre: `[TRACKING] ${target.key} — ${ko.map(r => r.event + ' ' + r.statut.toLowerCase()).join(', ')}`.slice(0, 160),
        gravite: ko.some(r => r.statut === 'Absent') ? 'Majeure' : 'Mineure', us: target.key + (target.url ? ' — ' + target.url : ''),
        url: (meta && meta.pageUrl) || '', preconditions: 'Capture des envois de mesure active (QA007 → 🏷 Tracking ciblé).',
        repro: ['1. Ouvrir ' + ((meta && meta.pageUrl) || 'la page testée'), ...R2.map((r, i) => `${i + 2}. Déclencher « ${r.event} »${TRK_EVENT_HINT[String(r.event).toLowerCase()] ? ' (' + TRK_EVENT_HINT[String(r.event).toLowerCase()] + ')' : ''}`)].join('\n'),
        attendu: R2.map(r => '- ' + fmt(r)).join('\n'),
        obtenu: ko.map(r => `- ${r.event} : ${r.statut} — ${r.detail || ''}`).join('\n'),
        preuves: ko.map(r => r.proof && r.proof.raw ? `${r.event} capturé : ${JSON.stringify(r.proof.raw.params).slice(0, 300)}` : `${r.event} : aucun envoi ; vus : ${((r.proof && r.proof.seen) || []).join(', ') || 'aucun'}`),
        env: { date: new Date().toLocaleString((self.qaLoc ? self.qaLoc() : 'fr-FR')), navigateur: navigator.userAgent.match(/(Chrome|Firefox)\/[\d.]+/)?.[0] || 'navigateur', os: navigator.platform || '', compte: '—' },
        screenshot: shot && shot.shot ? shot.shot : ''
      };
      if (typeof bugWithGlobal === 'function') {
        const css = (trkProofHtml(target, rows, meta, 'bug').match(/<style>([\s\S]*?)<\/style>/) || [])[1] || '';
        bugWithGlobal(a, 'Tableau global du tracking de la page : comparatif attendu ↔ exécution et tous les envois capturés', '<h3>Comparatif attendu ↔ exécution</h3>' + trkCompareTableHtml(R2, 'open', xe.edits && xe.edits.cols) + (meta && meta.hits && meta.hits.length ? `<h3>Envois capturés des événements demandés — vue Analytics Debugger (${meta.hits.length})</h3>` + trkHitsByPage(meta.hits, true) : ''), css);
      }
      const res = await createA11yDefect(a);
      if (!res.dup) { try { const { almProject } = await chrome.storage.local.get('almProject'); const d = almProject.defects.find(x => x.id === res.id); if (d) { d.jira = target.key; d.desc += '\n\nRapport de preuve : bouton « ⬇ Rapport de preuve » de la carte tracking (comparatif, envois bruts, captures).'; await chrome.storage.local.set({ almProject }); } } catch (_) { /* référence facultative */ } }
      await decide('bug', res.id);
      download(trkProofHtml(target, rows, meta, 'bug', await ext()), `preuve-tracking-${target.key}-${stamp}.html`, 'text/html');
      msg.innerHTML = res.dup ? `🐞 Bug déjà présent dans QA-ALM : <b>${trkEsc(res.id)}</b>.` : `🐞 Bug <b>${trkEsc(res.id)}</b> créé dans QA-ALM (référence ${trkEsc(target.key)}${res.shot ? ', capture jointe' : ''}) ; rapport de preuve téléchargé.`;
      if (typeof bugHtmlButton === 'function') bugHtmlButton(btn, [res.id]);
      if (onDone) onDone();
    } catch (e) { btn.disabled = false; add('err', 'Création du bug impossible : ' + e.message); }
  };
  return el;
}

// ---------- Onglet « 🎯 Tracking ciblé » de la carte Tracking ----------
function trkTargetPane(box) {
  const T = { key: '', summary: '', story: null, url: '', ticketPlan: [], shotPlan: [], manual: [], expectedShot: null };
  box.innerHTML = `<details data-tg="histbox" open style="border:1px solid var(--bd,#ddd);border-radius:8px;padding:4px 8px;margin:4px 0"><summary style="cursor:pointer"><b>📜 Dernières demandes ciblées</b></summary><div data-tg="hist"></div></details>
    <div class="meta">Tester une demande précise : l’attendu vient d’un <b>ticket Jira</b> (lecture seule) et/ou d’une <b>capture d’écran</b> du plan de taggage. L’agent tracking joue le parcours, chaque envoi est prouvé (envoi capturé + capture de la page), puis tu valides le ticket ou tu crées un bug.</div>
    <fieldset style="border:1px solid var(--bd,#ddd);border-radius:8px;padding:6px 10px;margin:6px 0"><legend><b>1. L’attendu</b></legend>
      <label>🎫 Ticket Jira<div class="acts" style="margin:2px 0"><input data-tg="key" placeholder="Clé (ECOM-123) ou lien Jira" style="flex:1;min-width:140px;font-size:12px"><button data-tg="load">Charger</button><button data-tg="tix" title="Tickets tracking de la squad sélectionnée, sprint en cours">📋 Tickets de la squad</button></div></label>
      <div data-tg="tinfo" class="meta"></div>
      <label style="margin-top:6px">🖼 Capture d’écran de l’attendu <span class="meta">(colle-la ici avec Ctrl+V, ou importe un fichier)</span></label>
      <div data-tg="paste" tabindex="0" style="border:1px dashed var(--bd,#bbb);border-radius:8px;padding:8px;min-height:44px;font-size:12px;cursor:text">📋 Clique ici puis Ctrl+V</div>
      <div class="acts" style="margin:4px 0"><input type="file" data-tg="file" accept="image/*" style="font-size:12px"><input data-tg="hint" placeholder="Précision (facultatif) : ex. seulement la ligne « panier »" style="flex:1;min-width:120px;font-size:12px"><button data-tg="read" disabled>🧠 Lire l’attendu</button></div>
      <div data-tg="sinfo" class="meta"></div>
      <div style="margin-top:6px"><b>Événements attendus</b> <span class="meta">(modifiables)</span></div>
      <div data-tg="plan"></div>
      <div class="acts"><input data-tg="addev" placeholder="Ajouter : add_to_cart currency=EUR value=12.5" style="flex:1;min-width:140px;font-size:12px"><button data-tg="addbtn">➕</button></div>
      <div class="acts"><button data-tg="new" title="Vider le formulaire pour une nouvelle demande (l’historique est conservé)">🆕 Nouvelle demande</button></div>
    </fieldset>
    <fieldset style="border:1px solid var(--bd,#ddd);border-radius:8px;padding:6px 10px;margin:6px 0"><legend><b>2. Exécution et comparatif</b></legend>
      <div class="acts"><button class="primary" data-tg="run">▶ Exécuter (agent tracking)</button><button data-tg="cap" title="Démarre la capture sur l’onglet, tous traceurs (indépendant des options de l’exploratoire)">⏺ Capturer</button><button data-tg="cmp" title="Sans exécuter : compare l’attendu à ce qui a été capturé (événements demandés uniquement)">🔍 Comparer avec la capture en cours</button></div>
      <div style="margin:2px 0 4px"><b>🎯 Traceurs à tester</b> <span class="meta">(propres au ciblé, enregistrés aussitôt)</span> <button class="lnk" data-tgvall="1">Tous</button> <button class="lnk" data-tgvall="0">Aucun</button>
        <div data-tg="vend" style="display:flex;flex-wrap:wrap;gap:4px 10px;font-size:12px">${TRK_VENDORS.map(v => `<label style="white-space:nowrap;font-weight:400"><input type="checkbox" data-tgv="${trkEsc(v)}" ${trkTgVendSel.has(v) ? 'checked' : ''} style="width:auto"> ${trkEsc(v)}</label>`).join('')}</div></div>
      <div class="meta">Mode ciblé : seuls les <b>événements demandés</b> sur les <b>traceurs cochés ci-dessus</b> (et la page demandée si le ticket en précise une) sont exécutés, comparés, affichés et capturés en preuve ; un événement d’un traceur décoché est marqué « Non testé ». Les cases et le filtre de l’exploratoire ne s’appliquent pas.</div>
      <div data-tg="pagecur" class="trk-pagecur">📄 Page ciblée : …</div>
      <div class="meta">L’agent joue la page ouverte dans l’onglet actif. Le comparatif (attendu ↔ capturé, preuves, décision) s’affiche ensuite.</div>
    </fieldset>`;
  const $g = (n) => box.querySelector('[data-tg=' + n + ']');
  // 📄 Page ciblée : la page affichée dans l'onglet actif, celle où la capture / l'exécution aura lieu (mise à jour en direct)
  const drawPageCur = async () => { const el = $g('pagecur'); if (!el || !document.body.contains(box)) return false; let t = null; try { t = await getTab(); } catch (_) { t = null; }
    el.innerHTML = t && /^https?:/.test(t.url || '') ? `📄 <b>Page ciblée</b> (onglet affiché) : <b>${trkEsc(String(t.title || '').slice(0, 80))}</b><div class="meta" style="word-break:break-all">${trkEsc(t.url)}</div>` : '⚠ L’onglet affiché n’est pas une page du site : ouvre la page à tester avant ⏺ Capturer ou ▶ Exécuter.'; return true; };
  drawPageCur();
  try { const onAct = () => { drawPageCur().then(ok => { if (!ok) { chrome.tabs.onActivated.removeListener(onAct); chrome.tabs.onUpdated.removeListener(onUpd); } }); }; const onUpd = (id, ch) => { if (ch.url || ch.title || ch.status === 'complete') onAct(); }; chrome.tabs.onActivated.addListener(onAct); chrome.tabs.onUpdated.addListener(onUpd); } catch (_) { /* onglets indisponibles */ }
  box.querySelectorAll('[data-tgv]').forEach(cb => cb.addEventListener('change', () => { if (cb.checked) trkTgVendSel.add(cb.dataset.tgv); else trkTgVendSel.delete(cb.dataset.tgv); trkTgSaveSel(); }));
  box.querySelectorAll('[data-tgvall]').forEach(b => b.addEventListener('click', () => { const on = b.dataset.tgvall === '1'; trkTgVendSel = new Set(on ? TRK_VENDORS : []); box.querySelectorAll('[data-tgv]').forEach(c => { c.checked = on; }); trkTgSaveSel(); }));
  const plan = () => { const out = []; [...T.ticketPlan, ...T.shotPlan, ...T.manual].forEach(p => { if (!out.some(x => x.event.toLowerCase() === p.event.toLowerCase() && (x.vendor || '') === (p.vendor || '') && JSON.stringify(x.params) === JSON.stringify(p.params))) out.push(p); }); return out; };
  const target = () => {
    const src = [T.ticketPlan.length || T.key ? 'ticket Jira' : '', T.shotPlan.length || T.expectedShot ? 'capture d’écran de l’attendu' : '', T.manual.length ? 'ajouts manuels' : ''].filter(Boolean).join(' + ') || 'ajouts manuels';
    const key = T.key || 'CAPTURE-' + new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '');
    return { key, summary: T.summary || (T.key ? '' : 'Attendu fourni par capture d’écran'), story: T.story, url: T.url, plan: plan(), source: src, expectedShot: T.expectedShot };
  };
  // Brouillon conservé : la dernière demande réapparaît à la réouverture de la carte
  const saveDraft = async () => { try { await chrome.storage.local.set({ trkTargetDraft: { key: T.key, summary: T.summary, url: T.url, ticketPlan: T.ticketPlan, shotPlan: T.shotPlan, manual: T.manual, expectedShot: T.expectedShot, story: T.story ? { key: T.story.key, summary: T.story.summary, description: String(T.story.description || '').slice(0, 4000), url: T.story.url } : null, at: new Date().toISOString() } }); } catch (_) { /* stockage plein */ } };
  const drawHist = async () => {
    const all = await trkStore('trkTicketResults', {});
    const list = Object.entries(all).filter(([, r]) => r && r.rows && r.rows.length).sort((a, b) => String(b[1].at).localeCompare(String(a[1].at))).slice(0, 8);
    $g('hist').innerHTML = list.length ? '<table style="width:100%;border-collapse:collapse;font-size:12px">' + TRK_TH(['Demande', 'Résultat', 'Décision', 'Date', '']) + list.map(([k, r]) => {
      const v = trkVerdict(r.summary);
      return '<tr>' + TRK_TD(`<b>${trkEsc(k)}</b><div class="meta">${trkEsc(((r.demand && r.demand.summary) || '').slice(0, 70))}${r.demand && r.demand.source ? ' · ' + trkEsc(r.demand.source) : ''}</div>`)
        + TRK_TD(`<b style="color:${v.color}">${trkEsc(v.txt)}</b>`, 'white-space:nowrap') + TRK_TD(r.decision ? (r.decision.type === 'validé' ? '✅ validé (PV)' : '🐞 bug') : '—', 'white-space:nowrap')
        + TRK_TD(trkEsc(new Date(r.at).toLocaleString((self.qaLoc ? self.qaLoc() : 'fr-FR'))), 'white-space:nowrap')
        + TRK_TD(`<button class="lnk" data-tghl="${trkEsc(k)}" title="Recharger cette demande dans le formulaire">↻ Recharger</button> <button class="lnk" data-tghv="${trkEsc(k)}" title="Rouvrir le comparatif avec ses preuves">📄 Comparatif</button>`, 'white-space:nowrap') + '</tr>';
    }).join('') + '</table>' : '<div class="meta">Aucune demande ciblée pour l’instant.</div>';
  };
  box.addEventListener('click', async (ev) => {
    const hl = ev.target.closest('[data-tghl]'), hv = ev.target.closest('[data-tghv]'); if (!hl && !hv) return;
    const k = (hl || hv).dataset[hl ? 'tghl' : 'tghv']; const r = (await trkStore('trkTicketResults', {}))[k]; if (!r) return;
    const shots = ((await trkStore('trkProofShots', {}))[k]) || {};
    const rows = r.rows.map((x, i) => ({ ...x, proof: x.proof ? { ...x.proof, shot: (shots.shots || [])[i] || null } : null }));
    if (hv) { trkVerdictCard({ key: k, summary: (r.demand && r.demand.summary) || '', source: (r.demand && r.demand.source) || '', url: (r.demand && r.demand.url) || '', plan: rows, expectedShot: shots.expected || null }, rows, { fromHistory: true, pageUrl: r.pageUrl || '', mode: r.source === 'capture en cours' ? 'capture' : 'exécution' }); return; }
    const isJira = /^[A-Z][A-Z0-9]+-\d+$/.test(k);
    Object.assign(T, { key: isJira ? k : '', summary: (r.demand && r.demand.summary) || '', url: (r.demand && r.demand.url) || '', ticketPlan: [], shotPlan: [], manual: [], expectedShot: shots.expected || null, story: null });
    const pl = r.rows.map(x => ({ vendor: x.vendor || '', event: x.event, params: x.params || {}, source: x.source || 'demande précédente' }));
    if (isJira) { $g('key').value = k; T.ticketPlan = pl.filter(x => !/capture de l’attendu|ajout manuel/.test(x.source)); T.shotPlan = pl.filter(x => /capture de l’attendu/.test(x.source)); T.manual = pl.filter(x => /ajout manuel/.test(x.source)).map(x => ({ ...x, manual: true })); $g('tinfo').innerHTML = `🎫 <b>${trkEsc(k)}</b> — ${trkEsc(T.summary)} (demande rechargée ; « Charger » relit le ticket).`; }
    else T.shotPlan = pl;
    if (T.expectedShot) { $g('paste').innerHTML = `<img src="${T.expectedShot}" alt="Attendu" style="max-width:100%;max-height:220px;border-radius:6px">`; $g('read').disabled = false; }
    draw(); box.querySelector('[data-tg=plan]').scrollIntoView({ behavior: 'smooth', block: 'center' });
  });
  const draw = () => {
    saveDraft();
    const pl = plan();
    $g('plan').innerHTML = pl.length ? '<table style="width:100%;border-collapse:collapse;font-size:12px">' + TRK_TH(['Traceur', 'Événement', 'Paramètres', 'Source', '']) + pl.map((p, i) =>
      '<tr>' + TRK_TD(trkEsc(p.vendor || 'Tout traceur')) + TRK_TD('<b>' + trkEsc(p.event) + '</b>') + TRK_TD(Object.entries(p.params || {}).map(([k, v]) => trkEsc(k) + '=' + trkEsc(v)).join('<br>') || '—') +
      TRK_TD('<span class="meta">' + trkEsc(String(p.source || '').slice(0, 120)) + '</span>') + TRK_TD(`<button class="lnk" data-tgdel="${i}" title="Retirer">✕</button>`) + '</tr>').join('') + '</table>'
      : '<div class="meta">Aucun événement attendu pour l’instant : charge un ticket, lis une capture ou ajoute un événement.</div>';
    box.querySelectorAll('[data-tgdel]').forEach(b => b.addEventListener('click', () => {
      const p = pl[+b.dataset.tgdel];
      ['ticketPlan', 'shotPlan', 'manual'].forEach(k => { T[k] = T[k].filter(x => x !== p); });
      draw();
    }));
  };
  const setShot = (dataUrl) => {
    T.expectedShot = dataUrl;
    $g('paste').innerHTML = `<img src="${dataUrl}" alt="Attendu" style="max-width:100%;max-height:220px;border-radius:6px">`;
    $g('read').disabled = false;
  };
  const fileToData = (f) => new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.onerror = () => rej(new Error('lecture impossible')); fr.readAsDataURL(f); });
  $g('paste').addEventListener('paste', async (ev) => {
    const it = [...(ev.clipboardData && ev.clipboardData.items || [])].find(x => /^image\//.test(x.type));
    if (!it) { $g('sinfo').textContent = '⚠ Le presse-papiers ne contient pas d’image.'; return; }
    ev.preventDefault(); setShot(await trkShrink(await fileToData(it.getAsFile()), 1600, 0.85));
  });
  $g('file').addEventListener('change', async (ev) => { const f = ev.target.files && ev.target.files[0]; if (f) setShot(await trkShrink(await fileToData(f), 1600, 0.85)); });
  $g('read').addEventListener('click', async (ev) => {
    if (!T.expectedShot) return;
    const b = ev.currentTarget; b.disabled = true; $g('sinfo').textContent = '🧠 Lecture de la capture par l’IA…';
    try {
      const r = await trkReadExpectedShot(T.expectedShot, $g('hint').value.trim());
      T.shotPlan = r.plan; draw();
      $g('sinfo').textContent = r.plan.length ? `✔ ${r.plan.length} événement(s) lu(s) sur la capture : vérifie-les ci-dessous (✕ pour retirer).${r.note ? ' Note : ' + r.note : ''}` : '⚠ Aucun événement lisible sur la capture.' + (r.note ? ' ' + r.note : '');
    } catch (e) { $g('sinfo').textContent = '❌ Lecture impossible : ' + e.message; } finally { b.disabled = false; }
  });
  const loadTicket = async () => {
    const k = trkKeyOf($g('key').value); if (!k) { $g('tinfo').textContent = '⚠ Saisis une clé Jira (ex. ECOM-123) ou un lien.'; return; }
    $g('tinfo').textContent = '⏳ Lecture de ' + k + ' (lecture seule)…';
    try {
      const { story, plan: pl } = await trkTicketPlan({ key: k });
      Object.assign(T, { key: k, summary: story.summary || '', story, url: story.url || '', ticketPlan: pl });
      const nImg = (story.images || []).length;
      $g('tinfo').innerHTML = `🎫 <b>${trkEsc(k)}</b> — ${trkEsc(story.summary || '')} · ${pl.length} événement(s) lu(s) dans le ticket${pl.length ? '' : nImg ? ' : lecture des images jointes…' : ' : complète avec une capture de l’attendu ou ➕'}.`;
      draw();
      const ib = typeof trkImageReadButton === 'function' && trkImageReadButton(k, story, async (add) => { T.ticketPlan = trkMergePlan(T.ticketPlan || [], add); draw(); });
      if (ib) { $g('tinfo').appendChild(ib); if (!pl.length) ib.querySelector('button').click(); } // attendu seulement en image : lu aussitôt
    } catch (e) { $g('tinfo').textContent = '❌ ' + e.message; }
  };
  $g('load').addEventListener('click', loadTicket);
  $g('key').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); loadTicket(); } });
  $g('tix').addEventListener('click', () => trackingTickets());
  const addEv = () => {
    const v = $g('addev').value.trim(); if (!v) return;
    const [ev, ...rest] = v.split(/\s+/); const params = {}; rest.forEach(kv => { const m = kv.match(/^([^=]+)=(.*)$/); if (m) params[m[1]] = m[2]; });
    T.manual.push({ vendor: '', event: ev, params, source: 'ajout manuel', manual: true }); $g('addev').value = ''; draw();
  };
  $g('addbtn').addEventListener('click', addEv);
  $g('new').addEventListener('click', () => {
    Object.assign(T, { key: '', summary: '', story: null, url: '', ticketPlan: [], shotPlan: [], manual: [], expectedShot: null });
    $g('key').value = ''; $g('tinfo').textContent = ''; $g('sinfo').textContent = ''; $g('read').disabled = true;
    $g('paste').textContent = '📋 Clique ici puis Ctrl+V'; draw();
  });
  $g('addev').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); addEv(); } });
  $g('run').addEventListener('click', async (ev) => { const b = ev.currentTarget; let tab = null; try { tab = await getTab(); } catch (_) { /* onglet inconnu */ } if (tab && /^https?:/.test(tab.url || '') && !(await trkConfirmPage(tab, 'l’exécution'))) return; b.disabled = true; try { await trkRunTarget(target()); } finally { b.disabled = false; drawHist(); } });
  $g('cap').addEventListener('click', async () => { let tab = null; try { tab = await getTab(); } catch (_) { /* onglet inconnu */ } if (!tab || !/^https?:/.test(tab.url || '')) { add('err', '🏷 Ouvre d’abord la page du site à tester.'); return; } if (!(await trkConfirmPage(tab, 'la capture'))) return; await trkCaptureEnsure(tab.id); add('sys', '⏺ Capture ciblée démarrée sur « ' + (tab.title || tab.url) + ' » : fais le parcours puis 🔍 Comparer.'); });
  $g('cmp').addEventListener('click', async () => {
    const tg = target(); if (!tg.plan.length) { add('err', '🏷 Aucun événement attendu à comparer.'); return; }
    if (!trkDbgEvents.length) { add('sys', '⏳ Rien n’est capturé : ⏺ Capturer (ici), fais le parcours, puis reviens comparer — ou ▶ Exécuter pour laisser faire l’agent.'); return; }
    let tab = null; try { tab = await getTab(); } catch (_) { /* onglet inconnu */ }
    const rows = trkRowsFromRun(tg.plan, null);
    let shot = null; try { shot = tab ? await trkShrink(await captureTab(tab.windowId)) : null; } catch (_) { shot = null; }
    rows.forEach(r => { if (r.proof) r.proof.shot = shot; });
    await trkSaveResult(tg, rows, { source: 'capture en cours', pageUrl: tab ? tab.url : '' });
    trkVerdictCard(tg, rows, { pageUrl: tab ? tab.url : '', mode: 'capture', hits: trkTargetHits(tg.plan, trkDbgEvents).slice(-200) }, drawHist);
    drawHist();
  });
  // Restaure la dernière demande (brouillon) puis affiche l'historique
  (async () => {
    const d = await trkStore('trkTargetDraft', null);
    if (d && ((d.ticketPlan || []).length || (d.shotPlan || []).length || (d.manual || []).length || d.expectedShot || d.key)) {
      Object.assign(T, { key: d.key || '', summary: d.summary || '', url: d.url || '', ticketPlan: d.ticketPlan || [], shotPlan: d.shotPlan || [], manual: d.manual || [], expectedShot: d.expectedShot || null, story: d.story || null });
      if (T.key) { $g('key').value = T.key; $g('tinfo').innerHTML = `🎫 <b>${trkEsc(T.key)}</b> — ${trkEsc(T.summary)} <span class="meta">(dernière demande, ${trkEsc(new Date(d.at).toLocaleString((self.qaLoc ? self.qaLoc() : 'fr-FR')))})</span>`; }
      if (T.expectedShot) { $g('paste').innerHTML = `<img src="${T.expectedShot}" alt="Attendu" style="max-width:100%;max-height:220px;border-radius:6px">`; $g('read').disabled = false; }
      if (!T.key) $g('sinfo').textContent = '↻ Dernière demande restaurée (' + new Date(d.at).toLocaleString((self.qaLoc ? self.qaLoc() : 'fr-FR')) + ').';
    }
    draw(); drawHist();
  })();
  return T;
}

/** 🎯 Confirme, juste avant le lancement, la page où le tracking ciblé sera capturé / exécuté. */
async function trkConfirmPage(tab, what) {
  const msg = `🎯 Le tracking ciblé (${what}) sera fait sur la page affichée :\n« ${String(tab.title || '').slice(0, 90)} »\n${tab.url}\n\nC’est bien la page à tester ?`;
  const ok = typeof panelConfirm === 'function' ? await panelConfirm(msg, { ok: 'Oui, lancer sur cette page', cancel: 'Non, je change de page' }) : true;
  if (!ok) add('sys', '🎯 Lancement annulé : affiche la page à tester dans l’onglet, puis relance.');
  return ok;
}

/** Rapport tracking en blocs à copier-coller (styles en ligne, images intégrées) : lisible collé dans Jira, Confluence, un e-mail ou Word. */
function trkCopyBlockHtml(target, rows, meta, x, shots) {
  const E = trkEsc, s = trkResultSummary(rows), v = trkVerdict(s), cols = trkColsOf(x && x.edits && x.edits.cols, true);
  const th = 'border:1px solid #cbd5e1;background:#f1f5f9;padding:6px;text-align:left;font-size:12px', td = 'border:1px solid #cbd5e1;padding:6px;vertical-align:top;font-size:12px';
  const dec = (x && x.edits && x.edits.decision) || '';
  const cell = (r, i, k) => ({
    num: String(i + 1) + (r.validated ? ' ✔' : ''),
    expect: `<b>${E(r.event)}</b>${r.vendor ? ' · ' + E(r.vendor) : ''}${Object.keys(r.params || {}).length ? '<br>' + Object.entries(r.params).map(([a, b]) => E(a) + ' = ' + E(b)).join('<br>') : ''}`,
    got: r.proof && r.proof.raw ? `<b>${E(r.proof.raw.event || r.event)}</b> · ${E(r.proof.raw.vendor || '')}${r.proof.raw.params ? '<br><span style="color:#475569">' + E(Object.entries(r.proof.raw.params).slice(0, 12).map(([a, b]) => a + '=' + (typeof b === 'object' ? JSON.stringify(b) : b)).join(' · ').slice(0, 600)) + '</span>' : ''}` : `<span style="color:#b91c1c">Aucun envoi « ${E(r.event)} »</span>`,
    gap: r.gapText != null && r.gapText !== '' ? E(r.gapText) : (r.proof && r.proof.diffs && r.proof.diffs.length ? r.proof.diffs.map(d => `${E(d.k)} : attendu « ${E(d.v)} », reçu « ${E(d.got)} »`).join('<br>') : (r.statut === 'OK' ? '—' : E(r.detail || ''))) + (r.note ? `<br><i>✏ ${E(r.note)}</i>` : ''),
    status: `<b style="color:${TRK_ST[r.statut] || '#475569'}">${E(r.statut)}</b>`,
    shot: r.proof && r.proof.shot && /^data:image\//.test(r.proof.shot) ? `<img src="${String(r.proof.shot).replace(/[^A-Za-z0-9+\/=:;,.\-]/g, '')}" alt="Capture ${E(r.event)}" width="240" style="max-width:240px;border:1px solid #cbd5e1">` : (shots && shots.shots && shots.shots[r._i ?? i] && /^data:image\//.test(shots.shots[r._i ?? i]) ? `<img src="${shots.shots[r._i ?? i]}" alt="Capture ${E(r.event)}" width="240" style="max-width:240px;border:1px solid #cbd5e1">` : '—')
  })[k];
  const decTxt = dec === 'validé' ? '✅ Ticket validé' : dec === 'bug' ? '🐞 Ticket non conforme (bug)' : dec === 'corrigé' ? '✅ Bug corrigé, ticket validé' : dec === 'toujours KO' ? '❌ Bug toujours présent' : '';
  return `<div data-cb="titre"><h2 style="font-size:18px;margin:0 0 4px">🏷 Recette tracking — ${E(target.key)}</h2><p style="margin:0 0 8px">${E(target.summary || '')}<br><span style="color:#64748b;font-size:12px">Page testée : ${E((meta && meta.pageUrl) || '')} · ${E(new Date().toLocaleString((self.qaLoc ? self.qaLoc() : 'fr-FR')))}</span></p></div>
<div data-cb="verdict"><p style="font-size:15px;margin:0 0 8px"><b style="color:${v.color}">${E(v.txt)}</b> — ${s.ok} OK · ${s.ecart} écart(s) · ${s.absent} absent(s)${decTxt ? '<br><b>' + E(decTxt) + '</b>' : ''}${x && x.bug && x.bug.id ? ' · bug ' + E(x.bug.id) : ''}</p></div>
${x && x.edits && x.edits.comment ? `<div data-cb="commentaire"><p style="margin:0 0 8px;padding:8px;background:#fffbeb;border-left:4px solid #d97706"><b>Commentaire de recette :</b><br>${E(x.edits.comment).replace(/\n/g, '<br>')}</p></div>` : ''}
<div data-cb="tableau"><table style="border-collapse:collapse;width:100%;margin:0 0 8px"><tr>${cols.map(c => `<th style="${th}">${E(c.label)}</th>`).join('')}</tr>${rows.map((r, i) => `<tr>${cols.map(c => `<td style="${td}">${c.custom ? E(((r.cx || {})[c.k]) || '') : cell(r, i, c.k)}</td>`).join('')}</tr>`).join('')}</table></div>
${target.expectedShot || (shots && shots.expected) ? `<div data-cb="attendu"><p style="margin:0 0 4px"><b>Attendu (capture fournie)</b></p><img src="${target.expectedShot || shots.expected}" alt="Attendu" width="480" style="max-width:480px;border:1px solid #cbd5e1"></div>` : ''}
<div data-cb="pied"><p style="color:#64748b;font-size:11px;margin:6px 0 0">Rapport QA007 — envois lus dans la page (dataLayer, gtag, requêtes des traceurs).</p></div>`;
}
