// 🧪 Mock réseau — bloc « ▶ Exécution » : l'outil APPELLE lui-même l'API visée, d'abord SANS mock (référence), puis AVEC le mock actif,
// compare les deux réponses (statut, délai, corps), vérifie que l'appel a bien été intercepté et rend un constat par règle avec preuve avant / après.
// Les appels partent du contexte de la page (fetch) : ils passent donc par le vrai mécanisme du mock. Les méthodes à effet de bord (POST, PUT…) ne sont JAMAIS jouées sans mock.
(function () {
  const E = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const reOf = (p) => new RegExp('^' + String(p || '').replace(/[.+^${}()|[\]\\?]/g, '\\$&').replace(/\*/g, '.*') + '$', 'i');
  const STEPS = ['Préparer (mock inactif)', 'Appel réel sans mock', 'Activer le mock', 'Appel avec mock', 'Comparer et prouver'];
  if (!document.getElementById('mkx-css')) { const st = document.createElement('style'); st.id = 'mkx-css'; st.textContent = `
    .mkx-steps{display:flex;gap:4px;flex-wrap:wrap;margin:6px 0;padding:0;list-style:none}
    .mkx-steps li{padding:3px 8px;border:1px solid var(--bd,#cbd5e1);border-radius:999px;font-size:11.5px;opacity:.7}
    .mkx-steps li.run{background:#7c3aed;color:#fff;border-color:#7c3aed;opacity:1;font-weight:600}
    .mkx-steps li.done{background:#dcfce7;border-color:#16a34a;color:#14532d;opacity:1}
    .mkx-steps li.next{opacity:1;border-color:#7c3aed;animation:mkxb 1s ease-in-out infinite}
    .mkx-steps li.err{background:#fee2e2;border-color:#dc2626;color:#7f1d1d;opacity:1}
    @keyframes mkxb{0%,100%{box-shadow:0 0 0 0 rgba(124,58,237,.0);background:transparent}50%{box-shadow:0 0 0 3px rgba(124,58,237,.45);background:rgba(124,58,237,.12)}}
    @media (prefers-reduced-motion:reduce){.mkx-steps li.next{animation:none;border-style:dashed;border-width:2px}}
    .mkx-badge{display:inline-block;padding:2px 10px;border-radius:999px;font-size:12px;font-weight:600}
    .mkx-on{background:#dcfce7;color:#14532d}.mkx-off{background:#e2e8f0;color:#334155}
    .mkx-wrap{max-height:340px;overflow:auto;border:1px solid var(--bd,#e2e8f0);border-radius:6px}
    .mkx-wrap table{border-collapse:separate;border-spacing:0;width:100%}.mkx-wrap thead th{position:sticky;top:0;background:var(--bg,#fff);z-index:1}
    .mkx-cell{max-height:6.5em;overflow:auto;word-break:break-word;overflow-wrap:anywhere;white-space:pre-wrap;font-family:ui-monospace,Consolas,monospace;font-size:11px}`; document.head.appendChild(st); }
  /** Appel exécuté DANS la page (monde MAIN) pour traverser le vrai mock. */
  async function pageCall(url, method, tmo) {
    const t0 = performance.now(); const c = new AbortController(); const to = setTimeout(() => c.abort(), tmo);
    try { const r = await fetch(url, { method, signal: c.signal }); const txt = await r.text(); return { ok: true, status: r.status, ct: r.headers.get('content-type') || '', body: txt.slice(0, 4000), ms: Math.round(performance.now() - t0) }; }
    catch (e) { return { ok: false, err: String((e && e.message) || e), ms: Math.round(performance.now() - t0) }; } finally { clearTimeout(to); }
  }
  window.mkExecMount = function (card, ctx) {
    const box = ctx.host; box.dataset.mkexec = '1';
    box.innerHTML = `<div class="meta">Coche les règles à jouer. L’outil appelle l’API visée <b>sans mock</b> (référence, uniquement pour les appels de lecture GET), active le mock avec ces seules règles, la rappelle <b>avec mock</b>, puis compare.</div>
      <div style="margin:4px 0"><span data-x="state" class="mkx-badge mkx-off">⚪ Mock inactif</span></div>
      <div data-x="list" class="mkx-wrap" style="max-height:200px;padding:4px 6px"></div>
      <div style="display:flex;gap:12px;flex-wrap:wrap;align-items:center;margin:6px 0"><label><input type="checkbox" data-x="stop" checked> ⏹ Désactiver le mock à la fin</label><label>⏱ Délai max par appel <input type="number" data-x="tmo" min="3" max="90" value="20" style="width:56px"> s</label></div>
      <ol class="mkx-steps" data-x="steps">${STEPS.map((s, i) => `<li data-s="${i}">${i + 1}. ${E(s)}</li>`).join('')}</ol>
      <div class="acts"><button class="primary" data-x="run">▶ Exécuter les règles cochées</button><button data-x="all">Tout cocher</button><button data-x="none">Tout décocher</button></div><div class="meta" data-x="msg"></div>`;
    const q = (k) => box.querySelector(`[data-x=${k}]`); const out = ctx.out;
    const picked = new Set(), fresh = new Set(); let known = '';
    const step = (i, bad) => { [...q('steps').children].forEach((li, n) => { li.className = bad && n === i ? 'err' : n < i ? 'done' : n === i ? 'run' : n === i + 1 ? 'next' : ''; }); };
    const stepsReset = () => { [...q('steps').children].forEach((li, n) => { li.className = n === 0 ? 'next' : ''; }); };
    stepsReset();
    const draw = () => {
      const rs = ctx.rules(); const sig = rs.map((r) => r.id + (r.on !== false ? '1' : '0') + r.url).join('|'); if (sig === known) return; known = sig;
      rs.forEach((r) => { if (!fresh.has(r.id)) { fresh.add(r.id); if (r.on !== false) picked.add(r.id); } });
      q('list').innerHTML = rs.length ? rs.map((r) => `<label style="display:block;margin:2px 0"><input type="checkbox" data-xr="${E(r.id)}" ${picked.has(r.id) ? 'checked' : ''}> <b>${E(r.note || r.url)}</b> <span class="meta">· ${E(!r.method || r.method === 'ANY' ? 'Toutes' : r.method)} ${E(r.url)} · ${E(ctx.summary(r))}</span></label>`).join('') : '<div class="meta">Aucune règle enregistrée : crée-en une dans le bloc « Règles » (ou en français).</div>';
    };
    box.addEventListener('change', (e) => { const id = e.target.dataset && e.target.dataset.xr; if (id) { e.target.checked ? picked.add(id) : picked.delete(id); } });
    new MutationObserver(draw).observe(ctx.watch(), { childList: true, subtree: true }); draw();
    const proofOf = async (t) => { try { return typeof captureTab === 'function' ? await captureTab(t.windowId) : null; } catch (_) { return null; } };
    const badge = async () => {
      if (!card.isConnected) return; try { const t = await ctx.tab(); const st = await ctx.msg({ type: 'mock:status' }); const m = t && st && st.sess && st.sess[t.id]; const b = q('state'); if (!b) return;
        b.className = 'mkx-badge ' + (m ? 'mkx-on' : 'mkx-off'); b.textContent = m ? `🟢 Mock ACTIF sur cet onglet (${m.ruleIds ? m.ruleIds.length + ' règle(s) choisie(s)' : 'jeu complet'}, mode ${m.mode === 'page' ? 'page' : 'débogage'})` : '⚪ Mock INACTIF : les appels partent au vrai serveur'; } catch (_) { /* statut indisponible */ }
    };
    badge(); const iv = setInterval(() => { if (!card.isConnected) clearInterval(iv); else badge(); }, 2000);
    /** URL concrète à appeler pour une règle : un appel observé qui correspond, sinon le motif lui-même s'il désigne un chemin précis. */
    const targetOf = (r, tab) => {
      const re = reOf(r.url), want = !r.method || r.method === 'ANY' ? null : r.method;
      const s = ctx.seen().find((c) => re.test(c.url) && (!want || c.m === want)) || ctx.seen().find((c) => re.test(c.url));
      if (s) return { url: s.url, method: want || s.m || 'GET', from: 'appel observé' };
      const raw = String(r.url).replace(/^\*+/, '').replace(/\*+$/, '');
      if (raw && !raw.includes('*')) { try { return { url: new URL(raw, tab.url).href, method: want || 'GET', from: 'motif de la règle' }; } catch (_) { /* motif inutilisable */ } }
      return null;
    };
    const cmp = (r, base, mk, hit, tg) => {
      if (!tg) return { ok: false, txt: 'Aucune URL concrète : détecte d’abord les API (bloc « Détecter ») ou précise un chemin sans *.' };
      if (!hit) return { ok: false, txt: 'Mock NON appliqué : l’appel n’a pas été intercepté (la réponse vient du vrai serveur).' };
      if (r.action === 'mock') { const exp = Math.min(599, Math.max(200, +r.status || 200)); const same = mk.ok && mk.status === exp; return { ok: same, txt: same ? `Réponse simulée conforme (statut ${exp}).` : `Intercepté mais statut obtenu ${mk.ok ? mk.status : 'erreur'} au lieu de ${exp}.` }; }
      if (r.action === 'fail') return { ok: !mk.ok, txt: !mk.ok ? 'Panne simulée : l’appel a échoué comme prévu.' : 'Intercepté mais l’appel a abouti.' };
      if (r.action === 'delay') { const d = +r.delay || 0, ok = mk.ms >= d * 0.8; return { ok, txt: ok ? `Délai respecté (${mk.ms} ms pour ${d} ms demandés).` : `Délai trop court (${mk.ms} ms pour ${d} ms).` }; }
      return { ok: true, txt: 'Règle appliquée (intercepté).' };
    };
    const cell = (c) => c ? (c.ok ? `<b>${c.status}</b> · ${c.ms} ms<div class="mkx-cell">${E(c.body || '')}</div>` : `<b>Échec</b> · ${c.ms} ms<div class="mkx-cell">${E(c.err || '')}</div>`) : '<span class="meta">non joué</span>';
    box.addEventListener('click', async (e) => {
      const b = e.target.closest('button[data-x]'); if (!b) return; const k = b.dataset.x;
      if (k === 'all' || k === 'none') { ctx.rules().forEach((r) => (k === 'all' ? picked.add(r.id) : picked.delete(r.id))); known = ''; draw(); return; }
      if (k !== 'run') return;
      const rules = ctx.rules().filter((r) => picked.has(r.id)); if (!rules.length) { q('msg').textContent = 'Coche au moins une règle.'; return; }
      b.disabled = true; let si = 0;
      try {
        const t = await ctx.tab(); if (!t || !/^https?:/i.test(t.url || '')) throw new Error('Ouvre d’abord la page du site à tester dans l’onglet actif.');
        const tmo = Math.min(90, Math.max(3, +q('tmo').value || 20)) * 1000;
        const plan = rules.map((r) => ({ r, tg: targetOf(r, t) }));
        const risky = plan.filter((p) => p.tg && !/^(GET|HEAD)$/i.test(p.tg.method));
        if (risky.length && typeof panelConfirm === 'function' && !(await panelConfirm(`${risky.length} règle(s) visent une méthode d’écriture (${[...new Set(risky.map((p) => p.tg.method))].join(', ')}). L’appel ne sera joué QU’avec le mock actif : il est intercepté et n’atteint pas le serveur. Continuer ?`))) { q('msg').textContent = 'Annulé.'; return; }
        const call = async (tg) => { try { const r = await chrome.scripting.executeScript({ target: { tabId: t.id }, world: 'MAIN', func: pageCall, args: [tg.url, tg.method, tmo] }); return (r && r[0] && r[0].result) || { ok: false, err: 'Pas de réponse de la page', ms: 0 }; } catch (err) { return { ok: false, err: 'Appel impossible dans cette page : ' + err.message, ms: 0 }; } };
        // ① préparer : mock inactif
        step(si = 0); q('msg').textContent = 'Désactivation du mock avant la référence…'; await ctx.msg({ type: 'mock:stop', tabId: t.id }); await sleep(400); const before = await proofOf(t); await badge();
        // ② référence sans mock (lecture seule)
        step(si = 1); q('msg').textContent = 'Appel réel sans mock…'; const base = new Map();
        for (const p of plan) { if (p.tg && /^(GET|HEAD)$/i.test(p.tg.method)) base.set(p.r.id, await call(p.tg)); }
        // ③ activer le mock avec les règles cochées
        step(si = 2); q('msg').textContent = 'Activation du mock avec les règles cochées…';
        let dbg = false; try { dbg = !!(await chrome.permissions.contains({ permissions: ['debugger'] })); } catch (_) { /* repli : mode page */ }
        const rs = await ctx.msg({ type: 'mock:start', tabId: t.id, setId: ctx.setId(), ruleIds: rules.map((r) => r.id), mode: dbg ? 'debug' : 'page' });
        if (!rs.ok) throw new Error(rs.error || 'Activation impossible.'); await sleep(600); await badge();
        // ④ appel avec mock
        step(si = 3); q('msg').textContent = 'Appel avec mock actif…'; const mocked = new Map(), hits = new Map(); const t0 = Date.now();
        for (const p of plan) { if (!p.tg) continue; const t1 = Date.now(); mocked.set(p.r.id, await call(p.tg)); await sleep(700); const st = await ctx.msg({ type: 'mock:status' }); hits.set(p.r.id, ((st && st.log) || []).some((l) => l.t >= t1 - 50 && (l.rid ? l.rid === p.r.id : l.rule === (p.r.note || p.r.url)))); }
        // ⑤ comparer
        step(si = 4); q('msg').textContent = 'Comparaison…'; const after = await proofOf(await ctx.tab() || t);
        if (q('stop').checked) { await ctx.msg({ type: 'mock:stop', tabId: t.id }); }
        await badge();
        const rows = plan.map((p) => ({ p, base: base.get(p.r.id), mk: mocked.get(p.r.id), v: cmp(p.r, base.get(p.r.id), mocked.get(p.r.id), hits.get(p.r.id), p.tg) }));
        const nOk = rows.filter((x) => x.v.ok).length; step(5);
        [...q('steps').children].forEach((li) => { li.className = 'done'; });
        q('msg').textContent = `✔ Terminé : ${nOk}/${rows.length} règle(s) conforme(s).`;
        const when = new Date().toLocaleString('fr-FR'), f = { img: after, imgBefore: before };
        out.innerHTML = `<div style="margin:4px 0"><b>Résultat</b> <span class="meta">· ${E(when)} · ${E(String(t.url).replace(/\?.*/, '').slice(0, 70))} · mode ${rs.mode === 'page' ? 'page' : 'débogage'}</span></div>
          <div class="mkx-wrap"><table class="ihm" style="font-size:11.5px"><thead><tr><th>Règle</th><th>Appel joué</th><th>Sans mock</th><th>Avec mock</th><th>Constat</th></tr></thead><tbody>${rows.map((x) => `<tr><td style="min-width:110px;word-break:break-word"><b>${E(x.p.r.note || x.p.r.url)}</b><div class="meta">${E((ctx.act[x.p.r.action] || x.p.r.action) + ' — ' + ctx.summary(x.p.r))}</div></td><td style="min-width:110px;word-break:break-word">${x.p.tg ? `<b>${E(x.p.tg.method)}</b> ${E(x.p.tg.url.replace(/^https?:\/\/[^/]+/, ''))}<div class="meta">${E(x.p.tg.from)}</div>` : '—'}</td><td style="min-width:120px">${x.p.tg && !/^(GET|HEAD)$/i.test(x.p.tg.method) ? '<span class="meta">non joué (méthode d’écriture)</span>' : cell(x.base)}</td><td style="min-width:120px">${cell(x.mk)}</td><td style="min-width:130px">${x.v.ok ? '✅' : '⚠'} <b>${x.v.ok ? 'Conforme' : 'À vérifier'}</b><div class="mkx-cell">${E(x.v.txt)}</div></td></tr>`).join('')}</tbody></table></div>
          <div style="margin-top:6px"><b>Preuve avant / après</b> ${typeof mrProofCell === 'function' && (after || before) ? mrProofCell(f) : '<span class="meta">📷 capture indisponible (onglet non visible)</span>'}</div>
          <div class="acts"><button data-x="html" title="Rapport HTML autonome des résultats">🌐 Rapport HTML</button><button data-x="bugs" title="Tableau des constats : confirmer, valider, déclarer les bugs (+ bug en HTML)">🐞 Constats et bugs</button><button data-x="csv">⬇ CSV</button></div>`;
        box._last = { rows, when, url: t.url, f, mode: rs.mode };
      } catch (err) { q('msg').textContent = '❌ ' + err.message; step(si, true); try { await ctx.msg({ type: 'mock:stop', tabId: (await ctx.tab()).id }); } catch (_) { /* rien à arrêter */ } } finally { b.disabled = false; badge(); }
    });
    const findings = () => box._last.rows.map((x) => { const sm = (c) => (c ? (c.ok ? c.status + ' · ' + c.ms + ' ms' : 'échec : ' + (c.err || '')) : 'non joué'); const call = x.p.tg ? x.p.tg.method + ' ' + x.p.tg.url : 'aucune URL concrète';
      return { source: 'Mock réseau', gravite: x.v.ok ? 'Info' : 'Majeure', titre: (x.p.r.note || x.p.r.url) + (x.v.ok ? ' — conforme' : ' — à vérifier'), attendu: (ctx.act[x.p.r.action] || x.p.r.action) + ' — ' + ctx.summary(x.p.r), obtenu: x.v.txt, url: box._last.url, img: box._last.f.img, imgBefore: box._last.f.imgBefore,
        details: ['Appel : ' + call, 'Sans mock : ' + sm(x.base), 'Avec mock : ' + sm(x.mk), 'Mode : ' + (box._last.mode === 'page' ? 'page (fetch/XHR)' : 'débogage')] }; });
    const rctx = () => ({ module: 'Mock réseau', title: 'Mock réseau — exécution du ' + box._last.when, url: box._last.url });
    out.addEventListener('click', async (e) => {
      const hb = e.target.closest('button[data-x=html],button[data-x=bugs]');
      if (hb && box._last) {
        if (hb.dataset.x === 'html') { if (typeof modReportHtml !== 'function' || typeof download !== 'function') { q('msg').textContent = 'Rapport HTML indisponible.'; return; } download(modReportHtml(rctx(), findings()), 'rapport-mock-reseau-' + new Date().toISOString().slice(0, 10) + '.html'); q('msg').textContent = '🌐 Rapport HTML téléchargé.'; }
        else if (typeof modRecapCard === 'function') { const old = out.querySelector('[data-mkrecap]'); if (old) old.remove(); const holder = document.createElement('div'); holder.dataset.mkrecap = '1'; out.appendChild(holder); modRecapCard({ title: '📋 Constats — Mock réseau', ctx: rctx(), list: findings(), tab: await ctx.tab(), after: holder }); }
        return;
      }
      const b = e.target.closest('button[data-x=csv]'); if (!b || !box._last) return;
      const c = (v) => '"' + String(v ?? '').replace(/"/g, '""') + '"';
      const sm = (x) => (x ? (x.ok ? x.status + ' / ' + x.ms + ' ms' : 'échec') : '');
      const csv = ['Règle;Appel;Sans mock;Avec mock;Constat'].concat(box._last.rows.map((x) => [x.p.r.note || x.p.r.url, x.p.tg ? x.p.tg.method + ' ' + x.p.tg.url : '', sm(x.base), sm(x.mk), (x.v.ok ? 'Conforme — ' : 'À vérifier — ') + x.v.txt].map(c).join(';'))).join('\r\n');
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' })); a.download = 'mock-execution.csv'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    });
    return box;
  };
})();
