// « Que vendez-vous ? » — the words a person or a site uses for each trade of the table (owner decisions of 23 Dec. 2026: free
// trade field, no AI). Two strengths: `sure` names the trade by itself; `maybe` only helps when something else agrees
// (« incendie », « bureaux », « assurance » are said by many businesses). The trade table itself is unchanged: this file only
// adds words. Written without accents nor capitals; a final s or x never matters (src/onboarding/recognise.ts compares words
// without them), so one form is enough: « expert comptable » also reads « experts-comptables ».
export type Words={sure:string[];maybe?:string[];
 // The trade is what is sold TO these customers: one word of each list, wherever they are (« caisse » + « boulangerie »).
 both?:[string[],string[]]};
export const TRADE_WORDS:Readonly<Record<string,Words>>=Object.freeze({
 'securite-incendie':{sure:['extincteur','securite incendie','protection incendie','detection incendie','lutte contre l incendie','desenfumage','robinet d incendie arme','alarme incendie','systeme de securite incendie','sprinkler','colonne seche','materiel incendie','anti incendie'],
  maybe:['incendie','ssi','ria','plan d evacuation','bloc de secours']},
 'agence-web-seo':{sure:['site internet','site web','agence web','agence digitale','agence webmarketing','webdesigner','webmaster','developpeur web','developpement web','referencement naturel','referencement google','creation de site','agence seo','consultant seo','refonte de site','site vitrine','marketing digital','application web'],
  maybe:['seo','referencement','wordpress','webdesign','e commerce','webmarketing','digital','digitale','application mobile','agence de communication','communication digitale']},
 'agence-ia':{sure:['agence ia','intelligence artificielle','ia generative','agent ia','consultant ia','solution ia','automatisation ia','conseil en ia','chatbot','data et ia','machine learning'],
  maybe:['ia','automatisation','transformation digitale','data']},
 'nettoyage':{sure:['nettoyage','entreprise de nettoyage','societe de nettoyage','proprete','menage de bureau','entretien de locaux','entretien des locaux','entretien de bureau','agent de proprete','femme de menage','laveur de vitre','nettoyage de vitre','lavage de vitre','bionettoyage'],
  maybe:['menage','desinfection','entretien']},
 'expert-comptable':{sure:['expert comptable','expertise comptable','cabinet comptable','cabinet d expertise comptable','commissaire aux comptes','commissariat aux comptes','comptable','tenue de comptabilite'],
  maybe:['comptabilite','bilan','fiche de paie','liasse fiscale']},
 'courtage-assurance':{sure:['courtier en assurance','courtier d assurance','courtage en assurance','courtage d assurance','assurance professionnelle','assurance pro','assurance entreprise','assurance des entreprises','rc pro','responsabilite civile professionnelle','cabinet d assurance','assurance decennale'],
  maybe:['courtier','courtage','assurance','assureur','multirisque','decennale','risque']},
 'btp-second-oeuvre':{sure:['plombier','plomberie','chauffagiste','electricien','menuisier','menuiserie','platrier','platrerie','plaquiste','carreleur','macon','maconnerie','couvreur','charpentier','peintre en batiment','peinture en batiment','travaux de renovation','renovation interieure','entreprise du batiment','entreprise de batiment','second oeuvre','artisan du batiment','zinguerie','serrurier','serrurerie','metallerie','vitrier','installation electrique','electricite generale','gros oeuvre','facadier','ravalement','pose de parquet','etancheite de toiture'],
  maybe:['construction','constructeur','construction de maison','constructeur de maison','constructeur de villa','maison individuelle','facade','fenetre','volet','parquet','revetement de sol','etancheite','terrassement','pompe a chaleur','photovoltaique','panneau solaire','renovation','peinture','electricite','carrelage','isolation','chauffage','climatisation','charpente','toiture','batiment','travaux','peintre']},
 'recrutement-interim':{sure:['cabinet de recrutement','agence d interim','interim','travail temporaire','recruteur','chasseur de tete','chasse de tete','agence d emploi','agence de recrutement','conseil en recrutement','executive search'],
  maybe:['recrutement','interimaire','candidat']},
 'immobilier-entreprise':{sure:['immobilier d entreprise','immobilier professionnel','immobilier commercial','locaux commerciaux','location de bureau','bureau a louer','bail commercial','locaux d activite','vente de bureau','location de locaux','location de local commercial'],
  maybe:['bureau','entrepot','immobilier','locaux']},
 'fournisseurs-restauration':{sure:['cuisine professionnelle','materiel de cuisine professionnel','equipement de cuisine','equipement chr','materiel chr','cuisiniste professionnel','equipement de restaurant','equipement pour restaurant','materiel de restaurant','materiel de restauration','equipement de restauration','materiel pour restaurant','caisse enregistreuse','terminal de paiement','vaisselle professionnelle','equipement pour la restauration','grande cuisine'],
  maybe:['chr','materiel de cuisine','art de la table','vaisselle','froid commercial','restauration','ustensile'],
  both:[['equipement','materiel','fourniture','vaisselle','ustensile','mobilier','caisse'],['restaurant','restaurateur','restauration','chr','hotellerie','professionnel de la restauration','metier de bouche']]},
 'fournisseurs-boissons':{sure:['brasserie artisanale','micro brasserie','microbrasserie','brasseur','biere artisanale','grossiste en boisson','distributeur de boisson','distribution de boisson','entrepositaire','fournisseur de boisson','biere locale','biere bio'],
  maybe:['biere','boisson','brasserie','vin','cidre','fut']},
 'integrateur-reseau':{sure:['infogerance','integrateur reseau','integrateur telecom','telephonie d entreprise','telephonie ip','telephonie professionnelle','standard telephonique','infrastructure reseau','reseau informatique','reseau et telecom','prestataire informatique','maintenance informatique','services informatiques','societe informatique','parc informatique','operateur telecom','cablage informatique','voip','informatique et telecom'],
  maybe:['telecom','telephonie','reseau','cybersecurite','securite informatique','informatique','cloud','hebergement','fibre','integrateur','wifi']},
 'controle-reglementaire':{sure:['bureau de controle','verification reglementaire','controle reglementaire','verification periodique','controle technique de construction','controle technique batiment','controle periodique','controle electrique','verification electrique','controle ascenseur','inspection technique','inspection reglementaire'],
  maybe:['inspection','certification','conformite','controle technique','verification','controle']},
 'logiciel-bouche':{sure:['logiciel boulangerie','logiciel boucherie','caisse boulangerie','etiquetage alimentaire','tracabilite alimentaire','logiciel metier de bouche','logiciel commerce de bouche'],
  maybe:['logiciel de caisse','caisse enregistreuse'],
  both:[['logiciel','caisse','etiquetage','balance'],['boulangerie','boulanger','boucherie','boucher','charcuterie','charcutier','traiteur','fromager','poissonnerie','metier de bouche','commerce de bouche','patisserie','primeur']]},
 'production-video':{sure:['production video','production audiovisuelle','videaste','film d entreprise','video d entreprise','motion design','film institutionnel','agence video','societe de production','creation video','realisation video','montage video','captation video','agence audiovisuelle','video corporate'],
  maybe:['video','tournage','audiovisuel','film','drone','realisateur']},
 'formation-cyber':{sure:['formation cybersecurite','formation a la cybersecurite','sensibilisation cybersecurite','sensibilisation a la cybersecurite','sensibilisation au phishing','phishing','hygiene informatique','sensibilisation cyber','simulation de phishing'],
  maybe:['cybersecurite','sensibilisation','cyber'],
  both:[['formation','sensibilisation','sensibiliser','former','e learning'],['cybersecurite','cyber','phishing','securite informatique','cyberattaque','securite numerique']]},
 'protection-sociale':{sure:['mutuelle','mutuelle d entreprise','complementaire sante','prevoyance','protection sociale','assurance sante','sante collective','sante et prevoyance'],
  maybe:['retraite','sante']},
 'travaux-amenagement':{sure:['amenagement de bureau','amenagement d espace','amenagement d espace de travail','amenagement interieur','amenagement de magasin','amenagement de boutique','amenagement de commerce','amenagement de locaux','travaux d amenagement','agencement','agenceur','agencement de magasin','space planning','faux plafond','cloison'],
  maybe:['amenagement','espace de travail','architecture d interieur','bureau']},
 'mobilier-bureau':{sure:['mobilier de bureau','mobilier professionnel','mobilier pro','siege de bureau','fauteuil de bureau','bureau operatif','meuble de bureau','mobilier de bureau reconditionne','chaise de bureau'],
  maybe:['mobilier','reconditionne']},
 'signaletique-enseignes':{sure:['enseigniste','enseigne lumineuse','signaletique','vitrophanie','marquage vehicule','marquage vitrine','marquage de vehicule','panneau publicitaire','covering','lettrage','fabrication d enseigne','pose d enseigne','impression grand format'],
  maybe:['enseigne','totem','adhesif','plv','panneau']},
 'alarme-videoprotection':{sure:['telesurveillance','videosurveillance','videoprotection','camera de surveillance','alarme intrusion','systeme d alarme','alarme anti intrusion','installateur d alarme','controle d acces','installation d alarme','alarme','securite electronique','detection intrusion'],
  maybe:['camera','interphone','domotique','intrusion']},
 'logiciel-gestion-pme':{sure:['logiciel de gestion','erp','logiciel de facturation','logiciel devis facture','devis et facturation','editeur d erp','logiciel de gestion commerciale','logiciel metier','progiciel','logiciel pour artisan','logiciel de devis'],
  maybe:['gestion commerciale','logiciel','crm','facturation','editeur de logiciel','saas']},
 'gestion-patrimoine':{sure:['gestion de patrimoine','conseil en gestion de patrimoine','conseiller en gestion de patrimoine','cgp','conseil patrimonial','gestion privee','gestionnaire de patrimoine','family office','conseiller patrimonial','ingenierie patrimoniale'],
  maybe:['patrimoine','placement','defiscalisation','epargne','investissement','patrimonial','patrimoniale','gestion patrimoniale']},
 'avocat-affaires':{sure:['avocat d affaires','avocat en droit des affaires','droit des affaires','droit des societes','cabinet d avocat d affaires','avocat des entreprises','avocat en droit des societes','avocat fiscaliste','droit commercial'],
  maybe:['avocat','cabinet d avocat','droit fiscal','droit social','contentieux','juridique']},
});
// Words one letter away from ours that mean something else: never corrected into ours.
export const NOT_TYPOS=new Set(['courrier','coureur','cartier','tourneur','placard','batisseur','piscine','peinte','enseignant','enseignement','fourrier','coiffeur','masseur','chauffeur','couturier','formateur','proprietaire']);
