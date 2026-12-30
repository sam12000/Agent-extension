// 🧪 Exécuter des tickets de test Jira SANS rédaction de cas (Xray ou non).
// Le ticket est lu en lecture seule ; ses étapes (Xray, champ d'étapes, description, commentaire ou sous-tâches) sont exécutées telles quelles.
async function openJiraExecCard() {
  if (typeof run !== 'undefined' && run) return;
  const cfg = await getJiraConfig();
  if (!cfg.site) return add('err', '🧪 Renseigne d’abord ton site Jira (Options → Jira).');
  const tags = await jiraLoadTestTags();
  const card = add('plan card-in', `<h3>🧪 Exécuter des tickets de test (sans rédaction)</h3>
    <div class="meta">Un ticket de test n’a pas besoin d’être Xray : le type « Test » <b>ou</b> une étiquette suffit. Les étapes sont lues dans Xray, un champ d’étapes, la description (listes, « Étape 1 : », Given/When/Then, « Action / Résultat attendu »), un commentaire ou les sous-tâches, puis exécutées <b>telles quelles</b>. Les <b>critères d’acceptation ne sont jamais utilisés</b> : seules les étapes écrites dans le ticket comptent. Pour <b>Xray Cloud</b>, ouvre le ticket (onglet « Détails du test ») : l’outil lit le tableau <b>Action / Données / Résultat attendu</b> affiché, et la colonne Données guide la recherche de la bonne donnée dans l’application. Rien n’est écrit dans Jira.</div>
    <fieldset><legend><b>① 🎫 Tickets à tester</b></legend>
      <label>Clés ou liens Jira (séparés par des virgules ou des espaces)<input data-jx="keys" placeholder="QA-123, QA-124"></label>
      <div class="acts"><button data-jx="tab">📥 Prendre le ticket ouvert dans cet onglet</button></div>
      <details style="margin:4px 0"><summary class="meta" style="cursor:pointer"><b>🔎 Ou chercher les tickets de test</b></summary>
      <label>Étiquettes reconnues comme « test » (modifiables)<input data-jx="tags" value="${esc(tags.join(', '))}"></label>
      <div style="display:flex;gap:12px;flex-wrap:wrap;margin:4px 0"><label><input type="checkbox" data-jx="open" checked> non terminés</label><label><input type="checkbox" data-jx="sprint"> sprint en cours</label><label><input type="checkbox" data-jx="mine"> assignés à moi</label></div>
      <div class="acts"><button data-jx="search">🔎 Chercher</button><button data-jx="savetags">💾 Enregistrer les étiquettes</button></div>
      <div data-jx="res"></div>
</details>
    </fieldset>
    <div data-jx="slot"></div><div data-jx="sipslot"></div>
    <fieldset data-jx="execblk"><legend><b>⑤ ▶ Exécution</b></legend>
      <div data-jx="recap"></div>
      <label style="display:block;margin:6px 0"><input type="checkbox" data-jx="autoproof"> 📎 Télécharger automatiquement le dossier de preuves à la fin de chaque exécution</label>
      <div class="meta">Une capture d’écran est prise à <b>chaque étape</b> (bandeau : cas, étape, résultat, date, page), visible dans le résultat et dans le dossier .zip.</div>
      <div class="acts"><button class="primary" data-jx="run">▶ Exécuter sans rédaction</button><button data-jx="read">👁 Lire les étapes d’abord</button></div>
      <div class="meta" data-jx="msg"></div>
    </fieldset>
    <fieldset><legend><b>⑥ 📊 Résultats</b></legend><div data-jx="out"><div class="meta">Les étapes lues et les résultats d’exécution apparaissent ici.</div></div></fieldset>`, true);
  card.dataset.ebOff = '1';
  try { const { jiraProofAuto } = await chrome.storage.local.get('jiraProofAuto'); card.querySelector('[data-jx=autoproof]').checked = !!jiraProofAuto; } catch (_) { /* défaut */ }
  card.querySelector('[data-jx=autoproof]').onchange = (e) => chrome.storage.local.set({ jiraProofAuto: e.target.checked });
  const q = (k) => card.querySelector(`[data-jx=${k}]`);
  const keysOf = () => { const r = parseJiraInput(q('keys').value); return [...new Set([...(r.keys || []), ...[...card.querySelectorAll('[data-jxk]:checked')].map(c => c.dataset.jxk)])].slice(0, 10); };
  const tagList = () => q('tags').value.split(/[,;\s]+/).map(x => x.trim()).filter(Boolean);

  const search = async () => {
    q('msg').textContent = '🔎 Recherche…';
    try {
      await jiraSaveTestTags(tagList());
      const base = [q('open').checked && 'statusCategory != 3', q('sprint').checked && 'sprint in openSprints()', q('mine').checked && 'assignee = currentUser()'].filter(Boolean).join(' AND ');
      const tail = ' ORDER BY updated DESC', pre = base ? base + ' AND ' : '';
      const byKey = new Map();
      const runQ = async (jql) => { try { (await searchIssues({ jql, text: '' })).issues.forEach(i => byKey.set(i.key, i)); return null; } catch (e) { return e.message; } };
      const e1 = await runQ(pre + 'labels in (' + JIRA_TEST_TAGS.map(jqlStr).join(', ') + ')' + tail);
      await runQ(pre + 'issuetype in (' + ['Test', 'Test Case', 'Cas de test', 'Scénario de test', 'TNR'].map(jqlStr).join(', ') + ')' + tail); // type absent de l'instance : ignoré
      const list = [...byKey.values()].filter(i => isTestTicket(i));
      q('res').innerHTML = list.length ? `<div style="max-height:260px;overflow:auto">${list.map(i => `<label style="display:block;margin:3px 0"><input type="checkbox" data-jxk="${esc(i.key)}"> <b>${esc(i.key)}</b> ${esc(i.summary)} <span class="meta">· ${esc(i.type)} · ${esc(i.status)}${(i.labels || []).length ? ' · ' + esc(i.labels.join(', ')) : ''}</span></label>`).join('')}</div><div class="meta">Coche les tickets puis « Exécuter sans rédaction » (10 maximum).</div>` : `<div class="meta">Aucun ticket de test trouvé${e1 ? ' (' + esc(e1) + ')' : ''}. Vérifie les étiquettes ou saisis directement les clés.</div>`;
      q('msg').textContent = `✔ ${list.length} ticket(s) de test.`;
    } catch (e) { q('msg').textContent = '❌ ' + e.message; }
  };
  card.onclick = async (e) => {
    const b = e.target.closest('button[data-jx]'); if (!b) return; const k = b.dataset.jx;
    if (k === 'search') return search();
    if (k === 'tab') { try { const t = await getTab(); const key = jiraKeyFromUrl(t.url); if (key) { q('keys').value = [...new Set([...(q('keys').value.match(/[A-Z][A-Z0-9_]+-\d+/gi) || []), key])].join(', '); q('msg').textContent = '📥 Ticket ' + key + ' repris depuis l’onglet.'; } else q('msg').textContent = 'Cet onglet n’affiche pas un ticket Jira (URL en /browse/CLÉ).'; } catch (err) { q('msg').textContent = '❌ ' + err.message; } return; }
    if (k === 'savetags') { await jiraSaveTestTags(tagList()); q('msg').textContent = '💾 Étiquettes enregistrées : ' + JIRA_TEST_TAGS.join(', '); return; }
    let keys = keysOf(), imp = card._sip && k === 'run' ? await card._sip.cases() : [];
    if (k === 'run' && card._jse && card._jse.count()) { const ed = card._jse.cases(), have = new Set(card._jse.ids().map(i => i.replace(/^JT-/, ''))); imp = [...imp, ...ed]; keys = keys.filter(x => !have.has(x)); }
    if (!keys.length && !imp.length) { q('msg').textContent = 'Saisis au moins une clé de ticket (ou coche des résultats de recherche).'; return; }
    b.disabled = true;
    try {
      if (k === 'read') {
        q('msg').textContent = '📖 Lecture…'; let html = '';
        for (const key of keys) {
          try { const t = await fetchJiraTest(key); html += `<div style="margin:6px 0"><b>${esc(t.key)}</b> ${esc(t.summary)} <span class="meta">· ${t.steps.length} étape(s)${t.source ? ' · source : ' + esc(t.source) : ''}${t.startUrl ? ' · départ ' + esc(t.startUrl) : ''}</span>${t.warning ? `<div class="meta">⚠ ${esc(t.warning)}</div>` : ''}<ol style="margin:3px 0 3px 18px;padding:0;font-size:12px">${t.steps.map(s => `<li>${esc(s.action)}${s.expected ? ` <span class="meta">⇒ ${esc(s.expected)}</span>` : ''}</li>`).join('')}</ol></div>`; }
          catch (err) { html += `<div class="err m">❌ ${esc(key)} : ${esc(err.message)}</div>`; }
        }
        q('out').innerHTML = html; q('msg').textContent = 'Vérifie les étapes lues, puis lance l’exécution.';
      } else if (k === 'run') { q('msg').textContent = ''; await runJiraTestsInAgent(keys, imp); }
    } catch (err) { q('msg').textContent = '❌ ' + err.message; } finally { b.disabled = false; }
  };
  if (typeof tcMount === 'function') tcMount(card, { q, keysOf });
  if (typeof jseMount === 'function') card._jse = jseMount(card, { q, keysOf });
  if (typeof execBlockMount === 'function') {
    const rc = q('recap'); const host = document.createElement('div'); host.dataset.eb = '1'; rc.appendChild(host);
    const draw = () => {
      const ks = keysOf(), cases = [...card.querySelectorAll('[data-tck]:checked')].length, crit = [...card.querySelectorAll('[data-tcc]:checked')].length;
      const L = [];
      L.push(ks.length ? `🎫 ${ks.length} ticket(s) : ${ks.join(', ')}` : '🎫 Aucun ticket saisi ou coché');
      if (card._jse && card._jse.count()) L.push(`✏️ ${card._jse.count()} cas chargé(s) pour modification (${card._jse.edited()} modifié(s)) · ${card._jse.pages()} page(s) · ${card._jse.blocks()} bloc(s) à tester`);
      if (cases) L.push(`🔍 ${cases} cas détecté(s) coché(s)${crit ? `, ${crit} critère(s) d’acceptation retenu(s)` : ''}`);
      const ep = card.querySelector('[data-ep=on]'); if (ep) L.push(ep.checked ? '🧭 Pages, frames et conditions validés avant exécution' : '🧭 Pas de validation des pages');
      L.push(q('autoproof').checked ? '📎 Dossier de preuves téléchargé automatiquement' : '📎 Preuves visibles dans le résultat (pas de téléchargement auto)');
      const h = '<div class="meta"><b>Ce qui sera lancé :</b></div><ul style="margin:2px 0 4px 16px;padding:0;font-size:12px">' + L.map(x => `<li>${esc(x)}</li>`).join('') + '</ul>';
      if (host._h !== h) { host._h = h; host.innerHTML = h; }
    };
    let t0 = null; const later = () => { clearTimeout(t0); t0 = setTimeout(draw, 200); };
    ['input', 'change', 'click'].forEach(ev => card.addEventListener(ev, later)); new MutationObserver(later).observe(card, { childList: true, subtree: true }); draw();
  }
  if (typeof epMount === 'function') epMount(card);
  if (typeof sipMount === 'function') {
    sipMount(card, { host: q('sipslot'), key: 'Jira', name: 'Scénarios importés', help: 'Ajoute des scénarios déjà enregistrés (création de compte, connexion, panier…) à l’exécution, avec ou sans tickets : leurs actions enregistrées sont reprises telles quelles, avec les données générées.',
      actions: [{ label: '▶ Exécuter les scénarios importés (+ tickets saisis ou cochés)', primary: true, fn: async (cases) => { await runJiraTestsInAgent(keysOf(), cases); } }] }).then(m => { card._sip = m; }).catch(() => { /* bloc facultatif */ });
  }
  return card;
}
const _jtBtn = typeof document !== 'undefined' && document.getElementById('jtBtn');
if (_jtBtn) _jtBtn.onclick = () => openJiraExecCard();

// ======================= 📎 Preuves d'exécution (captures d'écran à chaque étape) =======================
/** Ajoute un bandeau (cas, étape, résultat, date, URL) sous la capture : la preuve se suffit à elle-même une fois collée dans un ticket. */
async function proofStamp(dataUrl, caption, url) {
  try {
    const bmp = await createImageBitmap(await (await fetch(dataUrl)).blob());
    const scale = bmp.width > 1280 ? 1280 / bmp.width : 1, W = Math.round(bmp.width * scale), H = Math.round(bmp.height * scale);
    if (!caption && scale === 1) return dataUrl; // rien à faire
    const bar = caption ? 46 : 0, c = new OffscreenCanvas(W, H + bar), g = c.getContext('2d');
    g.drawImage(bmp, 0, 0, W, H);
    if (caption) { g.fillStyle = '#16213e'; g.fillRect(0, H, W, bar); g.fillStyle = '#ffffff'; g.font = 'bold 15px sans-serif'; g.fillText(String(caption).slice(0, 170), 10, H + 19); g.fillStyle = '#b8c4e0'; g.font = '12px sans-serif'; g.fillText(String(url || '').slice(0, 210), 10, H + 38); }
    const blob = await c.convertToBlob({ type: 'image/jpeg', quality: 0.8 });
    return await new Promise((res) => { const f = new FileReader(); f.onload = () => res(f.result); f.readAsDataURL(blob); });
  } catch (_) { return dataUrl; }
}
const proofBytes = (dataUrl) => { const b = atob(String(dataUrl).split(',')[1] || ''); const u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; };

/** Dossier de preuves : index.html (tableau + captures), images/*.jpg, resultats.json. */
function proofPack(run, p) {
  const esc2 = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const files = {}; const rows = [];
  run.steps.forEach((s, i) => {
    const n = String(i + 1).padStart(2, '0'), img = s.screenshot ? `images/${n}_${String(s.status || '').toUpperCase()}_${slug(s.action).slice(0, 40)}.jpg` : '';
    if (img) files[img] = proofBytes(s.screenshot);
    rows.push(`<tr><td>${i + 1}</td><td>${esc2(s.action)}</td><td>${esc2(s.data || '')}</td><td>${esc2(s.expected)}</td><td class="${esc2(s.status)}">${esc2(String(s.status || '').toUpperCase())}${s.reason ? '<br><small>' + esc2(s.reason) + '</small>' : ''}</td><td>${s.proofAt ? esc2(new Date(s.proofAt).toLocaleString((self.qaLoc ? self.qaLoc() : 'fr-FR'))) : ''}<br><small>${esc2(s.proofUrl || '')}</small></td><td>${img ? `<a href="${img}"><img src="${img}" width="320"></a>` : '⚠ pas de capture'}</td></tr>`);
  });
  files['index.html'] = `<!doctype html><meta charset="utf-8"><title>Preuves — ${esc2(p.title)}</title><style>body{font-family:sans-serif;margin:20px}table{border-collapse:collapse;width:100%}td,th{border:1px solid #ccc;padding:6px;vertical-align:top;font-size:13px}th{background:#16213e;color:#fff}.pass{color:#0a7a2f;font-weight:700}.fail{color:#b00020;font-weight:700}small{color:#666}</style><h2>${esc2(p.title)}</h2><p>Verdict : <b>${esc2(run.verdict || '')}</b> · ${esc2(p.source || '')} · exécuté le ${esc2(new Date(run.startedAt).toLocaleString((self.qaLoc ? self.qaLoc() : 'fr-FR')))}</p><table><tr><th>#</th><th>Action</th><th>Données</th><th>Résultat attendu</th><th>Résultat</th><th>Date / page</th><th>Preuve</th></tr>${rows.join('')}</table>`;
  files['resultats.json'] = JSON.stringify({ cas: p.title, source: p.source, verdict: run.verdict, debut: run.startedAt, etapes: run.steps.map((s, i) => ({ n: i + 1, action: s.action, donnees: s.data || '', attendu: s.expected, statut: s.status, raison: s.reason || '', url: s.proofUrl || '', heure: s.proofAt || '', capture: !!s.screenshot })) }, null, 2);
  return files;
}

/** Bloc « Preuves » ajouté au résultat d'un ticket de test : vignettes par étape + dossier .zip. */
async function proofAttach(res, run, p, stamp) {
  const shots = run.steps.filter((s) => s.screenshot).length;
  const box = document.createElement('div');
  box.innerHTML = `<div style="margin-top:6px;font-weight:600">📎 Preuves d’exécution (${shots}/${run.steps.length} captures)</div>
    <div style="display:flex;flex-wrap:wrap;gap:6px;margin:4px 0">${run.steps.map((s, i) => s.screenshot ? `<figure style="margin:0;width:110px"><img src="${s.screenshot}" style="width:110px;border:2px solid ${s.status === 'pass' ? '#2e9e5b' : '#c0392b'};border-radius:4px"><figcaption class="meta">${i + 1}. ${esc(String(s.status || '').toUpperCase())}</figcaption></figure>` : `<div class="meta" style="width:110px">${i + 1}. ⚠ pas de capture</div>`).join('')}</div>
    <div class="acts"><button class="primary" data-a="proof">⬇ Dossier de preuves (.zip)</button></div>`;
  res.appendChild(box);
  const dl = () => { const f = proofPack(run, p); const z = tnrZip(f); const a = document.createElement('a'); a.href = URL.createObjectURL(z); a.download = `preuves-${slug(p.title)}-${stamp}.zip`; a.click(); };
  box.querySelector('[data-a=proof]').onclick = dl;
  try { const { jiraProofAuto } = await chrome.storage.local.get('jiraProofAuto'); if (jiraProofAuto) dl(); } catch (_) { /* option absente */ }
}
