// ✏ Édition des constats d'un tableau de résultats (même principe que le tracking) : corriger attendu / constat / critère / statut,
// ajouter une note, supprimer une ligne du rapport (et la restaurer). Utilisé par le tableau accessibilité et le récapitulatif des agents.

/** Ligne d'édition (formulaire) à insérer sous la ligne éditée. fields = [{k, label, rows}] ; withVerdict = proposer le statut. */
function rowsEditTr(r, ncols, fields, withVerdict) {
  const E = esc;
  return `<tr data-edrow="1"><td colspan="${ncols}" style="border:1px solid #ccc;padding:6px;background:#fffbeb">${fields.map(f => `<label style="display:block;font-weight:400">${E(f.label)}<textarea data-ef="${f.k}" rows="${f.rows || 2}">${E(r[f.k] == null ? '' : r[f.k])}</textarea></label>`).join('')}
    ${withVerdict ? `<label style="display:block;font-weight:400">Statut<select data-ef="verdict"><option value="PASS"${r.verdict === 'PASS' ? ' selected' : ''}>✅ conforme</option><option value="FAIL"${r.verdict === 'FAIL' ? ' selected' : ''}>❌ échec</option><option value="none"${r.verdict === 'none' ? ' selected' : ''}>⚠ à vérifier</option></select></label>` : ''}
    <label style="display:block;font-weight:400">Note de la testeuse<textarea data-ef="note" rows="2" placeholder="Commentaire repris dans l’export et les bugs">${E(r.note || '')}</textarea></label>
    <div class="acts"><button data-ed="ok">💾 Appliquer</button><button data-ed="cancel">Annuler</button></div></td></tr>`;
}
/** Lit le formulaire dans la ligne r ; marque la ligne comme modifiée si une valeur change. */
function rowsEditRead(tr, r, withVerdict) {
  let ch = false;
  tr.querySelectorAll('[data-ef]').forEach(f => { const k = f.dataset.ef; let v = f.value; if (k === 'verdict' && !withVerdict) return; if (String(r[k] == null ? '' : r[k]) !== v) { r[k] = v; ch = true; } });
  if (ch) r.edited = true; return ch;
}
const rowsEditBadge = (r) => (r.edited ? ' <span class="meta" title="Constat modifié par la testeuse">✏ modifié</span>' : '') + (r.note ? `<div class="meta">📝 ${esc(r.note)}</div>` : '');

/** Gestionnaire de colonnes réutilisable : { hidden, names, custom } mémorisé sous storageKey. */
function colsManager(storageKey, BASE, onChange) {
  let cfg = { hidden: [], names: {}, custom: [] };
  const m = {
    all: () => [...BASE.map(([k, t]) => ({ k, t: cfg.names[k] || t })), ...cfg.custom.map(c => ({ k: c.k, t: c.t, custom: true }))],
    vis: () => m.all().filter(c => !cfg.hidden.includes(c.k)),
    head: () => m.vis().map(c => c.t),
    save: async () => { try { await chrome.storage.local.set({ [storageKey]: cfg }); } catch (_) { /* non mémorisé */ } },
    load: () => chrome.storage.local.get(storageKey).then(o => { const sv = o && o[storageKey]; if (sv) { cfg = { hidden: sv.hidden || [], names: sv.names || {}, custom: sv.custom || [] }; onChange(); } }).catch(() => { /* défaut */ }),
    panel: () => `<div class="meta"><b>⚙ Colonnes</b> : afficher, renommer, ajouter une colonne libre (ex. « Avis PO »). Reprises par l’export CSV et le HTML des bugs.</div>${m.all().map(c => `<div style="display:flex;gap:6px;align-items:center;margin:2px 0" data-ck="${esc(c.k)}"><input type="checkbox" data-co="show" style="width:auto" ${cfg.hidden.includes(c.k) ? '' : 'checked'}><input data-co="name" value="${esc(c.t)}" style="flex:1">${c.custom ? '<button data-co="del" title="Supprimer cette colonne">🗑</button>' : ''}</div>`).join('')}<div class="acts"><input data-co="new" placeholder="Nouvelle colonne (ex. Avis PO)" style="flex:1"><button data-co="add">➕ Ajouter</button><button data-co="reset">↺ Par défaut</button></div>`,
    /** Traite un clic / changement du panneau. Retourne true si la table doit être redessinée. */
    handle: async (b, root, rows) => {
      const co = b.dataset.co, ck = b.closest('[data-ck]') && b.closest('[data-ck]').dataset.ck;
      if (co === 'show') { cfg.hidden = cfg.hidden.filter(x => x !== ck); if (!b.checked) { if (m.vis().length <= 1) { b.checked = true; return 'min'; } cfg.hidden.push(ck); } }
      else if (co === 'del') { cfg.custom = cfg.custom.filter(c => c.k !== ck); cfg.hidden = cfg.hidden.filter(x => x !== ck); rows.forEach(x => { if (x.extra) delete x.extra[ck]; }); }
      else if (co === 'add') { const t = root.querySelector('[data-co=new]').value.trim(); if (!t) return 'empty'; cfg.custom.push({ k: 'x' + Date.now().toString(36), t: t.slice(0, 40) }); }
      else if (co === 'reset') cfg = { hidden: [], names: {}, custom: [] };
      else if (co === 'name') { const v = b.value.trim().slice(0, 40); if (!v) return false; const c = cfg.custom.find(x => x.k === ck); if (c) c.t = v; else cfg.names[ck] = v; }
      else return false;
      await m.save(); return true;
    }
  };
  return m;
}

/** Ligne de filtres sous l'en-tête : un champ texte par colonne (insensible à la casse et aux accents). lead = nombre de colonnes fixes avant les colonnes filtrables. */
function rowsFilterTr(cols, flt, lead, trail, opts) {
  opts = opts || {};
  return `<tr data-frow="1">${'<td></td>'.repeat(lead || 0)}${cols.map(c => `<td style="border:1px solid #ccc;padding:1px 2px">${opts[c.k] ? `<select data-af="${esc(c.k)}" style="width:100%;min-width:60px;font-size:11px"><option value="">Tous</option>${opts[c.k].map(v => `<option value="${esc(v)}"${flt[c.k] === v ? ' selected' : ''}>${esc(v)}</option>`).join('')}</select>` : `<input data-af="${esc(c.k)}" value="${esc(flt[c.k] || '')}" placeholder="🔎 contient…" style="width:100%;min-width:60px;font-size:11px">`}</td>`).join('')}${'<td></td>'.repeat(trail || 0)}</tr>`;
}
const rowsNorm = (t) => String(t == null ? '' : t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
/** true si la ligne passe tous les filtres ; cellText(k) donne le texte de la colonne k. */
const rowsPass = (flt, cellText, exact) => Object.keys(flt).every(k => !flt[k] || (exact && exact.includes(k) ? cellText(k) === flt[k] : rowsNorm(cellText(k)).includes(rowsNorm(flt[k]))));
/** Valeurs distinctes affichées dans une colonne (pour la liste de filtre). */
const rowsDistinct = (rows, get) => [...new Set(rows.map(get).filter(v => v !== '' && v != null))].sort((a, b) => String(a).localeCompare(String(b), 'fr'));
