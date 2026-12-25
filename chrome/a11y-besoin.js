// 🧠 Accessibilité : mode « compréhension du besoin » (comme l’Explorateur). La testeuse décrit ce qu'elle veut vérifier (texte libre, pièces jointes,
// bloc ciblé) ; l'IA dit ce qu'elle a compris, ce qui manque, l'attendu ; la testeuse corrige ou applique. L'audit n'est lancé que par « Valider et lancer ».
const A11Y_BESOIN_SYSTEM = `Tu es expert accessibilité numérique (WCAG 2.2, RGAA 4.1) dans l'outil QA Agent. Une testeuse décrit en français ce qu'elle veut vérifier sur une page ou un bloc de page.
Réponds UNIQUEMENT en JSON : {"comprehension":"2 à 4 phrases : ce que tu as compris","besoin":"le besoin en une phrase","criteres":["clés parmi la liste fournie"],"consigne_libre":"critère précis non couvert par les clés (une phrase, vide sinon)","manque":["information absente qu'il faudrait"],"hypotheses":["…"],"attendu":"résultat attendu observable en une phrase"}
RÈGLES : n'invente ni sélecteur, ni valeur, ni exigence absente de ce qu'elle écrit, de ses pièces jointes ou du bloc fourni ; ce qui manque va dans "manque". Choisis les clés de critères strictement utiles au besoin. Si elle corrige ta compréhension, renvoie une version corrigée. Tu ne lances rien : elle valide ensuite l'audit elle-même.`;
function a11yBesoinMount(card, tab, q) {
  const fs = document.createElement('fieldset'); fs.setAttribute('style', 'border:1px solid var(--bd);border-radius:8px;padding:6px 10px;margin:8px 0'); fs.dataset.besoin = "1";
  fs.innerHTML = `<legend><b>🧠 Décrire mon besoin</b> <span class="meta">(facultatif : l’outil me comprend, puis je valide)</span></legend>
    <textarea data-bs="txt" rows="3" style="width:100%" placeholder="Ex. : sur le bandeau fidélité du panier, vérifier que le texte et le lien sont lisibles (contraste) et utilisables au clavier"></textarea>
    <div class="acts"><button data-bs="go">🧠 Comprendre mon besoin</button><button data-bs="att" title="Joindre un ticket, une capture, un PDF, un Word… (analysés par le modèle après confirmation)">📎 Joindre</button><input type="file" data-bs="file" multiple hidden><span class="meta" data-bs="tray"></span></div>
    <div data-bs="out"></div>`;
  const first = card.querySelector('fieldset'); first.after(fs);
  const b = (k) => fs.querySelector(`[data-bs=${k}]`); let atts = [], msgs = [], last = null;
  b('att').onclick = () => b('file').click();
  b('file').onchange = async () => { for (const f of [...b('file').files].slice(0, 6)) { try { atts.push(await wolfReadFile(f)); } catch (e) { b('out').innerHTML = '<div class="meta" style="color:#b91c1c">⚠ ' + esc(e.message) + '</div>'; } } b('file').value = ''; b('tray').textContent = atts.map(a => '📎 ' + a.name).join(' · '); };
  const crit = () => Object.entries(A11Y_CRITERIA).map(([k, v]) => `${k} = ${v.l.replace(/^\S+\s/, '')}`).join('\n');
  async function understand(text) {
    try { card.dispatchEvent(new CustomEvent('a11y:text', { detail: text + atts.map(x => '\n' + (x.text || '')).join('') })); } catch (_) { /* recherche de page facultative */ }
    const focus = (typeof card.__scopeSel === 'function' ? card.__scopeSel() : q('focus').value.trim()); let shot = null, bloc = '';
    if (focus) { const p = await a11yBlockProbe(tab.id, focus, true).catch(() => ({ found: false })); bloc = p.found ? `\nBLOC CIBLÉ : ${focus} (${p.count} élément(s))\nTexte visible : ${p.text}\nHTML : ${p.html}` : `\nBLOC CIBLÉ : ${focus} — introuvable dans la page.`; }
    const sendAtts = atts.length ? `\n${atts.map(a => '• ' + a.name + ' (' + a.kind + ')').join('\n')}` : '';
    if (sendAtts && !(await panelConfirm('Ces pièces jointes seront envoyées au modèle configuré pour être analysées :' + sendAtts + '\n\nNe joins aucun mot de passe ni donnée personnelle réelle.', { ok: 'Envoyer', cancel: 'Annuler' }))) return null;
    msgs.push({ role: 'user', text: text + atts.filter(a => a.text).map(a => `\n\n[PIÈCE JOINTE — ${a.name}]\n${a.text}`).join(''), parts: atts.filter(a => a.part).map(a => a.part) }); atts = []; b('tray').textContent = '';
    const raw = await callLLM(A11Y_BESOIN_SYSTEM + `\n\nPAGE : ${tab.url || '(page du site non encore choisie)'}\nCLÉS DE CRITÈRES POSSIBLES :\n${crit()}${bloc}`, msgs.map((m, i) => ({ role: m.role, content: m.role === 'user' && i === msgs.length - 1 && m.parts && m.parts.length ? [{ type: 'text', text: m.text }, ...m.parts] : m.text })), { maxTokens: 1500 });
    const j = parseJSON(raw); msgs.push({ role: 'assistant', text: JSON.stringify(j).slice(0, 1500), parts: [] }); return j;
  }
  let applying = false, scopeAtValid = null;
  const setState = (st) => { if (card.dataset.besoinState === st) return; card.dataset.besoinState = st; const bd = b('badge'); if (bd) bd.innerHTML = st === 'ok' ? '<b style="color:#15803d">✅ validée</b>' : '<b style="color:#b91c1c">⚠ à valider (nouvelle ou modifiée)</b>'; card.dispatchEvent(new Event('a11y:state')); };
  // Toute modification après validation (besoin réécrit, critères, attendu, portée) demande une nouvelle validation
  const stale = () => { if (applying || !last) return; if (card.dataset.besoinState === 'ok') setState('stale'); };
  b('txt').addEventListener('input', () => { if (last) setState('stale'); });
  card.addEventListener('input', (ev) => { if (ev.target.closest && ev.target.closest('[data-bs-edit]')) setState('stale'); else if (card.dataset.besoinState === 'ok' && ev.target === q('focus')) stale(); });
  card.addEventListener('change', (ev) => { if (ev.target.closest && ev.target.closest('[data-bs-edit]')) setState('stale'); else if (card.dataset.besoinState === 'ok' && (ev.target.matches('[data-sc]') || ev.target.matches('[data-accr]') || ev.target === q('critFree'))) stale(); });
  function show(j) {
    last = j; const keys = (Array.isArray(j.criteres) ? j.criteres : []).filter(k => A11Y_CRITERIA[k]), arr = (x) => (Array.isArray(x) ? x : []).map(String);
    const sc = typeof card.__scopeSel === 'function' ? card.__scopeSel() : '';
    b('out').innerHTML = `<div data-bs-edit style="margin-top:6px;padding:6px;border:1px solid #7c3aed;border-radius:8px"><b>🧠 Voilà ce que j’ai compris</b> <span data-bs="badge"></span><p style="margin:4px 0">${esc(j.comprehension || j.besoin || '')}</p>
      <div class="meta">🎯 Portée prise en compte : ${sc ? 'bloc <code>' + esc(sc) + '</code>' : '<b>page entière</b>'} <span style="opacity:.8">(change-la dans « Portée du diagnostic » ; la compréhension sera à revalider)</span></div>
      ${arr(j.manque).length ? `<div style="color:#a16207"><b>⚠ Il me manque :</b> ${arr(j.manque).map(esc).join(' ; ')}</div>` : ''}${arr(j.hypotheses).length ? `<div class="meta">Hypothèses : ${arr(j.hypotheses).map(esc).join(' ; ')}</div>` : ''}
      <div style="margin-top:4px"><b>Critères retenus</b> <span class="meta">(modifiables)</span></div>
      <div style="line-height:1.8">${Object.entries(A11Y_CRITERIA).map(([k, c]) => `<label style="display:inline-flex;gap:4px;align-items:center;font-weight:400;margin-right:10px"><input type="checkbox" data-bsk="${k}" ${keys.includes(k) ? 'checked' : ''} style="width:auto"> ${esc(c.l)}</label>`).join('')}</div>
      <label>Critère précis <span class="meta">(modifiable)</span><input data-bs="free" value="${esc(j.consigne_libre || '')}"></label>
      <label>✅ Attendu proposé <span class="meta">(modifiable)</span><textarea data-bs="attendu" rows="2" style="width:100%">${esc(j.attendu || '')}</textarea></label>
      <div class="meta">Corrige directement ci-dessus, ou écris ta correction dans la zone de description puis « 🔄 Comprendre à nouveau ». Tout changement demande de valider à nouveau.</div>
      <div class="acts"><button class="primary" data-bs="apply">✅ Valider cette compréhension</button><button data-bs="again">🔄 Comprendre à nouveau</button></div></div>`;
    card.dataset.besoinState = ''; setState('stale');
    b('out').querySelector('[data-bs=again]').onclick = () => b('go').click();
    b('out').querySelector('[data-bs=apply]').onclick = () => {
      applying = true;
      const ks = [...b('out').querySelectorAll('[data-bsk]')].filter(c => c.checked).map(c => c.dataset.bsk), free = b('out').querySelector('[data-bs=free]').value.trim(), att = b('out').querySelector('[data-bs=attendu]').value.trim();
      card.querySelectorAll('[data-accr]').forEach(c => { c.checked = ks.includes(c.dataset.accr); });
      q('critFree').value = free; q('proof').checked = true; q('ptable').checked = true;
      card.dispatchEvent(new Event('change', { bubbles: true }));
      if (att) { q('expected').value = att.slice(0, 600); q('expected').dataset.edited = '1'; q('expok').checked = false; q('expbox').hidden = false; }
      scopeAtValid = card.__scopeSel ? card.__scopeSel() : ''; applying = false; setState('ok');
      q('msg').textContent = '✔ Compréhension validée et appliquée (critères, attendu, preuves). Relis l’attendu, coche « J’ai relu l’attendu », puis lance.';
    };
  }
  b('go').onclick = async (ev) => { const bt = ev.currentTarget, t = b('txt').value.trim(); if (!t && !atts.length) { b('out').innerHTML = '<div class="meta">Décris ton besoin ou joins un document.</div>'; return; } bt.disabled = true; b('out').innerHTML = '<div class="meta">🧠 Je réfléchis…</div>';
    try { const j = await understand(t || 'Analyse les pièces jointes.'); if (j) show(j); else b('out').innerHTML = ''; } catch (e) { b('out').innerHTML = '<div class="meta" style="color:#b91c1c">❌ ' + esc(e.message) + '</div>'; } finally { bt.disabled = false; } };
  return fs;
}
