/* ⤢ Agrandir un champ : sur tous les champs texte et zones de texte, un bouton ⤢ apparaît au focus et ouvre une grande zone d'édition.
   Les zones de texte sont aussi redimensionnables à la main (poignée). Aucun changement de mise en page : le bouton est flottant. */
(function () {
  if (window.__agrandir) return; window.__agrandir = true;
  const st = document.createElement('style');
  st.textContent = `textarea{resize:vertical;max-width:100%}
  #agrBtn{position:fixed;z-index:2147483000;width:22px;height:22px;padding:0;border:1px solid var(--bd,#ccc);border-radius:6px;background:var(--card,#fff);color:var(--txt,#111);cursor:pointer;font:13px/1 system-ui;display:none;box-shadow:0 1px 4px rgba(0,0,0,.25)}
  #agrBtn:focus-visible{outline:2px solid #6d28d9}
  #agrOv{position:fixed;inset:0;z-index:2147483001;background:rgba(0,0,0,.45);display:flex;align-items:center;justify-content:center;padding:12px}
  #agrBox{background:var(--card,#fff);color:var(--txt,#111);border:1px solid var(--bd,#ccc);border-radius:10px;padding:10px;width:min(900px,100%);max-height:94vh;display:flex;flex-direction:column;gap:8px;font:14px system-ui}
  #agrBox textarea{width:100%;min-height:50vh;resize:vertical;font:14px/1.45 system-ui;box-sizing:border-box;color:inherit;background:var(--bg,transparent);border:1px solid var(--bd,#ccc);border-radius:8px;padding:8px}
  #agrBox .r{display:flex;gap:8px;justify-content:flex-end}`;
  document.head.appendChild(st);
  const btn = document.createElement('button'); btn.id = 'agrBtn'; btn.type = 'button'; btn.textContent = '⤢'; btn.title = 'Agrandir ce champ'; btn.setAttribute('aria-label', 'Agrandir ce champ');
  document.body.appendChild(btn);
  let cur = null;
  const ok = (el) => el && el.matches && !el.readOnly && !el.disabled && !el.closest('#agrOv') && !el.hasAttribute('data-noexpand') && (el.matches('textarea') || (el.matches('input') && /^(text|search|url|email|)$/.test(el.getAttribute('type') || '')));
  const place = () => { if (!cur || !document.contains(cur)) { btn.style.display = 'none'; return; } const r = cur.getBoundingClientRect(); if (r.width < 70 || r.height < 14 || r.bottom < 0 || r.top > innerHeight) { btn.style.display = 'none'; return; } btn.style.display = 'block'; btn.style.left = Math.max(0, r.right - 26) + 'px'; btn.style.top = Math.max(0, r.top - 11) + 'px'; };
  document.addEventListener('focusin', (e) => { if (ok(e.target)) { cur = e.target; place(); } });
  document.addEventListener('focusout', (e) => { setTimeout(() => { if (document.activeElement !== btn && !ok(document.activeElement)) { cur = null; place(); } }, 150); });
  addEventListener('scroll', place, true); addEventListener('resize', place);
  btn.addEventListener('mousedown', (e) => e.preventDefault());
  btn.addEventListener('click', () => {
    const el = cur; if (!el) return;
    const ov = document.createElement('div'); ov.id = 'agrOv';
    const lbl = el.getAttribute('aria-label') || el.placeholder || el.title || 'Champ';
    ov.innerHTML = `<div id="agrBox" role="dialog" aria-modal="true" aria-labelledby="agrT"><b id="agrT"></b><textarea aria-labelledby="agrT"></textarea><div class="r"><button type="button" data-no>Annuler</button><button type="button" data-ok class="primary">Appliquer (Ctrl+Entrée)</button></div></div>`;
    ov.querySelector('#agrT').textContent = '⤢ ' + lbl.slice(0, 120);
    const ta = ov.querySelector('textarea'); ta.value = el.value; document.body.appendChild(ov); ta.focus();
    const close = () => { ov.remove(); try { el.focus(); } catch (_) { /* champ disparu */ } };
    const apply = () => { el.value = ta.value; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); close(); };
    ov.querySelector('[data-no]').onclick = close; ov.querySelector('[data-ok]').onclick = apply;
    ov.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) apply(); });
  });
})();
