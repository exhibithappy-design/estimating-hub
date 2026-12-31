#!/usr/bin/env bash
set -euo pipefail
# Only the dedicated local throwaway PostgreSQL server; never inherit Cloud connection variables.
export PGHOST=/tmp/past-five-socket PGPORT=55434 PGUSER=nobody PGDATABASE="past_five_test_$$" PGSSLMODE=disable
psql -d postgres -v ON_ERROR_STOP=1 -c "CREATE DATABASE $PGDATABASE"
trap 'psql -d postgres -c "DROP DATABASE $PGDATABASE" >/dev/null' EXIT
python3 tools/past-five-fixes-setup.py
psql -v ON_ERROR_STOP=1 -f /tmp/past-five-setup.sql -f tools/past-five-fixes-check.sql
