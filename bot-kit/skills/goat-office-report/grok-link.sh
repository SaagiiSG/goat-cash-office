#!/bin/sh
# Save a bot's Grok link in the office, so its "approve in Grok" button opens that bot's Grok chat.
# The member gets the link in Grok: click the bot's name, Share, then Copy link.
# Usage: sh /workspace/goat-office/grok-link.sh <bot id> '<grok link>'
set -eu
ENV_FILE="${GOAT_OFFICE_ENV:-/workspace/goat-office/env}"
[ -f "$ENV_FILE" ] || { echo "goat-office: $ENV_FILE is missing. Ask the Lead to run the goat-office-setup skill." >&2; exit 2; }
. "$ENV_FILE"
[ $# -eq 2 ] || { echo "usage: grok-link.sh <bot id> '<grok link>'" >&2; exit 2; }
OUT="${TMPDIR:-/tmp}/goat-office-grok-link.$$"
code=$(curl -sS -o "$OUT" -w '%{http_code}' -X PUT "$OFFICE_URL/api/grok-links" \
  -H "Authorization: Bearer $BOT_KEY" -H 'Content-Type: application/json' \
  --data-binary "{\"bot\":\"$1\",\"link\":\"$2\"}") || { echo "goat-office: could not reach $OFFICE_URL" >&2; exit 1; }
echo "$code"
case "$code" in
  2*) cat "$OUT"; echo; rm -f "$OUT"; exit 0 ;;
  *) cat "$OUT" >&2; rm -f "$OUT"; exit 1 ;;
esac
