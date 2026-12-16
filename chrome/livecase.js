// 🔄 Modifications d'un cas PENDANT son exécution : les étapes restantes reprennent la version à jour du cas
// (éditeur, ou scénario modifié depuis 🗂 Scénarios) dès l'étape suivante, sans attendre le passage suivant.
// Les étapes déjà jouées ne sont pas rejouées ; si l'une d'elles a été modifiée, un avertissement est affiché.

/** <li> d'une étape de plan (utilisé par renderPlan et par la mise à jour en direct). */
function planStepLi(s, i) {
  const tags = s.squad || s.site || s.tab ? `<span class="tags">${s.tab ? `<span class="tag" title="Onglet du navigateur de l’étape">🪟 ${esc(s.tab)}</span>` : ''}${s.squad ? `<span class="tag">${esc(s.squad)}</span>` : ''}${s.site ? `<span class="tag">${esc(s.site)}</span>` : ''}</span>` : '';
  return `<li data-i="${i}"><span class="n" title="Pas ${i + 1}">${i + 1}</span><div class="sb"><b>${esc(s.action)}</b>${tags}<small>Attendu : ${esc(s.expected)}</small><div class="why"></div></div></li>`;
}

/** Mémorise l'état du cas au lancement (signature, nombre d'étapes, décalage dû à l'étape « vider le panier »). */
function liveInit(p, tc, fetchLive, suite) {
  if (!p || !tc || !p.caseId) return;
  p.liveBase = { sig: caseSigOf(tc), n: (tc.steps || []).length, offset: p.steps.length - (tc.steps || []).length };
  p.liveSuite = suite;
  // Plusieurs sources possibles (éditeur, scénario enregistré, QA-ALM) : chacune a sa référence au 1er relevé ;
  // la dernière source modifiée depuis ce relevé fournit la version à jour du cas.
  const srcs = (Array.isArray(fetchLive) ? fetchLive : [fetchLive]).filter(f => typeof f === 'function');
  const seen = new Map(); let cur = tc;
  p.liveFetch = async () => {
    for (let k = 0; k < srcs.length; k++) {
      let o = null; try { o = await srcs[k](); } catch (_) { o = null; }
      if (!o || !Array.isArray(o.steps)) continue;
      const sg = caseSigOf(o);
      if (!seen.has(k)) { seen.set(k, sg); continue; }
      if (sg !== seen.get(k)) { seen.set(k, sg); cur = o; }
    }
    return cur;
  };
}

/** Source « QA-ALM » d'un cas reçu du Lab : le cas du plan QA-ALM, converti au format de l'agent (les autres champs restent ceux du lancement). */
function almLiveSource(t) {
  const base = JSON.parse(JSON.stringify({ ...t, lastResult: undefined, replay: undefined }));
  return async () => {
    const { almProject } = await chrome.storage.local.get('almProject');
    const c = almProject && (almProject.cases || []).find(x => x.id === t.id);
    if (!c) return null;
    return { ...base, title: c.title, type: c.type, priority: c.prio, preconditions: c.pre || '', data: c.data || '', startUrl: c.url || '',
      steps: (c.steps || []).map((s, k) => ({ ...((base.steps || [])[k] || {}), action: s.action, expected: s.expected })) };
  };
}

/** Applique les étapes restantes modifiées en direct (✏ Modifier les étapes restantes) à partir de l'étape i. */
function liveApplyDraft(p, run, i, planEl) {
  const d = p.liveDraft; if (!d || d.applied) return null;
  d.applied = true;
  const start = Math.max(i, d.from), skip = start - d.from; // étapes modifiées mais déjà jouées entre-temps (sans pause)
  const tail = d.steps.slice(skip).map(s => ({ ...s }));
  p.steps.splice(start, p.steps.length - start, ...tail);
  run.steps.splice(start, run.steps.length - start, ...tail.map(s => ({ ...s, status: 'pending', actions: [] })));
  p.replay = null; p.liveChanged = true; run.liveModified = true;
  // Cas d'un jeu (éditeur / scénario) : la modification est aussi reportée dans le cas, pour le prochain passage et l'enregistrement
  if (p.caseId && typeof lastSuite !== 'undefined' && lastSuite) {
    const tc = (lastSuite.testCases || []).find(x => x.id === p.caseId);
    if (tc && p.liveBase) {
      const off = p.liveBase.offset || 0, from = Math.max(0, start - off);
      tc.steps.splice(from, tc.steps.length - from, ...tail.map(s => { const o = { action: s.src ?? s.action, expected: s.srcExpected ?? s.expected }; ['site', 'squad', 'hint', 'tab', 'tabUrl', 'tabSwitch'].forEach(k => { if (s[k]) o[k] = s[k]; }); return o; }));
      tc.modifiedAt = new Date().toISOString(); tc.appliedAt = tc.modifiedAt;
      p.liveBase.sig = caseSigOf(tc); p.liveBase.n = tc.steps.length;
      try { if (typeof editor !== 'undefined' && editor && editor.refresh) editor.refresh(); } catch (_) { /* éditeur fermé */ }
    }
  }
  if (planEl) {
    const ol = planEl.querySelector('ol.steps');
    if (ol) { ol.querySelectorAll('li').forEach(li => { if (+li.dataset.i >= start) li.remove(); }); tail.forEach((s, k) => ol.insertAdjacentHTML('beforeend', planStepLi(s, start + k))); }
  }
  return { tail: tail.length, stale: skip, from: start, draft: true };
}

/** À appeler avant chaque étape. Renvoie null (rien de changé) ou { tail, stale, from }. */
async function liveRefresh(p, run, i, planEl) {
  if (p.liveDraft && !p.liveDraft.applied) { const r = liveApplyDraft(p, run, i, planEl); if (r) return r; }
  if (!p.liveBase || typeof p.liveFetch !== 'function') return null;
  let fc = null; try { fc = await p.liveFetch(); } catch (_) { return null; }
  if (!fc || !Array.isArray(fc.steps)) return null;
  const sig = caseSigOf(fc);
  if (sig === p.liveBase.sig) return null;
  const off = p.liveBase.offset;
  if (i < off) return null; // étape technique ajoutée en tête (panier vidé) : on attend la première étape du cas
  const fresh = caseToPlan(fc, p.liveSuite || lastSuite);
  const from = Math.max(0, i - off);
  // étapes déjà jouées dont le texte a changé : elles ne sont pas rejouées (à signaler)
  let stale = 0;
  for (let k = 0; k < from; k++) { const a = run.steps[k + off], b = fresh.steps[k]; if (a && b && ((a.src ?? a.action) !== b.src || (a.srcExpected ?? a.expected) !== b.srcExpected)) stale++; }
  const tail = fresh.steps.slice(from);
  p.steps.splice(i, p.steps.length - i, ...tail);
  run.steps.splice(i, run.steps.length - i, ...tail.map(s => ({ ...s, status: 'pending', actions: [] })));
  p.vars = fresh.vars; p.replay = null; p.liveChanged = true; run.liveModified = true;
  p.liveBase = { sig, n: fc.steps.length, offset: off };
  fc.appliedAt = new Date().toISOString();
  if (planEl) {
    const ol = planEl.querySelector('ol.steps');
    if (ol) { ol.querySelectorAll('li').forEach(li => { if (+li.dataset.i >= i) li.remove(); }); tail.forEach((s, k) => ol.insertAdjacentHTML('beforeend', planStepLi(s, i + k))); }
  }
  return { tail: tail.length, stale, from, fc };
}

/** ✏ Modifier les étapes restantes PENDANT l'exécution (tous modules : chat libre, 📧 comptes yopmail, scénarios, E2E, QA-ALM, multi-onglets).
 *  L'exécution est mise en pause le temps de la modification ; les étapes sont reprises dès l'étape suivante. */
function openLivePlanEditor(p) {
  if (!p) return;
  const live = typeof run !== 'undefined' && run && run.plan === p;
  if (!live) { if (typeof openPlanEditor === 'function') add('sys', 'Ce test n’est plus en cours : utilise ✏ Modifier le plan.'); return; }
  const old = document.querySelector('[data-lpe]'); if (old) old.remove();
  const cur = runCtl && runCtl.stepInfo ? runCtl.stepInfo.i : -1;
  const from = Math.min(p.steps.length, cur + 1);
  let autoPaused = false;
  if (runCtl && !runCtl.paused) { runCtl.paused = true; autoPaused = true; if (typeof runTabsPause === 'function') runTabsPause(true); refreshRunBar(); }
  const w = p.steps.slice(from).map(s => ({ o: s, action: s.src ?? s.action, expected: s.srcExpected ?? s.expected }));
  const ed = add('plan card-in', '', true); ed.dataset.lpe = '1';
  const ta = 'width:100%;border:1px solid var(--bd);border-radius:6px;padding:4px;box-sizing:border-box';
  const read = () => { ed.querySelectorAll('[data-s]').forEach((n, k) => { if (w[k]) { w[k].action = n.querySelector('[data-f=a]').value; w[k].expected = n.querySelector('[data-f=e]').value; } }); };
  const resume = () => { if (autoPaused && runCtl && runCtl.paused) { runCtl.paused = false; if (typeof runTabsPause === 'function') runTabsPause(false); refreshRunBar(); add('sys', '▶ Reprise de l’exécution.'); } autoPaused = false; };
  const draw = () => {
    ed.innerHTML = `<h3>✏ Modifier les étapes restantes <span class="meta" style="font-weight:400">— exécution ${autoPaused ? 'mise en pause' : 'en pause'}</span></h3>
      <div class="meta">${esc(p.title)} · étapes 1 à ${from} déjà jouées ou en cours (non modifiables ici). Les changements s’appliquent dès l’étape ${from + 1}.</div>
      ${w.map((s, k) => `<div class="mdl" data-s="${k}"><div class="meta"><b>Étape ${from + k + 1}</b>${s.o && s.o.tab ? ' · 🪟 ' + esc(s.o.tab) : ''}${s.o && s.o.site ? ' · site ' + esc(s.o.site) : ''}</div>
        <textarea data-f="a" rows="2" style="${ta}" placeholder="Action">${esc(s.action)}</textarea><textarea data-f="e" rows="2" style="${ta};margin-top:3px" placeholder="Résultat attendu">${esc(s.expected)}</textarea>
        <div class="acts"><button data-le="up" data-i="${k}" ${k === 0 ? 'disabled' : ''}>▲</button><button data-le="down" data-i="${k}" ${k === w.length - 1 ? 'disabled' : ''}>▼</button><button data-le="ins" data-i="${k}">➕ Insérer après</button><button data-le="del" data-i="${k}">🗑</button></div></div>`).join('') || '<div class="meta">Aucune étape restante : ajoute-en une si besoin.</div>'}
      <div class="acts"><button data-le="add">➕ Ajouter une étape</button><button class="primary" data-le="ok">💾 Appliquer et reprendre</button><button data-le="cancel">Annuler</button></div><div class="meta" data-le="msg"></div>`;
  };
  draw();
  ed.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-le]'); if (!b) return;
    const k = b.dataset.le, i = +b.dataset.i; read();
    if (k === 'cancel') { ed.remove(); resume(); return; }
    if (k === 'up' && i > 0) [w[i - 1], w[i]] = [w[i], w[i - 1]];
    else if (k === 'down' && i < w.length - 1) [w[i + 1], w[i]] = [w[i], w[i + 1]];
    else if (k === 'del') w.splice(i, 1);
    else if (k === 'add') w.push({ o: null, action: '', expected: '' });
    else if (k === 'ins') w.splice(i + 1, 0, { o: null, action: '', expected: '' });
    else if (k === 'ok') {
      if (!(typeof run !== 'undefined' && run && run.plan === p)) { ed.querySelector('[data-le=msg]').textContent = '⚠ Le test est terminé : modification non appliquée.'; return; }
      const sub = (t) => (typeof substData === 'function' ? substData(t, p.vars || {}) : t);
      const lastTab = (p.steps[from - 1] || {}).tab;
      const steps = w.filter(s => String(s.action).trim()).map(s => {
        const a = String(s.action).trim(), x = String(s.expected).trim() || 'L’étape se déroule sans erreur';
        const base = s.o ? { ...s.o } : { site: null, squad: null, hint: '', figma: null, tab: lastTab || undefined };
        return { ...base, action: sub(a), expected: sub(x), src: a, srcExpected: x };
      });
      const changed = steps.length !== w.length || steps.some((s, n) => { const o = p.steps[from + n]; return !o || (o.src ?? o.action) !== s.src || (o.srcExpected ?? o.expected) !== s.srcExpected; }) || p.steps.length - from !== steps.length;
      if (changed) { p.liveDraft = { from, steps, at: new Date().toISOString() }; add('sys', `✏ ${steps.length} étape(s) restante(s) mise(s) à jour : appliquées dès l’étape ${from + 1}${p.caseId ? ' et reportées dans le cas ' + esc(p.caseId) : ' (à enregistrer ensuite avec 🗂)'}.`); }
      else add('sys', 'Aucun changement dans les étapes restantes.');
      ed.remove(); resume(); return;
    }
    draw();
  });
  ed.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}
