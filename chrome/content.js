// Runner visible : surbrillance, saisie caractère par caractère, panneau de suivi.
// L'état est persisté dans chrome.storage.local pour survivre aux navigations.
(() => {
  if (window.top !== window) return;
  if (window.__SMOKE_RUNNER__) return; // déjà chargé (manifeste + injection pour un site hors des sites autorisés)
  window.__SMOKE_RUNNER__ = true;
  if (!window.__SMOKE__) return;
  const { SCENARIO } = window.__SMOKE__;
  const PAGE_ID = Math.random().toString(36).slice(2); // change à chaque chargement de page (pas en navigation SPA)
  const rawSleep = (ms) => new Promise(r => setTimeout(r, ms)); // attente non interruptible (pause, vérifications)
  const KEY = 'smokeRun';
  const CTL_KEY = 'smokeCtl'; // commandes du panneau : { pause, skip, stop } (lues à chaque frontière d’étape)
  const readCtl = async () => (await chrome.storage.local.get(CTL_KEY))[CTL_KEY] || {};
  const setCtl = async (patch) => { const c = await readCtl(); await chrome.storage.local.set({ [CTL_KEY]: { ...c, ...patch } }); };
  // Plan du parcours : étapes fixes (kind 'fixed') et étapes libres (kind 'click' | 'type' | 'expect' | 'wait' | 'navigate')
  const defaultPlan = () => SCENARIO.map(s => ({ kind: 'fixed', id: s.id, label: s.label, enabled: true }));
  const planOf = (run) => (Array.isArray(run.plan) ? run.plan : defaultPlan());
  const escRe = (t) => String(t).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  function resolveStep(item) {
    if (item.kind === 'fixed') {
      return SCENARIO.find(s => s.id === item.id) || { id: item.id, label: item.label, run: () => { throw new Error('Étape fixe inconnue : ' + item.id); } };
    }
    return { id: 'libre', label: item.label, run: (h) => runLibre(h, item) };
  }
  /** Étape libre : clic, saisie, attendu, attente ou navigation. Identifiants : {{email}} / {{password}} ; les champs d’identifiants sont saisis comme les autres. */
  async function runLibre(h, item) {
    const cible = String(item.cible || '').trim();
    const dv = (h.cfg.exec && h.cfg.exec.vars) || {};
    let val = substVars(h, String(item.valeur || '').replace(/\{\{email\}\}/g, h.cfg.email || '').replace(/\{\{password\}\}/g, h.cfg.password || '').replace(/\{\{data\.([\w-]+)\}\}/gi, (m, n) => (n.toLowerCase() in dv ? dv[n.toLowerCase()] : m)));
    // Comptes de test nommés (page Agents) : {{email:id}} / {{password:id}} — jamais de valeur inventée
    if (/\{\{(email|password):[\w-]+\}\}/.test(val)) {
      const accs = await smokeAccounts();
      val = val.replace(/\{\{(email|password):([\w-]+)\}\}/g, (m, f, id) => { const a = accs.find(x => x.id === id); if (!a || !a[f]) throw new Error('Compte de test « ' + id + ' » incomplet : renseigne-le dans la page Agents (Sites et comptes).'); return a[f]; });
    }
    if (/\{\{(email|password|data\.[\w-]+)\}\}/i.test(val)) throw new Error('Variable non renseignée dans « ' + (item.label || cible) + ' » : ' + val.match(/\{\{[^}]+\}\}/)[0] + ' (Options → identifiants / données d’exécution)');
    const lib = item.libelle || (item.kind + ' « ' + cible + ' »');
    if (item.kind === 'wait') { const ms = Math.min(15000, Math.max(100, Number(item.valeur) || 1000)); h.log('• Attente ' + ms + ' ms'); await h.sleep(ms); return; }
    if (item.kind === 'navigate') {
      const url = /^https?:/i.test(val) ? val : h.cfg.baseUrl + (val.startsWith('/') ? val : '/' + val);
      h.log('• Navigation vers ' + url); location.assign(url); return { navigates: true };
    }
    if (!cible) throw new Error('Étape « ' + lib + ' » sans cible');
    if (item.kind === 'checkBtn' || item.kind === 'checkText' || item.kind === 'locate' || item.kind === 'setVar') return runCheck(h, item, cible, val);
    if (item.kind === 'click') {
      // Libellé exact d'abord, puis contenu ; texte, valeur (input submit), aria-label ou title (bouton-icône)
      const el = await h.findClickable(cible, Math.max(5000, (h.cfg.exec && h.cfg.exec.checkTimeout) || 0));
      if (!el) throw new Error('Élément introuvable : « ' + cible + ' »');
      await h.click(el, lib); return;
    }
    if (item.kind === 'expect') {
      const el = await h.findByText('h1,h2,h3,h4,p,span,a,button,li,label,td,div', new RegExp(escRe(cible), 'i'), (h.cfg.exec && h.cfg.exec.checkTimeout) || 8000);
      if (!el) throw new Error('Attendu non visible : « ' + cible + ' »');
      await h.highlight(el, '✔ ' + lib); return;
    }
    if (item.kind === 'type') {
      const re = new RegExp(escRe(cible), 'i');
      const fields = () => h.$$('input:not([type=hidden]),textarea').filter(f => h.isVisible(f) && !f.closest('#smoke-host') &&
        (re.test(f.placeholder || '') || re.test(f.name || '') || re.test(f.id || '') || re.test(f.getAttribute('aria-label') || '') || (f.labels && [...f.labels].some(l => re.test(l.textContent || '')))));
      let el = null; const t0 = Date.now();
      while (!el && Date.now() - t0 < 5000) { el = fields()[0] || null; if (!el) await h.sleep(200); }
      if (!el) throw new Error('Champ introuvable : « ' + cible + ' »');
      const secret = el.type === 'password';
      await h.type(el, val, (secret ? 'Mot de passe' : 'Saisie') + ' « ' + cible + ' »', secret);
      return;
    }
    throw new Error('Type d’étape inconnu : ' + item.kind);
  }
  async function smokeAccounts() {
    try {
      const { accounts, creds = {} } = await chrome.storage.local.get(['accounts', 'creds']);
      const list = Array.isArray(accounts) ? accounts.slice() : [];
      const c = list.find(a => a.id === 'client');
      if (c && !c.email && creds.email) { c.email = creds.email; c.password = creds.password; }
      return list;
    } catch (_) { return []; }
  }
  // Variables capturées pendant le parcours : {{var.nom}} dans les valeurs suivantes
  function substVars(h, s) { const v = (h.state && h.state.vars) || {}; return String(s || '').replace(/\{\{var\.([\w-]+)\}\}/g, (_, n) => (n in v ? v[n] : '')); }
  function captureVar(h, el, name) {
    if (!name || !el) return;
    h.state.vars = h.state.vars || {};
    const txt = (el.value !== undefined && el.value !== '' ? el.value : (el.innerText || el.textContent || '')).trim().slice(0, 500);
    h.state.vars[name] = txt;
    h.log('• Variable {{var.' + name + '}} enregistrée (' + txt.length + ' caractère(s))');
  }
  /** Vérification de bouton / texte, localisation d’un élément, définition d’une variable. Réglages : Options → Vérifications d’exécution. */
  function textRe(cible, mode) {
    const esc = escRe(cible);
    return new RegExp(mode === 'exact' ? '^\\s*' + esc + '\\s*$' : esc, 'i');
  }
  async function runCheck(h, item, cible, val) {
    const ex = h.cfg.exec || {};
    const T = ex.checkTimeout || 8000;
    const re = textRe(cible, ex.textMatch);
    const show = async (el, label) => { if (ex.highlightChecks === false) h.log(label); else await h.highlight(el, label); };
    if (item.kind === 'checkBtn') {
      const el = await h.findByText('button,[role="button"],input[type="submit"],input[type="button"],a', re, T);
      if (!el) throw new Error('Bouton introuvable : « ' + cible + ' »');
      const disabled = el.disabled || el.getAttribute('aria-disabled') === 'true';
      const want = /d[ée]sactiv/i.test(val) ? 'désactivé' : 'actif';
      const got = disabled ? 'désactivé' : 'actif';
      await show(el, '✔ Bouton « ' + cible + ' » : ' + got);
      if (got !== want) throw new Error('Bouton « ' + cible + ' » ' + got + ' (attendu : ' + want + ')');
      captureVar(h, el, item.saveAs); return;
    }
    if (item.kind === 'checkText') {
      const want = /absent/i.test(val) ? 'absent' : 'présent';
      const el = await h.findByText('h1,h2,h3,h4,p,span,a,button,li,label,td,div', re, want === 'absent' ? Math.min(2000, T) : T).catch(() => null);
      const found = !!el && h.isVisible(el);
      if (want === 'absent') { if (found) throw new Error('Texte présent alors qu’il devait être absent : « ' + cible + ' »'); h.log('✔ Texte absent : « ' + cible + ' »'); return; }
      if (!found) throw new Error('Texte introuvable : « ' + cible + ' »');
      await show(el, '✔ Texte : « ' + cible + ' »');
      captureVar(h, el, item.saveAs); return;
    }
    if (item.kind === 'locate') {
      const el = await h.findByText('a,button,input,select,textarea,label,h1,h2,h3,h4,p,span,li,td,div', re, T);
      if (!el) throw new Error('Élément introuvable : « ' + cible + ' »');
      await show(el, '📍 ' + cible);
      if (ex.logLocator !== false) {
        const id = el.id ? '#' + el.id : '', cls = (el.className && typeof el.className === 'string') ? '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.') : '';
        h.log('📍 Localisé : <' + el.tagName.toLowerCase() + '>' + id + cls + ' — « ' + (el.innerText || '').trim().slice(0, 60) + ' »');
      }
      captureVar(h, el, item.saveAs); return;
    }
    // setVar : la valeur de l’élément (champ ou texte) est enregistrée sous le nom donné
    const name = (val || '').replace(/[^\w-]/g, '');
    if (!name) throw new Error('Nom de variable manquant');
    const el = await h.findByText('input,textarea,select,h1,h2,h3,h4,p,span,a,button,li,label,td,div', re, T);
    if (!el) throw new Error('Élément introuvable pour la variable : « ' + cible + ' »');
    captureVar(h, el, name);
  }
  let TIM_ELEMENT = 10000; // délai d'attente d'un élément, réglable dans Options → Exécution
  try { chrome.storage.local.get('timingsCfg').then(r => { const v = Number((r.timingsCfg || {}).element); if (v > 0) TIM_ELEMENT = v; }).catch(() => {}); } catch (_) { /* pas d'accès au stockage */ }
  const store = {
    get: () => chrome.storage.local.get([KEY, 'creds']),
    set: (run) => chrome.storage.local.set({ [KEY]: run })
  };
  // Options d'exécution (Options → Données d'exécution) : vider avant saisie, pauses, vitesse, reprises
  async function readExecOpts() {
    const d = { clearBefore: true, actionDelay: 0, typeDelay: 0, stepRetries: 0, checkTimeout: 8000, textMatch: 'contient', highlightChecks: true, logLocator: true, vars: {} };
    try {
      const { execData = {} } = await chrome.storage.local.get('execData');
      const vars = {};
      (Array.isArray(execData.vars) ? execData.vars : []).forEach(v => { if (v && v.name) vars[String(v.name).toLowerCase()] = String(v.value ?? ''); });
      return {
        vars,
        clearBefore: execData.clearBefore !== false,
        actionDelay: Math.min(5000, Math.max(0, Number(execData.actionDelay) || 0)),
        typeDelay: Math.min(500, Math.max(0, Number(execData.typeDelay) || 0)),
        stepRetries: Math.min(2, Math.max(0, Number(execData.stepRetries) || 0)),
        checkTimeout: Math.min(60000, Math.max(1000, Number(execData.checkTimeout) || 8000)),
        textMatch: execData.textMatch === 'exact' ? 'exact' : 'contient',
        highlightChecks: execData.highlightChecks !== false,
        logLocator: execData.logLocator !== false
      };
    } catch (_) { return d; }
  }

  // ---------- Panneau overlay (shadow DOM) : masquable (✕) et réouvrable (bouton ▶ Smoke) ----------
  let panel, list, logBox, pauseBtn, sumBox; // sumBox : ligne « Étape n/N » (dans le shadow DOM du panneau)
  const PANEL_KEY = 'smokePanelUi';
  async function mountPanel(run) {
    if (panel) return;
    panel = true; // évite un double montage pendant la lecture de la position mémorisée
    let ui = {};
    try { ui = (await chrome.storage.local.get(PANEL_KEY))[PANEL_KEY] || {}; } catch (_) { ui = {}; }
    const host = document.createElement('div');
    host.id = 'smoke-host';
    host.style.cssText = 'position:fixed;right:16px;bottom:16px;z-index:2147483647';
    const root = host.attachShadow({ mode: 'open' });
    root.innerHTML = `
      <style>
        .p{font:12px/1.4 system-ui,sans-serif;background:#1d1d1d;color:#fff;width:300px;min-width:240px;min-height:110px;max-width:92vw;max-height:92vh;border-radius:10px;box-shadow:0 8px 24px #0006;overflow:hidden;resize:both;display:flex;flex-direction:column;box-sizing:border-box}
        .h{flex:0 0 auto;background:#e31e24;padding:8px 10px;font-weight:700;display:flex;justify-content:space-between;align-items:center;gap:6px;cursor:move;user-select:none;touch-action:none}
        .h button,.h .x{cursor:pointer}
        .h button{background:#fff;color:#e31e24;border:0;border-radius:6px;padding:2px 8px;cursor:pointer;font-weight:700}
        .h .x{background:transparent;color:#fff;padding:0 4px;font-size:14px}
        .bub{display:none;background:#e31e24;color:#fff;border:0;border-radius:18px;padding:6px 12px;font:700 12px system-ui;cursor:pointer;box-shadow:0 4px 12px #0006}
        ul{list-style:none;margin:0;padding:6px 10px;flex:1 1 auto;overflow:auto;min-height:40px}
        li{padding:4px 6px;margin:2px 0;display:flex;gap:6px;align-items:flex-start;border-left:3px solid #444;border-radius:4px;background:#1b1b1b}
        li .no{flex:none;color:#888;font-size:10.5px;min-width:16px;text-align:right;padding-top:1px}
        li.running{border-left-color:#e31e24;background:#2a1213} li.pass{border-left-color:#22c55e;opacity:.85} li.fail{border-left-color:#ef4444;background:#2a1212} li.skipped{opacity:.6}
        .sum{padding:4px 10px;font-size:11px;color:#bbb;border-bottom:1px solid #333}
        .log{flex:0 1 38%;min-height:36px;overflow:auto;padding:6px 10px;border-top:1px solid #333;color:#bbb;font-family:ui-monospace,monospace;font-size:11px}
      </style>
      <div class="p" id="pan"><div class="h"><span title="Glisse la barre pour déplacer · coin bas-droit pour redimensionner · double-clic : position d’origine">QA007</span><span><button id="pause" title="Mettre en pause entre deux étapes">⏸</button> <button id="skip" title="Passer l’étape suivante">⏭</button> <button id="stop" title="Arrêter le parcours">Stop</button> <button class="x" id="hide" title="Masquer le panneau (le parcours continue)">✕</button></span></div>
      <div class="sum" id="sm"></div><ul id="l"></ul><div class="log" id="g"></div></div>
      <button class="bub" id="bub" title="Ré-afficher le panneau QA007">▶ Smoke</button>`;
    document.documentElement.appendChild(host);
    // Position et taille mémorisées (la fenêtre reste telle que la testeuse l'a réglée d'une page à l'autre)
    const pan = root.getElementById('pan'), bub = root.getElementById('bub');
    if (ui.w) pan.style.width = Math.min(ui.w, window.innerWidth - 8) + 'px';
    if (ui.h) pan.style.height = Math.min(ui.h, window.innerHeight - 8) + 'px';
    const clamp = () => {
      const w = host.offsetWidth, hh = host.offsetHeight;
      host.style.left = Math.min(Math.max(0, parseFloat(host.style.left) || 0), Math.max(0, window.innerWidth - w)) + 'px';
      host.style.top = Math.min(Math.max(0, parseFloat(host.style.top) || 0), Math.max(0, window.innerHeight - hh)) + 'px';
    };
    host.style.right = 'auto'; host.style.bottom = 'auto';
    host.style.left = (ui.left != null ? ui.left : Math.max(0, window.innerWidth - host.offsetWidth - 16)) + 'px';
    host.style.top = (ui.top != null ? ui.top : Math.max(0, window.innerHeight - host.offsetHeight - 16)) + 'px';
    clamp();
    // Pendant l'exécution le panneau est toujours déployé (il ne peut être réduit qu'à la main, sur la page courante)
    if (ui.min && run.status !== 'running') { pan.style.display = 'none'; bub.style.display = 'block'; }
    let saveT = null;
    const saveUi = () => {
      clearTimeout(saveT);
      saveT = setTimeout(() => {
        const cur = { left: parseFloat(host.style.left) || 0, top: parseFloat(host.style.top) || 0, min: pan.style.display === 'none' };
        if (!cur.min) { cur.w = Math.round(pan.offsetWidth); cur.h = Math.round(pan.offsetHeight); } else { cur.w = ui.w; cur.h = ui.h; }
        ui = cur;
        try { chrome.storage.local.set({ [PANEL_KEY]: cur }); } catch (_) { /* contexte invalidé (extension rechargée) */ }
      }, 250);
    };
    if (typeof ResizeObserver !== 'undefined') new ResizeObserver(() => { if (pan.style.display !== 'none') { clamp(); saveUi(); } }).observe(pan);
    window.addEventListener('resize', () => { clamp(); saveUi(); });
    root.querySelector('#pan .h').addEventListener('dblclick', (e) => { // double-clic sur la barre : taille et position d'origine
      if (e.target.closest && e.target.closest('button')) return;
      pan.style.width = '300px'; pan.style.height = ''; host.style.left = Math.max(0, window.innerWidth - 316) + 'px'; host.style.top = Math.max(0, window.innerHeight - host.offsetHeight - 16) + 'px'; clamp(); saveUi();
    });
    panel = host; list = root.getElementById('l'); logBox = root.getElementById('g'); sumBox = root.getElementById('sm');
    list.addEventListener('click', async (e) => {
      const b = e.target.closest && e.target.closest('.rb'); if (!b) return;
      const { smokeRun } = await store.get(); if (!smokeRun) return;
      const i = +b.dataset.i, r = smokeRun.results[i] || {}, item = planOf(smokeRun)[i] || {};
      const text = `Résultat de l’étape « ${item.label || i + 1} » : ${r.status || '—'}${r.ms ? ' (' + r.ms + ' ms)' : ''}${r.error ? '\nErreur : ' + r.error : ''}${r.url ? '\nPage : ' + r.url : ''}`;
      await addToChatInbox({ kind: 'resultat', title: 'Smoke — ' + (item.label || 'étape'), url: r.url || location.href, text });
      b.textContent = '✔'; setTimeout(() => { b.textContent = '💬'; }, 1200);
    });
    // Panneau déplaçable : on le prend par la barre rouge (ou par la bulle « ▶ Smoke ») ; les boutons restent cliquables
    const makeDraggable = (handle) => {
      let drag = null;
      handle.addEventListener('pointerdown', (e) => {
        if (e.button !== 0 || (e.target.closest && e.target.closest('button'))) return;
        const r = host.getBoundingClientRect();
        drag = { dx: e.clientX - r.left, dy: e.clientY - r.top };
        handle.setPointerCapture && handle.setPointerCapture(e.pointerId);
        e.preventDefault();
      });
      handle.addEventListener('pointermove', (e) => {
        if (!drag) return;
        const w = host.offsetWidth, hh = host.offsetHeight;
        const left = Math.min(Math.max(0, e.clientX - drag.dx), window.innerWidth - w);
        const top = Math.min(Math.max(0, e.clientY - drag.dy), window.innerHeight - hh);
        host.style.left = left + 'px'; host.style.top = top + 'px';
        host.style.right = 'auto'; host.style.bottom = 'auto';
      });
      const end = () => { if (drag) saveUi(); drag = null; };
      handle.addEventListener('pointerup', end);
      handle.addEventListener('pointercancel', end);
    };
    makeDraggable(root.querySelector('#pan .h'));
    makeDraggable(root.getElementById('bub'));
    root.getElementById('hide').onclick = () => { pan.style.display = 'none'; bub.style.display = 'block'; saveUi(); };
    root.getElementById('bub').onclick = () => { pan.style.display = ''; bub.style.display = 'none'; clamp(); saveUi(); };
    root.getElementById('pause').insertAdjacentHTML('beforebegin', '<button id="cpy" title="Copier le blocage (étape, erreur, page, journal) pour le coller dans le Mécanicien">📋</button> ');
    root.getElementById('cpy').onclick = async () => {
      const { smokeRun } = await store.get(); if (!smokeRun) return;
      const plan = planOf(smokeRun), res = smokeRun.results || [];
      let i = res.findIndex(r => r && r.status === 'fail'); if (i < 0) i = Math.min(smokeRun.index || 0, plan.length - 1);
      const item = plan[i] || {}, r = res[i] || {};
      const text = ['BLOCAGE SMOKE RUNNER — à analyser par le Mécanicien',
        'Étape ' + (i + 1) + '/' + plan.length + ' : ' + (item.label || '—') + (item.kind ? ' [' + item.kind + ']' : ''),
        item.cible ? 'Cible : ' + item.cible : '', item.valeur ? 'Valeur : ' + item.valeur : '',
        'Statut : ' + (r.status || smokeRun.status || '—') + (r.ms ? ' (' + r.ms + ' ms)' : ''),
        r.error ? 'Erreur : ' + r.error : '', 'Page : ' + (r.url || location.href), 'Titre : ' + document.title,
        'Dernières lignes du journal :', ...(smokeRun.logs || []).slice(-12).map(l => '  ' + l)].filter(Boolean).join('\n');
      let ok = false;
      try { await navigator.clipboard.writeText(text); ok = true; } catch (_) {
        try { const t = document.createElement('textarea'); t.value = text; t.style.cssText = 'position:fixed;opacity:0'; document.body.appendChild(t); t.select(); ok = document.execCommand('copy'); t.remove(); } catch (__) { /* refusé */ }
      }
      await addToChatInbox({ kind: 'blocage', title: 'Blocage — ' + (item.label || 'étape'), url: r.url || location.href, text });
      const b = root.getElementById('cpy'); b.textContent = ok ? '✔' : '📥'; b.title = ok ? 'Copié' : 'Copie refusée : le blocage est dans le chat du Mécanicien'; setTimeout(() => { b.textContent = '📋'; }, 1500);
    };
    pauseBtn = root.getElementById('pause');
    pauseBtn.onclick = async () => { const c = await readCtl(); await setCtl({ pause: !c.pause }); };
    root.getElementById('skip').onclick = () => setCtl({ skip: true });
    root.getElementById('stop').onclick = () => setCtl({ stop: true, pause: false });
    render(run);
  }
  const ICON = { pending: '⏳', running: '▶️', paused: '⏸️', pass: '✅', fail: '❌', skipped: '⏭️' };
  function render(run) {
    if (!list || !run) return;
    const plan = planOf(run);
    list.innerHTML = plan.map((s, i) => {
      const r = run.results[i] || {};
      const st = r.status || (i === run.index && run.status === 'running' ? (run.paused ? 'paused' : 'running') : 'pending');
      const rb = r.status ? `<button class="rb" data-i="${i}" title="Ajouter ce résultat au chat du Mécanicien" style="margin-left:auto;background:transparent;color:#fff;border:0;cursor:pointer">💬</button>` : '';
      return `<li class="${st}"><span class="no">${i + 1}</span><span>${ICON[st] || '⏳'}</span><span>${String(s.label).replace(/</g, '&lt;')}${r.ms ? ' <i style="color:#888">' + r.ms + 'ms</i>' : ''}${r.error && st === 'fail' ? '<br><i style="color:#f87171">' + String(r.error).replace(/</g, '&lt;') + '</i>' : ''}</span>${rb}</li>`;
    }).join('');
    const doneN = (run.results || []).filter(r => r && r.status).length, koN = (run.results || []).filter(r => r && r.status === 'fail').length, sm = sumBox;
    if (sm) sm.textContent = `Étape ${Math.min(doneN + 1, plan.length)}/${plan.length} · ${doneN} faite(s)${koN ? ' · ' + koN + ' en échec' : ''}`;
    const cur = list.querySelector('li.running, li.paused'); if (cur && cur.scrollIntoView) cur.scrollIntoView({ block: 'nearest' });
    if (pauseBtn) pauseBtn.textContent = run.paused ? '▶' : '⏸';
    logBox.innerHTML = run.logs.slice(-30).map(l => `<div>${l.replace(/</g, '&lt;')}</div>`).join('');
    logBox.scrollTop = 1e6;
  }

  // ---------- Helpers exposés aux étapes ----------
  /** Mode admin « apprentissage » (Options → Admin) : le blocage résolu devient une compétence proposée, à valider. */
  async function learnFromBlocker(b) {
    try {
      const { adminCfg = {}, agentSkills = [] } = await chrome.storage.local.get(['adminCfg', 'agentSkills']);
      if (!adminCfg.learning) return;
      const site = location.hostname || location.host || 'local';
      if (agentSkills.some(k => k.site === site && k.point === b.point && k.resolution === b.resolution)) return;
      agentSkills.push({ id: 'SK-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), site, point: b.point, tried: b.tried, resolution: b.resolution, url: b.url, step: b.step, source: 'smoke', status: 'proposé', at: b.at });
      await chrome.storage.local.set({ agentSkills: agentSkills.slice(-200) });
    } catch (_) { /* stockage indisponible */ }
  }
  function makeHelpers(run, cfg) {
    const delay = cfg.slowMo;
    const ex = cfg.exec || { clearBefore: true, actionDelay: 0, typeDelay: 0, stepRetries: 0 };
    const h = {
      cfg, state: run.state,
      $: (s) => document.querySelector(s),
      $$: (s) => [...document.querySelectorAll(s)],
      // Attente interruptible : Stop / Passer interrompent l'étape en cours, Pause fige l'attente (reprise au clic)
      sleep: async (ms) => {
        let left = ms;
        while (left > 0) {
          const step = Math.min(left, 250);
          await new Promise(r => setTimeout(r, step)); left -= step;
          if (!panel) continue;
          let c = {}; try { c = await readCtl(); } catch (_) { /* contexte invalidé */ }
          if (c.stop || c.skip) throw new Error('__ctl__');
          while (c.pause) { await new Promise(r => setTimeout(r, 300)); try { c = await readCtl(); } catch (_) { break; } if (c.stop || c.skip) throw new Error('__ctl__'); }
        }
      },
      log: (m) => { run.logs.push(new Date().toLocaleTimeString(self.qaLoc ? self.qaLoc() : undefined) + ' ' + m); if (run.logs.length > 400) run.logs.splice(0, run.logs.length - 400); render(run); }, // journal borné : réécrit dans le stockage à chaque étape
      /** Blocage rencontré et résolu : point bloquant, alternatives tentées, résolution retenue. Journalisé et remonté au rapport. */
      blocker: (point, tried, resolution) => {
        const b = { point: String(point).slice(0, 160), tried: String(tried || '').slice(0, 300), resolution: String(resolution || '').slice(0, 300), url: location.href, at: new Date().toISOString(), step: (run.plan && run.plan[run.index] && run.plan[run.index].label) || '' };
        run.blockers = (run.blockers || []).concat([b]).slice(-50);
        run.logs.push(new Date().toLocaleTimeString(self.qaLoc ? self.qaLoc() : undefined) + ' 🧭 Blocage : ' + b.point + ' → tentatives : ' + b.tried + ' → résolution : ' + b.resolution);
        render(run);
        learnFromBlocker(b);
      },
      isVisible: (el) => !!el && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden',
      async waitFor(sel, timeout = TIM_ELEMENT) {
        const t0 = Date.now();
        while (Date.now() - t0 < timeout) {
          const el = h.$$(sel).find(h.isVisible);
          if (el) return el;
          await h.sleep(200);
        }
        throw new Error('Timeout ' + timeout + 'ms : ' + sel);
      },
      async until(fn, timeout, msg) {
        const t0 = Date.now();
        while (Date.now() - t0 < timeout) { if (fn()) return; await h.sleep(200); }
        throw new Error(msg);
      },
      async findByText(tags, re, timeout = 3000) {
        const t0 = Date.now();
        while (true) {
          const hits = h.$$(tags).filter(e => !e.closest('#smoke-host, #qa-sel-host') && h.isVisible(e) && re.test((e.textContent || '').trim()));
          // Le plus précis : celui qui ne contient pas d'autre élément correspondant (sinon <div> racine = toute la page)
          const el = hits.find(e => !hits.some(o => o !== e && e.contains(o))) || hits[0];
          if (el) return el;
          if (Date.now() - t0 >= timeout) return null;
          await h.sleep(200);
        }
      },
      /** Élément cliquable par son libellé : exact puis contenu, sur le texte, la valeur, aria-label ou title. */
      async findClickable(cible, timeout = 5000) {
        const norm = (s) => String(s || '').replace(/\s+/g, ' ').trim().toLowerCase();
        const want = norm(cible);
        const SELC = 'a,button,[role="button"],[role="link"],[role="menuitem"],[role="tab"],input[type="submit"],input[type="button"],summary,label';
        const t0 = Date.now();
        while (true) {
          const els = h.$$(SELC).filter(e => !e.closest('#smoke-host, #qa-sel-host') && h.isVisible(e) && !e.disabled);
          const names = (e) => [e.innerText || e.textContent, e.value, e.getAttribute('aria-label'), e.getAttribute('title')].map(norm).filter(Boolean);
          const exact = els.filter(e => names(e).includes(want));
          const part = exact.length ? [] : els.filter(e => names(e).some(n => n.includes(want)));
          const pool = exact.length ? exact : part;
          const el = pool.find(e => !pool.some(o => o !== e && e.contains(o))) || pool[0];
          if (el) return el;
          if (Date.now() - t0 >= timeout) return null;
          await h.sleep(200);
        }
      },
      async highlight(el, label) {
        if (!el) return;
        el.scrollIntoView({ block: 'center', behavior: 'smooth' });
        await h.sleep(300);
        const r = el.getBoundingClientRect();
        const box = document.createElement('div');
        box.style.cssText = `position:fixed;left:${r.left - 4}px;top:${r.top - 4}px;width:${r.width + 8}px;height:${r.height + 8}px;border:3px solid #e31e24;border-radius:8px;background:#e31e2422;z-index:2147483646;pointer-events:none;transition:opacity .3s`;
        const tag = document.createElement('div');
        tag.textContent = label;
        tag.style.cssText = `position:absolute;top:-24px;left:-3px;background:#e31e24;color:#fff;font:600 12px system-ui;padding:2px 8px;border-radius:6px;white-space:nowrap`;
        box.appendChild(tag);
        document.documentElement.appendChild(box);
        h.log('• ' + label);
        await h.sleep(delay);
        box.style.opacity = '0';
        setTimeout(() => box.remove(), 300);
      },
      async click(el, label) {
        if (!el) throw new Error('Élément introuvable pour : ' + label);
        if (ex.actionDelay) await h.sleep(ex.actionDelay);
        await h.highlight(el, '🖱 ' + label);
        el.click();
        await h.sleep(300);
      },
      async type(el, text, label, secret = false) {
        if (ex.actionDelay) await h.sleep(ex.actionDelay);
        await h.highlight(el, '⌨ ' + label);
        el.focus();
        const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
        const setter = Object.getOwnPropertyDescriptor(proto, 'value').set;
        if (ex.clearBefore) { setter.call(el, ''); el.dispatchEvent(new Event('input', { bubbles: true })); }
        const charMs = ex.typeDelay ? ex.typeDelay : Math.max(30, delay / 15);
        for (const ch of text) {
          setter.call(el, el.value + ch); // compatible React (setter natif)
          el.dispatchEvent(new InputEvent('input', { bubbles: true, data: ch, inputType: 'insertText' }));
          await h.sleep(charMs);
        }
        el.dispatchEvent(new Event('change', { bubbles: true }));
        if (secret) run.logs[run.logs.length - 1] += ' (masqué)';
      },
      pressEnter(el) {
        for (const type of ['keydown', 'keypress', 'keyup']) {
          el.dispatchEvent(new KeyboardEvent(type, { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true }));
        }
        el.form?.requestSubmit?.();
      }
    };
    return h;
  }

  // ---------- Popins bloquantes : fermeture automatique (boutons « Fermer », « × », « Plus tard »…) et consignes apprises ----------
  const POP_SEL = '[role="dialog"], [aria-modal="true"], dialog[open], [class*="modal" i], [class*="popin" i], [class*="popup" i], [id*="popin" i], [id*="modal" i]';
  const CLOSE_TXT = /^(fermer|close|quitter|plus tard|non merci|pas maintenant|×|✕|x|refuser|tout refuser|continuer sans accepter)$/i;
  async function closePopins(h) {
    const { userRules = [] } = await chrome.storage.local.get('userRules').catch(() => ({}));
    const learned = (userRules || []).filter(r => r.type === 'popin' && (r.portee === 'tous' || r.portee === 'smoke')).map(r => String(r.texte || '').trim().toLowerCase());
    let closed = 0;
    for (let pass = 0; pass < 4; pass++) {
      const pops = [...document.querySelectorAll(POP_SEL)].filter(p => h.isVisible(p) && !p.closest('#smoke-host'));
      let hit = null;
      for (const pop of pops) {
        const cands = [...pop.querySelectorAll('button,[role=button],a,[aria-label],[title]')].filter(h.isVisible);
        hit = cands.find(b => {
          const label = (b.getAttribute('aria-label') || b.getAttribute('title') || b.textContent || '').trim();
          return CLOSE_TXT.test(label) || /^(fermer|close)\b/i.test(label) || learned.includes(label.toLowerCase());
        });
        if (hit) break;
      }
      if (!hit) break;
      h.log('Popin fermée : « ' + (hit.getAttribute('aria-label') || hit.textContent || '×').trim().slice(0, 40) + ' »');
      hit.click(); closed++;
      await h.sleep(500);
    }
    return closed;
  }

  /** Plan à jour depuis le popup (étapes repérées par leur identifiant). Renvoie le nouveau plan, ou null si rien ne change. */
  const planSig = (x) => JSON.stringify([x.uid, x.kind, x.id, x.cible, x.valeur, x.label, x.enabled !== false]);
  async function applyPlanUpdate(run, plan) {
    const { smokeSteps } = await chrome.storage.local.get('smokeSteps').catch(() => ({}));
    if (!Array.isArray(smokeSteps) || !plan[run.index] || !plan[run.index].uid) return null;
    const enabled = smokeSteps.filter(x => x && x.enabled !== false);
    const idx = enabled.findIndex(x => x.uid === plan[run.index].uid);
    if (idx < 0) return null;
    const next = enabled.slice(idx);
    const current = plan.slice(run.index);
    if (JSON.stringify(next.map(planSig)) === JSON.stringify(current.map(planSig))) return null;
    const fresh = next.map(x => ({ ...x, appliedAt: x.modifiedAt ? new Date().toISOString() : x.appliedAt }));
    return plan.slice(0, run.index).concat(fresh);
  }

  // ---------- Sélection et résultats → chat du Mécanicien ----------
  async function addToChatInbox(item) {
    const { chatInbox = [] } = await chrome.storage.local.get('chatInbox').catch(() => ({}));
    const list = (Array.isArray(chatInbox) ? chatInbox : []).concat([{ id: 'I-' + Date.now().toString(36), at: new Date().toISOString(), ...item, text: String(item.text || '').slice(0, 20000) }]).slice(-50);
    await chrome.storage.local.set({ chatInbox: list });
  }
  let selHost = null;
  const hideSel = () => { if (selHost) { selHost.remove(); selHost = null; } };
  function showSel(rect, text) {
    hideSel();
    const host = document.createElement('div');
    host.id = 'qa-sel-host';
    host.style.cssText = 'position:fixed;z-index:2147483647;left:' + Math.max(8, Math.round(rect.left)) + 'px;top:' + Math.max(8, Math.round(rect.top - 40)) + 'px';
    const root = host.attachShadow({ mode: 'open' });
    root.innerHTML = '<style>button{font:600 12px system-ui,sans-serif;background:#7c3aed;color:#fff;border:0;border-radius:16px;padding:6px 12px;box-shadow:0 4px 12px #0005;cursor:pointer}</style><button id="b">💬 Ajouter au chat</button>';
    root.getElementById('b').onclick = async () => {
      await addToChatInbox({ kind: 'selection', title: document.title || location.hostname, url: location.href, text });
      const b = root.getElementById('b'); b.textContent = '✔ Ajouté au chat';
      setTimeout(hideSel, 900);
    };
    document.documentElement.appendChild(host); selHost = host;
  }
  document.addEventListener('mouseup', (e) => {
    if (!panel) return; // sélection vers le chat : active quand le panneau Smoke est affiché
    if (e.composedPath().some(n => n.id === 'smoke-host' || n.id === 'qa-sel-host')) return;
    setTimeout(() => {
      const sel = window.getSelection(); const txt = sel ? sel.toString().trim() : '';
      if (txt.length < 3 || !sel.rangeCount) { hideSel(); return; }
      showSel(sel.getRangeAt(0).getBoundingClientRect(), txt);
    }, 10);
  }, true);

  // ---------- Boucle d'exécution ----------
  let busy = false, myTabId = null;
  async function tick() {
    if (busy) return;
    busy = true; // posé avant le premier await : deux déclencheurs simultanés ne jouent jamais la même étape deux fois
    try { await tickInner(); }
    catch (e) {
      // Erreur hors étape (contexte, stockage…) : le parcours s'arrête proprement au lieu de rester figé « en cours »
      try {
        const { smokeRun: r } = await store.get();
        if (r && r.status === 'running' && r.tabId === myTabId) {
          const ctl = await readCtl();
          if (e && e.message === '__ctl__' && !ctl.stop) { setTimeout(tick, 300); return; }
          if (ctl.stop) { r.status = 'stopped'; r.verdict = 'ARRÊTÉ'; }
          else { r.results[r.index] = { status: 'fail', error: 'Erreur du runner : ' + (e && e.message), url: location.href }; r.status = 'done'; r.verdict = 'FAIL'; }
          r.finishedAt = new Date().toISOString(); r.logs.push(new Date().toLocaleTimeString(self.qaLoc ? self.qaLoc() : undefined) + ' ' + (ctl.stop ? '⏹ Parcours arrêté par la testeuse' : 'ERREUR : ' + (e && e.message)));
          delete r.inFlight; await setCtl({ stop: false, pause: false, skip: false });
          await store.set(r); render(r);
        }
      } catch (_) { /* contexte invalidé (extension rechargée) */ }
    } finally { busy = false; }
  }
  /** Étapes dont l'effet est un changement de page : si la page change pendant l'étape, elle est réussie (sinon elle serait rejouée sur la nouvelle page). */
  const NAV_FIXED = { pdp: {}, search: {}, login: { verify: true } };
  function inFlightOf(item) {
    if (!item) return null;
    if (item.kind === 'click' || item.kind === 'navigate') return { autoPass: true };
    if (item.kind === 'fixed' && NAV_FIXED[item.id]) return { autoPass: true, verify: !!NAV_FIXED[item.id].verify };
    return { autoPass: false };
  }
  async function tickInner() {
    if (myTabId === null) myTabId = await chrome.runtime.sendMessage({ type: 'whoami' });
    const { smokeRun: run, creds = {} } = await store.get();
    if (!run || run.tabId !== myTabId) return; // seul l'onglet piloté exécute
    if (run.status !== 'running') { await mountPanel(run); render(run); return; }
    await mountPanel(run);
    // Vitesse et profil de connexion relus à chaque tour : le réglage d’Options s’applique pendant le parcours
    const SPEED_MS = { demo: 800, normal: 250, rapide: 0 };
    const liveExec = (await chrome.storage.local.get('execCfg')).execCfg || {};
    const profId = run.loginProfileId || liveExec.loginProfileDefault || '';
    const prof = (Array.isArray(liveExec.loginProfiles) && profId) ? liveExec.loginProfiles.find(p => p.id === profId) || null : null;
    const cfg = { ...run.cfg, email: (prof && prof.email) || creds.email, password: (prof && prof.password) || creds.password, exec: await readExecOpts(),
      loginMode: prof ? (prof.mode || 'email') : 'email', loginPage: prof ? (prof.page || '') : '' };
    if (liveExec.speed && SPEED_MS[liveExec.speed] != null) cfg.slowMo = SPEED_MS[liveExec.speed];
    const h = makeHelpers(run, cfg);
    h.guardCfg = await readLoginGuardCfg();
    h.guardCfg.loginMode = cfg.loginMode; h.guardCfg.loginPage = cfg.loginPage;
    let plan = planOf(run);

    // Étape interrompue par un changement de page (clic sur un lien, navigation, envoi du formulaire de connexion)
    if (run.inFlight) {
      const f = run.inFlight; delete run.inFlight;
      if (f.index === run.index && f.page !== PAGE_ID && f.autoPass && plan[run.index]) {
        run.results[run.index] = { status: 'pass', ms: Math.max(0, Date.now() - f.at) };
        h.log('↪ « ' + plan[run.index].label + ' » : la page a changé, étape réussie');
        run.index++; run.retries = 0; run.attempt = 0;
        if (f.verify) run.pendingVerify = true;
        await store.set(run); render(run);
      }
    }

    // Vérification différée d'une étape qui a navigué (ex. login)
    if (run.pendingVerify) {
      const step = resolveStep(plan[run.index - 1] || {});
      await rawSleep(1500);
      let ok = step.id === 'login' ? !!document.querySelector(window.__SMOKE__.SEL.accountAuth) : true;
      // Connexion Google / Apple : la testeuse termine la connexion ; on attend la confirmation du compte
      if (!ok && step.id === 'login' && h.guardCfg && h.guardCfg.loginMode !== 'email') {
        const max = (h.guardCfg.loginWaitSec || 180) * 1000, t0 = Date.now();
        h.log('⏳ Connexion ' + (h.guardCfg.loginMode === 'google' ? 'Google' : 'Apple') + ' : termine la connexion dans la page (attente max ' + Math.round(max / 1000) + ' s)');
        while (Date.now() - t0 < max && !document.querySelector(window.__SMOKE__.SEL.accountAuth)) { await rawSleep(1000); if ((await readCtl()).stop) break; }
        ok = !!document.querySelector(window.__SMOKE__.SEL.accountAuth);
      }
      if (!ok) { run.results[run.index - 1] = { status: 'fail', error: 'Connexion non confirmée' }; run.status = 'done'; }
      run.pendingVerify = false;
    }

    // Vider le panier (Options → Données d’exécution) : seulement sur une page panier, sinon signalé dans le journal
    if (cfg.emptyCart && !run.cartDone) {
      run.cartDone = true;
      if (/panier|cart|basket/i.test(location.pathname)) {
        const btn = await h.findByText('button,a,[role="button"]', /vider|supprimer tout|tout supprimer/i, 3000).catch(() => null);
        if (btn) { await h.click(btn, 'Vider le panier'); await h.sleep(800); } else h.log('Vider le panier : aucun bouton trouvé sur cette page');
      } else h.log('Vider le panier demandé : ouvre la page panier (ou ajoute une étape « Aller à » /panier) avant le parcours');
    }

    while (run.status === 'running' && run.index < plan.length) {
      // Commandes du panneau, lues à chaque frontière d’étape
      let ctl = await readCtl();
      if (ctl.stop) { run.status = 'stopped'; run.paused = false; break; }
      if (ctl.skip) {
        await setCtl({ skip: false });
        h.log('⏭ Étape passée : « ' + plan[run.index].label + ' »');
        run.results[run.index] = { status: 'skipped' }; run.index++; run.retries = 0; run.attempt = 0;
        await store.set(run); render(run); continue;
      }
      if (ctl.pause) {
        run.paused = true; h.log('⏸ Pause : aucune action sur la page'); await store.set(run); render(run);
        while (true) { await rawSleep(400); ctl = await readCtl(); if (ctl.stop || ctl.skip || !ctl.pause) break; }
        run.paused = false; h.log('▶ Reprise'); await store.set(run); render(run); continue;
      }
      // MAJ en direct : le plan modifié dans le popup est repris à partir de l’étape suivante
      const up = await applyPlanUpdate(run, plan);
      if (up) { plan = up; run.plan = plan; h.log('🔄 MAJ du parcours appliquée : ' + (plan.length - run.index) + ' étape(s) restante(s) à jour'); await store.set(run); render(run); continue; }
      const step = resolveStep(plan[run.index]);
      run.retries = run.retries || 0;
      render(run);
      await store.set(run);
      const t0 = performance.now();
      const fl = inFlightOf(plan[run.index]);
      run.inFlight = { index: run.index, page: PAGE_ID, at: Date.now(), ...fl };
      await store.set(run);
      const autoClose = run.cfg.closePopins !== false;
      try {
        if (autoClose) await closePopins(h);
        let res;
        try { res = (await step.run(h)) || {}; }
        catch (e1) {
          // Une popin a pu bloquer l’étape : on la ferme puis on retente une fois
          if (!autoClose || !(await closePopins(h))) throw e1;
          h.log('Étape reprise après fermeture de popin');
          res = (await step.run(h)) || {};
        }
        if (res.navigates && res.retrySame) {
          delete run.inFlight; // l'étape doit être rejouée sur la nouvelle page
          if (++run.retries > 3) throw new Error('Trop de reprises sur cette étape');
          await store.set(run); busy = false; setTimeout(tick, 4000); return;
        }
        delete run.inFlight;
        run.results[run.index] = { status: res.skipped ? 'skipped' : 'pass', ms: Math.round(performance.now() - t0) };
        run.index++; run.retries = 0; run.attempt = 0;
        if (res.verify) run.pendingVerify = true;
        if (res.navigates) {
          await store.set(run); render(run); busy = false;
          setTimeout(tick, 4000); // filet si la navigation SPA ne change pas l'URL
          return;
        }
      } catch (e) {
        delete run.inFlight;
        if (e && e.message === '__ctl__') continue; // Stop / Passer demandé pendant l'étape : traité en haut de boucle
        // Reprises automatiques de l'étape (Options → Données d'exécution) avant d'échouer
        if ((run.attempt || 0) < cfg.exec.stepRetries) {
          run.attempt = (run.attempt || 0) + 1;
          h.log('↻ Reprise de l’étape (' + run.attempt + '/' + cfg.exec.stepRetries + ') : ' + e.message);
          await store.set(run); busy = false; setTimeout(tick, 1500); return;
        }
        run.attempt = 0;
        run.results[run.index] = { status: 'fail', error: e.message, ms: Math.round(performance.now() - t0), url: location.href };
        h.log('ERREUR : ' + e.message);
        run.status = 'done';
      }
    }
    if (run.status === 'running') run.status = 'done';
    delete run.inFlight;
    run.finishedAt = new Date().toISOString();
    const failed = run.results.some(r => r && r.status === 'fail');
    if (run.status === 'stopped') { h.log('⏹ Parcours arrêté par la testeuse'); run.verdict = 'ARRÊTÉ'; }
    else { h.log(failed ? '❌ Parcours en ÉCHEC' : '✅ Parcours OK'); run.verdict = failed ? 'FAIL' : 'PASS'; }
    await setCtl({ stop: false, pause: false, skip: false });
    await store.set(run);
    render(run);
    busy = false;
  }

  chrome.storage.onChanged.addListener((c) => { if (c[KEY]?.newValue?.status === 'running' && !busy) tick(); });
  // SPA : relance si l'URL change sans rechargement
  let lastUrl = location.href;
  setInterval(() => { if (location.href !== lastUrl) { lastUrl = location.href; tick(); } }, 500);
  tick();
})();
