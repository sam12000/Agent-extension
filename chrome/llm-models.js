// 🧠 Options › Modèle d'IA : catalogue de modèles, liste À JOUR demandée au fournisseur (bouton 🔄), saisie libre de n'importe quel identifiant,
// et préréglages pour les services compatibles OpenAI (OpenRouter, Groq, xAI, DeepSeek, Together, Perplexity, Ollama, LM Studio, Azure…).
// Les clés restent celles saisies dans la page (jamais dans l'URL). La liste n'envoie aucune donnée de page.

const LLM_CATALOG = {
  anthropicModel: ['claude-sonnet-5-5', 'claude-opus-5-5', 'claude-haiku-5-5', 'claude-fable-5-2'],
  geminiModel: ['gemini-2.5-pro', 'gemini-2.5-flash', 'gemini-2.5-flash-lite', 'gemini-2.0-flash'],
  openaiModel: ['gpt-5', 'gpt-5-mini', 'gpt-5-nano', 'gpt-4.1', 'gpt-4.1-mini', 'gpt-4o', 'gpt-4o-mini', 'o3', 'o4-mini'],
  mistralModel: ['mistral-large-latest', 'mistral-medium-latest', 'mistral-small-latest', 'pixtral-large-latest', 'codestral-latest', 'ministral-8b-latest'],
  customModel: ['openai/gpt-5-mini', 'anthropic/claude-sonnet-5-5', 'google/gemini-2.5-flash', 'grok-4', 'deepseek-chat', 'llama-3.3-70b-versatile', 'llama3.2-vision'],
  execModel: ['claude-haiku-5-5', 'gemini-2.5-flash-lite', 'gpt-5-nano', 'mistral-small-latest']
};
const LLM_PRESETS = [
  ['OpenRouter (tous les modèles)', 'https://openrouter.ai/api/v1', 'bearer', 'openai/gpt-5-mini'],
  ['Groq', 'https://api.groq.com/openai/v1', 'bearer', 'llama-3.3-70b-versatile'],
  ['xAI (Grok)', 'https://api.x.ai/v1', 'bearer', 'grok-4'],
  ['DeepSeek', 'https://api.deepseek.com/v1', 'bearer', 'deepseek-chat'],
  ['Together AI', 'https://api.together.xyz/v1', 'bearer', ''],
  ['Perplexity', 'https://api.perplexity.ai', 'bearer', ''],
  ['Ollama (local)', 'http://localhost:11434/v1', 'none', 'llama3.2-vision'],
  ['LM Studio (local)', 'http://localhost:1234/v1', 'none', ''],
  ['Azure OpenAI (remplace <ressource> et <déploiement>)', 'https://<ressource>.openai.azure.com/openai/deployments/<déploiement>', 'api-key', '']
];

/** Liste les modèles disponibles auprès du fournisseur (lecture seule, aucune donnée de page). */
async function llmListModels(inputId, v) {
  const J = async (url, headers) => { const r = await fetch(url, { headers, cache: 'no-store' }); const t = await r.text(); if (!r.ok) throw new Error(`${r.status} ${t.slice(0, 160)}`); return JSON.parse(t); };
  let ids = [];
  if (inputId === 'anthropicModel') {
    if (!v.anthropicKey) throw new Error('saisis d’abord la clé Anthropic');
    ids = ((await J('https://api.anthropic.com/v1/models?limit=100', { 'x-api-key': v.anthropicKey, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' })).data || []).map(m => m.id);
  } else if (inputId === 'geminiModel') {
    if (!v.geminiKey) throw new Error('saisis d’abord la clé Gemini');
    ids = ((await J('https://generativelanguage.googleapis.com/v1beta/models?pageSize=200', { 'x-goog-api-key': v.geminiKey })).models || []).filter(m => !m.supportedGenerationMethods || m.supportedGenerationMethods.includes('generateContent')).map(m => String(m.name).replace(/^models\//, ''));
  } else if (inputId === 'openaiModel') {
    if (!v.openaiKey) throw new Error('saisis d’abord la clé OpenAI');
    ids = ((await J('https://api.openai.com/v1/models', { Authorization: 'Bearer ' + v.openaiKey })).data || []).map(m => m.id).filter(id => /^(gpt|o\d|chatgpt)/.test(id) && !/embed|tts|whisper|dall-e|audio|realtime|image|moderation|transcribe|search/.test(id));
  } else if (inputId === 'mistralModel') {
    if (!v.mistralKey) throw new Error('saisis d’abord la clé Mistral');
    ids = ((await J('https://api.mistral.ai/v1/models', { Authorization: 'Bearer ' + v.mistralKey })).data || []).map(m => m.id);
  } else {
    const base = String(v.customBaseUrl || '').replace(/\/+$/, ''); if (!base) throw new Error('renseigne d’abord l’adresse du service compatible');
    const h = v.customAuth === 'api-key' ? { 'api-key': v.customKey } : v.customAuth === 'none' ? {} : { Authorization: 'Bearer ' + v.customKey };
    const d = await J(base + '/models' + (v.customQuery ? '?' + v.customQuery : ''), h);
    ids = (d.data || d.models || (Array.isArray(d) ? d : [])).map(m => typeof m === 'string' ? m : (m.id || m.name)).filter(Boolean);
  }
  return [...new Set(ids)].sort().reverse();
}

(function llmModelsUi() {
  if (typeof document === 'undefined' || !document.getElementById('provider')) return;
  const $ = (id) => document.getElementById(id);
  const fill = (inputId, list) => {
    let dl = $('dl-' + inputId); if (!dl) { dl = document.createElement('datalist'); dl.id = 'dl-' + inputId; $(inputId).after(dl); $(inputId).setAttribute('list', dl.id); }
    dl.textContent = ''; list.forEach(m => { const o = document.createElement('option'); o.value = m; dl.appendChild(o); });
  };
  const values = () => Object.fromEntries(['anthropicKey', 'geminiKey', 'openaiKey', 'mistralKey', 'customKey', 'customBaseUrl', 'customAuth', 'customQuery'].map(k => [k, ($(k) && $(k).value || '').trim()]));
  for (const [id, base] of Object.entries(LLM_CATALOG)) {
    const input = $(id); if (!input) continue;
    fill(id, base);
    const row = document.createElement('div'); row.style.cssText = 'display:flex;gap:6px;align-items:center;margin:2px 0 6px;flex-wrap:wrap';
    const btn = document.createElement('button'); btn.type = 'button'; btn.textContent = '🔄 Liste à jour du fournisseur'; btn.style.cssText = 'width:auto;margin:0;padding:3px 10px;font-size:12px;background:#eee;color:#1d1d1d';
    const msg = document.createElement('small'); msg.textContent = 'Tu peux aussi taper n’importe quel identifiant de modèle.';
    const chips = document.createElement('div'); chips.dataset.models = id; chips.style.cssText = 'display:flex;flex-wrap:wrap;gap:4px;margin:2px 0 6px;max-height:110px;overflow:auto';
    const run = async (auto) => {
      btn.disabled = true; msg.textContent = auto ? 'Détection des modèles accessibles avec cette clé…' : 'Lecture de la liste…';
      try {
        const prov = id === 'execModel' ? ($('execProvider').value || $('provider').value) : null;
        const target = prov ? ({ anthropic: 'anthropicModel', gemini: 'geminiModel', openai: 'openaiModel', mistral: 'mistralModel', custom: 'customModel' }[prov]) : id;
        const list = await llmListModels(target, values());
        fill(id, list.length ? list : base); msg.textContent = `✔ ${list.length} modèle(s) accessible(s) avec cette clé — clique sur un modèle pour le choisir, ou tape un autre identifiant.`;
        chips.textContent = ''; list.slice(0, 60).forEach(m => { const c = document.createElement('button'); c.type = 'button'; c.textContent = m; c.title = 'Choisir ce modèle'; c.style.cssText = 'width:auto;margin:0;padding:1px 8px;font-size:11px;border-radius:99px;background:#f4f4f6;color:#1d1d1d;border:1px solid #d4d4d8;cursor:pointer'; if (m === input.value) { c.style.background = '#ede9fe'; c.style.fontWeight = '700'; } c.onclick = () => { input.value = m; input.dispatchEvent(new Event('change', { bubbles: true })); chips.querySelectorAll('button').forEach(x => { x.style.background = x === c ? '#ede9fe' : '#f4f4f6'; x.style.fontWeight = x === c ? '700' : '400'; }); }; chips.appendChild(c); });
        if (list.length > 60) { const more = document.createElement('small'); more.textContent = '… et ' + (list.length - 60) + ' autre(s) dans la liste du champ'; chips.appendChild(more); }
        if (list.length && !auto) { input.focus(); }
      } catch (e) { chips.textContent = ''; msg.textContent = (auto ? '⚠ Modèles non détectés : ' : '❌ ') + e.message + ' — la liste intégrée reste proposée.'; }
      finally { btn.disabled = false; }
    };
    btn.onclick = () => run(false);
    row.append(btn, msg); input.after(row); row.after(chips);
    // Détection AUTOMATIQUE : dès qu'une clé (ou l'adresse du service) est renseignée, la liste des modèles accessibles s'affiche
    const keyIds = id === 'execModel' ? ['anthropicKey', 'geminiKey', 'openaiKey', 'mistralKey', 'customKey', 'customBaseUrl', 'execProvider', 'provider'] : id === 'customModel' ? ['customKey', 'customBaseUrl', 'customAuth'] : [id.replace('Model', 'Key')];
    let timer = null; const sched = () => { clearTimeout(timer); timer = setTimeout(() => { const prov = id === 'execModel' ? ($('execProvider') && $('execProvider').value || $('provider').value) : null; const tgt = prov ? ({ anthropic: 'anthropicModel', gemini: 'geminiModel', openai: 'openaiModel', mistral: 'mistralModel', custom: 'customModel' }[prov]) : id; const kk = { anthropicModel: 'anthropicKey', geminiModel: 'geminiKey', openaiModel: 'openaiKey', mistralModel: 'mistralKey', customModel: 'customBaseUrl' }[tgt]; const kv = ($(kk) && $(kk).value || '').trim(); if (kv.length > (tgt === 'customModel' ? 8 : 15)) run(true); else { chips.textContent = ''; } }, 900); };
    ['change', 'input'].forEach(ev => document.addEventListener(ev, (e) => { if (e.target && keyIds.includes(e.target.id)) sched(); })); // délégué : fonctionne même si le champ est recréé
    setTimeout(sched, 1500); // clés déjà enregistrées
  }
  // Préréglages des services compatibles OpenAI
  const url = $('customBaseUrl');
  if (url) {
    const sel = document.createElement('select'); sel.id = 'customPreset';
    sel.innerHTML = '<option value="">Préréglage de service (optionnel)…</option>' + LLM_PRESETS.map((p, i) => `<option value="${i}">${p[0]}</option>`).join('');
    sel.onchange = () => { const p = LLM_PRESETS[+sel.value]; if (!p) return; url.value = p[1]; if ($('customAuth')) $('customAuth').value = p[2]; if (p[3] && $('customModel') && !$('customModel').value) $('customModel').value = p[3]; };
    const lab = document.createElement('label'); lab.setAttribute('for', 'customPreset'); lab.textContent = 'Service connu';
    url.previousElementSibling && url.previousElementSibling.tagName === 'LABEL' ? url.previousElementSibling.before(lab, sel) : url.before(lab, sel);
  }
})();
