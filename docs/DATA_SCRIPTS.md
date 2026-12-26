# Scripts de données en production

Règle (décision du propriétaire, 22 déc. 2026) : **données de prod = script versionné + runner + approbation, sans
exception.** Aucun script exécuté directement sur la base, même versionné, même après accord.

## Circuit

Workflow « Production data scripts » (`production-data.yml`), lancé à la main depuis `main` :

- `ref` + `expected_sha` : la branche et le commit relus ;
- `script` : un fichier de `scripts/demo/` ou `scripts/data/` ;
- `mode` : `dry-run` (tout est exécuté puis annulé), puis `apply` ;
- `confirm_project_ref` : `vptqxhlxwiljfbkybqej`.

1. **Contrôle**, sans secret ni environnement : les entrées, le texte du script, et pour `apply` un essai à blanc réussi du
   **même script au même commit dans les 24 dernières heures**.
2. **Passage**, environnement `prospectos-data` : **votre approbation à chaque passage**, donc deux par script.

Le journal n'affiche que des chiffres par projet de démo (avant → après). Une erreur affiche son code ; son message est masqué
s'il pourrait citer une entreprise. Une application laisse une ligne `data_script.run` dans l'historique : script, commit,
chiffres et rôle.

## Les barrières

1. **Les droits du rôle `data_runner`** (migration 099), la seule vraie protection :
   - il ne voit et n'écrit que les projets marqués `is_demo` de l'organisation des démos ;
   - il lit les annonces officielles et les faits du registre utiles à la sélection ;
   - aucune suppression, aucune modification de structure, rien sur les comptes, les fichiers, le paiement, les accès, les
     quotas, les commissions ;
   - il ne peut devenir aucun autre rôle.
2. **La lecture du script avant l'exécution** (`scripts/data-script-filter.mjs`) : un seul bloc `do $script$ … $script$;`,
   sans structure, suppression, changement de rôle, SQL construit à la volée ni message libre.
3. **Le runner** (`scripts/data-runner.sh`) : ce projet seulement, ce rôle seulement, ce commit seulement, une transaction, un
   passage à la fois. Le script s'exécute à l'intérieur d'un appel de fonction : la base elle-même y refuse tout « commit ».
   Un essai à blanc ne peut donc rien laisser, même si la lecture du texte se trompait.

`is_demo` vaut faux par défaut. Un nom qui commence par « Démo » ne donne aucun droit. Un membre de l'appli ne peut pas le
modifier.

## Mise en place (une seule fois, par le propriétaire)

Après la migration 099, passée en staging puis en production par les runners de migration :

1. GitHub → **Settings → Environments → New environment** → `prospectos-data`. Mêmes réglages que `prospectos-production` :
   **Required reviewers** (vous seul), « Allow administrators to bypass » décoché, déploiement limité à `main`.
2. Supabase, projet de production → **SQL Editor** : donner au rôle le droit de se connecter, avec un long mot de passe sans
   caractère spécial, généré par vous :
   `alter role data_runner with login password '…';`
3. Supabase → **Connect → Session pooler** : copier la chaîne, port **5432**, puis remplacer l'utilisateur par
   `data_runner.vptqxhlxwiljfbkybqej`, mettre ce mot de passe et finir par `?sslmode=require`.
   Avant l’étape 4, revérifiez les réglages de l’étape 1 : GitHub crée tout seul un environnement qui n'existe pas, sans aucune protection.
4. GitHub → `prospectos-data` → **Environment secrets** → `SUPABASE_DATA_RUNNER_DB_URL`. Jamais dans Vercel, jamais dans les
   secrets du dépôt, jamais dans une conversation.

Pour tout couper : `alter role data_runner nologin;` dans le même éditeur, ou supprimer le secret.

## Écrire un script

Partir de `scripts/demo/reseau-telecoms-idf.sql`. Règles d'une démo : sociétés actives seulement, jamais d'entreprise
individuelle, opposée ni probablement domiciliée, aucun nom de dirigeant, aucune fusion, projet hors récap
(`data_runner.exclude_from_digest`). Les annonces passent par `data_runner.save_signals`, qui refuse tout ce qui n'est pas une
annonce officielle de cette entreprise. Rien n'est « vérifié » par le script : la vérification de nuit s'en charge.

Tests : `npm test` (texte et gardes), `npm run test:data-runner-db` (droits du rôle), `npm run test:data-runner-realpg` (passage
complet sur un PostgreSQL local avec des entreprises fictives).
