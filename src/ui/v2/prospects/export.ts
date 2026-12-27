// « Exporter en CSV » of the v2 list: the columns of the legacy export, without the companies that refused prospecting
// (owner request, 25 Dec. 2026). Built in the browser from what the screen already holds; nothing is sent.
import {csv,scoreProspect,type Criterion,type Prospect} from '../../../domain/core.ts';
import {prospectsCsv} from './model.ts';
import type {Locale} from '../../../i18n/locale.ts';
export function saveProspectsCsv(all:readonly Prospect[],criteria:Criterion[],locale:Locale,projectName:string|undefined){
 const url=URL.createObjectURL(new Blob([prospectsCsv(all,criteria,locale,scoreProspect,csv)],{type:'text/csv;charset=utf-8'}));
 const a=document.createElement('a');a.href=url;
 a.download=`prospectos-${(projectName||'export').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')||'export'}.csv`;a.click();URL.revokeObjectURL(url);
}
