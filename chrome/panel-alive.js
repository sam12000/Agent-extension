// 🧭 Signal « panneau affiché » : toutes les 4 s, le panneau note l'onglet actif (où l'agent travaille) pour que l'arrière-plan sache
// si le panneau est encore visible quand on change d'onglet (voir panel-return.js). Rien d'autre n'est enregistré que le titre de l'onglet.
(function () {
  if (typeof chrome === 'undefined' || !chrome.storage || !chrome.storage.session || !chrome.tabs) return;
  let firstAt = Date.now();
  const beat = async () => {
    try {
      if (document.visibilityState === 'hidden') return;
      const [t] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!t || !/^https?:|^chrome:|^edge:|^about:/.test(t.url || 'about:blank')) return;
      await chrome.storage.session.set({ qaPanelAlive: { at: Date.now(), firstAt, tabId: t.id, winId: t.windowId, title: String(t.title || t.url || '').slice(0, 80) } });
    } catch (_) { /* stockage indisponible */ }
  };
  beat(); setInterval(beat, 4000);
})();
