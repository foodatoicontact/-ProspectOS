# Vidéo de démonstration ProspectOS : script de tournage

Script de `docs/video/SCRIPT_PRESENTATION_60S.md` adapté (storyboard validé le 3 déc. 2026). Tournage sur **staging**
(prévisualisation Vercel de la branche `demo/video-tournage`, base de staging) avec un compte de démonstration dédié,
désactivé après le tournage. Aucune donnée inventée : tout ce qui apparaît est produit par l'application.

- `record.mjs` : parcours filmé avec Playwright (`recordVideo`), une scène par fichier.
- `montage.sh` : montage ffmpeg (cartons logo, sous-titres incrustés, sans musique), en 1080×1920 et 1920×1080.

Les MP4 ne sont pas dans le dépôt : ils sont publiés en pièce jointe d'une release GitHub.
