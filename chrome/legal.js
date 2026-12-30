// ⚖️ Audit juridique des sites e-commerce — même principe que l'audit d'accessibilité (Options → ⚖️ Juridique e-commerce) :
// référentiel coché, mode automatique pendant l'exécution, constats avec preuve visible.
// Lecture seule : le texte et les éléments visibles de la page sont envoyés au modèle d'IA configuré.
// Ce n'est PAS un avis juridique : les références sont à faire valider par l'équipe juridique.

const LEGAL_REFS = [
  ['mentions', 'Mentions légales (LCEN art. 6-III)', 'éditeur identifié (raison sociale, siège, SIREN/RCS, capital), directeur de publication, hébergeur, contact'],
  ['cgv', 'Conditions générales de vente (C. consom. L111-1, L221-5)', 'CGV accessibles avant la commande : prix, modalités de paiement et de livraison, délais'],
  ['precontrat', 'Informations précontractuelles (C. consom. L111-1, L221-5)', 'caractéristiques essentielles, prix TTC et frais, identité du vendeur, garantie légale de conformité'],
  ['retractation', 'Droit de rétractation (C. consom. L221-18 et s.)', 'délai de 14 jours, mention ou formulaire de rétractation, information visible avant la commande'],
  ['paiement', 'Bouton de commande (C. consom. L221-14)', 'mention explicite d’obligation de paiement sur le bouton final (ex. « Commander avec obligation de paiement »)'],
  ['prix', 'Prix et promotions (C. consom. L112-1 et s.)', 'prix TTC, prix de référence pour les réductions, prix au kilo ou au litre si applicable'],
  ['cookies', 'Cookies et traceurs (CNIL, art. 82 loi Informatique et Libertés)', 'consentement préalable, refus aussi simple que l’acceptation, pas de case pré-cochée'],
  ['rgpd', 'Données personnelles (RGPD art. 13)', 'finalités, bases légales, durée de conservation, droits, contact du délégué, lien vers la politique de confidentialité'],
  ['mediation', 'Médiation de la consommation (C. consom. L612-1)', 'médiateur identifié et lien accessible aux consommateurs'],
  ['avis', 'Avis et allégations (C. consom. L121-1 et s.)', 'avis publiés et vérifiés, allégations commerciales (« écologique », « meilleur prix ») justifiées']
];
const LEGAL_DEFAULTS = { enabled: true, refs: LEGAL_REFS.map(r => r[0]), minGravite: 'Majeure', auto: 'off', custom: '' };
const LEGAL_GRAV = ['Mineure', 'Majeure', 'Critique'];

const LEGAL_SYSTEM = `Tu es un assistant d'audit juridique e-commerce pour une équipe de recette. Tu analyses le contenu visible d'une page (textes, liens, boutons, formulaires, prix) et tu signales les écarts aux règles du référentiel coché.
Règles impératives :
- Ne conclus à un écart que sur une preuve visible dans les données fournies ; cite-la mot pour mot dans « preuve ».
- Si l'information peut se trouver ailleurs (CGV ou politique de cookies derrière un lien, bannière non visible), écris-la dans « a_verifier » au lieu de conclure.
- N'invente jamais un texte de page ni une règle absente du référentiel.
- Gravité : Critique = absence de mentions légales, d'information précontractuelle, de mention d'obligation de paiement, ou pratique trompeuse ; Majeure = information incomplète ou difficile d'accès ; Mineure = détail de forme.
Réponds uniquement en JSON, sans texte autour :
{"findings":[{"regle":"…","gravite":"Critique|Majeure|Mineure","constat":"…","preuve":"…","recommandation":"…"}],"a_verifier":["…"]}
Aucun écart constaté : findings vide.`;

async function getLegalConfig() {
  const { legalCfg = {} } = await chrome.storage.local.get('legalCfg');
  return { ...LEGAL_DEFAULTS, ...legalCfg };
}

/** Exécuté dans la page : extrait uniquement ce qui est visible (lecture seule). */
function legalExtract() {
  const txt = ((document.body && document.body.innerText) || '').replace(/\s+/g, ' ').trim().slice(0, 12000);
  const links = [...document.querySelectorAll('a[href]')].map(a => ({ t: (a.innerText || a.getAttribute('aria-label') || '').trim().slice(0, 80), h: a.href })).filter(l => l.t).slice(0, 200);
  const forms = [...document.querySelectorAll('form')].slice(0, 10).map(f => ({ action: f.getAttribute('action') || '', champs: [...f.querySelectorAll('input,select,textarea')].slice(0, 20).map(i => (i.name || i.id || i.type) + (i.required ? '*' : '')) }));
  const checkboxes = [...document.querySelectorAll('input[type=checkbox]')].slice(0, 30).map(c => ({ coche: c.checked, libelle: ((c.labels && c.labels[0] && c.labels[0].innerText) || c.name || '').trim().slice(0, 120) }));
  const buttons = [...document.querySelectorAll('button, [role=button], input[type=submit]')].map(b => (b.innerText || b.value || '').trim()).filter(Boolean).slice(0, 80);
  const prices = (txt.match(/\b\d+[.,]\d{2}\s?€/g) || []).slice(0, 30);
  const barre = [...document.querySelectorAll('s, del, [class*=barre], [class*=strike], [class*=old-price], [class*=was]')].map(e => (e.innerText || '').trim()).filter(Boolean).slice(0, 15);
  const cookieBanner = /cookie|consentement|accepter|refuser|tout accepter/i.test(txt) ? 'termes cookies/consentement visibles' : 'aucun terme cookies/consentement visible';
  return { url: location.href, title: document.title, text: txt, links, forms, checkboxes, buttons, prices, barre, cookieBanner };
}

/** Lance l’audit sur un onglet. Renvoie { url, refs, findings, manual }. */
async function runLegalAudit(tabId, cfgIn) {
  const cfg = cfgIn || await getLegalConfig();
  const [injected] = await chrome.scripting.executeScript({ target: { tabId }, func: legalExtract });
  const page = (injected && injected.result) || null;
  if (!page) throw new Error('Page illisible (onglet protégé ou fermé).');
  const refs = cfg.testRule ? [] : LEGAL_REFS.filter(r => cfg.refs.includes(r[0]));
  if (!refs.length && !cfg.testRule && !String(cfg.custom || '').trim()) throw new Error('Aucun point du référentiel juridique n’est coché (⚖️ → Référentiel contrôlé, ou Options → ⚖️ Juridique e-commerce).');
  const scope = cfg.testRule
    ? `RÈGLE À TESTER (uniquement celle-ci, ignore tout autre point) :\n${cfg.testRule}${cfg.testRef ? '\nRéférence : ' + cfg.testRef : ''}`
    : `Référentiel coché :\n${refs.map(r => `- ${r[1]} : ${r[2]}`).join('\n')}${cfg.custom ? '\nRègles ajoutées par l’équipe juridique :\n' + cfg.custom : ''}`;
  const user = `Page : ${page.url}
Titre : ${page.title}
${scope}

TEXTE VISIBLE (tronqué) :
${page.text}

LIENS :
${page.links.map(l => l.t + ' → ' + l.h).join('\n')}

BOUTONS : ${page.buttons.join(' | ')}
FORMULAIRES : ${JSON.stringify(page.forms)}
CASES À COCHER : ${JSON.stringify(page.checkboxes)}
PRIX : ${page.prices.join(' ; ') || '(aucun)'}
PRIX BARRÉS : ${page.barre.join(' ; ') || '(aucun)'}
COOKIES : ${page.cookieBanner}`;
  const system = (typeof getPrompt === 'function' && await getPrompt('legal')) || LEGAL_SYSTEM;
  const raw = await callLLM(system, [{ role: 'user', content: user }], { maxTokens: 2000, role: 'legal' });
  let parsed = {};
  try { parsed = parseJSON(raw) || {}; } catch (_) { parsed = {}; }
  const min = cfg.testRule ? 0 : LEGAL_GRAV.indexOf(cfg.minGravite);
  const findings = (Array.isArray(parsed.findings) ? parsed.findings : []).filter(f => f && f.constat)
    .filter(f => LEGAL_GRAV.indexOf(f.gravite) >= Math.max(0, min));
  return { url: page.url, refs: cfg.testRule ? [cfg.testRule] : refs.map(r => r[1]), findings, manual: Array.isArray(parsed.a_verifier) ? parsed.a_verifier : [] };
}

const legalEsc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
/** Rendu HTML d’un résultat d’audit juridique (panneau latéral et Options). */
function legalResultHtml(res) {
  window.__rhLast = { ...(window.__rhLast || {}), legal: res };
  const rows = res.findings.map(f => `<tr><td><b>${legalEsc(f.gravite)}</b></td><td>${legalEsc(f.regle)}</td><td>${legalEsc(f.constat)}<div class="meta">Preuve : « ${legalEsc(f.preuve)} »</div></td><td>${legalEsc(f.recommandation)}</td></tr>`).join('');
  return `<h3>⚖️ Audit juridique <span class="meta">${legalEsc(res.url)}</span></h3>
    <div class="meta">Référentiel : ${legalEsc(res.refs.join(' · '))}</div>
    ${res.findings.length
      ? `<table class="res"><tr><th>Gravité</th><th>Règle</th><th>Constat et preuve</th><th>Recommandation</th></tr>${rows}</table>`
      : '<div class="meta">Aucun écart constaté sur les éléments visibles.</div>'}
    ${res.manual.length ? `<div class="meta">À vérifier à la main : ${res.manual.map(legalEsc).join(' ; ')}</div>` : ''}
    <div class="meta">Aide à la recette, pas un avis juridique : à faire valider par l’équipe juridique.</div>
    <div class="acts"><button data-rh="legal">🌐 Rapport d’exécution (HTML)</button><button data-rh="legal-loc" title="Même rapport avec lien vers la localisation du constat, critères liés et preuve">📄 Rapport avec localisation</button><button data-rh="legal-ano">⬇ Anomalies HTML</button></div>`;
}

// ---------- Agent juridique (bandeau) : IHM + audit IA + défauts QA-ALM ----------
const LEGAL_SEV = { Critique: 'Bloquante', Majeure: 'Majeure', Mineure: 'Mineure' };
const LEGAL_IHM_GRAV = { mentions: 'Critique', cgv: 'Critique', paiement: 'Critique' };

/** Défauts à créer à partir de l’audit IA et des points IHM en écart, filtrés par la gravité minimale. */
function legalDefectsFrom(audit, ihm, cfg) {
  const min = Math.max(0, LEGAL_GRAV.indexOf(cfg.minGravite));
  const url = (audit && audit.url) || ihm.url;
  const desc = (regle, constat, preuve, reco) => `Page : ${url}\nRègle : ${regle}\nConstat : ${constat}\nPreuve : ${preuve}\nRecommandation : ${reco}\nSource : agent juridique (aide à la recette, à valider par l’équipe juridique)`;
  const list = [];
  for (const f of (audit ? audit.findings : [])) list.push({ titre: `[Juridique] ${f.regle}`, sev: LEGAL_SEV[f.gravite] || 'Majeure', desc: desc(f.regle, f.constat, f.preuve, f.recommandation) });
  for (const c of ihm.checks.filter(c => c.statut === 'ko')) {
    const g = LEGAL_IHM_GRAV[c.id] || 'Majeure';
    if (LEGAL_GRAV.indexOf(g) < min) continue;
    list.push({ titre: `[Juridique] ${c.regle}`, sev: LEGAL_SEV[g], desc: desc(c.regle, 'Élément absent ou non conforme sur la page', c.preuve, 'Rendre l’élément visible et conforme') });
  }
  return list.filter((d, i, a) => a.findIndex(x => x.titre === d.titre) === i);
}

/** Crée les défauts dans QA-ALM (Anomalies) ; ignore ceux déjà créés pour cette même page. */
async function legalCreateDefects(list, url) {
  const { almProject } = await chrome.storage.local.get('almProject');
  const P = almProject || { folders: [], reqs: [], cases: [], sets: [], runs: [], defects: [] };
  P.defects = P.defects || [];
  const out = [];
  for (const d of list) {
    const dup = P.defects.find(x => x.title === d.titre && String(x.desc || '').includes(url));
    if (dup) { out.push({ id: dup.id, titre: d.titre, sev: dup.sev, dup: true }); continue; }
    const n = Math.max(0, ...P.defects.map(x => parseInt(String(x.id).replace(/\D/g, ''), 10) || 0)) + 1;
    const id = 'ANO-' + String(n).padStart(3, '0');
    P.defects.push({ id, title: d.titre, sev: d.sev, status: 'Ouverte', caseId: '', jira: '', desc: d.desc, date: new Date().toLocaleDateString((self.qaLoc ? self.qaLoc() : 'fr-FR')) });
    out.push({ id, titre: d.titre, sev: d.sev, dup: false });
  }
  if (out.some(o => !o.dup)) await chrome.storage.local.set({ almProject: P });
  return out;
}

/** Rendu du résultat de l’agent : audit IA (ou erreur), contrôle IHM et défauts PROPOSÉS (rien n’est créé sans approbation). */
function legalAgentHtml({ audit, ihm, auditErr, proposed }) {
  const rows = proposed.map((d, i) => `<tr><td><input type="checkbox" data-lg-pick="${i}" checked style="width:auto"></td><td>${legalEsc(d.sev)}</td><td>${legalEsc(d.titre)}</td></tr>`).join('');
  const defects = proposed.length
    ? `<table class="res"><tr><th>Créer</th><th>Gravité</th><th>Défaut proposé</th></tr>${rows}</table>
       <div class="acts"><button class="primary" data-lg="create">✅ Approuver : créer les défauts cochés dans QA-ALM</button></div>`
    : '<div class="meta">Aucun défaut proposé 🎉</div>';
  return `${audit ? legalResultHtml(audit) : `<div class="meta">Audit IA non effectué : ${legalEsc(auditErr)}</div>`}
    ${legalIhmHtml(ihm)}
    <h3>🐞 Défauts proposés</h3>${defects}
    <div class="meta">Rien n’est créé sans ton approbation. Les défauts approuvés vont dans QA-ALM (Anomalies, statut « Ouverte »).</div>
    <div class="acts"><button data-lg="alm">📂 Ouvrir QA-ALM</button></div>`;
}

// ---------- Onglet « Juridique » du panneau : contrôle IHM déterministe (sans IA) ----------
const LEGAL_IHM_REF = { mentions: 'mentions', cgv: 'cgv', rgpd: 'rgpd', mediation: 'mediation', retractation: 'retractation', paiement: 'paiement', cookies: 'cookies', prix: 'prix', reduction: 'prix' };

/** Exécuté dans la page : vérifie la présence des éléments juridiques visibles (lecture seule, sans IA). */
function legalIhmExtract() {
  const norm = (s) => String(s || '').replace(/\s+/g, ' ').trim();
  const visible = (el) => { const r = el.getBoundingClientRect(); const st = getComputedStyle(el); return r.width > 0 && r.height > 0 && st.visibility !== 'hidden' && st.display !== 'none'; };
  const links = [...document.querySelectorAll('a[href]')].filter(visible).map(a => ({ t: norm(a.innerText || a.getAttribute('aria-label') || ''), h: a.href }));
  const controls = [...document.querySelectorAll('button, [role=button], input[type=submit], input[type=button], a[href]')].filter(visible)
    .map(b => norm(b.innerText || b.value || b.getAttribute('aria-label') || '')).filter(Boolean);
  const text = norm(document.body ? document.body.innerText : '').slice(0, 20000);
  const checks = [];
  const linkCheck = (id, regle, re) => {
    const l = links.find(x => re.test(x.t));
    checks.push({ id, regle, statut: l ? 'ok' : 'ko', preuve: l ? `lien « ${l.t} »` : 'aucun lien visible correspondant' });
  };
  linkCheck('mentions', 'Mentions légales (lien visible)', /mentions? l[ée]gales?/i);
  linkCheck('cgv', 'Conditions générales de vente (lien visible)', /conditions g[ée]n[ée]rales|\bCGV\b/i);
  linkCheck('rgpd', 'Politique de confidentialité / données personnelles', /confidentialit|donn[ée]es personnelles|\bRGPD\b|vie priv[ée]e/i);
  linkCheck('mediation', 'Médiation de la consommation (lien visible)', /m[ée]diat(eur|ion)/i);
  const retr = links.find(x => /r[ée]tractation/i.test(x.t));
  if (retr) checks.push({ id: 'retractation', regle: 'Droit de rétractation', statut: 'ok', preuve: `lien « ${retr.t} »` });
  else if (/r[ée]tractation|14 jours/i.test(text)) checks.push({ id: 'retractation', regle: 'Droit de rétractation', statut: 'ok', preuve: 'mention présente dans le texte de la page' });
  else checks.push({ id: 'retractation', regle: 'Droit de rétractation', statut: 'a_verifier', preuve: 'non visible sur cette page (peut figurer dans les CGV ou la fiche de commande)' });
  const orderRe = /commander|payer|finaliser|passer (la )?commande|valider (la )?commande|confirmer (la )?commande/i;
  const orderBtns = controls.filter(t => orderRe.test(t));
  if (!orderBtns.length) checks.push({ id: 'paiement', regle: 'Bouton de commande : obligation de paiement', statut: 'a_verifier', preuve: 'aucun bouton de commande visible sur cette page' });
  else {
    const okBtn = orderBtns.find(t => /obligation de paiement/i.test(t));
    checks.push({ id: 'paiement', regle: 'Bouton de commande : obligation de paiement', statut: okBtn ? 'ok' : 'ko', preuve: okBtn ? `bouton « ${okBtn} »` : `bouton « ${orderBtns[0]} » sans mention d’obligation de paiement` });
  }
  const acceptBtn = controls.find(t => /tout accepter|accepter (tous|les)|^accepter/i.test(t));
  const refuseBtn = controls.find(t => /tout refuser|refuser (tous|les)|^refuser|rejeter/i.test(t));
  if (!acceptBtn && !refuseBtn) checks.push({ id: 'cookies', regle: 'Bannière cookies : refus aussi simple que l’acceptation', statut: 'a_verifier', preuve: 'aucune bannière de consentement visible (déjà traitée, ou hors écran)' });
  else if (acceptBtn && !refuseBtn) checks.push({ id: 'cookies', regle: 'Bannière cookies : refus aussi simple que l’acceptation', statut: 'ko', preuve: `« ${acceptBtn} » sans bouton de refus visible` });
  else checks.push({ id: 'cookies', regle: 'Bannière cookies : refus aussi simple que l’acceptation', statut: 'ok', preuve: `« ${acceptBtn || '—'} » et « ${refuseBtn || '—'} » visibles` });
  const prices = text.match(/\b\d+[.,]\d{2}\s?€/g) || [];
  if (!prices.length) checks.push({ id: 'prix', regle: 'Prix TTC', statut: 'a_verifier', preuve: 'aucun prix visible sur cette page' });
  else {
    const ttc = /TTC/.test(text);
    checks.push({ id: 'prix', regle: 'Prix TTC', statut: ttc ? 'ok' : 'a_verifier', preuve: `${prices.length} prix (ex. ${prices[0]})` + (ttc ? ' · mention TTC présente' : ' · mention TTC non détectée') });
  }
  const barre = [...document.querySelectorAll('s, del, [class*=barre], [class*=strike], [class*=old-price], [class*=was]')].filter(visible).map(e => norm(e.innerText)).filter(Boolean);
  if (barre.length) {
    const ref = /prix (de r[ée]f[ée]rence|le plus bas|initial|avant)|avant/i.test(text);
    checks.push({ id: 'reduction', regle: 'Prix de référence des réductions', statut: ref ? 'ok' : 'a_verifier', preuve: `${barre.length} prix barré(s) (ex. ${barre[0]})` + (ref ? ' · référence mentionnée' : ' · référence non détectée') });
  }
  return { url: location.href, title: document.title, checks };
}

/** Lance le contrôle IHM sur un onglet et ne garde que les points du référentiel coché. */
async function runLegalIhm(tabId, cfgIn) {
  const cfg = cfgIn || await getLegalConfig();
  const [injected] = await chrome.scripting.executeScript({ target: { tabId }, func: legalIhmExtract });
  const page = (injected && injected.result) || null;
  if (!page) throw new Error('Page illisible (onglet protégé ou fermé).');
  return { url: page.url, checks: page.checks.filter(c => cfg.refs.includes(LEGAL_IHM_REF[c.id])) };
}

/** Rendu HTML du contrôle IHM (panneau latéral). */
function legalIhmHtml(res) {
  const icon = { ok: '✅ Conforme', ko: '❌ Écart', a_verifier: '⚠️ À vérifier' };
  const n = (s) => res.checks.filter(c => c.statut === s).length;
  const rows = res.checks.map(c => `<tr><td>${icon[c.statut] || ''}</td><td>${legalEsc(c.regle)}</td><td>${legalEsc(c.preuve)}</td></tr>`).join('');
  return `<h3>⚖️ Contrôle IHM juridique <span class="meta">${legalEsc(res.url)}</span></h3>
    <div class="meta">${n('ok')} conforme(s) · ${n('ko')} écart(s) · ${n('a_verifier')} à vérifier. Vérification locale des éléments visibles, sans IA.</div>
    ${res.checks.length
      ? `<table class="res"><tr><th>Statut</th><th>Point</th><th>Preuve</th></tr>${rows}</table>`
      : '<div class="meta">Aucun point du référentiel n’est coché (Options → ⚖️ Juridique e-commerce).</div>'}`;
}

// ---------- Options : section « ⚖️ Juridique e-commerce » ----------
function legalUiFromCfg(cfg) {
  const en = document.getElementById('legalEnabled'); if (!en) return;
  en.checked = cfg.enabled !== false;
  document.getElementById('legalMin').value = cfg.minGravite;
  document.getElementById('legalAuto').value = cfg.auto;
  document.getElementById('legalCustom').value = cfg.custom || '';
  document.getElementById('legalRefs').innerHTML = LEGAL_REFS.map(r => `<label style="display:flex;gap:6px;align-items:flex-start;font-weight:400;margin:4px 0"><input type="checkbox" data-legal="${r[0]}" style="width:auto;margin-top:3px" ${cfg.refs.includes(r[0]) ? 'checked' : ''}><span><b>${legalEsc(r[1])}</b><br><small>${legalEsc(r[2])}</small></span></label>`).join('');
}
function legalCfgFromUi() {
  const en = document.getElementById('legalEnabled'); if (!en) return undefined;
  return {
    enabled: en.checked,
    refs: [...document.querySelectorAll('[data-legal]')].filter(c => c.checked).map(c => c.dataset.legal),
    minGravite: document.getElementById('legalMin').value,
    auto: document.getElementById('legalAuto').value,
    custom: document.getElementById('legalCustom').value.trim()
  };
}
async function legalOptionsInit() {
  if (!document.getElementById('legalEnabled')) return;
  legalUiFromCfg(await getLegalConfig());
  renderAbrogationBox();
  document.getElementById('legalRun').onclick = async () => {
    const out = document.getElementById('legalOut');
    out.textContent = 'Audit en cours sur l’onglet de l’agent…';
    try {
      const tab = (typeof getTab === 'function') ? await getTab() : (await chrome.tabs.query({ active: true, lastFocusedWindow: true }))[0]; // 📌 onglet épinglé si l’agent l’est
      if (!tab) throw new Error('Aucun onglet actif.');
      const res = await runLegalAudit(tab.id, legalCfgFromUi());
      out.innerHTML = legalResultHtml(res);
    } catch (e) { out.textContent = '❌ ' + e.message; }
  };
}

// ---------- Abrogations saisies par la testeuse : MAJ des règles (sans toucher au paramétrage saisi dans Options) ----------
// Stockées à part (legalAbrogations) : l’enregistrement des Options ne les écrase jamais.
// Une abrogation reste « en attente » jusqu’à ce que la testeuse la valide (icône 🔄 du panneau latéral).
async function getAbrogations() {
  const { legalAbrogations = [] } = await chrome.storage.local.get('legalAbrogations');
  return Array.isArray(legalAbrogations) ? legalAbrogations : [];
}
async function pendingAbrogations() {
  return (await getAbrogations()).filter(a => !a.applied);
}
async function addAbrogation({ ref = '', precision = '' }) {
  const label = ref ? (LEGAL_REFS.find(r => r[0] === ref) || [ref, ref])[1] : '';
  const texte = String(precision || '').trim().slice(0, 500);
  if (!label && !texte) throw new Error('Indique la règle abrogée (référentiel ou texte libre).');
  const list = await getAbrogations();
  list.push({ id: 'AB-' + Date.now().toString(36), ref: ref || '', label: label || texte, texte: label ? texte : '', at: new Date().toISOString(), applied: false });
  await chrome.storage.local.set({ legalAbrogations: list });
  return list.length;
}
async function removeAbrogation(id) {
  const list = (await getAbrogations()).filter(a => a.id !== id);
  await chrome.storage.local.set({ legalAbrogations: list });
}
/** Applique les abrogations en attente : retire la règle du référentiel contrôlé et l’inscrit comme « ne plus contrôler ». */
async function applyAbrogations() {
  const all = await getAbrogations();
  const pending = all.filter(a => !a.applied);
  if (!pending.length) return { applied: 0 };
  const cfg = await getLegalConfig();
  const removed = new Set(pending.map(a => a.ref).filter(Boolean));
  const refs = cfg.refs.filter(k => !removed.has(k));
  const lines = pending.map(a => `Règle abrogée, ne plus la contrôler (${a.at.slice(0, 10)}) : ${a.label}${a.texte ? ' — ' + a.texte : ''}`);
  const custom = [cfg.custom, ...lines].filter(Boolean).join('\n');
  const { legalCfg = {} } = await chrome.storage.local.get('legalCfg');
  const now = new Date().toISOString();
  const ids = new Set(pending.map(a => a.id));
  await chrome.storage.local.set({
    legalCfg: { ...legalCfg, refs, custom },
    legalAbrogations: all.map(a => ids.has(a.id) ? { ...a, applied: true, appliedAt: now } : a)
  });
  return { applied: pending.length };
}
/** Options : liste des abrogations saisies (en attente / appliquées) et formulaire d’ajout. */
async function renderAbrogationBox() {
  const box = document.getElementById('abrogBox'); if (!box) return;
  const list = await getAbrogations();
  const opts = '<option value="">Règle personnalisée (texte libre)</option>' + LEGAL_REFS.map(r => `<option value="${r[0]}">${legalEsc(r[1])}</option>`).join('');
  const rows = list.length ? list.slice().reverse().map(a => `<div style="display:flex;gap:6px;align-items:flex-start;margin:4px 0;font-size:12px"><span style="flex:1">${a.applied ? '✅ appliquée' : '🔄 en attente'} · ${legalEsc(a.label)}${a.texte ? ' — ' + legalEsc(a.texte) : ''} <small>(${legalEsc((a.at || '').slice(0, 10))})</small></span>${a.applied ? '' : `<button type="button" data-abrog-del="${legalEsc(a.id)}" style="width:auto;margin:0;padding:2px 8px;background:#eee;color:#1d1d1d">Retirer</button>`}</div>`).join('') : '<small>Aucune abrogation saisie.</small>';
  box.innerHTML = `<label for="abrogRef">Règle abrogée</label><select id="abrogRef">${opts}</select>
    <label for="abrogText">Précision (référence, date, texte de l’abrogation)</label><input id="abrogText" type="text" placeholder="Ex. : abrogé par le décret n° … du …">
    <div class="row" style="margin-top:6px"><button id="abrogAdd" type="button" style="background:#7c3aed;width:auto">➕ Signaler l’abrogation</button></div>
    <div id="abrogMsg" style="font-size:12px;margin-top:4px"></div>
    <div style="margin-top:8px">${rows}</div>
    <small>L’abrogation n’est pas appliquée tout de suite : une icône 🔄 apparaît dans le panneau latéral, et la mise à jour se fait après ta validation.</small>`;
  const msg = (t) => { document.getElementById('abrogMsg').textContent = t; };
  document.getElementById('abrogAdd').onclick = async () => {
    try {
      await addAbrogation({ ref: document.getElementById('abrogRef').value, precision: document.getElementById('abrogText').value });
      msg('✅ Abrogation enregistrée : en attente de validation dans le panneau latéral.');
      renderAbrogationBox();
    } catch (e) { msg('❌ ' + e.message); }
  };
  box.querySelectorAll('[data-abrog-del]').forEach(b => b.onclick = async () => { await removeAbrogation(b.dataset.abrogDel); renderAbrogationBox(); });
}
