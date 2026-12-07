#!/bin/sh
# Write the member's customer profiles to the GOAT office (replaces the whole list).
# Usage: sh /workspace/goat-office/customers.sh <json-file>      or      ... | sh /workspace/goat-office/customers.sh -
# The JSON is {"bot":"researcher","customers":[{"id":"...","name":"..."}]}; see the goat-office-report skill.
set -eu
ENV_FILE="${GOAT_OFFICE_ENV:-/workspace/goat-office/env}"
[ -f "$ENV_FILE" ] || { echo "goat-office: $ENV_FILE is missing. Ask the Lead to run the goat-office-setup skill." >&2; exit 2; }
. "$ENV_FILE"
[ -n "${OFFICE_URL:-}" ] && [ -n "${BOT_KEY:-}" ] || { echo "goat-office: OFFICE_URL or BOT_KEY is empty in $ENV_FILE" >&2; exit 2; }
[ $# -ge 1 ] || { echo "usage: customers.sh <json-file | ->" >&2; exit 2; }
if [ "$1" = "-" ]; then DATA=@-; else [ -f "$1" ] || { echo "goat-office: $1 is not a file" >&2; exit 2; }; DATA="@$1"; fi
OUT="${TMPDIR:-/tmp}/goat-office-customers.$$"
code=$(curl -sS -o "$OUT" -w '%{http_code}' -X PUT "$OFFICE_URL/api/customers" \
  -H "Authorization: Bearer $BOT_KEY" -H 'Content-Type: application/json' --data-binary "$DATA") || { echo "goat-office: could not reach $OFFICE_URL" >&2; exit 1; }
echo "$code"
case "$code" in
  2*) rm -f "$OUT"; exit 0 ;;
  *) cat "$OUT" >&2; rm -f "$OUT"; exit 1 ;;
esac
