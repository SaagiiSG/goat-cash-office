#!/bin/sh
# Register a bot's own office inbox webhook, so office chat for that bot goes straight to it.
# Usage: sh /workspace/goat-office/hook.sh <bot id> '<webhook url>' '<webhook key>'
set -eu
ENV_FILE="${GOAT_OFFICE_ENV:-/workspace/goat-office/env}"
[ -f "$ENV_FILE" ] || { echo "goat-office: $ENV_FILE is missing. Ask the Lead to run the goat-office-setup skill." >&2; exit 2; }
. "$ENV_FILE"
[ $# -eq 3 ] || { echo "usage: hook.sh <bot id> '<webhook url>' '<webhook key>'" >&2; exit 2; }
OUT="${TMPDIR:-/tmp}/goat-office-hook.$$"
code=$(curl -sS -o "$OUT" -w '%{http_code}' -X PUT "$OFFICE_URL/api/hooks" \
  -H "Authorization: Bearer $BOT_KEY" -H 'Content-Type: application/json' \
  --data-binary "{\"bot\":\"$1\",\"url\":\"$2\",\"key\":\"$3\"}") || { echo "goat-office: could not reach $OFFICE_URL" >&2; exit 1; }
echo "$code"
case "$code" in
  2*) cat "$OUT"; echo; rm -f "$OUT"; exit 0 ;;
  *) cat "$OUT" >&2; rm -f "$OUT"; exit 1 ;;
esac
