// Icônes personnalisables : emoji ou image importée, pour le logo QA Agent et chaque module.
// Stockage : chrome.storage.local.uiIcons = { clé: { type: 'emoji' | 'image', value } } (par navigateur, jamais envoyé à l'IA).
const UI_ICONS = [
  { key: 'app', label: 'QA Agent (logo du panneau, du popup et de la barre d’outils)', emoji: '🛡️', imgs: ['header > img', 'h1 > img'] },
  { key: 'tc', label: 'Ticket → cas de test', emoji: '📋', sel: ['#modeTc'] },
  { key: 'jira', label: 'Jira', emoji: '🔎', sel: ['#modeJira', 'h2[data-module=jira]'] },
  { key: 'learn', label: 'Apprendre par démonstration', emoji: '🎬', sel: ['#modeLearn'] },
  { key: 'models', label: 'Modèles', emoji: '📚', sel: ['#modeModels'] },
  { key: 'scn', label: 'Scénarios', emoji: '🗂', sel: ['#modeScn'] },
  { key: 'run', label: 'Chat libre', emoji: '🧪', sel: ['#modeRun'] },
  { key: 'a11y', label: 'Accessibilité', emoji: '♿', sel: ['#audit', 'h2#a11y'] },
  { key: 'tracking', label: 'Tracking', emoji: '🏷', sel: ['#trackBtn', 'h2#tracking'] },
  { key: 'figma', label: 'IHM / Figma', emoji: '🎨', sel: ['#ihmBtn', 'h2[data-module=figma]'] },
  { key: 'legal', label: 'Juridique e-commerce', emoji: '⚖️', sel: ['#legalAgent', 'h2#juridique'] },
  { key: 'alm', label: 'QA-ALM', emoji: '📋', sel: ['#almBtn'] },
  { key: 'yop', label: 'Comptes de test (yopmail)', emoji: '📧', sel: ['#yopBtn'] },
  { key: 'tabs', label: 'Multi-onglets', emoji: '🪟', sel: ['#modeTabs'] },
  { key: 'pin', label: 'Épingler l’agent à l’onglet', emoji: '📌', sel: ['#pinBtn'] },
  { key: 'aide', label: 'Aide et manuel', emoji: '❓', sel: ['#helpBtn'] },
  { key: 'agents', label: 'Agents, sites et comptes', emoji: '⚙', sel: ['#agentCfg', 'h2[data-module=agents]'] }
];
const UI_LEAD_RE = /^[\p{Extended_Pictographic}️‍←-⇿■-◿☀-➿]+\s*/u;
const uiTextNodes = new WeakMap();

async function uiIconsGet() {
  try { const { uiIcons = {} } = await chrome.storage.local.get('uiIcons'); return uiIcons && typeof uiIcons === 'object' ? uiIcons : {}; } catch (_) { return {}; }
}
async function uiIconsSet(key, entry) {
  const all = await uiIconsGet();
  if (entry) all[key] = entry; else delete all[key];
  await chrome.storage.local.set({ uiIcons: all });
}
function uiEmojiPng(emoji, size = 64) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d'); g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `${Math.round(size * 0.78)}px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif`;
  g.fillText(emoji, size / 2, size / 2 + size * 0.04);
  return c.toDataURL('image/png');
}
/** Fichier image → PNG carré 128 px (le logo est centré, sans déformation). */
async function uiImgFromFile(file, size = 128) {
  const url = await new Promise((ok, ko) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => ko(new Error('lecture impossible')); r.readAsDataURL(file); });
  const img = new Image();
  await new Promise((ok, ko) => { img.onload = ok; img.onerror = () => ko(new Error('image illisible')); img.src = url; });
  const c = document.createElement('canvas'); c.width = c.height = size;
  const k = Math.min(size / (img.naturalWidth || img.width), size / (img.naturalHeight || img.height));
  const w = (img.naturalWidth || img.width) * k, h = (img.naturalHeight || img.height) * k;
  c.getContext('2d').drawImage(img, (size - w) / 2, (size - h) / 2, w, h);
  return c.toDataURL('image/png');
}
const uiEntrySrc = (e) => e.type === 'image' ? e.value : uiEmojiPng(e.value);

function uiSetLead(el, entry) {
  let tn = uiTextNodes.get(el);
  if (!tn) { tn = [...el.childNodes].find(n => n.nodeType === 3 && n.nodeValue.trim()); if (!tn) return; uiTextNodes.set(el, tn); el.dataset.uiOrig = tn.nodeValue; }
  [...el.children].filter(i => i.classList && i.classList.contains('uic')).forEach(i => i.remove());
  const orig = el.dataset.uiOrig, rest = orig.replace(UI_LEAD_RE, '');
  if (!entry) { tn.nodeValue = orig; return; }
  if (entry.type === 'image') {
    const i = document.createElement('img'); i.className = 'uic'; i.alt = ''; i.src = entry.value;
    i.style.cssText = 'height:1.2em;width:1.2em;vertical-align:-0.22em;border-radius:3px;object-fit:contain';
    el.insertBefore(i, tn); tn.nodeValue = rest ? ' ' + rest : '';
  } else tn.nodeValue = entry.value + (rest ? ' ' + rest : '');
}
async function uiIconsApply() {
  const cur = await uiIconsGet();
  for (const d of UI_ICONS) {
    const e = cur[d.key] && cur[d.key].value ? cur[d.key] : null;
    (d.sel || []).forEach(s => document.querySelectorAll(s).forEach(el => uiSetLead(el, e)));
    (d.imgs || []).forEach(s => document.querySelectorAll(s).forEach(im => {
      if (im.dataset.uiSrc === undefined) im.dataset.uiSrc = im.getAttribute('src') || '';
      im.src = e ? uiEntrySrc(e) : im.dataset.uiSrc;
    }));
  }
}
try {
  chrome.storage.onChanged.addListener((c) => { if (c.uiIcons) uiIconsApply(); });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', uiIconsApply); else uiIconsApply();
  setTimeout(uiIconsApply, 600); // boutons rendus après coup (modules masqués puis affichés)
} catch (_) { /* contexte sans DOM */ }
