// ♿ Page de l'audit d'accessibilité (bouton ♿ Audit) : avant tout diagnostic, la page ciblée et TOUT le paramétrage sont
// affichés et modifiables ; « ✅ Valider et lancer » exécute l'audit avec ces réglages (ponctuels), « 💾 » les garde par défaut.
async function openA11yCard() {
  if (typeof run !== 'undefined' && run) return;
  if (!(await a11yOn())) { add('sys', A11Y_OFF_MSG); return; }
  const tab = await getTab().catch(() => null);
  const cfg = await getA11yConfig();
  const hdr = (document.getElementById('auditLevel') || {}).value || '';
  if (hdr === 'wcag2a') cfg.level = 'A'; else if (hdr === 'wcag2aa') cfg.level = 'AA'; else if (hdr === 'wcag2aaa') cfg.level = 'AAA'; else if (hdr === 'best') { cfg.level = 'AA'; cfg.best = true; }
  const opt = (v, l, cur) => `<option value="${v}" ${String(v) === String(cur) ? 'selected' : ''}>${l}</option>`;
  const ok = tab && /^https?:/.test(tab.url || '');
  const card = add('plan card-in', `<h3>♿ Audit d’accessibilité</h3>
    <div class="meta">Vérifie la page et le paramétrage ci-dessous, puis valide pour lancer le diagnostic. Les réglages s’appliquent à cet audit ; 💾 les garde par défaut (Options → ♿ Accessibilité).</div>
    <fieldset style="border:1px solid var(--bd);border-radius:8px;padding:6px 10px;margin:8px 0"><legend><b>📄 Page diagnostiquée</b></legend>
      ${ok ? `<div><b>${esc(String(tab.title || '').slice(0, 90))}</b></div><div class="meta" style="word-break:break-all">${esc(tab.url)}</div>` : '<div class="meta" style="color:#b91c1c">⚠ L’onglet actif n’est pas une page web : ouvre la page à auditer.</div>'}
    </fieldset>
    <fieldset style="border:1px solid var(--bd);border-radius:8px;padding:6px 10px;margin:8px 0"><legend><b>🎯 Cibler un bloc et un critère</b> <span class="meta">(facultatif)</span></legend>
      <label>Bloc de la page à auditer <span class="meta">(sélecteur CSS ; vide = page entière)</span></label>
      <div style="display:flex;gap:6px"><input data-ac="focus" placeholder="#checkout, .cart-summary, footer" style="flex:1"><button data-ac="pick" ${ok ? '' : 'disabled'} title="Clique ensuite sur le bloc dans la page">🎯 Choisir sur la page</button></div>
      <label>Critère à vérifier <span class="meta">(coche, saisis, ou les deux ; rien = tous les critères du paramétrage)</span></label>
      <div style="line-height:1.8">${Object.entries(A11Y_CRITERIA).map(([k, c]) => `<label style="display:inline-flex;gap:4px;align-items:center;font-weight:400;margin-right:10px"><input type="checkbox" data-accr="${k}" style="width:auto"> ${esc(c.l)}</label>`).join('')}</div>
      <label>Critère saisi <span class="meta">(identifiant de règle axe, ex. <code>color-contrast</code>, ou une consigne libre vérifiée par l’IA, ex. « le bouton Payer est annoncé avec son prix »)</span></label>
      <input data-ac="critFree" placeholder="color-contrast ; le bouton Payer a un nom accessible clair">
      <div style="margin-top:4px"><label style="display:inline-flex;gap:4px;align-items:center;font-weight:400;margin-right:12px"><input type="checkbox" data-ac="proof" style="width:auto"> 📸 Preuve : capture du bloc</label>
      <label style="display:inline-flex;gap:4px;align-items:center;font-weight:400;margin-right:12px"><input type="checkbox" data-ac="htmldata" style="width:auto"> 🧾 Données : code HTML du bloc + rapport HTML</label>
      <label style="display:inline-flex;gap:4px;align-items:center;font-weight:400"><input type="checkbox" data-ac="ptable" style="width:auto"> 📋 Tableau de preuve HTML + CSS comparé à l’attendu</label></div>
      <div data-ac="expbox" hidden><label>✅ Attendu à pré-valider avant l’exécution <span class="meta">(modifiable)</span></label>
        <textarea data-ac="expected" rows="3" style="width:100%"></textarea>
        <label style="display:flex;gap:6px;align-items:center;font-weight:400"><input type="checkbox" data-ac="expok" style="width:auto"> J’ai relu l’attendu : je le valide, l’audit peut être lancé</label></div>
    </fieldset>
    <details data-ac="cfgbox" style="border:1px solid var(--bd);border-radius:8px;padding:6px 10px;margin:8px 0"><summary style="cursor:pointer"><b>⚙ Paramétrage du diagnostic</b> <span class="meta" data-ac="sum"></span></summary>
      <label>Outil<select data-ac="tool">${Object.entries(A11Y_TOOLS).map(([k, l]) => opt(k, esc(l), cfg.tool)).join('')}</select></label>
      <div style="display:flex;gap:8px"><label style="flex:1">Version WCAG<select data-ac="version">${['2.0', '2.1', '2.2'].map(v => opt(v, v, cfg.version)).join('')}</select></label>
      <label style="flex:1">Niveau<select data-ac="level">${opt('A', 'A', cfg.level)}${opt('AA', 'AA (RGAA)', cfg.level)}${opt('AAA', 'AAA', cfg.level)}</select></label></div>
      <label style="display:flex;gap:6px;align-items:center;font-weight:400"><input type="checkbox" data-ac="best" style="width:auto" ${cfg.best ? 'checked' : ''}> Ajouter les bonnes pratiques (au-delà du WCAG)</label>
      <label>Thèmes contrôlés <span class="meta">(aucun coché = tous)</span></label>
      <div style="line-height:1.8">${Object.entries(A11Y_CATEGORIES).map(([k, l]) => `<label style="display:inline-flex;gap:4px;align-items:center;font-weight:400;margin-right:10px"><input type="checkbox" data-accat="${k}" style="width:auto" ${(cfg.categories || []).includes(k) ? 'checked' : ''}> ${esc(l)}</label>`).join('')}</div>
      <label>Seuil d’anomalie (impact minimal)<select data-ac="impactMin">${opt('critical', 'Critique', cfg.impactMin)}${opt('serious', 'Grave (recommandé)', cfg.impactMin)}${opt('moderate', 'Modéré', cfg.impactMin)}${opt('minor', 'Mineur', cfg.impactMin)}</select></label>
      <label>Zones exclues (sélecteurs CSS, séparés par des virgules)<input data-ac="exclude" value="${esc(cfg.exclude || '')}" placeholder="#onetrust-banner-sdk, .cookie-banner"></label>
      <label style="display:flex;gap:6px;align-items:center;font-weight:400"><input type="checkbox" data-ac="incomplete" style="width:auto" ${cfg.incomplete !== false ? 'checked' : ''}> Afficher les points « à vérifier manuellement »</label>
      <label style="display:flex;gap:6px;align-items:center;font-weight:400"><input type="checkbox" data-ac="keyboard" style="width:auto" ${cfg.keyboard !== false ? 'checked' : ''}> ⌨ Navigation au clavier</label>
      <label style="display:flex;gap:6px;align-items:center;font-weight:400"><input type="checkbox" data-ac="reader" style="width:auto" ${cfg.reader !== false ? 'checked' : ''}> 🔊 Parcours lecteur d’écran</label>
    </details>
    <div class="acts"><button class="primary" data-ac="go" ${ok ? '' : 'disabled'}>✅ Valider et lancer le diagnostic</button><button data-ac="save">💾 Garder ces réglages par défaut</button><button data-ac="opts">⚙ Options</button><button data-ac="rgaa" title="Les 106 critères du RGAA : contrôle automatique partiel + jugement critère par critère">📋 Critères RGAA (106)</button></div>
    <div class="meta" data-ac="msg"></div>`, true);
  const q = (k) => card.querySelector(`[data-ac=${k}]`);
  q('rgaa').onclick = () => { if (typeof openRgaaCard === 'function') openRgaaCard(); };
  const read = () => ({
    tool: q('tool').value, version: q('version').value, level: q('level').value, best: q('best').checked, impactMin: q('impactMin').value,
    categories: [...card.querySelectorAll('[data-accat]')].filter(c => c.checked).map(c => c.dataset.accat), exclude: q('exclude').value.trim(),
    incomplete: q('incomplete').checked, keyboard: q('keyboard').checked, reader: q('reader').checked,
    proof: q('proof').checked, htmldata: q('htmldata').checked, ptable: q('ptable').checked, expected: q('expected').value.trim(), focus: q('focus').value.trim(), criteria: [...card.querySelectorAll('[data-accr]')].filter(c => c.checked).map(c => c.dataset.accr), critFree: q('critFree').value.trim()
  });
  // Résumé du paramétrage dans le titre de la section pliable (mis à jour à chaque changement)
  const IMP = { critical: 'Critique', serious: 'Grave', moderate: 'Modéré', minor: 'Mineur' };
  const sum = () => { const c = read(); q('sum').textContent = `— WCAG ${c.version} · ${c.level}${c.best ? ' + bonnes pratiques' : ''} · seuil ${IMP[c.impactMin] || c.impactMin} · ${c.categories.length ? c.categories.length + ' thème(s)' : 'tous les thèmes'}${c.exclude ? ' · exclusions' : ''} · clavier ${c.keyboard ? '✓' : '✗'} · lecteur ${c.reader ? '✓' : '✗'}`; };
  card.addEventListener('change', sum); card.addEventListener('input', sum); sum();
  // Attendu : proposé dès qu'un bloc ou un critère est choisi ; l'exécution exige sa validation
  const targeted = () => { const c = read(); return !!(c.focus || c.criteria.length || c.critFree); };
  const syncExp = (e) => { const t = targeted(); q('expbox').hidden = !t; if (e && e.target === q('expected')) { q('expected').dataset.edited = '1'; q('expok').checked = false; return; } if (t && (!q('expected').dataset.edited || !q('expected').value)) q('expected').value = a11yExpectedText(read()); if (e && e.target !== q('expok')) q('expok').checked = false; };
  card.addEventListener('change', syncExp); card.addEventListener('input', syncExp); syncExp();
  q('opts').onclick = () => chrome.tabs.create({ url: chrome.runtime.getURL('options.html') + '#a11y' });
  q('pick').onclick = async () => { q('msg').textContent = '🎯 Clique sur le bloc dans la page (Échap = annuler)…'; try { const s = await a11yPickBlock(tab.id); if (s) { q('focus').value = s; q('msg').textContent = '✔ Bloc choisi.'; } else q('msg').textContent = 'Choix annulé.'; } catch (e) { q('msg').textContent = '❌ ' + e.message; } };
  q('save').onclick = async () => { const { a11yCfg = {} } = await chrome.storage.local.get('a11yCfg'); const { focus, criteria, critFree, proof, htmldata, ptable, expected, ...keep } = read(); await chrome.storage.local.set({ a11yCfg: { ...a11yCfg, ...keep } }); q('msg').textContent = '💾 Réglages gardés par défaut.'; };
  q('go').onclick = async () => {
    const c = read(); if (targeted() && !q('expok').checked) { q('msg').textContent = '⚠ Relis l’attendu puis coche « J’ai relu l’attendu » avant de lancer.'; return; } q('go').disabled = true;
    q('msg').textContent = `▶ Diagnostic ${c.level}${c.best ? ' + bonnes pratiques' : ''} (WCAG ${c.version}) lancé…`;
    try { await runA11yFromCard(tab, c); q('msg').textContent = '✔ Diagnostic terminé : résultats ci-dessous.'; }
    catch (e) { q('msg').textContent = '❌ ' + e.message; } finally { q('go').disabled = false; }
  };
  if (ok && typeof a11yBesoinMount === 'function') { try { a11yBesoinMount(card, tab, q); } catch (_) { /* mode besoin indisponible */ } }
  if (typeof a11yTicketMount === 'function') a11yTicketMount(card, tab).catch(() => {});
  return card;
}
