# Veille des marchés publics BOAMP (migration 081)

Décisions du propriétaire : 7 et 12 décembre 2026 (table BOAMP v1 validée), v1.1 corrigée le 12 décembre après la première
collecte réelle.

## Ce que fait le module

- **Collecte** (`src/tenders/collect.ts`, tâches `/api/cron/boamp/1` à 9 h 19 UTC et `/2` à 17 h 19 UTC) : au plus deux fois
  par jour, et jamais moins de 5 heures après la précédente. Elle lit les avis « Avis de marché » publiés ces 2 derniers jours
  et encore ouverts, puis les annulations et rectificatifs. Les premières semaines, chaque passage remonte aussi 3 jours plus
  anciens, jusqu'à 35 jours en arrière, du plus récent au plus ancien.
- **Limites** : un seul hôte (`boamp-datadila.opendatasoft.com`), redirections refusées, taille et durée bornées,
  40 appels et 45 s au plus par passage. Le quota du jour (`X-RateLimit-Remaining`) est lu à chaque réponse : sous
  1 000 appels restants, ou sur une réponse 429, le passage s'arrête proprement.
- **Rapprochement** (`src/tenders/table.ts`, table v1.1) :
  - quatre métiers : sécurité incendie, nettoyage, courtage en assurance, BTP ;
  - pour le BTP, rapprochement lot par lot avec 16 corps d'état ;
  - pour le courtage, le code d'achat ou « contrat(s) / prestation(s) d'assurance », jamais le mot « assurance » seul.
- **Lieu d'exécution** (`src/tenders/place.ts`) : lu seulement là où l'avis le déclare, par code postal, code NUTS 3, « (NN) »,
  nom exact d'un département, ou nom exact d'une région en dernier recours. Il n'est jamais lu dans l'adresse de l'acheteur, et
  un nom de ville seul n'est jamais interprété. Sinon, la fiche dit « Publié dans votre département, lieu d'exécution non
  précisé » : un tel avis ne s'affiche que s'il a été publié dans la zone du client, et toujours après les avis dont le lieu
  est certain (décision du 12 déc. 2026).
- **Zone (migration 085, décision du 12 déc. 2026)** : la commune d'exécution est lue à côté de son code postal (« 77100 Meaux »,
  « Meaux (77100) », eForms ville + code postal d'une même adresse, MAPA cp + ville). Un avis est dans la zone par la même règle
  que les fiches : département principal, code postal d'un arrondissement de la zone, ou commune de la zone. Un lieu déclaré par
  département seul est dans la zone s'il s'agit du département principal ; un avis sans lieu, s'il a été publié dans le
  département principal. Tout le reste (commune hors zone, code postal sans commune hors du département principal, région
  entière, avis sans lieu publié dans un département voisin) est rendu à part et affiché dans la section repliée
  « Départements voisins », avec les mêmes cartes et la même source. Le compteur du bloc ne compte que la zone. Les avis
  enregistrés avant la 085 sont relus par la collecte (`boamp_places_to_read`, 200 au plus par passage).
- **Champs gardés** (`src/tenders/parse.ts`) : une liste fermée. Le contenu brut de l'avis, qui contient les contacts de
  l'acheteur, est lu en mémoire puis abandonné. Seul le nom de l'organisme acheteur est gardé, jamais une personne, un
  téléphone ou un e-mail.
- **Affichage** :
  - écran Aujourd'hui, section « Marchés publics ouverts » (`src/ui/v2/today/TendersBlock.tsx`), triée par date limite, avec
    sur chaque avis « Source : BOAMP – DILA, avis publié le … » et le lien vers l'avis officiel ;
  - client BTP : seuls les lots de ses corps d'état. Ils sont cochés sur l'écran « Votre cible » à partir de son code
    d'activité et de son site (`src/tenders/corps-naf.ts`), et restent modifiables. « Entreprise générale » n'est
    présélectionnée que pour les codes 41.20A et 41.20B.
- **Rappel au propriétaire** : du 1er au 7 de chaque mois, le cockpit affiche « Vérifier les demandes de mise à jour de la
  DILA », avec le lien vers le forum du jeu de données sur data.gouv.fr.

## Correspondance code d'activité → corps d'état

| Code | Corps d'état présélectionnés |
|---|---|
| 43.11Z | Démolition – désamiantage – curage |
| 43.12A, 43.12B | Terrassement – VRD |
| 43.21A, 43.21B | Électricité |
| 43.22A, 43.22B | Plomberie – chauffage – ventilation – climatisation |
| 43.29A | Isolation |
| 43.31Z | Plâtrerie – cloisons – faux plafonds |
| 43.32A, 43.32C | Menuiseries |
| 43.32B | Menuiseries + Serrurerie – métallerie |
| 43.33Z | Carrelage + Sols souples – parquets |
| 43.34Z | Peinture – revêtements muraux – vitrerie |
| 43.91A, 43.91B | Charpente – couverture – zinguerie |
| 43.99A | Étanchéité |
| 43.99B | Serrurerie – métallerie |
| 43.99C | Gros œuvre – maçonnerie – béton |
| 41.20A, 41.20B | Entreprise générale |
| 43.13Z, 43.29B, 43.39Z, 43.99D, 43.99E, 41.10 | aucune présélection : l'écran demande de cocher |

Le site du client ajoute un corps d'état qu'il nomme au moins deux fois, sauf « Entreprise générale ».

## Données : conditions de la DILA

Licence Ouverte. L'avertissement de la DILA sur les données personnelles interdit toute réidentification ; c'est pourquoi
aucune donnée de personne n'est gardée. Les avis fermés depuis plus de 30 jours sont supprimés.

## Table v1.2 (décision du 12 déc. 2026)

« Entreprise générale » ne contient que du bâtiment : un code d'achat de construction de bâtiments (45.21…, rénovation,
transformation ou extension de bâtiments), ou, quand le code est absent ou général, un titre qui nomme un bâtiment (école,
collège, logements, mairie, gymnase…). Les travaux publics et le génie civil (terrains de sport, cimetières, ouvrages
hydrauliques, murs de soutènement, voirie, réseaux, abords et cours extérieures) ne sont rattachés à aucun métier de la table,
y compris lot par lot. Un titre qui nomme plusieurs corps d'état donne ces corps d'état. Mesure sur la première collecte
rejouée (1 107 avis) : « Entreprise générale » 20 → 8 ; 40 avis de génie civil ne sont plus proposés aux clients du BTP.

## Table v1.3 (décision du propriétaire, 12 décembre 2026)

- **Monuments historiques** (code 45212314, ou titre « monument historique », « monument national »…) : hors de toute la table, aucun métier.
- **Machinerie de scène** (« cintres », machinerie scénique) : hors de toute la table ; ce n'est pas du BTP. Un théâtre comme bâtiment reste du bâtiment.
- **Appel malade** (EHPAD, hôpital) : « Électricité » (courants faibles), jamais « entreprise générale ».

## Interrupteur (12 déc. 2026)

Le bloc « Marchés publics » de l’écran Aujourd’hui a son propre interrupteur : `BOAMP_WATCH_ENABLED` (`true` ou `1`), **désactivé si la variable est absente**. Désactivé : `GET /api/v1/projects/<id>/boamp` répond 404 `BOAMP_WATCH_DISABLED` sans rien lire, et le bloc n’affiche rien. La collecte (tâches de 10 h 19 et 18 h 19) n’en dépend pas. `TENDERS_ENABLED` pilote l’ancien panneau de recherche, pas ce bloc.
