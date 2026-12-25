#!/usr/bin/env bash
# Turn one feature on (K7):   sudo bash scripts/enable.sh <item>      Turn it off:   scripts/disable.sh <item>
# Asks for the keys it needs (secrets are not shown), keeps a dated copy of the env file, restarts, and checks.
# ENV_FILE and SKIP_RESTART=1 exist for the tests.
set -euo pipefail
umask 077
MODE=${GOLIVE_MODE:-on}
ITEM=${1:-}
ENV_FILE=${ENV_FILE:-/etc/usam-language.env}
SERVICE=${SERVICE:-usam-language}
cd "$(dirname "$0")/.."
tool() { node scripts/golive.mjs "$@"; }
[ -n "$ITEM" ] || { echo "Use: $0 <item>. Items: $(tool ids)"; exit 1; }
[ -r "$ENV_FILE" ] && [ -w "$ENV_FILE" ] || { echo "Cannot change $ENV_FILE. Run it with sudo."; exit 1; }

WORK=$(mktemp); trap 'rm -f "$WORK"' EXIT
cat "$ENV_FILE" > "$WORK"
KEYS=$(tool keys "$ITEM" "$WORK")
if [ "$MODE" = on ] && [ -n "$KEYS" ]; then
  while IFS='|' read -r -u 3 name kind need has fallback label; do
    hint=""
    [ "$has" = has ] && hint=" (Enter keeps the current one)"
    [ "$has" = none ] && [ -n "$fallback" ] && hint=" (Enter for $fallback)"
    [ "$has" = none ] && [ "$need" = optional ] && [ -z "$fallback" ] && hint=" (optional, Enter to skip)"
    value=""
    if [ "$kind" = secret ]; then read -r -s -p "$label$hint: " value || true; echo; else read -r -p "$label$hint: " value || true; fi
    [ -z "$value" ] && [ "$has" = none ] && value=$fallback
    export "GOLIVE_$name=$value"
  done 3<<< "$KEYS"
fi
tool "$MODE" "$ITEM" "$WORK"

BACKUP="$ENV_FILE.bak-$(date +%Y%m%d-%H%M%S)-$$"
cp -p "$ENV_FILE" "$BACKUP"
echo "Backup: $BACKUP"
cat "$WORK" > "$ENV_FILE"
undo() { cat "$BACKUP" > "$ENV_FILE"; [ -n "${SKIP_RESTART:-}" ] || systemctl restart "$SERVICE"; echo "Put back the settings from before."; exit 1; }
if [ -z "${SKIP_RESTART:-}" ]; then
  PORT=$(sed -n 's/^PORT=//p' "$ENV_FILE" | tail -1); PORT=${PORT:-4100}
  systemctl restart "$SERVICE" || undo
  ready=""
  for _ in $(seq 1 45); do curl -fsS "http://127.0.0.1:$PORT/api/ready" 2>/dev/null | grep -q '"ready":true' && { ready=1; break; }; sleep 2; done
  [ -n "$ready" ] || { echo "The site did not come back."; undo; }
fi
tool check "$ITEM" "$MODE" "$ENV_FILE"
