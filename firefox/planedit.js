// ✏ Modifier le plan proposé AVANT son exécution ou sa transformation en cas de test (titre, préconditions, URL, étapes).

function openPlanEditor(p, el) {
  if (run && run.plan === p && typeof openLivePlanEditor === 'function') { openLivePlanEditor(p); return; }
  if (run) { add('err', 'Une exécution est en cours : modifie le plan après l’arrêt (ou ✏ Modifier les étapes restantes dans la barre d’exécution).'); return; }
  if (el.nextElementSibling && el.nextElementSibling.dataset && el.nextElementSibling.dataset.pe) return;
  const w = { steps: p.steps.map(s => ({ o: s, action: s.src ?? s.action, expected: s.srcExpected ?? s.expected })) };
  const ed = add('plan card-in', '', true); ed.dataset.pe = '1'; el.after(ed); el.hidden = true;
  const ta = 'width:100%;border:1px solid var(--bd);border-radius:6px;padding:4px;box-sizing:border-box';
  const read = () => { ed.querySelectorAll('[data-s]').forEach((n, i) => { if (w.steps[i]) { w.steps[i].action = n.querySelector('[data-f=a]').value; w.steps[i].expected = n.querySelector('[data-f=e]').value; } }); };
  const draw = () => {
    ed.innerHTML = `<h3>✏ Modifier le plan</h3>
      <label class="meta">Titre</label><input data-f="title" value="${esc(p.title || '')}" style="${ta}">
      <label class="meta">Préconditions</label><textarea data-f="pre" rows="2" style="${ta}">${esc(p.preconditions || '')}</textarea>
      <label class="meta">URL de départ (facultatif)</label><input data-f="url" value="${esc(p.startUrl || '')}" style="${ta}">
      <div class="sh">Étapes (${w.steps.length})</div>
      ${w.steps.map((s, i) => `<div class="mdl" data-s="${i}"><div class="meta"><b>Étape ${i + 1}</b>${s.o && s.o.site ? ' · site ' + esc(s.o.site) : ''}${s.o && s.o.squad ? ' · ' + esc(s.o.squad) : ''}</div>
        <textarea data-f="a" rows="2" style="${ta}" placeholder="Action">${esc(s.action)}</textarea><textarea data-f="e" rows="2" style="${ta};margin-top:3px" placeholder="Résultat attendu">${esc(s.expected)}</textarea>
        <div class="acts"><button data-pe="up" data-i="${i}" ${i === 0 ? 'disabled' : ''}>▲</button><button data-pe="down" data-i="${i}" ${i === w.steps.length - 1 ? 'disabled' : ''}>▼</button><button data-pe="ins" data-i="${i}" title="Insérer une étape après celle-ci">➕ Insérer après</button><button data-pe="del" data-i="${i}">🗑</button></div></div>`).join('')}
      <div class="acts"><button data-pe="add">➕ Ajouter une étape</button><button class="primary" data-pe="ok">💾 Appliquer au plan</button><button data-pe="cancel">Annuler</button></div><div class="meta" data-pe="msg"></div>`;
  };
  draw();
  ed.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-pe]'); if (!b) return;
    const k = b.dataset.pe, i = +b.dataset.i; read();
    if (k === 'cancel') { ed.remove(); el.hidden = false; return; }
    if (k === 'up' && i > 0) [w.steps[i - 1], w.steps[i]] = [w.steps[i], w.steps[i - 1]];
    else if (k === 'down' && i < w.steps.length - 1) [w.steps[i + 1], w.steps[i]] = [w.steps[i], w.steps[i + 1]];
    else if (k === 'del') w.steps.splice(i, 1);
    else if (k === 'add') w.steps.push({ o: null, action: '', expected: '' });
    else if (k === 'ins') w.steps.splice(i + 1, 0, { o: null, action: '', expected: '' });
    else if (k === 'ok') {
      const steps = w.steps.filter(s => String(s.action).trim());
      if (!steps.length) { ed.querySelector('[data-pe=msg]').textContent = '⚠ Garde au moins une étape avec une action.'; return; }
      const sub = (t) => (typeof substData === 'function' ? substData(t, p.vars || {}) : t);
      p.title = ed.querySelector('[data-f=title]').value.trim() || p.title;
      p.preconditions = ed.querySelector('[data-f=pre]').value.trim();
      p.startUrl = ed.querySelector('[data-f=url]').value.trim() || null;
      p.steps = steps.map(s => {
        const a = String(s.action).trim(), x = String(s.expected).trim() || 'L’étape se déroule sans erreur';
        if (s.o) { const o = s.o; o.action = sub(a); o.expected = sub(x); if ('src' in o) { o.src = a; o.srcExpected = x; } return o; }
        return { action: sub(a), expected: sub(x), site: null, squad: null, hint: '', figma: null };
      });
      p.replay = null; p.edited = true;
      const n = renderPlan(p, true); el.replaceWith(n); ed.remove();
      add('sys', `✏ Plan modifié : ${p.steps.length} étape(s). Tu peux l’exécuter, le transformer en cas de test ou l’ajouter aux scénarios.`);
      return;
    }
    draw();
  });
  ed.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}
