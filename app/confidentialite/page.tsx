import type {Metadata} from 'next';
import {LegalPage} from '../../src/components/LegalPage';
import {EDITOR, TRANSFERS, PRIVACY_VERSION} from '../../src/domain/legal';
import {SITE_URL} from '../../src/domain/seo';

export const metadata:Metadata={
 title:{absolute:'Politique de confidentialité | ProspectOS'},
 description:'Politique de confidentialité et protection des données de ProspectOS : données traitées, finalités, prestataires, durées de conservation et droits RGPD.',
 alternates:{canonical:`${SITE_URL}/confidentialite`},
 robots:{index:true,follow:true},
};

export default function Page(){
 return <LegalPage title="Politique de confidentialité" updated={PRIVACY_VERSION} currentPath="/confidentialite">

  <section>
   <h2>1. Responsable du traitement</h2>
   <p>Le responsable du traitement des données décrites ci-dessous est {EDITOR.name}, entrepreneur individuel. Ses coordonnées complètes d’identification légale figurent dans les <a href="/mentions-legales">mentions légales</a> ; certains éléments y restent explicitement signalés comme à fournir ou à confirmer.</p>
  </section>

  <section>
   <h2>2. Cette politique décrit ce que ProspectOS fait réellement</h2>
   <p>Cette politique reflète l’architecture technique réelle de ProspectOS au {PRIVACY_VERSION}, telle qu’auditée directement dans son code et sa base de données au moment de sa rédaction — pas un modèle générique. Elle sera mise à jour si le traitement change.</p>
  </section>

  <section>
   <h2>3. Catégories de données traitées</h2>

   <h3>3.1 Données de votre compte ProspectOS</h3>
   <ul>
    <li>Email et identifiant technique de compte (gérés par l’authentification Supabase).</li>
    <li>Organisation(s) dont vous êtes membre et votre rôle (owner/member).</li>
    <li>Statut d’accès (essai gratuit, offre payante, accès interne, dates de début et de fin).</li>
    <li>Contenu que vous créez : projets, critères ICP (profil de client idéal), messages préparés, historique d’actions liées à votre organisation.</li>
   </ul>

   <h3>3.2 Données relatives aux prospects B2B que vous recherchez ou documentez</h3>
   <p>Voir la section 4 dédiée ci-dessous : ces données concernent des entreprises et, le cas échéant, des informations professionnelles publiques les concernant (nom d’établissement, site web, ville, coordonnées professionnelles, extraits de pages publiques consultées comme preuve).</p>

   <h3>3.3 Données techniques et de facturation d’usage</h3>
   <ul>
    <li>Journal d’usage des fournisseurs IA/recherche (fournisseur, modèle, nombre de jetons ou de requêtes, coût estimé, source de facturation) — enregistré de façon immuable (aucune modification ni suppression possible) à des fins de facturation et d’audit interne. Ce journal ne contient jamais le contenu de vos textes, ni les réponses des fournisseurs, ni aucun secret.</li>
    <li>Quotas horaires d’usage par organisation.</li>
    <li>Journal d’événements d’activité (ex. génération d’un message, export de compte demandé), horodaté et rattaché à votre organisation.</li>
   </ul>
   <h3>3.5 Données d’abonnement payant</h3>
   <ul>
    <li>Si vous souscrivez une offre payante : identifiants techniques de client et d’abonnement chez le prestataire de paiement, offre souscrite, nombre de comptes (offre Équipe), statut de l’abonnement, dates de la période en cours et indication d’une résiliation programmée.</li>
    <li>Les données de paiement (numéro de carte, coordonnées bancaires) sont saisies sur la page de paiement du prestataire et ne sont jamais reçues ni conservées par ProspectOS.</li>
   </ul>

   <h3>3.4 Identifiants de connexion à un fournisseur IA personnel (BYOK)</h3>
   <p>Si vous choisissez d’utiliser votre propre clé d’API Anthropic plutôt que celle fournie par défaut par ProspectOS (« BYOK »), cette clé est chiffrée (AES-256-GCM) avant tout enregistrement, jamais stockée ni renvoyée en clair, et seuls ses quatre derniers caractères sont conservés lisibles pour vous permettre de la reconnaître. La clé déchiffrée n’est jamais journalisée, jamais retournée par l’interface, et n’existe en clair que le temps strictement nécessaire à l’appel au fournisseur IA.</p>

   <h3>3.6 Demandes « 3 prospects de votre zone » et demandes de devis de veille (sans compte)</h3>
   <p>Si vous utilisez le formulaire de la page <a href="/prospects-de-votre-zone">3 prospects de votre zone</a> ou celui de la page <a href="/demande-veille">Demander un devis de veille</a> : l’activité que vous vendez, les entreprises que vous visez et une précision si vous en saisissez, votre département, le nom de votre entreprise si vous l’indiquez (devis de veille), votre adresse email et la date de votre consentement. Ces informations sont enregistrées dans la base de données de ProspectOS, consultables uniquement par l’éditeur depuis son espace d’administration, pour vous répondre et suivre votre demande. La demande « 3 prospects » est aussi transmise par email à la messagerie professionnelle de l’éditeur, qui vous répond depuis cette messagerie. L’éditeur reçoit une notification sur son téléphone pour une demande de devis : elle indique seulement qu’une demande est arrivée, sans votre nom, votre email ni le contenu de la demande.</p>
   <p>Si l’éditeur vous a rencontré et que vous remplissez la page <a href="/rencontre">On s’est rencontrés</a> : votre prénom, ce que vous vendez, votre adresse email, votre téléphone si vous l’indiquez, votre département et la date de votre consentement. Ces informations servent uniquement à vous recontacter au sujet de ProspectOS ; elles sont enregistrées et consultées comme une demande de devis.</p>
   <h3>3.7 Récap du matin (si vous l’activez)</h3>
   <p>Si vous cochez « Recevoir mon récap chaque matin par email » dans l’écran « Aujourd’hui » : votre choix, la date de votre consentement ou de votre désinscription, et les dates des derniers envois. Le récap est envoyé à l’adresse email de votre compte. Il ne contient que des informations sur les entreprises que vous suivez (nouveaux signaux et leur source publique), jamais de données sur une personne. Il est désactivé par défaut ; aucun email n’est envoyé les jours sans nouveauté.</p>
   <h3>3.8 Application installée et notifications (si vous les activez)</h3>
   <p>Si vous installez ProspectOS sur l’écran d’accueil de votre téléphone et activez les notifications : pour chaque appareil où vous avez dit oui, l’adresse technique de notification fournie par votre navigateur et ses deux clés de chiffrement (aucun nom, aucune adresse email), le type d’appareil (iPhone, Android, ordinateur) et la date du dernier envoi ; vos choix par type de notification (nouvelle livraison de veille, nouveaux signaux sur un prospect surveillé, fin de l’essai) et, si vous l’avez choisi, votre refus de l’invitation à installer. Une notification contient seulement son type et un lien vers l’app — jamais le nom d’une entreprise, le contenu d’un signal ou une donnée personnelle. Pour mesurer l’usage de l’app installée, ProspectOS enregistre aussi, rattachés à votre compte, quatre faits : invitation affichée, invitation refusée, app installée, notifications activées, avec le type d’appareil.</p>
  </section>

  <section>
   <h2>4. Données concernant les prospects B2B</h2>
   <p>ProspectOS aide à rechercher et qualifier des entreprises à partir d’informations professionnelles accessibles publiquement (résultats de recherche web, contenu public de sites d’entreprises) ou de sources que vous avez vous-même autorisées. Certaines de ces informations — une adresse email professionnelle nominative, un numéro de téléphone attaché à une personne identifiée, le nom d’un dirigeant d’entreprise individuelle — peuvent constituer des données à caractère personnel au sens du RGPD, même lorsqu’elles sont publiées publiquement par l’entreprise elle-même.</p>
   <p>Le fait qu’une information soit publiquement accessible ne signifie pas qu’elle est librement exploitable sans restriction. Il appartient à l’utilisateur de ProspectOS de disposer d’une base juridique appropriée pour sa démarche de prospection (notamment au regard des règles de prospection électronique et commerciale applicables en France et dans l’Union européenne), et de respecter les droits des personnes concernées si une donnée à caractère personnel est effectivement utilisée pour un contact.</p>
   <p>ProspectOS aide à rechercher, qualifier et documenter des prospects avec des preuves sourcées et une validation humaine avant toute action de contact ; il ne garantit pas la licéité de chaque prise de contact individuelle, qui reste sous la responsabilité de l’utilisateur exerçant sa propre activité de prospection.</p>
   <p>Les observations et preuves associées à un prospect conservent leur URL source, un extrait du contenu consulté, la date de consultation et un statut de vérification (non vérifiée, vérifiée, contredite) — jamais un fait inventé sans source.</p>
  </section>

  <section>
   <h2>5. Finalités et bases juridiques</h2>
   <ul>
    <li><b>Fourniture du service</b> (création de compte, gestion d’organisation, projets, ICP) — exécution du contrat vous liant à ProspectOS (voir les <a href="/cgu">CGU</a>).</li>
    <li><b>Recherche et qualification de prospects B2B (Discovery)</b> — intérêt légitime de l’utilisateur professionnel à identifier des cibles commerciales pertinentes, sous réserve du respect par l’utilisateur des règles de prospection applicables.</li>
    <li><b>Analyse assistée par IA de votre propre offre commerciale</b> — exécution du contrat, à votre initiative explicite (fonctionnalité « Analyser un texte »).</li>
    <li><b>Sécurité, prévention des abus, quotas et facturation d’usage</b> — intérêt légitime de ProspectOS et de ses utilisateurs à un service fiable et correctement mesuré.</li>
    <li><b>Réponse à une demande « 3 prospects de votre zone », à une demande de devis de veille ou à la page « On s’est rencontrés »</b> — votre consentement, donné en cochant la case du formulaire ; vous pouvez le retirer à tout moment en écrivant à l’adresse de contact.</li>
    <li><b>Envoi du récap du matin</b> — votre consentement, donné en l’activant ; vous pouvez le retirer à tout moment, en un clic depuis chaque email ou dans l’écran « Aujourd’hui ».</li>
    <li><b>Gestion de l’essai gratuit et des abonnements</b> (durée, quotas, paiement, accès) — exécution du contrat (voir l’article 3 des <a href="/cgu">CGU</a> et les <a href="/cgv">CGV</a>).</li>
   </ul>
  </section>

  <section>
   <h2>6. Destinataires et sous-traitants</h2>
   <p>Les données sont hébergées et traitées par les prestataires suivants, dans le cadre strict des fonctions qu’ils assurent :</p>
   <ul>
    <li><b>Supabase</b> — hébergement de la base de données PostgreSQL et de l’authentification. Reçoit l’ensemble des données décrites en section 3.</li>
    <li><b>Vercel Inc.</b> — hébergement applicatif (exécution du site et de l’API ProspectOS).</li>
    <li><b>Anthropic</b> — lorsque la fonctionnalité d’analyse IA de votre offre est utilisée : reçoit le texte que vous soumettez volontairement à l’analyse (votre propre proposition commerciale, jamais une donnée de prospect saisie automatiquement), ainsi que, si vous utilisez votre clé personnelle (BYOK), cette clé — jamais en clair côté ProspectOS, transmise directement au fournisseur pour authentifier l’appel.</li>
    <li><b>Stripe</b> — lorsque vous souscrivez ou gérez une offre payante : traite le paiement, l’abonnement et les factures ; reçoit l’adresse email et l’identifiant technique de votre compte, ainsi que les informations que vous saisissez sur sa page de paiement.</li>
    <li><b>IONOS</b> — hébergement de la messagerie professionnelle de l’éditeur : reçoit les demandes envoyées depuis le formulaire « 3 prospects de votre zone » et les emails que vous adressez à ProspectOS, et envoie le récap du matin à ceux qui l’ont activé.</li>
    <li><b>Services de notification des navigateurs (Apple, Google, Mozilla, Microsoft)</b> — seulement si vous activez les notifications : ils acheminent chaque notification jusqu’à votre appareil. Le message est chiffré pour votre appareil et ne contient que son type et un lien vers l’app.</li>
    <li><b>ntfy</b> — service de notification utilisé pour prévenir l’éditeur sur son téléphone (demande de devis reçue, paiement échoué, résiliation, commission à verser) : chaque message indique seulement le type d’événement et un lien vers l’espace d’administration, jamais un nom, une adresse email, un contenu de demande ou un montant.</li>
    <li><b>Brave Search</b> — lorsque la recherche de prospects (Discovery) est utilisée en mode réel (non démonstration) : reçoit les termes de recherche que vous avez saisis (secteur d’activité, localisation) — jamais une donnée à caractère personnel identifiée individuellement.</li>
   </ul>
   <h3>Transferts internationaux</h3>
   <p className="muted"><b>Vercel</b> — {TRANSFERS.vercel}</p>
   <p className="muted"><b>Supabase</b> — {TRANSFERS.supabase}</p>
   <p className="muted"><b>Anthropic</b> — {TRANSFERS.anthropic}</p>
   <p className="muted"><b>Brave Search</b> — {TRANSFERS.braveSearch}</p>
   <p className="muted"><b>Stripe</b> — {TRANSFERS.stripe}</p>
   <p>Aucune donnée n’est vendue à un tiers. Aucun outil publicitaire, aucun revendeur de données, aucun courtier en données n’est utilisé.</p>
  </section>

  <section>
   <h2>7. Cookies et traceurs</h2>
   <p>ProspectOS n’utilise aucun cookie ou traceur de mesure d’audience, publicitaire ou marketing. Le seul mécanisme de stockage navigateur utilisé pour l’espace connecté est celui, strictement nécessaire, de la bibliothèque d’authentification Supabase, qui conserve votre session (jeton de connexion) dans le stockage local de votre navigateur afin de vous maintenir connecté — jamais transmis à un tiers, jamais utilisé à des fins de suivi ou de profilage.</p>
   <p>Lien d’un partenaire (<code>?ref=</code>) : le code du partenaire est gardé dans le stockage de session de l’onglet, jusqu’à sa fermeture, pour pré-remplir le champ « Code partenaire » de l’inscription. Ce n’est pas un cookie ; il n’est transmis qu’avec votre inscription, si le code figure encore dans le champ (section 13).</p>
   <p>Application installée : votre navigateur garde, dans le stockage local, un identifiant tiré au hasard pour cet appareil, le nombre d’affichages de l’invitation à installer et leur date (au plus 3, espacés d’au moins 7 jours), et si l’app est installée ; et, dans le cache du navigateur, les pages publiques et la coquille de l’application pour s’ouvrir sans réseau. Aucune réponse contenant vos données (prospects, livraisons, compte) n’est mise en cache. Ces éléments servent seulement à limiter l’invitation et à faire fonctionner l’app installée ; ils ne servent ni au suivi entre sites ni à la publicité.</p>
   <p>Sur les pages de créations d’entreprises, nous comptons les visites, les clics vers la carte et les essais commencés ensuite, par département et par jour. Les clics d’un client déjà connecté sont comptés à part. Pour ces comptes, votre adresse IP sert seulement à éviter les abus, sous une forme codée, effacée au plus tard la nuit suivante.</p>
   <p>Le mode « démo » (sans compte) conserve les projets et prospects de démonstration que vous créez localement sur votre appareil, pour la durée de votre visite — jamais transmis à un serveur.</p>
   <p>Ces mécanismes étant strictement nécessaires au fonctionnement du service demandé par l’utilisateur, ils ne requièrent pas de recueil de consentement préalable au sens de l’article 82 de la loi Informatique et Libertés. Aucune bannière de consentement n’est donc affichée.</p>
  </section>

  <section>
   <h2>8. Durées de conservation</h2>
   <ul>
    <li><b>Compte et données d’organisation</b> : conservées tant que le compte est actif, puis selon les modalités décrites en section 9 en cas de suppression.</li>
    <li><b>Coordonnées de personnes enregistrées sur une fiche prospect</b> (contacts et canaux : nom, fonction, adresse e-mail, téléphone, profils) : supprimées automatiquement lorsque la fiche n’a connu aucune activité pendant 3 ans. La fiche de l’entreprise, son site web et ses preuves sont conservés.</li>
    <li><b>Signaux détectés</b> : un signal non examiné est supprimé après 60 jours, un signal écarté 30 jours après son rejet ; un signal confirmé est conservé avec la fiche.</li>
    <li><b>Annonces officielles collectées</b> (BODACC, personnes morales uniquement) : supprimées au bout de 13 mois, sauf celles citées par une liste livrée, conservées avec cette liste pendant 3 ans.</li>
    <li><b>Accès (essai et abonnement)</b> : les dates de début et de fin d’accès sont conservées comme historique de compte. Les données d’abonnement sont conservées, y compris après suppression du compte, pour rattacher les factures émises par le prestataire de paiement.</li>
    <li><b>Journal d’usage et de facturation (api_usage_events)</b> : conservé de façon permanente et immuable par construction technique (aucune mise à jour ni suppression n’est possible sur cette table), à des fins de facturation, d’audit et de preuve de coût. Ce journal ne contient pas de contenu de conversation IA ni de donnée de prospect.</li>
    <li><b>Demandes « 3 prospects de votre zone », demandes de devis de veille et page « On s’est rencontrés »</b> : supprimées automatiquement de la base de données 12 mois après leur envoi ; les emails échangés à leur sujet sont supprimés de la messagerie au plus tard 12 mois après le dernier échange.</li>
    <li><b>Notifications de l’application</b> : l’abonnement d’un appareil est conservé jusqu’à ce que vous les coupiez sur cet appareil, que le service de notification indique qu’il n’existe plus, ou que vous supprimiez votre compte ; vos choix par type et votre refus de l’invitation, tant que votre compte existe.</li>
    <li><b>Récap du matin</b> : votre choix et ses dates sont conservés tant que votre compte existe, et supprimés avec lui.</li>
    <li><b>Références d’audit</b> (auteur d’une preuve vérifiée, actions historisées) : conservées même après le départ d’un membre, afin de préserver l’intégrité et la traçabilité des preuves partagées au sein d’une organisation — voir section 9.</li>
   </ul>
  </section>

  <section>
   <h2>9. Suppression de compte et anonymisation</h2>
   <p>ProspectOS propose une suppression de compte en libre-service, immédiate et sans avoir à contacter qui que ce soit :</p>
   <ul>
    <li>Vos informations d’authentification personnelles (email, mot de passe) sont anonymisées de façon permanente ; vous ne pouvez plus jamais vous reconnecter avec cette identité.</li>
    <li>Votre appartenance à votre ou vos organisations (memberships) est retirée.</li>
    <li>Les données appartenant à votre organisation et partagées avec d’autres membres (projets, prospects, preuves, historique) ne sont <b>pas</b> supprimées : ProspectOS ne peut pas décider unilatéralement qu’une donnée partagée entre plusieurs personnes appartient à vous seul.</li>
    <li>Certaines références techniques d’attribution (l’identifiant de la personne ayant vérifié une preuve, l’auteur d’une action historisée) sont conservées pour préserver l’intégrité et l’historique des preuves d’une organisation — elles ne sont jamais physiquement supprimées dans ce mécanisme, seule votre identité de connexion l’est.</li>
    <li>Si vous êtes le dernier propriétaire d’une organisation encore active (avec d’autres membres ou des données), la suppression est bloquée tant que vous n’avez pas transféré la propriété ou traité la situation de l’organisation.</li>
   </ul>
   <p>Cette suppression ne constitue jamais une effacement physique intégral de toutes les données historiques : elle ne doit pas être présentée ou comprise comme telle.</p>
  </section>

  <section>
   <h2>10. Export de vos données</h2>
   <p>Depuis votre espace Compte, vous pouvez à tout moment obtenir une archive de vos données (email, organisations, projets, ICP, prospects, preuves, canaux, messages préparés, historique), limitée aux données que votre compte peut légitimement consulter aujourd’hui. Aucun mot de passe, jeton d’authentification ni clé technique n’est jamais inclus dans cet export.</p>
  </section>

  <section>
   <h2>11. Sécurité</h2>
   <ul>
    <li>Isolation stricte entre organisations (multi-tenant) appliquée au niveau de la base de données (Row Level Security PostgreSQL), pas seulement dans l’interface.</li>
    <li>Chiffrement AES-256-GCM des clés d’API personnelles (BYOK) ; la clé de chiffrement n’est jamais accessible côté navigateur.</li>
    <li>Aucun rôle d’accès privilégié à la base de données (service role) n’est jamais exposé au navigateur.</li>
    <li>Communications chiffrées (HTTPS/TLS) via l’infrastructure de nos hébergeurs.</li>
   </ul>
   <p>Aucun système n’est totalement exempt de risque ; cette politique décrit les mesures en place, sans garantir une sécurité absolue.</p>
  </section>

  <section>
   <h2>12. Vos droits</h2>
   <p>Conformément au RGPD et à la loi Informatique et Libertés, vous disposez d’un droit d’accès, de rectification, d’effacement, de limitation, d’opposition et de portabilité sur vos données à caractère personnel.</p>
   <ul>
    <li>Les droits d’<b>accès</b> et de <b>portabilité</b> sur vos propres données de compte et d’organisation peuvent être exercés directement via l’export en libre-service (section 10).</li>
    <li>Le droit d’<b>effacement</b> de votre compte peut être exercé directement via la suppression en libre-service (section 9), dans les limites qui y sont décrites.</li>
    <li>Pour toute autre demande (rectification, limitation, opposition, ou une question sur une donnée de prospect vous concernant que vous estimez inexacte), contactez : {EDITOR.legalEmail} · {EDITOR.phone}.</li>
   </ul>
   <p>Vous disposez également du droit d’introduire une réclamation auprès de la Commission Nationale de l’Informatique et des Libertés (CNIL) — <a href="https://www.cnil.fr" target="_blank" rel="noreferrer">www.cnil.fr</a>.</p>
  </section>

  <section>
   <h2>13. Programme partenaires</h2>
   <h3>13.1 Candidats et partenaires</h3>
   <ul>
    <li><b>Données</b> : nom, entreprise, SIRET, adresse e-mail, message de candidature et, pour les partenaires retenus, coordonnées de versement.</li>
    <li><b>Finalités</b> : examen de la candidature, gestion du programme (code et lien personnels, espace partenaire, relevés mensuels) et versement des commissions.</li>
    <li><b>Bases légales</b> : exécution du contrat (les conditions du programme partenaires) et respect des obligations comptables.</li>
    <li><b>Conservation</b> : pendant toute la durée du partenariat, puis pendant les délais comptables légaux. Une candidature qui n’est pas retenue est supprimée automatiquement au plus tard 6 mois après son envoi.</li>
   </ul>
   <h3>13.2 Clients inscrits avec un code partenaire</h3>
   <ul>
    <li>Le code partenaire utilisé à l’inscription (saisi, ou venu du lien d’un partenaire) est enregistré sur votre compte, uniquement pour calculer la commission du partenaire.</li>
    <li>Aucun cookie de suivi n’est utilisé (voir section 7).</li>
    <li><b>Programme partenaires.</b> Si vous vous inscrivez avec le lien ou le code d’un partenaire de ProspectOS, ou si ce partenaire vous a présenté à ProspectOS, il voit, pour le calcul de sa commission : le nom de votre organisation, votre date d’inscription, votre statut (essai, abonné, résilié), votre offre et les montants que vous avez payés. Il ne voit jamais le nom d’une personne, sauf si vous l’avez utilisé comme nom d’organisation, ni votre e-mail, votre téléphone ou vos données de prospection. Ces informations lui restent accessibles pendant la période de commission de 12 mois. Les relevés de commission sont conservés aussi longtemps que l’exigent nos obligations comptables.</li>
   </ul>
  </section>

  <section>
   <h2>14. Contact</h2>
   <p>Pour toute question relative à cette politique de confidentialité : {EDITOR.legalEmail} · {EDITOR.phone}.</p>
  </section>

 </LegalPage>;
}
