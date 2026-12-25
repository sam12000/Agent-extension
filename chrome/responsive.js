// 📱 Contrôle « Responsive » (module Page) : teste la page à plusieurs dimensions d'écran et affiche en résultat les dimensions TESTÉES.
// Chrome : émulation d'appareil (Emulation.setDeviceMetricsOverride via chrome.debugger, permission facultative demandée au clic) → vraies largeurs 320/375/… px, capture par dimension.
// Repli (Firefox ou permission refusée) : redimensionnement de la fenêtre (≥ ~500 px) ; la largeur réellement obtenue est affichée. Analyse passive : rien n'est modifié dans la page.
const RESP_SIZES = [
  ['s320', 'Petit mobile', 320, 568, true], ['s375', 'Mobile (iPhone SE / mini)', 375, 667, true], ['s390', 'Mobile (iPhone récent)', 390, 844, true], ['s414', 'Grand mobile', 414, 896, true],
  ['s768', 'Tablette portrait', 768, 1024, true], ['s1024', 'Tablette paysage / petit portable', 1024, 768, false], ['s1280', 'Ordinateur portable', 1280, 800, false], ['s1920', 'Grand écran', 1920, 1080, false]
];
const RESP_DEFAULT = ['s320', 's375', 's768', 's1280'];

/** Injectée dans la page : mesures de réaffichage (aucune modification). */
function __respMeasure() {
  const d = document, html = d.documentElement, vw = html.clientWidth;
  const sw = Math.max(html.scrollWidth, d.body ? d.body.scrollWidth : 0);
  const short = (el) => el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + (el.classList && el.classList.length ? '.' + [...el.classList].slice(0, 2).join('.') : '');
  const over = sw > vw + 1;
  const wide = over ? [...d.body.querySelectorAll('*')].filter(e => { const r = e.getBoundingClientRect(); return r.width && r.right > vw + 1 && getComputedStyle(e).position !== 'fixed'; }).slice(0, 4).map(short) : [];
  let tiny = 0; const w = d.createTreeWalker(d.body, NodeFilter.SHOW_TEXT); let n, c = 0; while ((n = w.nextNode()) && c++ < 3000) { if (!n.nodeValue.trim()) continue; const e = n.parentElement; if (e && e.getClientRects().length && parseFloat(getComputedStyle(e).fontSize) < 12) tiny++; }
  const cut = [...d.querySelectorAll('a[href],button,input:not([type=hidden]),select,textarea')].filter(e => { if (!e.getClientRects().length) return false; const r = e.getBoundingClientRect(); return r.left < -1 && r.right < 1 || r.left > vw + 1; }).length;
  return { vw, vh: innerHeight, dpr: devicePixelRatio, scrollW: sw, over, wide, tiny, cut, touch: matchMedia('(pointer:coarse)').matches, pageH: html.scrollHeight };
}

const respSleep = (ms) => new Promise(r => setTimeout(r, ms));
const respExec = async (tabId) => { const [r] = await chrome.scripting.executeScript({ target: { tabId }, func: __respMeasure }); if (!r || !r.result) throw new Error('Analyse impossible sur cette page.'); return r.result; };

/** Demande la permission facultative « debugger » (doit être appelée directement depuis un clic). */
async function respEnsureDebugger() {
  if (!chrome.debugger) return false;
  try { if (await chrome.permissions.contains({ permissions: ['debugger'] })) return true; return await chrome.permissions.request({ permissions: ['debugger'] }); } catch (_) { return false; }
}

/** Teste les dimensions choisies. Retourne { mode, rows:[{id,label,asked:{w,h},measured,ok,shot,note}] }. */
async function respRun(tabId, ids, opts) {
  const sizes = RESP_SIZES.filter(s => (ids && ids.length ? ids : RESP_DEFAULT).includes(s[0]));
  const shots = !opts || opts.shots !== false;
  const useDbg = await respEnsureDebugger();
  const rows = [];
  if (useDbg) {
    const tgt = { tabId };
    try { await chrome.debugger.attach(tgt, '1.3'); } catch (e) { if (!/already attached/i.test(e.message || '')) return respRunWindow(tabId, sizes, 'Émulation indisponible (' + (e.message || e) + ')'); }
    try {
      for (const [id, label, w, h, mobile] of sizes) {
        await chrome.debugger.sendCommand(tgt, 'Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: mobile ? 2 : 1, mobile });
        await chrome.debugger.sendCommand(tgt, 'Emulation.setTouchEmulationEnabled', { enabled: mobile });
        await respSleep(500);
        let m = await respExec(tabId);
        for (let i = 0; i < 8 && m.vw !== w && !(m.vw > w && mobile); i++) { await respSleep(400); m = await respExec(tabId); } // attendre que la mise en page suive l'émulation
        await respSleep(150); m = await respExec(tabId); let shot = '';
        if (shots) { try { const r = await Promise.race([chrome.debugger.sendCommand(tgt, 'Page.captureScreenshot', { format: 'jpeg', quality: 40 }), new Promise((_, rej) => setTimeout(() => rej(new Error('capture trop longue')), 8000))]); shot = 'data:image/jpeg;base64,' + r.data; } catch (_) { shot = ''; /* aperçu facultatif : le test continue sans */ } }
        rows.push({ id, label, asked: { w, h }, measured: m, ok: !m.over && !m.cut && !m.tiny, shot, mobile });
      }
    } finally {
      try { await chrome.debugger.sendCommand(tgt, 'Emulation.setTouchEmulationEnabled', { enabled: false }); } catch (_) { /* déjà détaché */ }
      try { await chrome.debugger.sendCommand(tgt, 'Emulation.clearDeviceMetricsOverride'); } catch (_) { /* déjà détaché */ }
      try { await chrome.debugger.detach(tgt); } catch (_) { /* déjà détaché */ }
    }
    return { mode: 'emulation', rows };
  }
  return respRunWindow(tabId, sizes, chrome.debugger ? 'Permission « débogage » refusée' : 'Émulation non disponible sur ce navigateur');
}

async function respRunWindow(tabId, sizes, why) {
  const tab = await chrome.tabs.get(tabId); const win = await chrome.windows.get(tab.windowId); const rows = [];
  try {
    for (const [id, label, w, h, mobile] of sizes) {
      await chrome.windows.update(win.id, { width: w, height: Math.max(h, 500), state: 'normal' }); await respSleep(800);
      const m = await respExec(tabId);
      rows.push({ id, label, asked: { w, h }, measured: m, ok: !m.over && !m.cut && !m.tiny, shot: '', mobile, note: m.vw > w + 20 ? 'La fenêtre n’a pas pu descendre à ' + w + ' px : largeur réelle ' + m.vw + ' px' : '' });
    }
  } finally { try { await chrome.windows.update(win.id, { width: win.width, height: win.height, left: win.left, top: win.top, state: win.state || 'normal' }); } catch (_) { /* fermée */ } }
  return { mode: 'fenetre', why, rows };
}

const respEsc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
/** Carte de résultat : tableau des dimensions testées. */
function respResultCard(title, a, url) {
  const ko = a.rows.filter(r => !r.ok).length;
  const html = `<b>${title}</b><div class="meta">${respEsc(url || '')} · ${a.rows.length} dimension(s) testée(s) · ${ko ? '❌ ' + ko + ' écart(s)' : '✅ aucun écart'} · mode : ${a.mode === 'emulation' ? 'émulation d’appareil (largeurs exactes)' : 'redimensionnement de fenêtre (≥ ~500 px) — ' + respEsc(a.why || '')}</div>` +
    `<div class="tblwrap"><table style="width:100%;border-collapse:collapse;font-size:12px"><thead><tr><th>Dimension demandée</th><th>Mesurée dans la page</th><th>Appareil</th><th>Résultat</th><th>Détail</th></tr></thead><tbody>` +
    a.rows.map(r => { const m = r.measured; const det = [m.over ? 'défilement horizontal : contenu ' + m.scrollW + ' px' + (m.wide.length ? ' (' + m.wide.join(', ') + ')' : '') : '', m.cut ? m.cut + ' contrôle(s) hors écran' : '', m.tiny ? m.tiny + ' texte(s) < 12 px' : '', r.note].filter(Boolean).join(' · ') || 'Aucun débordement';
      return `<tr><td><b>${r.asked.w} × ${r.asked.h} px</b></td><td>${m.vw} × ${m.vh} px (×${m.dpr})${m.vw !== r.asked.w ? ' ⚠' : ''}</td><td>${respEsc(r.label)}</td><td>${r.ok ? '✅' : '❌'}</td><td>${respEsc(det)}${r.shot ? `<br><img alt="Aperçu ${r.asked.w} px" src="${respEsc(r.shot.replace(/[^A-Za-z0-9+\/=:;,.\-]/g, ''))}" style="max-width:120px;border:1px solid #ccc;border-radius:4px;margin-top:3px">` : ''}</td></tr>`; }).join('') + '</tbody></table></div>';
  return typeof add === 'function' ? add('bot', html, true) : html;
}
