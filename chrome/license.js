// 💳 Offres et licence : essai gratuit de 3 jours (modules sans IA, quelques blocs par module), Pro 5 €/mois (quelques blocs par module),
// Complète 10 €/mois (tous les blocs). Clé d'activation = charge signée (ECDSA P-256) vérifiée hors ligne avec la clé PUBLIQUE de license-config.js.
// Limite connue : une extension reste du code lisible côté client ; ce contrôle décourage l'usage et la copie courante mais ne remplace pas
// une vérification côté serveur. Les blocs hors offre sont masqués (non affichés, non utilisables), sans en révéler le nom.
(() => {
  if (typeof document === 'undefined' || window.__QA_LIC__) return; window.__QA_LIC__ = true;
  const CFG = window.QA_LICENCE_CFG || (window.QA_LICENCE_CFG = { trialDays: 3, prices: { pro: 5, full: 10 }, blocks: { trial: 1, pro: 2 }, paidOnly: ['pageCtlBtn', 'almBtn'], checkout: {}, pubkey: null });
  const DAY = 864e5, HOUR = 36e5;
  const IS_PANEL = !!document.getElementById('modeBar');
  const dec = (s) => { s = String(s).replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '='; return Uint8Array.from(atob(s), c => c.charCodeAt(0)); };
  async function verify(key) {
    if (!CFG.pubkey) return { ok: false, why: 'Activation par clé indisponible : l’éditeur n’a pas encore renseigné sa clé publique.' };
    try {
      const [p, s] = String(key || '').trim().split('.'); if (!p || !s) return { ok: false, why: 'Clé incomplète.' };
      const bytes = dec(p), sig = dec(s);
      const pub = await crypto.subtle.importKey('jwk', CFG.pubkey, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
      if (!(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, pub, sig, bytes))) return { ok: false, why: 'Clé invalide.' };
      const pl = JSON.parse(new TextDecoder().decode(bytes));
      if (!['pro', 'full'].includes(pl.p)) return { ok: false, why: 'Offre inconnue dans cette clé.' };
      if (pl.exp && Date.now() > pl.exp) return { ok: false, expired: true, plan: pl.p, why: 'Abonnement expiré le ' + new Date(pl.exp).toLocaleDateString() + '.' };
      return { ok: true, plan: pl.p, exp: pl.exp || 0, id: pl.id || '' };
    } catch (_) { return { ok: false, why: 'Clé illisible.' }; }
  }
  async function rawGet() {
    let l = {}, s = {};
    try { l = (await chrome.storage.local.get('licence')).licence || {}; } catch (_) { l = {}; }
    try { s = (await chrome.storage.sync.get('licenceTrial')).licenceTrial || {}; } catch (_) { s = {}; }
    const starts = [l.trialStart, s.start].filter(n => Number.isFinite(n));
    let start = starts.length ? Math.min(...starts) : Date.now();
    if (l.trialStart !== start) { try { await chrome.storage.local.set({ licence: { ...l, trialStart: start } }); } catch (_) {} }
    if (s.start !== start) { try { await chrome.storage.sync.set({ licenceTrial: { start } }); } catch (_) {} }
    return { key: l.key || '', start };
  }
  let cache = null, cacheAt = 0;
  async function state(force) {
    if (!force && cache && Date.now() - cacheAt < 30000) return cache;
    const r = await rawGet(), trialEnd = r.start + (CFG.trialDays || 3) * DAY;
    let st;
    const v = r.key ? await verify(r.key) : null;
    if (v && v.ok) st = { tier: v.plan, exp: v.exp, id: v.id };
    else if (Date.now() < trialEnd) st = { tier: 'trial', left: trialEnd - Date.now(), keyMsg: v && v.why };
    else st = { tier: 'expired', keyMsg: v && v.why, subExpired: !!(v && v.expired) };
    cache = st; cacheAt = Date.now(); return st;
  }
  async function activate(key) {
    const v = await verify(key);
    if (!v.ok) return v;
    let l = {}; try { l = (await chrome.storage.local.get('licence')).licence || {}; } catch (_) {}
    await chrome.storage.local.set({ licence: { ...l, key: String(key).trim() } }); cache = null; await refresh(); return v;
  }
  async function deactivate() { let l = {}; try { l = (await chrome.storage.local.get('licence')).licence || {}; } catch (_) {} delete l.key; await chrome.storage.local.set({ licence: l }); cache = null; await refresh(); }
  /** Nombre de blocs utilisables sur n blocs : essai = 1, Pro = 2 au plus, Complète = tous. Les autres sont grisés. */
  const limitOf = (tier, n) => tier === 'full' ? n : tier === 'pro' ? Math.min(n, Math.max(1, ((CFG.blocks || {}).pro) || 2)) : tier === 'trial' ? Math.min(n, Math.max(0, ((CFG.blocks || {}).trial) == null ? 1 : CFG.blocks.trial)) : 0;
  /** Explorateur : types de phases autorisés par l'offre (null = tous). Pro : contrôles automatiques et scénarios enregistrés ; Complète : tout, dont les parcours libres de l'agent. */
  const SCOUT_LABELS = { qa: 'test libre par l’agent sur le site', scenario: 'scénario enregistré', a11y: 'audit accessibilité', legal: 'audit juridique', cyber: 'analyse cyber', perf: 'mesure de performance' };
  async function scoutAllowed() { const st = await state(); if (st.tier !== 'pro') return null; const l = (CFG.scout || {}).pro; return Array.isArray(l) ? l : ['scenario', 'a11y', 'perf']; }
  window.qaScoutAllowed = scoutAllowed; window.qaScoutLabels = SCOUT_LABELS;
  window.qaLicence = { state, activate, deactivate, verify, limitOf };

  // ---------------- Interface ----------------
  const mk = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
  const span = (t) => mk('span', '', t);
  function priceTxt(p) { return p + ' ' + (CFG.currency || '€'); }
  async function openOffers(reason) {
    document.querySelectorAll('.qa-lic-ov').forEach(x => x.remove());
    const st = await state(true);
    const ov = mk('div', 'qa-lic-ov'); ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true'); ov.setAttribute('aria-label', 'Offres');
    const box = mk('div', 'qa-lic-box'); ov.appendChild(box);
    const h = mk('h2', '', 'Choisir une offre'); box.appendChild(h);
    if (reason) box.appendChild(mk('p', 'qa-lic-why', reason));
    const grid = mk('div', 'qa-lic-grid'); box.appendChild(grid);
    const card = (cls, name, price, per, lines, btn) => {
      const c = mk('div', 'qa-lic-card ' + cls); c.appendChild(mk('b', 'qa-lic-name', name));
      const p = mk('div', 'qa-lic-price'); p.appendChild(mk('strong', '', price)); if (per) p.appendChild(span(' ' + per)); c.appendChild(p);
      const ul = mk('ul'); lines.forEach(l => ul.appendChild(mk('li', '', l))); c.appendChild(ul); if (btn) c.appendChild(btn); return c;
    };
    const buy = (plan) => {
      const b = mk('button', 'primary', 'Choisir'); b.type = 'button';
      const url = (CFG.checkout || {})[plan];
      if (url && /^https:\/\//.test(url)) b.addEventListener('click', () => window.open(url, '_blank', 'noopener'));
      else { b.textContent = 'Bientôt disponible'; b.disabled = true; b.title = 'Le paiement en ligne n’est pas encore ouvert : si vous avez une clé, saisissez-la ci-dessous.'; }
      return b;
    };
    const cur = (t) => st.tier === t ? ' qa-lic-cur' : '';
    grid.appendChild(card('free' + cur('trial'), 'Essai gratuit', '0 ' + (CFG.currency || '€'), (CFG.trialDays || 3) + ' jours', ['Modules sans IA', 'Un bloc par module', 'Aucune carte bancaire'], null));
    grid.appendChild(card('pro' + cur('pro'), 'Pro', priceTxt(CFG.prices.pro), 'par mois', ['Tous les modules, avec ou sans IA', '2 blocs au maximum par module', 'Résiliable à tout moment'], buy('pro')));
    grid.appendChild(card('full' + cur('full'), 'Complète', priceTxt(CFG.prices.full), 'par mois', ['Tous les blocs de tous les modules', 'Toutes les mises à jour', 'Résiliable à tout moment'], buy('full')));
    const kb = mk('div', 'qa-lic-key'); kb.appendChild(mk('label', '', 'J’ai une clé d’activation'));
    const inp = mk('input'); inp.type = 'text'; inp.placeholder = 'Coller la clé ici'; inp.setAttribute('autocomplete', 'off'); inp.spellcheck = false;
    const go = mk('button', 'primary', 'Activer'); go.type = 'button';
    const msg = mk('div', 'qa-lic-msg'); msg.setAttribute('role', 'status');
    go.addEventListener('click', async () => {
      const r = await activate(inp.value); msg.textContent = '';
      msg.appendChild(span(r.ok ? 'Clé activée : offre ' + (r.plan === 'full' ? 'Complète' : 'Pro') + '.' : (r.why || 'Clé refusée.')));
      msg.className = 'qa-lic-msg ' + (r.ok ? 'ok' : 'ko'); if (r.ok) setTimeout(() => ov.remove(), 1200);
    });
    const row = mk('div', 'qa-lic-row'); row.append(inp, go); kb.append(row, msg); box.appendChild(kb);
    if (st.tier === 'pro' || st.tier === 'full') { const off = mk('button', '', 'Retirer la clé de cet appareil'); off.type = 'button'; off.addEventListener('click', async () => { await deactivate(); ov.remove(); }); box.appendChild(off); }
    if (CFG.contact) { const h = mk('div', 'qa-lic-msg'); h.append(span('Besoin d’aide : '), mk('b', '', String(CFG.contact).slice(0, 120))); h.querySelector('b').setAttribute('data-no-i18n', ''); box.appendChild(h); }
    const close = mk('button', 'qa-lic-x', '✕'); close.type = 'button'; close.setAttribute('aria-label', 'Fermer'); close.title = 'Fermer'; close.addEventListener('click', () => ov.remove()); box.appendChild(close);
    ov.addEventListener('click', (e) => { if (e.target === ov) ov.remove(); });
    ov.addEventListener('keydown', (e) => { if (e.key === 'Escape') ov.remove(); });
    document.body.appendChild(ov); inp.focus();
  }
  window.qaOpenOffers = openOffers;

  function paintBar(st) {
    let bar = document.getElementById('qaLicBar');
    if (!bar) {
      bar = mk('div', 'qa-lic-bar'); bar.id = 'qaLicBar'; bar.setAttribute('role', 'status');
      const h = document.querySelector('body > header') || document.querySelector('header');
      if (h && h.parentNode) h.after(bar); else document.body.prepend(bar);
      bar.addEventListener('click', (e) => { if (e.target.closest('button')) openOffers(); });
    }
    bar.textContent = ''; bar.dataset.tier = st.tier;
    if (st.tier === 'full') { bar.hidden = true; return; }
    bar.hidden = false;
    const btn = mk('button', '', st.tier === 'pro' ? 'Passer à Complète' : 'Voir les offres'); btn.type = 'button';
    if (st.tier === 'trial') {
      const d = Math.floor(st.left / DAY), h = Math.floor((st.left % DAY) / HOUR);
      bar.append(span('Essai gratuit : '), mk('b', '', d + ' j ' + h + ' h'), span(' restants · modules sans IA, blocs limités '), btn);
    } else if (st.tier === 'pro') bar.append(span('Offre Pro · '), span('blocs limités par module '), btn);
    else bar.append(span(st.subExpired ? 'Abonnement expiré : renouvelez pour continuer ' : 'Essai terminé : choisissez une offre pour continuer '), btn);
  }

  // Blocs : ceux qui ne sont pas inclus dans l'offre restent visibles mais GRISÉS et verrouillés (essai : presque tous ; Pro : 2 au plus ; Complète : aucun).
  function gateBlocks(st) {
    if (!IS_PANEL) return;
    document.querySelectorAll('.card-in, .plan, .m').forEach(card => {
      if (card.closest('.qa-lic-ov') || card.dataset.licSkip) return;
      const own = (n) => n.closest('.card-in, .plan, .m') === card;
      const fss = [...card.querySelectorAll('fieldset')].filter(f => !f.parentElement.closest('fieldset') && own(f) && !(f.hasAttribute('hidden') && !f.hasAttribute('data-lic-grey')));
      const ok = limitOf(st.tier, fss.length); let grey = 0;
      fss.forEach((f, i) => {
        const off = i >= ok;
        if (off) { grey++; if (!f.hasAttribute('data-lic-grey')) { f.setAttribute('data-lic-grey', '1'); f.setAttribute('inert', ''); f.setAttribute('aria-disabled', 'true'); } }
        else if (f.hasAttribute('data-lic-grey')) { f.removeAttribute('data-lic-grey'); f.removeAttribute('inert'); f.removeAttribute('aria-disabled'); }
      });
      const notes = [...card.querySelectorAll('.qa-lic-lock')].filter(own);
      notes.slice(grey ? 1 : 0).forEach(n => n.remove());   // jamais plus d'un repère par module
      if (grey && !notes.length) {
        const note = mk('div', 'qa-lic-lock'); note.appendChild(span(st.tier === 'pro' ? 'Les blocs grisés sont inclus dans l’offre Complète. ' : 'Les blocs grisés sont inclus dans les offres Pro et Complète. '));
        const b = mk('button', '', 'Voir les offres'); b.type = 'button'; b.addEventListener('click', () => openOffers()); note.appendChild(b);
        const first = fss.find(f => f.hasAttribute('data-lic-grey')); if (first) first.before(note); else card.appendChild(note);
      }
    });
  }

  // Modules : essai = sans IA seulement ; essai terminé = tout verrouillé (Options, guide et offres restent ouverts).
  const AI_IDS = () => window.QA_AI_ONLY_IDS || [];
  const PAID_IDS = () => (CFG.paidOnly || []);   // modules « page complète » : offres payantes seulement
  function lockedIds(st) {
    if (st.tier === 'expired') return new Set([...(typeof ACT_IDS !== 'undefined' ? ACT_IDS : []), ...[...document.querySelectorAll('#modeBar .mode')].map(b => b.id).filter(Boolean)]);
    if (st.tier === 'trial') return new Set([...AI_IDS(), ...PAID_IDS()]);
    return new Set();
  }
  let curState = null;
  function paintLocks(st) {
    if (!IS_PANEL) return; const L = lockedIds(st);
    const all = new Set([...AI_IDS(), ...PAID_IDS(), ...(typeof ACT_IDS !== 'undefined' ? ACT_IDS : []), ...[...document.querySelectorAll('#modeBar .mode')].map(b => b.id)]);
    all.forEach(id => { const b = id && document.getElementById(id); if (!b) return; const on = L.has(id);
      b.classList.toggle('qa-lic-off', on); const it = b.closest('.hl-item'); if (it) it.classList.toggle('qa-lic-off-item', on);
      if (on && !b.dataset.licTitle) { b.dataset.licTitle = b.title || ''; b.title = st.tier === 'expired' ? 'Essai terminé : choisissez une offre.' : (PAID_IDS().includes(b.id) && !AI_IDS().includes(b.id) ? 'Réservé aux offres payantes (Pro et Complète).' : 'Réservé aux offres Pro et Complète (utilise l’IA).'); }
      if (!on && b.dataset.licTitle !== undefined) { b.title = b.dataset.licTitle; delete b.dataset.licTitle; } });
  }
  window.addEventListener('click', (e) => {   // fenêtre : passe avant les gestionnaires du document (réaffichage d'un module déjà ouvert, module IA)
    if (!curState || !IS_PANEL) return;
    const b = e.target.closest && e.target.closest('button'); if (!b || !b.id || b.closest('.qa-lic-ov')) return;
    if (lockedIds(curState).has(b.id)) { e.preventDefault(); e.stopImmediatePropagation(); openOffers(curState.tier === 'expired' ? 'Votre essai gratuit est terminé.' : (AI_IDS().includes(b.id) ? 'Ce module utilise l’IA : il est réservé aux offres Pro et Complète. L’essai gratuit couvre les modules sans IA.' : 'Ce module (page complète) est réservé aux offres payantes, Pro et Complète.')); }
  }, true);

  async function refresh() { const st = await state(); curState = st; document.documentElement.dataset.qaTier = st.tier; paintBar(st); paintLocks(st); gateBlocks(st); }
  window.qaLicRefresh = refresh;
  let t = null; const later = () => { clearTimeout(t); t = setTimeout(() => { if (curState) { paintLocks(curState); gateBlocks(curState); } }, 250); };
  try { new MutationObserver(later).observe(document.body, { childList: true, subtree: true }); } catch (_) {}
  try { chrome.storage.onChanged.addListener((ch, area) => { if ((area === 'local' && ch.licence) || (area === 'sync' && ch.licenceTrial)) { cache = null; refresh(); } }); } catch (_) {}
  refresh(); setInterval(() => { cache = null; refresh(); }, 60000);
})();
