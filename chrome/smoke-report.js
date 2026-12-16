// Résultats du parcours smoke prédéfini : conversion vers le format de rapport (report.js) et exports.
// Formats : HTML (page de résultats avec retours par page), Markdown, CSV (une ligne par page), JSON (exécution brute).
// Dépend de report.js (anomaliesHtml, anomaliesMarkdown, anomalyText) et de scenario.js (liste des étapes).

const SMOKE_FORMATS = [
  { id: 'html', label: 'Page HTML (résultats + retours par page)' },
  { id: 'md', label: 'Markdown (synthèse et fiches anomalies)' },
  { id: 'csv', label: 'CSV (une ligne par page)' },
  { id: 'json', label: 'JSON (exécution brute)' }
];

const smokeEsc = (s) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/** Convertit une exécution smoke au format attendu par report.js. Les étapes non jouées sont marquées « blocked » ou « pending ». */
function smokeToReport(run, scenario) {
  const cfg = run.cfg || {};
  const done = run.status !== 'running';
  const failed = run.results.find(r => r && r.status === 'fail');
  const steps = (scenario || []).map((s, i) => {
    const r = run.results[i] || {};
    const status = r.status || (done ? 'blocked' : 'pending');
    const reason = {
      pass: `OK (${r.ms || 0} ms)`,
      fail: r.error || 'Échec',
      skipped: 'Étape ignorée (réglage du popup)',
      blocked: 'Non exécutée : une étape précédente a échoué ou le parcours a été interrompu',
      pending: 'En attente'
    }[status] || '';
    return { action: s.label, expected: `« ${s.label} » aboutit sans erreur`, reason, status, actions: [], screenshot: null, screen: { url: r.url || '' }, ms: r.ms || null, url: r.url || '' };
  });
  let host = cfg.baseUrl || 'site';
  try { host = new URL(cfg.baseUrl).host; } catch (_) { /* URL incomplète : on garde le texte saisi */ }
  const params = [
    `URL de base : ${cfg.baseUrl || ''}`,
    `Produit recherché : ${cfg.term || ''}`,
    `Ralenti : ${cfg.slowMo || ''} ms`,
    `Ajout réel au panier : ${cfg.addToCart ? 'oui' : 'non'}`,
    `Scénario libre : ${cfg.scenarioLibre || '(aucun)'}`
  ];
  return {
    plan: { title: 'Parcours smoke — ' + host, jiraKey: '', jiraSummary: '', preconditions: params.join(' · '), knownBugs: [] },
    startedAt: run.startedAt || new Date().toISOString(),
    finishedAt: run.finishedAt || null,
    startUrl: (cfg.baseUrl || '') + '/accueil',
    verdict: run.verdict || (done ? (failed ? 'FAIL' : 'PASS') : 'EN COURS'),
    steps,
    params,
    logs: run.logs || [],
    error: failed ? failed.error : null,
    viewport: '',
    testAccount: 'Compte de test (identifiants des options)'
  };
}

/** Page HTML : rapport QA Agent + section « Retours par page » (un champ par étape, copie groupée). */
function smokeHtml(run, scenario) {
  const r = smokeToReport(run, scenario);
  const base = anomaliesHtml(r);
  const badge = (st) => ({ pass: '<span class="b ok">PASS</span>', fail: '<span class="b ko">FAIL</span>', blocked: '<span class="b bl">BLOQUÉE</span>', skipped: '<span class="b bl">IGNORÉE</span>', pending: '<span class="b bl">EN ATTENTE</span>' }[st] || '');
  const paramsBlock = '<div class="card"><b>Paramètres du run</b><ul>' + r.params.map(p => '<li>' + smokeEsc(p) + '</li>').join('') + '</ul></div>';
  const fbBlock = '<h2>Retours par page</h2>'
    + '<p class="mut">Saisissez vos retours sur chaque page, puis copiez-les pour Jira ou le chat.</p>'
    + r.steps.map((s, i) => '<section class="card fb"><h3>' + (i + 1) + '. ' + smokeEsc(s.action) + ' ' + badge(s.status) + '</h3>'
      + '<div class="mut">' + smokeEsc(s.reason) + (s.url ? ' · ' + smokeEsc(s.url) : '') + '</div>'
      + '<textarea data-fb="' + i + '" rows="3" placeholder="Votre retour sur cette page…"></textarea></section>').join('')
    + '<div class="tools"><button type="button" data-fbcopy>📋 Copier les retours</button></div>';
  const css = '.fb h3{margin:0 0 4px;font-size:15px}.fb textarea{width:100%;box-sizing:border-box;font:inherit;padding:6px;border:1px solid var(--bd);border-radius:6px;margin-top:6px}';
  const labels = JSON.stringify(r.steps.map(s => s.action)).replace(/</g, '\\u003c');
  const script = '<script>'
    + 'const FB_LABELS=' + labels + ';'
    + "document.addEventListener('click',async function(ev){"
    + "const b=ev.target.closest('[data-fbcopy]');if(!b)return;"
    + 'const lines=[];'
    + "document.querySelectorAll('textarea[data-fb]').forEach(function(t){const v=t.value.trim();if(v)lines.push('- '+FB_LABELS[+t.dataset.fb]+' : '+v);});"
    + "const txt=lines.length?'Retours sur les pages du parcours :\\n'+lines.join('\\n'):'Aucun retour saisi.';"
    + 'try{await navigator.clipboard.writeText(txt);}catch(_){}'
    + "b.textContent='✔ Copié';setTimeout(function(){b.textContent='📋 Copier les retours';},1800);"
    + '});'
    + '</script>';
  return base
    .replace('</style>', css + '</style>')
    .replace('<h2>Fiches anomalies', paramsBlock + fbBlock + '<h2>Fiches anomalies')
    .replace('</body>', script + '</body>');
}

/** Markdown : synthèse, fiches anomalies, paramètres et journal. */
function smokeMarkdown(run, scenario) {
  const r = smokeToReport(run, scenario);
  const L = [anomaliesMarkdown(r), '## Paramètres du run', '', ...r.params.map(p => '- ' + p), '', '## Journal', '', '```', ...r.logs.slice(-200), '```', ''];
  return L.join('\n');
}

/** CSV : une ligne par page du parcours (séparateur « ; », UTF-8 avec BOM). */
function smokeCsv(run, scenario) {
  const r = smokeToReport(run, scenario);
  const q = (v) => '"' + String(v ?? '').replace(/"/g, '""') + '"';
  const cols = ['N°', 'Page / étape', 'Statut', 'Constat', 'Durée (ms)', 'URL'];
  const rows = r.steps.map((s, i) => [i + 1, s.action, (s.status || '').toUpperCase(), s.reason, s.ms || '', s.url].map(q).join(';'));
  return '﻿' + cols.map(q).join(';') + '\r\n' + rows.join('\r\n') + '\r\n';
}

/** Prépare le fichier à télécharger : { name, mime, text }. */
function smokeExport(run, format, scenario) {
  const stamp = String(run.finishedAt || run.startedAt || new Date().toISOString()).replace(/[:.]/g, '-');
  const base = 'smoke-resultats-' + stamp;
  switch (format) {
    case 'html': return { name: base + '.html', mime: 'text/html;charset=utf-8', text: smokeHtml(run, scenario) };
    case 'md': return { name: base + '.md', mime: 'text/markdown;charset=utf-8', text: smokeMarkdown(run, scenario) };
    case 'csv': return { name: base + '.csv', mime: 'text/csv;charset=utf-8', text: smokeCsv(run, scenario) };
    default: return { name: base + '.json', mime: 'application/json', text: JSON.stringify(run, null, 2) };
  }
}
