/* i18n-ui.js — sélecteur de langue (Options + popup) et génération des packs de langue par l’IA. */
(function () {
  'use strict';
  const I = self.qaI18n; if (!I) return;
  const $ = (id) => document.getElementById(id);
  const opts = () => I.LANGS.map((l) => `<option value="${l[0]}">${l[1]}${l[0] === 'fr' ? ' (origine)' : l[0] === 'en' ? ' (intégré)' : ''}</option>`).join('');
  const progText = (p) => p.error ? '❌ Traduction : ' + p.error : p.running ? `⏳ Traduction de l’outil : ${p.ok || 0}/${p.total} textes…` : `✔ Traduction terminée (${p.ok || 0} textes${p.fail ? ', ' + p.fail + ' à refaire' : ''}${p.stopped ? ', arrêtée' : ''}).`;
  const whyTxt = (r) => ({ noai: 'ℹ️ Aucune IA configurée et le traducteur local de Chrome n’est pas disponible : l’anglais intégré est complet ; pour les autres langues, configure une IA (Options → Modèle d’IA) ou importe un pack de langue.', 'noai-local': 'ℹ️ Aucune IA configurée et le traducteur local de Chrome ne gère pas cette langue : configure une IA (Options → Modèle d’IA) ou importe un pack.', 'noai-lazy': 'ℹ️ Sans IA, les textes sont traduits au fil de l’eau par le traducteur local de Chrome ; ouvre les Options pour une traduction complète.' }[r.why] || ('ℹ️ ' + r.why));
  function progress(cb) {
    try { chrome.storage.local.get('qaLangProg').then((o) => { const p = o.qaLangProg; cb(p && p.running && Date.now() - p.at < 180000 ? p : null); }); chrome.storage.onChanged.addListener((c, a) => { if (a === 'local' && c.qaLangProg) cb(c.qaLangProg.newValue || null); }); } catch (_) { /* hors extension */ }
  }
  // ---- Popup : petit sélecteur à côté de « Options »
  function popup() {
    const ob = $('optDirect'); if (!ob || $('qaLangPop')) return;
    const sel = document.createElement('select'); sel.id = 'qaLangPop'; sel.setAttribute('translate', 'no'); sel.title = 'Langue de l’outil'; sel.setAttribute('aria-label', 'Langue de l’outil');
    sel.style.cssText = 'width:auto;margin:0 0 6px 6px;padding:3px 6px;border-radius:8px'; sel.innerHTML = opts(); sel.value = I.lang;
    const st = document.createElement('div'); st.id = 'qaLangPopMsg'; st.className = 'meta'; st.style.cssText = 'font-size:11px;margin:0 0 6px'; st.hidden = true;
    sel.onchange = async () => { await I.setLang(sel.value); const r = await I.autoBuild(undefined, { local: false }); if (r && r.started) { st.hidden = false; st.textContent = '⏳ Traduction complète en cours (en arrière-plan)…'; } else if (r && r.why && r.why !== 'fr' && r.why !== 'complet') { st.hidden = false; st.textContent = whyTxt(r); } };
    ob.parentNode.insertBefore(sel, ob.nextSibling); ob.parentNode.insertBefore(st, sel.nextSibling);
    progress((p) => { st.hidden = !p; if (p) st.textContent = progText(p); });
    document.addEventListener('qa-lang', () => { sel.value = I.lang; });
  }
  // ---- Options
  function options() {
    const sel = $('qaLangSel'); if (!sel) return;
    sel.innerHTML = opts(); sel.value = I.lang;
    const info = $('langInfo'); const msg = $('langMsg'); const prog = $('langProg'); let ctl = null;
    const say = (t, bad) => { msg.textContent = t; msg.style.color = bad ? '#b91c1c' : ''; };
    const refresh = () => {
      sel.value = I.lang; const c = I.coverage(I.lang);
      if (I.lang === 'fr') info.textContent = 'Langue d’origine : rien à traduire.';
      else info.textContent = `Traduction ${I.info(I.lang)[2]} : interface essentielle ${c.core}/${c.coreTotal} · tous les textes ${c.all}/${c.allTotal}. ` + (I.lang === 'en' ? 'Le dictionnaire anglais intégré couvre déjà l’interface essentielle ; le pack IA complète le reste.' : 'Les textes sans traduction s’affichent en anglais (intégré), puis en français.');
      $('langBuild').disabled = I.lang === 'fr' || !!ctl; $('langExp').disabled = I.lang === 'fr'; $('langClear').disabled = I.lang === 'fr';
    };
    sel.onchange = async () => { await I.setLang(sel.value); refresh(); say(''); const r = await I.autoBuild(); if (r && r.started) say(`⏳ Traduction de tous les textes (${r.total}) lancée en arrière-plan : elle s’applique au fil de l’eau. Seuls les textes de l’outil sont envoyés à l’IA.`); else if (r && r.why && r.why !== 'fr' && r.why !== 'complet') say(whyTxt(r)); };
    progress((p) => { if (!p) return; prog.style.display = p.running ? '' : 'none'; prog.max = p.total || 1; prog.value = p.done || 0; $('langStop').disabled = !p.running; say(progText(p), !!p.error); refresh(); });
    $('langBuild').onclick = async () => {
      if (I.lang === 'fr') return;
      const scope = $('langScope').value; const todo = I.missing(I.lang, scope).length;
      if (!todo) { say('✅ Rien à compléter pour cette portée.'); return; }
      ctl = new AbortController(); $('langStop').disabled = false; prog.style.display = ''; prog.value = 0; prog.max = todo; refresh();
      say(`⏳ ${todo} textes à traduire par l’IA (≈ ${Math.ceil(todo / 50)} appels). Seuls les textes de l’outil sont envoyés.`);
      try {
        const r = await I.buildPack(I.lang, { scope, signal: ctl.signal, onProgress: (p) => { prog.value = p.done; say(`⏳ ${p.ok} traduits sur ${p.total}${p.fail ? ` · ${p.fail} à refaire` : ''}…`); } });
        say(`✔ ${r.done} textes traduits${r.fail ? ` · ${r.fail} non traduits (relance pour compléter)` : ''}${ctl.signal.aborted ? ' · arrêté' : ''}.`);
      } catch (e) { say('❌ ' + (e && e.message ? e.message : e) + ' — vérifie la clé et le modèle (Options → Modèle d’IA).', true); }
      ctl = null; $('langStop').disabled = true; prog.style.display = 'none'; refresh();
    };
    $('langStop').onclick = () => { if (ctl) ctl.abort(); I.stopBuild(); };
    $('langExp').onclick = () => {
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([I.exportPack(I.lang)], { type: 'application/json' })); a.download = `qa-agent-langue-${I.lang}.json`; a.click();
    };
    $('langImp').onclick = () => $('langFile').click();
    $('langFile').onchange = async (ev) => {
      const f = ev.target.files[0]; ev.target.value = ''; if (!f) return;
      try { const r = await I.importPack(await f.text()); say(`✔ Pack ${r.lang} importé : ${r.count} textes.`); } catch (e) { say('❌ ' + e.message, true); }
      refresh();
    };
    $('langClear').onclick = async () => { await I.clearPack(I.lang); say('🗑 Pack effacé (l’anglais intégré reste disponible).'); refresh(); };
    document.addEventListener('qa-lang', refresh);
    try { chrome.storage.onChanged.addListener((c) => { if (c.qaI18nCache) refresh(); }); } catch (_) { /* hors extension */ }
    I.ready.then(refresh); refresh();
  }
  const go = () => { popup(); options(); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => setTimeout(go, 50)); else setTimeout(go, 50);
})();
