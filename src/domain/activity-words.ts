// The most frequent activities in everyday words (owner request, 27 Dec. 2026): « Restaurant » instead of « Restauration
// traditionnelle », « Garage » instead of « Entretien et réparation de véhicules automobiles légers ». The ONE table: any list that
// shows an activity in short reads it here. The codes come from the companies of the last 30 days (Dec. 2026), the most frequent
// first. A code is here only when the word is sure for every company that carries it; any other keeps its official INSEE label
// (src/domain/naf-labels.ts), which the record always shows.
// tests/activity-words.test.ts: every code exists, the word is short, and no word says more than the official label.
import {nafLabel} from './naf-labels.ts';

export const ACTIVITY_WORDS:Readonly<Record<string,string>>=Object.freeze({
 // Restaurants, bars, hotels.
 '56.10A':'Restaurant','56.10C':'Restauration rapide','56.21Z':'Traiteur','56.30Z':'Bar ou café',
 '55.10Z':'Hôtel','55.20Z':'Hébergement touristique','55.30Z':'Camping',
 // Shops.
 '10.71C':'Boulangerie',
 '47.11B':'Épicerie','47.11C':'Supérette','47.11D':'Supermarché','47.11F':'Hypermarché',
 '47.21Z':'Primeur','47.22Z':'Boucherie','47.23Z':'Poissonnerie','47.25Z':'Magasin de boissons','47.26Z':'Bureau de tabac',
 '47.41Z':'Magasin d’informatique','47.42Z':'Magasin de téléphonie','47.54Z':'Magasin d’électroménager','47.59A':'Magasin de meubles',
 '47.61Z':'Librairie','47.62Z':'Presse et papeterie','47.64Z':'Magasin de sport','47.65Z':'Magasin de jouets',
 '47.71Z':'Magasin de vêtements','47.72A':'Magasin de chaussures','47.73Z':'Pharmacie','47.74Z':'Magasin de matériel médical',
 '47.75Z':'Parfumerie','47.76Z':'Fleuriste, jardinerie ou animalerie','47.77Z':'Bijouterie','47.78A':'Opticien',
 '47.91A':'Vente à distance','47.91B':'Vente à distance',
 // Cars, transport, storage.
 '45.11Z':'Vente de voitures','45.20A':'Garage','45.20B':'Garage','45.32Z':'Magasin de pièces auto',
 '49.32Z':'Taxi ou VTC','49.41A':'Transport de marchandises','49.41B':'Transport de marchandises','52.10B':'Entreposage',
 '71.20A':'Contrôle technique auto','77.11A':'Location de voitures',
 // Building trades.
 '41.10A':'Promoteur immobilier','41.20A':'Constructeur de maisons','41.20B':'Construction de bâtiments',
 '43.12A':'Terrassement','43.21A':'Électricien','43.22A':'Plombier','43.22B':'Chauffage et climatisation','43.29A':'Isolation',
 '43.31Z':'Plâtrier','43.32A':'Menuisier','43.32B':'Menuiserie métallique et serrurerie','43.33Z':'Pose de sols et de carrelage',
 '43.34Z':'Peinture et vitrerie','43.91A':'Charpentier','43.91B':'Couvreur','43.99C':'Maçonnerie','81.30Z':'Paysagiste',
 // Wholesale.
 '46.34Z':'Grossiste en boissons','46.39B':'Grossiste alimentaire','46.69B':'Grossiste en équipements industriels','46.90Z':'Grossiste',
 // Property and finance.
 '64.20Z':'Holding','66.22Z':'Agent ou courtier d’assurances','68.10Z':'Marchand de biens','68.20B':'Location immobilière',
 '68.31Z':'Agence immobilière','68.32A':'Gestion d’immeubles',
 // Services to companies.
 '58.29C':'Éditeur de logiciels','59.11A':'Production audiovisuelle','59.11B':'Production audiovisuelle',
 '62.01Z':'Développement informatique','62.02A':'Conseil en informatique','69.20Z':'Cabinet comptable',
 '70.21Z':'Conseil en communication','70.22Z':'Conseil aux entreprises','71.11Z':'Architecte','71.12B':'Bureau d’études',
 '73.11Z':'Agence de publicité','74.10Z':'Design','74.20Z':'Photographie','77.39Z':'Location de matériel',
 '78.20Z':'Agence d’intérim','79.11Z':'Agence de voyages','80.10Z':'Sécurité privée','81.21Z':'Nettoyage',
 '82.11Z':'Services administratifs','82.30Z':'Organisation de salons et de congrès',
 // Training, health, personal services.
 '85.51Z':'Cours de sport et de loisirs','85.53Z':'École de conduite','85.59A':'Organisme de formation',
 '86.21Z':'Médecin généraliste','86.23Z':'Dentiste','93.12Z':'Club de sport','93.13Z':'Salle de sport',
 '96.01B':'Pressing ou laverie','96.02A':'Coiffeur','96.03Z':'Pompes funèbres',
 // Farming.
 '01.21Z':'Viticulteur','01.42Z':'Élevage de bovins','01.61Z':'Travaux agricoles','02.40Z':'Travaux forestiers',
});
// In everyday words when the table is sure, else the official label; null for an unknown code.
export const activityWord=(code:string|null|undefined):string|null=>code&&Object.hasOwn(ACTIVITY_WORDS,code)?ACTIVITY_WORDS[code]!:nafLabel(code);
