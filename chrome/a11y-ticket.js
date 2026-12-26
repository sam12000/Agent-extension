// 🎫 Ticket accessibilité à tester (module ♿ Accessibilité). LECTURE SEULE : le ticket Jira est lu, jamais modifié.
// Le texte du ticket (description, critères, commentaires) est analysé, sans IA, pour repérer les critères à tester :
//  • « écrit »   : numéros de critères RGAA cités (« critère 3.2 », « RGAA 11.1, 11.2 », test « 3.2.1 ») ;
//  • « WCAG »    : critères de succès WCAG cités (« WCAG 1.4.3 », « SC 2.4.7 ») rapprochés des critères RGAA correspondants ;
//  • « règle »   : identifiants de règles axe-core cités (« color-contrast », « image-alt »…) rapprochés des critères RGAA ;
//  • « mot-clé » : vocabulaire (contraste, clavier, formulaire, alternative textuelle…) — déduction à confirmer, décochée par défaut.
// Les critères retenus sont ensuite audités par le module RGAA (même collecte, même tableau, même rapport), limités à ces critères.

const A11Y_TICKET_TAGS_DEFAULT = ['accessibilité', 'accessibilite', 'a11y', 'rgaa', 'accessibility', 'wcag'];

/** Vocabulaire → critères RGAA (ne sert qu'à PROPOSER ; les numéros absents du référentiel sont ignorés). */
const A11Y_TICKET_WORDS = [
  [/contraste|contrast/i, ['3.2', '3.3'], 'contraste'],
  [/information\s+(?:donn[ée]e\s+)?par\s+la\s+couleur|couleur\s+seule/i, ['3.1'], 'couleur seule'],
  [/alternative\s+textuelle|texte\s+alternatif|attribut\s+alt\b/i, ['1.1'], 'alternative textuelle'],
  [/captcha/i, ['1.4'], 'CAPTCHA'],
  [/clavier|keyboard|tabulation|ordre\s+de\s+tab/i, ['7.3', '12.8', '12.9'], 'clavier'],
  [/focus|indicateur\s+de\s+prise/i, ['10.7'], 'focus'],
  [/[ée]tiquettes?\s+de\s+champ|\blabels?\b|champs?\s+de\s+formulaire/i, ['11.1', '11.2'], 'étiquette de champ'],
  [/formulaire/i, ['11.1'], 'formulaire'],
  [/message\s+d['’]erreur|erreurs?\s+de\s+saisie|contr[ôo]le\s+de\s+saisie/i, ['11.10', '11.11'], 'erreur de saisie'],
  [/autocomplete|saisie\s+automatique|finalit[ée]\s+(?:du|d['’]un)\s+champ/i, ['11.13'], 'autocomplete'],
  [/titre\s+de\s+(?:la\s+)?page|balise\s+title/i, ['8.5'], 'titre de page'],
  [/langue\s+(?:de\s+la\s+page|par\s+d[ée]faut)|attribut\s+lang\b/i, ['8.3'], 'langue'],
  [/hi[ée]rarchie\s+des\s+titres|structure\s+des\s+titres|\bh1\b|headings?/i, ['9.1'], 'titres'],
  [/landmarks?|rep[èe]res?\s+de\s+navigation|r[ée]gions?\s+aria/i, ['9.2', '12.6'], 'repères'],
  [/lien\s+explicite|intitul[ée]s?\s+de\s+lien|nom\s+accessible\s+des?\s+liens?/i, ['6.1'], 'liens explicites'],
  [/lien\s+d['’][ée]vitement|skip\s*link|acc[èe]s\s+rapide/i, ['12.7'], 'lien d’évitement'],
  [/tableaux?\s+de\s+donn[ée]es|en-t[êe]tes?\s+de\s+(?:colonnes?|lignes?)/i, ['5.6', '5.7'], 'tableau'],
  [/zoom|200\s*%|agrandissement|redimensionn/i, ['10.4'], 'zoom 200 %'],
  [/reflow|320\s*px|responsive/i, ['10.11'], 'reflow'],
  [/lecteurs?\s+d['’][ée]cran|screen\s*reader|\bnvda\b|\bjaws\b|voiceover|\baria\b/i, ['7.1'], 'lecteur d’écran / ARIA'],
  [/iframe|cadres?\b/i, ['2.1'], 'cadre'],
  [/sous-titres?|transcription|audiodescription|vid[ée]o/i, ['4.1', '4.3'], 'média'],
  [/lecture\s+automatique|autoplay/i, ['4.10'], 'lecture automatique'],
  [/clignot|animation|carrousel|carousel|d[ée]filement\s+automatique/i, ['13.8'], 'animation'],
  [/modale|popin|dialog/i, ['7.1', '7.3'], 'modale'],
  [/pdf|document\s+bureautique|fichier\s+en\s+t[ée]l[ée]chargement/i, ['13.3'], 'document téléchargeable'],
  [/\blistes?\b\s+(?:[àa]\s+puces|ordonn[ée]es?)|balises?\s+de\s+liste/i, ['9.3'], 'listes']
];

const a11yNum = (s) => String(s || '').match(/\d{1,2}\.\d{1,2}(?:\.\d{1,2})?/g) || [];

/**
 * Critères d'accessibilité à tester d'après le texte d'un ticket. Fonction pure.
 * @param {string} text
 * @param {{criteria:Array<{id:string,title:string,wcag?:string[]}>, axeMap?:object}} ref  référentiel RGAA
 * @param {object} axeMap  règle axe-core → critères (RGAA_AXE_MAP)
 * @returns {{ items: Array<{id:string,title:string,how:string,evidence:string[],checked:boolean}>, unknown: string[] }}
 */
function a11yTicketExtract(text, ref, axeMap) {
  const raw = String(text || '').replace(/\r/g, '');
  const ids = new Map(ref.criteria.map(c => [c.id, c]));
  const map = { ...(axeMap || {}), ...(ref.axeMap || {}) };
  const found = new Map(), unknown = new Set();
  const RANK = { 'écrit': 4, 'WCAG': 3, 'règle': 2, 'mot-clé': 1 };
  const add = (id, how, ev) => {
    if (!ids.has(id)) return false;
    const o = found.get(id) || { id, title: ids.get(id).title, how, evidence: [], checked: false };
    if (RANK[how] > RANK[o.how]) o.how = how;
    if (ev && o.evidence.length < 3 && !o.evidence.includes(ev)) o.evidence.push(ev);
    found.set(id, o); return true;
  };
  const snip = (t, i, n) => t.slice(Math.max(0, i - 25), Math.min(t.length, i + n + 25)).replace(/\s+/g, ' ').trim();

  // 1) critères RGAA écrits — la version « RGAA 4 / 4.1 / 4.1.2 » n'est pas un numéro de critère
  const WCAG_RE = '(?:wcag|\\bsc\\b|crit[èe]res?\\s+de\\s+succ[èe]s|success\\s+criteri(?:on|a))\\s*(?:2\\.[012])?\\s*(?:a{1,3}\\b)?\\s*(?:n°|#|:)?\\s*((?:[1-4]\\.\\d{1,2}\\.\\d{1,2})(?:\\s*(?:,|;|\\/|&|et|and|ou)\\s*[1-4]\\.\\d{1,2}\\.\\d{1,2})*)';
  // les critères de succès WCAG (3 niveaux) sont traités à part : on les retire du texte avant de chercher les numéros RGAA
  const clean = raw.replace(new RegExp(WCAG_RE, 'gi'), ' ').replace(/rgaa\s*(?:v(?:ersion)?\.?\s*)?4(?:\.\d+){0,2}\b/gi, 'RGAA');
  const N = '\\d{1,2}\\.\\d{1,2}(?:\\.\\d{1,2})?';
  const reRgaa = new RegExp('(?:crit[èe]res?|crit\\.|rgaa|tests?)(?:[^\\d\\n]{0,40}?)(' + N + '(?:\\s*(?:,|;|\\/|&|et|ou|-)\\s*' + N + ')*)', 'gi');
  let m;
  while ((m = reRgaa.exec(clean))) {
    for (const n of a11yNum(m[1])) { const id = n.split('.').slice(0, 2).join('.'); if (!add(id, 'écrit', '« ' + m[0].replace(/\s+/g, ' ').trim().slice(0, 60) + ' »')) unknown.add(id); }
  }

  // 2) critères de succès WCAG cités → critères RGAA qui s'y réfèrent
  const reWcag = new RegExp(WCAG_RE, 'gi');
  while ((m = reWcag.exec(raw))) {
    for (const sc of a11yNum(m[1]).filter(x => x.split('.').length === 3)) {
      const hit = ref.criteria.filter(c => (c.wcag || []).includes(sc));
      if (!hit.length) unknown.add('WCAG ' + sc);
      hit.forEach(c => add(c.id, 'WCAG', 'WCAG ' + sc));
    }
  }

  // 3) règles axe-core citées (identifiants composés uniquement : « color-contrast », « image-alt »…)
  Object.keys(map).filter(k => k.includes('-') && !k.startsWith('qa-')).forEach(rule => {
    const r = new RegExp('(?<![\\w-])' + rule.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?![\\w-])', 'i'), mm = r.exec(raw);
    if (mm) (map[rule] || []).forEach(id => add(id, 'règle', 'règle axe « ' + rule + ' »'));
  });

  // 4) vocabulaire (déduction à confirmer) — uniquement pour les critères non déjà trouvés
  for (const [re, list, label] of A11Y_TICKET_WORDS) {
    const mm = re.exec(raw); if (!mm) continue;
    list.forEach(id => { if (!found.has(id)) add(id, 'mot-clé', 'mot « ' + mm[0].toLowerCase() + ' » (' + label + ')'); });
  }

  const items = [...found.values()].map(o => ({ ...o, checked: o.how !== 'mot-clé' }))
    .sort((a, b) => parseFloat(a.id.replace('.', '.0')) - parseFloat(b.id.replace('.', '.0')) || a.id.localeCompare(b.id, 'fr', { numeric: true }));
  items.sort((a, b) => a.id.localeCompare(b.id, 'fr', { numeric: true }));
  return { items, unknown: [...unknown] };
}

async function a11yTicketTags() { try { const { a11yTicketTags: t } = await chrome.storage.local.get('a11yTicketTags'); if (Array.isArray(t) && t.length) return t; } catch (_) { /* défaut */ } return A11Y_TICKET_TAGS_DEFAULT.slice(); }

/** Ajoute le bloc « 🎫 Ticket accessibilité à tester » à la carte ♿ (a11y-card.js). */
async function a11yTicketMount(card, tab) {
  const anchor = card.querySelector('[data-ac=cfgbox]'); if (!anchor) return;
  const tags = await a11yTicketTags();
  const box = document.createElement('fieldset');
  box.style.cssText = 'border:1px solid var(--bd);border-radius:8px;padding:6px 10px;margin:8px 0';
  box.innerHTML = `<legend><b>🎫 Ticket accessibilité à tester</b></legend>
    <div class="meta">Lit un ticket Jira (lecture seule), repère les <b>critères RGAA / WCAG à tester</b> qui y sont écrits, puis lance le module RGAA sur ces seuls critères. Le résultat se copie pour le coller dans le ticket ; rien n’est écrit dans Jira.</div>
    <label style="display:block">Clé ou lien du ticket<input data-at="key" placeholder="QA-456 ou lien Jira" style="display:block;width:100%;box-sizing:border-box"></label>
    <div class="acts"><button data-at="tab">📥 Ticket ouvert dans cet onglet</button><button class="primary" data-at="analyse">🔍 Analyser le ticket</button><button data-at="search">🔎 Chercher les tickets accessibilité</button></div>
    <details data-at="sbox" hidden style="margin:4px 0"><summary class="meta">Recherche de tickets accessibilité</summary>
      <label>Étiquettes reconnues<input data-at="tags" value="${esc(tags.join(', '))}"></label>
      <div style="display:flex;gap:12px;flex-wrap:wrap;margin:4px 0"><label><input type="checkbox" data-at="open" checked> non terminés</label><label><input type="checkbox" data-at="sprint"> sprint en cours</label></div>
      <div class="acts"><button data-at="go">🔎 Chercher</button></div><div data-at="sres"></div></details>
    <div class="meta" data-at="msg"></div><div data-at="res"></div>`;
  anchor.insertAdjacentElement('afterend', box);
  const q = (k) => box.querySelector(`[data-at=${k}]`);
  let cur = null, ref = null;

  const chosenIds = () => { const ids = new Set([...box.querySelectorAll('[data-atc]:checked')].map(c => c.dataset.atc)); const man = (q('manual') || {}).value || ''; a11yNum(man).forEach(n => { const id = n.split('.').slice(0, 2).join('.'); if (ref && ref.criteria.some(c => c.id === id)) ids.add(id); }); return ids; };
  const pageUrl = () => { const sel = q('page'); if (!sel) return ''; return sel.value === '__other' ? ((q('other') || {}).value || '').trim() : sel.value; };
  async function fillPage() {
    const sel = q('page'); if (!sel) return; let act = ''; try { const t = await getTab(); if (t && /^https?:/.test(t.url || '') && !(typeof a11yIsJiraTab === 'function' && a11yIsJiraTab(t))) act = t.url; } catch (_) { /* pas d'onglet */ }
    const opts = [...(act ? [[act, 'Page de l’onglet actif : ' + act]] : []), ...(cur.urls || []).filter(u => u !== act).map(u => [u, 'Citée dans le ticket : ' + u]), ['__other', 'Autre adresse…']];
    sel.innerHTML = opts.map(([v, l]) => `<option value="${esc(v)}">${esc(l.slice(0, 110))}</option>`).join('');
    if (!act && (cur.urls || []).length) sel.value = cur.urls[0];
    sumUp();
  }
  function sumUp() {
    const el = q('sum'); if (!el) return; const ids = [...chosenIds()]; const u = pageUrl();
    const names = ids.map(id => { const c = ref && ref.criteria.find(x => x.id === id); return `<b>${esc(id)}</b> ${esc(c ? c.title.slice(0, 70) : '')}`; });
    el.innerHTML = `J’ai compris que le ticket <b>${esc(cur.ticket.key)}</b> demande de tester <b>${ids.length} critère(s)</b>${names.length ? ' :<ul style="margin:2px 0 2px 16px">' + names.map(n => '<li>' + n + '</li>').join('') + '</ul>' : '.'} sur la page <b>${u ? esc(u) : '(à choisir)'}</b>, portée : ${(typeof card.__scopeSel === 'function' && card.__scopeSel()) ? 'bloc <code>' + esc(card.__scopeSel()) + '</code>' : '<b>page entière</b>'}.`;
    const ob = q('otherbox'); if (ob) ob.hidden = !(q('page') && q('page').value === '__other');
    const c = q('confirm'); if (c && c.checked) { c.checked = false; } const a = q('audit'); if (a) a.disabled = true;   // tout changement annule la confirmation
  }
  const render = () => {
    const rows = cur.items;
    q('res').innerHTML = `<div style="border-top:1px solid var(--bd);margin-top:6px;padding-top:4px"><b>${esc(cur.ticket.key)}</b> ${esc(cur.ticket.summary)} <span class="meta">· ${esc(cur.ticket.type || '')}</span></div>
      ${rows.length ? `<div class="meta">Coche les critères à auditer. « écrit » et « WCAG » viennent du ticket ; « mot-clé » est une déduction à confirmer (décochée).</div>
      <div style="max-height:260px;overflow:auto"><table class="ihm" style="font-size:12px;width:100%"><thead><tr><th></th><th>Critère</th><th>Origine</th></tr></thead><tbody>${rows.map(r => `<tr><td><input type="checkbox" data-atc="${esc(r.id)}" ${r.checked ? 'checked' : ''}></td><td><b>${esc(r.id)}</b> ${esc(r.title)}</td><td>${esc(r.how)}<div class="meta">${r.evidence.map(esc).join(' · ')}</div></td></tr>`).join('')}</tbody></table></div>`
        : '<div class="meta">Aucun critère d’accessibilité trouvé dans ce ticket (ni numéro RGAA, ni critère WCAG, ni règle, ni vocabulaire connu). Rien n’est inventé : ajoute les numéros à la main ci-dessous.</div>'}
      ${cur.unknown.length ? `<div class="meta">⚠ Cités mais absents du référentiel RGAA chargé : ${cur.unknown.map(esc).join(', ')}</div>` : ''}
      <label>Ajouter des critères (numéros RGAA séparés par des virgules)<input data-at="manual" placeholder="3.2, 11.1"></label>
      ${typeof acBoxHtml === 'function' ? acBoxHtml(cur.acceptance, 0) : ''}
      <div style="border:2px solid #7c3aed;border-radius:8px;padding:6px 10px;margin:6px 0"><b>🧭 Compréhension du ticket — à confirmer avant l’audit</b>
        <label>Page concernée<select data-at="page"></select></label>
        <label data-at="otherbox" hidden>Adresse de la page<input data-at="other" placeholder="https://www.site.fr/panier"></label>
        <div class="acts"><button type="button" data-at="openpage" title="Ouvre la page choisie dans l’onglet actif (domaines autorisés uniquement)">↗ Ouvrir cette page dans l’onglet actif</button></div>
        <div data-at="sum" style="margin:4px 0;font-size:12.5px"></div>
        <label style="display:flex;gap:6px;align-items:center;font-weight:600"><input type="checkbox" data-at="confirm" style="width:auto"> ✅ Je confirme : ces critères, sur cette page</label></div>
      <div class="acts"><button class="primary" data-at="audit" disabled title="Disponible après la confirmation ci-dessus">▶ Auditer les critères confirmés</button></div>`;
    fillPage(); sumUp();
  };

  const analyse = async (key) => {
    q('msg').textContent = '🔍 Lecture du ticket…'; q('res').innerHTML = '';
    try {
      ref = await rgaaGetRef();
      const s = await fetchStory(key);
      const text = [s.summary, s.description, ...(s.acceptance || []).map(a => a.name + ' :\n' + a.text), ...(s.comments || []).map(c => c.replace(/^[^:]*\)\s*:\s*/, '')), (s.labels || []).join(' '), (s.components || []).join(' ')].filter(Boolean).join('\n\n');
      const r = a11yTicketExtract(text, ref, typeof RGAA_AXE_MAP !== 'undefined' ? RGAA_AXE_MAP : {});
      const jiraHost = (() => { try { return new URL(s.url || '').host; } catch (_) { return ''; } })();
      const urls = [...new Set((text.match(/https?:\/\/[^\s<>"')\]]+/g) || []).map(u => u.replace(/[.,;:!?]+$/, '')).filter(u => { try { const h = new URL(u).host; return h !== jiraHost && !/atlassian\.(net|com)$/.test(h); } catch (_) { return false; } }))].slice(0, 8);
      try { if (typeof a11yPagesFromText === 'function') { const more = a11yPagesFromText(text, (await epTabs()).filter(t => !a11yIsJiraTab(t))).filter(p => p.url).map(p => p.url); more.forEach(u => { if (!urls.includes(u)) urls.push(u); }); } } catch (_) { /* pages nommées facultatives */ }
      cur = { ticket: { key: s.key, summary: s.summary, type: s.type, url: s.url }, items: r.items, unknown: r.unknown, urls, acceptance: typeof acItems === 'function' ? acItems(s) : [] };
      q('msg').textContent = `✔ ${r.items.length} critère(s) repéré(s) dans ${s.key} (${r.items.filter(x => x.how !== 'mot-clé').length} issus du texte, ${r.items.filter(x => x.how === 'mot-clé').length} déduits).`;
      render();
    } catch (e) { q('msg').textContent = '❌ ' + e.message; }
  };

  box.addEventListener('change', (e) => {
    if (e.target.matches('[data-atc],[data-at=page],[data-at=other],[data-at=manual]')) sumUp();
    if (e.target.matches('[data-acok]')) { const cf = q('confirm'), a = q('audit'); if (a && cf) a.disabled = !(cf.checked && chosenIds().size && pageUrl() && acValidated(box, 0)); }
    if (e.target.matches('[data-at=confirm]')) { const a = q('audit'); if (a) a.disabled = !(e.target.checked && chosenIds().size && pageUrl() && acValidated(box, 0)); }
  });
  box.addEventListener('input', (e) => { if (e.target.matches('[data-at=other],[data-at=manual]')) sumUp(); });
  box.onclick = async (e) => {
    const b = e.target.closest('button[data-at],button[data-atk]'); if (!b) return;
    if (b.dataset.atk) { q('key').value = b.dataset.atk; return analyse(b.dataset.atk); }
    const k = b.dataset.at;
    if (k === 'tab') { try { const t = await getTab(); const key = jiraKeyFromUrl(t.url); if (key) { q('key').value = key; q('msg').textContent = '📥 Ticket ' + key + ' repris depuis l’onglet.'; } else q('msg').textContent = 'Cet onglet n’est pas un ticket Jira.'; } catch (_) { q('msg').textContent = 'Onglet illisible.'; } return; }
    if (k === 'analyse') { const r = parseJiraInput(q('key').value); const key = (r.keys || [])[0]; if (!key) { q('msg').textContent = 'Saisis une clé de ticket (ex. QA-456) ou un lien Jira.'; return; } b.disabled = true; await analyse(key); b.disabled = false; return; }
    if (k === 'search') { q('sbox').hidden = false; q('sbox').open = true; return; }
    if (k === 'go') {
      b.disabled = true; q('sres').innerHTML = '🔎 Recherche…';
      try {
        const list = q('tags').value.split(/[,;]+/).map(x => x.trim()).filter(Boolean);
        await chrome.storage.local.set({ a11yTicketTags: list.length ? list : A11Y_TICKET_TAGS_DEFAULT });
        const base = [q('open').checked && 'statusCategory != 3', q('sprint').checked && 'sprint in openSprints()'].filter(Boolean).join(' AND ');
        const jql = (base ? base + ' AND ' : '') + 'labels in (' + (list.length ? list : A11Y_TICKET_TAGS_DEFAULT).map(jqlStr).join(', ') + ') ORDER BY updated DESC';
        const r = await searchIssues({ jql, text: '' });
        q('sres').innerHTML = r.issues.length ? r.issues.map(i => `<div style="margin:3px 0"><button data-atk="${esc(i.key)}">🔍 ${esc(i.key)}</button> ${esc(i.summary)} <span class="meta">· ${esc(i.status || '')}</span></div>`).join('') : '<div class="meta">Aucun ticket trouvé avec ces étiquettes.</div>';
      } catch (err) { q('sres').innerHTML = `<div class="err m">❌ ${esc(err.message)}</div>`; } finally { b.disabled = false; }
      return;
    }
    if (k === 'openpage') {
      const u = pageUrl(); if (!/^https?:\/\//.test(u)) { q('msg').textContent = '⚠ Choisis ou saisis une adresse http(s).'; return; }
      try { if (typeof isAllowedUrl === 'function' && !(await isAllowedUrl(u))) { q('msg').textContent = '⛔ Domaine hors périmètre (Options › Domaines autorisés) : ' + u; return; } const t0 = await getTab().catch(() => null); if (t0 && !(typeof a11yIsJiraTab === 'function' && a11yIsJiraTab(t0)) && typeof a11yTabForUrl !== 'function') { await chrome.tabs.update(t0.id, { url: u }); } else { const r = await a11yOpenSitePage(u); q('msg').textContent = r.opened ? '↗ Page du site ouverte dans un nouvel onglet (le ticket reste ouvert).' : '↗ Page du site repérée dans l’onglet déjà ouvert.'; sumUp(); return; } q('msg').textContent = '↗ Page ouverte dans l’onglet actif.'; sumUp(); } catch (err) { q('msg').textContent = '❌ ' + err.message; }
      return;
    }
    if (k === 'audit') {
      if (!q('confirm') || !q('confirm').checked) { q('msg').textContent = '⚠ Confirme d’abord la compréhension du ticket (critères et page).'; return; }
      if (cur.acceptance && cur.acceptance.length && !acValidated(box, 0)) { q('msg').textContent = '⚠ Valide d’abord les critères d’acceptation du ticket (case en bas du bloc ✅).'; return; }
      const acSel = cur.acceptance && cur.acceptance.length ? acChosen(box, 0, cur.acceptance) : [];
      const ids = chosenIds(), man = (q('manual') ? q('manual').value : ''), bad = [];
      a11yNum(man).forEach(n => { const id = n.split('.').slice(0, 2).join('.'); if (!(ref && ref.criteria.some(c => c.id === id))) bad.push(n); });
      if (bad.length) { q('msg').textContent = '⚠ Numéro(s) inconnu(s) du référentiel : ' + bad.join(', '); return; }
      if (!ids.size) { q('msg').textContent = 'Coche ou ajoute au moins un critère.'; return; }
      let tab2 = null; try { tab2 = await getTab(); } catch (_) { /* pas d'onglet */ }
      if (!tab2 || !/^https?:/.test(tab2.url || '')) { q('msg').textContent = '⚠ Ouvre la page à auditer dans l’onglet actif (page web http/https).'; return; }
      const want = pageUrl(); const norm = (x) => { try { const u = new URL(x); return u.origin + u.pathname.replace(/\/$/, ''); } catch (_) { return x; } };
      if (want && norm(want) !== norm(tab2.url)) { q('msg').textContent = '⚠ L’onglet actif n’est pas la page confirmée (' + tab2.url + '). Clique « ↗ Ouvrir cette page dans l’onglet actif », puis relance.'; return; }
      q('msg').textContent = `▶ Audit RGAA de ${ids.size} critère(s) lancé sur la page.`;
      await openRgaaCard({ only: [...ids], ticket: { key: cur.ticket.key, summary: cur.ticket.summary }, autoRun: true, scope: typeof card.__scopeSel === 'function' ? card.__scopeSel() : '' });
      if (acSel.length) { // suivi des critères d'acceptation : correspondance RGAA calculée, verdict à poser par la testeuse
        const rows = acSel.map(c => { const m = a11yTicketExtract(c.text, ref, typeof RGAA_AXE_MAP !== 'undefined' ? RGAA_AXE_MAP : {}).items.filter(x => x.how !== 'mot-clé').map(x => x.id).filter(id => ids.has(id)); return { id: c.id, text: c.text, ids: m }; });
        const el = add('bot', `<b>📋 Validation des critères d’acceptation</b><div class="meta">Le rapport RGAA ci-dessus contrôle les critères RGAA liés ; pose ton verdict pour chaque critère d’acceptation une fois le rapport relu.</div>${rows.map((r, i) => `<div style="margin:4px 0"><b>${esc(r.id)}</b> ${esc(r.text)}<br><span class="meta">${r.ids.length ? 'Critères RGAA audités : ' + r.ids.map(esc).join(', ') : 'Aucun critère RGAA reconnu dans ce texte : à valider à la main.'}</span> <select data-acv="${i}" style="width:auto"><option value="">— verdict —</option><option>✅ validé</option><option>❌ non validé</option><option>⚪ non applicable</option></select></div>`).join('')}<div class="meta" data-acs></div>`, true);
        el.addEventListener('change', () => { const v = [...el.querySelectorAll('[data-acv]')].map(s => s.value); el.querySelector('[data-acs]').textContent = `✅ ${v.filter(x => x[0] === '✅').length} · ❌ ${v.filter(x => x[0] === '❌').length} · ⚪ ${v.filter(x => x[0] === '⚪').length} · sans verdict ${v.filter(x => !x).length}`; });
      }
    }
  };
}
