// Enregistreur de démonstration — injecté dans l'onglet du site.
// Capture les clics, saisies, touche Entrée, sélections et l'état de la page, et les envoie au panneau.
// 🔒 Les champs mot de passe ne quittent jamais la page : leur valeur est remplacée par {{password}}.
(() => {
  if (window.top !== window) return;
  if (window.__QA_REC__) { window.__QA_REC__.resume && window.__QA_REC__.resume(); return; }

  const clean = (s, n = 80) => (s || '').replace(/\s+/g, ' ').trim().slice(0, n);
  const CSSE = (s) => (window.CSS && CSS.escape ? CSS.escape(s) : s);
  let on = false, badge = null, lastInput = null;

  function describe(el) {
    const tag = el.tagName.toLowerCase();
    return {
      tag, role: el.getAttribute('role') || '', type: el.getAttribute('type') || '',
      text: clean(el.innerText || ''), label: clean(el.getAttribute('aria-label') || el.getAttribute('title') || (el.labels && el.labels[0] ? el.labels[0].innerText : '')),
      placeholder: el.getAttribute('placeholder') || '', testid: el.getAttribute('data-testid') || '', name: el.getAttribute('name') || '', id: el.id || ''
    };
  }
  function locatorFor(el) {
    const d = describe(el);
    const nth = (sel, pw) => { const all = [...document.querySelectorAll(sel)]; return all.length > 1 ? `${pw}.nth(${all.indexOf(el)})` : pw; };
    if (d.testid) return nth(`[data-testid="${CSSE(d.testid)}"]`, `page.getByTestId(${JSON.stringify(d.testid)})`);
    if (d.id && /^[\w-]{1,40}$/.test(d.id)) return `page.locator('#${d.id}')`;
    if (d.placeholder) return `page.getByPlaceholder(${JSON.stringify(d.placeholder)})`;
    const role = d.role || (d.tag === 'a' ? 'link' : d.tag === 'button' ? 'button' : ['input', 'textarea'].includes(d.tag) ? 'textbox' : '');
    const name = d.label || d.text;
    if (role && name) return `page.getByRole('${role}', { name: ${JSON.stringify(name)}, exact: true })`;
    if (name) return `page.getByText(${JSON.stringify(name)}, { exact: true })`;
    return d.tag;
  }
  const target = (el) => el.closest('a,button,input,select,textarea,label,[role=button],[role=link],[role=tab],[role=checkbox],[role=option],[onclick]') || el;
  const pageState = () => ({
    url: location.href, title: document.title,
    h1: clean((document.querySelector('h1') || {}).innerText || '', 120),
    text: clean((document.querySelector('main') || document.body).innerText, 400)
  });
  const send = (ev) => { try { chrome.runtime.sendMessage({ type: 'rec:event', ev: { ...ev, ts: Date.now() } }); } catch (_) { /* panneau fermé */ } };
  function after(kind) { setTimeout(() => { if (on) send({ kind: 'state', after: kind, ...pageState() }); }, 900); }

  function flushInput() {
    if (!lastInput) return;
    const el = lastInput; lastInput = null;
    const isPwd = el.type === 'password';
    send({ kind: 'type', el: describe(el), locator: locatorFor(el), value: isPwd ? '{{password}}' : String(el.value).slice(0, 300), secret: isPwd, url: location.href });
  }

  const onClick = (e) => {
    if (!on || !e.isTrusted) return;
    const el = target(e.target);
    if (el.matches('input:not([type=checkbox]):not([type=radio]):not([type=submit]):not([type=button]),textarea,select')) return; // la saisie suffit
    flushInput();
    send({ kind: 'click', el: describe(el), locator: locatorFor(el), url: location.href, href: el.getAttribute && el.getAttribute('href') || '' });
    after('click');
  };
  const onInput = (e) => { if (on && e.target.matches('input,textarea')) lastInput = e.target; };
  const onChange = (e) => {
    if (!on) return;
    if (e.target.matches('select')) {
      const opt = e.target.options[e.target.selectedIndex];
      send({ kind: 'select', el: describe(e.target), locator: locatorFor(e.target), value: opt ? clean(opt.text) : e.target.value, url: location.href }); after('select');
    } else if (e.target.matches('input[type=checkbox],input[type=radio]')) {
      send({ kind: 'check', el: describe(e.target), locator: locatorFor(e.target), value: e.target.checked, url: location.href });
    } else if (e.target === lastInput) flushInput();
  };
  const onKey = (e) => {
    if (!on || e.key !== 'Enter' || !e.isTrusted) return;
    flushInput();
    send({ kind: 'press', key: 'Enter', el: describe(e.target), locator: locatorFor(e.target), url: location.href }); after('enter');
  };

  function showBadge() {
    if (badge) return;
    badge = document.createElement('div');
    badge.textContent = '● Enregistrement QA Agent';
    badge.style.cssText = 'position:fixed;top:8px;left:50%;transform:translateX(-50%);z-index:2147483647;background:#e31e24;color:#fff;font:600 12px system-ui;padding:4px 12px;border-radius:12px;box-shadow:0 2px 8px #0004;pointer-events:none';
    document.documentElement.appendChild(badge);
  }
  function start() {
    if (on) return; on = true; showBadge();
    document.addEventListener('click', onClick, true);
    document.addEventListener('input', onInput, true);
    document.addEventListener('change', onChange, true);
    document.addEventListener('keydown', onKey, true);
    send({ kind: 'page', ...pageState() });
  }
  function stop() {
    flushInput(); on = false;
    document.removeEventListener('click', onClick, true);
    document.removeEventListener('input', onInput, true);
    document.removeEventListener('change', onChange, true);
    document.removeEventListener('keydown', onKey, true);
    if (badge) { badge.remove(); badge = null; }
  }
  // SPA : changement d'URL sans rechargement
  let lastUrl = location.href;
  setInterval(() => { if (on && location.href !== lastUrl) { lastUrl = location.href; flushInput(); setTimeout(() => send({ kind: 'page', ...pageState() }), 700); } }, 400);

  window.__QA_REC__ = { start, stop, resume: start };
  chrome.runtime.onMessage.addListener((msg, _s, reply) => {
    if (msg.type === 'rec:start') { start(); reply(true); }
    if (msg.type === 'rec:stop') { stop(); reply(true); }
    if (msg.type === 'rec:ping') reply(on);
  });
})();
