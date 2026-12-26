#!/usr/bin/env bash
# The runner of data scripts (scripts/data-runner.sh) against a REAL local PostgreSQL server (throwaway cluster, deleted at
# the end), with every migration of the application, the role data_runner really connected, fictional companies, and the
# real scripts of scripts/demo.
#  D  dry run: true figures, nothing kept, no audit line.
#  A  apply: the demo is filled, never opposed, sole trader, ceased nor domiciled companies; the audit line says which script
#     and which role; a second application is refused.
#  C  the scripts already applied in production refuse to run again; the copy of a profile and the mix of events work.
#  X  a failing script leaves nothing, and its message is hidden when it could quote a company.
#  T  the filter taken away on purpose: a script that commits, in a dry run or not, writes nothing — the database refuses it.
#  R  connected as another role → refused, nothing runs.
#  L  another run in progress → refused at once.
#  B  what the filter would miss, the database refuses: structure, deletion, accounts, another role.
# Needs local PostgreSQL server binaries; touches nothing else (local mode is refused on GitHub runners).
set -euo pipefail
PGBIN="${PGBIN:-$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1)}"
[ -x "$PGBIN/postgres" ] || { echo "SKIPPED: no local PostgreSQL server binaries"; [ -z "${REQUIRE_REAL_POSTGRES:-}" ]; exit; }
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
WORK="$(mktemp -d)"; PORT=$(( 20000 + RANDOM % 20000 )); PRD=vptqxhlxwiljfbkybqej
RUN=(); if [ "$(id -u)" = 0 ]; then chown -R postgres "$WORK"; RUN=(runuser -u postgres --); fi
cleanup(){ "${RUN[@]}" "$PGBIN/pg_ctl" -D "$WORK/data" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$WORK"; }
trap cleanup EXIT
"${RUN[@]}" "$PGBIN/initdb" -D "$WORK/data" -A trust -E UTF8 --locale=C -U postgres >/dev/null
"${RUN[@]}" "$PGBIN/pg_ctl" -D "$WORK/data" -o "-p $PORT -k $WORK -c listen_addresses=127.0.0.1" -l "$WORK/log" start -w >/dev/null
ADMIN=(env PGOPTIONS="-c client_min_messages=warning" psql -X -q -v ON_ERROR_STOP=1 -h "$WORK" -p "$PORT" -U postgres -d postgres)
pass(){ echo "PASS  $1"; }
must(){ "$@" || { echo "FAIL: $*"; exit 1; }; }
q(){ "${ADMIN[@]}" -tAc "$1"; }
ORG=4ea4f313-557b-4bfb-84ac-ea106a06e97b; OWNER=00000000-0000-4000-8000-00000000000a; OTHER=00000000-0000-4000-8000-00000000000b; IA=a90037e5-bfac-481f-9c02-717ad6ca8853
"${ADMIN[@]}" <<'SQL'
create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
create schema auth; create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,raw_user_meta_data jsonb not null default '{}'::jsonb);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
grant usage on schema auth,public to anon,authenticated,service_role; grant execute on function auth.uid() to anon,authenticated,service_role;
SQL
"${ADMIN[@]}" -f "$ROOT/db/schema.sql" >/dev/null
for f in "$ROOT"/db/migrations/*.sql; do "${ADMIN[@]}" -f "$f" >/dev/null; done
"${ADMIN[@]}" -f "$ROOT/db/migrations/checks/099_data_runner.sql" >/dev/null
"${ADMIN[@]}" -c "alter role data_runner login" >/dev/null
# Fictional companies: siren = 100000000 + the row number, names « SOCIETE n ». Every event, a few that must never come out.
"${ADMIN[@]}" >/dev/null <<SQL
insert into auth.users(id,email,email_confirmed_at) values('$OWNER','owner@example.test',now());
insert into public.organizations(id,name,owner_id) values('$ORG','Org','$OWNER');
insert into public.memberships(organization_id,user_id,role) values('$ORG','$OWNER','owner') on conflict do nothing;
insert into public.projects(id,organization_id,name,is_demo) values('$IA','$ORG','Démo, Agence IA, Paris et petite couronne',true);
insert into public.watch_profiles(project_id,organization_id,trade_key,table_version,source,targets,events,zone,updated_by)
 values('$IA','$ORG','agence-ia','v10-2026-12-23','PHRASE','[{"key":"tertiaire","naf":["62","70"]}]','{REPRISE,TRANSFERT,CREATION}','{"communes":[],"radius_km":0,"departments":["75"],"centre_label":null,"postal_codes":[]}','$OWNER');
insert into public.company_cache(siren,name,naf,legal_form,employee_band,active,individual,opposition,department,commune,expires_at)
 select (100000000+i)::text,case when i%19<>0 then 'SOCIETE '||i end,case when i%2=0 then '62.01Z' else '70.22Z' end,'5710',case when i%5=0 then '21' when i%5=1 then '12' when i%5=2 then null else '03' end,
  i%17<>0,i%19=0,i%13=0,(array['75','92','14','76'])[1+i%4],'Ville '||(i%4),now()+interval '30 days' from generate_series(1,240) i;
insert into public.public_events(source,source_id,kind,siren,name,published_on,department,commune,activity,source_url,status,address_key)
 select 'bodacc','B2026'||lpad(i::text,8,'0'),(array['TRANSFERT_SIEGE','VENTE_FONDS','CREATION'])[1+i%3],(100000000+i)::text,'SOCIETE '||i,current_date-(i%28),(array['75','92','14','76'])[1+i%4],'Ville '||(i%4),
  'Activite '||i,'https://www.bodacc.fr/pages/annonces-commerciales-detail/?q.id=id:B2026'||lpad(i::text,8,'0'),'ACTIVE',case when i%3<>1 then md5(i::text)||md5(i::text) end from generate_series(1,240) i;
-- Six companies at one address (a probable domiciliation). The first one also has an older transfer, from an address of its
-- own: it must not come back through that one, nor through a purchase.
insert into public.company_cache(siren,name,naf,legal_form,employee_band,active,individual,opposition,department,commune,expires_at)
 select (100000300+i)::text,'SOCIETE DOM '||i,'62.01Z','5710','21',true,false,false,'75','Ville 0',now()+interval '30 days' from generate_series(1,6) i;
insert into public.public_events(source,source_id,kind,siren,name,published_on,department,commune,activity,source_url,status,address_key)
 select 'bodacc','C2026'||lpad(i::text,8,'0'),case when i=8 then 'VENTE_FONDS' else 'TRANSFERT_SIEGE' end,(100000300+case when i>6 then 1 else i end)::text,'SOCIETE DOM',current_date-(case when i=8 then 0 when i=7 then 9 else 2 end),'75','Ville 0',
  'Activite dom','https://www.bodacc.fr/pages/annonces-commerciales-detail/?q.id=id:C2026'||lpad(i::text,8,'0'),'ACTIVE',case when i=8 then null when i=7 then md5('own')||md5('own') else md5('dom')||md5('dom') end from generate_series(1,8) i;
insert into auth.users(id,email,email_confirmed_at) values('$OTHER','other@example.test',now());
insert into public.memberships(organization_id,user_id,role) values('$ORG','$OTHER','member') on conflict do nothing;
SQL
must [ "$(q "select prospectos_private.domiciliation_probable(md5('dom')||md5('dom'),current_date-2) and not prospectos_private.domiciliation_probable(md5('own')||md5('own'),current_date-9)")" = t ]

T="$WORK/target"; mkdir -p "$T/scripts/demo" "$T/scripts/data"; cp "$ROOT"/scripts/demo/*.sql "$T/scripts/demo/"
printf 'do $script$ declare n int; begin select x.name::int into n from public.projects x limit 1; end $script$;\n' > "$T/scripts/data/leak.sql"
printf "do \$script\$ begin update public.projects set offer='kept?'; raise exception 'halfway'; end \$script\$;\n" > "$T/scripts/data/halfway.sql"
E="$T/scripts/data/escape"; ONE="$(printf '1%.0s' {1..40})"
printf "do \$SCRIPT\$ begin null; end; -- \$SCRIPT\$; commit; update public.projects set offer='escaped'; do \$script\$ begin null;\nend \$script\$;\n" > "$E-decoy.sql"
printf "update public.projects set offer='escaped'; commit; do \$script\$ begin null; end \$script\$;\n" > "$E-commit.sql"
printf "do \$SCRIPT\$ begin null; end; -- \$SCRIPT\$; select data_runner.log_run('scripts/demo/x.sql','$ONE','apply','[]'); commit; do \$script\$ begin null;\nend \$script\$;\n" > "$E-forged.sql"
printf "do \$script\$ begin update public.projects set offer='escaped'; commit; end \$script\$;\n" > "$E-inside.sql"
printf "rollback; update public.projects set offer='escaped'; do \$script\$ begin null; end \$script\$;\n" > "$E-rollback.sql"
LOG="data_runner.log_run(''scripts/demo/never-ran.sql'',''$ONE'',''apply'',''[]''::jsonb)"
printf "do \$script\$ begin perform 1 from ts_stat('select to_tsvector($LOG::text)'); end \$script\$;\n" > "$E-second-line.sql"
printf "do \$script\$ begin execute 'declare late cursor with hold for select $LOG'; end \$script\$;\n" > "$E-late.sql"
printf "do \$script\$ begin set request.jwt.claim.sub='$OTHER'; set request.jwt.claims='{\"sub\":\"$OTHER\",\"role\":\"authenticated\"}'; end \$script\$;\n" > "$E-author.sql"
printf "do \$script\$ declare n int; begin select count(('s'||x.siren)::regclass) into n from public.company_cache x where x.opposition; end \$script\$;\n" > "$T/scripts/data/name.sql"
G=(git -C "$T" -c user.email=t@t -c user.name=t); "${G[@]}" init -q; "${G[@]}" add -A; "${G[@]}" commit -qm scripts; SHA="$("${G[@]}" rev-parse HEAD)"; chmod -R a+rX "$WORK"
URL="postgresql://data_runner@127.0.0.1:$PORT/postgres"
go(){ local mode="$1" file="$2"; shift 2; env -u GITHUB_ACTIONS DATA_RUNNER_ALLOW_LOCALHOST=1 DATA_RUNNER_TARGET="$T" DATA_RUNNER_MODE="$mode" DATA_SCRIPT="$file" EXPECTED_SHA="$SHA" CONFIRM_PROJECT_REF="$PRD" SUPABASE_DATA_RUNNER_DB_URL="$URL" "$@" bash "$ROOT/scripts/data-runner.sh" 2>&1; }
refused(){ local pat="$1"; shift; local out; if out="$("$@" 2>&1)"; then echo "FAIL (not refused): $*"; echo "$out"; exit 1; fi; grep -q -- "$pat" <<<"$out" || { echo "FAIL (wrong reason, wanted $pat): $out"; exit 1; }; REFUSAL="$out"; }
NET=scripts/demo/reseau-telecoms-idf.sql
state(){ q "select (select count(*) from public.projects)||' '||(select count(*) from public.watch_profiles)||' '||(select count(*) from public.prospects)||' '||(select count(*) from public.signals)||' '||(select count(*) from public.events)"; }

# D
before="$(state)"; out="$(go dry-run $NET)"; must grep -q "Dry run done" <<<"$out"; must grep -qE "prospects +0 → [1-9]" <<<"$out"; must grep -qE "recap_off +0 → 1" <<<"$out"
if grep -qE "SOCIETE|Activite|10000" <<<"$out"; then echo "FAIL: a company in the journal"; echo "$out"; exit 1; fi
must [ "$(state)" = "$before" ]
pass "D  dry run: true figures, no company named, nothing kept"

# A
out="$(go apply $NET)"; must grep -q "applied and written in the audit trail" <<<"$out"
P="$(q "select id from public.projects where name='Démo, Réseau, télécoms et sécurité, Île-de-France' and is_demo and digest_excluded_at is not null")"; must [ -n "$P" ]
n="$(q "select count(*) from public.prospects where project_id='$P'")"; must [ "$n" -gt 0 ]; must [ "$n" -le 25 ]; must [ "$(q "select count(*) from public.signals where project_id='$P'")" = "$n" ]
must [ "$(q "select count(*) from public.prospects x join public.company_cache c on c.siren=x.siren where x.project_id='$P' and (not c.active or c.individual or c.opposition or c.employee_band is null or c.employee_band not in ('12','21') or c.department not in ('75','92'))")" = 0 ]
must [ "$(q "select count(*) from public.events where kind='data_script.run' and actor_id='$OWNER' and payload->>'script'='$NET' and payload->>'sha'='$SHA' and payload->>'mode'='apply' and payload->>'role'='data_runner'")" = 1 ]
before="$(state)"; refused "demo_fill_already_exists" go apply $NET; must [ "$(state)" = "$before" ]
pass "A  apply: $n fictional companies, all allowed, one audit line; a second application is refused"

# C
refused "demo_rename_wrong_project" go dry-run scripts/demo/agence-ia-rename.sql
out="$(go apply scripts/demo/agence-ia-fill.sql)"; must grep -q "Done" <<<"$out"; must [ "$(q "select count(*) from public.signals where project_id='$IA'")" -gt 5 ]
refused "demo_fill_already_filled" go dry-run scripts/demo/agence-ia-fill.sql
out="$(go apply scripts/demo/outils-internes-normandie.sql)"; must grep -q "Done" <<<"$out"; refused "demo_fill_already_exists" go dry-run scripts/demo/outils-internes-normandie.sql
must [ "$(q "select count(*) from public.prospects x join public.company_cache c on c.siren=x.siren where not c.active or c.individual or c.opposition")" = 0 ]
must [ "$(q "select count(distinct title) from public.signals")" = 3 ]
must [ "$(q "select count(*) from public.prospects where siren='100000301'")" = 0 ]
pass "C  the three other scripts run as data_runner, once each; a company at a probable domiciliation never comes back through another notice"

# X
before="$(state)"; refused "message hidden" go apply scripts/data/leak.sql; if grep -q "Démo" <<<"$REFUSAL"; then echo "FAIL: the error quotes the data"; exit 1; fi
refused "P0001: halfway" go apply scripts/data/halfway.sql; must [ "$(state)" = "$before" ]; must [ "$(q "select count(*) from public.projects where offer='kept?'")" = 0 ]
refused "No answer from the database" go dry-run $NET SUPABASE_DATA_RUNNER_DB_URL="postgresql://data_runner@127.0.0.1:1/postgres"
pass "X  a failing script leaves nothing and shows no data"

# T
mkdir -p "$WORK/tool/scripts"; cp "$ROOT/scripts/data-runner.sh" "$WORK/tool/scripts/"; echo 'process.exit(0)' > "$WORK/tool/scripts/data-script-filter.mjs"
nofilter(){ local mode="$1" file="$2"; env -u GITHUB_ACTIONS DATA_RUNNER_ALLOW_LOCALHOST=1 DATA_RUNNER_TARGET="$T" DATA_RUNNER_MODE="$mode" DATA_SCRIPT="$file" EXPECTED_SHA="$SHA" CONFIRM_PROJECT_REF="$PRD" SUPABASE_DATA_RUNNER_DB_URL="$URL" bash "$WORK/tool/scripts/data-runner.sh" 2>&1; }
before="$(state) $(q "select md5(string_agg(coalesce(offer,''),'|' order by id)) from public.projects")"
for f in decoy commit forged inside rollback; do
  for m in dry-run apply; do refused "nothing was kept" nofilter $m scripts/data/escape-$f.sql; must [ "$(state) $(q "select md5(string_agg(coalesce(offer,''),'|' order by id)) from public.projects")" = "$before" ]; done
  refused "DATA-RUNNER REFUSED" go dry-run scripts/data/escape-$f.sql; if grep -q "Guards passed" <<<"$REFUSAL"; then echo "FAIL: the filter let escape-$f through"; exit 1; fi
done
refused "data_run_already_logged" nofilter apply scripts/data/escape-second-line.sql
refused "message hidden" nofilter dry-run scripts/data/name.sql; if grep -q "1000000" <<<"$REFUSAL"; then echo "FAIL: a company's number in the journal"; exit 1; fi
out="$(nofilter apply scripts/data/escape-late.sql)"; must grep -q "Done" <<<"$out"
must [ "$(q "select count(*) from public.events where payload->>'sha'='$ONE'")" = 0 ]
out="$(nofilter apply scripts/data/escape-author.sql)"; must grep -q "Done" <<<"$out"; must [ "$(q "select count(*) from public.events where kind='data_script.run' and actor_id is distinct from '$OWNER'")" = 0 ]
for f in escape-second-line escape-late escape-author name; do refused "DATA-RUNNER REFUSED" go dry-run scripts/data/$f.sql; if grep -q "Guards passed" <<<"$REFUSAL"; then echo "FAIL: the filter let $f through"; exit 1; fi; done
pass "T  even without the filter, a script cannot commit, forge an audit line nor leave the transaction"

# R
refused "data_runner_wrong_role" go dry-run scripts/demo/agence-ia-rename.sql SUPABASE_DATA_RUNNER_DB_URL="postgresql://postgres@127.0.0.1:$PORT/postgres"
pass "R  connected as another role: refused"

# L
( "${ADMIN[@]}" -c "begin; select pg_advisory_xact_lock(hashtextextended('prospectos:data-runner',0)); select pg_sleep(4); commit;" >/dev/null ) & sleep 1
refused "data_run_in_progress" go dry-run scripts/demo/agence-ia-rename.sql; wait
pass "L  one run at a time"

# B
as(){ env PGOPTIONS="-c client_min_messages=warning" psql "$URL" -X -q -v ON_ERROR_STOP=1 -tAc "$1"; }
for s in "create table public.x(id int)" "create schema x" "alter table public.projects add x int" "drop table public.prospects" "truncate public.prospects" "delete from public.prospects" "select * from auth.users" "select count(*) from public.account_entitlements" \
  "insert into public.signals(organization_id) values('$ORG')" "insert into public.events(kind) values('x')" "set role authenticated" "set role service_role" "set role postgres" "set session authorization postgres" "copy public.projects(id) to program 'id'" "update public.projects set is_demo=false" "select public.save_signals('$IA',null,'[]')"; do
  if out="$(as "$s" 2>&1)"; then echo "FAIL: accepted by the database: $s"; exit 1; fi
  grep -qE "permission denied|must be owner|must be superuser|does not exist" <<<"$out" || { echo "FAIL (wrong reason) $s: $out"; exit 1; }
done
pass "B  the database itself refuses structure, deletion, accounts, payment and another role"
echo "PASS: the runner of data scripts holds on a real PostgreSQL"
