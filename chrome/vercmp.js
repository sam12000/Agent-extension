// 🔀 Comparaison de versions — exécute un scénario comme RÉFÉRENCE (état de la page capturé après chaque étape),
// puis relance le même scénario et compare chaque étape à la référence selon les types cochés (boutons, wording, design system…).
// Contrôle déterministe, sans IA, lecture seule.

const VC_TYPES = [
  { id: 'bouton', label: '🔘 Boutons', hint: 'présence, libellé et style (couleur, fond, rayon, taille)' },
  { id: 'wording', label: '✍ Wording', hint: 'titres, libellés, placeholders, titre de page' },
  { id: 'ds', label: '🎨 Design system', hint: 'polices, couleurs de texte/fond, tailles, rayons utilisés' },
  { id: 'image', label: '🖼 Images et icônes', hint: 'nombre, textes alternatifs manquants, icônes présentes' },
  { id: 'lien', label: '🧭 Navigation et liens', hint: 'liens du header, menu et footer' },
  { id: 'structure', label: '🧱 Structure', hint: 'nombre de titres, champs, boutons, sections' }
];
const VC_DEFAULT = { types: ['bouton', 'wording', 'ds', 'image', 'lien', 'structure'], scn: '' };
async function vcCfg() { try { return { ...VC_DEFAULT, ...((await chrome.storage.local.get('verCmpCfg')).verCmpCfg || {}) }; } catch (_) { return { ...VC_DEFAULT }; } }

/** Instantané d'une page (injecté, autonome) : textes, boutons et styles, design system, images, liens, structure. */
function vcSnapshot() {
  const vis = (e) => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden' && !e.closest('#meca-host,#smoke-host,#qa-sel-host');
  const hex = (v) => { const m = String(v).match(/rgba?\(([^)]+)\)/); if (!m) return v; const p = m[1].split(/[ ,\/]+/).filter(Boolean).map(Number); if (p.length > 3 && p[3] === 0) return 'transparent'; return '#' + p.slice(0, 3).map(n => Math.round(n).toString(16).padStart(2, '0')).join(''); };
  const txt = (e) => String(e.innerText || e.value || e.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim();
  const out = { url: location.href, path: location.pathname, title: document.title, desc: (document.querySelector('meta[name=description]') || {}).content || '' };
  out.headings = [...document.querySelectorAll('h1,h2,h3')].filter(vis).map(e => ({ l: e.tagName.toLowerCase(), t: txt(e).slice(0, 90) })).filter(h => h.t).slice(0, 40);
  out.buttons = [...document.querySelectorAll('button,[role=button],a.btn,a[class*="button" i],a[class*="btn" i],input[type=submit]')].filter(vis).map(e => {
    const cs = getComputedStyle(e), r = e.getBoundingClientRect();
    return { t: txt(e).slice(0, 60), bg: hex(cs.backgroundColor), color: hex(cs.color), radius: cs.borderTopLeftRadius, size: cs.fontSize, weight: cs.fontWeight, font: String(cs.fontFamily).split(',')[0].replace(/["']/g, '').trim(), h: Math.round(r.height), dis: !!e.disabled };
  }).filter(b => b.t).slice(0, 60);
  out.labels = [...document.querySelectorAll('label,legend,th,[placeholder]')].filter(vis).map(e => (e.placeholder || txt(e)).slice(0, 70)).filter(Boolean).slice(0, 60);
  const links = (sel) => [...document.querySelectorAll(sel)].filter(vis).map(a => ({ t: txt(a).slice(0, 50), p: (() => { try { return new URL(a.href, location.href).pathname; } catch (_) { return ''; } })() })).filter(l => l.t);
  out.nav = links('header a, nav a').slice(0, 80);
  out.footer = links('footer a').slice(0, 80);
  out.allLinks = [...document.querySelectorAll('a[href]')].map(a => { try { const u = new URL(a.href, location.href); return u.origin === location.origin ? u.pathname.replace(/\/+$/, '') || '/' : null; } catch (_) { return null; } }).filter(Boolean);
  const tally = (m, k) => { m[k] = (m[k] || 0) + 1; };
  const fonts = {}, colors = {}, bgs = {}, sizes = {}, radii = {};
  [...document.querySelectorAll('body *')].filter(e => e.children.length === 0 && txt(e) && vis(e)).slice(0, 600).forEach(e => { const cs = getComputedStyle(e); tally(fonts, String(cs.fontFamily).split(',')[0].replace(/["']/g, '').trim()); tally(colors, hex(cs.color)); tally(sizes, cs.fontSize); });
  [...document.querySelectorAll('body *')].filter(vis).slice(0, 800).forEach(e => { const cs = getComputedStyle(e); const b = hex(cs.backgroundColor); if (b !== 'transparent') tally(bgs, b); if (parseFloat(cs.borderTopLeftRadius) > 0) tally(radii, cs.borderTopLeftRadius); });
  const top = (m, n) => Object.entries(m).sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, c]) => ({ v: k, c }));
  out.ds = { fonts: top(fonts, 4), colors: top(colors, 6), bgs: top(bgs, 6), sizes: top(sizes, 6), radii: top(radii, 4) };
  const imgs = [...document.querySelectorAll('img')].filter(vis);
  out.images = { n: imgs.length, noAlt: imgs.filter(i => !i.getAttribute('alt') && i.getAttribute('alt') !== '').length };
  out.icons = [...new Set([...document.querySelectorAll('svg,i,[class*="icon" i]')].filter(vis).map(e => (e.getAttribute('aria-label') || e.getAttribute('title') || (typeof e.className === 'string' ? e.className : (e.className && e.className.baseVal) || '')).toString().trim().split(/\s+/)[0]).filter(Boolean))].slice(0, 40);
  out.counts = { h1: document.querySelectorAll('h1').length, h2: document.querySelectorAll('h2').length, buttons: out.buttons.length, inputs: [...document.querySelectorAll('input,select,textarea')].filter(vis).length, sections: document.querySelectorAll('section,main > div').length, forms: document.forms.length };
  out.text = (document.body.innerText || '').slice(0, 300).replace(/\s+/g, ' ');
  return out;
}

const vcHexDist = (a, b) => { const h = (s) => { const m = String(s).match(/#([0-9a-f]{6})/i); return m ? [0, 2, 4].map(i => parseInt(m[1].slice(i, i + 2), 16)) : null; }; const x = h(a), y = h(b); return x && y ? Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]) : (a === b ? 0 : 999); };
const vcNorm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim();
const vcDynamic = (s) => /\d+[.,]\d{2}\s?€|^\d+$|€\/|\bpromo\b.*\d/.test(s) || s.length > 80;

/** Compare deux instantanés selon les types demandés. Retourne une liste d'écarts {type, element, ref, cmp, gravite}. */
function vcDiff(a, b, types, prec) {
  const out = []; const push = (type, element, ref, cmp, gravite = 'Mineure') => out.push({ type, element, ref, cmp, gravite });
  const px = (v) => parseFloat(v) || 0;
  if (types.includes('wording')) {
    if (a.title !== b.title) push('wording', 'Titre de la page', a.title, b.title);
    if ((a.desc || '') !== (b.desc || '')) push('wording', 'Meta description', a.desc || '—', b.desc || '—', 'Info');
    const hs = (s) => new Set(s.headings.map(h => vcNorm(h.t)).filter(t => !vcDynamic(t)));
    const ha = hs(a), hb = hs(b);
    [...ha].filter(t => !hb.has(t)).slice(0, 15).forEach(t => push('wording', 'Titre', t, 'absent'));
    [...hb].filter(t => !ha.has(t)).slice(0, 15).forEach(t => push('wording', 'Titre', 'absent', t));
    const ls = (s) => new Set(s.labels.map(vcNorm).filter(t => t && !vcDynamic(t)));
    const la = ls(a), lb = ls(b);
    [...la].filter(t => !lb.has(t)).slice(0, 10).forEach(t => push('wording', 'Libellé / placeholder', t, 'absent'));
    [...lb].filter(t => !la.has(t)).slice(0, 10).forEach(t => push('wording', 'Libellé / placeholder', 'absent', t));
  }
  if (types.includes('bouton')) {
    const idx = (s) => { const m = new Map(); s.buttons.forEach(x => { const k = vcNorm(x.t); if (k && !m.has(k)) m.set(k, x); }); return m; };
    const ma = idx(a), mb = idx(b);
    ma.forEach((x, k) => { const y = mb.get(k); if (!y) return push('bouton', `Bouton « ${x.t} »`, 'présent', 'absent', 'Majeure');
      const d = [];
      if (vcHexDist(x.bg, y.bg) > prec.dist) d.push(['fond', x.bg, y.bg]);
      if (vcHexDist(x.color, y.color) > prec.dist) d.push(['texte', x.color, y.color]);
      if (Math.abs(px(x.radius) - px(y.radius)) > prec.px) d.push(['rayon', x.radius, y.radius]);
      if (Math.abs(px(x.size) - px(y.size)) > prec.px) d.push(['taille', x.size, y.size]);
      if (x.weight !== y.weight && prec.px <= 2) d.push(['graisse', x.weight, y.weight]);
      if (x.font !== y.font) d.push(['police', x.font, y.font]);
      d.forEach(([n, va, vb]) => push('bouton', `Bouton « ${x.t} » — ${n}`, va, vb)); });
    mb.forEach((y, k) => { if (!ma.has(k)) push('bouton', `Bouton « ${y.t} »`, 'absent', 'présent', 'Majeure'); });
  }
  if (types.includes('ds')) {
    ['fonts', 'colors', 'bgs', 'sizes', 'radii'].forEach(k => {
      const nm = { fonts: 'Polices', colors: 'Couleurs de texte', bgs: 'Couleurs de fond', sizes: 'Tailles de texte', radii: 'Rayons' }[k];
      const sa = a.ds[k].map(x => x.v), sb = b.ds[k].map(x => x.v);
      const miss = sa.filter(v => !sb.some(w => k === 'colors' || k === 'bgs' ? vcHexDist(v, w) <= prec.dist : v === w));
      const add = sb.filter(v => !sa.some(w => k === 'colors' || k === 'bgs' ? vcHexDist(v, w) <= prec.dist : v === w));
      if (miss.length || add.length) push('ds', nm, miss.join(', ') || '—', add.join(', ') || '—', k === 'fonts' ? 'Majeure' : 'Mineure');
    });
  }
  if (types.includes('image')) {
    if (a.images.n !== b.images.n) push('image', 'Nombre d’images', String(a.images.n), String(b.images.n), 'Info');
    if (a.images.noAlt !== b.images.noAlt) push('image', 'Images sans texte alternatif', String(a.images.noAlt), String(b.images.noAlt), b.images.noAlt > a.images.noAlt ? 'Mineure' : 'Info');
    const ia = new Set(a.icons), ib = new Set(b.icons);
    const miss = [...ia].filter(x => !ib.has(x)), add = [...ib].filter(x => !ia.has(x));
    if (miss.length || add.length) push('image', 'Icônes', miss.join(', ') || '—', add.join(', ') || '—');
  }
  if (types.includes('lien')) {
    const key = (l) => vcNorm(l.t) + ' → ' + l.p;
    [['Header / menu', 'nav'], ['Footer', 'footer']].forEach(([nm, f]) => {
      const sa = new Set(a[f].map(key)), sb = new Set(b[f].map(key));
      [...sa].filter(x => !sb.has(x)).slice(0, 10).forEach(x => push('lien', nm, x, 'absent', 'Majeure'));
      [...sb].filter(x => !sa.has(x)).slice(0, 10).forEach(x => push('lien', nm, 'absent', x, 'Majeure'));
    });
  }
  if (types.includes('structure')) {
    Object.keys(a.counts).forEach(k => { if (a.counts[k] !== b.counts[k]) push('structure', { h1: 'Titres H1', h2: 'Titres H2', buttons: 'Boutons', inputs: 'Champs', sections: 'Sections', forms: 'Formulaires' }[k], String(a.counts[k]), String(b.counts[k]), k === 'h1' ? 'Majeure' : 'Info'); });
  }
  return out;
}

/** Pages de profondeur ≤ depth, hors motifs exclus (fiches produit…). */

const VC_SNAP_MAX = 20;
async function vcSnaps() { try { return (await chrome.storage.local.get('verSnaps')).verSnaps || []; } catch (_) { return []; } }
async function vcSnapsSet(list) {
  try { await chrome.storage.local.set({ verSnaps: list.slice(-VC_SNAP_MAX) }); } catch (e) { throw new Error('Stockage plein : supprime une ancienne référence (' + e.message + ')'); }
}
const vcLite = (s) => { const { allLinks, text, ...r } = s; return r; };

async function openVersionCard() {
  const cfg = await vcCfg();
  const card = add('plan card-in', `<h3>🔀 Versions${typeof figmaTglHtml === 'function' ? ' ' + figmaTglHtml() : ''}</h3>
    <div class="meta"><b>1.</b> Crée la <b>version de référence</b> : un scénario (existant, tiré d’un test, généré librement par texte ou par vidéo) est exécuté et l’état de la page est capturé après chaque étape. <b>2.</b> Après la nouvelle version du site, lance la <b>version de comparaison</b> : le même scénario est rejoué et chaque étape est comparée à la référence. Lecture seule, sans IA pour la comparaison.</div>
    <fieldset style="border:1px solid var(--bd);border-radius:8px;padding:6px 10px;margin:8px 0"><legend><b>⭐ 1. Version de référence</b></legend>
      <div class="acts" data-vcsrcbar style="margin:2px 0 6px">
        <button data-vcsrc="scn" class="primary">📚 Scénario existant</button><button data-vcsrc="test">🧪 Depuis un test</button><button data-vcsrc="free">✍ Génération libre (texte)</button><button data-vcsrc="rec">⏺ Enregistrement live</button><button data-vcsrc="video">🎥 Génération libre par vidéo</button>
      </div>
      <div data-vcpane="scn">
        <label>🔎 Rechercher un scénario (nom, description, identifiant)<input data-vcq placeholder="ex. panier, connexion, SCN-…"></label>
        <div class="acts"><button data-vcgo="imp">⬆ Importer un scénario (.json)</button><input type="file" data-vcimp accept=".json" hidden></div>
      </div>
      <div data-vcpane="test" hidden>
        <div class="meta">Cas <b>validés</b> de l’éditeur du panneau (ouverts depuis Jira, QA-ALM, un modèle…). Coche ceux qui forment le parcours, nomme la référence puis crée-la.</div>
        <div data-vctests style="max-height:180px;overflow:auto;margin:4px 0"></div>
        <label>Nom de la référence<input data-vctname placeholder="ex. Tunnel panier — référence"></label>
        <div class="acts"><button data-vcgo="fromtest">💾 Créer le scénario de référence</button><button data-vcgo="reloadtests">↻ Actualiser la liste</button></div>
      </div>
      <div data-vcpane="free" hidden>
        <label>✍ Décris le parcours en expression libre<textarea data-vcfree rows="3" placeholder="Ex. : Depuis l’accueil, rechercher « café », ouvrir la 1re fiche, ajouter au panier ; le compteur du panier doit passer à 1."></textarea></label>
        <div class="acts"><button data-vcgo="free">✍ Générer le test (à valider)</button></div>
      </div>
      <div data-vcpane="rec" hidden>
        <div class="meta">Fais le parcours toi-même sur l’onglet du site : chaque clic, saisie et choix est enregistré, puis l’IA en tire le test (vrais sélecteurs).</div>
        <div class="acts"><button class="primary" data-vcgo="recstart">⏺ Démarrer l’enregistrement</button><button data-vcgo="recstop" disabled>⏹ Arrêter</button><button data-vcgo="recgen" disabled>🧠 Générer le test</button></div>
        <div class="meta" data-vcrec></div>
      </div>
      <div data-vcpane="video" hidden>
        <label>🎥 Vidéo du parcours (enregistrement d’écran : .webm, .mp4…)<input type="file" data-vcvid accept="video/*"></label>
        <label>Précisions (facultatif)<input data-vcvnote placeholder="ex. compte client connecté, magasin de Paris 15"></label>
        <div class="acts"><button data-vcgo="video">🎞 Analyser la vidéo et générer le test</button></div>
      </div>
      <div class="meta" data-vcgen>Génération libre (texte, enregistrement ou vidéo) : l’IA propose les cas dans l’éditeur du panneau ; <b>relis-les, corrige-les puis « 💾 Sauvegarder comme scénario »</b> — il est sélectionné ici automatiquement. S’ils ne sont pas encore validés, « ▶ Exécuter et définir comme référence » te propose de les valider.</div>
      <label style="margin-top:6px">Scénario de référence<select data-vc="scn" data-scnlist></select></label>
      <div class="meta" data-vcref></div>
      <div class="acts"><button class="primary" data-vcgo="scnref">▶ Exécuter et définir comme référence</button><button data-vcgo="delref">🗑 Supprimer la référence</button></div>
    </fieldset>
    <fieldset style="border:1px solid var(--bd);border-radius:8px;padding:6px 10px;margin:8px 0"><legend><b>🔍 2. Version de comparaison</b></legend>
      <div class="meta">À lancer sur la nouvelle version du site : le scénario de référence ci-dessus est rejoué et chaque étape comparée selon ces réglages.</div>
      <label>Réglages de comparaison</label>
      <div style="line-height:1.9">${VC_TYPES.map(t => `<label title="${esc(t.hint)}" style="display:inline-flex;gap:4px;align-items:center;font-weight:400;margin-right:10px"><input type="checkbox" data-vctype="${t.id}" style="width:auto" ${cfg.types.includes(t.id) ? 'checked' : ''}> ${t.label}</label>`).join('')}</div>
      <div class="meta">La précision (tolérance couleurs / pixels) suit Options → IHM. Chaque écart peut devenir un bug QA-ALM (cases à cocher dans les résultats).</div>
      <div class="acts"><button class="primary" data-vcgo="scncmp">🔍 Lancer la version de comparaison</button><button data-vcgo="csv" disabled>⬇ CSV</button></div>
    </fieldset>
    <fieldset style="border:1px solid var(--bd);border-radius:8px;padding:6px 10px;margin:8px 0"><legend><b>🌳 3. Comparaison de profondeur (arborescence)</b></legend>
      <div class="meta">Compare le nombre de pages par rubrique entre deux versions du site (ex. recette et production, ou avant / après une livraison), à la profondeur 1 (<code>domaine/chemin1</code>) ou 2 (<code>domaine/chemin1/chemin2</code>). Lecture seule : les pages sont lues sans clic ni saisie, liens du même domaine.</div>
      <label>Site A (référence) <span class="meta">(domaine ou domaine/chemin1 : avec un chemin, seules les pages qui en partent sont comparées, la profondeur se compte à partir de lui)</span><input data-vt="a" placeholder="https://www.site.fr/ ou https://www.site.fr/produits"></label>
      <label>Site B (comparé) <span class="meta">(vide = comparaison à la référence enregistrée)</span><input data-vt="b" placeholder="https://int-www.site.fr/"></label>
      <div style="display:flex;gap:8px;flex-wrap:wrap"><label>Profondeur<select data-vt="depth"><option value="1">1 — domaine/chemin1</option><option value="2">2 — domaine/chemin1/chemin2</option></select></label><label>Pages lues au plus<input data-vt="max" type="number" min="10" max="1000" value="120" style="width:90px"></label></div>
      <div class="meta" data-vt="ref"></div>
      <div class="acts"><button class="primary" data-vt="go">🌳 Comparer l’arborescence</button><button data-vt="keep" title="Enregistre l’arborescence du site A comme référence pour cette profondeur">⭐ Garder A comme référence</button></div>
      <div class="meta" data-vt="log"></div><div data-vt="out"></div>
    </fieldset>
    <fieldset style="border:1px solid var(--bd);border-radius:8px;padding:6px 10px;margin:8px 0"><legend><b>🧠 4. Apprentissage (alimentation)</b></legend>
      <div class="meta">Comme la comparaison de profondeur, mais pour <b>apprendre</b> le site : l’arborescence lue (rubriques et pages) est enregistrée comme repérage que l’agent lit à chaque conception et exécution pour savoir où aller. Plus tard, « 🔍 Comparer à l’apprentissage » montre ce qui a changé. Lecture seule (aucun clic, aucune saisie). Tu peux aussi ajouter ou importer une architecture à la main ci-dessous.</div>
      <label>Site à apprendre <span class="meta">(domaine ou domaine/chemin1)</span><input data-vl="a" placeholder="https://www.site.fr/ ou https://int-www.site.fr/"></label>
      <div style="display:flex;gap:8px;flex-wrap:wrap"><label>Profondeur<select data-vl="depth"><option value="1">1 — domaine/chemin1</option><option value="2">2 — domaine/chemin1/chemin2</option></select></label><label>Pages lues au plus<input data-vl="max" type="number" min="10" max="1000" value="120" style="width:90px"></label></div>
      <div class="acts"><button class="primary" data-vl="go">🧠 Relever et alimenter l’apprentissage</button><button data-vl="cmp">🔍 Comparer à l’apprentissage</button></div>
      <div class="meta" data-vl="log"></div><div data-vl="out"></div>
      <details style="margin-top:6px"><summary style="cursor:pointer"><b>✍ Ajouter / importer à la main, liste des repérages</b></summary><div data-vl="box" style="margin-top:6px"></div></details>
    </fieldset>
    <div data-vcstatus class="meta"></div><div data-vcout></div>`, true);
  if (typeof vtMount === 'function') vtMount(card);
  if (typeof vlMount === 'function') vlMount(card);
  const q = (s) => card.querySelector(s);
  const refOf = async (id) => (await vcSnaps()).filter(x => x.kind === 'scenario' && x.scenarioId === id && x.ref).pop();
  const showRef = async () => {
    const id = q('[data-scnlist]').value, r = id ? await refOf(id) : null, sc = id ? await getScenario(id) : null;
    q('[data-vcref]').innerHTML = !id ? '' : r ? `⭐ Référence : <b>${esc(r.label || '')}</b> — ${new Date(r.at).toLocaleString((self.qaLoc ? self.qaLoc() : 'fr-FR'))} · ${Object.keys(r.pages).length} étape(s) capturée(s)${sc && (sc.version || 1) !== r.scenarioVersion ? ' · ⚠ le scénario a changé depuis (v' + r.scenarioVersion + ' → v' + (sc.version || 1) + ') : refais la référence' : ''}` : '⚪ Pas encore de référence pour ce scénario : lance « Exécuter et définir comme référence ».';
  };
  const fillScn = async (want) => {
    const sel = q('[data-scnlist]'), l = await getScenarios(), kw = vcNorm(q('[data-vcq]').value), keep = want || sel.value || cfg.scn;
    const shown = l.filter(s => !kw || vcNorm([s.name, s.description, s.id, s.suite && s.suite.agent && s.suite.agent.name].join(' ')).includes(kw));
    sel.innerHTML = shown.length ? shown.map(s => `<option value="${esc(s.id)}">${esc(s.name)} (v${s.version || 1})</option>`).join('') : `<option value="">— ${l.length ? 'aucun résultat' : 'aucun scénario sauvegardé'} —</option>`;
    if (shown.some(s => s.id === keep)) sel.value = keep;
    await showRef();
  };
  fillScn();
  // Onglets de la source de la référence
  card.querySelectorAll('[data-vcsrc]').forEach(b => b.addEventListener('click', () => {
    card.querySelectorAll('[data-vcsrc]').forEach(x => x.classList.toggle('primary', x === b));
    card.querySelectorAll('[data-vcpane]').forEach(p => { p.hidden = p.dataset.vcpane !== b.dataset.vcsrc; });
    if (b.dataset.vcsrc === 'test') drawTests();
  }));
  // 🧪 Depuis un test : cas validés de l'éditeur
  const drawTests = () => {
    const box = q('[data-vctests]');
    const cases = (typeof lastSuite !== 'undefined' && lastSuite && lastSuite.testCases ? lastSuite.testCases : []).filter(t => t.status === 'validated' && t.automatable !== false);
    box.innerHTML = cases.length ? cases.map((t, i) => `<label style="display:flex;gap:6px;align-items:flex-start;font-weight:400"><input type="checkbox" data-vctc="${esc(t.id)}" checked style="width:auto;margin-top:3px"> <span><b>${esc(t.id)}</b> ${esc(t.title)} <span class="meta">· ${t.steps.length} étape(s)</span></span></label>`).join('')
      : '<div class="meta">Aucun cas validé dans l’éditeur : ouvre un cas (🔎 Jira, QA-ALM, 📚 Modèles…) et valide-le ✅, ou utilise la génération libre.</div>';
    if (cases.length && !q('[data-vctname]').value) q('[data-vctname]').value = (cases[0].title || 'Référence').slice(0, 60) + ' — référence';
  };
  q('[data-vcq]').addEventListener('input', () => fillScn());
  q('[data-scnlist]').addEventListener('change', showRef);
  // Un scénario créé (éditeur) ou importé pendant que la carte est ouverte apparaît et se sélectionne tout seul
  let known = new Set((await getScenarios()).map(s => s.id));
  const onStore = (ch, area) => {
    if (area !== 'local' || !ch[SCN_KEY]) return;
    if (!document.body.contains(card)) { chrome.storage.onChanged.removeListener(onStore); return; }
    const nv = ch[SCN_KEY].newValue || [], added = nv.find(s => !known.has(s.id)); known = new Set(nv.map(s => s.id));
    q('[data-vcq]').value = ''; fillScn(added ? added.id : undefined);
    if (added) q('[data-vcstatus]').textContent = `🎯 Scénario « ${added.name} » prêt : lance « Exécuter et définir comme référence ».`;
  };
  chrome.storage.onChanged.addListener(onStore);
  q('[data-vcimp]').onchange = async (e) => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    try {
      const d = JSON.parse(await f.text()), inc = Array.isArray(d) ? d : (d.scenarios || (d.suite ? [d] : null));
      if (!Array.isArray(inc)) throw new Error('fichier invalide');
      const cur = await getScenarios(), ids = new Set(cur.map(x => x.id));
      const fresh = inc.filter(x => x && x.id && x.suite && !ids.has(x.id)).map(x => ({ ...x, schedule: { ...(x.schedule || {}), enabled: false } }));
      if (!fresh.length) throw new Error('aucun nouveau scénario dans ce fichier (déjà présents ?)');
      await setScenarios(cur.concat(fresh));
    } catch (err) { q('[data-vcstatus]').textContent = '⚠ Import : ' + err.message; }
  };
  const read = async () => {
    const c = { ...cfg, types: [...card.querySelectorAll('[data-vctype]')].filter(x => x.checked).map(x => x.dataset.vctype), scn: q('[data-scnlist]').value };
    await chrome.storage.local.set({ verCmpCfg: c }); return c;
  };
  let results = [];
  card.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-vcgo]'); if (!b) return;
    const st = (t) => { q('[data-vcstatus]').textContent = t; };
    if (b.dataset.vcgo === 'imp') { q('[data-vcimp]').click(); return; }
    if (b.dataset.vcgo === 'reloadtests') { drawTests(); return; }
    // ⏺ Enregistrement live du parcours de référence (mêmes mécanismes que 🎬 Apprendre)
    if (b.dataset.vcgo === 'recstart') {
      if (typeof run !== 'undefined' && run) { st('⚠ Une exécution est en cours.'); return; }
      const tab = await getTab().catch(() => null);
      if (!tab || !/^https?:/.test(tab.url || '')) { st('⚠ Ouvre d’abord la page du site dans l’onglet actif.'); return; }
      Object.assign(rec, { active: true, tabId: tab.id, events: [], shots: [], video: null, videoChunks: [], startedAt: new Date().toISOString(), lastShot: 0 });
      await injectRecorder(tab.id);
      b.disabled = true; q('[data-vcgo=recstop]').disabled = false; q('[data-vcgo=recgen]').disabled = true;
      const tick = () => { if (!rec.active) return; const n = rec.events.filter(e => !['state', 'page'].includes(e.kind)).length; q('[data-vcrec]').innerHTML = `<b>🔴 Enregistrement en cours</b> dans « ${esc(tab.title || tab.url)} » — ${n} action(s). Fais ton parcours, puis ⏹ Arrêter.`; setTimeout(tick, 700); };
      tick(); st('⏺ Enregistrement démarré.'); return;
    }
    if (b.dataset.vcgo === 'recstop') {
      rec.active = false;
      try { await chrome.tabs.sendMessage(rec.tabId, { type: 'rec:stop' }); } catch (_) { /* onglet fermé */ }
      rec.events = await maskAccounts(rec.events);
      const n = rec.events.filter(e => !['state', 'page'].includes(e.kind)).length;
      b.disabled = true; q('[data-vcgo=recstart]').disabled = false; q('[data-vcgo=recstart]').textContent = '⏺ Recommencer'; q('[data-vcgo=recgen]').disabled = !n;
      q('[data-vcrec]').textContent = `⏹ Enregistrement terminé : ${n} action(s)${n ? ' — 🧠 Générer le test.' : ' (aucune action : recommence).'}`;
      st('⏹ Enregistrement arrêté.'); return;
    }
    if (b.dataset.vcgo === 'recgen') {
      b.disabled = true; st('🧠 L’IA transforme l’enregistrement en test…');
      try {
        const agent = await getActiveAgent();
        const parts = [{ type: 'text', text: await recordingToPrompt(rec.events) + (typeof agentDesignContext === 'function' ? await agentDesignContext(agent) : '') }];
        const pick = rec.shots.length <= 6 ? rec.shots : [0, 1, 2, 3, 4, 5].map(k => rec.shots[Math.round(k * (rec.shots.length - 1) / 5)]);
        pick.forEach(sh => { parts.push({ type: 'text', text: `Capture après l’événement ${sh.i + 1} :` }); parts.push({ type: 'image', mime: 'image/jpeg', data: sh.data.split(',')[1] }); });
        const res = parseJSON(await callLLM(await getPrompt('recording'), [{ role: 'user', content: parts }], { maxTokens: 8000 })) || {};
        if (!res.testCases || !res.testCases.length) { st('⚠ Aucun cas déduit de l’enregistrement.' + (res.reply ? ' ' + res.reply : '')); return; }
        lastSuite = normalizeSuite({ ...res, request: 'Version de référence — enregistrement' });
        lastSuite.source = 'enregistrement'; lastSuite.agent = { id: agent.id, name: agent.name, icon: agent.icon, kind: agent.kind };
        setMode('tc'); showEditor();
        st(`⏺ ${lastSuite.testCases.length} cas générés depuis l’enregistrement : relis-les puis « 💾 Sauvegarder comme scénario » — il sera sélectionné ici (les cas seront validés pour la référence).`);
      } catch (err) { st('❌ Enregistrement : ' + err.message); } finally { b.disabled = false; }
      return;
    }
    if (b.dataset.vcgo === 'fromtest') {
      const ids = [...card.querySelectorAll('[data-vctc]:checked')].map(x => x.dataset.vctc);
      if (!ids.length) { st('⚠ Coche au moins un cas validé.'); return; }
      const cases = lastSuite.testCases.filter(t => ids.includes(t.id));
      // garde les prérequis enchaînés (« suite de ») même non cochés, pour que le parcours se rejoue entier
      const all = []; cases.forEach(t => { (typeof dependencyChain === 'function' ? dependencyChain(lastSuite, t) : []).concat([t]).forEach(x => { if (!all.includes(x)) all.push(x); }); });
      const suite = { ...lastSuite, testCases: lastSuite.testCases.filter(t => all.includes(t)) };
      const name = q('[data-vctname]').value.trim() || 'Référence ' + new Date().toLocaleDateString((self.qaLoc ? self.qaLoc() : 'fr-FR'));
      const sc = await saveScenario({ name, description: 'Version de référence créée depuis un test (' + ids.join(', ') + ')', suite, agentId: lastSuite.agent && lastSuite.agent.id });
      st(`🎯 Scénario « ${sc.name} » créé (${suite.testCases.length} cas) : lance « ▶ Exécuter et définir comme référence ».`);
      await fillScn(sc.id); return;
    }
    if (b.dataset.vcgo === 'video') {
      const f = q('[data-vcvid]').files[0]; if (!f) { st('⚠ Choisis d’abord une vidéo du parcours.'); return; }
      if (typeof run !== 'undefined' && run) { st('⚠ Une exécution est en cours.'); return; }
      b.disabled = true; st('🎞 Analyse de la vidéo…');
      try {
        const res = await analyzeVideo(f, q('[data-vcvnote]').value.trim(), (t) => st('🎞 ' + t));
        if (!res || !res.testCases || !res.testCases.length) { st('⚠ Aucun cas déduit de la vidéo.' + (res && res.reply ? ' ' + res.reply : '')); return; }
        lastSuite = normalizeSuite({ ...res, request: 'Version de référence — vidéo' });
        lastSuite.source = 'video';
        const ag = await getActiveAgent(); lastSuite.agent = { id: ag.id, name: ag.name, icon: ag.icon, kind: ag.kind };
        lastSuite.testCases.forEach(t => { t.source = 'video'; });
        setMode('tc'); showEditor();
        st(`🎥 ${lastSuite.testCases.length} cas générés depuis la vidéo : relis-les, valide-les ✅ puis « 💾 Sauvegarder comme scénario » — il sera sélectionné ici.`);
      } catch (err) { st('❌ Vidéo : ' + err.message); } finally { b.disabled = false; }
      return;
    }
    if (b.dataset.vcgo === 'free') {
      const t = q('[data-vcfree]').value.trim(); if (!t) { q('[data-vcstatus]').textContent = '⚠ Décris d’abord le parcours à tester.'; return; }
      if (typeof run !== 'undefined' && run) { q('[data-vcstatus]').textContent = '⚠ Une exécution est en cours.'; return; }
      q('[data-vcstatus]').textContent = '⏳ Génération des cas dans l’éditeur du panneau : relis-les, corrige-les puis « 💾 Sauvegarder comme scénario ».';
      setMode('tc'); add('user', t);
      // Nouvelle génération directe : ne retouche pas le jeu de cas ouvert, ne pose pas de question (hypothèses dans les préconditions)
      b.disabled = true;
      try {
        const r = await onSendTestCases(t, { fresh: true, direct: true, force: true });
        if (r && r.testCases && r.testCases.length) q('[data-vcstatus]').textContent = `✍ ${r.testCases.length} cas générés dans l’éditeur : relis-les puis « 💾 Sauvegarder comme scénario » — il sera sélectionné ici (les cas seront validés pour la référence).`;
        else q('[data-vcstatus]').textContent = '⚠ ' + (r && r.error ? r.error : 'L’IA n’a pas produit de cas' + (r && r.reply ? ' : « ' + r.reply.slice(0, 200) + ' »' : '') + ' — précise le parcours (page de départ, actions, résultat attendu) puis relance.');
      } finally { b.disabled = false; }
      return;
    }
    if (b.dataset.vcgo === 'csv') { const qq = (v) => '"' + String(v ?? '').replace(/"/g, '""') + '"'; download(['Étape;Type;Élément;Référence;Comparaison;Gravité', ...results.flatMap(r => r.diffs.length ? r.diffs.map(d => [r.path, d.type, d.element, d.ref, d.cmp, d.gravite]) : [[r.path, '', 'identique', '', '', '']])].map(l => (Array.isArray(l) ? l : [l]).map(qq).join(';')).join('\n'), 'comparaison-versions-' + new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-') + '.csv', 'text/csv'); return; }
    const c = await read();
    if (b.dataset.vcgo === 'delref') { const caps = await vcSnaps(); await vcSnapsSet(caps.filter(x => !(x.kind === 'scenario' && x.scenarioId === c.scn && x.ref))); await showRef(); st('🗑 Référence supprimée.'); return; }
    if (!c.types.length) { st('⚠ Coche au moins un réglage de comparaison.'); return; }
    results = []; q('[data-vcout]').innerHTML = '';
    await vcRunScenario(c, b.dataset.vcgo === 'scncmp', card, st, results);
    card._results = results; q('[data-vcgo=csv]').disabled = !results.length; await showRef();
  });
}

/** Exécute un scénario sauvegardé en capturant l'état de la page après chaque étape. Référence : enregistre. Comparer : relance et compare à la référence. */
async function vcRunScenario(c, compare, card, st, results) {
  const q = (s) => card.querySelector(s);
  const sc = await getScenario(c.scn); if (!sc) { st('⚠ Choisis un scénario sauvegardé.'); return; }
  if (typeof run !== 'undefined' && run) { st('⚠ Une exécution est déjà en cours.'); return; }
  const ref = (await vcSnaps()).filter(x => x.kind === 'scenario' && x.scenarioId === sc.id && x.ref).pop();
  if (compare && !ref) { st('⚠ Aucune référence pour ce scénario : lance d’abord « Exécuter et définir comme référence ».'); return; }
  // Cas générés (texte, vidéo, enregistrement) encore en brouillon : sans validation, la référence n'exécuterait rien
  const playable = (sc.suite.testCases || []).filter(t => t.automatable !== false);
  if (playable.length && !playable.some(t => t.status === 'validated')) {
    if (!(await panelConfirm(`Les ${playable.length} cas du scénario « ${sc.name} » ne sont pas encore validés.\nLes valider pour ${compare ? 'la comparaison' : 'la référence'} ? (une nouvelle version du scénario est enregistrée)`, { ok: 'Valider et continuer' }))) { st('⚠ Valide d’abord les cas (✅ dans l’éditeur), puis relance.'); return; }
    const now = new Date().toISOString();
    const suite = JSON.parse(JSON.stringify(sc.suite)); suite.testCases.forEach(t => { if (t.automatable !== false) { t.status = 'validated'; t.validatedAt = t.validatedAt || now; } });
    await saveScenario({ id: sc.id, suite, agentId: sc.agentId });
    return vcRunScenario(c, compare, card, st, results);
  }
  const prec = figmaPrecisionOf((await getFigmaConfig()).precision), steps = {};
  document.querySelectorAll('[data-vcgo]').forEach(x => { x.disabled = true; });
  st(`⏳ Exécution du scénario « ${sc.name} » ${compare ? '(comparaison)' : '(référence)'}… la barre d’exécution reste disponible (pause, passer, stop).`);
  execSnapHook = async ({ plan, step, i, tab, status }) => {
    const [r] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: vcSnapshot });
    if (!r || !r.result) return;
    const key = `${plan.title.split(' — ')[0]} · étape ${i + 1}`;
    steps[key] = { ...vcLite(r.result), stepLabel: String(step.action || step.label || '').slice(0, 90), status };
  };
  let camp = null;
  try { camp = await replayScenario(sc, 'comparaison'); } catch (err) { st('❌ ' + err.message); }
  execSnapHook = null;
  const n = Object.keys(steps).length;
  if (n && !compare) {
    const list = (await vcSnaps()).filter(x => !(x.kind === 'scenario' && x.scenarioId === sc.id));
    list.push({ id: 'VS-' + Date.now().toString(36), kind: 'scenario', scenarioId: sc.id, scenarioVersion: sc.version || 1, label: `${sc.name} v${sc.version || 1}`, ref: true, at: new Date().toISOString(), pages: steps });
    await vcSnapsSet(list);
    st(`⭐ Référence enregistrée : ${n} étape(s) capturée(s). Après la nouvelle version, clique sur « Comparer ».`);
  } else if (n) {
    Object.keys(ref.pages).forEach(k => {
      const a = ref.pages[k], b = steps[k];
      const r = { path: `${k} — ${a.stepLabel || ''}`, diffs: [], note: '', refUrl: a.url || '', cmpUrl: (b && b.url) || '', error: false };
      if (!b) r.diffs.push({ type: 'structure', element: 'Étape', ref: 'exécutée', cmp: 'non exécutée', gravite: 'Majeure' });
      else {
        if (a.status !== b.status) r.diffs.push({ type: 'structure', element: 'Résultat de l’étape', ref: a.status, cmp: b.status, gravite: b.status === 'fail' ? 'Critique' : 'Majeure' });
        if (a.path !== b.path) r.diffs.push({ type: 'structure', element: 'Page atteinte', ref: a.path, cmp: b.path, gravite: 'Majeure' });
        r.diffs = r.diffs.concat(vcDiff(a, b, c.types, prec));
      }
      results.push(r);
    });
    vcRender(q('[data-vcout]'), results);
    st(`✔ Scénario comparé à la référence du ${new Date(ref.at).toLocaleString((self.qaLoc ? self.qaLoc() : 'fr-FR'))} : ${results.length} étape(s), ${results.reduce((s, r) => s + r.diffs.length, 0)} écart(s).`);
  } else if (!camp) st('⚠ Aucune étape exécutée : rien n’a été capturé.');
  document.querySelectorAll('[data-vcgo]').forEach(x => { x.disabled = false; }); q('[data-vcgo=csv]').disabled = !results.length;
}

function vcRender(out, results) {
  const col = { Critique: '#e31e24', Majeure: '#d97706', Mineure: '#2563eb', Info: '#6b6b6b' };
  out.innerHTML = results.map((r, i) => `<details ${r.diffs.length && i < 3 ? 'open' : ''} style="border:1px solid var(--bd);border-radius:8px;padding:5px 8px;margin:5px 0">
    <summary style="cursor:pointer"><b>${esc(r.path)}</b> — ${r.error ? '⚠ ' + esc(r.note) : r.diffs.length ? `🔴 ${r.diffs.length} écart(s)` : '✅ identique'}</summary>
    ${r.diffs.length ? `<table class="ihm"><thead><tr><th></th><th>Type</th><th>Élément</th><th>Repère</th><th>À comparer</th></tr></thead><tbody>${r.diffs.map((d, j) => `<tr><td><input type="checkbox" data-vcck="${i}:${j}"></td><td style="color:${col[d.gravite]};font-weight:600">${esc(d.type)}</td><td>${esc(d.element)}</td><td>${esc(d.ref)}</td><td>${esc(d.cmp)}</td></tr>`).join('')}</tbody></table>
    <div class="acts"><button data-vcbug="${i}">🐞 Créer les bugs cochés de cette page</button></div>` : ''}
    ${r.refUrl ? `<div class="meta"><a href="${esc(r.refUrl)}" target="_blank" rel="noopener">repère</a>${r.cmpUrl ? ` · <a href="${esc(r.cmpUrl)}" target="_blank" rel="noopener">à comparer</a>` : ''}</div>` : ''}</details>`).join('');
  out.querySelectorAll('[data-vcbug]').forEach(btn => { btn.onclick = async () => {
    const i = +btn.dataset.vcbug, r = results[i]; btn.disabled = true; let n = 0, d = 0;
    try {
      for (const cb of out.querySelectorAll(`[data-vcck^="${i}:"]:checked`)) {
        const df = r.diffs[+cb.dataset.vcck.split(':')[1]];
        const res = await createA11yDefect({ type: 'Comparaison de versions', titre: `[QA][VERSION] ${df.type} — ${df.element} — ${r.path}`.slice(0, 160), gravite: df.gravite || 'Mineure', preconditions: '', repro: `1. Ouvrir ${r.refUrl} (version repère)\n2. Ouvrir ${r.cmpUrl} (version à comparer)\n3. Comparer : ${df.type} — ${df.element}`, attendu: `Identique à la version repère : ${df.ref}`, obtenu: `Version à comparer : ${df.cmp}`, url: r.cmpUrl, preuves: [`Page ${r.path}`], screenshot: null, etape: 0, env: { date: new Date().toLocaleString((self.qaLoc ? self.qaLoc() : 'fr-FR')), navigateur: 'Chrome', os: navigator.platform || '', resolution: '', compte: 'n/a', url: r.cmpUrl } });
        res.dup ? d++ : n++;
      }
      btn.textContent = n || d ? `✔ ${n} bug(s) créé(s)${d ? ' · ' + d + ' déjà existant(s)' : ''}` : 'Coche d’abord des écarts'; if (!n && !d) btn.disabled = false;
    } catch (err) { btn.disabled = false; add('err', 'Création du bug impossible : ' + err.message); }
  }; });
}

const _verBtn = document.getElementById('modeVer');
if (_verBtn) { _verBtn.onclick = () => openVersionCard(); moduleOn('ver').then(on => { if (!on) _verBtn.style.display = 'none'; }); }
