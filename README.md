# ProspectOS

**Les entreprises à appeler cette semaine dans votre zone, et pourquoi maintenant.**

ProspectOS lit chaque jour les registres officiels (BODACC, registre national des entreprises, BOAMP) et
propose à une entreprise B2B les sociétés qui viennent de se créer, de déménager, d'être reprises ou de
publier un marché public dans sa zone, avec la raison d'appeler propre à son métier et la source de chaque
fait. L'IA propose, l'utilisateur vérifie et contacte.

## Ce que ProspectOS fait

1. **Le bon moment** : créations, transferts de siège, reprises et fusions (BODACC), marchés publics
   ouverts (BOAMP), vérifiés dans le registre national.
2. **Votre zone et votre métier** : réglés en collant l'adresse de son site (profil « Votre cible »).
3. **Prospecter proprement** : entreprises opposées à la prospection, entrepreneurs individuels et
   entreprises cessées retirés avant d'être proposés ; chaque fiche renvoie à sa source.
4. **Prêt à appeler** : la raison d'appeler maintenant et un premier message prêt à adapter.

Écran « Aujourd'hui » (à contacter / à confirmer / en veille), récapitulatif du lundi, recherche libre dans
le registre (secteur, zone, effectif, jusqu'à 100 résultats), suivi des prospects.

## Principes produit

### Evidence-first

Chaque signal important est relié à une source publique (URL exacte, extrait lu, date de collecte) ou à une
observation explicable. Une absence d'information reste « inconnue » : elle n'est jamais convertie en
réponse négative ou positive.

### Human-in-the-loop

Aucune preuve ne devient `VERIFIED` automatiquement. Le système propose ; un utilisateur confirme, contredit
ou laisse non vérifié après lecture de la source. Aucun message n'est envoyé par ProspectOS.

### Memory-aware discovery

ProspectOS garde la mémoire des acteurs déjà rencontrés dans un projet : entreprises déjà ajoutées, déjà
vues dans une recherche précédente ou écartées. Une nouvelle recherche est comparée à tout l'historique du
projet, jamais à celui d'un autre projet ou d'une autre organisation.

### Novelty

Chaque résultat exploitable reçoit un statut, relatif au projet :

| Statut | Signification |
|---|---|
| `NEW` | jamais vu dans ce projet |
| `SEEN` | apparu dans une recherche précédente, jamais ajouté |
| `ADDED` | déjà un prospect du projet (jamais recréé en double) |
| `IGNORED` | écarté explicitement lors d'une recherche précédente |
| `CURRENT_RUN_DUPLICATE` | même acteur déjà présent plus haut dans la même recherche |

L'identité repose sur des éléments forts (prospect lié, domaine propre, téléphone, nom avec localisation
compatible), jamais sur une simple ressemblance de nom.

### Search-Until-New

Quand une recherche ramène surtout des acteurs déjà connus, l'utilisateur peut demander à ProspectOS
d'explorer d'autres variantes de sa propre requête pour faire émerger de nouveaux acteurs. L'exploration
est bornée (nombre de requêtes, temps, coût visible) et chaque recherche indique pourquoi elle s'est
arrêtée. ProspectOS ne promet jamais un nombre de nouveaux prospects.

## Capacités actuelles

Statuts : **Disponible** (en production, testé), **En test** (développé, en staging, pas en production),
**Roadmap** (non disponible).

| Capacité | Statut |
|---|---|
| Veille BODACC : créations, transferts de siège (ancienne → nouvelle commune), reprises, fusions | Disponible |
| Vérification automatique dans le registre national (activité, statut, siège) | Disponible |
| Exclusion : opposition à la prospection, entrepreneurs individuels, entreprises cessées, statut inconnu | Disponible |
| Domiciliation et regroupements de groupe signalés, jamais présentés comme un déménagement | Disponible |
| Profil « Votre cible » déduit du site du client (métier, zone), modifiable | Disponible |
| Écran « Aujourd'hui » et récapitulatif du lundi, phrase « pourquoi maintenant » par métier | Disponible |
| Marchés publics ouverts (BOAMP) : 4 métiers, lieu d'exécution lu sans deviner, mentions DILA | Disponible |
| Recherche registre : secteur (dont BTP filtrable), zone ou France entière, tranche d'effectif, 100 résultats | Disponible |
| Recherche web (API officielle), mémoire projet et nouveauté | Disponible |
| Preuves sourcées, revue humaine, score explicable sur les seules preuves vérifiées | Disponible |
| Préparation de messages (aucun envoi automatique) | Disponible |
| Abonnements Solo / Pro / Équipe (Stripe), essai 7 jours, quotas mensuels | Disponible |
| Lien de démo partageable (7 jours, lecture seule, révocable) | Disponible |
| Programme partenaires : lien de suivi, espace partenaire, relevés de commission | Disponible |
| Cockpit d'administration (accès interne uniquement) | Disponible |
| Veille dédiée en libre-service, facturation annuelle | En test |
| SSO, intégrations CRM | Roadmap |

## Workflow type

1. Décrire le marché cible et l'offre.
2. Définir l'ICP : critères et poids.
3. Lancer une Discovery (requête, zone, catégories, mode de recherche).
4. Examiner les entreprises détectées, triées par nouveauté pour le projet.
5. Ajouter les prospects pertinents, ignorer les autres.
6. Analyser leurs signaux publics.
7. Examiner les preuves proposées, critère par critère, avec leur source.
8. Confirmer les éléments utiles, contredire les éléments faux.
9. Qualifier : le score et la couverture se recalculent sur les seules preuves vérifiées.
10. Préparer l'activation commerciale : message relu, copié et envoyé par l'utilisateur.
11. Relancer une recherche plus tard sans recycler inutilement les mêmes acteurs.

## Gouvernance des preuves

| État | Sens | Effet sur le score |
|---|---|---|
| `VERIFIED` | confirmé par un utilisateur identifié, après lecture de la source | compte (si la preuve est sourcée et datée de moins de 90 jours) |
| `INFERRED` | proposé par le système à partir d'un extrait public | 0 point |
| `UNKNOWN` | aucune information trouvée | 0 point, jamais interprété comme un « non » |
| `CONTRADICTED` | infirmé par un utilisateur | 0 point |

Les états techniques exacts (`NOT_VERIFIED`, `INFERRED_UNCONFIRMED`, `OBSERVED`…) sont décrits dans le
[document DSI](docs/DSI-SECURITY-ARCHITECTURE.md#6-evidence-lifecycle).

**Règle : `INFERRED` ≠ `VERIFIED`.** Le score ne présente jamais une inférence comme une preuve confirmée.
Cette règle est appliquée par le moteur de score et par une contrainte de la base de données (une preuve
vérifiée exige un vérificateur, une source et un extrait).

## Sécurité et gouvernance

- Multi-tenant : isolation par PostgreSQL Row Level Security ; un partenaire ne voit que ses clients
  attribués, sans coordonnées ni données de prospection.
- Aucune donnée personnelle collectée par ProspectOS : ni nom, ni e-mail nominatif, ni téléphone
  personnel.
- Contrôles côté serveur : authentification à chaque appel, droits vérifiés en base, fonctions
  d'administration refusées à tout compte ordinaire (test à l'appui).
- Quotas mensuels et limites de débit partagées, réservés avant tout appel externe.
- Rétention appliquée chaque nuit (coordonnées supprimées après 3 ans sans activité, annonces BODACC 13
  mois).
- Migrations de base appliquées uniquement par les automatismes du dépôt (staging puis production), avec
  approbation humaine et contrôle d'empreinte.
- Aucune automatisation LinkedIn, aucun envoi automatique.

Détail : [Architecture, sécurité et gouvernance](docs/DSI-SECURITY-ARCHITECTURE.md).

## Stack

Next.js · TypeScript · PostgreSQL · Supabase (Auth, base de données) · Stripe · Vercel.

## État du produit

En production : essai gratuit et abonnements payants ouverts, premier partenaire de
distribution signé (décembre 2026). Aucun indicateur de ROI ou de conversion n'est publié à ce stade.

## Limites actuelles

- La relecture dans le registre dépend de la disponibilité de l'API publique ; une région n'est proposée
  en veille en libre-service que si au moins 80 % de ses annonces sont relues sur 14 jours.
- Un événement officiel ne prouve pas un besoin : le besoin réel et le bon interlocuteur restent à
  vérifier par l'utilisateur.
- Les marchés publics couvrent 4 métiers (BTP et second œuvre, nettoyage, sécurité incendie, courtage).
- La validation humaine reste nécessaire pour tout score non nul.

## Documentation

- [Executive Overview (investisseurs)](docs/EXECUTIVE-OVERVIEW.md)
- [Architecture, sécurité et gouvernance (DSI / CTO / RSSI)](docs/DSI-SECURITY-ARCHITECTURE.md)
- [Novelty Engine](docs/DISCOVERY_NOVELTY.md)
- [Search-Until-New](docs/DISCOVERY_SEARCH_UNTIL_NEW.md)
- [Architecture technique](docs/ARCHITECTURE.md)
- [Marchés publics (BOAMP)](docs/BOAMP_WATCH.md)
- [Programme partenaires](docs/PARTNERS.md)
- [Facturation Stripe](docs/STRIPE_BILLING.md)
- [Lien de démo](docs/DEMO_SHARE.md)
- [Procédure de secours d'hébergement](docs/HOSTING_FALLBACK.md)

## Pour les développeurs

Prérequis : Node.js 24, npm.

```bash
npm ci
npm run dev          # démo locale sans secret : http://localhost:3000
npm run test:all     # tests unitaires, tests PostgreSQL (PGlite) et typecheck
npm run build
```

La démo fonctionne sans compte ni secret. L'espace connecté nécessite un projet Supabase dédié : appliquer
`db/schema.sql` puis les migrations de `db/migrations/` dans l'ordre (staging et production : uniquement
par les workflows `staging-migrations.yml` et `production-migrations.yml`), et renseigner les variables décrites
dans `.env.example`. Les clés restent côté serveur et ne sont jamais versionnées.
