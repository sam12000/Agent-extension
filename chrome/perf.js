// ⏱ Performance — mesure de la page affichée pendant un test exploratoire (onglet « Performance » du panneau).
//  - Web Vitals de la page : LCP, CLS, INP (estimé), FCP, TTFB, TBT (estimé) + poids, nombre de requêtes, ressources lentes / lourdes, tiers ;
//  - mesure à la demande ou automatique à chaque page chargée (suivi), historique, export CSV / JSON, bug QA-ALM pour une métrique hors seuil.
// Lecture seule : aucune donnée envoyée à l'IA ni ailleurs ; le constat est déterministe. Seuils : Core Web Vitals (Google), modifiables via perfCfg.

const PERF_DEFAULT_THRESH = {
  lcp: [2500, 4000], fcp: [1800, 3000], ttfb: [800, 1800], cls: [0.1, 0.25], inp: [200, 500], tbt: [200, 600],
  kb: [2048, 5120], req: [80, 150]
};
const PERF_LABEL = { lcp: 'LCP', fcp: 'FCP', ttfb: 'TTFB', cls: 'CLS', inp: 'INP', tbt: 'TBT', kb: 'Poids', req: 'Requêtes' };
const PERF_HELP = {
  lcp: 'Largest Contentful Paint : affichage du plus gros élément visible (bon ≤ 2,5 s)',
  fcp: 'First Contentful Paint : premier contenu affiché (bon ≤ 1,8 s)',
  ttfb: 'Time To First Byte : délai de réponse du serveur (bon ≤ 0,8 s)',
  cls: 'Cumulative Layout Shift : décalages visuels de la page (bon ≤ 0,1)',
  inp: 'Interaction to Next Paint (estimé sur les interactions faites depuis le chargement ; bon ≤ 200 ms)',
  tbt: 'Total Blocking Time estimé : somme des tâches longues au-delà de 50 ms (bon ≤ 200 ms)',
  kb: 'Poids transféré de la page (ko ; les tiers sans en-tête Timing-Allow-Origin sont sous-estimés)',
  req: 'Nombre de requêtes de la page'
};

async function getPerfConfig() {
  try {
    const { perfCfg } = await chrome.storage.local.get('perfCfg');
    const c = { ...PERF_DEFAULT_CFG, ...(perfCfg || {}) };
    c.thresh = { ...PERF_DEFAULT_THRESH, ...(c.thresh || {}) };
    if (!Array.isArray(c.metrics) || !c.metrics.length) c.metrics = PERF_KEYS.slice();
    return c;
  } catch (_) { return { ...PERF_DEFAULT_CFG, thresh: { ...PERF_DEFAULT_THRESH }, metrics: PERF_KEYS.slice() }; }
}
/** Paramétrage de la mesure (carte ⏱ → ⚙ Paramétrage) : métriques suivies, passages (médiane), attente, filtre du suivi automatique. */
const PERF_KEYS = ['lcp', 'fcp', 'ttfb', 'cls', 'inp', 'tbt', 'kb', 'req'];
const PERF_DEFAULT_CFG = { auto: false, metrics: PERF_KEYS.slice(), runs: 3, waitMs: 2500, autoFilter: '', coldDefault: false };
/** Combine plusieurs passages : chaque métrique prend la valeur médiane (le reste vient du passage le plus proche de la médiane du LCP). */
function perfMedian(list) {
  if (!list.length) return null; if (list.length === 1) return list[0];
  const med = (a) => { const v = a.filter(x => x != null && !isNaN(x)).sort((x, y) => x - y); if (!v.length) return null; const k = Math.floor(v.length / 2); return v.length % 2 ? v[k] : Math.round((v[k - 1] + v[k]) / 2 * 1000) / 1000; };
  const vals = list.map(perfValues), M = {}; PERF_KEYS.forEach(k => { M[k] = med(vals.map(v => v[k])); });
  const base = list.slice().sort((a, b) => Math.abs((perfValues(a).lcp || 0) - (M.lcp || 0)) - Math.abs((perfValues(b).lcp || 0) - (M.lcp || 0)))[0];
  const m = JSON.parse(JSON.stringify(base));
  if (m.lcp) m.lcp.value = M.lcp; else if (M.lcp != null) m.lcp = { value: M.lcp };
  m.fcp = M.fcp; m.cls = M.cls; m.inp = M.inp; m.tbt = M.tbt; if (m.nav) m.nav.ttfb = M.ttfb; if (m.res) { m.res.kb = M.kb; m.res.count = M.req; }
  m.runs = list.length; m.runValues = vals;
  return m;
}

/** Fonction autonome injectée dans la page (aucune référence à l'extension). */
function perfExtractInPage() {
  return new Promise((resolve) => {
    const out = { url: location.href, title: document.title, at: new Date().toISOString() };
    const nav = (performance.getEntriesByType('navigation') || [])[0];
    if (nav) {
      out.nav = { type: nav.type, ttfb: Math.round(nav.responseStart), dcl: Math.round(nav.domContentLoadedEventEnd), load: Math.round(nav.loadEventEnd || 0), dns: Math.round(nav.domainLookupEnd - nav.domainLookupStart), connect: Math.round(nav.connectEnd - nav.connectStart) };
    }
    const fcpE = performance.getEntriesByName('first-contentful-paint')[0];
    out.fcp = fcpE ? Math.round(fcpE.startTime) : null;
    const res = performance.getEntriesByType('resource') || [];
    const host = location.hostname.split('.').slice(-2).join('.');
    const kind = (r) => {
      const t = r.initiatorType;
      if (t === 'script' || /\.m?js(\?|$)/i.test(r.name)) return 'script';
      if (t === 'css' || t === 'link' && /\.css(\?|$)/i.test(r.name)) return 'css';
      if (t === 'img' || t === 'image' || /\.(png|jpe?g|gif|webp|avif|svg)(\?|$)/i.test(r.name)) return 'img';
      if (/\.(woff2?|ttf|otf)(\?|$)/i.test(r.name)) return 'font';
      if (t === 'fetch' || t === 'xmlhttprequest') return 'xhr';
      return 'autre';
    };
    const byType = {}, hosts = {};
    let bytes = 0, third = 0, thirdBytes = 0;
    const rows = res.map((r) => {
      const size = r.transferSize || r.encodedBodySize || 0;
      let h = ''; try { h = new URL(r.name).hostname; } catch (_) { /* url invalide */ }
      const isThird = !!h && h.split('.').slice(-2).join('.') !== host;
      const k = kind(r);
      byType[k] = byType[k] || { n: 0, bytes: 0 }; byType[k].n++; byType[k].bytes += size;
      bytes += size;
      if (isThird) { third++; thirdBytes += size; hosts[h] = hosts[h] || { n: 0, bytes: 0, ms: 0 }; hosts[h].n++; hosts[h].bytes += size; hosts[h].ms += r.duration; }
      return { url: r.name.slice(0, 200), type: k, ms: Math.round(r.duration), kb: Math.round(size / 1024 * 10) / 10, third: isThird, start: Math.round(r.startTime) };
    });
    if (nav) bytes += nav.transferSize || nav.encodedBodySize || 0;
    out.res = {
      count: res.length + 1, kb: Math.round(bytes / 1024), byType, third: { n: third, kb: Math.round(thirdBytes / 1024), hosts: Object.entries(hosts).sort((a, b) => b[1].bytes - a[1].bytes).slice(0, 6).map(([h, v]) => ({ host: h, n: v.n, kb: Math.round(v.bytes / 1024), ms: Math.round(v.ms) })) },
      slow: rows.slice().sort((a, b) => b.ms - a.ms).slice(0, 6), big: rows.slice().sort((a, b) => b.kb - a.kb).slice(0, 6)
    };
    out.dom = { nodes: document.getElementsByTagName('*').length };
    if (performance.memory) out.heapMb = Math.round(performance.memory.usedJSHeapSize / 1048576);
    let lcp = null, cls = 0, tbt = 0, longs = 0; const evs = [];
    const obs = [];
    const watch = (type, cb, extra) => { try { const o = new PerformanceObserver((l) => l.getEntries().forEach(cb)); o.observe({ type, buffered: true, ...(extra || {}) }); obs.push(o); } catch (_) { /* type non supporté */ } };
    watch('largest-contentful-paint', (e) => { lcp = { value: Math.round(e.startTime), el: e.element ? (e.element.tagName.toLowerCase() + (e.element.id ? '#' + e.element.id : '') + (e.element.className && typeof e.element.className === 'string' ? '.' + e.element.className.trim().split(/\s+/)[0] : '')) : (e.url ? 'image' : ''), url: (e.url || '').slice(0, 200) }; });
    watch('layout-shift', (e) => { if (!e.hadRecentInput) cls += e.value; });
    watch('longtask', (e) => { longs++; if (e.duration > 50) tbt += e.duration - 50; });
    watch('event', (e) => { if (e.interactionId) evs.push(e.duration); }, { durationThreshold: 16 });
    setTimeout(() => {
      obs.forEach((o) => { try { o.disconnect(); } catch (_) { /* déjà arrêté */ } });
      out.lcp = lcp; out.cls = Math.round(cls * 1000) / 1000; out.tbt = Math.round(tbt); out.longTasks = longs;
      evs.sort((a, b) => b - a);
      out.inp = evs.length ? Math.round(evs[Math.min(evs.length - 1, Math.floor(evs.length / 50))]) : null;
      resolve(out);
    }, 250);
  });
}

/** Note d'une valeur : 'good' | 'mid' | 'poor' | 'na'. */
function perfRate(key, v, thresh) {
  if (v == null || isNaN(v)) return 'na';
  const t = (thresh || PERF_DEFAULT_THRESH)[key]; if (!t) return 'na';
  return v <= t[0] ? 'good' : v <= t[1] ? 'mid' : 'poor';
}
const PERF_DOT = { good: '🟢', mid: '🟠', poor: '🔴', na: '⚪' };
function perfValues(m) {
  return { lcp: m.lcp ? m.lcp.value : null, fcp: m.fcp, ttfb: m.nav ? m.nav.ttfb : null, cls: m.cls, inp: m.inp, tbt: m.tbt, kb: m.res ? m.res.kb : null, req: m.res ? m.res.count : null };
}
function perfFmt(key, v) {
  if (v == null) return '—';
  if (key === 'cls') return String(v);
  if (key === 'kb') return v >= 1024 ? (v / 1024).toFixed(1).replace('.', ',') + ' Mo' : v + ' ko';
  if (key === 'req') return String(v);
  return v >= 1000 ? (v / 1000).toFixed(2).replace('.', ',') + ' s' : v + ' ms';
}
function perfPath(u) { try { const x = new URL(u); return x.pathname + (x.search ? '?…' : ''); } catch (_) { return u; } }

async function perfMeasure(tabId) {
  const [r] = await chrome.scripting.executeScript({ target: { tabId }, func: perfExtractInPage });
  if (!r || !r.result) throw new Error('Mesure impossible sur cette page (chrome://, PDF ou Web Store ?)');
  return r.result;
}

async function perfLogGet() { try { return (await chrome.storage.local.get('perfLog')).perfLog || []; } catch (_) { return []; } }
async function perfLogAdd(m) {
  const log = await perfLogGet();
  log.unshift(m);
  try { await chrome.storage.local.set({ perfLog: log.slice(0, 100) }); } catch (_) { /* quota */ }
  return log;
}

function perfCsv(log, thresh) {
  const keys = ['lcp', 'fcp', 'ttfb', 'cls', 'inp', 'tbt', 'kb', 'req'];
  const head = ['date', 'url', ...keys.map(k => PERF_LABEL[k]), 'noeuds DOM'];
  const rows = log.map(m => { const v = perfValues(m); return [m.at, m.url, ...keys.map(k => v[k] == null ? '' : v[k]), m.dom ? m.dom.nodes : '']; });
  return [head, ...rows].map(r => r.map(c => '"' + String(c).replace(/"/g, '""') + '"').join(';')).join('\n');
}

/** Anomalie QA-ALM pour une métrique hors seuil (même format que les autres modules). */
function perfAnomalyFrom(m, key, thresh) {
  const v = perfValues(m)[key], t = (thresh || PERF_DEFAULT_THRESH)[key], rate = perfRate(key, v, thresh);
  const slow = (m.res && m.res.slow || []).slice(0, 3).map(r => `- ${r.url} : ${r.ms} ms (${r.kb} ko)`).join('\n');
  return {
    type: 'Performance',
    titre: `[QA][PERF] ${PERF_LABEL[key]} ${perfFmt(key, v)} (seuil ${perfFmt(key, t[0])}) — ${perfPath(m.url)}`,
    gravite: (rate === 'poor' ? 'Majeure' : 'Mineure') + ' (à qualifier)',
    preconditions: '',
    repro: `1. Ouvrir ${m.url}\n2. Mesurer la performance de la page (QA007 → ⏱ Performance)`,
    attendu: `${PERF_LABEL[key]} ≤ ${perfFmt(key, t[0])} — ${PERF_NORM[key].norme}`,
    obtenu: (() => { const d = perfDiagnose(m, thresh).find(r => r.key === key); return `${d.constat}${d.why ? '\nExplication probable : ' + d.why : ''}${d.fix ? '\nPiste : ' + d.fix : ''}` + (slow ? `\nRessources les plus lentes :\n${slow}` : ''); })(),
    url: m.url,
    preuves: [`Mesure du ${new Date(m.at).toLocaleString((self.qaLoc ? self.qaLoc() : 'fr-FR'))} — ${m.res ? m.res.count + ' requêtes, ' + m.res.kb + ' ko' : ''}`],
    screenshot: null,
    etape: 0,
    env: { date: new Date().toLocaleString((self.qaLoc ? self.qaLoc() : 'fr-FR')), navigateur: 'Chrome', os: navigator.platform || '', resolution: '', compte: 'n/a', url: m.url }
  };
}

/* ---------- Lecture des résultats : norme, constat, écart et explication ---------- */
const PERF_NORM = {
  lcp: { nom: 'LCP — affichage du contenu principal', norme: 'Core Web Vitals (Google) : bon ≤ 2,5 s · à améliorer ≤ 4 s · mauvais > 4 s', def: 'Temps avant que le plus gros élément visible (image ou bloc de texte) soit affiché : c’est le moment où le visiteur a l’impression que la page est chargée.' },
  fcp: { nom: 'FCP — premier affichage', norme: 'Web Vitals : bon ≤ 1,8 s · à améliorer ≤ 3 s · mauvais > 3 s', def: 'Temps avant que le navigateur dessine le premier texte ou la première image ; avant cela, l’écran reste blanc.' },
  ttfb: { nom: 'TTFB — réponse du serveur', norme: 'Web Vitals : bon ≤ 0,8 s · à améliorer ≤ 1,8 s · mauvais > 1,8 s', def: 'Délai entre la demande de la page et le premier octet reçu : mesure la rapidité du serveur, du réseau et des redirections.' },
  cls: { nom: 'CLS — stabilité visuelle', norme: 'Core Web Vitals : bon ≤ 0,1 · à améliorer ≤ 0,25 · mauvais > 0,25', def: 'Somme des décalages inattendus de la mise en page (contenu qui « saute » pendant le chargement), sans unité.' },
  inp: { nom: 'INP — réactivité aux interactions', norme: 'Core Web Vitals : bon ≤ 200 ms · à améliorer ≤ 500 ms · mauvais > 500 ms', def: 'Délai entre un clic, une touche ou un toucher et la mise à jour visible de la page (estimé sur les interactions faites depuis le chargement).' },
  tbt: { nom: 'TBT — blocage du navigateur', norme: 'Lighthouse : bon ≤ 200 ms · à améliorer ≤ 600 ms · mauvais > 600 ms', def: 'Temps cumulé pendant lequel des scripts longs (> 50 ms) empêchent la page de répondre au clic.' },
  kb: { nom: 'Poids de la page', norme: 'Budget indicatif : bon ≤ 2 Mo · à améliorer ≤ 5 Mo · mauvais > 5 Mo', def: 'Quantité de données téléchargées pour afficher la page (impact fort sur mobile et réseau lent).' },
  req: { nom: 'Nombre de requêtes', norme: 'Budget indicatif : bon ≤ 80 · à améliorer ≤ 150 · mauvais > 150', def: 'Nombre de fichiers et appels réseau déclenchés par la page : plus il est élevé, plus le chargement est sensible au réseau.' }
};
const PERF_RATE_TXT = { good: 'Conforme', mid: 'À améliorer', poor: 'Non conforme', na: 'Non mesuré' };

/** Écart à la limite « bonne » : « +1,2 s (+48 %) au-dessus de la norme ». */
function perfGap(key, v, thresh) {
  const t = (thresh || PERF_DEFAULT_THRESH)[key]; if (v == null || !t) return '';
  const d = v - t[0];
  if (d <= 0) return `${perfFmt(key, Math.abs(Math.round(d * 1000) / 1000) || 0)} sous la limite « bon » (${perfFmt(key, t[0])})`;
  const pct = Math.round(d / t[0] * 100);
  return `+${perfFmt(key, key === 'cls' ? Math.round(d * 1000) / 1000 : Math.round(d))} au-dessus de la limite « bon » (${perfFmt(key, t[0])}), soit +${pct} %`;
}

/** Diagnostic lisible d'une mesure : une ligne par métrique avec norme, constat, écart, explication probable et piste. */
function perfDiagnose(m, thresh) {
  const v = perfValues(m), res = m.res || { byType: {}, slow: [], big: [], third: { n: 0, kb: 0, hosts: [] }, count: 0, kb: 0 };
  const short = (u) => String(u || '').replace(/^https?:\/\//, '').slice(0, 70);
  const lcpRes = m.lcp && m.lcp.url ? (res.slow.concat(res.big).find(r => r.url === m.lcp.url) || null) : null;
  const byBytes = Object.entries(res.byType).sort((a, b) => b[1].bytes - a[1].bytes);
  const top = byBytes[0];
  const out = [];
  const cause = {
    lcp: () => {
      const parts = [];
      if (v.ttfb != null && v.lcp != null) parts.push(`le serveur met ${perfFmt('ttfb', v.ttfb)} à répondre (${Math.round(v.ttfb / v.lcp * 100)} % du LCP)`);
      if (m.lcp) parts.push(m.lcp.url ? `l’élément le plus gros est une image (${short(m.lcp.url)})${lcpRes ? ` chargée en ${lcpRes.ms} ms pour ${lcpRes.kb} ko` : ''}` : `l’élément le plus gros est « ${m.lcp.el || 'un bloc de texte'} »`);
      if (v.tbt > 200) parts.push(`des scripts bloquent le navigateur ${perfFmt('tbt', v.tbt)}, ce qui retarde l’affichage`);
      return { why: parts.join(' ; ') || 'cause non isolée par la mesure', fix: m.lcp && m.lcp.url ? 'Réduire/compresser l’image (WebP/AVIF), la dimensionner à sa taille d’affichage, la précharger (fetchpriority="high") et éviter le chargement différé (lazy) pour l’image principale.' : 'Alléger le CSS/JS bloquant le rendu, réduire le temps serveur et précharger la police ou le visuel principal.' };
    },
    fcp: () => ({ why: `${v.ttfb != null ? 'Le serveur répond en ' + perfFmt('ttfb', v.ttfb) + ' puis ' : ''}le navigateur attend le CSS/JS nécessaire avant de dessiner${m.nav ? ' (DOM prêt à ' + perfFmt('lcp', m.nav.dcl) + ')' : ''}.`, fix: 'Réduire le CSS/JS qui bloque le rendu, différer les scripts non critiques (defer/async), inliner le CSS critique.' }),
    ttfb: () => ({ why: m.nav ? `Délais réseau : DNS ${m.nav.dns} ms, connexion ${m.nav.connect} ms ; le reste est le temps de traitement côté serveur${m.nav.type === 'reload' ? ' (rechargement)' : ''}.` : 'Temps de traitement serveur ou redirections.', fix: 'Vérifier le temps de réponse du serveur/API en recette, la mise en cache (CDN), et supprimer les redirections inutiles. À comparer avec la préproduction : un environnement de recette est souvent plus lent.' }),
    cls: () => ({ why: 'Des éléments changent de taille ou de place après leur affichage (images sans dimensions, bandeaux ou bannières chargés tard, polices qui se substituent, contenu injecté au-dessus).', fix: 'Réserver la place (width/height ou aspect-ratio) pour images, bannières et publicités ; éviter d’insérer du contenu au-dessus de ce qui est déjà affiché.' }),
    inp: () => ({ why: `${m.longTasks ? m.longTasks + ' tâche(s) longue(s) JavaScript ont occupé le navigateur' : 'Le traitement du clic est long'}${v.tbt ? ` (blocage cumulé ${perfFmt('tbt', v.tbt)})` : ''}.`, fix: 'Découper les traitements JavaScript longs, différer les scripts tiers, éviter les rendus lourds lors d’un clic.' }),
    tbt: () => ({ why: `${m.longTasks || 0} tâche(s) longue(s) de plus de 50 ms ; les scripts tiers représentent ${res.third.n} requête(s) / ${res.third.kb} ko${res.third.hosts[0] ? ' (principal : ' + res.third.hosts[0].host + ')' : ''}.`, fix: 'Réduire/différer le JavaScript (tags marketing, trackers), découper les bundles, charger à la demande.' }),
    kb: () => ({ why: top ? `La catégorie la plus lourde est « ${top[0]} » : ${Math.round(top[1].bytes / 1024)} ko (${Math.round(top[1].bytes / Math.max(1, res.kb * 1024) * 100)} % du poids)${res.big[0] ? ' ; ressource la plus lourde : ' + short(res.big[0].url) + ' (' + res.big[0].kb + ' ko)' : ''}.` : 'Poids réparti sur de nombreuses ressources.', fix: 'Compresser (gzip/brotli), passer les images en WebP/AVIF aux bonnes dimensions, supprimer le code mort, charger les visuels hors écran à la demande.' }),
    req: () => ({ why: `${res.count} requêtes dont ${res.third.n} vers des domaines tiers${res.third.hosts[0] ? ' (' + res.third.hosts.slice(0, 3).map(h => h.host).join(', ') + ')' : ''}.`, fix: 'Regrouper ou différer les appels non essentiels, mettre en cache, réduire les tags tiers.' })
  };
  ['lcp', 'fcp', 'ttfb', 'cls', 'inp', 'tbt', 'kb', 'req'].forEach(k => {
    const rate = perfRate(k, v[k], thresh), n = PERF_NORM[k], t = (thresh || PERF_DEFAULT_THRESH)[k];
    const D = PERF_DEFAULT_THRESH[k], custom = t && (t[0] !== D[0] || t[1] !== D[1]);
    const row = { key: k, nom: n.nom, def: n.def, norme: custom ? `seuils de l’équipe : bon ≤ ${perfFmt(k, t[0])}, mauvais au-delà de ${perfFmt(k, t[1])} (référence Google : ${n.norme})` : n.norme, valeur: perfFmt(k, v[k]), rate, verdict: PERF_RATE_TXT[rate], gap: perfGap(k, v[k], thresh) };
    if (rate === 'na') row.constat = k === 'inp' ? 'Non mesuré : aucune interaction (clic, saisie) depuis le chargement de la page. Utilise la page puis relance la mesure.' : 'Non mesurable sur cette page.';
    else if (rate === 'good') row.constat = `${n.nom.split(' — ')[0]} = ${row.valeur} : conforme (${row.gap}).`;
    else {
      const c = cause[k](); row.constat = `${n.nom.split(' — ')[0]} = ${row.valeur} : ${rate === 'poor' ? 'non conforme' : 'à améliorer'} — ${row.gap}.`;
      row.why = c.why; row.fix = c.fix; row.limite = perfFmt(k, t[1]);
    }
    out.push(row);
  });
  return out;
}

/** Synthèse en une phrase + note globale (sur les 6 mesures de vitesse et de stabilité). */
function perfSummary(rows) {
  const core = rows.filter(r => ['lcp', 'fcp', 'ttfb', 'cls', 'inp', 'tbt'].includes(r.key) && r.rate !== 'na');
  const poor = core.filter(r => r.rate === 'poor'), mid = core.filter(r => r.rate === 'mid'), good = core.filter(r => r.rate === 'good');
  const level = poor.length ? 'poor' : mid.length ? 'mid' : 'good';
  const names = (a) => a.map(r => r.nom.split(' — ')[0]).join(', ');
  const text = level === 'good' ? `✅ La page respecte les normes de performance (${good.length}/${core.length} mesures conformes).`
    : `${level === 'poor' ? '🔴 Performance non conforme' : '🟠 Performance à améliorer'} : ${good.length}/${core.length} mesure(s) conforme(s)${poor.length ? ' · non conforme : ' + names(poor) : ''}${mid.length ? ' · à améliorer : ' + names(mid) : ''}.`;
  return { level, text, good: good.length, mid: mid.length, poor: poor.length, total: core.length };
}

/** Texte complet (copie / bug). */
function perfReportText(m, thresh) {
  const rows = perfDiagnose(m, thresh), s = perfSummary(rows);
  return [`PERFORMANCE — ${m.url}`, `Mesuré le ${new Date(m.at).toLocaleString((self.qaLoc ? self.qaLoc() : 'fr-FR'))}${m.cold ? ' (chargement à froid, sans cache)' : ''}`, s.text, '',
    ...rows.map(r => `${PERF_DOT[r.rate]} ${r.nom}\n   Valeur : ${r.valeur} — ${r.verdict}\n   Norme : ${r.norme}\n   Constat : ${r.constat}${r.why ? '\n   Explication : ' + r.why : ''}${r.fix ? '\n   Piste : ' + r.fix : ''}`)].join('\n');
}
