// 🧠 Base de connaissances de l'outil : UN paramètre qui enrichit la compréhension de tous les agents.
// Elle ne crée rien de nouveau : elle rassemble ce qui est DÉJÀ validé ou fourni par la testeuse —
// fichiers importés, repérage du site, consignes/règles de gestion, fiches de fonctions, fiches métier validées (issues de Jira),
// scénarios enregistrés et cas validés — et les injecte d'un seul bloc dans les prompts (conception, exécution, mécanicien, smoke).
// Réglage « kbCfg » : { enabled, sources:{files,rules,functions,sitebase,scenarios} } (tout actif par défaut).
const KB_SOURCES = {
  files: ['📚 Fichiers importés et repérage du site', 'Importés dans la page Agents'],
  rules: ['📏 Règles de gestion et consignes', 'Consignes de la testeuse (popins, blocages…)'],
  functions: ['🧩 Fiches de fonctions', 'Connexion, calcul, logique de test…'],
  sitebase: ['🗺️ Fiches métier validées', 'Issues de l’analyse Jira ou saisies à la main (validées)'],
  scenarios: ['🎬 Scénarios enregistrés (cas validés)', 'Cas de test validés des scénarios sauvegardés']
};
async function kbCfg() {
  try { const { kbCfg: c = {} } = await chrome.storage.local.get('kbCfg'); return { enabled: c.enabled !== false, sources: { files: true, rules: true, functions: true, sitebase: true, scenarios: true, ...(c.sources || {}) } }; }
  catch (_) { return { enabled: true, sources: { files: true, rules: true, functions: true, sitebase: true, scenarios: true } }; }
}
async function kbSaveCfg(c) { await chrome.storage.local.set({ kbCfg: { enabled: c.enabled !== false, sources: c.sources || {} } }); }

/** Cas VALIDÉS des scénarios enregistrés, résumés (titre + étapes). Jamais les données saisies (identifiants, e-mails…). */
async function scenariosContext(maxChars = 3000) {
  let list = []; try { const r = await chrome.storage.local.get('scenarios'); list = Array.isArray(r.scenarios) ? r.scenarios : []; } catch (_) { return ''; }
  const secret = typeof SB_SECRET !== 'undefined' ? SB_SECRET : /password|mot de passe|token|secret/i;
  let out = '';
  for (const sc of list) {
    const cases = ((sc.suite && sc.suite.testCases) || []).filter(t => t.status === 'validated');
    for (const t of cases) {
      const steps = (t.steps || []).slice(0, 12).map(s => String(s.action || '').slice(0, 120) + (s.expected ? ' ⇒ ' + String(s.expected).slice(0, 100) : '')).join(' ; ');
      const line = `- [${sc.name || 'scénario'}] ${t.title || t.id} : ${steps}\n`;
      if (secret.test(line)) continue;
      if (out.length + line.length > maxChars) return out + '[… autres cas validés non affichés]\n';
      out += line;
    }
  }
  return out;
}

/** Bloc unique lu par les agents. `agent` = squad active (ou null). Renvoie '' si la base est désactivée. */
async function kbContext(agent, maxChars = 12000) {
  const c = await kbCfg(); if (!c.enabled) return '';
  const s = c.sources;
  let out = '';
  if (s.files || s.rules || s.functions) out += (typeof knowledgeContext === 'function' ? await knowledgeContext(maxChars, { files: s.files, rules: s.rules, funcs: s.functions }) : '');
  if (s.sitebase && typeof siteBaseContext === 'function') out += await siteBaseContext(agent, Math.min(6000, Math.round(maxChars * 0.5)));
  if (s.scenarios) { const t = await scenariosContext(3000); if (t) out += '## SCÉNARIOS ENREGISTRÉS ET VALIDÉS (parcours connus du site : réutilise-les, ne les réinvente pas)\n' + t + '\n'; }
  return out;
}

/** Comptage par source (pour la page Options). */
async function kbCounts() {
  const k = typeof listKnowledge === 'function' ? await listKnowledge() : [];
  const sb = typeof listSiteBase === 'function' ? await listSiteBase() : [];
  let sc = []; try { sc = (await chrome.storage.local.get('scenarios')).scenarios || []; } catch (_) {}
  return {
    files: [k.length, 'élément(s)'],
    rules: [(typeof listUserRules === 'function' ? (await listUserRules()).length : 0), 'consigne(s)'],
    functions: [(typeof listFunctionSheets === 'function' ? (await listFunctionSheets()).length : 0), 'fiche(s) ajoutée(s)'],
    sitebase: [sb.filter(f => f.status === 'valide').length, `validée(s) sur ${sb.length}`],
    scenarios: [sc.reduce((n, x) => n + ((x.suite && x.suite.testCases) || []).filter(t => t.status === 'validated').length, 0), 'cas validé(s)']
  };
}

/** Affiche le paramètre dans Options. */
async function renderKbBox(box) {
  if (!box) return;
  const E = (t) => String(t ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const c = await kbCfg(), n = await kbCounts();
  box.innerHTML = `<label style="display:flex;gap:8px;align-items:center;font-weight:600"><input id="kbOn" type="checkbox" style="width:auto"${c.enabled ? ' checked' : ''}> Enrichir la compréhension des agents avec la base de connaissances</label>
    <small>Ce qui est validé par l’outil ou fourni par toi est ajouté aux consignes des agents (conception des cas, exécution, mécanicien, Smoke). Rien d’autre : pas d’identifiant ni de donnée de test.</small>
    <div style="margin:8px 0">${Object.entries(KB_SOURCES).map(([k, [l, d]]) => `<label style="display:flex;gap:8px;align-items:center"><input class="kbSrc" data-k="${k}" type="checkbox" style="width:auto"${c.sources[k] ? ' checked' : ''}> <span>${l} — <b>${n[k][0]}</b> ${n[k][1]}<br><small>${d}</small></span></label>`).join('')}</div>
    <div style="display:flex;gap:6px;flex-wrap:wrap"><button id="kbPrev" type="button" style="background:#fff;color:#1d1d1d;border:1px solid #ccc">👁 Voir ce que lisent les agents</button><a href="agents.html" target="_blank" style="align-self:center;font-size:13px">📚 Importer des fichiers / fonctions (page Agents)</a></div>
    <div id="kbPreview" style="display:none;white-space:pre-wrap;font-size:12px;max-height:260px;overflow:auto;border:1px solid #ddd;border-radius:6px;padding:6px;margin-top:6px"></div>
    <h3 style="margin:12px 0 4px;font-size:15px">🗺️ Fiches métier : analyse de tickets Jira (lecture seule)</h3>
    <small>L’IA propose des règles, spécifications et parcours (chemin → validation → exécution → analyse), avec un extrait exact du ticket. Seules les fiches que tu valides entrent dans la base.</small>
    <div id="siteBaseBox"></div>`;
  const save = async () => { const s = {}; box.querySelectorAll('.kbSrc').forEach(i => { s[i.dataset.k] = i.checked; }); await kbSaveCfg({ enabled: box.querySelector('#kbOn').checked, sources: s }); };
  box.querySelector('#kbOn').onchange = save; box.querySelectorAll('.kbSrc').forEach(i => { i.onchange = save; });
  box.querySelector('#kbPrev').onclick = async () => { const p = box.querySelector('#kbPreview'), t = await kbContext(null, 12000); p.style.display = 'block'; p.textContent = t ? `(${t.length} caractères envoyés aux agents)\n\n` + t : 'Rien n’est envoyé : base désactivée ou vide.'; };
  if (typeof renderSiteBaseBox === 'function') renderSiteBaseBox(box.querySelector('#siteBaseBox'));
}
