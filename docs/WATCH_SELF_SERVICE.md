# Veille en libre-service et facturation annuelle (migration 095)

Décisions du propriétaire (12-14 décembre 2026). La veille peut être souscrite seule, sans devis. Le devis reste pour la
formule au résultat et l'exclusivité.

## Offres (prix contrôlés côté serveur : montant, devise EUR, intervalle)

| Offre | Mensuel | Annuel (« 2 mois offerts ») |
|---|---|---|
| Veille, 1 région | 179 € | 1 790 € |
| Région supplémentaire | 60 € | 600 € |
| Veille France entière | 399 € | 3 990 € |
| Solo | 49 € | 490 € |
| Pro | 99 € | 990 € |
| Équipe (2 comptes, paliers) | 179 € + 60 € par compte | 1 790 € + 600 € par compte |

- Mensuel par défaut. La France entière est proposée à partir de 5 régions, en mensuel comme en annuel.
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

**Trois niveaux (décision du 24 déc. 2026).** Une région entre dans la liste des régions en vente à partir de 75 % par département (par une PR). Sous 75 %, l'administrateur est alerté chaque jour. Sous 70 % pour un département, ou 80 % pour la région, la vente en ligne s'arrête seule, puis reprend seule quand les seuils sont repassés.

- **Une décision par jour, après la relecture de la nuit** : `/api/cron/watch/coverage` (7 h 17 UTC ; sur Vercel Hobby, n'importe quand entre 7 h et 8 h UTC, donc toujours après la dernière relecture de 6 h) refait la mesure et enregistre les régions ouvertes. L'écran « Votre veille » et le paiement lisent cette décision (`watch_coverage_status`) : un gros arrivage du matin, pas encore relu, ne coupe jamais la vente.
- Sans décision de moins de 26 heures (tâche non passée, ou Preview, où aucune tâche planifiée ne tourne), la mesure directe est utilisée, calculée par la base au plus une fois par heure (`watch_department_rates`).
- **Seuls les nouveaux achats sont bloqués.** Un client abonné garde son abonnement, ses listes, son renouvellement et le passage à l'année. Une page Stripe déjà ouverte reste payable pendant une heure.
- **Le visiteur ne voit pas d'erreur** : « Cette région est momentanément complétée. Laissez-nous votre demande, on vous prévient. », avec le lien vers `/demande-veille` (400 `WATCH_REGION_PAUSED` si la requête est envoyée quand même, aucun appel Stripe).
- Une région jamais mise en vente reste affichée « Bientôt disponible, demandez un devis » (400 `WATCH_ZONE_NOT_COVERED`). « France entière » n'est proposée en ligne que si toutes les régions sont ouvertes ; sinon, sur devis. Si la mesure échoue, rien n'est vendu.
- **Alerte le jour même** : e-mail et ligne dans le cockpit quand la vente s'arrête dans une région ; e-mail quand elle reprend, avec le rappel de prévenir les personnes qui ont laissé une demande. Aucun e-mail si rien ne change et qu'aucun département en vente n'est sous 75 %.
- Si cette vérification échoue, ou si elle n'a pas eu lieu depuis plus de 26 heures (contrôlé par la tâche du cockpit à 8 h 37, heure de Paris), l'administrateur reçoit le même type d'e-mail et une ligne apparaît dans le fil du cockpit : la vente en ligne est peut-être bloquée, Île-de-France comprise.
- Ces tâches ne font que prévenir l'administrateur : elles n'écrivent à aucun client, ne publient rien et ne changent aucun abonnement.

## Livraison du lundi

- 06:29 UTC (`/api/cron/watch/prepare`) : une liste par veille active, au plus 50 entreprises par région, 150 pour la
  France entière, triées par priorité, sans exclusivité. Exclusion 068 (opposition, entrepreneur individuel, société
  cessée), vérification 076, domiciliation et groupe en fin de liste avec leur explication. Jamais deux fois la même
  entreprise pour une même veille. Aucun volume minimum promis.
- Mode « à valider » : tant que `VEILLE_DELIVERY_DIRECT` est absente, la liste est `TO_VALIDATE`. L'administrateur reçoit
  une alerte ; rien ne part au client avant « Valider l'envoi » dans le cockpit (`/cockpit#veille`).
- 10:03 et 11:03 UTC (`remind`, `noon`) : relance unique à l'administrateur à partir de 12 h (Paris) si une liste n'est
  pas validée. Jamais d'envoi automatique.
- Après validation : e-mail au client, PDF et CSV téléchargeables dans `/veille`, avec un lien « Trouver le numéro »
  (recherche Google Maps sur l'entreprise et sa commune ; aucun numéro n'est lu ni stocké).

## Interrupteurs

| Variable | Rôle | Production |
|---|---|---|
| `WATCH_CHECKOUT_ENABLED` | ouvre la souscription en ligne de la veille | absente tant que le propriétaire n'a pas confirmé le passage à Vercel Pro |
| `VEILLE_DELIVERY_DIRECT` | `true` = envoi direct, sans validation | absente (4 premières semaines au moins) |

Les prix Stripe : `STRIPE_PRICE_{BETA,PRO,TEAM}_YEAR` et `STRIPE_PRICE_WATCH_{REGION,EXTRA,FRANCE}[_YEAR]`.

## Commission partenaire

Une veille souscrite en ligne est payée par le même client Stripe que l'utilisateur : `invoice.paid` passe par le calcul
de la 088 (30 % du HT encaissé, 12 mois à partir du premier paiement). Testé dans `tests/watch-self-service.test.ts`.

## Retour arrière

Supprimer les tables `watch_deliveries`, `watch_subscriptions`, `prospectos_private.watch_stripe_events` et les fonctions
de la 095 ; remettre `delete_own_account` de la 018 ; retirer les crons `watch/*` de `vercel.json`. Aucune autre table n'est modifiée.
Pour la 096 seule : supprimer `watch_record_open_regions`, `watch_department_rates` et `prospectos_private.watch_coverage` ;
sans elles, aucune région n'est proposée en ligne (la mesure échoue, donc rien n'est ouvert).
