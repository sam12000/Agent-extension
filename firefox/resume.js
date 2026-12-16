// ⏹ Exécution arrêtée : un arrêt (Stop ou échec bloquant) termine l'exécution et garde le point d'arrêt ;
// on corrige le test (✏ Corriger), puis on le relance (🔁 Relancer). Plus d'état « suspendu » qui attendrait une reprise.
// Conservé en mémoire du panneau (pas entre deux sessions : la session du site serait perdue de toute façon).

let SUSP = null; // { id, at, reason, caseIds, verdicts, runs, interruptedId, k, steps, vars, url, startedAt, suite, meta, el }

const stepSigOf = (s) => String((s && (s.src ?? s.action)) || '').trim() + '¦' + String((s && (s.srcExpected ?? s.expected)) || '').trim();

/** Première étape non jouée du run interrompu : celle du Stop, sinon la première en attente, sinon l'échec qui a bloqué la suite. */
function resumeIndexOf(steps) {
  const st = steps || [];
  let k = st.findIndex(s => s.reason === 'Arrêt utilisateur');
  if (k < 0) k = st.findIndex(s => s.status === 'pending' || s.status === 'running');
  if (k < 0) { const b = st.findIndex(s => s.status === 'blocked'); if (b > 0) k = b - 1; }
  if (k < 0) k = st.findIndex(s => s.status === 'fail');
  return Math.max(0, k);
}

/** Étapes déjà jouées reprises dans le nouveau run ; une étape modifiée depuis son exécution devient « périmée ». */
function carryResumedSteps(run, p) {
  const prev = p.resumePrev || []; let ok = 0, stale = 0;
  const n = Math.min(p.resumeFrom, run.steps.length);
  for (let i = 0; i < n; i++) {
    const o = prev[i], cur = run.steps[i]; if (!o) continue;
    if (p.resumeSkip === i) { Object.assign(cur, { status: 'skipped', reason: 'Étape passée à la reprise', actions: o.actions || [], carried: true }); continue; }
    if (stepSigOf(o) === stepSigOf(cur)) {
      Object.assign(cur, { status: o.status, reason: o.reason, actions: o.actions || [], screenshot: o.screenshot, screen: o.screen, alert: o.alert, carried: true }); ok++;
    } else {
      Object.assign(cur, { status: 'stale', stale: true, reason: 'Étape modifiée après son exécution : verdict périmé, à rejouer (reprendre « au début du cas »)', carried: true }); stale++;
    }
  }
  return { ok, stale };
}

async function buildSuspended(c, list, results, lastT, lastR, meta, RS) {
  let tab = null; try { tab = await getTab(); } catch (_) { /* onglet fermé */ }
  const interrupted = lastR && lastR.verdict !== 'PASS' && lastR.verdict !== 'IGNORÉ'
    ? { id: lastT.id, run: lastR, k: resumeIndexOf(lastR.steps) }
    : (c.notRun[0] ? { id: c.notRun[0], run: null, k: 0 } : null);
  if (!interrupted) return null;
  const verdicts = new Map(); Object.keys(results).forEach(id => verdicts.set(id, (results[id] || {}).verdict));
  (RS ? [...RS.priorVerdicts] : []).forEach(([id, v]) => { if (!verdicts.has(id)) verdicts.set(id, v); });
  return {
    id: 'SUSP-' + Date.now().toString(36), at: new Date().toISOString(), reason: userStopRequested ? 'arrêt manuel' : 'échec bloquant (réglage « arrêter la campagne »)',
    caseIds: list.map(t => t.id), verdicts, runs: c.runs.slice(), interruptedId: interrupted.id, k: interrupted.k,
    steps: interrupted.run ? interrupted.run.steps : [], vars: interrupted.run ? (interrupted.run.vars || {}) : {}, url: tab ? tab.url : '',
    startedAt: c.startedAt, resumedBefore: c.resumed || 0, suite: lastSuite, meta: { sc: meta.sc, trigger: meta.trigger }
  };
}

function clearSuspended() { if (SUSP && SUSP.el) { try { SUSP.el.remove(); } catch (_) { /* déjà retiré */ } } SUSP = null; if (typeof runTabs !== 'undefined' && runTabs.status === 'suspended') { runTabs.status = 'stopped'; runTabBarRefresh(); } }

function staleStepsOf(S) {
  const t = S.suite.testCases.find(x => x.id === S.interruptedId); if (!t || !S.steps.length) return 0;
  const p = caseToPlan(t, S.suite); let n = 0;
  for (let i = 0; i < Math.min(S.k, p.steps.length); i++) if (S.steps[i] && stepSigOf(S.steps[i]) !== stepSigOf(p.steps[i])) n++;
  return n;
}

/** Ouvre l'éditeur et déplie le cas à corriger (vue cartes ou vue liste). */
async function focusCaseInEditor(id) {
  await showEditor();
  const ed = editor && editor.el; if (!ed) return false;
  const i = lastSuite.testCases.findIndex(x => x.id === id);
  let d = ed.querySelector(`details.case[data-i="${i}"]`);
  if (!d) { const row = ed.querySelector(`tr[data-lrow="${CSS.escape(id)}"]`); if (row) { row.click(); d = editor.el.querySelector(`details.case[data-i="${i}"]`); } }
  if (!d) return false;
  if (!d.open) d.open = true;
  d.scrollIntoView({ behavior: 'smooth', block: 'start' });
  d.style.boxShadow = '0 0 0 3px #dc262655'; setTimeout(() => { d.style.boxShadow = ''; }, 2500);
  return true;
}

function renderSuspendCard(S) {
  clearSuspended(); SUSP = S;
  const t = S.suite.testCases.find(x => x.id === S.interruptedId);
  const nSteps = S.steps.length || (t ? t.steps.length : 0);
  const done = [...S.verdicts.values()].filter(v => v === 'PASS').length;
  const where = t ? `cas <b>${esc(t.id)}</b>${S.steps.length ? `, étape <b>${Math.min(S.k + 1, nSteps)}/${nSteps}</b>` : ' (pas encore commencé)'}` : 'cas supprimé';
  const stepTxt = t && S.steps.length && S.steps[S.k] ? esc(String(S.steps[S.k].src ?? S.steps[S.k].action ?? '').slice(0, 160)) : '';
  const el = add('plan card-in susp', `<h3>⏹ Exécution arrêtée <span class="meta" style="font-weight:400">— ${esc(S.reason)}</span></h3>
    <div class="meta">Arrêtée au ${where}${stepTxt ? ` : « ${stepTxt} »` : ''} · ${done} cas réussi(s) conservé(s). L’exécution est terminée : rien ne tourne en attendant.</div>
    <ol class="meta" style="margin:6px 0 4px 18px;padding:0"><li><b>✏ Corriger le test</b> : le cas s’ouvre dans l’éditeur, modifie l’étape puis ✅ Valider.</li><li><b>🔁 Relancer le test</b> : le cas corrigé repart du début, puis les cas suivants. Ni le compte, ni l’onglet, ni l’environnement ne changent.</li></ol>
    <div class="acts">${t ? `<button data-sp="edit">✏ Corriger ${esc(t.id)}</button>` : ''}<button class="primary" data-sp="go">🔁 Relancer le test</button>${S.steps.length ? '<button data-sp="skipact" title="Reprend au pas suivant : l’action arrêtée n’est pas rejouée (les pas déjà réussis sont conservés)">⏭ Ignorer l’action arrêtée et continuer</button>' : ''}<button data-sp="drop">✕ Fermer</button></div>
    <details style="margin-top:6px"><summary class="meta" style="cursor:pointer">Autres façons de relancer</summary>
      <label>Relancer
        <select data-sp="mode">
          <option value="case">au début du cas arrêté (recommandé après correction)</option>
          ${S.steps.length ? '<option value="step">à l’étape arrêtée (les étapes déjà réussies sont conservées)</option><option value="nextstep">à l’étape suivante (passer l’étape arrêtée)</option>' : ''}
          <option value="nextcase">au cas suivant</option><option value="rest">seulement les cas non joués, arrêtés ou en échec</option>
        </select></label>
      <div class="acts"><button data-sp="goopt">🔁 Relancer avec cette option</button></div>
    </details>
    <div class="meta" data-sp="info"></div>`, true);
  S.el = el;
  const info = el.querySelector('[data-sp=info]');
  const refreshInfo = () => { const n = staleStepsOf(S); info.textContent = n ? `✏ ${n} étape(s) modifiée(s) depuis l’arrêt : « 🔁 Relancer le test » les rejoue depuis le début du cas.` : ''; };
  refreshInfo();
  const ed = el.querySelector('[data-sp=edit]');
  if (ed) ed.onclick = async () => {
    lastSuite = S.suite; setMode('tc');
    const ok = await focusCaseInEditor(S.interruptedId);
    add('sys', ok ? `✏ ${S.interruptedId} ouvert dans l’éditeur : corrige-le, ✅ Valide-le, puis 🔁 Relancer le test sur la carte « Exécution arrêtée ».` : '✏ Corrige les cas dans l’éditeur, puis 🔁 Relancer le test sur la carte « Exécution arrêtée ».');
    refreshInfo();
  };
  el.addEventListener('mouseenter', refreshInfo);
  el.querySelector('[data-sp=drop]').onclick = () => { clearSuspended(); add('sys', '✕ Exécution arrêtée : carte fermée (aucune relance).'); };
  const go = async (btn, mode) => { btn.disabled = true; try { await resumeSuspended(S, mode); } catch (e) { add('err', 'Relance impossible : ' + e.message); btn.disabled = false; } };
  el.querySelector('[data-sp=go]').onclick = (ev) => go(ev.currentTarget, 'case');
  const sk = el.querySelector('[data-sp=skipact]'); if (sk) sk.onclick = (ev) => go(ev.currentTarget, 'nextstep');
  el.querySelector('[data-sp=goopt]').onclick = (ev) => go(ev.currentTarget, el.querySelector('[data-sp=mode]').value);
}

async function resumeSuspended(S, mode) {
  if (run) throw new Error('une exécution est déjà en cours');
  lastSuite = S.suite;
  const byId = (id) => lastSuite.testCases.find(x => x.id === id);
  const idx = S.caseIds.indexOf(S.interruptedId);
  let ids;
  if (mode === 'nextcase') ids = S.caseIds.slice(idx + 1);
  else if (mode === 'rest') ids = S.caseIds.filter(id => S.verdicts.get(id) !== 'PASS');
  else ids = S.caseIds.slice(Math.max(0, idx));
  const cases = ids.map(byId).filter(Boolean);
  if (!cases.length) throw new Error('plus aucun cas à exécuter (cas supprimés ?)');
  const stepMode = (mode === 'step' || mode === 'nextstep') && S.steps.length && byId(S.interruptedId) && cases[0].id === S.interruptedId;
  const rerun = new Set(cases.map(t => t.id));
  const priorVerdicts = new Map([...S.verdicts].filter(([id]) => !rerun.has(id)));
  const priorPass = new Set([...priorVerdicts].filter(([, v]) => v === 'PASS').map(([id]) => id));
  const baseRuns = S.runs.filter(r => !rerun.has(r.caseId));
  const first = cases[0];
  const prev = baseRuns.find(r => r.caseId === first.dependsOn) || null;
  // Retour sur la page de l'arrêt si l'onglet a changé de page (même environnement uniquement)
  if (stepMode && S.url) {
    const tab = await getTab();
    if (tab && tab.url !== S.url) {
      const ev = await envViolation(S.url); if (ev) throw new Error(ev);
      add('sys', '↩ Retour sur la page de l’arrêt : ' + S.url); await chrome.tabs.update(tab.id, { url: S.url }); await waitReady(tab.id);
    }
  }
  const from = stepMode ? (mode === 'nextstep' ? S.k + 1 : S.k) : 0;
  const RS = { mode: stepMode ? 'step' : 'case', caseId: S.interruptedId, from, skip: mode === 'nextstep' ? S.k : -1, steps: S.steps, vars: S.vars, priorVerdicts, priorPass, baseRuns, prev, startedAt: S.startedAt, prevResumed: S.resumedBefore };
  const meta = { ...(S.meta || {}), resume: RS };
  clearSuspended();
  add('sys', `🔁 Relance : ${cases.length} cas${stepMode ? `, ${first.id} à l’étape ${from + 1}` : `, ${first.id} depuis le début`}.`);
  return runCampaign(cases, meta);
}
