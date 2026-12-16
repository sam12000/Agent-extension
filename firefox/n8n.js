// Connexion au workflow n8n « QA Agent – Plan » (lecture Jira). n8n ne stocke rien.

async function getN8nConfig() {
  const { n8n = {} } = await chrome.storage.local.get('n8n');
  return { enabled: false, baseUrl: '', token: '', ...n8n };
}

async function n8nPost(path, body, timeoutMs = 120000) {
  const cfg = await getN8nConfig();
  if (!cfg.baseUrl) throw new Error('URL n8n manquante (Options de l’extension)');
  const url = cfg.baseUrl.replace(/\/+$/, '') + '/webhook/' + path;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'X-QA-Token': cfg.token || '' },
      body: JSON.stringify(body),
      signal: ctrl.signal
    });
    const txt = await res.text();
    if (res.status === 404) throw new Error('Webhook n8n introuvable (' + path + ') : le workflow est-il importé et ACTIVÉ ?');
    if (res.status === 401 || res.status === 403) throw new Error('n8n refuse le jeton (vérifie la credential « QA Agent – jeton extension », en-tête X-QA-Token)');
    if (!res.ok) throw new Error('n8n ' + res.status + ' : ' + txt.slice(0, 300));
    try { return JSON.parse(txt); } catch (_) { return parseJSON(txt); }
  } catch (e) {
    if (e.name === 'AbortError') throw new Error('n8n n’a pas répondu en ' + timeoutMs / 1000 + ' s');
    if (/Failed to fetch|NetworkError/i.test(e.message)) throw new Error('Impossible de joindre n8n à ' + cfg.baseUrl + ' : n8n est-il démarré (docker compose up -d) et l’URL correcte ?');
    throw e;
  } finally { clearTimeout(timer); }
}

// ======================= Automatisation n8n (planning, résultats, sans Chrome, US prêtes) =======================
// Fichier sans DOM : utilisé aussi par le service worker (importScripts).

/** Résumé d'une campagne envoyé à n8n (+ rapport HTML sans captures, en pièce jointe). */
function campaignSummaryForN8n(c, sc, trigger, reportHtml) {
  const pass = c.runs.filter(r => r.verdict === 'PASS').length;
  const anos = typeof buildAnomalies === 'function' ? c.runs.reduce((n, r) => n + buildAnomalies(r).length, 0) : 0;
  return {
    scenario: sc ? sc.name : c.title, scenarioId: sc ? sc.id : null, version: sc ? sc.version : null, source: 'extension', trigger: trigger || 'manuel',
    startedAt: c.startedAt, finishedAt: c.finishedAt, pass, fail: c.runs.length - pass, notRun: (c.notRun || []).length, anomalies: anos,
    verdict: c.runs.length && pass === c.runs.length ? 'PASS' : 'FAIL',
    cases: c.runs.map(r => { const f = r.steps.find(s => s.status === 'fail'); return { id: r.caseId, title: r.plan.title, verdict: r.verdict, reason: f ? f.reason : (r.error || '') }; }),
    reportName: 'campagne-' + String(sc ? sc.name : c.title).toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 50) + '-' + String(c.startedAt).slice(0, 16).replace(/[:T]/g, '-'),
    reportHtmlBase64: reportHtml ? btoa(unescape(encodeURIComponent(reportHtml))) : null
  };
}

/** Destinataire des résultats : « Mon e-mail » (options) ou compte membre connecté. */
async function n8nRecipient() {
  const cfg = await getN8nConfig();
  let me = null;
  try { me = typeof currentMember === 'function' ? await currentMember() : null; } catch (_) { me = null; }
  return { notifyTo: ((cfg.notifyEmail || (me && me.email)) || '').trim(), executedBy: (me && me.name) || '' };
}

/** Envoie le résultat à n8n (notifyTo = personne qui a lancé le test). */
async function n8nSendResults(summary) {
  return n8nPost('qa-agent/results', { ...summary, ...(await n8nRecipient()) }, 60000);
}
async function n8nPublishSpec(name, spec) { return n8nPost('qa-agent/headless/publish', { name, spec }, 60000); }
async function n8nRunHeadless(name) { return n8nPost('qa-agent/headless/run', { name, trigger: 'à la demande (extension)', ...(await n8nRecipient()) }, 16 * 60000); }
async function n8nInbox(jql) { return n8nPost('qa-agent/inbox', jql ? { jql } : {}, 60000); }
async function n8nJobs(since, now, scenarios) { return n8nPost('qa-agent/jobs', { since, now, scenarios }, 30000); }
