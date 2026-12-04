#!/bin/sh
# Send one status report to the member's GOAT office.
# Usage: sh /workspace/goat-office/report.sh '<json>'
set -eu
ENV_FILE="${GOAT_OFFICE_ENV:-/workspace/goat-office/env}"
[ -f "$ENV_FILE" ] || { echo "goat-office: $ENV_FILE is missing. Ask the Lead to run the goat-office-setup skill." >&2; exit 2; }
. "$ENV_FILE"
[ -n "${OFFICE_URL:-}" ] && [ -n "${BOT_KEY:-}" ] || { echo "goat-office: OFFICE_URL or BOT_KEY is empty in $ENV_FILE" >&2; exit 2; }
[ $# -ge 1 ] || { echo "usage: report.sh '<json>'" >&2; exit 2; }
OUT="${TMPDIR:-/tmp}/goat-office-report.$$"
code=$(curl -sS -o "$OUT" -w '%{http_code}' -X POST "$OFFICE_URL/api/report" \
  -H "Authorization: Bearer $BOT_KEY" -H 'Content-Type: application/json' --data-binary "$1") || { echo "goat-office: could not reach $OFFICE_URL" >&2; exit 1; }
echo "$code"
case "$code" in
  2*) rm -f "$OUT"; exit 0 ;;
  *) cat "$OUT" >&2; rm -f "$OUT"; exit 1 ;;
esac
