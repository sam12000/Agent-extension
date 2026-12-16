// 🪟 Multi-onglets : enregistrer un parcours qui passe d'un onglet du navigateur à l'autre (site, boîte yopmail, back-office…),
// le reproduire (l'exécution suit l'onglet de chaque étape) puis l'enregistrer comme scénario.
// Chaque étape porte son onglet (T1, T2…) et l'adresse de départ de cet onglet. Rien n'est envoyé à l'IA pendant l'enregistrement.

const MT = { active: false, tabs: new Map(), events: [], winId: null, startedAt: null, card: null, n: 0 };
let mtLastMap = null;               // correspondance T1, T2… ↔ onglets réels de la dernière exécution (cas enchaînés)
const mtOpenedDuringRun = [];       // onglets ouverts par une page pendant une exécution (lien target=_blank…)

const mtHost = (u) => { try { return new URL(u).host; } catch (_) { return ''; } };
const mtLabelOf = (tabId) => (MT.tabs.get(tabId) || {}).label || null;

/** Remplace dans le texte enregistré les valeurs connues par leurs variables (comptes de test, yopmail créé pendant l'enregistrement). */
function mtMaskValue(v, ctx = {}) {
  let s = String(v ?? '');
  const acc = (ctx.accounts || []).find(a => a.email && s === a.email);
  if (acc) return acc.id === 'client' ? '{{email}}' : `{{email:${acc.id}}}`;
  if (/^[^@\s]+@yopmail\.(com|fr|net)$/i.test(s)) return '{{yopmail.email}}';
  return s;
}
const mtYopLogin = (u) => { const m = /yopmail\.(?:com|fr|net)\/.*[?&]login=([^&#]+)/i.exec(String(u || '')); return m ? decodeURIComponent(m[1]).toLowerCase() : null; };
const mtIsYop = (u) => /(^|\.)yopmail\.(com|fr|net)$/i.test(mtHost(u));
/** Boîte yopmail de l'adresse saisie pendant l'enregistrement → {{yopmail.inbox}} (sinon l'adresse reste telle quelle). */
function mtMaskUrl(u, ctx = {}) {
  const lg = mtYopLogin(u);
  return lg && (ctx.newYop || new Set()).has(lg) ? '{{yopmail.inbox}}' : String(u || '');
}

/** Texte d'action lisible pour un événement de l'enregistreur. */
function mtActionText(ev, ctx) {
  const d = ev.el || {};
  const what = d.label || d.text || d.placeholder || d.name || d.tag || 'l’élément';
  switch (ev.kind) {
    case 'click': return `Cliquer sur « ${what} »`;
    case 'type': return `Saisir « ${ev.secret ? '{{password}}' : mtMaskValue(ev.value, ctx)} » dans « ${what} »`;
    case 'press': return `Valider avec la touche Entrée${what ? ` dans « ${what} »` : ''}`;
    case 'select': return `Choisir « ${ev.value} » dans « ${what} »`;
    case 'check': return `${ev.value ? 'Cocher' : 'Décocher'} « ${what} »`;
    default: return '';
  }
}

/** Événements enregistrés → plan exécutable (étapes rattachées à leur onglet). Fonction pure (testée). */
function mtEventsToPlan(events, opts = {}) {
  const evs = events || [];
  const accounts = opts.accounts || [];
  // Adresses yopmail saisies et absentes des comptes : nouvelle identité à chaque reproduction
  const newYop = new Set(evs.filter(e => e.kind === 'type' && !e.secret && /^[^@\s]+@yopmail\.(com|fr|net)$/i.test(String(e.value || '')) && !accounts.some(a => a.email === e.value)).map(e => String(e.value).split('@')[0].toLowerCase()));
  const ctx = { accounts, newYop };
  const steps = []; const firstUrl = {}; const rawUrl = {}; const opened = {}; const acted = new Set(); const tabs = [];
  let cur = null, pend = null;
  const setUrl = (tb, u) => { if (u && /^https?:/.test(u) && !rawUrl[tb]) { rawUrl[tb] = u; firstUrl[tb] = mtMaskUrl(u, ctx); } };
  const switchStep = (tb) => {
    const h = firstUrl[tb] === '{{yopmail.inbox}}' ? 'boîte yopmail' : mtHost(rawUrl[tb] || '');
    steps.push({ action: `Passer sur l’onglet ${tb}${h ? ` (${h})` : ''}`, expected: `L’onglet ${tb} est affiché`, tab: tb, tabSwitch: true });
    cur = tb;
  };
  // Onglet yopmail visité sans action captée (le contenu des e-mails est dans un cadre non enregistré) : étape déduite
  const flushYop = () => {
    if (!pend || pend === cur || acted.has(pend) || !mtIsYop(rawUrl[pend] || '')) return;
    switchStep(pend);
    steps.push({ action: 'Ouvrir le dernier e-mail reçu et cliquer sur son lien de confirmation', expected: 'Le lien de l’e-mail est ouvert', tab: pend, hint: 'étape déduite : le clic dans l’e-mail n’est pas capté par l’enregistreur' });
    acted.add(pend);
  };
  for (const ev of evs) {
    const tb = ev.tab || 'T1';
    if (!tabs.includes(tb) && ev.kind !== 'tabclose') tabs.push(tb);
    if (ev.kind === 'tabopen') { if (ev.opener) { opened[tb] = ev.opener; if (ev.opener === pend) flushYop(); } setUrl(tb, ev.url); continue; }
    if (ev.kind === 'page' || ev.kind === 'state') {
      setUrl(tb, ev.url);
      const last = steps[steps.length - 1];
      if (ev.kind === 'state' && last && last.tab === tb && last.auto && (ev.h1 || ev.title)) { last.expected = `La page « ${String(ev.h1 || ev.title).slice(0, 90)} » s’affiche`; last.auto = false; }
      continue;
    }
    if (ev.kind === 'tabswitch') { if (tb !== pend) { flushYop(); pend = tb; } continue; }
    if (ev.kind === 'tabclose') continue;
    const text = mtActionText(ev, ctx); if (!text) continue;
    if (cur !== tb) { if (cur !== null) switchStep(tb); else cur = tb; }
    acted.add(tb); pend = tb;
    const prev = steps[steps.length - 1];
    if (ev.kind === 'press' && prev && prev.tab === tb && /^Saisir /.test(prev.action) && !prev.merged) { prev.action += ' puis valider avec Entrée'; prev.merged = true; continue; }
    steps.push({ action: text, expected: 'L’action est prise en compte', tab: tb, auto: true });
  }
  steps.forEach(s => { s.tabUrl = firstUrl[s.tab] || ''; if (opened[s.tab]) s.tabOpener = opened[s.tab]; delete s.auto; delete s.merged; });
  const used = tabs.filter(t => steps.some(s => s.tab === t));
  const title = String(opts.title || '').trim() || `Parcours multi-onglets (${used.length} onglet${used.length > 1 ? 's' : ''})`;
  return {
    title, preconditions: used.length > 1 ? `Parcours sur ${used.length} onglets : ${used.map(t => `${t}${firstUrl[t] ? ' = ' + (firstUrl[t] === '{{yopmail.inbox}}' ? 'boîte yopmail' : mtHost(rawUrl[t]) || firstUrl[t]) : ''}`).join(' · ')}` : '',
    startUrl: firstUrl.T1 && /^https?:/.test(firstUrl.T1) ? firstUrl.T1 : null,
    steps: steps.map(s => ({ ...s, src: s.action, srcExpected: s.expected, site: null, squad: null, hint: s.hint || '', figma: null })),
    vars: {}, hints: [], multiTab: true, tabs: used
  };
}

/** Avant chaque étape : se place sur l'onglet de l'étape (repris, ouvert par la page, ou ouvert à son adresse). */
async function mtSwitchForStep(p, step, tab, vars = {}) {
  const label = step.tab; if (!label) return null;
  if (!p.tabMap) {
    p.tabMap = p.chained && mtLastMap ? { ...mtLastMap } : {};
    const first = (p.steps.find(s => s.tab) || {}).tab || 'T1';
    if (!Object.values(p.tabMap).includes(tab.id) && p.tabMap[first] == null) p.tabMap[first] = tab.id;
  }
  const alive = async (id) => { if (id == null) return null; try { return await chrome.tabs.get(id); } catch (_) { return null; } };
  let t = await alive(p.tabMap[label]), how = 'existing';
  if (!t) {
    const known = new Set(Object.values(p.tabMap));
    // Onglet ouvert par une page de l'exécution (lien « nouvel onglet ») : on le reprend
    const cand = mtOpenedDuringRun.filter(x => !known.has(x.id) && known.has(x.opener));
    for (const c of cand) { t = await alive(c.id); if (t) { how = 'opener'; break; } }
    if (!t) {
      let url = String(step.tabUrl || '');
      if (typeof withVars === 'function') url = withVars(url, vars);
      if (url && !/^https?:/i.test(url)) url = '';
      if (url && typeof envViolation === 'function') { const ev = await envViolation(url); if (ev) throw new Error(ev); }
      if (url && typeof isAllowedUrl === 'function' && !(await isAllowedUrl(url))) throw new Error('Domaine hors périmètre pour l’onglet ' + label + ' (Options > Domaines autorisés) : ' + url);
      t = await chrome.tabs.create({ windowId: tab.windowId, url: url || 'about:blank', active: true });
      how = 'created';
    }
    p.tabMap[label] = t.id;
  }
  mtLastMap = { ...p.tabMap };
  if (t.id === tab.id) return null;
  await chrome.tabs.update(t.id, { active: true });
  try { if (chrome.windows && chrome.windows.update) await chrome.windows.update(t.windowId, { focused: true }); } catch (_) { /* fenêtre déjà active */ }
  Object.assign(tab, await chrome.tabs.get(t.id)); // même objet : toute l'exécution suit le nouvel onglet
  if (typeof runTabId !== 'undefined') runTabId = t.id;
  if (typeof runTabsSetExec === 'function') runTabsSetExec(t.id);
  if (typeof waitReady === 'function' && /^https?:/.test(tab.url || tab.pendingUrl || '')) { try { await waitReady(t.id); } catch (_) { /* page lente : l'étape le signalera */ } }
  return { label, id: t.id, how, title: tab.title, url: tab.url };
}

if (chrome.tabs && chrome.tabs.onCreated) chrome.tabs.onCreated.addListener((t) => {
  if (typeof run !== 'undefined' && run && t.openerTabId != null) { mtOpenedDuringRun.push({ id: t.id, opener: t.openerTabId }); if (mtOpenedDuringRun.length > 30) mtOpenedDuringRun.shift(); }
  if (!MT.active) return;
  if (MT.winId != null && t.windowId !== MT.winId) return;
  const lab = mtTrack(t.id);
  MT.events.push({ kind: 'tabopen', tab: lab, opener: t.openerTabId != null ? mtLabelOf(t.openerTabId) : null, url: t.pendingUrl || t.url || '', ts: Date.now() });
  mtDraw();
});

// ---------------- Enregistrement ----------------
function mtTrack(tabId) {
  if (!MT.tabs.has(tabId)) MT.tabs.set(tabId, { label: 'T' + (++MT.n) });
  return MT.tabs.get(tabId).label;
}
async function mtInject(tabId) {
  try {
    const t = await chrome.tabs.get(tabId);
    if (!/^https?:/.test(t.url || '')) return false;
    if (typeof injectRecorder === 'function') await injectRecorder(tabId);
    else { await chrome.scripting.executeScript({ target: { tabId }, files: ['record.js'] }); await chrome.tabs.sendMessage(tabId, { type: 'rec:start' }); }
    return true;
  } catch (_) { return false; }
}
async function mtStart() {
  if (MT.active) return;
  if (typeof rec !== 'undefined' && rec.active) { add('err', 'Un enregistrement 🎬 Apprendre est déjà en cours : arrête-le d’abord.'); return; }
  const [t] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  if (!t) { add('err', 'Aucun onglet actif.'); return; }
  MT.active = true; MT.tabs = new Map(); MT.events = []; MT.n = 0; MT.winId = t.windowId; MT.startedAt = Date.now();
  mtTrack(t.id);
  if (!(await mtInject(t.id))) add('sys', '⚠ Onglet T1 non enregistrable (page interne) : ouvre une page web, l’enregistrement la suivra.');
  add('sys', '🪟 Enregistrement multi-onglets démarré : fais ton parcours, change d’onglet, ouvre-en de nouveaux (boîte yopmail, back-office…). Chaque onglet reçoit un repère T1, T2…');
  mtDraw();
}
async function mtStop() {
  if (!MT.active) return null;
  MT.active = false;
  for (const id of MT.tabs.keys()) { try { await chrome.tabs.sendMessage(id, { type: 'rec:stop' }); } catch (_) { /* onglet fermé */ } }
  const accounts = typeof getAccounts === 'function' ? await getAccounts().catch(() => []) : [];
  const title = MT.card ? MT.card.querySelector('[data-mt=title]').value : '';
  const p = mtEventsToPlan(MT.events, { title, accounts });
  mtDraw();
  if (!p.steps.length) { add('err', '🪟 Aucune action enregistrée : rien à reproduire.'); return null; }
  try { p.agent = await getActiveAgent(); p.agent = p.agent ? { id: p.agent.id, name: p.agent.name } : null; } catch (_) { /* agent inconnu */ }
  add('sys', `🪟 Enregistrement terminé : ${p.steps.length} étape(s) sur ${p.tabs.length} onglet(s). ▶ Reproduis-le, ✏ modifie-le ou 🗂 ajoute-le aux scénarios.`);
  plan = p;
  const el = renderPlan(p, true);
  mtPlanExtras(el, p);
  return p;
}
/** Boutons propres au multi-onglets sous le plan : reproduire puis enregistrer le scénario en un clic. */
function mtPlanExtras(el, p) {
  const box = document.createElement('div'); box.className = 'acts';
  box.innerHTML = '<button data-mtx="replaysave" class="primary" title="Rejoue le parcours dans ses onglets puis propose de l’enregistrer comme scénario">▶ Reproduire puis 🗂 enregistrer</button>';
  el.appendChild(box);
  box.querySelector('[data-mtx=replaysave]').addEventListener('click', async (e) => {
    if (typeof run !== 'undefined' && run) return;
    e.currentTarget.disabled = true; el.querySelectorAll('.acts').forEach(a => a.remove());
    const dock = document.getElementById('runDock'), ownBar = !runCtl;
    if (ownBar) { skipIds = new Set(); skipCurrent = false; dock.onclick = onRunBarClick; runCtl = { bar: dock, list: [{ id: p.title }], current: p.title, paused: false, pendingIds: [p.title], plan: p }; refreshRunBar(); }
    let r = null;
    try { r = await runPlan(p, el); } finally { if (ownBar && runCtl) { runCtl.bar.innerHTML = ''; runCtl.bar.hidden = true; runCtl = null; } setBusy(false); }
    if (!r) return;
    const res = add('plan card-in', `<h3>🪟 ${r.verdict === 'PASS' ? '✅' : '❌'} Reproduction : ${esc(r.verdict)} (${r.steps.filter(s => s.status === 'pass').length}/${r.steps.length})</h3><div class="meta">Enregistre le parcours tel qu’il a été joué (étapes modifiées en direct comprises).</div>`, true);
    if (typeof scenarioAddForm === 'function') scenarioAddForm(res, p, r);
  });
}

chrome.runtime.onMessage && chrome.runtime.onMessage.addListener((msg, sender) => {
  if (msg.type !== 'rec:event' || !MT.active || !sender.tab || !MT.tabs.has(sender.tab.id)) return;
  MT.events.push({ ...msg.ev, tab: mtLabelOf(sender.tab.id) });
  mtDraw();
});
if (chrome.tabs && chrome.tabs.onActivated) chrome.tabs.onActivated.addListener(({ tabId, windowId }) => {
  if (!MT.active || (MT.winId != null && windowId !== MT.winId)) return;
  const known = MT.tabs.has(tabId); const lab = mtTrack(tabId);
  MT.events.push({ kind: 'tabswitch', tab: lab, ts: Date.now() });
  if (!known) chrome.tabs.get(tabId).then(t => { MT.events.push({ kind: 'page', tab: lab, url: t.url, title: t.title, ts: Date.now() }); }).catch(() => {});
  mtInject(tabId); mtDraw();
});
if (chrome.tabs && chrome.tabs.onUpdated) chrome.tabs.onUpdated.addListener((tabId, info) => {
  if (MT.active && MT.tabs.has(tabId) && info.status === 'complete') mtInject(tabId); // page rechargée : l'enregistreur est réinjecté
});
if (chrome.tabs && chrome.tabs.onRemoved) chrome.tabs.onRemoved.addListener((tabId) => {
  if (MT.active && MT.tabs.has(tabId)) { MT.events.push({ kind: 'tabclose', tab: mtLabelOf(tabId), ts: Date.now() }); mtDraw(); }
});

function mtDraw() {
  const c = MT.card; if (!c || !document.body.contains(c)) return;
  const q = (k) => c.querySelector(`[data-mt=${k}]`);
  q('start').disabled = MT.active; q('stop').disabled = !MT.active;
  q('state').textContent = MT.active ? `● Enregistrement en cours — ${MT.tabs.size} onglet(s) suivi(s)` : (MT.events.length ? 'Enregistrement arrêté.' : 'Prêt.');
  const acts = MT.events.filter(e => !['page', 'state', 'tabswitch'].includes(e.kind));
  q('log').textContent = acts.slice(-40).map(e => {
    if (e.kind === 'tabopen') return `🪟 ${e.tab} ouvert${e.opener ? ' depuis ' + e.opener : ''}${e.url ? ' — ' + e.url : ''}`;
    if (e.kind === 'tabclose') return `✕ ${e.tab} fermé`;
    return `[${e.tab}] ${mtActionText(e, {}) || e.kind}`;
  }).join('\n') || '(aucune action pour l’instant)';
  q('tabs').innerHTML = [...MT.tabs.entries()].map(([id, v]) => `<button data-mt-tab="${id}" title="Aller sur cet onglet">🪟 ${esc(v.label)}</button>`).join(' ');
}

async function openMultiTabCard() {
  if (MT.card && document.body.contains(MT.card)) { MT.card.scrollIntoView({ behavior: 'smooth' }); return MT.card; }
  MT.card = add('plan card-in', `<h3>🪟 Multi-onglets <span class="meta" style="font-weight:400">— parcours entre plusieurs onglets du navigateur</span></h3>
    <div class="meta">1. <b>● Enregistrer</b> puis fais ton parcours en passant d’un onglet à l’autre (ex. inscription sur le site → confirmation dans la boîte yopmail → retour sur le site). 2. <b>⏹ Arrêter</b> : le parcours devient un plan dont chaque étape porte son onglet (T1, T2…). 3. <b>▶ Reproduire</b> : l’exécution rouvre ou reprend chaque onglet et le suit. 4. <b>🗂</b> l’enregistrer comme scénario. Les mots de passe restent masqués ({{password}}), les adresses yopmail deviennent {{yopmail.email}} / {{yopmail.inbox}} (nouvelle identité à chaque reproduction).</div>
    <label>Titre<input data-mt="title" placeholder="ex. Inscription avec confirmation par e-mail"></label>
    <div class="acts"><button class="primary" data-mt="start">● Enregistrer</button><button data-mt="stop" disabled>⏹ Arrêter et créer le plan</button></div>
    <div class="meta" data-mt="state"></div><div data-mt="tabs"></div>
    <pre data-mt="log" style="max-height:160px;overflow:auto;white-space:pre-wrap;font-size:11px;background:var(--bg2, #f6f6f6);border-radius:6px;padding:6px;margin:6px 0 0"></pre>`, true);
  MT.card.addEventListener('click', async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.mt === 'start') { await mtStart(); return; }
    if (b.dataset.mt === 'stop') { await mtStop(); return; }
    if (b.dataset.mtTab) { const id = +b.dataset.mtTab; try { const t = await chrome.tabs.get(id); await chrome.tabs.update(id, { active: true }); if (chrome.windows && chrome.windows.update) await chrome.windows.update(t.windowId, { focused: true }); } catch (_) { add('err', 'Onglet fermé.'); } }
  });
  mtDraw();
  return MT.card;
}
const _mtBtn = document.getElementById('modeTabs');
if (_mtBtn) { _mtBtn.onclick = () => openMultiTabCard(); if (typeof moduleOn === 'function') moduleOn('tabs').then(on => { if (!on) _mtBtn.style.display = 'none'; }); }
