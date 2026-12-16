// Options → 🔄 MAJ des agents et skills : la carte de mise à jour (Internet / Jira) et l'extraction de skills depuis Jira,
// déplacées du bandeau du panneau vers les Options. Rien n'est appliqué sans validation ; Jira en lecture seule.
(async () => {
  const box = document.getElementById('auBox'); if (!box || typeof openAgentUpdateCard !== 'function') return;
  try { await openAgentUpdateCard(box); } catch (e) { box.textContent = 'MAJ des agents indisponible : ' + e.message; }
  if (location.hash === '#majagents') setTimeout(() => document.getElementById('majagents').scrollIntoView({ behavior: 'smooth' }), 300);
})();
