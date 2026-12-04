#!/bin/sh
# Read or update the member's business card in the GOAT office.
# Usage: sh /workspace/goat-office/card.sh get
#        sh /workspace/goat-office/card.sh put '{"facts":{"sell":"...","revenueUsd":3000}}'
set -eu
ENV_FILE="${GOAT_OFFICE_ENV:-/workspace/goat-office/env}"
[ -f "$ENV_FILE" ] || { echo "goat-office: $ENV_FILE is missing" >&2; exit 2; }
. "$ENV_FILE"
case "${1:-get}" in
  get) curl -sS -H "Authorization: Bearer $BOT_KEY" "$OFFICE_URL/api/card" ;;
  put) [ $# -ge 2 ] || { echo "usage: card.sh put '<json>'" >&2; exit 2; }
       curl -sS -X PUT -H "Authorization: Bearer $BOT_KEY" -H 'Content-Type: application/json' --data-binary "$2" "$OFFICE_URL/api/card" ;;
  *) echo "usage: card.sh get | card.sh put '<json>'" >&2; exit 2 ;;
esac
echo
