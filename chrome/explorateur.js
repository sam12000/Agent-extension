// 🧭 Agent explorateur (l’Explorateur, chatbot libre : voir loup.js) : lit une page (Jira ou autre : onglet actif), un ticket Jira (lecture seule) ou un texte collé, en tire le besoin,
// les instructions et les critères d'acceptation, les RESTITUE EN LANGAGE NATUREL pour validation, puis exécute les tests sur les domaines
// autorisés de l'outil. Il peut appeler d'autres agents du QA007 : scénarios enregistrés, agent accessibilité, agent juridique.
// Rien n'est inventé : tout vient du texte lu. Paiement : mêmes garde-fous que le reste de l'outil (case 💳 + recette).

const SCOUT_SYSTEM = `Tu es l'agent EXPLORATEUR d'un outil de test logiciel. On te donne un texte lu dans une page (ticket Jira, spécification, page de site) et la liste des scénarios enregistrés et des agents appelables.
Ton rôle : comprendre ce qu'il faut tester, puis proposer un plan d'exécution que la testeuse validera.
RÈGLES : n'invente aucune règle, donnée de test, adresse ou critère absent du texte ; ce qui manque va dans "manque". Les critères d'acceptation sont recopiés tels qu'écrits.
Les étapes sont de 4 types : "qa" (l'agent de test exécute des actions sur le site, avec un résultat attendu vérifiable), "scenario" (rejoue un scénario enregistré : "ref" = son id EXACT dans la liste, sinon n'utilise pas ce type), "a11y" (audit d'accessibilité de la page courante), "legal" (audit juridique e-commerce de la page courante), "cyber" (analyse passive de sécurité de la page courante), "perf" (mesure de performance de la page courante). N'appelle jamais un agent de squad : pour une étape "qa", comprends toi-même le besoin à partir du texte lu et écris des gestes précis et des résultats attendus observables ; si le texte ne suffit pas, mets la question dans "manque". Appelle a11y / legal / scenario seulement si le texte le demande ou si c'est clairement utile (ex. un scénario de connexion en prérequis).
Réponds UNIQUEMENT en JSON : {"comprehension":"2 à 5 phrases en français courant : ce que tu as lu et compris","besoin":"le besoin en une phrase","instructions":["…"],"criteres":["critères d'acceptation écrits"],"manque":["informations absentes qui bloqueraient un test"],"hypotheses":["ce que tu supposes, à confirmer"],"etapes":[{"titre":"…","type":"qa|scenario|a11y|legal|cyber|perf","ref":"id du scénario (type scenario)","startUrl":"adresse citée dans le texte ou vide","actions":[{"action":"geste précis","expected":"résultat attendu observable"}],"critere":"critère d'acceptation couvert (texte exact) ou vide","pourquoi":"1 phrase"}]}. 10 étapes au plus.`;

async function scoutReadTab(tab) {
  const [r] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: () => ({ title: document.title, url: location.href, text: (document.body ? document.body.innerText : '').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').slice(0, 12000) }) });
  const o = r && r.result; if (!o || !o.text.trim()) throw new Error('Page vide ou illisible (onglet protégé).');
  return { title: o.title, url: o.url, text: o.text, src: 'page de l’onglet actif' };
}
async function scoutReadJira(keys) {
  const parts = [], errs = [];
  for (const k of keys.slice(0, 5)) {
    try { const s = await fetchStory(k); parts.push(`## Ticket ${s.key} — ${s.summary}\nType : ${s.type || ''} · Statut : ${s.status || ''}\n${tcTicketText(s)}`); } catch (e) { errs.push(`${k} : ${e.message}`); }
  }
  if (!parts.length) throw new Error('Lecture Jira impossible' + (errs.length ? ' — ' + errs.join(' | ') : ''));
  return { title: keys.join(', '), url: '', text: parts.join('\n\n').slice(0, 12000), src: 'ticket(s) Jira (lecture seule)', errs };
}
/** Plan normalisé : étapes valides uniquement (scénarios inexistants écartés avec un avertissement). */
function scoutNormalize(j, scenarios, agents = []) {
  const warn = [], byId = new Map(scenarios.map(s => [s.id, s]));
  const steps = (Array.isArray(j.etapes) ? j.etapes : []).slice(0, 10).map((e, i) => {
    const type = ['qa', 'scenario', 'a11y', 'legal', 'cyber', 'perf'].includes(e.type) ? e.type : 'qa';
    const st = { id: 'E' + (i + 1), title: String(e.titre || 'Étape ' + (i + 1)).slice(0, 140), type, ref: e.ref || '', agent: type === 'qa' && agents.some(a => a.id === e.agent) ? e.agent : '', startUrl: String(e.startUrl || '').trim(), why: String(e.pourquoi || ''), critere: String(e.critere || '').trim(),
      actions: (Array.isArray(e.actions) ? e.actions : []).filter(a => a && a.action).slice(0, 12).map(a => ({ action: String(a.action), expected: String(a.expected || '') })) };
    if (type === 'scenario' && !byId.has(st.ref)) { warn.push(`Étape ${st.id} : scénario « ${st.ref || '?'} » introuvable, écartée.`); return null; }
    if (type === 'qa' && !st.actions.length) { warn.push(`Étape ${st.id} : aucune action décrite, écartée.`); return null; }
    return st;
  }).filter(Boolean);
  // Une seule étape par agent (accessibilité / juridique) : les « contrôles » découpés par le modèle deviennent des ATTENDUS vérifiés dans cette étape
  const merged = [];
  for (const st of steps) {
    const chk = { titre: st.title, attendu: (st.actions.map(a => a.expected).filter(Boolean).join(' ; ') || st.critere || st.title) };
    const first = (st.type === 'a11y' || st.type === 'legal') ? merged.find(x => x.type === st.type) : null;
    if (st.type === 'cyber' || st.type === 'perf') { if (!merged.some(x => x.type === st.type)) merged.push(st); continue; }
    if (first) { first.checks.push(chk); if (st.critere && !first.critere.includes(st.critere)) first.critere += (first.critere ? ' ; ' : '') + st.critere; if (!warn.some(w => w.startsWith('Contrôles ' + st.type))) warn.push('Contrôles ' + st.type + ' regroupés : un seul audit ' + (st.type === 'a11y' ? 'd’accessibilité' : 'juridique') + ', chaque contrôle est vérifié comme un attendu.'); }
    else { if (st.type === 'a11y' || st.type === 'legal') st.checks = [chk]; merged.push(st); }
  }
  merged.forEach((st, i) => { st.id = 'E' + (i + 1); });
  return { comprehension: String(j.comprehension || ''), besoin: String(j.besoin || ''), instructions: (j.instructions || []).map(String).slice(0, 20), criteres: (j.criteres || []).map(String).slice(0, 30), manque: (j.manque || []).map(String).slice(0, 12), hypotheses: (j.hypotheses || []).map(String).slice(0, 12), steps: merged, warn };
}
/** Étape → phrase en français courant. */
function scoutSentence(st, scenarios) {
  if (st.type === 'scenario') { const sc = scenarios.find(s => s.id === st.ref); return `j’appelle le scénario enregistré « ${sc ? sc.name : st.ref} »`; }
  if (st.type === 'a11y') return 'je lance l’audit d’accessibilité' + (st.blocs && st.blocs.length ? ' sur le bloc ciblé' : ' sur la page courante') + (st.checks && st.checks.length ? ' et je vérifie ' + st.checks.length + ' attendu(s) : ' + st.checks.map(c => c.attendu).join(' ; ').slice(0, 300) : '');
  if (st.type === 'legal') return 'je lance l’agent juridique sur la page courante';
  if (st.type === 'cyber') return 'j’appelle l’agent cyber : analyse passive de sécurité de la page courante';
  if (st.type === 'perf') return 'j’appelle l’agent performance : mesure de la page courante';
  if (st.agent) { const ag = (typeof scoutAgents !== 'undefined' ? scoutAgents : []).find(a => a.id === st.agent); return 'j’appelle l’agent « ' + (ag ? ag.name : st.agent) + ' » : ' + st.actions.map(a => a.action).join(' puis ').slice(0, 200); }
  return 'agent QA : ' + st.actions.map(a => a.action).join(' puis ').slice(0, 220);
}

/** Exécution des étapes validées : tests par l'agent QA, scénarios rejoués, sous-agents accessibilité / juridique. */
let execFocusSel = [];   // blocs de focus de l'exécution en cours (sélecteurs CSS) : repérés dans l'instantané lu par l'IA
let scoutAgents = [];   // agents de test connus (renseigné par l’Explorateur : id, name, scope)
let scoutSuiteUsed = null;   // jeu de cas généré par la dernière exploration (pour le rouvrir dans l'éditeur)
async function scoutExecute(steps, source, plan, scenarios, say, ui) {
  if (typeof qaScoutAllowed === 'function') {   // offre Pro : seulement les tests autorisés
    const al = await qaScoutAllowed();
    if (al) { const out = steps.filter(s => !al.includes(s.type)); if (out.length) { say('🔒 ' + out.length + ' phase(s) non incluse(s) dans votre offre ignorée(s) : ' + [...new Set(out.map(s => (window.qaScoutLabels || {})[s.type] || s.type))].join(', ') + '. Elles sont disponibles avec l’offre Complète.'); steps = steps.filter(s => al.includes(s.type)); } if (!steps.length) throw new Error('Aucune phase autorisée par votre offre : l’Explorateur Pro lance les scénarios enregistrés, l’audit accessibilité et la mesure de performance.'); }
  }
  const post = (h) => (ui && ui.html ? ui.html(h) : add('bot', h, true));
  if (typeof run !== 'undefined' && run) throw new Error('Une exécution est déjà en cours.');
  const tab = await getTab(); const res = [];           // { step, verdict, detail, caseIds }
  let batch = [];                                         // { step, cases:[…] }
  const flush = async () => {
    if (!batch.length) return; const all = batch.flatMap(b => b.cases); const cur = batch; batch = [];
    say(`▶ Exécution de ${all.length} cas…`);
    // runCampaign s'appuie sur le « jeu de cas courant » du panneau : on lui en fournit un temporaire (le jeu de l'utilisateur est restauré ensuite)
    const keep = lastSuite; let camp; scoutSuiteUsed = null; const agId = cur[0].agent || '', cfgKeep = agId ? (await chrome.storage.local.get('agentsCfg')).agentsCfg : undefined;
    execFocusSel = (cur.flatMap(b => b.step.blocs || [])).filter(Boolean);
    try { if (agId) { const gc = await getAgentsConfig(); await chrome.storage.local.set({ agentsCfg: { ...(cfgKeep || {}), agents: gc.agents, activeId: agId } }); say('🤖 Agent appelé : ' + ((gc.agents.find(a => a.id === agId) || {}).name || agId)); }
      const ag = await getActiveAgent().catch(() => null); lastSuite = normalizeSuite({ stories: [], testCases: all, request: 'Exploration de l’Explorateur : ' + (source.title || '') }); if (ag) lastSuite.agent = { id: ag.id, name: ag.name, icon: ag.icon, kind: ag.kind }; scoutSuiteUsed = lastSuite; camp = await runCampaign(all, { title: 'Exploration de l’Explorateur' }); }
    finally { execFocusSel = []; lastSuite = keep; if (agId) { if (cfgKeep === undefined) await chrome.storage.local.remove('agentsCfg'); else await chrome.storage.local.set({ agentsCfg: cfgKeep }); } }
    cur.forEach(b => { const runs = (camp && camp.runs || []).filter(r => b.cases.some(c => c.id === r.caseId)); const bad = runs.filter(r => r.verdict !== 'PASS');
      const why = bad.flatMap(r => (r.steps || []).filter(s => s.status === 'fail' || s.status === 'FAIL' || (s.status && !/^(pass|PASS|ok|skipped)$/.test(s.status))).slice(0, 2).map(s => '« ' + String(s.action || '').slice(0, 70) + ' » : ' + String(s.reason || s.status || '').slice(0, 160))).slice(0, 2);
      res.push({ step: b.step, verdict: !runs.length ? 'none' : bad.length ? 'FAIL' : 'PASS', failedActions: bad.flatMap(r => (r.steps || []).filter(s => s.status && !/^(pass|PASS|ok|skipped)$/.test(s.status))), detail: `${runs.length - bad.length}/${b.cases.length} cas réussis` + (why.length ? ' — échec : ' + why.join(' ; ') : bad.length ? ' — échec sans détail (voir le rapport d’exécution)' : ''), caseIds: b.cases.map(c => c.id), cases: b.cases, runs }); });
  };
  for (const st of steps) {
    if (st.startUrl && /^https?:/.test(st.startUrl) && !(await isAllowedUrl(st.startUrl))) { res.push({ step: st, verdict: 'none', detail: 'domaine hors périmètre' }); continue; }
    if ((st.type === 'qa' || st.type === 'scenario') && batch.length && batch[0].agent !== (st.agent || '')) await flush();
    if (st.type === 'qa') {
      batch.push({ agent: st.agent || '', step: st, cases: [{ id: 'SCOUT-' + st.id, storyKey: '', title: st.title, criteria: st.critere ? [st.critere] : [], type: 'Nominal', priority: 'P2', owner: '', preconditions: (st.blocs && st.blocs.length ? 'FOCUS DU TEST : ne vérifier que le(s) bloc(s) « ' + st.blocs.join(' » et « ') + ' » (les éléments marqués ⟦BLOC⟧ dans l’instantané en font partie ; si le bloc est un bouton ou un champ, c’est cet élément) ; ignorer le reste de la page.' : ''), data: '', startUrl: st.startUrl || (tab && /^https?:/.test(tab.url || '') ? tab.url : ''), proof: true, automatable: true, source: 'Agent explorateur · ' + source.src, steps: st.actions.map(a => ({ action: a.action, data: '', expected: a.expected })), status: 'validated' }] });
    } else if (st.type === 'scenario') {
      const sc = await getScenario(st.ref); const suite = sc ? await combineScenarios([sc]) : null;
      if (!suite) { res.push({ step: st, verdict: 'none', detail: 'scénario sans cas validé rejouable' }); continue; }
      const ids = new Map(suite.testCases.map(c => [c.id, st.id + '-' + c.id]));
      const cs = suite.testCases.map(c => ({ ...c, id: ids.get(c.id), dependsOn: c.dependsOn && ids.has(c.dependsOn) ? ids.get(c.dependsOn) : null }));
      batch.push({ agent: '', step: st, cases: cs });
    } else {
      await flush(); const t2 = await getTab();
      if (!t2 || !/^https?:/.test(t2.url || '') || !(await isAllowedUrl(t2.url))) { res.push({ step: st, verdict: 'none', detail: 'onglet actif hors périmètre ou non web' }); continue; }
      try {
        if (st.type === 'a11y') {
          const blocs = st.blocs && st.blocs.length ? st.blocs : [null]; let nv = 0, nb = 0, nu = 0; const ids = [], miss = [], audits = [];
          for (const b of blocs) {
            say('♿ Agent accessibilité' + (b ? ' — bloc ' + b : '') + '…');
            if (b) { const pb = await a11yBlockProbe(t2.id, b).catch(() => ({ found: false })); if (!pb.found) { miss.push(b); continue; } }
            const a = await runA11yAudit(t2.id, b ? { selector: b } : {}); if (ui && ui.agentResult) await ui.agentResult('a11y', a, t2, b);
            audits.push({ bloc: b, a, shot: b ? await a11yBlockShot(t2, b).catch(() => null) : null });
            for (const ck of (st.checks || []).slice(0, 6)) {   // attendus : l'IA lit le code du bloc (ou de la page) et rend un avis, à confirmer
              say('🔎 Attendu : ' + ck.attendu.slice(0, 80) + '…');
              try { const r = await a11yFreeCheck(t2.id, b || 'body', ck.attendu); audits[audits.length - 1].checks = (audits[audits.length - 1].checks || []).concat({ ...ck, r }); if (r.verdict === 'non conforme') nb++; else if (r.verdict === 'indéterminé') nu++; }
              catch (e) { audits[audits.length - 1].checks = (audits[audits.length - 1].checks || []).concat({ ...ck, r: { verdict: 'indéterminé', constats: [], limites: e.message } }); nu++; }
            }
            const bl = a.violations.filter(v => a11yIsBlocking(v.impact, a.impactMin)); nv += a.violations.length; nb += bl.length; ids.push(...bl.slice(0, 4).map(v => v.id));
          }
          res.push({ step: st, audits, miss, verdict: miss.length && miss.length === blocs.length ? 'none' : nb ? 'FAIL' : 'PASS', detail: `${nv} règle(s) en violation, ${nb} bloquante(s)/attendu(s) non atteint(s) (${ids.slice(0, 4).join(', ')})` + (nu ? ` · ${nu} attendu(s) indéterminé(s) à vérifier à la main` : '') + (st.blocs && st.blocs.length ? ` · ${blocs.length - miss.length}/${blocs.length} bloc(s) audité(s)` : '') + (miss.length ? ` · introuvable(s) : ${miss.join(', ')}` : '') });
        }
        else if (st.type === 'cyber') {
          say('🛡 Agent cyber : analyse passive…'); const cc = await getCyberConfig(); if (!cc.norms.length) throw new Error('aucune norme cochée dans le module Cyber');
          const cr = await cyberAnalyzeTab(t2.id, cc.norms), ko = cr.results.filter(x => x.statut === 'ko' && cyberGravRank(x.grav) <= cyberGravRank(cc.minGravite));
          const el = post(`<b>🛡 Analyse cyber — ${esc(cr.title || cr.url)}</b><div class="meta">Normes : ${cc.norms.map(cyberNormLbl).map(esc).join(', ')} · analyse passive</div><div style="margin:4px 0">${ko.length ? `<b style="color:#b91c1c">⚠ ${ko.length} faille(s) à traiter</b>` : '<b style="color:#15803d">✅ Aucune faille au-dessus du seuil</b>'}</div>${cyberTableHtml(cr.results, cc.minGravite, false)}<div class="acts"><button data-sc3="cyber">🌐 Rapport d’exécution (HTML)</button></div>`);
          if (el && el.querySelector) el.querySelector('[data-sc3=cyber]').onclick = () => download(cyberReportHtml(cr.results, cc, { url: cr.url }), 'cyber-rapport-execution.html', 'text/html');
          res.push({ step: st, cyber: { rows: cr.results, cfg: cc, url: cr.url }, verdict: ko.length ? 'FAIL' : 'PASS', detail: `${ko.length} faille(s) au-dessus du seuil « ${cc.minGravite} », ${cr.results.filter(x => x.statut === 'ok').length} contrôle(s) conforme(s)` });
        }
        else if (st.type === 'perf') {
          say('⚡ Agent performance : mesure de la page…'); const pm = await perfMeasure(t2.id); pm.tabId = t2.id; pm.cold = false; try { await perfLogAdd(pm); } catch (_) { /* historique indisponible */ }
          const pcfg = await getPerfConfig(), vals = perfValues(pm), keys = ['lcp', 'fcp', 'ttfb', 'cls', 'inp', 'tbt', 'kb', 'req'], rate = (k) => perfRate(k, vals[k], pcfg.thresh), poor = keys.filter(k => rate(k) === 'poor');
          const el = post(`<b>⚡ Mesure de performance — ${esc(perfPath(pm.url || t2.url))}</b><table style="width:100%;border-collapse:collapse;font-size:12px"><tr><th>Mesure</th><th>Valeur</th><th>Niveau</th></tr>${keys.map(k => `<tr><td>${esc((typeof PERF_LABEL !== 'undefined' && PERF_LABEL[k]) || k)}</td><td>${esc(perfFmt(k, vals[k]))}</td><td>${PERF_DOT[rate(k)]}</td></tr>`).join('')}</table><div class="acts"><button data-sc3="perf">🌐 Rapport d’exécution (HTML)</button></div>`);
          if (el && el.querySelector) el.querySelector('[data-sc3=perf]').onclick = () => download(perfReportHtml([pm], pcfg.thresh), 'performance-rapport-execution.html', 'text/html');
          res.push({ step: st, perf: { m: pm, vals, rates: Object.fromEntries(keys.map(k => [k, rate(k)])) }, verdict: poor.length ? 'FAIL' : 'PASS', detail: poor.length ? `${poor.length} mesure(s) dans le rouge : ${poor.map(k => ((typeof PERF_LABEL !== 'undefined' && PERF_LABEL[k]) || k) + ' ' + perfFmt(k, vals[k])).join(', ')}` : 'aucune mesure dans le rouge' });
        }
        else { say('⚖️ Agent juridique…' + (st.blocs && st.blocs.length ? ' (page entière : le focus sur un bloc ne s’applique pas à l’audit juridique)' : '')); const l = await runLegalAudit(t2.id); if (ui && ui.agentResult) await ui.agentResult('legal', l, t2); const nf = (l.findings || []).length; res.push({ step: st, legal: l, verdict: nf ? 'FAIL' : 'PASS', detail: `${nf} constat(s) juridique(s), ${(l.manual || []).length} point(s) à vérifier à la main` }); }
      } catch (e) { res.push({ step: st, verdict: 'none', detail: 'erreur : ' + e.message }); }
    }
  }
  await flush();
  res.sort((a, b) => a.step.id.localeCompare(b.step.id, 'fr', { numeric: true }));
  const ic = { PASS: '✅', FAIL: '❌', none: '⚠' };
  const rows = res.map(r => `<tr><td style="border:1px solid #ccc;padding:2px 4px"><b>${esc(r.step.id)}</b> ${esc(r.step.title)}<br><span class="meta">${esc({ qa: 'agent QA', scenario: 'scénario', a11y: 'agent accessibilité', legal: 'agent juridique', cyber: 'agent cyber', perf: 'agent performance' }[r.step.type])}</span></td><td style="border:1px solid #ccc;padding:2px 4px;white-space:nowrap">${ic[r.verdict]} ${r.verdict === 'none' ? 'non exécuté' : r.verdict}</td><td style="border:1px solid #ccc;padding:2px 4px">${esc(r.detail || '')}</td></tr>`).join('');
  const crit = [];
  plan.criteres.forEach((c, i) => { const n = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9à-ÿ]+/g, ' ').trim(); const rr = res.filter(r => n(r.step.critere) && (n(r.step.critere).includes(n(c).slice(0, 40)) || n(c).includes(n(r.step.critere).slice(0, 40))));
    // Un échec d'étape n'invalide le critère que si l'action en échec porte sur CE critère (mots significatifs communs) ; sinon « non conclu » avec la raison
      const words = (s) => new Set(n(s).split(' ').filter(w => w.length > 3)), common = (a, b) => { const A = words(a), B = words(b); if (!A.size || !B.size) return 0; let k = 0; A.forEach(w => { if (B.has(w)) k++; }); return k / Math.min(A.size, B.size); };
      const hits = rr.filter(r => r.verdict === 'FAIL' && (r.failedActions || []).some(a => common(a.expected || a.action, c) >= 0.5));
      const vd = !rr.length ? 'none' : hits.length ? 'FAIL' : rr.every(r => r.verdict === 'PASS') ? 'PASS' : 'none';
      crit.push({ id: 'CA' + (i + 1), text: c, verdict: vd, where: (rr.map(r => r.step.id).join(', ') || 'aucune étape ne le couvre') + (vd === 'none' && rr.some(r => r.verdict === 'FAIL') ? ' — non conclu : l’étape a échoué sur une autre action (voir son détail)' : '') }); });
  const el = post(`<b>🧭 Résultat de l’exploration</b><div class="meta">Source : ${esc(source.src)} · ${res.length} étape(s)</div><table style="border-collapse:collapse;font-size:12px;width:100%"><tr><th style="border:1px solid #ccc;text-align:left">Étape</th><th style="border:1px solid #ccc;text-align:left">Résultat</th><th style="border:1px solid #ccc;text-align:left">Détail</th></tr>${rows}</table>${crit.length && typeof acCoverageHtml === 'function' ? '<div style="margin-top:8px">' + acCoverageHtml(crit) + '</div>' : ''}<div class="acts"><button data-sc2="oracle">🔮 Ajouter les cas réussis à l’oracle</button><button data-sc2="md">⬇ Rapport Markdown</button>${scoutSuiteUsed ? '<button data-sc2="edit">✏ Modifier les cas générés (éditeur)</button>' : ''}<button data-sc2="html">🌐 Exporter le tableau (HTML avec preuves)</button></div>`);
  // Résultat PAR BLOC : quand un focus bloc est posé, chaque manquement est rattaché au bloc dont le lancement l'a produit
  const blocsAll = [...new Set(res.flatMap(r => r.step.blocs || []))];
  if (blocsAll.length) {
    const sec = blocsAll.map(b => {
      const lines = res.filter(r => (r.step.blocs || []).includes(b)).map(r => {
        const au = (r.audits || []).find(x => x.bloc === b);
        if (r.step.type === 'a11y' && (r.miss || []).includes(b)) return `<li>⚠ ${esc(r.step.id)} accessibilité : bloc introuvable sur la page, non audité.</li>`;
        if (au) { const bl = au.a.violations.filter(v => a11yIsBlocking(v.impact, au.a.impactMin)); return `<li>${bl.length ? '❌' : '✅'} ${esc(r.step.id)} accessibilité : ${au.a.violations.length} règle(s) en violation dont ${bl.length} bloquante(s)${bl.length ? ' — ' + esc(bl.slice(0, 4).map(v => v.id).join(', ')) : ''}${(au.checks || []).filter(c => c.r && c.r.verdict !== 'conforme').map(c => `<br>↳ attendu « ${esc(c.attendu.slice(0, 80))} » : ${esc(c.r.verdict)}`).join('')}</li>`; }
        const pageWide = r.step.type === 'legal' || r.step.type === 'cyber' || r.step.type === 'perf' ? ' <i>(analyse de la page entière : le résultat ne se limite pas à ce bloc)</i>' : '';
        return `<li>${ic[r.verdict]} ${esc(r.step.id)} ${esc(r.step.title)} : ${esc(r.detail)}${pageWide}${(r.runs || []).filter(u => u.verdict !== 'PASS').map(u => `<br>↳ cas ${esc(u.caseId)} en échec`).join('')}</li>`;
      });
      const bad = lines.some(l => l.includes('❌')), warn = !bad && lines.some(l => l.includes('⚠'));
      return `<div style="border:1px solid ${bad ? '#fca5a5' : '#bbf7d0'};border-radius:8px;padding:6px 8px;margin:6px 0"><b>🎯 Bloc <code>${esc(b)}</code></b> — ${bad ? '❌ manquement(s)' : warn ? '⚠ non vérifié' : '✅ aucun manquement'}<div class="meta">Résultat lié au lancement de ce bloc (focus de test).</div><ul style="margin:4px 0 0 16px;padding:0">${lines.join('')}</ul></div>`;
    }).join('');
    post(`<b>🎯 Résultat par bloc</b>${sec}`);
  }
  try { recapCard(ui && ui.agentResult ? res.filter(r => r.step.type !== 'a11y') : res, { source, say, post, rerun: (stp) => scoutExecute([stp], source, plan, scenarios, say, ui) }); } catch (e) { say('⚠ Récapitulatif indisponible : ' + e.message); }
  el.querySelector('[data-sc2=oracle]').onclick = async (ev) => { const ob = ev.currentTarget;
    const items = res.filter(r => r.cases).flatMap(r => r.cases.filter(c => r.runs.some(u => u.caseId === c.id && u.verdict === 'PASS')).map(c => ({ title: c.title, steps: c.steps, startUrl: c.startUrl, from: '🧭 ' + source.src })));
    if (!items.length) { say('Aucun cas réussi à ajouter.'); return; } const x = await oracleAddScenarios(items); ob.disabled = true; say(`🔮 ${x.added} ajouté(s) à l’oracle${x.known ? ', ' + x.known + ' déjà connu(s)' : ''}.`);
  };
  const eb = el.querySelector('[data-sc2=edit]'), suiteUsed = scoutSuiteUsed;
  if (eb) eb.onclick = async () => { lastSuite = suiteUsed; await showEditor(); add('sys', '✏ Les cas générés par l’Explorateur sont ouverts dans l’éditeur : modifie-les, valide-les, puis relance-les comme n’importe quel jeu de cas.'); };
  el.querySelector('[data-sc2=html]').onclick = () => download(scoutHtmlReport(res, crit, source, plan), 'exploration-resultats.html', 'text/html');
  el.querySelector('[data-sc2=md]').onclick = () => download(`# Exploration — ${source.title}\n\nSource : ${source.src}\n\n**Besoin** : ${plan.besoin}\n\n${plan.comprehension}\n\n## Résultats\n${res.map(r => `- ${ic[r.verdict]} ${r.step.id} ${r.step.title} (${r.step.type}) — ${r.detail || r.verdict}`).join('\n')}\n\n## Critères d’acceptation\n${crit.map(c => `- ${ic[c.verdict]} ${c.id} ${c.text} → ${c.where}`).join('\n') || '(aucun)'}\n`, 'exploration.md', 'text/markdown');
  say(`✔ Exploration terminée : ${res.filter(r => r.verdict === 'PASS').length} réussie(s), ${res.filter(r => r.verdict === 'FAIL').length} en échec, ${res.filter(r => r.verdict === 'none').length} non exécutée(s).`);
  return { res, summary: res.map(r => `${r.step.id} ${r.step.title} : ${r.verdict}${r.detail ? ' (' + r.detail + ')' : ''}`).join(' ; ') };
}

/** Export HTML autonome du tableau de résultats : par étape, les actions, l'attendu, le résultat et la preuve (captures, constats). */
function scoutHtmlReport(res, crit, source, plan) {
  const e = (x) => String(x ?? '').replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
  const ic = { PASS: '✅ PASS', FAIL: '❌ FAIL', none: '⚠ non exécuté' }, cls = { PASS: 'ok', FAIL: 'ko', none: 'bl' };
  const typ = { qa: 'agent QA', scenario: 'scénario', a11y: 'agent accessibilité', legal: 'agent juridique', cyber: 'agent cyber', perf: 'agent performance' };
  const proof = (s) => typeof proofCell === 'function' ? proofCell(s, e) : (s.screenshot ? `<td><img class="thumb" src="${s.screenshot}" alt="Capture de l’étape"></td>` : '<td class="mut">pas de capture</td>');
  const sum = res.map(r => `<tr><td><a href="#${e(r.step.id)}"><b>${e(r.step.id)}</b> ${e(r.step.title)}</a><div class="mut">${e(typ[r.step.type] || r.step.type)}</div></td><td>${e(r.step.type === 'qa' ? (r.step.actions || []).map(a => a.action).join(' ; ') : r.step.type === 'scenario' ? 'Rejouer le scénario enregistré' : r.step.type === 'cyber' ? 'Analyse cyber passive de la page' : r.step.type === 'perf' ? 'Mesure de performance de la page' : r.step.type === 'a11y' ? 'Audit d’accessibilité' + (r.step.blocs && r.step.blocs.length ? ' du/des bloc(s) ' + r.step.blocs.join(', ') : '') : 'Audit juridique de la page')}</td><td>${e(r.step.type === 'qa' ? (r.step.actions || []).map(a => a.expected).filter(Boolean).join(' ; ') || 'non précisé' : r.step.type === 'cyber' ? 'Aucune faille au-dessus du seuil' : r.step.type === 'perf' ? 'Aucune mesure dans le rouge' : r.step.type === 'a11y' ? 'Aucune violation d’impact bloquant' : r.step.type === 'legal' ? 'Aucun constat juridique' : 'Tous les cas du scénario réussis')}</td><td class="${cls[r.verdict]}">${ic[r.verdict]}</td><td>${e(r.detail || '')}</td></tr>`).join('');
  const sect = res.map(r => {
    let body = '';
    if (r.runs) body = r.runs.map(u => `<h4>${u.verdict === 'PASS' ? '✅' : '❌'} ${e(u.caseId)} — ${e(String(u.plan && u.plan.title || '').replace(/^TC-[^—]+—\s*/, ''))}</h4><div class="mut">${e(u.startUrl || '')}</div><table><tr><th>#</th><th>Action</th><th>Attendu</th><th>Statut</th><th>Constat</th><th>Preuve</th></tr>${(u.steps || []).map((s, i) => `<tr><td>${i + 1}</td><td>${e(s.action)}</td><td>${e(s.expected)}</td><td class="${s.status === 'pass' ? 'ok' : s.status === 'fail' ? 'ko' : 'bl'}">${e(s.status)}</td><td>${e(s.reason || '')}</td>${proof(s)}</tr>`).join('')}</table>`).join('');
    else if (r.audits) body = r.audits.map(x => `<h4>${x.bloc ? 'Bloc <code>' + e(x.bloc) + '</code>' : 'Page entière'} — attendu : aucune violation d’impact ${e({ critical: 'critique', serious: 'grave', moderate: 'modéré', minor: 'mineur' }[x.a.impactMin || 'serious'] || 'grave')} ou plus</h4>${x.shot ? `<img class="thumb big" src="${x.shot}" alt="Capture du bloc audité">` : ''}${(x.checks || []).length ? `<table><tr><th>Attendu</th><th>Avis (d’après le code du bloc)</th><th>Constats</th></tr>${x.checks.map(c => `<tr><td>${e(c.attendu)}</td><td class="${c.r.verdict === 'conforme' ? 'ok' : c.r.verdict === 'non conforme' ? 'ko' : 'bl'}">${e(c.r.verdict)}</td><td>${(c.r.constats || []).map(k => e((k.element || '') + ' — ' + (k.probleme || ''))).join('<br>') || e(c.r.limites || '')}</td></tr>`).join('')}</table>` : ''}${x.a.violations.length ? `<table><tr><th>Règle</th><th>Impact</th><th>Constat</th><th>Éléments (position)</th></tr>${x.a.violations.map(v => `<tr><td>${e(v.id)}</td><td>${e(v.impact || '')}</td><td>${e(v.help || '')}</td><td>${(v.nodes || []).slice(0, 6).map(n => `<code>${e(n.sel || n.target || '')}</code>`).join('<br>')}</td></tr>`).join('')}</table>` : '<p class="ok">Aucune violation détectée.</p>'}`).join('');
    else if (r.cyber) body = `<table><tr><th>Contrôle</th><th>Statut</th><th>Gravité</th><th>Constat</th><th>Correction</th></tr>${r.cyber.rows.map(x => `<tr><td>${e(x.label)}</td><td class="${x.statut === 'ko' ? 'ko' : 'ok'}">${x.statut === 'ko' ? 'Faille' : 'Conforme'}</td><td>${e(x.statut === 'ko' ? x.grav : '')}</td><td>${e(x.constat || '')}</td><td>${e(x.reco || '')}</td></tr>`).join('')}</table>`;
    else if (r.perf) body = `<table><tr><th>Mesure</th><th>Valeur</th><th>Niveau</th></tr>${Object.keys(r.perf.vals).map(k => `<tr><td>${e((typeof PERF_LABEL !== 'undefined' && PERF_LABEL[k]) || k)}</td><td>${e(perfFmt(k, r.perf.vals[k]))}</td><td>${e(r.perf.rates[k])}</td></tr>`).join('')}</table>`;
    else if (r.legal) body = (r.legal.findings || []).length ? `<table><tr><th>Règle</th><th>Gravité</th><th>Constat</th><th>Preuve</th></tr>${r.legal.findings.map(f => `<tr><td>${e(f.regle)}</td><td>${e(f.gravite)}</td><td>${e(f.constat)}</td><td>« ${e(f.preuve || '')} »</td></tr>`).join('')}</table>` : '<p class="ok">Aucun constat juridique.</p>';
    return `<section id="${e(r.step.id)}"><h3>${e(r.step.id)} · ${e(r.step.title)} <span class="${cls[r.verdict]}">${ic[r.verdict]}</span></h3><div class="mut">${e(r.detail || '')}</div>${body || '<p class="mut">Pas de détail.</p>'}</section>`;
  }).join('');
  const ca = crit && crit.length ? `<h2>Critères d’acceptation</h2><table><tr><th>#</th><th>Critère</th><th>Résultat</th><th>Étapes</th></tr>${crit.map(c => `<tr><td>${e(c.id)}</td><td>${e(c.text)}</td><td class="${cls[c.verdict]}">${ic[c.verdict]}</td><td>${e(c.where)}</td></tr>`).join('')}</table>` : '';
  return `<!doctype html><html lang="fr"><meta charset="utf-8"><title>Résultats de l’exploration</title><style>body{font:14px system-ui;max-width:1100px;margin:20px auto;padding:0 12px;color:#111}table{border-collapse:collapse;width:100%;margin:6px 0}th,td{border:1px solid #ccc;padding:4px 6px;text-align:left;vertical-align:top}th{background:#f4f4f5}.ok{color:#15803d}.ko{color:#b91c1c}.bl{color:#a16207}.mut{color:#666;font-size:12px}img.thumb{max-width:240px;border:1px solid #ccc;cursor:zoom-in}img.thumb.big{max-width:480px}img.thumb:focus,img.thumb:active{max-width:100%}code{word-break:break-all;font-size:12px}section{margin:18px 0;padding-top:6px;border-top:2px solid #ddd}</style>
<h1>🧭 Résultats de l’exploration</h1><p><b>Source :</b> ${e(source.src)}<br><b>Besoin :</b> ${e(plan.besoin || plan.comprehension || '')}<br><b>Date :</b> ${e(new Date().toLocaleString((self.qaLoc ? self.qaLoc() : 'fr-FR')))}</p>
<h2>Tableau des résultats</h2><table><tr><th>Étape</th><th>Action</th><th>Attendu</th><th>Résultat</th><th>Détail</th></tr>${sum}</table>${ca}<h2>Détail et preuves</h2>${sect}</html>`;
}
