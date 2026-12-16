// 🎯 Audit d'accessibilité ciblé : un bloc de la page (sélecteur CSS, ou clic sur la page) et un critère précis
// (cases à cocher = règles axe-core ; zone de saisie = règle axe, ou consigne libre vérifiée par l'IA sur le code du bloc).
const A11Y_CRITERIA = {
  contrast: { l: '🎨 Contrastes des textes', rules: ['color-contrast', 'link-in-text-block'] },
  alt: { l: '🖼 Alternatives textuelles des images', rules: ['image-alt', 'input-image-alt', 'role-img-alt', 'svg-img-alt', 'area-alt', 'object-alt', 'image-redundant-alt'] },
  forms: { l: '📝 Libellés des champs de formulaire', rules: ['label', 'select-name', 'form-field-multiple-labels', 'autocomplete-valid', 'label-title-only'] },
  names: { l: '🔗 Noms des liens et des boutons', rules: ['link-name', 'button-name', 'aria-command-name', 'identical-links-same-purpose'] },
  headings: { l: '🔠 Titres et structure', rules: ['heading-order', 'empty-heading', 'page-has-heading-one', 'list', 'listitem', 'definition-list'] },
  keyboard: { l: '⌨ Clavier et focus', rules: ['tabindex', 'scrollable-region-focusable', 'focus-order-semantics', 'nested-interactive', 'skip-link', 'bypass'] },
  aria: { l: '♿ ARIA (rôles, états, attributs)', rules: ['aria-allowed-attr', 'aria-required-attr', 'aria-valid-attr', 'aria-valid-attr-value', 'aria-roles', 'aria-hidden-focus', 'aria-required-children', 'aria-required-parent'] },
  target: { l: '👆 Taille des zones cliquables', rules: ['target-size'] },
  tables: { l: '▦ Tableaux', rules: ['td-headers-attr', 'th-has-data-cells', 'table-duplicate-name', 'scope-attr-valid'] }
};
/** Règles retenues : cases cochées + identifiants de règles axe saisis. Le reste de la saisie est une consigne libre (IA). */
function a11yFocusPlan(c) {
  const rules = new Set(), freeParts = [], unknown = [];
  (c.criteria || []).forEach(k => (A11Y_CRITERIA[k] ? A11Y_CRITERIA[k].rules : []).forEach(r => rules.add(r)));
  String(c.critFree || '').split(/[\n;]+/).map(x => x.trim()).filter(Boolean).forEach(part => {
    const ids = part.split(/[\s,]+/).filter(Boolean);
    if (ids.length && ids.every(t => /^[a-z0-9]+(-[a-z0-9]+)+$|^(tabindex|label|list|listitem|region|bypass|marquee|blink|dlitem|meta-refresh)$/.test(t))) ids.forEach(t => { if (AXE_FR[t]) rules.add(t); else unknown.push(t); });
    else freeParts.push(part);
  });
  return { rules: [...rules], free: freeParts, unknown };
}
/** Vérifie que le bloc existe dans l'onglet ; retourne { found, count, html, text }. */
async function a11yBlockProbe(tabId, selector, withHtml) {
  const [r] = await chrome.scripting.executeScript({ target: { tabId }, args: [selector, !!withHtml], func: (sel, h) => {
    try { const els = document.querySelectorAll(sel); if (!els.length) return { found: false, count: 0 };
      const el = els[0]; const o = { found: true, count: els.length };
      if (h) { const c = el.cloneNode(true); c.querySelectorAll('script,style,svg,noscript').forEach(x => x.remove()); o.html = c.outerHTML.replace(/\s+/g, ' ').slice(0, 6000); o.text = (el.innerText || '').replace(/\s+/g, ' ').slice(0, 800); }
      return o; } catch (e) { return { found: false, error: String(e.message || e) }; } } });
  return (r && r.result) || { found: false };
}
/** Clic sur la page pour choisir le bloc (Échap ou 60 s : annulé). Retourne un sélecteur CSS ou ''. */
async function a11yPickBlock(tabId) {
  const [r] = await chrome.scripting.executeScript({ target: { tabId }, func: () => new Promise((resolve) => {
    const box = document.createElement('div'); box.style.cssText = 'position:fixed;z-index:2147483647;pointer-events:none;border:2px solid #7c3aed;background:rgba(124,58,237,.15);display:none';
    const tip = document.createElement('div'); tip.style.cssText = 'position:fixed;z-index:2147483647;top:8px;left:50%;transform:translateX(-50%);background:#1e1b4b;color:#fff;font:13px system-ui;padding:6px 12px;border-radius:8px'; tip.textContent = '🎯 Clique sur le bloc à auditer (Échap = annuler)';
    document.documentElement.append(box, tip);
    const sel = (el) => { if (el.id && document.querySelectorAll('#' + CSS.escape(el.id)).length === 1) return '#' + CSS.escape(el.id); const parts = []; let n = el;
      while (n && n.nodeType === 1 && n !== document.body && parts.length < 5) { let s = n.tagName.toLowerCase(); if (n.id && document.querySelectorAll('#' + CSS.escape(n.id)).length === 1) { parts.unshift('#' + CSS.escape(n.id)); break; }
        const cl = [...n.classList].filter(c => !/^\d|[:\[\]]/.test(c)).slice(0, 2); if (cl.length) s += '.' + cl.map(c => CSS.escape(c)).join('.');
        const sib = n.parentElement && [...n.parentElement.children].filter(x => x.tagName === n.tagName); if (sib && sib.length > 1) s += `:nth-of-type(${sib.indexOf(n) + 1})`; parts.unshift(s); n = n.parentElement; }
      return parts.join(' > '); };
    const over = (e) => { const el = e.target; if (!el || el === box || el === tip) return; const b = el.getBoundingClientRect(); box.style.display = 'block'; box.style.left = b.left + 'px'; box.style.top = b.top + 'px'; box.style.width = b.width + 'px'; box.style.height = b.height + 'px'; };
    const done = (v) => { document.removeEventListener('mouseover', over, true); document.removeEventListener('click', click, true); document.removeEventListener('keydown', key, true); box.remove(); tip.remove(); clearTimeout(t); resolve(v); };
    const click = (e) => { e.preventDefault(); e.stopPropagation(); done(sel(e.target)); };
    const key = (e) => { if (e.key === 'Escape') done(''); };
    const t = setTimeout(() => done(''), 60000);
    document.addEventListener('mouseover', over, true); document.addEventListener('click', click, true); document.addEventListener('keydown', key, true);
  }) });
  return (r && r.result) || '';
}
/** Critère saisi librement : l'IA lit le code du bloc et rend un avis (estimation, à confirmer). */
async function a11yFreeCheck(tabId, selector, consigne) {
  const b = await a11yBlockProbe(tabId, selector || 'body', true);
  if (!b.found) throw new Error('Bloc introuvable : ' + (selector || 'body'));
  const raw = await callLLM('Tu es expert accessibilité numérique (WCAG 2.2, RGAA 4.1). On te donne le code HTML d’un bloc de page et UN critère à vérifier. Réponds UNIQUEMENT en JSON : {"verdict":"conforme|non conforme|indéterminé","constats":[{"element":"balise ou texte repéré","probleme":"…","correction":"…"}],"limites":"ce qu’on ne peut pas voir dans le code seul"}. Ne juge que le critère demandé, uniquement d’après le code fourni, sans inventer d’élément absent.',
    [{ role: 'user', content: `Critère à vérifier : ${consigne}\nBloc : ${selector || 'body'}\nTexte visible : ${b.text}\nHTML :\n${b.html}` }], { maxTokens: 1200 });
  const j = parseJSON(raw);
  return { verdict: j.verdict || 'indéterminé', constats: Array.isArray(j.constats) ? j.constats.slice(0, 12) : [], limites: j.limites || '' };
}
function a11yFreeCheckHtml(consigne, selector, r) {
  const col = r.verdict === 'conforme' ? '#15803d' : r.verdict === 'non conforme' ? '#b91c1c' : '#a16207';
  return `<b>🎯 Critère saisi :</b> ${esc(consigne)}<div class="meta">Bloc : <code>${esc(selector || 'page entière')}</code> — estimation de l’IA d’après le code du bloc, à confirmer à la main.</div>
    <div style="margin:4px 0"><b style="color:${col}">${esc(r.verdict)}</b></div>${r.constats.length ? '<ul>' + r.constats.map(c => `<li><b>${esc(c.element || '')}</b> — ${esc(c.probleme || '')}${c.correction ? '<br><span class="meta">➜ ' + esc(c.correction) + '</span>' : ''}</li>`).join('') + '</ul>' : ''}${r.limites ? `<div class="meta">Limites : ${esc(r.limites)}</div>` : ''}`;
}

/** Attendu proposé avant exécution (modifiable) d'après le bloc, les critères et le seuil. */
function a11yExpectedText(c) {
  const p = a11yFocusPlan(c), crit = [...(c.criteria || []).map(k => A11Y_CRITERIA[k] && A11Y_CRITERIA[k].l.replace(/^\S+\s/, '')), ...p.free].filter(Boolean);
  const th = { critical: 'critique', serious: 'grave', moderate: 'modéré', minor: 'mineur' }[c.impactMin || 'serious'] || 'grave';
  return `Sur ${c.focus ? 'le bloc « ' + c.focus + ' »' : 'la page entière'}${crit.length ? ', critère(s) : ' + crit.join(' ; ') : ''} : aucune violation d’impact ${th} ou plus${p.free.length ? ', et avis de l’IA « conforme » pour la consigne saisie' : ''}.`;
}
/** Capture du bloc (preuve) : fait défiler jusqu'au bloc, capture l'onglet visible puis découpe. Retourne une image JPEG (data URL) ou null. */
async function a11yBlockShot(tab, selector) {
  try {
    try { await chrome.tabs.update(tab.id, { active: true }); } catch (_) { /* déjà actif */ }
    const [r] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, args: [selector || 'body'], func: (sel) => { const el = document.querySelector(sel); if (!el) return null; el.scrollIntoView({ block: 'center', inline: 'nearest' }); const b = el.getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height, dpr: window.devicePixelRatio || 1, vw: innerWidth, vh: innerHeight }; } });
    const m = r && r.result; if (!m) return null;
    await new Promise(res => setTimeout(res, 350));
    const full = await chrome.tabs.captureVisibleTab(tab.windowId, { format: 'png' });
    const bmp = await createImageBitmap(await (await fetch(full)).blob());
    const sx = Math.max(0, Math.round(m.x * m.dpr)), sy = Math.max(0, Math.round(m.y * m.dpr));
    const sw = Math.min(bmp.width - sx, Math.round(m.w * m.dpr)), sh = Math.min(bmp.height - sy, Math.round(m.h * m.dpr));
    if (sw < 4 || sh < 4) return null;
    const k = Math.min(1, 1100 / sw), cv = document.createElement('canvas'); cv.width = Math.round(sw * k); cv.height = Math.round(sh * k);
    cv.getContext('2d').drawImage(bmp, sx, sy, sw, sh, 0, 0, cv.width, cv.height);
    return cv.toDataURL('image/jpeg', 0.82);
  } catch (_) { return null; }
}
/** Rapport HTML autonome : attendu, verdict, constats, capture du bloc et code HTML du bloc. */
function a11yProofReport(o) {
  const a = o.audit, vio = a ? a.violations : [];
  const rows = vio.map(v => `<section><h3>${esc(v.impact || '')} · ${esc(v.id)} <small>(${v.count} localisation(s))</small></h3><p>${esc(v.help || '')}</p>${(v.nodes || []).map(n => `<div class="n"><code>${esc(n.target || n.sel || '')}</code><pre>${esc(n.html || '')}</pre><small>${esc(n.summary || '')}</small></div>`).join('')}</section>`).join('') || '<p>Aucune violation détectée par le moteur d’audit sur le périmètre audité (le verdict peut dépendre aussi de l’avis de l’IA ci-dessous).</p>';
  const free = (o.free || []).map(f => `<section><h3>🎯 ${esc(f.consigne)} — ${esc(f.r.verdict)}</h3>${f.r.constats.map(c => `<p><b>${esc(c.element || '')}</b> — ${esc(c.probleme || '')} ➜ ${esc(c.correction || '')}</p>`).join('')}<small>Avis de l’IA d’après le code du bloc, à confirmer. ${esc(f.r.limites || '')}</small></section>`).join('');
  return `<!doctype html><html lang="fr"><meta charset="utf-8"><title>Preuve accessibilité</title><style>body{font:14px system-ui;max-width:900px;margin:20px auto;padding:0 12px}pre{background:#f4f4f5;padding:6px;overflow:auto;white-space:pre-wrap;word-break:break-all}.ok{color:#15803d}.ko{color:#b91c1c}img{max-width:100%;border:1px solid #ccc}table{border-collapse:collapse;width:100%}th,td{border:1px solid #ccc;padding:3px 5px;vertical-align:top;text-align:left}th{background:#f4f4f5}section{border-top:1px solid #ddd;margin-top:10px}.n{margin:6px 0}</style>
<h1>♿ Audit d’accessibilité ciblé</h1><p><b>Page :</b> ${esc(o.url)}<br><b>Bloc :</b> <code>${esc(o.focus || 'page entière')}</code><br><b>Date :</b> ${esc(new Date().toLocaleString('fr-FR'))}${a ? '<br><b>Niveau :</b> ' + esc(a.level) : ''}</p>
<h2>Attendu (validé avant exécution)</h2><p>${esc(o.expected)}</p><h2>Résultat : <span class="${o.met ? 'ok' : 'ko'}">${o.met ? '✅ attendu atteint' : '❌ attendu non atteint'}</span></h2><p class="${o.met ? 'ok' : 'ko'}">${o.met ? 'Aucune violation bloquante et avis conforme.' : '<b>Pourquoi :</b> ' + (o.why || []).map(esc).join(' ; ') + '.'}</p>${rows}${free}
${o.pt ? `<h2>📋 Tableau de preuve : HTML et CSS comparés à l’attendu</h2>${a11yProofTableHtml(o.pt, false)}` : ''}${o.shot ? `<h2>📸 Preuve : capture du bloc</h2><img alt="Capture du bloc audité" src="${o.shot}">` : ''}${o.html ? `<h2>🧾 Données : code HTML du bloc</h2><pre>${esc(o.html)}</pre>` : ''}</html>`;
}

/** Tableau de preuve : HTML + CSS utiles à l'accessibilité du bloc, comparés à l'attendu de chaque critère. Exécuté DANS la page. */
function __a11yProofInPage(sel, crits) {
  const root = document.querySelector(sel || 'body'); if (!root) return { rows: [], found: false };
  const all = (crits && crits.length) ? crits : ['contrast', 'alt', 'forms', 'names', 'headings', 'keyboard', 'aria', 'target', 'tables'];
  const on = (k) => all.includes(k), rows = []; const MAX = 160;
  const cs = (el) => getComputedStyle(el);
  const tag = (el) => { const a = [...el.attributes].filter(x => !/^(style|class|data-)/.test(x.name)).slice(0, 6).map(x => `${x.name}="${String(x.value).slice(0, 40)}"`).join(' '); return `<${el.tagName.toLowerCase()}${a ? ' ' + a : ''}>`; };
  const name = (el) => (el.getAttribute('aria-label') || (el.getAttribute('aria-labelledby') ? el.getAttribute('aria-labelledby').split(/\s+/).map(i => (document.getElementById(i) || {}).textContent || '').join(' ') : '') || (el.labels && el.labels[0] ? el.labels[0].textContent : '') || el.getAttribute('alt') || el.textContent || el.getAttribute('title') || el.getAttribute('placeholder') || '').replace(/\s+/g, ' ').trim();
  const vis = (el) => { const s = cs(el), b = el.getBoundingClientRect(); return s.display !== 'none' && s.visibility !== 'hidden' && b.width > 0 && b.height > 0; };
  const parse = (c) => { const m = String(c).match(/rgba?\(([^)]+)\)/); if (!m) return null; const p = m[1].split(/[,\s/]+/).filter(Boolean).map(Number); return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 }; };
  const lum = (c) => { const f = (v) => { v /= 255; return v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); }; return .2126 * f(c.r) + .7152 * f(c.g) + .0722 * f(c.b); };
  const bgOf = (el) => { for (let n = el; n && n.nodeType === 1; n = n.parentElement) { const s = cs(n); if (s.backgroundImage && s.backgroundImage !== 'none') return { img: true }; const c = parse(s.backgroundColor); if (c && c.a > 0.95) return { c }; } return { c: { r: 255, g: 255, b: 255, a: 1 }, assumed: true }; };
  const push = (crit, el, expected, found, css, v) => { if (rows.length < MAX) rows.push({ crit, el: tag(el), expected, found, css, verdict: v }); };
  const els = [root, ...root.querySelectorAll('*')].filter(e => !/^(SCRIPT|STYLE|NOSCRIPT|SVG|PATH|BR)$/i.test(e.tagName));
  let lastH = 0;
  const rules = []; try { for (const sh of document.styleSheets) { let rl; try { rl = sh.cssRules; } catch (_) { continue; } for (const r of rl) { if (r.style && r.selectorText) rules.push(r); } } } catch (_) { /* feuilles illisibles */ }
  const focusRemoved = (el) => { let removed = /outline\s*:\s*(none|0)/i.test(el.getAttribute('style') || ''), replaced = false;
    for (const r of rules) { const o = r.style.outline || r.style.outlineStyle || ''; const isFocus = /:focus/.test(r.selectorText); if (!/^(none|0)/i.test(String(o).trim()) && !(r.style.outlineStyle === 'none')) { if (isFocus && (r.style.boxShadow || r.style.borderColor || r.style.border)) { try { if (el.matches(r.selectorText.replace(/:focus(-visible|-within)?/g, ''))) replaced = true; } catch (_) { /* sélecteur non évaluable */ } } continue; }
      try { if (el.matches(r.selectorText.split(',').map(x => x.replace(/:focus(-visible|-within)?/g, '').trim() || '*').join(','))) removed = true; } catch (_) { /* sélecteur non évaluable */ } }
    return { removed, replaced }; };
  for (const el of els) {
    const t = el.tagName.toLowerCase(), v = vis(el), role = el.getAttribute('role');
    if (on('contrast') && v && [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())) {
      const s = cs(el), fg = parse(s.color), bg = bgOf(el), size = parseFloat(s.fontSize), bold = parseInt(s.fontWeight, 10) >= 700, big = size >= 24 || (bold && size >= 18.66), need = big ? 3 : 4.5;
      if (fg) { if (bg.img) push('Contraste', el, `ratio ≥ ${need}:1`, 'image ou dégradé en arrière-plan', `color:${s.color}; font-size:${s.fontSize}`, 'à vérifier');
        else { const a = fg.a < 1 ? { r: fg.r * fg.a + bg.c.r * (1 - fg.a), g: fg.g * fg.a + bg.c.g * (1 - fg.a), b: fg.b * fg.a + bg.c.b * (1 - fg.a) } : fg; const L1 = lum(a), L2 = lum(bg.c), ratio = (Math.max(L1, L2) + .05) / (Math.min(L1, L2) + .05);
          push('Contraste', el, `ratio ≥ ${need}:1`, `ratio ${ratio.toFixed(2)}:1${bg.assumed ? ' (fond blanc supposé)' : ''}`, `color:${s.color}; background:${bg.c.a < 1 ? 'transparent' : `rgb(${bg.c.r},${bg.c.g},${bg.c.b})`}; font-size:${s.fontSize}; font-weight:${s.fontWeight}`, ratio >= need ? 'ok' : 'ko'); } } }
    if (on('alt') && t === 'img') { const alt = el.getAttribute('alt'); const deco = role === 'presentation' || role === 'none';
      push('Image', el, 'alt renseigné (ou alt vide + role="presentation" si décorative)', alt === null ? 'attribut alt absent' : alt === '' ? (deco ? 'alt vide, décorative' : 'alt vide (décorative ?)') : `alt="${alt.slice(0, 50)}"`, `display:${cs(el).display}`, alt === null ? 'ko' : alt === '' && !deco ? 'à vérifier' : 'ok'); }
    if (on('forms') && /^(input|select|textarea)$/.test(t) && !/^(hidden|submit|button|image|reset)$/.test(el.type || '')) { const n = name(el), has = !!(el.getAttribute('aria-label') || el.getAttribute('aria-labelledby') || (el.labels && el.labels.length)), onlyPh = !has && !!el.getAttribute('placeholder');
      push('Champ', el, 'libellé associé (label, aria-label ou aria-labelledby)', has ? `libellé : « ${n.slice(0, 50)} »` : onlyPh ? 'placeholder seul' : 'aucun libellé', `outline:${cs(el).outlineStyle}`, has ? 'ok' : 'ko'); }
    if (on('names') && (/^(a|button)$/.test(t) || role === 'button' || role === 'link')) { const n = name(el); push(t === 'a' || role === 'link' ? 'Lien' : 'Bouton', el, 'nom accessible non vide', n ? `« ${n.slice(0, 60)} »` : 'nom vide', `display:${cs(el).display}`, !v ? 'à vérifier' : n ? (/^(cliquez ici|ici|lire la suite|en savoir plus|plus)$/i.test(n) ? 'à vérifier' : 'ok') : 'ko'); }
    if (on('headings') && /^h[1-6]$/.test(t)) { const lv = +t[1], txt = el.textContent.trim(); const jump = lastH && lv > lastH + 1; push('Titre', el, lastH ? `niveau ≤ h${lastH + 1}` : 'titre non vide', `${t}${txt ? ' « ' + txt.slice(0, 40) + ' »' : ' vide'}`, `font-size:${cs(el).fontSize}`, !txt || jump ? 'ko' : 'ok'); lastH = lv; }
    if (on('keyboard') && (/^(a|button|input|select|textarea)$/.test(t) || el.hasAttribute('tabindex') || role === 'button' || role === 'link') && v) {
      const ti = el.getAttribute('tabindex'); const rm = focusRemoved(el), ring = !rm.removed || rm.replaced; const ol = `outline:${rm.removed ? (rm.replaced ? 'supprimé, remplacé (ombre/bordure)' : 'supprimé (outline:none)') : 'natif du navigateur'}`;
      push('Clavier', el, 'focus visible (outline non supprimé ou remplacé), tabindex ≤ 0', `tabindex=${ti === null ? 'défaut' : ti}; ${ring ? 'indicateur de focus présent' : 'indicateur de focus supprimé'}`, ol, (ti !== null && +ti > 0) || !ring ? 'ko' : 'ok'); }
    if (on('aria')) { const hid = el.getAttribute('aria-hidden') === 'true'; if (role || [...el.attributes].some(a => /^aria-/.test(a.name))) { const foc = hid && (/^(a|button|input|select|textarea)$/.test(t) || el.hasAttribute('tabindex')); const bad = foc || (role && !/^(alert|alertdialog|application|article|banner|button|cell|checkbox|columnheader|combobox|complementary|contentinfo|definition|dialog|directory|document|feed|figure|form|grid|gridcell|group|heading|img|link|list|listbox|listitem|log|main|marquee|math|menu|menubar|menuitem|menuitemcheckbox|menuitemradio|navigation|none|note|option|presentation|progressbar|radio|radiogroup|region|row|rowgroup|rowheader|scrollbar|search|searchbox|separator|slider|spinbutton|status|switch|tab|table|tablist|tabpanel|term|textbox|timer|toolbar|tooltip|tree|treegrid|treeitem)$/.test(role));
        push('ARIA', el, 'rôle valide ; aucun élément focalisable en aria-hidden', [role && `role="${role}"`, ...[...el.attributes].filter(a => /^aria-/.test(a.name)).slice(0, 3).map(a => `${a.name}="${String(a.value).slice(0, 25)}"`)].filter(Boolean).join(' '), `display:${cs(el).display}`, bad ? 'ko' : 'ok'); } }
    if (on('target') && v && (/^(a|button)$/.test(t) || /^(button|submit|checkbox|radio)$/.test(el.type || '') || role === 'button') ) { const b = el.getBoundingClientRect(), ok = b.width >= 24 && b.height >= 24; push('Zone cliquable', el, '≥ 24 × 24 px (WCAG 2.2)', `${Math.round(b.width)} × ${Math.round(b.height)} px`, `padding:${cs(el).padding}`, ok ? 'ok' : 'ko'); }
    if (on('tables') && t === 'table') { const th = el.querySelectorAll('th').length, cap = !!el.querySelector('caption') || !!el.getAttribute('aria-label'); push('Tableau', el, 'en-têtes <th> et intitulé (caption ou aria-label)', `${th} en-tête(s) ; ${cap ? 'intitulé présent' : 'sans intitulé'}`, `border-collapse:${cs(el).borderCollapse}`, th && cap ? 'ok' : th ? 'à vérifier' : 'ko'); }
  }
  return { rows, found: true, truncated: rows.length >= MAX };
}
async function a11yProofTable(tabId, selector, criteria) {
  const [r] = await chrome.scripting.executeScript({ target: { tabId }, args: [selector || 'body', criteria || []], func: __a11yProofInPage });
  return (r && r.result) || { rows: [], found: false };
}
function a11yProofTableHtml(pt, inline) {
  const col = { ok: '#15803d', ko: '#b91c1c', 'à vérifier': '#a16207' }, ic = { ok: '✅', ko: '❌', 'à vérifier': '⚠' };
  const n = (v) => pt.rows.filter(r => r.verdict === v).length;
  const th = inline ? 'style="border:1px solid #ccc;padding:2px 4px;text-align:left;background:#f4f4f5"' : '', td = inline ? 'style="border:1px solid #ccc;padding:2px 4px;vertical-align:top"' : '';
  return `<div class="meta"><b>${pt.rows.length}</b> contrôle(s) : ✅ ${n('ok')} · ❌ ${n('ko')} · ⚠ ${n('à vérifier')}${pt.truncated ? ' (liste tronquée à 160)' : ''}</div><div style="overflow:auto;max-height:${inline ? '260px' : 'none'}"><table style="border-collapse:collapse;font-size:${inline ? '11px' : '12px'};width:100%"><tr><th ${th}>Critère</th><th ${th}>Élément (HTML)</th><th ${th}>Attendu</th><th ${th}>Constaté (HTML)</th><th ${th}>CSS constaté</th><th ${th}>Verdict</th></tr>${pt.rows.map(r => `<tr><td ${td}>${esc(r.crit)}</td><td ${td}><code>${esc(r.el)}</code></td><td ${td}>${esc(r.expected)}</td><td ${td}>${esc(r.found)}</td><td ${td}><code>${esc(r.css)}</code></td><td ${td} ><b style="color:${col[r.verdict]}">${ic[r.verdict]} ${esc(r.verdict)}</b></td></tr>`).join('')}</table></div>`;
}

/** Sélecteur du bloc parent du premier élément correspondant (« ▲ Élargir »), ou '' si on est déjà en haut de la page. */
async function a11yParentSelector(tabId, selector) {
  const [r] = await chrome.scripting.executeScript({ target: { tabId }, args: [selector], func: (s) => {
    try { const el = document.querySelector(s), p = el && el.parentElement; if (!p || p === document.body || p === document.documentElement) return '';
      const parts = []; let n = p;
      while (n && n.nodeType === 1 && n !== document.body && parts.length < 5) { let t = n.tagName.toLowerCase(); if (n.id && document.querySelectorAll('#' + CSS.escape(n.id)).length === 1) { parts.unshift('#' + CSS.escape(n.id)); break; }
        const cl = [...n.classList].filter(c => !/^\d|[:\[\]]/.test(c)).slice(0, 2); if (cl.length) t += '.' + cl.map(c => CSS.escape(c)).join('.');
        const sib = n.parentElement && [...n.parentElement.children].filter(x => x.tagName === n.tagName); if (sib && sib.length > 1) t += `:nth-of-type(${sib.indexOf(n) + 1})`; parts.unshift(t); n = n.parentElement; }
      return parts.join(' > '); } catch (_) { return ''; } } });
  return (r && r.result) || '';
}
