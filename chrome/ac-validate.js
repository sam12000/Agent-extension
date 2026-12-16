// ✅ Validation des critères d'acceptation d'un ticket (lecture seule), si le ticket en contient.
// Modules : 🧪 tickets de test (cas à exécuter) et ♿ ticket accessibilité. Rien n'est inventé : seuls les critères ÉCRITS dans le ticket
// (champ « critères d'acceptation » ou rubrique du descriptif) sont listés. La testeuse relit, décoche ce qu'elle écarte, puis valide.
function acItems(s) {
  const out = [], seen = new Set();
  (s && s.acceptance || []).forEach(a => {
    String((a && a.text) || a || '').replace(/\r/g, '').split('\n').forEach(line => {
      const t = line.replace(/^\s*(?:[-*•▪◦‣]|\d+[.)]|\(?[a-z]\)|\[[ xX]?\]|\|)\s*/, '').replace(/^\s*(?:CA|AC)\s*\d*\s*[:.)-]\s*/i, '').replace(/\*\*|__/g, '').trim();
      const k = t.toLowerCase().replace(/[^a-z0-9à-ÿ]+/g, ' ').trim();
      if (t.length < 4 || t.length > 500 || seen.has(k)) return; seen.add(k);
      out.push({ id: 'CA' + (out.length + 1), text: t, field: (a && a.name) || 'Critères d’acceptation' });
    });
  });
  return out.slice(0, 40);
}
/** Bloc de validation (cases cochées = critères retenus ; case finale = validation obligatoire avant l'exécution). */
function acBoxHtml(items, n) {
  if (!items || !items.length) return '';
  return `<div data-acbox="${n}" style="border:2px solid #0d9488;border-radius:8px;padding:6px 10px;margin:6px 0"><b>✅ Critères d’acceptation du ticket (${items.length})</b>
    <div class="meta">Écrits dans le ticket (lecture seule). Décoche ceux à écarter ; ceux qui restent seront vérifiés et suivis un par un.</div>
    ${items.map((c, i) => `<label style="display:flex;gap:6px;align-items:flex-start;font-weight:400;margin:2px 0"><input type="checkbox" data-acc="${n}:${i}" checked style="width:auto;margin-top:3px"><span><b>${esc(c.id)}</b> ${esc(c.text)}</span></label>`).join('')}
    <label style="display:flex;gap:6px;align-items:center;font-weight:600;margin-top:4px"><input type="checkbox" data-acok="${n}" style="width:auto"> Je valide ces critères d’acceptation avant l’exécution</label></div>`;
}
const acChosen = (root, n, items) => [...root.querySelectorAll(`[data-acc^="${n}:"]:checked`)].map(c => items[+c.dataset.acc.split(':')[1]]).filter(Boolean);
const acValidated = (root, n) => { const c = root.querySelector(`[data-acok="${n}"]`); return !c || c.checked; };
/** Tableau de suivi : critère → résultat. rows : [{ id, text, verdict, where }] */
function acCoverageHtml(rows, title) {
  const ic = { PASS: '✅ validé', FAIL: '❌ non validé', none: '⚠ non exécuté', manual: '✋ à valider à la main' };
  const n = (v) => rows.filter(r => r.verdict === v).length;
  return `<b>📋 ${esc(title || 'Validation des critères d’acceptation')}</b><div class="meta">✅ ${n('PASS')} · ❌ ${n('FAIL')} · ⚠ ${n('none')}${n('manual') ? ' · ✋ ' + n('manual') : ''} sur ${rows.length} critère(s)</div>
    <table style="border-collapse:collapse;font-size:12px;width:100%"><tr><th style="border:1px solid #ccc;padding:2px 4px;text-align:left">Critère</th><th style="border:1px solid #ccc;padding:2px 4px;text-align:left">Résultat</th><th style="border:1px solid #ccc;padding:2px 4px;text-align:left">Preuve / lien</th></tr>
    ${rows.map(r => `<tr><td style="border:1px solid #ccc;padding:2px 4px"><b>${esc(r.id)}</b> ${esc(r.text)}</td><td style="border:1px solid #ccc;padding:2px 4px;white-space:nowrap">${ic[r.verdict] || esc(r.verdict)}</td><td style="border:1px solid #ccc;padding:2px 4px">${esc(r.where || '')}</td></tr>`).join('')}</table>`;
}
