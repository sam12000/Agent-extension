// Scénario smoke — sélecteurs relevés sur int-www.dev.intermarche.com (29/10/2026).
// Chaque étape : { id, label, run(ctx) } ; run lève une erreur => FAIL.
// Une étape qui déclenche une navigation renvoie { navigates: true } : le runner
// reprend automatiquement à l'étape suivante au chargement de la page.

const SEL = {
  accountAuth: '[data-test-auto="account-button-authenticated"], [data-testid="logged-in-user-menu-button"]',
  accountBtn: '[aria-label="menu utilisateur"], [data-test-auto^="account-button"]',
  loginEmail: 'input[type="email"], input[name="email"], input[name="username"], input#email',
  loginPassword: 'input[type="password"]',
  loginSubmit: 'button[type="submit"], input[type="submit"]',
  search: '#search-input__input, input[placeholder*="Lait"]',
  productCard: '[data-testid="product-layout"]',
  productLink: '[data-testid="product-layout"] a[href^="/produit/"]',
  pdpTitle: 'h1',
  pdpPrice: '.product--price',
  pdpAdd: '[data-testid="add-to-cart-default-with-label"], [data-testid="add-to-cart-default"]',
  cartBtn: '#btn-headerMiniCartButton, [aria-label="Panier"]',
  miniCart: '#mini-cart-id'
};

function cartCount(h) {
  const t = h.$(SEL.cartBtn)?.innerText || '';
  const m = t.match(/(\d+)\s*\n?\s*PRODUIT/i) || t.match(/^(\d+)/);
  return m ? parseInt(m[1], 10) : 0;
}

// ---------- Identification de la page de connexion (fonction intégrée « connexion ») ----------
const ACCOUNT_RE = /mon compte|mon espace|connexion|se connecter|login|sign in|identifiez-vous|mon profil|espace client/i;
const ACCOUNT_ATTR_RE = /compte|utilisateur|profil|account|user|connexion|login|espace|menu/i;
const ACCOUNT_HREF_RE = /\/(mon-?compte|compte|connexion|login|signin|sign-in|auth|espace-client|mon-espace)(\/|$|\?|#)/i;

const LOGIN_BTN_RE = /se connecter|me connecter|connectez|connexion|identifi|login|log in|sign in|connecter|valider|continuer|accéder|acceder|accès|acces/i;
/** Éléments pouvant porter le bouton de connexion (boutons, liens stylés, entrées de type bouton). */
const LOGIN_BTN_SEL = 'button, input[type="submit"], input[type="button"], a[href], [role="button"]';
/** Champ identifiant : type e-mail, ou texte dont le nom / libellé évoque un identifiant (site sans type e-mail). */
const LOGIN_ID_RE = /mail|identifiant|identifiant|login|user|utilisateur|pseudo|identif/i;
const SIGNUP_BTN_RE = /s.inscrire|cr[ée]er un compte|inscription/i;
/** Réglages de connexion lus à chaque tour : libellés des boutons (Options → Connexion), délais, consignes. Aucun garde-fou : la page de connexion est repérée, jamais refusée. */
async function readLoginGuardCfg() {
  const d = { findTimeout: 6, maxOpen: 3, footer: true, notes: '', authLabels: [], submitLabels: [], socialLabel: '' };
  try {
    const { execCfg = {} } = await chrome.storage.local.get('execCfg');
    const n = (v, min, max, def) => { const x = Number(v); return Number.isFinite(x) && v !== '' && v != null ? Math.min(max, Math.max(min, x)) : def; };
    const { authBtnCfg = {} } = await chrome.storage.local.get('authBtnCfg');
    const lab = (t, k, d) => (((authBtnCfg[t] && typeof authBtnCfg[t][k] === 'string') ? authBtnCfg[t][k].trim() : '') || d);
    const mode0 = ['email', 'google', 'apple'].includes(execCfg.loginMode) ? execCfg.loginMode : 'email';
    const authLabels = mode0 === 'email' ? [lab('client', 'login', 'Se connecter'), lab('pro', 'login', 'Se connecter')] : [];
    // Bouton du formulaire : libellé de validation configuré, sinon celui de l'accès (ex. « Se connecter »)
    const submitLabels = mode0 === 'email' ? ['client', 'pro'].flatMap(t => [lab(t, 'loginSubmit', ''), lab(t, 'login', 'Se connecter')]) : [];
    const socialLabel = mode0 === 'email' ? '' : lab(mode0, 'login', 'Continuer avec ' + (mode0 === 'google' ? 'Google' : 'Apple'));
    const uniq = (l) => [...new Set(l.filter(Boolean))];
    return { authLabels: uniq(authLabels), submitLabels: uniq(submitLabels), socialLabel, loginMode: mode0, loginWaitSec: n(execCfg.loginWaitSec, 30, 600, 180), findTimeout: n(execCfg.loginFindTimeout, 2, 30, d.findTimeout), maxOpen: n(execCfg.loginMaxOpen, 1, 6, d.maxOpen), footer: execCfg.loginFooter !== false, notes: [String(execCfg.loginNotes || ''), ...(Array.isArray(execCfg.loginGuardExtra) ? execCfg.loginGuardExtra : []).filter(r => r && r.on !== false && r.value).map(r => (r.name ? r.name + ' : ' : '') + String(r.value).slice(0, 300))].filter(Boolean).join(' ; ') };
  } catch (_) { return d; }
}

const LOGIN_FIELD_SEL = 'input:not([type=password]):not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=submit]):not([type=button]):not([type=search]), input:not([type])';
const LOGIN_CTX_RE = /connexion|se connecter|identifi|connectez|bon retour|d[ée]j[àa] (client|un compte)|mon compte|log ?in|sign ?in/i;
/** Bloc le plus proche d'un champ : formulaire, boîte de dialogue, sinon premier ancêtre qui contient un bouton (connexion sans <form>). */
function loginScopeOf(h, field) {
  const f = field.closest('form') || field.closest('[role="dialog"], [aria-modal="true"], dialog');
  if (f) return f;
  let n = field.parentElement;
  while (n && n !== document.body && ![...n.querySelectorAll(LOGIN_BTN_SEL)].some(b => h.isVisible(b))) n = n.parentElement;
  return n || document.body;
}
/** Bouton de validation du bloc : libellé configuré (Options → Connexion) d'abord, puis libellé de connexion usuel, puis bouton submit. Jamais « Créer un compte ». */
function loginSubmitIn(h, scope) {
  const cfg = h.guardCfg || {}, cfgL = (cfg.submitLabels || []).map(l => l.toLowerCase());
  const btns = [...scope.querySelectorAll(LOGIN_BTN_SEL)].filter(b => h.isVisible(b) && !b.closest('#smoke-host') && !b.disabled);
  const txt = (b) => (b.textContent || b.value || b.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim();
  return btns.find(b => cfgL.includes(txt(b).toLowerCase()))
    || btns.find(b => cfgL.some(l => l && txt(b).toLowerCase().includes(l)) && !SIGNUP_BTN_RE.test(txt(b)))
    || btns.find(b => LOGIN_BTN_RE.test(txt(b)) && !SIGNUP_BTN_RE.test(txt(b)))
    || scope.querySelector('button[type="submit"]:not([disabled]), input[type="submit"]:not([disabled])') || null;
}
const loginIdHint = (i) => [i.type, i.name, i.id, i.placeholder, i.getAttribute('aria-label'), i.getAttribute('autocomplete'), (i.labels && i.labels[0] && i.labels[0].textContent) || ''].join(' ');

/** Page de connexion = un champ e-mail / identifiant ET un champ mot de passe, avec son bouton. Rien n'est refusé : si plusieurs blocs existent,
 *  celui qui porte le bouton de connexion configuré passe en premier. Sans mot de passe affiché : 1ʳᵉ étape d'une connexion en deux étapes (e-mail seul).
 *  Mot de passe seul (e-mail déjà saisi à l'étape précédente) accepté. Renvoie { email, pw, scope, submit, twoStep } ou null. */
function loginFormOn(h, opt = {}) {
  const vis = (i) => h.isVisible(i) && !i.closest('#smoke-host');
  const cfgL = ((h.guardCfg || {}).submitLabels || []).map(l => l.toLowerCase());
  const bonus = (scope, submit) => {
    let sc = 0;
    if (submit) { sc += 5; const t = (submit.textContent || submit.value || '').replace(/\s+/g, ' ').trim().toLowerCase(); if (cfgL.includes(t)) sc += 10; }
    if (LOGIN_CTX_RE.test((scope.innerText || '').slice(0, 800))) sc += 3;
    if (scope.closest('footer')) sc -= 6;
    return sc;
  };
  const cands = [];
  for (const pw of [...document.querySelectorAll('input[type="password"]')].filter(vis)) {
    const scope = loginScopeOf(h, pw);
    const texts = [...scope.querySelectorAll(LOGIN_FIELD_SEL)].filter(i => i !== pw && vis(i));
    let ids = texts.filter(i => i.type === 'email' || LOGIN_ID_RE.test(loginIdHint(i)));
    if (!ids.length && scope !== document.body && texts.length === 1) ids = texts; // seul champ texte du bloc : c'est l'identifiant
    // identifiant le plus proche AVANT le mot de passe dans le document
    const before = ids.filter(e => e.compareDocumentPosition(pw) & Node.DOCUMENT_POSITION_FOLLOWING);
    const email = before.length ? before[before.length - 1] : (ids[0] || null);
    const submit = loginSubmitIn(h, scope);
    const nPw = [...scope.querySelectorAll('input[type="password"]')].filter(vis).length;
    cands.push({ email, pw, scope, submit, twoStep: false, score: bonus(scope, submit) + (email ? 4 : 0) - (nPw > 1 ? 8 : 0) });
  }
  if (cands.length) return cands.sort((a, b) => b.score - a.score)[0];
  // Connexion en deux étapes : e-mail seul, dans un bloc de connexion (jamais le champ de la newsletter ni du pied de page)
  if (opt.twoStep !== false) {
    for (const email of [...document.querySelectorAll('input[type="email"], ' + LOGIN_FIELD_SEL)].filter(vis)) {
      if (!(email.type === 'email' || LOGIN_ID_RE.test(loginIdHint(email)))) continue;
      if (email.closest('footer, [class*="newsletter" i], [id*="newsletter" i]')) continue;
      const scope = loginScopeOf(h, email), submit = loginSubmitIn(h, scope);
      const ctx = /connexion|se connecter|identifi|connectez|bon retour|log ?in|sign ?in/i.test((scope.innerText || '').slice(0, 500)) || (submit && cfgL.includes((submit.textContent || submit.value || '').replace(/\s+/g, ' ').trim().toLowerCase()));
      if (!ctx || /newsletter/i.test(scope.innerText || '')) continue;
      cands.push({ email, pw: null, scope, submit, twoStep: true, score: bonus(scope, submit) });
    }
    if (cands.length) return cands.sort((a, b) => b.score - a.score)[0];
  }
  return null;
}

/** Éléments susceptibles d’ouvrir le compte, triés par score. Newsletter et inscription écartées. */
function accountTriggers(h) {
  const out = [];
  for (const el of document.querySelectorAll('a, button, [role="button"]')) {
    if (!h.isVisible(el) || el.closest('#smoke-host')) continue;
    const aria = (el.getAttribute('aria-label') || '') + ' ' + (el.getAttribute('title') || '');
    const txt = (el.textContent || '').replace(/\s+/g, ' ').trim();
    const href = el.getAttribute('href') || '';
    const all = aria + ' ' + txt;
    if (/newsletter/i.test(all)) continue;
    // Jamais un bouton d’un formulaire d’authentification (il soumettrait le formulaire à vide)
    const owner = el.closest('form');
    if (owner && owner.querySelector('input[type="password"]')) continue;
    if (/inscri|s.inscrire/i.test(all) && !ACCOUNT_RE.test(all)) continue;
    // Un signal de compte explicite est requis (icône, libellé ou lien) : la seule position dans l’en-tête ne suffit pas
    let s = 0;
    if (el.matches(SEL.accountBtn)) s += 20;
    if (txt.length < 40 && ACCOUNT_RE.test(txt)) s += 10;
    // Libellé configuré (Options → Connexion) : exact, il passe avant toute heuristique
    const AL = ((h.guardCfg && h.guardCfg.authLabels) || []).map(l => l.toLowerCase());
    if (AL.some(l => txt.toLowerCase() === l || aria.trim().toLowerCase() === l)) s += 60;
    else if (txt.length < 60 && AL.some(l => l && txt.toLowerCase().includes(l)) && !SIGNUP_BTN_RE.test(txt)) s += 40;
    if (ACCOUNT_RE.test(aria)) s += 8;
    if (!txt && ACCOUNT_ATTR_RE.test(aria)) s += 4;
    if (ACCOUNT_HREF_RE.test(href)) s += 6;
    if (s === 0) continue;
    const inHeader = !!el.closest('header, [role="banner"], nav');
    if (inHeader) s += 5;
    const inFooter = !!el.closest('footer');
    out.push({ el, s, footer: inFooter && !inHeader, label: (aria.trim() || txt || href).slice(0, 40) });
  }
  return out.sort((a, b) => b.s - a.s);
}

async function waitLoginForm(h, ms) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) { const f = loginFormOn(h); if (f) return f; await h.sleep(250); }
  return null;
}

/** Cherche le vrai formulaire : formulaire déjà présent, puis icône compte / lien, puis menus déroulants, puis pied de page. */
async function findLoginForm(h) {
  let f = loginFormOn(h);
  if (f) return f;
  const tried = new Set();
  const gc = h.guardCfg || {};
  const maxOpen = gc.maxOpen || 3, findMs = (gc.findTimeout || 6) * 1000;
  const pass = async (pred) => {
    for (let round = 0; round < maxOpen; round++) {
      const next = accountTriggers(h).find(t => !tried.has(t.el) && pred(t));
      if (!next) return null;
      tried.add(next.el);
      h.log('Ouverture du compte : « ' + next.label + ' »');
      await h.click(next.el, 'Ouvrir « ' + next.label + ' »');
      const got = await waitLoginForm(h, findMs);
      if (got) return got;
    }
    return null;
  };
  f = await pass(t => !t.footer);
  if (f) return f;
  const menus = [...document.querySelectorAll('header [aria-expanded="false"], nav [aria-expanded="false"], [role="banner"] [aria-expanded="false"]')]
    .filter(e => h.isVisible(e) && !tried.has(e) && !e.closest('#smoke-host') && ACCOUNT_ATTR_RE.test((e.getAttribute('aria-label') || '') + ' ' + (e.textContent || '')))
    .slice(0, 3);
  for (const m of menus) {
    tried.add(m);
    h.log('Ouverture du menu d’en-tête');
    await h.click(m, 'Ouvrir le menu');
    f = await pass(t => !t.footer);
    if (f) return f;
  }
  if (gc.footer === false) return null;
  return pass(t => t.footer);
}

/** Alternatives quand la page de connexion n’est pas trouvée : lien direct, rechargement, attente prolongée.
 *  Chaque tentative est mémorisée dans l’état de l’exécution (pas de boucle) et sera journalisée comme blocage résolu. */
async function loginAlternatives(h) {
  const st = h.state;
  st.loginAlt = st.loginAlt || { point: 'Page de connexion introuvable au premier passage', tried: [], last: '' };
  const alt = st.loginAlt, gc = h.guardCfg || {};
  if (!alt.tried.includes('lien direct')) {
    alt.tried.push('lien direct');
    const link = [...document.querySelectorAll('a[href]')].find(a => h.isVisible(a) && !a.closest('#smoke-host') && /\/(connexion|connecter|login|signin|sign-in|identification|authentification|identifiez)(\/|$|\?|#)/i.test(a.getAttribute('href') || ''));
    if (link) { alt.last = 'lien « ' + (link.textContent || link.getAttribute('href')).replace(/\s+/g, ' ').trim().slice(0, 40) + ' »'; await h.click(link, 'Lien de connexion'); return { navigates: true, retrySame: true }; }
  }
  if (!alt.tried.includes('rechargement')) {
    alt.tried.push('rechargement');
    alt.last = 'rechargement de la page';
    h.log('🧭 Alternative : rechargement de la page pour faire apparaître le formulaire');
    location.reload();
    return { navigates: true, retrySame: true };
  }
  if (!alt.tried.includes('attente prolongée')) {
    alt.tried.push('attente prolongée');
    alt.last = 'attente prolongée du formulaire';
    h.log('🧭 Alternative : attente prolongée du formulaire de connexion');
    const f = await waitLoginForm(h, ((gc.findTimeout || 6) * 3) * 1000);
    if (f) return { navigates: false, form: f };
  }
  return { navigates: false, form: null };
}
/** Message d’échec explicite : ce qui a été vu sur la page, pour corriger sans deviner. */
function loginDiagnostic(h) {
  const btns = [...document.querySelectorAll(LOGIN_BTN_SEL)].filter(b => h.isVisible(b) && !b.closest('#smoke-host')).map(b => (b.textContent || b.value || b.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim()).filter(Boolean).slice(0, 8);
  const fields = [...document.querySelectorAll('input')].filter(i => h.isVisible(i) && !i.closest('#smoke-host')).map(i => i.type + (i.name ? ' ' + i.name : '')).slice(0, 8);
  const tried = (h.state.loginAlt && h.state.loginAlt.tried.join(', ')) || 'aucune';
  const cfgTxt = ((h.guardCfg && h.guardCfg.authLabels) || []).concat((h.guardCfg && h.guardCfg.submitLabels) || []);
  return 'Page de connexion introuvable (libellés configurés cherchés : ' + ([...new Set(cfgTxt)].map(l => '« ' + l + ' »').join(', ') || 'aucun') + ' ; alternatives essayées : ' + tried + '). Vu sur la page : boutons [' + (btns.join(' | ') || 'aucun') + '] ; champs [' + (fields.join(' | ') || 'aucun') + ']. Corrige les libellés dans Options → Connexion si le bouton a un autre nom.';
}

const SCENARIO = [
  {
    id: 'home',
    label: "Accueil chargé",
    async run(h) {
      if (!location.pathname.startsWith('/accueil')) {
        h.log('Redirection vers /accueil');
        location.assign(h.cfg.baseUrl + '/accueil');
        return { navigates: true, retrySame: true };
      }
      await h.waitFor(SEL.search, 15000);
      await h.highlight(h.$(SEL.search), 'Page d’accueil OK');
    }
  },
  {
    id: 'cookies',
    label: 'Bandeau cookies',
    async run(h) {
      const btn = h.findByText('button', /continuer sans accepter|tout refuser|refuser/i, 2500);
      const el = await btn;
      if (!el) { h.log('Pas de bandeau cookies'); return; }
      await h.click(el, 'Refus cookies non essentiels');
    }
  },
  {
    id: 'login',
    label: 'Connexion compte test',
    async run(h) {
      if (h.$(SEL.accountAuth)) { h.log('Déjà connecté — étape ignorée'); return { skipped: true }; }
      const mode = (h.guardCfg && h.guardCfg.loginMode) || 'email';
      // Page de connexion du profil : on s’y rend d’abord, puis l’étape reprend sur cette page
      const page = (h.guardCfg && h.guardCfg.loginPage) || '';
      if (page && !location.href.startsWith(page.replace(/\/$/, ''))) { h.log('Ouverture de la page de connexion du profil'); location.assign(page); return { navigates: true, retrySame: true }; }
      if (mode === 'google' || mode === 'apple') {
        // Connexion par compte Google / Apple : on clique le bouton ; la testeuse saisit elle-même ses identifiants
        // (l’extension ne saisit jamais de mot de passe sur un fournisseur tiers). Attente de confirmation dans runner.
        const name = mode === 'google' ? 'Google' : 'Apple';
        const sl = (h.guardCfg && h.guardCfg.socialLabel) || '';
        const btn = (sl && await h.findByText('button,a,[role="button"]', new RegExp(sl.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'), 4000)) || await h.findByText('button,a,[role="button"]', new RegExp(name, 'i'), 8000);
        if (!btn) throw new Error('Bouton de connexion ' + name + ' introuvable sur la page de connexion');
        await h.click(btn, 'Connexion ' + name);
        return { navigates: true, verify: true };
      }
      if (!h.cfg.email || !h.cfg.password) throw new Error('Identifiants absents : renseigne-les dans les options de l’extension');
      // La page de connexion contient un e-mail et un mot de passe : on la repère (libellés configurés dans Options → Connexion), puis on saisit.
      h.guardCfg = await readLoginGuardCfg();
      let form = await findLoginForm(h);
      if (!form) {
        // Aucune page de connexion visible : alternatives (lien direct, rechargement, attente) — chacune une seule fois, jamais de boucle
        const alt = await loginAlternatives(h);
        if (alt.navigates) return alt;
        form = alt.form;
      }
      if (!form) throw new Error(loginDiagnostic(h));
      if (h.state.loginAlt) { h.blocker(h.state.loginAlt.point, h.state.loginAlt.tried.join(' → '), 'page de connexion trouvée ensuite (' + h.state.loginAlt.last + ')'); delete h.state.loginAlt; }
      h.log('Page de connexion identifiée' + (form.twoStep ? ' (connexion en deux étapes : e-mail d’abord)' : ''));
      if (form.twoStep) {
        // Étape 1 : e-mail, puis « Continuer » ; le mot de passe apparaît sur l'écran suivant
        await h.type(form.email, h.cfg.email, 'E-mail');
        if (form.submit) await h.click(form.submit, 'Continuer'); else h.pressEnter(form.email);
        const t0 = Date.now(), maxMs = ((h.guardCfg.findTimeout || 6) * 2) * 1000; let f2 = null;
        while (Date.now() - t0 < maxMs && !(f2 = loginFormOn(h, { twoStep: false }))) await h.sleep(250);
        if (!f2) throw new Error('Connexion en deux étapes : le champ mot de passe n’apparaît pas après l’e-mail. ' + loginDiagnostic(h));
        form = f2;
      } else if (form.email) await h.type(form.email, h.cfg.email, 'E-mail');
      await h.type(form.pw, h.cfg.password, 'Mot de passe', true);
      const submit = loginSubmitIn(h, form.scope) || form.submit;
      if (!submit) {
        // Alternative : validation par la touche Entrée dans le champ mot de passe (soumission native du formulaire)
        h.blocker('Bouton de connexion introuvable près du formulaire', 'libellés configurés, « se connecter » / « valider », bouton submit', 'validation par Entrée dans le champ mot de passe');
        h.pressEnter(form.pw);
        return { navigates: true, verify: () => !!h.$(SEL.accountAuth) };
      }
      await h.click(submit, 'Valider la connexion');
      // Authentifié seulement si le compte est affiché (preuve), jamais sur simple soumission.
      return { navigates: true, verify: () => !!h.$(SEL.accountAuth) };
    }
  },
  {
    id: 'search',
    label: 'Recherche produit',
    async run(h) {
      const input = await h.waitFor(SEL.search, 15000);
      await h.type(input, h.cfg.term, 'Recherche « ' + h.cfg.term + ' »');
      h.pressEnter(input);
      // Filet de sécurité si l'Entrée simulée n'est pas captée par React
      setTimeout(() => {
        if (!location.pathname.startsWith('/recherche')) {
          location.assign(h.cfg.baseUrl + '/recherche/' + encodeURIComponent(h.cfg.term));
        }
      }, 3000);
      return { navigates: true };
    }
  },
  {
    id: 'results',
    label: 'Résultats affichés',
    async run(h) {
      await h.waitFor(SEL.productCard, 15000);
      const n = h.$$(SEL.productCard).length;
      if (!location.pathname.startsWith('/recherche')) throw new Error('URL inattendue : ' + location.pathname);
      if (n === 0) throw new Error('Aucun produit');
      await h.highlight(h.$(SEL.productCard), n + ' produits affichés');
      h.log(n + ' cartes produit');
    }
  },
  {
    id: 'pdp',
    label: 'Ouverture fiche produit',
    async run(h) {
      const link = await h.waitFor(SEL.productLink);
      h.state.productHref = link.getAttribute('href');
      await h.click(link, 'Ouvrir le 1er produit');
      return { navigates: true };
    }
  },
  {
    id: 'pdpCheck',
    label: 'Fiche produit valide',
    async run(h) {
      const title = await h.waitFor(SEL.pdpTitle, 15000);
      const price = await h.waitFor(SEL.pdpPrice, 10000);
      if (!location.pathname.startsWith('/produit/')) throw new Error('Pas sur une fiche produit');
      await h.highlight(title, 'Titre : ' + title.textContent.trim().slice(0, 40));
      await h.highlight(price, 'Prix : ' + price.textContent.trim());
      h.log('Produit « ' + title.textContent.trim() + ' » à ' + price.textContent.trim());
    }
  },
  {
    id: 'addToCart',
    label: 'Ajout au panier',
    async run(h) {
      if (!h.cfg.addToCart) { h.log('Ajout panier désactivé dans le popup'); return { skipped: true }; }
      const before = cartCount(h);
      const btn = (await h.waitFor(SEL.pdpAdd, 10000)) && h.$$(SEL.pdpAdd).find(h.isVisible);
      if (!btn) throw new Error('Bouton « Ajouter au panier » introuvable ou indisponible');
      await h.click(btn, 'Ajouter au panier');
      await h.until(() => cartCount(h) > before, 10000, 'Compteur panier non incrémenté (avant : ' + before + ')');
      h.log('Panier : ' + before + ' → ' + cartCount(h));
    }
  },
  {
    id: 'miniCart',
    label: 'Mini-panier',
    async run(h) {
      await h.click(await h.waitFor(SEL.cartBtn), 'Ouvrir le panier');
      await h.until(() => { const m = h.$(SEL.miniCart); return m && h.isVisible(m); }, 8000, 'Mini-panier non affiché');
      await h.highlight(h.$(SEL.miniCart), 'Mini-panier ouvert');
    }
  }
];

window.__SMOKE__ = { SCENARIO, SEL };
