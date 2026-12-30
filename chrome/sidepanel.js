// Chat QA : langage naturel → plan validé → exécution visible pilotée par l'IA → rapport + export Playwright/Gherkin.
const $ = (id) => document.getElementById(id);
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

const MAX_ACTIONS_PER_STEP = 20;
const MAX_ACTIONS_TOTAL = 250;
/** Clic de validation de commande / paiement : autorisé sans confirmation seulement si la case « 💳 » est cochée pour ce lancement, sur l'environnement de recette verrouillé. */
const PAY_RE = /payer|paiement|r[ée]gler|valider (ma |la |votre )?commande|confirmer (ma |la |votre )?commande|passer (la |ma )?commande|^commander\b/i;
async function payClickAllowed(tab, label) {
  if (!payRunOn || !payRunEnv || !PAY_RE.test(label) || /compte|d[ée]sinscri|supprimer/i.test(label)) return false;
  return !!(tab && tab.url && (await payEnvCheck(tab.url, true)).ok); // hors production uniquement, vérifié à chaque clic
}
/** Autorisation de paiement d'un lancement : l'environnement visé doit être hors production. Renvoie { label, host } ou null (message affiché). */
async function payStartGate(tab, pin) {
  const url = pin && pin.host ? 'https://' + pin.host + '/' : (tab && tab.url) || '';
  const r = url ? await payEnvCheck(url, false) : { ok: false, why: 'aucune page à tester' };
  if (!r.ok) { add('err', '💳 Paiement refusé : ' + r.why + '. Le paiement n’est possible que sur un environnement hors production (Options → Périmètre).'); return null; }
  return { label: (pin && pin.label) || r.label, host: r.host };
}
const SENSITIVE = /payer|paiement|valider (ma |la )?commande|confirmer (ma |la )?commande|passer (la )?commande|supprimer (mon |le )?compte|d[ée]sinscri/i;

let chat = [];        // historique LLM de la phase de conception du plan
let plan = null;      // { title, startUrl, steps:[{action, expected}] }
let run = null;       // état d'exécution courant
let stopFlag = false;
let sessionId = crypto.randomUUID();

// Sessions par onglet : chaque onglet du navigateur garde sa conversation (messages, plan, jeu de cas) ; changer d'onglet bascule
// sur la session de l'onglet, sans rien vider. Seul « ↺ Nouvelle conversation » vide la session de l'onglet affiché.
let msgBox = null;                 // conteneur des messages de la session affichée
const tabSessions = new Map();     // tabId → { box, chat, plan, lastSuite, editor, sessionId }
let curTab = null, pendingTab = null;
function makeSessionBox() { const b = document.createElement('div'); b.className = 'sess'; $('msgs').appendChild(b); return b; }
msgBox = makeSessionBox();

// ---------------- UI ----------------
var linkCtx = null, linkSeq = 0;   // rattachement des résultats à leur module (voir ownerOf / linkedOf)
function add(cls, html, isHtml = false) {
  const d = document.createElement('div');
  d.className = 'm ' + cls;
  // Carte de module ouverte depuis un bouton de l'en-tête : marquée pour n'en garder qu'une par session (voir MOD_SINGLE)
  if (modOpening && /\bcard-in\b/.test(cls) && Date.now() - modOpening.at < 8000) { d.dataset.mod = modOpening.id; modOpening = null; }
  // Rattachement : tout résultat produit après un clic dans un module / une carte lui est lié (supprimé avec lui, voir linkedOf)
  if (linkCtx && Date.now() - linkCtx.at < 1800000 && !/\buser\b/.test(cls)) { d.dataset.owner = linkCtx.owner; if (linkCtx.from) d.dataset.from = linkCtx.from; if (linkCtx.root && !linkCtx.rooted) { d.dataset.root = '1'; linkCtx.rooted = true; } }
  else if (linkCtx && Date.now() - linkCtx.at >= 1800000) linkCtx = null;
  if (isHtml) d.innerHTML = html; else d.textContent = html;
  (msgBox || $('msgs')).appendChild(d);
  if (!(window.__keepScroll && Date.now() < window.__keepScroll)) $('msgs').scrollTop = 1e9;   // après un 📍 ou un lien : on reste sur le bloc d'origine (repere-ui.js)
  return d;
}
// ---------- Un seul exemplaire de chaque module par session ----------
// La session (conversation de l'onglet) garde déjà la page du module : un nouveau clic la réaffiche au lieu d'en ouvrir une autre.
const MOD_SINGLE = { modeE2E: '🔗 E2E', modeBuild: '🧱 Construire', modeTabs: '🪟 Onglets', modeVer: '🔀 Versions', modePerf: '⏱ Performance', yopBtn: '📧 Comptes de test', legalAgent: '⚖️ Juridique', audit: '♿ Audit', trackBtn: '🏷 Tracking', ihmBtn: '🎨 IHM', pageCtlBtn: '🎯 Page', skillBtn: '🎓 Apprentissage', cyberBtn: '🛡 Cyber', mockApiBtn: '🪄 Mock API', exploBtn: '🔭 Exploratoire', autoBtn: '🤖 Automatisation', jtBtn: '🧪 Tickets de test', scoutBtn: '🧭 L’Explorateur', tagsBtn: '📑 Pages testées', mockBtn: '🧪 Mock réseau', anaBtn: '🔬 Analyste', pwBtn: '🎭 Playwright' };
let modOpening = null;
// ---------- Liens module ↔ résultats : fermer / supprimer un bloc retire tout ce qui en dépend ----------
const ownerOf = (card) => {
  if (card.dataset.owner) return card.dataset.owner;
  if (card.dataset.mod) return card.dataset.owner = card.dataset.mod;
  card.dataset.owner = 'c' + Date.now().toString(36) + (++linkSeq); card.dataset.root = '1'; return card.dataset.owner;
};
/** Cartes liées à `card` (même propriétaire) : résultats, tableaux récapitulatifs, éditeurs de rapport, bugs… */
function linkedOf(card) {
  if (!card || !card.isConnected) return [];
  const o = card.dataset.owner || (card.dataset.mod || ''); if (!o) return [];
  const all = [...(card.parentElement || document).querySelectorAll('.m[data-owner]')].filter(x => x !== card && x.dataset.owner === o);
  if (card.dataset.root || card.dataset.mod) return all;   // module / carte racine : tout ce qui en dépend
  // carte dérivée : seulement ses descendants (éditeurs de rapport, bugs… ouverts depuis elle)
  const ids = new Set([card.dataset.bid]); let grew = true; const out = [];
  while (grew) { grew = false; all.forEach(x => { if (!out.includes(x) && ids.has(x.dataset.from)) { out.push(x); if (x.dataset.bid) ids.add(x.dataset.bid); grew = true; } }); }
  return out;
}
document.addEventListener('click', (e) => {
  const t = e.target; if (!t || !t.closest) return;
  if (t.closest('.fold-btn, .res-del, .mod-reset, #resetMods, #foldAll')) return;
  const hb = t.closest('header button');
  if (hb) { linkCtx = hb.id && MOD_SINGLE[hb.id] ? { owner: hb.id, at: Date.now() } : { owner: 'h' + (++linkSeq) + Date.now().toString(36), at: Date.now(), root: true }; return; }
  const c = t.closest('.m'); if (c && t.closest('button, a, summary, [data-a], [role=button]')) { if (!c.dataset.bid) c.dataset.bid = 'b' + (++linkSeq); linkCtx = { owner: ownerOf(c), at: Date.now(), from: c.dataset.bid }; }
}, true);
document.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target && e.target.id === 'input') linkCtx = null; }, true);
document.addEventListener('click', (e) => { if (e.target && e.target.closest && e.target.closest('#send')) linkCtx = null; }, true);
document.addEventListener('click', (e) => {
  const b = e.target.closest && e.target.closest('header button'); if (!b || !MOD_SINGLE[b.id]) return;
  const box = msgBox || $('msgs');
  const ex = box && box.querySelector(`.m[data-mod="${b.id}"]`);
  if (ex) {
    e.stopImmediatePropagation(); e.preventDefault();
    ex.classList.remove('folded'); const fb = ex.querySelector(':scope > .fold-head .fold-btn'); if (fb) fb.setAttribute('aria-expanded', 'true');
    box.appendChild(ex); // ramène la page du module en bas du fil, sous les yeux
    ex.scrollIntoView({ block: 'start' }); ex.classList.add('mod-flash'); setTimeout(() => ex.classList.remove('mod-flash'), 1600);
    const prev = box.querySelector('.m.sys[data-modinfo]'); if (prev) prev.remove();
    const info = add('sys', `ℹ Le module ${MOD_SINGLE[b.id]} est déjà ouvert dans cette session : sa page est réaffichée ci-dessus (une seule page par module, pour limiter les ouvertures). Pour repartir de zéro : 🗑 Supprimer la session sur la page du module (ou 🗑 de l’en-tête pour tous les modules ouverts), puis rouvre-le.`); info.dataset.modinfo = '1';
    return;
  }
  modOpening = { id: b.id, at: Date.now() };
}, true);
/** Modules repliables : chaque carte HTML longue du fil reçoit un bouton Replier / Déplier (y compris quand elle est redessinée). */
/** Icône poubelle rouge (SVG, couleur du texte du bouton) : suppression de session. */
const TRASH_SVG = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="vertical-align:middle"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M6 6l1 14h10l1-14"/><path d="M10 11v6M14 11v6"/></svg>';
function foldify(d) {
  if (!d || d.querySelector(':scope > .fold-head')) return;
  const body = document.createElement('div'); body.className = 'fold-body';
  while (d.firstChild) body.appendChild(d.firstChild);
  const t = body.querySelector('h3,h4,b,strong');
  const title = ((t ? [...t.childNodes].filter(n => !(n.nodeType === 1 && n.tagName === 'BUTTON')).map(n => n.textContent).join('') : body.textContent) || '').trim().replace(/\s+/g, ' ').slice(0, 80) || 'Module';
  const head = document.createElement('div'); head.className = 'fold-head';
  head.innerHTML = '<span class="fold-title"></span><button type="button" class="fold-btn" aria-expanded="true" title="Replier / déplier ce module" aria-label="Replier / déplier ce module"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 6l4.5 4.5L12.5 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></button>';
  head.querySelector('.fold-title').textContent = title;
  if (d.dataset.mod && MOD_SINGLE[d.dataset.mod]) { const rb = document.createElement('button'); rb.type = 'button'; rb.className = 'mod-reset'; rb.title = 'Supprimer la session de ce module : sa page est retirée, saisies et résultats effacés (son bouton rouvre une nouvelle session)'; rb.innerHTML = TRASH_SVG; rb.setAttribute('aria-label', 'Supprimer la session de ce module'); rb.onclick = (ev) => { ev.stopPropagation(); modDelete(d); }; head.insertBefore(rb, head.querySelector('.fold-btn')); }
  else if (!d.dataset.mod) { // 🗑 Résultat d'une action : retiré du fil (rien d'autre n'est effacé)
    const rd = document.createElement('button'); rd.type = 'button'; rd.className = 'res-del'; rd.innerHTML = TRASH_SVG; rd.title = 'Supprimer ce résultat du fil'; rd.setAttribute('aria-label', 'Supprimer ce résultat');
    rd.onclick = async (ev) => { ev.stopPropagation(); await resDelete(d); }; head.insertBefore(rd, head.querySelector('.fold-btn'));
  }
  const set = (open) => { d.classList.toggle('folded', !open); head.querySelector('.fold-btn').setAttribute('aria-expanded', String(open)); if (!open && typeof linkedOf === 'function') linkedOf(d).forEach(x => { x.classList.add('folded'); const fb = x.querySelector(':scope > .fold-head .fold-btn'); if (fb) fb.setAttribute('aria-expanded', 'false'); }); };
  head.querySelector('.fold-btn').onclick = (ev) => { ev.stopPropagation(); set(d.classList.contains('folded')); };
  head.querySelector('.fold-title').onclick = () => { if (d.classList.contains('folded')) set(true); };
  d.append(head, body);
}
const foldCandidate = (d) => d.classList && d.classList.contains('m') && !/\b(user|err|sys)\b/.test(d.className) && d.querySelector('*') && (d.textContent || '').length > 250 && !d.classList.contains('typing');
let foldQueue = new Set();
new MutationObserver((muts) => {
  for (const mu of muts) { const t = mu.target && mu.target.nodeType === 1 ? mu.target : null; const c = t && (t.classList.contains('m') ? t : t.closest('.m')); if (c) foldQueue.add(c); mu.addedNodes.forEach(n => { if (n.nodeType === 1 && n.classList.contains('m')) foldQueue.add(n); }); }
  if (foldQueue.size) queueMicrotask(() => { const q = foldQueue; foldQueue = new Set(); q.forEach(d => { if (foldCandidate(d)) foldify(d); }); });
}).observe($('msgs'), { childList: true, subtree: true });
/** 🗑 Supprime le résultat d'une action (carte du fil) ; refusé pour la carte d'une exécution en cours. */
async function resDelete(card) {
  if (!card || !card.isConnected) return false;
  if (run && (card.querySelector('.step, .qa-stepn') || card.classList.contains('plan'))) { add('err', 'Une exécution est en cours : supprime ce résultat après son arrêt.'); return false; }
  const runAt = card.dataset.runAt || '';
  const ok = typeof panelConfirm === 'function' ? await panelConfirm(runAt ? '🗑 Supprimer cette exécution ?\nLe résultat, l’historique, le dernier run et le point de reprise enregistrés dans l’extension sont effacés (irréversible). Les rapports déjà téléchargés sur ton disque restent à supprimer à la main.' : '🗑 Supprimer ce résultat du fil ?\nLes données enregistrées (QA-ALM, rapports téléchargés) ne sont pas effacées.', { ok: 'Supprimer', cancel: 'Annuler' }) : true;
  if (!ok) return false;
  if (runAt) { const o = await purgeRunData(runAt, card.dataset.runEnd || ''); add('sys', `🗑 Exécution supprimée : ${o.storage} enregistrement(s) effacé(s) de l’extension${o.files ? ' + ' + o.files + ' dossier(s) de résultats' : ''}.`); }
  linkedOf(card).forEach(x => x.remove());
  card.remove(); return true;
}
/** 🗑 Supprime la session d'un module : nettoyage propre au module, page retirée du fil (son bouton rouvre une session neuve). */
async function modDelete(card, quiet) {
  const id = card && card.dataset.mod; if (!id || !MOD_SINGLE[id]) return false;
  if (run) { if (!quiet) add('err', 'Une exécution est en cours : supprime la session du module après son arrêt.'); return false; }
  try { if (id === 'trackBtn' && typeof trkResetSession === 'function') await trkResetSession(); if (id === 'pageCtlBtn' && typeof pageLockClear === 'function') await pageLockClear(true); } catch (_) { /* nettoyage best effort */ }
  const box = card.parentElement || document;
  linkedOf(card).forEach(x => x.remove());
  card.remove();
  [...box.querySelectorAll('.m[data-modinfo]')].forEach(x => x.remove());
  if (!quiet) add('sys', `🗑 ${MOD_SINGLE[id]} : session du module supprimée (page, saisies et résultats effacés). Son bouton ouvre une nouvelle session.`);
  return true;
}
/** 🗑 Sessions de tous les modules ouverts : supprimées en une fois. */
async function modDeleteAll() {
  if (run) { add('err', 'Une exécution est en cours : supprime les sessions des modules après son arrêt.'); return; }
  const cards = [...(msgBox || $('msgs')).querySelectorAll('.m[data-mod]')].filter(c => MOD_SINGLE[c.dataset.mod]);
  if (!cards.length) { add('sys', 'ℹ Aucun module ouvert dans cette session.'); return; }
  const names = cards.map(c => MOD_SINGLE[c.dataset.mod]);
  for (const c of cards) await modDelete(c, true);
  add('sys', `🗑 ${cards.length} session(s) de module supprimée(s) : ${names.join(', ')}.`);
}
if ($('resetMods')) { $('resetMods').innerHTML = TRASH_SVG; $('resetMods').style.color = '#dc2626'; $('resetMods').onclick = () => modDeleteAll(); }
$('foldAll').onclick = () => {
  const cards = [...document.querySelectorAll('#msgs .sess:not([hidden]) .m .fold-head, #msgs > .m .fold-head')].map(h => h.parentElement);
  const anyOpen = cards.some(c => !c.classList.contains('folded'));
  cards.forEach(c => { c.classList.toggle('folded', anyOpen); });
  $('foldAll').textContent = anyOpen ? '⊞' : '⊟';
};
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/** Plan de test → texte envoyé à la conception des cas. */
function planAsTestText(p) {
  return `Transforme ce plan de test en cas de test (méthode ISTQB, cas crédibles et exécutables par l'agent) :\nTitre : ${p.title}${p.jiraKey ? '\nTicket : ' + p.jiraKey : ''}${p.preconditions ? '\nPréconditions : ' + p.preconditions : ''}\nÉtapes :\n${p.steps.map((st, i) => `${i + 1}. ${st.action} → attendu : ${st.expected}`).join('\n')}`;
}
function renderPlan(p, withActions = true) {
  const el = add('plan', `
    <h3>📋 ${esc(p.title)}</h3>
    ${p.jiraKey ? `<div style="margin-bottom:4px">🎫 Ticket : <b>${esc(p.jiraKey)}</b></div>` : ''}
    ${p.preconditions ? `<div style="color:#6b6b6b;margin-bottom:6px">Préconditions : ${esc(p.preconditions)}</div>` : ''}
    ${p.hints && p.hints.length ? `<details style="margin-bottom:6px"><summary>💡 ${p.hints.length} conseil(s) tirés des exécutions passées</summary><ul style="margin:4px 0;padding-left:18px">${p.hints.map(h => `<li>${esc(h)}</li>`).join('')}</ul></details>` : ''}
    <div class="pg"><div class="pgbar"><i></i></div><span class="pgtxt">0/${p.steps.length} étape(s)</span></div>
    <ol class="steps">${p.steps.map(planStepLi).join('')}</ol>
    ${withActions ? `<div class="acts"><button class="primary" data-a="run">▶ Valider et exécuter</button><button data-a="edit" title="Modifier le titre, les préconditions et les étapes avant exécution ou création des cas">✏ Modifier le plan</button><button data-a="cases" title="Transforme ce plan en cas de test (méthode ISTQB) dans l’éditeur">🧪 Générer les cas de test</button><button data-a="gherkin">Gherkin</button><button data-a="scn" title="Valide ce plan et l’ajoute à la liste des scénarios enregistrés (sans l’exécuter)">🗂 Valider et ajouter aux scénarios</button></div>
    <div style="color:#6b6b6b;font-size:11.5px;margin-top:6px">Pour modifier le plan : ✏ Modifier le plan (étapes, attendus, ordre), ou écris ta correction dans le chat.</div>` : ''}`, true);
  el.querySelector('[data-a=run]')?.addEventListener('click', () => execute(p, el));
  el.querySelector('[data-a=gherkin]')?.addEventListener('click', () => download(toGherkin(p), slug(p.title) + '.feature'));
  el.querySelector('[data-a=scn]')?.addEventListener('click', () => scenarioAddForm(el, p, null));
  el.querySelector('[data-a=edit]')?.addEventListener('click', () => openPlanEditor(p, el));
  if (withActions) renderMissingData(p, el);
  el.querySelector('[data-a=cases]')?.addEventListener('click', () => { setMode('tc'); onSendTestCases(planAsTestText(p)); });
  return el;
}

// ---------------- Mode libre : compréhension de la demande ----------------
const MISSING_RE = /\[\s*(?:À|A) RENSEIGNER\s*:\s*([^\]]+?)\s*\]/gi;
/** Données « [À RENSEIGNER : …] » d'un plan : noms uniques, dans l'ordre d'apparition. */
function planMissingNames(p) {
  const names = [];
  [p.preconditions, ...(p.steps || []).map(s => (s.action || '') + ' ' + (s.expected || ''))].forEach(t => {
    for (const m of String(t || '').matchAll(MISSING_RE)) { const n = m[1].trim(); if (!names.some(x => x.toLowerCase() === n.toLowerCase())) names.push(n); }
  });
  return names;
}
/** Formulaire sous le plan : la testeuse complète les données manquantes ; elles remplacent les emplacements dans les étapes (aucun appel à l'IA). */
function renderMissingData(p, planEl) {
  planEl.querySelector('.miss')?.remove();
  const names = planMissingNames(p);
  if (!names.length) return;
  const box = document.createElement('div');
  box.className = 'miss';
  box.innerHTML = `<div class="sh">✏️ Données à renseigner (${names.length})</div><div class="meta">L’agent ne devine jamais une donnée de test : complète-les ici, elles remplacent les emplacements dans le plan. Laisse vide pour garder « à renseigner ».</div>`
    + names.map((n, i) => `<label>${esc(n)}<input data-miss="${i}" placeholder="${esc(n)}" autocomplete="off"></label>`).join('')
    + `<div class="acts"><button class="primary" data-a="applymiss">✔ Appliquer ces données</button></div>`;
  const ol = planEl.querySelector('ol'); (ol || planEl).after(box);
  box.querySelector('[data-a=applymiss]').onclick = () => {
    const vals = names.map((n, i) => [n, box.querySelector(`[data-miss="${i}"]`).value.trim()]).filter(([, v]) => v);
    if (!vals.length) { add('sys', 'Aucune valeur saisie.'); return; }
    const sub = (t) => String(t || '').replace(MISSING_RE, (m, n) => { const f = vals.find(([k]) => k.toLowerCase() === n.trim().toLowerCase()); return f ? f[1] : m; });
    p.preconditions = sub(p.preconditions);
    p.steps.forEach(st => { st.action = sub(st.action); st.expected = sub(st.expected); if (st.src != null) st.src = sub(st.src); if (st.srcExpected != null) st.srcExpected = sub(st.srcExpected); });
    if (ol) ol.innerHTML = p.steps.map(planStepLi).join('');
    renderMissingData(p, planEl);
    add('sys', `✔ ${vals.length} donnée(s) appliquée(s) au plan`);
  };
}

/** Lecture locale (sans IA) de la demande : intentions et données déjà fournies, jointes au message pour aider l'agent à comprendre. */
function freeAnalyse(text) {
  const t = String(text || '');
  const intents = [];
  if (isAccountCreationText(t)) intents.push('création de compte (identité jetable {{yopmail.email}}, données {{data.creation_*}})');
  if (/\b(se )?connect|connexion|identifi|login/i.test(t) && !/cr[ée]er|inscri/i.test(t)) intents.push('connexion (compte client {{email}} / {{password}})');
  if (/recherch|cherch/i.test(t)) intents.push('recherche produit');
  if (/panier|ajout(er)?|ajoute/i.test(t)) intents.push('panier');
  if (/promo|r[ée]duction|bon d['’]achat/i.test(t)) intents.push('code promo / réduction');
  if (/drive|livraison|retrait|cr[ée]neau|magasin/i.test(t)) intents.push('mode de réception (drive, livraison, retrait)');
  if (/commande|paiement|payer|tunnel/i.test(t)) intents.push('tunnel de commande (s’arrêter avant le paiement)');
  if (/erreur|invalide|refus|n[ée]gatif|incorrect|mauvais/i.test(t)) intents.push('cas négatif (message d’erreur attendu)');
  const provided = [];
  (t.match(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g) || []).forEach(m => provided.push('e-mail ' + m));
  (t.match(/\b\d{5}\b/g) || []).forEach(m => provided.push('code postal ou numéro à 5 chiffres ' + m));
  (t.match(/[«"“]([^»"”]{2,60})[»"”]/g) || []).slice(0, 6).forEach(m => provided.push('texte entre guillemets ' + m));
  (t.match(/\b\d+\s*(produits?|articles?|fois|unit[ée]s?)/gi) || []).forEach(m => provided.push('quantité ' + m));
  return { intents, provided, line: (intents.length || provided.length) ? `[Lecture locale de la demande — intention(s) : ${intents.join(' ; ') || 'non déterminée'}${provided.length ? ' ; données écrites par la testeuse : ' + provided.join(', ') : ''}]` : '' };
}

/** Bloc « Ce que j'ai compris » : objectif, données (origine), hypothèses, questions — avant le plan. */
function renderComprehension(c) {
  if (!c || typeof c !== 'object') return null;
  const donnees = Array.isArray(c.donnees) ? c.donnees : [];
  const lst = (a) => Array.isArray(a) ? a.filter(Boolean) : [];
  if (!c.objectif && !donnees.length && !lst(c.hypotheses).length && !lst(c.questions).length) return null;
  const OR = { 'fournie': '✍️ fournie', 'générée': '⚙️ générée', 'generee': '⚙️ générée', 'compte': '👤 compte de test', 'à renseigner': '❓ à renseigner', 'a renseigner': '❓ à renseigner' };
  return add('plan understood', `<h3>🧠 Ce que j’ai compris</h3>
    ${c.objectif ? `<div><b>Objectif :</b> ${esc(c.objectif)}</div>` : ''}
    ${c.parcours ? `<div class="meta">${esc(c.parcours)}</div>` : ''}
    ${donnees.length ? `<div class="sh">Données du test</div><div class="tblwrap"><table class="ihm"><thead><tr><th>Donnée</th><th>Valeur</th><th>Origine</th></tr></thead><tbody>${donnees.map(d => `<tr><td>${esc(d.nom)}</td><td>${esc(d.valeur || '—')}</td><td>${esc(OR[String(d.origine || '').toLowerCase()] || d.origine || '')}</td></tr>`).join('')}</tbody></table></div>` : ''}
    ${lst(c.hypotheses).length ? `<div class="sh">Hypothèses faites</div><ul class="meta-list">${lst(c.hypotheses).map(h => `<li>${esc(h)}</li>`).join('')}</ul><div class="meta">Une hypothèse est fausse ? Écris-le dans le chat : le plan sera corrigé.</div>` : ''}
    ${lst(c.questions).length ? `<div class="sh">Questions</div><ul class="meta-list">${lst(c.questions).map(h => `<li>${esc(h)}</li>`).join('')}</ul>` : ''}`, true);
}

function setBusy(b) {
  $('send').disabled = b;
  $('stop').hidden = !b;
}

async function refreshAgentSelect() {
  const cfg = await getAgentsConfig();
  const sel = $('agentSel');
  const orch = cfg.agents.filter(a => a.kind === 'orchestrator'), sq = cfg.agents.filter(a => a.kind !== 'orchestrator');
  sel.innerHTML = (orch.length ? `<optgroup label="Orchestrateur">${orch.map(a => `<option value="${esc(a.id)}">${esc(a.icon)} ${esc(a.name)}</option>`).join('')}</optgroup>` : '')
    + `<optgroup label="Squads">${sq.map(a => `<option value="${esc(a.id)}">${esc(a.icon)} ${esc(a.name)}</option>`).join('')}</optgroup>`;
  sel.value = cfg.activeId;
  agentBarRefresh();
}
applyTeamConfig().then(refreshAgentSelect).then(applyModulesSidepanel);
chrome.storage.onChanged.addListener((c) => { if (c.myModules || c.teamRemote || c.teamModulesDraft) applyModulesSidepanel(); });
teamGateUI();

// ---- Modules masqués par l'administratrice (onglets du panneau et bouton Aide) ----
const SIDE_MODES = [['jira', 'modeJira'], ['tc', 'modeTc'], ['learn', 'modeLearn'], ['models', 'modeModels'], ['scn', 'modeScn'], ['run', 'modeRun']];
async function applyModulesSidepanel() {
  for (const [key, id] of SIDE_MODES) { const el = $(id); if (el) el.style.display = (await moduleOn(key)) ? '' : 'none'; }
  const help = $('helpBtn'); if (help) help.style.display = (await moduleOn('aide')) ? '' : 'none';
  const lg = $('legalAgent'); if (lg) lg.style.display = (await moduleOn('legal')) ? '' : 'none';
  const ex = $('exploBtn'); if (ex) ex.style.display = (await moduleOn('explo')) ? '' : 'none';
  const au = $('autoBtn'); if (au) au.style.display = (await moduleOn('playwright')) ? '' : 'none';
  const cy = $('cyberBtn'); if (cy) cy.style.display = (await moduleOn('cyber')) ? '' : 'none';
  const mkb = $('mockApiBtn'); if (mkb) mkb.style.display = (await moduleOn('mockapi')) ? '' : 'none';
  const pwb = $('pwBtn'); if (pwb) pwb.style.display = (await moduleOn('playwright')) ? '' : 'none';
  // Boutons des modules de l'en-tête : visibles selon Mes modules (Options) et les choix de l'équipe
  for (const [id, key] of Object.entries({ modeE2E: 'e2e', modeBuild: 'build', modeTabs: 'tabs', modeVer: 'ver', pinBtn: 'pin', yopBtn: 'yop', audit: 'a11y', trackBtn: 'tracking', ihmBtn: 'ihm', tagsBtn: 'tags', mockBtn: 'mock', anaBtn: 'analyste', mecaBtn: 'mecanicien', pageCtlBtn: 'pagectl', almBtn: 'alm', modePerf: 'perf', modeJira: 'jira', jtBtn: 'jira', scoutBtn: 'scout' })) { const el = $(id); if (el) el.style.display = (await moduleOn(key)) ? '' : 'none'; }
  if (typeof window.hlSync === 'function') window.hlSync();
  if (!(await moduleOn(mode))) {
    for (const [key] of SIDE_MODES) { if (await moduleOn(key)) { setMode(key); break; } }
  }
}
// ⚡ Rythme d'exécution (raccourci de l'en-tête)
chrome.storage.local.get('execCfg').then(({ execCfg = {} }) => { $('speedSel').value = execCfg.speed || 'normal'; });
$('speedSel').onchange = async () => { const { execCfg = {} } = await chrome.storage.local.get('execCfg'); await chrome.storage.local.set({ execCfg: { ...execCfg, speed: $('speedSel').value } }); add('sys', { demo: '🐢 Rythme démo : surlignage et pauses', normal: '▶ Rythme normal', rapide: '⚡ Rythme rapide : sans pauses ni surlignage' }[$('speedSel').value]); };
$('agentSel').onchange = async () => {
  const cfg = await getAgentsConfig(); cfg.activeId = $('agentSel').value; await saveAgentsConfig(cfg);
  const a = await getActiveAgent();
  add('sys', `${a.icon} Agent actif : ${a.name}${a.kind === 'orchestrator' ? ' — parcours E2E multi-sites' : ''}`);
  if (jiraCard && document.body.contains(jiraCard) && a.jiraJql) { jiraCard.querySelector('[name=jql]').value = a.jiraJql; jiraCard.querySelector('[name=jql]').closest('details').open = true; }
};
$('agentCfg').onclick = () => chrome.tabs.create({ url: chrome.runtime.getURL('agents.html') + '?agent=' + encodeURIComponent($('agentSel').value) });
chrome.storage.onChanged.addListener((c) => { if (c.agentsCfg) refreshAgentSelect(); });

async function refreshBadge() {
  const c = await getLLMConfig();
  const n = await getN8nConfig();
  const short = (cc) => { const p = LLM_PROVIDERS[cc.provider] || LLM_PROVIDERS.anthropic; return p.label.replace(/ .*$/, '').replace('Anthropic', 'Claude').replace('Google', 'Gemini') + ' · ' + (cc[p.modelKey] || '?'); };
  $('prov').textContent = (n.enabled ? 'n8n + ' : '') + short(c) + (c.execProvider ? ' / ⚡ ' + short(llmExecConfig(c)) : '');
  $('prov').title = 'Conception : ' + llmModelLabel(c) + (c.execProvider ? '\nExécution : ' + llmModelLabel(c, 'exec') : '');
}
refreshBadge();
chrome.storage.onChanged.addListener((c) => { if (c.llm || c.n8n) refreshBadge(); });

/** Pause : demande au testeur de faire une action manuelle (ex. CAPTCHA) dans l'onglet, puis de reprendre. */
function askHuman(reason) {
  if (AUTO_RUN) { add('sys', '⛔ Exécution programmée : personne pour intervenir, l’étape est en échec — ' + reason); return Promise.resolve(false); }
  return new Promise((resolve) => {
    const el = add('bot', `⏸ ${esc(reason)}<br><span class="meta">Fais l’action toi-même dans l’onglet du site (l’agent ne contourne jamais un CAPTCHA), puis clique sur Reprendre.</span><div class="acts"><button class="primary" data-a="y">▶ Reprendre</button><button data-a="n">Abandonner l’étape</button></div>`, true);
    const off = onStopRelease(() => { el.querySelector('.acts')?.remove(); resolve(false); });
    el.querySelector('[data-a=y]').onclick = () => { off(); el.querySelector('.acts').remove(); resolve(true); };
    el.querySelector('[data-a=n]').onclick = () => { off(); el.querySelector('.acts').remove(); resolve(false); };
  });
}

function askConfirm(text) {
  if (AUTO_RUN) {
    // Personne n'est là pour confirmer : refus par défaut, sauf option explicite du scénario
    const ok = !!(autoScenario && autoScenario.schedule && autoScenario.schedule.allowSensitive) && !!envPin; // actions sensibles : seulement si l'environnement est verrouillé
    add('sys', (ok ? '⚠️ Exécution programmée : action sensible autorisée par le scénario — ' : '⛔ Exécution programmée : action sensible refusée — ') + text);
    return Promise.resolve(ok);
  }
  return new Promise((resolve) => {
    const el = add('bot', `⚠️ ${esc(text)}<div class="acts"><button class="danger" data-a="y">Autoriser</button><button data-a="n">Ignorer cette action</button></div>`, true);
    const off = onStopRelease(() => { el.querySelector('.acts')?.remove(); resolve(false); });
    el.querySelector('[data-a=y]').onclick = () => { off(); el.querySelector('.acts').remove(); resolve(true); };
    el.querySelector('[data-a=n]').onclick = () => { off(); el.querySelector('.acts').remove(); resolve(false); };
  });
}

// ---------------- Capture d'écran (preuve pour les anomalies) ----------------
async function captureTab(windowId) {
  try {
    await sleep(PROF.slowMo ? 400 : 120); // laisse le temps à la page / à la surbrillance de se stabiliser
    // Exécution dans un onglet en arrière-plan : une capture montrerait la page affichée à la place → on s'abstient
    if (runTabId != null) { const [act] = await chrome.tabs.query({ active: true, windowId }); if (act && act.id !== runTabId) return null; }
    // 📌 Agent épinglé à un onglet qui n'est pas affiché : la capture montrerait un autre onglet → pas de preuve plutôt qu'une mauvaise preuve
    if (typeof PIN !== 'undefined' && PIN.tabId != null) { const [actP] = await chrome.tabs.query({ active: true, windowId }); if (actP && actP.id !== PIN.tabId) return null; }
    // 📑 Le repère « 🧪 QA007 » est masqué le temps de la capture (la preuve montre la page seule)
    const [act2] = await chrome.tabs.query({ active: true, windowId });
    if (act2 && /^(chrome-extension|moz-extension):/.test(act2.url || '')) return null; // l'onglet affiché est l'outil lui-même : pas de capture plutôt qu'une preuve qui montre QA007
    const hideTag = (on) => act2 ? chrome.scripting.executeScript({ target: { tabId: act2.id }, func: (h) => { const t = document.getElementById('qa-agent-tag'); if (t) t.style.visibility = h ? 'hidden' : ''; }, args: [on] }).catch(() => {}) : null;
    await hideTag(true);
    try { return await chrome.tabs.captureVisibleTab(windowId, { format: 'jpeg', quality: 70 }); } finally { await hideTag(false); }
  } catch (e) { return null; } // onglet non visible, page chrome://, quota de captures…
}

// ---------------- Tab / content script ----------------
// Mode exécution automatique (scénario programmé) : la page est ouverte dans une fenêtre dédiée
const RUN_PARAMS = new URLSearchParams(location.search);
const AUTO_RUN = RUN_PARAMS.get('run');
const FORCED_TAB = RUN_PARAMS.get('tab') ? +RUN_PARAMS.get('tab') : null;
let autoScenario = null;

let runTabId = null;          // onglet piloté par l'exécution en cours : figé, changer d'onglet ne la détourne ni ne l'arrête
let payRunEnv = null;        // environnement HORS PRODUCTION sur lequel ce lancement peut payer
let payRunOn = false;         // validation de la commande + paiement autorisés pour CE lancement (case à cocher)
/** 📌 Agent épinglé à un onglet (pin.js) : tant qu'il est épinglé, l'agent travaille sur cet onglet, quel que soit l'onglet regardé. */
const PIN = { tabId: null, only: false, title: '' };
async function getTab() {
  if (FORCED_TAB) return chrome.tabs.get(FORCED_TAB);
  if (runTabId != null) { try { return await chrome.tabs.get(runTabId); } catch (_) { throw new Error('L’onglet d’exécution a été fermé : exécution arrêtée.'); } }
  if (PIN.tabId != null) { try { return await chrome.tabs.get(PIN.tabId); } catch (_) { PIN.tabId = null; try { chrome.storage.local.remove('panelPin'); } catch (__) { /* stockage */ } } }
  const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  return tab;
}

function send(tabId, msg, timeout = TIMING.reply, frameId = null) {
  return Promise.race([
    frameId != null ? chrome.tabs.sendMessage(tabId, { ...msg, inFrame: true }, { frameId }) : chrome.tabs.sendMessage(tabId, msg),
    sleep(timeout).then(() => { throw new Error('Pas de réponse de la page (timeout)'); })
  ]);
}

async function ping(tabId) {
  try { return (await send(tabId, { type: 'agent:ping' }, 1500)) === 'pong'; } catch (_) { return false; }
}

// Injecte le script agent si absent (onglet ouvert avant l'installation, autre domaine, etc.)
async function ensureAgent(tabId) {
  if (await ping(tabId)) return true;
  try {
    await chrome.scripting.executeScript({ target: { tabId, allFrames: true }, files: ['agent-content.js'] });
  } catch (e) {
    throw new Error('Impossible de piloter cette page (' + e.message + '). Les pages chrome://, le Chrome Web Store et les PDF ne sont pas pilotables.');
  }
  return ping(tabId);
}

/**
 * Instantané fusionné : page principale + cadres (iframes) visibles.
 * Les éléments d'un cadre ont une ref « idCadre:ref » pour que l'action soit routée vers le bon cadre.
 */
async function snapshotAll(tabId) {
  const top = await send(tabId, { type: 'agent:snapshot', focus: typeof execFocusSel !== 'undefined' ? execFocusSel : [] });
  top.frames = [];
  let frames = [];
  try { frames = (await chrome.webNavigation.getAllFrames({ tabId })) || []; } catch (_) { frames = []; }
  for (const f of frames.filter(x => x.frameId !== 0 && /^https?:/.test(x.url || '')).slice(0, 6)) {
    let snap = null;
    try { snap = await send(tabId, { type: 'agent:snapshot' }, 1500, f.frameId); } catch (_) {
      try { await chrome.scripting.executeScript({ target: { tabId, frameIds: [f.frameId] }, files: ['agent-content.js'] }); snap = await send(tabId, { type: 'agent:snapshot' }, 1500, f.frameId); } catch (__) { snap = null; }
    }
    if (!snap || (snap.frameSize && (snap.frameSize[0] < 60 || snap.frameSize[1] < 40))) continue;
    if (!snap.elements.length && !(snap.text || '').trim()) continue;
    top.frames.push({ frameId: f.frameId, url: snap.url, text: snap.text });
    snap.elements.forEach(e => top.elements.push({ ...e, ref: f.frameId + ':' + e.ref, frame: f.frameId }));
  }
  return top;
}

/** Envoie une action à la page principale ou au cadre concerné (ref « cadre:élément »). */
async function actOn(tabId, payload, slowMo) {
  const m = String(payload.ref ?? '').match(/^(\d+):(\d+)$/);
  if (m) return send(tabId, { type: 'agent:act', action: { ...payload, ref: +m[2] }, slowMo }, 30000, +m[1]);
  return send(tabId, { type: 'agent:act', action: payload, slowMo });
}

// ⚡ Profils de vitesse (Options → Vitesse d'exécution)
const SPEED_PROFILES = { demo: { slowMo: 800, first: 600, settle: 700 }, normal: { slowMo: 250, first: 300, settle: 300 }, rapide: { slowMo: 0, first: 150, settle: 100 } };
let PROF = { slowMo: 800, first: 600, settle: 700 };
// Délais (ms) réglables dans Options → Exécution ; chargés au démarrage du panneau
let TIMING = { element: 10000, page: 25000, reply: 30000, llm: 90000 };
(async () => { for (const k of Object.keys(TIMING)) TIMING[k] = await getTimingMs(k); })();
/** Politique d'échec (Options → Exécution) : stepPolicy = stop | continue · casePolicy = continue | stop */
async function failPolicy() {
  const { execCfg = {} } = await chrome.storage.local.get('execCfg');
  return { step: execCfg.stepPolicy || 'continue', campaign: execCfg.casePolicy || 'continue' };
}
// Réglages d’exécution relus pendant le run (Options : vitesse, rejeu, données) : le runner se met à jour sans relancer
let execCfgLive = {};
async function refreshExecLive() {
  try {
    const { execCfg = {}, popupCfg = {} } = await chrome.storage.local.get(['execCfg', 'popupCfg']);
    execCfgLive = execCfg || {};
    PROF = speedProfile(execCfgLive, popupCfg || {});
    execDataMap = (await loadExecData()).map;
  } catch (_) { /* stockage indisponible : on garde les derniers réglages */ }
}
function speedProfile(execCfg = {}, popupCfg = {}) {
  if (execCfg.speed && SPEED_PROFILES[execCfg.speed]) return { ...SPEED_PROFILES[execCfg.speed], name: execCfg.speed };
  if (popupCfg.slowMo != null) return { slowMo: popupCfg.slowMo, first: 600, settle: 700, name: 'personnalisé' }; // réglage historique
  return { ...SPEED_PROFILES.normal, name: 'normal' };
}

async function waitReady(tabId, timeout = TIMING.page) {
  const t0 = Date.now();
  await sleep(PROF.first);
  let lastErr = null;
  while (Date.now() - t0 < timeout) {
    const tab = await chrome.tabs.get(tabId);
    if (tab.status === 'complete') {
      try { if (await ensureAgent(tabId)) { await sleep(PROF.settle); return; } } catch (e) { lastErr = e; }
    }
    await sleep(500);
  }
  if (lastErr) throw lastErr;
  const tab = await chrome.tabs.get(tabId);
  throw new Error('Page non chargée après ' + timeout / 1000 + ' s : ' + tab.url);
}

async function allowedDomains() {
  const { scope = {} } = await chrome.storage.local.get('scope');
  const base = (scope.domains || '*').split(/[\s,;]+/).map(d => d.trim().toLowerCase()).filter(Boolean);
  const envHosts = (await getScopeEnvs()).filter(e => e.enabled && e.url).map(e => { try { return new URL(e.url).hostname; } catch (_) { return null; } }).filter(Boolean);
  return [...new Set(base.concat(await siteHosts(), envHosts, ['yopmail.com', 'yopmail.fr']))];
}

async function isAllowedUrl(url) {
  let host;
  try { host = new URL(url).hostname.toLowerCase(); } catch (_) { return false; }
  const doms = await allowedDomains();
  return doms.includes('*') || doms.some(d => host === d || host.endsWith('.' + d));
}

// ---------------- Phase 1 : conception du plan ----------------

// ---------------- Mode « Cas de test depuis Jira » ----------------
let mode = 'tc';
let lastSuite = null;
const PLACEHOLDERS = {
  scn: 'Rechercher un scénario…',
  learn: 'Précisions pour l’IA sur la démonstration (optionnel), ex. : « parcours de commande drive avec code promo »',
  models: 'Rechercher dans les modèles (titre, mots-clés)…',
  jira: 'Mots-clés à chercher dans Jira (ex. panier, code promo) ou clés (QA-42)…',
  tc: 'Ex. : QA-42, QA-43 — ou : project = QA AND sprint in openSprints() AND type = Story — ou colle le texte d’une US',
  run: 'Ex. : En tant que client connecté, je recherche « café », j’ouvre le 1er produit et je l’ajoute au panier ; le compteur doit augmenter de 1.',
};
function setMode(m) {
  mode = m;
  document.querySelectorAll('.act').forEach(x => x.classList.remove('act'));
  const to = document.getElementById('tcOpts'); if (to) to.style.display = m === 'tc' ? '' : 'none';
  $('modeJira').classList.toggle('on', m === 'jira');
  $('modeLearn').classList.toggle('on', m === 'learn');
  $('modeModels').classList.toggle('on', m === 'models');
  $('modeScn').classList.toggle('on', m === 'scn');
  $('modeTc').classList.toggle('on', m === 'tc');
  $('modeRun').classList.toggle('on', m === 'run');
  $('input').placeholder = PLACEHOLDERS[m];
  const dh = $('dockHint'); if (dh) { if (dh.dataset.base == null) dh.dataset.base = dh.innerHTML; dh.innerHTML = m === 'run' ? FREE_HINT : dh.dataset.base; }
  const fc = $('freeChips'); if (fc) fc.hidden = m !== 'run';
}
const FREE_HINT = 'Décris le test avec tes mots : l’agent te dit ce qu’il a compris (objectif, données, hypothèses), te laisse corriger, puis exécute. Il n’invente aucune donnée : les valeurs manquantes sont à renseigner dans le plan. Ctrl+Entrée pour envoyer.';
const FREE_TEMPLATES = [
  ['👤 Créer un compte', async () => ACCOUNT_TYPES[0].request({ fields: await getYopCreate() })],
  ['🔑 Se connecter', "Me connecter avec {{email}} / {{password}} et vérifier que mon espace client est accessible."],
  ['🚫 Mauvais mot de passe', "Tenter de me connecter avec {{email}} et un mot de passe incorrect : un message d'erreur doit s'afficher et je reste déconnecté."],
  ['🛒 Recherche → panier', "Rechercher [À RENSEIGNER : produit], ouvrir le 1er résultat et l'ajouter au panier ; le compteur du panier doit augmenter de 1."],
  ['📝 Compte : champs vides', "Ouvrir le formulaire de création de compte, valider sans rien remplir : chaque champ obligatoire doit afficher un message d'erreur et aucun compte n'est créé."],
  ['📬 Compte : adresse déjà utilisée', "Créer un compte avec l'adresse {{email}} (compte déjà existant) et le mot de passe {{yopmail.password}} : le site doit refuser l'adresse déjà utilisée sans créer de compte."]
];
(function initFreeChips() {
  const box = $('freeChips'); if (!box) return;
  FREE_TEMPLATES.forEach(([label, txt]) => {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'chipbtn'; b.textContent = label;
    b.onclick = async () => { try { $('input').value = typeof txt === 'function' ? await txt() : txt; } catch (e) { add('err', e.message); } $('input').focus(); };
    box.appendChild(b);
  });
})();
$('modeTc').onclick = () => setMode('tc');
$('modeLearn').onclick = () => { setMode('learn'); openLearnCard(); };
$('modeModels').onclick = () => { setMode('models'); openModelsCard(); };
$('modeScn').onclick = () => { setMode('scn'); openScenariosCard(); };
$('modeJira').onclick = () => { setMode('jira'); openJiraSearch(); };
$('modeRun').onclick = () => setMode('run');

/** Lit les maquettes Figma liées aux US (lecture seule) → { refs }. */
async function figmaForDesign(stories, thinking) {
  const links = stories.reduce((n, st) => n + (st.figma || []).length, 0);
  if (!links) return { refs: {} };
  const fc = await getFigmaConfig();
  if (!fc.token) { add('sys', `🎨 ${links} lien(s) Figma détecté(s) — renseigne un jeton Figma (Options → Figma, lecture seule) pour contrôler l’IHM et le wording.`); return { refs: {} }; }
  const { refs, errors } = await figmaLoadForStories(stories, (t) => { thinking.textContent = t; });
  errors.forEach(e => add('err', 'Figma : ' + e));
  const ids = Object.keys(refs);
  if (ids.length) add('bot', `🎨 Maquettes Figma lues (lecture seule) : ${ids.length} écran(s)\n` + ids.map(id => `   ${id} — « ${refs[id].name} »${refs[id].storyKey ? ' · ' + refs[id].storyKey : ''} · ${refs[id].texts.length} texte(s)`).join('\n'));
  return { refs };
}

async function onSendTestCases(text, opts = {}) {
  const jira = await getJiraConfig();
  const n8n = await getN8nConfig();
  const ref = parseJiraInput(text);
  const wantsJira = !!ref.jql || ref.keys.length > 0;
  const isEdit = !opts.fresh && lastSuite && !wantsJira;           // ex. « ajoute des cas négatifs sur le code postal » (opts.fresh : nouvelle génération, ex. Versions)
  const prevFigma = lastSuite && isEdit ? (lastSuite.figmaRefs || {}) : {};
  let figmaRefs = prevFigma;
  setBusy(true);
  const thinking = add('sys', '…');
  try {
    let res;
    const prev = lastSuite && !opts.fresh ? '\n\nJeu de cas actuel (modifié par l’utilisateur) à corriger/compléter — conserve les cas existants et leurs ID sauf demande contraire : ' + JSON.stringify({ stories: lastSuite.stories, testCases: lastSuite.testCases.map(({ lastResult, ...t }) => t) }) : '';
    if ((jira.site || window.__pmExt) && (wantsJira || isEdit)) {
      // --- Lecture Jira directe depuis l'extension (GET uniquement) ---
      let stories = lastSuite && isEdit ? (lastSuite._jira || []) : [];
      if (wantsJira) {
        let keys = ref.keys;
        if (ref.jql) {
          thinking.textContent = '🔎 Recherche JQL dans Jira (lecture seule)…';
          const r = await searchStoryKeys(ref.jql, 10);
          keys = r.keys;
          if (!keys.length) throw new Error('Aucune US trouvée pour cette JQL.');
          if (r.more) add('sys', 'Plus de 10 résultats : seules les 10 premières US sont lues.');
        }
        if (!opts.fresh && !opts.scope && !opts.force && !opts.direct && typeof jiraSplitTests === 'function') {
          thinking.textContent = '🔎 Recherche des tickets de test (type ou étiquette)…';
          const sp = await jiraSplitTests(keys.slice(0, 10));
          if (sp.tests.length && confirm(`🧪 ${sp.tests.length} ticket(s) de test détecté(s) : ${sp.tests.join(', ')}.\n\nOK = les exécuter directement, sans rédaction de cas (Xray ou non).\nAnnuler = rédiger des cas comme pour une US.`)) {
            thinking.remove(); setBusy(false);
            if (sp.others.length) add('sys', `ℹ Les autres tickets (${sp.others.join(', ')}) ne sont pas rédigés : relance-les séparément.`);
            await runJiraTestsInAgent(sp.tests);
            return { testCases: lastSuite ? lastSuite.testCases : [] };
          }
        }
        stories = [];
        for (const k of keys.slice(0, 10)) {
          thinking.textContent = `📖 Lecture de ${k} dans Jira (lecture seule)…`;
          stories.push(await fetchStory(k));
        }
        add('bot', stories.map(st => `📖 ${st.key} — ${st.summary}\n   ${st.status} · ${st.acceptance.length ? 'champ critères : oui' : 'critères dans la description'} · ${st.linkedBugs.length} bug(s) lié(s) · ${st.comments.length} commentaire(s)${typeof ticketExpected === 'function' ? ` · 🎯 ${ticketExpected([st.description, ...st.acceptance.map(a => a.text), ...st.comments].join('\n\n')).length} attendu(s) détecté(s)` : ''}`).join('\n'));
      }
      if (wantsJira) figmaRefs = (await figmaForDesign(stories, thinking)).refs;
      thinking.textContent = '🧠 Conception des cas de test…';
      const content = stories.map(storyToPrompt).join('\n\n') + figmaDesignContext(figmaRefs) + '\n\nDEMANDE : ' + text + prev;
      res = parseJSON(await callLLM(await designSystem(true, content.slice(0, 3000), opts.scope), [{ role: 'user', content }], { maxTokens: designMaxTokens(opts.scope ? { mode: opts.scope } : await getDesignConfig()) }));
      res._jira = stories;
      (res.stories || []).forEach(st => { const src = stories.find(x => x.key === st.key); if (src) { st.url = src.url; if (!(st.linkedBugs || []).length) st.linkedBugs = src.linkedBugs; } });
    } else if (n8n.enabled && !opts.direct) {
      thinking.textContent = '📖 Lecture des US via n8n (lecture seule) et conception des cas…';
      res = await n8nPost('qa-agent/testcases', { sessionId, message: text + await agentDesignContext(await getActiveAgent()), previous: lastSuite ? { stories: lastSuite.stories, testCases: lastSuite.testCases } : null }, 300000);
    } else if (ref.jql || (ref.keys.length && text.replace(/\b[A-Z][A-Z0-9_]+-\d+\b/gi, '').replace(/[\s,;.]/g, '').length < 30)) {
      throw new Error('Pour lire les US dans Jira, renseigne ton site Jira dans les Options (section Jira) — ou colle directement le texte de l’US ici.');
    } else {
      const pasted = parseFigmaLinks(text);
      if (pasted.length) figmaRefs = (await figmaForDesign([{ key: null, figma: pasted }], thinking)).refs;
      thinking.textContent = '🧠 Conception des cas à partir du texte collé…';
      const force = opts.force ? '\n\nCONSIGNE : génère directement les cas de test (champ "testCases"), sans poser de question. Si une information manque, fais une hypothèse raisonnable et écris-la dans les préconditions du cas.' : '';
      res = parseJSON(await callLLM(await designSystem(false, text, opts.scope), [{ role: 'user', content: text + (typeof ticketExpectedPrompt === 'function' ? ticketExpectedPrompt(text) : '') + figmaDesignContext(figmaRefs) + prev + force }], { maxTokens: designMaxTokens(opts.scope ? { mode: opts.scope } : await getDesignConfig()) }));
    }
    thinking.remove();
    if (!res.testCases || !res.testCases.length) { add('bot', res.reply || 'Aucun cas produit.'); return { reply: res.reply || '', testCases: [] }; }
    // Conserve le statut « validé » des cas inchangés lors d'une retouche
    const before = lastSuite ? Object.fromEntries(lastSuite.testCases.map(t => [t.id, t])) : {};
    lastSuite = normalizeSuite({ ...res, request: text });
    const ag = await getActiveAgent(); lastSuite.agent = { id: ag.id, name: ag.name, icon: ag.icon, kind: ag.kind };
    lastSuite._jira = res._jira || (before && lastSuite._jira) || [];
    lastSuite.figmaRefs = figmaRefs || {};
    lastSuite.testCases.forEach(t => t.steps.forEach(st => { if (st.figma && !lastSuite.figmaRefs[st.figma]) delete st.figma; }));
    const nFig = lastSuite.testCases.reduce((n, t) => n + t.steps.filter(st => st.figma).length, 0);
    if (nFig) add('sys', `🎨 ${nFig} étape(s) de contrôle IHM / wording rattachée(s) aux maquettes Figma (modifiables dans l’éditeur).`);
    lastSuite.testCases.forEach(t => { const o = before[t.id]; if (o && o.status === 'validated' && JSON.stringify(o.steps) === JSON.stringify(t.steps)) { t.status = 'validated'; t.lastResult = o.lastResult; } });
    if (res.reply) add('bot', res.reply);
    { const dc = await getDesignConfig(); const st2 = suiteStats(lastSuite);
      add('sys', `📋 ${st2.cases} cas (${opts.scope ? 'complément exhaustif' : 'volume ' + designModeLabel(dc)}) · ${st2.covered}/${st2.criteria} critère(s) couvert(s) · ${st2.byType.map(([t, n]) => n + ' ' + t.toLowerCase()).join(', ')}${dc.mode === 'nombre' && !opts.scope && st2.cases > dc.count ? ` — ⚠️ ${st2.cases - dc.count} de plus que demandé` : ''}`); }
    showEditor();
    return lastSuite;
  } catch (e) {
    thinking.remove();
    add('err', e.message);
    return { error: e.message, testCases: [] };
  } finally { setBusy(false); }
}

// ---------------- Éditeur + campagne ----------------
let editor = null;
let campaignStop = false;
let userStopRequested = false; // le Stop vient de l’utilisateur (sinon : arrêt sur échec, réglage Options → Exécution)
// ⏹ Stop = arrêt réel : toutes les attentes en cours (action manuelle, confirmation, appel IA, ajustement d’étape) sont libérées,
// l’exécution se termine aussitôt et reste à l’arrêt le temps de corriger le test, puis on la relance.
const stopReleasers = new Set();
function onStopRelease(fn) { stopReleasers.add(fn); return () => stopReleasers.delete(fn); }
function releaseStopWaits() { const fs = [...stopReleasers]; stopReleasers.clear(); fs.forEach(f => { try { f(); } catch (_) { /* attente déjà close */ } }); }
/** Attend une promesse, sauf si Stop est demandé entre-temps : renvoie alors `fallback` sans attendre la fin. */
function untilStopped(promise, fallback = null) {
  if (stopFlag) { Promise.resolve(promise).catch(() => {}); return Promise.resolve(fallback); }
  let off = null;
  const p = Promise.resolve(promise);
  p.catch(() => {});
  return Promise.race([p.finally(() => { if (off) off(); }), new Promise(res => { off = onStopRelease(() => res(fallback)); })]);
}

function saveSuite(suite) {
  touchCases(suite.testCases); // icône MAJ sur chaque cas modifié
  const light = { ...suite, _jira: (suite._jira || []).map(st => ({ key: st.key, url: st.url, summary: st.summary })) };
  chrome.storage.local.set({ currentSuite: light });
}

async function showEditor() {
  const { sites } = await getAgentsConfig();
  editor = renderSuiteEditor(lastSuite, {
    add, download, sites,
    sendToAlm: sendCasesToAlm,
    scheduleScenario: async (suite) => {
      if (!suite.testCases.some(t => t.status === 'validated' && t.automatable !== false)) { alert('Valide au moins un cas automatisable (✅) avant de programmer.'); return; }
      if (!suite.scenarioId) await editorHooksSave(suite);
      if (!suite.scenarioId) return;
      setMode('scn');
      await openScenariosCard({ scheduleFor: suite.scenarioId });
    },
    saveScenario: (suite) => editorHooksSave(suite),
    saveModel: async (t, btn) => {
      const a = await getActiveAgent();
      const m = await saveCaseAsModel(t, a, lastSuite.source);
      if (btn) { btn.textContent = '✔ Modèle enregistré'; btn.disabled = true; }
      add('sys', `📚 « ${m.title} » ajouté aux modèles de ${a.icon} ${a.name}`);
    },
    save: saveSuite,
    runCases: (cases) => runCampaign(cases),
    more: () => { if (run) return; setMode('tc'); add('user', '➕ Compléter le jeu de cas (couverture exhaustive)'); onSendTestCases('Complète ce jeu de cas pour atteindre une couverture exhaustive : ajoute UNIQUEMENT les cas manquants (partitions, limites, combinaisons, erreurs, transitions non encore couvertes), sans modifier ni dupliquer les cas existants, en les plaçant au bon endroit du parcours.', { scope: 'exhaustif' }); }
  });
  saveSuite(lastSuite);
}

/** Sauvegarde le jeu de cas de l'éditeur comme scénario (nouveau) ou nouvelle version (existant). */
async function editorHooksSave(suite) {
  let name = null;
  if (!suite.scenarioId) {
    const def = (suite.agent ? suite.agent.name + ' — ' : '') + (suite.stories.map(s => s.key).filter(Boolean).join(', ') || suite.testCases[0]?.title || 'Scénario');
    name = await panelPrompt('Nom du scénario :', def); if (!name) return null;
  }
  const sc = await saveScenario({ id: suite.scenarioId, name, suite, agentId: suite.agent && suite.agent.id });
  suite.scenarioId = sc.id; suite.scenarioVersion = sc.version;
  add('sys', `🗂 Scénario « ${sc.name} » ${sc.version > 1 ? 'mis à jour (version ' + sc.version + ')' : 'sauvegardé'} — rejouable et programmable (⏰) depuis l’onglet 🗂 Scénarios.`);
  return sc;
}

/* ---------- Contrôle de l'exécution : passer des cas, pause, édition entre deux cas ---------- */
let runCtl = null;            // { bar, list, current, paused, pendingIds }
let skipIds = new Set();      // cas à passer (cochés pendant l'exécution)
let skipCurrent = false;      // demande d'arrêt du cas en cours (sans arrêter la campagne)
let skipStepFlag = false;     // demande de passer l'étape en cours (le cas continue à l'étape suivante)
let stepCtl = null;           // pendant l'exécution : { kind: 'restart', adj } (pas modifié et validé → rejoué) ou { kind: 'back' } (revenir au pas précédent)
/** Pause : aucune action sur la page (ni IA, ni navigation, ni rejeu) tant que la campagne est en pause. */
/** Libellé court d'une action proposée par l'agent (barre d'exécution, trace). */
function actionLabel(a) {
  if (!a) return '';
  const T = { click: 'cliquer', type: 'saisir', fill: 'saisir', select: 'choisir', navigate: 'aller sur', scroll: 'faire défiler', wait: 'attendre', assert: 'vérifier', press: 'touche', hover: 'survoler', store: 'mémoriser', step_result: 'conclure le pas', need_human: 'demander une action manuelle', track_check: 'vérifier le tracking', a11y_audit: 'audit d’accessibilité' };
  const tgt = a.text || a.label || a.name || a.selector || (a.ref != null ? 'élément [' + a.ref + ']' : '') || a.url || '';
  const val = a.value != null && a.type !== 'click' ? ' « ' + String(a.value).slice(0, 40) + ' »' : '';
  return `${T[a.type] || a.type}${tgt ? ' ' + String(tgt).slice(0, 80) : ''}${val}${a.status ? ' (' + a.status + ')' : ''}`;
}
async function waitIfPaused() {
  while (runCtl && runCtl.paused && !stopFlag && !campaignStop && !skipStepFlag && !stepCtl) { refreshRunBar(); await new Promise(res => setTimeout(res, 300)); }
}
function refreshRunBar() {
  if (!runCtl) return;
  const { bar, current, paused, pendingIds } = runCtl;
  bar.hidden = false;
  if (runCtl.compact == null) { try { runCtl.compact = localStorage.getItem('qaRunCompact') === '1'; } catch (_) { runCtl.compact = false; } }
  const si = runCtl.stepInfo;
  // ▁ Barre réduite : une ligne (cas, pas, pause, stop) ; ▴ pour tout afficher
  const html = runCtl.compact ? `<div class="runbar run-compact" style="background:var(--card);border-top:3px solid var(--accent, #2563eb);box-shadow:0 -4px 12px rgba(0,0,0,.15);padding:6px 10px;display:flex;gap:8px;align-items:center;flex-wrap:wrap">
    <span style="flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-size:12.5px"><b>${paused ? '⏸' : '▶'}</b> ${current ? esc(current) : 'Exécution'}${si && current ? ` · <b>Pas ${si.i + 1}/${si.n}</b> ${esc(si.text.slice(0, 80))}` : ''}</span>
    <button class="primary" data-rc="pause" style="padding:5px 10px">${paused ? '▶ Reprendre' : '⏸ Pause'}</button>
    <button data-rc="stopall" style="padding:5px 10px;background:#dc2626;color:#fff;border:0;border-radius:6px">⏹</button>
    <button data-rc="expand" title="Afficher toute la barre d’exécution" aria-label="Agrandir la barre d’exécution" style="padding:5px 8px">▴</button></div>`
  : `<div class="runbar" style="background:var(--card);border-top:3px solid var(--accent, #2563eb);box-shadow:0 -6px 18px rgba(0,0,0,.18);padding:12px 12px 10px">
    <div style="font-size:14px;display:flex;gap:6px;align-items:flex-start"><span style="flex:1"><b>▶ Exécution</b>${current ? ' · en cours : <b>' + esc(current) + '</b>' : ''}${paused ? ' · <b>⏸ en pause</b> (aucune action en cours)' : ''}</span><button data-rc="compact" title="Réduire la barre d’exécution à une ligne" aria-label="Réduire la barre d’exécution" style="padding:3px 8px">▾ Réduire</button></div>
    ${runCtl.list && runCtl.list.length > 1 ? (() => { const ci = runCtl.list.findIndex(x => x.id === current); return `<div class="run-tl" title="Avancement de la campagne"><span class="meta">Cas ${Math.max(0, ci) + 1}/${runCtl.list.length}</span><span class="run-tl-bar"><i style="width:${Math.round(Math.max(0, ci) / runCtl.list.length * 100)}%"></i></span></div>`; })() : ''}
    ${runCtl.stepInfo && current ? `<div class="run-cur"><span class="qa-stepn run">▶ Pas ${runCtl.stepInfo.i + 1}/${runCtl.stepInfo.n}</span> <b>en cours d’exécution</b>${runCtl.stepInfo.attempt > 1 ? ` · tentative ${runCtl.stepInfo.attempt}/2` : ''}
      <div class="run-cur-a">${esc(runCtl.stepInfo.text.slice(0, 220))}</div>${runCtl.stepInfo.exp ? `<div class="meta">Attendu : ${esc(String(runCtl.stepInfo.exp).slice(0, 200))}</div>` : ''}
      <div class="run-dots">${Array.from({ length: Math.min(runCtl.stepInfo.n, 40) }, (_, k) => `<i class="${k < runCtl.stepInfo.i ? 'd' : k === runCtl.stepInfo.i ? 'c' : ''}" title="Pas ${k + 1}"></i>`).join('')}</div></div>` : ''}
    ${paused && current ? `<div class="run-ign">${runCtl.pending ? `<div>⏭ <b>Prochaine action de l’agent</b> : ${esc(actionLabel(runCtl.pending))}</div>` : '<div class="meta">La prochaine action proposée par l’agent pourra être ignorée.</div>'}
      <button data-rc="ignoreact" style="padding:6px 10px;font-size:12.5px" ${runCtl.ignoreNext ? 'disabled' : ''} title="L’action n’est pas jouée : l’agent en propose une autre pour le même pas">${runCtl.ignoreNext ? '🚫 Action ignorée à la reprise' : '🚫 Ignorer cette action'}</button></div>` : ''}
    ${paused && current && si ? '<div class="run-edit-slot"></div>' : ''}
    <div class="acts" style="margin:8px 0;display:flex;gap:8px;flex-wrap:wrap">
      <button class="primary" data-rc="pause" style="padding:8px 12px;font-size:13px">${paused ? '▶ Reprendre' : '⏸ Pause'}</button>
      ${paused ? '' : `<button data-rc="editstep" ${current && runCtl.stepInfo ? '' : 'disabled'} style="padding:8px 12px;font-size:13px" title="Met en pause et affiche le pas en cours pour le modifier : après validation, la modification est enregistrée dans le test et le pas est rejoué">✏ Modifier ce pas</button>`}
      <button data-rc="backstep" ${current && runCtl.stepInfo && runCtl.stepInfo.i > 0 ? '' : 'disabled'} style="padding:8px 12px;font-size:13px" title="Revenir au pas précédent : il est rejoué, puis l’exécution continue">⏮ Pas précédent</button>
      <button data-rc="skipstep" ${current ? '' : 'disabled'} style="padding:8px 12px;font-size:13px" title="Abandonne l'étape en cours et continue à la suivante">⏭ Passer l’étape</button>
      <button data-rc="skipcur" ${current ? '' : 'disabled'} style="padding:8px 12px;font-size:13px">⏭ Passer le cas en cours</button>
      <button data-rc="stopall" style="padding:8px 12px;font-size:13px;background:#dc2626;color:#fff;border:0;border-radius:6px">⏹ Stop</button>
      ${runCtl.plan && !runCtl.plan.liveEditOff ? `<button data-rc="live" style="padding:8px 12px;font-size:13px" title="Modifier les étapes restantes du test en cours : appliqué dès l’étape suivante">✏ Modifier les étapes restantes</button>` : ''}
      ${runCtl.plan && !runCtl.plan.caseId ? '' : '<button data-rc="edit" style="padding:8px 12px;font-size:13px" title="Ouvre l’éditeur des cas : les modifications sont reprises dès l’étape suivante">✏ Modifier les cas</button>'}
    </div>
    <div class="meta">Passer les cas suivants (clique pour cocher) :</div>
    <div class="acts" style="margin-top:4px;display:flex;gap:6px;flex-wrap:wrap">${pendingIds.filter(id => id !== current).map(id => `<button data-rc="skip" data-id="${esc(id)}" class="${skipIds.has(id) ? 'primary' : ''}">${skipIds.has(id) ? '⏭ ' : ''}${esc(id)}</button>`).join('') || '<span class="meta">aucun cas suivant</span>'}</div>
  </div>`;
  if (bar.__html !== html || !bar.firstElementChild) { bar.innerHTML = html; bar.__html = html; } // redessin seulement si l'état change (saisie et focus conservés)
  // ✏ Pas en cours affiché pour modification pendant la pause (le texte saisi est conservé)
  const slot = bar.querySelector('.run-edit-slot');
  if (slot && si && run && run.steps[si.i]) {
    if (!runCtl.editEl || +runCtl.editEl.dataset.i !== si.i || runCtl.editEl.dataset.case !== String(current)) runCtl.editEl = runStepEditor(si.i);
    if (runCtl.editEl.parentNode !== slot) slot.appendChild(runCtl.editEl);
  } else if (!paused) runCtl.editEl = null;
}
/** Éditeur du pas en cours, intégré à la barre d'exécution en pause. */
function runStepEditor(i) {
  const st = run.steps[i]; const d = document.createElement('div'); d.className = 'run-edit'; d.dataset.i = i; d.dataset.case = String(runCtl.current);
  d.innerHTML = `<b>✏ Pas ${i + 1} en pause : modifier puis rejouer</b> <span class="meta">— la modification est enregistrée dans le test</span>
    <label class="meta">Action<textarea class="adj-a" rows="2">${esc(st.src ?? st.action)}</textarea></label>
    <label class="meta">Résultat attendu<textarea class="adj-e" rows="2">${esc(st.srcExpected ?? st.expected)}</textarea></label>
    <div class="acts"><button class="primary" data-re="ok">✅ Valider et rejouer ce pas</button><span class="meta" data-re="st"></span></div>`;
  d.querySelector('[data-re=ok]').addEventListener('click', (ev) => {
    ev.stopPropagation();
    if (!runCtl || !runCtl.stepInfo || runCtl.stepInfo.i !== i) { d.querySelector('[data-re=st]').textContent = '⚠ Le pas a changé entre-temps.'; return; }
    const adj = { action: d.querySelector('.adj-a').value.trim() || (st.src ?? st.action), expected: d.querySelector('.adj-e').value.trim() || (st.srcExpected ?? st.expected) };
    ev.currentTarget.disabled = true; d.querySelector('[data-re=st]').textContent = '⏳ Application au pas en cours…';
    stepCtl = { kind: 'restart', adj, card: null }; runCtl.paused = false; runCtl.editEl = null; if (typeof runTabsPause === 'function') runTabsPause(false);
    if (adjustResolve) { const f = adjustResolve; adjustResolve = null; f(null); }
    refreshRunBar();
  });
  return d;
}
function onRunBarClick(ev) {
  const b = ev.target.closest('button[data-rc]'); if (!b || !runCtl) return;
  const k = b.dataset.rc;
  if (k === 'ignoreact') { runCtl.ignoreNext = true; add('sys', `🚫 ${runCtl.pending ? 'Action « ' + esc(actionLabel(runCtl.pending)) + ' »' : 'Prochaine action'} ignorée : elle ne sera pas jouée, l’agent en proposera une autre à la reprise.`); refreshRunBar(); return; }
  if (k === 'pause') { runCtl.paused = !runCtl.paused; if (runCtl.paused) runCtl.compact = false; else { try { runCtl.compact = localStorage.getItem('qaRunCompact') === '1'; } catch (_) { runCtl.compact = false; } } runTabsPause(runCtl.paused); add('sys', runCtl.paused ? '⏸ Pause : plus aucune action sur la page. Tu peux intervenir, modifier les cas, puis reprendre.' : '▶ Reprise de la campagne.'); }
  else if (k === 'skipcur' && runCtl.current) { skipCurrent = true; stopFlag = true; add('sys', `⏭ ${runCtl.current} : arrêt du cas en cours, passage au suivant.`); }
  else if (k === 'skipstep' && runCtl.current) { skipStepFlag = true; runCtl.paused = false; add('sys', '⏭ Étape en cours passée à la demande.'); if (adjustResolve) { const f = adjustResolve; adjustResolve = null; f(null); } }
  else if (k === 'editstep' && runCtl.stepInfo) { runCtl.paused = true; runCtl.compact = false; runTabsPause(true); add('sys', `⏸ Pause pour modifier le pas ${runCtl.stepInfo.i + 1} : modifie-le dans la barre d’exécution puis « Valider et rejouer ce pas ».`); refreshRunBar(); const ta = runCtl.bar.querySelector('.run-edit textarea'); if (ta) ta.focus(); return; }
  else if (k === 'compact' || k === 'expand') { runCtl.compact = k === 'compact'; try { localStorage.setItem('qaRunCompact', runCtl.compact ? '1' : '0'); } catch (_) { /* préférence non mémorisée */ } }
  else if (k === 'backstep' && runCtl.stepInfo && runCtl.stepInfo.i > 0) { stepCtl = { kind: 'back' }; runCtl.paused = false; add('sys', `⏮ Retour au pas ${runCtl.stepInfo.i} : il va être rejoué, puis l’exécution continue.`); if (adjustResolve) { const f = adjustResolve; adjustResolve = null; f(null); } }
  else if (k === 'stopall') { $('stop').click(); }
  else if (k === 'skip') { const id = b.dataset.id; if (skipIds.has(id)) skipIds.delete(id); else skipIds.add(id); }
  else if (k === 'edit') { showEditor(); }
  else if (k === 'live' && runCtl.plan) { if (typeof openLivePlanEditor === 'function') openLivePlanEditor(runCtl.plan); }
  refreshRunBar();
}

/** Mode admin « apprentissage » (Options → Admin) : un blocage résolu devient une compétence proposée, à valider dans 🎓. */
async function learnBlocker(b, source) {
  try {
    const { adminCfg = {}, agentSkills = [] } = await chrome.storage.local.get(['adminCfg', 'agentSkills']);
    if (!adminCfg.learning) return;
    let site = ''; try { site = new URL(b.url).hostname; } catch (_) { /* URL inconnue */ }
    if (agentSkills.some(k => k.site === site && k.point === b.point && k.resolution === b.resolution)) return;
    agentSkills.push({ id: 'SK-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), site, point: b.point, tried: b.tried, resolution: b.resolution, url: b.url, step: b.step, source, status: 'proposé', at: b.at });
    await chrome.storage.local.set({ agentSkills: agentSkills.slice(-200) });
  } catch (_) { /* stockage indisponible */ }
}

/** Onglets de l'exécution : origin = onglet d'où elle a été lancée, exec = onglet piloté (peut changer en multi-onglets).
 *  status : running | paused | stopped | suspended | null. Le bandeau reste affiché après un arrêt ou une suspension. */
const runTabs = { origin: null, exec: null, status: null, at: null };
async function runTabsStart(execId, keepOrigin = false) {
  let origin = execId;
  try { const [a] = await chrome.tabs.query({ active: true, lastFocusedWindow: true }); if (a && a.id != null && !/^(chrome|moz)-extension:/.test(a.url || '')) origin = a.id; } catch (_) { /* onglet actif inconnu */ }
  if (!(keepOrigin && runTabs.origin != null) && runTabs.status !== 'running' && runTabs.status !== 'paused') runTabs.origin = origin;
  runTabs.exec = execId; runTabs.status = 'running'; runTabs.at = Date.now();
  stopFlag = false; campaignStop = false; // un Stop d'une exécution précédente ne doit pas faire afficher « arrêtée » à la fin de celle-ci
  runTabBarRefresh();
}
/** Fin d'exécution : arrêtée / suspendue → le bandeau est mis à jour (et reste), terminée normalement → masqué. */
function runTabsEnd() {
  const susp = typeof SUSP !== 'undefined' && SUSP;
  // Fin d'exécution (terminée ou arrêtée) : plus de bandeau « Exécution arrêtée » ; la carte d'arrêt du fil garde ✏ Corriger / 🔁 Relancer
  void susp; runTabs.status = null; runTabs.origin = null; runTabs.exec = null;
  runTabBarRefresh();
}
function runTabsSetExec(id) { runTabs.exec = id; runTabBarRefresh(); }
function runTabsPause(paused) { if (runTabs.status === 'running' || runTabs.status === 'paused') { runTabs.status = paused ? 'paused' : 'running'; runTabBarRefresh(); } }
async function runTabBarRefresh() {
  let id = null; try { const [a] = await chrome.tabs.query({ active: true, lastFocusedWindow: true }); id = a ? a.id : null; } catch (_) { /* inconnu */ }
  return runTabBarUpdate(id);
}
/** Active un onglet (et sa fenêtre). Renvoie true si l'onglet existe encore. */
async function focusRunTab(id) {
  if (id == null) return false;
  let t; try { t = await chrome.tabs.get(id); } catch (_) { return false; }
  try { await chrome.tabs.update(id, { active: true }); } catch (_) { return false; }
  try { if (chrome.windows && chrome.windows.update) await chrome.windows.update(t.windowId, { focused: true }); } catch (_) { /* fenêtre déjà au premier plan */ }
  runTabBarUpdate(id);
  return true;
}
const RTB_TXT = {
  running: ['#ecfdf5', '#16a34a', '#166534', '🟢 <b>Exécution en cours</b> — elle continue en arrière-plan.'],
  paused: ['#fffbeb', '#d97706', '#92400e', '⏸ <b>Exécution en pause</b> — aucune action en cours.'],
  stopped: ['#fef2f2', '#dc2626', '#991b1b', '⏹ <b>Exécution arrêtée</b> — corrige le test puis 🔁 Relancer depuis la carte « Exécution arrêtée ».'],
  suspended: ['#eff6ff', '#2563eb', '#1e3a8a', '💤 <b>Exécution suspendue</b> — reprise possible depuis la carte « Exécution suspendue ».']
};
/** Bandeau « Revenir à l'onglet d'exécution / d'origine » : affiché quand on regarde un autre onglet, ou après un arrêt / une suspension. */
let rtbGen = 0; // chaque mise à jour annule les précédentes encore en attente (sinon un ancien état « en cours » réapparaît après la fin)
async function runTabBarUpdate(activeId) {
  const gen = ++rtbGen;
  let bar = $('runTabBar');
  if (runTabId != null && runTabs.exec == null) runTabs.exec = runTabId;
  const st = runTabs.status || (runTabId != null ? 'running' : null);
  const exec = runTabs.exec, origin = runTabs.origin;
  const twoTabs = origin != null && exec != null && origin !== exec;
  const show = !!st && exec != null && (st === 'stopped' || st === 'suspended' || activeId !== exec || twoTabs);
  if (!show) { if (bar) bar.hidden = true; return; }
  if (!bar) { bar = document.createElement('div'); bar.id = 'runTabBar'; $('runDock').before(bar); bar.addEventListener('click', onRunTabBarClick); }
  const info = async (id) => { if (id == null) return null; try { const t = await chrome.tabs.get(id); return t; } catch (_) { return null; } };
  const [te, to] = await Promise.all([info(exec), twoTabs ? info(origin) : null]);
  if (gen !== rtbGen) return; // une mise à jour plus récente a eu lieu pendant l'attente
  // Onglet d'exécution fermé : l'exécution est close, le bandeau « revenir à l'onglet » n'a plus d'objet
  if (!te) { runTabs.status = null; runTabs.origin = null; runTabs.exec = null; bar.hidden = true; return; }
  if (runTabs.status !== st && !(runTabs.status == null && st === 'running' && runTabId != null)) return runTabBarUpdate(activeId);
  const name = (t) => { if (!t) return ''; let h = ''; try { h = new URL(t.url).host; } catch (_) { /* url interne */ } return esc(String(t.title || h || 'onglet').slice(0, 40)); };
  const [bg, bd, fg, txt] = RTB_TXT[st] || RTB_TXT.running;
  bar.style.cssText = `background:${bg};border-top:2px solid ${bd};color:${fg};padding:6px 10px;font-size:12px;display:flex;gap:8px;align-items:center;flex-wrap:wrap`;
  const btn = 'border:1px solid ' + bd + ';background:#fff;border-radius:6px;padding:3px 8px;cursor:pointer';
  const execLbl = st === 'stopped' ? '↩ Onglet où elle s’est arrêtée' : st === 'suspended' ? '↩ Onglet de l’exécution suspendue' : '↩ Revenir à l’onglet d’exécution';
  bar.innerHTML = `<span data-rtb="txt">${txt}</span>`
    + `<button type="button" id="runTabBack" data-rtb="exec" style="${btn}" ${!te || activeId === exec ? 'disabled' : ''} title="${te ? name(te) : 'Onglet fermé'}">${execLbl}${te ? ' « ' + name(te) + ' »' : ' (fermé)'}${te && activeId === exec ? ' ✔' : ''}</button>`
    + (twoTabs ? `<button type="button" id="runTabOrigin" data-rtb="origin" style="${btn}" ${!to || activeId === origin ? 'disabled' : ''} title="Onglet d’où l’exécution a été lancée">↩ Onglet d’origine${to ? ' « ' + name(to) + ' »' : ' (fermé)'}${to && activeId === origin ? ' ✔' : ''}</button>` : '')
    + (st === 'stopped' || st === 'suspended' ? `<button type="button" data-rtb="close" style="${btn}" title="Masquer ce bandeau">✕</button>` : '');
  bar.dataset.status = st;
  bar.hidden = false;
}
async function onRunTabBarClick(e) {
  const b = e.target.closest('button[data-rtb]'); if (!b) return;
  const k = b.dataset.rtb;
  if (k === 'close') { runTabs.status = null; runTabs.origin = null; runTabs.exec = null; const bar = $('runTabBar'); if (bar) bar.hidden = true; return; }
  const id = k === 'origin' ? runTabs.origin : runTabs.exec;
  if (!(await focusRunTab(id))) { add('err', k === 'origin' ? 'L’onglet d’origine a été fermé.' : 'L’onglet d’exécution a été fermé.'); runTabBarRefresh(); }
}
if (chrome.tabs && chrome.tabs.onActivated) chrome.tabs.onActivated.addListener(({ tabId }) => runTabBarUpdate(tabId));
if (chrome.tabs && chrome.tabs.onRemoved) chrome.tabs.onRemoved.addListener(() => setTimeout(runTabBarRefresh, 100));

/** Sauvegarde dans le scénario les modifications faites aux cas (éditeur, aperçu E2E) avant de les exécuter : on exécute toujours ce qui est enregistré. */
async function persistEditsBeforeRun(meta) {
  if (!lastSuite || !lastSuite.scenarioId || (meta && meta.sc)) return;
  try {
    const sc = await getScenario(lastSuite.scenarioId); if (!sc) return;
    const saved = new Map((sc.suite.testCases || []).map(t => [t.id, caseSigOf(t)]));
    const cur = lastSuite.testCases || [];
    const changed = cur.length !== saved.size || cur.some(t => saved.get(t.id) !== caseSigOf(t));
    if (!changed) return;
    const n = await saveScenario({ id: sc.id, suite: lastSuite, agentId: sc.agentId });
    lastSuite.scenarioVersion = n.version;
    add('sys', `💾 Modifications enregistrées dans le scénario « ${n.name} » (version ${n.version}) avant l’exécution.`);
  } catch (e) { add('err', 'Sauvegarde du scénario avant exécution impossible : ' + e.message); }
}

/** Campagne : environnement figé pour toute la durée + modifications sauvegardées avant le lancement. */
async function runCampaign(cases, meta = {}) {
  if (run || !cases.length) return null;
  if (typeof discretRedirect === 'function' && await discretRedirect(cases, meta)) return null; // 🫥 mode discret : l'exécution continue dans la mini-fenêtre (discret.js)
  const tab = await getTab();
  runTabId = tab.id;
  try {
    await runTabsStart(tab.id, !!meta.resume);
    payRunOn = !!($('payRun') && $('payRun').checked); if ($('payRun')) $('payRun').checked = false; // valable pour ce lancement seulement
    const pin = await envPinStart(tab && tab.id);
    payRunEnv = payRunOn ? await payStartGate(tab, pin) : null;
    if (payRunOn && !payRunEnv) return null;
    const bad = await envPreflight(cases, tab);
    if (bad) { add('err', bad); return null; }
    if (pin) add('sys', `🔒 Environnement verrouillé pendant toute l’exécution : ${pin.label} (${pin.host}).`);
    if (payRunOn) add('sys', `💳 Validation de la commande et paiement AUTORISÉS pour ce lancement (carte de test uniquement, environnement hors production : ${payRunEnv.label} — ${payRunEnv.host}).`);
    add('sys', '🧷 L’exécution reste liée à cet onglet : tu peux changer d’onglet ou de page, elle continue en arrière-plan.');
    await persistEditsBeforeRun(meta);
    return await runCampaignInner(cases, meta);
  } finally { envPinEnd(); runTabId = null; payRunOn = false; payRunEnv = null; runTabsEnd(); if (typeof payRunRefresh === 'function') payRunRefresh(); }
}

async function runCampaignInner(cases, meta = {}) {
  legalSeen = new Set();
  if (typeof pcSeen !== 'undefined') pcSeen = new Set();
  if (run || !cases.length) return null;
  campaignStop = false; userStopRequested = false;
  const RS = meta.resume || null; // reprise après arrêt (resume.js)
  if (typeof clearSuspended === 'function') clearSuspended();
  // Vider le panier : option de CE lancement uniquement, désactivée par défaut (la case est remise à zéro après)
  const emptyCartRun = !!($('emptyCartRun') && $('emptyCartRun').checked);
  if ($('emptyCartRun')) $('emptyCartRun').checked = false;
  // Prérequis : un cas « suite de » a besoin du cas qui le précède dans le parcours → ajouté s'il n'est pas sélectionné
  const order = (t) => lastSuite.testCases.indexOf(t);
  const list = [...cases];
  const added = [];
  cases.forEach(t => dependencyChain(lastSuite, t).forEach(d => { if (!list.includes(d) && !(RS && RS.priorPass.has(d.id))) { list.push(d); added.push(d.id); } }));
  list.sort((a, b) => order(a) - order(b));
  if (added.length) add('sys', `↪ Prérequis ajoutés automatiquement (le parcours est enchaîné) : ${[...new Set(added)].join(', ')}`);
  const c = { title: (meta.title || lastSuite.stories.map(s => s.key).filter(Boolean).join(', ') || 'Cas de test') + ` — ${list.length} cas`, startedAt: RS ? RS.startedAt : new Date().toISOString(), runs: RS ? RS.baseRuns.slice() : [], notRun: [], blocked: [] };
  if (RS) { c.resumed = (RS.prevResumed || 0) + 1; c.title += ' (repris après modification)'; }
  c.agent = lastSuite.agent || null;
  add('sys', `▶ Campagne : ${list.length} cas à exécuter dans l’onglet actif, dans l’ordre du parcours`);
  skipIds = new Set(); skipCurrent = false;
  const dock = document.getElementById('runDock');
  dock.onclick = onRunBarClick; // barre fixe en bas, au-dessus de la saisie
  runCtl = { bar: dock, list, current: null, paused: false, pendingIds: list.map(x => x.id) };
  refreshRunBar();
  const results = {};
  let prev = null; // dernier run exécuté (pour l'enchaînement)
  let lastT = null, lastR = null;
  if (RS) { RS.priorVerdicts.forEach((v, id) => { results[id] = { verdict: v }; }); prev = RS.prev || null; }
  for (let i = 0; i < list.length; i++) {
    const t = list[i];
    if (campaignStop) { c.notRun.push(t.id); continue; }
    if (runCtl) runCtl.pendingIds = list.slice(i).map(x => x.id);
    if (skipIds.has(t.id)) {
      skipIds.delete(t.id); results[t.id] = { verdict: 'IGNORÉ' }; c.notRun.push(t.id);
      t.lastResult = { verdict: 'IGNORÉ', passed: 0, total: t.steps.length, at: new Date().toISOString() };
      add('sys', `⏭ ${t.id} passé à la demande.`); refreshRunBar(); continue;
    }
    // Pause : on attend la reprise (ou l'arrêt) avant de lancer le cas suivant ; on peut modifier les cas entre-temps
    while (runCtl && runCtl.paused && !stopFlag && !campaignStop) { refreshRunBar(); await new Promise(res => setTimeout(res, 400)); }
    if (campaignStop) { c.notRun.push(t.id); continue; }
    if (runCtl) { runCtl.current = t.id; refreshRunBar(); }
    const dep = t.dependsOn ? results[t.dependsOn] : null;
    if (t.dependsOn && dep && dep.verdict !== 'PASS') {
      const reason = `prérequis ${t.dependsOn} ${dep.verdict === 'BLOQUÉ' ? 'bloqué' : 'en échec'}`;
      results[t.id] = { verdict: 'BLOQUÉ' }; c.notRun.push(t.id); c.blocked.push({ id: t.id, reason });
      await syncAlmStatus(t, { verdict: 'BLOQUÉ', steps: [] }, reason);
      t.lastResult = { verdict: 'BLOQUÉ', passed: 0, total: t.steps.length, at: new Date().toISOString() };
      add('sys', `⛔ ${t.id} non exécuté : ${reason}`);
      continue;
    }
    // MAJ en direct : un scénario modifié depuis un autre écran est repris avant le démarrage de ce cas
    if (meta.sc) {
      const fresh = await getScenario(meta.sc.id);
      const fc = fresh && (fresh.suite.testCases || []).find(x => x.id === t.id);
      if (applyLiveCase(t, fc)) add('sys', `🔄 Cas ${t.id} mis à jour depuis le scénario avant son exécution.`);
    }
    if (t.modifiedAt && (!t.appliedAt || t.appliedAt < t.modifiedAt)) {
      t.appliedAt = new Date().toISOString();
      add('sys', `🔄 MAJ appliquée au cas ${t.id} (modifié à ${new Date(t.modifiedAt).toLocaleTimeString((self.qaLoc ? self.qaLoc() : 'fr-FR'), { hour: '2-digit', minute: '2-digit' })}) : exécution avec la version à jour.`);
    }
    // 🧭 Page validée affichée ? sinon recherche dans les onglets, sinon on te demande de t'y placer (cas sans adresse de départ)
    let epRes = null;
    if (typeof epEnsure === 'function' && t.pages && t.pages.length) {
      const rootStart = ((dependencyChain(lastSuite, t)[0]) || {}).startUrl;
      epRes = await epEnsure(t, !!(t.dependsOn && dep && prev && prev.caseId === t.dependsOn), !!(t.startUrl || rootStart));
      if (epRes && epRes.skip) {
        const reason = epRes.reason;
        results[t.id] = { verdict: 'BLOQUÉ' }; c.notRun.push(t.id); c.blocked.push({ id: t.id, reason });
        t.lastResult = { verdict: 'BLOQUÉ', passed: 0, total: t.steps.length, at: new Date().toISOString() };
        add('sys', `⛔ ${t.id} non exécuté : ${reason}`);
        continue;
      }
    }
    const caseStartedAt = new Date().toISOString();
    const p = caseToPlan(t, lastSuite);
    // Enchaîné : on continue dans la page laissée par le prérequis (pas de rechargement, valeurs mémorisées reprises)
    const chained = !!(t.dependsOn && dep && prev && prev.caseId === t.dependsOn);
    if (chained) { p.chained = true; p.initialVars = { ...(prev.vars || {}) }; }
    else {
      p.freshStart = true; // repart d'une page rechargée
      // Panier vide avant chaque rejeu à froid (Options → Exécution) : sinon le montant et les produits seraient faux
      if (emptyCartRun) { p.steps.unshift({ ...EMPTY_CART_STEP, site: null, squad: null, hint: '', figma: null }); if (Array.isArray(p.replay)) p.replay = [[], ...p.replay]; }
      if (!p.startUrl) { const root = dependencyChain(lastSuite, t)[0]; p.startUrl = (root && root.startUrl) || new URL('accueil', (await activeEnv()).url).href; }
    }
    if (epRes && epRes.tab && !chained) { p.startUrl = epRes.url; p.freshStart = false; } // la page validée est déjà affichée : on joue dessus, sans repartir de l'accueil
    if (RS && RS.mode === 'step' && RS.caseId === t.id && !RS.consumed) {
      RS.consumed = true; p.freshStart = false; p.chained = true; p.startUrl = null;
      p.resumeFrom = RS.from; p.resumeSkip = RS.skip; p.resumePrev = RS.steps; p.initialVars = { ...(RS.vars || {}) };
    }
    // Sources des modifications en direct : éditeur des cas (mémoire), scénario enregistré (🗂), QA-ALM (cas reçus du Lab)
    liveInit(p, t, [
      async () => (lastSuite && (lastSuite.testCases || []).find(x => x.id === t.id)) || t,
      meta.sc ? async () => { const f = await getScenario(meta.sc.id); return f && (f.suite.testCases || []).find(x => x.id === t.id); } : null,
      t.fromAlm && typeof almLiveSource === 'function' ? almLiveSource(t) : null
    ], lastSuite);
    add('sys', `— Cas ${i + 1}/${list.length} : ${t.id}${chained ? ' (↪ suite de ' + t.dependsOn + ', même page)' : ''}${added.includes(t.id) ? ' — prérequis' : ''} —`);
    const planEl = renderPlan(p, false);
    if (runCtl) { runCtl.plan = p; refreshRunBar(); }
    const r = await runPlan(p, planEl);
    if (runCtl) runCtl.plan = null;
    if (skipCurrent) { r.verdict = 'IGNORÉ'; skipCurrent = false; stopFlag = false; add('sys', `⏭ ${t.id} passé en cours d’exécution.`); }
    else if (userStopRequested && r.verdict !== 'PASS') { r.verdict = 'ARRÊTÉ'; r.stopped = true; } // arrêt manuel : ni succès ni échec, à relancer après correction
    if (runCtl) { runCtl.current = null; refreshRunBar(); }
    r.caseId = t.id; if (chained) r.chainedFrom = t.dependsOn;
    if (p.liveChanged) { r.liveModified = true; try { const fc = await p.liveFetch(); if (fc && fc !== t) applyLiveCase(t, fc); } catch (_) { /* cas source indisponible */ } t.replay = null; }
    { let cur = null; try { cur = p.liveFetch ? await p.liveFetch() : null; } catch (_) { /* ignoré */ }
      if ((cur && p.liveBase && caseSigOf(cur) !== p.liveBase.sig) || (!p.liveBase && t.modifiedAt && t.modifiedAt > caseStartedAt)) { r.majDuring = true; add('sys', `⚠ ${t.id} a été modifié pendant son exécution (après l’étape en cours) : la nouvelle version sera appliquée au prochain passage.`); } }
    results[t.id] = r; prev = r; lastT = t; lastR = r;
    await syncAlmStatus(t, r);
    if (r.verdict !== 'PASS' && r.verdict !== 'IGNORÉ' && (await failPolicy()).campaign === 'stop') {
      campaignStop = true;
      add('sys', '⏹ Campagne arrêtée au premier cas en échec (réglage Options → Exécution)');
    }
    t.lastResult = { verdict: r.verdict, passed: r.steps.filter(s => s.status === 'pass').length, total: r.steps.length, at: r.finishedAt };
    if (r.verdict === 'PASS' && !p.liveChanged) t.replay = { hash: stepsHash(t), steps: buildReplay(r), at: r.finishedAt };
    c.runs.push(r);
    add('bot', `${r.verdict === 'PASS' ? '✅' : r.verdict === 'ARRÊTÉ' ? '⏹' : '❌'} ${t.id} : ${r.verdict} (${t.lastResult.passed}/${t.lastResult.total}) — ${runSpeedLine(r)}`);
    if (p.proof && typeof proofAttach === 'function') { try { await proofAttach(add('bot', '', true), r, p, new Date(r.startedAt).toISOString().slice(0, 16).replace(/[:T]/g, '-')); } catch (e) { add('err', '📎 Preuves : ' + e.message); } }
  }
  c.finishedAt = new Date().toISOString();
  let suspended = null;
  if (campaignStop) { try { suspended = await buildSuspended(c, list, results, lastT, lastR, meta, RS); } catch (e) { add('err', 'Point d’arrêt non conservé : ' + e.message); } }
  if (runCtl) { runCtl.bar.innerHTML = ''; runCtl.bar.__html = ''; runCtl.bar.hidden = true; runCtl = null; add('sys', 'Exécution terminée.'); }
  skipIds = new Set();
  setBusy(false);
  if (editor) editor.refresh();
  try { saveSuite(lastSuite); } catch (_) { /* brouillon non sauvegardé */ }
  const llmTot = c.runs.reduce((n, r) => n + ((r.stats && r.stats.llmCalls) || 0), 0), rep = c.runs.reduce((n, r) => n + ((r.stats && r.stats.replayedSteps) || 0), 0);
  add('sys', `⏱ Campagne en ${Math.round((new Date(c.finishedAt) - new Date(c.startedAt)) / 1000)} s · ${llmTot} appel(s) IA${rep ? ` · ⚡ ${rep} étape(s) rejouée(s) sans IA` : ''}`);
  showCampaignResult(c, meta.sc);
  maybeSendResults(c, meta.sc, meta.trigger || 'manuel');
  await maybeSaveLocal(c, meta.sc, meta.trigger || 'manuel', false);
  if (suspended) renderSuspendCard(suspended);
  return c;
}

/** 💾 Dépôt local : enregistrement automatique (si activé) ou à la demande (clic → peut redemander l'accès). */
async function maybeSaveLocal(c, sc, trigger, interactive) {
  try {
    const cfg = await getResultsStoreConfig();
    let st = await rsStatus();
    if (!interactive && (!st.configured || cfg.auto === false)) return false;
    if (interactive && !st.configured) { await rsPickDir(); st = await rsStatus(); }
    const r = await rsSaveCampaign(c, sc, trigger, interactive);
    add('sys', `💾 Résultats enregistrés dans le dépôt local : ${r.path} (historique.csv et index.html mis à jour)`);
    return true;
  } catch (e) {
    if (e.name === 'AbortError') return false; // choix du dossier annulé
    add(interactive ? 'err' : 'sys', '💾 Dépôt local : ' + e.message);
    return false;
  }
}

/** Envoie le résultat à n8n si l'option est active (diffusion e-mail / Teams / Slack côté n8n). */
async function maybeSendResults(c, sc, trigger, force) {
  const cfg = await getN8nConfig();
  // Envoi automatique si l'option est cochée OU si une adresse de notification est renseignée (résultat par e-mail)
  if (!cfg.baseUrl || (!cfg.sendResults && !cfg.notifyEmail && !force)) return false;
  try {
    const html = campaignHtml(typeof compactCampaign === 'function' ? compactCampaign(c) : c);
    await n8nSendResults(campaignSummaryForN8n(c, sc, trigger, html));
    add('sys', '📤 Résultat envoyé à n8n (diffusion selon ta configuration n8n).');
    return true;
  } catch (e) { add('err', 'Envoi à n8n impossible : ' + e.message); return false; }
}

/** Résultats au format Playwright (JSON reporter + exécutions + anomalies), exploitable par un script ou un outil de reporting. */
function toPlaywrightResults(c) {
  const PW = { PASS: ['expected', 'passed'], FAIL: ['unexpected', 'failed'] };
  const suites = {};
  c.runs.forEach(r => {
    const title = (r.plan && r.plan.jiraKey ? r.plan.jiraKey + ' · ' : '') + (r.plan && r.plan.jiraSummary || 'Cas sans exigence');
    const [exp, st] = PW[r.verdict] || ['skipped', 'skipped'];
    const errors = r.steps.map((s, i) => (s.status === 'fail' || s.status === 'blocked') ? { message: `Étape ${i + 1} : ${s.reason || s.status}` } : null).filter(Boolean);
    const dur = Date.parse(r.finishedAt || '') - Date.parse(r.startedAt || '');
    (suites[title] = suites[title] || []).push({
      title: r.caseId + ' ' + (r.plan ? r.plan.title.replace(/^[^—]+—\s*/, '') : ''),
      ok: r.verdict === 'PASS',
      tests: [{ projectName: 'QA007', expectedStatus: 'passed', status: exp, results: [{ status: st, duration: isFinite(dur) ? dur : 0, errors, steps: r.steps.map((s, i) => ({ title: `${i + 1}. ${s.action}`, expected: s.expected, status: s.status, error: s.status === 'fail' ? (s.reason || '') : undefined })) }] }]
    });
  });
  const all = c.runs;
  return {
    config: { projectName: 'QA007', run: c.title, date: c.startedAt, finishedAt: c.finishedAt || null },
    stats: { expected: all.filter(r => r.verdict === 'PASS').length, unexpected: all.filter(r => r.verdict === 'FAIL').length, skipped: all.filter(r => r.verdict !== 'PASS' && r.verdict !== 'FAIL').length, flaky: 0 },
    suites: Object.entries(suites).map(([title, specs]) => ({ title, specs })),
    executions: all.map(r => ({ caseId: r.caseId, verdict: r.verdict, startedAt: r.startedAt, finishedAt: r.finishedAt || null, steps: r.steps.map((s, i) => ({ index: i + 1, action: s.action, expected: s.expected, status: s.status, reason: s.reason || '' })) })),
    anomalies: all.flatMap(r => buildAnomalies(r).map(a => ({ caseId: r.caseId, type: a.type, titre: a.titre, gravite: a.gravite, etape: a.etape, url: a.url || '', repro: a.repro || '', attendu: a.attendu || '', obtenu: a.obtenu || '', preuves: a.preuves || [], jira: '' })))
  };
}

/** Cas cochés → boîte de réception QA-ALM (chrome.storage). QA-ALM les importe dans le dossier choisi. */
async function sendCasesToAlm(cases, suite) {
  const { almInbox = {} } = await chrome.storage.local.get('almInbox');
  const keep = (almInbox.cases || []).filter(c => !cases.some(x => x.id === c.id));
  const stories = [...(almInbox.stories || [])];
  (suite.stories || []).forEach(st => { if (st.key && !stories.some(x => x.key === st.key)) stories.push({ key: st.key, summary: st.summary || '', acceptanceCriteria: st.acceptanceCriteria || [] }); });
  const ag = await getActiveAgent().catch(() => null);
  const slim = cases.map(t => ({ id: t.id, squad: ag && ag.kind !== 'orchestrator' ? ag.id : '', storyKey: t.storyKey || null, title: t.title, priority: t.priority, type: t.type, criteria: t.criteria || [], preconditions: t.preconditions || '', data: t.data || '', startUrl: t.startUrl || '', automatable: t.automatable !== false, steps: (t.steps || []).map(s => ({ action: s.action, expected: s.expected })) }));
  await chrome.storage.local.set({ almInbox: { createdAt: new Date().toISOString(), cases: [...keep, ...slim], stories } });
  add('sys', `📤 ${slim.length} cas envoyé(s) vers QA-ALM. Ouvre QA-ALM : la boîte de réception propose de les importer dans le dossier de ton choix.`);
}

function showCampaignResult(c, sc) {
  const st = campaignStats(c);
  const stamp = c.startedAt.slice(0, 16).replace(/[:T]/g, '-');
  const name = 'campagne-' + slug(c.title) + '-' + stamp;
  const el = add('plan', `<h3>📊 Résultats de la campagne</h3>
    <div style="font-size:15px;margin:4px 0"><b style="color:#15803d">${st.pass} PASS</b> · <b style="color:#e31e24">${st.fail} FAIL</b> · ${st.total} cas · ${st.anos} anomalie(s) à créer</div>
    <table class="res"><tr><th>Cas</th><th>Verdict</th><th>Étapes</th><th>Constat</th></tr>
    ${c.runs.map(r => { const f = r.steps.find(s => s.status === 'fail'); return `<tr><td>${esc(r.caseId)}</td><td>${r.verdict === 'PASS' ? '✅' : '❌'} ${r.verdict}</td><td>${r.steps.filter(s => s.status === 'pass').length}/${r.steps.length}</td><td>${esc(f ? f.reason : (r.error || ''))}</td></tr>`; }).join('')}</table>
    ${(c.blocked || []).length ? `<div class="warn-t">⛔ Non exécutés car leur prérequis a échoué : ${(c.blocked).map(b => esc(b.id + ' (' + b.reason + ')')).join(', ')}</div>` : ''}
    ${c.notRun.filter(id => !(c.blocked || []).some(b => b.id === id)).length ? `<div class="meta">Non exécutés (arrêt) : ${esc(c.notRun.filter(id => !(c.blocked || []).some(b => b.id === id)).join(', '))}</div>` : ''}
    <div class="sh">📥 Télécharger les résultats</div>
    <div class="acts"><button class="primary" data-a="html">⬇ Rapport HTML (captures + anomalies)</button><button data-a="csv">⬇ Résultats (CSV)</button><button data-a="anos">⬇ Anomalies (CSV)</button><button data-a="pwres" title="Tests, exécutions et anomalies au format Playwright (JSON)">⬇ Résultats Playwright</button><button data-a="json">⬇ JSON</button><button data-a="n8n" title="Diffuser via n8n (e-mail, Teams, Slack)">📤 Envoyer à n8n</button><button data-a="repo" title="Enregistrer dans le dossier de dépôt local (rapport, CSV, JSON, historique)">💾 Dépôt local</button></div>
    <div class="sh">🐞 Anomalies à créer manuellement</div>
    <div class="anos"></div>`, true);
  el.dataset.runAt = c.startedAt || ''; el.dataset.runEnd = c.finishedAt || '';
  el.querySelector('[data-a=html]').onclick = () => download(campaignHtml(c), name + '.html', 'text/html');
  el.querySelector('[data-a=repo]').onclick = async (ev) => { ev.target.disabled = true; const ok = await maybeSaveLocal(c, sc, 'enregistré à la demande', true); ev.target.textContent = ok ? '✔ Enregistré' : '💾 Dépôt local'; ev.target.disabled = false; };
  el.querySelector('[data-a=n8n]').onclick = async (ev) => { ev.target.disabled = true; const ok = await maybeSendResults(c, sc, 'envoyé à la demande', true); ev.target.textContent = ok ? '✔ Envoyé à n8n' : '📤 Envoyer à n8n'; ev.target.disabled = false; };
  el.querySelector('[data-a=csv]').onclick = () => download(campaignCsv(c), name + '-resultats.csv', 'text/csv');
  el.querySelector('[data-a=anos]').onclick = () => download(campaignAnomaliesCsv(c), name + '-anomalies.csv', 'text/csv');
  el.querySelector('[data-a=json]').onclick = () => download(JSON.stringify({ ...c, runs: c.runs.map(r => ({ ...r, steps: r.steps.map(({ screenshot, shotBefore, ...x }) => x) })) }, null, 2), name + '.json', 'application/json');
  el.querySelector('[data-a=pwres]').onclick = () => download(JSON.stringify(toPlaywrightResults(c), null, 2), name + '-playwright.json', 'application/json');
  const box = el.querySelector('.anos');
  const all = c.runs.flatMap(r => buildAnomalies(r).map(a => ({ a, r })));
  if (!all.length) box.innerHTML = '<div class="meta">Aucune anomalie 🎉</div>';
  all.forEach(({ a, r }) => {
    const d = document.createElement('div');
    d.className = 'ano-row';
    d.innerHTML = `<b>${esc(r.caseId)} · ${esc(a.id)}</b> ${esc(a.titre)}<div class="meta">${esc(a.type)} · ${esc(a.gravite)}</div><button>📋 Copier pour Jira</button>`;
    d.querySelector('button').onclick = async (ev) => { await navigator.clipboard.writeText(anomalyText(a)); ev.target.textContent = '✔ Copié'; };
    if (typeof anomalyHtmlButton === 'function') anomalyHtmlButton(d, a, { title: (r.plan && r.plan.title) || r.caseId || name, source: 'campagne' });
    box.appendChild(d);
  });
}

/** Contrôles choisis dans « Contrôles à ajouter au plan Libre » : consignes ajoutées à la demande envoyée au modèle. */
function freeChecksText() {
  const g = (i) => document.getElementById(i), o = [];
  if (g('fcCalc') && g('fcCalc').checked) o.push('Vérifier le calcul : recalcule sous-total, remises, frais de livraison et total à partir des prix affichés et compare avec le total affiché (assertion explicite à chaque étape où un montant apparaît). N’invente aucune règle de remise absente de la page ou de la spécification.');
  if (g('fcCart') && g('fcCart').checked) o.push('Vérifier le panier : articles, quantités, prix unitaires et total du panier avant de poursuivre (assertion), puis après chaque modification de quantité ou ajout/retrait.');
  if (g('fcPay') && g('fcPay').value) o.push(`Choisir le mode de paiement « ${g('fcPay').value} » et vérifier qu’il est bien sélectionné et que le récapitulatif l’affiche ; s’il n’est pas proposé, le signaler (ne pas en choisir un autre sans le dire). Ne pas valider le paiement final si l’option paiement n’est pas autorisée.`);
  if (g('fcShip') && g('fcShip').value) o.push(`Choisir le mode de livraison « ${g('fcShip').value} » et vérifier que les frais, le délai ou le créneau affichés sont cohérents avec le récapitulatif ; s’il n’est pas proposé, le signaler.`);
  return o.length ? '[Contrôles demandés par la testeuse, à intégrer au plan]\n- ' + o.join('\n- ') : '';
}
async function onSend() {
  const text = $('input').value.trim();
  if (!text || run) return;
  if (!text.includes('Scénario à faire :') && isReplayIntent(text)) { $('input').value = ''; add('user', text); return replayFromChat(text); }
  if (mode === 'scn') { $('input').value = ''; const c = await openScenariosCard(); if (c) { c.querySelector('[name=q]').value = text; c.querySelector('[name=q]').dispatchEvent(new Event('input')); } return; }
  if (mode === 'learn' || mode === 'models') {
    if (mode === 'models') { $('input').value = ''; const c = await openModelsCard(); if (c) { c.querySelector('[name=q]').value = text; c.querySelector('[name=q]').dispatchEvent(new Event('input')); } }
    return;
  }
  if (mode === 'jira') {
    $('input').value = '';
    const card = await openJiraSearch();
    if (card) { card.querySelector('[name=text]').value = text; card.querySelector('[data-js=go]').click(); }
    return;
  }
  if (mode === 'tc') {
    $('input').value = '';
    add('user', text);
    return onSendTestCases(text);
  }
  $('input').value = '';
  add('user', text);
  const tab = await getTab();
  const pastRuns = await recallRuns(text + ' ' + (plan ? plan.title : ''));
  const agent = await getActiveAgent();
  const fa = freeAnalyse(text), fcTxt = freeChecksText();
  chat.push({ role: 'user', content: `${text}\n\n[Contexte : onglet actif = ${tab?.url || 'inconnu'}]` + (fa.line ? '\n' + fa.line : '') + (fcTxt ? '\n' + fcTxt : '') + (pastRuns ? `\n\n[Historique des exécutions similaires, mémoire locale du navigateur]\n${pastRuns}\nUtilise-le pour remplir "hints" (conseils concrets) dans le plan.` : '') });
  if (pastRuns) add('sys', `🧠 ${pastRuns.split('\n\n---\n\n').length} exécution(s) passée(s) similaire(s) jointe(s) au plan`);
  setBusy(true);
  const n8n = await getN8nConfig();
  const thinking = add('sys', n8n.enabled ? 'L’agent n8n lit Jira et la mémoire des tests…' : 'L’IA rédige le plan…');
  try {
    let res;
    if (n8n.enabled) {
      res = await n8nPost('qa-agent/plan', { sessionId, message: text + (fcTxt ? '\n' + fcTxt : ''), agent: { id: agent.id, name: agent.name, kind: agent.kind, scope: agent.scope }, pageUrl: tab?.url || '', currentPlan: plan, pastRuns });
      chat.push({ role: 'assistant', content: JSON.stringify(res) });
    } else {
      const raw = await callLLM(await getPrompt('plan') + await agentDesignContext(agent) + `\nLe plan ne couvre QUE le périmètre de l’agent actif (${agent.name}) ; hors périmètre, signale-le dans reply sans créer d’étape.`, chat, { maxTokens: 3000 });
      chat.push({ role: 'assistant', content: raw });
      res = parseJSON(raw);
    }
    thinking.remove();
    if (res.reply) add('bot', res.reply + (res.sources && res.sources.length ? '\n📎 Sources : ' + res.sources.join(', ') : ''));
    renderComprehension(res.comprehension);
    if (res.plan && Array.isArray(res.plan.steps) && res.plan.steps.length) {
      plan = res.plan;
      plan.agent = { id: agent.id, name: agent.name, icon: agent.icon, kind: agent.kind };
      if (res.jiraKey && !plan.jiraKey) plan.jiraKey = res.jiraKey;
      if (res.jiraSummary && !plan.jiraSummary) plan.jiraSummary = res.jiraSummary;
      if (Array.isArray(res.knownBugs) && res.knownBugs.length) plan.knownBugs = res.knownBugs;
      renderPlan(plan);
    }
  } catch (e) {
    thinking.remove();
    add('err', e.message);
    chat.pop();
  } finally { setBusy(false); }
}

// ---------------- Phase 2 : exécution pilotée ----------------
// AGENT_SYSTEM : défini dans prompts.js (modifiable via la page Agents)

function snapshotToText(s) {
  const lines = s.elements.map(e => {
    const bits = [`[${e.ref}] ${e.tag}${e.role ? '/' + e.role : ''}${e.type ? ':' + e.type : ''}`];
    if (e.text) bits.push(`"${e.text}"`);
    if (e.label && e.label !== e.text) bits.push(`label="${e.label}"`);
    if (e.placeholder) bits.push(`placeholder="${e.placeholder}"`);
    if (e.testid) bits.push(`testid=${e.testid}`);
    if (e.href) bits.push(`href=${e.href}`);
    if (e.disabled) bits.push('(désactivé)');
    if (e.inFocus) bits.unshift('⟦BLOC⟧');
    if (!e.inViewport) bits.push('(hors écran)');
    return bits.join(' ');
  });
  const framesTxt = (s.frames || []).map(f => `\n\n--- Cadre ${f.frameId} (iframe ${f.url}) — refs « ${f.frameId}:n » — texte :\n${(f.text || '').slice(0, 2500)}`).join('');
  const lg = s.login, lgTxt = lg ? `PAGE DE CONNEXION DÉTECTÉE (${lg.kind === 'email-only' ? 'connexion en deux étapes : e-mail d’abord, mot de passe après « Continuer »' : lg.kind === 'password' ? 'mot de passe seul : l’e-mail a déjà été saisi' : 'e-mail + mot de passe'}) : ${lg.emailRef != null ? 'champ e-mail [' + lg.emailRef + '] ; ' : ''}${lg.passwordRef != null ? 'champ mot de passe [' + lg.passwordRef + '] ; ' : ''}${lg.buttonRef != null ? 'bouton « ' + lg.buttonLabel + ' » [' + lg.buttonRef + ']' : 'bouton non repéré (touche Entrée)'}\n` : '';
  const fcTxt = (s.focus || []).length ? 'BLOC DE FOCUS (sélecteurs CSS traduits pour toi) : ' + s.focus.map(f => f.bad ? `« ${f.sel} » = sélecteur invalide` : f.found ? `« ${f.sel} » = ${f.tag}${f.text ? ' « ' + f.text + ' »' : ''} (trouvé ; ses éléments sont marqués ⟦BLOC⟧)` : `« ${f.sel} » = INTROUVABLE dans la page : conclus "fail" en le disant, sans deviner un autre élément`).join(' ; ') + '\n' : '';
  return `${lgTxt}${fcTxt}URL : ${s.url}\nTitre : ${s.title}\nÉléments interactifs :\n${lines.join('\n')}\n\nTexte visible (extrait) :\n${s.text}${framesTxt}`;
}

/** Remplace localement {{email}}, {{password}}, {{email:id}}, {{password:id}} (comptes) et {{var.nom}} (valeurs mémorisées). */
/** Crée à la demande l'identité yopmail de l'exécution (une par exécution). */
function ensureYop(vars) {
  if (!vars.yopmail_email) {
    const y = genYopmail((run && run.agent && run.agent.id) || 'qa');
    vars.yopmail_email = y.email; vars.yopmail_login = y.login; vars.yopmail_inbox = y.inbox;
    Object.defineProperty(vars, '__yopPassword', { value: y.password, enumerable: false, writable: true });
    add('sys', `📧 Adresse de test générée : ${y.email} (boîte : ${y.inbox})`);
  }
  return vars;
}

async function fillSecrets(text, vars = {}) {
  const accounts = await getAccounts();
  if (/\{\{yopmail\./.test(text)) ensureYop(vars);
  let out = withVars(text, vars).replace(/\{\{yopmail\.password\}\}/g, () => vars.__yopPassword || '');
  out = out.replace(/\{\{(email|password)(?::([\w-]+))?\}\}/g, (m, field, id) => {
    const acc = accounts.find(a => a.id === (id || 'client'));
    if (!acc || !acc[field]) throw new Error(`Compte de test « ${id || 'client'} » incomplet : renseigne-le dans la page Agents (Sites et comptes).`);
    return acc[field];
  });
  return out;
}
const withVars = (t, vars, forLLM = false) => {
  let s = String(t || '');
  if (/\{\{yopmail\.(email|login|inbox)\}\}/.test(s)) ensureYop(vars);
  // {{data.nom}} : données d’exécution ; un secret reste masqué pour l’IA (forLLM)
  s = s.replace(/\{\{data\.([\w-]+)\}\}/g, (m, n) => { const d = execDataMap[n.toLowerCase()]; return !d || (d.secret && forLLM) ? m : d.value; });
  return s.replace(/\{\{var\.([\w-]+)\}\}/g, (m, n) => (n in vars ? vars[n] : m))
    .replace(/\{\{yopmail\.(email|login|inbox)\}\}/g, (m, k) => vars['yopmail_' + k] || m);
};

async function execute(p, planEl) {
  if (run) return;
  if (typeof discretRedirect === 'function' && await discretRedirect([p], {}, 'plan')) { try { planEl && planEl.remove && planEl.remove(); } catch (_) { /* plan déjà retiré */ } return null; } // 🫥 mode discret (discret.js)
  userStopRequested = false; // un Stop précédent ne concerne pas ce lancement
  // Même barre de contrôle que la campagne : pause, passer l'étape, stop
  const dock = document.getElementById('runDock'), ownBar = !runCtl;
  if (ownBar) { skipIds = new Set(); skipCurrent = false; dock.onclick = onRunBarClick; runCtl = { bar: dock, list: [{ id: p.title }], current: p.title, paused: false, pendingIds: [p.title], plan: p }; refreshRunBar(); }
  let r;
  try { r = await runPlan(p, planEl); }
  finally { if (ownBar && runCtl) { runCtl.bar.innerHTML = ''; runCtl.bar.__html = ''; runCtl.bar.hidden = true; runCtl = null; } }
  showRunResult(r, p);
  setBusy(false);
  // ⏹ Plan libre arrêté : il reste à l’arrêt ; on corrige ses étapes (✏ dans le plan) puis on le relance
  if (r && userStopRequested && r.verdict !== 'PASS') {
    const k = (r.steps || []).findIndex(s => s.status !== 'pass');
    const el = add('plan card-in susp', `<h3>⏹ Exécution arrêtée</h3><div class="meta">Plan « ${esc(p.title || '')} » arrêté${k >= 0 ? ' à l’étape ' + (k + 1) + '/' + r.steps.length : ''}. Corrige les étapes dans le plan ci-dessus, puis relance.</div><div class="acts"><button class="primary" data-fr="go">🔁 Relancer le plan</button><button data-fr="x">✕ Fermer</button></div>`, true);
    el.querySelector('[data-fr=x]').onclick = () => el.remove();
    el.querySelector('[data-fr=go]').onclick = async (ev) => { if (run) return; ev.currentTarget.disabled = true; userStopRequested = false; el.remove(); await execute(p, renderPlan(p, false)); };
  }
  return r;
}

/** Exécute un plan de façon visible et renvoie le run terminé (sans afficher le bloc de résultats). */
/** Audit juridique automatique (Options → ⚖️ Juridique e-commerce) : une fois par page et par campagne. */
let legalSeen = new Set();
async function legalCheckpoint(tab, mode) {
  try {
    const ov = window.legalRunOverride || null; // parcours lié à un référentiel (legal-footer.js) : contrôle forcé, règles du parcours
    const cfg0 = await getLegalConfig(), cfg = ov ? { ...cfg0, refs: ov.refs, enabled: true } : cfg0;
    if (!cfg.enabled || (!ov && cfg.auto !== mode)) return;
    const cur = await chrome.tabs.get(tab.id);
    const url = String(cur.url || '').split('#')[0];
    if (!url || legalSeen.has(url) || !/^https?:/.test(url)) return;
    legalSeen.add(url);
    if (ov && typeof legalShowPageResult === 'function') { let ihm = null; try { ihm = await runLegalIhm(tab.id, cfg); } catch (_) { ihm = null; } let audit = null, err = ''; try { audit = await runLegalAudit(tab.id, cfg); } catch (e) { err = e.message; } legalShowPageResult(audit, ihm, err, cfg, '🧭 Parcours — ' + legalEsc(url)); return; }
    { const lr = await runLegalAudit(tab.id, cfg); add('bot legal', legalResultHtml(lr), true); try { recapLegalAttach(lr, tab, cfg); } catch (_) { /* récapitulatif facultatif */ } }
  } catch (e) { add('err', '⚖️ Audit juridique : ' + e.message); }
}
let execSnapHook = null; // capture de l'état de la page après chaque étape (comparaison d'exécutions, voir vercmp.js)
async function runPlan(p, planEl) {
  // Propriétaire de l'exécution seulement hors campagne : une campagne fixe runTabId avant chaque cas
  // (auparavant « !envPin » : verrou d'environnement décoché → chaque cas libérait l'onglet et le bandeau en pleine campagne)
  const own = runTabId == null && !envPin;
  if (own && typeof prodActiveGate === 'function' && !(await prodActiveGate('Exécution du plan « ' + String(p && p.title || 'test').slice(0, 60) + ' »'))) throw new Error('Exécution annulée : production non confirmée.');
  if (own) { const t = await getTab(); runTabId = t.id; }
  try {
    if (own) {
      await runTabsStart(runTabId);
      payRunOn = !!($('payRun') && $('payRun').checked); if ($('payRun')) $('payRun').checked = false;
      const pin = await envPinStart(runTabId);
      if (pin) add('sys', `🔒 Environnement verrouillé pendant l’exécution : ${pin.label} (${pin.host}).`);
      if (payRunOn) { payRunEnv = await payStartGate(await getTab(), pin); if (!payRunEnv) payRunOn = false; else add('sys', `💳 Validation de la commande et paiement AUTORISÉS pour ce lancement (carte de test uniquement, environnement hors production : ${payRunEnv.label} — ${payRunEnv.host}).`); }
    }
    const r = await runPlanInner(p, planEl);
    if (r && r.irritants && r.irritants.length && typeof irritantsCard === 'function') irritantsCard(r, p);
    if (typeof oracleOfferCard === 'function') { try { oracleOfferCard(r, p); } catch (_) { /* offre facultative */ } }
    return r;
  } finally { if (own) { envPinEnd(); runTabId = null; payRunOn = false; payRunEnv = null; runTabsEnd(); if (typeof payRunRefresh === 'function') payRunRefresh(); } }
}

async function runPlanInner(p, planEl) {
  const tab = await getTab();
  const curAg = await getActiveAgent().catch(() => null);
  if (p.agent && curAg && p.agent.id !== curAg.id) add('sys', `⚠️ Ce plan a été conçu pour ${p.agent.name} mais l’agent actif est ${curAg.name} : change d’agent ou refais le plan.`);
  { const nl = typeof learnActiveCount === 'function' ? await learnActiveCount() : 0; if (nl) add('sys', `🧠 Apprentissage pris en compte : ${nl} repérage(s) du site — l’agent part de l’arborescence apprise, puis explore logiquement si une page n’y figure pas.`); }
  const { popupCfg = {} } = await chrome.storage.local.get('popupCfg');
  if (p.steps.some(s => s.tab)) { p.multiTab = true; p.tabMap = null; } // nouvelle correspondance onglets ↔ T1, T2… à chaque exécution
  run = { tabId: tab.id, plan: p, startedAt: new Date().toISOString(), steps: p.steps.map(s => ({ ...s, status: 'pending', actions: [] })), total: 0 };
  const { creds: runCreds = {} } = await chrome.storage.local.get('creds');
  run.testAccount = runCreds.email || '';
  run.viewport = `${tab.width || ''}x${tab.height || ''}`;
  const { execCfg = {} } = await chrome.storage.local.get('execCfg');
  PROF = speedProfile(execCfg, popupCfg);
  let stepPolicy = execCfg.stepPolicy || 'continue';
  let replayOn = execCfg.replay !== false, batchOn = execCfg.batch !== false;
  if (typeof llmRunStart === 'function') llmRunStart();
  run.stats = { llm0: LLM_STATS.calls, ms0: LLM_STATS.ms, in0: LLM_STATS.inTok || 0, out0: LLM_STATS.outTok || 0, replayedSteps: 0, replayedActions: 0, speed: PROF.name };
  // Parcours de création de compte : détecté sur tout le cas (titre, préconditions, étapes), pas seulement sur l'étape courante
  const accountFlow = isAccountCreationText([p.title, p.preconditions, ...p.steps.map(s => (s.action || '') + ' ' + (s.expected || ''))].join(' '));
  const a11yCfg = await getA11yConfig();
  const auditedPages = new Set();
  stopFlag = false;
  setBusy(true);
  planEl.querySelector('.acts')?.remove();
  add('sys', `Exécution dans l’onglet « ${tab.title} »`);
  const ICON_N = { run: '▶', pass: '✓', fail: '✕', skip: '⏭' };
  const mark = (i, cls, why) => {
    const li = planEl.querySelector(`li[data-i="${i}"]`); if (!li) return;
    li.className = cls;
    const key = cls.split(' ')[0], n = li.querySelector('.n');
    if (n) n.textContent = ICON_N[key] || String(i + 1);
    const w = li.querySelector('.why'); if (w && why !== undefined) w.textContent = why ? (key === 'fail' ? '❌ ' : '') + why : '';
    if (key === 'run') {
      li.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      if (runCtl) { runCtl.stepInfo = { i, n: run.steps.length, text: String((run.steps[i] || {}).action || ''), exp: String((run.steps[i] || {}).expected || ''), attempt: 1 }; refreshRunBar(); }
    }
    const all = planEl.querySelectorAll('li[data-i]'), done = planEl.querySelectorAll('li.pass,li.fail,li.skip').length, ko = planEl.querySelectorAll('li.fail').length;
    const bar = planEl.querySelector('.pgbar i'); if (bar) { bar.style.width = Math.round(done / Math.max(1, all.length) * 100) + '%'; bar.style.background = '#16a34a'; }
    const tx = planEl.querySelector('.pgtxt'); if (tx) tx.textContent = `${done}/${all.length} étape(s)${ko ? ' · ' + ko + ' en échec' : ''}`;
  };

  try {
    execDataMap = (await loadExecData()).map;
    run.vars = { ...(p.initialVars || {}) };
    if (p.resumeFrom > 0 && Array.isArray(p.resumePrev)) { const nb = carryResumedSteps(run, p); add('sys', `↪ Reprise à l’étape ${p.resumeFrom + 1} : ${nb.ok} étape(s) déjà jouée(s) conservée(s)${nb.stale ? `, ⚠ ${nb.stale} modifiée(s) depuis (verdict périmé)` : ''}.`); }
    run.agent = (await getActiveAgent());
    const firstSite = !p.chained && p.steps[0] && p.steps[0].site ? await resolveSite(p.steps[0].site) : null;
    if (firstSite && firstSite.url) p.startUrl = firstSite.url;
    if (p.chained) run.startUrl = tab.url;
    else if (p.startUrl && (p.freshStart || !tab.url.startsWith(p.startUrl))) {
      await chrome.tabs.update(tab.id, { url: p.startUrl });
      run.startUrl = p.startUrl;
    } else run.startUrl = tab.url;
    await waitReady(tab.id);
    // 🏷 Tracking demandé par le cas (événements de mesure, dataLayer, GA4, pixels…) : capture automatique des envois
    if (p.wantsTracking === undefined && typeof CASE_TRACK_RE !== 'undefined') p.wantsTracking = CASE_TRACK_RE.test([p.title, p.preconditions, ...p.steps.map(s => `${s.action} ${s.expected}`)].join(' '));
    if (p.wantsTracking && typeof trkCaptureEnsure === 'function') {
      run.trackSince = Date.now() - 2000; run.tracking = [];
      try { await trkCaptureEnsure(tab.id); add('sys', '🏷 Agent tracking : capture des envois de mesure démarrée (GA4, GTM/dataLayer, Meta, TikTok, Adobe…) — le cas vérifie des événements.'); }
      catch (e) { add('err', '🏷 Capture tracking impossible : ' + e.message); }
    }

    for (let i = 0; i < run.steps.length; i++) {
      if (run.steps[i].carried) { const cs = run.steps[i]; mark(i, cs.status === 'pass' ? 'pass' : cs.stale ? 'skip alert' : cs.status === 'fail' ? 'fail' : 'skip', cs.status === 'pass' ? '' : cs.reason); continue; }
      await refreshExecLive(); stepPolicy = (execCfgLive.stepPolicy || 'continue'); replayOn = execCfgLive.replay !== false; batchOn = execCfgLive.batch !== false;
      { const lv = await liveRefresh(p, run, i, planEl); if (lv) add('sys', `🔄 Cas modifié pendant l’exécution : ${lv.tail} étape(s) restante(s) reprise(s) depuis la version à jour${lv.stale ? ` · ⚠ ${lv.stale} étape(s) déjà jouée(s) ont été modifiée(s) (à rejouer au prochain passage)` : ''}.`); }
      const step = run.steps[i];
      if (stopFlag) { step.status = 'skipped'; mark(i, 'skip'); continue; }
      skipStepFlag = false;
      step.status = 'running'; mark(i, 'run');
      if (STATE_RE.test(`${step.action} ${step.expected || ''} ${step.data || ''}`)) { const sb = await stateSnap(tab); step.shotBefore = sb.shot; step.stateBefore = sb.lines; step.stateStep = true; }
      else if (!step.figmaOnly) { // 📸 Preuve AVANT de chaque étape : l'état « après » de l'étape précédente (même page) ; capture dédiée pour la première
        const pv = i > 0 ? run.steps[i - 1] : null;
        if (pv && pv.screenshot) step.shotBefore = pv.screenshot;
        else { try { const t0 = await chrome.tabs.get(tab.id); if (!t0.active) await chrome.tabs.update(tab.id, { active: true }); step.shotBefore = await captureTab(tab.windowId); if (step.shotBefore && typeof proofStamp === 'function') step.shotBefore = await proofStamp(step.shotBefore, '', ''); } catch (_) { /* onglet fermé */ } }
      }
      // 🪟 Multi-onglets : l'étape se joue dans son onglet (ouvert ou repris), l'exécution suit l'onglet
      if (step.tab && typeof mtSwitchForStep === 'function') {
        await waitIfPaused();
        const sw = await mtSwitchForStep(p, step, tab, run.vars);
        if (sw) { run.tabId = tab.id; add('sys', `🪟 Onglet ${sw.label}${sw.how === 'created' ? ' ouvert' : sw.how === 'opener' ? ' (ouvert par la page) repris' : ''} : ${esc(sw.title || sw.url || '')}`); }
      }
      // Changement de site (ex. front → back-office) demandé par l'étape
      if (step.site) {
        const site = await resolveSite(step.site);
        if (!site) throw new Error(`Site « ${step.site} » inconnu : ajoute-le dans la page Agents.`);
        if (!site.url) throw new Error(`URL du site « ${site.label} » non renseignée : complète-la dans la page Agents (Sites et comptes).`);
        { const ev = await envViolation(site.url); if (ev) throw new Error(ev); }
        const cur = new URL((await chrome.tabs.get(tab.id)).url);
        if (cur.host !== new URL(site.url).host) {
          add('sys', `🌐 Passage sur ${site.label} (${new URL(site.url).host})`);
          await chrome.tabs.update(tab.id, { url: site.url });
          await waitReady(tab.id);
        }
        step.siteLabel = site.label; step.siteAccount = site.account || 'client';
      }
      const traceEl = add('bot trace', `Étape ${i + 1}${step.squad ? ' [' + step.squad + ']' : ''}${step.siteLabel ? ' · ' + step.siteLabel : ''} : ${withVars(step.action, run.vars, true)}`);
      let verdict = null, attempt = 0, history = [], goBack = false, provEl = null;
      adjustLoop: for (;;) {
      attempt = 0; step.failedAttempts = [];
      const MAXA = Math.min(3, Math.max(2, Number(execCfgLive.maxAttempts) || 2));
      for (;;) {
      attempt++; history = []; verdict = null; step.proofAsked = false;
      const attemptStart = (step.actions || []).length; // actions de CETTE tentative (détection des contrôles qui échouent en boucle)
      if (attempt > 1) { (step.failedAttempts = step.failedAttempts || []).push({ attempt: attempt - 1, reason: step.lastReason || step.reason || '', actions: step.actions.length, errors: step.actions.filter(a => a && a.ok === false).slice(-3).map(a => String(a.error || a.summary || '').slice(0, 140)), pageError: step.pageErrorMsg || '' }); step.actions = []; } // les actions d'une tentative ratée ne polluent ni la preuve ni l'export
      if (runCtl && runCtl.stepInfo && runCtl.stepInfo.i === i) { runCtl.stepInfo.attempt = attempt; runCtl.stepInfo.text = String(step.action || ''); runCtl.stepInfo.exp = String(step.expected || ''); refreshRunBar(); }
      await refreshExecLive(); // réglages et prompts relus à chaque tentative
      // Étape de contrôle IHM / wording pure : comparaison à la maquette Figma, sans action sur la page
      step.figmaOnly = !!(step.figma && FIGMA_STEP_RE.test(step.action));
      await waitIfPaused();
      if (step.figmaOff && FIGMA_STEP_RE.test(step.action)) { step.figmaOnly = true; verdict = { status: 'skipped', reason: '🚫 Contrôle Figma non exécuté : test sans Figma (bouton 🎨 de l’en-tête)' }; traceEl.textContent += '\n  🚫 Sans Figma : contrôle de maquette ignoré'; }
      else if (step.figmaOnly) verdict = await runFigmaCheck(step, tab, traceEl);
      if (!verdict && step.tabSwitch) verdict = { status: 'pass', reason: '' }; // étape « passer sur l'onglet » : le changement d'onglet suffit
      // ⚡ Étape déjà réussie : on rejoue ses actions sans IA ; l'IA reprend la main au premier écart
      const recs = attempt === 1 && !verdict && replayOn && p.replay && Array.isArray(p.replay[i]) ? p.replay[i] : null;
      await waitIfPaused();
      if (recs && recs.length) verdict = await replayStep(step, recs, tab, traceEl, history, PROF.slowMo);

      for (let n = 0; n < MAX_ACTIONS_PER_STEP && !verdict && !stopFlag && !skipStepFlag && !stepCtl; n++) {
        if (++run.total > MAX_ACTIONS_TOTAL) throw new Error('Limite globale d’actions atteinte');
        await waitIfPaused();
        // ✅ Étape déjà prouvée : on conclut sans rappeler l'IA (pas de ré-exécution, pas de vérification ajoutée)
        { const done = stepProvenDone(step); if (done) { verdict = { status: 'pass', reason: done, bloquant: true }; traceEl.textContent += '\n  ✅ Attendu déjà prouvé : étape conclue sans nouvelle action'; break; } }
        const snap = await snapshotAll(tab.id);
        const prompt = `Cas de test : ${p.title}
Plan :
${p.steps.map((s, k) => `${k + 1}. ${withVars(s.action, run.vars, true)}${s.data ? ' [données : ' + withVars(s.data, run.vars, true) + ']' : ''} → ${withVars(s.expected, run.vars, true)}${s.site ? ' (site ' + s.site + ')' : ''}${k < i ? ' [' + run.steps[k].status + ']' : ''}`).join('\n')}

${p.hints && p.hints.length ? 'Conseils issus des exécutions passées :\n' + p.hints.map(h => '- ' + h).join('\n') + '\n\n' : ''}${Object.keys(run.vars).length ? 'Variables mémorisées : ' + Object.entries(run.vars).map(([k, v]) => `{{var.${k}}} = ${v}`).join(' ; ') + '\n' : ''}${step.tab ? `Onglet de l'étape : ${step.tab} (parcours multi-onglets : tu es déjà sur le bon onglet, n'en ouvre pas d'autre)\n` : ''}${step.site ? `Site de l'étape : ${step.site} — identifiants à utiliser : {{email:${step.siteAccount}}} / {{password:${step.siteAccount}}}\n` : ''}${dataPromptLine()}ÉTAPE COURANTE (${i + 1}) : ${withVars(step.action, run.vars, true)}${step.data ? `\nDONNÉES DE L'ÉTAPE (état requis, à trouver dans l'application si besoin) : ${withVars(step.data, run.vars, true)}` : ''}
RÉSULTAT ATTENDU : ${withVars(step.expected, run.vars, true)}${step.hint ? `\nINDICE (modèle appris) : ${step.hint} — élément utilisé lors de la démonstration ; cherche son équivalent dans l'instantané.` : ''}
Actions déjà faites pour cette étape :
${history.length ? history.join('\n') : '(aucune)'}

INSTANTANÉ DE LA PAGE :
${snapshotToText(snap)}${attempt > 1 && execCfgLive.reunderstand !== false && typeof recoverBlock === 'function' ? recoverBlock(step, attempt, MAXA) : ''}`;
        const acfg = await getAgentsConfig();
        const execSys = (await getPrompt('execution'))
          + (accountFlow || /cr[ée]ation de compte|inscri|cr[ée]er un compte|yopmail|google|apple|compte pro/i.test(step.action || '') ? '\n' + await getPrompt('creation_mail') : '')
          + (typeof agentExecContext === 'function' ? await agentExecContext(run.agent) : '')
          + (payRunOn && payRunEnv ? `\nAUTORISATION EXCEPTIONNELLE DE CE LANCEMENT (case « 💳 » cochée par la testeuse) : tu PEUX valider la commande et payer, uniquement si l'étape le demande, sur l'environnement HORS PRODUCTION ${payRunEnv.label} (${payRunEnv.host}) et ses pages de paiement de test, avec la CARTE DE TEST fournie dans les données de l'étape, du cas ou de la squad. Cette autorisation remplace la règle « ne jamais cliquer sur le bouton de paiement ou de validation définitive ». Jamais de carte réelle ni de numéro de carte inventé : si aucune carte de test n'est fournie, ou si un code 3-D Secure / SMS est demandé sans valeur fournie, renvoie need_human. Après le paiement, vérifie la page de confirmation et mémorise le numéro de commande (store). Sur tout autre site, et sur la production, ne paie rien.` : '')
          + `\nDomaines autorisés pour "navigate" : ${(await allowedDomains()).join(', ')}.`
          + (typeof kbContext === 'function' ? '\n' + await kbContext(run.agent, 8000) : (typeof knowledgeContext === 'function' ? '\n' + await knowledgeContext(6000) : ''))
          + await validatedSkillsText()
          + (batchOn ? BATCH_RULES : '')
          + (p.wantsA11y ? `\nACCESSIBILITÉ (demandée par le cas) : référentiel ${a11yLevelLabel(a11yCfg)} ; une étape d'accessibilité échoue s'il reste des violations d'impact ${IMPACT_FR[a11yCfg.impactMin]} ou plus.` : '')
          + (p.wantsA11y ? '' : `\nACCESSIBILITÉ : non demandée par ce cas — n'utilise jamais "a11y_audit".`)
          + (p.wantsTracking ? `\nTRACKING (demandé par le cas) : la capture des envois de mesure (GA4, GTM/dataLayer, Meta, TikTok, Adobe…) est active. Fais d'abord l'action utilisateur qui déclenche l'événement, puis vérifie-le avec {"type":"track_check","event":"add_to_cart","vendor":"GA4","params":{"currency":"EUR"}} ("vendor" et "params" facultatifs ; uniquement les noms et valeurs écrits dans le cas, jamais inventés). Le résultat de "track_check" tient lieu d'assert : "fail" si l'événement est absent ou si un paramètre diffère.` : `\nTRACKING : non demandé par ce cas — n'utilise jamais "track_check".`)
          + (p.wantsFigma ? '' : `\nMAQUETTE FIGMA : non demandée par ce cas — ne compare à aucune maquette.`)
          + (typeof pageLock !== 'undefined' && pageLock ? `\nPAGE BLOQUÉE (module 🎯 Page, ${typeof pageLockDepthLabel === 'function' ? pageLockDepthLabel(pageLock.depth) : pageLock.depth}) : reste sur ${pageLockLabel()} — aucune navigation ni aucun clic qui ferait sortir de ce chemin ; toute sortie est refusée et ramène sur la page.` : '')
          + (typeof EXEC_QA_RULES !== 'undefined' ? EXEC_QA_RULES : '')
          + (typeof testEditSkillsText === 'function' ? await testEditSkillsText(snap.url) : '')
          + (typeof testOracleText === 'function' ? await testOracleText(false) : '')
          + `\nSÉCURITÉ : ne fais jamais de tentative d'attaque (injection de code, force brute, contournement d'authentification, envoi massif) ; une vérification de sécurité se limite à observer la page.`
          + EXEC_STRICT_RULES;
        await waitIfPaused();
        const raw = await untilStopped(callLLM(execSys, [{ role: 'user', content: prompt }], { maxTokens: batchOn ? 1200 : 900, role: 'exec' }), '{}');
        if (stopFlag) break; // ⏹ Stop pendant l’appel IA : on n’attend pas la réponse
        // (pause appliquée juste avant chaque action : l’action proposée est alors affichée et peut être ignorée)
        // Réponse mal formée (JSON tronqué, action absente) : on ne coupe plus l'exécution, on relance l'IA pour cette étape
        let parsed = {};
        try { parsed = parseJSON(raw) || {}; } catch (_) { parsed = {}; }
        const thought = parsed.thought;
        // Blocages signalés par l’agent (alternatives trouvées) : journalisés et proposés à l’apprentissage (mode admin)
        for (const bl of (Array.isArray(parsed.blocages) ? parsed.blocages : []).slice(0, 3)) {
          const b = { point: String((bl && bl.point) || '').slice(0, 160), tried: String((bl && bl.tentative) || '').slice(0, 300), resolution: String((bl && bl.resolution) || '').slice(0, 300), url: snap.url || '', at: new Date().toISOString(), step: step.label || step.action || '' };
          if (!b.point || !b.resolution) continue;
          add('sys', `🧭 Blocage : ${b.point} → tentatives : ${b.tried} → résolution : ${b.resolution}`);
          await learnBlocker(b, 'agent');
        }
        // 🧐 Irritants non bloquants signalés par l'agent (affichés en fin d'exécution, à ajouter à l'oracle de tests)
        if (typeof collectIrritants === 'function' && collectIrritants(run, parsed, i, snap.url)) traceEl.textContent += `\n  🧐 irritant(s) noté(s) : ${run.irritants.slice(-3).map(x => x.constat.slice(0, 60)).join(' · ')}`;
        const list = (Array.isArray(parsed.actions) && parsed.actions.length ? parsed.actions : [parsed.action]).filter(a => a && a.type).slice(0, batchOn ? 6 : 1);
        if (!list.length) {
          history.push('- réponse IA mal formée (format attendu : {"thought":"…","action":{…}}) : refais une réponse complète et valide');
          traceEl.textContent += `\n  ⚠ Réponse IA mal formée, nouvelle demande pour cette étape`;
          continue;
        }
        let batchOk = true;
        for (let ai = 0; ai < list.length && !verdict && !stopFlag && !skipStepFlag && !stepCtl; ai++) {
          const action = list[ai];
          if (runCtl) { runCtl.pending = action; if (runCtl.paused) refreshRunBar(); }
          await waitIfPaused();
          if (runCtl) runCtl.pending = null;
          // 🚫 Action ignorée pendant la pause : pas jouée, l'agent propose autre chose pour ce pas
          if (runCtl && runCtl.ignoreNext) { runCtl.ignoreNext = false; history.push(`- action ignorée par la testeuse (${actionLabel(action)}) : ne la refais pas, propose une autre action pour atteindre l'attendu`); traceEl.textContent += `\n  🚫 Action ignorée : ${actionLabel(action)}`; step.actions = step.actions || []; step.actions.push({ type: action.type, ignored: true, ok: true, summary: 'ignorée par la testeuse' }); batchOk = false; break; }
          if (ai > 0 && ++run.total > MAX_ACTIONS_TOTAL) throw new Error('Limite globale d’actions atteinte');
          if (action.type === 'need_human') {
            if (AUTO_RUN) { verdict = { status: 'fail', reason: 'Action humaine requise (exécution programmée) : ' + (action.reason || '') }; break; }
            // 🛑 Après un contrôle déjà en échec (ou dès la 2e tentative), « besoin d'un humain » ne met plus l'exécution en attente : le constat « non conforme » est établi.
            // Seuls les vrais obstacles humains (CAPTCHA, connexion Google/Apple, lecteur d'écran, secret) restent bloquants.
            { const koAsserts = (step.actions || []).slice(attemptStart).filter(x => x.type === 'assert' && x.passed === false).length;
              const vraimentHumain = /captcha|robot|google|apple|nvda|voiceover|talkback|lecteur d.écran|mot de passe|code (de|à usage)|authentification|\[à renseigner|donnée de test à renseigner/i.test(String(action.reason || ''));
              if (!vraimentHumain && (koAsserts > 0 || attempt >= 2)) { verdict = { status: 'fail', reason: 'Non conforme : ' + String(action.reason || 'résultat non vérifiable').slice(0, 300) + (koAsserts ? ' (' + koAsserts + ' contrôle(s) en échec)' : ''), bloquant: true }; traceEl.textContent += '\n  📋 Constat établi sans attente (contrôle en échec)'; break; } }
            step.humanNeeded = true;
            const ok = await askHuman(action.reason || 'Une action manuelle est nécessaire dans l’onglet.');
            history.push(`- intervention humaine : ${ok ? 'faite par le testeur' : 'refusée'} (${action.reason || ''})`);
            if (!ok) { verdict = { status: 'fail', reason: 'Bloqué : ' + (action.reason || 'action humaine requise') }; break; }
            await waitReady(tab.id); break;
          }
          // 🛑 Attendu déjà prouvé : l'IA ne rejoue ni n'ajoute aucune action (seule la conclusion est acceptée)
          if (stepHasProof(step) && !step.figmaOnly && !['step_result', 'need_human', 'store', 'assert', 'track_check', 'a11y_audit'].includes(action.type)) {
            history.push(`- ⛔ action « ${action.type} » ignorée : l’attendu de cette étape est déjà prouvé. Ne rejoue rien, conclus avec step_result pass.`);
            traceEl.textContent += `\n  ⛔ ${action.type} ignoré : étape déjà prouvée`;
            const done = stepProvenDone(step, true); verdict = { status: 'pass', reason: done, bloquant: true }; break;
          }
          if (action.type === 'step_result') {
            // Dans un lot, un « pass » n'est retenu que si toutes les actions précédentes du lot ont réussi
            if (ai > 0 && !batchOk) break;
            let st0 = action.status === 'pass' ? 'pass' : 'fail', why0 = action.reason || '';
            // ✅ Un PASS doit reposer sur une assertion réussie (ou une vérification tracking / accessibilité) : l'IA ne fait pas foi seule
            if (st0 === 'pass' && String(step.expected || '').trim() && !stepHasProof(step) && !step.tabSwitch && !step.figmaOnly && !step.humanNeeded) {
              if (!step.proofAsked) { step.proofAsked = true; history.push('- ⛔ "pass" refusé : aucune assertion réussie dans cette étape. Fais d’abord un "assert" ciblé qui prouve l’attendu, puis conclus.'); traceEl.textContent += '\n  ⛔ PASS refusé : assertion manquante, preuve demandée à l’agent'; break; }
              st0 = 'fail'; why0 = 'PASS refusé : aucune assertion réussie ne prouve l’attendu' + (why0 ? ' (l’agent disait : ' + why0 + ')' : '');
            }
            verdict = { status: st0, reason: why0, bloquant: action.bloquant === false ? false : true };
            break;
          }
          const rec = { type: action.type, thought, url: snap.url };
          let result;
          try {
            if (action.type === 'store') {
              const name = String(action.name || '').replace(/[^\w-]/g, '_').slice(0, 40);
              if (!name) throw new Error('store : nom de variable manquant');
              run.vars[name] = String(action.value ?? '').slice(0, 200);
              rec.name = name; rec.value = run.vars[name];
              add('sys', `📌 Mémorisé : {{var.${name}}} = ${run.vars[name]}`);
              result = { ok: true };
            } else if (action.type === 'navigate') {
              rec.urlTemplate = action.url;
              action.url = withVars(action.url, run.vars);
              { const ev = await envViolation(action.url); if (ev) throw new Error(ev); }
              if (typeof pageLockOk === 'function' && !pageLockOk(action.url)) throw new Error(`🔒 Page bloquée : navigation refusée hors de ${pageLockLabel()} (${action.url})`);
              if (!(await isAllowedUrl(action.url))) throw new Error('Domaine hors périmètre (à ajouter dans Options > Domaines autorisés) : ' + action.url);
              await chrome.tabs.update(tab.id, { url: action.url });
              result = { ok: true }; rec.url = action.url;
            } else if (action.type === 'back') {
              await chrome.tabs.goBack(tab.id); await new Promise(r => setTimeout(r, 900));
              result = { ok: true }; rec.url = (await chrome.tabs.get(tab.id)).url;
            } else if (action.type === 'a11y_audit' && !p.wantsA11y) {
              rec.skipped = true; add('sys', '⏭ Audit d’accessibilité ignoré : le cas ne le demande pas'); result = { ok: true };
            } else if (action.type === 'a11y_audit') {
              const audit = await runA11yAudit(tab.id, { level: action.level, rules: action.rules, selector: action.selector });
              if (audit.violations && audit.violations.length) audit.screenshot = await captureTab(tab.windowId); // preuve visuelle pour le rapport
              rec.a11y = audit; rec.level = audit.level; rec.rules = audit.rules; rec.selector = action.selector || null;
              rec.summary = a11ySummaryForLLM(audit);
              await rememberA11yAudit(audit);
              bindA11yCard(add('bot', a11yHtml(audit), true), audit, tab.id);
              result = { ok: true };
            } else if (action.type === 'track_check') {
              // 🏷 Vérification d'un envoi de mesure (déterministe, sur la capture en cours)
              if (typeof trkCheckOnTab !== 'function') throw new Error('module tracking absent');
              if (!p.wantsTracking) { p.wantsTracking = true; run.trackSince = run.trackSince || Date.now() - 2000; run.tracking = run.tracking || []; }
              const tc = await trkCheckOnTab(tab.id, action, run.trackSince);
              rec.event = action.event; rec.vendor = action.vendor || ''; rec.params = action.params || {}; rec.passed = tc.passed; rec.summary = tc.summary; rec.track = { found: tc.found, diffs: tc.diffs, vendor: tc.vendor || '' };
              // Preuve : l'envoi capturé (traceur, type, heure, URL, paramètres) + capture d'écran de la page au moment de la vérification
              let shot = null; try { shot = await captureTab(tab.windowId); if (shot && typeof trkShrink === 'function') shot = await trkShrink(shot); } catch (_) { shot = null; }
              (run.tracking = run.tracking || []).push({ step: i + 1, vendor: (tc.expected && tc.expected.vendor) || '', event: action.event, params: (tc.expected && tc.expected.params) || {}, statut: tc.passed ? 'OK' : tc.found ? 'Écart' : 'Absent', detail: tc.summary,
                proof: { raw: tc.raw || null, seen: tc.seen || [], diffs: tc.diffs || [], shot, pageUrl: tab.url || '', at: new Date().toISOString() } });
              result = { ok: true };
            } else if (action.type === 'wait') {
              await sleep(Math.min(action.ms || 1000, 8000)); result = { ok: true }; rec.ms = action.ms;
            } else {
              const el = action.ref != null ? snap.elements.find(e => String(e.ref) === String(action.ref)) : null;
              if (action.type === 'click' && el && SENSITIVE.test(`${el.text} ${el.label}`) && await payClickAllowed(tab, `${el.text} ${el.label}`)) {
                add('sys', `💳 Clic autorisé pour ce lancement : « ${el.text || el.label} » (environnement ${envPin.label}).`);
              } else if (action.type === 'click' && el && SENSITIVE.test(`${el.text} ${el.label}`)) {
                const okGo = await askConfirm(`L’agent veut cliquer sur « ${el.text || el.label} » (action sensible). Autoriser ?`);
                if (!okGo) { history.push(`- click [${action.ref}] REFUSÉ par l’utilisateur (action sensible)`); break; }
              }
              const payload = { ...action };
              if (action.type === 'type') {
                rec.template = action.text;
                payload.secret = /\{\{(password(:[\w-]+)?|yopmail\.password)\}\}/.test(action.text);
                payload.text = await fillSecrets(action.text, run.vars);
              }
              if (typeof payload.value === 'string') { rec.valueTemplate = payload.value; payload.value = withVars(payload.value, run.vars); }
              const fm = String(action.ref ?? '').match(/^(\d+):/);
              if (fm) { const fr = (snap.frames || []).find(f => String(f.frameId) === fm[1]); if (fr) rec.frameUrl = fr.url; }
              result = await actOn(tab.id, payload, PROF.slowMo);
              rec.locator = result.locator;
              if (result.desc) rec.desc = pickDesc(result.desc);
              if (action.type === 'assert') { rec.kind = action.kind; rec.value = action.value; rec.passed = result.passed; }
              if (action.type === 'press_key') rec.key = action.key;
              if (action.type === 'select') rec.value = result.value;
              if (action.type === 'type') rec.enter = !!action.enter;
              if (action.type === 'scroll') rec.direction = action.direction;
            }
            if (!result.ok) throw new Error(result.error);
            rec.ok = true;
          } catch (e) {
            rec.ok = false; rec.error = e.message;
          }
          step.actions.push(rec);
          const label = describeAction(action, rec);
          history.push(`- ${label}` + (rec.summary ? '\n' + rec.summary : ''));
          traceEl.textContent += `\n  • ${label}`;
          $('msgs').scrollTop = 1e9;
          const urlBefore = snap.url;
          if (!['assert', 'store', 'wait', 'a11y_audit', 'track_check'].includes(action.type)) await waitReady(tab.id); // une vérification ne change pas la page
          // 🔒 Page bloquée (module 🎯 Page) : un clic qui fait sortir du périmètre ramène sur la dernière page autorisée
          if (typeof pageLockGuard === 'function') { const lk = await pageLockGuard(tab.id, urlBefore); if (lk) { rec.ok = false; rec.error = lk; history.push('- ' + lk + ' Ne quitte pas cette page : reste sur ses éléments.'); traceEl.textContent += '\n  ' + lk; add('sys', lk); break; } }
          if (action.type === 'assert' && rec.passed === false) { // même contrôle en échec 2 fois dans cette tentative : le constat est établi, l'agent ne boucle plus
            const same = (step.actions || []).slice(attemptStart).filter(x => x.type === 'assert' && x.passed === false && x.kind === rec.kind && x.value === rec.value).length;
            if (same >= 2) { verdict = { status: 'fail', reason: `Attendu non vérifié : contrôle « ${rec.kind || 'texte'} : ${String(rec.value || '').slice(0, 120)} » en échec après 2 essais`, bloquant: true }; traceEl.textContent += '\n  📋 Même contrôle en échec 2 fois : constat établi'; batchOk = false; break; }
          }
          if (!rec.ok || ((action.type === 'assert' || action.type === 'track_check') && rec.passed === false)) { batchOk = false; break; }
          if (ai < list.length - 1 && (action.type === 'navigate' || (await chrome.tabs.get(tab.id)).url !== urlBefore)) break; // nouvelle page : nouvel instantané
        }
      }

      // ✏ Pas modifié et validé pendant l'exécution : la modification est appliquée (et enregistrée dans le test), le pas est rejoué
      if (stepCtl && stepCtl.kind === 'restart') { const c = stepCtl; stepCtl = null; await applyStepEdit(p, step, i, c.adj, traceEl, c.card); attempt = 0; continue; }
      if (stepCtl && stepCtl.kind === 'back') { stepCtl = null; goBack = true; break adjustLoop; }
      if (skipStepFlag && !(verdict && verdict.status === 'pass')) verdict = { status: 'skipped', reason: 'Étape passée à la demande' };
      if (!verdict) verdict = { status: 'fail', reason: stopFlag ? 'Arrêt utilisateur' : 'Étape non conclue après ' + MAX_ACTIONS_PER_STEP + ' actions' };
        if (verdict.status === 'pass' || verdict.status === 'skipped' || stopFlag || step.figmaOnly) break;
        step.lastReason = String(verdict.reason || '');
        // 🛑 Page en erreur : le message de la page est affiché ; on la recharge une fois, puis on conclut (défaut du site, pas du test)
        const pe = execCfgLive.pageErrorWatch !== false && typeof pageErrorProbe === 'function' ? await pageErrorProbe(tab.id) : null;
        step.pageError = pe || null; step.pageErrorMsg = pe ? pe.kind + ' — ' + pe.message : '';
        if (pe) traceEl.textContent += `\n  🛑 Page en erreur (${pe.kind}) : « ${pe.message.slice(0, 200)} »`;
        // Même blocage déjà constaté plus tôt dans cette exécution : inutile de le retenter
        const sig = blockSig(verdict, pe, tab); run.blockSigs = run.blockSigs || {};
        step.blockSig = sig; step.blockSeen = run.blockSigs[sig] || null;
        if (step.blockSeen) { traceEl.textContent += `\n  ♻ Même blocage que le pas ${step.blockSeen} : pas de nouvelle tentative`; break; }
        if (attempt >= MAXA || (pe && attempt >= 2)) break;
        if (attempt === 2 && typeof stepConstatCard === 'function') { await captureStepShot(step, tab); provEl = stepConstatCard(step, i, verdict, step.pageError || null, attempt, MAXA); traceEl.textContent += `\n  📋 Constat « non conforme » affiché après 2 tentatives (la ${attempt + 1}e est en cours)`; }
        if (pe) { try { await chrome.tabs.reload(tab.id); await waitReady(tab.id); traceEl.textContent += '\n  🔄 Page rechargée'; } catch (_) { /* rechargement impossible */ } }
        traceEl.textContent += `\n  ↻ Tentative ${attempt + 1}/${MAXA} : ${execCfgLive.reunderstand !== false ? 'nouvelle compréhension du cas (approche différente)' : 'nouvel essai'}`;
      }
      if (verdict.status === 'pass' || verdict.status === 'skipped' || stopFlag || step.figmaOnly) break adjustLoop;
      // 🏷 Échec prouvé par une vérification tracking (envoi absent ou paramètre différent) : c'est un écart du site, pas un test à corriger
      if (step.actions.some(a => a.type === 'track_check' && a.ok && a.passed === false)) break adjustLoop;
      // 🧠 QA intelligent : échec NON bloquant (la suite du parcours reste possible) → pas d'attente, le pas est passé
      // en échec, noté comme irritant, et l'exécution continue pour couvrir le reste du test
      if (verdict.status === 'fail' && verdict.bloquant === false) {
        run.irritants = run.irritants || [];
        let pg = ''; try { pg = new URL((await chrome.tabs.get(tab.id)).url).pathname; } catch (_) { pg = ''; }
        run.irritants.push({ type: 'fonctionnel mineur', constat: `Pas ${i + 1} non conforme (non bloquant) : ${String(verdict.reason || '').slice(0, 240)}`, gravite: 'Majeure', step: i + 1, url: '', page: pg });
        traceEl.textContent += `\n  🧐 Échec non bloquant : le parcours continue (irritant noté)`;
        verdict.nonBloquant = true; break adjustLoop;
      }
      // Plafond de tentatives atteint : par défaut le constat est affiché et le parcours continue (pas d'attente) ; option « demander » = ajustement manuel
      // Blocage déjà constaté ailleurs dans cette exécution : constat affiché (🐞 possible), sans nouvelle attente
      if (provEl && provEl.remove) { provEl.remove(); provEl = null; }
      if (step.blockSeen && typeof stepConstatCard === 'function') {
        await captureStepShot(step, tab);
        stepConstatCard(step, i, verdict, step.pageError || null, attempt, MAXA, step.blockSeen);
        traceEl.textContent += `\n  📋 Même blocage que le pas ${step.blockSeen} : constat affiché, le parcours continue`;
        break adjustLoop;
      }
      if (step.blockSig) { run.blockSigs = run.blockSigs || {}; run.blockSigs[step.blockSig] = i + 1; }
      if (execCfgLive.onStepFail2 !== 'ask' && typeof stepConstatCard === 'function') {
        await captureStepShot(step, tab);
        stepConstatCard(step, i, verdict, step.pageError || null, attempt, MAXA);
        traceEl.textContent += `\n  📋 Constat affiché après ${attempt} tentative(s) : le parcours continue`;
        break adjustLoop;
      }
      // Bloquée après les tentatives : ajustement manuel, puis enregistrement dans le test et nouvel essai
      if (typeof stepConstatCard === 'function') { await captureStepShot(step, tab); stepConstatCard(step, i, verdict, step.pageError || null, attempt, MAXA); } // le constat est affiché AVANT d'attendre l'ajustement
      const adj = await askStepAdjust(step, i, verdict, p, traceEl);
      if (stepCtl && stepCtl.kind === 'back') { stepCtl = null; goBack = true; break adjustLoop; }
      if (stepCtl && stepCtl.kind === 'restart') { const c = stepCtl; stepCtl = null; await applyStepEdit(p, step, i, c.adj, traceEl, c.card); continue adjustLoop; }
      if (!adj) break adjustLoop;
      const before = { action: step.src ?? step.action, expected: step.srcExpected ?? step.expected };
      step.action = substData(adj.action, p.vars || {}); step.expected = substData(adj.expected, p.vars || {});
      if (p.steps[i]) { p.steps[i].action = step.action; p.steps[i].expected = step.expected; }
      step.modified = { before, after: { action: adj.action, expected: adj.expected } }; // affiché systématiquement après le passage
      traceEl.textContent += `\n  ✏ Étape ajustée manuellement : nouvel essai`;
      }
      if (goBack) {
        // ⏮ Retour au pas précédent : il est rejoué, puis le pas courant
        traceEl.textContent += `\n  ⏮ Retour au pas ${i} à la demande`;
        step.status = 'pending'; step.actions = []; mark(i, '', '');
        const prev = run.steps[i - 1]; prev.status = 'pending'; prev.actions = []; prev.screenshot = null; prev.alert = false; mark(i - 1, '', '');
        i -= 2; continue;
      }
      step.status = verdict.status; step.reason = verdict.reason;
      await runCheckpoint(run);
      await legalCheckpoint(tab, 'page');
      if (typeof pageCtlCheckpoint === 'function') await pageCtlCheckpoint(tab);
      if (!step.figmaOnly) {
        try { const t0 = await chrome.tabs.get(tab.id); if (!t0.active) await chrome.tabs.update(tab.id, { active: true }); } catch (_) { /* onglet fermé */ } // captureVisibleTab ne voit que l'onglet actif
        step.screenshot = await captureTab(tab.windowId); // preuve de CHAQUE étape (colonne « Preuve » du rapport)
        step.proofAt = new Date().toISOString();
        try { step.proofUrl = (await chrome.tabs.get(tab.id)).url; } catch (_) { step.proofUrl = ''; }
        if (step.screenshot && typeof proofStamp === 'function') step.screenshot = await proofStamp(step.screenshot, p.proof ? `${String(p.title || '').slice(0, 60)} · étape ${i + 1}/${run.steps.length} · ${String(step.status || '').toUpperCase()} · ${new Date().toLocaleString((self.qaLoc ? self.qaLoc() : 'fr-FR'))}` : '', step.proofUrl);
      }
      if (step.stateStep) { step.stateAfter = stateLines(await pageTextsOf(tab.id)); step.stateChanged = JSON.stringify(step.stateBefore || []) !== JSON.stringify(step.stateAfter || []); }
      if (!step.screen) step.screen = await pageTextsOf(tab.id);
      // ♿ Audit automatique à l'arrivée sur chaque nouvelle page (Options → Accessibilité)
      if (a11yCfg.auto === 'page' && a11yCfg.enabled !== false && p.wantsA11y && !stopFlag) {
        try {
          const u = new URL((await chrome.tabs.get(tab.id)).url); const key = u.host + u.pathname;
          if (!auditedPages.has(key) && !step.actions.some(a => a.type === 'a11y_audit')) {
            auditedPages.add(key);
            const audit = await runA11yAudit(tab.id, {});
            if (audit.violations.length) audit.screenshot = await captureTab(tab.windowId);
            const blocking = audit.violations.filter(v => a11yIsBlocking(v.impact, audit.impactMin));
            step.actions.push({ type: 'a11y_audit', ok: true, auto: true, level: audit.level, a11y: audit, url: audit.url });
            traceEl.textContent += `\n  ♿ audit auto ${u.pathname} : ${audit.violations.length} règle(s) en violation${blocking.length ? `, dont ${blocking.length} au-dessus du seuil` : ''}`;
          }
        } catch (_) { /* page non auditable (chrome://, PDF…) */ }
      }
      // Étape fonctionnelle rattachée à une maquette : contrôle Figma en plus (sans changer le verdict fonctionnel)
      if (step.figma && !step.figmaOnly && verdict.status === 'pass') await runFigmaCheck(step, tab, traceEl, true);
      mark(i, verdict.status === 'pass' ? 'pass' : verdict.status === 'skipped' ? 'skip' : 'fail', verdict.status === 'pass' ? '' : verdict.reason);
      if (typeof execSnapHook === 'function') { try { await execSnapHook({ plan: p, step, i, tab, status: verdict.status }); } catch (_) { /* capture facultative */ } }
      if (step.modified) renderModifiedCard(p, step, i);
      traceEl.textContent += `\n  ⇒ ${verdict.status === 'pass' ? '✅' : verdict.status === 'skipped' ? '⏭' : '❌'} ${verdict.reason}`;
      if (verdict.status === 'fail' && !step.figmaOnly) {
        if (stepPolicy !== 'continue' && !verdict.nonBloquant) {
          // Réglage « arrêter le cas » (sauf échec non bloquant : le QA intelligent continue) : les étapes suivantes sont marquées bloquées
          for (let k = i + 1; k < run.steps.length; k++) { run.steps[k].status = 'blocked'; mark(k, 'skip'); }
          break;
        }
        // Par défaut : on passe à l'étape suivante, et l'étape non exécutée reste signalée
        step.alert = true;
        mark(i, 'fail alert');
        const bx = stepBlockExplain(step, verdict);
        const alEl = add('err', `<b>⚠ Pas ${i + 1} non exécuté</b> — passage au pas suivant${stepBlockHtml(bx)}
          <div class="acts"><button data-majstep="1">✏ Mettre à jour le pas (MAJ)</button><button data-ano="1">🐞 Déclarer l’anomalie</button></div><div data-majbox></div>`, true);
        alEl.querySelector('[data-ano]').onclick = (ev) => { ev.currentTarget.disabled = true; declareStepAnomaly(run, i, p.title.split(' — ')[0]); };
        { const st0 = step, idx = i; alEl.querySelector('[data-majstep]').onclick = (ev) => { ev.currentTarget.disabled = true; const box = alEl.querySelector('[data-majbox]');
          box.innerHTML = `<label class="meta">Action</label><textarea class="adj-a" rows="2" style="width:100%">${esc(st0.src ?? st0.action)}</textarea><label class="meta">Résultat attendu</label><textarea class="adj-e" rows="2" style="width:100%">${esc(st0.srcExpected ?? st0.expected)}</textarea><div class="acts"><button class="primary" data-majok>✅ Valider la MAJ dans le test</button></div>`;
          box.querySelector('[data-majok]').onclick = async (e2) => { const btn = e2.currentTarget; const adj = { action: box.querySelector('.adj-a').value.trim(), expected: box.querySelector('.adj-e').value.trim() }; if (await saveStepAdjust(p, st0, adj, idx)) { btn.disabled = true; box.insertAdjacentHTML('beforeend', `<div class="meta" style="color:#15803d">✔ MAJ du pas ${idx + 1} enregistrée dans le test : elle s’appliquera au prochain lancement.</div>`); } };
        }; }
      }
    }
    const alerts = run.steps.map((s, k) => (s.alert ? k + 1 : 0)).filter(Boolean);
    renderAdjustCards(run, p, alerts);
    // 🏷 Résultat tracking de l'exécution : un tableau comme les autres résultats
    if (run.tracking && run.tracking.length && typeof trkTestTableHtml === 'function') {
      add('bot', '<b>🏷 Tracking — résultats de l’exécution</b>' + trkTestTableHtml(run.tracking.map(x => ({ ...x, source: 'étape ' + x.step }))), true);
    }
  } catch (e) {
    add('err', 'Exécution interrompue : ' + e.message);
    run.error = e.message;
  }

  run.finishedAt = new Date().toISOString();
  run.verdict = run.steps.every(s => s.status === 'pass') ? 'PASS' : 'FAIL';
  if (run.stats) { run.stats.llmCalls = LLM_STATS.calls - run.stats.llm0; run.stats.llmMs = LLM_STATS.ms - run.stats.ms0; run.stats.inTok = (LLM_STATS.inTok || 0) - (run.stats.in0 || 0); run.stats.outTok = (LLM_STATS.outTok || 0) - (run.stats.out0 || 0); }
  const finalRun = run;
  try {
  // Vision globale E2E : synthèse de cohérence du parcours complet
  try {
    const fcfg = await getFigmaConfig();
    if (fcfg.coherence !== false && finalRun.plan && finalRun.plan.wantsCoherence && isE2ERun(finalRun) && finalRun.steps.filter(s => s.screen).length >= 2) {
      const w = add('sys', '🧭 Synthèse de cohérence du parcours E2E…');
      try { finalRun.coherence = await e2eCoherence(finalRun); w.remove(); showCoherence(finalRun.coherence); }
      catch (e) { w.remove(); add('err', 'Synthèse de cohérence impossible : ' + e.message); }
    }
  } catch (_) { /* option illisible : on continue */ }
  // Rapport stocké sans les captures lourdes (écrans, audits, figmas) : sinon le quota de stockage est dépassé
  const lean = (a) => (a.a11y && a.a11y.screenshot ? { ...a, a11y: { ...a.a11y, screenshot: undefined } } : a);
  try { await chrome.storage.local.remove('runCheckpoint'); } catch (_) { /* ignoré */ }
  await chrome.storage.local.set({ lastAgentRun: { ...finalRun, steps: finalRun.steps.map(({ screenshot, shotBefore, figmaCheck, ...s }) => ({ ...s, actions: (s.actions || []).map(lean), figmaCheck: figmaCheck ? { ...figmaCheck, frameImg: undefined } : undefined })) } });
  if (await rememberRun(finalRun)) add('sys', '🧠 Exécution mémorisée dans ce navigateur (aucune base de données)');
  // Compte yopmail créé pendant le test : conservé dans les comptes de test pour être réutilisé
  if (finalRun.vars && finalRun.vars.yopmail_email && finalRun.vars.__yopPassword) {
    const acc = await addYopAccount({ email: finalRun.vars.yopmail_email, password: finalRun.vars.__yopPassword }, `Yopmail — ${finalRun.plan.title.slice(0, 50)} — ${new Date().toLocaleDateString((self.qaLoc ? self.qaLoc() : 'fr-FR'))}${finalRun.verdict === 'PASS' ? '' : ' (test en échec)'}`);
    finalRun.createdAccount = { id: acc.id, email: acc.email };
    add('sys', `📧 Compte de test conservé : ${acc.email} → réutilisable avec {{email:${acc.id}}} / {{password:${acc.id}}} (📧 dans l’en-tête pour ouvrir la boîte).`);
  }
  } catch (e) { add('err', 'Fin d’exécution (sauvegarde partielle) : ' + e.message); }
  finally { run = null; }
  return finalRun;
}

/** Crée un défaut QA-ALM à partir d'une anomalie, sur clic de la testeuse. La capture (accessibilité) est jointe si elle existe. */
async function createDefectFromAnomaly(a, caseId) {
  const { almProject } = await chrome.storage.local.get('almProject');
  const P = almProject || { folders: [], reqs: [], cases: [], sets: [], runs: [], defects: [] };
  P.defects = P.defects || [];
  const g = String(a.gravite || '');
  const sev = /bloquant|critique/i.test(g) ? 'Bloquante' : /mineur/i.test(g) ? 'Mineure' : /cosm/i.test(g) ? 'Cosmétique' : 'Majeure';
  const n = Math.max(0, ...P.defects.map(x => parseInt(String(x.id).replace(/\D/g, ''), 10) || 0)) + 1;
  const id = 'ANO-' + String(n).padStart(3, '0');
  const shot = typeof a.screenshot === 'string' && a.screenshot.startsWith('data:image/') && a.screenshot.length < 400000 ? a.screenshot : '';
  P.defects.push({ id, title: a.titre, kind: a.type || '', url: a.url || '', ...(a.globalHtml ? (() => { const same = P.defects.find(x => x.globalHtml && x.globalHtml === a.globalHtml); return same ? { globalRef: same.id } : { globalTitle: a.globalTitle || '', globalHtml: a.globalHtml, globalCss: a.globalCss || '' }; })() : {}), sev, status: 'Ouverte', caseId: caseId || '', jira: '', desc: anomalyText({ preuves: [], env: {}, ...a }) + (shot ? '\nCapture : jointe au défaut dans QA-ALM' : ''), shot, date: new Date().toLocaleDateString((self.qaLoc ? self.qaLoc() : 'fr-FR')) });
  await chrome.storage.local.set({ almProject: P });
  return { id, shot: !!shot };
}

/** Défaut d'accessibilité dans QA-ALM : ignoré s'il existe déjà pour la même page et le même type de bug. */
async function createA11yDefect(a) {
  const { almProject } = await chrome.storage.local.get('almProject');
  const dup = ((almProject && almProject.defects) || []).find(x => x.title === a.titre && String(x.desc || '').includes(a.url));
  if (dup) return { id: dup.id, dup: true, shot: false };
  return createDefectFromAnomaly(a, '');
}

/** 💾 Reprise : l'état de l'exécution est sauvegardé après chaque étape (sans captures lourdes) ; si le panneau est fermé en cours de route, les résultats partiels restent consultables. */
async function runCheckpoint(r) {
  try {
    const lean = (a) => (a.a11y && a.a11y.screenshot ? { ...a, a11y: { ...a.a11y, screenshot: undefined } } : a);
    await chrome.storage.local.set({ runCheckpoint: { savedAt: new Date().toISOString(), finished: false, run: { ...r, steps: r.steps.map(({ screenshot, shotBefore, screen, figmaCheck, ...s }) => ({ ...s, actions: (s.actions || []).map(lean) })) } } });
  } catch (_) { /* quota de stockage atteint : la sauvegarde de fin d'exécution reste la référence */ }
}
async function showInterruptedRun() {
  try {
    const { runCheckpoint: cp } = await chrome.storage.local.get('runCheckpoint');
    if (!cp || cp.finished || !cp.run) return;
    const r = cp.run; const done = (r.steps || []).filter(s => ['pass', 'fail', 'blocked', 'skipped'].includes(s.status)).length;
    const el = add('sys', `⚠ Une exécution a été interrompue (panneau fermé ou onglet perdu) le ${esc(new Date(cp.savedAt).toLocaleString((self.qaLoc ? self.qaLoc() : 'fr-FR')))} : ${done}/${(r.steps || []).length} étape(s) jouée(s) pour « ${esc(String(r.plan && r.plan.title || r.caseId || '?').slice(0, 80))} ». <div class="acts"><button data-a="dl">⬇ Résultats partiels (JSON)</button><button data-a="rm">🗑 Ignorer</button></div>`, true);
    el.querySelector('[data-a=dl]').onclick = () => download(JSON.stringify(r, null, 2), 'execution-interrompue.json', 'application/json');
    el.querySelector('[data-a=rm]').onclick = async () => { await chrome.storage.local.remove('runCheckpoint'); el.remove(); };
  } catch (_) { /* ignoré */ }
}

/** Capture de la page au moment du constat (preuve de l'anomalie HTML). */
async function captureStepShot(step, tab) {
  try { const t0 = await chrome.tabs.get(tab.id); if (!t0.active) await chrome.tabs.update(tab.id, { active: true }); step.screenshot = await captureTab(tab.windowId); } catch (_) { /* onglet fermé ou capture refusée */ }
}

/** Une étape a une preuve si une assertion (ou une vérification tracking / accessibilité) a réussi. */
/** Étape dont l'attendu est déjà prouvé par ses assertions réussies : retourne la raison du PASS, sinon ''. `force` : ignore le décompte des clauses. */
function stepProvenDone(step, force) {
  if (step.figmaOnly || step.humanNeeded || step.tabSwitch || !stepHasProof(step)) return '';
  const acts = step.actions || [], last = acts[acts.length - 1];
  if (!last || !last.ok || last.passed === false || !['assert', 'track_check', 'a11y_audit'].includes(last.type)) return force ? 'Attendu vérifié par assertion' : '';
  const okAsserts = acts.filter(a => a.ok && a.type === 'assert' && a.passed !== false);
  const clauses = String(step.expected || '').split(/\s*(?:;|\n|\s+et\s+)\s*/).filter(x => x.trim().length > 3).length || 1;
  if (!force && last.type === 'assert' && okAsserts.length < clauses) return ''; // plusieurs attendus : on laisse l'IA prouver les autres
  const ev = okAsserts.length ? 'assertion « ' + (last.kind || 'text') + ' : ' + String(last.value || '').slice(0, 80) + ' » réussie' : last.type === 'track_check' ? 'vérification tracking réussie' : 'audit d’accessibilité réalisé';
  return 'Attendu prouvé : ' + ev;
}
function stepHasProof(step) { return (step.actions || []).some(a => a.ok && ['assert', 'track_check', 'a11y_audit'].includes(a.type) && a.passed !== false); }

/** Bloc de résultats d'un cas : verdict, téléchargements, fiches anomalies. */
function showRunResult(finalRun, p) {
  const ok = finalRun.verdict === 'PASS';
  const passed = finalRun.steps.filter(s => s.status === 'pass').length;
  const anos = buildAnomalies(finalRun);
  const res = add('bot', `${ok ? '✅ PASS' : '❌ FAIL'} — ${passed}/${finalRun.steps.length} étapes validées — ${anos.length} anomalie(s) à créer${finalRun.error ? '\nErreur : ' + finalRun.error : ''}
<div style="margin-top:6px;font-weight:600">📥 Résultats pour créer les anomalies (manuellement)</div>
<div class="acts"><button class="primary" data-a="html">⬇ Rapport HTML (captures + fiches)</button><button data-a="csv">⬇ CSV Excel</button><button data-a="md">⬇ Markdown</button><button data-a="repo">💾 Dépôt local</button></div>
<div style="margin-top:6px;font-weight:600">🧪 Automatisation</div>
<div class="acts"><button data-a="pw">⬇ Spec Playwright</button><button data-a="gh">⬇ Gherkin</button><button data-a="json">⬇ JSON</button></div>
<div style="margin-top:6px;font-weight:600">🗂 Scénarios</div>
<div class="acts"><button class="primary" data-a="addscn">${ok ? '➕ Ajouter aux scénarios (réussi)' : '✅ Valider et ajouter aux scénarios'}</button></div>`, true);
  const stamp = new Date(finalRun.startedAt).toISOString().slice(0, 16).replace(/[:T]/g, '-');
  if (p.proof && typeof proofAttach === 'function') proofAttach(res, finalRun, p, stamp);
  res.querySelector('[data-a=html]').onclick = () => download(anomaliesHtml(finalRun), `resultats-${slug(p.title)}-${stamp}.html`, 'text/html');
  res.querySelector('[data-a=csv]').onclick = () => download(anomaliesCsv(finalRun), `anomalies-${slug(p.title)}-${stamp}.csv`, 'text/csv');
  res.querySelector('[data-a=repo]').onclick = async (ev) => { const ok = await maybeSaveLocal({ title: p.title, startedAt: finalRun.startedAt, finishedAt: finalRun.finishedAt, runs: [{ ...finalRun, caseId: finalRun.caseId || '' }], notRun: [], agent: finalRun.agent ? { name: finalRun.agent.name, icon: finalRun.agent.icon } : null }, null, 'manuel', true); ev.target.textContent = ok ? '✔ Enregistré' : '💾 Dépôt local'; };
  anos.forEach(a => {
    const card = add('bot', `<b>${esc(a.id)}</b> ${esc(a.titre)}<div style="color:#6b6b6b;font-size:11.5px">${esc(a.type)} · ${esc(a.gravite)}</div><div class="acts"><button data-a="cp">📋 Copier pour Jira</button></div>`, true);
    card.querySelector('[data-a=cp]').onclick = async (ev) => { await navigator.clipboard.writeText(anomalyText(a)); ev.target.textContent = '✔ Copié'; };
    const db = document.createElement('button'); db.textContent = '🐞 Créer le défaut dans QA-ALM'; db.dataset.a = 'def';
    card.querySelector('.acts').appendChild(db);
    if (typeof anomalyHtmlButton === 'function') anomalyHtmlButton(card.querySelector('.acts'), a, { title: p.title, source: 'exécution ' + new Date(finalRun.startedAt || Date.now()).toLocaleString((self.qaLoc ? self.qaLoc() : 'fr-FR')) });
    db.onclick = async () => { db.disabled = true; if (typeof bugWithGlobal === 'function') bugWithGlobal(a, 'Résultat de l’exécution « ' + p.title + ' »', res.innerHTML, ''); const r = await createDefectFromAnomaly(a, finalRun.caseId || ''); db.textContent = `✔ ${r.id} créé dans QA-ALM${r.shot ? ' (capture jointe)' : ''}`; if (typeof bugHtmlButton === 'function') bugHtmlButton(db, [r.id]); };
  });
  if (anos.length && typeof anomalyHtmlButton === 'function') anomalyHtmlButton(res.querySelector('[data-a=html]').parentNode, anos, { title: p.title, source: 'exécution ' + new Date(finalRun.startedAt || Date.now()).toLocaleString((self.qaLoc ? self.qaLoc() : 'fr-FR')) }, `⬇ ${anos.length} anomalie(s) en HTML`);
  res.querySelector('[data-a=addscn]').onclick = () => scenarioAddForm(res, p, finalRun);
  res.querySelector('[data-a=pw]').onclick = () => download(toPlaywright(finalRun), slug(p.title) + '.spec.ts');
  res.querySelector('[data-a=gh]').onclick = () => download(toGherkin(p), slug(p.title) + '.feature');
  if (finalRun.startedAt) { res.dataset.runAt = finalRun.startedAt; res.dataset.runEnd = finalRun.finishedAt || ''; }
  res.querySelector('[data-a=json]').onclick = () => download(JSON.stringify(finalRun, null, 2), slug(p.title) + '-report.json');
  res.querySelector('[data-a=md]').onclick = () => download(anomaliesMarkdown(finalRun), `resultats-${slug(p.title)}-${stamp}.md`);
}

function describeAction(a, rec) {
  const st = rec.ok === false ? ` ⚠️ ${rec.error}` : '';
  switch (a.type) {
    case 'click': return `clic [${a.ref}] ${rec.locator || ''}${st}`;
    case 'type': return `saisie [${a.ref}] « ${/password/.test(a.text) ? '••••' : a.text} »${a.enter ? ' + Entrée' : ''}${st}`;
    case 'assert': return `vérif ${a.kind} ${a.value ?? '[' + a.ref + ']'} → ${rec.passed ? 'OK' : 'KO'}${st}`;
    case 'navigate': return `navigation ${a.url}${st}`;
    case 'back': return `retour à la page précédente${st}`;
    case 'store': return `mémorisé {{var.${rec.name || a.name}}} = ${rec.value ?? a.value}${st}`;
    case 'track_check': return `🏷 tracking « ${a.event || '?'} »${a.vendor ? ' (' + a.vendor + ')' : ''} → ${rec.passed ? 'OK' : 'KO'}${rec.summary ? ' — ' + rec.summary : ''}${st}`;
    case 'a11y_audit': return `audit accessibilité ${rec.level || a.level || 'wcag2aa'}${a.rules ? ' ' + a.rules.join(',') : ''} → ${rec.a11y ? rec.a11y.violations.length + ' violation(s)' : '?'}${st}`;
    default: return `${a.type} ${a.key || a.direction || a.ms || a.value || ''}${st}`;
  }
}

// ---------------- Exports ----------------
const slug = (s) => (s || 'cas-de-test').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);

function download(content, name, type = 'text/plain') {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([content], { type: type === 'application/zip' ? type : type + ';charset=utf-8' }));
  a.download = name;
  a.click();
}

function toGherkin(p) {
  const L = ['# language: fr', `Fonctionnalité: ${p.title}`, '', `  Scénario: ${p.title}`];
  if (p.preconditions) L.push(`    Etant donné ${p.preconditions}`);
  p.steps.forEach((s, i) => {
    L.push(`    ${i === 0 && !p.preconditions ? 'Etant donné que' : 'Quand'} ${s.action}`);
    L.push(`    Alors ${s.expected}`);
  });
  return L.join('\n') + '\n';
}

function jsStr(s) {
  // Gabarits → expressions : comptes (variables d'environnement), identité yopmail générée, valeurs mémorisées
  const parts = String(s).split(/(\{\{(?:email|password)(?::[\w-]+)?\}\}|\{\{yopmail\.\w+\}\}|\{\{var\.[\w-]+\}\})/).filter(Boolean).map(x => {
    let m;
    if ((m = x.match(/^\{\{(email|password)(?::([\w-]+))?\}\}$/))) return `process.env.TEST_${m[1].toUpperCase()}${m[2] && m[2] !== 'client' ? '_' + m[2].toUpperCase().replace(/-/g, '_') : ''}!`;
    if ((m = x.match(/^\{\{yopmail\.(\w+)\}\}$/))) return `YOP.${m[1]}`;
    if ((m = x.match(/^\{\{var\.([\w-]+)\}\}$/))) return `VARS[${JSON.stringify(m[1])}]`;
    return JSON.stringify(x);
  });
  return parts.join(' + ') || "''";
}

/** Locator Playwright tenant compte du cadre (iframe) où l'action a eu lieu. */
function pwLoc(a) {
  if (!a.locator) return 'page.locator("body")';
  if (!a.frameUrl) return a.locator;
  let sel = 'iframe';
  try { const u = new URL(a.frameUrl); sel = `iframe[src*=${JSON.stringify(u.pathname)}]`; } catch (_) { /* url inconnue */ }
  return a.locator.replace(/^page\./, `page.frameLocator(${JSON.stringify(sel)}).`);
}

const SPEC_HEADER = [
  "// Identité yopmail générée à chaque exécution, valeurs mémorisées entre étapes",
  "const YOP = (() => { const login = 'qa-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5); return { login, email: login + '@yopmail.com', password: 'Qa' + Math.random().toString(36).slice(2, 9) + '7!', inbox: 'https://yopmail.com/fr/?login=' + login }; })();",
  'const VARS: Record<string, string> = {};'
];

function toPlaywright(r, bare = false) {
  const L = bare ? [] : [
    "import { test, expect } from '@playwright/test';",
    ...(r.steps.some(s => s.actions.some(a => a.type === 'a11y_audit')) ? ["import AxeBuilder from '@axe-core/playwright'; // npm i -D @axe-core/playwright"] : []),
    '',
    `// Généré par QA007 le ${new Date().toLocaleString((self.qaLoc ? self.qaLoc() : 'fr-FR'))} — verdict de l'exécution : ${r.verdict}`,
    '// Identifiants : définir TEST_EMAIL et TEST_PASSWORD (et TEST_EMAIL_<ID> pour les autres comptes) dans l’environnement.',
    ...SPEC_HEADER, ''
  ];
  const red = r.steps.filter(s => !['pass', 'skipped'].includes(s.status));
  if (red.length) L.push(`// ⛔ EXPORT NON VERT : ${red.length} étape(s) en échec ou non jouée(s) lors de l'exécution (${red.map(s => (r.steps.indexOf(s) + 1)).join(', ')}). Le test est déclaré en test.fixme : à corriger avant de l'activer.`);
  L.push(
    `${red.length ? 'test.fixme' : 'test'}(${JSON.stringify(r.plan.title)}, async ({ page }) => {`,
    `  await page.goto(${JSON.stringify(r.startUrl)});`
  );
  r.steps.forEach((s, i) => {
    L.push('', `  await test.step(${JSON.stringify(`${i + 1}. ${s.action}`)}, async () => {`);
    if (s.figmaCheck || s.figma) {
      // Wording de la maquette : vérifié ici sur les libellés identiques lors de l'exécution de référence
      const ok = ((s.figmaCheck && s.figmaCheck.wording.items) || []).filter(x => x.status === 'identique').slice(0, 15);
      L.push(`    // 🎨 Maquette Figma « ${String((s.figma || s.figmaCheck.ref).name).replace(/\*\//g, '')} » — contrôle visuel fait par l'extension (non exporté)`);
      ok.forEach(x => L.push(`    await expect(page.locator('body')).toContainText(${JSON.stringify(x.figma)});`));
    }
    for (const a of s.actions.filter(x => x.ok)) {
      if (a.type === 'click') L.push(`    await ${pwLoc(a)}.click();`);
      else if (a.type === 'type') { L.push(`    await ${pwLoc(a)}.fill(${jsStr(a.template)});`); if (a.enter) L.push(`    await ${pwLoc(a)}.press('Enter');`); }
      else if (a.type === 'select') L.push(`    await ${pwLoc(a)}.selectOption(${JSON.stringify(a.value)});`);
      else if (a.type === 'store') {
        const v = String(a.value || '');
        const re = /^\d+$/.test(v) ? `/\\b\\d{${v.length}}\\b/` : null;
        L.push(re ? `    VARS[${JSON.stringify(a.name)}] = ((await page.locator('body').innerText()).match(${re}) || [''])[0]; // valeur d'exemple : ${v}`
                  : `    VARS[${JSON.stringify(a.name)}] = ${JSON.stringify(v)}; // TODO : lire la valeur sur la page (valeur de l'exécution enregistrée)`);
      }
      else if (a.type === 'press_key') L.push(`    await page.keyboard.press(${JSON.stringify(a.key || 'Enter')});`);
      else if (a.type === 'back') L.push('    await page.goBack();');
      else if (a.type === 'navigate') L.push(`    await page.goto(${a.urlTemplate ? jsStr(a.urlTemplate) : JSON.stringify(a.url)});`);
      else if (a.type === 'scroll') L.push(`    await page.mouse.wheel(0, ${a.direction === 'up' ? -600 : 600});`);
      else if (a.type === 'assert' && a.passed) {
        if (a.kind === 'url') L.push(`    await expect(page).toHaveURL(new RegExp(${JSON.stringify(a.value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))}));`);
        else if (a.kind === 'text') L.push(`    await expect(${a.frameUrl ? pwLoc({ locator: 'page.locator("body")', frameUrl: a.frameUrl }) : 'page.locator("body")'}).toContainText(${jsStr(a.valueTemplate || a.value)});`);
        else if (a.kind === 'visible') L.push(`    await expect(${a.locator}).toBeVisible();`);
      }
      else if (a.type === 'a11y_audit') {
        const TAGS = { wcag2a: ['wcag2a', 'wcag21a'], wcag2aa: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'], best: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'] };
        let b = 'new AxeBuilder({ page })';
        if (a.selector) b += `.include(${JSON.stringify(a.selector)})`;
        const au = a.a11y || {};
        (au.excluded || []).forEach(x => { b += `.exclude(${JSON.stringify(x)})`; });
        b += a.rules ? `.withRules(${JSON.stringify(a.rules)})` : au.ruleIds ? `.withRules(${JSON.stringify(au.ruleIds)})` : `.withTags(${JSON.stringify(au.tags || TAGS[a.level] || TAGS.wcag2aa)})`;
        const blockImpacts = ['critical', 'serious', 'moderate', 'minor'].slice(0, { critical: 1, serious: 2, moderate: 3, minor: 4 }[au.impactMin || 'serious'] || 2);
        L.push(`    const a11y = await ${b}.analyze();`);
        L.push(`    const blocking = a11y.violations.filter(v => ${JSON.stringify(blockImpacts)}.includes(v.impact ?? ''));`);
        L.push(`    expect(blocking.map(v => \`\${v.id} (\${v.nodes.length})\`)).toEqual([]);`);
        if (a.a11y && a.a11y.violations.length) L.push(`    // Lors de l’exécution : ${a.a11y.violations.map(v => v.id + '×' + v.count).join(', ')}`);
      }
    }
    L.push(`    // Attendu : ${s.expected}${s.status !== 'pass' ? `  — ⚠️ ${s.status.toUpperCase()} lors de l’exécution${s.reason ? ' : ' + s.reason : ''}` : ''}`, '  });');
  });
  L.push('});', '');
  return L.join('\n');
}

function toBugReport(r) {
  const failed = r.steps.find(s => s.status === 'fail');
  const L = [
    `# ${r.verdict === 'PASS' ? 'Rapport d’exécution' : 'Anomalie'} — ${r.plan.title}`, '',
    `- **Environnement** : ${r.startUrl}`,
    `- **Date** : ${new Date(r.startedAt).toLocaleString((self.qaLoc ? self.qaLoc() : 'fr-FR'))}`,
    `- **Navigateur** : ${navigator.userAgent}`,
    `- **Verdict** : ${r.verdict}`, ''
  ];
  if (r.plan.preconditions) L.push(`**Préconditions** : ${r.plan.preconditions}`, '');
  L.push('## Étapes', '');
  r.steps.forEach((s, i) => L.push(`${i + 1}. ${s.action} — *attendu : ${s.expected}* — **${s.status.toUpperCase()}**${s.reason ? ` (${s.reason})` : ''}`));
  if (failed) {
    L.push('', '## Résultat obtenu', '', failed.reason || 'Non précisé', '', '## Résultat attendu', '', failed.expected);
    const last = failed.actions[failed.actions.length - 1];
    if (last) L.push('', `URL au moment de l’échec : ${last.url}`);
  }
  if (r.error) L.push('', `Erreur technique : ${r.error}`);
  const audits = r.steps.flatMap(s => s.actions.filter(a => a.a11y).map(a => a.a11y));
  if (audits.length) L.push('', '## Tableau global des constats d’accessibilité', '', a11yGlobalMarkdown(audits));
  audits.forEach(au => L.push('', '---', '', a11yMarkdown(au, { noGlobal: true }).replace(/^# /, '## ')));
  return L.join('\n') + '\n';
}

// ---------------- Événements ----------------
$('send').onclick = onSend;
$('input').addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); onSend(); } });
$('stop').onclick = () => { userStopRequested = true; stopFlag = true; campaignStop = true; add('sys', '⏹ Arrêt de l’exécution…'); releaseStopWaits(); if (adjustResolve) { const f = adjustResolve; adjustResolve = null; f(null); } };
$('almBtn').onclick = () => chrome.tabs.create({ url: chrome.runtime.getURL('qa-alm.html') });
// ♿ Audit : la page de l'audit (page ciblée + paramétrage à valider) s'affiche d'abord ; le diagnostic part après validation
$('audit').onclick = () => (typeof openA11yCard === 'function' ? openA11yCard() : runA11yFromCard(null, null).catch(() => {}));
/** Lance le diagnostic ♿ : un seul bloc / la page, ou le MÊME test sur plusieurs blocs (résultat par critère et par bloc). */
async function runA11yFromCard(tabIn, cfgOverride) {
  if (run) return;
  const list = cfgOverride && Array.isArray(cfgOverride.focuses) ? cfgOverride.focuses.filter(Boolean) : [];
  if (list.length <= 1) { const res = {}; await runA11yOne(tabIn, cfgOverride, res); return res; }
  const tab = tabIn || await getTab(), results = [];
  for (let i = 0; i < list.length; i++) {
    add('sys', `━━ Bloc ${i + 1}/${list.length} : ${list[i]} ━━`);
    const res = {};
    const c = { ...cfgOverride, focus: list[i], focuses: [list[i]] };
    if (!cfgOverride.expectedEdited) c.expected = a11yExpectedText(c);
    try { await runA11yOne(tab, c, res); } catch (e) { res.units = res.units || [{ label: 'Diagnostic', st: 'ko', n: 0, detail: e.message }]; }
    res.focus = list[i]; res.units = res.units || []; results.push(res);
  }
  const url = (results.find(r => r.audit) || {}).audit ? results.find(r => r.audit).audit.url : tab.url;
  const card = add('bot', `<b>📊 Résultat par critère et par bloc — ${list.length} blocs</b><div class="meta">${esc(url)}</div>${a11yMatrixHtml(results)}<div class="acts"><button data-a="mrep">⬇ Rapport HTML (matrice, constats, tableaux de preuve, captures)</button><button data-a="matt">📎 Pièces jointes (captures, HTML, JSON par bloc)</button></div>`, true);
  if (results.some(r => r.rgaa)) add('bot', `<b>📋 Validation RGAA par bloc</b><table class="ihm" style="font-size:12px;width:100%"><thead><tr><th>Bloc</th><th>❌ NC détectés</th><th>⚠ À vérifier</th><th>✍ À juger</th><th>Critères en NC</th></tr></thead><tbody>${results.filter(r => r.rgaa).map(r => `<tr><td><code>${esc(r.focus)}</code></td><td>${r.rgaa.nc.length}</td><td>${r.rgaa.check}</td><td>${r.rgaa.todo}</td><td>${esc(r.rgaa.nc.slice(0, 12).join(', ') || '—')}</td></tr>`).join('')}</tbody></table><div class="meta">Le détail, le jugement critère par critère et le rapport de chaque bloc : bouton « Ouvrir le tableau » de sa carte RGAA.</div>`, true);
  const nm = 'a11y-blocs-' + slug(new URL(url).pathname || 'page');
  card.querySelector('[data-a=mrep]').onclick = () => download(a11yMultiReportHtml(results, { url }), nm + '-rapport.html', 'text/html');
  card.querySelector('[data-a=matt]').onclick = async () => { const n = await a11yDownloadAttachments(results, nm); add('sys', `📎 ${n} fichier(s) téléchargé(s).`); };
  return { multi: true, results };
}
async function runA11yOne(tabIn, cfgOverride, res) {
  const tab = tabIn || await getTab();
  const level = cfgOverride ? '' : $('auditLevel').value;
  if (!(await a11yOn())) { add('sys', A11Y_OFF_MSG); return; }
  const fp = cfgOverride && (cfgOverride.focus || (cfgOverride.criteria || []).length || cfgOverride.critFree) && typeof a11yFocusPlan === 'function' ? a11yFocusPlan(cfgOverride) : null, focusSel = (cfgOverride && cfgOverride.focus) || '';
  if (focusSel) { const pb = await a11yBlockProbe(tab.id, focusSel).catch(() => ({ found: false })); if (!pb.found) { add('err', `🎯 Bloc introuvable dans la page : « ${focusSel} »${pb.error ? ' (' + pb.error + ')' : ''}. Vérifie le sélecteur ou utilise « Choisir sur la page ».`); res.focus = focusSel; res.units = [{ label: 'Bloc', st: 'ko', n: 0, detail: 'bloc introuvable dans la page' }]; res.met = false; res.why = ['bloc introuvable']; return; } }
  if (fp && fp.unknown.length) add('sys', '⚠ Règle(s) axe inconnue(s), ignorée(s) : ' + fp.unknown.join(', '));
  const wait = add('sys', 'Audit axe-core lancé dans la page « ' + tab.title + ' »' + (focusSel ? ' — bloc ' + focusSel : '') + (fp && fp.rules.length ? ' — ' + fp.rules.length + ' règle(s) ciblée(s)' : '') + ' (panneau ♿ en direct)…');
  try {
    const rc = cfgOverride || {}, onlyFree = fp && fp.free.length && !fp.rules.length;
    const rgId = /^rg:/.test(rc.critOne || '') ? rc.critOne.slice(3) : '', rgRef2 = rgId ? await rgaaGetRef().catch(() => null) : null, rgRules = rgId ? a11yRgaaRules(rgRef2, rgId) : [];
    const wantAudit = !onlyFree && !(rgId && !rgRules.length) && (rc.runAxe !== false || (!(fp && fp.rules.length) && (rc.keyboard !== false || rc.reader !== false)));
    let audit = null; const freeRes = [];
    if (wantAudit) audit = await runA11yAudit(tab.id, { ...(level ? { level } : {}), ...(cfgOverride ? { cfg: cfgOverride } : {}), ...(focusSel ? { selector: focusSel, kbdSr: true } : {}), ...(rc.runAxe === false ? { noAxe: true } : {}), ...(fp && fp.rules.length ? { rules: fp.rules } : {}), live: true });
    wait.remove();
    if (fp && fp.free.length && rc.runFree !== false) {
      for (const consigne of fp.free) {
        if (typeof panelConfirm === 'function' && !(await panelConfirm(`Le code HTML du bloc « ${focusSel || 'page entière'} » (6 000 caractères au plus, sans script) est envoyé au modèle configuré pour vérifier : « ${consigne} ».\n\nAucune donnée saisie ni mot de passe n’est transmis.`, { ok: 'Vérifier avec l’IA' }))) continue;
        const w2 = add('sys', '🧠 L’IA vérifie : ' + consigne);
        try { const fr = await a11yFreeCheck(tab.id, focusSel, consigne); freeRes.push({ consigne, r: fr }); w2.remove(); const fe = add('bot', a11yFreeCheckHtml(consigne, focusSel, fr) + (focusSel ? '<div class="acts"><button data-a="locblk">📍 Localiser le bloc</button></div>' : ''), true); const fb = fe.querySelector('[data-a=locblk]'); if (fb) fb.onclick = () => a11yFollow(tab.id, { action: 'show', sel: focusSel, text: 'Bloc audité' }).catch(e2 => add('err', 'Localisation impossible : ' + e2.message)); }
        catch (e) { w2.remove(); add('err', '🎯 Vérification IA impossible : ' + e.message); }
      }
    }
    if (focusSel || (fp && fp.rules.length)) add('sys', `🎯 Audit ciblé : bloc ${focusSel || 'page entière'}${fp && fp.rules.length ? ' · critères : ' + [...(cfgOverride.criteria || []).map(k => A11Y_CRITERIA[k].l), ...(fp.rules.length && cfgOverride.critFree ? [] : [])].join(', ') + (cfgOverride.critFree && !fp.free.length ? ' ' + cfgOverride.critFree : '') : ''}. Le parcours clavier et lecteur d’écran de toute la page n’est pas rejoué.`);
    // Attendu pré-validé, preuve (capture du bloc) et données HTML : à la demande
    if (cfgOverride && (cfgOverride.expected || cfgOverride.proof || cfgOverride.htmldata || cfgOverride.ptable)) {
      const blocking = audit ? audit.violations.filter(v => a11yIsBlocking(v.impact, audit.impactMin)) : [];
      const notChecked = fp && rc.runFree !== false ? Math.max(0, fp.free.length - freeRes.length) : 0, notConf = freeRes.filter(f => f.r.verdict !== 'conforme');
      const why = [blocking.length ? `${blocking.length} violation(s) bloquante(s) (${blocking.map(v => v.id).join(', ')})` : '', ...notConf.map(f => `avis IA « ${f.r.verdict} » pour « ${f.consigne} »`), notChecked ? `${notChecked} consigne(s) non vérifiée(s) par l’IA (refus, erreur ou IA indisponible)` : ''].filter(Boolean);
      const pt = cfgOverride.ptable ? await a11yProofTable(tab.id, focusSel, cfgOverride.criteria).catch(() => ({ rows: [], found: false })) : null;
      if (pt && pt.rows.some(r => r.verdict === 'ko')) why.push(`${pt.rows.filter(r => r.verdict === 'ko').length} contrôle(s) HTML/CSS en échec dans le tableau de preuve`);
      const met = !why.length;
      const shot = cfgOverride.proof ? await a11yBlockShot(tab, focusSel) : null;
      const pb = cfgOverride.htmldata ? await a11yBlockProbe(tab.id, focusSel || 'body', true).catch(() => ({})) : {};
      const exp = cfgOverride.expected || a11yExpectedText(cfgOverride);
      const rep = a11yProofReport({ url: audit ? audit.url : tab.url, focus: focusSel, expected: exp, met, why, pt, audit, free: freeRes, shot, html: pb.html || '' });
      Object.assign(res, { expected: exp, met, why, pt, shot, html: pb.html || '' });
      const card = add('bot', `<b>${met ? '✅ Attendu atteint' : '❌ Attendu non atteint'}</b> — ${esc(exp)}<div class="meta">${met ? 'Aucune violation bloquante' + (freeRes.length ? ' et avis IA conforme.' : '.') : '<b>Pourquoi :</b> ' + why.map(esc).join(' ; ') + '.'}</div>${shot ? `<img alt="Capture du bloc audité" style="max-width:100%;border:1px solid var(--bd);margin-top:6px" src="${shot}">` : (cfgOverride.proof ? '<div class="meta">📸 Capture impossible (bloc hors écran ou onglet non visible).</div>' : '')}${pb.html ? `<details style="margin-top:6px"><summary>🧾 Code HTML du bloc</summary><pre style="white-space:pre-wrap;word-break:break-all;font-size:11px;max-height:200px;overflow:auto">${esc(pb.html)}</pre></details>` : ''}${pt ? `<details open style="margin-top:6px"><summary><b>📋 Tableau de preuve HTML + CSS ↔ attendu</b></summary>${pt.rows.length ? a11yProofTableHtml(pt, true) : '<div class="meta">Aucun élément contrôlable pour ces critères dans ce bloc.</div>'}</details>` : ''}<div class="acts"><button data-a="rep">⬇ Rapport HTML (attendu, constats, preuve, données)</button>${focusSel ? '<button data-a="locblk" title="Entoure le bloc audité sur la page">📍 Localiser le bloc</button>' : ''}${audit && audit.violations.length ? '<button data-a="locall" title="Place des repères numérotés sur chaque constat dans la page">📍 Localiser les constats</button>' : ''}</div>`, true);
      const lb = card.querySelector('[data-a=locblk]'); if (lb) lb.onclick = () => a11yFollow(tab.id, { action: 'show', sel: focusSel, text: 'Bloc audité' }).catch(e => add('err', 'Localisation impossible : ' + e.message));
      const la = card.querySelector('[data-a=locall]'); if (la) la.onclick = async () => { try { const r = await a11yLocate(tab.id, { action: 'all', items: a11yItems(audit).map(it => ({ n: it.n, rule: it.rule, impact: it.impact, help: it.help, sel: it.sel, html: it.html, summary: it.summary, kind: it.kind, type: it.type })) }); add(r.found ? 'bot' : 'err', r.found ? `📍 ${r.found} élément(s) localisé(s) sur la page.` : '📍 Aucun élément localisé sur la page.'); } catch (e) { add('err', 'Localisation impossible : ' + e.message); } };
      card.querySelector('[data-a=rep]').onclick = () => download(audit ? a11yFullReportHtml(audit, { focus: focusSel, expected: exp, met, why, pt, free: freeRes, shot, html: pb.html || '' }) : rep, 'a11y-preuve-' + slug(new URL(tab.url).pathname || 'page') + '.html', 'text/html');
    }
    let rgDetH = null;
    if (rc.critOne) {
      try {
        let rgDet = null, rgMiss = '';
        if (rgId && rgRef2) {
          const base = audit || { violations: [], incomplete: [], incompleteIds: [], passIds: [] };
          let det = rgaaDetect(rgRef2, base);
          try { det = rgaaFullDetect(rgRef2, await rgaaCollect(tab.id), det); } catch (er) { rgMiss = ' (collecte de la page impossible : ' + er.message + ')'; }
          rgDet = det[rgId] || { st: 'manual' }; rgDetH = rgDet;
        }
        const extra = rgDet && rgDet.st === 'nc' && !(audit && audit.violations.length) ? (rgDet.fails || rgDet.why || ['qa-rgaa-' + rgId]).map(x => 'RGAA ' + rgId + ' @ ' + (typeof x === 'string' ? x : (x && (x.sel || x.el || x.text)) || JSON.stringify(x)).slice(0, 120)) : [];
        const cr = await a11yCritCompare({ url: audit ? audit.url : tab.url, focus: focusSel, critOne: rc.critOne, violations: audit ? audit.violations : [], free: freeRes, extra });
        if (rgDet) {
          cr.ok = !cr.cur.viol.length && !['nc', 'check', 'manual'].includes(rgDet.st);
          const fx = rc.critMode === 'fix' && cr.prev;
          cr.head = rgDet.st === 'nc' || cr.cur.viol.length ? (fx ? '❌ Mise en conformité non validée' : '❌ Critère non validé') : rgDet.st === 'check' ? '⚠ À vérifier à la main (doute de l’outil)' : rgDet.st === 'manual' ? '🖐 Non vérifiable automatiquement : à contrôler à la main' : rgDet.st === 'na' ? '⚪ Aucun élément concerné (non applicable proposé)' : (fx ? '🟢 Aucun défaut détecté après correctif (à valider par un humain)' : '🟢 Aucun défaut détecté (à valider par un humain)');
        }
        const optTxt = (document.querySelector('[data-ac=critOne] option[value="' + rc.critOne.replace(/"/g, '') + '"]') || {}).textContent || rc.critOne;
        let html = a11yCritVerdictHtml({ focus: focusSel }, cr, rc.critMode, optTxt);
        if (rgDet) {
          const stt = RGAA_STATUS[rgDet.st] || RGAA_STATUS.manual, rcrit = a11yRgaaCrit(rgRef2, rgId);
          html += `<div style="margin:6px 0;padding:6px;border-radius:6px;background:${stt.color}"><b>${stt.icon} RGAA ${esc(rgId)} : ${esc(stt.label)}</b>${rgDet.why && rgDet.why.length ? '<div class="meta">' + rgDet.why.slice(0, 4).map(esc).join(' ; ') + '</div>' : ''}${rgRules.length ? '<div class="meta">Règles axe-core liées : ' + esc(rgRules.join(', ')) + '</div>' : '<div class="meta">Aucune règle automatique liée à ce critère : seule la collecte de la page et le contrôle manuel s’appliquent.</div>'}${rgMiss ? '<div class="meta">⚠' + esc(rgMiss) + '</div>' : ''}</div>`;
          if (rcrit && rcrit.tests && rcrit.tests.length) html += `<details ${['manual', 'okauto', 'na'].includes(rgDet.st) ? 'open' : ''}><summary><b>🖐 Tests RGAA à dérouler à la main (${rcrit.tests.length})</b></summary><ol style="margin:2px 0 2px 18px;padding:0;font-size:11.5px">${rcrit.tests.map(t => `<li><b>${esc(t.id)}</b> — ${esc(String(t.text).replace(/\s+/g, ' ').slice(0, 220))}</li>`).join('')}</ol><div class="meta">Le statut automatique ne remplace pas ces tests : un critère « aucun défaut détecté » reste à valider par un humain.</div></details>`;
        }
        add('bot', html, true);
      } catch (e) { add('err', 'Verdict du critère indisponible : ' + e.message); }
    }
    // Résultat par critère pour ce bloc, avec rapport et pièces jointes
    Object.assign(res, { focus: focusSel, audit, free: freeRes });
    if (rc.proofEach && audit && audit.violations.length && typeof a11yCaptureProofs === 'function') { const w3 = add('sys', '📸 Preuve par constat : capture des éléments en défaut…'); try { const np = await a11yCaptureProofs(tab, audit); w3.remove(); add('sys', `📸 ${np} preuve(s) capturée(s) (12 éléments au plus).`); } catch (e) { w3.remove(); add('err', 'Preuves par constat impossibles : ' + e.message); } }
    if (rc.runRgaa && typeof a11yRgaaRun === 'function') { try { res.rgaa = await a11yRgaaRun(tab, audit, focusSel); } catch (e) { add('err', '📋 Validation RGAA impossible : ' + e.message); } }
    if (rc.criteria && (rc.criteria.length || rc.critFree || rc.critOne || focusSel)) {
      try {
        res.units = a11yUnits(rc, audit, freeRes, rgId ? { id: rgId, det: rgDetH || { st: 'manual' }, rules: rgRules, title: (a11yRgaaCrit(rgRef2, rgId) || {}).title } : null);
        if (res.met === undefined) res.met = !res.units.some(u => u.st === 'ko' || u.st === 'check');
        if (!res.expected) res.expected = rc.expected || a11yExpectedText(rc);
        const url0 = audit ? audit.url : tab.url, cardU = add('bot', `<b>📊 Résultat par critère</b> — bloc <code>${esc(focusSel || 'page entière')}</code>${a11yUnitsHtml(res)}<div class="acts"><button data-a="urep">⬇ Rapport HTML (preuves incluses)</button><button data-a="uatt">📎 Pièces jointes (capture, HTML, JSON)</button></div>${rc.proof || rc.htmldata || rc.ptable ? '' : '<div class="meta">Aucune preuve cochée (📸 capture, 🧾 HTML, 📋 tableau) : le rapport ne contiendra que les constats.</div>'}`, true);
        const nm0 = 'a11y-' + slug(focusSel || 'page') + '-' + slug(new URL(url0).pathname || 'page');
        cardU.querySelector('[data-a=urep]').onclick = () => download(a11yMultiReportHtml([res], { url: url0 }), nm0 + '-rapport.html', 'text/html');
        cardU.querySelector('[data-a=uatt]').onclick = async () => { const n = await a11yDownloadAttachments([res], nm0); add('sys', `📎 ${n} fichier(s) téléchargé(s).`); };
      } catch (e) { add('err', 'Résultat par critère indisponible : ' + e.message); }
    }
    if (!audit) return;
    if (audit.fallbackFrom) add('sys', '⚠ axe-core indisponible sur cette page (' + audit.fallbackFrom + ') : analyse IA de secours, à vérifier manuellement.');
    await rememberA11yAudit(audit);
    const el = add('bot', a11yHtml(audit) + '<div class="acts"><button data-a="md">⬇ Rapport Markdown</button><button data-a="json">⬇ JSON</button><button data-a="pw">⬇ Spec Playwright</button><button class="primary" data-a="rhtml">🌐 Rapport d’exécution (HTML)</button><button data-a="redit" title="Modifier le rapport (brouillon) et gérer ses versions">✏ Modifier le rapport · versions</button></div>', true);
    const name = 'a11y-' + slug(new URL(audit.url).pathname || 'page');
    el.querySelector('[data-a=rhtml]').onclick = () => download(a11yFullReportHtml(audit, { focus: (typeof cfgOverride !== 'undefined' && cfgOverride && cfgOverride.focus) || '' }), name + '-rapport-execution.html', 'text/html');
    el.querySelector('[data-a=redit]').onclick = () => repEditorCard(audit, (typeof cfgOverride !== 'undefined' && cfgOverride && cfgOverride.focus) || '', (h) => add('bot', h, true)).catch(e => add('err', 'Éditeur de rapport : ' + e.message));
    el.querySelector('[data-a=md]').onclick = () => download(a11yMarkdown(audit), name + '.md');
    bindA11yCard(el, audit, tab.id);
    try { recapA11yAttach(audit, tab, (typeof cfgOverride !== 'undefined' && cfgOverride && cfgOverride.focus) || ''); } catch (e) { add('err', 'Récapitulatif indisponible : ' + e.message); }
    el.querySelector('[data-a=json]').onclick = () => download(JSON.stringify(audit, null, 2), name + '.json');
    el.querySelector('[data-a=pw]').onclick = () => download(toPlaywright({
      plan: { title: 'Accessibilité ' + audit.level + ' — ' + new URL(audit.url).pathname }, startUrl: audit.url, verdict: audit.violations.some(v => a11yIsBlocking(v.impact, audit.impactMin)) ? 'FAIL' : 'PASS',
      steps: [{ action: 'Audit axe-core ' + audit.level, expected: '0 violation d’impact ' + IMPACT_FR[audit.impactMin || 'serious'] + ' ou plus', status: audit.violations.some(v => a11yIsBlocking(v.impact, audit.impactMin)) ? 'fail' : 'pass', actions: [{ type: 'a11y_audit', ok: true, level: audit.level, a11y: audit }] }]
    }), name + '.spec.ts');
  } catch (e) { wait.remove(); add('err', 'Audit impossible : ' + e.message); throw e; }
}

// ♿ Bouton Audit : grisé quand les tests d'accessibilité sont désactivés (Options → Accessibilité)
async function syncAuditBtn() {
  const on = await a11yOn();
  const b = $('audit');
  b.classList.toggle('off', !on);
  b.title = on ? 'Audit accessibilité axe-core de la page (lancé dans la page)' : 'Tests d’accessibilité désactivés : active-les dans Options → Accessibilité';
  $('auditLevel').disabled = !on;
}
chrome.storage.onChanged.addListener((c) => { if (c.a11yCfg) syncAuditBtn(); });
syncAuditBtn();

$('reset').onclick = () => { if (run) return; chat = []; plan = null; lastSuite = null; editor = null; chrome.storage.local.remove('currentSuite'); sessionId = crypto.randomUUID(); msgBox.innerHTML = ''; welcome(); }; // vide uniquement la session de l'onglet affiché

/** Bascule vers la session de l'onglet : l'état de l'onglet quitté est conservé (messages avec leurs boutons, plan, jeu de cas). */
function switchSession(tabId, force = false) {
  if (FORCED_TAB || tabId == null || tabId === curTab) return;
  if (!force && PIN.tabId != null && tabId !== PIN.tabId) return; // 📌 épinglé : le panneau garde la session de l'onglet épinglé
  if (run || runTabId != null) { pendingTab = tabId; return; } // une exécution pilote l'onglet : on bascule à sa fin (le panneau reste sur l'exécution)
  if (curTab != null) tabSessions.set(curTab, { box: msgBox, chat, plan, lastSuite, editor, sessionId });
  curTab = tabId;
  const s = tabSessions.get(tabId);
  [...$('msgs').children].forEach(c => { c.hidden = true; });
  if (s) { msgBox = s.box; msgBox.hidden = false; ({ chat, plan, lastSuite, editor, sessionId } = s); }
  else { msgBox = makeSessionBox(); chat = []; plan = null; lastSuite = null; editor = null; sessionId = crypto.randomUUID(); welcome(); }
  $('msgs').scrollTop = 1e9;
}
if (!FORCED_TAB && chrome.tabs && chrome.tabs.onActivated) {
  let myWin = null;
  chrome.windows.getCurrent().then(w => { myWin = w.id; }).catch(() => {});
  getTab().then(t => { if (t && curTab == null) { curTab = t.id; } }).catch(() => {});
  chrome.tabs.onActivated.addListener(({ tabId, windowId }) => { if (myWin == null || windowId === myWin) switchSession(tabId); });
  chrome.tabs.onRemoved.addListener((tabId) => { const s = tabSessions.get(tabId); if (s) { s.box.remove(); tabSessions.delete(tabId); } if (pendingTab === tabId) pendingTab = null; });
  setInterval(() => { if (pendingTab != null && !run && runTabId == null) { const t = pendingTab; pendingTab = null; switchSession(PIN.tabId != null ? PIN.tabId : t); } }, 800);
}

/** Message d’accueil repliable (▾ Aide) : le texte reste complet, il se déplie ou se replie d’un clic. */
// Mémorise l’ouverture de l’aide (listener, pas d’attribut inline : la CSP de l’extension les bloque)
document.addEventListener('toggle', (e) => {
  if (e.target && e.target.matches && e.target.matches('details.welcome')) { try { localStorage.setItem('qaWelcomeOpen', e.target.open ? '1' : '0'); } catch (_) { /* stockage indisponible */ } }
}, true);
function welcomeHtml(text) {
  const paras = String(text).split(/\n\s*\n/).map(p => '<p style="margin:4px 0">' + esc(p.trim()).replace(/\n/g, '<br>') + '</p>').join('');
  let open = true; try { open = localStorage.getItem('qaWelcomeOpen') !== '0'; } catch (_) { /* stockage indisponible : ouvert */ }
  return `<details class="welcome" ${open ? 'open' : ''}><summary style="cursor:pointer;font-weight:700">👋 Bienvenue — comment ça marche</summary>${paras}</details>`;
}
/** Panier vide avant chaque exécution à froid (réglage Options → Exécution, activé par défaut). */
/** Déclare l'étape non exécutée comme anomalie : fiche QA-ALM (Anomalies) + ticket prêt à copier. */
async function declareStepAnomaly(run, i, caseId) {
  let a = null;
  { const st = run && run.steps && run.steps[i]; if (st && st.status !== 'fail') { st.status = 'fail'; st.reason = st.reason || st.lastReason || 'Résultat non conforme'; } } // constat affiché avant la clôture du pas
  try { a = buildAnomalies(run).find(x => x.etape === i + 1 && x.type === 'Fonctionnelle'); } catch (e) { add('err', 'Ticket impossible : ' + e.message); return; }
  if (!a) { add('err', 'Ticket impossible : étape introuvable dans l’exécution'); return; }
  const text = anomalyText(a);
  const { almProject } = await chrome.storage.local.get('almProject');
  const P = almProject || { folders: [], reqs: [], cases: [], sets: [], runs: [], defects: [] };
  P.defects = P.defects || [];
  const id = 'ANO-' + String(P.defects.length + 1).padStart(3, '0');
  P.defects.push({ id, title: a.titre, sev: a.gravite, status: 'Ouverte', caseId: caseId || '', jira: '', desc: text, date: new Date().toLocaleDateString((self.qaLoc ? self.qaLoc() : 'fr-FR')) });
  await chrome.storage.local.set({ almProject: P });
  const el = add('bot', `<b>🐞 ${esc(id)}</b> créée dans QA-ALM (Anomalies) — ${esc(a.titre)}<pre style="white-space:pre-wrap;font-size:12px">${esc(text)}</pre><div class="acts"><button data-t="copy">📋 Copier le ticket</button><button data-t="md">⬇ .md</button></div>`, true);
  el.querySelector('[data-t=copy]').onclick = () => navigator.clipboard.writeText(text).then(() => add('sys', 'Ticket copié.'));
  el.querySelector('[data-t=md]').onclick = () => download(text, id + '.md');
}

// 🧾 Données d’exécution (Options) : variables {{data.nom}} résolues à l’exécution
let execDataMap = {};
async function loadExecData() {
  const { execData = {} } = await chrome.storage.local.get('execData');
  const map = {};
  if (typeof yopCreateVars === 'function') { try { Object.assign(map, await yopCreateVars()); } catch (_) { /* facultatif */ } }
  (Array.isArray(execData.vars) ? execData.vars : []).forEach(v => { if (v && v.name) map[String(v.name).toLowerCase()] = { value: String(v.value ?? ''), secret: !!v.secret }; });
  return { map };
}
function dataPromptLine() {
  const names = Object.keys(execDataMap).filter(n => execDataMap[n].secret || execDataMap[n].value !== '');
  if (!names.length) return '';
  return 'Données d’exécution (valeurs à utiliser telles quelles ; les champs 🔒 restent masqués sous forme {{data.nom}}) : '
    + names.map(n => `${n} = ${execDataMap[n].secret ? '{{data.' + n + '}} 🔒' : execDataMap[n].value}`).join(' ; ') + '\n';
}
/** Met à jour le cas correspondant dans QA-ALM dès qu'un cas échoue ou est bloqué (cas repérés par leur identifiant ALM). */
async function syncAlmStatus(t, r, reason) {
  try {
    const { almProject } = await chrome.storage.local.get('almProject');
    const c = almProject && (almProject.cases || []).find(x => x.id === t.id);
    if (!c) return;
    const verdict = r.verdict;
    if (verdict === 'IGNORÉ' || verdict === 'ARRÊTÉ') return; // cas passé ou arrêté volontairement : le statut QA-ALM ne change pas
    const st = verdict === 'PASS' ? 'PASS' : verdict === 'BLOQUÉ' ? 'BLOQUÉ' : 'FAIL';
    const failed = (r.steps || []).find(s => s.status === 'fail');
    c.status = st; c.lastRun = new Date().toLocaleString((self.qaLoc ? self.qaLoc() : 'fr-FR'));
    c.comment = st === 'PASS' ? '' : (reason || (failed && failed.reason) || 'Échec ou blocage signalé par l’agent');
    await chrome.storage.local.set({ almProject });
    if (st !== 'PASS') add('err', `⛔ ${t.id} signalé dans QA-ALM : ${st} — ${c.comment}`);
  } catch (_) { /* QA-ALM absent : pas de synchronisation */ }
}

function welcome() {
  add('bot', welcomeHtml(`Bonjour ! Clique sur 🔎 Rechercher dans Jira (mots-clés, projet, type, statut, sprint en cours, tes filtres favoris), coche les tickets et crée leurs cas de test. Tu peux aussi saisir directement un numéro de ticket (ex. QA-42), plusieurs (QA-42, QA-43) ou une requête JQL.

1. Je lis l’US dans Jira (lecture seule) : description, critères d’acceptation, commentaires, bugs liés.
2. Je crée les cas de test. Tu les modifies, puis tu les valides ✅.
3. J’exécute les cas validés en direct dans l’onglet du site.
4. Tu vois les résultats ici et tu les télécharges (rapport HTML avec captures, CSV, fiches anomalies à copier dans Jira).

▶ Rejouer des scénarios sauvegardés, directement dans le chat : « /rejouer », « rejoue les scénarios de la squad Tunnel d’achat », « rejoue tous les E2E », « relance les scénarios en échec », « rejoue « TNR Ajout panier » sans Chrome » ou « … en fond ».`), true);
}
welcome();

// Reprise du dernier jeu de cas (brouillon conservé dans ce navigateur)
chrome.storage.local.get('currentSuite').then(({ currentSuite }) => {
  if (!currentSuite || !currentSuite.testCases || !currentSuite.testCases.length) return;
  const el = add('sys', '');
  el.innerHTML = `📝 Jeu de cas en cours : ${esc((currentSuite.stories || []).map(s => s.key).filter(Boolean).join(', ') || 'US')} (${currentSuite.testCases.length} cas) — <button class="lnk" id="resume">Reprendre</button>`;
  el.querySelector('#resume').onclick = () => { lastSuite = currentSuite; el.remove(); showEditor(); };
});

// ======================= ⚡ Accélération : rejeu sans IA + actions groupées =======================
const BATCH_RULES = `
MODE RAPIDE (actions groupées) : tu peux répondre {"thought":"…","actions":[{…},{…}]} avec jusqu'à 6 actions exécutées dans l'ordre, sans nouvel instantané entre elles.
- Groupe uniquement des actions sur des éléments présents dans l'instantané courant (ex. saisir l'identifiant, saisir le mot de passe avec "enter":true, puis "assert", puis "step_result").
- Tout ce qui suit un changement de page (navigate, clic sur un lien) attend le tour suivant : arrête le lot à cette action.
- Un "step_result" pass en fin de lot n'est retenu que si toutes les actions du lot ont réussi ; sinon tu recevras un nouvel instantané.
- En cas de doute, une seule action ("action":{…}) reste valable.`;

const pickDesc = (d) => ({ tag: d.tag, text: d.text, label: d.label, placeholder: d.placeholder || '', testid: d.testid || '', name: d.name || '', type: d.type || '', role: d.role || '', ...(d.id ? { id: d.id } : {}), ...(d.nth != null ? { nth: d.nth, same: d.same } : {}) });

/** Retrouve dans l'instantané l'élément décrit par une action enregistrée (unique, sinon null). */
function findByDesc(snap, desc) {
  if (!desc) return null;
  const n = (x) => String(x || '').trim().toLowerCase();
  const scored = snap.elements.filter(e => e.tag === desc.tag && (!desc.testid || e.testid === desc.testid)).map(e => {
    let sc = 0;
    if (desc.testid && e.testid === desc.testid) sc += 5;
    if (desc.text && n(e.text) === n(desc.text)) sc += 3;
    if (desc.label && n(e.label) === n(desc.label)) sc += 2;
    if (desc.placeholder && e.placeholder === desc.placeholder) sc += 3;
    if (desc.name && e.name === desc.name) sc += 2;
    if (desc.type && e.type === desc.type) sc += 1;
    return { e, sc };
  }).filter(x => x.sc >= 3).sort((a, b) => b.sc - a.sc);
  if (!scored.length || (scored[1] && scored[1].sc === scored[0].sc && !(scored[0].e.inViewport && !scored[1].e.inViewport))) return null;
  return scored[0].e;
}

/** Rejoue sans IA les actions d'une exécution réussie. Verdict « pass », ou null = l'IA reprend la main. */
async function replayStep(step, recs, tab, traceEl, history, slowMo) {
  if (recs.some(r => r.type === 'store' || r.type === 'a11y_audit' || r.type === 'track_check') || !recs.some(r => r.type === 'assert')) return null; // l'IA doit lire la page (ou vérifier les envois de mesure)
  traceEl.textContent += '\n  ⚡ rejeu sans IA…';
  for (const r of recs) {
    const rec = { ...r, replayed: true, ok: false };
    try {
      let result;
      if (r.type === 'navigate') {
        const url = withVars(r.urlTemplate || r.url, run.vars);
        if ((await envViolation(url)) || !(await isAllowedUrl(url))) return null;
        await chrome.tabs.update(tab.id, { url }); rec.url = url; result = { ok: true };
      } else if (r.type === 'wait') { await sleep(Math.min(r.ms || 800, 5000)); result = { ok: true }; }
      else if (r.type === 'press_key' || r.type === 'scroll' || (r.type === 'assert' && r.kind !== 'visible')) {
        const val = r.type === 'assert' ? withVars(r.value, run.vars) : undefined;
        result = await actOn(tab.id, { type: r.type, key: r.key, direction: r.direction, kind: r.kind, value: val }, slowMo);
        if (r.type === 'assert') { rec.passed = result.passed; if (!result.passed) { history.push(`(⚡ rejeu : vérification « ${val} » non retrouvée — reprends à partir de l’état actuel)`); return null; } }
      } else {
        const snap = await snapshotAll(tab.id);
        const el = findByDesc(snap, r.desc);
        if (!el) { history.push(`(⚡ rejeu : élément « ${(r.desc && (r.desc.text || r.desc.label || r.desc.placeholder)) || r.type} » introuvable — reprends à partir de l’état actuel)`); return null; }
        if (r.type === 'click' && SENSITIVE.test(`${el.text} ${el.label}`) && !(await payClickAllowed(tab, `${el.text} ${el.label}`))) return null; // l'IA demandera confirmation
        const payload = { type: r.type, ref: el.ref, kind: r.kind };
        if (r.type === 'type') { payload.text = await fillSecrets(r.template || '', run.vars); payload.secret = /\{\{(password(:[\w-]+)?|yopmail\.password)\}\}/.test(r.template || ''); payload.enter = !!r.enter; }
        if (r.type === 'select') payload.value = withVars(r.valueTemplate || r.value, run.vars);
        result = await actOn(tab.id, payload, PROF.slowMo);
        rec.locator = result.locator; if (result.desc) rec.desc = pickDesc(result.desc);
        if (r.type === 'assert') { rec.passed = result.passed; if (!result.passed) return null; }
      }
      if (!result.ok) throw new Error(result.error);
      rec.ok = true;
    } catch (e) { rec.error = e.message; step.actions.push(rec); history.push(`(⚡ rejeu interrompu : ${e.message} — reprends à partir de l’état actuel)`); return null; }
    step.actions.push(rec);
    const label = describeAction(r, rec);
    history.push('- ' + label + ' (rejoué sans IA)'); traceEl.textContent += `\n  ⚡ ${label}`;
    if (!['assert', 'wait'].includes(r.type)) await waitReady(tab.id);
    run.stats.replayedActions++;
  }
  run.stats.replayedSteps++;
  return { status: 'pass', reason: `Rejoué sans IA (${recs.length} action(s), vérifications retrouvées)` };
}

/** Mémorise les actions d'un cas réussi pour le rejouer sans IA la prochaine fois. */
function buildReplay(r) {
  if (r.verdict !== 'PASS') return null;
  return r.steps.map(st => (st.figmaOnly || st.humanNeeded) ? [] : st.actions.filter(a => a.ok && a.type !== 'step_result').map(a => {
    const o = { type: a.type };
    ['desc', 'template', 'enter', 'value', 'valueTemplate', 'key', 'direction', 'ms', 'kind', 'url', 'urlTemplate', 'frameUrl', 'name'].forEach(k => { if (a[k] !== undefined && a[k] !== null) o[k] = a[k]; });
    if (a.type === 'assert' && a.passed === false) return null;
    return o;
  }).filter(Boolean));
}

/** Bandeau de vitesse d'un run : durée, appels IA, étapes rejouées sans IA. */
function runSpeedLine(r) {
  const st = r.stats || {}; const sec = Math.round((new Date(r.finishedAt) - new Date(r.startedAt)) / 1000);
  return `⏱ ${sec} s · ${st.llmCalls ?? '?'} appel(s) IA${st.inTok || st.outTok ? ` (${st.inTok || 0} jetons envoyés, ${st.outTok || 0} reçus)` : ''}${st.replayedSteps ? ` · ⚡ ${st.replayedSteps} étape(s) rejouée(s) sans IA` : ''}${st.speed ? ' · rythme ' + st.speed : ''}`;
}

// ======================= 🎨 Contrôle IHM / wording (Figma) =======================
const FIGMA_STEP_RE = /(contr[ôo]l|v[ée]rifi|compar)\w*[^.]*\b(ihm|maquette|figma|wording|libell[ée]s?)\b/i;

/** 🔀 Étapes qui parlent d'états / de statuts : preuve AVANT et APRÈS (captures + libellés d'état lus sur la page). */
const STATE_RE = /\b(statut|status|[ée]tat|passe\s+(?:à|a)|devient|chang(?:e|ement)|confirm[ée]e?|valid[ée]e?|annul[ée]e?|exp[ée]di[ée]e?|livr[ée]e?|en cours|pr[ée]par|refus[ée]e?|actif|inactif|brouillon|publi[ée])\b/i;
const STATE_LINE_RE = /(statut|status|[ée]tat|confirm|valid|annul|exp[ée]di|livr|en cours|pr[ée]par|refus|actif|brouillon|publi)/i;
function stateLines(pg) {
  const t = pg && Array.isArray(pg.texts) ? pg.texts : [];
  return [...new Set(t.map(x => String(typeof x === 'string' ? x : (x && x.text) || '').replace(/\s+/g, ' ').trim()).filter(x => x && x.length < 90 && STATE_LINE_RE.test(x) && !/^(confirmer|valider|annuler|publier|exp[ée]dier|modifier|supprimer)\b/i.test(x)))].slice(0, 6);
}
async function stateSnap(tab) {
  let shot = null;
  try { const t0 = await chrome.tabs.get(tab.id); if (!t0.active) await chrome.tabs.update(tab.id, { active: true }); shot = await captureTab(tab.windowId); } catch (_) { /* onglet fermé */ }
  if (shot && typeof proofStamp === 'function') shot = await proofStamp(shot, '', '');
  return { shot, lines: stateLines(await pageTextsOf(tab.id)) };
}
/** 🗑 Suppression RÉELLE d'une exécution : stockage local (dernier run, point de reprise, historique) + dossier de résultats si accessible. */
async function purgeRunData(startedAt, endAt) {
  const out = { storage: 0, files: 0 };
  try {
    const st = await chrome.storage.local.get(['lastAgentRun', 'runCheckpoint', 'runHistory']);
    const rm = [];
    { const la = st.lastAgentRun && st.lastAgentRun.startedAt; if (la && (!startedAt || la === startedAt || (la >= startedAt && (!endAt || la <= endAt)))) rm.push('lastAgentRun'); }
    if (st.runCheckpoint) rm.push('runCheckpoint');
    if (rm.length) { await chrome.storage.local.remove(rm); out.storage += rm.length; }
    if (startedAt && Array.isArray(st.runHistory)) {
      const keep = st.runHistory.filter(e => e.at !== startedAt);
      if (keep.length !== st.runHistory.length) { await chrome.storage.local.set({ runHistory: keep }); out.storage += st.runHistory.length - keep.length; }
    }
  } catch (_) { /* best effort */ }
  try { if (startedAt && typeof rsDeleteRun === 'function') out.files = await rsDeleteRun(startedAt); } catch (_) { /* dossier non accessible */ }
  return out;
}

async function pageTextsOf(tabId) {
  try { const r = await send(tabId, { type: 'agent:texts' }, 8000); return r && r.texts ? { url: r.url, title: r.title, texts: r.texts } : null; }
  catch (_) { return null; }
}

/** Compare l'écran affiché à la maquette Figma de l'étape → verdict { status, reason }. */
async function runFigmaCheck(step, tab, traceEl, additional) {
  const ref = step.figma;
  traceEl.textContent += `\n  🎨 Contrôle « ${ref.name} » par rapport à la maquette Figma…`;
  try {
    const fc = await getFigmaConfig();
    await waitReady(tab.id);
    const pg = await pageTextsOf(tab.id);
    if (!pg) throw new Error('textes de la page illisibles');
    step.screen = { ...pg, texts: pg.texts.slice(0, 120) };
    if (!step.screenshot) step.screenshot = await captureTab(tab.windowId);
    let texts = ref.texts || [];
    if (!texts.length && fc.token) { const fr = (await figmaLoadLink({ fileKey: ref.fileKey, nodeId: ref.nodeId }))[0]; texts = fr ? fr.texts : []; }
    const wording = compareWording(texts, pg.texts);
    const chk = { ref: { id: ref.id, name: ref.name, url: ref.url, fileKey: ref.fileKey, nodeId: ref.nodeId }, wording, additional: !!additional };
    if (fc.token) { try { chk.frameImg = await figmaFrameImage(ref.fileKey, ref.nodeId); } catch (e) { chk.imgError = e.message; } }
    else chk.imgError = 'jeton Figma absent : contrôle du wording seulement';
    if (fc.visual !== false && chk.frameImg && step.screenshot) {
      try { chk.visual = await figmaVisualCheck(ref, chk.frameImg, step.screenshot, wording); } catch (e) { chk.visualError = e.message; }
    }
    chk.verdict = figmaVerdict(chk);
    step.figmaCheck = chk;
    showFigmaCheck(chk, step.screenshot);
    return { status: chk.verdict.status, reason: `Maquette « ${ref.name} » : ${chk.verdict.label} — wording ${wording.score} %${chk.visual ? ' · visuel ' + chk.visual.score + ' %' : ''}` };
  } catch (e) {
    return { status: 'fail', reason: 'Contrôle Figma impossible : ' + e.message };
  }
}

function showFigmaCheck(chk, shot) {
  const w = chk.wording; const bad = w.items.filter(i => !['identique', 'dynamique'].includes(i.status));
  const col = chk.verdict.status === 'pass' ? (chk.verdict.label === 'conforme' ? '#15803d' : '#b45309') : '#e31e24';
  add('plan', `<h3>🎨 « ${esc(chk.ref.name)} » vs maquette Figma</h3>
    <div style="font-size:14px"><b style="color:${col}">${esc(chk.verdict.label)}</b> · wording <b>${w.score} %</b> (${w.counts.identique} identiques, ${w.counts['casse/ponctuation']} casse/ponct., ${w.counts.proche} proches, ${w.counts.absent} absents, ${w.counts.dynamique} dynamiques ignorés)${chk.visual ? ` · visuel <b>${esc(chk.visual.score)} %</b>` : ''}</div>
    ${chk.visual && chk.visual.resume ? `<div class="meta">${esc(chk.visual.resume)}</div>` : ''}
    ${chk.imgError || chk.visualError ? `<div class="meta">ℹ️ ${esc(chk.imgError || chk.visualError)}</div>` : ''}
    ${bad.length ? `<table class="res"><tr><th>Maquette</th><th>Page</th><th>Écart</th></tr>${bad.slice(0, 10).map(i => `<tr><td>${esc(i.figma)}</td><td>${esc(i.page || '—')}</td><td>${esc(i.status)}</td></tr>`).join('')}</table>${bad.length > 10 ? `<div class="meta">+ ${bad.length - 10} autre(s) dans le rapport</div>` : ''}` : ''}
    ${chk.visual && chk.visual.ecarts.length ? `<ul style="margin:4px 0 0 16px;padding:0">${chk.visual.ecarts.slice(0, 6).map(x => `<li><b>${esc(x.gravite)}</b> · ${esc(x.type)} : ${esc(x.description)}</li>`).join('')}</ul>` : ''}
    ${chk.frameImg || shot ? `<div style="display:flex;gap:6px;margin-top:6px">${chk.frameImg ? `<figure style="flex:1;margin:0"><img src="${chk.frameImg}" style="width:100%;border:1px solid var(--bd);border-radius:4px"><figcaption class="meta">Maquette</figcaption></figure>` : ''}${shot ? `<figure style="flex:1;margin:0"><img src="${shot}" style="width:100%;border:1px solid var(--bd);border-radius:4px"><figcaption class="meta">Page</figcaption></figure>` : ''}</div>` : ''}
    <div class="meta"><a href="${esc(chk.ref.url)}" target="_blank">Ouvrir la maquette dans Figma ↗</a></div>`, true);
}

function showCoherence(co) {
  add('plan', `<h3>🧭 Vision globale du parcours — cohérence ${esc(co.score)} %</h3>
    <div>${esc(co.resume || '')}</div>
    ${co.incoherences.length ? `<table class="res"><tr><th>Gravité</th><th>Type</th><th>Écrans</th><th>Constat</th></tr>${co.incoherences.map(x => `<tr><td>${esc(x.gravite)}</td><td>${esc(x.type)}</td><td>${esc((x.ecrans || []).join(', '))}</td><td>${esc(x.description)}${x.recommandation ? `<div class="meta">→ ${esc(x.recommandation)}</div>` : ''}</td></tr>`).join('')}</table>` : '<div class="meta">Aucune incohérence relevée.</div>'}
    ${(co.pointsForts || []).length ? `<div class="meta">✔ ${co.pointsForts.map(esc).join(' · ')}</div>` : ''}
    <div class="meta">Storyboard écran par écran (captures + maquettes) dans le rapport HTML.</div>`, true);
}

// ======================= ▶ Rejeu de scénarios depuis le chat =======================
let replayCard = null;
async function replayFromChat(text) {
  const all = await getScenarios();
  if (!all.length) { add('bot', 'Aucun scénario sauvegardé pour l’instant. Crée un jeu de cas, valide-le, puis 💾 Sauvegarder comme scénario dans l’éditeur.'); return; }
  const { agents } = await getAgentsConfig();
  const intent = parseReplayIntent(text, agents);
  const { list, exact, why } = selectScenarios(all, agents, intent);
  const n8n = await getN8nConfig();
  if (intent.mode === 'headless' && !n8n.baseUrl) { add('err', 'L’exécution sans Chrome passe par n8n : renseigne son URL dans les Options (Automatisation n8n). Je propose le rejeu ici à la place.'); intent.mode = 'here'; }
  if (!list.length) { add('bot', `Aucun scénario ne correspond (${why || 'demande'}). Écris « /rejouer » pour voir toute la liste.`); return; }
  // Un seul scénario désigné par son nom : on lance directement
  if (exact) return runReplaySelection(list.map(x => x.sc), intent.mode);
  if (replayCard && document.body.contains(replayCard)) replayCard.remove();
  const groups = {};
  list.forEach(x => { (groups[x.info.group] = groups[x.info.group] || []).push(x); });
  const order = Object.keys(groups).sort((a, b) => (a.startsWith('🎯') ? -1 : b.startsWith('🎯') ? 1 : a.localeCompare(b)));
  replayCard = add('plan card-in', `<h3>▶ Rejouer des scénarios</h3>
    <div class="meta">${why ? 'Sélection : ' + esc(why) + ' — ' : ''}${list.length} scénario(s). Coche ceux à rejouer.</div>
    ${order.map(g => `<div class="sh">${esc(g)}</div>` + groups[g].map(({ sc, info, checked }) => `<label class="scn" style="display:flex;gap:8px;align-items:flex-start;cursor:pointer">
      <input type="checkbox" data-rp="${esc(sc.id)}" ${checked && info.ready ? 'checked' : ''} ${info.ready ? '' : 'disabled'} style="margin-top:3px">
      <span style="flex:1"><b>${esc(sc.name)}</b> <span class="meta">v${sc.version}</span>${info.isE2E ? ' <span class="st dr">E2E</span>' : ''}
      <span class="meta" style="display:block">${info.squads.length ? esc(info.squads.join(' → ')) + ' · ' : ''}${info.ready ? info.ready + ' cas prêts' : '⚠️ aucun cas validé'} · ${sc.lastRun ? `dernier : <span class="st ${sc.lastRun.verdict === 'PASS' ? 'ok' : 'ko'}">${esc(sc.lastRun.verdict)}</span>` : 'jamais exécuté'}</span></span></label>`).join('')).join('')}
    <div class="acts"><button data-rp-all>☑ Tout</button><button class="primary" data-rp-go="here">▶ Rejouer ici</button><button data-rp-go="bg" title="Fenêtres dédiées, l’un après l’autre, rapports téléchargés automatiquement">🚀 En fond</button>${n8n.baseUrl ? '<button data-rp-go="headless" title="Runner Playwright via n8n (spec publiée)">☁️ Sans Chrome</button>' : ''}</div>`, true);
  const boxes = () => [...replayCard.querySelectorAll('[data-rp]:not([disabled])')];
  const refresh = () => { const n = boxes().filter(b => b.checked).length; replayCard.querySelectorAll('[data-rp-go]').forEach(b => { b.disabled = !n; b.textContent = b.textContent.replace(/ \(\d+\)$/, '') + (n ? ` (${n})` : ''); }); };
  replayCard.addEventListener('change', refresh); refresh();
  const preferred = replayCard.querySelector(`[data-rp-go="${intent.mode}"]`); if (preferred) preferred.classList.add('primary');
  replayCard.addEventListener('click', async (e) => {
    if (e.target.matches('[data-rp-all]')) { const on = boxes().some(b => !b.checked); boxes().forEach(b => { b.checked = on; }); refresh(); return; }
    const go = e.target.closest('[data-rp-go]'); if (!go) return;
    const ids = boxes().filter(b => b.checked).map(b => b.dataset.rp);
    const scs = ids.map(id => all.find(x => x.id === id)).filter(Boolean);
    replayCard.querySelectorAll('button,input').forEach(b => { b.disabled = true; });
    await runReplaySelection(scs, go.dataset.rpGo);
  });
}

/** Rejoue une liste de scénarios : ici (l’un après l’autre), en fond (file d’attente), ou sans Chrome (n8n). */
async function runReplaySelection(scs, mode) {
  if (!scs.length) return;
  if (mode === 'bg') {
    await chrome.runtime.sendMessage({ type: 'scn:queue', ids: scs.map(s => s.id), trigger: 'rejeu (chat)' });
    add('sys', `🚀 ${scs.length} scénario(s) lancés en fond, l’un après l’autre (fenêtres dédiées) : ${scs.map(s => '« ' + s.name + ' »').join(', ')}. Rapports dans Téléchargements/QA-Agent, notification à chaque fin.`);
    return;
  }
  const bilan = [];
  campaignStop = false;
  const initialAgent = (await getAgentsConfig()).activeId;
  for (let i = 0; i < scs.length; i++) {
    const sc = scs[i];
    if (campaignStop) { bilan.push({ sc, verdict: 'NON JOUÉ', pass: 0, fail: 0 }); continue; }
    if (scs.length > 1) add('sys', `━━ Scénario ${i + 1}/${scs.length} : ${sc.name} ━━`);
    if (mode === 'headless') {
      const w = add('sys', `☁️ « ${sc.name} » sans Chrome via n8n…`);
      try {
        const r = await n8nRunHeadless(sc.name); w.remove();
        bilan.push({ sc, verdict: r.status === 'passed' ? 'PASS' : r.status === 'error' ? 'ERREUR' : 'FAIL', pass: r.passed || 0, fail: r.failed || 0, note: r.error || ((r.tests || []).find(t => t.status !== 'passed') || {}).error || '' });
      } catch (err) { w.remove(); bilan.push({ sc, verdict: 'ERREUR', pass: 0, fail: 0, note: err.message }); }
      continue;
    }
    const sAgent = scenarioInfo(sc, (await getAgentsConfig()).agents).agent;
    if (sAgent && sAgent.id) { const cfg = await getAgentsConfig(); if (cfg.agents.some(a => a.id === sAgent.id) && cfg.activeId !== sAgent.id) { cfg.activeId = sAgent.id; await saveAgentsConfig(cfg); $('agentSel').value = sAgent.id; } }
    const c = await replayScenario(sc, 'rejeu (chat)');
    if (!c) { bilan.push({ sc, verdict: 'NON JOUÉ', pass: 0, fail: 0, note: 'aucun cas validé' }); continue; }
    const st = campaignStats(c);
    bilan.push({ sc, verdict: st.fail || c.notRun.length ? 'FAIL' : 'PASS', pass: st.pass, fail: st.fail, anos: st.anos, note: c.notRun.length ? c.notRun.length + ' cas non joués (arrêt)' : '' });
  }
  const cfgEnd = await getAgentsConfig();
  if (cfgEnd.activeId !== initialAgent) { cfgEnd.activeId = initialAgent; await saveAgentsConfig(cfgEnd); $('agentSel').value = initialAgent; }
  if (scs.length > 1 || mode === 'headless') await showReplayBilan(bilan, mode);
}

async function showReplayBilan(bilan, mode) {
  const ok = bilan.filter(b => b.verdict === 'PASS').length;
  const { agents } = await getAgentsConfig();
  const el = add('plan', `<h3>📋 Bilan du rejeu ${mode === 'headless' ? '(sans Chrome)' : ''}</h3>
    <div style="font-size:15px;margin:4px 0"><b style="color:#15803d">${ok} PASS</b> · <b style="color:#e31e24">${bilan.length - ok} KO</b> · ${bilan.length} scénario(s)</div>
    <table class="res"><tr><th>Scénario</th><th>Verdict</th><th>Cas OK/KO</th><th>Remarque</th></tr>
    ${bilan.map(b => `<tr><td>${esc(b.sc.name)}</td><td>${b.verdict === 'PASS' ? '✅' : b.verdict === 'NON JOUÉ' ? '⏸' : '❌'} ${esc(b.verdict)}</td><td>${b.pass}/${b.fail}</td><td>${esc((b.note || (b.anos ? b.anos + ' anomalie(s)' : '')).slice(0, 160))}</td></tr>`).join('')}</table>
    <div class="acts"><button data-a="csv">⬇ Bilan (CSV)</button></div>`, true);
  el.querySelector('[data-a=csv]').onclick = () => {
    const q = (v) => '"' + String(v ?? '').replace(/"/g, '""') + '"';
    const rows = [['Scénario', 'Version', 'Squad(s)', 'E2E', 'Verdict', 'Cas OK', 'Cas KO', 'Anomalies', 'Remarque'].map(q).join(';')]
      .concat(bilan.map(b => { const i = scenarioInfo(b.sc, agents); return [b.sc.name, b.sc.version, i.squads.join(' → '), i.isE2E ? 'oui' : 'non', b.verdict, b.pass, b.fail, b.anos || 0, b.note || ''].map(q).join(';'); }));
    download('﻿' + rows.join('\r\n'), 'bilan-rejeu-' + new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-') + '.csv', 'text/csv');
  };
}

// ======================= 🔎 Recherche Jira (lecture seule) =======================
let jiraCard = null;

/** 📥 US prêtes pour la recette, lues par n8n (JQL en lecture seule). */
async function loadN8nInbox(resBox, label, itemHtml) {
  resBox.innerHTML = '<div class="meta">Interrogation de n8n…</div>';
  try {
    const r = await n8nInbox();
    const { n8nInboxSeen = [] } = await chrome.storage.local.get('n8nInboxSeen');
    await chrome.storage.local.set({ n8nInboxSeen: [...new Set(n8nInboxSeen.concat((r.issues || []).map(i => i.key)))].slice(-500) });
    try { chrome.action.setBadgeText({ text: '' }); } catch (_) { /* hors service worker */ }
    if (label) label.textContent = `📥 ${r.count != null ? r.count : (r.issues || []).length} US prête(s) pour la recette (via n8n, lecture seule)`;
    const fmt = itemHtml || (i => `<div class="meta" style="color:var(--txt)">▸ <b>${esc(i.key)}</b> ${esc(i.summary)} <span class="meta">${esc(i.status || '')}</span></div>`);
    resBox.innerHTML = (r.issues || []).length ? r.issues.map(i => fmt({ key: i.key, summary: i.summary, type: i.type || '', status: i.status || '', statusCat: '', assignee: '', updated: i.updated || '' })).join('')
      + (itemHtml ? '' : '<div class="meta">Configure ton site Jira dans les Options pour les sélectionner et générer les cas de test directement ; sinon saisis la clé (ex. QA-42) dans le chat.</div>') : '<div class="meta">Aucune US prête pour la recette.</div>';
  } catch (e) { resBox.innerHTML = `<div class="err m">${esc(e.message)}</div>`; }
}

async function openJiraSearch() {
  const cfg = await getJiraConfig();
  if (!cfg.site) {
    const el = add('err', 'Configure d’abord ton site Jira dans les Options (section Jira). ');
    const b = document.createElement('button'); b.textContent = 'Ouvrir les Options'; b.className = 'lnk';
    b.onclick = () => chrome.runtime.openOptionsPage && chrome.runtime.openOptionsPage(); el.appendChild(b);
    if ((await getN8nConfig()).baseUrl) {
      const c = add('plan', '<h3>📥 US prêtes pour la recette <span class="meta">(via n8n · lecture seule)</span></h3><div class="meta" data-js="jql"></div><div class="js-res"></div>', true);
      loadN8nInbox(c.querySelector('.js-res'), c.querySelector('[data-js=jql]'));
    }
    return null;
  }
  if (jiraCard && document.body.contains(jiraCard)) { jiraCard.scrollIntoView({ behavior: 'smooth' }); jiraCard.querySelector('[name=text]').focus(); return jiraCard; }
  const card = add('plan', `<h3>🔎 Rechercher dans Jira <span class="meta">(${esc(cfg.site)} · lecture seule)</span></h3>${privateModeNote(cfg) ? `<div class="meta">${esc(privateModeNote(cfg))}</div>` : ''}
    <div class="js-form">
      <input class="full" name="text" placeholder="Mots-clés, clés (COL-11520) ou lien Jira copié">
      <select name="project"><option value="">Tous les projets</option></select>
      <select name="type"><option value="story">User stories</option><option value="">Tous les types</option><option value="bug">Bugs / anomalies</option><option value="epic">Epics</option><option value="test">Tests (Xray)</option></select>
      <select name="status"><option value="open">Non terminés</option><option value="">Tous les statuts</option><option value="todo">À faire</option><option value="progress">En cours</option><option value="done">Terminés</option></select>
      <select name="filter"><option value="">Mes filtres favoris…</option></select>
      <select name="squad" title="Squad : applique le filtre Jira de l’agent (Options → Agents)"><option value="">Toutes les squads</option>${(await getAgentsConfig()).agents.filter(a => a.kind !== 'orchestrator' && a.jiraJql).map(a => `<option value="${esc(a.id)}">${esc(a.icon || '')} ${esc(a.name)}</option>`).join('')}</select>
      <label class="c"><input type="checkbox" name="sprint"> Sprint en cours</label>
      <label class="c"><input type="checkbox" name="mine"> Assignés à moi</label>
      <details class="full"><summary class="meta">JQL avancée</summary><textarea name="jql" rows="2" placeholder="project = QA AND labels = panier ORDER BY rank"></textarea></details>
      <button class="full" data-js="go" style="background:var(--violet);color:#fff;border:0;border-radius:6px;padding:7px;font-weight:600;cursor:pointer">🔎 Rechercher</button>
    </div>
    ${(await getN8nConfig()).baseUrl ? '<div class="acts" style="margin-top:4px"><button data-js="inbox" title="US prêtes pour la recette, trouvées par n8n (JQL en lecture seule)">📥 US prêtes (n8n)</button></div>' : ''}
    <div class="meta" data-js="jql" style="margin-top:6px"></div>
    <div class="js-res"></div>
    <div class="js-bar"><div class="acts"><button data-js="all">☑ Tout sélectionner</button><button class="primary" data-js="make" disabled>📋 Créer les cas de test (0)</button></div></div>`, true);
  jiraCard = card;
  const f = (n) => card.querySelector(`[name=${n}]`);
  const curAgent = await getActiveAgent();
  if (curAgent.jiraJql) { f('jql').value = curAgent.jiraJql; f('jql').closest('details').open = true; }
  const resBox = card.querySelector('.js-res');
  const selected = new Map();       // key -> summary
  let next = null, lastQuery = null;

  // Listes déroulantes (projets, filtres favoris)
  listProjects().then(async ps => { const only = (await getJiraConfig()).projects; if (only.length) ps = ps.filter(p => only.includes(String(p.key).toUpperCase())); f('project').insertAdjacentHTML('beforeend', ps.map(p => `<option value="${esc(p.key)}">${esc(p.name)} (${esc(p.key)})</option>`).join('')); }).catch(e => add('err', 'Projets Jira : ' + e.message));
  favouriteFilters().then(fs => {
    if (!fs.length) { f('filter').innerHTML = '<option value="">Aucun filtre favori</option>'; return; }
    f('filter').insertAdjacentHTML('beforeend', fs.map(x => `<option value="${esc(x.jql)}">⭐ ${esc(x.name)}</option>`).join(''));
  }).catch(() => { f('filter').innerHTML = '<option value="">Filtres favoris indisponibles</option>'; });
  f('filter').onchange = () => { if (f('filter').value) { f('jql').value = f('filter').value; f('jql').closest('details').open = true; card.querySelector('[data-js=go]').click(); } };
  f('text').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); card.querySelector('[data-js=go]').click(); } });

  function refreshBar() {
    const b = card.querySelector('[data-js=make]');
    b.textContent = `📋 Créer les cas de test (${selected.size})`; b.disabled = !selected.size;
  }

  function itemHtml(i) {
    return `<div class="js-item${selected.has(i.key) ? ' sel' : ''}" data-key="${esc(i.key)}">
      <div class="top"><input type="checkbox" ${selected.has(i.key) ? 'checked' : ''}>
        <div class="sum"><a class="k" href="https://${esc(cfg.site)}/browse/${esc(i.key)}" target="_blank" title="Ouvrir dans Jira">${esc(i.key)}</a> ${esc(i.summary)}
          <div class="meta"><span class="chip">${esc(i.type)}</span><span class="chip cat-${esc(i.statusCat)}">${esc(i.status)}</span>${esc(i.assignee)}${i.parent ? ' · ' + esc(i.parent) : ''} · maj ${esc((i.updated || '').slice(0, 10))}</div></div>
        <button class="lnk" data-js="prev">👁 Aperçu</button>${isAppStory(i) ? ' <span class="chip" title="Application mobile : pas d’exécution dans le navigateur. Sélectionne-la pour rédiger les cas.">📱 App mobile · hors exécution web</span>' : ''}${isTestTicket(i) && !isAppStory(i) ? ' <span class="chip" title="Ticket de test (type ou étiquette), Xray ou non">🧪 Test</span> <button class="lnk" data-js="runtest" title="Lit les étapes du ticket (Xray, champ d’étapes, description, commentaire, sous-tâches) et les exécute dans l’agent, sans rédaction">▶ Exécuter sans rédaction</button>' : ''}${isBugType(i.type) && !isAppStory(i) ? ' <button class="lnk" data-js="runbug" title="Crée un cas de reproduction (étapes + résultat attendu) et l’exécute dans l’agent">▶ Reproduire</button>' : ''}</div>
      <div class="js-prev" hidden></div></div>`;
  }

  async function doSearch(more) {
    const sqAg = (await getAgentsConfig()).agents.find(a => a.id === f('squad').value);
    const q = { text: f('text').value, project: f('project').value, type: f('type').value, status: f('status').value, sprint: f('sprint').checked, mine: f('mine').checked, jql: f('jql').value, squadJql: sqAg ? sqAg.jiraJql : '' };
    if (!more) { resBox.innerHTML = '<div class="meta">Recherche…</div>'; next = null; lastQuery = q; }
    try {
      const r = await searchIssues(more ? lastQuery : q, more ? next : null);
      card.querySelector('[data-js=jql]').textContent = 'JQL : ' + r.jql;
      if (!more) resBox.innerHTML = '';
      resBox.querySelector('[data-js=more]')?.remove();
      if (!r.issues.length && !more) resBox.innerHTML = r.missing ? '' : '<div class="meta">Aucun ticket trouvé. Élargis les filtres (statut, type, projet, « Assignés à moi »).</div>';
      if (r.missing && r.missing.length) resBox.insertAdjacentHTML('beforeend', `<div class="err m">❌ ${r.missing.map(esc).join('<br>')}</div>`);
      resBox.insertAdjacentHTML('beforeend', r.issues.map(itemHtml).join(''));
      next = r.next;
      if (next) resBox.insertAdjacentHTML('beforeend', '<button class="lnk" data-js="more">Plus de résultats…</button>');
    } catch (e) { resBox.innerHTML = `<div class="err m">${esc(e.message)}</div>`; }
  }

  card.addEventListener('click', async (ev) => {
    const t = ev.target;
    if (t.matches('[data-js=go]')) return doSearch(false);
    if (t.matches('[data-js=more]')) return doSearch(true);
    if (t.matches('[data-js=inbox]')) return loadN8nInbox(resBox, card.querySelector('[data-js=jql]'), itemHtml);
    const item = t.closest('.js-item');
    if (item && t.matches('input[type=checkbox]')) {
      const k = item.dataset.key;
      if (t.checked) selected.set(k, item.querySelector('.sum').textContent.trim()); else selected.delete(k);
      item.classList.toggle('sel', t.checked); refreshBar(); return;
    }
    if (item && t.matches('[data-js=runbug]')) {
      t.disabled = true;
      try { await runJiraBugInAgent(item.dataset.key); } catch (e) { add('err', '❌ Anomalie Jira : ' + e.message); }
      finally { t.disabled = false; }
      return;
    }
    if (item && t.matches('[data-js=runtest]')) {
      t.disabled = true;
      try { await runJiraTestInAgent(item.dataset.key); } catch (e) { add('err', '❌ Test Jira : ' + e.message); }
      finally { t.disabled = false; }
      return;
    }
    if (item && t.matches('[data-js=prev]')) {
      const box = item.querySelector('.js-prev');
      if (!box.hidden) { box.hidden = true; t.textContent = '👁 Aperçu'; return; }
      box.hidden = false; t.textContent = '▲ Masquer'; box.textContent = 'Lecture du ticket…';
      try {
        const st = await fetchStory(item.dataset.key);
        box.textContent = [
          `${st.type} · ${st.status} · priorité ${st.priority}${st.components.length ? ' · ' + st.components.join(', ') : ''}`,
          st.parent ? 'Parent : ' + st.parent : '',
          '', st.description || '(pas de description)',
          ...st.acceptance.map(a => `\n${a.name} :\n${a.text}`),
          st.linkedBugs.length ? '\n🐞 Bugs ouverts liés :\n' + st.linkedBugs.join('\n') : '',
          st.comments.length ? `\n💬 ${st.comments.length} commentaire(s) :\n${st.comments.join('\n')}` : ''
        ].filter(x => x !== '').join('\n');
      } catch (e) { box.textContent = '❌ ' + e.message; }
      return;
    }
    if (t.matches('[data-js=all]')) {
      card.querySelectorAll('.js-item').forEach(it => { const cb = it.querySelector('input[type=checkbox]'); cb.checked = true; it.classList.add('sel'); selected.set(it.dataset.key, it.querySelector('.sum').textContent.trim()); });
      refreshBar(); return;
    }
    if (t.matches('[data-js=make]')) {
      if (selected.size > 10) { alert('10 tickets maximum par lot : désélectionne-en quelques-uns.'); return; }
      const keys = [...selected.keys()].join(', ');
      setMode('tc');
      add('user', keys);
      onSendTestCases(keys);
    }
  });
  f('text').focus();
  return card;
}

/** Anomalie Jira → un seul cas de reproduction, exécuté dans l’agent. */
async function runJiraBugInAgent(key) {
  const b = await fetchJiraBugRepro(key);
  if (b.warning) add('sys', 'ℹ ' + b.warning);
  const tc = bugReproToCase(b);
  add('sys', `🐞 ${b.key} · reproduction en ${tc.steps.length} étape(s) (${b.source}).`);
  const suite = { stories: [], testCases: [tc] };
  lastSuite = suite;
  await chrome.storage.local.set({ currentSuite: suite });
  if (run) { add('err', 'Une exécution est déjà en cours : relance la reproduction une fois la première terminée.'); return; }
  await runCampaign(suite.testCases);
}
/** Lit un ou plusieurs tickets de test Jira (Xray ou non) et les exécute dans l’agent, SANS rédaction de cas. */
async function runJiraTestsInAgent(keys, extraCases) {
  let cases = [...(extraCases || [])]; const skipped = [];
  if (cases.length) add('sys', `🔍 ${cases.length} cas prêt(s) (détectés, importés ou modifiés ; lecture seule dans Jira) ajouté(s) à l’exécution.`);
  const detectOn = typeof tcAutoOn === 'function' && !(extraCases && extraCases.length) ? await tcAutoOn() : false;
  for (const k of keys.slice(0, 10)) {
    const t = await fetchJiraTest(k);
    if (!t.steps.length && detectOn && typeof tcDetectTicket === 'function') {
      // Option « Détecter automatiquement les cas » : US, bug ou ticket de recette sans étapes → cas écrits dans le ticket
      try {
        const d = await tcDetectTicket(k);
        const auto = d.cases.filter(c => c.auto);
        if (auto.length || d.tests.length) {
          add('sys', `🔍 ${t.key} n’a pas d’étapes : ${auto.length} cas écrit(s) et ${d.tests.length} ticket(s) de test lié(s) détectés.`);
          auto.forEach((c, i) => cases.push(tcToCase(c, d.ticket, i + 1)));
          for (const x of d.tests.slice(0, 10)) { try { const lt = await fetchJiraTest(x.key); if (lt.steps.length) cases.push(jiraTestToCase(lt)); else skipped.push(lt.key); } catch (e) { skipped.push(x.key); } }
          continue;
        }
      } catch (e) { add('sys', `ℹ ${t.key} : détection des cas impossible (${e.message}).`); }
    }
    if (!t.steps.length) {
      if (t.warning) add('sys', `ℹ ${t.key} : ${t.warning}`);
      if ((t.description || t.summary) && confirm(`${t.key} : aucune étape structurée.\n\nOK = l’IA découpe le texte du ticket en étapes SANS rien inventer (le texte du ticket est envoyé au modèle).\nAnnuler = ignorer ce ticket.`)) {
        try { t.steps = await jiraStepsByAI(t); t.source = 'Découpage IA du texte'; } catch (e) { add('err', `❌ ${t.key} : ${e.message}`); }
      }
    }
    if (!t.steps.length) { skipped.push(t.key); continue; }
    add('sys', `🧪 ${t.key} · ${t.summary} — ${t.steps.length} étape(s) lue(s) (${t.source || 'sans source'})${t.startUrl ? ' · page de départ ' + t.startUrl : ''}.`);
    cases.push(jiraTestToCase(t));
  }
  if (skipped.length) add('err', `❌ Non exécuté (aucune étape) : ${skipped.join(', ')}.`);
  if (!cases.length) return;
  if (run) { add('err', 'Une exécution est déjà en cours : relance le test une fois la première terminée.'); return; }
  // 🧭 Détection des pages/frames, conditions de test et onglet d'exécution (📌) validés AVANT l'exécution
  if (typeof epReview === 'function' && await epOn()) {
    const rv = await epReview(cases);
    if (!rv) { add('sys', '⏹ Exécution annulée avant son démarrage (rien n’a été joué).'); return; }
    cases = rv.cases;
  }
  const suite = { stories: [], testCases: cases };
  lastSuite = suite;
  await chrome.storage.local.set({ currentSuite: suite });
  if (run) { add('err', 'Une exécution est déjà en cours : relance le test une fois la première terminée.'); return; }
  return await runCampaign(suite.testCases);
}
const runJiraTestInAgent = (key) => runJiraTestsInAgent([key]);

// ======================= 🎬 Apprendre par démonstration =======================
let learnCard = null;

chrome.runtime.onMessage && chrome.runtime.onMessage.addListener((msg, sender) => {
  if (msg.type !== 'rec:event' || !rec.active || !sender.tab || sender.tab.id !== rec.tabId) return;
  rec.events.push(msg.ev);
  if (learnCard) {
    const box = learnCard.querySelector('.rec-live');
    if (box) { box.textContent += recSummary(msg.ev) + '\n'; box.scrollTop = 1e9; }
    const cnt = learnCard.querySelector('[data-l=count]');
    if (cnt) cnt.textContent = rec.events.filter(e => !['state', 'page'].includes(e.kind)).length;
  }
  if (['click', 'type', 'select', 'press'].includes(msg.ev.kind)) {
    const now = Date.now();
    if (!rec.lastShot || now - rec.lastShot > 900) {
      rec.lastShot = now;
      setTimeout(async () => { const shot = await captureTab(sender.tab.windowId); if (shot) rec.shots.push({ i: rec.events.length - 1, data: shot }); }, 700);
    }
  }
});
chrome.tabs.onUpdated && chrome.tabs.onUpdated.addListener((tabId, info) => {
  if (rec.active && tabId === rec.tabId && info.status === 'complete') injectRecorder(tabId);
});

// ---------------- Agent juridique (icône ⚖️ du bandeau) : IHM + audit IA + défauts QA-ALM ----------------
async function runLegalAgent() {
  const btn = $('legalAgent');
  const tab = await getTab().catch(() => null);
  if (!tab) return add('err', '⚖️ Aucun onglet actif.');
  if (!/^https?:/.test(tab.url || '')) return add('err', '⚖️ L’agent juridique n’audite que des pages web (http/https).');
  const cfg = await getLegalConfig();
  if (!cfg.enabled) return add('err', '⚖️ L’agent juridique est désactivé (Options → ⚖️ Juridique e-commerce).');
  if (btn) btn.disabled = true;
  const thinking = add('sys', `⚖️ Agent juridique sur « ${esc(tab.title || tab.url)} » : contrôle IHM puis audit IA…`, true);
  try {
    const ihm = await runLegalIhm(tab.id, cfg);
    let audit = null, auditErr = '';
    try { audit = await runLegalAudit(tab.id, cfg); } catch (e) { auditErr = e.message; }
    thinking.remove();
    const proposed = legalDefectsFrom(audit, ihm, cfg);
    const url = (audit && audit.url) || ihm.url;
    const el = add('bot legal', legalAgentHtml({ audit, ihm, auditErr, proposed }), true);
    const create = el.querySelector('[data-lg=create]');
    if (create) create.onclick = async () => {
      const picked = [...el.querySelectorAll('[data-lg-pick]')].filter(c => c.checked).map(c => proposed[+c.dataset.lgPick]);
      if (!picked.length) return add('sys', 'Aucun défaut coché.');
      create.disabled = true;
      const made = await legalCreateDefects(picked, url);
      create.replaceWith(Object.assign(document.createElement('div'), { className: 'meta', textContent: `✔ ${made.filter(m => !m.dup).length} défaut(s) créé(s) dans QA-ALM, ${made.filter(m => m.dup).length} déjà existant(s) : ${made.map(m => m.id).join(', ')}` }));
    };
    el.querySelector('[data-lg=alm]').onclick = () => chrome.tabs.create({ url: chrome.runtime.getURL('qa-alm.html') });
  } catch (e) { thinking.remove(); add('err', '⚖️ ' + e.message); }
  finally { if (btn) btn.disabled = false; }
}
if ($('legalAgent')) $('legalAgent').onclick = () => (typeof openLegalCard === 'function' ? openLegalCard() : runLegalAgent()); // ⚖️ ouvre la page du module (réglages, audit, MAJ, test de règle)

// ---- 🔄 MAJ des règles juridiques : icône visible seulement s’il reste une abrogation à valider ----
async function syncLegalUpd() {
  const b = $('legalUpd'); if (!b) return;
  const n = (await pendingAbrogations()).length;
  const show = n > 0 && (await moduleOn('legal'));
  b.style.display = show ? '' : 'none';
  b.textContent = '🔄' + (n > 1 ? ' ' + n : '');
  b.title = n ? `Mise à jour des règles : ${n} abrogation(s) à valider` : 'Mise à jour des règles';
}
if ($('legalUpd')) {
  $('legalUpd').onclick = async () => {
    const n = (await pendingAbrogations()).length; if (!n) return syncLegalUpd();
    if (!(await panelConfirm(`Appliquer ${n} abrogation(s) aux règles juridiques ?\nLes règles abrogées ne seront plus contrôlées par l’agent juridique.`, { ok: 'Appliquer' }))) return;
    const r = await applyAbrogations();
    add('bot', `🔄 Règles mises à jour : ${r.applied} abrogation(s) appliquée(s).`);
    syncLegalUpd();
  };
  chrome.storage.onChanged.addListener((ch, area) => { if (area === 'local' && (ch.legalAbrogations || ch.legalCfg)) syncLegalUpd(); });
  syncLegalUpd();
}

function openLearnCard() {
  if (learnCard && document.body.contains(learnCard)) { learnCard.scrollIntoView({ behavior: 'smooth' }); return learnCard; }
  learnCard = add('plan card-in', `<h3>🎬 Apprendre par démonstration</h3>
    <div class="meta">Fais le parcours toi-même : l’agent en tire un cas de test propre, que tu modifies, valides, puis ajoutes aux modèles de l’agent actif.</div>
    <div class="sh">⏺ Enregistrement live</div>
    <label class="meta" style="display:flex;gap:6px;align-items:center"><input type="checkbox" data-l="video"> 🎥 Enregistrer aussi la vidéo de l’onglet (Chrome te demandera quel onglet partager)</label>
    <div class="acts"><button class="primary" data-l="start">⏺ Démarrer l’enregistrement</button><button data-l="stop" hidden>⏹ Arrêter</button></div>
    <div data-l="status" class="meta"></div>
    <div class="rec-live" hidden></div>
    <div data-l="after" hidden>
      <div class="acts"><button class="primary" data-l="convert">🧠 Transformer en cas de test</button><button data-l="dlrec">⬇ Enregistrement (JSON)</button><button data-l="dlvid" hidden>⬇ Vidéo (.webm)</button><button data-l="anavid" hidden>🎞 Analyser plutôt la vidéo</button></div>
    </div>
    <div class="sh">📁 Importer une vidéo existante</div>
    <input type="file" data-l="file" accept="video/*">
    <textarea data-l="note" rows="2" placeholder="Précisions (optionnel) : parcours montré, squad, compte utilisé…"></textarea>
    <div class="acts"><button data-l="analyze">🎞 Analyser la vidéo</button></div>
    <div class="meta">Gemini lit la vidéo directement ; avec Claude, l’extension en extrait ~20 images clés. Un enregistrement live est plus précis (vrais sélecteurs).</div>`, true);
  const q = (k) => learnCard.querySelector(`[data-l=${k}]`);
  const status = (t) => { q('status').innerHTML = t; };

  q('start').onclick = async () => {
    const tab = await getTab();
    if (!tab || !/^https?:/.test(tab.url || '')) return add('err', 'Ouvre d’abord le site à tester dans l’onglet actif.');
    Object.assign(rec, { active: true, tabId: tab.id, events: [], shots: [], video: null, videoChunks: [], startedAt: new Date().toISOString(), lastShot: 0 });
    if (q('video').checked) {
      try {
        rec.stream = typeof qaTabStream === 'function' ? (await qaTabStream(tab.id)).stream : await navigator.mediaDevices.getDisplayMedia({ video: { displaySurface: 'browser', frameRate: 8 }, audio: false, selfBrowserSurface: 'exclude' });
        rec.recorder = new MediaRecorder(rec.stream, { mimeType: MediaRecorder.isTypeSupported('video/webm;codecs=vp9') ? 'video/webm;codecs=vp9' : 'video/webm', videoBitsPerSecond: 900000 });
        rec.recorder.ondataavailable = (e) => { if (e.data.size) rec.videoChunks.push(e.data); };
        rec.recorder.onstop = () => { rec.video = new Blob(rec.videoChunks, { type: 'video/webm' }); q('dlvid').hidden = false; q('anavid').hidden = false; };
        rec.recorder.start(1000);
      } catch (e) { add('sys', '🎥 Vidéo non enregistrée (' + e.message + ') — les actions sont tout de même enregistrées.'); }
    }
    await injectRecorder(tab.id);
    q('start').hidden = true; q('stop').hidden = false; q('after').hidden = true;
    learnCard.querySelector('.rec-live').hidden = false; learnCard.querySelector('.rec-live').textContent = '';
    status(`<span class="rec-dot"></span>Enregistrement en cours dans « ${esc(tab.title)} » — <b data-l="count">0</b> action(s). Fais ton parcours, puis ⏹ Arrêter.`);
  };

  q('stop').onclick = async () => {
    rec.active = false;
    try { await chrome.tabs.sendMessage(rec.tabId, { type: 'rec:stop' }); } catch (_) { /* onglet fermé */ }
    if (rec.recorder && rec.recorder.state !== 'inactive') rec.recorder.stop();
    if (rec.stream) rec.stream.getTracks().forEach(t => t.stop());
    rec.events = await maskAccounts(rec.events);
    const n = rec.events.filter(e => !['state', 'page'].includes(e.kind)).length;
    q('start').hidden = false; q('start').textContent = '⏺ Recommencer'; q('stop').hidden = true; q('after').hidden = !n;
    status(`⏹ Enregistrement terminé : ${n} action(s), ${rec.shots.length} capture(s).`);
  };

  q('dlrec').onclick = () => download(JSON.stringify({ startedAt: rec.startedAt, events: rec.events }, null, 2), 'demo-' + rec.startedAt.slice(0, 16).replace(/[:T]/g, '-') + '.json', 'application/json');
  q('dlvid').onclick = () => rec.video && download(rec.video, 'demo-' + rec.startedAt.slice(0, 16).replace(/[:T]/g, '-') + '.webm', 'video/webm');

  async function toEditor(res, source) {
    if (!res.testCases || !res.testCases.length) { add('bot', res.reply || 'Aucun cas déduit de la démonstration.'); return; }
    lastSuite = normalizeSuite({ ...res, request: source === 'video' ? 'Démonstration vidéo' : 'Démonstration enregistrée' });
    lastSuite.source = source;
    const ag = await getActiveAgent(); lastSuite.agent = { id: ag.id, name: ag.name, icon: ag.icon, kind: ag.kind };
    lastSuite.testCases.forEach(t => { t.source = source; });
    if (res.reply) add('bot', res.reply);
    add('sys', 'Relis et ajuste le cas, valide-le ✅, puis 💾 Modèle pour l’ajouter aux modèles de ' + ag.icon + ' ' + ag.name + '.');
    showEditor();
  }

  q('convert').onclick = async () => {
    setBusy(true);
    const w = add('sys', '🧠 L’IA transforme la démonstration en cas de test…');
    try {
      const agent = await getActiveAgent();
      const parts = [{ type: 'text', text: await recordingToPrompt(rec.events) + (q('note').value ? '\nPRÉCISIONS DU TESTEUR : ' + q('note').value : '') + await agentDesignContext(agent) }];
      const pick = rec.shots.length <= 6 ? rec.shots : [0, 1, 2, 3, 4, 5].map(k => rec.shots[Math.round(k * (rec.shots.length - 1) / 5)]);
      pick.forEach(s => { parts.push({ type: 'text', text: `Capture après l’événement ${s.i + 1} :` }); parts.push({ type: 'image', mime: 'image/jpeg', data: s.data.split(',')[1] }); });
      const res = parseJSON(await callLLM(await getPrompt('recording'), [{ role: 'user', content: parts }], { maxTokens: 8000 }));
      w.remove(); await toEditor(res, 'enregistrement');
    } catch (e) { w.remove(); add('err', e.message); } finally { setBusy(false); }
  };

  async function runVideo(blob) {
    setBusy(true);
    const w = add('sys', '🎞 Analyse de la vidéo…');
    try { const res = await analyzeVideo(blob, q('note').value, (t) => { w.textContent = '🎞 ' + t; }); w.remove(); await toEditor(res, 'video'); }
    catch (e) { w.remove(); add('err', e.message); } finally { setBusy(false); }
  }
  q('anavid').onclick = () => rec.video && runVideo(rec.video);
  q('analyze').onclick = () => { const f = q('file').files[0]; if (!f) return add('err', 'Choisis d’abord un fichier vidéo.'); runVideo(f); };
  return learnCard;
}

// ======================= 📚 Modèles de l'agent =======================
let modelsCard = null;

async function openModelsCard() {
  if (modelsCard && document.body.contains(modelsCard)) modelsCard.remove();
  const agent = await getActiveAgent();
  const orch = agent.kind === 'orchestrator';
  modelsCard = add('plan card-in', `<h3>📚 Modèles — ${esc(agent.icon)} ${esc(agent.name)}</h3>
    <div class="meta">${orch ? 'L’orchestrateur voit les modèles de toutes les squads : coche-les dans l’ordre du parcours puis 🧩 Composer un E2E.' : 'Modèles de la squad : servent d’exemples à la conception, se rejouent tels quels, et servent de briques à l’orchestrateur.'}</div>
    <input name="q" placeholder="Filtrer…" style="width:100%;margin-top:6px;border:1px solid var(--bd);border-radius:6px;padding:5px">
    <div class="mlist"></div>
    <div class="acts">${orch ? '<button class="primary" data-m="compose" disabled>🧩 Composer un E2E (0)</button>' : ''}<button data-m="export">⬇ Exporter</button><button data-m="importBtn">⬆ Importer</button><input type="file" data-m="import" accept=".json" hidden></div>`, true);
  const listEl = modelsCard.querySelector('.mlist');
  const order = [];
  async function render() {
    const f = modelsCard.querySelector('[name=q]').value.toLowerCase();
    const all = (await getModels()).filter(m => orch || m.agentId === agent.id).filter(m => !f || (m.title + ' ' + m.agentName + ' ' + m.steps.map(s => s.action).join(' ')).toLowerCase().includes(f));
    listEl.innerHTML = all.length ? all.slice().reverse().map(m => `<div class="mdl" data-id="${esc(m.id)}"><div class="top">${orch ? `<input type="checkbox" ${order.includes(m.id) ? 'checked' : ''}>` : ''}
      <div style="flex:1"><b>${esc(m.title)}</b>${orch && order.includes(m.id) ? ` <span class="st ok">#${order.indexOf(m.id) + 1}</span>` : ''}
      <div class="meta">${esc(m.agentIcon || '')} ${esc(m.agentName)} · ${m.steps.length} étapes · ${esc(m.source)} · ${esc(m.createdAt.slice(0, 10))}</div></div></div>
      <div class="acts"><button data-m="replay">▶ Rejouer</button><button data-m="edit">✏️ Éditer</button><button data-m="del">🗑</button></div></div>`).join('')
      : '<div class="meta" style="margin-top:8px">Aucun modèle pour l’instant. Crée-en avec 🎬 Apprendre (démonstration), ou depuis n’importe quel cas de l’éditeur avec 💾 Modèle.</div>';
    const c = modelsCard.querySelector('[data-m=compose]'); if (c) { c.textContent = `🧩 Composer un E2E (${order.length})`; c.disabled = order.length < 2; }
  }
  modelsCard.querySelector('[name=q]').oninput = render;
  modelsCard.addEventListener('click', async (e) => {
    const b = e.target; const item = b.closest('.mdl');
    const models = await getModels();
    const m = item ? models.find(x => x.id === item.dataset.id) : null;
    if (item && b.matches('input[type=checkbox]')) { const k = order.indexOf(m.id); if (b.checked && k < 0) order.push(m.id); if (!b.checked && k >= 0) order.splice(k, 1); return render(); }
    if (!b.dataset.m) return;
    switch (b.dataset.m) {
      case 'replay': {
        lastSuite = normalizeSuite({ stories: [], testCases: [modelToCase(m)], request: 'Rejeu du modèle ' + m.title });
        lastSuite.agent = { id: agent.id, name: agent.name, icon: agent.icon, kind: agent.kind };
        await showEditor(); runCampaign(lastSuite.testCases); break;
      }
      case 'edit': {
        lastSuite = normalizeSuite({ stories: [], testCases: [{ ...modelToCase(m), status: 'draft' }], request: 'Modèle ' + m.title });
        lastSuite.agent = { id: agent.id, name: agent.name, icon: agent.icon, kind: agent.kind };
        add('sys', 'Modèle ouvert dans l’éditeur : après modification, 💾 Modèle en crée une nouvelle version.'); showEditor(); break;
      }
      case 'del': if (await panelConfirm(`Supprimer le modèle « ${m.title} » ?`, { ok: 'Supprimer' })) { await setModels(models.filter(x => x.id !== m.id)); render(); } break;
      case 'compose': {
        const chosen = order.map(id => models.find(x => x.id === id)).filter(Boolean);
        lastSuite = normalizeSuite({ stories: [], testCases: [await composeE2E(chosen)], request: 'Composition E2E' });
        lastSuite.agent = { id: agent.id, name: agent.name, icon: agent.icon, kind: 'orchestrator' };
        add('sys', '🧩 Parcours composé à partir de ' + chosen.length + ' modèles. Ajuste les transitions (ex. « Noter le numéro de commande ») puis valide. Tu peux aussi écrire dans le chat : « relie ces étapes en transmettant le numéro de commande au back-office ».');
        setMode('tc'); showEditor(); break;
      }
      case 'export': download(JSON.stringify({ format: 'qa-agent-models', version: 1, exportedAt: new Date().toISOString(), models: (await getModels()).filter(x => orch || x.agentId === agent.id) }, null, 2), `modeles-${agent.id}-${new Date().toISOString().slice(0, 10)}.json`, 'application/json'); break;
      case 'importBtn': modelsCard.querySelector('[data-m=import]').click(); break;
    }
  });
  modelsCard.querySelector('[data-m=import]').onchange = async (e) => {
    const f = e.target.files[0]; if (!f) return;
    try {
      const d = JSON.parse(await f.text()); const inc = Array.isArray(d) ? d : d.models;
      if (!Array.isArray(inc)) throw new Error('fichier invalide');
      const cur = await getModels(); const ids = new Set(cur.map(x => x.id));
      await setModels(cur.concat(inc.filter(x => x && x.id && x.steps && !ids.has(x.id))));
      add('sys', `📚 ${inc.length} modèle(s) importé(s)`); render();
    } catch (err) { add('err', 'Import des modèles : ' + err.message); }
  };
  render();
  return modelsCard;
}

// ======================= 🗂 Scénarios sauvegardés + programmation =======================
let scnCard = null;

function loadScenarioInEditor(sc, forRun) {
  lastSuite = normalizeSuite({ ...JSON.parse(JSON.stringify(sc.suite)), request: 'Scénario ' + sc.name });
  lastSuite.agent = sc.suite.agent; lastSuite.source = sc.suite.source; lastSuite.figmaRefs = sc.suite.figmaRefs || {};
  lastSuite.scenarioId = sc.id; lastSuite.scenarioVersion = sc.version;
  if (!forRun) add('sys', `✏️ Scénario « ${sc.name} » (v${sc.version}) ouvert : modifie, valide, puis 💾 Enregistrer le scénario.`);
  return showEditor();
}

async function replayScenario(sc, trigger) {
  await loadScenarioInEditor(sc, true);
  const ownCases = lastSuite.testCases;
  const pre = sc.prerequisiteId ? await getScenario(sc.prerequisiteId) : null;
  if (pre && pre.id === sc.id) return null;
  if (pre) lastSuite.testCases = withPrerequisite(sc, pre).testCases;
  const cases = lastSuite.testCases.filter(t => t.status === 'validated' && t.automatable !== false);
  if (!cases.length) { lastSuite.testCases = ownCases; add('err', 'Aucun cas validé et automatisable dans ce scénario : ouvre-le avec ✏️ Modifier et valide ses cas.'); return null; }
  add('sys', `▶ Scénario « ${sc.name} » (v${sc.version}) — ${cases.length} cas${pre ? ` · prérequis « ${pre.name} » exécuté avant (même page)` : ''}`);
  let c = null;
  try { c = await runCampaign(cases, { sc, trigger: trigger || 'manuel' }); }
  finally { lastSuite.testCases = ownCases; }
  if (c) { c.scenario = { id: sc.id, name: sc.name, version: sc.version, prerequisite: pre ? pre.name : null }; await recordHistory(sc, c, trigger || 'manuel'); await updateScenarioReplay(sc.id, ownCases); }
  return c;
}

async function openScenariosCard(opts = {}) {
  if (scnCard && document.body.contains(scnCard)) scnCard.remove();
  scnCard = add('plan card-in', `<h3>🗂 Scénarios sauvegardés${typeof figmaTglHtml === 'function' ? ' ' + figmaTglHtml() : ''}</h3>
    <div class="meta">Sauvegarde un jeu de cas depuis l’éditeur (💾), puis rejoue-le, modifie-le ou programme-le ici. Les exécutions programmées s’ouvrent dans un nouvel onglet (sans nouvelle fenêtre) ; Chrome doit être ouvert et l’ordinateur allumé.</div>
    <div class="sch-form" style="display:block;margin-top:8px"><b>✍️ Nouveau scénario (saisie libre)</b>
      <textarea name="free" rows="2" placeholder="Décris le parcours à faire, ex. : chercher un créneau de retrait et le réserver, ou commander un article en livraison (pas forcément une recherche produit)" style="width:100%;margin-top:4px;border:1px solid var(--bd);border-radius:6px;padding:5px;font:inherit"></textarea>
      <label class="meta" style="display:block;margin-top:4px">Prérequis (cas ou scénario exécuté avant, ex. connexion)<select name="freePre" style="width:100%"></select></label>
      <div class="acts"><button class="primary" data-s="freeGo">🧠 Générer le plan</button></div></div>
    <div class="planning"></div>
    <input name="q" placeholder="Filtrer…" style="width:100%;margin-top:6px;border:1px solid var(--bd);border-radius:6px;padding:5px">
    <div class="slist"></div>
    <div class="acts"><button data-s="export">⬇ Exporter</button><button data-s="importBtn">⬆ Importer</button><input type="file" data-s="import" accept=".json" hidden><button data-s="hist">🕘 Historique global</button></div>`, true);
  const listEl = scnCard.querySelector('.slist');
  const openForms = new Set(opts.scheduleFor ? [opts.scheduleFor] : []);
  const { agents } = await getAgentsConfig();
  if (typeof scnBuilderMount === 'function') scnBuilderMount(scnCard);

  const schForm = (sc) => {
    const s = sc.schedule || {};
    const atDef = s.at || new Date(Date.now() + 3600e3).toISOString().slice(0, 16);
    return `<div class="sch-form" data-form="${esc(sc.id)}">
      <label class="full">Fréquence<select name="type">
        <option value="none" ${!s.enabled || s.type === 'none' ? 'selected' : ''}>Non programmé</option>
        <option value="once" ${s.enabled && s.type === 'once' ? 'selected' : ''}>Une fois</option>
        <option value="daily" ${s.enabled && s.type === 'daily' ? 'selected' : ''}>Tous les jours à heure fixe</option>
        <option value="interval" ${s.enabled && s.type === 'interval' ? 'selected' : ''}>Toutes les N heures</option></select></label>
      <label data-for="once">Date et heure<input type="datetime-local" name="at" value="${esc(atDef)}"></label>
      <label data-for="daily">Heure<input type="time" name="time" value="${esc(s.time || '07:30')}"></label>
      <label data-for="interval">Toutes les (heures)<input type="number" name="every" min="1" max="168" value="${esc(s.every || 4)}"></label>
      <div class="full days" data-for="daily">${[1, 2, 3, 4, 5, 6, 0].map(d => `<label><input type="checkbox" name="day" value="${d}" ${(s.days || [1, 2, 3, 4, 5]).includes(d) ? 'checked' : ''}>${DAYS_FR[d]}</label>`).join('')}</div>
      <label class="full" style="display:flex;gap:6px;align-items:center;color:var(--txt)"><input type="checkbox" name="autoDownload" ${s.autoDownload !== false ? 'checked' : ''}> Télécharger automatiquement les rapports (dossier Téléchargements/QA-Agent)</label>
      <label class="full" style="display:flex;gap:6px;align-items:center;color:var(--txt)"><input type="checkbox" name="notify" ${s.notify !== false ? 'checked' : ''}> Notification à la fin</label>
      <label class="full" style="display:flex;gap:6px;align-items:center;color:#b91c1c"><input type="checkbox" name="allowSensitive" ${s.allowSensitive ? 'checked' : ''}> Autoriser sans confirmation les actions sensibles (valider la commande, payer) — recette uniquement</label>
      <div class="full acts"><button class="primary" data-s="saveSch">💾 Enregistrer la programmation</button><button data-s="cancelSch">Fermer</button></div></div>`;
  };

  let allScn = [];
  const preOptions = (selfId, selected) => '<option value="">— aucun prérequis —</option>' + allScn.filter(x => x.id !== selfId).map(x => `<option value="${esc(x.id)}" ${x.id === selected ? 'selected' : ''}>${esc(x.name)}</option>`).join('');
  async function render() {
    const f = scnCard.querySelector('[name=q]').value.toLowerCase();
    allScn = await getScenarios();
    scnCard.querySelector('[name=freePre]').innerHTML = preOptions(null, '');
    const list = allScn.filter(sc => !f || (sc.name + ' ' + (sc.description || '')).toLowerCase().includes(f));
    listEl.innerHTML = list.length ? list.slice().reverse().map(sc => {
      const ag = agents.find(a => a.id === sc.agentId);
      const nb = sc.suite.testCases.length, val = sc.suite.testCases.filter(t => t.status === 'validated' && t.automatable !== false).length;
      const lr = sc.lastRun ? `<span class="st ${sc.lastRun.verdict === 'PASS' ? 'ok' : 'ko'}">${sc.lastRun.verdict} ${sc.lastRun.pass}/${sc.lastRun.pass + sc.lastRun.fail}</span> ${esc(new Date(sc.lastRun.at).toLocaleString((self.qaLoc ? self.qaLoc() : 'fr-FR'), { dateStyle: 'short', timeStyle: 'short' }))} (${esc(sc.lastRun.trigger)})` : 'jamais exécuté';
      return `<div class="scn" data-id="${esc(sc.id)}"><b>${esc(sc.name)}</b> <span class="meta">v${sc.version}</span>
        <div class="meta">${ag ? esc(ag.icon + ' ' + ag.name) + ' · ' : ''}${nb} cas (${val} prêts) · dernière exécution : ${lr}</div>
        <div class="meta">⏰ ${esc(scheduleLabel(sc.schedule))}${sc.nextRun ? ' · prochaine : ' + esc(new Date(sc.nextRun).toLocaleString((self.qaLoc ? self.qaLoc() : 'fr-FR'), { dateStyle: 'short', timeStyle: 'short' })) : ''}</div>
        <label class="meta" style="display:block;margin-top:4px">Prérequis (exécuté avant, même page)<select data-s="pre" data-id="${esc(sc.id)}" style="width:100%">${preOptions(sc.id, sc.prerequisiteId)}</select></label>
        <div class="acts"><button data-s="run">▶ Rejouer</button><button data-s="oracle" title="Ajoute les cas validés de ce scénario à l’oracle de tests : références pour la conception des cas et les exécutions">🔮 Oracle</button><button data-s="edit">✏️ Modifier</button><button data-s="sch">⏰ Programmer</button><button data-s="runwin" title="Lancer maintenant comme une exécution programmée (fenêtre dédiée)">🚀 Lancer en fond</button><button data-s="pubHl" title="Publier la spec Playwright vers le runner n8n (exécution sans Chrome)">☁️ Publier</button><button data-s="runHl" title="Exécuter maintenant sans Chrome via n8n">☁️ Exécuter sans Chrome</button><button data-s="spec" title="Télécharger la spec Playwright du scénario">⬇ Spec</button><button data-s="h">🕘</button><button data-s="dup">⧉</button><button data-s="del">🗑</button></div>
        ${openForms.has(sc.id) ? schForm(sc) : ''}<div class="hist" hidden></div></div>`;
    }).join('') : '<div class="meta" style="margin-top:8px">Aucun scénario. Ouvre ou crée un jeu de cas (📋 Ticket → cas, 📚 Modèles, 🎬 Apprendre), puis 💾 Sauvegarder comme scénario dans l’éditeur.</div>';
    listEl.querySelectorAll('.sch-form').forEach(toggleFields);
    // ⏰ Planning : toutes les exécutions programmées, par date
    const all = await getScenarios();
    const planned = all.filter(x => x.schedule && x.schedule.enabled && x.nextRun).sort((a, b) => a.nextRun - b.nextRun);
    const n8cfg = await getN8nConfig(); const { n8nPlanning } = await chrome.storage.local.get('n8nPlanning');
    const n8nBlock = n8cfg.baseUrl && n8cfg.pollJobs ? `<div style="margin-top:6px;border-top:1px dashed #e9d5ff;padding-top:4px"><b>🔁 Planning n8n</b> <button class="lnk" data-s="n8nPoll">🔄 Interroger maintenant</button>
        ${n8nPlanning && n8nPlanning.ok ? (n8nPlanning.planning || []).map(p => `<div class="meta" style="color:var(--txt)">▸ ${p.next ? '<b>' + esc(new Date(p.next).toLocaleString((self.qaLoc ? self.qaLoc() : 'fr-FR'), { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })) + '</b> — ' : ''}${esc(p.scenario)} <span class="meta">(${esc(p.cron)} · ${p.mode === 'headless' ? '☁️ sans Chrome' : '🖥 extension'}${p.known === false ? ' · ⚠️ scénario introuvable dans l’extension' : ''})</span></div>`).join('') || '<div class="meta">Planning n8n vide.</div>'
          : `<div class="meta">${n8nPlanning ? '⚠️ ' + esc(n8nPlanning.error || 'n8n injoignable') : 'Pas encore interrogé.'}</div>`}</div>` : '';
    scnCard.querySelector('.planning').innerHTML = `<div class="sch-form" style="display:block;margin-top:8px"><b>⏰ Planning</b> <span class="meta">(${planned.length} programmation(s) active(s))</span>
      ${planned.length ? planned.map(x => `<div class="meta" style="color:var(--txt);margin-top:3px">▸ <b>${esc(new Date(x.nextRun).toLocaleString((self.qaLoc ? self.qaLoc() : 'fr-FR'), { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }))}</b> — ${esc(x.name)} <span class="meta">(${esc(scheduleLabel(x.schedule))})</span></div>`).join('')
        : `<div class="meta" style="margin-top:3px">Aucune exécution programmée dans l’extension. ${all.length ? 'Clique sur ⏰ Programmer sous un scénario.' : 'Sauvegarde d’abord un scénario depuis l’éditeur (bouton 💾 ou ⏰ Programmer).'}</div>`}${n8nBlock}</div>`;
    if (opts.scheduleFor) {
      const f = listEl.querySelector(`.scn[data-id="${opts.scheduleFor}"] .sch-form`);
      if (f) { f.scrollIntoView({ behavior: 'smooth', block: 'center' }); f.style.boxShadow = '0 0 0 3px #7c3aed55'; }
      opts.scheduleFor = null;
    }
  }
  function toggleFields(form) {
    const t = form.querySelector('[name=type]').value;
    form.querySelectorAll('[data-for]').forEach(el => { el.hidden = el.dataset.for !== t; });
  }
  async function showHistory(box, scId) {
    const h = (await getHistory(scId)).slice(0, 15);
    box.hidden = !box.hidden; if (box.hidden) return;
    box.innerHTML = h.length ? h.map(e => `<div><span class="st ${e.verdict === 'PASS' ? 'ok' : 'ko'}">${e.verdict}</span><span style="flex:1">${esc(new Date(e.at).toLocaleString((self.qaLoc ? self.qaLoc() : 'fr-FR'), { dateStyle: 'short', timeStyle: 'short' }))} · ${esc(e.trigger)} · ${e.pass}/${e.pass + e.fail}${scId ? '' : ' · ' + esc(e.scenarioName)}</span>${e.campaign && e.campaign.runs.length ? `<button class="lnk" data-hrep="${esc(e.id)}">⬇ rapport</button><button class="lnk" data-hcsv="${esc(e.id)}">CSV</button>` : ''}<button class="lnk" data-hdel="${esc(e.id)}" title="Supprimer cette exécution (irréversible)">🗑</button></div>`).join('') : '<div>Aucune exécution.</div>';
  }

  scnCard.querySelector('[name=q]').oninput = render;
  scnCard.addEventListener('change', async (e) => {
    if (e.target.matches && e.target.matches('select[data-s=pre]')) {
      const sc = await setScenarioPrerequisite(e.target.dataset.id, e.target.value);
      add('sys', sc ? (sc.prerequisiteId ? `↪ « ${sc.name} » : prérequis « ${(await getScenario(sc.prerequisiteId)).name} » exécuté avant` : `« ${sc.name} » : sans prérequis`) : 'Scénario introuvable.');
      return;
    }
    const form = e.target.closest('.sch-form'); if (form && e.target.name === 'type') toggleFields(form);
  });
  scnCard.addEventListener('click', async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.hdel) {
      const ok = typeof panelConfirm === 'function' ? await panelConfirm('🗑 Supprimer cette exécution de l’historique ?\nElle est effacée définitivement de l’extension.', { ok: 'Supprimer', cancel: 'Annuler' }) : true;
      if (!ok) return;
      const entry = (await getHistory()).find(x => x.id === b.dataset.hdel);
      const o = await deleteHistoryEntry(b.dataset.hdel, entry && entry.at);
      add('sys', `🗑 Exécution supprimée de l’historique${o.files ? ' + ' + o.files + ' dossier(s) de résultats' : ''}.`);
      const row = b.closest('div'); if (row) row.remove();
      return;
    }
    if (b.dataset.hrep || b.dataset.hcsv) {
      const entry = (await getHistory()).find(x => x.id === (b.dataset.hrep || b.dataset.hcsv)); if (!entry) return;
      const name = 'campagne-' + slug(entry.scenarioName) + '-' + entry.at.slice(0, 16).replace(/[:T]/g, '-');
      if (b.dataset.hrep) download(campaignHtml(entry.campaign), name + '.html', 'text/html'); else download(campaignCsv(entry.campaign), name + '-resultats.csv', 'text/csv');
      return;
    }
    const item = b.closest('.scn'); const sc = item ? await getScenario(item.dataset.id) : null;
    switch (b.dataset.s) {
      case 'run': if (sc) { setMode('tc'); await replayScenario(sc, 'manuel'); render(); } break;
      case 'freeGo': {
        const txt = scnCard.querySelector('[name=free]').value.trim();
        if (!txt) { add('err', 'Décris le scénario à faire.'); break; }
        const preId = scnCard.querySelector('[name=freePre]').value;
        const pre = preId ? await getScenario(preId) : null;
        setMode('run');
        $('input').value = (pre ? `Prérequis à exécuter avant (scénario « ${pre.name} », déjà validé, ne pas le re-tester) : ${pre.description || pre.name}.\n` : '') + `Scénario à faire : ${txt}`;
        await onSend();
        break;
      }
      case 'oracle': if (sc) {
        const cs = (sc.suite.testCases || []).filter(t => t.status === 'validated' && (t.steps || []).length);
        if (!cs.length) { add('err', `🔮 « ${sc.name} » n’a aucun cas validé : valide d’abord ses cas (✅).`); break; }
        const x = await oracleAddScenarios(cs.map(t => ({ title: `${sc.name} › ${t.title}`, steps: t.steps, startUrl: t.startUrl, from: sc.name })));
        add('sys', `🔮 Oracle de tests : ${x.added} scénario(s) validé(s) ajouté(s)${x.known ? ', ' + x.known + ' déjà connu(s)' : ''} (${x.total} au total).`);
      } break;
      case 'edit': if (sc) { setMode('tc'); loadScenarioInEditor(sc); } break;
      case 'sch': if (openForms.has(sc.id)) openForms.delete(sc.id); else openForms.add(sc.id); render(); break;
      case 'cancelSch': openForms.delete(sc.id); render(); break;
      case 'saveSch': {
        const form = item.querySelector('.sch-form'); const v = (n) => form.querySelector(`[name=${n}]`);
        const type = v('type').value;
        const schedule = { type, enabled: type !== 'none', at: v('at').value, time: v('time').value, every: +v('every').value || 4,
          days: [...form.querySelectorAll('[name=day]:checked')].map(x => +x.value), autoDownload: v('autoDownload').checked, notify: v('notify').checked, allowSensitive: v('allowSensitive').checked };
        if (type === 'once' && new Date(schedule.at).getTime() <= Date.now()) return alert('Choisis une date dans le futur.');
        if (type === 'daily' && !schedule.days.length) return alert('Coche au moins un jour.');
        const up = await updateSchedule(sc.id, schedule);
        openForms.delete(sc.id);
        add('sys', `⏰ « ${up.name} » : ${scheduleLabel(up.schedule)}${up.nextRun ? ' — prochaine exécution le ' + new Date(up.nextRun).toLocaleString((self.qaLoc ? self.qaLoc() : 'fr-FR')) : ''}`);
        render(); break;
      }
      case 'spec': try { download(await scenarioSpec(sc), slug(sc.name) + '.spec.ts', 'text/plain'); } catch (err) { add('err', err.message); } break;
      case 'pubHl': try { const spec = await scenarioSpec(sc); const r = await n8nPublishSpec(sc.name, spec); add('sys', `☁️ Spec « ${sc.name} » publiée sur le runner (${r.file || 'ok'}). Elle peut être exécutée sans Chrome, à la demande ou via le PLANNING n8n (mode 'headless').`); } catch (err) { add('err', 'Publication : ' + err.message); } break;
      case 'runHl': {
        const w = add('sys', `☁️ Exécution sans Chrome de « ${sc.name} » via n8n…`);
        try {
          const r = await n8nRunHeadless(sc.name); w.remove();
          const tests = r.tests || [];
          add('plan', `<h3>☁️ ${esc(sc.name)} — sans Chrome</h3><div style="font-size:14px"><b style="color:${r.status === 'passed' ? '#15803d' : '#e31e24'}">${r.status === 'passed' ? '✅ PASS' : r.status === 'error' ? '⚠️ ERREUR' : '❌ FAIL'}</b> · ${r.passed || 0} OK · ${r.failed || 0} KO</div>
            ${r.error ? `<div class="warn-t">${esc(r.error)}</div>` : ''}<table class="res"><tr><th>Cas</th><th>Statut</th><th>Erreur</th></tr>${tests.map(t => `<tr><td>${esc(t.title)}</td><td>${t.status === 'passed' ? '✅' : '❌'} ${esc(t.status)}</td><td>${esc((t.error || '').slice(0, 160))}</td></tr>`).join('')}</table>`, true);
        } catch (err) { w.remove(); add('err', 'Exécution sans Chrome : ' + err.message); }
        break;
      }
      case 'n8nPoll': await chrome.runtime.sendMessage({ type: 'n8n:pollNow' }); render(); break;
      case 'runwin': if (sc) { await chrome.runtime.sendMessage({ type: 'scn:launch', id: sc.id, trigger: 'lancé en fond' }); add('sys', `🚀 « ${sc.name} » lancé dans un nouvel onglet (panneau latéral).`); } break;
      case 'h': showHistory(item.querySelector('.hist'), sc.id); break;
      case 'hist': { const box = document.createElement('div'); box.className = 'hist'; box.hidden = true; scnCard.appendChild(box); showHistory(box, null); break; }
      case 'dup': await duplicateScenario(sc.id); render(); break;
      case 'del': if (await panelConfirm(`Supprimer le scénario « ${sc.name} » et sa programmation ?`, { ok: 'Supprimer' })) { await deleteScenario(sc.id); render(); } break;
      case 'export': download(JSON.stringify({ format: 'qa-agent-scenarios', version: 1, exportedAt: new Date().toISOString(), scenarios: (await getScenarios()).map(x => ({ ...x, schedule: { ...x.schedule, enabled: false }, nextRun: null })) }, null, 2), 'scenarios-' + new Date().toISOString().slice(0, 10) + '.json', 'application/json'); break;
      case 'importBtn': scnCard.querySelector('[data-s=import]').click(); break;
    }
  });
  scnCard.querySelector('[data-s=import]').onchange = async (e) => {
    const f = e.target.files[0]; if (!f) return;
    try {
      const d = JSON.parse(await f.text()); const inc = Array.isArray(d) ? d : d.scenarios;
      if (!Array.isArray(inc)) throw new Error('fichier invalide');
      const cur = await getScenarios(); const ids = new Set(cur.map(x => x.id));
      await setScenarios(cur.concat(inc.filter(x => x && x.id && x.suite && !ids.has(x.id)).map(x => ({ ...x, schedule: { ...(x.schedule || {}), enabled: false } }))));
      add('sys', `🗂 ${inc.length} scénario(s) importé(s) (programmation désactivée : à réactiver)`); render();
    } catch (err) { add('err', 'Import des scénarios : ' + err.message); }
  };
  render();
  return scnCard;
}

// ======================= Exécution automatique (fenêtre ouverte par une programmation) =======================
async function autoDownload(content, filename, type) {
  const url = URL.createObjectURL(new Blob([content], { type: type + ';charset=utf-8' }));
  if (chrome.downloads && chrome.downloads.download) await chrome.downloads.download({ url, filename: 'QA-Agent/' + filename, saveAs: false, conflictAction: 'uniquify' });
  else download(content, filename, type);
}

async function startAutoRun() {
  document.body.insertAdjacentHTML('afterbegin', `<div id="autoBanner">⏰ Exécution ${esc(RUN_PARAMS.get('trigger') || 'programmée')} — ne ferme pas l'onglet de test pendant l'exécution.</div>`);
  try {
    autoScenario = await getScenario(AUTO_RUN);
    if (!autoScenario) throw new Error('Scénario introuvable : ' + AUTO_RUN);
    // Un seul cas de test demandé : on ne rejoue que celui-là (la mémorisation des actions ne touche que ce cas)
    if (RUN_PARAMS.get('case')) {
      const only = autoScenario.suite.testCases.filter(t => t.id === RUN_PARAMS.get('case'));
      if (!only.length) throw new Error('Cas de test introuvable : ' + RUN_PARAMS.get('case'));
      autoScenario = { ...autoScenario, suite: { ...autoScenario.suite, testCases: only } };
    }
    if (autoScenario.agentId) { const cfg = await getAgentsConfig(); if (cfg.agents.some(a => a.id === autoScenario.agentId)) { cfg.activeId = autoScenario.agentId; await saveAgentsConfig(cfg); } }
    await waitReady(FORCED_TAB, 60000);
    // ⏱ Une exécution sans supervision doit se terminer : délai maximal, puis arrêt (verdict FAIL, verrou libéré)
    const maxMin = Math.max(5, Math.min(240, Number(autoScenario.schedule && autoScenario.schedule.maxMinutes) || 45));
    const watchdog = setTimeout(() => { add('err', `⏱ Délai maximal de ${maxMin} min dépassé : exécution programmée arrêtée (statut FAIL).`); stopFlag = true; campaignStop = true; releaseStopWaits(); }, maxMin * 60000);
    const c = await replayScenario(autoScenario, RUN_PARAMS.get('trigger') || 'programmé').finally(() => clearTimeout(watchdog));
    const sch = autoScenario.schedule || {};
    if (c) {
      const st = campaignStats(c);
      const name = 'campagne-' + slug(autoScenario.name) + '-' + c.startedAt.slice(0, 16).replace(/[:T]/g, '-');
      if (sch.autoDownload !== false) {
        await autoDownload(campaignHtml(c), name + '.html', 'text/html');
        await autoDownload(campaignCsv(c), name + '-resultats.csv', 'text/csv');
        if (st.anos) await autoDownload(campaignAnomaliesCsv(c), name + '-anomalies.csv', 'text/csv');
      }
      if (sch.notify !== false && chrome.notifications) {
        chrome.notifications.create('qa-run-' + Date.now(), { type: 'basic', iconUrl: 'icons/icon128.png', title: `QA007 — ${autoScenario.name}`,
          message: `${st.fail ? '❌' : '✅'} ${st.pass} PASS · ${st.fail} FAIL · ${st.anos} anomalie(s)${sch.autoDownload !== false ? ' — rapports dans Téléchargements/QA-Agent' : ''}`, priority: st.fail ? 2 : 0 });
      }
    }
  } catch (e) {
    add('err', 'Exécution programmée interrompue : ' + e.message);
    if (chrome.notifications) chrome.notifications.create('qa-run-' + Date.now(), { type: 'basic', iconUrl: 'icons/icon128.png', title: 'QA007 — exécution programmée en échec', message: e.message });
  } finally {
    await chrome.storage.local.remove('runnerLock');
    try { await chrome.runtime.sendMessage({ type: 'scn:next' }); } catch (_) { /* pas de file d'attente */ }
    add('sys', "Fermeture de l'onglet de test dans 20 s…");
    setTimeout(async () => {
      // On ne ferme que l'onglet de test : la fenêtre du navigateur et le panneau latéral restent.
      try { if (FORCED_TAB) await chrome.tabs.remove(FORCED_TAB); } catch (_) { /* déjà fermé */ }
    }, 20000);
  }
}
if (AUTO_RUN) startAutoRun(); else setTimeout(showInterruptedRun, 1500);

// ======================= 📧 Comptes de test yopmail =======================
$('yopBtn').onclick = () => openYopCard();
let yopCard = null;
async function openYopCard() {
  if (yopCard && document.body.contains(yopCard)) yopCard.remove();
  yopCard = add('plan card-in', `<h3>📧 Comptes de test yopmail</h3>
    <div class="meta">Adresses jetables pour créer des comptes sur la recette. Dans un cas de test, {{yopmail.email}} / {{yopmail.password}} génèrent automatiquement une nouvelle identité à chaque exécution ; le compte créé est ensuite conservé ici. ⚠️ Boîtes publiques : recette uniquement.</div>
    <div class="acts"><input data-y="prefix" placeholder="préfixe (ex. tunnel)" style="flex:1;border:1px solid var(--bd);border-radius:6px;padding:4px"><button class="primary" data-y="gen">➕ Générer une adresse</button></div>
    <div data-y="new"></div>
    <div class="sh">Comptes yopmail enregistrés</div><div data-y="list"></div>
    <div class="sh">Création de compte sur le site</div>
    <div class="acts"><select data-y="atype" title="Type de compte à créer" style="flex:1;border:1px solid var(--bd);border-radius:6px;padding:4px">${ACCOUNT_TYPES.map(t => `<option value="${t.id}">${t.icon} ${esc(t.label)}</option>`).join('')}</select></div>
    <div class="meta" data-y="ahelp"></div>
    <div class="sh">🧭 Exploration libre de la création de compte</div>
    <div class="meta">L’agent parcourt les pages du site depuis l’onglet actif (liens « Créer un compte », parcours pro, choix Particulier / Professionnel, boutons Google / Apple) et relève les vrais champs de chaque formulaire. Il ne remplit rien et n’envoie aucun formulaire. Il prépare ensuite un plan par type, avec les variables des données de création.</div>
    <textarea data-y="sxnote" rows="2" placeholder="Consigne libre (optionnel) : libellé du lien, menu à ouvrir, adresse de la page d’inscription… ex. « Mon compte » puis « Créer un compte pro »"></textarea>
    <details data-y="sxovd"><summary class="meta" style="cursor:pointer"><b>🪟 Création dans une fenêtre superposée (overlay) en plusieurs écrans</b></summary>
      <label class="meta" style="display:flex;gap:6px;align-items:center"><input type="checkbox" data-y="sxov"> Le site n’a pas de page de formulaire : la création se fait dans un overlay, écran par écran</label>
      <div class="meta">Un écran par ligne, champs séparés par des virgules (dans l’ordre du site). La carte de fidélité n’est saisie que si sa valeur existe dans les données de création ; sinon l’agent choisit l’option sans carte.</div>
      <textarea data-y="sxovs" rows="3" style="width:100%"></textarea>
      <label class="meta">Bouton qui ouvre l’overlay <input data-y="sxovbtn" placeholder="Créer un compte" style="width:60%"></label>
      <div class="acts"><button data-y="sxovplan">📋 Plan overlay particulier</button></div></details>
    <label class="meta" style="display:flex;gap:6px;align-items:center"><input type="checkbox" data-y="sxvideo"> 🎥 Capture vidéo de l’exploration (Chrome te demandera quel onglet partager)</label>
    <div class="acts"><button class="primary" data-y="sx">🧭 Explorer la création de compte</button><button data-y="sxdlvid" hidden>⬇ Vidéo (.webm)</button><button data-y="sxdllog" hidden>⬇ Journal (texte)</button></div>
    <pre data-y="sxlog" style="max-height:120px;overflow:auto;white-space:pre-wrap;font-size:11px;margin:4px 0 0"></pre><div data-y="sxres"></div>
    <div class="sh">Données de création (variables)</div>
    <div class="meta">Utilisées pour remplir le formulaire d’inscription. Chaque champ devient la variable <code>{{data.creation_&lt;champ&gt;}}</code> (aussi disponible dans les scénarios). Seuls les champs du type de compte choisi sont envoyés.</div>
    <div data-y="fields"></div>
    <div class="acts"><button data-y="addf">➕ Ajouter un champ</button><button data-y="rand" title="Remplit des valeurs fictives cohérentes (SIRET valide Luhn, date, téléphone…)">🎲 Valeurs de test</button><button class="primary" data-y="savef">💾 Enregistrer</button></div>
    <div class="meta" data-y="fst"></div>
    <div class="acts"><button data-y="tc">📋 Préparer un cas « création de compte »</button><button data-y="live" title="Modifier les étapes restantes du test en cours d’exécution">✏ Modifier le test en cours</button></div>
    <div class="meta">Pendant l’exécution : ✏ modifie les étapes restantes (pause automatique, reprise dès l’étape suivante) ; les données de création enregistrées ici sont relues à chaque étape.</div>`, true);
  const q = (k) => yopCard.querySelector(`[data-y=${k}]`);
  let yrows = await getYopCreate();
  const inp = 'border:1px solid var(--bd);border-radius:6px;padding:3px;min-width:0';
  const readRows = () => [...q('fields').querySelectorAll('[data-row]')].map(el => ({ name: el.dataset.name || '', label: el.querySelector('[data-f=label]').value, value: el.querySelector('[data-f=value]').value, types: ['client', 'pro'].filter(t => el.querySelector(`[data-t=${t}]`).checked) }));
  const drawRows = () => {
    q('fields').innerHTML = yrows.map((r, i) => `<div class="mdl" data-row="${i}" data-name="${esc(r.name || '')}" style="padding:4px 6px"><div class="acts" style="margin:0"><input data-f="label" value="${esc(r.label)}" placeholder="Libellé" style="${inp};flex:1"><input data-f="value" value="${esc(r.value)}" placeholder="valeur de test" style="${inp};flex:1.4"><button data-delrow="${i}" title="Supprimer ce champ">🗑</button></div>
      <div class="meta" style="margin:2px 0 0"><label style="display:inline"><input type="checkbox" data-t="client" ${(r.types || []).includes('client') ? 'checked' : ''}> Particulier</label> <label style="display:inline"><input type="checkbox" data-t="pro" ${(r.types || []).includes('pro') ? 'checked' : ''}> Professionnel</label> · variable <code>{{data.creation_${esc(r.name || yopSlug(r.label) || '…')}}}</code></div></div>`).join('');
  };
  const syncType = () => { const t = ACCOUNT_TYPES.find(x => x.id === q('atype').value) || ACCOUNT_TYPES[0]; q('ahelp').textContent = t.help; [...q('fields').querySelectorAll('[data-row]')].forEach((el, i) => { const ty = (readRows()[i] || {}).types || []; el.style.opacity = (t.id === 'client' || t.id === 'pro') && !ty.includes(t.id) ? '.45' : ''; }); };
  q('atype').addEventListener('change', syncType); drawRows(); syncType();
  q('fields').addEventListener('change', syncType);
  async function renderList() {
    const accs = (await getAccounts()).filter(a => isYopmail(a.email));
    q('list').innerHTML = accs.length ? accs.slice().reverse().map(a => `<div class="mdl"><b>${esc(a.email)}</b> <span class="meta">${esc(a.id)}</span><div class="meta">${esc(a.label || '')}</div>
      <div class="acts"><button data-open="${esc(a.email)}">📬 Ouvrir la boîte</button><button data-copy="${esc(a.email)}">📋 Adresse</button><button data-pwd="${esc(a.id)}">🔑 Mot de passe</button><button data-client="${esc(a.id)}" title="Utiliser comme compte client par défaut ({{email}})">👤 Compte client</button><button data-del="${esc(a.id)}">🗑</button></div></div>`).join('')
      : '<div class="meta">Aucun compte yopmail pour l’instant.</div>';
  }
  yopCard.addEventListener('click', async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.y === 'gen') {
      const y = genYopmail(q('prefix').value || 'qa');
      const acc = await addYopAccount(y, 'Généré à la main le ' + new Date().toLocaleString((self.qaLoc ? self.qaLoc() : 'fr-FR')));
      q('new').innerHTML = `<div class="mdl" style="border-color:var(--violet)">✅ <b>${esc(y.email)}</b> (${esc(acc.id)})<div class="meta">Mot de passe proposé : <code>${esc(y.password)}</code> — à utiliser lors de l’inscription.</div>
        <div class="acts"><button data-open="${esc(y.email)}">📬 Ouvrir la boîte</button><button data-copy="${esc(y.email)}">📋 Copier l’adresse</button></div></div>`;
      renderList(); return;
    }
    if (b.dataset.y === 'addf') { yrows = readRows(); yrows.push({ name: '', label: '', value: '', types: ['client', 'pro'] }); drawRows(); syncType(); return; }
    if (b.dataset.delrow !== undefined) { yrows = readRows(); yrows.splice(+b.dataset.delrow, 1); drawRows(); syncType(); return; }
    if (b.dataset.y === 'rand') { yrows = yopSampleRows(readRows()); drawRows(); syncType(); q('fst').textContent = '🎲 Valeurs de test générées (pense à 💾 Enregistrer).'; return; }
    if (b.dataset.y === 'savef') { yrows = await saveYopCreate(readRows()); execDataMap = (await loadExecData()).map; drawRows(); syncType(); q('fst').textContent = `✔ ${yrows.length} champ(s) enregistré(s) : variables {{data.creation_…}} disponibles.${run ? ' 🔄 Exécution en cours : valeurs reprises dès l’étape suivante.' : ''}`; if (run) add('sys', '📧 Données de création modifiées pendant l’exécution : reprises dès l’étape suivante ({{data.creation_…}}).'); return; }
    if (b.dataset.y === 'tc') {
      setMode('run');
      const t = ACCOUNT_TYPES.find(x => x.id === q('atype').value) || ACCOUNT_TYPES[0];
      yrows = await saveYopCreate(readRows()); execDataMap = (await loadExecData()).map;
      $('input').value = t.request({ fields: yrows });
      $('input').focus(); add('sys', `Demande « création de compte ${t.label.toLowerCase()} » préparée dans le champ de saisie (mode 🧪 Libre) : ajuste-la puis envoie. Tu peux aussi l’utiliser dans 📋 Ticket → cas.`); return;
    }
    if (b.dataset.y === 'live') { if (run && run.plan) openLivePlanEditor(run.plan); else add('sys', 'Aucune exécution en cours : lance d’abord le test (▶), puis ✏ pendant l’exécution.'); return; }
    if (b.dataset.open) { chrome.tabs.create({ url: yopInbox(b.dataset.open) }); return; }
    if (b.dataset.copy) { await navigator.clipboard.writeText(b.dataset.copy); b.textContent = '✔ Copié'; return; }
    const accs = await getAccounts();
    if (b.dataset.pwd) { const a = accs.find(x => x.id === b.dataset.pwd); if (a) { await navigator.clipboard.writeText(a.password); b.textContent = '✔ Copié'; } return; }
    if (b.dataset.client) {
      const a = accs.find(x => x.id === b.dataset.client); const c = accs.find(x => x.id === 'client');
      if (a && c && await panelConfirm(`Utiliser ${a.email} comme compte client par défaut ({{email}} / {{password}}) ?`, { ok: 'Utiliser' })) { c.email = a.email; c.password = a.password; await chrome.storage.local.set({ accounts: accs }); add('sys', '👤 Compte client par défaut : ' + a.email); }
      return;
    }
    if (b.dataset.del) { if (await panelConfirm('Retirer ce compte de la liste ? (le compte reste existant sur le site)', { ok: 'Retirer' })) { await chrome.storage.local.set({ accounts: accs.filter(x => x.id !== b.dataset.del) }); renderList(); } }
  });
  renderList();
  if (typeof sipMount === 'function') sipMount(yopCard, { key: 'Yop', name: 'Création de compte (scénarios importés)', help: 'Importe un scénario de création de compte (ou de connexion, de panier…) déjà enregistré : il est rejoué avec une NOUVELLE identité yopmail à chaque exécution et les données de création ci-dessus.',
    actions: [{ label: '▶ Exécuter avec les données générées', primary: true, fn: async (cases, suite) => { setMode('run'); lastSuite = suite; await chrome.storage.local.set({ currentSuite: suite }); add('sys', `▶ ${cases.length} cas importé(s) : exécution avec l’identité yopmail générée et les données de création.`); await runCampaign(suite.testCases, { title: suite.request, trigger: 'import' }); } },
      { label: '📋 Ouvrir dans l’éditeur de cas', fn: async (cases, suite) => { setMode('tc'); lastSuite = suite; await showEditor(); } }] }).catch(() => { /* bloc facultatif */ });
  if (typeof sxMount === 'function') sxMount(yopCard, { readRows, setRows: (rows) => { yrows = rows; drawRows(); syncType(); } });
  return yopCard;
}

// ======================= ☁️ Spec Playwright d'un scénario (exécution sans Chrome) =======================
/** Construit la spec Playwright d'un scénario à partir de sa dernière exécution (actions réelles + sélecteurs). */
async function scenarioSpec(sc) {
  const hist = await getHistory(sc.id);
  const latest = {};
  hist.forEach(h => (h.campaign && h.campaign.runs || []).forEach(r => { if (r.caseId && !latest[r.caseId]) latest[r.caseId] = r; }));
  const runs = sc.suite.testCases.filter(t => t.status === 'validated' && t.automatable !== false).map(t => latest[t.id]).filter(Boolean);
  if (!runs.length) throw new Error(`Joue d’abord « ${sc.name} » une fois dans l’extension (▶ Rejouer) : la spec est générée à partir des actions réellement effectuées.`);
  const a11y = runs.some(r => r.steps.some(s => s.actions.some(a => a.type === 'a11y_audit')));
  return ["import { test, expect } from '@playwright/test';", ...(a11y ? ["import AxeBuilder from '@axe-core/playwright';"] : []), '',
    `// Scénario « ${sc.name} » v${sc.version} — généré par QA007 le ${new Date().toLocaleString((self.qaLoc ? self.qaLoc() : 'fr-FR'))} à partir des exécutions enregistrées.`,
    '// Comptes : TEST_EMAIL / TEST_PASSWORD (et TEST_EMAIL_<ID>) dans l’environnement du runner.', ...SPEC_HEADER, '',
    ...chainRuns(runs).map(r => toPlaywright(r, true))].join('\n');
}

/** Les cas enchaînés (« suite de ») deviennent UN seul test Playwright : même page, étapes à la suite. */
function chainRuns(runs) {
  const out = [];
  runs.forEach(r => {
    const titled = { ...r, plan: { ...r.plan, title: (r.caseId ? r.caseId + ' — ' : '') + r.plan.title.replace(/^TC-[^—]+—\s*/, '') } };
    const head = r.plan.dependsOn && out.find(x => x.caseIds.includes(r.plan.dependsOn) && x.caseIds[x.caseIds.length - 1] === r.plan.dependsOn);
    if (head) {
      head.plan.title += ' → ' + r.caseId;
      head.steps = head.steps.concat(r.steps.map(s => ({ ...s, action: `[${r.caseId}] ${s.action}` })));
      head.vars = { ...(head.vars || {}), ...(r.vars || {}) }; head.caseIds.push(r.caseId);
    } else out.push({ ...titled, steps: r.steps.map(s => ({ ...s, action: r.plan.dependsOn ? s.action : `[${r.caseId}] ${s.action}` })), caseIds: [r.caseId] });
  });
  return out;
}

// ======================= ⚙ Génération : volume et types de cas =======================
(async () => {
  const cfg = await getDesignConfig();
  const box = document.getElementById('tcOpts'); if (!box) return;
  $('tcMode').value = cfg.mode; $('tcCount').value = cfg.count; $('tcCount').style.display = cfg.mode === 'nombre' ? '' : 'none';
  box.querySelectorAll('[data-type]').forEach(c => { c.checked = cfg.types.includes(c.dataset.type); });
  const save = async () => {
    const types = [...box.querySelectorAll('[data-type]')].filter(c => c.checked).map(c => c.dataset.type);
    const next = { mode: $('tcMode').value, count: Math.max(1, Math.min(80, +$('tcCount').value || 10)), types: types.length ? types : ['Nominal'] };
    $('tcCount').style.display = next.mode === 'nombre' ? '' : 'none';
    await chrome.storage.local.set({ designCfg: next });
    $('tcTypesLbl').textContent = next.types.length === 6 ? 'tous types' : next.types.length + ' type(s)';
  };
  box.addEventListener('change', save);
  $('tcTypesLbl').textContent = cfg.types.length === 6 ? 'tous types' : cfg.types.length + ' type(s)';
})();

// ======================= ❓ Guide + compatibilité navigateurs =======================
// ---- Barre du bas repliable : on garde la poignée, le bandeau d'exécution et la zone de saisie ----
(async () => {
  const b = $('dockToggle'), sum = $('dockSum'); if (!b) return;
  const refresh = () => {
    const min = document.body.classList.contains('dock-min');
    b.textContent = min ? '▴ Options' : '▾ Réduire'; b.setAttribute('aria-expanded', String(!min));
    const mode = document.querySelector('#modeBar .mode.on'), ag = $('agentBarName');
    sum.textContent = min ? [mode ? mode.textContent.trim() : '', ag && ag.textContent ? ag.textContent.trim() : '', $('envLockRun') && $('envLockRun').checked ? '🔒' : '🔓'].filter(Boolean).join(' · ') : '';
  };
  const set = (min) => { document.body.classList.toggle('dock-min', !!min); refresh(); try { chrome.storage.local.set({ dockMin: !!min }); } catch (_) { /* facultatif */ } };
  b.onclick = () => set(!document.body.classList.contains('dock-min'));
  try { const { dockMin } = await chrome.storage.local.get('dockMin'); if (dockMin) document.body.classList.add('dock-min'); } catch (_) { /* défaut : déplié */ }
  const mo = new MutationObserver(refresh); [$('modeBar'), $('agentBar')].forEach(n => n && mo.observe(n, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['class'] }));
  $('envLockRun') && $('envLockRun').addEventListener('change', refresh);
  refresh();
})();
$('sessBtn').onclick = () => sessPanelToggle();
if ($('agentUpd')) $('agentUpd').onclick = () => chrome.tabs.create({ url: chrome.runtime.getURL('options.html') + '#majagents' }); // 🔄 MAJ des agents : dans les Options
/** Case 💳 : désactivée si l'environnement actif est de production ; cochée d'office seulement si l'option « par défaut » est active. */
async function payRunRefresh() {
  const c = $('payRun'); if (!c) return;
  try {
    const e = await activeEnv(), r = e && e.url ? await payEnvCheck(e.url, false) : { ok: false, why: 'aucun environnement actif' }, cfg = await payCfg();
    c.disabled = !r.ok; c.title = r.ok ? 'Environnement actif hors production : ' + (e.label || e.id) : 'Paiement indisponible : ' + r.why;
    c.checked = r.ok && cfg.defaultOn;
  } catch (_) { /* case laissée telle quelle */ }
}
payRunRefresh(); try { chrome.storage.onChanged.addListener((ch) => { if (ch.scope || ch.payCfg || ch.aiGuard) payRunRefresh(); }); } catch (_) { /* hors extension */ }
(async () => { const c = $('envLockRun'); if (!c) return; const { envLockOn } = await chrome.storage.local.get('envLockOn'); c.checked = envLockOn !== false; c.onchange = () => chrome.storage.local.set({ envLockOn: c.checked }); })();
$('searchBtn').onclick = () => { if (typeof window.mecaOpenHelp === 'function') window.mecaOpenHelp(); else add('err', 'Le mécanicien est désactivé (Options → Modules).'); };
$('helpBtn').onclick = () => chrome.tabs.create({ url: chrome.runtime.getURL('guide.html') + '#' + ({ jira: 'jira', tc: 'generation', learn: 'apprendre', models: 'apprendre', scn: 'scenarios', run: 'executer' }[mode] || 'premiers-pas') });
// Firefox (et Safari) n'accordent pas toujours l'accès aux sites à l'installation : on le demande d'un clic
(async () => {
  try {
    if (!chrome.permissions || await chrome.permissions.contains({ origins: ['<all_urls>'] })) return;
    const el = add('err', '🔐 Le navigateur n’a pas encore autorisé l’extension à accéder aux sites (nécessaire pour piloter la recette, lire Jira/Figma et appeler l’IA). ');
    const b = document.createElement('button'); b.className = 'lnk'; b.textContent = 'Autoriser l’accès aux sites';
    b.onclick = async () => { const ok = await chrome.permissions.request({ origins: ['<all_urls>'] }); el.textContent = ok ? '✅ Accès aux sites autorisé.' : '❌ Accès refusé : l’extension ne pourra pas piloter le site.'; };
    el.appendChild(b);
  } catch (_) { /* API absente */ }
})();

/* ---------- Demande d’exécution venue de QA-ALM (bouton « Exécuter » dans le Lab) ---------- */
async function handleAlmRequest(req) {
  try {
    if (!req || !req.suite || !(req.suite.testCases || []).length) return;
    const { almRunDone = 0 } = await chrome.storage.local.get('almRunDone');
    if (req.at <= almRunDone) return; // déjà traitée
    await chrome.storage.local.set({ almRunDone: req.at, currentSuite: req.suite });
    lastSuite = req.suite;
    req.suite.testCases.forEach(t => { t.fromAlm = true; }); // modifications faites dans QA-ALM pendant l’exécution : reprises en direct
    const n = req.suite.testCases.length;
    add('sys', `📋 Reçu de QA-ALM : ${n} cas (${req.suite.testCases.map(t => t.id).join(', ')}).`);
    if (run) { add('err', 'Une exécution est déjà en cours : relance les cas reçus une fois la première terminée.'); return; }
    await runCampaign(req.suite.testCases);
  } catch (e) { add('err', '❌ Demande QA-ALM : ' + e.message); }
}
chrome.storage.onChanged.addListener((c) => { if (c.almRunRequest && c.almRunRequest.newValue) handleAlmRequest(c.almRunRequest.newValue); });
chrome.storage.local.get('almRunRequest').then(({ almRunRequest }) => { if (almRunRequest) handleAlmRequest(almRunRequest); });



/* ---------- Ajustement des étapes en échec : bloquant (après 2 tentatives) ou en fin de cas ---------- */
let adjustResolve = null;
/** Enregistre l'étape ajustée dans le test (suite courante). */
async function saveStepAdjust(p, step, adj0, runIdx) {
  const tc = lastSuite && lastSuite.testCases.find(t => t.id === p.caseId);
  const src = step.src;
  if (!tc || !src) { // plan libre (ou cas d'un scénario non ouvert dans l'éditeur) : la correction reste dans le plan en cours
    add('sys', '✏ Étape ajustée dans le plan en cours (aucun cas ouvert à mettre à jour) : retrouve la version corrigée dans le résultat, puis 🗂 pour l’enregistrer.');
    if (typeof recordTestEditSkill === 'function') recordTestEditSkill({ action: step.src ?? step.action, expected: step.srcExpected ?? step.expected }, adj0, (p && p.startUrl) || (run && run.plan && run.plan.startUrl) || '', p && p.caseId);
    return { action: adj0.action, expected: adj0.expected };
  }
  const cand = runIdx != null ? runIdx - ((p.liveBase && p.liveBase.offset) || 0) : -1; // position réelle (étapes identiques : pas d'ambiguïté)
  let idx = cand >= 0 && tc.steps[cand] && tc.steps[cand].action === src ? cand : tc.steps.findIndex(x => x.action === src);
  if (idx < 0 && cand >= 0 && tc.steps[cand]) { idx = cand; add('sys', `ℹ L’étape ${cand + 1} avait été modifiée entre-temps dans le test : elle est remplacée par ta correction.`); }
  if (idx < 0) { add('err', 'Modification non enregistrée : étape introuvable dans le test (supprimée entre-temps ?).'); return false; }
  // Valeurs saisies entre « » → variables propres au cas (données du cas, réutilisées par les étapes suivantes)
  const known = dataVars(tc.data);
  const vz = variabilizeFields([adj0.action, adj0.expected], { ...known, ...(p.vars || {}) });
  const adj = { action: vz.texts[0], expected: vz.texts[1] };
  const before = { action: src, expected: step.srcExpected ?? tc.steps[idx].expected ?? '' };
  tc.steps[idx].action = adj.action; tc.steps[idx].expected = adj.expected; tc.replay = null;
  if (Object.keys(vz.data).length) {
    tc.data = appendDataLines(tc.data, vz.data);
    p.vars = { ...(p.vars || {}), ...vz.data };
    add('sys', '🔤 Variables du cas : ' + Object.entries(vz.data).map(([k, v]) => `{{${k}}} = ${v}`).join(' ; '));
  }
  try { saveSuite(lastSuite); } catch (_) { /* brouillon non sauvegardé */ }
  step.src = adj.action; step.srcExpected = adj.expected;
  add('sys', `💾 Étape ${idx + 1} enregistrée dans le test ${tc.id}.`);
  if (typeof recordTestEditSkill === 'function') { let u = p.startUrl || tc.startUrl || ''; try { u = (await getTab()).url || u; } catch (_) { /* onglet inconnu */ } await recordTestEditSkill(before, adj, u, tc.id); add('sys', '🎓 Compétence ajoutée : cette correction servira aux prochaines exécutions dans la même situation.'); }
  if (await recordAlmUpdate(tc.id, before, adj, idx + 1, vz.data)) add('sys', `↪ Mise à jour reportée dans QA-ALM (${tc.id}).`);
  return adj;
}
/** Reporte dans QA-ALM la modification faite pendant l’exécution : étape du cas remplacée + historique « Mises à jour pendant l’exécution ». */
async function recordAlmUpdate(caseId, before, after, stepNo, newData = {}) {
  try {
    const { almProject } = await chrome.storage.local.get('almProject');
    const c = almProject && (almProject.cases || []).find(x => x.id === caseId);
    if (!c) return false;
    const i = (c.steps || []).findIndex(s => s.action === before.action);
    if (i >= 0) c.steps[i] = { action: after.action, expected: after.expected };
    if (Object.keys(newData).length) c.data = appendDataLines(c.data, newData);
    c.updates = [...(c.updates || []), { at: new Date().toLocaleString((self.qaLoc ? self.qaLoc() : 'fr-FR')), step: i >= 0 ? i + 1 : stepNo, before, after, source: 'Agent (exécution)' }];
    await chrome.storage.local.set({ almProject });
    return true;
  } catch (_) { return false; }
}
/** Panneau bloquant : l'étape n'a pas abouti après 2 tentatives. Résout avec {action, expected} ou null (passer). */
function askStepAdjust(step, i, verdict, p, traceEl) {
  return new Promise(resolve => {
    const el = add('err adjust', `<b>✏ Pas ${i + 1} bloqué après ${(step.failedAttempts || []).length + 1} tentatives — constat à ajuster ou à déclarer</b>${step.pageError ? `<div class="blockx"><b>🛑 Page en erreur (${esc(step.pageError.kind)}) :</b> « ${esc(step.pageError.message)} »<div class="meta">Défaut du site : déclare l’anomalie plutôt que d’ajuster le pas.</div></div>` : ''}${stepBlockHtml(stepBlockExplain(step, verdict))}
      <label class="meta">Action</label><textarea class="adj-a" rows="2" style="width:100%">${esc(step.src ?? step.action)}</textarea>
      <label class="meta">Résultat attendu</label><textarea class="adj-e" rows="2" style="width:100%">${esc(step.srcExpected ?? step.expected)}</textarea>
      <div class="acts"><button class="primary" data-adj="save">✅ Valider la modification (enregistrée dans le test) et rejouer</button>${i > 0 ? '<button data-adj="back">⏮ Revenir au pas précédent</button>' : ''}<button data-adj="bug">🐞 Déclarer l’anomalie</button><button data-adj="skip">⏭ Passer ce pas</button></div>`, true);
    const done = (v) => { adjustResolve = null; el.querySelectorAll('button').forEach(b => { b.disabled = true; }); resolve(v); };
    adjustResolve = done;
    el.querySelector('[data-adj=save]').onclick = async () => {
      const adj = { action: el.querySelector('.adj-a').value.trim() || (step.src ?? step.action), expected: el.querySelector('.adj-e').value.trim() || (step.srcExpected ?? step.expected) };
      const saved = await saveStepAdjust(p, step, adj, i);
      done(saved || adj);
    };
    el.querySelector('[data-adj=skip]').onclick = () => done(null);
    const bk = el.querySelector('[data-adj=back]'); if (bk) bk.onclick = () => { stepCtl = { kind: 'back' }; done(null); };
    el.querySelector('[data-adj=bug]').onclick = (ev) => { ev.currentTarget.disabled = true; if (typeof run !== 'undefined' && run) declareStepAnomaly(run, i, String(p.title || '').split(' — ')[0]); };
  });
}
/** 🔎 Ce qui bloque un pas : cause probable (d'après l'erreur et le verdict) et que faire — mettre à jour le pas ou déclarer l'anomalie. */
function stepBlockExplain(step, verdict) {
  const acts = (step && step.actions) || [];
  const lastKo = acts.filter(a => a && (a.ok === false || a.passed === false)).pop();
  const err = String((lastKo && (lastKo.error || lastKo.summary)) || '');
  const why = String((verdict && verdict.reason) || '');
  const t = (err + ' ' + why).toLowerCase();
  let cause, conseil, kind;
  if (/introuvable|not found|aucun élément|no element|n.existe pas|sélecteur|selector|absent de la page|non trouvé/.test(t)) { cause = 'L’élément visé est introuvable sur la page : son libellé, sa position ou la page a changé, ou elle n’était pas encore chargée.'; conseil = 'Mets à jour le pas (MAJ) en précisant le libellé visible ou l’endroit (ex. « le bouton Ajouter de la 1re fiche »). Si l’élément devrait être là, déclare l’anomalie.'; kind = 'maj'; }
  else if ((lastKo && (lastKo.type === 'assert' || lastKo.type === 'track_check') && lastKo.passed === false) || /attendu|expected|diffèr|ne correspond|au lieu de|incorrect/.test(t)) { cause = 'Le résultat obtenu ne correspond pas à l’attendu.'; conseil = 'Si le site a raison (nouveau libellé, nouveau comportement), mets à jour l’attendu (MAJ) ; sinon c’est un défaut du site : déclare l’anomalie.'; kind = 'bug'; }
  else if (/timeout|délai|time.?out|net::|réseau|chargement|load|navigation|erreur 5\d\d|50[0-9]|404/.test(t)) { cause = 'La page ne répond pas, met trop de temps ou a changé d’adresse.'; conseil = 'Vérifie l’environnement (recette disponible, connexion) puis rejoue ; si l’erreur persiste, déclare l’anomalie.'; kind = 'env'; }
  else if (/connexion|login|mot de passe|captcha|authentif|code reçu|otp/.test(t)) { cause = 'Une connexion ou une vérification humaine bloque le parcours.'; conseil = 'Ajoute le prérequis de connexion au cas (MAJ) ou fais l’action à la main, puis rejoue.'; kind = 'maj'; }
  else { cause = why || err || 'Le pas n’a pas pu être conclu.'; conseil = 'Précise l’action (MAJ) si elle est ambiguë ; si le site ne se comporte pas comme prévu, déclare l’anomalie.'; kind = 'maj'; }
  return { cause, conseil, kind, detail: err && !why.includes(err) ? err : '', why };
}
function stepBlockHtml(b) {
  return `<div class="blockx"><div><b>🔎 Ce qui bloque :</b> ${esc(b.cause)}</div>${b.why && b.why !== b.cause ? `<div class="meta">Verdict : ${esc(b.why.slice(0, 300))}</div>` : ''}${b.detail ? `<div class="meta">Erreur : ${esc(b.detail.slice(0, 300))}</div>` : ''}<div class="meta"><b>Que faire :</b> ${esc(b.conseil)}</div></div>`;
}
/** ✏ Modifier le pas en cours (barre d'exécution) : carte d'édition ; la validation applique la modification et rejoue le pas. */
function openStepEditCard() {
  if (!runCtl || !runCtl.stepInfo || !run) return;
  const i = runCtl.stepInfo.i, st = run.steps[i]; if (!st) return;
  const prev = document.querySelector('.m.step-edit'); if (prev) prev.remove();
  const el = add('err adjust step-edit', `<b>✏ Modifier le pas ${i + 1} en cours d’exécution</b> <span class="meta">— après validation, la modification est enregistrée dans le test et le pas est rejoué</span>
    <label class="meta">Action</label><textarea class="adj-a" rows="2" style="width:100%">${esc(st.src ?? st.action)}</textarea>
    <label class="meta">Résultat attendu</label><textarea class="adj-e" rows="2" style="width:100%">${esc(st.srcExpected ?? st.expected)}</textarea>
    <div class="acts"><button class="primary" data-se="ok">✅ Valider la modification</button><button data-se="cancel">Annuler</button></div><div class="meta" data-se="st"></div>`, true);
  el.querySelector('textarea').focus();
  el.querySelector('[data-se=cancel]').onclick = () => el.remove();
  el.querySelector('[data-se=ok]').onclick = (ev) => {
    if (!runCtl || !runCtl.stepInfo || runCtl.stepInfo.i !== i) { el.querySelector('[data-se=st]').textContent = '⚠ Le pas a changé entre-temps : rouvre ✏ Modifier ce pas.'; return; }
    const adj = { action: el.querySelector('.adj-a').value.trim() || (st.src ?? st.action), expected: el.querySelector('.adj-e').value.trim() || (st.srcExpected ?? st.expected) };
    ev.currentTarget.disabled = true; el.querySelector('[data-se=st]').textContent = '⏳ Modification validée : application au pas en cours…';
    stepCtl = { kind: 'restart', adj, card: el }; runCtl.paused = false;
    if (adjustResolve) { const f = adjustResolve; adjustResolve = null; f(null); }
  };
}
/** Applique une modification validée au pas en cours : exécution, cas (enregistré dans le test) et trace. */
async function applyStepEdit(p, step, i, adj, traceEl, card) {
  const before = { action: step.src ?? step.action, expected: step.srcExpected ?? step.expected };
  const inTest = !!(lastSuite && step.src && lastSuite.testCases.find(t => t.id === p.caseId));
  let saved = null; try { saved = await saveStepAdjust(p, step, adj, i); } catch (_) { saved = null; }
  if (!inTest) saved = saved && null;
  const a = (saved && saved.action) || adj.action, e = (saved && saved.expected) || adj.expected;
  step.action = substData(a, p.vars || {}); step.expected = substData(e, p.vars || {});
  if (p.steps[i]) { p.steps[i].action = step.action; p.steps[i].expected = step.expected; }
  step.modified = { before, after: { action: a, expected: e } }; step.actions = [];
  if (traceEl) traceEl.textContent += `\n  ✏ Pas modifié pendant l’exécution (validé) : « ${String(a).slice(0, 120)} » — rejoué`;
  const li = document.querySelector(`.plan li[data-i="${i}"] .sb b`); if (li) li.textContent = step.action;
  if (runCtl && runCtl.stepInfo) { runCtl.stepInfo.text = step.action; runCtl.stepInfo.exp = step.expected; refreshRunBar(); }
  if (card) { const s2 = card.querySelector('[data-se=st]'); if (s2) s2.innerHTML = `<span style="color:#15803d">✔ Modification prise en compte${saved ? ' et enregistrée dans le test' : ''} : le pas ${i + 1} est rejoué avec la nouvelle action.</span>`; }
  add('sys', `✔ Modification du pas ${i + 1} prise en compte${saved ? ' et enregistrée dans le test' : ' (plan en cours)'} : le pas est rejoué.`);
}
/** Affiche toujours la modification du cas faite pendant l'exécution (avant / après), avec enregistrement possible. */
function renderModifiedCard(p, step, i) {
  const m = step.modified; if (!m) return;
  const el = add('err', `<b>✏ Cas modifié pendant l’exécution — étape ${i + 1}</b> (validée après modification)
    <div class="meta"><b>Avant</b> : ${esc(m.before.action || '')} → ${esc(m.before.expected || '')}</div>
    <div class="meta"><b>Après</b> : ${esc(m.after.action || '')} → ${esc(m.after.expected || '')}</div>
    <div class="acts"><button data-adj="save">💾 Enregistrer dans le test</button></div>`, true);
  el.querySelector('[data-adj=save]').onclick = async (ev) => {
    if (await saveStepAdjust(p, step, { action: m.after.action, expected: m.after.expected }, i)) ev.currentTarget.disabled = true;
  };
}

/** Fin de cas : les étapes en échec restent en avant pour être ajustées dans le test. */
function renderAdjustCards(run, p, alerts) {
  if (!alerts.length) return;
  add('sys', `✏ À ajuster dans ce cas : étape(s) ${alerts.join(', ')} — modifie l’action ou le résultat attendu, puis enregistre dans le test.`);
  alerts.forEach(n => {
    const st = run.steps[n - 1];
    const el = add('err', `<b>Étape ${n}</b> · ${esc(st.reason || 'échec')}
      <textarea class="adj-a" rows="2" style="width:100%">${esc(st.src ?? st.action)}</textarea>
      <textarea class="adj-e" rows="2" style="width:100%">${esc(st.srcExpected ?? st.expected)}</textarea>
      <div class="acts"><button data-adj="save">💾 Enregistrer dans le test</button></div>`, true);
    el.querySelector('[data-adj=save]').onclick = async (ev) => {
      const adj = { action: el.querySelector('.adj-a').value.trim(), expected: el.querySelector('.adj-e').value.trim() };
      if (await saveStepAdjust(p, st, adj, n - 1)) ev.currentTarget.disabled = true;
    };
  });
}

// Localisation des violations sur la page testée (📍 par occurrence, toutes, effacer)
function bindA11yCard(el, audit, tabId, outIn) {
  const out = outIn || add;
  const items = a11yItems(audit);
  const locItem = (it) => ({ n: it.n, rule: it.rule, impact: it.impact, help: it.help, sel: it.sel, html: it.html, summary: it.summary, kind: it.kind, type: it.type });
  const say = (r, label) => {
    if (!r.found && !(r.missing || []).length) return out('sys', label + ' : aucun élément à localiser.');
    const miss = (r.missing || []).length;
    out(r.found ? 'bot' : 'err', (r.found ? `📍 ${r.found} élément(s) localisé(s) sur la page` : '📍 Aucun élément localisé sur la page') + (miss ? ` · ${miss} non localisable(s) (iframe, shadow DOM ou élément disparu)` : '') + '. Repères numérotés : cliquer un repère affiche le détail.');
  };
  const go = async (payload) => {
    try { say(await a11yLocate(tabId, payload), 'Localisation'); }
    catch (e) { out('err', 'Localisation impossible : ' + e.message); }
  };
  el.querySelectorAll('[data-loc]').forEach(b => b.addEventListener('click', () => {
    const it = items.find(x => x.n === Number(b.dataset.loc));
    if (it) go({ action: 'one', items: [locItem(it)] });
  }));
  const all = el.querySelector('[data-locall]');
  if (all) all.addEventListener('click', () => go({ action: 'all', items: items.map(locItem) }));
  el.querySelectorAll('[data-locrule]').forEach(b => b.addEventListener('click', () => go({ action: 'all', items: items.filter(x => x.vi === Number(b.dataset.locrule)).map(locItem) })));
  const glob = el.querySelector('[data-locglob]');
  if (glob) glob.addEventListener('click', async () => { try { const r = await a11yShowGlobal(tabId, audit); out(r.pins ? 'bot' : 'err', r.pins ? `🌐 Tableau global affiché dans la page testée (${r.pins} repère(s) ; filtres par type, ✕ pour effacer).` : '🌐 Aucun élément localisable dans la page.'); } catch (e) { out('err', 'Affichage global impossible : ' + e.message); } });
  const gname = 'a11y-constats-' + slug((() => { try { return new URL(audit.url).pathname || 'page'; } catch (_) { return 'page'; } })());
  const gcsv = el.querySelector('[data-gcsv]'); if (gcsv) gcsv.addEventListener('click', () => download(a11yGlobalCsv([audit]), gname + '.csv'));
  const gmd = el.querySelector('[data-gmd]'); if (gmd) gmd.addEventListener('click', () => download('# Constats d’accessibilité — ' + audit.url + '\n\n' + a11yGlobalMarkdown([audit]) + '\n', gname + '.md'));
  // 🐞 Création de bugs depuis l'audit : un bug par type de constat (localisations fusionnées), dans QA-ALM ou à copier pour Jira
  const ensureShot = async () => {
    if (audit.screenshot || !audit.violations.length) return;
    try { const t = await chrome.tabs.get(tabId); audit.screenshot = await captureTab(t.windowId); } catch (_) { /* onglet fermé : défaut sans capture */ }
  };
  const bugFor = async (vi) => { await ensureShot(); const an = a11yAnomalyFrom(audit, audit.violations[vi]); return typeof bugWithGlobal === 'function' && typeof a11yGlobalTableHtml === 'function' ? bugWithGlobal(an, 'Tableau global des constats d’accessibilité de la page', a11yGlobalTableHtml([audit])) : an; };
  const mark = (b, r) => { b.disabled = true; b.textContent = r.dup ? `✔ ${r.id} existe déjà` : `✔ ${r.id} créé dans QA-ALM${r.shot ? ' (capture jointe)' : ''}`; if (typeof bugHtmlButton === 'function') bugHtmlButton(b, [r.id]); };
  el.querySelectorAll('[data-bug]').forEach(b => b.addEventListener('click', async (ev) => {
    ev.preventDefault(); ev.stopPropagation(); b.disabled = true;
    try { mark(b, await createA11yDefect(await bugFor(Number(b.dataset.bug)))); } catch (e) { b.disabled = false; out('err', 'Création du bug impossible : ' + e.message); }
  }));
  el.querySelectorAll('[data-bugcp]').forEach(b => b.addEventListener('click', async (ev) => {
    ev.preventDefault(); ev.stopPropagation();
    try { await navigator.clipboard.writeText(anomalyText(await bugFor(Number(b.dataset.bugcp)))); b.textContent = '✔ Copié'; } catch (e) { out('err', 'Copie impossible : ' + e.message); }
  }));
  const bugAll = el.querySelector('[data-bugall]');
  if (bugAll) bugAll.addEventListener('click', async () => {
    bugAll.disabled = true; let n = 0, d = 0;
    try {
      const ids = [];
      for (let vi = 0; vi < audit.violations.length; vi++) {
        const r = await createA11yDefect(await bugFor(vi)); r.dup ? d++ : n++; ids.push(r.id);
        const one = el.querySelector(`[data-bug="${vi}"]`); if (one) mark(one, r);
      }
      bugAll.textContent = `✔ ${n} bug(s) créé(s) dans QA-ALM${d ? ` · ${d} déjà existant(s)` : ''}`;
      if (typeof bugHtmlButton === 'function') bugHtmlButton(bugAll, ids, `⬇ ${ids.length} bug(s) en HTML + tableau global`);
    } catch (e) { bugAll.disabled = false; out('err', 'Création des bugs impossible : ' + e.message); }
  });
  if (typeof a11ySrBind === 'function') a11ySrBind(el, audit, tabId);
  const clr = el.querySelector('[data-locclr]');
  if (clr) clr.addEventListener('click', () => a11yLocate(tabId, { action: 'clear' }).then(() => out('sys', '🧹 Repères retirés de la page.')).catch(e => out('err', 'Effacement impossible : ' + e.message)));
}

// ---------- 🏷 Agent tracking : constat de la page affichée + tickets Jira tagués tracking ----------
// 🏷 Tracking : carte fusionnée (constat, débogueur, plan CSV/Excel) dans tracking-debug.js

// Tickets tracking de la squad active (sprint en cours), ajout manuel et tableau « quoi tester » : tracking-tickets.js

// Version de l’agent affichée dans l’en-tête (lue dans le manifeste de l’extension installée)
try { const vt = document.getElementById('verTag'); if (vt) vt.textContent = 'v' + chrome.runtime.getManifest().version; } catch (_) { /* hors extension */ }

// ---- Indicateurs verts : module (onglet) actif et agent de squad actif ----
const ACT_IDS = ['modeE2E', 'modeBuild', 'modeTabs', 'modeVer', 'modePerf', 'yopBtn', 'legalAgent', 'audit', 'trackBtn', 'ihmBtn', 'pageCtlBtn', 'cyberBtn', 'mockApiBtn', 'exploBtn', 'autoBtn', 'jtBtn', 'scoutBtn', 'tagsBtn', 'mockBtn', 'anaBtn', 'pwBtn', 'almBtn'];
function markActiveTab(id) {
  document.querySelectorAll('.act').forEach(x => x.classList.remove('act'));
  document.querySelectorAll('.mode.on').forEach(x => x.classList.remove('on'));
  const el = $(id); if (el) el.classList.add('act');
}
document.addEventListener('click', (e) => {
  const b = e.target.closest('header button, #modeBar .mode'); if (!b || !b.id) return;
  if (ACT_IDS.includes(b.id) || b.classList.contains('mode')) markActiveTab(b.id);
});
async function agentBarRefresh() {
  const bar = $('agentBar'); if (!bar) return;
  try {
    const a = await getActiveAgent();
    if (a && a.kind === 'squad') { $('agentBarIcon').textContent = a.icon || '👥'; $('agentBarName').textContent = a.name; bar.style.display = 'flex'; }
    else bar.style.display = 'none';
  } catch (_) { bar.style.display = 'none'; }
}
chrome.storage.onChanged.addListener((c, area) => { if (area === 'local' && c.agentsCfg) agentBarRefresh(); });
agentBarRefresh();
