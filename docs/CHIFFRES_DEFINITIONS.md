# Chiffres publics : définitions uniques

Décision du propriétaire du 30 nov. 2026. Tout chiffre publié (site, vidéo, post LinkedIn, e-mail, démo) suit ces
définitions. Il est toujours accompagné de sa **période exacte** : dates de parution au BODACC, bornes incluses.

## Rachats de fonds de commerce par une société

**Définition.** Nombre d'**entreprises distinctes** (SIREN) qui rachètent un fonds de commerce dans une **annonce
initiale** du BODACC A, rubrique « Ventes et cessions ». L'annonce doit :
- être classée « rachat » par la règle unique `src/domain/bodacc-purchase.ts` ;
- ne pas être annulée ;
- être parue sur la période indiquée, en France entière.

**Exclus** :
- les apports, les fusions et restructurations, les ventes judiciaires et les annonces indéterminées ;
- les rachats par une personne physique : ils ne sont jamais enregistrés (RGPD) ;
- les avis d'annulation ;
- les rectificatifs : un rectificatif ne compte pas comme une vente de plus.

**Unité.** Une entreprise compte une fois sur la période. C'est la règle de doublons existante : l'annonce « Achat… » et la
« Mise en activité… » de la société créée pour le rachat, ou la même annonce déposée par deux greffes, ne comptent qu'une fois.

**Calcul**, dans la base de production :

```sql
select count(distinct e.siren)
from public.public_events e
where e.kind = 'VENTE_FONDS'
  and e.status in ('ACTIVE','RECTIFIEE')
  and e.published_on between :debut and :fin
  and not exists (select 1 from public.public_events t where t.status_source_id = e.source_id);
```

## Transferts de siège

**Définition.** Nombre d'entreprises distinctes (SIREN) dont une annonce initiale du BODACC B (modifications) annonce un
transfert de siège, non annulée, parue sur la période indiquée, en France entière. Même requête avec
`e.kind = 'TRANSFERT_SIEGE'`.

**Limite.** Ces annonces ne sont collectées que depuis le **30 oct. 2026**. Une période qui commence avant cette date sous-compte.

## Pourquoi cette définition

- Elle se recalcule à tout moment depuis la base, à l'identique.
- Elle compte ce que ProspectOS livre vraiment : des sociétés, jamais des personnes.
- Elle ne gonfle pas le chiffre avec les doublons, les rectificatifs, les fusions ni les apports.

## L'écart entre 2 445 (post LinkedIn du 26/11) et 2 132 (script vidéo v1)

Les deux chiffres ne mesurent pas la même chose.

| | Post LinkedIn (26/11) | Script vidéo v1 |
|---|---|---|
| Période de parution | 26/10 → 24/11/2026 | 29/10 → 27/11/2026 |
| Source | export officiel du BODACC (4 893 annonces « Ventes et cessions ») | base ProspectOS (`public_events`) |
| Acheteurs | **tous**, personnes physiques comprises | **sociétés seulement** : les personnes physiques ne sont jamais enregistrées |
| Unité | annonces (« une même vente sort parfois deux fois ») | lignes de la base, rectificatifs compris comme lignes à part |
| Statut | annonces initiales | statut « active » seulement : 23 rectifiées et 3 annulées exclues, mais 46 rectificatifs comptés comme ventes |
| Tri rachat / fusion / apport | règle unique, appliquée sur l'export | même règle, appliquée à la collecte (migrations 054 et 055) |

**Sur la même période (26/10 → 24/11)**, la base contient 2 050 lignes de rachat, tous statuts confondus, contre 2 445
annonces dans l'export. L'écart de 395 annonces vient surtout des acheteurs personnes physiques, jamais enregistrés : au
moins 185 sur les 16 jours où la collecte les journalise. Le reste correspond à des annonces sans numéro RCS exploitable.
La part exacte de chaque cause sera mesurée dès que l'API du BODACC répondra de nouveau : son quota est épuisé jusqu'au
1ᵉʳ déc. 2026.

**Avant et après la migration 055 (25 nov. 2026).** Avant 055, la base rangeait sous « reprise » toute la rubrique
« Ventes et cessions », fusions et apports compris : environ 4 350 annonces sur la même période. Depuis 055, seuls les
rachats y restent. Le post a été calculé hors de la base, avec la même règle que 055. Il n'est donc pas faussé par
l'ancien classement. En revanche, tout chiffre de « reprises » lu dans la base avant le 26 nov. 2026 est environ deux fois
trop haut.

## Valeurs avec la définition unique

| Période de parution | Rachats par une société | Transferts de siège |
|---|---|---|
| 26/10 → 24/11/2026 (période du post) | 1 904 | non comparable (collecte depuis le 30/10) |
| 30/10 → 27/11/2026 | **1 900** | **3 959** |

Le post du 26/11 se dirait donc ainsi avec la définition unique : « 1 904 entreprises ont racheté un fonds de commerce entre le
26 octobre et le 24 novembre ». Le chiffre de 2 445 n'était pas faux, mais il mesurait autre chose : toutes les annonces de
rachat, personnes physiques comprises.
