// ⏳ Indicateur d'opération en cours : texte en gras et clignotant sous le bandeau (« ✍ L’IA rédige les tests… »,
// « ▶ Exécution en cours — étape 2/5 »…). Alimenté automatiquement par chaque appel à l'IA (libellé selon la tâche)
// et par l'exécution en cours. Le clignotement est coupé si le système demande moins d'animations (accessibilité).
(() => {
  if (window.__opStatus) return; window.__opStatus = true;
  const OPS = new Map(); let seq = 0, bar = null;
  const css = document.createElement('style');
  css.textContent = `#opStatus{position:sticky;top:0;z-index:50;display:flex;flex-direction:column;gap:1px;padding:4px 10px;background:#fff7ed;border-bottom:1px solid #fdba74;color:#9a3412;font-weight:700;font-size:12.5px}
    #opStatus[hidden]{display:none}#opStatus .op{animation:opBlink 1.1s ease-in-out infinite}
    #opStatus .opbar{height:6px;background:#fed7aa;border-radius:4px;overflow:hidden;margin:2px 0 1px}#opStatus .opbar>i{display:block;height:100%;background:#ea580c;transition:width .4s}
    #opStatus .opmeta{font-weight:600;font-size:11.5px;color:#9a3412}
    @keyframes opBlink{0%,100%{opacity:1}50%{opacity:.25}}
    @media (prefers-reduced-motion: reduce){#opStatus .op{animation:none}}`;
  document.head.appendChild(css);
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  function mount() {
    if (bar && document.body.contains(bar)) return bar;
    bar = document.createElement('div'); bar.id = 'opStatus'; bar.hidden = true; bar.setAttribute('role', 'status'); bar.setAttribute('aria-live', 'polite');
    const h = document.querySelector('body > header'); if (h) h.after(bar); else document.body.prepend(bar);
    return bar;
  }
  function render() {
    const lines = [...OPS.values()];
    const ex = execProgress();
    if (ex) lines.unshift(ex.text);
    const b = mount(); b.hidden = !lines.length;
    b.innerHTML = [...new Set(lines)].slice(0, 3).map(l => `<span class="op">${esc(l)}</span>`).join('')
      + (ex ? `<div class="opbar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${ex.pct}" title="Progression : ${ex.pct} %"><i style="width:${ex.pct}%"></i></div><span class="opmeta">${esc(ex.meta)}</span>` : '');
  }
  /** Progression de l'exécution en cours : étapes du cas, cas de la campagne, pourcentage global. */
  function execProgress() {
    try {
      if (typeof run === 'undefined' || !run || !run.steps) return null;
      const n = run.steps.length || 1;
      const done = run.steps.filter(s => s.status && !['pending', 'running'].includes(s.status)).length;
      const ok = run.steps.filter(s => s.status === 'pass').length, ko = run.steps.filter(s => s.status === 'fail').length;
      const ctl = typeof runCtl !== 'undefined' && runCtl ? runCtl : null;
      const total = ctl && ctl.list ? ctl.list.length : 1;
      const left = ctl && ctl.pendingIds ? ctl.pendingIds.length : 1;
      const caseIdx = Math.min(total, Math.max(1, total - left + 1));
      const pct = Math.round(((caseIdx - 1) + done / n) / total * 100);
      return { text: execLine(), pct: Math.max(0, Math.min(100, pct)),
        meta: `${total > 1 ? 'Cas ' + caseIdx + '/' + total + ' · ' : ''}Étapes : ${done}/${n} jouée(s) · ✅ ${ok} · ❌ ${ko} · ${Math.max(0, Math.min(100, pct))} %` };
    } catch (_) { return null; }
  }
  /** Ligne d'exécution : lue sur l'exécution en cours du panneau (si présente). */
  function execLine() {
    try {
      if (typeof run === 'undefined' || !run || !run.steps) return '';
      const n = run.steps.length, k = run.steps.findIndex(s => !s.status || s.status === 'pending' || s.status === 'running');
      const i = k < 0 ? n : k + 1;
      const title = String((run.plan && run.plan.title) || '').replace(/^TC-[^—]+—\s*/, '').slice(0, 60);
      const isPaused = typeof runCtl !== 'undefined' && runCtl && runCtl.paused;
      return `${isPaused ? '⏸ Exécution en pause' : '▶ Exécution en cours'} — étape ${i}/${n}${title ? ' · ' + title : ''}`;
    } catch (_) { return ''; }
  }
  window.opStart = (label) => { const id = ++seq; OPS.set(id, label); render(); return id; };
  window.opEnd = (id) => { OPS.delete(id); render(); };
  window.opWrap = async (label, fn) => { const id = window.opStart(label); try { return await fn(); } finally { window.opEnd(id); } };
  /** Libellé d'un appel à l'IA selon sa tâche. */
  function llmLabel(system, opts) {
    if (opts && opts.label) return opts.label;
    const s = String(system || '');
    if (opts && opts.role === 'exec') return '🤖 Exécution : l’IA choisit la prochaine action…';
    if (opts && opts.role === 'legal') return '⚖️ L’IA audite la page (juridique)…';
    if (/plan de taggage|spécification de tracking/i.test(s)) return '🧠 L’IA lit la capture de l’attendu…';
    if (/COMPÉTENCES DE RECETTE/.test(s)) return '🎓 L’IA extrait les skills des tickets…';
    if (/base de connaissances d'un agent/i.test(s)) return '🔄 L’IA prépare les mises à jour des agents…';
    if (/vid[ée]o/i.test(s)) return '🎞 L’IA analyse la vidéo…';
    if (/cas de test|testCases|concepteur de tests|rédige/i.test(s)) return '✍ L’IA rédige les tests…';
    if (/plan d'exécution|"steps"/i.test(s)) return '🗺 L’IA prépare le plan d’exécution…';
    return '🧠 L’IA travaille…';
  }
  function wrapLLM() {
    if (typeof window.callLLM !== 'function' || window.callLLM.__op) return;
    const orig = window.callLLM;
    const w = async function (system, messages, opts) { const id = window.opStart(llmLabel(system, opts)); try { return await orig.apply(this, arguments); } finally { window.opEnd(id); } };
    w.__op = true; window.callLLM = w;
    try { callLLM = w; } catch (_) { /* liaison globale déjà remplacée */ }
  }
  const start = () => { mount(); wrapLLM(); render(); setInterval(() => { wrapLLM(); if (typeof run !== 'undefined') render(); }, 700); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
