// 🧭 Panneau QA007 : le panneau latéral de Chrome est lié à l'onglet où il a été ouvert et disparaît quand on change d'onglet.
// Ce fichier (arrière-plan, Chrome / Edge) prévient alors la testeuse dans la page où elle arrive et lui donne deux issues :
//   📌 Épingler l'agent → le panneau reste sur tous les onglets et continue de travailler sur l'onglet de l'agent ;
//   ↩ Revenir à la page de l'agent → retour à l'onglet qui a lancé l'agent (exécution en cours ou résultats).
// Le panneau (panel-alive.js) signale qu'il est affiché ; l'alerte n'apparaît que s'il ne l'est plus. Aucune donnée de page n'est lue.
(function () {
  if (typeof chrome === 'undefined' || !chrome.sidePanel || !chrome.tabs || !chrome.storage || !chrome.storage.session) return; // Firefox : la barre latérale reste sur tous les onglets
  const LAST = {}; // limite : une alerte par onglet toutes les 30 s
  const USED_MS = 3 * 3600e3;

  /** Injectée dans la page (monde isolé) : bandeau d'alerte en shadow DOM fermé, ne touche pas au contenu de la page. */
  function qaPanelToast(d) {
    const old = document.getElementById('qa-agent-panel-alert'); if (old) old.remove();
    const host = document.createElement('div'); host.id = 'qa-agent-panel-alert'; host.setAttribute('data-qa-ignore', '1'); host.setAttribute('role', 'alert');
    host.style.cssText = 'all:initial;position:fixed;top:10px;right:10px;z-index:2147483647';
    const sr = host.attachShadow({ mode: 'closed' });
    const esc = (s) => String(s || '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    sr.innerHTML = `<style>.b{font:13px/1.4 system-ui,sans-serif;color:#0f172a;background:#fff;border:2px solid #7c3aed;border-radius:12px;box-shadow:0 8px 24px rgba(0,0,0,.28);width:330px;overflow:hidden}
      .h{background:#7c3aed;color:#fff;font-weight:700;padding:6px 10px;display:flex;gap:6px}.h span{flex:1}.x{cursor:pointer}
      .c{padding:8px 10px}.c p{margin:0 0 6px}button{font:600 12px system-ui,sans-serif;border-radius:8px;border:1px solid #7c3aed;background:#f5f3ff;color:#4c1d95;padding:6px 9px;cursor:pointer;margin:2px 4px 2px 0}
      .g{background:#15803d;border-color:#15803d;color:#fff}.n{border:0;background:none;color:#64748b;font-weight:400;text-decoration:underline;padding:2px}</style>
      <div class="b"><div class="h"><span>🧪 QA007 — le panneau n’est pas sur cet onglet</span><span class="x" data-a="close" title="Fermer" style="flex:0">✕</span></div>
      <div class="c"><p>Le panneau de l’agent reste attaché à l’onglet <b>« ${esc(d.title)} »</b> et disparaît quand tu changes d’onglet. <b>Épingle l’agent</b> pour ne pas le perdre : il reste alors affiché sur tous les onglets${d.busy ? ' (une exécution est en cours)' : ''}.</p>
      <button data-a="pin">📌 Épingler l’agent</button><button class="g" data-a="back">↩ Revenir à la page de l’agent</button><br><button class="n" data-a="never">Ne plus me le rappeler</button></div></div>`;
    sr.addEventListener('click', (e) => { const a = e.target && e.target.dataset && e.target.dataset.a; if (!a) return; if (a !== 'close') { try { chrome.runtime.sendMessage({ type: 'qa:panelAct', act: a }); } catch (_) { /* extension rechargée */ } } host.remove(); });
    (document.body || document.documentElement).appendChild(host); setTimeout(() => { try { host.remove(); } catch (_) { /* déjà retiré */ } }, 20000);
  }

  async function home() { try { const { qaPanelAlive } = await chrome.storage.session.get('qaPanelAlive'); return qaPanelAlive || null; } catch (_) { return null; } }

  chrome.tabs.onActivated.addListener(async ({ tabId }) => {
    try {
      const a0 = await home(); if (!a0 || !a0.tabId || a0.tabId === tabId) return;
      const t0 = Date.now(); await new Promise((r) => setTimeout(r, 5500)); // le panneau, s'il est encore affiché, signale sa présence dans ce délai
      const a = await home(); if (!a || a.at > t0) return; // battement après le changement d'onglet : barre latérale commune à tous les onglets
      if (a.tabId === tabId) return;
      try { const cur = await chrome.tabs.get(tabId); if (!cur.active) return; } catch (_) { return; } // l'onglet n'est plus celui affiché
      if (Date.now() - (a.firstAt || a.at) > USED_MS && Date.now() - a.at > USED_MS) return; // agent inutilisé depuis longtemps
      const { panelSwitchAlert } = await chrome.storage.local.get('panelSwitchAlert'); if (panelSwitchAlert === false) return;
      const { panelPin } = await chrome.storage.local.get('panelPin'); if (panelPin && panelPin.tabId != null && !panelPin.only) return; // déjà épinglé : le panneau suit
      if (Date.now() - (LAST[tabId] || 0) < 30000) return; LAST[tabId] = Date.now();
      const t = await chrome.tabs.get(tabId); if (!/^https?:/.test(t.url || '')) { try { chrome.action.setBadgeText({ text: '📌' }); chrome.action.setBadgeBackgroundColor({ color: '#7c3aed' }); setTimeout(() => chrome.action.setBadgeText({ text: '' }), 15000); } catch (_) { /* badge facultatif */ } return; }
      const { runnerLock } = await chrome.storage.local.get('runnerLock');
      await chrome.scripting.executeScript({ target: { tabId }, func: qaPanelToast, args: [{ title: String(a.title || 'page de l’agent').slice(0, 60), busy: !!(runnerLock && Date.now() - runnerLock.at < 2 * 3600e3) }] });
    } catch (_) { /* page protégée ou onglet fermé */ }
  });

  chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (!msg || msg.type !== 'qa:panelAct') return false;
    (async () => {
      const a = await home(); const here = sender && sender.tab ? sender.tab.id : null;
      try {
        if (msg.act === 'never') { await chrome.storage.local.set({ panelSwitchAlert: false }); }
        else if (msg.act === 'pin' && a && a.tabId != null) {
          let t = null; try { t = await chrome.tabs.get(a.tabId); } catch (_) { /* onglet fermé */ }
          if (t) { await chrome.storage.local.set({ panelPin: { tabId: t.id, winId: t.windowId, title: t.title || a.title || '', url: t.url || '', only: false, at: Date.now() } }); }
          try { await chrome.sidePanel.setOptions({ path: 'sidepanel.html', enabled: true }); if (here != null) await chrome.sidePanel.open({ tabId: here }); } catch (_) { /* geste utilisateur requis : icône de la barre d’outils */ }
        } else if (msg.act === 'back') {
          if (a && a.tabId != null && a.tabId !== here) {
            try { await chrome.tabs.update(a.tabId, { active: true }); if (a.winId != null) await chrome.windows.update(a.winId, { focused: true }); } catch (_) { /* onglet fermé */ }
            try { await chrome.sidePanel.open({ tabId: a.tabId }); } catch (_) { /* le panneau réapparaît avec l’onglet */ }
          } else if (here != null) { try { await chrome.sidePanel.open({ tabId: here }); } catch (_) { /* geste requis */ } }
        }
      } catch (_) { /* meilleur effort */ }
      try { sendResponse({ ok: true }); } catch (_) { /* fermé */ }
    })();
    return true;
  });
})();
