// 🛡 Normes de sécurité du module Cyber et réglages (cyberCfg), partagés par le panneau (analyse, 🎯 Page) et QA-ALM (conception des cas).

const CYBER_NORMS = [
  ['owasp', 'OWASP Top 10 (2021)'],
  ['asvs', 'OWASP ASVS 4 — niveau 1'],
  ['anssi', 'ANSSI — sécurité des sites web'],
  ['cnil', 'CNIL / RGPD — cookies et données personnelles'],
  ['pci', 'PCI DSS 4 — pages de paiement (côté navigateur)']
];
const CYBER_DEFAULTS = { norms: ['owasp', 'anssi'], minGravite: 'Mineure', maxPages: 25 };
const CYBER_GRAV = ['Critique', 'Majeure', 'Mineure', 'Info'];
const cyberGravRank = (g) => Math.max(0, CYBER_GRAV.indexOf(g));
async function getCyberConfig() { try { const { cyberCfg = {} } = await chrome.storage.local.get('cyberCfg'); return { ...CYBER_DEFAULTS, ...cyberCfg }; } catch (_) { return { ...CYBER_DEFAULTS }; } }
async function cyberSaveCfg(patch) { const c = await getCyberConfig(); await chrome.storage.local.set({ cyberCfg: { ...c, ...patch } }); }

const cyberNormLbl = (n) => (CYBER_NORMS.find(x => x[0] === n) || [n, n])[1];

/** Normes retenues, pour la conception des cas (designSystem). */
async function cyberDesignText() {
  const c = await getCyberConfig(); if (!c.norms.length) return '';
  return `\nSÉCURITÉ (module 🛡 Cyber, normes : ${c.norms.map(cyberNormLbl).join(', ')}) : quand la demande porte sur la sécurité, écris des cas NON INTRUSIFS vérifiables dans le navigateur (HTTPS, en-têtes de sécurité, cookies HttpOnly/Secure/SameSite, formulaires sensibles en POST, absence d'erreur technique, déconnexion effective, données sensibles absentes des adresses) en citant la norme ; jamais d'attaque (injection, force brute, contournement).`;
}
