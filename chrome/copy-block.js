// 📋 Rapport à copier-coller : le contenu est découpé en blocs modifiables (clic dans un bloc pour écrire),
// réordonnables (↑ ↓) et supprimables (🗑). « Copier » place dans le presse-papiers le HTML (styles en ligne, images intégrées)
// et sa version texte : collé dans Jira, Confluence, un e-mail ou Word, il garde tableaux, couleurs et images.
function copyBlockOpen(container, html, title) {
  const esc = (t) => String(t ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const tmp = document.createElement('div'); tmp.innerHTML = html;
  const parts = [...tmp.children].filter(n => n.textContent.trim() || n.querySelector('img'));
  container.innerHTML = `<div class="cb-wrap"><div class="cb-bar"><b>📋 ${esc(title || 'Rapport')}</b> <span class="meta">— clique dans un bloc pour le modifier ; ↑ ↓ pour le déplacer, 🗑 pour le retirer.</span>
      <div class="acts"><button class="primary" data-cb-a="copy">📋 Copier (texte et images)</button><button data-cb-a="html">⬇ HTML</button><button data-cb-a="close">Fermer</button></div><div class="meta" data-cb-st></div></div>
    <div class="cb-doc">${parts.map((p, i) => `<div class="cb-blk" data-i="${i}"><div class="cb-ctl" contenteditable="false"><span class="meta">${esc(p.dataset.cb || 'bloc')}</span><button type="button" data-cb-a="up" title="Monter ce bloc" aria-label="Monter le bloc">↑</button><button type="button" data-cb-a="down" title="Descendre ce bloc" aria-label="Descendre le bloc">↓</button><button type="button" class="trk-bin" data-cb-a="del" title="Retirer ce bloc du rapport" aria-label="Retirer le bloc">🗑</button></div><div class="cb-body" contenteditable="true" spellcheck="true">${p.innerHTML}</div></div>`).join('')}</div></div>`;
  const doc = container.querySelector('.cb-doc'), st = container.querySelector('[data-cb-st]');
  const out = () => [...doc.querySelectorAll('.cb-body')].map(b => b.innerHTML).join('\n');
  const text = () => [...doc.querySelectorAll('.cb-body')].map(b => b.innerText.trim()).filter(Boolean).join('\n\n');
  const wrapHtml = (h) => `<html><body><meta charset="utf-8"><div style="font-family:Segoe UI,Arial,sans-serif;font-size:13px;color:#1f2937">${h}</div></body></html>`;
  async function copy() {
    const h = wrapHtml(out());
    try {
      if (navigator.clipboard && window.ClipboardItem) { await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([h], { type: 'text/html' }), 'text/plain': new Blob([text()], { type: 'text/plain' }) })]); return true; }
    } catch (_) { /* repli ci-dessous */ }
    const z = document.createElement('div'); z.style.cssText = 'position:fixed;left:-9999px;top:0'; z.innerHTML = out(); document.body.appendChild(z);
    const r = document.createRange(); r.selectNodeContents(z); const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r);
    let ok = false; try { ok = document.execCommand('copy'); } catch (_) { ok = false; } sel.removeAllRanges(); z.remove(); return ok;
  }
  container.querySelector('.cb-wrap').addEventListener('click', async (ev) => {
    const b = ev.target.closest('[data-cb-a]'); if (!b) return; const a = b.dataset.cbA, blk = b.closest('.cb-blk');
    if (a === 'del' && blk) { blk.remove(); return; }
    if (a === 'up' && blk && blk.previousElementSibling) { blk.parentNode.insertBefore(blk, blk.previousElementSibling); return; }
    if (a === 'down' && blk && blk.nextElementSibling) { blk.parentNode.insertBefore(blk.nextElementSibling, blk); return; }
    if (a === 'close') { container.innerHTML = ''; return; }
    if (a === 'html') { if (typeof download === 'function') download('<!doctype html>' + wrapHtml(out()).replace('<html>', '<html lang="fr">'), 'rapport-' + String(title || 'qa').toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40) + '.html', 'text/html'); return; }
    if (a === 'copy') { const ok = await copy(); st.textContent = ok ? '✔ Copié : colle-le (Ctrl+V) dans Jira, Confluence, un e-mail ou Word. Certaines applications ne gardent pas les images intégrées : utilise alors ⬇ HTML.' : '⚠ Copie refusée par le navigateur : sélectionne les blocs et fais Ctrl+C, ou utilise ⬇ HTML.'; }
  });
  window.__cbLast = { html: out, text };
  return container;
}
