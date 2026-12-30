// 💾 Dépôt local des résultats : un dossier de ton ordinateur choisi une fois (API File System Access).
// Arborescence : <dossier>/AAAA-MM-JJ/HHhMM-<scénario>/{rapport.html, resultats.csv, anomalies.csv, campagne.json}
//                <dossier>/historique.csv (une ligne par campagne) + <dossier>/index.html (tableau de bord du dépôt).
// Le dossier peut être un dépôt Git : les fichiers sont du texte (CSV, JSON, HTML), faciles à versionner.
// Aucune base de données : le navigateur garde seulement le « lien » vers le dossier (IndexedDB de l'extension).

const RS_DB = 'qa-agent-results';
const RS_KEY = 'dir';

function rsIdb() {
  return new Promise((res, rej) => {
    const r = indexedDB.open(RS_DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore('handles');
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
}
async function rsGetDir() {
  try {
    const db = await rsIdb();
    return await new Promise((res) => { const q = db.transaction('handles').objectStore('handles').get(RS_KEY); q.onsuccess = () => res(q.result || null); q.onerror = () => res(null); });
  } catch (_) { return null; }
}
async function rsSetDir(handle) {
  const db = await rsIdb();
  await new Promise((res, rej) => { const tx = db.transaction('handles', 'readwrite'); handle ? tx.objectStore('handles').put(handle, RS_KEY) : tx.objectStore('handles').delete(RS_KEY); tx.oncomplete = res; tx.onerror = () => rej(tx.error); });
  const { resultsStore = {} } = await chrome.storage.local.get('resultsStore');
  await chrome.storage.local.set({ resultsStore: { ...resultsStore, name: handle ? handle.name : '' } });
}
async function getResultsStoreConfig() {
  const { resultsStore = {} } = await chrome.storage.local.get('resultsStore');
  return { auto: true, name: '', ...resultsStore };
}

/** Choix du dossier (doit être appelé depuis un clic). */
async function rsPickDir() {
  if (!window.showDirectoryPicker) throw new Error('Ce navigateur (Firefox, Safari…) ne permet pas à une extension d’écrire dans un dossier : les résultats restent téléchargeables (bouton ⬇) et les exécutions programmées vont dans Téléchargements/QA-Agent. Pour le dépôt local, utilise Chrome ou Edge.');
  const h = await window.showDirectoryPicker({ id: 'qa-agent-resultats', mode: 'readwrite', startIn: 'documents' });
  if (!(await rsPermission(h, true))) throw new Error('Accès en écriture refusé pour ce dossier.');
  await rsSetDir(h);
  return h;
}

/** Droit d'écriture : vérifié, et redemandé si `interactive` (clic utilisateur requis par Chrome). */
async function rsPermission(h, interactive) {
  if (!h) return false;
  try {
    if (!h.queryPermission) return true;
    if ((await h.queryPermission({ mode: 'readwrite' })) === 'granted') return true;
    return interactive ? (await h.requestPermission({ mode: 'readwrite' })) === 'granted' : false;
  } catch (_) { return false; }
}
async function rsStatus() {
  const h = await rsGetDir();
  if (!h) return { configured: false };
  let granted = false; try { granted = h.queryPermission ? (await h.queryPermission({ mode: 'readwrite' })) === 'granted' : true; } catch (_) { /* dossier déplacé */ }
  return { configured: true, name: h.name, granted };
}

const rsSlug = (s) => String(s || 'campagne').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'campagne';

async function rsDir(root, parts) { let d = root; for (const p of parts) d = await d.getDirectoryHandle(p, { create: true }); return d; }
async function rsWrite(dir, name, content) {
  const fh = await dir.getFileHandle(name, { create: true });
  const w = await fh.createWritable(); await w.write(content); await w.close();
}
async function rsRead(dir, name) {
  try { return await (await (await dir.getFileHandle(name)).getFile()).text(); } catch (_) { return null; }
}

const RS_HIST_COLS = ['Date', 'Heure', 'Scénario / campagne', 'Déclencheur', 'Agent', 'Cas', 'PASS', 'FAIL', 'Bloqués', 'Anomalies', 'Verdict', 'Dossier'];
const rsCsv = (v) => '"' + String(v ?? '').replace(/"/g, '""') + '"';
function rsParseCsv(txt) {
  const rows = []; let row = [], cur = '', q = false;
  const t = String(txt || '').replace(/^﻿/, '');
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (q) { if (ch === '"' && t[i + 1] === '"') { cur += '"'; i++; } else if (ch === '"') q = false; else cur += ch; }
    else if (ch === '"') q = true; else if (ch === ';') { row.push(cur); cur = ''; } else if (ch === '\n') { row.push(cur.replace(/\r$/, '')); rows.push(row); row = []; cur = ''; } else cur += ch;
  }
  if (cur || row.length) { row.push(cur); rows.push(row); }
  return rows.filter(r => r.length > 1);
}

function rsIndexHtml(rows) {
  const e = (s) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const data = rows.slice(1).reverse();
  const tot = data.length, ok = data.filter(r => r[10] === 'PASS').length;
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Dépôt des résultats — QA007</title>
<style>body{margin:0;font:14px/1.5 system-ui,sans-serif;background:#f6f6f7;color:#1d1d1d}main{max-width:1100px;margin:0 auto;padding:24px 16px}h1{font-size:22px;margin:0 0 4px}.mut{color:#6b6b6b}
input{padding:6px 8px;border:1px solid #ddd;border-radius:6px;width:100%;max-width:360px;margin:12px 0}table{width:100%;border-collapse:collapse;background:#fff}th,td{border:1px solid #e3e3e6;padding:6px 8px;text-align:left;font-size:13px}th{background:#fafafa}
.b{display:inline-block;padding:1px 8px;border-radius:10px;font-size:11px;font-weight:700;color:#fff}.ok{background:#15803d}.ko{background:#e31e24}a{color:#0369a1}</style></head><body><main>
<h1>📁 Dépôt local des résultats — QA007</h1><div class="mut">${tot} campagne(s) · ${ok} PASS · ${tot - ok} FAIL · mis à jour le ${e(new Date().toLocaleString((self.qaLoc ? self.qaLoc() : 'fr-FR')))} · fichier historique.csv ouvrable dans Excel</div>
<input id="f" placeholder="Filtrer (scénario, date, verdict…)">
<table id="t"><tr>${RS_HIST_COLS.slice(0, 11).map(c => `<th>${e(c)}</th>`).join('')}<th>Rapport</th></tr>
${data.map(r => `<tr><td>${e(r[0])}</td><td>${e(r[1])}</td><td>${e(r[2])}</td><td>${e(r[3])}</td><td>${e(r[4])}</td><td>${e(r[5])}</td><td>${e(r[6])}</td><td>${e(r[7])}</td><td>${e(r[8])}</td><td>${e(r[9])}</td><td><span class="b ${r[10] === 'PASS' ? 'ok' : 'ko'}">${e(r[10])}</span></td><td><a href="${e(r[11])}/rapport.html">ouvrir</a> · <a href="${e(r[11])}/anomalies.csv">anomalies</a></td></tr>`).join('')}</table>
<script>f.oninput=()=>{const v=f.value.toLowerCase();[...t.rows].slice(1).forEach(r=>r.hidden=!r.textContent.toLowerCase().includes(v));};</script>
</main></body></html>`;
}

/** 🗑 Supprime du dépôt local le dossier d'une exécution (repérée par son heure de début) et sa ligne dans historique.csv / index.html. Retourne le nombre de dossiers supprimés. */
async function rsDeleteRun(startedAt) {
  const root = await rsGetDir(); if (!root || !startedAt) return 0;
  if (!(await rsPermission(root, false))) return 0;
  const d = new Date(startedAt);
  const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const hm = `${String(d.getHours()).padStart(2, '0')}h${String(d.getMinutes()).padStart(2, '0')}`;
  let dayDir; try { dayDir = await root.getDirectoryHandle(day); } catch (_) { return 0; }
  let n = 0; const gone = [];
  for await (const [name, h] of dayDir.entries()) {
    if (h.kind !== 'directory' || !name.startsWith(hm + '-')) continue;
    try {
      const txt = await (await (await h.getFileHandle('campagne.json')).getFile()).text();
      if ((JSON.parse(txt) || {}).startedAt !== startedAt) continue;
      await dayDir.removeEntry(name, { recursive: true }); n++; gone.push(name);
    } catch (_) { /* dossier sans campagne.json : laissé */ }
  }
  if (n) {
    try {
      const old = await rsRead(root, 'historique.csv');
      if (old) {
        const rows = rsParseCsv(old).filter((row, i) => i === 0 || !(row[0] === day && row[1] === hm.replace('h', ':') && gone.some(g => g === `${hm}-${rsSlug(row[2])}` || g.startsWith(`${hm}-${rsSlug(row[2])}-`))));
        await rsWrite(root, 'historique.csv', '\ufeff' + rows.map(x => x.map(rsCsv).join(';')).join('\r\n') + '\r\n');
        await rsWrite(root, 'index.html', rsIndexHtml(rows));
      }
    } catch (_) { /* index non mis à jour */ }
  }
  return n;
}

/** Enregistre une campagne dans le dépôt. `interactive` : appelé depuis un clic (permet de redemander l'accès). */
async function rsSaveCampaign(c, sc, trigger, interactive) {
  const root = await rsGetDir();
  if (!root) throw new Error('Aucun dossier de dépôt choisi (Options → Dépôt local des résultats).');
  if (!(await rsPermission(root, interactive))) throw new Error(`Accès au dossier « ${root.name} » à autoriser : clique sur « 💾 Dépôt local » sous le résultat (Chrome redemande l’accès après redémarrage).`);
  const d = new Date(c.startedAt || Date.now());
  const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const hm = `${String(d.getHours()).padStart(2, '0')}h${String(d.getMinutes()).padStart(2, '0')}`;
  const name = sc ? sc.name : c.title;
  let folder = `${hm}-${rsSlug(name)}`;
  const dayDir = await rsDir(root, [day]);
  for (let k = 2; await dayDir.getDirectoryHandle(folder).then(() => true, () => false); k++) folder = `${hm}-${rsSlug(name)}-${k}`;
  const dir = await dayDir.getDirectoryHandle(folder, { create: true });
  const st = campaignStats(c);
  await rsWrite(dir, 'rapport.html', campaignHtml(c));
  await rsWrite(dir, 'resultats.csv', campaignCsv(c));
  await rsWrite(dir, 'anomalies.csv', campaignAnomaliesCsv(c));
  const light = typeof compactCampaign === 'function' ? compactCampaign(c) : c;
  await rsWrite(dir, 'campagne.json', JSON.stringify({ scenario: sc ? { id: sc.id, name: sc.name, version: sc.version } : null, trigger: trigger || 'manuel', ...light }, null, 2));
  // Historique cumulé + page d'index
  const old = await rsRead(root, 'historique.csv');
  const rows = old ? rsParseCsv(old) : [RS_HIST_COLS];
  const blocked = (c.blocked || []).length;
  rows.push([day, hm.replace('h', ':'), name, trigger || 'manuel', c.agent ? c.agent.name : '', st.total, st.pass, st.fail, blocked, st.anos, st.fail || blocked || (c.notRun || []).length ? 'FAIL' : 'PASS', `${day}/${folder}`]);
  await rsWrite(root, 'historique.csv', '﻿' + rows.map(r => r.map(rsCsv).join(';')).join('\r\n') + '\r\n');
  await rsWrite(root, 'index.html', rsIndexHtml(rows));
  return { path: `${root.name}/${day}/${folder}`, root: root.name };
}
