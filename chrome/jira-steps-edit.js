// ✏️ Carte « Tickets de test » : lire les étapes d'un ticket, les MODIFIER (texte, données, attendu, ordre, ajout, suppression),
// fixer la PAGE à tester et le BLOC à tester (sélecteur CSS ou description) avant l'exécution.
// Rien n'est écrit dans Jira (lecture seule) ; les modifications ne vivent que dans cette exécution.
(function () {
  if (typeof document === 'undefined') return;
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const BLOCK_TAG = '[Bloc à tester]';
  /** Cas prêt pour l'agent : applique la page et le bloc saisis (le bloc devient une consigne dans les préconditions). */
  function jseFinalize(c) {
    const o = JSON.parse(JSON.stringify(c)); const blk = String(o.scopeBlock || '').trim();
    o.preconditions = String(o.preconditions || '').split('\n').filter(l => !l.startsWith(BLOCK_TAG)).join('\n').trim();
    if (blk) o.preconditions = (o.preconditions ? o.preconditions + '\n' : '') + `${BLOCK_TAG} ${blk} — ne consulte, n’agis et ne contrôle QUE dans ce bloc de la page ; n’en sors pas.`;
    o.steps = (o.steps || []).filter(s => String(s.action || '').trim());
    o.source = (o.edited ? 'Jira · étapes modifiées · ' : '') + String(o.source || '').replace(/^Jira · étapes modifiées · /, '');
    return o;
  }
  function jseMount(card, { q, keysOf }) {
    const box = document.createElement('fieldset'); box.dataset.jse = '1';
    box.innerHTML = `<legend><b>③ ✏️ Étapes, page et bloc à tester</b></legend>
      <div class="meta">Charge les étapes lues dans les tickets, puis <b>modifie-les</b> (texte, données, résultat attendu, ordre, ajout, suppression) et indique la <b>page</b> et le <b>bloc</b> à tester. Rien n’est écrit dans Jira ; les changements ne servent qu’à cette exécution.</div>
      <div class="acts"><button data-jse="load">📖 Charger les étapes des tickets</button></div>
      <div data-jse="list"></div>`;
    const anchor = q('slot'); anchor.parentNode.insertBefore(box, anchor);
    const list = box.querySelector('[data-jse=list]'); const cases = new Map();
    const stepRow = (s, i, id) => `<tr data-i="${i}"><td style="width:22px">${i + 1}</td><td><textarea data-f="action" rows="2" style="width:100%" placeholder="Action">${esc(s.action)}</textarea></td><td><input data-f="data" value="${esc(s.data)}" placeholder="Données" style="width:100%"></td><td><textarea data-f="expected" rows="2" style="width:100%" placeholder="Résultat attendu">${esc(s.expected)}</textarea></td><td style="white-space:nowrap"><button data-jse="up" title="Monter">⬆</button><button data-jse="down" title="Descendre">⬇</button><button data-jse="del" title="Supprimer l’étape">🗑</button></td></tr>`;
    const draw = () => {
      list.innerHTML = cases.size ? [...cases.values()].map(c => `<details open data-id="${esc(c.id)}" style="margin:6px 0"><summary><b>${esc(c.id.replace(/^JT-/, ''))}</b> ${esc(c.title)} <span class="meta">· ${c.steps.length} étape(s)${c.edited ? ' · ✏️ modifié' : ''}</span></summary>
        <label>📄 Page à tester (URL de départ)<input data-f="startUrl" value="${esc(c.startUrl)}" placeholder="https://… (vide = page de l’onglet actif ou détectée dans le ticket)"></label>
        <label>🧩 Bloc à tester (sélecteur CSS ou description : « panier », « #checkout »…)<input data-f="scopeBlock" value="${esc(c.scopeBlock || '')}" placeholder="vide = toute la page"></label>
        <div class="acts"><button data-jse="locate">📍 Repérer le bloc dans la page</button><span class="meta" data-jse="loc"></span></div>
        <table style="width:100%;border-collapse:collapse"><thead><tr><th>#</th><th>Action</th><th>Données</th><th>Attendu</th><th></th></tr></thead><tbody>${c.steps.map((s, i) => stepRow(s, i, c.id)).join('')}</tbody></table>
        <div class="acts"><button data-jse="add">➕ Ajouter une étape</button><button data-jse="drop">✖ Retirer ce cas</button></div></details>`).join('') : '<div class="meta">Aucune étape chargée : l’exécution relira les tickets telles qu’elles sont écrites.</div>';
    };
    const caseOf = (el) => cases.get(el.closest('details[data-id]').dataset.id);
    list.addEventListener('input', (e) => {
      const f = e.target.dataset && e.target.dataset.f; if (!f) return; const c = caseOf(e.target); if (!c) return;
      c.edited = true; const tr = e.target.closest('tr[data-i]');
      if (tr) c.steps[+tr.dataset.i][f] = e.target.value; else c[f] = e.target.value;
    });
    box.addEventListener('click', async (e) => {
      const b = e.target.closest('button[data-jse]'); if (!b) return; const k = b.dataset.jse;
      if (k === 'load') {
        const keys = keysOf(); if (!keys.length) { q('msg').textContent = 'Saisis d’abord au moins une clé de ticket.'; return; }
        b.disabled = true; q('msg').textContent = '📖 Lecture des étapes…';
        try {
          for (const key of keys) {
            if (cases.has('JT-' + key) && cases.get('JT-' + key).edited) continue; // jamais écraser tes modifications
            const t = await fetchJiraTest(key); const c = jiraTestToCase(t); c.scopeBlock = ''; cases.set(c.id, c);
          }
          draw(); q('msg').textContent = '✔ Étapes chargées : modifie-les puis lance l’exécution.';
        } catch (err) { q('msg').textContent = '❌ ' + err.message; } finally { b.disabled = false; }
        return;
      }
      const det = b.closest('details[data-id]'); if (!det) return; const c = cases.get(det.dataset.id); const tr = b.closest('tr[data-i]');
      if (k === 'add') c.steps.push({ action: '', data: '', expected: '' });
      else if (k === 'drop') cases.delete(c.id);
      else if (k === 'del' && tr) c.steps.splice(+tr.dataset.i, 1);
      else if ((k === 'up' || k === 'down') && tr) { const i = +tr.dataset.i, j = k === 'up' ? i - 1 : i + 1; if (j >= 0 && j < c.steps.length) [c.steps[i], c.steps[j]] = [c.steps[j], c.steps[i]]; }
      else if (k === 'locate') {
        const out = det.querySelector('[data-jse=loc]'), sel = String(c.scopeBlock || '').trim();
        if (!sel) { out.textContent = 'Saisis un sélecteur CSS.'; return; }
        try { const t = await getTab(); const r = await modRecapLocate(t.id, { sel }, 0); out.textContent = r && r.found ? '✔ Bloc repéré (cadre rouge 6 s).' : '⚠ Introuvable : ce n’est pas un sélecteur valide dans la page (une description libre reste utilisée telle quelle par l’agent).'; } catch (err) { out.textContent = '⚠ ' + err.message; }
        return;
      } else return;
      c.edited = true; draw();
    });
    draw();
    return { cases: () => [...cases.values()].map(jseFinalize), ids: () => [...cases.keys()], count: () => cases.size, edited: () => [...cases.values()].filter(c => c.edited).length, blocks: () => [...cases.values()].filter(c => String(c.scopeBlock || '').trim()).length, pages: () => [...cases.values()].filter(c => String(c.startUrl || '').trim()).length, _set: (c) => { cases.set(c.id, c); draw(); } };
  }
  window.jseMount = jseMount; window.jseFinalize = jseFinalize;
})();
