// Reprise intelligente d'un pas en échec : page en erreur (message affiché), nouvelle compréhension du cas entre deux tentatives,
// plafond de tentatives (2 ou 3) puis constat affiché sans attendre. Plus : fichier .md de l'agent.

/** Détecte une page en erreur (erreur réseau du navigateur, 4xx/5xx, page d'erreur applicative, page vide) et en lit le message. */
async function pageErrorProbe(tabId) {
  try {
    const t = await chrome.tabs.get(tabId);
    if (/^chrome-error:|^about:neterror/.test(t.url || '') || /^(chrome-error|edge-error)/.test(t.pendingUrl || '')) return { error: true, kind: 'réseau', status: 0, title: t.title || '', message: 'Le navigateur n’a pas pu charger la page (site inaccessible, DNS, certificat ou connexion refusée).', url: t.url || '' };
    const [inj] = await chrome.scripting.executeScript({ target: { tabId }, func: () => {
      const txt = (document.body && document.body.innerText || '').replace(/\s+/g, ' ').trim();
      let st = 0; try { const n = performance.getEntriesByType('navigation')[0]; st = n && n.responseStatus || 0; } catch (_) { /* non supporté */ }
      const head = ((document.title || '') + ' ' + txt.slice(0, 1500));
      const reCode = /(^|[^\d.,€$%])(404|403|500|502|503|504)(?![\d.,€$%]|\s?(g|kg|ml|cl|l|€))/i;
      const rePhrase = /page (introuvable|inexistante)|not found|internal server error|bad gateway|service (unavailable|indisponible)|application error|something went wrong|une erreur (est survenue|s.est produite|inattendue)|erreur (technique|serveur)|accès refusé|access denied|gateway time-?out|maintenance en cours/i;
      const h1 = document.querySelector('h1'); const top = ((document.title || '') + ' ' + (h1 ? h1.innerText : '') + ' ' + txt.slice(0, 120));
      const m = top.match(reCode) || head.match(rePhrase);
      const shortPage = txt.length < 700;
      const err = (st >= 400) || (m && shortPage);
      const blank = txt.length < 5 && !document.querySelector('img,canvas,video,iframe,svg');
      if (!err && !blank) return null;
      const h = document.querySelector('h1,h2,[role=alert],.error,.error-message,#error') ;
      return { status: st, title: document.title || '', message: (() => { const hh = ((h && h.innerText) || '').replace(/\s+/g, ' ').trim(); return (hh && hh.length > 40 ? hh.slice(0, 200) : (hh ? hh + ' — ' : '') + txt.slice(0, 220)).slice(0, 280); })(), blank: !!blank && !err, match: m ? String(m[0]) : '' };
    } });
    const r = inj && inj.result; if (!r) return null;
    return { error: true, kind: r.blank ? 'page vide' : (r.status >= 500 ? 'erreur serveur ' + r.status : r.status >= 400 ? 'erreur ' + r.status : 'page d’erreur'), status: r.status, title: r.title, message: r.message || (r.blank ? 'La page est vide : rien ne s’affiche.' : ''), url: t.url || '' };
  } catch (_) { return null; }
}

/** Bloc ajouté au prompt d'une nouvelle tentative : ce qui a échoué, et l'obligation de comprendre le cas autrement. */
function recoverBlock(step, attempt, maxA) {
  const fa = step.failedAttempts || []; if (!fa.length) return '';
  const lines = fa.map(f => `- Tentative ${f.attempt} : ${f.reason || 'étape non conclue'}${f.errors && f.errors.length ? ' · actions en erreur : ' + f.errors.join(' | ') : ''}${f.pageError ? ' · PAGE EN ERREUR : ' + f.pageError : ''}`).join('\n');
  return `\n\nNOUVELLE COMPRÉHENSION (tentative ${attempt}/${maxA}) — les tentatives précédentes ont échoué :\n${lines}\nRelis l'instantané comme si tu découvrais la page : le libellé, l'emplacement ou le type de l'élément peut différer du texte de l'étape (autre mot, icône sans texte, menu replié, onglet, fenêtre modale, iframe). Reformule l'intention de l'étape avec ses vraies données, puis essaie une approche DIFFERENTE de celles déjà tentées (ne répète jamais la même action sur le même élément). Si la page affiche une erreur ou si l'élément n'existe pas, conclus "fail" avec le message exact lu sur la page : c'est un constat, pas un échec du test. Ne tourne pas en rond : il ne reste que ${maxA - attempt + 1} tentative(s).`;
}

/** Signature d'un blocage (cause normalisée + page) : le même blocage n'est ni retenté ni redemandé dans une même exécution. */
function blockSig(verdict, pe, tab) {
  let host = ''; try { host = new URL(pe && pe.url || tab && tab.url || '').host; } catch (_) { host = ''; }
  const why = pe ? pe.kind + ' ' + String(pe.message || '').slice(0, 60) : String(verdict && verdict.reason || '').slice(0, 90);
  return host + '|' + why.toLowerCase().replace(/\d+/g, '#').replace(/[«»"'“”]/g, '').replace(/\s+/g, ' ').trim();
}

/** Constat affiché dès que le pas échoue après le dernier essai (sans attendre de réponse de la testeuse). */
function stepConstatCard(step, i, verdict, pageErr, attempts, maxA, seenAt) {
  const b = typeof stepBlockExplain === 'function' ? stepBlockExplain(step, verdict) : { cause: String(verdict.reason || ''), conseil: '' };
  const fa = (step.failedAttempts || []);
  const el = add('err constat', `<b>📋 Constat — pas ${i + 1} non conforme après ${attempts} tentative(s)${seenAt ? ' — même blocage que le pas ' + seenAt : ''}</b>
    <div class="meta">Action : ${esc(step.action || '')}</div><div class="meta">Attendu : ${esc(step.expected || '')}</div>
    ${pageErr ? `<div class="blockx"><b>🛑 Page en erreur (${esc(pageErr.kind)}) :</b> « ${esc(pageErr.message)} »<div class="meta">${esc(pageErr.url || '')}${pageErr.title ? ' · ' + esc(pageErr.title) : ''}</div><div class="meta">C’est un défaut du site testé, pas du test : à déclarer plutôt qu’à rejouer.</div></div>` : ''}
    <div><b>Obtenu :</b> ${esc(String(verdict.reason || b.cause || 'Étape non conclue').slice(0, 400))}</div>
    <div class="meta">Compréhension du cas : ${fa.length ? fa.map(f => 'tentative ' + f.attempt + ' → ' + esc(String(f.reason || 'non conclue').slice(0, 120))).join(' ; ') + ' ; ' : ''}tentative ${attempts} → ${esc(String(verdict.reason || '').slice(0, 120))}</div>
    <div class="acts"><button data-sc="bug">🐞 Déclarer l’anomalie</button></div>`, true);
  const acts = el.querySelector('.acts');
  if (acts && typeof anomalyHtmlButton === 'function') anomalyHtmlButton(acts, () => ({
    titre: `Pas ${i + 1} non conforme — ${String(step.action || '').replace(/\.$/, '').slice(0, 90)}`, type: 'Fonctionnelle', gravite: i === 0 ? 'Bloquante (à qualifier)' : 'Majeure (à qualifier)',
    etape: i + 1, attendu: step.expected || '', obtenu: String(verdict.reason || b.cause || 'Étape non conclue'), url: ([...(step.actions || [])].reverse().find(a => a && a.url) || {}).url || '',
    repro: `${i + 1}. ${step.action || ''}\n` + (step.actions || []).filter(a => a && a.ok !== false).slice(-12).map(a => '   - ' + (typeof ACTION_FR === 'function' ? (ACTION_FR(a) || a.type) : a.type)).join('\n'),
    tentatives: fa.map(f => 'Tentative ' + f.attempt + ' : ' + String(f.reason || 'non conclue')),
    preuves: [...(pageErr ? ['Page en erreur (' + pageErr.kind + ') : ' + pageErr.message] : []), ...(step.actions || []).filter(a => a && (a.ok === false || a.passed === false)).slice(-5).map(a => a.type + ' : ' + (a.error || a.value || 'échec'))],
    screenshot: step.screenshot || null
  }), { title: String((typeof run !== 'undefined' && run && run.plan && run.plan.title) || ''), source: 'constat après ' + attempts + ' tentative(s)' });
  const bb = el.querySelector('[data-sc=bug]');
  bb.onclick = () => { bb.disabled = true; if (typeof run !== 'undefined' && run && typeof declareStepAnomaly === 'function') declareStepAnomaly(run, i, String((run.plan && run.plan.title) || '').split(' — ')[0]); };
  return el;
}

/** 📄 Fichier .md d'un agent : périmètre, règles, conseils, données, sites, règles d'exécution et garde-fous. */
function agentMarkdown(a, cfg, sites) {
  const L = [];
  const sec = (t, v) => { if (v && String(v).trim()) L.push('', '## ' + t, '', String(v).trim()); };
  L.push(`# ${a.icon || '🤖'} ${a.name}`, '', `- Rôle : ${a.kind === 'orchestrator' ? 'Orchestrateur E2E (parcours multi-squads et multi-sites)' : 'Agent de squad (conçoit et exécute les tests de son périmètre)'}`, `- Identifiant : \`${a.id}\``, `- Généré le : ${new Date().toLocaleString((self.qaLoc ? self.qaLoc() : 'fr-FR'))}`);
  sec('Périmètre fonctionnel', a.scope); sec('Règles métier / consignes de conception', a.designRules); sec('Conseils d’exécution', a.execHints); sec('Données de test conseillées', a.testData);
  if (a.jiraJql) sec('Filtre Jira (lecture seule)', '`' + a.jiraJql + '`');
  const ss = (sites || []).filter(s => (a.sites || []).includes(s.id)); if (ss.length) sec('Sites utilisés', ss.map(s => `- ${s.label}${s.url ? ' — ' + s.url : ''}`).join('\n'));
  sec('Règles d’exécution communes', `- Un pas qui échoue est retenté au plus ${cfg && cfg.maxAttempts || 2} fois, avec une nouvelle compréhension du cas à chaque essai, puis le constat est affiché pour ajustement ou déclaration de bug ; un même blocage n'est ni retenté ni redemandé dans une exécution.\n- Une page en erreur (4xx/5xx, page vide, erreur du navigateur) est constatée avec son message exact : c'est un défaut du site, à déclarer.\n- Jira en lecture seule ; aucune donnée inventée ; jamais de paiement ni de validation finale de commande sans case dédiée cochée et environnement de recette confirmé.\n- Les identifiants ne sont jamais envoyés à un service externe.`);
  L.push('', '---', '> Fichier généré par QA007 (extension). Il décrit le comportement de l’agent ; il ne contient aucun mot de passe.');
  return L.join('\n') + '\n';
}

/** 📄 Fichier .md de TOUT l'agent QA : version, règles, modules, agents (squads, orchestrateur, juridique), sites, exécution, limites. Aucun mot de passe ni e-mail. */
async function qaAgentMarkdown() {
  const L = [];
  let ver = ''; try { ver = chrome.runtime.getManifest().version; } catch (_) { ver = ''; }
  const { execCfg = {} } = await chrome.storage.local.get('execCfg');
  const cfg = typeof getAgentsConfig === 'function' ? await getAgentsConfig() : { agents: [], sites: [] };
  const mods = typeof MODULE_LABELS !== 'undefined' ? Object.values(MODULE_LABELS) : [];
  L.push(`# QA007 — extension de test navigateur (Chrome / Firefox)`, '', `- Version : ${ver || 'inconnue'}`, `- Généré le : ${new Date().toLocaleString((self.qaLoc ? self.qaLoc() : 'fr-FR'))}`, '- Langue de l’interface : français', '- Usage : recette d’un site e-commerce (tests fonctionnels, accessibilité, juridique, cyber passive, tracking, performance, IHM), conception et exécution pilotées par IA, anomalies dans QA-ALM.');
  L.push('', '## 1. Règles impératives', '',
    '- Jira en lecture seule (chemins GET autorisés uniquement) ; aucune écriture, aucun agent Rovo.',
    '- Aucune donnée de test inventée : seules les valeurs de l’étape, du champ Données ou {{var.nom}} sont utilisées.',
    '- L’adresse e-mail et les mots de passe de la testeuse ne sont jamais envoyés à un service externe ; les identités yopmail sont l’exception autorisée.',
    '- Jamais de clic sur un paiement ou une validation définitive de commande, sauf case « 💳 » cochée ET environnement de recette confirmé.',
    '- Analyse cyber strictement passive (GET, aucune injection, aucun envoi de formulaire).',
    '- Les anomalies ne sont créées qu’après confirmation et validation de la testeuse ; l’IA propose, la testeuse décide.',
    '- Aucun changement du modèle IA par défaut sans accord ; clés et identifiants stockés localement seulement.');
  L.push('', '## 2. Comportement d’exécution', '',
    `- Un pas qui échoue est retenté au plus ${execCfg.maxAttempts || 2} fois ; à chaque essai l’IA relit les échecs précédents et change d’approche.`,
    '- Une page en erreur (4xx/5xx, page vide, erreur du navigateur) est détectée, son message exact est affiché, la page est rechargée une fois.',
    `- Tentatives épuisées : ${execCfg.onStepFail2 !== 'ask' ? 'le constat est affiché et le parcours continue sans attendre' : 'le constat est affiché pour ajustement du pas ou déclaration de l’anomalie'} ; un même blocage n’est ni retenté ni redemandé dans une exécution.`,
    `- Après un pas en échec : ${execCfg.stepPolicy === 'stop' ? 'arrêt du cas (étapes suivantes bloquées)' : 'passage au pas suivant (le cas reste en échec)'} ; après un cas en échec : ${execCfg.casePolicy === 'stop' ? 'arrêt de la campagne' : 'passage au cas suivant'}.`,
    `- Rythme : ${execCfg.speed || 'normal'} ; rejeu sans IA des pas déjà réussis : ${execCfg.replay === false ? 'non' : 'oui'} ; actions groupées : ${execCfg.batch === false ? 'non' : 'oui'}.`,
    '- Preuves : capture après chaque pas, rapports HTML / JSON / JUnit, exports Playwright.');
  if (mods.length) L.push('', '## 3. Modules', '', ...mods.map(m => '- ' + m));
  L.push('', '## 4. Agents', '', `${(cfg.agents || []).length} agent(s) : un par squad, un orchestrateur E2E multi-sites et un agent juridique. Détail dans la page « Agents » ; chaque agent a aussi son propre fichier .md.`);
  (cfg.agents || []).forEach(a => {
    L.push('', `### ${a.icon || '🤖'} ${a.name} (\`${a.id}\`)`, '', `- Rôle : ${a.kind === 'orchestrator' ? 'orchestrateur E2E' : a.kind === 'legal' ? 'agent juridique' : 'squad'}`);
    if (a.scope) L.push(`- Périmètre : ${String(a.scope).trim()}`);
    if (a.designRules) L.push(`- Règles métier : ${String(a.designRules).trim()}`);
    if (a.execHints) L.push(`- Conseils d’exécution : ${String(a.execHints).trim()}`);
    if (a.testData) L.push(`- Données conseillées : ${String(a.testData).trim()}`);
    if (a.jiraJql) L.push(`- Filtre Jira : \`${a.jiraJql}\``);
  });
  if ((cfg.sites || []).length) L.push('', '## 5. Sites', '', ...cfg.sites.map(s => `- ${s.label}${s.url ? ' — ' + s.url : ''} (compte : ${s.account || 'client'})`));
  L.push('', '## 6. Limites connues', '',
    '- Les tests automatiques de l’extension utilisent des réponses d’IA simulées ; la qualité réelle dépend du modèle choisi.',
    '- Firefox : la version est construite à partir de la version Chrome mais demande un contrôle dans Firefox.',
    '- Un audit automatique couvre environ un tiers des critères d’accessibilité ; le reste se vérifie à la main.',
    '- La détection de page en erreur repose sur des mots-clés et le statut HTTP de la navigation.',
    '', '---', '> Fichier généré par QA007. Il ne contient ni mot de passe ni adresse e-mail.');
  return L.join('\n') + '\n';
}
