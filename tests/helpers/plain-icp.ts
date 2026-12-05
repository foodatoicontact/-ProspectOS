// Owner decision (5 Dec. 2026, PR D1): « ICP » is no longer shown anywhere in the interface. The tests that compare today's
// output with a recorded main (2f4dfa3) reword main's sentences with exactly the replacements this decision made in the
// engine (src/nba/engine.ts, src/nba/today.ts, the evidence route) — nothing else may differ.
export const ICP_REWORDING:[string,string][]=[
 ['Couverture ICP par des preuves vérifiées','Couverture de vos critères par des preuves vérifiées'],['Couverture ICP','Couverture de vos critères'],
 ['la zone de l’ICP','la zone de votre cible'],['une partie de l’ICP reste','une partie de vos critères reste'],['part de l’ICP couverte','part de vos critères couverte'],
 ['% de l’ICP','% de vos critères'],['L’adéquation à l’ICP','L’adéquation à votre cible'],['l’adéquation à l’ICP','l’adéquation à votre cible'],
 ['Adéquation à l’ICP','Adéquation à votre cible'],['correspond à l’ICP','correspond à votre cible'],['pour cet ICP','pour votre cible'],
 ['l’ICP ne définit pas','votre cible ne définit pas'],['Aucun critère ICP','Aucun critère de votre cible'],['Critères ICP','Critères de votre cible'],
 ['critères ICP','critères de votre cible'],['Critère hors ICP','Critère absent de votre cible'],
];
export function reworded<T>(v:T):T{
 if(typeof v==='string'){let s:string=v;for(const [a,b] of ICP_REWORDING)s=s.split(a).join(b);return s as T}
 if(Array.isArray(v))return v.map(reworded) as T;
 if(v&&typeof v==='object')return Object.fromEntries(Object.entries(v).map(([k,x])=>[k,reworded(x)])) as T;
 return v;
}
