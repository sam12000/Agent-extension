// 🧱 Construire un scénario : une étape à la fois, en direct sur le site, avec validation humaine avant la suivante.
// Jouer → verdict + capture → Valider / Corriger et rejouer / Sauter / Capter son propre geste → Enregistrer comme scénario.

let BLD = null; // { title, startUrl, steps:[{action, expected, status, reason, shot, locked, stale, rec, orig}], vars, started, scenarioId, caseIdx, scn }
let bldCard = null;
const BLD_DRAFT = 'buildDraft';
const BLD_ICON = { todo: '○', running: '▶', pass: '✓', validated: '🔒', fail: '✕', skipped: '⏭' };

function bldNewStep(action = '', expected = '') { return { action, expected, status: 'todo', reason: '', shot: '', locked: false, stale: false, rec: null, orig: null }; }

async function openBuildCard() {
  if (bldCard && document.body.contains(bldCard)) { bldCard.scrollIntoView({ behavior: 'smooth' }); return bldCard; }
  const scns = await getScenarios();
  BLD = { title: 'Scénario construit ' + new Date().toLocaleString((self.qaLoc ? self.qaLoc() : 'fr-FR'), { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).replace(',', ''), startUrl: '', steps: [bldNewStep()], vars: {}, started: false, scenarioId: null, caseIdx: 0, scn: null };
  const el = add('plan card-in bld', `<h3>🧱 Construire un scénario <span class="meta" style="font-weight:400">— test en direct, étape par étape</span>${typeof figmaTglHtml === 'function' ? ' ' + figmaTglHtml() : ''}</h3>
    <div class="meta">Écris une étape, <b>▶ Joue-la</b> sur le site, puis <b>✔ Valide</b>, <b>corrige</b> et rejoue, ou <b>capte ton propre geste</b>. Rien n’est enregistré tant que tu n’as pas cliqué sur 💾. Le compte, l’onglet et l’environnement verrouillé restent les mêmes d’une étape à l’autre.</div>
    <fieldset data-b="srcbox" style="border:1px solid var(--bd);border-radius:8px;padding:6px 10px;margin:8px 0"><legend><b>Créer le scénario à partir de</b></legend>
      <div class="acts" style="margin:2px 0 6px">
        <button data-bsrc="new" class="primary">➕ Étape par étape</button><button data-bsrc="scn">📚 Scénario existant</button><button data-bsrc="test">🧪 Depuis un test</button><button data-bsrc="free">✍ Génération libre (texte)</button><button data-bsrc="rec">⏺ Enregistrement live</button><button data-bsrc="video">🎥 Génération libre par vidéo</button>
      </div>
      <div data-bpane="new" class="meta">Écris la première étape ci-dessous, joue-la, puis ajoute la suite (ou 🧠 Suggérer la suite).</div>
      <div data-bpane="scn" hidden>
        <label>🔎 Rechercher un scénario (nom, description, identifiant)<input data-b="scnq" placeholder="ex. panier, connexion, SCN-…"></label>
        <label>Scénario<select data-b="from"><option value="">— choisis un scénario —</option>${scns.map(sc => `<option value="${esc(sc.id)}">${esc(sc.name)} (v${sc.version || 1})</option>`).join('')}</select></label>
        <div class="acts"><button data-b-go="imp">⬆ Importer un scénario (.json)</button><input type="file" data-b="impfile" accept=".json" hidden></div>
      </div>
      <div data-bpane="test" hidden>
        <div class="meta">Cas de l’éditeur du panneau (ouverts depuis Jira, QA-ALM, un modèle, une génération…). Choisis le cas à reprendre : ses étapes sont chargées ici pour être jouées une à une.</div>
        <div data-b="tests" style="max-height:180px;overflow:auto;margin:4px 0"></div>
        <div class="acts"><button class="primary" data-b-go="loadtest">📥 Charger ce cas</button><button data-b-go="reloadtests">↻ Actualiser la liste</button></div>
      </div>
      <div data-bpane="free" hidden>
        <label>✍ Décris le parcours en expression libre<textarea data-b="free" rows="3" placeholder="Ex. : Depuis l’accueil, rechercher « café », ouvrir la 1re fiche, ajouter au panier ; le compteur du panier doit passer à 1."></textarea></label>
        <div class="acts"><button class="primary" data-b-go="genfree">✍ Générer les étapes</button></div>
      </div>
      <div data-bpane="rec" hidden>
        <div class="meta">Fais tout le parcours toi-même sur l’onglet du site : chaque clic, saisie et choix est enregistré, puis l’IA en tire les étapes (vrais sélecteurs).</div>
        <div class="acts"><button class="primary" data-b-go="recstart">⏺ Démarrer l’enregistrement</button><button data-b-go="recstop" disabled>⏹ Arrêter</button><button data-b-go="recgen" disabled>🧠 Générer les étapes</button></div>
        <div class="meta" data-b="recinfo"></div>
      </div>
      <div data-bpane="video" hidden>
        <label>🎥 Vidéo du parcours (enregistrement d’écran : .webm, .mp4…)<input type="file" data-b="vid" accept="video/*"></label>
        <label>Précisions (facultatif)<input data-b="vnote" placeholder="ex. compte client connecté, magasin de Paris 15"></label>
        <div class="acts"><button class="primary" data-b-go="genvideo">🎞 Analyser la vidéo et générer les étapes</button></div>
      </div>
      <label data-b="caserow" hidden>Cas à reprendre<select data-b="case"></select></label>
      <div class="meta">Les étapes chargées ou générées arrivent dans la liste ci-dessous, <b>à jouer</b> (▶) et valider une à une, ou d’un coup avec « ▶ Rejouer tout le scénario ». Rien n’est enregistré avant 💾.</div>
    </fieldset>
    <label>Titre<input data-b="title" value="${esc(BLD.title)}"></label>
    <label>Page de départ (facultatif — vide = accueil de l’environnement actif)<input data-b="url" placeholder="https://…"></label>
    <div data-b="list"></div>
    <div class="acts"><button data-b-go="add">＋ Étape</button><button data-b-go="suggest" title="L’IA propose la prochaine étape d’après la page actuelle">🧠 Suggérer la suite</button><button data-b-go="capture" title="Fais l’action toi-même sur le site : elle est transformée en étape">⏺ Capter mon geste</button></div>
    <div class="acts"><button class="primary" data-b-go="save">💾 Enregistrer comme scénario</button><button data-b-go="runall">▶ Rejouer tout le scénario</button></div>
    <details data-b="combo" style="margin-top:8px;border:1px solid var(--bd);border-radius:8px;padding:6px 8px"><summary style="cursor:pointer;font-weight:600">▶ Rejouer mes scénarios — combiner, ordonner, exécuter</summary><div data-b="combobody"><div class="meta">Ouvre la section pour charger tes scénarios.</div></div></details>
    <div class="acts"><button data-b-go="openscn" hidden>🗂 Ouvrir dans Scénarios</button><button data-b-go="fresh" title="Efface le brouillon et recommence">🆕 Nouveau scénario</button></div>
    <div data-b="status" class="meta"></div>`, true);
  bldCard = el;
  const q = (k) => el.querySelector(`[data-b=${k}]`);
  const st = (t) => { q('status').textContent = t; };
  const S = () => BLD.steps;

  const readDom = () => {
    BLD.title = q('title').value.trim() || BLD.title; BLD.startUrl = q('url').value.trim();
    el.querySelectorAll('[data-bstep]').forEach(row => { const i = +row.dataset.bstep, s = S()[i]; if (!s) return; s.action = row.querySelector('[data-f=action]').value; s.expected = row.querySelector('[data-f=expected]').value; });
  };
  let persistT = null;
  const persist = () => { clearTimeout(persistT); persistT = setTimeout(() => { try { chrome.storage.local.set({ [BLD_DRAFT]: { at: new Date().toISOString(), gen: BLD.gen || null, title: BLD.title, startUrl: BLD.startUrl, scenarioId: BLD.scenarioId, caseIdx: BLD.caseIdx, vars: BLD.vars, started: BLD.started, steps: BLD.steps.map(x => ({ action: x.action, expected: x.expected, status: x.status === 'running' ? 'todo' : x.status, reason: x.reason, locked: x.locked, stale: x.stale, orig: x.orig, rec: x.rec })) } }); } catch (_) { /* brouillon non conservé */ } }, 400); };
  const draw = () => {
    persist();
    q('list').innerHTML = S().map((s, i) => `<div data-bstep="${i}" style="border:1px solid var(--bd);border-radius:8px;padding:6px 8px;margin:5px 0;${s.status === 'running' ? 'border-color:#2563eb;' : s.status === 'fail' ? 'border-color:#dc2626;' : s.status === 'pass' || s.status === 'validated' ? 'border-color:#16a34a;' : ''}${s.stale ? 'opacity:.75;' : ''}">
      <div style="display:flex;gap:6px;align-items:center"><span class="qa-stepn ${s.status === 'pass' || s.status === 'validated' ? 'ok' : s.status === 'fail' ? 'ko' : s.status === 'running' ? 'run' : s.status === 'skipped' ? 'off' : ''}" title="${esc(s.status)}">${BLD_ICON[s.status] || '○'} Pas ${i + 1}</span>${s.stale ? '<span class="meta">⚠ à rejouer (une étape précédente a été rouverte)</span>' : ''}<span style="flex:1"></span>
        <button data-bs="up" title="Monter" ${i === 0 ? 'disabled' : ''}>▲</button><button data-bs="down" title="Descendre" ${i === S().length - 1 ? 'disabled' : ''}>▼</button><button data-bs="del" title="Supprimer l’étape">🗑</button></div>
      <textarea data-f="action" rows="2" placeholder="Action à faire (ex. : rechercher « lait » et ouvrir le premier produit)" ${s.locked ? 'readonly' : ''}>${esc(s.action)}</textarea>
      <input data-f="expected" placeholder="Résultat attendu (ex. : la fiche produit s’affiche avec un prix)" value="${esc(s.expected)}" ${s.locked ? 'readonly' : ''}>
      ${s.reason ? `<div class="meta" style="margin:3px 0;${s.status === 'fail' ? 'color:#b91c1c' : ''}">${s.status === 'fail' ? '❌ ' : ''}${esc(s.reason)}</div>` : ''}
      ${s.shot ? `<img src="${s.shot}" alt="Capture de l’étape ${i + 1}" style="max-width:100%;max-height:120px;border-radius:6px;border:1px solid var(--bd);margin:3px 0">` : ''}
      <div class="acts">
        <button class="primary" data-bs="play" ${s.locked ? 'disabled' : ''}>${s.status === 'todo' ? '▶ Jouer' : '↻ Rejouer'}</button>
        ${s.locked ? '<button data-bs="unlock">🔓 Rouvrir</button>' : `<button data-bs="validate" ${s.status === 'pass' ? 'class="primary"' : ''}>✔ Valider</button>`}
        <button data-bs="skip">⏭ Sauter</button><button data-bs="capture">⏺ Capter</button>
      </div></div>`).join('');
  };

  const fromScenario = async (id) => {
    BLD.scenarioId = null; BLD.scn = null; BLD.gen = null; q('caserow').hidden = true;
    if (!id) { BLD.steps = [bldNewStep()]; draw(); return; }
    const sc = await getScenario(id); if (!sc) return;
    BLD.scn = sc; BLD.scenarioId = sc.id; BLD.title = sc.name; q('title').value = sc.name;
    const tcs = sc.suite.testCases || [];
    q('case').innerHTML = tcs.map((t, i) => `<option value="${i}">${esc(t.id)} — ${esc(t.title || '')}</option>`).join('');
    q('caserow').hidden = tcs.length < 2; BLD.caseIdx = 0;
    loadCase(0);
  };
  const srcCases = () => (BLD.scn ? BLD.scn.suite.testCases : BLD.gen ? BLD.gen.testCases : null) || [];
  const loadCase = (ci) => {
    const t = srcCases()[ci]; BLD.caseIdx = ci; BLD.vars = {}; BLD.started = false;
    if (BLD.gen && t) { BLD.title = t.title || BLD.title; q('title').value = BLD.title; }
    q('url').value = t && t.startUrl || '';
    BLD.steps = t && t.steps.length ? t.steps.map(s => ({ ...bldNewStep(s.action, s.expected), orig: s })) : [bldNewStep()];
    draw(); st(`${BLD.steps.length} étape(s) chargée(s) : rejoue-les une à une ou ajoute la suite.`);
  };

  /** Charge une suite générée (texte, enregistrement, vidéo) ou un cas de l'éditeur : nouveau scénario, étapes à jouer. */
  const loadSuite = (suite, label, ci = 0) => {
    const tcs = (suite && suite.testCases || []).filter(t => t.steps && t.steps.length);
    if (!tcs.length) throw new Error('aucune étape à charger');
    BLD.scn = null; BLD.scenarioId = null; BLD.gen = { ...suite, testCases: tcs };
    q('from').value = ''; el.querySelector('[data-b-go=openscn]').hidden = true;
    q('case').innerHTML = tcs.map((t, i) => `<option value="${i}">${esc(t.id)} — ${esc(t.title || '')}</option>`).join('');
    q('caserow').hidden = tcs.length < 2; q('case').value = String(Math.min(ci, tcs.length - 1));
    loadCase(Math.min(ci, tcs.length - 1));
    st(`${label} : ${BLD.steps.length} étape(s) chargée(s)${tcs.length > 1 ? ` (cas ${Math.min(ci, tcs.length - 1) + 1}/${tcs.length}, change de cas avec « Cas à reprendre »)` : ''}. Joue-les une à une (▶) ou « ▶ Rejouer tout le scénario », puis 💾.`);
  };
  const genSuite = (res, request, source) => {
    const sui = normalizeSuite({ ...res, request }); sui.source = source;
    sui.testCases.forEach(t => { t.source = t.source || source; });
    return sui;
  };
  // Liste des cas de l'éditeur (🧪 Depuis un test)
  const drawTests = () => {
    const cases = (typeof lastSuite !== 'undefined' && lastSuite && lastSuite.testCases ? lastSuite.testCases : []).filter(t => t.steps && t.steps.length);
    q('tests').innerHTML = cases.length ? cases.map((t, i) => `<label style="display:flex;gap:6px;align-items:flex-start;font-weight:400"><input type="radio" name="bldtc" data-btc="${i}" ${i ? '' : 'checked'} style="width:auto;margin-top:3px"> <span><b>${esc(t.id)}</b> ${esc(t.title || '')} <span class="meta">· ${t.steps.length} étape(s)${t.status === 'validated' ? ' · ✅ validé' : ''}</span></span></label>`).join('')
      : '<div class="meta">Aucun cas dans l’éditeur : ouvre un cas (🔎 Jira, QA-ALM, 📚 Modèles…) ou utilise une génération libre.</div>';
  };
  const fillScn = async () => {
    const kw = String(q('scnq').value || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const keep = q('from').value, l = await getScenarios();
    const shown = l.filter(sc => !kw || [sc.name, sc.description, sc.id].join(' ').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').includes(kw));
    q('from').innerHTML = `<option value="">— ${shown.length ? 'choisis un scénario' : l.length ? 'aucun résultat' : 'aucun scénario sauvegardé'} —</option>` + shown.map(sc => `<option value="${esc(sc.id)}">${esc(sc.name)} (v${sc.version || 1})</option>`).join('');
    if (shown.some(sc => sc.id === keep)) q('from').value = keep;
  };
  const showSrc = (k) => {
    el.querySelectorAll('[data-bsrc]').forEach(x => x.classList.toggle('primary', x.dataset.bsrc === k));
    el.querySelectorAll('[data-bpane]').forEach(p => { p.hidden = p.dataset.bpane !== k; });
    if (k === 'test') drawTests();
  };
  // ⏺ Enregistrement live de tout le parcours (distinct de « Capter mon geste », qui insère après une étape)
  const recLive = async (go, b) => {
    if (go === 'recstart') {
      if (run) { st('⚠ Une exécution est en cours.'); return; }
      if (capAt != null) { st('⚠ Une capture de geste est en cours : arrête-la d’abord.'); return; }
      const tab = await getTab().catch(() => null);
      if (!tab || !/^https?:/.test(tab.url || '')) { st('⚠ Ouvre d’abord la page du site dans l’onglet actif.'); return; }
      Object.assign(rec, { active: true, tabId: tab.id, events: [], shots: [], video: null, videoChunks: [], startedAt: new Date().toISOString(), lastShot: 0 });
      await injectRecorder(tab.id); recLiveOn = true;
      b.disabled = true; el.querySelector('[data-b-go=recstop]').disabled = false; el.querySelector('[data-b-go=recgen]').disabled = true;
      const tick = () => { if (!rec.active || !recLiveOn) return; const n = rec.events.filter(e => !['state', 'page'].includes(e.kind)).length; q('recinfo').innerHTML = `<b>🔴 Enregistrement en cours</b> dans « ${esc(tab.title || tab.url)} » — ${n} action(s). Fais ton parcours, puis ⏹ Arrêter.`; setTimeout(tick, 700); };
      tick(); st('⏺ Enregistrement démarré.'); return;
    }
    if (go === 'recstop') {
      rec.active = false; recLiveOn = false;
      try { await chrome.tabs.sendMessage(rec.tabId, { type: 'rec:stop' }); } catch (_) { /* onglet fermé */ }
      rec.events = await maskAccounts(rec.events);
      const n = rec.events.filter(e => !['state', 'page'].includes(e.kind)).length;
      b.disabled = true; const sb = el.querySelector('[data-b-go=recstart]'); sb.disabled = false; sb.textContent = '⏺ Recommencer'; el.querySelector('[data-b-go=recgen]').disabled = !n;
      q('recinfo').textContent = `⏹ Enregistrement terminé : ${n} action(s)${n ? ' — 🧠 Générer les étapes.' : ' (aucune action : recommence).'}`;
      st('⏹ Enregistrement arrêté.'); return;
    }
    if (go === 'recgen') {
      b.disabled = true; st('🧠 L’IA transforme l’enregistrement en étapes…'); setBusy(true);
      try {
        const agent = await getActiveAgent();
        const parts = [{ type: 'text', text: await recordingToPrompt(rec.events) + await agentDesignContext(agent) }];
        const pick = rec.shots.length <= 6 ? rec.shots : [0, 1, 2, 3, 4, 5].map(k => rec.shots[Math.round(k * (rec.shots.length - 1) / 5)]);
        pick.forEach(sh => { parts.push({ type: 'text', text: `Capture après l’événement ${sh.i + 1} :` }); parts.push({ type: 'image', mime: 'image/jpeg', data: sh.data.split(',')[1] }); });
        const res = parseJSON(await callLLM(await getPrompt('recording'), [{ role: 'user', content: parts }], { maxTokens: 8000 })) || {};
        if (!res.testCases || !res.testCases.length) throw new Error('aucune étape déduite de l’enregistrement' + (res.reply ? ' — ' + res.reply : ''));
        loadSuite(genSuite(res, 'Scénario construit — enregistrement', 'enregistrement'), '⏺ Enregistrement');
      } finally { b.disabled = false; setBusy(false); }
    }
  };
  let recLiveOn = false;

  const tcFromModel = () => {
    const steps = S().filter(s => s.action.trim() && s.status !== 'skipped').map(s => ({ ...(s.orig || {}), action: s.action.trim(), expected: s.expected.trim() || 'L’étape se déroule sans erreur' }));
    return steps;
  };
  const saveModel = async () => {
    readDom();
    const steps = tcFromModel(); if (!steps.length) throw new Error('aucune étape à enregistrer');
    const ag = await getActiveAgent();
    let suite, id = BLD.scenarioId || undefined;
    if (BLD.scn) {
      suite = JSON.parse(JSON.stringify(BLD.scn.suite)); const t = suite.testCases[BLD.caseIdx]; t.steps = steps; t.startUrl = BLD.startUrl || t.startUrl || '';
      const old = new Map((BLD.scn.suite.testCases || []).map(x => [x.id, caseSigOf(x)]));
      if (suite.testCases.length === old.size && suite.testCases.every(x => old.get(x.id) === caseSigOf(x))) return { sc: BLD.scn, changed: false };
    } else {
      const g = BLD.gen ? (BLD.gen.testCases || [])[BLD.caseIdx] || {} : {};
      const tc = { id: 'TC-BLD-' + Date.now().toString(36).toUpperCase().slice(-4), storyKey: g.storyKey || null, title: BLD.title, criteria: g.criteria || [], type: g.type || 'Nominal', priority: g.priority || 'P2', preconditions: g.preconditions || '', data: g.data || '', source: g.source || undefined, startUrl: BLD.startUrl || '', automatable: true, status: S().filter(x => x.action.trim() && x.status !== 'skipped').every(x => x.status === 'pass' || x.status === 'validated') ? 'validated' : 'draft', steps };
      suite = normalizeSuite({ stories: [], testCases: [tc], request: 'Scénario construit en direct' });
      suite.agent = { id: ag.id, name: ag.name, icon: ag.icon, kind: ag.kind };
    }
    // Rejeu sans IA : seulement si toutes les étapes ont été jouées avec succès pendant la construction et n’ont pas bougé depuis
    try {
      const t = suite.testCases[BLD.caseIdx];
      const played = S().filter(s => s.action.trim() && s.status !== 'skipped');
      if (played.length === t.steps.length && played.every(s => (s.status === 'pass' || s.status === 'validated') && s.rec && !s.stale)) t.replay = { hash: stepsHash(t), steps: played.map(s => s.rec), at: new Date().toISOString() };
    } catch (_) { /* rejeu facultatif */ }
    const sc = await saveScenario({ id, name: id ? undefined : BLD.title, suite, agentId: suite.agent && suite.agent.id });
    BLD.scn = sc; BLD.scenarioId = sc.id; BLD.gen = null;
    if (![...q('from').options].some(o => o.value === sc.id)) q('from').add(new Option(`${sc.name} (v${sc.version})`, sc.id));
    [...q('from').options].forEach(o => { if (o.value === sc.id) o.textContent = `${sc.name} (v${sc.version})`; }); q('from').value = sc.id;
    el.querySelector('[data-b-go=openscn]').hidden = false;
    add('sys', `💾 Scénario « ${sc.name} » (v${sc.version}) enregistré : retrouve-le dans 🗂 Scénarios (en haut de la liste).`);
    return { sc, changed: true };
  };

  const playStep = async (i) => {
    readDom(); const s = S()[i]; campaignStop = false;
    if (run) { st('⚠ Une exécution est déjà en cours.'); return; }
    if (!s.action.trim()) { st('⚠ Écris d’abord l’action de l’étape ' + (i + 1) + '.'); return; }
    if (!s.expected.trim()) s.expected = 'L’étape se déroule sans erreur';
    const before = S().slice(0, i).filter(x => x.action.trim() && x.status === 'todo');
    const tc = { id: 'BUILD', title: `${BLD.title} — étape ${i + 1}`, storyKey: null, data: '', preconditions: '', type: 'Nominal', startUrl: BLD.startUrl || '', steps: [{ action: s.action.trim(), expected: s.expected.trim() }] };
    const p = caseToPlan(tc, { stories: [], figmaRefs: {} }); p.caseId = null; p.replay = null;
    if (!BLD.started) {
      p.freshStart = true;
      if (!p.startUrl) p.startUrl = new URL('accueil', (await activeEnv()).url).href;
    } else { p.chained = true; p.initialVars = { ...BLD.vars }; }
    s.status = 'running'; s.reason = ''; draw(); st(before.length ? `▶ Étape ${i + 1} en cours (⚠ ${before.length} étape(s) précédente(s) pas encore jouée(s)).` : `▶ Étape ${i + 1} en cours…`);
    const dock = document.getElementById('runDock'), ownBar = !runCtl;
    if (ownBar) { skipIds = new Set(); skipCurrent = false; dock.onclick = onRunBarClick; runCtl = { bar: dock, list: [{ id: p.title }], current: p.title, paused: false, pendingIds: [p.title], plan: Object.assign(p, { liveEditOff: true }) }; refreshRunBar(); }
    let r = null;
    try { r = await runPlan(p, renderPlan(p, false)); }
    catch (e) { add('err', 'Étape non jouée : ' + e.message); }
    finally { if (ownBar && runCtl) { runCtl.bar.innerHTML = ''; runCtl.bar.hidden = true; runCtl = null; } setBusy(false); }
    const rs = r && r.steps && r.steps[0];
    if (!rs) { s.status = 'todo'; s.reason = 'Étape non jouée (erreur)'; }
    else if (rs.reason === 'Arrêt utilisateur') { s.status = 'todo'; s.reason = '⏹ Arrêtée par toi : modifie l’étape si besoin puis rejoue-la.'; }
    else {
      s.status = rs.status === 'pass' ? 'pass' : rs.status === 'skipped' ? 'skipped' : 'fail'; s.reason = rs.status === 'pass' ? (rs.reason || '') : (rs.reason || 'échec');
      s.shot = rs.screenshot || ''; s.stale = false;
      let rec = null; try { const b = buildReplay(r); rec = b ? b[0] : null; } catch (_) { /* pas de rejeu */ }
      s.rec = s.status === 'pass' ? rec : null;
      BLD.vars = { ...(r.vars || BLD.vars) }; BLD.started = true;
    }
    draw();
    st(s.status === 'pass' ? `✅ Étape ${i + 1} réussie : ✔ Valide-la pour passer à la suite, ou modifie-la et rejoue.` : s.status === 'fail' ? `❌ Étape ${i + 1} en échec : corrige le texte ou le résultat attendu, puis ↻ Rejouer (la page reste dans son état actuel).` : st_(s));
  };
  const st_ = (s) => s.reason || '';

  const suggest = async () => {
    readDom(); const tab = await getTab();
    st('🧠 L’IA regarde la page…');
    const pg = await pageTextsOf(tab.id);
    const done = S().filter(x => x.action.trim() && (x.status === 'pass' || x.status === 'validated')).map((x, k) => `${k + 1}. ${x.action} → ${x.expected}`).join('\n') || '(aucune)';
    const ag = await getActiveAgent();
    const sys = `Tu es un testeur QA e-commerce qui construit un scénario de recette ÉTAPE PAR ÉTAPE avec la testeuse. Propose UNE SEULE prochaine étape, exécutable par un agent sur la page affichée : une action claire et un résultat attendu vérifiable. Réponds UNIQUEMENT avec {"action":"…","expected":"…"}.` + await agentDesignContext(ag);
    const usr = `Titre du scénario : ${BLD.title}\nÉtapes déjà réussies :\n${done}\n\nPage actuelle : ${(pg && pg.title) || tab.title} — ${(pg && pg.url) || tab.url}\nTextes visibles : ${((pg && pg.texts) || []).slice(0, 60).join(' | ').slice(0, 2500)}`;
    try {
      const res = parseJSON(await callLLM(sys, [{ role: 'user', content: usr }], { maxTokens: 500 }));
      if (!res || !res.action) throw new Error('réponse vide');
      const last = S()[S().length - 1];
      if (last && !last.action.trim()) { last.action = String(res.action); last.expected = String(res.expected || ''); } else S().push(bldNewStep(String(res.action), String(res.expected || '')));
      draw(); st('🧠 Étape proposée : relis-la, modifie-la au besoin, puis ▶ Joue-la.');
    } catch (e) { st('❌ Suggestion impossible : ' + e.message); }
  };

  // ⏺ Capter son propre geste : l’enregistreur transforme ce que tu fais sur le site en étapes rédigées, insérées après l’étape visée
  let capAt = null;
  const capture = async (afterIdx) => {
    if (capAt != null) { // 2ᵉ clic = arrêt
      rec.active = false;
      try { await chrome.tabs.sendMessage(rec.tabId, { type: 'rec:stop' }); } catch (_) { /* onglet fermé */ }
      rec.events = await maskAccounts(rec.events);
      const n = rec.events.filter(e => !['state', 'page'].includes(e.kind)).length, at = capAt; capAt = null;
      el.querySelectorAll('[data-b-go=capture]').forEach(b => { b.textContent = '⏺ Capter mon geste'; });
      if (!n) { st('Aucun geste capté.'); return; }
      st('🧠 L’IA rédige les étapes à partir de ton geste…'); setBusy(true);
      try {
        const agent = await getActiveAgent();
        const parts = [{ type: 'text', text: await recordingToPrompt(rec.events) + await agentDesignContext(agent) }];
        const pick = rec.shots.length <= 4 ? rec.shots : [0, 1, 2, 3].map(k => rec.shots[Math.round(k * (rec.shots.length - 1) / 3)]);
        pick.forEach(sh => { parts.push({ type: 'text', text: `Capture après l’événement ${sh.i + 1} :` }); parts.push({ type: 'image', mime: 'image/jpeg', data: sh.data.split(',')[1] }); });
        const res = parseJSON(await callLLM(await getPrompt('recording'), [{ role: 'user', content: parts }], { maxTokens: 4000 }));
        const ns = ((res.testCases || [])[0] || {}).steps || [];
        if (!ns.length) throw new Error('aucune étape déduite');
        const add_ = ns.map(x => { const s = bldNewStep(String(x.action || ''), String(x.expected || '')); s.status = 'pass'; s.reason = '🖐 Réalisée par toi sur le site (à valider)'; return s; });
        S().splice(at + 1, 0, ...add_); BLD.started = true; draw(); st(`⏺ ${add_.length} étape(s) ajoutée(s) d’après ton geste : relis-les puis ✔ Valide-les.`);
      } catch (e) { st('❌ ' + e.message); } finally { setBusy(false); }
      return;
    }
    const tab = await getTab();
    if (!tab || !/^https?:/.test(tab.url || '')) { st('Ouvre d’abord le site à tester dans l’onglet actif.'); return; }
    Object.assign(rec, { active: true, tabId: tab.id, events: [], shots: [], video: null, videoChunks: [], startedAt: new Date().toISOString(), lastShot: 0 });
    await injectRecorder(tab.id); capAt = afterIdx;
    el.querySelectorAll('[data-b-go=capture]').forEach(b => { b.textContent = '⏹ Arrêter la capture'; });
    st('⏺ Capture en cours : fais ton geste sur le site, puis clique sur « ⏹ Arrêter la capture ».');
  };

  el.addEventListener('click', async (ev) => {
    const b = ev.target.closest('button'); if (!b) return;
    const row = b.closest('[data-bstep]'), i = row ? +row.dataset.bstep : -1, a = b.dataset.bs, g = b.dataset.bGo;
    if (b.dataset.bsrc) { showSrc(b.dataset.bsrc); if (b.dataset.bsrc === 'new' && (BLD.scn || BLD.gen)) { BLD.scn = null; BLD.gen = null; BLD.scenarioId = null; q('from').value = ''; q('caserow').hidden = true; el.querySelector('[data-b-go=openscn]').hidden = true; BLD.steps = [bldNewStep()]; BLD.started = false; BLD.vars = {}; draw(); st('➕ Nouveau scénario : écris la première étape.'); } return; }
    try {
      if (g === 'imp') { q('impfile').click(); return; }
      if (g === 'reloadtests') { drawTests(); return; }
      if (g === 'loadtest') {
        const r = el.querySelector('[data-btc]:checked'); if (!r) { st('⚠ Choisis un cas.'); return; }
        const cases = lastSuite.testCases.filter(t => t.steps && t.steps.length);
        loadSuite({ ...lastSuite, testCases: JSON.parse(JSON.stringify(cases)) }, '🧪 Cas de l’éditeur', +r.dataset.btc); return;
      }
      if (g === 'genfree') {
        const t = q('free').value.trim(); if (!t) { st('⚠ Décris d’abord le parcours.'); return; }
        if (run) { st('⚠ Une exécution est en cours.'); return; }
        b.disabled = true; st('✍ L’IA rédige les étapes du parcours…');
        try {
          const r = await onSendTestCases(t, { fresh: true, direct: true, force: true });
          if (r && r.testCases && r.testCases.length) loadSuite(genSuite({ testCases: JSON.parse(JSON.stringify(r.testCases)), stories: [] }, 'Scénario construit — texte libre', 'texte'), '✍ Génération libre');
          else st('⚠ ' + (r && r.error ? r.error : 'L’IA n’a pas produit d’étapes' + (r && r.reply ? ' : « ' + r.reply.slice(0, 200) + ' »' : '') + ' — précise le parcours (page de départ, actions, résultat attendu) puis relance.'));
        } finally { b.disabled = false; }
        return;
      }
      if (g === 'recstart' || g === 'recstop' || g === 'recgen') { await recLive(g, b); return; }
      if (g === 'genvideo') {
        const f = q('vid').files[0]; if (!f) { st('⚠ Choisis d’abord une vidéo du parcours.'); return; }
        if (run) { st('⚠ Une exécution est en cours.'); return; }
        b.disabled = true; st('🎞 Analyse de la vidéo…');
        try {
          const res = await analyzeVideo(f, q('vnote').value.trim(), (t) => st('🎞 ' + t));
          if (!res || !res.testCases || !res.testCases.length) throw new Error('aucune étape déduite de la vidéo' + (res && res.reply ? ' — ' + res.reply : ''));
          loadSuite(genSuite(res, 'Scénario construit — vidéo', 'video'), '🎥 Vidéo');
        } finally { b.disabled = false; }
        return;
      }
      if (g === 'add') { readDom(); S().push(bldNewStep()); draw(); el.querySelector(`[data-bstep="${S().length - 1}"] textarea`).focus(); }
      else if (g === 'openscn') { setMode('scn'); await openScenariosCard(); }
      else if (g === 'fresh') { if (!(await panelConfirm('Effacer le brouillon et recommencer ?', { ok: 'Effacer' }))) return; try { await chrome.storage.local.remove(BLD_DRAFT); } catch (_) { /* rien */ } el.remove(); bldCard = null; await openBuildCard(); }
      else if (g === 'suggest') { b.disabled = true; await suggest(); b.disabled = false; }
      else if (g === 'capture') await capture(S().length - 1);
      else if (g === 'save') { b.disabled = true; const { sc, changed } = await saveModel(); st(changed ? `💾 Enregistré : scénario « ${sc.name} » version ${sc.version}.` : `✔ Aucune modification : scénario « ${sc.name} » version ${sc.version} inchangé.`); b.disabled = false; }
      else if (g === 'runall') { b.disabled = true; const { sc } = await saveModel(); lastSuite = normalizeSuite({ stories: [], testCases: JSON.parse(JSON.stringify(sc.suite.testCases)), request: 'Scénario construit en direct' }); lastSuite.agent = sc.suite.agent; lastSuite.scenarioId = sc.id; lastSuite.scenarioVersion = sc.version; st('▶ Rejeu complet du scénario enregistré…'); b.disabled = false; runCampaign(lastSuite.testCases, {}); }
      else if (a === 'play') await playStep(i);
      else if (a === 'validate') { readDom(); const s = S()[i]; if (!s.action.trim()) { st('⚠ Étape vide.'); return; } if (s.status === 'todo' || s.status === 'fail') { st('⚠ Joue d’abord l’étape (▶) avant de la valider — ou clique sur ⏭ pour la sauter.'); return; } s.status = 'validated'; s.locked = true; if (i === S().length - 1) S().push(bldNewStep()); draw(); const nx = el.querySelector(`[data-bstep="${i + 1}"] textarea`); if (nx) nx.focus(); st(`🔒 Étape ${i + 1} validée.`); }
      else if (a === 'unlock') { S()[i].locked = false; S()[i].status = 'pass'; S().forEach((s, k) => { if (k > i && (s.status === 'pass' || s.status === 'validated')) s.stale = true; }); draw(); st(`🔓 Étape ${i + 1} rouverte : les étapes suivantes sont à rejouer.`); }
      else if (a === 'skip') { readDom(); S()[i].status = 'skipped'; S()[i].reason = 'Sautée : ne sera pas enregistrée dans le scénario'; draw(); }
      else if (a === 'capture') await capture(i);
      else if (a === 'del') { readDom(); S().splice(i, 1); if (!S().length) S().push(bldNewStep()); draw(); }
      else if (a === 'up' || a === 'down') { readDom(); const j = a === 'up' ? i - 1 : i + 1; [S()[i], S()[j]] = [S()[j], S()[i]]; S().forEach((s, k) => { if (k >= Math.min(i, j) && (s.status === 'pass' || s.status === 'validated')) s.stale = true; }); draw(); }
    } catch (e) { st('❌ ' + e.message); el.querySelectorAll('button[disabled]').forEach(x => { if (!x.dataset.bs || x.dataset.bs === 'play') x.disabled = false; }); }
  });
  el.addEventListener('input', () => { readDom(); persist(); });
  q('from').addEventListener('change', (e) => { if (e.target.value) fromScenario(e.target.value); });
  q('scnq').addEventListener('input', () => fillScn());
  q('impfile').addEventListener('change', async (e) => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    try {
      const d = JSON.parse(await f.text()), inc = Array.isArray(d) ? d : (d.scenarios || (d.suite ? [d] : null));
      if (!Array.isArray(inc)) throw new Error('fichier invalide');
      const cur = await getScenarios(), ids = new Set(cur.map(x => x.id));
      const fresh = inc.filter(x => x && x.id && x.suite && !ids.has(x.id)).map(x => ({ ...x, schedule: { ...(x.schedule || {}), enabled: false } }));
      if (!fresh.length) throw new Error('aucun nouveau scénario dans ce fichier (déjà présents ?)');
      await setScenarios(cur.concat(fresh));
      q('scnq').value = ''; await fillScn(); q('from').value = fresh[0].id; await fromScenario(fresh[0].id);
      st(`⬆ ${fresh.length} scénario(s) importé(s) : « ${fresh[0].name} » chargé.`);
    } catch (err) { st('⚠ Import : ' + err.message); }
  });
  q('case').addEventListener('change', (e) => loadCase(+e.target.value));
  try {
    const d = (await chrome.storage.local.get(BLD_DRAFT))[BLD_DRAFT];
    if (d && Array.isArray(d.steps) && d.steps.some(x => (x.action || '').trim())) {
      BLD = { ...BLD, title: d.title || BLD.title, startUrl: d.startUrl || '', scenarioId: d.scenarioId || null, caseIdx: d.caseIdx || 0, vars: d.vars || {}, started: !!d.started, scn: d.scenarioId ? await getScenario(d.scenarioId) : null, gen: d.scenarioId ? null : (d.gen || null), steps: d.steps.map(x => ({ ...bldNewStep(x.action, x.expected), status: x.status || 'todo', reason: x.reason || '', locked: !!x.locked, stale: !!x.stale, orig: x.orig || null, rec: x.rec || null })) };
      if (BLD.scenarioId && !BLD.scn) BLD.scenarioId = null;
      q('title').value = BLD.title; q('url').value = BLD.startUrl; if (BLD.scenarioId) { q('from').value = BLD.scenarioId; showSrc('scn'); }
      if (BLD.gen && BLD.gen.testCases && BLD.gen.testCases.length > 1) { q('case').innerHTML = BLD.gen.testCases.map((t, i) => `<option value="${i}">${esc(t.id)} — ${esc(t.title || '')}</option>`).join(''); q('case').value = String(BLD.caseIdx || 0); q('caserow').hidden = false; }
      el.querySelector('[data-b-go=openscn]').hidden = !BLD.scenarioId;
      st('↩ Brouillon repris (dernière modification ' + new Date(d.at).toLocaleString((self.qaLoc ? self.qaLoc() : 'fr-FR'), { dateStyle: 'short', timeStyle: 'short' }) + ') : rien n’est perdu en fermant le panneau. 🆕 pour recommencer.');
    }
  } catch (_) { /* pas de brouillon */ }
  const cd = q('combo'); cd.addEventListener('toggle', () => { if (cd.open) bldComboInit(q('combobody')); });
  draw();
  return el;
}

const _bldBtn = document.getElementById('modeBuild');
if (_bldBtn) { _bldBtn.onclick = () => openBuildCard(); moduleOn('build').then(on => { if (!on) _bldBtn.style.display = 'none'; }); }


// ======================= ▶ Rejouer mes scénarios : combiner, ordonner, exécuter =======================
const BLD_COMBO = 'buildCombo';

/** Combine des scénarios enregistrés en UNE suite exécutable, dans l'ordre donné (prérequis de scénario inclus une fois, avant le scénario). */
async function combineScenarios(scs, { chain = false, includeDraft = false, name = '' } = {}) {
  const cases = [], stories = new Map(), figmaRefs = {}; let prevLast = null, n = 0;
  for (let k = 0; k < scs.length; k++) {
    const sc = scs[k];
    let pre = sc.prerequisiteId && sc.prerequisiteId !== sc.id ? await getScenario(sc.prerequisiteId) : null;
    if (pre && scs.slice(0, k).some(x => x.id === pre.id)) pre = null; // le prérequis est déjà joué plus haut dans la combinaison
    const all = pre ? withPrerequisite(sc, pre).testCases : (sc.suite.testCases || []);
    const src = all.filter(t => t.automatable !== false && (includeDraft || t.status === 'validated'));
    if (!src.length) continue;
    const map = new Map(src.map(t => [t.id, `S${k + 1}-${t.id}`]));
    src.forEach((t, i) => {
      const c = JSON.parse(JSON.stringify(t)), hashOk = !!(t.replay && t.replay.hash === stepsHash(t));
      c.id = map.get(t.id); c.title = `[${sc.name}] ${t.title || ''}`.trim();
      c.dependsOn = t.dependsOn && map.has(t.dependsOn) ? map.get(t.dependsOn) : null;
      if (i === 0 && chain && prevLast && !c.dependsOn) c.dependsOn = prevLast; // enchaîné : continue sur la page laissée par le scénario précédent
      c.status = 'validated'; c.fromScenario = { id: sc.id, name: sc.name, version: sc.version };
      if (c.replay) c.replay = hashOk ? { ...c.replay, hash: stepsHash(c) } : null;
      cases.push(c); n++;
    });
    prevLast = map.get(src[src.length - 1].id);
    (sc.suite.stories || []).forEach(x => { if (x.key) stories.set(x.key, x); }); Object.assign(figmaRefs, sc.suite.figmaRefs || {});
  }
  if (!cases.length) return null;
  const suite = normalizeSuite({ stories: [...stories.values()], testCases: cases, request: 'Combinaison de scénarios : ' + scs.map(x => x.name).join(' → ') });
  const ag = await getActiveAgent(); suite.agent = { id: ag.id, name: ag.name, icon: ag.icon, kind: ag.kind };
  suite.figmaRefs = figmaRefs; suite.combo = { name: name || 'Combinaison', scenarios: scs.map(x => ({ id: x.id, name: x.name, version: x.version })), chain };
  return suite;
}

async function bldComboInit(box) {
  const [all, agents, saved] = await Promise.all([getScenarios(), getAgentsConfig().then(c => c.agents).catch(() => []), chrome.storage.local.get(BLD_COMBO).then(r => r[BLD_COMBO] || {}).catch(() => ({}))]);
  const n8 = await (typeof getN8nConfig === 'function' ? getN8nConfig() : Promise.resolve({})).catch(() => ({}));
  const byId = new Map(all.map(x => [x.id, x]));
  let order = (saved.order || []).filter(id => byId.has(id));
  all.forEach(x => { if (!order.includes(x.id)) order.push(x.id); }); // nouveaux scénarios ajoutés en fin de liste (ordre de création)
  const sel = new Set((saved.checked || []).filter(id => byId.has(id)));
  const opt = { mode: saved.mode || 'combined', chain: !!saved.chain, draft: !!saved.draft, name: saved.name || '' };
  const keep = () => { try { chrome.storage.local.set({ [BLD_COMBO]: { order, checked: [...sel], ...opt } }); } catch (_) { /* préférence non conservée */ } };
  if (!all.length) { box.innerHTML = '<div class="meta">Aucun scénario enregistré : construis-en un ci-dessus puis 💾.</div>'; return; }
  const info = (sc) => scenarioInfo(sc, agents);
  const render = () => {
    const f = (box.querySelector('[data-c=q]') || {}).value || '';
    const chosen = order.filter(id => sel.has(id)).map(id => byId.get(id));
    const cnt = (sc) => opt.draft ? (sc.suite.testCases || []).filter(t => t.automatable !== false).length : info(sc).ready;
    const nCases = chosen.reduce((a, sc, i) => { const pre = sc.prerequisiteId && byId.get(sc.prerequisiteId); return a + cnt(sc) + (pre && pre.id !== sc.id && !chosen.slice(0, i).some(x => x.id === pre.id) ? cnt(pre) : 0); }, 0);
    box.innerHTML = `<div class="meta">Coche les scénarios, ordonne-les avec ▲▼ : ils s’exécutent dans cet ordre.</div>
      <input data-c="q" placeholder="Filtrer…" value="${esc(f)}" style="width:100%;margin:4px 0">
      <div data-c="rows">${order.map((id, i) => { const sc = byId.get(id), inf = info(sc), ok = opt.draft ? (sc.suite.testCases || []).length : inf.ready; const pos = sel.has(id) ? order.filter(x => sel.has(x)).indexOf(id) + 1 : 0;
        return `<div data-row="${esc(id)}" style="display:${!f || sc.name.toLowerCase().includes(f.toLowerCase()) ? 'flex' : 'none'};gap:6px;align-items:flex-start;border:1px solid var(--bd);border-radius:8px;padding:4px 6px;margin:3px 0">
          <input type="checkbox" data-c="chk" ${sel.has(id) ? 'checked' : ''} ${ok ? '' : 'disabled'} style="margin-top:3px;width:auto">
          <span style="flex:1"><b>${pos ? pos + '. ' : ''}${esc(sc.name)}</b> <span class="meta">v${sc.version || 1}</span>${inf.isE2E ? ' <span class="st dr">E2E</span>' : ''}
            <span class="meta" style="display:block">${ok ? ok + ' cas' + (opt.draft ? '' : ' prêts') : '⚠ aucun cas prêt (valide-les dans ✏ Modifier)'}${sc.prerequisiteId && byId.get(sc.prerequisiteId) ? ' · prérequis « ' + esc(byId.get(sc.prerequisiteId).name) + ' »' : ''}${sc.lastRun ? ` · dernier : <span class="st ${sc.lastRun.verdict === 'PASS' ? 'ok' : 'ko'}">${esc(sc.lastRun.verdict)}</span>` : ''}</span></span>
          <button data-c="up" title="Exécuter plus tôt" ${i === 0 ? 'disabled' : ''}>▲</button><button data-c="down" title="Exécuter plus tard" ${i === order.length - 1 ? 'disabled' : ''}>▼</button></div>`; }).join('')}</div>
      <div class="acts"><button data-c="all">☑ Tout (prêts)</button><button data-c="none">☐ Aucun</button></div>
      <div class="meta" data-c="sum">${chosen.length ? `<b>${chosen.length}</b> scénario(s) · <b>${nCases}</b> cas · ${chosen.map((x, i) => (i + 1) + ') ' + esc(x.name)).join(' → ')}` : 'Aucun scénario sélectionné.'}</div>
      <div class="sh">Mode d’exécution</div>
      <label style="display:flex;gap:6px;align-items:flex-start;font-weight:400"><input type="radio" name="cmode" value="combined" ${opt.mode === 'combined' ? 'checked' : ''} style="width:auto;margin-top:3px"><span><b>Une seule exécution combinée</b> : un seul rapport, mêmes options que d’habitude (pause, passer, arrêt puis reprise, paiement, vider le panier, vitesse, exports)</span></label>
      <label style="display:flex;gap:6px;align-items:flex-start;font-weight:400;margin-left:22px"><input type="checkbox" data-c="chain" ${opt.chain ? 'checked' : ''} ${opt.mode === 'combined' ? '' : 'disabled'} style="width:auto;margin-top:3px"><span>Enchaîner : chaque scénario continue sur la page laissée par le précédent (s’il échoue, les suivants sont bloqués) — sinon chacun repart d’une page neuve</span></label>
      <label style="display:flex;gap:6px;align-items:flex-start;font-weight:400"><input type="radio" name="cmode" value="each" ${opt.mode === 'each' ? 'checked' : ''} style="width:auto;margin-top:3px"><span><b>Scénario après scénario</b> : un rapport par scénario, puis un bilan avec export CSV</span></label>
      <label style="display:flex;gap:6px;align-items:flex-start;font-weight:400"><input type="radio" name="cmode" value="bg" ${opt.mode === 'bg' ? 'checked' : ''} style="width:auto;margin-top:3px"><span><b>En fond</b> : fenêtres dédiées l’un après l’autre, rapports téléchargés automatiquement</span></label>
      ${n8.baseUrl ? `<label style="display:flex;gap:6px;align-items:flex-start;font-weight:400"><input type="radio" name="cmode" value="headless" ${opt.mode === 'headless' ? 'checked' : ''} style="width:auto;margin-top:3px"><span><b>Sans Chrome</b> via n8n (Playwright)</span></label>` : ''}
      <label style="display:flex;gap:6px;align-items:center;font-weight:400"><input type="checkbox" data-c="draft" ${opt.draft ? 'checked' : ''} style="width:auto"> Inclure aussi les cas non validés</label>
      <label>Nom de la combinaison (pour l’enregistrer)<input data-c="name" value="${esc(opt.name)}" placeholder="Ex. : Recette quotidienne tunnel"></label>
      <div class="acts"><button class="primary" data-c="go" ${chosen.length ? '' : 'disabled'}>▶ Lancer${chosen.length ? ' (' + chosen.length + ')' : ''}</button><button data-c="save" ${chosen.length ? '' : 'disabled'} title="Enregistre la combinaison comme un nouveau scénario (ordre conservé)">💾 Enregistrer la combinaison comme scénario</button></div>
      <div class="meta" data-c="st"></div>`;
  };
  const st = (t) => { const e = box.querySelector('[data-c=st]'); if (e) e.textContent = t; };
  const chosenScn = () => order.filter(id => sel.has(id)).map(id => byId.get(id));
  box.addEventListener('input', (e) => { if (e.target.matches('[data-c=q]')) { const f = e.target.value.toLowerCase(); box.querySelectorAll('[data-row]').forEach(r => { r.style.display = !f || byId.get(r.dataset.row).name.toLowerCase().includes(f) ? 'flex' : 'none'; }); } if (e.target.matches('[data-c=name]')) { opt.name = e.target.value; keep(); } });
  box.addEventListener('change', (e) => {
    const t = e.target, row = t.closest('[data-row]');
    if (t.matches('[data-c=chk]')) { if (t.checked) sel.add(row.dataset.row); else sel.delete(row.dataset.row); }
    else if (t.name === 'cmode') opt.mode = t.value;
    else if (t.matches('[data-c=chain]')) opt.chain = t.checked;
    else if (t.matches('[data-c=draft]')) { opt.draft = t.checked; if (!opt.draft) order.forEach(id => { if (sel.has(id) && !info(byId.get(id)).ready) sel.delete(id); }); }
    else return;
    keep(); const q = (box.querySelector('[data-c=q]') || {}).value; render(); const qi = box.querySelector('[data-c=q]'); if (qi) qi.value = q || '';
    if (q) qi.dispatchEvent(new Event('input'));
  });
  box.addEventListener('click', async (e) => {
    const b = e.target.closest('button[data-c]'); if (!b) return; const row = b.closest('[data-row]'), k = b.dataset.c;
    if (k === 'up' || k === 'down') { const i = order.indexOf(row.dataset.row), j = k === 'up' ? i - 1 : i + 1; [order[i], order[j]] = [order[j], order[i]]; keep(); render(); return; }
    if (k === 'all') { order.forEach(id => { if (opt.draft || info(byId.get(id)).ready) sel.add(id); }); keep(); render(); return; }
    if (k === 'none') { sel.clear(); keep(); render(); return; }
    const scs = chosenScn(); if (!scs.length) return;
    try {
      if (k === 'save') {
        const suite = await combineScenarios(scs, { chain: opt.chain, includeDraft: opt.draft, name: opt.name }); if (!suite) throw new Error('aucun cas prêt dans la sélection');
        const nm = opt.name.trim() || 'Combinaison ' + new Date().toLocaleString((self.qaLoc ? self.qaLoc() : 'fr-FR'), { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).replace(',', '');
        const sc = await saveScenario({ name: nm, suite, agentId: suite.agent && suite.agent.id }); st(`💾 Combinaison enregistrée : scénario « ${sc.name} » (${suite.testCases.length} cas). Retrouve-la dans 🗂 Scénarios.`); add('sys', `💾 Combinaison « ${sc.name} » enregistrée dans 🗂 Scénarios.`); return;
      }
      if (k === 'go') {
        if (run) { st('⚠ Une exécution est déjà en cours.'); return; }
        keep();
        if (opt.mode !== 'combined') { st(`▶ Lancement de ${scs.length} scénario(s)…`); runReplaySelection(scs, opt.mode === 'each' ? 'here' : opt.mode); return; }
        const suite = await combineScenarios(scs, { chain: opt.chain, includeDraft: opt.draft, name: opt.name }); if (!suite) throw new Error('aucun cas prêt dans la sélection');
        lastSuite = suite; st(`▶ Exécution combinée : ${scs.length} scénario(s), ${suite.testCases.length} cas.`);
        add('sys', `▶ Combinaison de ${scs.length} scénario(s) dans l’ordre : ${scs.map((x, i) => (i + 1) + ') ' + x.name).join(' → ')}${opt.chain ? ' (enchaînés sur la même page)' : ''}`);
        const title = opt.name.trim() || 'Combinaison : ' + scs.map(x => x.name).join(' → ').slice(0, 80);
        const c = await runCampaign(suite.testCases, { title, trigger: 'combinaison' });
        if (c) for (const sc of scs) { // historique et dernier résultat de chaque scénario composant
          try {
            const ids = new Set(suite.testCases.filter(t => t.fromScenario && t.fromScenario.id === sc.id).map(t => t.id));
            if (!ids.size) continue;
            const part = { ...c, title: sc.name, runs: c.runs.filter(r => ids.has(r.caseId)), notRun: c.notRun.filter(x => ids.has(x)), blocked: (c.blocked || []).filter(x => ids.has(x.id)) };
            await recordHistory(sc, part, 'combinaison');
          } catch (_) { /* historique facultatif */ }
        }
      }
    } catch (err) { st('❌ ' + err.message); }
  });
  render();
}
