# ProspectOS — Executive Overview

*Mis à jour le 19 décembre 2026.*

## En une phrase

ProspectOS dit à une entreprise B2B quelles entreprises appeler cette semaine dans sa zone, et pourquoi
maintenant, à partir des seuls registres officiels.

## Problème métier

Une PME qui vend aux entreprises (sécurité incendie, nettoyage, courtage, BTP, recrutement…) prospecte
souvent à l'aveugle :

- les fichiers achetés sont anciens, partagés avec la concurrence et sans raison d'appeler ;
- le bon moment (une création, un déménagement, une reprise, un appel d'offres) passe inaperçu ;
- une partie des contacts ne devrait pas être démarchée (opposition, entrepreneurs individuels) ;
- les outils d'IA proposent des listes sans dire d'où vient l'information.

## Ce que fait ProspectOS

1. **Le bon moment.** Lit chaque jour les registres officiels : créations, transferts de siège, reprises et
   fusions (BODACC), activité et statut des entreprises (registre national, API Recherche d'entreprises),
   marchés publics ouverts (BOAMP).
2. **Votre zone et votre métier.** Le client colle l'adresse de son site : ProspectOS en déduit son métier
   et sa zone (profil « Votre cible »), modifiables, sans filtres à configurer.
3. **Prospecter proprement.** Les entreprises opposées à la prospection, les entrepreneurs individuels et
   les entreprises cessées sont retirés avant d'être proposés. Chaque fiche renvoie à sa source officielle.
4. **Prêt à appeler.** Pour chaque entreprise : la raison d'appeler maintenant, propre au métier du client,
   la date de vérification dans les registres, et un premier message prêt à adapter.

Le client reçoit chaque lundi un récapitulatif et retrouve ses fiches sur l'écran « Aujourd'hui ». Une
recherche libre dans le registre (secteur, zone, tranche d'effectif, jusqu'à 100 résultats) complète la
veille.

## Ce qui le différencie

- **Sources officielles uniquement**, citées sur chaque fiche ; aucune donnée de réseau social.
- **Honnêteté sur la certitude** : le fait observé (« a transféré son siège de A à B ») est séparé de
  l'hypothèse commerciale (« ce type d'événement intéresse souvent votre métier ») et de ce qui reste à
  vérifier (le besoin réel, le bon interlocuteur).
- **Pas de faux signaux** : une domiciliation ou un regroupement administratif de groupe n'est pas
  présenté comme un déménagement.
- **Aucune donnée personnelle stockée** : ni nom, ni e-mail nominatif, ni téléphone personnel collecté
  par ProspectOS.
- **Aucun envoi automatique** : l'utilisateur relit et envoie lui-même.

## Offres

| Offre | Prix (HT, mensuel) |
|---|---|
| Solo | 49 € |
| Pro | 99 € |
| Équipe | 179 € pour 2 comptes, + 60 € par compte supplémentaire |
| Veille dédiée | sur devis aujourd'hui ; souscription en ligne prévue (179 € par région, + 60 € par région, 399 € France entière) |

Essai gratuit de 7 jours. La facturation annuelle (« 2 mois offerts ») et la souscription en ligne de la
veille sont développées et en test, pas encore en production.

## Distribution

- Vente directe depuis le site (essai gratuit, paiement Stripe).
- **Programme partenaires** : un apporteur touche 30 % du hors-taxe encaissé pendant 12 mois à partir du
  premier paiement du client. Lien et code de suivi, espace partenaire en lecture seule, relevés mensuels.
  Un premier partenaire de distribution est signé (décembre 2026).
- **Lien de démo** de 7 jours, en lecture seule, à envoyer à un prospect.

## Gouvernance

- Données isolées par organisation au niveau de la base (PostgreSQL RLS).
- Chaque fiche garde sa source, sa date et sa date de vérification.
- Rétention appliquée chaque nuit ; annonces BODACC conservées 13 mois.
- Mises en production des changements de base uniquement par des automatismes versionnés, avec
  approbation humaine à chaque passage.

Détail technique : [Architecture, sécurité et gouvernance](DSI-SECURITY-ARCHITECTURE.md).

## Maturité

En production, essai gratuit et abonnements payants ouverts, premier partenaire signé. Le produit est couvert par des
tests automatisés (plus de 2 700 tests unitaires et des tests PostgreSQL sur la chaîne complète des
migrations, dont l'isolation des données). Il ne dispose pas à ce jour de certification de sécurité ni
d'engagement de niveau de service contractuel.

## Indicateurs

Le produit suit la couverture des registres par région (part des annonces relues dans le registre sur 14
jours), le nombre de fiches « à contacter » par client et par semaine, et les ouvertures des liens de démo.
Aucun chiffre de ROI ou de conversion n'est communiqué à ce stade.
