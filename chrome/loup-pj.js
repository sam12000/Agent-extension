// 🧭 Pièces jointes de l’Explorateur : lecture locale de fichiers collés / glissés / choisis (texte, Word, Excel, PowerPoint, PDF, images).
// Rien n'est envoyé ici : le texte extrait (ou l'image / le PDF) part au modèle configuré seulement après confirmation dans le chat.
const WOLF_TXT_RE = /\.(txt|md|csv|tsv|json|xml|html?|log|ya?ml|js|ts|feature|gherkin|eml|ini|sql|srt)$/i;
const WOLF_MAX = 8 * 1024 * 1024;
async function wolfInflate(u8) { return new Uint8Array(await new Response(new Blob([u8]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer()); }
async function wolfUnzip(buf) {
  const dv = new DataView(buf), u8 = new Uint8Array(buf); let e = -1;
  for (let i = u8.length - 22; i >= Math.max(0, u8.length - 65557); i--) if (dv.getUint32(i, true) === 0x06054b50) { e = i; break; }
  if (e < 0) throw new Error('archive illisible');
  const n = dv.getUint16(e + 10, true); let p = dv.getUint32(e + 16, true); const files = {};
  for (let k = 0; k < n; k++) {
    if (dv.getUint32(p, true) !== 0x02014b50) break;
    const meth = dv.getUint16(p + 10, true), csz = dv.getUint32(p + 20, true), nl = dv.getUint16(p + 28, true), el = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), off = dv.getUint32(p + 42, true);
    files[new TextDecoder().decode(u8.subarray(p + 46, p + 46 + nl))] = { meth, csz, off }; p += 46 + nl + el + cl;
  }
  return { files, read: async (name) => { const f = files[name]; if (!f) return ''; const nl = dv.getUint16(f.off + 26, true), el = dv.getUint16(f.off + 28, true), s = f.off + 30 + nl + el, d = u8.subarray(s, s + f.csz); return new TextDecoder().decode(f.meth === 0 ? d : await wolfInflate(d)); } };
}
const wolfUnxml = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
const wolfNum = (a, b) => (parseInt(a.replace(/\D/g, ''), 10) || 0) - (parseInt(b.replace(/\D/g, ''), 10) || 0);
async function wolfOffice(buf, ext) {
  const z = await wolfUnzip(buf);
  if (ext === 'docx') return wolfUnxml((await z.read('word/document.xml')).replace(/<w:tab\/>/g, '\t').replace(/<\/w:p>/g, '\n').replace(/<[^>]+>/g, ''));
  if (ext === 'pptx') { const out = []; for (const n of Object.keys(z.files).filter(x => /^ppt\/slides\/slide\d+\.xml$/.test(x)).sort(wolfNum)) out.push(`--- Diapositive ${out.length + 1} ---\n` + wolfUnxml((await z.read(n)).replace(/<\/a:p>/g, '\n').replace(/<[^>]+>/g, ''))); return out.join('\n'); }
  const ss = (await z.read('xl/sharedStrings.xml')).split(/<si[ >]/).slice(1).map(x => wolfUnxml([...x.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map(m => m[1]).join('')));
  const out = []; const names = Object.keys(z.files).filter(x => /^xl\/worksheets\/sheet\d+\.xml$/.test(x)).sort(wolfNum).slice(0, 4);
  for (const n of names) {
    const rows = [...(await z.read(n)).matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)].slice(0, 300).map(r => [...r[1].matchAll(/<c ([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)].map(c => { const body = c[2] || '', v = (body.match(/<v>([\s\S]*?)<\/v>/) || [])[1], t = /t="s"/.test(c[1]); return t ? (ss[+v] || '') : v != null ? wolfUnxml(v) : wolfUnxml(((body.match(/<t[^>]*>([\s\S]*?)<\/t>/) || [])[1]) || ''); }).join('\t'));
    out.push(`--- Feuille ${out.length + 1} ---\n` + rows.join('\n'));
  }
  return out.join('\n');
}
const wolfB64 = (file) => new Promise((ok, ko) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1] || ''); r.onerror = () => ko(new Error('lecture impossible')); r.readAsDataURL(file); });
/** Lit un fichier : { name, kind, size, text } (texte extrait) ou { name, kind, size, part } (image / PDF pour le modèle). Lève une erreur claire sinon. */
async function wolfReadFile(file) {
  const name = file.name || ('collage-' + Date.now()), size = file.size || 0, ext = (name.split('.').pop() || '').toLowerCase(), mime = file.type || '';
  if (size > WOLF_MAX) throw new Error(`« ${name} » dépasse 8 Mo.`);
  if (/^image\/(png|jpe?g|webp|gif)$/.test(mime)) return { name, kind: 'image', size, part: { type: 'image', mime, data: await wolfB64(file) } };
  if (mime === 'application/pdf' || ext === 'pdf') return { name, kind: 'pdf', size, part: { type: 'file', mime: 'application/pdf', data: await wolfB64(file) } };
  if (['docx', 'xlsx', 'pptx'].includes(ext)) { const t = (await wolfOffice(await file.arrayBuffer(), ext)).trim(); if (!t) throw new Error(`« ${name} » : aucun texte trouvé.`); return { name, kind: ext, size, text: t.slice(0, 12000) }; }
  if (/^text\//.test(mime) || mime === 'application/json' || WOLF_TXT_RE.test(name)) return { name, kind: 'texte', size, text: (await file.text()).slice(0, 12000) };
  throw new Error(`Format non pris en charge : « ${name} » (accepté : texte, csv, json, html, docx, xlsx, pptx, pdf, images png/jpg/webp/gif).`);
}
/** Texte des blocs ciblés (sélecteurs CSS) lus dans la page : sert au modèle à savoir ce que contient chaque bloc. */
async function wolfBlocsContext(tabId, blocs) {
  const out = [];
  for (const s of (blocs || []).slice(0, 4)) { const p = await a11yBlockProbe(tabId, s, true).catch(() => ({ found: false })); out.push(p.found ? `- ${s} (${p.count} élément(s)) : « ${(p.text || '').slice(0, 300)} »\n  HTML : ${(p.html || '').slice(0, 1800)}` : `- ${s} : introuvable dans la page`); }
  return out.join('\n');
}
