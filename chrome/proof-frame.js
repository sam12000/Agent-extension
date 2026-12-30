// 🎯 Preuves cadrées — toutes les captures de preuve montrent l'élément ou le bloc en écart : cadre rouge numéroté + bandeau d'explication.
// Lecture seule : le repère est posé le temps de la capture puis retiré, aucune modification durable de la page testée.
// Spécification d'un repère : { sel: 'css', text: 'texte exact ou partiel d'un élément', label: 'court libellé' } (sel prioritaire, text en secours).

/** Exécuté dans la page. mode 'frame' : cadre les éléments (max 5), amène le 1er au centre, pose un bandeau ; mode 'clear' : retire tout. */
function qaFrameInPage(mode, specs, banner) {
  const ID = '__qa_pf';
  const old = document.getElementById(ID); if (old) old.remove();
  if (mode === 'clear') return { ok: true };
  const SKIP = '#__qa_pf,#__qa_xloc,#qa-agent-badge,#qa-agent-tag,#qa-ana-ctl,#meca-host,#smoke-host,#qa-sel-host';
  const vis = (el) => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none'; };
  const KIND = {
    overflow: () => [...document.querySelectorAll('body *')].filter((e) => !e.closest(SKIP) && e.getBoundingClientRect().right > innerWidth + 2 && vis(e)).slice(0, 3),
    smalltarget: () => [...document.querySelectorAll('a,button,input:not([type=hidden]),select,[role=button]')].filter((e) => !e.closest(SKIP) && vis(e) && (e.getBoundingClientRect().width < 24 || e.getBoundingClientRect().height < 24)).slice(0, 3),
    dupid: () => { const m = {}; document.querySelectorAll('[id]').forEach((e) => { (m[e.id] = m[e.id] || []).push(e); }); return Object.values(m).filter((l) => l.length > 1).slice(0, 2).map((l) => l[1]); },
    emptyname: () => [...document.querySelectorAll('a,button,[role=button]')].filter((e) => !e.closest(SKIP) && vis(e) && !(e.innerText || '').trim() && !e.getAttribute('aria-label') && !e.getAttribute('aria-labelledby') && !e.title && !e.querySelector('img[alt]:not([alt=""])')).slice(0, 3),
    genericlink: () => [...document.querySelectorAll('a')].filter((e) => !e.closest(SKIP) && vis(e) && /^(cliquez ici|ici|en savoir plus|lire la suite|voir plus|plus|more|click here|read more)$/i.test((e.innerText || '').trim())).slice(0, 3),
    deadlink: () => [...document.querySelectorAll('a')].filter((e) => !e.closest(SKIP) && vis(e) && (!e.getAttribute('href') || /^(#|javascript:)/i.test(e.getAttribute('href')))).slice(0, 3),
    noalt: () => [...document.querySelectorAll('img:not([alt])')].filter((e) => !e.closest(SKIP) && vis(e)).slice(0, 3),
    price: () => [...document.querySelectorAll('span,p,div,strong,b,del,s,ins,li,td')].filter((e) => !e.closest(SKIP) && e.children.length <= 2 && vis(e) && /\d[\d\s]*[.,]\d{1,2}\s?€|€\s?\d/.test((e.innerText || '').trim()) && (e.innerText || '').length < 40).slice(0, 3),
    h1: () => { const h = document.querySelector('h1'); return h && vis(h) ? [h] : []; },
    main: () => { const m = document.querySelector('main,[role=main]') || document.body; return [m]; },
    head: () => { const h = document.querySelector('header,[role=banner]'); return h && vis(h) ? [h] : []; },
    form: () => [...document.querySelectorAll('form')].filter(vis).slice(0, 2)
  };
  const find = (sp) => {
    let list = [];
    if (sp.kind && KIND[sp.kind]) { try { list = KIND[sp.kind]().filter(vis); } catch (_) { list = []; } if (list.length) return list; }
    if (sp.sel) { try { list = [...document.querySelectorAll(sp.sel)]; } catch (_) { list = []; } }
    if (!list.length && sp.text) {
      const t = String(sp.text).replace(/\s+/g, ' ').trim().toLowerCase(); if (t.length >= 2) {
        const cand = [...document.querySelectorAll('a,button,input,select,textarea,label,h1,h2,h3,h4,p,li,span,img,[role=button],[role=link]')].filter((e) => !e.closest(SKIP));
        const txt = (e) => String(e.innerText || e.value || e.alt || e.getAttribute('aria-label') || e.title || '').replace(/\s+/g, ' ').trim().toLowerCase();
        list = cand.filter((e) => txt(e) === t); if (!list.length) list = cand.filter((e) => txt(e).includes(t) && txt(e).length < t.length * 3 + 20);
      }
    }
    return list.filter(vis);
  };
  const els = []; (specs || []).forEach((sp, i) => { const f = find(sp); f.slice(0, sp.all || sp.kind ? 3 : 1).forEach((e) => { if (els.length < 5 && !els.some((x) => x.e === e)) els.push({ e, sp }); }); });
  const host = document.createElement('div'); host.id = ID; host.setAttribute('data-qa-ignore', '1'); host.style.cssText = 'position:fixed;left:0;top:0;width:100vw;height:100vh;pointer-events:none;z-index:2147483646';
  if (els.length) els[0].e.scrollIntoView({ block: 'center', inline: 'center' });
  els.forEach((x, i) => {
    const b = x.e.getBoundingClientRect();
    const f = document.createElement('div');
    f.style.cssText = `position:fixed;left:${Math.max(0, b.left - 5)}px;top:${Math.max(0, b.top - 5)}px;width:${Math.min(innerWidth, b.width + 10)}px;height:${Math.min(innerHeight, b.height + 10)}px;border:3px solid #e11d48;border-radius:6px;box-shadow:0 0 0 2px #fff,0 0 0 7px rgba(225,29,72,.28)`;
    const n = document.createElement('div'); n.textContent = String(i + 1); n.style.cssText = `position:absolute;left:-3px;top:${b.top < 26 ? '100%' : '-24px'};background:#e11d48;color:#fff;font:700 13px/20px system-ui,sans-serif;padding:0 7px;border-radius:10px`;
    f.appendChild(n); host.appendChild(f);
  });
  const bar = document.createElement('div');
  const msg = (banner || '').toString().slice(0, 160) || (els.length ? '' : 'Écart global : pas d’élément précis');
  if (msg || !els.length) {
    bar.textContent = (els.length ? '📍 ' : 'ℹ ') + (msg || 'Écart global à la page'); bar.style.cssText = 'position:fixed;left:8px;right:8px;bottom:8px;background:rgba(17,17,17,.92);color:#fff;font:600 13px/1.35 system-ui,sans-serif;padding:6px 10px;border-radius:8px;border-left:5px solid #e11d48';
    host.appendChild(bar);
  }
  document.documentElement.appendChild(host);
  return { ok: true, found: els.length, rects: els.map((x) => { const b = x.e.getBoundingClientRect(); return [Math.round(b.left), Math.round(b.top), Math.round(b.width), Math.round(b.height)]; }) };
}

/** Prend UNE capture de preuve cadrée sur l'écart. tab = { id, windowId }. Renvoie { shot, found, framed } ; jamais d'exception. */
async function qaProofShot(tab, specs, banner, shotFn) {
  const exec = async (mode) => { try { const [x] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: qaFrameInPage, args: [mode, specs || [], banner || ''] }); return (x && x.result) || null; } catch (_) { return null; } };
  const r = await exec('frame'); let shot = null;
  try { await new Promise((ok) => setTimeout(ok, 350)); shot = shotFn ? await shotFn(tab.windowId) : (typeof captureTab === 'function' ? await captureTab(tab.windowId) : null); } catch (_) { shot = null; }
  await exec('clear');
  return { shot, found: r ? r.found : 0, framed: !!(r && r.found), rects: r ? r.rects : [] };
}
