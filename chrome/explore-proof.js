// 🔭 Exploratoire — localisation des constats, preuves (captures avant / après), fiche bug HTML individuelle, pages testées.
// Lecture seule : repérage par cadre rouge temporaire, aucune modification durable de la page testée.
const _e2 = (s) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/** Dans la page : mode 'list' (ids → emplacements), 'scroll' (amène l'élément au centre), 'frame' (cadre rouge numéroté), 'clear'. */
function exploLoc(mode, ids, id, num) {
  if (mode === 'clear') { const o = document.getElementById('__qa_xloc'); if (o) o.remove(); return true; }
  const SKIP = 'script,style,noscript,#qa-agent-badge,#qa-agent-tag,#__qa_xloc';
  const vis = (el) => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none'; };
  const cssPath = (el) => {
    if (!el || el.nodeType !== 1) return '';
    if (el.id && document.querySelectorAll('#' + CSS.escape(el.id)).length === 1) return '#' + CSS.escape(el.id);
    const parts = []; let e = el;
    while (e && e.nodeType === 1 && parts.length < 5 && e !== document.body) {
      let p = e.tagName.toLowerCase();
      if (e.id) { parts.unshift(p + '#' + CSS.escape(e.id)); break; }
      const cls = [...e.classList].filter(c => !/^\d|[:\/]/.test(c)).slice(0, 2); if (cls.length) p += '.' + cls.map(c => CSS.escape(c)).join('.');
      const sib = e.parentElement ? [...e.parentElement.children].filter(x => x.tagName === e.tagName) : []; if (sib.length > 1) p += ':nth-of-type(' + (sib.indexOf(e) + 1) + ')';
      parts.unshift(p); e = e.parentElement;
    }
    return parts.join(' > ');
  };
  const txt = (el) => (el.innerText || el.alt || el.value || el.name || el.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim().slice(0, 80);
  const byText = (re) => { const out = []; const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); let n; while ((n = w.nextNode())) { const p = n.parentElement; if (!p || p.closest(SKIP) || !re.test(n.textContent)) continue; if (!out.includes(p)) out.push(p); if (out.length > 30) break; } return out; };
  const all = (s) => [...document.querySelectorAll(s)];
  const F = {
    fieldlabel: () => all('input:not([type=hidden]):not([type=submit]):not([type=button]):not([type=image]),select,textarea').filter(e => vis(e) && !(e.labels && e.labels.length) && !e.getAttribute('aria-label') && !e.getAttribute('aria-labelledby') && !e.title),
    imgbroken: () => all('img').filter(i => i.complete && i.naturalWidth === 0 && i.currentSrc !== ''),
    u_submit: () => all('form').filter(f => f.querySelectorAll('input:not([type=hidden]):not([type=submit]):not([type=button]),select,textarea').length >= 2 && !f.querySelector('button:not([type=button]),input[type=submit],input[type=image]')),
    u_required: () => all('[required],[aria-required=true]').filter(vis),
    u_emptysec: () => all('h2,h3').filter(h => vis(h) && !h.closest('nav,header,footer,[class*=slider],[class*=carousel],[class*=swiper],[class*=slick],[aria-hidden=true]') && (() => { const n = h.nextElementSibling; if (n) return !(n.innerText || '').trim() && !n.querySelector('img,svg,video,iframe,canvas,input,select,button,a'); return false; })()),
    u_zero: () => byText(/\b(0|aucun)\s+(résultat|produit|article)s?\b/i),
    u_home: () => { const h = document.querySelector('header'); return h ? [h] : []; },
    u_crumb: () => { const h = document.querySelector('main h1,h1'); return h ? [h] : []; },
    r_date: () => byText(/\b\d{1,2}\/\d{1,2}\/\d{2,4}\b|\b\d{4}-\d{2}-\d{2}\b|\b\d{1,2}\s(janv|févr|mars|avr|mai|juin|juil|août|sept|oct|nov|déc)\w*\.?\s\d{4}|\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.? \d{1,2},? \d{4}\b/i),
    r_currency: () => byText(/\d\s?(\$|£|USD|GBP)|(\$|£)\s?\d/),
    r_empty: () => byText(/^\s*(prix|quantit\w*|total|ref\w*|stock|statut|date|nom|e-?mail|téléphone)\s*:\s*(?:[-—–]|n\/?a|nc|null|undefined)?\s*$/i),
    r_mojibake: () => byText(/Ã[©¨ ªâ®´¹»§]|â€[™œ“”¦]|Â[ °«»]|\uFFFD/),
    r_entities: () => byText(/&(amp|lt|gt|nbsp|quot|#\d+);|<\/?[a-z][a-z0-9]*[^>]*>/i),
    r_dupcards: () => { const seen = new Map(), out = []; all('li,article,[class*=card],[class*=product]').filter(vis).forEach(e => { const t = (e.innerText || '').replace(/\s+/g, ' ').trim(); if (t.length < 12 || t.length > 300 || e.querySelector('li,article')) return; if (seen.has(t)) out.push(e); else seen.set(t, e); }); return out; },
    r_number: () => all('input[type=number]').filter(i => { const v = parseFloat(i.value), mn = parseFloat(i.min), mx = parseFloat(i.max); return (!isNaN(v) && ((!isNaN(mn) && v < mn) || (!isNaN(mx) && v > mx))) || (!isNaN(mn) && !isNaN(mx) && mn > mx); }),
    r_seldup: () => all('select').filter(s => { const t = [...s.options].map(o => o.text.trim()).filter(Boolean); return new Set(t).size < t.length; }),
    r_distort: () => all('img').filter(i => { if (!i.naturalWidth || !i.naturalHeight || !vis(i)) return false; const r = i.getBoundingClientRect(); const cs = getComputedStyle(i); if (/cover|contain|scale-down/.test(cs.objectFit)) return false; return Math.abs((r.width / r.height) / (i.naturalWidth / i.naturalHeight) - 1) > .15 && r.width > 40; }),
    r_stock: () => all('button,input[type=submit],a').filter(b => /ajouter au panier|add to cart/i.test(b.innerText || b.value || '') && vis(b)),
    r_promo: () => all('del,s,strike')
  };
  if (mode === 'list') {
    const out = {};
    (ids || []).forEach(k => { const bid = String(k).replace(/^s\d+-/, ''); if (!F[bid]) return; try { const els = F[bid](); if (els.length) out[k] = { n: els.length, items: els.slice(0, 3).map(e => ({ sel: cssPath(e), txt: txt(e) })) }; } catch (_) { /* repère facultatif */ } });
    return out;
  }
  const f = F[String(id).replace(/^s\d+-/, '')]; let el = null; try { el = f ? f()[0] : null; } catch (_) { el = null; }
  if (!el) return { found: false };
  if (mode === 'scroll') { el.scrollIntoView({ block: 'center', inline: 'center' }); return { found: true }; }
  el.scrollIntoView({ block: 'center', inline: 'center' });
  const b = el.getBoundingClientRect(); const old = document.getElementById('__qa_xloc'); if (old) old.remove();
  const box = document.createElement('div'); box.id = '__qa_xloc'; box.setAttribute('data-qa-ignore', '1');
  box.style.cssText = `position:fixed;left:${b.left - 5}px;top:${b.top - 5}px;width:${b.width + 10}px;height:${b.height + 10}px;border:3px solid #e11d48;border-radius:8px;box-shadow:0 0 0 2px #fff,0 0 0 6px rgba(225,29,72,.28);z-index:2147483646;pointer-events:none`;
  if (num) { const t = document.createElement('div'); t.textContent = String(num); t.style.cssText = 'position:absolute;left:-3px;top:-24px;background:#e11d48;color:#fff;font:700 13px/20px system-ui,sans-serif;padding:0 7px;border-radius:10px'; box.appendChild(t); }
  document.documentElement.appendChild(box); return { found: true };
}

const exploShot = async (windowId) => { try { await new Promise(r => setTimeout(r, 650)); return await chrome.tabs.captureVisibleTab(windowId, { format: 'jpeg', quality: 65 }); } catch (_) { return null; } };

/** Preuves d'un écart : fenêtre neuve, capture AVANT (page / avant le clic) et APRÈS (élément encadré / après le clic). */
async function exploProofFor(r, ctx) {
  const url = (r.replay && r.replay.url) || (r.pages && r.pages[0] && r.pages[0].url) || (ctx && ctx.url) || r.pageUrl || '';
  if (!/^https?:/.test(url)) return null;
  const w = await chrome.windows.create({ url, focused: false, type: 'normal', width: 1280, height: 900 }); const tabId = w.tabs && w.tabs[0] && w.tabs[0].id;
  try {
    await exploSettle(tabId, 15000); await sleep(600);
    const run = async (func, args, main) => { const [x] = await chrome.scripting.executeScript({ target: { tabId }, func, args, ...(main ? { world: 'MAIN' } : {}) }); return x && x.result; };
    if (r.replay) {
      const bf = await qaProofShot({ id: tabId, windowId: w.id }, [{ text: r.replay.text }, ...(r.replay.href ? [{ sel: 'a[href="' + String(r.replay.href).replace(/"/g, '') + '"]' }] : [])], `Élément cliqué : « ${String(r.replay.text || '').slice(0, 60)} »`, exploShot);
      const before = bf.shot || await exploShot(w.id);
      const c = await run(exploClickInPage, [r.replay.text, false, EXPLO_RISK.source, r.replay.href ? { href: r.replay.href, exact: true } : {}], true);
      if (!c || !c.ok) return before ? { before, after: null, url, at: Date.now(), note: 'élément introuvable pour l’après' } : null;
      await exploSettle(tabId, 8000); const after = await exploShot(w.id);
      return { before, after, url, at: Date.now() };
    }
    const bid = String(r.id).replace(/^s\d+-/, '');
    await run(exploLoc, ['scroll', null, bid, 0]); const before = await exploShot(w.id);
    const specs = exploProofSpecs(r, bid);
    const pr = await qaProofShot({ id: tabId, windowId: w.id }, specs, exploProofBanner(r), exploShot);
    if (pr.framed && pr.shot) return { before, after: pr.shot, url, at: Date.now(), framed: true, note: '' };
    const fr = await run(exploLoc, ['frame', null, bid, 1]); const after = await exploShot(w.id);
    return { before, after: after || pr.shot, url, at: Date.now(), framed: !!(fr && fr.found), note: fr && fr.found ? '' : 'Écart global à la page (pas d’élément précis) : le bandeau de la capture l’indique' + (pr.shot ? '' : ' ; capture de la page entière') };
  } finally { try { await chrome.windows.remove(w.id); } catch (_) { /* fermée */ } }
}
/** Repères à cadrer pour un écart : sélecteurs relevés, sinon familles connues, sinon rien (écart global : bandeau seul). */
function exploProofSpecs(r, bid) {
  const sp = [];
  (r.locSels || []).slice(0, 4).forEach(sel => sp.push({ sel: String(sel) }));
  if (r.loc && r.loc.items) r.loc.items.forEach(i => sp.push({ sel: i.sel, text: i.txt }));
  const K = { overflow: 'overflow', targets: 'smalltarget', dupids: 'dupid', btnname: 'emptyname', linkname: 'emptyname', linkgeneric: 'genericlink', emptyhref: 'deadlink', imgalt: 'noalt', price: 'price', h1: 'h1', headings: 'h1', skiplink: 'head', search: 'head', fieldtype: 'form' };
  if (K[bid]) sp.push({ kind: K[bid] });
  return sp;
}
function exploProofBanner(r) { return `${String(r.label || '').replace(/^🖱[^·]*·\s*/, '')} — ${String(r.constat || '').replace(/\s+/g, ' ').slice(0, 110)}`; }
/** Repère l'élément dans l'onglet actif (6 s) si c'est la bonne page. */
async function exploHighlight(r, tab) {
  const want = (r.pages && r.pages[0] && r.pages[0].url) || r.pageUrl || '';
  if (!tab || (want && tab.url.split('#')[0] !== want.split('#')[0])) return { found: false, why: 'ouvre d’abord cette page dans l’onglet testé : ' + want };
  const bid = String(r.id).replace(/^s\d+-/, '');
  const [x] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: exploLoc, args: ['frame', null, bid, 1] });
  setTimeout(() => chrome.scripting.executeScript({ target: { tabId: tab.id }, func: exploLoc, args: ['clear'] }).catch(() => {}), 6000);
  return (x && x.result) || { found: false };
}

function exploLocHtml(r, o = {}) {
  const L = r.loc; const pg = (r.pages && r.pages[0]) || {}; const url = pg.url || r.pageUrl || '';
  let h = L ? `📍 <b>${L.n}</b> élément(s)` + L.items.map(i => `<div class="meta"><code>${_e2(i.sel || '—')}</code>${i.txt ? ' « ' + _e2(i.txt) + ' »' : ''}</div>`).join('') : '<div class="meta">📍 ' + (r.replay ? 'élément cliqué' : 'page entière') + '</div>';
  if (r.loc === undefined && r.replay) h = `📍 ${_e2(r.replay.text || '')}`;
  if (url) h += `<div class="meta">${o.plain ? _e2(url) : `<a href="${_e2(url)}" target="_blank" rel="noopener">${_e2(url)}</a>`}</div>`;
  if (!o.plain && !r.replay && L) h += `<div><button type="button" data-loc="${_e2(r.id)}">📍 Repérer</button></div>`;
  return h;
}
function exploProofHtml(r, o = {}) {
  const P = r.proof; if (!P || (!P.before && !P.after)) return o.plain ? '' : '<div class="meta">—</div>';
  const im = (src, lbl) => src ? `<div style="display:inline-block;margin:2px;text-align:center"><div class="meta">${lbl}</div><img src="${src}" alt="${lbl}" ${o.big ? 'style="max-width:100%;border:1px solid #ccc"' : `data-zoom="${_e2(r.id)}:${lbl}" style="width:110px;border:1px solid #ccc;cursor:zoom-in"`}></div>` : `<div class="meta">${lbl} : indisponible</div>`;
  return im(P.before, 'Avant') + im(P.after, 'Après') + (P.framed ? '<div class="meta">📍 L’élément en écart est encadré en rouge sur la capture « Après ».</div>' : '') + (P.note ? `<div class="meta">${_e2(P.note)}</div>` : '');
}
/** Pages testées (adresse + lien) déduites du contexte et des écarts. */
function exploTestedPages(rows, ctx) {
  const m = new Map(); const add = (u, t, err) => { if (u && !m.has(u)) m.set(u, { url: u, title: t || '', error: err || '' }); };
  (ctx.pages || []).forEach(p => add(p.url, p.title, p.error)); if (ctx.url) add(ctx.url);
  rows.forEach(r => (r.pages || []).forEach(p => add(p.url)));
  return [...m.values()];
}
function exploPagesHtml(rows, ctx, o = {}) {
  const ps = exploTestedPages(rows, ctx); if (!ps.length) return '';
  return `<ul class="meta-list">${ps.map(p => `<li>${o.plain ? _e2(p.url) : `<a href="${_e2(p.url)}" target="_blank" rel="noopener">${_e2(p.url)}</a>`}${p.title ? ' — ' + _e2(p.title) : ''}${p.error ? ' — illisible : ' + _e2(p.error) : ''}</li>`).join('')}</ul>`;
}
/** Fiche bug HTML autonome pour UN constat (sans passer par QA-ALM). */
function exploBugHtml(r, ctx, cfg) {
  const url = (r.pages && r.pages[0] && r.pages[0].url) || (ctx && ctx.url) || r.pageUrl || ''; const when = new Date().toLocaleString((self.qaLoc ? self.qaLoc() : 'fr-FR'));
  const steps = r.path ? String(r.path).split('\n').map(x => `<li>${_e2(x)}</li>`).join('') + `<li>Observer le point signalé (${_e2(r.label)})</li>` : `<li>Ouvrir ${url ? `<a href="${_e2(url)}">${_e2(url)}</a>` : 'la page'}</li><li>Observer le point signalé (${_e2(r.label)})</li>`;
  const st = r.st === 'confirmed' ? '✅ Confirmé au retest' : r.st === 'notrepro' ? '⚪ Non reproduit' : '❔ À confirmer';
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Bug — ${_e2(r.label)}</title><style>body{font:14px/1.5 system-ui,sans-serif;margin:24px;max-width:960px;color:#111}h1{font-size:20px}h2{font-size:15px;margin:18px 0 4px;border-bottom:1px solid #ddd}.b{display:inline-block;border-radius:10px;padding:1px 10px;font-weight:700;background:#fee2e2;color:#991b1b}.m{color:#555;font-size:12px}code{background:#f3f4f6;padding:0 4px;border-radius:4px}img{max-width:100%;border:1px solid #ccc}table{border-collapse:collapse}td{border:1px solid #ddd;padding:4px 8px;vertical-align:top}</style></head><body>
<h1>🐞 [Exploratoire] ${_e2(r.label)}</h1><p><span class="b">${_e2(r.grav)}</span> · ${st}${r.stAt ? ' · ' + _e2(r.stAt) : ''} · généré le ${_e2(when)}</p>
<h2>Écart constaté</h2><p>${_e2(r.constat)}</p><h2>Correction attendue</h2><p>${_e2(r.reco || '—')}</p>
<h2>Norme et ce qu’elle demande</h2><p>${(r.refs || []).map(x => `<b>${_e2(exploNormLbl(x.n))}</b> · ${_e2(x.ref)}`).join('<br>')}</p><p class="m">📖 ${_e2(exploWhy(r))}</p>
<h2>📍 Localisation</h2>${exploLocHtml(r, { plain: true })}
<h2>Étapes pour reproduire</h2><ol>${steps}</ol>
<h2>📸 Preuves (avant / après)</h2>${r.proof && (r.proof.before || r.proof.after) ? exploProofHtml(r, { big: true }) : '<p class="m">Aucune capture jointe (utiliser « 📸 Preuves » ou « 🔁 Retester » dans le module).</p>'}
${(r.pages || []).length > 1 ? `<h2>Pages concernées (${r.pages.length})</h2><ul>${r.pages.map(p => `<li><a href="${_e2(p.url)}">${_e2(p.url)}</a>${p.constat ? ' — ' + _e2(p.constat) : ''}</li>`).join('')}</ul>` : ''}
<p class="m">Normes appliquées : ${((cfg && cfg.norms) || []).map(n => _e2(exploNormLbl(n))).join(', ') || '—'} · Exploration passive du module 🔭 Exploratoire de l’agent QA : constat à confirmer par l’équipe.</p></body></html>`;
}
