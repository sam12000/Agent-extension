// QA-ALM → 🔗 Construction E2E : composer un parcours bout en bout à partir de blocs (cas) de plusieurs squads,
// avec les mêmes options de création que les modules du panneau (cas du plan, scénario sauvegardé, génération libre
// par texte, ticket Jira, saisie), puis l'exécuter dans l'agent (un seul cas enchaîné, même onglet) ou l'enregistrer
// dans le plan (dossier « Parcours E2E ») pour le Lab. Données : P.e2e = [{ id, name, desc, blocs: [{ title, squad, url, pre, data, steps }] }].

let e2eCur = null; // id du parcours ouvert
const e2eList = () => (P.e2e = Array.isArray(P.e2e) ? P.e2e : []);
async function e2eSquads() { try { return (await getAgentsConfig()).agents.filter(a => a.kind !== 'orchestrator'); } catch (_) { return []; } }
const e2eSquadName = (sq, id) => { const a = sq.find(x => x.id === id); return a ? `${a.icon || ''} ${a.name}` : (id ? id : '— sans squad'); };

async function e2eRender() {
  const sq = await e2eSquads();
  const l = e2eList();
  $('e2eList').innerHTML = l.length ? l.map(p => `<div class="node${p.id === e2eCur ? ' sel' : ''}" data-e2eopen="${esc(p.id)}" style="padding:6px;border-radius:8px;cursor:pointer"><b>${esc(p.name)}</b> <span class="tag">${p.blocs.length} bloc(s) · ${p.blocs.reduce((n, b) => n + b.steps.length, 0)} étape(s)</span><div class="sub" style="margin:2px 0 0">${[...new Set(p.blocs.map(b => e2eSquadName(sq, b.squad)))].map(esc).join(' → ')}</div></div>`).join('')
    : '<div class="sub">Aucun parcours. ➕ Crée le premier.</div>';
  const p = l.find(x => x.id === e2eCur);
  if (!p) { $('e2eEdit').innerHTML = '<div class="sub">Crée ou ouvre un parcours.</div>'; return; }
  const opts = sq.map(a => `<option value="${esc(a.id)}">${esc(a.icon || '')} ${esc(a.name)}</option>`).join('');
  $('e2eEdit').innerHTML = `<div class="row"><input id="e2eName" value="${esc(p.name)}" placeholder="Nom du parcours" style="font-weight:700"><button class="ko" id="e2eDel" type="button">🗑</button></div>
    <label>Description / objectif<textarea id="e2eDesc" rows="2" placeholder="Ex. : un client commande en drive avec un code promo, puis la commande apparaît dans le back-office">${esc(p.desc || '')}</textarea></label>
    <fieldset class="fmt"><b>➕ Ajouter un bloc — options de création</b>
      <div class="row" id="e2eSrcBar"><button type="button" data-e2esrc="plan">📋 Cas du plan</button><button type="button" class="ghost" data-e2esrc="scn">🗂 Scénario sauvegardé</button><button type="button" class="ghost" data-e2esrc="free">✍ Génération libre (texte)</button><button type="button" class="ghost" data-e2esrc="jira">🔗 Ticket Jira</button><button type="button" class="ghost" data-e2esrc="manual">✏ Saisie</button></div>
      <label>Squad du bloc<select id="e2eSquad"><option value="">— sans squad</option>${opts}</select></label>
      <div data-e2epane="plan"><input id="e2ePlanQ" placeholder="🔎 Rechercher un cas du plan (titre, id)"><select id="e2ePlanSel" size="6"></select><div class="row"><button type="button" id="e2eAddPlan">➕ Ajouter ce cas</button></div></div>
      <div data-e2epane="scn" class="hide"><select id="e2eScnSel"></select><div class="row"><button type="button" id="e2eAddScn">➕ Ajouter les cas du scénario</button></div></div>
      <div data-e2epane="free" class="hide"><textarea id="e2eFree" rows="3" placeholder="Décris l’étape du parcours : ex. « dans le back-office, retrouver la commande du client et vérifier son statut Payée »"></textarea><div class="row"><button type="button" id="e2eGenFree">✍ Générer le bloc</button></div></div>
      <div data-e2epane="jira" class="hide"><input id="e2eJiraKey" placeholder="Clé du ticket (ex. ECOM-123)"><div class="row"><button type="button" id="e2eGenJira">🔗 Générer le bloc depuis le ticket</button></div></div>
      <div data-e2epane="manual" class="hide"><input id="e2eManTitle" placeholder="Titre du bloc"><input id="e2eManUrl" placeholder="Adresse de départ (facultatif)"><textarea id="e2eManSteps" rows="4" placeholder="Une étape par ligne : action => résultat attendu"></textarea><div class="row"><button type="button" id="e2eAddMan">➕ Ajouter le bloc</button></div></div>
      <div class="msg" id="e2eMsg"></div>
    </fieldset>
    <b>Blocs du parcours (exécutés dans cet ordre)</b>
    <div id="e2eBlocs">${p.blocs.length ? p.blocs.map((b, i) => `<div class="blk" style="border-left-color:#7c3aed"><div class="row" style="margin:0;justify-content:space-between"><span><b>${i + 1}. ${esc(b.title)}</b> <span class="tag">${esc(e2eSquadName(sq, b.squad))}</span> <span class="tag">${b.steps.length} étape(s)</span>${b.src ? ` <span class="tag">${esc(b.src)}</span>` : ''}</span>
      <span><button type="button" class="ghost" data-e2eup="${i}" ${i ? '' : 'disabled'}>↑</button><button type="button" class="ghost" data-e2edown="${i}" ${i < p.blocs.length - 1 ? '' : 'disabled'}>↓</button><button type="button" class="ghost" data-e2eedit="${i}">✏</button><button type="button" class="ko" data-e2erm="${i}">✕</button></span></div>
      <details><summary class="sub" style="cursor:pointer">Étapes</summary><ol class="qa-steps">${b.steps.map(s => `<li>${esc(s.action)}${s.expected ? ` <span class="exp">→ ${esc(s.expected)}</span>` : ''}</li>`).join('')}</ol></details>
      <div data-e2eeditbox="${i}"></div></div>`).join('') : '<div class="sub">Aucun bloc : ajoute-en avec les options ci-dessus.</div>'}</div>
    <div class="row"><button class="ok" id="e2eRun" type="button" ${p.blocs.length ? '' : 'disabled'}>▶ Exécuter dans l’agent</button><button id="e2eToPlan" type="button" ${p.blocs.length ? '' : 'disabled'}>💾 Enregistrer dans le plan (Lab)</button><button class="ghost" id="e2eSave" type="button">💾 Enregistrer le parcours</button></div>
    <div class="row"><button class="ghost" id="e2eExp" type="button" ${p.blocs.length ? '' : 'disabled'} title="Fichier au format des scénarios : réimportable ici ou dans 🗂 Scénarios du panneau">⬇ Exporter en scénario (.json)</button><button class="ghost" id="e2eToScn" type="button" ${p.blocs.length ? '' : 'disabled'} title="Ajoute (ou met à jour) le parcours dans 🗂 Scénarios du panneau : rejouable et programmable">🗂 Enregistrer dans les Scénarios du panneau</button></div>
    <div class="msg" id="e2eRunMsg"></div>`;
  e2eWire(p);
}
function e2eMergedCase(p) {
  const first = p.blocs.find(b => b.url) || {};
  const steps = [];
  p.blocs.forEach((b, i) => b.steps.forEach((s, k) => steps.push({ action: (k === 0 ? `[Bloc ${i + 1} — ${b.title}${b.squad ? ' · ' + b.squad : ''}] ` : '') + s.action, expected: s.expected || '' })));
  return { id: 'E2E-' + p.id.slice(-6).toUpperCase(), req: null, title: `[E2E] ${p.name}`, prio: 'P1', type: 'Nominal', owner: '', auto: true,
    pre: [p.desc, ...p.blocs.map(b => b.pre).filter(Boolean)].filter(Boolean).join('\n'), data: p.blocs.map(b => b.data).filter(Boolean).join('\n'), url: first.url || '', steps, squad: '' };
}
function e2eTcToBloc(tc, squad, src) {
  return { title: tc.title || 'Bloc', squad: squad || tc.squad || '', url: tc.startUrl || tc.url || '', pre: tc.preconditions || tc.pre || '', data: tc.data || '', src,
    steps: (tc.steps || []).map(s => ({ action: s.action || '', expected: s.expected || '' })).filter(s => s.action) };
}
async function e2eGenerate(text, fromJira) {
  const sys = await designSystem(fromJira, text);
  const raw = await callLLM(sys + '\n\nCONSIGNE : génère directement les cas (au plus 2), sans poser de question ; écris tes hypothèses dans les préconditions. Ce cas est UN BLOC d’un parcours E2E multi-squads : il commence là où le bloc précédent s’arrête.', [{ role: 'user', content: text }], { maxTokens: 6000 });
  const res = parseJSON(raw) || {};
  const tcs = (res.testCases || []).filter(t => t.steps && t.steps.length);
  if (!tcs.length) throw new Error('l’IA n’a pas produit d’étapes' + (res.reply ? ' : « ' + String(res.reply).slice(0, 160) + ' »' : ''));
  return tcs;
}
function e2eWire(p) {
  const msg = (t) => { $('e2eMsg').textContent = t; };
  const sqSel = () => $('e2eSquad').value;
  const persist = async () => { p.name = $('e2eName').value.trim() || p.name; p.desc = $('e2eDesc').value.trim(); await save(); };
  // panneaux de création
  document.querySelectorAll('[data-e2esrc]').forEach(b => { b.onclick = () => { document.querySelectorAll('[data-e2esrc]').forEach(x => x.className = x === b ? '' : 'ghost'); document.querySelectorAll('[data-e2epane]').forEach(x => x.classList.toggle('hide', x.dataset.e2epane !== b.dataset.e2esrc)); }; });
  const fillPlan = () => { const kw = $('e2ePlanQ').value.trim().toLowerCase(); $('e2ePlanSel').innerHTML = P.cases.filter(c => c.steps && c.steps.length && (!kw || (c.id + ' ' + c.title).toLowerCase().includes(kw))).slice(0, 200).map(c => `<option value="${esc(c.id)}">${esc(c.id)} — ${esc(c.title)}${c.squad ? ' · ' + esc(c.squad) : ''}</option>`).join(''); };
  fillPlan(); $('e2ePlanQ').oninput = fillPlan;
  (typeof getScenarios === 'function' ? getScenarios() : Promise.resolve([])).then(l => { $('e2eScnSel').innerHTML = l.length ? l.map(s => `<option value="${esc(s.id)}">${esc(s.name)} (v${s.version || 1})</option>`).join('') : '<option value="">Aucun scénario sauvegardé</option>'; }).catch(() => {});
  const addBlocs = async (bl, label) => { bl = bl.filter(b => b.steps.length); if (!bl.length) { msg('⚠ Rien à ajouter (aucune étape).'); return; } p.blocs.push(...bl); await persist(); await e2eRender(); $('e2eMsg').textContent = `✔ ${bl.length} bloc(s) ajouté(s) (${label}).`; };
  $('e2eAddPlan').onclick = async () => { const c = P.cases.find(x => x.id === $('e2ePlanSel').value); if (!c) { msg('⚠ Choisis un cas du plan.'); return; } await addBlocs([{ title: c.title, squad: sqSel() || c.squad || '', url: c.url || '', pre: c.pre || '', data: c.data || '', src: 'plan ' + c.id, steps: (c.steps || []).map(s => ({ action: s.action, expected: s.expected })) }], 'cas du plan'); };
  $('e2eAddScn').onclick = async () => { const id = $('e2eScnSel').value; const sc = id && await getScenario(id); if (!sc) { msg('⚠ Choisis un scénario.'); return; } await addBlocs((sc.suite.testCases || []).map(t => e2eTcToBloc(t, sqSel(), 'scénario ' + sc.name)), 'scénario'); };
  $('e2eGenFree').onclick = async (ev) => { const t = $('e2eFree').value.trim(); if (!t) { msg('⚠ Décris d’abord le bloc.'); return; } ev.target.disabled = true; msg('✍ L’IA rédige le bloc…');
    try { const ctx = p.blocs.length ? `\nBloc précédent : ${p.blocs[p.blocs.length - 1].title}` : ''; await addBlocs((await e2eGenerate(`Parcours E2E « ${p.name} »${p.desc ? ' : ' + p.desc : ''}${ctx}\nBloc à rédiger : ${t}`, false)).map(tc => e2eTcToBloc(tc, sqSel(), 'texte libre')), 'génération libre'); $('e2eFree').value = ''; }
    catch (e) { msg('❌ ' + e.message); } finally { ev.target.disabled = false; } };
  $('e2eGenJira').onclick = async (ev) => { const k = $('e2eJiraKey').value.trim().toUpperCase(); if (!/^[A-Z][A-Z0-9_]+-\d+$/.test(k)) { msg('⚠ Clé Jira invalide (ex. ECOM-123).'); return; } ev.target.disabled = true; msg('🔗 Lecture du ticket ' + k + ' et rédaction du bloc…');
    try { const s = await fetchStory(k); await addBlocs((await e2eGenerate(`Parcours E2E « ${p.name} » — bloc tiré du ticket :\n${storyToPrompt(s)}`, true)).map(tc => e2eTcToBloc({ ...tc, storyKey: k }, sqSel(), 'Jira ' + k)), 'ticket ' + k); }
    catch (e) { msg('❌ ' + e.message); } finally { ev.target.disabled = false; } };
  $('e2eAddMan').onclick = async () => { const steps = $('e2eManSteps').value.split('\n').map(l => l.trim()).filter(Boolean).map(l => { const [a, e] = l.split(/\s*=>\s*/); return { action: a, expected: e || '' }; }); if (!steps.length) { msg('⚠ Écris au moins une étape.'); return; } await addBlocs([{ title: $('e2eManTitle').value.trim() || 'Bloc saisi', squad: sqSel(), url: $('e2eManUrl').value.trim(), pre: '', data: '', src: 'saisie', steps }], 'saisie'); };
  // blocs : ordre, modification, suppression
  $('e2eBlocs').onclick = async (ev) => {
    const b = ev.target.closest('button'); if (!b) return;
    if (b.dataset.e2eup) { const i = +b.dataset.e2eup; [p.blocs[i - 1], p.blocs[i]] = [p.blocs[i], p.blocs[i - 1]]; await persist(); return e2eRender(); }
    if (b.dataset.e2edown) { const i = +b.dataset.e2edown; [p.blocs[i + 1], p.blocs[i]] = [p.blocs[i], p.blocs[i + 1]]; await persist(); return e2eRender(); }
    if (b.dataset.e2erm) { p.blocs.splice(+b.dataset.e2erm, 1); await persist(); return e2eRender(); }
    if (b.dataset.e2eedit) { const i = +b.dataset.e2eedit, bl = p.blocs[i], box = document.querySelector(`[data-e2eeditbox="${i}"]`);
      box.innerHTML = `<input data-eb="t" value="${esc(bl.title)}"><input data-eb="u" value="${esc(bl.url || '')}" placeholder="Adresse de départ"><textarea data-eb="s" rows="5">${esc(bl.steps.map(s => s.action + (s.expected ? ' => ' + s.expected : '')).join('\n'))}</textarea><div class="row"><button type="button" data-e2eok="${i}">✔ Valider</button></div>`; return; }
    if (b.dataset.e2eok) { const i = +b.dataset.e2eok, box = document.querySelector(`[data-e2eeditbox="${i}"]`), bl = p.blocs[i];
      bl.title = box.querySelector('[data-eb=t]').value.trim() || bl.title; bl.url = box.querySelector('[data-eb=u]').value.trim();
      bl.steps = box.querySelector('[data-eb=s]').value.split('\n').map(l => l.trim()).filter(Boolean).map(l => { const [a, e] = l.split(/\s*=>\s*/); return { action: a, expected: e || '' }; });
      await persist(); return e2eRender(); }
  };
  $('e2eName').onchange = persist; $('e2eDesc').onchange = persist;
  $('e2eSave').onclick = async () => { await persist(); await e2eRender(); $('e2eRunMsg').textContent = '✔ Parcours enregistré.'; };
  $('e2eDel').onclick = async () => { if (!confirm(`Supprimer le parcours « ${p.name} » ?`)) return; P.e2e = e2eList().filter(x => x.id !== p.id); e2eCur = null; await save(); e2eRender(); };
  $('e2eRun').onclick = async () => { await persist(); await runInAgent([e2eMergedCase(p)]); $('e2eRunMsg').textContent = `▶ Parcours « ${p.name} » envoyé à l’agent : ${p.blocs.length} bloc(s), ${p.blocs.reduce((n, b) => n + b.steps.length, 0)} étape(s), exécutés à la suite dans l’onglet actif.`; };
  $('e2eExp').onclick = async () => { await persist(); e2eDownload([p], 'parcours-e2e-' + (p.name || 'e2e').toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40)); $('e2eRunMsg').textContent = '⬇ Parcours exporté au format des scénarios.'; };
  $('e2eToScn').onclick = async () => {
    await persist();
    const sc = await saveScenario({ id: p.scnId || null, name: '[E2E] ' + p.name, description: p.desc || '', suite: e2eScenarioOf(p).suite });
    const all = await getScenarios(); const me = all.find(x => x.id === sc.id); if (me) { me.e2e = e2eMeta(p); await setScenarios(all); }
    p.scnId = sc.id; await save();
    $('e2eRunMsg').textContent = `🗂 Parcours ${p.scnId === sc.id && sc.version > 1 ? 'mis à jour' : 'ajouté'} dans les Scénarios du panneau : « ${sc.name} » (v${sc.version}).`;
  };
  $('e2eToPlan').onclick = async () => {
    await persist();
    let f = P.folders.find(x => x.name === 'Parcours E2E'); if (!f) { f = { id: uid('f'), name: 'Parcours E2E' }; P.folders.push(f); }
    let r = P.reqs.find(x => x.folder === f.id && x.summary === p.name);
    if (!r) { r = { id: uid('r'), folder: f.id, key: '', summary: p.name, text: p.desc || '' }; P.reqs.push(r); }
    const m = e2eMergedCase(p); const ex = P.cases.find(c => c.req === r.id && c.e2eId === p.id);
    const c = { ...m, id: ex ? ex.id : nextId('ALM', P.cases), req: r.id, origin: 'E2E', source: 'Construction E2E', status: ex ? ex.status : 'Non exécuté', comment: '', lastRun: '', e2eId: p.id };
    if (ex) Object.assign(ex, c); else P.cases.push(c);
    await save(); if (typeof renderTree === 'function') renderTree();
    $('e2eRunMsg').textContent = `💾 ${ex ? 'Mis à jour' : 'Ajouté'} dans le plan : dossier « Parcours E2E » → ${c.id} (utilisable dans le Lab).`;
  };
}
$('e2eNew').onclick = async () => { const p = { id: uid('e2e'), name: 'Nouveau parcours E2E', desc: '', blocs: [] }; e2eList().push(p); e2eCur = p.id; await save(); e2eRender(); };
$('e2eList').onclick = (ev) => { const n = ev.target.closest('[data-e2eopen]'); if (!n) return; e2eCur = n.dataset.e2eopen; e2eRender(); };

// ---------- Import / export des parcours au format des scénarios (« qa-agent-scenarios ») ----------
// Un parcours exporté = un scénario dont le cas unique enchaîne les blocs (rejouable tel quel dans le panneau),
// avec les blocs d'origine dans « e2e » pour le réimport fidèle. Un scénario ordinaire importé : chaque cas devient un bloc.
const e2eMeta = (p) => ({ name: p.name, desc: p.desc || '', blocs: p.blocs });
function e2eScenarioOf(p) {
  const m = e2eMergedCase(p);
  const tc = { id: m.id, storyKey: null, title: m.title, criteria: [], type: 'Nominal', priority: 'P1', preconditions: m.pre, data: m.data, startUrl: m.url, steps: m.steps, status: 'validated', automatable: true, source: 'QA-ALM · Construction E2E' };
  return { id: p.scnId || ('SCN-E2E-' + p.id.slice(-8).toUpperCase()), name: '[E2E] ' + p.name, description: p.desc || '', version: 1, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
    suite: { stories: [], testCases: [tc] }, schedule: { type: 'none', enabled: false }, e2e: e2eMeta(p) };
}
function e2eDownload(list, name) {
  const data = { format: 'qa-agent-scenarios', version: 1, exportedAt: new Date().toISOString(), source: 'QA-ALM Construction E2E', scenarios: list.map(e2eScenarioOf) };
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })); a.download = name + '.json'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
async function e2eImportFile(file) {
  const d = JSON.parse(await file.text());
  const inc = Array.isArray(d) ? d : Array.isArray(d.scenarios) ? d.scenarios : (d && d.suite ? [d] : null);
  if (!inc || !inc.length) throw new Error('fichier invalide : un export de scénarios (🗂 Scénarios ou Construction E2E) est attendu');
  const l = e2eList(); let n = 0, upd = 0;
  for (const sc of inc) {
    if (!sc) continue;
    const blocs = sc.e2e && Array.isArray(sc.e2e.blocs) && sc.e2e.blocs.length ? sc.e2e.blocs.map(b => ({ title: b.title || 'Bloc', squad: b.squad || '', url: b.url || '', pre: b.pre || '', data: b.data || '', src: b.src || 'import', steps: (b.steps || []).map(s => ({ action: String(s.action || ''), expected: String(s.expected || '') })).filter(s => s.action) }))
      : ((sc.suite && sc.suite.testCases) || []).map(t => e2eTcToBloc(t, '', 'scénario ' + (sc.name || sc.id || '')));
    if (!blocs.some(b => b.steps.length)) continue;
    const name = (sc.e2e && sc.e2e.name) || String(sc.name || 'Parcours importé').replace(/^\[E2E\]\s*/, '');
    const ex = l.find(x => x.name === name);
    if (ex) { ex.blocs = blocs.filter(b => b.steps.length); ex.desc = (sc.e2e && sc.e2e.desc) || sc.description || ex.desc; upd++; }
    else { l.push({ id: uid('e2e'), name, desc: (sc.e2e && sc.e2e.desc) || sc.description || '', blocs: blocs.filter(b => b.steps.length) }); n++; }
  }
  if (!n && !upd) throw new Error('aucun scénario avec des étapes dans ce fichier');
  await save();
  return { n, upd };
}
$('e2eImp').onclick = () => $('e2eImpFile').click();
$('e2eImpFile').onchange = async (ev) => {
  const f = ev.target.files[0]; ev.target.value = ''; if (!f) return;
  try { const r = await e2eImportFile(f); $('e2eIoMsg').textContent = `⬆ ${r.n} parcours importé(s)${r.upd ? `, ${r.upd} mis à jour (même nom)` : ''}.`; e2eRender(); }
  catch (e) { $('e2eIoMsg').textContent = '❌ Import : ' + e.message; }
};
$('e2eExpAll').onclick = () => { const l = e2eList().filter(p => p.blocs.length); if (!l.length) { $('e2eIoMsg').textContent = 'Aucun parcours avec des blocs à exporter.'; return; } e2eDownload(l, 'parcours-e2e-' + new Date().toISOString().slice(0, 10)); $('e2eIoMsg').textContent = `⬇ ${l.length} parcours exporté(s) au format des scénarios.`; };
