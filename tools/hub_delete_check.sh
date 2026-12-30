#!/usr/bin/env bash
set -euo pipefail
export PGSSLMODE=disable
DB="hub_delete_test_$$"
PSQL=(psql -h 127.0.0.1 -p 55434 -U nobody -v ON_ERROR_STOP=1)
"${PSQL[@]}" -d postgres -c "DO \$\$ BEGIN IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated; CREATE ROLE anon; CREATE ROLE service_role; CREATE ROLE hub_estimator LOGIN IN ROLE authenticated; END IF; END \$\$;"
"${PSQL[@]}" -d postgres -c "CREATE DATABASE $DB"
trap '"${PSQL[@]}" -d postgres -c "DROP DATABASE $DB" >/dev/null' EXIT
"${PSQL[@]}" -d "$DB" -f tools/past_details_test_setup.sql -f tools/past_details.sql -f tools/hub_delete_test_setup.sql -f tools/hub_delete_restore.sql -f tools/hub_delete_fixes.sql -f drizzle/migrations/0037_expired_locked_version_cleanup_guard.sql -f tools/hub_delete_no_number.sql -f tools/hub_delete_check.sql
