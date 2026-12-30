// 🧠 Prompts : export et import du paramétrage (consignes personnalisées de l'IA + consignes des squads).
// Format JSON ré-importable (qa-agent-prompts) et Markdown de lecture. Aucun secret : les textes qui ressemblent à un
// mot de passe, un jeton ou une clé sont écartés à l'export comme à l'import ; les jeux de données des squads sont exclus par défaut.
const PIO_FORMAT = 'qa-agent-prompts';
const PIO_SQUAD_FIELDS = ['scope', 'execHints', 'designRules', 'jiraJql'];
const PIO_MAX = 60000;
const PIO_SECRET = /(password|mot de passe|mdp|passwd|token|api[_ -]?key|secret)\s*[:=]\s*\S{6,}|\bsk-[A-Za-z0-9_-]{20,}|\bAIza[0-9A-Za-z_-]{30,}|\bAKIA[0-9A-Z]{16}\b|-----BEGIN [A-Z ]*PRIVATE KEY/i;
const pioEl = (id) => document.getElementById(id);
const pioMsg = (t, bad) => { const m = pioEl('pioMsg'); m.textContent = t; m.style.color = bad ? '#b91c1c' : 'var(--mut)'; };
const pioEsc = (t) => String(t ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
/** Empreinte courte du prompt d'origine : permet de prévenir quand l'original a changé depuis l'export. */
function pioSig(t) { let h = 5381; const s = String(t || ''); for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36); }
const pioVersion = () => { try { return chrome.runtime.getManifest().version; } catch (_) { return ''; } };

async function pioBuild(withTestData) {
  const cfg = await getPromptCfg(), skipped = [];
  const prompts = [];
  for (const d of PROMPT_DEFS) {
    const text = await getPromptOverride(d.key);
    if (text && PIO_SECRET.test(text)) { skipped.push(d.label + ' (ressemble à un secret)'); continue; }
    prompts.push({ key: d.key, label: d.label, modified: !!text, text: text || '', originalSig: pioSig(defaultPrompt(d.key)) });
  }
  const ac = await getAgentsConfig();
  const fields = withTestData ? [...PIO_SQUAD_FIELDS, 'testData'] : PIO_SQUAD_FIELDS;
  const squads = (ac.agents || []).map(a => {
    const o = { id: a.id, name: a.name || '', icon: a.icon || '' };
    fields.forEach(f => { o[f] = String(a[f] || ''); });
    const bad = fields.find(f => PIO_SECRET.test(o[f]));
    if (bad) { skipped.push('Squad « ' + (a.name || a.id) + ' » champ ' + bad + ' (ressemble à un secret)'); return null; }
    return o;
  }).filter(Boolean);
  const basePrompts = {}; Object.entries(ac.basePrompts || {}).forEach(([k, v]) => { if (v && typeof v === 'string' && !PIO_SECRET.test(v)) basePrompts[k] = v; });
  return { format: PIO_FORMAT, version: 1, appVersion: pioVersion(), exportedAt: new Date().toISOString(), prompts, squads, basePrompts, skipped };
}
function pioMarkdown(m) {
  const L = ['# Prompts QA007', '', `Exporté le ${new Date(m.exportedAt).toLocaleString((self.qaLoc ? self.qaLoc() : 'fr-FR'))} (QA007 ${m.appVersion}).`, ''];
  m.prompts.forEach(p => { L.push(`## ${p.label}`, `Clé : \`${p.key}\` — ${p.modified ? 'version personnalisée' : 'version d’origine (non modifiée)'}`, ''); if (p.modified) L.push('```text', p.text, '```', ''); });
  if (m.squads.length) { L.push('# Consignes des squads', ''); m.squads.forEach(s => { L.push(`## ${s.icon} ${s.name} (\`${s.id}\`)`, ''); PIO_SQUAD_FIELDS.concat(['testData']).forEach(f => { if (s[f]) L.push(`**${f}** :`, '', s[f], ''); }); }); }
  return L.join('\n');
}
/** Markdown des prompts ACTUELS COMPLETS : texte réellement utilisé (version personnalisée sinon version d'origine), + consignes des squads. */
async function pioEffective() {
  const L = ['# Prompts actuels de QA007 (texte complet réellement utilisé)', '', `Exporté le ${new Date().toLocaleString((self.qaLoc ? self.qaLoc() : 'fr-FR'))} (QA007 ${pioVersion()}).`, ''], skipped = [];
  for (const d of PROMPT_DEFS) {
    const over = await getPromptOverride(d.key), text = over || defaultPrompt(d.key);
    if (PIO_SECRET.test(text)) { skipped.push(d.label); continue; }
    L.push(`## ${d.label}`, `Clé : \`${d.key}\` — ${over ? 'version personnalisée' : 'version d’origine'}`, '', '```text', text, '```', '');
  }
  const ac = await getAgentsConfig();
  L.push('# Consignes des squads', '');
  (ac.agents || []).forEach(a => {
    const blocks = PIO_SQUAD_FIELDS.filter(f => a[f] && !PIO_SECRET.test(String(a[f])));
    if (blocks.length) { L.push(`## ${a.icon || ''} ${a.name || a.id} (\`${a.id}\`)`, ''); blocks.forEach(f => L.push(`**${f}** :`, '', String(a[f]), '')); }
  });
  return { text: L.join('\n'), skipped };
}
function pioDownload(name, mime, text) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: mime + ';charset=utf-8' })); a.download = name; a.click(); }
async function pioExport(kind) {
  try {
    const m = await pioBuild(pioEl('pioTestData').checked), stamp = new Date().toISOString().slice(0, 10);
    if (kind === 'full') { const f = await pioEffective(); pioDownload('prompts-actuels-complets-' + stamp + '.md', 'text/markdown', f.text); pioMsg('✔ Prompts actuels complets exportés (texte réellement utilisé, défauts inclus).' + (f.skipped.length ? ' ⚠ Écartés (secret probable) : ' + f.skipped.join(' ; ') : '')); return; }
    if (kind === 'json') pioDownload('prompts-qa-agent-' + stamp + '.json', 'application/json', JSON.stringify(m, null, 2));
    else pioDownload('prompts-qa-agent-' + stamp + '.md', 'text/markdown', pioMarkdown(m));
    pioMsg(`✔ Export ${kind.toUpperCase()} prêt : ${m.prompts.filter(p => p.modified).length} prompt(s) personnalisé(s) sur ${m.prompts.length}, ${m.squads.length} squad(s).` + (m.skipped.length ? ` ⚠ Écartés (secret probable) : ${m.skipped.join(' ; ')}.` : ''));
  } catch (e) { pioMsg('⚠ Export impossible : ' + e.message, true); }
}

/** Lit un export Markdown (voir pioMarkdown / pioEffective) : « ## Titre », « Clé : `clé` — … », bloc ```text ; puis « # Consignes des squads » avec « ## … (`id`) » et « **champ** : ». */
function pioParseMd(md) {
  const lines = String(md || '').replace(/\r/g, '').split('\n'), prompts = [], squads = [], warn = [];
  let i = 0, inSquads = false, curTitle = '';
  while (i < lines.length) {
    const l = lines[i];
    if (/^#\s+Consignes des squads/i.test(l)) { inSquads = true; i++; continue; }
    if (!inSquads) {
      if (/^##\s+/.test(l)) curTitle = l.replace(/^##\s+/, '').trim();
      const k = /^Cl[ée]\s*:\s*`([^`]+)`/.exec(l);
      if (k) {
        let j = i + 1; while (j < lines.length && !/^```/.test(lines[j]) && !/^##?\s/.test(lines[j])) j++;
        if (j < lines.length && /^```/.test(lines[j])) {
          const buf = []; j++; while (j < lines.length && lines[j].trim() !== '```') buf.push(lines[j++]);
          prompts.push({ key: k[1], label: curTitle, text: buf.join('\n').trim() }); i = j;
        } else prompts.push({ key: k[1], label: curTitle, text: '' }); // « version d'origine » sans texte : aucun changement
      }
    } else {
      const h = /^##\s+.*\(`([^`]+)`\)\s*$/.exec(l);
      if (h) {
        const sq = { id: h[1] }; i++; let cur = null, buf = [];
        const flush = () => { if (cur) sq[cur] = buf.join('\n').trim(); cur = null; buf = []; };
        while (i < lines.length && !/^##?\s/.test(lines[i])) {
          const f = /^\*\*(\w+)\*\*\s*:\s*$/.exec(lines[i]);
          if (f) { flush(); cur = f[1]; } else if (cur) buf.push(lines[i]);
          i++;
        }
        flush(); squads.push(sq); continue;
      }
    }
    i++;
  }
  return { format: PIO_FORMAT, version: 1, appVersion: (/QA007 ([\d.]+)/.exec(md) || [])[1] || '?', prompts, squads, fromMd: true };
}
let pioPending = null;
/** Lit le fichier, le vérifie et affiche ce qui changerait. Rien n'est écrit avant « Appliquer ». */
async function pioPreview(file) {
  pioPending = null; pioEl('pioPreview').innerHTML = '';
  try {
    const isMd = /\.(md|markdown|txt)$/i.test(file.name);
    if (!isMd && !/\.json$/i.test(file.name)) { pioMsg('⚠ Formats acceptés : .json ou .md (exports de cet écran).', true); return; }
    if (file.size > 3e6) { pioMsg('⚠ Fichier trop volumineux (3 Mo maximum).', true); return; }
    let m;
    if (isMd) { m = pioParseMd(await file.text()); if (!m.prompts.length && !m.squads.length) { pioMsg('⚠ Aucun prompt reconnu : le Markdown doit suivre le format exporté (« ## Titre », « Clé : `clé` », bloc ```text).', true); return; } }
    else { try { m = JSON.parse(await file.text()); } catch (_) { pioMsg('⚠ Fichier JSON illisible.', true); return; } }
    if (!m || m.format !== PIO_FORMAT || !Array.isArray(m.prompts)) { pioMsg('⚠ Ce fichier n’est pas un export de prompts QA007.', true); return; }
    if (await promptsLocked()) { pioMsg('🔒 Prompts réservés à l’administratrice d’équipe : déverrouille le mode administratrice pour importer.', true); return; }
    const cur = await getPromptCfg(), rows = [], set = {}, warn = [];
    for (const p of m.prompts) {
      const d = PROMPT_DEFS.find(x => x.key === p.key);
      if (!d) { warn.push(`clé inconnue ignorée : ${String(p.key).slice(0, 40)}`); continue; }
      const text = typeof p.text === 'string' ? p.text.trim() : '';
      const textIsDefault = m.fromMd && text && text === String(defaultPrompt(p.key)).trim();
      if (textIsDefault) { rows.push({ key: p.key, label: d.label, state: String(cur[p.key] || '').trim() ? 'retour à l’original' : 'identique', orig: '' }); set[p.key] = ''; continue; }
      if (text.length > PIO_MAX) { warn.push(`${d.label} : texte trop long (> ${PIO_MAX} caractères), ignoré`); continue; }
      if (text && PIO_SECRET.test(text)) { warn.push(`${d.label} : ressemble à un secret, ignoré`); continue; }
      if (p.key === 'smoke' && /"etapes"\s*:\s*\[\s*\{\s*"action"/.test(text) && !/"kind"/.test(text)) warn.push('Smoke : ce prompt demande des étapes {action, attendu} alors que le popup lit {kind, cible, valeur} — le parcours Smoke serait mal interprété. Utilise « ✨ Appliquer le jeu de prompts amélioré » ou corrige le format.');
      if (p.key === 'execution' && text.length > 15000) warn.push('Exécution : ' + text.length + ' caractères envoyés à chaque action (≈ ' + Math.round(text.length / 3.5) + ' jetons) : coût et lenteur accrus.');
      if (p.key === 'execution' && /jamais un paiement/i.test(text) && !/AUTORISATION EXCEPTIONNELLE/.test(text)) warn.push('Exécution : interdit tout paiement sans prévoir l’exception « 💳 hors production » : la case du panneau serait ignorée par l’agent.');
      const before = String(cur[p.key] || '').trim();
      const state = text === before ? 'identique' : !text ? 'retour à l’original' : before ? 'remplacé' : 'nouveau';
      const orig = p.originalSig && p.originalSig !== pioSig(defaultPrompt(p.key)) && text ? '⚠ le prompt d’origine a changé depuis l’export : relis ta version' : '';
      rows.push({ key: p.key, label: d.label, state, orig }); set[p.key] = text;
    }
    const ac = await getAgentsConfig(), sq = [];
    (Array.isArray(m.squads) ? m.squads : []).forEach(s => {
      const a = s && (ac.agents || []).find(x => x.id === s.id);
      if (!a) { if (s && s.id) warn.push(`squad « ${String(s.id).slice(0, 30)} » absente ici, ignorée`); return; }
      const upd = {}; let n = 0;
      [...PIO_SQUAD_FIELDS, 'testData'].forEach(f => { if (typeof s[f] !== 'string' || s[f].length > PIO_MAX) return; if (PIO_SECRET.test(s[f])) { warn.push(`squad ${s.id}.${f} : ressemble à un secret, ignoré`); return; } if (s[f] !== String(a[f] || '')) { upd[f] = s[f]; n++; } });
      if (n) sq.push({ id: s.id, name: a.name, upd });
    });
    pioPending = { set, squads: sq, file: file.name };
    const chg = rows.filter(r => r.state !== 'identique').length;
    pioEl('pioPreview').innerHTML = `<div style="margin:8px 0;padding:8px;border:1px solid var(--bd);border-radius:8px"><b>Aperçu de l’import</b> — ${pioEsc(file.name)} (QA007 ${pioEsc(m.appVersion || '?')})
      <table style="border-collapse:collapse;width:100%;font-size:12px;margin:6px 0">${rows.map(r => `<tr><td style="border:1px solid var(--bd);padding:2px 5px">${pioEsc(r.label)}</td><td style="border:1px solid var(--bd);padding:2px 5px"><b>${pioEsc(r.state)}</b>${r.orig ? '<br>' + pioEsc(r.orig) : ''}</td></tr>`).join('')}</table>
      ${sq.length ? `<div>Squads modifiées : ${sq.map(s => pioEsc(s.name || s.id) + ' (' + Object.keys(s.upd).join(', ') + ')').join(' ; ')}</div>` : '<div>Aucune squad modifiée.</div>'}
      ${warn.length ? `<div style="color:#a16207;margin-top:4px">⚠ ${warn.map(pioEsc).join('<br>⚠ ')}</div>` : ''}
      <label style="display:flex;gap:6px;align-items:center;font-weight:400;margin-top:6px"><input id="pioReplace" type="checkbox" style="width:auto"> Remplacer tout : les prompts absents du fichier reviennent à la version d’origine</label>
      <div style="display:flex;gap:6px;margin-top:6px"><button id="pioApply" type="button">✅ Appliquer l’import (${chg} prompt(s), ${sq.length} squad(s))</button><button id="pioCancel" type="button" style="background:#64748b">Annuler</button></div></div>`;
    pioEl('pioApply').onclick = pioApply; pioEl('pioCancel').onclick = () => { pioPending = null; pioEl('pioPreview').innerHTML = ''; pioMsg('Import annulé : rien n’a été modifié.'); };
    pioMsg(chg || sq.length ? 'Vérifie l’aperçu puis clique sur « Appliquer ». Une sauvegarde est faite pour pouvoir annuler.' : 'Rien à changer : le fichier correspond à la configuration actuelle.');
  } catch (e) { pioMsg('⚠ Import impossible : ' + e.message, true); }
}
async function pioApply() {
  if (!pioPending) return;
  try {
    if (await promptsLocked()) { pioMsg('🔒 Prompts réservés à l’administratrice d’équipe.', true); return; }
    const cur = await getPromptCfg(), ac = await getAgentsConfig();
    const backup = { at: new Date().toISOString(), promptsCfg: cur, squads: ac.agents.map(a => ({ id: a.id, ...Object.fromEntries([...PIO_SQUAD_FIELDS, 'testData'].map(f => [f, a[f] || ''])) })) };
    await chrome.storage.local.set({ promptsBackup: backup });
    const next = pioEl('pioReplace').checked ? {} : { ...cur };
    Object.entries(pioPending.set).forEach(([k, v]) => { next[k] = v; });
    await chrome.storage.local.set({ promptsCfg: next });
    if (pioPending.squads.length) {
      const agents = ac.agents.map(a => { const u = pioPending.squads.find(s => s.id === a.id); return u ? { ...a, ...u.upd } : a; });
      await saveAgentsConfig({ ...ac, agents });
    }
    pioPending = null; pioEl('pioPreview').innerHTML = '';
    pioMsg('✔ Import appliqué. Sauvegarde de l’état précédent gardée : « ↩ Annuler le dernier import ».'); pioEl('pioUndo').hidden = false;
    if (typeof renderPrompts === 'function') renderPrompts();
  } catch (e) { pioMsg('⚠ Import impossible : ' + e.message, true); }
}
async function pioUndo() {
  try {
    const { promptsBackup: b } = await chrome.storage.local.get('promptsBackup');
    if (!b) { pioMsg('Aucune sauvegarde à restaurer.', true); return; }
    if (await promptsLocked()) { pioMsg('🔒 Prompts réservés à l’administratrice d’équipe.', true); return; }
    await chrome.storage.local.set({ promptsCfg: b.promptsCfg || {} });
    const ac = await getAgentsConfig();
    await saveAgentsConfig({ ...ac, agents: ac.agents.map(a => { const s = (b.squads || []).find(x => x.id === a.id); return s ? { ...a, ...Object.fromEntries([...PIO_SQUAD_FIELDS, 'testData'].map(f => [f, s[f]])) } : a; }) });
    await chrome.storage.local.remove('promptsBackup'); pioEl('pioUndo').hidden = true;
    pioMsg('↩ État d’avant l’import restauré (' + new Date(b.at).toLocaleString((self.qaLoc ? self.qaLoc() : 'fr-FR')) + ').'); if (typeof renderPrompts === 'function') renderPrompts();
  } catch (e) { pioMsg('⚠ Restauration impossible : ' + e.message, true); }
}
pioEl('pioJson').addEventListener('click', () => pioExport('json'));
pioEl('pioMd').addEventListener('click', () => pioExport('md'));
pioEl('pioFull').addEventListener('click', () => pioExport('full'));
pioEl('pioPreset').addEventListener('click', () => {
  const m = { format: PIO_FORMAT, version: 1, appVersion: pioVersion(), prompts: Object.entries(PIO_PRESET.prompts).map(([key, text]) => ({ key, text })), squads: PIO_PRESET.squads };
  pioPreview(new File([JSON.stringify(m)], 'jeu-de-prompts-ameliore.json', { type: 'application/json' }));
});
pioEl('pioImport').addEventListener('click', () => pioEl('pioFile').click());
pioEl('pioFile').addEventListener('change', (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) pioPreview(f); });
pioEl('pioUndo').addEventListener('click', pioUndo);
chrome.storage.local.get('promptsBackup').then(({ promptsBackup }) => { pioEl('pioUndo').hidden = !promptsBackup; }).catch(() => { /* hors extension */ });
