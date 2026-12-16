// 📼 Importer des scénarios / tests ENREGISTRÉS dans un module de test ou d'exécution (ticket de test, création de compte, éditeur de cas…).
// • les scénarios sont repris tels qu'enregistrés (actions rejouables conservées : rien n'est ré-inventé ni ré-exécuté par l'IA) ;
// • leur prérequis propre est ajouté une seule fois, avant eux ; option « enchaîner » = même page, état conservé d'un scénario au suivant ;
// • DONNÉES : les variables {{yopmail.*}} {{data.creation_*}} {{email}} {{var.*}} du scénario sont remplacées à l'exécution ; ici on les affiche,
//   on peut générer de nouvelles données de création (🎲) et, en option, remplacer une adresse yopmail figée par {{yopmail.email}} (copie, jamais le scénario enregistré).
// Aucun secret n'est affiché : les mots de passe de comptes restent masqués.

const SIP_KEY = 'sipPrefs';
const sipEsc = (s) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const SIP_YOPMAIL = /[\w.+-]+@yopmail\.(?:com|fr|net)/gi;

/** Variables {{…}} utilisées par un scénario (textes des cas, étapes, données, actions enregistrées). */
function sipVars(sc) {
  const found = new Set(), lit = new Set();
  const scan = (v) => {
    if (v == null) return;
    if (typeof v === 'string') { (v.match(/\{\{\s*[\w.:-]+\s*\}\}/g) || []).forEach(m => found.add(m.replace(/\s+/g, ''))); (v.match(SIP_YOPMAIL) || []).forEach(m => lit.add(m)); return; }
    if (Array.isArray(v)) { v.forEach(scan); return; }
    if (typeof v === 'object') Object.values(v).forEach(scan);
  };
  scan(((sc.suite && sc.suite.testCases) || []).map(t => ({ t: t.title, p: t.preconditions, d: t.data, s: t.steps, r: t.replay, u: t.startUrl })));
  return { vars: [...found], literal: [...lit] };
}
/** Remplace les adresses yopmail figées par la variable (copie profonde d'un cas). Le rejeu enregistré reste valable (hash recalculé). */
function sipApplyData(c, replaceLiteral) {
  if (!replaceLiteral) return c;
  const hadReplay = !!(c.replay && c.replay.hash === stepsHash(c));
  const walk = (v) => typeof v === 'string' ? v.replace(SIP_YOPMAIL, '{{yopmail.email}}') : Array.isArray(v) ? v.map(walk) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x)])) : v;
  const r = walk(c);
  if (r.replay) r.replay = hadReplay ? { ...r.replay, hash: stepsHash(r) } : null;
  return r;
}
const sipExplain = (v, rows, accs) => {
  let m;
  if (/^\{\{yopmail\.(email|password|inbox|login)\}\}$/.test(v)) return 'identité jetable yopmail, générée à chaque exécution';
  if ((m = v.match(/^\{\{data\.creation_([\w-]+)\}\}$/))) { const r = rows.find(x => x.name === m[1]); return r && r.value !== '' ? 'donnée de création : ' + r.value : '⚠ donnée de création non renseignée (📧 → Données de création)'; }
  if ((m = v.match(/^\{\{(email|password)(?::([\w-]+))?\}\}$/))) { const id = m[2] || 'client', a = accs.find(x => x.id === id); return a && a.email ? `compte « ${id} » (${m[1] === 'email' ? a.email : 'mot de passe masqué'})` : `⚠ compte « ${id} » non configuré (Options → Comptes)`; }
  if (/^\{\{var\./.test(v)) return 'valeur mémorisée pendant l’exécution';
  if (/^\{\{data\./.test(v)) return 'donnée d’exécution (Options)';
  return 'variable remplacée à l’exécution';
};

/**
 * Monte le bloc dans `card`. opts : { actions:[{label, primary, fn(cases, suite, info)}], host? (élément), title? }.
 * Retourne { cases(), suite(), selected() }.
 */
async function sipMount(card, opts = {}) {
  const host = opts.host || document.createElement('div'); if (!opts.host) card.appendChild(host);
  let prefs = {}; try { prefs = (await chrome.storage.local.get(SIP_KEY + (opts.key || '')))[SIP_KEY + (opts.key || '')] || {}; } catch (_) { /* défaut */ }
  const st = { sel: new Set(prefs.sel || []), chain: prefs.chain !== false, draft: !!prefs.draft, lit: prefs.lit !== false, open: !!prefs.open };
  let scns = [];
  const keep = () => { try { chrome.storage.local.set({ [SIP_KEY + (opts.key || '')]: { sel: [...st.sel], chain: st.chain, draft: st.draft, lit: st.lit, open: st.open } }); } catch (_) { /* préférence non conservée */ } };
  const info = () => ({ chain: st.chain });
  const draw = async () => {
    scns = (await getScenarios()).filter(sc => sc.suite && (sc.suite.testCases || []).length);
    st.sel = new Set([...st.sel].filter(id => scns.some(s => s.id === id)));
    const picked = scns.filter(s => st.sel.has(s.id)), rows = typeof getYopCreate === 'function' ? await getYopCreate().catch(() => []) : [];
    const accs = typeof getAccounts === 'function' ? await getAccounts().catch(() => []) : [];
    const V = new Map(), L = new Set(); picked.forEach(sc => { const r = sipVars(sc); r.vars.forEach(v => V.set(v, (V.get(v) || 0) + 1)); r.literal.forEach(x => L.add(x)); });
    host.innerHTML = `<details data-sip="box" ${st.open || st.sel.size ? 'open' : ''} style="border:1px solid var(--bd);border-radius:8px;padding:6px 10px;margin:8px 0"><summary style="cursor:pointer"><b>📼 Importer des scénarios enregistrés</b> <span class="meta">${st.sel.size ? st.sel.size + ' choisi(s)' : scns.length + ' disponible(s)'}</span></summary>
      <div class="meta">${sipEsc(opts.help || 'Reprend des scénarios déjà enregistrés (connexion, création de compte, panier…) sans les réécrire ni les faire rejouer par l’IA : leurs actions enregistrées sont conservées. Le prérequis propre d’un scénario est ajouté une seule fois, avant lui.')}</div>
      ${scns.length ? `<div style="max-height:170px;overflow:auto">${scns.map(sc => { const n = sc.suite.testCases.length; return `<label style="display:flex;gap:6px;align-items:center;font-weight:400;margin:2px 0"><input type="checkbox" data-sipck="${sipEsc(sc.id)}" style="width:auto" ${st.sel.has(sc.id) ? 'checked' : ''}> <span>${sipEsc(sc.name)} <span class="meta">v${sc.version || 1} · ${n} cas${sc.isPrereq ? ' · prérequis' : ''}${sc.prerequisiteId ? ' · a un prérequis' : ''}</span></span></label>`; }).join('')}</div>`
        : '<div class="meta">Aucun scénario enregistré : enregistre un scénario (💾 depuis l’éditeur de cas ou 🗂 Scénarios) pour l’importer ici.</div>'}
      <div style="display:flex;gap:12px;flex-wrap:wrap;margin:4px 0"><label class="meta" style="font-weight:400"><input type="checkbox" data-sipo="chain" style="width:auto" ${st.chain ? 'checked' : ''}> enchaîner sur la même page (état conservé)</label>
        <label class="meta" style="font-weight:400"><input type="checkbox" data-sipo="draft" style="width:auto" ${st.draft ? 'checked' : ''}> inclure les cas non validés</label></div>
      ${picked.length ? `<div class="sh">📊 Données appliquées</div>
        ${V.size ? `<table class="ihm" style="font-size:12px;width:100%"><tbody>${[...V.keys()].map(v => `<tr><td><code>${sipEsc(v)}</code></td><td class="meta">${sipEsc(sipExplain(v, rows, accs))}</td></tr>`).join('')}</tbody></table>` : '<div class="meta">Aucune variable dans ces scénarios : leurs valeurs enregistrées sont jouées telles quelles.</div>'}
        ${L.size ? `<div class="meta" style="margin-top:4px">⚠ Adresse(s) yopmail figée(s) dans l’enregistrement : <code>${sipEsc([...L].slice(0, 3).join(', '))}</code> — un compte déjà créé ne peut pas être recréé.</div>
          <label class="meta" style="font-weight:400"><input type="checkbox" data-sipo="lit" style="width:auto" ${st.lit ? 'checked' : ''}> les remplacer par une nouvelle identité <code>{{yopmail.email}}</code> à chaque exécution (copie : le scénario enregistré n’est pas modifié)</label>` : ''}
        <div class="acts"><button data-sip="gen" title="Remplit des valeurs fictives cohérentes (SIRET valide, date, téléphone…) dans 📧 Données de création et les applique à l’exécution">🎲 Générer des données de création</button></div>` : ''}
      <div class="acts">${(opts.actions || []).map((a, i) => `<button ${a.primary ? 'class="primary"' : ''} data-sipact="${i}" ${picked.length ? '' : 'disabled'}>${sipEsc(a.label)}</button>`).join('')}</div>
      <div class="meta" data-sip="msg"></div></details>`;
  };
  const build = async () => {
    const picked = scns.filter(s => st.sel.has(s.id)); if (!picked.length) return null;
    const suite = await combineScenarios(picked, { chain: st.chain, includeDraft: st.draft, name: opts.name || 'Scénarios importés' });
    if (!suite) return null;
    suite.testCases = suite.testCases.map(c => sipApplyData(c, st.lit));
    return suite;
  };
  host.addEventListener('toggle', (e) => { if (e.target.dataset && e.target.dataset.sip === 'box') { st.open = e.target.open; keep(); } }, true);
  host.addEventListener('change', async (e) => {
    const d = e.target.dataset || {};
    if (d.sipck) { e.target.checked ? st.sel.add(d.sipck) : st.sel.delete(d.sipck); }
    else if (d.sipo) st[d.sipo] = e.target.checked; else return;
    keep(); await draw();
  });
  host.addEventListener('click', async (e) => {
    const b = e.target.closest('button'); if (!b) return; const msg = (t) => { const m = host.querySelector('[data-sip=msg]'); if (m) m.textContent = t; };
    if (b.dataset.sip === 'gen') {
      try { const rows = await getYopCreate(); const out = await saveYopCreate(yopSampleRows(rows)); if (typeof loadExecData === 'function') execDataMap = (await loadExecData()).map; await draw(); msg(`🎲 ${out.length} donnée(s) de création générée(s) et appliquée(s) ({{data.creation_…}}) ; l’identité yopmail se renouvelle à chaque exécution.`); } catch (err) { msg('❌ ' + err.message); }
      return;
    }
    if (b.dataset.sipact === undefined) return;
    const a = (opts.actions || [])[+b.dataset.sipact]; if (!a) return;
    b.disabled = true;
    try {
      if (typeof run !== 'undefined' && run && a.needsIdle !== false) { msg('⚠ Une exécution est déjà en cours.'); return; }
      const suite = await build(); if (!suite) { msg('⚠ Aucun cas prêt (valide les cas du scénario ou coche « inclure les cas non validés »).'); return; }
      msg(`✔ ${suite.testCases.length} cas importé(s) de ${st.sel.size} scénario(s).`);
      await a.fn(suite.testCases, suite, info());
    } catch (err) { msg('❌ ' + err.message); } finally { b.disabled = false; }
  });
  await draw();
  return { host, selected: () => [...st.sel], async suite() { await draw(); return build(); }, async cases() { if (!st.sel.size) return []; await draw(); const s = await build(); return s ? s.testCases : []; }, refresh: draw };
}
