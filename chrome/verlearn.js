// 🧠 Versions › Apprentissage (alimentation) — comme la comparaison de profondeur, mais pour nourrir la compréhension du site :
// l'arborescence lue (rubriques et pages, profondeur 1 ou 2) est enregistrée comme « repérage » lu ensuite par l'agent ;
// on peut relire le site plus tard et comparer à ce qui a été appris (nouvelles rubriques, rubriques disparues, pages en écart).
// Saisie / import manuel, liste et suppression des repérages : même base que le reste de l'apprentissage (knowledge.js).

/** Texte d'architecture lisible par l'agent à partir d'une arborescence vtCrawl. */
function vlTreeText(t) {
  let out = `Site : ${t.host}${t.scope && t.scope !== '/' ? ' (à partir de ' + t.scope + ')' : ''}\nRelevé le ${new Date(t.at).toLocaleString((self.qaLoc ? self.qaLoc() : 'fr-FR'))} · profondeur ${t.depth} · ${t.pages} adresse(s) trouvée(s)${t.truncated ? ' (lecture limitée : d’autres pages existent)' : ''}\n`;
  Object.keys(t.groups).sort().forEach(k => {
    const pages = t.groups[k];
    out += `\nRubrique ${k} — ${pages.length} page(s)\n` + pages.slice(0, 15).map(p => '- ' + p).join('\n') + (pages.length > 15 ? `\n- … et ${pages.length - 15} autre(s)` : '') + '\n';
  });
  return out.slice(0, 14000);
}
function vlName(t) { return `Architecture ${t.host} (profondeur ${t.depth})`; }
async function vlStored(name) { return (await listKnowledge()).find(x => x.kind === 'reperage' && x.name === name && x.tree); }

function vlMount(card) {
  const q = (k) => card.querySelector(`[data-vl=${k}]`); if (!q('go')) return;
  getTab().then(t => { if (t && /^https?:/.test(t.url || '') && !q('a').value) q('a').value = new URL(t.url).origin + '/'; }).catch(() => {});
  if (typeof renderSiteMapBox === 'function') renderSiteMapBox(q('box'));
  const log = (m) => { q('log').textContent = m; };
  const read = async () => {
    const ua = q('a').value.trim(); if (!ua) throw new Error('Indique l’adresse du site à relever.');
    const depth = +q('depth').value, max = Math.max(10, Math.min(1000, +q('max').value || VT_MAX_DEFAULT));
    log('🌳 Lecture du site…'); return vtCrawl(ua, depth, max, (m) => log(m));
  };
  card.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-vl]'); if (!b || b.tagName !== 'BUTTON') return;
    const k = b.dataset.vl; b.disabled = true; q('out').innerHTML = '';
    try {
      if (k === 'go') {
        const t = await read(); const name = vlName(t); const had = await vlStored(name);
        await addSiteMap(name, vlTreeText(t), '🔀 Versions › Apprentissage', { tree: t });
        log(`✔ Apprentissage ${had ? 'mis à jour' : 'alimenté'} : ${Object.keys(t.groups).length} rubrique(s), ${t.pages} page(s) — « ${name} ». L’agent le lira à la prochaine conception ou exécution.`);
        if (typeof renderSiteMapBox === 'function') renderSiteMapBox(q('box'));
      } else if (k === 'cmp') {
        const t = await read(); const old = await vlStored(vlName(t));
        if (!old) { log('⚠ Rien d’appris pour ce site à cette profondeur : lance d’abord « 🧠 Relever et alimenter ».'); return; }
        const c = vtCompare(old.tree, t);
        const col = (s) => VT_COL[s] || '#444';
        q('out').innerHTML = `<div style="margin-top:6px"><b>${c.ko ? '⚠ ' + c.ko + ' rubrique(s) différente(s) de ce qui a été appris' : '✅ Le site correspond à l’apprentissage'}</b> <span class="meta">· appris le ${esc(new Date(old.tree.at).toLocaleString((self.qaLoc ? self.qaLoc() : 'fr-FR')))}</span></div>
          <table class="ihm" style="font-size:12px;width:100%"><thead><tr><th>Rubrique</th><th>Appris</th><th>Actuel</th><th>Écart</th><th>Statut</th></tr></thead><tbody>${c.rows.map(r => `<tr><td><code>${esc(r.k)}</code>${r.onlyA.length || r.onlyB.length ? `<details><summary class="meta" style="cursor:pointer">pages différentes</summary>${r.onlyA.length ? '<div class="meta">Plus sur le site : ' + r.onlyA.map(esc).join(', ') + '</div>' : ''}${r.onlyB.length ? '<div class="meta">Nouvelles : ' + r.onlyB.map(esc).join(', ') + '</div>' : ''}</details>` : ''}</td><td>${r.na}</td><td>${r.nb}</td><td>${r.d > 0 ? '+' : ''}${r.d}</td><td style="color:${col(r.statut)}">${esc(r.statut)}</td></tr>`).join('')}</tbody></table>
          <div class="meta">Pour mettre l’apprentissage à jour avec l’état actuel : « 🧠 Relever et alimenter ».</div>`;
        log(`✔ Comparaison faite : ${c.rows.length} rubrique(s), ${c.ko} différente(s).`);
      }
    } catch (err) { log('❌ ' + err.message); }
    finally { b.disabled = false; }
  });
}
