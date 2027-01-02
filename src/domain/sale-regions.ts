// The regions open to sale, one list for the whole product (owner decisions of 19-24 Dec. 2026: a region opens only after the
// measured threshold, by a pull request the owner merges). Read by the public pages (src/domain/company-creations.ts), the
// nightly reading (src/collect/config.ts) and the homepage map (src/home/map-regions.ts): never copied.
export const SALE_OPEN_REGIONS:readonly string[]=['Île-de-France','Normandie','Nouvelle-Aquitaine','Bourgogne-Franche-Comté','Auvergne-Rhône-Alpes','Occitanie','Grand Est','Provence-Alpes-Côte d’Azur','Centre-Val de Loire','Bretagne','Pays de la Loire','Hauts-de-France'];
// Read every night, but sold on quote only (owner decision, 2 Jan. 2027: too few companies move there each month for a monthly
// price). Their pages say so: no price, no « bientôt », no trial.
export const SALE_QUOTE_REGIONS:readonly string[]=['Corse'];
export const QUOTE_ASK='Dites-nous qui vous cherchez : vous recevez une réponse avant tout engagement.';
export const QUOTE_LABEL='Demander un devis';
