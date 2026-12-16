// 🧠 QA intelligent pendant l'exécution :
//  - compétences tirées des modifications de tests (pas corrigés pendant ou après une exécution) : réinjectées dans le
//    prompt d'exécution pour reconnaître la même situation ;
//  - flexibilité pour couvrir le test : un écart qui n'empêche pas l'attendu ne bloque pas le pas ; il est noté comme
//    « irritant » (wording, lenteur, ergonomie, affichage…) ;
//  - à la fin de l'exécution, les irritants sont affichés ; ceux que la testeuse retient rejoignent l'oracle de tests,
//    relu par la conception des cas et par l'exécution.

const EXEC_QA_RULES = `
QA INTELLIGENT (flexibilité pour couvrir le test) :
- Ton objectif est de couvrir l'attendu de chaque étape. Si le parcours diffère un peu (libellé reformulé, étape intermédiaire, pop-in, ordre des blocs), adapte-toi pour atteindre l'attendu sans sortir du périmètre du cas.
- Un écart qui N'EMPÊCHE PAS l'attendu ne bloque pas : conclus l'étape "pass" et signale-le dans "irritants". Seul un attendu non atteint (ou une action impossible) donne "fail".
- Irritants à signaler, sans ajouter de contrôle (seulement ce que tu observes en passant) : wording (faute, libellé ambigu ou différent du test), lenteur, ergonomie (clic en trop, bouton peu visible, défilement nécessaire), affichage (décalage, chevauchement, image cassée), fonctionnel mineur (comportement inattendu non bloquant).
- Étape en échec mais NON bloquante (le parcours peut continuer, ex. un libellé faux, un total affiché en retard) : {"type":"step_result","status":"fail","bloquant":false,"reason":"…"} — l'exécution passe à la suite sans attendre. "bloquant":true (par défaut) si la suite du parcours devient impossible.
- Format : ajoute au JSON de réponse "irritants":[{"type":"wording|lenteur|ergonomie|affichage|fonctionnel mineur","constat":"fait observé précis","gravite":"Mineure|Majeure"}] (tableau vide ou absent s'il n'y a rien).`;

const IRR_KEY = 'testOracle', SKL_KEY = 'testEditSkills';
async function irrStore(k, d) { try { const v = (await chrome.storage.local.get(k))[k]; return v == null ? d : v; } catch (_) { return d; } }

/** Compétence apprise d'une modification de test (avant → après), par site. */
async function recordTestEditSkill(before, after, url, caseId) {
  try {
    const b = String((before && before.action) || '').trim(), a = String((after && after.action) || '').trim();
    const be = String((before && before.expected) || '').trim(), ae = String((after && after.expected) || '').trim();
    if ((!b && !be) || (b === a && be === ae)) return;
    let site = ''; try { site = new URL(url).hostname; } catch (_) { site = ''; }
    const list = await irrStore(SKL_KEY, []);
    if (list.some(x => x.site === site && x.before === b && x.after === a && x.afterExp === ae)) return;
    list.push({ id: 'TS-' + Date.now().toString(36), site, before: b, after: a, beforeExp: be, afterExp: ae, caseId: caseId || '', at: new Date().toISOString() });
    await chrome.storage.local.set({ [SKL_KEY]: list.slice(-150) });
  } catch (_) { /* stockage indisponible */ }
}
/** Compétences des tests modifiés, pour le prompt d'exécution (les plus récentes du site d'abord). */
async function testEditSkillsText(url) {
  const list = await irrStore(SKL_KEY, []); if (!list.length) return '';
  let site = ''; try { site = new URL(url).hostname; } catch (_) { site = ''; }
  const pick = list.filter(x => !site || !x.site || x.site === site).slice(-20);
  if (!pick.length) return '';
  return '\nCOMPÉTENCES APPRISES DES MODIFICATIONS DE TESTS (la testeuse a corrigé ces étapes : quand tu rencontres une situation semblable, applique la version corrigée) :\n'
    + pick.map(x => `- « ${x.before.slice(0, 140)} »${x.beforeExp && x.beforeExp !== x.afterExp ? ` (attendu « ${x.beforeExp.slice(0, 100)} »)` : ''} → corrigé en « ${x.after.slice(0, 140)} »${x.afterExp && x.afterExp !== x.beforeExp ? ` (attendu « ${x.afterExp.slice(0, 100)} »)` : ''}`).join('\n');
}
/** Oracle de tests : irritants retenus + scénarios validés de référence, relus par la conception et l'exécution. */
async function testOracleText(forDesign) {
  const all = (await irrStore(IRR_KEY, [])), refs = all.filter(o => o.type === 'scénario validé').slice(-25), list = all.filter(o => o.type !== 'scénario validé').slice(-40);
  let out = '';
  if (list.length) out += (forDesign
    ? '\nORACLE DE TESTS (irritants relevés lors des exécutions et retenus par la testeuse : prévois les vérifications correspondantes quand la fonctionnalité est concernée) :\n'
    : '\nORACLE DE TESTS (irritants déjà connus : vérifie s\'ils sont toujours présents quand tu passes sur la page concernée, et signale-les à nouveau dans "irritants" s\'ils le sont) :\n')
    + list.map(o => `- [${o.type}] ${o.constat}${o.page ? ' — page ' + o.page : ''}`).join('\n');
  if (refs.length) out += (forDesign
    ? '\nSCÉNARIOS VALIDÉS DE RÉFÉRENCE (comportements déjà validés, ajoutés à l\'oracle : réutilise-les comme prérequis ou comme attendu, sans les ré-inventer) :\n'
    : '\nSCÉNARIOS VALIDÉS DE RÉFÉRENCE (comportement attendu déjà validé : tout écart sur ces parcours est à signaler dans "irritants" ou en échec si l\'attendu n\'est plus atteint) :\n')
    + refs.map(o => `- ${o.constat}${o.page ? ' — page ' + o.page : ''}`).join('\n');
  return out;
}
/** Ajoute des scénarios validés à l'oracle de tests. items : [{ title, steps:[{action,expected}], startUrl, from }] → { added, known, total }. */
async function oracleAddScenarios(items) {
  const o = await irrStore(IRR_KEY, []); let added = 0, known = 0;
  (items || []).forEach(x => {
    const title = String(x.title || '').trim(); if (!title) return;
    const steps = (x.steps || []).filter(s => s && s.action).slice(0, 8).map(s => `${String(s.action).replace(/\s+/g, ' ').slice(0, 90)}${s.expected ? ' ⇒ ' + String(s.expected).replace(/\s+/g, ' ').slice(0, 90) : ''}`);
    const constat = `${title}${steps.length ? ' : ' + steps.join(' ; ') : ''}`.slice(0, 700); let page = ''; try { page = new URL(x.startUrl).pathname; } catch (_) { page = ''; }
    if (o.some(y => y.type === 'scénario validé' && y.constat === constat)) { known++; return; }
    o.push({ id: 'OR-' + Date.now().toString(36) + added, type: 'scénario validé', constat, gravite: '', page, url: x.startUrl || '', from: x.from || title, at: new Date().toISOString() }); added++;
  });
  await chrome.storage.local.set({ [IRR_KEY]: o.slice(-200) });
  return { added, known, total: o.length };
}
/** Après un test validé (PASS) joué seul : propose de l'ajouter à l'oracle de tests. */
function oracleOfferCard(r, p) {
  if (!r || r.verdict !== 'PASS' || !p) return null;
  const el = add('bot', `<b>🔮 Scénario validé :</b> ${esc(p.title || 'test')} <div class="acts"><button class="primary" data-orc="1">🔮 Ajouter à l’oracle de tests</button></div><div class="meta" data-orcst>Il servira de référence à la conception des cas et aux prochaines exécutions.</div>`, true);
  const ob = el.querySelector('[data-orc]'); ob.onclick = async () => { ob.disabled = true; const x = await oracleAddScenarios([{ title: p.title, steps: p.steps, startUrl: r.startUrl || p.startUrl, from: p.title }]); el.querySelector('[data-orcst]').textContent = x.added ? `✔ Ajouté à l’oracle (${x.total} élément(s)).` : 'ℹ Déjà dans l’oracle.'; };
  return el;
}
/** Irritants renvoyés par l'IA pour une action : rattachés au pas et à la page. */
function collectIrritants(runObj, parsed, i, url) {
  if (!runObj || !parsed || !Array.isArray(parsed.irritants)) return 0;
  runObj.irritants = runObj.irritants || [];
  let n = 0;
  for (const x of parsed.irritants.slice(0, 5)) {
    const constat = String((x && x.constat) || '').trim().slice(0, 300); if (!constat) continue;
    const type = String((x && x.type) || 'ergonomie').toLowerCase().slice(0, 30);
    if (runObj.irritants.some(y => y.constat === constat)) continue;
    let page = ''; try { page = new URL(url).pathname; } catch (_) { page = ''; }
    runObj.irritants.push({ type, constat, gravite: /majeure/i.test(x && x.gravite) ? 'Majeure' : 'Mineure', step: i + 1, url: url || '', page });
    n++;
  }
  return n;
}
/** Fin d'exécution : tableau des irritants ; ➕ ajout des cochés à l'oracle de tests. */
function irritantsCard(r, p) {
  const list = (r && r.irritants) || []; if (!list.length) return null;
  const el = add('bot irritants', `<b>🧐 Irritants relevés pendant l’exécution — ${esc((p && p.title) || '')}</b>
    <div class="meta">Écarts non bloquants : les pas concernés ont continué pour couvrir le test. Coche ceux à garder dans l’oracle de tests : la conception des cas et les prochaines exécutions les vérifieront.</div>
    <table class="ihm" style="font-size:12px;width:100%"><thead><tr><th></th><th>Pas</th><th>Type</th><th>Constat</th><th>Gravité</th><th>Page</th></tr></thead><tbody>
    ${list.map((x, k) => `<tr><td><input type="checkbox" data-irr="${k}" checked style="width:auto"></td><td>${x.step}</td><td>${esc(x.type)}</td><td>${esc(x.constat)}</td><td>${esc(x.gravite)}</td><td><code>${esc(x.page || '')}</code></td></tr>`).join('')}</tbody></table>
    <div class="acts"><button class="primary" data-irrgo="oracle">➕ Ajouter à l’oracle de tests</button><button data-irrgo="csv">⬇ CSV</button></div><div class="meta" data-irrst></div>`, true);
  el.querySelector('[data-irrgo=oracle]').onclick = async (ev) => {
    const btn = ev.currentTarget;
    const pick = [...el.querySelectorAll('[data-irr]')].filter(c => c.checked).map(c => list[+c.dataset.irr]);
    if (!pick.length) { el.querySelector('[data-irrst]').textContent = '⚠ Coche au moins un irritant.'; return; }
    const o = await irrStore(IRR_KEY, []); let n = 0;
    pick.forEach(x => { if (!o.some(y => y.constat === x.constat && y.page === x.page)) { o.push({ id: 'OR-' + Date.now().toString(36) + n, type: x.type, constat: x.constat, gravite: x.gravite, page: x.page, url: x.url, from: (p && p.title) || '', at: new Date().toISOString() }); n++; } });
    await chrome.storage.local.set({ [IRR_KEY]: o.slice(-200) });
    btn.disabled = true; el.querySelector('[data-irrst]').textContent = `✔ ${n} irritant(s) ajouté(s) à l’oracle de tests (${pick.length - n} déjà connu(s)) — ${o.length} au total.`;
  };
  el.querySelector('[data-irrgo=csv]').onclick = () => { const Q = (v) => '"' + String(v ?? '').replace(/"/g, '""') + '"'; download(['Pas;Type;Constat;Gravité;Page', ...list.map(x => [x.step, x.type, x.constat, x.gravite, x.url].map(Q).join(';'))].join('\n'), 'irritants.csv', 'text/csv'); };
  return el;
}
