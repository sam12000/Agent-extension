// 🫥 Mode discret — fenêtres de l'agent (service worker). La mini-fenêtre est une fenêtre « popup » du navigateur qui porte la même page que le panneau
// (sidepanel.html?tab=…&mini=1). Elle se place en bas à droite de la fenêtre du site, puis s'agrandit à la fin ou quand l'agent attend une action.
(function () {
  const g = self, KEY = 'qaDiscWins';
  const store = () => (chrome.storage.session || chrome.storage.local);
  const load = async () => { try { return (await store().get(KEY))[KEY] || {}; } catch (_) { return {}; } };
  const save = async (m) => { try { await store().set({ [KEY]: m }); } catch (_) { /* session indisponible */ } };
  const MINI = { w: 420, h: 230 }, FULL = { w: 560, h: 820 }, DETACH = { w: 460, h: 780 }, BKEY = 'qaFloatBounds', READY = {};
  async function geom(tabId, size) {
    const tab = await chrome.tabs.get(tabId); const win = await chrome.windows.get(tab.windowId);
    const L = win.left || 0, T = win.top || 0, W = win.width || 1200, H = win.height || 800;
    const w = Math.min(size.w, Math.max(320, W - 40)), h = Math.min(size.h, Math.max(160, H - 40));
    return { left: Math.max(0, L + W - w - 16), top: Math.max(0, T + H - h - 16), width: w, height: h };
  }
  // Fermeture du panneau latéral : close() (Chrome 141+), sinon désactivation du panneau pour l'onglet (setOptions), rétablie à la fin.
  const OFF = 'qaDiscPanelOff';
  async function offList() { try { return (await store().get(OFF))[OFF] || []; } catch (_) { return []; } }
  async function hidePanel(tabId, windowId) {
    const sp = chrome.sidePanel; if (!sp) return { ok: false };
    try { if (typeof sp.close === 'function') { await sp.close({ tabId }); return { ok: true, how: 'close' }; } } catch (_) { /* repli */ }
    try { await sp.setOptions({ tabId, enabled: false }); const l = await offList(); if (!l.includes(tabId)) l.push(tabId); await store().set({ [OFF]: l }); return { ok: true, how: 'disable' }; } catch (e) { return { ok: false, error: String((e && e.message) || e) }; }
  }
  async function showPanel(tabId) {
    const sp = chrome.sidePanel; if (!sp || !sp.setOptions) return { ok: false };
    const l = await offList(); if (!l.includes(tabId)) return { ok: true, how: 'noop' };
    try {
      const pin = (typeof panelPin !== 'undefined') ? panelPin : null; // épinglage « seul » : ne pas rouvrir un onglet qui doit rester sans panneau
      if (pin && pin.only && pin.tabId !== tabId) await sp.setOptions({ tabId, path: 'sidepanel.html', enabled: false }); else await sp.setOptions({ tabId, path: 'sidepanel.html', enabled: true });
      await store().set({ [OFF]: l.filter((x) => x !== tabId) }); return { ok: true, how: 'enable' };
    } catch (e) { return { ok: false, error: String((e && e.message) || e) }; }
  }
  g.qaDiscMsg = async function (msg) {
    try {
      if (!chrome.windows || !chrome.windows.create) return { ok: false };
      const m = await load();
      if (msg.type === 'disc:open') {
        const geo = await geom(msg.tabId, MINI);
        const url = chrome.runtime.getURL(`sidepanel.html?tab=${msg.tabId}&mini=1`);
        const w = await chrome.windows.create({ url, type: 'popup', focused: true, ...geo });
        m[msg.tabId] = w.id; await save(m); return { ok: true, windowId: w.id };
      }
      if (msg.type === 'disc:detach') { // 🪟 Réduire l'agent en fenêtre flottante REDIMENSIONNABLE (même page que le panneau) ; taille et position mémorisées
        if (m[msg.tabId]) { try { await chrome.windows.update(m[msg.tabId], { focused: true, drawAttention: true }); return { ok: true, windowId: m[msg.tabId], already: true }; } catch (_) { delete m[msg.tabId]; } }
        const tab = await chrome.tabs.get(msg.tabId), win = await chrome.windows.get(tab.windowId);
        let b = null; try { b = (await chrome.storage.local.get(BKEY))[BKEY] || null; } catch (_) { /* défaut */ }
        const L = win.left || 0, T = win.top || 0, W = win.width || 1200, H = win.height || 800;
        const w = b ? b.width : Math.min(DETACH.w, Math.max(320, W - 40)), h = b ? b.height : Math.min(DETACH.h, Math.max(300, H - 40));
        const left = b ? b.left : Math.max(0, L + W - w - 16), top = b ? b.top : Math.max(0, T + 48);
        const url = chrome.runtime.getURL(`sidepanel.html?tab=${msg.tabId}`);
        const ready = new Promise((res) => { READY[msg.tabId] = res; setTimeout(() => res(false), 6000); });
        const nw = await chrome.windows.create({ url, type: 'popup', focused: true, left, top, width: w, height: h });
        m[msg.tabId] = nw.id; await save(m);
        const ok = await ready; delete READY[msg.tabId];
        if (!ok) return { ok: true, windowId: nw.id, panelKept: true }; // la fenêtre ne s'est pas chargée : le panneau reste ouvert, rien ne disparaît
        await hidePanel(msg.tabId, tab.windowId); try { await chrome.windows.update(nw.id, { focused: true }); } catch (_) { /* fermée */ }
        return { ok: true, windowId: nw.id };
      }
      if (msg.type === 'disc:ready') { if (READY[msg.tabId]) READY[msg.tabId](true); return { ok: true }; }
      if (msg.type === 'disc:hidepanel') return await hidePanel(msg.tabId, msg.windowId);
      if (msg.type === 'disc:showpanel') return await showPanel(msg.tabId);
      const wid = m[msg.tabId]; if (!wid) return { ok: false };
      if (msg.type === 'disc:size') {
        if (msg.mode === 'full') await showPanel(msg.tabId); // le panneau redevient disponible pour cet onglet
        const geo = await geom(msg.tabId, msg.mode === 'full' ? FULL : MINI);
        await chrome.windows.update(wid, { ...geo, focused: true, drawAttention: true }); return { ok: true };
      }
      if (msg.type === 'disc:raise') { await chrome.windows.update(wid, { focused: true }); return { ok: true }; }
      if (msg.type === 'disc:close') { await chrome.windows.remove(wid); return { ok: true }; }
    } catch (e) { return { ok: false, error: String((e && e.message) || e) }; }
    return { ok: false };
  };
  try { let tm = null; chrome.windows.onBoundsChanged.addListener((win) => { clearTimeout(tm); tm = setTimeout(async () => { const m = await load(); if (!Object.values(m).includes(win.id) || win.state !== 'normal' || win.width < 300) return; try { const v = (await chrome.storage.local.get(BKEY))[BKEY]; if (v && v.mini) return; await chrome.storage.local.set({ [BKEY]: { left: win.left, top: win.top, width: win.width, height: win.height } }); } catch (_) { /* stockage */ } }, 400); }); } catch (_) { /* API absente */ }
  try { chrome.windows.onRemoved.addListener(async (id) => { const m = await load(); let ch = false; for (const k of Object.keys(m)) if (m[k] === id) { delete m[k]; ch = true; showPanel(+k); } if (ch) await save(m); }); } catch (_) { /* fenêtres indisponibles */ }
})();
