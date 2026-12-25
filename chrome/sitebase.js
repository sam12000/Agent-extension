// 🗺 Base métier du site : fiches (règles, spécifications, parcours) lues dans Jira (lecture seule) puis relues et validées par la testeuse.
// Chaque fiche porte un ACHEMINEMENT clair : chemin → validation (attendu) → exécution (squad, site, données) → analyse des résultats.
// Anti-invention : une fiche doit citer un extrait du ticket (vérifié dans le texte) ; les chemins/URL non cités sont retirés ;
// seules les fiches VALIDÉES à la main sont lues par les agents (conception, exécution, mécanicien).
// Stockage : chrome.storage.local « siteBase » (ce navigateur uniquement).
const SB_KEY = 'siteBase';
const SB_KINDS = { regle: '📏 Règle métier', spec: '📑 Spécification', parcours: '🧭 Parcours', donnee: '🧾 Donnée de test', glossaire: '📖 Glossaire' };
const SB_MAX = 400;
const SB_SECRET = /(password|mot de passe|mdp|passwd|token|api[_ -]?key|secret)\s*[:=]\s*\S{6,}|\bsk-[A-Za-z0-9_-]{20,}|\bAIza[0-9A-Za-z_-]{30,}/i;
const sbClip = (v, n) => String(v ?? '').replace(/\s+\n/g, '\n').trim().slice(0, n);
const sbNorm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[«»"“”'’`]/g, '').replace(/\s+/g, ' ').trim();

async function listSiteBase() { try { const r = await chrome.storage.local.get(SB_KEY); return Array.isArray(r[SB_KEY]) ? r[SB_KEY] : []; } catch (_) { return []; } }
async function saveSiteBase(list) { await chrome.storage.local.set({ [SB_KEY]: list.slice(-SB_MAX) }); }

/** Normalise une fiche (saisie manuelle, import ou réponse du modèle) : types, longueurs, aucun secret. */
function sbSanitize(e, ids) {
  const o = e || {};
  const steps = (Array.isArray(o.chemin) ? o.chemin : []).slice(0, 25).map((s, i) => ({ ordre: i + 1, page: sbClip(s && s.page, 300), action: sbClip(s && s.action, 400), attendu: sbClip(s && s.attendu, 400) })).filter(s => s.page || s.action);
  const v = o.validation || {}, x = o.execution || {}, a = o.analyse || {};
  const f = {
    id: o.id || 'SB-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5),
    kind: SB_KINDS[o.kind] ? o.kind : 'regle',
    titre: sbClip(o.titre, 160), squad: ids && ids.includes(o.squad) ? o.squad : '',
    source: sbClip(o.source, 60) || 'manuel', resume: sbClip(o.resume, 800), regle: sbClip(o.regle, 2000), preuve: sbClip(o.preuve, 600),
    chemin: steps,
    validation: { attendu: sbClip(v.attendu, 1200), preuve: sbClip(v.preuve, 600) },
    execution: { squad: sbClip(x.squad, 80), site: sbClip(x.site, 80), preconditions: sbClip(x.preconditions, 800), donnees: sbClip(x.donnees, 800) },
    analyse: { succes: sbClip(a.succes, 1000), echec: sbClip(a.echec, 1000), verifier: sbClip(a.verifier, 1000) },
    apreciser: (Array.isArray(o.apreciser) ? o.apreciser : []).slice(0, 8).map(t => sbClip(t, 300)).filter(Boolean),
    status: ['propose', 'a_verifier', 'valide', 'rejete'].includes(o.status) ? o.status : 'propose',
    warns: (Array.isArray(o.warns) ? o.warns : []).slice(0, 8).map(t => sbClip(t, 200)),
    at: o.at || new Date().toISOString()
  };
  const all = JSON.stringify(f);
  if (SB_SECRET.test(all)) { f.status = 'rejete'; f.warns.push('Ressemble à un secret : fiche écartée'); }
  return f;
}
/** Vérifie une fiche proposée par le modèle contre le texte réel du ticket : extrait cité, pages/URL citées. */
function sbVerify(f, ticketText) {
  const T = sbNorm(ticketText), warns = [];
  const frags = String(f.preuve || '').split(/…|\[\.\.\.\]|\.\.\./).map(sbNorm).filter(x => x.length >= 12);
  const okProof = frags.length > 0 && frags.every(x => T.includes(x));
  if (!okProof) warns.push('Extrait de preuve introuvable dans le ticket : à vérifier ou à corriger');
  f.chemin = (f.chemin || []).map(s => {
    if (/^https?:\/\/|^\//.test(s.page || '')) { const p = sbNorm(s.page.replace(/^https?:\/\/[^/]+/, '')); if (p.length > 1 && !T.includes(p)) { warns.push('Page « ' + s.page.slice(0, 60) + ' » non citée dans le ticket : retirée'); return { ...s, page: '' }; } }
    return s;
  });
  f.warns = [...(f.warns || []), ...warns]; f.status = okProof ? 'propose' : 'a_verifier';
  return f;
}
/** Texte du ticket envoyé à l'analyse (et utilisé pour la vérification) : description, critères, commentaires, liens. */
function sbTicketText(s) {
  return typeof storyToPrompt === 'function' ? storyToPrompt(s) : [s.key + ' ' + s.summary, s.description].join('\n');
}
function sbParseKeys(txt) { return [...new Set(String(txt || '').toUpperCase().match(/\b[A-Z][A-Z0-9]+-\d+\b/g) || [])].slice(0, 12); }

/** Analyse de tickets Jira (lecture seule) → fiches PROPOSÉES. `input` = clés (QA-12, QA-13) ou requête JQL. */
async function analyzeJiraForSiteBase(input, onProgress) {
  let keys = sbParseKeys(input);
  if (!keys.length && /=|~|\bin\b|\border by\b/i.test(String(input || ''))) keys = (await searchStoryKeys(String(input).trim(), 8)).keys;
  if (!keys.length) throw new Error('Indique des clés Jira (ex. QA-123, QA-124) ou une requête JQL.');
  const ac = await getAgentsConfig(), ids = ac.agents.map(a => a.id);
  const system = await getPrompt('sitebase');
  const squadsTxt = ac.agents.filter(a => a.kind !== 'orchestrator').map(a => `${a.id} = ${a.name}`).join(' ; ');
  const out = [], notes = [];
  for (const key of keys) {
    if (onProgress) onProgress(`Lecture de ${key}…`);
    let story; try { story = await fetchStory(key); } catch (e) { notes.push(`${key} : lecture impossible (${e.message})`); continue; }
    const text = sbTicketText(story).slice(0, 14000);
    if (onProgress) onProgress(`Analyse de ${key}…`);
    let raw; try { raw = await callLLM(system, [{ role: 'user', content: `SQUADS DISPONIBLES (champ « squad » = un identifiant de cette liste, sinon vide) : ${squadsTxt}\n\nTICKET JIRA :\n${text}` }], { maxTokens: 3500 }); }
    catch (e) { notes.push(`${key} : analyse impossible (${e.message})`); continue; }
    let j; try { j = parseJSON(typeof raw === 'string' ? raw : (raw && raw.text) || ''); } catch (_) { notes.push(`${key} : réponse du modèle illisible`); continue; }
    const fiches = Array.isArray(j && j.fiches) ? j.fiches : [];
    if (!fiches.length) notes.push(`${key} : aucune règle ni parcours exploitable dans ce ticket`);
    fiches.slice(0, 10).forEach(f => { const e = sbSanitize({ ...f, source: key, status: 'propose' }, ids); if (e.titre && e.status !== 'rejete') out.push(sbVerify(e, text)); });
  }
  const cur = await listSiteBase(), have = new Set(cur.map(x => x.source + '|' + sbNorm(x.titre)));
  const fresh = out.filter(e => !have.has(e.source + '|' + sbNorm(e.titre)));
  if (fresh.length) await saveSiteBase([...cur, ...fresh]);
  return { keys, added: fresh.length, skipped: out.length - fresh.length, notes };
}

/** Bloc lu par les agents : fiches VALIDÉES uniquement, avec l'acheminement validation → exécution → analyse. */
async function siteBaseContext(agent, maxChars = 6000) {
  const list = (await listSiteBase()).filter(f => f.status === 'valide');
  if (!list.length) return '';
  const mine = list.filter(f => !f.squad || !agent || agent.kind === 'orchestrator' || f.squad === agent.id);
  const rest = list.filter(f => !mine.includes(f));
  let out = '## BASE MÉTIER DU SITE (fiches validées par la testeuse, tirées des tickets Jira — acheminement : VALIDER → EXÉCUTER → ANALYSER)\n'
    + 'RÈGLES : (1) conception : chaque attendu doit se rattacher à une fiche citée (source Jira) ; (2) exécution : suis le CHEMIN de la fiche, avec ses préconditions et données ; (3) analyse : conclus avec les critères de la fiche, sans inventer ce qu’elle ne dit pas ; si le site contredit la fiche, signale l’écart (la fiche peut être périmée) au lieu de t’adapter en silence.\n';
  for (const f of [...mine, ...rest]) {
    const l = [`\n### ${SB_KINDS[f.kind] || f.kind} — ${f.titre} (source ${f.source}${f.squad ? ', squad ' + f.squad : ''})`];
    if (f.regle) l.push('Règle : ' + f.regle);
    if (f.chemin.length) l.push('CHEMIN : ' + f.chemin.map(s => `${s.ordre}. ${[s.page, s.action].filter(Boolean).join(' — ')}${s.attendu ? ' ⇒ ' + s.attendu : ''}`).join(' ; '));
    if (f.validation.attendu) l.push('VALIDATION : ' + f.validation.attendu + (f.validation.preuve ? ' (preuve : ' + f.validation.preuve + ')' : ''));
    const x = f.execution; if (x.squad || x.site || x.preconditions || x.donnees) l.push('EXÉCUTION : ' + [x.squad && 'squad ' + x.squad, x.site && 'site ' + x.site, x.preconditions && 'préconditions : ' + x.preconditions, x.donnees && 'données : ' + x.donnees].filter(Boolean).join(' ; '));
    const a = f.analyse; if (a.succes || a.echec || a.verifier) l.push('ANALYSE : ' + [a.succes && 'succès si ' + a.succes, a.echec && 'échec probable si ' + a.echec, a.verifier && 'en cas d’échec vérifier ' + a.verifier].filter(Boolean).join(' ; '));
    const b = l.join('\n') + '\n';
    if (out.length + b.length > maxChars) { out += '\n[… autres fiches non affichées : limite de taille]\n'; break; }
    out += b;
  }
  return out + '\n';
}

// ---------------- Interface (page Agents) ----------------
function renderSiteBaseBox(box) {
  if (!box) return;
  const E = (t) => String(t ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const ST = { propose: ['🟡', 'À relire'], a_verifier: ['⚠', 'Preuve à vérifier'], valide: ['✅', 'Validée (lue par les agents)'], rejete: ['🚫', 'Rejetée'] };
  box.innerHTML = `<div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center"><input id="sbIn" type="text" style="flex:1;min-width:220px" placeholder="Clés Jira (QA-123, QA-124) ou requête JQL"><button id="sbGo" type="button">🔎 Analyser dans Jira</button></div>
    <div id="sbMsg" role="status" style="font-size:12px;margin:6px 0"></div>
    <div style="display:flex;gap:6px;flex-wrap:wrap;margin:4px 0"><button id="sbAdd" type="button">➕ Fiche à la main</button><button id="sbExp" type="button">⬇ Exporter la base</button><button id="sbImp" type="button" style="background:#fff;color:#1d1d1d;border:1px solid #ccc">⬆ Importer</button><input id="sbFile" type="file" accept="application/json,.json" hidden><button id="sbRoute" type="button" style="background:#475569">🧭 Voir l’acheminement</button></div>
    <div id="sbForm"></div><div id="sbList"></div><div id="sbRouteBox"></div>`;
  const $q = (id) => box.querySelector('#' + id), msg = (t, bad) => { $q('sbMsg').textContent = t; $q('sbMsg').style.color = bad ? '#b91c1c' : 'var(--mut)'; };
  const steps2txt = (c) => (c || []).map(s => [s.page, s.action, s.attendu].join(' | ')).join('\n');
  const txt2steps = (t) => String(t || '').split('\n').map(l => l.trim()).filter(Boolean).map(l => { const p = l.split('|').map(x => x.trim()); return { page: p[0] || '', action: p[1] || '', attendu: p[2] || '' }; });
  async function draw() {
    const list = await listSiteBase(), n = list.filter(f => f.status === 'valide').length;
    $q('sbList').innerHTML = (list.length ? `<div class="mut" style="font-size:12px">${list.length} fiche(s) · <b>${n} validée(s)</b> lue(s) par les agents.</div>` : '<div class="mut" style="font-size:12px">Aucune fiche. Analyse des tickets Jira ou ajoute une fiche à la main : l’agent ne lit que les fiches que tu valides.</div>')
      + list.map(f => `<details class="card" style="margin:6px 0;border:1px solid #ddd;border-radius:6px;padding:6px 8px"><summary>${ST[f.status][0]} ${E(SB_KINDS[f.kind])} — <b>${E(f.titre)}</b> <span class="mut">(${E(f.source)}${f.squad ? ', ' + E(f.squad) : ''} · ${ST[f.status][1]})</span></summary>
        ${f.warns.length ? `<div style="color:#a16207;font-size:12px">⚠ ${f.warns.map(E).join('<br>⚠ ')}</div>` : ''}
        ${f.regle ? `<p><b>Règle :</b> ${E(f.regle)}</p>` : ''}${f.preuve ? `<p class="mut"><b>Extrait du ticket :</b> « ${E(f.preuve)} »</p>` : ''}
        ${f.chemin.length ? `<p><b>Chemin :</b></p><ol>${f.chemin.map(s => `<li>${E([s.page, s.action].filter(Boolean).join(' — '))}${s.attendu ? ' ⇒ ' + E(s.attendu) : ''}</li>`).join('')}</ol>` : ''}
        ${f.validation.attendu ? `<p><b>✅ Validation :</b> ${E(f.validation.attendu)}</p>` : ''}
        ${f.execution.squad || f.execution.site || f.execution.preconditions || f.execution.donnees ? `<p><b>▶ Exécution :</b> ${E([f.execution.squad && 'squad ' + f.execution.squad, f.execution.site && 'site ' + f.execution.site, f.execution.preconditions, f.execution.donnees].filter(Boolean).join(' ; '))}</p>` : ''}
        ${f.analyse.succes || f.analyse.echec || f.analyse.verifier ? `<p><b>🔬 Analyse :</b> ${E([f.analyse.succes && 'succès si ' + f.analyse.succes, f.analyse.echec && 'échec probable si ' + f.analyse.echec, f.analyse.verifier && 'vérifier ' + f.analyse.verifier].filter(Boolean).join(' ; '))}</p>` : ''}
        ${f.apreciser.length ? `<p class="mut">À préciser : ${f.apreciser.map(E).join(' ; ')}</p>` : ''}
        <div style="display:flex;gap:6px;flex-wrap:wrap"><button type="button" data-sb="ok" data-id="${f.id}">${f.status === 'a_verifier' ? '✅ Valider quand même' : '✅ Valider'}</button><button type="button" data-sb="edit" data-id="${f.id}">✏ Modifier</button><button type="button" data-sb="no" data-id="${f.id}">🚫 Rejeter</button><button type="button" data-sb="del" data-id="${f.id}">🗑</button></div></details>`).join('');
    $q('sbList').querySelectorAll('[data-sb]').forEach(b => b.onclick = async () => {
      const cur = await listSiteBase(), f = cur.find(x => x.id === b.dataset.id); if (!f) return;
      if (b.dataset.sb === 'ok') f.status = 'valide'; else if (b.dataset.sb === 'no') f.status = 'rejete';
      else if (b.dataset.sb === 'del') { await saveSiteBase(cur.filter(x => x.id !== f.id)); return draw(); }
      else if (b.dataset.sb === 'edit') return form(f);
      await saveSiteBase(cur); draw();
    });
  }
  async function form(f) {
    const ac = await getAgentsConfig(), e = f || sbSanitize({ kind: 'regle', titre: '' }, []);
    $q('sbForm').innerHTML = `<div class="card" style="margin:6px 0;border:1px solid #ddd;border-radius:6px;padding:6px 8px"><b>${f ? 'Modifier la fiche' : 'Nouvelle fiche'}</b>
      <label>Type</label><select id="sbK">${Object.entries(SB_KINDS).map(([k, l]) => `<option value="${k}"${e.kind === k ? ' selected' : ''}>${l}</option>`).join('')}</select>
      <label>Titre</label><input id="sbT" type="text" value="${E(e.titre)}"><label>Squad concernée</label><select id="sbS"><option value="">Toutes</option>${ac.agents.map(a => `<option value="${E(a.id)}"${e.squad === a.id ? ' selected' : ''}>${E(a.name)}</option>`).join('')}</select>
      <label>Source (clé Jira ou « manuel »)</label><input id="sbSrc" type="text" value="${E(e.source)}"><label>Règle / spécification</label><textarea id="sbR" rows="3">${E(e.regle)}</textarea>
      <label>Chemin (une étape par ligne : page | action | attendu)</label><textarea id="sbC" rows="4">${E(steps2txt(e.chemin))}</textarea>
      <label>✅ Validation : attendu</label><textarea id="sbV" rows="2">${E(e.validation.attendu)}</textarea>
      <label>▶ Exécution : préconditions et données</label><textarea id="sbX" rows="2">${E([e.execution.preconditions, e.execution.donnees].filter(Boolean).join('\n'))}</textarea>
      <label>🔬 Analyse : succès si…</label><textarea id="sbA" rows="2">${E(e.analyse.succes)}</textarea><label>🔬 Analyse : en cas d’échec, vérifier…</label><textarea id="sbA2" rows="2">${E(e.analyse.verifier || e.analyse.echec)}</textarea>
      <div style="display:flex;gap:6px;margin-top:6px"><button id="sbSave" type="button">💾 Enregistrer</button><button id="sbCancel" type="button" style="background:#64748b">Annuler</button></div></div>`;
    $q('sbCancel').onclick = () => { $q('sbForm').innerHTML = ''; };
    $q('sbSave').onclick = async () => {
      const g = (id) => $q(id).value, ids = ac.agents.map(a => a.id), cur = await listSiteBase();
      const n = sbSanitize({ ...(f || {}), kind: g('sbK'), titre: g('sbT'), squad: g('sbS'), source: g('sbSrc'), regle: g('sbR'), chemin: txt2steps(g('sbC')), validation: { attendu: g('sbV') }, execution: { ...(f ? f.execution : {}), preconditions: g('sbX'), donnees: '' }, analyse: { succes: g('sbA'), verifier: g('sbA2') }, status: f ? 'propose' : 'valide', warns: f ? f.warns : [] }, ids);
      if (!n.titre) { msg('Donne un titre à la fiche.', true); return; }
      if (n.status === 'rejete') { msg('La fiche ressemble à un secret (mot de passe, clé) : retire-le.', true); return; }
      await saveSiteBase(f ? cur.map(x => x.id === f.id ? n : x) : [...cur, n]); $q('sbForm').innerHTML = '';
      msg(f ? '✔ Fiche modifiée : à revalider (✅) pour que les agents la lisent.' : '✔ Fiche ajoutée et validée (saisie à la main).'); draw();
    };
  }
  $q('sbAdd').onclick = () => form(null);
  $q('sbGo').onclick = async () => {
    const b = $q('sbGo'); b.disabled = true;
    try { const r = await analyzeJiraForSiteBase($q('sbIn').value, (t) => msg(t)); msg(`✔ ${r.keys.length} ticket(s) lus (lecture seule) : ${r.added} fiche(s) proposée(s)${r.skipped ? ', ' + r.skipped + ' déjà connue(s)' : ''}. Relis-les puis valide (✅) celles que les agents doivent lire.${r.notes.length ? ' ⚠ ' + r.notes.join(' ; ') : ''}`); }
    catch (e) { msg('⚠ ' + e.message, true); }
    b.disabled = false; draw();
  };
  $q('sbExp').onclick = async () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify({ format: 'qa-agent-sitebase', version: 1, exportedAt: new Date().toISOString(), fiches: await listSiteBase() }, null, 2)], { type: 'application/json' })); a.download = 'base-metier-' + new Date().toISOString().slice(0, 10) + '.json'; a.click(); };
  $q('sbImp').onclick = () => $q('sbFile').click();
  $q('sbFile').onchange = async (ev) => {
    const file = ev.target.files[0]; ev.target.value = ''; if (!file) return;
    try {
      const j = JSON.parse(await file.text()); if (!j || j.format !== 'qa-agent-sitebase' || !Array.isArray(j.fiches)) throw new Error('ce fichier n’est pas un export de base métier');
      const ids = (await getAgentsConfig()).agents.map(a => a.id), cur = await listSiteBase(), have = new Set(cur.map(x => x.id));
      const inc = j.fiches.slice(0, SB_MAX).map(x => sbSanitize({ ...x, status: x.status === 'valide' ? 'propose' : x.status }, ids)).filter(x => x.titre && x.status !== 'rejete' && !have.has(x.id));
      await saveSiteBase([...cur, ...inc]); msg(`✔ ${inc.length} fiche(s) importée(s), à relire : les fiches importées repassent « à relire » avant d’être lues par les agents.`); draw();
    } catch (e) { msg('⚠ Import impossible : ' + e.message, true); }
  };
  $q('sbRoute').onclick = async () => {
    const list = (await listSiteBase()).filter(f => f.status === 'valide'), rb = $q('sbRouteBox');
    if (!list.length) { rb.innerHTML = '<div class="mut">Aucune fiche validée : rien à acheminer.</div>'; return; }
    const td = 'style="border:1px solid var(--bd);padding:3px 5px;vertical-align:top;font-size:12px"';
    rb.innerHTML = `<div style="overflow:auto"><table style="border-collapse:collapse;width:100%"><tr><th ${td}>Fiche</th><th ${td}>🧭 Chemin</th><th ${td}>✅ Validation</th><th ${td}>▶ Exécution</th><th ${td}>🔬 Analyse</th></tr>${list.map(f => `<tr><td ${td}><b>${E(f.titre)}</b><br>${E(f.source)}</td><td ${td}>${f.chemin.map(s => E(s.ordre + '. ' + [s.page, s.action].filter(Boolean).join(' — '))).join('<br>') || '—'}</td><td ${td}>${E(f.validation.attendu) || '—'}</td><td ${td}>${E([f.execution.squad && 'squad ' + f.execution.squad, f.execution.preconditions, f.execution.donnees].filter(Boolean).join(' ; ')) || '—'}</td><td ${td}>${E([f.analyse.succes && 'succès : ' + f.analyse.succes, f.analyse.verifier && 'vérifier : ' + f.analyse.verifier].filter(Boolean).join(' ; ')) || '—'}</td></tr>`).join('')}</table></div>`;
  };
  draw();
}
