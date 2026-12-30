// 🧪 Mock réseau — « dis-le en français » : détecte les API de la page (appels observés) et crée les règles à partir d'une phrase.
// Analyse 100 % locale (mots-clés, aucune IA, rien n'est envoyé) ; les règles proposées sont montrées et validées avant d'être ajoutées.
(function () {
  const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const SYN = { panier: 'cart basket panier', produit: 'product article item produit', produits: 'product article item produit', connexion: 'login auth signin token session connexion', compte: 'account user customer member compte', commande: 'order commande', commandes: 'order commande', paiement: 'payment checkout pay paiement', recherche: 'search recherche suggest', livraison: 'delivery shipping slot livraison creneau', creneau: 'slot creneau delivery', adresse: 'address adresse', magasin: 'store shop magasin', courses: 'courses list cart', liste: 'list liste', promo: 'promo offer coupon', favoris: 'favorite wishlist favoris', fidelite: 'loyalty fidelite', utilisateur: 'user customer utilisateur', client: 'customer client user' };
  const STOP = new Set('le la les un une des de du d l et ou sur pour quand que qui api appel appels requete requetes avec sans vers dans en au aux ce cet cette ces je veux fais fait mets mettre simule simuler renvoie renvoyer reponds repondre reponse erreur serveur vide liste lente lent timeout page site'.split(' '));
  const num = (m) => (m ? +m[1].replace(',', '.') : null);
  const patOf = (u) => (typeof mkPattern === 'function' ? mkPattern(u) : '*' + u + '*');
  function pathOf(u) { try { return new URL(u).pathname; } catch (_) { return String(u); } }
  /** Corps « liste vide » calqué sur la vraie réponse observée quand elle est connue. */
  function emptyBody(seen) {
    try { const j = JSON.parse(seen && seen.body); if (Array.isArray(j)) return '[]'; if (j && typeof j === 'object') { const o = {}; Object.keys(j).forEach((k) => { o[k] = Array.isArray(j[k]) ? [] : (typeof j[k] === 'number' && /total|count|nb|size/i.test(k) ? 0 : j[k]); }); return JSON.stringify(o); } } catch (_) { /* corps inconnu */ }
    return '[]';
  }
  function parseClause(raw, seen) {
    const t = norm(raw), out = { notes: [], rules: [] };
    // ----- action -----
    let r = null; const jm = raw.match(/\{[\s\S]*\}|\[[\s\S]*\]/);
    const st = (t.match(/\b(?:erreur|code|statut|status|http)?\s*([1-5]\d\d)\b/) || [])[1];
    const sec = num(t.match(/(\d+(?:[.,]\d+)?)\s*(?:s\b|sec|seconde)/)), ms = num(t.match(/(\d+)\s*ms\b/));
    const dly = ms != null ? ms : sec != null ? Math.round(sec * 1000) : null;
    const redir = raw.match(/redirig\w*\s+(?:vers\s+)?(https?:\/\/\S+)/i);
    if (redir) r = { action: 'redirect', redirect: redir[1], note: 'Redirection' };
    else if (/timeout|delai depasse|ne repond (?:pas|plus)|time out/.test(t)) r = { action: 'fail', error: 'TimedOut', note: 'Timeout' };
    else if (/hors.?ligne|offline|plus de reseau|coupure|coupe\b|reseau coupe|panne reseau|echoue|echec|injoignable/.test(t)) r = { action: 'fail', error: /hors.?ligne|offline|plus de reseau/.test(t) ? 'InternetDisconnected' : 'Failed', note: 'Panne réseau' };
    else if (/introuvable|not found|n.?existe pas/.test(t)) r = { action: 'mock', status: 404, body: '{"error":"Introuvable"}', note: 'Erreur 404' };
    else if (/interdit|forbidden|acces refuse/.test(t)) r = { action: 'mock', status: 403, body: '{"error":"Accès interdit"}', note: 'Erreur 403' };
    else if (/non autorise|unauthorized|session expiree|deconnect|token expire/.test(t)) r = { action: 'mock', status: 401, body: '{"error":"Non autorisé"}', note: 'Erreur 401' };
    else if (/trop de requetes|rate.?limit|quota/.test(t)) r = { action: 'mock', status: 429, body: '{"error":"Trop de requêtes"}', note: 'Erreur 429' };
    else if (/maintenance|indisponible|surcharge/.test(t)) r = { action: 'mock', status: 503, body: '{"error":"Service indisponible"}', note: 'Erreur 503' };
    else if (/\bvide\b|aucun resultat|aucune donnee|liste vide|rien a afficher|empty/.test(t)) r = { action: 'mock', status: 200, body: '[]', note: 'Réponse vide', _empty: true };
    else if (st) r = { action: 'mock', status: +st, body: +st >= 400 ? `{"error":"Erreur ${st} simulée"}` : '{}', note: 'Erreur ' + st };
    else if (/erreur|plante|plantage|bug|en panne|ko\b|crash/.test(t)) r = { action: 'mock', status: 500, body: '{"error":"Erreur serveur simulée"}', note: 'Erreur 500' };
    else if (/\blent|lenteur|ralenti|retard|attend|delai|latence|met du temps/.test(t) || dly != null) r = { action: 'delay', delay: dly != null ? dly : 3000, note: 'Lenteur' };
    if (!r && jm) r = { action: 'mock', status: 200, body: '{}', note: 'Réponse personnalisée' };
    if (!r) { out.notes.push(`Action non comprise : « ${raw.trim().slice(0, 70)} » (ex. « erreur 500 », « liste vide », « timeout », « lent 5 s », « hors ligne », « redirige vers https://… »).`); return out; }
    if (jm && r.action === 'mock') { try { JSON.parse(jm[0]); r.body = jm[0]; r.note = 'Réponse personnalisée'; r._empty = false; } catch (_) { out.notes.push('Le JSON donné n’est pas valide : réponse standard utilisée.'); } }
    const msg = raw.match(/(?:message|texte)\s*[«"“]\s*([^»"”]+)[»"”]/i); if (msg && r.action === 'mock') { r.body = JSON.stringify({ message: msg[1] }); r.note = 'Message : ' + msg[1].slice(0, 30); }
    if (dly != null && r.action === 'mock') r.delay = dly;
    // ----- méthode -----
    const mm = raw.match(/\b(GET|POST|PUT|PATCH|DELETE)\b/); const method = mm ? mm[1] : 'ANY';
    // ----- cibles -----
    const all = /toutes? les (?:api|appels|requetes)|tout le reseau|n.?importe quel appel/.test(t);
    const explicit = [...raw.matchAll(/(https?:\/\/[^\s,;»”"]+|\/[\w\-./*{}%:]{2,})/g)].map((x) => x[1]).filter((x) => !/^https?:\/\/\S+$/.test(x) || !(redir && redir[1] === x));
    let targets = [];
    if (explicit.length) targets = explicit.map((u) => ({ url: /^https?:/.test(u) ? '*' + pathOf(u) + '*' : (u.includes('*') ? u : '*' + u + '*'), seen: seen.find((c) => pathOf(c.url).includes(pathOf(u))) }));
    else if (all) { const uniq = new Map(); seen.forEach((c) => { const p = patOf(c.url); if (!uniq.has(p)) uniq.set(p, c); }); targets = [...uniq].map(([url, c]) => ({ url, seen: c })); }
    else {
      const words = t.split(/[^a-z0-9]+/).filter((w) => w.length >= 3 && !STOP.has(w) && !/^\d+$/.test(w));
      const keys = [...new Set(words.flatMap((w) => (SYN[w] || w).split(' ')))];
      const scored = seen.map((c) => { const p = norm(pathOf(c.url)); const s = keys.filter((k) => p.includes(k)).length; return { c, s }; }).filter((x) => x.s > 0);
      const best = Math.max(0, ...scored.map((x) => x.s));
      const uniq = new Map(); scored.filter((x) => x.s === best).forEach((x) => { const p = patOf(x.c.url); if (!uniq.has(p)) uniq.set(p, x.c); });
      targets = [...uniq].map(([url, c]) => ({ url, seen: c }));
      if (!targets.length) { out.notes.push(`Aucun appel observé ne correspond à « ${raw.trim().slice(0, 60)} ». Clique « 🔍 Détecter les API de la page », utilise le site, puis recommence — ou écris le chemin (ex. « /api/panier »).`); return out; }
    }
    targets.slice(0, 12).forEach((tg) => {
      const x = { ...r }; delete x._empty; if (r._empty && !jm) x.body = emptyBody(tg.seen);
      out.rules.push({ on: true, method: method !== 'ANY' ? method : (tg.seen && explicit.length === 0 && all ? tg.seen.m : 'ANY'), url: tg.url, ...x, note: x.note + ' · ' + pathOf(tg.url.replace(/\*/g, '')).slice(0, 40) });
    });
    if (targets.length > 12) out.notes.push(`${targets.length} appels correspondent : seuls les 12 premiers sont créés.`);
    return out;
  }
  /** Phrase libre → { rules, notes }. Plusieurs consignes : séparées par « ; », une ligne, « puis » ou « ensuite ». */
  function mkNlParse(text, seen) {
    const parts = String(text || '').split(/\n|;|\bpuis\b|\bensuite\b/i).map((x) => x.trim()).filter(Boolean);
    const res = { rules: [], notes: [] };
    parts.forEach((p) => { const o = parseClause(p, seen || []); res.rules.push(...o.rules); res.notes.push(...o.notes); });
    return res;
  }
  window.mkNlParse = mkNlParse;
  const E = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  /** Monte le bloc dans la carte du mock. ctx : { seen():[], addRules(rules), detect() } */
  window.mkNlMount = function (card, ctx) {
    const box = document.createElement('fieldset'); box.style.cssText = 'border:1px solid var(--bd);border-radius:8px;padding:6px 10px;margin:8px 0';
    box.innerHTML = `<div><b>💬 Détecter les API et les simuler en français</b></div>
      <div class="meta">1) « 🔍 Détecter » active l’observation et recharge l’onglet : les API de la page s’affichent dans « Appels observés ». 2) Écris ce que tu veux, l’outil crée les règles (rien n’est envoyé à une IA).</div>
      <div class="acts"><button data-nl="detect">🔍 Détecter les API de la page</button><span class="meta" data-nl="msg"></span></div>
      <textarea data-nl="txt" rows="3" style="width:100%" placeholder="Ex. : panier en erreur 500 ; recherche liste vide ; connexion lente 5 s ; paiement timeout ; /api/stores redirige vers https://exemple.test/ok"></textarea>
      <div class="acts"><button class="primary" data-nl="go">✨ Créer les règles</button></div><div data-nl="out"></div>`;
    if (ctx.slot) { box.style.cssText = 'margin:0 0 8px;border:0;padding:0'; ctx.slot.appendChild(box); } else { const anchor = card.querySelector('.acts'); anchor.parentNode.insertBefore(box, anchor.nextSibling); }
    const q = (k) => box.querySelector(`[data-nl=${k}]`);
    box.addEventListener('click', async (e) => {
      const b = e.target.closest('button[data-nl]'); if (!b) return;
      if (b.dataset.nl === 'detect') { b.disabled = true; q('msg').textContent = '⏳ Activation et rechargement…'; try { q('msg').textContent = await ctx.detect(); } catch (err) { q('msg').textContent = '❌ ' + err.message; } b.disabled = false; return; }
      const r = mkNlParse(q('txt').value, ctx.seen());
      const notes = r.notes.map((n) => `<div class="meta">⚠ ${E(n)}</div>`).join('');
      if (!r.rules.length) { q('out').innerHTML = notes || '<div class="meta">Écris d’abord ce que tu veux simuler.</div>'; return; }
      q('out').innerHTML = `<div style="margin:6px 0"><b>${r.rules.length} règle(s) proposée(s)</b></div><table class="ihm" style="font-size:11.5px;width:100%"><thead><tr><th>Méthode</th><th>Motif d’URL</th><th>Effet</th></tr></thead><tbody>${r.rules.map((x) => `<tr><td>${E(x.method)}</td><td>${E(x.url)}</td><td>${E(typeof mkRuleSummary === 'function' ? (MK_ACT[x.action] || x.action) + ' — ' + mkRuleSummary(x) : x.action)}</td></tr>`).join('')}</tbody></table>${notes}<div class="acts"><button class="primary" data-nl="ok">✔ Ajouter ces règles</button><button data-nl="no">Annuler</button></div>`;
      box._pending = r.rules;
    });
    box.addEventListener('click', async (e) => {
      const b = e.target.closest('button[data-nl=ok],button[data-nl=no]'); if (!b) return;
      if (b.dataset.nl === 'ok' && box._pending) { await ctx.addRules(box._pending); q('out').innerHTML = `<div class="meta">✔ ${box._pending.length} règle(s) ajoutée(s) au jeu actif. Active le mock sur l’onglet (▶) si ce n’est pas fait ; tu peux les modifier dans la liste.</div>`; q('txt').value = ''; }
      else q('out').innerHTML = '';
      box._pending = null;
    });
    return box;
  };
})();
