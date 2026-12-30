// 🎭 Module Playwright : exploitation des tests dans Playwright.
//  - Sources : cas validés du jeu en cours, cas validés des scénarios sauvegardés, cas de QA-ALM.
//  - Chaque exécution faite dans l'extension est gardée (stockage « pwRuns », sans capture) : un cas exécuté est exporté
//    avec les actions et les locators réellement joués ; un cas jamais exécuté est exporté en squelette commenté (TODO).
//  - Exports : spec .spec.ts, projet Playwright complet (.zip : config, spec, .env.example, CI GitHub / GitLab, README),
//    résultats d'exécution au format proche du reporter JSON de Playwright.
// Aucun identifiant n'est écrit dans les fichiers : comptes par variables d'environnement (TEST_EMAIL, TEST_PASSWORD…).

const PW_RUNS_KEY = 'pwRuns', PW_RUNS_MAX = 80;
const pwKeyOf = (caseId, title) => String(caseId || title || '').trim();
/** Garde la dernière exécution de chaque cas (sans capture ni image Figma). */
async function pwRecordRun(r) {
  if (!r || !r.plan || !Array.isArray(r.steps)) return;
  const key = pwKeyOf(r.plan.caseId || r.caseId, r.plan.title); if (!key) return;
  const compact = { ...r, key, caseId: r.plan.caseId || r.caseId || '', plan: { title: r.plan.title, caseId: r.plan.caseId || '', jiraKey: r.plan.jiraKey || '', jiraSummary: r.plan.jiraSummary || '' },
    steps: r.steps.map(({ screenshot, shotBefore, figmaCheck, ...s }) => ({ ...s, actions: (s.actions || []).map(({ shot, screenshot: _s, ...a }) => a) })), savedAt: new Date().toISOString() };
  try {
    const { [PW_RUNS_KEY]: all = {} } = await chrome.storage.local.get(PW_RUNS_KEY);
    all[key] = compact;
    const keys = Object.keys(all).sort((a, b) => String(all[b].savedAt).localeCompare(String(all[a].savedAt)));
    keys.slice(PW_RUNS_MAX).forEach(k => delete all[k]);
    await chrome.storage.local.set({ [PW_RUNS_KEY]: all });
  } catch (_) { /* stockage plein : l'export retombe sur le squelette */ }
}
async function pwRunsAll() { try { return (await chrome.storage.local.get(PW_RUNS_KEY))[PW_RUNS_KEY] || {}; } catch (_) { return {}; } }
(function pwHook() {
  const orig = window.runPlan; if (typeof orig !== 'function' || orig.__pw) return;
  const w = async function (...a) { const r = await orig.apply(this, a); try { await pwRecordRun(r); } catch (_) { /* mémorisation best effort */ } return r; };
  w.__pw = true; window.runPlan = w;
})();

const pwQ = (s) => JSON.stringify(String(s ?? ''));
/** Squelette commenté d'un cas jamais exécuté dans l'extension. */
function pwSkeleton(c) {
  // test.fixme : un squelette n'est jamais compté comme réussi dans le rapport (il apparaît « à corriger »)
  const L = [`test.fixme(${pwQ((c.id ? c.id + ' — ' : '') + (c.title || 'Cas'))}, async ({ page }) => {`, '  // ⚠ Squelette : ce cas n’a pas encore été exécuté dans QA007. Exécute-le une fois pour obtenir les vraies actions et locators.'];
  if (c.preconditions) L.push(`  // Préconditions : ${String(c.preconditions).replace(/[\r\n\u2028\u2029]+/g, ' ')}`);
  if (c.data) L.push(`  // Données : ${String(c.data).replace(/[\r\n\u2028\u2029]+/g, ' ')}`);
  L.push(`  await page.goto(${c.startUrl ? pwQ(c.startUrl) : "process.env.BASE_URL ?? '/'"});`);
  (c.steps || []).forEach((s, i) => {
    L.push('', `  await test.step(${pwQ(`${i + 1}. ${s.action}`)}, async () => {`, '    // TODO : localiser l’élément (getByRole / getByLabel / getByTestId) et agir');
    if (s.expected) L.push(`    // Attendu : ${String(s.expected).replace(/[\r\n\u2028\u2029]+/g, ' ')}  → await expect(…)`);
    L.push('  });');
  });
  L.push('});', '');
  return L.join('\n');
}
/** Cas disponibles : jeu en cours, scénarios, QA-ALM (validés ; QA-ALM : tous ses cas). */
async function pwSources() {
  const runs = await pwRunsAll(); const out = [];
  const push = (c, src) => { const key = pwKeyOf(c.id, c.title); if (!key || out.some(x => x.key === key && x.src === src)) return; out.push({ key, src, c, run: runs[key] || null }); };
  try { (typeof lastSuite !== 'undefined' && lastSuite ? lastSuite.testCases || [] : []).filter(t => t.status === 'validated').forEach(t => push(t, 'Jeu en cours')); } catch (_) { /* pas de jeu */ }
  try { (typeof getScenarios === 'function' ? await getScenarios() : []).forEach(sc => (sc.suite && sc.suite.testCases || []).filter(t => t.status === 'validated').forEach(t => push(t, 'Scénario « ' + sc.name + ' »'))); } catch (_) { /* pas de scénario */ }
  try { const { almProject } = await chrome.storage.local.get('almProject'); (almProject && almProject.cases || []).forEach(c => push({ id: c.id, title: c.title, startUrl: c.url, steps: c.steps, preconditions: c.pre, data: c.data }, 'QA-ALM')); } catch (_) { /* pas de QA-ALM */ }
  // exécutions sans cas d'origine retrouvé (plan libre, cas supprimé)
  Object.values(runs).forEach(r => { if (!out.some(x => x.key === r.key)) out.push({ key: r.key, src: 'Exécution enregistrée', c: { id: r.caseId, title: r.plan.title, startUrl: r.startUrl, steps: r.steps }, run: r }); });
  return out;
}
/** Spec Playwright des cas choisis : exécution réelle si elle existe, sinon squelette. */
function pwSpec(items) {
  const a11y = items.some(x => x.run && x.run.steps.some(s => (s.actions || []).some(a => a.type === 'a11y_audit')));
  return ["import { test, expect } from '@playwright/test';", ...(a11y ? ["import AxeBuilder from '@axe-core/playwright';"] : []), '',
    `// Généré par QA007 le ${new Date().toLocaleString((self.qaLoc ? self.qaLoc() : 'fr-FR'))} — ${items.filter(x => x.run).length} cas à partir des exécutions enregistrées, ${items.filter(x => !x.run).length} squelette(s).`,
    '// Comptes : TEST_EMAIL / TEST_PASSWORD (et TEST_EMAIL_<ID>) dans l’environnement (.env ou secrets de la CI). Adresse de base : BASE_URL.',
    ...(typeof SPEC_HEADER !== 'undefined' ? SPEC_HEADER : ['const VARS: Record<string, string> = {};']), '',
    ...items.map(x => x.run && typeof toPlaywright === 'function' ? `// Source : ${x.src} · exécution du ${new Date(x.run.finishedAt || x.run.savedAt).toLocaleString((self.qaLoc ? self.qaLoc() : 'fr-FR'))} (${x.run.verdict})\n` + toPlaywright(x.run, true) : `// Source : ${x.src}\n` + pwSkeleton(x.c))].join('\n');
}
/** Résultats des exécutions choisies (format proche du reporter JSON de Playwright). */
function pwResults(items) {
  const runs = items.filter(x => x.run).map(x => ({ ...x.run, caseId: x.run.caseId || x.c.id || x.key }));
  return typeof toPlaywrightResults === 'function' ? toPlaywrightResults({ title: 'QA007', runs, startedAt: runs[0] && runs[0].startedAt, finishedAt: new Date().toISOString() }) : { runs };
}

// ---- Zip minimal (méthode « stockée », sans compression) ----
const PW_CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function pwCrc32(b) { let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = PW_CRC[(c ^ b[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
function pwZip(files) {
  const enc = new TextEncoder(), parts = [], central = []; let off = 0;
  const d = new Date(), time = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), date = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  for (const [name, content] of files) {
    const nb = enc.encode(name), data = typeof content === 'string' ? enc.encode(content) : content, crc = pwCrc32(data);
    const h = new DataView(new ArrayBuffer(30)); [[0, 0x04034b50, 4], [4, 20, 2], [6, 0x0800, 2], [8, 0, 2], [10, time, 2], [12, date, 2], [14, crc, 4], [18, data.length, 4], [22, data.length, 4], [26, nb.length, 2], [28, 0, 2]].forEach(([o, v, n]) => n === 4 ? h.setUint32(o, v, true) : h.setUint16(o, v, true));
    parts.push(new Uint8Array(h.buffer), nb, data);
    const c = new DataView(new ArrayBuffer(46)); [[0, 0x02014b50, 4], [4, 20, 2], [6, 20, 2], [8, 0x0800, 2], [10, 0, 2], [12, time, 2], [14, date, 2], [16, crc, 4], [20, data.length, 4], [24, data.length, 4], [28, nb.length, 2], [30, 0, 2], [32, 0, 2], [34, 0, 2], [36, 0, 2], [38, 0, 4], [42, off, 4]].forEach(([o, v, n]) => n === 4 ? c.setUint32(o, v, true) : c.setUint16(o, v, true));
    central.push(new Uint8Array(c.buffer), nb);
    off += 30 + nb.length + data.length;
  }
  const csize = central.reduce((n, x) => n + x.length, 0);
  const e = new DataView(new ArrayBuffer(22)); [[0, 0x06054b50, 4], [4, 0, 2], [6, 0, 2], [8, files.length, 2], [10, files.length, 2], [12, csize, 4], [16, off, 4], [20, 0, 2]].forEach(([o, v, n]) => n === 4 ? e.setUint32(o, v, true) : e.setUint16(o, v, true));
  return new Blob([...parts, ...central, new Uint8Array(e.buffer)], { type: 'application/zip' });
}
/** Projet Playwright prêt à lancer. */
function pwProjectFiles(items, baseUrl) {
  const spec = pwSpec(items), a11y = /@axe-core\/playwright/.test(spec);
  return [
    ['package.json', JSON.stringify({ name: 'qa-agent-playwright', private: true, scripts: { test: 'playwright test', 'test:headed': 'playwright test --headed', report: 'playwright show-report' }, devDependencies: { '@playwright/test': '^1.48.0', ...(a11y ? { '@axe-core/playwright': '^4.10.0' } : {}), dotenv: '^16.4.5' } }, null, 2) + '\n'],
    ['playwright.config.ts', `import { defineConfig, devices } from '@playwright/test';\nimport 'dotenv/config';\n\n// Généré par QA007. BASE_URL, TEST_EMAIL, TEST_PASSWORD : fichier .env (local) ou secrets de la CI.\nexport default defineConfig({\n  testDir: './tests',\n  timeout: 60_000,\n  retries: process.env.CI ? 1 : 0,\n  reporter: [['html', { open: 'never' }], ['json', { outputFile: 'results/playwright.json' }], ['junit', { outputFile: 'results/junit.xml' }]],\n  use: { baseURL: process.env.BASE_URL || ${pwQ(baseUrl || '')}, trace: 'on-first-retry', screenshot: 'only-on-failure', video: 'retain-on-failure', locale: 'fr-FR' },\n  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],\n});\n`],
    ['tests/qa-agent.spec.ts', spec],
    ['.env.example', `BASE_URL=${baseUrl || 'https://www.site.fr'}\nTEST_EMAIL=\nTEST_PASSWORD=\n`],
    ['.gitignore', 'node_modules/\n.env\nresults/\nplaywright-report/\ntest-results/\n'],
    ['.github/workflows/playwright.yml', "name: Playwright\non: [push, workflow_dispatch]\njobs:\n  test:\n    runs-on: ubuntu-latest\n    steps:\n      - uses: actions/checkout@v4\n      - uses: actions/setup-node@v4\n        with: { node-version: 20 }\n      - run: npm ci || npm install\n      - run: npx playwright install --with-deps chromium\n      - run: npx playwright test\n        env:\n          BASE_URL: ${{ vars.BASE_URL }}\n          TEST_EMAIL: ${{ secrets.TEST_EMAIL }}\n          TEST_PASSWORD: ${{ secrets.TEST_PASSWORD }}\n      - uses: actions/upload-artifact@v4\n        if: always()\n        with: { name: playwright-report, path: playwright-report }\n"],
    ['.gitlab-ci.yml', "playwright:\n  image: mcr.microsoft.com/playwright:v1.48.0-jammy\n  script:\n    - npm ci || npm install\n    - npx playwright test\n  artifacts:\n    when: always\n    paths: [playwright-report, results]\n    reports:\n      junit: results/junit.xml\n"],
    ['results/qa-agent-executions.json', JSON.stringify(pwResults(items), null, 2)],
    ['README.md', `# Tests Playwright générés par QA007\n\nGénéré le ${new Date().toLocaleString((self.qaLoc ? self.qaLoc() : 'fr-FR'))} : ${items.length} cas (${items.filter(x => x.run).length} à partir d’exécutions réelles, ${items.filter(x => !x.run).length} squelette(s) à compléter).\n\n## Lancer\n\n1. \`npm install\` puis \`npx playwright install chromium\`\n2. Copier \`.env.example\` en \`.env\` et renseigner BASE_URL, TEST_EMAIL, TEST_PASSWORD (jamais commités)\n3. \`npm test\` (ou \`npm run test:headed\` pour voir le navigateur), puis \`npm run report\`\n\n## Contenu\n\n- \`tests/qa-agent.spec.ts\` : un test par cas ; chaque étape est un \`test.step\`. Les cas marqués « Squelette » n’ont pas encore été exécutés dans QA007 : locators en TODO.\n- \`results/qa-agent-executions.json\` : résultats des exécutions faites dans QA007 (format proche du reporter JSON).\n- CI : \`.github/workflows/playwright.yml\` (GitHub Actions) et \`.gitlab-ci.yml\` (GitLab CI).\n\nLe paiement et la validation définitive de commande ne sont jamais joués par QA007 : ces étapes n’apparaissent pas dans les specs.\n`]
  ];
}

/** Page du module 🎭 Playwright. */
async function openPwCard() {
  if (typeof openAutomateCard === 'function') return openAutomateCard(); // module fusionné « Automatisation Playwright » (automate.js) ; ce qui suit = ancienne carte de secours
  const card = add('plan card-in', `<h3>🎭 Playwright — exporter les tests validés et exécutés</h3>
    <div class="meta">Coche les cas à exporter. <b>▶ exécuté</b> = export avec les actions et les locators réellement joués dans l’extension (dernière exécution) ; <b>✎ squelette</b> = jamais exécuté, étapes en commentaires à compléter. Comptes par variables d’environnement, jamais dans les fichiers.</div>
    <div class="acts"><button class="lnk" data-pw="all">Tout cocher</button><button class="lnk" data-pw="none">Tout décocher</button><button class="lnk" data-pw="okonly">Seulement les exécutions réussies</button><button class="lnk" data-pw="refresh">↻ Actualiser</button></div>
    <div data-pw="list" class="meta">Chargement…</div>
    <label>Adresse de base (BASE_URL)<input data-pw="base" placeholder="https://www.site.fr"></label>
    <div class="acts"><button class="primary" data-pw="zip">📦 Projet Playwright (.zip)</button><button data-pw="spec">⬇ Spec (.spec.ts)</button><button data-pw="json">⬇ Résultats d’exécution (JSON)</button><button data-pw="copy">📋 Copier la spec</button></div>
    <div class="meta" data-pw="st"></div>`, true);
  const q = (k) => card.querySelector(`[data-pw=${k}]`);
  let items = [];
  const draw = async () => {
    items = await pwSources();
    if (!q('base').value) { const u = (items.find(x => (x.run && x.run.startUrl) || x.c.startUrl) || {}); try { q('base').value = new URL((u.run && u.run.startUrl) || u.c.startUrl).origin; } catch (_) { /* pas d'adresse */ } }
    q('list').innerHTML = items.length ? `<table class="ihm" style="font-size:12px;width:100%"><thead><tr><th></th><th>Cas</th><th>Source</th><th>Export</th></tr></thead><tbody>${items.map((x, i) => `<tr><td><input type="checkbox" data-pwi="${i}" ${x.run ? 'checked' : ''} style="width:auto"></td><td><b>${esc(x.c.id || '')}</b> ${esc(String(x.c.title || '').slice(0, 80))}</td><td class="meta">${esc(x.src)}</td><td>${x.run ? `<b style="color:${x.run.verdict === 'PASS' ? '#15803d' : '#b91c1c'}">▶ exécuté · ${esc(x.run.verdict)}</b><div class="meta">${new Date(x.run.finishedAt || x.run.savedAt).toLocaleString((self.qaLoc ? self.qaLoc() : 'fr-FR'))}</div>` : '<span class="meta">✎ squelette</span>'}</td></tr>`).join('')}</tbody></table>`
      : 'Aucun cas : valide des cas (jeu en cours, scénario ou QA-ALM) ou exécute un plan, puis ↻ Actualiser.';
  };
  const picked = () => items.filter((x, i) => { const c = card.querySelector(`[data-pwi="${i}"]`); return c && c.checked; });
  const need = () => { const l = picked(); if (!l.length) q('st').textContent = '⚠ Coche au moins un cas.'; return l; };
  card.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-pw]'); if (!b || b.tagName !== 'BUTTON') return;
    const k = b.dataset.pw, boxes = [...card.querySelectorAll('[data-pwi]')];
    if (k === 'all' || k === 'none') { boxes.forEach(c => { c.checked = k === 'all'; }); return; }
    if (k === 'okonly') { boxes.forEach(c => { const x = items[+c.dataset.pwi]; c.checked = !!(x.run && x.run.verdict === 'PASS'); }); return; }
    if (k === 'refresh') { await draw(); return; }
    const l = need(); if (!l.length) return;
    const nRun = l.filter(x => x.run).length, info = `${l.length} cas (${nRun} exécuté(s), ${l.length - nRun} squelette(s))`;
    if (k === 'spec') { download(pwSpec(l), 'qa-agent.spec.ts', 'text/plain'); q('st').textContent = '✔ Spec exportée : ' + info + '.'; }
    if (k === 'copy') { try { await navigator.clipboard.writeText(pwSpec(l)); q('st').textContent = '✔ Spec copiée : ' + info + '.'; } catch (_) { q('st').textContent = '⚠ Copie refusée par le navigateur : utilise ⬇ Spec.'; } }
    if (k === 'json') { if (!nRun) { q('st').textContent = '⚠ Aucun cas exécuté dans la sélection.'; return; } download(JSON.stringify(pwResults(l), null, 2), 'qa-agent-executions.json', 'application/json'); q('st').textContent = `✔ Résultats de ${nRun} exécution(s) exportés.`; }
    if (k === 'zip') { download(pwZip(pwProjectFiles(l, q('base').value.trim())), 'qa-agent-playwright.zip', 'application/zip'); q('st').textContent = '✔ Projet Playwright exporté : ' + info + ' · npm install puis npm test.'; }
  });
  await draw();
  if (typeof pwsMount === 'function') await pwsMount(card).catch(() => {});
  return card;
}
const _pwBtn = document.getElementById('pwBtn');
if (_pwBtn) _pwBtn.onclick = () => openPwCard();
