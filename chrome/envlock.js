// 🔒 Verrou d'environnement — pendant une exécution (cas, campagne, parcours E2E), l'agent reste sur l'environnement actif
// au lancement (environnement par défaut). Toute navigation vers un autre environnement configuré (autres environnements configurés…) est refusée,
// et le lancement est bloqué si un site (front, back-office…) ou l'onglet pointe déjà vers un autre environnement.

let envPin = null;          // { id, label, host } figé pour la durée de l'exécution
let envPinListener = null;

const envHostOf = (u) => { try { return new URL(u).host.toLowerCase(); } catch (_) { return ''; } };

/** Hôtes des AUTRES environnements activés (hors celui qui est verrouillé et hors hôtes qu'ils partagent avec lui). */
async function envOtherHosts() {
  if (!envPin) return [];
  return (await getScopeEnvs()).filter(e => e.enabled && e.url && e.id !== envPin.id).map(e => ({ label: e.label || e.id, host: envHostOf(e.url) }))
    .filter(e => e.host && e.host !== envPin.host);
}

/** Message d'erreur si l'URL appartient à un autre environnement que celui verrouillé, sinon null. */
async function envViolation(url) {
  if (!envPin) return null;
  const h = envHostOf(url); if (!h) return null;
  const o = (await envOtherHosts()).find(e => h === e.host || h.endsWith('.' + e.host.replace(/^www\./, '')));
  return o ? `🔒 Environnement verrouillé sur ${envPin.label} (${envPin.host}) : accès à ${o.label} (${h}) refusé pendant l'exécution.` : null;
}

/** Case « 🔒 Verrouiller l'environnement » (panneau latéral) : cochée par défaut ; décochée, aucune restriction de navigation (et aucun paiement). */
async function envLockEnabled() { try { const { envLockOn } = await chrome.storage.local.get('envLockOn'); return envLockOn !== false; } catch (_) { return true; } }

/** Fige l'environnement actif et surveille l'onglet d'exécution : une sortie vers un autre environnement arrête l'exécution. */
async function envPinStart(tabId) {
  if (!(await envLockEnabled())) { envPin = null; try { add('sys', '🔓 Verrou d’environnement décoché : aucune restriction de navigation pendant cette exécution (paiement indisponible).'); } catch (_) { /* UI absente */ } return null; }
  const e = await activeEnv();
  envPin = e && e.url ? { id: e.id, label: e.label || String(e.id).toUpperCase(), host: envHostOf(e.url) } : null;
  if (envPin && tabId != null && chrome.tabs.onUpdated) {
    envPinListener = async (id, info, tab) => {
      if ((id !== tabId && id !== runTabId) || !info.url) return; // multi-onglets : l'onglet piloté peut changer
      const v = await envViolation(info.url);
      if (v) { try { add('err', v + ' Exécution arrêtée.'); } catch (_) { /* UI absente */ } stopFlag = true; campaignStop = true; }
    };
    chrome.tabs.onUpdated.addListener(envPinListener);
  }
  return envPin;
}
function envPinEnd() {
  if (envPinListener) { try { chrome.tabs.onUpdated.removeListener(envPinListener); } catch (_) { /* ignoré */ } envPinListener = null; }
  envPin = null;
}

/** Contrôle avant lancement : onglet, sites utilisés par les étapes et URL de départ doivent rester sur l'environnement verrouillé. */
async function envPreflight(cases, tab) {
  if (!envPin) return null;
  if (tab && tab.url) { const v = await envViolation(tab.url); if (v) return v.replace(/accès à (.*?) refusé pendant l'exécution\./, 'l’onglet actif est sur $1.') + ' Reviens sur ' + envPin.label + ' ou change d’environnement actif (Options → Périmètre).'; }
  const seen = new Set();
  for (const t of cases || []) {
    const urls = [t.startUrl, ...(t.steps || []).map(s => s.site)].filter(Boolean);
    for (const x of urls) {
      let u = x;
      if (!/^https?:/i.test(x)) { if (seen.has(x)) continue; seen.add(x); const s = await resolveSite(x).catch(() => null); u = s && s.url; }
      const v = u && await envViolation(u);
      if (v) return `${v} (cas ${t.id}, « ${x} »). Corrige l'URL du site dans la page Agents ou l'environnement actif.`;
    }
  }
  return null;
}


// 💳 Validation de commande et paiement : possible UNIQUEMENT hors production.
//  Hors production = hôte d'un environnement configuré (environnement de recette, pré-production…), ou d'un hôte de paiement de test ajouté en Options,
//  ou (garde de production active) d'un hôte du périmètre qui n'est pas listé comme production. Un hôte de production est toujours refusé.
async function payCfg() { try { const { payCfg: c = {} } = await chrome.storage.local.get('payCfg'); return { defaultOn: !!c.defaultOn, hosts: Array.isArray(c.hosts) ? c.hosts : [] }; } catch (_) { return { defaultOn: false, hosts: [] }; } }
const payHostMatch = (h, p) => { p = String(p || '').trim().toLowerCase().replace(/^www\./, ''); h = String(h || '').toLowerCase().replace(/^www\./, ''); if (!p || !h) return false; return p.startsWith('*.') ? h.endsWith(p.slice(1)) : h === p; };
/** { ok, why, label, host } : le paiement est-il permis sur cette adresse ? `fromRun` = environnement du lancement (pour les hôtes de paiement de test). */
async function payEnvCheck(url, fromRun) {
  let host = ''; try { const u = new URL(url); if (!/^https?:$/.test(u.protocol)) return { ok: false, why: 'adresse non web' }; host = u.hostname.toLowerCase(); } catch (_) { return { ok: false, why: 'adresse illisible' }; }
  let prodHosts = typeof PROD_HOSTS_DEFAULT !== 'undefined' ? [...PROD_HOSTS_DEFAULT] : [], guardOn = true;
  try { const g = typeof llmProdGuardCfg === 'function' ? await llmProdGuardCfg() : null; if (g) { guardOn = g.on; prodHosts = prodHosts.concat(g.hosts || []); } } catch (_) { /* défaut */ }
  const envs = await getScopeEnvs().catch(() => []);
  envs.filter(e => e.url && (/^(prod|prd|production)$/i.test(String(e.id)) || /^(prod|prd|production)$/i.test(String(e.label || '')))).forEach(e => prodHosts.push(envHostOf(e.url)));
  if (prodHosts.some(p => payHostMatch(host, p))) return { ok: false, why: `${host} est un hôte de PRODUCTION : validation de commande et paiement interdits` };
  const env = envs.find(e => e.url && (envHostOf(e.url).replace(/^www\./, '') === host.replace(/^www\./, '') || host.endsWith('.' + envHostOf(e.url).replace(/^www\./, ''))));
  if (env) return { ok: true, label: env.label || String(env.id).toUpperCase(), host };
  const c = await payCfg();
  if (fromRun && c.hosts.some(p => payHostMatch(host, p))) return { ok: true, label: 'hôte de paiement de test', host };
  try { if (guardOn && typeof isAllowedUrl === 'function' && await isAllowedUrl(url)) return { ok: true, label: 'hors production', host }; } catch (_) { /* hors périmètre */ }
  return { ok: false, why: `${host} n’est ni un environnement configuré (Options → Périmètre) ni un hôte de paiement de test` };
}
