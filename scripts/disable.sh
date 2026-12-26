#!/usr/bin/env bash
# Turn one feature off again (K7):   sudo bash scripts/disable.sh <item>      See scripts/enable.sh.
GOLIVE_MODE=off exec bash "$(dirname "$0")/enable.sh" "$@"
