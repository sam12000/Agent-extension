// 🎯 Détection des ATTENDUS d'un ticket (US, bug, ticket de tracking…), partagée par tous les modules :
// conception des cas, reproduction d'un bug, tracking ciblé, QA-ALM. Ne retient que ce qui est ÉCRIT dans le ticket
// (jamais d'attendu inventé) et dit d'où vient chaque attendu (rubrique, Gherkin, tableau, phrase « doit », JSON).
//  - Rubriques : Résultat(s) attendu(s), Comportement attendu / souhaité, Attendu, Expected result / behaviour,
//    Critères d'acceptation / AC / Acceptance criteria, Définition of done, Règles de gestion.
//  - Gherkin : lignes « Alors / Then » et leurs « Et / And ».
//  - Tableaux : colonne « attendu / résultat / expected » (Markdown ou wiki Jira).
//  - Phrases d'exigence : « doit / doivent / devra / s'affiche / est affiché / must / should / shall ».
//  - Blocs JSON (dataLayer.push, objets event) sur plusieurs lignes : événement et paramètres (tracking).

const XP_SECTION = /^\s*(?:#+\s*|h\d\.\s*|\*\*|\*|_)?\s*(r[ée]sultats?\s+attendus?|r[ée]sultat\s+souhait[ée]|comportement\s+(?:attendu|souhait[ée]|cible)|attendus?|ce\s+qui\s+est\s+attendu|expected(?:\s+(?:result|behaviou?r|outcome))?|crit[èe]res?\s+d['’]acceptation|crit[èe]res?\s+d['’]acceptance|acceptance\s+criteria|\bAC\b|d[ée]finition\s+of\s+done|\bDoD\b|r[èe]gles?\s+de\s+gestion|business\s+rules?)\s*(?:\*\*|\*|_)?\s*[:：-]?\s*(.*)$/i;
const XP_STOP = /^\s*(?:#+\s*|h\d\.\s*|\*\*)?\s*(?:[ée]tapes?|steps?|contexte|context|description|pr[ée]requis|pr[ée]conditions?|environnement|r[ée]sultats?\s+(?:obtenus?|constat[ée]s?|actuels?)|actual|comportement\s+(?:actuel|constat[ée]|observ[ée])|pi[èe]ces?\s+jointes?|attachments?|notes?|remarques?|questions?|maquettes?|liens?)\b\s*(?:\*\*)?\s*[:：]?\s*$/i;
const XP_REQ = /\b(doit|doivent|devra|devront|est\s+(?:affich[ée]e?|visible|pr[ée]sent[e]?|envoy[ée]e?|d[ée]clench[ée]e?|mis(?:e)?\s+[àa]\s+jour)|sont\s+(?:affich[ée]e?s|visibles)|s['’]affiche(?:nt)?|appara[îi]t|apparaissent|redirig[ée]e?|must|should|shall|is\s+displayed|are\s+displayed)\b/i;
const XP_GHERKIN_THEN = /^\s*(?:alors|then)\b\s*(.*)$/i, XP_GHERKIN_AND = /^\s*(?:et|and|mais|but)\b\s+(.*)$/i, XP_GHERKIN_OTHER = /^\s*(?:sc[ée]nario(?:\s+outline)?|scenario|soit|given|quand|lorsque|when|fonctionnalit[ée]|feature|exemples?|examples?)\b/i;

const xpClean = (s) => String(s || '').replace(/^\s*(?:[-*•▪◦]|\d+[.)]|\(?[a-z]\)|\[[ xX]?\])\s+/, '').replace(/\{color[^}]*\}|\{\*|\*\}/g, '').replace(/\s+/g, ' ').trim();

/** Attendus écrits dans le texte d'un ticket : [{ text, source, line }] (sans doublon, 40 au plus). */
function ticketExpected(text) {
  const raw = String(text || '').replace(/\r/g, '');
  const lines = raw.split('\n');
  const out = [], seen = new Set();
  const push = (t, source) => { const v = xpClean(t); if (v.length < 4 || v.length > 400) return; const k = v.toLowerCase().replace(/[^a-z0-9à-ÿ]+/g, ' ').trim(); if (seen.has(k)) return; seen.add(k); out.push({ text: v, source }); };
  let section = null, sectionSrc = '', inThen = false, table = null;
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i]; const t = l.trim();
    if (!t) { const nx = (lines.slice(i + 1).find(x => x.trim()) || '').trim(); if (section && !/^(?:[-*•▪◦#]|\d+[.)])\s/.test(nx)) section = null; inThen = false; table = null; continue; }
    // tableaux Markdown / wiki : colonne attendu
    if (/^\|/.test(t)) {
      const cells = t.replace(/^\|\|?|\|\|?$/g, '').split(/\|\|?/).map(c => c.trim());
      if (!table && cells.some(c => /attendu|r[ée]sultat|expected|outcome/i.test(c))) { table = { col: cells.findIndex(c => /attendu|r[ée]sultat|expected|outcome/i.test(c)), act: cells.findIndex(c => /action|[ée]tape|step|sc[ée]nario/i.test(c)) }; continue; }
      if (table && !/^[-:| ]+$/.test(t)) { const v = cells[table.col]; if (v) push((table.act >= 0 && cells[table.act] ? cells[table.act] + ' → ' : '') + v, 'Tableau du ticket'); continue; }
      continue;
    }
    table = null;
    const sec = t.match(XP_SECTION);
    if (sec && (t.length < 80 || /[:：]/.test(t))) { section = sec[1]; sectionSrc = 'Rubrique « ' + sec[1].replace(/\s+/g, ' ') + ' »'; if (sec[2]) push(sec[2], sectionSrc); continue; }
    if (XP_STOP.test(t)) { section = null; inThen = false; continue; }
    // Gherkin
    const th = t.match(XP_GHERKIN_THEN); if (th) { inThen = true; push(th[1], 'Gherkin (Alors)'); continue; }
    if (inThen) { const a = t.match(XP_GHERKIN_AND); if (a) { push(a[1], 'Gherkin (Alors … Et)'); continue; } }
    if (XP_GHERKIN_OTHER.test(t)) { inThen = false; section = null; continue; }
    if (/^[{}\[\]]|\.push\(|^["']?[\w.]+["']?\s*:\s*["'{\[\d]/.test(t)) continue; // code (JSON, dataLayer) : lu à part
    if (section) { push(t, sectionSrc); continue; }
    if (XP_REQ.test(t) && t.length < 300) push(t, 'Exigence (« doit », « s’affiche »…)');
  }
  return out.slice(0, 40);
}

/** Blocs JSON d'un ticket (dataLayer.push({...}), objets avec "event") : [{ event, params, source }]. */
function ticketJsonEvents(text) {
  const s = String(text || ''); const out = [];
  for (let i = 0; i < s.length && out.length < 30; i++) {
    if (s[i] !== '{') continue;
    let depth = 0, j = i, inStr = null;
    for (; j < s.length && j - i < 6000; j++) { const c = s[j]; if (inStr) { if (c === '\\') j++; else if (c === inStr) inStr = null; continue; } if (c === '"' || c === "'") inStr = c; else if (c === '{') depth++; else if (c === '}') { depth--; if (!depth) break; } }
    if (depth) continue;
    const blk = s.slice(i, j + 1);
    if (!/["']?event["']?\s*:/.test(blk)) continue;
    let obj = null;
    const norm = blk.replace(/\/\/[^\n]*/g, '').replace(/([{,]\s*)([A-Za-z_$][\w$]*)\s*:/g, '$1"$2":').replace(/'([^']*)'/g, (m, v) => JSON.stringify(v)).replace(/,\s*([}\]])/g, '$1');
    try { obj = JSON.parse(norm); } catch (_) { obj = null; }
    if (!obj || !obj.event) continue;
    // Paramètres par nom de feuille (currency, item_id…) : c'est ainsi que la comparaison du tracking les retrouve dans l'envoi
    const params = {}; const flat = (o) => Object.entries(o || {}).forEach(([k, v]) => { if (k === 'event') return; if (v && typeof v === 'object' && !Array.isArray(v)) flat(v); else if (Array.isArray(v)) { if (v[0] && typeof v[0] === 'object') flat(v[0]); } else if (v !== null && v !== '' && !(k in params) && !/^\{\{.*\}\}$|^<.*>$|^x+$/i.test(String(v))) params[k] = String(v); });
    flat(obj);
    out.push({ event: String(obj.event), params, source: blk.replace(/\s+/g, ' ').slice(0, 200) });
    i = j;
  }
  return out;
}

/** Texte pour le prompt : liste des attendus détectés, à vérifier un par un. */
function ticketExpectedPrompt(text) {
  const l = ticketExpected(text); if (!l.length) return '';
  return '\nATTENDUS DÉTECTÉS DANS LE TICKET (écrits par l’équipe, à couvrir chacun par au moins une vérification ; n’en invente pas d’autres) :\n' + l.map((x, i) => `${i + 1}. ${x.text}  [${x.source}]`).join('\n');
}
