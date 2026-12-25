// Renders the real React screens in the unit tests: .tsx files are transpiled by the project's own TypeScript, style
// sheets are empty modules. Import this file BEFORE a dynamic import of a component.
import {registerHooks} from 'node:module';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import ts from 'typescript';
registerHooks({
 load(url,context,next){
  const path=url.split('?')[0]!;
  if(path.endsWith('.css'))return {format:'module',source:'',shortCircuit:true};
  if(!path.endsWith('.tsx'))return next(url,context);
  const {outputText}=ts.transpileModule(readFileSync(fileURLToPath(path),'utf8'),{fileName:path,compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022,
   jsx:ts.JsxEmit.ReactJSX,verbatimModuleSyntax:false,isolatedModules:true}});
  return {format:'module',source:outputText,shortCircuit:true};
 },
});
