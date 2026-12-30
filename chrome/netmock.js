// 🧪 Mock réseau — page du module (Outils → Mock réseau) : règles par URL + méthode appliquées à l'onglet actif.
// Le moteur est dans netmock-bg.js (service worker, chrome.debugger). Hors production uniquement. Aucune IA nécessaire.
const MK_KEY = 'qaMockSets';
const MK_ACT = { mock: '📦 Réponse simulée', fail: '🔌 Panne réseau', redirect: '↪ Redirection', headers: '✏ En-têtes de la requête', delay: '⏳ Délai seul' };
const MK_ERR = { Failed: 'Échec réseau', TimedOut: 'Délai dépassé (timeout)', InternetDisconnected: 'Hors-ligne', ConnectionRefused: 'Connexion refusée', ConnectionReset: 'Connexion coupée' };
const MK_PRESETS = [
  { name: 'API en erreur 500', r: { action: 'mock', status: 500, body: '{"error":"Erreur serveur simulée"}', note: 'Erreur 500' } },
  { name: 'Réponse vide (200, liste vide)', r: { action: 'mock', status: 200, body: '[]', note: 'Liste vide' } },
  { name: 'Introuvable (404)', r: { action: 'mock', status: 404, body: '{"error":"Introuvable"}', note: 'Erreur 404' } },
  { name: 'Réseau lent (3 s)', r: { action: 'delay', delay: 3000, note: 'Lenteur 3 s' } },
  { name: 'Délai dépassé (timeout)', r: { action: 'fail', error: 'TimedOut', note: 'Timeout' } },
  { name: 'Hors-ligne', r: { action: 'fail', error: 'InternetDisconnected', note: 'Hors-ligne' } }
];
let MK = null, MKSEEN = []; // MKSEEN : appels XHR / fetch observés sur l'onglet (netmock-bg.js)
/** Motif d'URL proposé pour un appel : chemin sans la requête, identifiants numériques / UUID remplacés par *. */
function mkPattern(url) {
  try { const x = new URL(url); const p = x.pathname.split('/').map((s) => (/^\d+$/.test(s) || /^[0-9a-f]{8}-[0-9a-f-]{20,}$/i.test(s) || /^[0-9a-f]{16,}$/i.test(s) ? '*' : s)).join('/'); return '*' + p + (p.endsWith('*') ? '' : '*'); } catch (_) { return '*' + String(url).split('?')[0] + '*'; }
}
/** Règle pré-remplie à partir d'un appel observé : méthode, motif, statut, type de contenu et corps de la vraie réponse (JSON mis en forme). */
function mkFromSeen(c) {
  let body = c.body || ''; try { if (body && /^[\[{]/.test(body.trim())) body = JSON.stringify(JSON.parse(body), null, 2); } catch (_) { /* corps non JSON complet */ }
  let path = c.url; try { path = new URL(c.url).pathname; } catch (_) { /* adresse brute */ }
  return { method: c.m, url: mkPattern(c.url), action: 'mock', status: c.st >= 100 ? c.st : 200, headers: c.ct ? 'Content-Type: ' + c.ct : '', body, note: c.m + ' ' + path };
}
const mkSeenHtml = (flt) => {
  const L = MKSEEN.filter((c) => !flt || (c.m + ' ' + c.url).toLowerCase().includes(flt.toLowerCase()));
  if (!L.length) return '<div class="meta">' + (MKSEEN.length ? 'Aucun appel ne correspond au filtre.' : 'Aucun appel observé : active le mock sur l’onglet (même sans règle), puis utilise le site. Les appels API (XHR / fetch) apparaissent ici ; clique sur l’un d’eux pour créer la règle.') + '</div>';
  return `<table class="ihm" style="font-size:11.5px;width:100%;table-layout:auto"><thead><tr><th style="white-space:nowrap">Méth.</th><th>Appel</th><th style="white-space:nowrap">État</th><th></th></tr></thead><tbody>${L.slice(0, 60).map((c) => `<tr data-seen="${esc(c.k)}" style="cursor:pointer" title="Cliquer pour créer une règle à partir de cet appel"><td style="white-space:nowrap"><b>${esc(c.m)}</b></td><td style="word-break:break-word;overflow-wrap:anywhere;min-width:120px">${esc(c.url.replace(/^https?:\/\/[^/]+/, ''))}${c.q ? '<span class="meta"> ?…</span>' : ''}${c.n > 1 ? ' <span class="meta">×' + c.n + '</span>' : ''}</td><td style="white-space:nowrap">${c.st === 0 ? '✖' : esc(c.st || '…')}</td><td style="white-space:nowrap"><button data-mk="fromseen" data-k="${esc(c.k)}" title="Créer une règle pré-remplie" style="white-space:nowrap;padding:2px 8px">＋ Règle</button></td></tr>`).join('')}</tbody></table>`;
};
const mkId = () => 'r' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
async function mkLoad() {
  if (MK) return MK;
  try { MK = (await chrome.storage.local.get(MK_KEY))[MK_KEY]; } catch (_) { MK = null; }
  if (!MK || !Array.isArray(MK.sets) || !MK.sets.length) MK = { sets: [{ id: mkId(), name: 'Jeu de règles 1', rules: [] }], cur: null };
  if (!MK.sets.some((s) => s.id === MK.cur)) MK.cur = MK.sets[0].id;
  return MK;
}
const mkSave = () => chrome.storage.local.set({ [MK_KEY]: MK });
const mkSet = () => MK.sets.find((s) => s.id === MK.cur);
const mkMsg = (m) => new Promise((res) => { try { chrome.runtime.sendMessage(m, (r) => { void chrome.runtime.lastError; res(r || { ok: false, error: 'Arrière-plan indisponible.' }); }); } catch (e) { res({ ok: false, error: String(e.message || e) }); } });

/** Export Playwright : page.route() pour chaque règle active (à coller dans un test). */
function mkPlaywright(set) {
  const glob = (p) => { p = String(p || '').trim(); return /^(\*|https?:)/i.test(p) ? p.replace(/\*/g, '**') : '**' + p.replace(/\*/g, '**'); };
  const js = (v) => JSON.stringify(v);
  const out = ['// Généré par QA007 — Mock réseau (jeu « ' + set.name + ' »). À appeler avant page.goto().', 'async function mockReseau(page) {'];
  (set.rules || []).filter((r) => r.on !== false && r.url).forEach((r) => {
    const m = r.method && r.method !== 'ANY' ? `    if (route.request().method() !== ${js(r.method)}) return route.fallback();\n` : '';
    const d = r.delay ? `    await new Promise((r) => setTimeout(r, ${+r.delay || 0}));\n` : '';
    let body = '';
    if (r.action === 'mock') {
      const hs = {}; String(r.headers || '').split(/\r?\n/).forEach((l) => { const i = l.indexOf(':'); if (i > 0) hs[l.slice(0, i).trim()] = l.slice(i + 1).trim(); });
      body = `    await route.fulfill({ status: ${+r.status || 200}, headers: ${js(hs)}, body: ${js(r.body || '')} });\n`;
    } else if (r.action === 'fail') {
      const mp = { Failed: 'failed', TimedOut: 'timedout', InternetDisconnected: 'internetdisconnected', ConnectionRefused: 'connectionrefused', ConnectionReset: 'connectionreset' };
      body = `    await route.abort(${js(mp[r.error] || 'failed')});\n`;
    } else if (r.action === 'redirect') body = `    await route.continue({ url: ${js(r.redirect || '')} });\n`;
    else if (r.action === 'headers') {
      const set1 = {}, del = []; String(r.hdrEdits || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean).forEach((l) => { if (l[0] === '-') del.push(l.slice(1).trim().toLowerCase()); else { const i = l.indexOf(':'); if (i > 0) set1[l.slice(0, i).trim().toLowerCase()] = l.slice(i + 1).trim(); } });
      body = `    const headers = { ...route.request().headers(), ...${js(set1)} };\n    ${js(del)}.forEach((h) => delete headers[h]);\n    await route.continue({ headers });\n`;
    } else body = '    await route.continue();\n';
    out.push(`  // ${(r.note || r.url).replace(/\n/g, ' ')}`, `  await page.route(${js(glob(r.url))}, async (route) => {`, m + d + body.replace(/\s+$/, '') + '', '  });');
  });
  out.push('}', 'module.exports = { mockReseau };');
  return out.join('\n') + '\n';
}

function mkRuleSummary(r) {
  if (r.action === 'mock') return `${r.status || 200}${r.body ? ' · ' + String(r.body).replace(/\s+/g, ' ').slice(0, 40) : ''}${r.delay ? ' · +' + r.delay + ' ms' : ''}`;
  if (r.action === 'fail') return MK_ERR[r.error] || 'Échec réseau';
  if (r.action === 'redirect') return '→ ' + String(r.redirect || '').slice(0, 50);
  if (r.action === 'headers') return String(r.hdrEdits || '').split(/\n/).filter(Boolean).length + ' modification(s)';
  return (r.delay || 0) + ' ms';
}

function mkTableHtml() {
  const s = mkSet();
  if (!s.rules.length) return '<div class="meta" style="padding:4px">Aucune règle : ajoute-en une ci-dessous, pars d’un modèle ou décris-la en français (bloc ②).</div>';
  return `<table class="ihm" style="font-size:12px;width:100%"><thead><tr><th></th><th>Méthode</th><th>URL (motif)</th><th>Action</th><th></th></tr></thead><tbody>${s.rules.map((r, i) => `<tr>
    <td><input type="checkbox" data-mk="on" data-id="${esc(r.id)}" ${r.on !== false ? 'checked' : ''} style="width:auto" aria-label="Règle active"></td>
    <td>${esc(!r.method || r.method === 'ANY' ? 'Toutes' : r.method)}</td><td style="word-break:break-all"><b>${esc(r.note || '')}</b><div class="meta">${esc(r.url)}</div></td>
    <td>${esc(MK_ACT[r.action] || r.action)}<div class="meta mkx-cell">${esc(mkRuleSummary(r))}</div></td>
    <td style="white-space:nowrap"><button data-mk="up" data-id="${esc(r.id)}" title="Remonter (la première règle qui correspond s’applique)" ${i ? '' : 'disabled'}>↑</button><button data-mk="down" data-id="${esc(r.id)}" title="Descendre" ${i < s.rules.length - 1 ? '' : 'disabled'}>↓</button><button data-mk="edit" data-id="${esc(r.id)}" title="Modifier">✎</button><button data-mk="dup" data-id="${esc(r.id)}" title="Dupliquer">⧉</button><button data-mk="del" data-id="${esc(r.id)}" title="Supprimer">🗑</button></td></tr>`).join('')}</tbody></table>`;
}

function mkFormHtml(r) {
  const o = (v, t, cur) => `<option value="${v}" ${cur === v ? 'selected' : ''}>${esc(t)}</option>`;
  return `<fieldset data-mkform data-id="${esc(r.id)}" style="margin-top:8px"><legend>${r._new ? 'Nouvelle règle' : 'Modifier la règle'}</legend>
    <label>Nom de la règle<input data-f="note" value="${esc(r.note || '')}" placeholder="ex. Panier en erreur 500"></label>
    <div style="display:grid;grid-template-columns:110px 1fr;gap:6px"><label>Méthode<select data-f="method">${['ANY', 'GET', 'POST', 'PUT', 'PATCH', 'DELETE'].map((m) => o(m, m === 'ANY' ? 'Toutes' : m, r.method || 'ANY')).join('')}</select></label>
    <label>URL (motif, * = n’importe quoi)<input data-f="url" list="mkurls" value="${esc(r.url || '')}" placeholder="*/api/panier*" autocomplete="off"></label></div>
    <datalist id="mkurls">${[...new Set(MKSEEN.map((c) => mkPattern(c.url)))].map((u) => `<option value="${esc(u)}">`).join('')}</datalist>
    ${MKSEEN.length ? `<label>Compléter depuis un appel observé<select data-mkpick><option value="">Choisir un appel…</option>${MKSEEN.slice(0, 60).map((c) => `<option value="${esc(c.k)}">${esc(c.m + ' ' + c.url.replace(/^https?:\/\/[^/]+/, '') + ' → ' + (c.st || '…'))}</option>`).join('')}</select></label>` : ''}
    <label>Action<select data-f="action">${Object.entries(MK_ACT).map(([k, t]) => o(k, t.replace(/^\S+\s/, ''), r.action || 'mock')).join('')}</select></label>
    <div data-mkp="mock"><div style="display:grid;grid-template-columns:110px 1fr;gap:6px"><label>Statut<input data-f="status" type="number" min="100" max="599" value="${+r.status || 200}"></label><label>Délai avant réponse (ms)<input data-f="delay" type="number" min="0" max="60000" value="${+r.delay || 0}"></label></div>
      <label>En-têtes de réponse (un par ligne, Nom: valeur)<textarea data-f="headers" rows="2" placeholder="Content-Type: application/json">${esc(r.headers || '')}</textarea></label>
      <div><b>Corps de la réponse</b> <span class="meta">(modulable : redimensionne le champ, choisis un modèle, mets en forme)</span>
        <div style="display:flex;gap:4px;flex-wrap:wrap;margin:3px 0"><select data-mkb="tpl" aria-label="Modèle de corps"><option value="">Modèle de corps…</option><option value="[]">Liste vide []</option><option value="{}">Objet vide {}</option><option value="{&quot;items&quot;:[],&quot;total&quot;:0}">Liste vide avec total</option><option value="{&quot;error&quot;:&quot;Erreur simulée&quot;}">Erreur {error}</option><option value="{&quot;message&quot;:&quot;Message simulé&quot;}">Message {message}</option><option value="null">null</option><option value="OK">Texte brut OK</option></select>
        <button type="button" data-mkb="fmt" title="Indente le JSON">✨ Mettre en forme</button><button type="button" data-mkb="min" title="Supprime les espaces">⇥ Compacter</button><button type="button" data-mkb="plus" title="Agrandir le champ">⬍ Agrandir</button><button type="button" data-mkb="clr" title="Vider le champ">🧹 Vider</button></div>
        <textarea data-f="body" rows="8" spellcheck="false" style="width:100%;font-family:ui-monospace,Consolas,monospace;font-size:12px;resize:vertical;min-height:80px;max-height:70vh" placeholder='{"items":[]}'>${esc(r.body || '')}</textarea></div><div class="meta" data-mkjson></div></div>
    <div data-mkp="fail"><label>Type de panne<select data-f="error">${Object.entries(MK_ERR).map(([k, t]) => o(k, t, r.error || 'Failed')).join('')}</select></label></div>
    <div data-mkp="redirect"><label>Rediriger vers (adresse complète)<input data-f="redirect" value="${esc(r.redirect || '')}" placeholder="https://recette.exemple.fr/api/panier-stub"></label></div>
    <div data-mkp="headers"><label>Modifications (une par ligne : « Nom: valeur » ajoute ou remplace ; « -Nom » retire)<textarea data-f="hdrEdits" rows="3" placeholder="X-Test: 1&#10;-Authorization">${esc(r.hdrEdits || '')}</textarea></label></div>
    <div data-mkp="delay"><label>Délai (ms)<input data-f="delay2" type="number" min="0" max="60000" value="${+r.delay || 0}"></label></div>
    <div class="acts"><button class="primary" data-mk="save">💾 Enregistrer la règle</button><button data-mk="cancel">Annuler</button></div></fieldset>`;
}

function mkLogHtml(log) {
  if (!log || !log.length) return '<div class="meta">Aucun appel intercepté pour l’instant.</div>';
  const hh = (t) => new Date(t).toLocaleTimeString(typeof qaLoc === 'function' ? qaLoc() : 'fr-FR');
  return `<table class="ihm" style="font-size:11.5px;width:100%"><thead><tr><th>Heure</th><th>Appel</th><th>Règle</th><th>Résultat</th></tr></thead><tbody>${log.slice().reverse().map((e) => `<tr><td>${esc(hh(e.t))}</td><td style="word-break:break-all"><b>${esc(e.method)}</b> ${esc(e.url)}</td><td>${esc(e.rule)}</td><td>${esc(e.res)}</td></tr>`).join('')}</tbody></table>`;
}

async function openMockCard() {
  await mkLoad();
  const card = add('plan card-in', `<h3>🧪 Mock réseau</h3>
    <div class="meta">Simule, retarde, coupe ou redirige les appels réseau de l’onglet actif pour tester les cas d’erreur (API en 500, liste vide, timeout, hors-ligne…). Réservé aux sites de recette : refusé sur la production. Aucune IA nécessaire. Jira n’est jamais intercepté.</div>
    <fieldset><legend><b>① 🔌 Activation</b></legend>
      <div data-mkstate class="meta" style="margin:2px 0 6px"></div>
      <div class="acts"><button class="primary" data-mk="start">▶ Activer sur cet onglet</button><button data-mk="stop">⏹ Désactiver</button></div></fieldset>
    <fieldset><legend><b>② 📡 Détecter les API</b></legend>
      <div data-slot="nl"></div>
      <div><b>Appels observés</b> <span class="meta">(XHR / fetch de l’onglet, pour créer une règle en un clic)</span></div>
      <div style="display:flex;gap:6px;margin-top:3px"><input data-mkfilter placeholder="Filtrer (méthode, chemin…)" style="flex:1" aria-label="Filtrer les appels observés"><button data-mk="seenclear" title="Vider la liste des appels observés">🧹</button></div>
      <div data-mkseen class="mkx-wrap" style="margin-top:4px;resize:vertical"></div></fieldset>
    <fieldset><legend><b>③ 📋 Règles</b></legend>
      <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center"><b>Jeu :</b><select data-mkset style="flex:1;min-width:140px"></select>
        <button data-mk="setnew" title="Nouveau jeu de règles">＋</button><button data-mk="setren" title="Renommer">✎</button><button data-mk="setdel" title="Supprimer ce jeu">🗑</button></div>
      <div data-mktable class="mkx-wrap" style="margin-top:6px"></div>
      <div class="acts"><button data-mk="add">＋ Ajouter une règle</button>
        <select data-mkpre><option value="">Modèle de règle…</option>${MK_PRESETS.map((p, i) => `<option value="${i}">${esc(p.name)}</option>`).join('')}</select></div>
      <div data-mkformbox></div>
      <div class="acts" style="margin-top:6px"><button data-mk="exp" title="Enregistre les jeux de règles dans un fichier JSON">⬇ Exporter les jeux</button><button data-mk="imp" title="Importe un fichier JSON exporté">⬆ Importer</button><button data-mk="pw" title="Code Playwright (page.route) pour rejouer ces règles en CI">🎭 Export Playwright</button></div></fieldset>
    <fieldset><legend><b>④ ▶ Exécution</b></legend><div data-slot="exec"></div></fieldset>
    <fieldset><legend><b>⑤ 📊 Résultats</b></legend><div data-slot="res"><div class="meta">Le résultat de l’exécution (réponse sans mock / avec mock, constat, preuve) apparaît ici.</div></div></fieldset>
    <fieldset><legend><b>⑥ 🧾 Journal des appels interceptés</b></legend>
      <div data-mklog class="mkx-wrap"></div>
      <div class="acts"><button data-mk="logclear">🧹 Vider le journal</button></div></fieldset>
    <input type="file" data-mkfile accept="application/json,.json" hidden>`, true);
  card.dataset.mod = 'mockBtn'; card.dataset.ebOff = '1';
  const q = (s) => card.querySelector(s);
  const renderSets = () => { q('[data-mkset]').innerHTML = MK.sets.map((s) => `<option value="${esc(s.id)}" ${s.id === MK.cur ? 'selected' : ''}>${esc(s.name)} (${s.rules.length})</option>`).join(''); q('[data-mktable]').innerHTML = mkTableHtml(); };
  const tabNow = async () => { try { if (typeof getTab === 'function') return (await getTab()) || null; const [t] = await chrome.tabs.query({ active: true, currentWindow: true }); return t || null; } catch (_) { return null; } };
  async function refreshState() {
    if (!card.isConnected) return;
    const [st, t] = [await mkMsg({ type: 'mock:status' }), await tabNow()];
    const el = q('[data-mkstate]'); if (!el) return;
    {
      const mine = t && st.sess && st.sess[t.id];
      el.innerHTML = mine ? `<b style="color:#15803d">● Actif sur cet onglet</b><span>${' — jeu « ' + esc((MK.sets.find((x) => x.id === mine.setId) || {}).name || '?') + ' ». ' + (mine.mode === 'page' ? 'Mode page : appels fetch / XHR uniquement, aucun bandeau de débogage. Recharge l’onglet pour couvrir le chargement.' : 'Chrome affiche un bandeau « débogage en cours » tant que c’est actif.')}</span>` : '<b>○ Inactif sur cet onglet</b>';
    }
    q('[data-mklog]').innerHTML = mkLogHtml(st && st.log);
    if (t) { const sr = await mkMsg({ type: 'mock:seen', tabId: t.id }); MKSEEN = (sr && sr.seen) || []; const bx = q('[data-mkseen]'); if (bx && document.activeElement !== q('[data-mkfilter]') || !MKSEEN.length) renderSeen(); }
  }
  const renderSeen = () => { const bx = q('[data-mkseen]'); if (bx) bx.innerHTML = mkSeenHtml((q('[data-mkfilter]') || {}).value || ''); };
  renderSets(); refreshState();
  card.addEventListener('click', (e) => { const b = e.target.closest('button[data-mkb]'); if (!b) return; const f = b.closest('[data-mkform]'), ta = f && f.querySelector('[data-f=body]'); if (!ta) return;
    const k = b.dataset.mkb;
    if (k === 'fmt' || k === 'min') { try { const j = JSON.parse(ta.value); ta.value = k === 'fmt' ? JSON.stringify(j, null, 2) : JSON.stringify(j); } catch (_) { const m = f.querySelector('[data-mkjson]'); if (m) m.textContent = '⚠ JSON invalide : mise en forme impossible.'; return; } }
    else if (k === 'plus') ta.rows = Math.min(40, (+ta.rows || 8) + 6);
    else if (k === 'clr') ta.value = '';
    ta.dispatchEvent(new Event('input', { bubbles: true })); });
  card.addEventListener('change', (e) => { const t = e.target; if (!t.matches || !t.matches('[data-mkb=tpl]')) return; const ta = t.closest('[data-mkform]').querySelector('[data-f=body]'); if (t.value) { ta.value = t.value; ta.dispatchEvent(new Event('input', { bubbles: true })); } t.value = ''; });
  if (typeof mkExecMount === 'function') mkExecMount(card, { host: q('[data-slot=exec]'), out: q('[data-slot=res]'), watch: () => q('[data-mktable]'), rules: () => mkSet().rules, summary: mkRuleSummary, act: MK_ACT, setId: () => MK.cur, tab: tabNow, msg: mkMsg, seen: () => MKSEEN });
  if (typeof mkNlMount === 'function') mkNlMount(card, {
    slot: q('[data-slot=nl]'),
    seen: () => MKSEEN,
    addRules: async (rs) => { const st = mkSet(); rs.forEach((r) => st.rules.push({ ...r, id: mkId() })); await mkSave(); renderSets(); },
    detect: async () => {
      const t = await tabNow(); if (!t) throw new Error('Aucun onglet actif.');
      const stt = await mkMsg({ type: 'mock:status' }); const active = !!(stt && stt.sess && stt.sess[t.id]);
      if (!active) { const rs = await mkMsg({ type: 'mock:start', tabId: t.id, setId: MK.cur, mode: 'page' }); if (!rs.ok) throw new Error(rs.error || 'Activation impossible.'); }
      await chrome.tabs.reload(t.id); setTimeout(refreshState, 3000); refreshState();
      return '✔ Observation active (mode page) et onglet rechargé : utilise le site, les API apparaissent ci-dessous.';
    }
  });
  const timer = setInterval(() => { if (!card.isConnected) { clearInterval(timer); return; } refreshState(); }, 1500);
  let editing = null;
  const showForm = (r) => { editing = r; q('[data-mkformbox]').innerHTML = mkFormHtml(r); q('[data-mkformbox]').querySelectorAll('label').forEach((l) => { l.style.display = 'block'; l.style.margin = '5px 0'; }); q('[data-mkformbox]').querySelectorAll('input:not([type=checkbox]),select,textarea').forEach((x) => { x.style.width = '100%'; x.style.boxSizing = 'border-box'; }); syncForm(); q('[data-mkformbox]').scrollIntoView({ block: 'nearest' }); };
  const syncForm = () => {
    const f = q('[data-mkform]'); if (!f) return; const a = f.querySelector('[data-f=action]').value;
    f.querySelectorAll('[data-mkp]').forEach((d) => { d.hidden = d.dataset.mkp !== a; });
    const j = f.querySelector('[data-mkjson]'); const b = f.querySelector('[data-f=body]').value.trim();
    if (j) { j.textContent = ''; if (b && /^[\[{]/.test(b)) { try { JSON.parse(b); j.textContent = '✔ JSON valide'; } catch (e) { j.textContent = '⚠ JSON invalide : ' + e.message; } } }
  };
  /** Remplit le formulaire depuis une règle suggérée ; ne remplace jamais un corps déjà saisi sans le dire. */
  const fillForm = (sug, force) => {
    const f = q('[data-mkform]'); if (!f) return; const set = (n, v) => { const el = f.querySelector(`[data-f=${n}]`); if (el && v !== undefined && v !== null) el.value = v; };
    set('method', sug.method); set('url', sug.url); set('action', 'mock'); set('status', sug.status); set('headers', sug.headers);
    const nameEl = f.querySelector('[data-f=note]'); if (nameEl && !nameEl.value.trim()) nameEl.value = sug.note;
    const bodyEl = f.querySelector('[data-f=body]'); if (bodyEl && (force || !bodyEl.value.trim())) bodyEl.value = sug.body || '';
    syncForm();
    const j = f.querySelector('[data-mkjson]'); if (j && sug.body) j.textContent = (j.textContent ? j.textContent + ' · ' : '') + 'Corps copié de la vraie réponse : relis-le (données personnelles possibles) avant d’enregistrer.';
  };
  const newFromSeen = (c) => { showForm({ id: mkId(), _new: true, on: true }); fillForm(mkFromSeen(c), true); q('[data-mkformbox]').scrollIntoView({ block: 'nearest' }); };
  card.addEventListener('input', (e) => { if (e.target.matches('[data-mkfilter]')) { renderSeen(); return; } if (e.target.closest('[data-mkform]')) { syncForm(); if (e.target.matches('[data-f=url]')) { const c = MKSEEN.find((x) => mkPattern(x.url) === e.target.value); if (c) fillForm(mkFromSeen(c), false); } } });
  card.addEventListener('change', async (e) => {
    const t = e.target;
    if (t.matches('[data-mkpick]')) { const c = MKSEEN.find((x) => x.k === t.value); if (c) fillForm(mkFromSeen(c), true); return; }
    if (t.matches('[data-mkset]')) { MK.cur = t.value; await mkSave(); renderSets(); q('[data-mkformbox]').innerHTML = ''; return; }
    if (t.matches('[data-mkpre]') && t.value !== '') { const p = MK_PRESETS[+t.value]; t.value = ''; showForm({ id: mkId(), _new: true, on: true, method: 'ANY', url: '', ...p.r }); return; }
    if (t.matches('[data-mk=on]')) { const r = mkSet().rules.find((x) => x.id === t.dataset.id); if (r) { r.on = t.checked; await mkSave(); } return; }
    if (t.matches('[data-mkfile]') && t.files[0]) {
      try {
        const d = JSON.parse(await t.files[0].text());
        if (d.format !== 'qa-agent-mock' || !Array.isArray(d.sets)) throw new Error('fichier non reconnu');
        const add1 = d.sets.map((s) => ({ id: mkId(), name: String(s.name || 'Importé').slice(0, 60), rules: (s.rules || []).map((r) => ({ ...r, id: mkId() })) }));
        MK.sets.push(...add1); MK.cur = add1[0] ? add1[0].id : MK.cur; await mkSave(); renderSets(); add('sys', `⬆ ${add1.length} jeu(x) de règles importé(s).`);
      } catch (err) { add('err', 'Import impossible : ' + (err.message || err)); }
      t.value = '';
    } else if (t.matches('[data-f=action]')) syncForm();
  });
  card.addEventListener('click', async (e) => {
    const row = e.target.closest('[data-seen]'); if (row && !e.target.closest('button')) { const c = MKSEEN.find((x) => x.k === row.dataset.seen); if (c) newFromSeen(c); return; }
    const b = e.target.closest('[data-mk]'); if (!b || b.tagName !== 'BUTTON') return;
    if (b.dataset.mk === 'fromseen') { const c = MKSEEN.find((x) => x.k === b.dataset.k); if (c) newFromSeen(c); return; }
    if (b.dataset.mk === 'seenclear') { const t0 = await tabNow(); if (t0) await mkMsg({ type: 'mock:seenclear', tabId: t0.id }); MKSEEN = []; renderSeen(); return; }
    const k = b.dataset.mk, id = b.dataset.id, s = mkSet(), i = s.rules.findIndex((x) => x.id === id);
    if (k === 'start') {
      // Permission « débogage » refusée ou absente (Firefox) : repli automatique sur le mode « page » (fetch / XHR remplacés dans la page), sans aucune permission
      const dbg = typeof respEnsureDebugger === 'function' ? await respEnsureDebugger() : false;
      const t = await tabNow(); if (!t) { add('err', 'Aucun onglet actif.'); return; }
      const rs = await mkMsg({ type: 'mock:start', tabId: t.id, setId: MK.cur, mode: dbg ? 'debug' : 'page' });
      if (!rs.ok) add('err', rs.error || 'Activation impossible.');
      else {
        add('sys', `🧪 Mock réseau actif (${rs.mode === 'page' ? 'mode page, sans débogage' : 'mode débogage'}) sur « ${String(t.title || t.url).slice(0, 50)} » (${s.rules.filter((r) => r.on !== false).length} règle(s)).`);
        if (rs.mode === 'page') add('sys', 'ℹ️ Mode page : seuls les appels API (fetch / XHR) sont simulés — pas les images, scripts ou service workers. Recharge l’onglet pour couvrir aussi les appels faits au chargement.');
      }
      refreshState();
    } else if (k === 'stop') { const t = await tabNow(); if (t) await mkMsg({ type: 'mock:stop', tabId: t.id }); add('sys', '🧪 Mock réseau désactivé : les appels repassent normalement.'); refreshState(); }
    else if (k === 'add') showForm({ id: mkId(), _new: true, on: true, method: 'ANY', action: 'mock', status: 200, url: '' });
    else if (k === 'edit' && i >= 0) showForm({ ...s.rules[i] });
    else if (k === 'dup' && i >= 0) { s.rules.splice(i + 1, 0, { ...s.rules[i], id: mkId(), note: (s.rules[i].note || '') + ' (copie)' }); await mkSave(); renderSets(); }
    else if (k === 'del' && i >= 0) { if (await askConfirm('Supprimer cette règle ?')) { s.rules.splice(i, 1); await mkSave(); renderSets(); } }
    else if ((k === 'up' || k === 'down') && i >= 0) { const j = k === 'up' ? i - 1 : i + 1; if (j >= 0 && j < s.rules.length) { [s.rules[i], s.rules[j]] = [s.rules[j], s.rules[i]]; await mkSave(); renderSets(); } }
    else if (k === 'cancel') { editing = null; q('[data-mkformbox]').innerHTML = ''; }
    else if (k === 'save') {
      const f = q('[data-mkform]'); const v = (n) => (f.querySelector(`[data-f=${n}]`) || {}).value;
      const r = { id: editing.id, on: editing.on !== false, note: String(v('note') || '').trim(), method: v('method'), url: String(v('url') || '').trim(), action: v('action'), status: +v('status') || 200, delay: +(v('action') === 'delay' ? v('delay2') : v('delay')) || 0, headers: v('headers'), body: v('body'), error: v('error'), redirect: String(v('redirect') || '').trim(), hdrEdits: v('hdrEdits') };
      if (!r.url) { add('err', 'Indique un motif d’URL (ex. */api/panier*).'); return; }
      if (r.action === 'redirect' && !/^https?:\/\//i.test(r.redirect)) { add('err', 'La redirection demande une adresse complète (https://…).'); return; }
      const j = s.rules.findIndex((x) => x.id === r.id); if (j >= 0) s.rules[j] = r; else s.rules.push(r);
      await mkSave(); editing = null; q('[data-mkformbox]').innerHTML = ''; renderSets();
      if ((await mkMsg({ type: 'mock:status' })).sess) { /* le moteur relit les règles tout seul (storage.onChanged) */ }
    } else if (k === 'setnew') { const n = await panelPrompt('Nom du nouveau jeu de règles', 'Jeu de règles ' + (MK.sets.length + 1)); if (n) { const ns = { id: mkId(), name: String(n).slice(0, 60), rules: [] }; MK.sets.push(ns); MK.cur = ns.id; await mkSave(); renderSets(); } }
    else if (k === 'setren') { const n = await panelPrompt('Nouveau nom', s.name); if (n) { s.name = String(n).slice(0, 60); await mkSave(); renderSets(); } }
    else if (k === 'setdel') { if (MK.sets.length < 2) { add('err', 'Garde au moins un jeu de règles.'); return; } if (await askConfirm(`Supprimer le jeu « ${s.name} » et ses ${s.rules.length} règle(s) ?`)) { MK.sets = MK.sets.filter((x) => x !== s); MK.cur = MK.sets[0].id; await mkSave(); renderSets(); } }
    else if (k === 'exp') download(JSON.stringify({ format: 'qa-agent-mock', version: 1, exportedAt: new Date().toISOString(), sets: MK.sets.map((x) => ({ name: x.name, rules: x.rules.map(({ id: _i, ...r }) => r) })) }, null, 2), 'mock-reseau-' + new Date().toISOString().slice(0, 10) + '.json', 'application/json');
    else if (k === 'imp') q('[data-mkfile]').click();
    else if (k === 'pw') { if (!s.rules.some((r) => r.on !== false)) { add('err', 'Aucune règle active à exporter.'); return; } download(mkPlaywright(s), 'mock-reseau.js', 'text/javascript'); }
    else if (k === 'logclear') { await mkMsg({ type: 'mock:clear' }); refreshState(); }
  });
  return card;
}
const _mockBtn = document.getElementById('mockBtn');
if (_mockBtn) _mockBtn.onclick = () => openMockCard();
