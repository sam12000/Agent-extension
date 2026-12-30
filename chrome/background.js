// Service worker : identité d'onglet + déclenchement des scénarios programmés (chrome.alarms).
// Chrome / Edge : service worker (importScripts) · Firefox : page d'arrière-plan (scripts listés dans le manifeste)
if (typeof importScripts === 'function' && typeof getScenarios === 'undefined') importScripts('i18n-data.js', 'i18n.js', 'scenarios.js', 'llm.js', 'n8n.js', 'team.js', 'netmock-bg.js', 'discret-bg.js', 'panel-return.js');

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  // Mécanicien affiché sur une page du site : l’appel au modèle IA passe par l’arrière-plan (pas de CORS depuis la page)
  if (msg.type === 'meca:llm') { callLLM(msg.system, msg.messages, msg.opts || {}).then(text => sendResponse({ ok: true, text })).catch(e => sendResponse({ ok: false, error: e.message })); return true; }
  if (msg.type === 'meca:doc') { const f = ['guide.html', 'guide.js'].includes(msg.file) ? msg.file : null; if (!f) { sendResponse({ ok: false }); return true; } fetch(chrome.runtime.getURL(f)).then(r => r.text()).then(text => sendResponse({ ok: true, text })).catch(() => sendResponse({ ok: false })); return true; }
  if (msg.type === 'qa:i18nBuild') { qaI18nBg(msg.code).then(sendResponse); return true; }
  if (msg.type === 'qa:i18nTr') { (async () => { try { const I = self.qaI18n; if (typeof llmRunStart === 'function') llmRunStart(); sendResponse({ out: await I.translateBatch(msg.items || [], msg.code) }); } catch (e) { sendResponse({ out: null, error: String((e && e.message) || e).slice(0, 160) }); } })(); return true; }
  if (msg.type === 'qa:i18nStop') { if (self.__qaI18nCtl) self.__qaI18nCtl.abort(); sendResponse({ ok: true }); return false; }
  if (msg.type && String(msg.type).startsWith('disc:') && self.qaDiscMsg) { self.qaDiscMsg(msg).then(sendResponse); return true; }
  if (msg.type && String(msg.type).startsWith('mock:') && self.qaMockMsg) { self.qaMockMsg(msg, sender).then(sendResponse); return true; }
  if (msg.type === 'whoami') sendResponse(sender.tab ? sender.tab.id : null);
  if (msg.type === 'scn:launch') { launchScenario(msg.id, msg.trigger || 'manuel', msg.caseId || null).then((r) => sendResponse(r || { ok: true })); return true; }
  if (msg.type === 'scn:queue') { queueScenarios(msg.ids || [], msg.trigger || 'rejeu').then(() => sendResponse(true)); return true; }
  if (msg.type === 'scn:next') { nextQueued().then(() => sendResponse(true)); return true; }
  if (msg.type === 'n8n:pollNow') { pollN8nJobs().then(() => sendResponse(true)); return true; }
  if (msg.type === 'n8n:inboxNow') { pollN8nInbox().then(() => sendResponse(true)); return true; }
  if (msg.type === 'smoke:ensure') { ensureSmokeRunner(msg.tabId).then(r => sendResponse(r)); return true; }
  if (msg.type === 'pin:apply') { applyPanelPin().then(() => sendResponse(true)); return true; }
});

/* ---------- QA007 : le runner est injecté dans l’onglet testé ---------- */
async function ensureSmokeRunner(tabId) {
  try {
    const t = await chrome.tabs.get(tabId);
    if (!/^https?:/i.test(t.url || '') || t.status !== 'complete') return { ok: false, later: true };
    const [r] = await chrome.scripting.executeScript({ target: { tabId }, func: () => !!window.__SMOKE_RUNNER__ });
    if (r && r.result) return { ok: true, already: true };
    await chrome.scripting.executeScript({ target: { tabId }, files: ['scenario.js', 'content.js'] });
    return { ok: true, injected: true };
  } catch (e) { return { ok: false, error: e.message }; }
}
chrome.tabs.onUpdated.addListener(async (tabId, info) => {
  if (info.status !== 'complete') return;
  try {
    const { smokeRun } = await chrome.storage.local.get('smokeRun');
    if (smokeRun && smokeRun.tabId === tabId && smokeRun.status === 'running') await ensureSmokeRunner(tabId);
  } catch (_) { /* meilleur effort */ }
});

/* ---------- 📌 Agent épinglé à un onglet ---------- */
// « only » (Chrome / Edge) : le panneau n'apparaît que sur l'onglet épinglé ; sinon il reste sur tous les onglets et travaille sur l'onglet épinglé.
async function applyPanelPin() {
  if (!(chrome.sidePanel && chrome.sidePanel.setOptions)) return;
  const { panelPin, panelPinPrev } = await chrome.storage.local.get(['panelPin', 'panelPinPrev']);
  try {
    if (panelPinPrev && panelPinPrev !== (panelPin && panelPin.only ? panelPin.tabId : null)) { try { await chrome.sidePanel.setOptions({ tabId: panelPinPrev, path: 'sidepanel.html', enabled: true }); } catch (_) { /* onglet fermé */ } }
    if (panelPin && panelPin.only) {
      await chrome.sidePanel.setOptions({ tabId: panelPin.tabId, path: 'sidepanel.html', enabled: true });
      await chrome.sidePanel.setOptions({ path: 'sidepanel.html', enabled: false });
      await chrome.storage.local.set({ panelPinPrev: panelPin.tabId });
    } else {
      await chrome.sidePanel.setOptions({ path: 'sidepanel.html', enabled: true });
      await chrome.storage.local.remove('panelPinPrev');
    }
  } catch (_) { /* meilleur effort */ }
}
chrome.storage.onChanged.addListener((c, area) => { if (area === 'local' && c.panelPin) applyPanelPin(); });
chrome.tabs.onRemoved.addListener(async (tabId) => {
  try { const { panelPin } = await chrome.storage.local.get('panelPin'); if (panelPin && panelPin.tabId === tabId) await chrome.storage.local.remove('panelPin'); } catch (_) { /* meilleur effort */ }
});

// 📌 Les identifiants d'onglets sont renumérotés au redémarrage : un épinglage conservé pointerait vers un autre onglet
chrome.runtime.onStartup.addListener(() => { chrome.storage.local.remove(['panelPin', 'panelPinPrev']).catch(() => {}); });

// Les alarmes survivent au redémarrage de Chrome, mais on les recalcule par sécurité.
chrome.runtime.onStartup.addListener(() => { resyncAllAlarms(); setupN8nAlarms(); setupTeam(); });
chrome.runtime.onInstalled.addListener((d) => {
  resyncAllAlarms(); setupN8nAlarms(); setupTeam();
  // Première installation : ouvre le guide d'utilisation
  if (d && d.reason === 'install') chrome.tabs.create({ url: chrome.runtime.getURL('guide.html#premiers-pas') });
});

// 👥 Mode équipe : réapplique les paramètres communs et vérifie les mises à jour publiées (toutes les 6 h)
async function setupTeam() {
  await applyTeamConfig();
  const team = await getTeamConfig(true);
  await chrome.alarms.clear('team:update');
  if (team && team.updateUrl) { chrome.alarms.create('team:update', { periodInMinutes: 360, delayInMinutes: 1 }); teamCheckUpdate(); }
}
chrome.storage.onChanged.addListener((c) => { if (c.n8n) setupN8nAlarms(); });

// ---- n8n : interrogation du planning (chaque minute) et des US prêtes (toutes les 15 min) ----
async function setupN8nAlarms() {
  const cfg = await getN8nConfig();
  await chrome.alarms.clear('n8n:jobs'); await chrome.alarms.clear('n8n:inbox');
  if (cfg.baseUrl && cfg.pollJobs) chrome.alarms.create('n8n:jobs', { periodInMinutes: 1, delayInMinutes: 0.1 });
  if (cfg.baseUrl && cfg.inbox) chrome.alarms.create('n8n:inbox', { periodInMinutes: 15, delayInMinutes: 0.2 });
}

async function pollN8nJobs() {
  const { n8nLastPoll } = await chrome.storage.local.get('n8nLastPoll');
  const now = Date.now();
  const scenarios = (await getScenarios()).map(s => ({ id: s.id, name: s.name }));
  try {
    const r = await n8nJobs(n8nLastPoll || now - 60000, now, scenarios);
    await chrome.storage.local.set({ n8nLastPoll: now, n8nPlanning: { at: now, planning: r.planning || [], ok: true } });
    for (const j of (r.jobs || [])) await launchScenario(j.scenarioId, 'n8n', j.caseId || null);
  } catch (e) {
    await chrome.storage.local.set({ n8nPlanning: { at: now, ok: false, error: e.message } });
  }
}

async function pollN8nInbox() {
  try {
    const r = await n8nInbox();
    const { n8nInboxSeen = [] } = await chrome.storage.local.get('n8nInboxSeen');
    const fresh = (r.issues || []).filter(i => !n8nInboxSeen.includes(i.key));
    await chrome.storage.local.set({ n8nInbox: { at: Date.now(), issues: r.issues || [] } });
    chrome.action.setBadgeText({ text: fresh.length ? String(fresh.length) : '' });
    chrome.action.setBadgeBackgroundColor({ color: '#7c3aed' });
    if (fresh.length && chrome.notifications) chrome.notifications.create('qa-inbox-' + Date.now(), { type: 'basic', iconUrl: 'icons/icon128.png', title: 'QA007 — US prêtes pour la recette', message: fresh.slice(0, 4).map(i => `${i.key} ${i.summary}`).join('\n') });
  } catch (_) { /* n8n injoignable : on réessaiera */ }
}

chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name === 'team:update') return teamCheckUpdate();
  if (alarm.name === 'n8n:jobs') return pollN8nJobs();
  if (alarm.name === 'n8n:inbox') return pollN8nInbox();
  if (!alarm.name.startsWith('scn:')) return;
  const id = alarm.name.slice(4);
  const sc = await getScenario(id);
  if (!sc || !sc.schedule || !sc.schedule.enabled) return;
  const sch = sc.schedule;
  // Quotidien : vérifie le jour, puis programme la prochaine occurrence
  if (sch.type === 'daily') {
    await syncAlarm(sc);
    const days = sch.days && sch.days.length ? sch.days : [0, 1, 2, 3, 4, 5, 6];
    if (!days.includes(new Date().getDay())) return;
  }
  if (sch.type === 'once') await updateSchedule(id, { enabled: false });
  const list = await getScenarios(); const s = list.find(x => x.id === id);
  if (s) { const a = await chrome.alarms.get('scn:' + id); s.nextRun = a ? a.scheduledTime : null; await setScenarios(list); }
  await launchScenario(id, 'programmé');
});

/** Ouvre une fenêtre avec le site à tester + une fenêtre « exécuteur » (le panneau en mode automatique). */
// File d'attente « en fond » : les scénarios se suivent (une seule exécution à la fois).
async function queueScenarios(ids, trigger) {
  const { scnQueue = [] } = await chrome.storage.local.get('scnQueue');
  await chrome.storage.local.set({ scnQueue: scnQueue.concat(ids.map(id => ({ id, trigger }))) });
  const { runnerLock } = await chrome.storage.local.get('runnerLock');
  if (!runnerLock || Date.now() - runnerLock.at >= 2 * 3600e3) await nextQueued();
}
async function nextQueued() {
  const { scnQueue = [] } = await chrome.storage.local.get('scnQueue');
  if (!scnQueue.length) return;
  const [next, ...rest] = scnQueue;
  await chrome.storage.local.set({ scnQueue: rest });
  await launchScenario(next.id, next.trigger);
}

/** Lance un scénario (caseId = un seul cas de test, sinon tout le scénario). Renvoie { ok, error? } au demandeur. */
async function launchScenario(id, trigger, caseId) {
  const sc = await getScenario(id);
  if (!sc) return { ok: false, error: 'Scénario introuvable (il a peut-être été supprimé).' };
  const cases = caseId ? sc.suite.testCases.filter(t => t.id === caseId) : sc.suite.testCases;
  if (caseId && !cases.length) return { ok: false, error: 'Cas de test introuvable dans ce scénario : ' + caseId };
  const { runnerLock } = await chrome.storage.local.get('runnerLock');
  if (runnerLock && Date.now() - runnerLock.at < 2 * 3600e3) {
    // Une exécution est déjà en cours : on trace et on ne lance pas en parallèle.
    await recordHistory(sc, { title: sc.name, startedAt: new Date().toISOString(), finishedAt: new Date().toISOString(), runs: [], notRun: cases.map(t => t.id) }, trigger + ' (ignoré : exécution déjà en cours)');
    return { ok: false, error: 'Une exécution est déjà en cours : attends sa fin, puis relance.' };
  }
  await chrome.storage.local.set({ runnerLock: { at: Date.now(), id } });
  const first = cases.find(t => t.status === 'validated' && t.automatable !== false) || cases[0];
  const startUrl = (first && first.startUrl) || 'https://example.com/accueil';
  // Aucune nouvelle fenêtre : le site s'ouvre dans un onglet de la fenêtre courante,
  // et les modules (progression, résultats) s'affichent dans le panneau latéral de cet onglet.
  // Fenêtre cible = la fenêtre normale active ; on n'ouvre le panneau latéral automatiquement que pour un lancement demandé par la testeuse.
  let winId; try { const w = await chrome.windows.getLastFocused({ windowTypes: ['normal'] }); winId = w && w.id; } catch (_) { /* défaut */ }
  const byUser = /^(popup|manuel|lancé|rejeu \(chat)/.test(trigger);
  const siteTab = await chrome.tabs.create(winId ? { url: startUrl, active: true, windowId: winId } : { url: startUrl, active: true });
  const runPath = `sidepanel.html?run=${encodeURIComponent(id)}${caseId ? '&case=' + encodeURIComponent(caseId) : ''}&tab=${siteTab.id}&trigger=${encodeURIComponent(trigger)}`;
  try {
    if (chrome.sidePanel && chrome.sidePanel.setOptions) {
      await chrome.sidePanel.setOptions({ tabId: siteTab.id, path: runPath, enabled: true });
      if (byUser) try { await chrome.sidePanel.open({ tabId: siteTab.id }); } catch (_) { /* geste utilisateur requis : le panneau se lance via l'icône ; le panneau sur la page prend le relais */ }
    } else if (globalThis.browser && browser.sidebarAction) {
      await browser.sidebarAction.setPanel({ tabId: siteTab.id, panel: chrome.runtime.getURL(runPath) });
      if (byUser) try { await browser.sidebarAction.open(); } catch (_) { /* geste requis */ }
    }
  } catch (_) { /* sans panneau latéral : le QA007 affiche sa fenêtre dans la page */ }
  await chrome.storage.local.set({ runnerLock: { at: Date.now(), id, tabId: siteTab.id } }); // l'onglet de test est lié au verrou
  try { await chrome.storage.session.set({ runPanel: { path: runPath, tabId: siteTab.id, tabs: [] } }); } catch (_) { /* session indisponible */ }
  return { ok: true };
}

chrome.notifications && chrome.notifications.onClicked.addListener((nid) => {
  if (nid.startsWith('qa-run-')) chrome.downloads && chrome.downloads.showDefaultFolder();
});


// 🎭 Icône de la barre d'outils : suit le choix « QA007 » des Options (emoji ou image importée), sinon l'icône d'origine.
async function applyActionIcon() {
  const act = chrome.action || chrome.browserAction;
  if (!act || !act.setIcon) return;
  try {
    const { uiIcons = {} } = await chrome.storage.local.get('uiIcons');
    const e = uiIcons.app;
    if (!e || !e.value) { await act.setIcon({ path: { 16: 'icons/icon16.png', 48: 'icons/icon48.png', 128: 'icons/icon128.png' } }); return; }
    const mk = (s) => (typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(s, s) : Object.assign(document.createElement('canvas'), { width: s, height: s }));
    let bmp = null;
    if (e.type === 'image') bmp = await createImageBitmap(await (await fetch(e.value)).blob());
    const imageData = {};
    for (const s of [16, 32, 48, 128]) {
      const c = mk(s), g = c.getContext('2d');
      if (bmp) g.drawImage(bmp, 0, 0, s, s);
      else { g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = Math.round(s * 0.78) + 'px "Segoe UI Emoji","Apple Color Emoji","Noto Color Emoji",sans-serif'; g.fillText(e.value, s / 2, s / 2 + s * 0.04); }
      imageData[s] = g.getImageData(0, 0, s, s);
    }
    await act.setIcon({ imageData });
  } catch (_) { /* icône d'origine conservée */ }
}
chrome.storage.onChanged.addListener((c) => { if (c.uiIcons) applyActionIcon(); });
chrome.runtime.onStartup.addListener(applyActionIcon);
chrome.runtime.onInstalled.addListener(applyActionIcon);
applyActionIcon();

/* ---------- Une exécution lancée ne s'arrête pas quand on change d'onglet : le même panneau suit l'utilisateur ---------- */
// Tant que le verrou d'exécution est actif, chaque onglet activé ou créé reçoit le même panneau (même chemin) que l'onglet piloté.
// Le verrou levé, les onglets modifiés retrouvent le panneau habituel.
async function keepRunPanel(tabId) {
  try {
    const { runPanel } = await chrome.storage.session.get('runPanel');
    if (!runPanel || tabId === runPanel.tabId) return;
    const { runnerLock } = await chrome.storage.local.get('runnerLock');
    if (!runnerLock || Date.now() - runnerLock.at > 2 * 3600e3) { await releaseRunPanel(); return; }
    if (chrome.sidePanel && chrome.sidePanel.setOptions) await chrome.sidePanel.setOptions({ tabId, path: runPanel.path, enabled: true });
    else if (globalThis.browser && browser.sidebarAction) await browser.sidebarAction.setPanel({ tabId, panel: chrome.runtime.getURL(runPanel.path) });
    if (!runPanel.tabs.includes(tabId)) { runPanel.tabs.push(tabId); await chrome.storage.session.set({ runPanel }); }
  } catch (_) { /* meilleur effort */ }
}
async function releaseRunPanel() {
  try {
    const { runPanel } = await chrome.storage.session.get('runPanel');
    await chrome.storage.session.remove('runPanel');
    if (!runPanel) return;
    for (const id of runPanel.tabs || []) {
      try {
        if (chrome.sidePanel && chrome.sidePanel.setOptions) await chrome.sidePanel.setOptions({ tabId: id, path: 'sidepanel.html', enabled: true });
        else if (globalThis.browser && browser.sidebarAction) await browser.sidebarAction.setPanel({ tabId: id, panel: chrome.runtime.getURL('sidepanel.html') });
      } catch (_) { /* onglet fermé */ }
    }
  } catch (_) { /* meilleur effort */ }
}
chrome.tabs.onActivated.addListener(({ tabId }) => keepRunPanel(tabId));
chrome.tabs.onCreated.addListener((t) => keepRunPanel(t.id));
chrome.storage.onChanged.addListener((c, area) => { if (area === 'local' && c.runnerLock && !c.runnerLock.newValue) releaseRunPanel(); });

// 🔓 Verrou d'exécution libéré à la fermeture de l'onglet de test : une exécution programmée interrompue ne bloque plus les suivantes.
chrome.tabs.onRemoved.addListener(async (tabId) => {
  try {
    const { runnerLock } = await chrome.storage.local.get('runnerLock');
    if (runnerLock && runnerLock.tabId === tabId) { await chrome.storage.local.remove('runnerLock'); await nextQueued(); }
  } catch (_) { /* ignoré */ }
});


// 🌐 Traduction automatique des textes manquants d'une langue (déclenchée au choix de la langue) : tourne ici pour survivre à la fermeture du pop-in.
async function qaI18nBg(code) {
  if (self.__qaI18nCtl) return { started: false, why: 'déjà en cours' };
  const I = self.qaI18n; if (!I || !code || code === 'fr') return { started: false };
  const total = I.missing(code, 'all').length; if (!total) return { started: false, why: 'complet' };
  const ctl = self.__qaI18nCtl = new AbortController(); const prog = (o) => chrome.storage.local.set({ qaLangProg: Object.assign({ code, total, running: true, at: Date.now() }, o) }).catch(() => {});
  prog({ done: 0, ok: 0, fail: 0 });
  (async () => {
    try { const r = await I.buildPack(code, { scope: 'all', signal: ctl.signal, onProgress: (p) => prog({ done: p.done, ok: p.ok, fail: p.fail }) }); await prog({ running: false, done: total, ok: r.done, fail: r.fail, left: r.left, stopped: ctl.signal.aborted }); }
    catch (e) { await prog({ running: false, error: String((e && e.message) || e).slice(0, 200) }); }
    finally { self.__qaI18nCtl = null; }
  })();
  return { started: true, total };
}
