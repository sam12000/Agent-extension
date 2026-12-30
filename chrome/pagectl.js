// 🎯 Contrôles par page : assigner à une page précise (adresse ou motif) un ensemble de contrôles d'agents —
// règles juridiques choisies (+ règle libre), audit d'accessibilité, liens du pied de page, événements de tracking attendus,
// maquette Figma (IHM), contrôles libres en langage naturel (vérifiés par l'IA sur la page) et tests libres (génération de cas).
// Lancement à la demande (« ▶ Lancer ») ou automatiquement quand une exécution arrive sur une page qui correspond.
// Lecture seule : les contrôles ne cliquent ni ne saisissent rien ; les bugs vont dans QA-ALM sur demande.

const PC_KEY = 'pageCtl';
const PC_CHECKS = [
  ['legal', '⚖️ Juridique'], ['a11y', '♿ Accessibilité'], ['footer', '🦶 Liens du pied de page'], ['tracking', '🏷 Tracking'], ['cyber', '🛡 Cyber'], ['webnorms', '🌐 Normes web et responsive'], ['ihm', '🎨 IHM (maquette Figma)'], ['free', '✍ Contrôles libres'], ['tests', '🧪 Tests libres']
];
async function pcList() { try { const r = (await chrome.storage.local.get(PC_KEY))[PC_KEY]; return Array.isArray(r) ? r : []; } catch (_) { return []; } }
async function pcSave(list) { await chrome.storage.local.set({ [PC_KEY]: list }); }

/** La page correspond-elle au motif ? « /panier » = contenu dans l'adresse ; « * » = n'importe quels caractères ; adresse complète = même page. */
function pcMatch(pattern, url) {
  const p = String(pattern || '').trim(); if (!p || !url) return false;
  const u = String(url).split('#')[0];
  if (p.includes('*')) { const re = new RegExp('^' + p.split('*').map(x => x.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*') + '$', 'i'); try { return re.test(u) || re.test(new URL(u).pathname); } catch (_) { return re.test(u); } }
  if (/^https?:\/\//i.test(p)) return u.replace(/\/+$/, '') === p.split('#')[0].replace(/\/+$/, '');
  return u.toLowerCase().includes(p.toLowerCase());
}
/** Réglages « Responsive » (sous-option de Normes web) ; reprend l'ancien contrôle autonome « 📱 Responsive » des règles déjà enregistrées. */
const pcRespOf = (r) => (r.webnorms && r.webnorms.responsive) || r.responsive || { sizes: [], shots: true };
const pcChecksOf = (r) => PC_CHECKS.filter(([k]) => (k === 'legal' ? (r.legal && ((r.legal.refs || []).length || String(r.legal.rule || '').trim())) : k === 'tracking' ? String(r.tracking || '').trim() : k === 'cyber' ? !!(r.cyber && (r.cyber.norms || []).length) : k === 'webnorms' ? !!(r.webnorms && ((r.webnorms.rules || []).length || (pcRespOf(r).sizes || []).length)) || !!(r.responsive && (r.responsive.sizes || []).length) : k === 'ihm' ? String(r.ihm || '').trim() : k === 'free' ? String(r.free || '').trim() : k === 'tests' ? String(r.tests || '').trim() : !!r[k]));

// ---------- Page du module ----------
async function openPageCtlCard(prefill) {
  const list = await pcList();
  const tab = await getTab().catch(() => null);
  const curPath = tab && /^https?:/.test(tab.url || '') ? (() => { try { return new URL(tab.url).pathname; } catch (_) { return ''; } })() : '';
  const card = add('plan card-in', `<h3>🎯 Contrôles par page${typeof figmaTglHtml === 'function' ? ' ' + figmaTglHtml() : ''}</h3>
    <div class="meta">Assigne à une page précise les contrôles de plusieurs agents : une règle juridique sur la page panier, l’accessibilité sur le tunnel, un événement de tracking sur la fiche produit, des contrôles ou des tests en expression libre… Lance-les sur la page, ou laisse-les se déclencher quand une exécution arrive sur cette page.</div>
    <div data-pc="list"></div>
    <div class="acts"><button class="primary" data-pc="new">➕ Nouvelle règle de page${curPath ? ' (page actuelle)' : ''}</button></div>
    <div data-pc="form"></div>`, true);
  const q = (k) => card.querySelector(`[data-pc=${k}]`);
  const draw = async () => {
    const l = await pcList(); const t = await getTab().catch(() => null);
    q('list').innerHTML = l.length ? l.map((r, i) => { const ch = pcChecksOf(r); const here = t && pcMatch(r.page, t.url); return `<div class="mdl" style="margin:6px 0"><b>${esc(r.name || r.page)}</b> <span class="meta">· page : <code>${esc(r.page)}</code>${here ? ' · <b style="color:#15803d">correspond à l’onglet</b>' : ''}${r.auto ? ' · ⚡ automatique pendant les exécutions' : ''}</span>
      <div class="meta">${ch.length ? ch.map(([, l]) => l).join(' · ') : 'aucun contrôle choisi'}${r.lock ? ` · 🔒 page bloquée (${r.lock === 'page' ? 'page seule' : 'profondeur ' + r.lock})` : ''}</div>
      <div class="acts"><button class="primary" data-pcrun="${i}">▶ Lancer sur la page</button><button data-pcedit="${i}">✏ Modifier</button><button data-pcdel="${i}">🗑 Supprimer</button></div></div>`; }).join('')
      : '<div class="meta">Aucune règle de page. ➕ Crée la première : choisis la page puis les contrôles à y faire.</div>';
  };
  const form = (r, idx) => {
    const cfgRefs = (r.legal && r.legal.refs) || [];
    q('form').innerHTML = `<fieldset style="border:1px solid var(--bd);border-radius:8px;padding:6px 10px;margin:8px 0"><legend><b>${idx == null ? '➕ Nouvelle règle de page' : '✏ Modifier la règle'}</b></legend>
      <label>Nom<input data-pcf="name" value="${esc(r.name || '')}" placeholder="ex. Panier — contrôles de la recette"></label>
      <label>Page <span class="meta">(adresse complète, chemin contenu dans l’adresse comme « /panier », ou motif avec * comme « /produit/* »)</span><input data-pcf="page" value="${esc(r.page || '')}" placeholder="/panier"></label>
      <div class="ihm-pane maq"><div class="ihm-band">1 · RÈGLES DE LA PAGE (CONTRÔLES DES AGENTS)</div><div class="meta">Contrôles prêts à l’emploi des modules : juridique, accessibilité, pied de page, cyber, tracking, IHM.</div>
      <details ${cfgRefs.length || (r.legal && r.legal.rule) ? 'open' : ''} style="margin:6px 0"><summary><b>⚖️ Juridique</b> <span class="meta">règles à contrôler sur cette page</span></summary>
        <div style="columns:2;font-size:12px">${LEGAL_REFS.map(x => `<label style="display:flex;gap:5px;font-weight:400;break-inside:avoid"><input type="checkbox" data-pcref="${x[0]}" ${cfgRefs.includes(x[0]) ? 'checked' : ''} style="width:auto"> ${esc(x[1])}</label>`).join('')}</div>
        <label>Règle libre sur cette page<textarea data-pcf="lrule" rows="2" placeholder="Ex. : le récapitulatif doit afficher le total TTC et les frais de livraison avant le bouton de commande">${esc((r.legal && r.legal.rule) || '')}</textarea></label></details>
      <label style="display:flex;gap:6px;font-weight:400"><input type="checkbox" data-pcf="a11y" ${r.a11y ? 'checked' : ''} style="width:auto"> ♿ Audit d’accessibilité (axe-core, clavier, lecteur d’écran)</label>
      <label style="display:flex;gap:6px;font-weight:400"><input type="checkbox" data-pcf="footer" ${r.footer ? 'checked' : ''} style="width:auto"> 🦶 Liens du pied de page</label>
      <details ${r.cyber && (r.cyber.norms || []).length ? 'open' : ''} style="margin:6px 0"><summary><b>🛡 Cyber</b> <span class="meta">normes de sécurité contrôlées sur cette page (analyse passive)</span></summary>
        <div style="font-size:12px">${(typeof CYBER_NORMS !== 'undefined' ? CYBER_NORMS : []).map(([k, l]) => `<label style="display:flex;gap:5px;font-weight:400"><input type="checkbox" data-pccy="${k}" ${r.cyber && (r.cyber.norms || []).includes(k) ? 'checked' : ''} style="width:auto"> ${esc(l)}</label>`).join('')}</div></details>
      <details ${(r.webnorms && (r.webnorms.rules || []).length) || (pcRespOf(r).sizes || []).length ? 'open' : ''} style="margin:6px 0"><summary><b>🌐 Normes web</b> <span class="meta">contrôle passif du HTML et des styles ; le responsive est une sous-option</span></summary>
        <div class="meta">Sans doublon : langue, titre, titres, ids, zoom et cibles tactiles sont contrôlés par ♿ Accessibilité ; HTTPS, contenu mixte et liens noopener par 🛡 Cyber.</div>
        <div style="font-size:12px">${(typeof WEBNORMS !== 'undefined' ? WEBNORMS : []).filter(x => x[2] === 'web').map(([k, l]) => `<label style="display:flex;gap:5px;font-weight:400"><input type="checkbox" data-pcwn="${k}" data-pcwg="web" ${r.webnorms && (r.webnorms.rules || []).includes(k) ? 'checked' : ''} style="width:auto"> ${esc(l)}</label>`).join('')}</div>
        <details ${(r.webnorms && (r.webnorms.rules || []).some(k => (WEBNORMS.find(x => x[0] === k) || [])[2] === 'resp')) || (pcRespOf(r).sizes || []).length ? 'open' : ''} style="margin:6px 0 2px 10px;border-left:3px solid #c4b5fd;padding-left:8px"><summary><b>📱 Responsive</b> <span class="meta">sous-option de Normes web : règles de style et test à plusieurs dimensions d’écran (les dimensions testées sont affichées)</span></summary>
          <div style="font-size:12px">${(typeof WEBNORMS !== 'undefined' ? WEBNORMS : []).filter(x => x[2] === 'resp').map(([k, l]) => `<label style="display:flex;gap:5px;font-weight:400"><input type="checkbox" data-pcwn="${k}" data-pcwg="resp" ${r.webnorms && (r.webnorms.rules || []).includes(k) ? 'checked' : ''} style="width:auto"> ${esc(l)}</label>`).join('')}</div>
          <div class="meta" style="margin-top:4px"><b>Dimensions à tester</b> (défilement horizontal, éléments qui dépassent, contrôles hors écran, textes &lt; 12 px)</div>
          <div style="font-size:12px">${(typeof RESP_SIZES !== 'undefined' ? RESP_SIZES : []).map(([k, l, w, h]) => `<label style="display:flex;gap:5px;font-weight:400"><input type="checkbox" data-pcrs="${k}" ${(pcRespOf(r).sizes || []).includes(k) ? 'checked' : ''} style="width:auto"> <b>${w} × ${h} px</b> ${esc(l)}</label>`).join('')}
          <label style="display:flex;gap:5px;font-weight:400;margin-top:4px"><input type="checkbox" data-pcrsshot ${pcRespOf(r).shots !== false ? 'checked' : ''} style="width:auto"> 📸 Joindre un aperçu par dimension</label>
          <div class="meta">Chrome : émulation d’appareil (autorisation « débogage » demandée au 1er lancement ; une bannière peut s’afficher pendant le test). Firefox : redimensionnement de fenêtre (≥ ~500 px).</div></div></details></details>
      <label>🏷 Tracking : événements attendus <span class="meta">(séparés par des virgules)</span><input data-pcf="tracking" value="${esc(r.tracking || '')}" placeholder="view_cart, begin_checkout"></label>
      <label>🎨 IHM : lien Figma de l’écran<input data-pcf="ihm" value="${esc(r.ihm || '')}" placeholder="https://www.figma.com/design/…"></label>
      </div>
      <div class="ihm-pane cmp"><div class="ihm-band">2 · CONTRÔLES ET TESTS LIBRES DE LA PAGE</div><div class="meta">Écrits librement : vérifiés ou rédigés par l’IA sur cette page.</div>
      <label>✍ Contrôles libres <span class="meta">(un par ligne, vérifiés par l’IA sur la page)</span><textarea data-pcf="free" rows="3" placeholder="Le bouton « Valider mon panier » est visible sans défiler&#10;Le montant minimum de commande est indiqué">${esc(r.free || '')}</textarea></label>
      <label>🧪 Tests libres <span class="meta">(parcours à tester à partir de cette page : l’IA rédige les cas, à valider puis exécuter)</span><textarea data-pcf="tests" rows="2" placeholder="Modifier la quantité d’un article puis vérifier le total">${esc(r.tests || '')}</textarea></label>
      </div>
      <label>🔒 Blocage de la page <span class="meta">(pendant les contrôles et les tests de cette page, l’exécution ne sort pas du chemin)</span><select data-pcf="lock"><option value="0" ${!r.lock ? 'selected' : ''}>Aucun blocage</option><option value="1" ${+r.lock === 1 ? 'selected' : ''}>Profondeur 1 — rester sous domaine/chemin1</option><option value="2" ${+r.lock === 2 ? 'selected' : ''}>Profondeur 2 — rester sous domaine/chemin1/chemin2</option><option value="page" ${r.lock === 'page' ? 'selected' : ''}>Page uniquement — figé sur la page en cours (aucune profondeur)</option></select></label>
      <label style="display:flex;gap:6px;font-weight:400"><input type="checkbox" data-pcf="auto" ${r.auto ? 'checked' : ''} style="width:auto"> ⚡ Lancer automatiquement quand une exécution arrive sur cette page (sauf tests libres et IHM)</label>
      <div class="acts"><button class="primary" data-pc="save">💾 Enregistrer</button><button data-pc="cancel">Annuler</button></div><div class="meta" data-pc="fmsg"></div></fieldset>`;
    q('form').dataset.idx = idx == null ? '' : String(idx);
    if (typeof chkEnhance === 'function') { const fm = q('form'); chkEnhance(fm, '[data-pcref]', 'Juridique'); chkEnhance(fm, '[data-pccy]', 'Cyber'); chkEnhance(fm, '[data-pcwg=web]', 'Normes web'); chkEnhance(fm, '[data-pcwg=resp]', 'Responsive (règles)'); chkEnhance(fm, '[data-pcrs]', 'Responsive (dimensions)'); }
  };
  const readForm = () => {
    const f = (k) => q('form').querySelector(`[data-pcf=${k}]`);
    return { lock: f('lock') && f('lock').value === 'page' ? 'page' : (+(f('lock') ? f('lock').value : 0) || 0), name: f('name').value.trim(), page: f('page').value.trim(), legal: { refs: [...q('form').querySelectorAll('[data-pcref]:checked')].map(c => c.dataset.pcref), rule: f('lrule').value.trim() }, a11y: f('a11y').checked, footer: f('footer').checked, tracking: f('tracking').value.trim(), ihm: f('ihm').value.trim(), free: f('free').value.trim(), cyber: { norms: [...q('form').querySelectorAll('[data-pccy]:checked')].map(c => c.dataset.pccy) }, webnorms: { rules: [...q('form').querySelectorAll('[data-pcwn]:checked')].map(c => c.dataset.pcwn), responsive: { sizes: [...q('form').querySelectorAll('[data-pcrs]:checked')].map(c => c.dataset.pcrs), shots: !!(q('form').querySelector('[data-pcrsshot]') || {}).checked } }, tests: f('tests').value.trim(), auto: f('auto').checked };
  };
  card.addEventListener('click', async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    const l = await pcList();
    if (b.dataset.pc === 'new') { form({ page: prefill || curPath, a11y: false }, null); return; }
    if (b.dataset.pc === 'cancel') { q('form').innerHTML = ''; return; }
    if (b.dataset.pc === 'save') {
      const r = readForm();
      if (!r.page) { q('form').querySelector('[data-pc=fmsg]').textContent = '⚠ Indique la page (adresse, chemin ou motif).'; return; }
      if (!pcChecksOf(r).length) { q('form').querySelector('[data-pc=fmsg]').textContent = '⚠ Choisis au moins un contrôle.'; return; }
      const idx = q('form').dataset.idx;
      if (idx === '') l.push({ id: 'pc-' + Date.now().toString(36), ...r }); else l[+idx] = { ...l[+idx], ...r };
      await pcSave(l); q('form').innerHTML = ''; await draw(); return;
    }
    if (b.dataset.pcedit !== undefined) { form(l[+b.dataset.pcedit], +b.dataset.pcedit); return; }
    if (b.dataset.pcdel !== undefined) { const r = l[+b.dataset.pcdel]; if (!(await panelConfirm(`Supprimer la règle de page « ${r.name || r.page} » ?`, { ok: 'Supprimer' }))) return; l.splice(+b.dataset.pcdel, 1); await pcSave(l); await draw(); return; }
    if (b.dataset.pcrun !== undefined) { b.disabled = true; try { await pcRun(l[+b.dataset.pcrun], { navigate: true }); } finally { b.disabled = false; } }
  });
  await draw();
  return card;
}

// ---------- Exécution des contrôles d'une règle ----------
/** Lance les contrôles d'une règle de page. opts.navigate : ouvre la page si l'onglet n'y est pas (adresse complète). opts.auto : pendant une exécution. */
async function pcRun(r, opts = {}) {
  let tab = opts.tab || await getTab();
  if (!pcMatch(r.page, tab.url)) {
    if (opts.navigate && /^https?:\/\//i.test(r.page) && !r.page.includes('*')) { await ihmGoto(tab.id, r.page); tab = await chrome.tabs.get(tab.id); }
    else if (opts.navigate && /^\//.test(r.page) && !r.page.includes('*') && /^https?:/.test(tab.url || '')) { await ihmGoto(tab.id, new URL(r.page, tab.url).href); tab = await chrome.tabs.get(tab.id); }
    else if (!opts.force) { add('err', `🎯 L’onglet n’est pas sur la page « ${r.page} » : ouvre-la puis relance.`); return null; }
  }
  // 🔒 Blocage de la page : posé au lancement manuel, d'après l'adresse réelle de la page (profondeur 1 ou 2)
  if (r.lock && !opts.auto && typeof pageLockSet === 'function' && /^https?:/.test(tab.url || '')) await pageLockSet({ ...pageLockScope(tab.url, r.lock === 'page' ? 'page' : +r.lock), name: r.name || r.page });
  const checks = pcChecksOf(r).filter(([k]) => !opts.auto || (k !== 'tests' && k !== 'ihm'));
  const sum = add('bot', `<b>🎯 Contrôles de la page — ${esc(r.name || r.page)}</b> <span class="meta">${esc(tab.url)}${opts.auto ? ' · déclenchés par l’exécution' : ''}</span><table class="ihm" data-pcsum><thead><tr><th>Contrôle</th><th>Résultat</th><th>Détail</th></tr></thead><tbody></tbody></table><div data-pcfree></div>`, true);
  const row = (label, res, det) => sum.querySelector('[data-pcsum] tbody').insertAdjacentHTML('beforeend', `<tr><td>${label}</td><td>${res}</td><td>${det || ''}</td></tr>`);
  let PC_RESP = null; const constats = []; // constats de tous les contrôles : bug, localisation, copie, CSV (comme l'accessibilité)
  const OK = '<b style="color:#15803d">✅ OK</b>', KO = (n) => `<b style="color:#b91c1c">❌ ${n || ''} écart(s)</b>`, INFO = '<b style="color:#2563eb">ℹ voir ci-dessous</b>', ERR = '<b style="color:#b45309">⚠ non effectué</b>';
  for (const [k, label] of checks) {
    const opId = typeof opStart === 'function' ? opStart('🎯 ' + label) : null;
    try {
      if (k === 'legal') {
        const base = await getLegalConfig();
        const cfg = { ...base, refs: r.legal.refs || [], custom: r.legal.rule || '' };
        let ihm = null; try { ihm = await runLegalIhm(tab.id, cfg); if (ihm) ihm.checks = ihm.checks.filter(c => cfg.refs.includes(LEGAL_IHM_REF[c.id])); } catch (_) { ihm = null; }
        let audit = null, err = ''; try { audit = await runLegalAudit(tab.id, cfg); } catch (e2) { err = e2.message; }
        legalShowPageResult(audit, ihm, err, cfg, `⚖️ ${esc(r.name || r.page)} — règles de la page`);
        const n = (audit ? audit.findings.length : 0) + (ihm ? ihm.checks.filter(c => c.statut === 'ko').length : 0);
        (audit ? audit.findings : []).forEach(f => constats.push({ replay: { kind: 'legal', regle: f.regle, cfg }, source: '⚖️ Juridique', gravite: f.gravite || 'Majeure', titre: `${f.regle} : ${f.constat}`, attendu: f.regle, obtenu: f.constat + (f.recommandation ? '\nRecommandation : ' + f.recommandation : ''), preuve: f.preuve || '' }));
        (ihm ? ihm.checks.filter(c => c.statut === 'ko') : []).forEach(c => constats.push({ replay: { kind: 'legalIhm', id: c.id, cfg }, source: '⚖️ Juridique (IHM)', gravite: LEGAL_IHM_GRAV[c.id] || 'Majeure', titre: `${c.regle} : élément absent ou non conforme`, attendu: c.regle, obtenu: 'Élément absent ou non conforme sur la page', preuve: c.preuve || '' }));
        row(label, audit || ihm ? (n ? KO(n) : OK) : ERR, esc((cfg.refs.length ? cfg.refs.length + ' règle(s) du référentiel' : '') + (cfg.custom ? (cfg.refs.length ? ' + ' : '') + 'règle libre' : '') + (err ? ' · ' + err : '')));
      } else if (k === 'a11y') {
        const audit = await runA11yAudit(tab.id, {});
        const el = add('bot', a11yHtml(audit), true); bindA11yCard(el, audit, tab.id);
        row(label, audit.violations.length ? KO(audit.violations.length) : OK, esc(audit.violations.length ? audit.violations.length + ' type(s) de constat' : 'aucun constat'));
      } else if (k === 'footer') {
        const box = add('bot', `<b>🦶 Liens du pied de page — ${esc(r.name || r.page)}</b><div data-pcfoot></div>`, true).querySelector('[data-pcfoot]');
        const res = await legalFooterTest(null, box);
        const n = res ? res.rows.filter(x => x.ko).length + res.missing.length : -1;
        if (res) {
          res.missing.forEach(m => constats.push({ replay: { kind: 'footMissing', id: m.id }, source: '🦶 Pied de page', gravite: m.grav, titre: `Lien obligatoire absent : ${m.label}`, attendu: `Lien « ${m.label} » dans le pied de page`, obtenu: 'Lien absent', preuve: '', sel: 'footer,[role=contentinfo]' }));
          res.rows.filter(x => x.ko).forEach(x => constats.push({ replay: { kind: 'footKo', href: x.h }, source: '🦶 Pied de page', gravite: 'Majeure', titre: `Lien « ${x.t || x.h} » en erreur`, attendu: 'Page cible valide (HTTP 200) correspondant au libellé', obtenu: x.pb.join(' ; ') + '\nAdresse : ' + x.h, preuve: x.t || '', sel: x.t ? '' : `a[href="${String(x.h).replace(/"/g, '')}"]` }));
        }
        row(label, n < 0 ? ERR : n ? KO(n) : OK, res ? esc(res.rows.length + ' lien(s) testé(s)' + (res.missing.length ? ' · ' + res.missing.map(m => m.label).join(', ') + ' absent(s)' : '')) : '');
      } else if (k === 'tracking') {
        const evs = r.tracking.split(/[,;\n]+/).map(x => x.trim()).filter(Boolean);
        const res = [];
        for (const ev of evs) { const c = await trkCheckOnTab(tab.id, { event: ev }, 0); res.push({ ev, ok: !!c.passed, s: c.summary || '' }); }
        const ko = res.filter(x => !x.ok);
        ko.forEach(x => constats.push({ replay: { kind: 'trk', ev: x.ev }, source: '🏷 Tracking', gravite: 'Majeure', titre: `Événement « ${x.ev} » non envoyé`, attendu: `Envoi de l’événement « ${x.ev} » sur la page`, obtenu: x.s || 'Aucun envoi capturé', preuve: '' }));
        row(label, ko.length ? KO(ko.length) : OK, res.map(x => `${x.ok ? '✅' : '❌'} ${esc(x.ev)}`).join(' · '));
      } else if (k === 'ihm') {
        if (typeof qaFigmaOn !== 'undefined' && !qaFigmaOn) { row(label, ERR, 'test sans Figma (🚫) : contrôle de maquette ignoré'); continue; }
        await ihmRun({ link: r.ihm, visual: true });
        row(label, INFO, 'constats et bugs dans le résultat 🎨 Test IHM');
      } else if (k === 'cyber') {
        const base = await getCyberConfig(); const cfg = { ...base, norms: r.cyber.norms };
        const a = await cyberAnalyzeTab(tab.id, cfg.norms);
        cyberResultCard(`🛡 Cyber — ${esc(r.name || r.page)} (normes de la page)`, a.results, cfg, { url: a.url });
        const ko = a.results.filter(x => x.statut === 'ko' && cyberGravRank(x.grav) <= cyberGravRank(cfg.minGravite));
        ko.forEach(x => constats.push({ replay: { kind: 'cyber', id: x.id, norms: cfg.norms }, source: '🛡 Cyber', gravite: x.grav === 'Critique' ? 'Bloquante' : x.grav === 'Info' ? 'Mineure' : x.grav, titre: `[Cyber] ${x.label}`, attendu: x.reco, obtenu: x.constat, norme: x.refs.map(y => cyberNormLbl(y.n) + ' ' + y.ref).join(' ; ') }));
        row(label, ko.length ? KO(ko.length) : OK, esc(cfg.norms.map(cyberNormLbl).map(x => x.split(' — ')[0]).join(', ')));
      } else if (k === 'webnorms') {
        // 🌐 Normes web ; sous-option 📱 Responsive : règles de style + test aux dimensions choisies (un seul contrôle, sans doublon)
        const wn = { ...(r.webnorms || {}), rules: ((r.webnorms || {}).rules || []).filter(k => WEBNORMS_DEFAULT.includes(k)) }, rs = pcRespOf(r); let nKo = 0; const det = [];
        if (wn.rules.length) {
          const a = await webnormsAnalyzeTab(tab.id, wn.rules, {});
          webnormsResultCard(`🌐 Normes web — ${esc(r.name || r.page)}`, a);
          const ko = a.results.filter(x => x.statut === 'ko'); nKo += ko.length; det.push(a.results.length + ' règle(s)');
          ko.forEach(x => constats.push({ replay: { kind: 'webnorms', id: x.id, rules: wn.rules }, source: ((WEBNORMS.find(y => y[0] === x.id) || [])[2] === 'resp' ? '🌐 Normes web › 📱 Responsive' : '🌐 Normes web'), gravite: x.grav || 'Mineure', sel: x.sel || '', titre: `[Web] ${webnormsLbl(x.id)}`, attendu: x.reco, obtenu: x.constat, norme: x.norme }));
        }
        if ((rs.sizes || []).length) {
          const a = await respRun(tab.id, rs.sizes, { shots: rs.shots }); PC_RESP = a;
          respResultCard(`📱 Responsive (Normes web) — ${esc(r.name || r.page)}`, a, tab.url);
          const ko = a.rows.filter(x => !x.ok); nKo += ko.length; det.push(a.rows.map(x => x.measured.vw + '×' + x.measured.vh).join(' · '));
          respFindings({ ...a, rows: ko }, tab.url).forEach(f => { const idm = /(\d+)×(\d+) px/.exec(f.titre); const x = ko.find(k => idm && String(k.asked.w) === idm[1] && String(k.asked.h) === idm[2]) || ko[0]; constats.push({ ...f, source: '🌐 Normes web › 📱 Responsive', replay: { kind: 'responsive', id: x.id } }); });
        }
        row(label, nKo ? KO(nKo) : OK, esc(det.join(' · ')));
      } else if (k === 'free') {
        const res = await pcFreeCheck(tab, r);
        pcFreeRender(res, sum.querySelector('[data-pcfree]'));
        const ko = res.items.filter(x => x.statut === 'KO').length;
        res.items.forEach(x => { if (x.statut !== 'OK') constats.push({ replay: { kind: 'free', text: x.controle }, source: '✍ Contrôle libre', gravite: x.statut === 'KO' ? 'Majeure' : 'Mineure', titre: x.controle, attendu: x.controle, obtenu: (x.statut === 'À vérifier' ? 'À vérifier : ' : '') + x.constat, preuve: x.preuve || '', aVerifier: x.statut === 'À vérifier' }); });
        row(label, ko ? KO(ko) : OK, esc(res.items.length + ' contrôle(s)' + (res.items.some(x => x.statut === 'À vérifier') ? ' · certains à vérifier' : '')));
      } else if (k === 'tests') {
        const g = await onSendTestCases(`Sur la page ${tab.url} (${tab.title || ''}) — page « ${r.name || r.page} » : ${r.tests}${r.lock && typeof pageLockLabel === 'function' ? ` — CONTRAINTE : le test reste sur la page, sans sortir de ${pageLockLabel()} (aucune étape ne mène ailleurs)` : ''}`, { fresh: true, direct: true, force: true });
        const n = g && g.testCases ? g.testCases.length : 0;
        row(label, n ? INFO : ERR, n ? esc(n + ' cas rédigé(s) dans l’éditeur : valide-les puis ▶ exécute-les') : esc((g && (g.error || g.reply)) || 'aucun cas'));
      }
    } catch (e) { row(label, ERR, esc(e.message)); }
    finally { if (opId != null && typeof opEnd === 'function') opEnd(opId); }
  }
  const box = document.createElement('div'); sum.appendChild(box);
  PC_SUM = [...sum.querySelectorAll('[data-pcsum] tbody tr')].map(tr => [...tr.children].map(td => td.textContent.replace(/\s+/g, ' ').trim())); PC_RESP_LAST = PC_RESP;
  if (constats.length) { const shot = await captureTab(tab.windowId).catch(() => null); pcConstatsRender(constats, box, tab, r, shot); }
  else {
    box.innerHTML = '<div class="meta" style="margin-top:6px">✅ Aucun constat sur cette page pour les contrôles choisis.</div><div class="acts" data-pcnoc></div>';
    const sm = PC_SUM, rs2 = PC_RESP;
    if (typeof modReportBar === 'function') modReportBar(box.querySelector('[data-pcnoc]'), () => ({ ctx: { module: 'Page', title: 'Contrôles de la page — ' + (r.name || r.page), url: tab.url, rule: r.page, summary: sm, resp: rs2 }, tab, list: [] }));
  }
  sum.__constats = constats;
  return sum;
}

// ---------- Constats de la page : bug par constat, bugs cochés, 📍 localisation, copie Jira, CSV (comme l'accessibilité) ----------
let PC_SUM = null, PC_RESP_LAST = null; // synthèse et analyse responsive du dernier lancement (rapport d'exécution complet)
const PC_COL = { Critique: '#b91c1c', Bloquante: '#b91c1c', Majeure: '#ea580c', Mineure: '#2563eb', Info: '#6b7280' };
const PC_ST = { todo: '<b style="color:#b45309">⏳ à valider</b>', ok: '<b style="color:#15803d">✅ validé</b>', no: '<b style="color:#6b7280">✖ rejeté</b>' };
const PC_RP = { conf: '<div style="color:#b91c1c;font-size:11px">🔁 confirmé au rejeu</div>', gone: '<div style="color:#15803d;font-size:11px">🔁 non reproduit</div>', run: '<div style="font-size:11px">🔁 rejeu…</div>' };
function pcConstatsTableHtml(list, withActs) {
  return `<table class="ihm" style="font-size:12px;width:100%"><thead><tr>${withActs ? '<th></th>' : ''}<th>N°</th><th>Contrôle</th><th>Gravité</th><th>Constat</th><th>Preuve / localisation</th>${withActs ? '<th>État</th><th></th>' : ''}</tr></thead><tbody>${list.map((c, i) => `<tr data-pcrow="${i}">${withActs ? `<td><input type="checkbox" data-pcck="${i}" ${c.aVerifier ? '' : 'checked'} style="width:auto"></td>` : ''}<td>${i + 1}</td><td>${esc(c.source)}</td><td><b style="color:${PC_COL[c.gravite] || '#555'}">${esc(c.gravite)}</b>${c.aVerifier ? '<div class="meta">à vérifier</div>' : ''}</td><td>${esc(c.titre)}${c.obtenu && c.obtenu !== c.titre ? `<div class="meta">${esc(c.obtenu)}</div>` : ''}</td><td>${c.preuve ? '« ' + esc(c.preuve) + ' »' : '—'}${c.loc ? `<div class="meta">🎯 ${esc(c.loc.label)}</div>${c.loc.img && !withActs ? '' : ''}` : ''}</td>${withActs ? `<td>${PC_ST[c.state || 'todo']}${c.rp ? PC_RP[c.rp] : ''}</td><td style="white-space:nowrap"><div class="pc-acts">${c.preuve || c.sel ? `<button data-pcloc="${i}" title="Voir le constat sur la page">📍</button>` : ''}${c.replay ? `<button data-pcrp="${i}" title="Rejouer ce contrôle pour confirmer le constat">🔁</button>` : ''}<button data-pcpick="${i}" title="Choisir sur la page l’élément à indiquer dans le bug">🎯</button><button data-pcok="${i}" title="Valider le constat (nécessaire pour créer le bug)" ${c.state === 'ok' ? 'disabled' : ''}>✅</button><button data-pcno="${i}" title="Rejeter le constat (faux positif)" ${c.state === 'no' ? 'disabled' : ''}>✖</button><button data-pcbug="${i}" title="${c.state === 'ok' ? 'Créer le bug dans QA-ALM' : 'Valide d’abord le constat'}" ${c.state === 'ok' && !c.bug ? '' : 'disabled'}>${c.bug ? '✔ ' + esc(c.bug) : '🐞'}</button></div></td>` : ''}</tr>`).join('')}</tbody></table>`;
}
/** 🔁 Rejoue le contrôle d'un constat sur la page : true = toujours présent (confirmé), false = non reproduit. */
async function pcReplay(c, tab) {
  const rp = c.replay || {};
  if (rp.kind === 'legal') { const a = await runLegalAudit(tab.id, rp.cfg); return a.findings.some(f => f.regle === rp.regle || legalNormTxt(f.regle).slice(0, 20) === legalNormTxt(rp.regle).slice(0, 20)); }
  if (rp.kind === 'legalIhm') { const h = await runLegalIhm(tab.id, rp.cfg); return h.checks.some(x => x.id === rp.id && x.statut === 'ko'); }
  if (rp.kind === 'footMissing') { const req = LEGAL_FOOTER_REQ.find(x => x.id === rp.id); const f = await legalReadFooter(tab.id); return !(f && [...(f.links || []), ...(f.extra || [])].some(l => legalReqMatch(req, l))); }
  if (rp.kind === 'footKo') { const k = await legalCheckUrl(rp.href); return !k.ok; }
  if (rp.kind === 'trk') { const k = await trkCheckOnTab(tab.id, { event: rp.ev }, 0); return !k.passed; }
  if (rp.kind === 'responsive') { const a = await respRun(tab.id, [rp.id], { shots: false }); return a.rows.some(x => !x.ok); }
  if (rp.kind === 'webnorms') { const a = await webnormsAnalyzeTab(tab.id, [rp.id]); return a.results.some(x => x.id === rp.id && x.statut === 'ko'); }
  if (rp.kind === 'cyber') { const a = await cyberAnalyzeTab(tab.id, rp.norms); return a.results.some(x => x.id === rp.id && x.statut === 'ko'); }
  if (rp.kind === 'free') { const r = await pcFreeCheck(tab, { free: rp.text }); return (r.items[0] || {}).statut !== 'OK'; }
  throw new Error('rejeu indisponible pour ce constat');
}
/** Exécutée dans la page : l'utilisatrice clique l'élément à indiquer dans le bug (Échap pour annuler). */
function pcPickInPage(o) {
  return new Promise((resolve) => {
    document.querySelectorAll('.__pc_pick').forEach(n => n.remove());
    const esc = (v) => (window.CSS && CSS.escape) ? CSS.escape(v) : String(v).replace(/[^\w-]/g, '\\$&');
    const path = (el) => { if (el.id && document.querySelectorAll('#' + esc(el.id)).length === 1) return '#' + esc(el.id); const parts = []; let n = el; while (n && n.nodeType === 1 && n !== document.documentElement && parts.length < 6) { let p = n.tagName.toLowerCase(); if (n.id && document.querySelectorAll('#' + esc(n.id)).length === 1) { parts.unshift('#' + esc(n.id)); break; } const sib = n.parentElement ? [...n.parentElement.children].filter(c => c.tagName === n.tagName) : []; if (sib.length > 1) p += ':nth-of-type(' + (sib.indexOf(n) + 1) + ')'; parts.unshift(p); n = n.parentElement; } return parts.join(' > '); };
    const bar = document.createElement('div'); bar.className = '__pc_pick'; bar.textContent = '🎯 ' + (o.label || 'Clique sur l’élément du constat') + ' — Échap pour annuler';
    bar.style.cssText = 'position:fixed;left:50%;top:8px;transform:translateX(-50%);z-index:2147483647;background:#e31e24;color:#fff;font:600 13px system-ui;padding:6px 12px;border-radius:8px;box-shadow:0 2px 8px rgba(0,0,0,.3)';
    const hl = document.createElement('div'); hl.className = '__pc_pick'; hl.style.cssText = 'position:fixed;z-index:2147483646;pointer-events:none;border:3px solid #e31e24;border-radius:4px;background:rgba(227,30,36,.08)';
    document.documentElement.append(bar, hl);
    const move = (e) => { const t = e.target; if (!t || t === bar) return; const r = t.getBoundingClientRect(); Object.assign(hl.style, { left: r.left - 3 + 'px', top: r.top - 3 + 'px', width: r.width + 6 + 'px', height: r.height + 6 + 'px' }); };
    const done = (v) => { document.removeEventListener('mousemove', move, true); document.removeEventListener('click', click, true); document.removeEventListener('keydown', key, true); bar.remove(); hl.remove(); resolve(v); };
    const click = (e) => { if (e.target === bar) return; e.preventDefault(); e.stopPropagation(); const t = e.target; const r = t.getBoundingClientRect(); done({ ok: true, sel: path(t), text: String(t.innerText || t.getAttribute('aria-label') || t.getAttribute('alt') || t.tagName).replace(/\s+/g, ' ').trim().slice(0, 120), rect: { x: r.left, y: r.top, w: r.width, h: r.height }, dpr: window.devicePixelRatio || 1, url: location.href }); };
    const key = (e) => { if (e.key === 'Escape') { e.preventDefault(); done({ ok: false, msg: 'sélection annulée' }); } };
    document.addEventListener('mousemove', move, true); document.addEventListener('click', click, true); document.addEventListener('keydown', key, true);
    setTimeout(() => done({ ok: false, msg: 'délai dépassé (2 min)' }), 120000);
  });
}
/** Capture annotée : la page avec l'élément choisi encadré en rouge (image jointe au bug). */
async function pcAnnotatedShot(tab, pick) {
  const shot = await captureTab(tab.windowId); if (!shot) return null;
  const bmp = await createImageBitmap(await (await fetch(shot)).blob());
  const cv = new OffscreenCanvas(bmp.width, bmp.height); const cx = cv.getContext('2d'); cx.drawImage(bmp, 0, 0);
  const k = bmp.width / (pick.vw || bmp.width / (pick.dpr || 1)); const r = pick.rect; // px CSS → px de la capture
  cx.strokeStyle = '#e31e24'; cx.lineWidth = Math.max(3, 3 * (pick.dpr || 1)); cx.strokeRect(r.x * k - 4, r.y * k - 4, r.w * k + 8, r.h * k + 8);
  cx.fillStyle = '#e31e24'; cx.font = `bold ${Math.round(13 * (pick.dpr || 1))}px system-ui`; const lab = '🎯 Localisation du bug'; cx.fillRect(r.x * k - 4, Math.max(0, r.y * k - 26 * (pick.dpr || 1)), cx.measureText(lab).width + 12, 22 * (pick.dpr || 1)); cx.fillStyle = '#fff'; cx.fillText(lab, r.x * k + 2, Math.max(16, r.y * k - 9 * (pick.dpr || 1)));
  const b = await cv.convertToBlob({ type: 'image/jpeg', quality: 0.75 });
  return new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.onerror = rej; fr.readAsDataURL(b); });
}
function pcConstatsRender(list, out, tab, r, shot) {
  const sm = PC_SUM, rsp = PC_RESP_LAST;
  const draw = () => {
    const nOk = list.filter(c => c.state === 'ok').length, nTodo = list.filter(c => c.state === 'ok' && !c.bug).length;
    out.innerHTML = `<div style="margin-top:8px"><b>📋 Constats de la page</b> <span class="meta">${list.length} constat(s) · ${nOk} validé(s) — 🔁 rejoue pour confirmer, 🎯 choisis l’élément à indiquer dans le bug, ✅ valide puis 🐞</span></div>${pcConstatsTableHtml(list, true)}
      <div class="acts"><button data-pcrpall>🔁 Rejouer les constats cochés</button><button data-pcokall>✅ Valider les cochés</button><button class="primary" data-pcall ${nTodo ? '' : 'disabled title="Aucun constat validé sans bug"'}>🐞 Créer les bugs des constats validés (${nTodo})</button><button data-pccp>📋 Copier pour Jira</button><button data-pccsv>⬇ CSV</button></div><div class="meta" data-pcmsg></div>`;
    if (typeof modReportBar === 'function') modReportBar(out.querySelector('.acts'), () => ({ ctx: { module: 'Page', title: 'Contrôles de la page — ' + (r.name || r.page), url: tab.url, rule: r.page, summary: sm, resp: rsp }, tab,
      list: list.map(c => ({ ...c, sel: c.sel || (c.loc && c.loc.sel) || '', img: c.img || (c.loc && c.loc.img) || '' })) }));
  };
  const msg = (t) => { const m = out.querySelector('[data-pcmsg]'); if (m) m.textContent = t; };
  const anoOf = (c) => {
    const locTxt = c.loc ? `\nLocalisation : ${c.loc.label}${c.loc.sel ? ' (' + c.loc.sel + ')' : ''}` : '';
    const an = { type: 'Contrôle de page', titre: `[Page ${String(r.name || r.page).slice(0, 40)}][${c.source.replace(/^\S+\s/, '')}] ${String(c.titre).slice(0, 110)}`, gravite: (c.gravite === 'Critique' ? 'Critique' : c.gravite) + ' (à qualifier)', preconditions: '',
      repro: `1. Ouvrir ${tab.url}\n2. Contrôle « ${c.source} » de la règle de page « ${r.name || r.page} »${c.loc ? `\n3. Repérer l’élément : ${c.loc.label}${c.loc.sel ? ' (' + c.loc.sel + ')' : ''}` : c.preuve ? `\n3. Repérer « ${c.preuve} »` : ''}`, attendu: c.attendu || c.titre, obtenu: (c.obtenu || c.titre) + locTxt, url: tab.url,
      preuves: [`Règle de page « ${r.name || r.page} » (${r.page})`, c.rp === 'conf' ? 'Constat confirmé au rejeu du contrôle' : 'Constat validé par la testeuse', c.loc ? `Localisation choisie : ${c.loc.label}${c.loc.sel ? ' — sélecteur ' + c.loc.sel : ''}` : (c.preuve ? `Preuve sur la page : « ${c.preuve} »` : 'Pas de localisation précise'), (c.loc && c.loc.img) ? 'Capture jointe : élément du bug encadré en rouge' : shot ? 'Capture jointe : page contrôlée' : 'Pas de capture'],
      screenshot: (c.loc && c.loc.img) || shot || null, etape: 0, env: { date: new Date().toLocaleString((self.qaLoc ? self.qaLoc() : 'fr-FR')), navigateur: 'Chrome', os: navigator.platform || '', resolution: '', compte: 'n/a', url: tab.url } };
    return typeof bugWithGlobal === 'function' ? bugWithGlobal(an, 'Tableau global des constats de la page « ' + (r.name || r.page) + ' »', pcConstatsTableHtml(list, false)) : an;
  };
  const picked = () => [...out.querySelectorAll('[data-pcck]:checked')].map(x => +x.dataset.pcck);
  const replayOne = async (i) => { const c = list[i]; c.rp = 'run'; draw(); try { c.rp = (await pcReplay(c, tab)) ? 'conf' : 'gone'; } catch (e) { c.rp = null; msg('🔁 Rejeu impossible : ' + e.message); } draw(); };
  out.addEventListener('click', async (ev) => {
    const b = ev.target.closest('button'); if (!b) return;
    const ix = (k) => +b.dataset[k];
    if (b.dataset.pcloc !== undefined) { const c = list[ix('pcloc')]; try { const [x] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: pcLocateInPage, args: [{ text: c.preuve, sel: (c.loc && c.loc.sel) || c.sel, label: c.source + ' — ' + String(c.titre).slice(0, 60) }] }); msg(x && x.result && x.result.ok ? '📍 Constat localisé sur la page.' : '📍 ' + ((x && x.result && x.result.msg) || 'élément introuvable')); } catch (e) { msg('Localisation impossible : ' + e.message); } return; }
    if (b.dataset.pcrp !== undefined) { await replayOne(ix('pcrp')); return; }
    if (b.dataset.pcpick !== undefined) {
      const c = list[ix('pcpick')]; msg('🎯 Clique sur la page l’élément à indiquer dans le bug (Échap pour annuler)…');
      try { await chrome.tabs.update(tab.id, { active: true }); } catch (_) { /* onglet fermé */ }
      try {
        const [x] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: pcPickInPage, args: [{ label: 'Constat ' + (ix('pcpick') + 1) + ' : clique sur l’élément du bug' }] });
        const pk = x && x.result;
        if (!pk || !pk.ok) { msg('🎯 ' + ((pk && pk.msg) || 'aucun élément choisi')); return; }
        const [vw] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: () => window.innerWidth });
        c.loc = { sel: pk.sel, label: pk.text || pk.sel, img: await pcAnnotatedShot(tab, { ...pk, vw: vw && vw.result }).catch(() => null) };
        draw(); msg(`🎯 Localisation retenue pour le constat ${ix('pcpick') + 1} : « ${c.loc.label} »${c.loc.img ? ' (capture annotée jointe au bug)' : ''}.`);
      } catch (e) { msg('Sélection impossible : ' + e.message); }
      return;
    }
    if (b.dataset.pcok !== undefined) { list[ix('pcok')].state = 'ok'; draw(); return; }
    if (b.dataset.pcno !== undefined) { list[ix('pcno')].state = 'no'; draw(); return; }
    if (b.dataset.pcrpall !== undefined) { b.disabled = true; for (const i of picked()) if (list[i].replay) await replayOne(i); msg('🔁 Rejeu terminé : ' + list.filter(c => c.rp === 'conf').length + ' confirmé(s), ' + list.filter(c => c.rp === 'gone').length + ' non reproduit(s).'); return; }
    if (b.dataset.pcokall !== undefined) { picked().forEach(i => { if (list[i].state !== 'no') list[i].state = 'ok'; }); draw(); return; }
    if (b.dataset.pcbug !== undefined) { const c = list[ix('pcbug')]; if (c.state !== 'ok') { msg('Valide d’abord le constat (✅).'); return; } b.disabled = true; try { const rr = await createA11yDefect(anoOf(c)); c.bug = rr.id; draw(); const nb = out.querySelector(`[data-pcbug="${ix('pcbug')}"]`); if (nb && typeof bugHtmlButton === 'function') bugHtmlButton(nb, [rr.id], '⬇ HTML'); msg(rr.dup ? `${rr.id} existe déjà.` : `🐞 ${rr.id} créé dans QA-ALM.`); } catch (e) { b.disabled = false; msg('Bug impossible : ' + e.message); } return; }
    if (b.dataset.pcall !== undefined) {
      const todo = list.map((c, i) => ({ c, i })).filter(o => o.c.state === 'ok' && !o.c.bug);
      if (!todo.length) { msg('Aucun constat validé sans bug.'); return; }
      b.disabled = true; let n = 0, d = 0; const ids = [];
      try { for (const o of todo) { const rr = await createA11yDefect(anoOf(o.c)); rr.dup ? d++ : n++; ids.push(rr.id); o.c.bug = rr.id; }
        draw(); const nb = out.querySelector('[data-pcall]'); nb.textContent = `✔ ${n} bug(s) créé(s) dans QA-ALM${d ? ` · ${d} déjà existant(s)` : ''}`; nb.disabled = true; if (typeof bugHtmlButton === 'function') bugHtmlButton(nb, ids, `⬇ ${ids.length} bug(s) en HTML + tableau global`); }
      catch (e) { b.disabled = false; msg('Bugs impossibles : ' + e.message); }
      return;
    }
    if (b.dataset.pccp !== undefined) { const sel = picked().map(i => list[i]).filter(c => c.state !== 'no'); try { await navigator.clipboard.writeText(sel.map(c => anomalyText(anoOf(c))).join('\n\n----------\n\n')); b.textContent = '✔ Copié'; } catch (e) { msg('Copie impossible : ' + e.message); } return; }
    if (b.dataset.pccsv !== undefined) { const q = (v) => '"' + String(v ?? '').replace(/"/g, '""') + '"'; download(['N°;Contrôle;Gravité;Constat;Obtenu;Preuve;Localisation;État;Rejeu;Bug;Page', ...list.map((c, i) => [i + 1, c.source, c.gravite, c.titre, c.obtenu, c.preuve, c.loc ? c.loc.label + (c.loc.sel ? ' (' + c.loc.sel + ')' : '') : '', c.state === 'ok' ? 'validé' : c.state === 'no' ? 'rejeté' : 'à valider', c.rp === 'conf' ? 'confirmé' : c.rp === 'gone' ? 'non reproduit' : '', c.bug || '', tab.url].map(q).join(';'))].join('\n'), 'constats-page-' + new Date().toISOString().slice(0, 10) + '.csv', 'text/csv'); }
  });
  draw();
}
/** Exécutée dans la page : surligne l'élément du constat (sélecteur, sinon plus petit élément visible contenant le texte de preuve). */
function pcLocateInPage(o) {
  document.querySelectorAll('.__pc_hl').forEach(n => n.remove());
  const norm = (t) => String(t || '').replace(/\s+/g, ' ').trim().toLowerCase();
  let el = null;
  if (o.sel) { try { el = document.querySelector(o.sel); } catch (_) { el = null; } }
  if (!el && o.text) {
    const want = norm(o.text).slice(0, 80); const vis = (e) => { const r = e.getBoundingClientRect(); const s = getComputedStyle(e); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none'; };
    let best = null;
    for (const e of document.body.querySelectorAll('*')) { if (e.children.length > 40 || !vis(e)) continue; const t = norm(e.innerText); if (t && t.includes(want) && (!best || t.length < norm(best.innerText).length)) best = e; }
    el = best;
  }
  if (!el) return { ok: false, msg: 'élément du constat introuvable sur la page (texte : « ' + String(o.text || o.sel || '').slice(0, 60) + ' »)' };
  el.scrollIntoView({ block: 'center' });
  const r = el.getBoundingClientRect();
  const box = document.createElement('div'); box.className = '__pc_hl';
  box.style.cssText = `position:fixed;left:${r.left - 4}px;top:${r.top - 4}px;width:${r.width + 8}px;height:${r.height + 8}px;border:3px solid #e31e24;border-radius:6px;background:rgba(227,30,36,.10);z-index:2147483646;pointer-events:none`;
  const lab = document.createElement('div'); lab.textContent = '🎯 ' + (o.label || 'Constat'); lab.style.cssText = 'position:absolute;left:0;top:-22px;background:#e31e24;color:#fff;font:600 11px system-ui;padding:2px 6px;border-radius:4px;white-space:nowrap;max-width:420px;overflow:hidden;text-overflow:ellipsis';
  box.appendChild(lab); document.documentElement.appendChild(box); setTimeout(() => box.remove(), 6000);
  return { ok: true };
}

/** ✍ Contrôles libres : l'IA vérifie chaque phrase sur le contenu visible et la capture de la page. */
async function pcFreeCheck(tab, r) {
  const lines = String(r.free || '').split(/\n+/).map(x => x.trim()).filter(Boolean);
  const [inj] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: legalExtract });
  const page = inj && inj.result; if (!page) throw new Error('page illisible');
  const shot = await captureTab(tab.windowId);
  const parts = [{ type: 'text', text: `Page : ${page.url}\nTitre : ${page.title}\n\nCONTRÔLES À VÉRIFIER (un par ligne) :\n${lines.map((l, i) => `${i + 1}. ${l}`).join('\n')}\n\nTEXTE VISIBLE (tronqué) :\n${page.text}\n\nLIENS :\n${page.links.slice(0, 120).map(l => l.t + ' → ' + l.h).join('\n')}\n\nBOUTONS : ${page.buttons.join(' | ')}\nPRIX : ${page.prices.join(' ; ') || '(aucun)'}` }];
  const im = shot && _b64(shot); if (im) parts.push({ type: 'text', text: 'CAPTURE DE LA PAGE :' }, { type: 'image', mime: im.mime, data: im.data });
  const sys = 'Tu es un testeur QA. Pour CHAQUE contrôle demandé, dis s’il est respecté sur la page, uniquement d’après le texte, les liens, les boutons et la capture fournis (n’invente rien). Réponds en JSON {"controles":[{"n":1,"controle":"…","statut":"OK|KO|À vérifier","constat":"…","preuve":"texte ou élément de la page"}]}. « À vérifier » si les données ne permettent pas de conclure.';
  const raw = await callLLM(sys, [{ role: 'user', content: parts }], { maxTokens: 2000 });
  let items = []; try { items = ((parseJSON(raw) || {}).controles || []); } catch (_) { items = []; }
  items = lines.map((l, i) => { const x = items.find(y => +y.n === i + 1) || items[i] || {}; return { controle: l, statut: /^ok$/i.test(x.statut) ? 'OK' : /^ko$/i.test(x.statut) ? 'KO' : 'À vérifier', constat: x.constat || (x.statut ? '' : 'réponse de l’IA illisible'), preuve: x.preuve || '' }; });
  return { url: page.url, items, shot };
}
function pcFreeTableHtml(res) {
  const col = { OK: '#15803d', KO: '#b91c1c', 'À vérifier': '#b45309' };
  return `<table class="ihm" style="font-size:12px;width:100%"><thead><tr><th>N°</th><th>Contrôle libre</th><th>Statut</th><th>Constat et preuve</th></tr></thead><tbody>${res.items.map((x, i) => `<tr><td>${i + 1}</td><td>${esc(x.controle)}</td><td><b style="color:${col[x.statut]}">${esc(x.statut)}</b></td><td>${esc(x.constat)}${x.preuve ? `<div class="meta">Preuve : « ${esc(x.preuve)} »</div>` : ''}</td></tr>`).join('')}</tbody></table>`;
}
function pcFreeRender(res, out) {
  out.innerHTML = `<div style="margin-top:6px"><b>✍ Contrôles libres</b></div>${pcFreeTableHtml(res)}
    ${res.shot ? `<details style="margin:4px 0"><summary class="meta" style="cursor:pointer">🖼 Capture de la page (jointe aux bugs)</summary><img src="${res.shot}" alt="Page contrôlée" style="max-width:100%;border:1px solid var(--bd);border-radius:6px"></details>` : ''}
    `;
  // bugs, localisation et copie : tableau « 📋 Constats de la page » (pcConstatsRender)
}

/** Pendant une exécution : à l'arrivée sur une page, lance les règles automatiques qui y correspondent (une fois par page et par campagne). */
let pcSeen = new Set();
async function pageCtlCheckpoint(tab) {
  try {
    if (!(await moduleOn('pagectl'))) return;
    const l = (await pcList()).filter(r => r.auto); if (!l.length) return;
    const cur = await chrome.tabs.get(tab.id); const url = String(cur.url || '').split('#')[0];
    if (!/^https?:/.test(url)) return;
    for (const r of l) {
      const k = r.id + '|' + url; if (pcSeen.has(k) || !pcMatch(r.page, url)) continue;
      pcSeen.add(k);
      await pcRun(r, { tab: cur, auto: true });
    }
  } catch (e) { add('err', '🎯 Contrôles de page : ' + e.message); }
}

const _pcBtn = document.getElementById('pageCtlBtn');
if (_pcBtn) { _pcBtn.onclick = () => openPageCtlCard(); moduleOn('pagectl').then(on => { if (!on) _pcBtn.style.display = 'none'; }); }
