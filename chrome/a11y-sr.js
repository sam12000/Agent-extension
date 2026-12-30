// ⌨ Navigation au clavier et 🔊 parcours lecteur d'écran du SITE TESTÉ (compléments de l'audit axe-core).
//  - clavier : ordre de tabulation simulé (focus programmatique, sans clic ni frappe), focus visible, éléments non atteignables…
//  - lecteur d'écran : transcription de ce qu'annoncerait un lecteur (rôle, nom, état), contrôle des noms ambigus, écoute vocale dans le panneau.
// Chargé après a11y.js (fonctions globales). Réglages : Options → ♿ Accessibilité (keyboard, reader).

Object.assign(AXE_FR, {
  'qa-kbd-inaccessible': 'Des éléments cliquables ne sont pas atteignables au clavier (ni lien, ni bouton, ni tabindex)',
  'qa-kbd-focus-invisible': 'Le focus clavier n’est pas visible sur ces éléments',
  'qa-kbd-hors-ecran': 'Le focus clavier arrive sur un élément placé hors de l’écran',
  'qa-kbd-ordre-visuel': 'L’ordre de tabulation saute en arrière dans la page (à vérifier)',
  'qa-kbd-modale-vide': 'Une boîte de dialogue ouverte ne contient aucun élément atteignable au clavier',
  'qa-sr-lien-generique': 'Libellés génériques (« en savoir plus », « ici »…) : un lecteur d’écran ne sait pas où ils mènent',
  'qa-sr-noms-identiques': 'Plusieurs liens ou boutons ont exactement le même nom sans contexte (à vérifier)',
  'qa-sr-alt-fichier': 'Texte alternatif inutile : nom de fichier ou texte trop long',
  'qa-sr-icone-seule': 'Boutons ou liens dont le nom n’est qu’un symbole : le lecteur d’écran ne peut pas l’annoncer clairement',
  'qa-sr-ordre-css': 'L’ordre visuel (CSS) peut différer de l’ordre de lecture (à vérifier)',
  'qa-sr-zone-vive-absente': 'Aucune zone d’annonce dynamique (aria-live, role=status ou alert) : les mises à jour ne seront pas annoncées (à vérifier)'
});
/** Exécutée DANS la page : test clavier + transcription lecteur d'écran. Retourne { violations, kbd, reader, transcript }. */
function __a11yKbdSrInPage(opts) {
  try {
    const out = { violations: [], kbd: null, reader: null, transcript: [] };
    const WC = { 'qa-kbd-inaccessible': ['wcag211'], 'qa-kbd-focus-invisible': ['wcag247'], 'qa-kbd-hors-ecran': ['wcag247', 'wcag243'], 'qa-kbd-ordre-visuel': ['wcag243'], 'qa-kbd-modale-vide': ['wcag211', 'wcag212'],
      'qa-sr-lien-generique': ['wcag244'], 'qa-sr-noms-identiques': ['wcag244', 'wcag246'], 'qa-sr-alt-fichier': ['wcag111'], 'qa-sr-icone-seule': ['wcag412', 'wcag244'], 'qa-sr-ordre-css': ['wcag132'], 'qa-sr-zone-vive-absente': ['wcag413'] };
    const URLS = { wcag211: '2.1.1', wcag212: '2.1.2', wcag243: '2.4.3', wcag244: '2.4.4', wcag246: '2.4.6', wcag247: '2.4.7', wcag111: '1.1.1', wcag132: '1.3.2', wcag412: '4.1.2', wcag413: '4.1.3' };
    const SLUG = { '2.1.1': 'keyboard', '2.1.2': 'no-keyboard-trap', '2.4.3': 'focus-order', '2.4.4': 'link-purpose-in-context', '2.4.6': 'headings-and-labels', '2.4.7': 'focus-visible', '1.1.1': 'non-text-content', '1.3.2': 'meaningful-sequence', '4.1.2': 'name-role-value', '4.1.3': 'status-messages' };
    const vis = (el) => { try { if (el.checkVisibility && !el.checkVisibility({ visibilityProperty: true })) return false; } catch (_) { /* ancien navigateur */ } const s = getComputedStyle(el); if (s.display === 'none' || s.visibility === 'hidden') return false; const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
    const hiddenTree = (el) => !!el.closest('[aria-hidden="true"],[hidden],[inert]');
    const esc = (s) => (window.CSS && CSS.escape) ? CSS.escape(s) : String(s).replace(/[^\w-]/g, '\\$&');
    const cssPath = (el) => {
      if (el.id && document.querySelectorAll('#' + esc(el.id)).length === 1) return '#' + esc(el.id);
      const parts = []; let n = el;
      while (n && n.nodeType === 1 && n !== document.documentElement && parts.length < 6) {
        let p = n.tagName.toLowerCase();
        if (n.id && document.querySelectorAll('#' + esc(n.id)).length === 1) { parts.unshift('#' + esc(n.id)); break; }
        const sib = n.parentElement ? [...n.parentElement.children].filter(c => c.tagName === n.tagName) : [];
        if (sib.length > 1) p += ':nth-of-type(' + (sib.indexOf(n) + 1) + ')';
        parts.unshift(p); n = n.parentElement;
      }
      return parts.join(' > ');
    };
    const rectOf = (el) => { const b = el.getBoundingClientRect(); return { x: Math.round(b.left + scrollX), y: Math.round(b.top + scrollY), w: Math.round(b.width), h: Math.round(b.height) }; };
    const node = (el, summary) => ({ target: cssPath(el), sel: cssPath(el), rect: rectOf(el), html: el.outerHTML.replace(/\s+/g, ' ').slice(0, 200), summary: String(summary || '').slice(0, 300) });
    const ours = (el) => !!el.closest('#__qa_a11y_global,#__qa_a11y_loc,#__qa_a11y_live,.__qa_a11y_box');
    const flagged = new Set();
    // ---- 🔎 Vérification anti faux positifs : chaque constat clavier / lecteur est recontrôlé avec une preuve plus forte avant d'être remonté ----
    out.verif = { checked: 0, dropped: [], kept: 0, unreadableSheets: 0, toCheck: [], double: { tested: 0, confirmed: 0, dropped: 0, undecided: 0 } };
    let __rules = null;
    const sheetRules = () => {
      if (__rules) return __rules; __rules = [];
      const walkR = (rules) => { for (const r of rules) { try { if (r.media && r.media.mediaText && !matchMedia(r.media.mediaText).matches) continue; } catch (_) { /* media illisible */ } if (r.selectorText) __rules.push(r); if (r.cssRules) walkR(r.cssRules); } };
      for (const sh of document.styleSheets) { try { walkR(sh.cssRules); } catch (_) { out.verif.unreadableSheets++; } }
      return __rules;
    };
    const NOOUT = (v) => /^\s*(none|0|0px)\b/i.test(v || '');
    /** Que disent les feuilles de style du site sur le focus de cet élément ? { removes: contour supprimé, replaces: style de remplacement déclaré } */
    const focusInfo = (el) => {
      let removes = false, replaces = false;
      for (const r of sheetRules()) {
        if (r.type !== 1 && !r.style) continue;
        for (const s0 of r.selectorText.split(',')) {
          const hasF = /:focus(-visible|-within)?\b/.test(s0);
          // indicateur porté par un élément LIÉ : « input:focus + span », « a:focus .icone », « button:focus > svg » → l'élément focalisé n'est pas « sans indication »
          if (hasF) { const mm = /([^\s>+~]*:focus(?:-visible|-within)?[^\s>+~]*)\s*[>+~\s]\s*[^\s>+~]/.exec(s0); if (mm) { let cb = mm[1].replace(/:focus-visible|:focus-within|:focus/g, '').trim() || '*'; let mt = false; try { mt = el.matches(cb); } catch (_) { mt = false; } const st0 = r.style; const real0 = ['outline', 'box-shadow', 'border', 'border-color', 'background', 'background-color', 'text-decoration', 'color', 'filter', 'transform'].some((pp) => { const vv = st0.getPropertyValue(pp); return vv && !/^(none|0|0px|initial|inherit|unset|transparent)$/i.test(vv.trim()); }); if (mt && real0) replaces = true; } }
          let base = s0.replace(/:focus-visible|:focus-within|:focus/g, '').trim(); if (!base || /[>+~]$/.test(base)) base += '*';
          let m = false; try { m = el.matches(base) || (/:focus-within/.test(s0) && !!el.closest(base)); } catch (_) { continue; }
          if (!m) continue;
          const st = r.style, g = (p) => st.getPropertyValue(p);
          const outDecl = g('outline'), outStyle = g('outline-style'), outW = g('outline-width');
          const outNone = (outDecl && NOOUT(outDecl)) || (outStyle && NOOUT(outStyle)) || (outW && NOOUT(outW));
          if (outNone && (hasF || /^(a|button|input|select|textarea|\*|\[[^\]]+\])?$/.test(base.replace(/[.#][\w-]+/g, '')))) removes = true;
          if (hasF) {
            const real = (p) => { const v = g(p); return v && !/^(none|0|0px|initial|inherit|unset|transparent)$/i.test(v.trim()); };
            if ((outDecl && !NOOUT(outDecl)) || (outStyle && !NOOUT(outStyle)) || real('box-shadow') || real('border') || real('border-color') || real('border-bottom') || real('background') || real('background-color') || real('text-decoration') || real('text-decoration-line') || real('color') || real('filter') || real('transform') || real('--tw-ring-shadow') || real('--tw-ring-color')) replaces = true;
          }
        }
      }
      return { removes, replaces };
    };
    const FPCHECK = {
      'qa-kbd-focus-invisible': (el) => {
        const f = focusInfo(el);
        if (f.replaces) return 'le site déclare un style de focus (:focus / :focus-visible / classe focus:) : faux positif écarté';
        if (!f.removes && !out.verif.unreadableSheets) return 'aucune règle du site ne supprime le contour : le navigateur affiche son anneau de focus au clavier (le focus par script ne le montre pas) : faux positif écarté';
        if (!f.removes) { out.verif.toCheck.push({ id: 'qa-kbd-focus-invisible', sel: cssPath(el), reason: 'des feuilles de style (CDN, autre domaine) sont illisibles : impossible de prouver que le contour est supprimé' }); return 'feuille de style illisible et aucune suppression du contour prouvée : non confirmé (à vérifier à la main), pas un constat'; }
        return '';
      },
      'qa-kbd-inaccessible': (el) => {
        const c = el.closest('[role=listbox],[role=menu],[role=menubar],[role=tablist],[role=radiogroup],[role=grid],[role=tree],[role=treegrid],[role=combobox]');
        if (c && (c.matches('[tabindex],[aria-activedescendant]') || c.querySelector('[tabindex="0"]'))) return 'composant à focus itinérant (le conteneur ou un enfant reçoit le focus, flèches du clavier) : faux positif écarté';
        if (el.tabIndex >= 0 || el.isContentEditable) return 'l’élément est en réalité atteignable (tabIndex ' + el.tabIndex + ') : faux positif écarté';
        if (el.closest('[disabled],fieldset[disabled],[inert]') || getComputedStyle(el).pointerEvents === 'none') return 'élément désactivé ou non cliquable (pointer-events: none) : faux positif écarté';
        if (el.matches('[aria-hidden=true],[aria-disabled=true]')) return 'élément masqué ou désactivé pour les technologies d’assistance : faux positif écarté';
        return '';
      },
      'qa-sr-icone-seule': (el) => (el.getAttribute('title') || (el.querySelector && el.querySelector('svg title,[aria-label],img[alt]:not([alt=""])'))) ? 'un nom accessible existe (title, svg title, aria-label interne ou alt) : faux positif écarté' : '',
      'qa-sr-lien-generique': (el) => (el.getAttribute('aria-labelledby') || el.getAttribute('title')) ? 'le lien a un nom ou une description complémentaire (aria-labelledby / title) : faux positif écarté' : ''
    };
    const add = (id, impact, help, els0, summary) => {
      let els = els0;
      if (FPCHECK[id]) {
        els = [];
        for (const e of els0) { out.verif.checked++; let why = ''; try { why = FPCHECK[id](e); } catch (_) { why = ''; } if (why) out.verif.dropped.push({ id, sel: cssPath(e), reason: why }); else { out.verif.kept++; els.push(e); } }
      }
      if (!els.length) return;
      els.forEach(e => flagged.add(e));
      const tags = WC[id] || [];
      const ref = URLS[tags[0]];
      out.violations.push({ id, impact, help, helpUrl: ref ? 'https://www.w3.org/WAI/WCAG22/Understanding/' + SLUG[ref] + '.html' : 'https://www.w3.org/WAI/WCAG22/quickref/', tags, count: els.length, nodes: els.slice(0, 12).map(e => node(e, typeof summary === 'function' ? summary(e) : summary)) });
    };
    const clip = (s, n) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, n);

    // ---------- Clavier ----------
    if (opts.keyboard) try {
      const FOC = 'a[href],area[href],button,input:not([type=hidden]),select,textarea,summary,iframe,[tabindex],[contenteditable=""],[contenteditable="true"],audio[controls],video[controls]';
      const all = [...document.querySelectorAll(FOC)].filter(el => !el.disabled && !el.closest('[inert]') && !ours(el) && parseInt(el.getAttribute('tabindex') ?? '0', 10) >= 0 && (el.tagName !== 'INPUT' || el.type !== 'hidden'));
      const pos = all.filter(e => parseInt(e.getAttribute('tabindex') || '0', 10) > 0).sort((a, b) => parseInt(a.getAttribute('tabindex'), 10) - parseInt(b.getAttribute('tabindex'), 10));
      const seq = [...pos, ...all.filter(e => !(parseInt(e.getAttribute('tabindex') || '0', 10) > 0))].filter(e => vis(e) || (getComputedStyle(e).visibility !== 'hidden' && getComputedStyle(e).display !== 'none'));
      const isFocusable = (e) => e.matches(FOC);
      // 1. cliquables non atteignables
      const INTER = '[onclick],[role=button],[role=link],[role=tab],[role=menuitem],[role=checkbox],[role=switch],[role=option],[role=radio]';
      const cand = [];
      let scanned = 0;
      for (const el of document.querySelectorAll('div,span,li,img,svg,i,p,td')) {
        if (++scanned > 4000) break;
        if (isFocusable(el) || (el.hasAttribute('tabindex') && parseInt(el.getAttribute('tabindex'), 10) >= 0) || hiddenTree(el) || ours(el) || !vis(el)) continue;
        if (el.closest('a[href],button,[tabindex],label')) continue;
        if (el.querySelector(FOC)) continue;
        const explicit = el.matches(INTER);
        if (!explicit) continue;                       // seuls les éléments déclarés cliquables (onclick, rôle) : pas d'heuristique sur le curseur
        cand.push(el);
      }
      add('qa-kbd-inaccessible', 'critical', 'Éléments cliquables non atteignables au clavier', cand, 'Ajouter un vrai <button>/<a href> ou tabindex="0" + gestion des touches Entrée et Espace.');
      // 2. focus visible + 3. hors écran
      const noVis = [], offscreen = []; const prevActive = document.activeElement; let tested = 0;
      // Instantané ÉLARGI : l'élément, ses pseudo-éléments, 3 ancêtres, ses frères, son libellé et ses 3 premiers enfants (l'indicateur de focus n'est pas toujours sur l'élément lui-même).
      const PSN = (s) => [s.outlineStyle, s.outlineWidth, s.outlineColor, s.boxShadow, s.borderTopColor, s.borderTopWidth, s.backgroundColor, s.textDecorationLine, s.color, s.transform, s.filter, s.opacity].join('|');
      const snapX = (el) => {
        const rr = el.getBoundingClientRect(); const parts = [snapOf(el) + '|' + Math.round(rr.left) + ',' + Math.round(rr.top) + ',' + Math.round(rr.width) + ',' + Math.round(rr.height), PSN(getComputedStyle(el, '::before')), PSN(getComputedStyle(el, '::after'))];
        let a = el.parentElement; for (let i = 0; i < 3 && a && a !== document.body; i++, a = a.parentElement) parts.push(PSN(getComputedStyle(a)));
        if (el.previousElementSibling) parts.push(PSN(getComputedStyle(el.previousElementSibling)));
        if (el.nextElementSibling) parts.push(PSN(getComputedStyle(el.nextElementSibling)));
        if (el.id) { const lb = document.querySelector('label[for="' + esc(el.id) + '"]'); if (lb) parts.push(PSN(getComputedStyle(lb))); }
        if (el.closest('label')) parts.push(PSN(getComputedStyle(el.closest('label'))));
        [...el.children].slice(0, 3).forEach((c) => parts.push(PSN(getComputedStyle(c))));
        return parts.join('#');
      };
      const snapOf = (el) => { const s = getComputedStyle(el); return [s.outlineStyle, s.outlineWidth, s.outlineColor, s.boxShadow, s.borderTopColor, s.borderTopWidth, s.backgroundColor, s.textDecorationLine, s.color, s.transform].join('|'); };
      // Modalité clavier simulée : beaucoup de sites n'affichent le focus qu'après une touche Tab (classes « user-is-tabbing », polyfill focus-visible) ; sans elle le test les accuse à tort.
      const asKeyboard = () => { try { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', code: 'Tab', keyCode: 9, which: 9, bubbles: true })); } catch (_) { /* événement non supporté */ } };
      const asMouse = () => { try { document.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })); } catch (_) { /* événement non supporté */ } };
      const measure = (el, kbd) => {   // { changed, ring } : le focus change-t-il quelque chose de visible ?
        if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
        if (kbd) asKeyboard(); else asMouse();
        void document.body.offsetHeight;
        const b = snapX(el); el.focus({ preventScroll: true }); void document.body.offsetHeight;
        const a = snapX(el); const st = getComputedStyle(el);
        return { changed: a !== b, ring: !(st.outlineStyle === 'none' || parseFloat(st.outlineWidth) === 0), ok: document.activeElement === el };
      };
      const wasChanged = new Set();
      const snap = (el) => { const s = getComputedStyle(el); return [s.outlineStyle, s.outlineWidth, s.outlineColor, s.boxShadow, s.borderTopColor, s.borderTopWidth, s.backgroundColor, s.textDecorationLine, s.color, s.transform].join('|'); };
      for (const el of seq.slice(0, 150)) {
        if (!vis(el) || el.tagName === 'IFRAME') continue;
        const inline = el.style.getPropertyValue('transition'), prio = el.style.getPropertyPriority('transition');
        try {
          el.style.setProperty('transition', 'none', 'important'); if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
          const before = snapX(el); el.focus({ preventScroll: true });
          if (document.activeElement !== el) continue;
          tested++;
          const after = snapX(el); const s = getComputedStyle(el);
          const noOutline = s.outlineStyle === 'none' || parseFloat(s.outlineWidth) === 0;
          if (before === after && noOutline) noVis.push(el);
          if (before !== after) wasChanged.add(el);
          const r = el.getBoundingClientRect();
          if (r.right + scrollX <= 0 || r.bottom + scrollY <= 0) offscreen.push(el);
        } catch (_) { /* élément non focalisable : ignoré */ }
        finally { if (inline) el.style.setProperty('transition', inline, prio); else el.style.removeProperty('transition'); try { el.blur(); } catch (_) { /* rien */ } }
      }
      // 🔎 DOUBLE VÉRIFICATION avant chaque constat de focus : (1) mesure élargie en modalité souris (ci-dessus), (2) même mesure répétée en modalité clavier simulée (Tab) + preuve dans les feuilles de style (add → FPCHECK).
      // Un constat n'est remonté que si les deux mesures ET les feuilles de style concordent.
      const confirmed = (list, label, extra) => list.filter((el) => {
        out.verif.double.tested++;
        try {
          if (wasChanged.has(el) && label === 'visible') { out.verif.double.dropped++; out.verif.dropped.push({ id: 'qa-kbd-focus-invisible', sel: cssPath(el), reason: 'un indicateur de focus existe sur un élément lié (parent, frère, libellé, pseudo-élément) : faux positif écarté' }); return false; }
          const m1 = measure(el, true); if (!m1.ok) { out.verif.double.undecided++; return false; }
          if (m1.changed || (label === 'visible' && m1.ring)) { out.verif.double.dropped++; out.verif.dropped.push({ id: extra, sel: cssPath(el), reason: 'le focus devient visible quand la navigation au clavier est simulée (touche Tab) : faux positif écarté' }); return false; }
          const m2 = measure(el, true); if (m2.changed !== m1.changed || m2.ring !== m1.ring) { out.verif.double.undecided++; out.verif.toCheck.push({ id: extra, sel: cssPath(el), reason: 'mesures instables (animation ou script) : non confirmé' }); return false; }
          out.verif.double.confirmed++; return true;
        } catch (_) { out.verif.double.undecided++; return false; } finally { try { el.blur(); } catch (_) { /* rien */ } }
      });
      const noVisOk = confirmed(noVis, 'visible', 'qa-kbd-focus-invisible');
      const offOk = offscreen.filter((el) => {
        out.verif.double.tested++;
        if (wasChanged.has(el)) { out.verif.double.dropped++; out.verif.dropped.push({ id: 'qa-kbd-hors-ecran', sel: cssPath(el), reason: 'le focus provoque un changement visible (ex. lien d’évitement qui apparaît) : faux positif écarté' }); return false; }
        const cs = getComputedStyle(el); const hiddenPattern = (parseFloat(cs.opacity) === 0 || /rect\(0/.test(cs.clip) || cs.clipPath !== 'none' || (el.offsetWidth <= 1 && el.offsetHeight <= 1)); const hasLabel = !!(el.labels && el.labels.length) || !!el.closest('label');
        if (hiddenPattern && hasLabel) { out.verif.double.dropped++; out.verif.dropped.push({ id: 'qa-kbd-hors-ecran', sel: cssPath(el), reason: 'champ masqué visuellement mais relié à un libellé visible (case ou bouton radio personnalisé) : faux positif écarté' }); return false; }
        try { el.focus({ preventScroll: true }); const r2 = el.getBoundingClientRect(); const still = r2.right + scrollX <= 0 || r2.bottom + scrollY <= 0; el.blur(); if (!still) { out.verif.double.dropped++; return false; } } catch (_) { return false; }
        out.verif.double.confirmed++; return true;
      });
      asMouse();
      try { if (prevActive && prevActive.focus && prevActive !== document.body) prevActive.focus({ preventScroll: true }); } catch (_) { /* rien */ }
      add('qa-kbd-focus-invisible', 'serious', 'Focus clavier invisible', noVisOk, 'Confirmé par double vérification : aucun changement visible (contour, ombre, bordure, fond) sur l’élément, ses pseudo-éléments, ses parents, ses frères ni son libellé, ni avec la navigation clavier simulée (Tab), et les feuilles de style du site suppriment bien le contour sans le remplacer.');
      add('qa-kbd-hors-ecran', 'serious', 'Focus hors écran', offOk, 'L’élément reçoit le focus mais se trouve à des coordonnées négatives de la page.');
      // 4. ordre de tabulation vs ordre visuel
      const jumps = []; let prevY = null, prevX = 0;
      for (const el of seq) {
        const s = getComputedStyle(el); if (s.position === 'fixed' || s.position === 'sticky') continue;
        const rb = el.getBoundingClientRect(); const y = rb.top + scrollY, x = rb.left + scrollX;
        // retour en haut = anomalie seulement si on reste dans la même colonne ; passer à la colonne de droite est normal (mise en page en colonnes)
        if (prevY !== null && y < prevY - 300 && !(x > prevX + 120)) jumps.push(el);
        prevY = y; prevX = x;
      }
      if (jumps.length >= 4) add('qa-kbd-ordre-visuel', 'moderate', 'Ordre de tabulation à vérifier', jumps, 'La tabulation revient vers le haut de la page : vérifier que l’ordre reste logique.');
      // 5. boîtes de dialogue sans élément atteignable
      const dlgs = [...document.querySelectorAll('dialog[open],[role=dialog],[role=alertdialog]')].filter(d => vis(d) && !ours(d) && !d.querySelector(FOC));
      add('qa-kbd-modale-vide', 'serious', 'Dialogue sans élément atteignable', dlgs, 'Aucun bouton ni champ atteignable : impossible de fermer ou valider au clavier.');
      const skip = seq.slice(0, 3).some(a => a.tagName === 'A' && /^#./.test(a.getAttribute('href') || '') && !!document.getElementById(decodeURIComponent(a.getAttribute('href').slice(1))));
      out.kbd = { focusable: seq.length, tested, skipLink: skip, positiveTabindex: pos.length, first: seq.slice(0, 5).map(e => clip(e.innerText || e.getAttribute('aria-label') || e.getAttribute('title') || e.tagName, 40)) };
    } catch (e) { out.errors = (out.errors || []).concat('clavier : ' + String((e && e.message) || e)); }

    // ---------- Lecteur d'écran ----------
    if (opts.reader) try {
      const GENERIC = /^(cliquez ici|clique ici|ici|en savoir plus|lire la suite|voir plus|voir|plus|suite|découvrir|j'en profite|click here|read more|more|learn more)\s*[.>»›…]*$/i;
      const byIds = (ids) => ids.split(/\s+/).map(i => document.getElementById(i)).filter(Boolean).map(e => clip(e.innerText || e.textContent, 120)).join(' ');
      const nameOf = (el) => {
        let n = '';
        if (el.getAttribute('aria-labelledby')) n = byIds(el.getAttribute('aria-labelledby'));
        if (!n && el.getAttribute('aria-label')) n = clip(el.getAttribute('aria-label'), 120);
        if (!n && el.labels && el.labels.length) n = clip([...el.labels].map(l => l.innerText).join(' '), 120);
        if (!n && el.tagName === 'IMG') n = clip(el.getAttribute('alt'), 150);
        if (!n && el.tagName === 'INPUT' && /^(submit|button|reset)$/.test(el.type)) n = clip(el.value, 80);
        if (!n && el.tagName.toUpperCase() === 'SVG') n = clip(el.querySelector('title') && el.querySelector('title').textContent, 80);
        if (!n) n = clip(el.innerText || el.textContent, 120);
        if (!n) { const im = el.querySelector('img[alt]'); if (im) n = clip(im.getAttribute('alt'), 120); }
        if (!n) { const ch = el.querySelector('[aria-label]'); if (ch) n = clip(ch.getAttribute('aria-label'), 120); }
        if (!n) { const tt = el.querySelector('svg title'); if (tt) n = clip(tt.textContent, 120); }
        if (!n) n = clip(el.getAttribute('title'), 120);
        if (!n && el.getAttribute('placeholder')) n = clip(el.getAttribute('placeholder'), 80);
        return n;
      };
      const ROLE = (el) => {
        const r = el.getAttribute('role'); const t = el.tagName.toLowerCase();
        const map = { button: 'bouton', link: 'lien', tab: 'onglet', menuitem: 'élément de menu', checkbox: 'case à cocher', radio: 'bouton radio', switch: 'interrupteur', alert: 'alerte', status: 'statut', dialog: 'boîte de dialogue', alertdialog: 'boîte de dialogue', navigation: 'navigation', main: 'zone principale', banner: 'bannière', contentinfo: 'pied de page', search: 'recherche', img: 'image', heading: 'titre', list: 'liste', textbox: 'champ de saisie', combobox: 'liste déroulante' };
        if (r && map[r]) return map[r];
        if (t === 'a' && el.hasAttribute('href')) return 'lien';
        if (t === 'button' || (t === 'input' && /^(submit|button|reset)$/.test(el.type))) return 'bouton';
        if (t === 'input') return el.type === 'checkbox' ? 'case à cocher' : el.type === 'radio' ? 'bouton radio' : 'champ de saisie ' + (el.type || 'texte');
        if (t === 'textarea') return 'zone de texte'; if (t === 'select') return 'liste déroulante';
        if (t === 'img') return 'image'; if (/^h[1-6]$/.test(t)) return 'titre niveau ' + t[1];
        if (t === 'nav') return 'navigation'; if (t === 'main') return 'zone principale'; if (t === 'aside') return 'complémentaire';
        if (t === 'header' && el.parentElement === document.body) return 'bannière'; if (t === 'footer' && el.parentElement === document.body) return 'pied de page';
        if (t === 'ul' || t === 'ol') return 'liste'; if (t === 'table') return 'tableau'; if (t === 'dialog') return 'boîte de dialogue'; if (t === 'form' && (el.getAttribute('aria-label') || el.getAttribute('aria-labelledby'))) return 'formulaire';
        if (el.hasAttribute('aria-live')) return 'région dynamique';
        return '';
      };
      const states = (el) => {
        const s = [];
        if (el.getAttribute('aria-expanded') === 'true') s.push('déplié'); else if (el.getAttribute('aria-expanded') === 'false') s.push('replié');
        if (el.checked || el.getAttribute('aria-checked') === 'true') s.push('coché'); if (el.getAttribute('aria-pressed') === 'true') s.push('enfoncé');
        if (el.disabled || el.getAttribute('aria-disabled') === 'true') s.push('indisponible'); if (el.required || el.getAttribute('aria-required') === 'true') s.push('obligatoire');
        if (el.getAttribute('aria-invalid') === 'true') s.push('invalide'); if (el.getAttribute('aria-current')) s.push('page courante'); if (el.getAttribute('aria-haspopup') && el.getAttribute('aria-haspopup') !== 'false') s.push('ouvre un menu');
        return s.length ? ' (' + s.join(', ') + ')' : '';
      };
      const items = []; const links = []; const imgs = [];
      const LEAF = new Set(['A', 'BUTTON', 'SELECT', 'TEXTAREA', 'INPUT', 'IMG', 'SVG']);
      const walk = (root) => {
        for (const el of root.children) {
          if (items.length >= 400) return;
          if (el.matches('script,style,noscript,template,link,meta') || ours(el) || el.classList.contains('__qa_a11y_pin')) continue;
          if (el.getAttribute('aria-hidden') === 'true' || el.hasAttribute('hidden') || el.hasAttribute('inert')) continue;
          const st = getComputedStyle(el); if (st.display === 'none' || st.visibility === 'hidden') continue;
          const role = ROLE(el); const name = role ? nameOf(el) : '';
          const interactive = role && /^(lien|bouton|onglet|case|champ|zone de texte|liste déroulante|interrupteur|élément de menu)/.test(role);
          if (role && !(el.tagName === 'IMG' && el.getAttribute('alt') === '')) {
            if (el.tagName === 'IMG' && !name && !el.hasAttribute('alt')) items.push({ el, line: 'image, SANS ALTERNATIVE' });
            else if (/^(liste)$/.test(role)) items.push({ el, line: 'liste de ' + el.children.length + ' éléments' });
            else items.push({ el, line: role + ', ' + (name || (interactive ? 'SANS NOM' : '')) + (interactive || /case|radio|interrupteur/.test(role) ? states(el) : '') });
            if (role === 'lien' || role === 'bouton') links.push({ el, name, role });
            if (el.tagName === 'IMG') imgs.push(el);
            if (LEAF.has(el.tagName.toUpperCase()) || role === 'lien' || role === 'bouton') continue;
          } else if (el.tagName === 'P') { const t = clip(el.innerText, 110); if (t.length > 3 && !el.querySelector('a,button')) items.push({ el, line: 'texte, ' + t }); }
          if (el.shadowRoot) walk(el.shadowRoot);
          walk(el);
        }
      };
      walk(document.body);
      out.transcript = items.map(i => i.line.replace(/,\s*$/, '')).slice(0, 400);
      out.transcriptSel = items.slice(0, 400).map(i => cssPath(i.el));
      // contrôles
      add('qa-sr-lien-generique', 'moderate', 'Libellés génériques', links.filter(l => GENERIC.test(l.name) && !l.el.getAttribute('aria-describedby') && !l.el.getAttribute('aria-label')).map(l => l.el), (e) => '« ' + nameOf(e) + ' » : préciser la destination dans le libellé ou via aria-label / aria-describedby.');
      const groups = new Map();
      for (const l of links) { if (!l.name || l.el.getAttribute('aria-describedby') || l.el.getAttribute('aria-label') || l.el.getAttribute('aria-labelledby')) continue; const k = l.role + '|' + l.name.toLowerCase(); (groups.get(k) || groups.set(k, []).get(k)).push(l.el); }
      const dup = [...groups.values()].filter(g => g.length >= 3 && !GENERIC.test(nameOf(g[0])));
      add('qa-sr-noms-identiques', 'minor', 'Noms identiques', dup.flatMap(g => g.slice(0, 3)), (e) => '« ' + nameOf(e) + ' » présent plusieurs fois (' + (dup.find(g => g.includes(e)) || []).length + '×) : ajouter le contexte (nom du produit) via aria-label ou aria-describedby.');
      add('qa-sr-alt-fichier', 'moderate', 'Alternatives inutiles', imgs.filter(i => { const a = i.getAttribute('alt') || ''; return /\.(jpe?g|png|gif|webp|svg|avif)\b/i.test(a) || /^(img|image|photo|dsc|screenshot|capture)[-_ ]?\d+/i.test(a) || a.length > 150; }), (e) => 'alt = « ' + clip(e.getAttribute('alt'), 80) + ' »');
      add('qa-sr-icone-seule', 'serious', 'Noms réduits à un symbole', links.filter(l => l.name && !/[\p{L}\p{N}]/u.test(l.name) && !l.el.getAttribute('aria-label') && !l.el.getAttribute('aria-labelledby')).map(l => l.el), (e) => 'Nom annoncé : « ' + nameOf(e) + ' » → ajouter aria-label (ex. « Fermer »).');
      // ordre CSS
      const reorder = []; let n = 0;
      for (const el of document.body.querySelectorAll('*')) {
        if (++n > 3000) break;
        if (el.children.length < 2 || hiddenTree(el)) continue;
        const s = getComputedStyle(el); if (s.display !== 'flex' && s.display !== 'inline-flex' && s.display !== 'grid') continue;
        if (/reverse/.test(s.flexDirection) || [...el.children].some(c => { const o = parseInt(getComputedStyle(c).order, 10); return o && /\S/.test(c.innerText || '') && c.matches('a,button,p,li,h1,h2,h3,h4,form,section'); })) { if (el.querySelector('a,button,input,p,h1,h2,h3,h4') && vis(el)) reorder.push(el); }
      }
      add('qa-sr-ordre-css', 'minor', 'Ordre CSS', reorder, 'flex-direction inversé ou propriété order : le lecteur suit l’ordre du code, pas l’ordre affiché.');
      // zones d'annonce
      const live = document.querySelectorAll('[aria-live]:not([aria-live=off]),[role=status],[role=alert],[role=log]').length;
      const dyn = document.querySelector('form') || [...document.querySelectorAll('button,a')].some(b => /panier|ajouter|commander|valider|payer/i.test(b.innerText || ''));
      if (!live && dyn) { const t = document.querySelector('form') || document.querySelector('main') || document.body; add('qa-sr-zone-vive-absente', 'minor', 'Pas de zone d’annonce', [t], 'Prévoir role="status" (confirmations : article ajouté…) et role="alert" (erreurs de formulaire).'); }
      out.transcriptBad = items.slice(0, 400).map((it, i) => (flagged.has(it.el) || /SANS NOM|SANS ALTERNATIVE/.test(it.line)) ? i : -1).filter(i => i >= 0);
      // Zones : chaque localisation (axe-core, clavier, lecteur) est rattachée à l'annonce du lecteur qui la contient
      // (même élément ou annonce parente la plus proche), sinon à la région de page la plus proche (navigation, formulaire…).
      try {
        const REG = 'header,nav,main,footer,aside,form,section,article,dialog,[role=banner],[role=navigation],[role=main],[role=contentinfo],[role=complementary],[role=search],[role=dialog],[role=form],[role=region]';
        const idx = new Map(items.slice(0, 400).map((it, i) => [it.el, i]));
        const zones = new Map(), zn = [];
        const zoneOf = (el) => {
          for (let n = el; n && n !== document.body; n = n.parentElement) if (idx.has(n)) { const i = idx.get(n); return { key: 't' + i, line: i, label: out.transcript[i], sel: cssPath(n) }; }
          const r = el.closest(REG); if (r && r !== document.body) { const nm = nameOf(r); return { key: 'r' + cssPath(r), line: -1, label: (ROLE(r) || r.tagName.toLowerCase()) + (nm ? ', ' + clip(nm, 60) : ''), sel: cssPath(r) }; }
          return { key: 'page', line: -1, label: 'Page entière', sel: 'body' };
        };
        const all = (opts.axeNodes || []).concat(out.violations.flatMap(v => (v.nodes || []).map(nd => ({ rule: v.id, sel: nd.sel }))));
        for (const a of all.slice(0, 1500)) {
          let el = null; try { el = a.sel && document.querySelector(a.sel); } catch (_) { el = null; }
          if (!el || ours(el)) continue;
          const z = el === document.body || el === document.documentElement ? { key: 'page', line: -1, label: 'Page entière', sel: 'body' } : zoneOf(el);
          if (!zones.has(z.key)) zones.set(z.key, { ...z, rect: rectOf(document.querySelector(z.sel) || el) });
          zn.push({ rule: a.rule, sel: a.sel, zone: z.key });
        }
        out.zones = { list: [...zones.values()], nodes: zn };
      } catch (e) { out.errors = (out.errors || []).concat('zones : ' + String((e && e.message) || e)); }
      out.reader = { announcements: items.length, liveRegions: live, links: links.length, images: imgs.length, landmarks: document.querySelectorAll('main,nav,header,footer,aside,[role=main],[role=navigation],[role=banner],[role=contentinfo],[role=search]').length, headings: document.querySelectorAll('h1,h2,h3,h4,h5,h6').length };
    } catch (e) { out.errors = (out.errors || []).concat('lecteur : ' + String((e && e.message) || e)); }
    return out;
  } catch (e) { return { __error: String((e && e.message) || e) }; }
}

/** Panneau : lance l'analyse dans l'onglet. Retourne null si la page n'est pas analysable (le reste de l'audit n'est pas bloqué). */
async function runA11yKbdSr(tabId, cfg) {
  const opts = { keyboard: cfg.keyboard !== false, reader: cfg.reader !== false, axeNodes: (cfg.__axeNodes || []).slice(0, 1200) };
  const cats = cfg.categories || [];
  if (cats.length) { opts.keyboard = opts.keyboard && cats.includes('cat.keyboard'); opts.reader = opts.reader && cats.some(c => ['cat.text-alternatives', 'cat.name-role-value', 'cat.structure', 'cat.aria'].includes(c)); }
  if (!opts.keyboard && !opts.reader) return null;
  const [inj] = await chrome.scripting.executeScript({ target: { tabId }, func: __a11yKbdSrInPage, args: [opts] });
  const r = inj && inj.result; if (!r || r.__error) throw new Error(r && r.__error || 'pas de résultat');
  return r;
}

// ---------- Rendu : restitution lecteur d'écran + écoute vocale ----------
function a11ySrHtml(r) {
  const e = (s) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  if (!r.transcript || !r.transcript.length) return '';
  const bad = new Set(r.transcriptBad || []);
  const canSpeak = typeof speechSynthesis !== 'undefined';
  const zl = new Map(a11ySrZones(r).filter(z => z.line >= 0).map(z => [z.line, z]));
  return `<details style="margin-top:8px" data-sr-box><summary><b>🔊 Restitution lecteur d’écran</b> <span class="meta">${r.transcript.length} annonce(s) dans l’ordre de lecture${bad.size ? ` · <b style="color:#b91c1c">${bad.size} à corriger</b>` : ''}</span></summary>
    <div class="acts">${canSpeak ? '<button data-sr="play">🔊 Écouter</button><button data-sr="stop">■ Arrêter</button><label class="meta">Vitesse <select data-sr="rate"><option value="0.8">lente</option><option value="1" selected>normale</option><option value="1.3">rapide</option><option value="1.7">très rapide</option></select></label>' : '<span class="meta">Synthèse vocale indisponible dans ce navigateur.</span>'}<label class="meta"><input type="checkbox" data-sr="follow" checked> Suivre sur la page</label><button data-sr="copy">📋 Copier</button></div>
    <ol data-sr="list" style="max-height:240px;overflow:auto;font-size:12px;margin:6px 0;padding-left:22px">${r.transcript.map((l, i) => `<li data-i="${i}"${bad.has(i) ? ' style="color:#b91c1c;font-weight:600"' : ''} tabindex="0" title="Cliquer pour écouter à partir d’ici">${bad.has(i) || zl.has(i) ? '⚠ ' : ''}${e(l)} <button class="lnk" data-sr-loc="${i}" title="Localiser cet élément dans la page">📍</button>${zl.has(i) ? `<details class="srwhy" style="font-weight:400;color:var(--fg,#222)"><summary class="meta" style="cursor:pointer">ℹ Pourquoi c’est non conforme ? (${zl.get(i).constats.length} constat(s))</summary>${a11yZoneConstatsHtml(zl.get(i))}</details>` : ''}</li>`).join('')}</ol>
    <div class="meta">Simulation à partir du code de la page (rôle, nom, état) : elle ne remplace pas un test réel avec NVDA, JAWS ou VoiceOver. ⚠ = annonce à corriger ; « ℹ Pourquoi » explique le constat.</div></details>${a11ySrZonesHtml(r)}`;
}
function a11ySrBind(el, audit, tabId) {
  const box = el.querySelector('[data-sr-box]'); if (!box) return;
  const follow = (i, keep) => { if (tabId == null || !audit.transcriptSel || !audit.transcriptSel[i]) return; a11yFollow(tabId, { action: 'show', sel: audit.transcriptSel[i], text: audit.transcript[i] }).catch(() => { /* onglet fermé ou page non accessible */ }); };
  const unfollow = () => { if (tabId != null) a11yFollow(tabId, { action: 'clear' }).catch(() => { /* rien à effacer */ }); };
  const copy = () => navigator.clipboard.writeText(audit.transcript.join('\n')).then(() => add('sys', '📋 Restitution copiée.'));
  const lis = [...box.querySelectorAll('li[data-i]')]; let token = 0;
  const tts = typeof speechSynthesis !== 'undefined' ? speechSynthesis : null;
  const voice = () => tts && tts.getVoices().find(v => /^fr/i.test(v.lang));
  const stop = () => { token++; try { if (tts) tts.cancel(); } catch (_) { /* rien */ } lis.forEach(l => { l.style.background = ''; }); };
  const play = (from) => {
    if (!tts) return; stop(); const my = token; const rate = Number(box.querySelector('[data-sr=rate]').value) || 1;
    const next = (i) => {
      if (my !== token || i >= audit.transcript.length) { if (my === token) { lis.forEach(l => { l.style.background = ''; }); unfollow(); } return; }
      lis.forEach(l => { l.style.background = ''; }); const li = lis[i]; if (li) { li.style.background = 'var(--violet-soft, #ede9fe)'; li.scrollIntoView({ block: 'nearest' }); }
      if (box.querySelector('[data-sr=follow]').checked) follow(i);
      const u = new SpeechSynthesisUtterance(a11yReadable(audit.transcript[i])); const v = voice(); u.lang = v ? v.lang : 'fr-FR'; if (v) u.voice = v; u.rate = rate;
      u.onend = () => next(i + 1); u.onerror = () => next(i + 1); tts.speak(u);
    };
    next(from || 0);
  };
  a11ySrZonesBind(el, audit, tabId);
  box.addEventListener('click', (ev) => {
    if (ev.target.closest('.srwhy')) return; // ouvrir l'explication ne lance pas l'écoute
    const loc = ev.target.closest('[data-sr-loc]'); if (loc) { ev.stopPropagation(); follow(Number(loc.dataset.srLoc), true); return; }
    const b = ev.target.closest('[data-sr]'); const li = ev.target.closest('li[data-i]');
    if (b && b.dataset.sr === 'play') play(0); else if (b && b.dataset.sr === 'stop') { stop(); unfollow(); }
    else if (b && b.dataset.sr === 'copy') copy();
    else if (li && tts) play(Number(li.dataset.i));
  });
  box.addEventListener('keydown', (ev) => { const li = ev.target.closest && ev.target.closest('li[data-i]'); if (li && tts && (ev.key === 'Enter' || ev.key === ' ') && ev.target === li) { ev.preventDefault(); play(Number(li.dataset.i)); } });
  box.addEventListener('toggle', () => { if (!box.open) { stop(); unfollow(); } });
}
/** Texte prononcé : les mentions d'alerte du constat sont lues telles quelles (« SANS NOM » → « sans nom »). */
function a11yReadable(l) { return String(l).replace(/SANS NOM/g, 'sans nom').replace(/SANS ALTERNATIVE/g, 'sans alternative textuelle').replace(/[\p{Extended_Pictographic}️]/gu, ' '); }
function a11ySrMarkdown(r) {
  const L = [];
  if (r.kbd) L.push('', '## Navigation au clavier (ordre de tabulation simulé)', '', `- Éléments atteignables : ${r.kbd.focusable} (focus testé sur ${r.kbd.tested})`, `- Lien d’évitement dans les premiers arrêts : ${r.kbd.skipLink ? 'oui' : 'non repéré'}`, `- Premiers arrêts : ${(r.kbd.first || []).join(' → ') || 'aucun'}`);
  if (r.transcript && r.transcript.length) L.push('', '## Restitution lecteur d’écran (simulée)', '', ...r.transcript.map((l, i) => `${i + 1}. ${l}`));
  try { const zs = a11ySrZones(r); if (zs.length) { L.push('', '## Constats par zone (un bug par zone)', ''); zs.forEach((z, k) => { L.push(`### ${k + 1}. ${z.label || z.sel}${z.line >= 0 ? ` (annonce n° ${z.line + 1})` : ''}`); z.constats.forEach(c => { const x = a11yExplain(c.v); L.push(`- **${x.impact}** ${x.titre} (${c.v.id} · ${x.critere})`, `  - Pourquoi : ${x.pourquoi}`, `  - Corriger : ${x.corriger}`); }); L.push(''); }); } } catch (_) { /* audit sans zones */ }
  return L.join('\n');
}
function a11ySrSummary(r) {
  const p = [];
  if (r.kbd) p.push(`clavier : ${r.kbd.focusable} élément(s) atteignable(s), lien d’évitement ${r.kbd.skipLink ? 'oui' : 'non repéré'}`);
  if (r.reader) p.push(`lecteur d’écran : ${r.reader.announcements} annonce(s), ${r.reader.landmarks} repère(s), ${r.reader.headings} titre(s), ${r.reader.liveRegions} zone(s) dynamique(s)`);
  return p.length ? '\nCompléments : ' + p.join(' ; ') + '.' : '';
}


// ---------- Tableau global de tous les constats (axe-core + clavier + lecteur d'écran) ----------
const A11Y_SRC = { axe: 'axe-core', kbd: 'Clavier (simulé)', sr: 'Lecteur d’écran (simulé)' };
function a11yWcagOf(tags) { return [...new Set((tags || []).map(t => /^wcag(\d)(\d)(\d{1,2})$/.exec(t)).filter(Boolean).map(m => `${m[1]}.${m[2]}.${m[3]}`))].join(', '); }
/** Lignes du tableau global : un constat (type de bug) par ligne, pages fusionnées. */
function a11yGlobalRows(audits) {
  const single = (audits || []).filter(Boolean).length === 1 ? audits.filter(Boolean)[0] : null;
  const rows = [];
  for (const pg of a11yMergeAudits(audits)) for (const v of pg.violations) {
    const k = a11yKindOf(v); const nd = (v.nodes || [])[0] || {};
    rows.push({ page: pg.page, kind: k.kind, type: k.type, source: A11Y_SRC[k.kind], rule: v.id, impact: v.impact, help: axeFr(v), wcag: a11yWcagOf(v.tags), count: v.count, sel: nd.sel || nd.target || '', helpUrl: v.helpUrl || '', vi: single ? single.violations.findIndex(x => x.id === v.id) : -1 });
  }
  rows.sort((a, b) => (IMPACT_ORDER[a.impact] ?? 9) - (IMPACT_ORDER[b.impact] ?? 9) || a.kind.localeCompare(b.kind) || a.rule.localeCompare(b.rule));
  rows.forEach((r, i) => { r.n = i + 1; });
  return rows;
}
function a11yGlobalTableHtml(audits) {
  const e = (s) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const rows = a11yGlobalRows(audits); if (!rows.length) return '';
  const COLS = { critical: '#b91c1c', serious: '#ea580c', moderate: '#ca8a04', minor: '#2563eb' };
  const th = 'text-align:left;padding:4px 6px;border-bottom:2px solid #ccc', td = 'padding:4px 6px;border-bottom:1px solid #eee;vertical-align:top';
  const by = rows.reduce((a, r) => { a[r.kind] = (a[r.kind] || 0) + r.count; return a; }, {});
  const chips = Object.entries(by).map(([k, n]) => `<span class="tag">${e(A11Y_SRC[k])} : ${n}</span>`).join(' ');
  const body = rows.map(r => `<tr><td style="${td}">${r.n}</td><td style="${td}">${e(r.type)}</td><td style="${td};white-space:nowrap"><b style="color:${COLS[r.impact] || '#6b6b6b'}">${e(IMPACT_FR[r.impact] || r.impact)}</b></td><td style="${td}">${e(r.help)}<div class="meta">${e(r.rule)}${r.wcag ? ' · WCAG ' + e(r.wcag) : ''}${typeof RGAA_AXE_MAP !== 'undefined' && RGAA_AXE_MAP[r.rule] ? ' · RGAA ' + e(RGAA_AXE_MAP[r.rule].join(', ')) : ''}</div></td><td style="${td};text-align:right">${r.count}</td><td style="${td};white-space:nowrap">${r.vi >= 0 ? `<button class="lnk" data-locrule="${r.vi}" title="Localiser les ${r.count} élément(s) dans la page">📍</button>` : ''}</td></tr>`).join('');
  return `<details open style="margin:8px 0"><summary><b>📊 Tableau global des constats</b> <span class="meta">${rows.length} type(s) · ${rows.reduce((a, r) => a + r.count, 0)} localisation(s)</span></summary><div style="margin:4px 0">${chips}</div>
    <table style="width:100%;border-collapse:collapse;font-size:12px"><tr><th style="${th}">N°</th><th style="${th}">Type</th><th style="${th}">Impact</th><th style="${th}">Constat</th><th style="${th};text-align:right">Loc.</th><th style="${th}"></th></tr>${body}</table>
    <div class="acts"><button data-gcsv>⬇ CSV (Excel)</button><button data-gmd>⬇ Tableau Markdown</button></div></details>`;
}
function a11yGlobalCsv(audits) {
  const q = (v) => '"' + String(v ?? '').replace(/"/g, '""').replace(/\r?\n/g, ' ') + '"';
  const head = ['N°', 'Page', 'Type', 'Source', 'Impact', 'Règle', 'Constat', 'Critères WCAG', 'Localisations', 'Premier élément', 'Aide'];
  return '﻿' + [head, ...a11yGlobalRows(audits).map(r => [r.n, r.page, r.type, r.source, IMPACT_FR[r.impact] || r.impact, r.rule, r.help, r.wcag, r.count, r.sel, r.helpUrl])].map(l => l.map(q).join(';')).join('\r\n') + '\r\n';
}
function a11yGlobalMarkdown(audits) {
  const c = (v) => String(v ?? '').replace(/\|/g, '/').replace(/\r?\n/g, ' ');
  const rows = a11yGlobalRows(audits);
  if (!rows.length) return '_Aucun constat._';
  return ['| N° | Page | Type | Impact | Règle | Constat | WCAG | Loc. |', '|---|---|---|---|---|---|---|---|',
    ...rows.map(r => `| ${r.n} | ${c(r.page)} | ${c(r.type)} | ${IMPACT_FR[r.impact] || r.impact} | \`${r.rule}\` | ${c(r.help)} | ${c(r.wcag)} | ${r.count} |`)].join('\n');
}

// ---------- Affichage global dans la page testée : panneau récapitulatif + repères filtrables par type ----------
function __a11yGlobalInPage(payload) {
  const ID = '__qa_a11y_global';
  const clear = () => { document.querySelectorAll('.__qa_a11y_hl,.__qa_a11y_pin,#__qa_a11y_loc').forEach(n => n.remove()); document.getElementById(ID)?.remove(); };
  clear(); if (!payload || payload.action === 'clear') return { ok: true, pins: 0, missing: [] };
  const COL = { critical: '#b91c1c', serious: '#ea580c', moderate: '#ca8a04', minor: '#2563eb' };
  const IMP = { critical: 'critique', serious: 'grave', moderate: 'modéré', minor: 'mineur' };
  const ICON = { kbd: '⌨', sr: '🔊', axe: '' };
  const deepQ = (sel, root = document) => { let el = null; try { el = root.querySelector(sel); } catch (_) { el = null; } if (el) return el; for (const h of root.querySelectorAll('*')) { if (h.shadowRoot) { const f = deepQ(sel, h.shadowRoot); if (f) return f; } } return null; };
  const mk = (tag, css, text) => { const n = document.createElement(tag); if (css) n.style.cssText = css; if (text != null) n.textContent = text; return n; };
  const panel = mk('div', 'position:fixed;top:12px;right:12px;z-index:2147483647;width:400px;max-width:calc(100vw - 24px);max-height:72vh;display:flex;flex-direction:column;background:#fff;color:#1d1d1d;border:2px solid #1e1b4b;border-radius:12px;box-shadow:0 10px 30px #0006;font:12px/1.4 system-ui,sans-serif');
  panel.id = ID; panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-label', 'Constats d’accessibilité');
  const head = mk('div', 'display:flex;align-items:center;gap:8px;padding:8px 10px;background:#1e1b4b;color:#fff;border-radius:9px 9px 0 0');
  head.append(mk('b', 'flex:1', '♿ Constats d’accessibilité (' + (payload.rows || []).length + ' types · ' + (payload.items || []).length + ' repères)'));
  const btn = (t, title) => { const b = mk('button', 'all:unset;cursor:pointer;padding:0 6px;font-weight:700;color:#fff', t); b.title = title; b.setAttribute('aria-label', title); return b; };
  const min = btn('–', 'Réduire'), close = btn('✕', 'Fermer et effacer les repères'); head.append(min, close); panel.append(head);
  const chips = mk('div', 'display:flex;flex-wrap:wrap;gap:4px;padding:6px 10px;border-bottom:1px solid #eee'); panel.append(chips);
  const scroll = mk('div', 'overflow:auto;flex:1'); const table = mk('table', 'width:100%;border-collapse:collapse'); scroll.append(table); panel.append(scroll);
  const detail = mk('div', 'padding:8px 10px;border-top:1px solid #ddd;max-height:30%;overflow:auto;background:#f8f8fb;border-radius:0 0 10px 10px', 'Cliquer sur une ligne ou un repère pour le détail.'); panel.append(detail);
  let filter = 'all'; const pins = []; const missing = [];
  const showDetail = (it) => {
    detail.textContent = ''; const h = mk('div', 'font-weight:700;color:' + (COL[it.impact] || '#333'), '📍 Repère ' + it.n + ' · ' + (IMP[it.impact] || it.impact || '') + ' · ' + (it.type || '')); detail.append(h);
    [['Problème', it.help], ['Règle', it.rule], ['Détail', it.summary], ['Élément', it.sel], ['Position', it.where], ['Code', it.html]].forEach(([k, v]) => { if (!v) return; const d = mk('div', 'margin-top:3px'); d.append(mk('b', null, k + ' : '), mk('span', (k === 'Élément' || k === 'Code') ? 'font-family:monospace;font-size:11px;word-break:break-all' : '', v)); detail.append(d); });
  };
  const focusIt = (p) => { const el = deepQ(p.it.sel); if (!el) return; el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'smooth' }); showDetail(p.it); p.box.animate([{ outlineWidth: '3px' }, { outlineWidth: '9px' }, { outlineWidth: '3px' }], { duration: 700, iterations: 2 }); };
  (payload.items || []).forEach(it => {
    const el = it.sel ? deepQ(it.sel) : null; if (!el) { missing.push(it.n); return; }
    const r = el.getBoundingClientRect(); const x = r.left + scrollX, y = r.top + scrollY; it.where = 'x ' + Math.round(x) + ' px · y ' + Math.round(y) + ' px (' + Math.round(r.width) + ' × ' + Math.round(r.height) + ')';
    const col = COL[it.impact] || '#7c3aed'; const dashed = it.kind === 'kbd' ? 'dashed' : it.kind === 'sr' ? 'dotted' : 'solid';
    const box = mk('div', 'position:absolute;left:' + (x - 3) + 'px;top:' + (y - 3) + 'px;width:' + (r.width + 6) + 'px;height:' + (r.height + 6) + 'px;outline:3px ' + dashed + ' ' + col + ';background:' + col + '1a;z-index:2147483645;pointer-events:none'); box.className = '__qa_a11y_hl'; box.dataset.kind = it.kind;
    const pin = mk('div', 'position:absolute;left:' + (x - 12) + 'px;top:' + (y - 12) + 'px;min-width:22px;height:22px;padding:0 5px;border-radius:11px;background:' + col + ';color:#fff;font:700 11px/22px system-ui;text-align:center;cursor:pointer;z-index:2147483646;box-shadow:0 2px 6px #0005', String(it.n) + (ICON[it.kind] || '')); pin.className = '__qa_a11y_pin'; pin.dataset.kind = it.kind; pin.title = (it.type || '') + ' — ' + (it.help || '');
    const p = { it, box, pin }; pin.addEventListener('click', (ev) => { ev.stopPropagation(); showDetail(it); }); pins.push(p);
    document.body.append(box, pin);
  });
  const rows = (payload.rows || []).map(r => { const tr = mk('tr', 'cursor:pointer'); tr.dataset.kind = r.kind;
    const td = (t, css) => mk('td', 'padding:4px 8px;border-bottom:1px solid #eee;vertical-align:top;' + (css || ''), t);
    const imp = td(IMP[r.impact] || r.impact, 'white-space:nowrap;font-weight:700;color:' + (COL[r.impact] || '#333')); const lab = td(''); lab.append(mk('div', null, (ICON[r.kind] ? ICON[r.kind] + ' ' : '') + r.help), mk('div', 'color:#666;font-size:11px', r.type + ' · ' + r.rule + (r.wcag ? ' · WCAG ' + r.wcag : '')));
    tr.append(td(String(r.n), 'color:#666'), imp, lab, td(String(r.count), 'text-align:right'));
    tr.tabIndex = 0; const go = () => { const p = pins.find(q => q.it.vi === r.vi && (filter === 'all' || q.it.kind === filter)); if (p) focusIt(p); };
    tr.addEventListener('click', go); tr.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') go(); }); table.append(tr); return tr; });
  const apply = () => { pins.forEach(p => { const v = filter === 'all' || p.it.kind === filter ? '' : 'none'; p.box.style.display = v; p.pin.style.display = v; }); rows.forEach(tr => { tr.style.display = filter === 'all' || tr.dataset.kind === filter ? '' : 'none'; }); [...chips.children].forEach(c => { c.style.background = c.dataset.f === filter ? '#1e1b4b' : '#fff'; c.style.color = c.dataset.f === filter ? '#fff' : '#1d1d1d'; }); };
  const cnt = (k) => (payload.items || []).filter(i => k === 'all' || i.kind === k).length;
  [['all', 'Tous'], ['axe', 'WCAG axe-core'], ['kbd', '⌨ Clavier'], ['sr', '🔊 Lecteur']].forEach(([f, t]) => { if (f !== 'all' && !cnt(f)) return; const c = mk('button', 'cursor:pointer;border:1px solid #1e1b4b;border-radius:99px;padding:1px 9px;font:600 11px system-ui', t + ' (' + cnt(f) + ')'); c.dataset.f = f; c.addEventListener('click', () => { filter = f; apply(); }); chips.append(c); });
  min.addEventListener('click', () => { const hide = scroll.style.display !== 'none'; scroll.style.display = hide ? 'none' : ''; chips.style.display = hide ? 'none' : 'flex'; detail.style.display = hide ? 'none' : ''; min.textContent = hide ? '+' : '–'; });
  close.addEventListener('click', clear);
  document.body.append(panel); apply();
  return { ok: true, pins: pins.length, missing };
}
async function a11yShowGlobal(tabId, audit) {
  const rows = a11yGlobalRows([audit]); const items = a11yItems(audit);
  const [inj] = await chrome.scripting.executeScript({ target: { tabId }, func: __a11yGlobalInPage, args: [{ action: 'show', rows: rows.map(r => ({ n: r.n, vi: r.vi, kind: r.kind, type: r.type, rule: r.rule, impact: r.impact, help: r.help, count: r.count, wcag: r.wcag })), items: items.map(it => ({ n: it.n, vi: it.vi, kind: it.kind, type: it.type, rule: it.rule, impact: it.impact, help: it.help, sel: it.sel, html: it.html, summary: it.summary })) }] });
  return (inj && inj.result) || { ok: false, pins: 0, missing: [] };
}
async function a11yGlobalClear(tabId) { await chrome.scripting.executeScript({ target: { tabId }, func: __a11yGlobalInPage, args: [{ action: 'clear' }] }); }

// ---------- Suivi sur la page pendant l'écoute vocale : cadre autour de l'élément lu + texte annoncé ----------
function __a11yFollowInPage(payload) {
  document.querySelectorAll('.__qa_a11y_follow').forEach(n => n.remove());
  if (!payload || payload.action === 'clear') return { ok: true, found: false };
  const deepQ = (sel, root = document) => { let el = null; try { el = root.querySelector(sel); } catch (_) { el = null; } if (el) return el; for (const h of root.querySelectorAll('*')) { if (h.shadowRoot) { const f = deepQ(sel, h.shadowRoot); if (f) return f; } } return null; };
  const el = payload.sel ? deepQ(payload.sel) : null; if (!el) return { ok: true, found: false };
  el.scrollIntoView({ block: 'center', inline: 'nearest' });
  const r = el.getBoundingClientRect(); const x = r.left + scrollX, y = r.top + scrollY;
  const ring = document.createElement('div'); ring.className = '__qa_a11y_follow __qa_a11y_hl';
  ring.style.cssText = 'position:absolute;left:' + (x - 4) + 'px;top:' + (y - 4) + 'px;width:' + (r.width + 8) + 'px;height:' + (r.height + 8) + 'px;outline:4px solid #7c3aed;background:#7c3aed22;border-radius:4px;z-index:2147483645;pointer-events:none';
  const tag = document.createElement('div'); tag.textContent = '🔊 ' + String(payload.text || '').slice(0, 120);
  tag.style.cssText = 'position:absolute;left:0;top:' + (r.top > 36 ? '-30px' : (r.height + 10) + 'px') + ';background:#7c3aed;color:#fff;font:600 12px system-ui;padding:3px 8px;border-radius:6px;white-space:nowrap;max-width:420px;overflow:hidden;text-overflow:ellipsis';
  ring.append(tag); document.body.append(ring);
  return { ok: true, found: true };
}
async function a11yFollow(tabId, payload) { const [inj] = await chrome.scripting.executeScript({ target: { tabId }, func: __a11yFollowInPage, args: [payload] }); return (inj && inj.result) || { ok: false }; }

// ---------- 🔊 Explication des constats et bugs par zone (restitution lecteur d'écran) ----------
// Pour chaque constat : ce que vit l'utilisateur (pourquoi c'est non conforme), le critère WCAG, et comment corriger.
// Une zone = l'annonce du lecteur d'écran qui contient les éléments en échec (ou la région de page la plus proche) :
// tous les défauts d'une même zone sont remontés dans UN SEUL bug.
const WCAG_NAMES = { '1.1.1': 'Contenu non textuel', '1.3.1': 'Information et relations', '1.3.2': 'Ordre séquentiel logique', '1.3.5': 'Identifier la finalité des champs', '1.4.1': 'Utilisation de la couleur', '1.4.3': 'Contraste (minimum)', '1.4.4': 'Redimensionnement du texte', '1.4.11': 'Contraste du contenu non textuel', '1.4.12': 'Espacement du texte', '2.1.1': 'Clavier', '2.1.2': 'Pas de piège au clavier', '2.4.1': 'Contourner des blocs', '2.4.2': 'Titre de page', '2.4.3': 'Parcours du focus', '2.4.4': 'Fonction du lien (selon le contexte)', '2.4.6': 'En-têtes et étiquettes', '2.4.7': 'Visibilité du focus', '2.5.3': 'Étiquette dans le nom', '2.5.8': 'Taille de la cible (minimum)', '3.1.1': 'Langue de la page', '3.3.2': 'Étiquettes ou instructions', '4.1.1': 'Analyse syntaxique', '4.1.2': 'Nom, rôle et valeur', '4.1.3': 'Messages d’état' };
const A11Y_EXPLAIN = {
  'image-alt': ['Le lecteur d’écran annonce « image » sans dire ce qu’elle montre (ou lit le nom du fichier) : l’information portée par l’image est perdue.', 'Ajouter alt="description utile" ; alt="" si l’image est purement décorative.'],
  'qa-sr-sans-alt': ['L’image n’a pas d’attribut alt : le lecteur d’écran annonce « image » sans contenu, ou lit l’adresse du fichier.', 'Ajouter alt="description utile", ou alt="" si l’image est décorative.'],
  'button-name': ['Le bouton est annoncé « bouton » sans nom : l’utilisateur ne sait pas quelle action il déclenche.', 'Donner un texte visible au bouton, ou aria-label="Ajouter au panier" pour un bouton icône.'],
  'link-name': ['Le lien est annoncé « lien » sans nom : impossible de savoir où il mène.', 'Mettre un texte dans le lien, ou aria-label, ou un alt sur l’image du lien.'],
  'qa-sr-sans-nom': ['L’élément interactif est annoncé sans nom (« bouton », « lien »…) : l’utilisateur ne sait pas à quoi il sert.', 'Donner un nom accessible : texte visible, aria-label ou aria-labelledby.'],
  'input-button-name': ['Le bouton de formulaire n’a pas de texte : il est annoncé sans nom.', 'Renseigner value="…" ou aria-label.'],
  'label': ['Le champ est annoncé « champ de saisie » sans dire ce qu’il faut saisir.', 'Associer un <label for="…"> au champ, ou aria-label / aria-labelledby.'],
  'select-name': ['La liste déroulante est annoncée sans intitulé.', 'Associer un <label> ou aria-label à la liste.'],
  'svg-img-alt': ['L’icône SVG avec role="img" n’a pas de nom : elle est annoncée « image » sans contenu.', 'Ajouter <title> dans le SVG ou aria-label ; aria-hidden="true" si décorative.'],
  'role-img-alt': ['L’élément avec role="img" n’a pas de nom.', 'Ajouter aria-label ou aria-labelledby.'],
  'frame-title': ['Le cadre (iframe) est annoncé sans titre : l’utilisateur ne sait pas ce qu’il contient.', 'Ajouter title="…" sur l’iframe.'],
  'aria-hidden-focus': ['L’élément est masqué au lecteur (aria-hidden) mais reste atteignable au clavier : le focus arrive sur « rien ».', 'Retirer aria-hidden, ou rendre les éléments internes non focalisables (tabindex="-1", inert).'],
  'nested-interactive': ['Un élément interactif en contient un autre : le lecteur annonce mal l’un des deux et le second est souvent inatteignable.', 'Séparer les éléments (ne pas mettre de bouton dans un lien, etc.).'],
  'aria-allowed-attr': ['Un attribut ARIA non autorisé pour ce rôle : l’annonce peut être fausse ou ignorée.', 'Retirer l’attribut ou utiliser le rôle adapté.'],
  'aria-required-attr': ['Un attribut ARIA obligatoire manque : l’état (coché, déplié…) n’est pas annoncé.', 'Ajouter l’attribut requis (ex. aria-checked, aria-expanded).'],
  'aria-valid-attr-value': ['Une valeur ARIA invalide : l’état ou la relation annoncés sont faux.', 'Corriger la valeur (ex. aria-expanded="true|false", id existant pour aria-controls).'],
  'aria-roles': ['Un rôle ARIA inexistant : l’élément n’est pas annoncé correctement.', 'Utiliser un rôle valide ou l’élément HTML natif.'],
  'aria-command-name': ['Un élément de commande ARIA n’a pas de nom.', 'Ajouter un texte ou aria-label.'],
  'aria-toggle-field-name': ['Une case ou un interrupteur ARIA n’a pas de nom.', 'Ajouter un texte ou aria-label.'],
  'color-contrast': ['Le texte manque de contraste : difficile à lire pour les personnes malvoyantes (le lecteur le lit, mais la plupart des utilisateurs le voient mal).', 'Atteindre 4,5:1 (3:1 pour les grands textes) en foncant le texte ou en éclaircissant le fond.'],
  'heading-order': ['Les niveaux de titres sautent (ex. h2 puis h4) : la navigation par titres du lecteur donne une structure incohérente.', 'Respecter l’ordre des niveaux (h1 > h2 > h3…).'],
  'page-has-heading-one': ['Pas de titre principal h1 : l’utilisateur du lecteur ne trouve pas le début du contenu.', 'Ajouter un h1 décrivant la page.'],
  'region': ['Du contenu est hors des régions (en-tête, navigation, principal, pied) : la navigation par repères du lecteur le saute.', 'Placer le contenu dans header, nav, main, footer.'],
  'landmark-one-main': ['Pas de zone principale (main) : impossible d’y sauter directement.', 'Entourer le contenu principal d’un <main>.'],
  'list': ['La liste est mal construite : le nombre d’éléments annoncé est faux.', 'Mettre uniquement des <li> dans <ul>/<ol>.'],
  'listitem': ['Un élément de liste est hors d’une liste : il n’est pas annoncé comme tel.', 'Placer le <li> dans un <ul> ou <ol>.'],
  'document-title': ['La page n’a pas de titre : c’est la première chose annoncée à l’ouverture.', 'Renseigner <title>.'],
  'html-has-lang': ['La langue de la page n’est pas déclarée : le lecteur peut lire le français avec une prononciation étrangère.', 'Ajouter lang="fr" sur <html>.'],
  'duplicate-id-aria': ['Un id utilisé par ARIA est en double : le lecteur peut annoncer le mauvais libellé.', 'Rendre les id uniques.'],
  'tabindex': ['Un tabindex positif force un ordre de tabulation artificiel : le parcours devient incohérent.', 'Utiliser tabindex="0" ou l’ordre naturel du code.'],
  'scrollable-region-focusable': ['Une zone défilante n’est pas atteignable au clavier : son contenu est inaccessible sans souris.', 'Ajouter tabindex="0" et un nom à la zone, ou y placer un élément focalisable.'],
  'target-size': ['La cible tactile (lien, bouton) est trop petite ou trop proche d’une autre : difficile à activer sans erreur, notamment au doigt ou avec un tremblement.', 'Prévoir au moins 24 × 24 px par cible, ou un espacement suffisant entre les cibles.'],
  'label-title-only': ['Le champ n’a qu’une infobulle (title) comme intitulé : peu fiable et invisible à l’écran.', 'Associer un <label> visible au champ.'],
  'link-in-text-block': ['Le lien ne se distingue du texte que par la couleur.', 'Souligner le lien ou ajouter un autre indice visuel.'],
  'autocomplete-valid': ['La finalité du champ (e-mail, nom…) est mal déclarée : l’aide à la saisie ne fonctionne pas.', 'Utiliser une valeur autocomplete valide.'],
  'qa-sr-lien-generique': ['Le lien s’annonce « en savoir plus », « ici »… : hors contexte (liste des liens du lecteur), on ne sait pas où il mène.', 'Préciser la destination dans le libellé ou via aria-label / aria-describedby.'],
  'qa-sr-noms-identiques': ['Plusieurs liens ou boutons portent exactement le même nom : dans la liste des liens, ils sont indiscernables.', 'Ajouter le contexte (nom du produit…) via aria-label ou aria-describedby.'],
  'qa-sr-alt-fichier': ['L’alternative lue est un nom de fichier ou un texte trop long : bruit inutile pour l’utilisateur.', 'Rédiger une description courte et utile, ou alt="" si décorative.'],
  'qa-sr-icone-seule': ['Le nom annoncé n’est qu’un symbole (×, >, ☰) : le lecteur le lit mal ou pas du tout.', 'Ajouter aria-label (ex. « Fermer », « Menu »).'],
  'qa-sr-ordre-css': ['L’ordre affiché diffère de l’ordre du code : le lecteur lit les éléments dans un ordre déroutant.', 'Aligner l’ordre du code HTML sur l’ordre visuel (éviter order / flex-direction inversé).'],
  'qa-sr-zone-vive-absente': ['Les messages dynamiques (article ajouté, erreur) ne sont pas annoncés : l’utilisateur ne sait pas que l’action a réussi ou échoué.', 'Prévoir role="status" pour les confirmations et role="alert" pour les erreurs.'],
  'qa-kbd-inaccessible': ['L’élément cliquable n’est pas atteignable au clavier, donc ni par le lecteur d’écran en navigation par Tab.', 'Utiliser <button> / <a href>, ou ajouter tabindex="0" et la gestion des touches Entrée / Espace.'],
  'qa-kbd-focus-invisible': ['On ne voit pas où est le focus clavier.', 'Garder ou styler :focus-visible (contour net et contrasté).'],
  'qa-kbd-hors-ecran': ['Le focus arrive sur un élément invisible hors de l’écran : l’utilisateur se perd.', 'Masquer réellement l’élément (display:none, inert) quand il n’est pas affiché.'],
  'qa-kbd-ordre-visuel': ['L’ordre de tabulation revient en arrière dans la page : parcours déroutant.', 'Aligner l’ordre du code sur l’ordre visuel ; éviter les tabindex positifs.'],
  'qa-kbd-modale-vide': ['La boîte de dialogue ouverte ne contient rien d’atteignable au clavier : l’utilisateur est bloqué.', 'Placer le focus dans la boîte à l’ouverture et y rendre les commandes focalisables.']
};
const A11Y_PSEUDO = {
  'qa-sr-sans-nom': { id: 'qa-sr-sans-nom', impact: 'serious', tags: ['wcag412', 'wcag244'], help: 'Élément interactif annoncé sans nom', helpUrl: 'https://www.w3.org/WAI/WCAG22/Understanding/name-role-value.html' },
  'qa-sr-sans-alt': { id: 'qa-sr-sans-alt', impact: 'critical', tags: ['wcag111'], help: 'Image annoncée sans alternative textuelle', helpUrl: 'https://www.w3.org/WAI/WCAG22/Understanding/non-text-content.html' }
};
/** Explication lisible d'un constat : pourquoi c'est non conforme, critère WCAG, correction. */
function a11yExplain(v) {
  const wc = a11yWcagOf(v.tags).split(', ').filter(Boolean);
  const ex = A11Y_EXPLAIN[v.id];
  return {
    titre: typeof axeFr === 'function' && !A11Y_PSEUDO[v.id] ? axeFr(v) : (v.help || v.id),
    pourquoi: ex ? ex[0] : 'Ce point empêche ou gêne l’accès au contenu pour une personne qui utilise un lecteur d’écran ou le clavier. ' + (v.help || ''),
    corriger: ex ? ex[1] : 'Voir la fiche de la règle : ' + (v.helpUrl || v.id),
    critere: wc.length ? wc.map(c => 'WCAG ' + c + (WCAG_NAMES[c] ? ' — ' + WCAG_NAMES[c] : '')).join(' ; ') : 'Bonne pratique (hors critère WCAG)',
    impact: (typeof IMPACT_FR !== 'undefined' && IMPACT_FR[v.impact]) || v.impact || ''
  };
}
/** Zones de la page et leurs constats (types de défauts) ; une zone = un bug. */
function a11ySrZones(audit) {
  const vs = audit.violations || [], Z = audit.srZones;
  const map = new Map();
  const zget = (key, base) => { if (!map.has(key)) map.set(key, { ...base, key, constats: new Map() }); return map.get(key); };
  const push = (z, v, sel) => { if (!z.constats.has(v.id)) z.constats.set(v.id, { v, sels: [] }); const c = z.constats.get(v.id); if (sel && !c.sels.includes(sel)) c.sels.push(sel); };
  if (Z && Z.list) {
    const zl = new Map(Z.list.map(z => [z.key, z]));
    const byRule = new Map(vs.map(v => [v.id, v]));
    for (const n of Z.nodes || []) { const v = byRule.get(n.rule), z = zl.get(n.zone); if (v && z) push(zget(z.key, z), v, n.sel); }
  } else {
    // ancien audit (sans zones) : rapprochement par sélecteur identique à une annonce, sinon un élément = une zone
    const tsel = audit.transcriptSel || [];
    for (const v of vs) for (const nd of v.nodes || []) { const sel = nd.sel || nd.target || ''; const i = tsel.indexOf(sel); push(zget(i >= 0 ? 't' + i : 's' + sel, i >= 0 ? { line: i, label: audit.transcript[i], sel } : { line: -1, label: sel || 'Page', sel }), v, sel); }
  }
  // annonces signalées sans constat rattaché : « sans nom » / « sans alternative »
  for (const i of audit.transcriptBad || []) {
    const line = (audit.transcript || [])[i] || '', key = 't' + i;
    const pseudo = /SANS ALTERNATIVE/.test(line) ? A11Y_PSEUDO['qa-sr-sans-alt'] : /SANS NOM/.test(line) ? A11Y_PSEUDO['qa-sr-sans-nom'] : null;
    const z = map.get(key);
    if (pseudo && !(z && [...z.constats.values()].some(c => /name|alt|label|qa-sr-sans/.test(c.v.id)))) push(zget(key, { line: i, label: line, sel: (audit.transcriptSel || [])[i] || '' }), pseudo, (audit.transcriptSel || [])[i]);
  }
  const ORD = typeof IMPACT_ORDER !== 'undefined' ? IMPACT_ORDER : { critical: 0, serious: 1, moderate: 2, minor: 3 };
  return [...map.values()].map(z => { const cs = [...z.constats.values()]; return { ...z, constats: cs, worst: cs.reduce((m, c) => Math.min(m, ORD[c.v.impact] ?? 9), 9) }; })
    .sort((a, b) => a.worst - b.worst || b.constats.length - a.constats.length || (a.line < 0) - (b.line < 0) || a.line - b.line);
}
/** Anomalie QA-ALM d'une zone : un seul bug qui remonte tous les constats de la zone. */
function a11yZoneAnomaly(audit, z) {
  const ORD = ['critical', 'serious', 'moderate', 'minor'];
  const worst = ORD.find(k => z.constats.some(c => c.v.impact === k)) || 'serious';
  const types = z.constats.map(c => a11yExplain(c.v).titre);
  const label = String(z.label || z.sel || 'zone').replace(/\s+/g, ' ').slice(0, 70);
  return {
    type: 'Accessibilité',
    titre: `[QA][A11Y][Lecteur d’écran] Zone « ${label} » : ${z.constats.length} défaut(s)${z.constats.length > 1 ? ' — ' + z.constats.map(c => c.v.id).join(', ') : ' — ' + types[0]}`,
    gravite: ({ critical: 'Majeure', serious: 'Majeure', moderate: 'Mineure', minor: 'Mineure' }[worst]) + ' (à qualifier)',
    preconditions: '',
    repro: `1. Ouvrir ${audit.url}\n2. Parcourir la page avec un lecteur d’écran (NVDA, JAWS, VoiceOver) ou lancer l’audit d’accessibilité\n3. Atteindre la zone « ${label} »${z.sel ? ' (' + z.sel + ')' : ''}`,
    attendu: 'Conformité : ' + [...new Set(z.constats.map(c => a11yExplain(c.v).critere))].join(' ; '),
    obtenu: `${z.constats.length} type(s) de défaut dans la même zone${z.line >= 0 ? ` — annonce n° ${z.line + 1} : « ${z.label} »` : ''} :\n` + z.constats.map((c, k) => { const e = a11yExplain(c.v); return `${k + 1}. ${e.titre} [${e.impact}] (${c.v.id} · ${e.critere})\n   Pourquoi : ${e.pourquoi}\n   Corriger : ${e.corriger}\n   Éléments : ${c.sels.slice(0, 5).join(' | ') || z.sel}`; }).join('\n'),
    url: audit.url,
    preuves: [`Zone : ${z.sel || label}`, ...z.constats.map(c => `${c.v.id} — ${c.v.helpUrl || ''}`)],
    screenshot: audit.screenshot || null,
    etape: 0,
    env: { date: new Date().toLocaleString((self.qaLoc ? self.qaLoc() : 'fr-FR')), navigateur: 'Chrome', os: navigator.platform || '', resolution: '', compte: 'n/a', url: audit.url }
  };
}
/** HTML : explication des constats d'une zone (réutilisé dans la restitution et dans la liste des zones). */
function a11yZoneConstatsHtml(z) {
  const e = (s) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const COL = { critical: '#b91c1c', serious: '#ea580c', moderate: '#ca8a04', minor: '#2563eb' };
  return z.constats.map(c => { const x = a11yExplain(c.v); return `<div style="margin:4px 0 6px;padding-left:8px;border-left:3px solid ${COL[c.v.impact] || '#999'}"><b style="color:${COL[c.v.impact] || '#555'}">${e(x.impact)}</b> ${e(x.titre)} <span class="meta">${e(c.v.id)} · ${e(x.critere)}</span>
      <div class="meta"><b>Pourquoi c’est non conforme</b> : ${e(x.pourquoi)}</div><div class="meta"><b>Corriger</b> : ${e(x.corriger)}</div>${c.sels.length ? `<div class="meta">Élément(s) : <code>${e(c.sels.slice(0, 3).join(' | '))}</code>${c.sels.length > 3 ? ' …' : ''}</div>` : ''}</div>`; }).join('');
}
/** Bloc « Constats par zone » de la restitution lecteur d'écran. */
function a11ySrZonesHtml(audit) {
  const e = (s) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const zones = a11ySrZones(audit); if (!zones.length) return '';
  const multi = zones.filter(z => z.constats.length > 1).length;
  return `<details open style="margin-top:8px" data-srz-box><summary><b>🧩 Constats par zone — explications et bugs</b> <span class="meta">${zones.length} zone(s)${multi ? ` · ${multi} avec plusieurs types de défauts` : ''}</span></summary>
    <div class="meta">Chaque zone regroupe les défauts d’un même endroit de la page (annonce du lecteur ou région). <b>Un bug par zone</b> : s’il y a plusieurs types de défauts au même endroit, ils sont remontés dans un seul ticket.</div>
    ${zones.map((z, k) => `<div class="mdl" data-srz="${k}" style="margin:6px 0"><b>📍 ${e(String(z.label || z.sel).slice(0, 90))}</b> <span class="meta">${z.line >= 0 ? 'annonce n° ' + (z.line + 1) + ' · ' : ''}${z.constats.length} type(s) de défaut${z.sel ? ` · <code>${e(String(z.sel).slice(0, 80))}</code>` : ''}</span>
      ${a11yZoneConstatsHtml(z)}
      <div class="acts">${z.sel ? `<button data-srz-loc="${k}" title="Montrer la zone sur la page">📍 Localiser</button>` : ''}<button data-srz-bug="${k}">🐞 Créer le bug de cette zone${z.constats.length > 1 ? ` (${z.constats.length} constats)` : ''}</button></div></div>`).join('')}
    <div class="acts"><button class="primary" data-srz-all>🐞 Créer les bugs (un par zone : ${zones.length})</button></div></details>`;
}
/** Branche les boutons « explication / bugs par zone ». */
function a11ySrZonesBind(el, audit, tabId) {
  const box = el.querySelector('[data-srz-box]'); if (!box) return;
  const zones = a11ySrZones(audit);
  const anoOf = (z) => { const an = a11yZoneAnomaly(audit, z); return typeof bugWithGlobal === 'function' ? bugWithGlobal(an, 'Tableau global des constats d’accessibilité de la page', a11yGlobalTableHtml([audit])) : an; };
  const mark = (b, r) => { b.disabled = true; b.textContent = r.dup ? `✔ ${r.id} existe déjà` : `✔ ${r.id} créé dans QA-ALM`; if (typeof bugHtmlButton === 'function') bugHtmlButton(b, [r.id]); };
  box.addEventListener('click', async (ev) => {
    const b = ev.target.closest('button'); if (!b) return;
    if (b.dataset.srzLoc !== undefined) { const z = zones[+b.dataset.srzLoc]; if (tabId != null && z) a11yFollow(tabId, { action: 'show', sel: z.sel, text: z.label }).catch(() => { /* onglet fermé */ }); return; }
    if (typeof createA11yDefect !== 'function') return;
    if (b.dataset.srzBug !== undefined) { b.disabled = true; try { mark(b, await createA11yDefect(anoOf(zones[+b.dataset.srzBug]))); } catch (e) { b.disabled = false; add('err', 'Bug impossible : ' + e.message); } return; }
    if (b.dataset.srzAll !== undefined) {
      b.disabled = true; let n = 0, d = 0; const ids = [];
      try {
        for (let k = 0; k < zones.length; k++) { const r = await createA11yDefect(anoOf(zones[k])); r.dup ? d++ : n++; ids.push(r.id); const one = box.querySelector(`[data-srz-bug="${k}"]`); if (one && !one.disabled) mark(one, r); }
        b.textContent = `✔ ${n} bug(s) créé(s) dans QA-ALM${d ? ` · ${d} déjà existant(s)` : ''}`;
        if (typeof bugHtmlButton === 'function') bugHtmlButton(b, ids, `⬇ ${ids.length} bug(s) en HTML + tableau global`);
      } catch (e) { b.disabled = false; add('err', 'Bugs impossibles : ' + e.message); }
    }
  });
}
