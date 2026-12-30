// 🌳 Versions — comparaison de profondeur : arborescence de deux sites (ou d'un site et de sa référence) regroupée à la
// profondeur 1 (domaine/chemin1) ou 2 (domaine/chemin1/chemin2), avec le nombre de pages trouvées dans chaque rubrique.
// Lecture seule : pages lues par requête GET (aucun clic, aucune saisie), liens du même domaine uniquement.

const VT_MAX_DEFAULT = 120;
/** Rubrique d'une adresse à la profondeur demandée : « /chemin1 » ou « /chemin1/chemin2 » (« / » pour l'accueil). */
function vtGroup(u, depth, base = 0) {
  let p; try { p = new URL(u).pathname; } catch (_) { return null; }
  const seg = p.split('/').filter(Boolean);
  // base = nombre de segments du chemin de référence (site A en /chemin1 → base 1) : la profondeur se compte à partir de lui
  return seg.length ? '/' + seg.slice(0, base + depth).join('/') : '/';
}
/** Chemin de référence d'une adresse (« /chemin1 » ou « / ») : périmètre de la comparaison. */
function vtScope(u) { try { const p = new URL(u).pathname.replace(/\/+$/, ''); return p || '/'; } catch (_) { return '/'; } }
const vtInScope = (path, scope) => scope === '/' || path === scope || path.startsWith(scope + '/');
/** Adresse normalisée (sans ancre, sans paramètres, sans / final). */
function vtNorm(u) { try { const x = new URL(u); x.hash = ''; x.search = ''; let s = x.href; if (s.endsWith('/') && x.pathname !== '/') s = s.slice(0, -1); return s; } catch (_) { return null; } }
const VT_SKIP = /\.(pdf|jpe?g|png|gif|webp|svg|ico|css|js|json|xml|zip|mp4|mp3|woff2?|ttf)$/i;
/** Parcourt le site depuis start (liens du même domaine, en largeur), lit au plus max pages, compte les pages par rubrique. */
async function vtCrawl(start, depth, max = VT_MAX_DEFAULT, onLog = () => {}) {
  const s0 = vtNorm(start); if (!s0) throw new Error('Adresse invalide : ' + start);
  const host = new URL(s0).host;
  // Site de référence en domaine/chemin1 : seules les pages partant de ce chemin sont parcourues et comparées
  const scope = vtScope(s0), base = scope === '/' ? 0 : scope.split('/').filter(Boolean).length;
  const seen = new Set([s0]), queue = [s0], fetched = []; let errors = 0;
  // Chemin de référence : l'accueil du domaine est aussi lu pour découvrir les pages du chemin (il n'est pas compté)
  const probe = new Set(); if (scope !== '/') { const root = new URL(s0).origin + '/'; probe.add(root); queue.push(root); }
  while (queue.length && fetched.length < max) {
    // les pages les moins profondes d'abord : l'arborescence est couverte avant le détail
    queue.sort((a, b) => new URL(a).pathname.split('/').length - new URL(b).pathname.split('/').length);
    if (probe.size && queue[0] !== s0 && queue.includes(s0)) { queue.splice(queue.indexOf(s0), 1); queue.unshift(s0); }
    const u = queue.shift();
    let html = '';
    try {
      const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 10000);
      const r = await fetch(u, { credentials: 'include', redirect: 'follow', signal: ctl.signal, cache: 'no-store' }); clearTimeout(t);
      if (!/text\/html/i.test(r.headers.get('content-type') || '')) { fetched.push(u); continue; }
      html = await r.text(); fetched.push(u);
      if (!r.ok) errors++;
    } catch (_) { errors++; fetched.push(u); continue; }
    if (fetched.length % 10 === 0) onLog(`… ${fetched.length} page(s) lue(s), ${seen.size} adresse(s) trouvée(s)`);
    const doc = new DOMParser().parseFromString(html, 'text/html');
    doc.querySelectorAll('a[href]').forEach(a => {
      const raw = a.getAttribute('href') || ''; if (/^(mailto|tel|javascript|#)/i.test(raw)) return;
      let abs; try { abs = new URL(raw, u).href; } catch (_) { return; }
      const n = vtNorm(abs); if (!n || seen.has(n)) return;
      let x; try { x = new URL(n); } catch (_) { return; }
      if (x.host !== host || VT_SKIP.test(x.pathname) || !vtInScope(x.pathname.replace(/\/+$/, '') || '/', scope)) return;
      seen.add(n); queue.push(n);
    });
  }
  const groups = {};
  seen.forEach(u => { if (probe.has(u)) return; const g = vtGroup(u, depth, base); if (g) (groups[g] = groups[g] || []).push(new URL(u).pathname); });
  return { start: s0, host, depth, scope, groups, pages: seen.size, read: fetched.length, errors, truncated: queue.length > 0, at: new Date().toISOString() };
}
/** Compare deux arborescences : rubrique, pages A, pages B, écart, statut. */
function vtCompare(a, b) {
  const keys = [...new Set([...Object.keys(a.groups), ...Object.keys(b.groups)])].sort();
  const rows = keys.map(k => {
    const na = (a.groups[k] || []).length, nb = (b.groups[k] || []).length;
    const pa = new Set(a.groups[k] || []), pb = new Set(b.groups[k] || []);
    const onlyA = [...pa].filter(x => !pb.has(x)), onlyB = [...pb].filter(x => !pa.has(x));
    const statut = !na ? 'Nouvelle rubrique' : !nb ? 'Rubrique absente' : na === nb && !onlyA.length ? 'Identique' : 'Écart';
    return { k, na, nb, d: nb - na, statut, onlyA: onlyA.slice(0, 30), onlyB: onlyB.slice(0, 30) };
  });
  return { rows, a, b, ko: rows.filter(r => r.statut !== 'Identique').length };
}
const VT_COL = { Identique: '#15803d', 'Écart': '#d97706', 'Rubrique absente': '#b91c1c', 'Nouvelle rubrique': '#2563eb' };
function vtHtml(c) {
  const lbl = (t) => `${esc(t.host)} — ${t.pages} page(s)${t.truncated ? ' (limite de lecture atteinte)' : ''}${t.ref ? ' · ⭐ référence du ' + new Date(t.at).toLocaleString((self.qaLoc ? self.qaLoc() : 'fr-FR')) : ''}`;
  return `<div style="margin-top:6px"><b>${c.ko ? '⚠ ' + c.ko + ' rubrique(s) différente(s)' : '✅ Arborescences identiques'}</b> <span class="meta">· profondeur ${c.a.depth}${c.a.scope && c.a.scope !== '/' ? ` à partir de <code>${esc(c.a.scope)}</code> (référence A)` : ''} · A : ${lbl(c.a)} · B : ${lbl(c.b)}</span></div>
    <table class="ihm" style="font-size:12px;width:100%"><thead><tr><th>Rubrique (${c.a.scope && c.a.scope !== '/' ? esc(c.a.scope) + (c.a.depth === 1 ? '/chemin' : '/chemin/chemin') : 'domaine' + (c.a.depth === 1 ? '/chemin1' : '/chemin1/chemin2')})</th><th>Pages A</th><th>Pages B</th><th>Écart</th><th>Statut</th></tr></thead><tbody>
    ${c.rows.map(r => `<tr><td><code>${esc(r.k)}</code>${r.onlyA.length || r.onlyB.length ? `<details><summary class="meta" style="cursor:pointer">pages différentes</summary>${r.onlyA.length ? '<div class="meta">Seulement A : ' + r.onlyA.map(esc).join(', ') + '</div>' : ''}${r.onlyB.length ? '<div class="meta">Seulement B : ' + r.onlyB.map(esc).join(', ') + '</div>' : ''}</details>` : ''}</td><td>${r.na}</td><td>${r.nb}</td><td>${r.d > 0 ? '+' + r.d : r.d}</td><td><b style="color:${VT_COL[r.statut]}">${esc(r.statut)}</b></td></tr>`).join('')}
    <tr><td><b>Total</b></td><td><b>${c.a.pages}</b></td><td><b>${c.b.pages}</b></td><td><b>${c.b.pages - c.a.pages > 0 ? '+' : ''}${c.b.pages - c.a.pages}</b></td><td></td></tr></tbody></table>
    <div class="acts"><button data-vt="csv">⬇ CSV</button></div>`;
}
async function vtRefGet(depth) { try { const r = (await chrome.storage.local.get('verTreeRef')).verTreeRef || {}; return r[depth] || null; } catch (_) { return null; } }
async function vtRefSet(tree) { const r = (await chrome.storage.local.get('verTreeRef')).verTreeRef || {}; r[tree.depth] = { ...tree, ref: true }; await chrome.storage.local.set({ verTreeRef: r }); }
/** Rubrique « 🌳 Comparaison de profondeur » de la carte 🔀 Versions. */
function vtMount(card) {
  const q = (k) => card.querySelector(`[data-vt=${k}]`); if (!q('go')) return;
  getTab().then(t => { if (t && /^https?:/.test(t.url || '') && !q('a').value) q('a').value = new URL(t.url).origin + '/'; }).catch(() => {});
  const drawRef = async () => { const r = await vtRefGet(+q('depth').value); q('ref').textContent = r ? `⭐ Référence profondeur ${r.depth} : ${r.host} — ${r.pages} page(s), ${Object.keys(r.groups).length} rubrique(s), ${new Date(r.at).toLocaleString((self.qaLoc ? self.qaLoc() : 'fr-FR'))}. Site B vide = comparaison à cette référence.` : 'Aucune référence enregistrée pour cette profondeur : renseigne le site B, ou ⭐ garde A comme référence.'; };
  q('depth').addEventListener('change', drawRef); drawRef();
  let lastA = null, lastCmp = null;
  card.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-vt]'); if (!b || b.tagName !== 'BUTTON') return;
    const k = b.dataset.vt, depth = +q('depth').value, max = Math.max(10, Math.min(1000, +q('max').value || VT_MAX_DEFAULT));
    const log = (m) => { q('log').textContent = m; };
    if (k === 'csv' && lastCmp) { const Q = (v) => '"' + String(v ?? '').replace(/"/g, '""') + '"'; download(['Rubrique;Pages A;Pages B;Écart;Statut;Seulement A;Seulement B', ...lastCmp.rows.map(r => [r.k, r.na, r.nb, r.d, r.statut, r.onlyA.join(' '), r.onlyB.join(' ')].map(Q).join(';'))].join('\n'), `arborescence-profondeur-${depth}.csv`, 'text/csv'); return; }
    if (k === 'keep') {
      if (!lastA || lastA.depth !== depth) { b.disabled = true; try { lastA = await vtCrawl(q('a').value.trim(), depth, max, log); } catch (err) { log('❌ ' + err.message); b.disabled = false; return; } b.disabled = false; }
      await vtRefSet(lastA); log(`⭐ Référence enregistrée : ${lastA.pages} page(s), ${Object.keys(lastA.groups).length} rubrique(s).`); drawRef(); return;
    }
    if (k !== 'go') return;
    const ua = q('a').value.trim(), ub = q('b').value.trim();
    if (!ua) { log('⚠ Indique le site A (adresse de départ).'); return; }
    b.disabled = true; q('out').innerHTML = '';
    try {
      log('🌳 Lecture du site A…'); lastA = await vtCrawl(ua, depth, max, (m) => log('A ' + m));
      let tb;
      if (ub) {
        // Le site A est la référence : si A part de /chemin1 et que B n'est qu'un domaine, B est lu depuis le même chemin
        let ubx = ub; try { const sa = vtScope(ua), xb = new URL(ub); if (sa !== '/' && vtScope(ub) === '/') { ubx = xb.origin + sa; log(`ℹ Site B lu depuis le chemin de référence de A : ${ubx}`); } } catch (_) { /* adresse invalide : vtCrawl le signale */ }
        log('🌳 Lecture du site B…'); tb = await vtCrawl(ubx, depth, max, (m) => log('B ' + m));
      }
      else { tb = lastA; lastA = await vtRefGet(depth); if (!lastA) { log('⚠ Site B vide et aucune référence pour cette profondeur : renseigne B ou ⭐ garde A comme référence.'); lastA = tb; return; } }
      lastCmp = vtCompare(lastA, tb); q('out').innerHTML = vtHtml(lastCmp);
      log(`✔ Comparaison faite : ${lastCmp.rows.length} rubrique(s), ${lastCmp.ko} différente(s).`);
    } catch (err) { log('❌ ' + err.message); }
    finally { b.disabled = false; }
  });
}
