// 🔍 Zoom des pages de QA007 (panneau, options, popup, agents, guide, QA-ALM) : « Page » agrandit tout (texte et mise en page),
// « Police » agrandit seulement les textes. Réglages mémorisés (chrome.storage.local.qaZoom) et partagés entre toutes les pages de l'extension.
// Raccourcis : Alt + (+) / Alt + (−) pour la page, Alt + Maj + (+) / (−) pour les polices, Alt + 0 pour tout remettre à 100 %.
(function () {
  if (typeof document === 'undefined' || window.__qaZoom) return; window.__qaZoom = true;
  const KEY = 'qaZoom', STEPS = [0.7, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2];
  let cfg = { page: 1, font: 1 };
  const nearest = (v) => STEPS.reduce((a, b) => Math.abs(b - v) < Math.abs(a - v) ? b : a, 1);
  const step = (v, d) => { const i = STEPS.indexOf(nearest(v)); return STEPS[Math.max(0, Math.min(STEPS.length - 1, i + d))]; };
  const SIDE = !!document.getElementById('msgs');           // panneau : seul le contenu (#msgs) est zoomé, l’en-tête et la barre du bas gardent leur taille
  const root = SIDE ? document.getElementById('msgs') : document.documentElement;
  let widget = null, btn = null, obs = null, tmr = 0;
  const pct = (v) => Math.round(v * 100) + ' %';

  /** Police : chaque élément qui porte du texte reçoit sa taille de départ × facteur (les tailles d'origine sont remesurées à chaque passe). */
  function applyFont() {
    clearTimeout(tmr);
    const els = [...root.querySelectorAll('*')].filter(e => !(widget && widget.contains(e)));
    els.forEach(e => { if (e.__qaFs != null) { e.style.fontSize = e.__qaFs; delete e.__qaFs; } });   // retour aux tailles d'origine
    if (cfg.font === 1) return;
    const todo = [];
    els.forEach(e => { if (/^(SCRIPT|STYLE|SVG|PATH|IMG|CANVAS|NOSCRIPT)$/i.test(e.tagName)) return; if ([...e.childNodes].some(n => n.nodeType === 3 && n.nodeValue.trim()) || /^(INPUT|SELECT|TEXTAREA|BUTTON)$/.test(e.tagName)) todo.push([e, parseFloat(getComputedStyle(e).fontSize)]); });
    todo.forEach(([e, px]) => { if (!px) return; e.__qaFs = e.style.fontSize || ''; e.style.fontSize = (px * cfg.font).toFixed(2) + 'px'; });
  }
  const later = () => { if (cfg.font === 1) return; clearTimeout(tmr); tmr = setTimeout(applyFont, 600); };

  function apply() {
    root.style.zoom = cfg.page === 1 ? '' : String(cfg.page);
    if (widget) { if (!SIDE) widget.style.zoom = String(1 / cfg.page); const a = widget.querySelector('[data-z=pv]'), b = widget.querySelector('[data-z=fv]'); if (a) a.textContent = pct(cfg.page); if (b) b.textContent = pct(cfg.font); }
    applyFont();
    if (cfg.font !== 1 && !obs && root) { obs = new MutationObserver((ms) => { if (ms.some(m => [...m.addedNodes].some(n => !(widget && widget.contains(n))))) later(); }); obs.observe(root, { childList: true, subtree: true }); }
    if (cfg.font === 1 && obs) { obs.disconnect(); obs = null; }
  }
  const save = () => { try { chrome.storage.local.set({ [KEY]: cfg }); } catch (_) { /* hors extension */ } };
  const set = (p, f) => { if (p != null) cfg.page = p; if (f != null) cfg.font = f; apply(); save(); };

  function build() {
    if (widget || !document.body) return;
    widget = document.createElement('div'); widget.id = 'qa-zoom'; widget.setAttribute('data-qa-ignore', '1'); widget.setAttribute('data-eb-skip', '1');
    widget.hidden = true;
    widget.style.cssText = 'position:fixed;z-index:2147483000;font:12px system-ui,sans-serif;color:#0f172a;background:#fff;border:1px solid #94a3b8;border-radius:14px;box-shadow:0 4px 14px rgba(0,0,0,.3);padding:6px 8px;display:flex;align-items:center;gap:4px;flex-wrap:wrap;max-width:96vw';
    const B = 'border:0;background:#e2e8f0;color:#0f172a;border-radius:10px;min-width:24px;height:24px;cursor:pointer;font:600 13px system-ui,sans-serif;padding:0 6px';
    widget.innerHTML = `<span title="Page : texte et mise en page de la zone de lecture">Page</span><button type="button" data-z="p-" style="${B}" aria-label="Dézoomer la page">−</button><span data-z="pv" style="min-width:38px;text-align:center">100 %</span><button type="button" data-z="p+" style="${B}" aria-label="Zoomer la page">+</button>
      <span title="Police : textes seulement" style="margin-left:6px">A</span><button type="button" data-z="f-" style="${B}" aria-label="Réduire les polices">−</button><span data-z="fv" style="min-width:38px;text-align:center">100 %</span><button type="button" data-z="f+" style="${B}" aria-label="Agrandir les polices">+</button>
      <button type="button" data-z="r" style="${B}" title="Remettre à 100 % (Alt + 0)" aria-label="Réinitialiser le zoom">⟲</button>`;
    widget.addEventListener('click', (e) => { const k = e.target && e.target.dataset && e.target.dataset.z; if (!k) return; if (k === 'p-') set(step(cfg.page, -1)); else if (k === 'p+') set(step(cfg.page, 1)); else if (k === 'f-') set(null, step(cfg.font, -1)); else if (k === 'f+') set(null, step(cfg.font, 1)); else if (k === 'r') set(1, 1); });
    document.body.appendChild(widget);
    // Icône : dans l'en-tête du panneau, à côté de QA-ALM ; ailleurs, pastille flottante en bas à gauche
    btn = document.createElement('button'); btn.type = 'button'; btn.id = 'zoomBtn'; btn.textContent = '🔠'; btn.title = 'Zoom : page et polices (Alt + / Alt −, Alt 0 pour remettre à 100 %)'; btn.setAttribute('aria-expanded', 'false'); btn.setAttribute('data-eb-skip', '1');
    const alm = SIDE ? document.getElementById('almBtn') : null;
    if (alm && alm.parentNode) alm.parentNode.insertBefore(btn, alm);
    else { btn.style.cssText = 'position:fixed;left:8px;bottom:8px;z-index:2147483000;width:34px;height:34px;border-radius:50%;border:1px solid #94a3b8;background:#fff;cursor:pointer;font-size:16px;box-shadow:0 2px 8px rgba(0,0,0,.25)'; document.body.appendChild(btn); }
    const place = () => { const r = btn.getBoundingClientRect(); const bottom = r.top > innerHeight / 2; widget.style.left = Math.max(4, Math.min(r.left, innerWidth - 330)) + 'px'; if (bottom) { widget.style.top = ''; widget.style.bottom = (innerHeight - r.top + 4) + 'px'; } else { widget.style.bottom = ''; widget.style.top = (r.bottom + 4) + 'px'; } };
    const toggle = (on) => { widget.hidden = on == null ? !widget.hidden : !on; btn.setAttribute('aria-expanded', String(!widget.hidden)); if (!widget.hidden) place(); };
    btn.addEventListener('click', (e) => { e.stopPropagation(); toggle(); });
    document.addEventListener('click', (e) => { if (!widget.hidden && !widget.contains(e.target) && e.target !== btn) toggle(false); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !widget.hidden) toggle(false); });
    apply();
  }
  document.addEventListener('keydown', (e) => {
    if (!e.altKey || e.ctrlKey || e.metaKey) return; const k = e.key;
    const plus = k === '+' || k === '=' || e.code === 'Equal' || e.code === 'NumpadAdd', minus = k === '-' || k === '_' || e.code === 'Minus' || e.code === 'NumpadSubtract';
    if (plus || minus) { e.preventDefault(); const d = plus ? 1 : -1; if (e.shiftKey) set(null, step(cfg.font, d)); else set(step(cfg.page, d)); } else if (k === '0' || e.code === 'Digit0') { e.preventDefault(); set(1, 1); }
  }, true);
  try { chrome.storage.onChanged.addListener((ch, area) => { if (area === 'local' && ch[KEY] && ch[KEY].newValue && (ch[KEY].newValue.page !== cfg.page || ch[KEY].newValue.font !== cfg.font)) { cfg = { page: nearest(ch[KEY].newValue.page || 1), font: nearest(ch[KEY].newValue.font || 1) }; apply(); } }); } catch (_) { /* hors extension */ }
  const init = async () => { try { const v = (await chrome.storage.local.get(KEY))[KEY]; if (v) cfg = { page: nearest(v.page || 1), font: nearest(v.font || 1) }; } catch (_) { /* défauts */ } build(); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
  window.qaZoomSet = set;
})();
