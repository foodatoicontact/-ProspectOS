# Veille en libre-service et facturation annuelle (migration 095)

Décisions du propriétaire (12-14 décembre 2026). La veille peut être souscrite seule, sans devis. Le devis reste pour la
formule au résultat et l'exclusivité.

## Offres (prix contrôlés côté serveur : montant, devise EUR, intervalle)

| Offre | Mensuel | Annuel (« 2 mois offerts ») |
|---|---|---|
| Veille, 1 région | 179 € | 1 790 € |
| Région supplémentaire | 60 € | 600 € |
| Veille France métropolitaine, **sur devis** | à partir de 599 € | à partir de 5 990 € |
| Solo | 49 € | 490 € |
| Pro | 99 € | 990 € |
| Équipe (2 comptes, paliers) | 179 € + 60 € par compte | 1 790 € + 600 € par compte |

- Mensuel par défaut.
- France métropolitaine (décision du 2 janvier 2027) : Corse comprise, sans l'outre-mer, sur devis pour l'instant. Une seule phrase
  partout (`franceQuote`) : « Toute la France métropolitaine, à partir de 599 € par mois : parlons-en », vers
  `/demande-veille?zone=france-metropolitaine` (le formulaire le précise alors tout seul). Le serveur refuse tout paiement en
  ligne (400 `WATCH_FRANCE_ON_QUOTE`), même forgé. À partir de 8 régions, « Votre veille » signale qu'elle peut coûter le même
  prix (8) ou moins cher (9 et plus). Les prix Stripe « France » ne sont donc pas nécessaires pour vendre les régions.
- Le nombre de régions est fixé par le serveur, d'après les régions cochées ; il n'est jamais modifiable sur Stripe.
- Les quotas restent mensuels, même en annuel (089). Les volumes de la veille restent hebdomadaires.

## Parcours

1. `/tarifs` et `/veille-entreprises` : « Souscrire la veille » (vers `/veille`) à côté de « Demander un devis ».
2. `/veille` (écran « Votre veille ») : métier et régions préremplis depuis « Votre cible », choix Mensuel / Annuel,
   total affiché avec la mention de TVA.
3. `POST /api/v1/watch/checkout` : le serveur enregistre la veille choisie (`create_watch_intent`, membres seulement),
   relit chaque prix chez Stripe, puis ouvre le paiement Stripe hébergé. Le navigateur n'envoie jamais de prix, de
   montant ni de quantité.
4. Webhook Stripe : l'abonnement marqué `prospectos_kind=watch` est relu ligne par ligne, puis `apply_watch_subscription`
   active la veille déjà enregistrée (idempotent par événement). Une veille n'accorde jamais d'offre Solo/Pro/Équipe.
5. Première livraison : le lundi suivant l'activation.
6. Mensuel → annuel : bouton « Passer à l'année » dans `/veille` (prorata Stripe, facturé tout de suite). Annuel →
   mensuel : seulement à l'échéance.
7. Résiliation : bouton « Gérer mon abonnement » dans `/veille` et dans le compte (portail Stripe), pour la personne qui paie. L'accès et les livraisons continuent jusqu'à la fin de la période
   payée, sans remboursement au prorata (CGV, section 5).

## Sécurité du paiement (relecture du 21 décembre 2026)

- La page Stripe est payable pendant une heure. Un choix payé depuis un ancien onglet est activé ; un second paiement ne
  crée jamais une seconde veille.
- Un abonnement facturé qui n'active rien (second paiement, lignes inattendues…) crée une ligne « veille payée mais NON
  activée » dans le cockpit et une notification, une fois par abonnement et par jour (`record_watch_payment_issue`).
  À faire : ouvrir l'abonnement dans Stripe, puis rembourser ou corriger. Un événement refusé peut être rejoué depuis Stripe.
- Un impayé ou une fin d'abonnement s'applique toujours, même si les prix Stripe ont changé depuis. Une veille terminée ne
  se réactive jamais.
- Seule la personne qui paie peut passer à l'année. Carte refusée : rien ne change chez Stripe et le client le lit à
  l'écran. Limite connue : une carte qui exige une validation 3D Secure à ce moment-là est refusée de la même façon.
- Un compte dont la veille se renouvelle encore ne peut pas être supprimé (`delete_own_account`).
- Une liste du lundi qui échoue ne bloque pas les autres ; l'administrateur est prévenu par e-mail et dans le cockpit.

## Zones proposées en ligne (couverture mesurée, migration 096)

« On ne vend jamais une zone qu'on ne lit pas » (décision du 14 déc. 2026). Une région n'est proposée en libre-service que si :

1. tous ses départements sont dans `PUBLIC_EVENTS_ENRICH_DEPARTMENTS` (la relecture au registre les couvre) ;
2. sur les 14 derniers jours (aujourd'hui exclu), au moins 80 % des annonces BODACC de la région ont été relues au registre ;
3. aucun département de la région n'est sous 70 % (un département sans annonce sur la période ne bloque pas).

- La mesure est calculée par la base (`watch_department_rates`) au plus une fois par heure : l'écran « Votre veille » et le paiement lisent la valeur en cache, jamais un recomptage à chaque affichage.
- Le serveur refuse une région fermée même si la requête est forgée (400 `WATCH_ZONE_NOT_COVERED`, aucun appel Stripe). Si la mesure échoue, rien n'est proposé.
- « Bientôt » ne cite que les régions dont la lecture est commencée et qui ne sont pas encore ouvertes (`soonRegions`). Tout le reste, Corse et outre-mer compris, tient en une phrase : « Autre zone : demandez un devis ».
- Chaque jour à 7 h 37 (heure de Paris, 6 h 37 UTC) (après la dernière relecture de la nuit), `/api/cron/watch/coverage` refait la mesure et prévient l'administrateur par e-mail quand une région ferme (les nouvelles souscriptions s'arrêtent, les abonnements en cours ne changent pas) ou ouvre. Aucun e-mail si rien ne change.
- Si cette vérification échoue, ou si elle n'a pas eu lieu depuis plus de 26 heures (contrôlé par la tâche du cockpit à 8 h 37, heure de Paris), l'administrateur reçoit le même type d'e-mail et une ligne apparaît dans le fil du cockpit : la vente en ligne est peut-être bloquée, Île-de-France comprise.
- Ces tâches ne font que prévenir l'administrateur : elles n'écrivent à aucun client, ne publient rien et ne changent aucun abonnement.

## Livraison du lundi

- 06:29 UTC (`/api/cron/watch/prepare`) : une liste par veille active, au plus 50 entreprises par région, 400 pour la
  France métropolitaine, triées par priorité, sans exclusivité. Exclusion 068 (opposition, entrepreneur individuel, société
  cessée), vérification 076, domiciliation et groupe en fin de liste avec leur explication. Jamais deux fois la même
  entreprise pour une même veille. Aucun volume minimum promis.
- Chaque région payée a sa place (099) : les régions passent à tour de rôle, une région ne prend jamais toutes les places.
- Mode « à valider » : tant que `VEILLE_DELIVERY_DIRECT` est absente, la liste est `TO_VALIDATE`. L'administrateur reçoit
  une alerte ; rien ne part au client avant « Valider l'envoi » dans le cockpit (`/cockpit#veille`).
- 10:03 et 11:03 UTC (`remind`, `noon`) : relance unique à l'administrateur à partir de 12 h (Paris) si une liste n'est
  pas validée. Jamais d'envoi automatique.
- Après validation : e-mail au client, PDF et CSV téléchargeables dans `/veille`, avec un lien « Trouver le numéro »
  (recherche Google Maps sur l'entreprise et sa commune ; aucun numéro n'est lu ni stocké).

## Après le paiement (demandes du 28 décembre 2026)

- `/veille` a le même menu que les autres pages (`src/ui/v2/account/AccountPage.tsx`). On y vient par le menu du compte, par
  `/abonnement`, par le compte, et directement après une inscription commencée depuis « Souscrire la veille »
  (`/?suite=veille`, un seul mot connu : l'adresse ne porte jamais de destination).
- Tant qu'aucune liste n'est partie, la page montre les trois premières entreprises que la veille trouverait aujourd'hui
  (`GET watch/starter`, annonces des 14 derniers jours, règles de la liste du lundi). Rien n'est enregistré : une entreprise
  montrée là peut revenir dans la liste du lundi.
- « Ouvrir « Aujourd'hui » » prend toute la zone payée, quel que soit le nombre de régions (099). Le projet de la veille s'appelle
  « Ma veille » ; un autre projet de la personne n'est jamais modifié. Région ajoutée plus tard : ses entreprises arrivent avec le
  complément de la nuit (10 par semaine au plus, chaque région à son tour), pas d'un coup. La veille ne donne aucun droit sur l'application : l'accès reste celui de l'essai ou d'un abonnement Solo, Pro ou Équipe.

## E-mails d'une veille (migration 098)

- Au client, une fois par veille : « Votre veille est active ». À l'administrateur : nouvel abonnement, paiement refusé (une
  fois par période impayée), résiliation (une fois, à la demande ou à la fin). Zone, métier et montant, jamais le nom du client.
- L'e-mail dû est écrit par la base dans la même opération que le changement de la veille (`prospectos_private.watch_mails`),
  puis envoyé (`src/watch/outbox.ts`) après la réponse à Stripe, à la visite de `/veille` et par les tâches de chaque jour.
- Refusé avant le départ : nouvel essai plus tard, douze fois et sept jours au plus. Peut-être parti : jamais renvoyé, et une
  ligne apparaît dans le cockpit. Un envoi en échec ne change jamais la veille.
- Sans réglage d'envoi (toutes les Preview), rien n'est pris ni envoyé.

## Facture

- En bas de chaque facture : nom, adresse, SIREN de l'éditeur et mention de TVA. En haut : « SIREN du client ». Ces textes viennent
  d'un seul endroit : `EDITOR` dans `src/domain/legal.ts`, mis en forme par `src/domain/invoice.ts`.
- Le code les écrit sur la fiche du client chez Stripe : à sa création, avant chaque page de paiement, et avant le passage à l'année.
- Le jour où la mention de TVA change : changer `EDITOR.vatStatus`. Les nouveaux clients ont aussitôt le nouveau texte ; les
  clients d'avant gardent l'ancien jusqu'à une mise à jour de leur fiche, à faire une fois par un script.
- Une facture déjà partie ne change jamais.

## Annonces de test (base de test seulement)

`scripts/staging-fixtures/` : `watch-coverage-seed-phase1.sql` (zones), `watch-coverage-renew.sql` (nouvelles dates et 30 entreprises
fictives « sécurité incendie », pour 14 jours), `watch-list-to-validate.sql` (une liste du lundi à valider, après la 099),
`watch-coverage-cleanup.sql` (tout retirer). Aucune entreprise réelle ; refusés sur une base qui a de vraies annonces récentes.
« Aujourd'hui » ne les montre pas : cet écran interroge le registre officiel, qui ne les connaît pas.

## Interrupteurs

| Variable | Rôle | Production |
|---|---|---|
| `WATCH_CHECKOUT_ENABLED` | ouvre la souscription en ligne de la veille | absente tant que le propriétaire n'a pas confirmé le passage à Vercel Pro |
| `VEILLE_DELIVERY_DIRECT` | `true` = envoi direct, sans validation | absente (4 premières semaines au moins) |

Les prix Stripe : `STRIPE_PRICE_{BETA,PRO,TEAM}_YEAR` et `STRIPE_PRICE_WATCH_{REGION,EXTRA}[_YEAR]`
(`STRIPE_PRICE_WATCH_FRANCE[_YEAR]` : inutile tant que la France métropolitaine est sur devis).

## Commission partenaire

Une veille souscrite en ligne est payée par le même client Stripe que l'utilisateur : `invoice.paid` passe par le calcul
de la 088 (30 % du HT encaissé, 12 mois à partir du premier paiement). Testé dans `tests/watch-self-service.test.ts`.

## Retour arrière

Supprimer les tables `watch_deliveries`, `watch_subscriptions`, `prospectos_private.watch_stripe_events` et les fonctions
de la 095 ; remettre `delete_own_account` de la 018 ; retirer les crons `watch/*` de `vercel.json`. Aucune autre table n'est modifiée.
Pour la 096 seule : supprimer `watch_record_open_regions`, `watch_department_rates` et `prospectos_private.watch_coverage` ;
sans elles, aucune région n'est proposée en ligne (la mesure échoue, donc rien n'est ouvert).
Pour la 099 seule : remettre `watch_preview` (077), `trial_fill` (093) et `watch_candidates` (095), puis supprimer `department_region`.
