// Rejeu de scénarios depuis le chat (sans IA) : « rejoue les scénarios de la squad Parcours principal »,
// « rejoue tous les E2E », « relance les scénarios en échec », « rejoue TNR Ajout panier sans Chrome », « /rejouer ».
// Fichier SANS DOM : analyse de la demande + sélection des scénarios (testable seul).

const rpNorm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[’']/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim();

/** La phrase est-elle une demande de rejeu ? */
function isReplayIntent(text) {
  const t = rpNorm(text);
  if (/^\/?(rejouer|rejoue|replay)\b/.test(String(text).trim().toLowerCase())) return true;
  if (/\b(rejou\w*|relanc\w*|re ?execut\w*|repass\w*)\b/.test(t)) return true;
  // « lance / exécute / joue les scénarios … »
  return /\b(lance\w*|execut\w*|joue\w*)\b/.test(t) && /\b(scenarios?|tnr|e2e)\b/.test(t);
}

/** Infos d'un scénario : squad(s), E2E ou non. */
function scenarioInfo(sc, agents) {
  const ag = (agents || []).find(a => a.id === sc.agentId) || (sc.suite && sc.suite.agent ? (agents || []).find(a => a.id === sc.suite.agent.id) || sc.suite.agent : null);
  const steps = ((sc.suite && sc.suite.testCases) || []).flatMap(t => t.steps || []);
  const sites = new Set(steps.map(s => s.site).filter(Boolean));
  const stepSquads = [...new Set(steps.map(s => s.squad).filter(Boolean))];
  const isE2E = !!(ag && ag.kind === 'orchestrator') || sites.size > 1 || stepSquads.length > 1;
  const squads = [...new Set([ag && ag.kind !== 'orchestrator' ? ag.name : null, ...stepSquads].filter(Boolean))];
  const ready = ((sc.suite && sc.suite.testCases) || []).filter(t => t.status === 'validated' && t.automatable !== false).length;
  return { agent: ag || null, isE2E, squads, ready, group: isE2E ? '🎯 Parcours E2E' : (ag ? `${ag.icon || ''} ${ag.name}`.trim() : 'Sans squad') };
}

/** Analyse la demande : squads visées, E2E, tous, en échec, mode (ici / en fond / sans Chrome), noms cités. */
function parseReplayIntent(text, agents) {
  const t = ' ' + rpNorm(text) + ' ';
  const squadAgents = (agents || []).filter(a => a.kind !== 'orchestrator');
  // 1) nom complet de la squad ; 2) sinon un mot distinctif (≥ 6 lettres) propre à une seule squad
  let squads = squadAgents.filter(a => t.includes(' ' + rpNorm(a.name) + ' ') || t.includes(' ' + rpNorm(a.id) + ' '));
  if (!squads.length) {
    const words = {};
    squadAgents.forEach(a => rpNorm(a.name).split(' ').filter(w => w.length >= 6).forEach(w => { (words[w] = words[w] || new Set()).add(a.id); }));
    const hit = Object.entries(words).filter(([w, ids]) => ids.size === 1 && t.includes(' ' + w + ' ')).map(([, ids]) => [...ids][0]);
    squads = squadAgents.filter(a => hit.includes(a.id));
  }
  const quoted = [...String(text).matchAll(/[«"“]\s*([^»"”]+?)\s*[»"”]/g)].map(m => m[1]);
  return {
    squads: squads.map(a => a.id),
    squadNames: squads.map(a => a.name),
    e2e: /\b(e2e|bout en bout|orchestr\w*|parcours complets?)\b/.test(t),
    all: /\b(tous|toutes|tout|l ensemble)\b/.test(t),
    failedOnly: /\b(en echec|echoue\w*|ko|fail\w*|rouges?)\b/.test(t),
    mode: /\b(sans chrome|headless|runner|serveur)\b/.test(t) ? 'headless' : /\b(en fond|en arriere plan|fenetre dediee)\b/.test(t) ? 'bg' : 'here',
    quoted, text: t
  };
}

/** Choisit les scénarios. Renvoie { list:[{sc, info, checked}], exact:boolean, why:string }. */
function selectScenarios(scenarios, agents, intent) {
  const items = scenarios.map(sc => ({ sc, info: scenarioInfo(sc, agents) }));
  // Nom cité (entre guillemets ou en toutes lettres dans la phrase)
  const byName = items.filter(({ sc }) => {
    const n = rpNorm(sc.name);
    return n && (intent.quoted.some(q => rpNorm(q) === n || n.includes(rpNorm(q))) || intent.text.includes(' ' + n + ' '));
  });
  if (byName.length) return { list: byName.map(x => ({ ...x, checked: true })), exact: byName.length === 1, why: 'nom cité' };
  let sel = items;
  const why = [];
  if (intent.squads.length) {
    const names = intent.squadNames.map(rpNorm);
    sel = sel.filter(({ sc, info }) => intent.squads.includes(sc.agentId) || info.squads.some(s => names.includes(rpNorm(s))));
    why.push('squad ' + intent.squadNames.join(', '));
  }
  if (intent.e2e) { sel = sel.filter(x => x.info.isE2E); why.push('parcours E2E'); }
  if (intent.failedOnly) { sel = sel.filter(x => x.sc.lastRun && x.sc.lastRun.verdict === 'FAIL'); why.push('en échec à la dernière exécution'); }
  const filtered = why.length > 0;
  // Sans filtre ni « tous » : on montre tout, rien de coché (l'utilisateur choisit)
  return { list: sel.map(x => ({ ...x, checked: filtered || intent.all })), exact: false, why: why.join(' · ') || (intent.all ? 'tous les scénarios' : '') };
}
