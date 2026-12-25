// 🔒 Modules et blocs qui exigent un modèle d'IA : affichés en gris, avec explication, tant qu'aucun modèle n'est configuré.
// Les modules utilisables sans IA (accessibilité axe, cyber passif, tracking, performance, scénarios enregistrés, QA-ALM…) restent normaux.
// Dépend de profile.js (qaAiConfigured) et de ui-dialog.js (panelConfirm).
(() => {
  if (window.__QA_AIGATE__ || typeof qaAiConfigured !== 'function') return;
  window.__QA_AIGATE__ = true;
  // [id du bouton, nom affiché, ce que le module fait avec l'IA]
  const AI_ONLY = [
    ['scoutBtn', 'L’Explorateur', 'il lit une page ou un ticket et propose un plan de test en conversation'],
    ['mecaBtn', 'Le Mécanicien', 'il diagnostique la page et l’extension par conversation'],
    ['jtBtn', 'Exécution de tickets de test', 'l’agent pilote la page à partir des étapes du ticket'],
    ['modeE2E', 'Parcours E2E', 'l’agent joue les tests de chaque squad sur le site'],
    ['skillBtn', 'Apprentissage de l’agent', 'il propose des compétences à partir des blocages résolus'],
    ['modeTc', 'Ticket → cas', 'l’IA rédige les cas de test à partir des tickets ou des US'],
    ['modeLearn', 'Apprendre', 'l’IA transforme une démonstration (enregistrement, vidéo) en cas de test'],
    ['modeRun', 'Mode libre', 'l’IA comprend la demande en langage naturel et pilote la page']
  ];
  window.QA_AI_ONLY_IDS = AI_ONLY.map(a => a[0]);
  const BLOCK_RE = /\bIA\b|✨|🤖|🧠|intelligence artificielle/i;
  let ok = true;
  const reason = (name, what) => `🔒 « ${name} » a besoin d’un modèle d’IA : ${what}.\n\nAucun modèle n’est configuré. Les autres modules (accessibilité, cyber, tracking, performance, scénarios enregistrés, QA-ALM…) fonctionnent sans IA.\n\nOuvrir les Options pour ajouter une clé ?`;
  async function ask(msg) {
    let go = false;
    try { go = typeof panelConfirm === 'function' ? await panelConfirm(msg) : false; } catch (_) { go = false; }
    if (go) { try { chrome.runtime.openOptionsPage(); } catch (_) { window.open('options.html#langctx', '_blank'); } }
  }
  function paint() {
    for (const [id, name, what] of AI_ONLY) {
      const b = document.getElementById(id); if (!b) continue;
      if (!b.dataset.aiTitle) b.dataset.aiTitle = b.title || '';
      b.classList.toggle('qa-ai-off', !ok);
      b.setAttribute('aria-disabled', String(!ok));
      b.title = ok ? b.dataset.aiTitle : '🔒 Modèle d’IA requis — ' + what + '. Clique pour l’expliquer et ouvrir les Options.';
      const it = b.closest('.hl-item'); if (it) it.classList.toggle('qa-ai-off-item', !ok);
    }
    document.querySelectorAll('fieldset[data-blk]').forEach(fs => {
      const leg = fs.querySelector(':scope>legend'); if (!leg) return;
      const need = BLOCK_RE.test(leg.textContent || '') || fs.hasAttribute('data-needs-ai');
      const off = need && !ok;
      fs.classList.toggle('qa-ai-block-off', off);
      let note = fs.querySelector(':scope>.qa-ai-note');
      if (off && !note) {
        note = document.createElement('div'); note.className = 'qa-ai-note'; note.setAttribute('data-no-i18n-x', '');
        const t = document.createElement('span'); t.textContent = '🔒 Ce bloc utilise l’IA : aucun modèle n’est configuré, il reste grisé. ';
        const a = document.createElement('button'); a.type = 'button'; a.textContent = '⚙ Configurer l’IA'; a.addEventListener('click', () => { try { chrome.runtime.openOptionsPage(); } catch (_) { window.open('options.html', '_blank'); } });
        note.append(t, a); leg.after(note);
      } else if (!off && note) note.remove();
    });
  }
  async function refresh() { try { ok = await qaAiConfigured(); } catch (_) { ok = true; } paint(); }
  // clic sur un module grisé : explication au lieu de l'action (phase de capture : passe aussi pour un .click() programmatique)
  document.addEventListener('click', (e) => {
    if (ok) return;
    const hit = AI_ONLY.find(([id]) => { const b = document.getElementById(id); return b && (e.target === b || b.contains(e.target)); });
    if (!hit) return;
    e.preventDefault(); e.stopImmediatePropagation();
    ask(reason(hit[1], hit[2]));
  }, true);
  try { chrome.storage.onChanged.addListener((ch, area) => { if (area === 'local' && ch.llm) { if (typeof qaInvalidateProfile === 'function') qaInvalidateProfile(); refresh(); } }); } catch (_) {}
  refresh(); setInterval(paint, 2000); setTimeout(refresh, 1500);
})();
