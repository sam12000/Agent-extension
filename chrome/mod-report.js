// 📄 Rapport d'exécution et 🐞 anomalie HTML — MÊME logique que le module Accessibilité, pour tous les modules (Page, Légal, Cyber, Tracking, Performance…).
// Un « constat » commun : { source, gravite, titre, attendu, obtenu, norme, sel?, html?, preuve?, img?, replay? }.
// Le rapport (HTML autonome) a les colonnes : N° · Contrôle · Gravité · Constat (attendu / obtenu) · Critères liés · Lien vers la localisation · Preuve (en option).
// Le lien de localisation suit la même règle que l'accessibilité : ancre #id, sinon fragment de texte, sinon page + sélecteur. Aucun secret n'est exporté (anoClean).
const mrE = (s) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const MR_IMG = /^data:image\/(png|jpe?g|webp|gif);base64,[A-Za-z0-9+\/=]+$/;
const MR_COL = { Critique: '#b91c1c', Bloquante: '#b91c1c', Majeure: '#ea580c', Mineure: '#2563eb', Info: '#6b7280' };
const mrGrav = (g) => String(g || 'Mineure').replace(/\s*\(.*\)$/, '');
const mrClean = (s, n) => (typeof anoClean === 'function' ? anoClean(s, n || 1200) : String(s ?? '').slice(0, n || 1200));

function mrLocCell(url, f) {
  if (typeof a11yLocHref !== 'function') return '<span class="meta">—</span>';
  const L = a11yLocHref(url, f.sel || '', f.html || (f.preuve ? '<x>' + f.preuve + '</x>' : ''));
  return (L.href ? `<a href="${mrE(L.href)}" target="_blank" rel="noopener">🔗 Ouvrir à l’endroit du constat</a><div class="meta">${mrE(L.label)}</div>` : `<span class="meta">${mrE(L.label)}</span>`) + (f.sel ? `<div class="meta"><code>${mrE(f.sel)}</code></div>` : '');
}
function mrProofCell(f) { const p = f.img || (f.loc && f.loc.img), b = f.imgBefore; const bef = typeof b === 'string' && MR_IMG.test(b) ? `<div class="meta">Avant</div><img src="${mrE(b)}" alt="Avant : capture de la page avant le constat" style="max-width:260px;border:1px solid #ddd;border-radius:6px;margin-bottom:4px"><div class="meta">Après</div>` : ''; return typeof p === 'string' && MR_IMG.test(p) ? `${bef}<img src="${mrE(p)}" alt="Preuve : capture du constat, élément entouré en rouge" style="max-width:260px;border:1px solid #ddd;border-radius:6px">${(f.crops || []).filter(c => c && MR_IMG.test(c.img || '')).map(c => `<div class="meta">🔍 ${mrE(c.label)}</div><img src="${mrE(c.img)}" alt="Zoom ${mrE(c.label)}" style="max-width:260px;border:1px solid #ddd;border-radius:6px">`).join('')}${f.proofMeta ? `<div class="meta">${mrE(f.proofMeta)}</div>` : ''}` : '<span class="meta">—</span>'; }

/** Rapport d'exécution HTML autonome. ctx : { module, title, url, rule, date, env }. */
function modReportHtml(ctx, list) {
  if (ctx && ctx.respAnalysis && typeof respReportHtml === 'function') return respReportHtml(ctx.title, ctx.respAnalysis, ctx.url);
  const c = ctx || {}, url = c.url || '', n = (list || []).length, hasProof = (list || []).some(f => f.img || f.imgBefore || (f.loc && f.loc.img));
  const by = {}; (list || []).forEach(f => { const g = mrGrav(f.gravite); by[g] = (by[g] || 0) + 1; });
  const rows = (list || []).map((f, i) => `<tr><td>${i + 1}</td><td>${mrE(f.source || c.module || '')}</td><td style="color:${MR_COL[mrGrav(f.gravite)] || '#111'};font-weight:700">${mrE(mrGrav(f.gravite))}</td>
    <td><b>${mrE(mrClean(f.titre, 300))}</b><div><span class="k">Attendu</span> ${mrE(mrClean(f.attendu))}</div><div><span class="k">Obtenu</span> ${mrE(mrClean(f.obtenu))}</div>${(f.details && f.details.length) ? `<ul style="margin:4px 0 0 16px;padding:0;font-size:12px">${f.details.filter(Boolean).map(x => `<li>${mrE(mrClean(x, 400))}</li>`).join('')}</ul>` : ''}${f.repro ? `<div class="meta" style="white-space:pre-line;margin-top:4px"><b>Reproduire :</b>\n${mrE(f.repro)}</div>` : ''}</td>
    <td>${mrE(f.norme || '—')}</td><td>${mrLocCell(url, f)}</td>${hasProof ? `<td>${mrProofCell(f)}</td>` : ''}</tr>`).join('');
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>${mrE(c.title || 'Rapport d’exécution')}</title><style>
body{font:14px system-ui,sans-serif;margin:24px;color:#111}h1{font-size:20px}table{border-collapse:collapse;width:100%}th,td{border:1px solid #d4d4d8;padding:6px 8px;vertical-align:top;text-align:left}th{background:#f4f4f5}
.meta{color:#6b7280;font-size:12px}.k{display:inline-block;min-width:54px;color:#6b7280;font-size:12px}code{background:#f4f4f5;padding:0 3px;border-radius:3px;font-size:12px}.ok{color:#15803d;font-weight:700}.ko{color:#b91c1c;font-weight:700}</style></head><body>
<h1>${mrE(c.title || 'Rapport d’exécution')}</h1>
<p class="meta">${mrE(c.module || '')} · page : ${mrE(url)} · ${mrE(c.date || new Date().toLocaleString((self.qaLoc ? self.qaLoc() : 'fr-FR')))}${c.rule ? ' · règle : ' + mrE(c.rule) : ''}${c.env ? ' · ' + mrE(c.env) : ''}</p>
<p>${n ? `<span class="ko">${n} constat(s)</span> — ${Object.entries(by).map(([g, k]) => mrE(g) + ' : ' + k).join(' · ')}` : '<span class="ok">Aucun constat : tous les contrôles choisis sont conformes.</span>'}</p>
${(c.summary && c.summary.length) ? `<h2 style="font-size:16px">Synthèse des contrôles exécutés</h2><table><thead><tr><th>Contrôle</th><th>Résultat</th><th>Détail</th></tr></thead><tbody>${c.summary.map(r => `<tr><td>${mrE(r[0])}</td><td>${mrE(r[1])}</td><td>${mrE(r[2] || '')}</td></tr>`).join('')}</tbody></table>` : ''}
${(c.resp && typeof respTableHtml === 'function') ? `<h2 style="font-size:16px">📱 Responsive — dimensions testées</h2><p class="meta">${c.resp.rows.length} dimension(s) · mode : ${c.resp.mode === 'emulation' ? 'émulation d’appareil (largeurs exactes)' : 'redimensionnement de fenêtre'}</p>${respTableHtml(c.resp)}` : ''}
${n ? `<table><thead><tr><th>N°</th><th>Contrôle</th><th>Gravité</th><th>Constat</th><th>Critères liés</th><th>Lien vers la localisation</th>${hasProof ? '<th>Preuve</th>' : ''}</tr></thead><tbody>${rows}</tbody></table>` : ''}
<p class="meta">Analyse passive : aucune donnée n’a été modifiée sur le site. Les mots de passe et jetons sont masqués.</p></body></html>`;
}

/** Anomalie (format anomaly-html.js) d'un constat. */
function modAnomalyOf(ctx, f, i) {
  const c = ctx || {}, loc = typeof a11yLocHref === 'function' ? a11yLocHref(c.url, f.sel || '', f.html || '') : { href: '' };
  const img = f.img || (f.loc && f.loc.img);
  return { titre: `[${c.module || f.source}] ${f.titre}`, module: c.module || f.source || '', type: 'Contrôle de page', gravite: mrGrav(f.gravite) + ' (à qualifier)', url: c.url || '',
    attendu: f.attendu || '', obtenu: f.obtenu || '',
    repro: f.repro || `1. Ouvrir ${c.url || 'la page'}\n2. Contrôle « ${f.source || c.module} »${c.rule ? ' — règle « ' + c.rule + ' »' : ''}${f.sel ? '\n3. Repérer l’élément : ' + f.sel : ''}`,
    preuves: [...(f.details || []), f.norme ? 'Critères liés : ' + f.norme : '', loc.href ? 'Lien vers la localisation : ' + loc.href : '', f.proofMeta || '', f.sel ? 'Sélecteur : ' + f.sel : ''].filter(Boolean),
    screenshot: typeof img === 'string' && MR_IMG.test(img) ? img : null, captures: (f.crops || []).filter(c => c && typeof c.img === 'string' && MR_IMG.test(c.img)).slice(0, 5).map(c => ({ label: String(c.label || '').slice(0, 120), img: c.img })), screenshotBefore: typeof f.imgBefore === 'string' && MR_IMG.test(f.imgBefore) ? f.imgBefore : null, etape: i + 1, env: { date: new Date().toLocaleString((self.qaLoc ? self.qaLoc() : 'fr-FR')), navigateur: 'Chrome', url: c.url || '' } };
}

/** Capture la preuve (élément entouré en rouge) des constats qui ont un sélecteur : même mécanisme que l'accessibilité. */
async function modCaptureProofs(tab, list, max) {
  if (typeof a11yProofShot !== 'function' || !tab) return 0; let n = 0, pageShot = null;
  for (const f of list) {
    if (n >= (max || 12)) break; if (f.img) continue;
    if (!f.sel) { // constat sans élément précis : capture de la page entière visible (une seule, partagée par ces constats)
      if (pageShot === null) { pageShot = ''; try { try { await chrome.tabs.update(tab.id, { active: true }); } catch (_) { /* déjà actif */ } await new Promise(r => setTimeout(r, 300)); const [act] = await chrome.tabs.query({ active: true, windowId: tab.windowId }); if (act && act.id === tab.id && !/^(chrome-extension|moz-extension|chrome|about|edge):/.test(act.url || '')) pageShot = await chrome.tabs.captureVisibleTab(tab.windowId, { format: 'jpeg', quality: 70 }); } catch (_) { pageShot = ''; } await new Promise(r => setTimeout(r, 520)); }
      if (pageShot) { f.img = pageShot; f.proofMeta = f.proofMeta || 'Capture de la page au moment du contrôle (constat sans élément précis).'; }
      continue;
    }
    const p = await a11yProofShot(tab, f.sel, n + 1, { focus: /clavier|focus/i.test(`${f.source || ''} ${f.titre || ''}`) }).catch(() => null);
    if (p && p.img) { f.img = p.img; if (p.imgBefore) f.imgBefore = p.imgBefore; if (typeof a11yProofMetaTxt === 'function') { const au = { proofMeta: { [f.sel]: p.meta } }; f.proofMeta = a11yProofMetaTxt(au, f.sel) + (p.focused ? ' · focus clavier appliqué' : ''); } n++; await new Promise(r => setTimeout(r, 520)); }
  }
  return n;
}

/** Barre d'actions « 📄 Rapport d'exécution HTML » + « ⬇ Anomalie HTML » (+ case preuve si des constats ont un sélecteur) à ajouter dans `host`.
 *  get : () => ({ ctx, list, tab }) — évalué au clic, donc toujours à jour. */
function modReportBar(host, get) {
  if (!host || !host.appendChild || host.querySelector('[data-mr]')) return;
  const wrap = document.createElement('span'); wrap.dataset.mr = '1'; wrap.style.cssText = 'display:inline-flex;gap:6px;flex-wrap:wrap;align-items:center';
  const first = get(); const canProof = (first.list || []).length > 0 && first.tab;
  wrap.innerHTML = `<button type="button" data-mr="rep">📄 Rapport d’exécution (HTML)</button><button type="button" data-mr="tab" title="Tableau d’exécution : confirmer, localiser, rejouer, valider et déclarer le bug de chaque constat">📋 Tableau d’exécution</button>${canProof ? '<label style="font-weight:400;font-size:12px;display:inline-flex;gap:4px;align-items:center"><input type="checkbox" data-mr="proof" style="width:auto" checked> 📸 Preuve avant / après par constat</label>' : ''}`;
  host.appendChild(wrap);
  const dl = (text, name) => (typeof anoDownload === 'function' ? anoDownload(text, name) : null);
  const slug = (c) => (typeof anoSlug === 'function' ? anoSlug(c.title || c.module) : 'rapport');
  const prep = async () => { const g = get(); const pr = wrap.querySelector('[data-mr=proof]'); if (pr && pr.checked && g.tab) await modCaptureProofs(g.tab, g.list); return g; };
  wrap.querySelector('[data-mr=tab]').onclick = async (e) => { const b = e.currentTarget; b.disabled = true; try { const g = await prep(); if (!(g.list || []).length) { b.textContent = '✅ Aucun constat'; return; } let tab = g.tab; if (!tab && typeof getTab === 'function') { try { tab = await getTab(); } catch (_) { /* onglet inconnu */ } } if (typeof modRecapCard === 'function') modRecapCard({ title: '📋 Tableau d’exécution — ' + (g.ctx.module || ''), ctx: g.ctx, list: g.list, tab, replay: g.ctx.replay || null }); } catch (er) { b.textContent = '⚠ ' + String(er.message || er).slice(0, 40); } finally { setTimeout(() => { b.disabled = false; }, 1200); } };
  wrap.querySelector('[data-mr=rep]').onclick = async (e) => { const b = e.currentTarget; b.disabled = true; try { const g = await prep(); dl(modReportHtml(g.ctx, g.list), 'rapport-execution-' + slug(g.ctx) + '.html'); } catch (er) { b.textContent = '⚠ ' + String(er.message || er).slice(0, 40); } finally { setTimeout(() => { b.disabled = false; }, 1000); } };
  if (typeof anomalyHtmlButton === 'function') anomalyHtmlButton(wrap, async () => { const g = await prep(); const l = g.list.filter(f => f.state !== 'no'); return l.length ? l.map((f, i) => modAnomalyOf(g.ctx, f, i)) : null; }, { title: first.ctx.title }, '⬇ Anomalies HTML');
}
