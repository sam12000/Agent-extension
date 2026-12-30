// 🧭 L’Explorateur : agent explorateur en CHATBOT LIBRE. Un clic sur l'icône ouvre la conversation.
// Il converse en français, peut lire la page de l'onglet actif ou un ticket Jira (lecture seule, avec ta confirmation), dit ce qu'il a compris,
// propose un plan que TU valides par un bouton, puis l'exécute sur les domaines autorisés (tests, scénarios enregistrés, agents accessibilité / juridique).
// Il ne lance jamais de test sans ce clic de validation.
const WOLF_KEY = 'wolfChat';
const WOLF_SYSTEM = `Tu es l’Explorateur, agent explorateur de l'outil de test QA007. Tu discutes librement en français courant avec une testeuse.
Tu peux : répondre à ses questions de test, lire la page de l'onglet actif ou des tickets Jira (lecture seule) pour comprendre un besoin, un ticket ou des critères d'acceptation, expliquer ce que tu as compris, puis proposer un plan de test qu'elle valide.
FORMAT : réponds UNIQUEMENT en JSON : {"reply":"ta réponse en français naturel (court, clair)","lire":null,"plan":null}
- "lire" : mets "onglet" pour lire la page de l'onglet actif, ou {"jira":["QA-123"]} pour lire des tickets. Tu ne lis RIEN sans le demander ainsi ; l'outil te renverra le texte lu. N'invente jamais le contenu d'une page.
- "plan" : quand tu as de quoi proposer des tests, mets {"comprehension":"…","besoin":"…","instructions":["…"],"criteres":["critères d'acceptation écrits"],"manque":["…"],"hypotheses":["…"],"etapes":[{"titre":"…","type":"qa|scenario|a11y|legal|cyber|perf","ref":"id EXACT d'un scénario de la liste (type scenario)","startUrl":"adresse citée dans le texte ou vide","actions":[{"action":"geste précis","expected":"résultat attendu observable"}],"critere":"critère couvert (texte exact) ou vide","pourquoi":"…"}]} (10 étapes au plus). Types : qa = tu testes toi-même sur le site ; scenario = rejoue un scénario enregistré ; a11y = audit d'accessibilité de la page courante ; legal = audit juridique de la page courante ; cyber = analyse passive de sécurité de la page courante ; perf = mesure de performance de la page courante. APPEL D'AGENTS : seuls les agents spécialistes a11y / legal / cyber / perf (et les scénarios enregistrés) s'appellent comme étapes. N'appelle JAMAIS un agent de squad : pour une étape qa, comprends toi-même le besoin (lis la page et le ticket) et écris les gestes et les résultats attendus à partir de ce que tu vois. Si la page ou le texte ne permet pas de comprendre, mets la question dans "manque" au lieu de deviner.
RÈGLES : n'invente aucune donnée de test, adresse, règle ou critère absent de ce que tu as lu ou de ce que dit la testeuse ; ce qui manque va dans "manque", ou pose une question dans "reply". Tu peux recevoir des pièces jointes (texte extrait ou images) : exploite-les comme un ticket ou une spécification, sans rien inventer. Si des BLOCS CIBLÉS sont indiqués, concentre le plan sur eux : la testeuse est DÉJÀ sur la page, n'ajoute ni étape « ouvrir la page », ni startUrl, et appuie-toi sur la capture du bloc et son code. Tu ne peux PAS exécuter : la testeuse clique sur « Valider et exécuter » sur ton plan. Pour a11y et legal, fais UNE SEULE étape par agent (jamais plusieurs étapes a11y) : mets chaque contrôle voulu comme résultat attendu observable dans ses actions (expected). La testeuse veut seulement que ça s'exécute et que l'attendu soit cherché : ne propose pas d'étapes redondantes. Ne mets "plan" que si elle veut des tests ; sinon discute simplement. Si elle corrige ta compréhension, renvoie un plan corrigé.`;

function wolfSvg() { return '<path d="M3 2.500l5.200 4.700Q12 6 15.800 7.200L21 2.500l-.800 9Q20 15.500 16.500 18.500L12 22l-4.500-3.500Q4 15.500 3.800 11.500z" fill="currentColor" fill-opacity=".18"/><path d="M7.500 12.200l2.600 1M16.500 12.200l-2.600 1"/><path d="M10.500 17.200h3L12 18.800z" fill="currentColor"/>'; }

(function () {
  if (typeof document === 'undefined') return;
  let box = null, W = { hist: [], busy: false, att: [], blocs: [] };
  const el = (h) => { const d = document.createElement('div'); d.innerHTML = h; return d.firstElementChild; };
  const saveHist = () => { try { chrome.storage.local.set({ [WOLF_KEY]: W.hist.slice(-30).map(m => ({ role: m.role, content: m.content, ...(m.hidden ? { hidden: true } : {}), ...(m.shown ? { shown: m.shown } : {}) })) }); } catch (_) { /* conversation non gardée */ } };

  async function ensure() {
    if (box) return box;
    box = el(`<div id="wolfChat" class="wolf-chat" hidden role="dialog" aria-label="L’Explorateur, agent explorateur">
      <div class="wolf-head"><b>🧭 L’Explorateur</b> <span class="meta">agent explorateur</span><span style="flex:1"></span><button data-w="icon" title="Choisir l’image de l’icône flottante (ton propre logo ou dessin) ; clic droit sur l’icône pour revenir au loup par défaut">🖼</button><button data-w="new" title="Nouvelle conversation">🗑</button><button data-w="close" title="Fermer" aria-label="Fermer">✕</button></div>
      <div class="wolf-msgs" data-w="msgs" aria-live="polite"></div>
      <div class="wolf-chips"><button data-w="chip" data-q="Lis cette page et dis-moi ce que tu comprends à tester.">📄 Lire cette page</button><button data-w="chip" data-q="Je vais te donner un ticket Jira à analyser : ">🎫 Un ticket</button><button data-w="chip" data-q="Que peux-tu faire pour moi ?">❓ Ce que tu sais faire</button></div>
      <div class="wolf-tray" data-w="tray"></div><div class="wolf-tools"><button data-w="attach" title="Joindre des fichiers (texte, csv, json, html, Word, Excel, PowerPoint, PDF, images). Tu peux aussi les coller (Ctrl+V) ou les glisser dans la conversation.">📎 Joindre</button><button data-w="pick" title="Choisir en cliquant sur la page le bloc à tester (clique plusieurs fois pour en ajouter)">🎯 Bloc de la page</button><button data-w="blocsel" title="Saisir un sélecteur CSS de bloc">⌨ Sélecteur</button><button data-w="testbloc" title="Demander à l’Explorateur un plan de test sur le(s) bloc(s) choisi(s), sans rien écrire">🧪 Tester ce bloc</button><input type="file" data-w="file" multiple hidden><input type="file" data-w="iconfile" accept="image/png,image/jpeg,image/svg+xml,image/webp" hidden></div><div class="wolf-in"><textarea data-w="in" rows="2" placeholder="Écris à l’Explorateur… (Entrée = envoyer, Maj+Entrée = ligne)"></textarea><button class="primary" data-w="send">Envoyer</button></div></div>`);
    document.body.appendChild(box);
    const stored = (await chrome.storage.local.get(WOLF_KEY))[WOLF_KEY];
    if (Array.isArray(stored)) W.hist = stored.filter(m => m && m.role && typeof m.content === 'string');
    paintHist(); if (!W.hist.length) bubble('bot', 'Salut, je suis l’Explorateur 🧭. Dis-moi ce que tu veux tester, ou demande-moi de lire la page ouverte ou un ticket : je te dirai ce que je comprends, tu valideras, puis j’exécuterai sur les domaines autorisés.');
    box.addEventListener('click', onClick);
    const inp0 = box.querySelector('[data-w=in]'), fi = box.querySelector('[data-w=file]');
    const ic = box.querySelector('[data-w=iconfile]');
    ic.addEventListener('change', async () => { const f = ic.files[0]; ic.value = ''; if (!f) return; if (f.size > 300000) { bubble('bot', '⚠ Image trop lourde (300 Ko au plus).'); return; } const u = await new Promise((ok, ko) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = ko; r.readAsDataURL(f); }); try { await chrome.storage.local.set({ wolfIcon: u }); } catch (_) { /* non mémorisée */ } paintFabIcon(u); bubble('bot', '🖼 Icône changée. Clic droit sur l’icône pour revenir au loup par défaut.'); });
    fi.addEventListener('change', () => { addFiles([...fi.files]); fi.value = ''; });
    inp0.addEventListener('paste', (e) => { const fs = [...((e.clipboardData && e.clipboardData.files) || [])]; if (fs.length) { e.preventDefault(); addFiles(fs); } });
    box.addEventListener('dragover', (e) => { if (e.dataTransfer && [...e.dataTransfer.types].includes('Files')) e.preventDefault(); });
    box.addEventListener('drop', (e) => { const fs = [...((e.dataTransfer && e.dataTransfer.files) || [])]; if (fs.length) { e.preventDefault(); addFiles(fs); } });
    paintTray();
    box.querySelector('[data-w=in]').addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } });
    return box;
  }
  const msgs = () => box.querySelector('[data-w=msgs]');
  function bubble(who, html, raw) { const d = document.createElement('div'); d.className = 'wolf-b ' + who; d.innerHTML = raw ? html : esc(html).replace(/\n/g, '<br>'); msgs().appendChild(d); if (!(window.__keepScroll && Date.now() < window.__keepScroll)) msgs().scrollTop = msgs().scrollHeight; return d; }
  function paintHist() { msgs().innerHTML = ''; W.hist.filter(m => !m.hidden).forEach(m => bubble(m.role === 'user' ? 'me' : 'bot', m.shown || m.content)); }

  // Pièces jointes + blocs de page ciblés (plateau au-dessus de la saisie)
  function paintTray() {
    const t = box.querySelector('[data-w=tray]');
    t.innerHTML = W.att.map((a, i) => `<span class="wolf-tag">📎 ${esc(a.name)} <span class="meta">${esc(a.kind)}</span> <button data-w="rmatt" data-i="${i}" aria-label="Retirer ${esc(a.name)}">✕</button></span>`).join('')
      + W.blocs.map((b, i) => `<span class="wolf-tag bloc">🎯 ${esc(b)} <button data-w="upbloc" data-i="${i}" title="Élargir au bloc parent" aria-label="Élargir au bloc parent de ${esc(b)}">▲ Élargir</button><button data-w="rmbloc" data-i="${i}" aria-label="Retirer le bloc ${esc(b)}">✕</button></span>`).join('');
    t.hidden = !t.innerHTML;
  }
  async function addFiles(fs) {
    for (const f of fs.slice(0, 8)) {
      if (W.att.length >= 8) { bubble('bot', '⚠ 8 pièces jointes au plus par message.'); break; }
      try { W.att.push(await wolfReadFile(f)); } catch (e) { bubble('bot', '⚠ ' + e.message); }
    }
    paintTray();
  }
  async function pickBloc() {
    try {
      const tab = await getTab(); if (!tab || !/^https?:/.test(tab.url || '')) { bubble('bot', '⚠ Ouvre d’abord la page à tester dans l’onglet actif.'); return; }
      bubble('bot', '🎯 Clique sur le bloc dans la page (Échap = annuler). Tu peux en choisir plusieurs, un par un.');
      const s = await a11yPickBlock(tab.id); if (s && !W.blocs.includes(s)) W.blocs.push(s); paintTray();
    } catch (e) { bubble('bot', '❌ ' + e.message); }
  }
  async function typeBloc() {
    const s = typeof panelPrompt === 'function' ? await panelPrompt('Sélecteur CSS du bloc à tester (ex. #cart, .panier, main > section) :', '') : '';
    const sel = (s || '').trim(); if (!sel || W.blocs.includes(sel)) return;
    const tab = await getTab().catch(() => null), pr = tab ? await a11yBlockProbe(tab.id, sel).catch(() => null) : null;
    if (pr && pr.error) { bubble('bot', '⚠ Sélecteur CSS invalide : « ' + esc(sel) + ' » (' + esc(pr.error) + '). Corrige-le et réessaie.'); return; }
    W.blocs.push(sel); paintTray();
    if (pr && pr.found === false) bubble('bot', '⚠ Aucun élément ne correspond à « ' + esc(sel) + ' » sur la page actuelle. Je le garde (la page n’est peut-être pas encore ouverte), mais vérifie-le.');
  }

  async function open() { await ensure(); box.hidden = false; box.querySelector('[data-w=in]').focus(); }
  function close() { if (box) box.hidden = true; }
  async function onClick(e) {
    const b = e.target.closest('button[data-w]'); if (!b) return; const k = b.dataset.w;
    if (k === 'close') close();
    else if (k === 'new') { W.hist = []; W.shotDone = new Set(); saveHist(); msgs().innerHTML = ''; bubble('bot', 'Nouvelle conversation. Qu’est-ce qu’on teste ?'); }
    else if (k === 'send') send();
    else if (k === 'icon') box.querySelector('[data-w=iconfile]').click();
    else if (k === 'attach') box.querySelector('[data-w=file]').click();
    else if (k === 'pick') pickBloc();
    else if (k === 'blocsel') typeBloc();
    else if (k === 'rmatt') { W.att.splice(+b.dataset.i, 1); paintTray(); }
    else if (k === 'upbloc') { const tab = await getTab().catch(() => null), p = tab ? await a11yParentSelector(tab.id, W.blocs[+b.dataset.i]).catch(() => '') : ''; if (!p) bubble('bot', '⚠ Pas de bloc parent plus large (ou bloc introuvable dans la page).'); else { W.blocs[+b.dataset.i] = p; paintTray(); } }
    else if (k === 'testbloc') { if (!W.blocs.length) { bubble('bot', '🎯 Choisis d’abord un bloc (🎯 Bloc de la page ou ⌨ Sélecteur).'); return; } if (box.querySelector('[data-wtb]')) { box.querySelector('[data-wtb] textarea').focus(); return; }
      const f = bubble('bot', `<b>🧪 Que veux-tu tester dans ce bloc ?</b><div class="meta">Bloc(s) : ${W.blocs.map(esc).join(' ; ')}</div><label class="wolf-l">Ce qui est testé (obligatoire pour un résultat précis)<textarea rows="3" data-wtb-t placeholder="Ex. le contraste du texte et du lien, l’ordre de tabulation, le libellé du bouton, le montant affiché…"></textarea></label><label class="wolf-l">Résultat attendu (facultatif)<textarea rows="2" data-wtb-a placeholder="Ex. contraste ≥ 4,5:1, le lien s’active au clavier…"></textarea></label><div class="acts"><button class="primary" data-wtb-go>🧪 Lancer</button></div>`, true); f.setAttribute('data-wtb', '');
      f.querySelector('textarea').focus();
      f.querySelector('[data-wtb-go]').onclick = () => { const what = f.querySelector('[data-wtb-t]').value.trim(), att = f.querySelector('[data-wtb-a]').value.trim(); const i = box.querySelector('[data-w=in]'); i.value = 'Teste uniquement le(s) bloc(s) ciblé(s) : je suis déjà sur la page, ne propose pas de l’ouvrir. ' + (what ? 'CE QUI EST À TESTER (mot de la testeuse, prioritaire) : ' + what + '. ' : '') + (att ? 'RÉSULTAT ATTENDU : ' + att + '. ' : '') + 'Regarde la capture et le code du bloc, dis-moi ce que tu comprends, puis propose un plan limité à ce bloc, sans phase superflue.'; f.remove(); send(); };
      return; const i = box.querySelector('[data-w=in]'); i.value = 'Teste uniquement le(s) bloc(s) ciblé(s) : je suis déjà sur la page, ne propose pas de l’ouvrir. Regarde la capture et le code du bloc, dis-moi ce que tu comprends, puis propose un plan limité à ce bloc (contrôle de ce qui est affiché, accessibilité du bloc, et le comportement du bloc si pertinent).'; send(); }
    else if (k === 'rmbloc') { W.blocs.splice(+b.dataset.i, 1); paintTray(); }
    else if (k === 'chip') { const i = box.querySelector('[data-w=in]'); i.value = b.dataset.q; if (/:\s*$/.test(b.dataset.q)) i.focus(); else send(); }
  }

  async function context() {
    const tab = await getTab().catch(() => null), doms = typeof allowedDomains === 'function' ? await allowedDomains() : [];
    const scn = (await getScenarios()).slice(0, 60).map(s => `${s.id} | ${s.name}`).join('\n') || '(aucun)';
    const ags = (await getAgentsConfig()).agents; scoutAgents = ags.map(a => ({ id: a.id, name: a.name, scope: String(a.scope || '').slice(0, 220) }));
    return `\n\nCONTEXTE : onglet actif = ${tab && tab.url ? tab.url + ' (' + String(tab.title || '').slice(0, 60) + ')' : 'aucun'} ; domaines autorisés = ${doms.join(', ') || '(aucun : aucun test possible)'} ; agent de test actif = ${(await getActiveAgent()).name}\nSCÉNARIOS ENREGISTRÉS (id | nom) :\n${scn}${typeof testOracleText === 'function' ? await testOracleText(true) : ''}${W.blocs.length && tab && tab.id != null ? '\nBLOCS DE LA PAGE CIBLÉS PAR LA TESTEUSE (le test doit se limiter à ces blocs ; mets-les dans la compréhension du plan) :\n' + await wolfBlocsContext(tab.id, W.blocs).catch(() => W.blocs.join('\n')) : ''}`;
  }
  const ask = async () => { const raw = await callLLM(WOLF_SYSTEM + await context(), W.hist.map(m => ({ role: m.role, content: m.parts && m.parts.length ? [{ type: 'text', text: m.content }, ...m.parts] : m.content })), { maxTokens: 3000 }); let j; try { j = parseJSON(raw); } catch (_) { j = { reply: String(raw || '') }; } return j && typeof j === 'object' ? j : { reply: String(raw || '') }; };

  async function send() {
    if (W.busy) return; const inp = box.querySelector('[data-w=in]'), text = inp.value.trim(); if (!text && !W.att.length) return;
    const atts = W.att.slice();
    if (W.blocs.length) { const tb = await getTab().catch(() => null); W.shotDone = W.shotDone || new Set(); for (const bl of W.blocs.slice(0, 2)) { if (!tb || W.shotDone.has(bl)) continue; const sh = await a11yBlockShot(tb, bl).catch(() => null); if (sh) { atts.push({ name: 'capture du bloc ' + bl.slice(-40), kind: 'capture', part: { type: 'image', mime: 'image/jpeg', data: sh.split(',')[1] } }); W.shotDone.add(bl); } } }
    if (atts.length && typeof panelConfirm === 'function' && !(await panelConfirm(`Ces pièces jointes seront envoyées au modèle configuré pour être analysées :\n${atts.map(a => '• ' + a.name + ' (' + a.kind + ')').join('\n')}\n\nNe joins aucun mot de passe ni donnée personnelle réelle.`, { ok: 'Envoyer', cancel: 'Annuler' }))) return;
    W.att = []; paintTray(); inp.value = '';
    const full = (text || 'Analyse les pièces jointes.') + atts.filter(a => a.text).map(a => `\n\n[PIÈCE JOINTE — ${a.name} (${a.kind})]\n${a.text}`).join('');
    W.hist.push({ role: 'user', content: full.slice(0, 40000), parts: atts.filter(a => a.part).map(a => a.part), shown: (text || 'Analyse les pièces jointes.') + (atts.length ? '\n' + atts.map(a => '📎 ' + a.name).join(' · ') : '') });
    bubble('me', W.hist[W.hist.length - 1].shown); saveHist(); W.busy = true;
    if (atts.length) W.src = { title: 'Pièce(s) jointe(s)', url: '', text: atts.map(a => a.name + ' : ' + (a.text || '(' + a.kind + ')')).join('\n').slice(0, 12000), src: 'pièce(s) jointe(s) : ' + atts.map(a => a.name).join(', ') };
    const wait = bubble('bot', '🧭 …');
    try {
      let j = await ask(), guard = 0;
      while (j.lire && guard++ < 2) {
        const what = j.lire === 'onglet' ? 'la page de l’onglet actif' : 'le(s) ticket(s) ' + ((j.lire.jira || []).join(', ') || '?');
        wait.innerHTML = esc('🧭 ' + (j.reply || 'Je regarde…')) .replace(/\n/g, '<br>'); 
        const okc = typeof panelConfirm === 'function' ? await panelConfirm(`L’Explorateur veut lire ${what}. Le texte lu sera envoyé au modèle configuré pour être analysé.\n\nAucun mot de passe ni e-mail de compte n’est transmis.`, { ok: 'Lire' }) : true;
        let src;
        if (!okc) { W.hist.push({ role: 'assistant', content: j.reply || 'Je regarde.' }, { role: 'user', content: '[La testeuse a refusé la lecture.]', hidden: true }); }
        else { try { src = j.lire === 'onglet' ? await scoutReadTab(await getTab()) : await scoutReadJira((j.lire.jira || []).map(String)); } catch (e) { W.hist.push({ role: 'assistant', content: j.reply || 'Je regarde.' }, { role: 'user', content: '[Lecture impossible : ' + e.message + ']', hidden: true }); bubble('bot', '⚠ Lecture impossible : ' + e.message); } }
        if (src) { W.hist.push({ role: 'assistant', content: j.reply || 'Je regarde.' }, { role: 'user', content: `[TEXTE LU — ${src.src}${src.url ? ' — ' + src.url : ''}]\n${src.text}`, hidden: true }); W.src = src; }
        const w2 = bubble('bot', '🧭 …'); wait.remove(); j = await ask(); w2.remove();
        if (!j.lire) break;
      }
      wait.remove();
      const reply = String(j.reply || '').trim();
      if (reply) { W.hist.push({ role: 'assistant', content: reply }); bubble('bot', reply); }
      if (j.plan && typeof j.plan === 'object') await showPlan(j.plan);
      saveHist();
    } catch (e) { wait.remove(); bubble('bot', '❌ ' + e.message + (/IA|modèle|clé|API/i.test(e.message) ? '' : '')); }
    finally { W.busy = false; }
  }

  async function showPlan(rawPlan) {
    const scenarios = (await getScenarios()).map(s => ({ id: s.id, name: s.name })), plan = scoutNormalize(rawPlan, scenarios, []), scoutAl = typeof qaScoutAllowed === 'function' ? await qaScoutAllowed() : null, source = W.src || { title: 'Conversation', url: '', text: '', src: 'conversation avec l’Explorateur' };
    if (scoutAl) { const out = plan.steps.filter(s => !scoutAl.includes(s.type)); if (out.length) plan.warn.push(out.length + ' phase(s) écartée(s) : non incluse(s) dans l’offre Pro (offre Complète)'); plan.steps = plan.steps.filter(s => scoutAl.includes(s.type)); }
    const d = bubble('bot', `<b>🧠 Voilà ce que j’ai compris</b><p style="margin:4px 0">${esc(plan.comprehension || plan.besoin)}</p>
      ${plan.criteres.length ? `<div><b>Critères d’acceptation :</b><ul style="margin:2px 0 2px 18px">${plan.criteres.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>` : ''}
      ${plan.manque.length ? `<div style="color:#a16207"><b>⚠ Il me manque :</b> ${plan.manque.map(esc).join(' ; ')}</div>` : ''}
      ${plan.hypotheses.length ? `<div class="meta">Hypothèses : ${plan.hypotheses.map(esc).join(' ; ')}</div>` : ''}
      <div style="margin-top:6px"><b>🎯 Ce que je propose de faire</b> <span class="meta">(décoche, supprime 🗑 ou ajoute des phases)</span></div>
      <div data-wsteps></div>
      <div class="acts"><button data-wadd>➕ Ajouter une phase</button></div>
      <div data-wform hidden class="wolf-form">
        <input data-wf="title" placeholder="Titre de la phase (ex. Vérifier le total du panier)">
        <select data-wf="type"><option value="qa">Test sur le site (agent QA)</option><option value="scenario">Rejouer un scénario enregistré</option><option value="a11y">Audit accessibilité</option><option value="legal">Audit juridique</option><option value="cyber">Analyse cyber</option><option value="perf">Mesure de performance</option></select>
        <select data-wf="ref" hidden>${scenarios.map(x => `<option value="${esc(x.id)}">${esc(x.name)}</option>`).join('') || '<option value="">(aucun scénario)</option>'}</select>
        <input data-wf="url" placeholder="Adresse de départ (facultatif)">
        <input data-wf="action" placeholder="Geste à faire (ex. ajouter 2 articles puis ouvrir le panier)">
        <input data-wf="expected" placeholder="Résultat attendu observable">
        <div class="acts"><button class="primary" data-wf-ok>Ajouter</button><button data-wf-no>Annuler</button></div>
      </div>
      ${W.blocs.length ? `<div class="meta">🎯 Focus du test : ${W.blocs.map(esc).join(' ; ')} (accessibilité : un audit par bloc ; tests : limités à ces blocs ; juridique : page entière)</div>` : ''}
      ${plan.warn.length ? `<div class="meta">ℹ ${plan.warn.map(esc).join(' · ')}</div>` : ''}
      ${scoutAl ? `<div class="meta">🔒 Offre Pro : tests autorisés — ${scoutAl.map(k => (window.qaScoutLabels || {})[k] || k).map(esc).join(', ')}. Les autres types de phases demandent l’offre Complète.</div>` : ''}
      <div class="meta">Pas d’accord ? Réponds-moi simplement en écrivant ta correction.</div>
      <div class="acts"><button class="primary" data-wgo>✅ Valider et exécuter</button></div>`, true);
    const blockedIds = new Set(), listEl = d.querySelector('[data-wsteps]'), go = d.querySelector('[data-wgo]');
    const editing = new Set();
    const ta = (k, v, label, j, rows) => `<label class="wolf-l">${label}<textarea rows="${rows || 2}" data-wk="${k}"${j !== undefined ? ` data-j="${j}"` : ''}>${esc(v || '')}</textarea></label>`;
    const editorHtml = (st, i) => `<div class="wolf-edit" data-wedit="${i}">
      ${ta('title', st.title, 'Titre de la phase', undefined, 1)}
      <label class="wolf-l">Type de phase<select data-wk="type"><option value="qa"${st.type === 'qa' ? ' selected' : ''}>Test sur le site (agent QA)</option><option value="scenario"${st.type === 'scenario' ? ' selected' : ''}>Rejouer un scénario enregistré</option><option value="a11y"${st.type === 'a11y' ? ' selected' : ''}>Audit accessibilité</option><option value="legal"${st.type === 'legal' ? ' selected' : ''}>Audit juridique</option><option value="cyber"${st.type === 'cyber' ? ' selected' : ''}>Analyse cyber</option><option value="perf"${st.type === 'perf' ? ' selected' : ''}>Mesure de performance</option></select></label>
      ${st.type === 'qa' ? `<label class="wolf-l">Agent appelé<select data-wk="agent"><option value="">Agent de test actif</option>${(typeof scoutAgents !== 'undefined' ? scoutAgents : []).map(a => `<option value="${esc(a.id)}"${st.agent === a.id ? ' selected' : ''}>${esc(a.name)}</option>`).join('')}</select></label>` : ''}
      ${st.type === 'scenario' ? `<label class="wolf-l">Scénario<select data-wk="ref">${scenarios.map(x => `<option value="${esc(x.id)}"${x.id === st.ref ? ' selected' : ''}>${esc(x.name)}</option>`).join('') || '<option value="">(aucun scénario)</option>'}</select></label>` : ''}
      ${st.type === 'qa' ? ta('startUrl', st.startUrl, 'Adresse de départ (vide = onglet actif)', undefined, 1) + (st.actions || []).map((a, j) => `<fieldset class="wolf-act"><legend>Geste ${j + 1}</legend>${ta('action', a.action, 'Geste à faire', j)}${ta('expected', a.expected, 'Résultat attendu', j)}<button data-wdelact="${i}:${j}" style="width:auto">🗑 Supprimer ce geste</button></fieldset>`).join('') + `<button data-waddact="${i}" style="width:auto">➕ Ajouter un geste</button>` : ''}
      ${st.type === 'a11y' || st.type === 'legal' ? (st.checks || []).map((c, j) => `<fieldset class="wolf-act"><legend>Attendu ${j + 1}</legend>${ta('check', c.attendu, 'Ce que l’outil doit chercher', j)}<button data-wdelchk="${i}:${j}" style="width:auto">🗑 Supprimer cet attendu</button></fieldset>`).join('') + `<button data-waddchk="${i}" style="width:auto">➕ Ajouter un attendu</button>` : ''}
      ${ta('critere', st.critere, 'Critère d’acceptation visé (facultatif)', undefined, 1)}
    </div>`;
    const paintSteps = async () => {
      for (const st of plan.steps) { if (st.startUrl && /^https?:/.test(st.startUrl)) { if (!(await isAllowedUrl(st.startUrl).catch(() => false))) blockedIds.add(st.id); else blockedIds.delete(st.id); } }
      listEl.innerHTML = plan.steps.map((st, i) => { const blocked = blockedIds.has(st.id); return `<div class="wolf-step"><label style="display:flex;gap:6px;flex:1;font-weight:400"><input type="checkbox" data-wst="${i}" ${blocked ? 'disabled' : st.off ? '' : 'checked'} style="width:auto"><span><b>${esc(st.id)} · ${esc(st.title)}</b>${st.added ? ' <span class="meta">(ajoutée)</span>' : ''}<br>${esc(scoutSentence(st, scenarios))}.${st.type === 'qa' ? '<br><span class="meta">Attendu : ' + esc(st.actions.map(a => a.expected).filter(Boolean).join(' ; ').slice(0, 200) || 'non précisé') + '</span>' : ''}${blocked ? '<br><b style="color:#b91c1c">⛔ Domaine hors périmètre : bloquée.</b>' : ''}</span></label><button data-wed="${i}" title="Modifier cette phase (titre, gestes, attendus…)" aria-label="Modifier la phase ${esc(st.id)}" aria-expanded="${editing.has(i)}" style="width:auto">${editing.has(i) ? '✔' : '✏'}</button><button data-wdel="${i}" title="Supprimer cette phase" aria-label="Supprimer la phase ${esc(st.id)}" style="width:auto">🗑</button></div>${editing.has(i) ? editorHtml(st, i) : ''}`; }).join('') || '<div class="meta">Aucune phase : ajoutes-en une.</div>';
      go.disabled = !plan.steps.some(st => !blockedIds.has(st.id));
    };
    const form = d.querySelector('[data-wform]'), fv = (k) => form.querySelector(`[data-wf=${k}]`);
    d.addEventListener('click', async (ev) => {
      const t = ev.target.closest('button'); if (!t) return;
      if (t.dataset.wdel !== undefined) { plan.steps.splice(+t.dataset.wdel, 1); editing.clear(); await paintSteps(); }
      else if (t.dataset.wed !== undefined) { const i = +t.dataset.wed; editing.has(i) ? editing.delete(i) : editing.add(i); await paintSteps(); }
      else if (t.dataset.waddact !== undefined) { const st = plan.steps[+t.dataset.waddact]; (st.actions = st.actions || []).push({ action: '', expected: '' }); await paintSteps(); }
      else if (t.dataset.wdelact !== undefined) { const [i, j] = t.dataset.wdelact.split(':').map(Number); plan.steps[i].actions.splice(j, 1); await paintSteps(); }
      else if (t.dataset.waddchk !== undefined) { const st = plan.steps[+t.dataset.waddchk]; (st.checks = st.checks || []).push({ titre: 'Attendu ajouté', attendu: '' }); await paintSteps(); }
      else if (t.dataset.wdelchk !== undefined) { const [i, j] = t.dataset.wdelchk.split(':').map(Number); plan.steps[i].checks.splice(j, 1); await paintSteps(); }
      else if (t.hasAttribute('data-wadd')) { form.hidden = !form.hidden; if (!form.hidden) fv('title').focus(); }
      else if (t.hasAttribute('data-wf-no')) form.hidden = true;
      else if (t.hasAttribute('data-wf-ok')) {
        const type = fv('type').value, title = fv('title').value.trim() || 'Phase ajoutée', action = fv('action').value.trim(), url = fv('url').value.trim();
        if (type === 'qa' && !action) { bubble('bot', '⚠ Décris le geste à faire pour une phase de test sur le site.'); return; }
        if (type === 'scenario' && !fv('ref').value) { bubble('bot', '⚠ Aucun scénario enregistré à rejouer.'); return; }
        const n = plan.steps.reduce((m, x) => Math.max(m, +String(x.id).replace(/\D/g, '') || 0), 0) + 1;
        plan.steps.push({ id: 'E' + n, title: title.slice(0, 140), type, ref: type === 'scenario' ? fv('ref').value : '', startUrl: url, why: 'phase ajoutée par la testeuse', critere: '', added: true, actions: type === 'qa' ? [{ action, expected: fv('expected').value.trim() }] : [] });
        ['title', 'action', 'url', 'expected'].forEach(k => { fv(k).value = ''; }); form.hidden = true; await paintSteps();
      }
    });
    const onEdit = async (ev) => {
      const el = ev.target, box2 = el.closest && el.closest('[data-wedit]');
      if (el.matches && el.matches('[data-wst]')) { plan.steps[+el.dataset.wst].off = !el.checked; return; }
      if (!box2 || !el.dataset.wk) return; const st = plan.steps[+box2.dataset.wedit], k = el.dataset.wk, j = +el.dataset.j;
      if (k === 'title') st.title = el.value.slice(0, 140); else if (k === 'startUrl') st.startUrl = el.value.trim(); else if (k === 'critere') st.critere = el.value;
      else if (k === 'agent') st.agent = el.value;
      else if (k === 'action') st.actions[j].action = el.value; else if (k === 'expected') st.actions[j].expected = el.value;
      else if (k === 'check') st.checks[j].attendu = el.value;
      else if (k === 'ref') st.ref = el.value;
      else if (k === 'type' && ev.type === 'change') { st.type = el.value; if (st.type === 'qa' && !(st.actions || []).length) st.actions = [{ action: '', expected: '' }]; if ((st.type === 'a11y' || st.type === 'legal') && !(st.checks || []).length) st.checks = [{ titre: st.title, attendu: '' }]; if (st.type === 'scenario' && !st.ref && scenarios[0]) st.ref = scenarios[0].id; await paintSteps(); }
    };
    d.addEventListener('input', onEdit); d.addEventListener('change', onEdit);
    fv('type').onchange = () => { fv('ref').hidden = fv('type').value !== 'scenario'; };
    await paintSteps();
    W.hist.push({ role: 'assistant', content: '[Plan proposé : ' + plan.steps.map(s => s.id + ' ' + s.title).join(' ; ') + ']', hidden: true });
    go.onclick = async (ev) => {
      const bt = ev.currentTarget, blocs = W.blocs.slice(), chosen = [...d.querySelectorAll('[data-wst]:checked')].map(c => ({ ...plan.steps[+c.dataset.wst], blocs })); if (!chosen.length) { bubble('bot', 'Coche au moins une étape.'); return; }
      const vide = chosen.filter(x => x.type === 'qa' && !(x.actions || []).some(a => (a.action || '').trim())); if (vide.length) { bubble('bot', '⚠ Phase(s) de test sans geste : ' + vide.map(x => x.id).join(', ') + '. Clique ✏ pour décrire le geste, ou décoche-les.'); return; }
      for (const x of chosen) { x.actions = (x.actions || []).filter(a => (a.action || '').trim()); if (x.checks) x.checks = x.checks.filter(c => (c.attendu || '').trim()); }
      bt.disabled = true; const w = bubble('bot', '▶ C’est parti…');
      try { const r = await scoutExecute(chosen, source, plan, scenarios, (t) => { w.textContent = t; }, { html: (h) => bubble('bot', h, true), agentResult });
        W.hist.push({ role: 'user', content: '[Exécution terminée : ' + r.summary + ']', hidden: true }); saveHist(); bt.disabled = false; bt.textContent = '🔁 Relancer (après modification)'; }
      catch (e) { w.textContent = '❌ ' + e.message; bt.disabled = false; }
    };
  }


  // Résultat d'un agent appelé par l’Explorateur : même parcours que l'agent accessibilité (positionnement des constats → validation → rapport détaillé)
  const VERD = { ok: 'Confirmé', fp: 'Faux positif', rev: 'À revoir' };
  const posTxt = (r) => r ? `x ${Math.round(r.x ?? r.left ?? 0)} · y ${Math.round(r.y ?? r.top ?? 0)} · ${Math.round(r.w ?? r.width ?? 0)}×${Math.round(r.h ?? r.height ?? 0)} px` : 'position non mesurée';
  function findingsOf(kind, res) {
    if (kind === 'a11y') return a11yItems(res).map(it => ({ n: it.n, titre: it.rule + ' — ' + it.help, gravite: IMPACT_FR[it.impact] || it.impact, pos: it.sel || '?', coord: posTxt(it.rect), extrait: it.html }));
    return (res.findings || []).map((f, i) => ({ n: i + 1, titre: f.regle, gravite: f.gravite, pos: 'texte de la page', coord: 'preuve : « ' + (f.preuve || '') + ' »', extrait: f.constat + (f.recommandation ? ' → ' + f.recommandation : '') }));
  }
  async function agentResult(kind, res, tab, bloc) {
    const label = (kind === 'a11y' ? '♿ Accessibilité' : '⚖️ Juridique') + (bloc ? ' — bloc ' + bloc : ''), items = findingsOf(kind, res);
    // 1. Positionnement des constats (même carte que l'agent accessibilité : 📍 localiser, tableau global, bugs)
    const card = bubble('bot', kind === 'a11y' ? a11yHtml(res) : legalResultHtml(res), true);
    if (kind === 'a11y') { try { bindA11yCard(card, res, tab.id, (cls, h, raw) => bubble(cls === 'err' ? 'bot' : 'bot', raw ? h : (cls === 'err' ? '⚠ ' : '') + h, raw)); } catch (e) { bubble('bot', '⚠ Les boutons de la carte (localiser, rapport…) n’ont pas pu s’activer : ' + esc(e.message || e) + '. Les constats ci-dessus restent valables.'); } }
    if (kind === 'a11y') { try { a11yRecapCard(res, tab, bloc || '', (h) => bubble('bot', h, true)); } catch (e) { bubble('bot', '⚠ Tableau d’exécution indisponible : ' + esc(e.message)); } }
    if (!items.length) { bubble('bot', label + ' : aucun constat à valider.'); return; }
    // 2. Validation constat par constat
    const v = bubble('bot', `<b>✅ Validation des constats — ${esc(label)}</b><div class="meta">Indique pour chacun s’il est confirmé, faux positif ou à revoir, puis valide.</div>
      <table style="width:100%;border-collapse:collapse;font-size:12px"><tr><th>#</th><th>Constat</th><th>Position</th><th>Avis</th></tr>${items.map((it, i) => `<tr><td>${it.n}</td><td><b>${esc(it.titre)}</b><br><span class="meta">${esc(it.gravite)}</span></td><td><code style="font-size:11px;word-break:break-all">${esc(it.pos)}</code><br><span class="meta">${esc(it.coord)}</span></td><td><select data-wv="${i}" style="width:auto"><option value="ok">Confirmé</option><option value="fp">Faux positif</option><option value="rev">À revoir</option></select></td></tr>`).join('')}</table>
      <div class="acts"><button class="primary" data-wval>✅ Valider les constats</button></div>`, true);
    v.querySelector('[data-wval]').onclick = (ev) => {
      const bt = ev.currentTarget; bt.disabled = true; v.querySelectorAll('select').forEach(s => { s.disabled = true; });
      const av = items.map((it, i) => ({ ...it, avis: v.querySelector(`[data-wv="${i}"]`).value })), nb = (k) => av.filter(x => x.avis === k).length;
      // 3. Rapport détaillé
      const md = [`# Rapport détaillé — ${label}`, '', `- Page : ${res.url || tab.url}`, `- Date : ${new Date().toLocaleString((self.qaLoc ? self.qaLoc() : 'fr-FR'))}`, `- Constats : ${av.length} · confirmés ${nb('ok')} · faux positifs ${nb('fp')} · à revoir ${nb('rev')}`, '', '## Constats validés (positionnement et avis)', '', '| # | Constat | Gravité | Position | Coordonnées | Avis |', '|---|---|---|---|---|---|',
        ...av.map(x => `| ${x.n} | ${String(x.titre).replace(/\|/g, '/')} | ${x.gravite} | \`${String(x.pos).replace(/`/g, "'")}\` | ${String(x.coord).replace(/\|/g, '/')} | ${VERD[x.avis]} |`), '',
        '## Détail', '', ...av.map(x => `### ${x.n}. ${x.titre}\n- Avis : **${VERD[x.avis]}**\n- Gravité : ${x.gravite}\n- Position : \`${String(x.pos).replace(/`/g, "'")}\` (${x.coord})\n- Extrait : \`${String(x.extrait || '').replace(/`/g, "'").replace(/\n/g, ' ').slice(0, 400)}\``),
        ...(kind === 'a11y' ? ['', '## Rapport axe-core complet', '', a11yMarkdown(res)] : (res.manual || []).length ? ['', '## À vérifier à la main', ...res.manual.map(m => '- ' + m)] : [])].join('\n');
      const r = bubble('bot', `✔ Constats validés : ${nb('ok')} confirmé(s), ${nb('fp')} faux positif(s), ${nb('rev')} à revoir.<div class="acts"><button data-wrep>📄 Rapport détaillé (.md)</button><button class="primary" data-wreph>🌐 Rapport d’exécution (HTML)</button><button data-wbug title="Une fiche d’anomalie par constat confirmé ou à revoir">🐞 Rapport de bugs (HTML)</button><button data-wlog title="Toute la conversation et les résultats de l’Explorateur">⬇ Résultats de l’Explorateur (.md)</button></div>`, true);
      const dl = () => download(md, (kind === 'a11y' ? 'a11y' : 'juridique') + '-rapport-detaille.md', 'text/markdown');
      r.querySelector('[data-wrep]').onclick = dl;
      r.querySelector('[data-wbug]').onclick = (e2) => {
        const keep = av.filter(x => x.avis !== 'fp'); const bt2 = e2.currentTarget; if (!keep.length) { bt2.textContent = '✅ Aucun bug (tout est faux positif)'; return; }
        const ctx = { module: 'Explorateur — ' + label, title: 'Bugs — ' + label + ' — ' + (res.url || tab.url), url: res.url || tab.url };
        const fs = keep.map(x => ({ source: label, gravite: ({ Critique: 'Critique', critical: 'Critique', Grave: 'Majeure', Majeure: 'Majeure', Modérée: 'Mineure', Mineure: 'Mineure' })[x.gravite] || 'Majeure', titre: x.titre, attendu: '', obtenu: x.extrait || x.titre, norme: VERD[x.avis], sel: kind === 'a11y' ? String(x.pos) : '', html: kind === 'a11y' ? x.extrait : '<x>' + String(x.coord || '').replace(/^preuve : «\s*|\s*»$/g, '') + '</x>' }));
        anoDownload(anomaliesFichesHtml(fs.map((f, i) => modAnomalyOf(ctx, f, i)), { title: ctx.title }), (kind === 'a11y' ? 'a11y' : 'juridique') + '-loup-bugs.html');
      };
      r.querySelector('[data-wlog]').onclick = () => { const t = [...(box ? box.querySelectorAll('.wolf-b') : [])].map(n => n.innerText.trim()).filter(Boolean).join('\n\n---\n\n'); download('# Résultats de l’Explorateur — ' + new Date().toLocaleString((self.qaLoc ? self.qaLoc() : 'fr-FR')) + '\n\n' + (t || md), 'loup-resultats.md', 'text/markdown'); };
      r.querySelector('[data-wreph]').onclick = () => { const avis = {}; av.forEach(x => { avis[x.n] = x.avis; }); download(kind === 'a11y' ? a11yFullReportHtml(res, { focus: bloc, avis }) : legalReportHtml(res), (kind === 'a11y' ? 'a11y' : 'juridique') + '-rapport-execution.html', 'text/html'); };
    };
  }
  // Icône flottante + bouton de l'en-tête : un clic ouvre la conversation
  function paintFabIcon(u) { const f = document.getElementById('wolfFab'); if (!f) return; f.innerHTML = u && /^data:image\//.test(u) ? `<img src="${String(u).replace(/[^A-Za-z0-9+\/=:;,.\-]/g, '')}" alt="" style="width:34px;height:34px;border-radius:50%;object-fit:cover;pointer-events:none">` : `<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${wolfSvg()}</svg>`; }
  function mountFab() {
    if (document.getElementById('wolfFab')) return;
    const f = document.createElement('button'); f.id = 'wolfFab'; f.className = 'wolf-fab'; f.title = 'L’Explorateur — agent explorateur (clic pour discuter)'; f.setAttribute('aria-label', 'Ouvrir l’Explorateur, agent explorateur');
    f.innerHTML = `<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${wolfSvg()}</svg>`;
    let moved = false;
    let dragAt = 0; f.onclick = () => { if (Date.now() - dragAt < 400) return; (box && !box.hidden ? close() : open()); }; document.body.appendChild(f);
    // Déplaçable : glisser l'icône où l'on veut (position mémorisée), un simple clic ouvre le chat
    const place = (x, y) => { const m = 4, W = window.innerWidth - f.offsetWidth - m, H = window.innerHeight - f.offsetHeight - m; f.style.left = Math.max(m, Math.min(W, x)) + 'px'; f.style.top = Math.max(m, Math.min(H, y)) + 'px'; f.style.right = 'auto'; f.style.bottom = 'auto'; };
    try { chrome.storage.local.get('wolfFabPos').then(({ wolfFabPos: p }) => { if (p && typeof p.x === 'number') place(p.x, p.y); }).catch(() => {}); } catch (_) { /* hors extension */ }
    f.addEventListener('pointerdown', (e) => {
      if (e.button) return; const r = f.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top, sx = e.clientX, sy = e.clientY; moved = false;
      const mv = (ev) => { if (!moved && Math.hypot(ev.clientX - sx, ev.clientY - sy) < 6) return; moved = true; place(ev.clientX - dx, ev.clientY - dy); };
      const up = () => { document.removeEventListener('pointermove', mv); document.removeEventListener('pointerup', up); if (moved) { const b = f.getBoundingClientRect(); try { chrome.storage.local.set({ wolfFabPos: { x: Math.round(b.left), y: Math.round(b.top) } }); } catch (_) { /* non mémorisé */ } dragAt = Date.now(); } moved = false; };
      document.addEventListener('pointermove', mv); document.addEventListener('pointerup', up);
    });
    try { chrome.storage.local.get('wolfIcon').then(({ wolfIcon: u }) => { if (u) paintFabIcon(u); }).catch(() => {}); } catch (_) { /* défaut */ }
    f.addEventListener('contextmenu', (e) => { e.preventDefault(); try { chrome.storage.local.remove('wolfIcon'); } catch (_) { /* défaut */ } paintFabIcon(null); });
    f.style.touchAction = 'none'; f.title = 'L’Explorateur — clic : discuter · glisser : déplacer';
    // module masqué dans Options › Mes modules : l'icône disparaît (vérifié après coup pour ne pas retarder l'affichage)
    if (typeof moduleOn === 'function') moduleOn('scout').then(on => { if (!on) f.style.display = 'none'; }).catch(() => {});
  }
  const hb = document.getElementById('scoutBtn'); if (hb) hb.onclick = () => open();
  window.openWolfChat = open;
  mountFab();
})();
