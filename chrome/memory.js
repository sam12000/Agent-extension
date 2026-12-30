// Mémoire des tests LOCALE : uniquement dans ce navigateur (chrome.storage.local), aucune base de données, aucun serveur.
// Sert à « apprendre » des exécutions passées : les plus proches de la demande sont jointes au prompt du plan.
// Désactivable, exportable / importable en fichier JSON, effaçable depuis les Options.

const MEM_KEY = 'testMemory';
const MEM_MAX = 150;          // exécutions conservées (les plus anciennes sont supprimées)
const MEM_SEND_MAX = 3;       // exécutions jointes à une demande de plan
const STOP_FR = new Set('le la les un une des de du d l et ou à au aux en dans sur pour par avec sans que qui quoi est sont être a ai je tu il elle on nous vous ils ce cet cette ces mon ma mes ton ta tes son sa ses puis alors doit doivent page site clic cliquer bouton teste tester test'.split(' '));

async function memoryEnabled() {
  const { memoryCfg = {} } = await chrome.storage.local.get('memoryCfg');
  return memoryCfg.enabled !== false;
}

async function getMemory() {
  const { [MEM_KEY]: m = [] } = await chrome.storage.local.get(MEM_KEY);
  return Array.isArray(m) ? m : [];
}

function tokens(text) {
  return String(text || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .split(/[^a-z0-9-]+/).filter(w => w.length > 2 && !STOP_FR.has(w));
}

/** Résumé texte d'une exécution (sans capture ni identifiant). */
function summarizeRun(r) {
  const lines = [
    `Cas : ${r.plan.title} — ${r.verdict} — ${new Date(r.startedAt).toLocaleDateString((self.qaLoc ? self.qaLoc() : 'fr-FR'))}${r.plan.jiraKey ? ' — ' + r.plan.jiraKey : ''}`
  ];
  r.steps.forEach((s, i) => {
    const ok = s.actions.filter(a => a.ok && a.locator);
    const locs = [...new Set(ok.map(a => a.locator))].slice(0, 4);
    const errs = s.actions.filter(a => a.ok === false).map(a => `${a.type}: ${a.error}`).slice(0, 2);
    const a11y = s.actions.filter(a => a.a11y).map(a => a.a11y.violations.map(v => `${v.id}×${v.count}`).join(', ') || '0 violation');
    lines.push(`${i + 1}. [${(s.status || '').toUpperCase()}] ${s.action}${s.reason ? ' → ' + s.reason : ''}`
      + (locs.length ? `\n   locators OK : ${locs.join(' | ')}` : '')
      + (errs.length ? `\n   erreurs : ${errs.join(' ; ')}` : '')
      + (a11y.length ? `\n   a11y : ${a11y.join(' ; ')}` : '')
      + `\n   ${s.actions.length} action(s)`);
  });
  if (r.error) lines.push('Erreur technique : ' + r.error);
  return lines.join('\n').slice(0, 2500);
}

/** Enregistre une exécution terminée (appelé en fin de run si la mémoire est activée). */
async function rememberRun(r) {
  if (!(await memoryEnabled())) return false;
  const mem = await getMemory();
  mem.push({
    id: r.startedAt,
    date: r.startedAt,
    title: r.plan.title,
    jiraKey: r.plan.jiraKey || null,
    verdict: r.verdict,
    keywords: [...new Set(tokens(r.plan.title + ' ' + (r.plan.jiraKey || '') + ' ' + r.steps.map(s => s.action + ' ' + s.expected).join(' ')))].slice(0, 80),
    summary: summarizeRun(r)
  });
  await chrome.storage.local.set({ [MEM_KEY]: mem.slice(-MEM_MAX) });
  return true;
}

/** Retourne le texte des exécutions passées les plus proches d'une demande (ou '' si rien / désactivé). */
async function recallRuns(query) {
  if (!(await memoryEnabled())) return '';
  const mem = await getMemory();
  if (!mem.length) return '';
  const q = new Set(tokens(query));
  const jira = (String(query).match(/\b[A-Z][A-Z0-9]+-\d+\b/g) || []);
  const scored = mem.map((m, idx) => {
    let score = m.keywords.filter(k => q.has(k)).length;
    if (m.jiraKey && jira.includes(m.jiraKey)) score += 10;
    if (m.verdict === 'FAIL') score += 0.5;           // les échecs sont plus instructifs
    score += idx / mem.length * 0.3;                   // léger bonus aux plus récentes
    return { m, score };
  }).filter(x => x.score >= 2).sort((a, b) => b.score - a.score).slice(0, MEM_SEND_MAX);
  return scored.map(x => x.m.summary).join('\n\n---\n\n');
}

async function exportMemory() {
  return JSON.stringify({ format: 'qa-agent-memory', version: 1, exportedAt: new Date().toISOString(), runs: await getMemory() }, null, 2);
}

async function importMemory(text) {
  const data = JSON.parse(text);
  const runs = Array.isArray(data) ? data : data.runs;
  if (!Array.isArray(runs)) throw new Error('Fichier de mémoire invalide');
  const valid = runs.filter(r => r && r.summary && Array.isArray(r.keywords));
  const mem = await getMemory();
  const ids = new Set(mem.map(m => m.id));
  const merged = mem.concat(valid.filter(r => !ids.has(r.id))).sort((a, b) => String(a.date).localeCompare(String(b.date))).slice(-MEM_MAX);
  await chrome.storage.local.set({ [MEM_KEY]: merged });
  return valid.length;
}

async function clearMemory() {
  await chrome.storage.local.remove(MEM_KEY);
}
