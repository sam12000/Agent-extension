// ♿ RGAA (partie du module Accessibilité) : audit sur les 106 critères du RGAA (référentiel intégré, mettable à jour).
// Principe honnête : l'outil automatique (axe-core + clavier + lecteur d'écran simulés) ne couvre qu'une partie des critères.
//  ❌ Non conforme détecté   : une règle outillée liée au critère est en violation sur la page.
//  ⚠ À vérifier             : une règle outillée est « incomplète » (doute) sur la page.
//  🟢 Aucun défaut détecté   : les règles outillées passent, mais la conformité reste à valider par un humain.
//  🖐 À contrôler à la main  : aucun contrôle automatique pour ce critère.
// La testeuse juge chaque critère (C / NC / NA) ; le taux de conformité = C / (C + NC) sur les critères jugés.
// Référentiel : stockage « rgaaRef » (importé / mis à jour par URL ou fichier criteres.json DINUM), sinon version intégrée (rgaa-data.js).
// Résultats par page : stockage « rgaaState ».

const RGAA_DEFAULT_URL = 'https://raw.githubusercontent.com/DISIC/accessibilite.numerique.gouv.fr/main/RGAA/criteres.json';
/** Règle axe-core (ou contrôle maison) → critères RGAA. Table modifiable : un référentiel importé peut fournir sa propre clé « axeMap ». */
const RGAA_AXE_MAP = {
  'image-alt': ['1.1'], 'input-image-alt': ['1.1'], 'role-img-alt': ['1.1'], 'svg-img-alt': ['1.1'], 'area-alt': ['1.1'], 'object-alt': ['1.1'], 'qa-sr-sans-alt': ['1.1'], 'qa-sr-alt-fichier': ['1.3'],
  'frame-title': ['2.1'], 'frame-title-unique': ['2.2'],
  'color-contrast': ['3.2'], 'link-in-text-block': ['10.6'],
  'video-caption': ['4.3'], 'no-autoplay-audio': ['4.10'],
  'table-duplicate-name': ['5.4'], 'table-fake-caption': ['5.4'], 'td-headers-attr': ['5.7'], 'th-has-data-cells': ['5.7'], 'scope-attr-valid': ['5.7'], 'td-has-header': ['5.7'],
  'link-name': ['6.1', '6.2'], 'identical-links-same-purpose': ['6.1'], 'qa-sr-sans-nom': ['6.1'], 'qa-sr-icone-seule': ['6.1'], 'qa-sr-lien-generique': ['6.1'], 'qa-sr-noms-identiques': ['6.1'],
  'aria-allowed-attr': ['7.1'], 'aria-allowed-role': ['7.1'], 'aria-valid-attr': ['7.1'], 'aria-valid-attr-value': ['7.1'], 'aria-required-attr': ['7.1'], 'aria-required-children': ['7.1'], 'aria-required-parent': ['7.1'], 'aria-roles': ['7.1'],
  'aria-hidden-focus': ['7.1'], 'aria-command-name': ['7.1'], 'aria-input-field-name': ['7.1'], 'aria-toggle-field-name': ['7.1'], 'aria-dialog-name': ['7.1'], 'aria-tooltip-name': ['7.1'], 'nested-interactive': ['7.1'],
  'scrollable-region-focusable': ['7.3'], 'qa-kbd-inaccessible': ['7.3'], 'qa-kbd-modale-vide': ['7.3'], 'qa-sr-zone-vive-absente': ['7.5'],
  'html-has-lang': ['8.3'], 'html-lang-valid': ['8.4'], 'valid-lang': ['8.8'], 'document-title': ['8.5'], 'duplicate-id': ['8.2'], 'duplicate-id-active': ['8.2'], 'duplicate-id-aria': ['8.2'],
  'heading-order': ['9.1'], 'empty-heading': ['9.1'], 'page-has-heading-one': ['9.1'], 'p-as-heading': ['9.1'],
  'region': ['9.2'], 'landmark-one-main': ['9.2'], 'landmark-unique': ['9.2'], 'landmark-no-duplicate-banner': ['9.2'], 'landmark-no-duplicate-contentinfo': ['9.2'], 'landmark-no-duplicate-main': ['9.2'],
  'list': ['9.3'], 'listitem': ['9.3'], 'definition-list': ['9.3'], 'dlitem': ['9.3'],
  'meta-viewport': ['10.4'], 'qa-kbd-focus-invisible': ['10.7'], 'avoid-inline-spacing': ['10.12'],
  'label': ['11.1'], 'select-name': ['11.1'], 'label-title-only': ['11.1'], 'form-field-multiple-labels': ['11.2'], 'button-name': ['11.9'], 'input-button-name': ['11.9'], 'autocomplete-valid': ['11.13'],
  'bypass': ['12.7'], 'skip-link': ['12.7'], 'tabindex': ['12.8'], 'focus-order-semantics': ['12.8'], 'qa-kbd-ordre-visuel': ['12.8'], 'qa-kbd-hors-ecran': ['12.8'],
  'meta-refresh': ['13.1'], 'meta-refresh-no-exceptions': ['13.1'], 'blink': ['13.8'], 'marquee': ['13.8'], 'css-orientation-lock': ['13.9']
};
const RGAA_STATUS = {
  nc: { icon: '❌', label: 'Non conforme (détecté)', color: '#fee2e2' },
  check: { icon: '⚠', label: 'À vérifier (doute outil)', color: '#fef3c7' },
  okauto: { icon: '🟢', label: 'Aucun défaut détecté (à valider)', color: '#dcfce7' },
  na: { icon: '⚪', label: 'Aucun élément concerné (NA proposé)', color: '#eef2ff' },
  manual: { icon: '🖐', label: 'À contrôler à la main', color: '#f1f5f9' }
};
const RGAA_JUDGE = { C: 'Conforme', NC: 'Non conforme', NA: 'Non applicable' };

/** Normalise un référentiel : format DINUM officiel (topics → criteria → criterium) ou format interne (criteria[]). */
function rgaaParseRef(j) {
  if (!j || typeof j !== 'object') throw new Error('Fichier illisible (JSON attendu).');
  let themes = [], criteria = [];
  if (Array.isArray(j.topics)) {
    const clean = (s) => String(s || '').replace(/\[([^\]]+)\]\(#[^)]*\)/g, '$1').replace(/`/g, '').trim();
    for (const t of j.topics) {
      themes.push({ n: Number(t.number), name: String(t.topic || '') });
      for (const c of (t.criteria || [])) { const k = c.criterium || c; const refs = []; (k.references || []).forEach(r => (r.wcag || []).forEach(w => { const m = /^[\d.]+/.exec(w); if (m) refs.push(m[0]); })); criteria.push({ id: `${t.number}.${k.number}`, t: Number(t.number), title: clean(k.title), wcag: refs, tests: Object.entries(k.tests || {}).map(([n, l]) => ({ id: `${t.number}.${k.number}.${n}`, text: clean([].concat(l).join(' ')) })) }); }
    }
  } else if (Array.isArray(j.criteria) && Array.isArray(j.themes)) { themes = j.themes; criteria = j.criteria; }
  else throw new Error('Format inconnu : attendu criteres.json (DINUM) ou { themes, criteria }.');
  if (!criteria.length) throw new Error('Aucun critère trouvé dans ce fichier.');
  const version = (j.version && typeof j.version !== 'object') ? String(j.version) : (j.wcag && j.wcag.version ? 'WCAG ' + j.wcag.version : '');
  return { version: version || 'importée', source: j.source || 'import', themes, criteria, axeMap: j.axeMap && typeof j.axeMap === 'object' ? j.axeMap : null };
}
async function rgaaGetRef() {
  try { const { rgaaRef } = await chrome.storage.local.get('rgaaRef'); if (rgaaRef && rgaaRef.ref && rgaaRef.ref.criteria && rgaaRef.ref.criteria.length) return { ...rgaaRef.ref, updatedAt: rgaaRef.updatedAt, custom: true }; } catch (_) { /* défaut */ }
  return { ...RGAA_BUILTIN, updatedAt: '', custom: false, axeMap: null };
}
async function rgaaSetRef(ref) { if (ref) await chrome.storage.local.set({ rgaaRef: { ref, updatedAt: new Date().toISOString() } }); else await chrome.storage.local.remove('rgaaRef'); }
async function rgaaLoadState() { try { return (await chrome.storage.local.get('rgaaState')).rgaaState || {}; } catch (_) { return {}; } }
async function rgaaSaveState(st) {
  const keys = Object.keys(st).sort((a, b) => String(st[b].at).localeCompare(String(st[a].at)));
  keys.slice(30).forEach(k => delete st[k]);
  await chrome.storage.local.set({ rgaaState: st });
}

/** Rapproche le résultat d'audit (violations, incomplete, passIds) des critères. Renvoie { [id]: { st, rules, n } }. */
function rgaaDetect(ref, audit) {
  const map = { ...RGAA_AXE_MAP, ...(ref.axeMap || {}) };
  const det = {}; const ids = new Set(ref.criteria.map(c => c.id));
  const ensure = (id) => (det[id] = det[id] || { st: 'manual', rules: [], n: 0, tooled: [] });
  Object.entries(map).forEach(([rule, list]) => list.forEach(id => { if (ids.has(id)) ensure(id).tooled.push(rule); }));
  const rank = { manual: 0, okauto: 1, check: 2, nc: 3 };
  const up = (id, st, rule, n) => { const d = ensure(id); if (rank[st] > rank[d.st]) d.st = st; if (st === 'nc' || st === 'check') { d.rules.push(rule); d.n += n || 0; } };
  const passed = new Set(audit.passIds || []);
  (audit.violations || []).forEach(v => (map[v.id] || []).forEach(id => ids.has(id) && up(id, 'nc', v.id, v.count || (v.nodes || []).length || 1)));
  (audit.incomplete || []).forEach(v => (map[v.id] || []).forEach(id => ids.has(id) && up(id, 'check', v.id, (v.nodes || []).length || 1)));
  (audit.incompleteIds || []).forEach(rule => (map[rule] || []).forEach(id => ids.has(id) && up(id, 'check', rule, 0)));
  // règles outillées passées sans violation ni doute : « aucun défaut détecté »
  Object.keys(det).forEach(id => { const d = det[id]; if (d.st === 'manual' && d.tooled.some(r => passed.has(r))) d.st = 'okauto'; });
  return det;
}
/** Statut final d'un critère (le jugement humain prime sur le résultat automatique). */
function rgaaFinal(det, man) {
  const m = man && man.j; if (m) return { code: m, auto: false };
  if (det && det.st === 'nc') return { code: 'NC', auto: true };
  return { code: '', auto: false };
}
function rgaaStats(ref, det, manual) {
  let C = 0, NC = 0, NA = 0, todo = 0, tooled = 0;
  ref.criteria.forEach(c => { const d = det[c.id]; if (d && d.tooled.length) tooled++; const f = rgaaFinal(d, manual[c.id]); if (f.code === 'C') C++; else if (f.code === 'NC') NC++; else if (f.code === 'NA') NA++; else todo++; });
  const meth = { auto: 0, na: 0, ia: 0, guide: 0 }, covered = ref.criteria.filter(c => { const d = det[c.id]; if (d && meth[d.method] != null) meth[d.method]++; return d && d.st !== 'manual'; }).length;
  const ai = ref.criteria.filter(c => manual[c.id] && manual[c.id].ai).length;
  return { C, NC, NA, todo, tooled, meth, covered, ai, total: ref.criteria.length, rate: C + NC ? Math.round(C / (C + NC) * 1000) / 10 : null };
}
function rgaaRows(ref, det, manual) {
  return ref.criteria.map(c => { const d = det[c.id] || { st: 'manual', rules: [], n: 0, tooled: [] }; const m = manual[c.id] || {}; const f = rgaaFinal(d, m);
    return { id: c.id, theme: (ref.themes.find(t => t.n === c.t) || {}).name || String(c.t), title: c.title, wcag: (c.wcag || []).join(' '), auto: d.st, rules: [...new Set(d.rules)].join(' '), n: d.n, tooled: d.tooled.length, method: d.method || 'guide', concerned: d.concerned || 0, why: (d.why || []).join(' ; '), ai: m.ai || null, judge: m.j || '', note: m.note || '', final: f.code || '—' }; });
}
const rgaaCsv = (rows) => '﻿' + ['Critère;Thème;Intitulé;Méthode;Contrôle automatique;Éléments concernés;Constats;Règles en cause;Occurrences;Proposition IA;Jugement;Statut final;Note;WCAG liés',
  ...rows.map(r => [r.id, r.theme, r.title, (RGAA_METHODS[r.method] || {}).label || '', RGAA_STATUS[r.auto].label, r.concerned, r.why, r.rules, r.n, r.ai ? r.ai.j + ' — ' + r.ai.why : '', RGAA_JUDGE[r.judge] || '', r.final, r.note, r.wcag].map(x => '"' + String(x == null ? '' : x).replace(/"/g, '""').replace(/\r?\n/g, ' ') + '"').join(';'))].join('\r\n');
const RGAA_FINAL = { C: { l: 'Conforme', c: '#15803d', i: '✅' }, NC: { l: 'Non conforme', c: '#e31e24', i: '❌' }, NA: { l: 'Non applicable', c: '#6b7280', i: '➖' }, '—': { l: 'Non jugé', c: '#ca8a04', i: '✍' } };
/** Rapport spécial RGAA (même forme que le rapport d'accessibilité : tableau Action / Résultat / Statut, puis détail), avec graphes de répartition. Styles en ligne : identique dans le panneau et dans l'export HTML. */
function rgaaReportBody(ref, page, rows, st) {
  const e = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const th = 'text-align:left;padding:4px 6px;border-bottom:2px solid #ccc', td = 'padding:4px 6px;border-bottom:1px solid #eee;vertical-align:top';
  const total = rows.length || 1, pct = (n) => Math.round(n / total * 1000) / 10;
  const cnt = { C: st.C, NC: st.NC, NA: st.NA, '—': st.todo };
  // Donut : répartition des 106 critères par état de conformité
  let off = 25; const seg = Object.keys(RGAA_FINAL).map(k => { const p = pct(cnt[k]); const o = `<circle r="15.9155" cx="21" cy="21" fill="none" stroke="${RGAA_FINAL[k].c}" stroke-width="7" stroke-dasharray="${p} ${100 - p}" stroke-dashoffset="${off}"><title>${RGAA_FINAL[k].l} : ${cnt[k]} (${p} %)</title></circle>`; off -= p; return o; }).join('');
  const donut = `<svg viewBox="0 0 42 42" width="150" height="150" role="img" aria-label="Répartition des critères RGAA par état de conformité"><circle r="15.9155" cx="21" cy="21" fill="none" stroke="#eee" stroke-width="7"/>${seg}<text x="21" y="20" text-anchor="middle" font-size="6" font-weight="700" fill="#1d1d1d">${st.rate != null ? st.rate + ' %' : '—'}</text><text x="21" y="26" text-anchor="middle" font-size="2.3" fill="#6b6b6b">conformité (jugés)</text></svg>`;
  const legend = Object.keys(RGAA_FINAL).map(k => `<div style="margin:2px 0"><span style="display:inline-block;width:11px;height:11px;background:${RGAA_FINAL[k].c};border-radius:2px;margin-right:6px"></span>${RGAA_FINAL[k].i} <b>${RGAA_FINAL[k].l}</b> : ${cnt[k]} critère(s) — <b>${pct(cnt[k])} %</b></div>`).join('');
  // Barres par thème (critères par état)
  const themes = [...new Set(rows.map(r => r.theme))];
  const bars = themes.map(t => { const rs = rows.filter(r => r.theme === t), n = rs.length, c = (k) => rs.filter(r => r.final === k).length; const j = c('C') + c('NC'), rate = j ? Math.round(c('C') / j * 100) : null;
    return `<div style="display:flex;align-items:center;gap:6px;margin:3px 0;font-size:11px"><div style="width:190px;flex:none">${e(t)}</div><div style="flex:1;display:flex;height:14px;background:#eee;border-radius:3px;overflow:hidden">${Object.keys(RGAA_FINAL).map(k => c(k) ? `<div title="${RGAA_FINAL[k].l} : ${c(k)}" style="width:${c(k) / n * 100}%;background:${RGAA_FINAL[k].c}"></div>` : '').join('')}</div><div style="width:92px;flex:none;text-align:right">${rate != null ? rate + ' % conf.' : '—'} <span style="color:#6b6b6b">(${n})</span></div></div>`; }).join('');
  // Contrôle automatique : ce que l'outil a vu
  const au = { nc: 0, check: 0, okauto: 0, na: 0, manual: 0 }; rows.forEach(r => { au[r.auto]++; });
  const autoBar = ['nc', 'check', 'okauto', 'na', 'manual'].map(k => au[k] ? `<div title="${RGAA_STATUS[k].label} : ${au[k]}" style="width:${au[k] / total * 100}%;background:${{ nc: '#e31e24', check: '#ca8a04', okauto: '#86c79a', na: '#a5b4fc', manual: '#b8c0cc' }[k]}"></div>` : '').join('');
  const autoLeg = ['nc', 'check', 'okauto', 'na', 'manual'].map(k => `${RGAA_STATUS[k].icon} ${RGAA_STATUS[k].label} : <b>${au[k]}</b> (${pct(au[k])} %)`).join(' · ');
  const checks = [
    ['Référentiel', `RGAA ${ref.version} — ${rows.length} critères, ${themes.length} thèmes`, 'Info'],
    ['Couverture : critères traités par l’outil', `${st.covered} sur ${rows.length} (${pct(st.covered)} %) : 🤖 ${st.meth.auto} contrôle(s) automatique(s) · ⚪ ${st.meth.na} sans élément concerné · 🧠 ${st.meth.ia} jugement assisté IA · 🧭 ${st.meth.guide} parcours guidé`, 'Info'],
    ['Propositions IA (à valider)', `${st.ai} critère(s)`, 'Info'],
    ['Critères jugés (humain ou détection)', `${st.C + st.NC + st.NA} sur ${rows.length} (${pct(st.C + st.NC + st.NA)} %)`, st.todo ? 'Info' : 'OK'],
    ['Critères non conformes', `${st.NC} (${pct(st.NC)} %)`, st.NC ? 'Écart' : 'OK'],
    ['Taux de conformité (C ÷ (C + NC))', st.rate != null ? st.rate + ' %' : 'non calculable (aucun critère jugé)', st.rate == null ? 'Info' : st.rate === 100 ? 'OK' : 'Écart'],
    ['Critères restant à juger', `${st.todo} (${pct(st.todo)} %)`, st.todo ? 'Info' : 'OK']
  ];
  const STAT = { OK: '#15803d', 'Écart': '#e31e24', Info: '#6b6b6b' };
  const table = `<table style="width:100%;border-collapse:collapse;font-size:12px;margin:6px 0"><tr><th style="${th}">Action</th><th style="${th}">Résultat</th><th style="${th}">Statut</th></tr>${checks.map(([a, b, s]) => `<tr><td style="${td}">${e(a)}</td><td style="${td}">${e(b)}</td><td style="${td};white-space:nowrap"><b style="color:${STAT[s]}">${s === 'OK' ? '✅ OK' : s === 'Écart' ? '❌ Écart' : 'ℹ Info'}</b></td></tr>`).join('')}</table>`;
  const detail = themes.map(t => { const rs = rows.filter(r => r.theme === t);
    return `<details open style="margin:6px 0;border-left:3px solid #1f3a5f;padding-left:6px"><summary><b>${e(t)}</b> <span style="color:#6b6b6b;font-size:11px">[${rs.filter(r => r.final === 'C').length} C · ${rs.filter(r => r.final === 'NC').length} NC · ${rs.filter(r => r.final === 'NA').length} NA · ${rs.filter(r => r.final === '—').length} non jugé(s)]</span></summary>
      <table style="width:100%;border-collapse:collapse;font-size:12px;margin:4px 0"><tr><th style="${th}">Critère</th><th style="${th}">Nom de la règle</th><th style="${th}">État de conformité</th><th style="${th}">Contrôle auto</th></tr>${rs.map(r => { const f = RGAA_FINAL[r.final] || RGAA_FINAL['—']; return `<tr><td style="${td};white-space:nowrap"><b>${e(r.id)}</b></td><td style="${td}">${e(r.title)}${r.wcag ? `<div style="color:#6b6b6b;font-size:11px">WCAG ${e(r.wcag)}</div>` : ''}${r.note ? `<div style="font-size:11px">📝 ${e(r.note)}</div>` : ''}</td><td style="${td};white-space:nowrap"><b style="color:${f.c}">${f.i} ${f.l}</b></td><td style="${td};font-size:11px">${RGAA_STATUS[r.auto].icon} ${e(RGAA_STATUS[r.auto].label)}${r.rules ? `<div><code>${e(r.rules)}</code>${r.n ? ' · ' + r.n + ' occ.' : ''}</div>` : ''}</td></tr>`; }).join('')}</table></details>`; }).join('');
  return `<h3>♿ Rapport RGAA ${e(ref.version)} — les ${rows.length} critères</h3><div style="color:#6b6b6b;font-size:12px">${e(page.title || '')} · ${e(page.url)} · généré le ${e(new Date().toLocaleString((self.qaLoc ? self.qaLoc() : 'fr-FR')))}</div>${table}
    <h4 style="margin:12px 0 4px">Résultat d’exécution</h4><div style="display:flex;gap:18px;align-items:center;flex-wrap:wrap">${donut}<div style="font-size:12px">${legend}</div></div>
    <h4 style="margin:12px 0 4px">Par thème</h4>${bars}
    <h4 style="margin:12px 0 4px">Ce que l’outil automatique a vu</h4><div style="display:flex;height:16px;background:#eee;border-radius:3px;overflow:hidden;max-width:620px">${autoBar}</div><div style="font-size:11px;margin-top:3px">${autoLeg}</div>
    <h4 style="margin:12px 0 4px">Détail des critères</h4>${detail}
    <p style="color:#6b6b6b;font-size:11px">Le contrôle automatique est partiel : « Conforme » ne figure que pour les critères jugés par une personne. Taux = C ÷ (C + NC), critères non applicables exclus.</p>`;
}
const rgaaHtml = (ref, page, rows, st) => `<!doctype html><html lang="fr"><meta charset="utf-8"><title>Rapport RGAA ${String(ref.version).replace(/</g, '')}</title><body style="font:14px/1.45 system-ui,sans-serif;margin:20px;max-width:1000px;color:#1d1d1d">${rgaaReportBody(ref, page, rows, st)}</body></html>`;

async function openRgaaCard(opts) {
  if (typeof run !== 'undefined' && run) return;
  const tab = await getTab().catch(() => null);
  const ok = tab && /^https?:/.test(tab.url || '');
  let ref = await rgaaGetRef();
  // Mode « ticket accessibilité » : l'audit complet est lancé, mais le tableau, le parcours guidé, les statistiques et le rapport ne portent que sur les critères du ticket.
  const only = opts && Array.isArray(opts.only) && opts.only.length ? new Set(opts.only) : null;
  const V = () => (only ? { ...ref, criteria: ref.criteria.filter(c => only.has(c.id)) } : ref);
  const card = add('plan card-in', `<h3>♿ Audit RGAA — ${only ? only.size + ' critère(s) du ticket ' + esc((opts.ticket && opts.ticket.key) || '') : 'les 106 critères'}</h3>${only && opts.ticket ? `<div class="meta">🎫 ${esc(opts.ticket.key || '')} ${esc(opts.ticket.summary || '')} — critères à tester : ${[...only].map(esc).join(', ')}. Le reste du référentiel n’est pas affiché.</div>` : ''}
    <div class="meta">Les contrôles automatiques couvrent <b>une partie</b> des critères ; les autres se jugent à la main dans le tableau. Seuls les critères jugés (C / NC / NA) entrent dans le taux de conformité.</div>
    <fieldset style="border:1px solid var(--bd);border-radius:8px;padding:6px 10px;margin:8px 0"><legend><b>📄 Page</b></legend>${ok ? `<div><b>${esc(String(tab.title || '').slice(0, 90))}</b></div><div class="meta" style="word-break:break-all">${esc(tab.url)}</div>` : '<div class="meta" style="color:#b91c1c">⚠ Ouvre une page web (http/https) puis rouvre ce module.</div>'}
      <label>🎯 Portée <span class="meta">(vide = page entière ; sinon un bloc, sélecteur CSS)</span><input data-rg="scope" value="${esc((opts && opts.scope) || '')}" placeholder="#bloc, .zone, footer"></label>
      <div class="meta">Avec un bloc : l’audit automatique, le clavier et le lecteur d’écran sont limités au bloc ; la collecte des 106 critères reste faite sur la page entière.</div></fieldset>
    <details style="border:1px solid var(--bd);border-radius:8px;padding:6px 10px;margin:8px 0"><summary style="cursor:pointer"><b>📚 Référentiel</b> <span class="meta" data-rg="refsum"></span></summary>
      <label>URL de mise à jour (criteres.json DINUM)<input data-rg="url" value="${esc(RGAA_DEFAULT_URL)}"></label>
      <div class="acts"><button data-rg="upd">🔄 Mettre à jour depuis l’URL</button><button data-rg="imp">📂 Importer un fichier JSON</button><button data-rg="rst">↩ Version intégrée</button><button data-rg="expref">⬇ Exporter le référentiel</button></div>
      <input type="file" data-rg="file" accept=".json,application/json" hidden>
      <div class="meta">Le fichier peut aussi contenir « axeMap » ({ "règle-axe": ["1.1"] }) pour adapter le rapprochement règles ↔ critères.</div>
    </details>
    <div class="acts"><button class="primary" data-rg="go" ${ok ? '' : 'disabled data-why="Ouvre d’abord une page du site (adresse http ou https) dans l’onglet à tester"'}>▶ Lancer l’audit sur cette page</button><button data-rg="old">🗂 Pages déjà auditées</button></div>
    <div class="meta" data-rg="msg"></div><div data-rg="out"></div>`, true);
  const q = (k) => card.querySelector(`[data-rg=${k}]`);
  const refSum = () => { q('refsum').textContent = `— RGAA ${ref.version} · ${ref.criteria.length} critères${ref.custom ? ' · mis à jour le ' + new Date(ref.updatedAt).toLocaleDateString((self.qaLoc ? self.qaLoc() : 'fr-FR')) : ' · version intégrée'}`; };
  refSum();
  const adopt = async (j, src) => { const r = rgaaParseRef(j); if (!r.source || r.source === 'import') r.source = src; await rgaaSetRef(r); ref = await rgaaGetRef(); refSum(); q('msg').textContent = `✔ Référentiel ${ref.version} chargé : ${ref.criteria.length} critères${ref.criteria.length !== 106 ? ' (⚠ le RGAA 4.1 en compte 106)' : ''}.`; };
  q('upd').onclick = async () => { q('msg').textContent = '⏳ Téléchargement…'; try { const r = await fetch(q('url').value.trim(), { cache: 'no-store' }); if (!r.ok) throw new Error('HTTP ' + r.status); await adopt(await r.json(), q('url').value.trim()); } catch (e) { q('msg').textContent = '❌ Mise à jour impossible : ' + e.message + ' — importe le fichier à la main.'; } };
  q('imp').onclick = () => q('file').click();
  q('file').onchange = async () => { const f = q('file').files[0]; if (!f) return; try { await adopt(JSON.parse(await f.text()), 'fichier ' + f.name); } catch (e) { q('msg').textContent = '❌ ' + e.message; } q('file').value = ''; };
  q('rst').onclick = async () => { await rgaaSetRef(null); ref = await rgaaGetRef(); refSum(); q('msg').textContent = '↩ Référentiel intégré rétabli.'; };
  q('expref').onclick = () => download(JSON.stringify({ version: ref.version, source: ref.source, themes: ref.themes, criteria: ref.criteria, axeMap: { ...RGAA_AXE_MAP, ...(ref.axeMap || {}) } }, null, 1), 'referentiel-rgaa.json', 'application/json');

  /** Affiche le tableau des 106 critères pour une page (état = { url, title, det, man }). */
  const show = (S) => {
    const out = q('out'); const filt = { f: 'all', th: 'all' };
    const draw = () => {
      const rows = rgaaRows(V(), S.det, S.man); const st = rgaaStats(V(), S.det, S.man);
      const vis = rows.filter(r => (filt.f === 'all' || (filt.f === 'todo' ? r.final === '—' : filt.f === 'nc' ? r.final === 'NC' || r.auto === 'nc' : filt.f === 'guide' ? r.method === 'guide' || r.method === 'ia' : r.auto === filt.f)) && (filt.th === 'all' || r.theme === filt.th));
      const themes = [...new Set(rows.map(r => r.theme))];
      out.innerHTML = `<div style="margin:8px 0"><b>${st.rate != null ? st.rate + ' %' : '—'}</b> de conformité provisoire · ✅ ${st.C} C · ❌ ${st.NC} NC · ➖ ${st.NA} NA · ✍ ${st.todo} à juger <span class="meta">(couverture automatique : ${st.tooled}/${st.total} critères outillés)</span></div>
      <div style="display:flex;gap:6px;flex-wrap:wrap;margin:6px 0"><select data-rf="f"><option value="all">Tous les critères</option><option value="nc">❌ Non conformes / détectés</option><option value="check">⚠ À vérifier</option><option value="na">⚪ NA proposés</option><option value="guide">🧭 Parcours guidé</option><option value="okauto">🟢 Aucun défaut détecté</option><option value="manual">🖐 À contrôler à la main</option><option value="todo">✍ Pas encore jugés</option></select>
      <select data-rf="th"><option value="all">Tous les thèmes</option>${themes.map(t => `<option ${filt.th === t ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></div>
      <div style="max-height:420px;overflow:auto"><table class="ihm" style="font-size:12px;width:100%"><thead><tr><th>#</th><th>Critère</th><th>Auto</th><th>Méthode</th><th>Jugement</th></tr></thead><tbody>${vis.map(r => `<tr style="background:${RGAA_STATUS[r.auto].color}"><td><b>${esc(r.id)}</b></td><td>${esc(r.title)}<div class="meta">${esc(r.theme)}${r.rules ? ' · règles : ' + esc(r.rules) + (r.n ? ' (' + r.n + ')' : '') : ''}${r.wcag ? ' · WCAG ' + esc(r.wcag) : ''}${r.concerned ? ' · ' + r.concerned + ' élément(s) concerné(s)' : ''}</div>${r.why ? `<div class="meta">🔎 ${esc(r.why)}</div>` : ''}${r.ai ? `<div class="meta">🧠 IA : <b>${esc(r.ai.j)}</b> — ${esc(r.ai.why)}</div>` : ''}<input data-rn="${esc(r.id)}" value="${esc(r.note)}" placeholder="Note / preuve" style="width:100%;font-size:11px"></td><td title="${esc(RGAA_STATUS[r.auto].label)}">${RGAA_STATUS[r.auto].icon}</td><td title="${esc((RGAA_METHODS[r.method] || {}).label || '')}">${(RGAA_METHODS[r.method] || {}).icon || ''}</td><td><select data-rj="${esc(r.id)}"><option value="">—</option>${Object.entries(RGAA_JUDGE).map(([k, l]) => `<option value="${k}" ${r.judge === k ? 'selected' : ''}>${l}</option>`).join('')}</select></td></tr>`).join('')}</tbody></table></div>
      <div class="acts"><button class="primary" data-rg="guide">🧭 Parcours guidé (critères à juger)</button><button data-rg="ai">🧠 Proposer par l’IA</button><button data-rg="nav">⚪ Valider les NA proposés</button></div>
      <div class="meta" data-rg="msg2"></div>
      <div class="acts"><button class="primary" data-rg="rep">📊 Rapport RGAA</button><button data-rg="csv">⬇ Grille CSV</button><button data-rg="html">⬇ Rapport HTML</button><button data-rg="json">⬇ JSON</button><button data-rg="allc">Marquer « Conforme » les 🟢 non jugés</button>${only ? '<button data-rg="copy">📋 Copier le résultat (commentaire Jira)</button>' : ''}</div>`;
      out.querySelector('[data-rf=f]').value = filt.f;
      out.querySelector('[data-rf=f]').onchange = (e) => { filt.f = e.target.value; draw(); };
      out.querySelector('[data-rf=th]').onchange = (e) => { filt.th = e.target.value; draw(); };
    };
    const persist = async () => { const all = await rgaaLoadState(); all[S.key] = { at: new Date().toISOString(), url: S.url, title: S.title, det: S.det, man: S.man }; await rgaaSaveState(all); };

    /** Parcours guidé : critère par critère, tests officiels + éléments concernés + proposition IA ; l'humain tranche. */
    const guide = () => {
      const rows = rgaaRows(V(), S.det, S.man).filter(r => !r.judge);
      if (!rows.length) { q('msg').textContent = '✔ Tous les critères sont déjà jugés.'; return; }
      let i = 0; const gc = add('plan card-in', '<div data-gd="body"></div>', true); const body = gc.querySelector('[data-gd=body]');
      const paint = () => {
        if (i >= rows.length) { body.innerHTML = '<h3>🧭 Parcours terminé</h3><div class="meta">Les jugements sont enregistrés. Génère le rapport RGAA depuis le tableau.</div><div class="acts"><button data-gd="close">Fermer</button></div>'; return; }
        const r = rows[i], c = ref.criteria.find(x => x.id === r.id) || { tests: [] }, d = S.det[r.id] || {}, m = S.man[r.id] || {}, M = RGAA_METHODS[r.method] || {};
        body.innerHTML = `<h3>🧭 Critère ${esc(r.id)} <span class="meta">(${i + 1}/${rows.length})</span></h3><div><b>${esc(r.title)}</b></div>
          <div class="meta">${esc(r.theme)}${r.wcag ? ' · WCAG ' + esc(r.wcag) : ''} · ${M.icon || ''} ${esc(M.label || '')}</div>
          <details open><summary><b>Tests officiels à appliquer</b></summary><ol style="margin:4px 0 4px 18px;padding:0">${(c.tests || []).map(t => `<li style="font-size:12px;margin:3px 0"><span class="meta">${esc(t.id)}</span> ${esc(t.text)}</li>`).join('') || '<li class="meta">Le référentiel chargé ne contient pas les textes de tests : mets-le à jour (📚 Référentiel).</li>'}</ol></details>
          ${r.why ? `<div class="meta">🔎 Constat outil : ${esc(r.why)}</div>` : ''}
          ${(d.items || []).length ? `<details><summary><b>${d.concerned} élément(s) concerné(s)</b> (${d.items.length} affichés)</summary><ul style="margin:4px 0 4px 18px;padding:0;font-size:11px">${d.items.map(it => `<li><code>${esc(it.sel)}</code> ${esc(it.t)}</li>`).join('')}</ul></details><div class="acts"><button data-gd="loc">📍 Repérer sur la page</button></div>` : '<div class="meta">Aucun élément repéré automatiquement : applique les tests sur la page.</div>'}
          ${m.ai ? `<div class="meta">🧠 Proposition IA : <b>${esc(m.ai.j)}</b> — ${esc(m.ai.why)} <i>(à confirmer)</i></div>` : ''}
          <input data-gd="note" value="${esc(m.note || '')}" placeholder="Note / preuve (facultatif)" style="width:100%;font-size:12px">
          <div class="acts"><button class="primary" data-gd="C">✅ Conforme</button><button data-gd="NC">❌ Non conforme</button><button data-gd="NA">➖ Non applicable</button><button data-gd="prev" ${i ? '' : 'disabled'}>◀ Précédent</button><button data-gd="skip">Passer ▶</button><button data-gd="close">Fermer</button></div>`;
      };
      body.onclick = async (e) => {
        const b = e.target.closest('button[data-gd]'); if (!b) return; const k = b.dataset.gd, r = rows[i];
        if (k === 'close') { gc.remove(); return; }
        if (k === 'prev') { i = Math.max(0, i - 1); return paint(); }
        if (k === 'skip') { i++; return paint(); }
        if (k === 'loc') { const d = S.det[r.id] || {}; try { await a11yLocate(tab.id, { action: 'all', items: (d.items || []).map((it, n) => ({ n: n + 1, rule: 'rgaa-' + r.id, impact: 'moderate', help: r.title, sel: it.sel, html: '', summary: it.t, kind: 'rgaa', type: 'rgaa' })) }); } catch (err) { q('msg').textContent = '📍 ' + err.message; } return; }
        if (/^(C|NC|NA)$/.test(k)) { const note = body.querySelector('[data-gd=note]').value; S.man[r.id] = { ...(S.man[r.id] || {}), j: k, note }; await persist(); draw(); i++; paint(); }
      };
      paint();
    };
    out.onchange = async (e) => {
      const j = e.target.dataset && e.target.dataset.rj, n = e.target.dataset && e.target.dataset.rn;
      if (j) { S.man[j] = { ...(S.man[j] || {}), j: e.target.value }; await persist(); draw(); }
      if (n) { S.man[n] = { ...(S.man[n] || {}), note: e.target.value }; await persist(); }
    };
    out.onclick = async (e) => {
      const b = e.target.closest('button[data-rg]'); if (!b) return; const rows = rgaaRows(V(), S.det, S.man), st = rgaaStats(V(), S.det, S.man), slug = (typeof tnrSlug === 'function' ? tnrSlug(S.url) : 'page');
      if (b.dataset.rg === 'rep') { const rc = add('plan card-in', rgaaReportBody(V(), S, rows, st) + '<div class="acts"><button data-rr="html">⬇ Rapport HTML</button><button data-rr="csv">⬇ Grille CSV</button><button data-rr="json">⬇ JSON</button></div>', true); rc.onclick = (ev) => { const x = ev.target.closest('[data-rr]'); if (!x) return; if (x.dataset.rr === 'html') download(rgaaHtml(V(), S, rows, st), `rapport-rgaa-${slug}.html`, 'text/html'); if (x.dataset.rr === 'csv') download(rgaaCsv(rows), `rgaa-${slug}.csv`, 'text/csv'); if (x.dataset.rr === 'json') download(JSON.stringify({ referentiel: ref.version, page: { url: S.url, title: S.title }, stats: st, criteres: rows }, null, 1), `rgaa-${slug}.json`, 'application/json'); }; return; }
      if (b.dataset.rg === 'copy') {
        const tk = (opts && opts.ticket) || {};
        const txt = [`Audit RGAA ${ref.version} — ticket ${tk.key || ''} — ${S.url}`, `${new Date().toLocaleString((self.qaLoc ? self.qaLoc() : 'fr-FR'))} · ${rows.length} critère(s) du ticket · conformité provisoire ${st.rate != null ? st.rate + ' %' : '—'} (${st.C} C · ${st.NC} NC · ${st.NA} NA · ${st.todo} à juger)`, '',
          ...rows.map(r => { const f = RGAA_FINAL[r.final] || RGAA_FINAL['—']; const a = (RGAA_STATUS[r.auto] || {}).label || ''; return `- ${r.id} ${r.title} : ${f.i} ${f.l}${r.final === '—' && a ? ' (contrôle auto : ' + a + ')' : ''}${r.why ? ' — ' + r.why : ''}${r.note ? ' — ' + r.note : ''}`; }),
          '', 'Résultat à coller dans le ticket (l’extension n’écrit jamais dans Jira).'].join('\n');
        try { await navigator.clipboard.writeText(txt); q('msg2').textContent = '📋 Résultat copié : colle-le en commentaire du ticket.'; } catch (_) { download(txt, `rgaa-${slug}-ticket.txt`, 'text/plain'); q('msg2').textContent = '⬇ Copie impossible : résultat téléchargé.'; }
      }
      if (b.dataset.rg === 'csv') download(rgaaCsv(rows), `rgaa-${slug}.csv`, 'text/csv');
      if (b.dataset.rg === 'html') download(rgaaHtml(V(), S, rows, st), `rapport-rgaa-${slug}.html`, 'text/html');
      if (b.dataset.rg === 'json') download(JSON.stringify({ referentiel: ref.version, page: { url: S.url, title: S.title }, stats: st, criteres: rows }, null, 1), `rgaa-${slug}.json`, 'application/json');
      if (b.dataset.rg === 'nav') { const na = rows.filter(r => r.auto === 'na' && !r.judge); na.forEach(r => { S.man[r.id] = { ...(S.man[r.id] || {}), j: 'NA' }; }); await persist(); draw(); q('msg').textContent = `⚪ ${na.length} critère(s) marqué(s) Non applicable (aucun élément concerné détecté). Vérifie-les dans le tableau.`; }
      if (b.dataset.rg === 'ai') {
        const todo = rows.filter(r => !r.judge && r.auto !== 'nc' && r.auto !== 'na' && !(S.man[r.id] && S.man[r.id].ai && !/^IA indisponible/.test(S.man[r.id].ai.why))).map(r => r.id); const m2 = q('msg');
        if (!todo.length) { m2.textContent = 'Aucun critère à proposer (déjà jugés, détectés NC ou proposés).'; return; }
        if (!confirm(`L’IA va analyser ${todo.length} critère(s) à partir des éléments de la page (textes, sélecteurs). Aucune capture, aucune donnée saisie. Continuer ?`)) return;
        b.disabled = true; m2.textContent = '🧠 Analyse IA en cours…';
        try { const r = await rgaaAiPropose(ref, S.det, todo, (d, n) => { m2.textContent = `🧠 Analyse IA : ${d}/${n}`; }); const err = r.__err; delete r.__err; Object.keys(r).forEach(id => { S.man[id] = { ...(S.man[id] || {}), ai: r[id] }; }); await persist(); draw(); q('msg').textContent = err ? `❌ ${Object.keys(r).length} proposition(s) ajoutée(s), puis arrêt : ${err} → Options → Modèle d’IA : choisis le fournisseur qui correspond à ta clé (ex. OpenAI), puis relance.` : `🧠 ${Object.keys(r).length} proposition(s) IA ajoutée(s). Elles ne comptent dans le taux qu’une fois validées (parcours guidé).`; }
        catch (err) { m2.textContent = '❌ ' + err.message; } finally { b.disabled = false; }
      }
      if (b.dataset.rg === 'guide') { guide(); }
      if (b.dataset.rg === 'allc') { rows.filter(r => r.auto === 'okauto' && !r.judge).forEach(r => { S.man[r.id] = { ...(S.man[r.id] || {}), j: 'C' }; }); await persist(); draw(); }
    };
    draw();
  };
  q('go').onclick = async () => {
    q('go').disabled = true; q('msg').textContent = '▶ Audit en cours (axe-core + clavier + lecteur d’écran + collecte des 106 critères)…';
    try {
      const scope = q('scope').value.trim();
      const audit = await runA11yAudit(tab.id, { highlight: false, ...(scope ? { selector: scope, kbdSr: true } : {}), cfg: { level: 'AA', version: '2.2', best: true, categories: [], impactMin: 'minor', incomplete: true, keyboard: true, reader: true } });
      const key = typeof a11yPageKey === 'function' ? a11yPageKey(tab.url) : tab.url;
      const all = await rgaaLoadState(); const prev = all[key];
      let det = rgaaDetect(ref, audit); let miss = '';
      try { det = rgaaFullDetect(ref, await rgaaCollect(tab.id), det); } catch (err) { miss = ' (collecte des 106 critères impossible : ' + err.message + ')'; }
      const S = { key, url: tab.url, title: tab.title || '', det, man: (prev && prev.man) || {} };
      await rgaaSaveState({ ...all, [key]: { at: new Date().toISOString(), url: S.url, title: S.title, det: S.det, man: S.man } });
      q('msg').textContent = `✔ Audit terminé${prev ? ' (jugements précédents conservés)' : ''}${miss}. Lance le parcours guidé ou juge dans le tableau.`;
      show(S);
    } catch (e) { q('msg').textContent = '❌ ' + e.message; } finally { q('go').disabled = false; }
  };
  q('old').onclick = async () => {
    const all = await rgaaLoadState(); const ks = Object.keys(all);
    if (!ks.length) { q('msg').textContent = 'Aucune page auditée pour l’instant.'; return; }
    q('out').innerHTML = `<table class="ihm" style="font-size:12px;width:100%"><thead><tr><th>Page</th><th>Date</th><th>Taux</th><th></th></tr></thead><tbody>${ks.map(k => { const s = all[k], st = rgaaStats(ref, s.det || {}, s.man || {}); return `<tr><td title="${esc(s.url)}">${esc(String(s.title || s.url).slice(0, 50))}</td><td>${esc(new Date(s.at).toLocaleString((self.qaLoc ? self.qaLoc() : 'fr-FR')))}</td><td>${st.rate != null ? st.rate + ' %' : '—'}</td><td><button data-old="${esc(k)}">Ouvrir</button></td></tr>`; }).join('')}</tbody></table>`;
    q('out').onclick = (e) => { const b = e.target.closest('[data-old]'); if (!b) return; const s = all[b.dataset.old]; show({ key: b.dataset.old, url: s.url, title: s.title, det: s.det || {}, man: s.man || {} }); };
  };
  if (opts && opts.state) show(opts.state);
  if (opts && opts.autoRun && ok) setTimeout(() => q('go').click(), 0);
  return card;
}
// Ouvert depuis le module ♿ Accessibilité (bouton « Critères RGAA (106) » de la carte de diagnostic).

/** Exécution « Validation RGAA » du diagnostic ♿ : collecte les critères sur la page ou sur UN bloc (appelée pour chaque bloc du diagnostic),
 *  enregistre l'état (clé page + bloc, jugements précédents conservés), affiche le résumé et ouvre au besoin le tableau complet. */
async function a11yRgaaRun(tab, audit, focusSel) {
  const ref = await rgaaGetRef();
  const base = audit || { violations: [], incomplete: [], incompleteIds: [], passIds: [] };
  let det = rgaaDetect(ref, base), miss = '';
  try { det = rgaaFullDetect(ref, await rgaaCollect(tab.id, focusSel || ''), det); } catch (err) { miss = err.message; }
  if (miss && /introuvable/.test(miss)) throw new Error(miss);
  const url = audit ? audit.url : tab.url;
  const key = (typeof a11yPageKey === 'function' ? a11yPageKey(url) : url) + (focusSel ? ' [bloc ' + focusSel + ']' : '');
  const all = await rgaaLoadState(), prev = all[key];
  const S = { key, url, title: (tab.title || '') + (focusSel ? ' — bloc ' + focusSel : ''), det, man: (prev && prev.man) || {} };
  await rgaaSaveState({ ...all, [key]: { at: new Date().toISOString(), url: S.url, title: S.title, det: S.det, man: S.man } });
  const rows = rgaaRows(ref, S.det, S.man), st = rgaaStats(ref, S.det, S.man);
  const ncRows = rows.filter(r => r.auto === 'nc'), chkRows = rows.filter(r => r.auto === 'check');
  const card = add('bot', `<b>📋 Validation RGAA — ${focusSel ? 'bloc <code>' + esc(focusSel) + '</code>' : 'page entière'}</b>
    <div class="meta">${esc(url)}</div>
    <div style="margin:6px 0">${st.rate != null ? '<b>' + st.rate + ' %</b> de conformité provisoire · ' : ''}❌ <b>${ncRows.length}</b> non conforme(s) détecté(s) · ⚠ ${chkRows.length} à vérifier · ✍ ${st.todo} à juger <span class="meta">(couverture automatique : ${st.tooled}/${st.total} critères)</span></div>
    ${ncRows.length ? '<ul style="margin:2px 0 2px 18px;padding:0;font-size:12px">' + ncRows.slice(0, 12).map(r => '<li><b>' + esc(r.id) + '</b> ' + esc(r.title) + '</li>').join('') + (ncRows.length > 12 ? '<li class="meta">… ' + (ncRows.length - 12) + ' autre(s) dans le tableau</li>' : '') + '</ul>' : '<div class="meta">Aucun critère non conforme détecté automatiquement — la conformité reste à juger par une personne.</div>'}
    ${focusSel ? '<div class="meta">Bloc : les critères sont collectés dans le bloc ; ceux de la page entière (éléments obligatoires, structure du document, navigation, consultation : thèmes 8, 12, 13 et critères 9.1, 9.2) restent évalués sur la page.</div>' : ''}
    ${miss ? '<div class="meta">⚠ Collecte des critères limitée : ' + esc(miss) + '</div>' : ''}
    <div class="acts"><button class="primary" data-rgx="open">📋 Ouvrir le tableau, juger et rapport</button><button data-rgx="html">⬇ Rapport HTML RGAA</button></div>`, true);
  card.querySelector('[data-rgx=open]').onclick = () => { if (typeof openRgaaCard === 'function') openRgaaCard({ scope: focusSel || '', state: S }); };
  card.querySelector('[data-rgx=html]').onclick = () => download(rgaaHtml(ref, S, rows, st), 'rapport-rgaa-' + slug(focusSel || 'page') + '-' + slug((() => { try { return new URL(url).pathname; } catch (_) { return 'page'; } })() || 'page') + '.html', 'text/html');
  return { key, nc: ncRows.map(r => r.id), check: chkRows.length, todo: st.todo, rate: st.rate, tooled: st.tooled, total: st.total };
}
