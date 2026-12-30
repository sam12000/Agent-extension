// 🧭 Pages et frames à tester (module 🧪 Tickets de test) : détection → validation avant exécution → vérification à l'exécution.
//  1. epDetect(cases)      : pages (adresses du ticket, pages nommées) et frames (iframe, popin, modale…) ÉCRITES dans les cas. Rien n'est inventé.
//  2. epReview(cases)      : carte de validation avant exécution : pages/frames à cocher, conditions de test de chaque cas, onglet d'exécution + 📌 épingle.
//  3. epEnsure(t, chained) : au début de chaque cas, la page validée est-elle affichée ? sinon recherche dans les onglets, sinon l'utilisateur est invité à s'y placer.
// Lecture seule côté Jira ; aucune donnée de test n'est écrite ou inventée.

const EP_FRAME_RE = /\b(i-?frame|cadre|popin|pop-in|modale?|fen[êe]tre\s+modale|widget|module\s+de\s+paiement|pop-?up)\b/gi;
/** Pages nommées : [libellé, mots du texte, indice dans l'adresse ou le titre de l'onglet]. */
const EP_NAMED = [
  ['Accueil', /accueil|home\s*page/i, /^\/?$|accueil|home/i],
  ['Connexion', /connexion|se\s+connecter|login|identification/i, /connexion|login|signin|identif/i],
  ['Espace client', /espace\s+client|mon\s+compte|compte\s+client|profil/i, /compte|account|profil|espace/i],
  ['Recherche / résultats', /recherche|r[ée]sultats?|liste\s+produits?|cat[ée]gorie/i, /recherche|search|resultat|categor|liste/i],
  ['Fiche produit', /fiche\s+produit|page\s+produit|d[ée]tail\s+(?:du\s+)?produit/i, /produit|product|fiche|\/p\//i],
  ['Panier', /panier|cart|caddie/i, /panier|cart|caddie|basket/i],
  ['Retrait / créneau', /retrait|cr[ée]neau|drive|livraison/i, /retrait|creneau|drive|livraison|delivery|slot/i],
  ['Paiement', /paiement|payment|checkout|r[èe]glement/i, /paiement|payment|checkout|reglement/i],
  ['Confirmation / commande', /confirmation|historique\s+des\s+commandes|mes\s+commandes|commande/i, /commande|order|confirmation/i]
];
const EP_URL_RE = /https?:\/\/[^\s)>\]"'<,;]+/g;
const EP_REL_RE = /(?:^|[\s(«"'])(\/[a-z0-9][\w\-./]*(?:\?[^\s)»"']*)?)/gi;

const epNormUrl = (u) => { try { const x = new URL(u); x.hash = ''; return x.origin + x.pathname.replace(/\/+$/, '') + (x.search || ''); } catch (_) { return ''; } };
const epPathOf = (u) => { try { return new URL(u).pathname.replace(/\/+$/, '') || '/'; } catch (_) { return ''; } };
const epTextsOf = (c) => [c.title, c.preconditions, c.data, ...(c.steps || []).flatMap(s => [s.action, s.data, s.expected])].map(x => String(x || '')).filter(Boolean);

/**
 * Pages et frames à tester, d'après le texte des cas. Fonction pure (testable hors navigateur).
 * @returns {{pages: Array<{id,label,url,named,cases:string[],origin}>, frames: Array<{id,label,cases:string[],page:string}>}}
 */
function epDetect(cases) {
  const pages = [], frames = [];
  const addPage = (p, caseId) => {
    let f = p.url ? pages.find(x => x.url && epNormUrl(x.url) === epNormUrl(p.url)) : null;
    if (!f && p.url && p.named) f = pages.find(x => !x.url && x.named === p.named);
    if (!f && !p.url) f = pages.find(x => x.named === p.named);
    if (f) { if (p.url && !f.url) { f.url = p.url; f.origin = p.origin; } if (!f.cases.includes(caseId)) f.cases.push(caseId); return f; }
    f = { id: 'p' + (pages.length + 1), label: p.label, url: p.url || '', named: p.named || '', cases: [caseId], origin: p.origin };
    pages.push(f); return f;
  };
  for (const c of cases || []) {
    const texts = epTextsOf(c), order = [];
    let base = ''; try { base = c.startUrl ? new URL(c.startUrl).origin : ''; } catch (_) { base = ''; }
    const seen = [];
    if (c.startUrl) { const u = c.startUrl.replace(/[.,;]+$/, ''); seen.push({ url: u, origin: 'page de départ du ticket' }); }
    for (const t of texts) { for (const u of (t.match(EP_URL_RE) || [])) if (!/atlassian\.net/.test(u)) seen.push({ url: u.replace(/[.,;]+$/, ''), origin: 'adresse écrite dans le ticket' }); }
    if (!base) { const first = seen.find(s => /^https?:/.test(s.url)); if (first) { try { base = new URL(first.url).origin; } catch (_) { base = ''; } } }
    for (const t of texts) { let m; EP_REL_RE.lastIndex = 0; while ((m = EP_REL_RE.exec(t))) { const rel = m[1].replace(/[.,;:]+$/, ''); if (rel.length > 2 && !/^\/(ou|et)$/i.test(rel)) seen.push({ url: base ? base + rel : '', rel, origin: 'chemin écrit dans le ticket' }); } }
    for (const s of seen) {
      if (!s.url) continue;
      const named = EP_NAMED.find(n => n[2].test(epPathOf(s.url))); // pages dont l'adresse correspond à un nom connu
      const lab = (named ? named[0] + ' · ' : '') + (epPathOf(s.url) || s.url);
      order.push(addPage({ label: lab, url: s.url, named: named ? named[0] : '', origin: s.origin }, c.id).id);
    }
    // Pages nommées dans le texte : « page panier », « écran de paiement », « sur l'accueil »…
    for (const t of texts) for (const n of EP_NAMED) {
      const re = new RegExp('(?:page|[ée]cran|rubrique|onglet|sur\\s+(?:le|la|l[\'’]))\\s*(?:d[\'’]|de\\s+la\\s+|de\\s+l[\'’]|du\\s+|des\\s+|de\\s+)?(?:' + n[1].source + ')', 'i');
      if (re.test(t)) order.push(addPage({ label: n[0], url: '', named: n[0], origin: 'page citée dans les étapes' }, c.id).id);
    }
    // Frames : mention d'un iframe, d'une popin, d'une modale… (une par libellé)
    for (const t of texts) {
      let m; EP_FRAME_RE.lastIndex = 0;
      while ((m = EP_FRAME_RE.exec(t))) {
        const kind = m[1].toLowerCase().replace(/pop-in/, 'popin'), start = Math.max(0, m.index - 12), snip = t.slice(start, Math.min(t.length, m.index + m[0].length + 38)).replace(/\s+/g, ' ').trim();
        const lab = kind + ' — « ' + snip + ' »';
        let f = frames.find(x => x.label === lab); if (!f) { f = { id: 'f' + (frames.length + 1), label: lab, cases: [], page: order[0] || '' }; frames.push(f); }
        if (!f.cases.includes(c.id)) f.cases.push(c.id);
      }
    }
    c.__epOrder = [...new Set(order)];
  }
  return { pages, frames };
}

/** Conditions de test d'un cas, telles qu'écrites (jamais complétées par une valeur inventée). */
function epConditions(c) {
  const T = epTextsOf(c).join(' ');
  const acct = /compte|identifiant|connect[ée]|login|mot de passe|e-?mail/i.test(T);
  return [
    ['Page de départ', c.startUrl || ''],
    ['Préconditions', c.preconditions || ''],
    ['Données de test', [c.data, ...(c.steps || []).map(s => s.data)].filter(Boolean).join(' · ')],
    ['Compte', acct ? 'un compte ou une connexion est évoqué dans les étapes (compte de test de l’Agent / TEST_EMAIL)' : ''],
    ['Étapes', (c.steps || []).length + ' étape(s), ' + (c.steps || []).filter(s => s.expected).length + ' avec résultat attendu'],
    ['Preuves', c.proof === false ? 'non' : 'capture à chaque étape']
  ];
}

/** Une page détectée correspond-elle à cet onglet (adresse puis, pour une page nommée, titre) ? */
function epTabMatches(pg, tab) {
  const u = (tab && tab.url) || '', title = (tab && tab.title) || '';
  if (!/^(https?|file):/i.test(u)) return false;
  if (pg.url) {
    const a = epPathOf(pg.url), b = epPathOf(u);
    let sameHost = true; try { sameHost = new URL(pg.url).host === new URL(u).host; } catch (_) { sameHost = true; }
    return sameHost && a === b;
  }
  const n = EP_NAMED.find(x => x[0] === pg.named); if (!n) return false;
  return n[2].test(epPathOf(u)) || n[1].test(title);
}

/** Boîte de question à plusieurs boutons (confirm() natif non fiable dans un panneau latéral). */
function epAsk(text, buttons) {
  return new Promise((resolve) => {
    const wrap = document.createElement('div'); wrap.className = 'qa-dlg'; wrap.setAttribute('role', 'dialog'); wrap.setAttribute('aria-modal', 'true');
    const box = document.createElement('div'); const p = document.createElement('p'); p.textContent = text; box.appendChild(p);
    const acts = document.createElement('div'); acts.className = 'qa-dlg-acts'; acts.style.flexWrap = 'wrap';
    buttons.forEach((b, i) => { const x = document.createElement('button'); x.type = 'button'; x.textContent = b.label; if (i === buttons.length - 1 && b.primary !== false) x.className = 'ok'; x.onclick = () => { wrap.remove(); resolve(b.key); }; acts.appendChild(x); });
    box.appendChild(acts); wrap.appendChild(box); document.body.appendChild(wrap);
  });
}

async function epOn() { try { const { jiraPageReview } = await chrome.storage.local.get('jiraPageReview'); return jiraPageReview !== false; } catch (_) { return true; } }

/** Onglets http(s) ouverts (fenêtre courante en premier), avec leur état par rapport à une page. */
async function epTabs() {
  let tabs = []; try { tabs = await chrome.tabs.query({}); } catch (_) { tabs = []; }
  let cur = null; try { cur = await getTab(); } catch (_) { cur = null; }
  return tabs.filter(t => /^(https?|file):/i.test(t.url || '')).sort((a, b) => (b.id === (cur && cur.id)) - (a.id === (cur && cur.id)) || (b.active - a.active));
}

/**
 * Carte de validation avant exécution. Résout { cases, tabId, pinned } ou null (annulé).
 * Pages décochées : leurs cas propres sont retirés ; les autres cas gardent seulement les pages cochées.
 */
async function epReview(cases) {
  const det = epDetect(cases), tabs = await epTabs();
  let cur = null; try { cur = await getTab(); } catch (_) { cur = tabs[0] || null; }
  const statusOf = (pg) => { const here = cur && epTabMatches(pg, cur) ? cur : null; const other = tabs.find(t => (!cur || t.id !== cur.id) && epTabMatches(pg, t)); return here ? '🟢 affichée dans l’onglet d’exécution' : other ? '🟡 ouverte dans un autre onglet (« ' + String(other.title || other.url).slice(0, 30) + ' »)' : '🔴 non trouvée dans les onglets ouverts'; };
  const caseName = (id) => { const c = cases.find(x => x.id === id); return c ? esc(id) : esc(id); };
  const pageRows = det.pages.map(pg => `<label style="display:flex;gap:6px;align-items:flex-start;margin:3px 0;font-weight:400"><input type="checkbox" data-ep="page" data-id="${pg.id}" checked style="width:auto;margin-top:3px"><span style="flex:1"><b>${esc(pg.label)}</b> <span class="meta">· ${esc(pg.origin)} · cas ${pg.cases.map(caseName).join(', ')}</span><br><span class="meta" data-ep="st" data-id="${pg.id}">${statusOf(pg)}</span>${pg.url ? '' : `<br><input data-ep="url" data-id="${pg.id}" placeholder="Adresse de cette page (facultatif : https://…)" style="font-size:12px">`}</span>${pg.url ? `<button type="button" class="lnk" data-ep="open" data-id="${pg.id}" title="Ouvre cette page dans l’onglet d’exécution">↗ Ouvrir</button>` : ''}</label>`).join('');
  const frameRows = det.frames.map(f => `<label style="display:flex;gap:6px;margin:3px 0;font-weight:400"><input type="checkbox" data-ep="frame" data-id="${f.id}" checked style="width:auto"><span><b>🖼 ${esc(f.label)}</b> <span class="meta">· cas ${f.cases.map(caseName).join(', ')}${f.page ? ' · dans « ' + esc((det.pages.find(p => p.id === f.page) || {}).label || '') + ' »' : ''}</span></span></label>`).join('');
  const condRows = cases.map(c => `<details style="margin:3px 0"><summary><label style="font-weight:400"><input type="checkbox" data-ep="case" data-cid="${esc(c.id)}" checked style="width:auto"> <b>${esc(c.id)}</b> ${esc(String(c.title || '').slice(0, 80))}</label></summary><table class="ihm" style="font-size:12px;width:100%;margin:3px 0"><tbody>${epConditions(c).map(([k, v]) => `<tr><th style="text-align:left;width:32%">${esc(k)}</th><td>${v ? esc(v) : '<span class="meta">— non précisé dans le ticket</span>'}</td></tr>`).join('')}</tbody></table></details>`).join('');
  const tabOpts = tabs.map(t => `<option value="${t.id}" ${cur && t.id === cur.id ? 'selected' : ''}>${esc(String(t.title || '').slice(0, 40))} — ${esc((() => { try { return new URL(t.url).host; } catch (_) { return t.url; } })())}</option>`).join('');
  const card = add('plan card-in', `<h3>🧭 Pages, frames et conditions de test — à valider avant l’exécution</h3>
    <div class="meta">Lu dans les cas : <b>rien n’est inventé</b>. Décoche une page ou un cas à ne pas tester. À chaque cas, l’agent vérifie que la page est bien affichée ; sinon il la cherche dans tes onglets ou te demande de t’y placer.</div>
    <fieldset data-blk-key="ep-pages" style="border:1px solid var(--bd);border-radius:8px;margin:6px 0;padding:6px 10px"><legend><b>📄 Pages à tester (${det.pages.length})</b></legend>${pageRows || '<div class="meta">Aucune page citée dans les cas (ni adresse, ni « page panier »…). L’agent partira de la page de départ du cas ou de l’accueil de l’environnement.</div>'}</fieldset>
    <fieldset style="border:1px solid var(--bd);border-radius:8px;margin:6px 0;padding:6px 10px"><legend><b>🖼 Frames, popins et modales (${det.frames.length})</b></legend>${frameRows || '<div class="meta">Aucun iframe, popin ou modale cité dans les cas.</div>'}</fieldset>
    <fieldset style="border:1px solid var(--bd);border-radius:8px;margin:6px 0;padding:6px 10px"><legend><b>📋 Conditions de test (${cases.length} cas)</b></legend>${condRows}</fieldset>
    <fieldset style="border:1px solid var(--bd);border-radius:8px;margin:6px 0;padding:6px 10px"><legend><b>📌 Onglet d’exécution</b></legend>
      <label>Onglet sur lequel jouer<select data-ep="tab">${tabOpts || '<option value="">(aucun onglet de site ouvert)</option>'}</select></label>
      <label style="display:flex;gap:6px;align-items:center;font-weight:400"><input type="checkbox" data-ep="pin" checked style="width:auto"> 📌 Épingler cet onglet pendant l’exécution (l’agent ne le perd pas, même si tu changes d’onglet)</label></fieldset>
    <div class="acts"><button class="primary" data-ep="go">▶ Valider et exécuter</button><button data-ep="no">✕ Annuler</button></div><div class="meta" data-ep="msg"></div>`, true);
  const q = (k, id) => card.querySelector(`[data-ep=${k}]${id ? `[data-id=${id}]` : ''}`);
  const tabSel = () => { const v = +card.querySelector('[data-ep=tab]').value; return tabs.find(t => t.id === v) || cur; };
  const refreshStatus = async () => { const t = tabSel(); cur = t ? await chrome.tabs.get(t.id).catch(() => t) : cur; det.pages.forEach(pg => { const el = q('st', pg.id); if (el) el.textContent = statusOf(pg); }); };
  card.querySelector('[data-ep=tab]').onchange = refreshStatus;
  return await new Promise((resolve) => {
    card.addEventListener('click', async (e) => {
      const b = e.target.closest('button[data-ep]'); if (!b) return;
      if (b.dataset.ep === 'open') { e.preventDefault(); const pg = det.pages.find(p => p.id === b.dataset.id), t = tabSel(); if (!pg || !t) return; try { if (typeof isAllowedUrl === 'function' && !(await isAllowedUrl(pg.url))) { card.querySelector('[data-ep=msg]').textContent = '⛔ Domaine hors périmètre (Options → Périmètre).'; return; } await chrome.tabs.update(t.id, { url: pg.url, active: true }); await new Promise(r => setTimeout(r, 1500)); await refreshStatus(); } catch (err) { card.querySelector('[data-ep=msg]').textContent = '❌ ' + err.message; } return; }
      if (b.dataset.ep === 'no') { card.querySelectorAll('button').forEach(x => { x.disabled = true; }); resolve(null); return; }
      if (b.dataset.ep !== 'go') return;
      const keepP = new Set([...card.querySelectorAll('[data-ep=page]:checked')].map(c => c.dataset.id)), keepC = new Set([...card.querySelectorAll('[data-ep=case]:checked')].map(c => c.dataset.cid));
      const keepF = new Set([...card.querySelectorAll('[data-ep=frame]:checked')].map(c => c.dataset.id));
      card.querySelectorAll('[data-ep=url]').forEach(i => { const pg = det.pages.find(p => p.id === i.dataset.id), v = i.value.trim(); if (pg && /^https?:\/\//i.test(v)) pg.url = v; });
      const out = [];
      for (const c of cases) {
        if (!keepC.has(c.id)) continue;
        const mine = det.pages.filter(p => p.cases.includes(c.id));
        if (mine.length && !mine.some(p => keepP.has(p.id))) continue; // toutes ses pages sont décochées : cas non joué
        const order = (c.__epOrder || []).map(id => det.pages.find(p => p.id === id)).filter(p => p && keepP.has(p.id));
        c.pages = order.map(p => ({ label: p.label, url: p.url, named: p.named }));
        c.frames = det.frames.filter(f => f.cases.includes(c.id) && keepF.has(f.id)).map(f => f.label);
        delete c.__epOrder;
        out.push(c);
      }
      if (!out.length) { card.querySelector('[data-ep=msg]').textContent = '⚠ Aucun cas à exécuter : coche au moins une page et un cas.'; return; }
      const t = tabSel(); let pinned = false;
      if (t && card.querySelector('[data-ep=pin]').checked && typeof pinSet === 'function') { try { await pinSet(t); pinned = true; } catch (_) { /* épingle impossible : l'exécution reste liée à l'onglet */ } }
      card.querySelectorAll('button').forEach(x => { x.disabled = true; });
      resolve({ cases: out, tabId: t ? t.id : null, pinned });
    });
  });
}

/**
 * Début de cas : la première page validée est-elle affichée ? Sinon recherche dans les onglets, sinon demande à l'utilisateur.
 * @returns {Promise<null|{tab:object, url:string}|{skip:true, reason:string}>} null = rien à vérifier.
 */
async function epEnsure(t, chained, autoStart) {
  const pg = t && t.pages && t.pages[0]; if (!pg || chained || autoStart) return null; // adresse de départ connue : l'agent ouvre lui-même la page
  const tabNow = async () => { try { return await getTab(); } catch (_) { return null; } };
  for (let attempt = 0; attempt < 3; attempt++) {
    const tab = await tabNow();
    if (tab && epTabMatches(pg, tab)) { await epFramesNote(t, tab); return { tab, url: tab.url, how: 'ici' }; }
    const tabs = await epTabs();
    const f = tabs.find(x => (!tab || x.id !== tab.id) && epTabMatches(pg, x));
    if (f) {
      add('sys', `🔎 ${t.id} : la page « ${esc(pg.label)} » n’était pas dans l’onglet d’exécution ; trouvée dans l’onglet « ${esc(String(f.title || f.url).slice(0, 40))} », l’exécution y continue.`);
      if (typeof runTabId !== 'undefined') runTabId = f.id;
      await epFramesNote(t, f); return { tab: f, url: f.url, how: 'trouvée' };
    }
    const btns = [{ key: 'skip', label: '⏭ Passer ce cas' }];
    if (pg.url) btns.push({ key: 'open', label: '↗ Ouvrir la page pour moi' });
    btns.push({ key: 'here', label: '✔ Je suis sur la page' });
    const ans = await epAsk(`${t.id} : la page « ${pg.label} » n’est pas affichée${tab ? ' (onglet d’exécution : ' + (() => { try { const u = new URL(tab.url); return u.host + u.pathname; } catch (_) { return tab.url; } })() + ')' : ''}.\n\nPlace-toi sur cette page (dans l’onglet d’exécution ou dans un autre onglet), puis clique « Je suis sur la page »${pg.url ? ', ou laisse l’agent l’ouvrir' : ''}.`, btns);
    if (ans === 'skip') return { skip: true, reason: `page « ${pg.label} » non affichée : cas passé à ta demande` };
    if (ans === 'open' && tab) { try { if (typeof isAllowedUrl === 'function' && !(await isAllowedUrl(pg.url))) { add('err', '⛔ Domaine hors périmètre : ouvre la page toi-même.'); continue; } await chrome.tabs.update(tab.id, { url: pg.url }); if (typeof waitReady === 'function') await waitReady(tab.id); } catch (e) { add('err', '❌ ' + e.message); } }
    else if (ans === 'here') { // la testeuse est peut-être sur un autre onglet : on regarde aussi l'onglet actif de la fenêtre
      try { const [act] = await chrome.tabs.query({ active: true, lastFocusedWindow: true }); if (act && epTabMatches(pg, act) && typeof runTabId !== 'undefined') { runTabId = act.id; } } catch (_) { /* pas d'onglet actif */ }
    }
  }
  return { skip: true, reason: `page « ${pg.label} » introuvable après 3 tentatives` };
}
/** Information (non bloquante) : frames du ticket présents ou non dans la page. */
async function epFramesNote(t, tab) {
  if (!t.frames || !t.frames.length) return;
  try {
    const fr = (await chrome.webNavigation.getAllFrames({ tabId: tab.id })) || [];
    const subs = fr.filter(f => f.frameId !== 0 && /^https?:/i.test(f.url || ''));
    add('sys', `🖼 ${t.id} : ${t.frames.length} frame(s)/popin(s) citée(s) dans le cas ; la page contient ${subs.length} iframe(s)${subs.length ? ' (' + [...new Set(subs.map(f => { try { return new URL(f.url).host; } catch (_) { return f.url; } }))].slice(0, 4).join(', ') + ')' : ''}. Les popins et modales apparaissent pendant l’exécution.`);
  } catch (_) { /* frames illisibles */ }
}

/** Bloc de la carte 🧪 : réglage de la validation avant exécution. */
function epMount(card) {
  const box = document.createElement('fieldset');
  box.style.cssText = 'border:1px solid var(--bd);border-radius:8px;padding:6px 10px;margin:8px 0';
  box.innerHTML = `<legend><b>④ 🧭 Pages à tester</b></legend>
    <div class="meta">Avant l’exécution, l’outil détecte les <b>pages et frames</b> écrits dans les cas, te les montre avec les <b>conditions de test</b>, puis vérifie à chaque cas que la page est affichée (sinon il la cherche ou te demande de t’y placer). Tu peux aussi <b>📌 épingler</b> l’onglet d’exécution.</div>
    <label style="display:block;margin:4px 0"><input type="checkbox" data-ep="on" checked> 🧭 Valider les pages, frames et conditions avant chaque exécution</label>`;
  const msgEl = card.querySelector('[data-jx=slot]') || card.querySelector('[data-jx=msg]'); msgEl.parentNode.insertBefore(box, msgEl);
  const c = box.querySelector('[data-ep=on]');
  epOn().then(v => { c.checked = v; });
  c.onchange = () => chrome.storage.local.set({ jiraPageReview: c.checked });
}
