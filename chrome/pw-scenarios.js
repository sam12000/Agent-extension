// 🎭 Scénarios et tests ENREGISTRÉS ⇄ Playwright (CI/CD) : export fidèle, import / sauvegarde, parcours E2E.
// Cœur SANS DOM (testable seul) + bloc d'interface ajouté à la page du module 🎭 Playwright.
//
// Mapping (rejeu enregistré par l'extension → Playwright) :
//  • élément  : data-testid › libellé de champ (getByLabel) › placeholder › rôle accessible + nom nettoyé (emoji, retours à la ligne) › texte › [name] ;
//  • url      : relative à baseURL (BASE_URL) quand c'est le même site, jamais codée en dur ;
//  • textes   : toContainText(..., { ignoreCase: true }) comme dans l'extension ; url : RegExp insensible à la casse ;
//  • comptes  : {{email}} / {{password}} → TEST_EMAIL / TEST_PASSWORD (jamais de secret dans la spec) ; {{var.x}} → VARS ; {{data.x}} → DATA_X ;
//  • scénario sans exécution réussie enregistrée : test.fixme (jamais compté comme vert) ;
//  • prérequis : joués en premier, UNE fois, dans la même page (test.describe.serial) ;
//  • chaque fichier embarque le scénario (ligne « @qa-agent:scenario ») : importer le .spec.ts le restitue à l'identique.

const PWS_MARK = '@qa-agent:scenario';
const pwsQ = (s) => JSON.stringify(String(s ?? ''));
const pwsSlug = (s) => String(s || 'scenario').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 50) || 'scenario';

function pwsB64enc(str) {
  if (typeof Buffer !== 'undefined') return Buffer.from(str, 'utf8').toString('base64');
  const b = new TextEncoder().encode(str); let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000)); return btoa(s);
}
function pwsB64dec(b64) {
  if (typeof Buffer !== 'undefined') return Buffer.from(b64, 'base64').toString('utf8');
  const s = atob(b64), b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i); return new TextDecoder().decode(b);
}

/** Nom accessible approchant celui du navigateur : sans emoji / symboles de début, espaces et retours à la ligne réduits. */
function pwsName(s) {
  return String(s ?? '').replace(/[\u{1F000}-\u{1FFFF}\u{2190}-\u{27BF}\u{2B00}-\u{2BFF}\u{FE0F}]/gu, ' ').replace(/\s+/g, ' ').replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}.!?)%€]+$/gu, '').trim().slice(0, 70);
}
/** Locator Playwright d'un élément décrit à l'exécution ({tag,role,type,text,label,placeholder,testid,name}). */
function pwsLocator(d) {
  d = d || {};
  const pos = (d.nth != null && d.same > 1) ? `.nth(${d.nth})` : '';
  const tag = String(d.tag || '').toLowerCase(), isField = /^(input|textarea|select)$/.test(tag) && !/^(submit|button|reset|image|checkbox|radio)$/.test(d.type || '');
  if (d.testid) return `page.getByTestId(${pwsQ(d.testid)})`;
  const label = pwsName(d.label), text = pwsName(d.text), ph = d.placeholder || '';
  if (isField) {
    if (label) return `page.getByLabel(${pwsQ(label)})`;
    if (ph) return `page.getByPlaceholder(${pwsQ(ph)})`;
    if (d.id && /^[\w-]{1,40}$/.test(d.id)) return `page.locator(${pwsQ('#' + d.id)})`;
    if (d.name) return `page.locator(${pwsQ(`${tag}[name="${d.name}"]`)})`;
    return `page.locator(${pwsQ(tag)}) /* TODO : localiser ce champ (label, placeholder, data-testid) */`;
  }
  const role = d.role || (tag === 'a' ? 'link' : tag === 'button' || /^(submit|button|reset|image)$/.test(d.type || '') ? 'button' : d.type === 'checkbox' ? 'checkbox' : d.type === 'radio' ? 'radio' : tag === 'select' ? 'combobox' : /^h[1-6]$/.test(tag) ? 'heading' : '');
  const name = label || text;
  if (role && name) return `page.getByRole(${pwsQ(role)}, { name: ${pwsQ(name)} })${pos}`;
  if (name) return `page.getByText(${pwsQ(name)})${pos}`;
  if (d.name) return `page.locator(${pwsQ(`${tag || '*'}[name="${d.name}"]`)})`;
  return `page.locator(${pwsQ(tag || 'body')}) /* TODO : élément sans libellé, ajouter un data-testid */`;
}
/** Texte avec variables : « {{x}} » passe par sub() à l'exécution. */
const pwsStr = (s) => (/\{\{/.test(String(s ?? '')) ? `sub(${pwsQ(s)})` : pwsQ(s));
/** URL relative à baseURL si même site. */
function pwsUrl(u, origin) {
  const s = String(u ?? ''); if (/\{\{/.test(s)) return pwsStr(s);
  try { const x = new URL(s); if (origin && x.origin === origin) return pwsQ((x.pathname + x.search + x.hash) || '/'); } catch (_) { /* déjà relative */ }
  return pwsQ(s);
}
const pwsEsc = (s) => String(s).replace(/[.*+?^${}()|[\]\\\/]/g, '\\$&');

/** Lignes Playwright d'une action enregistrée. */
function pwsAction(a, ctx) {
  const L = [];
  const loc = () => pwsLocator(a.desc);
  switch (a.type) {
    case 'navigate': L.push(`await page.goto(${pwsUrl(a.urlTemplate || a.url, ctx.origin)});`); break;
    case 'click': L.push(`await ${loc()}.click();`); break;
    case 'type': L.push(`await ${loc()}.fill(${pwsStr(a.template ?? a.value ?? '')});`); if (a.enter) L.push(`await ${loc()}.press('Enter');`); break;
    case 'select': L.push(`await ${loc()}.selectOption({ label: ${pwsStr(a.valueTemplate ?? a.value ?? '')} });`); break;
    case 'press_key': L.push(`await page.keyboard.press(${pwsQ(a.key || 'Enter')});`); break;
    case 'back': L.push('await page.goBack();'); break;
    case 'scroll': L.push(`await page.mouse.wheel(0, ${a.direction === 'up' ? -600 : 600});`); break;
    case 'wait': L.push(`// attente de ${a.ms || 1000} ms de l'exécution : Playwright attend déjà automatiquement les éléments`); break;
    case 'store': L.push(`VARS[${pwsQ(a.name)}] = ''; // TODO : lire « ${String(a.value || '').replace(/[\r\n*]/g, ' ').slice(0, 40)} » sur la page (valeur de l'exécution enregistrée)`); break;
    case 'assert': {
      const v = a.valueTemplate ?? a.value ?? '';
      if (a.kind === 'url') L.push(`await expect(page).toHaveURL(new RegExp(${pwsQ(pwsEsc(v))}, 'i'));`);
      else if (a.kind === 'visible') L.push(`await expect(${loc()}).toBeVisible();`);
      else L.push(`await expect(page.locator('body')).toContainText(${pwsStr(v)}, { ignoreCase: true });`);
      break;
    }
    case 'a11y_audit': L.push('const a11y = await new AxeBuilder({ page }).withTags([\'wcag2a\', \'wcag2aa\', \'wcag21a\', \'wcag21aa\']).analyze();', "expect(a11y.violations.filter(v => ['critical', 'serious'].includes(v.impact ?? '')).map(v => v.id)).toEqual([]);"); break;
    default: L.push(`// action « ${a.type} » non exportée`);
  }
  return L;
}

const PWS_HEADER = [
  'const VARS: Record<string, string> = {};',
  "const YOP = (() => { const l = 'qa-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5); return { email: l + '@yopmail.com', password: 'Qa' + Math.random().toString(36).slice(2, 10) + '!9' }; })();",
  'const sub = (s: string) => s.replace(/\\{\\{\\s*([\\w.:-]+)\\s*\\}\\}/g, (_m, k: string) => {',
  "  if (k === 'email') return process.env.TEST_EMAIL ?? '';",
  "  if (k === 'password') return process.env.TEST_PASSWORD ?? '';",
  "  let m = k.match(/^(email|password):(\\w+)$/); if (m) return process.env['TEST_' + m[1].toUpperCase() + '_' + m[2].toUpperCase()] ?? '';",
  "  if (k === 'yopmail.email') return YOP.email; if (k === 'yopmail.password') return YOP.password;",
  "  if (k.startsWith('var.')) return VARS[k.slice(4)] ?? '';",
  "  if (k.startsWith('data.')) return process.env['DATA_' + k.slice(5).toUpperCase()] ?? '';",
  "  return '{{' + k + '}}';",
  '});'
];

/**
 * Spec Playwright d'un PARCOURS : liste ordonnée de cas { title, scenario, role('pre'|'step'), startUrl, preconditions, data, steps, replay }.
 * Les cas partagent la même page, en série : un prérequis (connexion, panier…) est joué une fois et son état sert aux suivants.
 */
function pwsBuildSpec(name, cases, scenariosToEmbed) {
  const origin = (() => { const u = (cases.find(c => c.startUrl) || {}).startUrl; try { return u ? new URL(u).origin : ''; } catch (_) { return ''; } })();
  const a11y = cases.some(c => (c.replay || []).some(st => (st || []).some(a => a && a.type === 'a11y_audit')));
  const L = ["import { test, expect, type Page } from '@playwright/test';", ...(a11y ? ["import AxeBuilder from '@axe-core/playwright';"] : []), '',
    `// Généré par QA007 le ${new Date().toLocaleString((self.qaLoc ? self.qaLoc() : 'fr-FR'))} — parcours « ${String(name).replace(/[\r\n]/g, ' ')} » (${cases.length} cas).`,
    '// Variables : BASE_URL (adresse du site), TEST_EMAIL / TEST_PASSWORD (comptes) — .env en local, secrets de la CI. Aucun secret dans ce fichier.',
    ...(scenariosToEmbed || []).map(sc => `// ${PWS_MARK} ${pwsB64enc(JSON.stringify(sc))}`), '', ...PWS_HEADER, '',
    "test.describe.configure({ mode: 'serial' });", `test.describe(${pwsQ(name)}, () => {`, '  let page: Page;',
    '  test.beforeAll(async ({ browser, baseURL }) => { page = await browser.newPage({ baseURL }); }); // même page pour tout le parcours (état partagé)',
    '  test.afterAll(async () => { await page?.close(); });', ''];
  cases.forEach((c, ci) => {
    const ran = Array.isArray(c.replay) && c.replay.some(st => st && st.length);
    const title = (c.role === 'pre' ? '[prérequis] ' : '') + (c.scenario && cases.some(x => x.scenario !== c.scenario) ? c.scenario + ' › ' : '') + (c.title || 'Cas ' + (ci + 1));
    L.push(`  ${ran ? 'test' : 'test.fixme'}(${pwsQ(title)}, async () => {`);
    if (!ran) L.push('    // ⚠ Aucune exécution réussie enregistrée pour ce cas : squelette (test.fixme). Exécute-le dans QA007 pour obtenir les vraies actions.');
    if (c.preconditions) L.push(`    // Préconditions : ${String(c.preconditions).replace(/\s+/g, ' ')}`);
    if (c.data) L.push(`    // Données : ${String(c.data).replace(/\s+/g, ' ')}`);
    const firstAct = ((c.replay || [])[0] || [])[0];
    if (c.startUrl && ci === 0 && !(ran && firstAct && firstAct.type === 'navigate')) L.push(`    await page.goto(${pwsUrl(c.startUrl, origin)});`); // les cas suivants continuent depuis l'état du précédent
    (c.steps || []).forEach((s, i) => {
      L.push('', `    await test.step(${pwsQ(`${i + 1}. ${String(s.action || '').replace(/\s+/g, ' ')}`)}, async () => {`);
      const acts = ran ? ((c.replay || [])[i] || []) : [];
      if (ran && !acts.length) L.push('      // aucune action enregistrée pour cette étape (étape de contrôle ou passée)');
      if (!ran) L.push('      // TODO : localiser l’élément (getByRole / getByLabel / getByTestId) et agir');
      acts.forEach(a => pwsAction(a, { origin }).forEach(l => L.push('      ' + l)));
      if (s.expected) L.push(`      // Attendu : ${String(s.expected).replace(/\s+/g, ' ')}`);
      L.push('    });');
    });
    L.push('  });', '');
  });
  L.push('});', '');
  return L.join('\n');
}

/** Représentation sauvegardable d'un scénario (sans exécution ni historique). */
/** Actions enregistrées VALIDES d'un cas (tableau par étape) : le rejeu est lié au contenu des étapes (hash) — une étape modifiée ou supprimée l'invalide, jamais de reliquat. */
function pwsValidReplay(t) {
  const r = t && t.replay; if (!r) return null;
  const arr = Array.isArray(r) ? r : r.steps; if (!Array.isArray(arr)) return null;
  if (!Array.isArray(r) && typeof stepsHash === 'function' && r.hash !== stepsHash(t)) return null;
  if (arr.length !== (t.steps || []).length) return null;
  return arr;
}
/** Représentation sauvegardable d'un scénario (sans exécution ni historique). Les actions enregistrées voyagent AVEC leur étape (rp) : supprimer une étape supprime ses actions. */
function pwsPackScenario(sc, all) {
  const pre = sc.prerequisiteId ? (all || []).find(x => x.id === sc.prerequisiteId) : null;
  return { qaAgentScenario: 1, id: sc.id, name: sc.name, description: sc.description || '', version: sc.version || 1, isPrereq: !!sc.isPrereq, prerequisiteName: pre ? pre.name : '',
    agentId: sc.agentId || null, suite: { testCases: ((sc.suite && sc.suite.testCases) || []).map(t => { const rp = pwsValidReplay(t);
      return { id: t.id, title: t.title, priority: t.priority, type: t.type, preconditions: t.preconditions, data: t.data, startUrl: t.startUrl, criteria: t.criteria, status: t.status, automatable: t.automatable, dependsOn: t.dependsOn,
        steps: (t.steps || []).map((s, i) => ({ action: s.action, expected: s.expected, data: s.data, site: s.site, rp: s.rp || (rp ? rp[i] : undefined) })) }; }) } };
}
function pwsCasesOf(packed, role) {
  const all = ((packed.suite && packed.suite.testCases) || []).filter(t => t.status !== 'rejected' && t.automatable !== false && (t.steps || []).length);
  const val = all.filter(t => t.status === 'validated'); const use = val.length ? val : all;
  return use.map(t => ({ title: t.title, scenario: packed.name, role: role || 'step', startUrl: t.startUrl, preconditions: t.preconditions, data: t.data, steps: t.steps, replay: (t.steps || []).map(s => s.rp || []) }));
}
/**
 * Fichiers de spec : `mode` 'each' = un fichier par scénario (son prérequis rejoué en tête, car chaque fichier est indépendant) ;
 * 'journey' = un seul parcours, chaque prérequis UNE fois puis les étapes dans l'ordre.
 * `picks` : [{ id, role }] ; `scenarios` : scénarios enregistrés (objets complets).
 */
function pwsSpecFiles(picks, scenarios, mode, journeyName) {
  const byId = new Map(scenarios.map(s => [s.id, s])), packed = new Map(scenarios.map(s => [s.id, pwsPackScenario(s, scenarios)]));
  const chain = (sc, seen = new Set()) => { const out = []; if (!sc || seen.has(sc.id) || seen.size > 5) return out; seen.add(sc.id); if (sc.prerequisiteId) out.push(...chain(byId.get(sc.prerequisiteId), seen)); out.push(sc); return out; };
  if (mode === 'journey') {
    const seen = new Set(), ordered = [];
    const push = (sc, role) => { if (!sc || seen.has(sc.id)) return; seen.add(sc.id); ordered.push({ sc, role }); };
    picks.filter(p => p.role === 'pre').forEach(p => chain(byId.get(p.id)).forEach(sc => push(sc, 'pre')));
    picks.filter(p => p.role !== 'pre').forEach(p => { const sc = byId.get(p.id); chain(sc).slice(0, -1).forEach(x => push(x, 'pre')); });
    picks.filter(p => p.role !== 'pre').forEach(p => push(byId.get(p.id), 'step'));
    const cases = ordered.flatMap(o => pwsCasesOf(packed.get(o.sc.id), o.role));
    return [{ path: `tests/${pwsSlug(journeyName || 'parcours-e2e')}.spec.ts`, content: pwsBuildSpec(journeyName || 'Parcours E2E', cases, ordered.map(o => packed.get(o.sc.id))) }];
  }
  return picks.map(p => byId.get(p.id)).filter(Boolean).map(sc => {
    const ch = chain(sc); const cases = ch.flatMap(x => pwsCasesOf(packed.get(x.id), x.id === sc.id ? 'step' : 'pre'));
    return { path: `tests/${pwsSlug(sc.name)}.spec.ts`, content: pwsBuildSpec(sc.name, cases, ch.map(x => packed.get(x.id))) };
  });
}

/** Projet complet (CI GitHub + GitLab, rapports JSON/JUnit/HTML, versions figées). */
function pwsProjectFiles(specs, baseUrl) {
  const a11y = specs.some(f => /@axe-core\/playwright/.test(f.content)), V = '1.48.0';
  return [
    ['package.json', JSON.stringify({ name: 'qa-agent-playwright', private: true, scripts: { test: 'playwright test', 'test:ci': 'playwright test --reporter=list,json,junit,html', report: 'playwright show-report' }, devDependencies: { '@playwright/test': V, dotenv: '^16.4.5', ...(a11y ? { '@axe-core/playwright': '^4.10.0' } : {}) } }, null, 2)],
    ['playwright.config.ts', `import { defineConfig, devices } from '@playwright/test';\nimport 'dotenv/config';\n\nexport default defineConfig({\n  testDir: './tests',\n  timeout: 60_000,\n  retries: process.env.CI ? 1 : 0,\n  workers: 1, // parcours en série : l'état (connexion, panier) est partagé\n  reporter: [['list'], ['html', { open: 'never' }], ['json', { outputFile: 'results/report.json' }], ['junit', { outputFile: 'results/junit.xml' }]],\n  use: { baseURL: process.env.BASE_URL, trace: 'retain-on-failure', screenshot: 'only-on-failure', video: 'retain-on-failure' },\n  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }]\n});\n`],
    ...specs.map(f => [f.path, f.content]),
    ['.env.example', `BASE_URL=${baseUrl || 'https://www.site.fr'}\nTEST_EMAIL=\nTEST_PASSWORD=\n`],
    ['.gitignore', 'node_modules/\n.env\nresults/\nplaywright-report/\ntest-results/\n'],
    ['.github/workflows/playwright.yml', `name: Playwright\non: [push, pull_request, workflow_dispatch]\njobs:\n  test:\n    runs-on: ubuntu-latest\n    steps:\n      - uses: actions/checkout@v4\n      - uses: actions/setup-node@v4\n        with: { node-version: 20 }\n      - run: npm install\n      - run: npx playwright install --with-deps chromium\n      - run: npm run test:ci\n        env:\n          BASE_URL: \${{ secrets.BASE_URL }}\n          TEST_EMAIL: \${{ secrets.TEST_EMAIL }}\n          TEST_PASSWORD: \${{ secrets.TEST_PASSWORD }}\n      - uses: actions/upload-artifact@v4\n        if: always()\n        with: { name: playwright-report, path: "playwright-report\\nresults" }\n`],
    ['.gitlab-ci.yml', `playwright:\n  image: mcr.microsoft.com/playwright:v${V}-jammy\n  script:\n    - npm install\n    - npm run test:ci\n  artifacts:\n    when: always\n    paths: [playwright-report, results]\n    reports:\n      junit: results/junit.xml\n`],
    ['README.md', `# Parcours Playwright générés par QA007\n\n${specs.length} fichier(s) dans \`tests/\`. Chaque fichier embarque son scénario : QA007 peut le ré-importer (module 🎭 › Importer).\n\n## Lancer\n\n1. \`npm install\` puis \`npx playwright install chromium\`\n2. Copier \`.env.example\` en \`.env\` (BASE_URL, TEST_EMAIL, TEST_PASSWORD)\n3. \`npm test\`\n\nEn CI : définir les secrets BASE_URL, TEST_EMAIL, TEST_PASSWORD. Playwright est figé en ${V} (image GitLab identique).\n\nLes cas jamais exécutés avec succès dans QA007 sont des \`test.fixme\` (jamais comptés verts).\n`]
  ];
}

/** Scénarios contenus dans un fichier importé : JSON de sauvegarde, .spec.ts généré (ligne @qa-agent:scenario) ou spec Playwright quelconque (squelette). */
function pwsParseImport(text, fileName) {
  const out = [], t = String(text || '');
  const lines = t.split(/\r?\n/).filter(l => l.includes(PWS_MARK));
  if (lines.length) {
    lines.forEach(l => { try { const j = JSON.parse(pwsB64dec(l.slice(l.indexOf(PWS_MARK) + PWS_MARK.length).trim())); if (j && j.suite) out.push(j); } catch (_) { /* ligne illisible */ } });
    if (out.length) return { kind: 'spec-qa-agent', scenarios: out };
  }
  const trimmed = t.trim();
  if (/^[\[{]/.test(trimmed)) {
    try {
      const j = JSON.parse(trimmed);
      const list = Array.isArray(j) ? j : j.scenarios ? j.scenarios : [j];
      const ok = list.filter(x => x && x.suite && Array.isArray(x.suite.testCases));
      if (ok.length) return { kind: 'json', scenarios: ok };
    } catch (_) { /* pas du JSON */ }
  }
  // Spec Playwright quelconque : un cas par test(), une étape par test.step() (à défaut, par instruction « await page… »)
  const cases = []; const re = /\b(?:test|it)(?:\.(?:fixme|skip|only))?\s*\(\s*(['"`])((?:\\.|(?!\1).)*)\1\s*,\s*async\s*(?:\(\s*\{?[^)]*\}?\s*\))?\s*=>\s*\{/g; let m;
  const idx = []; while ((m = re.exec(t))) idx.push({ title: m[2], from: re.lastIndex });
  idx.forEach((x, k) => {
    const body = t.slice(x.from, k + 1 < idx.length ? idx[k + 1].from : t.length);
    const steps = [...body.matchAll(/test\.step\(\s*(['"`])((?:\\.|(?!\1).)*)\1/g)].map(s => ({ action: s[2].replace(/^\d+\.\s*/, ''), expected: '' }));
    const exp = [...body.matchAll(/\/\/\s*Attendu\s*:\s*(.+)/g)].map(s => s[1].trim());
    if (steps.length) steps.forEach((s, i) => { s.expected = exp[i] || ''; });
    else [...body.matchAll(/^\s*(await\s+(?:page|expect)[^\n;]*;?)/gm)].forEach(s => steps.push({ action: 'Playwright : ' + s[1].replace(/\s+/g, ' ').slice(0, 140), expected: /expect\(/.test(s[1]) ? 'Vérification Playwright : ' + s[1].slice(0, 100) : '' }));
    const g = body.match(/page\.goto\(\s*(['"`])([^'"`]+)\1/);
    if (steps.length) cases.push({ id: 'IMP-' + (k + 1), title: x.title, priority: 'P2', status: 'draft', automatable: true, startUrl: g ? g[2] : '', steps });
  });
  if (cases.length) return { kind: 'spec-externe', scenarios: [{ qaAgentScenario: 1, name: String(fileName || 'Import Playwright').replace(/\.spec\.[tj]s$|\.[tj]s$/i, ''), description: 'Importé depuis un fichier Playwright : étapes à compléter / valider', suite: { testCases: cases } }] };
  return { kind: 'inconnu', scenarios: [] };
}
const pwsBackup = (packed) => JSON.stringify({ qaAgentBackup: 1, exportedAt: new Date().toISOString(), scenarios: packed }, null, 2);

/** Intègre des scénarios importés. mode : 'add' (nouveaux) | 'replace' (même nom → nouvelle version). Retourne { added, replaced }. */
async function pwsIntegrate(imported, mode) {
  const existing = await getScenarios(); const idOfName = new Map(existing.map(s => [s.name.toLowerCase(), s.id])); let added = 0, replaced = 0; const made = new Map();
  for (const p of imported) {
    const suite = { stories: [], testCases: (p.suite.testCases || []).map(t => ({ status: 'validated', automatable: true, ...t })), agent: p.agentId ? { id: p.agentId } : undefined };
    const same = idOfName.get(String(p.name).toLowerCase());
    let sc;
    if (mode === 'replace' && same) { sc = await saveScenario({ id: same, suite, description: p.description }); replaced++; }
    else { let name = p.name; if (same) name = name + ' (import ' + new Date().toISOString().slice(0, 10) + ')'; sc = await saveScenario({ name, description: p.description, suite, agentId: p.agentId || undefined }); added++; }
    made.set(String(p.name).toLowerCase(), sc.id);
    if (p.isPrereq) await setScenarioPrereqFlag(sc.id, true);
  }
  for (const p of imported) if (p.prerequisiteName) { const pid = made.get(String(p.prerequisiteName).toLowerCase()) || idOfName.get(String(p.prerequisiteName).toLowerCase()); const me = made.get(String(p.name).toLowerCase()); if (pid && me && pid !== me) await setScenarioPrerequisite(me, pid); }
  return { added, replaced };
}

/** Bloc d'interface du module 🎭 : scénarios enregistrés → Playwright, sauvegarde, import. */
async function pwsMount(card) {
  const box = document.createElement('fieldset');
  box.style.cssText = 'border:1px solid var(--bd);border-radius:8px;padding:6px 10px;margin:8px 0';
  const esc2 = (s) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  box.innerHTML = `<legend><b>📼 Scénarios enregistrés → Playwright</b></legend>
    <div class="meta">Convertit tes scénarios enregistrés (avec leurs prérequis) en tests Playwright prêts pour la CI/CD : locators accessibles, adresses relatives à BASE_URL, comptes par variables. Sans exécution réussie enregistrée, un cas devient <code>test.fixme</code>.</div>
    <div data-ps="list" class="meta">Chargement…</div>
    <label>Adresse de base (BASE_URL)<input data-ps="base" placeholder="https://www.site.fr"></label>
    <div class="acts"><button class="primary" data-ps="zip1">📦 Projet CI (un fichier par scénario)</button><button data-ps="zipj">🔗 Projet CI (un seul parcours E2E)</button><button data-ps="specj">⬇ Parcours (.spec.ts)</button></div>
    <div class="acts"><button data-ps="backup">💾 Sauvegarde (JSON)</button><label class="meta" style="display:inline-flex;gap:6px;align-items:center">⬆ Importer <input type="file" data-ps="file" accept=".json,.ts,.js,.spec.ts" multiple style="width:auto"></label></div>
    <label class="meta" style="display:flex;gap:6px;align-items:center;font-weight:400"><input type="checkbox" data-ps="replace" style="width:auto"> À l’import, remplacer les scénarios du même nom (nouvelle version) — sinon ajout</label>
    <div class="meta" data-ps="st"></div>`;
  const anchor = card.querySelector('[data-pw=base]'); (anchor ? anchor.closest('label') : card).insertAdjacentElement('beforebegin', box);
  const q = (k) => box.querySelector(`[data-ps=${k}]`);
  let scns = [];
  const draw = async () => {
    scns = (await getScenarios()).filter(sc => sc.suite && (sc.suite.testCases || []).length);
    q('list').innerHTML = scns.length ? scns.map(sc => { const ran = (sc.suite.testCases || []).filter(t => { const r = pwsValidReplay(t); return (r && r.some(x => x && x.length)) || (t.steps || []).some(s => s.rp && s.rp.length); }).length, n = sc.suite.testCases.length;
      return `<div data-psrow="${esc2(sc.id)}" style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;padding:2px 0"><label style="display:flex;gap:6px;align-items:center;font-weight:400;flex:1;min-width:150px"><input type="checkbox" data-ps="on" style="width:auto" ${ran ? 'checked' : ''}> ${esc2(sc.name)} <span class="meta">${ran}/${n} cas rejouable(s)${sc.isPrereq ? ' · prérequis' : ''}${sc.prerequisiteId ? ' · a un prérequis' : ''}</span></label>
        <select data-ps="role" style="width:auto"><option value="step" ${sc.isPrereq ? '' : 'selected'}>Étape</option><option value="pre" ${sc.isPrereq ? 'selected' : ''}>Prérequis</option></select></div>`; }).join('')
      : 'Aucun scénario enregistré.';
  };
  const picks = () => [...box.querySelectorAll('[data-psrow]')].filter(r => r.querySelector('[data-ps=on]').checked).map(r => ({ id: r.dataset.psrow, role: r.querySelector('[data-ps=role]').value }));
  const say = (t) => { q('st').textContent = t; };
  box.addEventListener('click', async (e) => {
    const b = e.target.closest('button[data-ps]'); if (!b) return; const k = b.dataset.ps; const p = picks();
    try {
      if (k === 'backup') { const all = await getScenarios(); const sel = p.length ? all.filter(s => p.some(x => x.id === s.id)) : all; download(pwsBackup(sel.map(s => pwsPackScenario(s, all))), 'qa-agent-scenarios.json', 'application/json'); return say(`✔ Sauvegarde de ${sel.length} scénario(s).`); }
      if (!p.length) return say('⚠ Coche au moins un scénario.');
      scns = await getScenarios();
      const base = q('base').value.trim() || (card.querySelector('[data-pw=base]') || {}).value || '';
      if (k === 'specj') { const f = pwsSpecFiles(p, scns, 'journey', 'Parcours E2E'); download(f[0].content, f[0].path.split('/').pop(), 'text/plain'); return say('✔ Parcours exporté (prérequis joués une seule fois).'); }
      const specs = pwsSpecFiles(p, scns, k === 'zipj' ? 'journey' : 'each', 'Parcours E2E');
      const fixme = specs.reduce((n, f) => n + (f.content.match(/test\.fixme\(/g) || []).length, 0);
      download(pwZip(pwsProjectFiles(specs, base)), 'qa-agent-playwright-parcours.zip', 'application/zip');
      say(`✔ Projet exporté : ${specs.length} fichier(s)${fixme ? ` · ⚠ ${fixme} cas jamais exécutés avec succès (test.fixme)` : ''} · npm install puis npm test.`);
    } catch (err) { say('❌ ' + err.message); }
  });
  q('file').onchange = async (e) => {
    try {
      let total = { added: 0, replaced: 0 }, kinds = [];
      for (const f of e.target.files) { const r = pwsParseImport(await f.text(), f.name); if (!r.scenarios.length) { kinds.push(f.name + ' : format non reconnu'); continue; } const x = await pwsIntegrate(r.scenarios, q('replace').checked ? 'replace' : 'add'); total.added += x.added; total.replaced += x.replaced; kinds.push(`${f.name} (${r.kind === 'spec-externe' ? 'Playwright externe : étapes à compléter' : r.kind})`); }
      e.target.value = ''; await draw(); say(`✔ Import : ${total.added} ajouté(s), ${total.replaced} remplacé(s) — ${kinds.join(' · ')}`);
    } catch (err) { say('❌ ' + err.message); }
  };
  await draw();
}
