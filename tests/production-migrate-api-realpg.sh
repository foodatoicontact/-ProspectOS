#!/usr/bin/env bash
# The production migration runner over the Supabase Management API transport (owner decision, 13 Dec. 2026: a scoped
# access token instead of the database password), against a REAL local PostgreSQL behind a LOCAL fake of the "run a
# query" endpoint (tests/fake-supabase-sql-api.cjs, same behaviour as the real endpoint checked on staging: one
# message, one transaction, first error stops everything). Throwaway cluster and fixtures; nothing else is touched.
#  D  dry-run: migration + check run then rolled back — no object, no history row.
#  A  apply: applied, checked, recorded with the EXACT file text (md5 incl. final newline) by the production runner,
#     the md5 re-read from the history after the request.
#  R  an already recorded migration is refused before anything is sent.
#  X  a failing migration after a good one: the good one kept, the failing one leaves nothing, the run stops.
#  K  a failing check rolls its migration back.
#  L  another run holding the lock → refused.
#  C  connection lost: request lost before the database → "NOT applied"; answer lost after commit → the history shows
#     it applied, the run stops; never resent.
#  T  target fixed: confirm ref of staging refused; API address override refused on GitHub and unless local; every
#     request reached /v1/projects/<production ref>/database/query only.
#  K2 token: empty, classic (non-scoped) refused; present in the staging step refused; never printed.
#  S  verify-staging (psql, staging) still required with the same md5: a different staging record → refused.
#  P  the psql transport is off by default and still works when explicitly enabled.
set -euo pipefail
PGBIN="${PGBIN:-$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1)}"
[ -x "$PGBIN/postgres" ] || { echo "SKIPPED: no local PostgreSQL server binaries"; exit 0; }
command -v jq >/dev/null && command -v curl >/dev/null || { echo "SKIPPED: jq and curl are needed"; exit 0; }
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
WORK="$(mktemp -d)"; PORT=$(( 20000 + RANDOM % 20000 )); APORT=$(( PORT + 1 )); STG=ggilyurgopsjrpnvxovl; PRD=vptqxhlxwiljfbkybqej
RUN=(); if [ "$(id -u)" = 0 ]; then chown -R postgres "$WORK"; RUN=(runuser -u postgres --); fi
API_PID=""
cleanup(){ [ -z "$API_PID" ] || kill "$API_PID" 2>/dev/null || true; "${RUN[@]}" "$PGBIN/pg_ctl" -D "$WORK/data" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$WORK"; }
trap cleanup EXIT
"${RUN[@]}" "$PGBIN/initdb" -D "$WORK/data" -A trust -U postgres >/dev/null
"${RUN[@]}" "$PGBIN/pg_ctl" -D "$WORK/data" -o "-p $PORT -k $WORK -c listen_addresses=127.0.0.1" -l "$WORK/log" start -w >/dev/null
export PGOPTIONS="-c client_min_messages=warning"
ADMIN=(psql -X -q -v ON_ERROR_STOP=1 -h "$WORK" -p "$PORT" -U postgres)
"${ADMIN[@]}" -d postgres -c "create role \"postgres.$STG\" login superuser" -c "create role \"postgres.$PRD\" login superuser" -c "create database stg" -c "create database prd"
for d in stg prd; do "${ADMIN[@]}" -d "$d" -c "create schema supabase_migrations; create table supabase_migrations.schema_migrations(version text primary key,statements text[],name text,created_by text)"; done
q(){ "${ADMIN[@]}" -d "$1" -tAc "$2"; }
pass(){ echo "PASS  $1"; }
must(){ "$@" || { echo "FAIL: $*"; exit 1; }; }
refused(){ local pat="$1"; shift; local out; if out="$("$@" 2>&1)"; then echo "FAIL (not refused): $*"; echo "$out"; exit 1; fi; grep -q -- "$pat" <<<"$out" || { echo "FAIL (wrong reason, wanted $pat): $out"; exit 1; }; }

# The fake API, in front of the "production" database.
API="$WORK/api"; mkdir -p "$API"; TOKEN="sbp_fc$(od -An -N20 -tx1 /dev/urandom | tr -d ' \n')"
printf '%s' "$TOKEN" > "$API/token"
printf '["psql","-X","-q","-v","ON_ERROR_STOP=1","-h","%s","-p","%s","-U","postgres","-d","prd"]' "$WORK" "$PORT" > "$API/psql.json"
node "$ROOT/tests/fake-supabase-sql-api.cjs" "$APORT" "$API" & API_PID=$!
for _ in $(seq 50); do curl -s -o /dev/null "http://127.0.0.1:$APORT/" && break; sleep 0.1; done

# Fixtures (git directory).
T="$WORK/target"; mkdir -p "$T/db/migrations/checks"
printf -- '-- fixture\nbegin;\ncreate table public.fx_alpha(id int);\ncomment on table public.fx_alpha is $c$it''s a $$ test$c$;\ncommit;\n' > "$T/db/migrations/901_fixture_alpha.sql"
printf -- '-- fixture with a check\nbegin;\ncreate table public.fx_beta(id int);\ncommit;\n' > "$T/db/migrations/902_fixture_beta.sql"
printf -- "do \$v\$ begin if to_regclass('public.fx_beta') is null then raise exception 'check 902'; end if; end \$v\$;\n" > "$T/db/migrations/checks/902_fixture_beta.sql"
printf -- '-- fails halfway\nbegin;\ncreate table public.fx_gamma(id int);\nselect 1/0;\ncommit;\n' > "$T/db/migrations/903_fixture_gamma.sql"
printf -- '-- its check fails\nbegin;\ncreate table public.fx_delta(id int);\ncommit;\n' > "$T/db/migrations/904_fixture_delta.sql"
printf -- "do \$v\$ begin raise exception 'check 904 refuses'; end \$v\$;\n" > "$T/db/migrations/checks/904_fixture_delta.sql"
printf -- '-- lost answer\nbegin;\ncreate table public.fx_eps(id int);\ncommit;\n' > "$T/db/migrations/905_fixture_eps.sql"
git -C "$T" init -q && git -C "$T" -c user.email=t@t -c user.name=t add -A && git -C "$T" -c user.email=t@t -c user.name=t commit -qm fixtures
chmod -R a+rX "$WORK"

SCRIPT="$ROOT/scripts/production-migrate.sh"
SURL="postgresql://postgres.$STG@127.0.0.1:$PORT/stg"; PURL="postgresql://postgres.$PRD@127.0.0.1:$PORT/prd"
# Production steps: api transport, token, local API address. verify-staging: psql, staging URL, NO token.
mig(){ local mode="$1" list="$2"; shift 2; env -u GITHUB_ACTIONS PRODUCTION_MIGRATE_TARGET="$T" PRODUCTION_MIGRATE_MODE="$mode" MIGRATIONS="$list" \
  CONFIRM_PROJECT_REF="$PRD" SUPABASE_ACCESS_TOKEN="$TOKEN" PRODUCTION_MIGRATE_API_BASE="http://127.0.0.1:$APORT" "$@" bash "$SCRIPT" 2>&1; }
vs(){ env -u GITHUB_ACTIONS PRODUCTION_MIGRATE_ALLOW_LOCALHOST=1 PRODUCTION_MIGRATE_TARGET="$T" PRODUCTION_MIGRATE_MODE=verify-staging MIGRATIONS="$1" \
  CONFIRM_PROJECT_REF="$STG" SUPABASE_STAGING_DB_URL="$SURL" "${@:2}" bash "$SCRIPT" 2>&1; }
md5f(){ md5sum "$T/db/migrations/$1.sql" | cut -d' ' -f1; }
stg_record(){ echo "insert into supabase_migrations.schema_migrations values('$(date +%s%N)',array[left(:'f',-1)],'$1','$3');" | "${ADMIN[@]}" -d stg -v f="$(cat "$2"; printf x)" -f -; }

# D
out="$(mig dry-run 901_fixture_alpha,902_fixture_beta)"; must grep -q "Dry run done" <<<"$out"; must grep -q "ROLLED BACK" <<<"$out"
must grep -q "transport api" <<<"$out"
must [ "$(q prd "select count(*) from pg_tables where tablename like 'fx_%'")" = 0 ]
must [ "$(q prd "select count(*) from supabase_migrations.schema_migrations")" = 0 ]
pass "D  dry-run over the API: ran, then nothing kept"

# A
out="$(mig apply 901_fixture_alpha,902_fixture_beta)"; must grep -q "Done: 2 migration" <<<"$out"; must grep -q "md5 $(md5f 901_fixture_alpha) verified" <<<"$out"
must [ "$(q prd "select count(*) from pg_tables where tablename in ('fx_alpha','fx_beta')")" = 2 ]
must [ "$(q prd "select string_agg(name||':'||created_by,',' order by name) from supabase_migrations.schema_migrations")" = "901_fixture_alpha:prospectos-production-migrate,902_fixture_beta:prospectos-production-migrate" ]
must [ "$(q prd "select md5(statements[1]) from supabase_migrations.schema_migrations where name='901_fixture_alpha'")" = "$(md5f 901_fixture_alpha)" ]
must [ "$(q prd "select md5(statements[1]) from supabase_migrations.schema_migrations where name='902_fixture_beta'")" = "$(md5f 902_fixture_beta)" ]
pass "A  apply over the API: exact file text recorded (final newline and \$\$ kept), md5 re-read"

# R
n0=$(wc -l < "$API/requests.log"); refused "already recorded on production" mig apply 901_fixture_alpha
must [ "$(( $(wc -l < "$API/requests.log") - n0 ))" = 1 ]   # one read of the history, nothing sent
pass "R  a recorded migration is refused before anything is sent"

# X
"${ADMIN[@]}" -d prd -c "delete from supabase_migrations.schema_migrations; drop table public.fx_alpha, public.fx_beta"
refused "division by zero" mig apply 901_fixture_alpha,903_fixture_gamma,902_fixture_beta
must [ "$(q prd "select string_agg(tablename,',' order by tablename) from pg_tables where tablename like 'fx_%'")" = "fx_alpha" ]
must [ "$(q prd "select string_agg(name,',') from supabase_migrations.schema_migrations")" = "901_fixture_alpha" ]
pass "X  a failing migration leaves nothing and stops the run; the previous one is kept"

# K
refused "check 904 refuses" mig apply 904_fixture_delta
must [ "$(q prd "select count(*) from pg_tables where tablename='fx_delta'")" = 0 ]
pass "K  a failing check rolls its migration back"

# L
"${ADMIN[@]}" -d prd -c "select pg_advisory_lock(hashtextextended('prospectos:production-migrations',0)); select pg_sleep(4)" >/dev/null & LOCK_PID=$!
sleep 1; refused "LOCKED" mig apply 902_fixture_beta; wait "$LOCK_PID"
must [ "$(q prd "select count(*) from pg_tables where tablename='fx_beta'")" = 0 ]
pass "L  another run holding the lock → refused"

# C
touch "$API/lose-request"; refused "NOT applied" mig apply 902_fixture_beta
must [ "$(q prd "select count(*) from pg_tables where tablename='fx_beta'")" = 0 ]
touch "$API/lose-answer"; out="$(mig apply 905_fixture_eps,902_fixture_beta || true)"
must grep -q "905_fixture_eps: the answer was lost, but the history shows it APPLIED" <<<"$out"; must grep -q "stopped after 905_fixture_eps" <<<"$out"
must [ "$(q prd "select count(*) from supabase_migrations.schema_migrations where name='905_fixture_eps' and md5(statements[1])='$(md5f 905_fixture_eps)'")" = 1 ]
must [ "$(q prd "select count(*) from pg_tables where tablename='fx_beta'")" = 0 ]   # never resent, next one not sent
pass "C  lost request → NOT applied; lost answer → history says applied, run stops, nothing resent"

# T
refused "confirm_project_ref" mig apply 902_fixture_beta CONFIRM_PROJECT_REF=$STG
refused "local test switch, refused on GitHub" mig apply 902_fixture_beta GITHUB_ACTIONS=true EXPECTED_SHA="$(git -C "$T" rev-parse HEAD)"
refused "only be a local test server" mig apply 902_fixture_beta PRODUCTION_MIGRATE_API_BASE="https://api.supabase.com.evil.example"
refused "only be a local test server" mig apply 902_fixture_beta PRODUCTION_MIGRATE_API_BASE="http://127.0.0.1:$APORT/v1/projects/$STG/database/query?x="
# (the only other line is the readiness probe "GET /" sent by this test before the runner ever ran)
must [ "$(grep -v '^GET / ' "$API/requests.log" | grep -vc "^POST /v1/projects/$PRD/database/query auth=ok$" || true)" = 0 ]
must [ "$(grep -c "^POST " "$API/requests.log")" -ge 20 ]
must [ "$(grep -c 'ENDPOINT="$API_BASE/v1/projects/$PRODUCTION_REF/database/query"' "$SCRIPT")" = 1 ]
pass "T  target fixed: every request went to the production project only; other ref and address overrides refused"

# K2
refused "SUPABASE_ACCESS_TOKEN is empty" mig apply 902_fixture_beta SUPABASE_ACCESS_TOKEN=
refused "classic full-account token is refused" mig apply 902_fixture_beta SUPABASE_ACCESS_TOKEN="sbp_$(printf '0%.0s' {1..40})"
refused "must never reach the staging step" vs 902_fixture_beta SUPABASE_ACCESS_TOKEN="$TOKEN"
all="$(mig dry-run 902_fixture_beta || true; mig apply 999_unknown || true; mig apply 903_fixture_gamma || true)"
if grep -qF "$TOKEN" <<<"$all"; then echo "FAIL: token printed"; exit 1; fi
pass "K2 token: empty or classic refused, kept away from the staging step, never printed"

# S
stg_record 902_fixture_beta "$T/db/migrations/901_fixture_alpha.sql" prospectos-staging-migrate
refused "differs from this commit" vs 902_fixture_beta
"${ADMIN[@]}" -d stg -c "delete from supabase_migrations.schema_migrations"
stg_record 902_fixture_beta "$T/db/migrations/902_fixture_beta.sql" prospectos-staging-migrate
must grep -q "Staging verified" <<<"$(vs 902_fixture_beta)"
pass "S  verify-staging still demands the staging runner's record of this exact file"

# P
refused "connection string is empty" mig apply 902_fixture_beta PRODUCTION_MIGRATE_TRANSPORT=psql
must grep -q "Done: 1 migration" <<<"$(mig apply 902_fixture_beta PRODUCTION_MIGRATE_TRANSPORT=psql PRODUCTION_MIGRATE_ALLOW_LOCALHOST=1 SUPABASE_ACCESS_TOKEN= SUPABASE_PRODUCTION_DB_URL="$PURL")"
must [ "$(q prd "select created_by||':'||md5(statements[1]) from supabase_migrations.schema_migrations where name='902_fixture_beta'")" = "prospectos-production-migrate:$(md5f 902_fixture_beta)" ]
refused "must be api or psql" mig apply 902_fixture_beta PRODUCTION_MIGRATE_TRANSPORT=other
pass "P  psql transport: off by default, still works when explicitly enabled"
echo "PRODUCTION MIGRATE over the API (real PostgreSQL behind a local fake endpoint): all checks passed"
