#!/usr/bin/env node
// 🔑 Outil de l'ÉDITEUR (jamais livré aux clients, exclu du zip) : crée la paire de clés puis signe des clés d'activation.
//   node licence-generer.mjs init                         → crée licence-private.jwk (À GARDER SECRET, ne jamais publier) et affiche la clé PUBLIQUE
//   node licence-generer.mjs sign pro --days 31 --id c42  → affiche une clé d'activation (pro | full), valable N jours (0 = sans fin)
// La clé publique affichée se colle dans license-config.js (champ pubkey) avant de construire l'extension.
import { webcrypto as crypto } from 'node:crypto';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
const FILE = new URL('./licence-private.jwk', import.meta.url);
const [cmd, plan, ...rest] = process.argv.slice(2);
const opt = (k, d) => { const i = rest.indexOf('--' + k); return i >= 0 ? rest[i + 1] : d; };
if (cmd === 'init') {
  if (existsSync(FILE)) { console.error('licence-private.jwk existe déjà : ne pas l’écraser (les clés déjà vendues deviendraient invalides).'); process.exit(1); }
  const kp = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  writeFileSync(FILE, JSON.stringify(await crypto.subtle.exportKey('jwk', kp.privateKey)), { mode: 0o600 });
  const pub = await crypto.subtle.exportKey('jwk', kp.publicKey); delete pub.key_ops; delete pub.ext;
  console.log('Clé privée écrite dans licence-private.jwk (secrète). Clé PUBLIQUE à coller dans license-config.js → pubkey :\n' + JSON.stringify(pub));
} else if (cmd === 'sign' && ['pro', 'full'].includes(plan)) {
  if (!existsSync(FILE)) { console.error('Lancer d’abord : node licence-generer.mjs init'); process.exit(1); }
  const priv = await crypto.subtle.importKey('jwk', JSON.parse(readFileSync(FILE, 'utf8')), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const days = Number(opt('days', 31)); const pl = { v: 1, p: plan, id: opt('id', 'client'), iat: Date.now(), exp: days > 0 ? Date.now() + days * 864e5 : 0 };
  const bytes = Buffer.from(JSON.stringify(pl));
  const sig = Buffer.from(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, priv, bytes));
  console.log(bytes.toString('base64url') + '.' + sig.toString('base64url'));
} else { console.error('Usage : init | sign <pro|full> [--days N] [--id texte]'); process.exit(1); }
