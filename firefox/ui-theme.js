// 🎨 Couleurs de l'extension (Options → Apparence) : palettes prêtes, couleurs au choix, ou modèle de design de référence
// importé (jetons JSON — W3C / Style Dictionary / Figma Tokens — ou variables CSS). Stockage « uiColors » ; appliqué
// à chaque page de l'extension (panneau, Options, QA-ALM, agents) et mis à jour en direct.

const UI_PRESETS = {
  encre: { name: 'Encre (par défaut)', hdr: '#24234f', accent: '#7c3aed', modopen: '#f7f5ff', bg: '#f6f6f7' },
  enseigne: { name: 'Rouge enseigne', hdr: '#e31e24', accent: '#7c3aed', modopen: '#fff7f7', bg: '#f6f6f7' },
  ardoise: { name: 'Ardoise', hdr: '#334155', accent: '#0f766e', modopen: '#f1f5f9', bg: '#f8fafc' },
  foret: { name: 'Forêt', hdr: '#1f4d3a', accent: '#15803d', modopen: '#f2f8f4', bg: '#f6f7f5' },
  ocean: { name: 'Océan', hdr: '#0c4a6e', accent: '#0284c7', modopen: '#f0f7fc', bg: '#f5f8fa' }
};
const UI_KEYS = [['hdr', 'Bandeau de l’en-tête'], ['accent', 'Couleur d’accent (boutons principaux, liserés)'], ['modopen', 'Fond des modules ouverts'], ['bg', 'Fond du panneau']];
const uiHex = (v) => { const m = String(v || '').trim().match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i); if (!m) return null; const h = m[1]; return '#' + (h.length === 3 ? h.split('').map(c => c + c).join('') : h).toLowerCase(); };
/** Texte lisible sur un fond : blanc ou encre selon la luminance. */
function uiOn(hex) { const h = uiHex(hex) || '#000000'; const [r, g, b] = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(c => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.45 ? '#1d1d1d' : '#ffffff'; }
function uiApplyColors(c) {
  const v = { ...UI_PRESETS.encre, ...(c || {}) }; const s = document.documentElement.style;
  const dark = document.documentElement.getAttribute('data-theme') === 'dark' || (!document.documentElement.getAttribute('data-theme') && window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches);
  s.setProperty('--hdr', v.hdr); s.setProperty('--hdr-tx', uiOn(v.hdr)); s.setProperty('--accent', v.accent); s.setProperty('--violet', v.accent); s.setProperty('--accent-tx', uiOn(v.accent));
  if (!dark) { s.setProperty('--modopen', v.modopen); s.setProperty('--bg', v.bg); } else { s.removeProperty('--bg'); s.setProperty('--modopen', 'rgba(255,255,255,.04)'); }
}
async function uiGetColors() { try { return (await chrome.storage.local.get('uiColors')).uiColors || null; } catch (_) { return null; } }
(async () => { uiApplyColors(await uiGetColors()); try { chrome.storage.onChanged.addListener((ch) => { if (ch.uiColors) uiApplyColors(ch.uiColors.newValue); }); } catch (_) { /* hors extension */ } })();

/** Modèle de design de référence → couleurs (jetons JSON ou variables CSS). Renvoie { hdr, accent, modopen, bg, found }. */
function uiFromDesign(text, fileName = '') {
  const pairs = []; // [nom, hex]
  if (/\.css$/i.test(fileName) || /--[\w-]+\s*:/.test(text)) {
    for (const m of String(text).matchAll(/--([\w-]+)\s*:\s*(#[0-9a-f]{3,6})\b/gi)) pairs.push([m[1].toLowerCase(), uiHex(m[2])]);
  } else {
    let j; try { j = JSON.parse(text); } catch (_) { throw new Error('Fichier illisible : attendu un JSON de jetons de design ou un fichier CSS avec des variables.'); }
    const walk = (o, path) => { if (o && typeof o === 'object') { if (typeof o.$value === 'string' || typeof o.value === 'string') { const h = uiHex(o.$value || o.value); if (h) pairs.push([path.join('-').toLowerCase(), h]); } Object.entries(o).forEach(([k, v]) => { if (!k.startsWith('$')) walk(v, [...path, k]); }); } else if (typeof o === 'string') { const h = uiHex(o); if (h) pairs.push([path.join('-').toLowerCase(), h]); } };
    walk(j, []);
  }
  const pick = (...res) => { for (const re of res) { const f = pairs.find(([n, h]) => h && re.test(n)); if (f) return f[1]; } return null; };
  const out = {
    hdr: pick(/(header|navbar|nav|brand)[-_]?(bg|background)?$/, /^(color-)?brand(-primary)?(-500|-600|-700)?$/, /primary(-700|-800|-900|-dark)$/, /primary(-500|-600)?$/),
    accent: pick(/^(color-)?accent(-500|-600)?$/, /secondary(-500|-600)?$/, /primary(-500|-600)?$/, /brand/),
    modopen: pick(/(surface|card)[-_]?(alt|subtle|tint|muted|2)$/, /primary-(50|100)$/, /(surface|card)$/),
    bg: pick(/^(color-)?(background|bg)(-default|-base|-page)?$/, /neutral-(50|100)$/, /gr[ae]y-(50|100)$/)
  };
  const found = Object.values(out).filter(Boolean).length;
  if (!found) throw new Error('Aucune couleur reconnue (noms attendus : primary, brand, accent, secondary, background, surface…).');
  return { ...out, found, total: pairs.length };
}
