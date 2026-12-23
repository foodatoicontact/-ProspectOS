// The eight departments of the homepage map: name, and how French says « in » it (same words as the public pages,
// src/domain/company-creations.ts — tests/web-v2-home.test.ts compares them).
import type {Locale} from '../../../i18n/locale.ts';
import type {MapDepartment} from '../../../home/notices-map.ts';
export const HOME_ZONES:readonly {code:MapDepartment;name:string;in:string}[]=[
 {code:'75',name:'Paris',in:'à Paris'},{code:'77',name:'Seine-et-Marne',in:'en Seine-et-Marne'},{code:'78',name:'Yvelines',in:'dans les Yvelines'},{code:'91',name:'Essonne',in:'dans l’Essonne'},
 {code:'92',name:'Hauts-de-Seine',in:'dans les Hauts-de-Seine'},{code:'93',name:'Seine-Saint-Denis',in:'en Seine-Saint-Denis'},{code:'94',name:'Val-de-Marne',in:'dans le Val-de-Marne'},{code:'95',name:'Val-d’Oise',in:'dans le Val-d’Oise'},
];
export const zoneName=(code:string)=>HOME_ZONES.find(z=>z.code===code)?.name??'Île-de-France';
export const inZone=(code:string,locale:Locale)=>locale==='en'?`in ${zoneName(code)}`:HOME_ZONES.find(z=>z.code===code)?.in??'en Île-de-France';
