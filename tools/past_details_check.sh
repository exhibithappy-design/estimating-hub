#!/usr/bin/env bash
set -euo pipefail
# Only the dedicated localhost test server is accepted, never a managed Cloud connection.
export PGSSLMODE=disable
DB="past_details_test_$$"
PSQL=(psql -h 127.0.0.1 -p 55433 -U nobody -v ON_ERROR_STOP=1)
"${PSQL[@]}" -d postgres -c "CREATE DATABASE $DB"
trap '"${PSQL[@]}" -d postgres -c "DROP DATABASE $DB" >/dev/null' EXIT
TMP=$(mktemp /tmp/past-apply-XXXX.sql)
trap 'rm -f "$TMP"; "${PSQL[@]}" -d postgres -c "DROP DATABASE $DB" >/dev/null' EXIT
python3 - "$TMP" <<'PY'
import sys
s=open('drizzle/migrations/0029_past_job_reimport_same_version.sql').read()
open(sys.argv[1],'w').write(s[s.index('create or replace function public.apply_past_plan'):])
PY
"${PSQL[@]}" -d "$DB" -f tools/past_details_test_setup.sql -f "$TMP" -f tools/past_details.sql -f drizzle/migrations/0031_past_import_future_signed_guard.sql -f drizzle/migrations/0032_past_import_missing_job_numbers_separate.sql -f tools/past_details_check.sql -f tools/past_import_check.sql
