// Rapport de résultats téléchargeable, pensé pour la création MANUELLE des anomalies dans Jira.
// Aucune écriture dans Jira : l'utilisateur copie chaque fiche (bouton « Copier pour Jira ») ou s'appuie sur le CSV.

const IMPACT_GRAVITE = { critical: 'Majeure', serious: 'Majeure', moderate: 'Mineure', minor: 'Mineure' };

// ---- Colonne « Preuve » : capture d'écran de CHAQUE étape dans le détail de chaque cas (clic = agrandir) ----
const PROOF_CSS = '.thumb{width:200px;max-width:100%;cursor:zoom-in;border:1px solid #e3e3e6;border-radius:4px;margin:0;display:block}.thumb.zoom{position:fixed;inset:0;margin:auto;width:auto;max-width:96vw;max-height:96vh;z-index:99;cursor:zoom-out;box-shadow:0 0 0 100vmax rgba(0,0,0,.72);background:#fff}.proof small{display:block;color:#6b6b6b}';
const PROOF_JS = "document.addEventListener('click',function(ev){var i=ev.target.closest('img.thumb');if(i)i.classList.toggle('zoom');});";
const proofCell = (s, e) => `<td class="proof">${s.stateStep ? `<div class="mut"><b>Changement d’état</b> — ${s.stateChanged ? '✔ constaté' : '⚠ aucun changement détecté'}<br>Avant : ${(s.stateBefore || []).length ? e(s.stateBefore.join(' | ')) : '<i>état non lu</i>'}<br>Après : ${(s.stateAfter || []).length ? e(s.stateAfter.join(' | ')) : '<i>état non lu</i>'}</div>${s.shotBefore ? `<small>Avant</small><img class="thumb" src="${s.shotBefore}" alt="Capture avant l’étape">` : '<small>Avant : pas de capture</small>'}${s.screenshot ? '<small>Après</small>' : ''}` : ''}${!s.stateStep && s.shotBefore && s.screenshot ? `<small>Avant</small><img class="thumb" src="${s.shotBefore}" alt="Capture avant l’étape" title="Cliquer pour agrandir"><small>Après</small>` : ''}${s.screenshot ? `<img class="thumb" src="${s.screenshot}" alt="Capture de l’étape" title="Cliquer pour agrandir">${s.proofAt ? '<small>' + e(new Date(s.proofAt).toLocaleTimeString((self.qaLoc ? self.qaLoc() : 'fr-FR'))) + '</small>' : ''}` : '<span class="mut">pas de capture</span>'}</td>`;
const hasStepData = (r) => r.steps.some(s => s.data);

function reportEnv(r) {
  const ua = navigator.userAgent;
  const m = ua.match(/Chrome\/([\d.]+)/);
  return {
    url: r.startUrl,
    date: new Date(r.startedAt).toLocaleString((self.qaLoc ? self.qaLoc() : 'fr-FR')),
    navigateur: m ? 'Chrome ' + m[1] : ua,
    os: navigator.userAgentData?.platform || navigator.platform || '',
    resolution: r.viewport || '',
    compte: r.testAccount || '(compte de test)'
  };
}

const ACTION_FR = (a) => {
  switch (a.type) {
    case 'click': return `Cliquer sur ${a.desc ? '« ' + (a.desc.label || a.desc.text || a.desc.tag) + ' »' : (a.locator || 'l’élément')}`;
    case 'type': return `Saisir « ${/\{\{password\}\}/.test(a.template || '') ? '<mot de passe du compte de test>' : (a.template || '').replace('{{email}}', '<e-mail du compte de test>')} »${a.enter ? ' puis Entrée' : ''}`;
    case 'select': return `Choisir « ${a.value} »`;
    case 'press_key': return `Appuyer sur ${a.key || 'Entrée'}`;
    case 'navigate': return `Aller sur ${a.url}`;
    case 'scroll': return `Faire défiler vers le ${a.direction === 'up' ? 'haut' : 'bas'}`;
    case 'a11y_audit': return `Lancer un audit d’accessibilité axe-core (${a.level || 'wcag2aa'})`;
    default: return null; // assert / wait : non reproduits dans les étapes
  }
};

/** Construit la liste des anomalies à créer à partir d'une exécution. */
function buildAnomalies(r) {
  const env = reportEnv(r);
  const us = r.plan.jiraKey ? `${r.plan.jiraKey}${r.plan.jiraSummary ? ' — ' + r.plan.jiraSummary : ''}` : '';
  const anos = [];
  const a11yAnos = new Map();
  const a11yBuildAno = (v, a, pageUrl, prev) => {
    const wc = (v.tags || []).filter(t => /^wcag/.test(t)).join(', ') || v.id;
    return {
      type: 'Accessibilité',
      titre: `[QA][A11Y] ${v.help} (${v.id}, ${v.count} localisation${v.count > 1 ? 's' : ''})`,
      us, gravite: IMPACT_GRAVITE[v.impact] + ' (à qualifier)',
      preconditions: r.plan.preconditions || '',
      repro: prev ? prev.repro : curRepro + `\n→ Audit axe-core ${a.a11y.level || a.level || 'WCAG AA'}${a.auto ? ' (automatique à l’arrivée sur la page)' : ''} sur ${pageUrl}`,
      attendu: `Conformité WCAG (${wc}) : 0 occurrence`,
      obtenu: `${v.count} localisation(s) en échec pour ce type de bug (constats identiques fusionnés). Ex. :\n` + v.nodes.slice(0, 5).map(n => `- ${n.target} : ${n.html}`).join('\n') + (v.count > 5 ? `\n- … et ${v.count - 5} autre(s)` : ''),
      url: pageUrl,
      preuves: [`Règle axe-core : ${v.id} — ${v.helpUrl}`, ...v.nodes.slice(0, 5).map(n => `Élément en échec : ${n.target} — ${String(n.html || '').slice(0, 300)}`)],
      screenshot: prev ? prev.screenshot : (a.a11y.screenshot || curShot || null),
      etape: prev ? prev.etape : curStep + 1,
      env
    };
  };
  let curStep = 0, curRepro = '', curShot = null;
  r.steps.forEach((s, i) => {
    curStep = i; curShot = s.screenshot || null;
    // Étapes de reproduction = étapes du plan jusqu'à celle-ci (détail des actions pour l'étape en cours)
    const repro = r.steps.slice(0, i).map((p, k) => `${k + 1}. ${p.siteLabel ? '[' + p.siteLabel + '] ' : ''}${p.action}`);
    const detail = s.actions.filter(a => a.ok !== false).map(ACTION_FR).filter(Boolean);
    repro.push(`${i + 1}. ${s.siteLabel ? '[' + s.siteLabel + '] ' : ''}${s.action}` + (detail.length ? '\n' + detail.map(d => '   - ' + d).join('\n') : ''));
    curRepro = repro.join('\n');
    const lastUrl = [...s.actions].reverse().find(a => a.url)?.url || env.url;
    const techErrors = s.actions.filter(a => a.ok === false).map(a => `${a.type} : ${a.error}`);

    if (s.status === 'fail' && !s.figmaOnly) {
      anos.push({
        type: 'Fonctionnelle',
        titre: `[QA] ${s.action.replace(/\.$/, '')} — ${(s.reason || 'résultat non conforme').slice(0, 90)}`,
        us, gravite: i === 0 ? 'Bloquante (à qualifier)' : 'Majeure (à qualifier)',
        preconditions: r.plan.preconditions || '',
        repro: repro.join('\n'),
        attendu: s.expected,
        obtenu: s.reason || 'Non conforme',
        url: lastUrl,
        preuves: techErrors,
        screenshot: s.screenshot || null,
        etape: i + 1,
        env
      });
    }
    // Accessibilité : une fiche par TYPE de bug et par page (constats répétés fusionnés, avec le nombre de localisations)
    s.actions.filter(a => a.a11y).forEach(a => {
      const rank = { critical: 4, serious: 3, moderate: 2, minor: 1 }; const min = rank[a.a11y.impactMin || 'serious'] || 3;
      const pageUrl = a.a11y.url || lastUrl;
      a.a11y.violations.filter(v => (rank[v.impact] || 0) >= min).forEach(v => {
        const key = (typeof a11yPageKey === 'function' ? a11yPageKey(pageUrl) : String(pageUrl || '').split(/[?#]/)[0]) + '|' + v.id;
        const known = a11yAnos.get(key);
        if (known) { // même page, même type : on fusionne les localisations dans la fiche existante
          const merged = typeof a11yMergeViolations === 'function' ? a11yMergeViolations([known.__v, v]) : [{ ...known.__v, count: (known.__v.count || 1) + (v.count || 1), nodes: [...(known.__v.nodes || []), ...(v.nodes || [])] }];
          known.__v = merged[0];
          Object.assign(known.ano, a11yBuildAno(known.__v, a, pageUrl, known.ano));
          return;
        }
        const ano = a11yBuildAno(v, a, pageUrl, null);
        a11yAnos.set(key, { ano, __v: v });
        anos.push(ano);
      });
    });
  });
  // Conformité à la maquette Figma : wording + écarts visuels
  r.steps.forEach((s, i) => {
    const fc = s.figmaCheck; if (!fc) return;
    const repro = r.steps.slice(0, i + 1).map((p, k) => `${k + 1}. ${p.siteLabel ? '[' + p.siteLabel + '] ' : ''}${p.action}`).join('\n');
    const base = { us, preconditions: r.plan.preconditions || '', repro, url: (s.screen && s.screen.url) || env.url, screenshot: s.screenshot || null, etape: i + 1, env };
    const bad = fc.wording.items.filter(x => ['casse/ponctuation', 'proche', 'absent'].includes(x.status));
    if (bad.length) anos.push({ ...base, type: 'Wording',
      titre: `[QA][WORDING] Écran « ${fc.ref.name} » — ${bad.length} libellé(s) différent(s) de la maquette`,
      gravite: fc.wording.score < 70 ? 'Majeure (à qualifier)' : 'Mineure (à qualifier)',
      attendu: 'Libellés de la maquette Figma :\n' + bad.map(x => `- « ${x.figma} »`).join('\n'),
      obtenu: bad.map(x => `- « ${x.figma} » → ${x.status === 'absent' ? 'absent de la page' : `« ${x.page || '?'} » (${x.status})`}`).join('\n'),
      preuves: [`Maquette : ${fc.ref.url}`, `Score wording : ${fc.wording.score} %`] });
    const ec = (fc.visual && fc.visual.ecarts) || [];
    ec.filter(x => /bloquant|majeur/i.test(x.gravite)).forEach(x => anos.push({ ...base, type: 'IHM',
      titre: `[QA][IHM] « ${fc.ref.name} » — ${String(x.description || x.type).slice(0, 90)}`,
      gravite: (/bloquant/i.test(x.gravite) ? 'Bloquante' : 'Majeure') + ' (à qualifier)',
      attendu: x.maquette || 'Conforme à la maquette Figma', obtenu: x.page || x.description || '', preuves: [`Maquette : ${fc.ref.url}`, `Type d'écart : ${x.type}`] }));
    const minors = ec.filter(x => !/bloquant|majeur/i.test(x.gravite));
    if (minors.length) anos.push({ ...base, type: 'IHM', titre: `[QA][IHM] « ${fc.ref.name} » — ${minors.length} écart(s) mineur(s) de mise en forme`, gravite: 'Mineure (à qualifier)',
      attendu: 'Conforme à la maquette Figma', obtenu: minors.map(x => `- ${x.type} : ${x.description}`).join('\n'), preuves: [`Maquette : ${fc.ref.url}`] });
  });
  // Vision globale E2E : incohérences majeures du parcours
  ((r.coherence && r.coherence.incoherences) || []).filter(x => /bloquant|majeur/i.test(x.gravite)).forEach(x => {
    const n = (x.ecrans || [])[0]; const st = n ? r.steps[n - 1] : null;
    anos.push({ type: 'Cohérence parcours', titre: `[QA][E2E] ${String(x.description).slice(0, 100)}`, us,
      gravite: (/bloquant/i.test(x.gravite) ? 'Bloquante' : 'Majeure') + ' (à qualifier)', preconditions: r.plan.preconditions || '',
      repro: r.steps.map((p, k) => `${k + 1}. ${p.siteLabel ? '[' + p.siteLabel + '] ' : ''}${p.action}`).join('\n'),
      attendu: x.recommandation || 'Parcours cohérent de bout en bout', obtenu: `${x.description}\nÉcrans concernés : ${(x.ecrans || []).join(', ')}`,
      url: (st && st.screen && st.screen.url) || env.url, preuves: [`Type : ${x.type}`], screenshot: st ? st.screenshot || null : null, etape: n || null, env });
  });
  if (r.error && !anos.length) {
    anos.push({ type: 'Technique', titre: `[QA] Exécution interrompue — ${r.error.slice(0, 90)}`, us, gravite: 'À qualifier', preconditions: r.plan.preconditions || '',
      repro: r.steps.map((s, k) => `${k + 1}. ${s.action}`).join('\n'), attendu: 'Exécution complète du cas de test', obtenu: r.error, url: env.url, preuves: [], screenshot: null, etape: null, env });
  }
  return anos.map((a, k) => { const st = a.etape ? r.steps[a.etape - 1] : null; return { id: 'ANO-' + String(k + 1).padStart(2, '0'), ...(st && st.shotBefore && st.shotBefore !== a.screenshot ? { screenshotBefore: st.shotBefore } : {}), ...a }; });
}

/** Texte prêt à coller dans la description d'un ticket Jira (le nouvel éditeur Jira interprète le Markdown collé). */
function anomalyText(a) {
  return [
    `Résumé : ${a.titre}`, '',
    a.us ? `**US / ticket lié :** ${a.us}` : null,
    `**Type :** ${a.type}  **Gravité suggérée :** ${a.gravite}`, '',
    '**Environnement**',
    `- URL : ${a.url}`, `- Date : ${a.env.date}`, `- Navigateur : ${a.env.navigateur} (${a.env.os})${a.env.resolution ? ' ' + a.env.resolution : ''}`, `- Compte : ${a.env.compte}`, '',
    a.preconditions ? `**Préconditions :** ${a.preconditions}\n` : null,
    '**Étapes de reproduction**', a.repro, '',
    '**Résultat attendu**', a.attendu, '',
    '**Résultat obtenu**', a.obtenu, '',
    a.preuves.length ? '**Éléments techniques**\n' + a.preuves.map(p => '- ' + p).join('\n') + '\n' : null,
    a.screenshot ? '_Capture d’écran : voir pièce jointe (rapport HTML QA007)._' : null,
    '_Détecté par QA007 (exécution automatisée), à confirmer manuellement._'
  ].filter(x => x !== null).join('\n');
}

/** CSV (séparateur « ; », UTF-8 avec BOM) : une ligne par anomalie, ouvrable dans Excel. */
function anomaliesCsv(r) {
  const anos = buildAnomalies(r);
  const cols = ['ID', 'Type', 'Résumé', 'US liée', 'Gravité suggérée', 'Préconditions', 'Étapes de reproduction', 'Résultat attendu', 'Résultat obtenu', 'URL', 'Date', 'Navigateur', 'Éléments techniques'];
  const q = (v) => '"' + String(v ?? '').replace(/"/g, '""') + '"';
  const rows = anos.map(a => [a.id, a.type, a.titre, a.us, a.gravite, a.preconditions, a.repro, a.attendu, a.obtenu, a.url, a.env.date, a.env.navigateur, a.preuves.join(' | ')].map(q).join(';'));
  if (!rows.length) rows.push(q('Aucune anomalie') + ';'.repeat(cols.length - 1));
  return '﻿' + cols.map(q).join(';') + '\r\n' + rows.join('\r\n') + '\r\n';
}

/** Markdown : synthèse + toutes les fiches. */
function anomaliesMarkdown(r) {
  const anos = buildAnomalies(r);
  const env = reportEnv(r);
  const L = [`# Résultats de test — ${r.plan.title}`, '',
    `**Verdict : ${r.verdict}** — ${r.steps.filter(s => s.status === 'pass').length}/${r.steps.length} étapes OK — ${anos.length} anomalie(s) à créer`, '',
    `- Environnement : ${env.url}`, `- Date : ${env.date}`, `- Navigateur : ${env.navigateur}`, r.plan.jiraKey ? `- US : ${r.plan.jiraKey}${r.plan.jiraSummary ? ' — ' + r.plan.jiraSummary : ''}` : null, '',
    '## Déroulé', '', '| # | Étape | Attendu | Statut | Constat |', '|---|---|---|---|---|',
    ...r.steps.map((s, i) => `| ${i + 1} | ${s.action.replace(/\|/g, '/')} | ${s.expected.replace(/\|/g, '/')} | ${(s.status || '').toUpperCase()} | ${(s.reason || '').replace(/\|/g, '/').replace(/\n/g, ' ')} |`)
  ].filter(x => x !== null);
  if (r.plan.knownBugs && r.plan.knownBugs.length) L.push('', '## Anomalies déjà connues dans Jira (vérifier les doublons)', ...r.plan.knownBugs.map(b => '- ' + b));
  anos.forEach(a => L.push('', '---', '', `## ${a.id} — ${a.titre}`, '', anomalyText(a).split('\n').slice(2).join('\n')));
  return L.join('\n') + '\n';
}

/** Rapport HTML autonome (captures intégrées, boutons « Copier pour Jira », imprimable en PDF). */
function anomaliesHtml(r) {
  const anos = buildAnomalies(r);
  const env = reportEnv(r);
  const e = (s) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const passed = r.steps.filter(s => s.status === 'pass').length;
  const badge = (st) => ({ pass: '<span class="b ok">PASS</span>', fail: '<span class="b ko">FAIL</span>', blocked: '<span class="b bl">BLOQUÉE</span>', skipped: '<span class="b bl">IGNORÉE</span>' }[st] || `<span class="b bl">${e(st)}</span>`);
  const texts = anos.map(anomalyText);
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Résultats — ${e(r.plan.title)}</title>
<style>
:root{--red:#e31e24;--ink:#1d1d1d;--mut:#6b6b6b;--bd:#e3e3e6;--bg:#f6f6f7}
*{box-sizing:border-box}body{margin:0;font:14px/1.5 system-ui,-apple-system,Segoe UI,sans-serif;color:var(--ink);background:var(--bg)}
main{max-width:1000px;margin:0 auto;padding:24px 16px}
h1{font-size:22px;margin:0 0 4px}h2{font-size:17px;margin:28px 0 10px}
.card{background:#fff;border:1px solid var(--bd);border-radius:10px;padding:16px;margin:12px 0}
.kpi{display:flex;gap:12px;flex-wrap:wrap}.kpi div{background:#fff;border:1px solid var(--bd);border-radius:10px;padding:10px 14px;min-width:140px}
.kpi b{display:block;font-size:20px}.mut{color:var(--mut)}
table{width:100%;border-collapse:collapse;background:#fff}th,td{border:1px solid var(--bd);padding:6px 8px;text-align:left;vertical-align:top;font-size:13px}th{background:#fafafa}
.b{display:inline-block;padding:1px 8px;border-radius:10px;font-size:11px;font-weight:700;color:#fff}.ok{background:#15803d}.ko{background:var(--red)}.bl{background:#9ca3af}
.ano h3{margin:0 0 6px;font-size:15px}.ano dl{display:grid;grid-template-columns:170px 1fr;gap:4px 12px;margin:10px 0}.ano dt{color:var(--mut)}.ano dd{margin:0;white-space:pre-wrap}
.ano img{max-width:100%;border:1px solid var(--bd);border-radius:6px;margin-top:8px}
button{background:var(--red);color:#fff;border:0;border-radius:6px;padding:6px 12px;font-weight:600;cursor:pointer}button.sec{background:#fff;color:var(--ink);border:1px solid var(--bd)}
.tools{display:flex;gap:8px;flex-wrap:wrap;margin-top:8px}
${SB_CSS}
${PROOF_CSS}
@media print{body{background:#fff}.tools,button{display:none}.ano{break-inside:avoid}}
@media (max-width:600px){.ano dl{grid-template-columns:1fr}}
</style></head><body><main>
<h1>${e(r.plan.title)}</h1>
<div class="mut">${e(env.date)} · ${e(env.url)} · ${e(env.navigateur)}${r.plan.jiraKey ? ' · US ' + e(r.plan.jiraKey) + (r.plan.jiraSummary ? ' — ' + e(r.plan.jiraSummary) : '') : ''}</div>
<div class="kpi" style="margin-top:14px"><div><span class="mut">Verdict</span><b style="color:${r.verdict === 'PASS' ? '#15803d' : 'var(--red)'}">${e(r.verdict)}</b></div><div><span class="mut">Étapes OK</span><b>${passed} / ${r.steps.length}</b></div><div><span class="mut">Anomalies à créer</span><b>${anos.length}</b></div></div>
${r.plan.knownBugs && r.plan.knownBugs.length ? `<div class="card"><b>Anomalies déjà connues dans Jira</b> <span class="mut">(vérifier les doublons avant création)</span><ul>${r.plan.knownBugs.map(b => `<li>${e(b)}</li>`).join('')}</ul></div>` : ''}
<h2>Déroulé du test</h2>
<table><tr><th>#</th><th>Étape</th>${hasStepData(r) ? '<th>Données</th>' : ''}<th>Attendu</th><th>Statut</th><th>Constat</th><th>Preuve (capture)</th></tr>
${r.steps.map((s, i) => `<tr><td>${i + 1}</td><td>${e(s.action)}</td>${hasStepData(r) ? `<td>${e(s.data || '')}</td>` : ''}<td>${e(s.expected)}</td><td>${badge(s.status)}</td><td>${e(s.reason || '')}</td>${proofCell(s, e)}</tr>`).join('')}</table>
${storyboardHtml(r, e)}
<h2>Fiches anomalies (${anos.length})</h2>
${anos.length ? '' : '<div class="card">Aucune anomalie détectée.</div>'}
${anos.map((a, k) => `<section class="card ano"><h3>${e(a.id)} — ${e(a.titre)}</h3>
<div class="mut"><span>${e(a.type)}</span><span> · Gravité suggérée : </span><span>${e(a.gravite)}</span>${a.etape ? '<span> · Étape ' + a.etape + '</span>' : ''}</div>
<dl>${a.us ? `<dt>US / ticket lié</dt><dd>${e(a.us)}</dd>` : ''}<dt>URL</dt><dd>${e(a.url)}</dd>${a.preconditions ? `<dt>Préconditions</dt><dd>${e(a.preconditions)}</dd>` : ''}
<dt>Étapes de reproduction</dt><dd>${e(a.repro)}</dd><dt>Résultat attendu</dt><dd>${e(a.attendu)}</dd><dt>Résultat obtenu</dt><dd>${e(a.obtenu)}</dd>
${a.preuves.length ? `<dt>Éléments techniques</dt><dd>${e(a.preuves.join('\n'))}</dd>` : ''}</dl>
${a.screenshotBefore ? `<div class="mut">Avant</div><img alt="Capture de la page avant l'étape ${a.etape}" src="${a.screenshotBefore}"><div class="mut">Après</div>` : ''}${a.screenshot ? `<img alt="Capture de la page au moment de l'étape ${a.etape}" src="${a.screenshot}">` : ''}
<div class="tools"><button data-copy="${k}">📋 Copier pour Jira</button>${a.screenshot ? `<button class="sec" data-img="${k}">⬇ Capture (.jpg)</button>` : ''}</div></section>`).join('')}
<p class="mut" style="margin-top:24px">Rapport généré par QA007 — aucune donnée n'a été écrite dans Jira. Imprimable en PDF (Ctrl+P).</p>
</main>
<script>
const TEXTS=${JSON.stringify(texts).replace(/</g, '\\u003c')};
const IMGS=${JSON.stringify(anos.map(a => a.screenshot || null))};
document.addEventListener('click',async(ev)=>{const b=ev.target.closest('button');if(!b)return;
 if(b.dataset.copy!==undefined){try{await navigator.clipboard.writeText(TEXTS[+b.dataset.copy]);b.textContent='✔ Copié';}catch(_){const t=document.createElement('textarea');t.value=TEXTS[+b.dataset.copy];document.body.appendChild(t);t.select();document.execCommand('copy');t.remove();b.textContent='✔ Copié';}setTimeout(()=>b.textContent='📋 Copier pour Jira',1800);}
 if(b.dataset.img!==undefined){const a=document.createElement('a');a.href=IMGS[+b.dataset.img];a.download='ANO-'+String(+b.dataset.img+1).padStart(2,'0')+'.jpg';a.click();}
});
${PROOF_JS}</script></body></html>`;
}

// ======================= Vision globale : storyboard + cohérence =======================
const SB_CSS = `.sbgrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:10px;margin-top:8px}
.sb{background:#fff;border:1px solid var(--bd);border-radius:10px;padding:10px;break-inside:avoid}.sb h4{margin:0 0 4px;font-size:13px}
.sb .imgs{display:flex;gap:6px}.sb figure{flex:1;margin:0}.sb img{width:100%;border:1px solid var(--bd);border-radius:4px;margin:0}.sb figcaption{font-size:11px;color:var(--mut)}
.fig{font-size:12px;margin-top:6px;padding:6px;border-radius:6px;background:#faf5ff}.fig.ko{background:#fff1f2}.arrow{font-size:18px;color:var(--mut);text-align:center}
.co li{margin:3px 0}`;

function hasStoryboard(r) {
  const sites = new Set(r.steps.map(s => s.siteLabel || s.site).filter(Boolean));
  return !!r.coherence || r.steps.some(s => s.figmaCheck) || sites.size > 1 || new Set(r.steps.map(s => s.squad).filter(Boolean)).size > 1;
}

function storyboardHtml(r, e) {
  if (!hasStoryboard(r)) return '';
  const badge = (x) => ({ pass: '<span class="b ok">PASS</span>', fail: '<span class="b ko">FAIL</span>', blocked: '<span class="b bl">BLOQUÉE</span>', skipped: '<span class="b bl">IGNORÉE</span>' }[x] || `<span class="b bl">${e(x)}</span>`);
  const co = r.coherence;
  const cards = r.steps.map((s, i) => {
    const fc = s.figmaCheck;
    const bad = fc ? fc.wording.items.filter(x => ['casse/ponctuation', 'proche', 'absent'].includes(x.status)) : [];
    return `<div class="sb"><h4>${i + 1}. ${e(String(s.action).slice(0, 110))}</h4>
      <div class="mut" style="font-size:12px">${badge(s.status)} ${s.siteLabel ? '🌐 ' + e(s.siteLabel) : ''}${s.squad ? ' · ' + e(s.squad) : ''}${s.screen && s.screen.url ? '<br>' + e(s.screen.url.replace(/^https?:\/\//, '').slice(0, 70)) : ''}</div>
      <div class="imgs">${s.screenshot ? `<figure><img src="${s.screenshot}" alt="Page étape ${i + 1}"><figcaption>Page réelle</figcaption></figure>` : ''}${fc && fc.frameImg ? `<figure><img src="${fc.frameImg}" alt="Maquette ${e(fc.ref.name)}"><figcaption>Maquette Figma</figcaption></figure>` : ''}</div>
      ${fc ? `<div class="fig ${fc.verdict.status === 'pass' ? '' : 'ko'}">🎨 <b>${e(fc.ref.name)}</b> — ${e(fc.verdict.label)} · wording ${fc.wording.score} %${fc.visual ? ' · visuel ' + e(fc.visual.score) + ' %' : ''} · <a href="${e(fc.ref.url)}">maquette ↗</a>
        ${bad.length ? `<div>${bad.slice(0, 6).map(x => `« ${e(x.figma)} » → ${x.status === 'absent' ? '<i>absent</i>' : '« ' + e(x.page || '') + ' »'}`).join('<br>')}${bad.length > 6 ? `<br>+ ${bad.length - 6} autre(s)` : ''}</div>` : ''}
        ${fc.visual && fc.visual.ecarts.length ? `<div>${fc.visual.ecarts.slice(0, 4).map(x => `• ${e(x.gravite)} — ${e(x.description)}`).join('<br>')}</div>` : ''}</div>` : (r.steps.some(x => x.figmaCheck) ? '<div class="fig mut">Pas de maquette pour cet écran</div>' : '')}
    </div>`;
  }).join('');
  return `<h2>🗺 Vision globale du parcours</h2>
  ${co ? `<div class="card co"><b>🧭 Cohérence de bout en bout : ${e(co.score)} %</b><div>${e(co.resume || '')}</div>
    ${co.incoherences.length ? `<table style="margin-top:8px"><tr><th>Gravité</th><th>Type</th><th>Écrans</th><th>Constat</th><th>Recommandation</th></tr>${co.incoherences.map(x => `<tr><td>${e(x.gravite)}</td><td>${e(x.type)}</td><td>${e((x.ecrans || []).join(', '))}</td><td>${e(x.description)}</td><td>${e(x.recommandation || '')}</td></tr>`).join('')}</table>` : '<div class="mut">Aucune incohérence relevée.</div>'}
    ${(co.pointsForts || []).length ? `<div class="mut" style="margin-top:6px">Points forts : ${co.pointsForts.map(e).join(' · ')}</div>` : ''}</div>` : ''}
  <div class="sbgrid">${cards}</div>`;
}

// ======================= Rapport de CAMPAGNE (plusieurs cas exécutés) =======================

function campaignStats(c) {
  const runs = c.runs;
  return {
    total: runs.length,
    pass: runs.filter(r => r.verdict === 'PASS').length,
    fail: runs.filter(r => r.verdict !== 'PASS').length,
    anos: runs.reduce((n, r) => n + buildAnomalies(r).length, 0),
    duration: c.finishedAt ? Math.round((new Date(c.finishedAt) - new Date(c.startedAt)) / 1000) : null
  };
}

/** CSV des résultats : une ligne par cas exécuté. */
function campaignCsv(c) {
  const q = (v) => '"' + String(v ?? '').replace(/"/g, '""') + '"';
  const cols = ['ID cas', 'Titre', 'US', 'Verdict', 'Étapes OK', 'Étapes total', 'Étape en échec', 'Constat', 'Nb anomalies', 'Début', 'Fin', 'URL'];
  const rows = c.runs.map(r => {
    const f = r.steps.find(s => s.status === 'fail');
    return [r.caseId || '', r.plan.title, r.plan.jiraKey || '', r.verdict, r.steps.filter(s => s.status === 'pass').length, r.steps.length,
      f ? f.action : '', f ? f.reason : (r.error || ''), buildAnomalies(r).length,
      new Date(r.startedAt).toLocaleString((self.qaLoc ? self.qaLoc() : 'fr-FR')), r.finishedAt ? new Date(r.finishedAt).toLocaleString((self.qaLoc ? self.qaLoc() : 'fr-FR')) : '', r.startUrl].map(q).join(';');
  });
  return '﻿' + cols.map(q).join(';') + '\r\n' + rows.join('\r\n') + '\r\n';
}

/** CSV de toutes les anomalies de la campagne (une ligne par anomalie, préfixée par le cas). */
function campaignAnomaliesCsv(c) {
  const q = (v) => '"' + String(v ?? '').replace(/"/g, '""') + '"';
  const cols = ['Cas', 'ID anomalie', 'Type', 'Résumé', 'US liée', 'Gravité suggérée', 'Préconditions', 'Étapes de reproduction', 'Résultat attendu', 'Résultat obtenu', 'URL', 'Date', 'Navigateur', 'Éléments techniques'];
  const rows = [];
  c.runs.forEach(r => buildAnomalies(r).forEach(a => rows.push([r.caseId || '', a.id, a.type, a.titre, a.us, a.gravite, a.preconditions, a.repro, a.attendu, a.obtenu, a.url, a.env.date, a.env.navigateur, a.preuves.join(' | ')].map(q).join(';'))));
  if (!rows.length) rows.push(q('Aucune anomalie'));
  return '﻿' + cols.map(q).join(';') + '\r\n' + rows.join('\r\n') + '\r\n';
}

/** Rapport HTML autonome de la campagne : synthèse, tableau des cas, détail par cas, captures, fiches anomalies « Copier pour Jira ». */
function campaignHtml(c) {
  const e = (s) => String(s ?? '').replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
  const st = campaignStats(c);
  const allAnos = [];
  const badge = (x) => ({ pass: '<span class="b ok">PASS</span>', fail: '<span class="b ko">FAIL</span>', blocked: '<span class="b bl">BLOQUÉE</span>', skipped: '<span class="b bl">IGNORÉE</span>', pending: '<span class="b bl">NON JOUÉE</span>' }[x] || `<span class="b bl">${e(x)}</span>`);
  const sections = c.runs.map((r, ri) => {
    const anos = buildAnomalies(r).map(a => { const idx = allAnos.length; allAnos.push({ text: anomalyText(a), img: a.screenshot || null, name: (r.caseId || 'cas') + '-' + a.id }); return { a, idx }; });
    const failStep = r.steps.find(s => s.status === 'fail');
    const shot = (failStep && failStep.screenshot) || (r.steps.filter(s => s.screenshot).slice(-1)[0] || {}).screenshot;
    return `<section class="card" id="c${ri}"><h3>${r.verdict === 'PASS' ? '✅' : '❌'} ${e(r.caseId || '')} — ${e(r.plan.title.replace(/^TC-[^—]+—\s*/, ''))}</h3>
      <div class="mut">${r.chainedFrom ? '↪ suite de ' + e(r.chainedFrom) + ' (même page) · ' : ''}${e(r.plan.jiraKey || '')} · ${e(new Date(r.startedAt).toLocaleString((self.qaLoc ? self.qaLoc() : 'fr-FR')))} · ${e(r.startUrl)}</div>
      ${r.plan.preconditions ? `<div style="margin-top:6px"><b>Préconditions :</b> ${e(r.plan.preconditions)}</div>` : ''}
      <table style="margin-top:8px"><tr><th>#</th><th>Étape</th>${hasStepData(r) ? '<th>Données</th>' : ''}<th>Attendu</th><th>Statut</th><th>Constat</th><th>Preuve (capture)</th></tr>
      ${r.steps.map((s, i) => `<tr><td>${i + 1}</td><td>${e(String(s.action).replace(/\{\{var\.([\w-]+)\}\}/g, (m, n) => (r.vars && n in r.vars ? r.vars[n] : m)))}${s.squad || s.siteLabel ? `<div class="mut">${s.squad ? e(s.squad) : ''}${s.squad && s.siteLabel ? ' · ' : ''}${s.siteLabel ? '🌐 ' + e(s.siteLabel) : ''}</div>` : ''}</td>${hasStepData(r) ? `<td>${e(s.data || '')}</td>` : ''}<td>${e(s.expected)}</td><td>${badge(s.status)}</td><td>${e(s.reason || '')}</td>${proofCell(s, e)}</tr>`).join('')}</table>
      ${r.vars && Object.keys(r.vars).length ? `<div style="margin-top:6px"><b>Valeurs mémorisées :</b> ${Object.entries(r.vars).map(([k, v]) => `${e(k)} = <b>${e(v)}</b>`).join(' · ')}</div>` : ''}
      ${r.error ? `<div class="ko-t">Erreur technique : ${e(r.error)}</div>` : ''}
      ${storyboardHtml(r, e)}
      ${shot ? `<details${r.verdict !== 'PASS' ? ' open' : ''}><summary>Capture d’écran${failStep ? ' au moment de l’échec' : ''}</summary><img src="${shot}" alt="Capture ${e(r.caseId || '')}"></details>` : ''}
      ${anos.map(({ a, idx }) => `<div class="ano"><b>${e(a.id)} — ${e(a.titre)}</b><div class="mut"><span>${e(a.type)}</span><span> · </span><span>${e(a.gravite)}</span></div>
        <dl><dt>Étapes de reproduction</dt><dd>${e(a.repro)}</dd><dt>Attendu</dt><dd>${e(a.attendu)}</dd><dt>Obtenu</dt><dd>${e(a.obtenu)}</dd>${a.preuves.length ? `<dt>Technique</dt><dd>${e(a.preuves.join('\n'))}</dd>` : ''}</dl>
        <div class="tools"><button data-copy="${idx}">📋 Copier pour Jira</button>${a.screenshot ? `<button class="sec" data-img="${idx}">⬇ Capture (.jpg)</button>` : ''}</div></div>`).join('')}
    </section>`;
  });
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Campagne — ${e(c.title)}</title>
<style>
:root{--red:#e31e24;--ink:#1d1d1d;--mut:#6b6b6b;--bd:#e3e3e6;--bg:#f6f6f7;--ok:#15803d}
*{box-sizing:border-box}body{margin:0;font:14px/1.5 system-ui,-apple-system,Segoe UI,sans-serif;color:var(--ink);background:var(--bg)}
main{max-width:1050px;margin:0 auto;padding:24px 16px}h1{font-size:22px;margin:0 0 4px}h2{font-size:17px;margin:26px 0 10px}h3{font-size:15px;margin:0 0 4px}
.mut{color:var(--mut)}.card{background:#fff;border:1px solid var(--bd);border-radius:10px;padding:14px 16px;margin:12px 0}
.kpi{display:flex;gap:10px;flex-wrap:wrap;margin-top:14px}.kpi div{background:#fff;border:1px solid var(--bd);border-radius:10px;padding:8px 14px;min-width:120px}.kpi b{display:block;font-size:22px}
table{width:100%;border-collapse:collapse;background:#fff}th,td{border:1px solid var(--bd);padding:6px 8px;text-align:left;vertical-align:top;font-size:13px}th{background:#fafafa}
.b{display:inline-block;padding:1px 8px;border-radius:10px;font-size:11px;font-weight:700;color:#fff}.ok{background:var(--ok)}.ko{background:var(--red)}.bl{background:#9ca3af}
.ko-t{color:var(--red);margin-top:6px}img{max-width:100%;border:1px solid var(--bd);border-radius:6px;margin-top:6px}
.ano{border-left:4px solid var(--red);background:#fff7f7;border-radius:6px;padding:10px 12px;margin-top:10px}
.ano dl{display:grid;grid-template-columns:150px 1fr;gap:3px 10px;margin:8px 0}.ano dt{color:var(--mut)}.ano dd{margin:0;white-space:pre-wrap}
button{background:var(--red);color:#fff;border:0;border-radius:6px;padding:6px 12px;font-weight:600;cursor:pointer}button.sec{background:#fff;color:var(--ink);border:1px solid var(--bd)}
.tools{display:flex;gap:8px;flex-wrap:wrap}a{color:inherit}
${SB_CSS}
${PROOF_CSS}
@media print{body{background:#fff}.tools{display:none}.card{break-inside:avoid}}
@media (max-width:600px){.ano dl{grid-template-columns:1fr}}
</style></head><body><main>
<h1>Campagne de test — ${e(c.title)}</h1>${c.agent ? `<div class="mut">Agent : ${e(c.agent.icon)} ${e(c.agent.name)}</div>` : ''}
<div class="mut">${e(new Date(c.startedAt).toLocaleString((self.qaLoc ? self.qaLoc() : 'fr-FR')))}${st.duration != null ? '<span> · durée ' + Math.floor(st.duration / 60) + ' min ' + (st.duration % 60) + ' s</span>' : ''}<span> · Jira consulté en lecture seule · aucune donnée écrite dans Jira</span></div>
<div class="kpi"><div><span class="mut">Cas exécutés</span><b>${st.total}</b></div><div><span class="mut">PASS</span><b style="color:var(--ok)">${st.pass}</b></div><div><span class="mut">FAIL</span><b style="color:var(--red)">${st.fail}</b></div><div><span class="mut">Anomalies à créer</span><b>${st.anos}</b></div></div>
<h2>Synthèse</h2>
<table><tr><th>Cas</th><th>Titre</th><th>US</th><th>Verdict</th><th>Étapes OK</th><th>Constat</th></tr>
${c.runs.map((r, i) => { const f = r.steps.find(s => s.status === 'fail'); return `<tr><td><a href="#c${i}">${e(r.caseId || '')}</a></td><td>${e(r.plan.title.replace(/^TC-[^—]+—\s*/, ''))}</td><td>${e(r.plan.jiraKey || '')}</td><td>${r.verdict === 'PASS' ? '<span class="b ok">PASS</span>' : '<span class="b ko">FAIL</span>'}</td><td>${r.steps.filter(s => s.status === 'pass').length}/${r.steps.length}</td><td>${e(f ? f.reason : (r.error || ''))}</td></tr>`; }).join('')}</table>
${(c.blocked || []).length ? `<div class="card"><b>⛔ Bloqués</b> (prérequis en échec) : ${c.blocked.map(b => e(b.id + ' — ' + b.reason)).join(' · ')}</div>` : ''}
${c.notRun && c.notRun.filter(id => !(c.blocked || []).some(b => b.id === id)).length ? `<div class="card"><b>Non exécutés</b> (arrêt) : ${e(c.notRun.filter(id => !(c.blocked || []).some(b => b.id === id)).join(', '))}</div>` : ''}
<h2>Détail par cas</h2>
${sections.join('')}
<p class="mut">Rapport généré par QA007. Imprimable en PDF (Ctrl+P).</p>
</main>
<script>
const ANOS=${JSON.stringify(allAnos).replace(/</g, '\\u003c')};
document.addEventListener('click',async(ev)=>{const b=ev.target.closest('button');if(!b)return;
 if(b.dataset.copy!==undefined){const t=ANOS[+b.dataset.copy].text;try{await navigator.clipboard.writeText(t);}catch(_){const x=document.createElement('textarea');x.value=t;document.body.appendChild(x);x.select();document.execCommand('copy');x.remove();}b.textContent='✔ Copié';setTimeout(()=>b.textContent='📋 Copier pour Jira',1800);}
 if(b.dataset.img!==undefined){const a=document.createElement('a');a.href=ANOS[+b.dataset.img].img;a.download=ANOS[+b.dataset.img].name+'.jpg';a.click();}
});
${PROOF_JS}</script></body></html>`;
}
