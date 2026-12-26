// 💳 Réglages commerciaux (modifiables par l'éditeur avant de livrer ; aucun secret ici).
//  - pubkey : clé PUBLIQUE de vérification des clés d'activation (JWK ECDSA P-256), générée par outils/licence-generer.mjs.
//             Sans clé publique, aucune clé d'activation ne peut être acceptée (l'essai gratuit fonctionne quand même).
//  - blocks : blocs utilisables par module — trial = nombre pendant l'essai, proShare = part des blocs utilisables avec l'offre Pro (0.5 = la moitié) ; les autres blocs sont grisés, Complète = tous.
//  - scout : types de phases que l'Explorateur peut proposer et exécuter avec l'offre Pro (les autres demandent la Complète).
//  - checkout : adresses de paiement (page de vente, lien de paiement…) ouvertes par les boutons « Choisir ». Vide = bouton « Bientôt ».
window.QA_LICENCE_CFG = {
  trialDays: 3,
  currency: '€',
  prices: { pro: 5, full: 10 },
  blocks: { trial: 1, proShare: 0.5 },
  scout: { pro: ['scenario', 'a11y', 'perf'] },   // phases de l'Explorateur autorisées avec l'offre Pro (Complète : toutes) — qa, scenario, a11y, legal, cyber, perf
  checkout: { pro: '', full: '' },
  contact: '',
  pubkey: null
};
