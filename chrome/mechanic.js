// Mécanicien : panneau présent sur toutes les pages de l’extension (bouton 🔧 sur le bord droit, déplaçable et redimensionnable).
// Onglets : 💬 Chat (diagnostic et modifications proposées) · 📄 Page (lecture de la page affichée, US liées aux applications mobiles)
// · 🐞 Anomalie (déclaration d’un bug constaté pendant l’exécution) · 📝 Retour (avis sur la page).
// RIEN n’est modifié sans approbation : les modifications du chat sont des cases à cocher, l’anomalie est créée par la testeuse.
// Dépend de llm.js (callLLM, parseJSON) et de prompts.js (getPrompt). Jira n’est jamais écrit.
(() => {
  if (window.__mecaLoaded) return;
  window.__mecaLoaded = true;

  const MAX_CTX = 15000;
  const MAX_PAGE = 12000;
  const SUITE_FIELDS = { title: { key: 'title' }, pre: { key: 'preconditions' }, url: { key: 'startUrl' }, auto: { key: 'automatable', bool: true } };
  const ALM_FIELDS = { title: { key: 'title' }, pre: { key: 'pre' }, data: { key: 'data' }, url: { key: 'url' }, auto: { key: 'auto', bool: true }, comment: { key: 'comment' }, status: { key: 'status' } };
  const ALM_STATUS = ['PASS', 'FAIL', 'BLOQUÉ', 'Non exécuté'];
  const SEVERITIES = ['Bloquante', 'Majeure', 'Mineure', 'Cosmétique'];
  const COMPARE_RULES = `

POUR CETTE DEMANDE (comparaison) : tu compares uniquement le site testé (page lue) et le résultat affiché par l’agent (dernière exécution). Tu n’analyses jamais l’extension, son panneau, son code ni le fonctionnement interne de l’agent. Réponds avec {"reponse":"synthèse en 1-2 phrases","diagnostic":"écarts constatés, avec preuve","cause":"cause probable (hypothèse)","solutions":[],"propositions":[]}.`;

  const PAGE_CHAT_RULES = `

POUR CE CHAT DE PAGE : réponds en français, en texte simple et concis, uniquement à partir de la page testée fournie. Si l’information n’est pas sur la page, dis-le sans l’inventer. Tu ne modifies rien et tu n’analyses jamais l’extension ni son panneau.`;

  const PAGE_RULES = `

POUR CETTE DEMANDE (lecture de page) : réponds UNIQUEMENT avec {"reponse":"résumé court","us":[{"cle":"ID Jira ou vide","titre":"…","plateforme":"Android|iOS|Web|Autre","perimetre":"web|app-mobile"}],"propositions":[]}.
Une US est « app-mobile » si son titre, ses labels ou ses composants désignent une application Android ou iOS : elle est hors périmètre d’exécution du navigateur, mais ses cas peuvent être rédigés. Liste uniquement ce qui figure dans le texte fourni ; n’invente aucune clé.`;

  const history = []; // échanges de la session en cours (non stockés)
  const MECA_SIDE = /sidepanel\.html$/.test(location.pathname);
  let host, panel, fab, mecaBar, head, tabsBar, sections = {}, forms = {}, tabBtns = {}, logEl, propsEl, input, sendBtn, busy = false;
  let placed = false; // true une fois le panneau déplacé à la souris : on garde alors sa position
  let barMoved = false; // true si le bouton 🔧 vient d’être déplacé (le clic qui suit est alors ignoré)
  let pendingImgs = []; // images jointes au prochain message (en mémoire seulement)
  const MAX_IMGS = 4;
  let imgRow, rulesBox, helpIn, helpOut, helpAns, helpAsk;
  let pendingDocs = []; // fichiers joints (texte ou PDF) pour le prochain message
  const MAX_DOCS = 5, MAX_DOC_CHARS = 60000, MAX_FILE_BYTES = 10 * 1024 * 1024;
  // Mécanicien affiché sur une page du site testé (script de contenu) : pas d’accès à chrome.tabs ni au modèle IA directement
  const IN_PAGE = typeof chrome === 'undefined' || !chrome.tabs;
  async function mecaLLM(system, messages, opts) {
    if (!IN_PAGE) return callLLM(system, messages, opts);
    const r = await chrome.runtime.sendMessage({ type: 'meca:llm', system, messages, opts });
    if (!r || !r.ok) throw new Error((r && r.error) || 'Modèle IA indisponible (arrière-plan)');
    return r.text;
  }

  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const scrub = (s) => String(s ?? '').replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, m => (/yopmail/i.test(m) ? m : '<e-mail>'));
  const cut = (s, n) => (s.length > n ? s.slice(0, n) + '…' : s);
  const nowFr = () => new Date().toLocaleString('fr-FR');

  // ---------- Contexte envoyé au modèle (données locales uniquement, e-mails masqués) ----------
  async function mecaContext(question) {
    const st = await chrome.storage.local.get(['lastAgentRun', 'smokeRun', 'currentSuite', 'almProject']);
    const parts = [];
    const focus = new Set();
    const run = st.lastAgentRun;
    if (run) {
      if (run.caseId) focus.add(run.caseId);
      parts.push('## Dernière exécution (agent)\n' + JSON.stringify({
        cas: run.caseId || null, titre: run.plan && run.plan.title, verdict: run.verdict, url: run.startUrl, erreur: run.error || null,
        etapes: (run.steps || []).map((s, i) => ({ n: i + 1, action: s.action, attendu: s.expected, statut: s.status, constat: s.reason || '', erreurs: (s.actions || []).filter(a => a.ok === false).map(a => a.type + ' : ' + a.error) }))
      }));
    }
    const sr = st.smokeRun;
    if (sr) {
      const labels = (window.__SMOKE__ && window.__SMOKE__.SCENARIO || []).map(s => s.label);
      parts.push('## Dernier parcours smoke\n' + JSON.stringify({
        statut: sr.status, verdict: sr.verdict || null,
        pages: (sr.results || []).map((r, i) => (r ? { etape: labels[i] || (i + 1), statut: r.status, erreur: r.error || null, url: r.url || null } : null)).filter(Boolean),
        journal: (sr.logs || []).slice(-15)
      }));
    }
    if (typeof listUserRules === 'function') {
      const rs = await listUserRules();
      if (rs.length) parts.push('## Consignes déjà enregistrées par la testeuse\n' + rs.map(r => `- [${r.portee}${r.type === 'popin' ? ' · popin' : ''}] ${r.texte}`).join('\n'));
    }
    const aud = await chrome.storage.local.get(['lastA11yAudit', 'lastTrackingAudit']);
    if (aud.lastA11yAudit && aud.lastA11yAudit.summary) parts.push('## Dernier audit accessibilité affiché (agent accessibilité)\n' + aud.lastA11yAudit.summary);
    if (aud.lastTrackingAudit && aud.lastTrackingAudit.summary) parts.push('## Dernier constat tracking affiché (agent tracking)\n' + aud.lastTrackingAudit.summary);
    const suite = (st.currentSuite && st.currentSuite.testCases) || [];
    const alm = (st.almProject && st.almProject.cases) || [];
    ((question || '').match(/\b[A-Z]{2,6}-\d+\b/g) || []).forEach(id => focus.add(id));
    parts.push('## Jeu de cas en cours (résumé)\n' + (suite.length ? suite.map(t => `${t.id} · ${t.title} · ${(t.steps || []).length} étape(s)`).join('\n') : 'aucun'));
    suite.filter(t => focus.has(t.id)).forEach(t => parts.push(`## Cas ${t.id} (jeu en cours)\n` + JSON.stringify({ titre: t.title, url: t.startUrl, pre: t.preconditions, auto: t.automatable, etapes: t.steps })));
    alm.filter(c => focus.has(c.id)).forEach(c => parts.push(`## Cas ${c.id} (QA-ALM)\n` + JSON.stringify({ titre: c.title, url: c.url, pre: c.pre, data: c.data, statut: c.status, commentaire: c.comment, auto: c.auto, etapes: c.steps })));
    return cut(scrub(parts.join('\n\n')), MAX_CTX);
  }

  // ---------- Application des modifications approuvées ----------
  function mecaApplyOn(obj, p, map) {
    const op = p.op;
    if (op === 'set_step' || op === 'add_step' || op === 'remove_step') {
      if (!Array.isArray(obj.steps)) obj.steps = [];
      const n = Number(p.index) || 0;
      if (op === 'set_step') {
        const s = obj.steps[n - 1]; if (!s) throw new Error('étape ' + n + ' absente');
        if (p.valeur != null) s.action = String(p.valeur);
        if (p.attendu != null) s.expected = String(p.attendu);
      } else if (op === 'add_step') {
        obj.steps.splice(Math.min(Math.max(n, 0), obj.steps.length), 0, { action: String(p.valeur || ''), expected: String(p.attendu || '') });
      } else {
        if (!obj.steps[n - 1]) throw new Error('étape ' + n + ' absente');
        obj.steps.splice(n - 1, 1);
      }
      return;
    }
    if (op === 'set_field') {
      const f = map[p.champ]; if (!f) throw new Error('champ non modifiable : ' + p.champ);
      obj[f.key] = f.bool ? /^(oui|true|vrai|1)$/i.test(String(p.valeur).trim()) : String(p.valeur ?? '');
      return;
    }
    if (op === 'set_status') {
      if (!map.status) throw new Error('statut disponible uniquement dans QA-ALM');
      const v = String(p.valeur || '');
      if (!ALM_STATUS.includes(v)) throw new Error('statut inconnu : ' + v);
      obj.status = v; obj.lastRun = nowFr();
      if (p.attendu) obj.comment = String(p.attendu);
      return;
    }
    throw new Error('opération inconnue : ' + op);
  }

  async function mecaApply(props) {
    const st = await chrome.storage.local.get(['currentSuite', 'almProject']);
    const suite = st.currentSuite, alm = st.almProject;
    const ok = [], ko = [];
    let suiteChanged = false, almChanged = false;
    for (const p of props) {
      try {
        if (p.cible === 'suite') {
          const t = suite && (suite.testCases || []).find(x => x.id === p.cas);
          if (!t) throw new Error('cas absent du jeu en cours');
          mecaApplyOn(t, p, SUITE_FIELDS); suiteChanged = true;
        } else if (p.cible === 'alm') {
          const c = alm && (alm.cases || []).find(x => x.id === p.cas);
          if (!c) throw new Error('cas absent de QA-ALM');
          mecaApplyOn(c, p, ALM_FIELDS); almChanged = true;
        } else throw new Error('cible inconnue : ' + p.cible);
        ok.push(p);
      } catch (e) { ko.push(p.cas + ' : ' + e.message); }
    }
    if (suiteChanged) await chrome.storage.local.set({ currentSuite: suite });
    if (almChanged) await chrome.storage.local.set({ almProject: alm });
    return { ok, ko };
  }

  // ---------- Onglet Chat ----------
  function addMsg(who, text) {
    const n = el('div', 'msg ' + who, text);
    logEl.append(n); logEl.scrollTop = logEl.scrollHeight;
    return n;
  }

  // ---------- Consignes : mises à jour des instructions de la testeuse (smoke, scénario libre, agents) ----------
  const PORTEE_FR = { tous: 'tous', smoke: 'parcours smoke', libre: 'scénario libre', agents: 'agents' };
  function appendConsignes(cons) {
    propsEl.append(el('div', 'ph', 'Mise à jour des consignes proposée — enregistrée seulement si tu coches'));
    const boxes = cons.map(c => {
      const row = el('label', 'row');
      const cb = el('input'); cb.type = 'checkbox';
      row.append(cb, el('span', '', `[${PORTEE_FR[c.portee] || 'tous'}${c.type === 'popin' ? ' · popin à fermer' : ''}] ${c.texte}${c.explication ? ' — ' + c.explication : ''}`));
      propsEl.append(row);
      return { cb, c };
    });
    const btn = el('button', 'apply', '📘 Enregistrer les consignes cochées');
    btn.addEventListener('click', async () => {
      const chosen = boxes.filter(b => b.cb.checked).map(b => b.c);
      if (!chosen.length) { addMsg('sys', 'Aucune consigne cochée.'); return; }
      const n = await addUserRules(chosen);
      addMsg('bot', n ? `✔ ${n} consigne(s) enregistrée(s) : elles sont lues par les agents et le parcours smoke (popins à fermer).` : 'Ces consignes existent déjà.');
      boxes.forEach(b => { b.cb.disabled = true; });
      btn.disabled = true;
      renderRules();
    });
    propsEl.append(btn);
  }
  async function renderRules() {
    if (!rulesBox || typeof listUserRules !== 'function') return;
    const rules = await listUserRules();
    rulesBox.replaceChildren(el('div', 'ph', `📘 Consignes en vigueur (${rules.length})`));
    if (!rules.length) rulesBox.append(el('div', 'hint', 'Aucune consigne. Le Mécanicien en propose quand un blocage est constaté (popin, bandeau, délai), avec ou sans ticket.'));
    rules.forEach(r => {
      const row = el('div', 'row');
      const txt = el('span', '', `[${PORTEE_FR[r.portee] || r.portee}${r.type === 'popin' ? ' · popin' : ''}] ${r.texte}`);
      const del = el('button', 'lnkdel', '✕'); del.title = 'Retirer cette consigne';
      del.addEventListener('click', async () => { await removeUserRule(r.id); renderRules(); });
      row.append(txt, del); rulesBox.append(row);
    });
  }

  function renderResult(res) {
    addMsg('bot', res.reponse || res.diagnostic || 'Réponse reçue.');
    if (res.diagnostic && res.reponse) addMsg('bot', 'Diagnostic : ' + res.diagnostic);
    if (res.cause) addMsg('bot', 'Cause probable (à vérifier) : ' + res.cause);
    (Array.isArray(res.solutions) ? res.solutions : []).forEach(s => addMsg('bot', `• [${s.type || 'solution'}] ${s.titre || ''}${s.explication ? ' — ' + s.explication : ''}`));
    const props = (Array.isArray(res.propositions) ? res.propositions : []).filter(p => p && p.cas && p.op);
    const cons = (Array.isArray(res.consignes) ? res.consignes : []).filter(c => c && c.texte);
    propsEl.replaceChildren();
    if (!props.length && !cons.length) { propsEl.hidden = true; return; }
    propsEl.hidden = false;
    if (cons.length) appendConsignes(cons);
    if (!props.length) return;
    propsEl.append(el('div', 'ph', 'Modifications proposées — rien n’est appliqué sans ton accord'));
    const boxes = props.map((p) => {
      const row = el('label', 'row');
      const cb = el('input'); cb.type = 'checkbox';
      const where = ['set_step', 'remove_step', 'add_step'].includes(p.op) ? ` · étape ${p.index}` : '';
      const what = p.op === 'set_status' ? `statut → ${p.valeur}` : `${p.champ || p.op} → ${p.valeur ?? ''}${p.attendu ? ' / attendu : ' + p.attendu : ''}`;
      row.append(cb, el('span', '', `[${p.cible}] ${p.cas}${where} · ${what}${p.explication ? ' — ' + p.explication : ''}`));
      propsEl.append(row);
      return { cb, p };
    });
    const btn = el('button', 'apply', 'Appliquer les modifications cochées');
    btn.addEventListener('click', async () => {
      const chosen = boxes.filter(b => b.cb.checked).map(b => b.p);
      if (!chosen.length) { addMsg('sys', 'Aucune modification cochée.'); return; }
      btn.disabled = true;
      const r = await mecaApply(chosen);
      addMsg('bot', `✔ ${r.ok.length} modification(s) appliquée(s)${r.ko.length ? ' · ⚠ non appliquées : ' + r.ko.join(' ; ') : ''}. Recharge le panneau latéral (ou « Reprendre ») pour voir le jeu mis à jour.`);
      propsEl.replaceChildren(); propsEl.hidden = true;
    });
    propsEl.append(btn);
  }

  // ---------- Images jointes (capture d’écran, photo d’erreur) : redimensionnées, envoyées au modèle ----------
  function readImage(file) {
    return new Promise((resolve, reject) => {
      if (!/^image\//.test(file.type || '')) return reject(new Error('Fichier non pris en charge : ' + (file.name || file.type) + ' (image attendue).'));
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        const k = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
        const c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k));
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        const dataUrl = c.toDataURL('image/jpeg', 0.85);
        URL.revokeObjectURL(url);
        resolve({ mime: 'image/jpeg', data: dataUrl.split(',')[1], preview: dataUrl, name: file.name || 'image' });
      };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Image illisible : ' + (file.name || ''))); };
      img.src = url;
    });
  }
  async function addImages(files) {
    for (const f of [...files]) {
      if (pendingImgs.length >= MAX_IMGS) { addMsg('sys', `Maximum ${MAX_IMGS} images par message.`); break; }
      try { pendingImgs.push(await readImage(f)); } catch (e) { addMsg('sys', '⚠️ ' + e.message); }
    }
    renderImgs();
  }
  function renderImgs() {
    imgRow.replaceChildren();
    pendingImgs.forEach((im, i) => {
      const chip = el('span', 'chip');
      const t = el('img'); t.src = im.preview; t.alt = im.name;
      const x = el('button', 'x', '✕'); x.title = 'Retirer cette image';
      x.addEventListener('click', () => { pendingImgs.splice(i, 1); renderImgs(); });
      chip.append(t, x); imgRow.append(chip);
    });
    pendingDocs.forEach((d, i) => {
      const chip = el('span', 'chip doc');
      chip.textContent = (d.kind === 'pdf' ? '📕 ' : '📄 ') + d.name;
      const x = el('button', 'x', '✕'); x.title = 'Retirer ce fichier';
      x.addEventListener('click', () => { pendingDocs.splice(i, 1); renderImgs(); });
      chip.append(x); imgRow.append(chip);
    });
    imgRow.hidden = !pendingImgs.length && !pendingDocs.length;
  }

  // ---------- Import de fichiers : images, PDF, fichiers texte (txt, md, csv, json, html, xml…) ----------
  const TEXT_EXT = /\.(txt|md|markdown|csv|tsv|json|xml|html?|xhtml|log|yaml|yml|ini|conf|js|ts|css|py|sql|svg|feature|gherkin|xls)$/i;
  const ARCHIVE_EXT = /\.(zip|docx|xlsx|pptx)$/i;
  const ACCEPT_ATTR = 'image/*,application/pdf,.txt,.md,.markdown,.csv,.tsv,.json,.xml,.html,.htm,.xhtml,.log,.yaml,.yml,.ini,.conf,.js,.ts,.css,.py,.sql,.svg,.feature,.gherkin,.xls,.zip,.docx,.xlsx,.pptx';
  function pushDoc(d) {
    const text = d.text.length > MAX_DOC_CHARS ? d.text.slice(0, MAX_DOC_CHARS) + '\n[… fichier tronqué]' : d.text;
    pendingDocs.push({ name: d.name, kind: 'text', text, size: text.length });
  }
  async function base64Of(f) {
    const buf = new Uint8Array(await f.arrayBuffer()); let bin = '';
    for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
    return btoa(bin);
  }
  /** Lit les entrées d’une archive ZIP (méthode stockée ou deflate, via DecompressionStream). */
  async function zipEntries(buf) {
    const dv = new DataView(buf), u8 = new Uint8Array(buf);
    let eocd = -1;
    for (let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 65557); i--) { if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; } }
    if (eocd < 0) throw new Error('archive ZIP invalide');
    const count = dv.getUint16(eocd + 10, true);
    let p = dv.getUint32(eocd + 16, true);
    const out = [];
    for (let n = 0; n < count && p + 46 <= buf.byteLength; n++) {
      if (dv.getUint32(p, true) !== 0x02014b50) break;
      const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true);
      const nlen = dv.getUint16(p + 28, true), xlen = dv.getUint16(p + 30, true), clen = dv.getUint16(p + 32, true);
      const lho = dv.getUint32(p + 42, true);
      const name = new TextDecoder().decode(u8.subarray(p + 46, p + 46 + nlen));
      p += 46 + nlen + xlen + clen;
      if (name.endsWith('/')) continue;
      const start = lho + 30 + dv.getUint16(lho + 26, true) + dv.getUint16(lho + 28, true);
      const data = u8.subarray(start, start + csize);
      let bytes = null;
      if (method === 0) bytes = data;
      else if (method === 8 && typeof DecompressionStream === 'function') bytes = new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
      if (bytes) out.push({ name, bytes });
    }
    return out;
  }
  const unxml = (x) => x.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
  /** Texte d’un document Office (docx, pptx, xlsx) : paragraphes, diapositives, lignes de feuille. */
  function officeText(name, entries) {
    const dec = (b) => new TextDecoder().decode(b);
    const get = (re) => entries.filter(e => re.test(e.name)).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    if (/\.docx$/i.test(name)) {
      const doc = get(/^word\/document\.xml$/)[0];
      if (!doc) throw new Error('document Word sans contenu lisible');
      return dec(doc.bytes).replace(/<\/w:p>/g, '\n').replace(/<w:tab\/>/g, '\t').replace(/<[^>]+>/g, '').split('\n').map(unxml).join('\n').trim();
    }
    if (/\.pptx$/i.test(name)) {
      return get(/^ppt\/slides\/slide\d+\.xml$/).map((e, i) => 'Diapositive ' + (i + 1) + '\n' + unxml(dec(e.bytes).replace(/<\/a:p>/g, '\n').replace(/<[^>]+>/g, ''))).join('\n\n');
    }
    // xlsx : chaînes partagées + cellules des feuilles (une ligne par ligne de feuille)
    const ss = get(/^xl\/sharedStrings\.xml$/)[0];
    const strings = ss ? [...dec(ss.bytes).matchAll(/<si>([\s\S]*?)<\/si>/g)].map(m => unxml(m[1].replace(/<[^>]+>/g, ''))) : [];
    return get(/^xl\/worksheets\/sheet\d+\.xml$/).map(sh => {
      const xml = dec(sh.bytes);
      const rows = [...xml.matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)].map(r => {
        const cells = [...r[1].matchAll(/<c ([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)].map(c => {
          const attrs = c[1], body = c[2] || '';
          const v = (body.match(/<v>([\s\S]*?)<\/v>/) || [])[1];
          const t = (attrs.match(/t="(\w+)"/) || [])[1];
          if (t === 's' && v != null) return strings[+v] || '';
          if (t === 'inlineStr') return unxml(body.replace(/<[^>]+>/g, ''));
          return v != null ? unxml(v) : '';
        });
        return cells.join(' | ');
      });
      return (sh.name.replace(/^xl\/worksheets\//, '') + '\n' + rows.join('\n')).trim();
    }).join('\n\n');
  }

  async function importFiles(files) {
    for (const f of [...files]) {
      const name = f.name || 'fichier';
      try {
        if (f.size > MAX_FILE_BYTES) throw new Error(`${name} : fichier trop volumineux (10 Mo maximum).`);
        if (pendingDocs.length >= MAX_DOCS && !/^image\//.test(f.type)) throw new Error(`Maximum ${MAX_DOCS} fichiers par message.`);
        if (/^image\//.test(f.type || '')) { await addImages([f]); continue; }
        if (/\.json$/i.test(name) || f.type === 'application/json') {
          const txt = await f.text();
          let data = null; try { data = JSON.parse(txt); } catch (_) { data = null; }
          if (data && data.format === 'qa-agent-mecanicien') { await importSessionData(data, name); continue; }
          pushDoc({ name, text: txt }); continue;
        }
        if (ARCHIVE_EXT.test(name) || f.type === 'application/zip') {
          let entries;
          try { entries = await zipEntries(await f.arrayBuffer()); } catch (_) { throw new Error(`${name} : fichier non lisible (archive invalide ou corrompue).`); }
          if (/\.(docx|pptx|xlsx)$/i.test(name)) { pushDoc({ name, text: officeText(name, entries) || '(document vide)' }); continue; }
          // Archive (ex. paquet TNR) : chaque fichier texte devient un document
          const texts = entries.filter(e => TEXT_EXT.test(e.name) || /\.(txt|md)$/i.test(e.name) || !e.bytes.includes(0));
          if (!texts.length) throw new Error(`${name} : aucun fichier texte lisible dans l’archive.`);
          const room = Math.max(0, MAX_DOCS - pendingDocs.length);
          texts.slice(0, room).forEach(e => { try { pushDoc({ name: name + ' › ' + e.name, text: new TextDecoder().decode(e.bytes) }); } catch (_) { /* ignoré */ } });
          if (texts.length > room) addMsg('sys', `⚠️ ${name} : ${texts.length - room} fichier(s) non joints (maximum ${MAX_DOCS} par message).`);
          continue;
        }
        if (f.type === 'application/pdf' || /\.pdf$/i.test(name)) {
          pendingDocs.push({ name, kind: 'pdf', mime: 'application/pdf', data: await base64Of(f), size: f.size }); continue;
        }
        if (/^text\//.test(f.type || '') || TEXT_EXT.test(name)) {
          const txt = await f.text();
          if (txt.includes('\u0000')) throw new Error(`${name} : fichier binaire, non lisible.`);
          pushDoc({ name, text: txt }); continue;
        }
        throw new Error(`${name} : format non lisible directement (${f.type || 'type inconnu'}). Acceptés : images, PDF, fichiers texte (txt, md, csv, json, html, xml, feature, xls…), archives zip et documents Word, Excel, PowerPoint (docx, xlsx, pptx).`);
      } catch (e) { addMsg('sys', '⚠️ ' + e.message); }
    }
    renderImgs();
    const n = pendingDocs.length;
    if (n) addMsg('sys', `📎 ${n} fichier(s) prêt(s) : ils seront lus avec ton prochain message.`);
  }

  // ---------- Import / export de la session (échanges + derniers résultats accessibilité et tracking) ----------
  async function exportSession() {
    const st = await chrome.storage.local.get(['lastA11yAudit', 'lastTrackingAudit']);
    const data = {
      format: 'qa-agent-mecanicien', version: 1, exportedAt: new Date().toISOString(),
      echanges: history.map(h => ({ qui: h.who === 'me' ? 'Testeuse' : 'Mécanicien', texte: h.text })),
      derniersResultats: { accessibilite: st.lastA11yAudit || null, tracking: st.lastTrackingAudit || null }
    };
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
    const a = el('a'); a.href = url; a.download = 'mecanicien-' + new Date().toISOString().slice(0, 10) + '.json';
    a.click(); setTimeout(() => URL.revokeObjectURL(url), 5000);
    addMsg('sys', '⬇ Session exportée (échanges et derniers résultats).');
  }
  async function importSessionData(data, name) {
    try {
      if (!Array.isArray(data.echanges)) throw new Error('échanges absents');
      const ech = data.echanges.filter(x => x && typeof x.texte === 'string').slice(0, 200);
      ech.forEach(x => { const who = x.qui === 'Testeuse' ? 'me' : 'bot'; history.push({ who, text: x.texte }); addMsg(who, x.texte); });
      const r = data.derniersResultats || {}, set = {};
      if (r.accessibilite && typeof r.accessibilite.summary === 'string') set.lastA11yAudit = r.accessibilite;
      if (r.tracking && typeof r.tracking.summary === 'string') set.lastTrackingAudit = r.tracking;
      if (Object.keys(set).length) await chrome.storage.local.set(set);
      addMsg('sys', `✔ Session « ${name} » importée : ${ech.length} échange(s)${Object.keys(set).length ? ' · derniers résultats accessibilité/tracking disponibles pour le Mécanicien' : ''}.`);
    } catch (e) { addMsg('sys', '⚠️ Import impossible : ' + e.message); }
  }

  async function send() {
    const q0 = input.value.trim();
    const imgs = pendingImgs.slice(0, MAX_IMGS);
    const docs = pendingDocs.slice(0, MAX_DOCS);
    if ((!q0 && !imgs.length && !docs.length) || busy) return;
    const q = q0 || 'Analyse les fichiers et images joints par rapport au site testé et au résultat affiché par l’agent.';
    busy = true; sendBtn.disabled = true; input.value = ''; pendingImgs = []; pendingDocs = []; renderImgs();
    const me = addMsg('me', q0 || '(fichiers joints)');
    imgs.forEach(im => { const t = el('img', 'thumb'); t.src = im.preview; t.alt = im.name; me.append(t); });
    docs.forEach(d => { const t = el('div', 'meta', (d.kind === 'pdf' ? '📕 ' : '📄 ') + d.name); me.append(t); });
    const wait = addMsg('sys', '🔧 Analyse en cours…');
    try {
      const ctx = await mecaContext(q);
      const prev = history.slice(-4).map(h => (h.who === 'me' ? 'Testeuse : ' : 'Mécanicien : ') + h.text).join('\n');
      const sys = await getPrompt('mecanicien');
      const kn = typeof kbContext === 'function' ? await kbContext(null, 8000) : (typeof knowledgeContext === 'function' ? await knowledgeContext(6000) : '');
      const textDocs = docs.filter(d => d.kind === 'text').map(d => '\n\n## Fichier joint : ' + d.name + '\n' + d.text).join('');
      const text = (prev ? '## Échanges précédents\n' + prev + '\n\n' : '') + ctx + (kn ? '\n\n' + kn : '') + '\n\n## Demande de la testeuse\n' + q + textDocs + (imgs.length ? '\n\n(' + imgs.length + ' image(s) jointe(s) ci-dessous)' : '');
      const parts = [{ type: 'text', text }, ...imgs.map(im => ({ type: 'image', mime: im.mime, data: im.data })), ...docs.filter(d => d.kind === 'pdf').map(d => ({ type: 'file', mime: d.mime, data: d.data }))];
      const content = parts.length > 1 ? parts : text;
      const raw = await mecaLLM(sys, [{ role: 'user', content }], { maxTokens: 3000 });
      let res;
      try { res = parseJSON(raw); } catch (_) { res = { reponse: String(raw || '').trim() }; }
      wait.remove();
      renderResult(res);
      history.push({ who: 'me', text: q + (imgs.length ? ' [' + imgs.length + ' image(s) jointe(s)]' : '') + (docs.length ? ' [fichiers : ' + docs.map(d => d.name).join(', ') + ']' : '') }, { who: 'bot', text: res.reponse || res.diagnostic || '' });
    } catch (e) {
      wait.textContent = '⚠️ ' + e.message;
    } finally { busy = false; sendBtn.disabled = false; }
  }

  // ---------- Onglet Page : lecture de la page TESTÉE (onglet du site, jamais l’extension) ----------
  // Le Mécanicien ne lit que l’onglet du site testé : les pages de l’extension (dont ce panneau) sont refusées.
  async function readTestedPage() {
    if (IN_PAGE) return { title: document.title || '', path: location.pathname, url: location.href, text: cut(scrub(document.body ? (document.body.innerText || '') : ''), MAX_PAGE) };
    const { smokeRun } = await chrome.storage.local.get('smokeRun');
    const isSite = (t) => t && /^https?:\/\//.test(t.url || '');
    let tab = null;
    if (smokeRun && smokeRun.tabId != null) { try { const t = await chrome.tabs.get(smokeRun.tabId); if (isSite(t)) tab = t; } catch (_) { /* onglet fermé */ } }
    if (!tab) tab = (await chrome.tabs.query({ active: true, lastFocusedWindow: true })).find(isSite);
    if (!tab) tab = (await chrome.tabs.query({ active: true })).find(isSite);
    if (!tab) throw new Error('Aucun onglet du site testé : affiche la page à analyser (le panneau n’est pas lu).');
    const [r] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: () => ({ title: document.title || '', path: location.pathname, text: document.body ? (document.body.innerText || '') : '' })
    });
    const d = (r && r.result) || {};
    return { title: d.title || tab.title || '', path: d.path || '', url: tab.url || '', text: cut(scrub(d.text || ''), MAX_PAGE) };
  }

  // Chat de la page testée : relit la page (MAJ) puis répond à partir de son contenu uniquement
  let pageLog, pageIn, pageSend, pageState, pageHistory = [], pageBusy = false, lastPage = null;
  async function refreshPage() {
    if (!pageState) return null;
    pageState.textContent = '🔄 Lecture de la page testée…';
    try {
      lastPage = await readTestedPage();
      pageState.textContent = '📄 ' + (lastPage.title || '(sans titre)') + ' · ' + (lastPage.path || '/') + ' · MAJ ' + new Date().toLocaleTimeString('fr-FR');
      return lastPage;
    } catch (e) { lastPage = null; pageState.textContent = '⚠️ ' + e.message; return null; }
  }
  async function pageSendMsg() {
    const q = pageIn.value.trim();
    if (!q || pageBusy) return;
    pageBusy = true; pageSend.disabled = true; pageIn.value = '';
    pageLog.append(el('div', 'msg me', q)); pageLog.scrollTop = pageLog.scrollHeight;
    const wait = el('div', 'msg sys', '🔧 Lecture de la page et réponse…'); pageLog.append(wait);
    try {
      const pg = await refreshPage();
      if (!pg) throw new Error('Aucune page lisible : affiche la page à analyser puis clique sur 🔄 MAJ.');
      const prev = pageHistory.slice(-6).map(h => (h.who === 'me' ? 'Testeuse : ' : 'Mécanicien : ') + h.text).join('\n');
      const sys = (await getPrompt('mecanicien')) + PAGE_CHAT_RULES;
      const user = `## Page testée : ${pg.title || '(sans titre)'} (${pg.path})\n${pg.text}` + (prev ? `\n\n## Échanges précédents sur cette page\n${prev}` : '') + `\n\n## Question de la testeuse\n${q}`;
      const raw = String(await mecaLLM(sys, [{ role: 'user', content: user }], { maxTokens: 1500 }) || '').trim();
      wait.remove();
      pageLog.append(el('div', 'msg bot', raw || '(réponse vide)')); pageLog.scrollTop = pageLog.scrollHeight;
      pageHistory.push({ who: 'me', text: q }, { who: 'bot', text: cut(raw, 600) });
    } catch (e) {
      wait.textContent = '⚠️ ' + e.message;
    } finally { pageBusy = false; pageSend.disabled = false; }
  }

  async function analyzePage(btn, compare = false) {
    const out = sections.page.querySelector('.out');
    btn.disabled = true; out.replaceChildren(el('div', 'msg sys', compare ? '🔍 Comparaison de la page testée et du résultat de l’agent…' : '📄 Lecture de la page testée…'));
    try {
      const pg = await readTestedPage();
      const head = `## Page testée : ${pg.title || '(sans titre)'} (${pg.path})\n${pg.text}`;
      let sys = (await getPrompt('mecanicien')) + PAGE_RULES;
      let user;
      if (compare) {
        const ctx = await mecaContext('');
        sys += COMPARE_RULES;
        user = `${head}\n\n${ctx}\n\n## Demande\nCompare la page testée avec le résultat affiché par l’agent (étapes, constats, verdict, erreurs). Liste les écarts entre ce que l’agent affiche et ce que la page montre réellement, puis les causes probables à vérifier.`;
      } else {
        user = `${head}\n\n## Demande\nIdentifie les US et tickets présents sur cette page, leur plateforme, et si elles concernent une application mobile (hors exécution web). Signale aussi les écarts ou anomalies visibles.`;
      }
      const raw = await mecaLLM(sys, [{ role: 'user', content: user }], { maxTokens: 2000 });
      let res;
      try { res = parseJSON(raw); } catch (_) { res = { reponse: String(raw || '').trim(), us: [] }; }
      out.replaceChildren();
      if (res.reponse) out.append(el('div', 'msg bot', res.reponse));
      if (compare) {
        if (res.diagnostic) out.append(el('div', 'msg bot', 'Écarts : ' + res.diagnostic));
        if (res.cause) out.append(el('div', 'msg sys', 'Cause probable (à vérifier) : ' + res.cause));
        return;
      }
      const us = Array.isArray(res.us) ? res.us : [];
      if (!us.length) out.append(el('div', 'msg sys', 'Aucune US identifiée sur cette page.'));
      us.forEach(u => {
        const mobile = /app/i.test(u.perimetre || '') || /android|ios/i.test(u.plateforme || '');
        out.append(el('div', 'us' + (mobile ? ' mobile' : ''),
          `${u.cle ? u.cle + ' · ' : ''}${u.titre || ''} — ${u.plateforme || 'Autre'}${mobile ? ' · 📱 hors exécution web (rédaction des cas possible)' : ' · exécutable dans le navigateur'}`));
      });
    } catch (e) {
      out.replaceChildren(el('div', 'msg sys', '⚠️ ' + e.message));
    } finally { btn.disabled = false; }
  }

  // ---------- Onglet Anomalie : bug constaté pendant l’exécution ----------
  async function fillAnomaly() {
    const f = forms.anomalie;
    const { lastAgentRun } = await chrome.storage.local.get('lastAgentRun');
    if (!f.caseId.value && lastAgentRun && lastAgentRun.caseId) f.caseId.value = lastAgentRun.caseId;
    if (!f.desc.value) f.desc.value = `Page : ${document.title || ''}\n${location.href}\n`;
  }

  // Images de l'anomalie (capture de l'écran, fichiers, collage) : jointes au défaut QA-ALM et à sa version HTML
  let anoImgs = [];
  function renderAnoImgs() {
    const f = forms.anomalie; f.imgs.replaceChildren();
    anoImgs.forEach((im, i) => {
      const chip = el('span', 'chip'); const t = el('img'); t.src = im.preview; t.alt = im.name; t.title = im.name;
      const x = el('button', 'x', '✕'); x.title = 'Retirer cette image'; x.addEventListener('click', () => { anoImgs.splice(i, 1); renderAnoImgs(); });
      chip.append(t, x); f.imgs.append(chip);
    });
    f.imgHint.textContent = anoImgs.length ? `${anoImgs.length}/${MAX_IMGS} image(s) jointe(s) — la première sert de capture du bug.` : 'Aucune image : 📸 capture l’écran, 🖼 ajoute un fichier ou colle une image (Ctrl+V) dans la description.';
  }
  async function addAnoImages(files) {
    for (const fl of [...files]) {
      if (anoImgs.length >= MAX_IMGS) { forms.anomalie.msg.textContent = `Maximum ${MAX_IMGS} images.`; break; }
      try { anoImgs.push(await shrinkAnoImg(await readImage(fl))); } catch (e) { forms.anomalie.msg.textContent = '⚠️ ' + e.message; }
    }
    renderAnoImgs();
  }
  async function captureAnoScreen() {
    const f = forms.anomalie;
    if (anoImgs.length >= MAX_IMGS) { f.msg.textContent = `Maximum ${MAX_IMGS} images.`; return; }
    try {
      panel.style.visibility = 'hidden'; await new Promise(r => setTimeout(r, 120));
      const shot = await chrome.tabs.captureVisibleTab({ format: 'jpeg', quality: 75 });
      anoImgs.push(await shrinkAnoImg({ mime: 'image/jpeg', data: shot.split(',')[1], preview: shot, name: 'Capture ' + nowFr() }));
      renderAnoImgs(); f.msg.textContent = '📸 Capture de l’écran ajoutée.';
    } catch (e) { f.msg.textContent = '⚠️ Capture impossible : ' + e.message; }
    finally { panel.style.visibility = ''; }
  }

  /** Réduit une image (1280 px max, JPEG 0,72) : le stockage local de QA-ALM est limité. */
  function shrinkAnoImg(im) {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => { const k = Math.min(1, 1280 / Math.max(img.naturalWidth, img.naturalHeight)); const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k)); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); const u = c.toDataURL('image/jpeg', 0.72); resolve({ ...im, mime: 'image/jpeg', data: u.split(',')[1], preview: u }); };
      img.onerror = () => resolve(im); img.src = im.preview;
    });
  }
  /** ↺ Remet un onglet du mécanicien à zéro (rien n'est supprimé de QA-ALM ni des retours enregistrés). */
  function resetTab(k) {
    if (k === 'chat') {
      if (busy) return;
      history.length = 0; pendingImgs = []; pendingDocs = []; renderImgs();
      logEl.replaceChildren(); propsEl.replaceChildren(); propsEl.hidden = true; rulesBox.hidden = true; input.value = '';
      addMsg('sys', '↺ Chat réinitialisé. Décris le blocage ou la modification voulue (Ctrl+Entrée pour envoyer).');
    } else if (k === 'page') {
      if (pageBusy) return;
      pageHistory = []; lastPage = null; pageIn.value = '';
      const out = sections.page.querySelector('.out'); if (out) out.replaceChildren();
      pageLog.replaceChildren(el('div', 'msg sys', '↺ Lecture réinitialisée. Pose une question sur la page testée, ou 📄 relis-la.'));
      pageState.textContent = 'Page : non lue';
    } else if (k === 'anomalie') {
      const f = forms.anomalie; f.title.value = ''; f.caseId.value = ''; f.desc.value = ''; f.sev.selectedIndex = 0;
      anoImgs = []; renderAnoImgs(); f.html.hidden = true; delete f.html.dataset.id; f.msg.textContent = '↺ Formulaire réinitialisé.';
      fillAnomaly();
    } else if (k === 'retour') {
      const f = forms.retour; f.text.value = ''; f.msg.textContent = '↺ Retour réinitialisé (les retours déjà enregistrés sont conservés).';
    } else if (k === 'aide') {
      helpIn.value = ''; helpOut.replaceChildren(); helpAns.textContent = '';
    }
  }
  async function createAnomaly() {
    const f = forms.anomalie;
    const title = f.title.value.trim();
    if (!title) { f.msg.textContent = '❌ Donne un titre à l’anomalie.'; return; }
    const { almProject } = await chrome.storage.local.get('almProject');
    const P = almProject || { folders: [], reqs: [], cases: [], sets: [], runs: [], defects: [] };
    P.defects = P.defects || [];
    const n = Math.max(0, ...P.defects.map(x => parseInt(String(x.id).replace(/\D/g, ''), 10) || 0)) + 1;
    const id = 'ANO-' + String(n).padStart(3, '0');
    P.defects.push({
      id, title, sev: f.sev.value, status: 'Ouverte', caseId: f.caseId.value.trim(), jira: '',
      desc: f.desc.value.trim() + (anoImgs.length ? `\n\nImages jointes : ${anoImgs.map(i => i.name).join(', ')}` : '') + `\n\nDéclarée par la testeuse pendant l’exécution (${nowFr()}).`,
      date: new Date().toLocaleDateString('fr-FR'), kind: 'Mécanicien', url: location.href,
      ...(anoImgs.length ? { shot: anoImgs[0].preview, images: anoImgs.map(i => i.preview), imageNames: anoImgs.map(i => i.name) } : {})
    });
    try { await chrome.storage.local.set({ almProject: P }); }
    catch (e) { P.defects[P.defects.length - 1].images = P.defects[P.defects.length - 1].images ? P.defects[P.defects.length - 1].images.slice(0, 1) : undefined; await chrome.storage.local.set({ almProject: P }); }
    f.title.value = '';
    const nImg = anoImgs.length; anoImgs = []; renderAnoImgs();
    f.msg.textContent = `✔ ${id} créée dans QA-ALM (statut Ouverte)${nImg ? ` avec ${nImg} image(s)` : ''}.`;
    f.html.hidden = false; f.html.dataset.id = id; f.html.textContent = `⬇ ${id} en HTML (avec images)`;
  }
  /** Version HTML de l'anomalie créée : fiche + images (bug-html.js si présent, sinon rendu autonome). */
  async function anomalyHtml(id) {
    const f = forms.anomalie;
    try {
      if (typeof downloadDefectsHtml === 'function') { await downloadDefectsHtml([id]); f.msg.textContent = `⬇ ${id} téléchargée en HTML.`; return; }
      const { almProject } = await chrome.storage.local.get('almProject');
      const d = ((almProject && almProject.defects) || []).find(x => x.id === id); if (!d) throw new Error('anomalie introuvable');
      const e = (s) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
      const html = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>${e(d.id)} — ${e(d.title)}</title><style>body{font:13px system-ui;margin:24px;max-width:1000px}pre{white-space:pre-wrap;background:#f7f7f7;padding:8px;border-radius:6px}img{max-width:100%;border:1px solid #ddd;border-radius:6px;margin:6px 0}</style></head><body><h1>🐞 ${e(d.id)} — ${e(d.title)}</h1><p>Gravité : ${e(d.sev)} · Statut : ${e(d.status)} · ${e(d.date)}${d.caseId ? ' · Cas : ' + e(d.caseId) : ''}</p><pre>${e(d.desc)}</pre>${(d.images || (d.shot ? [d.shot] : [])).map((u, i) => `<h3>Image ${i + 1}</h3><img src="${u}" alt="Image ${i + 1}">`).join('')}</body></html>`;
      const html2 = typeof qaTrDoc === 'function' ? await qaTrDoc(html, 'text/html').catch(() => html) : html;
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([html2], { type: 'text/html' })); a.download = `anomalie-${d.id}.html`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      f.msg.textContent = `⬇ ${id} téléchargée en HTML.`;
    } catch (err) { f.msg.textContent = '⚠️ HTML impossible : ' + err.message; }
  }

  // ---------- Onglet Retour : avis sur la page courante ----------
  async function renderFeedback() {
    const f = forms.retour;
    const { pageFeedback = [] } = await chrome.storage.local.get('pageFeedback');
    const mine = pageFeedback.filter(x => x.path === location.pathname).slice(-5).reverse();
    f.list.replaceChildren(...(mine.length ? mine.map(x => el('div', 'msg bot', `${x.at} · ${x.text}`)) : [el('div', 'msg sys', 'Aucun retour enregistré pour cette page.')]));
  }

  async function saveFeedback() {
    const f = forms.retour;
    const text = f.text.value.trim();
    if (!text) { f.msg.textContent = '❌ Écris ton retour avant d’enregistrer.'; return; }
    const { pageFeedback = [] } = await chrome.storage.local.get('pageFeedback');
    pageFeedback.push({ page: document.title || '', path: location.pathname, text, at: nowFr() });
    await chrome.storage.local.set({ pageFeedback: pageFeedback.slice(-300) });
    f.text.value = ''; f.msg.textContent = '✔ Retour enregistré.';
    renderFeedback();
  }


  // ---------- 🔍 Aide : recherche dans le guide + question sur le fonctionnement de toute l'extension ----------
  const HELP_RULES = `

POUR CETTE DEMANDE (aide sur l’extension) : la testeuse te demande comment fonctionne l’extension QA Agent (modules, options, exécution, scénarios, comptes, etc.). Réponds en français, de façon structurée et concise (étapes numérotées si c’est une procédure), UNIQUEMENT à partir des extraits du guide fournis. Cite le titre de la rubrique entre crochets, par exemple [Scénarios]. Si les extraits ne répondent pas à la question, dis clairement que ce n’est pas documenté et propose la rubrique la plus proche ; n’invente aucune fonction, option ni bouton.`;
  const hNorm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const H_STOP = new Set(['les', 'des', 'une', 'pour', 'dans', 'est', 'que', 'qui', 'quoi', 'comment', 'avec', 'sur', 'pas', 'par', 'the', 'and', 'ton', 'mon', 'mes', 'ses', 'aux', 'faire', 'peut', 'puis', 'fonctionne', 'fonctionnement']);
  let helpChunks = null;
  async function helpFetch(file) {
    if (!IN_PAGE) { const r = await fetch(chrome.runtime.getURL(file)); return r.ok ? r.text() : ''; }
    const r = await chrome.runtime.sendMessage({ type: 'meca:doc', file });
    return (r && r.ok && r.text) || '';
  }
  function chunkText(title, source, text) {
    const out = []; let clean = String(text || '').replace(/\s+/g, ' ').trim(); if (clean.startsWith(title)) clean = clean.slice(title.length).trim(); if (!clean) return out;
    for (let i = 0; i < clean.length; i += 1300) {
      let end = Math.min(clean.length, i + 1300); const dot = clean.lastIndexOf('. ', end); if (end < clean.length && dot > i + 700) end = dot + 1;
      out.push({ title, source, text: clean.slice(i, end).trim(), n: hNorm(title + ' ' + clean.slice(i, end)) }); i = end - 1300;
      if (end >= clean.length) break;
    }
    return out;
  }
  async function helpLoad() {
    if (helpChunks) return helpChunks;
    const list = [];
    try {
      const doc = new DOMParser().parseFromString(await helpFetch('guide.html'), 'text/html');
      doc.querySelectorAll('main section').forEach(sec => { const t = (sec.querySelector('h2,h3') || {}).textContent || sec.id || 'Guide'; chunkText(t.trim(), 'Guide', sec.textContent).forEach(c => list.push(c)); });
    } catch (_) { /* guide indisponible */ }
    try {
      const gs = await helpFetch('guide.js'); // historique des versions : chaque fonction livrée est décrite ici
      for (const m of gs.matchAll(/\{ version: '([\d.]+)', items: \[((?:.|\n)*?)\] \},?\n/g)) {
        const items = [...m[2].matchAll(/'((?:[^'\\]|\\.)*)'/g)].map(x => x[1].replace(/\\'/g, "'")).join(' ');
        chunkText('Version ' + m[1], 'Historique', items).forEach(c => list.push(c));
      }
    } catch (_) { /* historique indisponible */ }
    helpChunks = list; return list;
  }
  function helpSearch(chunks, q, max = 8) {
    const terms = hNorm(q).split(/[^a-z0-9]+/).filter(w => w.length >= 3 && !H_STOP.has(w)).map(w => (w.length >= 6 ? w.slice(0, 5) : w)); // racine : « reprendre » trouve « reprise »
    if (!terms.length) return [];
    return chunks.map(c => { let s = 0; terms.forEach(t => { const m = c.n.split(t).length - 1; if (m) s += 1 + Math.min(m, 4) * 0.5 + (hNorm(c.title).includes(t) ? 3 : 0); }); return { c, s }; })
      .filter(x => x.s > 0).sort((a, b) => b.s - a.s).slice(0, max).map(x => x.c);
  }
  async function helpRun(ask) {
    const q = helpIn.value.trim(); if (!q) return;
    helpOut.textContent = '🔍 Recherche…'; helpAns.textContent = '';
    const chunks = await helpLoad();
    if (!chunks.length) { helpOut.textContent = '⚠️ Guide indisponible dans cette page.'; return; }
    const hits = helpSearch(chunks, q);
    helpOut.innerHTML = '';
    if (!hits.length) helpOut.append(el('div', 'hint', 'Aucun résultat pour « ' + q + ' ». Essaie un autre mot-clé.'));
    hits.forEach(h => { const d = el('details'); d.append(el('summary', '', `${h.source === 'Guide' ? '📘' : '🕘'} ${h.title}`)); d.append(el('div', 'hint', h.text)); helpOut.append(d); });
    if (!ask) return;
    if (!hits.length) { helpAns.textContent = 'Rien dans le guide sur ce sujet : reformule avec les mots de l’interface (nom du bouton, du module).'; return; }
    helpAsk.disabled = true; helpAns.textContent = '🔧 Lecture du guide et réponse…';
    try {
      const ctx = hits.slice(0, 6).map((h, i) => `### [${h.title}] (${h.source})\n${h.text}`).join('\n\n');
      const raw = String(await mecaLLM((await getPrompt('mecanicien')) + HELP_RULES, [{ role: 'user', content: `## Extraits du guide\n${ctx}\n\n## Question\n${q}` }], { maxTokens: 1500 }) || '').trim();
      helpAns.textContent = raw || '(réponse vide)';
    } catch (e) { helpAns.textContent = '⚠️ ' + e.message; } finally { helpAsk.disabled = false; }
  }

  // ---------- Onglets, déplacement et ouverture ----------
  function showTab(name) {
    Object.entries(sections).forEach(([k, n]) => { n.hidden = k !== name; });
    Object.entries(tabBtns).forEach(([k, b]) => b.classList.toggle('on', k === name));
    if (name === 'anomalie') fillAnomaly();
    if (name === 'retour') renderFeedback();
    if (name === 'aide') helpIn.focus();
  }

  function setOpen(open) {
    panel.hidden = !open;
    if (open && mecaBar && !MECA_SIDE) mecaBar.style.display = '';
    if (open && !placed) { host.style.top = '8px'; host.style.right = '8px'; host.style.left = 'auto'; host.style.bottom = 'auto'; }
    if (!open && !placed) { host.style.top = '40%'; host.style.right = '0'; host.style.left = 'auto'; host.style.bottom = 'auto'; }
    if (open && placed) { const r = host.getBoundingClientRect(); if (r.right > window.innerWidth) host.style.left = Math.max(0, window.innerWidth - 460) + 'px'; }
    if (open) input.focus();
  }

  // Le bouton 🔧 (et la barre) se déplace à la souris ; un simple clic ouvre le panneau.
  function enableBarDrag(handle) {
    let drag = null;
    const move = (e) => {
      if (!drag) return;
      if (!barMoved && Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) < 5) return;
      barMoved = true;
      const x = Math.min(Math.max(0, e.clientX - drag.dx), window.innerWidth - 40);
      const y = Math.min(Math.max(0, e.clientY - drag.dy), window.innerHeight - 40);
      host.style.left = x + 'px'; host.style.top = y + 'px'; host.style.right = 'auto'; host.style.bottom = 'auto';
      placed = true;
    };
    const up = () => { drag = null; window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
    handle.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || e.target.closest('.back')) return;
      const r = host.getBoundingClientRect();
      drag = { dx: e.clientX - r.left, dy: e.clientY - r.top, x0: e.clientX, y0: e.clientY };
      barMoved = false;
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', up);
    });
  }

  function enableDrag() {
    let drag = null;
    head.addEventListener('pointerdown', (e) => {
      if (e.target.closest('button')) return;
      const r = host.getBoundingClientRect();
      drag = { dx: e.clientX - r.left, dy: e.clientY - r.top };
      head.setPointerCapture(e.pointerId);
    });
    head.addEventListener('pointermove', (e) => {
      if (!drag) return;
      const x = Math.min(Math.max(0, e.clientX - drag.dx), window.innerWidth - 60);
      const y = Math.min(Math.max(0, e.clientY - drag.dy), window.innerHeight - 40);
      host.style.left = x + 'px'; host.style.top = y + 'px'; host.style.right = 'auto'; host.style.bottom = 'auto';
      placed = true;
    });
    const stop = () => { drag = null; };
    head.addEventListener('pointerup', stop);
    head.addEventListener('pointercancel', stop);
  }

  function build() {
    host = document.createElement('div');
    host.id = 'meca-host';
    host.style.cssText = 'position:fixed;right:0;top:40%;z-index:2147483000';
    const sh = host.attachShadow({ mode: 'open' });
    sh.innerHTML = `<style>
      *{box-sizing:border-box}
      .fab{width:34px;height:44px;border-radius:22px 0 0 22px;border:0;background:#e31e24;color:#fff;font-size:18px;cursor:pointer;box-shadow:-3px 4px 12px #0004;display:block;margin-left:auto}
      .panel{width:440px;max-width:calc(100vw - 16px);height:min(640px,calc(100vh - 90px));min-width:300px;min-height:260px;display:flex;flex-direction:column;background:#fff;color:#1d1d1d;border-radius:12px;box-shadow:0 8px 28px #0005;margin-bottom:8px;font:13px/1.45 system-ui,sans-serif;overflow:hidden;resize:both}
      .panel[hidden]{display:none}
      .head{display:flex;justify-content:space-between;align-items:center;background:#e31e24;color:#fff;padding:8px 10px;font-weight:700;cursor:move;user-select:none}
      .x{background:transparent;color:#fff;border:0;font-size:16px;cursor:pointer}
      .tabs{display:flex;border-bottom:1px solid #e3e3e6}
      .tabs button{flex:1;background:#fff;border:0;padding:7px 2px;font-size:12px;cursor:pointer;color:#6b6b6b}
      .tabs button.on{color:#e31e24;font-weight:700;border-bottom:2px solid #e31e24}
      .sec{flex:1;display:flex;flex-direction:column;min-height:0;overflow:hidden}
      .sec[hidden]{display:none}
      .log,.out,.list{flex:1;overflow:auto;padding:8px 10px;display:flex;flex-direction:column;gap:6px;min-height:80px}
      .msg{padding:6px 9px;border-radius:8px;white-space:pre-wrap;word-break:break-word}
      .msg.me{background:#f3e8ff;align-self:flex-end;max-width:90%}
      .msg.bot{background:#f6f6f7}
      .msg.sys{color:#6b6b6b;font-style:italic}
      .us{padding:5px 8px;border-left:3px solid #6b6b6b;background:#f6f6f7;border-radius:4px}
      .us.mobile{border-left-color:#7c3aed;background:#f5f0ff}
      .props{border-top:1px solid #e3e3e6;padding:8px 10px;max-height:200px;overflow:auto;display:flex;flex-direction:column;gap:4px}
      .props[hidden]{display:none}
      .ph{font-weight:700;color:#6b6b6b;font-size:12px}
      .row{display:flex;gap:6px;align-items:flex-start;font-size:12px}
      .apply,.act{background:#15803d;color:#fff;border:0;border-radius:6px;padding:6px 10px;font-weight:700;cursor:pointer;margin-top:4px;align-self:flex-start}
      .act.red{background:#e31e24}
      .form{display:flex;gap:6px;padding:8px 10px;border-top:1px solid #e3e3e6}
      .fields{display:flex;flex-direction:column;gap:6px;padding:8px 10px;border-top:1px solid #e3e3e6}
      .fields .row{display:flex;gap:6px;flex-wrap:wrap}.fields .imgs{display:flex;gap:8px;flex-wrap:wrap}
      .resetbar{border-top:1px dashed #e3e3e6;padding:6px 10px}.act.reset{background:#6b6b6b;align-self:flex-start}
      input,select,textarea{font:inherit;padding:6px;border:1px solid #ccc;border-radius:6px;width:100%}
      textarea{resize:vertical}
      .send{background:#e31e24;color:#fff;border:0;border-radius:6px;padding:0 12px;font-weight:700;cursor:pointer}
      button:disabled{opacity:.5;cursor:default}
      .bar{display:flex;justify-content:flex-end;align-items:center;gap:6px}
      .back{width:34px;height:34px;border-radius:50%;border:0;background:#6b6b6b;color:#fff;font-size:16px;cursor:pointer;box-shadow:0 4px 12px #0004}
      .hint{font-size:11px;color:#6b6b6b;padding:0 10px}
      .lnkdel{background:#eee;color:#1d1d1d;border:0;border-radius:50%;width:20px;height:20px;padding:0;cursor:pointer;flex:none}
      .att{background:#6b6b6b;color:#fff;border:0;border-radius:6px;padding:0 10px;font-weight:700;cursor:pointer}
      .imgs{display:flex;gap:8px;flex-wrap:wrap;padding:6px 10px;border-top:1px solid #e3e3e6}
      .imgs[hidden]{display:none}
      .chip{position:relative;display:inline-block}
      .chip img{width:56px;height:56px;object-fit:cover;border-radius:6px;border:1px solid #ddd;display:block}
      .chip .x{position:absolute;top:-6px;right:-6px;width:18px;height:18px;border-radius:50%;border:0;background:#1d1d1d;color:#fff;font-size:10px;padding:0;margin:0;cursor:pointer}
      .thumb{max-width:140px;display:block;margin-top:4px;border-radius:6px}
      .chip.doc{font-size:11px;background:#f6f6f7;border:1px solid #ddd;border-radius:6px;padding:4px 14px 4px 6px;max-width:170px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      .chip.doc .x{top:-4px;right:-4px}
    </style>`;
    panel = el('div', 'panel');
    panel.hidden = true;
    head = el('div', 'head');
    const close = el('button', 'x', '✕');
    close.title = 'Fermer';
    // ✕ Fermer : le panneau ET son icône 🔧 disparaissent de la page (réouverture : 🔍 du panneau, ou rechargement de la page)
    close.addEventListener('click', () => { setOpen(false); if (mecaBar) mecaBar.style.display = 'none'; });
    head.append(el('span', '', '🔧 Mécanicien'), close);
    enableDrag();

    tabsBar = el('div', 'tabs');
    [['chat', '💬 Chat'], ['page', '📄 Page'], ['anomalie', '🐞 Anomalie'], ['retour', '📝 Retour'], ['aide', '🔍 Aide']].forEach(([k, label]) => {
      const b = el('button', '', label);
      b.addEventListener('click', () => { showTab(k); if (k === 'page') refreshPage(); });
      tabBtns[k] = b; tabsBar.append(b);
    });

    // Chat
    sections.chat = el('div', 'sec');
    logEl = el('div', 'log');
    addMsg('sys', 'Décris le blocage ou la modification voulue. Je lis la dernière exécution, le parcours smoke et les cas concernés. Rien n’est modifié sans ton accord (Ctrl+Entrée pour envoyer).');
    propsEl = el('div', 'props'); propsEl.hidden = true;
    input = el('textarea'); input.rows = 2;
    input.placeholder = 'Ex. : pourquoi TC-12 bloque à l’étape 3 ? Propose un contournement.';
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); send(); } });
    sendBtn = el('button', 'send', 'Envoyer');
    sendBtn.addEventListener('click', send);
    const attachBtn = el('button', 'att', '📎');
    attachBtn.title = 'Joindre un fichier : image, PDF ou fichier texte (txt, md, csv, json, html…). Tu peux aussi coller une image dans la zone de saisie.';
    imgRow = el('div', 'imgs'); imgRow.hidden = true;
    const imgIn = el('input'); imgIn.type = 'file'; imgIn.multiple = true; imgIn.hidden = true;
    attachBtn.addEventListener('click', () => imgIn.click());
    imgIn.setAttribute('accept', ACCEPT_ATTR);
    imgIn.addEventListener('change', () => { importFiles(imgIn.files); imgIn.value = ''; });
    input.addEventListener('paste', (e) => {
      const files = [...((e.clipboardData && e.clipboardData.files) || [])].filter(f => /^image\//.test(f.type));
      if (files.length) { e.preventDefault(); addImages(files); }
    });
    const form = el('div', 'form'); form.append(attachBtn, input, sendBtn);
    const io = el('div', 'fields'); io.style.cssText = 'flex-direction:row;flex-wrap:wrap;padding:6px 10px';
    const expBtn = el('button', 'act', '⬇ Exporter la session');
    const impBtn = el('button', 'act', '📂 Importer un fichier');
    impBtn.style.background = '#6b6b6b';
    const impIn = el('input'); impIn.type = 'file'; impIn.multiple = true; impIn.hidden = true;
    expBtn.addEventListener('click', exportSession);
    impBtn.addEventListener('click', () => impIn.click());
    impIn.addEventListener('change', () => { importFiles(impIn.files); impIn.value = ''; });
    io.append(expBtn, impBtn, impIn);
    rulesBox = el('div', 'props'); rulesBox.hidden = true;
    const rulesBtn = el('button', 'act', '📘 Consignes');
    rulesBtn.style.background = '#7c3aed';
    rulesBtn.addEventListener('click', async () => { rulesBox.hidden = !rulesBox.hidden; if (!rulesBox.hidden) await renderRules(); });
    io.append(rulesBtn);
    sections.chat.append(logEl, propsEl, rulesBox, imgRow, imgIn, io, form);

    // Page
    sections.page = el('div', 'sec'); sections.page.hidden = true;
    const pageBtn = el('button', 'act', '📄 Lire la page testée');
    const compareBtn = el('button', 'act', '🔍 Comparer la page testée au résultat de l’agent');
    const pageOut = el('div', 'out');
    pageBtn.addEventListener('click', () => analyzePage(pageBtn, false));
    compareBtn.addEventListener('click', () => analyzePage(compareBtn, true));
    const pageHint = el('div', 'hint', 'Lit l’onglet du site testé (jamais le panneau ni l’extension). « Lire » repère les US liées aux applications Android ou iOS (hors exécution web). « Comparer » confronte la page au résultat affiché par l’agent.');
    const pFields = el('div', 'fields'); pFields.append(pageBtn, compareBtn);
    // État de la page lue + MAJ (relecture de l’onglet testé)
    pageState = el('div', 'hint', 'Page : non lue');
    const majBtn = el('button', 'act', '🔄 MAJ de la page');
    majBtn.style.background = '#6b6b6b';
    majBtn.addEventListener('click', () => refreshPage());
    const stFields = el('div', 'fields'); stFields.append(majBtn);
    // Chat sur la page testée
    pageLog = el('div', 'log');
    pageLog.append(el('div', 'msg sys', 'Pose une question sur la page testée (texte, anomalies visibles, contenu d’un bloc). Clique sur 🔄 MAJ après un changement de page.'));
    pageIn = el('textarea'); pageIn.rows = 2;
    pageIn.placeholder = 'Ex. : le bouton Valider est-il visible ? Quel est le montant affiché ?';
    pageIn.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); pageSendMsg(); } });
    pageSend = el('button', 'send', 'Envoyer');
    pageSend.addEventListener('click', pageSendMsg);
    const pForm = el('div', 'form'); pForm.append(pageIn, pageSend);
    sections.page.append(pageHint, pFields, stFields, pageState, pageOut, pageLog, pForm);

    // Anomalie
    sections.anomalie = el('div', 'sec'); sections.anomalie.hidden = true;
    const af = { title: el('input'), sev: el('select'), caseId: el('input'), desc: el('textarea'), msg: el('div', 'hint'), imgs: el('div', 'imgs'), imgHint: el('div', 'hint'), html: el('button', 'act', '⬇ Anomalie HTML'), file: el('input') };
    af.title.placeholder = 'Titre de l’anomalie (ex. Bouton Ajouter absent sur la fiche)';
    af.caseId.placeholder = 'Cas concerné (ex. TC-12 ou ALM-004)';
    af.desc.rows = 4; af.desc.placeholder = 'Ce que tu as constaté, étapes, résultat attendu / obtenu';
    SEVERITIES.forEach(s => af.sev.append(new Option(s, s)));
    const createBtn = el('button', 'act red', '🐞 Créer l’anomalie dans QA-ALM');
    createBtn.addEventListener('click', createAnomaly);
    af.file.type = 'file'; af.file.accept = 'image/*'; af.file.multiple = true; af.file.hidden = true;
    af.file.addEventListener('change', () => { addAnoImages(af.file.files); af.file.value = ''; });
    const shotBtn = el('button', 'act', '📸 Capturer l’écran'); shotBtn.title = 'Capture de la page affichée, jointe à l’anomalie'; shotBtn.addEventListener('click', captureAnoScreen);
    const fileBtn = el('button', 'act', '🖼 Ajouter des images'); fileBtn.addEventListener('click', () => af.file.click());
    af.desc.addEventListener('paste', (ev) => { const fl = [...(ev.clipboardData && ev.clipboardData.items || [])].filter(i => i.kind === 'file' && /^image\//.test(i.type)).map(i => i.getAsFile()); if (fl.length) { ev.preventDefault(); addAnoImages(fl); } });
    af.html.hidden = true; af.html.title = 'Fiche de l’anomalie et images, en HTML (à joindre au ticket)'; af.html.addEventListener('click', () => anomalyHtml(af.html.dataset.id));
    const imgBar = el('div', 'row'); imgBar.append(shotBtn, fileBtn, af.file);
    const aFields = el('div', 'fields'); aFields.append(af.title, af.sev, af.caseId, af.desc, imgBar, af.imgs, af.imgHint, createBtn, af.html, af.msg);
    sections.anomalie.append(el('div', 'hint', 'Bug constaté pendant l’exécution : l’anomalie est créée par toi, dans QA-ALM (statut Ouverte), avec ses images ; ⬇ HTML pour la joindre au ticket.'), aFields);

    // Retour
    sections.retour = el('div', 'sec'); sections.retour.hidden = true;
    const rf = { text: el('textarea'), msg: el('div', 'hint'), list: el('div', 'list') };
    rf.text.rows = 3; rf.text.placeholder = 'Ton retour sur cette page (ce qui marche, ce qui gêne, ce qui manque)';
    const saveBtn = el('button', 'act', '💾 Enregistrer le retour');
    saveBtn.addEventListener('click', saveFeedback);
    const rFields = el('div', 'fields'); rFields.append(rf.text, saveBtn, rf.msg);
    sections.retour.append(el('div', 'hint', 'Retours enregistrés pour cette page (dans ce navigateur).'), rFields, rf.list);

    // Compatibilité des accès aux champs de chaque onglet
    forms.anomalie = af; forms.retour = rf;
    renderAnoImgs();

    // Aide : loupe de recherche + question sur le fonctionnement de l'extension
    sections.aide = el('div', 'sec'); sections.aide.hidden = true;
    helpIn = el('textarea'); helpIn.rows = 2; helpIn.placeholder = 'Ex. : comment reprendre une exécution arrêtée ? où régler le verrou d’environnement ?';
    helpIn.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); helpRun(false); } });
    const helpSearchBtn = el('button', 'act', '🔍 Rechercher dans le guide'); helpSearchBtn.addEventListener('click', () => helpRun(false));
    helpAsk = el('button', 'act', '🔧 Demander au mécanicien'); helpAsk.addEventListener('click', () => helpRun(true));
    helpAns = el('div', 'out'); helpAns.style.whiteSpace = 'pre-wrap'; helpOut = el('div', 'out');
    const hf = el('div', 'fields'); hf.append(helpSearchBtn, helpAsk);
    sections.aide.append(el('div', 'hint', 'Cherche une information dans le guide et l’historique des versions, ou demande au mécanicien comment fonctionne l’extension : il répond uniquement à partir du guide.'), helpIn, hf, helpAns, helpOut);
    // ↺ Réinitialiser : un bouton à la fin de chaque onglet, pour repartir de zéro après une action
    [['chat', 'Réinitialiser le chat (conversation, propositions, fichiers joints)'], ['page', 'Réinitialiser la lecture de la page (résultats et questions)'], ['anomalie', 'Réinitialiser le formulaire d’anomalie (champs et images)'], ['retour', 'Réinitialiser le retour en cours'], ['aide', 'Réinitialiser la recherche']].forEach(([k, t]) => {
      const b = el('button', 'act reset', '↺ Réinitialiser'); b.title = t; b.dataset.reset = k;
      b.addEventListener('click', () => resetTab(k));
      const w = el('div', 'fields resetbar'); w.append(b); sections[k].append(w);
    });
    panel.append(head, tabsBar, sections.chat, sections.page, sections.anomalie, sections.retour, sections.aide);
    fab = el('button', 'fab', '🔧');
    fab.title = 'Mécanicien : diagnostic, lecture de la page, anomalies et retours';
    fab.addEventListener('click', () => { if (barMoved) { barMoved = false; return; } setOpen(panel.hidden); });
    const bar = el('div', 'bar'); mecaBar = bar;
    // Panneau latéral : pas d'icône flottante (doublon de l'en-tête) — le mécanicien s'ouvre par 🧰 Outils → 🔧 ou par 🔍
    if (MECA_SIDE) bar.style.display = 'none';
    if (window.history.length > 1) {
      const back = el('button', 'back', '↩');
      back.title = 'Retour à la page précédente';
      back.addEventListener('click', () => window.history.back());
      bar.append(back);
    }
    bar.append(fab);
    enableBarDrag(bar);
    sh.append(panel, bar);
    document.body.append(host);
    showTab('chat');
    window.mecaOpen = () => { setOpen(true); };
    window.mecaOpenHelp = (q) => { setOpen(true); showTab('aide'); if (q) { helpIn.value = q; helpRun(false); } };
  }

  /** Extraits envoyés depuis le Smoke (sélection de texte ou résultat) : ajoutés au prochain message de la page concernée. */
  function samePage(u) {
    try { const a = new URL(u); return a.origin + a.pathname === location.origin + location.pathname; } catch (_) { return false; }
  }
  async function drainInbox() {
    try {
      const { chatInbox = [] } = await chrome.storage.local.get('chatInbox');
      const list = Array.isArray(chatInbox) ? chatInbox : [];
      const mine = list.filter(x => x && x.text && x.url && samePage(x.url));
      if (!mine.length) return;
      await chrome.storage.local.set({ chatInbox: list.filter(x => !mine.includes(x)) });
      mine.forEach(x => {
        const what = x.kind === 'resultat' ? 'résultat' : 'sélection';
        pushDoc({ name: 'Extrait de ' + what + ' — ' + (x.title || location.href), text: String(x.text) });
        addMsg('sys', '📎 Extrait ajouté au chat (' + what + ') : ' + (x.title || location.href) + '. Pose ta question, il sera lu avec ton message.');
      });
      renderImgs();
    } catch (_) { /* boîte de réception indisponible */ }
  }
  try { chrome.storage.onChanged.addListener((c) => { if (c.chatInbox) drainInbox(); }); } catch (_) { /* pas d’accès au stockage */ }

  async function init() {
    if (typeof callLLM !== 'function' || typeof getPrompt !== 'function') return; // page sans moteur IA : pas de panneau
    // Affiché tout de suite (le bouton 🔧 ne doit pas attendre la configuration d'équipe), retiré seulement si le module est désactivé
    build();
    drainInbox();
    try { if (typeof moduleOn === 'function' && !(await moduleOn('mecanicien'))) { host.remove(); delete window.mecaOpenHelp; } } catch (_) { /* module non vérifiable : affiché */ }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
