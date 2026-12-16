// 🔒 Verrou d'environnement — pendant une exécution (cas, campagne, parcours E2E), l'agent reste sur l'environnement actif
// au lancement (INT par défaut). Toute navigation vers un autre environnement configuré (HML, PPR…) est refusée,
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
