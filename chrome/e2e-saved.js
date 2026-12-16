// 📼 Parcours E2E construits depuis les scénarios et tests ENREGISTRÉS (bloc ajouté à la carte 🔗 Test E2E).
// • chaque scénario enregistré peut être coché comme « Étape » du parcours ou comme « Prérequis » (joué en premier, une seule fois) ;
// • « Toujours prérequis » mémorise le rôle dans le scénario (champ isPrereq) : il est alors proposé d'office en prérequis ;
// • les prérequis propres d'un scénario (prerequisiteId) sont ajoutés automatiquement, sans doublon : un prérequis déjà joué n'est JAMAIS rejoué ;
// • le parcours composé est ensuite relu / modifié / enregistré comme n'importe quel parcours E2E (nouveau scénario réutilisable).
// Aucune étape n'est inventée : seules les étapes enregistrées sont reprises, dans l'ordre choisi.

/** Cas retenus d'un scénario : les validés s'il y en a, sinon tous (hors rejetés). */
function e2eSavedCases(sc) {
  const all = ((sc && sc.suite && sc.suite.testCases) || []).filter(t => t && Array.isArray(t.steps) && t.steps.length && t.status !== 'rejected' && t.automatable !== false);
  const val = all.filter(t => t.status === 'validated');
  return val.length ? val : all;
}
const e2eSavedEsc = (s) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/** Mémorise (ou retire) le rôle « toujours prérequis » d'un scénario. */
async function setScenarioPrereqFlag(id, on) {
  const list = await getScenarios(); const sc = list.find(x => x.id === id); if (!sc) return null;
  sc.isPrereq = !!on; await setScenarios(list); return sc;
}

/**
 * Parties à ajouter au parcours : { pre: [...], post: [...] } au format de e2eCompose ({ agent:{id,name}, labels, steps }).
 * `picks` : [{ id, role:'pre'|'step' }] dans l'ordre choisi. Pure : testable sans DOM.
 */
function e2eSavedParts(picks, scenarios) {
  const byId = new Map(scenarios.map(s => [s.id, s]));
  const seen = new Set(), pre = [], post = [];
  const partOf = (sc, role) => {
    const cases = e2eSavedCases(sc);
    return { agent: { id: 'scn-' + sc.id, name: '📼 ' + sc.name, kind: 'saved' }, labels: cases.map(t => t.title), role,
      steps: cases.flatMap(t => { const rp = typeof pwsValidReplay === 'function' ? pwsValidReplay(t) : null; return (t.steps || []).map((s, i) => ({ ...s, action: s.action, expected: s.expected, site: s.site || 'front', squad: sc.name, rp: s.rp || (rp ? rp[i] : undefined) })); }) };
  };
  const addPre = (sc, depth = 0) => {   // prérequis du prérequis d'abord (profondeur limitée : pas de boucle)
    if (!sc || seen.has(sc.id) || depth > 4) return; seen.add(sc.id);
    if (sc.prerequisiteId) addPre(byId.get(sc.prerequisiteId), depth + 1);
    const p = partOf(sc, 'pre'); if (p.steps.length) pre.push(p);
  };
  // les prérequis cochés d'abord, puis les prérequis propres des étapes, puis les étapes
  picks.filter(p => p.role === 'pre').forEach(p => addPre(byId.get(p.id)));
  picks.filter(p => p.role !== 'pre').forEach(p => { const sc = byId.get(p.id); if (sc && sc.prerequisiteId) addPre(byId.get(sc.prerequisiteId), 1); });
  picks.filter(p => p.role !== 'pre').forEach(p => { const sc = byId.get(p.id); if (!sc || seen.has(sc.id)) return; seen.add(sc.id); const part = partOf(sc, 'step'); if (part.steps.length) post.push(part); });
  return { pre, post };
}

/** Insère le bloc dans la carte E2E ; retourne { parts(), snapshot(), restore(saved) }. */
async function e2eSavedMount(card, q) {
  const host = card.querySelector('[data-e2e-saved]'); if (!host) return null;
  let scns = (await getScenarios()).filter(sc => e2eSavedCases(sc).length);
  const scnSel = q('[data-e2e=scn]');
  const state = new Map();   // id → { on, role }
  scns.forEach(sc => state.set(sc.id, { on: !!sc.isPrereq, role: sc.isPrereq ? 'pre' : 'step' }));
  let order = scns.map(s => s.id);
  const draw = () => {
    host.innerHTML = scns.length ? `<fieldset style="border:1px solid var(--bd);border-radius:8px;padding:6px 10px;margin:8px 0"><legend><b>📼 Scénarios et tests enregistrés</b></legend>
      <div class="meta">Ajoute au parcours des scénarios déjà enregistrés. <b>Prérequis</b> = joué en premier et une seule fois (connexion, panier garni…). <b>Étape</b> = joué à la suite des squads cochées. Rien n’est rejoué en double.</div>
      <div data-sv-list>${order.map(id => { const sc = scns.find(s => s.id === id), s = state.get(id); const nsteps = e2eSavedCases(sc).reduce((n, t) => n + t.steps.length, 0);
        return `<div data-svrow="${e2eSavedEsc(id)}" style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;border-bottom:1px dashed var(--bd);padding:3px 0">
          <label style="display:flex;gap:6px;align-items:center;font-weight:400;flex:1;min-width:150px"><input type="checkbox" data-sv="on" style="width:auto" ${s.on ? 'checked' : ''}> <span>${e2eSavedEsc(sc.name)} <span class="meta">v${sc.version || 1} · ${nsteps} étape(s)${sc.prerequisiteId ? ' · a un prérequis' : ''}</span></span></label>
          <select data-sv="role" style="width:auto"><option value="step" ${s.role !== 'pre' ? 'selected' : ''}>Étape</option><option value="pre" ${s.role === 'pre' ? 'selected' : ''}>Prérequis</option></select>
          <label class="meta" style="display:flex;gap:4px;align-items:center;font-weight:400" title="Mémorise ce scénario comme prérequis : il sera coché d’office en prérequis"><input type="checkbox" data-sv="flag" style="width:auto" ${sc.isPrereq ? 'checked' : ''}> toujours prérequis</label>
          <button type="button" data-svmv="up" title="Monter">⬆</button><button type="button" data-svmv="down" title="Descendre">⬇</button></div>`; }).join('')}</div></fieldset>`
      : '<div class="meta" style="margin:6px 0">📼 Aucun scénario enregistré : enregistre un scénario (💾 depuis l’éditeur) pour l’utiliser ici en étape ou en prérequis.</div>';
  };
  draw();
  host.addEventListener('change', async (e) => {
    const row = e.target.closest('[data-svrow]'); if (!row) return; const id = row.dataset.svrow, s = state.get(id), k = e.target.dataset.sv;
    if (k === 'on') s.on = e.target.checked;
    if (k === 'role') { s.role = e.target.value; if (s.role === 'pre') s.on = true; }
    if (k === 'flag') { await setScenarioPrereqFlag(id, e.target.checked); const sc = scns.find(x => x.id === id); if (sc) sc.isPrereq = e.target.checked; if (e.target.checked) { s.role = 'pre'; s.on = true; } }
    draw();
  });
  host.addEventListener('click', (e) => {
    const b = e.target.closest('[data-svmv]'); if (!b) return; const id = b.closest('[data-svrow]').dataset.svrow, i = order.indexOf(id), j = b.dataset.svmv === 'up' ? i - 1 : i + 1;
    if (j < 0 || j >= order.length) return; [order[i], order[j]] = [order[j], order[i]]; draw();
  });
  const snapshot = () => order.filter(id => state.get(id).on).map(id => ({ id, role: state.get(id).role }));
  return {
    snapshot,
    /** Parties à ajouter (en tenant compte des scénarios enregistrés choisis), ou { pre:[], post:[] }. */
    async parts() { scns = (await getScenarios()).filter(sc => e2eSavedCases(sc).length); return e2eSavedParts(snapshot(), scns); },
    restore(saved) { state.forEach(s => { s.on = false; }); (saved || []).forEach(x => { if (state.has(x.id)) state.set(x.id, { on: true, role: x.role === 'pre' ? 'pre' : 'step' }); }); order = [...(saved || []).map(x => x.id).filter(id => state.has(id)), ...order.filter(id => !(saved || []).some(x => x.id === id))]; draw(); }
  };
}

// ---------- 🧩 Construire un scénario depuis des cas enregistrés (module 🗂 Scénarios) ----------
/** Cas copiés dans l'ordre : prérequis d'abord (une seule fois), puis étapes. Le rejeu enregistré est conservé (hash recalculé) : l'exécution reste rapide. Fonction pure sauf stepsHash. */
function scnBuildFromSaved(picks, scenarios) {
  const byId = new Map(scenarios.map(s => [s.id, s])), seen = new Set(), out = [];
  const find = (p) => { const sc = byId.get(p.sid); return sc ? [sc, ((sc.suite && sc.suite.testCases) || []).find(t => t.id === p.tid)] : [null, null]; };
  const copy = (sc, t, role) => {
    const key = sc.id + ':' + t.id; if (seen.has(key)) return; seen.add(key);
    const c = JSON.parse(JSON.stringify(t)); delete c.lastResult; delete c.sig; delete c.modifiedAt; delete c.appliedAt;
    const rp = typeof pwsValidReplay === 'function' ? pwsValidReplay(t) : null;
    c.id = (role === 'pre' ? 'PRE-' : 'CP-') + t.id + '-' + Math.random().toString(36).slice(2, 5); c.dependsOn = null; c.fromSaved = sc.name; c.status = 'validated';
    c.replay = null; if (rp && typeof stepsHash === 'function') c.replay = { hash: stepsHash(c), steps: JSON.parse(JSON.stringify(rp)), at: new Date().toISOString() };
    out.push({ c, role });
  };
  const chainPre = (sc, depth = 0) => { if (!sc || depth > 4 || !sc.prerequisiteId) return; const pre = byId.get(sc.prerequisiteId); if (!pre) return; chainPre(pre, depth + 1); e2eSavedCases(pre).forEach(t => copy(pre, t, 'pre')); };
  picks.filter(p => p.role === 'pre').forEach(p => { const [sc, t] = find(p); if (sc && t) { chainPre(sc); copy(sc, t, 'pre'); } });
  picks.filter(p => p.role !== 'pre').forEach(p => { const [sc] = find(p); chainPre(sc); });
  picks.filter(p => p.role !== 'pre').forEach(p => { const [sc, t] = find(p); if (sc && t) copy(sc, t, 'step'); });
  const cases = out.map(o => o.c);
  cases.forEach((c, i) => { if (i > 0 && out[i].role === 'step' && out[i - 1].role === 'pre') c.dependsOn = cases[i - 1].id; });  // le 1er cas propre s'enchaîne sur le dernier prérequis
  return cases;
}

function scnBuilderMount(card) {
  const host = card.querySelector('.planning'); if (!host || card.querySelector('[data-scb]')) return;
  const box = document.createElement('fieldset'); box.dataset.scb = '1';
  box.style.cssText = 'border:1px solid var(--bd);border-radius:8px;padding:6px 10px;margin:8px 0';
  box.innerHTML = '<legend><b>🧩 Construire un scénario depuis des cas enregistrés</b></legend><div data-scb-body class="meta">Chargement…</div>';
  host.insertAdjacentElement('beforebegin', box);
  const body = box.querySelector('[data-scb-body]');
  let rows = [], scns = [];
  const draw = () => {
    body.innerHTML = rows.length ? `<div class="meta">Coche des cas déjà enregistrés, choisis <b>Prérequis</b> (joué d’abord, une fois) ou <b>Étape</b>, ordonne-les, puis crée le scénario : son rejeu enregistré est conservé.</div>
      <label>Nom du nouveau scénario<input data-scb="name" placeholder="Ex. : Connexion puis commande"></label>
      <div data-scb="list">${rows.map((r, i) => `<div data-scbrow="${i}" style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;border-bottom:1px dashed var(--bd);padding:2px 0"><label style="display:flex;gap:6px;align-items:center;font-weight:400;flex:1;min-width:150px"><input type="checkbox" data-scb="on" style="width:auto" ${r.on ? 'checked' : ''}> <span>${e2eSavedEsc(r.sname)} › ${e2eSavedEsc(r.title)} <span class="meta">${r.n} étape(s)</span></span></label>
        <select data-scb="role" style="width:auto"><option value="step" ${r.role !== 'pre' ? 'selected' : ''}>Étape</option><option value="pre" ${r.role === 'pre' ? 'selected' : ''}>Prérequis</option></select><button type="button" data-scbmv="-1" title="Monter ce cas">⬆</button><button type="button" data-scbmv="1" title="Descendre ce cas">⬇</button></div>`).join('')}</div>
      <div class="acts"><button class="primary" data-scb="go">💾 Créer le scénario</button></div><div class="meta" data-scb="msg"></div>` : 'Aucun cas enregistré : sauvegarde d’abord un scénario (💾 depuis l’éditeur).';
  };
  (async () => {
    scns = await getScenarios();
    rows = scns.flatMap(sc => e2eSavedCases(sc).map(t => ({ sid: sc.id, tid: t.id, sname: sc.name, title: t.title, n: t.steps.length, on: false, role: sc.isPrereq ? 'pre' : 'step' })));
    draw();
  })();
  const sync = () => body.querySelectorAll('[data-scbrow]').forEach(el => { const r = rows[+el.dataset.scbrow]; r.on = el.querySelector('[data-scb=on]').checked; r.role = el.querySelector('[data-scb=role]').value; });
  body.addEventListener('click', async (e) => {
    const mv = e.target.closest('[data-scbmv]');
    if (mv) { sync(); const i = +mv.closest('[data-scbrow]').dataset.scbrow, j = i + +mv.dataset.scbmv; if (j < 0 || j >= rows.length) return; [rows[i], rows[j]] = [rows[j], rows[i]]; const nm = (body.querySelector('[data-scb=name]') || {}).value; draw(); if (nm) body.querySelector('[data-scb=name]').value = nm; return; }
    const go = e.target.closest('[data-scb=go]'); if (!go) return;
    sync(); const msg = body.querySelector('[data-scb=msg]'), name = body.querySelector('[data-scb=name]').value.trim();
    const picks = rows.filter(r => r.on).map(r => ({ sid: r.sid, tid: r.tid, role: r.role }));
    if (!name) { msg.textContent = '⚠ Donne un nom au scénario.'; return; }
    if (!picks.length) { msg.textContent = '⚠ Coche au moins un cas.'; return; }
    try {
      scns = await getScenarios(); const cases = scnBuildFromSaved(picks, scns);
      if (!cases.length) { msg.textContent = '⚠ Aucun cas exploitable dans la sélection.'; return; }
      const ag = (typeof getActiveAgent === 'function') ? await getActiveAgent().catch(() => null) : null;
      const sc = await saveScenario({ name, description: 'Construit depuis des cas enregistrés : ' + [...new Set(cases.map(c => c.fromSaved))].join(', '), suite: { stories: [], testCases: cases, agent: ag ? { id: ag.id, name: ag.name, icon: ag.icon, kind: ag.kind } : null, source: 'saved' }, agentId: ag ? ag.id : undefined });
      msg.textContent = `✔ Scénario « ${sc.name} » créé : ${cases.length} cas (${cases.filter(c => /^PRE-/.test(c.id)).length} prérequis).`;
      if (typeof openScenariosCard === 'function') setTimeout(() => openScenariosCard(), 900);
    } catch (err) { msg.textContent = '❌ ' + err.message; }
  });
}
