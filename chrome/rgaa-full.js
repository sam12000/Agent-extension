// Couverture des 106 critères RGAA : pour CHAQUE critère l'outil (1) repère les éléments concernés dans la page,
// (2) applique un contrôle de code quand il est décidable, (3) propose « Non applicable » quand rien ne le concerne,
// (4) prépare le jugement assisté par IA et le parcours guidé. La décision finale (C / NC / NA) reste humaine.

/** Fonction injectée dans la page (autonome, aucune dépendance). Retourne les faits par critère. */
function __rgaaCollect(scopeSel) {
  let ROOT = document; if (scopeSel) { try { ROOT = document.querySelector(scopeSel); } catch (_) { ROOT = null; } if (!ROOT) return { notFound: true, meta: { url: location.href } }; }
  const out = { conc: {}, items: {}, nc: {}, check: {}, decided: {}, meta: { scope: scopeSel || '', url: location.href, title: document.title, lang: document.documentElement.getAttribute('lang') || '' } };
  const q = (s, r = ROOT) => { try { return [...r.querySelectorAll(s)]; } catch (_) { return []; } };
  const vis = (e) => { const r = e.getBoundingClientRect(); const cs = getComputedStyle(e); return cs.display !== 'none' && cs.visibility !== 'hidden' && (r.width > 0 || r.height > 0); };
  const sel = (e) => { if (e.id && /^[A-Za-z][\w-]*$/.test(e.id) && document.querySelectorAll('#' + e.id).length === 1) return '#' + e.id; const p = []; let n = e; for (let i = 0; n && n.nodeType === 1 && i < 4 && n !== document.body; i++) { const t = n.tagName.toLowerCase(); const sib = n.parentElement ? [...n.parentElement.children].filter(x => x.tagName === n.tagName) : []; p.unshift(sib.length > 1 ? `${t}:nth-of-type(${sib.indexOf(n) + 1})` : t); n = n.parentElement; } return p.join(' > '); };
  const txt = (e) => (e.getAttribute('alt') || e.getAttribute('aria-label') || e.getAttribute('title') || e.textContent || e.getAttribute('src') || e.getAttribute('href') || e.getAttribute('name') || '').replace(/\s+/g, ' ').trim().slice(0, 70);
  const name = (e) => { let n = e.getAttribute('aria-label'); if (n && n.trim()) return n.trim(); const lb = e.getAttribute('aria-labelledby'); if (lb) { const t = lb.split(/\s+/).map(i => (document.getElementById(i) || {}).textContent || '').join(' ').trim(); if (t) return t; } if (e.id) { const l = document.querySelector('label[for="' + e.id.replace(/"/g, '') + '"]'); if (l && l.textContent.trim()) return l.textContent.trim(); } const wl = e.closest('label'); if (wl && wl.textContent.trim()) return wl.textContent.trim(); const t = (e.getAttribute('title') || '').trim(); if (t) return t; if (e.tagName === 'INPUT' && /^(button|submit|reset)$/i.test(e.type) && e.value) return e.value; return ''; };
  const set = (id, els) => { const a = els.filter(Boolean); out.conc[id] = a.length; out.items[id] = a.slice(0, 8).map(e => ({ sel: sel(e), t: txt(e) })); return a; };
  const bad = (id, kind, els, why) => { const a = els.filter(Boolean); if (!a.length) return; const b = out[kind][id] = out[kind][id] || { n: 0, why: [], items: [] }; b.n += a.length; if (why && !b.why.includes(why)) b.why.push(why); a.slice(0, 5).forEach(e => b.items.push({ sel: sel(e), t: txt(e), why })); };
  const dec = (...ids) => ids.forEach(i => { out.decided[i] = true; });
  const imgSel = 'img,[role=img],svg,input[type=image],area,object[type=image],canvas,embed[type=image]';

  // 1 Images
  const imgs = set('1.1', q(imgSel).filter(e => !(e.closest('svg') && e.tagName !== 'svg')));
  bad('1.1', 'nc', imgs.filter(e => e.tagName === 'IMG' && !e.hasAttribute('alt') && !/^(presentation|none)$/.test(e.getAttribute('role') || '')), 'image sans attribut alt');
  bad('1.1', 'nc', imgs.filter(e => (e.matches('input[type=image],area') && !(e.getAttribute('alt') || '').trim()) || (e.matches('[role=img],svg:not([aria-hidden=true])') && e.getAttribute('role') === 'img' && !name(e)) ), 'image sans alternative');
  dec('1.1');
  const deco = set('1.2', q('img[alt=""],[role=presentation],[role=none],img[aria-hidden=true],svg[aria-hidden=true]'));
  bad('1.2', 'nc', deco.filter(e => e.tagName === 'IMG' && ((e.getAttribute('title') || '').trim() || (e.getAttribute('aria-label') || '').trim() || e.getAttribute('aria-labelledby'))), 'image décorative avec nom accessible'); dec('1.2');
  const withAlt = set('1.3', q('img[alt]:not([alt=""]),[role=img][aria-label]'));
  bad('1.3', 'check', withAlt.filter(e => { const a = (e.getAttribute('alt') || e.getAttribute('aria-label') || '').trim(); return /\.(png|jpe?g|gif|svg|webp|avif)$/i.test(a) || /^(image|img|photo|picture|logo|icon|icône|banner|bannière|sans titre|untitled|dsc[_\d]*)$/i.test(a) || a.length > 140; }), 'alternative suspecte (nom de fichier, mot générique ou trop longue)');
  const cap = q('[id*=captcha i],[class*=captcha i],img[src*=captcha i],iframe[src*=recaptcha],iframe[src*=hcaptcha]'); set('1.4', cap); set('1.5', cap);
  set('1.6', q('img[longdesc],img[aria-describedby],[role=img][aria-describedby],figure img')); set('1.7', q('img[longdesc],img[aria-describedby],[role=img][aria-describedby],figure img'));
  set('1.8', q('img,svg:not([aria-hidden=true]),canvas').filter(vis)); set('1.9', q('figure,figcaption,img[aria-describedby]'));

  // 2 Cadres
  const fr = set('2.1', q('iframe,frame')); bad('2.1', 'nc', fr.filter(e => !(e.getAttribute('title') || e.getAttribute('aria-label') || '').trim()), 'cadre sans titre'); dec('2.1');
  set('2.2', fr); bad('2.2', 'check', fr.filter(e => /^(frame|iframe|cadre|untitled|sans titre|youtube video player)$/i.test((e.getAttribute('title') || '').trim())), 'titre de cadre peu pertinent');

  // 3 Couleurs
  const body = [document.body]; ['3.1', '3.2', '3.3'].forEach(i => set(i, body));

  // 4 Multimédia
  const media = q('video,audio,object[type^="video"],object[type^="audio"],embed[type^="video"],embed[type^="audio"],iframe[src*=youtube],iframe[src*=youtu\\.be],iframe[src*=vimeo],iframe[src*=dailymotion],iframe[src*=player]');
  const av = q('video,audio'); const vids = q('video,iframe[src*=youtube],iframe[src*=vimeo],iframe[src*=dailymotion]');
  ['4.1', '4.2', '4.4', '4.5', '4.6', '4.7', '4.8', '4.9', '4.12'].forEach(i => set(i, media));
  set('4.3', vids); bad('4.3', 'check', q('video').filter(v => !v.querySelector('track[kind=captions],track[kind=subtitles]')), 'vidéo sans piste de sous-titres (<track>)');
  set('4.10', av); bad('4.10', 'nc', av.filter(e => e.autoplay && !e.muted), 'média sonore lancé automatiquement'); dec('4.10');
  set('4.11', av); bad('4.11', 'nc', av.filter(e => !e.controls && !e.closest('[class*=player i]')), 'média sans commandes natives'); dec('4.11');
  set('4.13', av);

  // 5 Tableaux
  const tabs = q('table'); const lay = tabs.filter(t => /^(presentation|none)$/.test(t.getAttribute('role') || '')); const dat = tabs.filter(t => !lay.includes(t));
  set('5.1', dat.filter(t => t.rows.length > 3 && (t.querySelectorAll('th').length > 2 || t.querySelector('[colspan],[rowspan]')))); set('5.2', dat.filter(t => t.querySelector('[colspan],[rowspan]')));
  const lt = set('5.3', lay); bad('5.3', 'nc', lt.filter(t => t.querySelector('th,caption,thead,tfoot,[headers],[scope]')), 'tableau de mise en forme contenant des éléments de données'); dec('5.3');
  set('5.4', dat); bad('5.4', 'check', dat.filter(t => !t.caption && !(t.getAttribute('aria-label') || t.getAttribute('aria-labelledby') || t.getAttribute('title'))), 'tableau de données sans titre (caption / aria-label)');
  set('5.5', dat.filter(t => t.caption || t.getAttribute('aria-label')));
  set('5.6', dat); bad('5.6', 'nc', dat.filter(t => !t.querySelector('th,[role=columnheader],[role=rowheader]')), 'tableau de données sans cellule d’en-tête (th)'); dec('5.6');
  set('5.7', dat.filter(t => t.querySelector('th')));
  set('5.8', lay.filter(t => t.querySelector('th,caption,thead')));

  // 6 Liens
  const links = set('6.1', q('a[href],[role=link]')); bad('6.1', 'nc', links.filter(a => !((a.textContent || '').trim() || name(a) || (a.querySelector('img[alt]:not([alt=""])'))) ), 'lien sans intitulé'); dec('6.1');
  set('6.2', links); bad('6.2', 'check', links.filter(a => /^(cliquez ici|ici|en savoir plus|lire la suite|voir plus|plus|more|click here|read more|lien|link)$/i.test((a.textContent || '').trim())), 'intitulé de lien générique');

  // 7 Scripts
  const scripted = q('[onclick],[onchange],[onkeydown],[onkeyup],[onmouseover],[onfocus]'); const roles = q('[role],[aria-expanded],[aria-haspopup],[aria-controls],[aria-live]');
  set('7.1', [...new Set([...scripted, ...roles])]); set('7.2', scripted.filter(e => /^(change|submit)$/.test('')) .concat(q('select[onchange],input[onchange]')));
  const clk = set('7.3', scripted.filter(e => e.hasAttribute('onclick') || e.hasAttribute('onkeydown')));
  bad('7.3', 'nc', clk.filter(e => !e.matches('a[href],button,input,select,textarea,summary,[tabindex],[role=button],[role=link]') && !e.closest('a[href],button')), 'élément cliquable non atteignable au clavier (ni tabindex ni rôle)'); dec('7.3');
  set('7.4', q('select[onchange],input[onchange],form[onchange]')); bad('7.4', 'check', q('select[onchange]'), 'changement de contexte possible à la sélection');
  set('7.5', q('[role=alert],[role=status],[role=log],[aria-live],[aria-atomic]'));

  // 8 Éléments obligatoires
  const root = [document.documentElement]; ['8.1', '8.2', '8.3', '8.4', '8.5', '8.6', '8.9', '8.10'].forEach(i => set(i, root));
  if (!document.doctype) bad('8.1', 'nc', root, 'aucun doctype'); dec('8.1');
  const ids = {}; q('[id]').forEach(e => { ids[e.id] = (ids[e.id] || 0) + 1; }); bad('8.2', 'nc', Object.keys(ids).filter(i => ids[i] > 1).map(i => document.getElementById(i)), 'identifiant (id) dupliqué'); dec('8.2');
  if (!out.meta.lang.trim()) bad('8.3', 'nc', root, 'attribut lang absent sur <html>'); dec('8.3');
  if (out.meta.lang && !/^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/i.test(out.meta.lang.trim())) bad('8.4', 'nc', root, 'code de langue invalide : ' + out.meta.lang); dec('8.4');
  if (!(document.title || '').trim()) bad('8.5', 'nc', root, 'titre de page vide'); dec('8.5');
  if ((document.title || '').trim() && /^(untitled|sans titre|accueil|home|document|page|index|new tab)$/i.test(document.title.trim())) bad('8.6', 'check', root, 'titre de page peu pertinent');
  const lg = set('8.7', q('[lang],[xml\\:lang]').filter(e => e !== document.documentElement)); set('8.8', lg);
  bad('8.8', 'nc', lg.filter(e => !/^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/i.test(e.getAttribute('lang') || '')), 'code de langue invalide');
  bad('8.9', 'nc', q('font,center,big,basefont,strike,blink,marquee,tt,acronym,applet'), 'balise obsolète / de présentation'); dec('8.9');
  set('8.10', q('[dir]'));

  // 9 Structuration
  const hs = set('9.1', q('h1,h2,h3,h4,h5,h6,[role=heading]'));
  if (!hs.length) bad('9.1', 'nc', body, 'aucun titre de section'); else { const lv = hs.map(h => +((h.tagName.match(/^H(\d)$/) || [])[1] || h.getAttribute('aria-level') || 2)); if (!lv.includes(1)) bad('9.1', 'check', hs.slice(0, 1), 'aucun titre de niveau 1'); for (let i = 1; i < lv.length; i++) if (lv[i] - lv[i - 1] > 1) { bad('9.1', 'nc', [hs[i]], `saut de niveau h${lv[i - 1]} → h${lv[i]}`); } hs.filter(h => !(h.textContent || '').trim()).forEach(h => bad('9.1', 'nc', [h], 'titre vide')); } dec('9.1');
  set('9.2', q('header,nav,main,footer,aside,[role=banner],[role=navigation],[role=main],[role=contentinfo]'));
  if (!q('main,[role=main]').length) bad('9.2', 'nc', body, 'aucune zone principale (<main>)'); dec('9.2');
  const li = set('9.3', q('ul,ol,dl,li')); bad('9.3', 'nc', q('li').filter(l => !l.closest('ul,ol,menu') && !/^(listitem|menuitem|option|tab)$/.test(l.getAttribute('role') || '')), 'élément li hors liste'); dec('9.3');
  set('9.4', q('blockquote,q')); bad('9.4', 'check', q('blockquote').filter(b => !b.closest('figure') && !b.getAttribute('cite')), 'citation sans source (cite / figcaption)');

  // 10 Présentation
  set('10.1', body); bad('10.1', 'nc', q('[bgcolor],[align],[valign],[border]:not(table):not(img),[cellspacing],[cellpadding],[hspace],[vspace]').concat(q('font')), 'attribut / balise de présentation HTML'); dec('10.1');
  ['10.2', '10.3', '10.5', '10.8', '10.9', '10.10', '10.12'].forEach(i => set(i, body));
  const vp = (q('meta[name=viewport]')[0] || {}).content || ''; set('10.4', body);
  if (/user-scalable\s*=\s*(no|0)/i.test(vp) || /maximum-scale\s*=\s*(0?\.\d+|1(\.0)?)\b/i.test(vp)) bad('10.4', 'nc', q('meta[name=viewport]'), 'zoom bloqué par la balise viewport'); dec('10.4');
  set('10.6', q('a[href]').filter(a => a.closest('p,li,td'))); set('10.7', q('a[href],button,input,select,textarea,[tabindex]'));
  set('10.11', body); const ov = document.documentElement.scrollWidth - document.documentElement.clientWidth; if (ov > 4) bad('10.11', 'check', body, `défilement horizontal (+${ov}px) à la largeur actuelle`);
  set('10.13', q('[title],[aria-haspopup],[onmouseover],[onmouseenter],[data-tooltip],[data-toggle=tooltip]').filter(vis)); set('10.14', q('[aria-haspopup],[onmouseover],[onmouseenter],[onfocus],details,[role=tooltip]'));

  // 11 Formulaires
  const fld = q('input:not([type=hidden]):not([type=submit]):not([type=button]):not([type=reset]):not([type=image]),select,textarea').filter(vis);
  set('11.1', fld); bad('11.1', 'nc', fld.filter(e => !name(e)), 'champ sans étiquette'); dec('11.1');
  set('11.2', fld.filter(e => name(e))); bad('11.2', 'check', fld.filter(e => /^(champ|field|input|texte|text|saisir|entrez)$/i.test(name(e))), 'étiquette générique');
  set('11.3', fld.filter(e => name(e))); set('11.4', fld.filter(e => name(e)));
  const grp = {}; fld.filter(e => /^(radio|checkbox)$/.test(e.type) && e.name).forEach(e => { (grp[e.type + ':' + e.name] = grp[e.type + ':' + e.name] || []).push(e); });
  const groups = Object.values(grp).filter(g => g.length > 1); set('11.5', groups.map(g => g[0])); bad('11.5', 'nc', groups.filter(g => !g[0].closest('fieldset,[role=group],[role=radiogroup]')).map(g => g[0]), 'groupe de cases / boutons radio sans fieldset');
  set('11.6', q('fieldset,[role=group],[role=radiogroup]')); bad('11.6', 'nc', q('fieldset').filter(f => !f.querySelector(':scope > legend') && !f.getAttribute('aria-label') && !f.getAttribute('aria-labelledby')), 'fieldset sans légende'); set('11.7', q('fieldset > legend'));
  set('11.8', q('select').filter(s => s.options.length > 8)); bad('11.8', 'check', q('select').filter(s => s.options.length > 8 && !s.querySelector('optgroup')), 'longue liste sans optgroup');
  const btn = set('11.9', q('button,input[type=submit],input[type=button],input[type=reset],[role=button]')); bad('11.9', 'nc', btn.filter(b => !(b.textContent || '').trim() && !name(b) && !b.querySelector('img[alt]:not([alt=""])')), 'bouton sans intitulé'); dec('11.9');
  set('11.10', q('[required],[aria-required=true],[aria-invalid]')); set('11.11', q('[required],[aria-invalid],[aria-errormessage],[aria-describedby]').filter(e => e.matches('input,select,textarea')));
  set('11.12', q('form').filter(f => f.querySelector('input[type=password],input[name*=pay i],input[name*=card i]') || /commande|paiement|checkout|payment/i.test(f.className + f.id + f.action)));
  const AC = /(^|[^a-z])(name|nom|prenom|first|last|email|e-mail|mail|tel|phone|zip|postal|city|ville|address|adresse|birth|naissance)([^a-z]|$)/i;
  const acf = set('11.13', fld.filter(e => /^(text|email|tel|date|search|url|number|)$/i.test(e.type) && AC.test((e.name || '') + ' ' + (e.id || '') + ' ' + name(e)))); bad('11.13', 'check', acf.filter(e => !e.getAttribute('autocomplete')), 'champ de données personnelles sans attribut autocomplete');

  // 12 Navigation
  const navs = q('nav,[role=navigation],[role=search],input[type=search],form[role=search]'); ['12.1', '12.2', '12.3', '12.4', '12.5'].forEach(i => set(i, navs.length ? navs : body));
  set('12.6', q('header,nav,main,footer,aside,[role=banner],[role=navigation],[role=main],[role=contentinfo],[role=complementary]'));
  const first = q('a[href]').slice(0, 6); const sk = first.find(a => /^#./.test(a.getAttribute('href') || '') && document.getElementById((a.getAttribute('href') || '').slice(1)));
  set('12.7', body); if (!sk) bad('12.7', 'check', first.slice(0, 1).length ? first.slice(0, 1) : body, 'aucun lien d’évitement vers le contenu dans les premiers liens'); dec('12.7');
  const tp = set('12.8', q('[tabindex]')); bad('12.8', 'nc', tp.filter(e => +e.getAttribute('tabindex') > 0), 'tabindex positif (ordre de tabulation forcé)');
  set('12.9', body); set('12.10', q('[accesskey]')); bad('12.10', 'check', q('[accesskey]'), 'raccourci clavier (accesskey) : vérifier la désactivation / modification');
  set('12.11', q('[aria-haspopup],[aria-expanded],details,[role=tooltip],[role=dialog]'));

  // 13 Consultation
  const mr = q('meta[http-equiv=refresh i]'); set('13.1', mr.length ? mr : body); bad('13.1', 'nc', mr.filter(m => /\d/.test(m.content || '')), 'rafraîchissement / redirection automatique (meta refresh)'); dec('13.1');
  const nw = set('13.2', q('a[target=_blank],area[target=_blank]')); bad('13.2', 'check', nw.filter(a => !/nouvel(le)?\s*(onglet|fenêtre)|new\s*(tab|window)|externe|external/i.test((a.textContent || '') + (a.getAttribute('title') || '') + (a.getAttribute('aria-label') || ''))), 'ouverture dans un nouvel onglet non signalée');
  const docs = q('a[href]').filter(a => /\.(pdf|docx?|xlsx?|pptx?|odt|ods|odp|zip|csv|epub)(\?|#|$)/i.test(a.getAttribute('href') || '')); ['13.3', '13.4'].forEach(i => set(i, docs));
  set('13.5', body); set('13.6', body); set('13.7', body);
  const anim = q('marquee,blink,[class*=carousel i],[class*=slider i],[class*=swiper i],[class*=slick i],video[autoplay],[class*=ticker i]').concat(q('*').filter(e => { const cs = getComputedStyle(e); return cs.animationName !== 'none' && cs.animationIterationCount === 'infinite'; }).slice(0, 30));
  set('13.8', anim); bad('13.8', 'check', anim, 'contenu en mouvement : vérifier le contrôle pause / arrêt'); set('13.9', body);
  ['13.10', '13.11', '13.12'].forEach(i => set(i, q('[draggable=true],[class*=swipe i],[class*=drag i],[class*=slider i],[class*=map i],canvas')));
  return out;
}

/** Critères pour lesquels « aucun élément concerné » = proposition « Non applicable ». */
const RGAA_NA_ABLE = new Set(['1.1', '1.2', '1.3', '1.4', '1.5', '1.6', '1.7', '1.8', '1.9', '2.1', '2.2', '4.1', '4.2', '4.3', '4.4', '4.5', '4.6', '4.7', '4.8', '4.9', '4.10', '4.11', '4.12', '4.13', '5.1', '5.2', '5.3', '5.4', '5.5', '5.6', '5.7', '5.8', '7.2', '7.3', '7.4', '7.5', '8.7', '8.8', '8.10', '9.4', '10.13', '10.14', '11.1', '11.2', '11.3', '11.4', '11.5', '11.6', '11.7', '11.8', '11.9', '11.10', '11.11', '11.12', '11.13', '6.1', '6.2', '7.1', '9.3', '10.6', '12.10', '12.11', '13.2', '13.3', '13.4', '13.8', '13.10', '13.11', '13.12']);

/** Méthode retenue par critère (affichée dans le tableau). */
const RGAA_METHODS = {
  auto: { icon: '🤖', label: 'Contrôle automatique + éléments listés' },
  na: { icon: '⚪', label: 'Aucun élément concerné : NA proposé' },
  ia: { icon: '🧠', label: 'Éléments listés, jugement assisté par IA' },
  guide: { icon: '🧭', label: 'Parcours guidé (test humain)' }
};

/** Complète les constats `det` (axe) avec les constats du collecteur pour les 106 critères. */
function rgaaFullDetect(ref, facts, det) {
  const rank = { manual: 0, na: 0, okauto: 1, check: 2, nc: 3 };
  ref.criteria.forEach(c => {
    const d = det[c.id] = det[c.id] || { st: 'manual', rules: [], n: 0, tooled: [] };
    const nc = facts.nc[c.id], ck = facts.check[c.id], n = facts.conc[c.id] || 0;
    d.concerned = n; d.items = (facts.items[c.id] || []).slice(0, 5); d.hasCheck = !!facts.decided[c.id] || d.tooled.length > 0;
    if (nc) { if (rank.nc > rank[d.st]) d.st = 'nc'; d.rules.push('qa-rgaa-' + c.id); d.n += nc.n; d.why = (d.why || []).concat(nc.why); d.fails = (d.fails || []).concat(nc.items); }
    else if (ck) { if (rank.check > rank[d.st]) d.st = 'check'; d.rules.push('qa-rgaa-' + c.id); d.n += ck.n; d.why = (d.why || []).concat(ck.why); d.fails = (d.fails || []).concat(ck.items); }
    else if (facts.decided[c.id] && n > 0 && d.st === 'manual') d.st = 'okauto';
    if (d.st === 'manual' && n === 0 && RGAA_NA_ABLE.has(c.id)) { d.st = 'na'; d.why = ['aucun élément concerné détecté sur la page']; }
    d.method = d.st === 'na' ? 'na' : (d.hasCheck && (d.st === 'nc' || d.st === 'okauto' || d.st === 'check')) ? 'auto' : (n > 0 ? 'ia' : 'guide');
    d.tooled = d.tooled.concat(facts.decided[c.id] ? ['qa-rgaa-' + c.id] : []);
  });
  return det;
}

/** Injecte le collecteur dans l'onglet et retourne les faits (nécessite l'accès à la page). */
async function rgaaCollect(tabId, scope) {
  const run1 = async (sel) => { const [inj] = await chrome.scripting.executeScript({ target: { tabId }, func: __rgaaCollect, args: [sel || ''] }); if (!inj || !inj.result) throw new Error('Collecte RGAA impossible (page inaccessible).'); return inj.result; };
  const page = await run1('');
  if (!scope) return page;
  // Bloc : les critères sont collectés dans le bloc ; ceux qui ne concernent que la page entière (thèmes 8, 12 et 13, et critères 9.1 et 9.2 : éléments obligatoires, structure du document, navigation, consultation) restent évalués sur la page.
  const blk = await run1(scope);
  if (blk.notFound) throw new Error('bloc introuvable : ' + scope);
  const PAGE_LEVEL = /^(8\.|9\.[12]$|12\.|13\.)/;
  for (const k of ['conc', 'items', 'nc', 'check', 'decided']) for (const id of Object.keys(page[k] || {})) if (PAGE_LEVEL.test(id)) { blk[k] = blk[k] || {}; blk[k][id] = page[k][id]; }
  blk.meta = { ...page.meta, scope };
  return blk;
}

/** Jugement assisté par IA : propose C / NC / NA / ? par lot de critères. Jamais appliqué sans validation humaine. */
async function rgaaAiPropose(ref, det, ids, onProgress) {
  const out = {}; const crit = (id) => ref.criteria.find(c => c.id === id);
  const batches = []; for (let i = 0; i < ids.length; i += 6) batches.push(ids.slice(i, i + 6));
  let done = 0;
  for (const b of batches) {
    const payload = b.map(id => { const c = crit(id), d = det[id] || {}; return { id, critere: c.title, tests: (c.tests || []).slice(0, 4).map(t => t.text.slice(0, 260)), elements_concernes: d.concerned || 0, exemples: (d.items || []).slice(0, 5).map(i => i.t + ' [' + i.sel + ']'), constats_outil: (d.why || []).slice(0, 3) }; });
    const sys = 'Tu es auditeur accessibilité RGAA 4.1. Pour chaque critère fourni, propose un jugement à partir UNIQUEMENT des éléments transmis : "C" (conforme), "NC" (non conforme), "NA" (non applicable) ou "?" (indécidable sans test humain). Sois prudent : en cas de doute réponds "?". Réponds en JSON strict : {"<id>":{"j":"C|NC|NA|?","why":"raison courte en français"}}';
    try {
      const r = await callLLM(sys, [{ role: 'user', content: JSON.stringify(payload) }], { maxTokens: 1500 });
      const j = parseJSON(typeof r === 'string' ? r : (r && (r.text || r.content)) || '');
      b.forEach(id => { const v = j[id]; if (v && /^(C|NC|NA|\?)$/.test(v.j)) out[id] = { j: v.j, why: String(v.why || '').slice(0, 220) }; });
    } catch (e) { out.__err = e.message; break; }
    done += b.length; onProgress && onProgress(done, ids.length);
  }
  return out;
}
