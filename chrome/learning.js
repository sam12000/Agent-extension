/* 🎓 Apprentissage de l’agent (mode admin, Options → Mode admin) : les blocages résolus sont proposés comme compétences.
   L’admin valide, rejette ou ajoute une compétence aux conseils de l’agent actif ; les compétences validées sont
   injectées dans les consignes d’exécution. « Relire » rejoue les cas de la dernière campagne avec ces compétences. */

async function skillsList() {
  const { agentSkills = [] } = await chrome.storage.local.get('agentSkills');
  return Array.isArray(agentSkills) ? agentSkills : [];
}
async function skillsSave(list) { await chrome.storage.local.set({ agentSkills: list.slice(-200) }); }
async function adminLearningOn() { const { adminCfg = {} } = await chrome.storage.local.get('adminCfg'); return adminCfg.learning === true; }

/** Texte injecté dans les consignes de l’agent : compétences validées uniquement. */
async function validatedSkillsText() {
  if (!(await adminLearningOn())) return '';
  const ok = (await skillsList()).filter(k => k.status === 'validé').slice(-30);
  return ok.length ? '\nCOMPÉTENCES VALIDÉES (apprises sur ce site, à appliquer si la même situation se présente) :\n' + ok.map(k => `- [${k.site || 'site'}] ${k.point} → ${k.resolution}`).join('\n') : '';
}

/** Bouton 🎓 visible seulement quand le mode admin apprentissage est activé. */
async function refreshSkillBtn() {
  const b = document.getElementById('skillBtn'); if (!b) return;
  b.hidden = !(await adminLearningOn());
  const n = (await skillsList()).filter(k => k.status === 'proposé').length;
  b.textContent = n ? '🎓 ' + n : '🎓';
}

async function skillsOpen() {
  const list = await skillsList();
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const rowHtml = (k) => `<div style="border-left:3px solid ${k.status === 'validé' ? '#15803d' : k.status === 'rejeté' ? '#6b6b6b' : '#d97706'};padding:4px 8px;margin:6px 0">
    <div><b>${esc(k.point)}</b> <span class="meta">· ${esc(k.site || '—')} · ${esc(k.source || '')} · ${esc(k.status)}</span></div>
    <div class="meta">Tentatives : ${esc(k.tried || '—')}</div>
    <div class="meta">Résolution : ${esc(k.resolution)}</div>
    <div class="acts"><button data-sk="ok" data-id="${esc(k.id)}">✔ Valider</button><button data-sk="agent" data-id="${esc(k.id)}" title="Valide et ajoute la résolution aux conseils de l’agent actif">✔ + conseils de l’agent</button><button data-sk="no" data-id="${esc(k.id)}">✖ Rejeter</button><button data-sk="del" data-id="${esc(k.id)}">🗑</button></div></div>`;
  const pending = list.filter(k => k.status === 'proposé'), done = list.filter(k => k.status !== 'proposé');
  const el = add('bot', `<b>🎓 Apprentissage de l’agent</b>
    <div class="meta">Mode admin. Chaque blocage résolu est proposé ici ; rien n’est appliqué avant ta validation. ${pending.length} proposée(s), ${done.filter(k => k.status === 'validé').length} validée(s).</div>
    <div class="acts"><button class="primary" data-sk="replay">↻ Relire les cas avec les compétences validées</button></div>
    <div style="margin-top:6px"><b>Proposées</b></div>${pending.map(rowHtml).join('') || '<div class="meta">Aucune compétence proposée.</div>'}
    <div style="margin-top:6px"><b>Traitées</b></div>${done.map(rowHtml).join('') || '<div class="meta">Aucune.</div>'}`, true);
  el.querySelectorAll('[data-sk]').forEach(b => { b.onclick = () => skillAction(b.dataset.sk, b.dataset.id, el); });
}

async function skillAction(kind, id, card) {
  if (kind === 'replay') return skillsReplay();
  const list = await skillsList();
  const k = list.find(x => x.id === id);
  if (kind === 'del') { await skillsSave(list.filter(x => x.id !== id)); }
  else if (k) {
    if (kind === 'ok' || kind === 'agent') k.status = 'validé';
    if (kind === 'no') k.status = 'rejeté';
    if (kind === 'agent') await addToAgentHints(k);
    await skillsSave(list);
  }
  await refreshSkillBtn();
  add('sys', kind === 'del' ? '🗑 Compétence supprimée.' : kind === 'no' ? '✖ Compétence rejetée.' : '✔ Compétence validée' + (kind === 'agent' ? ' et ajoutée aux conseils de l’agent actif.' : '.'));
  if (card) card.remove();
  await skillsOpen();
}

/** Ajoute la résolution validée aux conseils de l’agent actif (mise à jour des instructions). */
async function addToAgentHints(k) {
  const cfg = await getAgentsConfig();
  const ag = cfg.agents.find(a => a.id === cfg.activeId) || cfg.agents[0];
  if (!ag) return;
  const line = '- ' + (k.site ? '[' + k.site + '] ' : '') + k.point + ' → ' + k.resolution;
  if (!String(ag.execHints || '').includes(line)) ag.execHints = (String(ag.execHints || '').trim() + '\n' + line).trim().slice(-4000);
  await saveAgentsConfig(cfg);
}

/** Relecture : rejoue les cas de la dernière campagne (les compétences validées sont alors injectées). */
async function skillsReplay() {
  if (run) { add('err', 'Une exécution est déjà en cours : relis les cas une fois la première terminée.'); return; }
  if (!lastSuite || !lastSuite.testCases || !lastSuite.testCases.length) { add('err', 'Aucun cas en mémoire à relire : lance d’abord un cas ou un scénario.'); return; }
  add('sys', '↻ Relecture avec ' + (await validatedSkillsText() ? 'les compétences validées' : 'aucune compétence validée (mode apprentissage désactivé ou rien de validé)') + '.');
  await runCampaign(lastSuite.testCases);
}

const skillBtnEl = document.getElementById('skillBtn');
if (skillBtnEl) skillBtnEl.onclick = skillsOpen;
refreshSkillBtn();
chrome.storage.onChanged.addListener((c) => { if (c.adminCfg || c.agentSkills) refreshSkillBtn(); });
