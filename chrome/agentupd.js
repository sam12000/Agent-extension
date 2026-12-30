// 🔄 MAJ des agents : propositions tirées d'Internet (pages de référence données par la testeuse) et/ou de Jira (lecture seule),
// pour les agents réglementaires (juridique, paiement…) ou non. RIEN n'est appliqué sans validation : chaque proposition est cochée à la main.
// Les textes sont ajoutés aux champs de l'agent (règles métier / conseils d'exécution / données de test), datés et sourcés.

const AU_SYSTEM = `Tu mets à jour la base de connaissances d'un agent de recette e-commerce. À partir UNIQUEMENT des extraits fournis (pages web de référence et/ou tickets Jira), propose des ajouts courts, précis et vérifiables : règles métier ou réglementaires à contrôler (cible "regles"), conseils pour l'exécution (cible "conseils"), données de test (cible "donnees"). N'invente rien : chaque proposition cite sa source exacte (URL ou clé Jira). Ignore ce que l'agent sait déjà (connaissances actuelles fournies). "reglementaire" vaut true si la proposition vient d'un texte de loi, d'un règlement ou d'une recommandation d'autorité (Code de la consommation, RGPD, CNIL, DGCCRF, PSP/DSP2…). Réponds uniquement avec du JSON : {"propositions":[{"cible":"regles|conseils|donnees","texte":"…","source":"…","reglementaire":false}]}. Maximum 8 propositions ; tableau vide si rien de nouveau.`;
const AU_FIELD = { regles: 'designRules', conseils: 'execHints', donnees: 'testData' };
const AU_LABEL = { regles: 'Règle métier', conseils: 'Conseil d’exécution', donnees: 'Donnée de test' };

const auIsReg = (a) => (a.regulated != null ? !!a.regulated : a.id === 'juridique' || a.kind === 'legal');

function auStrip(html) {
  try {
    const d = new DOMParser().parseFromString(String(html || ''), 'text/html');
    d.querySelectorAll('script,style,noscript,nav,footer,header,svg,iframe').forEach(n => n.remove());
    return (d.body ? d.body.textContent : '').replace(/\s+/g, ' ').trim();
  } catch (_) { return ''; }
}
/** Lit les pages de référence (https uniquement, 15 s max par page). */
async function auFetchWeb(urls) {
  const out = [], notes = [];
  for (const raw of urls) {
    let u; try { u = new URL(raw); } catch (_) { notes.push(`URL invalide : ${raw}`); continue; }
    if (u.protocol !== 'https:') { notes.push(`${raw} : https obligatoire`); continue; }
    const ac = new AbortController(); const t = setTimeout(() => ac.abort(), 15000);
    try {
      const r = await fetch(u.href, { credentials: 'omit', signal: ac.signal });
      if (!r.ok) { notes.push(`${u.host} : réponse ${r.status}`); continue; }
      const ct = r.headers.get('content-type') || '';
      if (/pdf|image|zip|octet/i.test(ct)) { notes.push(`${u.host} : format non lisible (${ct.split(';')[0]})`); continue; }
      const txt = /html/i.test(ct) ? auStrip(await r.text()) : String(await r.text()).replace(/\s+/g, ' ').trim();
      if (txt.length < 80) { notes.push(`${u.host} : page vide ou rendue en JavaScript`); continue; }
      out.push({ source: u.href, text: txt.slice(0, 6000) });
    } catch (e) { notes.push(`${u.host} : ${e.name === 'AbortError' ? 'délai dépassé' : 'inaccessible'}`); } finally { clearTimeout(t); }
  }
  return { items: out, notes };
}
/** Clause « projets cochés » (sous-ensemble des projets du module Jira ; vide = tous les projets du module, appliqués par jiraApplyScope). */
function auProjClause(projSel, all) {
  const sel = (projSel || []).filter(Boolean);
  if (!sel.length || (all && sel.length === all.length)) return '';
  return sel.length === 1 ? `project = ${jqlStr(sel[0])}` : `project in (${sel.map(jqlStr).join(', ')})`;
}
/** Tickets Jira récents (30 jours) du filtre de l'agent, ou des projets du module Jira — lecture seule. */
async function auFetchJira(agent, projClause) {
  try {
    const parts = [agent.jiraJql ? `(${String(agent.jiraJql).replace(/\s+order\s+by[\s\S]*$/i, '')})` : '', projClause ? `(${projClause})` : '', 'updated >= -30d'].filter(Boolean);
    const jql = parts.join(' AND ') + ' ORDER BY updated DESC';
    const { keys } = await searchStoryKeys(jql, 6);
    const items = [];
    for (const k of keys) { try { items.push({ source: k, text: storyToPrompt(await fetchStory(k)).slice(0, 2500) }); } catch (_) { /* ticket illisible */ } }
    return { items, notes: keys.length ? [] : [`${agent.name} : aucun ticket modifié depuis 30 jours`] };
  } catch (e) { return { items: [], notes: [`Jira : ${e.message}`] }; }
}
async function auPropose(agent, srcs) {
  const known = ['designRules', 'execHints', 'testData'].map(f => `${f} : ${String(agent[f] || '').slice(0, 1200) || '(vide)'}`).join('\n');
  const body = `## Agent : ${agent.name} — périmètre : ${String(agent.scope || '').slice(0, 500)}\n## Connaissances actuelles\n${known}\n\n## Extraits\n` + srcs.map(s => `### ${s.source}\n${s.text}`).join('\n\n');
  const res = parseJSON(await callLLM(AU_SYSTEM, [{ role: 'user', content: body }], { maxTokens: 2000 }));
  return (res.propositions || []).filter(x => x && AU_FIELD[x.cible] && String(x.texte || '').trim()).slice(0, 8)
    .map(x => ({ cible: x.cible, texte: String(x.texte).trim().slice(0, 600), source: String(x.source || '').slice(0, 200), reg: !!x.reglementaire }));
}
/** Applique les propositions cochées : ajout daté et sourcé, sans doublon ; les règles réglementaires de l'agent juridique alimentent aussi les règles contrôlées. */
async function auApply(agentId, props) {
  const cfg = await getAgentsConfig(); const a = cfg.agents.find(x => x.id === agentId); if (!a) throw new Error('agent introuvable');
  const day = new Date().toISOString().slice(0, 10); let n = 0; const legalLines = [];
  props.forEach(p => {
    const f = AU_FIELD[p.cible]; const cur = String(a[f] || '');
    if (cur.includes(p.texte)) return;
    a[f] = (cur ? cur + '\n' : '') + `[MAJ ${day} — ${p.source || 'source non précisée'}] ${p.texte}`; n++;
    if (p.cible === 'regles' && p.reg && (a.id === 'juridique' || a.kind === 'legal')) legalLines.push(`Règle à contrôler (MAJ ${day}, ${p.source || 'source'}) : ${p.texte}`);
  });
  await saveAgentsConfig(cfg);
  if (legalLines.length) { const { legalCfg = {} } = await chrome.storage.local.get('legalCfg'); await chrome.storage.local.set({ legalCfg: { ...legalCfg, custom: [legalCfg.custom, ...legalLines].filter(Boolean).join('\n') } }); }
  return { applied: n, legal: legalLines.length };
}

// ---- 🎓 Skills extraits de Jira : situations de recette déjà rencontrées (bugs, commentaires, résolutions) → compétences réutilisables ----
const AU_SKILL_SYSTEM = `Tu extrais des COMPÉTENCES DE RECETTE réutilisables à partir de tickets Jira (bugs, US, commentaires, résolutions) d'un site e-commerce.
Une compétence = une situation concrète rencontrée pendant les tests et la bonne façon de la gérer (ex. « la fenêtre de choix du magasin bloque l'ajout au panier » → « choisir le magasin avant l'ajout »).
Uniquement ce qui est écrit dans les tickets fournis : n'invente ni écran, ni valeur, ni règle. Ignore ce qui est trop vague ou propre à un seul cas.
Réponds en JSON strict : {"skills":[{"situation":"…","resolution":"…","site":"domaine ou parcours concerné, ou vide","source":"clé Jira"}]} (8 au maximum, sinon {"skills":[]}).`;
/** Tickets Jira à lire pour les skills : JQL saisie, clés saisies, sinon filtre de l'agent sur 90 jours (lecture seule). */
async function auFetchJiraSkills(agent, jqlIn, keysIn, max, projClause) {
  const n = Math.min(Math.max(+max || 10, 1), 25), notes = [];
  let keys = String(keysIn || '').toUpperCase().match(/[A-Z][A-Z0-9]+-\d+/g) || [];
  try {
    if (!keys.length) {
      // Sans JQL ni filtre d'agent : les projets du module Jira (90 derniers jours) servent de ressource directe
      const own = String(jqlIn || '').trim() || (agent && agent.jiraJql ? `(${String(agent.jiraJql).replace(/\s+order\s+by[\s\S]*$/i, '')}) AND updated >= -90d` : 'updated >= -90d');
      const base = [projClause ? `(${projClause})` : '', `(${own.replace(/\s+order\s+by[\s\S]*$/i, '')})`].filter(Boolean).join(' AND ');
      keys = (await searchStoryKeys(base.replace(/\s+order\s+by[\s\S]*$/i, '') + ' ORDER BY updated DESC', n)).keys;
    }
    const items = [];
    const full = (st) => ({ components: [], labels: [], acceptance: [], subtasks: [], links: [], linkedBugs: [], comments: [], attachments: [], ...st });
    for (const k of keys.slice(0, n)) { try { items.push({ source: k, text: storyToPrompt(full(await fetchStory(k))).slice(0, 3000) }); } catch (e) { notes.push(`${k} illisible (${e.message})`); } }
    if (!items.length) notes.push('aucun ticket lu');
    return { items, notes };
  } catch (e) { return { items: [], notes: [`Jira : ${e.message}`] }; }
}
async function auProposeSkills(agent, srcs) {
  const body = `## Agent : ${agent ? agent.name : ''} — périmètre : ${String(agent && agent.scope || '').slice(0, 400)}\n## Tickets\n` + srcs.map(s => `### ${s.source}\n${s.text}`).join('\n\n');
  const res = parseJSON(await callLLM(AU_SKILL_SYSTEM, [{ role: 'user', content: body }], { maxTokens: 2000 })) || {};
  return (Array.isArray(res.skills) ? res.skills : []).filter(x => x && String(x.situation || '').trim() && String(x.resolution || '').trim()).slice(0, 8)
    .map(x => ({ situation: String(x.situation).trim().slice(0, 300), resolution: String(x.resolution).trim().slice(0, 400), site: String(x.site || '').slice(0, 80), source: String(x.source || '').slice(0, 40) }));
}
/** Ajoute les skills cochés aux compétences validées (🎓) et, si demandé, aux conseils d'exécution de l'agent. */
async function auApplySkills(agent, skills, toHints) {
  const list = typeof skillsList === 'function' ? await skillsList() : ((await chrome.storage.local.get('agentSkills')).agentSkills || []);
  let n = 0; const now = new Date().toISOString();
  skills.forEach(k => {
    if (list.some(x => x.point === k.situation && x.resolution === k.resolution)) return;
    list.push({ id: 'SK-' + Date.now().toString(36) + n, at: now, site: k.site, point: k.situation, resolution: k.resolution, status: 'validé', source: 'jira' + (k.source ? ':' + k.source : ''), agentId: agent ? agent.id : null }); n++;
  });
  if (typeof skillsSave === 'function') await skillsSave(list); else await chrome.storage.local.set({ agentSkills: list.slice(-200) });
  if (toHints && agent) {
    const cfg = await getAgentsConfig(); const a = cfg.agents.find(x => x.id === agent.id);
    if (a) { skills.forEach(k => { const line = `- ${k.site ? '[' + k.site + '] ' : ''}${k.situation} → ${k.resolution}${k.source ? ' (' + k.source + ')' : ''}`; if (!String(a.execHints || '').includes(line)) a.execHints = (String(a.execHints || '').trim() + '\n' + line).trim().slice(-4000); }); await saveAgentsConfig(cfg); }
  }
  return n;
}

/** Carte 🔄 MAJ des agents : dans un conteneur (Options → 🔄 MAJ des agents) ou, à défaut, dans le fil du panneau. */
async function openAgentUpdateCard(container, opts = {}) {
  const cfg = await getAgentsConfig();
  let ags = cfg.agents.filter(a => a.kind !== 'orchestrator' && a.id !== 'mecanicien' && a.id !== 'analyste');
  // Intégrée dans un module (ex. ⚖️ juridique) : seulement l'agent concerné, déjà coché
  if (opts.agentId) { const only = ags.filter(a => a.id === opts.agentId || (opts.agentId === 'juridique' && a.kind === 'legal')); if (only.length) ags = only.slice(0, 1); }
  const escH = typeof esc === 'function' ? esc : (x) => String(x ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const say = (cls, t) => { if (typeof add === 'function' && !container) add(cls, t); };
  let jc = {}; try { jc = await getJiraConfig(); } catch (_) { jc = {}; }
  const projs = jc.projects || [];
  const jiraBlock = `<div class="sh">🎫 Ressources Jira (module Jira, lecture seule)</div>
    <div class="meta">${jc.site ? `Site : <b>${escH(jc.site)}</b> · ` : '⚠ Jira non configuré (Options → Jira) · '}${projs.length ? 'Projets sélectionnés dans le module Jira — coche ceux à utiliser :' : 'Aucun projet sélectionné dans le module Jira : toutes les recherches portent sur le site entier.'}</div>
    ${projs.length ? `<div style="line-height:1.9">${projs.map(p => `<label style="display:inline-flex;gap:4px;align-items:center;font-weight:400;margin-right:10px"><input type="checkbox" data-auproj="${escH(p)}" checked style="width:auto"> ${escH(p)}</label>`).join('')}</div>` : ''}
    <div class="meta">Ces projets servent aux deux sources Jira ci-dessous (MAJ et skills) ; sans filtre Jira sur l’agent, les tickets récents de ces projets sont lus directement. <a href="options.html#jira">Modifier le module Jira</a></div>`;
  const html = `<h3>🔄 MAJ des agents</h3>${jiraBlock}
    <div class="meta">Cherche de nouvelles règles, conseils ou données dans des pages Internet de référence et/ou dans Jira (lecture seule), puis te les propose. <b>Rien n’est appliqué sans ta validation.</b> Les extraits lus sont envoyés au modèle IA choisi.</div>
    <div class="sh">Sources</div>
    <label class="meta" style="display:flex;gap:6px;align-items:center"><input type="checkbox" data-au="web" checked> 🌐 Internet (pages de référence ci-dessous, https)</label>
    <label class="meta" style="display:flex;gap:6px;align-items:center"><input type="checkbox" data-au="jira"> 🎫 Jira (tickets du filtre de l’agent modifiés depuis 30 jours)</label>
    <div class="sh">Réglementation</div>
    <div class="meta"><label style="display:inline"><input type="radio" name="aureg" value="all" checked> Tous</label> · <label style="display:inline"><input type="radio" name="aureg" value="reg"> ⚖️ Liés à la réglementation</label> · <label style="display:inline"><input type="radio" name="aureg" value="non"> Hors réglementation</label></div>
    <div class="sh">Agents</div>
    <div data-au="rows">${ags.map(a => `<div class="mdl" data-ag="${escH(a.id)}"><label style="display:flex;gap:6px;align-items:center;font-weight:600"><input type="checkbox" data-f="sel" ${opts.agentId ? 'checked' : ''}> ${escH(a.icon || '')} ${escH(a.name)}</label>
      <label class="meta" style="display:inline"><input type="checkbox" data-f="reg" ${auIsReg(a) ? 'checked' : ''}> ⚖️ lié à la réglementation</label>
      <input data-f="urls" value="${escH((a.refUrls || []).join(' , '))}" placeholder="Pages de référence : https://… , https://…" style="width:100%;border:1px solid var(--bd);border-radius:6px;padding:3px;box-sizing:border-box;margin-top:3px"></div>`).join('')}</div>
    <div class="acts"><button class="primary" data-au="go">🔎 Chercher les mises à jour</button></div>
    <div class="meta" data-au="st"></div><div data-au="res"></div>
    ${opts.noSkills ? '' : `<div class="sh">🎓 Extraire des skills depuis Jira</div>
    <div class="meta">Lit des tickets (bugs, US, commentaires, résolutions — lecture seule) et propose des <b>compétences de recette</b> : situation rencontrée → bonne façon de la gérer. Les skills cochés rejoignent les compétences validées 🎓, injectées dans les consignes d’exécution.</div>
    <label>Agent<select data-au="skag">${ags.map(a => `<option value="${escH(a.id)}">${escH(a.icon || '')} ${escH(a.name)}</option>`).join('')}</select></label>
    <label>JQL (facultatif ; sinon filtre Jira de l’agent, 90 derniers jours)<input data-au="skjql" placeholder="ex. project = ECOM AND issuetype = Bug AND resolution = Done"></label>
    <label>Ou clés de tickets<input data-au="skkeys" placeholder="ex. ECOM-123, ECOM-456"></label>
    <label>Nombre de tickets lus (max 25)<input data-au="skn" type="number" min="1" max="25" value="10"></label>
    <label class="meta" style="display:flex;gap:6px;align-items:center"><input type="checkbox" data-au="skhints" style="width:auto"> Ajouter aussi aux conseils d’exécution de l’agent</label>
    <div class="acts"><button class="primary" data-au="skgo">🎓 Extraire les skills</button><button data-au="allcsv" title="Toutes les compétences validées (🎓), y compris celles extraites de Jira">⬇ Skills validés (CSV)</button><button data-au="allmd">⬇ Skills validés (MD)</button></div>
    <div class="meta" data-au="skst"></div><div data-au="skres"></div>`}`;
  let card;
  if (container) { container.innerHTML = '<div class="plan" style="border:0;padding:0">' + html + '</div>'; card = container; }
  else if (typeof add === 'function') card = add('plan card-in', html, true);
  else return null;
  const q = (k) => card.querySelector(`[data-au=${k}]`);
  const projClause = () => auProjClause([...card.querySelectorAll('[data-auproj]')].filter(c => c.checked).map(c => c.dataset.auproj), projs);
  const auDl = (text, name, mime) => { if (typeof download === 'function') return download(text, name, mime); const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: mime + ';charset=utf-8' })); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000); };
  const skCsv = (list) => { const q2 = (x) => '"' + String(x ?? '').replace(/"/g, '""') + '"'; return '\uFEFF' + [['Situation', 'Bonne façon de faire', 'Site / parcours', 'Source', 'Statut', 'Agent', 'Date'].map(q2).join(';'), ...list.map(k => [k.situation || k.point, k.resolution, k.site, k.source, k.status || 'proposé', k.agent || '', k.at || ''].map(q2).join(';'))].join('\n'); };
  const skMd = (list, title) => [`# ${title}`, '', `_Extrait par QA007 le ${new Date().toLocaleString((self.qaLoc ? self.qaLoc() : 'fr-FR'))} — à relire avant usage._`, '', '| Situation | Bonne façon de faire | Site / parcours | Source | Statut |', '|---|---|---|---|---|',
    ...list.map(k => `| ${String(k.situation || k.point || '').replace(/\|/g, '\\|')} | ${String(k.resolution || '').replace(/\|/g, '\\|')} | ${k.site || ''} | ${k.source || ''} | ${k.status || 'proposé'} |`)].join('\n');
  const stamp = () => new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
  const rowOf = (id) => card.querySelector(`[data-ag="${id}"]`);
  const filt = () => (card.querySelector('input[name=aureg]:checked') || {}).value || 'all';
  card.addEventListener('change', (e) => {
    if (!e.target.name || e.target.name !== 'aureg') return;
    ags.forEach(a => { const r = rowOf(a.id), isR = r.querySelector('[data-f=reg]').checked; r.style.display = filt() === 'all' || (filt() === 'reg') === isR ? '' : 'none'; });
  });
  q('go').onclick = async () => {
    const useWeb = q('web').checked, useJira = q('jira').checked;
    if (!useWeb && !useJira) { q('st').textContent = '⚠ Coche au moins une source.'; return; }
    const sel = ags.filter(a => { const r = rowOf(a.id); return r.querySelector('[data-f=sel]').checked && r.style.display !== 'none'; });
    if (!sel.length) { q('st').textContent = '⚠ Coche au moins un agent.'; return; }
    // mémorise le caractère réglementaire et les pages de référence sur chaque agent
    try { const c2 = await getAgentsConfig(); ags.forEach(a => { const t = c2.agents.find(x => x.id === a.id), r = rowOf(a.id); if (t) { t.regulated = r.querySelector('[data-f=reg]').checked; t.refUrls = r.querySelector('[data-f=urls]').value.split(/[\s,;]+/).filter(Boolean); a.refUrls = t.refUrls; } }); await saveAgentsConfig(c2); } catch (_) { /* mode équipe : réglages verrouillés */ }
    q('go').disabled = true; q('res').innerHTML = ''; const notes = [];
    try {
      for (const a of sel) {
        q('st').textContent = `🔎 ${a.name}…`;
        const srcs = [];
        if (useWeb) { const w = await auFetchWeb(rowOf(a.id).querySelector('[data-f=urls]').value.split(/[\s,;]+/).filter(Boolean)); srcs.push(...w.items); notes.push(...w.notes.map(n => `${a.name} · ${n}`)); if (!w.items.length && !w.notes.length) notes.push(`${a.name} : aucune page de référence renseignée`); }
        if (useJira) { const j = await auFetchJira(a, projClause()); srcs.push(...j.items); notes.push(...j.notes); }
        if (!srcs.length) continue;
        let props = []; try { props = await auPropose(a, srcs); } catch (e) { notes.push(`${a.name} : ${e.message}`); }
        const box = document.createElement('div'); box.className = 'mdl'; box.dataset.agr = a.id;
        box.innerHTML = `<b>${escH(a.icon || '')} ${escH(a.name)}</b> <span class="meta">${srcs.length} source(s) lue(s)</span>` + (props.length
          ? props.map((p, i) => `<label style="display:flex;gap:6px;align-items:flex-start;margin:4px 0;font-weight:400"><input type="checkbox" data-p="${i}" checked><span>${p.reg ? '⚖️ ' : ''}<b>${AU_LABEL[p.cible]}</b> — ${escH(p.texte)}<br><span class="meta">Source : ${escH(p.source)}</span></span></label>`).join('') + '<div class="acts"><button class="primary" data-apply="1">✅ Appliquer la sélection</button></div>'
          : '<div class="meta">Rien de nouveau par rapport aux connaissances actuelles.</div>');
        box._props = props; q('res').append(box);
        const ap = box.querySelector('[data-apply]');
        if (ap) ap.onclick = async () => {
          const chosen = props.filter((_, i) => box.querySelector(`[data-p="${i}"]`).checked);
          if (!chosen.length) return;
          try { const r = await auApply(a.id, chosen); ap.disabled = true; ap.textContent = `✔ ${r.applied} ajout(s) appliqué(s)` + (r.legal ? ` dont ${r.legal} règle(s) à contrôler par l’agent juridique` : ''); say('sys', `🔄 ${a.name} mis à jour : ${r.applied} ajout(s).`); } catch (e) { ap.textContent = '❌ ' + e.message; }
        };
      }
      q('st').textContent = (q('res').children.length ? '✔ Propositions prêtes : coche, puis applique.' : 'Aucune source exploitable.') + (notes.length ? ' · ' + notes.join(' · ') : '');
    } catch (e) { q('st').textContent = '❌ ' + e.message; } finally { q('go').disabled = false; }
  };
  const validated = async () => { const l = typeof skillsList === 'function' ? await skillsList() : ((await chrome.storage.local.get('agentSkills')).agentSkills || []); const ags2 = (await getAgentsConfig()).agents; return l.filter(k => k.status === 'validé').map(k => ({ ...k, agent: (ags2.find(a => a.id === k.agentId) || {}).name || '' })); };
  if (opts.noSkills) return card;
  q('allcsv').onclick = async () => { const l = await validated(); if (!l.length) { q('skst').textContent = 'Aucune compétence validée à exporter.'; return; } auDl(skCsv(l), `skills-valides-${stamp()}.csv`, 'text/csv'); };
  q('allmd').onclick = async () => { const l = await validated(); if (!l.length) { q('skst').textContent = 'Aucune compétence validée à exporter.'; return; } auDl(skMd(l, 'Compétences validées de l’agent (QA007)'), `skills-valides-${stamp()}.md`, 'text/markdown'); };
  q('skgo').onclick = async () => {
    const c2 = await getAgentsConfig(); const ag = c2.agents.find(x => x.id === q('skag').value);
    q('skgo').disabled = true; q('skres').innerHTML = ''; q('skst').textContent = '🎫 Lecture des tickets (lecture seule)…';
    try {
      const j = await auFetchJiraSkills(ag, q('skjql').value, q('skkeys').value, q('skn').value, projClause());
      if (!j.items.length) { q('skst').textContent = '⚠ ' + (j.notes.join(' · ') || 'aucun ticket'); return; }
      q('skst').textContent = `🧠 ${j.items.length} ticket(s) lu(s) : extraction des skills…`;
      const sk = await auProposeSkills(ag, j.items);
      q('skres').innerHTML = sk.length ? sk.map((k, i) => `<label style="display:flex;gap:6px;align-items:flex-start;margin:4px 0;font-weight:400"><input type="checkbox" data-sk="${i}" checked style="width:auto;margin-top:3px"><span><b>${escH(k.situation)}</b> → ${escH(k.resolution)}<br><span class="meta">${escH(k.site || '')}${k.site && k.source ? ' · ' : ''}${escH(k.source || '')}</span></span></label>`).join('') + '<div class="acts"><button class="primary" data-au="skapply">✅ Ajouter les skills cochés</button></div>'
        : '<div class="meta">Aucune compétence réutilisable trouvée dans ces tickets.</div>';
      if (sk.length) q('skres').insertAdjacentHTML('beforeend', '<div class="acts"><button data-au="skcsv">⬇ Skills proposés (CSV)</button><button data-au="skmd">⬇ Skills proposés (MD)</button></div>');
      const chosenNow = () => sk.filter((_, i) => { const c = card.querySelector(`[data-sk="${i}"]`); return !c || c.checked; }).map(k => ({ ...k, agent: ag ? ag.name : '' }));
      if (sk.length) { q('skcsv').onclick = () => auDl(skCsv(chosenNow()), `skills-jira-${ag ? ag.id : 'agent'}-${stamp()}.csv`, 'text/csv'); q('skmd').onclick = () => auDl(skMd(chosenNow(), `Skills extraits de Jira — ${ag ? ag.name : ''}`), `skills-jira-${ag ? ag.id : 'agent'}-${stamp()}.md`, 'text/markdown'); }
      q('skst').textContent = `✔ ${sk.length} skill(s) proposé(s) à partir de ${j.items.length} ticket(s)` + (j.notes.length ? ' · ' + j.notes.join(' · ') : '');
      const apb = q('skapply');
      if (apb) apb.onclick = async () => {
        const chosen = sk.filter((_, i) => card.querySelector(`[data-sk="${i}"]`).checked); if (!chosen.length) return;
        const n = await auApplySkills(ag, chosen, q('skhints').checked);
        apb.disabled = true; apb.textContent = `✔ ${n} skill(s) ajouté(s) aux compétences validées 🎓` + (q('skhints').checked ? ' et aux conseils de l’agent' : '');
        say('sys', `🎓 ${n} skill(s) extrait(s) de Jira pour ${ag ? ag.name : 'l’agent'}.`);
      };
    } catch (e) { q('skst').textContent = '❌ ' + e.message; } finally { q('skgo').disabled = false; }
  };
  return card;
}
