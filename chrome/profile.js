// Profil d'usage et langue de sortie (sans DOM : utilisable dans le panneau, QA-ALM, Options, popup et service worker).
// • Profil d'usage : type de produit testé, nom (facultatif) et description libre, saisis par l'utilisateur dans Options → 🌐 Langue & contexte.
//   Ils restent dans ce navigateur et ne sont ajoutés qu'aux consignes envoyées au modèle d'IA choisi par l'utilisateur.
// • Langue : langue de l'interface (traduite par le modèle, voir i18n.js) ET langue de rédaction des réponses de l'IA (cas, constats, rapports).
// Le jeton ⟦SITE⟧ placé dans les prompts d'origine est remplacé ici par la description du produit testé.

/** [code, nom en français, nom natif, écriture de droite à gauche] */
const QA_LANGS = [
  ['fr', 'Français', 'Français'], ['en', 'Anglais', 'English'], ['es', 'Espagnol', 'Español'], ['de', 'Allemand', 'Deutsch'],
  ['it', 'Italien', 'Italiano'], ['pt', 'Portugais', 'Português'], ['pt-BR', 'Portugais (Brésil)', 'Português (Brasil)'], ['nl', 'Néerlandais', 'Nederlands'],
  ['ca', 'Catalan', 'Català'], ['eu', 'Basque', 'Euskara'], ['gl', 'Galicien', 'Galego'], ['oc', 'Occitan', 'Occitan'], ['br', 'Breton', 'Brezhoneg'], ['co', 'Corse', 'Corsu'],
  ['lb', 'Luxembourgeois', 'Lëtzebuergesch'], ['ga', 'Irlandais', 'Gaeilge'], ['cy', 'Gallois', 'Cymraeg'], ['gd', 'Gaélique écossais', 'Gàidhlig'], ['mt', 'Maltais', 'Malti'],
  ['sv', 'Suédois', 'Svenska'], ['da', 'Danois', 'Dansk'], ['no', 'Norvégien', 'Norsk'], ['fi', 'Finnois', 'Suomi'], ['is', 'Islandais', 'Íslenska'], ['fo', 'Féroïen', 'Føroyskt'],
  ['et', 'Estonien', 'Eesti'], ['lv', 'Letton', 'Latviešu'], ['lt', 'Lituanien', 'Lietuvių'],
  ['pl', 'Polonais', 'Polski'], ['cs', 'Tchèque', 'Čeština'], ['sk', 'Slovaque', 'Slovenčina'], ['hu', 'Hongrois', 'Magyar'], ['ro', 'Roumain', 'Română'],
  ['bg', 'Bulgare', 'Български'], ['el', 'Grec', 'Ελληνικά'], ['sl', 'Slovène', 'Slovenščina'], ['hr', 'Croate', 'Hrvatski'], ['sr', 'Serbe', 'Српски'], ['bs', 'Bosniaque', 'Bosanski'],
  ['mk', 'Macédonien', 'Македонски'], ['sq', 'Albanais', 'Shqip'], ['uk', 'Ukrainien', 'Українська'], ['ru', 'Russe', 'Русский'], ['be', 'Biélorusse', 'Беларуская'],
  ['tr', 'Turc', 'Türkçe'], ['az', 'Azéri', 'Azərbaycanca'], ['ka', 'Géorgien', 'ქართული'], ['hy', 'Arménien', 'Հայերեն'], ['kk', 'Kazakh', 'Қазақша'], ['uz', 'Ouzbek', 'Oʻzbekcha'],
  ['ky', 'Kirghize', 'Кыргызча'], ['tg', 'Tadjik', 'Тоҷикӣ'], ['tk', 'Turkmène', 'Türkmençe'], ['mn', 'Mongol', 'Монгол'], ['tt', 'Tatar', 'Татарча'],
  ['ar', 'Arabe', 'العربية', true], ['he', 'Hébreu', 'עברית', true], ['fa', 'Persan', 'فارسی', true], ['ur', 'Ourdou', 'اردو', true], ['ps', 'Pachto', 'پښتو', true], ['ku', 'Kurde', 'Kurdî'], ['sd', 'Sindhi', 'سنڌي', true], ['ug', 'Ouïghour', 'ئۇيغۇرچە', true], ['yi', 'Yiddish', 'ייִדיש', true],
  ['hi', 'Hindi', 'हिन्दी'], ['bn', 'Bengali', 'বাংলা'], ['pa', 'Pendjabi', 'ਪੰਜਾਬੀ'], ['gu', 'Gujarati', 'ગુજરાતી'], ['mr', 'Marathi', 'मराठी'], ['ta', 'Tamoul', 'தமிழ்'], ['te', 'Télougou', 'తెలుగు'],
  ['kn', 'Kannada', 'ಕನ್ನಡ'], ['ml', 'Malayalam', 'മലയാളം'], ['or', 'Odia', 'ଓଡ଼ିଆ'], ['as', 'Assamais', 'অসমীয়া'], ['ne', 'Népalais', 'नेपाली'], ['si', 'Cingalais', 'සිංහල'],
  ['th', 'Thaï', 'ไทย'], ['vi', 'Vietnamien', 'Tiếng Việt'], ['id', 'Indonésien', 'Bahasa Indonesia'], ['ms', 'Malais', 'Bahasa Melayu'], ['tl', 'Filipino (tagalog)', 'Filipino'],
  ['jv', 'Javanais', 'Basa Jawa'], ['su', 'Soundanais', 'Basa Sunda'], ['km', 'Khmer', 'ភាសាខ្មែរ'], ['lo', 'Lao', 'ລາວ'], ['my', 'Birman', 'မြန်မာ'],
  ['zh-CN', 'Chinois simplifié', '简体中文'], ['zh-TW', 'Chinois traditionnel', '繁體中文'], ['ja', 'Japonais', '日本語'], ['ko', 'Coréen', '한국어'],
  ['sw', 'Swahili', 'Kiswahili'], ['am', 'Amharique', 'አማርኛ'], ['ha', 'Haoussa', 'Hausa'], ['yo', 'Yoruba', 'Yorùbá'], ['ig', 'Igbo', 'Igbo'], ['zu', 'Zoulou', 'isiZulu'], ['xh', 'Xhosa', 'isiXhosa'],
  ['af', 'Afrikaans', 'Afrikaans'], ['so', 'Somali', 'Soomaali'], ['mg', 'Malgache', 'Malagasy'], ['rw', 'Kinyarwanda', 'Kinyarwanda'], ['wo', 'Wolof', 'Wolof'], ['ln', 'Lingala', 'Lingála'],
  ['ht', 'Créole haïtien', 'Kreyòl ayisyen'], ['mi', 'Maori', 'Te reo Māori'], ['haw', 'Hawaïen', 'ʻŌlelo Hawaiʻi'], ['sm', 'Samoan', 'Gagana Samoa'], ['eo', 'Espéranto', 'Esperanto'], ['la', 'Latin', 'Latina']
];
const QA_PRODUCT_KINDS = [
  ['web', 'Site web (général)', 'site web'],
  ['ecom', 'E-commerce / marketplace', 'site e-commerce'],
  ['saas', 'Application SaaS / logiciel métier', 'site d’application SaaS ou de logiciel métier'],
  ['media', 'Site vitrine / média / blog', 'site vitrine ou média'],
  ['finance', 'Banque / assurance / fintech', 'site de banque, d’assurance ou de fintech'],
  ['health', 'Santé / bien-être', 'site de santé ou de bien-être'],
  ['edu', 'Éducation / e-learning', 'site d’éducation ou d’e-learning'],
  ['gov', 'Administration / service public / association', 'site d’administration, de service public ou d’association'],
  ['travel', 'Voyage / transport / réservation', 'site de voyage, de transport ou de réservation'],
  ['game', 'Jeu / divertissement', 'site de jeu ou de divertissement'],
  ['intranet', 'Intranet / outil interne', 'site d’outil interne (intranet)'],
  ['other', 'Autre (décrire ci-dessous)', 'site web']
];

let _qaProf = null, _qaProfAt = 0;
/** Profil enregistré : { lang, kind, name, desc } (lu au plus une fois toutes les 3 s). */
async function qaGetProfile() {
  if (_qaProf && Date.now() - _qaProfAt < 3000) return _qaProf;
  let p = {};
  try { const r = await chrome.storage.local.get(['uiLang', 'qaProfile']); p = Object.assign({}, r.qaProfile || {}); p.lang = r.uiLang || 'fr'; } catch (_) { p.lang = 'fr'; }
  p.kind = p.kind || 'web'; p.name = String(p.name || '').slice(0, 80); p.desc = String(p.desc || '').slice(0, 1500);
  _qaProf = p; _qaProfAt = Date.now(); return p;
}
function qaInvalidateProfile() { _qaProf = null; }
function qaLangInfo(code) {
  if (code && typeof code === 'object') return code;
  const l = QA_LANGS.find(x => x[0] === code);
  return l ? { code: l[0], fr: l[1], native: l[2], rtl: !!l[3] } : { code: String(code || 'fr'), fr: String(code || 'fr'), native: String(code || 'fr'), rtl: false };
}
/** Nom de langue utilisable dans une consigne (« Anglais (English) » ou saisie libre). */
function qaLangName(code) {
  const l = QA_LANGS.find(x => x[0] === code);
  return l ? `${l[1]} (${l[2]}, code ${l[0]})` : String(code || 'fr');
}
function qaSiteNoun(p) {
  const k = QA_PRODUCT_KINDS.find(x => x[0] === p.kind) || QA_PRODUCT_KINDS[0];
  return k[2] + (p.name ? ` « ${p.name} »` : '');
}
function qaSubSiteText(t, p) { return typeof t === 'string' && t.indexOf('⟦SITE⟧') >= 0 ? t.split('⟦SITE⟧').join(qaSiteNoun(p)) : t; }

/** Applique le profil à une consigne système : jeton ⟦SITE⟧, contexte métier, langue de sortie. */
async function qaPromptAdapt(system, opts = {}) {
  const p = await qaGetProfile();
  let s = qaSubSiteText(String(system || ''), p);
  if (opts.noAdapt) return s;
  if (p.desc.trim()) s += `\n\nCONTEXTE D’USAGE (renseigné par l’utilisateur, à titre indicatif ; ne remplace jamais les faits lus dans la page ou le ticket) : ${p.desc.trim()}`;
  if (p.lang && p.lang !== 'fr') {
    s += `\n\nLANGUE DE SORTIE (réglage utilisateur) : ${qaLangName(p.lang)}. Rédige dans cette langue tous les textes destinés à l’utilisateur : réponses, titres, étapes, résultats attendus, constats, recommandations, rapports. Ne traduis jamais les clés JSON, les identifiants, les sélecteurs, les URL, les types d’action, ni les valeurs d’un ensemble imposé (statuts, gravités, verdicts, types) : recopie-les exactement comme les consignes les écrivent. Les textes de la page testée restent dans leur langue d’origine : cite-les tels quels.`;
  }
  return s;
}
async function qaMessagesAdapt(messages) {
  const p = await qaGetProfile();
  return (messages || []).map(m => {
    if (typeof m.content === 'string') return m.content.indexOf('⟦SITE⟧') >= 0 ? Object.assign({}, m, { content: qaSubSiteText(m.content, p) }) : m;
    if (Array.isArray(m.content)) return Object.assign({}, m, { content: m.content.map(x => (x && x.type === 'text' && typeof x.text === 'string') ? Object.assign({}, x, { text: qaSubSiteText(x.text, p) }) : x) });
    return m;
  });
}

/** true si un modèle d'IA est utilisable (clé du fournisseur choisi, ou service compatible OpenAI avec adresse et modèle). */
async function qaAiConfigured() {
  try {
    const c = await getLLMConfig(); const pv = c.provider || 'anthropic';
    if (pv === 'gemini') return !!c.geminiKey;
    if (pv === 'openai') return !!c.openaiKey;
    if (pv === 'mistral') return !!c.mistralKey;
    if (pv === 'custom') return !!(c.customBaseUrl && c.customModel && (c.customAuth === 'none' || c.customKey));
    return !!c.anthropicKey;
  } catch (_) { return false; }
}
