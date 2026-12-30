// 🤖 Module Automatisation : scénarios validés « à automatiser », import / export pour Playwright et la CI/CD.
//  Organisation : le DÉPÔT de la CI reste la référence des tests automatisés.
//   ⬇ Import du dépôt (.zip ou fichiers .spec) → tests rapprochés des cas QA007 par identifiant ou titre (🟢 dans le dépôt / 📤 exporté, à confirmer / 🆕 à transférer).
//   ⬆ Transfert incrémental : seuls les cas absents du dépôt sont exportés, dans <testDir>/qa-agent/, sans toucher aux tests existants, avec TRANSFERT.md pour la demande de fusion.
//   Ré-importer le dépôt (ou les résultats CI) confirme le transfert.
//  - Suivi par cas (stockage « autoPlan ») : statut (à automatiser / en cours / automatisé / abandonné), priorité, étiquettes (@smoke, @regression…), note.
//  - Export du lot : JSON (format « qa-agent-automation », réimportable), projet Playwright (.zip) avec pipelines GitLab CI et GitHub Actions
//    (smoke sur demande de fusion, régression planifiée, porte qualité, rapports JUnit + JSON), manifeste des cas.
//  - Import : lot JSON ou CSV (cas ajoutés comme scénario), résultats de la CI (rapport JSON Playwright ou JUnit XML) rapprochés des cas par leur identifiant.
// Aucun identifiant n'est écrit dans les fichiers : comptes par variables d'environnement.

const AUTO_KEY = 'autoPlan';
const AUTO_STATUS = { '': '— À décider', todo: '🎭 À automatiser', wip: '🛠 En cours', done: '✅ Automatisé', drop: '🚫 Écarté (ne pas automatiser)' };
const AUTO_TAGS = ['smoke', 'regression', 'critique', 'a11y'];
const autoTitleOf = (c) => String(c.id && !String(c.title || '').includes(c.id) ? `${c.id} — ${c.title || ''}` : (c.title || '')).trim();
async function autoLoad() { try { return (await chrome.storage.local.get(AUTO_KEY))[AUTO_KEY] || {}; } catch (_) { return {}; } }
async function autoSave(p) { await chrome.storage.local.set({ [AUTO_KEY]: p }); }
/** Copie d'un élément de pwSources dont le titre porte l'identifiant et les étiquettes (@smoke…) : sert au filtrage --grep en CI et à l'import des résultats. */
function autoTagged(x, meta) {
  const tags = (meta && meta.tags || []).map(t => '@' + t); if (meta && meta.prio) tags.push('@' + meta.prio);
  const title = (autoTitleOf({ id: x.c.id, title: x.run ? x.run.plan.title : x.c.title }) + (tags.length ? ' ' + tags.join(' ') : '')).trim();
  return { ...x, c: { ...x.c, title }, run: x.run ? { ...x.run, plan: { ...x.run.plan, title } } : null };
}
function autoBatch(items, plan) {
  return { format: 'qa-agent-automation', version: 1, exportedAt: new Date().toISOString(), cases: items.map(x => {
    const m = plan[x.key] || {}, c = x.c || {};
    return { key: x.key, id: c.id || '', title: (x.run && x.run.plan && x.run.plan.title) || c.title || '', source: x.src, startUrl: c.startUrl || (x.run && x.run.startUrl) || '', preconditions: c.preconditions || '', data: c.data || '',
      steps: (c.steps || (x.run && x.run.steps) || []).map(s => ({ action: s.action || s.title || '', expected: s.expected || '' })), priority: m.prio || c.priority || 'P2',
      automation: { status: m.status || 'todo', tags: m.tags || [], note: m.note || '' }, lastRun: x.run ? { verdict: x.run.verdict, at: x.run.finishedAt || x.run.savedAt } : null };
  }) };
}
const autoCsv = (b) => '﻿' + ['ID;Titre;URL;Priorité;Statut;Étiquettes;Dernière exécution;Étapes',
  ...b.cases.map(c => [c.id, c.title, c.startUrl, c.priority, c.automation.status, c.automation.tags.join(' '), c.lastRun ? c.lastRun.verdict : '', c.steps.map(s => s.action + (s.expected ? ' => ' + s.expected : '')).join(' | ')].map(v => '"' + String(v == null ? '' : v).replace(/"/g, '""').replace(/\r?\n/g, ' ') + '"').join(';'))].join('\r\n');

// ---- Fichiers de CI/CD ----
const AUTO_GATE = `// Porte qualité CI : lit results/playwright.json et échoue si un test est en échec (ou si trop de tests sont ignorés / « fixme »).
// Variables : QA_MAX_SKIPPED (défaut 0), QA_MIN_TESTS (défaut 1).
import fs from 'node:fs';
const file = process.argv[2] || 'results/playwright.json';
const rep = JSON.parse(fs.readFileSync(file, 'utf8'));
let passed = 0, failed = 0, skipped = 0, flaky = 0; const bad = [];
(function walk(s) { (s.specs || []).forEach(sp => (sp.tests || []).forEach(t => {
  const st = t.status || (t.results && t.results.at(-1) && t.results.at(-1).status);
  if (st === 'expected') passed++; else if (st === 'flaky') { flaky++; passed++; } else if (st === 'skipped') skipped++; else { failed++; bad.push(sp.title); }
})); (s.suites || []).forEach(walk); })({ suites: rep.suites || [] });
const maxSkipped = Number(process.env.QA_MAX_SKIPPED ?? 0), minTests = Number(process.env.QA_MIN_TESTS ?? 1);
const line = \`QA gate — \${passed} réussi(s), \${failed} en échec, \${skipped} ignoré(s) / fixme, \${flaky} instable(s)\`;
console.log(line); bad.forEach(t => console.log('  ✗ ' + t));
if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, '### ' + line + '\\n' + bad.map(t => '- ✗ ' + t).join('\\n') + '\\n');
if (failed > 0) { console.error('❌ Des tests sont en échec.'); process.exit(1); }
if (skipped > maxSkipped) { console.error(\`❌ \${skipped} test(s) ignorés ou en fixme (max \${maxSkipped}) : cas non automatisés ou export non vert.\`); process.exit(1); }
if (passed + failed < minTests) { console.error('❌ Aucun test exécuté : le pipeline ne doit pas passer au vert à vide.'); process.exit(1); }
console.log('✅ Porte qualité franchie.');
`;
const AUTO_GITLAB = `# Généré par QA007 — pipeline Playwright.
# Variables CI/CD à définir (Settings → CI/CD → Variables, masquées) : BASE_URL, TEST_EMAIL, TEST_PASSWORD.
stages: [smoke, regression]
default:
  image: mcr.microsoft.com/playwright:v1.48.0-jammy
  before_script: [ "npm ci || npm install" ]
  artifacts:
    when: always
    expire_in: 14 days
    paths: [playwright-report, results]
    reports:
      junit: results/junit.xml

smoke:
  stage: smoke
  rules:
    - if: '$CI_PIPELINE_SOURCE == "merge_request_event"'
    - if: '$CI_COMMIT_BRANCH == $CI_DEFAULT_BRANCH'
  script:
    - npx playwright test --grep "@smoke" --pass-with-no-tests=false
    - node scripts/qa-gate.mjs results/playwright.json

regression:
  stage: regression
  rules:
    - if: '$CI_PIPELINE_SOURCE == "schedule"'
    - when: manual
      allow_failure: true
  parallel: 2
  script:
    - npx playwright test --shard=$CI_NODE_INDEX/$CI_NODE_TOTAL
    - node scripts/qa-gate.mjs results/playwright.json
`;
const AUTO_GITHUB = `# Généré par QA007 — pipeline Playwright.
# Secrets / variables du dépôt : BASE_URL (variable), TEST_EMAIL, TEST_PASSWORD (secrets).
name: Playwright
on:
  pull_request:
  schedule: [ { cron: '0 4 * * 1-5' } ]
  workflow_dispatch:
    inputs:
      grep: { description: 'Filtre de titre (ex. @smoke)', required: false, default: '' }
jobs:
  test:
    runs-on: ubuntu-latest
    timeout-minutes: 45
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: 20 }
      - run: npm ci || npm install
      - run: npx playwright install --with-deps chromium
      - name: Tests (smoke sur PR, tout le reste en planifié / manuel)
        run: npx playwright test \${{ github.event_name == 'pull_request' && '--grep @smoke' || (github.event.inputs.grep && format('--grep "{0}"', github.event.inputs.grep)) || '' }}
        env:
          BASE_URL: \${{ vars.BASE_URL }}
          TEST_EMAIL: \${{ secrets.TEST_EMAIL }}
          TEST_PASSWORD: \${{ secrets.TEST_PASSWORD }}
      - run: node scripts/qa-gate.mjs results/playwright.json
        if: always()
      - uses: actions/upload-artifact@v4
        if: always()
        with: { name: playwright-report, path: "playwright-report\\nresults" }
`;
/** Projet Playwright complet + CI/CD (le projet de base vient de playwright.js, les fichiers CI sont remplacés par les versions « pipeline »). */
function autoProjectFiles(items, plan, baseUrl) {
  const tagged = items.map(x => autoTagged(x, plan[x.key]));
  const files = pwProjectFiles(tagged, baseUrl).filter(([n]) => !['.gitlab-ci.yml', '.github/workflows/playwright.yml'].includes(n));
  const pkg = files.find(([n]) => n === 'package.json');
  if (pkg) { try { const j = JSON.parse(pkg[1]); j.scripts = { ...j.scripts, 'test:smoke': 'playwright test --grep @smoke', 'test:regression': 'playwright test --grep @regression', gate: 'node scripts/qa-gate.mjs results/playwright.json' }; pkg[1] = JSON.stringify(j, null, 2); } catch (_) { /* package.json laissé tel quel */ } }
  return [...files, ['.gitlab-ci.yml', AUTO_GITLAB], ['.github/workflows/playwright.yml', AUTO_GITHUB], ['scripts/qa-gate.mjs', AUTO_GATE],
    ['automation-manifest.json', JSON.stringify(autoBatch(items, plan), null, 2)],
    ['CI-LISEZMOI.md', `# Exploiter ces tests en CI/CD\n\n- **Étiquettes** : chaque test porte son identifiant et ses étiquettes dans son titre (@smoke, @regression, @P1…). \`npm run test:smoke\`, \`npm run test:regression\`.\n- **GitLab CI** (\`.gitlab-ci.yml\`) : \`smoke\` sur chaque demande de fusion, \`regression\` en planification ou à la demande (2 tranches parallèles). Rapport JUnit visible dans la MR.\n- **GitHub Actions** : smoke sur pull request, tout le reste en planifié ou manuel (filtre \`grep\` au lancement).\n- **Porte qualité** : \`scripts/qa-gate.mjs\` échoue si un test est en échec, si des tests sont ignorés / en fixme (\`QA_MAX_SKIPPED\`) ou si aucun test n’a tourné.\n- **Retour dans QA007** : module 🤖 Automatisation → « Importer des résultats CI » avec \`results/playwright.json\` ou \`results/junit.xml\`.\n- **Secrets** : BASE_URL, TEST_EMAIL, TEST_PASSWORD en variables CI masquées. Ne cible jamais la production avec des comptes réels.\n`]];
}

// ---- Import ----
/** Lot JSON { format:'qa-agent-automation', cases:[…] } ou CSV (ID;Titre;URL;Priorité;…;Étapes) → liste de cas. */
function autoParseImport(text, name) {
  const t = String(text || '').replace(/^﻿/, '');
  if (/^\s*[{[]/.test(t)) {
    const j = JSON.parse(t); const cases = Array.isArray(j) ? j : j.cases;
    if (!Array.isArray(cases) || !cases.length) throw new Error('Aucun cas dans ce JSON (attendu : { "cases": [...] }).');
    return cases.map((c, i) => ({ id: c.id || `IMP-${String(i + 1).padStart(2, '0')}`, title: c.title || c.id || 'Cas importé', startUrl: c.startUrl || '', preconditions: c.preconditions || '', data: c.data || '', priority: c.priority || 'P2', type: c.type || 'Nominal',
      steps: (c.steps || []).map(s => typeof s === 'string' ? { action: s, expected: '' } : { action: s.action || '', expected: s.expected || '' }), automation: c.automation || null }));
  }
  const rows = []; let cur = [], cell = '', q = false; const sep = t.split('\n')[0].includes(';') ? ';' : ',';
  for (let i = 0; i < t.length; i++) { const ch = t[i];
    if (q) { if (ch === '"' && t[i + 1] === '"') { cell += '"'; i++; } else if (ch === '"') q = false; else cell += ch; }
    else if (ch === '"') q = true; else if (ch === sep) { cur.push(cell); cell = ''; } else if (ch === '\n') { cur.push(cell.replace(/\r$/, '')); rows.push(cur); cur = []; cell = ''; } else cell += ch; }
  if (cell || cur.length) { cur.push(cell); rows.push(cur); }
  const head = rows.shift().map(h => h.trim().toLowerCase()); const col = (...n) => head.findIndex(h => n.some(x => h.startsWith(x)));
  const ci = { id: col('id'), title: col('titre', 'title'), url: col('url'), prio: col('prio'), steps: col('étapes', 'etapes', 'steps') };
  if (ci.title < 0 && ci.id < 0) throw new Error('CSV : colonnes attendues « ID », « Titre », « URL », « Priorité », « Étapes » (étapes séparées par « | », attendu après « => »).');
  return rows.filter(r => r.some(x => x.trim())).map((r, i) => ({ id: (r[ci.id] || '').trim() || `IMP-${String(i + 1).padStart(2, '0')}`, title: (r[ci.title] || r[ci.id] || '').trim(), startUrl: (r[ci.url] || '').trim(), priority: (r[ci.prio] || 'P2').trim() || 'P2', type: 'Nominal', preconditions: '', data: '',
    steps: String(r[ci.steps] || '').split('|').map(s => s.trim()).filter(Boolean).map(s => { const [a, ...e] = s.split('=>'); return { action: a.trim(), expected: e.join('=>').trim() }; }), automation: null }));
}
/** Résultats CI : rapport JSON Playwright ou JUnit XML → [{ title, status:'passed'|'failed'|'skipped' }]. */
function autoParseResults(text) {
  const t = String(text || '').replace(/^﻿/, ''), out = [];
  if (/^\s*</.test(t)) {
    const d = new DOMParser().parseFromString(t, 'application/xml'); if (d.querySelector('parsererror')) throw new Error('XML illisible.');
    d.querySelectorAll('testcase').forEach(tc => out.push({ title: tc.getAttribute('name') || '', status: tc.querySelector('failure,error') ? 'failed' : tc.querySelector('skipped') ? 'skipped' : 'passed' }));
  } else {
    const j = JSON.parse(t);
    (function walk(s) { (s.specs || []).forEach(sp => (sp.tests || []).forEach(x => { const st = x.status || (x.results && x.results.length ? x.results[x.results.length - 1].status : ''); out.push({ file: sp.file || '', title: sp.title, status: st === 'expected' || st === 'passed' || st === 'flaky' ? 'passed' : st === 'skipped' ? 'skipped' : 'failed' }); })); (s.suites || []).forEach(walk); })({ suites: j.suites || [] });
  }
  if (!out.length) throw new Error('Aucun test trouvé dans ce fichier (rapport JSON Playwright ou JUnit attendu).');
  return out;
}


// ---- Dépôt Playwright : import des tests qui tournent en CI ----
const AUTO_REPO = 'autoRepo', AUTO_CI = 'autoCi';
const autoNorm = (s) => String(s || '').toLowerCase().replace(/@[\w-]+/g, '').replace(/\s+/g, ' ').trim();
const autoSlug = (s) => String(s || 'cas').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '').toLowerCase().slice(0, 60) || 'cas';
async function autoRepoLoad() { try { return (await chrome.storage.local.get(AUTO_REPO))[AUTO_REPO] || null; } catch (_) { return null; } }
async function autoCiLoad() { try { return (await chrome.storage.local.get(AUTO_CI))[AUTO_CI] || {}; } catch (_) { return {}; } }
async function autoInflate(u8) { const st = new Blob([u8]).stream().pipeThrough(new DecompressionStream('deflate-raw')); return new Uint8Array(await new Response(st).arrayBuffer()); }
const AUTO_WANT = /(\.(spec|test)\.(ts|js|mjs|cjs|tsx|jsx)$)|(^|\/)playwright\.config\.(ts|js|mjs|cjs)$|(^|\/)\.gitlab-ci\.yml$|(^|\/)\.github\/workflows\/[^/]+\.ya?ml$|(^|\/)package\.json$/;
const AUTO_SKIP = /(^|\/)(node_modules|\.git|playwright-report|test-results|dist|build)\//;
/** Lit un .zip (dépôt GitLab / GitHub) et renvoie seulement les fichiers utiles (tests, config Playwright, CI, package.json). */
async function autoUnzip(buf) {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength); let e = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) if (dv.getUint32(i, true) === 0x06054b50) { e = i; break; }
  if (e < 0) throw new Error('Fichier .zip illisible.');
  const n = dv.getUint16(e + 10, true); let p = dv.getUint32(e + 16, true); const ent = [];
  for (let k = 0; k < n && dv.getUint32(p, true) === 0x02014b50; k++) {
    const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true), nl = dv.getUint16(p + 28, true), el = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), lho = dv.getUint32(p + 42, true);
    const name = new TextDecoder().decode(buf.subarray(p + 46, p + 46 + nl)); p += 46 + nl + el + cl;
    if (!name.endsWith('/') && !AUTO_SKIP.test(name) && AUTO_WANT.test(name)) ent.push({ name, method, csize, lho });
  }
  const root = ent.length && ent.every(x => x.name.split('/').length > 1 && x.name.split('/')[0] === ent[0].name.split('/')[0]) ? ent[0].name.split('/')[0] + '/' : '';
  const out = [];
  for (const x of ent) {
    if (x.csize > 600000) continue; const nl = dv.getUint16(x.lho + 26, true), el = dv.getUint16(x.lho + 28, true), st = x.lho + 30 + nl + el, raw = buf.subarray(st, st + x.csize);
    const data = x.method === 0 ? raw : x.method === 8 ? await autoInflate(raw) : null; if (data) out.push({ path: x.name.slice(root.length), text: new TextDecoder().decode(data) });
  }
  return out;
}
/** Position de l'accolade fermante qui correspond à l'accolade ouvrante en i (chaînes et commentaires ignorés). */
function autoMatchBrace(t, i) {
  let d = 0;
  for (let k = i; k < t.length; k++) { const c = t[k];
    if (c === '/' && t[k + 1] === '/') { k = t.indexOf('\n', k); if (k < 0) return t.length; continue; }
    if (c === '/' && t[k + 1] === '*') { k = t.indexOf('*/', k + 2); if (k < 0) return t.length; k++; continue; }
    if (c === '"' || c === "'" || c === '`') { for (k++; k < t.length && t[k] !== c; k++) if (t[k] === '\\') k++; continue; }
    if (c === '{') d++; else if (c === '}') { d--; if (!d) return k; } }
  return t.length;
}
const AUTO_LOC = (l) => { let m;
  if ((m = /getByRole\(\s*['"](\w+)['"](?:\s*,\s*\{[^}]*?name:\s*['"`]([^'"`]+)['"`])?/.exec(l))) return m[1] + (m[2] ? ` « ${m[2]} »` : '');
  if ((m = /getBy(Text|Label|Placeholder|TestId|AltText|Title)\(\s*['"`]([^'"`]+)['"`]/.exec(l))) return `${m[1].toLowerCase()} « ${m[2]} »`;
  if ((m = /locator\(\s*['"`]([^'"`]+)['"`]/.exec(l))) return m[1]; return 'l’élément'; };
/** Étapes lisibles d'un corps de test Playwright (test.step, goto, clics, saisies, expect). */
function autoSteps(body) {
  const steps = []; const last = () => steps[steps.length - 1];
  for (const raw of body.split('\n')) { const l = raw.trim(); let m; if (!/^(await|\}?\s*await)\b/.test(l) && !/test\.step/.test(l)) continue;
    if ((m = /test\.step\(\s*(['"`])((?:\\.|(?!\1)[^\\])*)\1/.exec(l))) { steps.push({ action: m[2], expected: '' }); continue; }
    if ((m = /page\.goto\(\s*(['"`])([^'"`]*)\1/.exec(l))) { steps.push({ action: 'Ouvrir ' + (m[2] || 'la page'), expected: '', url: m[2] }); continue; }
    if ((m = /\.(click|dblclick|check|uncheck|hover|press|fill|selectOption)\(\s*(?:(['"`])([^'"`]*)\2)?/.exec(l)) && !/expect\(/.test(l)) {
      const v = { click: 'Cliquer sur', dblclick: 'Double-cliquer sur', check: 'Cocher', uncheck: 'Décocher', hover: 'Survoler', press: 'Appuyer sur ' + (m[3] || '') + ' dans', fill: `Saisir « ${m[3] || ''} » dans`, selectOption: `Choisir « ${m[3] || ''} » dans` }[m[1]];
      steps.push({ action: `${v} ${AUTO_LOC(l)}`, expected: '' }); continue; }
    if ((m = /expect\((.*)\)\.(not\.)?(\w+)\((.*)\)\s*;?$/.exec(l))) { const what = /^page$/.test(m[1].trim()) ? 'la page' : AUTO_LOC(m[1]) !== 'l’élément' ? AUTO_LOC(m[1]) : m[1].slice(0, 40); const t = `${what} ${m[2] ? 'ne ' : ''}${m[3].replace(/^to/, '')} ${m[4].slice(0, 50)}`.trim();
      if (last()) last().expected = (last().expected ? last().expected + ' ; ' : '') + t; else steps.push({ action: 'Vérifier', expected: t }); }
  }
  return steps.slice(0, 40);
}
/** Tests d'un fichier spec : titre, mode (test / skip / fixme / only), chemin de describe, identifiant, étiquettes, étapes. */
function autoParseSpec(path, text) {
  const out = [], desc = [];
  const dre = /\b(?:test\.)?describe(?:\.(?:serial|parallel|only|skip|fixme))?\s*\(\s*(['"`])((?:\\.|(?!\1)[^\\])*)\1/g; let m;
  while ((m = dre.exec(text))) { const o = text.indexOf('{', m.index + m[0].length); if (o >= 0) desc.push({ title: m[2], from: o, to: autoMatchBrace(text, o) }); }
  const re = /\b(test|it)(?:\.(only|skip|fixme))?\s*\(\s*(['"`])((?:\\.|(?!\3)[^\\])*)\3/g;
  while ((m = re.exec(text))) {
    const after = m.index + m[0].length, rest = text.slice(after, after + 400), a = /(=>|function\b[^{]*)\s*\{/.exec(rest);
    let body = ''; if (a) { const o = after + a.index + a[0].length - 1; body = text.slice(o + 1, autoMatchBrace(text, o)); }
    const title = m[4], id = (/\b[A-Z][A-Z0-9]{1,9}-\d+\b/.exec(title) || [''])[0], steps = autoSteps(body);
    out.push({ file: path, line: text.slice(0, m.index).split('\n').length, title, mode: m[2] || 'test', group: desc.filter(d => m.index > d.from && m.index < d.to).map(d => d.title).join(' › '), id, tags: [...new Set(title.match(/@[\w-]+/g) || [])].map(t => t.slice(1)), steps, url: (steps.find(s => s.url) || {}).url || '' });
  }
  return out;
}
/** Importe le dépôt : .zip ou fichiers .spec / .test séparés. Stocke les specs (plafonné) et le contexte (testDir, CI détectée, baseURL). */
async function autoImportRepo(files, label) {
  const specs = files.filter(f => /\.(spec|test)\.(ts|js|mjs|cjs|tsx|jsx)$/.test(f.path) && !AUTO_SKIP.test(f.path)); if (!specs.length) throw new Error('Aucun fichier de test (.spec.ts / .test.js) trouvé.');
  let total = 0; const kept = {}, tests = [], skipped = [];
  for (const f of specs) { if (total + f.text.length > 3000000) { skipped.push(f.path); continue; } total += f.text.length; kept[f.path] = f.text; tests.push(...autoParseSpec(f.path, f.text)); }
  const cfg = files.find(f => /playwright\.config\.[mc]?[jt]s$/.test(f.path)), pkg = files.find(f => /(^|\/)package\.json$/.test(f.path));
  const ci = { gitlab: files.some(f => /\.gitlab-ci\.yml$/.test(f.path)), github: files.some(f => /\.github\/workflows\//.test(f.path)) };
  let testDir = 'tests'; if (cfg) { const t = /testDir:\s*['"`]\.?\/?([^'"`]+)['"`]/.exec(cfg.text); if (t) testDir = t[1].replace(/\/$/, ''); }
  else { const d = specs[0].path.split('/'); if (d.length > 1) testDir = d.slice(0, -1).join('/'); }
  const baseURL = cfg ? ((/baseURL:\s*process\.env\.\w+\s*(?:\|\||\?\?)\s*['"`]([^'"`]+)/.exec(cfg.text) || /baseURL:\s*['"`]([^'"`]+)/.exec(cfg.text) || [])[1] || '') : '';
  let pw = ''; if (pkg) { try { const j = JSON.parse(pkg.text); pw = (j.devDependencies || {})['@playwright/test'] || (j.dependencies || {})['@playwright/test'] || ''; } catch (_) { /* package.json illisible */ } }
  const repo = { importedAt: new Date().toISOString(), source: label, files: Object.keys(kept).map(p => ({ path: p, tests: tests.filter(t => t.file === p).length })), specs: kept, tests: tests.map(t => ({ ...t })), ci, testDir, baseURL, playwright: pw, config: !!cfg, skipped };
  await chrome.storage.local.set({ [AUTO_REPO]: repo }); return repo;
}
/** Test du dépôt qui correspond à un cas (identifiant dans le titre, sinon titre identique). */
function autoRepoMatch(c, repo) {
  if (!repo) return null; const id = c.id ? String(c.id).toLowerCase() : '', nt = autoNorm(c.title);
  return repo.tests.find(t => id && (String(t.id).toLowerCase() === id || t.title.toLowerCase().includes(id))) || repo.tests.find(t => nt && autoNorm(t.title) === nt) || null;
}
const autoDepot = (x, repo, m) => { const t = autoRepoMatch(x.c, repo); return t ? { st: 'in', t } : m && m.transfer ? { st: 'sent', at: m.transfer.at } : { st: 'todo' }; };
/** Transfert incrémental : un fichier par cas dans <testDir>/qa-agent/, TRANSFERT.md, manifeste. Ne touche ni config ni tests existants. */
function autoTransferFiles(items, plan, repo, baseUrl) {
  const dir = `${(repo && repo.testDir) || 'tests'}/qa-agent`; const tagged = items.map(x => autoTagged(x, plan[x.key])); const files = [];
  tagged.forEach((x, i) => { files.push([`${dir}/${autoSlug(items[i].c.id || items[i].c.title)}.spec.ts`, pwSpec([x])]); });
  const list = tagged.map((x, i) => `| ${items[i].c.id || ''} | ${String(x.c.title).replace(/\|/g, '/')} | ${files[i][0].split('/').pop()} | ${((plan[items[i].key] || {}).tags || []).map(t => '@' + t).join(' ')} | ${x.run ? 'exécution réelle' : 'squelette à compléter'} |`);
  files.push(['TRANSFERT.md', `# Transfert de tests QA007 → dépôt Playwright\n\nGénéré le ${new Date().toLocaleString((self.qaLoc ? self.qaLoc() : 'fr-FR'))} · ${items.length} test(s) · dossier cible : \`${dir}/\`${baseUrl ? ' · BASE_URL : ' + baseUrl : ''}\n\n| ID | Titre | Fichier | Étiquettes | Origine |\n|---|---|---|---|---|\n${list.join('\n')}\n\n## À faire\n1. Copier le dossier \`${dir}/\` dans le dépôt (aucun fichier existant n’est modifié).\n2. \`npm ci && npx playwright test ${dir} --list\` : vérifier que les ${items.length} tests sont vus.\n3. Compléter les squelettes (ce qui est marqué \`test.fixme\`), puis \`npx playwright test ${dir}\` en local.\n4. Ouvrir la demande de fusion ; le pipeline existant (\`--grep @smoke\`) prend les tests étiquetés.\n5. Après fusion : QA007 → 🤖 Automatisation → ré-importer le dépôt (ou les résultats CI) pour confirmer le transfert.\n\nComptes et adresses : variables CI (BASE_URL, TEST_EMAIL, TEST_PASSWORD), jamais dans les fichiers.\n`]);
  files.push(['transfert.json', JSON.stringify({ format: 'qa-agent-transfer', exportedAt: new Date().toISOString(), targetDir: dir, tests: items.map((x, i) => ({ id: x.c.id || '', title: tagged[i].c.title, file: files[i][0] })) }, null, 2)]);
  if (!repo || (!repo.ci.gitlab && !repo.ci.github)) { files.push(['ci/gitlab-ci.exemple.yml', AUTO_GITLAB], ['ci/github-playwright.exemple.yml', AUTO_GITHUB], ['scripts/qa-gate.mjs', AUTO_GATE]); }
  return files;
}

/** TypeScript → JavaScript (CommonJS) pour les constructions produites par QA007 (import, types simples, config). */
function auToJs(t) {
  return String(t)
    .replace(/^import AxeBuilder from '([^']+)';/gm, "const AxeBuilder = require('$1').default;")
    .replace(/^import '([^']+)';/gm, "require('$1');")
    .replace(/^import \{([^}]*)\} from '([^']+)';/gm, (m, names, mod) => { const n = names.split(',').map(x => x.trim()).filter(x => x && !/^type\s/.test(x)); return n.length ? `const { ${n.join(', ')} } = require('${mod}');` : ''; })
    .replace(/^export default defineConfig\(/m, 'module.exports = defineConfig(')
    .replace(/: Record<[^>]*>/g, '').replace(/\((\w+): string\)/g, '($1)').replace(/, (\w+): string\)/g, ', $1)').replace(/: Page\b/g, '');
}
const auJsPath = (p) => p.replace(/\.spec\.ts$/, '.spec.js').replace(/^playwright\.config\.ts$/, 'playwright.config.js');
/** Plan de test lisible (Markdown) des cas et scénarios choisis. */
function auMd(B, plan) {
  const L = [`# Plan de test — ${new Date().toLocaleDateString((self.qaLoc ? self.qaLoc() : 'fr-FR'))}`, '', `${B.cs.length} cas, ${B.sc.length} scénario(s) choisis pour l’automatisation Playwright.`, ''];
  const steps = (arr) => { L.push('| # | Action | Résultat attendu |', '|---|---|---|'); (arr || []).forEach((s, i) => L.push(`| ${i + 1} | ${String(s.action || s.title || '').replace(/\|/g, '/')} | ${String(s.expected || '').replace(/\|/g, '/')} |`)); L.push(''); };
  B.cs.forEach(x => { const m = plan[x.key] || {}; L.push(`## ${x.c.id ? x.c.id + ' — ' : ''}${x.c.title || x.key}`, '', `Source : ${x.src} · ${x.run ? 'exécuté (' + (x.run.verdict || '') + ')' : 'squelette'}${(m.tags || []).length ? ' · ' + m.tags.map(t => '@' + t).join(' ') : ''}`, ''); if (x.c.preconditions) L.push(`Préconditions : ${x.c.preconditions}`, ''); steps(x.c.steps || (x.run && x.run.steps)); });
  B.sc.forEach(x => { L.push(`## Scénario — ${x.c.title}`, '', `${x.src} · ${x.ready}`, ''); (x.sc.suite.testCases || []).forEach(t => { L.push(`### ${t.id ? t.id + ' — ' : ''}${t.title || ''}`, ''); steps(t.steps); }); });
  return L.join('\n');
}
const AU_FMT = {
  bdd: ['🥒 BDD : Gherkin + stepdefs + Page Objects (zip)', 'Fichiers .feature (Cucumber/Gherkin), stepdefs TypeScript et Page Objects .ts qui utilisent les classes et méthodes Playwright.'],
  script: ['📜 Script Playwright (.spec)', 'Un ou plusieurs fichiers de test à copier dans ton dépôt (dossier tests/).'],
  project: ['📦 Projet complet prêt pour la CI', 'Scripts + configuration + package.json + GitHub Actions / GitLab CI (zip).'],
  xfer: ['⬆ Transfert dans le dépôt existant', 'Zip incrémental : un fichier par cas dans <dossier de tests>/qa-agent/, sans toucher à l’existant.'],
  md: ['📝 Plan de test lisible (Markdown)', 'Étapes et résultats attendus, pour relecture ou revue.'],
  lot: ['🗂 Lot de cas (JSON ou CSV)', 'Format QA007 réimportable (cas seulement).'],
  results: ['🧾 Résultats d’exécution (JSON)', 'Format proche du reporter JSON de Playwright.'],
  backup: ['💾 Sauvegarde des scénarios (JSON)', 'Réimportable avec leurs étapes et leur rejeu.']
};
const AU_CFG = 'auCfg';

// ======================================================================
// 🥒 BDD : .feature (Gherkin) + stepdefs TypeScript + Page Objects (POM) Playwright
// ======================================================================
const bdCap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);
const bdCamel = (s) => { const w = String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9]+/g, ' ').trim().split(' ').filter(Boolean).slice(0, 4); return w.map((x, i) => i ? bdCap(x.toLowerCase()) : x.toLowerCase()).join(''); };
const bdClean = (s) => String(s ?? '').replace(/[\u{1F000}-\u{1FFFF}\u{2190}-\u{27BF}\u{2B00}-\u{2BFF}\u{FE0F}]/gu, ' ').replace(/\s+/g, ' ').trim();
const bdRe = (s) => String(s).replace(/[.*+?^${}()|[\]\\\/]/g, '\\$&');
const bdQ = (s) => JSON.stringify(String(s ?? ''));
/** Chemin d'une URL / valeur d'assertion → nom de classe Page Object. */
function bdPageOf(p) {
  if (!p || /\{\{/.test(p)) return 'HomePage';
  let path = String(p); try { path = new URL(path).pathname; } catch (_) { /* déjà un chemin */ }
  const seg = path.split('?')[0].split('#')[0].split('/').map(s => s.replace(/\.\w{2,5}$/, '')).filter(s => s && !/^\d+$|^[0-9a-f-]{16,}$/i.test(s)).slice(0, 2).map(s => bdCap(bdCamel(s))).filter(Boolean);
  return (seg.join('') || 'Home') + 'Page';
}
/** Nom lisible d'un élément à partir de son locator Playwright. */
function bdPropName(loc) {
  const un = (s) => { try { return JSON.parse('"' + s + '"'); } catch (_) { return s; } };
  let m;
  if ((m = loc.match(/getByRole\("(\w+)", \{ name: "((?:[^"\\]|\\.)*)" \}\)/))) return (bdCamel(un(m[2])) || 'element') + bdCap(m[1]);
  if ((m = loc.match(/getByLabel\("((?:[^"\\]|\\.)*)"\)/))) return (bdCamel(un(m[1])) || 'champ') + 'Field';
  if ((m = loc.match(/getByPlaceholder\("((?:[^"\\]|\\.)*)"\)/))) return (bdCamel(un(m[1])) || 'champ') + 'Field';
  if ((m = loc.match(/getByTestId\("((?:[^"\\]|\\.)*)"\)/))) return bdCamel(un(m[1])) || 'element';
  if ((m = loc.match(/getByText\("((?:[^"\\]|\\.)*)"\)/))) return (bdCamel(un(m[1])) || 'element') + 'Text';
  if ((m = loc.match(/locator\("#([\w-]+)"\)/))) return bdCamel(m[1]) + 'Element';
  if ((m = loc.match(/\[name=\\?"([\w.-]+)/))) return bdCamel(m[1]) + 'Field';
  return 'element';
}
/** Actions d'une étape → actions normalisées { t, loc?, val?, url?, kind?, ... }. src : 'run' (exécution) ou 'rp' (enregistrement de scénario). */
function bdNorm(a, src, origin) {
  const run = src === 'run';
  const loc = () => run ? pwLoc(a) : pwsLocator(a.desc);
  const val = (v, tpl) => run ? jsStr(tpl ?? v ?? '') : pwsStr(tpl ?? v ?? '');
  const rawUrl = a.urlTemplate || a.url || '';
  switch (a.type) {
    case 'navigate': return { t: 'goto', url: run ? (a.urlTemplate ? jsStr(a.urlTemplate) : bdQ(a.url)) : pwsUrl(rawUrl, origin), path: rawUrl };
    case 'click': return { t: 'click', loc: loc() };
    case 'type': return { t: 'type', loc: loc(), val: val(a.value, a.template), enter: !!a.enter };
    case 'select': return { t: 'select', loc: loc(), val: run ? bdQ(a.value) : val(a.value, a.valueTemplate), label: !run };
    case 'assert': {
      const v = a.valueTemplate ?? a.value ?? '';
      if (a.kind === 'url') return { t: 'url', val: bdQ(bdRe(v)), path: /^\//.test(v) || /^https?:/.test(v) ? v : /^[\w\/.-]+$/.test(v) ? '/' + v : '' };
      if (a.kind === 'visible') return { t: 'visible', loc: run ? a.locator : pwsLocator(a.desc) };
      return { t: 'text', val: val(a.value, a.valueTemplate) };
    }
    case 'press_key': return { t: 'raw', code: `await page.keyboard.press(${bdQ(a.key || 'Enter')});` };
    case 'back': return { t: 'raw', code: 'await page.goBack();' };
    case 'scroll': return { t: 'raw', code: `await page.mouse.wheel(0, ${a.direction === 'up' ? -600 : 600});` };
    case 'store': return { t: 'raw', code: `VARS[${bdQ(a.name)}] = ''; // TODO : lire « ${String(a.value || '').replace(/[\r\n*]/g, ' ').slice(0, 40)} » sur la page (valeur de l'exécution enregistrée)` };
    case 'a11y_audit': return { t: 'a11y' };
    default: return null;
  }
}
/** Cas normalisés d'un cas exécuté (x.run) ou d'un squelette. */
function bdRunCase(x) {
  const r = x.run, origin = (() => { try { return new URL((r && r.startUrl) || x.c.startUrl).origin; } catch (_) { return ''; } })();
  if (r) {
    const red = r.steps.some(s => !['pass', 'skipped'].includes(s.status));
    return { title: x.c.title || r.plan.title, id: x.c.id || '', startUrl: r.startUrl, ran: !red, injectStart: true, steps: r.steps.map(s => ({ action: s.action, expected: s.expected, acts: (s.actions || []).filter(a => a.ok && (a.type !== 'assert' || a.passed)).map(a => bdNorm(a, 'run', origin)).filter(Boolean) })) };
  }
  return { title: x.c.title || x.key, id: x.c.id || '', startUrl: x.c.startUrl, ran: false, injectStart: true, steps: (x.c.steps || []).map(s => ({ action: s.action || s.title || '', expected: s.expected || '', acts: [] })) };
}
/** Cas normalisés d'un scénario enregistré (cas de pwsCasesOf). */
function bdScnCase(c, first) {
  const origin = (() => { try { return new URL(c.startUrl).origin; } catch (_) { return ''; } })();
  const ran = Array.isArray(c.replay) && c.replay.some(st => st && st.length);
  return { title: c.title, id: '', role: c.role, scenario: c.scenario, startUrl: c.startUrl, ran, injectStart: first, preconditions: c.preconditions, steps: (c.steps || []).map((s, i) => ({ action: s.action || '', expected: s.expected || '', acts: ran ? ((c.replay || [])[i] || []).map(a => bdNorm(a, 'rp', origin)).filter(Boolean) : [] })) };
}
/** Regroupe les éléments choisis en « features » (une par scénario, ou un seul parcours). */
async function bdUnits(B, mode) {
  const units = [];
  if (B.cs.length) units.push({ name: 'Cas validés', cases: B.cs.map(bdRunCase), shared: false });
  if (B.sc.length) {
    const all = await getScenarios(), byId = new Map(all.map(s => [s.id, s])), pack = new Map(all.map(s => [s.id, pwsPackScenario(s, all)]));
    const chain = (sc, seen = new Set()) => { const o = []; if (!sc || seen.has(sc.id) || seen.size > 5) return o; seen.add(sc.id); if (sc.prerequisiteId) o.push(...chain(byId.get(sc.prerequisiteId), seen)); o.push(sc); return o; };
    const mk = (list) => { let first = true; return list.flatMap(({ sc, role }) => pwsCasesOf(pack.get(sc.id), role).map(c => { const r = bdScnCase(c, first); first = false; return r; })); };
    if (mode === 'journey') {
      const seen = new Set(), ord = [], push = (sc, role) => { if (!sc || seen.has(sc.id)) return; seen.add(sc.id); ord.push({ sc, role }); };
      const picks = B.sc.map(x => ({ sc: x.sc, role: x.sc.isPrereq ? 'pre' : 'step' }));
      picks.filter(p => p.role === 'pre').forEach(p => chain(p.sc).forEach(s => push(s, 'pre')));
      picks.filter(p => p.role !== 'pre').forEach(p => chain(p.sc).slice(0, -1).forEach(s => push(s, 'pre')));
      picks.filter(p => p.role !== 'pre').forEach(p => push(p.sc, 'step'));
      units.push({ name: 'Parcours E2E', cases: mk(ord), shared: true });
    } else B.sc.forEach(x => units.push({ name: x.sc.name, cases: mk(chain(x.sc).map(s => ({ sc: s, role: s.id === x.sc.id ? 'step' : 'pre' }))), shared: true }));
  }
  return units;
}
/** Génère le projet BDD complet : [[chemin, contenu]]. */
async function auBdd(B, plan, cfg, base) {
  const units = await bdUnits(B, cfg.org);
  const poms = new Map(); // classe → { props: Map(loc→nom), names:Set, methods:Map(nom→corps), gotos:Map(url→nom) }
  const pom = (cls) => { if (!poms.has(cls)) poms.set(cls, { props: new Map(), names: new Set(), methods: new Map(), gotos: new Map() }); return poms.get(cls); };
  const prop = (cls, loc) => { const P = pom(cls); if (P.props.has(loc)) return P.props.get(loc); let n = bdPropName(loc) || 'element', k = n, i = 2; while (P.names.has(k)) k = n + i++; P.names.add(k); P.props.set(loc, k); return k; };
  const method = (cls, name, args, body) => { const P = pom(cls); if (!P.methods.has(name)) P.methods.set(name, `  async ${name}(${args}) {\n    ${body}\n  }`); return name; };
  let a11y = false;
  const steps = new Map(); // texte → { kw, code }
  const reg = (kw, text, code) => { let t = text, n = 2; while (steps.has(t) && steps.get(t).code !== code) t = `${text} (variante ${n++})`; if (!steps.has(t)) steps.set(t, { kw, code }); return t; };
  const feats = [], tagsOf = (c) => [...(c.id ? ['@' + c.id.replace(/[^\w-]/g, '')] : []), ...(((plan[c.key] || {}).tags) || []).map(t => '@' + t)];
  let cls = 'HomePage';
  const useCls = (c) => { cls = c || cls; pom(cls); return cls; };
  /** Code stepdef d'une action. */
  const emit = (a) => {
    pom(cls);
    const C = a.path !== undefined && ['goto', 'url'].includes(a.t) && a.path ? useCls(bdPageOf(a.path)) : cls; const o = `new ${C}(this.page)`;
    switch (a.t) {
      case 'goto': { const P = pom(C); let m = P.gotos.get(a.url); if (!m) { m = P.gotos.size ? 'goto' + (P.gotos.size + 1) : 'goto'; P.gotos.set(a.url, m); method(C, m, '', `await this.page.goto(${a.url});`); } return `await ${o}.${m}();`; }
      case 'click': { const p = prop(cls, a.loc), m = method(cls, 'click' + bdCap(p), '', `await this.${p}.click();`); return `await new ${cls}(this.page).${m}();`; }
      case 'type': { const p = prop(cls, a.loc), m = method(cls, 'fill' + bdCap(p), 'value: string', `await this.${p}.fill(value);`); let s = `await new ${cls}(this.page).${m}(${a.val});`; if (a.enter) { const e = method(cls, 'pressEnterIn' + bdCap(p), '', `await this.${p}.press('Enter');`); s += `\n  await new ${cls}(this.page).${e}();`; } return s; }
      case 'select': { const p = prop(cls, a.loc), m = method(cls, 'select' + bdCap(p), 'value: string', `await this.${p}.selectOption(${a.label ? '{ label: value }' : 'value'});`); return `await new ${cls}(this.page).${m}(${a.val});`; }
      case 'url': return `await new ${C}(this.page).expectUrl(${a.val});`;
      case 'text': return `await new ${cls}(this.page).expectText(${a.val});`;
      case 'visible': { const p = prop(cls, a.loc), m = method(cls, 'expect' + bdCap(p) + 'Visible', '', `await expect(this.${p}).toBeVisible();`); return `await new ${cls}(this.page).${m}();`; }
      case 'a11y': a11y = true; return `await new ${cls}(this.page).expectNoA11yViolations();`;
      case 'raw': return a.code;
      default: return '';
    }
  };
  const flat = [];
  units.forEach(u => {
    const L = ['# language: fr', `# Généré par QA007 le ${new Date().toLocaleString((self.qaLoc ? self.qaLoc() : 'fr-FR'))} — ${u.cases.length} scénario(s) Gherkin.`, '# Les scénarios s’enchaînent dans la même page (prérequis d’abord) : ne pas les lancer isolément.', '', `@qa-agent`, `Fonctionnalité: ${bdClean(u.name) || 'Parcours'}`, ''];
    u.cases.forEach((c, ci) => {
      if (!u.shared || ci === 0) cls = 'HomePage';
      const lines = []; let prev = '';
      const line = (kw, text, code, pending) => { const body = pending ? "return 'pending'; // TODO : cas jamais rejoué avec succès dans QA007 — compléter le Page Object" : code; const t = reg(kw, text, body); const k = kw === 'Alors' ? 'Alors' : prev === kw ? 'Et' : kw === 'Soit' ? 'Soit' : 'Quand'; lines.push(`    ${k} ${t}`); prev = kw; };
      const first = (c.steps[0] || { acts: [] }).acts[0];
      if (c.startUrl && c.injectStart && !(c.ran && first && first.t === 'goto')) {
        const origin = (() => { try { return new URL(c.startUrl).origin; } catch (_) { return ''; } })(), u2 = pwsUrl(c.startUrl, origin), pth = (() => { try { return new URL(c.startUrl).pathname; } catch (_) { return c.startUrl; } })();
        const code = emit({ t: 'goto', url: u2, path: c.startUrl }); line('Soit', `je suis sur la page « ${pth || '/'} »`, code);
      }
      c.steps.forEach((s) => {
        const act = s.acts.filter(a => !['url', 'text', 'visible', 'a11y'].includes(a.t)), chk = s.acts.filter(a => ['url', 'text', 'visible', 'a11y'].includes(a.t));
        const when = bdClean(s.action), then = bdClean(s.expected);
        if (when && (act.length || !c.ran)) { const code = act.map(emit).filter(Boolean).join('\n  ') || '// aucune action enregistrée pour cette étape'; line('Quand', when, code, !c.ran); }
        if (chk.length || (then && !c.ran)) { const code = chk.map(emit).filter(Boolean).join('\n  '); line('Alors', 'attendu : ' + (then || 'contrôle de l’étape'), code, !c.ran); }
        else if (then && c.ran) { line('Alors', 'attendu : ' + then, '// contrôle visuel non automatisé : à vérifier à la main ou à compléter par une assertion'); }
      });
      const tags = [...tagsOf({ id: c.id, key: '' }), ...(c.ran ? [] : ['@a-completer']), ...(c.role === 'pre' ? ['@prerequis'] : [])];
      if (tags.length) L.push(`  ${tags.join(' ')}`); L.push(`  Scénario: ${bdClean((c.scenario && u.cases.some(x => x.scenario !== c.scenario) ? c.scenario + ' › ' : '') + c.title) || 'Cas ' + (ci + 1)}`);
      if (c.preconditions) L.push(`    # Préconditions : ${bdClean(c.preconditions)}`);
      L.push(...lines, '');
    });
    feats.push([`features/${pwsSlug(u.name)}.feature`, L.join('\n')]);
    flat.push(u);
  });
  // ---- Page Objects
  const used = [...poms.keys()].filter(c => { const P = poms.get(c); return P.props.size || P.methods.size || [...steps.values()].some(v => v.code.includes('new ' + c + '(')); }).sort(), files = [];
  const baseTs = ["import { expect, type Page } from '@playwright/test';", ...(a11y ? ["import AxeBuilder from '@axe-core/playwright';"] : []), '',
    '/** Page de base : actions communes à toutes les pages (assertions génériques). */', 'export class BasePage {', '  constructor(protected readonly page: Page) {}', '',
    '  async expectUrl(pattern: string) {', "    await expect(this.page).toHaveURL(new RegExp(pattern, 'i'));", '  }', '',
    '  async expectText(text: string) {', "    await expect(this.page.locator('body')).toContainText(text, { ignoreCase: true });", '  }',
    ...(a11y ? ['', '  async expectNoA11yViolations() {', "    const r = await new AxeBuilder({ page: this.page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();", "    expect(r.violations.filter(v => ['critical', 'serious'].includes(v.impact ?? '')).map(v => v.id)).toEqual([]);", '  }'] : []), '}', ''].join('\n');
  files.push(['src/pages/BasePage.ts', baseTs]);
  used.forEach(c => {
    const P = poms.get(c), props = [...P.props.entries()];
    files.push([`src/pages/${c}.ts`, ["import { expect, type Locator, type Page } from '@playwright/test';", "import { sub, VARS, YOP } from '../support/vars';", "import { BasePage } from './BasePage';", '', `/** Page Object « ${c.replace(/Page$/, '')} » — éléments et actions de la page (générés depuis les exécutions enregistrées). */`, `export class ${c} extends BasePage {`,
      ...props.map(([, n]) => `  readonly ${n}: Locator;`), props.length ? '' : null, '  constructor(page: Page) {', '    super(page);', ...props.map(([l, n]) => `    this.${n} = ${l};`), '  }', ...(P.methods.size ? [''] : []), ...[...P.methods.values()].flatMap((m, i, arr) => i < arr.length - 1 ? [m, ''] : [m]), '}', ''].filter(x => x !== null).join('\n')]);
  });
  // ---- stepdefs
  const kwFn = { Soit: 'Given', Quand: 'When', Alors: 'Then' };
  const sd = ["import { Given, When, Then } from '@cucumber/cucumber';", "import { expect } from '@playwright/test';", "import type { CustomWorld } from '../support/world';", "import { sub, VARS, YOP } from '../support/vars';", ...used.map(c => `import { ${c} } from '../pages/${c}';`), '',
    '// Étapes Gherkin → méthodes des Page Objects (src/pages). Texte identique = même étape réutilisée par plusieurs scénarios.', ''];
  steps.forEach((v, text) => {
    const kind = v.kw === 'Alors' ? 'Then' : v.kw === 'Soit' ? 'Given' : 'When', raw = /\bpage\./.test(v.code) && !/this\.page/.test(v.code.replace(/\bpage\./g, ''));
    sd.push(`${kind}(/^${bdRe(text)}$/, async function (this: CustomWorld) {`, ...(/\bpage\./.test(v.code) ? ['  const page = this.page;'] : []), ...v.code.split('\n').map(l => '  ' + l.replace(/^ {2}/, '')), '});', '');
  });
  const V = '1.48.0';
  const support = [
    ['src/support/vars.ts', ['// Variables partagées : valeurs mémorisées, identité yopmail jetable, comptes de test (variables d’environnement, jamais dans les fichiers).', 'export const VARS: Record<string, string> = {};', ...PWS_HEADER.filter(l => /^const YOP/.test(l)).map(l => 'export ' + l), 'export const sub = (s: string) => s.replace(/\\{\\{\\s*([\\w.:-]+)\\s*\\}\\}/g, (_m, k: string) => {', ...PWS_HEADER.slice(3, 9).map(l => '  ' + l.trim()).filter(l => !/^\}\);/.test(l)), "  return '{{' + k + '}}';", '});', ''].join('\n')],
    ['src/support/world.ts', ["import { setWorldConstructor, World, IWorldOptions, BeforeAll, AfterAll, Before, After, Status, setDefaultTimeout } from '@cucumber/cucumber';", "import { chromium, type Browser, type BrowserContext, type Page } from '@playwright/test';", "import 'dotenv/config';", '', 'setDefaultTimeout(60_000);', '', 'let browser: Browser;', '// Une page par fichier .feature : les scénarios d’une même fonctionnalité s’enchaînent dans le même état (connexion, panier…).', 'const shared: { uri?: string; context?: BrowserContext; page?: Page } = {};', '',
      'export class CustomWorld extends World {', '  page!: Page;', '  context!: BrowserContext;', '  constructor(options: IWorldOptions) { super(options); }', '}', 'setWorldConstructor(CustomWorld);', '',
      "BeforeAll(async () => { browser = await chromium.launch({ headless: process.env.HEADED !== '1', executablePath: process.env.CHROMIUM_PATH || undefined }); });",
      'Before(async function (this: CustomWorld, { pickle }) {', '  if (shared.uri !== pickle.uri) {', '    await shared.context?.close();', '    shared.context = await browser.newContext({ baseURL: process.env.BASE_URL });', '    shared.page = await shared.context.newPage();', '    shared.uri = pickle.uri;', '  }', '  this.context = shared.context!;', '  this.page = shared.page!;', '});',
      'After(async function (this: CustomWorld, { result }) {', '  if (result?.status === Status.FAILED) this.attach(await this.page.screenshot(), \'image/png\');', '});', 'AfterAll(async () => { await shared.context?.close(); await browser?.close(); });', ''].join('\n')],
    ['cucumber.js', ["// Configuration Cucumber : TypeScript via ts-node, rapports HTML / JSON / JUnit.", 'const base = {', "  requireModule: ['ts-node/register'],", "  require: ['src/support/**/*.ts', 'src/steps/**/*.ts'],", "  paths: ['features/**/*.feature'],", "  format: ['progress-bar', 'html:reports/cucumber.html', 'json:reports/cucumber.json', 'junit:reports/cucumber.xml']", '};', 'module.exports = {', "  default: { ...base, tags: 'not @a-completer' }, // exclut les scénarios jamais rejoués avec succès dans QA007", '  all: base // npm run test:all : tous les scénarios (les @a-completer restent pending)', '};', ''].join('\n')],
    ['package.json', JSON.stringify({ name: 'qa-agent-cucumber-playwright', private: true, scripts: { test: 'cucumber-js', 'test:smoke': "cucumber-js --tags '@smoke'", 'test:headed': 'HEADED=1 cucumber-js', 'test:all': 'cucumber-js -p all' }, devDependencies: { '@cucumber/cucumber': '^10.9.0', '@playwright/test': V, '@types/node': '^20.14.0', dotenv: '^16.4.5', 'ts-node': '^10.9.2', typescript: '^5.5.0', ...(a11y ? { '@axe-core/playwright': '^4.10.0' } : {}) } }, null, 2)],
    ['tsconfig.json', JSON.stringify({ compilerOptions: { target: 'ES2020', module: 'commonjs', strict: true, esModuleInterop: true, skipLibCheck: true, resolveJsonModule: true, types: ['node'] }, include: ['src/**/*.ts'] }, null, 2)],
    ['.env.example', `BASE_URL=${base || 'https://www.site.fr'}\nTEST_EMAIL=\nTEST_PASSWORD=\n`],
    ['.gitignore', 'node_modules/\n.env\nreports/\n'],
    ['README.md', [`# Tests BDD (Cucumber + Playwright) générés par QA007`, '', `- \`features/\` : ${feats.length} fichier(s) .feature (Gherkin en français)`, '- `src/steps/qa-agent.steps.ts` : définitions d’étapes (stepdefs) en TypeScript', `- \`src/pages/\` : ${used.length} Page Object(s) (POM) — locators et actions Playwright`, '- `src/support/` : monde Cucumber (navigateur Playwright) et variables', '', '## Lancer', '', '1. `npm install` puis `npx playwright install chromium`', '2. Copier `.env.example` en `.env` (BASE_URL, TEST_EMAIL, TEST_PASSWORD)', '3. `npm test` (rapports dans `reports/`)', '', '## À savoir', '', '- Les scénarios d’un même .feature s’enchaînent dans la même page (prérequis d’abord, état partagé) : ne pas les lancer isolément.', '- Scénarios `@a-completer` : cas jamais rejoués avec succès dans QA007 ; leurs étapes sont `pending` et exclues par défaut (`npm run test:all` pour les voir).', '- Page courante des étapes : déduite des navigations (goto) et des contrôles d’URL ; si un clic change de page sans contrôle d’URL, l’élément suivant est rangé dans le Page Object précédent — à déplacer à la main.', '- Les contrôles « attendu » sans assertion enregistrée sont des commentaires (vérification manuelle), pas des tests verts garantis.', '- Aucun mot de passe dans les fichiers : comptes via variables d’environnement.', ''].join('\n')]
  ];
  return { files: [...feats, ['src/steps/qa-agent.steps.ts', sd.join('\n')], ...files, ...support], nFeatures: feats.length, nScenarios: units.reduce((n, u) => n + u.cases.length, 0), nSteps: steps.size, nPoms: used.length, pending: units.reduce((n, u) => n + u.cases.filter(c => !c.ran).length, 0) };
}

async function openAutomateCard() {
  if (typeof pwSources !== 'function') { add('err', 'Module Playwright indisponible.'); return; }
  const FS = 'border:1px solid var(--bd);border-radius:8px;padding:6px 10px;margin:8px 0';
  const cfg = { blocks: { import: false, follow: false, del: false }, fmt: 'bdd', lang: 'ts', org: 'each', lot: 'json', skel: 'fixme', tags: true, incl: false, mark: false, gh: true, gl: true, ...((await chrome.storage.local.get(AU_CFG))[AU_CFG] || {}) };
  cfg.blocks = { import: false, follow: false, del: false, ...(cfg.blocks || {}) };
  const card = add('plan card-in', `<h3>🎭 Automatisation Playwright</h3>
    <div class="meta">① Choisis les tests à automatiser → ② choisis le format de sortie → ③ règle les options → ④ exporte. Les blocs facultatifs sont des <b>options</b> : affiche seulement ceux dont tu as besoin.</div>
    <div class="acts" data-au="blocks" style="align-items:center"><span class="meta"><b>Blocs :</b></span>
      <label style="font-weight:400"><input type="checkbox" data-aub="import" style="width:auto"> 📥 Importer (dépôt CI, résultats, scénarios, lots)</label>
      <label style="font-weight:400"><input type="checkbox" data-aub="follow" style="width:auto"> 📊 Suivi (décisions, étiquettes, dépôt, CI)</label>
      <label style="font-weight:400"><input type="checkbox" data-aub="del" style="width:auto"> 🗑 Supprimer</label></div>
    <div class="meta" data-au="flow"></div>
    <fieldset data-blk-key="au-imp" data-aublk="import" style="${FS}" hidden><legend><b>📥 Importer</b></legend>
      <div data-au="repoinfo" class="meta">Aucun dépôt importé.</div>
      <div class="acts"><button data-au="impRepo">📥 Dépôt Playwright / CI (.zip ou .spec.ts)</button><button data-au="impci">📊 Résultats CI (JSON / JUnit)</button><button data-au="scnimp">📥 Scénarios (sauvegarde JSON, .spec.ts)</button><button data-au="imp">📥 Lot de cas (JSON / CSV)</button><button data-au="mkcases">➕ Créer des cas depuis les tests du dépôt</button><button class="lnk" data-au="clrRepo">✕ Oublier le dépôt</button></div>
      <label class="meta" style="display:flex;gap:6px;align-items:center;font-weight:400"><input type="checkbox" data-au="replace" style="width:auto"> Scénarios : remplacer ceux du même nom (nouvelle version)</label>
      <details data-au="repotests" hidden><summary style="cursor:pointer">Tests du dépôt <span data-au="rtn"></span></summary><div data-au="rtl" style="max-height:200px;overflow:auto"></div></details></fieldset>
    <fieldset data-blk-key="au-1" style="${FS}"><legend><b>① Tests à automatiser</b></legend>
      <div class="acts"><select data-au="filter"><option value="all">Tous</option><option value="undec">À décider</option><option value="todo">À automatiser</option><option value="drop">Écartés</option></select><button class="lnk" data-au="checkrun">☑ Cocher les rejouables</button><button class="lnk" data-au="all">☑ Tout</button><button class="lnk" data-au="none">☐ Rien</button><button class="lnk" data-au="refresh">↻</button></div>
      <div data-au="list" class="meta">Chargement…</div></fieldset>
    <fieldset data-blk-key="au-2" style="${FS}"><legend><b>② Format de sortie</b></legend>
      ${Object.entries(AU_FMT).map(([k, [l, d]]) => `<label style="display:flex;gap:6px;align-items:flex-start;font-weight:400;margin:2px 0"><input type="radio" name="aufmt" data-auf="${k}" style="width:auto;margin-top:3px"><span><b>${l}</b><br><span class="meta">${d}</span></span></label>`).join('')}
      <div class="acts" style="align-items:center"><label class="meta">Langage <select data-au="lang" style="width:auto"><option value="ts">TypeScript (.ts)</option><option value="js">JavaScript (.js, CommonJS)</option></select></label>
        <label class="meta">Scénarios <select data-au="org" style="width:auto"><option value="each">un fichier par scénario</option><option value="journey">un seul parcours E2E (prérequis joués une fois)</option></select></label>
        <label class="meta">Lot <select data-au="lot" style="width:auto"><option value="json">JSON</option><option value="csv">CSV</option></select></label></div></fieldset>
    <fieldset data-blk-key="au-3" style="${FS}"><legend><b>③ Options</b></legend>
      <label>Adresse de base (BASE_URL)<input data-au="base" placeholder="https://int-www.site.fr"></label>
      <label style="font-weight:400">Tests jamais rejoués <select data-au="skel" style="width:auto"><option value="fixme">exportés en test.fixme (à compléter)</option><option value="exclude">exclus de l’export</option></select></label>
      <label style="font-weight:400"><input type="checkbox" data-auo="tags" style="width:auto"> étiquettes (@smoke, @regression…) dans les titres de tests</label>
      <label style="font-weight:400"><input type="checkbox" data-auo="gh" style="width:auto"> projet : pipeline GitHub Actions</label>
      <label style="font-weight:400"><input type="checkbox" data-auo="gl" style="width:auto"> projet : pipeline GitLab CI</label>
      <label style="font-weight:400"><input type="checkbox" data-auo="incl" style="width:auto"> inclure aussi les tests déjà dans le dépôt (mise à jour)</label>
      <label style="font-weight:400"><input type="checkbox" data-auo="mark" style="width:auto"> marquer les cas exportés « 🛠 en cours »</label></fieldset>
    <fieldset data-blk-key="au-4" style="${FS}"><legend><b>④ Exporter</b></legend>
      <div class="meta" data-au="sum"></div>
      <div class="acts"><button data-au="preview">👁 Aperçu</button><button class="primary" data-au="export">⬇ Exporter</button><button data-au="copy">📋 Copier le script</button></div>
      <div data-au="tr" class="meta"></div></fieldset>
    <fieldset data-blk-key="au-del" data-aublk="del" style="${FS}" hidden><legend><b>🗑 Supprimer</b></legend>
      <div class="meta">Coche, dans la liste ①, les éléments à supprimer, puis supprime : les scénarios et les cas du jeu en cours sont effacés de l’extension (rien n’est écrit dans Jira ni dans le dépôt).</div>
      <div class="acts"><button data-au="dodel">🗑 Supprimer les éléments cochés</button></div></fieldset>
    <input type="file" data-au="file" accept=".json,.csv,.xml,application/json,text/csv,text/xml" hidden><input type="file" data-au="repofile" accept=".zip,.ts,.js,.mjs,.tsx" multiple hidden><input type="file" data-au="scnfile" accept=".json,.ts,.js,.txt" multiple hidden>
    <div class="meta" data-au="st"></div>`, true);
  const q = (k) => card.querySelector(`[data-au=${k}]`);
  let items = [], plan = {}, repo = null, ciMap = {}, mode = '';
  const saveCfg = () => chrome.storage.local.set({ [AU_CFG]: cfg });
  const ciOf = (c) => { const id = String(c.id || '').toLowerCase(); const hit = Object.entries(ciMap).find(([n, v]) => (id && n.includes(id)) || n === autoNorm(c.title)); return hit ? hit[1] : null; };
  const isScn = (x) => x.kind === 'scn';
  const dOf = (x) => { if (!isScn(x)) return autoDepot(x, repo, plan[x.key]); const cs = x.sc.suite.testCases || [], n = repo ? cs.filter(c => autoRepoMatch(c, repo)).length : 0, m = plan[x.key]; return n && n === cs.length ? { st: 'in', t: { file: n + '/' + cs.length + ' cas du scénario', mode: 'test' } } : m && m.transfer ? { st: 'sent', at: m.transfer.at } : { st: 'todo', part: n, tot: cs.length }; };
  const stOf = (x) => (plan[x.key] || {}).status || '';
  const isSkel = (x) => isScn(x) ? x.ready === '✎ squelette' : !x.run;
  const drawRepo = () => {
    q('repoinfo').innerHTML = repo ? `✔ <b>${repo.tests.length} test(s)</b> dans ${repo.files.length} fichier(s) · importé le ${esc(new Date(repo.importedAt).toLocaleString((self.qaLoc ? self.qaLoc() : 'fr-FR')))} (${esc(repo.source)})<br>Dossier de tests : <code>${esc(repo.testDir || 'tests')}</code>` : 'Aucun dépôt importé : sans lui, tous les tests sont « 🆕 à transférer ».';
    q('repotests').hidden = !repo; if (!repo) return; q('rtn').textContent = `(${repo.tests.length})`;
    q('rtl').innerHTML = `<table class="ihm" style="font-size:12px;width:100%"><tbody>${repo.tests.map(t => { const ci = ciMap[autoNorm(t.title)]; return `<tr><td>${t.mode !== 'test' ? '🟠 ' + t.mode + ' ' : ''}<b>${esc(t.id || '')}</b> ${esc(String(t.title).slice(0, 60))}<div class="meta">${esc(t.file)}</div></td><td>${ci ? (ci.status === 'passed' ? '🟢' : ci.status === 'failed' ? '🔴' : '⚪') : '—'}</td></tr>`; }).join('')}</tbody></table>`;
  };
  const load = async () => {
    const out = [];
    try { (await getScenarios()).filter(sc => sc.suite && (sc.suite.testCases || []).length).forEach(sc => {
      const cases = sc.suite.testCases, ran = cases.filter(t => { const r = typeof pwsValidReplay === 'function' ? pwsValidReplay(t) : null; return (r && r.some(z => z && z.length)) || (t.steps || []).some(z => z.rp && z.rp.length); }).length;
      out.push({ kind: 'scn', key: 's:' + sc.id, c: { id: '', title: sc.name, startUrl: (cases[0] || {}).startUrl }, run: null, src: `Scénario · ${cases.length} cas${sc.isPrereq ? ' · prérequis' : ''}`, ready: ran === cases.length ? '▶ rejouable' : ran ? `◐ ${ran}/${cases.length} rejouable(s)` : '✎ squelette', sc }); }); } catch (_) { /* pas de scénarios */ }
    (await pwSources()).filter(x => !/^Scénario «/.test(x.src)).forEach(x => out.push(x));
    return out;
  };
  const applyCfg = () => {
    card.querySelectorAll('[data-aub]').forEach(c => { c.checked = !!cfg.blocks[c.dataset.aub]; });
    card.querySelectorAll('[data-aublk]').forEach(f => { f.hidden = !cfg.blocks[f.dataset.aublk]; });
    card.querySelectorAll('[data-auf]').forEach(r => { r.checked = r.dataset.auf === cfg.fmt; });
    ['lang', 'org', 'lot', 'skel'].forEach(k => { q(k).value = cfg[k]; });
    ['tags', 'incl', 'mark', 'gh', 'gl'].forEach(k => { card.querySelector(`[data-auo=${k}]`).checked = !!cfg[k]; });
    q('lang').parentNode.style.display = ['script', 'project', 'xfer'].includes(cfg.fmt) ? '' : 'none'; q('org').parentNode.style.display = ['script', 'project', 'xfer', 'bdd'].includes(cfg.fmt) ? '' : 'none'; q('lot').parentNode.style.display = cfg.fmt === 'lot' ? '' : 'none';
    q('export').textContent = '⬇ Exporter : ' + AU_FMT[cfg.fmt][0].replace(/^\S+\s/, ''); q('copy').style.display = cfg.fmt === 'script' ? '' : 'none';
  };
  const chosen = () => items.filter(x => ['todo', 'wip', 'done'].includes(stOf(x)));
  const draw = async () => {
    items = await load(); plan = await autoLoad(); repo = await autoRepoLoad(); ciMap = await autoCiLoad(); drawRepo(); applyCfg();
    if (!q('base').value) { const u = items.find(x => (x.run && x.run.startUrl) || (x.c && x.c.startUrl)); try { q('base').value = new URL((u.run && u.run.startUrl) || u.c.startUrl).origin; } catch (_) { q('base').value = (repo && repo.baseURL) || ''; } }
    const f = q('filter').value, F = cfg.blocks.follow, del = cfg.blocks.del;
    const vis = items.map((x, i) => ({ x, i, m: plan[x.key] || {}, d: dOf(x) })).filter(r => f === 'all' || (f === 'todo' ? ['todo', 'wip', 'done'].includes(stOf(r.x)) : (stOf(r.x) || 'undec') === f));
    const dl = { in: (d) => `🟢 dans le dépôt<div class="meta">${esc(d.t.file)}${d.t.mode !== 'test' ? ' · 🟠 ' + d.t.mode : ''}</div>`, sent: (d) => `📤 exporté le ${esc(new Date(d.at).toLocaleDateString((self.qaLoc ? self.qaLoc() : 'fr-FR')))}<div class="meta">à confirmer</div>`, todo: (d) => '🆕 à transférer' + (d.part ? `<div class="meta">${d.part}/${d.tot} cas déjà dans le dépôt</div>` : '') };
    q('list').innerHTML = vis.length ? `<table class="ihm" style="font-size:12px;width:100%"><thead><tr><th title="Ce test sera automatisé et exporté">🎭 Automatiser</th><th title="Ne pas automatiser ce test">🚫 Écarter</th><th>Cas / scénario</th>${F ? '<th>Décision</th><th>Étiquettes</th><th>Dépôt</th><th>CI</th>' : ''}${del ? '<th>🗑</th>' : ''}</tr></thead><tbody>${vis.map(({ x, i, m, d }) => { const ci = m.ci || ciOf(x.c), s = stOf(x); return `<tr style="${s === 'drop' ? 'opacity:.55' : ''}"><td style="text-align:center"><input type="checkbox" data-aua="${i}" ${['todo', 'wip', 'done'].includes(s) ? 'checked' : ''} style="width:auto"></td><td style="text-align:center"><input type="checkbox" data-aue="${i}" ${s === 'drop' ? 'checked' : ''} style="width:auto"></td>
      <td title="${esc(x.src)}">${isScn(x) ? '🗂 ' : ''}<b>${esc(x.c.id || '')}</b> ${esc(String(x.c.title || x.key).slice(0, 55))}<div class="meta">${isScn(x) ? esc(x.ready) : (x.run ? '▶ exécuté ' + esc(x.run.verdict || '') : '✎ squelette')} · ${esc(x.src)}</div></td>
      ${F ? `<td><select data-aus="${i}">${Object.entries(AUTO_STATUS).map(([k, l]) => `<option value="${k}" ${s === k ? 'selected' : ''}>${l}</option>`).join('')}</select></td>
      <td>${isScn(x) ? '<span class="meta">—</span>' : AUTO_TAGS.map(t => `<label style="font-weight:400;margin-right:4px"><input type="checkbox" data-aut="${i}:${t}" style="width:auto" ${(m.tags || []).includes(t) ? 'checked' : ''}>@${t}</label>`).join('')}</td>
      <td>${dl[d.st](d)}</td><td>${ci ? (ci.status === 'passed' ? '🟢' : ci.status === 'failed' ? '🔴' : '⚪') : '—'}</td>` : ''}${del ? `<td style="text-align:center"><input type="checkbox" data-aud="${i}" style="width:auto"${/^QA-ALM/i.test(x.src) ? ' disabled title="géré dans QA-ALM"' : ''}></td>` : ''}</tr>`; }).join('')}</tbody></table>` : 'Aucun test pour ce filtre : valide des cas (jeu en cours, scénario ou QA-ALM) ou importe des scénarios, un lot ou le dépôt (option « 📥 Importer »).';
    const n = (k) => items.filter(x => stOf(x) === k).length, nA = chosen().length;
    q('flow').textContent = `${items.length} élément(s) · ${nA} à automatiser · ${n('drop')} écarté(s) · ${n('')} à décider`;
    sum();
  };
  const sum = () => { const sel = chosen().filter(x => cfg.incl || dOf(x).st !== 'in'); q('sum').innerHTML = `<b>${sel.length}</b> test(s) choisi(s) (${sel.filter(x => !isScn(x)).length} cas, ${sel.filter(isScn).length} scénario(s))${sel.length < chosen().length ? ` · ${chosen().length - sel.length} déjà dans le dépôt, exclus` : ''} → <b>${AU_FMT[cfg.fmt][0]}</b>`; };
  const setStatus = async (x, s) => { plan[x.key] = { ...(plan[x.key] || {}), status: s, updatedAt: new Date().toISOString() }; if (!s) delete plan[x.key].status; await autoSave(plan); };
  /** Sélection → fichiers Playwright (cas : un fichier ; scénarios : selon l’organisation). */
  const build = async () => {
    let sel = chosen().filter(x => cfg.incl || dOf(x).st !== 'in'); const skipped = cfg.skel === 'exclude' ? sel.filter(isSkel).length : 0; if (cfg.skel === 'exclude') sel = sel.filter(x => !isSkel(x));
    const cs = sel.filter(x => !isScn(x)), sc = sel.filter(isScn), specs = [], pl = cfg.tags ? plan : {};
    if (cs.length) specs.push({ path: 'tests/qa-agent-cas.spec.ts', content: pwSpec(cs.map(x => autoTagged(x, pl[x.key]))) });
    if (sc.length) specs.push(...pwsSpecFiles(sc.map(x => ({ id: x.sc.id, role: x.sc.isPrereq ? 'pre' : 'step' })), await getScenarios(), cfg.org === 'journey' ? 'journey' : 'each', 'Parcours E2E'));
    const js = cfg.lang === 'js', conv = (f) => ({ path: js ? auJsPath(f.path) : f.path, content: js ? auToJs(f.content) : f.content });
    const out = specs.map(conv);
    return { cs, sc, specs: out, skipped, fixme: out.reduce((n, f) => n + (f.content.match(/test\.fixme\(/g) || []).length, 0), tests: out.reduce((n, f) => n + (f.content.match(/^\s*test(?:\.fixme)?\(/gm) || []).length, 0), pl, conv };
  };
  const showPreview = (B) => {
    q('tr').innerHTML = `<b>${B.tests} test(s) Playwright</b> dans ${B.specs.length} fichier(s) (${cfg.lang === 'js' ? 'JavaScript' : 'TypeScript'})${B.fixme ? ` · <b>⚠ ${B.fixme} test.fixme</b> (jamais rejoué : à compléter avant la CI)` : ' · tous rejouables'}${B.skipped ? ` · ${B.skipped} test(s) jamais rejoué(s) exclu(s)` : ''}.`
      + B.specs.map(f => `<details style="margin:3px 0"><summary><code>${esc(f.path)}</code> <span class="meta">${f.content.split('\n').length} lignes</span></summary><pre style="max-height:240px;overflow:auto;font-size:11px;background:var(--code,#f6f6f6);padding:6px;border-radius:6px;white-space:pre-wrap">${esc(f.content.slice(0, 4000))}</pre></details>`).join('');
  };
  card.addEventListener('change', async (e) => {
    const d = e.target.dataset || {};
    try {
      if (d.aub) { cfg.blocks[d.aub] = e.target.checked; await saveCfg(); await draw(); return; }
      if (d.auf) { cfg.fmt = d.auf; await saveCfg(); applyCfg(); sum(); return; }
      if (d.auo) { cfg[d.auo] = e.target.checked; await saveCfg(); sum(); return; }
      if (d.au === 'lang' || d.au === 'org' || d.au === 'lot' || d.au === 'skel') { cfg[d.au] = e.target.value; await saveCfg(); return; }
      if (d.au === 'filter') { await draw(); return; }
      if (d.aua != null && items[d.aua]) { await setStatus(items[d.aua], e.target.checked ? 'todo' : ''); await draw(); return; }
      if (d.aue != null && items[d.aue]) { await setStatus(items[d.aue], e.target.checked ? 'drop' : ''); await draw(); return; }
      if (d.aus != null && items[d.aus]) { await setStatus(items[d.aus], e.target.value); await draw(); return; }
      if (d.aut) { const [i, tag] = d.aut.split(':'); const k = items[i].key; const cur = new Set((plan[k] || {}).tags || []); e.target.checked ? cur.add(tag) : cur.delete(tag); plan[k] = { ...(plan[k] || {}), tags: [...cur] }; await autoSave(plan); }
    } catch (err) { q('st').textContent = '❌ ' + err.message; }
  });
  card.addEventListener('click', async (e) => {
    const b = e.target.closest('button[data-au]'); if (!b) return; const k = b.dataset.au;
    try {
    if (k === 'all' || k === 'none') { items.forEach(x => { if (k === 'all') { if (!['todo', 'wip', 'done'].includes(stOf(x))) plan[x.key] = { ...(plan[x.key] || {}), status: 'todo' }; } else if (['todo', 'wip', 'done'].includes(stOf(x))) delete (plan[x.key] || {}).status; }); await autoSave(plan); await draw(); return; }
    if (k === 'checkrun') { items.forEach(x => { if (!isSkel(x) && !['done', 'drop'].includes(stOf(x))) plan[x.key] = { ...(plan[x.key] || {}), status: 'todo' }; }); await autoSave(plan); await draw(); q('st').textContent = 'Cochés : les tests rejouables (déjà exécutés).'; return; }
    if (k === 'refresh') { await draw(); return; }
    if (k === 'imp' || k === 'impci') { mode = k; q('file').click(); return; }
    if (k === 'impRepo') { q('repofile').click(); return; }
    if (k === 'scnimp') { q('scnfile').click(); return; }
    if (k === 'clrRepo') { await chrome.storage.local.remove(AUTO_REPO); await draw(); q('st').textContent = 'Dépôt oublié (les cas et leurs statuts sont conservés).'; return; }
    if (k === 'mkcases') {
      if (!repo) { q('st').textContent = '⚠ Importe d’abord le dépôt.'; return; }
      const have = new Set(items.map(x => autoNorm(x.c.title)));
      const cases = repo.tests.filter(t => t.mode !== 'skip' && !have.has(autoNorm(t.title)) && !items.some(x => t.id && x.c.id === t.id)).map((t, i) => ({ id: t.id || `PW-${String(i + 1).padStart(3, '0')}`, title: t.title.replace(/\s*@[\w-]+/g, '').trim() || t.title, startUrl: /^https?:/.test(t.url) ? t.url : '', preconditions: '', data: '', priority: (t.tags.find(x => /^P\d$/i.test(x)) || 'P2').toUpperCase(), type: 'Nominal', status: 'validated', criteria: [], steps: t.steps.length ? t.steps.map(s => ({ action: s.action, expected: s.expected })) : [{ action: 'Voir le test ' + t.file + ':' + t.line, expected: '' }], fromPlaywright: t.file }));
      if (!cases.length) { q('st').textContent = 'Tous les tests du dépôt ont déjà un cas dans QA007.'; return; }
      const sc = await saveScenario({ name: 'Playwright CI — ' + new Date().toLocaleDateString((self.qaLoc ? self.qaLoc() : 'fr-FR')), description: 'Cas créés depuis les tests du dépôt (lecture des étapes, code d’origine inchangé dans le dépôt)', suite: { generatedAt: new Date().toISOString(), request: 'Import dépôt Playwright', reply: '', stories: [], uncovered: [], testCases: cases } });
      await draw(); q('st').textContent = `✔ ${cases.length} cas créé(s) dans le scénario « ${sc.name} » (étapes déduites du code ; le test du dépôt reste la référence).`; return;
    }
    if (k === 'dodel') {
      const D = items.filter((x, i) => { const c = card.querySelector(`[data-aud="${i}"]`); return c && c.checked && !c.disabled; }); if (!D.length) { q('st').textContent = '⚠ Coche d’abord des éléments dans la colonne 🗑 de la liste ①.'; return; }
      const ok = await panelConfirm(`🗑 Supprimer définitivement ${D.length} élément(s) ?\n\n${D.map(x => '• ' + String(x.c.title || x.key).slice(0, 60)).join('\n').slice(0, 600)}\n\nLes scénarios et les cas du jeu en cours sont effacés de l’extension (rien n’est écrit dans Jira ni dans le dépôt de la CI).`, { ok: 'Supprimer' });
      if (!ok) return;
      let keep = await getScenarios();
      for (const x of D) {
        if (isScn(x)) { keep = keep.filter(s => s.id !== x.sc.id); keep.forEach(s => { if (s.prerequisiteId === x.sc.id) s.prerequisiteId = null; }); }
        else {
          if (/^Jeu en cours/.test(x.src) && typeof lastSuite !== 'undefined' && lastSuite) { lastSuite.testCases = (lastSuite.testCases || []).filter(t => pwKeyOf(t.id, t.title) !== x.key); try { saveSuite(lastSuite); } catch (_) { /* brouillon non sauvegardé */ } }
          try { const { [PW_RUNS_KEY]: runs = {} } = await chrome.storage.local.get(PW_RUNS_KEY); delete runs[x.key]; await chrome.storage.local.set({ [PW_RUNS_KEY]: runs }); } catch (_) { /* rien */ }
        }
        delete plan[x.key];
      }
      await setScenarios(keep); await autoSave(plan); await draw(); q('st').textContent = `🗑 ${D.length} élément(s) supprimé(s).`; return;
    }
    // ---- aperçu / copie / export de la sélection
    const B = await build(); const info = `${B.cs.length} cas, ${B.sc.length} scénario(s)`, fmt = cfg.fmt;
    if (fmt === 'backup' && (k === 'export')) { const all = await getScenarios(), ids = B.sc.map(x => x.sc.id), sel2 = ids.length ? all.filter(s => ids.includes(s.id)) : all; download(pwsBackup(sel2.map(s => pwsPackScenario(s, all))), 'qa-agent-scenarios.json', 'application/json'); q('st').textContent = `✔ Sauvegarde de ${sel2.length} scénario(s)${ids.length ? ' choisis' : ' (aucun choisi : tous)'}.`; return; }
    if (!B.cs.length && !B.sc.length) { q('st').textContent = '⚠ Aucun test choisi : coche « 🎭 Automatiser » dans la liste ① (les tests déjà dans le dépôt sont exclus sauf option « inclure »).'; return; }
    if (k === 'preview') { if (fmt === 'bdd') { const G = await auBdd(B, plan, cfg, q('base').value.trim()); q('tr').innerHTML = `<b>${G.nScenarios} scénario(s) Gherkin</b> dans ${G.nFeatures} .feature · ${G.nSteps} étape(s) · ${G.nPoms} Page Object(s)${G.pending ? ` · <b>⚠ ${G.pending} @a-completer</b> (jamais rejoués : étapes pending)` : ''}.` + G.files.filter(f => /\.(feature|ts)$/.test(f[0]) && !/support|BasePage/.test(f[0])).map(f => `<details style="margin:3px 0"><summary><code>${esc(f[0])}</code></summary><pre style="max-height:240px;overflow:auto;font-size:11px;white-space:pre-wrap">${esc(f[1].slice(0, 4000))}</pre></details>`).join(''); } else if (['script', 'project', 'xfer'].includes(fmt)) showPreview(B); else if (fmt === 'md') { q('tr').innerHTML = `<pre style="max-height:260px;overflow:auto;font-size:11px;white-space:pre-wrap">${esc(auMd(B, plan).slice(0, 4000))}</pre>`; } else q('tr').textContent = `${info} → ${AU_FMT[fmt][0]}`; q('st').textContent = '✔ Aperçu : contrôle puis exporte.'; return; }
    if (k === 'copy') { if (B.specs.length !== 1) { q('st').textContent = `ℹ ${B.specs.length} fichiers à exporter : copie impossible, utilise ⬇ Exporter (zip).`; return; } try { await navigator.clipboard.writeText(B.specs[0].content); q('st').textContent = '✔ Script copié.'; } catch (_) { q('st').textContent = '⚠ Copie refusée par le navigateur : utilise ⬇ Exporter.'; } return; }
    if (k !== 'export') return;
    const scnFiles = B.specs.filter(f => !/qa-agent-cas\.spec\.(ts|js)$/.test(f.path)), base = q('base').value.trim();
    let done = '';
    if (fmt === 'bdd') { const G = await auBdd(B, plan, cfg, base); download(pwZip(G.files), 'qa-agent-bdd-cucumber-playwright.zip', 'application/zip'); done = `BDD : ${G.nScenarios} scénario(s) dans ${G.nFeatures} .feature, ${G.nSteps} étape(s), ${G.nPoms} Page Object(s)${G.pending ? ' · ⚠ ' + G.pending + ' @a-completer' : ''}`; }
    else if (fmt === 'script') {
      if (B.specs.length === 1) download(B.specs[0].content, B.specs[0].path.split('/').pop(), 'text/plain'); else download(pwZip(B.specs.map(f => [f.path, f.content])), 'qa-agent-specs.zip', 'application/zip');
      done = `${B.tests} test(s) · ${B.specs.length} fichier(s) ${cfg.lang === 'js' ? '.spec.js' : '.spec.ts'}`;
    } else if (fmt === 'project') {
      let files = autoProjectFiles(B.cs, B.pl, base);
      if (!B.cs.length) files = files.filter(([n]) => n !== 'tests/qa-agent.spec.ts' && n !== 'results/qa-agent-executions.json');
      if (!cfg.gh) files = files.filter(([n]) => !n.startsWith('.github/')); if (!cfg.gl) files = files.filter(([n]) => n !== '.gitlab-ci.yml');
      if (cfg.lang === 'js') files = files.map(([n, c]) => /\.(spec\.ts|config\.ts)$/.test(n) ? [auJsPath(n), auToJs(c)] : [n, c]);
      files = files.map(([n, c]) => [n, typeof c === 'string' && n === 'tests/qa-agent.spec.js' ? B.specs.find(f => /qa-agent-cas\.spec\.js$/.test(f.path)).content : c]);
      files.push(...scnFiles.map(f => [f.path, f.content]));
      download(pwZip(files), 'qa-agent-playwright-ci.zip', 'application/zip'); done = `projet complet · ${B.tests} test(s)`;
    } else if (fmt === 'xfer') {
      const dir = `${(repo && repo.testDir) || 'tests'}/qa-agent`; let files = autoTransferFiles(B.cs, B.pl, repo, base);
      files = files.map(([n, c]) => /\.spec\.ts$/.test(n) && cfg.lang === 'js' ? [auJsPath(n), auToJs(c)] : [n, c]);
      files.push(...scnFiles.map(f => [dir + '/' + f.path.split('/').pop(), f.content]));
      download(pwZip(files), 'transfert-qa-agent-vers-ci.zip', 'application/zip'); done = `transfert dans ${dir}/ + TRANSFERT.md${repo ? '' : ' (aucun dépôt importé : tout est exporté)'} ; ré-importe le dépôt après la fusion pour confirmer`;
      const at = new Date().toISOString(); [...B.cs, ...B.sc].forEach(x => { plan[x.key] = { ...(plan[x.key] || {}), transfer: { at } }; }); await autoSave(plan);
    } else if (fmt === 'md') { download(auMd(B, plan), 'plan-de-test-qa-agent.md', 'text/markdown'); done = 'plan de test Markdown'; }
    else if (fmt === 'lot') { if (cfg.lot === 'csv') download(autoCsv(autoBatch(B.cs, plan)), 'qa-agent-automation.csv', 'text/csv'); else download(JSON.stringify(autoBatch(B.cs, plan), null, 2), 'qa-agent-automation.json', 'application/json'); done = `lot ${cfg.lot.toUpperCase()} : ${B.cs.length} cas (les scénarios : 💾 Sauvegarde)`; }
    else if (fmt === 'results') { const runs = B.cs.filter(x => x.run); if (!runs.length) { q('st').textContent = '⚠ Aucun cas exécuté dans la sélection (les scénarios n’ont pas de résultat).'; return; } download(JSON.stringify(pwResults(runs), null, 2), 'qa-agent-executions.json', 'application/json'); done = `${runs.length} exécution(s)`; }
    if (cfg.mark && ['script', 'project', 'xfer', 'bdd'].includes(fmt)) { [...B.cs, ...B.sc].forEach(x => { if (['todo', ''].includes(stOf(x))) plan[x.key] = { ...(plan[x.key] || {}), status: 'wip' }; }); await autoSave(plan); }
    await draw(); q('st').textContent = `✔ Exporté : ${done}${B.fixme && fmt !== 'bdd' ? ` · ⚠ ${B.fixme} test.fixme` : ''}.`;
    } catch (err) { q('st').textContent = '❌ ' + err.message; }
  });
  q('scnfile').onchange = async () => {
    const fl = [...q('scnfile').files]; q('scnfile').value = '';
    try {
      const tot = { added: 0, replaced: 0 }, kinds = [];
      for (const f of fl) { const r = pwsParseImport(await f.text(), f.name); if (!r.scenarios.length) { kinds.push(f.name + ' : format non reconnu'); continue; } const x = await pwsIntegrate(r.scenarios, q('replace').checked ? 'replace' : 'add'); tot.added += x.added; tot.replaced += x.replaced; kinds.push(`${f.name} (${r.kind === 'spec-externe' ? 'Playwright externe : étapes à compléter' : r.kind})`); }
      await draw(); q('st').textContent = `✔ Import de scénarios : ${tot.added} ajouté(s), ${tot.replaced} remplacé(s) — ${kinds.join(' · ')}. Ils sont dans la liste ①, « à décider ».`;
    } catch (e) { q('st').textContent = '❌ ' + e.message; }
  };
  q('repofile').onchange = async () => {
    const fl = [...q('repofile').files]; q('repofile').value = ''; if (!fl.length) return; q('st').textContent = '⏳ Lecture du dépôt…';
    try {
      let files = [];
      for (const f of fl) { if (/\.zip$/i.test(f.name)) files.push(...await autoUnzip(new Uint8Array(await f.arrayBuffer()))); else files.push({ path: f.webkitRelativePath || f.name, text: await f.text() }); }
      const r = await autoImportRepo(files, fl.length === 1 ? fl[0].name : fl.length + ' fichiers'); await draw();
      const inRepo = items.filter(x => autoRepoMatch(x.c, r)).length;
      q('st').textContent = `✔ ${r.tests.length} test(s) lu(s) dans ${r.files.length} fichier(s) ; ${inRepo} cas QA007 retrouvé(s) dans le dépôt (les transferts « exportés » sont confirmés).`;
    } catch (e) { q('st').textContent = '❌ ' + e.message; }
  };
  q('file').onchange = async () => {
    const f = q('file').files[0]; q('file').value = ''; if (!f) return;
    try {
      const text = await f.text();
      if (mode === 'impci') {
        const res = autoParseResults(text), ci = await autoCiLoad(), at = new Date().toISOString(); let hit = 0;
        res.forEach(o => { ci[autoNorm(o.title)] = { status: o.status, at, title: o.title, file: o.file }; });
        await chrome.storage.local.set({ [AUTO_CI]: ci }); ciMap = ci;
        items.forEach(x => { const id = String(x.c.id || '').toLowerCase(), ti = autoNorm(x.c.title);
          const r = res.filter(o => { const t = o.title.toLowerCase(); return (id && t.includes(id)) || (ti.length > 8 && autoNorm(o.title) === ti); }); if (!r.length) return;
          const status = r.some(o => o.status === 'failed') ? 'failed' : r.every(o => o.status === 'skipped') ? 'skipped' : 'passed';
          plan[x.key] = { ...(plan[x.key] || {}), ci: { status, at, file: f.name } }; if (status === 'passed' && (plan[x.key].status || 'todo') !== 'drop') plan[x.key].status = 'done'; hit++; });
        await autoSave(plan); await draw();
        q('st').textContent = `✔ ${res.length} résultat(s) lu(s) : ${hit} cas rapproché(s) ; réussis → « automatisé ». Les résultats sont aussi rattachés aux tests du dépôt.`;
      } else {
        const cases = autoParseImport(text, f.name);
        const suite = { generatedAt: new Date().toISOString(), request: 'Import ' + f.name, reply: '', stories: [], uncovered: [], testCases: cases.map(c => ({ ...c, status: 'validated', criteria: [], automatable: true })) };
        const sc = await saveScenario({ name: 'Import ' + f.name.replace(/\.[^.]+$/, '') + ' — ' + new Date().toLocaleDateString((self.qaLoc ? self.qaLoc() : 'fr-FR')), description: 'Lot importé dans le module Automatisation', suite });
        cases.forEach(c => { if (c.automation) plan[c.id] = { status: c.automation.status || 'todo', tags: c.automation.tags || [], note: c.automation.note || '' }; });
        await autoSave(plan); await draw();
        q('st').textContent = `✔ ${cases.length} cas importé(s) dans le scénario « ${sc.name} » (cas validés, prêts à rejouer puis à transférer).`;
      }
    } catch (e) { q('st').textContent = '❌ ' + e.message; }
  };
  await draw();
  return card;
}
const _autoBtn = typeof document !== 'undefined' && document.getElementById('autoBtn');
if (_autoBtn) _autoBtn.onclick = () => openAutomateCard();
