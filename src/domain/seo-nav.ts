// The footer links of the public pages: slug and label only. The footer is also drawn in the browser (homepage), which must
// not download the full text of every page (seo-content.ts) to show twelve links. tests/browser-weight.test.ts keeps this
// list identical to seoPages, order included.
export const SEO_NAV:readonly {slug:string;navLabel:string}[]=[
 {slug:'prospection-b2b',navLabel:'Prospection B2B : la méthode'},
 {slug:'prospection-ia',navLabel:'Prospection B2B assistée par IA'},
 {slug:'lead-scoring',navLabel:'Lead scoring explicable'},
 {slug:'prospection-restaurants',navLabel:'Prospecter des restaurants'},
 {slug:'qualifier-un-prospect-b2b',navLabel:'Qualifier un prospect B2B'},
 {slug:'prioriser-liste-prospects',navLabel:'Prioriser une liste de prospects'},
 {slug:'tarifs',navLabel:'Tarifs et offres'},
 {slug:'logiciel-prospection-b2b',navLabel:'Logiciel de prospection B2B'},
 {slug:'veille-entreprises',navLabel:'Veille entreprises : chaque lundi'},
 {slug:'alerte-bodacc',navLabel:'Alerte BODACC chaque lundi'},
 {slug:'prospection-agences-consultants',navLabel:'Agences, consultants, freelances : trouver des clients'},
 {slug:'a-propos',navLabel:'À propos de ProspectOS'},
];
