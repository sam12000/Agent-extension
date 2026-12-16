// Figma — 🔒 LECTURE SEULE : API REST Figma en GET uniquement, sur une liste blanche de routes.
// Jeton personnel Figma (Settings → Security → Personal access tokens) avec le seul scope « File content : Read ».
// Usage : lire les maquettes liées aux US (liens figma.com dans la description / les commentaires),
// en extraire les écrans et leurs textes (wording), les comparer à la page réelle pendant l'exécution.
// Rien n'est stocké hors du navigateur ; les rendus d'écrans sont gardés en mémoire le temps de la session.

const FIGMA_API = 'https://api.figma.com';
const FIGMA_READ_PATHS = [
  /^\/v1\/me$/,
  /^\/v1\/files\/[A-Za-z0-9]+$/,          // structure du fichier (profondeur limitée à 2)
  /^\/v1\/files\/[A-Za-z0-9]+\/nodes$/,   // écrans ciblés par node-id
  /^\/v1\/images\/[A-Za-z0-9]+$/,         // rendu PNG d'un écran
  /^\/v1\/teams\/\d+\/projects$/,         // projets d'une équipe (parcours, lecture)
  /^\/v1\/projects\/\d+\/files$/          // fichiers d'un projet (parcours, lecture)
];
const FIGMA_FRAME_TYPES = ['FRAME', 'COMPONENT', 'COMPONENT_SET', 'INSTANCE', 'GROUP'];
const FIGMA_MAX_FRAMES_PER_LINK = 8;

/** Détails pris en compte par la comparaison IHM (Options → Figma, ajustables à chaque comparaison dans le module IHM). */
const IHM_DETAILS = [
  { id: 'couleur', label: '🎨 Couleurs', hint: 'texte, fonds, bordures, boutons', rule: 'COULEURS : texte, fonds, bordures, boutons, liens, états ; valeurs en hexadécimal.' },
  { id: 'police', label: '🔤 Polices', hint: 'famille, graisse, casse, interlignage', rule: 'POLICES : famille, graisse, style, casse (majuscules), interlignage, alignement du texte.' },
  { id: 'taille', label: '📏 Tailles', hint: 'texte, boutons, icônes, images (px)', rule: 'TAILLES : taille du texte, hauteur/largeur des boutons, champs, icônes et images, en px.' },
  { id: 'espacement', label: '↔ Espacements', hint: 'marges, paddings, écarts', rule: 'ESPACEMENTS : marges, paddings, écarts entre éléments et entre blocs, en px.' },
  { id: 'forme', label: '▢ Formes', hint: 'rayons, bordures, ombres', rule: 'FORMES : rayons d’angle, épaisseur et style des bordures, ombres, séparateurs.' },
  { id: 'disposition', label: '🧱 Disposition', hint: 'alignements, ordre, grille', rule: 'DISPOSITION : alignements, ordre des blocs, grille, position des éléments, éléments manquants ou en trop.' },
  { id: 'icone', label: '🔣 Icônes et pictos', hint: 'présence, forme, taille, couleur, position', rule: 'ICÔNES ET PICTOGRAMMES (catégorie « icone ») : pour chaque icône de la maquette, vérifie sa présence sur la page, son type/forme (ex. caddie, cœur, loupe, flèche, croix, étoile), sa taille, sa couleur, sa position et son état (plein/contour). Les icônes de la page sont listées dans l’instantané (tag « icon » : nom, source, classe, aria-label, couleur, taille) et visibles sur la capture. Signale une icône absente, différente, mal placée ou de taille/couleur différente.' },
  { id: 'wording', label: '✍ Wording', hint: 'libellés, titres, boutons, messages', rule: 'WORDING (catégorie « wording ») : compare les textes (titres, libellés de boutons, liens, placeholders, messages d’erreur, mentions) mot pour mot : orthographe, ponctuation, casse, texte manquant ou en trop. Ignore les données dynamiques (noms de produits réels, dates, quantités saisies).' },
  { id: 'montant', label: '💶 Montants et prix', hint: 'valeur, devise, format, prix barré, unité', rule: 'MONTANTS ET PRIX (catégorie « montant ») : compare chaque montant : valeur, devise (€), format (1,99 € / 1.99€), nombre de décimales, prix barré et remise, prix au kg/au litre/à l’unité, libellés « dès », « à partir de », total, frais de livraison, cagnotte. Une valeur différente = Majeure. Le style du prix (taille, couleur, graisse, barré) est contrôlé aussi. Les prix de la page sont listés dans l’instantané (tag « prix »).' },
  { id: 'image', label: '🖼 Images', hint: 'présence, ratio, cadrage, bannières', rule: 'IMAGES (catégorie « image ») : présence des visuels (produits, bannières, logos), ratio, cadrage, taille et emplacement, texte alternatif manquant. Le contenu précis d’une photo n’est pas comparé.' },
  { id: 'badge', label: '🏷 Badges et pastilles', hint: 'promo, Nutri-Score, labels, compteurs', rule: 'BADGES ET PASTILLES (catégorie « badge ») : promotions, Nutri-Score, labels, compteur du panier, pastilles de notification, étiquettes : présence, texte, couleur, forme et position.' },
  { id: 'structure', label: '🔢 Structure', hint: 'nombre d’éléments, ordre des blocs', rule: 'STRUCTURE (catégorie « structure ») : nombre d’éléments d’une liste ou d’un carrousel, ordre des sections, éléments répétés.' }
];
const IHM_DETAIL_DEFAULT = IHM_DETAILS.filter(d => d.id !== 'structure').map(d => d.id);

/** Cases à cocher des détails comparés (Options et module IHM). */
function ihmDetailsHtml(selected) {
  return IHM_DETAILS.map(d => `<label title="${d.hint}" style="display:inline-flex;gap:4px;align-items:center;font-weight:400;margin:2px 10px 2px 0"><input type="checkbox" data-ihmdet="${d.id}" style="width:auto" ${selected.includes(d.id) ? 'checked' : ''}> ${d.label}</label>`).join('');
}
function ihmDetailsRead(root) { return [...root.querySelectorAll('[data-ihmdet]')].filter(c => c.checked).map(c => c.dataset.ihmdet); }

/** Consignes de comparaison selon les détails retenus et les points d'attention libres. */
function ihmDetailRules(ids, notes) {
  const on = IHM_DETAILS.filter(d => ids.includes(d.id));
  const off = IHM_DETAILS.filter(d => !ids.includes(d.id)).map(d => d.id);
  return `

POUR CETTE DEMANDE (comparaison page ↔ maquette) : tu compares UNIQUEMENT les détails demandés ci-dessous, rien d’autre.
DÉTAILS À COMPARER :
${on.map(d => '- ' + d.rule).join('\n') || '- (aucun détail sélectionné : réponds avec constats vides)'}
${off.length ? 'IGNORER : ' + off.join(', ') + ' (ne produis aucun constat dans ces catégories).' : ''}
${notes ? 'POINTS D’ATTENTION DE LA TESTEUSE (à vérifier en priorité) : ' + String(notes).slice(0, 800) : ''}
Maquette = captures/images fournies et/ou données collées ; page = capture et instantané (couleurs en hexadécimal, tailles en px, icônes, prix). Donne les valeurs exactes dans « figma » et « page » quand tu peux les lire ; sur une image, estime et écris « ≈ ». Ne rapproche que des éléments qui se correspondent clairement ; un même élément avec plusieurs écarts donne un constat par catégorie. Ne confonds pas contenu dynamique (produits, dates) et écart réel. Si une information manque, dis-le.
Réponds UNIQUEMENT avec {"reponse":"synthèse en 1-2 phrases","constats":[{"categorie":"${on.map(d => d.id).join('|') || 'design'}","gravite":"Critique|Majeure|Mineure|Info","element":"selector EXACT tel qu’il figure dans l’instantané, ou vide","constat":"écart constaté","figma":"valeur attendue (maquette)","page":"valeur observée sur la page"}]}. Ne garde que les écarts vérifiables ; n’invente aucune valeur.`;
}
async function getFigmaConfig() {
  const { figma = {} } = await chrome.storage.local.get('figma');
  const c = { email: '', token: '', teamId: '', visual: true, coherence: true, precision: 'standard', detailNotes: '', ...figma };
  c.details = Array.isArray(c.details) ? c.details.filter(d => IHM_DETAILS.some(x => x.id === d)) : IHM_DETAIL_DEFAULT.slice();
  return c;
}

/** Degrés de précision de la comparaison de design : seuils appliqués aussi localement (distance de couleur RGB 0-441, écart en px). */
const FIGMA_PRECISION = {
  souple: { label: 'Souple — écarts visibles au premier coup d’œil', dist: 45, px: 4, text: 'PRÉCISION SOUPLE : ne signale que les écarts visibles au premier coup d’œil (couleur nettement autre, autre famille de police, taille très différente). Ignore les nuances proches, les écarts jusqu’à 4 px, la graisse proche, l’interlignage, les rayons et les ombres.' },
  standard: { label: 'Standard — teinte, police, taille ±2 px', dist: 25, px: 2, text: 'PRÉCISION STANDARD : signale les couleurs de teinte ou de luminosité nettement différentes, la famille de police, la taille (écart > 2 px), la graisse et les alignements. Ignore les nuances très proches et les écarts de 2 px ou moins.' },
  eleve: { label: 'Élevée — nuances proches, ±1 px', dist: 10, px: 1, text: 'PRÉCISION ÉLEVÉE : signale aussi les nuances proches, les tailles à plus de 1 px d’écart, l’interlignage, les espacements, les rayons de bordure et les ombres.' },
  strict: { label: 'Stricte — pixel perfect', dist: 3, px: 0.5, text: 'PRÉCISION STRICTE (pixel perfect) : signale toute différence de valeur : couleur hexadécimale différente, 1 px d’écart, graisse, interlignage, espacements, rayons, ombres.' }
};
const figmaPrecisionOf = (level) => FIGMA_PRECISION[level] || FIGMA_PRECISION.standard;
async function figmaPrecisionRules() { const c = await getFigmaConfig(); return '\n\n' + figmaPrecisionOf(c.precision).text; }

async function figmaGet(path, params = {}) {
  if (!FIGMA_READ_PATHS.some(re => re.test(path))) throw new Error('Appel Figma refusé (hors liste blanche lecture) : ' + path);
  const cfg = await getFigmaConfig();
  if (!cfg.token) throw new Error('Jeton Figma manquant (Options → Figma)');
  const url = new URL(FIGMA_API + path);
  Object.entries(params).forEach(([k, v]) => { if (v != null) url.searchParams.set(k, v); });
  let res;
  try { res = await fetch(url.toString(), { method: 'GET', headers: { 'X-Figma-Token': cfg.token }, cache: 'no-store' }); }
  catch (e) { throw new Error('Figma injoignable : ' + e.message); }
  if (res.status === 403) throw new Error('Figma refuse l’accès : jeton invalide, expiré, ou fichier non partagé avec ton compte.');
  if (res.status === 404) throw new Error('Maquette Figma introuvable (lien invalide ou fichier supprimé).');
  if (res.status === 429) throw new Error('Figma limite les appels (trop de requêtes) : réessaie dans une minute.');
  const txt = await res.text();
  if (!res.ok) throw new Error('Figma ' + res.status + ' : ' + txt.slice(0, 200));
  return JSON.parse(txt);
}

/** Connexion nominative : l'identifiant (e-mail du compte Figma) doit correspondre au compte du jeton personnel. */
async function figmaTestConnection() {
  const cfg = await getFigmaConfig();
  const me = await figmaGet('/v1/me');
  const expected = String(cfg.email || '').trim().toLowerCase();
  const actual = String(me.email || '').trim().toLowerCase();
  if (!expected) throw new Error('Identifiant Figma manquant (e-mail de ton compte Figma).');
  if (actual && actual !== expected) throw new Error(`Ce jeton appartient au compte ${actual}, pas à ${expected}. Utilise ton propre jeton.`);
  return `${me.handle || ''} (${actual || expected})`;
}

/** Parcours en lecture seule, comme Jira : projets de l'équipe puis fichiers de chaque projet. */
async function figmaListTeamFiles() {
  const cfg = await getFigmaConfig();
  const team = String(cfg.teamId || '').trim().replace(/\D/g, '');
  if (!team) throw new Error('Identifiant d’équipe Figma manquant (Options → Figma) — il est dans l’URL : figma.com/files/team/<ID>/…');
  const { projects = [] } = await figmaGet(`/v1/teams/${team}/projects`);
  const out = [];
  for (const p of projects) {
    const { files = [] } = await figmaGet(`/v1/projects/${p.id}/files`);
    out.push({ id: p.id, name: p.name, files: files.map(f => ({ key: f.key, name: f.name, lastModified: f.last_modified || '', url: 'https://www.figma.com/design/' + f.key })) });
  }
  return out;
}

/** Liens figma.com d'un texte → [{ url, fileKey, nodeId|null, name, kind }]. */
function parseFigmaLinks(text) {
  const out = [];
  const re = /https?:\/\/(?:www\.)?figma\.com\/(file|design|proto|board|deck)\/([A-Za-z0-9]{10,})(?:\/([^\s?#)\]"'<>|]*))?(\?[^\s#)\]"'<>|]*)?/g;
  for (const m of String(text || '').matchAll(re)) {
    let nodeId = null;
    try { const p = new URLSearchParams(m[4] || ''); nodeId = p.get('node-id') || p.get('starting-point-node-id'); } catch (_) { /* paramètres illisibles */ }
    if (nodeId) nodeId = decodeURIComponent(nodeId).replace(/^(\d+)-(\d+)$/, '$1:$2');
    let name = '';
    try { name = decodeURIComponent(m[3] || '').replace(/-/g, ' ').replace(/\s+/g, ' ').trim(); } catch (_) { name = m[3] || ''; }
    const key = m[2] + '|' + (nodeId || '');
    if (!out.some(o => o.fileKey + '|' + (o.nodeId || '') === key)) out.push({ url: m[0], fileKey: m[2], nodeId, name, kind: m[1] });
  }
  return out;
}

/** Textes (wording) d'un nœud Figma : tous les calques TEXT visibles, dans l'ordre de lecture. */
function figmaTexts(node, acc = []) {
  if (!node || node.visible === false) return acc;
  if (node.type === 'TEXT' && node.characters) {
    node.characters.split(/\n+/).map(t => t.replace(/\s+/g, ' ').trim()).filter(Boolean).forEach(t => { if (!acc.includes(t)) acc.push(t); });
  }
  (node.children || []).forEach(c => figmaTexts(c, acc));
  return acc;
}

/** Écrans d'un nœud : le nœud lui-même s'il s'agit d'un écran, sinon ses écrans enfants (section, page). */
function figmaFramesOf(node) {
  if (!node) return [];
  if (FIGMA_FRAME_TYPES.includes(node.type)) return [node];
  return (node.children || []).filter(c => c.visible !== false && FIGMA_FRAME_TYPES.includes(c.type)).slice(0, FIGMA_MAX_FRAMES_PER_LINK);
}

const _figmaCache = new Map();
/** Résout un lien en écrans { fileKey, nodeId, name, url, texts, size }. */
async function figmaLoadLink(link) {
  const ck = 'link|' + link.fileKey + '|' + (link.nodeId || '');
  if (_figmaCache.has(ck)) return _figmaCache.get(ck);
  let nodes = [];
  let fileName = '';
  if (link.nodeId) {
    const r = await figmaGet(`/v1/files/${link.fileKey}/nodes`, { ids: link.nodeId });
    fileName = r.name || '';
    const doc = r.nodes && r.nodes[link.nodeId] && r.nodes[link.nodeId].document;
    if (!doc) throw new Error(`Écran ${link.nodeId} introuvable dans la maquette ${link.name || link.fileKey}`);
    nodes = figmaFramesOf(doc);
  } else {
    // Lien vers le fichier entier : écrans de premier niveau de la première page (structure seule, puis textes ciblés)
    const f = await figmaGet(`/v1/files/${link.fileKey}`, { depth: 2 });
    fileName = f.name || '';
    const page = (f.document && f.document.children || [])[0];
    const ids = figmaFramesOf(page).map(n => n.id);
    if (ids.length) {
      const r = await figmaGet(`/v1/files/${link.fileKey}/nodes`, { ids: ids.join(',') });
      nodes = ids.map(id => r.nodes[id] && r.nodes[id].document).filter(Boolean);
    }
  }
  const frames = nodes.map(n => ({
    fileKey: link.fileKey, nodeId: n.id, name: n.name, file: fileName,
    url: `https://www.figma.com/design/${link.fileKey}/?node-id=${encodeURIComponent(n.id.replace(':', '-'))}`,
    texts: figmaTexts(n).slice(0, 150),
    size: n.absoluteBoundingBox ? [Math.round(n.absoluteBoundingBox.width), Math.round(n.absoluteBoundingBox.height)] : null
  }));
  _figmaCache.set(ck, frames);
  return frames;
}

/** Rendu d'un écran en JPEG (data URL, 1200 px de large max) — pour la comparaison visuelle et le rapport. */
async function figmaFrameImage(fileKey, nodeId) {
  const ck = 'img|' + fileKey + '|' + nodeId;
  if (_figmaCache.has(ck)) return _figmaCache.get(ck);
  const r = await figmaGet(`/v1/images/${fileKey}`, { ids: nodeId, format: 'png', scale: 1 });
  const src = r.images && r.images[nodeId];
  if (!src) throw new Error('Figma n’a pas pu rendre l’écran ' + nodeId + (r.err ? ' : ' + r.err : ''));
  const blob = await (await fetch(src)).blob();
  const bmp = await createImageBitmap(blob);
  const scale = Math.min(1, 1200 / bmp.width);
  const w = Math.max(1, Math.round(bmp.width * scale)), h = Math.max(1, Math.round(Math.min(bmp.height * scale, 4000)));
  const cv = new OffscreenCanvas(w, h); const cx = cv.getContext('2d');
  cx.fillStyle = '#fff'; cx.fillRect(0, 0, w, h); cx.drawImage(bmp, 0, 0, bmp.width * scale, bmp.height * scale);
  const out = await cv.convertToBlob({ type: 'image/jpeg', quality: 0.78 });
  const dataUrl = await new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.onerror = rej; fr.readAsDataURL(out); });
  _figmaCache.set(ck, dataUrl);
  return dataUrl;
}

/** Charge les maquettes de plusieurs US → { refs: { F1: {...frame, storyKey} }, errors: [] }. */
async function figmaLoadForStories(stories, onProgress) {
  const refs = {}; const errors = []; let n = 0;
  for (const st of stories) {
    for (const link of (st.figma || [])) {
      if (link.kind === 'board' || link.kind === 'deck') continue; // FigJam / Slides : pas des écrans d'IHM
      try {
        onProgress && onProgress(`🎨 Lecture de la maquette Figma ${link.name || link.fileKey}${st.key ? ' (' + st.key + ')' : ''}…`);
        for (const fr of await figmaLoadLink(link)) {
          if (Object.values(refs).some(x => x.fileKey === fr.fileKey && x.nodeId === fr.nodeId)) continue;
          refs['F' + (++n)] = { ...fr, storyKey: st.key || null };
          if (n >= 20) return { refs, errors };
        }
      } catch (e) { errors.push(`${link.url} : ${e.message}`); }
    }
  }
  return { refs, errors };
}

/** Bloc ajouté au message de conception des cas de test. */
function figmaDesignContext(refs) {
  const ids = Object.keys(refs);
  if (!ids.length) return '';
  return `\n\nMAQUETTES FIGMA LIÉES AUX US (référence pour l'IHM et le WORDING) :\n` + ids.map(id => {
    const f = refs[id];
    return `${id} — ${f.storyKey ? f.storyKey + ' — ' : ''}écran « ${f.name} »${f.file ? ' (fichier ' + f.file + ')' : ''}\n   Textes de la maquette : ${f.texts.slice(0, 60).map(t => '« ' + t.slice(0, 80) + ' »').join(', ') || '(aucun texte)'}`;
  }).join('\n') + `\n\nCONSIGNES FIGMA :
- Utilise les libellés EXACTS de la maquette dans les résultats attendus (boutons, titres, messages).
- Dans chaque cas qui atteint un écran maquetté, ajoute une étape dédiée juste après son affichage :
  {"action":"Contrôler l'IHM et le wording de l'écran « <nom> » par rapport à la maquette Figma","expected":"Écran conforme à la maquette <ID> : libellés identiques, mêmes composants et même disposition","figma":"<ID>"}
- Ajoute 1 cas de type "Nominal" dédié à la conformité IHM/wording si plusieurs écrans sont maquettés (un contrôle par écran).
- La propriété "figma" (ex. "F1") ne se met QUE sur ces étapes de contrôle.`;
}

// ---------------- Comparaison du wording (sans IA) ----------------
const _wNorm = (s) => String(s || '').replace(/[’']/g, "'").replace(/[  ]/g, ' ').replace(/\s+/g, ' ').trim();
const _wLoose = (s) => _wNorm(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
function _lev(a, b) {
  if (a === b) return 0; if (!a.length) return b.length; if (!b.length) return a.length;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length];
}
/** Texte présent comme mots entiers (pas « Code promo » dans « Code promotionnel »). */
function _wordIn(hay, needle) {
  const esc = needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp('(^|[^\\p{L}\\p{N}])' + esc + '($|[^\\p{L}\\p{N}])', 'u').test(hay);
}
/** Texte de maquette variable (prix, quantités, dates, noms d'exemple) : ignoré dans le score. */
function isDynamicText(t) {
  const s = _wNorm(t);
  if (s.length < 2) return true;
  if (/lorem|ipsum|placeholder|^x{2,}$|^label$|^text(e)?$/i.test(s)) return true;
  const digits = (s.match(/\d/g) || []).length;
  return digits >= 2 && digits / s.replace(/\s/g, '').length > 0.2; // 12,99 €, 3 articles, 24/10/2026…
}

/** Compare les textes de la maquette à ceux de la page.
 *  statut : identique | casse/ponctuation | proche (faute, mot changé) | absent | dynamique (ignoré). */
function compareWording(figmaTxt, pageTxt) {
  const page = [...new Set((pageTxt || []).map(_wNorm).filter(Boolean))];
  const joined = ' ' + page.join('   ') + ' ';
  const joinedLoose = ' ' + page.map(_wLoose).join('   ') + ' ';
  const items = (figmaTxt || []).map(t => {
    const ft = _wNorm(t);
    if (isDynamicText(ft)) return { figma: ft, status: 'dynamique' };
    if (_wordIn(joined, ft)) return { figma: ft, status: 'identique' };
    const fl = _wLoose(ft);
    if (fl && joinedLoose.includes(' ' + fl + ' ')) {
      const near = page.find(p => _wLoose(p) === fl) || page.find(p => _wLoose(p).includes(fl)) || '';
      return { figma: ft, status: 'casse/ponctuation', page: near.length <= ft.length * 3 ? near : '' };
    }
    let best = null, bestR = 0;
    for (const p of page) {
      const pl = _wLoose(p);
      if (!pl || (Math.abs(pl.length - fl.length) > Math.max(4, fl.length * 0.4) && !(pl.startsWith(fl) && pl.length <= fl.length * 2))) continue;
      let r = 1 - _lev(fl, pl) / Math.max(fl.length, pl.length);
      if (r < 0.8 && pl.startsWith(fl) && pl.length <= fl.length * 2) r = 0.8; // « Code promo » → « Code promotionnel »
      if (r > bestR) { bestR = r; best = p; }
    }
    if (best && bestR >= 0.75) return { figma: ft, status: 'proche', page: best, ratio: Math.round(bestR * 100) };
    return { figma: ft, status: 'absent' };
  });
  const considered = items.filter(i => i.status !== 'dynamique');
  const pts = considered.reduce((n, i) => n + (i.status === 'identique' ? 1 : i.status === 'casse/ponctuation' ? 0.6 : i.status === 'proche' ? 0.4 : 0), 0);
  return {
    score: considered.length ? Math.round(100 * pts / considered.length) : 100,
    counts: ['identique', 'casse/ponctuation', 'proche', 'absent', 'dynamique'].reduce((o, k) => (o[k] = items.filter(i => i.status === k).length, o), {}),
    items
  };
}

// ---------------- Comparaison visuelle par l'IA ----------------

const _b64 = (dataUrl) => { const m = String(dataUrl || '').match(/^data:([^;]+);base64,(.*)$/); return m ? { mime: m[1], data: m[2] } : null; };

async function figmaVisualCheck(frame, frameImg, pageImg, wording) {
  const a = _b64(frameImg), b = _b64(pageImg);
  if (!a || !b) throw new Error('image manquante pour la comparaison visuelle');
  const wtxt = wording.items.filter(i => i.status !== 'identique' && i.status !== 'dynamique').slice(0, 25).map(i => `- « ${i.figma} » : ${i.status}${i.page ? ' (page : « ' + i.page + ' »)' : ''}`).join('\n') || '(tous les textes de la maquette sont présents à l’identique)';
  const raw = await callLLM((await getPrompt('figmaVisual')) + await figmaPrecisionRules(), [{ role: 'user', content: [
    { type: 'text', text: `Écran : « ${frame.name} ». IMAGE 1 = MAQUETTE FIGMA :` }, { type: 'image', mime: a.mime, data: a.data },
    { type: 'text', text: 'IMAGE 2 = PAGE RÉELLE (capture) :' }, { type: 'image', mime: b.mime, data: b.data },
    { type: 'text', text: `Comparaison automatique des textes (score wording ${wording.score} %) :\n${wtxt}` }
  ] }], { maxTokens: 1500 });
  const v = parseJSON(raw);
  v.ecarts = Array.isArray(v.ecarts) ? v.ecarts.slice(0, 15) : [];
  return v;
}

/** Verdict d'un contrôle Figma : échec si écarts majeurs/bloquants ou wording < 70 %. */
function figmaVerdict(chk) {
  const majors = ((chk.visual && chk.visual.ecarts) || []).filter(x => /bloquant|majeur/i.test(x.gravite)).length;
  const fail = (chk.wording && chk.wording.score < 70) || majors > 0 || (chk.visual && /majeur/i.test(chk.visual.verdict || ''));
  const minor = (chk.wording && chk.wording.score < 100) || ((chk.visual && chk.visual.ecarts) || []).length > 0;
  return { status: fail ? 'fail' : 'pass', label: fail ? 'écarts majeurs' : minor ? 'écarts mineurs' : 'conforme' };
}

// ---------------- Vision globale E2E : synthèse de cohérence ----------------

function isE2ERun(r) {
  const sites = new Set(r.steps.map(s => s.siteLabel || s.site).filter(Boolean));
  const squads = new Set(r.steps.map(s => s.squad).filter(Boolean));
  return (r.agent && r.agent.kind === 'orchestrator') || sites.size > 1 || squads.size > 1;
}

async function e2eCoherence(r) {
  const screens = r.steps.map((s, i) => {
    const sc = s.screen || {};
    const fc = s.figmaCheck;
    return `ÉCRAN ${i + 1} — ${s.siteLabel || ''}${s.squad ? ' · squad ' + s.squad : ''} — étape « ${s.action} » → ${s.status}${s.reason ? ' (' + s.reason.slice(0, 120) + ')' : ''}
  URL : ${sc.url || '?'} · titre : ${sc.title || '?'}
  Textes : ${(sc.texts || []).slice(0, 40).map(t => '« ' + t.slice(0, 60) + ' »').join(', ')}
  Maquette Figma : ${fc ? `« ${fc.ref.name} » — ${fc.verdict.label}, wording ${fc.wording.score} %` : 'aucune'}`;
  }).join('\n\n');
  const raw = await callLLM(await getPrompt('coherence'), [{ role: 'user', content: `Parcours : ${r.plan.title}\nValeurs mémorisées : ${JSON.stringify(Object.fromEntries(Object.entries(r.vars || {}).filter(([k]) => !k.startsWith('__'))))}\n\n${screens}` }], { maxTokens: 2500 });
  const v = parseJSON(raw);
  v.incoherences = Array.isArray(v.incoherences) ? v.incoherences.slice(0, 20) : [];
  return v;
}
