# Migrations de production

Règle (décision du propriétaire, 13 déc. 2026) : staging et production passent **uniquement par leurs runners**
GitHub. Aucune migration appliquée à la main, aucune retouche de l'historique à la main.

## Circuit

1. Staging : workflow « Staging migrations » (`staging-migrations.yml`), environnement `prospectos-staging`.
2. Production : workflow « Production migrations » (`production-migrations.yml`), lancé à la main :
   - `ref` + `expected_sha` : la branche et le commit relus ;
   - `migrations` : la liste exacte (ex. `088_partner_space`) ;
   - `mode` : `dry-run` (tout est exécuté puis annulé), puis `apply` ;
   - `confirm_project_ref` : `vptqxhlxwiljfbkybqej`.
   Étape 1 (`verify-staging`) : chaque migration doit avoir été enregistrée **en staging par le runner de staging**,
   avec la même empreinte (md5 du fichier). Étape 2 (`production`) : environnement `prospectos-production`,
   **votre approbation à chaque passage**.

## Accès à la production : jeton Supabase à portée limitée (par défaut)

Le runner exécute chaque migration par l'API Supabase (`POST /v1/projects/vptqxhlxwiljfbkybqej/database/query`),
en une seule requête et une seule transaction : verrou, contrôle « pas déjà enregistrée », texte du fichier, fichier de
contrôle, ligne d'historique avec le **texte exact du fichier**, puis `commit` (ou `rollback` en essai à blanc).
Le projet est écrit en dur dans `scripts/production-migrate.sh` : aucune entrée ne peut viser un autre projet.

- Une erreur, un contrôle raté ou le délai de 2 minutes dépassé : rien n'est appliqué ni enregistré.
- Réponse perdue (coupure réseau) : le runner relit l'historique et dit si la migration est appliquée ou non. Il ne
  renvoie jamais rien tout seul.
- Après application : le runner relit l'historique et échoue si l'empreinte enregistrée diffère du fichier.
- Pas d'annulation automatique après validation : on écrit une migration corrective, par le même circuit.

### Créer le jeton (pour chaque série de migrations)

Supabase → **Account → Access Tokens → Generate new token** :

1. Nom : `prospectos-prod-migrations`.
2. Portée : **Project** → uniquement `vptqxhlxwiljfbkybqej`.
3. Permissions : tout reste sur **No access**, sauf, dans la section **Database**, la ligne **Database** →
   **Read-write**. Les autres lignes de la section (Backups, Database Config, Database JIT, Network Bans,
   Network Restrictions, Migrations, Connection Pooling, Read-only Mode, SSL Enforcement, Database Webhooks) restent
   sur **No access**.
4. Expiration : **7 jours**.
5. Copier le jeton (il commence par `sbp_fc` ; un jeton classique est refusé par le runner).
6. GitHub → dépôt → **Settings → Environments → `prospectos-production` → Environment secrets** →
   `SUPABASE_ACCESS_TOKEN`. Jamais dans Vercel, jamais dans les secrets du dépôt, jamais en staging : les tests, les
   scripts et le build Vercel s'arrêtent si une variable de ce nom est présente.
7. Vérifier au même endroit : **Required reviewers** actif.

Ce jeton peut exécuter n'importe quel SQL en `postgres` sur la production : il est limité à ce projet, passe
seulement par l'API, expire et se révoque en un clic (Account → Access Tokens → Revoke).

## Chemin de secours : connexion directe (désactivé)

Si le point d'accès SQL de l'API (expérimental) change ou disparaît, le runner garde son ancien chemin `psql`, testé
(`tests/production-migrate-realpg.sh`), sans rien réécrire :

1. Dans `prospectos-production`, créer la variable d'environnement `PRODUCTION_MIGRATE_TRANSPORT` = `psql`.
2. Dans le même environnement, créer le secret `SUPABASE_PRODUCTION_DB_URL` : la chaîne de connexion du « Session
   pooler » (utilisateur `postgres.vptqxhlxwiljfbkybqej`, se terminant par `?sslmode=require`).
3. Pour revenir à l'API : supprimer la variable (ou la mettre à `api`) et le secret.

Tests : `npm run test:production-migrate-api-realpg` (chemin API) et `npm run test:production-migrate-realpg`
(chemin psql).
