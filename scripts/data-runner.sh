#!/usr/bin/env bash
# PRODUCTION data scripts for ProspectOS (called by .github/workflows/production-data.yml; owner decisions of 22-23 Dec.
# 2026: « données de prod = script versionné + runner + mon approbation, sans exception »). Runs ONE versioned script, as
# the database role data_runner and as nobody else. Two modes (DATA_RUNNER_MODE):
#   dry-run  the script runs for real, then everything is ROLLED BACK: the figures are true, nothing is kept.
#   apply    the same, committed, with one line in the audit trail (data_runner.log_run): script, commit, figures, role.
#
# Barriers, in this order:
#  1. guards, before any connection: the project, the connection string (this project only, user data_runner only, port
#     5432 only, sslmode mandatory on GitHub), the full commit SHA, the folder of the script;
#  2. the text of the script (scripts/data-script-filter.mjs): one block, no structure change, no deletion, no other role;
#  3. the session: the connected role is data_runner, without privilege nor membership — otherwise nothing runs; and the
#     script is executed INSIDE a function call, where PostgreSQL itself refuses to commit or to roll back: whatever its
#     text, it can never leave the transaction of the runner;
#  4. the rights and policies of the role (099): demo projects of one organization, no deletion, no account, no payment.
#     This one is the real barrier; the others only stop mistakes earlier.
#
# The journal of the run shows figures only. An error shows its code, and its message only when it cannot quote data.
# The connection string is never printed.
set -euo pipefail

PRODUCTION_REF="vptqxhlxwiljfbkybqej"
STAGING_REF="ggilyurgopsjrpnvxovl"
ROLE="data_runner"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
TARGET="$(cd "${DATA_RUNNER_TARGET:-$ROOT}" && pwd)"
ON_GITHUB=0; [ "${GITHUB_ACTIONS:-}" = "true" ] && ON_GITHUB=1
fail(){ echo "DATA-RUNNER REFUSED: $*" >&2; exit 1; }

# ——— 1. guards (no connection yet) ———
MODE="${DATA_RUNNER_MODE:-}"
case "$MODE" in dry-run|apply) ;; *) fail "DATA_RUNNER_MODE must be dry-run or apply";; esac
[ "${CONFIRM_PROJECT_REF:-}" = "$PRODUCTION_REF" ] || fail "confirm_project_ref must be exactly the production project ref"
[ -z "${SUPABASE_ACCESS_TOKEN:-}${SUPABASE_PRODUCTION_DB_URL:-}${SUPABASE_STAGING_DB_URL:-}" ] || fail "no other secret may reach this runner"
URL="${SUPABASE_DATA_RUNNER_DB_URL:-}"
[ -n "$URL" ] || fail "SUPABASE_DATA_RUNNER_DB_URL is empty (secret of the Environment prospectos-data)"
case "$URL" in *"$STAGING_REF"*) fail "the connection string mentions the staging project";; esac
re='^postgres(ql)?://([^:@/?#]+)(:[^@]*)?@([^:/?#]+)(:([0-9]+))?/([A-Za-z0-9_]+)(\?(.*))?$'
[[ "$URL" =~ $re ]] || fail "connection string is not a plain postgresql://user[:password]@host[:port]/db URL"
DB_USER="${BASH_REMATCH[2]}"; DB_HOST="${BASH_REMATCH[4]}"; DB_PORT="${BASH_REMATCH[6]:-5432}"; DB_QUERY="${BASH_REMATCH[9]:-}"
SSL=""
if [ -n "$DB_QUERY" ]; then
  case "$DB_QUERY" in sslmode=require|sslmode=verify-full|sslmode=verify-ca) SSL="$DB_QUERY";; *) fail "only sslmode may be set in the query string";; esac
fi
[ "$ON_GITHUB" = 0 ] || [ -n "$SSL" ] || fail "sslmode=require (or verify-*) is mandatory on GitHub runners"
LOCAL_TEST=0; if [ "${DATA_RUNNER_ALLOW_LOCALHOST:-}" = "1" ] && [ "$ON_GITHUB" = 0 ]; then LOCAL_TEST=1; fi
if [ "$DB_HOST" = "db.$PRODUCTION_REF.supabase.co" ]; then [ "$DB_USER" = "$ROLE" ] || fail "the database user must be $ROLE"
elif [[ "$DB_HOST" =~ ^aws-[0-9]+-[a-z0-9-]+\.pooler\.supabase\.com$ ]]; then [ "$DB_USER" = "$ROLE.$PRODUCTION_REF" ] || fail "the pooler user must be $ROLE.$PRODUCTION_REF"
elif [ "$LOCAL_TEST" = 1 ] && [ "$DB_HOST" = "127.0.0.1" ]; then :
else fail "host is not the production project"; fi
# 5432: a direct or « session » connection; 6543 (« transaction » pooler) does not keep a session.
[ "$LOCAL_TEST" = 1 ] || [ "$DB_PORT" = "5432" ] || fail "the port must be 5432 (session connection)"
HEAD_SHA="$(git -C "$TARGET" rev-parse HEAD 2>/dev/null || echo unknown)"
[[ "${EXPECTED_SHA:-}" =~ ^[0-9a-f]{40}$ ]] || fail "EXPECTED_SHA must be a full 40-character commit SHA"
[ "$EXPECTED_SHA" = "$HEAD_SHA" ] || fail "checked-out commit $HEAD_SHA is not the expected commit $EXPECTED_SHA"
SCRIPT="${DATA_SCRIPT:-}"
[[ "$SCRIPT" =~ ^scripts/(demo|data)/[a-z0-9-]{1,80}\.sql$ ]] || fail "DATA_SCRIPT must be a .sql file of scripts/demo or scripts/data"
FILE="$TARGET/$SCRIPT"
[ -f "$FILE" ] && [ ! -L "$FILE" ] || fail "$SCRIPT is not a file of this commit"
[ "$(git -C "$TARGET" rev-parse "HEAD:$SCRIPT" 2>/dev/null)" = "$(git -C "$TARGET" hash-object --no-filters "$FILE")" ] || fail "$SCRIPT differs from the commit"

# ——— 2. the text of the script ———
node "$ROOT/scripts/data-script-filter.mjs" "$FILE"
echo "Guards passed: production project $PRODUCTION_REF, role $ROLE, mode $MODE, commit $HEAD_SHA, script $SCRIPT (md5 $(md5sum "$FILE" | cut -d' ' -f1))"
if [ "${DATA_RUNNER_GUARD_ONLY:-}" = "1" ]; then echo "Guard-only mode: no connection made."; exit 0; fi

# ——— 3. one session, one transaction ———
WORK="$(mktemp -d)"; chmod 700 "$WORK"; trap 'rm -rf "$WORK"' EXIT
export PGCONNECT_TIMEOUT=15 PGAPPNAME="prospectos-data-runner"
PSQL=(psql "$URL" -X -q -v ON_ERROR_STOP=1 -v VERBOSITY=verbose)
COUNTS="select project_id||' '||what||' '||n from data_runner.counts() order by project_id,what;"
END="commit;"; [ "$MODE" = "dry-run" ] && END="rollback;"
cp "$FILE" "$WORK/script.sql"
{
  echo "\\pset format unaligned"; echo "\\pset tuples_only on"
  echo "begin;"
  echo "set local client_min_messages=error;"
  echo "do \$who\$ begin if session_user<>'$ROLE' or current_user<>'$ROLE' or exists(select 1 from pg_catalog.pg_roles r where r.rolname='$ROLE' and (r.rolsuper or r.rolbypassrls or r.rolcreaterole or r.rolcreatedb or r.rolreplication))"
  echo "  or exists(select 1 from pg_catalog.pg_auth_members m join pg_catalog.pg_roles r on r.oid=m.member where r.rolname='$ROLE') then raise exception 'data_runner_wrong_role'; end if; end \$who\$;"
  echo "select data_runner.start_run() \\g /dev/null"
  echo "\\o $WORK/before"; echo "$COUNTS"; echo "\\o /dev/null"
  # The text travels as a value (psql quotes it), never as commands of this file.
  echo "\\set data_script \`cat '$WORK/script.sql'\`"
  echo "select set_config('data_runner.script',:'data_script',true) \\g /dev/null"
  echo "do \$run\$ begin execute current_setting('data_runner.script'); end \$run\$;"
  # Nothing may wait for the commit: what is left to run runs now, before the figures.
  echo "close all; set constraints all immediate;"
  echo "\\o $WORK/after"; echo "$COUNTS"; echo "\\o /dev/null"
  if [ "$MODE" = "apply" ]; then
    echo "select data_runner.log_run('$SCRIPT','$HEAD_SHA','apply',coalesce((select jsonb_agg(jsonb_build_object('project_id',c.project_id,'what',c.what,'n',c.n) order by c.project_id,c.what) from data_runner.counts() c),'[]'::jsonb));"
  fi
  echo "$END"
} > "$WORK/run.sql"

rc=0; "${PSQL[@]}" -f "$WORK/run.sql" >/dev/null 2>"$WORK/err" || rc=$?
if [ "$rc" != 0 ]; then
  # Only the code, and the message when it is one of ours or names a table refused: any other message may quote a value
  # (« relation "…" does not exist » would show a company, and the journal of a public repository is public).
  line="$(grep -m1 -oE '(ERROR|FATAL): +[0-9A-Z]{5}: .*' "$WORK/err" || true)"
  if [ -z "$line" ]; then echo "No answer from the database (connection refused, lost, or wrong password)." >&2
  else
    code="$(sed -E 's/^[A-Z]+: +([0-9A-Z]{5}): .*/\1/' <<<"$line")"; msg="$(sed -E 's/^[A-Z]+: +[0-9A-Z]{5}: //' <<<"$line")"
    if [[ "$msg" =~ ^[a-z0-9_]{1,60}$ || "$msg" =~ ^permission\ denied\ for\ (table|schema|function|sequence|view)\ [a-z0-9_]+$ || "$msg" =~ ^new\ row\ violates\ row-level\ security\ policy\ for\ table\ \"[a-z0-9_]+\"$ ]]; then echo "Error $code: $msg" >&2
    else echo "Error $code (message hidden: it could quote a company)." >&2; fi
  fi
  if [ "$MODE" = "apply" ] && [ -z "$line" ]; then fail "$SCRIPT: the answer was lost. Do not run it again: read the audit trail (data_script.run) first"; fi
  fail "$SCRIPT stopped: nothing was kept"
fi

# ——— 4. the figures, project by project ———
echo "Figures by demo project (before → after):"
join -a1 -a2 -e 0 -o 0,1.2,2.2 <(sed -E 's/^([^ ]+) ([^ ]+) /\1|\2 /' "$WORK/before" | LC_ALL=C sort) <(sed -E 's/^([^ ]+) ([^ ]+) /\1|\2 /' "$WORK/after" | LC_ALL=C sort) \
  | while read -r key a b; do printf '  %s  %-18s %s → %s%s\n' "${key%%|*}" "${key##*|}" "$a" "$b" "$([ "$a" = "$b" ] || echo '   *')"; done
if [ "$MODE" = "dry-run" ]; then echo "Dry run done: the script would run cleanly; everything was rolled back, nothing was kept."; exit 0; fi

# After the commit, the figures are read again: what is announced is what is stored.
{ echo "\\pset format unaligned"; echo "\\pset tuples_only on"; echo "$COUNTS"; } > "$WORK/again.sql"
"${PSQL[@]}" -f "$WORK/again.sql" > "$WORK/stored" 2>/dev/null || fail "applied, but the figures could not be read again: read the audit trail (data_script.run)"
cmp -s "$WORK/after" "$WORK/stored" || fail "applied, but the stored figures differ from the announced ones: check by hand"
echo "Done: $SCRIPT applied and written in the audit trail (commit $HEAD_SHA)."
