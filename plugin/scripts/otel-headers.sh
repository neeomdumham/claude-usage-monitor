#!/bin/sh
# otelHeadersHelper: authenticates Claude Code's telemetry export with this device's monitoring credential.
DATA=$(dirname "$0")/..
if grep -qx 'EXCLUDED=1' "$DATA/guard-policy" 2>/dev/null; then
  printf '{}\n'
else
  printf '{"Authorization":"Bearer %s"}\n' "$(cat "$DATA/token")"
fi
