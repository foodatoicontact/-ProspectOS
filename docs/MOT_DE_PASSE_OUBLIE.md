# Mot de passe oublié

Décision du propriétaire (23/12/2026). L'e-mail est un modèle Supabase : il se colle à la main, **avant** la mise en prod de l'écran.

## Réglages Supabase (projet de production)

1. **Authentication → Emails → Templates → Reset password**
   - Objet : `Choisissez un nouveau mot de passe ProspectOS`
   - Corps : tout le contenu de [`auth/mot-de-passe-oublie.html`](auth/mot-de-passe-oublie.html).
2. **Authentication → Sign In / Providers → Email → Email OTP Expiration** : `3600` (1 heure). Ce réglage vaut aussi pour le
   lien de confirmation d'inscription.
3. **Authentication → Rate Limits** : relever le nombre d'e-mails par heure. Il compte ensemble inscriptions et mots de passe.

## Comment ça marche

- **Même réponse pour tous.** L'écran ne dit jamais si l'adresse a un compte. « Trop de demandes » et « envoi impossible » n'arrivent
  que pour une adresse qui a un compte : ils donnent donc le message habituel.
- **Lien.** L'adresse `https://prospectos.fr` est écrite en entier dans le modèle : aucune demande ne peut la changer. Le jeton est placé
  après le `#`, donc il n'arrive dans aucun journal de serveur.
- **Usage unique.** Le lien est consommé au clic sur « Enregistrer », pas à l'ouverture : certains antivirus ouvrent les liens avant la personne.
- **Limites.** 60 secondes entre deux demandes (écran, et Supabase par adresse), puis la limite horaire de Supabase, commune à tous les e-mails.
- **Après le changement.** Les autres appareils sont déconnectés.

## Lien de confirmation d'inscription expiré

Le lien ne contient pas l'adresse et rien n'est gardé dans le navigateur (politique de confidentialité, section 7). La personne indique
donc son e-mail, puis reçoit un nouveau lien en un clic, sans mot de passe. Le renvoi depuis « Vérifiez votre boîte mail » reste en un clic.

## Limite horaire atteinte

Aucun e-mail ne part, et l'écran ne peut pas le dire sans révéler que l'adresse a un compte. Il propose à tout le monde d'écrire à
contact@prospectos.fr si rien n'arrive après une heure.

## Retour en arrière

Annuler la PR retire le lien de l'écran. Le modèle Supabase peut rester : sans écran, personne ne le déclenche.
