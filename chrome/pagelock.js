// 🔒 Blocage de la page (module 🎯 Page) : pendant les contrôles et les tests lancés depuis une règle de page, l'exécution
// ne peut pas sortir de la page : l'adresse doit rester sur le même domaine et sous le chemin de profondeur 1 (/chemin1)
// ou 2 (/chemin1/chemin2) de la page (paramètre de la règle). Une navigation hors périmètre est refusée ; un clic qui
// fait sortir ramène sur la dernière page autorisée. Le blocage reste actif jusqu'à « 🔓 Lever le blocage ».

let pageLock = null; // { origin, prefix, depth, name, home }
/** Périmètre d'une adresse : même domaine, chemin limité à `depth` segments. */
const pageLockPath = (p) => (String(p || '/').replace(/\/+$/, '') || '/');
function pageLockScope(url, depth) {
  const u = new URL(url); const seg = u.pathname.split('/').filter(Boolean);
  // « page » : figé sur la page en cours (même chemin exact, aucune profondeur ; paramètres et ancre libres)
  if (depth === 'page') return { origin: u.origin, prefix: pageLockPath(u.pathname), exact: true, depth: 'page', home: u.href.split('#')[0] };
  return { origin: u.origin, prefix: '/' + seg.slice(0, Math.max(1, depth)).join('/'), depth, home: u.href.split('#')[0] };
}
/** Libellé de la profondeur : « page seule », « 1 », « 2 ». */
function pageLockDepthLabel(d) { return d === 'page' ? 'page seule, sans profondeur' : 'profondeur ' + d; }
/** Vrai si l'adresse reste dans le périmètre du blocage (ou s'il n'y a pas de blocage). */
function pageLockOk(url) {
  if (!pageLock) return true;
  let u; try { u = new URL(url); } catch (_) { return false; }
  if (!/^https?:$/.test(u.protocol)) return true; // pages internes (about:blank…) : sans objet
  if (u.origin !== pageLock.origin) return false;
  if (pageLock.exact) return pageLockPath(u.pathname) === pageLock.prefix;
  const p = pageLock.prefix === '/' ? '/' : pageLock.prefix;
  return p === '/' || u.pathname === p || u.pathname.startsWith(p.endsWith('/') ? p : p + '/');
}
function pageLockLabel(l = pageLock) { return !l ? '' : l.exact ? `${l.origin}${l.prefix} (cette page uniquement)` : `${l.origin}${l.prefix === '/' ? '' : l.prefix}${l.prefix === '/' ? '/' : '/…'}`; }
async function pageLockSet(lock) {
  pageLock = lock;
  try { await chrome.storage.local.set({ pageLock: lock }); } catch (_) { /* stockage */ }
  document.querySelectorAll('.m[data-pagelock]').forEach(x => x.remove());
  if (lock && typeof add === 'function') {
    const el = add('sys', `🔒 <b>Page bloquée</b>${lock.name ? ' (' + esc(lock.name) + ')' : ''} : l’exécution ne sortira pas de <code>${esc(pageLockLabel(lock))}</code> (${pageLockDepthLabel(lock.depth)}). <button data-pagelock-off="1">🔓 Lever le blocage</button>`, true);
    el.dataset.pagelock = '1';
  }
}
async function pageLockClear(quiet) {
  const had = !!pageLock; await pageLockSet(null);
  try { await chrome.storage.local.remove('pageLock'); } catch (_) { /* stockage */ }
  if (had && !quiet && typeof add === 'function') add('sys', '🔓 Blocage de la page levé : l’exécution peut de nouveau naviguer librement (domaines autorisés).');
}
/** Après une action : si l'onglet est sorti du périmètre, retour sur la dernière page autorisée. Renvoie le message ou ''. */
async function pageLockGuard(tabId, backUrl) {
  if (!pageLock) return '';
  let cur = ''; try { cur = (await chrome.tabs.get(tabId)).url || ''; } catch (_) { return ''; }
  if (pageLockOk(cur)) return '';
  const back = backUrl && pageLockOk(backUrl) ? backUrl : pageLock.home;
  try { await chrome.tabs.update(tabId, { url: back }); if (typeof waitReady === 'function') await waitReady(tabId).catch(() => {}); } catch (_) { /* onglet fermé */ }
  return `🔒 Sortie de la page bloquée (${cur}) : retour sur ${back}. Reste sous ${pageLockLabel()}.`;
}
document.addEventListener('click', (e) => { if (e.target.closest && e.target.closest('[data-pagelock-off]')) pageLockClear(); });
(async () => { try { const { pageLock: l } = await chrome.storage.local.get('pageLock'); if (l && l.origin) pageLock = l; } catch (_) { /* stockage */ } })();
