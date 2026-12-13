# Procédure de secours : redéployer ProspectOS hors de Vercel

À suivre seulement si Vercel coupait le projet `prospectos-v0`. Aucune valeur secrète ici : les valeurs se recopient
depuis Vercel (Settings → Environment Variables), le gestionnaire de mots de passe, Supabase, Stripe et le fournisseur SMTP.

La base de données (Supabase), le paiement (Stripe) et le dépôt GitHub ne dépendent pas de Vercel : seule l'appli web et
ses tâches planifiées sont à déplacer.

## 1. Hébergeur

Il faut un hébergeur qui exécute **Next.js 16 en mode serveur** (pas d'export statique : l'appli a des routes API, des
pages rendues côté serveur et des fonctions longues jusqu'à 60 s). Par exemple Netlify, Render, Railway, Fly.io, ou un
serveur Node 22 avec `npm ci && npx next build && npx next start`.

- Brancher le dépôt GitHub `foodatoicontact/-ProspectOS`, branche `main`.
- Commande de build : `npx next build`. Commande de démarrage : `npx next start -p $PORT`.
- Vérifier que les fonctions peuvent durer 60 s (`export const maxDuration=60` dans plusieurs routes).

## 2. Variables d'environnement à recopier (Production)

Recopier les **noms** ci-dessous avec leur valeur actuelle. Les variables `NEXT_PUBLIC_*` sont lues au build : les
définir **avant** le premier build.

| Domaine | Noms |
|---|---|
| Supabase | `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SERVICE_ROLE_KEY` |
| Site | `NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_WEB_V2_ENABLED`, `UI_V2_ENABLED`, `NEXT_PUBLIC_PARTNERS_ENABLED` |
| Tâches planifiées | `CRON_SECRET`, `MORNING_DIGEST_SECRET`, `MORNING_DIGEST_ENABLED` |
| Paiement Stripe | `BILLING_ENABLED`, `BILLING_ALLOW_LIVE`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PORTAL_CONFIGURATION`, `STRIPE_PRICE_BETA`, `STRIPE_PRICE_PRO`, `STRIPE_PRICE_TEAM` |
| E-mail | `OUTREACH_FROM_EMAIL`, `OUTREACH_FROM_NAME`, `OUTREACH_SMTP_HOST`, `OUTREACH_SMTP_PORT`, `OUTREACH_SMTP_USER`, `OUTREACH_SMTP_PASSWORD` |
| IA et recherche | `AI_PROVIDER`, `AI_MODEL`, `AI_API_KEY`, `BYOK_MASTER_KEY`, `BRAVE_SEARCH_API_KEY`, `DISCOVERY_DYNAMIC_ANALYSIS_ENABLED` |
| Veille et données publiques | `PUBLIC_EVENTS_COLLECT_ENABLED`, `PUBLIC_EVENTS_ENRICH_DEPARTMENTS`, `DEDICATED_TRACKING_ENABLED`, `BOAMP_WATCH_ENABLED` |
| Écran Aujourd'hui | `ZERO_FRICTION_TODAY_ENABLED`, `ZERO_FRICTION_TODAY_ORGS` |

Liste relevée le 13 décembre 2026 (36 variables). Avant de basculer, comparer avec la liste du moment dans Vercel :
une variable ajoutée depuis doit être recopiée aussi. Ne jamais recopier une variable Preview en Production.

## 3. Tâches planifiées à recréer

Vercel les lance depuis `vercel.json`. Ailleurs, les recréer avec le planificateur de l'hébergeur (ou un service de
cron externe) : un appel **GET** sur `https://prospectos.fr<chemin>` avec l'en-tête
`Authorization: Bearer <CRON_SECRET>`. Horaires en **UTC**.

| Horaire (UTC) | Chemin |
|---|---|
| `23 1 * * *` | `/api/cron/sales-backfill/1` |
| `53 1 * * *` | `/api/cron/sales-backfill/2` |
| `29 2 * * *` | `/api/cron/retention` |
| `13 3 * * *` | `/api/cron/collect` |
| `7 4 * * *` | `/api/cron/enrich/1` |
| `43 4 * * *` | `/api/cron/creations/1` |
| `7 5 * * *` | `/api/cron/enrich/2` |
| `17 5 * * *` | `/api/cron/signals` |
| `43 5 * * *` | `/api/cron/creations/2` |
| `47 5 * * *` | `/api/cron/auto-verify` |
| `3 6 * * *` | `/api/cron/transfer-origins` |
| `7 6 * * *` | `/api/cron/enrich/3` |
| `23 6 * * *` | `/api/cron/dedicated-statements` |
| `41 6 * * *` | `/api/cron/morning-digest` |
| `47 6 * * *` | `/api/cron/partner-statements` |
| `37 7 * * *` | `/api/cron/cockpit` |
| `53 7 * * 1` | `/api/cron/bodacc-quality` |
| `19 9 * * *` | `/api/cron/boamp/1` |
| `19 17 * * *` | `/api/cron/boamp/2` |

`vercel.json` reste la référence : si une tâche y est ajoutée, l'ajouter ici aussi. Un appel sans le bon en-tête est
refusé : c'est voulu.

## 4. Stripe

Dans Stripe (Developers → Webhooks), l'adresse du webhook reste `https://prospectos.fr/api/v1/billing/stripe/webhook` :
rien à changer tant que le domaine ne change pas. Si on passe par une adresse temporaire, créer un second point de
terminaison et recopier son secret dans `STRIPE_WEBHOOK_SECRET`.

## 5. DNS de prospectos.fr

Le domaine est géré chez **IONOS** (serveurs de noms `ui-dns`), pas chez Vercel. Aujourd'hui :

- `prospectos.fr` : enregistrement **A** vers Vercel ;
- `www.prospectos.fr` : redirigé vers `prospectos.fr` (redirection 308 faite par Vercel).

Pour basculer, dans l'espace IONOS du domaine :

1. Remplacer l'enregistrement A de `prospectos.fr` par l'adresse (ou l'ALIAS/CNAME) donnée par le nouvel hébergeur.
2. Faire pointer `www` vers le nouvel hébergeur et y recréer la redirection `www` → `prospectos.fr`.
3. Ne pas toucher aux enregistrements MX ni aux enregistrements TXT d'e-mail (SPF, DKIM, DMARC) : l'envoi des e-mails
   en dépend.
4. Attendre la propagation (jusqu'à quelques heures), puis vérifier le certificat HTTPS sur le nouvel hébergeur.

## 6. Contrôles après bascule

- `https://prospectos.fr` répond, la connexion fonctionne, l'écran Aujourd'hui s'affiche.
- `/partenaires` répond toujours 404 tant que les conditions ne sont pas publiées.
- Le lendemain matin : les tâches de nuit ont tourné (nouvelles annonces collectées, récap du matin envoyé).
- Un paiement test Stripe active bien l'abonnement (webhook reçu).
- Dans Supabase (Authentication → URL Configuration), l'adresse du site reste `https://prospectos.fr`.
