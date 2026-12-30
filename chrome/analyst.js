// 🔬 Agent Analyste QA — module du panneau.
// Il prend le relais d'une personne QA : à partir d'un constat, d'un défaut QA-ALM, d'un ticket Jira (lecture seule) ou d'une REPRODUCTION HUMAINE
// observée en direct, il analyse tout le bug (action → appel service → erreur → message vu), explique la cause (langage QA) et la localise.
// Observation passive (analyst-probe.js) ; moteur sans IA (analyst-engine.js) ; l'IA n'est qu'un avis facultatif, envoyé seulement après accord.
// Rien n'est créé (défaut QA-ALM) sans validation de la personne ; Jira reste en lecture seule ; aucune valeur saisie n'est conservée.

const ANA = { findings: new Map(), T: null, S: null, poll: 0, shotAt: 0, root: null, lastShots: {} };
const anaScrub = (s) => String(s == null ? '' : s).replace(/eyJ[\w-]{8,}\.[\w-]{8,}\.[\w-]{4,}/g, '<jwt>').replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, (m) => (/yopmail/i.test(m) ? m : '<e-mail>')).replace(/\b[A-Za-z0-9_-]{32,}\b/g, '<jeton>');
const anaWait = (ms) => new Promise((r) => setTimeout(r, ms));
const ANA_KEY = 'anaHistory';

/** Capture de l'onglet visible (2 par seconde au plus, imposé par Chrome). */
async function anaShot(windowId) {
  const gap = Date.now() - ANA.shotAt; if (gap < 700) await anaWait(700 - gap);
  ANA.shotAt = Date.now();
  try { return await chrome.tabs.captureVisibleTab(windowId, { format: 'jpeg', quality: 55 }); } catch (_) { return null; }
}
const anaRun = async (tabId, func, args) => { const [r] = await chrome.scripting.executeScript({ target: { tabId }, world: 'MAIN', func, args: args || [] }); return r && r.result; };

// ---------------------------------------------------------------- constats de l'Exploratoire (pour « 🔬 Analyser »)
function anaRegister(rows, ctx) {
  (rows || []).forEach((r) => {
    if (!r || r.statut === 'ok' || !r.id) return;
    const pg = (r.pages && r.pages[0]) || {}; const L = r.loc && r.loc.items && r.loc.items[0];
    ANA.findings.set(String(r.id), { id: String(r.id), label: r.label || r.id, constat: r.constat || '', reco: r.reco || '', grav: r.grav || '', url: pg.url || r.pageUrl || (ctx && ctx.url) || '', sel: (L && L.sel) || '', locTxt: L ? `${r.loc.n} élément(s), ex. ${L.sel || ''}${L.txt ? ' « ' + L.txt + ' »' : ''}` : (r.replay ? 'élément cliqué : ' + (r.replay.text || '') : ''), path: r.path || '', from: 'Exploratoire', at: Date.now() });
  });
  while (ANA.findings.size > 80) ANA.findings.delete(ANA.findings.keys().next().value);
}
document.addEventListener('qa-constat-removed', (e) => { try { ANA.findings.delete(String(e.detail.id)); } catch (_) { /* facultatif */ } });
function anaDecorate(card) {
  const add1 = () => card.querySelectorAll('[data-bh]').forEach((b) => {
    if (b.nextElementSibling && b.nextElementSibling.dataset && b.nextElementSibling.dataset.anFind) return;
    const x = document.createElement('button'); x.type = 'button'; x.dataset.anFind = b.dataset.bh; x.textContent = '🔬 Analyser'; x.title = 'L’agent Analyste cherche la cause de ce constat (appels service, erreurs, état de l’élément) et l’explique en langage simple';
    b.after(x);
  });
  add1(); new MutationObserver(add1).observe(card, { childList: true, subtree: true });
  card.addEventListener('click', (e) => { const b = e.target.closest('[data-an-find]'); if (b) openAnalystCard({ finding: b.dataset.anFind }); });
}
if (typeof exploResultCard === 'function') {
  const _anaO = exploResultCard;
  exploResultCard = function (title, rows, cfg, ctx) { const el = _anaO.apply(this, arguments); try { anaRegister(rows, ctx); if (el && el.querySelector) anaDecorate(el); } catch (_) { /* facultatif */ } return el; };
}

// ---------------------------------------------------------------- observation
async function anaPullOnce(S, T) {
  try {
    let v = await anaRun(T.tabId, anaProbePull, [T.cursor]);
    if (!v || !v.ok) { const i = await anaRun(T.tabId, anaProbeInstall); T.inst = i && i.inst; T.cursor = 0; S.events.push({ k: 'nav', type: 'chargement', to: '(nouvelle page)', ts: Date.now(), i: -1 }); T.lost = (T.lost || 0) + 1; return; }
    if (T.inst && v.inst !== T.inst) { T.inst = v.inst; T.cursor = 0; v = await anaRun(T.tabId, anaProbePull, [0]); if (!v || !v.ok) return; }
    T.inst = v.inst; v.ev.forEach((e) => S.events.push(e)); T.cursor = v.n; S.urlNow = v.url; T.err = '';
    if (S.events.length > 3000) S.events.splice(0, S.events.length - 3000);
  } catch (e) { T.err = e.message; }
}
async function anaWaitComplete(tabId, ms) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) { const t = await chrome.tabs.get(tabId).catch(() => null); if (t && t.status === 'complete') return true; await anaWait(250); }
  return false;
}

// ---------------------------------------------------------------- carte principale
async function openAnalystCard(opts = {}) {
  if (ANA.root && ANA.root.isConnected) { ANA.root.scrollIntoView({ block: 'start' }); if (opts.finding && ANA.root.__pick) ANA.root.__pick('constat', opts.finding); return ANA.root; }
  const tab = await getTab().catch(() => null);
  const okTab = !!(tab && /^https?:/.test(tab.url || ''));
  const card = add('plan card-in', `<h3>🔬 Analyste QA <span class="meta">(agent d’analyse de bug)</span></h3>
    <div class="meta">Il analyse un bug de bout en bout : <b>ce que tu fais → l’appel au service → l’erreur → ce que voit la personne</b>, puis explique la cause (langage QA) et la localise. Observation <b>passive</b> : il ne clique pas à ta place, ne modifie ni requêtes ni réponses, et ne garde ni valeurs saisies, ni mots de passe, ni en-têtes. Rien n’est créé (défaut, ticket) sans ta validation ; Jira reste en lecture seule.</div>
    <fieldset><legend><b>① 📄 Page analysée</b></legend>
      <div data-an="page">${okTab ? `<b>${esc(String(tab.title || '').slice(0, 90))}</b><div class="meta" style="word-break:break-all">${esc(tab.url)}</div>` : '<div class="meta qa-blink">⚠ L’onglet actif n’est pas une page web : ouvre la page du bug.</div>'}</div>
      <div class="acts"><button type="button" data-an="refresh" title="Relit l’onglet actif">↻ Relire l’onglet actif</button></div></fieldset>
    <fieldset><legend><b>② 📥 Source du bug</b></legend>
      <div style="display:flex;flex-direction:column;gap:3px">
        <label style="font-weight:400"><input type="radio" name="ansrc${Date.now()}" data-ansrc="repro" style="width:auto"> 🧑 <b>Reproduction humaine</b> sur la page : je reproduis, l’agent observe</label>
        <label style="font-weight:400"><input type="radio" name="ansrc${Date.now()}" data-ansrc="constat" style="width:auto"> 📋 <b>Un constat</b> (Exploratoire…)</label>
        <label style="font-weight:400"><input type="radio" name="ansrc${Date.now()}" data-ansrc="defect" style="width:auto"> 🐞 <b>Un défaut</b> de QA-ALM</label>
        <label style="font-weight:400"><input type="radio" name="ansrc${Date.now()}" data-ansrc="jira" style="width:auto"> 🎫 <b>Un ticket Jira</b> (lecture seule)</label>
        <label style="font-weight:400"><input type="radio" name="ansrc${Date.now()}" data-ansrc="texte" style="width:auto"> ✍ <b>Ma description</b> seulement</label></div>
      <div data-anpane="constat" hidden><label>Constat à analyser<select data-an="finding"></select></label><div class="meta" data-an="findhint"></div></div>
      <div data-anpane="defect" hidden><label>Défaut à analyser<select data-an="defsel"></select></label></div>
      <div data-anpane="jira" hidden><div style="display:flex;gap:6px"><input data-an="jkey" placeholder="QA-42" style="flex:1" aria-label="Clé du ticket Jira"><button type="button" data-an="jread">🎫 Lire le ticket</button></div><div class="meta" data-an="jmsg"></div></div>
      <label>Ce que tu vois <span class="meta">(le bug, en une ou deux phrases — facultatif pour une reproduction)</span><textarea data-an="desc" rows="2" style="width:100%"></textarea></label>
      <label>Comportement attendu <span class="meta">(facultatif)</span><textarea data-an="expected" rows="2" style="width:100%"></textarea></label>
      <label>Élément concerné <span class="meta">(sélecteur CSS, facultatif)</span></label>
      <div style="display:flex;gap:6px"><input data-an="sel" placeholder="#add-to-cart, .cart-summary" style="flex:1"><button type="button" data-an="pick" title="Clique ensuite sur l’élément dans la page">🎯 Choisir sur la page</button></div></fieldset>
    <fieldset><legend><b>③ 👁 Réglages d’observation</b> <span class="meta">(coche ce que tu veux)</span></legend>
      <div style="display:flex;flex-direction:column;gap:3px">
        <div class="meta" style="margin:2px 0">📸 <b>Copie d’écran du bug constaté</b> : toujours prise comme preuve (à la première erreur ou au 🚩, puis avant / après).</div>
        <input type="checkbox" data-an="oVideo" hidden data-eb-skip>
        <label style="font-weight:400"><input type="checkbox" data-an="oReload" style="width:auto"> 🔄 <b>Recharger la page</b> pour observer son chargement <span class="meta">(les saisies non validées sont perdues)</span></label></div>
    </fieldset>
    <fieldset data-an="execblk"><legend><b>④ ▶ Exécution — ce qui sera lancé</b> <span class="meta">(récapitulatif indépendant des autres blocs)</span></legend>
      <div data-an="execzone"></div>
      <div class="acts" style="margin-top:6px"><button class="primary" type="button" data-an="start">⏺ Observer ma reproduction</button><button type="button" data-an="vidtoggle" aria-pressed="false" title="Enregistrer la vidéo de ma reproduction (pour le rapport / le bug) : désactivée" style="font-size:16px;padding:4px 9px">🎥</button><button type="button" data-an="onpage" title="Affiche un petit bandeau sur la page testée : ▶ Démarrer, 🚩, ⏹ sans revenir au panneau">📍 Démarrer depuis la page</button><button type="button" data-an="now">🔬 Analyser la page maintenant</button></div>
      <div class="qa-gate" data-an="gate" role="status" aria-live="polite" style="margin:6px 0"></div>
      <div data-an="live" hidden style="border:2px solid #dc2626;border-radius:10px;padding:8px 10px;margin:6px 0">
        <div><b style="color:#dc2626">🔴 Observation en cours</b> <span class="meta" data-an="timer"></span></div>
        <div class="meta">Reproduis le bug sur la page. Clique <b>🚩</b> à l’instant où il apparaît, puis <b>⏹</b>.</div>
        <div style="display:flex;gap:8px;align-items:center"><span data-an="rec" hidden class="qa-blink" style="color:#dc2626;font-weight:700">🔴 REC</span><video data-an="vid" hidden muted autoplay playsinline style="max-width:150px;max-height:90px;border:1px solid #888;border-radius:6px"></video></div>
        <div data-an="counters" style="margin:4px 0"></div><div class="meta" data-an="lastev"></div>
        <div class="acts"><button type="button" data-an="mark">🚩 Le bug apparaît ici</button><button class="primary" type="button" data-an="stop">⏹ Terminer et analyser</button><button type="button" data-an="abort">✖ Abandonner</button></div></div>
      <div class="meta" data-an="st"></div></fieldset>
    <fieldset><legend><b>⑤ 📡 Détecter les API de la page</b> <span class="meta">(outil indépendant)</span></legend>
      <div class="meta">Comme dans le Mock réseau : observe les appels fetch / XHR de l’onglet testé (lecture seule, rien n’est simulé), regroupe les API et relève les incohérences : statuts instables, erreur annoncée dans un corps 200, réponse HTML, forme de réponse variable, liste vide, appels répétés, versions mélangées.</div>
      <label style="font-weight:400"><input type="checkbox" data-an="apiReload" style="width:auto"> 🔄 Recharger la page pour détecter aussi les appels du chargement</label>
      <div class="acts"><button type="button" data-an="apidet">🔍 Détecter les API de la page</button><button type="button" class="primary" data-an="apistop" hidden>⏹ Terminer la détection</button><button type="button" data-an="apicopy">📋 Copier les incohérences</button><button type="button" data-an="apiclear" title="Vider">🧹</button></div>
      <div style="display:flex;gap:6px"><select data-an="apidom" aria-label="Filtrer par domaine" style="min-width:140px"><option value="">Tous les domaines</option><option value="own">Domaine testé</option><option value="third">Tiers uniquement</option></select><input data-an="apifilter" placeholder="Filtrer (méthode, chemin…)" aria-label="Filtrer les API détectées" style="flex:1"></div>
      <div data-an="apiout"><div class="meta">Aucune détection lancée.</div></div><div class="meta" data-an="apimsg"></div></fieldset>
    <fieldset><legend><b>⑥ 🗂 Analyses précédentes</b></legend><div data-an="hist" class="meta">…</div></fieldset>`, true);
  card.dataset.anRoot = '1'; ANA.root = card;
  if (typeof execBlockMount === 'function') execBlockMount(card, { into: card.querySelector('[data-an=execzone]'), extra: async () => {
    const v = card.querySelector('[data-an=vidtoggle]'); const on = v && v.getAttribute('aria-pressed') === 'true';
    const src = card.querySelector('[data-ansrc]:checked');
    return [['Observation', ['📸 Copies d’écran de preuve : toujours (avant / au bug / après)', on ? '🎥 Vidéo de la reproduction : activée' : '🎥 Vidéo de la reproduction : désactivée']], ...(src ? [] : [['Source du bug', ['⚠ aucune source choisie']]])];
  } });
  const q = (k) => card.querySelector(`[data-an=${k}]`);
  let tgt = okTab ? tab : null;
  let src = '', picked = null;

  // --- sources
  const loadFindings = () => {
    const sel = q('finding'); const list = [...ANA.findings.values()].reverse();
    sel.innerHTML = `<option value="">— choisir —</option>` + list.map((f) => `<option value="${esc(f.id)}">${esc((f.from + ' · ' + f.label + ' — ' + f.constat).slice(0, 110))}</option>`).join('');
    q('findhint').textContent = list.length ? `${list.length} constat(s) en mémoire (lancés depuis le panneau). Dans l’Exploratoire, le bouton « 🔬 Analyser » d’une ligne vient ici.` : 'Aucun constat en mémoire : lance l’Exploratoire (ses lignes auront un bouton « 🔬 Analyser »), ou choisis un défaut QA-ALM.';
  };
  const loadDefects = async () => {
    const { almProject } = await chrome.storage.local.get('almProject'); const d = (almProject && almProject.defects) || [];
    card.__defs = d; q('defsel').innerHTML = `<option value="">— choisir —</option>` + d.slice().reverse().map((x) => `<option value="${esc(x.id)}">${esc((x.id + ' — ' + (x.title || '')).slice(0, 110))}</option>`).join('');
  };
  const setSrc = (k) => {
    src = k; card.querySelectorAll('[data-ansrc]').forEach((r) => { r.checked = r.dataset.ansrc === k; });
    card.querySelectorAll('[data-anpane]').forEach((p) => { p.hidden = p.dataset.anpane !== k; });
    if (k === 'constat') loadFindings(); if (k === 'defect') loadDefects(); gate();
  };
  card.__pick = (k, id) => { setSrc(k); if (k === 'constat') { q('finding').value = id; q('finding').dispatchEvent(new Event('change', { bubbles: true })); } };
  card.querySelectorAll('[data-ansrc]').forEach((r) => r.addEventListener('change', () => setSrc(r.dataset.ansrc)));
  const fillFrom = (o) => { if (o.desc && !q('desc').value) q('desc').value = o.desc; if (o.expected && !q('expected').value) q('expected').value = o.expected; if (o.sel && !q('sel').value) q('sel').value = o.sel; picked = o; gate(); };
  q('finding').addEventListener('change', () => { const f = ANA.findings.get(q('finding').value); picked = null; if (f) fillFrom({ label: f.label, desc: `${f.label} — ${f.constat}`, expected: f.reco, sel: f.sel, url: f.url, loc: f.locTxt, path: f.path, kind: 'constat' }); else gate(); });
  q('defsel').addEventListener('change', () => { const d = (card.__defs || []).find((x) => x.id === q('defsel').value); picked = null; if (d) fillFrom({ label: d.id + ' ' + (d.title || ''), desc: `${d.title || ''}${d.desc ? ' — ' + String(d.desc).slice(0, 300) : ''}`, expected: d.attendu || '', url: d.url || '', kind: 'defect', path: d.steps || d.etapes || '' }); else gate(); });
  q('jread').onclick = async () => {
    const key = q('jkey').value.trim().toUpperCase(); if (!/^[A-Z][A-Z0-9]+-\d+$/.test(key)) { q('jmsg').textContent = '⚠ Saisis une clé du type QA-42.'; return; }
    q('jmsg').textContent = '⏳ Lecture du ticket (lecture seule)…';
    try { if (typeof a11yTicketText !== 'function') throw new Error('lecture Jira indisponible'); const tx = await a11yTicketText(key); if (!tx) throw new Error('ticket vide ou illisible'); q('jmsg').textContent = `✔ ${key} lu (${tx.length} caractères).`; fillFrom({ label: key, desc: anaScrub(tx).replace(/\s+/g, ' ').slice(0, 500), kind: 'jira' }); }
    catch (e) { q('jmsg').textContent = '❌ ' + e.message; }
  };
  q('refresh').onclick = async () => { const t = await getTab().catch(() => null); tgt = t && /^https?:/.test(t.url || '') ? t : null; q('page').innerHTML = tgt ? `<b>${esc(String(tgt.title || '').slice(0, 90))}</b><div class="meta" style="word-break:break-all">${esc(tgt.url)}</div>` : '<div class="meta qa-blink">⚠ L’onglet actif n’est pas une page web : ouvre la page du bug.</div>'; gate(); };
  q('pick').onclick = async () => { if (!tgt) { q('st').textContent = '⚠ Ouvre d’abord la page.'; return; } if (typeof a11yPickBlock !== 'function') { q('st').textContent = 'Sélecteur indisponible : saisis le sélecteur CSS.'; return; } q('st').textContent = '🎯 Clique sur l’élément dans la page (Échap = annuler)…'; try { const s = await a11yPickBlock(tgt.id); if (s) q('sel').value = s; q('st').textContent = s ? '✔ Élément choisi.' : 'Choix annulé.'; } catch (e) { q('st').textContent = '❌ ' + e.message; } };

  // --- porte de lancement (bouton grisé + message qui clignote en gras)
  const why = () => {
    if (!tgt) return 'Ouvre la page du bug dans l’onglet actif (adresse http ou https), puis « ↻ Relire l’onglet actif ».';
    if (!src) return 'Choisis d’abord la source du bug dans le bloc ② (reproduction humaine, constat, défaut, ticket ou description).';
    if (src === 'constat' && !q('finding').value) return 'Choisis le constat à analyser dans la liste du bloc ②.';
    if (src === 'defect' && !q('defsel').value) return 'Choisis le défaut QA-ALM à analyser dans la liste du bloc ②.';
    if (src === 'jira' && !picked) return 'Saisis la clé du ticket puis clique « 🎫 Lire le ticket ».';
    if (src === 'texte' && !q('desc').value.trim()) return 'Décris le bug dans « Ce que tu vois » (une ou deux phrases).';
    if (ANA.T && ANA.T.running) return 'Une observation est déjà en cours : termine-la ou abandonne-la.';
    if (ANA.api && ANA.api.T.running) return 'Termine d’abord la détection des API (bloc ④).';
    return '';
  };
  const gate = () => {
    const g = why(); const m = q('gate'); m.className = 'qa-gate' + (g ? ' qa-blink' : ' qa-ready'); m.textContent = g ? '⚠ ' + g : '✅ Prêt : observe ta reproduction, ou analyse la page maintenant.';
    q('start').disabled = !!g; q('now').disabled = !!g; q('start').classList.toggle('qa-off', !!g); q('now').classList.toggle('qa-off', !!g);
  };
  card.addEventListener('input', gate); card.addEventListener('change', gate); setSrc(''); gate();
  const gt = setInterval(() => { if (!card.isConnected) { clearInterval(gt); return; } gate(); }, 2000);

  // --- historique
  const drawHist = async () => {
    const { [ANA_KEY]: h = [] } = await chrome.storage.local.get(ANA_KEY);
    q('hist').innerHTML = h.length ? h.map((x, i) => `<div style="display:flex;gap:6px;align-items:center;margin:2px 0"><span style="flex:1"><b>${esc(x.D.titre.slice(0, 80))}</b> <span class="meta">${esc(new Date(x.at).toLocaleString('fr-FR'))} · ${esc(x.D.level)} · ${esc(x.url || '')}</span>${x.conforme ? ' <b style="color:#15803d">✅ conforme, pas de bug</b>' : ''}</span><button type="button" data-anh="${i}">Rouvrir</button><button type="button" data-anhd="${i}" title="Supprimer cette analyse de l’historique">🗑</button></div>`).join('') : 'Aucune analyse enregistrée.';
  };
  q('hist').addEventListener('click', async (e) => { const d = e.target.closest('[data-anhd]'); if (d) { const { [ANA_KEY]: h = [] } = await chrome.storage.local.get(ANA_KEY); const x = h[+d.dataset.anhd]; if (x && await panelConfirm('Supprimer cette analyse de l’historique ?', { ok: 'Supprimer', cancel: 'Annuler' })) { h.splice(+d.dataset.anhd, 1); await chrome.storage.local.set({ [ANA_KEY]: h }); drawHist(); } return; } const b = e.target.closest('[data-anh]'); if (!b) return; const { [ANA_KEY]: h = [] } = await chrome.storage.local.get(ANA_KEY); const x = h[+b.dataset.anh]; if (x) anaRenderResult(x.S, x.D, {}); });
  drawHist(); card.__drawHist = drawHist;

  // --- lancement
  const buildSource = () => {
    const base = picked || {}; const f = src === 'constat' ? ANA.findings.get(q('finding').value) : null;
    return { type: src, label: { repro: 'Reproduction humaine', constat: 'Constat : ' + (f ? f.label : ''), defect: 'Défaut ' + (base.label || ''), jira: 'Ticket ' + (base.label || ''), texte: 'Description' }[src] || src, desc: anaScrub(q('desc').value.trim()), loc: base.loc || '', path: base.path || '' };
  };
  const begin = async (mode) => {
    const g = why(); if (g) { gate(); return; }
    const opt = { video: q('oVideo').checked && mode === 'repro', shots: true, scan: true, reload: q('oReload').checked, sel: q('sel').value.trim() };
    let t = tgt;
    // la page du constat / défaut n'est pas celle de l'onglet : proposer de l'ouvrir
    const want = picked && picked.url; if (want && t && want.split('?')[0].replace(/#.*/, '') !== String(t.url).split('?')[0].replace(/#.*/, '') && typeof a11yOpenSitePage === 'function') {
      if (await panelConfirm(`La page du ${src === 'constat' ? 'constat' : 'défaut'} est :\n${want}\n\nL’onglet actif est :\n${t.url}\n\nOuvrir la page du bug (repérée dans un onglet déjà ouvert, sinon dans un nouvel onglet) ?`, { ok: 'Ouvrir la page du bug', cancel: 'Garder l’onglet actif' })) { try { const r = await a11yOpenSitePage(want); if (r && r.tab) { t = r.tab; tgt = t; q('page').innerHTML = `<b>${esc(String(t.title || '').slice(0, 90))}</b><div class="meta">${esc(t.url)}</div>`; } } catch (e) { q('st').textContent = '⚠ ' + e.message; } }
    }
    if (opt.reload && !(await panelConfirm('La page va être rechargée pour observer son chargement.\nLes saisies non validées dans cette page seront perdues.', { ok: 'Recharger', cancel: 'Annuler' }))) { q('st').textContent = 'Lancement annulé.'; return; }
    const S = { events: [], marks: [], startedAt: Date.now(), url0: t.url, source: buildSource(), expected: anaScrub(q('expected').value.trim()), opt, sel: opt.sel };
    const T = { tabId: t.id, windowId: t.windowId, cursor: 0, inst: '', running: true, opt, mode };
    ANA.S = S; ANA.T = T; ANA.lastShots = {}; q('start').disabled = true; q('now').disabled = true;
    ANA.video = null; q('vid').hidden = true;
    try { await chrome.tabs.update(t.id, { active: true }); await chrome.windows.update(t.windowId, { focused: true }); await anaWait(150); } catch (_) { /* meilleur effort */ }
    if (opt.video) { try { await anaVideoStart(t.id, q); S.videoStartedAt = Date.now(); } catch (e) { q('st').textContent = '🎥 Vidéo non enregistrée (' + e.message + ') : l’observation continue sans vidéo.'; } }
    try {
      if (opt.shots) ANA.lastShots.before = await anaShot(t.windowId);
      if (opt.reload) { q('st').textContent = '🔄 Rechargement de la page…'; await chrome.tabs.reload(t.id); await anaWait(300); }
      const inst = await anaRun(t.id, anaProbeInstall).catch((e) => { throw new Error('Observation impossible sur cette page (' + e.message + ')'); });
      T.inst = inst && inst.inst; if (opt.reload) { await anaWaitComplete(t.id, 15000); await anaWait(1500); }
      await anaPullOnce(S, T);
    } catch (e) { T.running = false; q('st').textContent = '❌ ' + e.message; gate(); return; }
    if (mode === 'now') { q('st').textContent = '🔎 Analyse en cours…'; await anaFinish(card, q); return; }
    q('live').hidden = false; q('st').textContent = ''; const t0 = Date.now(); anaOverlay(t.id, { mode: 'run', text: 'Reproduis le bug, clique 🚩 quand il apparaît, puis ⏹.' });
    ANA.poll = setInterval(async () => {
      const lost0 = T.lost || 0; await anaPullOnce(S, T);
      if ((T.lost || 0) !== lost0) anaOverlay(T.tabId, { mode: 'run', text: 'Observation en cours (page rechargée).' });
      if (T.opt.shots && !ANA.lastShots.during && !T.shooting && S.events.some((e) => (e.k === 'net' && (e.st === 0 || e.st >= 400)) || e.k === 'js' || e.k === 'rej')) { T.shooting = true; anaShotClean(T).then((d) => { if (d && !ANA.lastShots.during) ANA.lastShots.during = d; }).catch(() => {}); }
      const net = S.events.filter((e) => e.k === 'net'), bad = net.filter((e) => e.st === 0 || e.st >= 400).length, js = S.events.filter((e) => e.k === 'js' || e.k === 'rej').length, cl = S.events.filter((e) => e.k === 'click').length;
      q('counters').innerHTML = `📡 ${net.length} appel(s) <b style="color:${bad ? '#dc2626' : 'inherit'}">${bad} en échec</b> · 🧩 ${js} erreur(s) de code · 🖱 ${cl} clic(s) · 🚩 ${S.marks.length}`;
      const last = S.events.filter((e) => anaEventText(e)).slice(-1)[0]; q('lastev').textContent = last ? '↳ ' + anaEventText(last).slice(0, 140) : '';
      anaOverlay(T.tabId, { mode: 'run', text: `${net.length} appel(s), ${bad} en échec · ${Math.round((Date.now() - t0) / 1000)} s` });
      q('timer').textContent = '· ' + Math.round((Date.now() - t0) / 1000) + ' s' + (T.err ? ' · ⚠ ' + T.err.slice(0, 60) : '') + (T.lost ? ` · page rechargée ${T.lost} fois` : '');
    }, 600);
  };
  q('start').onclick = () => begin('repro'); q('now').onclick = () => begin('now');
  const apiRender = () => { const A = ANA.api; q('apiout').innerHTML = A ? anaApiHtml(anaApiAudit(A.S.events.filter((e) => e.k === 'net'), anaHost(A.S.url0 || '')), esc, q('apifilter').value, q('apidom').value) : '<div class="meta">Aucune détection lancée.</div>'; };
  q('apifilter').oninput = apiRender; q('apidom').onchange = apiRender;
  const apiDomFill = () => { const A = ANA.api; if (!A) return; const hs = [...new Set(A.S.events.filter((e) => e.k === 'net').map((e) => e.host || anaHost(e.url)).filter(Boolean))], sel = q('apidom'), cur = sel.value; sel.innerHTML = '<option value="">Tous les domaines</option><option value="own">Domaine testé</option><option value="third">Tiers uniquement</option>' + hs.map((h) => `<option value="${esc(h)}">${esc(h)}</option>`).join(''); sel.value = [...sel.options].some((o) => o.value === cur) ? cur : ''; };
  q('apidet').onclick = async () => {
    const t = tgt; if (!t) { q('apimsg').textContent = '⚠ Ouvre d’abord la page à tester (http/https).'; return; }
    if (ANA.T && ANA.T.running) { q('apimsg').textContent = '⚠ Une observation est en cours : termine-la d’abord.'; return; }
    const reload = q('apiReload').checked;
    if (reload && !(await panelConfirm('La page va être rechargée pour détecter les appels du chargement.\nLes saisies non validées seront perdues.', { ok: 'Recharger', cancel: 'Annuler' }))) return;
    const S = { events: [], marks: [], startedAt: Date.now(), url0: t.url }, T = { tabId: t.id, cursor: 0, inst: '', running: true, opt: {} }; ANA.api = { S, T };
    try {
      if (reload) { await chrome.tabs.reload(t.id); await anaWait(300); }
      const inst = await anaRun(t.id, anaProbeInstall); T.inst = inst && inst.inst;
      if (reload) { await anaWaitComplete(t.id, 15000); await anaWait(1200); }
      await anaPullOnce(S, T);
    } catch (e) { T.running = false; q('apimsg').textContent = '❌ Détection impossible sur cette page (' + e.message + ')'; return; }
    q('apistop').hidden = false; q('apidet').disabled = true; q('apimsg').textContent = '📡 Détection en cours : utilise le site, puis « Terminer la détection ».';
    ANA.apiPoll = setInterval(async () => { await anaPullOnce(S, T); apiDomFill(); apiRender(); }, 900);
  };
  q('apistop').onclick = async () => {
    const A = ANA.api; if (!A) return; clearInterval(ANA.apiPoll); await anaPullOnce(A.S, A.T); await anaRun(A.T.tabId, anaProbeStop).catch(() => {}); A.T.running = false; apiDomFill();
    q('apistop').hidden = true; q('apidet').disabled = false; apiRender(); const n = A.S.events.filter((e) => e.k === 'net').length; q('apimsg').textContent = `✔ Détection terminée : ${n} appel(s) observé(s).`;
  };
  q('apiclear').onclick = () => { if (ANA.api && ANA.api.T.running) return; ANA.api = null; apiRender(); q('apimsg').textContent = ''; };
  q('apicopy').onclick = async () => {
    const A = ANA.api; if (!A) { q('apimsg').textContent = '⚠ Lance d’abord une détection.'; return; }
    const au = anaApiAudit(A.S.events.filter((e) => e.k === 'net'), anaHost(A.S.url0 || ''));
    const tx = ['INCOHÉRENCES D’API — ' + A.S.url0, ...(au.issues.length ? au.issues.filter((i) => !i.third).map((i) => `- [${i.sev}] ${i.title} — ${i.ep} : ${i.detail}`) : ['Aucune incohérence détectée.']), '', `${au.endpoints.length} API détectée(s), ${au.total} appel(s).`].join('\n');
    try { await navigator.clipboard.writeText(tx); q('apimsg').textContent = '📋 Incohérences copiées.'; } catch (_) { download(tx, 'incoherences-api.txt', 'text/plain'); q('apimsg').textContent = 'Copie impossible : fichier téléchargé.'; }
  };
  q('vidtoggle').onclick = () => { const c = q('oVideo'); c.checked = !c.checked; const b = q('vidtoggle'); b.setAttribute('aria-pressed', String(c.checked)); b.style.outline = c.checked ? '3px solid #dc2626' : ''; b.style.background = c.checked ? '#fee2e2' : ''; b.title = 'Enregistrer la vidéo de ma reproduction (pour le rapport / le bug) : ' + (c.checked ? 'ACTIVÉE' : 'désactivée'); q('st').textContent = c.checked ? '🎥 Vidéo activée : la reproduction sera filmée (pour les rapports et les bugs).' : '🎥 Vidéo désactivée.'; };
  q('onpage').onclick = async () => { const t = tgt || await getTab().catch(() => null); if (!t || !/^https?:/.test(t.url || '')) { q('st').textContent = '⚠ Ouvre d’abord la page à tester (http/https).'; return; } await anaOverlay(t.id, { mode: 'idle', text: g0() ? '⚠ ' + g0() : 'Prêt : clique ▶ pour observer ta reproduction.' }); q('st').textContent = '📍 Bandeau affiché sur la page : clique ▶ Démarrer l’observation directement là-bas.'; };
  const g0 = () => { const g = why(); return g ? g.replace(/^⚠\s*/, '') : ''; };
  if (!window.__anaCtlMsg) {
    window.__anaCtlMsg = true;
    chrome.runtime.onMessage.addListener((m, sender) => {
      if (!m || !m.qaAna || !ANA.root || !document.contains(ANA.root)) return;
      const q = (k) => ANA.root.querySelector(`[data-an=${k}]`); const tid = sender && sender.tab && sender.tab.id;
      if (m.qaAna === 'start') { if (ANA.T && ANA.T.running) return; ANA.ctl && ANA.ctl.begin(); }
      else if (m.qaAna === 'mark') q('mark').click();
      else if (m.qaAna === 'stop') q('stop').click();
      else if (tid) { /* inconnu */ }
    });
  }
  ANA.ctl = { begin: () => { const g = why(); if (g) { gate(); const t = tgt; if (t) anaOverlay(t.id, { mode: 'idle', text: '⚠ ' + g.replace(/^⚠\s*/, '') }); return; } begin('repro'); } };
  q('mark').onclick = async () => { const S = ANA.S, T = ANA.T; if (!S || !T || !T.running) return; S.marks.push({ ts: Date.now(), label: 'Le bug apparaît ici' }); q('mark').textContent = `🚩 Le bug apparaît ici (${S.marks.length})`; if (T.opt.shots && S.marks.length <= 2) ANA.lastShots.during = await anaShotClean(T); };
  q('stop').onclick = async () => { clearInterval(ANA.poll); q('live').hidden = true; q('st').textContent = '🔎 Analyse en cours…'; await anaFinish(card, q); };
  q('abort').onclick = async () => { clearInterval(ANA.poll); if (ANA.T) anaOverlay(ANA.T.tabId, { remove: true }); await anaVideoStop().catch(() => {}); if (ANA.T) { ANA.T.running = false; await anaRun(ANA.T.tabId, anaProbeStop).catch(() => {}); } q('live').hidden = true; q('st').textContent = 'Observation abandonnée : rien n’a été enregistré.'; gate(); };
  if (opts.finding) setTimeout(() => card.__pick('constat', opts.finding), 0);
  return card;
}

/** Fin de l'observation : dernière lecture, lecture de l'état de la page, analyse, restitution. */
async function anaFinish(card, q) {
  const S = ANA.S, T = ANA.T; clearInterval(ANA.poll); await anaOverlay(T.tabId, { remove: true });
  try {
    await anaPullOnce(S, T);
    ANA.video = await anaVideoStop().catch(() => null);
    if (T.opt.shots) ANA.lastShots.after = await anaShotFramed(T);
    if (T.opt.scan || S.sel) S.scan = await anaRun(T.tabId, anaPageScan, [S.sel || '']).catch(() => null);
    S.endedAt = Date.now(); await anaRun(T.tabId, anaProbeStop).catch(() => {});
    T.running = false;
    const D = anaAnalyse(S); await anaRenderResult(S, D, { shots: ANA.lastShots, card, video: ANA.video });
    if (!(ANA.lastShots.before || ANA.lastShots.during || ANA.lastShots.after)) { const r = [...document.querySelectorAll('[data-an-res]')].pop(); if (r) r.insertAdjacentHTML('afterbegin', '<div class="qa-gate" style="margin:4px 0">📸 Aucune copie d’écran obtenue : l’onglet testé doit être visible (au premier plan) pendant l’observation. Relance en gardant la page affichée.</div>'); }
    await anaSaveHistory(S, D); if (card.__drawHist) card.__drawHist();
    q('st').textContent = '✔ Analyse terminée : résultat ci-dessous.';
  } catch (e) { T.running = false; q('st').textContent = '❌ ' + e.message; }
  const g = card.querySelector('[data-an=gate]'); if (g) card.dispatchEvent(new Event('change', { bubbles: true }));
}
/** Modifie (fn) ou supprime (fn = null) l'entrée d'historique de cette analyse. */
async function anaHistMutate(S, fn) {
  const { [ANA_KEY]: h = [] } = await chrome.storage.local.get(ANA_KEY); const i = h.findIndex((x) => x.S && x.S.startedAt === S.startedAt && x.url === S.url0);
  if (i < 0) return; if (fn) fn(h[i]); else h.splice(i, 1); await chrome.storage.local.set({ [ANA_KEY]: h });
}
async function anaSaveHistory(S, D) {
  const { [ANA_KEY]: h = [] } = await chrome.storage.local.get(ANA_KEY);
  const light = { ...D, timeline: D.timeline.slice(0, 60), nets: D.nets.slice(0, 40), netGroups: D.netGroups.slice(0, 40), signals: D.signals.slice(0, 12) };
  h.unshift({ at: Date.now(), url: S.url0, D: light, S: { url0: S.url0, source: S.source, expected: S.expected, startedAt: S.startedAt, endedAt: S.endedAt } });
  await chrome.storage.local.set({ [ANA_KEY]: h.slice(0, 15) });
}

// ---------------------------------------------------------------- bandeau de contrôle sur la page testée
/** Injecté dans la page (monde isolé) : bandeau ▶ / 🚩 / ⏹ qui parle au panneau. Idempotent : sert aussi à le mettre à jour. */
function anaOverlayPage(st) {
  let host = document.getElementById('qa-ana-ctl');
  if (st.remove) { if (host) host.remove(); return; }
  if (st.hide) { if (host) host.style.visibility = 'hidden'; return; }
  if (host) host.style.visibility = 'visible';
  if (!host) {
    host = document.createElement('div'); host.id = 'qa-ana-ctl'; host.setAttribute('data-qa-ignore', '1');
    host.style.cssText = 'all:initial;position:fixed;right:14px;bottom:14px;z-index:2147483646;';
    const sh = host.attachShadow({ mode: 'open' });
    sh.innerHTML = '<style>.b{font:13px system-ui,sans-serif;background:#111827;color:#fff;border-radius:12px;padding:8px 10px;box-shadow:0 4px 18px #0006;display:flex;gap:6px;align-items:center;flex-wrap:wrap;max-width:360px;border:2px solid #0d9488}.b.rec{border-color:#dc2626}button{font:600 12px system-ui;border:0;border-radius:8px;padding:6px 10px;cursor:pointer}.go{background:#0d9488;color:#fff}.mk{background:#f59e0b;color:#111}.sp{background:#dc2626;color:#fff}.x{background:#374151;color:#fff}.t{font-size:12px;opacity:.9;flex-basis:100%}</style><div class="b"><span data-r="dot"></span><button class="go" data-c="start">▶ Démarrer l’observation</button><button class="mk" data-c="mark">🚩 Le bug apparaît ici</button><button class="sp" data-c="stop">⏹ Terminer et analyser</button><button class="x" data-c="hide" title="Masquer">✕</button><span class="t" data-r="t"></span></div>';
    sh.addEventListener('click', (e) => { const c = e.target && e.target.getAttribute && e.target.getAttribute('data-c'); if (!c) return; e.stopPropagation(); if (c === 'hide') { host.remove(); return; } try { chrome.runtime.sendMessage({ qaAna: c }); } catch (_) { /* extension rechargée */ } });
    (document.body || document.documentElement).appendChild(host);
  }
  const sh = host.shadowRoot, b = sh.querySelector('.b');
  b.classList.toggle('rec', st.mode === 'run');
  sh.querySelector('[data-c=start]').style.display = st.mode === 'run' ? 'none' : '';
  sh.querySelector('[data-c=mark]').style.display = st.mode === 'run' ? '' : 'none';
  sh.querySelector('[data-c=stop]').style.display = st.mode === 'run' ? '' : 'none';
  sh.querySelector('[data-r=dot]').textContent = st.mode === 'run' ? '🔴' : '🔬';
  sh.querySelector('[data-r=t]').textContent = st.text || '';
}
/** Capture sans le bandeau dans l'image. */
/** Éléments à cadrer sur la preuve : dernier élément cliqué avant le bug (sinon rien) + résumé de l'erreur en bandeau. */
function anaProofSpec() {
  const S = ANA.S; const ev = (S && S.events) || [];
  const ck = ev.slice().reverse().find((e) => e.k === 'click' && e.el && e.trusted !== false && !e.inter);
  const bad = ev.find((e) => (e.k === 'net' && (e.st === 0 || e.st >= 400)) || e.k === 'js' || e.k === 'rej');
  let why = '';
  if (bad) why = bad.k === 'net' ? `Erreur ${bad.st || 'réseau'} sur ${bad.m || ''} ${String(bad.p || bad.url || '').replace(/^https?:\/\/[^/]+/, '').slice(0, 60)}` : `Erreur JavaScript : ${String(bad.msg || bad.message || '').slice(0, 80)}`;
  const el = ck && ck.el;
  return { specs: el ? [{ sel: el.sel, text: el.text }] : [], banner: (el ? `Dernier élément utilisé : « ${String(el.text || el.sel || el.tag).slice(0, 50)} » — ` : '') + (why || 'Bug constaté') };
}
async function anaShotFramed(T) {
  const { specs, banner } = anaProofSpec();
  if (typeof qaProofShot !== 'function') return anaShot(T.windowId);
  const r = await qaProofShot({ id: T.tabId, windowId: T.windowId }, specs, banner, anaShot);
  ANA.lastFramed = ANA.lastFramed || {}; return r.shot || await anaShot(T.windowId);
}
async function anaShotClean(T) { await anaOverlay(T.tabId, { hide: true }); await anaWait(120); const d = await anaShotFramed(T); anaOverlay(T.tabId, { mode: 'run', text: 'Observation en cours' }); return d; }
const anaOverlay = (tabId, st) => chrome.scripting.executeScript({ target: { tabId }, func: anaOverlayPage, args: [st] }).catch(() => {});

// ---------------------------------------------------------------- vidéo de la reproduction
const ANAV = { stream: null, rec: null, chunks: [] };
async function anaVideoStart(tabId, q) {
  if (typeof qaTabStream !== 'function' || typeof MediaRecorder === 'undefined') throw new Error('capture vidéo indisponible ici');
  const got = await qaTabStream(tabId); ANAV.stream = got.stream; ANAV.chunks = [];
  ANAV.rec = new MediaRecorder(got.stream, { mimeType: MediaRecorder.isTypeSupported('video/webm;codecs=vp9') ? 'video/webm;codecs=vp9' : 'video/webm', videoBitsPerSecond: 900000 });
  ANAV.rec.ondataavailable = (e) => { if (e.data && e.data.size) ANAV.chunks.push(e.data); };
  ANAV.rec.start(1000);
  const v = q('vid'); if (v) { v.srcObject = got.stream; v.hidden = false; } const r = q('rec'); if (r) r.hidden = false;
}
async function anaVideoStop() {
  const rec = ANAV.rec; if (!rec) return null;
  await new Promise((res) => { rec.onstop = res; try { rec.stop(); } catch (_) { res(); } });
  if (ANAV.stream) ANAV.stream.getTracks().forEach((t) => t.stop());
  const blob = ANAV.chunks.length ? new Blob(ANAV.chunks, { type: 'video/webm' }) : null;
  ANAV.rec = null; ANAV.stream = null; ANAV.chunks = [];
  document.querySelectorAll('[data-an=vid]').forEach((v) => { v.srcObject = null; v.hidden = true; }); document.querySelectorAll('[data-an=rec]').forEach((r) => { r.hidden = true; });
  return blob ? { blob, url: URL.createObjectURL(blob), mb: (blob.size / 1048576).toFixed(1), name: 'reproduction-' + new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-') + '.webm' } : null;
}
const anaDataUrl = (blob) => new Promise((res, rej) => { const f = new FileReader(); f.onload = () => res(f.result); f.onerror = () => rej(f.error); f.readAsDataURL(blob); });

// ---------------------------------------------------------------- restitution
async function anaRenderResult(S, D, o) {
  const shots = (o && o.shots) || {}; const vid = (o && o.video) || null; const L = (cls, t) => `<span class="${cls}">${t}</span>`;
  const role = { action: '🖱 Action', cause: '🎯 Cause', effet: '💥 Conséquence', vu: '👁 Ce que voit la personne' };
  const lvlColor = { Haute: '#15803d', Moyenne: '#b45309', Faible: '#b91c1c' }[D.level];
  const card = add('plan card-in res-block', `<div class="res-band">📊 RÉSULTATS — Agent Analyste</div><h3>🔬 ${esc(D.titre)}</h3>
    <div class="meta">Source : ${esc((S.source && S.source.label) || '—')} · ${esc(S.url0 || '')} · ${D.counts.events} événement(s), ${D.counts.net} appel(s) dont ${D.counts.netBad} en échec · confiance <b style="color:${lvlColor}">${esc(D.level)}</b> · ${esc(D.catLabel)}</div>
    <fieldset data-an2="sum" style="border:3px solid #0d9488"><legend><b>🧩 Synthèse</b></legend><div style="font-size:14px">${esc(D.resume)}</div><div style="margin-top:6px"><b>👤 À regarder en premier :</b> ${esc(D.who)}</div></fieldset>
    <fieldset><legend><b>⛓ Ce qui s’est passé</b></legend><ol style="margin:2px 0 2px 18px;padding:0">${D.chain.length ? D.chain.map((c) => `<li><b>${role[c.role] || ''}</b> — ${esc(c.text)}</li>`).join('') : '<li>Aucun enchaînement technique relevé.</li>'}</ol></fieldset>
    <fieldset><legend><b>📍 Où</b></legend><ul style="margin:2px 0 2px 18px;padding:0">${(D.where.length ? D.where : ['Non localisé : aucun appel, script ou élément n’est ressorti.']).map((w) => `<li>${esc(w)}</li>`).join('')}</ul></fieldset>
    <fieldset><legend><b>🧪 À vérifier pour confirmer</b></legend><ul style="margin:2px 0 2px 18px;padding:0">${D.verifs.map((v) => `<li>${esc(v)}</li>`).join('')}</ul></fieldset>
    ${D.signals.length > D.hyp.length ? `<fieldset class="fold-closed"><legend><b>📋 Tous les signaux relevés (${D.signals.length})</b></legend><ul style="margin:4px 0 0 16px;padding:0">${D.signals.map((x) => `<li><b>${esc(x.title)}</b> — ${esc(x.plain || '')}</li>`).join('')}</ul></fieldset>` : ''}
    <fieldset><legend><b>🧭 Hypothèses</b> <span class="meta">(la cause est une hypothèse ; le constat est la preuve)</span></legend><table><tr><th>Catégorie</th><th>Hypothèse</th><th>Confiance</th></tr>${D.hyp.map((h) => `<tr><td>${esc(ANA_CAT[h.cat].icon + ' ' + ANA_CAT[h.cat].label)}</td><td><b>${esc(h.title)}</b><div class="meta">${esc(h.why)}</div></td><td>${esc(h.level)}</td></tr>`).join('') || '<tr><td colspan="3">Aucune.</td></tr>'}</table></fieldset>
    ${anaOtherDevBlock(D, esc) ? `<fieldset data-an2="otherdev"><legend><b>🧰 Autres modules DevTools</b> <span class="meta">(signalés car ils posent problème)</span></legend>${anaOtherDevBlock(D, esc)}</fieldset>` : ''}
    <fieldset data-an2="api"><legend><b>🔎 API détectées et incohérences</b></legend>${anaApiHtml(D.api, esc)}</fieldset>
    <div style="display:flex;gap:6px;align-items:center;margin:4px 0"><label style="margin:0"><b>🌍 Filtre par domaine</b></label><select data-an2="dom" aria-label="Filtrer les appels par domaine"><option value="">Tous les domaines</option><option value="own">Domaine testé (${esc(D.domain || '—')})</option><option value="third">Tiers uniquement</option>${[...new Set([...D.netGroups.map((n) => n.host), ...D.api.endpoints.flatMap((x) => x.hosts)].filter(Boolean))].map((h) => `<option value="${esc(h)}">${esc(h)}</option>`).join('')}</select></div>
    <fieldset data-an2="devtools"><legend><b>🛠 DevTools analysé : appels, console et sources</b> <span class="meta">(appels en erreur seulement, doublons regroupés)</span></legend>${anaDevtoolsBlock(D, esc)}</fieldset>
    <details><summary><b>🕒 Chronologie (${D.timeline.length})</b></summary><table>${D.timeline.map((t) => `<tr><td>${(t.rel / 1000).toFixed(1)}</td><td${t.bad ? ' style="font-weight:700"' : ''}>${esc(t.text)}</td></tr>`).join('') || '<tr><td>Aucun événement.</td></tr>'}</table></details>
    <details><summary><b>🔁 Étapes pour reproduire (${D.steps.length})</b></summary><ol style="margin:2px 0 2px 18px;padding:0">${D.steps.map((s) => `<li>${esc(s)}</li>`).join('')}</ol></details>
    ${shots.before || shots.during || shots.after ? `<details open><summary><b>📸 Preuves</b></summary>${(() => { const main = shots.during || shots.after || shots.before; return main ? `<div class="meta">Capture du bug constaté, élément en cause encadré en rouge (${shots.during ? 'au moment du bug' : shots.after ? 'après' : 'avant'})</div><img src="${main}" alt="Capture du bug constaté" style="max-width:100%;border:1px solid #888">` : ''; })()}${[shots.before, shots.during, shots.after].filter(Boolean).length > 1 ? `<details><summary class="meta">Autres captures</summary>${[['before', 'Avant'], ['after', 'Après']].filter(([k]) => shots[k] && shots[k] !== (shots.during || shots.after || shots.before)).map(([k, l]) => `<div style="display:inline-block;margin:2px;max-width:48%"><div class="meta">${l}</div><img src="${shots[k]}" alt="${l}" style="max-width:100%;border:1px solid #888"></div>`).join('')}</details>` : ''}</details>` : ''}
    <div data-an2="aibox"></div>
    <fieldset><legend><b>📤 Sortie</b></legend>
      <div class="acts"><button type="button" data-an2="html">🌐 Bug HTML (avec preuves)</button><button type="button" data-an2="copy">📋 Copier le résumé pour le ticket</button><button type="button" data-an2="conf" title="Ce n’est pas un bug : l’analyse est marquée conforme et la création de défaut est bloquée">✅ Conforme, pas un bug</button><button type="button" data-an2="del" title="Retire cette analyse (carte et historique)">🗑 Supprimer le constat</button>${vid ? `<button type="button" data-an2="vdl" title="La vidéo sert aux rapports et aux bugs (elle est aussi intégrée au Bug HTML si elle fait moins de 8 Mo)">⬇ Vidéo pour le rapport (${vid.mb} Mo)</button>` : ''}<button type="button" data-an2="ai">🧠 Affiner avec l’IA (avis facultatif)</button></div>
      <div style="margin-top:6px;border-top:1px dashed var(--bd);padding-top:6px"><b>🐞 Créer le défaut dans QA-ALM</b> <span class="meta">(après ta validation)</span>
        <label style="display:flex;gap:6px;align-items:center;font-weight:600"><input type="checkbox" data-an2="ok" style="width:auto"> ✅ J’ai relu l’analyse et je valide la création</label>
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><label style="margin:0">Gravité <select data-an2="grav"><option value="Majeure"${D.grav === 'Majeure' ? ' selected' : ''}>Majeure</option><option value="Bloquante">Bloquante</option><option value="Mineure"${D.grav === 'Mineure' ? ' selected' : ''}>Mineure</option><option value="Cosmétique">Cosmétique</option></select></label><button class="primary qa-off" type="button" data-an2="bug" disabled>🐞 Créer le défaut</button></div>
        <div class="qa-gate qa-blink" data-an2="gate" role="status" style="margin:4px 0">⚠ Coche « J’ai relu l’analyse et je valide la création » pour pouvoir créer le défaut.</div></div>
      <div class="meta" data-an2="msg"></div></fieldset>`, true);
  const q2 = (k) => card.querySelector(`[data-an2=${k}]`);
  card.dataset.anRes = '1';
  q2('conf').onclick = async () => {
    if (!(await panelConfirm('Déclarer ce constat conforme (pas de bug) ?\nLa création de défaut est alors bloquée pour cette analyse ; elle reste dans l’historique, marquée conforme.', { ok: 'Conforme, pas un bug', cancel: 'Annuler' }))) return;
    card.insertAdjacentHTML('afterbegin', '<div style="border:3px solid #15803d;border-radius:8px;padding:6px 10px;margin:4px 0;font-weight:700;color:#15803d">✅ Déclaré conforme — pas de bug</div>');
    ['bug', 'ai', 'ok', 'grav', 'conf'].forEach((x) => { const e = q2(x); if (e) e.disabled = true; }); const g = q2('gate'); if (g) g.hidden = true; q2('msg').textContent = '✅ Constat déclaré conforme : aucun défaut ne sera créé.';
    await anaHistMutate(S, (x) => { x.conforme = true; });
    document.querySelectorAll('[data-an-root]').forEach((r) => r.__drawHist && r.__drawHist());
  };
  q2('del').onclick = async () => {
    if (!(await panelConfirm('Supprimer ce constat (carte et historique) ?', { ok: 'Supprimer', cancel: 'Annuler' }))) return;
    await anaHistMutate(S, null); card.remove(); document.querySelectorAll('[data-an-root]').forEach((r) => r.__drawHist && r.__drawHist());
  };
  q2('dom').onchange = () => { const v = q2('dom').value; card.querySelectorAll('[data-host]').forEach((r) => { const third = r.dataset.third === '1'; r.hidden = !!v && !(v === 'own' ? !third : v === 'third' ? third : (r.dataset.host || '').split(' ').includes(v)); }); };
  if (vid) q2('vdl').onclick = () => { const l = document.createElement('a'); l.href = vid.url; l.download = vid.name; document.body.appendChild(l); l.click(); l.remove(); };
  q2('html').onclick = async () => {
    let video = null; if (vid) { video = { name: vid.name, mb: vid.mb }; if (vid.blob.size <= 8 * 1048576) { try { video.dataUrl = await anaDataUrl(vid.blob); } catch (_) { /* vidéo à part */ } } }
    download(anaHtml(S, D, shots, video), 'bug-' + (typeof slug === 'function' ? slug(D.titre) : 'bug') + '-' + new Date().toISOString().slice(0, 10) + '.html', 'text/html');
    if (vid && !video.dataUrl) q2('vdl').click();
    q2('msg').textContent = '🌐 Bug HTML téléchargé avec captures, tableaux DevTools' + (vid ? (video.dataUrl ? ' et vidéo intégrée' : ' ; la vidéo (trop lourde) est téléchargée à part') : '') + ' (aucun secret conservé).';
  };
  q2('copy').onclick = async () => { const tx = anaTicketText(S, D); try { await navigator.clipboard.writeText(tx); q2('msg').textContent = '📋 Résumé copié : colle-le dans le ticket Jira ou dans un message (Jira reste en lecture seule ici).'; } catch (_) { download(tx, 'analyse-resume.txt', 'text/plain'); q2('msg').textContent = 'Copie impossible : le résumé a été téléchargé.'; } };
  const okBug = () => { const on = q2('ok').checked; q2('bug').disabled = !on; q2('bug').classList.toggle('qa-off', !on); const g = q2('gate'); g.className = 'qa-gate ' + (on ? 'qa-ready' : 'qa-blink'); g.textContent = on ? '✅ Prêt : le défaut sera créé dans QA-ALM avec l’analyse, les étapes et les preuves.' : '⚠ Coche « J’ai relu l’analyse et je valide la création » pour pouvoir créer le défaut.'; };
  q2('ok').addEventListener('change', okBug);
  q2('bug').onclick = async () => {
    q2('bug').disabled = true;
    try {
      const a = { type: 'Analyste', titre: ('[Analyse] ' + D.titre).slice(0, 150), gravite: q2('grav').value, url: S.url0 || '', screenshot: shots.during || shots.after || shots.before || undefined,
        anomaly: `Source : ${(S.source && S.source.label) || ''}\nRésumé : ${D.resume}\nCause probable (${D.level}) : ${D.catLabel}\nÀ regarder en premier : ${D.who}\nOù :\n${D.where.map((w) => '- ' + w).join('\n') || '- non localisé'}\nÀ vérifier :\n${D.verifs.map((v) => '- ' + v).join('\n')}\n\nConstat = observé par l’outil ; cause = hypothèse à confirmer.`,
        etapes: D.steps.map((s, i) => `${i + 1}. ${s}`).join('\n'), attendu: (S.expected || '').slice(0, 400), obtenu: D.resume.slice(0, 500) };
      const d = await createDefectFromAnomaly(a, ''); q2('msg').innerHTML = `✔ Défaut <b>${esc(d.id)}</b> créé dans QA-ALM.`; if (typeof bugHtmlButton === 'function') bugHtmlButton(q2('bug'), [d.id]);
    } catch (e) { q2('msg').textContent = '❌ ' + e.message; q2('bug').disabled = false; }
  };
  q2('ai').onclick = async () => {
    const box = q2('aibox'); const btn = q2('ai');
    const payload = { page: anaPath(S.url0), source: S.source && S.source.label, description: S.source && S.source.desc, attendu: S.expected, cause_moteur: { titre: D.titre, categorie: D.cat, confiance: D.level, resume: D.resume }, chaine: D.chain.map((c) => c.role + ': ' + c.text), appels: D.nets.slice(0, 25), chronologie: D.timeline.slice(0, 40).map((t) => (t.rel / 1000).toFixed(1) + ' s ' + t.text) };
    if (!(await panelConfirm('L’avis de l’IA envoie au modèle configuré : le résumé de l’analyse, la chaîne d’événements, les 25 premiers appels (chemin, statut, durée, message d’erreur) et 40 événements de la chronologie.\n\nJamais envoyés : captures d’écran, valeurs saisies, mots de passe, en-têtes, cookies. Les e-mails et jetons sont déjà masqués.\n\nEnvoyer ?', { ok: 'Envoyer', cancel: 'Annuler' }))) return;
    btn.disabled = true; box.innerHTML = '<div class="meta">⏳ Avis de l’IA en cours…</div>';
    try {
      const sys = typeof getPrompt === 'function' ? await getPrompt('analyste') : ANALYST_SYSTEM;
      const raw = String(await callLLM(sys, [{ role: 'user', content: JSON.stringify(payload) }], { maxTokens: 1200 }));
      const m = raw.match(/\{[\s\S]*\}/); let j = null; try { j = m ? JSON.parse(m[0]) : null; } catch (_) { j = null; }
      const li = (a) => (Array.isArray(a) ? a : []).map((x) => `<li>${esc(String(x))}</li>`).join('');
      box.innerHTML = `<fieldset style="border:2px dashed #7c3aed"><legend><b>🧠 Avis de l’IA</b> <span class="meta">(hypothèse, à confirmer — ne remplace pas le constat)</span></legend>${j ? `<div>${esc(j.resume || '')}</div><div><b>Cause possible :</b> ${esc(j.cause || '')}</div><div><b>Où :</b> ${esc(j.ou || '')}</div><div><b>Qui :</b> ${esc(j.qui || '')}</div><ul style="margin:2px 0 2px 18px;padding:0">${li(j.verifs)}</ul>${j.limites ? `<div class="meta">${esc(j.limites)}</div>` : ''}` : `<div>${esc(raw.slice(0, 1500))}</div>`}</fieldset>`;
    } catch (e) { box.innerHTML = `<div class="meta">❌ Avis IA indisponible : ${esc(e.message)}. L’analyse ci-dessus reste valable (elle n’utilise pas l’IA).</div>`; }
    btn.disabled = false;
  };
  if (typeof agentDonePopup === 'function' && !window.__exploBatch) { try { agentDonePopup('Agent Analyste', `Analyse terminée : ${D.catLabel} (confiance ${D.level}).`, card); } catch (_) { /* facultatif */ } }
  return card;
}

const _anaBtn = document.getElementById('anaBtn');
if (_anaBtn) _anaBtn.onclick = () => openAnalystCard();
