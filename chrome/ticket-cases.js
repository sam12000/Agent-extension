// 🔍 Détection des cas à tester dans un ticket (module 🧪 Tickets de test). LECTURE SEULE : rien n'est écrit dans Jira.
// Un ticket (US, bug, test…) peut contenir des cas à tester sans être un ticket de test. On ne retient que ce qui est ÉCRIT :
//  1. tickets de test liés ou en sous-tâche (type « Test », étiquette de test) → exécutables tels quels ;
//  2. scénarios Gherkin (Scénario : … Soit / Quand / Alors) ;
//  3. rubriques « Cas à tester », « Scénarios », « Tests à réaliser »… (puces, numéros, « Cas 1 : », tableau) ;
//  4. étapes « pour reproduire » d'un bug, avec le résultat attendu ;
//  5. attendus / critères d'acceptation (une vérification par attendu, sans rien inventer).
// Aucun appel IA, aucune donnée de test inventée. Les cas détectés sont proposés à la sélection, puis exécutés par l'agent.

const TC_CASE_H = /^(?:cas(?:\s+de\s+test)?s?\s+[àa]\s+tester|cas\s+de\s+test|tests?\s+[àa]\s+(?:r[ée]aliser|effectuer|faire|couvrir|passer)|[àa]\s+tester|sc[ée]narios?(?:\s+de\s+test)?(?:\s+[àa]\s+tester)?|test\s+(?:cases?|scenarios?)|jeux?\s+d['’]essai|points?\s+(?:de\s+contr[ôo]le|[àa]\s+v[ée]rifier)|v[ée]rifications?(?:\s+[àa]\s+faire)?)$/i;
const TC_REPRO_H = /^(?:[ée]tapes?\s+(?:pour|de)\s+(?:reproduire|reproduction)|steps?\s+to\s+reproduce|pour\s+reproduire|reproduction|proc[ée]dure\s+de\s+reproduction)$/i;
const TC_SCEN = /^\s*(?:sc[ée]nario(?:\s+outline)?|plan\s+du\s+sc[ée]nario)\s*(?:n°?\s*\d+)?\s*[:：]\s*(.*)$/i;
const TC_GHER_LINE = /^\s*(?:soit|given|[ée]tant\s+donn[ée]e?s?|quand|lorsque|when|alors|then|et|and|mais|but)(?=[\s,:]|$)/i;
const TC_GHER_STOP = /^\s*(?:fonctionnalit[ée]|feature|contexte|background|r[èe]gle|rule)\s*[:：]/i;
const TC_BULLET = /^\s*(?:[-*•▪◦‣]|\d+[.)]|\(?[a-z]\)|\[[ xX]?\])\s+(.+)$/;
const TC_NUMBERED = /^\s*(?:cas|test|sc[ée]nario)\s*(?:n°\s*)?\d+\s*[:.\-–—)]\s*(.+)$/i;
const TC_SPLIT_EXP = /\s*(?:=>|->|→|⇒)\s*/;
const TC_EXP_TAIL = /\s*[-–—,;(]?\s*(?:r[ée]sultat\s+attendu|attendu|expected(?:\s+result)?)\s*[:：]\s*(.+?)\)?\s*$/i;

const tcNorm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9à-ÿ]+/g, ' ').trim();
const tcHeadClean = (l) => String(l || '').trim().replace(/^#{1,6}\s*/, '').replace(/^h[1-6]\.\s*/i, '').replace(/^\*+|\*+$/g, '').replace(/^_+|_+$/g, '').replace(/[:：]\s*$/, '').trim();
const tcIsHeading = (l) => { const t = String(l || '').trim(); return /^#{1,6}\s+\S/.test(t) || /^h[1-6]\.\s/i.test(t) || /^\*\*[^*]{2,70}\*\*\s*:?$/.test(t) || /^[^.!?|\-*\d•][^.!?|]{1,68}[:：]$/.test(t); };
const tcCut = (s, n) => { s = String(s || '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; };

/** Sépare « action => attendu » ou « action (attendu : …) » ; sinon l'item entier est l'action. */
function tcSplitItem(raw) {
  let t = String(raw || '').replace(/\{color[^}]*\}|\{\*|\*\}/g, '').trim(), exp = '';
  const m1 = t.match(TC_EXP_TAIL); if (m1) { exp = m1[1].trim(); t = t.slice(0, m1.index).trim(); }
  else { const p = t.split(TC_SPLIT_EXP); if (p.length >= 2 && p[0].trim().length >= 3) { exp = p.slice(1).join(' ; ').trim(); t = p[0].trim(); } }
  return { action: t, expected: exp };
}

/**
 * Cas à tester écrits dans un texte de ticket. Fonction pure.
 * @param {string} text  texte du ticket (description, critères, commentaires)
 * @param {{type?:string}} [meta]  type du ticket (un bug n'a pas les mêmes rubriques)
 * @returns {{ cases: Array<{title:string, kind:string, source:string, steps:Array<{action:string,data:string,expected:string}>, auto:boolean}> }}
 */
function tcDetectFromText(text, meta) {
  const lines = String(text || '').replace(/\r/g, '').split('\n');
  const cases = [], seen = new Set(), used = new Set();
  const push = (c) => {
    const title = tcCut(c.title, 160); if (title.length < 4) return;
    const k = c.kind + '|' + tcNorm(title); if (seen.has(k)) return; seen.add(k);
    if (cases.length >= 60) return;
    cases.push({ ...c, title, steps: (c.steps || []).map(s => ({ action: String(s.action || '').trim(), data: String(s.data || '').trim(), expected: String(s.expected || '').trim() })).filter(s => s.action) });
  };
  const parse = typeof parseTestStepsFromText === 'function' ? parseTestStepsFromText : (t) => String(t).split('\n').filter(Boolean).map(a => ({ action: a, expected: '' }));

  // 1) Scénarios Gherkin
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(TC_SCEN); if (!m) continue;
    const blk = [lines[i]]; used.add(i);
    let j = i + 1;
    while (j < lines.length && !TC_SCEN.test(lines[j]) && !TC_GHER_STOP.test(lines[j]) && (!lines[j].trim() || TC_GHER_LINE.test(lines[j]) || /^\s*\|/.test(lines[j]) || /^\s*(?:exemples?|examples?)\s*[:：]/i.test(lines[j]))) { blk.push(lines[j]); used.add(j); j++; }
    const steps = parse(blk.slice(1).join('\n')).filter(s => s.action);
    const title = m[1].trim() || ('Scénario ' + (cases.filter(c => c.kind === 'gherkin').length + 1));
    if (steps.length) push({ title, kind: 'gherkin', source: 'Scénario Gherkin', steps, auto: true });
    i = j - 1;
  }

  // 2) Rubriques « cas à tester » (puces, numéros, « Cas 1 : », tableau)
  let sec = null, table = null;
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i]; if (used.has(i)) { continue; }
    const t = l.trim();
    if (!t) { const nx = lines.slice(i + 1).find(x => x.trim()); if (sec && nx && !TC_BULLET.test(nx) && !/^\s*\|/.test(nx) && !TC_NUMBERED.test(nx)) { sec = null; table = null; } continue; }
    if (tcIsHeading(l) || (t.length < 60 && TC_CASE_H.test(tcHeadClean(l)))) { const h = tcHeadClean(l); sec = TC_CASE_H.test(h) ? h : null; table = null; continue; }
    if (/^\|/.test(t)) {
      if (!sec) continue;
      const cells = t.replace(/^\||\|$/g, '').split('|').map(c => c.trim());
      if (/^[-:\s]+$/.test(cells.join(''))) continue;
      if (/cas|sc[ée]nario|test|libell[ée]/i.test(cells[0]) && /attendu|r[ée]sultat|expected/i.test(cells.slice(1).join(' '))) { table = true; continue; }
      if (table && cells[0]) push({ title: cells[0], kind: 'liste', source: 'Tableau « ' + sec + ' »', steps: [{ action: cells.length > 2 && cells[1] ? cells[1] : cells[0], expected: cells[cells.length - 1] === cells[0] ? '' : cells[cells.length - 1] }], auto: true });
      continue;
    }
    const nm = t.match(TC_NUMBERED);
    if (nm) { const it = tcSplitItem(nm[1]); push({ title: it.action, kind: 'liste', source: sec ? 'Rubrique « ' + sec + ' »' : 'Cas numéroté', steps: [{ action: it.action, expected: it.expected }], auto: true }); continue; }
    if (sec) {
      const bm = t.match(TC_BULLET);
      if (bm) { const it = tcSplitItem(bm[1]); push({ title: it.action, kind: 'liste', source: 'Rubrique « ' + sec + ' »', steps: [{ action: it.action, expected: it.expected }], auto: true }); }
    }
  }

  // 3) Bug : étapes pour reproduire + résultat attendu
  if (/bug|anomal|d[ée]faut|incident/i.test((meta && meta.type) || '')) {
    let on = false; const blk = [];
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i]; const t = l.trim(); if (!t) { continue; }
      if (tcIsHeading(l)) { on = TC_REPRO_H.test(tcHeadClean(l)); continue; }
      if (on) blk.push(t);
    }
    const steps = parse(blk.join('\n')).filter(s => s.action);
    if (steps.length) {
      const exp = (typeof ticketExpected === 'function' ? ticketExpected(text) : []).find(x => /attendu|expected/i.test(x.source));
      if (exp && !steps[steps.length - 1].expected) steps[steps.length - 1].expected = exp.text;
      push({ title: 'Reproduire le bug', kind: 'bug', source: 'Étapes pour reproduire', steps, auto: true });
    }
  }

  // 4) Attendus / critères d'acceptation : une vérification par attendu, hors ceux déjà couverts par un scénario
  const covered = new Set(); cases.forEach(c => c.steps.forEach(s => { if (s.expected) covered.add(tcNorm(s.expected)); covered.add(tcNorm(s.action)); }));
  if (typeof ticketExpected === 'function') {
    for (const x of ticketExpected(text)) {
      if (/^Gherkin/.test(x.source)) continue; // déjà couvert par les scénarios Gherkin
      if (/^\s*(?:r[ée]sultats?\s+(?:obtenus?|constat[ée]s?|actuels?)|actual|comportement\s+actuel)/i.test(x.text)) continue; // constat d'un bug, pas un attendu
      const k = tcNorm(x.text); if (!k || covered.has(k)) continue;
      push({ title: 'Vérifier : ' + x.text, kind: 'attendu', source: x.source, steps: [{ action: 'Vérifier : ' + x.text, expected: x.text }], auto: !/^Exigence/.test(x.source) });
    }
  }
  return { cases };
}

/** Texte à analyser pour un ticket lu par fetchStory(). */
function tcTicketText(s) {
  return [s.description, ...(s.acceptance || []).map(a => a.name + ' :\n' + a.text), ...(s.comments || []).map(c => c.replace(/^[^:]*\)\s*:\s*/, ''))].filter(Boolean).join('\n\n');
}

/** Première adresse de site (hors Jira) citée dans le texte : page de départ proposée pour les cas détectés. */
function tcStartUrl(text, site) {
  const host = String(site || '').replace(/^https?:\/\//, '').replace(/\/.*$/, '');
  const urls = String(text || '').match(/https?:\/\/[^\s)>\]"'<]+/g) || [];
  return (urls.find(u => { try { return new URL(u).host !== host && !/atlassian\.net/.test(u); } catch (_) { return false; } }) || '').replace(/[.,;]+$/, '');
}

/** Lit un ticket (lecture seule) et détecte ses cas à tester : { ticket, cases, tests } */
async function tcDetectTicket(key) {
  const s = await fetchStory(key);
  const cfg = await getJiraConfig();
  const text = tcTicketText(s);
  const det = tcDetectFromText(text, { type: s.type });
  const startUrl = tcStartUrl(text, cfg.site);
  // tickets liés / sous-tâches : on ne garde que les tickets de test (type « Test » ou étiquette de test)
  const cand = new Map();
  (s.linkItems || []).forEach(l => cand.set(l.key, { key: l.key, summary: l.summary, status: l.status, relation: l.relation || 'lié à', type: l.type }));
  (s.subtaskItems || []).forEach(l => { if (!cand.has(l.key)) cand.set(l.key, { key: l.key, summary: l.summary, status: l.status, relation: 'sous-tâche', type: l.type }); });
  const keys = [...cand.keys()].slice(0, 30), tests = [];
  const isT = (typeof isTestTicket === 'function') ? isTestTicket : () => false;
  const need = [];
  for (const k of keys) { const c = cand.get(k); if (isT({ type: c.type, labels: [] })) tests.push(c); else need.push(k); }
  if (need.length && typeof jiraSplitTests === 'function') {
    try { const sp = await jiraSplitTests(need); sp.tests.forEach(k => { if (cand.get(k)) tests.push(cand.get(k)); }); } catch (_) { /* étiquettes illisibles : on garde le type */ }
  }
  return { ticket: { key: s.key, type: s.type, summary: s.summary, status: s.status, url: s.url, startUrl }, cases: det.cases, tests, acceptance: typeof acItems === 'function' ? acItems(s) : [] };
}

/** Cas détecté → cas exécutable par l'agent (même forme que jiraTestToCase). */
function tcToCase(c, t, n) {
  return {
    id: 'DT-' + t.key + '-' + String(n).padStart(2, '0'), storyKey: t.key, title: c.title, criteria: [], type: 'Nominal', priority: 'P2', owner: '', preconditions: '', data: '',
    startUrl: t.startUrl || '', proof: true, automatable: true,
    source: 'Jira · cas détecté (' + c.source + ') · ' + t.key, steps: c.steps.map(s => ({ action: s.action, data: s.data || '', expected: s.expected || '' })), status: 'validated'
  };
}

const tcCsv = (rows) => '﻿' + ['Ticket;Type;Origine;Cas;Source;Étapes', ...rows.map(r => [r.ticket, r.type, r.origin, r.title, r.source, r.steps].map(x => '"' + String(x == null ? '' : x).replace(/"/g, '""') + '"').join(';'))].join('\n');

async function tcAutoOn() { try { const { jiraDetectCases } = await chrome.storage.local.get('jiraDetectCases'); return jiraDetectCases !== false; } catch (_) { return true; } }

/** Rendu des résultats de détection d'un ticket (cases à cocher). */
function tcResultHtml(d, i) {
  const t = d.ticket, pill = (txt, c) => `<span style="background:${c};border-radius:8px;padding:0 6px;font-size:11px">${esc(txt)}</span>`;
  const tests = d.tests.length ? `<div class="meta" style="margin-top:4px"><b>🧪 Tickets de test liés (${d.tests.length})</b> — exécutés tels quels</div>` + d.tests.map(x => `<label style="display:block;margin:2px 0"><input type="checkbox" data-tck="${esc(x.key)}" checked> <b>${esc(x.key)}</b> ${esc(x.summary)} <span class="meta">· ${esc(x.relation)}${x.status ? ' · ' + esc(x.status) : ''}</span></label>`).join('') : '';
  const cs = d.cases.length ? `<div class="meta" style="margin-top:4px"><b>📝 Cas écrits dans le ticket (${d.cases.length})</b> — décochés : exigences sans scénario</div>` + d.cases.map((c, n) => `<label style="display:block;margin:2px 0"><input type="checkbox" data-tcc="${i}:${n}" ${c.auto ? 'checked' : ''}> ${esc(c.title)} ${pill(c.source, '#e0e7ff')} <span class="meta">· ${c.steps.length} étape(s)</span></label>${c.steps.length > 1 || c.steps.some(s => s.expected) ? `<details style="margin:0 0 3px 22px"><summary class="meta">voir les étapes</summary><ol style="margin:2px 0 2px 18px;padding:0;font-size:12px">${c.steps.map(s => `<li>${esc(s.action)}${s.expected ? ` <span class="meta">→ ${esc(s.expected)}</span>` : ''}</li>`).join('')}</ol></details>` : ''}`).join('') : '';
  const none = !d.tests.length && !d.cases.length ? '<div class="meta">Aucun cas détecté : ni ticket de test lié, ni scénario Gherkin, ni rubrique « cas à tester », ni critère d’acceptation. Rien n’est inventé.</div>' : '';
  return `<div style="border-top:1px solid var(--bd);margin-top:6px;padding-top:4px"><b>${esc(t.key)}</b> ${esc(t.summary)} ${pill(t.type || 'ticket', '#f1f5f9')}${t.startUrl ? `<div class="meta">Page de départ lue dans le ticket : ${esc(t.startUrl)}</div>` : ''}${tests}${cs}${none}${typeof acBoxHtml === 'function' ? acBoxHtml(d.acceptance, i) : ''}</div>`;
}

/** Ajoute le bloc « 🔍 Détecter les cas à tester » à la carte 🧪 (jira-exec.js). */
function tcMount(card, helpers) {
  const { q, keysOf } = helpers;
  const box = document.createElement('fieldset');
  box.style.cssText = 'border:1px solid var(--bd);border-radius:8px;padding:6px 10px;margin:8px 0';
  box.innerHTML = `<legend><b>② 🔍 Détecter les cas à tester</b></legend>
    <div class="meta">Pour un ticket qui n’est pas (ou pas seulement) un ticket de test — US, bug, ticket de recette — l’outil repère <b>ce qui est écrit</b> : tickets de test liés, scénarios Gherkin, rubriques « cas à tester », étapes pour reproduire, critères d’acceptation. Rien n’est inventé, rien n’est écrit dans Jira.</div>
    <label style="display:block;margin:4px 0"><input type="checkbox" data-tc="auto" checked> 🔍 Détecter automatiquement les cas quand un ticket n’a pas d’étapes, avant de proposer le découpage IA</label>
    <div class="acts"><button data-tc="detect">🔍 Détecter dans les tickets saisis</button><button class="primary" data-tc="run" disabled>▶ Exécuter les cas cochés</button><button data-tc="csv" disabled>⬇ Liste (.csv)</button></div>
    <div class="meta" data-tc="msg"></div><div data-tc="res"></div>`;
  const msgEl = card.querySelector('[data-jx=slot]') || card.querySelector('[data-jx=msg]');
  msgEl.parentNode.insertBefore(box, msgEl);
  const t = (k) => box.querySelector(`[data-tc=${k}]`);
  let found = [];
  chrome.storage.local.get('jiraDetectCases').then((r) => { t('auto').checked = r.jiraDetectCases !== false; }).catch(() => {});
  t('auto').onchange = () => chrome.storage.local.set({ jiraDetectCases: t('auto').checked });
  const rowsOf = () => found.flatMap(d => [...d.tests.map(x => ({ ticket: d.ticket.key, type: d.ticket.type, origin: 'Ticket de test lié', title: x.key + ' ' + x.summary, source: x.relation, steps: '' })), ...d.cases.map(c => ({ ticket: d.ticket.key, type: d.ticket.type, origin: 'Cas écrit', title: c.title, source: c.source, steps: c.steps.map(s => s.action + (s.expected ? ' => ' + s.expected : '')).join(' | ') }))]);
  t('detect').onclick = async () => {
    const keys = keysOf(); if (!keys.length) { t('msg').textContent = 'Saisis au moins une clé de ticket (ou prends le ticket ouvert).'; return; }
    t('detect').disabled = true; t('msg').textContent = '🔍 Lecture et détection…'; found = []; let html = '';
    for (const k of keys) {
      try { const d = await tcDetectTicket(k); found.push(d); html += tcResultHtml(d, found.length - 1); }
      catch (e) { html += `<div class="err m">❌ ${esc(k)} : ${esc(e.message)}</div>`; }
    }
    t('res').innerHTML = html;
    const nT = found.reduce((a, d) => a + d.tests.length, 0), nC = found.reduce((a, d) => a + d.cases.length, 0);
    t('msg').textContent = `✔ ${nT} ticket(s) de test lié(s) et ${nC} cas écrit(s) détectés dans ${found.length} ticket(s). Coche ce que tu veux exécuter.`;
    t('run').disabled = !(nT + nC); t('csv').disabled = !(nT + nC); t('detect').disabled = false;
  };
  t('csv').onclick = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([tcCsv(rowsOf())], { type: 'text/csv' })); a.download = 'cas-a-tester-detectes.csv'; a.click(); };
  t('run').onclick = async () => {
    const keys = [...box.querySelectorAll('[data-tck]:checked')].map(c => c.dataset.tck);
    const extra = []; let n = {};
    box.querySelectorAll('[data-tcc]:checked').forEach(c => { const [i, j] = c.dataset.tcc.split(':').map(Number); const d = found[i]; if (!d) return; n[d.ticket.key] = (n[d.ticket.key] || 0) + 1; extra.push(tcToCase(d.cases[j], d.ticket, n[d.ticket.key])); });
    // ✅ Critères d'acceptation : validation obligatoire s'ils sont présents ; chacun devient une vérification suivie
    const acRows = [];
    for (let i = 0; i < found.length; i++) { const d = found[i]; if (!d.acceptance || !d.acceptance.length) continue;
      if (!acValidated(box, i)) { t('msg').textContent = `⚠ ${d.ticket.key} : valide d’abord les critères d’acceptation (case en bas du bloc ✅).`; return; }
      const have = new Set(extra.flatMap(c => c.steps.map(s => tcNorm(s.expected || s.action))));
      acChosen(box, i, d.acceptance).forEach((c, j) => { const cs = { id: 'AC-' + d.ticket.key + '-' + String(j + 1).padStart(2, '0'), storyKey: d.ticket.key, title: 'Critère ' + c.id + ' : ' + c.text.slice(0, 90), criteria: [c.id], type: 'Nominal', priority: 'P2', owner: '', preconditions: '', data: '', startUrl: d.ticket.startUrl || '', proof: true, automatable: true, source: 'Jira · critère d’acceptation validé · ' + d.ticket.key, steps: [{ action: 'Vérifier : ' + c.text, data: '', expected: c.text }], status: 'validated' };
        if (have.has(tcNorm(c.text))) { const prev = extra.find(x => x.steps.some(s => tcNorm(s.expected || s.action) === tcNorm(c.text))); if (prev) acRows.push({ id: c.id, text: c.text, caseId: prev.id }); return; } extra.push(cs); acRows.push({ id: c.id, text: c.text, caseId: cs.id }); }); }
    if (!keys.length && !extra.length) { t('msg').textContent = 'Coche au moins un cas.'; return; }
    t('run').disabled = true;
    try { t('msg').textContent = ''; const camp = await runJiraTestsInAgent(keys, extra);
      if (acRows.length && camp && camp.runs) { const rows = acRows.map(r => { const ru = camp.runs.find(x => x.caseId === r.caseId); return { id: r.id, text: r.text, verdict: ru ? ru.verdict : 'none', where: ru ? 'cas ' + r.caseId : '' }; }); add('bot', acCoverageHtml(rows), true); } } catch (e) { t('msg').textContent = '❌ ' + e.message; } finally { t('run').disabled = false; }
  };
}
