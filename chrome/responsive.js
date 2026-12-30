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
  const d = document, html = d.documentElement, vw = html.clientWidth, vh = innerHeight;
  const sw = Math.max(html.scrollWidth, d.body ? d.body.scrollWidth : 0);
  const short = (el) => { let s = el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + (el.classList && el.classList.length ? '.' + [...el.classList].slice(0, 2).join('.') : ''); if (!el.id && el.parentElement && el.parentElement !== d.body) { const p = el.parentElement; s = p.tagName.toLowerCase() + (p.id ? '#' + p.id : (p.classList && p.classList.length ? '.' + p.classList[0] : '')) + ' > ' + s; } return s; };
  const txt = (e) => String(e.getAttribute('aria-label') || e.innerText || e.value || e.placeholder || e.alt || e.title || '').replace(/\s+/g, ' ').trim().slice(0, 50);
  const over = sw > vw + 1;
  const rectOf = (e) => { const r = e.getBoundingClientRect(); return { x: Math.max(0, Math.round(r.left)), y: Math.max(0, Math.round(r.top)), w: Math.round(Math.min(r.width, vw)), h: Math.round(Math.min(r.height, 400)) }; };
  const cause = (e) => { const cs = getComputedStyle(e), t = e.tagName.toLowerCase(), c = []; const w = e.getBoundingClientRect().width;
    if (['img', 'video', 'iframe', 'canvas', 'svg', 'table', 'pre'].includes(t)) c.push('élément <' + t + '> plus large que l’écran' + (t === 'table' ? ' (tableau non défilant)' : t === 'pre' ? ' (bloc de code non renvoyé à la ligne)' : ''));
    if (cs.whiteSpace === 'nowrap' || cs.whiteSpace === 'pre') c.push('texte sans retour à la ligne (white-space: ' + cs.whiteSpace + ')');
    if (/^\d+(\.\d+)?px$/.test(e.style.width || '') && parseFloat(e.style.width) > vw) c.push('largeur fixe en ligne : ' + e.style.width);
    if (parseFloat(cs.minWidth) > vw) c.push('min-width : ' + cs.minWidth);
    if (cs.position === 'absolute') c.push('positionné en absolu');
    if (!c.length && w > vw) c.push('largeur calculée ' + Math.round(w) + ' px > écran ' + vw + ' px (largeur fixe ou contenu non flexible)');
    return c.join(' ; '); };
  const over1 = over ? [...d.body.querySelectorAll('*')].filter(e => { const r = e.getBoundingClientRect(); return r.width && r.right > vw + 1 && getComputedStyle(e).position !== 'fixed'; }) : [];
  const set = new Set(over1);
  const wideEls = over1.filter(e => !set.has(e.parentElement)).slice(0, 8);
  const wide = over1.slice(0, 4).map(short);
  const wideList = wideEls.map(e => { const r = e.getBoundingClientRect(); return { sel: short(e), text: txt(e), left: Math.round(r.left), right: Math.round(r.right), w: Math.round(r.width), cause: cause(e), rect: rectOf(e), vis: r.top < vh && r.bottom > 0, html: e.outerHTML.replace(/\s+/g, ' ').slice(0, 160), css: (() => { const cs = getComputedStyle(e); return 'width:' + cs.width + '; max-width:' + cs.maxWidth + '; display:' + cs.display + '; position:' + cs.position + '; overflow-x:' + cs.overflowX; })(), tag: e.tagName.toLowerCase() }; });
  const tinyList = []; let tiny = 0; const wk = d.createTreeWalker(d.body, NodeFilter.SHOW_TEXT); let n, c = 0, seen = new Set();
  while ((n = wk.nextNode()) && c++ < 3000) { if (!n.nodeValue.trim()) continue; const e = n.parentElement; if (e && e.getClientRects().length) { const fs = parseFloat(getComputedStyle(e).fontSize); if (fs < 12) { tiny++; if (tinyList.length < 8 && !seen.has(e)) { seen.add(e); const r = e.getBoundingClientRect(); tinyList.push({ sel: short(e), size: Math.round(fs * 10) / 10, text: n.nodeValue.trim().slice(0, 50), rect: rectOf(e), vis: r.top < vh && r.bottom > 0 }); } } } }
  const cutEls = [...d.querySelectorAll('a[href],button,input:not([type=hidden]),select,textarea')].filter(e => { if (!e.getClientRects().length) return false; const r = e.getBoundingClientRect(); return r.left < -1 && r.right < 1 || r.left > vw + 1; });
  const cut = cutEls.length;
  const cutList = cutEls.slice(0, 8).map(e => { const r = e.getBoundingClientRect(); return { sel: short(e), text: txt(e), left: Math.round(r.left), right: Math.round(r.right) }; });
  let wideRect = null; if (over) { const bad = [...d.body.querySelectorAll('*')].find(e => { const r = e.getBoundingClientRect(); return r.width && r.right > vw + 1 && r.top < innerHeight && r.bottom > 0 && getComputedStyle(e).position !== 'fixed'; }); if (bad) wideRect = rectOf(bad); }
  const small = [...d.querySelectorAll('a[href],button,input:not([type=hidden]),select,textarea,[role=button]')].filter(e => { if (!e.getClientRects().length) return false; const r = e.getBoundingClientRect(); return r.width > 0 && (r.width < 24 || r.height < 24); });
  const vm = d.querySelector('meta[name=viewport]'), vmc = vm ? vm.getAttribute('content') || '' : '';
  return { vw, vh, dpr: devicePixelRatio, scrollW: sw, over, wide, wideRect, wideList, tinyList, cutList, tiny, cut, touch: matchMedia('(pointer:coarse)').matches, pageH: html.scrollHeight,
    viewportMeta: vmc, noViewportMeta: !vm, zoomBlocked: /user-scalable\s*=\s*(no|0)/i.test(vmc) || /maximum-scale\s*=\s*1(\.0)?\b/i.test(vmc), smallTargets: small.length, smallList: small.slice(0, 5).map(e => { const r = e.getBoundingClientRect(); return short(e) + ' (' + Math.round(r.width) + '×' + Math.round(r.height) + ' px)'; }) };
}

const respSleep = (ms) => new Promise(r => setTimeout(r, ms));
const respExec = async (tabId) => { const [r] = await chrome.scripting.executeScript({ target: { tabId }, func: __respMeasure }); if (!r || !r.result) throw new Error('Analyse impossible sur cette page.'); return r.result; };

/** Demande la permission facultative « debugger » (doit être appelée directement depuis un clic). */
async function respEnsureDebugger() {
  if (!chrome.debugger) return false;
  try { if (await chrome.permissions.contains({ permissions: ['debugger'] })) return true; return await chrome.permissions.request({ permissions: ['debugger'] }); } catch (_) { return false; }
}


/** Capture d'une dimension (émulation active) : onglet au premier plan, 3 variantes de capture, repli sur la capture de la fenêtre. Retourne { shot, err }. */
async function respShot(tgt, tabId) {
  let err = '';
  try { await chrome.debugger.sendCommand(tgt, 'Page.enable'); } catch (_) { /* facultatif */ }
  const variants = [{ fromSurface: true }, { fromSurface: false }, {}];
  for (const v of variants) {
    try {
      try { await chrome.debugger.sendCommand(tgt, 'Page.bringToFront'); } catch (_) { /* facultatif */ }
      await respSleep(250);
      const r = await Promise.race([chrome.debugger.sendCommand(tgt, 'Page.captureScreenshot', { format: 'jpeg', quality: 60, captureBeyondViewport: false, ...v }), new Promise((_, rej) => setTimeout(() => rej(new Error('délai dépassé (10 s)')), 10000))]);
      if (r && r.data) return { shot: 'data:image/jpeg;base64,' + r.data, err: '' };
      err = 'image vide';
    } catch (e) { err = String(e.message || e).slice(0, 80); }
  }
  try { const t = await chrome.tabs.get(tabId); const d = await chrome.tabs.captureVisibleTab(t.windowId, { format: 'jpeg', quality: 60 }); if (d) return { shot: d, err: '' }; } catch (e) { err += ' · repli : ' + String(e.message || e).slice(0, 60); }
  return { shot: '', err };
}

/** Entoure en rouge l'élément fautif sur la capture (px CSS de la page → px de l'image) et ajoute l'étiquette de dimension. */
async function respAnnotate(shot, row, tag) {
  try {
    if (!shot || typeof OffscreenCanvas === 'undefined') return shot;
    const bmp = await createImageBitmap(await (await fetch(shot)).blob());
    const cv = new OffscreenCanvas(bmp.width, bmp.height), cx = cv.getContext('2d'); cx.drawImage(bmp, 0, 0);
    const k = bmp.width / Math.max(1, row.measured.vw || row.asked.w);
    cx.fillStyle = 'rgba(17,24,39,.85)'; cx.fillRect(0, 0, Math.min(bmp.width, 300 * k), 20 * k);
    cx.fillStyle = '#fff'; cx.font = `bold ${Math.round(12 * k)}px system-ui`; cx.fillText(tag ? `📱 ${tag} ${row.asked.w}×${row.asked.h} px` : `📱 APRÈS ${row.asked.w}×${row.asked.h} px`, 6 * k, 14 * k);
    const box = (r, col, lab) => { cx.strokeStyle = col; cx.lineWidth = Math.max(2, 2 * k); cx.strokeRect(r.x * k - 2, r.y * k - 2, r.w * k + 4, r.h * k + 4); cx.font = `bold ${Math.round(11 * k)}px system-ui`; const tw = cx.measureText(lab).width + 8; const ly = Math.max(22 * k, r.y * k - 16 * k); cx.fillStyle = col; cx.fillRect(Math.max(0, r.x * k - 2), ly, tw, 15 * k); cx.fillStyle = '#fff'; cx.fillText(lab, Math.max(0, r.x * k - 2) + 4, ly + 11 * k); };
    (row.measured.wideList || []).filter(x => x.vis && x.rect && x.rect.w).slice(0, 4).forEach((x, i) => box(x.rect, '#e31e24', 'D' + (i + 1)));
    (row.measured.tinyList || []).filter(x => x.vis && x.rect && x.rect.w).slice(0, 3).forEach((x, i) => box(x.rect, '#d97706', 'T' + (i + 1)));
    const r = (row.measured.wideList || []).length ? null : row.measured.wideRect;
    if (r && r.w) {
      cx.strokeStyle = '#e31e24'; cx.lineWidth = Math.max(3, 3 * k); cx.strokeRect(r.x * k - 3, r.y * k - 3, r.w * k + 6, r.h * k + 6);
      const lab = '🎯 Élément qui déborde'; cx.font = `bold ${Math.round(12 * k)}px system-ui`; const tw = cx.measureText(lab).width + 12; const ly = Math.max(22 * k, r.y * k - 22 * k);
      cx.fillStyle = '#e31e24'; cx.fillRect(Math.max(0, r.x * k - 3), ly, tw, 20 * k); cx.fillStyle = '#fff'; cx.fillText(lab, Math.max(0, r.x * k - 3) + 6, ly + 14 * k);
    }
    const b = await cv.convertToBlob({ type: 'image/jpeg', quality: 0.7 });
    return await new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.onerror = rej; fr.readAsDataURL(b); });
  } catch (_) { return shot; }
}

/** Zooms de preuve : recadre la capture brute autour de chaque élément en écart (débordement D1…, texte trop petit T1…). */
async function respCrops(shot, row) {
  const out = [];
  try {
    if (!shot || typeof OffscreenCanvas === 'undefined') return out;
    const bmp = await createImageBitmap(await (await fetch(shot)).blob()); const k = bmp.width / Math.max(1, row.measured.vw || row.asked.w);
    const items = [...(row.measured.wideList || []).filter(x => x.vis && x.rect && x.rect.w).slice(0, 3).map((x, i) => ({ r: x.rect, lab: `D${i + 1} · ${x.sel}` })), ...(row.measured.tinyList || []).filter(x => x.vis && x.rect && x.rect.w).slice(0, 2).map((x, i) => ({ r: x.rect, lab: `T${i + 1} · ${x.sel} (${x.size} px)` }))];
    for (const it of items) {
      const pad = 24, sx = Math.max(0, Math.round((it.r.x - pad) * k)), sy = Math.max(0, Math.round((it.r.y - pad) * k)), sw = Math.min(bmp.width - sx, Math.round((it.r.w + pad * 2) * k)), sh = Math.min(bmp.height - sy, Math.round((it.r.h + pad * 2) * k));
      if (sw < 8 || sh < 8) continue; const z = Math.min(1, 420 / sw), cv = new OffscreenCanvas(Math.round(sw * z), Math.round(sh * z)), cx = cv.getContext('2d'); cx.drawImage(bmp, sx, sy, sw, sh, 0, 0, cv.width, cv.height);
      const b = await cv.convertToBlob({ type: 'image/jpeg', quality: 0.75 });
      out.push({ label: it.lab, img: await new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.onerror = rej; fr.readAsDataURL(b); }) });
    }
  } catch (_) { /* pas de zoom */ }
  return out;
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
    let baseline = null;
    if (shots) { try { const bm = await respExec(tabId); const c0 = await respShot(tgt, tabId); if (c0.shot) { let bs = c0.shot; try { bs = await respAnnotate(c0.shot, { asked: { w: bm.vw, h: bm.vh }, measured: { vw: bm.vw }, label: 'avant' }, 'AVANT — affichage normal'); } catch (_) { /* brute */ } baseline = { shot: bs, vw: bm.vw, vh: bm.vh }; } } catch (_) { /* pas d'avant */ } }
    try {
      for (const [id, label, w, h, mobile] of sizes) {
       try {
        await chrome.debugger.sendCommand(tgt, 'Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: mobile ? 2 : 1, mobile });
        await chrome.debugger.sendCommand(tgt, 'Emulation.setTouchEmulationEnabled', { enabled: mobile });
        await respSleep(500);
        let m = await respExec(tabId);
        for (let i = 0; i < 8 && m.vw !== w && !(m.vw > w && mobile); i++) { await respSleep(400); m = await respExec(tabId); } // attendre que la mise en page suive l'émulation
        await respSleep(150); m = await respExec(tabId); let shot = '', shotErr = '';
        if (shots) { const c = await respShot(tgt, tabId); shot = c.shot; shotErr = c.err; }
        const row = { id, label, asked: { w, h }, measured: m, ok: !m.over && !m.cut && !m.tiny, shot, mobile, note: shots && !shot ? 'Capture indisponible : ' + shotErr : '' };
        if (shot) { row.crops = row.ok ? [] : await respCrops(shot, row); row.shot = await respAnnotate(shot, row); }
        rows.push(row);
       } catch (e) {
        rows.push({ id, label, asked: { w, h }, measured: { vw: 0, vh: 0, dpr: 1, scrollW: 0, over: false, wide: [], cut: 0, tiny: 0 }, ok: false, shot: '', mobile, error: true, note: 'Dimension non testée : ' + String((e && e.message) || e).slice(0, 120) });
       }
      }
    } finally {
      try { await chrome.debugger.sendCommand(tgt, 'Emulation.setTouchEmulationEnabled', { enabled: false }); } catch (_) { /* déjà détaché */ }
      try { await chrome.debugger.sendCommand(tgt, 'Emulation.clearDeviceMetricsOverride'); } catch (_) { /* déjà détaché */ }
      try { await chrome.debugger.detach(tgt); } catch (_) { /* déjà détaché */ }
    }
    return { mode: 'emulation', rows, baseline };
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
    a.rows.map(r => { const m = r.measured; const dl = respDetailLines(r), det = dl.length ? '' : 'Aucun débordement', detHtml = dl.length ? dl.map(respEsc).join('<br>') : respEsc(det);
      return `<tr><td><b>${r.asked.w} × ${r.asked.h} px</b></td><td>${m.vw} × ${m.vh} px (×${m.dpr})${m.vw !== r.asked.w ? ' ⚠' : ''}</td><td>${respEsc(r.label)}</td><td>${r.ok ? '✅' : '❌'}</td><td>${detHtml}${r.shot ? `<br><img alt="Aperçu ${r.asked.w} px" src="${respEsc(r.shot.replace(/[^A-Za-z0-9+\/=:;,.\-]/g, ''))}" style="max-width:160px;cursor:zoom-in;border:1px solid #ccc;border-radius:4px;margin-top:3px">` : ''}</td></tr>`; }).join('') + '</tbody></table></div>';
  const baseHtml = a.baseline && /^data:image\/jpeg;base64,[A-Za-z0-9+\/=]+$/.test(a.baseline.shot || '') ? `<div class="meta">Avant : affichage normal (${a.baseline.vw}×${a.baseline.vh} px)</div><img alt="Avant l’émulation" src="${a.baseline.shot}" style="max-width:160px;cursor:zoom-in;border:1px solid #ddd;border-radius:4px">` : '';
  const card = typeof add === 'function' ? add('bot', html + baseHtml, true) : null;
  if (card && card.querySelectorAll) {
    card.addEventListener('click', (e) => { const im = e.target.closest && e.target.closest('img'); if (im) { const big = im.style.maxWidth === '100%'; im.style.maxWidth = big ? '160px' : '100%'; im.style.cursor = big ? 'zoom-in' : 'zoom-out'; } });
    const host = document.createElement('div'); host.className = 'acts'; card.appendChild(host);
    if (typeof modReportBar === 'function') modReportBar(host, () => ({ ctx: { module: 'Page › Responsive', title: title.replace(/<[^>]+>/g, ''), url: url || '', rule: '', respAnalysis: a, replay: respReplayFinding }, tab: null, list: respFindings(a, url) }));
  }
  return card || html;
}

/** Détails lisibles d'une dimension : { over:[], cut:[], tiny:[], info:[] } (éléments précis, tailles, cause probable). */
/** Correctif suggéré selon l'élément fautif. */
function respFix(x) {
  const t = x.tag || '', c = x.cause || '';
  if (/table/.test(t) || /tableau/.test(c)) return 'envelopper le tableau dans un conteneur avec overflow-x:auto, ou le passer en cartes empilées sous 600 px';
  if (/img|video|iframe|canvas|svg/.test(t)) return 'ajouter max-width:100%; height:auto (ou width:100%) à cet élément';
  if (/pre|code/.test(t)) return 'ajouter white-space:pre-wrap; overflow-wrap:anywhere (ou overflow-x:auto)';
  if (/white-space/.test(c)) return 'autoriser le retour à la ligne (white-space:normal) ou raccourcir/tronquer le texte avec text-overflow';
  if (/largeur fixe|min-width|px/.test(c)) return 'remplacer la largeur fixe par max-width:100% / une unité relative (%, rem, minmax) et vérifier les conteneurs parents';
  if (/absolu/.test(c)) return 'revoir le positionnement absolu (left/right/width) ou le contraindre à son conteneur';
  return 'rendre le conteneur flexible (flex-wrap, grid auto-fit, min-width:0) et retirer les largeurs fixes';
}
function respDetails(r) {
  const m = r.measured || {}, o = { over: [], cut: [], tiny: [], info: [] };
  if (m.over) { o.over.push(`Contenu de ${m.scrollW} px pour une fenêtre de ${m.vw} px (${m.scrollW - m.vw} px en trop) → défilement horizontal`);
    (m.wideList || []).forEach((x, i) => { o.over.push(`D${i + 1} · ${x.sel}${x.text ? ' « ' + x.text + ' »' : ''} : de ${x.left} à ${x.right} px (largeur ${x.w} px)${x.cause ? ' — cause probable : ' + x.cause : ''}`); if (x.html) o.over.push(`   ↳ HTML : ${x.html}`); if (x.css) o.over.push(`   ↳ Style calculé : ${x.css}`); const fx = respFix(x); if (fx) o.over.push(`   ↳ Correctif suggéré : ${fx}`); }); }
  if (m.cut) { o.cut.push(`${m.cut} contrôle(s) hors de l'écran (inaccessibles sans défilement horizontal)`); (m.cutList || []).forEach(x => o.cut.push(`${x.sel}${x.text ? ' « ' + x.text + ' »' : ''} : de ${x.left} à ${x.right} px`)); }
  if (m.tiny) { o.tiny.push(`${m.tiny} texte(s) de moins de 12 px`); (m.tinyList || []).forEach((x, i) => o.tiny.push(`T${i + 1} · ${x.sel} : ${x.size} px — « ${x.text} »`)); }
  if (m.noViewportMeta) o.vp = 'Pas de balise <meta name="viewport"> : sur mobile, la page est affichée en version bureau réduite (texte minuscule, zoom nécessaire).'; else if (m.zoomBlocked && r.mobile) o.zoom = 'Zoom bloqué par la balise viewport (« ' + m.viewportMeta + ' ») : gênant pour la basse vision (WCAG 1.4.4).';
  if (r.mobile && m.smallTargets) o.small = `${m.smallTargets} cible(s) tactile(s) de moins de 24×24 px (WCAG 2.5.8)${(m.smallList || []).length ? ' : ' + m.smallList.join(' ; ') : ''}`;
  if (m.noViewportMeta) o.info.push('Pas de balise <meta name="viewport"> : les mobiles affichent la page en version bureau réduite.');
  else if (m.zoomBlocked && r.mobile) o.info.push('Zoom bloqué par la balise viewport (« ' + m.viewportMeta + ' ») : gênant pour la basse vision (WCAG 1.4.4).');
  if (r.mobile && m.smallTargets) o.info.push(`${m.smallTargets} cible(s) tactile(s) de moins de 24×24 px (WCAG 2.5.8)${(m.smallList || []).length ? ' : ' + m.smallList.join(' ; ') : ''}`);
  if (r.note) o.info.push(r.note);
  return o;
}
const respDetailLines = (r) => { const d = respDetails(r); return [...d.over, ...d.cut, ...d.tiny, ...d.info]; };

/** Rejeu d'un constat responsive : ré-émule la même dimension et regarde si la même cause est toujours mesurée. */
async function respReplayFinding(f, tab) {
  if (!f.respId) return { state: 'unknown', why: 'dimension inconnue' };
  const a = await respRun(tab.id, [f.respId], { shots: false }); const row = a.rows[0];
  if (!row || row.error) return { state: 'unknown', why: (row && row.note) || 'dimension non testée' };
  const d = respDetails(row), t = String(f.titre || '');
  const still = /défilement horizontal/.test(t) ? d.over.length : /hors écran/.test(t) ? d.cut.length : /trop petit/.test(t) ? d.tiny.length : /viewport/.test(t) ? !!d.vp : /zoom/.test(t) ? !!d.zoom : /tactiles/.test(t) ? !!d.small : null;
  if (still === null) return { state: 'unknown', why: 'type de constat inconnu' };
  return { state: still ? 'repro' : 'fixed', via: 'ré-émulation ' + row.asked.w + '×' + row.asked.h };
}
/** Constats (un par cause et par dimension en écart) — preuve AVANT (affichage normal) / APRÈS (dimension émulée, éléments repérés D1…, T1…). */
function respFindings(a, url) {
  const before = (a.baseline && a.baseline.shot) || '', out = [];
  a.rows.filter(x => { if (!x.ok) return true; const dd = respDetails(x); return !!(dd.vp || dd.zoom || dd.small); }).forEach(x => {
    const d = respDetails(x), dim = `${x.asked.w}×${x.asked.h} px`, base = { source: '📱 Responsive', respId: x.id,  img: x.shot || '', imgBefore: before, crops: x.crops || [], proofMeta: x.shot ? `Avant : affichage normal ${a.baseline ? a.baseline.vw + '×' + a.baseline.vh : ''} px · Après : ${dim} (émulation « ${x.label} »), éléments repérés D1…/T1… sur la capture` : '', norme: 'WCAG 1.4.10 Reflow ; Google Mobile-Friendly',
      repro: `1. Ouvrir ${url || 'la page'}\n2. Émuler un écran « ${x.label} » de ${dim} (DevTools › mode appareil, ou redimensionner la fenêtre)\n3. Observer la page sans zoom et défiler`, sel: '' };
    if (x.error) { out.push({ ...base, gravite: 'Majeure', titre: `[Responsive] ${dim} — dimension non testée`, attendu: 'Page testée à cette dimension', obtenu: x.note || 'Test impossible', details: [x.note || ''] }); return; }
    if (d.over.length) out.push({ ...base, gravite: 'Majeure', titre: `[Responsive] ${dim} — défilement horizontal`, attendu: 'Aucun défilement horizontal à ' + dim + ' (le contenu s’adapte à la largeur)', obtenu: d.over[0], details: [...d.over.slice(1), ...d.info] });
    if (d.cut.length) out.push({ ...base, gravite: 'Majeure', titre: `[Responsive] ${dim} — contrôle(s) hors écran`, attendu: 'Tous les liens, boutons et champs sont atteignables à ' + dim, obtenu: d.cut[0], details: d.cut.slice(1) });
    if (d.vp) out.push({ ...base, gravite: 'Majeure', titre: `[Responsive] ${dim} — balise viewport absente`, attendu: 'Balise <meta name="viewport" content="width=device-width, initial-scale=1"> présente', obtenu: d.vp, details: ['Correctif suggéré : ajouter <meta name="viewport" content="width=device-width, initial-scale=1"> dans le <head>'] });
    if (d.zoom) out.push({ ...base, gravite: 'Mineure', titre: `[Responsive] ${dim} — zoom bloqué`, attendu: 'Zoom autorisé (pas de user-scalable=no ni maximum-scale=1)', obtenu: d.zoom, details: ['Correctif suggéré : retirer user-scalable=no / maximum-scale=1 de la balise viewport'] });
    if (d.small) out.push({ ...base, gravite: 'Mineure', titre: `[Responsive] ${dim} — cibles tactiles trop petites`, attendu: 'Cibles tactiles d’au moins 24×24 px (idéalement 44×44 px)', obtenu: d.small, details: ['Correctif suggéré : min-width/min-height:44px (ou padding) sur les boutons et liens concernés'] });
    if (d.tiny.length) out.push({ ...base, gravite: 'Mineure', titre: `[Responsive] ${dim} — texte(s) trop petit(s)`, attendu: 'Texte d’au moins 12 px à ' + dim, obtenu: d.tiny[0], details: d.tiny.slice(1) });
  });
  return out;
}
/** Rapport d'exécution HTML autonome du test responsive : TOUTES les dimensions testées (conformes ou non), avec capture. */
/** Tableau des dimensions testées (conformes ou non), avec capture : réutilisé par le rapport du module Page. */
function respTableHtml(a) {
  const rows = a.rows.map((r, i) => { const m = r.measured; const dl = respDetailLines(r), det = dl.length ? '' : 'Aucun débordement', detHtml = dl.length ? dl.map(respEsc).join('<br>') : respEsc(det);
    const img = /^data:image\/(jpe?g|png);base64,[A-Za-z0-9+\/=]+$/.test(r.shot || '') ? `<img src="${r.shot}" alt="Capture ${r.asked.w} px" style="max-width:240px;border:1px solid #ddd;border-radius:6px">` : '<span class="meta">pas de capture</span>';
    const bimg = a.baseline && /^data:image\/jpeg;base64,[A-Za-z0-9+\/=]+$/.test(a.baseline.shot || '') ? `<img src="${a.baseline.shot}" alt="Avant : affichage normal" style="max-width:160px;border:1px solid #ddd;border-radius:6px"><div class="meta">${a.baseline.vw}×${a.baseline.vh} px</div>` : '<span class="meta">—</span>';
    const zoom = (r.crops || []).filter(c => /^data:image\/jpeg;base64,[A-Za-z0-9+\/=]+$/.test(c.img || '')).map(c => `<div class="meta" style="margin-top:4px">🔍 ${respEsc(c.label)}</div><img src="${c.img}" alt="Zoom ${respEsc(c.label)}" style="max-width:240px;border:1px solid #ddd;border-radius:6px">`).join('');
    return `<tr><td>${i + 1}</td><td><b>${r.asked.w} × ${r.asked.h} px</b><div class="meta">${respEsc(r.label)}</div></td><td>${m.vw} × ${m.vh} px (×${m.dpr})${m.vw !== r.asked.w ? ' ⚠' : ''}</td><td class="${r.ok ? 'ok' : 'ko'}">${r.ok ? '✅ Conforme' : '❌ Écart'}</td><td>${detHtml}</td><td>${bimg}</td><td>${img}${zoom}</td></tr>`; }).join('');
  return `<table><thead><tr><th>N°</th><th>Dimension demandée</th><th>Mesurée dans la page</th><th>Résultat</th><th>Détail</th><th>Avant</th><th>Après (dimension émulée)</th></tr></thead><tbody>${rows}</tbody></table>`;
}
function respReportHtml(title, a, url) {
  const ko = a.rows.filter(r => !r.ok).length;
  return `<!doctype html><html lang="${(self.qaLangCode ? self.qaLangCode() : 'fr')}"><head><meta charset="utf-8"><title>${respEsc(title)}</title><style>body{font:14px system-ui,sans-serif;margin:24px;color:#111}h1{font-size:20px}table{border-collapse:collapse;width:100%}th,td{border:1px solid #d4d4d8;padding:6px 8px;vertical-align:top;text-align:left}th{background:#f4f4f5}.meta{color:#6b7280;font-size:12px}.ok{color:#15803d;font-weight:700}.ko{color:#b91c1c;font-weight:700}</style></head><body>
<h1>${respEsc(title)}</h1><p class="meta">Page : ${respEsc(url || '')} · ${new Date().toLocaleString((self.qaLoc ? self.qaLoc() : 'fr-FR'))} · mode : ${a.mode === 'emulation' ? 'émulation d’appareil (largeurs exactes)' : 'redimensionnement de fenêtre — ' + respEsc(a.why || '')}</p>
<p>${a.rows.length} dimension(s) testée(s) — ${ko ? '<span class="ko">' + ko + ' écart(s)</span>' : '<span class="ok">aucun écart</span>'}</p>
${a.baseline && /^data:image\/jpeg;base64,[A-Za-z0-9+\/=]+$/.test(a.baseline.shot || '') ? `<h2 style="font-size:16px">Avant : affichage normal (${a.baseline.vw}×${a.baseline.vh} px)</h2><img src="${a.baseline.shot}" alt="Capture avant l’émulation" style="max-width:420px;border:1px solid #ddd;border-radius:6px">` : ''}
${respTableHtml(a)}
<p class="meta">Analyse passive : rien n’a été modifié sur le site (émulation retirée après le test).</p></body></html>`;
}
