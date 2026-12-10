# Vidéo de démonstration ProspectOS : script de tournage

Script de `docs/video/SCRIPT_PRESENTATION_60S.md` adapté (storyboard validé le 3 déc. 2026). Tournage sur **staging**
(prévisualisation Vercel de la branche `demo/video-tournage`, base de staging) avec un compte de démonstration dédié,
désactivé après le tournage. Aucune donnée inventée : tout ce qui apparaît est produit par l'application.

- `record.mjs` : parcours filmé avec Playwright (`recordVideo`), une scène par fichier.
- `montage.sh` : montage ffmpeg (cartons logo, sous-titres incrustés, sans musique), en 1080×1920 et 1920×1080.

Les MP4 ne sont pas dans le dépôt : ils sont publiés en pièce jointe d'une release GitHub.

## Préparation (faite le 3 déc. 2026)

- Prévisualisation Vercel de la branche, branchée sur la base de **staging** (variables de prévisualisation propres à la
  branche : interface v2 comme en production, secret de cron jetable ; toutes supprimées après le tournage).
- Chiffres des pages « Créations d'entreprises » calculés en staging par la route de cron de l'application
  (`/api/cron/creations/1` et `/2`) : 115 zones, aucun échec.
- Compte de démonstration staging `demo.video@example.com` (essai), désactivé après le tournage.

## Tournage et montage (scripts)

- `demo/record.mjs` filme l'appli de staging image par image (vraies captures Playwright, densité ×3 en vertical).
  - Défilements : une capture par 1/30 s. Attentes réseau : non filmées (coupe franche).
  - Seul écart avec la production : `/api/public/ux-config` reçoit la réponse de la production (`enabled:false`), pour
    masquer le bandeau de diagnostic « UX: … » propre aux aperçus.
  - `DEMO_SHOTS=05,06,07` permet de refilmer quelques plans seulement.
  - `DEMO_PUBLIC_URL=https://prospectos.fr` : les pages publiques (plans 2 à 4 et 9) sont filmées sur la production,
    avec les chiffres que tout le monde voit ; la session de démo n'est jamais donnée à cette adresse.
  - `DEMO_COMPANY=<nom>` : l'entreprise ajoutée au projet aux plans 5 à 7 (chaque prise en consomme une nouvelle).
- Prises de la version du 3 déc. 2026 : verticale avec KURITOMO, 16:9 avec TILBERG (plan 5 coupé à l'image 71, avant le
  défilement vers la carte, pour ne pas montrer d'autres noms).
- `demo/montage.sh` assemble une suite exacte à 30 i/s :
  - cartons logo, bande et sous-titres incrustés, piste muette ;
  - la liste des coupes (`demo/coupes.txt`) permet de couper sur un clic entre deux prises de la même fiche.
- Session, jeton de partage et MP4 restent hors dépôt. Les MP4 sont publiés en pièce jointe d'une release GitHub.

```
DEMO_BASE_URL=https://<aperçu> DEMO_SESSION_FILE=<session.json> DEMO_SHARE=<jeton> node demo/record.mjs vertical prises/
demo/montage.sh vertical prises/ demo/coupes.txt prospectos-demo-vertical.mp4
```
