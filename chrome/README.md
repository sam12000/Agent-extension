## 3.221.0
- Zoom : icône 🔠 à côté de QA-ALM, appliqué à la zone de lecture seulement ; barre du bas ajustable (dock-resize.js) ; champ squad vidé / module en cours + notifications (ctx-bar.js) ; épinglage : pas de capture d'un autre onglet, juridique sur l'onglet épinglé, levé au redémarrage.

- Fusion samQA : toutes les nouveautés de la version 3.221.0 de l’agent (zoom, barre ajustable, Analyste QA, Mock réseau, mode discret, Explorateur renforcé, etc.) reportées sans toucher au logo phare, aux offres Essai / Pro / Complète (blocs grisés), au Mock API, au branchement outil de projet ni aux guides. Le produit s’appelle « QA007 ».

## Historique samQA (offres, logo, Mock API, outils de projet)
## samQA 3.192.5
- Nouveau logo : phare de nuit (icônes 16/32/48/128 tirées du gif, logo animé léger dans le popup et le guide).

## 3.192.4
- Blocs par offre : 1 (essai), 2 au maximum (Pro), tous (Complète) ; modules « page complète » réservés aux offres payantes (`paidOnly`).

## 3.192.3
- Guide client simplifié (lien de paiement, clé d’activation). Côté éditeur : guide d’abonnement complété (brancher le paiement, suivre les abonnés), registre de clés `licence-registre.csv` et commande `list`.

## 3.192.2
- Explorateur disponible en offre Pro, limité aux tests autorisés (scénarios, accessibilité, performance) ; Complète = tous les types de phases.

## 3.192.1
- Offres : blocs non inclus grisés et verrouillés (essai : 1 bloc utilisable par module ; Pro : la moitié ; Complète : tous) ; repère « Voir les offres » dédoublonné (un par module).

## 3.192.0
- Branchement à tout outil de gestion de projet (Options → 🔌) : Jira intégré + GitHub, GitLab, Azure DevOps, Trello, Redmine, YouTrack, API REST JSON ; lecture seule.

## 3.191.1
- Renommage : « QA007 ».

## 3.191.0
- Offres commerciales : essai gratuit 3 jours (modules sans IA, blocs limités), Pro 5 €/mois, Complète 10 €/mois ; licence par clé signée vérifiée hors ligne (outil éditeur : outils/licence-generer.mjs, hors zip). Paiement en ligne à brancher (license-config.js).
- Module 🪄 Mock API : événements ↔ appels API ↔ focus ↔ pages, propositions de simulation, application à la page, exports Playwright / MSW / JSON / carte.

## 3.190.6
- Traduction complète en anglais sans IA : sous-titres, libellés des rapports et du panneau (Attendu, Résultat, Pourquoi, Corriger, Localiser, impacts, rôles), plus de 900 libellés ajoutés ; texte de la page testée laissé intact ; noms des langues affichés dans la langue choisie.

## Historique de l’agent (versions précédentes)

## 3.220.0
- Audit ♿ : critères uniquement dans le bloc Lancement (pas de doublon), récap mis à jour, audit lancé d’office si aucune exécution cochée, raison du grisage au-dessus du bouton.
- Zoom page / polices sur toutes les pages (zoom.js).

## 3.219.0
- Alerte au changement d’onglet (panneau perdu) : 📌 Épingler l’agent / ↩ Revenir à la page de l’agent ; lien vert dans la pastille « page testée » ; réglage « Ne plus me le rappeler ». Nouveaux fichiers panel-alive.js (panneau) et panel-return.js (arrière-plan).

## 3.218.0
- 🎯 Preuves cadrées : sur les captures de preuve, l’élément ou le bloc en écart est encadré en rouge (numéroté) avec un bandeau qui dit pourquoi. Exploratoire (champs sans étiquette, images, liens, cibles trop petites, débordement, critères axe…, élément cliqué pour les écarts de parcours ; les écarts globaux sont signalés « Écart global » dans le bandeau), Analyste (dernier élément utilisé + erreur, sur les captures du bug et d’après) et IHM (éléments en écart de la maquette). Nouveau fichier proof-frame.js (qaProofShot) réutilisable par les autres modules.
- ▶ Bloc « Exécution — ce qui sera lancé » : il est maintenant un bloc INDÉPENDANT, jamais imbriqué dans un autre bloc ; il récapitule ce qui est sélectionné dans les autres blocs de la carte. Analyste réorganisé : ① Page · ② Source · ③ Réglages d’observation · ④ Exécution (récapitulatif + boutons de lancement + observation en cours) · ⑤ Détecter les API (outil indépendant) · ⑥ Analyses précédentes.

## 3.217.0
- 🔒 Grisage « sans IA » rétabli et étendu : sont de nouveau grisés (avec explication au clic) la comparaison du design IHM, le bouton 🧠 IA de l’Analyste, « Proposer par l’IA » du RGAA, la lecture de la capture du tracking, l’analyse Jira de la base du site, l’IA de l’Exploratoire (phrase libre) et la génération de cas de QA-ALM. Un bouton marqué data-needs-ai est grisé automatiquement. Le grisage disparaît dès qu’une IA est configurée.

## 3.216.0
- 🎯 IHM › Comparaison du design : nouveau bloc « ③ Focus sur un bloc de la page ». Choisis le bloc d’un clic sur la page (🎯) ou saisis son sélecteur CSS, puis donne le lien Figma du bloc (importé automatiquement au lancement) ou colle son image : seuls les éléments du bloc sont lus et la capture est recadrée sur lui.
- IHM : si un lien Figma est saisi mais pas encore importé, « Comparer le design de la page » l’importe d’abord ; message clair si le bloc est introuvable ; le résultat indique que la comparaison est limitée au bloc.

## 3.215.0
- 📸 Analyste : les copies d’écran du bug (avant, au moment du bug, après) sont toujours prises comme preuve, sans case à cocher ; un message explique si Chrome n’a pas pu capturer l’onglet.
- 🌍 Filtre par domaine (tous / domaine testé / tiers / un hôte) sur les tableaux d’appels et de console de l’analyse, et sur le bloc « Détecter les API de la page ».
- 🎥 Icône vidéo à côté de « Observer ma reproduction » : filme la reproduction (pour les rapports et les bugs), désactivée par défaut.
- ✅🗑 Exploratoire et Analyste : sur chaque constat, « Conforme, pas un bug » (passe dans les conformes, mention visible) et « Supprimer le constat » (retiré de la liste, des rapports et des défauts). Analyste : aussi dans l’historique.

## 3.214.0
- Analyste : retrait de « Page tronquée » ; tableaux à défilement ; focus domaine testé (tiers écartés) ; bloc ④ « Détecter les API » + audit d'incohérences (`anaApiAudit`) ; vidéo réservée aux rapports / bugs ; lecture du corps via clone synchrone (correctif : formes de réponse non lues quand la page consomme la réponse aussitôt).

## 3.213.0
- Analyste : suppression du langage simple / mots expliqués ; DevTools = appels en erreur seulement ; contrôle d'intégrité (page tronquée) + autres modules DevTools si problème ; capture d'écran du bug privilégiée (vidéo facultative) ; bandeau de démarrage/marque/arrêt sur la page testée (`anaOverlayPage`).

## 3.212.0
- Analyste : reproduction par vidéo en direct (`qaTabStream` + MediaRecorder, option décochée), bloc « DevTools analysé » (appels/console regroupés, lecture QA des statuts, origine probable, sources), suppression des doublons (« ×N »), « Bug HTML (avec preuves) » (captures, vidéo ≤ 8 Mo intégrée, moments clés).

## 3.211.0
- 🔬 Analyste QA (agent + module) : analyse de bug depuis reproduction humaine / constat / défaut / ticket / description ; observation passive (réseau, erreurs, événements), cause expliquée en langage simple + localisation ; fiche HTML, résumé ticket, avis IA facultatif, défaut QA-ALM après validation.
- Fichiers : `analyst-probe.js`, `analyst-engine.js`, `analyst.js` ; agent `analyste` (agents.js), prompt `analyste` (prompts.js).

## 3.210.0
- Audit ♿ : critères visibles dans « Lancement du diagnostic », bouton grisé + message clignotant en gras tant qu'il manque quelque chose, case « Tous les critères du paramétrage » ; bouton « Ajouter un bloc ou plus ».
- Thème sombre / navigation privée : contraste des boîtes de dialogue et des couleurs en dur (`ui-dialog.js`, `theme.css`).
- `report-bucket.js` : « ⬇ Tous les rapports » (zip) ; en navigation privée, les 4 fichiers de chaque campagne y sont gardés en mémoire.

## 3.209.0
- Exploratoire : tableau des constats en premier, localisation, preuves avant / après (`explore-proof.js`), fiche bug HTML individuelle, pages testées avec liens, rapport enrichi ; deux faux positifs corrigés.

## 3.208.0
- Exploratoire : blocs activables / grisés et exécution globale (`explore-audit.js`) ; Agent auditeur sans norme obligatoire.

## 3.207.0
- Aucune option cochée d'office dans les cartes de module (`no-precheck.js`) ; seuls les choix faits par la testeuse sont mémorisés.

## 3.206.0
- Repère « Agent en cours » sur la page testée, pop-up de fin, rejeu en masse des constats à confirmer, blocs Résultats au format distinct.
- Exploratoire : Agent auditeur (baseline du site + comparaison, `explore-audit.js`).

## 3.205.0
- Exploratoire : contrôles d’utilisabilité humaine et de robustesse / cohérence des données (nouveau fichier `explore-usab.js`), défauts de normes revus, indication des normes déjà couvertes par d’autres modules, contrôles dynamiques du monkey test (pop-up sans fermeture, bouton Retour).

## 3.204.0
- Mock réseau — résultats : bouton « 🌐 Rapport HTML » (rapport autonome : règles, appel joué, réponse sans mock / avec mock, constat, preuve avant / après) et bouton « 🐞 Constats et bugs » (tableau d’exécution : confirmer, valider, déclarer le bug dans QA-ALM, bug en HTML, rapport).

## 3.203.0
- Mock réseau — l’exécution appelle elle-même l’API visée : ① mock désactivé → ② appel réel SANS mock (référence, lecture GET uniquement) → ③ activation avec les seules règles cochées → ④ appel AVEC mock → ⑤ comparaison (statut, délai, corps, appel bien intercepté) et preuve avant / après. Les méthodes d’écriture (POST, PUT…) ne sont jamais jouées sans mock et demandent confirmation.
- Mock réseau — suivi du process : les 5 étapes s’affichent en puces ; l’étape en cours est pleine et la SUIVANTE clignote (sans animation si le système demande de réduire les animations) ; un badge indique en direct « 🟢 Mock ACTIF » ou « ⚪ Mock INACTIF ».
- Mock réseau — carte réorganisée en 6 blocs repliables : ① Activation, ② Détecter les API (français + appels observés), ③ Règles, ④ Exécution, ⑤ Résultats (sans mock / avec mock côte à côte), ⑥ Journal. Tous les tableaux ont un en-tête fixe et une zone défilante ; les longues cellules (corps, résumés) ont leur propre ascenseur.

## 3.202.0
- Mock réseau : bloc « ▶ Exécution des règles enregistrées » — coche les règles à jouer (jeu actif), durée d’observation, rechargement de l’onglet, désactivation à la fin ; résultat par règle (déclenchée ou non, nombre d’appels interceptés, effet obtenu) avec capture avant / après et export CSV.
- Mock réseau : le corps de la réponse est modulable — champ redimensionnable, modèles (liste vide, objet vide, erreur, message, null, texte), ✨ Mettre en forme, ⇥ Compacter, ⬍ Agrandir, 🧹 Vider.
- Mock réseau : tableau des appels observés ajusté (colonnes Méthode / État / bouton « ＋ Règle » sans retour à la ligne, chemin lisible, zone redimensionnable).

## 3.201.0
- Mock réseau : bloc « 💬 Détecter les API et les simuler en français ». « 🔍 Détecter » active l’observation et recharge l’onglet ; les API de la page apparaissent dans « Appels observés ».
- Mock réseau : écris ce que tu veux (« panier en erreur 500 ; recherche liste vide ; connexion lente 5 s ; paiement timeout ; POST connexion non autorisé ; /api/stores redirige vers https://… ; toutes les API hors ligne ; panier renvoie {…} ») : l’outil retrouve l’appel concerné, propose les règles, tu valides avant ajout. Analyse locale par mots-clés, aucune IA, rien envoyé ; « liste vide » reprend la forme de la vraie réponse observée.
- Mock réseau : correction d’une perte possible d’entrées du journal quand deux appels arrivent en même temps.

## 3.200.0
- Tickets de test : bloc « ✏️ Étapes, page et bloc à tester » — charge les étapes des tickets, modifie action / données / attendu, ajoute ou retire des étapes, fixe la page à tester et le bloc à tester (📍 repérage dans la page) ; rien n’est écrit dans Jira.
- Mock réseau : si la permission « débogage » est refusée (ou absente, ex. Firefox), l’activation bascule automatiquement en mode page — fetch et XHR sont remplacés dans la page (réponse simulée, panne, redirection, délai, en-têtes), sans bandeau de débogage ni permission. Limites : pas les images/scripts ni les service workers ; recharger l’onglet pour couvrir les appels du chargement.
- Mock réseau : la carte n’affiche plus le bloc récapitulatif automatique (il n’apportait rien).

## 3.199.0
- Tickets de test : la carte est réorganisée en blocs numérotés — ① Tickets à tester (clés, ticket de l’onglet, recherche repliable), ② Détection des cas à tester, ③ Pages et conditions, ④ Exécution, ⑤ Résultats.
- Nouveau bloc « ④ Exécution » : il reprend ce qui est renseigné pour les tests (tickets, cas et critères cochés, validation des pages, preuves) et se met à jour tout seul ; les boutons Exécuter / Lire les étapes y sont regroupés.
- Les autres modules sans cette logique reçoivent automatiquement un bloc « ▶ Exécution — ce qui sera lancé » avant leur bouton de lancement : page testée, options cochées, listes et champs remplis (mots de passe, clés et jetons jamais repris).

## 3.198.0
- `mod-recap.js` : `modRecapCard` (tableau d’exécution générique : localisation 📍 + lien, preuve avant/après, rejeu, confirmation, validation, création de bug QA-ALM via `createA11yDefect`), branché sur Exploratoire, Cyber, IHM, Pied de page légal, `modReportBar` (Page, Responsive).
- Rejeux propres : Exploratoire (`exploRetest`), Responsive (`respReplayFinding`), Pied de page (HTTP) ; défaut honnête « indéterminé » ailleurs.

## 3.197.0
- Icône 🫥 = fenêtre flottante redimensionnable pour tout l’agent (remplace le mode discret / réglage execView retiré) ; taille mémorisée (`qaFloatBounds`), poignée `disc:ready`, réintégration par `sidePanel.open`.

## 3.196.0
- Fenêtre détachée (`disc:detach`, discret-bg.js) : choix à l’icône 🫥 (détacher / mini-fenêtre à l’exécution / panneau normal).
- Responsive : zooms par élément (`respCrops`), HTML + style calculé + correctif suggéré (`respFix`), constats viewport / zoom / cibles tactiles, colonnes Avant / Après dans le rapport.
- Fiches d’anomalies : `captures` (zooms).

## 3.195.0
- Preuve AVANT / APRÈS : chaque étape d’exécution (colonne Preuve du rapport + fiche d’anomalie) et chaque constat de chaque module (capture avant sans surlignage, après avec l’élément entouré ; focus appliqué pour les constats de focus clavier ; capture de page pour les constats sans élément).
- Fiches d’anomalies : section « Preuve avant / après ». Case « Preuve avant / après par constat » cochée par défaut (accessibilité : `proofEach` activé par défaut).
- Limites : 12 constats avec élément max par rapport ; captures non exportées en JSON.

## 3.194.1
- Accessibilité, focus clavier : double vérification avant chaque constat. (1) mesure élargie du focus (élément, pseudo-éléments, 3 parents, frères, libellé, enfants, déplacement à l'écran) ; (2) même mesure avec la navigation au clavier simulée (touche Tab : sites qui n'affichent le focus qu'après Tab) ; (3) preuve dans les feuilles de style du site. Un constat n'est remonté que si tout concorde.
- Fin de plusieurs faux positifs : indicateur porté par un frère ou un descendant (`input:focus + span`), champs masqués reliés à un libellé visible (cases personnalisées), lien d'évitement qui apparaît au focus, mises en page en colonnes (ordre de tabulation), feuilles de style d'un autre domaine illisibles (le point devient « à vérifier à la main », plus un constat), `tabIndex` réel, éléments désactivés.
- Seuil de l'ordre de tabulation relevé à 4 retours en arrière dans la même colonne. Le rapport indique confirmés / écartés / non tranchés.

## 3.194.0
- Mode discret réparé : s'applique aussi à l'exécution d'un seul cas (bouton Exécuter), fermeture du panneau plus fiable (close() puis désactivation par onglet, rétablie à la fin ou à la fermeture de la mini-fenêtre), mini-fenêtre plus grande avec les 4 derniers messages (230 px), garde-fou si aucune suite n'est chargée.
- Mock réseau : appels observés (XHR / fetch) de l'onglet ; un clic sur un appel, le menu « Compléter depuis un appel observé » ou la saisie d'un motif connu pré-remplissent la règle (méthode, motif d'URL avec identifiants remplacés par *, statut, type de contenu, corps de la vraie réponse). Données gardées en session seulement, effacées à l'arrêt.

## 3.193.1
- Bouton 🫥 dans l’en-tête (à côté de QA-ALM) pour activer / désactiver le mode discret en un clic ; synchronisé avec Options. Masqué si le navigateur ne le permet pas (Firefox).
- Rapports d’exécution (HTML, Markdown) : traduction anglaise complétée (libellés, gravités, durée, étapes, avant / après, preuves) ; le texte des cas de test reste dans sa langue d’écriture. Les CSV ne sont pas traduits.

## 3.193.0
- Mode discret pendant l’exécution (discret.js, discret-bg.js) : le panneau se ferme, l’agent continue dans une mini-fenêtre (étape en cours, durée, Arrêter) et s’agrandit à la fin ou dès qu’une action humaine est attendue. Choix proposé au lancement ou fixé dans Options → Exécution. Chrome/Edge uniquement.
- Traduction : plus de « vibration » des mots (écho de stockage qui vidait le cache et relançait la traduction en boucle).
- Options : lien du guide plus tronqué, boutons flottants ne couvrent plus le contenu, libellés manquants traduits.

## 3.192.0
- Nouveau module Outils → Mock réseau (netmock.js, moteur netmock-bg.js) : réponse simulée, panne, redirection, en-têtes, délai ; jeux de règles, journal, export JSON/Playwright ; Chrome/Edge, hors production.

## 3.191.3
- Guide : schéma ajusté (textes jamais coupés), mise en page sans débordement, sections Responsive / Langue / Modules grisés, traductions EN complétées.

## 3.191.2
- Messages des modules/blocs grisés (sans IA) traduits (FR/EN intégrés) : toast, raisons, info-bulles, boutons ; réappliqués à chaque changement de langue.

## 3.191.1
- FR et EN intégrés sans IA (≈ 5 000 textes en anglais), traduction réappliquée à chaque changement de langue.
- Correction : historique des versions du guide de nouveau affiché.

## 3.191.0
- Responsive : rapport d’exécution + capture fiabilisée (élément qui déborde entouré) ; rapport Page même sans constat.
- Langue : traduction à la volée (IA ou traducteur local Chrome), appliquée dès le choix sur tout l’outil ; dictionnaire EN étendu (~4 000 textes).
- IA non configurée : modules/blocs IA grisés avec explication, les autres restent utilisables.

## 3.190.0
- Langue de l’outil : 82 langues (EN intégré, autres via pack généré par l’IA, mis en cache, exportable/importable), appliquée au panneau, pop-in, Options, QA-ALM, agents, guide, rapports téléchargés, dates et textes IA. RTL pour ar/he/fa/ur. Nouveaux fichiers : i18n.js, i18n-data.js, i18n-ui.js.

## 3.189.0
- Pop-in replié + accès Options ; détection auto des modèles IA ; Options (recherche, sommaire) ; Explorateur (export bugs/résultats) ; icônes 📄/🐞 par bloc ; case « relu l'attendu » corrigée ; Responsive sous Normes web.

## 3.188.7
- Rapport d'exécution HTML + anomalies HTML avec localisation/critères/preuve sur le module Page, Juridique, Performance (mod-report.js).

## 3.188.6
- Page : contrôle « Responsive » (responsive.js) : dimensions 320→1920 px testées par émulation d'appareil, tableau des dimensions demandées/mesurées. Permission facultative « debugger » (Chrome seulement).

## 3.188.5
- Page : normes web sans doublon avec Accessibilité/Cyber ; cases « Tout cocher/décocher » et détection des cases non cliquables (chk-tools.js).

## 3.188.4
- Preuve d'accessibilité : page testée uniquement, élément entouré en rouge + position ; champs cassés corrigés (fieldset/select) ; messages d'information clignotants (need-info.js) ; module Page : règle « Normes web et responsive » (webnorms.js) ; Options : barre Enregistrer/Tester collée en bas, accordéon (un seul bloc ouvert).

## 3.188.3
- Rapports accessibilité : colonnes lien vers la localisation, critères liés WCAG/RGAA, preuve par constat en option.

## 3.188.2
- Validation RGAA intégrée au diagnostic accessibilité : case dédiée, page entière ou chaque bloc, résumé par bloc, tableau/jugement/rapport.

## 3.188.1
- Correctifs de sécurité issus de la review : injection via retour chariot dans l'export Playwright ; validation stricte des captures dans les fiches HTML.

## 3.188.0
- Exécution : constat non conforme affiché dès la 2e tentative échouée, plus d'attente humaine sur un échec de vérification ; bouton « ⬇ Anomalie HTML » sur chaque exécution échouée (tous modules).

## 3.187.0
- Prompts : import .md (round-trip de l'export Markdown), alertes de compatibilité à l'aperçu, bouton « ✨ jeu de prompts amélioré » (Smoke et Exécution corrigés).

## 3.186.0
- 🧠 Base de connaissances = paramètre de l'outil (Options) : fichiers importés, repérage, règles de gestion, fonctions, fiches métier validées (analyse Jira en lecture seule, extrait vérifié, validation manuelle) et cas validés des scénarios, injectés d'un seul bloc dans tous les agents ; réglable par source, aperçu. Options › Prompts : export des prompts actuels complets.

## 3.185.0
- 🧠 Export/import des prompts (options) ; 💳 paiement et validation de commande autorisés hors production (garde par hôte, option « cocher par défaut », hôtes de paiement de test).

## 3.184.0
- ♿ Multi-blocs + résultat par critère et par bloc (matrice), rapport HTML avec preuves, pièces jointes par bloc.

## 3.183.0
- ♿ Liste « Tester UN critère » : 106 critères RGAA (numéro + intitulé, par thème), statut RGAA, tests à dérouler, comparaison après correctif.

## 3.182.0
- ♿ Liste déroulante « Tester UN critère » (blocs Critères et Lancement) + objectif valider / valider après correctif (historique par page, bloc et critère).

## 3.181.1
- Localisation (📍) ajoutée sur la carte Attendu atteint / non atteint (bloc + constats) et sous l’avis IA d’un critère saisi.

## 3.181.0 — Audit ♿ : portée page / bloc, exécutions décochables, compréhension à revalider
- 🎯 Portée commune (page entière / bloc précis) : audit, clavier, lecteur, critères, RGAA, ticket.
- 🚀 Exécutions décochables ; refus si rien n’est coché ou bloc vide.
- 🧠 Compréhension éditable, validée puis à revalider après toute modification.

## 3.180.0 — Audit ♿ : lancement central, page du site, confirmation
- Bloc « 🚀 Lancement du diagnostic » séparé : récapitulatif, case « J’ai relu l’attendu », confirmation « va exécuter l’attendu du bloc … ».
- Onglet Jira : la page du site est cherchée dans le descriptif puis repérée / ouverte (a11y-launch.js).

## 3.179.0 — Explorateur : pas d’agents de squad, bloc de focus résolu, échecs expliqués
- L’IA comprend le besoin elle-même (plus de délégation à un agent de squad).
- Focus bloc : éléments ⟦BLOC⟧ dans l’instantané ; sélecteur introuvable signalé.
- Détail d’échec avec raison ; critère « non conclu » si l’échec ne le concerne pas.

## 3.178.0
- Fichier .md de tout l'agent QA (page Agents) ; .md par agent conservé.

## 3.177.0
- Après 2 tentatives (3 au choix) : constat à ajuster ou à déclarer (comme avant) ; même blocage jamais retenté ni redemandé dans l'exécution ; page en erreur lue ; nouvelle compréhension à chaque essai (Options → Pas en échec).
- Agents : fichier .md de l'agent téléchargeable (step-recover.js).

## 3.175.0
- Repères : localisation / lien figés, bloc d'origine clignotant, pas de saut en bas, retour au bloc d'origine (repere-ui.js).
- Fermeture / suppression en cascade des blocs liés ; repli des résultats de l’Explorateur.
- Filtres de tableau par valeurs affichées ; bug individuel sans tableau global.

## 3.174.0
- Rejeu des anomalies a11y fiabilisé (reproduit / corrigé / indéterminé, rejeu complet clavier & lecteur d'écran).
- Filtres par colonne sur les tableaux de résultats (a11y et récapitulatif par type).

## 3.173.0 — Édition des constats comme dans le tracking

- `rows-edit.js` (nouveau) : formulaire d'édition d'une ligne (`rowsEditTr`, `rowsEditRead`), badge « modifié » + note, gestionnaire de colonnes réutilisable (`colsManager`, clé `recapCols`).
- `recap-exec.js` : ✏ / 🗑 / ↺ / ⚙ Colonnes sur le récapitulatif générique ; `a11y-recap.js` : ✏ / 🗑 / ↺ (colonne « Ligne »). Notes reprises dans le CSV et dans les bugs ; lignes supprimées exclues de l'export.
- Limite : le rapport HTML éditable (`rapport-edit.js`) garde ses propres commentaires ; les modifications de lignes ne sont pas réinjectées dans le rapport HTML complet.

## 3.172.0 — Colonnes modifiables du tableau d'exécution accessibilité

- `a11y-recap.js` : configuration des colonnes (`a11yRecapCols` : masquées, renommées, colonnes libres), panneau ⚙ Colonnes, cellules libres éditables ; reprise par le CSV et le HTML des bugs (`tb().outerHTML`). Non branché sur le récapitulatif générique (`recap-exec.js`) ni sur le rapport HTML éditable (`rapport-edit.js`).

## 3.171.0 — Vérification anti faux positifs (clavier et lecteur d'écran)

- `a11y-sr.js` : `FPCHECK` + `focusInfo` (lecture des feuilles de style : contour supprimé / remplacé) appliqués dans `add()` ; `nameOf` lit aussi aria-label / svg title des enfants. Résultat dans `audit.verif` (`checked`, `dropped[]`, `kept`, `unreadableSheets`), affiché dans la carte d'audit et le rapport HTML.
- Limite : feuilles de style d'un autre domaine illisibles (CORS) → on ne conclut pas à un faux positif de focus ; la spécificité CSS n'est pas calculée ; le focus réel au clavier n'est pas simulé (touches non fiables via script).

## 3.170.0 — Rapport HTML modifiable et versionné

- `rapport-edit.js` (nouveau) : éditeur de rapport accessibilité (titre, introduction, conclusion, commentaires, éléments exclus), versions V1…Vn (brouillon / finale verrouillée, dérivation), historique, téléchargement par version. Stockage : instantané de l'audit sans capture + modifications (`reportDocs`, 25 versions au plus par rapport). Non branché sur les rapports des autres modules.

## 3.169.0 — L’Explorateur délègue aux agents

- `explorateur.js` : types d'étape `cyber` et `perf` (analyse passive de la page, mesure de performance) avec carte de résultat sous l'exécution et rapport HTML d'exécution ; étape `qa` avec champ `agent` (id d'un agent de `agents.js`) : l'agent actif est positionné le temps de l'exécution puis restauré.
- `loup.js` : liste « AGENTS DE TEST » (id | nom | compétence) injectée dans le contexte du modèle ; éditeur de phase : types cyber/perf et liste « Agent appelé ».
- Récapitulatif aussi sous les résultats des modules accessibilité (par règle WCAG et impact), cyber et juridique (`recapA11yAttach`, `recapCyberAttach`, `recapLegalAttach`) ; non branché sur IHM et performance.
- Bug HTML : `recapCard` joint le tableau global (`bugWithGlobal`) et propose 🌐 / « Tous les bugs en HTML » ; anomalies d’exécution : `bugHtmlButton` ; performance : `recapPerfAttach`.
- `a11y-recap.js` (nouveau) : tableau d’exécution accessibilité à 8 colonnes (norme, attendu, constat, localisation, rejouer, confirmation, validation, déclaration) ; remplace le récapitulatif générique pour l’accessibilité (module et Explorateur).
- `recap-exec.js` (nouveau) : tableau récapitulatif par type et critère (↻ rejouer, ✔ valider, ☑ confirmer, 🐞 déclarer dans QA-ALM).
- Carte « Résultat par bloc » (focus bloc) : manquements rattachés à chaque bloc lancé.
- Limite : appel d'agents testé avec modèle simulé ; jamais avec un vrai LLM.

## 3.147.0
- Exécution : étape conclue dès l'attendu prouvé, aucune action/vérification ajoutée par l'IA.
- E2E : scénarios enregistrés en étape ou prérequis. Playwright : export CI de scénarios enregistrés, sauvegarde et import. Blocs déplaçables dans tous les modules.

## 3.168.0 — Rapports d'exécution HTML par module

- `rapport-html.js` (nouveau, chargé par le panneau, les options et les agents) : `a11yFullReportHtml(audit, opts)`, `legalReportHtml`, `cyberReportHtml`, `ihmReportHtml`, `perfReportHtml` + coquille commune `rhShell` (HTML autonome, sans script, `lang=fr`, tableaux avec `caption` et `th scope`).
- Accessibilité : verdict vs attendu, synthèse, tableau global (position + coordonnées + avis de validation), détail par règle avec extrait HTML, vérifications IA, tableau de preuve, capture, clavier, lecteur d'écran, limites.
- Boutons : carte d'audit a11y et carte « attendu » (remplace l'ancien rapport de preuve, qui reste en secours sans audit), Explorateur (après validation), juridique (écouteur délégué `data-rh`), cyber, IHM, performance.

## 3.167.1 — Review senior (correctifs ciblés)

- `loup.js` : validation immédiate du sélecteur CSS saisi (`typeBloc`) ; `esc(label)` dans la carte de validation ; avertissement au lieu d'un `catch` muet quand `bindA11yCard` échoue.
- Revue : pas de secret réel (les 2 alertes sont des sélecteurs CSS), `axe.min.js` est la bibliothèque tierce, HTML injecté des nouveaux fichiers relu (échappé), aucune suite de tests dans le dépôt (les tests Puppeteer sont hors livrable).

## 3.167.0 — Modifier les cas de l’Explorateur, tester un bloc avec consigne, champs agrandissables

- `loup.js` : édition de chaque phase (✏) avant exécution ; formulaire « Ce qui est testé / Résultat attendu » pour 🧪 Tester ce bloc.
- `explorateur.js` : bouton « ✏ Modifier les cas générés » (rouvre le jeu temporaire dans `showEditor`) ; libellé « agent QA ».
- `agrandir.js` (nouveau, chargé par toutes les pages) : bouton ⤢ flottant au focus des champs texte/zones de texte (`data-noexpand` pour exclure), grande zone d'édition, `textarea{resize:vertical}`.

## 3.166.0 — Explorateur : un seul audit regroupant les attendus, correctif exécution

- `scoutNormalize` regroupe les étapes a11y (et legal) en une seule ; chaque contrôle devient un « attendu » (`st.checks`) vérifié par `a11yFreeCheck` sur le bloc ciblé (ou la page) ; verdict conforme / non conforme / indéterminé (à confirmer), compté dans le résultat et l'export HTML.
- Le HTML du bloc ciblé est fourni au modèle pour construire le plan.
- Correctif : `runCampaign` exigeait `lastSuite` (erreur « reading 'stories' ») : `scoutExecute` fournit un jeu temporaire et restaure celui de l'utilisateur.

## 3.165.0 — Mode « besoin » en accessibilité, Explorateur : élargir / tester ce bloc

- `a11y-besoin.js` : fieldset « 🧠 Décrire mon besoin » dans la carte ♿ Audit. Texte libre + pièces jointes (mêmes formats que l’Explorateur) + bloc ciblé → compréhension, critères retenus, manque, attendu. « Appliquer à l'audit » coche critères, critère précis, preuves et attendu (à relire avant de lancer).
- Explorateur : export HTML du tableau de résultats (`scoutHtmlReport`) : action, attendu, résultat, preuve par étape, constats a11y/juridiques, critères d'acceptation.
- Explorateur : `▲ Élargir` (`a11yParentSelector`), `🧪 Tester ce bloc`, capture du bloc jointe automatiquement (une fois par bloc, confirmation avant envoi), consigne « déjà sur la page : ne pas ouvrir ».

## 3.164.0 — L’Explorateur : icône déplaçable, résultats des agents comme l'agent accessibilité

- L'icône flottante se déplace par glisser-déposer (position mémorisée dans `wolfFabPos`) ; un clic simple ouvre le chat. Le dessin reste un loup original.
- Appel de l'agent accessibilité ou juridique depuis l’Explorateur : 1) carte des constats avec positionnement (sélecteur, coordonnées, 📍 localiser, tableau global, création de bugs) ; 2) validation constat par constat ; 3) rapport détaillé `.md`.
- Pièces jointes (collage, glisser, 📎 ; `loup-pj.js`) et focus sur un ou plusieurs blocs (🎯 / sélecteur) pris en compte dans le plan et l'exécution.
- Plan modifiable : ➕ ajouter une phase (test, scénario, accessibilité, juridique), 🗑 supprimer ; les phases hors périmètre restent bloquées.
- 🖼 : image d'icône personnalisée (`wolfIcon`, 300 Ko max), clic droit sur l'icône pour revenir au loup par défaut.
- `bindA11yCard` accepte une fonction de sortie, pour afficher ses messages dans le chat de l’Explorateur.

## 3.163.0 — 🧭 L’Explorateur (chatbot libre)

- `loup.js` : conversation libre en français ; icône flottante 🧭 (module `scout` masquable) et bouton de l'en-tête ouvrent le chat d'un clic. Historique gardé (`wolfChat`, 30 messages), 🗑 pour repartir de zéro.
- Protocole : le modèle répond en JSON (`reply`, `lire`, `plan`). `lire` = lecture de l'onglet actif ou de tickets Jira (confirmation à chaque lecture) ; `plan` = bulle « Voilà ce que j'ai compris » avec étapes cochables et bouton **Valider et exécuter** : aucune exécution sans ce clic. Correction = simple message en français.
- Exécution identique à 3.162 (`scoutExecute` : tests avec preuves, scénarios rejoués, agents accessibilité et juridique, domaines autorisés, garde-fous paiement) ; le résultat s'affiche dans la conversation.
- La carte à formulaire de 3.162 est remplacée par le chat.

## 3.162.0 — 🧭 Agent explorateur

- `explorateur.js` (bouton 🧭, famille Exécuter, module `scout` masquable). Lecture : onglet actif, tickets Jira (lecture seule) ou texte collé ; le texte et les noms de scénarios sont envoyés au modèle après confirmation (aucun mot de passe ni e-mail).
- Restitution en français : compréhension, besoin, instructions, critères d'acceptation, éléments manquants, hypothèses, étapes prévues (une phrase chacune). Correction en langage naturel (« 🔁 Relire »), décochage d'étapes, **validation obligatoire** avant exécution.
- Exécution : étapes « qa » (cas avec preuves via l'agent de test), « scenario » (scénario enregistré rejoué, prérequis conservés), « a11y » (agent accessibilité), « legal » (agent juridique). Étapes dont la page est hors des domaines autorisés : bloquées. Paiement : mêmes garde-fous que l'outil (case 💳 + recette).
- Résultat : tableau par étape, suivi des critères d'acceptation, 🔮 ajout des cas réussis à l'oracle, rapport Markdown.
- Limites : le plan dépend du modèle configuré (jamais appelé en réel ici) ; les sous-agents appelables sont ceux listés ci-dessus (pas les autres modules) ; la correspondance critère ↔ étape se fait sur le texte du critère.

## 3.161.0 — Validation des critères d'acceptation

- Nouveau `ac-validate.js`. Seuls les critères **écrits** dans le ticket (champ « critères d'acceptation ») sont listés ; rien n'est inventé ; aucun bloc si le ticket n'en a pas.
- 🧪 Tickets de test › Détecter les cas : bloc « ✅ Critères d'acceptation » par ticket, case de validation obligatoire avant « Exécuter » ; chaque critère retenu devient un cas avec preuves (dédoublonné avec les attendus déjà détectés) ; tableau de suivi critère → ✅ validé / ❌ non validé / ⚠ non exécuté.
- ♿ Ticket accessibilité : même bloc, validation requise avant « Auditer » ; après l'audit RGAA, liste des critères avec les critères RGAA audités correspondants (ou « à valider à la main ») et un verdict à poser par la testeuse (non calculé automatiquement).

## 3.160.0 — Tableau de preuve HTML + CSS

- Option 📋 de l'audit ♿ ciblé : tableau Critère / Élément (HTML) / Attendu / Constaté / CSS constaté / Verdict, calculé sur le bloc (tous les critères si aucun n'est coché) : contraste (ratio WCAG, fond blanc supposé si transparent, ⚠ si image ou dégradé), alt des images, libellés des champs, noms des liens/boutons, ordre des titres, clavier (tabindex positif, outline supprimé sans remplacement), ARIA (rôle valide, aria-hidden sur élément focalisable), zones ≥ 24×24 px, tableaux.
- Les ❌ du tableau font échouer l'attendu. 160 lignes au plus.
- Limites : analyse statique du DOM et des styles calculés (pas de survol/état focus réel) ; le focus est jugé sur les règles CSS qui retirent l'outline ; à confirmer à la main pour les ⚠.

## 3.159.1 — Audit ciblé : motif de l'attendu non atteint

- Le résultat et le rapport HTML donnent le motif. Une consigne non vérifiée par l'IA (refus, erreur) fait échouer l'attendu au lieu de passer.

## 3.159.0 — Accessibilité : attendu pré-validé, preuve et données ; suppression du coéquipier

- Audit ♿ ciblé : l'**attendu** est proposé (bloc, critères, seuil), modifiable, et doit être validé (case à cocher) avant le lancement. Résultat : « attendu atteint / non atteint » (aucune violation bloquante et avis IA « conforme »).
- Options à la demande : **📸 preuve** (capture découpée sur le bloc, l'onglet doit être visible) et **🧾 données** (code HTML du bloc) ; **rapport HTML** téléchargeable (attendu, verdict, constats, capture, code).
- Module **🤝 Coéquipier testeur supprimé** (fichier `teammate.js`, bouton, famille Exécuter, module masquable). Le 🔮 oracle de tests reste disponible depuis le mode Libre et les scénarios enregistrés. Les anciens historiques du coéquipier (`mateHistory`) restent en stockage mais ne sont plus affichés.

## 3.158.0 — Accessibilité : bloc ciblé + critère précis

- Page ♿ Audit, nouveau cadre **🎯 Cibler un bloc et un critère** (facultatif) : sélecteur CSS du bloc ou bouton 🎯 pour cliquer sur la page ; critères à cocher (règles axe-core regroupées) et/ou critère saisi.
- Saisie = identifiant de règle axe (ex. `color-contrast`, audit restreint à cette règle) ou consigne libre : l'IA lit le code HTML du bloc (6 000 caractères au plus, sans script, après confirmation) et rend un avis « conforme / non conforme / indéterminé » avec limites — estimation à confirmer.
- Un bloc introuvable est signalé avant le lancement. Avec un bloc ou un critère, le parcours clavier et lecteur d'écran de toute la page n'est pas rejoué. Ces choix ne sont pas gardés par 💾.

## 3.157.0 — Libre : contrôles supplémentaires, un seul accès Playwright

- Le bouton Playwright du menu **Outils** est supprimé : l'automatisation s'ouvre par le bouton 🤖 de l'en-tête.
- Options de lancement, bloc **Contrôles à ajouter au plan Libre** : 🧮 vérifier le calcul, 🛒 vérifier le panier, 💳 mode de paiement, 🚚 mode de livraison. Elles s'ajoutent à la demande du plan (Libre, coéquipier, n8n) et se résument dans la ligne « Options de ce lancement ». Le paiement final reste soumis à la case 💳 et à la recette.

## 3.156.0 — Coéquipier en mode Libre + oracle de scénarios validés

- **🤝 Coéquipier testeur** : bouton « 🚀 Tester directement » = logique du mode 🧪 Libre (mission + spécification Jira/consigne + prérequis + oracle + mémoire des exécutions → plan relu puis exécuté), sans rédaction de cas. La matrice reste une option.
- **🔮 Oracle de tests** : nouveau type « scénario validé ». Ajout depuis un test Libre réussi (carte après exécution), depuis les cas PASS du coéquipier (matrice, historique) et depuis un scénario enregistré (bouton 🔮 Oracle, cas validés). Dédoublonné, 200 entrées max ; relu par la conception et l’exécution.
- Limites : la rédaction du plan dépend du modèle configuré (jamais appelé en réel ici) ; Firefox non chargé.

## 3.155.0 — Coéquipier : génération de la matrice fiabilisée

- 3 appels courts au lieu d'un seul long (pas de dépassement de délai ni de JSON tronqué) ; récupération des cas complets d'une réponse abîmée ; étapes acceptées en texte « action ⇒ attendu » ; erreurs visibles sous le bouton et dans la conversation.

## 3.154.0 — 🤝 Coéquipier testeur

- Nouveau module `teammate.js` (bouton 🤝, famille Exécuter, module `mate` masquable) : mission + spécification (Jira lecture seule, consigne libre) → matrice de cas à valider → exécution avec preuves → sauvegarde (scénario, historique, rapport).
- S'appuie sur les scénarios validés (prérequis rejoués via le bloc d'import commun), les exécutions passées et les connaissances récoltées ; aucune donnée inventée (variables {{…}}, champ « à préciser »).
- Paiement : case 💳 + confirmation, uniquement sur l'environnement de recette configuré (même verrou que le reste de l'extension).

## 3.153.0 — Import de scénarios enregistrés dans les modules de test

- Nouveau fichier `scn-import.js` : bloc « 📼 Importer des scénarios enregistrés » monté dans 🧪 Exécuter des tickets de test, 📧 Comptes yopmail et l'éditeur de cas.
- Cas repris avec leurs actions rejouables ; prérequis ajouté une fois ; option « enchaîner sur la même page ».
- Données : variables listées avec leur valeur, 🎲 génération des données de création, remplacement (copie) d'une adresse yopmail figée par `{{yopmail.email}}`.

## 3.152.0 — Sortie BDD (Cucumber + Playwright + POM)

- Nouveau format « 🥒 BDD » (par défaut) : `features/*.feature` (Gherkin FR), `src/steps/qa-agent.steps.ts` (stepdefs TypeScript), `src/pages/*.ts` (Page Objects Playwright : Locator, getByRole, expect…), plus support Cucumber, `cucumber.js`, `package.json`, `tsconfig.json`.
- Vérifié : le zip généré passe `tsc --noEmit` et s'exécute avec cucumber-js + Chrome sur le site de test.
- Limites : la page courante est déduite des navigations et des contrôles d'URL ; les contrôles « attendu » sans assertion enregistrée restent des commentaires ; scénarios jamais rejoués = @a-completer (pending).

## 3.151.0 — Module Automatisation Playwright reformulé

- Étapes : ① tests à automatiser (cases « 🎭 Automatiser » / « 🚫 Écarter » dans la liste) → ② format de sortie → ③ options → ④ aperçu / export.
- Formats : script Playwright (.spec.ts ou .spec.js CommonJS), projet complet CI, transfert incrémental, plan Markdown, lot JSON/CSV, résultats JSON, sauvegarde de scénarios.
- Blocs facultatifs (options mémorisées) : 📥 Importer, 📊 Suivi, 🗑 Supprimer.
- Limites : non testé dans Firefox ni avec un vrai dépôt CI ; la conversion JavaScript couvre les constructions générées par QA007 (vérifiée par `node --check`).

## 3.150.0
- Modules Automatisation et Playwright fusionnés (`automate.js`) : ① Importer, ② Qualifier (cas et scénarios), ③ Transformer en Playwright, ④ Exporter / transférer, ⑤ Supprimer.

## 3.149.0
- Tickets de test : validation avant exécution des pages/frames détectés et des conditions de test (`exec-pages.js`) ; vérification de la page à chaque cas (recherche dans les onglets, sinon demande) ; 📌 épingle de l'onglet d'exécution.
- Module Playwright : plan d'automatisation en blocs (à automatiser / à transformer / à exporter / à supprimer) + import de scénarios (`pw-plan.js`), décisions mémorisées (`pwPlan`).

## 3.148.0
- Blocs et sous-blocs déplaçables (⬆ ⬇, glisser, Alt+↑/↓), ordre mémorisé ; « ↺ Ordre d'origine ».
- E2E : insertion d'un scénario/test enregistré dans une squad à la position choisie ; ⬆⬇ sur les tests de la squad.
- Scénarios : construction d'un scénario depuis des cas enregistrés (`e2e-saved.js`).
- Infobulles sur toutes les icônes (`tooltips.js`).
- Ticket accessibilité : confirmation de la compréhension (critères + page) avant audit (`a11y-ticket.js`).
- Étapes/actions supprimées jamais sauvegardées (rejeu `rp` aligné, hash).
- Guide : schéma de l'outil.

## 3.146.0
- Tickets de test : détection des cas à tester (Gherkin, rubrique « Cas à tester », bug, critères, tickets liés). Accessibilité : ticket à tester → critères RGAA/WCAG repérés → audit RGAA limité à ces critères.

## 3.145.0
- Modèles IA : catalogue, liste à jour du fournisseur, saisie libre, préréglages compatibles OpenAI. Jira : PAT et serveur MCP + clé API (lecture seule).

## 3.144.1
- Arborescence apprise prioritaire ; exploration logique habituelle en repli.

## 3.144.0
- Apprentissage suivi à la rédaction et à l'exécution (règles explicites) ; notification de fin d'apprentissage pris en compte.

## 3.143.0
- Blocs des modules colorés et repliables (blocks-ui.js).

## 3.142.0
- Apprentissage du site transféré dans Versions (bloc 4 : relevé, alimentation, comparaison à l'appris, saisie/import, liste) ; Options renvoie vers ce module.

## 3.141.0
- Apprentissage : outils de repérage du site (architecture) saisis/importés dans Options ou alimentés depuis Exploratoire › Site.

## 3.140.0
- Preuves avant/après pour les étapes de changement d'état ; suppression réelle des exécutions (stockage, historique, dépôt local) ; bloc « Enregistrement et test global » séparé du compte de test dans les options.

## 3.139.0
- Rapports (campagne et cas) : colonne « Preuve (capture) » par étape dans le détail de chaque cas exécuté ; capture prise à chaque étape pour tous les cas (onglet testé activé avant capture). Colonne « Données » si présente.

## 3.138.1
- Preuves : affichage des vignettes et du .zip en mode campagne (ticket de test).

## 3.138.0
- Tickets de test : captures d'écran avec bandeau à chaque étape, dossier de preuves .zip, téléchargement auto en option. Correctif : colonne Données transmise à l'agent.

## 3.137.0
- Xray Cloud : lecture du tableau Action/Données/Résultat attendu dans l'onglet Jira ; colonne Données = état requis, recherche de la bonne donnée (action « retour »), donnée introuvable = bloqué.

## 3.136.1
- Tickets de test : étapes uniquement, critères d'acceptation exclus.

## 3.136.0
- Jira : exécution directe des tickets de test (type ou étiquette, Xray ou non) sans rédaction ; module « Tickets de test » ; lecture d'étapes multi-sources (Gherkin, champ, commentaire, sous-tâches).

## 3.135.1
- RGAA : échecs IA non mémorisés, message d'aide fournisseur, relance possible.

## 3.135.0
- Accessibilité : couverture des 106 critères RGAA (collecteur de page rgaa-full.js, contrôles de code, NA proposés, jugement assisté IA, parcours guidé, tests officiels dans le référentiel).

## 3.134.0
- Accessibilité : rapport RGAA spécial (106 critères, nom de la règle, état de conformité, graphes en %, export HTML).

## 3.133.1
- Accessibilité : diagnostic d'accès à la page + message explicite quand Chrome bloque l'injection (« Blocked »).

## 3.133.0 (RGAA dans Accessibilité, Automatisation autour du dépôt CI)
- RGAA 106 critères : bouton dans la carte du module Accessibilité.
- Automatisation : import du dépôt Playwright, rapprochement cas ↔ tests, transfert incrémental (<testDir>/qa-agent/), confirmation par ré-import.

## 3.132.0 (Production, RGAA 106, Automatisation)
- Alerte production : bandeau rouge « accès limité », confirmation avant plan / clic sur tout.
- Module ♿ RGAA : 106 critères, référentiel mettable à jour (URL / fichier), jugement et taux, exports.
- Module 🤖 Automatisation : suivi, lot JSON/CSV import-export, projet Playwright + CI/CD (GitLab, GitHub), résultats CI.

## 3.131.0 (Corrections du plan de pilotage)
- Sécurité IA : blocage sur production + bandeau, plafond d'appels, jetons affichés, secrets exclus, modèle 5.5, gestion du refus.
- Charge limitée au test de fumée ; PASS exigeant une assertion ; export fixme ; exécutions programmées bornées ; reprise par checkpoint ; perf 3 passages (médiane).

## 3.130.0 (Exploratoire : rapport global, profondeur de clic)

- explore.js : `exploClickAll` en file de pages (`depth` 1-3, `total`, `pagesSeen`, `trail` → `path` des écarts), `exploStats` / `exploSynthHtml` (synthèse par norme), `exploReportHtml(mode all|bugs|ok)` + bouton « Télécharger le rapport », `r.defect` mémorisé à la création ; `exploSaveCfg` sérialisé (file de promesses). Réglages `exploCfg.depth`, `exploCfg.clickTotal`.

## 3.129.0 (Exploratoire : vues, normes, retest, clic sur tout)

- explore.js : `exploListClickables`, `exploDismissPopups`, `exploClickAll` (options `clickAll`, `clickMax`, `popup` close|avoid, `deep`), `exploReadUrl(url,cfg,after)`, `exploSettle`; `EXPLO_WHY` + `exploWhy` (ce que demande la norme), `exploRetest` (relecture en fenêtre neuve ou rejeu du clic via `replay`), `exploTable` / `exploResultCard` refondus (vue `common|type|page`, `<details data-g>`, confirmation `st`, double clic d'avertissement avant création de défauts non confirmés). `exploClickInPage` accepte `{href, exact}`.

## 3.128.1 (Exploratoire : parcours guidé)

- explore.js : `exploParseGuide` (étapes par ligne : clic / retour / défilement), `exploPlanAI` (option IA, JSON d'étapes), `exploClickInPage` (monde MAIN : recherche du lien/bouton par nom visible, garde-fou `EXPLO_RISK`, refus des `submit` sauf option), `exploAfterClick` (effet visible, erreurs JS, code HTTP), `exploRunGuided` (contrôle des normes après chaque étape, `path` = étapes de reproduction du défaut). Config `exploCfg.ai` / `exploCfg.forms`.

## 3.128.0 (module Exploratoire, correctif pied de page)

- explore.js (nouveau) : `exploPageFacts` (relevé passif dans la page), `EXPLO_CHECKS` (≈33 contrôles rattachés à ISO 25010, Nielsen, WCAG/RGAA, web/SEO, Core Web Vitals), `exploSiteChecks` (robots, sitemap, soft 404), `exploCheckLinks`, `exploRunSite` (fenêtre non focalisée par page), carte `openExploCard` (config `exploCfg`), défauts via `createDefectFromAnomaly` après approbation. Options optionnelles : axe-core, Cyber, pied de page.
- Enregistrement : bouton `#exploBtn`, header-launcher.js (famille Contrôler), MOD_SINGLE, ACT_IDS, visibilité `moduleOn('explo')`, MODULE_LABELS.
- legal-footer.js : `__legalFooterInPage` lit tous les conteneurs de pied de page (hors modales), défilement + évènement scroll, boutons, correspondance sur l'adresse (`hre`), `extra` = liens légaux hors pied de page ; ancienne fonction dupliquée supprimée ; pagectl.js `footMissing` aligné.

## 3.127.3 (navigation privée)

- theme-init.js : thème enregistré aussi dans `chrome.storage.local` (`qaTheme`, partagé avec la navigation privée dont le localStorage est vide) ; `qaThemeSeen` = apparence réelle vue en fenêtre normale, reprise en privé quand le thème est « auto » (`chrome.extension.inIncognitoContext`). `qaSaveTheme` utilisé par options.js ; guide.html respecte `data-theme`.

## 3.127.2 (IHM : image de la page collée)

- ihm.js : source `img` (zone `#ihmPageZone`, `setPageImg`), `ihmDetailCompare` accepte une page `shotOnly` (pas de DOM, pas de contrôles locaux, consigne « image uniquement » à l'IA) ; le collage dans la zone va à la page, ailleurs à la maquette.

## 3.127.1 (IHM : sources claires)

- ihm.js : section 2 refondue en ① Maquette (lien Figma, images, champ `#ihmPaste`) et ② Page (🌐 lien `ihmReadUrl` — fenêtre non focalisée lue puis fermée, 📋 `#ihmHtml` HTML ou texte brut, 📑 onglet, 📸 bibliothèque).

## 3.127.0 (IHM page copiée, mode libre, création de compte)

- ihm.js : bibliothèque `ihmLib` (6 pages max, `ihmCopyActivePage`, `ihmShrink`), source de comparaison « onglet actif / page copiée / HTML collé » (`ihmFromHtml`), `ihmDetailCompare` accepte `opt.copied` (aucune lecture de l'onglet) ; 📍 désactivé sans onglet réel.
- sidepanel.js : `freeAnalyse`, `renderComprehension`, `planMissingNames` / `renderMissingData`, `FREE_TEMPLATES` (puces `#freeChips`), aide `#dockHint` selon le mode ; `accountFlow` (détection sur tout le cas) dans l'exécution.
- yop.js : `isAccountCreationText`. prompts.js : `PLAN_SYSTEM` (bloc `comprehension`, règles création de compte, `[À RENSEIGNER : …]`).
- theme.css : classes ajoutées uniquement (`.chips`, `.chipbtn`, `.miss`, `.ihm-src`…), en-tête et design inchangés.
- Prompt « plan » personnalisé : non remplacé automatiquement → « retour aux valeurs d'origine ».

## 3.126.1 (revue)

- tracking-target.js : `trkApplyEdits` garde l'index d'origine (`_i`) ; `trkCopyBlockHtml` prend la capture mémorisée de la bonne ligne ; éditeur des constats branché par `ed.onclick` (plus d'écouteur ajouté à chaque ouverture).
- signup-explore.js : bouton « Se connecter » écarté s'il partage son formulaire / overlay avec un mot de passe (`host`, `pwBlock`).
- perf-load.js : `PL_MAX_INFLIGHT` = 256 requêtes simultanées (file d'attente `acquire` / `release`, temps mesuré à l'envoi).
- sidepanel.js : cache `bar.__html` remis à zéro quand la barre est vidée et redessin si elle est vide.
- Test : e2e/v3126b-test.js (3 cas échouent sur la 3.126.0).

## 3.126.0

- Agent Rovo retiré : sélecteur et gestion dans la recherche Jira (sidepanel.js), `q.rovo`, `getRovoAgents`, `setRovoAgents`, `searchJiraAccounts`, chemin `/user/search` de la liste blanche, `assigneeId / assigneeApp` (jira.js) ; la clé `rovoAgents` est effacée au chargement.
- signup-explore.js : `deepAll` (Shadow DOM) pour les champs et les boutons, `sxActivate` cherche dans les Shadow DOM ; boutons « Se connecter / Mon compte » (`login`) activés après « Créer un compte » (`openOverlays`, 4 activations au plus, aussi après chaque page visitée) ; bouton « Créer un compte » de type button dans un formulaire de connexion activable (seuls les `type=submit` sont écartés) ; envoi réel détecté (`realSub`) et formulaire de connexion reconnu (`LOGSUB`) ; lecture de tous les cadres (`allFrames`, `frameOf`). `qaTabStream` : `chrome.tabCapture.getMediaStreamId` + `getUserMedia`, repli `getDisplayMedia` (utilisé aussi par l'enregistrement du panneau).
- manifest.json (Chrome) : permission `tabCapture` (absente du manifeste Firefox).
- Tests : e2e/v3126-test.js ; v3124 et v3125 adaptés.

## 3.125.0

- sidepanel.js : `refreshRunBar` redessine seulement si le HTML change (`bar.__html`) ; mode réduit `runCtl.compact` (stockage local `qaRunCompact`, boutons `data-rc=compact/expand`) ; éditeur du pas en pause `runStepEditor` (`.run-edit`, `data-re=ok`) conservé entre deux rafraîchissements ; « ✏ Modifier ce pas » met en pause et ouvre l'éditeur. Filtre Rovo : option « tous » retirée.
- signup-explore.js : blocs de champs en overlay (`OVL`, `ovlOf`), premier écran e-mail seul accepté, `form.overlay` ; `sxActivate` n'écarte plus un `<button>` sans type hors formulaire ; `SX_OV_DEFAULT`, `sxOverlayCfg` (stockage `sxOverlay`), `sxOverlayScreens`, `sxOverlayPlan`. sidepanel.js : réglage 🪟 dans 📧. yop.js : `yopOverlayContext` (conception via `yopCreateContext`, exécution via `agentExecContext`).
- perf-load.js : `PL_MAX_USERS` 50 000, `PL_MAX_REQ` 500 000, `plMax` / `plMin` (plus de `Math.max(...)` sur les grands volumes), conseil .jmx au-delà de 1 000 utilisateurs.
- Tests : e2e/v3125-test.js ; v3112 et v3124 adaptés.

## 3.124.0

- jira.js : liste blanche GET `/user/search`, `/attachment/content/{id}`, `/attachment/thumbnail/{id}` ; `jiraGet(…, { binary })` ; story `images` ; `issueRow.assigneeId / assigneeApp` ; `buildSearchJql` + `q.rovo` (assignee) ; `getRovoAgents`, `setRovoAgents` (stockage `rovoAgents`), `searchJiraAccounts`, `jiraImageData`. sidepanel.js : sélecteur `name=rovo`, gestion `.js-rovo`, agents repérés `data-rovopick`.
- next-action.js : `watchTask` (tâche longue = bandeau ⏳ ou exécution), repère vert `qa-done`. sidepanel.js : `resDelete` + bouton `.res-del` dans `foldify` (cartes hors module).
- tracking-tickets.js : `trkTicketImagePlan` (stockage `trkTicketImgPlan`), `trkImageReadButton`, `trkMergePlan` ; plan du ticket enrichi des images lues. tracking-target.js : lecture auto si l'attendu n'est qu'en image ; `TRK_COLS`, `trkColsOf`, `trkCompareTableHtml(rows, shots, cols)`, `trkApplyEdits` (event, gap, validated, cx, deleted), éditeur des constats et des colonnes, `refreshCard`, `trkCopyBlockHtml`.
- copy-block.js (nouveau) : `copyBlockOpen(container, html, titre)` — blocs modifiables, ↑ ↓ 🗑, copie HTML + texte, ⬇ HTML.
- perf-load.js : `startUsers`, `users` ≤ 100, `PL_SPEEDS`, `rps` (cadence globale), ConstantThroughputTimer dans le .jmx.
- Tests : e2e/v3124-test.js ; v3123 adapté.

## 3.123.0

- expected-detect.js (nouveau, panneau et QA-ALM) : `ticketExpected` (rubriques, Gherkin, tableaux, exigences), `ticketJsonEvents` (dataLayer.push multi-lignes), `ticketExpectedPrompt`. Utilisés par `storyToPrompt`, `fetchJiraBugRepro`, `trkExpectedFromText`, le texte collé et `importJiraStory`.
- tracking-target.js : `trkSaveResult` garde `bug` et `retests` ; re-test du bug (`.trk-retest`, anomalie QA-ALM Corrigée / rouverte, rapport régénéré) ; éditeur `data-tv=edit` (stockage `edits`, `trkApplyEdits`), `trkProofHtml(…, extra)`.
- sidepanel.js : `actionLabel`, `runCtl.pending` / `runCtl.ignoreNext`, bouton `data-rc=ignoreact` ; la pause après la réponse IA est remplacée par la pause avant chaque action. resume.js : `data-sp=skipact`.
- header-launcher.js : jeu d'icônes SVG au trait (`window.qaIcon`). sidepanel.html : badge du modèle `#prov` masqué.
- perf-load.js (nouveau) : test de charge GET (≤ 20 utilisateurs, ≤ 2 000 requêtes, domaines autorisés), `plAggregate`, `plChart`, `plJtl`, `plJmx`, monté par `perfLoadMount` dans la carte ⏱.
- Tests : e2e/v3123-test.js ; v3121 et v3100 adaptés.

## 3.122.0

- ui-theme.js (nouveau, toutes les pages) : `UI_PRESETS`, `uiApplyColors` (variables `--hdr`, `--hdr-tx`, `--accent`, `--modopen`, `--bg`), `uiOn` (contraste), `uiFromDesign` (jetons JSON W3C / Style Dictionary / Figma Tokens ou variables CSS), stockage `uiColors`. options-colors.js : palettes, sélecteurs de couleur, aperçu, import.
- sidepanel.html : logo et nom retirés de l'en-tête, `#agentBar` masqué, fond `--hdr`, modules ouverts `--modopen` + liseré, icônes de l'en-tête 30 × 28, flèche de repli SVG. header-launcher.js : raccourcis = modules ouverts (✕ → `modDelete`), bouton `mecaBtn`. mechanic.js : pas de barre flottante dans le panneau (`MECA_SIDE`), `window.mecaOpen`.
- Tests : e2e/v3122-test.js ; v3112, v3116, v3119, v3121 et meca-check adaptés.

## 3.121.0

- header-launcher.js (nouveau, chargé en dernier) : boutons des modules déplacés dans trois familles (`.hl-fam`, `.hl-pop`, `.hl-item`), récents (`hdrRecent`), « ⋯ » réglages rapides, `window.hlSync` (visibilité et module ouvert), options de lancement dans `#dockOpts`. Les boutons d'origine gardent leurs identifiants et leurs actions.
- team.js : `getMyModules` (stockage `myModules`), `moduleOn` respecte le choix personnel avant la règle d'équipe (administratrice comprise) ; `MODULE_LABELS` + tracking, ihm, yop, tags, alm. options.html / options.js : rubrique `#mesmodules` (`renderMyModules`). sidepanel.js : visibilité des boutons de l'en-tête et mise à jour en direct.
- Test : e2e/v3121-test.js (avec captures de l'en-tête).

## 3.120.0

- playwright.js (nouveau) : `pwRecordRun` (dernière exécution par cas, stockage `pwRuns`, enveloppe de `runPlan`), `pwSources`, `pwSpec` (exécution réelle via `toPlaywright`, sinon `pwSkeleton` en `test.fixme`), `pwResults`, `pwZip` (zip sans compression), `pwProjectFiles`, `openPwCard` (bouton 🎭 `pwBtn`, `MODULE_LABELS.playwright`).
- qa-alm.js / qa-alm.html : `almProjectGate` ouvre QA-ALM sans condition (sélecteur « Données » seulement s’il reste d’anciens projets rangés) ; `almCfg` ignoré. options.html : rubrique QA-ALM retirée, options-qaalm.js supprimé.
- Tests : e2e/v3120-test.js (le projet exporté a été lancé avec Playwright 1.63 : 1 réussi, 2 squelettes ignorés) ; v3106 et v3108 adaptés.

## 3.119.0

- pagetag.js (nouveau, chargé en dernier) : `qaTags` (stockage `qaPageTags`), `qaTag`, `qaTagInPage` (repère en shadow DOM fermé), `qaTagWrap` (enveloppe de runPlan, pcRun, cyberAnalyzeTab, runA11yAudit, runLegalAudit, trkCaptureEnsure, ihmRun, perfMeasure), `openTagsCard` (bouton 📑 `tagsBtn`, option `qaTagCfg.badge`) ; `captureTab` masque le repère pendant la capture.
- sidepanel.html / sidepanel.js : repli redessiné (bandeau replié, chevron pivotant, animation) ; pagectl.js et legal-card.js : sections `.ihm-pane` règles / libres.
- Test : e2e/v3119-test.js.

## 3.118.0

- cyber-norms.js (nouveau, panneau et QA-ALM) : `CYBER_NORMS`, `getCyberConfig` / `cyberSaveCfg` (stockage `cyberCfg` : normes, gravité minimale, pages max), `cyberDesignText` (relu par `designSystem`).
- cyber.js (nouveau, panneau) : `cyberDocFacts` (faits du document, monde MAIN puis isolé, jamais de valeur sensible), `cyberHeaders` (GET), `CYBER_CHECKS` (22 contrôles rattachés aux normes), `cyberEvaluate`, `cyberAnalyzeTab`, `cyberExplore` (même domaine et chemin, regroupement par contrôle), `cyberResultCard` (approbation → `createDefectFromAnomaly` + `bugWithGlobal`, CSV), `openCyberCard` (bouton 🛡 `cyberBtn`, `MOD_SINGLE`, `MODULE_LABELS.cyber`).
- pagectl.js : contrôle `cyber` (`r.cyber.norms`), constats et rejeu (`replay.kind = 'cyber'`). sidepanel.js : consigne d’exécution « jamais d’attaque ».
- Test : e2e/v3118-test.js.

## 3.117.0

- vertree.js : `vtScope` / `vtInScope` (périmètre = chemin du site A), `vtGroup(u, depth, base)` (profondeur relative au chemin), accueil lu pour la découverte sans être compté, site B réduit au même chemin quand il n’est qu’un domaine.
- Test : e2e/v3115-test.js complété.

## 3.116.0

- sidepanel.js / sidepanel.html : en-tête de module = titre, 🗑 (`TRASH_SVG`, rouge) puis ▾ à droite et agrandi ; bouton `#resetMods` en poubelle rouge.
- qa-irritants.js (nouveau, panneau et QA-ALM) : `EXEC_QA_RULES` (QA intelligent, champ `irritants`, échec `bloquant:false`), `recordTestEditSkill` / `testEditSkillsText` (stockage `testEditSkills`), `testOracleText` (stockage `testOracle`, conception et exécution), `collectIrritants`, `irritantsCard` (fin d’exécution, ➕ oracle, CSV) ; sidepanel.js : échec non bloquant passé sans attente ; `saveStepAdjust` enregistre la compétence ; testcases.js : oracle dans `designSystem`.
- pagelock.js / pagectl.js : blocage `lock: 'page'` (chemin exact, `pageLockDepthLabel`).
- Tests : e2e/v3116-test.js, v3115 et v3112 complétés.

## 3.115.0

- pagelock.js (nouveau) : `pageLock`, `pageLockScope`, `pageLockOk`, `pageLockSet` / `pageLockClear` (stockage `pageLock`), `pageLockGuard` ; pagectl.js : paramètre `lock` (0 / 1 / 2) de la règle, posé par `pcRun` (lancement manuel), consigne dans les tests libres ; sidepanel.js : navigation refusée hors périmètre, retour après un clic sortant, consigne « PAGE BLOQUÉE » dans le prompt d’exécution ; 🗑 de la session Page lève le blocage.
- vertree.js (nouveau) : `vtCrawl` (lecture GET, liens du même domaine), `vtGroup`, `vtCompare`, `vtHtml`, référence `verTreeRef` par profondeur, `vtMount` ; vercmp.js : rubrique « 🌳 3. Comparaison de profondeur ».
- Test : e2e/v3115-test.js.

## 3.114.0

- tracking-target.js : `trkConfirmPage` (confirmation avant ⏺ Capturer / ▶ Exécuter), ligne « 📄 Page ciblée » mise à jour sur changement d’onglet.
- sidepanel.js : `modDelete` / `modDeleteAll` (🗑 Supprimer la session, remplacent `modReset` / `modResetAll`) ; tracking-debug.js : bouton `data-trk=reset` → suppression de session ; `runTabsEnd` ne garde plus d’état « stopped » (bandeau supprimé).
- next-action.js (nouveau, sidepanel et QA-ALM) : bouton d’action suivant en gras + clignotement (`qa-next`, `qa-next-blink`).
- ihm.js : sections `.ihm-pane.maq` / `.ihm-pane.cmp` avec bandeaux ; résultat de la comparaison dans sa section.
- mechanic.js : ✕ masque aussi la barre 🔧 (`mecaBar`) ; réaffichée par `mecaOpenHelp`.
- Tests : v3112-test.js et v3112b-test.js complétés, v397 et v3100 adaptés.

## 3.113.0

- tracking-debug.js : `trkTgVendSel` (stockage `trkTargetVendors`), `trkTgVendOk`, `trkTgSaveSel`, `trkTgRun` ; `trkTargetHits`, `trkCompare(…, { all })` et `trkCheckOnTab` (pendant une exécution ciblée) filtrés sur ces traceurs.
- tracking-tickets.js : `trkUntestedRow` (statut « Non testé »), `trkResultRows` / `trkRowsFromRun` filtrés, `trkResultSummary.untested` (hors total).
- tracking-target.js : cases « 🎯 Traceurs à tester » (Tous / Aucun) dans l’onglet ciblé ; `trkRunTarget` n’exécute que les événements des traceurs cochés.
- Test : e2e/v3112b-test.js.

## 3.112.0

- sidepanel.js : `stepCtl` (`restart` / `back`), barre d’exécution avec bloc « ▶ Pas i/n » (`runCtl.stepInfo` : action, attendu, tentative), frise `.run-dots` et avancement de campagne `.run-tl` ; `openStepEditCard`, `applyStepEdit` (modification validée → `saveStepAdjust`, pas rejoué) ; ⏮ `backstep` (pas précédent rejoué) ; `stepBlockExplain` / `stepBlockHtml` dans `askStepAdjust` et dans l’alerte « Pas non exécuté » (✏ MAJ, 🐞 anomalie) ; barre de progression du plan toujours verte.
- sidepanel.js : `MOD_SINGLE` (une page par module et par session, `data-mod`), `modReset` (🔄 dans l’en-tête de la page du module) et `modResetAll` (bouton `#resetMods`) ; `runTabBarUpdate` masque le bandeau quand l’onglet d’exécution est fermé ; `legalCheckpoint` force le contrôle pendant un parcours juridique.
- signup-explore.js : `sxNoteParse` (consigne libre), lectures de page bornées (`sxTimeout`), départ depuis la consigne ou l’environnement actif, `sxGuidedPlan` (plan guidé sans formulaire), `sxVideoStart` / `sxVideoStop`, ⬇ vidéo et journal texte.
- legal-card.js / legal-footer.js : test du pied de page retiré de la page juridique (fonctions conservées pour 🎯 Page) ; `legalRunParcours` (scénario, adresses ou étapes décrites).
- Test : e2e/v3112-test.js (v3106 adapté).

## 3.111.0

- Suppression de perimetre.js et releases.js (bouton 🧭, chemin Jira des versions, MODULE_LABELS.perim, icône).
- testcases.js : `qaFigmaOn`, `qaFigmaToggle`, `figmaTglHtml` (bouton dans les cartes des modules de test) ; sans Figma : consigne de génération, `figma: null` et `figmaOff` dans `caseToPlan` ; sidepanel.js : étape Figma ignorée ; pagectl.js : contrôle IHM sauté.
- perf.js / perf-ui.js : `PERF_DEFAULT_CFG`, `PERF_KEYS`, `perfMedian`, paramétrage dans la carte (`drawCfg` / `saveCfg`), seuils de l’équipe dans la lecture, filtre et attente du suivi automatique.
- mechanic.js : `resetTab` et bouton ↺ par onglet.
- tracking-debug.js : `trkCompare(plan, evts, { all })`, `trkTargetHits`, `trkResetSession` (bouton 🔄) ; tracking-target.js : ⏺ Capturer, envois filtrés sur les événements demandés ; tracking-tickets.js : comparaison ciblée tous traceurs.
- Test : e2e/v3111-test.js (v3103 et v3100 adaptés).

## 3.110.0

- pagectl.js : constats avec `state` (à valider / validé / rejeté), `rp` (rejeu), `loc` (localisation choisie) ; `pcReplay` (juridique, IHM juridique, pied de page, tracking, contrôle libre), `pcPickInPage` (sélection d’élément dans la page), `pcAnnotatedShot` (capture annotée) ; bug seulement après validation.
- tracking-debug.js + sidepanel.html : onglets `.trk-t`, panneaux `.trk-pane` (bleu / orange) avec bandeau de mode ; le contenu ciblé est monté dans `[data-trkcible]`.
- qa-alm-e2e.js / qa-alm.html : `e2eScenarioOf`, `e2eDownload`, `e2eImportFile`, boutons ⬆ / ⬇ / 🗂 (saveScenario).
- perimetre.js : `perimCompute` renvoie toujours la vue versions (périmètre de squad retiré) ; team.js : libellé du module.
- Rovo : pas d’API publique de conversation ; l’API Jira « agents » (expérimentale) n’existe qu’en POST, donc hors du mode Jira lecture seule : non intégrée.
- Test : e2e/v3110-test.js (v3107 et v3109 adaptés à la validation des constats).

## 3.109.0

- pagectl.js : `pcConstatsRender` / `pcConstatsTableHtml` (constats consolidés, bugs, copie, CSV, HTML), `pcLocateInPage` (localisation par sélecteur ou texte de preuve) ; le tableau des contrôles libres ne porte plus ses propres boutons.
- theme.css : `.qa-stepn` (badge « Pas N ») et `ol.qa-steps` ; testcases.js (éditeur : en-tête de pas, libellés, ↑ ↓ 🗑), sidepanel.html (cartes), build.js, e2e.js, qa-alm.js, qa-alm-e2e.js, rapport HTML.
- mechanic.js : images de l’anomalie (`anoImgs`, `captureAnoScreen`, `addAnoImages`, `shrinkAnoImg`), défaut avec `shot` / `images`, `anomalyHtml` ; bug-html.js : rendu de toutes les images ; bug-html.js chargé aussi dans options, popup, agents et guide.
- Test : e2e/v3109-test.js.

## 3.108.0

- options-qaalm.js (nouveau) + options.html `#qaalm` : stockage `almCfg` = { projects, modules } ; qa-alm.js : `almProjectGate` utilise `almCfg.projects` (à défaut `jira.projects`), `almApplyModules`, `ALM_MODULES`, onglet E2E.
- qa-alm-e2e.js (nouveau) : `P.e2e`, `e2eRender`, `e2eWire`, `e2eGenerate` (designSystem + callLLM), `e2eMergedCase` (un cas enchaîné), exécution via `runInAgent`, enregistrement dans le plan (dossier « Parcours E2E »).
- ihm.js : 🧩 import du rendu Figma (`figmaLoadLink` + `figmaFrameImage`) dans les images, « page du site à comparer » ouverte avant `ihmDetailCompare` ; la preuve nomme l’écran Figma.
- Test : e2e/v3108-test.js.

## 3.107.0

- pagectl.js (nouveau, module `pagectl`) : règles de page (stockage `pageCtl`), `pcMatch`, `openPageCtlCard`, `pcRun` (juridique, a11y, footer, tracking, IHM, contrôles libres `pcFreeCheck` / `pcFreeRender`, tests libres via `onSendTestCases`), `pageCtlCheckpoint` appelé dans `runPlan` après `legalCheckpoint` (une fois par page et par campagne, `pcSeen`).
- sidepanel.html : bouton 🎯 Page ; team.js : MODULE_LABELS.pagectl.
- Test : e2e/v3107-test.js.

## 3.106.0

- ihm.js : `ihmRun` produit des constats (format de la comparaison du design) rendus par `ihmRenderDetail` (bugs, copie, CSV) ; `ihmRenderDetail(…, proof)` affiche les images à l’appui ; `ihmSideBySide` (maquette | page) sert de capture aux bugs ; `ihmFindPage` / `ihmGoto` / `ihmFindTable` : agent de recherche de la page liée à l’écran Figma ; `ensureAgent` avant la lecture des textes.
- legal-footer.js (nouveau) : `legalLinkedTargets`, `legalRunLinked`, `legalShowPageResult` (pages / parcours liés, `legalCfg.refPages`), `__legalFooterInPage`, `legalCheckUrl`, `legalFooterTest`, `legalFooterRender` (liens du pied de page).
- legal-card.js : pages / parcours sous chaque référentiel, boutons 🔗 et 🦶 ; bouton ⚙ Options retiré ; legal.js : bouton « Référentiel et gravité » retiré ; sidepanel.js : `legalCheckpoint` respecte `window.legalRunOverride` (parcours).
- qa-alm.html / qa-alm.js : en-tête (projet, indicateurs), styles ; `almProjectGate`, `almSwitchProject`, `renderKpis` ; stockage `almProjects` / `almCurrent`.
- Test : e2e/v3106-test.js.

## 3.105.0

- a11y-sr.js : `__a11yKbdSrInPage` rattache chaque localisation (axe-core transmis via `axeNodes`, clavier, lecteur) à une zone (annonce qui la contient, sinon région de page) → `audit.srZones` ; nom accessible avec placeholder.
- a11y-sr.js : `A11Y_EXPLAIN`, `WCAG_NAMES`, `a11yExplain` (pourquoi / critère / correction), `a11ySrZones`, `a11yZoneAnomaly` (un bug par zone, tous les constats), `a11ySrZonesHtml` / `a11ySrZonesBind`, « ℹ Pourquoi » dans la restitution, section Markdown par zone.
- a11y.js : transmet les nœuds axe-core à l’analyse lecteur / clavier.
- Test : e2e/v3105-test.js (audit réel sur une page de test).

## 3.104.0

- bug-html.js (nouveau, panneau et QA-ALM) : `bugWithGlobal` joint le tableau global de la page à l’anomalie, `defectsHtml` / `downloadDefectsHtml` produisent le HTML (fiches + captures + tableaux globaux dédoublonnés), `bugHtmlButton` ajoute « ⬇ Bug HTML ».
- sidepanel.js : `createDefectFromAnomaly` enregistre `kind`, `url` et le tableau global (`globalHtml`, ou `globalRef` vers le bug qui le porte déjà) ; audit a11y branché (un bug, tous les bugs).
- ihm.js, tracking-target.js : tableau global des écarts IHM / comparatif tracking + envois capturés ; bouton HTML après création.
- qa-alm.js / qa-alm.html : ⬇ HTML par anomalie, ⬇ HTML (toutes) ; à la suppression, le tableau global partagé passe à un autre bug.
- releases.js : fenêtre sprint actuel + aujourd’hui (`relSprint`, `relWindow`, `relInWindow`), réglage « jours » supprimé.
- Tests : e2e/v3104-test.js, v3103-test.js mis à jour.

## 3.103.0

- build.js : fieldset « Créer le scénario à partir de » (sources new / scn / test / free / rec / video, comme vercmp.js) ; `loadSuite`, `genSuite`, `recLive`, `drawTests`, `fillScn` ; `BLD.gen` (suite générée, conservée dans le brouillon) ; le 💾 reprend les métadonnées du cas généré.
- releases.js (nouveau, chargé avant perimetre.js) : versions Jira par projet (`GET /rest/api/3/project/{clé}/version`, `expand=issuesstatus`), environnement recette / préproduction / production par mots-clés (`relCfg`), avancement, frise SVG, CSV, cache `relCache` 1 h.
- jira.js : chemin des versions ajouté à JIRA_READ_PATHS (GET).
- perimetre.js : l’orchestrateur affiche la section versions web (`relMount`).
- Test : e2e/v3103-test.js.

## 3.102.0

- sessions.js : barre de session `#sessBar` supprimée (`sessBarDraw` ne fait plus que retirer une barre éventuelle) ; la liste `#sessPanel` s’ouvre seulement via le bouton 🗂 de l’en-tête.
- Tests adaptés : v3100, v3101, v399.

## 3.101.0

- sessions.js : la carte 🗂 Sessions ajoutée au fil (figée) est remplacée par un volet unique `#sessPanel` sous `#sessBar` (`sessPanelEl`, `sessPanelDraw`, `sessPanelToggle`) ; `openSessionsCard()` déplie ce volet. Redessin sur `switchSession`, `chrome.tabs.onCreated / onRemoved / onUpdated` (titre, url), suppression et vidage (`sessRefreshAll`). Le compteur de la barre suit.
- sidepanel.js : le bouton 🗂 bascule le volet.
- Test : e2e/v3101-test.js.

## 3.100.0

- 💬 ui-dialog.js (nouveau, chargé en premier dans le panneau) : `panelConfirm` / `panelPrompt` remplacent confirm / prompt natifs (sidepanel.js, sessions.js, legal-card.js, vercmp.js, build.js, perf-ui.js, testcases.js avec repli).
- testcases.js : suppression d’un cas — le cas n’est plus supprimé si on annule.
- 🗂 sessions.js : `sessDelete`, `sessClearCurrent`, `sessRefreshAll` (cartes ouvertes + barre), boutons 🗑 / 🧹 dans la barre.
- sidepanel.js `onSendTestCases(text, { fresh, direct, force })` renvoie la suite (ou `{ reply }`) ; vercmp.js l’utilise pour la génération libre.
- ♿ a11y-card.js : paramétrage dans un `<details>` avec résumé. 🎨 ihm.js : page en sections.
- ⚖️ legal-card.js : MAJ intégrée (`openAgentUpdateCard(box, { agentId: 'juridique', noSkills: true })`).
- 🏷 tracking-debug.js : `trkHitHtml`, `trkHitsReportHtml`, sections du module ; tracking-target.js : `trkHitsByPage`, envois capturés (`meta.hits`) dans la carte et le rapport ; tracking-tickets.js : bloc d’envoi dans le tableau de résultats.

## 3.99.0

- ♿ a11y-card.js (nouveau) : page de l’audit avant diagnostic ; sidepanel.js `runA11yFromCard(tab, cfg)` (réglages ponctuels via `runA11yAudit(…, { cfg })`).
- ⏳ opstatus.js : `execProgress` (barre, %, cas k/m, étapes ✅/❌).
- 🔀 vercmp.js : source ⏺ enregistrement live (rec, injectRecorder, recordingToPrompt) ; cas brouillon validés à la demande avant la référence / comparaison.
- 🎯 tracking-target.js : brouillon `trkTargetDraft`, historique (📜 dernières demandes, ↻ / 📄), 🆕 ; tracking-debug.js : `trkLastTab`.
- 🔗 e2e.js : étapes visibles par test, TNR ⏳ / ✅ (`validated`), validation unitaire ou en lot.
- 🗂 sessions.js : barre de session (`sessBarDraw`, `sessPrev`) et enveloppe de `switchSession`.
- 🔄 agentupd.js : projets du module Jira (`auProjClause`), exports skills CSV / MD ; options.html : styles `#auBox`, ancre `#jira`.
- 📌 pin.js : message explicite sur les autres onglets.

## 3.98.0

- 🏷 tracking-debug.js : vue Analytics Debugger (`trkBadge`, `trkKind`, `trkParamGroups`, `trkItems`, `trkDetailRender`, sélection par référence `trkSelEv`).
- team.js : `getTeamConfig` partage une seule lecture en cours (`_teamPromise`) ; mechanic.js affiché d’abord, retiré seulement si le module est désactivé.
- signup-explore.js : exploration non bloquée par les domaines d’exécution (lecture seule), domaines de connexion de la marque suivis, réseaux sociaux exclus, dédoublonnage par type.
- ⚖️ legal-card.js (nouveau) : page du module (référentiel, MAJ des règles, test d’une règle) ; legal.js : mode `testRule`.
- ⏳ opstatus.js (nouveau) : indicateur gras clignotant (appels IA, exécution), chargé dans le panneau, QA-ALM et les Options.
- 🔄 agentupd.js : carte intégrable (Options → `#majagents`, options-majagents.js), extraction de skills depuis Jira (`auFetchJiraSkills`, `auProposeSkills`, `auApplySkills`) ; bouton 🔄 Agents retiré du bandeau.
- 🗂 sessions.js : ligne de session cliquable (souris et clavier).
- guide.html : sections tracking, juridique, versions, arret, sessions, maj-agents, mecanicien.

## 3.97.0

- 🏷 tracking-debug.js : `trkOpen` en deux onglets (🔎 exploratoire / 🎯 ciblé), filtre texte du débogueur (`trkFilter`), `trkCheckOnTab` renvoie l’envoi brut (`raw`) et les envois vus (`seen`).
- 🎯 tracking-target.js (nouveau) : `trkTargetPane` (ticket Jira + capture d’écran de l’attendu → `trkReadExpectedShot`), `trkRunTarget`, `trkVerdictCard` (comparatif avec preuves, ✅ PV / 🐞 bug QA-ALM / rapport), `trkProofHtml`, `trkShrink`, captures conservées à part (`trkProofShots`, 6 derniers).
- sidepanel.js : chaque `track_check` garde sa preuve (envoi brut + capture d’écran de la page).
- 🔀 vercmp.js : ⭐ version de référence (scénario, depuis un test, génération libre texte / vidéo via `analyzeVideo`) puis 🔍 version de comparaison (réglages inchangés).

## 3.96.0

- 🏷 tracking-tickets.js : `trkRunTicket` (▶ Exécuter un ticket par l’agent tracking), `trkTicketCase` (une étape par événement, `TRK_EVENT_HINT`), `trkRowsFromRun` (résultat OK / Écart / Absent / Non exécuté), `trkTicketPlan`.
- 🏷 tracking-debug.js : `trkCaptureEnsure`, `trkCheckOnTab` (action `track_check`), `trkMatchOne`, `trkParamGet` (ep./epn./cu, JSON du dataLayer), `trkSame`, `trkVendorOk` ; capture des envois du chargement et des appels gtag.
- sidepanel.js : `p.wantsTracking` (CASE_TRACK_RE, testcases.js) → capture + consigne TRACKING + action `track_check` ; tableau des résultats tracking en fin de run ; pas de panneau d’ajustement quand un `track_check` prouve l’écart ; `execute` renvoie le run.
- report.js : repli si a11y.js n’est pas chargé (popup).

## 3.95.0

- ⏹ Stop = arrêt réel : `releaseStopWaits` / `untilStopped` (sidepanel.js) libèrent askHuman, askConfirm, l’appel IA d’exécution et l’ajustement ; verdict `ARRÊTÉ` (non synchronisé dans QA-ALM). resume.js : carte « Exécution arrêtée » (✏ Corriger → `focusCaseInEditor`, 🔁 Relancer le test = mode `case`), statut du bandeau `stopped`. Plan libre arrêté : 🔁 Relancer le plan.
- 🗂 sessions.js : `openSession(tabId)` (↩ Ouvrir) — onglet au premier plan + `switchSession(id, true)`, différé pendant une exécution.
- 🔐 login-prereq.js : `caseNeedsLogin`, `loginBefore`, `addLoginPrereq` (crée ou réutilise un cas de connexion, enchaîné avant le cas) ; boutons dans l’éditeur (testcases.js).
- 🏷 tracking-tickets.js : tickets tracking de la squad active + sprint ouvert, ajout manuel, tableau « quoi tester » et résultats.

## 3.94.0

- 🧭 `signup-explore.js` : exploration non destructive de la création de compte (`sxPageScan`, `sxExplore`, `sxDescribe`, `sxPlanFor`, `sxMount` dans la carte 📧).
- ↩ `runTabBarUpdate` : génération (`rtbGen`) pour ignorer les rendus périmés ; `runPlan` n’est propriétaire de l’exécution que hors campagne (`runTabId == null && !envPin`) ; démarrage dans le `try` (aucun état « en cours » orphelin) ; `stopFlag` / `campaignStop` remis à zéro au lancement.
- Revue : `knowledge.js` ajouté à guide.html et options.html, `LEGAL_SYSTEM` protégé, gardes de chargement dans agents-page.js, journal smoke limité à 400 lignes.

## 3.93.0

- 📌 Épinglage de l’agent à un onglet (`pin.js`, `PIN`, stockage `panelPin`, bouton `#pinBtn` et `#pinTab` du popup) ; `getTab()` et `switchSession()` respectent l’onglet épinglé ; mode « seulement sur cet onglet » via `chrome.sidePanel.setOptions` (`applyPanelPin`, background.js).
- 🚦 Revue du QA007 (content.js) : `render()` utilisait `root` hors de sa portée (ReferenceError → runner figé) ; verrou `busy` posé avant le premier `await` et libéré en `finally` ; marqueur `inFlight` (étape interrompue par un changement de page) ; attente brute pendant la pause ; `findClickable` / `findByText` plus précis ; comptes nommés ; garde `__SMOKE_RUNNER__` et injection `smoke:ensure` pour les sites hors manifeste.
- Popup : validation de l’URL de base, pas de redirection /accueil pour des étapes libres seules, ouverture du panneau dans le geste pour « Lancer un scénario ».

## 3.92.0

- 🪟 Module Multi-onglets (`multitab.js`, bouton `#modeTabs`, module `tabs`) : enregistrement sur plusieurs onglets (`MT`, `mtEventsToPlan`), étapes avec `tab` / `tabUrl` / `tabSwitch`, exécution qui suit l’onglet (`mtSwitchForStep`, onglets ouverts par la page repris), bouton « Reproduire puis enregistrer ». Onglets conservés par `planToCase` / `caseToPlan` / `caseSigOf`.
- ✏ Modification en direct des étapes restantes (`openLivePlanEditor`, `liveApplyDraft`) pour tout plan en cours ; sources multiples de MAJ des cas (`liveInit` : éditeur, scénario, QA-ALM via `almLiveSource`).
- 📧 Données de création yopmail en variables `{{data.creation_…}}` dans les demandes.
- ↩ Bandeau d’onglet (`runTabs`, `runTabBarUpdate`) : onglet d’exécution + onglet d’origine, états en cours / pause / arrêtée / suspendue.

## 3.91.0

- Tableau global typé des constats (`a11yGlobalRows/Html/Csv/Markdown`, `a11yKindOf`) : résultat de l’audit, CSV (BOM Excel), Markdown, rapport d’exécution multi-pages. Les règles axe conservent leurs thèmes (`cats`).
- Affichage global dans la page testée (`__a11yGlobalInPage` : panneau + repères filtrables par type) et suivi pendant l’écoute vocale (`__a11yFollowInPage`). Le panneau de l’outil est exclu de l’analyse (axe, clavier, lecteur).
- Restitution lecteur d’écran : annonces à corriger (`transcriptBad`), sélecteurs par annonce (`transcriptSel`), 📍 par ligne.

## 3.90.0

- Audit d’accessibilité : `a11y-sr.js` ajoute à axe-core un **test clavier** (ordre de tabulation simulé, focus visible, cliquables non atteignables, focus hors écran, dialogues, ordre) et un **parcours lecteur d’écran** (transcription rôle/nom/état, contrôles de libellés, alternatives, icônes, ordre CSS, zones live) avec **écoute vocale** (Web Speech API) dans le panneau. Options `keyboard` et `reader` de `a11yCfg` (Options → ♿ Accessibilité, partageables en mode équipe).
- Résultats intégrés au tableau, au Markdown, au résumé IA et aux bugs (même format que les violations axe).
- Retour au code de la v3.86.1 comme base (design 3.87/3.88 et accessibilité de l’outil 3.89 abandonnés).

## 3.86.1
- ⬇ Barre du bas repliable (modes et options d’exécution), état mémorisé.

## 3.86.0
- 🔍 Loupe + onglet Aide du mécanicien (recherche dans le guide, questions sur le fonctionnement de l’extension).
- 🔒 Verrouillage d’environnement à cocher ; ✏ plan modifiable avant création ; 🗑 sessions supprimables.
- 🔄 Modifications en cours d’exécution prises en compte dès l’étape suivante (`livecase.js`) ; enregistrement d’étape ajustée fiabilisé.
- 🔄 MAJ des agents depuis Internet / Jira, réglementaire ou non (`agentupd.js`).

## 3.85.0
- 🗂 Ajout d’un scénario libre (plan validé ou exécution passée/échouée validée) à la liste des scénarios enregistrés : nouveau scénario ou cas ajouté à un scénario existant (`freescn.js`).
- 📧 Comptes yopmail : données de création éditables (nom, prénom, date de naissance, SIRET pro…, champs personnalisés) exposées en variables `{{data.creation_<champ>}}` et injectées dans les demandes et prompts d’agents.

## 3.84.0
- Garde-fou de saisie supprimé (agent + Smoke) ; page de connexion repérée par e-mail + mot de passe et libellés configurés ; connexion en deux étapes ; indice de page de connexion pour l'agent ; anti-blocage.

## 3.83.0
- Construire : rejouer et combiner mes scénarios (sélection, ordre ▲▼, exécution combinée / scénario après scénario / en fond / n8n), enregistrement de la combinaison comme scénario.

## 3.82.1
- Construire : brouillon conservé, cas enregistré « prêt », titre daté, accès direct à 🗂 Scénarios après enregistrement.

## 3.82.0
- Exécution suspendue après arrêt : modification des cas puis reprise (étape arrêtée / suivante / début du cas / cas suivant / non joués), verdicts périmés signalés, rapport fusionné.
- Mode 🧱 Construire : scénario bâti en direct étape par étape (jouer, valider, corriger, sauter, suggérer, capter son geste), enregistrement versionné.

## 3.81.1
- Correctif garde-fou de saisie e-mail / mot de passe : connexion en 2 étapes, blocs sans <form>, libellés configurés ; motif de refus détaillé.

## 3.81.0
- Libellés des boutons de connexion / création de compte par type de compte (Options), utilisés par les agents et le QA007.

## 3.80.0
- Exécution liée à son onglet (changement d'onglet / de page sans arrêt), bandeau de retour.
- Case 💳 : validation de commande + paiement (carte de test, recette seulement), option dans E2E.
- Étapes de test plus lisibles (états, progression, motif d'échec) dans tous les modules et le QA007.

## 3.79.0
- E2E : aperçu éditable des tests avant exécution ; modifications enregistrées dans le scénario puis exécutées.
- E2E : TNR proposés par squad (relecture + Jira lecture seule).
- Environnement verrouillé pendant l'exécution (envlock.js).

## 3.78.0
- Versions : scénario de référence par recherche, expression libre (avec validation) ou import .json.
- Yopmail : adresses générées préfixées « qa ».

## 3.77.0
- Suppression de l'onglet API (et de la permission webRequest).
- Versions : exécuter un scénario comme référence, puis « Comparer » (même scénario relancé, réglages actuels).
- Onglet actif en vert ; icône + nom de l'agent de squad actif en vert.

## 3.76.0
- API : filtre /service et regroupement par service.
- Versions : référence ⭐, étiquettes, recherche, import depuis Performance et API, comparaison par type de version.

## 3.75.0
- Module API (trace des appels réseau, filtres squad/résultat/exécution), permission webRequest.
- E2E et Versions dans l'en-tête ; carte Performance liée à son onglet.

## 3.74.0
- Versions : exécution d'un scénario en référence puis en comparaison, périmètre d'URL en liste de choix.

## 3.73.0
- Versions : mode même URL (captures d'exécutions comparables dans le temps).

## 3.72.0
- Onglet Versions : comparaison de deux versions du site, pages de profondeur ≤ 2, types réglables.

## 3.71.0
- Option E2E pour la squad Emerch.
- Section E2E : sélection des tests par squad, scénario E2E versionné.

## 3.70.0
- Section 🔗 E2E avec option E2E par squad (page Agents).
- Performance : normes, constats, écarts et explications.

## 3.69.0
- IHM : détails à comparer paramétrables (icônes, wording, montants, images, badges…), détection locale des montants/libellés, extraction des icônes et prix.

## 3.68.0
- Onglet ⏱ Performance (test exploratoire) : Web Vitals, poids, requêtes, suivi auto, export, bugs.

## 3.67.0
- Barre d'exécution : Pause, Passer l'étape, Passer le cas, Stop pour tout plan exécuté.
- QA007 : Stop/Passer interrompent l'étape en cours.

## 3.66.0
- Édition des étapes : champs saisis toujours affichés (étapes IA incluses).
- QA007 toujours déployé en exécution + bouton 📋 Copier le blocage.
- Panneau latéral ouvert automatiquement uniquement sur lancement manuel, dans la fenêtre active.

## 3.65.0
- Plus de fenêtre supplémentaire : scénarios lancés dans un onglet de la fenêtre courante, suivi dans le panneau latéral ; seul l'onglet de test est fermé en fin d'exécution.
- Navigateur sans panneau latéral : module ouvert dans un onglet.

## 3.64.0
- QA007 : la fenêtre d’exécution se déplace (barre rouge) et se redimensionne (coin bas-droit) ; position, taille et état réduit sont mémorisés d’une page à l’autre pendant le parcours ; double-clic sur la barre pour revenir à la position d’origine.

## 3.63.0
- Popup : sections repliables (scénario sauvegardé, parcours smoke, scénario libre, étapes, lancement), état mémorisé, bouton tout replier / déplier.
- Options : icône ℹ sur chaque module expliquant à quoi il sert, sur quoi il compare et raisonne, et ses limites.
- Options → Icônes des modules : emoji ou image importée pour le logo QA007 (panneau, popup, barre d’outils) et pour chaque module ; retour à l’icône d’origine en un clic.

## 3.62.0
- Test IHM : images et captures de la maquette (bouton, glisser-déposer, Ctrl+V) dans le champ données de la maquette, comparées à la page.
- Comparaison basée sur le design (couleurs, polices, tailles, espacements), pas sur le contenu ; résultat en tableau avec surlignage, création de bugs QA-ALM, copie pour Jira et CSV.
- Options → Figma : degré de précision (souple, standard, élevée, stricte), appliqué par l’IA et en contrôle local des seuils.
- Modules du fil repliables / dépliables (bouton ▾ par module, ⊟ pour tout replier).

## 3.61.0
- Options → Jira : liste des projets alignée (case de sélection et nom sur la même ligne).
- Périmètre : les graphiques d’avancement et d’anomalies s’affichent toujours, avec la raison quand il n’y a pas de données ; sans ticket correspondant au périmètre, le sprint actif des projets autorisés est affiché (signalé).

## 3.60.0
- Options → Jira : projets à tester en cases à cocher (cocher / décocher, tout sélectionner / désélectionner), enregistrés aussitôt ; l’agent n’accède qu’aux projets cochés.
- Périmètre : affiché uniquement pour une squad (rien pour l’orchestrateur ou les agents spécialisés) ; fonctionnalités de la squad, tickets du sprint actif, graphe d’avancement (répartition + burn-down) et graphe des anomalies remontées pendant le sprint.

## 3.59.0
- Jira : plusieurs projets à tester sélectionnables dans les Options (sélection multiple) ; la lecture est limitée à ces projets.
- Le périmètre de la squad passe dans l’en-tête (bouton 🧭) au lieu de la barre des modes.

## 3.58.0
- Les prompts et réglages sont appliqués partout : QA-ALM utilise désormais le même prompt de conception que le panneau (volume, types, accessibilité, squad, ressources, modèles, variables d’exécution, environnement actif).
- L’exécution reçoit le contexte de la squad (périmètre, règles métier, données de test, environnement actif) ; la création de compte Google, Apple ou professionnel déclenche le focus de création.
- Prompts optimisés : doublons retirés entre les consignes de conception, et consigne d’exécution plus concise.
- Nouvel onglet 🧭 Périmètre : périmètre de la squad sélectionnée rapproché de Jira (lecture seule), des ressources, des modèles et des cas QA-ALM ; mise à jour automatique et bouton Actualiser ; propositions d’ajout au périmètre.

## 3.57.0
- Une session par onglet : le changement d'onglet conserve la conversation de chaque onglet (messages, plan, jeu de cas). Seul « ↺ Nouvelle conversation » vide la session de l'onglet affiché.
- Tracking : au-delà de 3 requêtes par page, repli / dépli (débogueur en direct et constat de la page).

## 3.56.0
- ♿ Audit : les constats de même type (règle axe) sur la même page sont fusionnés, avec le nombre de localisations (rapport, anomalies, Markdown).
- 🐞 Audit : bouton « Créer le bug » par type de constat et « Créer les N bug(s) de l’audit » (QA-ALM, sans doublon), plus « Copier pour Jira » (Jira reste en lecture seule).
- 📧 Création de compte : choix du type (particulier, professionnel, Google, Apple). Google / Apple : l’agent s’arrête à l’authentification du fournisseur (need_human).

# QA007 — v3.8

## ❓ Guide intégré
Bouton **❓** dans l'en-tête (ouvre la rubrique liée à l'onglet en cours), lien dans la fenêtre de l'extension, les Options et la page Agents ; ouvert automatiquement à la première installation. Recherche plein texte, checklist de démarrage mémorisée, impression PDF.

## ♿ Accessibilité paramétrable (Options → Accessibilité, verrouillable en mode équipe)
WCAG 2.0 / 2.1 / 2.2 × A / AA / AAA (+ bonnes pratiques) · thèmes (contrastes, alternatives, formulaires, ARIA, structure, clavier…) · seuil de création d'anomalie (critique → mineur) · zones exclues (bandeau cookies…) · audit automatique à chaque nouvelle page · cas d'accessibilité générés (au moins un, un par écran, aucun) · points « à vérifier manuellement ». L'export Playwright reprend exactement ces réglages.

## 📋 Volume de cas maîtrisé (barre ⚙ Génération, onglet Ticket → cas)
Essentiel (3-6) · Standard (8-15) · Exhaustif (sans plafond) · Nombre maximum N. Chaque critère d'acceptation reste toujours couvert. Choix des types de cas. **➕ Compléter (exhaustif)** dans l'éditeur ajoute seulement les cas manquants. Bilan après génération : nombre de cas, critères couverts, répartition par type.

## 🌐 Autres navigateurs
- Chrome, Edge, Brave, Vivaldi : `QA-Agent-extension.zip` (panneau latéral).
- Opera : même paquet ; le chat s'ouvre dans une fenêtre à côté du site.
- **Firefox 128+** : `QA-Agent-firefox.zip` (barre latérale) — `about:debugging` → Charger un module temporaire ; régénérable avec `python outils/build-firefox.py`. Validé par `web-ext lint` (0 erreur). Pas de dépôt local (téléchargements à la place).
- Safari : conversion sur Mac (`xcrun safari-web-extension-converter`).

## ⚡ Optimisation
Capture de page plus rapide sur les grandes pages (chaque élément analysé une seule fois).

## 🤖 Autres modèles d'IA
- Options → *Modèle d'IA* : **Anthropic Claude**, **Google Gemini**, **OpenAI (ChatGPT)**, **Mistral AI**, ou **tout service compatible OpenAI** (Azure OpenAI, OpenRouter, passerelle d'entreprise, Ollama / LM Studio en local).
- Une clé **API** est nécessaire (les abonnements ChatGPT Plus / Gemini grand public n'en fournissent pas). Pour Figma et l'analyse de vidéo, choisir un modèle qui lit les images.
- **Modèle d'exécution séparé** (Options → *Vitesse d'exécution*) : un modèle puissant pour concevoir les cas, un modèle rapide et moins cher pour piloter le site (ex. claude-haiku-4-5, gemini-2.5-flash-lite, gpt-5-nano).

## ⚡ Exécution plus rapide
- **Rythme** (Options ou bouton 🐢 / ▶ / ⚡ de l'en-tête) : Démo (surlignage et pauses), Normal, Rapide (sans pauses ni surlignage, saisie instantanée).
- **Actions groupées** : l'IA peut enchaîner plusieurs actions par appel (ex. identifiant + mot de passe + vérification + verdict).
- **Rejeu sans IA** : une étape déjà réussie est rejouée directement (mêmes éléments, mêmes vérifications) ; l'IA ne reprend la main qu'à partir de l'étape où la page a changé. Le rejeu est oublié dès que le cas est modifié, et il est conservé dans les scénarios.
- **Cache du prompt** (Claude) : la consigne d'exécution est mise en cache côté Anthropic (réponses plus rapides, coût réduit).
- Chaque cas affiche sa durée, son nombre d'appels IA et le nombre d'étapes rejouées sans IA.

## ▶ Exécution des cas validés
- Le bouton **▶ Exécuter les N cas validé(s)** compte les cas **validés ET automatisables**. Un message sous le bouton explique quand il est inactif (ex. cas validés mais « manuels » : coche *Automatisable*), les cas en brouillon, et les prérequis ajoutés.

## ↪ Cas chronologiques et enchaînés
- L'IA classe les cas dans l'ordre du parcours et **ne répète plus les mêmes étapes** : un cas qui reprend là où le précédent s'arrête est marqué **« ↪ suite de TC-… »** et ne contient que ses propres étapes. Elle ne repart de zéro que si c'est nécessaire (autre état initial, cas négatif, autre parcours).
- Éditeur : champ **Enchaînement** par cas (« Démarre de zéro » ou « Suite de TC-… »).
- Exécution : les cas s'exécutent dans l'ordre du parcours ; un cas enchaîné continue **dans la même page** avec les valeurs mémorisées du précédent ; si tu valides seulement un cas enchaîné, ses **prérequis sont joués automatiquement** ; si un prérequis échoue, les cas qui en dépendent sont marqués **⛔ bloqués** (non joués).
- Exports : colonne « Suite de » (CSV), commentaire Gherkin, et un seul test Playwright par chaîne.

## 💾 Dépôt local des résultats
- Options → *Dépôt local des résultats* → **📁 Choisir le dossier** (dossier de ton PC, réseau, OneDrive/SharePoint synchronisé ou dépôt Git).
- Chaque campagne : `AAAA-MM-JJ/HHhMM-scénario/` avec `rapport.html`, `resultats.csv`, `anomalies.csv`, `campagne.json` ; à la racine `historique.csv` (Excel) et `index.html` (tableau de bord filtrable).
- Automatique après chaque campagne (désactivable) ou bouton **💾 Dépôt local** sous les résultats. Chrome peut redemander l'accès au dossier après un redémarrage : un clic sur 💾 suffit.

## 👥 Mode équipe et droits d'administration
- Options → *Équipe* → **Activer le mode équipe** : nom, administratrice, mot de passe → génère `team-config.json` (aucun secret dedans).
- Place ce fichier à la racine de l'extension (à côté de `manifest.json`) avant de la partager. Chez chaque membre : agents et prompts, sites, domaines autorisés, site Jira, n8n, options Figma et modèles d'IA sont **verrouillés** (bandeau 🔒) et réappliqués à chaque ouverture ; restent personnels : clés API, jetons Jira/Figma/n8n, comptes de test, mémoire, dossier de dépôt.
- Administratrice : **🔑 Déverrouiller** (mot de passe, 8 h max) → modifier → **📦 Publier la version N+1** → remplacer le fichier dans le dossier partagé, ou le publier à l'**URL de mise à jour** (récupérée automatiquement toutes les 6 h).
- ⚠️ Garde-fou d'organisation : quelqu'un qui modifie lui-même les fichiers de l'extension peut le contourner. **Verrouillage strict** : l'IT déploie le contenu de `team-config.json` via la politique Chrome Enterprise de l'extension (clé `teamConfig`, schéma `managed_schema.json`), prioritaire et non modifiable sur les postes.

## 🎨 Figma : validation IHM et wording + vision globale E2E (nouveau)
**Configuration** : Options → *Figma* → jeton d'accès personnel (Figma → Settings → Security → *Personal access tokens*, scope **File content : Read-only**) → 🔌 Tester. Lecture seule : uniquement des GET (structure, textes, rendu PNG).

**1. Conception des cas** (📋 Ticket → cas, depuis Jira ou US collée)
- Les liens `figma.com/design|file|proto/…` sont détectés dans la **description**, les **critères** et les **commentaires** des US (liens texte, liens cliquables et cartes).
- Chaque écran (via `node-id`, ou les écrans d'une section / du fichier) est lu : nom + **textes exacts** de la maquette.
- L'IA reprend les **libellés exacts** dans les attendus et ajoute des étapes « Contrôler l'IHM et le wording de l'écran « X » par rapport à la maquette Figma » rattachées à l'écran (`F1`, `F2`…). Modifiable dans l'éditeur (liste 🎨 sous chaque étape).

**2. Exécution** — à chaque étape rattachée :
- **Wording** (sans IA) : chaque texte de la maquette est cherché dans la page → identique / casse-ponctuation / proche (faute, mot changé) / absent ; prix, quantités, dates = dynamiques, ignorés. Score en %.
- **Visuel par l'IA** : maquette + capture comparées (disposition, composants, styles, icônes), écarts classés bloquant / majeur / mineur.
- Échec si wording < 70 % ou écart majeur ; **le parcours continue** (un écart d'IHM ne bloque pas les étapes suivantes).

**3. Vision globale E2E** (orchestrateur ou cas multi-sites / multi-squads)
- **Storyboard** dans le rapport : chaque écran traversé (front → BO…), capture réelle à côté de la maquette, verdict IHM + wording.
- **🧭 Synthèse de cohérence** : wording incohérent entre écrans, donnée non propagée (n° de commande, montant…), rupture de parcours, écrans sans maquette — avec recommandations.

**Anomalies** : nouvelles fiches *Wording*, *IHM* et *Cohérence parcours* (prêtes à copier dans Jira). L'export Playwright vérifie les libellés de maquette retrouvés à l'identique.
⚠️ Maquettes et captures sont envoyées au modèle d'IA configuré pour la comparaison visuelle (désactivable dans les Options). La capture couvre la partie visible de la page.

## 🔎 Recherche Jira directe (v3.4.1)
- La recherche interroge **Jira directement** (lecture seule) ; n8n n'est pas nécessaire. Le bouton « 📥 US prêtes (n8n) » n'apparaît que si n8n est configuré.
- Tu peux coller un **lien Jira** : `…/browse/COL-11520`, `…?selectedIssue=COL-11520`, `…/issues/?jql=…`, `…/issues/?filter=10422`.
- Clés ou liens seuls → lecture directe des tickets, **sans appliquer les filtres** (type, statut, « Assignés à moi ») ; un ticket introuvable ou non autorisé est signalé.
- Fonctionne aussi dans le chat 📋 Ticket → cas (coller le lien suffit).

## ▶ Rejouer des scénarios depuis le chat (nouveau)
Écris ta demande dans le chat (aucun appel à l'IA, rien n'est envoyé) :
| Tu écris | Résultat |
|---|---|
| `/rejouer` | Liste de tous les scénarios, groupés par squad et E2E, à cocher |
| `rejoue les scénarios de la squad Tunnel d'achat` | Scénarios de la squad **+ parcours E2E qui la traversent**, pré-cochés |
| `rejoue tous les E2E` | Scénarios de l'orchestrateur ou multi-sites / multi-squads |
| `relance les scénarios en échec` | Ceux dont la dernière exécution est FAIL |
| `rejoue les E2E de la squad paiement` | Filtres combinés (un mot distinctif suffit : « paiement », « avantages »…) |
| `rejoue « TNR Ajout panier »` | Nom cité → **lancement direct** |
| `… en fond` / `… sans Chrome` | Fenêtres dédiées en file d'attente / runner Playwright via n8n |

- **▶ Rejouer ici** : les scénarios s'enchaînent dans l'onglet, chacun avec l'agent de sa squad (l'agent actif est restauré à la fin), puis **📋 Bilan du rejeu** (tableau + ⬇ CSV). ■ Stop arrête après le cas en cours.
- **🚀 En fond** : file d'attente, un scénario après l'autre, rapports téléchargés et notification à chaque fin.
- **☁️ Sans Chrome** : chaque scénario sur le runner n8n (spec publiée au préalable).
- Chaque cas d'une campagne repart désormais d'une page de départ rechargée (résultats plus stables).

## 📧 Comptes de test yopmail (nouveau)
- Bouton **📧** dans l'en-tête : générer une adresse `xxx@yopmail.com` + mot de passe robuste, ouvrir la boîte, copier, **définir comme compte client**, supprimer, ou **préparer un cas « Création de compte »**.
- Dans un cas de test, utilise `{{yopmail.email}}`, `{{yopmail.password}}`, `{{yopmail.inbox}}` : une identité neuve est générée à chaque exécution, l'agent peut aller cliquer le lien de confirmation dans la boîte yopmail (iframes gérés), et le compte créé est **ajouté automatiquement** à tes comptes de test (page ⚙ Agents).
- Les mots de passe restent dans le stockage local : jamais envoyés à l'IA, ni dans l'historique.
- ⚠️ Les boîtes yopmail sont **publiques** : uniquement pour la recette, jamais de données réelles.

## ⚙️ Automatisation n8n depuis la console (nouveau)
Avec le workflow `qa-agent-automatisation.json` importé dans n8n (voir le dossier qa-agent-n8n) :
- **🗂 Scénarios** : ☁️ *Publier* (spec Playwright vers le runner), ☁️ *Exécuter sans Chrome*, ⬇ *Spec* ; bloc **🔁 Planning n8n** + *🔄 Interroger maintenant*.
- **Résultats de campagne** : **📤 Envoyer à n8n** (e-mail / Teams / Slack avec le rapport HTML).
- **🔎 Jira** : **📥 US prêtes (n8n)** — même sans site Jira configuré dans l'extension.
- Options → *Automatisation n8n* : cases pour laisser n8n déclencher tes scénarios (interrogé chaque minute), envoyer chaque résultat automatiquement, et être prévenu des US prêtes (badge + notification, toutes les 15 min).

## 🗂 Scénarios sauvegardés + ⏰ programmation (nouveau)
- **Sauvegarder** : dans l'éditeur, 💾 *Sauvegarder comme scénario* (nom demandé). Un scénario = un jeu de cas (avec leur agent, sites, squads) rejouable.
- **Modifier** : onglet 🗂 Scénarios → ✏️ Modifier → éditer / valider → 💾 *Enregistrer le scénario* (numéro de version incrémenté).
- **Rejouer** : ▶ Rejouer (dans l'onglet courant) ou 🚀 Lancer en fond (fenêtre dédiée, comme une exécution programmée). Seuls les cas validés et automatisables sont joués.
- **Programmer** ⏰ (bouton ⏰ *Programmer* dans l'éditeur, ou sous chaque scénario dans 🗂 Scénarios ; bloc ⏰ *Planning* en haut de l'onglet avec les prochaines exécutions) : une fois (date/heure), tous les jours à heure fixe (choix des jours), ou toutes les N heures. À l'heure prévue, l'extension ouvre une fenêtre avec le site + une fenêtre d'exécution, joue le scénario, **télécharge automatiquement** le rapport HTML et les CSV dans `Téléchargements/QA-Agent/`, envoie une **notification** (PASS/FAIL, nb d'anomalies), puis ferme les fenêtres.
- **Actions sensibles** (valider la commande, payer) : refusées automatiquement en exécution programmée, sauf case cochée explicitement dans la programmation (recette uniquement).
- **Historique** 🕘 par scénario et global : date, déclencheur (manuel / programmé), verdict, rapport HTML et CSV re-téléchargeables (sans captures).
- Une seule exécution à la fois : une programmation qui tombe pendant une autre est tracée « ignorée » dans l'historique.
- **Export / import** des scénarios (programmations désactivées à l'import).
- ⚠️ Chrome doit être **ouvert** et l'ordinateur **allumé** (pas en veille). Une programmation manquée est rattrapée au prochain démarrage de Chrome pour les répétitions toutes les N heures.



## 🎬 Apprendre par démonstration + 📚 modèles (nouveau)
- **Enregistrement live** (onglet 🎬 Apprendre) : tu fais le parcours toi-même sur le site ; l'extension enregistre clics, saisies, touche Entrée, sélections, changements de page (y compris après navigation) et une capture par action. Badge « ● Enregistrement » visible sur la page. **Mots de passe jamais transmis** (remplacés par `{{password}}` dans la page), e-mails des comptes de test remplacés par `{{email}}`. Option 🎥 : vidéo de l'onglet (.webm téléchargeable).
- **Import d'une vidéo existante** (.mp4/.webm) : Gemini lit la vidéo directement (gros fichiers via l'API Fichiers) ; avec Claude, l'extension extrait ~20 images clés horodatées.
- L'IA transforme la démonstration en **cas de test propre** (étapes regroupées, attendus déduits de l'état réel des pages, sélecteurs gardés comme indices) → éditeur → validation → **💾 Modèle**.
- **📚 Modèles par agent** (onglet Modèles) : ▶ rejouer tel quel (les sélecteurs appris guident l'exécutant), ✏️ éditer, 🗑, export/import JSON pour partager entre squads.
- Les modèles servent d'**exemples à la conception** (style, niveau de détail, libellés et données réels) : les plus proches de la demande sont injectés dans le prompt de l'agent.
- **Orchestrateur** : voit les modèles de toutes les squads ; coche-les dans l'ordre → **🧩 Composer un E2E** (squad et site par étape), puis ajuste ou demande à l'IA de relier les étapes.
- Tout cas de l'éditeur (issu de Jira, d'une US collée…) peut aussi devenir un modèle via 💾 Modèle.



## 🤖 Agents par squad + orchestrateur E2E (nouveau)
- **Sélecteur d'agent** en haut du panneau : 🎯 Orchestrateur E2E, 🏠 Accueil & Services Client, 🎁 Avantages & Promotions, ✨ Expérience & Optimisation, 🛍️ Emerch, ⚙️ Gestion e-commerce, 🏷️ Exposition de l'offre, 🛒 Tunnel d'achat, 📦 Gestion Commande, 🚚 Préparation et Livraison, 💳 Paiement & Valorisation.
- **⚙ Page Agents** (bouton à côté du sélecteur) : pour chaque agent, périmètre fonctionnel, filtre Jira par défaut (JQL pré-remplie dans 🔎), sites utilisés, règles métier (ajoutées au prompt de conception), conseils d'exécution, données de test. Dupliquer / créer / supprimer des agents. **Export / import JSON** pour partager la config entre squads (sans mots de passe).
- **Prompts modifiables** : chaque agent ajoute ses consignes ; les prompts de base (conception et exécution) sont aussi modifiables en *mode expert*, avec retour aux valeurs d'origine.
- **Sites et comptes** : front client, back-office de préparation (URL à renseigner), ajout libre ; un compte de test par site utilisé via `{{email:bo}}` / `{{password:bo}}` (jamais envoyés à l'IA).
- **Orchestrateur E2E** : conçoit des parcours qui traversent plusieurs squads et sites ; chaque étape porte sa squad et son site ; l'exécution **change d'URL automatiquement** (ex. front → back-office) ; les valeurs utiles (n° de commande…) sont **mémorisées** (`{{var.numero_commande}}`) et réutilisées sur l'autre site. Le rapport indique squad et site par étape et les valeurs mémorisées.
- Les actions sensibles (« Valider ma commande », « Payer »…) demandent toujours ta confirmation.



Extension Chrome = interface unique : **ticket Jira → cas de test → édition / validation → exécution visible → résultats téléchargeables**.

## Parcours
1. **Trouver les tickets** :
   - onglet **🔎 Rechercher dans Jira** : mots-clés (recherche plein texte), projet, type (US / bugs / epics / tous), statut, sprint en cours, assignés à moi, **tes filtres favoris Jira**, ou JQL avancée ; résultats paginés avec **👁 aperçu** (description, critères, bugs liés, commentaires) et lien « ouvrir dans Jira » ; coche jusqu'à 10 tickets → **📋 Créer les cas de test** ;
   - ou saisir directement `QA-42`, `QA-42, QA-43` ou une JQL dans l'onglet **📋 Ticket → cas de test**.
2. **Lecture Jira directe, 🔒 lecture seule** : description, critères d'acceptation (champ dédié détecté automatiquement ou description), sous-tâches, liens, bugs ouverts liés, commentaires du PO.
3. **Cas de test générés** : nominal, alternatif, négatif, limite, accessibilité, non-régression, matrice de couverture, questions pour le PO.
4. **Édition** de chaque cas : titre, priorité, type, critères, préconditions, données, URL, étapes (ajout, suppression, réordonnancement), duplication, suppression, nouveau cas. Retouches possibles aussi en langage naturel dans le chat.
5. **Validation** ✅ par cas ou « Tout valider ». Seuls les cas validés et automatisables sont exécutés ; une modification repasse le cas en brouillon.
6. **Exécution visible** des cas validés à la suite (campagne), dans l'onglet du site, avec bouton Stop.
7. **Résultats** affichés dans le panneau (tableau PASS/FAIL, fiches anomalies avec « 📋 Copier pour Jira ») et **téléchargeables** :
   - Rapport HTML de campagne (synthèse, détail par cas, captures, fiches anomalies), imprimable en PDF ;
   - CSV des résultats, CSV des anomalies, JSON.
   Les cas eux-mêmes se téléchargent en Excel (CSV), Gherkin, HTML ou JSON.

Le brouillon du jeu de cas est gardé dans le navigateur : à la réouverture du panneau, « Reprendre ».

## Configuration (Options de l'extension)
- **Jira** : site (`monentreprise.atlassian.net`) + connexion **« ma session Jira ouverte dans Chrome »** (rien à saisir) ou **e-mail + jeton API** (scope `read:jira-work`). Bouton « Tester l'accès Jira ».
- **Modèle d'IA** : Claude ou Gemini (clé API).
- **Compte de test** du site (jamais envoyé à l'IA).
- n8n : **optionnel** (n'est plus nécessaire pour lire Jira).

🔒 L'extension n'envoie à Jira que des requêtes GET vers une liste blanche (ticket, recherche JQL, projets, filtres favoris, liste des champs, profil) : aucune création, modification ni commentaire possible.

## 💬 Chat de test (nouveau)
1. Options de l'extension → choisir **Claude** ou **Gemini**, coller la clé API, (optionnel) le modèle, et le compte de test.
2. Icône de l'extension → **💬 Ouvrir le chat de test** (ou menu Panneau latéral de Chrome → QA007).
3. Écrire le besoin, une US ou un cas de test (`{{email}}` / `{{password}}` pour les identifiants).
4. L'IA propose un plan *action → attendu* ; le corriger en langage naturel si besoin.
5. **▶ Valider et exécuter** : l'agent lit la page, encadre en violet chaque élément avant d'agir, vérifie chaque attendu par une assertion.
6. Fin : verdict PASS/FAIL, capture d'écran à chaque étape, puis téléchargements :
   - **Rapport HTML** (captures + fiches anomalies avec bouton « Copier pour Jira »), **CSV Excel**, **Markdown** → création manuelle des anomalies ;
   - **spec Playwright**, **Gherkin FR**, **JSON** → automatisation.

🔒 Jira est uniquement consulté (via n8n) : l'extension et le workflow n'écrivent jamais dans Jira.

🧠 Mémoire des tests : un résumé de chaque exécution reste dans ce navigateur (aucune base de données, aucun serveur) ; les exécutions similaires sont jointes au plan pour en tirer des conseils. Options → *Mémoire des tests* : désactiver, exporter, importer, effacer.

## ♿ Accessibilité (axe-core 4.10, WCAG 2.0/2.1/2.2 A-AA)
- **Bouton ♿ Audit** dans l'en-tête du chat (niveau A / AA / AA+ bonnes pratiques) : audit immédiat de la page, violations encadrées sur la page (rouge = critique, orange = grave, jaune = modéré, bleu = mineur), export Markdown / JSON / spec Playwright (`@axe-core/playwright`).
- **Dans un plan** : écrire par ex. « vérifier les contrastes et les labels du formulaire de connexion » → l'agent utilise l'action `a11y_audit` comme preuve ; FAIL si violation critique ou grave.
- Non automatisable : parcours lecteur d'écran, pertinence des alternatives textuelles → signalés comme tests manuels.

Garde-fous : identifiants jamais envoyés à l'IA, navigation limitée à `les domaines autorisés dans les Options`, confirmation demandée avant tout clic « payer / valider la commande / supprimer le compte », 20 actions max par étape, bouton Stop.

---


Extension Chrome (Manifest V3) qui exécute **en mode visible** un parcours smoke sur `test.monsite.com`.

## Installation
1. `chrome://extensions` → activer **Mode développeur**
2. **Charger l'extension non empaquetée** → sélectionner ce dossier
3. Clic droit sur l'icône → **Options** → saisir l'e-mail / mot de passe du compte de test

## Utilisation
Ouvrir un onglet, cliquer l'icône → régler terme, ralenti, ajout panier → **Lancer**.
Un panneau en bas à droite suit les étapes ; chaque élément ciblé est encadré en rouge avant l'action.
**Exporter le dernier rapport** télécharge le JSON (statut, durée, erreur et URL par étape, logs).

## Parcours
| # | Étape | Vérification |
|---|-------|--------------|
| 1 | Accueil | barre de recherche visible |
| 2 | Cookies | refus si bandeau présent |
| 3 | Connexion | ignorée si déjà connecté ; sinon saisie + `account-button-authenticated` |
| 4 | Recherche | saisie du terme + Entrée (fallback `/recherche/<terme>`) |
| 5 | Résultats | URL `/recherche` + ≥1 `[data-testid=product-layout]` |
| 6 | Fiche produit | clic 1er lien `/produit/…` |
| 7 | Contrôle PDP | `h1` + `.product--price` |
| 8 | Ajout panier | `add-to-cart-default-with-label` + compteur panier +1 |
| 9 | Mini-panier | `#mini-cart-id` visible |

## Personnaliser
Tous les sélecteurs sont dans `SEL` en haut de `scenario.js` ; ajouter une étape = ajouter un objet `{ id, label, run(h) }` dans `SCENARIO`.
Helpers disponibles : `waitFor`, `until`, `click`, `type`, `highlight`, `findByText`, `pressEnter`, `log`.

## Limites connues
- Le formulaire de connexion n'a pas pu être observé (session déjà ouverte lors de la création) : ses sélecteurs sont génériques (`input[type=email]`, `input[type=password]`, `button[type=submit]`). À ajuster dans `SEL` si besoin.
- L'ajout panier modifie réellement le panier du compte de test (décochable dans le popup).
