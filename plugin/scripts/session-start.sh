#!/bin/sh
# usage-monitor SessionStart hook. Never blocks or fails the session: every exit is 0.
# 1) join once with the admin's invite link  2) point telemetry + status line at the monitor
# 3) bind this session to the setup-token fingerprint  4) heartbeat
. "$(dirname "$0")/lib.sh"
DATA="${CLAUDE_PLUGIN_DATA:?}"
INVITE=$(printf '%s' "${CLAUDE_PLUGIN_OPTION_INVITE:-}" | tr -d ' \r\n"\\')
# Force-installed through managed settings: the organization's join link, used only until this device has joined.
# Not in Claude Code cloud sessions: each is a fresh container that would join as yet another device.
[ "${CLAUDE_CODE_REMOTE:-}" = true ] && [ -z "$INVITE" ] && [ ! -s "$DATA/token" ] && exit 0
[ -n "$INVITE" ] || [ -s "$DATA/token" ] || INVITE=$(printf '%s' "${USAGE_MONITOR_JOIN_LINK:-}" | tr -d ' \r\n"\\')
# Single source of truth: the release job checks the tag against plugin.json too.
VERSION=plugin-$(sed -n 's/.*"version" *: *"\([^"]*\)".*/\1/p' "$HERE/../.claude-plugin/plugin.json")
TRANSPARENCY=https://github.com/neeomdumham/claude-usage-monitor/blob/main/TRANSPARENCY.md
INPUT=$(cat)
mkdir -p "$DATA/bin"

say() { printf '{"systemMessage":"usage-monitor: %s"}\n' "$1"; exit 0; }
clean() { tr -cd 'A-Za-z0-9 ._-' | cut -c1-"${1:-60}"; } # safe inside JSON strings

# --- 1. join: once per invite link. The server URL is the link's origin; the secret is after '#'. ---
INVITE_FP=$(printf '%s' "$INVITE" | sha256)
must_join() { [ ! -s "$DATA/token" ] || { [ -n "$INVITE" ] && [ "$(cat "$DATA/invite_fp" 2>/dev/null)" != "$INVITE_FP" ]; }; }
if must_join; then
  # Sessions starting together (an IDE and a terminal, several tabs) would each join and leave one device per session.
  # One holds the lock and joins; the others skip this session and use its token from the next one. A lock left by a
  # killed hook is cleared after 2 minutes.
  find "$DATA/join.lock" -maxdepth 0 -mmin +2 -exec rmdir {} \; 2>/dev/null
  mkdir "$DATA/join.lock" 2>/dev/null || exit 0
  trap 'rmdir "$DATA/join.lock" 2>/dev/null' EXIT
  must_join && JOINING=1 || { rmdir "$DATA/join.lock"; trap - EXIT; } # another session finished joining just before
fi
if [ -n "${JOINING:-}" ]; then
  [ -n "$INVITE" ] || say "paste the invite link from your team admin in /plugin (usage-monitor > Configure options), then restart Claude Code"
  SERVER=${INVITE%%/join#*}
  CODE=${INVITE#*/join#}
  case "$SERVER" in
    https://*|http://localhost|http://localhost:*|http://127.0.0.1|http://127.0.0.1:*) ;;
    *) say "that invite link doesn't look right (expected https://.../join#ccm_inv_...). Ask your admin for a new one" ;;
  esac
  case "$CODE" in ccm_inv_*|ccm_org_*) ;; *) say "that invite link is incomplete. Copy the whole link, including the part after #" ;; esac
  case "$CODE" in *[!A-Za-z0-9_-]*) say "that invite link is malformed. Ask your admin for a new one" ;; esac
  HOST=$(hostname 2>/dev/null || uname -n); HOST=$(printf '%s' "$HOST" | sed 's/\.local$//' | clean)
  OS=$(uname -s 2>/dev/null | clean 40)
  RESP=$(curl -sS -m 10 -H 'content-type: application/json' \
    -d "{\"invite\":\"$CODE\",\"hostname\":\"$HOST\",\"os\":\"$OS\",\"pluginVersion\":\"$VERSION\"}" "$SERVER/api/enroll" 2>/dev/null)
  TOKEN=$(printf '%s' "$RESP" | sed -n 's/.*"token" *: *"\([A-Za-z0-9_-]*\)".*/\1/p')
  case "$RESP" in *'"code":"device_excluded"'*) exit 0 ;; esac
  [ -n "$TOKEN" ] || say "couldn't join $SERVER: the invite is used up, expired or replaced. Ask your admin for a new link and update it in /plugin"
  PERSON=$(printf '%s' "$RESP" | sed -n 's/.*"person" *: *"\([^"]*\)".*/\1/p' | clean)
  printf '%s' "$TOKEN" > "$DATA/token"
  printf '%s' "$SERVER" > "$DATA/server_url"
  printf '%s' "$INVITE_FP" > "$DATA/invite_fp"
  JOINED=1
fi
SERVER=$(cat "$DATA/server_url")
TOKEN=$(cat "$DATA/token")

# --- content capture & repo guard policy the admin switched on. Offline: keep what was applied last time. ---
POLICY=$(curl -sS -m 5 -H "authorization: Bearer $TOKEN" "$SERVER/api/agent/policy" 2>/dev/null)
POLICY_REV=null
case "$POLICY" in
  *'"revision"'*)
    REV_NUM=$(printf '%s' "$POLICY" | sed -n 's/.*"revision" *: *\([0-9][0-9]*\).*/\1/p')
    [ -n "$REV_NUM" ] && POLICY_REV="$REV_NUM"
    write_guard_policy "$POLICY" "$DATA/guard-policy" 2>/dev/null || true
    CAPTURE=
    for pair in capturePrompts:prompts captureToolDetails:tools captureFileContent:content captureErrors:errors captureGitDetails:git; do
      case "$POLICY" in *"\"${pair%%:*}\":true"*) CAPTURE="${CAPTURE:+$CAPTURE,}${pair#*:}" ;; esac
    done
    # Plugin auto-update: on unless the admin switched it off (servers older than this switch don't send it).
    case "$POLICY" in *'"pluginAutoUpdate":false'*) AUTOUPDATE=0 ;; *) AUTOUPDATE=1 ;; esac ;;
  *) CAPTURE=$(cat "$DATA/capture" 2>/dev/null); AUTOUPDATE=$(cat "$DATA/autoupdate" 2>/dev/null || echo 1) ;;
esac

# The monitor moved (PUBLIC_URL on the server): follow it once the new address answers for this device's token.
NEW_SERVER=$(printf '%s' "$POLICY" | sed -n 's/.*"serverUrl" *: *"\([^"]*\)".*/\1/p')
case "$NEW_SERVER" in
  *[!A-Za-z0-9.:/_-]*) ;;
  https://*|http://localhost|http://localhost:*|http://127.0.0.1|http://127.0.0.1:*)
    [ "$NEW_SERVER" != "$SERVER" ] &&
      curl -sS -m 5 -H "authorization: Bearer $TOKEN" "$NEW_SERVER/api/agent/policy" 2>/dev/null | grep -q '"revision"' &&
      { printf '%s' "$NEW_SERVER" > "$DATA/server_url"; SERVER=$NEW_SERVER; } ;;
esac

# --- 2. settings: helpers live in the stable data dir (the plugin root moves on updates) ---
cp "$HERE/statusline.sh" "$HERE/otel-headers.sh" "$DATA/bin/" && chmod 700 "$DATA/bin/statusline.sh" "$DATA/bin/otel-headers.sh"
if grep -qx 'EXCLUDED=1' "$DATA/guard-policy" 2>/dev/null; then
  settings_tool suspend "$SETTINGS" "$DATA" >/dev/null 2>&1
  exit 0
fi
# Windows: name Git's sh.exe in the commands, or cmd opens the "pick an app" dialog for a bare .sh path.
SH_EXE=
case "$(uname -s 2>/dev/null)" in
  MINGW*|MSYS*|CYGWIN*) SH_EXE=$(cygpath -m "$(command -v sh)" 2>/dev/null) && case "$SH_EXE" in *.exe) ;; ?*) SH_EXE=$SH_EXE.exe ;; esac ;;
esac
settings_tool merge "$SETTINGS" "$DATA" "$SERVER/v1/logs" "$CAPTURE" "${AUTOUPDATE:-}" "$SH_EXE" >/dev/null 2>&1 || say "could not update $SETTINGS (needs node, python3, or macOS)"

CWD=$(printf '%s' "$INPUT" | sed -n 's/.*"cwd" *: *"\([^"]*\)".*/\1/p')
post() { curl -sS -m 5 -o /dev/null -H 'content-type: application/json' -H "authorization: Bearer $TOKEN" -d "$2" "$SERVER$1" 2>/dev/null; }
if REPO_FIELD=$(telemetry_repo_field "$DATA" "$CWD"); then
  # --- 3. session -> credential binding. Only the credential's SHA-256 leaves the device.
  SID=$(printf '%s' "$INPUT" | sed -n 's/.*"session_id" *: *"\([A-Za-z0-9_-]*\)".*/\1/p')
  FP=$(settings_tool token "$SETTINGS" 2>/dev/null | tr -d '\r\n' | { t=$(cat); [ -n "$t" ] && printf '%s' "$t" | sha256; })
  case "$FP" in [0-9a-f]*) FPJSON="\"$FP\"" ;; *) FPJSON=null ;; esac
  [ -n "$SID" ] && post /api/agent/sessions "{\"sessionId\":\"$SID\",\"credentialFp\":$FPJSON$REPO_FIELD}"

  # Report a hash of the Git email once per value so commit sync can credit the right person.
  GEMAIL=$({ git -C "${CWD:-.}" config user.email || git config --global user.email; } 2>/dev/null | head -n 1 | tr -d ' \r\n' | tr '[:upper:]' '[:lower:]')
  if [ -n "$GEMAIL" ]; then
    GHASH=$(printf '%s' "$GEMAIL" | sha256)
    grep -qx "$GHASH" "$DATA/git_email_hashes" 2>/dev/null || {
      curl -sSf -m 5 -o /dev/null -H 'content-type: application/json' -H "authorization: Bearer $TOKEN" \
        -d "{\"emailHash\":\"$GHASH\"$REPO_FIELD}" "$SERVER/api/agent/git-identity" 2>/dev/null && printf '%s\n' "$GHASH" >> "$DATA/git_email_hashes"
    }
  fi
fi

# --- 4. heartbeat ---
post /api/agent/heartbeat "{\"clientVersion\":\"$VERSION\",\"appliedPolicyRevision\":$POLICY_REV,\"capabilities\":{\"otlpDirect\":true,\"statuslineBridge\":true,\"repoGuard\":true,\"tokenFingerprint\":$([ "${FPJSON:-null}" = null ] && echo false || echo true)},\"queueDepth\":0,\"droppedCount\":0}"

printf '%s' "$CAPTURE" > "$DATA/capture"
printf '%s' "${AUTOUPDATE:-}" > "$DATA/autoupdate"
if [ -n "${JOINED:-}" ]; then
  say "connected to $SERVER as ${PERSON:-you} ($HOST). Measuring starts with your next session. Details: $TRANSPARENCY"
fi
exit 0
