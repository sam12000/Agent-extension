// Popup : sections repliables (état mémorisé dans ce navigateur).
(function () {
  const $ = (s) => document.querySelector(s);
  let state = {};
  try { state = JSON.parse(localStorage.getItem('popFold') || '{}'); } catch (_) { state = {}; }
  const save = () => { try { localStorage.setItem('popFold', JSON.stringify(state)); } catch (_) { /* stockage indisponible */ } };
  const st = document.createElement('style');
  st.textContent = 'details.pf{margin:6px 0;border:1px solid rgba(127,127,127,.25);border-radius:8px;padding:4px 8px}details.pf>summary{cursor:pointer;font-weight:700;font-size:13px;padding:4px 0}details.pf[open]>summary{margin-bottom:2px}';
  document.head.appendChild(st);
  function group(id, title, start, end) {
    if (!start || !end || start.parentNode !== end.parentNode) return;
    const nodes = []; let n = start;
    while (n) { nodes.push(n); if (n === end) break; n = n.nextSibling; }
    if (nodes[nodes.length - 1] !== end) return;
    const d = document.createElement('details'); d.className = 'pf'; d.dataset.pf = id; d.open = state[id] === true; // repliés par défaut ; l'état choisi ensuite est mémorisé
    const s = document.createElement('summary'); s.textContent = title;
    start.parentNode.insertBefore(d, start); d.appendChild(s); nodes.forEach(x => d.appendChild(x));
    d.addEventListener('toggle', () => { state[id] = d.open; save(); });
  }
  const bs = [...document.querySelectorAll('body > b')];
  const lab = (t) => [...document.querySelectorAll('body > label')].find(l => l.textContent.trim().startsWith(t));
  group('saved', '🗂 Scénario sauvegardé', bs[0], $('#runScn'));
  group('smoke', '🧪 Parcours smoke prédéfini', bs[1], $('#closePopins') && $('#closePopins').parentNode);
  group('free', '🧠 Scénario libre (IA)', lab('Décris le scénario'), $('#planOut'));
  group('steps', '🪜 Étapes du parcours', lab('Étapes du parcours'), $('#tplSave') && $('#tplSave').parentNode);
  group('run', '▶ Lancer et exporter', lab('Profil de connexion'), $('#status'));
  bs.forEach(b => { if (b.closest('details.pf')) b.style.display = 'none'; });
  const all = document.createElement('a'); all.href = '#'; all.id = 'foldPop'; all.textContent = '⊟ Tout replier / déplier'; all.style.cssText = 'display:block;margin:0 0 8px;font-size:12px';
  const guide = $('#guide'); if (guide) guide.parentNode.insertBefore(all, guide);
  const ob = document.createElement('button'); ob.type = 'button'; ob.id = 'optDirect'; ob.textContent = '⚙ Options'; ob.title = 'Ouvrir directement les options (modèles IA, clés, modules, équipe)';
  ob.style.cssText = 'width:auto;margin:0 0 6px;padding:4px 12px;background:#ede9fe;color:#4c1d95;border:1px solid #c4b5fd;border-radius:8px;font-weight:700;cursor:pointer';
  ob.onclick = () => { try { chrome.runtime.openOptionsPage(); } catch (_) { window.open(chrome.runtime.getURL('options.html')); } };
  all.parentNode.insertBefore(ob, all);
  all.onclick = (ev) => { ev.preventDefault(); const ds = [...document.querySelectorAll('details.pf')]; const open = ds.some(d => d.open); ds.forEach(d => { d.open = !open; }); };
})();
