// « Mot de passe oublié » (owner decision, 23 Dec. 2026). The texts are the owner's, word for word; the rules: the same message
// whether or not the address has an account, a link that works once and comes back to prospectos.fr only, requests limited.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PASSWORD_TEXTS,CONFIRM_TEXTS,NO_MAIL_HELP,NEW_PASSWORD_URL,PASSWORD_MIN_LENGTH,looksLikeEmail,tokenFromHash,requestOutcome,linkOutcome,saveOutcome} from '../src/domain/password-reset.ts';
import {RESEND_COOLDOWN_SECONDS} from '../src/domain/auth-ux.ts';
import {sitemapEntries} from '../src/domain/seo.ts';
const read=(p:string)=>readFileSync(new URL(`../${p}`,import.meta.url),'utf8');
const mail=read('docs/auth/mot-de-passe-oublie.html');
const request=read('src/components/ForgotPassword.tsx'),reset=read('src/components/NewPassword.tsx'),page=read('app/page.tsx');

test('texts — the owner’s wording (23 Dec. 2026), screen, errors and e-mail',()=>{
 const t=PASSWORD_TEXTS.fr;
 assert.equal(t.link,'Mot de passe oublié ?');assert.equal(t.title,'Mot de passe oublié');
 assert.equal(t.intro,'Indiquez l’e-mail de votre compte. Nous vous envoyons un lien pour choisir un nouveau mot de passe.');
 assert.equal(t.send,'Recevoir le lien');assert.equal(t.sentTitle,'Regardez votre boîte mail');
 assert.equal(t.sent,'Si un compte existe avec cette adresse, vous recevez un lien dans quelques minutes. Il sert une seule fois et reste valable 1 heure. Rien reçu ? Regardez dans les indésirables, puis redemandez un lien.');
 assert.equal(t.resend,'Renvoyer le lien');assert.equal(t.newTitle,'Choisissez un nouveau mot de passe');assert.equal(t.rule,'8 caractères minimum.');assert.equal(t.save,'Enregistrer');
 assert.equal(`${t.done} ${t.doneOthers}`,'C’est fait : votre mot de passe est changé et vous êtes connecté. Vos autres appareils sont déconnectés.');
 assert.equal(t.badEmail,'Vérifiez cette adresse e-mail : elle semble incomplète.');
 assert.equal(t.expired,'Ce lien n’est plus valable : il a expiré ou il a déjà servi. Demandez-en un nouveau.');
 assert.equal(t.short,'Choisissez au moins 8 caractères.');assert.equal(t.same,'Choisissez un mot de passe différent de l’ancien.');
 const text=mail.replace(/<[^>]+>/g,'').split('\n').filter(Boolean);
 assert.deepEqual(text,['Bonjour,','Vous avez demandé à changer votre mot de passe ProspectOS.','Choisir un nouveau mot de passe','Ce lien sert une seule fois et reste valable 1 heure.',
  'Vous n’avez rien demandé ? Ignorez cet e-mail : votre mot de passe ne change pas.','L’équipe ProspectOS']);
 assert.match(read('docs/MOT_DE_PASSE_OUBLIE.md'),/`Choisissez un nouveau mot de passe ProspectOS`/,'the subject to paste');
 assert.deepEqual(Object.keys(PASSWORD_TEXTS.en).sort(),Object.keys(t).sort());
 for(const l of Object.values(PASSWORD_TEXTS))for(const v of Object.values(l))assert.doesNotMatch(v,/supabase|token|jeton|OTP/i);
 assert.equal(PASSWORD_MIN_LENGTH,8);
});
test('no account revealed — every answer that depends on the account gives the same screen',()=>{
 for(const e of [null,
  {code:'over_email_send_rate_limit',status:429,message:'For security purposes, you can only request this after 42 seconds.'},
  {status:429,message:'email rate limit exceeded'},
  {code:'unexpected_failure',status:500,message:'Error sending recovery email',name:'AuthRetryableFetchError'},
  {code:'user_not_found',status:404,message:'User not found'},{code:'user_banned',status:403,message:'User is banned'},{status:400,message:'boom'}])
  assert.equal(requestOutcome(e),'sent',JSON.stringify(e));
 assert.equal(requestOutcome({name:'AuthRetryableFetchError',status:0,message:'Failed to fetch'}),'auth.networkError');
 assert.equal(requestOutcome(new TypeError('Failed to fetch')),'auth.networkError');
 assert.equal(requestOutcome({name:'AuthRetryableFetchError',status:503,message:'Service Unavailable'}),'auth.networkError');
 assert.equal(requestOutcome({code:'validation_failed',status:400,message:'Unable to validate email address: invalid format'}),'badEmail');
 assert.doesNotMatch(request,/r\.error\.|r\.data|console\./,'the raw answer is never shown, logged or read elsewhere');
});
test('requests limited — the button waits 60 seconds after every request, sent or not',()=>{
 assert.equal(RESEND_COOLDOWN_SECONDS,60);
 assert.match(request,/if\(busy\|\|wait>0\)return;/);assert.match(request,/disabled=\{busy\|\|wait>0\} onClick=\{send\}/);
 assert.match(request,/setSentAt\(Date\.now\(\)\);setSent\(true\);/);
});
test('link — prospectos.fr written in full, the token after « # », nothing taken from the request',()=>{
 assert.equal(NEW_PASSWORD_URL,'https://prospectos.fr/nouveau-mot-de-passe');
 const links=[...mail.matchAll(/href="([^"]*)"/g)].map(m=>m[1]);
 assert.deepEqual(links,[`${NEW_PASSWORD_URL}#jeton={{ .TokenHash }}`]);
 assert.doesNotMatch(mail,/ConfirmationURL|SiteURL|RedirectTo|\.Token \}/,'no address that a request could choose');
 assert.match(request,/redirectTo:NEW_PASSWORD_URL/);
 const token='a1b2c3d4'.repeat(7);
 assert.equal(tokenFromHash(`#jeton=${token}`),token);
 for(const h of ['','#','#jeton=','#jeton=short','#jeton=<script>alert(1)</script>aaaaaaaa',`#access_token=${token}`])assert.equal(tokenFromHash(h),null,h);
});
test('link used once, by the click only — never by opening the page, never for a password that is too short',()=>{
 const save=reset.slice(reset.indexOf('const save=async'),reset.indexOf("if(view==='expired')"));
 assert.equal(reset.split('verifyOtp(').length,2);assert.ok(save.includes('verifyOtp('),'only in « Enregistrer »');
 assert.ok(save.indexOf('PASSWORD_MIN_LENGTH')<save.indexOf('verifyOtp('),'the length is checked before the link is spent');
 assert.match(save,/if\(!opened\.current\)\{/,'after « same as the old one », the second click does not use the link again');
 assert.match(save,/persistSession:false/,'nobody is signed in before the password is changed');
 assert.ok(save.indexOf("signOut({scope:'others'})")>save.indexOf('updateUser('));assert.ok(save.indexOf('setSession(')>save.indexOf('updateUser('));
 assert.match(save,/setOthersOut\(!out\.error\)/,'« Vos autres appareils sont déconnectés » is written only when it is true');
});
test('errors — each refusal has its own sentence',()=>{
 assert.equal(linkOutcome(null),'ok');
 assert.equal(linkOutcome({code:'otp_expired',status:403,message:'Email link is invalid or has expired'}),'expired');
 assert.equal(linkOutcome({name:'AuthRetryableFetchError',status:0,message:'Failed to fetch'}),'auth.networkError');
 assert.equal(linkOutcome({code:'over_request_rate_limit',status:429,message:'Request rate limit reached'}),'auth.unknownError');
 assert.equal(saveOutcome(null),'ok');
 assert.equal(saveOutcome({code:'same_password',status:422,message:'x'}),'same');assert.equal(saveOutcome({code:'weak_password',status:422,message:'x'}),'short');
 assert.equal(saveOutcome({status:422,message:'New password should be different from the old password.'}),'same','recognised without its code too');
 assert.equal(saveOutcome({status:422,message:'Password should be at least 8 characters.'}),'short');
 assert.equal(saveOutcome({code:'session_not_found',status:403,message:'x'}),'expired');assert.equal(saveOutcome({name:'AuthRetryableFetchError',status:0,message:'Failed to fetch'}),'auth.networkError');
 assert.equal(saveOutcome({status:400,message:'x'}),'auth.unknownError');
 for(const ok of ['a@b.fr',' nom.prenom+x@sous.domaine.com '])assert.equal(looksLikeEmail(ok),true,ok);
 for(const no of ['','a','a@','a@b','@b.fr','a b@c.fr','a@b.','a@b.f'])assert.equal(looksLikeEmail(no),false,no);
});
test('placed under the password of « Me connecter » only; the page is never indexed',()=>{
 assert.match(page,/\{authView==='login'&&auth&&<p className="forgot-link"><button type="button"/,'a button of type button: it never submits the sign-in form');
 assert.match(page,/function switchAuthView\(view:AuthView\)\{[^}]*setForgot\(false\)\}/);
 assert.match(read('app/nouveau-mot-de-passe/page.tsx'),/robots:\{index:false,follow:false\}/);
 assert.ok(!sitemapEntries.some(e=>e.url.includes('nouveau-mot-de-passe')));
});
test('expired confirmation link — one field, one click, no password; the same rules, nothing kept in the browser (owner decision, 23 Dec. 2026)',()=>{
 assert.match(request,/kind==='confirmation'\?auth\.auth\.resend\(\{type:'signup',email:email\.trim\(\),options:\{emailRedirectTo:confirmationRedirect\(window\.location\.origin\)\}\}\)/);
 assert.doesNotMatch(request,/localStorage|sessionStorage|document\.cookie/,'privacy policy, section 7');
 assert.equal((request.match(/type="password"/g)??[]).length,0);
 assert.match(request,/if\(!sent&&kind!=='confirmation'\)return;title\.current\?\.focus\(\{preventScroll:true\}\);title\.current\?\.closest\('section'\)\?\.scrollIntoView\(\{block:'start'\}\)/,'the card is brought on screen');
 for(const l of ['fr','en'] as const)for(const v of Object.values(CONFIRM_TEXTS[l]))assert.doesNotMatch(v,/supabase|token|jeton|OTP/i);
 assert.match(CONFIRM_TEXTS.fr.sent,/^Si cette adresse attend sa confirmation, /,'never says whether the address has an account');
});
test('hourly limit reached — nothing leaves and the screen may not say so: everybody reads a way out',()=>{
 assert.equal(NO_MAIL_HELP.fr,'Toujours rien après une heure ? Écrivez-nous :');
 assert.match(request,/if\(sent\)return [\s\S]*?\{NO_MAIL_HELP\[locale\]\} <a href=\{CONTACT_MAILTO\}>\{CONTACT_EMAIL\}<\/a>/);
 assert.equal(requestOutcome({status:429,message:'email rate limit exceeded'}),'sent');
});
