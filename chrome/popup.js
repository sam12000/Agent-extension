const $ = (id) => document.getElementById(id);
// Accès nominatif : si l'équipe a des membres autorisés, on demande la connexion avant toute action
if (typeof teamGateUI === 'function') teamGateUI();
const FIELDS = ['baseUrl', 'addToCart', 'closePopins'];

// Profils de connexion (Options → Connexion pendant l’exécution) : choix du profil pour ce lancement
chrome.storage.local.get('execCfg').then(({ execCfg = {} }) => {
  const list = Array.isArray(execCfg.loginProfiles) ? execCfg.loginProfiles : [];
  const lbl = { email: 'E-mail', google: 'Google', apple: 'Apple' };
  $('loginProf').innerHTML = '<option value="">Par défaut (identifiants des options)</option>' + list.map(p => `<option value="${esc(p.id)}">${lbl[p.mode || 'email']} · ${esc(p.label || p.email || p.id)}</option>`).join('');
  $('loginProf').value = list.some(p => p.id === execCfg.loginProfileDefault) ? execCfg.loginProfileDefault : '';
}).catch(() => {});
chrome.storage.local.get(['popupCfg', 'smokeRun']).then(({ popupCfg, smokeRun }) => {
  if (popupCfg) {
    FIELDS.forEach(f => { const el = $(f); el.type === 'checkbox' ? el.checked = popupCfg[f] !== false : el.value = popupCfg[f]; });
    if (typeof popupCfg.scenarioLibre === 'string') $('freeScn').value = popupCfg.scenarioLibre;
  }
  showStatus(smokeRun);
});

// ---- Scénarios sauvegardés et cas de test (lecture seule ici : l'exécution passe par le service worker) ----
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
let scenariosCache = [];
function runnableCases(sc) { return ((sc && sc.suite && sc.suite.testCases) || []).filter(t => t.status === 'validated' && t.automatable !== false); }
async function loadScenarios() {
  const { scenarios = [] } = await chrome.storage.local.get('scenarios');
  scenariosCache = Array.isArray(scenarios) ? scenarios : [];
  $('scn').innerHTML = scenariosCache.length
    ? scenariosCache.map(s => `<option value="${esc(s.id)}">${esc(s.name)} (v${esc(s.version || 1)})</option>`).join('')
    : '<option value="">Aucun scénario sauvegardé</option>';
  fillCases();
}
function fillCases() {
  const sc = scenariosCache.find(s => s.id === $('scn').value);
  const cases = runnableCases(sc);
  $('scnCase').innerHTML = `<option value="">Tout le scénario (${cases.length} cas validé(s))</option>`
    + cases.map(t => `<option value="${esc(t.id)}">${esc(t.id)} · ${esc(t.title)}</option>`).join('');
  $('runScn').disabled = !sc;
}
$('scn').onchange = fillCases;
loadScenarios();
$('runScn').onclick = async () => {
  const id = $('scn').value; if (!id) return;
  const caseId = $('scnCase').value || null;
  // Le panneau latéral ne s'ouvre que pendant le clic (geste utilisateur) : on l'ouvre tout de suite, avant tout await ;
  // il affiche ensuite le panneau d'exécution du nouvel onglet. Sans cela, le scénario ne démarrait pas.
  openPanelNow();
  $('status').textContent = 'Lancement…';
  const r = await chrome.runtime.sendMessage({ type: 'scn:launch', id, caseId, trigger: caseId ? 'popup (cas unique)' : 'popup' });
  if (r && r.ok === false) { $('status').textContent = '❌ ' + r.error; return; }
  window.close();
};

function showStatus(run) {
  if (!run) return;
  const pass = run.results.filter(r => r?.status === 'pass').length;
  const fail = run.results.find(r => r?.status === 'fail');
  $('status').textContent = `Dernier run : ${run.verdict || run.status} — ${pass} étape(s) OK` + (fail ? `\nÉchec : ${fail.error}` : '');
  const old = document.getElementById('smokeAnoBtn'); if (old) old.remove();
  if (fail && typeof anomalyHtmlButton === 'function') {
    const idx = run.results.indexOf(fail), pl = (run.plan || [])[idx] || {};
    const b = anomalyHtmlButton($('status').parentNode, { titre: 'Parcours Smoke en échec — ' + String(pl.label || pl.cible || 'étape ' + (idx + 1)).slice(0, 80), module: 'Smoke', etape: idx + 1, attendu: String(pl.label || pl.cible || ''), obtenu: String(fail.error || 'Échec'), url: String(fail.url || run.url || ''), preuves: run.results.map((r, k) => (k + 1) + '. ' + (r && r.status || '?') + (r && r.error ? ' — ' + r.error : '')).slice(0, 30), screenshot: fail.screenshot || null }, { title: 'Parcours Smoke', source: 'Smoke' });
    if (b) b.id = 'smokeAnoBtn';
  }
}

// ---- Étapes du parcours Smoke : modifiables, exécutées dans l’ordre, sauvegardables comme modèles ----
const KIND_LABEL = { fixed: 'Fixe', click: 'Clic', type: 'Saisie', expect: 'Attendu', checkBtn: 'Bouton', checkText: 'Texte', locate: 'Localiser', setVar: 'Variable', wait: 'Attente', navigate: 'Aller à' };
const KINDS = Object.keys(KIND_LABEL).filter(k => k !== 'fixed');
let steps = [], templates = [];
const copy = (x) => JSON.parse(JSON.stringify(x));
const newUid = () => 'S-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const defaultSteps = () => ((window.__SMOKE__ && window.__SMOKE__.SCENARIO) || []).map(s => ({ uid: 'F-' + s.id, kind: 'fixed', id: s.id, label: s.label, enabled: true }));
const stepSig = (s) => JSON.stringify([s.kind, s.cible, s.valeur, s.label, s.enabled !== false]);
async function loadSteps() {
  const { smokeSteps, smokeTemplates } = await chrome.storage.local.get(['smokeSteps', 'smokeTemplates']);
  steps = Array.isArray(smokeSteps) && smokeSteps.length ? smokeSteps : defaultSteps();
  steps.forEach(s => { if (!s.uid) s.uid = newUid(); });
  templates = Array.isArray(smokeTemplates) ? smokeTemplates : [];
  renderSteps(); renderTemplates();
}
/** Icône MAJ après chaque modification d’une étape ; « appliquée » une fois prise en compte par une exécution. */
function stepBadge(s) {
  if (!s.modifiedAt) return '';
  const applied = s.appliedAt && s.appliedAt >= s.modifiedAt;
  return applied ? '<span style="font-size:10px;border-radius:5px;padding:0 4px;background:#dcfce7;color:#166534">🔄 MAJ appliquée</span>' : '<span style="font-size:10px;border-radius:5px;padding:0 4px;background:#fde68a;color:#7c2d12">🔄 MAJ</span>';
}
async function saveSteps() {
  const now = new Date().toISOString();
  steps.forEach(s => { if (!s.uid) s.uid = newUid(); const sig = stepSig(s); if (s.sig !== undefined && s.sig !== sig) s.modifiedAt = now; s.sig = sig; });
  await chrome.storage.local.set({ smokeSteps: steps }); renderSteps();
}
const openSteps = new Set(); // uid des étapes dépliées
let stepView = 'compact'; // compact | detail (tous les champs ouverts) | cards (grille)
const VALUE_HINT = { click: '', type: 'Texte à saisir ({{email}}, {{var.nom}}…)', expect: '', checkBtn: 'actif (vide) | désactivé', checkText: 'présent (vide) | absent', locate: '', setVar: 'Nom de la variable (ex. numCommande)', wait: 'Durée en ms', navigate: 'URL ou chemin' };
function autoLabel(kind, cible, valeur) {
  return { click: 'Cliquer « ' + cible + ' »', type: 'Saisir dans « ' + cible + ' »', expect: 'Vérifier « ' + cible + ' »',
    checkBtn: 'Vérifier le bouton « ' + cible + ' »' + (valeur ? ' (' + valeur + ')' : ''), checkText: 'Vérifier le texte « ' + cible + ' »' + (valeur === 'absent' ? ' absent' : ''),
    locate: 'Localiser « ' + cible + ' »', setVar: 'Variable {{var.' + (valeur || '?') + '}} ← « ' + cible + ' »',
    wait: 'Attendre ' + valeur + ' ms', navigate: 'Aller à ' + valeur }[kind] || cible || valeur || 'Étape';
}
function stepSummary(s) {
  if (s.kind === 'fixed') return 'Étape fixe : ' + (s.id || '');
  return [s.cible, s.valeur, s.saveAs ? '→ {{var.' + s.saveAs + '}}' : ''].filter(Boolean).join(' · ');
}
// Retrouve cible / valeur d'une étape dont les champs sont vides (étape générée par l'IA avec d'autres noms de clés, ou ancien format)
function stepFill(s) {
  if (!s || s.kind === 'fixed') return s;
  const alt = (...k) => { for (const x of k) if (s[x] != null && String(s[x]).trim()) return String(s[x]); return ''; };
  if (!s.cible) s.cible = alt('target', 'element', 'selector', 'texte', 'text', 'action');
  if (!s.cible && s.label) { const m = String(s.label).match(/«\s*(.+?)\s*»/); s.cible = m ? m[1] : (['wait', 'navigate'].includes(s.kind) ? '' : String(s.label)); }
  if (!s.valeur) s.valeur = alt('value', 'val', 'saisie', 'input');
  if (!s.libelle && s.label && s.label !== autoLabel(s.kind, s.cible, s.valeur)) s.libelle = s.label;
  return s;
}
function stepFields(s) {
  stepFill(s);
  if (s.kind === 'fixed') return `<label>Libellé</label><input data-f="libelle" value="${esc(s.libelle || '')}" placeholder="libellé affiché (facultatif)">`;
  const opts = KINDS.map(k => `<option value="${k}" ${k === s.kind ? 'selected' : ''}>${KIND_LABEL[k]}</option>`).join('');
  return `<label>Type d’étape</label><select data-f="kind">${opts}</select>
    <label>Cible (texte du bouton, du champ, du lien ou de l’élément)</label><input data-f="cible" value="${esc(s.cible || '')}">
    <label>Valeur</label><input data-f="valeur" value="${esc(s.valeur || '')}" placeholder="${esc(VALUE_HINT[s.kind] || '')}">
    <label>Enregistrer le texte trouvé dans une variable (facultatif)</label><input data-f="saveAs" value="${esc(s.saveAs || '')}" placeholder="ex. numCommande">
    <label>Libellé affiché (facultatif)</label><input data-f="libelle" value="${esc(s.libelle || '')}">`;
}
function renderSteps() {
  const box = $('steps');
  const modeCls = { compact: 'steps-compact', numbered: 'steps-numbered', table: 'steps-table', detail: 'steps-detail', cards: 'steps-cards' }[stepView] || 'steps-compact';
  if (!steps.length) { box.innerHTML = '<div class="mut">Aucune étape : ajoute une étape libre ou remets les étapes fixes.</div>'; }
  else if (stepView === 'table') {
    const rows = steps.map((s, i) => {
      const open = openSteps.has(s.uid);
      const btns = `<button class="mini" data-ed="${i}" title="Modifier">✎</button><button class="mini" data-up="${i}" title="Monter">↑</button><button class="mini" data-dn="${i}" title="Descendre">↓</button><button class="mini" data-del="${i}" title="Retirer">✕</button>`;
      const edit = open ? `<tr><td colspan="7"><div class="edit">${stepFields(s)}<div class="row"><button class="mini" data-save="${i}">💾 Enregistrer</button><button class="mini" data-cancel="${i}">Annuler</button></div></div></td></tr>` : '';
      return `<tbody class="stpbox"><tr><td><input type="checkbox" data-en="${i}" ${s.enabled !== false ? 'checked' : ''}></td><td>${i + 1}</td><td><span class="k">${esc(KIND_LABEL[s.kind] || s.kind)}</span></td><td>${esc(s.cible || s.id || '')}</td><td>${esc(s.valeur || '')}</td><td>${esc(s.label)} ${stepBadge(s)}</td><td class="acts">${btns}</td></tr>${edit}</tbody>`;
    }).join('');
    box.innerHTML = `<table class="steps-table-el"><thead><tr><th>Actif</th><th>#</th><th>Type</th><th>Cible</th><th>Valeur</th><th>Libellé</th><th></th></tr></thead>${rows}</table>`;
  } else {
    box.innerHTML = steps.map((s, i) => {
      const open = stepView === 'detail' || openSteps.has(s.uid);
      const tg = stepView === 'detail' ? '' : `<button class="mini" data-tg="${i}" title="Déplier / replier les champs">${open ? '▾' : '▸'} champs</button>`;
      const num = stepView === 'numbered' ? `<span class="num">${i + 1}.</span>` : '';
      const head = `<div class="stp" data-tgrow="${i}" title="Clique sur la ligne pour déplier les champs">${tg}${num}<input type="checkbox" data-en="${i}" ${s.enabled !== false ? 'checked' : ''}><span class="k">${esc(KIND_LABEL[s.kind] || s.kind)}</span><span class="lb" title="${esc(stepSummary(s))}">${esc(s.label)}</span>${stepBadge(s)}<button data-ed="${i}" title="Modifier">✎</button><button data-up="${i}" title="Monter">↑</button><button data-dn="${i}" title="Descendre">↓</button><button data-del="${i}" title="Retirer">✕</button></div>`;
      const detail = open ? `<div class="edit">${stepFields(s)}<div class="row"><button class="mini" data-save="${i}">💾 Enregistrer</button><button class="mini" data-cancel="${i}">Annuler</button></div></div>` : '';
      return `<div class="stpbox">${head}${detail}</div>`;
    }).join('');
  }
  box.className = modeCls;
  $('stepsCount').textContent = `${steps.filter(s => s.enabled !== false).length} étape(s) exécutée(s) sur ${steps.length}`;
}
$('stView').onchange = async () => { stepView = $('stView').value; await chrome.storage.local.set({ smokeView: stepView }); renderSteps(); };
$('stepsAll').onclick = () => {
  const allOpen = steps.every(s => openSteps.has(s.uid));
  steps.forEach(s => allOpen ? openSteps.delete(s.uid) : openSteps.add(s.uid));
  $('stepsAll').textContent = allOpen ? '▾ Tout déplier' : '▴ Tout replier';
  renderSteps();
};
$('steps').addEventListener('change', (e) => { const i = e.target.dataset.en; if (i === undefined) return; steps[+i].enabled = e.target.checked; saveSteps(); });
$('steps').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) {
    // Clic sur la ligne (hors boutons et cases) : déplie / replie les champs de l’étape
    const row = e.target.closest('[data-tgrow]');
    if (row && !e.target.closest('input')) { const s = steps[+row.dataset.tgrow]; if (s) { openSteps.has(s.uid) ? openSteps.delete(s.uid) : openSteps.add(s.uid); renderSteps(); } }
    return;
  }
  const d = b.dataset;
  if (d.tg !== undefined) { const s = steps[+d.tg]; openSteps.has(s.uid) ? openSteps.delete(s.uid) : openSteps.add(s.uid); renderSteps(); return; }
  if (d.ed !== undefined) { const s = steps[+d.ed]; openSteps.has(s.uid) ? openSteps.delete(s.uid) : openSteps.add(s.uid); renderSteps(); return; }
  if (d.cancel !== undefined) { const s = steps[+d.cancel]; if (s) openSteps.delete(s.uid); renderSteps(); return; }
  if (d.save !== undefined) {
    const s = steps[+d.save]; if (!s) return;
    const box = b.closest('.stpbox'), get = (f) => { const x = box.querySelector(`[data-f="${f}"]`); return x ? x.value.trim() : undefined; };
    if (s.kind !== 'fixed') {
      const kind = get('kind'), cible = get('cible'), valeur = get('valeur'), saveAs = (get('saveAs') || '').replace(/[^\w-]/g, '');
      if (!cible && !['wait', 'navigate'].includes(kind)) { $('status').textContent = 'Indique une cible pour cette étape.'; return; }
      if ((kind === 'wait' || kind === 'navigate' || kind === 'setVar') && !valeur) { $('status').textContent = kind === 'wait' ? 'Indique une durée en ms.' : kind === 'setVar' ? 'Indique le nom de la variable.' : 'Indique une URL ou un chemin.'; return; }
      Object.assign(s, { kind, cible, valeur, saveAs: saveAs || undefined });
    }
    s.libelle = get('libelle') || '';
    s.label = s.libelle || (s.kind === 'fixed' ? s.label : autoLabel(s.kind, s.cible, s.valeur));
    if (stepView !== 'detail') openSteps.delete(s.uid);
    $('status').textContent = '✔ Étape enregistrée'; saveSteps(); return;
  }
  if (d.del !== undefined) { const s = steps[+d.del]; openSteps.delete(s.uid); steps.splice(+d.del, 1); }
  else if (d.up !== undefined && +d.up > 0) { [steps[+d.up - 1], steps[+d.up]] = [steps[+d.up], steps[+d.up - 1]]; }
  else if (d.dn !== undefined && +d.dn < steps.length - 1) { [steps[+d.dn + 1], steps[+d.dn]] = [steps[+d.dn], steps[+d.dn + 1]]; }
  else return;
  saveSteps();
});
chrome.storage.local.get('smokeView').then(r => { if (r.smokeView) { stepView = r.smokeView; $('stView').value = stepView; renderSteps(); } }).catch(() => {});
$('stepsReset').onclick = () => { if (!confirm('Remettre les étapes fixes du parcours prédéfini ? Les étapes libres seront retirées.')) return; steps = defaultSteps(); saveSteps(); };
$('addStep').onclick = async () => {
  const kind = $('stKind').value, cible = $('stCible').value.trim(), valeur = $('stVal').value.trim(), libelle = $('stLib').value.trim();
  if (!cible && kind !== 'wait' && kind !== 'navigate') { $('status').textContent = 'Indique une cible pour cette étape.'; return; }
  if ((kind === 'wait' || kind === 'navigate') && !valeur) { $('status').textContent = kind === 'wait' ? 'Indique une durée en ms.' : 'Indique une URL ou un chemin.'; return; }
  steps.push({ uid: newUid(), kind, cible, valeur, libelle, label: libelle || autoLabel(kind, cible, valeur), enabled: true });
  $('stCible').value = ''; $('stVal').value = ''; $('stLib').value = '';
  $('status').textContent = ''; saveSteps();
};
function renderTemplates() {
  $('tplSel').innerHTML = templates.length ? templates.map(t => `<option value="${esc(t.id)}">${esc(t.name)} (${t.steps.filter(s => s.enabled !== false).length} étapes)</option>`).join('') : '<option value="">Aucun modèle</option>';
}
$('tplSave').onclick = async () => {
  const name = $('tplName').value.trim();
  if (!name) { $('status').textContent = 'Donne un nom au modèle.'; return; }
  if (!steps.length) { $('status').textContent = 'Aucune étape à sauvegarder.'; return; }
  templates.push({ id: 'TPL-' + Date.now().toString(36).toUpperCase(), name, steps: copy(steps), at: new Date().toISOString() });
  await chrome.storage.local.set({ smokeTemplates: templates });
  $('tplName').value = ''; renderTemplates(); $('status').textContent = '✔ Modèle sauvegardé : ' + name;
};
$('tplLoad').onclick = async () => { const t = templates.find(x => x.id === $('tplSel').value); if (!t) return; steps = copy(t.steps); await saveSteps(); $('status').textContent = '✔ Modèle chargé : ' + t.name; };
$('tplDel').onclick = async () => {
  const t = templates.find(x => x.id === $('tplSel').value); if (!t || !confirm('Supprimer le modèle « ' + t.name + ' » ?')) return;
  templates = templates.filter(x => x.id !== t.id); await chrome.storage.local.set({ smokeTemplates: templates }); renderTemplates();
};
loadSteps();

$('run').onclick = async () => {
  const base = $('baseUrl').value.trim().replace(/\/$/, '');
  if (!/^https?:\/\/[^/\s]+/i.test(base)) { $('status').textContent = '❌ URL de base invalide (ex. https://example.com).'; return; }
  const cfg = {
    baseUrl: base,
    term: 'lait',   // produit de la recherche du parcours prédéfini (valeur fixe)
    slowMo: 900,    // ralenti fixe de la démonstration
    addToCart: $('addToCart').checked,
    closePopins: $('closePopins').checked,
    scenarioLibre: $('freeScn').value.trim(),
    emptyCart: $('emptyCartRun').checked   // option de ce lancement uniquement
  };
  $('emptyCartRun').checked = false;
  await chrome.storage.local.set({ popupCfg: cfg });
  const plan = steps.filter(s => s.enabled !== false).map(copy);
  if (!plan.every(s => s.uid)) plan.forEach(s => { if (!s.uid) s.uid = newUid(); });
  if (!plan.length) { $('status').textContent = '❌ Aucune étape cochée à exécuter.'; return; }
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab) { $('status').textContent = '❌ Aucun onglet actif.'; return; }
  // Le parcours prédéfini (étapes fixes) part de l'accueil ; des étapes libres seules se jouent sur la page ouverte
  const needsHome = plan.some(s => s.kind === 'fixed') || !/^https?:/i.test(tab.url || '') || (plan[0] && plan[0].kind !== 'navigate' && !String(tab.url || '').startsWith(base));
  const run = { tabId: tab.id, cfg, plan, index: 0, status: 'running', results: [], logs: [], state: {}, startedAt: new Date().toISOString(), loginProfileId: $('loginProf').value || '' };
  await chrome.storage.local.set({ smokeRun: run, smokeCtl: {} });
  if (needsHome) await chrome.tabs.update(tab.id, { url: plan.some(s => s.kind === 'fixed') ? cfg.baseUrl + '/accueil' : cfg.baseUrl + '/' });
  // Site hors des sites autorisés (ou page déjà ouverte) : l'arrière-plan injecte le runner dans l'onglet
  try { await chrome.runtime.sendMessage({ type: 'smoke:ensure', tabId: tab.id }); } catch (_) { /* reprise au chargement */ }
  window.close();
};

// Export des résultats du dernier parcours (HTML avec retours par page, Markdown, CSV ou JSON)
// Traduction du scénario libre en étapes (prompt « smoke » + ressources du site importées dans 📚 Agents)
const SMOKE_STEPS_FORMAT = `FORMAT DE SORTIE (obligatoire) : réponds UNIQUEMENT en JSON valide :
{"titre":"…","etapes":[{"kind":"click|type|expect|checkBtn|checkText|locate|setVar|wait|navigate","cible":"libellé exact du bouton/lien, libellé ou placeholder du champ, ou texte attendu","valeur":"texte à saisir (ex. {{email}} ou {{password}}), durée en ms, ou URL/chemin","libelle":"description courte en français"}],"a_preciser":["…"]}
- click : bouton ou lien au libellé exact ; type : champ identifié par son libellé ; expect : texte qui doit être visible ; wait : durée en ms ; navigate : URL ou chemin.
- N’invente aucune donnée : si une valeur manque, laisse valeur vide et signale-la dans a_preciser.
- Pour la connexion, utilise {{email}} et {{password}} ; la page de connexion se repère par son champ e-mail et son champ mot de passe, avec les libellés de boutons configurés dans les options.
- Jamais de validation de paiement ni de commande définitive.`;
$('toPlan').onclick = async () => {
  const txt = $('freeScn').value.trim();
  if (!txt) { $('status').textContent = 'Décris d’abord le scénario dans la zone de saisie.'; return; }
  $('toPlan').disabled = true; $('planOut').textContent = '🧠 Traduction du scénario…';
  try {
    const kn = typeof kbContext === 'function' ? await kbContext(null, 10000) : (typeof knowledgeContext === 'function' ? await knowledgeContext(8000) : '');
    const content = (kn ? kn + '\n\n' : '') + 'SCÉNARIO DE LA TESTEUSE :\n' + txt + '\nURL de base : ' + $('baseUrl').value;
    const system = (await getPrompt('smoke')) + '\n\n' + SMOKE_STEPS_FORMAT;
    const raw = await callLLM(system, [{ role: 'user', content }], { maxTokens: 2500 });
    const p = parseJSON(raw);
    const etapes = Array.isArray(p.etapes) ? p.etapes : [];
    // Étape sans type reconnu (ancien format « action ») : traitée comme un clic sur son libellé
    const generated = etapes.filter(s => s && (s.kind || s.action || s.cible)).map(s => {
      const kind = KINDS.includes(s.kind) ? s.kind : 'click';
      const cible = String(s.cible || s.target || s.element || s.selector || s.texte || s.action || ''), valeur = String(s.valeur ?? s.value ?? s.text ?? ''), libelle = String(s.libelle || s.action || '');
      const auto = { click: 'Cliquer « ' + cible + ' »', type: 'Saisir dans « ' + cible + ' »', expect: 'Vérifier « ' + cible + ' »', wait: 'Attendre ' + valeur + ' ms', navigate: 'Aller à ' + valeur }[kind];
      return { uid: newUid(), kind, cible, valeur, libelle, label: libelle || auto, enabled: true };
    });
    steps = steps.concat(generated); await saveSteps();
    const lines = [(p.titre || 'Scénario') + ' — ' + generated.length + ' étape(s) ajoutée(s) :', ...generated.map((s, i) => `${i + 1}. ${s.label}`), ...(Array.isArray(p.a_preciser) ? p.a_preciser : []).map(x => '⚠ à préciser : ' + x)];
    $('planOut').textContent = lines.join('\n');
    await chrome.storage.local.set({ smokePlan: { ...p, source: txt, at: new Date().toISOString() } });
  } catch (e) { $('planOut').textContent = '❌ ' + e.message; }
  finally { $('toPlan').disabled = false; }
};

$('export').onclick = async () => {
  const { smokeRun } = await chrome.storage.local.get('smokeRun');
  if (!smokeRun) { $('status').textContent = 'Aucun parcours à exporter : lance d’abord le parcours smoke.'; return; }
  const scenario = smokeRun.plan || (window.__SMOKE__ && window.__SMOKE__.SCENARIO) || [];
  const out = smokeExport(smokeRun, $('fmt').value, scenario);
  const blob = new Blob([out.text], { type: out.mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = out.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
};

$('opts').onclick = (e) => { e.preventDefault(); chrome.runtime.openOptionsPage(); };

// L'id de fenêtre et l'onglet sont récupérés à l'avance : l'ouverture doit être appelée directement dans le clic.
let winId = null, tabId = null;
chrome.windows.getCurrent().then(w => { winId = w.id; });
chrome.tabs.query({ active: true, currentWindow: true }).then(([t]) => { tabId = t && t.id; });
/** Ouvre le panneau latéral immédiatement (doit être appelé dans le clic, sans await avant). Renvoie une promesse. */
function openPanelNow() {
  try {
    if (chrome.sidePanel && chrome.sidePanel.open) return chrome.sidePanel.open({ windowId: winId }).catch(() => {});
    const ff = globalThis.browser && browser.sidebarAction;
    if (ff && ff.open) return ff.open().catch(() => {});
  } catch (_) { /* pas de panneau latéral */ }
  return null;
}
$('chat').onclick = () => {
  // Chrome / Edge / Brave : panneau latéral · Firefox : barre latérale · autres (Opera, Safari…) : fenêtre à côté du site
  const p = openPanelNow();
  if (p) { p.then(() => window.close()); return; }
  // Navigateur sans panneau latéral : pas de nouvelle fenêtre, on ouvre le module dans un onglet
  chrome.tabs.create({ url: chrome.runtime.getURL('sidepanel.html') + (tabId ? '?tab=' + tabId : '') }).then(() => window.close());
};
// 📌 Épingler l'agent à l'onglet actif : le panneau travaille sur cet onglet même si tu en regardes un autre
async function refreshPin() {
  const b = $('pinTab'); if (!b) return;
  const { panelPin } = await chrome.storage.local.get('panelPin');
  let alive = null; if (panelPin && panelPin.tabId != null) { try { alive = await chrome.tabs.get(panelPin.tabId); } catch (_) { alive = null; } }
  b.textContent = alive ? (alive.id === tabId ? '📌 Épinglé à cet onglet — désépingler' : '📌 Épingler à cet onglet (épinglé ailleurs : « ' + String(alive.title || '').slice(0, 24) + ' »)') : '📌 Épingler l’agent à cet onglet';
  b.dataset.pinned = alive && alive.id === tabId ? '1' : '';
}
if ($('pinTab')) {
  $('pinTab').onclick = () => {
    const unpin = $('pinTab').dataset.pinned === '1';
    if (!unpin) openPanelNow(); // dans le geste : le panneau s'ouvre sur l'onglet épinglé
    chrome.tabs.query({ active: true, currentWindow: true }).then(async ([t]) => {
      if (!t) return;
      if (!unpin && !/^(https?|file):/i.test(t.url || '')) { $('status').textContent = '📌 Ouvre d’abord la page du site à tester.'; return; }
      if (unpin) await chrome.storage.local.remove('panelPin');
      else await chrome.storage.local.set({ panelPin: { tabId: t.id, winId: t.windowId, title: t.title || '', url: t.url || '', only: false, at: Date.now() } });
      await refreshPin(); $('status').textContent = unpin ? '📌 Agent désépinglé.' : '📌 Agent épinglé à cet onglet.';
    });
  };
  setTimeout(refreshPin, 50);
}
$('alm') && ($('alm').onclick = (e) => { e.preventDefault(); chrome.tabs.create({ url: chrome.runtime.getURL('qa-alm.html') }); window.close(); });
$('guide') && ($('guide').onclick = (e) => { e.preventDefault(); chrome.tabs.create({ url: chrome.runtime.getURL('guide.html') }); window.close(); });
// Module « Aide » masqué par l'administratrice : on cache le lien
if (typeof moduleOn === 'function' && $('guide')) moduleOn('aide').then(on => { if (!on) $('guide').style.display = 'none'; });

// Version de l’agent affichée dans le popup
try { const vp = document.getElementById('verPop'); if (vp) vp.textContent = 'v' + chrome.runtime.getManifest().version; } catch (_) { /* hors extension */ }
