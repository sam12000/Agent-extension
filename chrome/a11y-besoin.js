// 🧠 Accessibilité : mode « compréhension du besoin » (comme le Loup). La testeuse décrit ce qu'elle veut vérifier (texte libre, pièces jointes,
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
    const focus = q('focus').value.trim(); let shot = null, bloc = '';
    if (focus) { const p = await a11yBlockProbe(tab.id, focus, true).catch(() => ({ found: false })); bloc = p.found ? `\nBLOC CIBLÉ : ${focus} (${p.count} élément(s))\nTexte visible : ${p.text}\nHTML : ${p.html}` : `\nBLOC CIBLÉ : ${focus} — introuvable dans la page.`; }
    const sendAtts = atts.length ? `\n${atts.map(a => '• ' + a.name + ' (' + a.kind + ')').join('\n')}` : '';
    if (sendAtts && !(await panelConfirm('Ces pièces jointes seront envoyées au modèle configuré pour être analysées :' + sendAtts + '\n\nNe joins aucun mot de passe ni donnée personnelle réelle.', { ok: 'Envoyer', cancel: 'Annuler' }))) return null;
    msgs.push({ role: 'user', text: text + atts.filter(a => a.text).map(a => `\n\n[PIÈCE JOINTE — ${a.name}]\n${a.text}`).join(''), parts: atts.filter(a => a.part).map(a => a.part) }); atts = []; b('tray').textContent = '';
    const raw = await callLLM(A11Y_BESOIN_SYSTEM + `\n\nPAGE : ${tab.url}\nCLÉS DE CRITÈRES POSSIBLES :\n${crit()}${bloc}`, msgs.map((m, i) => ({ role: m.role, content: m.role === 'user' && i === msgs.length - 1 && m.parts && m.parts.length ? [{ type: 'text', text: m.text }, ...m.parts] : m.text })), { maxTokens: 1500 });
    const j = parseJSON(raw); msgs.push({ role: 'assistant', text: JSON.stringify(j).slice(0, 1500), parts: [] }); return j;
  }
  function show(j) {
    last = j; const keys = (Array.isArray(j.criteres) ? j.criteres : []).filter(k => A11Y_CRITERIA[k]), arr = (x) => (Array.isArray(x) ? x : []).map(String);
    b('out').innerHTML = `<div style="margin-top:6px;padding:6px;border:1px solid #7c3aed;border-radius:8px"><b>🧠 Voilà ce que j’ai compris</b><p style="margin:4px 0">${esc(j.comprehension || j.besoin || '')}</p>
      ${keys.length ? `<div><b>Critères retenus :</b> ${keys.map(k => esc(A11Y_CRITERIA[k].l)).join(' ; ')}</div>` : ''}${j.consigne_libre ? `<div><b>Critère précis :</b> ${esc(j.consigne_libre)}</div>` : ''}
      ${arr(j.manque).length ? `<div style="color:#a16207"><b>⚠ Il me manque :</b> ${arr(j.manque).map(esc).join(' ; ')}</div>` : ''}${arr(j.hypotheses).length ? `<div class="meta">Hypothèses : ${arr(j.hypotheses).map(esc).join(' ; ')}</div>` : ''}
      <div><b>✅ Attendu proposé :</b> ${esc(j.attendu || '')}</div>
      <div class="meta">Pas d’accord ? Écris ta correction dans la zone ci-dessus puis « 🧠 Comprendre mon besoin » à nouveau.</div>
      <div class="acts"><button class="primary" data-bs="apply">✅ Appliquer à l’audit</button></div></div>`;
    b('out').querySelector('[data-bs=apply]').onclick = () => {
      card.querySelectorAll('[data-accr]').forEach(c => { c.checked = keys.includes(c.dataset.accr); });
      q('critFree').value = String(j.consigne_libre || '').trim(); q('proof').checked = true; q('ptable').checked = true;
      card.dispatchEvent(new Event('change', { bubbles: true }));
      if (j.attendu) { q('expected').value = String(j.attendu).slice(0, 600); q('expected').dataset.edited = '1'; q('expok').checked = false; q('expbox').hidden = false; }
      q('msg').textContent = '✔ Besoin appliqué (critères, attendu, preuves). Relis l’attendu, coche « J’ai relu l’attendu », puis lance.';
    };
  }
  b('go').onclick = async (ev) => { const bt = ev.currentTarget, t = b('txt').value.trim(); if (!t && !atts.length) { b('out').innerHTML = '<div class="meta">Décris ton besoin ou joins un document.</div>'; return; } bt.disabled = true; b('out').innerHTML = '<div class="meta">🧠 Je réfléchis…</div>';
    try { const j = await understand(t || 'Analyse les pièces jointes.'); if (j) show(j); else b('out').innerHTML = ''; } catch (e) { b('out').innerHTML = '<div class="meta" style="color:#b91c1c">❌ ' + esc(e.message) + '</div>'; } finally { bt.disabled = false; } };
  return fs;
}
