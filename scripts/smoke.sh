#!/usr/bin/env bash
# Checks a deployed hola-starter end to end with curl: every service.
#   scripts/smoke.sh                 # URL from `hola open`
#   scripts/smoke.sh https://<host>/ # or any URL of the project
# Optional: ADMIN_TOKEN=... also checks the secret-protected DELETE (it
# deletes the messages); RESOLVE=127.0.0.1 sends the host to that address
# (local clouds whose app hosts are not in DNS); NO_CONTAINER=1 skips the
# container checks (hola dev does not run containers); HOLA=<path of hola>.
set -uo pipefail
cd "$(dirname "$0")/.."
HOLA=${HOLA:-hola}
URL=${1:-$("$HOLA" open)} || { echo "hola open failed: pass the URL" >&2; exit 2; }
URL=${URL%/}
HOSTPORT=${URL#*://}; HOSTPORT=${HOSTPORT%%/*}
CURL=(curl -s --max-time 20)
if [ -n "${RESOLVE:-}" ]; then
  port=${HOSTPORT##*:}; [ "$port" = "$HOSTPORT" ] && { [[ $URL == https* ]] && port=443 || port=80; }
  CURL+=(--resolve "${HOSTPORT%%:*}:$port:$RESOLVE")
fi
PASS=0 FAIL=0
ok()   { PASS=$((PASS+1)); echo "  ok   $1"; }
bad()  { FAIL=$((FAIL+1)); echo "  FAIL $1: $2"; }
# req METHOD PATH [BODY] [curl args...] -> sets CODE and BODY
req() {
  local m=$1 p=$2 d=${3:-}; shift 3 2>/dev/null || shift $#
  local out; out=$("${CURL[@]}" -X "$m" ${d:+-H 'Content-Type: application/json' --data-binary "$d"} "$@" -w $'\n%{http_code}' "$URL$p")
  CODE=${out##*$'\n'}; BODY=${out%$'\n'*}
}
has()  { [[ $BODY == *"$1"* ]]; }

echo "Checking $URL"
req GET /;                       [ "$CODE" = 200 ] && has "<title>" && ok "static site /"          || bad "static site /" "$CODE"
req GET /app.js;                 [ "$CODE" = 200 ] && ok "static asset /app.js"                    || bad "static asset" "$CODE"
req GET /api/info;               [ "$CODE" = 200 ] && has '"app"' && ok "lambda GET /api/info"      || bad "lambda /api/info" "$CODE $BODY"
has '"welcome":"'  && ! has '"welcome":""' && ok "project config (hola.config)"                   || bad "project config" "$BODY"
has '"admin_token_set":true' && ok "project secret is set (hola.secret)"                          || bad "project secret" "run: hola secrets set ADMIN_TOKEN"
text="smoke $(date +%s)-$RANDOM"
req POST /api/messages "{\"text\":\"$text\"}"; [ "$CODE" = 201 ] && ok "database insert (POST /api/messages)" || bad "database insert" "$CODE $BODY"
req GET /api/messages;           [ "$CODE" = 200 ] && has "$text" && ok "database find (GET /api/messages)" || bad "database find" "$CODE $BODY"
req POST /api/exports;           [ "$CODE" = 201 ] && ok "bucket upload (POST /api/exports)"        || bad "bucket upload" "$CODE $BODY"
name=$(python3 -c 'import sys,json;print(json.loads(sys.argv[1])["name"])' "$BODY" 2>/dev/null)
req GET /api/exports;            [ "$CODE" = 200 ] && has "$name" && ok "bucket list (GET /api/exports)" || bad "bucket list" "$CODE $BODY"
req GET "/api/exports/$name";    [ "$CODE" = 200 ] && has "$text" && ok "bucket download"           || bad "bucket download" "$CODE"
if [ -z "${NO_CONTAINER:-}" ]; then
  req GET /svc/;                 [ "$CODE" = 200 ] && has '"service":"svc"' && ok "container GET /svc/" || bad "container /svc/" "$CODE $BODY"
  has '"admin_token_set":true' && has '"welcome":"' && ok "container got config and secret"       || bad "container env" "$BODY"
else
  echo "  skip container checks (NO_CONTAINER)"
fi
req GET /auth/me;                [ "$CODE" != 404 ] && ok "project auth /auth/me ($CODE)"          || bad "project auth" "auth disabled? $CODE"
if [ -n "${ADMIN_TOKEN:-}" ]; then
  req DELETE /api/messages "" -H "Authorization: Bearer wrong"; [ "$CODE" = 401 ] && ok "wrong admin token refused" || bad "wrong admin token" "$CODE"
  req DELETE /api/messages "" -H "Authorization: Bearer $ADMIN_TOKEN"; [ "$CODE" = 200 ] && ok "admin clear with the secret" || bad "admin clear" "$CODE $BODY"
fi
echo "PASS=$PASS FAIL=$FAIL"
[ "$FAIL" = 0 ]
