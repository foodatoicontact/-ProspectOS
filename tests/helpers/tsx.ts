// Renders the real React screens in the unit tests: .tsx files are transpiled by the project's own TypeScript, style
// sheets are empty modules. Import this file BEFORE a dynamic import of a component.
import {registerHooks} from 'node:module';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import ts from 'typescript';
registerHooks({
 // « ../i18n » (a folder) and « ../nba/registry » (no extension) are resolved as Next.js does.
 resolve(specifier,context,next){
  try{return next(specifier,context)}catch(e){
   const code=(e as {code?:string}).code;
   const tries=code==='ERR_UNSUPPORTED_DIR_IMPORT'?['/index.ts','/index.tsx']:code==='ERR_MODULE_NOT_FOUND'&&/^\.\.?\//.test(specifier)?['.ts','.tsx','/index.ts']:[];
   for(const end of tries)try{return next(specifier+end,context)}catch{/* the next one */}
   throw e;
  }
 },
 load(url,context,next){
  const path=url.split('?')[0]!;
  if(path.endsWith('.css'))return {format:'module',source:'',shortCircuit:true};
  if(!path.endsWith('.tsx'))return next(url,context);
  const {outputText}=ts.transpileModule(readFileSync(fileURLToPath(path),'utf8'),{fileName:path,compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022,
   jsx:ts.JsxEmit.ReactJSX,verbatimModuleSyntax:false,isolatedModules:true}});
  return {format:'module',source:outputText,shortCircuit:true};
 },
});
