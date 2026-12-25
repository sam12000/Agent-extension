const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
let cfg, accounts, current;

function toast(t) { const el = $('toast'); el.textContent = t; el.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove('on'), 1600); }
let saveT;
function save() {
  clearTimeout(saveT);
  saveT = setTimeout(async () => { await saveAgentsConfig(cfg); await chrome.storage.local.set({ accounts }); toast('Enregistré ✔'); }, 350);
}

let modelCounts = {};
async function loadModelCounts() { const { testModels = [] } = await chrome.storage.local.get('testModels'); modelCounts = {}; testModels.forEach(m => { modelCounts[m.agentId] = (modelCounts[m.agentId] || 0) + 1; }); }
function renderList() {
  const squads = cfg.agents.filter(a => a.kind !== 'orchestrator');
  const orch = cfg.agents.filter(a => a.kind === 'orchestrator');
  const btn = (a) => `<button class="ag ${a.id === current ? 'on' : ''}" data-id="${esc(a.id)}"><span class="ico">${esc(a.icon || '🤖')}</span><span>${esc(a.name)}${a.id === cfg.activeId ? ' <span class="mut">· actif</span>' : ''}${modelCounts[a.id] ? ` <span class="mut">· 📚 ${modelCounts[a.id]}</span>` : ''}</span></button>`;
  $('list').innerHTML = `<div class="sep">Orchestrateur</div>${orch.map(btn).join('')}<div class="sep">Squads</div>${squads.map(btn).join('')}
    <div class="acts"><button id="newAgent">+ Nouvel agent</button></div>`;
}

function renderForm() {
  const a = cfg.agents.find(x => x.id === current);
  if (!a) { $('form').innerHTML = '<p class="mut">Sélectionne un agent.</p>'; return; }
  $('form').innerHTML = `
    <h2>${esc(a.icon)} ${esc(a.name)}</h2>
    <div class="mut">${a.kind === 'orchestrator' ? 'Orchestrateur : conçoit et exécute des parcours E2E qui traversent plusieurs squads et plusieurs sites.' : 'Agent de squad : conçoit et exécute les tests de son périmètre.'}</div>
    <div class="row">
      <label>Icône<input data-f="icon" value="${esc(a.icon)}"></label>
      <label>Nom<input data-f="name" value="${esc(a.name)}"></label>
      <label>Rôle<select data-f="kind"><option value="squad" ${a.kind !== 'orchestrator' ? 'selected' : ''}>Squad</option><option value="orchestrator" ${a.kind === 'orchestrator' ? 'selected' : ''}>Orchestrateur E2E</option></select></label>
    </div>
    <label>Périmètre fonctionnel (ce que l’agent doit couvrir)<textarea data-f="scope" rows="3">${esc(a.scope)}</textarea></label>
    <label>Filtre Jira par défaut (JQL proposée dans 🔎 Rechercher dans Jira)<input data-f="jiraJql" value="${esc(a.jiraJql)}" placeholder='project = ECOM AND component = "Tunnel d&apos;achat" AND statusCategory != 3'></label>
    <label>Sites utilisés</label>
    <div class="chips">${cfg.sites.map(s => `<label><input type="checkbox" data-site="${esc(s.id)}" ${(a.sites || []).includes(s.id) ? 'checked' : ''}> ${esc(s.label)}</label>`).join('')}</div>
    <label>Règles métier / consignes de conception (ajoutées au prompt)<textarea data-f="designRules" rows="5" placeholder="Ex. : le minimum de commande drive est 25 €. Toujours tester un produit en promotion et un produit au poids.">${esc(a.designRules)}</textarea></label>
    <label>Conseils d’exécution (ajoutés au pilotage du navigateur)<textarea data-f="execHints" rows="3" placeholder="Ex. : fermer la pop-in de choix du magasin ; attendre la fin du chargement du panier.">${esc(a.execHints)}</textarea></label>
    <label>Données de test conseillées<textarea data-f="testData" rows="3" placeholder="Ex. : magasin 01234, produit EAN 3428272950064, code promo TEST10.">${esc(a.testData)}</textarea></label>
    ${a.kind === 'squad' || a.kind == null ? (() => { const o = agentE2E(a); return `<fieldset style="border:1px solid #ccc;border-radius:8px;padding:8px 10px;margin:10px 0"><legend><b>🔗 Option E2E</b></legend>
      <label style="display:flex;gap:8px;align-items:center;font-weight:400"><input type="checkbox" data-e2e-f="enabled" style="width:auto" ${o.enabled ? 'checked' : ''}> Cette squad participe aux parcours E2E (proposée dans la section 🔗 E2E du panneau)</label>
      <div class="row"><label>Ordre dans le parcours<input data-e2e-f="order" type="number" min="1" max="999" value="${esc(o.order)}"></label>
      <label>Site<select data-e2e-f="site">${cfg.sites.map(s => `<option value="${esc(s.id)}" ${s.id === o.site ? 'selected' : ''}>${esc(s.label)}</option>`).join('')}</select></label></div>
      <label>Étapes E2E de la squad (une par ligne, « action → résultat attendu »)<textarea data-e2e-f="steps" rows="4">${esc(o.steps)}</textarea></label>
      <label>Valeur à transmettre à la squad suivante (facultatif)<input data-e2e-f="handoff" value="${esc(o.handoff)}" placeholder="Ex. : Noter le numéro de commande"></label></fieldset>`; })() : ''}
    <div class="acts">
      <button class="primary" id="activate">${a.id === cfg.activeId ? '✔ Agent actif dans le panneau' : 'Utiliser cet agent dans le panneau'}</button>
      <button id="agentMd" title="Fichier Markdown décrivant cet agent (périmètre, règles, conseils, sites, règles d’exécution) — sans mot de passe">⬇ .md de cet agent</button>
      <button id="dup">⧉ Dupliquer</button>
      <button class="danger" id="del">🗑 Supprimer</button>
    </div>`;
}

function renderSites() {
  const t = $('sites');
  t.querySelectorAll('tr[data-i]').forEach(r => r.remove());
  cfg.sites.forEach((s, i) => t.insertAdjacentHTML('beforeend', `<tr data-i="${i}">
    <td><input data-s="id" value="${esc(s.id)}"></td><td><input data-s="label" value="${esc(s.label)}"></td>
    <td><input data-s="url" value="${esc(s.url)}" placeholder="https://…"></td>
    <td><select data-s="account">${accounts.map(a => `<option value="${esc(a.id)}" ${a.id === s.account ? 'selected' : ''}>${esc(a.id)}</option>`).join('')}</select></td>
    <td><button data-delsite="${i}" title="Supprimer">🗑</button></td></tr>`));
  const a = $('accounts');
  a.querySelectorAll('tr[data-i]').forEach(r => r.remove());
  accounts.forEach((c, i) => a.insertAdjacentHTML('beforeend', `<tr data-i="${i}">
    <td><input data-a="id" value="${esc(c.id)}"></td><td><input data-a="label" value="${esc(c.label)}"></td>
    <td><input data-a="email" value="${esc(c.email)}" autocomplete="off"></td><td><input data-a="password" type="password" value="${esc(c.password)}" autocomplete="new-password"></td>
    <td><button data-delacc="${i}" title="Supprimer">🗑</button></td></tr>`));
}

function renderAll() { renderList(); renderForm(); renderSites(); }

const TEAM_LOCK_AGENTS = '#form input, #form textarea, #form select, #form button, #sites input, #sites select, #sites button, #addSite, #newAgent, #pDesign, #pExec, #pEdit, #pSave, #pCancel, #pReset, #importBtn, #reset';
(async () => {
  await applyTeamConfig();
  cfg = await getAgentsConfig();
  accounts = await getAccounts();
  current = cfg.activeId;
  await loadModelCounts();
  $('pDesign').placeholder = (typeof TC_SYSTEM_JIRA !== 'undefined' ? TC_SYSTEM_JIRA : '').slice(0, 4000);
  $('pExec').placeholder = (typeof AGENT_SYSTEM !== 'undefined' ? AGENT_SYSTEM : '').slice(0, 4000);
  await loadPrompts();
  const want = new URLSearchParams(location.search).get('agent'); if (want) current = want;
  renderAll();
  await teamLockUI(TEAM_LOCK_AGENTS, document.querySelector('main') || document.body);
})();

// ---- Liste ----
$('list').addEventListener('click', (e) => {
  if (!cfg || !accounts) return; // configuration encore en chargement
  const b = e.target.closest('button'); if (!b) return;
  if (b.id === 'newAgent') {
    const id = 'agent-' + Date.now().toString(36);
    cfg.agents.push({ id, icon: '🤖', name: 'Nouvel agent', kind: 'squad', scope: '', jiraJql: '', sites: ['front'], designRules: '', execHints: '', testData: '' });
    current = id; save(); renderAll(); return;
  }
  current = b.dataset.id; renderAll();
});

// ---- Formulaire agent ----
$('form').addEventListener('input', (e) => {
  if (!cfg || !accounts) return;
  const a = cfg.agents.find(x => x.id === current); if (!a) return;
  if (e.target.dataset.f) a[e.target.dataset.f] = e.target.value;
  if (e.target.dataset.e2eF) { a.e2e = { ...agentE2E(a), ...(a.e2e || {}) }; a.e2e[e.target.dataset.e2eF] = e.target.type === 'checkbox' ? e.target.checked : e.target.value; }
  if (e.target.dataset.site) a.sites = [...$('form').querySelectorAll('[data-site]')].filter(x => x.checked).map(x => x.dataset.site);
  if (['icon', 'name', 'kind'].includes(e.target.dataset.f)) renderList();
  save();
});
$('form').addEventListener('change', (e) => { if (e.target.matches('select,[type=checkbox]')) e.target.dispatchEvent(new Event('input', { bubbles: true })); });
$('form').addEventListener('click', async (e) => {
  if (!cfg || !accounts) return; // configuration encore en chargement
  const a = cfg.agents.find(x => x.id === current); if (!a) return;
  if (e.target.id === 'activate') { cfg.activeId = a.id; save(); renderAll(); }
  if (e.target.id === 'agentMd') { const { execCfg = {} } = await chrome.storage.local.get('execCfg'); const md = agentMarkdown(a, execCfg, cfg.sites); const l = document.createElement('a'); l.href = URL.createObjectURL(new Blob([md], { type: 'text/markdown' })); l.download = 'agent-' + String(a.id).replace(/[^a-z0-9-]/gi, '_') + '.md'; l.click(); setTimeout(() => URL.revokeObjectURL(l.href), 5000); return; }
  if (e.target.id === 'dup') { const c = JSON.parse(JSON.stringify(a)); c.id = a.id + '-' + Date.now().toString(36); c.name += ' (copie)'; cfg.agents.push(c); current = c.id; save(); renderAll(); }
  if (e.target.id === 'del') {
    if (cfg.agents.length <= 1) return alert('Il faut garder au moins un agent.');
    if (!confirm(`Supprimer l’agent « ${a.name} » ?`)) return;
    cfg.agents = cfg.agents.filter(x => x.id !== a.id);
    if (cfg.activeId === a.id) cfg.activeId = cfg.agents[0].id;
    current = cfg.activeId; save(); renderAll();
  }
});

// ---- Sites & comptes ----
$('sitesBox').addEventListener('input', (e) => {
  if (!cfg || !accounts) return; // configuration encore en chargement
  const tr = e.target.closest('tr'); if (!tr) return;
  if (e.target.dataset.s) cfg.sites[+tr.dataset.i][e.target.dataset.s] = e.target.value.trim();
  if (e.target.dataset.a) accounts[+tr.dataset.i][e.target.dataset.a] = e.target.dataset.a === 'password' ? e.target.value : e.target.value.trim();
  save();
});
$('sitesBox').addEventListener('change', (e) => { if (e.target.matches('select')) e.target.dispatchEvent(new Event('input', { bubbles: true })); if (e.target.dataset.s === 'id' || e.target.dataset.a === 'id') renderAll(); });
$('sitesBox').addEventListener('click', (e) => {
  if (!cfg || !accounts) { if (typeof toast === 'function') toast('Chargement de la configuration… réessaie dans un instant.'); return; }
  if (e.target.id === 'addSite') { cfg.sites.push({ id: 'site' + (cfg.sites.length + 1), label: 'Nouveau site', url: '', account: 'client' }); save(); renderAll(); }
  if (e.target.id === 'addYop') { const y = genYopmail('qa'); let n = 1; while (accounts.some(a => a.id === 'yop-' + n)) n++; accounts.push({ id: 'yop-' + n, label: 'Yopmail ' + y.email, email: y.email, password: y.password, yopmail: true }); save(); renderAll(); toast('Adresse ' + y.email + ' ajoutée'); }
  if (e.target.id === 'addCli' || e.target.id === 'addPro') {
    const pro = e.target.id === 'addPro', base = pro ? 'pro' : 'client';
    let n = 1; while (accounts.some(a => a.id === (n === 1 ? base : base + n))) n++;
    const id = n === 1 ? base : base + n;
    accounts.push({ id, label: (pro ? 'Professionnel' : 'Client') + ' (site)', email: '', password: '', kind: pro ? 'professionnel' : 'client' });
    save(); renderAll(); toast('Compte « ' + id + ' » ajouté : renseigne son e-mail et son mot de passe');
  }
  if (e.target.id === 'addAcc') { accounts.push({ id: 'compte' + (accounts.length + 1), label: 'Nouveau compte', email: '', password: '' }); save(); renderAll(); }
  if (e.target.dataset.delsite) { cfg.sites.splice(+e.target.dataset.delsite, 1); save(); renderAll(); }
  if (e.target.dataset.delacc) { accounts.splice(+e.target.dataset.delacc, 1); save(); renderAll(); }
});

// ---- Prompts de base (mode expert) : lecture seule par défaut, « Modifier » puis « Sauvegarder » ----
let pSaved = { design: '', execution: '' };
let pLocked = false;
function setPEditing(on) {
  $('pDesign').readOnly = !on; $('pExec').readOnly = !on;
  $('pEdit').disabled = on || pLocked; $('pSave').disabled = !on; $('pCancel').disabled = !on;
  $('pReset').disabled = on || pLocked;
}
async function loadPrompts() {
  pSaved.design = (await getPromptOverride('design')) || '';
  pSaved.execution = (await getPromptOverride('execution')) || '';
  $('pDesign').value = pSaved.design; $('pExec').value = pSaved.execution;
}
function pMsg(t) { $('pMsg').textContent = t; }
$('pEdit').onclick = () => { setPEditing(true); pMsg('Modification en cours : pense à sauvegarder.'); $('pDesign').focus(); };
$('pCancel').onclick = async () => { await loadPrompts(); setPEditing(false); pMsg('Modifications annulées.'); };
$('pSave').onclick = async () => {
  try {
    await setPromptOverride('design', $('pDesign').value);
    await setPromptOverride('execution', $('pExec').value);
    pSaved = { design: $('pDesign').value.trim(), execution: $('pExec').value.trim() };
    setPEditing(false); pMsg('✔ Prompts sauvegardés : appliqués à tous les agents dès la prochaine action.');
  } catch (e) { pMsg('❌ ' + e.message); }
};
$('pReset').onclick = async () => {
  if (!confirm('Revenir aux prompts d’origine ?')) return;
  try { await setPromptOverride('design', ''); await setPromptOverride('execution', ''); await loadPrompts(); setPEditing(false); pMsg('Prompts d’origine rétablis.'); }
  catch (e) { pMsg('❌ ' + e.message); }
};
(async () => {
  pLocked = await promptsLocked();
  if (pLocked) {
    $('pEdit').disabled = true; $('pReset').disabled = true;
    $('pDesign').insertAdjacentHTML('beforebegin', '<div class="hint">🔒 Prompts de base réservés à l’administratrice d’équipe.</div>');
  }
  setPEditing(false);
})();
renderFunctionBox($('funcBox'));

// ---- Import / export / reset ----
$('export').onclick = () => {
  // Les mots de passe ne sont jamais exportés : la config peut être partagée entre squads.
  const data = { format: 'qa-agent-agents', version: 1, exportedAt: new Date().toISOString(), agents: cfg.agents, sites: cfg.sites, basePrompts: cfg.basePrompts, accounts: accounts.map(({ password, ...a }) => ({ ...a, email: '' })) };
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
  a.download = 'qa-agent-agents-' + new Date().toISOString().slice(0, 10) + '.json'; a.click();
};
$('qaMd').onclick = async () => { const md = await qaAgentMarkdown(); const l = document.createElement('a'); l.href = URL.createObjectURL(new Blob([md], { type: 'text/markdown' })); l.download = 'agent-QA-complet-' + new Date().toISOString().slice(0, 10) + '.md'; l.click(); setTimeout(() => URL.revokeObjectURL(l.href), 5000); };
$('importBtn').onclick = () => $('import').click();
$('import').onchange = async (e) => {
  const f = e.target.files[0]; if (!f) return;
  try {
    const d = JSON.parse(await f.text());
    if (!Array.isArray(d.agents)) throw new Error('fichier invalide');
    cfg.agents = d.agents; if (Array.isArray(d.sites)) cfg.sites = d.sites; if (d.basePrompts) cfg.basePrompts = d.basePrompts;
    (d.accounts || []).forEach(x => { if (!accounts.some(a => a.id === x.id)) accounts.push({ ...x, email: '', password: '' }); });
    if (!cfg.agents.some(a => a.id === cfg.activeId)) cfg.activeId = cfg.agents[0].id;
    current = cfg.activeId; save(); renderAll(); toast(`${d.agents.length} agents importés`);
  } catch (err) { alert('Import impossible : ' + err.message); }
  e.target.value = '';
};
$('reset').onclick = () => {
  if (!confirm('Revenir aux agents, sites et prompts d’origine ? (les comptes de test sont conservés)')) return;
  cfg = { agents: JSON.parse(JSON.stringify(DEFAULT_AGENTS)), sites: JSON.parse(JSON.stringify(DEFAULT_SITES)), activeId: 'tunnel', basePrompts: { design: null, execution: null } };
  current = cfg.activeId; $('pDesign').value = ''; $('pExec').value = ''; pSaved = { design: '', execution: '' }; save(); renderAll();
};

// 📚 Ressources d’apprentissage du site
renderKnowledgeBox($('knowBox'));
