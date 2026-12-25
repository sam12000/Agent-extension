// 💳 Réglages commerciaux (modifiables par l'éditeur avant de livrer ; aucun secret ici).
//  - pubkey : clé PUBLIQUE de vérification des clés d'activation (JWK ECDSA P-256), générée par outils/licence-generer.mjs.
//             Sans clé publique, aucune clé d'activation ne peut être acceptée (l'essai gratuit fonctionne quand même).
//  - checkout : adresses de paiement (page de vente, lien de paiement…) ouvertes par les boutons « Choisir ». Vide = bouton « Bientôt ».
window.QA_LICENCE_CFG = {
  trialDays: 3,
  currency: '€',
  prices: { pro: 5, full: 10 },
  blocks: { trial: 2, pro: 4 },
  checkout: { pro: '', full: '' },
  contact: '',
  pubkey: null
};
