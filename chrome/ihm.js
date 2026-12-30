/* Test IHM : valide la page de l'onglet actif contre sa maquette Figma (textes, libellés, comparaison visuelle optionnelle). */
const IHM_STOP = new Set(['les', 'des', 'une', 'pour', 'avec', 'dans', 'sur', 'par', 'qui', 'que', 'est', 'aux', 'und', 'the', 'and', 'page', 'ecran', 'écran']);
function ihmTokens(s) {
  return [...new Set(String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().split(/[^a-z0-9]+/).filter(t => t.length > 2 && !IHM_STOP.has(t)))];
}
/** Nombre de mots de la maquette retrouvés dans le titre et l'URL de la page. */
function ihmScore(hint, frameName) {
  const ft = ihmTokens(frameName);
  if (!ft.length) return 0;
  const hit = ft.filter(t => hint.some(h => h === t || (h.length > 3 && t.length > 3 && (h.startsWith(t) || t.startsWith(h)))));
  return hit.length + hit.length / ft.length;
}
const IHM_ST = { identique: '✅ identique', 'casse/ponctuation': '🟡 casse / ponctuation', proche: '🟠 proche', absent: '❌ absent', dynamique: '⚪ dynamique' };

function ihmOpen() {
  const el = add('plan card-in', `<h3>🎨 Test IHM — validation de design</h3>
    <div class="meta">Compare la page de l’onglet actif à sa maquette : <b>1.</b> à partir du fichier Figma (textes, libellés et, si coché, aspect visuel) ; <b>2.</b> à partir d’images ou de données de la maquette (couleurs, polices, tailles — jamais le contenu). Les écarts sont localisés sur la page.</div>
    <fieldset style="border:1px solid var(--bd);border-radius:8px;padding:6px 10px;margin:8px 0"><legend><b>📄 Page testée</b></legend><div id="ihmPage" class="meta">…</div></fieldset>
    <div class="ihm-pane maq" data-ihmsec="maq"><div class="ihm-band">1 · VALIDATION PAR LA MAQUETTE FIGMA</div>
      <div class="meta"><b>But :</b> vérifier que l’écran respecte sa maquette Figma (textes, libellés, éléments présents et, si coché, aspect visuel). <b>Source :</b> le fichier Figma ou la US Jira. Les écarts s’affichent dans le fil, sous cette page.</div>
      <label>Lien Figma de l’écran <span class="meta">(facultatif : l’écran est détecté parmi les frames du fichier)</span><input id="ihmLink" placeholder="https://www.figma.com/design/…" style="width:100%;box-sizing:border-box;margin:4px 0"></label>
      <label>Ou clé Jira <span class="meta">(les liens Figma de la US sont lus)</span><input id="ihmStory" placeholder="ex. QA-42" style="width:100%;box-sizing:border-box;margin:4px 0"></label>
      <label class="meta" style="display:flex;gap:6px;align-items:center;font-weight:400"><input type="checkbox" id="ihmVisual" checked style="width:auto"> Comparer aussi visuellement la capture de la page à la maquette (IA)</label>
      <div class="acts"><button class="primary" id="ihmGo">▶ Valider la maquette</button><button id="ihmFind" title="L’agent parcourt les liens du site, compare chaque page candidate à l’écran Figma et ouvre la plus ressemblante (lecture seule : aucun clic, aucune saisie)">🔎 Trouver la page de la maquette (agent)</button></div>
      <div id="ihmFindOut"></div>
    </div>
    <div class="ihm-pane cmp" data-ihmsec="cmp"><div class="ihm-band">2 · COMPARAISON DU DESIGN (IMAGES OU DONNÉES)</div>
      <div class="meta"><b>But :</b> comparer le style de la page (couleurs, polices, tailles, espacements — jamais le contenu) à des images ou des données de la maquette. <b>Source :</b> images, image Figma importée ou données collées. Résultat dans cette section.</div>
      <fieldset class="ihm-src"><legend><b>① Maquette de référence</b></legend>
        <div class="meta">Choisis une ou plusieurs sources (elles s’additionnent) :</div>
        <label><b>🧩 Lien Figma</b> <span class="meta">(l’écran est importé comme image)</span><input id="ihmFigImgLink" placeholder="https://www.figma.com/design/…?node-id=…" style="width:100%;box-sizing:border-box;margin:4px 0"></label>
        <div class="acts" style="margin:0"><button type="button" id="ihmFigImgAdd">🧩 Importer la page Figma</button></div>
        <div id="ihmDrop" style="border:1px dashed var(--bd);border-radius:8px;padding:8px;margin:6px 0;font-size:12px">
          <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><button type="button" id="ihmAddImg">🖼 Ajouter des images</button><span class="meta">ou glisse-les ici · 4 images max.</span></div>
          <input type="file" id="ihmFile" accept="image/*" multiple hidden>
          <div id="ihmThumbs" style="display:flex;gap:6px;flex-wrap:wrap;margin-top:6px"></div>
        </div>
        <label><b>📋 Coller la maquette</b> <span class="meta">(image : Ctrl+V ici · ou texte : couleurs, polices, tailles, export Figma / JSON)</span>
          <textarea id="ihmPaste" rows="5" placeholder="Colle ici le contenu copié depuis Figma (Ctrl+V) : image, valeurs CSS, textes, JSON…" style="width:100%;box-sizing:border-box;margin:4px 0"></textarea></label>
      </fieldset>
      <fieldset class="ihm-src"><legend><b>② Page du site à comparer</b></legend>
        <label class="meta" style="display:flex;gap:6px;align-items:center;margin:0"><input type="radio" name="ihmSrc" value="url" style="width:auto"> 🌐 Lien du site <span>(la page est lue dans une fenêtre à part : ton onglet n’est pas touché)</span></label>
        <input id="ihmSiteUrl" placeholder="https://…/produit/123" hidden style="width:100%;box-sizing:border-box;margin:4px 0">
        <label class="meta" style="display:flex;gap:6px;align-items:center;margin:4px 0 0"><input type="radio" name="ihmSrc" value="html" style="width:auto"> 📋 Coller la page <span>(code HTML ou texte copié)</span></label>
        <textarea id="ihmHtml" rows="5" placeholder="Colle ici le HTML de la page (clic droit → Afficher le code source → tout copier) ou son texte" hidden style="width:100%;box-sizing:border-box;margin:4px 0"></textarea>
        <label class="meta" style="display:flex;gap:6px;align-items:center;margin:4px 0 0"><input type="radio" name="ihmSrc" value="img" style="width:auto"> 🖼 Coller l’image de la page <span>(capture d’écran à comparer à la maquette)</span></label>
        <div id="ihmPageZone" tabindex="0" hidden style="border:1px dashed var(--bd);border-radius:8px;padding:8px;margin:4px 0;font-size:12px;outline-offset:2px">
          <div class="meta"><b>Clique ici puis Ctrl+V</b> pour coller la capture de la page · ou glisse-la · ou
            <button type="button" id="ihmPageFileBtn">choisir un fichier</button></div>
          <input type="file" id="ihmPageFile" accept="image/*" hidden>
          <div id="ihmPageThumb" style="margin-top:6px"></div>
        </div>
        <label class="meta" style="display:flex;gap:6px;align-items:center;margin:4px 0 0"><input type="radio" name="ihmSrc" value="tab" checked style="width:auto"> 📑 Onglet actif</label>
        <label class="meta" style="display:flex;gap:6px;align-items:center;margin:4px 0 0"><input type="radio" name="ihmSrc" value="lib" style="width:auto"> 📸 Page copiée (bibliothèque)</label>
        <select id="ihmLibSel" aria-label="Pages copiées" hidden></select>
        <div class="acts" style="margin:4px 0 0"><button type="button" id="ihmCopyPage" title="Enregistre la page affichée (textes, styles, capture) pour la comparer plus tard">📸 Copier la page affichée</button><button type="button" id="ihmLibDel" title="Supprimer la page copiée sélectionnée" hidden>🗑</button></div>
        <div class="meta" id="ihmSrcInfo">Source : onglet actif.</div>
      </fieldset>
      <fieldset class="ihm-src"><legend><b>③ 🎯 Focus sur un bloc de la page</b> <span class="meta">(facultatif)</span></legend>
        <div class="meta">Compare <b>un seul bloc</b> (carte produit, en-tête, bandeau…) à la maquette de ce bloc : donne le <b>lien Figma du bloc</b> (node-id du cadre ou du composant) <b>ou colle son image</b> en ①. Seuls les éléments du bloc sont lus et la capture est recadrée sur lui. Onglet actif uniquement.</div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin:4px 0"><input id="ihmFocusSel" placeholder="Sélecteur CSS du bloc (ex. .product-card, #header)" style="flex:1;min-width:160px" aria-label="Sélecteur CSS du bloc à comparer"><button type="button" id="ihmFocusPick" title="Clique ensuite sur le bloc dans la page testée (Échap pour annuler)">🎯 Choisir le bloc sur la page</button><button type="button" id="ihmFocusClear" title="Retire le focus : toute la page est comparée">✖</button></div>
        <div class="meta" id="ihmFocusInfo">Aucun focus : toute la page est comparée.</div>
      </fieldset>
      <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:4px 0"><label class="meta" style="display:flex;gap:6px;align-items:center;margin:0">Précision
        <select id="ihmPrec" style="font-size:12px;width:auto"><option value="souple">Souple</option><option value="standard">Standard</option><option value="eleve">Élevée</option><option value="strict">Stricte</option></select></label>
        <span class="meta">(défaut : Options → Figma)</span></div>
      <details style="margin:6px 0"><summary style="cursor:pointer">🔧 Détails à comparer <span id="ihmDetCount" class="meta"></span></summary>
        <div id="ihmDetBox" style="line-height:1.9;margin-top:4px"></div>
        <input id="ihmDetNotes" placeholder="Points d’attention (ex. prix au kg, icône caddie, « Ajouter au panier »)" style="width:100%;box-sizing:border-box;margin-top:4px">
        <span class="meta">Valeurs par défaut : Options → Figma.</span></details>
      <div class="acts"><button class="primary" id="ihmDetail">🔍 Comparer le design de la page</button></div>
      <div id="ihmDetailOut"></div>
    </div>`, true);
  getTab().then(t => { const pg = el.querySelector('#ihmPage'); if (pg) pg.innerHTML = t && /^https?:/.test(t.url || '') ? `<b>${esc(String(t.title || '').slice(0, 90))}</b><div style="word-break:break-all">${esc(t.url)}</div>` : '⚠ L’onglet actif n’est pas une page web : ouvre la page à valider.'; }).catch(() => {});
  const imgs = [];
  const thumbs = el.querySelector('#ihmThumbs');
  const drawThumbs = () => {
    thumbs.innerHTML = imgs.map((im, i) => `<div style="position:relative"><img src="data:${im.mime};base64,${im.data}" alt="${esc(im.name)}" title="${esc(im.name)}" style="height:56px;border:1px solid var(--bd);border-radius:4px;display:block"><button type="button" data-rm="${i}" title="Retirer" style="position:absolute;top:-6px;right:-6px;border-radius:50%;width:18px;height:18px;padding:0;line-height:16px">×</button></div>`).join('');
    thumbs.querySelectorAll('[data-rm]').forEach(b => { b.onclick = () => { imgs.splice(+b.dataset.rm, 1); drawThumbs(); }; });
  };
  const addFiles = async (files) => {
    for (const fl of files) {
      if (!/^image\//.test(fl.type)) continue;
      if (imgs.length >= 4) { add('sys', '🖼 4 images maximum.'); break; }
      try { imgs.push(await ihmReadImage(fl)); } catch (e) { add('err', 'Image ignorée : ' + e.message); }
    }
    drawThumbs();
  };
  el.querySelector('#ihmAddImg').onclick = () => el.querySelector('#ihmFile').click();
  el.querySelector('#ihmFile').onchange = (ev) => { addFiles([...ev.target.files]); ev.target.value = ''; };
  const drop = el.querySelector('#ihmDrop');
  drop.ondragover = (ev) => { ev.preventDefault(); drop.style.background = 'rgba(37,99,235,.08)'; };
  drop.ondragleave = () => { drop.style.background = ''; };
  drop.ondrop = (ev) => { ev.preventDefault(); drop.style.background = ''; addFiles([...(ev.dataTransfer.files || [])]); };
  // 🖼 Image de la page du site (collée / glissée / fichier) : remplace la lecture de l'onglet
  let pageImg = null;
  const pzone = el.querySelector('#ihmPageZone');
  const setPageImg = async (f) => {
    if (!f || !/^image\//.test(f.type)) { add('sys', '🖼 Colle une image (capture d’écran).'); return; }
    try { pageImg = await ihmReadImage(f); el.querySelector('#ihmPageThumb').innerHTML = `<img src="data:${pageImg.mime};base64,${pageImg.data}" alt="Page à comparer" style="max-height:90px;max-width:100%;border:1px solid var(--bd);border-radius:4px"> <button type="button" id="ihmPageRm" title="Retirer">×</button>`; el.querySelector('#ihmPageRm').onclick = () => { pageImg = null; el.querySelector('#ihmPageThumb').innerHTML = ''; }; el.querySelector('input[name=ihmSrc][value=img]').checked = true; el.querySelector('input[name=ihmSrc][value=img]').dispatchEvent(new Event('change')); }
    catch (e) { add('err', 'Image ignorée : ' + e.message); }
  };
  el.querySelector('#ihmPageFileBtn').onclick = () => el.querySelector('#ihmPageFile').click();
  el.querySelector('#ihmPageFile').onchange = (ev) => { setPageImg(ev.target.files[0]); ev.target.value = ''; };
  pzone.ondragover = (ev) => { ev.preventDefault(); pzone.style.background = 'rgba(37,99,235,.08)'; };
  pzone.ondragleave = () => { pzone.style.background = ''; };
  pzone.ondrop = (ev) => { ev.preventDefault(); pzone.style.background = ''; setPageImg([...(ev.dataTransfer.files || [])][0]); };
  el.addEventListener('paste', (ev) => {
    const fl = [...(ev.clipboardData && ev.clipboardData.items || [])].filter(i => i.kind === 'file' && /^image\//.test(i.type)).map(i => i.getAsFile());
    if (!fl.length) return;
    ev.preventDefault();
    // Collée dans la zone « page » (ou source « image » cochée hors champ maquette) → image de la page ; sinon → image de la maquette
    const inPage = ev.target.closest && ev.target.closest('#ihmPageZone');
    if (inPage) setPageImg(fl[0]); else addFiles(fl);
  });
  getFigmaConfig().then(c => {
    el.querySelector('#ihmPrec').value = c.precision || 'standard';
    el.querySelector('#ihmDetBox').innerHTML = ihmDetailsHtml(c.details); el.querySelector('#ihmDetNotes').value = c.detailNotes || '';
    const cnt = () => { el.querySelector('#ihmDetCount').textContent = '(' + ihmDetailsRead(el).length + '/' + IHM_DETAILS.length + ')'; };
    el.querySelector('#ihmDetBox').addEventListener('change', cnt); cnt();
  });
  // 🧩 Rendu de l'écran Figma ajouté aux images de la maquette (lecture seule, jeton Figma des Options)
  el.querySelector('#ihmFigImgAdd').onclick = async (ev) => {
    const b = ev.currentTarget, raw = el.querySelector('#ihmFigImgLink').value.trim() || el.querySelector('#ihmLink').value.trim();
    const link = raw ? parseFigmaLinks(raw)[0] : null;
    if (!link) { add('sys', '🧩 Colle le lien Figma de l’écran (avec node-id).'); return; }
    if (imgs.length >= 4) { add('sys', '🖼 4 images maximum.'); return; }
    b.disabled = true; const old = b.textContent; b.textContent = '⏳ Rendu Figma…';
    try {
      const frames = await figmaLoadLink(link);
      const fr = (link.nodeId && frames.find(f => f.nodeId === link.nodeId)) || frames[0];
      if (!fr) throw new Error('aucun écran dans ce lien');
      const im = _b64(await figmaFrameImage(fr.fileKey, fr.nodeId));
      if (!im) throw new Error('rendu illisible');
      imgs.push({ mime: im.mime, data: im.data, name: 'Figma — ' + fr.name, figma: fr.name, figmaUrl: fr.url || raw });
      drawThumbs(); add('sys', `🧩 Écran Figma « ${fr.name} » ajouté aux images de la maquette.`);
    } catch (e) { add('err', 'Image Figma impossible : ' + e.message); }
    finally { b.disabled = false; b.textContent = old; }
  };
  // 📸 Bibliothèque de pages copiées : la comparaison ne dépend plus de l'onglet affiché
  const libSel = el.querySelector('#ihmLibSel'), srcInfo = el.querySelector('#ihmSrcInfo');
  const srcVal = () => (el.querySelector('input[name=ihmSrc]:checked') || {}).value || 'tab';
  const drawLib = async (selectId) => {
    const lib = await ihmLibLoad();
    libSel.innerHTML = lib.length ? lib.map(x => `<option value="${esc(x.id)}">${esc(String(x.title || x.url).slice(0, 50))} — ${esc(new Date(x.at).toLocaleString((self.qaLoc ? self.qaLoc() : 'fr-FR')))}</option>`).join('') : '<option value="">(aucune page copiée)</option>';
    if (selectId) libSel.value = selectId;
    el.querySelector('#ihmLibDel').hidden = !lib.length;
    return lib;
  };
  const syncSrc = () => {
    const v = srcVal();
    libSel.hidden = v !== 'lib'; el.querySelector('#ihmHtml').hidden = v !== 'html'; el.querySelector('#ihmSiteUrl').hidden = v !== 'url'; pzone.hidden = v !== 'img';
    srcInfo.textContent = v === 'img' ? 'Source : l’image collée est comparée à la maquette (styles estimés depuis l’image, pas de lecture du code de la page).' : v === 'url' ? 'Source : le lien est ouvert dans une fenêtre séparée, lu, puis refermé.' : v === 'tab' ? 'Source : onglet actif.' : v === 'lib' ? 'Source : page copiée sélectionnée (l’onglet actif n’est pas lu).' : 'Source : HTML collé (styles en ligne uniquement ; pas de capture).';
  };
  el.querySelectorAll('input[name=ihmSrc]').forEach(r => r.addEventListener('change', syncSrc));
  drawLib();
  el.querySelector('#ihmCopyPage').onclick = async (ev) => {
    const b = ev.currentTarget; b.disabled = true;
    try {
      const it = await ihmCopyActivePage();
      await drawLib(it.id); el.querySelector('input[name=ihmSrc][value=lib]').checked = true; syncSrc();
      add('sys', `📸 Page copiée : « ${String(it.title || it.url).slice(0, 60)} » — ${it.count} éléments${it.shot ? ' + capture' : ''}. Elle reste comparable même après changement d’onglet.`);
    } catch (e) { add('err', 'Copie de la page impossible : ' + e.message); }
    finally { b.disabled = false; }
  };
  el.querySelector('#ihmLibDel').onclick = async () => {
    if (!libSel.value) return;
    await ihmLibSave((await ihmLibLoad()).filter(x => x.id !== libSel.value)); await drawLib();
  };
  const fsel = el.querySelector('#ihmFocusSel'), finfo = el.querySelector('#ihmFocusInfo');
  const fsync = () => { finfo.textContent = fsel.value.trim() ? '🎯 Focus : « ' + fsel.value.trim() + ' » — seul ce bloc est comparé (lien Figma ou image du bloc en ①).' : 'Aucun focus : toute la page est comparée.'; };
  fsel.addEventListener('input', fsync);
  el.querySelector('#ihmFocusClear').onclick = () => { fsel.value = ''; fsync(); };
  el.querySelector('#ihmFocusPick').onclick = async (ev) => {
    const b = ev.currentTarget; b.disabled = true;
    try {
      const tab = await getTab(); if (!tab || !/^https?:/.test(tab.url || '')) throw new Error('l’onglet actif n’est pas une page web');
      try { await chrome.tabs.update(tab.id, { active: true }); } catch (_) { /* meilleur effort */ }
      add('sys', '🎯 Clique sur le bloc à comparer dans la page testée (Échap pour annuler).');
      const [r] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: ihmPickBlock });
      const v = r && r.result; if (!v) { add('sys', '🎯 Choix du bloc annulé.'); return; }
      fsel.value = v.sel; fsync(); add('sys', `🎯 Bloc choisi : ${v.sel} (${v.w}×${v.h} px).`);
    } catch (e) { add('err', 'Choix du bloc impossible : ' + e.message); }
    finally { b.disabled = false; }
  };
  el.querySelector('#ihmDetail').onclick = async () => {
    const mode = srcVal();
    // 🧩 Lien Figma renseigné mais pas encore importé : l'écran / le bloc est importé automatiquement
    const fl = el.querySelector('#ihmFigImgLink').value.trim();
    if (fl && !imgs.some(i => i.figma) && imgs.length < 4 && parseFigmaLinks(fl)[0]) { const bt = el.querySelector('#ihmFigImgAdd'); await bt.onclick({ currentTarget: bt }); if (!imgs.some(i => i.figma)) return; }
    if (mode !== 'tab') {
      let copied;
      try { if (mode === 'img') { if (!pageImg) throw new Error('colle d’abord l’image de la page (clique dans la zone puis Ctrl+V).'); copied = { id: 'img', url: '(image collée)', title: 'Image de la page', snap: [], shot: `data:${pageImg.mime};base64,${pageImg.data}`, shotOnly: true, count: 0 }; } else if (mode === 'url') { const u = el.querySelector('#ihmSiteUrl').value.trim(); if (!u) throw new Error('colle le lien du site.'); const t = await getTab().catch(() => null); const url = /^https?:\/\//i.test(u) ? u : new URL(u, (t && t.url) || 'https://x.invalid').href; add('sys', '🌐 Lecture de la page : ' + url); copied = await ihmReadUrl(url); } }
      catch (e) { add('err', 'Page à comparer : ' + e.message); return; }
      try { if (!copied) copied = mode === 'lib' ? (await ihmLibLoad()).find(x => x.id === libSel.value) : ihmFromHtml(el.querySelector('#ihmHtml').value); if (!copied) throw new Error(mode === 'lib' ? 'aucune page copiée sélectionnée : clique d’abord sur 📸 Copier la page affichée.' : 'colle le HTML de la page.'); }
      catch (e) { add('err', 'Page à comparer : ' + e.message); return; }
      return ihmDetailCompare(el.querySelector('#ihmPaste').value.trim(), el.querySelector('#ihmLink').value.trim() || el.querySelector('#ihmFigImgLink').value.trim(), el.querySelector('#ihmDetailOut'), imgs, el.querySelector('#ihmPrec').value, { details: ihmDetailsRead(el.querySelector('#ihmDetBox')), notes: el.querySelector('#ihmDetNotes').value.trim(), copied });
    }
    ihmDetailCompare(el.querySelector('#ihmPaste').value.trim(), el.querySelector('#ihmLink').value.trim() || el.querySelector('#ihmFigImgLink').value.trim(), el.querySelector('#ihmDetailOut'), imgs, el.querySelector('#ihmPrec').value, { details: ihmDetailsRead(el.querySelector('#ihmDetBox')), notes: el.querySelector('#ihmDetNotes').value.trim() });
  };
  el.querySelector('#ihmFind').onclick = (ev) => ihmFindPage({ link: el.querySelector('#ihmLink').value.trim(), story: el.querySelector('#ihmStory').value.trim(), out: el.querySelector('#ihmFindOut'), btn: ev.currentTarget,
    onFound: (t) => { const pg = el.querySelector('#ihmPage'); if (pg) pg.innerHTML = `<b>${esc(String(t.title || '').slice(0, 90))}</b><div style="word-break:break-all">${esc(t.url)}</div>`; } });
  el.querySelector('#ihmGo').onclick = () => ihmRun({
    link: el.querySelector('#ihmLink').value.trim(),
    story: el.querySelector('#ihmStory').value.trim(),
    visual: el.querySelector('#ihmVisual').checked
  });
}

function ihmCsv(rows) {
  const q = (v) => '"' + String(v ?? '').replace(/"/g, '""') + '"';
  return ['Élément;Maquette;Page;Statut', ...rows.map(r => r.map(q).join(';'))].join('\n');
}

async function ihmRun(o) {
  const tab = await getTab();
  const wait = add('sys', `Test IHM en cours sur « ${tab.title} »…`);
  try {
    try { await ensureAgent(tab.id); } catch (_) { /* agent déjà présent ou page protégée */ }
    const pg = await pageTextsOf(tab.id);
    if (!pg) throw new Error('textes de la page illisibles (page en cours de chargement ?)');
    let link = o.link ? parseFigmaLinks(o.link)[0] : null;
    if (!link && o.story) {
      const s = await fetchStory(o.story);
      link = (s.figma || parseFigmaLinks(JSON.stringify(s)))[0];
    }
    if (!link) throw new Error('aucun lien Figma : colle le lien de l’écran ou une clé Jira qui contient un lien Figma.');
    const frames = await figmaLoadLink(link);
    if (!frames.length) throw new Error('aucun écran trouvé dans la maquette.');
    const hint = ihmTokens(tab.title + ' ' + new URL(tab.url).pathname);
    const ranked = frames.map(f => ({ f, s: ihmScore(hint, f.name) })).sort((a, b) => b.s - a.s);
    // Lien avec nœud précis : cet écran exact ; sinon détection par nom
    const frame = (link.nodeId && frames.find(f => f.nodeId === link.nodeId)) || ranked[0].f;
    const wording = compareWording(frame.texts, pg.texts);
    let visual = null, pageImg = null;
    if (o.visual) {
      pageImg = await captureTab(tab.windowId);
      const frameImg = await figmaFrameImage(frame.fileKey, frame.nodeId);
      visual = await figmaVisualCheck(frame, frameImg, pageImg, wording);
    }
    const verdict = figmaVerdict({ wording, visual });
    // Images à l'appui des bugs : capture de la page et rendu de l'écran Figma (même sans comparaison visuelle IA)
    const shot = pageImg || await captureTab(tab.windowId);
    let maq = null; try { maq = await figmaFrameImage(frame.fileKey, frame.nodeId); } catch (_) { maq = null; }
    wait.remove();
    // Constats (même format que la comparaison du design) : textes absents / différents, écarts visuels
    const GRAV = { absent: 'Majeure', proche: 'Mineure', 'casse/ponctuation': 'Mineure' };
    const constats = wording.items.filter(i => i.status !== 'dynamique' && i.status !== 'identique').map(i => ({
      gravite: GRAV[i.status] || 'Mineure', categorie: 'wording', element: i.figma, figma: i.figma, page: i.page || (i.status === 'absent' ? '— (absent de la page)' : ''),
      constat: i.status === 'absent' ? 'Texte de la maquette absent de la page' : i.status === 'proche' ? 'Texte différent de la maquette' : 'Casse ou ponctuation différente de la maquette' }));
    ((visual && visual.ecarts) || []).forEach(e => constats.push({ gravite: /critique/i.test(e.gravite || '') ? 'Critique' : /majeur/i.test(e.gravite || '') ? 'Majeure' : 'Mineure', categorie: 'visuel', element: e.zone || e.element || '', figma: e.maquette || '', page: e.page || e.observe || '', constat: e.description || e.constat || 'Écart visuel avec la maquette' }));
    const others = ranked.slice(1, 4).map(r => r.f.name).filter(Boolean);
    const okN = wording.items.filter(i => i.status === 'identique').length;
    const out = add('bot', `<b>🎨 Test IHM — ${esc(frame.name)}</b> · <a href="${esc(frame.url)}" target="_blank" rel="noopener">ouvrir la maquette</a>
      <div class="meta">Page comparée : ${esc(tab.url)}<br>Textes : ${wording.score} % · ${okN} identique(s) · ${esc(verdict.label)}${visual && visual.verdict ? ' · visuel : ' + esc(visual.verdict) : ''}${others.length ? '<br>Autres écrans candidats : ' + others.map(esc).join(', ') : ''}</div>
      <div data-ihmres></div>`, true);
    ihmRenderDetail({ constats, details: ['wording'].concat(visual ? ['visuel'] : []), prec: 'maquette Figma « ' + frame.name + ' »', reponse: '' }, out.querySelector('[data-ihmres]'), tab, shot, maq ? 1 : 0, { maq, page: shot, frame: frame.name, figmaUrl: frame.url });
  } catch (e) { wait.remove(); add('err', 'Test IHM impossible : ' + e.message); }
}

document.getElementById('ihmBtn').onclick = ihmOpen;


// ---------- Comparaison détaillée page ↔ maquette : visuels, CSS, HTML, constats localisés ----------
// (consignes de comparaison : voir ihmDetailRules() dans figma.js, selon les détails cochés)

/** Lit une image (fichier / presse-papiers), la réduit à 1600 px max et la renvoie en base64. */
async function ihmReadImage(file) {
  const url = await new Promise((ok, ko) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => ko(new Error('lecture impossible')); r.readAsDataURL(file); });
  const img = new Image();
  await new Promise((ok, ko) => { img.onload = ok; img.onerror = () => ko(new Error('image illisible')); img.src = url; });
  const k = Math.min(1, 1600 / Math.max(img.width, img.height));
  const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  let out = c.toDataURL('image/png');
  if (out.length > 3.5e6) out = c.toDataURL('image/jpeg', 0.9); // PNG conserve les couleurs ; JPEG seulement si trop lourd
  const p = _b64(out);
  return { name: file.name || 'capture', mime: p.mime, data: p.data };
}

const ihmHex = (s) => { const m = String(s || '').match(/#([0-9a-f]{6}|[0-9a-f]{3})\b/i); if (!m) return null; let h = m[1]; if (h.length === 3) h = h.split('').map(x => x + x).join(''); return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)); };
const ihmPx = (s) => { const m = String(s || '').match(/(-?\d+(?:[.,]\d+)?)\s*px/i); return m ? parseFloat(m[1].replace(',', '.')) : null; };
/** Contrôle local du degré de précision : écarts de couleur ou de taille sous le seuil retirés. */
function ihmWithinTolerance(c, prec) {
  if (c.categorie === 'montant') { const a = ihmAmounts(c.figma), b = ihmAmounts(c.page); if (a.length && a.length === b.length && a.every((x, i) => x === b[i]) && /^(souple|standard)/i.test(prec.label)) return true; }
  if (c.categorie === 'wording' && ihmNorm(c.figma) && ihmNorm(c.figma) === ihmNorm(c.page) && !/^Stricte/i.test(prec.label)) return true;
  if (c.categorie === 'couleur') {
    const a = ihmHex(c.figma), b = ihmHex(c.page);
    if (a && b) return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) <= prec.dist;
  } else if (/taille|espacement|police|forme/.test(c.categorie || '')) {
    const a = ihmPx(c.figma), b = ihmPx(c.page);
    if (a != null && b != null && !/[a-z]{3,}/i.test(String(c.figma).replace(/px/gi, '') + String(c.page).replace(/px/gi, '')) ) return Math.abs(a - b) <= prec.px;
  }
  return false;
}

/** Instantané exécuté dans l’onglet audité : éléments visibles, styles calculés, position. Doit rester autonome. */
function ihmSnapshot(opts) {
  opts = opts || {};
  const R = opts.root ? document.querySelector(opts.root) : document;
  if (!R) return [];
  const CSS_KEYS = ['font-family', 'font-size', 'font-weight', 'line-height', 'color', 'background-color', 'padding', 'margin', 'border-radius', 'display', 'width', 'height'];
  const sel = (e) => { if (e.id) return '#' + CSS.escape(e.id); let p = e.tagName.toLowerCase(); if (typeof e.className === 'string' && e.className.trim()) p += '.' + e.className.trim().split(/\s+/).slice(0, 2).map(c => CSS.escape(c)).join('.'); return p; };
  const picks = [...(R !== document ? [R] : []), ...R.querySelectorAll('h1,h2,h3,h4,p,a,button,input,textarea,select,img,label,nav,header,footer,section,li')]
    .filter(e => e.getClientRects().length && !e.closest('#meca-host,#smoke-host,#qa-sel-host'));
  const extra = [];
  const hex0 = (v) => { const m = String(v).match(/rgba?\(([^)]+)\)/); if (!m) return v; const p = m[1].split(/[ ,\/]+/).filter(Boolean).map(Number); if (p.length > 3 && p[3] === 0) return 'transparent'; return '#' + p.slice(0, 3).map(n => Math.round(n).toString(16).padStart(2, '0')).join(''); };
  if (opts.icons) {
    const cand = [...R.querySelectorAll('svg,i,img,[class*="icon" i],[class*="picto" i],[class*="ico-" i],button > span:empty,[role="img"]')]
      .filter(e => e.getClientRects().length && !e.closest('#meca-host,#smoke-host,#qa-sel-host'));
    const seen = new Set();
    cand.forEach(e => {
      const r = e.getBoundingClientRect(); if (r.width < 6 || r.height < 6 || r.width > 96 || r.height > 96) return;
      const cs = getComputedStyle(e); const use = e.querySelector && e.querySelector('use');
      const name = (e.getAttribute('aria-label') || e.getAttribute('title') || (e.querySelector && (e.querySelector('title') || {}).textContent) || e.alt || (use && (use.getAttribute('href') || use.getAttribute('xlink:href'))) || (typeof e.className === 'string' ? e.className : (e.className && e.className.baseVal) || '') || '').toString().trim().slice(0, 60);
      const key = name + '|' + Math.round(r.x / 4) + '|' + Math.round(r.y / 4); if (seen.has(key)) return; seen.add(key);
      const parent = e.closest('button,a,li,[role=button]');
      extra.push({ selector: sel(e), tag: 'icon', text: (parent && String(parent.innerText || '').trim().slice(0, 40)) || '', attrs: { name, src: e.tagName === 'IMG' ? (e.getAttribute('src') || '').split('/').pop().slice(0, 50) : undefined, kind: e.tagName.toLowerCase() },
        css: { color: hex0(cs.color), fill: hex0(cs.fill), width: Math.round(r.width) + 'px', height: Math.round(r.height) + 'px' }, box: [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)] });
    });
  }
  if (opts.prices) {
    const re = /(\d[\d\s]*[.,]\d{1,2}\s?€|€\s?\d+[.,]?\d*|\d+\s?€)/;
    const nodes = [...R.querySelectorAll('span,p,div,strong,b,del,s,ins,li,td')].filter(e => e.children.length <= 2 && e.getClientRects().length && !e.closest('#meca-host,#smoke-host,#qa-sel-host'));
    const seen = new Set();
    nodes.forEach(e => {
      const t = String(e.innerText || '').trim(); if (!t || t.length > 60 || !re.test(t)) return;
      const r = e.getBoundingClientRect(); const key = t + '|' + Math.round(r.x / 4) + '|' + Math.round(r.y / 4); if (seen.has(key)) return; seen.add(key);
      const cs = getComputedStyle(e);
      extra.push({ selector: sel(e), tag: 'prix', text: t, attrs: {}, css: { color: hex0(cs.color), 'font-size': cs.fontSize, 'font-weight': cs.fontWeight, 'text-decoration': cs.textDecorationLine }, box: [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)] });
    });
  }
  const base = picks.slice(0, 150).map(e => {
    const cs = getComputedStyle(e); const css = {}; CSS_KEYS.forEach(k => { css[k] = cs.getPropertyValue(k); });
    const hex = (v) => { const m = String(v).match(/rgba?\(([^)]+)\)/); if (!m) return v; const p = m[1].split(/[ ,\/]+/).filter(Boolean).map(Number); if (p.length > 3 && p[3] === 0) return 'transparent'; return '#' + p.slice(0, 3).map(n => Math.round(n).toString(16).padStart(2, '0')).join(''); };
    css['color'] = hex(css['color']); css['background-color'] = hex(css['background-color']); css['font-family'] = String(css['font-family']).split(',')[0].replace(/["']/g, '').trim();
    const r = e.getBoundingClientRect();
    return { selector: sel(e), tag: e.tagName.toLowerCase(), text: String(e.innerText || ((e.tagName === 'INPUT' || e.tagName === 'TEXTAREA') && (/^(password|hidden)$/i.test(e.type) || /^cc-|one-time-code|password/i.test(e.autocomplete || '') || /pass|pwd|mdp|secret|token|cvv|cvc|iban|card.?num|otp/i.test((e.name || '') + ' ' + (e.id || ''))) ? '' : e.value) || e.getAttribute('aria-label') || e.alt || '').trim().slice(0, 80),
      attrs: { alt: e.alt || undefined, placeholder: e.placeholder || undefined, href: e.getAttribute('href') || undefined }, css, box: [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)] };
  });
  return base.concat(extra.slice(0, 120));
}

/** Sélecteur de bloc : survol surligné, clic = choisit, Échap = annule (exécuté dans la page, rien n'est modifié durablement). */
function ihmPickBlock() {
  return new Promise((resolve) => {
    const box = document.createElement('div'); box.id = 'qa-focus-box'; box.style.cssText = 'position:fixed;z-index:2147483647;pointer-events:none;border:2px solid #e31e24;background:rgba(227,30,36,.12);transition:all .05s';
    const tip = document.createElement('div'); tip.style.cssText = 'position:fixed;z-index:2147483647;pointer-events:none;background:#111;color:#fff;font:12px sans-serif;padding:2px 6px;border-radius:4px;top:6px;left:6px'; tip.textContent = '🎯 Clique sur le bloc à comparer — Échap pour annuler';
    document.documentElement.append(box, tip);
    let cur = null;
    const path = (e) => { if (e.id && document.querySelectorAll('#' + CSS.escape(e.id)).length === 1) return '#' + CSS.escape(e.id); const parts = []; let n = e; while (n && n.nodeType === 1 && n !== document.body && parts.length < 5) { let p = n.tagName.toLowerCase(); if (n.id && document.querySelectorAll('#' + CSS.escape(n.id)).length === 1) { parts.unshift('#' + CSS.escape(n.id)); break; } const cls = typeof n.className === 'string' ? n.className.trim().split(/\s+/).filter(c => c && !/^(is-|has-|js-|active|open|hover|focus)/.test(c) && !/[0-9]{3,}/.test(c)).slice(0, 2) : []; if (cls.length) p += '.' + cls.map(c => CSS.escape(c)).join('.'); const sib = n.parentElement ? [...n.parentElement.children].filter(x => x.tagName === n.tagName) : []; if (sib.length > 1 && !cls.length) p += `:nth-of-type(${sib.indexOf(n) + 1})`; parts.unshift(p); try { if (document.querySelectorAll(parts.join(' > ')).length === 1) break; } catch (_) { /* suite */ } n = n.parentElement; } return parts.join(' > '); };
    const move = (ev) => { const t = document.elementFromPoint(ev.clientX, ev.clientY); if (!t || t === box || t === tip) return; cur = t; const r = t.getBoundingClientRect(); box.style.left = r.left + 'px'; box.style.top = r.top + 'px'; box.style.width = r.width + 'px'; box.style.height = r.height + 'px'; };
    const end = (v) => { document.removeEventListener('mousemove', move, true); document.removeEventListener('click', click, true); document.removeEventListener('keydown', key, true); box.remove(); tip.remove(); resolve(v); };
    const click = (ev) => { ev.preventDefault(); ev.stopPropagation(); if (!cur) return end(null); const r = cur.getBoundingClientRect(); end({ sel: path(cur), w: Math.round(r.width), h: Math.round(r.height) }); };
    const key = (ev) => { if (ev.key === 'Escape') end(null); };
    document.addEventListener('mousemove', move, true); document.addEventListener('click', click, true); document.addEventListener('keydown', key, true);
  });
}
/** Amène le bloc à l'écran et rend son rectangle (px CSS, repère de la fenêtre visible). */
function ihmFocusRect(sel, noScroll) {
  const e = document.querySelector(sel); if (!e) return null;
  if (!noScroll) e.scrollIntoView({ block: 'center', inline: 'nearest' });
  const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height, dpr: window.devicePixelRatio || 1, vw: window.innerWidth, vh: window.innerHeight };
}
/** Recadre une capture d'onglet sur le rectangle du bloc. */
async function ihmCropShot(dataUrl, r) {
  if (!dataUrl || !r) return dataUrl;
  const img = await new Promise((ok, ko) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ko(new Error('capture illisible')); i.src = dataUrl; });
  const k = img.width / (r.vw || img.width);
  const x = Math.max(0, Math.round(r.x * k)), y = Math.max(0, Math.round(r.y * k));
  const w = Math.min(img.width - x, Math.round(r.w * k)), h = Math.min(img.height - y, Math.round(r.h * k));
  if (w < 8 || h < 8) return dataUrl;
  const c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d').drawImage(img, x, y, w, h, 0, 0, w, h);
  return c.toDataURL('image/png');
}

// ---------- 📸 Pages copiées (bibliothèque locale) : la comparaison s'appuie sur des données enregistrées, pas sur l'onglet affiché ----------
const IHM_LIB_MAX = 6;
async function ihmLibLoad() { try { const { ihmLib } = await chrome.storage.local.get('ihmLib'); return Array.isArray(ihmLib) ? ihmLib : []; } catch (_) { return []; } }
async function ihmLibSave(lib) { await chrome.storage.local.set({ ihmLib: lib.slice(0, IHM_LIB_MAX) }); }
/** Réduit une capture (data URL) à 900 px de large en JPEG pour limiter le stockage. */
async function ihmShrink(dataUrl) {
  if (!dataUrl) return null;
  try {
    const bmp = await createImageBitmap(await (await fetch(dataUrl)).blob());
    const k = Math.min(1, 900 / bmp.width); const cv = new OffscreenCanvas(Math.round(bmp.width * k), Math.round(bmp.height * k));
    cv.getContext('2d').drawImage(bmp, 0, 0, cv.width, cv.height);
    const blob = await cv.convertToBlob({ type: 'image/jpeg', quality: 0.7 });
    return await new Promise((ok, ko) => { const fr = new FileReader(); fr.onload = () => ok(fr.result); fr.onerror = ko; fr.readAsDataURL(blob); });
  } catch (_) { return dataUrl; }
}
/** Copie la page de l'onglet actif (instantané DOM + styles + capture) dans la bibliothèque. */
async function ihmCopyActivePage() {
  const tab = await getTab();
  if (!/^https?:/.test((tab && tab.url) || '')) throw new Error('l’onglet actif n’est pas une page web (http/https)');
  const [inj] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: ihmSnapshot, args: [{ icons: true, prices: true }] });
  const snap = inj && inj.result;
  if (!Array.isArray(snap) || !snap.length) throw new Error('aucun élément lisible sur la page (page en cours de chargement ?)');
  const shot = await ihmShrink(await captureTab(tab.windowId));
  const it = { id: 'pg' + Date.now().toString(36), url: tab.url, title: tab.title || '', at: Date.now(), snap, shot, count: snap.length };
  try { await ihmLibSave([it, ...(await ihmLibLoad())]); }
  catch (e) { it.shot = null; await ihmLibSave([it, ...(await ihmLibLoad())]); } // quota : sans la capture
  return it;
}
/** Lit une URL dans une fenêtre séparée non focalisée (l'onglet de la testeuse n'est pas touché), puis la referme → page copiée (non stockée). */
async function ihmReadUrl(url) {
  const w = await chrome.windows.create({ url, focused: false, type: 'normal', width: 1280, height: 900 });
  const tabId = w.tabs && w.tabs[0] && w.tabs[0].id;
  try {
    const t0 = Date.now(); await sleep(500);
    while (Date.now() - t0 < 20000) { const t = await chrome.tabs.get(tabId); if (t.status === 'complete') break; await sleep(300); }
    await sleep(1200);
    const t = await chrome.tabs.get(tabId);
    if (!/^https?:/.test(t.url || '')) throw new Error('page non lisible (' + (t.url || 'vide') + ')');
    const [inj] = await chrome.scripting.executeScript({ target: { tabId }, func: ihmSnapshot, args: [{ icons: true, prices: true }] });
    const snap = inj && inj.result; if (!Array.isArray(snap) || !snap.length) throw new Error('aucun élément lisible sur la page');
    let shot = null; try { shot = await ihmShrink(await chrome.tabs.captureVisibleTab(w.id, { format: 'jpeg', quality: 70 })); } catch (_) { /* capture impossible */ }
    return { id: 'url', url: t.url, title: t.title || '', at: Date.now(), snap, shot, count: snap.length };
  } finally { try { await chrome.windows.remove(w.id); } catch (_) { /* déjà fermée */ } }
}
/** HTML collé → pseudo-instantané (textes, attributs, styles en ligne) ; scripts retirés, rien n'est exécuté. */
function ihmFromHtml(html) {
  let src = String(html || '').trim(); if (!src) return null;
  if (!/<[a-z][\s\S]*>/i.test(src)) src = src.split(/\n+/).map(l => '<p>' + l.replace(/&/g, '&amp;').replace(/</g, '&lt;') + '</p>').join(''); // texte brut collé
  const doc = new DOMParser().parseFromString(src, 'text/html');
  doc.querySelectorAll('script,style,noscript,template').forEach(n => n.remove());
  const picks = [...doc.querySelectorAll('h1,h2,h3,h4,p,a,button,input,textarea,select,img,label,nav,header,footer,section,li,span')].slice(0, 200);
  const snap = picks.map(e => { const css = {}; String(e.getAttribute('style') || '').split(';').forEach(d => { const [k, v] = d.split(':'); if (k && v) css[k.trim()] = v.trim(); });
    return { selector: e.id ? '#' + e.id : e.tagName.toLowerCase(), tag: e.tagName.toLowerCase(), text: String(e.textContent || e.value || e.getAttribute('aria-label') || e.getAttribute('alt') || '').replace(/\s+/g, ' ').trim().slice(0, 80), attrs: { alt: e.getAttribute('alt') || undefined, placeholder: e.getAttribute('placeholder') || undefined, href: e.getAttribute('href') || undefined }, css, box: [0, 0, 0, 0] }; });
  if (!snap.length) return null;
  return { id: 'html', url: '(HTML collé)', title: (doc.title || 'HTML collé'), snap, shot: null, count: snap.length };
}

/** Montants d'un texte, normalisés (« 1,99 € » et « 1.99€ » → 1.99). */
const ihmAmounts = (s) => [...String(s || '').matchAll(/(\d[\d\s]*[.,]\d{1,2}|\d+)\s?€|€\s?(\d+[.,]?\d*)/g)].map(m => parseFloat(String(m[1] || m[2]).replace(/\s/g, '').replace(',', '.'))).filter(n => !isNaN(n));
const ihmNorm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9€%]+/g, ' ').trim();

/** Contrôles déterministes à partir des données de maquette collées : montants et libellés absents de la page. */
function ihmLocalChecks(fig, snap, details) {
  const out = [];
  if (!fig) return out;
  if (details.includes('montant')) {
    const pageAmts = new Set(snap.flatMap(e => ihmAmounts(e.text)).map(n => n.toFixed(2)));
    const figAmts = [...new Set(ihmAmounts(fig).map(n => n.toFixed(2)))];
    figAmts.filter(a => !pageAmts.has(a)).slice(0, 12).forEach(a => out.push({ categorie: 'montant', gravite: 'Majeure', element: '', constat: 'Montant de la maquette introuvable sur la page (contrôle local)', figma: a.replace('.', ',') + ' €', page: pageAmts.size ? 'absent (montants de la page : ' + [...pageAmts].slice(0, 6).map(x => x.replace('.', ',')).join(', ') + ' €)' : 'aucun montant lisible sur la page', local: true }));
  }
  if (details.includes('wording')) {
    const pageTxt = ' ' + snap.map(e => ihmNorm(e.text) + ' ' + ihmNorm(e.attrs && e.attrs.placeholder) + ' ' + ihmNorm(e.attrs && e.attrs.alt)).join(' ') + ' ';
    const lines = [...new Set(String(fig).split(/\n|\|/).map(l => l.trim()).filter(l => l.length >= 3 && l.length <= 70 && /[a-zA-ZÀ-ÿ]{3,}/.test(l) && !/^[\d\s.,€%-]+$/.test(l) && !ihmAmounts(l).length && !/^(#|[a-z-]+:\s*[#\d])/.test(l)))];
    lines.filter(l => !pageTxt.includes(' ' + ihmNorm(l) + ' ')).slice(0, 12).forEach(l => out.push({ categorie: 'wording', gravite: 'Mineure', element: '', constat: 'Libellé de la maquette introuvable sur la page (contrôle local ; peut être une donnée dynamique)', figma: l, page: 'absent', local: true }));
  }
  return out;
}

async function ihmDetailCompare(fig, link, out, imgs = [], level, opt = {}) {
  out.innerHTML = '';
  if (!fig && !imgs.length) { out.innerHTML = '<div class="meta">Ajoute au moins une image de la maquette ou colle ses données pour lancer la comparaison.</div>'; return; }
  const wait = add('sys', '🔍 Lecture de la page et comparaison du design…');
  try {
    const cp = opt.copied || null;
    const tab = cp ? { id: null, windowId: null, url: cp.url || '', title: cp.title || '' } : await getTab();
    if (!cp && !/^https?:/.test(tab.url || '')) throw new Error('la comparaison ne lit que des pages web (http/https)');
    const cfg = await getFigmaConfig();
    const prec = figmaPrecisionOf(level || cfg.precision);
    const details = Array.isArray(opt.details) ? opt.details : cfg.details, notes = opt.notes != null ? opt.notes : cfg.detailNotes;
    if (!details.length) throw new Error('aucun détail à comparer : coche au moins un élément (🔧 Détails à comparer).');
    let snap, shot;
    const fq = ((document.querySelector('#ihmFocusSel') || {}).value || '').trim();
    const focus = !cp && fq ? fq : '';
    if (cp) { snap = cp.snap; shot = cp.shot || null; }
    else {
      let rect = null;
      if (focus) {
        try { const [fr] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: ihmFocusRect, args: [focus] }); rect = fr && fr.result; } catch (_) { /* sélecteur invalide */ }
        if (!rect) throw new Error(`bloc introuvable sur la page : « ${focus} ». Vérifie le sélecteur ou re-choisis le bloc avec 🎯.`);
        await new Promise(r => setTimeout(r, 250));
      }
      const [inj] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: ihmSnapshot, args: [{ icons: details.includes('icone') || details.includes('badge'), prices: details.includes('montant'), root: focus || undefined }] });
      snap = inj && inj.result;
      shot = await captureTab(tab.windowId);
      if (focus && shot) { try { shot = await ihmCropShot(shot, rect); } catch (_) { /* capture entière */ } }
    }
    const shotOnly = !!(cp && cp.shotOnly);
    if (!shotOnly && (!Array.isArray(snap) || !snap.length)) throw new Error('aucun élément lisible sur la page');
    snap = snap || [];
    const pg = _b64(shot);
    const parts = [{ type: 'text', text: [`## Page testée : ${tab.title || ''} (${tab.url})`, focus ? `## FOCUS SUR UN BLOC : la maquette fournie est celle du bloc « ${focus} » uniquement. Les éléments et la capture de la page ci-dessous sont limités à ce bloc : compare ce bloc à la maquette (présence, textes, ordre, styles, espacements) sans signaler ce qui est hors bloc.` : '', shotOnly ? '## Page testée fournie uniquement comme IMAGE collée : aucun DOM ni style calculé. Compare visuellement la capture à la maquette ; estime couleurs et tailles d’après l’image (écarts de style non mesurables = à signaler comme estimés).' : `## Instantané DOM et styles calculés (${snap.length} éléments)`, shotOnly ? '' : JSON.stringify(snap).slice(0, 55000),
      fig ? `## Données de la maquette${link ? ' (lien de référence : ' + link + ')' : ''}\n` + fig.slice(0, 20000) : '## Données de la maquette : aucune (voir les images)', `## Précision demandée : ${prec.label}`].join('\n\n') }];
    imgs.forEach((im, i) => { parts.push({ type: 'text', text: `IMAGE ${i + 1} = MAQUETTE (${im.name}) :` }, { type: 'image', mime: im.mime, data: im.data }); });
    if (pg) parts.push({ type: 'text', text: 'CAPTURE DE LA PAGE TESTÉE :' }, { type: 'image', mime: pg.mime, data: pg.data });
    const sys = (await getPrompt('figmaVisual')) + ihmDetailRules(details, notes) + '\n\n' + prec.text;
    const raw = await callLLM(sys, [{ role: 'user', content: parts }], { maxTokens: 4000 });
    wait.remove();
    let res; try { res = parseJSON(raw); } catch (_) { res = { reponse: String(raw || '').trim(), constats: [] }; }
    const all = Array.isArray(res.constats) ? res.constats : [];
    const kept = all.filter(c => (!c.categorie || details.includes(c.categorie) || !IHM_DETAILS.some(d => d.id === c.categorie)) && !ihmWithinTolerance(c, prec));
    // Contrôles locaux déterministes (montants, wording) à partir des données de maquette collées : l'IA ne peut plus les manquer
    const local = shotOnly ? [] : ihmLocalChecks(fig, snap, details).filter(l => !kept.some(k => k.categorie === l.categorie && String(k.figma) === String(l.figma)));
    res.constats = kept.concat(local);
    res.ignores = all.length - kept.length;
    res.locaux = local.length;
    res.details = details;
    // 🎯 Preuve cadrée : chaque écart localisable est encadré sur la capture de la page (numéro = ordre de localisation)
    if (!cp && !shotOnly && res.constats.length && typeof qaProofShot === 'function') {
      try {
        const specs = res.constats.slice(0, 8).map(c => ({ text: String(c.page || '').replace(/^—.*$/, '').trim().slice(0, 80) || String(c.element || '').slice(0, 60) })).filter(x => x.text.length >= 2);
        if (specs.length) {
          const pr = await qaProofShot({ id: tab.id, windowId: tab.windowId }, specs, `Écart(s) de design encadré(s) : ${String(res.constats[0].constat || '').replace(/\s+/g, ' ').slice(0, 90)}`);
          if (pr.framed && pr.shot) {
            shot = pr.shot;
            if (focus) { try { const [fr2] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: ihmFocusRect, args: [focus, true] }); shot = await ihmCropShot(shot, fr2 && fr2.result); } catch (_) { /* non recadrée */ } }
            res.cadre = true; res.reponse = (res.reponse ? res.reponse + ' ' : '') + '📍 Les éléments en écart sont encadrés en rouge sur la capture de la page.';
          }
        }
      } catch (_) { /* preuve non cadrée */ }
    }
    res.prec = prec.label; if (focus) res.reponse = (res.reponse ? res.reponse + ' ' : '') + `🎯 Comparaison limitée au bloc « ${focus} ».`;
    const fimg = imgs.find(i => i.figma) || imgs[0];
    ihmRenderDetail(res, out, tab, shot, imgs.length, { maq: fimg ? `data:${fimg.mime};base64,${fimg.data}` : null, page: shot, frame: fimg && fimg.figma ? fimg.figma : '', figmaUrl: fimg && fimg.figmaUrl ? fimg.figmaUrl : '' });
  } catch (e) { wait.remove(); out.innerHTML = '<div class="meta">⚠️ Comparaison impossible : ' + trkEsc(e.message) + '</div>'; }
}

/** Constat de design → anomalie (même format que les autres anomalies : QA-ALM ou copie pour Jira). */
function ihmAnomalyFrom(c, tab, shot, nImgs, proof = {}) {
  const where = c.element ? ` sur « ${c.element} »` : '';
  return {
    type: 'IHM / Design',
    titre: `[IHM] ${c.categorie || 'design'}${where} : ${String(c.constat || '').slice(0, 90)}`,
    gravite: c.gravite || 'Mineure',
    preconditions: '',
    repro: `1. Ouvrir ${tab.url}\n2. Comparer le rendu de la page à la maquette (${c.categorie || 'design'})`,
    attendu: `Conforme à la maquette : ${c.figma || '—'}`,
    obtenu: `${c.page || '—'}${c.constat ? '\nÉcart : ' + c.constat : ''}`,
    url: tab.url,
    preuves: [c.element ? `Élément : ${c.element}` : 'Élément non localisé', proof.frame ? `Maquette Figma : ${proof.frame}${proof.figmaUrl ? ' — ' + proof.figmaUrl : ''}` : `Maquette de référence : ${nImgs ? nImgs + ' image(s) fournie(s)' : 'données collées'}`, shot ? (proof.maq ? 'Capture jointe : maquette (gauche) et page testée (droite)' : 'Capture jointe : page testée') : 'Pas de capture (onglet non visible)'],
    screenshot: shot || null,
    etape: 0,
    env: { date: new Date().toLocaleString((self.qaLoc ? self.qaLoc() : 'fr-FR')), navigateur: 'Chrome', os: navigator.platform || '', resolution: '', compte: 'n/a', url: tab.url }
  };
}

function ihmRenderDetail(res, out, tab, shot, nImgs, proof = {}) {
  const col = { Critique: '#e31e24', Majeure: '#d97706', Mineure: '#2563eb', Info: '#6b6b6b' };
  const list = Array.isArray(res.constats) ? res.constats : [];
  const sw = (v) => { const h = ihmHex(v); return h ? `<span style="display:inline-block;width:11px;height:11px;border:1px solid #888;border-radius:2px;vertical-align:middle;background:rgb(${h.join(',')})"></span> ` : ''; };
  let html = res.reponse ? `<div class="meta">${trkEsc(res.reponse)}</div>` : '';
  html += `<div class="meta">Détails : ${(res.details || []).map(trkEsc).join(', ')}${res.locaux ? ' · ' + res.locaux + ' constat(s) par contrôle local' : ''}</div>`;
  html += `<div class="meta">Précision : <b>${trkEsc(res.prec || '')}</b>${res.ignores ? ` · ${res.ignores} écart(s) sous le seuil ignoré(s)` : ''}</div>`;
  const proofHtml = (proof.maq || proof.page || shot) ? `<details open style="margin:6px 0"><summary><b>🖼 Images à l’appui</b> <span class="meta">(jointes à chaque bug : maquette à gauche, page à droite)</span></summary><div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:4px">${proof.maq ? `<figure style="margin:0;flex:1 1 140px"><figcaption class="meta">Maquette${proof.frame ? ' — ' + trkEsc(proof.frame) : ''}</figcaption><img data-ihmimg="maq" src="${proof.maq}" alt="Maquette" style="max-width:100%;border:1px solid var(--bd);border-radius:6px;cursor:zoom-in"></figure>` : ''}${(proof.page || shot) ? `<figure style="margin:0;flex:1 1 140px"><figcaption class="meta">Page testée</figcaption><img data-ihmimg="page" src="${proof.page || shot}" alt="Page testée" style="max-width:100%;border:1px solid var(--bd);border-radius:6px;cursor:zoom-in"></figure>` : ''}</div></details>` : '';
  html += proofHtml;
  if (!list.length) { out.innerHTML = html + '<div class="meta">✅ Aucun écart de design vérifiable relevé entre la maquette et la page.</div>'; ihmBindImgs(out); return; }
  html += `<table class="ihm"><thead><tr><th></th><th>Gravité</th><th>Catégorie</th><th>Élément</th><th>Maquette</th><th>Page</th><th>Constat</th><th></th></tr></thead><tbody>` +
    list.map((c, i) => `<tr><td><input type="checkbox" data-ihmck="${i}" checked></td><td style="color:${col[c.gravite] || '#6b6b6b'};font-weight:600">${trkEsc(c.gravite || 'Info')}</td><td>${trkEsc(c.categorie || 'design')}</td><td>${trkEsc(c.element || '—')}</td><td>${sw(c.figma)}${trkEsc(c.figma || '')}</td><td>${sw(c.page)}${trkEsc(c.page || '')}</td><td>${trkEsc(c.constat || '')}</td><td>${c.element ? `<button data-ihmloc="${i}" title="Surligner sur la page">📍</button> ` : ''}<button data-ihmbug="${i}" title="Créer le bug dans QA-ALM">🐞</button></td></tr>`).join('') +
    `</tbody></table><div class="acts"><button class="primary" data-ihmall>🐞 Créer les bugs cochés dans QA-ALM</button><button data-ihmrecap title="Tableau d’exécution : localiser, rejouer, confirmer, valider et déclarer le bug de chaque écart">📋 Tableau d’exécution</button><button data-ihmcp>📋 Copier pour Jira</button><button data-ihmcsv>⬇ Tableau CSV</button><button data-ihmhtml>🌐 Rapport d’exécution (HTML)</button></div>`;
  out.innerHTML = html;
  ihmBindImgs(out);
  // Capture jointe aux bugs : maquette et page côte à côte (sinon la capture de la page)
  let bugShot = null;
  const shotForBug = async () => { if (bugShot === null) { bugShot = (proof.maq && (proof.page || shot)) ? (await ihmSideBySide(proof.maq, proof.page || shot).catch(() => null)) || shot || '' : (shot || ''); } return bugShot || null; };
  const checked = () => [...out.querySelectorAll('[data-ihmck]:checked')].map(x => list[+x.dataset.ihmck]);
  out.querySelectorAll('[data-ihmloc]').forEach(b => { b.onclick = async () => {
    const c = list[+b.dataset.ihmloc];
    if (tab.id == null) { add('sys', '📍 Page copiée : le surlignage n’est possible que sur l’onglet réel.'); return; }
    try { const [r] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: trackingHighlightInPage, args: [c.element] }); add('sys', r && r.result && r.result.ok ? '📍 Constat surligné sur la page' : '📍 ' + ((r && r.result && r.result.msg) || 'élément introuvable')); }
    catch (e) { add('err', 'Surlignage impossible : ' + e.message); }
  }; });
  const rcb = out.querySelector('[data-ihmrecap]'); if (rcb) rcb.onclick = () => {
    modRecapCard({ title: '📋 Tableau d’exécution — IHM', ctx: { module: 'IHM', title: 'IHM — maquette / page — ' + (tab.url || ''), url: tab.url || '' }, tab: tab.id != null ? tab : null,
      list: list.map(c => ({ source: '🎨 IHM › ' + (c.categorie || 'design'), gravite: c.gravite || 'Info', titre: (c.element || 'Élément') + ' — ' + String(c.constat || '').slice(0, 100), attendu: 'Conforme à la maquette' + (c.figma ? ' : ' + c.figma : ''), obtenu: String(c.constat || '') + (c.page ? ' (page : ' + c.page + ')' : ''), sel: c.selector || '', img: (proof && proof.page) || shot || '', details: [c.element ? 'Élément : ' + c.element : '', c.figma ? 'Maquette : ' + c.figma : '', c.page ? 'Page : ' + c.page : ''].filter(Boolean), _c: c })),
      replay: async (f, t2) => { if (t2.id == null) return { state: 'unknown', why: 'onglet réel requis' }; const [r] = await chrome.scripting.executeScript({ target: { tabId: t2.id }, func: trackingHighlightInPage, args: [f._c.element] }); return { state: 'unknown', why: r && r.result && r.result.ok ? 'élément retrouvé et surligné ; compare-le à la maquette (la comparaison complète se relance depuis le module)' : 'élément introuvable dans la page', via: 'repérage de l’élément' }; } });
  };
  const mark = (b, r) => { b.disabled = true; b.textContent = r.dup ? `✔ ${r.id} existe déjà` : `✔ ${r.id} créé`; if (typeof bugHtmlButton === 'function') bugHtmlButton(b, [r.id]); };
  // Tableau global de la page (tous les écarts relevés) joint à chaque bug HTML
  const globalTable = () => `<p class="meta">Précision : ${trkEsc(res.prec || '')} · ${list.length} écart(s) relevé(s)</p><table><tr><th>N°</th><th>Gravité</th><th>Catégorie</th><th>Élément</th><th>Maquette</th><th>Page</th><th>Constat</th></tr>` + list.map((c, i) => `<tr><td>${i + 1}</td><td style="color:${col[c.gravite] || '#6b6b6b'};font-weight:600">${trkEsc(c.gravite || 'Info')}</td><td>${trkEsc(c.categorie || 'design')}</td><td>${trkEsc(c.element || '—')}</td><td>${trkEsc(c.figma || '—')}</td><td>${trkEsc(c.page || '—')}</td><td>${trkEsc(c.constat || '')}</td></tr>`).join('') + '</table>';
  const anoOf = async (c) => { const an = ihmAnomalyFrom(c, tab, await shotForBug(), nImgs, proof); return typeof bugWithGlobal === 'function' ? bugWithGlobal(an, 'Tableau global des écarts IHM / design de la page', globalTable()) : an; };
  out.querySelectorAll('[data-ihmbug]').forEach(b => { b.onclick = async () => {
    b.disabled = true;
    try { mark(b, await createA11yDefect(await anoOf(list[+b.dataset.ihmbug]))); } catch (e) { b.disabled = false; add('err', 'Création du bug impossible : ' + e.message); }
  }; });
  out.querySelector('[data-ihmall]').onclick = async (ev) => {
    const btn = ev.target; btn.disabled = true; let n = 0, d = 0;
    try {
      const ids = [];
      for (const c of checked()) { const r = await createA11yDefect(await anoOf(c)); r.dup ? d++ : n++; ids.push(r.id); const i = list.indexOf(c); const one = out.querySelector(`[data-ihmbug="${i}"]`); if (one) mark(one, r); }
      btn.textContent = `✔ ${n} bug(s) créé(s) dans QA-ALM${d ? ` · ${d} déjà existant(s)` : ''}`;
      if (ids.length && typeof bugHtmlButton === 'function') bugHtmlButton(btn, ids, `⬇ ${ids.length} bug(s) en HTML + tableau global`);
    } catch (e) { btn.disabled = false; add('err', 'Création des bugs impossible : ' + e.message); }
  };
  out.querySelector('[data-ihmcp]').onclick = async (ev) => {
    try { await navigator.clipboard.writeText(checked().map(c => anomalyText(ihmAnomalyFrom(c, tab, shot, nImgs))).join('\n\n----------\n\n')); ev.target.textContent = '✔ Copié'; } catch (e) { add('err', 'Copie impossible : ' + e.message); }
  };
  out.querySelector('[data-ihmhtml]').onclick = () => download(ihmReportHtml(list, { url: tab.url }), 'ihm-rapport-execution.html', 'text/html');
  out.querySelector('[data-ihmcsv]').onclick = () => {
    const q = (v) => '"' + String(v ?? '').replace(/"/g, '""') + '"';
    download(['Gravité;Catégorie;Élément;Maquette;Page;Constat', ...list.map(c => [c.gravite, c.categorie, c.element, c.figma, c.page, c.constat].map(q).join(';'))].join('\n'), 'ihm-design.csv', 'text/csv');
  };
}


// ---------- Images à l'appui ----------
/** Ouvre une image en grand dans un nouvel onglet (clic sur la vignette). */
function ihmBindImgs(out) {
  out.querySelectorAll('[data-ihmimg]').forEach(im => { im.onclick = () => { const w = window.open(); if (w) { w.document.title = im.alt; w.document.body.style.margin = '0'; const i = w.document.createElement('img'); i.src = im.src; i.style.maxWidth = '100%'; w.document.body.appendChild(i); } }; });
}
/** Maquette et page côte à côte dans une seule image (JPEG), avec légendes : jointe aux bugs IHM. */
async function ihmSideBySide(maqUrl, pageUrl) {
  const bmp = async (u) => createImageBitmap(await (await fetch(u)).blob());
  const [a, b] = await Promise.all([bmp(maqUrl), bmp(pageUrl)]);
  const H = Math.min(1400, Math.max(a.height, b.height)), sa = Math.min(1, H / a.height, 900 / a.width), sb = Math.min(1, H / b.height, 900 / b.width);
  const wa = Math.round(a.width * sa), ha = Math.round(a.height * sa), wb = Math.round(b.width * sb), hb = Math.round(b.height * sb), top = 28, gap = 12;
  const cv = new OffscreenCanvas(wa + wb + gap, Math.max(ha, hb) + top); const cx = cv.getContext('2d');
  cx.fillStyle = '#fff'; cx.fillRect(0, 0, cv.width, cv.height);
  cx.fillStyle = '#7c3aed'; cx.font = 'bold 16px system-ui, sans-serif'; cx.fillText('Maquette', 6, 20); cx.fillStyle = '#b91c1c'; cx.fillText('Page testée', wa + gap + 6, 20);
  cx.drawImage(a, 0, top, wa, ha); cx.drawImage(b, wa + gap, top, wb, hb);
  cx.fillStyle = '#ddd'; cx.fillRect(wa + gap / 2 - 1, top, 2, cv.height - top);
  const blob = await cv.convertToBlob({ type: 'image/jpeg', quality: 0.75 });
  return new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.onerror = rej; fr.readAsDataURL(blob); });
}

// ---------- 🔎 Agent : trouver la page du site qui correspond à l'écran Figma ----------
// Lecture seule : l'agent lit les liens de la page ouverte (même site), l'IA choisit les candidates d'après le nom et les textes
// de l'écran, puis chaque candidate est ouverte et comparée (textes) ; la plus ressemblante reste ouverte dans l'onglet.
async function ihmFindPage(o) {
  const out = o.out; const st = (h) => { if (out) out.innerHTML = h; };
  if (o.btn) o.btn.disabled = true;
  try {
    if (typeof run !== 'undefined' && run) throw new Error('une exécution est en cours');
    const tab = await getTab();
    if (!/^https?:/.test(tab.url || '')) throw new Error('ouvre d’abord une page du site (accueil par exemple) dans l’onglet actif');
    let link = o.link ? parseFigmaLinks(o.link)[0] : null;
    if (!link && o.story) { const s = await fetchStory(o.story); link = (s.figma || parseFigmaLinks(JSON.stringify(s)))[0]; }
    if (!link) throw new Error('colle le lien Figma de l’écran (ou une clé Jira qui en contient un)');
    st('<div class="meta"><b>🔎 Agent</b> : lecture de la maquette…</div>');
    const frames = await figmaLoadLink(link);
    const frame = (link.nodeId && frames.find(f => f.nodeId === link.nodeId)) || frames[0];
    if (!frame) throw new Error('aucun écran dans la maquette');
    const origin = new URL(tab.url).origin, start = tab.url;
    const [inj] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: () => [...document.querySelectorAll('a[href]')].map(a => ({ t: (a.innerText || a.getAttribute('aria-label') || a.title || '').replace(/\s+/g, ' ').trim().slice(0, 80), h: a.href.split('#')[0] })) });
    const seen = new Set(); const links = ((inj && inj.result) || []).filter(l => { try { const u = new URL(l.h); if (u.origin !== origin || seen.has(l.h) || /logout|deconnexion|panier\/vider|paiement|payment|checkout\/confirm/i.test(l.h)) return false; seen.add(l.h); return true; } catch (_) { return false; } }).slice(0, 160);
    st(`<div class="meta"><b>🔎 Agent</b> : ${links.length} lien(s) du site lus, l’IA choisit les pages candidates pour « ${esc(frame.name)} »…</div>`);
    let cands = [];
    try {
      const raw = await callLLM('Tu aides une recette e-commerce. On cherche la page du site qui correspond à un écran de maquette Figma. Réponds en JSON {"candidats":[{"url":"…","raison":"…"}]} avec au plus 5 URL prises UNIQUEMENT dans la liste fournie, de la plus probable à la moins probable.',
        [{ role: 'user', content: `Écran Figma : ${frame.name}\nTextes de l’écran : ${(frame.texts || []).slice(0, 40).join(' | ')}\nPage actuelle : ${tab.url}\n\nLIENS DU SITE :\n${links.map(l => l.t + ' → ' + l.h).join('\n')}` }], { maxTokens: 800 });
      cands = ((parseJSON(raw) || {}).candidats || []).map(c => String(c.url || '').split('#')[0]).filter(u => seen.has(u));
    } catch (_) { cands = []; }
    // Repli sans IA : liens dont le libellé ressemble au nom de l'écran
    if (!cands.length) cands = links.map(l => ({ h: l.h, s: ihmScore(ihmTokens(l.t + ' ' + l.h), frame.name) })).filter(x => x.s > 0).sort((a, b) => b.s - a.s).map(x => x.h);
    cands = [start, ...cands.filter(u => u !== start)].slice(0, 6);
    const rows = [];
    for (let k = 0; k < cands.length; k++) {
      const opId = typeof opStart === 'function' ? opStart('🔎 Agent : comparaison de la page ' + (k + 1) + '/' + cands.length) : null;
      st(`<div class="meta"><b>🔎 Agent</b> : page ${k + 1}/${cands.length} — ${esc(cands[k])}</div>` + ihmFindTable(rows));
      try {
        if (k > 0 || tab.url.split('#')[0] !== cands[k]) await ihmGoto(tab.id, cands[k]);
        try { await ensureAgent(tab.id); } catch (_) { /* page protégée */ }
        const pg = await pageTextsOf(tab.id);
        const w = compareWording(frame.texts, pg ? pg.texts : []);
        const t = await chrome.tabs.get(tab.id);
        rows.push({ url: cands[k], title: t.title || '', score: w.score });
      } catch (e) { rows.push({ url: cands[k], title: '', score: -1, err: e.message }); }
      if (opId != null && typeof opEnd === 'function') opEnd(opId);
      if (rows[rows.length - 1].score >= 85) break;
    }
    const best = rows.filter(r => r.score >= 0).sort((a, b) => b.score - a.score)[0];
    if (best) { const cur = await chrome.tabs.get(tab.id); if (cur.url.split('#')[0] !== best.url) await ihmGoto(tab.id, best.url); if (o.onFound) o.onFound(await chrome.tabs.get(tab.id)); }
    st(`<div class="meta"><b>🔎 Agent</b> : ${best ? `page retenue pour « ${esc(frame.name)} » : <b>${esc(best.title || best.url)}</b> (${best.score} % des textes de la maquette retrouvés) — elle est ouverte dans l’onglet. Lance « ▶ Valider la maquette ».` : 'aucune page lisible parmi les candidates.'}</div>` + ihmFindTable(rows, best));
    return best || null;
  } catch (e) { st(`<div class="meta">⚠️ Recherche de la page impossible : ${esc(e.message)}</div>`); return null; }
  finally { if (o.btn) o.btn.disabled = false; }
}
function ihmFindTable(rows, best) {
  if (!rows.length) return '';
  return `<table class="ihm"><thead><tr><th>Page candidate</th><th>Textes retrouvés</th></tr></thead><tbody>${rows.map(r => `<tr${best && r === best ? ' style="background:rgba(22,163,74,.12);font-weight:600"' : ''}><td>${best && r === best ? '✅ ' : ''}${esc(r.title || '')}<div class="meta" style="word-break:break-all">${esc(r.url)}</div></td><td>${r.score < 0 ? '⚠ ' + esc(r.err || 'illisible') : r.score + ' %'}</td></tr>`).join('')}</tbody></table>`;
}
/** Ouvre une adresse dans l'onglet et attend la fin du chargement (15 s max). */
async function ihmGoto(tabId, url) {
  await chrome.tabs.update(tabId, { url });
  const t0 = Date.now();
  await sleep(300);
  while (Date.now() - t0 < 15000) { const t = await chrome.tabs.get(tabId); if (t.status === 'complete' && String(t.url || '').split('#')[0] === url.split('#')[0]) break; await sleep(250); }
  await sleep(500);
}
