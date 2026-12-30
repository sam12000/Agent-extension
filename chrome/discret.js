// 🫥 Mode discret — pendant une exécution lancée depuis le panneau latéral, l'agent passe dans une mini-fenêtre (étape en cours + Arrêter) :
// le panneau se ferme, la page testée garde toute sa largeur (rendu responsive réel). La fenêtre s'agrandit seule à la fin de l'exécution,
// ou dès que l'agent attend quelque chose de toi (confirmation, CAPTCHA, question). Choix : Options → Exécution → « Affichage pendant l'exécution ».
// Chrome / Edge seulement (fermeture du panneau : chrome.sidePanel.close). Sans cette API, le panneau reste affiché comme avant.
const DISC = { mini: new URLSearchParams(location.search).get('mini') === '1', raises: 0, t0: 0 };
const DISC_KEY = 'qaDiscretJob';
const discCan = () => !!(chrome.sidePanel && (typeof chrome.sidePanel.close === 'function' || typeof chrome.sidePanel.setOptions === 'function') && chrome.windows && chrome.windows.create);
const discBg = (m) => new Promise((res) => { try { chrome.runtime.sendMessage(m, (r) => { void chrome.runtime.lastError; res(r || { ok: false }); }); } catch (_) { res({ ok: false }); } });
// Le mode « mini-fenêtre d'exécution » est remplacé par la fenêtre flottante redimensionnable (icône 🫥) : l'exécution reste dans la fenêtre où elle est lancée.
async function discView() { return 'panel'; }

/** Propose le choix (une fois par lancement, ou jamais si « retenir »). Renvoie 'discret', 'panel' ou null (arrêt demandé). */
function discAsk() {
  return new Promise((resolve) => {
    const el = add('bot', `<b>🫥 Mode discret pendant l’exécution ?</b>
      <div class="meta">Le panneau se ferme : la page testée garde toute sa largeur et l’agent continue dans une petite fenêtre (étape en cours + Arrêter). Elle s’agrandit à la fin, ou dès que l’agent attend une action de ta part.</div>
      <label style="display:flex;gap:6px;font-weight:400"><input type="checkbox" data-dr style="width:auto"> Retenir mon choix (modifiable dans Options → Exécution)</label>
      <div class="acts"><button class="primary" data-dc="discret">🫥 Mode discret</button><button data-dc="panel">Garder le panneau</button></div>`, true);
    const off = (typeof onStopRelease === 'function') ? onStopRelease(() => { el.querySelector('.acts')?.remove(); resolve(null); }) : () => {};
    el.querySelectorAll('[data-dc]').forEach((b) => { b.onclick = async () => {
      const c = b.dataset.dc; off();
      if (el.querySelector('[data-dr]').checked) { try { const { execCfg = {} } = await chrome.storage.local.get('execCfg'); await chrome.storage.local.set({ execCfg: { ...execCfg, view: c } }); } catch (_) { /* stockage */ } }
      el.querySelector('.acts')?.remove(); resolve(c);
    }; });
  });
}

/** Appelée au début de runCampaign : true = l'exécution est confiée à la mini-fenêtre (le panneau ne la lance pas). */
async function discretRedirect(cases, meta, kind) {
  try {
    if (DISC.mini || (typeof AUTO_RUN !== 'undefined' && AUTO_RUN) || (typeof FORCED_TAB !== 'undefined' && FORCED_TAB) || !discCan()) return false;
    let v = await discView(); if (v === 'panel') return false;
    if (v === 'ask') { v = await discAsk(); if (v !== 'discret') return false; }
    const tab = await getTab(); if (!tab || !/^https?:/i.test(tab.url || '')) return false;
    let job;
    try { job = JSON.parse(JSON.stringify({ kind: kind === 'plan' ? 'plan' : 'campaign', tabId: tab.id, at: Date.now(), cases, meta: meta || {}, suite: typeof lastSuite !== 'undefined' ? lastSuite : null, payRun: !!($('payRun') && $('payRun').checked) })); }
    catch (_) { return false; } // état non transmissible : on reste dans le panneau
    await chrome.storage.local.set({ [DISC_KEY + tab.id]: job });
    const r = await discBg({ type: 'disc:open', tabId: tab.id });
    if (!r.ok) { await chrome.storage.local.remove(DISC_KEY + tab.id); return false; }
    add('sys', '🫥 Mode discret : l’agent continue dans une mini-fenêtre ; le panneau se ferme. Cette fenêtre s’agrandira à la fin ou si l’agent attend une action de ta part.');
    setTimeout(() => { discBg({ type: 'disc:hidepanel', tabId: tab.id, windowId: tab.windowId }); }, 400); // fermeture du panneau côté service worker (close() ou, à défaut, désactivation pour cet onglet)
    return true;
  } catch (_) { return false; }
}

// ---------- Côté mini-fenêtre ----------
function discHud() {
  if (document.getElementById('discHud')) return;
  const st = document.createElement('style');
  st.textContent = `body.disc-mini > *:not(#discHud):not(script):not(style):not(link){display:none !important}
  body.disc-mini{margin:0;padding:0;overflow:hidden}
  #discHud{display:none;font:13px system-ui,sans-serif;padding:8px 10px;background:#1f1f24;color:#fff;box-sizing:border-box;height:100vh;flex-direction:column;gap:6px}
  body.disc-mini #discHud{display:flex}
  #discHud .dh-top{display:flex;align-items:center;gap:8px}#discHud .dh-top b{flex:1}
  #discHud .dh-msg{flex:1;overflow:hidden;line-height:1.35;font-size:12px;display:flex;flex-direction:column;justify-content:flex-end;gap:2px}
  #discHud .dh-msg div{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}#discHud .dh-msg .old{opacity:.55}#discHud .dh-msg .last{opacity:1;font-weight:600}#discHud .dh-msg .err{color:#fca5a5}
  #discHud button{border:0;border-radius:7px;padding:5px 10px;font-weight:700;cursor:pointer;font-size:12.5px}
  #discHud .dh-stop{background:#dc2626;color:#fff}#discHud .dh-big{background:#fff;color:#1f1f24}`;
  document.head.appendChild(st);
  const d = document.createElement('div'); d.id = 'discHud'; d.setAttribute('role', 'status'); d.setAttribute('aria-live', 'polite');
  d.innerHTML = '<div class="dh-top"><b>🫥 QA007 — exécution en cours</b><span class="dh-time">0:00</span><button type="button" class="dh-big" data-d="big" title="Agrandir la fenêtre">⤢</button></div><div class="dh-msg">Démarrage…</div><div><button type="button" class="dh-stop" data-d="stop">⏹ Arrêter</button></div>';
  document.body.prepend(d);
  d.addEventListener('click', (e) => { const b = e.target.closest('[data-d]'); if (!b) return; if (b.dataset.d === 'stop') { const s = document.getElementById('stop'); if (s) s.click(); } else discretExpand('manuel'); });
  DISC.t0 = Date.now();
  DISC.timer = setInterval(() => { const s = Math.floor((Date.now() - DISC.t0) / 1000); const t = d.querySelector('.dh-time'); if (t) t.textContent = Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); }, 1000);
}
function discHudMsg(text, err) {
  const m = document.querySelector('#discHud .dh-msg'); if (!m || !text) return;
  (DISC.log = DISC.log || []).push({ t: text.slice(0, 160), e: !!err }); if (DISC.log.length > 4) DISC.log.shift();
  m.textContent = ''; DISC.log.forEach((x, i) => { const d = document.createElement('div'); d.textContent = x.t; d.className = (x.e ? 'err ' : '') + (i === DISC.log.length - 1 ? 'last' : 'old'); m.appendChild(d); });
}
async function discretExpand(why) {
  if (!DISC.mini || !document.body.classList.contains('disc-mini')) return;
  document.body.classList.remove('disc-mini'); clearInterval(DISC.timer);
  try { document.title = '✅ QA007'; } catch (_) { /* titre */ }
  await discBg({ type: 'disc:size', tabId: FORCED_TAB, mode: 'full', why });
}
/** Message ajouté au fil pendant que la fenêtre est réduite : on le résume ; s'il attend une réponse de la testeuse, on s'agrandit. */
function discOnMsg(cls, el) {
  if (!el) return;
  if (el.querySelector && el.querySelector('.acts button[data-a]')) { discretExpand('action'); return; }
  const t = (el.innerText || el.textContent || '').trim().replace(/\s+/g, ' ');
  if (t && !/\buser\b/.test(cls)) discHudMsg(t, /\berr\b/.test(cls));
}
async function discretBoot() {
  if (!DISC.mini || typeof FORCED_TAB === 'undefined' || !FORCED_TAB) return;
  document.body.classList.add('disc-mini'); discHud();
  if (!DISC.wrapped) {
    DISC.wrapped = true;
    const _add = add; add = function (cls, html, isHtml) { const el = _add.apply(this, arguments); try { if (document.body.classList.contains('disc-mini')) discOnMsg(cls, el); } catch (_) { /* HUD */ } return el; };
    ['panelConfirm', 'panelPrompt'].forEach((n) => { const f = window[n]; if (typeof f === 'function') window[n] = function () { discretExpand('dialogue'); return f.apply(this, arguments); }; });
    document.addEventListener('visibilitychange', () => { if (document.hidden && document.body.classList.contains('disc-mini') && DISC.raises < 3) { DISC.raises++; discBg({ type: 'disc:raise', tabId: FORCED_TAB }); } });
  }
  const k = DISC_KEY + FORCED_TAB; let job = null;
  try { job = (await chrome.storage.local.get(k))[k]; } catch (_) { /* stockage */ }
  if (!job || Date.now() - job.at > 120000) { try { await chrome.storage.local.remove(k); } catch (_) { /* stockage */ } discretExpand('idle'); return; }
  try { await chrome.storage.local.remove(k); } catch (_) { /* stockage */ }
  try { if (job.suite && typeof lastSuite !== 'undefined') lastSuite = job.suite; if (job.payRun && $('payRun')) $('payRun').checked = true; } catch (_) { /* état facultatif */ }
  try {
    if (typeof lastSuite !== 'undefined' && !lastSuite) { let ag = null; try { ag = await getActiveAgent(); } catch (_) { /* agent par défaut */ } lastSuite = { stories: [], testCases: job.cases || [], agent: ag ? { id: ag.id, name: ag.name, icon: ag.icon, kind: ag.kind } : null }; }
    if (job.kind === 'plan' && job.cases && job.cases[0]) await execute(job.cases[0], renderPlan(job.cases[0], false));
    else await runCampaign(job.cases || [], job.meta || {});
  }
  catch (e) { add('err', 'Exécution interrompue : ' + String((e && e.message) || e)); }
  finally { discretExpand('fin'); }
}
if (DISC.mini) setTimeout(discretBoot, 1800);

// ---------- Bouton d'en-tête : activer / désactiver le mode discret (à côté de QA-ALM) ----------
(function () {
  const ICON = '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.5-6.5 10-6.5S22 12 22 12s-3.5 6.5-10 6.5S2 12 2 12z"/><circle cx="12" cy="12" r="2.6"/><path d="M4 4l16 16"/></svg>';
  const btn = document.getElementById('discBtn'); if (!btn || DISC.mini) return;
  if (!discCan()) return; // Firefox / navigateur sans fermeture du panneau : le bouton reste masqué
  btn.hidden = false; btn.innerHTML = ICON;
  const T = (s) => (typeof qaT === 'function' ? qaT(s) : s);
  // 🪟 Une seule action : réduire TOUT l'agent (tous les modules) en fenêtre flottante que l'on redimensionne et déplace à volonté ; recliquer la réintègre au panneau latéral.
  const FLOAT = { is: false };
  const paintF = () => {
    btn.setAttribute('aria-pressed', FLOAT.is ? 'true' : 'false');
    btn.title = T(FLOAT.is ? 'Fenêtre flottante : cliquer pour réintégrer l’agent dans le panneau latéral' : 'Réduire l’agent en fenêtre flottante redimensionnable (tous les modules) ; le site garde toute sa largeur');
    btn.setAttribute('aria-label', T(FLOAT.is ? 'Réintégrer l’agent dans le panneau' : 'Fenêtre flottante'));
  };
  try { chrome.windows.getCurrent((w) => { void chrome.runtime.lastError; FLOAT.is = !!(w && w.type === 'popup' && typeof FORCED_TAB !== 'undefined' && FORCED_TAB); paintF(); if (FLOAT.is) discBg({ type: 'disc:ready', tabId: FORCED_TAB }); }); } catch (_) { /* fenêtre inconnue */ }
  paintF();
  btn.onclick = async () => {
    btn.disabled = true; setTimeout(() => { btn.disabled = false; }, 1500);
    if (FLOAT.is) { // réintégration : on rouvre le panneau (geste utilisateur nécessaire) puis on ferme la fenêtre flottante
      const tabId = FORCED_TAB;
      try { await chrome.sidePanel.setOptions({ tabId, path: 'sidepanel.html', enabled: true }); await chrome.sidePanel.open({ tabId }); } catch (_) { /* le panneau se rouvre via l'icône de l'extension */ }
      await discBg({ type: 'disc:close', tabId }); return;
    }
    const tab = await getTab(); if (!tab) return;
    const r = await discBg({ type: 'disc:detach', tabId: tab.id });
    if (!r.ok) add('err', '🪟 Fenêtre flottante impossible sur ce navigateur ou cet onglet (fenêtres popup indisponibles).');
    else if (r.panelKept) add('err', '🪟 La fenêtre flottante ne s’est pas chargée : le panneau reste ouvert.');
  };
  document.addEventListener('qa-lang', paintF);
})();
