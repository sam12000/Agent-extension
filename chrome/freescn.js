// 🗂 Ajouter un scénario libre (plan validé ou exécution passée) à la liste des scénarios enregistrés.

/** Plan libre (+ exécution éventuelle) → cas de test prêt à être rejoué. Les étapes ajustées pendant l'exécution sont reprises telles qu'ajustées. */
function planToCase(p, runRes) {
  const steps = p.steps.map((s, i) => {
    const m = runRes && runRes.steps && runRes.steps[i] && runRes.steps[i].modified;
    const o = { action: String(m ? m.after.action : (s.src ?? s.action) || '').trim(), expected: String(m ? m.after.expected : (s.srcExpected ?? s.expected) || '').trim() || 'L’étape se déroule sans erreur' };
    if (s.site) o.site = s.site; if (s.squad) o.squad = s.squad; if (s.hint) o.hint = s.hint;
    if (s.tab) { o.tab = s.tab; if (s.tabUrl) o.tabUrl = s.tabUrl; if (s.tabSwitch) o.tabSwitch = true; } // 🪟 multi-onglets
    return o;
  }).filter(s => s.action);
  const tc = { id: 'TC-LIB-' + Date.now().toString(36).toUpperCase().slice(-4), storyKey: p.jiraKey || null, title: String(p.title || 'Scénario libre').replace(/^TC-[\w-]+ — /, ''), criteria: [], type: 'Nominal', priority: 'P2',
    preconditions: p.preconditions || '', data: '', startUrl: p.startUrl || (runRes && runRes.startUrl) || '', automatable: true, status: 'validated', source: p.multiTab ? 'multi-onglets' : 'libre', steps };
  if (runRes && runRes.verdict === 'PASS') { try { const b = buildReplay(runRes); if (b && b.length === steps.length) tc.replay = { hash: stepsHash(tc), steps: b, at: runRes.finishedAt || new Date().toISOString() }; } catch (_) { /* rejeu facultatif */ } }
  return tc;
}

/** Enregistre le plan comme nouveau scénario, ou comme cas supplémentaire d'un scénario existant (nouvelle version). */
async function addPlanToScenarios(p, runRes, { name, targetId } = {}) {
  const tc = planToCase(p, runRes);
  if (!tc.steps.length) throw new Error('le plan ne contient aucune étape');
  const ag = await getActiveAgent();
  if (targetId) {
    const sc = await getScenario(targetId); if (!sc) throw new Error('scénario introuvable');
    const suite = JSON.parse(JSON.stringify(sc.suite)); const ids = new Set((suite.testCases || []).map(t => t.id));
    while (ids.has(tc.id)) tc.id += 'x';
    suite.testCases.push(tc); if (p.jiraKey && !(suite.stories || []).some(x => x.key === p.jiraKey)) (suite.stories = suite.stories || []).push({ key: p.jiraKey, summary: p.jiraSummary || '' });
    return { sc: await saveScenario({ id: sc.id, suite, agentId: sc.agentId }), tc, appended: true };
  }
  const suite = normalizeSuite({ stories: p.jiraKey ? [{ key: p.jiraKey, summary: p.jiraSummary || '' }] : [], testCases: [tc], request: 'Scénario libre' });
  suite.agent = { id: ag.id, name: ag.name, icon: ag.icon, kind: ag.kind }; suite.source = 'libre';
  return { sc: await saveScenario({ name: (name || tc.title || 'Scénario libre').trim().slice(0, 100), suite, agentId: ag.id }), tc, appended: false };
}

/** Petit formulaire (nom + destination + bouton) ajouté dans une carte de plan ou de résultat. */
async function scenarioAddForm(host, p, runRes) {
  if (host.querySelector('[data-sf]')) return;
  const scns = await getScenarios();
  const ok = runRes && runRes.verdict === 'PASS';
  const box = document.createElement('div'); box.dataset.sf = '1'; box.style.cssText = 'margin-top:8px;border-top:1px dashed var(--bd);padding-top:6px';
  box.innerHTML = `<div style="font-weight:600">🗂 Ajouter aux scénarios enregistrés</div>
    <div class="meta">${runRes ? (ok ? '✅ Exécution réussie : le rejeu sans IA sera mémorisé.' : '⚠ Exécution non réussie : le scénario est ajouté tel que tu l’as validé (à corriger ensuite dans ✏ Modifier).') : 'Plan validé sans exécution : le scénario est ajouté « prêt » ; il sera exécuté au premier rejeu.'}</div>
    <label>Destination<select data-sf="target"><option value="">➕ Nouveau scénario</option>${scns.map(s => `<option value="${esc(s.id)}">Ajouter comme cas à « ${esc(s.name)} » (v${s.version || 1})</option>`).join('')}</select></label>
    <label data-sf="namerow">Nom du scénario<input data-sf="name" value="${esc(String(p.title || '').replace(/^TC-[\w-]+ — /, ''))}"></label>
    <div class="acts"><button class="primary" data-sf="go">${runRes && !ok ? '✅ Valider et ajouter' : '➕ Ajouter à la liste'}</button><button data-sf="cancel">Annuler</button></div><div class="meta" data-sf="st"></div>`;
  host.appendChild(box);
  const q = (k) => box.querySelector(`[data-sf=${k}]`);
  q('target').onchange = () => { q('namerow').hidden = !!q('target').value; };
  q('cancel').onclick = () => box.remove();
  q('go').onclick = async () => {
    q('go').disabled = true;
    try {
      const r = await addPlanToScenarios(p, runRes, { name: q('name').value, targetId: q('target').value });
      q('st').textContent = `✔ ${r.appended ? 'Cas ajouté au scénario' : 'Scénario enregistré'} « ${r.sc.name} » (v${r.sc.version}) : retrouve-le dans 🗂 Scénarios.`;
      add('sys', `🗂 ${r.appended ? 'Cas ajouté au scénario' : 'Scénario libre enregistré'} « ${r.sc.name} » (v${r.sc.version}) — liste 🗂 Scénarios.`);
      q('cancel').hidden = true;
    } catch (e) { q('st').textContent = '❌ ' + e.message; q('go').disabled = false; }
  };
}
