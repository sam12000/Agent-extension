// ⚖️ Page du module juridique (bouton ⚖️ du bandeau) : référentiel à cocher, gravité, mode automatique, règles de l'équipe,
// lancement de l'audit (IHM + IA), 🔗 pages / parcours liés à chaque référentiel, 🧭 test juridique d'un parcours,
// 🔄 MAJ des règles (abrogations) et 🧪 test d'une nouvelle règle sur la page ouverte.
// Les réglages sont ceux d'Options → ⚖️ Juridique e-commerce (même stockage legalCfg) : cocher ici les modifie aussitôt.
// Ce n'est pas un avis juridique ; Jira n'est jamais écrit, les défauts vont dans QA-ALM après approbation.

async function legalSaveCfg(patch) {
  const { legalCfg = {} } = await chrome.storage.local.get('legalCfg');
  await chrome.storage.local.set({ legalCfg: { ...LEGAL_DEFAULTS, ...legalCfg, ...patch } });
}

async function openLegalCard() {
  const cfg = await getLegalConfig();
  const opt = (v, l, cur) => `<option value="${v}" ${v === cur ? 'selected' : ''}>${l}</option>`;
  const card = add('plan card-in', `<h3>⚖️ Agent juridique e-commerce</h3>
    <div class="meta">Contrôle IHM et audit IA de la page ouverte, selon les règles cochées ci-dessous. Les défauts sont proposés puis créés dans QA-ALM seulement après ton approbation. Ce n’est pas un avis juridique.</div>
    <div class="ihm-pane maq"><div class="ihm-band">1 · RÈGLES DU RÉFÉRENTIEL</div><div class="meta">Règles cochées du référentiel, pages et parcours liés, mise à jour des règles.</div>
    <fieldset style="border:1px solid var(--bd);border-radius:8px;padding:6px 10px;margin:8px 0"><legend><b>📚 Référentiel contrôlé</b> <span class="meta">(enregistré aussitôt)</span></legend>
      <div class="acts" style="margin:0 0 4px"><button data-lc="all">☑ Tout cocher</button><button data-lc="none">☐ Tout décocher</button></div>
      <div data-lc="refs">${LEGAL_REFS.map(r => { const t = (cfg.refPages || {})[r[0]] || {}; const n = String(t.pages || '').split(/\n+/).filter(x => x.trim()).length + (t.scn ? 1 : 0); return `<div style="margin:3px 0"><label style="display:flex;gap:6px;align-items:flex-start;font-weight:400;margin:0" title="${esc(r[2])}"><input type="checkbox" data-lcref="${r[0]}" ${cfg.refs.includes(r[0]) ? 'checked' : ''} style="width:auto;margin-top:3px"> <span>${esc(r[1])}<span class="meta"> — ${esc(r[2])}</span></span></label>
        <details data-lcpg="${r[0]}" style="margin:0 0 0 22px"><summary class="meta" style="cursor:pointer">🔗 Pages / parcours à contrôler <b data-lcpgn="${r[0]}">${n ? '(' + n + ')' : ''}</b></summary>
          <textarea data-lcpages="${r[0]}" rows="2" placeholder="Une adresse par ligne : /mentions-legales ou https://…/cgv" style="width:100%;box-sizing:border-box;font-size:12px">${esc(t.pages || '')}</textarea>
          <label class="meta" style="font-weight:400">Parcours (scénario sauvegardé rejoué, contrôle à chaque page)<select data-lcscn="${r[0]}" data-cur="${esc(t.scn || '')}"><option value="">— aucun —</option></select></label></details></div>`; }).join('')}</div>
      <label>Gravité minimale signalée<select data-lc="grav">${LEGAL_GRAV.map(g => opt(g, g, cfg.minGravite)).join('')}</select></label>
      <label>Contrôle automatique pendant l’exécution<select data-lc="auto">${opt('off', 'Non : seulement à la demande', cfg.auto)}${opt('page', 'À l’arrivée sur chaque nouvelle page', cfg.auto)}</select></label>
      
      <div class="meta" data-lc="saved"></div>
    </fieldset>
    <div class="acts"><button class="primary" data-lc="run">▶ Auditer la page (IHM + IA)</button><button data-lc="linked" title="Ouvre chaque page liée aux règles cochées et rejoue les parcours liés, avec le contrôle juridique de leurs règles">🔗 Contrôler les pages et parcours liés</button><button data-lc="alm">📋 QA-ALM</button></div>
    <fieldset style="border:1px solid var(--bd);border-radius:8px;padding:6px 10px;margin:8px 0"><legend><b>🔄 MAJ des règles</b></legend>
      <div data-lc="abrogs" class="meta"></div>
      <label>Règle abrogée ou modifiée<select data-lc="abref"><option value="">Règle personnalisée (texte libre)</option>${LEGAL_REFS.map(r => `<option value="${r[0]}">${esc(r[1])}</option>`).join('')}</select></label>
      <label>Précision (référence, date, texte)<input data-lc="abtxt" placeholder="Ex. : abrogé par le décret n° … du …"></label>
      <div class="acts"><button data-lc="abadd">➕ Signaler</button><button class="primary" data-lc="abapply">🔄 Appliquer la mise à jour</button><button data-lc="agents" title="Chercher ici des mises à jour (pages de référence https et/ou Jira) ; rien n’est appliqué sans validation">🌐 Chercher des mises à jour</button></div>
      <div data-lc="maj" hidden style="border-top:1px solid var(--bd);margin-top:6px;padding-top:6px"></div>
    </fieldset></div>
    <div class="ihm-pane cmp"><div class="ihm-band">2 · RÈGLES ET TESTS LIBRES</div><div class="meta">Règles de l’équipe écrites librement, test d’une nouvelle règle et test d’un parcours décrit.</div>
    <fieldset style="border:1px solid var(--bd);border-radius:8px;padding:6px 10px;margin:8px 0"><legend><b>✍ Règles de l’équipe</b> <span class="meta">(enregistrées aussitôt, contrôlées avec le référentiel)</span></legend><label>Règles ajoutées par l’équipe juridique (une par ligne)<textarea data-lc="custom" rows="3" placeholder="Ex. : le lien « Médiateur » doit figurer dans le pied de page de chaque écran">${esc(cfg.custom || '')}</textarea></label></fieldset>
    <fieldset style="border:1px solid var(--bd);border-radius:8px;padding:6px 10px;margin:8px 0"><legend><b>🧪 Tester une nouvelle règle</b></legend>
      <div class="meta">Vérifie une règle (nouvelle loi, exigence interne) sur la page ouverte, sans toucher au référentiel. Si elle est utile, ajoute-la ensuite aux règles de l’équipe.</div>
      <label>Règle<textarea data-lc="rule" rows="2" placeholder="Ex. : le prix au kilo ou au litre doit être affiché sous chaque prix de produit alimentaire"></textarea></label>
      <label>Référence (facultatif)<input data-lc="ruleref" placeholder="Ex. : arrêté du 3 décembre 1987, art. 5"></label>
      <div class="acts"><button class="primary" data-lc="test">🧪 Tester sur la page</button><button data-lc="keep" disabled>➕ Ajouter aux règles de l’équipe</button></div>
      <div data-lc="testout"></div>
    </fieldset>
    <fieldset style="border:1px solid var(--bd);border-radius:8px;padding:6px 10px;margin:8px 0"><legend><b>🧭 Tester un parcours juridiquement</b></legend>
      <div class="meta">Le parcours est exécuté et chaque nouvelle page traversée (fiche produit, panier, livraison, paiement…) passe le contrôle juridique des règles cochées. Jamais de paiement ni de validation définitive de commande. Choisis un scénario sauvegardé ou décris le parcours : une étape par ligne (ex. « Rechercher “lait” », « Ajouter le 1er produit au panier », « Ouvrir le panier »), ou une adresse par ligne.</div>
      <label>Scénario sauvegardé<select data-lc="pscn"><option value="">— parcours décrit ci-dessous —</option></select></label>
      <label>Parcours décrit (une étape ou une adresse par ligne)<textarea data-lc="ptext" rows="3" placeholder="Ouvrir la page d’accueil&#10;Rechercher « lait »&#10;Ajouter le premier produit au panier&#10;Ouvrir le panier"></textarea></label>
      <div class="acts"><button class="primary" data-lc="parcours">🧭 Tester le parcours juridiquement</button></div>
      <div data-lc="pout" class="meta"></div>
    </fieldset></div>`, true);
  const q = (k) => card.querySelector(`[data-lc=${k}]`);
  const saved = (t) => { q('saved').textContent = t; setTimeout(() => { if (q('saved').textContent === t) q('saved').textContent = ''; }, 2500); };
  const saveRefs = async () => { await legalSaveCfg({ refs: [...card.querySelectorAll('[data-lcref]')].filter(c => c.checked).map(c => c.dataset.lcref) }); saved('✔ Référentiel enregistré.'); };
  card.querySelectorAll('[data-lcref]').forEach(c => c.addEventListener('change', saveRefs));
  // 🔗 Pages / parcours liés à chaque référentiel (enregistrés aussitôt)
  const saveLinked = async () => {
    const refPages = {};
    LEGAL_REFS.forEach(r => { const pages = card.querySelector(`[data-lcpages="${r[0]}"]`).value.trim(), scn = card.querySelector(`[data-lcscn="${r[0]}"]`).value; if (pages || scn) refPages[r[0]] = { pages, scn }; const n = pages.split(/\n+/).filter(x => x.trim()).length + (scn ? 1 : 0); card.querySelector(`[data-lcpgn="${r[0]}"]`).textContent = n ? '(' + n + ')' : ''; });
    await legalSaveCfg({ refPages }); saved('✔ Pages et parcours liés enregistrés.');
  };
  card.querySelectorAll('[data-lcpages],[data-lcscn]').forEach(x => x.addEventListener('change', saveLinked));
  (typeof getScenarios === 'function' ? getScenarios() : Promise.resolve([])).then(l => card.querySelectorAll('[data-lcscn]').forEach(sel => { sel.insertAdjacentHTML('beforeend', l.map(sc => `<option value="${esc(sc.id)}">${esc(sc.name)}</option>`).join('')); if (sel.dataset.cur && l.some(sc => sc.id === sel.dataset.cur)) sel.value = sel.dataset.cur; })).catch(() => {});
  (typeof getScenarios === 'function' ? getScenarios() : Promise.resolve([])).then(l => { q('pscn').insertAdjacentHTML('beforeend', l.map(sc => `<option value="${esc(sc.id)}">${esc(sc.name)}</option>`).join('')); }).catch(() => {});
  q('grav').addEventListener('change', async () => { await legalSaveCfg({ minGravite: q('grav').value }); saved('✔ Gravité minimale enregistrée.'); });
  q('auto').addEventListener('change', async () => { await legalSaveCfg({ auto: q('auto').value }); saved('✔ Mode automatique enregistré.'); });
  q('custom').addEventListener('change', async () => { await legalSaveCfg({ custom: q('custom').value.trim() }); saved('✔ Règles de l’équipe enregistrées.'); });
  const drawAbrogs = async () => {
    const all = await getAbrogations(), pend = all.filter(a => !a.applied);
    q('abrogs').innerHTML = pend.length ? `🔄 <b>${pend.length} mise(s) à jour en attente</b> : ${pend.map(a => esc(a.label) + (a.texte ? ' — ' + esc(a.texte) : '')).join(' · ')}` : `Aucune mise à jour en attente${all.length ? ' (' + all.length + ' déjà appliquée(s))' : ''}.`;
    q('abapply').disabled = !pend.length;
  };
  drawAbrogs();
  let lastTest = null;
  card.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-lc]'); if (!b || b.tagName !== 'BUTTON') return;
    const k = b.dataset.lc;
    if (k === 'all' || k === 'none') { card.querySelectorAll('[data-lcref]').forEach(c => { c.checked = k === 'all'; }); await saveRefs(); return; }
    if (k === 'run') { await legalSaveCfg({ custom: q('custom').value.trim() }); return runLegalAgent(); }
    if (k === 'linked') { await legalRunLinked(b); return; }
    if (k === 'parcours') { await legalRunParcours(b, { scnId: q('pscn').value, text: q('ptext').value, out: q('pout') }); return; }
    if (k === 'alm') { chrome.tabs.create({ url: chrome.runtime.getURL('qa-alm.html') }); return; }
    if (k === 'agents') {
      // MAJ demandée depuis la page : la recherche se fait ici, pour l'agent juridique (pas de renvoi vers les Options)
      const box = q('maj'); box.hidden = !box.hidden;
      if (!box.hidden && !box.dataset.ready && typeof openAgentUpdateCard === 'function') { box.dataset.ready = '1'; await openAgentUpdateCard(box, { agentId: 'juridique', noSkills: true }); }
      b.textContent = box.hidden ? '🌐 Chercher des mises à jour' : '✕ Fermer la recherche de mises à jour';
      return;
    }
    if (k === 'abadd') {
      try { await addAbrogation({ ref: q('abref').value, precision: q('abtxt').value }); q('abtxt').value = ''; await drawAbrogs(); }
      catch (err) { q('abrogs').textContent = '❌ ' + err.message; }
      return;
    }
    if (k === 'abapply') {
      const n = (await pendingAbrogations()).length; if (!n) return drawAbrogs();
      if (!(await panelConfirm(`Appliquer ${n} mise(s) à jour aux règles juridiques ?\nLes règles abrogées ne seront plus contrôlées.`, { ok: 'Appliquer' }))) return;
      const r = await applyAbrogations();
      const c2 = await getLegalConfig();
      card.querySelectorAll('[data-lcref]').forEach(c => { c.checked = c2.refs.includes(c.dataset.lcref); });
      q('custom').value = c2.custom || '';
      add('bot', `🔄 Règles mises à jour : ${r.applied} abrogation(s) appliquée(s).`);
      if (typeof syncLegalUpd === 'function') syncLegalUpd();
      return drawAbrogs();
    }
    if (k === 'test') {
      const rule = q('rule').value.trim(); if (!rule) { q('testout').innerHTML = '<div class="meta">⚠ Écris d’abord la règle à tester.</div>'; return; }
      const tab = await getTab().catch(() => null);
      if (!tab || !/^https?:/.test(tab.url || '')) { q('testout').innerHTML = '<div class="meta">⚠ Ouvre d’abord la page à contrôler (http/https).</div>'; return; }
      b.disabled = true; q('testout').innerHTML = '<div class="meta">🧪 Test de la règle sur « ' + esc(tab.title || tab.url) + ' »…</div>';
      try {
        const res = await runLegalAudit(tab.id, { ...(await getLegalConfig()), testRule: rule, testRef: q('ruleref').value.trim() });
        lastTest = { rule, ref: q('ruleref').value.trim(), res };
        const ok = !res.findings.length;
        q('testout').innerHTML = `<div style="margin-top:4px"><b style="color:${ok ? '#15803d' : '#e31e24'}">${ok ? '✅ Règle respectée sur cette page' : '❌ ' + res.findings.length + ' écart(s) à la règle'}</b> <span class="meta">${esc(res.url)}</span></div>`
          + (res.findings.length ? '<table class="ihm" style="font-size:12px;width:100%"><thead><tr><th>Gravité</th><th>Constat</th><th>Preuve (texte de la page)</th><th>Recommandation</th></tr></thead><tbody>' + res.findings.map(f => `<tr><td>${esc(f.gravite)}</td><td>${esc(f.constat)}</td><td>${esc(f.preuve || '')}</td><td>${esc(f.recommandation || '')}</td></tr>`).join('') + '</tbody></table>' : '')
          + (res.manual.length ? '<div class="meta">À vérifier à la main : ' + res.manual.map(esc).join(' · ') + '</div>' : '')
          + (res.findings.length ? '<div class="acts"><button data-lcbug>🐞 Proposer les défauts (QA-ALM)</button></div>' : '');
        q('keep').disabled = false;
        const bug = card.querySelector('[data-lcbug]');
        if (bug) bug.onclick = async () => {
          bug.disabled = true;
          const ref = lastTest.ref;
          const made = await legalCreateDefects(res.findings.map(f => ({ titre: `[Juridique] ${rule.slice(0, 70)} — ${f.constat}`.slice(0, 160), sev: LEGAL_SEV[f.gravite] || 'Majeure',
            desc: `Page : ${res.url}\nRègle testée : ${rule}${ref ? ' (' + ref + ')' : ''}\nConstat : ${f.constat}\nPreuve : ${f.preuve || ''}\nRecommandation : ${f.recommandation || ''}\nSource : agent juridique — test d’une nouvelle règle (à valider par l’équipe juridique)` })), res.url);
          bug.replaceWith(Object.assign(document.createElement('div'), { className: 'meta', textContent: `✔ ${made.filter(m => !m.dup).length} défaut(s) créé(s) dans QA-ALM, ${made.filter(m => m.dup).length} déjà existant(s).` }));
        };
      } catch (err) { q('testout').innerHTML = '<div class="meta">❌ ' + esc(err.message) + '</div>'; }
      finally { b.disabled = false; }
      return;
    }
    if (k === 'keep') {
      if (!lastTest) return;
      const c2 = await getLegalConfig();
      const line = lastTest.rule + (lastTest.ref ? ' (' + lastTest.ref + ')' : '');
      if (String(c2.custom || '').split('\n').some(l => l.trim() === line)) { q('testout').insertAdjacentHTML('beforeend', '<div class="meta">ℹ Déjà dans les règles de l’équipe.</div>'); return; }
      const custom = [c2.custom, line].filter(Boolean).join('\n');
      await legalSaveCfg({ custom }); q('custom').value = custom; b.disabled = true;
      q('testout').insertAdjacentHTML('beforeend', '<div class="meta">✔ Règle ajoutée aux règles de l’équipe : elle sera contrôlée à chaque audit.</div>');
    }
  });
  try { chrome.storage.onChanged.addListener(function onCh(ch, area) { if (!document.body.contains(card)) { chrome.storage.onChanged.removeListener(onCh); return; } if (area === 'local' && ch.legalAbrogations) drawAbrogs();
    // Règles appliquées depuis la recherche de mises à jour : le référentiel et les règles de l'équipe se mettent à jour ici
    if (area === 'local' && ch.legalCfg) getLegalConfig().then(c2 => { card.querySelectorAll('[data-lcref]').forEach(c => { c.checked = c2.refs.includes(c.dataset.lcref); }); if (document.activeElement !== q('custom')) q('custom').value = c2.custom || ''; }); }); } catch (_) { /* stockage indisponible */ }
  return card;
}
