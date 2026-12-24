// Côté page : photographie les éléments interactifs et exécute les actions de l'agent de façon visible.
(() => {
  if (window.__QA_AGENT__) return;
  window.__QA_AGENT__ = true;
  // Page principale : répond aux messages « normaux » ; cadre (iframe) : uniquement aux messages ciblés inFrame.
  const IS_TOP = window.top === window;

  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  const isVisible = (el) => {
    if (!el || !el.getClientRects().length) return false;
    const s = getComputedStyle(el);
    return s.visibility !== 'hidden' && s.display !== 'none' && parseFloat(s.opacity) > 0;
  };
  const clean = (s, n = 70) => (s || '').replace(/\s+/g, ' ').trim().slice(0, n);
  const CSS = (s) => (window.CSS && CSS.escape ? CSS.escape(s) : s);

  const INTERACTIVE = 'a[href],button,input:not([type=hidden]),select,textarea,[role=button],[role=link],[role=tab],[role=checkbox],[role=menuitem],[role=option],[contenteditable=true]';

  /** Champ secret (mot de passe, carte, code…) : sa valeur ne sort jamais de la page (ni vers l'IA, ni dans les journaux). */
  const SECRET_NAME = /pass|pwd|mdp|secret|token|cvv|cvc|iban|card.?num|num.?carte|otp|one.?time|code.?s[ée]cu/i;
  const isSecretField = (el) => {
    if (!el || !/^(input|textarea)$/i.test(el.tagName || '')) return false;
    const t = (el.getAttribute('type') || '').toLowerCase(); const ac = (el.getAttribute('autocomplete') || '').toLowerCase();
    return t === 'password' || /^cc-|one-time-code|current-password|new-password/.test(ac) || SECRET_NAME.test((el.name || '') + ' ' + (el.id || ''));
  };
  function describe(el) {
    const tag = el.tagName.toLowerCase();
    return {
      tag,
      role: el.getAttribute('role') || '',
      type: el.getAttribute('type') || '',
      text: isSecretField(el) ? '' : clean(el.innerText || el.value || ''),
      label: clean(el.getAttribute('aria-label') || el.getAttribute('title') || (el.labels && el.labels[0] ? el.labels[0].innerText : '')),
      placeholder: el.getAttribute('placeholder') || '',
      testid: el.getAttribute('data-testid') || '',
      name: el.getAttribute('name') || '',
      href: tag === 'a' ? (el.getAttribute('href') || '').slice(0, 80) : '',
      disabled: el.disabled || el.getAttribute('aria-disabled') === 'true',
      inViewport: (() => { const r = el.getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight; })()
    };
  }

  function snapshot(focus) {
    document.querySelectorAll('[data-qa-ref]').forEach(e => e.removeAttribute('data-qa-ref'));
    // Chaque élément est décrit UNE fois (le tri appelait describe() à chaque comparaison : lent sur les grandes pages)
    const described = [...document.querySelectorAll(INTERACTIVE)].filter(isVisible).map(el => ({ el, d: describe(el) }));
    // priorité : visibles dans le viewport, puis le reste (ordre du document conservé) ; plafond pour limiter les tokens
    const ordered = described.filter(x => x.d.inViewport).concat(described.filter(x => !x.d.inViewport)).slice(0, 160);
    let fEls = [], fInfo = [];
    (Array.isArray(focus) ? focus : []).slice(0, 5).forEach(sel => { try { const l = [...document.querySelectorAll(sel)]; fEls = fEls.concat(l); const f = l[0]; fInfo.push({ sel, found: !!f, tag: f ? f.tagName.toLowerCase() + (f.type ? ':' + f.type : '') : '', text: f ? String(f.value || f.innerText || f.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim().slice(0, 80) : '' }); } catch (_) { fInfo.push({ sel, found: false, tag: '', text: '', bad: true }); } });
    const elements = ordered.map(({ el, d }, i) => { el.setAttribute('data-qa-ref', String(i)); const inF = fEls.length && fEls.some(f => f === el || f.contains(el)); return { ref: i, ...d, ...(inF ? { inFocus: true } : {}) }; });
    return {
      focus: fInfo,
      url: location.href,
      title: document.title,
      login: loginHint(),
      elements,
      text: clean(document.body.innerText, 3500)
    };
  }

  // Description d'un élément AGI (export Playwright) : + position parmi les éléments de même balise dont le libellé contient le sien (strict mode Playwright)
  function describeAct(el) {
    const d = describe(el); d.id = el.id || '';
    const name = (d.label || d.text || '').replace(/\s+/g, ' ').trim().toLowerCase();
    if (!name || /^(input|textarea|select)$/.test(d.tag)) return d;
    try {
      const all = [...document.querySelectorAll(d.tag)].filter(x => { const dx = describe(x); return (dx.label || dx.text || '').replace(/\s+/g, ' ').trim().toLowerCase().includes(name); });
      if (all.length > 1) { d.nth = all.indexOf(el); d.same = all.length; }
    } catch (_) { /* position inconnue */ }
    return d;
  }
  // Meilleur locator Playwright pour l'export
  function locatorFor(el) {
    const d = describe(el);
    const nth = (sel, pw) => {
      const all = [...document.querySelectorAll(sel)];
      return all.length > 1 ? `${pw}.nth(${all.indexOf(el)})` : pw;
    };
    if (d.testid) return { pw: nth(`[data-testid="${CSS(d.testid)}"]`, `page.getByTestId(${JSON.stringify(d.testid)})`), css: `[data-testid="${d.testid}"]` };
    if (el.id && /^[\w-]{1,40}$/.test(el.id)) return { pw: `page.locator('#${el.id}')`, css: '#' + el.id };
    if (d.placeholder) return { pw: `page.getByPlaceholder(${JSON.stringify(d.placeholder)})`, css: `[placeholder="${d.placeholder}"]` };
    const role = d.role || (d.tag === 'a' ? 'link' : d.tag === 'button' ? 'button' : ['input', 'textarea'].includes(d.tag) ? 'textbox' : '');
    const name = d.label || d.text;
    // Position parmi les éléments de même balise et même nom accessible (évite de toujours viser le 1er)
    const same = name ? [...document.querySelectorAll(d.tag)].filter(x => { const dx = describe(x); return (dx.label || dx.text) === name; }) : [];
    const pick = same.length > 1 ? `.nth(${same.indexOf(el)})` : '';
    if (role && name) return { pw: `page.getByRole('${role}', { name: ${JSON.stringify(name)}, exact: true })${pick}`, css: null };
    if (name) return { pw: `page.getByText(${JSON.stringify(name)}, { exact: true })${pick}`, css: null };
    return { pw: `page.locator('${d.tag}').first() /* TODO locator */`, css: null };
  }

  async function highlight(el, label, ms) {
    if (!ms) { el.scrollIntoView({ block: 'center', behavior: 'auto' }); return; } // mode rapide : pas de surlignage
    el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    await sleep(Math.min(350, ms));
    const r = el.getBoundingClientRect();
    const box = document.createElement('div');
    box.style.cssText = `position:fixed;left:${r.left - 4}px;top:${r.top - 4}px;width:${r.width + 8}px;height:${r.height + 8}px;border:3px solid #7c3aed;border-radius:8px;background:#7c3aed22;z-index:2147483646;pointer-events:none;transition:opacity .3s`;
    const tag = document.createElement('div');
    tag.textContent = '🤖 ' + label;
    tag.style.cssText = 'position:absolute;top:-24px;left:-3px;background:#7c3aed;color:#fff;font:600 12px system-ui;padding:2px 8px;border-radius:6px;white-space:nowrap';
    box.appendChild(tag);
    document.documentElement.appendChild(box);
    await sleep(ms);
    box.style.opacity = '0';
    setTimeout(() => box.remove(), 300);
  }

  function byRef(ref) {
    const el = document.querySelector(`[data-qa-ref="${ref}"]`);
    if (!el) throw new Error('Élément ref=' + ref + ' introuvable (page modifiée ?)');
    return el;
  }

  /** Indice pour l'agent (aucun refus de saisie) : la page affichée est-elle une page de connexion ? = un champ e-mail / identifiant + un champ mot de passe (+ bouton),
   *  ou, en deux étapes, l'e-mail seul avec « Continuer ». Les refs sont celles de l'instantané courant (null si l'élément n'y figure pas). */
  function loginHint() {
    const ref = (el) => { const v = el && el.getAttribute('data-qa-ref'); return v == null ? null : Number(v); };
    const BTN = 'button, input[type="submit"], input[type="button"], a[href], [role="button"]';
    const LOGINRE = /se connecter|me connecter|connectez|connexion|identifi|login|log in|sign in|connecter|valider|continuer|suivant/i, SIGNRE = /s.inscrire|cr[ée]er (un |votre |mon )?compte|inscription|register|sign up/i;
    const scopeOf = (f) => { let sc = f.closest('form') || f.closest('[role="dialog"], [aria-modal="true"], dialog'); if (sc) return sc; let n = f.parentElement; while (n && n !== document.body && ![...n.querySelectorAll(BTN)].some(isVisible)) n = n.parentElement; return n || document.body; };
    const txtOf = (b) => (b.textContent || b.value || b.getAttribute('aria-label') || '').trim();
    const btnOf = (sc) => { const bs = [...sc.querySelectorAll(BTN)].filter(isVisible); return bs.find(b => LOGINRE.test(txtOf(b)) && !SIGNRE.test(txtOf(b))) || sc.querySelector('button[type="submit"], input[type="submit"]') || bs.find(b => b.tagName === 'BUTTON' && txtOf(b) && !SIGNRE.test(txtOf(b))) || null; };
    const idOf = (sc, pw) => { const t = [...sc.querySelectorAll('input:not([type=password]):not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=submit]):not([type=button]):not([type=search]), input:not([type])')].filter(i => i !== pw && isVisible(i)); return t.find(i => i.type === 'email' || /mail|user|identif|login|utilisateur|pseudo/i.test([i.name, i.id, i.placeholder, i.getAttribute('aria-label'), i.getAttribute('autocomplete')].join(' '))) || (sc !== document.body && t.length === 1 ? t[0] : null); };
    const pws = [...document.querySelectorAll('input[type="password"]')].filter(isVisible);
    const pwScore = (p) => { const sc = scopeOf(p), bt = btnOf(sc); return (bt && LOGINRE.test(txtOf(bt)) && !SIGNRE.test(txtOf(bt)) ? 5 : 0) - ([...sc.querySelectorAll('input[type="password"]')].filter(isVisible).length > 1 ? 8 : 0) + (/connexion|se connecter|identifi|connectez/i.test((sc.innerText || '').slice(0, 400)) ? 3 : 0) - (sc.closest('footer') ? 6 : 0); };
    const pw = pws.sort((x, y) => pwScore(y) - pwScore(x))[0];
    if (pw) { const sc = scopeOf(pw), em = idOf(sc, pw), bt = btnOf(sc); return { kind: em ? 'email+password' : 'password', emailRef: ref(em), passwordRef: ref(pw), buttonRef: ref(bt), buttonLabel: bt ? clean(bt.textContent || bt.value || '', 40) : '' }; }
    const em = [...document.querySelectorAll('input[type="email"]')].find(i => isVisible(i) && !i.closest('footer, [class*="newsletter" i], [id*="newsletter" i]'));
    if (em) { const sc = scopeOf(em); if (/connexion|se connecter|identifi|connectez|bon retour|log ?in|sign ?in/i.test((sc.innerText || '').slice(0, 500)) && !/newsletter/i.test(sc.innerText || '')) { const bt = btnOf(sc); return { kind: 'email-only', emailRef: ref(em), passwordRef: null, buttonRef: ref(bt), buttonLabel: bt ? clean(bt.textContent || bt.value || '', 40) : '' }; } }
    return null;
  }
  // Options d'exécution (Options → Données d'exécution) lues à chaque action
  async function execOpts() {
    const d = { clearBefore: true, actionDelay: 0, typeDelay: 0 };
    try {
      const { execData = {} } = await chrome.storage.local.get('execData');
      return {
        clearBefore: execData.clearBefore !== false,
        actionDelay: Math.min(5000, Math.max(0, Number(execData.actionDelay) || 0)),
        typeDelay: Math.min(500, Math.max(0, Number(execData.typeDelay) || 0))
      };
    } catch (_) { return d; }
  }
  async function typeInto(el, text, delay) {
    el.focus();
    const ex = await execOpts();
    const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
    if (!setter) { el.textContent = text; el.dispatchEvent(new Event('input', { bubbles: true })); return; }
    if (ex.clearBefore) { setter.call(el, ''); el.dispatchEvent(new Event('input', { bubbles: true })); }
    for (const ch of text) {
      setter.call(el, el.value + ch);
      el.dispatchEvent(new InputEvent('input', { bubbles: true, data: ch, inputType: 'insertText' }));
      const charMs = ex.typeDelay ? ex.typeDelay : (delay ? Math.max(25, delay / 20) : 0);
      if (charMs) await sleep(charMs);
    }
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }

  function pressKey(el, key) {
    const target = el || document.activeElement || document.body;
    const codes = { Enter: 13, Escape: 27, Tab: 9 };
    for (const type of ['keydown', 'keypress', 'keyup']) {
      target.dispatchEvent(new KeyboardEvent(type, { key, code: key, keyCode: codes[key] || 0, which: codes[key] || 0, bubbles: true }));
    }
    if (key === 'Enter' && target.form) target.form.requestSubmit?.();
  }

  // Les actions qui peuvent naviguer répondent AVANT d'agir, sinon la réponse serait perdue au déchargement.
  async function act(a, slowMo, respond) {
    const exa = await execOpts();
    if (exa.actionDelay && a.type !== 'wait') await sleep(exa.actionDelay);
    switch (a.type) {
      case 'click': {
        const el = byRef(a.ref);
        await highlight(el, 'Clic : ' + clean(describe(el).label || describe(el).text, 40), slowMo);
        respond({ ok: true, locator: locatorFor(el).pw, desc: describeAct(el) });
        await sleep(50);
        // Lien qui s'ouvrirait dans un nouvel onglet (ex. lien de confirmation d'un e-mail) : on reste dans l'onglet piloté
        const link = el.closest('a[target]');
        if (link && link.target !== '_self') { link.target = '_top'; }
        el.click();
        return;
      }
      case 'type': {
        const el = byRef(a.ref);
        const d = describeAct(el); d.text = ''; // description avant saisie (pour le rejeu sans IA)
        await highlight(el, 'Saisie' + (a.secret ? ' (masquée)' : ' : ' + clean(a.text, 30)), slowMo);
        await typeInto(el, a.text, slowMo);
        const loc = locatorFor(el).pw;
        if (a.enter) { respond({ ok: true, locator: loc, desc: d }); await sleep(50); pressKey(el, 'Enter'); return; }
        return respond({ ok: true, locator: loc, desc: d });
      }
      case 'select': {
        const el = byRef(a.ref);
        await highlight(el, 'Choix : ' + a.value, slowMo);
        const opt = [...el.options].find(o => o.value === a.value || clean(o.text) === a.value);
        if (!opt) throw new Error('Option « ' + a.value + ' » absente');
        el.value = opt.value;
        el.dispatchEvent(new Event('change', { bubbles: true }));
        return respond({ ok: true, locator: locatorFor(el).pw, value: opt.value, desc: describeAct(el) });
      }
      case 'press_key': {
        respond({ ok: true });
        await sleep(50);
        pressKey(null, a.key || 'Enter');
        return;
      }
      case 'scroll': {
        window.scrollBy({ top: (a.direction === 'up' ? -1 : 1) * innerHeight * 0.8, behavior: slowMo ? 'smooth' : 'auto' });
        await sleep(slowMo ? 600 : 100);
        return respond({ ok: true });
      }
      case 'assert': {
        let passed = false, locator = null;
        if (a.kind === 'url') passed = location.href.toLowerCase().includes(String(a.value).toLowerCase());
        else if (a.kind === 'text') passed = document.body.innerText.toLowerCase().includes(String(a.value).toLowerCase());
        else if (a.kind === 'visible') {
          const el = byRef(a.ref);
          passed = isVisible(el);
          locator = locatorFor(el).pw; a.__desc = describeAct(el);
          if (passed) await highlight(el, 'Vérifié', slowMo / 2);
        }
        return respond({ ok: true, passed, locator, url: location.href, desc: a.__desc });
      }
      default:
        throw new Error('Action inconnue : ' + a.type);
    }
  }


  /** Textes visibles de la page (wording) : libellés, titres, boutons, messages, placeholders. */
  function pageTexts() {
    const out = []; const seen = new Set();
    const push = (t) => { t = String(t || '').replace(/\s+/g, ' ').trim(); if (t && t.length <= 300 && !seen.has(t)) { seen.add(t); out.push(t); } };
    const visible = (el) => { const r = el.getBoundingClientRect(); if (!r.width || !r.height) return false; const cs = getComputedStyle(el); return cs.visibility !== 'hidden' && cs.display !== 'none' && +cs.opacity !== 0; };
    const walker = document.createTreeWalker(document.body || document.documentElement, NodeFilter.SHOW_ELEMENT);
    let el = walker.currentNode, n = 0;
    while (el && n < 6000) {
      n++;
      if (!/^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE|SVG)$/i.test(el.tagName) && visible(el)) {
        const own = [...el.childNodes].filter(c => c.nodeType === 3).map(c => c.textContent).join(' ');
        if (own.trim()) {
          // Élément « feuille de texte » : on prend son texte complet (gère <b>, <span> imbriqués dans une phrase)
          const inline = [...el.children].every(c => /^(B|I|EM|STRONG|SPAN|A|SMALL|SUP|SUB|BR|ABBR|MARK|U)$/i.test(c.tagName));
          push(inline ? el.innerText : own);
        }
        if (el.placeholder) push(el.placeholder);
        if (el.getAttribute && el.getAttribute('aria-label') && !el.innerText) push(el.getAttribute('aria-label'));
        if (el.tagName === 'INPUT' && /^(submit|button)$/i.test(el.type) && el.value) push(el.value);
        if (el.tagName === 'IMG' && el.alt) push(el.alt);
      }
      el = walker.nextNode();
    }
    return { url: location.href, title: document.title, texts: out.slice(0, 600) };
  }

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (!msg || !String(msg.type || '').startsWith('agent:')) return;
    if (!!msg.inFrame === IS_TOP) return;
    if (msg.type === 'agent:ping') { sendResponse('pong'); return; }
    if (msg.type === 'agent:texts') { sendResponse(pageTexts()); return; }
    if (msg.type === 'agent:snapshot') { const s = snapshot(msg.focus); s.frameSize = [innerWidth, innerHeight]; sendResponse(s); return; }
    if (msg.type === 'agent:act') {
      let done = false;
      const respond = (r) => { if (!done) { done = true; sendResponse(r); } };
      act(msg.action, msg.slowMo ?? 700, respond).catch(e => respond({ ok: false, error: e.message }));
      return true;
    }
  });
})();
