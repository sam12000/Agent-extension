// Apprentissage par démonstration : enregistrement live, import vidéo, bibliothèque de modèles par agent.
// Chargé par sidepanel.html (après agents.js / testcases.js). Tout reste dans ce navigateur.




// ======================= Bibliothèque de modèles =======================
const MODELS_KEY = 'testModels';
const MODELS_MAX = 300;

async function getModels() {
  const { [MODELS_KEY]: m = [] } = await chrome.storage.local.get(MODELS_KEY);
  return Array.isArray(m) ? m : [];
}
async function setModels(list) { await chrome.storage.local.set({ [MODELS_KEY]: list.slice(-MODELS_MAX) }); }

/** Enregistre un cas de test comme modèle de l'agent (sans capture ni identifiant). */
async function saveCaseAsModel(t, agent, source) {
  const list = await getModels();
  const m = {
    id: 'MDL-' + Date.now().toString(36).toUpperCase(),
    agentId: agent.id, agentName: agent.name, agentIcon: agent.icon,
    source: source || t.source || 'cas', createdAt: new Date().toISOString(),
    title: t.title, type: t.type, priority: t.priority, preconditions: t.preconditions || '', data: t.data || '',
    startUrl: t.startUrl || '', storyKey: t.storyKey || null,
    steps: t.steps.map(s => ({ action: s.action, expected: s.expected, hint: s.hint || '', site: s.site || null, squad: s.squad || null })),
    tags: [...new Set(String(t.title + ' ' + t.steps.map(s => s.action).join(' ')).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').split(/[^a-z0-9]+/).filter(w => w.length > 3))].slice(0, 40)
  };
  list.push(m); await setModels(list);
  return m;
}

/** Modèles les plus proches d'une demande, pour l'agent (ou toutes squads pour l'orchestrateur). */
async function relevantModels(agent, query, max = 3) {
  const list = (await getModels()).filter(m => agent.kind === 'orchestrator' || m.agentId === agent.id);
  if (!list.length) return [];
  const q = new Set(String(query || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').split(/[^a-z0-9]+/).filter(w => w.length > 3));
  return list.map((m, i) => ({ m, s: m.tags.filter(t => q.has(t)).length + i / list.length * 0.2 }))
    .sort((a, b) => b.s - a.s).slice(0, max).map(x => x.m);
}

function modelToPrompt(m) {
  return `• ${m.agentIcon || ''} ${m.agentName} — « ${m.title} » (${m.type}, ${m.priority})${m.preconditions ? '\n  Préconditions : ' + m.preconditions : ''}\n` +
    m.steps.map((s, i) => `  ${i + 1}. ${s.action} → ${s.expected}${s.site ? ' [site ' + s.site + ']' : ''}`).join('\n');
}

/** Bloc ajouté au prompt de conception : modèles de référence (style, niveau de détail, parcours réels). */
async function modelsDesignContext(agent, query) {
  const all = (await getModels()).filter(m => agent.kind === 'orchestrator' || m.agentId === agent.id);
  if (!all.length) return '';
  const best = await relevantModels(agent, query, 3);
  let out = `\n\nMODÈLES DE RÉFÉRENCE (appris par démonstration ou validés par l'équipe) — inspire-toi de leur style, de leur niveau de détail, de leurs libellés réels et de leurs données ; réutilise leurs étapes quand le parcours est le même :\n` + best.map(modelToPrompt).join('\n');
  if (agent.kind === 'orchestrator') {
    out += `\n\nBRIQUES DISPONIBLES PAR SQUAD (pour composer un E2E, réutilise ces enchaînements d'étapes) :\n` +
      all.slice(-30).map(m => `- ${m.agentName} : ${m.title} (${m.steps.length} étapes)`).join('\n');
  }
  return out;
}

function modelToCase(m, idx) {
  return { id: 'TC-' + m.id + (idx != null ? '-' + idx : ''), storyKey: m.storyKey, title: m.title, criteria: [], type: m.type || 'Nominal', priority: m.priority || 'P2',
    preconditions: m.preconditions, data: m.data, startUrl: m.startUrl, automatable: true, status: 'validated', fromModel: m.id,
    steps: m.steps.map(s => ({ ...s })) };
}

/** Compose un parcours E2E en enchaînant des modèles de plusieurs squads. */
async function composeE2E(models) {
  const { agents } = await getAgentsConfig();
  const steps = [];
  models.forEach(m => {
    const ag = agents.find(a => a.id === m.agentId) || {};
    m.steps.forEach(s => steps.push({ ...s, squad: s.squad || m.agentName, site: s.site || (ag.sites || ['front'])[0] }));
  });
  return { id: 'TC-E2E-' + Date.now().toString(36).toUpperCase().slice(-4), storyKey: null, title: 'Parcours E2E : ' + models.map(m => m.title).join(' → '),
    criteria: [], type: 'Nominal', priority: 'P1', preconditions: models.map(m => m.preconditions).filter(Boolean).join(' · '),
    data: models.map(m => m.data).filter(Boolean).join(' · '), startUrl: models[0]?.startUrl || '', automatable: true, status: 'draft', steps };
}

// ======================= Enregistrement live =======================
const rec = { active: false, tabId: null, events: [], shots: [], video: null, videoChunks: [], recorder: null, stream: null, startedAt: null };

function recSummary(ev) {
  const d = ev.el || {};
  const what = d.label || d.text || d.placeholder || d.name || d.tag || '';
  switch (ev.kind) {
    case 'page': return `📄 Page : ${ev.title || ''} — ${ev.url}`;
    case 'click': return `🖱 Clic « ${what} »`;
    case 'type': return `⌨ Saisie « ${ev.secret ? '••••' : ev.value} » dans « ${what} »`;
    case 'press': return `↵ Entrée`;
    case 'select': return `▾ Choix « ${ev.value} » dans « ${what} »`;
    case 'check': return `☑ ${ev.value ? 'Coche' : 'Décoche'} « ${what} »`;
    case 'state': return `   ↳ ${ev.h1 || ev.title}`;
    default: return ev.kind;
  }
}

async function injectRecorder(tabId) {
  try { await chrome.scripting.executeScript({ target: { tabId }, files: ['record.js'] }); } catch (_) { /* page non injectable */ }
  try { await chrome.tabs.sendMessage(tabId, { type: 'rec:start' }); } catch (_) { /* script pas encore prêt */ }
}

/** Remplace dans les saisies les valeurs des comptes connus par leurs gabarits ({{email:id}}…). */
async function maskAccounts(events) {
  const accounts = await getAccounts();
  return events.map(ev => {
    if (ev.kind !== 'type' || ev.secret) return ev;
    const acc = accounts.find(a => a.email && a.email === ev.value);
    return acc ? { ...ev, value: acc.id === 'client' ? '{{email}}' : `{{email:${acc.id}}}` } : ev;
  });
}

async function recordingToPrompt(events) {
  const { sites } = await getAgentsConfig();
  const siteOf = (url) => { try { const h = new URL(url).host; const s = sites.find(x => { try { return new URL(x.url).host === h; } catch (_) { return false; } }); return s ? s.id : null; } catch (_) { return null; } };
  const lines = events.map((ev, i) => {
    const d = ev.el || {};
    const base = `${i + 1}. [${ev.kind}]`;
    if (ev.kind === 'page' || ev.kind === 'state') return `${base} ${ev.kind === 'state' ? 'après ' + ev.after + ' → ' : ''}URL=${ev.url} · titre="${ev.title}" · h1="${ev.h1}" · texte="${(ev.text || '').slice(0, 220)}"${siteOf(ev.url) ? ' · site=' + siteOf(ev.url) : ''}`;
    return `${base} élément=${d.tag}${d.type ? ':' + d.type : ''} "${d.label || d.text || d.placeholder || d.name}" · sélecteur=${ev.locator}${ev.value !== undefined ? ' · valeur=' + JSON.stringify(ev.value) : ''}${ev.key ? ' · touche=' + ev.key : ''}`;
  });
  return `SITES CONNUS : ${sites.map(s => `${s.id} = ${s.url || '(URL non renseignée)'}`).join(' ; ')}\n\nENREGISTREMENT (${events.length} événements) :\n${lines.join('\n')}`;
}

// ======================= Vidéo =======================
const blobToBase64 = (blob) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1]); r.onerror = rej; r.readAsDataURL(blob); });

/** Extrait des images clés d'une vidéo (pour Claude, qui lit les images mais pas la vidéo). */
async function videoFrames(blob, maxFrames = 20, onProgress) {
  const url = URL.createObjectURL(blob);
  const v = document.createElement('video');
  v.src = url; v.muted = true; v.preload = 'auto';
  await new Promise((res, rej) => { v.onloadedmetadata = res; v.onerror = () => rej(new Error('Vidéo illisible par le navigateur (formats conseillés : .webm, .mp4 H.264)')); });
  if (!isFinite(v.duration)) { v.currentTime = 1e9; await new Promise(r => { v.ondurationchange = r; setTimeout(r, 1500); }); }
  const dur = isFinite(v.duration) ? v.duration : 60;
  const step = Math.max(1.5, dur / maxFrames);
  const canvas = document.createElement('canvas');
  const frames = [];
  for (let t = 0.3; t < dur && frames.length < maxFrames; t += step) {
    v.currentTime = t;
    await new Promise(r => { v.onseeked = r; setTimeout(r, 2500); });
    const w = Math.min(1100, v.videoWidth || 1100), h = Math.round(w * (v.videoHeight || 700) / (v.videoWidth || 1100));
    canvas.width = w; canvas.height = h; canvas.getContext('2d').drawImage(v, 0, 0, w, h);
    frames.push({ t, data: canvas.toDataURL('image/jpeg', 0.7).split(',')[1] });
    onProgress && onProgress(`Extraction des images clés : ${frames.length}`);
  }
  URL.revokeObjectURL(url);
  return frames;
}

const fmtT = (t) => `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(Math.floor(t % 60)).padStart(2, '0')}`;

/** Analyse une vidéo et renvoie la réponse JSON (suite de cas). */
async function analyzeVideo(blob, note, onProgress) {
  const cfg = await getLLMConfig();
  const mime = blob.type || 'video/webm';
  const { sites } = await getAgentsConfig();
  const intro = `SITES CONNUS : ${sites.map(s => `${s.id} = ${s.url || '(URL non renseignée)'}`).join(' ; ')}${note ? '\nPRÉCISIONS DU TESTEUR : ' + note : ''}`;
  if (cfg.provider === 'gemini') {
    let part;
    if (blob.size < 15 * 1024 * 1024) { onProgress && onProgress('Envoi de la vidéo à Gemini…'); part = { type: 'video', mime, data: await blobToBase64(blob) }; }
    else { const f = await geminiUploadFile(blob, mime, onProgress); part = { type: 'file', mime: f.mime, uri: f.uri }; }
    onProgress && onProgress('Gemini rédige le cas de test…');
    return parseJSON(await callLLM(await getPrompt('video'), [{ role: 'user', content: [{ type: 'text', text: intro }, part] }], { maxTokens: 8000 }));
  }
  const frames = await videoFrames(blob, 20, onProgress);
  onProgress && onProgress(`Claude analyse ${frames.length} images clés…`);
  const parts = [{ type: 'text', text: intro + `\n\nVoici ${frames.length} images clés de la vidéo, dans l'ordre chronologique :` }];
  frames.forEach(f => { parts.push({ type: 'text', text: `Image à ${fmtT(f.t)} :` }); parts.push({ type: 'image', mime: 'image/jpeg', data: f.data }); });
  return parseJSON(await callLLM(await getPrompt('video'), [{ role: 'user', content: parts }], { maxTokens: 8000 }));
}
