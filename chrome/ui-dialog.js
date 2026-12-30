// 💬 Confirmations dans le panneau : confirm() / prompt() natifs ne s'affichent pas de façon fiable dans un panneau latéral
// d'extension (Chrome / Firefox) — ils répondent « non » sans rien montrer. Ces versions s'affichent dans la page elle-même.
(() => {
  if (window.panelConfirm) return;
  const css = document.createElement('style');
  css.textContent = `.qa-dlg{position:fixed;inset:0;background:#000a;z-index:2147483600;display:flex;align-items:center;justify-content:center;padding:12px}
    .qa-dlg>div{background:var(--card,#fff);color:var(--txt,#1d1d1d);border:1px solid var(--bd,#e3e3e6);border-radius:10px;box-shadow:0 8px 30px #0005;max-width:420px;width:100%;padding:14px 16px;font-size:13.5px}
    .qa-dlg p{margin:0 0 10px;white-space:pre-wrap}.qa-dlg input{width:100%;box-sizing:border-box;padding:6px 8px;background:var(--card,#fff);color:var(--txt,#1d1d1d);border:1px solid var(--bd,#ccc);border-radius:6px;margin-bottom:10px}
    .qa-dlg .qa-dlg-acts{display:flex;gap:8px;justify-content:flex-end}.qa-dlg button{padding:6px 14px;border-radius:6px;border:1px solid var(--bd,#ccc);background:var(--card,#fff);color:var(--txt,#1d1d1d);cursor:pointer;font-weight:600}
    .qa-dlg button.ok{background:#e31e24;border-color:#e31e24;color:#fff}`;
  (document.head || document.documentElement).appendChild(css);
  function open(text, { ok = 'Confirmer', cancel = 'Annuler', input = null } = {}) {
    return new Promise((resolve) => {
      const wrap = document.createElement('div'); wrap.className = 'qa-dlg'; wrap.setAttribute('role', 'dialog'); wrap.setAttribute('aria-modal', 'true');
      const box = document.createElement('div');
      const p = document.createElement('p'); p.textContent = text; box.appendChild(p);
      let inp = null;
      if (input !== null) { inp = document.createElement('input'); inp.value = input; box.appendChild(inp); }
      const acts = document.createElement('div'); acts.className = 'qa-dlg-acts';
      const bNo = document.createElement('button'); bNo.type = 'button'; bNo.textContent = cancel;
      const bOk = document.createElement('button'); bOk.type = 'button'; bOk.className = 'ok'; bOk.textContent = ok;
      acts.append(bNo, bOk); box.appendChild(acts); wrap.appendChild(box); document.body.appendChild(wrap);
      const done = (v) => { wrap.remove(); document.removeEventListener('keydown', key, true); resolve(v); };
      const key = (e) => { if (e.key === 'Escape') { e.preventDefault(); done(input !== null ? null : false); } else if (e.key === 'Enter') { e.preventDefault(); done(input !== null ? inp.value : true); } };
      document.addEventListener('keydown', key, true);
      bNo.onclick = () => done(input !== null ? null : false);
      bOk.onclick = () => done(input !== null ? inp.value : true);
      wrap.addEventListener('click', (e) => { if (e.target === wrap) done(input !== null ? null : false); });
      setTimeout(() => (inp || bOk).focus(), 0);
    });
  }
  window.panelConfirm = (text, opts) => open(text, opts);
  window.panelPrompt = (text, def = '', opts) => open(text, { ok: 'Valider', ...(opts || {}), input: String(def ?? '') });
})();
