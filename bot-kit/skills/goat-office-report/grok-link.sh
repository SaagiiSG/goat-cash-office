#!/bin/sh
# Save a bot's Grok id in the office, so talking to it and its "approve in Grok" button open that bot's Grok chat.
# Pass the bot's own Grok bot id (the folder name in /home/box/agent-data/agents/<id>/profile.json). A Grok Share
# link or a grokbot:// link works too; the office keeps only the id either way.
# Usage: sh /workspace/goat-office/grok-link.sh <office bot id> '<grok bot id or link>'
set -eu
ENV_FILE="${GOAT_OFFICE_ENV:-/workspace/goat-office/env}"
[ -f "$ENV_FILE" ] || { echo "goat-office: $ENV_FILE is missing. Ask the Lead to run the goat-office-setup skill." >&2; exit 2; }
. "$ENV_FILE"
[ $# -eq 2 ] || { echo "usage: grok-link.sh <office bot id> '<grok bot id or link>'" >&2; exit 2; }
OUT="${TMPDIR:-/tmp}/goat-office-grok-link.$$"
code=$(curl -sS -o "$OUT" -w '%{http_code}' -X PUT "$OFFICE_URL/api/grok-links" \
  -H "Authorization: Bearer $BOT_KEY" -H 'Content-Type: application/json' \
  --data-binary "{\"bot\":\"$1\",\"link\":\"$2\"}") || { echo "goat-office: could not reach $OFFICE_URL" >&2; exit 1; }
echo "$code"
case "$code" in
  2*) cat "$OUT"; echo; rm -f "$OUT"; exit 0 ;;
  *) cat "$OUT" >&2; rm -f "$OUT"; exit 1 ;;
esac
