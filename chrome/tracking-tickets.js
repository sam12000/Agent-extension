/* 🏷 Tracking → tickets de la squad sélectionnée, sprint en cours (lecture seule Jira). Filtre réservé au module Tracking :
   les autres recherches Jira (🔎 Jira, Ticket → cas, QA-ALM) ne sont pas concernées.
   - Liste : tickets tagués tracking de la squad active (JQL de l'agent) ET du sprint ouvert.
   - Ajout manuel d'un ticket (clé ou lien), mémorisé par squad ; son appartenance squad / sprint est vérifiée et affichée.
   - « Quoi tester » : événements attendus extraits du ticket (déterministe, aucun appel IA, aucune valeur inventée),
     comparés aux événements capturés par le débogueur, avec un tableau de résultats (OK / Écart / Absent). */

const TRK_GA4_EVENTS = ['page_view', 'view_item', 'view_item_list', 'select_item', 'add_to_cart', 'remove_from_cart', 'view_cart',
  'begin_checkout', 'add_shipping_info', 'add_payment_info', 'purchase', 'refund', 'login', 'sign_up', 'search', 'view_search_results',
  'select_promotion', 'view_promotion', 'add_to_wishlist', 'select_content', 'generate_lead', 'share', 'scroll', 'click', 'form_submit', 'form_start'];

/** JQL des tickets tracking de la squad active, limitée au sprint ouvert. Fonction pure (testable). */
function trkSquadJql(agent, cfg) {
  const labels = (cfg && cfg.labels && cfg.labels.length ? cfg.labels : TRK_DEFAULTS.labels).map(l => '"' + String(l).replace(/"/g, '') + '"');
  const base = `labels in (${labels.join(', ')}) AND sprint in openSprints()`;
  const order = ' ORDER BY updated DESC';
  if (!agent || agent.kind === 'orchestrator') return { jql: base + order, squadJql: '', scope: 'all', label: 'toutes les squads (orchestrateur)' };
  const sq = String(agent.jiraJql || '').trim().replace(/\s+ORDER BY[\s\S]*$/i, '');
  if (!sq) return { jql: null, squadJql: '', scope: 'missing', label: (agent.icon || '') + ' ' + agent.name };
  return { jql: '(' + sq + ') AND (' + base + ')' + order, squadJql: sq, scope: 'squad', label: (agent.icon || '') + ' ' + agent.name };
}

/** Clé Jira depuis une saisie (clé ou lien). */
function trkKeyOf(text) {
  const r = extractJiraRefs(String(text || ''));
  return r.keys[0] || '';
}

/** Événements attendus lus dans le texte du ticket : uniquement ce qui y est écrit (nom d'événement, traceur et clé=valeur de la même ligne). */
function trkExpectedFromText(text) {
  const out = [], seen = new Set();
  const lines = String(text || '').split(/\r?\n|(?<=\.)\s+(?=[A-ZÉ])/).map(l => l.trim()).filter(Boolean);
  const NAMED = [
    /["']?event["']?\s*[:=]\s*["'`]?([A-Za-z][\w.-]{2,60})/i,
    /[ée]v[ée]nement\s*(?:GA4|GTM|dataLayer|Meta|TikTok)?\s*[:«"'`]?\s*[«"'`]?\s*([a-z][a-z0-9]*(?:_[a-z0-9]+)+|[a-z][A-Za-z0-9]{2,40})/i,
    /`([a-z][a-z0-9]*(?:_[a-z0-9]+)+)`/
  ];
  for (const line of lines) {
    const names = new Set();
    for (const re of NAMED) { const m = line.match(re); if (m && !/^(est|doit|sera|attendu|du|de|le|la|les|sur)$/i.test(m[1])) names.add(m[1]); }
    TRK_GA4_EVENTS.forEach(e => { if (new RegExp('(^|[^\\w])' + e + '([^\\w]|$)').test(line)) names.add(e); });
    if (!names.size) continue;
    let vendor = '';
    for (const [re, n] of TRK_ALIAS) if (re.test(line)) { vendor = n; break; }
    const params = {};
    (line.match(/\b([a-z][\w.]{1,40})\s*=\s*("[^"]*"|'[^']*'|[^\s,;|)]+)/gi) || []).forEach(kv => {
      const m = kv.match(/^([^=]+?)\s*=\s*(.*)$/); if (!m) return;
      const k = m[1].trim(), v = m[2].trim().replace(/^["']|["']$/g, '');
      if (k.toLowerCase() !== 'event' && !names.has(v)) params[k] = v;
    });
    names.forEach(ev => {
      const id = (vendor + '|' + ev).toLowerCase(); if (seen.has(id)) return; seen.add(id);
      out.push({ vendor, event: ev, params, source: line.slice(0, 200) });
    });
  }
  // Blocs JSON du ticket (dataLayer.push({ event, ecommerce: {…} }) sur plusieurs lignes) : événement et paramètres écrits
  if (typeof ticketJsonEvents === 'function') ticketJsonEvents(text).forEach(j => {
    const ex = out.find(o => o.event.toLowerCase() === j.event.toLowerCase());
    if (ex) { Object.entries(j.params).forEach(([k, v]) => { if (!(k in ex.params)) ex.params[k] = v; }); return; }
    const id = ('|' + j.event).toLowerCase(); if (seen.has(id)) return; seen.add(id);
    out.push({ vendor: /dataLayer/i.test(j.source) || /dataLayer/i.test(text) ? 'Google Tag Manager' : '', event: j.event, params: j.params, source: j.source });
  });
  return out.slice(0, 40);
}

/** Texte utile d'un ticket (description, critères, commentaires). */
function trkStoryText(s) {
  return [s.summary, s.description, ...(s.acceptance || []).map(a => a.text), ...(s.comments || [])].filter(Boolean).join('\n');
}

/** Lignes du tableau « quoi tester » avec le résultat de la comparaison (si une capture existe). */
function trkResultRows(plan, evts) {
  if (!evts || !evts.length) return plan.map(p => ({ ...p, statut: 'À vérifier', detail: 'Démarre la capture puis déclenche le parcours' }));
  const r = trkCompare(plan, evts, { all: true }); // ciblé : traceurs cochés du ciblé, indépendants de l'exploratoire
  return plan.map(p => {
    if (p.vendor && !trkTgVendOk(p.vendor)) return trkUntestedRow(p);
    const f = r.found.find(x => x.p === p);
    if (!f) return { ...p, statut: 'Absent', detail: 'Aucun envoi « ' + p.event + ' » capturé' + (p.vendor ? ' pour ' + p.vendor : '') };
    if (f.diffs.length) return { ...p, statut: 'Écart', detail: f.diffs.map(d => d.k + ' : attendu « ' + d.v + ' », reçu « ' + d.got + ' »').join(' · ') };
    return { ...p, statut: 'OK', detail: 'Capturé via ' + f.e.vendor + (Object.keys(p.params).length ? ', paramètres conformes' : '') };
  });
}
function trkResultSummary(rows) {
  const n = (s) => rows.filter(r => r.statut === s).length;
  // « Non testé » (traceur décoché dans le ciblé) : hors du total, compté à part
  return { total: rows.length - n('Non testé'), ok: n('OK'), ecart: n('Écart'), absent: n('Absent'), todo: n('À vérifier') + n('Non exécuté'), untested: n('Non testé') };
}
function trkVerdict(s) {
  if (!s || !s.total) return { txt: '—', color: '#6b6b6b' };
  if (s.todo === s.total) return { txt: 'À vérifier', color: '#6b6b6b' };
  if (s.absent || s.ecart) return { txt: 'KO · ' + s.ok + '/' + s.total + ' OK', color: '#e31e24' };
  return { txt: 'OK · ' + s.ok + '/' + s.total, color: '#15803d' };
}

const TRK_TH = (xs) => '<tr>' + xs.map(x => '<th style="text-align:left;padding:4px 6px;border-bottom:2px solid #ccc">' + x + '</th>').join('') + '</tr>';
const TRK_TD = (x, extra) => '<td style="padding:4px 6px;border-bottom:1px solid #eee;vertical-align:top' + (extra ? ';' + extra : '') + '">' + x + '</td>';
const TRK_ST = { OK: '#15803d', 'Écart': '#d97706', Absent: '#e31e24', 'À vérifier': '#6b6b6b', 'Non exécuté': '#6b6b6b', 'Non testé': '#94a3b8' };

/** Tableau « quoi tester / résultat » (HTML). */
function trkTestTableHtml(rows) {
  const s = trkResultSummary(rows);
  const body = rows.map((r, i) => '<tr>' + TRK_TD(String(i + 1)) + TRK_TD(trkEsc(r.vendor || 'Tout traceur')) + TRK_TD('<b>' + trkEsc(r.event) + '</b>') +
    TRK_TD(Object.entries(r.params).map(([k, v]) => trkEsc(k) + '=' + trkEsc(v)).join('<br>') || '—') +
    TRK_TD('<b style="color:' + (TRK_ST[r.statut] || '#6b6b6b') + '">' + trkEsc(r.statut) + '</b>', 'white-space:nowrap') +
    TRK_TD(trkEsc(r.detail) + (r.proof && r.proof.raw && typeof trkHitHtml === 'function' ? trkHitHtml(r.proof.raw, { hl: new Set(Object.keys(r.params || {})) }) : '')) + TRK_TD('<span class="meta">' + trkEsc(r.source || '') + '</span>') + '</tr>').join('');
  return '<div class="meta">✅ ' + s.ok + ' OK · 🟠 ' + s.ecart + ' écart(s) · ❌ ' + s.absent + ' absent(s) · ⏳ ' + s.todo + ' à vérifier' + (s.untested ? ' · ⚪ ' + s.untested + ' non testé(s) (traceur décoché)' : '') + ' — ' + s.total + ' contrôle(s)</div>' +
    '<table style="width:100%;border-collapse:collapse;font-size:12px;margin:6px 0">' + TRK_TH(['#', 'Traceur', 'Événement attendu', 'Paramètres attendus', 'Résultat', 'Détail', 'Source dans le ticket']) + body + '</table>';
}

// ---------- Stockage (ajouts manuels par squad, derniers résultats par ticket) ----------
async function trkStore(key, fallback) { try { const o = await chrome.storage.local.get(key); return o[key] || fallback; } catch (_) { return fallback; } }
async function trkSet(obj) { try { await chrome.storage.local.set(obj); } catch (_) { /* stockage indisponible */ } }
const trkSquadKey = (agent) => (agent && agent.kind !== 'orchestrator' ? agent.id : '_all');

/** Appartenance d'un ticket à la squad et au sprint ouvert (deux lectures JQL). */
async function trkMembership(key, sel) {
  const q = async (jql) => { try { const r = await jiraGet('/rest/api/3/search/jql', { jql, fields: 'summary', maxResults: 1 }); return (r.issues || []).length > 0; } catch (_) { return null; } };
  const k = 'key = ' + jqlStr(key);
  return { squad: sel.squadJql ? await q(k + ' AND (' + sel.squadJql + ')') : null, sprint: await q(k + ' AND sprint in openSprints()') };
}

// ---------- Carte « Tickets tracking » ----------
async function trackingTickets(opts = {}) {
  const cfg = await getTrackingConfig();
  const jc = await getJiraConfig();
  if (!jc.site) { add('err', 'Configure ton site Jira (Options → Jira) pour lire les tickets tagués tracking.'); return; }
  const agent = await getActiveAgent();
  const sel = trkSquadJql(agent, cfg);
  const skey = trkSquadKey(agent);
  const el = add('bot', `<b>🎫 Tickets tracking — ${trkEsc(sel.label)} · sprint en cours</b>
    <div class="meta" data-tt="jql"></div>
    <div class="acts" style="align-items:center"><input data-tt="key" placeholder="Ajouter un ticket : clé (ECOM-123) ou lien Jira" style="flex:1;min-width:160px;font-size:12px"><button data-tt="add">➕ Ajouter</button><button data-tt="refresh">↻ Actualiser</button><button data-tt="csv">⬇ CSV</button></div>
    <div data-tt="list" style="margin-top:6px"><div class="meta">Lecture de Jira (lecture seule)…</div></div>`, true);
  const $t = (n) => el.querySelector('[data-tt=' + n + ']');
  let rows = [];

  const render = async () => {
    const results = await trkStore('trkTicketResults', {});
    const body = rows.map((r, i) => {
      const res = results[r.key]; const v = trkVerdict(res && res.summary);
      const per = r.origin === 'jira' ? '✅ squad · sprint' : [r.inSquad === false ? '⚠ hors squad' : r.inSquad ? '✅ squad' : '', r.inSprint === false ? '⚠ hors sprint' : r.inSprint ? '✅ sprint' : ''].filter(Boolean).join(' · ') || '—';
      return '<tr>' + TRK_TD('<a href="' + trkEsc(r.url) + '" target="_blank"><b>' + trkEsc(r.key) + '</b></a>') + TRK_TD(trkEsc(r.summary)) + TRK_TD(trkEsc(r.status || '—'), 'white-space:nowrap') +
        TRK_TD(r.origin === 'jira' ? 'Tag tracking' : 'Ajouté') + TRK_TD(per) +
        TRK_TD('<b style="color:' + v.color + '">' + trkEsc(v.txt) + '</b>' + (res && res.decision ? '<div>' + (res.decision.type === 'validé' ? '✅ validé (PV)' : '🐞 bug créé') + '</div>' : '') + (res ? '<div class="meta">' + trkEsc(new Date(res.at).toLocaleString((self.qaLoc ? self.qaLoc() : 'fr-FR'))) + '</div>' : ''), 'white-space:nowrap') +
        TRK_TD('<button data-tt-run="' + i + '" class="lnk" title="L’agent tracking joue le ticket sur la page et vérifie chaque envoi attendu">▶ Exécuter</button> <button data-tt-what="' + i + '" class="lnk" title="Afficher les contrôles à faire et leur résultat">🧪 Quoi tester</button> <button data-tt-chat="' + i + '" class="lnk" title="Envoyer au chat pour concevoir le cas de tracking">💬</button>' +
          (r.origin === 'manual' ? ' <button data-tt-del="' + i + '" class="lnk" title="Retirer ce ticket ajouté">✕</button>' : ''), 'white-space:nowrap') + '</tr>';
    }).join('');
    $t('list').innerHTML = rows.length
      ? '<table style="width:100%;border-collapse:collapse;font-size:12px">' + TRK_TH(['Ticket', 'Résumé', 'Statut', 'Origine', 'Périmètre', 'Résultat', 'Actions']) + body + '</table>'
      : '<div class="meta">Aucun ticket tracking pour cette squad dans le sprint en cours. Ajoute un ticket ci-dessus si besoin.</div>';
    el.querySelectorAll('[data-tt-what]').forEach(b => b.addEventListener('click', () => trkTestTicket(rows[+b.dataset.ttWhat], render)));
    el.querySelectorAll('[data-tt-run]').forEach(b => b.addEventListener('click', async () => { b.disabled = true; try { await trkRunTicket(rows[+b.dataset.ttRun], render); } finally { b.disabled = false; } }));
    el.querySelectorAll('[data-tt-chat]').forEach(b => b.addEventListener('click', () => {
      const k = rows[+b.dataset.ttChat].key;
      $('input').value = k + ' — cas de tracking : vérifie les événements dataLayer, les traceurs et le consentement décrits dans ce ticket.'; $('send').click();
    }));
    el.querySelectorAll('[data-tt-del]').forEach(b => b.addEventListener('click', async () => {
      const k = rows[+b.dataset.ttDel].key;
      const man = await trkStore('trkManualTickets', {}); man[skey] = (man[skey] || []).filter(x => x !== k); await trkSet({ trkManualTickets: man });
      rows = rows.filter(r => r.key !== k); render();
    }));
  };

  const load = async () => {
    rows = [];
    const site = jiraBase(jc.site);
    if (sel.scope === 'missing') {
      $t('jql').innerHTML = '⚠ La squad <b>' + trkEsc(sel.label) + '</b> n’a pas de filtre Jira (⚙ Agents → « JQL Jira de la squad ») : impossible de garantir que les tickets lui appartiennent. Seuls les tickets ajoutés à la main sont listés.';
    } else {
      $t('jql').textContent = 'JQL : ' + sel.jql;
      try {
        const r = await jiraGet('/rest/api/3/search/jql', { jql: sel.jql, fields: SEARCH_FIELDS, maxResults: 50 });
        (r.issues || []).forEach(i => rows.push({ ...issueRow(i), url: site + '/browse/' + i.key, origin: 'jira', inSquad: true, inSprint: true }));
      } catch (e) { $t('jql').textContent += ' — ❌ ' + e.message; }
    }
    const man = (await trkStore('trkManualTickets', {}))[skey] || [];
    for (const k of man) {
      if (rows.some(r => r.key === k)) continue;
      try {
        const i = await jiraGet('/rest/api/3/issue/' + k, { fields: SEARCH_FIELDS });
        const m = await trkMembership(k, sel);
        rows.push({ ...issueRow(i), url: site + '/browse/' + k, origin: 'manual', inSquad: m.squad, inSprint: m.sprint });
      } catch (e) { rows.push({ key: k, summary: '(lecture impossible : ' + e.message + ')', status: '', url: site + '/browse/' + k, origin: 'manual' }); }
    }
    render();
  };

  $t('add').addEventListener('click', async () => {
    const k = trkKeyOf($t('key').value);
    if (!k) { add('err', 'Saisis une clé Jira (ex. ECOM-123) ou un lien vers le ticket.'); return; }
    if (rows.some(r => r.key === k)) { add('sys', k + ' est déjà dans la liste.'); return; }
    try {
      const i = await jiraGet('/rest/api/3/issue/' + k, { fields: SEARCH_FIELDS });
      const m = await trkMembership(k, sel);
      const man = await trkStore('trkManualTickets', {}); man[skey] = [...new Set([...(man[skey] || []), k])]; await trkSet({ trkManualTickets: man });
      rows.push({ ...issueRow(i), url: jiraBase(jc.site) + '/browse/' + k, origin: 'manual', inSquad: m.squad, inSprint: m.sprint });
      $t('key').value = '';
      if (m.squad === false || m.sprint === false) add('sys', '⚠ ' + k + ' ajouté, mais il n’est pas ' + [m.squad === false ? 'dans la squad ' + sel.label : '', m.sprint === false ? 'dans le sprint en cours' : ''].filter(Boolean).join(' ni ') + '.');
      render();
    } catch (e) { add('err', 'Ticket ' + k + ' illisible : ' + e.message); }
  });
  $t('key').addEventListener('keydown', (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); $t('add').click(); } });
  $t('refresh').addEventListener('click', load);
  $t('csv').addEventListener('click', async () => {
    const results = await trkStore('trkTicketResults', {});
    const q = (x) => '"' + String(x ?? '').replace(/"/g, '""') + '"';
    const lines = [['Ticket', 'Résumé', 'Statut', 'Origine', 'Squad', 'Sprint', 'Résultat', 'OK', 'Écarts', 'Absents', 'Contrôles'].map(q).join(';')]
      .concat(rows.map(r => { const s = (results[r.key] || {}).summary || {}; return [r.key, r.summary, r.status, r.origin === 'jira' ? 'Tag tracking' : 'Ajouté', r.inSquad === false ? 'non' : 'oui', r.inSprint === false ? 'non' : 'oui', trkVerdict(s).txt, s.ok || 0, s.ecart || 0, s.absent || 0, s.total || 0].map(q).join(';'); }));
    download('﻿' + lines.join('\n'), 'tracking-tickets-' + skey + '.csv', 'text/csv');
  });
  await load();
  return el;
}

/** Carte « quoi tester » d'un ticket : contrôles extraits du ticket + résultat de la capture, dans un tableau. */
/** Lit le ticket et construit la liste des contrôles (extraits du ticket + ajouts manuels mémorisés). */
async function trkTicketPlan(row) {
  const story = await fetchStory(row.key);
  const saved = (await trkStore('trkTicketResults', {}))[row.key];
  const plan = trkExpectedFromText(trkStoryText(story));
  // Attendus déjà lus dans les images jointes au ticket (🖼, mémorisés) : ajoutés sans nouvel appel à l'IA
  const ic = (await trkStore('trkTicketImgPlan', {}))[row.key];
  if (ic && Array.isArray(ic.plan)) ic.plan.forEach(x => { const e = plan.find(p => p.event === x.event && (p.vendor || '') === (x.vendor || '')); if (!e) plan.push(x); else Object.entries(x.params || {}).forEach(([k, v]) => { if (!(k in e.params)) e.params[k] = v; }); });
  (saved && saved.extra || []).forEach(x => { if (!plan.some(p => p.event === x.event && (p.vendor || '') === (x.vendor || ''))) plan.push(x); });
  return { story, plan, saved };
}

/**
 * 🖼 Attendu sous forme d'image dans le ticket (plan de taggage en capture, maquette annotée…) :
 * les images jointes (4 au plus) sont lues en GET puis par l'IA (vision), sans rien inventer. Résultat mémorisé par ticket.
 */
async function trkTicketImagePlan(key, story, opts = {}) {
  const imgs = (story && story.images || []).slice(0, 4);
  if (!imgs.length) return { plan: [], read: 0, notes: [], total: 0 };
  const cache = await trkStore('trkTicketImgPlan', {}); const ids = imgs.map(i => i.id).join(',');
  if (cache[key] && cache[key].ids === ids && !opts.force) return { ...cache[key], total: imgs.length, cached: true };
  const plan = [], notes = []; let read = 0;
  for (const img of imgs) {
    if (img.size > 10e6) { notes.push(img.filename + ' : image trop lourde (> 10 Mo)'); continue; }
    try {
      if (opts.onStep) opts.onStep(img, read);
      const data = await trkShrink(await jiraImageData(img), 1600, 0.85);
      const r = await trkReadExpectedShot(data, 'Image « ' + img.filename + ' » jointe au ticket ' + key + '.');
      read++;
      r.plan.forEach(p => { if (!plan.some(x => x.event === p.event && (x.vendor || '') === (p.vendor || ''))) plan.push({ ...p, source: 'image du ticket « ' + img.filename + ' »', fromShot: false, fromImage: true }); });
      if (r.note) notes.push(img.filename + ' : ' + r.note);
    } catch (e) { notes.push(img.filename + ' : ' + e.message); }
  }
  cache[key] = { at: new Date().toISOString(), ids, plan, read, notes };
  const keep = Object.keys(cache).sort((a, b) => String(cache[b].at).localeCompare(String(cache[a].at))).slice(0, 40);
  await trkSet({ trkTicketImgPlan: Object.fromEntries(keep.map(k => [k, cache[k]])) });
  return { plan, read, notes, total: imgs.length };
}
/** Bouton « 🖼 Lire l'attendu dans les images du ticket » : renvoie l'élément à insérer (ou null s'il n'y a pas d'image). */
function trkImageReadButton(key, story, onPlan) {
  const n = (story && story.images || []).length; if (!n) return null;
  const w = document.createElement('div'); w.className = 'acts trk-imgread'; w.style.alignItems = 'center';
  w.innerHTML = `<button type="button" data-trkimg="1" title="Les images jointes au ticket (plan de taggage, capture annotée) sont lues par l’IA : seuls les événements écrits sont repris">🖼 Lire l’attendu dans les images du ticket (${n})</button><span class="meta" data-trkimg-st>${(story.images || []).slice(0, 4).map(i => i.filename).join(', ')}${n > 4 ? ' (4 premières)' : ''}</span>`;
  const b = w.querySelector('button'), st = w.querySelector('[data-trkimg-st]');
  b.addEventListener('click', async () => {
    b.disabled = true;
    try {
      const r = await trkTicketImagePlan(key, story, { force: true, onStep: (img) => { st.textContent = '🧠 Lecture de « ' + img.filename + ' »…'; } });
      st.textContent = r.plan.length ? `✔ ${r.plan.length} événement(s) lu(s) dans ${r.read} image(s) : vérifie-les dans la liste.${r.notes.length ? ' Notes : ' + r.notes.join(' · ') : ''}` : `⚠ Aucun événement lisible dans les images.${r.notes.length ? ' ' + r.notes.join(' · ') : ''}`;
      if (onPlan) await onPlan(r.plan);
    } catch (e) { st.textContent = '❌ ' + e.message; } finally { b.disabled = false; }
  });
  return w;
}
const trkMergePlan = (plan, add) => { (add || []).forEach(x => { const e = plan.find(p => p.event === x.event && (p.vendor || '') === (x.vendor || '')); if (!e) plan.push(x); else Object.entries(x.params || {}).forEach(([k, v]) => { if (!(k in (e.params || {}))) (e.params = e.params || {})[k] = v; }); }); return plan; };

async function trkTestTicket(row, onDone) {
  const wait = add('sys', '🏷 Lecture de ' + row.key + ' (lecture seule)…');
  let story, plan, saved;
  try { ({ story, plan, saved } = await trkTicketPlan(row)); } catch (e) { wait.remove(); add('err', 'Lecture de ' + row.key + ' impossible : ' + e.message); return; }
  wait.remove();
  const el = add('bot', `<b>🧪 Quoi tester — ${trkEsc(row.key)}</b> <span class="meta">${trkEsc(story.summary)}</span>
    <div class="meta">Contrôles lus dans le ticket (description, critères d’acceptation, commentaires). <b>▶ Exécuter</b> : l’agent tracking joue le parcours sur l’onglet actif et vérifie chaque envoi. Ou, à la main : démarre le débogueur, fais le parcours, puis 🔍 Vérifier avec la capture.</div>
    <div class="acts" style="align-items:center"><button class="primary" data-tw="run">▶ Exécuter (agent tracking)</button><button data-tw="check">🔍 Vérifier avec la capture</button><input data-tw="add" placeholder="Ajouter un contrôle : add_to_cart currency=EUR" style="flex:1;min-width:150px;font-size:12px"><button data-tw="addbtn">➕</button><button data-tw="csv">⬇ CSV</button></div>
    <div data-tw="out"></div>`, true);
  const $w = (n) => el.querySelector('[data-tw=' + n + ']');
  const imgBtn = trkImageReadButton(row.key, story, async (pl) => { trkMergePlan(plan, pl); rows = trkResultRows(plan, trkDbgEvents.length ? trkDbgEvents : []); draw(); });
  if (imgBtn) $w('out').before(imgBtn);
  let rows = saved && saved.rows && saved.rows.length === plan.length ? saved.rows : trkResultRows(plan, []);
  const draw = () => {
    $w('out').innerHTML = plan.length ? trkTestTableHtml(rows)
      : '<div class="meta">⚠ Aucun événement de tracking nommé dans ce ticket. Ajoute les contrôles attendus ci-dessus (rien n’est inventé), ou 💬 envoie le ticket au chat pour concevoir le cas.</div>';
  };
  const persist = async () => {
    const all = await trkStore('trkTicketResults', {});
    all[row.key] = { at: new Date().toISOString(), rows, summary: trkResultSummary(rows), extra: plan.filter(p => p.manual) };
    await trkSet({ trkTicketResults: all });
    if (onDone) onDone();
  };
  $w('run').addEventListener('click', async (ev) => {
    const btn = ev.currentTarget; btn.disabled = true;
    try {
      const res = await trkRunTicket(row, onDone, { story, plan });
      if (res) { rows = res.rows; draw(); }
    } finally { btn.disabled = false; }
  });
  $w('check').addEventListener('click', async () => {
    if (!plan.length) { add('sys', 'Aucun contrôle à vérifier pour ' + row.key + '.'); return; }
    if (!trkDbgEvents.length) { add('sys', '⏳ Aucun événement capturé : démarre le débogueur (▶ Démarrer) et déclenche le parcours, puis relance la vérification.'); }
    rows = trkResultRows(plan, trkDbgEvents); draw(); await persist();
  });
  $w('addbtn').addEventListener('click', async () => {
    const v = $w('add').value.trim(); if (!v) return;
    const [ev, ...rest] = v.split(/\s+/);
    const params = {}; rest.forEach(kv => { const m = kv.match(/^([^=]+)=(.*)$/); if (m) params[m[1]] = m[2]; });
    plan.push({ vendor: '', event: ev, params, source: 'ajout manuel', manual: true });
    rows = trkResultRows(plan, trkDbgEvents.length ? trkDbgEvents : []); $w('add').value = ''; draw(); await persist();
  });
  $w('add').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); $w('addbtn').click(); } });
  $w('csv').addEventListener('click', () => {
    const q = (x) => '"' + String(x ?? '').replace(/"/g, '""') + '"';
    const lines = [['Ticket', 'Traceur', 'Événement attendu', 'Paramètres attendus', 'Résultat', 'Détail', 'Source'].map(q).join(';')]
      .concat(rows.map(r => [row.key, r.vendor || 'Tout traceur', r.event, Object.entries(r.params).map(([k, v]) => k + '=' + v).join('|'), r.statut, r.detail, r.source].map(q).join(';')));
    download('﻿' + lines.join('\n'), 'tracking-' + row.key + '.csv', 'text/csv');
  });
  draw();
}

// ---------- ▶ Exécution d'un ticket de tracking par l'agent ----------
/** Action utilisateur qui déclenche les événements GA4 courants (aide pour l'agent ; aucune donnée inventée). */
const TRK_EVENT_HINT = {
  page_view: 'afficher la page', view_item: 'ouvrir la fiche du premier produit affiché', view_item_list: 'afficher une liste de produits (rayon ou recherche)',
  select_item: 'cliquer sur le premier produit d’une liste', add_to_cart: 'ajouter au panier le premier produit affiché', remove_from_cart: 'retirer un produit du panier',
  view_cart: 'ouvrir le panier', begin_checkout: 'commencer la commande depuis le panier', add_shipping_info: 'choisir le mode de retrait ou de livraison',
  search: 'lancer une recherche avec le terme indiqué dans le ticket', view_search_results: 'afficher les résultats d’une recherche', login: 'se connecter', sign_up: 'créer un compte',
  add_to_wishlist: 'ajouter le premier produit affiché aux favoris', select_promotion: 'cliquer sur une promotion', view_promotion: 'afficher une promotion',
  add_payment_info: 'arriver au choix du paiement (sans payer)', purchase: 'validation de commande : l’agent ne paie jamais, il vérifie seulement si l’envoi part'
};
/** Cas de test « tracking » construit à partir des contrôles du ticket : une étape par événement attendu. */
function trkTicketCase(row, story, plan, startUrl) {
  const fmt = (p) => Object.entries(p.params || {}).map(([k, v]) => k + '=' + v).join(', ');
  return {
    id: 'TRK-' + row.key, storyKey: row.key, title: 'Tracking ' + row.key + ' — ' + (story.summary || row.summary || ''), type: 'Nominal', priority: 'P2', criteria: [],
    preconditions: 'Ticket de tracking ' + row.key + ' : ' + String(story.description || '').replace(/\s+/g, ' ').slice(0, 700),
    data: '', startUrl: startUrl || '', automatable: true, status: 'validated',
    steps: plan.map(p => {
      const how = TRK_EVENT_HINT[String(p.event).toLowerCase()];
      return {
        action: `Déclencher l’événement de tracking « ${p.event} »${p.vendor ? ' (' + p.vendor + ')' : ''}${how ? ' : ' + how : ''}${p.source && p.source !== 'ajout manuel' ? ' — d’après le ticket : « ' + p.source.slice(0, 160) + ' »' : ''}`,
        expected: `track_check « ${p.event} »${p.vendor ? ' sur ' + p.vendor : ''}${fmt(p) ? ' avec ' + fmt(p) : ''} : l’envoi est capturé${fmt(p) ? ' avec ces paramètres' : ''}`
      };
    })
  };
}
/** Lignes de résultat : vérification de l'agent (track_check, avec preuve), sinon envoi retrouvé dans la capture. */
/** Événement attendu sur un traceur décoché dans le filtre du ciblé : ni exécuté ni comparé. */
function trkUntestedRow(p) { return { ...p, statut: 'Non testé', detail: `Traceur « ${p.vendor} » décoché dans « Traceurs à tester » (onglet ciblé)`, proof: null }; }
function trkRowsFromRun(plan, r) {
  const since = r && r.startedAt ? Date.parse(r.startedAt) - 2000 : 0;
  const pool = (typeof trkDbgEvents !== 'undefined' ? trkDbgEvents : []).filter(e => (!since || e.t >= since) && trkTgVendOk(e.vendor));
  const rawOf = (e) => e ? { vendor: e.vendor, type: e.type, event: e.event, t: e.t, page: e.page || '', url: e.url || '', params: e.params || {} } : null;
  return plan.map((p, i) => {
    if (p.vendor && !trkTgVendOk(p.vendor)) return trkUntestedRow(p);
    const st = r && r.steps ? r.steps[i] : null;
    const tr = r && r.tracking ? r.tracking.filter(x => x.step === i + 1 && String(x.event || '').toLowerCase() === String(p.event).toLowerCase()).pop() : null;
    if (tr) return { ...p, statut: tr.statut, detail: tr.detail || '', proof: tr.proof || null };
    const chk = st && (st.actions || []).filter(a => a.type === 'track_check' && String(a.event || '').toLowerCase() === String(p.event).toLowerCase()).pop();
    if (chk) return { ...p, statut: chk.passed ? 'OK' : (chk.track && chk.track.found ? 'Écart' : 'Absent'), detail: chk.summary || '', proof: null };
    const m = typeof trkMatchOne === 'function' ? trkMatchOne(p, pool) : null;
    const seen = [...new Set(pool.map(e => e.event).filter(Boolean))].slice(0, 15);
    if (m) return { ...p, statut: m.diffs.length ? 'Écart' : 'OK', detail: 'Capturé via ' + m.e.vendor + (m.diffs.length ? ' : ' + m.diffs.map(d => d.k + ' attendu « ' + d.v + ' », reçu « ' + d.got + ' »').join(' · ') : '') + (r ? ' (capture de l’exécution)' : ' (capture en cours)'), proof: { raw: rawOf(m.e), diffs: m.diffs, seen, shot: null } };
    if (r && (!st || st.status === 'pending' || st.status === 'skipped' || st.status === 'blocked')) return { ...p, statut: 'Non exécuté', detail: st && st.reason ? st.reason : 'Étape non jouée', proof: null };
    return { ...p, statut: 'Absent', detail: 'Aucun envoi « ' + p.event + ' » capturé' + (r ? ' pendant l’exécution' : '') + (st && st.reason ? ' — ' + st.reason : ''), proof: { raw: null, diffs: [], seen, shot: null } };
  });
}
/** ▶ L'agent tracking joue le ticket sur l'onglet actif (voir trkRunTarget, tracking-target.js). */
async function trkRunTicket(row, onDone, ctx) {
  let story, plan;
  try { ({ story, plan } = ctx || await trkTicketPlan(row)); } catch (e) { add('err', 'Lecture de ' + row.key + ' impossible : ' + e.message); return null; }
  return trkRunTarget({ key: row.key, summary: story.summary || row.summary || '', story, plan, source: 'ticket Jira', url: story.url || row.url || '' }, onDone);
}
