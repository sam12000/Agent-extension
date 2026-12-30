// ♿ Rapports d'accessibilité : trois colonnes communes à tous les rapports (exécution, multi-blocs, tableau d'exécution, bugs, Markdown, CSV)
//  1. Lien vers la localisation du constat sur la page testée : ancre #id de l'élément quand il en a une, sinon fragment de texte (#:~:text=) quand il porte du texte visible,
//     sinon l'adresse de la page (le sélecteur CSS reste affiché pour retrouver l'élément). Le lien ne contient aucune donnée de la testeuse.
//  2. Critères liés : WCAG et RGAA de la règle.
//  3. Preuve (en option) : capture de l'élément, prise au lancement si « 📸 Preuve par constat » est cochée.
const alE = (s) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const AL_IMG = /^data:image\/(png|jpe?g|webp);base64,[A-Za-z0-9+\/=]+$/;

/** Lien vers l'endroit du constat : { href, kind: 'id' | 'texte' | 'page' | 'none', label }. */
function a11yLocHref(url, sel, html) {
  const base = String(url || '').split('#')[0];
  if (!/^https?:\/\//i.test(base)) return { href: '', kind: 'none', label: 'adresse de page indisponible' };
  const h = String(html || ''), tag = (/^<[^>]*>/.exec(h) || [''])[0];
  let id = (/\sid=["']([^"']{1,80})["']/.exec(tag) || [])[1];
  if (!id) { const last = String(sel || '').split(/\s*[>+~]\s*|\s+/).filter(Boolean).pop() || ''; id = (/#([A-Za-z_][\w-]*)/.exec(last) || [])[1]; }
  if (id && /^[\w:.-]+$/.test(id)) return { href: base + '#' + encodeURIComponent(id), kind: 'id', label: 'ancre #' + id };
  const txt = h.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
  if (txt.length >= 3 && txt.length <= 400) return { href: base + '#:~:text=' + encodeURIComponent(txt.slice(0, 60)).replace(/-/g, '%2D'), kind: 'texte', label: 'texte « ' + txt.slice(0, 30) + (txt.length > 30 ? '…' : '') + ' »' };
  return { href: base, kind: 'page', label: 'page (élément sans ancre ni texte : voir le sélecteur)' };
}
/** Critères liés à une règle axe : { wcag: 'a, b', rgaa: ['1.1'], text: 'WCAG 1.1.1 · RGAA 1.1' }. */
function a11yLinkedCrit(v) {
  const wcag = typeof a11yWcagOf === 'function' ? a11yWcagOf((v && v.tags) || []) : '';
  const rgaa = typeof RGAA_AXE_MAP !== 'undefined' && v && RGAA_AXE_MAP[v.id] ? RGAA_AXE_MAP[v.id] : [];
  return { wcag, rgaa, text: [wcag ? 'WCAG ' + wcag : '', rgaa.length ? 'RGAA ' + rgaa.join(', ') : ''].filter(Boolean).join(' · ') || 'Bonne pratique (hors WCAG / RGAA)' };
}
/** HTML de la cellule « lien vers la localisation ». */
function a11yLocLinkHtml(url, sel, html) {
  const L = a11yLocHref(url, sel, html);
  return L.href ? `<a href="${alE(L.href)}" target="_blank" rel="noopener">🔗 Ouvrir à l’endroit du constat</a><div class="meta">${alE(L.label)}</div>` : `<span class="meta">${alE(L.label)}</span>`;
}
/** Vignette de la preuve de l'élément, ou chaîne vide (preuve non demandée ou capture impossible). */
function a11yProofHtml(audit, sel) {
  const p = audit && audit.proofs && audit.proofs[sel], pb = audit && audit.proofsBefore && audit.proofsBefore[sel];
  const bef = typeof pb === 'string' && AL_IMG.test(pb) ? `<div class="meta" style="font-size:11px">Avant</div><img src="${alE(pb)}" alt="Avant : capture de la page avant le constat (${alE(sel)})" style="max-width:260px;border:1px solid #ddd;border-radius:4px;margin-bottom:4px">` : '';
  return typeof p === 'string' && AL_IMG.test(p) ? `${bef}${bef ? '<div class="meta" style="font-size:11px">Après</div>' : ''}<img src="${alE(p)}" alt="Preuve : capture de l’élément ${alE(sel)}, entouré en rouge" style="max-width:260px;border:1px solid #ddd;border-radius:4px"><div class="meta" style="font-size:11px">Élément entouré en rouge${audit && audit.proofFocus && audit.proofFocus[sel] ? ' (focus clavier appliqué)' : ''}. ${alE(typeof a11yProofMetaTxt === 'function' ? a11yProofMetaTxt(audit, sel) : '')}</div>` : '';
}
/** Capture « preuve » d'un élément : la page testée (jamais l'outil QA007), l'élément ENTOURÉ en rouge avec son numéro, assez de contexte autour pour le situer.
 *  Retourne { img, meta } ou null (onglet non visible, élément introuvable, page non capturable). Le surlignage est retiré de la page après la capture. */
async function a11yProofShot(tab, sel, n, opts) {
  if (!tab || /^(chrome-extension|moz-extension|chrome|about|edge):/.test(tab.url || '')) return null;
  const o = opts || {}; let marked = false;
  try {
    // L'onglet testé passe au premier plan de SA fenêtre : sinon la capture montrerait l'outil (onglet ou fenêtre QA007)
    try { await chrome.tabs.update(tab.id, { active: true }); await chrome.windows.update(tab.windowId, { focused: true }); } catch (_) { /* déjà actif */ }
    // Étape 1 — AVANT : l'élément est amené à l'écran, SANS surlignage ni focus (état de la page tel que trouvé)
    const [r] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, args: [sel], func: (sel) => {
      let el = null; try { el = document.querySelector(sel); } catch (_) { el = null; } if (!el) return null;
      el.scrollIntoView({ block: 'center', inline: 'center' });
      try { if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur(); } catch (_) { /* rien */ }
      const old = document.getElementById('__qa_proof'); if (old) old.remove();
      const b = el.getBoundingClientRect(); if (b.width < 1 || b.height < 1) return null;
      return { x: b.left, y: b.top, w: b.width, h: b.height, dpr: window.devicePixelRatio || 1, vw: window.innerWidth, vh: window.innerHeight, docY: Math.round(window.scrollY + b.top), docX: Math.round(window.scrollX + b.left), pageH: document.documentElement.scrollHeight, pageW: document.documentElement.scrollWidth };
    } });
    const m = r && r.result; if (!m) return null;
    await new Promise(res => setTimeout(res, 300));
    const [act] = await chrome.tabs.query({ active: true, windowId: tab.windowId });
    if (!act || act.id !== tab.id) return null; // la fenêtre montre autre chose que la page testée : pas de preuve plutôt qu'une mauvaise preuve
    const crop = async (full) => {
      const bmp = await createImageBitmap(await (await fetch(full)).blob());
      // Contexte : l'élément + une marge (au moins 640×360 px de page) pour voir où il se trouve
      const cw = Math.min(m.vw, Math.max(640, m.w + 240)), ch = Math.min(m.vh, Math.max(360, m.h + 200));
      const cx = Math.max(0, Math.min(m.vw - cw, m.x + m.w / 2 - cw / 2)), cy = Math.max(0, Math.min(m.vh - ch, m.y + m.h / 2 - ch / 2));
      const sx = Math.round(cx * m.dpr), sy = Math.round(cy * m.dpr), sw = Math.min(bmp.width - sx, Math.round(cw * m.dpr)), sh = Math.min(bmp.height - sy, Math.round(ch * m.dpr));
      if (sw < 8 || sh < 8) return null;
      const k = Math.min(1, 1000 / sw), cv = document.createElement('canvas'); cv.width = Math.round(sw * k); cv.height = Math.round(sh * k);
      cv.getContext('2d').drawImage(bmp, sx, sy, sw, sh, 0, 0, cv.width, cv.height);
      return cv.toDataURL('image/jpeg', 0.82);
    };
    const t1 = Date.now();
    const imgBefore = await crop(await chrome.tabs.captureVisibleTab(tab.windowId, { format: 'png' }));
    // Étape 2 — APRÈS : élément entouré en rouge (+ focus appliqué pour un constat de focus clavier : on voit ce que l'utilisateur verrait)
    const [r2] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, args: [sel, n || 0, !!o.focus], func: (sel, n, doFocus) => {
      let el = null; try { el = document.querySelector(sel); } catch (_) { el = null; } if (!el) return null;
      let focused = false; if (doFocus) { try { el.focus({ preventScroll: true }); focused = document.activeElement === el; } catch (_) { focused = false; } }
      const b = el.getBoundingClientRect();
      const box = document.createElement('div'); box.id = '__qa_proof';
      box.style.cssText = `position:fixed;left:${b.left - 5}px;top:${b.top - 5}px;width:${b.width + 10}px;height:${b.height + 10}px;border:3px solid #e11d48;border-radius:8px;box-shadow:0 0 0 2px #fff,0 0 0 6px rgba(225,29,72,.28);z-index:2147483647;pointer-events:none;box-sizing:border-box`;
      if (n) { const t = document.createElement('div'); t.textContent = String(n); t.style.cssText = 'position:absolute;left:-3px;top:-24px;background:#e11d48;color:#fff;font:700 13px/20px system-ui,sans-serif;padding:0 7px;border-radius:10px;min-width:20px;text-align:center'; box.appendChild(t); }
      document.documentElement.appendChild(box);
      return { focused };
    } });
    marked = true;
    await new Promise(res => setTimeout(res, Math.max(300, 560 - (Date.now() - t1)))); // Chrome limite à ~2 captures par seconde
    const img = await crop(await chrome.tabs.captureVisibleTab(tab.windowId, { format: 'png' }));
    if (!img) return null;
    return { img, imgBefore, focused: !!(r2 && r2.result && r2.result.focused), meta: { docX: m.docX, docY: m.docY, w: Math.round(m.w), h: Math.round(m.h), vw: m.vw, vh: m.vh, pageH: m.pageH, pageW: m.pageW } };
  } catch (_) { return null; }
  finally { if (marked || o.focus) { try { await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: () => { const o = document.getElementById('__qa_proof'); if (o) o.remove(); try { if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur(); } catch (_) { /* rien */ } } }); } catch (_) { /* page fermée */ } } }
}
/** Légende de localisation d'une preuve : position dans la page (en px depuis le haut / la gauche) et taille de l'élément. */
function a11yProofMetaTxt(audit, sel) {
  const m = audit && audit.proofMeta && audit.proofMeta[sel]; if (!m) return '';
  const pct = m.pageH ? Math.round(100 * m.docY / m.pageH) : null;
  return `Position dans la page : ${m.docY} px depuis le haut${pct != null ? ' (~' + pct + ' % de la hauteur)' : ''}, ${m.docX} px depuis la gauche · élément ${m.w}×${m.h} px · fenêtre ${m.vw}×${m.vh}`;
}
/** Prend la preuve de chaque élément en échec (12 au plus, un par sélecteur) : audit.proofs[sel] (image) et audit.proofMeta[sel] (localisation) ; retourne le nombre de preuves. */
async function a11yCaptureProofs(tab, audit, max = 12) {
  const sels = [...new Set(a11yItems(audit).map(it => it.sel).filter(Boolean))].slice(0, max); audit.proofs = {}; audit.proofMeta = {}; audit.proofsBefore = {}; audit.proofFocus = {};
  for (let i = 0; i < sels.length; i++) {
    const sel = sels[i]; const isFocus = a11yItems(audit).some(it => it.sel === sel && /^qa-kbd-(focus|hors)/.test(it.rule || '')); const p = await a11yProofShot(tab, sel, i + 1, { focus: isFocus }).catch(() => null);
    if (p && AL_IMG.test(p.img)) { audit.proofs[sel] = p.img; audit.proofMeta[sel] = p.meta; if (p.imgBefore && AL_IMG.test(p.imgBefore)) audit.proofsBefore[sel] = p.imgBefore; if (p.focused) audit.proofFocus[sel] = true; }
    await new Promise(r => setTimeout(r, 520)); // Chrome limite les captures à ~2 par seconde
  }
  return Object.keys(audit.proofs).length;
}
