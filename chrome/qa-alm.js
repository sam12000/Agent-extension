// QA-ALM : gestion des tests façon HP ALM (plan, lab, passages, anomalies, couverture) + import / export.
// Données dans chrome.storage.local « almProject ». Les cas générés par l’agent ont un JDD vide (renseigné par le testeur).

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const xmlEsc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]));
const uid = (p) => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const STATUSES = ['Non exécuté', 'PASS', 'FAIL', 'BLOQUÉ'];
const SEVS = ['Bloquante', 'Majeure', 'Mineure', 'Cosmétique'];
const ANO_STATUSES = ['Ouverte', 'En correction', 'Corrigée', 'Fermée'];
const slugA = (s) => String(s || 'qa-alm').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'qa-alm';
const nextId = (prefix, list, field = 'id') => {
  const n = list.reduce((m, x) => { const k = parseInt(String(x[field] || '').replace(/\D/g, ''), 10); return isNaN(k) ? m : Math.max(m, k); }, 0);
  return prefix + '-' + String(n + 1).padStart(3, '0');
};

let P = { folders: [], reqs: [], cases: [], sets: [], runs: [], defects: [] };
let sel = null;      // { kind: 'folder' | 'req' | 'case', id }
/** Filtre par squad : '' = toutes, '__none' = sans squad, sinon id d’agent (liste paramétrée dans Options → Agents). */
let squadFilter = '';
const squadOk = (c) => !squadFilter || (squadFilter === '__none' ? !c.squad : c.squad === squadFilter);
/** Remplit les listes de squads (filtres et éditeur de cas) depuis la configuration des agents. */
async function fillSquadSelects() {
  let agents = [];
  try { agents = (await getAgentsConfig()).agents.filter(a => a.kind !== 'orchestrator'); } catch (_) { agents = []; }
  const list = agents.map(a => `<option value="${esc(a.id)}">${esc(a.icon || '')} ${esc(a.name)}</option>`).join('');
  ['squadFilterPlan', 'squadFilterLab'].forEach(id => {
    const s = $(id); if (!s) return;
    s.innerHTML = '<option value="">Toutes les squads</option>' + list + '<option value="__none">— sans squad</option>';
    s.value = squadFilter;
  });
  const cs = $('cSquad');
  if (cs) { const cur = cs.value; cs.innerHTML = '<option value="">— aucune —</option>' + list; cs.value = cur; }
}
function setSquadFilter(v) {
  squadFilter = v;
  ['squadFilterPlan', 'squadFilterLab'].forEach(id => { const s = $(id); if (s) s.value = v; });
  renderTree(); renderLab(); renderDetail();
}
$('squadFilterPlan').onchange = (e) => setSquadFilter(e.target.value);
$('squadFilterLab').onchange = (e) => setSquadFilter(e.target.value);
let curSet = null;   // jeu sélectionné dans le Lab

async function load() {
  try {
    const { almProject } = await chrome.storage.local.get('almProject');
    if (almProject) P = { folders: [], reqs: [], cases: [], sets: [], runs: [], defects: [], ...almProject };
  } catch (_) { /* stockage indisponible : projet vide */ }
}
async function save() {
  try { touchCases(P.cases); await chrome.storage.local.set({ almProject: P }); } catch (e) { alert('Enregistrement impossible : ' + e.message); }
  renderKpis();
}

/* ---------- Ouverture de QA-ALM (sans condition depuis 3.120) ----------
   « almProject » est le référentiel ouvert (le panneau y crée les bugs et y envoie les cas) ; d'anciens projets
   éventuellement rangés dans « almProjects » restent consultables par le sélecteur « Données ». */
const ALM_EMPTY = () => ({ folders: [], reqs: [], cases: [], sets: [], runs: [], defects: [] });
let almCur = null;
async function almProjectGate() {
  // 3.120 : QA-ALM est ouvert sans condition (plus de liaison avec un projet autorisé, plus de réglage dans les Options) ;
  // tous ses modules sont affichés. Les données d'anciens projets rangés restent accessibles par le sélecteur « Données ».
  const st = await chrome.storage.local.get(['almCurrent', 'almProjects']);
  $('almGate').classList.add('hide'); $('almMain').classList.remove('hide');
  const stash = Object.keys(st.almProjects || {});
  almCur = st.almCurrent || 'QA-ALM';
  const lbl = $('almProj').closest('label');
  if (!stash.length) { lbl.classList.add('hide'); return true; }
  lbl.classList.remove('hide'); lbl.title = 'Données d’anciens projets rangés : choisis lesquelles afficher (aucune autorisation requise)';
  $('almProj').innerHTML = [almCur, ...stash.filter(k => k !== almCur)].map(k => `<option value="${esc(k)}" ${k === almCur ? 'selected' : ''}>${esc(k)}</option>`).join('');
  return true;
}
async function almSwitchProject(next) {
  if (!next || next === almCur) return;
  const st = await chrome.storage.local.get(['almProjects']);
  const stash = { ...(st.almProjects || {}) };
  stash[almCur] = P;
  const nP = stash[next] || ALM_EMPTY(); delete stash[next];
  await chrome.storage.local.set({ almProjects: stash, almProject: nP, almCurrent: next });
  almCur = next; sel = null;
  await load(); renderTree(); renderDetail(); renderBlocks(); renderAnomalies(); renderKpis();
}
function renderKpis() {
  const box = $('almKpis'); if (!box) return;
  const cases = P.cases.length, open = P.defects.filter(d => !/ferm|clos|résolu|resolu/i.test(d.status || '')).length;
  const done = P.cases.filter(c => /^(PASS|FAIL|BLOQUÉ)$/.test(c.status || '')), pass = done.filter(c => c.status === 'PASS').length;
  box.innerHTML = [[cases, 'cas'], [P.reqs.length, 'exigences'], [(P.sets || []).length, 'jeux'], [done.length ? Math.round(pass * 100 / done.length) + ' %' : '—', 'réussite'], [open, 'anomalies ouvertes']]
    .map(([v, l]) => `<div class="alm-kpi"><b>${v}</b><span>${l}</span></div>`).join('');
}

/* ---------- Onglets ---------- */
const TABS = { Plan: 'viewPlan', Lab: 'viewLab', Ano: 'viewAno', Cov: 'viewCov', IO: 'viewIO', Jira: 'viewJira', Pw: 'viewPw', E2E: 'viewE2E' };
/** Modules (onglets) de QA-ALM affichés selon Options → 📋 QA-ALM (tous par défaut). */
const ALM_MODULES = [['Plan', 'Plan de test'], ['Lab', 'Lab'], ['Ano', 'Anomalies'], ['Cov', 'Couverture'], ['IO', 'Import / Export'], ['Jira', 'Jira'], ['Pw', 'Playwright'], ['E2E', 'Construction E2E']];
function almApplyModules(cfg) {
  const mods = (cfg && cfg.modules) || {};
  let curHidden = false;
  ALM_MODULES.forEach(([k]) => { const b = $('tab' + k); if (!b) return; const off = mods[k] === false; b.classList.toggle('hide', off); if (off && !$(TABS[k]).classList.contains('hide')) curHidden = true; });
  if (curHidden) { const first = ALM_MODULES.find(([k]) => mods[k] !== false); if (first) showTab(first[0]); else Object.values(TABS).forEach(v => $(v).classList.add('hide')); }
}
function showTab(name) {
  Object.entries(TABS).forEach(([n, v]) => { $(v).classList.toggle('hide', n !== name); $('tab' + n).className = n === name ? '' : 'ghost'; });
  if (name === 'Lab') renderLab();
  if (name === 'Ano') renderAnomalies();
  if (name === 'Cov') renderCoverage();
  if (name === 'IO') renderExportSets();
  if (name === 'Pw') renderPwSets();
  if (name === 'Jira') renderJiraTab();
  if (name === 'E2E' && typeof e2eRender === 'function') e2eRender();
}
Object.keys(TABS).forEach(n => { $('tab' + n).onclick = () => showTab(n); });

/* ---------- Plan : arborescence ---------- */
/** Origine d’un cas (traçabilité) : QA-ALM (saisi ici), Agent (généré), Importé (CSV/Gherkin/JSON), Playwright (tests externes). */
const ORIGINS = { 'QA-ALM': 'o-qa', 'Agent': 'o-agent', 'Importé': 'o-imp', 'Playwright': 'o-pw' };
function originOf(c) { return (c && c.origin) || 'QA-ALM'; }
function originBadge(c) { const o = originOf(c); return `<span class="tag ${ORIGINS[o] || 'o-qa'}" title="${esc(c && c.source || o)}">${esc(o)}</span>`; }
function folderOfCase(c) { const r = P.reqs.find(x => x.id === c.req); return r ? r.folder : null; }
function ensureFolder() {
  if (!P.folders.length) P.folders.push({ id: uid('f'), name: 'Général' });
  return P.folders[0].id;
}
function lastStatusOf(c) { return c ? c.status : 'Non exécuté'; }
/** Dossiers, exigences et cas repliables (état gardé dans ce navigateur). */
let collapsed = (() => { try { return new Set(JSON.parse(localStorage.getItem('qaAlmCollapsed') || '[]')); } catch (_) { return new Set(); } })();
function toggleCollapse(id) {
  if (collapsed.has(id)) collapsed.delete(id); else collapsed.add(id);
  try { localStorage.setItem('qaAlmCollapsed', JSON.stringify([...collapsed])); } catch (_) { /* préférence non sauvegardée */ }
}
function renderTree() {
  const box = $('tree'); box.innerHTML = '';
  const node = (lvl, label, kind, id, extra = '', hasKids = false) => {
    const d = document.createElement('div');
    d.className = 'node lvl' + lvl + (sel && sel.kind === kind && sel.id === id ? ' sel' : '');
    const car = hasKids ? `<span data-tog="${esc(id)}" style="cursor:pointer;width:14px;display:inline-block">${collapsed.has(id) ? '▸' : '▾'}</span>` : '<span style="width:14px;display:inline-block"></span>';
    d.innerHTML = `${car}<span style="flex:1;margin-left:2px">${esc(label)}</span>${extra}`;
    d.onclick = (ev) => {
      if (ev.target.dataset && ev.target.dataset.tog) { toggleCollapse(id); renderTree(); return; }
      sel = { kind, id }; renderTree(); renderDetail();
    };
    box.appendChild(d);
  };
  if (!P.folders.length && !P.reqs.length) box.innerHTML = '<div class="sub">Aucun dossier. Crée une exigence ou importe un fichier.</div>';
  P.folders.forEach(f => {
    const rs = P.reqs.filter(r => r.folder === f.id);
    node(0, '📁 ' + f.name, 'folder', f.id, `<span class="tag">${rs.length}</span>`, rs.length > 0);
    if (collapsed.has(f.id)) return;
    rs.forEach(r => {
      const cs = P.cases.filter(c => c.req === r.id && squadOk(c));
      node(1, '🎯 ' + (r.key ? r.key + ' · ' : '') + (r.summary || 'Exigence'), 'req', r.id, `<span class="tag">${cs.length}</span>`, cs.length > 0);
      if (collapsed.has(r.id)) return;
      cs.forEach(c => node(2, c.id + ' ' + (c.title || ''), 'case', c.id, originBadge(c) + `<span class="tag st-${esc(c.status.replace('Non exécuté', 'NON'))}">${esc(c.status)}</span>`));
    });
  });
}

function hideAllDetails() { ['planEmpty', 'folderDetail', 'reqDetail', 'caseDetail'].forEach(id => $(id).classList.add('hide')); }
function renderDetail() {
  hideAllDetails();
  if (!sel) { $('planEmpty').classList.remove('hide'); return; }
  if (sel.kind === 'folder') {
    const f = P.folders.find(x => x.id === sel.id); if (!f) return;
    $('folderDetail').classList.remove('hide');
    $('fTitle').textContent = '📁 ' + f.name; $('fName').value = f.name;
    const rs = P.reqs.filter(r => r.folder === f.id);
    $('folderReqs').innerHTML = rs.length ? rs.map(r => `<tr style="cursor:pointer" data-r="${esc(r.id)}"><td>${esc(r.key)}</td><td>${esc(r.summary)}</td><td>${P.cases.filter(c => c.req === r.id && squadOk(c)).length} cas</td></tr>`).join('') : '<tr><td>Aucune exigence dans ce dossier.</td></tr>';
    $('folderReqs').querySelectorAll('tr[data-r]').forEach(tr => tr.onclick = () => { sel = { kind: 'req', id: tr.dataset.r }; renderTree(); renderDetail(); });
    return;
  }
  if (sel.kind === 'req') {
    const r = P.reqs.find(x => x.id === sel.id); if (!r) return;
    $('reqDetail').classList.remove('hide');
    $('rTitle').textContent = '🎯 ' + (r.key ? r.key + ' · ' : '') + (r.summary || 'Exigence');
    $('rKey').value = r.key || ''; $('rSum').value = r.summary || ''; $('reqText').value = r.text || '';
    const cs = P.cases.filter(c => c.req === r.id && squadOk(c));
    $('casesBody').innerHTML = cs.length ? cs.map(c => `<tr style="cursor:pointer" data-id="${esc(c.id)}">
      <td>${esc(c.id)}</td><td>${esc(c.title)} ${majBadge(c)}</td><td>${originBadge(c)}</td><td>${esc(c.prio)}</td><td>${esc(c.owner || '—')}</td><td>${(c.steps || []).length}</td>
      <td><span class="st-${esc(c.status.replace('Non exécuté', 'NON'))}">${esc(c.status)}</span></td></tr>`).join('')
      : '<tr><td colspan="7">Aucun cas. Utilise « Générer les cas avec l’agent » ou « + Cas manuel ».</td></tr>';
    $('casesBody').querySelectorAll('tr[data-id]').forEach(tr => tr.onclick = () => { sel = { kind: 'case', id: tr.dataset.id }; renderTree(); renderDetail(); });
    return;
  }
  if (sel.kind === 'case') {
    const c = P.cases.find(x => x.id === sel.id); if (!c) return;
    $('caseDetail').classList.remove('hide');
    $('cId').textContent = c.id;
    const oc = $('cOrigin'); oc.textContent = originOf(c); oc.className = 'tag ' + (ORIGINS[originOf(c)] || 'o-qa');
    $('cSource').textContent = c.source ? 'Source : ' + c.source : '';
    renderStepView(c);
    $('cTitle').value = c.title || ''; $('cPrio').value = c.prio || 'P2'; $('cType').value = c.type || 'Nominal';
    $('cOwner').value = c.owner || ''; $('cAuto').value = c.auto === false ? 'false' : 'true';
    if ($('cSquad')) $('cSquad').value = c.squad || '';
    $('cUpdates').innerHTML = (c.updates || []).length
      ? '<b>Mises à jour pendant l’exécution</b>' + c.updates.map(u => `<div class="meta">${esc(u.at || '')} · étape ${esc(String(u.step))} : « ${esc(u.before?.action || '')} → ${esc(u.before?.expected || '')} » remplacé par « ${esc(u.after?.action || '')} → ${esc(u.after?.expected || '')} » (${esc(u.source || 'Agent')})</div>`).join('')
      : '';
    $('cPre').value = c.pre || ''; $('cData').value = c.data || ''; $('cUrl').value = c.url || '';
    $('cSteps').value = (c.steps || []).map(s => `${s.action} | ${s.expected}`).join('\n');
    $('caseMsg').textContent = '';
  }
}

$('addFolder').onclick = async () => {
  const name = prompt('Nom du dossier (ex. Parcours achat, Compte client) :'); if (!name || !name.trim()) return;
  const f = { id: uid('f'), name: name.trim() }; P.folders.push(f); sel = { kind: 'folder', id: f.id };
  await save(); renderTree(); renderDetail();
};
$('saveFolder').onclick = async () => {
  const f = P.folders.find(x => x.id === sel.id); if (!f) return;
  f.name = $('fName').value.trim() || f.name; await save(); renderTree(); renderDetail();
};
$('delFolder').onclick = async () => {
  if (!sel || !confirm('Supprimer le dossier, ses exigences et leurs cas ?')) return;
  const rq = P.reqs.filter(r => r.folder === sel.id).map(r => r.id);
  P.cases = P.cases.filter(c => !rq.includes(c.req)); P.reqs = P.reqs.filter(r => r.folder !== sel.id); P.folders = P.folders.filter(f => f.id !== sel.id);
  purgeSets(); sel = null; await save(); renderTree(); renderDetail();
};
$('addReq').onclick = async () => {
  let fid = ensureFolder();
  if (sel) {
    if (sel.kind === 'folder') fid = sel.id;
    else if (sel.kind === 'req') fid = (P.reqs.find(r => r.id === sel.id) || {}).folder || fid;
    else if (sel.kind === 'case') fid = folderOfCase(P.cases.find(x => x.id === sel.id)) || fid;
  }
  const r = { id: uid('r'), folder: fid, key: '', summary: 'Nouvelle exigence', text: '' };
  P.reqs.push(r); sel = { kind: 'req', id: r.id };
  await save(); renderTree(); renderDetail(); $('reqText').focus();
};
$('saveReq').onclick = async () => {
  const r = P.reqs.find(x => x.id === sel.id); if (!r) return;
  r.key = $('rKey').value.trim(); r.summary = $('rSum').value.trim() || r.summary; r.text = $('reqText').value;
  if (!r.key) { const m = r.text.match(/\b([A-Z][A-Z0-9]+-\d+)\b/); if (m) r.key = m[1]; }
  await save(); renderTree(); renderDetail(); $('genMsg').textContent = '✔ Exigence enregistrée.';
};
$('delReq').onclick = async () => {
  if (!sel || !confirm('Supprimer l’exigence et ses cas ?')) return;
  P.cases = P.cases.filter(c => c.req !== sel.id); P.reqs = P.reqs.filter(r => r.id !== sel.id);
  purgeSets(); sel = null; await save(); renderTree(); renderDetail();
};
$('addCase').onclick = async () => {
  const r = P.reqs.find(x => x.id === sel.id); if (!r) return;
  const c = { id: nextId('ALM', P.cases), req: r.id, origin: 'QA-ALM', source: 'Saisi dans QA-ALM', title: 'Nouveau cas', prio: 'P2', type: 'Nominal', owner: '', auto: true, pre: '', data: '', url: '', steps: [], status: 'Non exécuté', comment: '', lastRun: '' };
  P.cases.push(c); sel = { kind: 'case', id: c.id };
  await save(); renderTree(); renderDetail();
};
$('saveCase').onclick = async () => {
  const c = P.cases.find(x => x.id === sel.id); if (!c) return;
  c.title = $('cTitle').value.trim(); c.prio = $('cPrio').value; c.type = $('cType').value; c.owner = $('cOwner').value.trim();
  c.auto = $('cAuto').value === 'true';
  if ($('cSquad')) c.squad = $('cSquad').value;
  c.pre = $('cPre').value; c.data = $('cData').value; c.url = $('cUrl').value.trim();
  c.steps = $('cSteps').value.split('\n').map(l => l.trim()).filter(Boolean).map(l => { const [a, ...e] = l.split('|'); return { action: (a || '').trim(), expected: e.join('|').trim() }; });
  await save(); renderTree(); renderDetail(); $('caseMsg').textContent = '✔ Cas enregistré.';
};
$('delCase').onclick = async () => {
  if (!sel || !confirm('Supprimer ce cas ?')) return;
  const id = sel.id; P.cases = P.cases.filter(c => c.id !== id); P.defects.forEach(d => { if (d.caseId === id) d.caseId = ''; });
  purgeSets(); sel = null; await save(); renderTree(); renderDetail();
};
function purgeSets() { P.sets.forEach(s => s.caseIds = s.caseIds.filter(id => P.cases.some(c => c.id === id))); }

/* ---------- Agent : génération des cas depuis l’exigence ---------- */
/** Génère les cas d'une exigence à partir de son texte (agent de conception) ; renvoie le bilan. */
async function genCasesFor(r, text) {
  const sys = await designSystem(false, text);
  const out = await callLLM(sys, [{ role: 'user', content: 'US à traiter :\n\n' + text + '\n\nRéponds uniquement avec le JSON demandé.' }], { maxTokens: designMaxTokens(await getDesignConfig()) });
  const res = parseJSON(out);
  const list = res.testCases || [];
  const st = (res.stories || [])[0];
  if (st && st.key && !r.key) r.key = st.key;
  if (st && st.summary) r.summary = st.summary;
  list.forEach(tc => P.cases.push(caseFromTc(tc, r.id)));
  return { n: list.length, reply: res.reply || '', uncovered: res.uncovered || [] };
}
$('genCases').onclick = async () => {
  const r = P.reqs.find(x => x.id === sel.id); if (!r) return;
  r.text = $('reqText').value.trim();
  if (!r.text) { $('genMsg').textContent = '❌ Colle d’abord le texte de l’exigence.'; return; }
  await save();
  $('genMsg').textContent = '⏳ L’agent conçoit les cas…';
  try {
    const res = await genCasesFor(r, r.text);
    await save(); renderTree(); renderDetail();
    $('genMsg').textContent = `✅ ${res.n} cas ajouté(s). ${res.reply}` + (res.uncovered.length ? '\nNon couvert : ' + res.uncovered.join(' ; ') : '');
  } catch (e) { $('genMsg').textContent = '❌ ' + e.message; }
};
/** Plan → cas : génère les cas de toutes les exigences du dossier qui n'en ont pas encore. */
$('genFolder').onclick = async () => {
  const f = P.folders.find(x => x.id === sel.id); if (!f) return;
  const reqs = P.reqs.filter(r => r.folder === f.id && (r.text || '').trim() && !P.cases.some(c => c.req === r.id));
  if (!reqs.length) { $('fMsg').textContent = 'Rien à générer : les exigences du dossier ont déjà des cas, ou n’ont pas de texte (importe-les depuis Jira ou colle leur texte).'; return; }
  $('genFolder').disabled = true;
  let total = 0; const failed = [];
  for (let k = 0; k < reqs.length; k++) {
    const r = reqs[k];
    $('fMsg').textContent = `⏳ ${k + 1}/${reqs.length} : ${r.key || r.summary}…`;
    try { total += (await genCasesFor(r, r.text)).n; } catch (e) { failed.push((r.key || r.summary) + ' : ' + e.message); }
  }
  await save(); renderTree(); renderDetail();
  $('genFolder').disabled = false;
  $('fMsg').textContent = `✅ ${total} cas généré(s) pour ${reqs.length} exigence(s).` + (failed.length ? ' ❌ ' + failed.join(' ; ') : '');
};
/** Cas issu de l’agent : JDD toujours vide, identifiant ALM attribué. */
function caseFromTc(tc, reqId) {
  return {
    id: nextId('ALM', P.cases), req: reqId, origin: 'Agent', source: 'Agent' + (tc.storyKey ? ' · ' + tc.storyKey : ''), title: tc.title || 'Cas sans titre', prio: tc.priority || 'P2', type: tc.type || 'Nominal',
    owner: '', auto: tc.automatable !== false, pre: tc.preconditions || '', data: '', url: tc.startUrl || '',
    steps: (tc.steps || []).map(s => ({ action: s.action || '', expected: s.expected || '' })), status: 'Non exécuté', comment: '', lastRun: '', squad: tc.squad || ''
  };
}

/* ---------- Import du jeu courant de l’agent ---------- */
$('importSuite').onclick = async () => {
  const { currentSuite } = await chrome.storage.local.get('currentSuite');
  if (!currentSuite || !(currentSuite.testCases || []).length) { alert('Aucun jeu de cas en cours dans l’agent. Génère d’abord des cas dans le panneau latéral.'); return; }
  importSuiteObject(currentSuite, 'Jeu de l’agent ' + new Date().toLocaleDateString((self.qaLoc ? self.qaLoc() : 'fr-FR')));
  await save(); renderTree(); renderDetail();
  alert(`${currentSuite.testCases.length} cas importé(s).`);
};
/** Ajoute un jeu au format agent (stories + testCases) dans un nouveau dossier. */
function importSuiteObject(suite, folderName) {
  const f = { id: uid('f'), name: folderName }; P.folders.push(f);
  const reqOf = {};
  (suite.stories || []).forEach(s => { const r = { id: uid('r'), folder: f.id, key: s.key || '', summary: s.summary || s.key || 'US', text: (s.acceptanceCriteria || []).map(a => a.id + ' : ' + a.text).join('\n') }; P.reqs.push(r); reqOf[s.key || ''] = r.id; });
  if (!Object.keys(reqOf).length) { const r = { id: uid('r'), folder: f.id, key: '', summary: 'Cas importés', text: '' }; P.reqs.push(r); reqOf[''] = r.id; }
  (suite.testCases || []).forEach(t => {
    const rid = reqOf[t.storyKey || ''] || Object.values(reqOf)[0];
    const c = caseFromTc(t, rid); c.data = ''; P.cases.push(c);
  });
  sel = { kind: 'folder', id: f.id };
  return f;
}

/* ---------- Lab ---------- */
function renderSetSelect() {
  const s = $('setSel'); s.innerHTML = '';
  if (!P.sets.length) { s.innerHTML = '<option value="">— aucun jeu —</option>'; curSet = null; return; }
  if (!P.sets.some(x => x.id === curSet)) curSet = P.sets[0].id;
  P.sets.forEach(x => { const o = document.createElement('option'); o.value = x.id; o.textContent = `${x.name} (${x.caseIds.length})`; if (x.id === curSet) o.selected = true; s.appendChild(o); });
}
/** Cas en échec ou bloqués : ils s’affichent ici dès le blocage, avec modification et déblocage. */
function renderBlocks() {
  const bad = P.cases.filter(c => c.status === 'FAIL' || c.status === 'BLOQUÉ');
  $('blkCount').textContent = bad.length ? '⛔' + bad.length : '';
  $('blockBox').innerHTML = bad.length ? bad.map(c => `<div class="blk"><b>${esc(c.id)} · ${esc(c.title)}</b> <span class="st-${esc(c.status.replace('é', 'e').replace('É', 'E'))}">${esc(c.status)}</span>
    <div class="sub" style="margin:2px 0">${esc(c.comment || 'Sans détail')}</div>
    <div class="row"><button class="ghost" data-mod="${esc(c.id)}" type="button">✏ Modifier</button><button class="ok" data-unb="${esc(c.id)}" type="button">🔓 Débloquer</button></div></div>`).join('')
    : 'Aucun blocage. Les cas en échec ou bloqués pendant l’exécution apparaissent ici.';
  $('blockBox').querySelectorAll('button[data-mod]').forEach(b => b.onclick = () => { sel = { kind: 'case', id: b.dataset.mod }; showTab('Plan'); renderTree(); renderDetail(); });
  $('blockBox').querySelectorAll('button[data-unb]').forEach(b => b.onclick = async () => {
    const c = P.cases.find(x => x.id === b.dataset.unb); if (!c) return;
    c.status = 'Non exécuté'; c.comment = ''; c.lastRun = new Date().toLocaleString((self.qaLoc ? self.qaLoc() : 'fr-FR')) + ' (débloqué)';
    await save(); renderLab(); renderTree();
  });
}
function renderLab() {
  renderSetSelect();
  renderBlocks();
  const set = P.sets.find(x => x.id === curSet);
  const box = $('setCases');
  // Dossier des tests déplié : dossiers → exigences → cas (cases à cocher ; un dossier ou une exigence coche tous ses cas)
  const inSet = (id) => !!set && set.caseIds.includes(id);
  const leafBox = (c) => `<label class="inline" style="display:flex;gap:6px;align-items:center;font-weight:400;margin:3px 0 3px 28px"><input type="checkbox" data-c="${esc(c.id)}" ${inSet(c.id) ? 'checked' : ''}> ${esc(c.id)} · ${esc(c.title || '')} ${originBadge(c)}</label>`;
  const groupBox = (ids, label, lvl) => {
    const all = ids.length && ids.every(inSet), some = ids.some(inSet);
    return `<label style="display:flex;gap:6px;align-items:center;font-weight:${lvl ? 600 : 700};margin:${lvl ? 6 : 10}px 0 2px ${lvl ? 14 : 0}px"><input type="checkbox" data-grp="${esc(ids.join(','))}" ${all ? 'checked' : ''} ${!all && some ? 'data-mixed="1"' : ''}> ${label}</label>`;
  };
  let html = '';
  P.folders.forEach(f => {
    const rs = P.reqs.filter(r => r.folder === f.id);
    const fCases = rs.flatMap(r => P.cases.filter(c => c.req === r.id && squadOk(c))).map(c => c.id);
    html += groupBox(fCases, '📁 ' + esc(f.name) + ` <span class="tag">${fCases.length}</span>`, 0);
    rs.forEach(r => {
      const cs = P.cases.filter(c => c.req === r.id && squadOk(c));
      html += groupBox(cs.map(c => c.id), '🎯 ' + esc((r.key ? r.key + ' · ' : '') + (r.summary || 'Exigence')) + ` <span class="tag">${cs.length}</span>`, 1);
      cs.forEach(c => { html += leafBox(c); });
    });
  });
  const orphans = P.cases.filter(c => !P.reqs.some(r => r.id === c.req));
  if (orphans.length) html += groupBox(orphans.map(c => c.id), '📂 Cas sans exigence', 0) + orphans.map(leafBox).join('');
  box.innerHTML = P.cases.length ? html : '<div class="sub">Aucun cas dans le plan.</div>';
  box.querySelectorAll('input[data-mixed]').forEach(cb => { cb.indeterminate = true; });
  const setIds = async (ids, on) => {
    if (!set) return;
    set.caseIds = on ? [...new Set([...set.caseIds, ...ids])] : set.caseIds.filter(x => !ids.includes(x));
    await save(); renderLab();
  };
  box.querySelectorAll('input[data-c]').forEach(cb => cb.onchange = () => setIds([cb.dataset.c], cb.checked));
  box.querySelectorAll('input[data-grp]').forEach(cb => cb.onchange = () => setIds(cb.dataset.grp.split(',').filter(Boolean), cb.checked));
  const rows = set ? set.caseIds.map(id => P.cases.find(c => c.id === id)).filter(Boolean) : [];
  $('labBody').innerHTML = rows.length ? rows.map(c => `<tr data-c="${esc(c.id)}">
    <td>${esc(c.id)} · ${esc(c.title)} <button class="ok" data-run1="${esc(c.id)}" type="button" title="Exécuter ce cas dans l’agent">▶</button></td>
    <td><select data-st>${STATUSES.map(s => `<option ${s === c.status ? 'selected' : ''}>${s}</option>`).join('')}</select></td>
    <td><input data-cm type="text" value="${esc(c.comment)}"></td>
    <td>${esc(c.lastRun || '—')}</td></tr>`).join('')
    : '<tr><td colspan="4">Coche des cas à gauche pour composer le jeu.</td></tr>';
  $('labBody').querySelectorAll('button[data-run1]').forEach(b => b.onclick = () => runOneCase(b.dataset.run1));
  $('labBody').querySelectorAll('tr[data-c]').forEach(tr => {
    const c = P.cases.find(x => x.id === tr.dataset.c);
    tr.querySelector('[data-st]').onchange = async (e) => { c.status = e.target.value; c.lastRun = new Date().toLocaleString((self.qaLoc ? self.qaLoc() : 'fr-FR')); await save(); renderLab(); };
    tr.querySelector('[data-cm]').onchange = async (e) => { c.comment = e.target.value; await save(); };
  });
  $('runsBody').innerHTML = P.runs.length ? P.runs.slice().reverse().map(r => `<tr>
    <td>${esc(r.date)}</td><td>${esc(r.setName)}</td><td>${r.counts.PASS}</td><td>${r.counts.FAIL}</td><td>${r.counts['BLOQUÉ']}</td><td>${r.counts['Non exécuté']}</td>
    <td><button class="ghost" data-run="${esc(r.id)}" type="button">⬇ JSON</button> <button class="ko" data-del="${esc(r.id)}" type="button">×</button></td></tr>`).join('')
    : '<tr><td colspan="7">Aucun passage enregistré.</td></tr>';
  $('runsBody').querySelectorAll('button[data-run]').forEach(b => b.onclick = () => {
    const r = P.runs.find(x => x.id === b.dataset.run); if (r) dl(JSON.stringify(runToPlaywright(r), null, 2), slugA(r.setName) + '-' + slugA(r.date) + '-resultats.json', 'application/json');
  });
  $('runsBody').querySelectorAll('button[data-del]').forEach(b => b.onclick = async () => { if (!confirm('Supprimer ce passage de l’historique ?')) return; P.runs = P.runs.filter(x => x.id !== b.dataset.del); await save(); renderLab(); });
}
$('setSel').onchange = () => { curSet = $('setSel').value; renderLab(); };
$('newSet').onclick = async () => {
  const name = prompt('Nom du jeu de tests (ex. Non-régression sprint 42) :'); if (!name || !name.trim()) return;
  const s = { id: uid('s'), name: name.trim(), caseIds: [] }; P.sets.push(s); curSet = s.id;
  await save(); renderLab();
};
$('delSet').onclick = async () => {
  if (!curSet || !confirm('Supprimer ce jeu de tests ? Les cas restent dans le plan.')) return;
  P.sets = P.sets.filter(s => s.id !== curSet); curSet = null; await save(); renderLab();
};
$('closeRun').onclick = async () => {
  const set = P.sets.find(s => s.id === curSet);
  if (!set || !set.caseIds.length) { alert('Compose d’abord un jeu de tests.'); return; }
  const results = set.caseIds.map(id => P.cases.find(c => c.id === id)).filter(Boolean).map(c => ({ caseId: c.id, title: c.title, status: c.status, comment: c.comment || '', date: c.lastRun || '', steps: c.steps || [], squad: c.squad || '', updates: c.updates || [] }));
  const counts = { PASS: 0, FAIL: 0, 'BLOQUÉ': 0, 'Non exécuté': 0 };
  results.forEach(r => counts[r.status] = (counts[r.status] || 0) + 1);
  P.runs.push({ id: uid('p'), date: new Date().toLocaleString((self.qaLoc ? self.qaLoc() : 'fr-FR')), setId: set.id, setName: set.name, counts, results });
  await save(); renderLab(); alert(`Passage enregistré : ${counts.PASS} PASS, ${counts.FAIL} FAIL, ${counts['BLOQUÉ']} bloqué(s).`);
};

/** Jeu au format de l’agent (currentSuite) : un cas = un scénario, statut validé pour l’exécution. */
function suiteOf(caseList) {
  const reqs = P.reqs.filter(r => caseList.some(c => c.req === r.id));
  const stories = reqs.map(r => ({
    key: r.key || null, summary: r.summary || r.key || '', acceptanceCriteria: String(r.text || '').split('\n').filter(Boolean).map((t, i) => ({ id: 'CA' + (i + 1), text: t })), ambiguities: [], linkedBugs: []
  }));
  const testCases = caseList.map(c => {
    const r = P.reqs.find(x => x.id === c.req) || {};
    return {
      id: c.id, storyKey: r.key || null, title: c.title, criteria: [], type: c.type, priority: c.prio, owner: c.owner || '',
      preconditions: c.pre || '', data: c.data || '', startUrl: c.url || '', automatable: c.auto !== false,
      steps: (c.steps || []).map(s => ({ action: s.action, expected: s.expected })), status: 'validated'
    };
  });
  return { stories, testCases };
}
/** Envoie des cas à l’agent et demande l’exécution immédiate (le panneau latéral écoute cette demande). */
async function runInAgent(list) {
  const suite = suiteOf(list);
  await chrome.storage.local.set({ currentSuite: suite, almRunRequest: { at: Date.now(), suite } });
}
/** Exécution d’un seul cas, depuis la ligne du Lab. */
async function runOneCase(id) {
  const c = P.cases.find(x => x.id === id); if (!c) return;
  if (!(c.steps || []).length) { $('sendMsg').textContent = '❌ ' + id + ' n’a pas d’étapes.'; return; }
  await runInAgent([c]);
  $('sendMsg').textContent = `▶ ${id} envoyé à l’agent : exécution dans l’onglet actif.`;
}
$('sendAgent').onclick = async () => {
  const set = P.sets.find(s => s.id === curSet);
  const list = set ? set.caseIds.map(id => P.cases.find(c => c.id === id)).filter(Boolean) : [];
  if (!list.length) { $('sendMsg').textContent = '❌ Compose d’abord un jeu de tests.'; return; }
  const noSteps = list.filter(c => !(c.steps || []).length).length;
  const ok = list.filter(c => (c.steps || []).length);
  if (!ok.length) { $('sendMsg').textContent = '❌ Aucun cas n’a d’étapes : ajoute des étapes avant d’exécuter.'; return; }
  await runInAgent(ok);
  $('sendMsg').textContent = `▶ ${ok.length} cas envoyés à l’agent et exécutés dans l’onglet actif${noSteps ? ` (${noSteps} sans étapes, ignorés)` : ''}. Le panneau latéral affiche la progression ; enregistre ensuite le passage ici.`;
};

/* ---------- Anomalies ---------- */
function renderAnomalies() {
  $('aCase').innerHTML = '<option value="">— aucun —</option>' + P.cases.map(c => `<option value="${esc(c.id)}">${esc(c.id)} · ${esc(c.title)}</option>`).join('');
  $('aSev').innerHTML = SEVS.map(s => `<option>${s}</option>`).join('');
  $('aStatus').innerHTML = ANO_STATUSES.map(s => `<option>${s}</option>`).join('');
  $('anoBody').innerHTML = P.defects.length ? P.defects.map(d => `<tr>
    <td>${esc(d.id)}</td><td>${esc(d.title)}<div class="sub" style="margin:0">${esc(d.desc)}</div>${d.shot && String(d.shot).startsWith('data:image/') ? `<img src="${String(d.shot).replace(/[^A-Za-z0-9+\/=:;,.\-]/g, '')}" alt="Capture de l’anomalie" style="max-width:320px;border:1px solid #e3e3e6;border-radius:6px;margin-top:6px">` : ''}</td><td>${esc(d.sev)}</td>
    <td><select data-as="${esc(d.id)}">${ANO_STATUSES.map(s => `<option ${s === d.status ? 'selected' : ''}>${s}</option>`).join('')}</select></td>
    <td>${esc(d.caseId || '—')}</td><td>${esc(d.jira || '—')}${d.jiraStatus ? ' <span class="tag">' + esc(d.jiraStatus) + '</span>' : ''}</td><td><button data-ah="${esc(d.id)}" type="button" title="Version HTML du bug : fiche, capture et tableau global de la page">⬇ HTML</button> <button class="ko" data-ad="${esc(d.id)}" type="button">×</button></td></tr>`).join('')
    : '<tr><td colspan="7">Aucune anomalie.</td></tr>';
  $('anoBody').querySelectorAll('select[data-as]').forEach(s => s.onchange = async () => { const d = P.defects.find(x => x.id === s.dataset.as); d.status = s.value; await save(); });
  $('anoBody').querySelectorAll('button[data-ah]').forEach(b => b.onclick = async () => { try { await downloadDefectsHtml([b.dataset.ah]); } catch (e) { alert('Bug HTML impossible : ' + e.message); } });
  $('anoBody').querySelectorAll('button[data-ad]').forEach(b => b.onclick = async () => {
    // le tableau global partagé passe au premier bug qui y renvoyait
    const gone = P.defects.find(x => x.id === b.dataset.ad), heir = gone && gone.globalHtml && P.defects.find(x => x.globalRef === gone.id);
    if (heir) { Object.assign(heir, { globalTitle: gone.globalTitle, globalHtml: gone.globalHtml, globalCss: gone.globalCss }); delete heir.globalRef; P.defects.forEach(x => { if (x.globalRef === gone.id) x.globalRef = heir.id; }); }
    P.defects = P.defects.filter(x => x.id !== b.dataset.ad); await save(); renderAnomalies(); });
}
$('addAno').onclick = async () => {
  const title = $('aTitle').value.trim(); if (!title) { $('anoMsg').textContent = '❌ Donne un titre à l’anomalie.'; return; }
  P.defects.push({ id: nextId('ANO', P.defects), title, sev: $('aSev').value, status: $('aStatus').value, caseId: $('aCase').value, jira: $('aJira').value.trim(), desc: $('aDesc').value.trim(), date: new Date().toLocaleDateString((self.qaLoc ? self.qaLoc() : 'fr-FR')) });
  await save(); $('aTitle').value = ''; $('aDesc').value = ''; $('aJira').value = ''; $('anoMsg').textContent = '✔ Anomalie ajoutée.'; renderAnomalies();
};
$('htmlAno').onclick = async () => { if (!P.defects.length) { $('anoMsg').textContent = 'Aucune anomalie.'; return; } try { await downloadDefectsHtml(P.defects.map(d => d.id), 'anomalies-qa-alm'); } catch (e) { $('anoMsg').textContent = '❌ ' + e.message; } };
$('csvAno').onclick = () => {
  const cols = ['ID', 'Résumé', 'Description', 'Gravité', 'Statut', 'Cas ALM', 'Clé Jira'];
  const q = (v) => '"' + String(v ?? '').replace(/"/g, '""') + '"';
  const rows = P.defects.map(d => [d.id, d.title, d.desc, d.sev, d.status, d.caseId, d.jira].map(q).join(';'));
  dl('﻿' + cols.map(q).join(';') + '\r\n' + rows.join('\r\n') + '\r\n', 'anomalies-qa-alm.csv', 'text/csv');
};

/* ---------- Couverture ---------- */
function renderCoverage() {
  const rows = P.reqs.map(r => {
    const cs = P.cases.filter(c => c.req === r.id && squadOk(c));
    const n = (s) => cs.filter(c => c.status === s).length;
    const pct = cs.length ? Math.round(100 * n('PASS') / cs.length) : 0;
    return `<tr><td>${esc(r.key)} ${esc(r.summary)}</td><td>${cs.length}</td><td>${n('PASS')}</td><td>${n('FAIL')}</td><td>${n('BLOQUÉ')}</td><td>${n('Non exécuté')}</td><td>${pct} %</td></tr>`;
  });
  $('covBody').innerHTML = rows.join('') || '<tr><td colspan="7">Aucune exigence.</td></tr>';
  const noCase = P.reqs.filter(r => !P.cases.some(c => c.req === r.id)).length;
  const tot = P.cases.length, passed = P.cases.filter(c => c.status === 'PASS').length;
  $('covSum').textContent = `${tot} cas · ${passed} PASS (${tot ? Math.round(100 * passed / tot) : 0} %) · ${noCase} exigence(s) sans cas · ${P.defects.filter(d => d.status !== 'Fermée' && d.status !== 'Corrigée').length} anomalie(s) ouverte(s).`;
}

/* ---------- Export ---------- */
function renderExportSets() {
  const s = $('expSet'); s.innerHTML = '<option value="">Tout le plan</option>' + P.sets.map(x => `<option value="${esc(x.id)}">${esc(x.name)}</option>`).join('');
}
function exportList() {
  const id = $('expSet').value;
  const set = P.sets.find(s => s.id === id);
  return set ? set.caseIds.map(i => P.cases.find(c => c.id === i)).filter(Boolean) : P.cases.slice();
}
function scopeName() { const o = $('expSet').selectedOptions[0]; return slugA(o ? o.textContent : 'tout-le-plan'); }
function dl(content, name, type) {
  const blob = content instanceof Blob ? content : new Blob([content], { type });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}
function needCases(list) { if (!list.length) { $('expMsg').textContent = '❌ Aucun cas dans ce périmètre.'; return false; } return true; }

/** Projet complet ou partiel (réimportable). */
function projectJson(list) {
  const reqIds = new Set(list.map(c => c.req));
  const reqs = P.reqs.filter(r => reqIds.has(r.id));
  const folders = P.folders.filter(f => reqs.some(r => r.folder === f.id));
  return { format: 'qa-alm', version: 2, exportedAt: new Date().toISOString(), folders, reqs, cases: list, sets: P.sets, runs: P.runs, defects: P.defects };
}
/** Lignes à plat (une par étape) pour Excel. */
function flatRows(list) {
  const head = ['ID cas', 'Titre', 'Origine', 'US', 'Résumé US', 'Type', 'Priorité', 'Responsable', 'Automatisable', 'Statut', 'Préconditions', 'Données de test', 'URL de départ', 'N° étape', 'Action', 'Résultat attendu'];
  const rows = [head];
  list.forEach(c => {
    const r = P.reqs.find(x => x.id === c.req) || {};
    const steps = (c.steps || []).length ? c.steps : [{ action: '', expected: '' }];
    steps.forEach((s, i) => rows.push([c.id, i === 0 ? c.title : '', i === 0 ? originOf(c) : '', i === 0 ? (r.key || '') : '', i === 0 ? (r.summary || '') : '', i === 0 ? c.type : '', i === 0 ? c.prio : '', i === 0 ? (c.owner || '') : '', i === 0 ? (c.auto === false ? 'Non' : 'Oui') : '', i === 0 ? c.status : '', i === 0 ? (c.pre || '') : '', i === 0 ? (c.data || '') : '', i === 0 ? (c.url || '') : '', i + 1, s.action, s.expected]));
  });
  return rows;
}
/** Excel 2003 XML (.xls) : ouvrable directement dans Excel, sans dépendance. */
function xlsDocument(rows) {
  const cell = (v) => typeof v === 'number' ? `<Cell><Data ss:Type="Number">${v}</Data></Cell>` : `<Cell><Data ss:Type="String">${xmlEsc(v)}</Data></Cell>`;
  const body = rows.map(r => '<Row>' + r.map(cell).join('') + '</Row>').join('');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<?mso-application progid="Excel.Sheet"?>\n<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"><Worksheet ss:Name="Cas de test"><Table>${body}</Table></Worksheet></Workbook>`;
}
const pwStr = (s) => JSON.stringify(String(s ?? '')).replace(/</g, '\\u003c');
/** Squelette de spec Playwright : un test par cas, une étape par bloc, résultats attendus en assertions à compléter. */
function playwrightSpec(list) {
  const out = ["import { test, expect } from '@playwright/test';", '', '// Généré par QA-ALM. Les locators et les assertions sont à compléter (TODO) ; les données restent à saisir.', ''];
  const groups = {};
  list.forEach(c => { const r = P.reqs.find(x => x.id === c.req) || {}; const k = (r.key ? r.key + ' · ' : '') + (r.summary || 'Sans exigence'); (groups[k] = groups[k] || []).push(c); });
  Object.entries(groups).forEach(([g, cs]) => {
    out.push(`test.describe(${pwStr(g)}, () => {`);
    cs.forEach(c => {
      const fn = c.auto === false ? 'test.skip' : 'test';
      out.push(`  ${fn}(${pwStr(c.id + ' ' + c.title)}, async ({ page }) => {`);
      if (c.pre) out.push(`    // Préconditions : ${String(c.pre).replace(/[\r\n\u2028\u2029]+/g, ' ')}`);
      if (c.data) out.push(`    // Données de test : ${String(c.data).replace(/[\r\n\u2028\u2029]+/g, ' ')}`);
      out.push(`    await page.goto(${pwStr(c.url || 'TODO: URL de départ')});`);
      (c.steps || []).forEach((s, i) => {
        out.push(`    // Étape ${i + 1} : ${String(s.action).replace(/[\r\n\u2028\u2029]+/g, ' ')}`);
        out.push(`    // TODO : localiser l’élément (getByRole / getByLabel / getByTestId) et agir`);
        if (s.expected) out.push(`    // Attendu : ${String(s.expected).replace(/[\r\n\u2028\u2029]+/g, ' ')}  → expect(...)`);
      });
      out.push('  });', '');
    });
    out.push('});', '');
  });
  return out.join('\n');
}
/** Résultats au format JSON proche du reporter Playwright (suites → specs → tests → results). */
function runToPlaywright(run) {
  const map = { PASS: ['expected', 'passed'], FAIL: ['unexpected', 'failed'], 'BLOQUÉ': ['skipped', 'skipped'], 'Non exécuté': ['skipped', 'skipped'] };
  const bySuite = {};
  run.results.forEach(r => {
    const c = P.cases.find(x => x.id === r.caseId) || {}; const rq = P.reqs.find(x => x.id === c.req) || {};
    const t = (bySuite[rq.summary || 'Sans exigence'] = bySuite[rq.summary || 'Sans exigence'] || []);
    const [exp, st] = map[r.status] || map['Non exécuté'];
    t.push({ title: r.caseId + ' ' + r.title, ok: r.status === 'PASS', tests: [{ projectName: 'QA-ALM', expectedStatus: 'passed', status: exp, results: [{ status: st, duration: 0, errors: r.status === 'FAIL' ? [{ message: r.comment || 'FAIL' }] : [], steps: (r.steps || []).map(s => ({ title: s.action, expected: s.expected })), comment: r.comment || '' }] }] });
  });
  const suites = Object.entries(bySuite).map(([title, specs]) => ({ title, specs }));
  const all = run.results;
  // Exécutions (historique du jeu) et anomalies liées aux cas du passage : même schéma que l'export QA007
  const caseIds = new Set(run.results.map(r => r.caseId));
  const executions = P.runs.filter(x => !run.setId || x.setId === run.setId).map(x => ({ date: x.date, set: x.setName, counts: x.counts || {}, results: (x.results || []).map(r => ({ caseId: r.caseId, status: r.status, comment: r.comment || '' })) }));
  const anomalies = P.defects.filter(d => !caseIds.size || !d.caseId || caseIds.has(d.caseId)).map(d => ({ id: d.id, title: d.title, gravite: d.sev, statut: d.status, caseId: d.caseId || '', jira: d.jira || '', jiraStatus: d.jiraStatus || '', description: d.desc || '', date: d.date || '' }));
  return { executions, anomalies, config: { projectName: 'QA-ALM', run: run.setName, date: run.date }, stats: { expected: all.filter(r => r.status === 'PASS').length, unexpected: all.filter(r => r.status === 'FAIL').length, skipped: all.filter(r => r.status === 'BLOQUÉ' || r.status === 'Non exécuté').length }, suites };
}

$('expJson').onclick = () => { const l = exportList(); if (needCases(l)) { dl(JSON.stringify(projectJson(l), null, 2), scopeName() + '-qa-alm.json', 'application/json'); $('expMsg').textContent = `✅ ${l.length} cas (JSON QA-ALM, réimportable).`; } };
$('expCsv').onclick = () => { const l = exportList(); if (needCases(l)) { dl(suiteCsv(suiteOf(l)), scopeName() + '-hpalm.csv', 'text/csv'); $('expMsg').textContent = `✅ ${l.length} cas (CSV, import HP ALM : séparateur « ; »).`; } };
$('expXls').onclick = () => { const l = exportList(); if (needCases(l)) { dl(xlsDocument(flatRows(l)), scopeName() + '.xls', 'application/vnd.ms-excel'); $('expMsg').textContent = `✅ ${l.length} cas (Excel, une ligne par étape).`; } };
$('expFeat').onclick = () => { const l = exportList(); if (needCases(l)) { dl(suiteGherkin(suiteOf(l)), scopeName() + '.feature', 'text/plain'); $('expMsg').textContent = `✅ ${l.length} cas (Gherkin).`; } };
$('expSpec').onclick = () => { const l = exportList(); if (needCases(l)) { dl(playwrightSpec(l), scopeName() + '.spec.ts', 'text/plain'); $('expMsg').textContent = `✅ Spec Playwright : ${l.length} test(s) à compléter (locators et assertions en TODO).`; } };
$('expResJson').onclick = () => {
  const l = exportList(); if (!needCases(l)) return;
  const run = { setName: $('expSet').selectedOptions[0].textContent, date: new Date().toLocaleString((self.qaLoc ? self.qaLoc() : 'fr-FR')), results: l.map(c => ({ caseId: c.id, title: c.title, status: c.status, comment: c.comment || '', steps: c.steps || [] })) };
  dl(JSON.stringify(runToPlaywright(run), null, 2), scopeName() + '-resultats-playwright.json', 'application/json');
  $('expMsg').textContent = `✅ Résultats de ${l.length} cas (statuts actuels du Lab).`;
};
$('expTnr').onclick = () => {
  const l = exportList(); if (!needCases(l)) return;
  const b = tnrBundle(suiteOf(l), { name: scopeName(), title: 'Tests de non-régression' });
  if (!b.included.length) { $('expMsg').textContent = '❌ Aucun cas rejouable : il faut qu’il ait été exécuté par l’agent (sélecteurs enregistrés) et réussi.'; return; }
  dl(tnrZip(b.files), scopeName() + '-tnr.zip', 'application/zip');
  $('expMsg').textContent = `✅ Paquet TNR : ${b.included.length} cas inclus.` + (b.skipped.length ? ` Non inclus : ${b.skipped.join(', ')}` : '');
};

/* ---------- Import ---------- */
/** CSV « ; » (export QA-ALM / HP ALM) : une ligne par étape, l’ID du cas n’est renseigné que sur la première ligne. */
function parseCsvSemi(txt) {
  const rows = []; let row = [], cur = '', q = false;
  txt = txt.replace(/^﻿/, '');
  for (let i = 0; i < txt.length; i++) {
    const ch = txt[i];
    if (q) { if (ch === '"') { if (txt[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += ch; }
    else if (ch === '"') q = true;
    else if (ch === ';') { row.push(cur); cur = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && txt[i + 1] === '\n') i++; row.push(cur); rows.push(row); row = []; cur = ''; }
    else cur += ch;
  }
  if (cur || row.length) { row.push(cur); rows.push(row); }
  return rows.filter(r => r.some(x => x !== ''));
}
function importCsv(txt) {
  const rows = parseCsvSemi(txt); if (rows.length < 2) throw new Error('CSV vide ou sans en-tête.');
  const head = rows[0].map(h => h.trim());
  const col = (name) => head.indexOf(name);
  const ix = { id: col('ID cas'), title: col('Titre'), us: col('US'), sum: col('Résumé US'), type: col('Type'), prio: col('Priorité'), status: col('Statut'), auto: col('Automatisable'), pre: col('Préconditions'), data: col('Données de test'), url: col('URL de départ'), action: col('Action'), exp: col('Résultat attendu') };
  if (ix.id < 0 || ix.action < 0) throw new Error('En-têtes non reconnus : il faut « ID cas » et « Action ».');
  const cases = [];
  let cur = null;
  rows.slice(1).forEach(r => {
    const g = (i) => (i >= 0 && r[i] !== undefined) ? r[i] : '';
    if (g(ix.id).trim()) {
      cur = { id: g(ix.id), title: g(ix.title), us: g(ix.us), sum: g(ix.sum), type: g(ix.type) || 'Nominal', prio: g(ix.prio) || 'P2', auto: g(ix.auto) !== 'Non', pre: g(ix.pre), data: '', url: g(ix.url), steps: [] };
      cases.push(cur);
    }
    if (cur && (g(ix.action).trim() || g(ix.exp).trim())) cur.steps.push({ action: g(ix.action), expected: g(ix.exp) });
  });
  return cases.map(c => ({ key: c.us || '', summary: c.sum || c.us || 'Import CSV', tc: c }));
}
/** Gherkin FR : Fonctionnalité → exigence ; Scénario (tags) → cas ; Soit/Quand/Et = action ; Alors = résultat attendu. */
function importGherkin(txt) {
  const feats = []; let feat = null, scen = null, tags = [], pendingExp = null;
  txt.split(/\r?\n/).forEach(raw => {
    const l = raw.trim();
    if (!l || l.startsWith('#')) return;
    if (l.startsWith('@')) { tags = l.split(/\s+/).filter(Boolean).map(t => t.replace(/^@/, '')); return; }
    const m = l.match(/^(Fonctionnalité|Feature)\s*:\s*(.*)$/i);
    if (m) { feat = { key: (m[2].match(/\b([A-Z][A-Z0-9]+-\d+)\b/) || [''])[0], summary: m[2].trim(), cases: [] }; feats.push(feat); scen = null; tags = []; return; }
    const s = l.match(/^(Scénario|Scenario|Plan du scénario)\s*:\s*(.*)$/i);
    if (s) {
      if (!feat) { feat = { key: '', summary: 'Import Gherkin', cases: [] }; feats.push(feat); }
      scen = { id: (tags.find(t => /^(TC|ALM)-/i.test(t)) || '').toUpperCase(), title: s[2].trim(), prio: (tags.find(t => /^P[123]$/.test(t)) || 'P2'), type: 'Nominal', auto: !tags.includes('manuel'), steps: [], pre: '', data: '', url: '' };
      feat.cases.push(scen); tags = []; return;
    }
    if (!scen) return;
    const st = l.match(/^(Soit|Quand|Et|Mais|Given|When|And|But)\s+(.*)$/i);
    const th = l.match(/^(Alors|Then)\s+(.*)$/i);
    if (st) scen.steps.push({ action: st[2], expected: '' });
    else if (th) { if (scen.steps.length && !scen.steps[scen.steps.length - 1].expected) scen.steps[scen.steps.length - 1].expected = th[2]; else scen.steps.push({ action: '', expected: th[2] }); }
  });
  return feats.map(f => ({ key: f.key, summary: f.summary, cases: f.cases.map(c => ({ id: c.id, title: c.title, prio: c.prio, type: c.type, auto: c.auto, pre: '', data: '', url: '', steps: c.steps })) }));
}
/** Ajoute des exigences et des cas dans un nouveau dossier, avec de nouveaux identifiants. */
function addImported(groups, folderName, origin = 'Importé', source = '') {
  const f = { id: uid('f'), name: folderName }; P.folders.push(f);
  let n = 0;
  groups.forEach(g => {
    const r = { id: uid('r'), folder: f.id, key: g.key || '', summary: g.summary || g.key || 'Import', text: '' };
    P.reqs.push(r);
    (g.cases || []).forEach(c => {
      P.cases.push({ id: nextId('ALM', P.cases), req: r.id, origin, source: source + (c.ref ? ' · ' + c.ref : ''), title: c.title || 'Cas importé', prio: c.prio || 'P2', type: c.type || 'Nominal', owner: '', auto: c.auto !== false, pre: c.pre || '', data: '', url: c.url || '', steps: (c.steps || []).map(s => ({ action: s.action || '', expected: s.expected || '' })), status: 'Non exécuté', comment: '', lastRun: '' });
      n++;
    });
  });
  sel = { kind: 'folder', id: f.id };
  return n;
}
$('impGo').onclick = async () => {
  const file = $('impFile').files[0];
  if (!file) { $('impMsg').textContent = '❌ Choisis un fichier.'; return; }
  try {
    const txt = await file.text();
    const name = file.name.replace(/\.[^.]+$/, '');
    let n = 0;
    if (/\.feature$/i.test(file.name) || /^\s*#?\s*language:/i.test(txt) || /^\s*(Fonctionnalité|Feature)\s*:/im.test(txt)) {
      n = addImported(importGherkin(txt), 'Import ' + name, 'Importé', 'Import ' + file.name);
    } else if (/\.csv$/i.test(file.name) || /^﻿?"ID cas"|^﻿?ID cas/.test(txt)) {
      const parsed = importCsv(txt);
      const groups = []; const byKey = {};
      parsed.forEach(p => { const k = p.key || ''; if (!byKey[k]) { byKey[k] = { key: k, summary: p.summary, cases: [] }; groups.push(byKey[k]); } byKey[k].cases.push({ title: p.tc.title, prio: p.tc.prio, type: p.tc.type, auto: p.tc.auto, pre: p.tc.pre, url: p.tc.url, steps: p.tc.steps }); });
      n = addImported(groups, 'Import ' + name, 'Importé', 'Import ' + file.name);
    } else {
      const j = JSON.parse(txt);
      if (j.format === 'qa-alm') {
        const groups = (j.reqs || []).map(r => ({ key: r.key, summary: r.summary, cases: (j.cases || []).filter(c => c.req === r.id) }));
        n = addImported(groups, 'Import ' + name, 'Importé', 'Import ' + file.name);
      } else if (Array.isArray(j.testCases)) {
        importSuiteObject(j, 'Import ' + name); n = j.testCases.length;
      } else throw new Error('JSON non reconnu (attendu : export QA-ALM ou jeu de l’agent).');
    }
    await save(); renderTree(); renderDetail();
    $('impMsg').textContent = `✅ ${n} cas importé(s) dans un nouveau dossier.`;
  } catch (e) { $('impMsg').textContent = '❌ ' + e.message; }
};

/* ---------- Affichage des étapes : lignes ou colonnes ---------- */
function setStepView(mode) { try { localStorage.setItem('qaAlmStepView', mode); } catch (_) { /* préférence non sauvegardée */ } const c = P.cases.find(x => x.id === (sel && sel.id)); if (c) renderStepView(c); }
/** Étapes du cas, avec les variables {{nom}} remplacées par les données saisies (aperçu du rejeu). */
// Mémorise l’ouverture des étapes (listener, pas d’attribut inline : la CSP de l’extension les bloque)
document.addEventListener('toggle', (e) => {
  if (e.target && e.target.matches && e.target.matches('details.steps-det')) { try { localStorage.setItem('qaAlmStepsOpen', e.target.open ? '1' : '0'); } catch (_) { /* stockage indisponible */ } }
}, true);
function renderStepView(c) {
  const mode = (() => { try { return localStorage.getItem('qaAlmStepView') || 'rows'; } catch (_) { return 'rows'; } })();
  const vars = dataVars(c.data);
  const steps = (c.steps || []).map((s, i) => ({ n: i + 1, action: substData(s.action, vars), expected: substData(s.expected, vars), raw: s.action }));
  const unresolved = steps.some(s => /\{\{[^}]+\}\}/.test(s.action + s.expected));
  const head = `<div class="sub" style="margin:4px 0">${Object.keys(vars).length ? 'Variables : ' + esc(Object.entries(vars).map(([k, v]) => k + ' = ' + v).join(' · ')) : 'Aucune variable de données'}${unresolved ? ' — ⚠ variable non renseignée dans les données' : ''}</div>`;
  if (!steps.length) { $('stepView').innerHTML = head + '<div class="sub">Aucune étape.</div>'; return; }
  const open0 = (() => { try { return localStorage.getItem('qaAlmStepsOpen') !== '0'; } catch (_) { return true; } })();
  if (mode === 'cols') {
    $('stepView').innerHTML = `<details class="steps-det" ${open0 ? 'open' : ''}><summary style="cursor:pointer;font-weight:700">Étapes (${steps.length})</summary>` + head + `<div class="cols-view">${steps.map(s => `<div class="col"><span class="qa-stepn">Pas ${s.n}</span><div style="margin-top:4px">${esc(s.action)}</div><div class="sub" style="margin-top:6px">→ ${esc(s.expected) || '—'}</div></div>`).join('')}</div></details>`;
  } else {
    $('stepView').innerHTML = `<details class="steps-det" ${open0 ? 'open' : ''}><summary style="cursor:pointer;font-weight:700">Étapes (${steps.length})</summary>` + head + `<table class="steps-tbl"><thead><tr><th>Pas</th><th>Action</th><th>Résultat attendu</th></tr></thead><tbody>${steps.map(s => `<tr><td><span class="qa-stepn">Pas ${s.n}</span></td><td>${esc(s.action)}</td><td>${esc(s.expected) || '—'}</td></tr>`).join('')}</tbody></table></details>`;
  }
  $('viewRows').className = mode === 'rows' ? '' : 'ghost'; $('viewCols').className = mode === 'cols' ? '' : 'ghost';
}

/* ---------- Module Playwright : export des tests générés, import des tests externes ---------- */
function renderPwSets() {
  $('pwSet').innerHTML = '<option value="">Tout le plan</option>' + P.sets.map(x => `<option value="${esc(x.id)}">${esc(x.name)}</option>`).join('');
}
function pwList() { const id = $('pwSet').value; const set = P.sets.find(s => s.id === id); return set ? set.caseIds.map(i => P.cases.find(c => c.id === i)).filter(Boolean) : P.cases.slice(); }
function pwExportSpec() { const l = pwList(); if (!l.length) { $('pwMsg').textContent = '❌ Aucun cas dans ce périmètre.'; return; } dl(playwrightSpec(l), 'qa-alm-tests.spec.ts', 'text/plain'); $('pwMsg').textContent = `✅ ${l.length} test(s) exporté(s).`; }
function pwExportResults() {
  const l = pwList(); if (!l.length) { $('pwMsg').textContent = '❌ Aucun cas dans ce périmètre.'; return; }
  const set = P.sets.find(s => s.id === $('pwSet').value);
  const last = set && P.runs.slice().reverse().find(r => r.setId === set.id);
  const run = last || { setName: set ? set.name : 'Tout le plan', date: new Date().toLocaleString((self.qaLoc ? self.qaLoc() : 'fr-FR')), results: l.map(c => ({ caseId: c.id, title: c.title, status: c.status, comment: c.comment || '', steps: c.steps || [] })) };
  dl(JSON.stringify(runToPlaywright(run), null, 2), 'qa-alm-resultats-playwright.json', 'application/json');
  $('pwMsg').textContent = `✅ Résultats ${last ? 'du dernier passage enregistré' : 'des statuts actuels'}.`;
}
/** Lit un fichier de test Playwright : describe → exigence, test → cas, await page.goto → URL, les autres instructions → étapes. */
function parsePwSpec(txt) {
  const lines = txt.split(/\r?\n/);
  const groups = []; let group = null, cur = null, curIndent = -1, lastStep = null;
  const startRe = /^(\s*)(test|test\.skip|test\.only|test\.describe|test\.describe\.serial|describe)\s*(?:\.\w+)?\s*\(\s*(['"`])(.*?)\3/;
  lines.forEach(line => {
    const m = line.match(startRe);
    if (m && /test\.describe|^\s*describe\s*\(/.test(line)) { group = { key: '', summary: m[4], cases: [] }; groups.push(group); cur = null; return; }
    if (m) {
      const skip = /test\.skip/.test(line);
      if (!group) { group = { key: '', summary: 'Tests Playwright importés', cases: [] }; groups.push(group); }
      cur = { title: m[4], prio: 'P2', type: 'Nominal', auto: !skip, pre: '', data: '', url: '', steps: [], code: [], ref: m[4] };
      group.cases.push(cur); curIndent = m[1].length; lastStep = null; return;
    }
    if (!cur) return;
    if (/^\s*\}\);?\s*$/.test(line) && line.match(/^\s*/)[0].length === curIndent) { cur = null; return; }
    const t = line.trim();
    if (!t) return;
    const step = t.match(/^\/\/\s*Étape\s*\d+\s*:\s*(.*)$/i);
    const exp = t.match(/^\/\/\s*Attendu\s*:\s*(.*?)(\s*→.*)?$/i);
    const go = t.match(/page\.goto\(\s*(['"`])(.*?)\1/);
    if (go && !cur.url) { cur.url = go[2]; cur.code.push(t); return; }
    if (step) { cur.steps.push({ action: step[1].trim(), expected: '' }); lastStep = cur.steps[cur.steps.length - 1]; return; }
    if (exp) { if (lastStep) lastStep.expected = exp[1].trim(); return; }
    if (t.startsWith('//') || t.startsWith('/*') || t.startsWith('*')) return;
    if (/^(import|export)\b/.test(t)) return;
    cur.code.push(t);
    if (cur.steps.length < 60 && !/^(\}|\);|\]\);)$/.test(t)) cur.steps.push({ action: t.replace(/;$/, ''), expected: '' });
  });
  return groups.filter(g => g.cases.length);
}
async function pwImport() {
  const file = $('pwFile').files[0];
  if (!file) { $('pwImpMsg').textContent = '❌ Choisis un fichier de test.'; return; }
  try {
    const groups = parsePwSpec(await file.text());
    if (!groups.length) throw new Error('Aucun test trouvé (attendu : test(\'titre\', async ({ page }) => { … })).');
    groups.forEach(g => g.cases.forEach(c => { c.steps = c.steps.slice(0, 60); c.source = 'Playwright · ' + file.name + ' · ' + c.ref; }));
    const n = addImported(groups, 'Playwright ' + file.name, 'Playwright', 'Playwright · ' + file.name);
    await save(); renderTree(); renderDetail(); renderBlocks();
    $('pwImpMsg').textContent = `✅ ${n} test(s) importé(s) dans un nouveau dossier (origine : Playwright).`;
  } catch (e) { $('pwImpMsg').textContent = '❌ ' + e.message; }
}

/* ---------- Boîte de réception : cas envoyés depuis le QA007 ---------- */
async function renderInbox() {
  const { almInbox } = await chrome.storage.local.get('almInbox');
  const n = almInbox && (almInbox.cases || []).length;
  $('inbox').classList.toggle('hide', !n);
  if (!n) return;
  const cur = $('inboxFolder').value;
  $('inboxFolder').innerHTML = '<option value="">— choisir un dossier —</option>' + P.folders.map(f => `<option value="${esc(f.id)}">📁 ${esc(f.name)}</option>`).join('');
  $('inboxFolder').value = cur;
  $('inboxMsg').textContent = `${n} cas en attente (${(almInbox.stories || []).length} US).`;
}
async function importInbox() {
  const { almInbox } = await chrome.storage.local.get('almInbox');
  if (!almInbox || !(almInbox.cases || []).length) { renderInbox(); return; }
  let folderId = $('inboxFolder').value;
  const newName = $('inboxNew').value.trim();
  if (!folderId && !newName) { $('inboxMsg').textContent = '❌ Choisis un dossier ou tape le nom d’un nouveau dossier.'; return; }
  if (!folderId) { const f = { id: uid('f'), name: newName }; P.folders.push(f); folderId = f.id; }
  const stories = almInbox.stories || [];
  let added = 0, skipped = 0;
  almInbox.cases.forEach(tc => {
    const key = tc.storyKey || '';
    let r = P.reqs.find(x => x.folder === folderId && (x.key || '') === key);
    if (!r) {
      const st = stories.find(s => s.key === key) || {};
      const text = (st.acceptanceCriteria || []).map(a => `${a.id || ''} ${a.text || ''}`.trim()).join('\n');
      r = { id: uid('r'), folder: folderId, key, summary: st.summary || key || 'Cas de l’agent', text };
      P.reqs.push(r);
    }
    if (P.cases.some(c => c.req === r.id && c.origin === 'Agent' && c.title === tc.title)) { skipped++; return; }
    P.cases.push(caseFromTc(tc, r.id)); added++;
  });
  await save();
  await chrome.storage.local.remove('almInbox');
  $('inboxNew').value = '';
  renderTree(); renderDetail(); renderInbox();
  $('inboxMsg').textContent = `✅ ${added} cas importé(s)` + (skipped ? `, ${skipped} déjà présent(s)` : '') + '.';
}
$('inboxImport').onclick = importInbox;
$('inboxClear').onclick = async () => { await chrome.storage.local.remove('almInbox'); renderInbox(); };

/* ---------- Démarrage ---------- */
chrome.storage.onChanged && chrome.storage.onChanged.addListener(async (c) => { if (c.almProject) { await load(); renderTree(); renderDetail(); renderBlocks(); renderKpis(); } if (c.almInbox) renderInbox(); if (c.agentsCfg) fillSquadSelects(); });
(async function init() {
  $('almProj').onchange = (e) => almSwitchProject(e.target.value);
  chrome.storage.onChanged && chrome.storage.onChanged.addListener((c) => {
    if (c.jira) { const a = ((c.jira.oldValue || {}).projects || []).join(','), b = ((c.jira.newValue || {}).projects || []).join(','); if (a !== b) location.reload(); }
    // almCfg (projets / modules d'Options) n'est plus utilisé depuis 3.120
  });
  if (!(await almProjectGate())) return;
  await load();
  renderKpis();
  renderTree(); renderDetail(); renderBlocks(); renderInbox(); fillSquadSelects();
  $('viewRows').onclick = () => setStepView('rows');
  $('viewCols').onclick = () => setStepView('cols');
  $('pwSpec').onclick = () => pwExportSpec();
  $('pwRes').onclick = () => pwExportResults();
  $('pwImport').onclick = () => pwImport();
})();


/* ---------- Renommer, copier / couper / coller dans le plan ---------- */
let clip = null; // { kind: 'case' | 'req' | 'folder', id, mode: 'copy' | 'cut' }
const cpMsg = (t) => { $('cpMsg').textContent = t; };
const nodeOf = () => {
  if (!sel) return null;
  if (sel.kind === 'folder') return { kind: 'folder', obj: P.folders.find(f => f.id === sel.id) };
  if (sel.kind === 'req') return { kind: 'req', obj: P.reqs.find(r => r.id === sel.id) };
  if (sel.kind === 'case') return { kind: 'case', obj: P.cases.find(c => c.id === sel.id) };
  return null;
};
$('renSec').onclick = async () => {
  const n = nodeOf(); if (!n || !n.obj) { cpMsg('Sélectionne un dossier, une exigence ou un cas à renommer.'); return; }
  const cur = n.kind === 'folder' ? n.obj.name : n.kind === 'req' ? (n.obj.summary || '') : (n.obj.title || '');
  const name = prompt('Nouveau nom :', cur); if (name === null || !name.trim()) return;
  if (n.kind === 'folder') n.obj.name = name.trim();
  else if (n.kind === 'req') n.obj.summary = name.trim();
  else n.obj.title = name.trim();
  await save(); renderTree(); renderDetail(); cpMsg('✅ Renommé.');
};
$('cpCopy').onclick = () => setClip('copy');
$('cpCut').onclick = () => setClip('cut');
function setClip(mode) {
  const n = nodeOf(); if (!n || !n.obj) { cpMsg('Sélectionne un dossier, une exigence ou un cas.'); return; }
  if (mode === 'cut' && n.kind === 'folder') { cpMsg('Un dossier se copie ; il ne se déplace pas (les dossiers sont au premier niveau).'); return; }
  clip = { kind: n.kind, id: n.obj.id, mode };
  cpMsg(`${mode === 'cut' ? '✂ Coupé' : '⧉ Copié'} : ${n.kind === 'folder' ? n.obj.name : n.kind === 'req' ? (n.obj.summary || 'exigence') : n.obj.id}. Sélectionne la destination puis « 📌 Coller ici ».`);
}
function cloneCaseInto(c, reqId) {
  const copy = JSON.parse(JSON.stringify(c));
  copy.id = nextId('ALM', P.cases); copy.req = reqId; copy.title = (c.title || 'Cas') + ' (copie)';
  copy.updates = []; P.cases.push(copy); return copy;
}
function cloneReqInto(r, folderId) {
  const nr = { ...JSON.parse(JSON.stringify(r)), id: uid('r'), folder: folderId, summary: (r.summary || 'Exigence') + ' (copie)' };
  P.reqs.push(nr);
  P.cases.filter(c => c.req === r.id).forEach(c => cloneCaseInto(c, nr.id));
  return nr;
}
$('cpPaste').onclick = async () => {
  if (!clip) { cpMsg('Rien à coller : copie ou coupe d’abord.'); return; }
  const n = nodeOf(); if (!n || !n.obj) { cpMsg('Choisis la destination (dossier, exigence ou cas).'); return; }
  let folderId = null, reqId = null;
  if (n.kind === 'folder') folderId = n.obj.id;
  else if (n.kind === 'req') { reqId = n.obj.id; folderId = n.obj.folder; }
  else { reqId = n.obj.req; const r = P.reqs.find(x => x.id === reqId); folderId = r ? r.folder : null; }
  const src = clip.kind === 'case' ? P.cases.find(c => c.id === clip.id) : clip.kind === 'req' ? P.reqs.find(r => r.id === clip.id) : P.folders.find(f => f.id === clip.id);
  if (!src) { cpMsg('L’élément copié n’existe plus.'); clip = null; return; }
  if (clip.kind === 'folder' && clip.mode === 'cut') { cpMsg('Un dossier se copie ; il ne se déplace pas.'); return; }
  if (clip.kind === 'case') {
    if (!reqId) {
      if (!folderId) { cpMsg('Destination invalide.'); return; }
      const nr = { id: uid('r'), folder: folderId, key: '', summary: 'Cas copiés', text: '' }; P.reqs.push(nr); reqId = nr.id;
    }
    if (clip.mode === 'copy') cloneCaseInto(src, reqId); else src.req = reqId;
  } else if (clip.kind === 'req') {
    if (!folderId) { cpMsg('Choisis un dossier de destination.'); return; }
    if (clip.mode === 'copy') cloneReqInto(src, folderId); else src.folder = folderId;
  } else {
    const nf = { id: uid('f'), name: src.name + ' (copie)' }; P.folders.push(nf);
    P.reqs.filter(r => r.folder === src.id).forEach(r => cloneReqInto(r, nf.id));
  }
  if (clip.mode === 'cut') clip = null;
  await save(); renderTree(); renderDetail(); cpMsg('✅ Collé.');
};
$('cpCaseVar').onclick = () => {
  const r = variabilizeFields([$('cSteps').value, $('cPre').value], dataVars($('cData').value));
  const n = Object.keys(r.data).length;
  if (!n) { $('caseMsg').textContent = 'Aucune valeur entre « » à transformer (ex. Saisir « 4970 » dans le champ carte).'; return; }
  $('cSteps').value = r.texts[0]; $('cPre').value = r.texts[1]; $('cData').value = appendDataLines($('cData').value, r.data);
  $('caseMsg').textContent = `🔤 ${n} variable(s) créée(s) : ` + Object.entries(r.data).map(([k, v]) => `{{${k}}} = ${v}`).join(' ; ') + ' — enregistre le cas.';
};

/* ---------- Jira (lecture seule) : US → exigences, bugs → anomalies ---------- */
let jiraRows = [];
async function renderJiraTab() {
  try {
    const ps = await listProjects(); const curP = $('jiraProject').value;
    $('jiraProject').innerHTML = '<option value="">Tous les projets</option>' + ps.map(p => `<option value="${esc(p.key)}">${esc(p.name)} (${esc(p.key)})</option>`).join('');
    $('jiraProject').value = curP;
  } catch (_) { /* projets indisponibles : pas de filtre projet */ }
  try {
    const fs = await favouriteFilters();
    $('jiraFav').innerHTML = fs.length ? '<option value="">Mes filtres favoris…</option>' + fs.map(x => `<option value="${esc(x.jql)}">⭐ ${esc(x.name)}</option>`).join('') : '<option value="">Aucun filtre favori</option>';
  } catch (_) { $('jiraFav').innerHTML = '<option value="">Filtres favoris indisponibles</option>'; }
  try {
    const ags = (await getAgentsConfig()).agents.filter(a => a.kind !== 'orchestrator' && a.jiraJql);
    const cur = $('jiraSquad').value;
    $('jiraSquad').innerHTML = '<option value="">Toutes les squads</option>' + ags.map(a => `<option value="${esc(a.id)}">${esc(a.icon || '')} ${esc(a.name)}</option>`).join('');
    $('jiraSquad').value = cur;
  } catch (_) { /* agents illisibles : pas de filtre squad */ }
  try {
    const cfg = await getJiraConfig();
    $('jiraStat').textContent = cfg.site ? `Site : ${cfg.site} · ${{ token: 'jeton API', pat: 'jeton PAT', mcp: 'serveur MCP' }[cfg.auth] || 'session Chrome'}` : '⚠ Site Jira non configuré : Options → Jira.';
    const pn = privateModeNote(cfg); if (pn) $('jiraStat').textContent += ' · ' + pn;
  } catch (_) { $('jiraStat').textContent = ''; }
}
async function jiraCheckUi() {
  $('jiraMsg').textContent = 'Test de connexion…';
  try { const who = await jiraTestConnection(); $('jiraMsg').textContent = '✅ Connecté en lecture : ' + who; }
  catch (e) { $('jiraMsg').textContent = '❌ ' + e.message; }
}
async function jiraSearchUi() {
  let text = $('jiraQ').value.trim();
  const type = $('jiraType').value;
  let jql = $('jiraJql').value.trim();
  const project = $('jiraProject').value, status = $('jiraStatus').value;
  const sprint = $('jiraSprint').checked, mine = $('jiraMine').checked;
  // Une requête JQL saisie dans la zone de recherche est reprise telle quelle
  if (!jql && /[=~]|\b(AND|OR|ORDER)\b/i.test(text)) { jql = text; text = ''; }
  if (!text && !jql && !project && !status && !sprint && !mine && !$('jiraSquad').value) { $('jiraMsg').textContent = '❌ Saisis des clés (QA-42, QA-43), une requête JQL, ou choisis un filtre.'; return; }
  $('jiraMsg').textContent = 'Recherche en cours…';
  try {
    const sq = (await getAgentsConfig()).agents.find(a => a.id === $('jiraSquad').value);
    const r = await searchIssues({ text, jql, type, project, status, sprint, mine, squadJql: sq ? sq.jiraJql : '' });
    jiraRows = r.issues;
    $('jiraMsg').textContent = `${r.issues.length} ticket(s)` + (r.missing && r.missing.length ? ' · introuvables : ' + r.missing.join(' ; ') : '') + (r.next ? ' · d’autres résultats : affine la requête' : '');
    renderJiraRows();
  } catch (e) { $('jiraMsg').textContent = '❌ ' + e.message; }
}
function renderJiraRows() {
  $('jiraBody').innerHTML = jiraRows.map((i, k) => `<tr><td>${esc(i.key)}</td><td>${esc(i.summary)}</td><td>${esc(i.type)}</td><td>${esc(i.status)}</td><td>${esc(i.assignee)}</td>
    <td>${isAppStory(i) ? `<span class="tag o-qa" title="Application mobile : pas d’exécution dans le navigateur, rédaction des cas possible">📱 App mobile · hors exécution web</span> ` : ''}${isTestType(i.type)
      ? `<button type="button" class="ghost" data-jr="test" data-k="${k}">🧪 Importer le test</button>${isAppStory(i) ? '' : ` <button type="button" class="ghost" data-jr="run" data-k="${k}">▶ Exécuter</button>`}`
      : `<button type="button" class="ghost" data-jr="req" data-k="${k}">➕ Exigence</button> <button type="button" class="ghost" data-jr="ano" data-k="${k}">🐞 Anomalie</button>${isBugType(i.type) && !isAppStory(i) ? ` <button type="button" class="ghost" data-jr="repro" data-k="${k}">▶ Reproduire</button>` : ''}`}</td></tr>`).join('')
    || '<tr><td colspan="6">Aucun ticket.</td></tr>';
}
$('jiraBody').onclick = async (ev) => {
  const b = ev.target.closest('button[data-jr]'); if (!b) return;
  const row = jiraRows[+b.dataset.k]; if (!row) return;
  b.disabled = true;
  try {
    if (b.dataset.jr === 'req') await importJiraStory(row.key);
    else if (b.dataset.jr === 'test') await importJiraTest(row.key);
    else if (b.dataset.jr === 'run') await runJiraTestInQaAlm(row.key);
    else if (b.dataset.jr === 'repro') await runJiraBugInQaAlm(row.key);
    else await importJiraBug(row);
  }
  catch (e) { $('jiraMsg').textContent = '❌ ' + e.message; }
  finally { b.disabled = false; }
};
async function importJiraStory(key) {
  const s = await fetchStory(key);
  const acc = s.acceptance || [];
  const xp = typeof ticketExpected === 'function' ? ticketExpected([s.description, ...acc.map(a => a.text), ...(s.comments || [])].join('\n\n')) : [];
  const text = [s.description || '', ...acc.map(a => `${a.name} : ${a.text}`), xp.length ? 'Attendus détectés :\n' + xp.map(x => '- ' + x.text).join('\n') : ''].filter(Boolean).join('\n\n');
  const existing = P.reqs.find(r => r.key === s.key);
  if (existing) { existing.summary = s.summary || s.key; existing.text = text; $('jiraMsg').textContent = `↻ ${s.key} mise à jour (exigence existante).`; sel = { kind: 'req', id: existing.id }; }
  else { const r = { id: uid('r'), folder: ensureFolder(), key: s.key, summary: s.summary || s.key, text }; P.reqs.push(r); sel = { kind: 'req', id: r.id }; $('jiraMsg').textContent = `✅ ${s.key} importée comme exigence (${acc.length} critère(s) de la fiche).`; }
  await save(); renderTree(); renderDetail();
}
/** Importe un test Jira/Xray comme cas (étapes incluses) : exigence = US parente si elle existe, sinon le test lui-même. */
async function importJiraTest(key) {
  const t = await fetchJiraTest(key);
  if (!t.steps.length) throw new Error(t.key + ' : aucune étape trouvée (ni Xray, ni liste dans la description).');
  const tc = jiraTestToCase(t);
  const rk = t.parent || t.key;
  let req = P.reqs.find(r => r.key === rk);
  if (!req) { req = { id: uid('r'), folder: ensureFolder(), key: rk, summary: rk === t.key ? t.summary : rk, text: '' }; P.reqs.push(req); }
  let c = P.cases.find(x => x.jira === t.key);
  const created = !c;
  if (c) { c.title = tc.title; c.steps = tc.steps.map(s => ({ action: s.action, expected: s.expected })); c.url = t.url; c.source = tc.source; }
  else {
    c = caseFromTc(tc, req.id); c.origin = 'Importé'; c.jira = t.key; c.url = t.url;
    P.cases.push(c);
  }
  sel = { kind: 'case', id: c.id };
  $('jiraMsg').textContent = `${created ? '✅' : '↻'} ${t.key} ${created ? 'importé' : 'mis à jour'} comme cas ${c.id} (${c.steps.length} étape(s), source : ${t.source || 'aucune'}).` + (t.warning ? ' ℹ ' + t.warning : '');
  await save(); renderTree(); renderDetail();
  return c;
}
/** Importe le test puis l’envoie à l’agent pour exécution immédiate (le passage se réenregistre ensuite depuis le Lab). */
async function runJiraTestInQaAlm(key) {
  const c = await importJiraTest(key);
  await runOneCase(c.id);
  $('jiraMsg').textContent = `▶ ${c.id} envoyé à l’agent : exécution dans l’onglet actif.`;
}
/** Anomalie → un seul cas de reproduction (étapes + résultat attendu), rangé sous l’US parente ou l’anomalie. */
async function importJiraBugRepro(key) {
  const b = await fetchJiraBugRepro(key);
  const tc = bugReproToCase(b);
  const rk = b.parent || b.key;
  let req = P.reqs.find(r => r.key === rk);
  if (!req) { req = { id: uid('r'), folder: ensureFolder(), key: rk, summary: rk === b.key ? b.summary : rk, text: '' }; P.reqs.push(req); }
  let c = P.cases.find(x => x.jiraRepro === b.key);
  const created = !c;
  if (c) { c.title = tc.title; c.pre = tc.preconditions; c.steps = tc.steps.map(s => ({ action: s.action, expected: s.expected })); c.source = tc.source; }
  else { c = caseFromTc(tc, req.id); c.origin = 'Importé'; c.jiraRepro = b.key; c.url = b.url; P.cases.push(c); }
  sel = { kind: 'case', id: c.id };
  $('jiraMsg').textContent = `${created ? '✅' : '↻'} Reproduction ${b.key} : ${c.steps.length} étape(s) (${b.source}).` + (b.warning ? ' ℹ ' + b.warning : '');
  await save(); renderTree(); renderDetail();
  return c;
}
/** Crée (ou met à jour) la reproduction d’une anomalie puis l’envoie à l’agent pour exécution. */
async function runJiraBugInQaAlm(key) {
  const c = await importJiraBugRepro(key);
  await runOneCase(c.id);
  $('jiraMsg').textContent = `▶ Reproduction ${key} (${c.id}) envoyée à l’agent : exécution dans l’onglet actif.`;
}
async function importJiraBug(row) {
  const ex = P.defects.find(d => d.jira === row.key);
  if (ex) { ex.jiraStatus = row.status; $('jiraMsg').textContent = `↻ ${row.key} déjà liée à ${ex.id}.`; }
  else {
    P.defects.push({ id: nextId('ANO', P.defects), title: row.summary, sev: 'Majeure', status: 'Ouverte', caseId: '', jira: row.key, jiraStatus: row.status, desc: '', date: new Date().toLocaleDateString((self.qaLoc ? self.qaLoc() : 'fr-FR')) });
    $('jiraMsg').textContent = `✅ ${row.key} ajoutée aux anomalies.`;
  }
  await save(); renderAnomalies();
}
async function syncJiraStatuses() {
  const linked = P.defects.filter(d => d.jira);
  if (!linked.length) { $('jiraMsg').textContent = 'Aucune anomalie liée à Jira.'; return; }
  let ok = 0; const errs = [];
  for (const d of linked) {
    try { const i = await jiraGet('/rest/api/3/issue/' + d.jira, { fields: 'status' }); d.jiraStatus = (i.fields && i.fields.status && i.fields.status.name) || ''; ok++; }
    catch (e) { errs.push(d.jira + ' : ' + e.message); }
  }
  await save(); renderAnomalies();
  $('jiraMsg').textContent = `🔄 ${ok}/${linked.length} statut(s) actualisé(s)` + (errs.length ? ' · ' + errs.join(' ; ') : '');
}
$('jiraCheck').onclick = jiraCheckUi;
$('jiraSearch').onclick = jiraSearchUi;
$('jiraFav').onchange = () => { if ($('jiraFav').value) { $('jiraJql').value = $('jiraFav').value; $('jiraJql').closest('details').open = true; jiraSearchUi(); } };
$('jiraQ').addEventListener('keydown', (e) => { if (e.key === 'Enter') jiraSearchUi(); });
$('jiraSync').onclick = syncJiraStatuses;
