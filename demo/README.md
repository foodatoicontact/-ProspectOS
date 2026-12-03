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
