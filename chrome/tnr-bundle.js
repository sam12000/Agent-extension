// ======================= Paquet TNR automatisé (Cucumber + Playwright) =======================
// À partir d'une suite dont les cas ont été rejoués avec succès (verdict PASS), produit un zip prêt à exécuter :
//   features/<suite>.feature   — scénarios Gherkin en français (une ligne = une action ou une vérification)
//   steps/<suite>.steps.ts     — step definitions Cucumber qui pilotent Playwright via les Page Objects
//   pages/BasePage.ts          — socle des Page Objects (éléments enregistrés par libellé)
//   pages/<Page>Page.ts        — un Page Object Playwright par page rencontrée (sélecteurs issus du DOM)
//   cucumber.js, tsconfig.json, package.json, LISEZMOI.md
// Un cas « suite de » embarque ses prérequis dans le même scénario. Les cas sans rejeu réussi sont signalés, pas inventés.
// Aucun secret n'est écrit dans le paquet : les mots de passe restent {{password}} et sont lus dans l'environnement.

const TNR_VERSIONS = { cucumber: '^13.3.0', playwright: '^1.64.1', tsnode: '^10.9.2', typescript: '^5.9.3' };

const tnrAscii = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '');
const tnrSlug = (s) => tnrAscii(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'suite';
const tnrOneLine = (s) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
/** Chaîne Gherkin entre guillemets (échappement de \ et ") */
const tnrGq = (s) => '"' + String(s == null ? '' : s).replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/[\r\n]+/g, ' ').trim() + '"';

function tnrPath(u) {
  try { return new URL(u).pathname || '/'; } catch (_) { return null; }
}
function tnrHost(u) {
  try { return new URL(u).host; } catch (_) { return null; }
}

/** Nom de classe TypeScript pour une page : /checkout/paiement → CheckoutPaiementPage */
function tnrClassName(path) {
  const base = tnrAscii(path).split(/[^A-Za-z0-9]+/).filter(Boolean).map(w => w[0].toUpperCase() + w.slice(1).toLowerCase()).join('');
  return (base || 'Accueil') + 'Page';
}

const TNR_ASSERT_TYPES = ['assert'];
const TNR_SKIP_TYPES = ['wait', 'a11y_audit', 'step_result'];

/** Rôle ARIA d'un élément décrit à l'exécution (même logique que locatorFor() de l'agent). */
function tnrRole(d) {
  if (d.role) return d.role;
  const t = String(d.tag || '').toLowerCase(), ty = String(d.type || '').toLowerCase();
  if (t === 'a') return 'link';
  if (t === 'button' || (t === 'input' && ['button', 'submit', 'reset'].includes(ty))) return 'button';
  if (t === 'select') return 'combobox';
  if (t === 'input' && ty === 'checkbox') return 'checkbox';
  if (t === 'input' && ty === 'radio') return 'radio';
  if (t === 'textarea' || (t === 'input' && !['file', 'hidden', 'range', 'color', 'submit', 'button', 'reset'].includes(ty))) return 'textbox';
  return '';
}

/** Libellé lisible (clé du Page Object et nom utilisé dans le Gherkin) + expression Playwright du locator. */
function tnrElement(d) {
  const label = tnrOneLine(d.label || d.text || d.placeholder || d.name || d.testid || d.tag || 'élément').slice(0, 80);
  const role = tnrRole(d);
  const name = tnrOneLine(d.label || d.text || '');
  let expr;
  if (d.testid) expr = 'page.getByTestId(' + JSON.stringify(d.testid) + ')';
  else if (d.placeholder) expr = 'page.getByPlaceholder(' + JSON.stringify(d.placeholder) + ')';
  else if (role && name) expr = 'page.getByRole(' + JSON.stringify(role) + ', { name: ' + JSON.stringify(name) + ', exact: true })';
  else if (d.label) expr = 'page.getByLabel(' + JSON.stringify(d.label) + ', { exact: true })';
  else if (d.text) expr = 'page.getByText(' + JSON.stringify(d.text) + ', { exact: true })';
  else if (d.name) expr = 'page.locator(' + JSON.stringify('[name="' + d.name + '"]') + ')';
  else expr = 'page.locator(' + JSON.stringify(d.tag || 'body') + ')';
  return { label, expr };
}

/** Sélecteur de l'élément dans un cadre (iframe) si l'action a eu lieu dans un cadre. */
function tnrFrameAware(expr, frameUrl) {
  if (!frameUrl) return expr;
  let sel = 'iframe';
  try { sel = 'iframe[src*=' + JSON.stringify(new URL(frameUrl).pathname) + ']'; } catch (_) { /* URL inconnue */ }
  return expr.replace(/^page\./, 'page.frameLocator(' + JSON.stringify(sel) + ').');
}

/**
 * Construit le paquet à partir de la suite.
 * opts : { name (nom de base des fichiers), title (titre de la fonctionnalité), startUrl (hôte de référence) }
 * Retourne { files: { chemin: contenu }, included: [ids], skipped: [ids] }.
 */
function tnrBundle(suite, opts = {}) {
  const base = tnrSlug(opts.name || 'cas-de-test');
  const title = tnrOneLine(opts.title || opts.name || 'Tests de non-régression');
  const byId = Object.fromEntries((suite.testCases || []).map(t => [t.id, t]));
  const ready = (t) => !!t && t.automatable !== false && !!t.replay && Array.isArray(t.replay.steps) && t.replay.steps.some(s => s && s.length);
  const chainOf = (t) => { const out = []; let cur = t, guard = 0; while (cur && guard++ < 20) { out.unshift(cur); cur = cur.dependsOn ? byId[cur.dependsOn] : null; } return out; };

  const pages = new Map(); // chemin → { path, cls, elements: Map(libellé → expression) }
  const pageFor = (path) => {
    if (!pages.has(path)) pages.set(path, { path, cls: null, elements: new Map() });
    return pages.get(path);
  };
  const usedClasses = new Set();
  const addElement = (path, d) => {
    const pg = pageFor(path); const el = tnrElement(d);
    let label = el.label, n = 2;
    while (pg.elements.has(label) && pg.elements.get(label) !== el.expr) label = el.label + ' (' + n++ + ')';
    if (!pg.elements.has(label)) pg.elements.set(label, el.expr);
    return label;
  };

  const features = [];
  const included = [], skipped = [];

  (suite.testCases || []).forEach(t => {
    const chain = chainOf(t);
    if (!chain.every(ready)) { skipped.push(t.id); return; }
    included.push(t.id);
    const lines = [];
    let ctx = null, first = true;
    const kw = (kind) => { const k = first ? 'Soit' : kind; first = false; return k; };
    const host = tnrHost(t.startUrl || (chain[0] && chain[0].startUrl) || '');
    const ref = (u) => (tnrHost(u) === host || !host) ? tnrPath(u) : u;
    chain.forEach(c => {
      c.replay.steps.forEach((acts, i) => {
        if (!acts || !acts.length) return;
        const st = c.steps && c.steps[i] ? c.steps[i] : {};
        const libelle = tnrOneLine(st.action || '');
        lines.push('    # Étape ' + (i + 1) + (c !== t ? ' (prérequis ' + c.id + ')' : '') + (libelle ? ' : ' + libelle : ''));
        if (st.expected) lines.push('    # Attendu : ' + tnrOneLine(st.expected));
        acts.forEach(a => {
          if (TNR_SKIP_TYPES.includes(a.type)) return;
          if (a.type === 'navigate') {
            const target = a.urlTemplate || a.url || '';
            lines.push('    ' + kw('Quand') + ' je vais sur la page ' + tnrGq(ref(target)));
            ctx = tnrPath(target) || ctx;
            return;
          }
          const actPath = tnrPath(a.url || '') || ctx || '/';
          if (ctx === null) {
            lines.push('    ' + kw('Soit') + ' je vais sur la page ' + tnrGq(ref(a.url || t.startUrl || '/')));
            ctx = actPath;
          } else if (actPath !== ctx) {
            lines.push('    ' + kw('Quand') + ' je suis sur la page ' + tnrGq(actPath));
            ctx = actPath;
          }
          first = false;
          const d = a.desc;
          const register = (desc) => { const pgPath = ctx; const label = addElement(pgPath, desc); return label; };
          if (a.type === 'click') {
            if (!d) { lines.push('    # action non traduisible (clic sans élément décrit)'); return; }
            lines.push('    ' + kw('Quand') + ' je clique sur ' + tnrGq(register(d)));
          } else if (a.type === 'type') {
            if (!d) { lines.push('    # action non traduisible (saisie sans élément décrit)'); return; }
            lines.push('    ' + kw('Quand') + ' je saisis ' + tnrGq(a.template != null ? a.template : (a.text || '')) + ' dans ' + tnrGq(register(d)));
            if (a.enter) lines.push('    ' + kw('Quand') + ' j\'appuie sur la touche "Enter"');
          } else if (a.type === 'select') {
            if (!d) { lines.push('    # action non traduisible (sélection sans élément décrit)'); return; }
            lines.push('    ' + kw('Quand') + ' je sélectionne ' + tnrGq(a.value || '') + ' dans ' + tnrGq(register(d)));
          } else if (a.type === 'press_key') {
            lines.push('    ' + kw('Quand') + ' j\'appuie sur la touche ' + tnrGq(a.key || 'Enter'));
          } else if (a.type === 'scroll') {
            lines.push('    ' + kw('Quand') + ' je fais défiler la page vers le ' + (a.direction === 'up' ? 'haut' : 'bas'));
          } else if (TNR_ASSERT_TYPES.includes(a.type)) {
            if (a.kind === 'url') lines.push('    ' + kw('Alors') + ' l\'URL contient ' + tnrGq(a.value || ''));
            else if (a.kind === 'text') lines.push('    ' + kw('Alors') + ' je vois le texte ' + tnrGq(a.valueTemplate || a.value || ''));
            else if (a.kind === 'visible' && d) lines.push('    ' + kw('Alors') + ' l\'élément ' + tnrGq(register(d)) + ' est visible');
            else lines.push('    # vérification non traduite (' + (a.kind || 'type inconnu') + ')');
          } else if (a.type === 'store') {
            lines.push('    # variable « ' + (a.name || '?') + ' » mémorisée par l\'IA pendant l\'exécution d\'origine : à renseigner dans le scénario');
          } else {
            lines.push('    # action non traduite : ' + a.type);
          }
        });
      });
    });
    const tag = (x) => '@' + String(x).replace(/[^A-Za-z0-9_-]+/g, '-');
    const tags = [tag(t.id), tag(t.priority || 'P2'), '@auto'];
    features.push(['  ' + tags.join(' '), '  Scénario: ' + tnrOneLine(t.title || t.id), ...lines, ''].join('\n'));
  });

  // ---- Page Objects : un fichier par chemin de page ----
  const pageList = [...pages.values()];
  pageList.forEach(pg => {
    let cls = tnrClassName(pg.path), n = 2;
    while (usedClasses.has(cls)) cls = tnrClassName(pg.path).replace(/Page$/, '') + (n++) + 'Page';
    usedClasses.add(cls); pg.cls = cls;
  });
  const files = {};
  files['pages/BasePage.ts'] = TNR_BASE_PAGE;
  pageList.forEach(pg => {
    const entries = [...pg.elements.entries()].map(([label, expr]) => '      ' + JSON.stringify(label) + ': () => ' + expr + ',');
    files['pages/' + pg.cls + '.ts'] = [
      'import { Page } from "@playwright/test";',
      'import { BasePage } from "./BasePage";',
      '',
      '/** Page Object de « ' + pg.path.replace(/\*\//g, '') + ' » — généré par QA007 depuis un rejeu réussi. À relire si le site a changé. */',
      'export class ' + pg.cls + ' extends BasePage {',
      '  constructor(page: Page) {',
      '    super(page, ' + JSON.stringify(pg.path) + ');',
      '    this.register({',
      ...entries,
      '    });',
      '  }',
      '}',
      ''
    ].join('\n');
  });

  // ---- Step definitions ----
  const imports = pageList.map(pg => 'import { ' + pg.cls + ' } from "../pages/' + pg.cls + '";').join('\n');
  const registry = pageList.map(pg => '  ' + JSON.stringify(pg.path) + ': (p) => new ' + pg.cls + '(p),').join('\n');
  files['steps/' + base + '.steps.ts'] = TNR_STEPS.replace('__IMPORTS__', imports || '// (aucune page)').replace('__REGISTRY__', registry);

  // ---- Feature ----
  files['features/' + base + '.feature'] = [
    '# language: fr',
    '# Généré par QA007 le ' + new Date().toLocaleString((self.qaLoc ? self.qaLoc() : 'fr-FR')) + ' — cas rejoués avec succès uniquement (verdict PASS)',
    'Fonctionnalité: ' + title,
    '',
    ...features
  ].join('\n');

  files['cucumber.js'] = TNR_CUCUMBER;
  files['tsconfig.json'] = TNR_TSCONFIG;
  files['package.json'] = JSON.stringify({
    name: 'tnr-' + base, version: '1.0.0', private: true,
    scripts: { test: 'cucumber-js' },
    devDependencies: { '@cucumber/cucumber': TNR_VERSIONS.cucumber, '@playwright/test': TNR_VERSIONS.playwright, 'ts-node': TNR_VERSIONS.tsnode, typescript: TNR_VERSIONS.typescript }
  }, null, 2) + '\n';
  files['LISEZMOI.md'] = tnrReadme(base, title, included, skipped, suite);
  return { files, included, skipped };
}

function tnrReadme(base, title, included, skipped, suite) {
  const name = (id) => { const t = (suite.testCases || []).find(x => x.id === id); return id + (t && t.title ? ' — ' + tnrOneLine(t.title) : ''); };
  return [
    '# Paquet TNR automatisé — ' + title,
    '',
    'Généré par QA007. Cucumber (Gherkin en français) + Playwright (TypeScript).',
    '',
    '## Contenu',
    '',
    '- `features/' + base + '.feature` : scénarios Gherkin, un par cas rejoué avec succès.',
    '- `steps/' + base + '.steps.ts` : step definitions, qui pilotent Playwright via les Page Objects.',
    '- `pages/` : Page Objects Playwright (un par page), et `BasePage.ts`.',
    '- `cucumber.js`, `tsconfig.json`, `package.json` : configuration.',
    '',
    '## Installation',
    '',
    '```bash',
    'npm install',
    'npx playwright install chromium   # ou utiliser un Chrome installé avec CHROME_PATH',
    '```',
    '',
    '## Variables d’environnement',
    '',
    '- `BASE_URL` : adresse du site à tester (ex. https://example.com). Les chemins du Gherkin sont relatifs à cette adresse.',
    '- `TEST_EMAIL` et `TEST_PASSWORD` : compte de test (ou `TEST_EMAIL_<ID>` / `TEST_PASSWORD_<ID>` pour un autre compte). Les mots de passe ne sont jamais écrits dans le paquet.',
    '- `HEADLESS=false` : affiche le navigateur pendant l’exécution.',
    '- `CHROME_PATH` : chemin d’un Chrome ou Chromium installé (facultatif).',
    '',
    '## Lancer',
    '',
    '```bash',
    'npm test',
    '```',
    '',
    'Le rapport HTML est écrit dans `reports/cucumber-report.html`.',
    '',
    '## Limites à connaître',
    '',
    '- Seuls les cas rejoués avec succès sont inclus : leurs sélecteurs ont été observés sur le site.',
    '- Les cas inclus : ' + (included.length ? included.map(name).join(' ; ') : 'aucun') + '.',
    skipped.length ? '- Cas non inclus (pas de rejeu réussi, ou manuel) : ' + skipped.map(name).join(' ; ') + '. Exécute-les une fois dans QA007 pour les ajouter.' : '- Tous les cas de la suite sont inclus.',
    '- Les variables mémorisées par l’IA pendant l’exécution d’origine ne sont pas reprises : une étape qui les utilise peut échouer.',
    '- Les identités yopmail générées pendant l’exécution d’origine ne sont pas reprises : prévois un compte fixe (TEST_EMAIL).',
    '- Les audits d’accessibilité (axe) ne sont pas inclus dans ce paquet.',
    '- Les sélecteurs viennent du DOM au moment de la recette : un changement de structure du site demande de mettre à jour le Page Object correspondant.',
    ''
  ].join('\n');
}

const TNR_BASE_PAGE = String.raw`import { Locator, Page } from "@playwright/test";

/** Socle des Page Objects : les éléments sont enregistrés par leur libellé, utilisé par les étapes Gherkin. */
export class BasePage {
  private readonly elements = new Map<string, () => Locator>();

  constructor(protected readonly page: Page, public readonly path: string) {}

  protected register(map: Record<string, () => Locator>): void {
    for (const label of Object.keys(map)) this.elements.set(label, map[label]);
  }

  /** Localise un élément par son libellé ; erreur explicite si le libellé n'existe pas sur cette page. */
  el(label: string): Locator {
    const locate = this.elements.get(label);
    if (!locate) throw new Error("Élément « " + label + " » inconnu sur " + this.path + " (" + this.constructor.name + ")");
    return locate();
  }
}
`;

const TNR_STEPS = String.raw`import { After, Before, Given, IWorldOptions, setDefaultTimeout, setWorldConstructor, Then, When, World } from "@cucumber/cucumber";
import { Browser, BrowserContext, chromium, expect, Page } from "@playwright/test";
import { BasePage } from "../pages/BasePage";
__IMPORTS__

/** Route → Page Object. Une page absente de ce registre utilise le socle BasePage. */
const PAGES: Record<string, (page: Page) => BasePage> = {
__REGISTRY__
};

const escapeRe = (s: string): string => s.replace(/[-\/\\^$*+?.()|[\]{}]/g, "\\$&");

class QaWorld extends World {
  browser!: Browser;
  context!: BrowserContext;
  page!: Page;
  current?: BasePage;
  vars: Record<string, string> = {};

  constructor(options: IWorldOptions) {
    super(options);
  }

  /** Remplace {{email}}, {{password}} (comptes de l'environnement) et {{var.x}} (variables mémorisées). */
  resolve(text: string): string {
    return text
      .replace(/\{\{(email|password)(?::([\w-]+))?\}\}/g, (_m: string, kind: string, suffix?: string) =>
        process.env["TEST_" + kind.toUpperCase() + (suffix ? "_" + suffix.toUpperCase().replace(/-/g, "_") : "")] ?? "")
      .replace(/\{\{var\.([\w-]+)\}\}/g, (_m: string, name: string) => this.vars[name] ?? "");
  }

  use(path: string): void {
    const make = PAGES[path];
    this.current = make ? make(this.page) : new BasePage(this.page, path);
  }

  pageObject(): BasePage {
    if (!this.current) throw new Error("Aucune page ouverte : ajoute d'abord une étape « je vais sur la page ».");
    return this.current;
  }
}

setWorldConstructor(QaWorld);
setDefaultTimeout(30_000);

Before(async function (this: QaWorld) {
  this.browser = await chromium.launch({
    headless: process.env.HEADLESS !== "false",
    executablePath: process.env.CHROME_PATH || undefined
  });
  this.context = await this.browser.newContext({ baseURL: process.env.BASE_URL });
  this.page = await this.context.newPage();
});

After(async function (this: QaWorld) {
  await this.context?.close();
  await this.browser?.close();
});

Given("je vais sur la page {string}", async function (this: QaWorld, target: string) {
  await this.page.goto(this.resolve(target));
  this.use(new URL(this.page.url()).pathname);
});

Given("je suis sur la page {string}", async function (this: QaWorld, path: string) {
  this.use(path);
  await expect(this.page).toHaveURL(new RegExp(escapeRe(path)));
});

When("je clique sur {string}", async function (this: QaWorld, label: string) {
  await this.pageObject().el(label).click();
});

When("je saisis {string} dans {string}", async function (this: QaWorld, text: string, label: string) {
  await this.pageObject().el(label).fill(this.resolve(text));
});

When("je sélectionne {string} dans {string}", async function (this: QaWorld, value: string, label: string) {
  await this.pageObject().el(label).selectOption(this.resolve(value));
});

When("j'appuie sur la touche {string}", async function (this: QaWorld, key: string) {
  await this.page.keyboard.press(key);
});

When("je fais défiler la page vers le bas", async function (this: QaWorld) {
  await this.page.mouse.wheel(0, 600);
});

When("je fais défiler la page vers le haut", async function (this: QaWorld) {
  await this.page.mouse.wheel(0, -600);
});

Then("je vois le texte {string}", async function (this: QaWorld, text: string) {
  await expect(this.page.locator("body")).toContainText(this.resolve(text));
});

Then("l'URL contient {string}", async function (this: QaWorld, text: string) {
  await expect(this.page).toHaveURL(new RegExp(escapeRe(this.resolve(text))));
});

Then("l'élément {string} est visible", async function (this: QaWorld, label: string) {
  await expect(this.pageObject().el(label)).toBeVisible();
});
`;

const TNR_CUCUMBER = `module.exports = {
  default: {
    paths: ["features/**/*.feature"],
    require: ["steps/**/*.ts"],
    requireModule: ["ts-node/register"],
    format: ["progress", "html:reports/cucumber-report.html"]
  }
};
`;

const TNR_TSCONFIG = `{
  "compilerOptions": {
    "target": "ES2020",
    "module": "commonjs",
    "moduleResolution": "node",
    "esModuleInterop": true,
    "strict": true,
    "skipLibCheck": true
  },
  "include": ["steps/**/*.ts", "pages/**/*.ts"]
}
`;

/** Zip sans compression (méthode STORE), sans bibliothèque : { chemin: texte } → Blob application/zip. */
function tnrZip(files) {
  const enc = new TextEncoder();
  const crcTable = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1); t[n] = c >>> 0; }
    return t;
  })();
  const crc32 = (u8) => { let c = 0xFFFFFFFF; for (let i = 0; i < u8.length; i++) c = crcTable[(c ^ u8[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
  const now = new Date();
  const dosTime = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
  const dosDate = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  const parts = [], central = [];
  let offset = 0, count = 0;
  for (const [name, text] of Object.entries(files)) {
    const nameB = enc.encode(name), data = text instanceof Uint8Array ? text : enc.encode(text), crc = crc32(data);
    const lh = new DataView(new ArrayBuffer(30));
    lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true); lh.setUint16(8, 0, true);
    lh.setUint16(10, dosTime, true); lh.setUint16(12, dosDate, true); lh.setUint32(14, crc, true);
    lh.setUint32(18, data.length, true); lh.setUint32(22, data.length, true); lh.setUint16(26, nameB.length, true); lh.setUint16(28, 0, true);
    parts.push(new Uint8Array(lh.buffer), nameB, data);
    const ch = new DataView(new ArrayBuffer(46));
    ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true); ch.setUint16(10, 0, true);
    ch.setUint16(12, dosTime, true); ch.setUint16(14, dosDate, true); ch.setUint32(16, crc, true);
    ch.setUint32(20, data.length, true); ch.setUint32(24, data.length, true); ch.setUint16(28, nameB.length, true);
    ch.setUint32(42, offset, true);
    central.push(new Uint8Array(ch.buffer), nameB);
    offset += 30 + nameB.length + data.length; count++;
  }
  const cdSize = central.reduce((n, c) => n + c.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, count, true); end.setUint16(10, count, true);
  end.setUint32(12, cdSize, true); end.setUint32(16, offset, true);
  return new Blob([...parts, ...central, new Uint8Array(end.buffer)], { type: 'application/zip' });
}
