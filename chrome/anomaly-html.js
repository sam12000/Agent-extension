// 🐞 Anomalie en HTML : fiche autonome (un seul fichier, captures incluses) pour chaque exécution ou contrôle en échec,
// utilisable depuis tous les modules (exécution d'un cas, campagne, constat de pas, récapitulatif, exploration, Smoke, E2E…).
// Aucune écriture dans Jira ni ailleurs : le fichier est téléchargé, la testeuse le joint elle-même à son ticket.
const anoEsc = (s) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const anoSlug = (s) => String(s || 'anomalie').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'anomalie';
const anoSecret = /(password|mot de passe|mdp|passwd|token|api[_ -]?key|secret)\s*[:=]\s*\S{6,}|\bsk-[A-Za-z0-9_-]{20,}/ig;
const anoClean = (s, n = 4000) => String(s ?? '').replace(anoSecret, '$1: [masqué]').slice(0, n);

/** Normalise une anomalie issue de n'importe quel module. Champs reconnus : titre, id, module, type, gravite, us, etape, url, attendu, obtenu, repro, preconditions, preuves[], screenshot, tentatives[], env. */
function anoNormalize(x, defaults) {
  const a = { ...(defaults || {}), ...(x || {}) };
  return {
    id: String(a.id || ''), titre: anoClean(a.titre || a.title || 'Résultat non conforme', 300), module: String(a.module || ''), type: String(a.type || 'Fonctionnelle'),
    gravite: String(a.gravite || 'Majeure (à qualifier)'), us: String(a.us || ''), etape: a.etape ?? '', url: String(a.url || ''),
    attendu: anoClean(a.attendu), obtenu: anoClean(a.obtenu), repro: anoClean(a.repro, 8000), preconditions: anoClean(a.preconditions, 1500),
    preuves: (Array.isArray(a.preuves) ? a.preuves : []).slice(0, 30).map(p => anoClean(p, 600)),
    tentatives: (Array.isArray(a.tentatives) ? a.tentatives : []).slice(0, 5).map(p => anoClean(p, 400)),
    screenshot: typeof a.screenshot === 'string' && /^data:image\/(png|jpe?g|webp|gif);base64,[A-Za-z0-9+\/=]+$/.test(a.screenshot) ? a.screenshot : null,
    screenshotBefore: typeof a.screenshotBefore === 'string' && /^data:image\/(png|jpe?g|webp|gif);base64,[A-Za-z0-9+\/=]+$/.test(a.screenshotBefore) ? a.screenshotBefore : null,
    captures: (Array.isArray(a.captures) ? a.captures : []).filter(c => c && typeof c.img === 'string' && /^data:image\/(png|jpe?g|webp|gif);base64,[A-Za-z0-9+\/=]+$/.test(c.img)).slice(0, 5).map(c => ({ label: anoClean(c.label || '', 120), img: c.img })),
    env: a.env && typeof a.env === 'object' ? a.env : null
  };
}

/** Fiche HTML autonome d'une anomalie. `ctx` : { title, source }. */
function anomalyFicheHtml(x, ctx) {
  const a = anoNormalize(x, ctx && ctx.defaults), E = anoEsc, c = ctx || {};
  const when = new Date().toLocaleString((self.qaLoc ? self.qaLoc() : 'fr-FR'));
  const kv = (k, v) => v === '' || v == null ? '' : `<tr><th>${E(k)}</th><td>${v}</td></tr>`;
  const env = a.env ? [a.env.navigateur, a.env.os, a.env.resolution].filter(Boolean).join(' · ') : (() => { try { return navigator.userAgent.replace(/^Mozilla\/5.0 /, '').slice(0, 120); } catch (_) { return ''; } })();
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>${E((a.id ? a.id + ' — ' : '') + a.titre)}</title>
<style>body{font:14px system-ui,Segoe UI,Arial,sans-serif;margin:24px auto;max-width:960px;color:#1f2937;padding:0 12px}h1{font-size:20px;margin:0 0 4px}h2{font-size:15px;margin:18px 0 6px;border-bottom:1px solid #e5e7eb;padding-bottom:3px}
table{border-collapse:collapse;width:100%}th,td{border-bottom:1px solid #e5e7eb;padding:5px 7px;text-align:left;vertical-align:top}th{width:170px;color:#555}pre{white-space:pre-wrap;background:#f8fafc;border:1px solid #e5e7eb;border-radius:6px;padding:8px;margin:4px 0}
.bad{border-left:4px solid #dc2626;background:#fef2f2;padding:8px 10px;border-radius:4px}.good{border-left:4px solid #16a34a;background:#f0fdf4;padding:8px 10px;border-radius:4px}img{max-width:100%;border:1px solid #cbd5e1;border-radius:6px}.mut{color:#6b7280;font-size:12px}</style></head><body>
<h1>🐞 ${E((a.id ? a.id + ' — ' : '') + a.titre)}</h1><div class="mut">Fiche d’anomalie générée par QA007 le ${E(when)}${c.source ? ' · ' + E(c.source) : ''}</div>
<h2>Synthèse</h2><table>${kv('Gravité', E(a.gravite))}${kv('Type', E(a.type))}${kv('Module', E(a.module || c.module || ''))}${kv('Exécution / cas', E(c.title || ''))}${kv('US / ticket', E(a.us))}${kv('Étape', E(a.etape))}${kv('Page', a.url ? (/^https?:\/\//.test(a.url) ? `<a href="${E(a.url)}">${E(a.url)}</a>` : E(a.url)) : '')}${kv('Environnement', E(env))}${kv('Statut', 'Ouverte — à déclarer dans l’outil de suivi')}</table>
${a.preconditions ? `<h2>Préconditions</h2><pre>${E(a.preconditions)}</pre>` : ''}
${a.repro ? `<h2>Étapes pour reproduire</h2><pre>${E(a.repro)}</pre>` : ''}
<h2>Résultat attendu</h2><div class="good">${E(a.attendu || 'Non précisé')}</div>
<h2>Résultat obtenu (non conforme)</h2><div class="bad">${E(a.obtenu || 'Non conforme')}</div>
${a.tentatives.length ? `<h2>Tentatives</h2><ol>${a.tentatives.map(t => `<li>${E(t)}</li>`).join('')}</ol>` : ''}
${a.preuves.length ? `<h2>Preuves</h2><ul>${a.preuves.map(p => `<li>${E(p)}</li>`).join('')}</ul>` : ''}
${a.screenshotBefore && a.screenshot ? `<h2>Preuve avant / après</h2><div style="display:flex;gap:12px;flex-wrap:wrap"><figure style="margin:0;flex:1 1 320px"><figcaption><b>Avant</b></figcaption><img src="${anoEsc(a.screenshotBefore)}" alt="Capture avant l’action ou le contrôle" style="max-width:100%"></figure><figure style="margin:0;flex:1 1 320px"><figcaption><b>Après</b></figcaption><img src="${anoEsc(a.screenshot)}" alt="Capture après l’action ou le contrôle (constat)" style="max-width:100%"></figure></div>` : a.screenshot ? `<h2>Capture</h2><img src="${anoEsc(a.screenshot)}" alt="Capture de la page au moment de l’échec">` : ''}
${a.captures.length ? `<h2>Zooms sur les éléments en défaut</h2><div style="display:flex;gap:12px;flex-wrap:wrap">${a.captures.map(c => `<figure style="margin:0"><figcaption>${E(c.label)}</figcaption><img src="${anoEsc(c.img)}" alt="Zoom ${E(c.label)}" style="max-width:420px"></figure>`).join('')}</div>` : ''}
<p class="mut">Aucun mot de passe ni jeton n’est inclus. Ce fichier n’a rien écrit dans Jira.</p></body></html>`;
}

function anoDownload(text, name) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/html;charset=utf-8' }));
  const l = document.createElement('a'); l.href = url; l.download = name; document.body.appendChild(l); l.click(); l.remove(); setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/** Télécharge la fiche HTML d'une anomalie. */
function anomalyHtmlDownload(x, ctx) {
  const a = anoNormalize(x, ctx && ctx.defaults);
  anoDownload(anomalyFicheHtml(x, ctx), 'anomalie-' + anoSlug((a.id ? a.id + '-' : '') + a.titre) + '.html');
}
/** Plusieurs anomalies d'une même exécution : une seule page, une fiche par anomalie. */
function anomaliesFichesHtml(list, ctx) {
  const items = (list || []).filter(Boolean);
  const body = items.map(x => { const h = anomalyFicheHtml(x, ctx); return h.slice(h.indexOf('<body>') + 6, h.lastIndexOf('</body>')); }).join('<hr style="margin:28px 0;border:0;border-top:2px solid #cbd5e1">');
  const first = anomalyFicheHtml(items[0] || {}, ctx);
  return first.slice(0, first.indexOf('<body>') + 6).replace(/<title>[\s\S]*?<\/title>/, `<title>${anoEsc((ctx && ctx.title) || 'Anomalies')} — ${items.length} anomalie(s)</title>`) + body + '</body></html>';
}

/** Ajoute un bouton « ⬇ Anomalie HTML » dans `host` (élément ou conteneur .acts). `get` : anomalie, ou fonction (async) qui la fournit au clic. */
function anomalyHtmlButton(host, get, ctx, label) {
  if (!host || !host.appendChild) return null;
  const b = document.createElement('button'); b.type = 'button'; b.dataset.a = 'anohtml';
  b.textContent = label || '⬇ Anomalie HTML'; b.title = 'Fiche d’anomalie autonome (capture et preuves incluses), à joindre à ton ticket';
  b.onclick = async () => {
    b.disabled = true;
    try { const x = typeof get === 'function' ? await get() : get; if (!x) { b.textContent = '⚠ Rien à exporter'; return; } if (Array.isArray(x)) anoDownload(anomaliesFichesHtml(x, ctx), 'anomalies-' + anoSlug((ctx && ctx.title) || 'execution') + '.html'); else anomalyHtmlDownload(x, ctx); b.textContent = '✔ Fiche téléchargée'; }
    catch (e) { b.textContent = '⚠ ' + String(e.message || e).slice(0, 40); }
    finally { setTimeout(() => { b.disabled = false; }, 1200); }
  };
  host.appendChild(b); return b;
}
