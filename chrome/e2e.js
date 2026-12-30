// 🔗 Section E2E — chaque squad déclare sa contribution au parcours de bout en bout (Agents → « Option E2E »).
// Cette section liste les squads qui ont l'option activée, laisse choisir lesquelles enchaîner et compose le parcours.

/** Contribution E2E par défaut de chaque squad (ordre du parcours client, puis back-office). Modifiable dans la page Agents. */
const E2E_DEFAULTS = {
  emerch:    { order: 15, site: 'front', steps: "Ouvrir la page d'accueil et repérer la bannière ou le carrousel de l'opération commerciale → la bannière s'affiche avec son visuel, son titre et son lien\nCliquer sur la bannière ou la mise en avant → la page événementielle ou la liste de produits associée s'affiche\nVérifier un produit mis en avant → il est disponible et son prix est cohérent avec l'opération" },
  accueil:   { order: 10, site: 'front', steps: "Ouvrir la page d'accueil et choisir le magasin\nSe connecter avec le compte client de test → l'espace client affiche le prénom" },
  experience:{ order: 20, site: 'front', steps: "Rechercher un produit avec la barre de recherche → les suggestions et résultats correspondent à la recherche\nAppliquer un filtre ou un tri → la liste est mise à jour" },
  offre:     { order: 30, site: 'front', steps: "Ouvrir la fiche d'un produit disponible → prix, prix au kilo et disponibilité sont affichés" },
  avantages: { order: 40, site: 'front', steps: "Vérifier l'avantage ou la promotion affichée sur le produit → le prix barré et le gain sont cohérents" },
  tunnel:    { order: 50, site: 'front', steps: "Ajouter le produit au panier → le panier affiche le produit et le bon montant\nChoisir le mode de retrait puis un créneau → le créneau est confirmé dans le récapitulatif\nAller au récapitulatif de commande → montant total, frais et créneau sont corrects", handoff: "Noter le montant total du panier" },
  paiement:  { order: 60, site: 'front', steps: "Arriver à l'étape de paiement → les moyens de paiement sont proposés. NE PAS valider le paiement ni cliquer sur le bouton final de commande (recette : carte de test uniquement si le cas le demande)" },
  commande:  { order: 70, site: 'front', steps: "Ouvrir l'historique des commandes → la commande de test apparaît avec son statut et son montant", handoff: "Noter le numéro de commande" },
  prepa:     { order: 80, site: 'bo',    steps: "Ouvrir la commande notée dans le back-office de préparation → le numéro, le créneau et les produits correspondent à la commande client" }
};

/** Option E2E d'une squad avec valeurs par défaut (activée par défaut seulement si une contribution existe). */
function agentE2E(a) {
  const d = E2E_DEFAULTS[a.id] || {};
  const e = a.e2e || {};
  return {
    enabled: e.enabled != null ? !!e.enabled : !!d.steps,
    order: e.order != null && e.order !== '' ? Number(e.order) : (d.order || 90),
    site: e.site || d.site || (a.sites || ['front'])[0] || 'front',
    steps: e.steps != null ? String(e.steps) : (d.steps || ''),
    handoff: e.handoff != null ? String(e.handoff) : (d.handoff || '')
  };
}

/** Lignes « action → attendu » d'une squad en étapes de cas de test. */
function e2eSquadSteps(a) {
  const o = agentE2E(a);
  const lines = o.steps.split('\n').map(l => l.trim()).filter(Boolean);
  const steps = lines.map(l => {
    const [action, expected] = l.split(/\s*(?:→|=>|->)\s*/);
    return { action: action.trim(), expected: (expected || 'L’étape se déroule sans erreur et la page affiche le résultat attendu').trim(), site: o.site, squad: a.name };
  });
  if (o.handoff) steps.push({ action: o.handoff + ' (enregistrer la valeur avec l’action store)', expected: 'La valeur est lue sur la page et mémorisée pour les étapes suivantes', site: o.site, squad: a.name });
  return steps;
}

/** Tests disponibles d'une squad : étapes E2E (option), modèles appris et cas de ses scénarios sauvegardés. */
async function e2eSquadItems(a) {
  const items = [];
  const o = agentE2E(a);
  if (o.steps.trim()) items.push({ id: 'opt', kind: 'Option E2E', label: 'Étapes E2E de la squad', steps: e2eSquadSteps(a), on: true });
  try {
    (await getModels()).filter(m => m.agentId === a.id).forEach(m => items.push({ id: 'm:' + m.id, kind: 'Modèle', label: m.title, steps: m.steps.map(s => ({ action: s.action, expected: s.expected, site: s.site || o.site, squad: a.name })), on: false }));
  } catch (_) { /* pas de modèles */ }
  try {
    (await getScenarios()).filter(sc => (sc.agentId === a.id || (sc.suite && sc.suite.agent && sc.suite.agent.id === a.id)) && !(sc.suite && sc.suite.e2eSel)).forEach(sc => (sc.suite.testCases || []).forEach(t => {
      if (t.steps && t.steps.length) items.push({ id: 's:' + sc.id + ':' + t.id, kind: 'Scénario ' + sc.name + ' v' + (sc.version || 1), label: t.title, steps: t.steps.map(s => ({ action: s.action, expected: s.expected, site: s.site || o.site, squad: a.name })), on: false });
    }));
  } catch (_) { /* pas de scénarios */ }
  try {
    ((await e2eTnrGet())[a.id] || []).forEach(c => items.push({ id: 'tnr:' + c.id, kind: (c.validated ? 'TNR validé' : 'TNR proposé') + ((c.jira || []).length ? ' · ' + c.jira.join(', ') : ''), label: c.title, why: c.rationale || '', tnr: true, validated: !!c.validated, on: !!c.validated,
      steps: (c.steps || []).map(s => ({ action: s.action, expected: s.expected, site: s.site || o.site, squad: a.name })) }));
  } catch (_) { /* pas de TNR */ }
  return items;
}

/* ---------- 🧪 TNR proposés par squad (relecture de l'existant + Jira en lecture seule) ---------- */
async function e2eTnrGet() { try { return (await chrome.storage.local.get('e2eTnr')).e2eTnr || {}; } catch (_) { return {}; } }
async function e2eTnrSet(o) { await chrome.storage.local.set({ e2eTnr: o }); }

/** Propose des tests de non-régression pour une squad : relecture de ses tests existants et de leurs derniers échecs + tickets Jira (bugs corrigés, US récentes). */
async function e2eProposeTnr(a, say = () => {}) {
  const o = agentE2E(a);
  say('📖 Relecture des tests existants de la squad…');
  const existing = (await e2eSquadItems(a)).filter(it => !it.tnr).map(it => `- ${it.label} (${it.kind}) : ${it.steps.map(s => s.action).join(' > ')}`.slice(0, 380));
  const fails = [];
  try {
    (await getHistory()).filter(h => h.campaign && h.campaign.agent && h.campaign.agent.id === a.id).slice(0, 15).forEach(h => (h.campaign.runs || []).filter(r => r.verdict !== 'PASS').forEach(r => {
      const bad = (r.steps || []).find(x => x.status === 'fail');
      fails.push(`- ${r.title || (r.plan && r.plan.title) || r.caseId || 'cas'} → ${r.verdict}${bad ? ' à l’étape « ' + String(bad.action || bad.label || '').slice(0, 100) + ' »' : ''}`);
    }));
  } catch (_) { /* pas d'historique */ }
  let jira = [], jiraNote = '';
  try {
    const jc = await getJiraConfig();
    if (!jc.site) jiraNote = 'Jira non configuré : TNR proposés à partir de la relecture seule.';
    else {
      say('🔎 Lecture Jira (tickets récents de la squad)…');
      const kw = String(a.scope || a.name || '').split(/[\s,;.:()'’]+/).filter(w => w.length > 4).slice(0, 5);
      const base = a.jiraJql && a.jiraJql.trim() ? '(' + a.jiraJql.trim().replace(/\s+order\s+by[\s\S]*$/i, '') + ')' : (kw.length ? '(' + kw.map(w => 'text ~ ' + jqlStr(w)).join(' OR ') + ')' : '');
      const jql = `${base ? base + ' AND ' : ''}updated >= -180d ORDER BY updated DESC`;
      const r = await jiraGet('/rest/api/3/search/jql', { jql, fields: 'summary,status,issuetype,priority,resolutiondate', maxResults: 40 });
      jira = (r.issues || []).map(i => ({ key: i.key, type: i.fields?.issuetype?.name || '', status: i.fields?.status?.name || '', prio: i.fields?.priority?.name || '', summary: i.fields?.summary || '', bug: isBugType(i.fields?.issuetype?.name) }));
      if (!jira.length) jiraNote = 'Aucun ticket Jira récent trouvé pour cette squad (JQL : ' + jql + ').';
    }
  } catch (e) { jiraNote = 'Lecture Jira impossible : ' + e.message; }
  say('🧠 Rédaction des TNR…');
  const sys = `Tu es un testeur QA e-commerce senior. Tu proposes des tests de NON-RÉGRESSION (TNR) pour UNE squad.
Base-toi sur : (1) la relecture de ses tests existants et de leurs derniers échecs, (2) les tickets Jira fournis : chaque bug corrigé ou récent doit donner un TNR qui vérifie qu'il ne revient pas, les US récentes donnent un TNR du comportement nominal.
Règles : 3 à 6 cas ; ne répète pas un test existant ; une action par étape, formulée comme une consigne exécutable ; un résultat attendu vérifiable à l'écran ; le paiement n'est jamais validé (pas de clic sur le bouton final de commande) ; cite dans "jira" UNIQUEMENT des clés présentes dans les tickets fournis ; "rationale" explique en une phrase ce que le TNR protège.
Réponds UNIQUEMENT avec {"cases":[{"title":"…","priority":"P1|P2|P3","jira":["KEY"],"rationale":"…","steps":[{"action":"…","expected":"…"}]}]}.`;
  const usr = `SQUAD : ${a.name}\nPÉRIMÈTRE : ${String(a.scope || '').slice(0, 700)}\n${a.designRules ? 'RÈGLES MÉTIER : ' + String(a.designRules).slice(0, 900) + '\n' : ''}${a.testData ? 'DONNÉES DE TEST : ' + String(a.testData).slice(0, 500) + '\n' : ''}\nTESTS EXISTANTS :\n${existing.join('\n') || '(aucun)'}\n\nDERNIERS ÉCHECS :\n${fails.slice(0, 12).join('\n') || '(aucun)'}\n\nTICKETS JIRA (lecture seule) :\n${jira.map(j => `- ${j.key} [${j.bug ? 'BUG' : j.type} / ${j.status}${j.prio ? ' / ' + j.prio : ''}] ${j.summary}`).join('\n') || '(aucun)'}${jiraNote ? '\n(' + jiraNote + ')' : ''}`;
  const res = parseJSON(await callLLM(sys, [{ role: 'user', content: usr }], { maxTokens: 4500 }));
  const keys = new Set(jira.map(j => j.key));
  const cases = (res.cases || []).filter(c => c && c.title && Array.isArray(c.steps) && c.steps.length).slice(0, 8).map(c => ({
    id: 'T' + Date.now().toString(36).slice(-5) + Math.random().toString(36).slice(2, 5), title: String(c.title).slice(0, 140), priority: c.priority || 'P2',
    jira: (c.jira || []).map(String).filter(k => keys.has(k)), rationale: String(c.rationale || '').slice(0, 300), at: new Date().toISOString(), site: o.site,
    steps: c.steps.map(s => ({ action: String(s.action || '').trim(), expected: String(s.expected || '').trim() })).filter(s => s.action) })).filter(c => c.steps.length);
  if (!cases.length) throw new Error('Aucun TNR exploitable proposé par l’IA.');
  const store = await e2eTnrGet(), cur = store[a.id] || [], have = new Set(cur.map(c => c.title.toLowerCase()));
  store[a.id] = cur.concat(cases.filter(c => !have.has(c.title.toLowerCase()))).slice(-20);
  await e2eTnrSet(store);
  return { cases, jiraCount: jira.length, jiraNote, fails: fails.length };
}

const E2E_PAY_STEPS = [
  { action: 'Valider la commande puis payer avec la carte de test fournie dans les données (environnement de recette uniquement)', expected: 'Le paiement est accepté et la page de confirmation de commande s’affiche' },
  { action: 'Relever le numéro de commande de la page de confirmation (enregistrer la valeur avec l’action store)', expected: 'Le numéro de commande est lu sur la page et mémorisé pour les étapes suivantes' }
];
async function e2eCompose({ parts, title, goal, useAI, pay }) {
  if (pay) {
    // Paiement autorisé : on retire la consigne « ne pas valider » et on termine la partie client par la validation + le paiement
    parts = parts.map(p => ({ ...p, steps: p.steps.map(s => ({ ...s, action: s.action.replace(/\s*NE PAS valider[^)]*\)?/i, '').trim() })) }));
    const i = parts.map(p => p.agent.id).lastIndexOf('paiement'), k = i >= 0 ? i : parts.reduce((a, p, j) => (p.steps.some(s => (s.site || 'front') !== 'bo') ? j : a), parts.length - 1);
    const site = (parts[k].steps[0] || {}).site || 'front';
    parts[k] = { ...parts[k], steps: parts[k].steps.concat(E2E_PAY_STEPS.map(s => ({ ...s, site, squad: parts[k].agent.name }))) };
  }
  let steps = parts.flatMap(p => p.steps), ia = false;
  if (useAI) {
    const sys = `Tu es un testeur QA e-commerce. Tu construis UN seul cas de test de parcours E2E (de bout en bout) à partir des tests sélectionnés dans chaque squad, dans l'ordre fourni.
Règles : garde l'ordre des squads et des tests ; supprime les doublons évidents (même ouverture de page, même connexion) ; une action par étape, formulée comme une consigne exécutable ; un résultat attendu vérifiable par étape ; conserve le champ "site" (front = site client, bo = back-office) et "squad" ; relie les squads entre elles (ex. noter le numéro de commande puis le rechercher dans le back-office) ; JAMAIS de clic sur le bouton final de commande avec obligation de paiement ni saisie de vraie carte bancaire ; pas d'identifiants en clair (utilise {{email:client}} / {{password:client}} si une connexion est nécessaire).
Réponds UNIQUEMENT avec {"title":"…","preconditions":"…","steps":[{"action":"…","expected":"…","site":"front|bo","squad":"…"}]}.`;
    const usr = `Titre : ${title}\nObjectif : ${goal || 'valider le parcours complet'}\n${pay ? 'IMPORTANT : le paiement est autorisé pour ce lancement (carte de test, recette) : conserve les étapes de validation de la commande et de paiement ainsi que le relevé du numéro de commande, à la fin de la partie client.\n' : ''}\nTESTS SÉLECTIONNÉS PAR SQUAD (dans l'ordre) :\n` + parts.map(p => `## ${p.agent.name}${p.agent.scope ? ' — ' + String(p.agent.scope).slice(0, 200) : ''}\n` + p.labels.map(l => '(' + l + ')').join(' ') + '\n' + p.steps.map((s, i) => `${i + 1}. [${s.site}] ${s.action} → ${s.expected}`).join('\n') + (p.agent.designRules ? '\nRègles : ' + String(p.agent.designRules).slice(0, 300) : '') + (p.agent.testData ? '\nDonnées : ' + String(p.agent.testData).slice(0, 250) : '')).join('\n\n');
    try {
      const res = parseJSON(await callLLM(sys, [{ role: 'user', content: usr }], { maxTokens: 4500 }));
      if (Array.isArray(res.steps) && res.steps.length) { steps = res.steps.map(s => ({ action: String(s.action || ''), expected: String(s.expected || ''), site: s.site || 'front', squad: s.squad || '' })).filter(s => s.action); ia = true; if (res.title) title = res.title; }
    } catch (_) { /* assemblage direct si l'IA échoue */ }
  }
  const site = (await resolveSite(steps[0] && steps[0].site)) || (await resolveSite('front'));
  return { ia, tc: { id: 'TC-E2E-' + Date.now().toString(36).toUpperCase().slice(-4), storyKey: null, title, criteria: [], type: 'Nominal', priority: 'P1', preconditions: 'Compte client de test et magasin sélectionné', data: '', startUrl: site ? site.url : '', automatable: true, status: 'draft', steps } };
}

/** Garde l'ordre choisi dans une squad et les tests enregistrés qui y ont été insérés, quand la liste est relue. */
function e2eKeepOrder(r, fresh) {
  const have = new Set(fresh.map(i => i.id)), all = fresh.concat((r.extras || []).filter(x => !have.has(x.id)));
  if (!r.order || !r.order.length) return all;
  const pos = (id) => { const k = r.order.indexOf(id); return k < 0 ? 1e6 : k; };
  return all.map((it, i) => ({ it, i })).sort((a, b) => pos(a.it.id) - pos(b.it.id) || a.i - b.i).map(x => x.it);
}

async function openE2ECard() {
  const cfg = await getAgentsConfig();
  const squads = cfg.agents.filter(a => a.kind === 'squad' || (a.kind == null && !['orchestrator', 'legal', 'mechanic', 'analyste'].includes(a.id)));
  const rows = squads.map(a => ({ a, o: agentE2E(a) })).sort((x, y) => x.o.order - y.o.order);
  const on = rows.filter(r => r.o.enabled), off = rows.filter(r => !r.o.enabled);
  for (const r of on) r.items = e2eKeepOrder(r, await e2eSquadItems(r.a));
  const e2eScns = (await getScenarios()).filter(sc => sc.suite && sc.suite.e2eSel);
  const savedCases = (await getScenarios()).filter(sc => sc.suite && !sc.suite.e2eSel).flatMap(sc => ((sc.suite.testCases) || []).filter(t => t.steps && t.steps.length && t.status !== 'rejected').map(t => ({ sid: sc.id, sname: sc.name, tid: t.id, title: t.title, t })));
  const insHtml = (r) => !savedCases.length ? '' : `<details style="margin:3px 0"><summary class="meta" style="cursor:pointer">📼 Insérer un scénario / test enregistré dans cette squad</summary>
    <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin:3px 0"><select data-ins="sc" style="width:auto;max-width:100%">${savedCases.map((c, i) => `<option value="${i}">${esc(c.sname)} › ${esc(c.title)}</option>`).join('')}</select>
    <select data-ins="pos" style="width:auto"><option value="start">au début</option>${r.items.map(it => `<option value="after:${esc(it.id)}">après « ${esc(String(it.label).slice(0, 40))} »</option>`).join('')}<option value="end" selected>à la fin</option></select>
    <button type="button" data-insgo="${esc(r.a.id)}" title="Ajoute ce test à la squad, à la position choisie">➕ Insérer</button></div></details>`;
  // Chaque test de la squad s'affiche avec ses étapes ; les TNR proposés se valident ici (un par un ou tous)
  const itemsHtml = (r) => {
    const pend = r.items.filter(it => it.tnr && !it.validated).length;
    return insHtml(r) + (pend ? `<div class="acts" style="margin:2px 0"><button type="button" data-tnrokall="${esc(r.a.id)}" title="Valider tous les TNR proposés de cette squad">✅ Valider les ${pend} TNR proposé(s)</button></div>` : '')
      + (r.items.map(it => `<div style="border-left:3px solid ${it.tnr ? (it.validated ? '#15803d' : '#d97706') : 'var(--bd,#ddd)'};padding:2px 6px;margin:3px 0">
        <div style="display:flex;gap:6px;align-items:flex-start"><label style="display:flex;gap:6px;align-items:flex-start;font-weight:400;flex:1"><input type="checkbox" data-it="${esc(it.id)}" style="width:auto;margin-top:3px" ${it.on ? 'checked' : ''}><span>${esc(it.label)} <span class="meta">· ${esc(it.kind)} · ${it.steps.length} étape(s)${it.why ? ' — ' + esc(it.why) : ''}</span>${it.tnr ? (it.validated ? ' <b style="color:#15803d">✅ validé</b>' : ' <b style="color:#d97706">⏳ à valider</b>') : ''}</span></label>
        <button type="button" data-itmv="${esc(r.a.id)}|${esc(it.id)}|-1" title="Monter ce test dans la squad">⬆</button><button type="button" data-itmv="${esc(r.a.id)}|${esc(it.id)}|1" title="Descendre ce test dans la squad">⬇</button>
        ${it.tnr && !it.validated ? `<button type="button" data-tnrok="${esc(r.a.id)}|${esc(it.id.slice(4))}" title="Valider ce TNR : il sera coché pour la composition">✅ Valider</button>` : ''}${it.tnr ? `<button type="button" data-tnrdel="${esc(r.a.id)}|${esc(it.id.slice(4))}" title="Supprimer ce TNR proposé" style="padding:0 6px">✖</button>` : ''}</div>
        <details style="margin-left:24px"><summary class="meta" style="cursor:pointer">👁 Voir les étapes</summary><ol class="qa-steps">${it.steps.map(st => `<li>${esc(st.action)}${st.expected ? ' <span class="meta">→ ' + esc(st.expected) + '</span>' : ''}</li>`).join('')}</ol></details></div>`).join('')
      || '<span class="meta">Aucun test : renseigne les étapes E2E de la squad (Agents) ou propose des TNR.</span>');
  };
  const card = add('plan card-in', `<h3>🔗 Test E2E <span class="meta" style="font-weight:400">— parcours de bout en bout</span>${typeof figmaTglHtml === 'function' ? ' ' + figmaTglHtml() : ''}</h3>
    <div class="meta">1. Coche les squads et leurs tests (étapes E2E, modèles, scénarios, <b>TNR proposés</b>). 2. <b>Compose</b> : les tests s’affichent ci-dessous <b>avant exécution</b>, tu peux les modifier. 3. Tes modifications sont <b>enregistrées</b> dans le scénario puis exécutées. <b data-e2e-env></b></div>
    <label>Scénario E2E enregistré<select data-e2e="scn"><option value="">➕ Nouveau scénario E2E</option>${e2eScns.map(sc => `<option value="${esc(sc.id)}">${esc(sc.name)} (v${sc.version || 1})</option>`).join('')}</select></label>
    <label>Titre du parcours<input data-e2e="title" value="Parcours E2E"></label>
    <label>Objectif (facultatif)<input data-e2e="goal" placeholder="Ex. : un client commande en drive, le préparateur retrouve la commande"></label>
    <div style="margin:6px 0">${on.length ? on.map((r, i) => `<div class="e2e-row" data-sqrow="${esc(r.a.id)}" style="border:1px solid var(--bd);border-radius:8px;padding:6px 8px;margin:5px 0">
      <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap"><label style="display:flex;gap:8px;align-items:center;font-weight:400;flex:1"><input type="checkbox" data-sq="${esc(r.a.id)}" style="width:auto" checked><b>${i + 1}. ${esc(r.a.icon || '')} ${esc(r.a.name)}</b> <span class="meta">· ${r.o.site === 'bo' ? 'back-office' : 'site client'}</span></label><button type="button" data-tnr="${esc(r.a.id)}" title="Relit les tests existants de la squad et les tickets Jira (lecture seule) pour proposer des TNR">🧪 Proposer des TNR</button></div>
      <div class="meta" data-tnrst="${esc(r.a.id)}"></div>
      <div style="margin-left:24px" data-sqitems="${esc(r.a.id)}">${itemsHtml(r)}</div></div>`).join('') : '<div class="meta">Aucune squad n’a l’option E2E : active-la dans Agents.</div>'}</div>
    ${off.length ? `<div class="meta">Sans option E2E : ${off.map(r => esc(r.a.icon + ' ' + r.a.name)).join(' · ')}</div>` : ''}
    <div data-e2e-saved></div>
    <label style="display:flex;gap:6px;align-items:center;font-weight:400"><input type="checkbox" data-e2e="ai" style="width:auto" checked> Relier les squads avec l’IA (transitions, doublons, valeurs à transmettre) — décoché : assemblage direct</label>
 <label style="display:flex;gap:6px;align-items:center;font-weight:400;color:#b91c1c"><input type="checkbox" data-e2e="pay" style="width:auto"> 💳 Valider la commande et payer à la fin du parcours (carte de test, environnement de recette uniquement)</label>
    <label style="display:flex;gap:6px;align-items:center;font-weight:400"><input type="checkbox" data-e2e="save" style="width:auto" checked> Enregistrer comme scénario E2E (nouvelle version à chaque modification)</label>
    <div class="acts"><button class="primary" data-e2e-go="compose">👁 Composer et afficher les tests</button><button data-e2e-go="agents">⚙ Options E2E des squads</button></div>
    <div data-e2e-status class="meta"></div>
    <div data-e2e-prev style="display:none;border-top:1px solid var(--bd);margin-top:8px;padding-top:6px"></div>`, true);
  const q = (s) => card.querySelector(s);
  const st = (t) => { q('[data-e2e-status]').textContent = t; };
  const savedApi = typeof e2eSavedMount === 'function' ? await e2eSavedMount(card, (sel) => card.querySelector(sel)).catch(() => null) : null;
  activeEnv().then(e => { q('[data-e2e-env]').textContent = `🔒 Environnement figé pendant l’exécution : ${e.label || e.id}.`; }).catch(() => {});
  const siteOpts = (cfg.sites || []).map(s => `<option value="${esc(s.id)}">${esc(s.label || s.id)}</option>`).join('') || '<option value="front">front</option><option value="bo">bo</option>';

  /* ----- Aperçu éditable avant exécution ----- */
  const stepHtml = (s, k) => `<div class="e2e-step" data-k="${k}" style="border:1px solid var(--bd);border-radius:6px;padding:4px 6px;margin:4px 0">
    <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap"><b data-n class="qa-stepn"></b>${s.squad ? `<span class="meta">${esc(s.squad)}</span>` : ''}<select data-pv="site" style="width:auto">${siteOpts}</select><span style="flex:1"></span>
      <button type="button" data-pvact="up" title="Monter">⬆</button><button type="button" data-pvact="down" title="Descendre">⬇</button><button type="button" data-pvact="del" title="Supprimer l’étape">✖</button></div>
    <label>Action<textarea data-pv="action" rows="2">${esc(s.action || '')}</textarea></label><label>Résultat attendu<textarea data-pv="expected" rows="2">${esc(s.expected || '')}</textarea></label></div>`;
  const renumber = () => q('[data-e2e-prev]').querySelectorAll('.e2e-step').forEach((el, i) => { el.querySelector('[data-n]').textContent = 'Pas ' + (i + 1); });
  const showPrev = (tc, note) => {
    card._tc = tc; card._orig = JSON.parse(JSON.stringify(tc.steps));
    const box = q('[data-e2e-prev]'); box.style.display = '';
    box.innerHTML = `<div><b>👁 Tests à exécuter — ${esc(tc.title)}</b> <span class="meta">(${tc.steps.length} étapes)</span></div><div class="meta" data-pvnote>${esc(note || '')}</div>
      <div data-pvlist>${tc.steps.map((s, k) => stepHtml(s, k)).join('')}</div>
      <div class="acts"><button type="button" data-pvact="add">➕ Ajouter une étape</button></div>
      <div class="acts"><button class="primary" data-e2e-go="run">▶ Exécuter ce parcours (modifications enregistrées)</button><button data-e2e-go="save">💾 Enregistrer les modifications</button><button data-e2e-go="editor">✏ Ouvrir dans l’éditeur</button></div>`;
    box.querySelectorAll('.e2e-step').forEach((el, k) => { el.querySelector('[data-pv=site]').value = tc.steps[k].site || 'front'; });
    renumber();
  };
  const readPrev = () => {
    const tc = card._tc; if (!tc) return null;
    const steps = [...q('[data-e2e-prev]').querySelectorAll('.e2e-step')].map(el => {
      const o = card._orig[el.dataset.k] || {};
      const act = el.querySelector('[data-pv=action]').value.trim();
      return { ...o, rp: act === String(o.action || '').trim() ? o.rp : undefined, action: act, expected: el.querySelector('[data-pv=expected]').value.trim() || 'L’étape se déroule sans erreur et la page affiche le résultat attendu', site: el.querySelector('[data-pv=site]').value };
    }).filter(s => s.action);
    if (!steps.length) throw new Error('Le parcours ne contient plus aucune étape.');
    tc.steps = steps; lastSuite.testCases = [tc];
    return tc;
  };
  /** Enregistre le parcours (nouvelle version seulement s'il a changé). Retourne le scénario ou null. */
  const saveE2E = async () => {
    const id = q('[data-e2e=scn]').value || lastSuite.scenarioId || undefined;
    let sc = id ? await getScenario(id) : null;
    if (sc) { const old = new Map((sc.suite.testCases || []).map(t => [t.id, caseSigOf(t)])); if ((lastSuite.testCases || []).length === old.size && lastSuite.testCases.every(t => old.get(t.id) === caseSigOf(t))) { lastSuite.scenarioId = sc.id; lastSuite.scenarioVersion = sc.version; return { sc, changed: false }; } }
    sc = await saveScenario({ id, name: id ? undefined : (q('[data-e2e=title]').value.trim() || 'Parcours E2E'), suite: lastSuite, agentId: lastSuite.agent.id });
    lastSuite.scenarioId = sc.id; lastSuite.scenarioVersion = sc.version;
    const sel = q('[data-e2e=scn]');
    if (![...sel.options].some(o => o.value === sc.id)) sel.add(new Option(`${sc.name} (v${sc.version})`, sc.id));
    [...sel.options].forEach(o => { if (o.value === sc.id) o.textContent = `${sc.name} (v${sc.version})`; }); sel.value = sc.id;
    return { sc, changed: true };
  };

  const applySel = (sel) => {
    card.querySelectorAll('[data-sq]').forEach(c => { const f = sel.find(x => x.id === c.dataset.sq); c.checked = !!f; });
    card.querySelectorAll('[data-sqrow]').forEach(row => { const f = sel.find(x => x.id === row.dataset.sqrow); row.querySelectorAll('[data-it]').forEach(c => { c.checked = !!f && f.items.includes(c.dataset.it); }); });
  };
  // Choisir un scénario enregistré : ses étapes ENREGISTRÉES (avec tes modifications) s'affichent, sans recomposer
  q('[data-e2e=scn]').addEventListener('change', async (e) => {
    const sc = e2eScns.find(x => x.id === e.target.value) || (e.target.value ? await getScenario(e.target.value) : null);
    if (!sc) return;
    if (sc.suite.e2eSel && savedApi) savedApi.restore(sc.suite.e2eSel.saved || []);
    if (sc.suite.e2eSel) { applySel(sc.suite.e2eSel.squads || []); q('[data-e2e=title]').value = sc.suite.e2eSel.title || sc.name; q('[data-e2e=goal]').value = sc.suite.e2eSel.goal || ''; }
    lastSuite = normalizeSuite(JSON.parse(JSON.stringify(sc.suite)));
    lastSuite.agent = sc.suite.agent || lastSuite.agent; lastSuite.e2eSel = sc.suite.e2eSel; lastSuite.scenarioId = sc.id; lastSuite.scenarioVersion = sc.version;
    const tc = lastSuite.testCases[0]; if (!tc) { st('⚠ Ce scénario ne contient aucun cas.'); return; }
    showPrev(tc, `Parcours enregistré (version ${sc.version || 1}) avec ses modifications. « Composer » le reconstruit depuis les squads cochées (nouvelle version).`);
    st(`✔ Scénario « ${sc.name} » chargé : relis-le puis exécute.`);
  });

  card.addEventListener('click', async (e) => {
    // Étapes de l'aperçu : monter / descendre / supprimer / ajouter
    const pa = e.target.closest('[data-pvact]');
    if (pa) {
      const act = pa.dataset.pvact, list = q('[data-pvlist]'), el = pa.closest('.e2e-step');
      if (act === 'add') { const d = document.createElement('div'); d.innerHTML = stepHtml({ squad: '' }, ''); const n = d.firstElementChild; list.appendChild(n); n.querySelector('[data-pv=site]').value = 'front'; }
      else if (act === 'del') el.remove();
      else if (act === 'up' && el.previousElementSibling) list.insertBefore(el, el.previousElementSibling);
      else if (act === 'down' && el.nextElementSibling) list.insertBefore(el.nextElementSibling, el);
      renumber(); return;
    }
    // Position des tests d'une squad : déplacer un test / insérer un scénario ou test enregistré
    const redrawSq = (r, check) => {
      const keep = new Set([...card.querySelectorAll(`[data-sqitems="${r.a.id}"] [data-it]:checked`)].map(c => c.dataset.it)); if (check) keep.add(check);
      r.order = r.items.map(i => i.id); card.querySelector(`[data-sqitems="${r.a.id}"]`).innerHTML = itemsHtml(r);
      card.querySelectorAll(`[data-sqitems="${r.a.id}"] [data-it]`).forEach(c => { c.checked = keep.has(c.dataset.it); });
    };
    const imv = e.target.closest('[data-itmv]');
    if (imv) {
      const [aid, iid, d] = imv.dataset.itmv.split('|'), r = rows.find(x => x.a.id === aid), i = r.items.findIndex(x => x.id === iid), j = i + (+d);
      if (i >= 0 && j >= 0 && j < r.items.length) { [r.items[i], r.items[j]] = [r.items[j], r.items[i]]; redrawSq(r); }
      return;
    }
    const igo = e.target.closest('[data-insgo]');
    if (igo) {
      const r = rows.find(x => x.a.id === igo.dataset.insgo), box = igo.parentNode;
      const c = savedCases[+box.querySelector('[data-ins=sc]').value], pos = box.querySelector('[data-ins=pos]').value; if (!c) return;
      const rp = typeof pwsValidReplay === 'function' ? pwsValidReplay(c.t) : null, o = agentE2E(r.a);
      const item = { id: 'x:' + c.sid + ':' + c.tid + ':' + Math.random().toString(36).slice(2, 5), kind: '📼 Enregistré · ' + c.sname, label: c.title, on: true, extra: true,
        steps: c.t.steps.map((st, k) => ({ action: st.action, expected: st.expected, site: st.site || o.site, squad: r.a.name, rp: st.rp || (rp ? rp[k] : undefined) })) };
      let at = r.items.length; if (pos === 'start') at = 0; else if (pos.startsWith('after:')) { const k = r.items.findIndex(x => x.id === pos.slice(6)); at = k < 0 ? r.items.length : k + 1; }
      r.items.splice(at, 0, item); (r.extras = r.extras || []).push(item); redrawSq(r, item.id);
      const msg = card.querySelector(`[data-tnrst="${r.a.id}"]`); if (msg) msg.textContent = `📼 « ${c.title} » inséré (${item.steps.length} étape(s)) à la position ${at + 1} de ${r.a.name} et coché pour la composition.`;
      return;
    }
    // TNR : validation (un ou tous) — le TNR validé est coché pour la composition
    const tok = e.target.closest('[data-tnrok],[data-tnrokall]');
    if (tok) {
      const all = tok.dataset.tnrokall != null; const [aid, tid] = (all ? tok.dataset.tnrokall + '|' : tok.dataset.tnrok).split('|');
      const store = await e2eTnrGet(); const now = new Date().toISOString(); let n = 0;
      (store[aid] || []).forEach(c => { if ((all || c.id === tid) && !c.validated) { c.validated = true; c.validatedAt = now; n++; } });
      await e2eTnrSet(store);
      const r = rows.find(x => x.a.id === aid); const keep = new Set([...card.querySelectorAll(`[data-sqitems="${aid}"] [data-it]:checked`)].map(c => c.dataset.it));
      r.items = e2eKeepOrder(r, await e2eSquadItems(r.a)); card.querySelector(`[data-sqitems="${aid}"]`).innerHTML = itemsHtml(r);
      card.querySelectorAll(`[data-sqitems="${aid}"] [data-it]`).forEach(c => { if (keep.has(c.dataset.it)) c.checked = true; });
      const msg = card.querySelector(`[data-tnrst="${aid}"]`); if (msg) msg.textContent = `✅ ${n} TNR validé(s) pour ${r.a.name} : cochés pour la composition.`;
      return;
    }
    // TNR : suppression d'un TNR proposé
    const td = e.target.closest('[data-tnrdel]');
    if (td) {
      const [aid, tid] = td.dataset.tnrdel.split('|'), store = await e2eTnrGet();
      store[aid] = (store[aid] || []).filter(c => c.id !== tid); await e2eTnrSet(store);
      const r = rows.find(x => x.a.id === aid); r.items = e2eKeepOrder(r, await e2eSquadItems(r.a)); card.querySelector(`[data-sqitems="${aid}"]`).innerHTML = itemsHtml(r); return;
    }
    // TNR : proposition pour une squad
    const tb = e.target.closest('[data-tnr]');
    if (tb) {
      const aid = tb.dataset.tnr, r = rows.find(x => x.a.id === aid), msg = card.querySelector(`[data-tnrst="${aid}"]`);
      tb.disabled = true;
      try {
        const res = await e2eProposeTnr(r.a, (t) => { msg.textContent = t; });
        const checked = new Set([...card.querySelectorAll(`[data-sqitems="${aid}"] [data-it]:checked`)].map(c => c.dataset.it));
        r.items = e2eKeepOrder(r, await e2eSquadItems(r.a)); card.querySelector(`[data-sqitems="${aid}"]`).innerHTML = itemsHtml(r);
        card.querySelectorAll(`[data-sqitems="${aid}"] [data-it]`).forEach(c => { c.checked = checked.has(c.dataset.it) || res.cases.some(k => 'tnr:' + k.id === c.dataset.it); });
        msg.textContent = `🧪 ${res.cases.length} TNR proposé(s) et cochés — relecture de ${r.items.length - res.cases.length} test(s) existant(s), ${res.fails} échec(s) récent(s), ${res.jiraCount} ticket(s) Jira${res.jiraNote ? ' · ' + res.jiraNote : ''}. Décoche ceux que tu ne veux pas.`;
      } catch (err) { msg.textContent = '❌ ' + err.message; }
      tb.disabled = false; return;
    }
    const b = e.target.closest('[data-e2e-go]'); if (!b) return;
    const go = b.dataset.e2eGo;
    if (go === 'agents') { chrome.tabs.create({ url: chrome.runtime.getURL('agents.html') }); return; }
    b.disabled = true;
    try {
      if (go === 'compose') {
        const sel = rows.filter(r => r.items).map(r => ({ id: r.a.id, on: (card.querySelector(`[data-sq="${r.a.id}"]`) || {}).checked, items: [...card.querySelectorAll(`[data-sqrow="${r.a.id}"] [data-it]`)].filter(c => c.checked).map(c => c.dataset.it) })).filter(x => x.on && x.items.length);
        const parts = sel.map(x => { const r = rows.find(y => y.a.id === x.id); const its = r.items.filter(it => x.items.includes(it.id)); return { agent: r.a, labels: its.map(it => it.label), steps: its.flatMap(it => it.steps) }; }).filter(p => p.steps.length);
        let savedPicks = [];
        if (savedApi) { const ex = await savedApi.parts(); savedPicks = savedApi.snapshot(); parts.unshift(...ex.pre); parts.push(...ex.post); }
        if (!parts.length) { st('⚠ Coche au moins une squad avec un test, ou un scénario enregistré.'); b.disabled = false; return; }
        st('⏳ Composition du parcours…');
        const title = q('[data-e2e=title]').value.trim() || 'Parcours E2E', goal = q('[data-e2e=goal]').value.trim();
        const { tc, ia } = await e2eCompose({ parts, title, goal, useAI: q('[data-e2e=ai]').checked && !savedPicks.length, pay: q('[data-e2e=pay]').checked });
        const orch = cfg.agents.find(a => a.kind === 'orchestrator') || {};
        const keepId = q('[data-e2e=scn]').value || undefined;
        lastSuite = normalizeSuite({ stories: [], testCases: [tc], request: 'Parcours E2E : ' + parts.map(p => p.agent.name).join(' → ') });
        lastSuite.agent = { id: orch.id || 'orchestrateur', name: orch.name || 'Orchestrateur E2E', icon: orch.icon || '🎯', kind: 'orchestrator' };
        lastSuite.e2eSel = { squads: sel, title, goal, saved: savedPicks };
        if (keepId) { const old = await getScenario(keepId); if (old) { lastSuite.scenarioId = old.id; lastSuite.scenarioVersion = old.version; const oc = (old.suite.testCases || [])[0]; if (oc) lastSuite.testCases[0].id = oc.id; } }
        showPrev(lastSuite.testCases[0], `${lastSuite.testCases[0].steps.length} étapes, ${parts.length} squad(s)${ia ? ', transitions par l’IA' : ', assemblage direct'}. Rien n’est exécuté tant que tu n’as pas cliqué sur « Exécuter ».`);
        st('✔ Parcours composé : relis et modifie les étapes ci-dessous.');
      } else {
        const tc = readPrev(); if (!tc) { b.disabled = false; return; }
        if (go === 'save' || (go === 'run' && (q('[data-e2e=save]').checked || lastSuite.scenarioId)) || go === 'editor' && lastSuite.scenarioId) {
          const { sc, changed } = await saveE2E();
          st(changed ? `💾 Enregistré : scénario « ${sc.name} » version ${sc.version}.` : `✔ Aucune modification : scénario « ${sc.name} » version ${sc.version} inchangé.`);
        }
        if (go !== 'save') { setMode('tc'); await showEditor(); }
        if (go === 'run') {
          if (q('[data-e2e=pay]').checked && document.getElementById('payRun')) document.getElementById('payRun').checked = true;
          st('▶ Exécution du parcours enregistré…'); runCampaign(lastSuite.testCases);
        }
      }
    } catch (err) { st('❌ ' + err.message); }
    b.disabled = false;
  });
}

const _e2eBtn = document.getElementById('modeE2E');
if (_e2eBtn) { _e2eBtn.onclick = () => openE2ECard(); moduleOn('e2e').then(on => { if (!on) _e2eBtn.style.display = 'none'; }); }
