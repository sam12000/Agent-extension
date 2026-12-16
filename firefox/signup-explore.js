// 🧭 Exploration libre de la création de compte (carte 📧) : l'agent parcourt les pages du site pour trouver les parcours
// d'inscription (particulier, professionnel, Google, Apple), relève les vrais champs de chaque formulaire (libellé, type,
// obligatoire, options, règles du mot de passe, cases CGU, bouton d'envoi) puis prépare un plan correct par type.
// Exploration NON destructive : elle ne remplit rien et ne clique jamais sur un bouton d'envoi ; seuls des liens ou boutons
// « Créer un compte » et les sélecteurs de type (radio / onglet « Professionnel ») sont activés. Aucune donnée inventée :
// un champ obligatoire sans valeur dans les données de création est signalé « à renseigner ».

const SX_MAX_PAGES = 8;

/** Analyse de la page (injectée dans l'onglet, autonome). */
function sxPageScan(extraWords) {
  const vis = (e) => { if (!e) return false; const r = e.getClientRects(); if (!r.length) return false; const cs = getComputedStyle(e); return cs.visibility !== 'hidden' && cs.display !== 'none' && +cs.opacity !== 0; };
  const txt = (e) => String((e && (e.innerText || e.textContent)) || '').replace(/\s+/g, ' ').trim();
  const SIGNUP = /cr[ée]er (un |mon |votre )?compte|s.inscrire|inscri(ption|vez)|devenir (client|membre)|ouvrir (un|mon) compte|nouveau client|je cr[ée]e mon compte|cr[ée]ation de compte|sign ?up|register|compte pro|espace pro|compte professionnel|cr[ée]er un compte entreprise/i;
  const PRO = /\bpro\b|professionnel|entreprise|soci[ée]t[ée]|business|siret|b2b/i;
  const labelOf = (f) => {
    const l = (f.labels && f.labels[0] && txt(f.labels[0])) || f.getAttribute('aria-label') || (f.getAttribute('aria-labelledby') && txt(document.getElementById(f.getAttribute('aria-labelledby')))) || f.placeholder || f.getAttribute('title') || '';
    if (l) return l.replace(/\s*\*\s*$/, '').slice(0, 80);
    const p = f.closest('div,p,li,td'); const t = p ? txt(p).replace(txt(f), '') : '';
    return (t || f.name || f.id || f.type).slice(0, 80);
  };
  // Recherche aussi dans les Shadow DOM (composants web) : beaucoup d'overlays de connexion y sont rendus
  const deepAll = (sel) => { const res = []; const walk = (root) => { root.querySelectorAll(sel).forEach(x => res.push(x)); root.querySelectorAll('*').forEach(x => { if (x.shadowRoot) walk(x.shadowRoot); }); }; walk(document); return res; };
  const LOGIN = /^(je |me |se )?(connecter|connexion|identifier)|mon compte|me connecter|se connecter|identifiez-vous|s.identifier|espace client|connexion \/ inscription|connexion ou inscription|log ?in|sign ?in/i;
  const out = { url: location.href, title: document.title, h1: txt(document.querySelector('h1')).slice(0, 120), candidates: [], forms: [], switchers: [], socials: [], steps: '' };
  // Liens / boutons d'inscription
  const seen = new Set();
  deepAll('a[href], button, [role="button"], [role="tab"]').forEach((e, i) => {
    if (!vis(e) || e.closest('footer [class*="newsletter" i]')) return;
    const t = (txt(e) || e.getAttribute('aria-label') || e.getAttribute('title') || '').slice(0, 80);
    const href = e.getAttribute('href') || '';
    const extra = Array.isArray(extraWords) && extraWords.length && extraWords.some(w => (t + ' ' + href).toLowerCase().includes(w));
    const signup = extra || SIGNUP.test(t) || /\/(inscription|register|signup|sign-up|creer-un-compte|creation-compte|creer-compte|compte\/creer|account\/create)/i.test(href);
    // Bouton qui ouvre l'overlay de connexion (« Se connecter », « Mon compte ») : la création de compte se trouve souvent dedans
    const host = e.closest('form,[role="dialog"],[aria-modal="true"],dialog,[class*="modal" i],[class*="overlay" i],[class*="popin" i],[class*="drawer" i]');
    const pwBlock = !!(host && host.querySelector('input[type=password]')); // même formulaire / overlay que le mot de passe
    const login = !signup && !pwBlock && t.length <= 40 && LOGIN.test(t) && !/d[ée]connex/i.test(t); // « Se connecter » à côté d'un mot de passe = envoi de la connexion : jamais
    if (!signup && !login) return;
    if (e.closest('form') && e.type === 'submit') return; // bouton d'envoi d'un formulaire : jamais (un bouton « Créer un compte » de type button dans l'overlay de connexion reste activable)
    const key = t + '|' + href; if (seen.has(key)) return; seen.add(key);
    e.setAttribute('data-sx', 'c' + i);
    let abs = ''; try { abs = href && !/^(javascript:|#)/i.test(href) ? new URL(href, location.href).href : ''; } catch (_) { abs = ''; }
    out.candidates.push({ sx: 'c' + i, text: t, href: abs, pro: PRO.test(t + ' ' + href), header: !!e.closest('header,nav,[role="banner"]'), hint: !!extra, login });
  });
  // Boutons Google / Apple
  document.querySelectorAll('button, a, [role="button"]').forEach(e => {
    if (!vis(e)) return; const t = (txt(e) || e.getAttribute('aria-label') || '').slice(0, 80);
    if (/google/i.test(t) && /continuer|connect|inscri|cr[ée]er|sign/i.test(t)) out.socials.push({ kind: 'google', text: t });
    if (/apple/i.test(t) && /continuer|connect|inscri|cr[ée]er|sign/i.test(t)) out.socials.push({ kind: 'apple', text: t });
  });
  // Formulaires (ou blocs de champs sans <form>) contenant un mot de passe ou ≥ 3 champs
  const fieldSel = 'input:not([type=hidden]):not([type=submit]):not([type=button]):not([type=image]):not([type=reset]), select, textarea';
  const blocks = new Set();
  // Fenêtre superposée (overlay / modale / tiroir) : le formulaire d'inscription peut n'exister que là, écran par écran
  const OVL = '[role="dialog"],[aria-modal="true"],dialog,[class*="modal" i],[class*="overlay" i],[class*="drawer" i],[class*="popin" i],[class*="layer" i]';
  const up = (x) => x.parentElement || (x.getRootNode && x.getRootNode().host) || null;
  const ovlOf = (e) => { let x = e; while (x && x !== document.body && x.nodeType === 1) { if (x.matches && x.matches(OVL)) return x; const cs = getComputedStyle(x); if (cs.position === 'fixed' && x.getBoundingClientRect().width > 200) return x; x = up(x); } return null; };
  deepAll(fieldSel).forEach(f => { if (vis(f)) blocks.add(f.closest('form') || ovlOf(f) || f.closest('main,section') || document.body); });
  [...blocks].forEach((blk, bi) => {
    const fields = [...blk.querySelectorAll(fieldSel)].filter(vis);
    const hasPw = fields.some(f => f.type === 'password');
    const overlay = !!(blk !== document.body && (blk.matches(OVL) || ovlOf(blk)));
    const hasMail = fields.some(f => f.type === 'email' || /e-?mail|courriel/i.test((f.name || '') + ' ' + (f.id || '') + ' ' + (f.getAttribute('autocomplete') || '') + ' ' + labelOf(f)));
    if (!hasPw && fields.length < 3 && !(overlay && hasMail)) return; // 1er écran d'un overlay : e-mail seul possible
    if (/newsletter/i.test(txt(blk).slice(0, 300)) && !hasPw) return;
    const radios = {};
    const list = [];
    fields.forEach(f => {
      if (f.type === 'radio') { const g = f.name || 'radio'; (radios[g] = radios[g] || { name: g, label: '', options: [], required: false }); radios[g].options.push(labelOf(f)); radios[g].required = radios[g].required || f.required; const fs = f.closest('fieldset'); if (fs && !radios[g].label) radios[g].label = txt(fs.querySelector('legend')).slice(0, 60); return; }
      list.push({ tag: f.tagName.toLowerCase(), type: f.type || f.tagName.toLowerCase(), name: f.name || '', id: f.id || '', label: labelOf(f), required: !!(f.required || f.getAttribute('aria-required') === 'true' || /\*\s*$/.test((f.labels && f.labels[0] && txt(f.labels[0])) || '')),
        autocomplete: f.getAttribute('autocomplete') || '', pattern: f.getAttribute('pattern') || '', maxlength: f.maxLength > 0 ? f.maxLength : null,
        options: f.tagName === 'SELECT' ? [...f.options].map(o => txt(o)).filter(Boolean).slice(0, 15) : null });
    });
    Object.values(radios).forEach(r => list.push({ tag: 'radio', type: 'radio', name: r.name, label: r.label || r.name, required: r.required, options: r.options }));
    const btns = [...blk.querySelectorAll('button, input[type=submit], [role="button"]')].filter(vis).map(b => txt(b) || b.value || b.getAttribute('aria-label') || '').filter(Boolean);
    // Bouton d'envoi réel du bloc (type submit) d'abord : un bouton « Créer un compte » qui ouvre un autre écran n'est pas l'envoi
    const realSub = [...blk.querySelectorAll('button, input[type=submit]')].filter(vis).find(b => b.type === 'submit' && b.form);
    const submit = (realSub && (txt(realSub) || realSub.value)) || btns.find(t => /cr[ée]er|inscri|valider|continuer|suivant|enregistrer|envoyer|terminer|confirmer|s.inscrire/i.test(t)) || btns[0] || '';
    const pwRule = (() => { const pw = fields.find(f => f.type === 'password'); if (!pw) return ''; const z = pw.closest('div') && pw.closest('div').parentElement; const m = /([^.]*\d+\s*caract[eè]res[^.]*)/i.exec(txt(z || blk)); return m ? m[1].trim().slice(0, 160) : ''; })();
    const ctx = txt(blk).slice(0, 600);
    const nPlain = fields.filter(f => f.type !== 'checkbox').length;
    const LOGSUB = /^(je |me |se )?connecter|connexion|s.identifier|identifiez|log ?in|sign ?in|acc[ée]der [àa] mon compte/i;
    const kind = hasPw && nPlain <= 3 && (LOGSUB.test(submit) || (/mot de passe oubli/i.test(ctx) && !/cr[ée]er|inscri|confirm/i.test(submit)) || (/se connecter|connexion|d[ée]j[àa] client/i.test(ctx) && !/(cr[ée]er|inscri|confirm)/i.test(ctx + ' ' + submit))) ? 'login' : 'signup';
    out.forms.push({ idx: bi, kind: overlay && !hasPw && hasMail && !/se connecter|connexion/i.test(submit) ? 'signup' : kind, overlay, submit, fields: list, pwRule, pro: PRO.test(ctx), stepHint: (/[ée]tape\s*\d+\s*(\/|sur)\s*\d+/i.exec(ctx) || [''])[0] });
  });
  // Sélecteurs de type (radio / onglet / bouton « Particulier » « Professionnel »)
  document.querySelectorAll('input[type=radio], [role="tab"], button[aria-pressed], label').forEach((e, i) => {
    if (!vis(e) && !(e.type === 'radio' && e.labels && e.labels[0] && vis(e.labels[0]))) return;
    const t = (e.type === 'radio' ? (e.labels && e.labels[0] ? txt(e.labels[0]) : e.value) : txt(e)).slice(0, 60);
    if (!/^(je suis )?(un )?(particulier|professionnel|entreprise|pro|soci[ée]t[ée]|personne (physique|morale))\b/i.test(t)) return;
    if (e.tagName === 'LABEL' && e.control && e.control.type === 'radio') return; // compté via l'input
    e.setAttribute('data-sx', 's' + i);
    out.switchers.push({ sx: 's' + i, text: t, pro: PRO.test(t), checked: !!(e.checked || e.getAttribute('aria-selected') === 'true' || e.getAttribute('aria-pressed') === 'true') });
  });
  out.steps = (/[ée]tape\s*\d+\s*(\/|sur)\s*\d+/i.exec(document.body ? txt(document.body).slice(0, 4000) : '') || [''])[0];
  return out;
}

/** Active un élément repéré par data-sx (lien / onglet / radio) — jamais un bouton d'envoi. */
function sxActivate(sx) {
  const find = (root) => { const x = root.querySelector(`[data-sx="${sx}"]`); if (x) return x; for (const h of root.querySelectorAll('*')) if (h.shadowRoot) { const y = find(h.shadowRoot); if (y) return y; } return null; };
  const e = find(document); if (!e) return false;
  if ((e.type === 'submit' && (e.form || e.tagName === 'INPUT')) || (e.tagName === 'BUTTON' && e.form && e.form.querySelector('input[type=password]') && (e.type || 'submit') === 'submit')) return false;
  e.click(); return true;
}

/** Champ découvert → variable de création (nom de champ connu) ou variable dédiée. */
function sxFieldVar(f) {
  const s = (f.label + ' ' + f.name + ' ' + f.id + ' ' + f.autocomplete).toLowerCase();
  const t = f.type;
  if (t === 'email' || /e-?mail|courriel/.test(s)) return /confirm/.test(s) ? { var: '{{yopmail.email}}', key: 'email', confirm: true } : { var: '{{yopmail.email}}', key: 'email' };
  if (t === 'password') return { var: '{{yopmail.password}}', key: 'password', confirm: /confirm|r[ée]p[ée]t|v[ée]rif|ressaisi/.test(s) };
  if (t === 'checkbox') return { key: /cgu|cgv|condition|accept|j.accepte|r[èe]glement|politique|confidentialit/.test(s) ? 'cgu' : /newsletter|offre|partenaire|promo|sms|publicit/.test(s) ? 'optin' : 'checkbox' };
  const map = [
    [/civilit|genre|titre|m\.|mme/, 'civilite'], [/pr[ée]nom|first ?name|given/, 'prenom'], [/(^|\s)nom( |$)|last ?name|family|surname|nom de famille/, 'nom'],
    [/naissance|birth|bday/, 'date_naissance'], [/t[ée]l[ée]phone|mobile|portable|phone|tel\b/, 'telephone'], [/raison sociale|soci[ée]t[ée]|entreprise|company|organisation/, 'raison_sociale'],
    [/siret|siren/, 'siret'], [/tva|vat/, 'tva'], [/code postal|postal|zip|cp\b/, 'code_postal'], [/ville|city|commune|localit/, 'ville'],
    [/adresse|address|rue|street|voie/, 'adresse'], [/pays|country/, 'pays'], [/magasin|store|point de vente/, 'magasin'], [/carte (de )?fid|fid[ée]lit/, 'carte_fidelite']
  ];
  const hit = map.find(([re]) => re.test(s));
  const key = hit ? hit[1] : (typeof yopSlug === 'function' ? yopSlug(f.label || f.name) : String(f.label || f.name).toLowerCase().replace(/[^a-z0-9]+/g, '_')) || 'champ';
  return { var: `{{data.creation_${key}}}`, key };
}

/** Résultat d'exploration → description par type (champs, valeurs disponibles, manques). */
function sxDescribe(found, rows) {
  const have = new Map((rows || []).map(r => [r.name, r]));
  const TYPE_RE = /^(je suis )?(un )?(particulier|professionnel|entreprise|pro|soci[ée]t[ée]|personne (physique|morale))\b/i;
  return found.map(fd => {
    // Le groupe « Particulier / Professionnel » est le choix du type (étape dédiée), pas une donnée à saisir
    const fields = fd.form.fields.filter(f => !(f.tag === 'radio' && (f.options || []).length && f.options.every(o => TYPE_RE.test(o)))).map(f => { const v = sxFieldVar(f); const row = have.get(v.key); const needData = !!(v.var && /\{\{data\./.test(v.var));
      const ok = !needData || !!(row && row.value !== '' && (row.types || []).includes(fd.type === 'pro' ? 'pro' : 'client'));
      return { ...f, ...v, ok, row }; });
    const missing = fields.filter(f => f.required && !f.ok);
    return { ...fd, fields, missing };
  });
}

/** Plan exécutable d'un type de compte, construit à partir des champs réellement relevés. */
function sxPlanFor(d) {
  const S = (action, expected, extra = {}) => ({ action, expected, src: action, srcExpected: expected, site: null, squad: null, hint: '', figma: null, tab: 'T1', ...extra });
  const lbl = (f) => `« ${f.label} »`;
  const steps = [];
  if (d.type === 'google' || d.type === 'apple') {
    const t = typeof ACCOUNT_TYPES !== 'undefined' ? ACCOUNT_TYPES.find(x => x.id === d.type) : null;
    steps.push(S(`Ouvrir ${d.url}`, 'La page d’inscription s’affiche', { tabUrl: d.url }));
    steps.push(S(`Cliquer sur « ${d.social} »`, `La page d’authentification ${d.type === 'google' ? 'Google' : 'Apple'} s’ouvre`));
    steps.push(S('Laisser la testeuse se connecter elle-même (renvoyer need_human : aucun identifiant saisi par l’agent)', 'Retour sur le site, compte connecté'));
    steps.push(S('Vérifier que le compte est créé et connecté (nom ou e-mail affiché, accès à l’espace client)', 'L’espace client est accessible'));
    return { title: `Création de compte ${d.type === 'google' ? 'Google' : 'Apple'} (exploration)`, preconditions: t ? t.help : '', startUrl: d.url, steps, vars: {}, hints: [], multiTab: true };
  }
  steps.push(S(`Ouvrir la page d’inscription ${d.url}`, `Le formulaire « ${d.h1 || d.title || 'Créer un compte'} » s’affiche`, { tabUrl: d.url }));
  if (d.switcher) steps.push(S(`Choisir le type de compte « ${d.switcher} »`, `Le formulaire ${d.type === 'pro' ? 'professionnel' : 'particulier'} s’affiche`));
  d.fields.forEach(f => {
    if (f.key === 'optin') return; // cases d'offres commerciales : laissées décochées
    if (f.type === 'checkbox') { if (f.key === 'cgu' || f.required) steps.push(S(`Cocher ${lbl(f)}`, 'La case est cochée')); return; }
    if (f.tag === 'select' || f.tag === 'radio') { steps.push(S(`Choisir « ${f.var || '{{data.creation_' + f.key + '}}'} » dans ${lbl(f)}${f.options && f.options.length ? ` (options : ${f.options.slice(0, 6).join(', ')})` : ''}`, 'La valeur est sélectionnée')); return; }
    if (!f.var) return;
    steps.push(S(`Saisir « ${f.var} » dans ${lbl(f)}${f.confirm ? ' (confirmation)' : ''}`, f.required ? 'Le champ obligatoire est rempli sans erreur' : 'Le champ est rempli'));
  });
  steps.push(S(`Cliquer sur « ${d.form.submit || 'Créer mon compte'} »`, d.steps || d.form.stepHint ? 'L’étape suivante du formulaire s’affiche' : 'Un message confirme la création ou demande de valider l’e-mail'));
  if (d.steps || d.form.stepHint) steps.push(S('Compléter les étapes suivantes du formulaire avec les données de création ({{data.creation_…}}) jusqu’à la validation finale, sans inventer de valeur', 'La création est confirmée'));
  steps.push(S('Passer sur l’onglet T2 (boîte yopmail)', 'La boîte {{yopmail.inbox}} est affichée', { tab: 'T2', tabUrl: '{{yopmail.inbox}}', tabSwitch: true }));
  steps.push(S('Ouvrir le dernier e-mail reçu du site et cliquer sur son lien de confirmation', 'Le compte est confirmé', { tab: 'T2', tabUrl: '{{yopmail.inbox}}' }));
  steps.push(S('Passer sur l’onglet T1', 'L’onglet du site est affiché', { tabSwitch: true }));
  steps.push(S('Se connecter avec {{yopmail.email}} / {{yopmail.password}} et vérifier l’espace connecté' + (d.type === 'pro' ? ' (libellés et accès professionnels)' : ''), 'L’espace client' + (d.type === 'pro' ? ' professionnel' : '') + ' est accessible'));
  const hint = `Formulaire relevé par exploration (${d.url}) : ` + d.fields.filter(f => f.type !== 'checkbox' || f.key === 'cgu').map(f => `${f.label}${f.required ? '*' : ''} [${f.tag === 'select' ? 'liste' : f.type}]`).join(', ') + (d.form.pwRule ? ` ; mot de passe : ${d.form.pwRule}` : '') + (d.missing.length ? ` ; À RENSEIGNER (ne pas inventer) : ${d.missing.map(f => f.label).join(', ')}` : '');
  return { title: `Création de compte ${d.type === 'pro' ? 'professionnel' : 'particulier'} (exploration)`, preconditions: `Recette uniquement · adresse yopmail générée à l’exécution · formulaire : ${d.url}`, startUrl: d.url, steps, vars: {}, hints: [hint], multiTab: true };
}

/** Exploration : page courante, puis liens d'inscription (même site), sélecteurs de type ; sans jamais envoyer de formulaire. */
/** Consigne libre de la testeuse → adresses à visiter d'abord et mots à rechercher dans les liens. */
function sxNoteParse(note) {
  const n = String(note || '');
  const urls = (n.match(/https?:\/\/[^\s"'<>»]+/gi) || []).map(u => u.replace(/[.,;)]+$/, ''));
  const quoted = [...n.matchAll(/[«"“]\s*([^»"”]{2,60}?)\s*[»"”]/g)].map(m => m[1].toLowerCase());
  const STOP = /^(le|la|les|un|une|des|du|de|sur|dans|par|pour|avec|puis|et|ou|au|aux|en|est|qui|que|mon|ma|mes|ton|ta|lien|page|bouton|menu|cliquer|clique|aller|via|site|compte|formulaire)$/i;
  const words = n.replace(/https?:\/\/\S+/g, ' ').toLowerCase().split(/[^a-zà-ÿ0-9'’-]+/i).filter(w => w.length > 3 && !STOP.test(w));
  return { urls, words: [...new Set([...quoted, ...words])].slice(0, 12), text: n.trim() };
}
const sxTimeout = (pr, ms, dflt) => Promise.race([pr, new Promise(r => setTimeout(() => r(dflt), ms))]);
async function sxExplore(onLog = () => {}, opts = {}) {
  const note = sxNoteParse(opts.note);
  let tab = await getTab();
  // Page en cours inutilisable (page interne, onglet vide) : on ne bloque pas, on part de l'adresse donnée en consigne ou de l'environnement actif
  if (!tab || !/^https?:/i.test(tab.url || '')) {
    let base = note.urls[0] || '';
    if (!base) { try { base = (await activeEnv()).url; } catch (_) { base = ''; } }
    if (!base || !tab) throw new Error('Ouvre une page du site à tester ou indique son adresse dans la consigne libre.');
    onLog(`ℹ La page en cours n’est pas une page du site : départ depuis ${base}`);
    await chrome.tabs.update(tab.id, { url: base }); await sleep(600); await sxTimeout(waitReady(tab.id).catch(() => {}), 12000); tab = await chrome.tabs.get(tab.id);
  }
  const startUrl = /^https?:/i.test(tab.url || '') ? tab.url : (note.urls[0] || tab.url); const origin = new URL(startUrl).hostname.split('.').slice(-2).join('.');
  // Chaque lecture de page est bornée : une page qui ne répond pas (ou refuse l'injection) est passée, l'exploration continue
  // Lecture de la page ET de ses cadres (iframe d'authentification) : formulaires et boutons de chaque cadre fusionnés
  let frameOf = new Map();
  const scan = async () => { try { const r = await sxTimeout(chrome.scripting.executeScript({ target: { tabId: tab.id, allFrames: true }, func: sxPageScan, args: [note.words] }), 8000, null);
    if (!r || !r.length) return null; frameOf = new Map();
    const main = (r.find(x => x.frameId === 0) || r[0]).result; if (!main) return null;
    r.filter(x => x.result && x !== r.find(y => y.frameId === 0)).forEach(x => { const fr = x.result;
      fr.forms.forEach(f => main.forms.push({ ...f, frame: fr.url, overlay: true }));
      fr.candidates.forEach(c => { const sx = 'f' + x.frameId + '-' + c.sx; frameOf.set(sx, { frameId: x.frameId, sx: c.sx }); main.candidates.push({ ...c, sx }); });
      fr.socials.forEach(so => main.socials.push(so)); });
    main.candidates.forEach(c => { if (!frameOf.has(c.sx)) frameOf.set(c.sx, { frameId: 0, sx: c.sx }); });
    return main; } catch (e) { onLog('⚠ Page non lisible (' + String(e.message || e).slice(0, 80) + ') : exploration poursuivie'); return null; } };
  const act = async (sx) => { const fo = frameOf.get(sx) || { frameId: 0, sx }; try { const r = await sxTimeout(chrome.scripting.executeScript({ target: { tabId: tab.id, frameIds: [fo.frameId] }, func: sxActivate, args: [fo.sx] }), 5000, null); return r && r[0] && r[0].result; } catch (_) { return false; } };
  const go = async (url) => { try { await chrome.tabs.update(tab.id, { url }); } catch (_) { return; } await sleep(600); await sxTimeout(waitReady(tab.id).catch(() => {}), 12000); await sleep(500); };
  const sameSite = (u) => { try { return new URL(u).hostname.endsWith(origin); } catch (_) { return false; } };
  // Fournisseurs d'identité : relevés comme boutons Google / Apple, jamais visités
  const SOCIAL_HOST = /(^|\.)(google\.[a-z.]+|apple\.com|facebook\.com|microsoftonline\.com|live\.com)$/i;
  // Lien d'inscription vers un domaine d'authentification de la même marque (ex. compte.marque.fr, auth.marque-groupe.com) : suivi aussi
  const brand = origin.split('.')[0];
  const explorable = (u) => { try { const h = new URL(u).hostname; return !SOCIAL_HOST.test(h) && (h.endsWith(origin) || (brand.length > 3 && h.includes(brand))); } catch (_) { return false; } };
  const visited = new Set(); const found = []; const queue = []; const socials = new Map(); let pages = 0;
  const record = (pg, type, switcher = '') => {
    pg.forms.filter(f => f.kind === 'signup').forEach(form => {
      const t = type || (form.pro || form.fields.some(f => /siret|raison sociale/i.test(f.label)) ? 'pro' : 'client');
      // Même type sur la même page : on garde le formulaire le plus complet (le bloc englobant compte parfois aussi le choix du type)
      const same = found.find(x => x.type === t && x.url.split('#')[0] === pg.url.split('#')[0]);
      if (same) { if (form.fields.length > same.form.fields.length) Object.assign(same, { form, switcher: switcher || same.switcher }); return; }
      if (found.some(x => x.type === t) && !switcher) return; // un formulaire par type suffit
      found.push({ type: t, url: pg.url, title: pg.title, h1: pg.h1, form, switcher, steps: pg.steps });
      onLog(`✔ Formulaire ${t === 'pro' ? 'professionnel' : 'particulier'} : ${form.fields.length} champ(s) — ${pg.url}`);
    });
    pg.socials.forEach(s => { if (!socials.has(s.kind)) socials.set(s.kind, { type: s.kind, url: pg.url, social: s.text }); });
  };
  const explorePage = async (hintType) => {
    const pg = await scan(); if (!pg) { pages++; return null; } pages++; visited.add(pg.url.split('#')[0]);
    onLog(`🔎 ${pg.title || pg.url} : ${pg.forms.length} formulaire(s), ${pg.candidates.length} lien(s) d’inscription${pg.switchers.length ? ', choix du type : ' + pg.switchers.map(s => s.text).join(' / ') : ''}`);
    if (pg.switchers.length && pg.forms.some(f => f.kind === 'signup')) {
      for (const sw of pg.switchers) {
        if (!(await act(sw.sx))) continue; await sleep(700);
        const p2 = await scan(); if (p2) record(p2, sw.pro ? 'pro' : 'client', sw.text);
      }
    } else record(pg, hintType);
    pg.candidates.filter(c => c.href && /^https?:/i.test(c.href) && explorable(c.href) && !visited.has(c.href.split('#')[0])).sort((a, b) => (b.hint - a.hint) || (a.login - b.login) || (b.header - a.header) || (b.pro - a.pro)).forEach(c => { if (!queue.some(q => q.href === c.href)) queue.push(c); });
    return pg;
  };
  // Adresses citées dans la consigne libre : visitées en premier
  note.urls.filter(u => u.split('#')[0] !== startUrl.split('#')[0]).forEach(u => queue.push({ href: u, text: 'consigne libre', pro: /pro|entreprise/i.test(u), header: true, hint: true }));
  let pg = await explorePage();
  // Bouton d'inscription sans lien (fenêtre modale) : on l'active une fois
  // Boutons sans lien (overlays) : « Créer un compte » d'abord, sinon « Se connecter / Mon compte » qui ouvre l'overlay
  // où se trouve la création de compte ; jusqu'à 4 activations successives, sans jamais envoyer de formulaire
  const clicked = new Set();
  const openOverlays = async (pg) => { for (let round = 0; pg && !found.length && round < 4; round++) {
    const cands = pg.candidates.filter(c => !c.href && !clicked.has(c.text));
    const btn = cands.find(c => !c.login && c.hint) || cands.find(c => !c.login) || cands.find(c => c.login);
    if (!btn) break; clicked.add(btn.text);
    onLog(`🖱 Ouverture « ${btn.text} »${btn.login ? ' (overlay de connexion : la création de compte peut s’y trouver)' : ''}`);
    if (!(await act(btn.sx))) { onLog('⚠ « ' + btn.text + ' » n’a pas pu être activé'); continue; }
    await sleep(1200); pg = await explorePage(btn.pro ? 'pro' : null);
  } };
  await openOverlays(pg);
  while (queue.length && pages < SX_MAX_PAGES) {
    const c = queue.shift();
    if (visited.has(c.href.split('#')[0])) continue;
    // Exploration en lecture seule (rien n'est rempli ni envoyé) : le site ouvert par la testeuse est toujours explorable,
    // même s'il n'est pas dans les domaines autorisés pour l'exécution (Options → Environnements)
    if (typeof isAllowedUrl === 'function' && !(await isAllowedUrl(c.href))) onLog('ℹ Hors domaines d’exécution, exploré en lecture seule : ' + c.href);
    if (!sameSite(c.href)) onLog('↪ Domaine de connexion de la marque : ' + new URL(c.href).hostname);
    if (found.some(x => x.type === 'client') && found.some(x => x.type === 'pro') && socials.size) break;
    if (!c.hint && !explorable(c.href) && !note.urls.includes(c.href)) continue;
    onLog(`➡ « ${c.text} »`);
    await go(c.href);
    await openOverlays(await explorePage(c.pro ? 'pro' : null));
  }
  if (!found.length) onLog('ℹ Aucun formulaire relevé automatiquement : un plan guidé peut quand même être préparé (l’agent cherchera le formulaire à l’exécution).');
  return { startUrl, pages, found, socials: [...socials.values()], note: note.text };
}
/** Plan guidé sans formulaire relevé (formulaire introuvable ou protégé) : l'agent cherche la page à l'exécution, d'après la consigne libre. */
function sxGuidedPlan(res, type) {
  const S = (action, expected, extra = {}) => ({ action, expected, src: action, srcExpected: expected, site: null, squad: null, hint: '', figma: null, tab: 'T1', ...extra });
  const pro = type === 'pro';
  const steps = [
    S(`Ouvrir ${res.startUrl}`, 'La page du site s’affiche', { tabUrl: res.startUrl }),
    S(`Trouver et ouvrir la page de création de compte ${pro ? 'professionnel' : 'particulier'}${res.note ? ` (consigne : ${res.note.slice(0, 200)})` : ''}`, 'Le formulaire de création de compte s’affiche'),
    S('Remplir le formulaire avec {{yopmail.email}}, {{yopmail.password}} et les données de création ({{data.creation_…}}), sans inventer de valeur ; cocher les CGU, laisser les offres commerciales décochées', 'Les champs obligatoires sont remplis sans erreur'),
    S('Cliquer sur le bouton de création du compte', 'Un message confirme la création ou demande de valider l’e-mail'),
    S('Passer sur l’onglet T2 (boîte yopmail)', 'La boîte {{yopmail.inbox}} est affichée', { tab: 'T2', tabUrl: '{{yopmail.inbox}}', tabSwitch: true }),
    S('Ouvrir le dernier e-mail reçu du site et cliquer sur son lien de confirmation', 'Le compte est confirmé', { tab: 'T2', tabUrl: '{{yopmail.inbox}}' }),
    S('Passer sur l’onglet T1', 'L’onglet du site est affiché', { tabSwitch: true }),
    S('Se connecter avec {{yopmail.email}} / {{yopmail.password}} et vérifier l’espace connecté', 'L’espace client est accessible')
  ];
  return { title: `Création de compte ${pro ? 'professionnel' : 'particulier'} (plan guidé)`, preconditions: `Recette uniquement · formulaire non relevé à l’exploration${res.note ? ' · consigne : ' + res.note.slice(0, 200) : ''}`, startUrl: res.startUrl, steps, vars: {}, hints: res.note ? ['Consigne libre de la testeuse : ' + res.note.slice(0, 400)] : [], multiTab: true };
}

/** Carte de résultat dans 📧 : un bloc par type, champs relevés, manques, plan prêt à exécuter. */
async function sxRender(box, res) {
  const rows = await getYopCreate();
  const desc = sxDescribe(res.found, rows);
  const all = desc.concat(res.socials.map(s => ({ ...s, fields: [], missing: [], form: { fields: [] } })));
  box._sx = all;
  box._res = res;
  if (!all.length) { box.innerHTML = `<div class="mdl">Aucun formulaire d’inscription relevé (${res.pages} page(s) parcourue(s)) — l’exploration ne bloque pas : prépare un plan guidé, l’agent cherchera le formulaire pendant l’exécution${res.note ? ' en suivant ta consigne' : ''}. Tu peux aussi préciser la consigne libre (libellé du lien, adresse de la page) et relancer.
    <div class="acts"><button class="primary" data-y="sxovplan" title="Création dans une fenêtre superposée, écran par écran (🪟 réglage au-dessus)">🪟 Plan overlay particulier</button><button data-sx-guided="client">📋 Plan guidé particulier</button><button data-sx-guided="pro">📋 Plan guidé professionnel</button></div></div>`; return; }
  const name = { client: '👤 Particulier', pro: '🏢 Professionnel', google: '🔵 Google', apple: '🍎 Apple' };
  box.innerHTML = `<div class="meta">${res.pages} page(s) parcourue(s) · ${all.length} type(s) de création trouvé(s). Rien n’a été rempli ni envoyé.</div>` + all.map((d, k) => `<div class="mdl" data-sxk="${k}">
    <b>${name[d.type] || d.type}</b>${d.form && d.form.overlay ? ' <span class="chip" title="Formulaire dans une fenêtre superposée">🪟 overlay</span>' : ''} <span class="meta">${esc(d.url)}${d.switcher ? ' · choix « ' + esc(d.switcher) + ' »' : ''}${d.steps ? ' · ' + esc(d.steps) : ''}</span>
    ${d.fields.length ? `<table style="width:100%;font-size:11px;border-collapse:collapse;margin-top:4px"><tr><th align="left">Champ</th><th align="left">Type</th><th align="left">Variable</th><th></th></tr>${d.fields.map(f => `<tr style="border-top:1px solid var(--bd)"><td>${esc(f.label)}${f.required ? ' <b title="obligatoire">*</b>' : ''}</td><td>${esc(f.tag === 'select' ? 'liste' : f.type)}</td><td><code>${esc(f.var || (f.key === 'cgu' ? 'cocher' : f.key === 'optin' ? 'laisser décoché' : f.key))}</code></td><td>${f.ok ? '✔' : '<span title="valeur absente des données de création" style="color:#b45309">⚠ à renseigner</span>'}</td></tr>`).join('')}</table>` : `<div class="meta">Bouton « ${esc(d.social || '')} » : connexion faite par toi (need_human).</div>`}
    ${d.form && d.form.pwRule ? `<div class="meta">🔑 Mot de passe : ${esc(d.form.pwRule)}</div>` : ''}
    ${d.missing.length ? `<div class="meta" style="color:#b45309">⚠ Obligatoire(s) sans valeur : ${d.missing.map(f => esc(f.label)).join(', ')} — ajoute-les aux données de création (aucune valeur n’est inventée).</div>` : ''}
    <div class="acts">${d.missing.length ? `<button data-sx-add="${k}">➕ Ajouter les champs manquants</button>` : ''}<button class="primary" data-sx-plan="${k}">📋 Préparer le plan ${name[d.type] || ''}</button></div></div>`).join('');
}

/** Bloc « Exploration libre » branché dans la carte 📧 (appelé par openYopCard). */
function sxMount(card, ctx) {
  const box = card.querySelector('[data-y=sxres]'), log = card.querySelector('[data-y=sxlog]');
  const ovq = (k) => card.querySelector(`[data-y=${k}]`);
  if (ovq('sxovs')) sxOverlayCfg().then(c => { ovq('sxov').checked = !!c.on; ovq('sxovs').value = c.screens; ovq('sxovbtn').value = c.opener || ''; if (c.on) ovq('sxovd').open = true; });
  const ovSave = () => ovq('sxovs') ? chrome.storage.local.set({ sxOverlay: { on: ovq('sxov').checked, screens: ovq('sxovs').value.trim() || SX_OV_DEFAULT, opener: ovq('sxovbtn').value.trim() } }).catch(() => {}) : Promise.resolve();
  ['sxov', 'sxovs', 'sxovbtn'].forEach(k => { if (ovq(k)) ovq(k).addEventListener('change', ovSave); });
  const ovPlan = async (d) => {
    await ovSave(); const c = await sxOverlayCfg(); const rows = await getYopCreate();
    let url = (d && d.url) || (box._res && box._res.startUrl) || ''; if (!url) { try { const t = await getTab(); url = t && /^https?:/.test(t.url || '') ? t.url : ''; } catch (_) { url = ''; } }
    if (!url) { add('err', 'Ouvre une page du site (ou lance l’exploration) avant de préparer le plan overlay.'); return; }
    const { plan: p, missing } = sxOverlayPlan({ url, type: d ? d.type : 'client', screens: sxOverlayScreens(c.screens), opener: c.opener, rows, firstFields: d && d.form && d.form.overlay ? d.form.fields : null });
    try { const ag = await getActiveAgent(); p.agent = ag ? { id: ag.id, name: ag.name } : null; } catch (_) { /* agent inconnu */ }
    if (missing.length) add('err', `⚠ Sans valeur de test dans les données de création : ${missing.map(esc).join(', ')}. Renseigne-les dans 📧 avant ▶ (aucune valeur n’est inventée).`);
    plan = p; renderPlan(p, true);
    add('sys', `🪟 Plan de création en overlay préparé (${p.steps.length} étapes) : ouverture de l’overlay, un écran à la fois avec « Continuer », puis confirmation yopmail.`);
  };
  card.addEventListener('click', async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.y === 'sx') {
      if (typeof run !== 'undefined' && run) { add('err', 'Une exécution est en cours : explore après son arrêt.'); return; }
      const vidOn = card.querySelector('[data-y=sxvideo]') && card.querySelector('[data-y=sxvideo]').checked;
      const note = (card.querySelector('[data-y=sxnote]') || {}).value || '';
      b.disabled = true; box.innerHTML = ''; log.textContent = ''; sxVid.blob = null; const dv = card.querySelector('[data-y=sxdlvid]'); if (dv) dv.hidden = true;
      // 🎥 Capture vidéo de l'onglet pendant l'exploration (Chrome demande quel onglet partager)
      if (vidOn) { let tid = null; try { tid = (await getTab()).id; } catch (_) { tid = null; } await sxVideoStart((m) => { log.textContent += m + '\n'; }, tid); }
      try {
        const res = await sxExplore((m) => { log.textContent += m + '\n'; log.scrollTop = 1e6; }, { note });
        await sxRender(box, res);
      } catch (err) { box.innerHTML = `<div class="mdl">❌ ${esc(err.message)}</div>`; }
      finally { b.disabled = false; if (vidOn) { await sxVideoStop(); if (sxVid.blob && dv) { dv.hidden = false; log.textContent += `🎥 Vidéo de l’exploration prête (${Math.round(sxVid.blob.size / 1024)} Ko) : ⬇ Vidéo.\n`; } } const dl = card.querySelector('[data-y=sxdllog]'); if (dl) dl.hidden = !log.textContent; }
      return;
    }
    if (b.dataset.y === 'sxovplan') { await ovPlan(null); return; }
    if (b.dataset.y === 'sxdlvid') { if (sxVid.blob) download(sxVid.blob, 'exploration-creation-compte.webm', 'video/webm'); return; }
    if (b.dataset.y === 'sxdllog') { const note = (card.querySelector('[data-y=sxnote]') || {}).value || ''; download((note ? 'Consigne libre : ' + note + '\n\n' : '') + log.textContent, 'exploration-creation-compte.txt', 'text/plain'); return; }
    if (b.dataset.sxGuided) {
      const p = sxGuidedPlan(box._res || { startUrl: '', note: '' }, b.dataset.sxGuided);
      try { const ag = await getActiveAgent(); p.agent = ag ? { id: ag.id, name: ag.name } : null; } catch (_) { /* agent inconnu */ }
      plan = p; renderPlan(p, true);
      add('sys', '📋 Plan guidé préparé sans formulaire relevé : à l’exécution, l’agent cherche la page de création de compte (consigne libre comprise). ▶ exécuter, ✏ modifier ou 🗂 l’ajouter aux scénarios.');
      return;
    }
    if (b.dataset.sxAdd !== undefined) {
      const d = box._sx[+b.dataset.sxAdd]; const ty = d.type === 'pro' ? 'pro' : 'client';
      const rows = ctx.readRows();
      d.missing.forEach(f => { const r = rows.find(x => (x.name || yopSlug(x.label)) === f.key); if (r) { if (!(r.types || []).includes(ty)) r.types = [...(r.types || []), ty]; } else rows.push({ name: f.key, label: f.label, value: '', types: [ty] }); });
      ctx.setRows(rows);
      add('sys', `➕ ${d.missing.length} champ(s) ajouté(s) aux données de création : renseigne leur valeur de test puis 💾 Enregistrer.`);
      return;
    }
    if (b.dataset.sxPlan !== undefined) {
      const d = box._sx[+b.dataset.sxPlan];
      if (d.type !== 'google' && d.type !== 'apple' && ((d.form && d.form.overlay) || (await sxOverlayCfg()).on)) { await ovPlan(d); return; }
      const p = sxPlanFor(d);
      try { const ag = await getActiveAgent(); p.agent = ag ? { id: ag.id, name: ag.name } : null; } catch (_) { /* agent inconnu */ }
      if (d.missing && d.missing.length) add('err', `⚠ ${d.missing.length} champ(s) obligatoire(s) sans valeur de test (${d.missing.map(f => esc(f.label)).join(', ')}) : renseigne-les dans 📧 avant ▶, sinon l’agent s’arrêtera pour te les demander.`);
      plan = p; renderPlan(p, true);
      add('sys', '📋 Plan construit à partir du formulaire réellement relevé : ▶ exécuter (onglet T2 = boîte yopmail), ✏ modifier ou 🗂 l’ajouter aux scénarios.');
    }
  });
}

/** 🎥 Vidéo de l'exploration : capture de l'onglet partagé, arrêtée à la fin de l'exploration. */
const sxVid = { stream: null, rec: null, chunks: [], blob: null };
/**
 * Flux vidéo de l'onglet testé : capture directe de l'onglet (Chrome, sans fenêtre de choix, suit la navigation),
 * sinon partage d'écran du navigateur (Firefox, ou capture d'onglet refusée).
 */
async function qaTabStream(tabId) {
  let why = '';
  if (tabId && typeof chrome !== 'undefined' && chrome.tabCapture && chrome.tabCapture.getMediaStreamId) {
    try {
      const sid = await new Promise((res, rej) => chrome.tabCapture.getMediaStreamId({ targetTabId: tabId }, (x) => (chrome.runtime.lastError || !x) ? rej(new Error((chrome.runtime.lastError && chrome.runtime.lastError.message) || 'identifiant de capture absent')) : res(x)));
      return { stream: await navigator.mediaDevices.getUserMedia({ audio: false, video: { mandatory: { chromeMediaSource: 'tab', chromeMediaSourceId: sid, maxFrameRate: 8 } } }), how: 'onglet' };
    } catch (e) { why = e.message; }
  }
  try { return { stream: await navigator.mediaDevices.getDisplayMedia({ video: { displaySurface: 'browser', frameRate: 8 }, audio: false, selfBrowserSurface: 'exclude' }), how: 'partage' }; }
  catch (e) { throw new Error((why ? 'capture d’onglet : ' + why + ' ; ' : '') + 'partage d’écran : ' + e.message); }
}
async function sxVideoStart(onLog, tabId) {
  try {
    const got = await qaTabStream(tabId); sxVid.stream = got.stream;
    sxVid.chunks = []; sxVid.blob = null;
    sxVid.rec = new MediaRecorder(sxVid.stream, { mimeType: MediaRecorder.isTypeSupported('video/webm;codecs=vp9') ? 'video/webm;codecs=vp9' : 'video/webm', videoBitsPerSecond: 900000 });
    sxVid.rec.ondataavailable = (e) => { if (e.data.size) sxVid.chunks.push(e.data); };
    sxVid.rec.start(1000); onLog('🎥 Capture vidéo démarrée (' + (got.how === 'onglet' ? 'onglet testé' : 'partage d’écran') + ')');
  } catch (e) { sxVid.stream = null; sxVid.rec = null; onLog('🎥 Vidéo non enregistrée (' + e.message + ') — l’exploration continue sans vidéo.'); }
}
async function sxVideoStop() {
  if (!sxVid.rec) return;
  await new Promise(res => { sxVid.rec.onstop = res; try { sxVid.rec.stop(); } catch (_) { res(); } });
  if (sxVid.stream) sxVid.stream.getTracks().forEach(t => t.stop());
  sxVid.blob = sxVid.chunks.length ? new Blob(sxVid.chunks, { type: 'video/webm' }) : null; sxVid.rec = null; sxVid.stream = null;
}

// ---------- 🪟 Création de compte dans un overlay en plusieurs écrans ----------
const SX_OV_DEFAULT = 'E-mail, Mot de passe\nNom, Prénom, Date de naissance\nCarte de fidélité';
async function sxOverlayCfg() { try { const { sxOverlay } = await chrome.storage.local.get('sxOverlay'); return { on: false, screens: SX_OV_DEFAULT, opener: '', ...(sxOverlay || {}) }; } catch (_) { return { on: false, screens: SX_OV_DEFAULT, opener: '' }; } }
/** Écrans de l'overlay : lignes « champ, champ » → [[{label, key, var}]] (variables de création, rien d'inventé). */
function sxOverlayScreens(text) {
  return String(text || SX_OV_DEFAULT).split(/\n+/).map(l => l.split(/[,;]+/).map(x => x.trim()).filter(Boolean)).filter(l => l.length)
    .map(l => l.map(label => { const low = label.toLowerCase(); const type = /mot de passe|password/.test(low) ? 'password' : /e-?mail|courriel/.test(low) ? 'email' : 'text';
      const v = sxFieldVar({ label, name: '', id: '', autocomplete: '', type }); return { label, type, ...v }; }));
}
/**
 * Plan « overlay » : ouvrir l'overlay, remplir chaque écran puis « Continuer », jusqu'à la validation.
 * Écran 1 relevé par l'exploration s'il existe (champs réels) ; écrans suivants d'après la description de la testeuse.
 */
function sxOverlayPlan(o) {
  const { url, type = 'client', screens, opener, rows = [], firstFields = null } = o;
  const S = (action, expected, extra = {}) => ({ action, expected, src: action, srcExpected: expected, site: null, squad: null, hint: '', figma: null, tab: 'T1', ...extra });
  const ty = type === 'pro' ? 'pro' : 'client';
  const has = (key) => rows.some(r => r.name === key && r.value !== '' && (r.types || []).includes(ty));
  const scr = screens.map(x => x.slice());
  if (firstFields && firstFields.length) scr[0] = firstFields.filter(f => f.type !== 'checkbox' || /cgu|condition|accept/i.test(f.label)).map(f => ({ label: f.label, type: f.type, ...sxFieldVar(f) }));
  const names = scr.map(l => l.map(f => f.label).join(', '));
  const steps = [S(`Ouvrir ${url}`, 'La page du site s’affiche', { tabUrl: url }),
    S(`Cliquer sur « ${opener || 'Créer un compte'} » (ouvre la fenêtre superposée de création de compte)`, `L’overlay de création de compte s’ouvre sur l’écran 1 (${names[0] || 'identifiants'})`)];
  const missing = [];
  scr.forEach((line, k) => {
    line.forEach(f => {
      if (f.key === 'carte_fidelite') { steps.push(has('carte_fidelite') ? S('Saisir « {{data.creation_carte_fidelite}} » dans « ' + f.label + ' » (dans l’overlay)', 'Le numéro de carte est accepté') : S(`Écran « ${f.label} » : choisir l’option sans carte (ex. « Je n’ai pas de carte », « Plus tard », « Passer ») — aucun numéro de carte n’est inventé`, 'L’écran de la carte de fidélité est passé')); return; }
      if (f.type === 'checkbox') { steps.push(S(`Cocher « ${f.label} »`, 'La case est cochée')); return; }
      if (f.var && /\{\{data\./.test(f.var) && !has(f.key)) missing.push(f.label);
      steps.push(S(`Saisir « ${f.var || '{{data.creation_' + f.key + '}}'} » dans « ${f.label} » (dans l’overlay)${f.confirm ? ' (confirmation)' : ''}`, 'Le champ est rempli sans erreur'));
    });
    const last = k === scr.length - 1;
    steps.push(S(last ? 'Cocher les CGU si demandées (offres commerciales décochées), puis cliquer sur le bouton de validation de l’overlay (« Créer mon compte », « Valider »)' : 'Cliquer sur « Continuer » (ou « Suivant ») dans l’overlay',
      last ? 'Un message confirme la création ou demande de valider l’e-mail' : `L’écran ${k + 2} de l’overlay s’affiche (${names[k + 1]})`));
  });
  steps.push(S('Passer sur l’onglet T2 (boîte yopmail)', 'La boîte {{yopmail.inbox}} est affichée', { tab: 'T2', tabUrl: '{{yopmail.inbox}}', tabSwitch: true }));
  steps.push(S('Ouvrir le dernier e-mail reçu du site et cliquer sur son lien de confirmation (s’il y en a un)', 'Le compte est confirmé', { tab: 'T2', tabUrl: '{{yopmail.inbox}}' }));
  steps.push(S('Passer sur l’onglet T1', 'L’onglet du site est affiché', { tabSwitch: true }));
  steps.push(S('Se connecter avec {{yopmail.email}} / {{yopmail.password}} et vérifier l’espace connecté', 'L’espace client est accessible'));
  const hint = `Création de compte dans une FENÊTRE SUPERPOSÉE (overlay), pas sur une page de formulaire : ${scr.length} écran(s) — ${names.map((n, i) => `écran ${i + 1} : ${n}`).join(' ; ')}. Reste dans l’overlay (ne cherche pas d’autre page), remplis l’écran affiché puis « Continuer » et attends l’écran suivant. Ne ferme pas l’overlay. Aucune valeur inventée.` + (missing.length ? ` À RENSEIGNER dans les données de création : ${missing.join(', ')}.` : '');
  return { plan: { title: `Création de compte ${ty === 'pro' ? 'professionnel' : 'particulier'} (overlay ${scr.length} écran(s))`, preconditions: `Recette uniquement · création en overlay · ${url}`, startUrl: url, steps, vars: {}, hints: [hint], multiTab: true, overlay: true }, missing };
}
