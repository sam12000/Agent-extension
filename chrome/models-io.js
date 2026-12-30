// Modèles : import / export du parcours Smoke (étapes, modèles) et des agents (JSON, Markdown, HTML).
// Aucun identifiant, mot de passe ni jeton n’est exporté.
const MDL_FORMAT = 'qa-agent-models';
const MDL_SECRET_KEY = /pass|token|secret|key|cred/i;
function mdlClean(o) {
  if (Array.isArray(o)) return o.map(mdlClean);
  if (o && typeof o === 'object') {
    const out = {};
    Object.entries(o).forEach(([k, v]) => { if (!MDL_SECRET_KEY.test(k)) out[k] = mdlClean(v); });
    return out;
  }
  return o;
}
function mdlStep(s) {
  return { kind: s.kind, id: s.id, cible: s.cible || '', valeur: s.valeur || '', saveAs: s.saveAs || '', libelle: s.libelle || '', label: s.label || '', enabled: s.enabled !== false };
}
async function mdlBuild() {
  const withSmoke = document.getElementById('mdlSmoke').checked, withAgents = document.getElementById('mdlAgents').checked;
  const st = await chrome.storage.local.get(['smokeSteps', 'smokeTemplates', 'smokeView']);
  const m = { format: MDL_FORMAT, version: 1, exportedAt: new Date().toISOString() };
  if (withSmoke) m.smoke = { steps: (st.smokeSteps || []).map(mdlStep), templates: (st.smokeTemplates || []).map(t => ({ id: t.id, name: t.name, steps: (t.steps || []).map(mdlStep), at: t.at })), view: st.smokeView || 'compact' };
  if (withAgents) {
    const c = await getAgentsConfig();
    m.agents = mdlClean({ agents: c.agents, sites: c.sites, activeId: c.activeId, basePrompts: c.basePrompts });
  }
  return m;
}
/** Représentation neutre : blocs convertis ensuite en Markdown ou en HTML. */
function mdlBlocks(m) {
  const B = [];
  const cell = (v) => String(v ?? '');
  B.push({ t: 'h', l: 1, x: 'Modèles QA007' }, { t: 'p', x: 'Exporté le ' + new Date(m.exportedAt).toLocaleString((self.qaLoc ? self.qaLoc() : 'fr-FR')) + ' (format ' + m.format + ' v' + m.version + ').' });
  if (m.smoke) {
    B.push({ t: 'h', l: 2, x: 'Parcours Smoke' });
    B.push({ t: 'p', x: 'Affichage par défaut : ' + m.smoke.view + '.' });
    B.push({ t: 'table', head: ['#', 'Actif', 'Type', 'Cible', 'Valeur', 'Variable', 'Libellé'], rows: m.smoke.steps.map((s, i) => [i + 1, s.enabled ? 'oui' : 'non', s.kind, s.cible, s.valeur, s.saveAs, s.label]) });
    B.push({ t: 'h', l: 2, x: 'Modèles Smoke (' + m.smoke.templates.length + ')' });
    m.smoke.templates.forEach(t => {
      B.push({ t: 'h', l: 3, x: t.name + ' (' + t.steps.length + ' étape(s))' });
      B.push({ t: 'table', head: ['#', 'Type', 'Cible', 'Valeur', 'Variable', 'Libellé'], rows: t.steps.map((s, i) => [i + 1, s.kind, s.cible, s.valeur, s.saveAs, s.label]) });
    });
  }
  if (m.agents) {
    B.push({ t: 'h', l: 2, x: 'Agents (' + m.agents.agents.length + ')' });
    B.push({ t: 'p', x: 'Agent actif : ' + (m.agents.activeId || '—') + '.' });
    m.agents.agents.forEach(a => {
      B.push({ t: 'h', l: 3, x: (a.name || a.label || a.id || 'Agent') + (a.id ? ' (' + a.id + ')' : '') });
      const kv = [], longs = [];
      Object.entries(a).forEach(([k, v]) => {
        if (v && typeof v === 'object') longs.push([k, JSON.stringify(v, null, 2)]);
        else if (String(v ?? '').length > 80 || String(v).includes('\n')) longs.push([k, String(v)]);
        else kv.push([k, cell(v)]);
      });
      if (kv.length) B.push({ t: 'kv', items: kv });
      longs.forEach(([k, v]) => { B.push({ t: 'p', x: '**' + k + '**' }); B.push({ t: 'code', x: v }); });
    });
    B.push({ t: 'h', l: 2, x: 'Sites' });
    B.push({ t: 'table', head: ['Id', 'Libellé', 'URL', 'Compte'], rows: m.agents.sites.map(s => [s.id, s.label, s.url, s.account]) });
    if (m.agents.basePrompts) {
      B.push({ t: 'h', l: 2, x: 'Prompts de base' });
      Object.entries(m.agents.basePrompts).forEach(([k, v]) => { B.push({ t: 'h', l: 3, x: k }); B.push({ t: 'code', x: String(v) }); });
    }
  }
  return B;
}
const mdEsc = (s) => String(s ?? '').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
function mdlToMarkdown(m) {
  return mdlBlocks(m).map(b => {
    if (b.t === 'h') return '#'.repeat(b.l) + ' ' + b.x;
    if (b.t === 'p') return b.x;
    if (b.t === 'code') return '```\n' + b.x + '\n```';
    if (b.t === 'kv') return b.items.map(([k, v]) => '- **' + k + '** : ' + String(v).replace(/\r?\n/g, ' ')).join('\n');
    if (b.t === 'table') return ['| ' + b.head.map(mdEsc).join(' | ') + ' |', '|' + b.head.map(() => ' --- ').join('|') + '|', ...b.rows.map(r => '| ' + r.map(mdEsc).join(' | ') + ' |')].join('\n');
    return '';
  }).join('\n\n') + '\n';
}
const htEsc = (s) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
function mdlToHtml(m) {
  const body = mdlBlocks(m).map(b => {
    if (b.t === 'h') return `<h${b.l}>${htEsc(b.x)}</h${b.l}>`;
    if (b.t === 'p') return `<p>${htEsc(b.x).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')}</p>`;
    if (b.t === 'code') return `<pre><code>${htEsc(b.x)}</code></pre>`;
    if (b.t === 'kv') return `<table><tbody>${b.items.map(([k, v]) => `<tr><th>${htEsc(k)}</th><td>${htEsc(v)}</td></tr>`).join('')}</tbody></table>`;
    if (b.t === 'table') return `<table><thead><tr>${b.head.map(h => `<th>${htEsc(h)}</th>`).join('')}</tr></thead><tbody>${b.rows.map(r => `<tr>${r.map(c => `<td>${htEsc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
    return '';
  }).join('\n');
  return `<!doctype html>\n<html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Modèles QA007</title>\n<style>body{font:14px system-ui,sans-serif;margin:24px;color:#1d1d1d;max-width:1100px}h1{color:#e31e24}table{border-collapse:collapse;width:100%;margin:8px 0 16px;font-size:13px}th,td{border:1px solid #ddd;padding:5px 7px;text-align:left;vertical-align:top}thead th{background:#f3f4f6}pre{background:#f6f6f8;padding:10px;border-radius:6px;overflow:auto;white-space:pre-wrap}@media (prefers-color-scheme:dark){body{background:#151518;color:#e8e8ea}th,td{border-color:#333}thead th{background:#222}pre{background:#1e1e22}}</style></head>\n<body>\n${body}\n</body></html>\n`;
}
function mdlDownload(name, mime, text) {
  const url = URL.createObjectURL(new Blob([text], { type: mime + ';charset=utf-8' }));
  const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 1000);
}
function mdlMsg(t) { document.getElementById('mdlMsg').textContent = t; }
async function mdlExport(kind) {
  try {
    const m = await mdlBuild();
    if (!m.smoke && !m.agents) { mdlMsg('Coche au moins un élément à inclure.'); return; }
    const stamp = new Date().toISOString().slice(0, 10);
    if (kind === 'json') mdlDownload('modeles-qa-agent-' + stamp + '.json', 'application/json', JSON.stringify(m, null, 2));
    if (kind === 'md') mdlDownload('modeles-qa-agent-' + stamp + '.md', 'text/markdown', mdlToMarkdown(m));
    if (kind === 'html') mdlDownload('modeles-qa-agent-' + stamp + '.html', 'text/html', mdlToHtml(m));
    mdlMsg('✔ Export ' + kind.toUpperCase() + ' prêt.');
  } catch (e) { mdlMsg('⚠️ Export impossible : ' + e.message); }
}
async function mdlImportFile(file) {
  try {
    if (/\.md$|\.html?$/i.test(file.name)) { mdlMsg('⚠️ L’import se fait depuis un fichier JSON exporté par cette page (Markdown et HTML sont en lecture seule).'); return; }
    const m = JSON.parse(await file.text());
    if (!m || m.format !== MDL_FORMAT) { mdlMsg('⚠️ Ce fichier n’est pas un export de modèles QA007.'); return; }
    const parts = [];
    if (m.smoke) parts.push(m.smoke.steps.length + ' étape(s) Smoke', (m.smoke.templates || []).length + ' modèle(s) Smoke');
    if (m.agents) parts.push((m.agents.agents || []).length + ' agent(s)');
    if (!confirm('Importer ' + parts.join(', ') + ' ?\nLes étapes Smoke actuelles seront remplacées ; les modèles et agents portant le même identifiant seront remplacés.')) { mdlMsg('Import annulé.'); return; }
    if (m.smoke) {
      const steps = (m.smoke.steps || []).filter(s => s && s.kind).map(s => ({ ...mdlStep(s), uid: 'I-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), sig: undefined }));
      const cur = (await chrome.storage.local.get('smokeTemplates')).smokeTemplates || [];
      const incoming = (m.smoke.templates || []).filter(t => t && t.id && Array.isArray(t.steps));
      const merged = [...cur.filter(t => !incoming.some(x => x.id === t.id)), ...incoming];
      await chrome.storage.local.set({ smokeSteps: steps, smokeTemplates: merged, smokeView: ['compact', 'numbered', 'table', 'detail', 'cards'].includes(m.smoke.view) ? m.smoke.view : 'compact' });
    }
    if (m.agents && Array.isArray(m.agents.agents)) {
      const c = await getAgentsConfig();
      const ids = new Set(m.agents.agents.map(a => a.id));
      const next = { ...c, agents: [...c.agents.filter(a => !ids.has(a.id)), ...m.agents.agents.filter(a => a && a.id)], activeId: m.agents.activeId || c.activeId };
      if (Array.isArray(m.agents.sites) && m.agents.sites.length) next.sites = mdlClean(m.agents.sites);
      if (m.agents.basePrompts && typeof m.agents.basePrompts === 'object') next.basePrompts = { ...c.basePrompts, ...m.agents.basePrompts };
      await saveAgentsConfig(next);
    }
    mdlMsg('✔ Import terminé : ' + parts.join(', ') + '. Recharge le Smoke pour voir les étapes.');
  } catch (e) { mdlMsg('⚠️ Import impossible : ' + e.message); }
}
document.getElementById('mdlJson').addEventListener('click', () => mdlExport('json'));
document.getElementById('mdlMd').addEventListener('click', () => mdlExport('md'));
document.getElementById('mdlHtml').addEventListener('click', () => mdlExport('html'));
document.getElementById('mdlImport').addEventListener('click', () => document.getElementById('mdlFile').click());
document.getElementById('mdlFile').addEventListener('change', (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) mdlImportFile(f); });
