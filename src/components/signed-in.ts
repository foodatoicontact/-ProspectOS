// Owner request (28 Dec. 2026): « Un clic de client déjà connecté est compté à part. » A session is open on this browser when the sign-in
// kept its entry: only the name of the entry is looked at, never what it holds, and nothing is written.
export function signedIn():boolean{
 try{return Object.keys(window.localStorage).some(k=>/^sb-.+-auth-token$/.test(k))}catch{return false}
}
