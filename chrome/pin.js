// 📌 Épingler l'agent à un onglet : le panneau garde la session de cet onglet et l'agent y travaille (analyse, génération, exécution)
// même quand la testeuse regarde un autre onglet. Option Chrome / Edge : afficher le panneau seulement sur l'onglet épinglé.
// Stockage : chrome.storage.local.panelPin = { tabId, winId, title, url, only, at } (partagé avec le popup ; levé à la fermeture de l'onglet).

async function pinLoad() {
  let pin = null;
  try { ({ panelPin: pin } = await chrome.storage.local.get('panelPin')); } catch (_) { pin = null; }
  if (pin && pin.tabId != null) { try { const t = await chrome.tabs.get(pin.tabId); pin.title = t.title || pin.title; pin.url = t.url || pin.url; } catch (_) { pin = null; try { await chrome.storage.local.remove('panelPin'); } catch (__) { /* stockage */ } } }
  const before = PIN.tabId;
  PIN.tabId = pin ? pin.tabId : null; PIN.only = !!(pin && pin.only); PIN.title = pin ? pin.title || '' : '';
  if (PIN.tabId != null && PIN.tabId !== before && typeof switchSession === 'function') switchSession(PIN.tabId, true);
  if (PIN.tabId == null && before != null) {
    // Désépinglé : le panneau reprend la session de l'onglet regardé
    try { const [a] = await chrome.tabs.query({ active: true, lastFocusedWindow: true }); if (a && typeof switchSession === 'function') { if (typeof run !== 'undefined' && run) pendingTab = a.id; else switchSession(a.id, true); } } catch (_) { /* onglet inconnu */ }
  }
  pinDraw();
  return PIN;
}

async function pinSet(tab, only = false) {
  if (typeof run !== 'undefined' && run && tab && run.tabId !== tab.id) { add('err', 'Une exécution est en cours sur un autre onglet : épingle après son arrêt.'); return; }
  if (!tab || !/^(https?|file):/i.test(tab.url || '')) { add('err', '📌 Onglet non épinglable (page interne du navigateur) : ouvre la page du site à tester.'); return; }
  await chrome.storage.local.set({ panelPin: { tabId: tab.id, winId: tab.windowId, title: tab.title || '', url: tab.url || '', only: !!only, at: Date.now() } });
  await pinLoad();
  add('sys', `📌 Agent épinglé à « ${esc(String(tab.title || tab.url).slice(0, 60))} » : il travaille sur cet onglet même si tu en regardes un autre.`);
}
async function pinClear(silent = false) {
  await chrome.storage.local.remove('panelPin');
  await pinLoad();
  if (!silent) add('sys', '📌 Agent désépinglé : il suit de nouveau l’onglet regardé.');
}

async function pinDraw() {
  const btn = document.getElementById('pinBtn');
  if (btn) { btn.style.background = PIN.tabId != null ? '#ede9fe' : ''; btn.style.borderRadius = '6px'; btn.title = PIN.tabId != null ? `📌 Épinglé à « ${PIN.title} » — clic : désépingler` : '📌 Épingler l’agent à l’onglet actif : il continue d’y travailler même si tu regardes un autre onglet'; }
  let bar = document.getElementById('pinBar');
  if (PIN.tabId == null) { if (bar) bar.hidden = true; return; }
  if (!bar) {
    bar = document.createElement('div'); bar.id = 'pinBar';
    bar.style.cssText = 'background:#f5f3ff;border-bottom:1px solid #c4b5fd;color:#4c1d95;padding:4px 10px;font-size:12px;display:flex;gap:6px;align-items:center;flex-wrap:wrap';
    const msgs = document.getElementById('msgs'); msgs.parentNode.insertBefore(bar, msgs);
    bar.addEventListener('click', onPinBarClick);
    bar.addEventListener('change', async (e) => {
      if (!e.target.matches('[data-pin=only]')) return;
      const { panelPin } = await chrome.storage.local.get('panelPin'); if (!panelPin) return;
      await chrome.storage.local.set({ panelPin: { ...panelPin, only: e.target.checked } });
      add('sys', e.target.checked ? '📌 Panneau affiché seulement sur l’onglet épinglé (il disparaît sur les autres onglets et revient sur celui-ci ; Chrome peut recharger le panneau une fois).' : '📌 Panneau de nouveau affiché sur tous les onglets.');
    });
  }
  let active = null; try { [active] = await chrome.tabs.query({ active: true, lastFocusedWindow: true }); } catch (_) { /* inconnu */ }
  const here = active && active.id === PIN.tabId;
  const canOnly = !!(chrome.sidePanel && chrome.sidePanel.setOptions);
  const btn2 = 'border:1px solid #a78bfa;background:#fff;border-radius:6px;padding:2px 7px;cursor:pointer;font-size:12px';
  bar.innerHTML = `<span>📌 Épinglé à <b>« ${esc(String(PIN.title || 'onglet').slice(0, 45))} »</b>${here ? ' (onglet affiché)' : ' — l’agent y travaille ; <b>cet onglet-ci n’a pas d’agent</b> tant que l’épinglage est actif (« 📌 Épingler celui-ci » ou « ✕ Désépingler » pour le retrouver). <b>Pas de capture d’écran</b> tant que l’onglet épinglé n’est pas affiché (« ↩ Aller à l’onglet épinglé »)'}${PIN.only ? ' · panneau masqué sur les autres onglets' : ''}</span>`
    + `<button type="button" data-pin="go" style="${btn2}" ${here ? 'disabled' : ''}>↩ Aller à l’onglet épinglé</button>`
    + `<button type="button" data-pin="here" style="${btn2}" ${here || !active ? 'disabled' : ''} title="Épingler l’agent à l’onglet que tu regardes">📌 Épingler celui-ci</button>`
    + (canOnly ? `<label style="display:flex;gap:4px;align-items:center" title="Chrome / Edge : le panneau n’apparaît que sur l’onglet épinglé"><input type="checkbox" data-pin="only" ${PIN.only ? 'checked' : ''}> panneau seulement sur cet onglet</label>` : '')
    + `<button type="button" data-pin="off" style="${btn2}">✕ Désépingler</button>`;
  bar.hidden = false;
}
async function onPinBarClick(e) {
  const b = e.target.closest('button[data-pin]'); if (!b) return;
  const k = b.dataset.pin;
  if (k === 'off') return pinClear();
  if (k === 'go') { try { const t = await chrome.tabs.get(PIN.tabId); await chrome.tabs.update(t.id, { active: true }); if (chrome.windows && chrome.windows.update) await chrome.windows.update(t.windowId, { focused: true }).catch(() => {}); } catch (_) { add('err', 'L’onglet épinglé a été fermé.'); pinClear(true); } return; }
  if (k === 'here') { const [a] = await chrome.tabs.query({ active: true, lastFocusedWindow: true }); return pinSet(a, PIN.only); }
}

const _pinBtn = document.getElementById('pinBtn');
if (_pinBtn && !FORCED_TAB) {
  _pinBtn.addEventListener('click', async () => {
    if (PIN.tabId != null) return pinClear();
    const [a] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    return pinSet(a, false);
  });
  if (typeof moduleOn === 'function') moduleOn('pin').then(on => { if (!on) _pinBtn.style.display = 'none'; });
} else if (_pinBtn) _pinBtn.style.display = 'none'; // panneau d'exécution d'un scénario : déjà lié à son onglet
chrome.storage.onChanged.addListener((c, area) => { if (area === 'local' && c.panelPin) pinLoad(); });
if (chrome.tabs) {
  chrome.tabs.onActivated.addListener(() => { if (PIN.tabId != null) pinDraw(); });
  chrome.tabs.onUpdated.addListener((id, info) => { if (id === PIN.tabId && (info.title || info.url)) { PIN.title = info.title || PIN.title; pinDraw(); } });
  chrome.tabs.onRemoved.addListener((id) => { if (id === PIN.tabId) { PIN.tabId = null; pinClear(true).then(() => add('sys', '📌 L’onglet épinglé a été fermé : agent désépinglé.')); } });
}
if (!FORCED_TAB) pinLoad();
