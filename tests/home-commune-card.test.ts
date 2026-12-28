// The white card of a commune on the homepage map (owner request, 28 Dec. 2026): the sentence says who it is about, a commune with
// few notices also shows its department, a kind without a notice is grey and last, never hidden.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {HOME_TRADES} from '../src/ui/v2/home/trades.ts';
import {CARD_WHY,CARD_WHY_EN,cardWhy,wholeDepartment} from '../src/ui/v2/home/card-why.ts';
import {MAP_REGIONS} from '../src/home/map-regions.ts';
const map=readFileSync(new URL('../src/ui/v2/home/NoticesMap.tsx',import.meta.url),'utf8');
const css=readFileSync(new URL('../src/ui/v2/home/home.css',import.meta.url),'utf8');

test('every trade and event: a whole sentence that names the company, its event and « souvent »',()=>{
 const who=[/^Une entreprise qui vient de reprendre un fonds de commerce /,/^Une entreprise qui vient d’être créée /,/^Une entreprise qui vient de transférer son siège /];
 const en=[/^A company that has just taken over a business often /,/^A company that has just been set up often /,/^A company that has just moved its head office often /];
 assert.deepEqual(Object.keys(CARD_WHY),HOME_TRADES.map(t=>t.key));
 for(const t of HOME_TRADES)for(const k of [0,1,2] as const){
  const fr=cardWhy(t.key,k,'fr'),e=cardWhy(t.key,k,'en');
  // Same events as the table: a trade that does not use an event says nothing about it.
  assert.equal(fr===null,t.why[k]===null,`${t.key} ${k}`);assert.equal(e===null,t.why[k]===null);if(!fr||!e)continue;
  assert.match(fr,who[k]!);assert.equal((fr.match(/souvent/g)??[]).length,1,fr);assert.match(fr,/[^.]\.$/);assert.doesNotMatch(fr,/\bElle\b|\bUn repreneur\b/,fr);
  assert.match(e,en[k]!);assert.equal(e,CARD_WHY_EN[k]);
  // The same need as the table: what the card says after « souvent » uses the table's words (first five letters), but for a few verbs.
  const stems=(s:string)=>(s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().match(/[a-z]{5,}/g)??[]).map(w=>w.slice(0,4)).filter(w=>w!=='souv');
  const table=new Set(stems(t.why[k]!)),card=stems(CARD_WHY[t.key]![k]!),known=card.filter(w=>table.has(w));
  assert.ok(card.length===0||known.length/card.length>=.5,`${t.key} ${k}: « ${fr} » / « ${t.why[k]} »`);
 }
 assert.equal(cardWhy('nettoyage',1,'fr'),'Une entreprise qui vient d’être créée choisit souvent ses premiers prestataires dans les premiers mois.');
 assert.equal(cardWhy('inconnu',1,'fr'),null);
 assert.match(map,/cardWhy\(trade\.key,k,locale\)/);assert.doesNotMatch(map,/whyNow/);
});

test('« Dans toute l’Essonne »: the 96 departments, by hand',()=>{
 const said=MAP_REGIONS.flatMap(r=>r.departments.map(([code,name,inWords])=>[code,wholeDepartment(name,inWords,'fr')] as const));
 assert.equal(said.length,96);
 assert.deepEqual(Object.fromEntries(said),{
  '01':'Dans tout l’Ain','02':'Dans toute l’Aisne','03':'Dans tout l’Allier','04':'Dans toutes les Alpes-de-Haute-Provence','05':'Dans toutes les Hautes-Alpes','06':'Dans toutes les Alpes-Maritimes',
  '07':'Dans toute l’Ardèche','08':'Dans toutes les Ardennes','09':'Dans toute l’Ariège','10':'Dans toute l’Aube','11':'Dans toute l’Aude','12':'Dans tout l’Aveyron','13':'Dans toutes les Bouches-du-Rhône',
  '14':'Dans tout le Calvados','15':'Dans tout le Cantal','16':'Dans toute la Charente','17':'Dans toute la Charente-Maritime','18':'Dans tout le Cher','19':'Dans toute la Corrèze','2A':'Dans toute la Corse-du-Sud','2B':'Dans toute la Haute-Corse',
  '21':'Dans toute la Côte-d’Or','22':'Dans toutes les Côtes-d’Armor','23':'Dans toute la Creuse','24':'Dans toute la Dordogne','25':'Dans tout le Doubs','26':'Dans toute la Drôme','27':'Dans toute l’Eure','28':'Dans tout l’Eure-et-Loir',
  '29':'Dans tout le Finistère','30':'Dans tout le Gard','31':'Dans toute la Haute-Garonne','32':'Dans tout le Gers','33':'Dans toute la Gironde','34':'Dans tout l’Hérault','35':'Dans toute l’Ille-et-Vilaine','36':'Dans toute l’Indre',
  '37':'Dans toute l’Indre-et-Loire','38':'Dans toute l’Isère','39':'Dans tout le Jura','40':'Dans toutes les Landes','41':'Dans tout le Loir-et-Cher','42':'Dans toute la Loire','43':'Dans toute la Haute-Loire','44':'Dans toute la Loire-Atlantique',
  '45':'Dans tout le Loiret','46':'Dans tout le Lot','47':'Dans tout le Lot-et-Garonne','48':'Dans toute la Lozère','49':'Dans tout le Maine-et-Loire','50':'Dans toute la Manche','51':'Dans toute la Marne','52':'Dans toute la Haute-Marne',
  '53':'Dans toute la Mayenne','54':'Dans toute la Meurthe-et-Moselle','55':'Dans toute la Meuse','56':'Dans tout le Morbihan','57':'Dans toute la Moselle','58':'Dans toute la Nièvre','59':'Dans tout le Nord','60':'Dans toute l’Oise',
  '61':'Dans toute l’Orne','62':'Dans tout le Pas-de-Calais','63':'Dans tout le Puy-de-Dôme','64':'Dans toutes les Pyrénées-Atlantiques','65':'Dans toutes les Hautes-Pyrénées','66':'Dans toutes les Pyrénées-Orientales','67':'Dans tout le Bas-Rhin',
  '68':'Dans tout le Haut-Rhin','69':'Dans tout le Rhône','70':'Dans toute la Haute-Saône','71':'Dans toute la Saône-et-Loire','72':'Dans toute la Sarthe','73':'Dans toute la Savoie','74':'Dans toute la Haute-Savoie','75':null,
  '76':'Dans toute la Seine-Maritime','77':'Dans toute la Seine-et-Marne','78':'Dans toutes les Yvelines','79':'Dans toutes les Deux-Sèvres','80':'Dans toute la Somme','81':'Dans tout le Tarn','82':'Dans tout le Tarn-et-Garonne','83':'Dans tout le Var',
  '84':'Dans tout le Vaucluse','85':'Dans toute la Vendée','86':'Dans toute la Vienne','87':'Dans toute la Haute-Vienne','88':'Dans toutes les Vosges','89':'Dans toute l’Yonne','90':'Dans tout le Territoire de Belfort','91':'Dans toute l’Essonne',
  '92':'Dans tous les Hauts-de-Seine','93':'Dans toute la Seine-Saint-Denis','94':'Dans tout le Val-de-Marne','95':'Dans tout le Val-d’Oise'});
 assert.equal(wholeDepartment('Essonne','dans l’Essonne','en'),'In the whole of Essonne');assert.equal(wholeDepartment('Paris','à Paris','en'),null);
});

test('few notices: one line with the department, from the figures already loaded, that shows it on the map',()=>{
 assert.match(map,/<SHOWCASE_MIN;/,'the number under which the card never opens on a commune by itself');
 assert.match(map,/zoneCounts\(data,dep,from,to\)/,'same days as the card');
 assert.match(map,/const showDepartment=\(\)=>\{if\(zone===dep\)map\.current\?\.setZone\(dep\);else onZone\(dep\);view\.current\?\.scrollIntoView/,'also when the department is already chosen');
 // That line makes the card taller, so the map smaller: brought closer by the visitor, it stays where it was.
 const canvas=readFileSync(new URL('../src/ui/v2/home/map-canvas.ts',import.meta.url),'utf8');
 assert.match(canvas,/still=!old\|\|\(at\.k===old\.k&&at\.x===old\.x&&at\.y===old\.y\)/);assert.match(canvas,/if\(still\)\{[^}]*this\.v=\{\.\.\.this\.rest\(\)\}\}else\{this\.v=moved\(this\.v\)/);
 assert.match(map,/<button type="button" className="pos-home__textlink" onClick=\{showDepartment\}/);
 assert.equal((map.match(/fetch\(/g)??[]).length,1,'no new request: the outlines only, as before');
 const home=readFileSync(new URL('../src/ui/v2/home/HomeV2.tsx',import.meta.url),'utf8');assert.match(home,/onZone=\{z=>choosePlace\(\{region,zone:z\}\)\}/);
});

test('a kind without a notice: grey, under the others, never hidden',()=>{
 assert.match(map,/sort\(\(a,b\)=>Number\(!still\[a\]\)-Number\(!still\[b\]\)\)/);assert.match(map,/<dl>\{order\.map\(k=><div key=\{k\} className=\{still!\[k\]\?undefined:'pos-home__zero'\}>/);
 assert.match(css,/\.pos-home__zero,[^{]*\.pos-home__zero dd\{color:var\(--pos-text-2\)/);assert.doesNotMatch(css,/\.pos-home__zero[^}]*(display:none|opacity|visibility)/);
});
