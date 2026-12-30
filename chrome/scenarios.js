// Scénarios sauvegardés + programmation de leur exécution.
// Fichier SANS DOM : chargé par le panneau ET par le service worker (importScripts) pour gérer les alarmes.
// Tout est stocké dans ce navigateur (chrome.storage.local).

const SCN_KEY = 'scenarios';
const HIST_KEY = 'runHistory';
const HIST_MAX = 200;
const DAYS_FR = ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.'];

async function getScenarios() {
  const { [SCN_KEY]: s = [] } = await chrome.storage.local.get(SCN_KEY);
  return Array.isArray(s) ? s : [];
}
async function setScenarios(list) { await chrome.storage.local.set({ [SCN_KEY]: list }); }
async function getScenario(id) { return (await getScenarios()).find(s => s.id === id) || null; }

// ---------- Mises à jour des cas en direct (agent, scénarios, QA-ALM, Smoke) ----------
// Signature du contenu d’un cas : seul le contenu compte (ni les résultats d’exécution, ni les marqueurs de MAJ).
function hashStr(str) { let h = 5381; for (let i = 0; i < str.length; i++) h = ((h << 5) + h + str.charCodeAt(i)) | 0; return (h >>> 0).toString(36); }
function caseSigOf(t) {
  return hashStr(JSON.stringify([t.title, t.priority, t.prio, t.type, t.criteria, t.dependsOn, t.startUrl, t.data, t.owner,
    (t.steps || []).map(s => { const a = [s.action, s.expected, s.data, s.site || '', s.figma || '']; if (s.tab) a.push(s.tab, s.tabUrl || '', !!s.tabSwitch); return a; })]));
}
/** Marque « modifié » les cas dont le contenu a changé depuis la dernière sauvegarde (horodatage modifiedAt). */
function touchCases(cases, now = new Date().toISOString()) {
  (cases || []).forEach(t => { if (!t || typeof t !== 'object') return; const sig = caseSigOf(t); if (t.sig !== undefined && t.sig !== sig) t.modifiedAt = now; t.sig = sig; });
  return cases;
}
/** État de la mise à jour : null, 'pending' (modifié, pas encore appliqué à une exécution) ou 'applied'. */
function majState(t) { if (!t || !t.modifiedAt) return null; return t.appliedAt && t.appliedAt >= t.modifiedAt ? 'applied' : 'pending'; }
/** Icône MAJ affichée après chaque modification d’un cas, dans tous les modules. */
function majBadge(t) {
  const st = majState(t); if (!st) return '';
  const when = new Date(t.modifiedAt).toLocaleTimeString((self.qaLoc ? self.qaLoc() : 'fr-FR'), { hour: '2-digit', minute: '2-digit' });
  return st === 'pending'
    ? `<span class="maj" title="Modifié à ${when} : appliqué à la prochaine exécution de ce cas" style="font-size:11px;border-radius:6px;padding:1px 6px;background:#fde68a;color:#7c2d12;white-space:nowrap">🔄 MAJ</span>`
    : `<span class="maj" title="Modifié à ${when}, déjà appliqué à une exécution" style="font-size:11px;border-radius:6px;padding:1px 6px;background:#dcfce7;color:#166534;white-space:nowrap">🔄 MAJ appliquée</span>`;
}
/** Copie le contenu à jour d’un cas dans le cas en cours d’exécution (les résultats déjà obtenus sont conservés). */
function applyLiveCase(t, fresh) {
  if (!t || !fresh) return false;
  if (caseSigOf(fresh) === caseSigOf(t)) return false;
  const keep = { lastResult: t.lastResult, replay: t.replay, appliedAt: t.appliedAt };
  Object.keys(t).forEach(k => { if (!(k in keep) && k !== 'id') delete t[k]; });
  Object.assign(t, JSON.parse(JSON.stringify(fresh)), keep, { id: t.id, sig: fresh.sig || caseSigOf(fresh), modifiedAt: fresh.modifiedAt || new Date().toISOString() });
  return true;
}


/** Copie légère d'une suite (sans captures ni résultats d'exécution). */
function lightSuite(suite) {
  return {
    stories: (suite.stories || []).map(st => ({ key: st.key, summary: st.summary, url: st.url, acceptanceCriteria: st.acceptanceCriteria || [], ambiguities: st.ambiguities || [], linkedBugs: st.linkedBugs || [] })),
    testCases: (suite.testCases || []).map(({ lastResult, ...t }) => JSON.parse(JSON.stringify(t))),
    uncovered: suite.uncovered || [],
    agent: suite.agent || null,
    source: suite.source || null,
    figmaRefs: suite.figmaRefs || {},
    e2eSel: suite.e2eSel || undefined
  };
}

/** Crée un scénario, ou met à jour celui d'id donné (nouvelle version). */
async function saveScenario({ id, name, description, suite, agentId }) {
  touchCases(suite && suite.testCases);
  const list = await getScenarios();
  const now = new Date().toISOString();
  let sc = id ? list.find(s => s.id === id) : null;
  if (sc) {
    Object.assign(sc, { name: name || sc.name, description: description ?? sc.description, suite: lightSuite(suite), updatedAt: now, version: (sc.version || 1) + 1 });
  } else {
    sc = { id: 'SCN-' + Date.now().toString(36).toUpperCase(), name: name || 'Scénario', description: description || '', agentId: agentId || (suite.agent && suite.agent.id) || null,
      createdAt: now, updatedAt: now, version: 1, suite: lightSuite(suite), schedule: { type: 'none', enabled: false, notify: true, autoDownload: true, allowSensitive: false }, lastRun: null };
    list.push(sc);
  }
  await setScenarios(list);
  return sc;
}

/** Mémorise dans le scénario les actions des cas réussis (rejeu sans IA), sans changer sa version. */
async function updateScenarioReplay(id, testCases) {
  const list = await getScenarios(); const sc = list.find(s => s.id === id); if (!sc) return;
  let changed = false;
  sc.suite.testCases.forEach(t => { const u = testCases.find(x => x.id === t.id); if (u && u.replay && JSON.stringify(u.replay) !== JSON.stringify(t.replay)) { t.replay = u.replay; changed = true; } });
  if (changed) await setScenarios(list);
}

async function deleteScenario(id) {
  await setScenarios((await getScenarios()).filter(s => s.id !== id));
  if (chrome.alarms) await chrome.alarms.clear('scn:' + id);
}

async function duplicateScenario(id) {
  const sc = await getScenario(id); if (!sc) return null;
  const c = JSON.parse(JSON.stringify(sc));
  c.id = 'SCN-' + Date.now().toString(36).toUpperCase(); c.name += ' (copie)'; c.version = 1; c.lastRun = null;
  c.createdAt = c.updatedAt = new Date().toISOString(); c.schedule = { ...c.schedule, enabled: false };
  const list = await getScenarios(); list.push(c); await setScenarios(list);
  return c;
}

// ---------------- Programmation ----------------

/** Prochaine occurrence (timestamp) d'une planification, ou null. */
function nextOccurrence(sch, from = Date.now()) {
  if (!sch || !sch.enabled || sch.type === 'none') return null;
  if (sch.type === 'once') { const t = new Date(sch.at).getTime(); return t > from ? t : null; }
  if (sch.type === 'interval') { const every = Math.max(1, +sch.every || 1) * 3600e3; return from + every; }
  if (sch.type === 'daily') {
    const [h, m] = String(sch.time || '07:00').split(':').map(Number);
    const days = (sch.days && sch.days.length) ? sch.days : [0, 1, 2, 3, 4, 5, 6];
    for (let k = 0; k < 8; k++) {
      const d = new Date(from); d.setDate(d.getDate() + k); d.setHours(h, m, 0, 0);
      if (d.getTime() > from && days.includes(d.getDay())) return d.getTime();
    }
  }
  return null;
}

function scheduleLabel(sch) {
  if (!sch || !sch.enabled || sch.type === 'none') return 'Non programmé';
  if (sch.type === 'once') return 'Une fois le ' + new Date(sch.at).toLocaleString((self.qaLoc ? self.qaLoc() : 'fr-FR'), { dateStyle: 'short', timeStyle: 'short' });
  if (sch.type === 'interval') return `Toutes les ${sch.every} h`;
  const days = (sch.days && sch.days.length && sch.days.length < 7) ? ' (' + sch.days.slice().sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)).map(d => DAYS_FR[d]).join(' ') + ')' : '';
  return `Tous les jours à ${sch.time}${days}`;
}

/** (Re)crée l'alarme Chrome d'un scénario. Une alarme = un réveil ; le jour de la semaine est vérifié au déclenchement. */
async function syncAlarm(sc) {
  if (!chrome.alarms) return null;
  const name = 'scn:' + sc.id;
  await chrome.alarms.clear(name);
  const when = nextOccurrence(sc.schedule);
  if (!when) return null;
  const opts = { when };
  if (sc.schedule.type === 'interval') opts.periodInMinutes = Math.max(1, +sc.schedule.every || 1) * 60;
  await chrome.alarms.create(name, opts);
  return when;
}

async function updateSchedule(id, schedule) {
  const list = await getScenarios();
  const sc = list.find(s => s.id === id); if (!sc) return null;
  sc.schedule = { ...sc.schedule, ...schedule };
  await setScenarios(list);
  const when = await syncAlarm(sc);
  sc.nextRun = when; await setScenarios(list);
  return sc;
}

async function resyncAllAlarms() {
  const list = await getScenarios();
  for (const sc of list) { sc.nextRun = await syncAlarm(sc); }
  await setScenarios(list);
}

// ---------------- Historique ----------------

/** Version compacte d'une campagne (sans captures) pour l'historique et la régénération du rapport. */
function compactCampaign(c) {
  return { ...c, runs: c.runs.map(r => ({ ...r, steps: r.steps.map(({ screenshot, shotBefore, figmaCheck, ...s }) => (figmaCheck ? { ...s, figmaCheck: { ...figmaCheck, frameImg: undefined } } : s)) })) };
}

async function recordHistory(sc, c, trigger) {
  const pass = c.runs.filter(r => r.verdict === 'PASS').length;
  const entry = { id: 'RUN-' + Date.now().toString(36).toUpperCase(), scenarioId: sc ? sc.id : null, scenarioName: sc ? sc.name : c.title, scenarioVersion: sc ? sc.version : null,
    trigger: trigger || 'manuel', at: c.startedAt, finishedAt: c.finishedAt, pass, fail: c.runs.length - pass, notRun: (c.notRun || []).length,
    verdict: c.runs.length && pass === c.runs.length && !(c.notRun || []).length ? 'PASS' : 'FAIL', campaign: compactCampaign(c) };
  const { [HIST_KEY]: h = [] } = await chrome.storage.local.get(HIST_KEY);
  h.push(entry);
  await chrome.storage.local.set({ [HIST_KEY]: h.slice(-HIST_MAX) });
  if (sc) {
    const list = await getScenarios(); const s = list.find(x => x.id === sc.id);
    if (s) { s.lastRun = { at: entry.at, verdict: entry.verdict, pass, fail: entry.fail, trigger: entry.trigger }; await setScenarios(list); }
  }
  return entry;
}

/** 🗑 Supprime vraiment une exécution de l'historique (+ derniers runs du même instant + dossier de résultats si accessible). */
async function deleteHistoryEntry(id, at) {
  const { [HIST_KEY]: h = [] } = await chrome.storage.local.get(HIST_KEY);
  await chrome.storage.local.set({ [HIST_KEY]: h.filter(e => e.id !== id) });
  let files = 0;
  if (at) {
    try { const { lastAgentRun } = await chrome.storage.local.get('lastAgentRun'); if (lastAgentRun && lastAgentRun.startedAt === at) await chrome.storage.local.remove('lastAgentRun'); } catch (_) { /* ignoré */ }
    try { if (typeof rsDeleteRun === 'function') files = await rsDeleteRun(at); } catch (_) { /* dossier non accessible */ }
  }
  return { files };
}

async function getHistory(scenarioId) {
  const { [HIST_KEY]: h = [] } = await chrome.storage.local.get(HIST_KEY);
  return h.filter(e => !scenarioId || e.scenarioId === scenarioId).reverse();
}

/** Suite à rejouer : les cas validés du scénario prérequis passent avant ceux du scénario ; le 1er cas propre s'enchaîne sur le dernier prérequis (même page, pas de rechargement). */
function withPrerequisite(sc, pre) {
  if (!pre) return sc.suite;
  const pref = (id) => 'PRE-' + id;
  const preCases = (pre.suite.testCases || []).filter(t => t.status === 'validated' && t.automatable !== false)
    .map(t => ({ ...t, id: pref(t.id), dependsOn: t.dependsOn ? pref(t.dependsOn) : undefined, fromPrerequisite: pre.name }));
  if (!preCases.length) return sc.suite;
  const last = preCases[preCases.length - 1].id;
  const own = sc.suite.testCases.map((t, i) => (i === 0 && !t.dependsOn ? { ...t, dependsOn: last } : t));
  return { ...sc.suite, testCases: [...preCases, ...own] };
}
/** Enregistre (ou retire, id vide) le scénario prérequis d'un scénario. */
async function setScenarioPrerequisite(id, preId) {
  const list = await getScenarios();
  const sc = list.find(x => x.id === id); if (!sc) return null;
  sc.prerequisiteId = preId || null;
  await setScenarios(list);
  return sc;
}
