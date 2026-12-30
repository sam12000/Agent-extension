// ♿ Page de l'audit d'accessibilité (bouton ♿ Audit) : avant tout diagnostic, la page ciblée et TOUT le paramétrage sont
// affichés et modifiables ; « ✅ Valider et lancer » exécute l'audit avec ces réglages (ponctuels), « 💾 » les garde par défaut.
async function openA11yCard() {
  if (typeof run !== 'undefined' && run) return;
  if (!(await a11yOn())) { add('sys', A11Y_OFF_MSG); return; }
  const tab = await getTab().catch(() => null);
  const cfg = await getA11yConfig();
  let rgRef = null; try { rgRef = typeof rgaaGetRef === 'function' ? await rgaaGetRef() : null; } catch (_) { rgRef = null; } window.__rgRef = rgRef;
  const hdr = (document.getElementById('auditLevel') || {}).value || '';
  if (hdr === 'wcag2a') cfg.level = 'A'; else if (hdr === 'wcag2aa') cfg.level = 'AA'; else if (hdr === 'wcag2aaa') cfg.level = 'AAA'; else if (hdr === 'best') { cfg.level = 'AA'; cfg.best = true; }
  const opt = (v, l, cur) => `<option value="${v}" ${String(v) === String(cur) ? 'selected' : ''}>${l}</option>`;
  const ok = tab && /^https?:/.test(tab.url || '');
  const isJira = !!ok && typeof a11yIsJiraTab === 'function' && a11yIsJiraTab(tab);
  let target = ok && !isJira ? tab : null;   // page du SITE à auditer (jamais le ticket Jira)
  const tabRef = { get id() { return target && target.id; }, get url() { return target ? target.url : ''; }, get title() { return target ? target.title : ''; }, get windowId() { return target && target.windowId; } };
  const card = add('plan card-in', `<h3>♿ Audit d’accessibilité</h3>
    <div class="meta">Vérifie la page et le paramétrage ci-dessous, puis valide pour lancer le diagnostic. Les réglages s’appliquent à cet audit ; 💾 les garde par défaut (Options → ♿ Accessibilité).</div>
    <fieldset style="border:1px solid var(--bd);border-radius:8px;padding:6px 10px;margin:8px 0"><legend><b>📄 Page diagnostiquée</b></legend>
      ${!ok ? '<div class="meta" style="color:#b91c1c">⚠ L’onglet actif n’est pas une page web : ouvre la page à auditer.</div>' : isJira ? `<div class="meta" style="color:#b45309">⚠ L’onglet actif est un <b>ticket Jira</b>, pas la page du site : l’audit portera sur la page du site e-commerce, cherchée dans le descriptif.</div>
        <div class="meta" data-ac="pgmsg">🔎 Recherche de la page du site dans le descriptif…</div>
        <label>Page du site à tester<select data-ac="pgSel"></select></label>
        <label data-ac="pgOtherBox" hidden>Adresse de la page du site<input data-ac="pgOther" placeholder="https://www.site.fr/panier"></label>
        <div class="acts"><button data-ac="pgOpen" type="button" title="Repère l’onglet déjà ouvert sur cette page, sinon l’ouvre dans un nouvel onglet (le ticket reste ouvert)">📍 Repérer / ouvrir cette page</button></div>
        <div data-ac="pgCur" class="meta"></div>`
        : `<div><b>${esc(String(tab.title || '').slice(0, 90))}</b></div><div class="meta" style="word-break:break-all">${esc(tab.url)}</div>`}
    </fieldset>
    <fieldset style="border:1px solid var(--bd);border-radius:8px;padding:6px 10px;margin:8px 0"><legend><b>🎯 Portée du diagnostic</b></legend>
      <div class="meta">Choisis une fois : la portée s’applique à tous les modules (audit automatique, clavier, lecteur d’écran, critères, RGAA, ticket).</div>
      <div style="display:flex;gap:14px;flex-wrap:wrap;margin:4px 0"><label style="display:inline-flex;gap:4px;align-items:center;font-weight:400"><input type="radio" name="sc${Date.now()}" data-sc="page" checked style="width:auto"> 📄 Page entière</label>
      <label style="display:inline-flex;gap:4px;align-items:center;font-weight:400"><input type="radio" name="sc${Date.now()}" data-sc="bloc" style="width:auto"> 🎯 Bloc précis</label></div>
      <div style="display:flex;gap:6px"><input data-ac="focus" placeholder="#checkout, .cart-summary, footer (sélecteur CSS)" style="flex:1"><button data-ac="pick" ${ok ? '' : 'disabled'} title="Clique ensuite sur le bloc dans la page">🎯 Choisir sur la page</button></div>
      <div class="acts" style="margin:4px 0"><button data-ac="blkAdd" type="button" title="Garde ce bloc dans la liste : recommence pour en ajouter un deuxième, un troisième… Les mêmes critères sont testés sur chacun">➕ Ajouter un bloc ou plus</button></div>
      <div data-ac="blkList" style="line-height:2"></div>
      <div class="meta" data-ac="blkmsg"></div>
      <div class="meta">Plusieurs blocs : le même test est exécuté sur chacun, le résultat est affiché par critère et par bloc.</div>
    </fieldset>
    <fieldset style="border:1px solid var(--bd);border-radius:8px;padding:6px 10px;margin:8px 0"><legend><b>📋 Critères à vérifier</b> <span class="meta">(facultatif)</span></legend>
      <div data-eb-skip hidden><select data-ac="critOne" tabindex="-1" aria-hidden="true">${critOptions(rgRef)}</select></div>
      <div class="meta">👉 Les critères à valider (cases et liste) se choisissent dans le bloc <b>🚀 Lancement du diagnostic</b>, plus bas : un seul endroit, pas de doublon.</div>
      <label>Critère saisi <span class="meta">(identifiant de règle axe, ex. <code>color-contrast</code>, ou une consigne libre vérifiée par l’IA, ex. « le bouton Payer est annoncé avec son prix »)</span></label>
      <input data-ac="critFree" placeholder="color-contrast ; le bouton Payer a un nom accessible clair">
      <div data-ac="expbox" hidden><label>✅ Attendu à pré-valider avant l’exécution <span class="meta">(modifiable)</span></label>
        <textarea data-ac="expected" rows="3" style="width:100%"></textarea></div>
    </fieldset>
    <details data-ac="cfgbox" style="border:1px solid var(--bd);border-radius:8px;padding:6px 10px;margin:8px 0"><summary style="cursor:pointer"><b>⚙ Paramétrage du diagnostic</b> <span class="meta" data-ac="sum"></span></summary>
      <label>Outil<select data-ac="tool">${Object.entries(A11Y_TOOLS).map(([k, l]) => opt(k, esc(l), cfg.tool)).join('')}</select></label>
      <div style="display:flex;gap:8px"><label style="flex:1">Version WCAG<select data-ac="version">${['2.0', '2.1', '2.2'].map(v => opt(v, v, cfg.version)).join('')}</select></label>
      <label style="flex:1">Niveau<select data-ac="level">${opt('A', 'A', cfg.level)}${opt('AA', 'AA (RGAA)', cfg.level)}${opt('AAA', 'AAA', cfg.level)}</select></label></div>
      <label style="display:flex;gap:6px;align-items:center;font-weight:400"><input type="checkbox" data-ac="best" style="width:auto" ${cfg.best ? 'checked' : ''}> Ajouter les bonnes pratiques (au-delà du WCAG)</label>
      <label>Thèmes contrôlés <span class="meta">(aucun coché = tous)</span></label>
      <div style="line-height:1.8">${Object.entries(A11Y_CATEGORIES).map(([k, l]) => `<label style="display:inline-flex;gap:4px;align-items:center;font-weight:400;margin-right:10px"><input type="checkbox" data-accat="${k}" style="width:auto" ${(cfg.categories || []).includes(k) ? 'checked' : ''}> ${esc(l)}</label>`).join('')}</div>
      <label>Seuil d’anomalie (impact minimal)<select data-ac="impactMin">${opt('critical', 'Critique', cfg.impactMin)}${opt('serious', 'Grave (recommandé)', cfg.impactMin)}${opt('moderate', 'Modéré', cfg.impactMin)}${opt('minor', 'Mineur', cfg.impactMin)}</select></label>
      <label>Zones exclues (sélecteurs CSS, séparés par des virgules)<input data-ac="exclude" value="${esc(cfg.exclude || '')}" placeholder="#onetrust-banner-sdk, .cookie-banner"></label>
      <label style="display:flex;gap:6px;align-items:center;font-weight:400"><input type="checkbox" data-ac="incomplete" style="width:auto" ${cfg.incomplete !== false ? 'checked' : ''}> Afficher les points « à vérifier manuellement »</label>
    </details>
    <div class="qa-launch" style="border:3px solid #16a34a;border-radius:12px;padding:10px 12px;margin:18px 0 8px;background:color-mix(in srgb,#16a34a 8%,transparent)">
      <div style="font-weight:600;font-size:14px;text-align:center">🚀 Lancement du diagnostic</div>
      <div class="meta" style="text-align:center">Dernière étape : vérifie ce qui va être exécuté, puis lance.</div>
      <div data-ac="critSel" class="qa-critsel" style="margin:6px 0;padding:6px 8px;border:1px solid var(--bd);border-radius:8px"></div>
      <div class="meta" style="margin-top:4px"><b>📋 Critères à vérifier</b> (coche un ou plusieurs ; la saisie libre est dans « Critères à vérifier » plus haut)</div>
      <div style="line-height:1.8">${Object.entries(A11Y_CRITERIA).map(([k, c]) => `<label style="display:inline-flex;gap:4px;align-items:center;font-weight:400;margin-right:10px"><input type="checkbox" data-accr="${k}" style="width:auto"> ${esc(c.l)}</label>`).join('')}</div>
      <label style="display:flex;gap:6px;align-items:center;font-weight:400;margin:2px 0"><input type="checkbox" data-ac="critAll" data-keep-checked style="width:auto"> Tous les critères du paramétrage <span class="meta">(si tu ne choisis pas de critère précis)</span></label>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin:6px 0"><label style="flex:2;min-width:180px">🎯 Ou un seul critère (liste)<select data-ac="critOne2">${critOptions(rgRef)}</select></label>
        <label style="flex:2;min-width:180px">Objectif<select data-ac="critMode"><option value="check">🔎 Valider le critère (état actuel)</option><option value="fix">🔁 Valider la mise en conformité après correctif</option></select></label></div>
      <div data-ac="plan" style="margin:8px 0;font-size:12.5px"></div>
      <div style="border-top:1px dashed var(--bd);padding-top:6px;margin:6px 0"><b>Exécutions à lancer</b> <span class="meta">(décoche ce que tu ne veux pas exécuter)</span>
        <div style="line-height:1.9">
        <label style="display:inline-flex;gap:4px;align-items:center;font-weight:400;margin-right:12px"><input type="checkbox" data-ac="runAxe" checked style="width:auto"> 🔬 Audit automatique (axe-core)</label>
        <label style="display:inline-flex;gap:4px;align-items:center;font-weight:400;margin-right:12px"><input type="checkbox" data-ac="keyboard" style="width:auto" ${cfg.keyboard !== false ? 'checked' : ''}> ⌨ Navigation au clavier</label>
        <label style="display:inline-flex;gap:4px;align-items:center;font-weight:400;margin-right:12px"><input type="checkbox" data-ac="reader" style="width:auto" ${cfg.reader !== false ? 'checked' : ''}> 🔊 Parcours lecteur d’écran</label>
        <label style="display:inline-flex;gap:4px;align-items:center;font-weight:400;margin-right:12px" title="Les 106 critères du RGAA sur la page ou sur chaque bloc choisi : contrôle automatique partiel, critères à juger, tableau et rapport"><input type="checkbox" data-ac="runRgaa" style="width:auto" ${cfg.runRgaa ? 'checked' : ''}> 📋 Validation RGAA (106 critères)</label>
        <label style="display:inline-flex;gap:4px;align-items:center;font-weight:400;margin-right:12px" title="Une capture AVANT et APRÈS de CHAQUE élément en défaut (12 au plus ; focus clavier appliqué pour les constats de focus), jointe aux rapports d’exécution, aux tableaux et aux bugs"><input type="checkbox" data-ac="proofEach" style="width:auto" ${cfg.proofEach ? 'checked' : ''}> 📸 Preuve avant / après par constat (capture de chaque élément)</label>
        <label data-ac="runFreeBox" hidden style="display:inline-flex;gap:4px;align-items:center;font-weight:400;margin-right:12px"><input type="checkbox" data-ac="runFree" checked style="width:auto"> 🧠 Vérification IA du critère saisi</label>
        <label style="display:inline-flex;gap:4px;align-items:center;font-weight:400;margin-right:12px"><input type="checkbox" data-ac="proof" style="width:auto"> 📸 Preuve : capture du bloc</label>
        <label style="display:inline-flex;gap:4px;align-items:center;font-weight:400;margin-right:12px"><input type="checkbox" data-ac="htmldata" style="width:auto"> 🧾 Code HTML du bloc + rapport HTML</label>
        <label style="display:inline-flex;gap:4px;align-items:center;font-weight:400"><input type="checkbox" data-ac="ptable" style="width:auto"> 📋 Tableau de preuve HTML + CSS</label></div></div>
      <div data-ac="besoinState" class="meta"></div>
      <label data-ac="oklabel" hidden style="display:flex;gap:6px;align-items:center;font-weight:600;margin:6px 0"><input type="checkbox" data-ac="expok" style="width:auto"> ✅ J’ai relu l’attendu et je valide : l’audit peut être lancé</label>
      <div class="qa-gate" data-ac="gate" role="status" aria-live="polite" style="text-align:center;margin:6px 0;font-weight:700"></div>
      <div class="acts" style="justify-content:center"><button class="primary" data-ac="go" ${ok ? '' : 'disabled data-why="Ouvre d’abord une page du site (adresse http ou https) dans l’onglet à tester"'} style="font-size:14px;padding:8px 18px">✅ Valider et lancer le diagnostic</button></div>
      <div class="acts" style="justify-content:center"><button data-ac="save">💾 Garder ces réglages par défaut</button><button data-ac="opts">⚙ Options</button><button data-ac="rgaa" title="Les 106 critères du RGAA : contrôle automatique partiel + jugement critère par critère">📋 Critères RGAA (106)</button></div>
      <div class="meta" data-ac="msg"></div>
    </div>`, true);
  const q = (k) => card.querySelector(`[data-ac=${k}]`);
  card.__scopeSel = () => read().focus;
  q('rgaa').onclick = () => { if (typeof openRgaaCard === 'function') openRgaaCard({ scope: read().focus }); };
  const scopeBloc = () => card.querySelector('[data-sc=bloc]').checked;
  // Liste de blocs : ceux ajoutés + le sélecteur en cours de saisie
  const blks = [];
  const blocks = () => { const cur = q('focus').value.trim(); return [...blks, ...(cur && !blks.includes(cur) ? [cur] : [])]; };
  const drawBlks = () => { q('blkList').innerHTML = blks.map((b, i) => `<span style="display:inline-flex;gap:4px;align-items:center;border:1px solid var(--bd);border-radius:12px;padding:0 8px;margin:0 4px 2px 0"><code>${esc(b)}</code><button type="button" data-rmblk="${i}" title="Retirer ce bloc" style="border:0;background:none;cursor:pointer">✖</button></span>`).join(''); q('blkList').querySelectorAll('[data-rmblk]').forEach(b => { b.onclick = () => { blks.splice(+b.dataset.rmblk, 1); drawBlks(); if (!blocks().length) card.querySelector('[data-sc=page]').checked = true; card.dispatchEvent(new Event('change', { bubbles: true })); }; }); };
  const read = () => ({
    tool: q('tool').value, version: q('version').value, level: q('level').value, best: q('best').checked, impactMin: q('impactMin').value,
    categories: [...card.querySelectorAll('[data-accat]')].filter(c => c.checked).map(c => c.dataset.accat), exclude: q('exclude').value.trim(),
    incomplete: q('incomplete').checked, keyboard: q('keyboard').checked, reader: q('reader').checked, runRgaa: q('runRgaa').checked, proofEach: q('proofEach').checked, runAxe: q('runAxe').checked || ![q('keyboard').checked, q('reader').checked, q('runRgaa').checked, q('critFree').value.trim() && q('runFree').checked].some(Boolean) /* aucune exécution cochée : l’audit automatique est lancé d’office, plus de blocage */, runFree: q('runFree').checked,
    proof: q('proof').checked, htmldata: q('htmldata').checked, ptable: q('ptable').checked, expected: q('expected').value.trim(), focus: scopeBloc() ? (blocks()[0] || '') : '', focuses: scopeBloc() ? blocks() : [], expectedEdited: q('expected').dataset.edited === '1', criteria: [...card.querySelectorAll('[data-accr]')].filter(c => c.checked).map(c => c.dataset.accr), critFree: q('critFree').value.trim(), critOne: q('critOne').value, critMode: q('critMode').value
  });
  // Résumé du paramétrage dans le titre de la section pliable (mis à jour à chaque changement)
  const IMP = { critical: 'Critique', serious: 'Grave', moderate: 'Modéré', minor: 'Mineur' };
  const sum = () => { const c = read(); q('sum').textContent = `— WCAG ${c.version} · ${c.level}${c.best ? ' + bonnes pratiques' : ''} · seuil ${IMP[c.impactMin] || c.impactMin} · ${c.categories.length ? c.categories.length + ' thème(s)' : 'tous les thèmes'}${c.exclude ? ' · exclusions' : ''} · clavier ${c.keyboard ? '✓' : '✗'} · lecteur ${c.reader ? '✓' : '✗'}`; };
  card.addEventListener('change', sum); card.addEventListener('input', sum); sum();
  // Attendu : proposé dès qu'un bloc ou un critère est choisi ; l'exécution exige sa validation
  const targeted = () => { const c = read(); return !!(c.focus || c.criteria.length || c.critFree || c.critOne); };
  const syncExp = (e) => { const t = targeted(); q('expbox').hidden = !t; q('oklabel').hidden = !t; if (e && e.target === q('expected')) { q('expected').dataset.edited = '1'; q('expok').checked = false; return; } if (t && (!q('expected').dataset.edited || !q('expected').value)) q('expected').value = a11yExpectedText(read()); if (e && e.target !== q('expok') && e.target.closest && e.target.closest('[data-ac=focus],[data-ac=critOne],[data-ac=critOne2],[data-ac=critFree],[data-accr],[data-sc],[data-ac=expected]')) q('expok').checked = false; /* seule une modification de ce qui est testé annule la validation de l’attendu */ };
  card.addEventListener('change', syncExp); card.addEventListener('input', syncExp); syncExp();
  q('opts').onclick = () => chrome.tabs.create({ url: chrome.runtime.getURL('options.html') + '#a11y' });
  q('pick').onclick = async () => { q('msg').textContent = '🎯 Clique sur le bloc dans la page (Échap = annuler)…'; try { if (!target) { q('msg').textContent = '⚠ Choisis d’abord la page du site à tester (bloc « Page diagnostiquée »).'; return; } const s = await a11yPickBlock(target.id); if (s) { q('focus').value = s; card.querySelector('[data-sc=bloc]').checked = true; q('focus').dispatchEvent(new Event('input', { bubbles: true })); q('msg').textContent = '✔ Bloc choisi.'; } else q('msg').textContent = 'Choix annulé.'; } catch (e) { q('msg').textContent = '❌ ' + e.message; } };
  q('save').onclick = async () => { const { a11yCfg = {} } = await chrome.storage.local.get('a11yCfg'); const { focus, criteria, critFree, proof, htmldata, ptable, expected, ...keep } = read(); await chrome.storage.local.set({ a11yCfg: { ...a11yCfg, ...keep } }); q('msg').textContent = '💾 Réglages gardés par défaut.'; };
  // 🚀 Récapitulatif du lancement : ce que CETTE exécution va faire (page, bloc, critères, attendu)
  // 🎯 Liste déroulante : un seul critère (groupe « g:… » ou règle axe « r:… ») ; les deux listes (bloc et lancement) restent identiques
  const applyCrit = (v) => {
    q('critOne').value = v; q('critOne2').value = v;
    if (!v) return;
    card.querySelectorAll('[data-accr]').forEach(x => { x.checked = v === 'g:' + x.dataset.accr; });
    q('critFree').value = v.startsWith('r:') ? v.slice(2) : v.startsWith('rg:') ? a11yRgaaRules(rgRef, v.slice(3)).join(' ') : '';
    q('proof').checked = true; q('htmldata').checked = true; q('ptable').checked = true;
    syncExp({ target: q('critFree') }); q('expected').dataset.edited = ''; q('expected').value = a11yExpectedText(read()); q('expok').checked = false;
  };
  q('critOne').addEventListener('change', () => applyCrit(q('critOne').value));
  q('critOne2').addEventListener('change', () => applyCrit(q('critOne2').value));
  card.addEventListener('change', (e) => { if (e.isTrusted && e.target.dataset && (e.target.dataset.accr !== undefined)) { q('critOne').value = ''; q('critOne2').value = ''; } });
  q('critFree').addEventListener('input', () => { const cv = q('critOne').value, exp = cv.startsWith('r:') ? cv.slice(2) : cv.startsWith('rg:') ? a11yRgaaRules(rgRef, cv.slice(3)).join(' ') : ''; if (q('critFree').value.trim() !== exp) { q('critOne').value = ''; q('critOne2').value = ''; } });
  const critNames = (c) => (c.critOne || '').startsWith('rg:') ? ['RGAA ' + c.critOne.slice(3) + ' (règles liées : ' + (c.critFree || 'aucune, contrôle manuel / collecte de la page') + ')'] : [...c.criteria.map(k => (A11Y_CRITERIA[k] || {}).l || k), ...(c.critFree ? ['« ' + c.critFree + ' »'] : [])];
  const planUp = () => {
    const c = read(), blk = c.focus || 'la page entière', names = critNames(c), raw = q('focus').value.trim();
    const runs = [c.runAxe && '🔬 audit automatique', c.keyboard && '⌨ clavier', c.reader && '🔊 lecteur d’écran', c.runRgaa && '📋 validation RGAA', c.proofEach && '📸 preuve par constat', (c.critFree && c.runFree) && '🧠 vérification IA', c.proof && '📸 capture', c.htmldata && '🧾 HTML du bloc', c.ptable && '📋 tableau de preuve'].filter(Boolean);
    q('runFreeBox').hidden = !c.critFree;
    q('plan').innerHTML = `<div><b>Cette exécution va :</b></div><ul style="margin:2px 0 2px 18px;padding:0">
      <li>auditer la page : ${target ? `🟢 <b>${esc(String(target.title || '').slice(0, 70))}</b> <span class="meta" style="word-break:break-all">${esc(target.url)}</span>` : '⚠ <b>aucune page du site choisie</b> (bloc « Page diagnostiquée »)'}</li>
      <li>portée : ${scopeBloc() ? (blocks().length > 1 ? '🎯 <b>' + blocks().length + ' blocs</b> (même test sur chacun) : ' + blocks().map(b => '<code>' + esc(b) + '</code>').join(' · ') : blocks().length ? '🎯 <b>bloc</b> <code>' + esc(blocks()[0]) + '</code>' : '⚠ <b>bloc précis choisi mais sélecteur vide</b>') : '📄 <b>page entière</b>' + (raw ? ' <span class="meta">(le sélecteur « ' + esc(raw) + ' » est renseigné mais ignoré : coche « Bloc précis » pour l’utiliser)</span>' : '')}</li>
      <li>exécutions : ${runs.length ? esc(runs.join(' · ')) + (q('runAxe').checked ? '' : ' <span class="meta">(audit automatique lancé d’office : aucune exécution cochée)</span>') : '⚠ <b>aucune exécution cochée</b>'}</li>
      ${c.critOne ? `<li>objectif : <b>${c.critMode === 'fix' ? '🔁 valider la mise en conformité après correctif' : '🔎 valider le critère'}</b> (comparaison avec le dernier diagnostic de ce critère sur ce bloc)</li>` : ''}
      <li>critère(s) : ${names.length ? esc(names.join(' ; ')) : 'tous ceux du paramétrage (WCAG ' + esc(c.version) + ' ' + esc(c.level) + ')'}</li>
      ${targeted() ? `<li>✅ <b>exécuter l’attendu ${c.focuses.length > 1 ? 'de chaque bloc' : 'du bloc « ' + esc(blk) + ' »'}</b> : « ${esc(c.expected || '(attendu à saisir ci-dessus)')} »</li>` : ''}</ul>`;
    const bs = card.dataset.besoinState; q('besoinState').innerHTML = bs === 'ok' ? '🧠 Compréhension du besoin : <b style="color:#15803d">✅ validée</b>' : bs === 'stale' ? '🧠 Compréhension du besoin : <b style="color:#b91c1c">⚠ modifiée — à revalider avant de lancer</b>' : '';
  };
  // 🚦 Porte de lancement : le bouton reste grisé tant que quelque chose manque ; le message (en gras, clignotant) dit quoi faire
  const critPicked = () => { const c = read(); return !!(c.criteria.length || String(c.critFree || '').trim() || q('critOne').value || q('critOne2').value); };
  const gateWhy = () => {
    if (!target) return 'Choisis d’abord la page du site à tester (bloc « 📄 Page diagnostiquée »).';
    if (!critPicked() && !q('critAll').checked) return 'Choisis au moins UN critère à valider : coche-en un dans « 📋 Critères à vérifier », prends-en un dans la liste « 🎯 Critère à valider », saisis-en un — ou coche « Tous les critères du paramétrage ».';
    if (scopeBloc() && !blocks().length) return 'Tu as choisi « 🎯 Bloc précis » : saisis un sélecteur puis « ➕ Ajouter un bloc ou plus », ou repasse en « 📄 Page entière ».';
    const c = read(); if (![c.runAxe, c.keyboard, c.reader, c.runRgaa, c.critFree && c.runFree].some(Boolean)) return 'Coche au moins une exécution dans « Exécutions à lancer » (audit automatique, clavier, lecteur d’écran, validation RGAA ou vérification IA).';
    if (card.dataset.besoinState === 'stale') return 'Le besoin a été modifié : clique « ✅ Valider cette compréhension » avant de lancer.';
    if (targeted() && !q('expok').checked) return 'Relis l’attendu ci-dessus puis coche « ✅ J’ai relu l’attendu et je valide ».';
    return '';
  };
  const gateUp = () => {
    const names = critNames(read()), all = q('critAll').checked, g = gateWhy();
    q('critSel').innerHTML = names.length ? `<b>📋 Critère(s) sélectionné(s) :</b> ${names.map(n => `<span class="qa-chip">${esc(n)}</span>`).join(' ')}` : all ? '<b>📋 Critères :</b> <span class="qa-chip">tous ceux du paramétrage</span>' : '<b class="qa-blink">📋 Aucun critère sélectionné</b>';
    q('go').disabled = !!g || card.dataset.running === '1'; q('go').classList.toggle('qa-off', !!g);
    const m = q('gate'); m.className = 'qa-gate' + (g ? ' qa-blink' : ' qa-ready'); m.textContent = g ? '⚠ ' + g : '✅ Tout est prêt : tu peux valider et lancer.';
    return g;
  };
  card.addEventListener('change', gateUp); card.addEventListener('input', gateUp); card.addEventListener('click', () => setTimeout(gateUp, 0)); card.addEventListener('a11y:state', gateUp);
  card.addEventListener('change', planUp); card.addEventListener('input', planUp); card.addEventListener('click', () => setTimeout(planUp, 0)); card.addEventListener('a11y:state', planUp);
  // Portée : saisir un sélecteur choisit « bloc précis » ; le vider revient à « page entière » ; vérification que le bloc existe
  let probeT = 0;
  q('focus').addEventListener('input', () => { card.querySelector(blocks().length ? '[data-sc=bloc]' : '[data-sc=page]').checked = true; clearTimeout(probeT); probeT = setTimeout(probe, 500); });
  card.querySelectorAll('[data-sc]').forEach(r => r.addEventListener('change', () => { probe(); }));
  async function probe() { const list = blocks(), m = q('blkmsg'); if (!list.length || !scopeBloc() || !target) { m.textContent = ''; return; } const out = []; for (const sel of list) { const p = await a11yBlockProbe(target.id, sel, true).catch(() => ({ found: false })); out.push(p.found ? `✔ <code>${esc(sel)}</code> : ${p.count} élément(s)${list.length === 1 && p.text ? ' · « ' + esc(String(p.text).slice(0, 60)) + ' »' : ''}` : `<span style="color:#b91c1c">⚠ <code>${esc(sel)}</code> : bloc introuvable${p.error ? ' (' + esc(p.error) + ')' : ''}</span>`); } m.innerHTML = out.join('<br>'); }
  q('blkAdd').onclick = () => { const v = q('focus').value.trim(); if (!v) { q('blkmsg').textContent = '⚠ Saisis ou choisis d’abord un bloc.'; return; } if (!blks.includes(v)) blks.push(v); q('focus').value = ''; card.querySelector('[data-sc=bloc]').checked = true; drawBlks(); probe(); card.dispatchEvent(new Event('change', { bubbles: true })); };
  // Page du SITE (jamais le ticket Jira) : cherchée dans le descriptif du ticket ouvert, puis repérée / ouverte
  let cands = [];
  const setTarget = (t) => { target = t; setTimeout(() => gateUp(), 0); const cur = q('pgCur'); if (cur) cur.textContent = t ? '🟢 Page retenue : ' + String(t.title || '').slice(0, 70) + ' — ' + t.url : ''; planUp(); };
  const fillPages = (list, why) => {
    const sel = q('pgSel'); if (!sel) return; cands = list;
    sel.innerHTML = list.map((p, i) => `<option value="${i}">${esc((p.label + ' — ' + p.origin).slice(0, 110))}${p.url ? '' : ''}</option>`).join('') + '<option value="__other">Autre adresse…</option>';
    q('pgOtherBox').hidden = !(list.length === 0); if (!list.length) sel.value = '__other';
    q('pgmsg').textContent = list.length ? `✔ ${list.length} page(s) du site repérée(s) ${why}. Choisis la bonne puis « 📍 Repérer / ouvrir ».` : `⚠ Aucune page du site trouvée ${why} : saisis son adresse ci-dessous.`;
  };
  const searchPages = async (text, why) => { const tabs = (await epTabs()).filter(t => !a11yIsJiraTab(t)); fillPages(a11yPagesFromText(text, tabs), why); };
  card.addEventListener('a11y:text', (e) => { if (isJira && !target) searchPages(e.detail, 'dans ton besoin').catch(() => {}); });
  if (isJira) {
    const key = typeof jiraKeyFromUrl === 'function' ? jiraKeyFromUrl(tab.url) : '';
    (async () => {
      try { if (!key) throw new Error('clé du ticket introuvable dans l’adresse'); await searchPages(await a11yTicketText(key), 'dans le descriptif de ' + key); }
      catch (e) { fillPages([], '(' + e.message + ')'); }
    })();
    q('pgSel').onchange = () => { q('pgOtherBox').hidden = q('pgSel').value !== '__other'; setTarget(null); };
    q('pgOpen').onclick = async () => {
      const v = q('pgSel').value, p = v === '__other' ? { url: q('pgOther').value.trim() } : cands[+v];
      if (!p || !p.url) { q('msg').textContent = '⚠ Cette page n’a pas d’adresse : ouvre-la dans le navigateur puis relance la recherche, ou saisis son adresse (« Autre adresse… »).'; return; }
      q('pgOpen').disabled = true;
      try { const r = await a11yOpenSitePage(p.url); setTarget(r.tab); q('msg').textContent = r.opened ? '📍 Page ouverte dans un nouvel onglet (le ticket reste ouvert).' : '📍 Page repérée dans l’onglet déjà ouvert.'; }
      catch (e) { q('msg').textContent = '❌ ' + e.message; } finally { q('pgOpen').disabled = false; }
    };
  }
  planUp(); gateUp();
  const gateT = setInterval(() => { if (!card.isConnected) clearInterval(gateT); else gateUp(); }, 1500);   // rattrape les changements faits par d’autres blocs (besoin, ticket…)
  q('go').onclick = async () => {
    if (gateUp()) { q('gate').scrollIntoView({ block: 'center' }); return; }
    const c = read();
    if (!target) { q('msg').textContent = '⚠ Choisis d’abord la page du site à tester : l’onglet actif est un ticket Jira.'; return; }
    if (scopeBloc() && !blocks().length) { q('msg').textContent = '⚠ « Bloc précis » est choisi mais aucun bloc n’est renseigné : saisis un sélecteur (ou 🎯 Choisir sur la page), ou repasse en « Page entière ».'; return; }
    if (![c.runAxe, c.keyboard, c.reader, c.runRgaa, c.critFree && c.runFree].some(Boolean)) { q('msg').textContent = '⚠ Aucune exécution cochée : coche au moins l’audit automatique, le clavier, le lecteur d’écran, la validation RGAA ou la vérification IA.'; return; }
    if (card.dataset.besoinState === 'stale') { q('msg').textContent = '⚠ Le besoin a été modifié : revalide la compréhension (« ✅ Valider cette compréhension ») avant de lancer.'; return; }
    if (targeted() && !q('expok').checked) { q('msg').textContent = '⚠ Relis l’attendu puis coche « J’ai relu l’attendu et je valide » avant de lancer.'; q('oklabel').scrollIntoView({ block: 'center' }); q('oklabel').style.outline = '3px solid #dc2626'; setTimeout(() => { q('oklabel').style.outline = ''; }, 2500); return; }
    if (targeted()) { // étape de confirmation : dire ce que cette exécution va exécuter
      const yes = await panelConfirm(`Cette exécution va exécuter l’attendu ${c.focuses.length > 1 ? 'des ' + c.focuses.length + ' blocs « ' + c.focuses.join(' », « ') + ' »' : 'du bloc « ' + (c.focus || 'page entière') + ' »'} sur la page « ${String(target.title || '').slice(0, 60)} » (${target.url}) :\n« ${c.expected || '—'} »\n\nCritère(s) : ${critNames(c).join(' ; ') || 'ceux du paramétrage'}.\n\nLancer le diagnostic ?`, { ok: 'Lancer', cancel: 'Annuler' });
      if (!yes) { q('msg').textContent = 'Lancement annulé.'; return; }
    }
    card.dataset.running = '1'; q('go').disabled = true;
    q('msg').textContent = `▶ Diagnostic ${c.level}${c.best ? ' + bonnes pratiques' : ''} (WCAG ${c.version}) lancé…`;
    try { await runA11yFromCard(target, c); q('msg').textContent = '✔ Diagnostic terminé : résultats ci-dessous.'; }
    catch (e) { q('msg').textContent = '❌ ' + e.message; } finally { card.dataset.running = ''; gateUp(); }
  };
  if (ok && typeof a11yBesoinMount === 'function') { try { a11yBesoinMount(card, tabRef, q); } catch (_) { /* mode besoin indisponible */ } }
  if (typeof a11yTicketMount === 'function') a11yTicketMount(card, tab).catch(() => {});
  return card;
}
