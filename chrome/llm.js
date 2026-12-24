// Appels LLM directs depuis l'extension, texte et multimodal :
// Anthropic Claude, Google Gemini, OpenAI (ChatGPT), Mistral, ou tout service compatible OpenAI
// (Azure OpenAI, OpenRouter, Ollama, LM Studio, passerelle d'entreprise…).
// Les clés sont lues dans chrome.storage.local (page Options) et envoyées en en-tête, jamais dans l'URL.
//
// Un message peut avoir un contenu texte (string) ou une liste de parties :
//   { type: 'text', text }  |  { type: 'image', mime, data }   (data = base64 sans préfixe)
//   { type: 'video', mime, data }  (Gemini uniquement)  |  { type: 'file', mime, uri }  (fichier Gemini déjà envoyé)

const LLM_DEFAULTS = {
  provider: 'anthropic',
  anthropicModel: 'claude-sonnet-5-5',
  geminiModel: 'gemini-2.5-flash',
  openaiModel: 'gpt-5-mini',
  mistralModel: 'mistral-medium-latest',
  customBaseUrl: '',        // ex. https://openrouter.ai/api/v1 · http://localhost:11434/v1 (Ollama) · https://<ressource>.openai.azure.com/openai/deployments/<déploiement>
  customModel: '',
  customAuth: 'bearer',     // bearer (Authorization: Bearer) | api-key (Azure) | none (local)
  customQuery: '',          // ex. api-version=2024-10-21 (Azure)
  execProvider: '',         // modèle dédié à l'exécution pas à pas ('' = le même que ci-dessus)
  execModel: ''
};

const LLM_PROVIDERS = {
  anthropic: { label: 'Anthropic Claude', modelKey: 'anthropicModel', keyKey: 'anthropicKey' },
  gemini: { label: 'Google Gemini', modelKey: 'geminiModel', keyKey: 'geminiKey' },
  openai: { label: 'OpenAI (ChatGPT)', modelKey: 'openaiModel', keyKey: 'openaiKey' },
  mistral: { label: 'Mistral AI', modelKey: 'mistralModel', keyKey: 'mistralKey' },
  custom: { label: 'Compatible OpenAI', modelKey: 'customModel', keyKey: 'customKey' }
};

/** Compteur de la session (appels, durée) : affiché dans les résultats pour suivre la vitesse. */
const LLM_STATS = (globalThis.__llmStats = globalThis.__llmStats || { calls: 0, ms: 0 });
function llmModelLabel(cfg, role) {
  const c = role === 'exec' ? llmExecConfig(cfg) : cfg;
  const p = LLM_PROVIDERS[c.provider] || LLM_PROVIDERS.anthropic;
  return `${p.label} · ${c[p.modelKey] || '?'}`;
}
/** Configuration effective pour l'exécution (modèle rapide éventuel). */
function llmExecConfig(cfg) {
  if (!cfg.execProvider) return cfg;
  const p = LLM_PROVIDERS[cfg.execProvider]; if (!p) return cfg;
  return { ...cfg, provider: cfg.execProvider, [p.modelKey]: cfg.execModel || cfg[p.modelKey] };
}

/** Modèles Anthropic retirés : remplacés automatiquement par leur successeur (un réglage ancien ne coupe plus l'IA). */
const LLM_RETIRED = { 'claude-sonnet-4-5': 'claude-sonnet-5-5', 'claude-sonnet-4-0': 'claude-sonnet-5-5', 'claude-sonnet-4': 'claude-sonnet-5-5', 'claude-opus-4-1': 'claude-opus-5-5', 'claude-opus-4-0': 'claude-opus-5-5', 'claude-opus-4': 'claude-opus-5-5', 'claude-3-7-sonnet-latest': 'claude-sonnet-5-5', 'claude-3-5-sonnet-latest': 'claude-sonnet-5-5' };
const llmModernModel = (m) => { const k = String(m || '').replace(/-\d{8}$/, ''); return LLM_RETIRED[k] || m; };
async function getLLMConfig() {
  const { llm = {} } = await chrome.storage.local.get('llm');
  // Un champ effacé (chaîne vide) ne remplace pas le réglage par défaut : sinon le modèle devient vide.
  const clean = Object.fromEntries(Object.entries(llm).filter(([, v]) => v !== '' && v != null));
  const cfg = { ...LLM_DEFAULTS, ...clean };
  cfg.anthropicModel = llmModernModel(cfg.anthropicModel);
  if (cfg.execModel) cfg.execModel = llmModernModel(cfg.execModel);
  return cfg;
}

/** 🚫 Garde-fou PROD : aucune donnée de page ni capture ne part vers un fournisseur d'IA depuis un hôte de production. */
const PROD_HOSTS_DEFAULT = []; // à renseigner dans Options → Garde-fous IA (hôtes de production où l’IA est interdite)
async function llmProdGuardCfg() {
  try { const { aiGuard = {} } = await chrome.storage.local.get('aiGuard'); return { on: aiGuard.on !== false, hosts: Array.isArray(aiGuard.hosts) ? aiGuard.hosts : PROD_HOSTS_DEFAULT, runCap: Number(aiGuard.runCap) >= 0 && aiGuard.runCap !== undefined && aiGuard.runCap !== '' ? Number(aiGuard.runCap) : 200 }; }
  catch (_) { return { on: true, hosts: PROD_HOSTS_DEFAULT, runCap: 200 }; }
}
/** Hôte de production ? « a.b.fr » = hôte exact (avec ou sans www.) ; « *.b.fr » = tous ses sous-domaines. */
function llmIsProdHost(host, hosts) {
  const h = String(host || '').toLowerCase().replace(/^www\./, ''); if (!h) return false;
  return (hosts || []).some(p => { p = String(p || '').trim().toLowerCase(); if (!p) return false; if (p.startsWith('*.')) return h.endsWith(p.slice(1)); return h === p.replace(/^www\./, ''); });
}
async function llmProdHostFor(url) {
  let host = ''; try { host = new URL(url).hostname; } catch (_) { return ''; }
  const g = await llmProdGuardCfg(); if (!g.on) return '';
  let hosts = g.hosts;
  try { const envs = typeof getScopeEnvs === 'function' ? await getScopeEnvs() : []; envs.filter(e => e.url && /^(prod|prd|production)$/i.test(String(e.id) + '') || /^(prod|prd|production)$/i.test(String(e.label || ''))).forEach(e => { try { hosts = hosts.concat(new URL(e.url).hostname); } catch (_) { /* url invalide */ } }); } catch (_) { /* ignoré */ }
  return llmIsProdHost(host, hosts) ? host : '';
}
/** Adresses visées par l'appel : onglet piloté (panneau) puis, à défaut, onglet actif. */
async function llmTargetUrls() {
  const urls = [];
  try { if (typeof getTab === 'function') { const t = await getTab(); if (t && t.url) urls.push(t.url); } } catch (_) { /* ignoré */ }
  try { if (typeof runTabId !== 'undefined' && runTabId != null) { const t = await chrome.tabs.get(runTabId); if (t && t.url) urls.push(t.url); } } catch (_) { /* ignoré */ }
  if (!urls.length) { try { const [t] = await chrome.tabs.query({ active: true, lastFocusedWindow: true }); if (t && t.url) urls.push(t.url); } catch (_) { /* ignoré */ } }
  return urls;
}

/** Délais configurables (Options → Exécution), en millisecondes. */
const TIMING_DEFAULTS = { element: 10000, page: 25000, reply: 30000, llm: 90000 };
async function getTimingMs(key) {
  try {
    const { timingsCfg = {} } = await chrome.storage.local.get('timingsCfg');
    const v = Number(timingsCfg[key]);
    return v > 0 ? v : TIMING_DEFAULTS[key];
  } catch (_) { return TIMING_DEFAULTS[key]; }
}
/** Abandonne l'attente après ms (le réseau n'est pas coupé, mais l'exécution ne reste plus bloquée). */
function withTimeout(promise, ms, label) {
  let t;
  return Promise.race([promise, new Promise((_, rej) => { t = setTimeout(() => rej(new Error(`${label} n’a pas répondu en ${+(ms / 1000).toFixed(1)} s`)), ms); })])
    .finally(() => clearTimeout(t));
}

async function callLLM(system, messages, opts = {}) {
  // Profil d'usage + langue de sortie (profile.js) ; jeton ⟦SITE⟧ des prompts d'origine remplacé
  if (typeof qaPromptAdapt === 'function') { try { system = await qaPromptAdapt(system, opts); messages = await qaMessagesAdapt(messages); } catch (_) { /* profil illisible : prompt d'origine */ } }
  // Garde-fous : jamais d'IA sur un hôte de production ; plafond d'appels par exécution
  const guard = await llmProdGuardCfg();
  if (guard.on && !opts.allowProd) {
    for (const u of await llmTargetUrls()) { const h = await llmProdHostFor(u); if (h) throw new Error(`🚫 Fonctions IA désactivées sur la production (${h}) : aucune donnée de page ni capture n’est envoyée au fournisseur. Les contrôles passifs (accessibilité, cyber, exploratoire, tracking) restent disponibles. Hôtes de production : Options → Sécurité de l’IA.`); }
  }
  if (guard.runCap > 0 && LLM_STATS.calls - (LLM_STATS.runBase || 0) >= guard.runCap) throw new Error(`🛑 Plafond de ${guard.runCap} appels IA atteint pour cette exécution (coût maîtrisé). Relance l’exécution ou augmente le plafond : Options → Sécurité de l’IA.`);
  let cfg = await getLLMConfig();
  if (opts.role === 'exec') cfg = llmExecConfig(cfg);
  const t0 = Date.now();
  const dispatch = async () => {
    if (cfg.provider === 'gemini') return await callGemini(cfg, system, messages, opts);
    if (cfg.provider === 'openai') return await callOpenAICompat(cfg, { base: 'https://api.openai.com/v1', key: cfg.openaiKey, model: cfg.openaiModel, auth: 'bearer', official: true, name: 'OpenAI' }, system, messages, opts);
    if (cfg.provider === 'mistral') return await callOpenAICompat(cfg, { base: 'https://api.mistral.ai/v1', key: cfg.mistralKey, model: cfg.mistralModel, auth: 'bearer', name: 'Mistral' }, system, messages, opts);
    if (cfg.provider === 'custom') return await callOpenAICompat(cfg, { base: cfg.customBaseUrl, key: cfg.customKey, model: cfg.customModel, auth: cfg.customAuth, query: cfg.customQuery, name: 'Service compatible OpenAI' }, system, messages, opts);
    return await callAnthropic(cfg, system, messages, opts);
  };
  const ms = await getTimingMs('llm');
  try {
    return await withTimeout(dispatch(), ms, 'Le modèle IA');
  } finally { if (!opts.noStats) { LLM_STATS.calls++; LLM_STATS.ms += Date.now() - t0; } }
}
/** Début d'une exécution : repart de zéro pour le plafond d'appels et le suivi des jetons. */
function llmRunStart() { LLM_STATS.runBase = LLM_STATS.calls; LLM_STATS.runIn0 = LLM_STATS.inTok || 0; LLM_STATS.runOut0 = LLM_STATS.outTok || 0; }
function llmRunUsage() { return { calls: LLM_STATS.calls - (LLM_STATS.runBase || 0), inTok: (LLM_STATS.inTok || 0) - (LLM_STATS.runIn0 || 0), outTok: (LLM_STATS.outTok || 0) - (LLM_STATS.runOut0 || 0) }; }

/** API « chat completions » : OpenAI, Mistral, Azure OpenAI, OpenRouter, Ollama, LM Studio… */
async function callOpenAICompat(cfg, ep, system, messages, { maxTokens = 2048 } = {}) {
  if (!ep.base) throw new Error('URL du service compatible OpenAI manquante (Options → Modèle d’IA)');
  if (!ep.model) throw new Error(`Nom du modèle ${ep.name} manquant (Options → Modèle d’IA)`);
  if (ep.auth !== 'none' && !ep.key) throw new Error(`Clé API ${ep.name} manquante (Options → Modèle d’IA)`);
  const msgs = [{ role: 'system', content: system }].concat(messages.map(m => ({
    role: m.role,
    content: typeof m.content === 'string' ? m.content : toParts(m.content).map(p => {
      if (p.type === 'text') return { type: 'text', text: p.text };
      if (p.type === 'image') return { type: 'image_url', image_url: { url: `data:${p.mime || 'image/jpeg'};base64,${p.data}` } };
      throw new Error(`${ep.name} ne lit pas la vidéo directement : l’extraction d’images est utilisée automatiquement (ou passe sur Gemini).`);
    })
  })));
  const reasoning = /^(o\d|gpt-5)/i.test(ep.model);
  const body = { model: ep.model, messages: msgs };
  if (ep.official) { body.max_completion_tokens = reasoning ? Math.max(maxTokens * 4, 4000) : maxTokens; body.response_format = { type: 'json_object' }; if (reasoning) body.reasoning_effort = 'low'; }
  else body.max_tokens = maxTokens;
  if (!reasoning) body.temperature = 0.2;
  const headers = { 'content-type': 'application/json' };
  if (ep.auth === 'api-key') headers['api-key'] = ep.key; else if (ep.auth !== 'none') headers.Authorization = 'Bearer ' + ep.key;
  const url = ep.base.replace(/\/+$/, '') + '/chat/completions' + (ep.query ? '?' + ep.query.replace(/^\?/, '') : '');
  let res;
  try { res = await fetch(url, { method: 'POST', headers, body: JSON.stringify(body) }); }
  catch (e) { throw new Error(`${ep.name} injoignable (${url.split('/').slice(0, 3).join('/')}) : ${e.message}`); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`${ep.name} ${res.status} : ${data.error?.message || data.message || JSON.stringify(data).slice(0, 200)}`);
  if (data.usage) { LLM_STATS.inTok = (LLM_STATS.inTok || 0) + (data.usage.prompt_tokens || 0); LLM_STATS.outTok = (LLM_STATS.outTok || 0) + (data.usage.completion_tokens || 0); }
  if (data.choices?.[0]?.finish_reason === 'content_filter') throw new Error(`${ep.name} : réponse bloquée par le filtre du fournisseur.`);
  const c = data.choices?.[0]?.message?.content;
  return Array.isArray(c) ? c.map(x => x.text || '').join('') : (c || '');
}

const toParts = (content) => typeof content === 'string' ? [{ type: 'text', text: content }] : content;

async function callAnthropic(cfg, system, messages, { maxTokens = 2048 } = {}) {
  if (!cfg.anthropicKey) throw new Error('Clé API Anthropic manquante (Options de l’extension)');
  const msgs = messages.map(m => ({
    role: m.role,
    content: typeof m.content === 'string' ? m.content : toParts(m.content).map(p => {
      if (p.type === 'text') return { type: 'text', text: p.text };
      if (p.type === 'image') return { type: 'image', source: { type: 'base64', media_type: p.mime || 'image/jpeg', data: p.data } };
      if (p.type === 'file' && p.data) return { type: 'document', source: { type: 'base64', media_type: p.mime || 'application/pdf', data: p.data } };
      throw new Error('Claude ne lit pas la vidéo directement : utilise l’extraction d’images (automatique) ou passe sur Gemini.');
    })
  }));
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-api-key': cfg.anthropicKey,
      'anthropic-version': '2023-06-01',
      'anthropic-dangerous-direct-browser-access': 'true'
    },
    body: JSON.stringify({ model: cfg.anthropicModel, max_tokens: maxTokens, system: [{ type: 'text', text: system, cache_control: { type: 'ephemeral' } }], messages: msgs })
  });
  const data = await res.json();
  if (!res.ok) throw new Error('Anthropic ' + res.status + ' : ' + (data.error?.message || JSON.stringify(data)) + (res.status === 404 ? ` (modèle « ${cfg.anthropicModel} » introuvable ou retiré : Options → Modèle d’IA)` : ''));
  if (data.usage) { LLM_STATS.inTok = (LLM_STATS.inTok || 0) + (data.usage.input_tokens || 0) + (data.usage.cache_read_input_tokens || 0) + (data.usage.cache_creation_input_tokens || 0); LLM_STATS.outTok = (LLM_STATS.outTok || 0) + (data.usage.output_tokens || 0); }
  const out = (data.content || []).filter(c => c.type === 'text').map(c => c.text).join('');
  if (data.stop_reason === 'refusal') throw new Error('Le modèle a refusé de répondre (refus de sécurité du fournisseur). Reformule la demande ou change de modèle ; aucun verdict n’est tiré de cette réponse.');
  if (!out.trim()) throw new Error('Le modèle a renvoyé une réponse vide' + (data.stop_reason ? ` (stop_reason : ${data.stop_reason})` : '') + '.');
  return out;
}

async function callGemini(cfg, system, messages, { maxTokens = 2048 } = {}) {
  if (!cfg.geminiKey) throw new Error('Clé API Gemini manquante (Options de l’extension)');
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(cfg.geminiModel)}:generateContent`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-goog-api-key': cfg.geminiKey },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: system }] },
      contents: messages.map(m => ({
        role: m.role === 'assistant' ? 'model' : 'user',
        parts: toParts(m.content).map(p => {
          if (p.type === 'text') return { text: p.text };
          if (p.type === 'image' || p.type === 'video') return { inline_data: { mime_type: p.mime, data: p.data } };
          if (p.type === 'file' && p.uri) return { file_data: { mime_type: p.mime, file_uri: p.uri } };
          if (p.type === 'file' && p.data) return { inline_data: { mime_type: p.mime || 'application/pdf', data: p.data } };
          return { text: '' };
        })
      })),
      generationConfig: { temperature: 0.2, maxOutputTokens: maxTokens, responseMimeType: 'application/json' }
    })
  });
  const data = await res.json();
  if (!res.ok) throw new Error('Gemini ' + res.status + ' : ' + (data.error?.message || JSON.stringify(data)));
  if (data.usageMetadata) { LLM_STATS.inTok = (LLM_STATS.inTok || 0) + (data.usageMetadata.promptTokenCount || 0); LLM_STATS.outTok = (LLM_STATS.outTok || 0) + (data.usageMetadata.candidatesTokenCount || 0); }
  if (data.promptFeedback?.blockReason || data.candidates?.[0]?.finishReason === 'SAFETY') throw new Error('Gemini a refusé de répondre (filtre de sécurité du fournisseur).');
  return (data.candidates?.[0]?.content?.parts || []).map(p => p.text || '').join('');
}

/** Envoie un gros fichier (vidéo) à l'API Fichiers de Gemini et attend qu'il soit prêt. Renvoie { uri, mime }. */
async function geminiUploadFile(blob, mime, onProgress) {
  const cfg = await getLLMConfig();
  if (!cfg.geminiKey) throw new Error('Clé API Gemini manquante (Options de l’extension)');
  const start = await fetch('https://generativelanguage.googleapis.com/upload/v1beta/files', {
    method: 'POST',
    headers: {
      'x-goog-api-key': cfg.geminiKey,
      'X-Goog-Upload-Protocol': 'resumable', 'X-Goog-Upload-Command': 'start',
      'X-Goog-Upload-Header-Content-Length': String(blob.size), 'X-Goog-Upload-Header-Content-Type': mime,
      'content-type': 'application/json'
    },
    body: JSON.stringify({ file: { display_name: 'qa-agent-demo-' + Date.now() } })
  });
  const upUrl = start.headers.get('x-goog-upload-url');
  if (!start.ok || !upUrl) throw new Error('Gemini : envoi de la vidéo refusé (' + start.status + ')');
  onProgress && onProgress('Envoi de la vidéo à Gemini…');
  const up = await fetch(upUrl, { method: 'POST', headers: { 'X-Goog-Upload-Offset': '0', 'X-Goog-Upload-Command': 'upload, finalize' }, body: blob });
  const info = await up.json();
  if (!up.ok) throw new Error('Gemini : envoi échoué : ' + (info.error?.message || up.status));
  let file = info.file;
  for (let i = 0; i < 60 && file.state === 'PROCESSING'; i++) {
    onProgress && onProgress('Gemini analyse la vidéo… (' + (i * 3) + ' s)');
    await new Promise(r => setTimeout(r, 3000));
    const r = await fetch('https://generativelanguage.googleapis.com/v1beta/' + file.name, { headers: { 'x-goog-api-key': cfg.geminiKey } });
    file = await r.json();
  }
  if (file.state !== 'ACTIVE') throw new Error('Gemini : la vidéo n’a pas pu être traitée (' + file.state + ')');
  return { uri: file.uri, mime };
}

function parseJSON(text) {
  const clean = text.replace(/```(?:json)?/gi, '');
  const a = clean.indexOf('{'), b = clean.lastIndexOf('}');
  if (a < 0 || b < a) throw new Error('Réponse IA non JSON : ' + text.slice(0, 200));
  return JSON.parse(clean.slice(a, b + 1));
}
