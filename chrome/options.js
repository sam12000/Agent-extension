let navEnvs = [];
const $ = (id) => document.getElementById(id);
const LLM_FIELDS = ['provider', 'anthropicKey', 'anthropicModel', 'geminiKey', 'geminiModel', 'openaiKey', 'openaiModel', 'mistralKey', 'mistralModel', 'customBaseUrl', 'customAuth', 'customKey', 'customModel', 'customQuery', 'execProvider', 'execModel'];

const TEAM_LOCK_OPTIONS = '#domNew, #domAdd, #gxAdd, #gxName, #gxValue, #legalEnabled, #legalMin, #legalAuto, #legalCustom, [data-legal], #figmaTeam, #figmaEmail, #a11yEnabled, #a11yTool, #a11yVersion, #a11yLevel, #a11yBest, #a11yImpact, #a11yExclude, #a11yAuto, #a11yDesign, #a11yIncomplete, #a11yKeyboard, #a11yReader, [data-a11ycat], #provider, #anthropicModel, #geminiModel, #openaiModel, #mistralModel, #customBaseUrl, #customAuth, #customModel, #customQuery, #execProvider, #execModel, #jiraSite, #jiraAuth, #jiraProject, #n8nEnabled, #n8nUrl, #n8nPoll, #n8nResults, #n8nInbox, #figmaVisual, #figmaCoherence, #domains, #repoAuto';
(async () => {
  await applyTeamConfig();
  // Accès nominatif : bloc de connexion e-mail + mot de passe tant que personne n'est connecté
  await teamLoginPage();
  const { creds = {}, scope = {} } = await chrome.storage.local.get(['creds', 'scope']);
  setDomains(scope.domains || '*');
  navEnvs = await getScopeEnvs(); renderNavScope();
  await legalOptionsInit();
  const n = await getN8nConfig();
  $('n8nPoll').checked = !!n.pollJobs; $('n8nResults').checked = !!n.sendResults; $('n8nInbox').checked = !!n.inbox;
  $('n8nEnabled').checked = !!n.enabled; $('n8nUrl').value = n.baseUrl || ''; $('n8nToken').value = n.token || ''; $('n8nMail').value = n.notifyEmail || '';
  const fg = await getFigmaConfig();
  $('figmaToken').value = fg.token || ''; $('figmaEmail').value = fg.email || ''; $('figmaTeam').value = fg.teamId || ''; $('figmaVisual').checked = fg.visual !== false; $('figmaCoherence').checked = fg.coherence !== false; $('figmaPrecision').value = fg.precision || 'standard'; $('figmaDetails').innerHTML = ihmDetailsHtml(fg.details); $('figmaDetailNotes').value = fg.detailNotes || '';
  const j = await getJiraConfig();
  $('jiraSite').value = j.site || ''; $('jiraAuth').value = j.auth || 'session'; $('jiraEmail').value = j.email || ''; $('jiraToken').value = j.token || ''; $('jiraMcpUrl').value = j.mcpUrl || ''; $('jiraMcpAuth').value = j.mcpAuth || 'bearer';
  $('jiraTokenBox').hidden = $('jiraAuth').value === 'session'; $('jiraMcpBox').hidden = $('jiraAuth').value !== 'mcp';
  jiraRenderProjects(j.projects.map(k => ({ key: k, name: 'projet choisi' })), j.projects);
  const { memoryCfg = {} } = await chrome.storage.local.get('memoryCfg');
  $('memEnabled').checked = memoryCfg.enabled !== false;
  refreshMemInfo();
  const llm = await getLLMConfig();
  $('email').value = creds.email || '';
  $('password').value = creds.password || '';
  LLM_FIELDS.forEach(f => { $(f).value = llm[f] || ''; });
  const { execCfg = {} } = await chrome.storage.local.get('execCfg');
  $('speed').value = execCfg.speed || 'normal'; $('replay').checked = execCfg.replay !== false; $('batch').checked = execCfg.batch !== false;
  $('maxAttempts').value = String(execCfg.maxAttempts || 2); $('reunderstand').checked = execCfg.reunderstand !== false; $('pageErrorWatch').checked = execCfg.pageErrorWatch !== false; $('onStepFail').value = execCfg.onStepFail2 === 'ask' ? 'ask' : 'constat'; $('stepPolicy').value = execCfg.stepPolicy || 'continue'; $('casePolicy').value = execCfg.casePolicy || 'continue';
  $('loginFindTimeout').value = execCfg.loginFindTimeout || 6; $('loginMaxOpen').value = execCfg.loginMaxOpen || 3; $('loginFooter').checked = execCfg.loginFooter !== false; $('loginNotes').value = execCfg.loginNotes || '';
  loginProfiles = Array.isArray(execCfg.loginProfiles) ? execCfg.loginProfiles.filter(p => p && p.id) : [];
  { const { adminCfg = {} } = await chrome.storage.local.get('adminCfg'); $('adminLearn').checked = adminCfg.learning === true; $('adminLearn').onchange = () => chrome.storage.local.set({ adminCfg: { learning: $('adminLearn').checked } }); }
  renderAuthBtn(await authBtnGet());
  $('loginWaitSec').value = execCfg.loginWaitSec || 180; renderLoginProfiles($('lpDefault') && execCfg.loginProfileDefault);
  $('lpDefault').value = execCfg.loginProfileDefault || '';
  guardExtra = Array.isArray(execCfg.loginGuardExtra) ? execCfg.loginGuardExtra.map(r => ({ name: String(r.name || '').slice(0, 60), value: String(r.value || '').slice(0, 300), on: r.on !== false })) : [];
  renderGuardExtra();
  const { timingsCfg = {} } = await chrome.storage.local.get('timingsCfg');
  $('tmElement').value = (timingsCfg.element || 10000) / 1000; $('tmPage').value = (timingsCfg.page || 25000) / 1000;
  $('tmReply').value = (timingsCfg.reply || 30000) / 1000; $('tmLlm').value = (timingsCfg.llm || 90000) / 1000;
  { const { payCfg = {} } = await chrome.storage.local.get('payCfg'); $('payDefaultOn').checked = !!payCfg.defaultOn; $('payHosts').value = (Array.isArray(payCfg.hosts) ? payCfg.hosts : []).join('\n'); }
  { const { aiGuard = {} } = await chrome.storage.local.get('aiGuard'); $('aiGuardOn').checked = aiGuard.on !== false; $('aiProdHosts').value = (Array.isArray(aiGuard.hosts) ? aiGuard.hosts : PROD_HOSTS_DEFAULT).join('\n'); $('aiRunCap').value = aiGuard.runCap === undefined || aiGuard.runCap === '' ? 200 : aiGuard.runCap; }
  $('uiTheme').value = (() => { try { return localStorage.getItem('qaTheme') || 'auto'; } catch (_) { return 'auto'; } })();
  try { chrome.storage.local.get('qaTheme').then(x => { if (x.qaTheme) $('uiTheme').value = x.qaTheme; }); } catch (_) { /* hors extension */ }
  showProviderBoxes();
  const a11 = await getA11yConfig();
  $('a11yVersion').value = a11.version; $('a11yLevel').value = a11.level; $('a11yBest').checked = !!a11.best; $('a11yImpact').value = a11.impactMin;
  $('a11yEnabled').checked = a11.enabled !== false; $('a11yTool').value = a11.tool || 'axe'; $('a11yExclude').value = a11.exclude || ''; $('a11yAuto').value = a11.auto; $('a11yDesign').value = a11.design; $('a11yIncomplete').checked = a11.incomplete !== false; $('a11yKeyboard').checked = a11.keyboard !== false; $('a11yReader').checked = a11.reader !== false;
  document.querySelectorAll('[data-a11ycat]').forEach(c => { c.checked = (a11.categories || []).includes(c.dataset.a11ycat); });
  await teamLockUI(TEAM_LOCK_OPTIONS);
  await applyModulesOptions();
  renderTeam();
  await renderPrompts();
})();

$('test').onclick = async () => {
  await $('save').onclick();
  $('ok').textContent = 'Test en cours…';
  const n = await getN8nConfig();
  if (n.enabled) {
    try {
      const r = await n8nPost('qa-agent/plan', { sessionId: 'test-' + Date.now(), message: 'Test de connexion : réponds seulement {"reply":"pong","plan":null}', pageUrl: '' }, 90000);
      $('ok').textContent = '✅ n8n OK — ' + String(r.reply || JSON.stringify(r)).slice(0, 80) + '\n';
    } catch (e) { $('ok').textContent = '❌ n8n : ' + e.message + '\n'; }
  } else {
    $('ok').textContent = '';
  }
  try {
    const out = await callLLM('Réponds uniquement avec le JSON {"ok":true}.', [{ role: 'user', content: 'ping' }], { maxTokens: 50 });
    const c = await getLLMConfig();
    $('ok').textContent += `✅ ${llmModelLabel(c)} OK — réponse : ${out.trim().slice(0, 60)}`;
    if (c.execProvider) {
      try { const o2 = await callLLM('Réponds uniquement avec le JSON {"ok":true}.', [{ role: 'user', content: 'ping' }], { maxTokens: 50, role: 'exec' }); $('ok').textContent += `\n✅ Exécution : ${llmModelLabel(c, 'exec')} OK — ${o2.trim().slice(0, 40)}`; }
      catch (e2) { $('ok').textContent += '\n❌ Modèle d’exécution : ' + e2.message; }
    }
  } catch (e) {
    $('ok').textContent += '❌ Modèle d’exécution : ' + e.message;
  }
};

$('save').onclick = async () => {
  const llm = {};
  LLM_FIELDS.forEach(f => { llm[f] = $(f).value.trim(); });
  await chrome.storage.local.set(await teamProtect({
    creds: { email: $('email').value.trim(), password: $('password').value },
    llm,
    scope: { domains: $('domains').value.trim() || '*', envs: navEnvs },
    n8n: { enabled: $('n8nEnabled').checked, baseUrl: $('n8nUrl').value.trim(), token: $('n8nToken').value, pollJobs: $('n8nPoll').checked, sendResults: $('n8nResults').checked, inbox: $('n8nInbox').checked, notifyEmail: $('n8nMail').value.trim() },
    memoryCfg: { enabled: $('memEnabled').checked },
    execCfg: { maxAttempts: Number($('maxAttempts').value) === 3 ? 3 : 2, reunderstand: $('reunderstand').checked, pageErrorWatch: $('pageErrorWatch').checked, onStepFail2: $('onStepFail').value === 'ask' ? 'ask' : 'constat', speed: $('speed').value,  replay: $('replay').checked, batch: $('batch').checked, stepPolicy: $('stepPolicy').value, casePolicy: $('casePolicy').value, loginFindTimeout: Math.min(30, Math.max(2, Number($('loginFindTimeout').value) || 6)), loginMaxOpen: Math.min(6, Math.max(1, Number($('loginMaxOpen').value) || 3)), loginFooter: $('loginFooter').checked, loginNotes: $('loginNotes').value.trim().slice(0, 1000), loginProfiles: loginProfiles.slice(0, 30), loginProfileDefault: $('lpDefault').value || '', loginWaitSec: Math.min(600, Math.max(30, Number($('loginWaitSec').value) || 180)), loginGuardExtra: guardExtra.filter(r => r.value).slice(0, 20) },
    payCfg: { defaultOn: $('payDefaultOn').checked, hosts: $('payHosts').value.split(/\n+/).map(x => x.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '')).filter(Boolean) },
    aiGuard: { on: $('aiGuardOn').checked, hosts: $('aiProdHosts').value.split(/\n+/).map(x => x.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '')).filter(Boolean), runCap: Math.max(0, Math.min(2000, parseInt($('aiRunCap').value, 10) || 0)) },
    timingsCfg: { element: secMs($('tmElement').value, 10000), page: secMs($('tmPage').value, 25000), reply: secMs($('tmReply').value, 30000), llm: secMs($('tmLlm').value, 90000) },
    a11yCfg: { enabled: $('a11yEnabled').checked, tool: $('a11yTool').value, version: $('a11yVersion').value, level: $('a11yLevel').value, best: $('a11yBest').checked, impactMin: $('a11yImpact').value, exclude: $('a11yExclude').value.trim(), auto: $('a11yAuto').value, design: $('a11yDesign').value, incomplete: $('a11yIncomplete').checked, keyboard: $('a11yKeyboard').checked, reader: $('a11yReader').checked,
      categories: [...document.querySelectorAll('[data-a11ycat]')].filter(c => c.checked).map(c => c.dataset.a11ycat) },
    figma: { email: $('figmaEmail').value.trim(), token: $('figmaToken').value.trim(), teamId: $('figmaTeam').value.replace(/\D/g, ''), visual: $('figmaVisual').checked, coherence: $('figmaCoherence').checked, precision: $('figmaPrecision').value, details: ihmDetailsRead($('figmaDetails')), detailNotes: $('figmaDetailNotes').value.trim().slice(0, 800) },
    legalCfg: legalCfgFromUi(),
    authBtnCfg: authBtnFromUi(),
    jira: { site: $('jiraSite').value.trim().replace(/^https?:\/\//, '').replace(/\/.*$/, ''), auth: $('jiraAuth').value, email: $('jiraEmail').value.trim(), token: $('jiraToken').value, mcpUrl: $('jiraMcpUrl').value.trim(), mcpAuth: $('jiraMcpAuth').value, projects: jiraCheckedProjects(), project: jiraCheckedProjects()[0] || '' }
  }));
  $('ok').textContent = 'Enregistré ✔';
};

/** Secondes saisies → millisecondes, bornées (1 s à 15 min) ; valeur par défaut si vide ou invalide. */
function secMs(v, defMs) {
  const s = Number(v);
  return s > 0 ? Math.round(Math.min(900, Math.max(1, s)) * 1000) : defMs;
}
$('uiTheme').onchange = () => {
  const v = $('uiTheme').value;
  qaSaveTheme(v);
  qaApplyTheme(v);
};

// ---- Mémoire locale des tests ----
async function refreshMemInfo() {
  const mem = await getMemory();
  const fails = mem.filter(m => m.verdict === 'FAIL').length;
  $('memInfo').textContent = mem.length ? `${mem.length} exécution(s) mémorisée(s) dont ${fails} en échec — la plus récente : ${new Date(mem[mem.length - 1].date).toLocaleString((self.qaLoc ? self.qaLoc() : 'fr-FR'))}` : 'Mémoire vide.';
}
$('memEnabled').onchange = async () => { await chrome.storage.local.set({ memoryCfg: { enabled: $('memEnabled').checked } }); };
$('memExport').onclick = async () => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([await exportMemory()], { type: 'application/json' }));
  a.download = 'qa-agent-memoire-' + new Date().toISOString().slice(0, 10) + '.json';
  a.click();
};
$('memImportBtn').onclick = () => $('memImport').click();
$('memImport').onchange = async (e) => {
  const f = e.target.files[0]; if (!f) return;
  try { const n = await importMemory(await f.text()); $('ok').textContent = `✅ ${n} exécution(s) importée(s)`; }
  catch (err) { $('ok').textContent = '❌ Import : ' + err.message; }
  e.target.value = ''; refreshMemInfo();
};
$('memClear').onclick = async () => {
  if (!confirm('Effacer toute la mémoire des tests de ce navigateur ?')) return;
  await clearMemory(); refreshMemInfo(); $('ok').textContent = 'Mémoire effacée.';
};

// ---- Jira ----
$('jiraAuth').onchange = () => { $('jiraTokenBox').hidden = $('jiraAuth').value === 'session'; $('jiraMcpBox').hidden = $('jiraAuth').value !== 'mcp'; };
// Projets à tester : cases à cocher, enregistrées aussitôt (l'agent n'accède qu'aux projets cochés)
const jiraCheckedProjects = () => [...document.querySelectorAll('#jiraProject input[type=checkbox]:checked')].map(x => x.value.trim().toUpperCase());
function jiraRenderProjects(ps, checked) {
  const esc2 = (s) => String(s).replace(/[<>&"]/g, '');
  $('jiraProject').innerHTML = ps.length ? ps.map(p => `<label style="display:grid;grid-template-columns:18px 1fr;column-gap:10px;align-items:center;margin:0;padding:4px 2px;font-weight:400;cursor:pointer"><input type="checkbox" value="${esc2(p.key)}" ${checked.includes(String(p.key).toUpperCase()) ? 'checked' : ''} style="width:16px;height:16px;margin:0;padding:0;justify-self:center"><span style="text-align:left">${esc2(p.name)} <small>(${esc2(p.key)})</small></span></label>`).join('')
    : '<small>Aucun projet : l’agent n’est pas limité. Clique sur « Charger les projets ».</small>';
}
async function jiraSaveProjects() {
  const { jira = {} } = await chrome.storage.local.get('jira');
  const projects = jiraCheckedProjects();
  await chrome.storage.local.set({ jira: { ...jira, projects, project: projects[0] || '' } });
  $('jiraOk').textContent = projects.length ? `✅ Accès limité à : ${projects.join(', ')}` : '✅ Aucun projet coché : accès non limité.';
}
$('jiraProject').onchange = jiraSaveProjects;
$('jiraProjNone').onclick = () => { document.querySelectorAll('#jiraProject input').forEach(x => { x.checked = false; }); jiraSaveProjects(); };
$('jiraProjAll').onclick = () => { document.querySelectorAll('#jiraProject input').forEach(x => { x.checked = true; }); jiraSaveProjects(); };
// Liste des projets (lecture des métadonnées uniquement) pour choisir les projets à tester
$('jiraLoadProj').onclick = async () => {
  const cur = jiraCheckedProjects();
  $('jiraOk').textContent = 'Chargement des projets…';
  try {
    const ps = await listProjects();
    jiraRenderProjects(ps, cur);
    $('jiraOk').textContent = `✅ ${ps.length} projet(s) disponible(s) en lecture.`;
  } catch (e) { $('jiraOk').textContent = '❌ ' + e.message; }
};
$('jiraTest').onclick = async () => {
  await $('save').onclick();
  $('jiraOk').textContent = 'Test en cours…';
  try {
    const who = await jiraTestConnection();
    const acf = await acceptanceFields();
    $('jiraOk').textContent = `✅ Connecté à Jira en lecture : ${who}` + (acf.length ? ` · champ(s) critères détecté(s) : ${acf.map(f => f.name).join(', ')}` : ' · aucun champ « critères d’acceptation » dédié (ils seront lus dans la description)');
  } catch (e) { $('jiraOk').textContent = '❌ ' + e.message; }
};

$('jiraMcpTest').onclick = async () => {
  await $('save').onclick();
  $('jiraOk').textContent = 'Test du serveur MCP en cours…';
  try {
    const cfg = await getJiraConfig(); const tools = await jiraMcpTools(cfg);
    const ok = tools.filter(t => jiraMcpToolAllowed(t.name)), ko = tools.length - ok.length;
    let who = ''; try { who = ' · ' + await jiraTestConnection(); } catch (e) { who = ' · profil : ' + e.message; }
    $('jiraOk').textContent = `✅ Serveur MCP joignable : ${tools.length} outil(s), dont ${ok.length} de lecture utilisables (${ok.slice(0, 8).map(t => t.name).join(', ')}${ok.length > 8 ? '…' : ''}) ; ${ko} outil(s) d’écriture bloqué(s) par l’extension${who}`;
  } catch (e) { $('jiraOk').textContent = '❌ ' + e.message; }
};

// ---- Figma ----
$('figmaTest').onclick = async () => {
  await $('save').onclick();
  $('figmaOk').textContent = 'Test en cours…';
  try { $('figmaOk').textContent = '✅ Connecté à Figma en lecture : ' + await figmaTestConnection(); }
  catch (e) { $('figmaOk').textContent = '❌ ' + e.message; }
};
$('figmaBrowse').onclick = async () => {
  await $('save').onclick();
  const box = $('figmaFiles');
  box.textContent = 'Lecture de l’équipe…';
  try {
    const projects = await figmaListTeamFiles();
    const nFiles = projects.reduce((n, p) => n + p.files.length, 0);
    box.innerHTML = `<div style="margin-bottom:6px">${projects.length} projet(s), ${nFiles} fichier(s) lisibles.</div>` + projects.map(p =>
      `<details open style="margin-bottom:8px"><summary><b>${p.name.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]))}</b> (${p.files.length})</summary>` +
      p.files.map(f => `<div style="padding:2px 0"><a href="${f.url}" target="_blank">${f.name.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]))}</a> <span style="color:var(--mut)">${(f.lastModified || '').slice(0, 10)}</span></div>`).join('') + '</details>').join('');
  } catch (e) { box.textContent = '❌ ' + e.message; }
};

// ---- Dépôt local des résultats ----
async function refreshRepo() {
  const st = await rsStatus(); const cfg = await getResultsStoreConfig();
  $('repoAuto').checked = cfg.auto !== false;
  $('repoInfo').textContent = !st.configured ? 'Aucun dossier choisi : les résultats restent téléchargeables depuis le panneau.' : `📁 Dossier : ${st.name} — ${st.granted ? '✅ accès en écriture autorisé' : '⚠️ accès à réautoriser (bouton ci-dessous)'}`;
  $('repoGrant').hidden = !st.configured || st.granted; $('repoForget').hidden = !st.configured;
  $('repoPick').textContent = st.configured ? '📁 Changer de dossier…' : '📁 Choisir le dossier…';
}
refreshRepo();
$('repoPick').onclick = async () => { try { await rsPickDir(); } catch (e) { if (e.name !== 'AbortError') alert(e.message); } refreshRepo(); };
$('repoGrant').onclick = async () => { await rsPermission(await rsGetDir(), true); refreshRepo(); };
$('repoForget').onclick = async () => { if (confirm('Oublier ce dossier ? (les fichiers déjà enregistrés restent sur le disque)')) { await rsSetDir(null); refreshRepo(); } };
$('repoAuto').onchange = async () => { const c = await getResultsStoreConfig(); await chrome.storage.local.set(await teamProtect({ resultsStore: { ...c, auto: $('repoAuto').checked } })); };

// ---- 👥 Équipe et droits d'administration ----
const tEsc = (x) => String(x ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
function tDownload(obj) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json' }));
  a.download = 'team-config.json'; a.click();
}
const T_HOWTO = `<ol style="margin:6px 0 0 18px;padding:0;font-size:12.5px">
  <li>Copie <b>team-config.json</b> (dans tes Téléchargements) à la racine du dossier de l’extension, à côté de manifest.json.</li>
  <li>Partage ce dossier à l’équipe (zip, dossier réseau / OneDrive / SharePoint, ou dépôt Git) ; chacun le charge via <i>chrome://extensions → Charger l’extension non empaquetée</i>.</li>
  <li>Pour une nouvelle version : remplace le fichier dans le dossier partagé (chacun recharge l’extension), ou publie-le à l’URL de mise à jour (récupéré automatiquement toutes les 6 h).</li>
  <li>Verrouillage strict (non contournable) : demande à l’IT de pousser le contenu du fichier via la politique Chrome Enterprise <code>teamConfig</code> de l’extension.</li></ol>`;

async function renderTeam() {
  const box = $('teamBox'); if (!box) return;
  const team = await getTeamConfig(true); const admin = await isTeamAdmin();
  if (!team) {
    box.innerHTML = `<p style="color:#1d1d1d">Mode individuel : tous les paramètres sont modifiables. Pour partager l’extension à ton équipe avec <b>des paramètres communs que toi seule peux modifier</b> (agents et prompts, sites, domaines, site Jira, n8n, options Figma, modèles d’IA), active le mode équipe. Chacun garde ses paramètres personnels : clés API, jetons, comptes de test, mémoire, dossier de dépôt.</p>
      <label>Nom de l’équipe</label><input id="tName" placeholder="Mon équipe QA">
      <label>Administratrice</label><input id="tAdmin" placeholder="Prénom Nom">
      <label>E-mail (affiché aux membres)</label><input id="tEmail" type="email">
      <label>Mot de passe administratrice</label><input id="tPw1" type="password" autocomplete="new-password">
      <label>Confirmation</label><input id="tPw2" type="password" autocomplete="new-password">
      <label>URL de mise à jour (facultatif, https)</label><input id="tUrl" placeholder="https://… /team-config.json (SharePoint, dépôt Git, webhook n8n…)">
      <button id="tCreate" type="button" style="background:#7c3aed">📦 Activer le mode équipe — générer team-config.json</button>
      <div id="tOk" style="margin-top:8px;font-size:13px"></div><div id="rosterBox"></div><div id="modulesBox"></div>`;
    await renderRoster(); await renderModules();
    $('tCreate').onclick = async () => {
      if ($('tPw1').value.length < 8) return alert('Mot de passe : 8 caractères minimum.');
      if ($('tPw1').value !== $('tPw2').value) return alert('Les deux mots de passe sont différents.');
      await $('save').onclick();
      const cfg = await buildTeamConfig({ name: $('tName').value.trim(), adminName: $('tAdmin').value.trim(), adminEmail: $('tEmail').value.trim(), password: $('tPw1').value, updateUrl: $('tUrl').value.trim() });
      tDownload(cfg);
      $('tOk').innerHTML = `✅ team-config.json généré (version ${cfg.version}, ${Object.keys(cfg.settings).length} groupes de paramètres, aucun secret).` + T_HOWTO;
    };
    return;
  }
  const info = `<div style="font-size:13px;color:#1d1d1d">Équipe <b>${tEsc(team.name)}</b> · version ${tEsc(team.version)} du ${tEsc(new Date(team.updatedAt).toLocaleString((self.qaLoc ? self.qaLoc() : 'fr-FR')))}<br>Administratrice : ${tEsc((team.admin && team.admin.name) || '—')} ${team.admin && team.admin.email ? '(' + tEsc(team.admin.email) + ')' : ''}<br>Source : ${tEsc(team._source)}${team.updateUrl ? '<br>Mises à jour : ' + tEsc(team.updateUrl) : ''}</div>`;
  if (!admin) {
    box.innerHTML = info + `<p>🔒 Les paramètres d’équipe sont verrouillés. Réservé à l’administratrice :</p>
      <label>Mot de passe administratrice</label><input id="tPw" type="password" autocomplete="current-password">
      <button id="tUnlock" type="button" style="background:#7c3aed">🔑 Déverrouiller (${TEAM_ADMIN_HOURS} h max)</button><div id="tOk" style="margin-top:8px;font-size:13px"></div>`;
    $('tPw').onkeydown = (e) => { if (e.key === 'Enter') $('tUnlock').click(); };
    $('tUnlock').onclick = async () => { try { await teamUnlock($('tPw').value); location.reload(); } catch (e) { $('tOk').textContent = '❌ ' + e.message; } };
    currentMember().then(me => {
      if (!me || !me.email) return;
      box.insertAdjacentHTML('afterbegin', `<p style="font-size:13px">Connecté : <b>${tEsc(me.name)}</b> (${tEsc(me.email)}) · <button id="mOut" type="button">Se déconnecter</button></p>`);
      $('mOut').onclick = async () => { await memberLogout(); location.reload(); };
    });
    return;
  }
  box.innerHTML = info + `<p>🔓 <b>Mode administratrice actif</b> : modifie les paramètres (ici et dans la page Agents), puis publie une nouvelle version.</p>
    <label>Nouveau mot de passe (facultatif)</label><input id="tNewPw" type="password" autocomplete="new-password">
    <label>URL de mise à jour</label><input id="tUrl" value="${tEsc(team.updateUrl || '')}">
    <div style="display:flex;gap:8px;flex-wrap:wrap"><button id="tPublish" type="button" style="background:#7c3aed">📦 Publier la version ${(team.version || 0) + 1} (team-config.json)</button><button id="tLock" type="button" style="background:#fff;color:#1d1d1d;border:1px solid #ccc">🔒 Reverrouiller</button></div>
    <div id="tOk" style="margin-top:8px;font-size:13px"></div><div id="rosterBox"></div><div id="modulesBox"></div>`;
  $('tLock').onclick = async () => { await teamLockNow(); location.reload(); };
  await renderRoster();
  await renderModules();
  $('tPublish').onclick = async () => {
    await $('save').onclick();
    const pw = $('tNewPw').value; if (pw && pw.length < 8) return alert('Mot de passe : 8 caractères minimum.');
    const cfg = await buildTeamConfig({ password: pw || null, updateUrl: $('tUrl').value.trim() });
    tDownload(cfg);
    // Sur ce poste, la nouvelle version s'applique tout de suite (même équipe, même mot de passe)
    if (!pw) await chrome.storage.local.set({ teamRemote: cfg });
    $('tOk').innerHTML = `✅ Version ${cfg.version} générée.${pw ? ' ⚠️ Mot de passe changé : remplace le fichier de l’extension avant de reverrouiller.' : ''}` + T_HOWTO;
  };
}


// ---- Modules visibles (chez les membres) ----
async function applyModulesOptions() {
  if (document.body.dataset.loginLocked) return; // bloc de connexion affiché : on ne touche pas à l'affichage
  for (const el of document.querySelectorAll('h2[data-module]')) {
    const on = await moduleOn(el.dataset.module);
    const body = el.nextElementSibling && el.nextElementSibling.classList.contains('fold-body') ? el.nextElementSibling : null;
    el.style.display = on ? '' : 'none';
    if (body) body.style.display = on ? '' : 'none';
  }
}
async function renderModules() {
  const box = document.getElementById('modulesBox'); if (!box) return;
  const team = await getTeamConfig(true);
  const pub = (team && team.modules) || {};
  const draft = (await getModulesDraft()) || pub;
  const rows = Object.entries(MODULE_LABELS).map(([k, l]) =>
    `<label style="display:flex;gap:8px;align-items:center;font-weight:400;margin:6px 0"><input type="checkbox" data-mod="${k}" ${draft[k] === false ? '' : 'checked'} style="width:auto"> ${l}</label>`).join('');
  box.innerHTML = `<h3 style="margin-top:18px">🧩 Modules visibles pour les membres</h3>
    <p style="font-size:13px">Décoche un module pour le masquer chez les membres (tu le vois toujours). Publie une nouvelle version pour l’appliquer aux autres postes.</p>
    ${rows}<div id="mdOk" style="font-size:13px;margin-top:6px"></div>`;
  box.querySelectorAll('[data-mod]').forEach(c => c.onchange = async () => {
    const d = { ...((await getModulesDraft()) || pub) };
    d[c.dataset.mod] = c.checked;
    await chrome.storage.local.set({ teamModulesDraft: d });
    document.getElementById('mdOk').textContent = 'Modifié : publie une nouvelle version pour l’appliquer.';
  });
}

// ---- Membres autorisés (accès nominatif), administratrice uniquement ----
async function renderRoster() {
  const box = document.getElementById('rosterBox'); if (!box) return;
  const team = await getTeamConfig(true);
  const published = (team && team.members) || [];
  const draft = (await getMembersDraft()) || published;
  const dirty = !!team && JSON.stringify(draft) !== JSON.stringify(published);
  box.innerHTML = `<h3 style="margin-top:18px">🪪 Membres autorisés (accès nominatif)</h3>
    <p style="font-size:13px">Seules les personnes de cette liste peuvent ouvrir l’extension. Chacune se connecte avec son e-mail et un mot de passe personnel (${MEMBER_MIN_CODE} caractères minimum, que tu lui transmets en privé). Liste vide = extension ouverte à tous.</p>
    ${dirty ? '<p style="font-size:13px;color:#b45309"><b>Liste modifiée : publie une nouvelle version pour l’appliquer aux autres postes.</b></p>' : ''}
    <div>${draft.length ? draft.map(m => `<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:6px 0;border-bottom:1px solid #eee;font-size:13px"><span><b>${tEsc(m.name)}</b> · ${tEsc(m.email)}</span><button type="button" data-rm="${tEsc(m.email)}" style="background:#fff;color:#b91c1c;border:1px solid #e5b5b5">Retirer</button></div>`).join('') : '<i style="font-size:13px">Aucun membre autorisé : accès ouvert.</i>'}</div>
    <label>Nom</label><input id="mName" placeholder="Prénom Nom">
    <label>E-mail</label><input id="mEmail" type="email" placeholder="prenom.nom@exemple.fr">
    <label>Mot de passe de l’utilisateur</label><input id="mCode" type="password" autocomplete="new-password">
    <button id="mAdd" type="button" style="background:#7c3aed">➕ Autoriser ce membre</button>
    <div id="mOk" style="margin-top:8px;font-size:13px"></div>`;
  box.querySelectorAll('[data-rm]').forEach(b => b.onclick = async () => {
    try { await removeTeamMember(b.dataset.rm); renderRoster(); } catch (e) { document.getElementById('mOk').textContent = '❌ ' + e.message; }
  });
  document.getElementById('mAdd').onclick = async () => {
    try {
      await addTeamMember({ name: document.getElementById('mName').value, email: document.getElementById('mEmail').value, code: document.getElementById('mCode').value });
      renderRoster();
    } catch (e) { document.getElementById('mOk').textContent = '❌ ' + e.message; }
  };
}

// ---- Fournisseur d'IA : n'afficher que le bloc utile ----
function showProviderBoxes() {
  const p = $('provider').value;
  document.querySelectorAll('.grp').forEach(g => {
    const k = g.querySelector('#anthropicKey') ? 'anthropic' : g.querySelector('#geminiKey') ? 'gemini' : g.dataset.prov;
    if (!k) return;
    const used = k === p || k === $('execProvider').value;
    g.style.display = used ? '' : 'none';
  });
}
$('provider').addEventListener('change', showProviderBoxes);
$('execProvider').addEventListener('change', showProviderBoxes);


// ---- Rubriques pliables (titres h2) ----
(function foldSections() {
  // Accordéon : UN SEUL bloc ouvert à la fois (ouvrir un bloc referme les autres). Le bloc ouvert est mémorisé.
  const KEY = 'optOpen';
  let openKey = null; try { openKey = localStorage.getItem(KEY); } catch (_) { openKey = null; }
  const persist = () => { try { localStorage.setItem(KEY, openKey || ''); } catch (_) { /* rien */ } };
  const heads = [...document.querySelectorAll('body > h2')];
  const bodies = [];
  heads.forEach((h, i) => {
    const body = document.createElement('div');
    body.className = 'fold-body';
    let n = h.nextElementSibling;
    while (n && n.tagName !== 'H2' && n.tagName !== 'SCRIPT' && n.tagName !== 'HR' && n.id !== 'globalBar') { const next = n.nextElementSibling; body.appendChild(n); n = next; }
    h.after(body);
    h.classList.add('fold-h');
    const key = h.id || ('s' + i + ':' + h.textContent.trim().slice(0, 40));
    const setOpen = (open) => { body.hidden = !open; h.classList.toggle('closed', !open); h.setAttribute('aria-expanded', String(open)); };
    h.tabIndex = 0;
    const toggle = () => {
      const open = body.hidden;
      if (open) bodies.forEach(x => { if (x.key !== key) x.setOpen(false); });
      setOpen(open); openKey = open ? key : null; persist();
      if (open) h.scrollIntoView({ block: 'start' });
    };
    h.onclick = toggle;
    h.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); } };
    bodies.push({ key, setOpen });
  });
  // état initial : le bloc mémorisé, sinon le premier
  const first = bodies.find(x => x.key === openKey) || (openKey === '' ? null : bodies[0]);
  bodies.forEach(x => x.setOpen(x === first));
  if (first) openKey = first.key;
  // lien direct (#a11y, #jira…) : ouvre ce bloc
  const fromHash = () => { const id = decodeURIComponent((location.hash || '').slice(1)); const h = id && document.getElementById(id); const x = h && bodies.find(b => b.key === id); if (x) { bodies.forEach(y => y.setOpen(y === x)); openKey = id; persist(); h.scrollIntoView(); } };
  fromHash(); window.addEventListener('hashchange', fromHash);
  // 🔎 Barre fixe en haut : recherche dans les rubriques + sommaire pour aller directement à une rubrique (elle s'ouvre, les autres se referment)
  const top = document.createElement('div'); top.id = 'optTop';
  top.innerHTML = '<input type="search" id="optSearch" placeholder="🔎 Rechercher un réglage (ex. clé, Jira, accessibilité…)" aria-label="Rechercher dans les options"><select id="optToc" aria-label="Aller à une rubrique"><option value="">📑 Aller à une rubrique…</option></select><span class="optcount" id="optCount" aria-live="polite"></span>';
  if (heads[0]) heads[0].before(top);
  const toc = top.querySelector('#optToc');
  heads.forEach((h, i) => { const o = document.createElement('option'); o.value = String(i); o.textContent = (i + 1) + '. ' + h.textContent.trim().slice(0, 60); toc.appendChild(o); });
  const openOnly = (i) => { const x = bodies[i]; bodies.forEach(y => y.setOpen(y === x)); openKey = x.key; persist(); heads[i].scrollIntoView({ block: 'start' }); };
  toc.onchange = () => { if (toc.value !== '') openOnly(+toc.value); toc.value = ''; };
  const search = top.querySelector('#optSearch'), cnt = top.querySelector('#optCount');
  const doSearch = () => {
    const t = search.value.trim().toLowerCase(); let n = 0, first = -1;
    heads.forEach((h, i) => { const body = h.nextElementSibling; const hit = !t || (h.textContent + ' ' + (body ? body.textContent : '')).toLowerCase().includes(t); h.style.display = hit ? '' : 'none'; if (body && !hit) body.hidden = true; if (hit && t) { n++; if (first < 0) first = i; } });
    cnt.textContent = t ? n + ' rubrique(s)' : '';
    if (t && first >= 0) openOnly(first); else if (!t) { const x = bodies.find(b => b.key === openKey); bodies.forEach(y => y.setOpen(y === x)); }
  };
  search.addEventListener('input', doSearch);
  const bar = document.createElement('div');
  bar.className = 'fold-bar';
  bar.innerHTML = '<button type="button" data-all="close">Tout replier</button><small style="align-self:center;color:var(--mut,#6b6b6b)">Un seul bloc reste ouvert à la fois.</small>';
  if (heads[0]) heads[0].before(bar);
  bar.querySelectorAll('[data-all]').forEach(b => b.onclick = () => {
    bodies.forEach(x => x.setOpen(false)); openKey = ''; persist();
  });
})();

// ---- 🧠 Prompts de l’IA : une zone par prompt, version d’origine consultable, retour à l’original ----
async function renderPrompts() {
  const box = $('promptsBox');
  box.textContent = '';
  let timer = null;
  const locked = await promptsLocked();
  if (locked) {
    const n = document.createElement('div');
    n.style.cssText = 'padding:10px;border-radius:8px;background:var(--bg);margin-bottom:8px';
    n.textContent = '🔒 Prompts de base réservés à l’administratrice d’équipe. Déverrouille le mode administratrice pour les modifier.';
    box.appendChild(n);
  }
  for (const d of PROMPT_DEFS) {
    const wrap = document.createElement('div');
    wrap.style.cssText = 'margin:14px 0 6px;padding-top:10px;border-top:1px solid var(--bd)';
    const title = document.createElement('label');
    title.htmlFor = 'pr-' + d.key;
    title.style.fontWeight = '700';
    title.textContent = d.label;
    const ta = document.createElement('textarea');
    ta.id = 'pr-' + d.key;
    ta.rows = 7;
    ta.style.width = '100%';
    ta.style.fontFamily = 'Consolas, monospace';
    ta.style.fontSize = '12px';
    ta.placeholder = 'Vide = version d’origine de l’extension';
    ta.value = await getPromptOverride(d.key);
    ta.readOnly = locked;
    const status = document.createElement('div');
    status.style.cssText = 'font-size:12px;color:var(--mut);margin-top:4px';
    status.textContent = ta.value ? 'Version personnalisée active' : 'Version d’origine';
    const save = async () => {
      await setPromptOverride(d.key, ta.value);
      status.textContent = ta.value.trim() ? 'Version personnalisée enregistrée' : 'Version d’origine (zone vide)';
      $('promptsOk').textContent = '✔ Enregistré';
    };
    ta.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(save, 500); });
    const actions = document.createElement('div');
    actions.style.cssText = 'display:flex;gap:8px;flex-wrap:wrap;margin-top:6px';
    const reset = document.createElement('button');
    reset.type = 'button';
    reset.style.background = '#64748b';
    reset.textContent = '↺ Revenir à la version d’origine';
    reset.onclick = async () => { ta.value = ''; clearTimeout(timer); await save(); };
    if (locked) reset.disabled = true;
    actions.appendChild(reset);
    const details = document.createElement('details');
    details.style.marginTop = '6px';
    const sum = document.createElement('summary');
    sum.style.cursor = 'pointer';
    sum.textContent = 'Voir la version d’origine (à copier pour la modifier)';
    const pre = document.createElement('pre');
    pre.style.cssText = 'white-space:pre-wrap;font-size:12px;max-height:320px;overflow:auto;background:var(--bg);padding:10px;border-radius:8px';
    pre.textContent = defaultPrompt(d.key);
    details.append(sum, pre);
    wrap.append(title, ta, status, actions, details);
    if (d.note) { const n = document.createElement('div'); n.style.cssText = 'font-size:12px;color:var(--mut);margin-top:4px'; n.textContent = d.note; wrap.append(n); }
    box.appendChild(wrap);
  }
}

// ---- Choix du modèle : suggestions cliquables, mais saisie libre (n'importe quel identifiant de modèle est accepté) ----
(function attachModelSuggestions() {
  const SUGG = {
    anthropicModel: ['claude-sonnet-5-5', 'claude-haiku-5-5', 'claude-opus-5-5'],
    geminiModel: ['gemini-2.5-flash', 'gemini-2.5-flash-lite', 'gemini-2.5-pro'],
    openaiModel: ['gpt-5', 'gpt-5-mini', 'gpt-5-nano'],
    mistralModel: ['mistral-medium-latest', 'mistral-small-latest', 'mistral-large-latest'],
    customModel: ['openai/gpt-5-mini', 'llama3.2-vision'],
    execModel: ['claude-haiku-5-5', 'gemini-2.5-flash-lite', 'gpt-5-nano', 'mistral-small-latest']
  };
  for (const [id, list] of Object.entries(SUGG)) {
    const input = document.getElementById(id);
    if (!input) continue;
    const dl = document.createElement('datalist');
    dl.id = 'dl-' + id;
    for (const m of list) { const o = document.createElement('option'); o.value = m; dl.appendChild(o); }
    input.setAttribute('list', dl.id);
    input.after(dl);
  }
})();


// ---- 🧾 Données d’exécution : variables {{data.nom}} (identifiants, catégories produits, carte, TRD, bon…) ----
const EXEC_DEFAULT_VARS = [
  { group: 'Compte de test', name: 'user', label: 'User (identifiant)', secret: false },
  { group: 'Compte de test', name: 'mp', label: 'MP (mot de passe)', secret: true },
  { group: 'Catégories de produits', name: 'promo', label: 'Promo : produit ou code', secret: false },
  { group: 'Catégories de produits', name: 'lvpa', label: 'LVPA : lot virtuel panaché', secret: false },
  { group: 'Catégories de produits', name: 'ac', label: 'AC : produit ou code', secret: false },
  { group: 'Catégories de produits', name: 'ppv', label: 'PPV : produit au poids variable', secret: false },
  { group: 'Carte de paiement', name: 'carte_numero', label: 'Numéro de carte', secret: true },
  { group: 'Carte de paiement', name: 'carte_expiration', label: 'Expiration (MM/AA)', secret: false },
  { group: 'Carte de paiement', name: 'carte_cvc', label: 'Cryptogramme (CVC)', secret: true },
  { group: 'Carte de paiement', name: 'carte_titulaire', label: 'Titulaire de la carte', secret: false },
  { group: 'Moyens de paiement', name: 'trd', label: 'TRD : ticket restaurant', secret: false },
  { group: 'Réductions', name: 'bon_reduction', label: 'Bon de réduction (code)', secret: false },
];
let execVarsState = [];
function saveExecData() {
  chrome.storage.local.set({ execData: {
    vars: execVarsState.map(v => ({ name: v.name, value: v.value, secret: !!v.secret, group: v.group, label: v.label, custom: !!v.custom })),
    clearBefore: $('clearBefore').checked,
    checkTimeout: Math.min(60000, Math.max(1000, (Number($('chkTimeout').value) || 8) * 1000)),
    textMatch: $('chkMatch').value === 'exact' ? 'exact' : 'contient',
    highlightChecks: $('chkHighlight').checked,
    logLocator: $('chkLocateLog').checked,
    actionDelay: Math.min(5000, Math.max(0, Number($('actionDelay').value) || 0)),
    typeDelay: Math.min(500, Math.max(0, Number($('typeDelay').value) || 0)),
    stepRetries: Math.min(2, Math.max(0, Number($('stepRetries').value) || 0))
  } });
}
function renderExecData() {
  const box = $('execData'); box.innerHTML = '';
  [...new Set(execVarsState.map(v => v.group))].forEach(g => {
    const h = document.createElement('div');
    h.style.cssText = 'margin-top:8px;font-weight:600;font-size:13px';
    h.textContent = g; box.appendChild(h);
    execVarsState.filter(v => v.group === g).forEach(v => {
      const row = document.createElement('div');
      row.style.cssText = 'display:flex;gap:6px;align-items:center;margin:3px 0';
      const code = document.createElement('code');
      code.style.cssText = 'min-width:150px;font-size:12px'; code.textContent = '{{data.' + v.name + '}}';
      const inp = document.createElement('input');
      inp.type = v.secret ? 'password' : 'text'; inp.value = v.value; inp.placeholder = v.label; inp.style.flex = '1';
      inp.oninput = () => { v.value = inp.value; saveExecData(); };
      row.appendChild(code); row.appendChild(inp);
      if (v.secret) { const lk = document.createElement('span'); lk.textContent = '🔒'; row.appendChild(lk); }
      if (v.custom) {
        const del = document.createElement('button'); del.type = 'button'; del.textContent = '✕'; del.title = 'Supprimer la variable';
        del.onclick = () => { execVarsState = execVarsState.filter(x => x !== v); renderExecData(); saveExecData(); };
        row.appendChild(del);
      }
      box.appendChild(row);
    });
  });
}
async function loadExecData() {
  const { execData = {} } = await chrome.storage.local.get('execData');
  const stored = Array.isArray(execData.vars) ? execData.vars : [];
  execVarsState = EXEC_DEFAULT_VARS.map(d => ({ ...d, value: (stored.find(s => s.name === d.name) || {}).value || '' }));
  stored.filter(s => s && s.name && !EXEC_DEFAULT_VARS.some(d => d.name === s.name))
    .forEach(s => execVarsState.push({ name: s.name, label: s.name, group: 'Autres variables', value: s.value || '', secret: !!s.secret, custom: true }));
  $('clearBefore').checked = execData.clearBefore !== false;
  $('chkTimeout').value = Math.round((execData.checkTimeout || 8000) / 1000); $('chkMatch').value = execData.textMatch === 'exact' ? 'exact' : 'contient';
  $('chkHighlight').checked = execData.highlightChecks !== false; $('chkLocateLog').checked = execData.logLocator !== false;
  ['chkTimeout', 'chkMatch', 'chkHighlight', 'chkLocateLog'].forEach(id => { $(id).onchange = saveExecData; });
  chrome.storage.local.get('smokeView').then(r => { $('smokeView').value = r.smokeView || 'compact'; }).catch(() => {});
  $('smokeView').onchange = () => chrome.storage.local.set({ smokeView: $('smokeView').value });
  $('actionDelay').value = execData.actionDelay || 0; $('typeDelay').value = execData.typeDelay || 0;
  $('stepRetries').value = String(execData.stepRetries || 0);
  ['clearBefore', 'actionDelay', 'typeDelay', 'stepRetries'].forEach(id => { $(id).onchange = saveExecData; });
  renderExecData();
}
$('evAdd').onclick = () => {
  const name = $('evName').value.trim().toLowerCase().replace(/[^\w-]+/g, '_');
  if (!name) { $('ok').textContent = 'Nom de variable requis'; return; }
  if (execVarsState.some(v => v.name === name)) { $('ok').textContent = 'Cette variable existe déjà'; return; }
  execVarsState.push({ name, label: name, group: 'Autres variables', value: $('evValue').value, secret: $('evSecret').checked, custom: true });
  $('evName').value = ''; $('evValue').value = ''; $('evSecret').checked = false;
  renderExecData(); saveExecData();
};
loadExecData();


// ---- 🌍 Environnements de navigation : cases, environnement actif, domaines ajoutés ----
async function saveNavScope() {
  const { scope = {} } = await chrome.storage.local.get('scope');
  await chrome.storage.local.set({ scope: { ...scope, envs: navEnvs } });
}
function renderNavScope() {
  const box = $('navScope'); box.innerHTML = '';
  navEnvs.forEach(e => {
    const row = document.createElement('div');
    row.style.cssText = 'display:flex;gap:6px;align-items:center;flex-wrap:wrap;margin:4px 0' + (e.isDefault ? ';opacity:.6' : '');
    const cb = document.createElement('input'); cb.type = 'checkbox'; cb.checked = !!e.enabled; cb.title = 'Utiliser dans les exécutions automatiques';
    cb.onchange = () => { e.enabled = cb.checked; saveNavScope(); };
    const rd = document.createElement('input'); rd.type = 'radio'; rd.name = 'navActive'; rd.checked = !!e.active; rd.title = 'Environnement de départ des cas';
    rd.onchange = () => { navEnvs.forEach(x => { x.active = x === e; }); saveNavScope(); };
    const lb = document.createElement('b'); lb.textContent = e.label; lb.style.minWidth = '60px';
    const ur = document.createElement('input'); ur.type = 'text'; ur.value = e.url || ''; ur.placeholder = 'https://…'; ur.style.cssText = 'flex:1;min-width:180px';
    ur.onchange = () => { e.url = ur.value.trim(); saveNavScope(); };
    row.append(cb, rd, lb, ur);
    if (e.isDefault) { const d = document.createElement('span'); d.textContent = '(par défaut)'; d.style.fontSize = '11px'; row.append(d); }
    else {
      const del = document.createElement('button'); del.type = 'button'; del.textContent = '✕'; del.title = 'Supprimer cet environnement';
      del.onclick = () => { navEnvs = navEnvs.filter(x => x !== e); renderNavScope(); saveNavScope(); };
      row.append(del);
    }
    box.append(row);
  });
}
$('nsAdd').onclick = () => {
  const label = $('nsLabel').value.trim(), url = $('nsUrl').value.trim();
  if (!label || !/^https?:\/\//.test(url)) { $('ok').textContent = 'Nom et URL (https://…) requis'; return; }
  navEnvs.push({ id: label.toLowerCase().replace(/[^\w-]+/g, '_'), label, url, enabled: true, active: false, isDefault: false });
  $('nsLabel').value = ''; $('nsUrl').value = ''; renderNavScope(); saveNavScope();
};


// ---- 🌐 Domaines autorisés : liste de chips (la valeur est gardée dans #domains, séparée par des virgules) ----
const DOMAIN_RE = /^(\*|(\*\.)?([a-z0-9-]+\.)+[a-z]{2,})$/;
let domList = [];
function setDomains(str) {
  domList = String(str || '').split(',').map(d => d.trim().toLowerCase()).filter(Boolean);
  if (!domList.length) domList = ['*'];
  renderDomains();
}
function renderDomains() {
  const box = $('domChips'); box.innerHTML = '';
  domList.forEach(d => {
    const chip = document.createElement('span');
    chip.style.cssText = 'display:inline-flex;align-items:center;gap:4px;background:#f1f5f9;border:1px solid #cbd5e1;border-radius:999px;padding:3px 10px;font-size:13px';
    chip.textContent = d;
    if (d !== '*') {
      const x = document.createElement('button'); x.type = 'button'; x.textContent = '✕'; x.title = 'Retirer ce domaine';
      x.style.cssText = 'padding:0 4px;border:0;background:none;cursor:pointer';
      x.onclick = () => { domList = domList.filter(v => v !== d); renderDomains(); };
      chip.appendChild(x);
    } else { chip.title = 'Domaine par défaut (non supprimable)'; }
    box.appendChild(chip);
  });
  $('domains').value = domList.join(', ');
}
$('domAdd').onclick = () => {
  const raw = $('domNew').value.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
  if (!DOMAIN_RE.test(raw)) { $('domMsg').textContent = 'Domaine invalide (ex. monsite.com, *.exemple.fr)'; return; }
  if (domList.includes(raw)) { $('domMsg').textContent = 'Ce domaine est déjà autorisé'; return; }
  domList.push(raw); $('domNew').value = ''; $('domMsg').textContent = '✔ Domaine ajouté (pense à enregistrer)';
  renderDomains();
};
$('domNew').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); $('domAdd').click(); } });

// ---- Règles supplémentaires du garde-fou de connexion (éditables, ajoutables, supprimables) ----
let guardExtra = [];
function renderGuardExtra() {
  const box = $('guardExtraList'); box.innerHTML = '';
  if (!guardExtra.length) { const m = document.createElement('small'); m.textContent = 'Aucune règle supplémentaire.'; box.appendChild(m); }
  guardExtra.forEach((r, i) => {
    const row = document.createElement('div');
    row.style.cssText = 'display:flex;gap:6px;align-items:center;margin:4px 0;flex-wrap:wrap';
    const on = document.createElement('input'); on.type = 'checkbox'; on.checked = r.on; on.title = 'Règle active'; on.style.width = 'auto';
    on.onchange = () => { r.on = on.checked; };
    const nm = document.createElement('input'); nm.value = r.name; nm.placeholder = 'nom'; nm.style.cssText = 'flex:1;min-width:120px';
    nm.oninput = () => { r.name = nm.value; };
    const vl = document.createElement('input'); vl.value = r.value; vl.placeholder = 'consigne'; vl.style.cssText = 'flex:2;min-width:200px';
    vl.oninput = () => { r.value = vl.value; };
    const del = document.createElement('button'); del.type = 'button'; del.textContent = '✕'; del.title = 'Supprimer la règle';
    del.onclick = () => { guardExtra.splice(i, 1); renderGuardExtra(); };
    row.append(on, nm, vl, del);
    box.appendChild(row);
  });
}
$('gxAdd').onclick = () => {
  const name = $('gxName').value.trim().slice(0, 60), value = $('gxValue').value.trim().slice(0, 300);
  if (!value) { $('ok').textContent = 'Consigne requise pour la règle'; return; }
  if (guardExtra.length >= 20) { $('ok').textContent = 'Maximum 20 règles'; return; }
  guardExtra.push({ name: name || 'Règle ' + (guardExtra.length + 1), value, on: true });
  $('gxName').value = ''; $('gxValue').value = ''; renderGuardExtra();
};


// ---- 🔐 Profils de connexion (par mode : e-mail + mot de passe, Google, Apple) ----
let loginProfiles = [];
/** Enregistre aussitôt la liste des profils (sans attendre le bouton Enregistrer ; indépendant de la configuration IA). */
async function persistLoginProfiles() {
  const { execCfg = {} } = await chrome.storage.local.get('execCfg');
  const def = document.getElementById('lpDefault') ? document.getElementById('lpDefault').value : (execCfg.loginProfileDefault || '');
  await chrome.storage.local.set({ execCfg: { ...execCfg, loginProfiles: loginProfiles.slice(0, 30), loginProfileDefault: loginProfiles.some(p => p.id === def) ? def : '' } });
}
const LP_MODE_LABEL = { email: 'E-mail et mot de passe', google: 'Google', apple: 'Apple' };
const LP_KIND_LABEL = { client: 'Client', professionnel: 'Professionnel' };
/** Types de compte : chacun a sa section. Le type fixe le couple (compte, mode de connexion) enregistré. */
const LP_TYPES = [
  { id: 'client', label: 'Client', kind: 'client', mode: 'email' },
  { id: 'professionnel', label: 'Professionnel', kind: 'professionnel', mode: 'email' },
  { id: 'google', label: 'Google', kind: 'client', mode: 'google' },
  { id: 'apple', label: 'Apple', kind: 'client', mode: 'apple' }
];
const lpTypeOf = (p) => (p.mode && p.mode !== 'email') ? p.mode : ((p.kind === 'professionnel') ? 'professionnel' : 'client');
function renderLoginProfiles(selected) {
  const box = document.getElementById('lpList'), def = document.getElementById('lpDefault');
  if (!box || !def) return;
  box.innerHTML = '';
  if (!loginProfiles.length) box.innerHTML = '<div class="meta">Aucun profil : le mode e-mail utilise les identifiants saisis plus haut.</div>';
  LP_TYPES.forEach(t => {
    const rows = loginProfiles.filter(p => lpTypeOf(p) === t.id);
    if (!rows.length) return;
    const h = document.createElement('div'); h.style.cssText = 'margin-top:8px;font-weight:700;font-size:13px;border-bottom:1px solid #ddd;padding-bottom:2px'; h.textContent = t.label + ' (' + rows.length + ')'; box.appendChild(h);
    rows.forEach(p => {
      const row = document.createElement('div'); row.style.cssText = 'display:flex;gap:4px;flex-wrap:wrap;align-items:center;margin:3px 0';
      const lab = document.createElement('input'); lab.value = p.label || ''; lab.placeholder = 'nom'; lab.style.flex = '1';
      const page = document.createElement('input'); page.type = 'url'; page.value = p.page || ''; page.placeholder = 'page de connexion'; page.style.flex = '2';
      const mail = document.createElement('input'); mail.value = p.email || ''; mail.placeholder = 'e-mail'; mail.style.flex = '1'; mail.disabled = t.mode !== 'email';
      const pass = document.createElement('input'); pass.type = 'password'; pass.value = p.password || ''; pass.placeholder = 'mot de passe'; pass.style.flex = '1'; pass.autocomplete = 'new-password'; pass.disabled = t.mode !== 'email';
      const del = document.createElement('button'); del.type = 'button'; del.textContent = '✕'; del.title = 'Supprimer ce profil';
      const upd = () => { p.label = lab.value.trim().slice(0, 60); p.page = page.value.trim().slice(0, 300); p.email = mail.value.trim().slice(0, 200); p.password = pass.value.slice(0, 200); };
      [lab, page, mail, pass].forEach(i => i.addEventListener('change', async () => { upd(); renderLoginProfiles(def.value); await persistLoginProfiles(); }));
      del.onclick = async () => { loginProfiles = loginProfiles.filter(x => x.id !== p.id); renderLoginProfiles(def.value); await persistLoginProfiles(); };
      row.append(lab, page, mail, pass, del);
      box.appendChild(row);
    });
  });
  const cur = selected !== undefined ? selected : def.value;
  def.innerHTML = '<option value="">Aucun (identifiants des options)</option>' + loginProfiles.map(p => `<option value="${p.id}">${(LP_TYPES.find(t => t.id === lpTypeOf(p)) || {}).label || ''} · ${(p.label || p.email || p.id).replace(/[<>&"]/g, '')}</option>`).join('');
  def.value = loginProfiles.some(p => p.id === cur) ? cur : '';
}
document.getElementById('lpAdd') && (document.getElementById('lpAdd').onclick = () => {
  const type = LP_TYPES.find(t => t.id === document.getElementById('lpType').value) || LP_TYPES[0];
  const mode = type.mode, page = document.getElementById('lpPage').value.trim();
  if (!/^https?:\/\//.test(page)) { document.getElementById('lpMsg').textContent = 'Indique la page de connexion (https://…).'; return; }
  if (mode === 'email' && (!document.getElementById('lpEmail').value.trim() || !document.getElementById('lpPass').value)) { document.getElementById('lpMsg').textContent = 'Le mode e-mail demande un identifiant et un mot de passe.'; return; }
  if (loginProfiles.length >= 30) { document.getElementById('lpMsg').textContent = 'Maximum 30 profils.'; return; }
  loginProfiles.push({ id: 'LP-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), kind: type.kind, mode, label: document.getElementById('lpLabel').value.trim().slice(0, 60) || LP_MODE_LABEL[mode], page,
    email: mode === 'email' ? document.getElementById('lpEmail').value.trim().slice(0, 200) : '', password: mode === 'email' ? document.getElementById('lpPass').value.slice(0, 200) : '' });
  ['lpLabel', 'lpPage', 'lpEmail', 'lpPass'].forEach(i => { document.getElementById(i).value = ''; });
  renderLoginProfiles(document.getElementById('lpDefault').value);
  persistLoginProfiles().then(() => { document.getElementById('lpMsg').textContent = '✔ Profil ajouté et enregistré'; });
});


// ---- ℹ explications des modules + icônes personnalisables ----
if (typeof moduleInfoInstall === 'function') moduleInfoInstall();
async function renderIcons() {
  const box = document.getElementById('iconsBox'); if (!box) return;
  const cur = await uiIconsGet();
  const prev = (d) => { const e = cur[d.key]; return e && e.type === 'image' ? `<img src="${e.value}" alt="">` : (e && e.value) || d.emoji; };
  const PRESETS = ['🛡️', '⚔️', '🤖', '🧪', '🔎', '✅'];
  box.innerHTML = UI_ICONS.map(d => {
    const e = cur[d.key];
    return `<div class="icrow" data-k="${d.key}"><span class="icprev">${prev(d)}</span><span>${d.label}</span>
      <input type="text" maxlength="4" value="${e && e.type === 'emoji' ? e.value : ''}" placeholder="${d.emoji}" aria-label="Emoji : ${d.label}">
      <button type="button" data-img>🖼 Image…</button><button type="button" data-reset title="Revenir à l’icône d’origine">↺</button>
      <input type="file" accept="image/*" hidden>
      ${d.key === 'app' ? `<div style="grid-column:1/-1;font-size:12px;color:var(--mut)">Suggestions : ${PRESETS.map(x => `<button type="button" data-pre="${x}" style="font-size:16px;padding:0 6px">${x}</button>`).join(' ')} — pour le logo de ton entreprise, importe ton propre fichier (PNG, JPG ou SVG).</div>` : ''}</div>`;
  }).join('');
  box.querySelectorAll('.icrow').forEach(row => {
    const k = row.dataset.k, txt = row.querySelector('input[type=text]'), file = row.querySelector('input[type=file]');
    const save = async (entry) => { await uiIconsSet(k, entry); renderIcons(); };
    txt.onchange = () => { const v = txt.value.trim(); save(v ? { type: 'emoji', value: v } : null); };
    row.querySelector('[data-img]').onclick = () => file.click();
    file.onchange = async () => { const f = file.files[0]; if (!f) return; try { save({ type: 'image', value: await uiImgFromFile(f) }); } catch (e) { alert('Image ignorée : ' + e.message); } };
    row.querySelector('[data-reset]').onclick = () => save(null);
    row.querySelectorAll('[data-pre]').forEach(b => { b.onclick = () => save({ type: 'emoji', value: b.dataset.pre }); });
  });
}
renderIcons();

/* ---------- 🔘 Boutons de connexion / création de compte, par type de compte ---------- */
function renderAuthBtn(cfg) {
  const esc2 = (v) => String(v ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
  $('authBtnBox').innerHTML = AUTH_TYPES.map(t => `<fieldset style="border:1px solid rgba(128,128,128,.35);border-radius:8px;padding:6px 10px;margin:6px 0"><legend><b>${t.icon} ${t.label}</b></legend>
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:6px">${AUTH_KINDS.map(k => `<label style="font-weight:400;font-size:12px" title="${esc2(k.hint)}">${k.label}<input data-ab="${t.id}.${k.k}" value="${esc2(cfg[t.id][k.k])}" placeholder="${esc2(t[k.k] || (k.k.endsWith('Submit') ? 'même libellé que le bouton d’accès' : ''))}"></label>`).join('')}</div></fieldset>`).join('');
}
function authBtnFromUi() {
  const out = {};
  document.querySelectorAll('[data-ab]').forEach(i => { const [t, k] = i.dataset.ab.split('.'); (out[t] = out[t] || {})[k] = i.value.trim(); });
  return out;
}

// ---- 🧩 Mes modules affichés : choix personnel (administratrice comprise), appliqué aussitôt au panneau et aux Options ----
async function renderMyModules() {
  const box = document.getElementById('myModBox'); if (!box) return;
  const mine = await getMyModules();
  const team = await getTeamConfig(true); const admin = await isTeamAdmin();
  const teamOff = (k) => !admin && team && team.modules && team.modules[k] === false;
  box.innerHTML = `<p class="meta" style="margin:0 0 6px">Décoche un module pour le retirer de <b>ton</b> panneau (boutons, familles de l’en-tête, sections des Options). Le changement s’applique aussitôt${admin ? ', y compris pour toi en administratrice ; la visibilité chez les membres se règle plus bas (Équipe)' : ''}.</p>
    <div class="acts" style="margin:0 0 6px"><button type="button" data-mm="all">Tout afficher</button></div>
    <div style="columns:2 220px">${Object.entries(MODULE_LABELS).map(([k, l]) => `<label style="display:flex;gap:6px;align-items:center;font-weight:400;margin:3px 0;break-inside:avoid${teamOff(k) ? ';opacity:.5' : ''}"><input type="checkbox" data-mm="${k}" ${mine[k] === false || teamOff(k) ? '' : 'checked'} ${teamOff(k) ? 'disabled title="Masqué par l’administratrice de l’équipe"' : ''} style="width:auto"> ${tEsc(l)}</label>`).join('')}</div>
    <small data-mm="msg"></small>`;
}
document.addEventListener('change', async (e) => {
  const c = e.target.closest && e.target.closest('#myModBox [data-mm]'); if (!c || c.type !== 'checkbox') return;
  const mine = await getMyModules(); mine[c.dataset.mm] = c.checked; if (c.checked) delete mine[c.dataset.mm];
  await chrome.storage.local.set({ myModules: mine });
  await applyModulesOptions();
  const m = document.querySelector('#myModBox [data-mm=msg]'); if (m) m.textContent = `✔ ${MODULE_LABELS[c.dataset.mm]} ${c.checked ? 'affiché' : 'masqué'} (appliqué aussitôt).`;
});
document.addEventListener('click', async (e) => {
  const b = e.target.closest && e.target.closest('#myModBox [data-mm=all]'); if (!b) return;
  await chrome.storage.local.set({ myModules: {} }); await renderMyModules(); await applyModulesOptions();
});
renderMyModules();

