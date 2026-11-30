# Vidéo de présentation ProspectOS — 60 secondes

Statut : **script approuvé le 30 nov. 2026, avec ses corrections**. **Aucune production pour l'instant** : la vidéo ne sera
tournée qu'à la demande du propriétaire.

## Règles

- **Format** :
  - 16:9 en 1920×1080 pour le site, et une version 9:16 en 1080×1920 pour les réseaux sociaux ;
  - sans son obligatoire : tout passe par le texte à l'écran, sous-titres incrustés ; la voix off est en option.
- **Couleurs et logo officiels** (`public/icons/`, `app/manifest.ts`) :
  - logo : carré `#236c53`, « P » `#d8eb91` ;
  - fond : `#f6f7f4` ;
  - aucun violet, aucun dégradé.
- **Signaux montrés** : uniquement ce que le produit repère vraiment.
  - Reprise de fonds de commerce : BODACC A.
  - Transfert de siège : BODACC B.
  - Changement de dirigeant : BODACC B, sur les entreprises suivies.
  - Marché public attribué : **données de la commande publique** (data.gouv.fr). Pas de BOAMP sur cette scène.
- **Jamais à l'écran** :
  - les signaux « nouvelle implantation » et « lancement de produit » (retirés en PR #100) ;
  - la presse locale ;
  - une entreprise inventée ;
  - **un nom de personne**, ni l'ancien dirigeant ni le nouveau ;
  - un SIREN en clair : seulement les 3 premiers chiffres.
- **Données** :
  - des annonces réelles de la base de production ;
  - des sociétés uniquement : aucun entrepreneur individuel, aucune société qui s'oppose à la prospection.
- **Chiffres** :
  - définition unique : `docs/CHIFFRES_DEFINITIONS.md` ;
  - la période exacte est affichée sous chaque chiffre ;
  - chaque chiffre est recalculé le jour de la production.

## Script

| # | Temps | Image | Texte à l'écran | Sous le chiffre / la carte | Voix off (option) |
|---|---|---|---|---|---|
| 1 | 0–5 s | Fond `#f6f7f4`, le logo apparaît, puis une longue liste de noms qui défile et se grise. | **Une liste vous dit qui existe.** | — | Une liste vous dit qui existe. |
| 2 | 5–10 s | La liste s'efface. « maintenant » s'écrit en `#236c53`. | **ProspectOS vous dit qui contacter maintenant, et pourquoi.** | — | ProspectOS vous dit qui contacter maintenant, et pourquoi. |
| 3 | 10–18 s | Carte « Reprise de fonds » : restaurant traditionnel, Herblay-sur-Seine (95), NAF 56.10A, société, SIREN `131 ••• •••`. | **Reprise d'un restaurant. Cédant : une société.** | Source : BODACC A, annonce parue le 27/11/2026 | Ce restaurant vient d'être repris. Nouveau propriétaire, nouveaux besoins. |
| 4 | 18–25 s | Carte « Transfert de siège » : éditeur de logiciels (NAF 62.01Z), Paris (75), SIREN `878 ••• •••`. | **Siège transféré : nouveaux locaux, nouveaux prestataires.** | Source : BODACC B, annonce parue le 27/11/2026 | Cette société vient de transférer son siège. |
| 5 | 25–31 s | Carte « Changement de dirigeant » : activité, département, date, SIREN masqué. **Aucun nom**, ni ancien ni nouveau : la carte dit seulement « nouveau dirigeant ». Annonce réelle à extraire (note 1). | **Nouveau dirigeant : les priorités se rejouent.** | Source : BODACC B, annonce parue le [date] | Un nouveau dirigeant remet ses prestataires à plat. |
| 6 | 31–38 s | Carte « Marché public attribué » : acheteur public, objet, date de notification, montant s'il est publié, titulaire société avec SIREN masqué. Ligne réelle à extraire (note 2). | **Marché public gagné : un budget, une échéance.** | Source : données de la commande publique (data.gouv.fr), notifié le [date] | Elle vient de gagner un marché public. |
| 7 | 38–46 s | Une carte s'ouvre sur « Pourquoi maintenant » : l'extrait de l'annonce, le lien vers la source officielle, l'activité lue au registre. | **Chaque fait a sa source officielle.** | BODACC · registre national des entreprises · données de la commande publique | Chaque fait renvoie à sa source officielle. |
| 8 | 46–52 s | Deux compteurs. | **1 900 entreprises ont racheté un fonds de commerce. 3 959 ont transféré leur siège.** | Du 30/10 au 27/11/2026 · annonces parues au BODACC · sociétés uniquement | En quatre semaines, près de six mille entreprises ont bougé. |
| 9 | 52–56 s | Le bouton « Contacter » en vert ; c'est une personne qui décide. | **Vous décidez. Rien n'est envoyé automatiquement.** | — | Vous décidez. Rien n'est envoyé à votre place. |
| 10 | 56–60 s | Logo, `prospectos.fr`. | **Essai gratuit 7 jours, sans carte bancaire.** prospectos.fr | — | Essayez ProspectOS sur prospectos.fr. |

## Notes pour la production (le moment venu)

1. **Changement de dirigeant.**
   - Extraire une annonce réelle de modification de dirigeant d'une société : pas d'entrepreneur individuel, aucune
     opposition à la prospection.
   - À l'écran : activité, département, date et numéro d'annonce, SIREN masqué.
   - Aucun nom de personne : ni l'ancien dirigeant, ni le nouveau, ni dans l'extrait cité. L'extrait est recadré ou flouté si
     besoin.
2. **Marché attribué.**
   - Extraire une ligne réelle des données de la commande publique, avec un titulaire société.
   - Le nom de l'acheteur public peut s'afficher : il est public.
   - Le SIREN du titulaire est masqué.
3. **Chiffres de la scène 8.**
   - Les recalculer le jour de la production avec les requêtes de `docs/CHIFFRES_DEFINITIONS.md`, sur une période de
     parution terminée, indiquée sous le chiffre.
   - Valeurs du script : période du 30/10 au 27/11/2026, mesurée le 30/11/2026. Elle commence le 30/10 parce que les
     transferts de siège ne sont collectés que depuis cette date.
4. **Captures d'écran.** Elles viennent de l'interface actuelle (UI v2, logo vert), avec un compte de démonstration. Aucune
   donnée de client.
5. **Pas de variante franchise.**
