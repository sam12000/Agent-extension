// 🔬 Analyste — moteur d'analyse (sans interface, sans réseau, sans IA) : à partir des événements observés, il relie
// l'action de la personne → l'appel service → l'erreur → le message affiché, classe la cause probable, la localise et
// l'explique en langage QA. Toujours deux niveaux séparés : le CONSTAT (preuve observée) et l'HYPOTHÈSE (cause à vérifier).
// Fonctions pures : testables sans navigateur.

const ANA_CAT = {
  service: { icon: '🛰', label: 'Service / API', who: 'équipe back (le service appelé)' },
  front: { icon: '🧩', label: 'Code de la page (front)', who: 'équipe front' },
  data: { icon: '🗃', label: 'Données / contenu', who: 'équipe back ou responsable des données (catalogue, contenus)' },
  res: { icon: '📦', label: 'Fichier ou ressource manquant', who: 'équipe front / déploiement (fichiers publiés)' },
  net: { icon: '🌐', label: 'Réseau / environnement', who: 'équipe infra ou environnement de recette' },
  ux: { icon: '🖱', label: 'Affichage / interaction', who: 'équipe front, avec le produit pour la règle attendue' },
  form: { icon: '📝', label: 'Validation de formulaire', who: 'équipe front (messages) et produit (règle de saisie)' },
  perf: { icon: '⏱', label: 'Lenteur', who: 'équipe back (temps de réponse) ou front (calculs longs)' },
  none: { icon: '❔', label: 'Aucun signe technique', who: 'produit / QA : comparer avec le comportement attendu' }
};

// Mots techniques expliqués (affichés seulement s'ils servent dans l'analyse)
const ANA_GLOSS = {
  api: ['Appel service (API)', 'La page demande une information ou une action à un serveur (ex. ajouter au panier). C’est un « appel service » ou « appel API ».'],
  s5xx: ['Erreur 500 (et 502, 503…)', 'Le serveur a reçu la demande mais a planté ou n’a pas pu répondre : le problème est côté serveur, pas dans la page.'],
  s4xx: ['Erreur 400 / 422', 'Le serveur refuse la demande car les données envoyées ne lui conviennent pas (champ manquant, format incorrect).'],
  s401: ['Erreur 401 / 403', 'Le serveur ne reconnaît pas la personne (session expirée) ou ne lui donne pas le droit de faire cette action.'],
  s404: ['Erreur 404', 'L’adresse demandée n’existe pas (ou plus) sur le serveur.'],
  cors: ['CORS', 'Règle de sécurité du navigateur : une page ne peut appeler un autre site que si ce site l’autorise explicitement.'],
  undef: ['« undefined » / « null »', 'Le code a cherché une information dans quelque chose de vide : la donnée attendue n’est pas arrivée ou n’a pas la forme prévue.'],
  json: ['JSON', 'Format texte dans lequel les services renvoient leurs données. Si le service renvoie autre chose (page d’erreur HTML), le code ne sait plus le lire.'],
  csp: ['CSP', 'Politique de sécurité qui liste ce que la page a le droit de charger. Un contenu non listé est bloqué.'],
  lt: ['Tâche longue', 'Un calcul du navigateur qui dure plus de 50 ms : pendant ce temps, la page ne répond plus aux clics.'],
  timeout: ['Délai dépassé', 'Le serveur n’a pas répondu dans le temps prévu.'],
  chunk: ['Fichier de code non chargé', 'La page est faite de plusieurs fichiers de code ; si l’un manque (mise en ligne en cours, cache), la fonction qui en dépend ne marche pas.']
};

const anaEsc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const anaPath = (u) => { try { return new URL(u).pathname || '/'; } catch (_) { return String(u || '').replace(/^https?:\/\/[^/]+/, '') || '/'; } };
const anaHostName = (h) => String(h || '').replace(/:\d+$/, '').toLowerCase();
/** Domaine « enregistrable » approché (monsite.com, exemple.co.uk) : sous-domaines et ports ignorés. */
function anaRegDomain(h) {
  h = anaHostName(h); if (!h || /^[\d.]+$/.test(h) || !h.includes('.')) return h;
  const l = h.split('.'); const two = ['co', 'com', 'org', 'net', 'gouv', 'gov', 'ac', 'edu'].includes(l[l.length - 2]) && l[l.length - 1].length === 2;
  return l.slice(two ? -3 : -2).join('.');
}
const anaSameDomain = (h, page) => !h || !page || anaRegDomain(h) === anaRegDomain(page);
const anaHost = (u) => { try { return new URL(u).host; } catch (_) { return ''; } };
const anaSec = (ms) => (ms / 1000).toFixed(1).replace('.', ',') + ' s';
const anaIsApiUrl = (u) => /\/(api|graphql|rest|v\d+|services?|ws|backend|bff)\b|\.json$/i.test(u || '');

/** Description lisible d'un événement (chronologie). */
function anaEventText(e) {
  switch (e.k) {
    case 'click': return `Clic sur ${e.el ? '« ' + (e.el.text || e.el.tag) + ' » (' + e.el.tag + ')' : 'la page'}${e.el && e.el.dis ? ' — élément désactivé' : ''}${e.under ? ' — ' + (e.cov ? 'tombé sur un calque (' + (e.cov.text || e.cov.tag) + ') au-dessus de « ' + (e.under.text || e.under.tag) + ' »' : '') : ''}`;
    case 'input': return `Champ modifié : « ${(e.el && (e.el.text || e.el.name)) || 'champ'} »${e.valid === false ? ' — refusé : ' + (e.vmsg || 'valeur invalide') : ''}`;
    case 'invalid': return `Champ refusé par le navigateur : « ${(e.el && (e.el.text || e.el.name)) || 'champ'} » — ${e.vmsg || 'valeur invalide'}`;
    case 'submit': return `Formulaire validé${e.bad ? ' — ' + e.bad + ' champ(s) invalide(s)' : ''}`;
    case 'net': return `${e.m} ${anaPath(e.url)}${e.same === false ? ' (' + e.host + ')' : ''} → ${e.st === 0 ? 'aucune réponse' + (e.err ? ' (' + e.err + ')' : '') : e.st}${e.ms != null ? ' en ' + e.ms + ' ms' : ''}${e.err && e.st ? ' — « ' + e.err.slice(0, 120) + ' »' : ''}${e.empty ? ' — réponse vide' : ''}`;
    case 'js': return `Erreur JavaScript : ${e.msg}${e.file ? ' (' + anaPath(e.file) + ':' + e.line + ')' : ''}`;
    case 'rej': return `Erreur non gérée (promesse) : ${e.msg}`;
    case 'con': return `Console ${e.lvl === 'error' ? 'erreur' : 'avertissement'} : ${e.msg}`;
    case 'res': return `Fichier non chargé (${e.tag}) : ${anaPath(e.url)}`;
    case 'csp': return `Bloqué par la politique de sécurité (${e.dir}) : ${anaPath(e.blocked)}`;
    case 'alert': return `Message affiché à l’écran : « ${e.text} »`;
    case 'dom': return `La page a changé (${e.add} élément(s) ajouté(s), ${e.rem} retiré(s))`;
    case 'nav': return `Navigation (${e.type}) → ${e.to}`;
    case 'lt': return `Tâche longue de ${e.d} ms`;
    case 'net-state': return `Connexion : ${e.state}`;
    case 'mark': return `🚩 ${e.label || 'Le bug apparaît ici'}`;
    default: return '';
  }
}


/** Lecture « QA » d'un statut HTTP : sens, origine probable. */
function anaStatusQA(st, bad) {
  if (st === 0) return { t: 'Aucune réponse', q: 'L’appel n’a rien reçu : serveur arrêté ou injoignable, réseau coupé, bloqué par CORS ou par un bloqueur (pub, VPN).', o: 'Réseau / environnement (ou configuration CORS côté back)' };
  const m = { 400: ['Requête invalide', 'Le serveur refuse les données envoyées (champ manquant, mauvais format).', 'Front (données envoyées) ou contrat d’API'],
    401: ['Non authentifié', 'Session expirée ou jeton absent : l’utilisateur n’est pas reconnu.', 'Session / authentification'],
    403: ['Accès interdit', 'L’utilisateur est reconnu mais n’a pas le droit, ou une protection (pare-feu) bloque.', 'Droits ou protection (WAF)'],
    404: ['Introuvable', 'L’adresse appelée n’existe pas (mauvaise URL, ressource supprimée, mauvais environnement).', 'Front (URL appelée) ou back (route absente)'],
    408: ['Délai dépassé', 'Le serveur a attendu trop longtemps la requête.', 'Réseau / performance'],
    409: ['Conflit', 'L’action est incompatible avec l’état actuel (doublon, stock, version).', 'Règle métier / données'],
    422: ['Données refusées', 'Le serveur comprend la requête mais refuse son contenu (règle de gestion).', 'Règle métier / données envoyées'],
    429: ['Trop de requêtes', 'Le serveur limite le nombre d’appels (quota).', 'Back / quota'],
    500: ['Erreur serveur', 'Le serveur a planté en traitant la demande : bug ou service dépendant en panne.', 'Back (service appelé)'],
    502: ['Passerelle en erreur', 'Un serveur intermédiaire a reçu une mauvaise réponse du service derrière.', 'Infra / back'],
    503: ['Service indisponible', 'Le service est arrêté, surchargé ou en maintenance.', 'Infra / back'],
    504: ['Délai de la passerelle dépassé', 'Le service derrière a mis trop de temps à répondre.', 'Infra / performance du back'] }[st];
  if (m) return { t: m[0], q: m[1], o: m[2] };
  if (st >= 500) return { t: 'Erreur serveur', q: 'Le serveur a échoué en traitant la demande.', o: 'Back (service appelé)' };
  if (st >= 400) return { t: 'Refus du serveur', q: 'Le serveur refuse la demande (erreur côté demande).', o: 'Front ou droits' };
  return { t: bad ? 'Réponse inutilisable' : 'Réussi', q: bad ? 'Le serveur répond « OK » mais la réponse est vide ou illisible : la page n’a rien à afficher.' : 'Appel réussi.', o: bad ? 'Back (contenu de la réponse)' : '' };
}
function anaNetGroups(nets, pageHost) {
  const g = new Map();
  nets.forEach((n) => {
    const k = `${n.m}|${n.path}|${n.st}|${n.empty ? 'v' : ''}|${n.err || ''}`;
    let x = g.get(k);
    if (!x) { const q = anaStatusQA(n.st, n.bad); x = { m: n.m, path: n.path, host: n.host, st: n.st, bad: n.bad, empty: n.empty, err: n.err || '', count: 0, ms: [], first: n.rel, qa: q.t, why: q.q, origin: q.o, third: !anaSameDomain(n.host, pageHost), src: !anaSameDomain(n.host, pageHost) ? 'tiers : ' + n.host : 'domaine testé' }; g.set(k, x); }
    x.count++; if (n.ms != null) x.ms.push(n.ms);
  });
  return [...g.values()].map((x) => ({ ...x, msMax: x.ms.length ? Math.max(...x.ms) : null, ms: undefined })).sort((a, b) => (b.bad - a.bad) || (a.first - b.first));
}
function anaConsoleGroups(all, pageHost) {
  const g = new Map();
  const norm = (m) => String(m || '').replace(/https?:\/\/\S+/g, (u) => anaPath(u)).replace(/\d{4,}/g, '#').slice(0, 170);
  all.forEach((e) => {
    let kind, msg, src = '', qa = '', lvl = 'error', host = pageHost;
    if (e.k === 'js' || e.k === 'rej') { kind = e.k === 'rej' ? 'Promesse rejetée' : 'Erreur de code'; msg = e.msg; const f = (e.stack || '').split('\n').map((l) => l.match(/(https?:\/\/[^\s)]+?):(\d+):(\d+)/)).find(Boolean); host = f ? anaHost(f[1]) : (e.file ? anaHost(e.file) : pageHost); src = f ? `${anaPath(f[1])}:${f[2]}` + (anaHost(f[1]) && !anaSameDomain(anaHost(f[1]), pageHost) ? ' (tiers : ' + anaHost(f[1]) + ')' : '') : (e.file ? anaPath(e.file) + ':' + e.line : ''); qa = 'Le script s’arrête à cet endroit : la fonction concernée ne va pas au bout, la page peut rester figée ou incomplète.'; }
    else if (e.k === 'con' && (e.lvl === 'error' || e.lvl === 'warn')) { kind = e.lvl === 'error' ? 'Console : erreur' : 'Console : avertissement'; lvl = e.lvl; msg = e.msg; qa = e.lvl === 'error' ? 'Le code de la page signale lui-même un problème (souvent un appel échoué ou une donnée invalide).' : 'Avertissement : pas bloquant en soi, à surveiller.'; }
    else if (e.k === 'csp') { host = anaHost(e.blocked) || pageHost; kind = 'Bloqué par la CSP'; msg = `${anaPath(e.blocked) || 'contenu'} refusé par « ${e.dir} »`; src = e.blocked && anaHost(e.blocked) && !anaSameDomain(anaHost(e.blocked), pageHost) ? 'tiers : ' + anaHost(e.blocked) : 'domaine testé'; qa = 'Le navigateur refuse de charger ou d’exécuter ce contenu (règle de sécurité trop stricte ou source non déclarée) : la fonction qui en dépend est absente.'; }
    else if (e.k === 'res') { host = anaHost(e.url) || pageHost; kind = 'Fichier non chargé'; msg = `${e.tag || 'fichier'} ${anaPath(e.url)}`; src = !anaSameDomain(anaHost(e.url), pageHost) ? 'tiers : ' + anaHost(e.url) : 'domaine testé'; qa = e.tag === 'script' ? 'Un fichier de code manque : toute fonction qui en dépend est cassée.' : 'Une ressource n’est pas arrivée (404, réseau) : affichage incomplet.'; }
    else return;
    const key = kind + '|' + norm(msg) + '|' + src; let x = g.get(key);
    if (!x) { x = { host, kind, lvl, msg: String(msg || '').slice(0, 200), src, qa, count: 0, first: e.rel, third: /tiers :/.test(src) }; g.set(key, x); }
    x.count++;
  });
  return [...g.values()].sort((a, b) => (a.lvl === 'warn') - (b.lvl === 'warn') || a.first - b.first);
}
/** Tableau avec défilement (évite les grands vides dans le panneau étroit). */
const anaScroll = (head, rows, max) => `<div style="max-height:${max || 240}px;overflow:auto;border:1px solid rgba(127,127,127,.4);border-radius:6px;margin:2px 0"><table style="width:100%;min-width:520px;border-collapse:collapse;color:inherit"><thead><tr>${head.map((h) => `<th style="position:sticky;top:0;background:var(--card,#fff);color:var(--txt,inherit);text-align:left;padding:4px 6px;border-bottom:1px solid rgba(127,127,127,.5)">${h}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table></div>`;
const anaTd = 'style="vertical-align:top;padding:4px 6px;border-bottom:1px solid rgba(127,127,127,.25);word-break:break-word;color:inherit"';
/** Bloc « DevTools analysé » partagé par la carte et la fiche HTML : focus sur les appels du domaine testé. */
function anaDevtoolsBlock(D, esc) {
  const ko = 'color:#b91c1c;font-weight:700';
  const own = D.netGroups.filter((n) => !n.third), third = D.netGroups.filter((n) => n.third);
  const ownBad = own.filter((n) => n.bad), thirdBad = third.filter((n) => n.bad);
  const cnt = (a) => a.reduce((x, n) => x + n.count, 0);
  const fails = {}; ownBad.forEach((n) => { const k = n.st === 0 ? 'aucune réponse' : String(n.st) + (n.empty ? ' (vide)' : ''); fails[k] = (fails[k] || 0) + n.count; });
  const failTxt = Object.keys(fails).length ? Object.entries(fails).map(([k, c]) => `<b style="${ko}">${esc(k)}</b> ×${c}`).join(' · ') : '<b>aucun statut en échec</b>';
  const srcs = {}; ownBad.forEach((n) => { const k = `${n.host || 'domaine testé'} — ${n.origin}`; srcs[k] = (srcs[k] || 0) + n.count; });
  D.consoleGroups.filter((c) => c.lvl !== 'warn' && !c.third).forEach((c) => { const k = `${c.src || 'domaine testé'} — ${c.kind}`; srcs[k] = (srcs[k] || 0) + c.count; });
  const srcTxt = Object.entries(srcs).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k, c]) => `<li>${esc(k)} <span style="opacity:.75">(×${c})</span></li>`).join('') || '<li>Aucune source en échec sur le domaine testé.</li>';
  const row = (n) => `<tr data-host="${esc(n.host || '')}" data-third="${n.third ? 1 : 0}"><td ${anaTd}><code>${esc(n.m)} ${esc(n.path)}</code><div style="opacity:.75;font-size:12px">${esc(n.src)}</div></td><td ${anaTd}><span style="${ko}">${n.st === 0 ? 'aucune réponse' : esc(n.st)}${n.empty ? ' (vide)' : ''}</span><div>${esc(n.qa)}</div></td><td ${anaTd}>×${n.count}${n.msMax != null ? `<div style="opacity:.75;font-size:12px">max ${n.msMax} ms</div>` : ''}</td><td ${anaTd}>${esc(n.why)}${n.err ? ` <i>« ${esc(n.err.slice(0, 120))} »</i>` : ''}<div style="opacity:.85"><b>Origine probable :</b> ${esc(n.origin)}</div></td></tr>`;
  const head = ['Appel', 'Statut', 'Fois', 'Lecture QA'];
  const crows = D.consoleGroups.filter((c) => c.lvl !== 'warn').map((c) => `<tr data-host="${esc(c.host || '')}" data-third="${c.third ? 1 : 0}"><td ${anaTd}>${esc(c.kind)}<div style="opacity:.75;font-size:12px">×${c.count}${c.third ? ' · tiers' : ''}</div></td><td ${anaTd}>${esc(c.msg)}${c.src ? `<div style="opacity:.75;font-size:12px">${esc(c.src)}</div>` : ''}</td><td ${anaTd}>${esc(c.qa)}</td></tr>`).join('');
  return `<p style="margin:2px 0"><b>🎯 Focus : domaine testé (${esc(D.domain || '—')})</b> — ${cnt(own)} appel(s), <b style="${ownBad.length ? ko : ''}">${cnt(ownBad)} en échec</b>${third.length ? ` · ${cnt(third)} appel(s) tiers (analytics, tags, pub), dont ${cnt(thirdBad)} en échec, écartés de la cause` : ''}</p>
<p style="margin:2px 0"><b>Statuts en échec (domaine testé) :</b> ${failTxt}</p>
<p style="margin:2px 0"><b>Sources du bug (par fréquence) :</b></p><ul style="margin:2px 0 6px 18px;padding:0">${srcTxt}</ul>
<h4 style="margin:6px 0 2px">🌐 Appels en erreur du domaine testé (regroupés)</h4>${ownBad.length ? anaScroll(head, ownBad.map(row).join('')) : '<p style="opacity:.75;margin:2px 0">Aucun appel en erreur sur le domaine testé.</p>'}<p style="opacity:.75;margin:2px 0">${cnt(own.filter((n) => !n.bad))} appel(s) réussi(s) du domaine non affichés.</p>
${thirdBad.length ? `<details><summary>Appels tiers en erreur (${cnt(thirdBad)}) — peu liés au bug</summary>${anaScroll(head, thirdBad.map(row).join(''), 180)}</details>` : ''}
<h4 style="margin:8px 0 2px">🖥 Console, erreurs et blocages (regroupés)</h4>${crows ? anaScroll(['Type', 'Message', 'Lecture QA'], crows) : '<p style="opacity:.75;margin:2px 0">Aucune erreur de console ni blocage observé.</p>'}`;
}
/** Sélecteur de domaine (tous / domaine testé / tiers / un hôte précis). */
function anaDomOptions(hosts, domain, esc, cur) {
  const o = [['', 'Tous les domaines'], ['@own', `Domaine testé (${domain || '—'})`], ['@third', 'Tiers seulement (analytics, tags, pub)'], ...[...new Set(hosts.filter(Boolean))].sort().map((h) => [h, h])];
  return o.map(([v, l]) => `<option value="${esc(v)}"${v === (cur || '') ? ' selected' : ''}>${esc(l)}</option>`).join('');
}
/** Applique le filtre de domaine aux lignes [data-host] d'un conteneur. */
function anaApplyDom(root, val) {
  root.querySelectorAll('tr[data-host]').forEach((tr) => { const hs = (tr.dataset.host || '').split(' '); const th = tr.dataset.third === '1'; tr.hidden = !(!val || (/^@?own$/.test(val) ? !th : /^@?third$/.test(val) ? th : hs.includes(val))); });
}
/** Autres modules DevTools : seulement s'ils posent problème. */
function anaOtherDevBlock(D, esc) {
  return D.otherDev && D.otherDev.length ? `<ul style="margin:2px 0 4px 18px;padding:0">${D.otherDev.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : '';
}

// ----- Détection des API et incohérences (comme « Détecter les API » du Mock réseau, en lecture seule) -----
const anaNormPath = (p) => String(p || '/').replace(/\/(\d{2,}|[0-9a-f]{8}-[0-9a-f-]{27}|[0-9a-f]{16,}|[A-Za-z0-9_-]{22,})(?=\/|$)/gi, '/:id');
function anaApiAudit(nets, pageHost) {
  const E = new Map();
  nets.forEach((e) => {
    const p = anaNormPath(anaPath(e.url)), k = e.m + ' ' + p; let x = E.get(k);
    if (!x) { x = { key: k, m: e.m, p, hosts: new Set(), count: 0, sts: {}, ms: [], shapes: new Set(), empty: 0, nonEmpty: 0, html: 0, errbody: [], totalMismatch: 0, third: !anaSameDomain(e.host || anaHost(e.url), pageHost), first: e.rel, raw: [], q: new Set() }; E.set(k, x); }
    x.count++; x.hosts.add(e.host || anaHost(e.url)); x.sts[e.st] = (x.sts[e.st] || 0) + 1; if (e.ms != null) x.ms.push(e.ms);
    if (e.keys) x.shapes.add(e.keys); if (e.empty) x.empty++; else if (e.st >= 200 && e.st < 300) x.nonEmpty++;
    if (e.html || (e.st >= 200 && e.st < 300 && /html/i.test(e.ct || ''))) x.html++;
    if (e.errbody && x.errbody.length < 3) x.errbody.push(e.errbody);
    if (e.total != null && e.len === 0 && e.total > 0) x.totalMismatch++;
    if (e.q) x.q.add(e.q); x.raw.push(e);
  });
  const eps = [...E.values()].map((x) => { const ms = x.ms.slice().sort((a, b) => a - b); return { ...x, hosts: [...x.hosts], shapes: [...x.shapes], q: [...x.q], msMed: ms.length ? ms[Math.floor(ms.length / 2)] : null, msMax: ms.length ? ms[ms.length - 1] : null, msAvg: ms.length ? Math.round(ms.reduce((a, b) => a + b, 0) / ms.length) : null }; })
    .sort((a, b) => (a.third - b.third) || (a.first - b.first));
  const issues = []; const I = (sev, title, detail, ep) => issues.push({ sev, title, detail, ep: ep.key, third: ep.third });
  eps.forEach((x) => {
    const okN = Object.entries(x.sts).filter(([s]) => +s >= 200 && +s < 400).reduce((a, [, c]) => a + c, 0), koN = x.count - okN;
    if (okN && koN) I(Object.keys(x.sts).some((s) => +s >= 500) ? 'haute' : 'moyenne', 'Réponse instable : même appel, statuts différents', `${Object.entries(x.sts).map(([s, c]) => (+s === 0 ? 'aucune réponse' : s) + ' ×' + c).join(', ')} — selon le contexte (données, droits, timing), le service répond tantôt OK, tantôt en échec.`, x);
    if (x.errbody.length) I('haute', 'Statut OK mais corps d’erreur', `Réponse 2xx dont le corps annonce une erreur : « ${x.errbody[0]} ». Le front ne voit pas l’échec par le statut.`, x);
    if (x.html) I('haute', 'Réponse HTML sur une API', `${x.html} réponse(s) HTML au lieu de JSON : page d’erreur, de connexion ou proxy qui intercepte l’appel.`, x);
    if (x.shapes.length > 1) { const a = x.shapes[0].split(','), b = x.shapes[1].split(','); I('moyenne', 'Forme de réponse variable', `Clés différentes selon les appels : [${x.shapes[0]}] / [${x.shapes[1]}]${b.filter((k) => !a.includes(k)).length ? ` (en plus : ${b.filter((k) => !a.includes(k)).join(', ')})` : ''}. Contrat d’API non stable.`, x); }
    if (x.empty && x.nonEmpty) I('moyenne', 'Réponse tantôt vide, tantôt remplie', `${x.empty} réponse(s) vide(s) et ${x.nonEmpty} remplie(s) pour le même appel : donnée absente, filtre ou environnement incohérent.`, x);
    if (x.totalMismatch) I('haute', 'Total annoncé mais liste vide', `Le total est > 0 alors que la liste est vide (${x.totalMismatch} fois).`, x);
    if (x.msMax > 1500 && x.msMed != null && x.msMax > 5 * Math.max(x.msMed, 50)) I('moyenne', 'Temps de réponse très variable', `Médiane ${x.msMed} ms, maximum ${x.msMax} ms : lenteur ponctuelle (cache froid, service dépendant, base).`, x);
    const rep = x.raw.filter((r, i, a) => a.filter((o) => o.url === r.url && o.q === r.q && o.rk === r.rk && Math.abs(o.rel - r.rel) < 2000).length >= 3);
    if (rep.length >= 3 && !x.third) I(x.m === 'GET' ? 'info' : 'moyenne', 'Appel répété', `${rep.length} appels identiques en moins de 2 s${x.m !== 'GET' ? ' (risque de doublon de commande / création)' : ' (boucle de rendu ou absence de cache ?)'}.`, x);
    if ((x.sts['429'] || 0) + (x.sts['404'] || 0) >= 3) I('info', 'Erreurs 4xx répétées', `${(x.sts['429'] || 0) + (x.sts['404'] || 0)} réponses 404/429 : URL appelée à tort ou quota atteint.`, x);
    if (x.hosts.length > 1 && !x.third) I('info', 'Même API sur plusieurs serveurs', `Servie par ${x.hosts.join(' et ')} : environnements mélangés ?`, x);
  });
  const byBase = {}; eps.filter((x) => !x.third).forEach((x) => { const b = x.m + ' ' + x.p.replace(/\/v\d+(?=\/)/i, '/vN'); (byBase[b] = byBase[b] || []).push(x); });
  Object.values(byBase).forEach((l) => { if (l.length > 1) I('moyenne', 'Versions d’API mélangées', `${l.map((x) => x.p).join(' et ')} : même ressource appelée dans plusieurs versions.`, l[0]); });
  const rank = { haute: 0, moyenne: 1, info: 2 };
  issues.sort((a, b) => (a.third - b.third) || (rank[a.sev] - rank[b.sev]));
  return { endpoints: eps.map(({ raw, ...x }) => x), issues, total: nets.length };
}
/** Tableau des API détectées + incohérences (carte, bloc « Détecter les API » et fiche HTML). */
function anaApiHtml(api, esc, filter, dom) {
  if (!api || !api.endpoints.length) return '<p style="opacity:.75;margin:2px 0">Aucune API détectée (aucun appel fetch / XHR observé).</p>';
  const f = String(filter || '').toLowerCase();
  const isOwn = /^@?own$/.test(dom || ''), isThird = /^@?third$/.test(dom || '');
  const dm = (x) => !dom || (isOwn ? !x.third : isThird ? x.third : x.hosts.includes(dom));
  const eps = api.endpoints.filter((x) => dm(x) && (!f || (x.key + ' ' + x.hosts.join(' ')).toLowerCase().includes(f)));
  const sev = { haute: '#b91c1c', moyenne: '#b45309', info: '#4b5563' };
  const iss = api.issues.filter((i) => { const x = api.endpoints.find((y) => y.key === i.ep); return !x || dm(x); }).length ? `<ul style="margin:2px 0 6px 18px;padding:0">${api.issues.filter((i) => !dom || (isOwn ? !i.third : isThird ? i.third : eps.some((x) => x.key === i.ep))).map((i) => `<li><b style="color:${sev[i.sev]}">${esc(i.sev === 'info' ? 'info' : i.sev)}</b> — <b>${esc(i.title)}</b> <code>${esc(i.ep)}</code>${i.third ? ' <i>(tiers)</i>' : ''}<div style="opacity:.85">${esc(i.detail)}</div></li>`).join('')}</ul>` : '<p style="margin:2px 0">✔ Aucune incohérence détectée sur les appels observés.</p>';
  const rows = eps.map((x) => `<tr data-host="${esc(x.hosts.join(' '))}" data-third="${x.third ? 1 : 0}"><td ${anaTd}><code>${esc(x.key)}</code><div style="opacity:.75;font-size:12px">${esc(x.hosts.join(', '))}${x.third ? ' · tiers' : ''}</div></td><td ${anaTd}>×${x.count}</td><td ${anaTd}>${Object.entries(x.sts).map(([s, c]) => `<span style="${+s === 0 || +s >= 400 ? 'color:#b91c1c;font-weight:700' : ''}">${+s === 0 ? 'aucune réponse' : s}${c > 1 ? ' ×' + c : ''}</span>`).join(', ')}</td><td ${anaTd}>${x.msAvg != null ? x.msAvg + ' ms' + (x.msMax > x.msAvg ? ` <span style="opacity:.75">(max ${x.msMax})</span>` : '') : ''}</td><td ${anaTd}>${x.shapes.length ? '<code>' + esc(x.shapes.map((k) => '{' + k + '}').join(' | ').slice(0, 120)) + '</code>' : ''}</td></tr>`).join('');
  return `<p style="margin:2px 0"><b>${api.endpoints.length} API détectée(s)</b>, ${api.total} appel(s). <b>Incohérences : ${api.issues.length}</b></p>${iss}<div style="font-weight:600;margin-top:4px">Appels observés</div>${anaScroll(['API (méthode + chemin)', 'Fois', 'Statuts', 'Durée', 'Forme de la réponse (clés)'], rows, 260)}`;
}

function anaDedupTimeline(evs) {
  const m = new Map(), out = [];
  evs.forEach((e) => { const k = e.k + '|' + anaEventText(e); const x = m.get(k); if (x) x.__n++; else { const c = { ...e, __n: 1 }; m.set(k, c); out.push(c); } });
  return out;
}
/** Étapes pour reproduire, déduites des actions réelles (jamais les valeurs saisies). */
function anaSteps(events, url0) {
  const out = []; const last = () => out[out.length - 1];
  const add = (t) => { if (t && last() !== t) out.push(t); };
  add(`Ouvrir ${url0 || 'la page à tester'}`);
  for (const e of events) {
    if (e.k === 'click' && e.trusted !== false && e.el) add(`Cliquer sur « ${e.el.text || e.el.sel || e.el.tag} » (${e.el.tag}${e.el.type ? ' ' + e.el.type : ''})`);
    else if (e.k === 'input' && e.el) add(`Renseigner le champ « ${e.el.text || e.el.name || 'champ'} »`);
    else if (e.k === 'submit') add('Valider le formulaire');
    else if (e.k === 'nav' && e.type !== 'pagehide' && e.to) add(`La page passe sur ${e.to}`);
  }
  return out.filter((t, i) => out.indexOf(t) === i).slice(0, 18);
}

/** Cœur de l'analyse. S = { events, marks, scan, startedAt, endedAt, url0, source, expected } */
function anaAnalyse(S) {
  const evs = (S.events || []).slice().sort((a, b) => (a.ts - b.ts) || ((a.i || 0) - (b.i || 0)));
  const t0 = S.startedAt || (evs[0] && evs[0].ts) || Date.now();
  const marks = (S.marks || []).map((m) => ({ ...m, k: 'mark' }));
  const all = [...evs, ...marks].sort((a, b) => a.ts - b.ts).map((e) => ({ ...e, rel: e.ts - t0 }));
  const sig = []; const SC = S.scan || {};
  const add = (o) => {
    const key = o.cat + '|' + o.title + '|' + String(o.plain || '').slice(0, 160) + '|' + String((o.where && (o.where.call || o.where.script)) || '');
    const ex = sig.find((x) => x.key === key);
    if (ex) { ex.count = (ex.count || 1) + 1; ex.lastTs = o.ts; return ex; }
    sig.push({ id: 's' + (sig.length + 1), conf: 0, key, count: 1, ...o }); return sig[sig.length - 1];
  };
  const near = (ts, k, win) => all.filter((e) => e.k === k && Math.abs(e.ts - ts) <= (win || 1500));
  const gl = new Set();

  // ----- appels service -----
  all.filter((e) => e.k === 'net').forEach((e) => {
    const p = anaPath(e.url), call = `${e.m} ${p}`, host = e.host || anaHost(e.url);
    const base = { ts: e.ts, rel: e.rel, ev: e, where: { call, host, url: e.url } };
    if (e.st === 0) {
      const cors = near(e.ts, 'con', 2500).concat(near(e.ts, 'js', 2500)).find((x) => /CORS|Access-Control|blocked by CORS/i.test(x.msg || ''));
      gl.add('api'); if (cors) gl.add('cors'); if (e.timeout) gl.add('timeout');
      add({ ...base, cat: 'net', score: 88, title: e.timeout ? 'Appel sans réponse dans le délai' : (cors ? 'Appel bloqué par la sécurité du navigateur (CORS)' : 'Appel qui n’aboutit pas'),
        plain: cors ? `La page a voulu appeler « ${call} » sur ${host}, mais le navigateur l’a bloqué : ce serveur n’autorise pas cette page à l’appeler (règle CORS).` : `La page a voulu appeler « ${call} » sur ${host} et n’a reçu aucune réponse (${e.err || 'serveur injoignable, coupure réseau ou blocage'}).`,
        why: cors ? 'Le service appelé n’envoie pas l’autorisation CORS pour ce site (configuration du service ou de l’environnement).' : 'Le serveur est arrêté, injoignable depuis ce réseau, trop lent, ou la connexion a été coupée / bloquée (VPN, bloqueur de publicités, certificat).', cors: !!cors });
    } else if (e.st >= 500) {
      gl.add('api'); gl.add('s5xx');
      add({ ...base, cat: 'service', score: 95, title: `Le service a planté (erreur ${e.st})`,
        plain: `L’appel « ${call} » a reçu une erreur ${e.st} : le serveur a échoué en traitant la demande${e.err ? ' et dit : « ' + e.err.slice(0, 160) + ' »' : ''}.`,
        why: 'Problème côté serveur : traitement qui échoue, service dépendant en panne (stock, paiement, base de données) ou donnée inattendue reçue par le serveur.' });
    } else if (e.st === 401 || e.st === 403) {
      gl.add('api'); gl.add('s401');
      add({ ...base, cat: 'service', score: 82, title: e.st === 401 ? 'Session non reconnue (401)' : 'Action non autorisée (403)',
        plain: `L’appel « ${call} » a été refusé (${e.st}) : le serveur ne reconnaît pas la personne connectée ou ne lui donne pas ce droit${e.err ? ' — « ' + e.err.slice(0, 120) + ' »' : ''}.`,
        why: 'Session expirée, jeton absent, compte sans le bon rôle, ou service qui n’accepte pas le compte de test.' });
    } else if (e.st === 404 && (anaIsApiUrl(e.url) || e.ct && /json/i.test(e.ct) || e.m !== 'GET')) {
      gl.add('api'); gl.add('s404');
      add({ ...base, cat: 'service', score: 74, title: 'Adresse du service introuvable (404)',
        plain: `L’appel « ${call} » vise une adresse qui n’existe pas sur ${host}${e.err ? ' — « ' + e.err.slice(0, 100) + ' »' : ''}.`,
        why: 'La page appelle une route supprimée, mal écrite ou pas encore déployée sur cet environnement (version front et version service qui ne vont pas ensemble).' });
    } else if ([400, 409, 410, 422].includes(e.st)) {
      gl.add('api'); gl.add('s4xx');
      add({ ...base, cat: 'service', score: 78, title: `Le service refuse la demande (${e.st})`,
        plain: `L’appel « ${call} » est refusé (${e.st}) : le serveur trouve la demande incorrecte${e.err ? ' — « ' + e.err.slice(0, 160) + ' »' : ''}${e.rk ? '. Champs envoyés : ' + e.rk : ''}.`,
        why: 'Les données envoyées ne respectent pas ce que le service attend (champ manquant, mauvais format) ou la situation ne le permet pas (stock épuisé, doublon).' });
    } else if (e.st === 429) {
      gl.add('api');
      add({ ...base, cat: 'service', score: 60, title: 'Trop d’appels (429)', plain: `Le service « ${call} » demande de ralentir : trop d’appels en peu de temps.`, why: 'Limite de débit atteinte : appels répétés par la page ou test lancé trop vite.' });
    } else if (e.st >= 400) {
      gl.add('api');
      add({ ...base, cat: 'service', score: 66, title: `Réponse en erreur (${e.st})`, plain: `L’appel « ${call} » a reçu ${e.st}${e.err ? ' — « ' + e.err.slice(0, 120) + ' »' : ''}.`, why: 'Le service a refusé ou n’a pas trouvé ce qui était demandé.' });
    } else if (e.badjson || (e.html && anaIsApiUrl(e.url))) {
      gl.add('api'); gl.add('json');
      add({ ...base, cat: 'service', score: 70, title: 'Réponse illisible (ni JSON ni attendue)',
        plain: `L’appel « ${call} » répond ${e.st} mais le contenu n’est pas du JSON valide${e.html ? ' : c’est une page HTML (souvent une page d’erreur, de connexion ou une redirection)' : ''}.`,
        why: 'Une passerelle, un proxy ou une page de connexion répond à la place du service, ou le service renvoie une réponse tronquée.' });
    } else if (e.empty) {
      gl.add('api');
      add({ ...base, cat: 'data', score: 58, title: 'Le service répond, mais sans données',
        plain: `L’appel « ${call} » réussit (${e.st}) mais la réponse est vide : aucune donnée à afficher.`,
        why: 'Aucune donnée pour cette demande (catalogue vide, filtre trop strict, jeu de test absent sur cet environnement) ou le service ignore un paramètre.' });
    } else if ((e.ms || 0) > 3000) {
      gl.add('api');
      add({ ...base, cat: 'perf', score: (e.ms > 8000 ? 62 : 46), title: `Appel lent (${anaSec(e.ms)})`, plain: `L’appel « ${call} » a mis ${anaSec(e.ms)} à répondre.`, why: 'Service lent ou surchargé, grosse quantité de données, ou environnement de recette sous-dimensionné.' });
    }
  });

  // ----- erreurs de code -----
  const jsPlain = (m) => {
    m = String(m || '');
    let r;
    if ((r = m.match(/Cannot read propert(?:y|ies) of (undefined|null)(?: \(reading '([^']+)'\))?/i))) { gl.add('undef'); return { t: 'Le code lit une donnée qui n’existe pas', p: `Le code a voulu lire « ${r[2] || 'une valeur'} » dans quelque chose de vide (${r[1]}) : une donnée attendue n’est pas arrivée ou n’a pas la forme prévue.`, w: 'Le code ne vérifie pas que la donnée existe avant de l’utiliser, ou la donnée reçue a changé de forme.' }; }
    if (/is not a function/i.test(m)) return { t: 'Une fonction est introuvable', p: 'Le code appelle une fonction qui n’existe pas à cet endroit : une bibliothèque n’est pas chargée ou n’est pas dans la bonne version.', w: 'Fichier de code manquant ou version incompatible entre deux parties du site.' };
    if (/is not defined/i.test(m)) return { t: 'Une variable ou bibliothèque n’est pas chargée', p: `Le code utilise un élément qui n’est pas défini (${m.slice(0, 80)}) : le fichier qui le fournit ne s’est pas chargé avant ou pas du tout.`, w: 'Ordre de chargement des scripts, script bloqué (bloqueur, sécurité) ou fichier absent.' };
    if (/JSON|Unexpected token '?<|Unexpected end of/i.test(m)) { gl.add('json'); return { t: 'Le code ne sait pas lire la réponse reçue', p: 'Le code attendait du JSON (données structurées) et a reçu autre chose : souvent une page d’erreur HTML ou une réponse vide.', w: 'Le service a répondu par une page d’erreur / de connexion, ou une réponse tronquée.' }; }
    if (/ChunkLoadError|Loading chunk|Failed to fetch dynamically imported/i.test(m)) { gl.add('chunk'); return { t: 'Un morceau de code n’a pas pu être chargé', p: 'La page n’a pas réussi à charger l’un de ses fichiers de code : la fonction qui en dépend ne démarre pas.', w: 'Mise en ligne en cours, cache d’une ancienne version ou fichier supprimé.' }; }
    if (/ResizeObserver loop/i.test(m)) return { t: 'Avertissement sans conséquence (ResizeObserver)', p: 'Message du navigateur sans impact visible : il ne doit pas être retenu comme cause.', w: 'Bénin.', benign: true };
    if (/Script error\.?$/i.test(m)) return { t: 'Erreur dans un script d’un autre domaine', p: 'Une erreur vient d’un script hébergé ailleurs ; le navigateur n’en donne pas le détail.', w: 'Script tiers (tag manager, publicité, chat) : voir la console du navigateur pour le détail.' };
    return { t: 'Erreur dans le code de la page', p: `Le code de la page a rencontré une erreur : « ${m.slice(0, 160)} ».`, w: 'Bug dans le code de la page (cas non prévu).' };
  };
  const stackLoc = (e) => { const f = (e.stack || '').split('\n').map((l) => l.match(/(https?:\/\/[^\s)]+?):(\d+):(\d+)/)).find(Boolean); return f ? { file: anaPath(f[1]), line: +f[2], col: +f[3], host: anaHost(f[1]) } : (e.file ? { file: anaPath(e.file), line: e.line, col: e.col, host: anaHost(e.file) } : null); };
  all.filter((e) => e.k === 'js' || e.k === 'rej').forEach((e) => {
    const j = jsPlain(e.msg), loc = stackLoc(e);
    add({ ts: e.ts, rel: e.rel, ev: e, cat: 'front', score: j.benign ? 8 : 85, title: j.t, plain: j.p, why: j.w, where: { script: loc ? `${loc.file}:${loc.line}:${loc.col}` : '', host: loc ? loc.host : '', msg: e.msg } });
  });
  all.filter((e) => e.k === 'con' && e.lvl === 'error').forEach((e) => {
    if (all.some((x) => (x.k === 'js' || x.k === 'rej') && Math.abs(x.ts - e.ts) < 800 && String(e.msg).includes(String(x.msg).slice(0, 25)))) return;
    if (/Failed to load resource/i.test(e.msg) && all.some((x) => (x.k === 'net' || x.k === 'res') && Math.abs(x.ts - e.ts) < 1500)) return;
    if (/CORS|Access-Control/i.test(e.msg)) return;
    add({ ts: e.ts, rel: e.rel, ev: e, cat: 'front', score: 48, title: 'Erreur écrite dans la console', plain: `La page a écrit une erreur dans la console du navigateur : « ${e.msg.slice(0, 180)} ».`, why: 'Le code a détecté lui-même un problème (souvent un appel qui a échoué ou une donnée invalide).', where: { msg: e.msg } });
  });
  all.filter((e) => e.k === 'res').forEach((e) => {
    const sc = e.tag === 'script' ? 80 : e.tag === 'link' ? 52 : 34; const kind = { script: 'un fichier de code', link: 'une feuille de style ou un fichier lié', img: 'une image', source: 'un média', iframe: 'un cadre' }[e.tag] || 'un fichier';
    if (e.tag === 'script') gl.add('chunk');
    add({ ts: e.ts, rel: e.rel, ev: e, cat: 'res', score: sc, title: e.tag === 'img' ? 'Image qui ne se charge pas' : 'Fichier qui ne se charge pas', plain: `${kind[0].toUpperCase() + kind.slice(1)} n’a pas pu être chargé : ${anaPath(e.url)}${e.same === false ? ' (' + anaHost(e.url) + ')' : ''}.`, why: e.tag === 'script' ? 'Fichier de code absent, bloqué ou mal publié : la fonction qui en dépend ne marche pas.' : 'Fichier absent du serveur, mauvaise adresse ou bloqué.', where: { url: e.url } });
  });
  all.filter((e) => e.k === 'csp').forEach((e) => { gl.add('csp'); add({ ts: e.ts, rel: e.rel, ev: e, cat: 'net', score: 70, title: 'Contenu bloqué par la politique de sécurité (CSP)', plain: `Le navigateur a bloqué ${anaPath(e.blocked) || 'un contenu'} car la règle « ${e.dir} » ne l’autorise pas.`, why: 'En-tête de sécurité trop strict pour ce contenu ou contenu hébergé sur un domaine non autorisé.', where: { url: e.blocked } }); });

  // ----- intégrité de la page (tronquée ?) + autres modules DevTools, seulement s'ils posent problème -----
  const other = []; const DV = SC.dev || null;
  if (DV) {
    if (DV.lcp != null && DV.lcp > 2500) { other.push(`Performance : affichage du contenu principal (LCP) en ${(DV.lcp / 1000).toFixed(1)} s (seuil conseillé : 2,5 s)`); add({ ts: S.endedAt || Date.now(), rel: 0, cat: 'perf', score: 38, fromLoad: true, title: 'Affichage principal lent', plain: `Le contenu principal met ${(DV.lcp / 1000).toFixed(1)} s à s’afficher (LCP).`, why: 'Ressources lourdes ou appels lents avant l’affichage.', where: {} }); }
    if (DV.cls > 0.1) { other.push(`Performance : mise en page instable (CLS ${DV.cls}, seuil conseillé : 0,1) : des éléments bougent pendant le chargement`); add({ ts: S.endedAt || Date.now(), rel: 0, cat: 'ux', score: 40, fromLoad: true, title: 'Mise en page instable', plain: `Des éléments se décalent pendant le chargement (CLS ${DV.cls}).`, why: 'Images ou bannières sans taille réservée, contenu injecté après coup.', where: {} }); }
    if (DV.quota && DV.usage / DV.quota > 0.8) other.push(`Stockage : ${Math.round(DV.usage / DV.quota * 100)} % du quota utilisé : écritures qui peuvent échouer`);
    if (DV.lsBytes > 4e6) other.push(`Stockage local : ${(DV.lsBytes / 1e6).toFixed(1)} Mo dans localStorage (limite ≈ 5 Mo)`);
    if (DV.lsBlocked) other.push('Stockage : localStorage inaccessible (navigation privée, cookies bloqués ou iframe) : le code qui en dépend peut échouer');
    if (DV.sw > 0 && all.some((x) => x.k === 'net' && (x.st >= 400 || x.st === 0))) other.push(`Service worker : ${DV.sw} actif(s) : il peut servir une ancienne réponse en cache et masquer ou fausser l’erreur (à tester en vidage de cache)`);
    if (DV.secure === false) other.push('Sécurité : contexte non sécurisé (http) : certaines API du navigateur sont désactivées');
    if (SC.mixed && SC.mixed.length) other.push(`Sécurité : ${SC.mixed.length} ressource(s) en http dans une page https (contenu mixte)`);
  }
  // ----- ce que la personne a fait et vu -----
  all.filter((e) => e.k === 'click').forEach((e) => {
    const after = all.filter((x) => x.ts > e.ts && x.ts <= e.ts + 1500 && !['click', 'mark', 'probe', 'input', 'invalid'].includes(x.k) && !(x.k === 'lt'));
    if (e.el && e.el.dis) add({ ts: e.ts, rel: e.rel, ev: e, cat: 'ux', score: 60, title: 'Clic sur un élément désactivé', plain: `Tu as cliqué sur « ${e.el.text || e.el.tag} » mais il est désactivé : rien ne peut se passer tant qu’une condition n’est pas remplie.`, why: 'Condition non remplie (champ obligatoire, choix manquant, stock) ou état resté bloqué après une erreur.', where: { element: e.el.sel } });
    else if (e.cov) add({ ts: e.ts, rel: e.rel, ev: e, cat: 'ux', score: 66, title: 'Bouton recouvert par un autre élément', plain: `Le clic est tombé sur « ${e.cov.text || e.cov.tag} » (${e.cov.sel}) qui recouvre « ${(e.under && (e.under.text || e.under.tag)) || 'le bouton'} » : le bouton n’a pas reçu le clic.`, why: 'Calque (bannière cookies, fenêtre, menu) qui reste affiché au-dessus ou mauvais empilement (z-index) / pointer-events.', where: { element: e.cov.sel, under: e.under && e.under.sel } });
    else if (e.inter && e.el && !after.length && !['summary', 'label', 'input', 'select', 'textarea'].includes(e.el.tag)) add({ ts: e.ts, rel: e.rel, ev: e, cat: 'ux', score: 50, title: 'Clic sans effet visible', plain: `Après le clic sur « ${e.el.text || e.el.tag} », rien n’a été observé pendant 1,5 s : ni appel service, ni changement de page, ni message.`, why: 'Action non branchée, code bloqué sans erreur visible, ou action qui n’a vraiment aucun effet attendu : à comparer avec le comportement prévu.', where: { element: e.el.sel } });
  });
  all.filter((e) => e.k === 'submit' && e.bad).forEach((e) => {
    const inv = all.filter((x) => x.k === 'invalid' && Math.abs(x.ts - e.ts) < 1200);
    add({ ts: e.ts, rel: e.rel, ev: e, cat: 'form', score: 64, title: 'Formulaire bloqué par la validation', plain: `Le formulaire n’est pas parti : ${e.bad} champ(s) invalide(s)${inv.length ? ' — ' + inv.slice(0, 4).map((x) => `« ${(x.el && (x.el.text || x.el.name)) || 'champ'} » (${x.vmsg || 'invalide'})`).join(', ') : ''}.`, why: 'Champ obligatoire vide, format refusé ou règle de saisie plus stricte que prévu.', where: { element: e.form && e.form.sel } });
  });
  all.filter((e) => e.k === 'alert').forEach((e) => add({ ts: e.ts, rel: e.rel, ev: e, cat: 'ux', score: 38, title: 'Message affiché à la personne', plain: `La page a affiché : « ${e.text} ».`, why: 'C’est ce que la personne voit : le message doit correspondre à la vraie cause.', where: { element: e.sel }, ui: true }));
  const lts = all.filter((e) => e.k === 'lt'); const ltSum = lts.reduce((n, e) => n + e.d, 0);
  if (lts.length >= 3 && ltSum > 1000) { gl.add('lt'); add({ ts: lts[0].ts, rel: lts[0].rel, ev: lts[0], cat: 'perf', score: 36, title: 'La page rame (calculs longs)', plain: `${lts.length} tâches longues ont bloqué la page pendant ${anaSec(ltSum)} au total.`, why: 'Code qui travaille trop longtemps d’un seul tenant (gros tableau, boucle, scripts tiers).', where: {} }); }

  // ----- état de la page au moment de l'analyse -----
  if (SC.res) SC.res.filter((r) => r.st >= 400 && !all.some((e) => e.k === 'net' && anaPath(e.url) === anaPath(r.url) && e.st === r.st)).slice(0, 6).forEach((r) => {
    const api = anaIsApiUrl(r.url) || ['fetch', 'xmlhttprequest'].includes(r.kind);
    gl.add('api'); if (r.st >= 500) gl.add('s5xx'); else if (r.st === 404) gl.add('s404');
    add({ ts: S.endedAt || Date.now(), rel: (S.endedAt || Date.now()) - t0, cat: r.st >= 500 ? 'service' : (api ? 'service' : 'res'), score: r.st >= 500 ? 90 : (api ? 70 : 40), fromLoad: true, title: `${api ? 'Appel' : 'Fichier'} en erreur au chargement (${r.st})`, plain: `Au chargement de la page, ${anaPath(r.url)} a répondu ${r.st}${r.same === false ? ' (' + anaHost(r.url) + ')' : ''}.`, why: r.st >= 500 ? 'Erreur côté serveur au chargement.' : 'Adresse inexistante ou refusée au chargement.', where: { url: r.url } });
  });
  if (SC.imgs && SC.imgs.length) add({ ts: S.endedAt || Date.now(), rel: 0, cat: 'res', score: 34, fromLoad: true, title: `${SC.imgs.length} image(s) cassée(s)`, plain: `Images affichées sans contenu : ${SC.imgs.slice(0, 3).map(anaPath).join(', ')}.`, why: 'Fichiers images absents ou adresses incorrectes.', where: { url: SC.imgs[0] } });
  if (SC.overlays && SC.overlays.length) { const o = SC.overlays[0]; add({ ts: S.endedAt || Date.now(), rel: 0, cat: 'ux', score: 42, fromLoad: true, title: 'Calque plein écran présent', plain: `Un élément plein écran (${o.sel}${o.text ? ' « ' + o.text + ' »' : ''}) est affiché au-dessus de la page.`, why: 'Il peut empêcher de cliquer sur la page (bannière cookies, fenêtre modale restée ouverte).', where: { element: o.sel } }); }
  if (SC.mixed && SC.mixed.length) add({ ts: S.endedAt || Date.now(), rel: 0, cat: 'net', score: 44, fromLoad: true, title: 'Contenu non sécurisé (http) dans une page https', plain: `Ressource(s) en http dans une page https : ${SC.mixed.slice(0, 2).map(anaPath).join(', ')}.`, why: 'Le navigateur peut bloquer ces ressources.', where: { url: SC.mixed[0] } });
  const el = SC.el;
  if (el) {
    if (!el.count) add({ ts: S.endedAt || Date.now(), rel: 0, cat: 'ux', score: 52, fromLoad: true, title: 'Élément du constat introuvable', plain: `Aucun élément ne correspond à « ${el.sel} » : il n’existe pas (ou plus) sur la page.`, why: 'Élément absent car non affiché dans cet état, supprimé, ou sélecteur devenu faux.', where: { element: el.sel } });
    else {
      if (el.hiddenBy) add({ ts: S.endedAt || Date.now(), rel: 0, cat: 'ux', score: 56, fromLoad: true, title: 'Élément caché par un parent', plain: `« ${el.sel} » existe mais son parent ${el.hiddenBy} est caché (display none / visibility hidden).`, why: 'État d’affichage non rempli (onglet fermé, menu replié) ou règle CSS qui masque le bloc.', where: { element: el.sel } });
      else if (!el.visible) add({ ts: S.endedAt || Date.now(), rel: 0, cat: 'ux', score: 54, fromLoad: true, title: 'Élément présent mais invisible', plain: `« ${el.sel} » existe mais n’est pas visible (taille nulle, transparent ou masqué).`, why: 'Style CSS qui le masque ou conteneur sans hauteur.', where: { element: el.sel } });
      if (el.dis) add({ ts: S.endedAt || Date.now(), rel: 0, cat: 'ux', score: 50, fromLoad: true, title: 'Élément désactivé', plain: `« ${el.sel} » est désactivé : il ne réagit pas aux clics.`, why: 'Condition non remplie ou état resté bloqué.', where: { element: el.sel } });
      if (el.coveredBy) add({ ts: S.endedAt || Date.now(), rel: 0, cat: 'ux', score: 62, fromLoad: true, title: 'Élément recouvert', plain: `« ${el.sel} » est recouvert par ${el.coveredBy} : un clic atteindrait cet autre élément.`, why: 'Calque ou mauvais empilement.', where: { element: el.sel } });
      if (el.invalid && el.invalid.length) add({ ts: S.endedAt || Date.now(), rel: 0, cat: 'form', score: 44, fromLoad: true, title: 'Champs invalides dans le formulaire', plain: `Champs refusés : ${el.invalid.slice(0, 4).map((x) => `« ${x.name} » (${x.msg || 'invalide'})`).join(', ')}.`, why: 'Saisie incomplète ou règle de validation.', where: { element: el.sel } });
    }
  }

  // ----- choix de la cause principale et chaîne causale -----
  const anchor = (marks[0] && marks[0].ts) || null;
  const apiAudit = anaApiAudit(all.filter((e) => e.k === 'net'), anaHost(S.url0 || ''));
  apiAudit.issues.filter((i) => i.sev === 'haute' && !i.third).slice(0, 4).forEach((i) => add({ ts: S.endedAt || Date.now(), rel: 0, cat: /corps|Total|HTML|vide/.test(i.title) ? 'data' : 'service', score: 66, fromLoad: true, title: i.title, plain: `${i.ep} : ${i.detail}`, why: 'Incohérence relevée en comparant les appels d’une même API.', where: { call: i.ep } }));
  const pgHost = anaHost(S.url0 || '');
  sig.forEach((s) => {
    const ev = s.ev || {}; let h = '';
    if (ev.k === 'net') h = ev.host || anaHost(ev.url); else if (ev.k === 'csp') h = anaHost(ev.blocked); else if (ev.k === 'res') h = anaHost(ev.url); else if (s.where && s.where.host) h = s.where.host;
    if (h && pgHost && !anaSameDomain(h, pgHost)) { s.third = true; s.score = Math.round(s.score * 0.3); s.plain = String(s.plain || '') + ' (hors domaine testé : rarement lié au bug)'; }
  });
  sig.forEach((s) => { if (s.count > 1) s.plain = String(s.plain || '') + ` (répété ${s.count} fois, regroupé)`; });
  sig.forEach((s) => {
    s.conf = s.score;
    if (anchor != null) { const d = Math.abs(s.ts - anchor); if (d <= 1500) s.conf += 20; else if (d <= 4000) s.conf += 10; else if (!s.fromLoad) s.conf -= 5; }
  });
  const ranked = sig.slice().sort((a, b) => b.conf - a.conf);
  let primary = ranked[0] || null;
  // cause racine : une erreur de code précédée (≤2,5 s) d'un appel en échec / vide → c'est l'appel la cause, le code subit
  if (primary && (primary.cat === 'front' || primary.cat === 'ux') && !primary.fromLoad) {
    const root = sig.filter((s) => ['service', 'data', 'net'].includes(s.cat) && !s.fromLoad && s.ts <= primary.ts && primary.ts - s.ts <= 2500 && s.ev && s.ev.k === 'net').sort((a, b) => b.ts - a.ts)[0];
    if (root) primary = root;
  }
  const chain = [];
  if (primary) {
    const act = all.filter((e) => ['click', 'submit', 'nav'].includes(e.k) && e.ts <= primary.ts && primary.ts - e.ts <= 4000 && !(e.k === 'nav' && e.type === 'pagehide')).sort((a, b) => b.ts - a.ts)[0];
    if (act && !primary.fromLoad) chain.push({ role: 'action', text: anaEventText(act), rel: act.rel });
    chain.push({ role: 'cause', text: primary.plain, rel: primary.rel, sig: primary.id });
    sig.filter((s) => s !== primary && !s.fromLoad && s.ts >= primary.ts && s.ts - primary.ts <= 3500 && ['front', 'ux', 'form'].includes(s.cat) && s.score >= 38).sort((a, b) => a.ts - b.ts).slice(0, 3).forEach((s) => chain.push({ role: s.ui ? 'vu' : 'effet', text: s.plain, rel: s.rel, sig: s.id }));
  }

  // ----- hypothèses (une par catégorie) -----
  const byCat = {}; ranked.forEach((s) => { if (!byCat[s.cat] || byCat[s.cat].conf < s.conf) byCat[s.cat] = s; });
  const hyp = Object.values(byCat).sort((a, b) => b.conf - a.conf).slice(0, 4).map((s) => ({ cat: s.cat, title: s.title, why: s.why, plain: s.plain, conf: s.conf, level: s.conf >= 100 ? 'Haute' : s.conf >= 70 ? 'Moyenne' : 'Faible', sig: s.id }));
  const level = !primary ? 'Faible' : (primary.conf >= 100 || (primary.score >= 80 && chain.length >= 2)) ? 'Haute' : primary.conf >= 60 ? 'Moyenne' : 'Faible';
  const cat = primary ? primary.cat : 'none';
  const steps = anaSteps(all, S.url0);

  // ----- explication en langage simple -----
  const where = [];
  if (primary) {
    const w = primary.where || {};
    if (w.call) where.push(`Appel service : ${w.call}${w.host ? ' sur ' + w.host : ''}`);
    if (w.script) where.push(`Script : ${w.script}${w.host ? ' (' + w.host + ')' : ''}`);
    if (w.element) where.push(`Élément de la page : ${w.element}`);
    if (w.url && !w.call) where.push(`Adresse : ${w.url}`);
  }
  chain.forEach((c) => { const s = sig.find((x) => x.id === c.sig); if (s && s !== primary && s.where) { if (s.where.script) where.push(`Conséquence dans le script : ${s.where.script}`); if (s.where.element && !where.some((x) => x.includes(s.where.element))) where.push(`Élément concerné : ${s.where.element}`); } });
  const loc = S.source && S.source.loc ? [`Localisation du constat : ${S.source.loc}`] : [];
  const resume = !primary ? 'Aucun signe technique n’a été observé pendant l’analyse : ni appel en erreur, ni erreur de code, ni message. Le défaut vient probablement de l’affichage ou d’une règle métier (le comportement ne correspond pas à ce qui est attendu).'
    : `${ANA_CAT[cat].icon} ${primary.title}. ${primary.plain} ${primary.why ? 'Cause probable : ' + primary.why : ''}`;
  const verifs = [];
  if (primary) {
    if (cat === 'service' || cat === 'data') verifs.push('Rejouer le même appel (même chemin, mêmes champs) depuis un outil comme Postman sur le même environnement : le résultat est-il identique ?', 'Demander à l’équipe back les journaux du service autour de l’heure du bug (heure : ' + new Date(primary.ts).toLocaleTimeString('fr-FR') + ').', 'Vérifier le jeu de données de test utilisé (produit, compte, stock).');
    if (cat === 'front') verifs.push('Ouvrir la console du navigateur (F12) et recharger : l’erreur est-elle toujours là ?', 'Regarder le fichier et la ligne indiqués dans « Où ».');
    if (cat === 'net') verifs.push('Vérifier l’accès réseau / VPN et que le service répond depuis ce poste.', 'Si CORS : demander à l’équipe infra l’autorisation de cette origine sur le service.');
    if (cat === 'res') verifs.push('Ouvrir l’adresse du fichier directement dans un onglet : existe-t-elle ?', 'Vérifier la dernière mise en ligne (fichiers publiés, cache).');
    if (cat === 'ux' || cat === 'form') verifs.push('Comparer avec le comportement attendu (ticket, maquette).', 'Refaire l’action avec un autre navigateur / une page rechargée pour écarter un état resté bloqué.');
    if (cat === 'perf') verifs.push('Mesurer le temps de l’appel plusieurs fois : est-il toujours lent ?');
    verifs.push('Confirmer à la main : refaire le parcours et vérifier que le signe relevé apparaît à chaque fois.');
  } else verifs.push('Comparer le comportement observé avec l’attendu du ticket ou de la maquette.', 'Refaire le parcours en laissant l’observation active pendant tout le test (une erreur discrète peut apparaître).', 'Si possible, vérifier le contenu affiché avec une autre donnée de test.');
  const who = primary ? ANA_CAT[cat].who : ANA_CAT.none.who;
  const grav = !primary ? 'Mineure' : (primary.score >= 90 ? 'Majeure' : primary.score >= 60 ? 'Majeure' : 'Mineure');
  const titre = primary ? `${primary.title}${primary.where && primary.where.call ? ' — ' + primary.where.call : ''}` : 'Défaut sans signe technique observé';
  const pageHost = anaHost(S.url0 || '');
  const nets = all.filter((e) => e.k === 'net').map((e) => ({ rel: e.rel, m: e.m, path: anaPath(e.url), host: e.host || anaHost(e.url), st: e.st, ms: e.ms, err: e.err || '', empty: !!e.empty, ct: e.ct || '', bad: e.st === 0 || e.st >= 400 || !!e.badjson }));
  return {
    titre, cat, catLabel: ANA_CAT[cat].icon + ' ' + ANA_CAT[cat].label, level, grav, resume, who,
    chain, hyp, signals: ranked.map((s) => ({ third: !!s.third, count: s.count || 1, id: s.id, cat: s.cat, title: s.title, plain: s.plain, why: s.why, score: s.score, conf: s.conf, rel: s.rel, where: s.where || {} })),
    primary: primary ? { id: primary.id, title: primary.title, plain: primary.plain, why: primary.why, where: primary.where || {}, ts: primary.ts } : null,
    where: [...where, ...loc], verifs, steps, nets, timeline: anaDedupTimeline(all.filter((e) => e.k !== 'probe' && e.k !== 'load' && anaEventText(e))).slice(0, 160).map((e) => ({ rel: e.rel, k: e.k, text: anaEventText(e) + (e.__n > 1 ? ` (×${e.__n})` : ''), bad: (e.k === 'net' && (e.st === 0 || e.st >= 400)) || e.k === 'js' || e.k === 'rej' || e.k === 'res' || e.k === 'csp' || e.k === 'mark' })),
    api: apiAudit, otherDev: other, domain: anaRegDomain(anaHost(S.url0 || '')),
    netGroups: anaNetGroups(nets, pageHost), consoleGroups: anaConsoleGroups(all, pageHost),
    counts: { net: nets.length, netBad: nets.filter((n) => n.bad).length, js: all.filter((e) => e.k === 'js' || e.k === 'rej').length, clicks: all.filter((e) => e.k === 'click').length, events: all.length },
    durationMs: ((S.endedAt || Date.now()) - t0)
  };
}

/** Résumé à coller dans un ticket / un message (texte brut). */
function anaTicketText(S, D) {
  const L = [];
  L.push(`ANALYSE QA — ${D.titre}`);
  if (S.url0) L.push(`Page : ${S.url0}`);
  L.push(`Cause probable : ${D.catLabel} (confiance ${D.level})`, '', 'CE QUI S’EST PASSÉ');
  D.chain.forEach((c, i) => L.push(`${i + 1}. ${c.text}`));
  if (!D.chain.length) L.push(D.resume);
  L.push('', 'EXPLICATION', D.resume, '', 'OÙ'); (D.where.length ? D.where : ['—']).forEach((w) => L.push('- ' + w));
  L.push('', `À REGARDER EN PREMIER : ${D.who}`, '', 'POUR CONFIRMER'); D.verifs.forEach((v) => L.push('- ' + v));
  if (D.steps.length) { L.push('', 'ÉTAPES POUR REPRODUIRE'); D.steps.forEach((s, i) => L.push(`${i + 1}. ${s}`)); }
  const bad = D.nets.filter((n) => n.bad); if (bad.length) { L.push('', 'APPELS EN ÉCHEC'); bad.slice(0, 8).forEach((n) => L.push(`- ${n.m} ${n.path} → ${n.st === 0 ? 'aucune réponse' : n.st}${n.ms != null ? ' (' + n.ms + ' ms)' : ''}${n.err ? ' : ' + n.err.slice(0, 100) : ''}`)); }
  if (D.api && D.api.issues.length) { L.push('', 'INCOHÉRENCES D’API'); D.api.issues.filter((i) => !i.third).slice(0, 8).forEach((i) => L.push(`- [${i.sev}] ${i.title} — ${i.ep} : ${i.detail.slice(0, 160)}`)); }
  const fg = D.netGroups.filter((n) => n.bad && !n.third); if (fg.length) { L.push('', 'STATUTS EN ÉCHEC (lecture QA)'); fg.slice(0, 8).forEach((n) => L.push(`- ${n.m} ${n.path} → ${n.st === 0 ? 'aucune réponse' : n.st} (${n.qa}) ×${n.count} — origine probable : ${n.origin}`)); }
  const cg = D.consoleGroups.filter((c) => c.lvl !== 'warn'); if (cg.length) { L.push('', 'CONSOLE / BLOCAGES'); cg.slice(0, 8).forEach((c) => L.push(`- ${c.kind} ×${c.count} : ${c.msg.slice(0, 140)}${c.src ? ' [' + c.src + ']' : ''}`)); }
  L.push('', 'Constat = observé par l’outil ; cause = hypothèse à confirmer.');
  return L.join('\n');
}

/** Fiche d'analyse HTML autonome (aucun secret : événements déjà masqués ; couleurs lisibles en clair et en sombre). */
function anaMmss(ms) { const t = Math.max(0, Math.round(ms / 1000)); return String(Math.floor(t / 60)).padStart(2, '0') + ':' + String(t % 60).padStart(2, '0'); }
function anaHtml(S, D, shots, video) {
  const e = anaEsc, lvl = { Haute: '#15803d', Moyenne: '#b45309', Faible: '#b91c1c' }[D.level];
  const img = (k, l) => (shots && shots[k] ? `<figure><img src="${shots[k]}" alt="${e(l)}"><figcaption>${e(l)}</figcaption></figure>` : '');
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Analyse — ${e(D.titre)}</title><style>
:root{--bg:#f6f6f7;--card:#fff;--txt:#17191c;--mut:#4b5160;--bd:#d9dbe1;--ok:#15803d;--ko:#b91c1c;--wa:#92400e}
@media (prefers-color-scheme:dark){:root{--bg:#0f1115;--card:#171a21;--txt:#e8eaf0;--mut:#aab1be;--bd:#2f3542;--ok:#86efac;--ko:#fca5a5;--wa:#fcd34d}}
body{font:15px/1.5 system-ui,sans-serif;background:var(--bg);color:var(--txt);margin:0;padding:18px}main{max-width:980px;margin:auto}
section{background:var(--card);border:1px solid var(--bd);border-radius:12px;padding:12px 16px;margin:12px 0}h1{font-size:22px;margin:0 0 4px}h2{font-size:16px;margin:0 0 8px}
.meta{color:var(--mut);font-size:13px}.big{border:3px solid #0d9488;font-size:16px}table{border-collapse:collapse;width:100%;font-size:13px}th,td{border:1px solid var(--bd);padding:4px 7px;text-align:left;vertical-align:top}
.ko{color:var(--ko);font-weight:700}.ok{color:var(--ok)}code{background:rgba(127,127,127,.18);padding:0 4px;border-radius:4px;word-break:break-all}figure{display:inline-block;margin:4px;max-width:31%}img{max-width:100%;border:1px solid var(--bd);border-radius:6px}
.badge{display:inline-block;border-radius:999px;padding:1px 10px;font-weight:700;border:2px solid ${lvl}}li{margin:2px 0}</style></head><body><main>
<h1>🔬 ${e(D.titre)}</h1><div class="meta">Analyse du ${e(new Date().toLocaleString('fr-FR'))} · page <code>${e(S.url0 || '')}</code> · source : ${e((S.source && S.source.label) || '—')} · confiance <span class="badge">${e(D.level)}</span> · ${e(D.catLabel)}</div>
<section class="big"><h2>🧩 Synthèse</h2><p>${e(D.resume)}</p><p><b>👤 À regarder en premier :</b> ${e(D.who)}</p></section>
<section><h2>⛓ Ce qui s’est passé</h2><ol>${D.chain.length ? D.chain.map((c) => `<li><b>${{ action: '🖱 Action', cause: '🎯 Cause', effet: '💥 Conséquence', vu: '👁 Ce que voit la personne' }[c.role] || ''}</b> — ${e(c.text)}</li>`).join('') : '<li>Aucun enchaînement technique relevé.</li>'}</ol></section>
<section><h2>📍 Où</h2><ul>${(D.where.length ? D.where : ['Non localisé : aucun appel, script ou élément n’est ressorti.']).map((w) => `<li>${e(w)}</li>`).join('')}</ul></section>
<section><h2>🧪 À vérifier pour confirmer la cause</h2><ul>${D.verifs.map((v) => `<li>${e(v)}</li>`).join('')}</ul></section>
<section><h2>🧭 Autres hypothèses</h2><table><tr><th>Catégorie</th><th>Hypothèse</th><th>Confiance</th></tr>${D.hyp.map((h) => `<tr><td>${e(ANA_CAT[h.cat].icon + ' ' + ANA_CAT[h.cat].label)}</td><td><b>${e(h.title)}</b><br>${e(h.why)}</td><td>${e(h.level)}</td></tr>`).join('') || '<tr><td colspan="3">Aucune.</td></tr>'}</table></section>
${anaOtherDevBlock(D, e) ? `<section><h2>🧰 Autres modules DevTools (signalés car ils posent problème)</h2>${anaOtherDevBlock(D, e)}</section>` : ''}
<section><h2>🔎 API détectées et incohérences</h2>${anaApiHtml(D.api, e)}</section>
<section><h2>🛠 DevTools analysé : appels, console et sources</h2>${anaDevtoolsBlock(D, e)}</section>
<section><h2>🕒 Chronologie</h2><table><tr><th>+ s</th><th>Événement</th></tr>${D.timeline.map((t) => `<tr><td>${(t.rel / 1000).toFixed(1)}</td><td class="${t.bad ? 'ko' : ''}">${e(t.text)}</td></tr>`).join('') || '<tr><td colspan="2">Aucun événement.</td></tr>'}</table></section>
<section><h2>🔁 Étapes pour reproduire</h2><ol>${D.steps.map((s) => `<li>${e(s)}</li>`).join('')}</ol></section>
${(shots && (shots.before || shots.during || shots.after)) || video ? `<section><h2>📸 Preuves</h2>${(() => { const main = shots && (shots.during || shots.after || shots.before); const mk = shots && (shots.during ? 'Au moment du bug' : shots.after ? 'Après' : 'Avant'); return main ? `<h3 style="font-size:14px;margin:4px 0">Capture du bug constaté (${e(mk)})</h3><figure style="display:block;max-width:100%;margin:4px 0"><img src="${main}" alt="Capture du bug constaté"></figure>` : ''; })()}${shots && (shots.during || shots.after || shots.before) && [shots.before, shots.during, shots.after].filter(Boolean).length > 1 ? `<details><summary>Autres captures (avant / après)</summary>${img('before', 'Avant')}${shots.during ? img('after', 'Après') : ''}</details>` : ''}${video ? `<details><summary>🎥 Vidéo de la reproduction (facultative)</summary>${video.dataUrl ? `<video controls style="max-width:100%;border:1px solid var(--bd);border-radius:6px" src="${video.dataUrl}"></video>` : `<p class="meta">Vidéo trop lourde pour être incluse : fichier fourni à part <code>${e(video.name || 'reproduction.webm')}</code> (${e(video.mb || '?')} Mo).</p>`}<p class="meta">Moments clés (± 1 s) :</p><ul>${D.timeline.filter((t) => t.bad).slice(0, 12).map((t) => `<li><b>${anaMmss(t.rel)}</b> — ${e(t.text)}</li>`).join('') || '<li>Aucun événement en échec.</li>'}</ul></details>` : ''}</section>` : ''}
<p class="meta">Constat = ce que l’outil a observé ; cause = hypothèse à confirmer. Observation passive : aucune valeur saisie, aucun mot de passe, aucun en-tête ni cookie n’est conservé ; e-mails et jetons sont masqués.</p></main></body></html>`;
}
