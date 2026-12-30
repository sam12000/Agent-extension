// 🧩 Champ « squad » et bandeau « agent actif » : ils disent toujours ce qui travaille vraiment.
//  • Un module de type agent (menus Exécuter / Contrôler / Outils : accessibilité, cyber, tracking, IHM, juridique…) n'utilise pas la squad :
//    le champ squad est alors vidé et le bandeau affiche le module en cours.
//  • Un mode qui applique la squad (Jira, Ticket → cas, Scénarios, E2E, Construire…) garde la squad sélectionnée et une notification le confirme.
// La squad choisie (réglage activeId) n'est jamais modifiée : le champ la retrouve dès que le module est refermé.
(function () {
  const sel = document.getElementById('agentSel'), bar = document.getElementById('agentBar'); if (!sel || !bar) return;
  const MODULES = { legalAgent: '⚖️ Juridique', audit: '♿ Accessibilité', trackBtn: '🏷 Tracking', ihmBtn: '🎨 IHM', pageCtlBtn: '🎯 Contrôles par page', cyberBtn: '🛡 Cyber', exploBtn: '🔭 Exploratoire', autoBtn: '🎭 Automatisation Playwright', pwBtn: '🎭 Automatisation Playwright', jtBtn: '🧪 Tickets de test', scoutBtn: '🧭 L’Explorateur', tagsBtn: '📑 Pages testées', mockBtn: '🧪 Mock réseau', anaBtn: '🔬 Analyste QA', mecaBtn: '🔧 Mécanicien', yopBtn: '📧 Comptes de test', modeVer: '🔀 Versions', modeTabs: '🪟 Multi-onglets', skillBtn: '🎓 Apprentissage' };
  const SQUAD = { modeE2E: '🔗 Parcours E2E', modeBuild: '🧱 Construire', modeJira: '🔎 Jira', modeTc: '📋 Ticket → cas', modeLearn: '🎬 Apprendre', modeModels: '📚 Modèles', modeScn: '🗂 Scénarios', modeRun: '▶ Libre', modePerf: '⏱ Performance' };
  let cur = { kind: null, id: null }, ready = false, base = null;
  const css = document.createElement('style');
  css.textContent = '#agentBar.ctx-mod{background:#eff6ff;border-bottom-color:#bfdbfe;color:#1d4ed8}#agentSel.ctx-empty{background:#f1f5f9;color:#475569;font-style:italic}.qa-ctx-toast{position:fixed;top:56px;left:50%;transform:translateX(-50%);z-index:2147483000;max-width:92vw;background:#14532d;color:#fff;border-radius:10px;padding:7px 12px;font:12px system-ui,sans-serif;box-shadow:0 4px 14px rgba(0,0,0,.35)}.qa-ctx-toast.mod{background:#1e3a8a}';
  document.head.appendChild(css);
  function toast(txt, mod) { document.querySelectorAll('.qa-ctx-toast').forEach(n => n.remove()); const d = document.createElement('div'); d.className = 'qa-ctx-toast' + (mod ? ' mod' : ''); d.setAttribute('role', 'status'); d.setAttribute('data-user', ''); d.textContent = txt; document.body.appendChild(d); setTimeout(() => d.remove(), 4500); }
  let last = null; // dernier module / mode ouvert par un clic (les puces « Ouverts » et les menus passent aussi par les boutons d'origine)
  document.addEventListener('click', (e) => {
    const x = e.target.closest && e.target.closest('[data-hlx]'); if (x) { last = null; setTimeout(schedule, 150); return; }
    const b = e.target.closest && e.target.closest('header button, #modeBar .mode, [data-hlr]'); if (!b) return;
    const id = b.dataset.hlr || b.id; if (id && (MODULES[id] || SQUAD[id])) { last = id; schedule(); }
  }, true);
  const activeId = () => { if (last) return last; const b = document.querySelector('header button.act, #modeBar .mode.act'); return b ? b.id : null; };
  async function squadNow() { try { const a = await getActiveAgent(); return a && a.kind === 'squad' ? a : null; } catch (_) { return null; } }

  async function applyCtx(notify) {
    const id = activeId(), mod = id && MODULES[id];
    let o = sel.querySelector('option[value="__ctx"]');
    if (mod) {
      if (!o) { o = document.createElement('option'); o.value = '__ctx'; o.disabled = true; sel.insertBefore(o, sel.firstChild); }
      o.textContent = '— aucune squad · ' + mod + ' en cours —'; sel.value = '__ctx'; sel.classList.add('ctx-empty');
      bar.classList.add('ctx-mod'); bar.style.display = 'flex';
      document.getElementById('agentBarIcon').textContent = '🧩'; document.getElementById('agentBarName').textContent = mod;
      bar.querySelector('span:last-child').innerHTML = '<b id="agentBarName">' + mod.replace(/[&<>]/g, '') + '</b> — <b>module en cours</b> 🔵 <small>(agent du module : la squad n’est pas utilisée)</small>';
      if (notify && cur.id !== id) { const sq = await squadNow(); if (sq) toast('🧩 ' + mod + ' : ce module n’utilise pas la squad « ' + sq.name + ' » — champ squad vidé.', true); }
    } else {
      if (o) o.remove(); sel.classList.remove('ctx-empty'); bar.classList.remove('ctx-mod');
      try { const cfg = await getAgentsConfig(); sel.value = cfg.activeId; } catch (_) { /* défaut */ }
      bar.querySelector('span:last-child').innerHTML = '<b id="agentBarName"></b> — <b>agent actif</b> 🟢';
      if (typeof base === 'function') await base();
      if (notify && id && SQUAD[id] && cur.id !== id) { const sq = await squadNow(); if (sq) toast('👥 Squad « ' + sq.name + ' » utilisée par ' + SQUAD[id] + '.'); }
    }
    cur = { kind: mod ? 'mod' : 'squad', id };
  }
  // Réapplique le contexte quand le panneau reconstruit la liste des agents ou le bandeau
  if (typeof refreshAgentSelect === 'function') { const r0 = refreshAgentSelect; window.refreshAgentSelect = async function () { const v = await r0.apply(this, arguments); applyCtx(false); return v; }; }
  if (typeof agentBarRefresh === 'function') { base = agentBarRefresh; window.agentBarRefresh = async function () { if (activeId() && MODULES[activeId()]) return; return base(); }; }
  let t = 0; const schedule = () => { clearTimeout(t); t = setTimeout(() => applyCtx(ready), 80); };
  new MutationObserver(schedule).observe(document.querySelector('header'), { attributes: true, attributeFilter: ['class'], subtree: true });
  const mb = document.getElementById('modeBar'); if (mb) new MutationObserver(schedule).observe(mb, { attributes: true, attributeFilter: ['class'], subtree: true });
  setTimeout(() => { applyCtx(false); ready = true; }, 600);
  window.qaCtxRefresh = () => applyCtx(false); window.qaCtxDbg = () => ({ last, id: activeId() });
})();
