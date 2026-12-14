# Veille en libre-service et facturation annuelle (migration 090)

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
7. Résiliation : depuis le compte (portail Stripe). L'accès et les livraisons continuent jusqu'à la fin de la période
   payée, sans remboursement au prorata (CGV, section 5).

## Livraison du lundi

- 06:29 UTC (`/api/cron/watch/prepare`) : une liste par veille active, au plus 50 entreprises par région, 150 pour la
  France entière, triées par priorité, sans exclusivité. Exclusion 068 (opposition, entrepreneur individuel, société
  cessée), vérification 076, domiciliation et groupe en fin de liste avec leur explication. Jamais deux fois la même
  entreprise pour une même veille. Aucun volume minimum promis.
- Mode « à valider » : tant que `VEILLE_DELIVERY_DIRECT` est absente, la liste est `TO_VALIDATE`. L'administrateur reçoit
  une alerte ; rien ne part au client avant « Valider l'envoi » dans le cockpit (`/cockpit#veille`).
- 10:03 et 11:03 UTC (`remind`, `noon`) : relance unique à l'administrateur à partir de 12 h (Paris) si une liste n'est
  pas validée. Jamais d'envoi automatique.
- Après validation : e-mail au client, liste visible dans `/veille`, PDF et CSV téléchargeables.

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
de la 090 ; retirer les crons `watch/*` de `vercel.json`. Aucune autre table n'est modifiée.
