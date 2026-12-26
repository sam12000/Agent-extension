// Options → 🔌 Outil de gestion de projet : Jira (intégré) et tout autre outil par préréglage ou configuration libre. Lecture seule.
// Enregistré aussitôt dans ce navigateur (le jeton n'est jamais écrit ailleurs). Dépend de pm.js.
(async () => {
  const box = document.getElementById('pmBox'); if (!box || typeof pmGetCfg !== 'function') return;
  const mk = (tag, props, ...kids) => { const e = document.createElement(tag); if (props) for (const k in props) { if (k === 'text') e.textContent = props[k]; else if (k === 'class') e.className = props[k]; else e.setAttribute(k, props[k]); } kids.flat().forEach(c => c && e.append(c)); return e; };
  const field = (label, input, hint) => mk('div', { style: 'margin:6px 0' }, mk('label', { text: label, style: 'display:block;font-weight:600;font-size:12.5px' }), input, hint ? mk('small', { text: hint, style: 'display:block;opacity:.75' }) : null);
  const inp = (v, ph, type) => { const i = mk('input', { type: type || 'text', placeholder: ph || '', autocomplete: 'off', spellcheck: 'false' }); i.value = v || ''; return i; };
  let cfg = await pmGetCfg(), editId = null;
  const save = async () => { await pmSaveCfg(cfg); };
  const jiraState = async () => { try { const j = typeof getJiraConfig === 'function' ? await getJiraConfig() : {}; return j.site ? 'configuré : ' + j.site : 'non configuré'; } catch (_) { return 'non configuré'; } };

  async function render() {
    box.textContent = '';
    box.append(mk('p', { class: 'meta', text: 'Branchez l’outil où se trouvent vos tickets et user stories. Lecture seule : l’extension ne crée, ne modifie et ne supprime jamais rien dans l’outil. L’outil actif sert à lire les tickets (Ticket → cas, accessibilité, Explorateur, IHM, QA-ALM) ; Jira reste l’outil intégré avec toutes ses fonctions.' }));
    const list = mk('div', { style: 'border:1px solid var(--bd,#ddd);border-radius:8px;padding:6px 10px;margin:6px 0' });
    const row = (id, name, sub, del) => {
      const r = mk('div', { style: 'display:flex;gap:8px;align-items:center;padding:4px 0;flex-wrap:wrap' });
      const rb = mk('input', { type: 'radio', name: 'pmActive', style: 'width:auto' }); rb.checked = cfg.active === id;
      rb.addEventListener('change', async () => { cfg.active = id; await save(); render(); });
      const lab = mk('label', { style: 'display:flex;gap:6px;align-items:center;flex:1;font-weight:400' }, rb, mk('span', null, mk('b', { text: name }), mk('small', { text: ' ' + sub, style: 'opacity:.75' })));
      r.append(lab);
      if (id !== 'jira') { r.append(mk('button', { type: 'button', text: '✏ Configurer', style: 'width:auto;margin:0' })); r.lastChild.addEventListener('click', () => { editId = id; render(); }); }
      else { const a = mk('a', { href: '#jira', text: '⚙ Réglages Jira' }); r.append(a); }
      if (del) { const d = mk('button', { type: 'button', text: '🗑', title: 'Retirer cet outil', style: 'width:auto;margin:0;background:#fee2e2;color:#7f1d1d' }); d.addEventListener('click', async () => { cfg.connectors = cfg.connectors.filter(c => c.id !== id); if (cfg.active === id) cfg.active = 'jira'; if (editId === id) editId = null; await save(); render(); }); r.append(d); }
      list.append(r);
    };
    row('jira', 'Jira (intégré)', await jiraState(), false);
    cfg.connectors.forEach(c => row(c.id, c.name || 'Outil', c.base || '', true));
    box.append(list);
    const addSel = mk('select', null); Object.entries(PM_PRESETS).forEach(([k, p]) => addSel.append(mk('option', { value: k, text: p.name })));
    const add = mk('button', { type: 'button', text: '➕ Ajouter cet outil', style: 'width:auto;margin:0' });
    add.addEventListener('click', async () => { const c = pmNewConnector(addSel.value); cfg.connectors.push(c); editId = c.id; await save(); render(); });
    box.append(mk('div', { class: 'row', style: 'gap:6px;align-items:center;flex-wrap:wrap' }, mk('label', { text: 'Ajouter un outil :', style: 'font-weight:600' }), addSel, add));
    const c = cfg.connectors.find(x => x.id === editId); if (c) box.append(editor(c));
  }
  function editor(c) {
    const preset = PM_PRESETS[c.preset] || PM_PRESETS.generic;
    const fs = mk('fieldset', { style: 'border:1px solid var(--bd,#ddd);border-radius:8px;padding:6px 10px;margin:8px 0' }, mk('legend', { text: '⚙ ' + (c.name || 'Outil') }));
    if (preset.hint) fs.append(mk('div', { class: 'meta', text: 'ℹ ' + preset.hint }));
    const f = {};
    f.name = inp(c.name, 'Nom affiché'); f.base = inp(c.base, 'https://…'); f.project = inp(c.project, preset.project || 'projet / dépôt');
    f.authType = mk('select', null); Object.entries(PM_AUTHS).forEach(([k, l]) => { const o = mk('option', { value: k, text: l }); if (k === (c.auth || {}).type) o.selected = true; f.authType.append(o); });
    f.user = inp((c.auth || {}).user, 'identifiant (si demandé)'); f.aname = inp((c.auth || {}).name, 'nom de l’en-tête ou du paramètre'); f.aname2 = inp((c.auth || {}).name2, 'nom du 2ᵉ paramètre (secret)');
    f.secret = inp((c.auth || {}).secret, 'jeton / clé (lecture seule)', 'password');
    f.ticketPath = inp(c.ticketPath, '/tickets/{key}'); f.searchPath = inp(c.searchPath, '/search?q={query}&limit={max}'); f.listPath = inp(c.listPath, 'liste dans la réponse (ex. items)'); f.keyPattern = inp(c.keyPattern, '^#?\\d+$');
    f.commentsPath = inp(c.commentsPath, '/tickets/{key}/comments (facultatif)');
    fs.append(field('Nom', f.name), field('Adresse de base de l’API', f.base, 'Exemples : https://api.github.com — jamais la page web du ticket.'), field('Projet / dépôt', f.project, 'Remplace {project} dans les chemins ci-dessous.'));
    fs.append(field('Authentification', f.authType), field('Identifiant', f.user), field('Nom de l’en-tête / du paramètre', f.aname), field('Nom du 2ᵉ paramètre (clé + jeton)', f.aname2), field('Secret (jeton)', f.secret, 'Gardé dans ce navigateur seulement. Donnez un jeton en lecture seule.'));
    const det = mk('details', { open: '' }, mk('summary', { text: 'Chemins et correspondance des champs' }));
    det.append(field('Chemin d’un ticket', f.ticketPath, '{key} = numéro du ticket, {project} = projet.'), field('Chemin de recherche (GET, facultatif)', f.searchPath, '{query} = texte cherché, {max} = nombre de résultats.'), field('Liste dans la réponse de recherche', f.listPath), field('Forme d’un numéro de ticket', f.keyPattern, 'Sert à reconnaître un numéro dans ce que vous saisissez.'), field('Chemin des commentaires (facultatif)', f.commentsPath));
    const MAPK = [['key', 'Numéro'], ['title', 'Titre'], ['description', 'Description'], ['acceptance', 'Critères d’acceptation'], ['status', 'Statut'], ['type', 'Type'], ['priority', 'Priorité'], ['url', 'Lien'], ['labels', 'Étiquettes']];
    f.map = {}; MAPK.forEach(([k, l]) => { f.map[k] = inp((c.map || {})[k], 'chemin dans la réponse (ex. fields.title)'); det.append(field(l, f.map[k])); });
    fs.append(det);
    const msg = mk('div', { style: 'margin-top:6px;font-size:13px', role: 'status' });
    const tk = inp('', 'numéro de ticket pour tester');
    const read = () => { c.name = f.name.value.trim() || c.name; c.base = f.base.value.trim(); c.project = f.project.value.trim(); c.auth = { type: f.authType.value, user: f.user.value.trim(), name: f.aname.value.trim(), name2: f.aname2.value.trim(), secret: f.secret.value.trim() }; c.ticketPath = f.ticketPath.value.trim(); c.searchPath = f.searchPath.value.trim(); c.listPath = f.listPath.value.trim(); c.keyPattern = f.keyPattern.value.trim(); c.commentsPath = f.commentsPath.value.trim(); c.map = {}; MAPK.forEach(([k]) => { c.map[k] = f.map[k].value.trim(); }); };
    const sv = mk('button', { type: 'button', text: '💾 Enregistrer', style: 'width:auto' }); sv.addEventListener('click', async () => { read(); await save(); msg.textContent = '✔ Enregistré.'; });
    const use = mk('button', { type: 'button', text: '✅ Utiliser cet outil', style: 'width:auto' }); use.addEventListener('click', async () => { read(); cfg.active = c.id; await save(); render(); });
    const tb = mk('button', { type: 'button', text: '🔌 Tester la connexion', style: 'width:auto;background:#0369a1' });
    tb.addEventListener('click', async () => { read(); await save(); msg.textContent = '…'; const r = await pmTest(c, tk.value.trim()); msg.textContent = r.text; msg.style.color = r.ok ? '#047857' : '#b91c1c'; });
    fs.append(mk('div', { class: 'row', style: 'gap:6px;align-items:center;flex-wrap:wrap;margin-top:8px' }, tk, tb, sv, use), msg);
    return fs;
  }
  render();
  if (location.hash === '#pm') setTimeout(() => document.getElementById('pm').scrollIntoView({ behavior: 'smooth' }), 300);
})();
