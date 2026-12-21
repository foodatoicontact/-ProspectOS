// Migration 088 — espace partenaire (contrat d'apport d'affaires v3, 13/12/2026; Owner decisions of 13 Dec. 2026), on real
// PostgreSQL (PGlite) with the full migration chain. Checks: the definitive « résilié » status (space and Pro access closed,
// no new attribution, commissions of already-attributed clients still recorded, statements still established and payable);
// the partner's Pro access without Stripe (never over a paid or manual plan); self-commission blocked up to the partner's
// structure (member, e-mail, same SIREN) at attribution by code, by hand and at every commission — journaled and shown in the
// cockpit; attribution by hand with the presentation date; quoted dedicated watch: commission on « encaissé le … », negative
// line on a refund; no payout threshold: a 1 € statement is « en attente de facture », then « à payer avant le » reception
// + 30 days; what a partner sees (closed list, names of organizations, never a person; a second partner sees nothing of the
// first; an ordinary account reads 0 rows). Fictitious data only. WITHOUT_088=1 runs the checks without the migration: they
// must fail.
import { strict as assert } from 'node:assert';
import { readFile, readdir } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

const db = new PGlite();
const sql = (text, params = []) => db.query(text, params);
async function as(user, text, params = []) {
  await sql('reset role');
  await sql("select set_config('request.jwt.claim.sub', $1, false)", [user ?? '']);
  await sql(`set role ${user === undefined ? 'anon' : 'authenticated'}`);
  try { return await sql(text, params); } finally { await sql('reset role'); }
}
async function asService(text, params = []) {
  await sql('reset role');
  await sql("select set_config('request.jwt.claim.sub', '', false)");
  await sql('set role service_role');
  try { return await sql(text, params); } finally { await sql('reset role'); }
}
const results = [];
async function check(name, fn) {
  try { await fn(); results.push([name, 'PASS', '']); }
  catch (error) { results.push([name, 'FAIL', String(error?.message ?? error).replace(/\n/g, ' ').slice(0, 400)]); }
}
async function refused(operation, pattern, what) {
  let outcome;
  try { await operation(); outcome = null; } catch (error) { outcome = String(error?.message); }
  if (outcome === null) throw new Error(`BYPASS: ${what} was accepted by the database`);
  if (!pattern.test(outcome)) throw new Error(`refused for the wrong reason (${outcome})`);
}
// Valid SIRETs (Luhn key), fictitious companies.
const SIRET_A = '99900000100019', SIRET_B = '99900000200017';
const uid = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

try {
  await db.exec(`
    create role anon nologin;
    create role authenticated nologin;
    create role service_role nologin bypassrls;
    create schema auth;
    create table auth.users (id uuid primary key, email text, email_confirmed_at timestamptz, raw_user_meta_data jsonb not null default '{}'::jsonb);
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
    $$;
    grant usage on schema auth, public to anon, authenticated, service_role;
    grant execute on function auth.uid() to anon, authenticated, service_role;
  `);
  await db.exec(await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8'));
  const migrations = (await readdir(new URL('../db/migrations/', import.meta.url))).filter(f => f.endsWith('.sql')).sort()
    .filter(f => !(process.env.WITHOUT_088 && f.startsWith('088_')));
  assert.ok(process.env.WITHOUT_088 || migrations.includes('088_partner_space.sql'), 'migration 088 present');
  for (const f of migrations) await db.exec(await readFile(new URL(`../db/migrations/${f}`, import.meta.url), 'utf8'));
  await sql('grant usage on schema prospectos_private to service_role');

  const K = uid(0xad), PA = uid(0xa1), PB = uid(0xb1), X = uid(0xee);
  const C = n => uid(0xc00 + n);
  const user = (id, email, code) => sql(`insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data) values($1,$2,now(),$3)`,
    [id, email, JSON.stringify(code === undefined ? {} : { partner_code: code, terms_version: 'x' })]);
  await user(K, 'admin@prospectos.test'); await user(PA, 'agence@partenaire-a.test'); await user(PB, 'conseil@partenaire-b.test');
  await user(X, 'quelquun@exemple.test');
  await sql(`insert into public.account_entitlements(user_id,plan,status,starts_at,expires_at,updated_at) values($1,'INTERNAL','ACTIVE',now(),now()+interval '10 years',now())`, [K]);
  // Fixture clock: every organization is created (and referred) 60 days ago, so payments can land last month.
  const org = async (u, name = 'Org') => {
    const id = (await as(u, `select public.create_organization($1) id`, [name])).rows[0].id;
    await sql(`select set_config('prospectos.partner_referral_change','on',false)`);
    await sql(`update public.organizations set created_at=created_at-interval '60 days',referred_at=referred_at-interval '60 days' where id=$1`, [id]);
    await sql(`select set_config('prospectos.partner_referral_change','',false)`);
    return id;
  };
  const LAST = (await sql(`select (date_trunc('month',now()) - interval '1 month')::date::text m`)).rows[0].m;
  const lastMonth = day => `${LAST.slice(0, 8)}${String(day).padStart(2, '0')}T09:00:00Z`;
  const referral = async o => (await sql('select referred_by,referred_at,partner_presented_on from public.organizations where id=$1', [o])).rows[0];
  const journal = async (p, kind) => (await sql(`select organization_id,detail from public.partner_journal where partner_id=$1 and kind=$2 order by id`, [p, kind])).rows;
  const today = (await sql(`select prospectos_private.paris_today()::text d`)).rows[0].d;
  const invoice = (evt, inv, cus, paidAt, ht) => asService(`select public.record_partner_invoice($1,$2,$3,$4,$5,$5,'eur') r`, [evt, inv, cus, paidAt, ht]);
  const A = (await as(K, `select public.create_partner('Alice Martin','Agence Exemple',$1,'agence@partenaire-a.test','AGENCEA',30) r`, [SIRET_A])).rows[0].r.id;
  const B = (await as(K, `select public.create_partner('Bruno Petit','Conseil Exemple',$1,'conseil@partenaire-b.test','CONSEILB',30) r`, [SIRET_B])).rows[0].r.id;
  await as(PA, 'select public.partner_space()'); await as(PB, 'select public.partner_space()');   // binds each partner account

  // Clients: c1 brought by A (code), c2 brought by B (code).
  await user(C(1), 'client1@exemple.test', 'AGENCEA'); const o1 = await org(C(1), 'Boulangerie Exemple');
  await user(C(2), 'client2@exemple.test', 'CONSEILB'); const o2 = await org(C(2), 'Garage Exemple');
  await sql(`insert into prospectos_private.billing_accounts(user_id,stripe_customer_id) values($1,'cus_1'),($2,'cus_2')`, [C(1), C(2)]);

  await check('PRO ACCESS: the administrator grants the partner a Pro plan without Stripe (until 2100), revocable; never over a paid or manual plan', async () => {
    await refused(() => as(PA, `select public.set_partner_pro_access($1,true)`, [A]), /Admin access required/, 'the partner granting itself');
    await refused(() => as(undefined, `select public.set_partner_pro_access($1,true)`, [A]), /permission denied/i, 'anon');
    const r = (await as(K, `select public.set_partner_pro_access($1,true) r`, [A])).rows[0].r;
    assert.equal(r.pro_access, true);
    const e = (await sql(`select plan,status,expires_at from public.account_entitlements where user_id=$1`, [PA])).rows[0];
    assert.deepEqual([e.plan, e.status, e.expires_at.toISOString()], ['PRO', 'ACTIVE', '2100-01-01T00:00:00.000Z']);
    await as(K, `select public.set_partner_pro_access($1,false)`, [A]);
    assert.equal((await sql(`select status from public.account_entitlements where user_id=$1`, [PA])).rows[0].status, 'REVOKED');
    await as(K, `select public.set_partner_pro_access($1,true)`, [A]);
    // B pays Solo through Stripe: the partner access never replaces it.
    await sql(`insert into public.account_entitlements(user_id,plan,status,starts_at,expires_at,updated_at) values($1,'PAID','ACTIVE',now(),now()+interval '20 days',now())`, [PB]);
    await refused(() => as(K, `select public.set_partner_pro_access($1,true)`, [B]), /partner_has_paid_plan/, 'over a paid plan');
    assert.equal((await sql(`select plan from public.account_entitlements where user_id=$1`, [PB])).rows[0].plan, 'PAID');
    assert.equal((await journal(A, 'PRO_ACCESS')).length, 3, 'each change journaled');
  });

  await check('MANUAL ATTRIBUTION: a client presented in writing before signing up, with the presentation date; refused otherwise (journaled)', async () => {
    await user(C(3), 'client3@exemple.test'); const o3 = await org(C(3), 'Menuiserie Exemple');
    await refused(() => as(C(3), `select public.attribute_presented_client($1,$2,$3::date,'Présentation par e-mail')`, [o3, A, today]), /Admin access required/, 'a client attributing itself');
    await refused(() => as(K, `select public.attribute_presented_client($1,$2,(current_date+3),'Présentation par e-mail')`, [o3, A]), /partner_presented_on_invalid/, 'a future presentation date');
    // Signed up (trial started) before the presentation date: not attributed.
    const late = (await as(K, `select public.attribute_presented_client($1,$2,(current_date-5),'Présentation par e-mail') r`, [o3, A])).rows[0].r;
    assert.deepEqual(late, { attributed: false, refused: 'signed_up_before_presentation' });
    assert.equal((await referral(o3)).referred_by, null);
    await user(C(4), 'client4@exemple.test'); const o4 = await org(C(4), 'Plomberie Exemple');
    const ok = (await as(K, `select public.attribute_presented_client($1,$2,(current_date-61),'Présentation par e-mail') r`, [o4, A])).rows[0].r;
    assert.deepEqual(ok, { attributed: true });
    const r4 = await referral(o4);
    assert.equal(r4.referred_by, A);
    const created = (await sql('select created_at from public.organizations where id=$1', [o4])).rows[0].created_at;
    assert.equal(r4.referred_at.toISOString(), created.toISOString(), 'the referral starts at sign-up');
    assert.ok(r4.partner_presented_on, 'the presentation date is kept');
    assert.deepEqual(((await as(K, `select public.attribute_presented_client($1,$2,(current_date-61),'Deuxième fois') r`, [o4, B])).rows[0].r), { attributed: false, refused: 'already_attributed' });
    const refusals = (await journal(A, 'ATTRIBUTION_REFUSED')).map(j => j.detail.reason);
    assert.ok(refusals.includes('signed_up_before_presentation'), 'journaled');
  });

  await check('STRUCTURE — case 1, member: an organization where the partner account is a member is never attributed (by hand) and never pays a commission', async () => {
    await user(C(5), 'client5@exemple.test'); const o5 = await org(C(5), 'Cabinet Associé');
    await sql(`insert into public.memberships(organization_id,user_id,role) values($1,$2,'member')`, [o5, PA]);
    const r = (await as(K, `select public.attribute_presented_client($1,$2,(current_date-61),'Présenté par l''agence') r`, [o5, A])).rows[0].r;
    assert.deepEqual(r, { attributed: false, refused: 'partner_account_member' });
    // The administrator's correction is refused too, journaled, never silent.
    const c = (await as(K, `select public.set_organization_referral($1,$2,'Correction manuelle') r`, [o5, A])).rows[0].r;
    assert.deepEqual(c, { changed: false, refused: 'partner_account_member' });
    // A client attributed by code, the partner joining it afterwards: its invoices are blocked.
    await sql(`insert into public.memberships(organization_id,user_id,role) values($1,$2,'member')`, [o1, PA]);
    const b = (await invoice('evt_b1', 'in_b1', 'cus_1', lastMonth(3), 9900)).rows[0].r;
    assert.deepEqual([b.outcome, b.reason], ['blocked_structure', 'partner_account_member']);
    assert.equal((await sql(`select count(*)::int n from public.partner_commissions where organization_id=$1`, [o1])).rows[0].n, 0);
    await sql(`delete from public.memberships where organization_id=$1 and user_id=$2`, [o1, PA]);
  });

  await check('STRUCTURE — case 2, e-mail: an account using the partner e-mail signs up with the code → refused and journaled', async () => {
    await user(C(6), 'Agence@Partenaire-A.test', 'AGENCEA'); const o6 = await org(C(6), 'Agence Bis');
    assert.equal((await referral(o6)).referred_by, null);
    const j = (await journal(A, 'ATTRIBUTION_REFUSED')).find(x => x.organization_id === o6);
    assert.equal(j.detail.reason, 'self_referral');
    assert.equal(j.detail.mode, 'CODE');
  });

  let o7;
  await check('STRUCTURE — case 3, same SIREN: an organization whose « Votre cible » SIREN is the partner’s is blocked at attribution and at every commission', async () => {
    await user(C(7), 'client7@exemple.test', 'AGENCEA'); o7 = await org(C(7), 'Agence Exemple Sud');
    assert.equal((await referral(o7)).referred_by, A, 'no SIREN known at sign-up: attributed');
    const p = (await sql(`insert into public.projects(organization_id,name) values($1,'Veille') returning id`, [o7])).rows[0].id;
    await sql(`insert into public.watch_profiles(project_id,organization_id,source,client_siren,table_version,trade_key,targets,zone,events)
      values($1,$2,'SITE','999000001','v2','nettoyage','["bureaux"]'::jsonb,'{}'::jsonb,array['CREATION'])`, [p, o7]);
    await sql(`insert into prospectos_private.billing_accounts(user_id,stripe_customer_id) values($1,'cus_7')`, [C(7)]);
    const r = (await invoice('evt_7', 'in_7', 'cus_7', lastMonth(4), 9900)).rows[0].r;
    assert.deepEqual([r.outcome, r.reason], ['blocked_structure', 'partner_same_siren']);
    assert.equal((await invoice('evt_7b', 'in_7', 'cus_7', lastMonth(4), 9900)).rows[0].r.outcome, 'blocked_structure', 'replayed: still blocked');
    assert.equal((await journal(A, 'COMMISSION_BLOCKED')).filter(j => j.organization_id === o7).length, 1, 'journaled once per payment');
    await user(C(8), 'client8@exemple.test'); const o8 = await org(C(8), 'Agence Exemple Nord');
    const p8 = (await sql(`insert into public.projects(organization_id,name) values($1,'Veille') returning id`, [o8])).rows[0].id;
    await sql(`insert into public.watch_profiles(project_id,organization_id,source,client_siren,table_version,trade_key,targets,zone,events)
      values($1,$2,'SITE','999000001','v2','nettoyage','["bureaux"]'::jsonb,'{}'::jsonb,array['CREATION'])`, [p8, o8]);
    assert.deepEqual((await as(K, `select public.attribute_presented_client($1,$2,(current_date-61),'Présenté par écrit') r`, [o8, A])).rows[0].r, { attributed: false, refused: 'partner_same_siren' });
    // Visible in the cockpit, with the reason.
    const ov = (await as(K, 'select public.partner_admin_overview() o')).rows[0].o;
    const blocks = ov.partners.find(x => x.id === A).blocks;
    for (const reason of ['partner_same_siren', 'partner_account_member', 'self_referral', 'signed_up_before_presentation'])
      assert.ok(blocks.some(b => b.reason === reason), `the cockpit shows ${reason}`);
    assert.ok(blocks.some(b => b.kind === 'COMMISSION_BLOCKED' && b.organization === 'Agence Exemple Sud'));
  });

  await check('COMMISSION: 30 % of the HT paid (options included), Stripe as before', async () => {
    const r = (await invoice('evt_1', 'in_1', 'cus_1', lastMonth(5), 33400)).rows[0].r;
    assert.deepEqual([r.outcome, r.amount_cents], ['recorded', 10020]);
  });

  let ds;
  await check('DEDICATED WATCH: « encaissé le … » on a validated statement → 30 % of its HT; a refund → the proportional negative line', async () => {
    const ct = (await sql(`insert into public.dedicated_contracts(organization_id,label,minimum_ht_cents,commission_ht_cents,first_statement_month,status,trial_starts_on,accepted_at,accepted_by,accepted_sha256,created_by)
      values($1,'Veille dédiée Garage',30000,5000,$3::date,'ACTIVE',$3::date,now(),$4,repeat('a',64),$2) returning id`, [o2, K, LAST, C(2)])).rows[0].id;
    ds = (await sql(`insert into public.dedicated_statements(contract_id,organization_id,month,signed_count,minimum_ht_cents,commission_ht_cents,amount_ht_cents,generated_at)
      values($1,$2,$3::date,2,30000,5000,30000,now()-interval '3 days') returning id`, [ct, o2, LAST])).rows[0].id;
    await refused(() => as(K, `select public.record_dedicated_cashed($1,current_date)`, [ds]), /dedicated_statement_not_validated/, 'cashing an unvalidated statement');
    await sql(`update public.dedicated_statements set validated_at=now(),validated_by=$2 where id=$1`, [ds, K]);
    await refused(() => as(C(2), `select public.record_dedicated_cashed($1,current_date)`, [ds]), /Admin access required/, 'the client keying it');
    await refused(() => as(K, `select public.record_dedicated_cashed($1,(now() at time zone 'Europe/Paris')::date+1)`, [ds]), /dedicated_cashed_on_invalid/, 'a future date');
    const r = (await as(K, `select public.record_dedicated_cashed($1,current_date-1) r`, [ds])).rows[0].r;
    assert.deepEqual([r.outcome, r.amount_cents, r.partner_id], ['recorded', 9000, B]);
    await refused(() => as(K, `select public.record_dedicated_cashed($1,current_date)`, [ds]), /dedicated_already_cashed/, 'cashed twice');
    const ref = (await as(K, `select public.record_dedicated_refund($1,10000,current_date) r`, [ds])).rows[0].r;
    assert.deepEqual([ref.outcome, ref.amount_cents], ['recorded', -3000]);
    assert.equal((await as(K, `select public.record_dedicated_refund($1,10000,current_date) r`, [ds])).rows[0].r.outcome, 'duplicate', 'same cumulative amount: nothing more');
    const ref2 = (await as(K, `select public.record_dedicated_refund($1,15000,current_date) r`, [ds])).rows[0].r;
    assert.equal(ref2.amount_cents, -1500, 'cumulative: only what is missing');
    await refused(() => as(K, `select public.record_dedicated_refund($1,40000,current_date)`, [ds]), /dedicated_refund_invalid/, 'more than cashed');
    const space = (await as(PB, 'select public.partner_space() s')).rows[0].s;
    assert.deepEqual(space.lines.filter(l => l.source === 'DEDICATED').map(l => l.amount_cents).sort((a, b) => a - b), [-3000, -1500, 9000]);
    await refused(() => sql(`update public.dedicated_cash_events set amount_ht_cents=0`), /append-only|not allowed|refus/i, 'rewriting a cash event');
  });

  let stA;
  await check('STATEMENT: a 1 € statement is established and to pay — « en attente de facture », then « à payer avant le » reception + 30 days', async () => {
    const last = LAST;
    // A 1 € balance: a fresh partner with a single 1 € commission.
    const P = uid(0xf1);
    await user(P, 'solo@partenaire-f.test');
    const F = (await as(K, `select public.create_partner('Fanny Roux','Solo Exemple','99900000300015','solo@partenaire-f.test','SOLOF',30) r`)).rows[0].r.id;
    await user(C(11), 'client11@exemple.test', 'SOLOF'); await org(C(11), 'Épicerie Exemple');
    await sql(`insert into prospectos_private.billing_accounts(user_id,stripe_customer_id) values($1,'cus_11')`, [C(11)]);
    assert.equal((await invoice('evt_11', 'in_11', 'cus_11', lastMonth(3), 334)).rows[0].r.amount_cents, 100);
    const g = (await asService(`select public.generate_partner_statements($1::date) r`, [last])).rows[0].r;
    assert.ok(g.generated >= 3, 'A, B and F');
    stA = (await sql(`select * from public.partner_statements where partner_id=$1 and month=$2`, [A, last])).rows[0];
    const s = (await sql(`select * from public.partner_statements where partner_id=$1 and month=$2`, [F, last])).rows[0];
    assert.deepEqual([Number(s.balance_cents), s.payable, s.threshold_cents], [100, true, 0], '1 € is payable');
    let v = (await sql(`select prospectos_private.partner_statement_view($1) v`, [s.id])).rows[0].v;
    assert.deepEqual([v.state, v.due_on], ['AWAITING_INVOICE', null], 'awaiting the partner invoice, no due date');
    await refused(() => as(K, `select public.mark_partner_statement_paid($1,current_date,'VIR-1')`, [s.id]), /partner_invoice_missing/, 'paid before the invoice');
    await refused(() => as(K, `select public.record_partner_statement_invoice($1,(now() at time zone 'Europe/Paris')::date+1)`, [s.id]), /partner_invoice_date_invalid/, 'an invoice received in the future');
    await refused(() => as(K, `select public.record_partner_statement_invoice($1,current_date-1)`, [s.id]), /partner_invoice_date_invalid/, 'an invoice received before the statement');
    await refused(() => as(P, `select public.record_partner_statement_invoice($1,current_date)`, [s.id]), /Admin access required/, 'the partner keying it');
    const inv = (await as(K, `select public.record_partner_statement_invoice($1,$2::date) r`, [s.id, today])).rows[0].r;
    assert.equal(inv.due_on, (await sql(`select ($1::date+30)::text d`, [today])).rows[0].d);
    await refused(() => as(K, `select public.record_partner_statement_invoice($1,$2::date)`, [s.id, today]), /partner_invoice_already_recorded/, 'twice');
    v = (await sql(`select prospectos_private.partner_statement_view($1) v`, [s.id])).rows[0].v;
    assert.equal(v.state, 'TO_PAY');
    const paid = (await as(K, `select public.mark_partner_statement_paid($1,$2::date,'VIR-1') r`, [s.id, today])).rows[0].r;
    assert.equal(paid.amount_cents, 100, 'paid whatever the amount');
    assert.equal((await sql(`select prospectos_private.partner_statement_view($1) v`, [s.id])).rows[0].v.state, 'PAID');
    // A statement at 0 € or below is never to pay.
    await refused(() => sql(`insert into public.partner_statements(partner_id,month,referred_count,paying_clients,payments_count,month_commissions_cents,balance_cents,threshold_cents,payable) values($1,'2020-01-01',0,0,0,0,0,0,true)`, [F]), /check/i, 'a 0 € statement marked payable');
  });

  await check('NEVER PAID TWICE: an invoiced statement stays payable after the next month’s statement; each transfer pays only what is still due', async () => {
    const PG = uid(0xf2);
    await user(PG, 'cabinet@partenaire-g.test');
    const G = (await as(K, `select public.create_partner('Gaël Noir','Cabinet Exemple','99900000400013','cabinet@partenaire-g.test','CABINETG',30) r`)).rows[0].r.id;
    await user(C(13), 'client13@exemple.test', 'CABINETG'); const o13 = await org(C(13), 'Pressing Exemple');
    await sql(`select set_config('prospectos.partner_referral_change','on',false)`);
    await sql(`update public.organizations set created_at=created_at-interval '60 days',referred_at=referred_at-interval '60 days' where id=$1`, [o13]);
    await sql(`select set_config('prospectos.partner_referral_change','',false)`);
    await sql(`insert into prospectos_private.billing_accounts(user_id,stripe_customer_id) values($1,'cus_13')`, [C(13)]);
    const m2 = (await sql(`select (date_trunc('month',now()) - interval '2 months')::date::text m`)).rows[0].m;
    assert.equal((await invoice('evt_13a', 'in_13a', 'cus_13', `${m2.slice(0, 8)}05T09:00:00Z`, 10000)).rows[0].r.amount_cents, 3000);
    assert.equal((await invoice('evt_13b', 'in_13b', 'cus_13', lastMonth(5), 20000)).rows[0].r.amount_cents, 6000);
    // The older month first (as on its 1st): 30 €; the partner invoices it.
    const { rows: [older] } = await sql(`select id from public.partner_statements where false`).then(() => asService(`select public.generate_partner_statements($1::date)`, [m2])).then(() => sql(`select * from public.partner_statements where partner_id=$1 and month=$2`, [G, m2]));
    await as(K, `select public.record_partner_statement_invoice($1,$2::date)`, [older.id, today]);
    // The next month's statement is established before the transfer: it carries 30 + 60 = 90 €.
    await asService(`select public.generate_partner_statements($1::date)`, [LAST]);
    const later = (await sql(`select * from public.partner_statements where partner_id=$1 and month=$2`, [G, LAST])).rows[0];
    assert.equal(Number(later.balance_cents), 9000);
    const p1 = (await as(K, `select public.mark_partner_statement_paid($1,$2::date,'VIR-G1') r`, [older.id, today])).rows[0].r;
    assert.equal(p1.amount_cents, 3000, 'the invoiced older statement is paid what it owed');
    const v = (await sql(`select prospectos_private.partner_statement_view($1) v`, [later.id])).rows[0].v;
    assert.deepEqual([v.due_cents, v.state], [6000, 'AWAITING_INVOICE'], 'the later one now owes only its own month');
    await as(K, `select public.record_partner_statement_invoice($1,$2::date)`, [later.id, today]);
    const p2 = (await as(K, `select public.mark_partner_statement_paid($1,$2::date,'VIR-G2') r`, [later.id, today])).rows[0].r;
    assert.equal(p2.amount_cents, 6000);
    assert.equal((await sql(`select sum(amount_cents)::int s from public.partner_payouts where partner_id=$1`, [G])).rows[0].s, 9000, 'paid in total exactly what was earned');
    await refused(() => as(K, `select public.mark_partner_statement_paid($1,$2::date,'VIR-G3')`, [older.id, today]), /partner_statement_already_paid/, 'paying twice');
  });
  await check('VISIBILITY: the partner sees its clients (organization, sign-up, status, offer, HT, end of window) — never a person; B sees nothing of A; an ordinary account reads 0 rows', async () => {
    const a = (await as(PA, 'select public.partner_space() s')).rows[0].s;
    assert.equal(a.threshold_cents, 0);
    const c1 = a.clients.find(c => c.organization === 'Boulangerie Exemple');
    assert.deepEqual(Object.keys(c1).sort(), ['commission_until', 'ht_cents', 'offer', 'organization', 'signed_up_on', 'status']);
    assert.equal(c1.ht_cents, 33400);
    assert.ok(c1.commission_until, 'end of the 12 months from the first payment');
    assert.equal(c1.status, 'RESILIE', 'paid once, nothing running now');
    const text = JSON.stringify(a);
    for (const leak of ['client1@exemple.test', C(1), o1, 'Garage Exemple', 'CONSEILB', 'conseil@partenaire-b.test', SIRET_B])
      assert.ok(!text.includes(leak), `no ${leak} in A's space`);
    const b = JSON.stringify((await as(PB, 'select public.partner_space() s')).rows[0].s);
    for (const leak of ['AGENCEA', 'Boulangerie Exemple', 'Plomberie Exemple', SIRET_A]) assert.ok(!b.includes(leak), `B never sees ${leak}`);
    await refused(() => as(PB, 'select public.partner_statement_lines($1)', [stA.id]), /partner_statement_not_found/, 'B reading A’s statement lines');
    const lines = (await as(PA, 'select public.partner_statement_lines($1) l', [stA.id])).rows[0].l;
    assert.equal(lines.partner.code, 'AGENCEA');
    for (const t of ['partners', 'partner_journal', 'partner_first_payments', 'partner_commissions', 'partner_applications', 'partner_statements',
      'partner_payouts', 'partner_statement_invoices', 'dedicated_cash_events'])
      assert.equal((await as(X, `select count(*)::int n from public.${t}`)).rows[0].n, 0, `an ordinary account reads 0 rows in ${t}`);
    for (const t of ['partner_statement_invoices', 'dedicated_cash_events'])
      assert.equal((await as(PA, `select count(*)::int n from public.${t}`)).rows[0].n, 0, `a partner reads 0 rows in ${t} (administrator only)`);
    await refused(() => as(X, 'select public.partner_space()'), /partner_not_found/, 'an ordinary account opening a space');
    await refused(() => as(X, 'select public.partner_statement_lines($1)', [stA.id]), /Admin access required/, 'an ordinary account reading statement lines (refused before any read)');
    await refused(() => as(undefined, 'select public.partner_statement_lines($1)', [stA.id]), /permission denied/i, 'anon');
    for (const f of [`public.partner_admin_overview()`, `public.partner_find_organizations('Ex')`, `public.set_partner_status('${A}','SUSPENDED')`,
      `public.record_dedicated_cashed('${ds}',current_date)`, `public.record_dedicated_refund('${ds}',1,current_date)`,
      `public.record_partner_statement_invoice('${stA.id}',current_date)`, `public.attribute_presented_client('${o1}','${A}',current_date,'abcdef')`])
      await refused(() => as(X, `select ${f}`), /Admin access required/, `an ordinary account calling ${f}`);
  });

  await check('TERMINATED: final; closes the space and the Pro access, no new attribution; commissions of attributed clients keep running, statements stay payable', async () => {
    await refused(() => as(PA, `select public.set_partner_status($1,'TERMINATED')`, [A]), /Admin access required/, 'the partner terminating itself');
    const t = (await as(K, `select public.set_partner_status($1,'TERMINATED') r`, [A])).rows[0].r;
    assert.deepEqual([t.status, t.pro_access_revoked], ['TERMINATED', true]);
    assert.equal((await sql(`select status from public.account_entitlements where user_id=$1`, [PA])).rows[0].status, 'REVOKED');
    await refused(() => as(PA, 'select public.partner_space()'), /partner_terminated/, 'the space after termination');
    await refused(() => as(PA, 'select public.partner_statement_lines($1)', [stA.id]), /partner_terminated/, 'the CSV after termination');
    await refused(() => as(K, `select public.set_partner_status($1,'ACTIVE')`, [A]), /partner_terminated_final/, 'reactivating');
    await refused(() => as(K, `select public.set_partner_pro_access($1,true)`, [A]), /partner_not_active/, 'Pro access again');
    await user(C(12), 'client12@exemple.test', 'AGENCEA'); const o12 = await org(C(12), 'Traiteur Exemple');
    assert.equal((await referral(o12)).referred_by, null, 'no attribution by code');
    assert.equal((await journal(A, 'ATTRIBUTION_REFUSED')).find(j => j.organization_id === o12).detail.reason, 'partner_terminated');
    assert.deepEqual((await as(K, `select public.attribute_presented_client($1,$2,(current_date-1),'Présenté avant la fin') r`, [o12, A])).rows[0].r, { attributed: false, refused: 'partner_not_active' });
    // Already-attributed client: its next payment still makes a commission (within the 12 months).
    const r = (await invoice('evt_1b', 'in_1b', 'cus_1', new Date().toISOString(), 33400)).rows[0].r;
    assert.deepEqual([r.outcome, r.amount_cents], ['recorded', 10020]);
    const ov = (await as(K, 'select public.partner_admin_overview() o')).rows[0].o;
    const pa = ov.partners.find(x => x.id === A);
    assert.deepEqual([pa.status, pa.pro_access], ['TERMINATED', false]);
    assert.ok(pa.terminated_at);
    // The statement of a terminated partner is still established and payable from the cockpit.
    const g = (await sql(`select exists(select 1 from public.partner_statements where partner_id=$1) e`, [A])).rows[0].e;
    assert.ok(g, 'statements established for the terminated partner');
  });
} catch (error) {
  results.push(['SETUP', 'FAIL', String(error?.message ?? error).split('\n')[0]]);
} finally {
  await db.close();
}
for (const [name, status, detail] of results) console.log(`${status}  ${name}${detail ? ` — ${detail}` : ''}`);
const failed = results.filter(r => r[1] !== 'PASS');
console.log(`\n${results.length - failed.length}/${results.length} PASS`);
if (failed.length) process.exit(1);
