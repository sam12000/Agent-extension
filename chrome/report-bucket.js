// 📦 Tous les rapports en un seul téléchargement (surtout utile en navigation privée).
// En fenêtre privée, le dossier « Dépôt local » (IndexedDB) n'est pas disponible et rien ne reste sur le disque :
// chaque rapport / fichier téléchargé pendant la session est donc aussi gardé EN MÉMOIRE (jamais écrit dans l'extension),
// et la pastille « ⬇ Tous les rapports (n) » les réunit dans un seul fichier .zip. Fonctionne aussi en fenêtre normale.
// Aucun secret n'est ajouté : ce sont exactement les fichiers que tu as déjà téléchargés (ou que le dépôt local aurait écrits).
const RB = { files: [], max: 120, maxBytes: 80 * 1024 * 1024, self: false };

function rbPrivate() { try { return typeof isPrivateContext === 'function' && isPrivateContext(); } catch (_) { return false; } }
function rbBytes() { return RB.files.reduce((n, f) => n + f.blob.size, 0); }

/** Garde un fichier (Blob ou texte) dans la corbeille de session ; le plus ancien part si la limite est dépassée. */
function rbAdd(name, content, type) {
  try {
    const blob = content instanceof Blob ? content : new Blob([content], { type: type || 'text/plain' });
    const clean = String(name || 'rapport').replace(/[\\:*?"<>|]+/g, '-').replace(/^\/+/, '');
    RB.files.push({ name: clean, blob, at: Date.now() });
    while ((RB.files.length > RB.max || rbBytes() > RB.maxBytes) && RB.files.length > 1) RB.files.shift();
    rbRender();
  } catch (_) { /* mémoire insuffisante : on ignore */ }
}

// Tout fichier téléchargé par un lien blob (rapports HTML, CSV, JSON, bugs, preuves…) est copié en mémoire.
(() => {
  const orig = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () {
    try {
      if (!RB.self && this.hasAttribute('download') && /^blob:/.test(this.href)) {
        const name = this.getAttribute('download') || 'fichier';
        fetch(this.href).then(r => r.blob()).then(b => { if (!/\.zip$/i.test(name) || !/^QA-Agent-rapports-/.test(name)) rbAdd(name, b); }).catch(() => { /* lien déjà révoqué */ });
      }
    } catch (_) { /* ignoré */ }
    return orig.apply(this, arguments);
  };
})();

// ---- Archive .zip (sans compression, noms UTF-8) ----
const RB_CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function rbCrc(u8) { let c = 0xFFFFFFFF; for (let i = 0; i < u8.length; i++) c = RB_CRC[(c ^ u8[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
async function rbZip(files) {
  const enc = new TextEncoder(), parts = [], central = [], used = new Set(); let off = 0;
  const d = new Date(), dosT = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), dosD = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  for (const f of files) {
    let name = f.name, k = 2; while (used.has(name)) name = f.name.replace(/(\.[^./]+)?$/, `-${k++}$1`); used.add(name);
    const nb = enc.encode(name), data = new Uint8Array(await f.blob.arrayBuffer()), crc = rbCrc(data);
    const lh = new DataView(new ArrayBuffer(30));
    lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true); lh.setUint16(8, 0, true); lh.setUint16(10, dosT, true); lh.setUint16(12, dosD, true);
    lh.setUint32(14, crc, true); lh.setUint32(18, data.length, true); lh.setUint32(22, data.length, true); lh.setUint16(26, nb.length, true); lh.setUint16(28, 0, true);
    parts.push(lh.buffer, nb, data);
    const ch = new DataView(new ArrayBuffer(46));
    ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true); ch.setUint16(10, 0, true); ch.setUint16(12, dosT, true); ch.setUint16(14, dosD, true);
    ch.setUint32(16, crc, true); ch.setUint32(20, data.length, true); ch.setUint32(24, data.length, true); ch.setUint16(28, nb.length, true); ch.setUint32(42, off, true);
    central.push(ch.buffer, nb);
    off += 30 + nb.length + data.length;
  }
  const csize = central.reduce((n, b) => n + (b.byteLength !== undefined ? b.byteLength : b.length), 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true); end.setUint32(12, csize, true); end.setUint32(16, off, true);
  return new Blob([...parts, ...central, end.buffer], { type: 'application/zip' });
}

/** Télécharge toutes les pièces gardées dans un seul .zip (index.txt en tête : liste et heures). */
async function rbDownloadAll() {
  if (!RB.files.length) return false;
  const stamp = new Date(), p2 = (n) => String(n).padStart(2, '0');
  const tag = `${stamp.getFullYear()}-${p2(stamp.getMonth() + 1)}-${p2(stamp.getDate())}-${p2(stamp.getHours())}h${p2(stamp.getMinutes())}`;
  const index = `QA007 — rapports de la session${rbPrivate() ? ' (navigation privée)' : ''} — ${stamp.toLocaleString('fr-FR')}\r\n\r\n` + RB.files.map(f => `${new Date(f.at).toLocaleTimeString('fr-FR')}  ${f.name}  (${Math.max(1, Math.round(f.blob.size / 1024))} Ko)`).join('\r\n') + '\r\n';
  const zip = await rbZip([{ name: 'LISEZ-MOI.txt', blob: new Blob([index], { type: 'text/plain' }) }, ...RB.files]);
  const a = document.createElement('a'); a.href = URL.createObjectURL(zip); a.download = `QA-Agent-rapports-${tag}.zip`;
  RB.self = true; try { document.body.appendChild(a); a.click(); } finally { RB.self = false; }
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
  return true;
}

// ---- Pastille discrète (bas du panneau, visible seulement s'il y a au moins un fichier) ----
function rbRender() {
  if (!document.body) return;
  let bar = document.getElementById('rbBar');
  if (!bar) {
    bar = document.createElement('div'); bar.id = 'rbBar'; bar.className = 'qa-rb'; bar.hidden = true;
    bar.innerHTML = '<button type="button" data-rb="dl"></button><button type="button" data-rb="clear" title="Vider la liste (les fichiers déjà téléchargés restent sur ton disque)" aria-label="Vider la liste des rapports gardés en mémoire">✖</button>';
    document.body.appendChild(bar);
    bar.querySelector('[data-rb=dl]').onclick = async () => { try { await rbDownloadAll(); } catch (e) { if (typeof add === 'function') add('err', '📦 Téléchargement groupé impossible : ' + e.message); } };
    bar.querySelector('[data-rb=clear]').onclick = async () => {
      const ok = typeof panelConfirm === 'function' ? await panelConfirm(`Vider la liste des ${RB.files.length} rapport(s) gardés en mémoire ?\nLes fichiers déjà téléchargés restent sur ton disque ; ceux qui n’ont pas été réunis dans le .zip seront perdus.`, { ok: 'Vider', cancel: 'Garder' }) : true;
      if (ok) { RB.files.length = 0; rbRender(); }
    };
  }
  const n = RB.files.length, mo = rbBytes() / 1048576;
  bar.hidden = n === 0;
  const b = bar.querySelector('[data-rb=dl]');
  b.textContent = `⬇ Tous les rapports (${n})`;
  b.title = (rbPrivate() ? '🕶 Navigation privée : rien n’est gardé sur le disque. ' : '') + `Réunit les ${n} fichier(s) de cette session (${mo < 0.1 ? '<0,1' : mo.toFixed(1).replace('.', ',')} Mo) dans un seul .zip`;
}
(function () {
  const css = document.createElement('style');
  css.textContent = `.qa-rb{position:fixed;left:8px;bottom:8px;z-index:60;display:flex;gap:2px;box-shadow:0 2px 10px rgba(0,0,0,.35);border-radius:999px;overflow:hidden}
    .qa-rb[hidden]{display:none}
    .qa-rb button{border:0;border-radius:0;padding:6px 12px;font-size:12.5px;font-weight:700;cursor:pointer;background:var(--violet,#7c3aed);color:#fff}
    .qa-rb button[data-rb=clear]{padding:6px 9px;background:#4b5563}`;
  (document.head || document.documentElement).appendChild(css);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', rbRender); else rbRender();
})();

// 🕶 Navigation privée : pas de dossier de dépôt → les 4 fichiers de la campagne (rapport, résultats, anomalies, JSON) vont dans la liste « Tous les rapports ».
if (typeof maybeSaveLocal === 'function') {
  const rbOrigSave = maybeSaveLocal;
  maybeSaveLocal = async function (c, sc, trigger, interactive) {
    let root = null; try { root = await rsGetDir(); } catch (_) { root = null; }
    if (rbPrivate() && !root) {
      try {
        const d = new Date(c.startedAt || Date.now()), p2 = (n) => String(n).padStart(2, '0');
        const dir = `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}/${p2(d.getHours())}h${p2(d.getMinutes())}-${rsSlug(sc ? sc.name : c.title)}/`;
        rbAdd(dir + 'rapport.html', campaignHtml(c), 'text/html');
        rbAdd(dir + 'resultats.csv', campaignCsv(c), 'text/csv');
        rbAdd(dir + 'anomalies.csv', campaignAnomaliesCsv(c), 'text/csv');
        const light = typeof compactCampaign === 'function' ? compactCampaign(c) : c;
        rbAdd(dir + 'campagne.json', JSON.stringify({ scenario: sc ? { id: sc.id, name: sc.name, version: sc.version } : null, trigger: trigger || 'manuel', ...light }, null, 2), 'application/json');
        if (typeof add === 'function') add('sys', '🕶 Navigation privée : rapport, résultats, anomalies et JSON gardés en mémoire — « ⬇ Tous les rapports » (en bas à gauche) les télécharge en un seul .zip.');
        return true;
      } catch (e) { if (typeof add === 'function') add('err', '🕶 Rapports de la session : ' + e.message); return false; }
    }
    return rbOrigSave.apply(this, arguments);
  };
}
