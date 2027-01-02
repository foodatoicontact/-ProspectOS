// The regions of the homepage map (owner decision, 26 Dec. 2026: « choix de la région sur la carte, « Bientôt » pour les
// autres »). A region open to sale (src/domain/sale-regions.ts, never copied here) can be chosen and has its map; every other
// one says « Bientôt » and leads to the request form. Opening a region changes nothing here: its outlines and its recorded
// figures are already in the repository (scripts/build-home-map.ts), and a test fails if one is missing.
// Names and « in » as on the public pages (src/domain/company-creations.ts, compared by tests/home-map-regions.test.ts); this
// file stays small because the homepage loads it. Overseas departments are not collected yet: not listed.
import {SALE_OPEN_REGIONS,SALE_QUOTE_REGIONS} from '../domain/sale-regions.ts';

// departments: [code, name, « in » it].
export type MapRegion={slug:string;name:string;in:string;all:string;outlines:string;departments:readonly (readonly [string,string,string])[]};
export const MAP_REGIONS:readonly MapRegion[]=[
 {slug:'auvergne-rhone-alpes',name:'Auvergne-Rhône-Alpes',in:'en Auvergne-Rhône-Alpes',all:'Toute l’Auvergne-Rhône-Alpes',outlines:'/geo/communes-auvergne-rhone-alpes.json',departments:[
  ['01','Ain','dans l’Ain'],['03','Allier','dans l’Allier'],['07','Ardèche','en Ardèche'],['15','Cantal','dans le Cantal'],
  ['26','Drôme','dans la Drôme'],['38','Isère','en Isère'],['42','Loire','dans la Loire'],['43','Haute-Loire','en Haute-Loire'],
  ['63','Puy-de-Dôme','dans le Puy-de-Dôme'],['69','Rhône','dans le Rhône'],['73','Savoie','en Savoie'],['74','Haute-Savoie','en Haute-Savoie']]},
 {slug:'bourgogne-franche-comte',name:'Bourgogne-Franche-Comté',in:'en Bourgogne-Franche-Comté',all:'Toute la Bourgogne-Franche-Comté',outlines:'/geo/communes-bourgogne-franche-comte.json',departments:[
  ['21','Côte-d’Or','en Côte-d’Or'],['25','Doubs','dans le Doubs'],['39','Jura','dans le Jura'],['58','Nièvre','dans la Nièvre'],
  ['70','Haute-Saône','en Haute-Saône'],['71','Saône-et-Loire','en Saône-et-Loire'],['89','Yonne','dans l’Yonne'],
  ['90','Territoire de Belfort','dans le Territoire de Belfort']]},
 {slug:'bretagne',name:'Bretagne',in:'en Bretagne',all:'Toute la Bretagne',outlines:'/geo/communes-bretagne.json',departments:[
  ['22','Côtes-d’Armor','dans les Côtes-d’Armor'],['29','Finistère','dans le Finistère'],['35','Ille-et-Vilaine','en Ille-et-Vilaine'],
  ['56','Morbihan','dans le Morbihan']]},
 {slug:'centre-val-de-loire',name:'Centre-Val de Loire',in:'en Centre-Val de Loire',all:'Tout le Centre-Val de Loire',outlines:'/geo/communes-centre-val-de-loire.json',departments:[
  ['18','Cher','dans le Cher'],['28','Eure-et-Loir','en Eure-et-Loir'],['36','Indre','dans l’Indre'],['37','Indre-et-Loire','en Indre-et-Loire'],
  ['41','Loir-et-Cher','en Loir-et-Cher'],['45','Loiret','dans le Loiret']]},
 {slug:'corse',name:'Corse',in:'en Corse',all:'Toute la Corse',outlines:'/geo/communes-corse.json',departments:[
  ['2A','Corse-du-Sud','en Corse-du-Sud'],['2B','Haute-Corse','en Haute-Corse']]},
 {slug:'grand-est',name:'Grand Est',in:'dans le Grand Est',all:'Tout le Grand Est',outlines:'/geo/communes-grand-est.json',departments:[
  ['08','Ardennes','dans les Ardennes'],['10','Aube','dans l’Aube'],['51','Marne','dans la Marne'],['52','Haute-Marne','en Haute-Marne'],
  ['54','Meurthe-et-Moselle','en Meurthe-et-Moselle'],['55','Meuse','dans la Meuse'],['57','Moselle','en Moselle'],
  ['67','Bas-Rhin','dans le Bas-Rhin'],['68','Haut-Rhin','dans le Haut-Rhin'],['88','Vosges','dans les Vosges']]},
 {slug:'hauts-de-france',name:'Hauts-de-France',in:'dans les Hauts-de-France',all:'Tous les Hauts-de-France',outlines:'/geo/communes-hauts-de-france.json',departments:[
  ['02','Aisne','dans l’Aisne'],['59','Nord','dans le Nord'],['60','Oise','dans l’Oise'],['62','Pas-de-Calais','dans le Pas-de-Calais'],
  ['80','Somme','dans la Somme']]},
 {slug:'ile-de-france',name:'Île-de-France',in:'en Île-de-France',all:'Toute l’Île-de-France',outlines:'/geo/communes-idf.json',departments:[
  ['75','Paris','à Paris'],['77','Seine-et-Marne','en Seine-et-Marne'],['78','Yvelines','dans les Yvelines'],['91','Essonne','dans l’Essonne'],
  ['92','Hauts-de-Seine','dans les Hauts-de-Seine'],['93','Seine-Saint-Denis','en Seine-Saint-Denis'],['94','Val-de-Marne','dans le Val-de-Marne'],
  ['95','Val-d’Oise','dans le Val-d’Oise']]},
 {slug:'normandie',name:'Normandie',in:'en Normandie',all:'Toute la Normandie',outlines:'/geo/communes-normandie.json',departments:[
  ['14','Calvados','dans le Calvados'],['27','Eure','dans l’Eure'],['50','Manche','dans la Manche'],['61','Orne','dans l’Orne'],
  ['76','Seine-Maritime','en Seine-Maritime']]},
 {slug:'nouvelle-aquitaine',name:'Nouvelle-Aquitaine',in:'en Nouvelle-Aquitaine',all:'Toute la Nouvelle-Aquitaine',outlines:'/geo/communes-nouvelle-aquitaine.json',departments:[
  ['16','Charente','en Charente'],['17','Charente-Maritime','en Charente-Maritime'],['19','Corrèze','en Corrèze'],['23','Creuse','dans la Creuse'],
  ['24','Dordogne','en Dordogne'],['33','Gironde','en Gironde'],['40','Landes','dans les Landes'],['47','Lot-et-Garonne','en Lot-et-Garonne'],
  ['64','Pyrénées-Atlantiques','dans les Pyrénées-Atlantiques'],['79','Deux-Sèvres','dans les Deux-Sèvres'],['86','Vienne','dans la Vienne'],
  ['87','Haute-Vienne','en Haute-Vienne']]},
 {slug:'occitanie',name:'Occitanie',in:'en Occitanie',all:'Toute l’Occitanie',outlines:'/geo/communes-occitanie.json',departments:[
  ['09','Ariège','en Ariège'],['11','Aude','dans l’Aude'],['12','Aveyron','en Aveyron'],['30','Gard','dans le Gard'],
  ['31','Haute-Garonne','en Haute-Garonne'],['32','Gers','dans le Gers'],['34','Hérault','dans l’Hérault'],['46','Lot','dans le Lot'],
  ['48','Lozère','en Lozère'],['65','Hautes-Pyrénées','dans les Hautes-Pyrénées'],['66','Pyrénées-Orientales','dans les Pyrénées-Orientales'],
  ['81','Tarn','dans le Tarn'],['82','Tarn-et-Garonne','dans le Tarn-et-Garonne']]},
 {slug:'pays-de-la-loire',name:'Pays de la Loire',in:'dans les Pays de la Loire',all:'Tous les Pays de la Loire',outlines:'/geo/communes-pays-de-la-loire.json',departments:[
  ['44','Loire-Atlantique','en Loire-Atlantique'],['49','Maine-et-Loire','en Maine-et-Loire'],['53','Mayenne','en Mayenne'],
  ['72','Sarthe','dans la Sarthe'],['85','Vendée','en Vendée']]},
 {slug:'provence-alpes-cote-d-azur',name:'Provence-Alpes-Côte d’Azur',in:'en Provence-Alpes-Côte d’Azur',all:'Toute la Provence-Alpes-Côte d’Azur',outlines:'/geo/communes-provence-alpes-cote-d-azur.json',departments:[
  ['04','Alpes-de-Haute-Provence','dans les Alpes-de-Haute-Provence'],['05','Hautes-Alpes','dans les Hautes-Alpes'],
  ['06','Alpes-Maritimes','dans les Alpes-Maritimes'],['13','Bouches-du-Rhône','dans les Bouches-du-Rhône'],['83','Var','dans le Var'],
  ['84','Vaucluse','dans le Vaucluse']]},
];
export const HOME_REGION:MapRegion=MAP_REGIONS.find(r=>r.slug==='ile-de-france')!;
export const regionOpen=(r:MapRegion)=>SALE_OPEN_REGIONS.includes(r.name);
export const mapRegionOnQuote=(r:MapRegion)=>SALE_QUOTE_REGIONS.includes(r.name);
export const mapRegion=(slug:string)=>MAP_REGIONS.find(r=>r.slug===slug)??null;
// The figures of a region: only for those that can be chosen, from a closed list.
export const openMapRegion=(slug:string)=>{const r=mapRegion(slug);return r&&regionOpen(r)?r:null};
