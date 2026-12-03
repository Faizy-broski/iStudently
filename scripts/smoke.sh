#!/usr/bin/env bash
# Read-only smoke test (GET/HEAD only). Usage:
#   scripts/smoke.sh BASE_URL [LAB_URL] [ALLOWED_ORIGIN]
#   e.g. scripts/smoke.sh https://istudent.ly https://lab.istudent.ly https://istudent.ly
# BASE_URL is the public origin that serves the backend at /health and /api/*.
# ALLOWED_ORIGIN defaults to BASE_URL. Exit code is non-zero if any check FAILs.
set -u

BASE_URL="${1:-}"
LAB_URL="${2:-}"
ALLOWED_ORIGIN="${3:-$BASE_URL}"
if [ -z "$BASE_URL" ]; then
  echo "usage: $0 BASE_URL [LAB_URL] [ALLOWED_ORIGIN]" >&2
  exit 2
fi
BASE_URL="${BASE_URL%/}"; LAB_URL="${LAB_URL%/}"

FAILS=0
CURL=(curl -sS --connect-timeout 5 --max-time 15)

pass() { echo "PASS  $1"; }
fail() { echo "FAIL  $1 ($2)"; FAILS=$((FAILS + 1)); }

status() { "${CURL[@]}" -o /dev/null -w '%{http_code}' "$@" 2>/dev/null || echo 000; }

expect_status() { # name expected url [curl args...]
  local name="$1" want="$2" url="$3"; shift 3
  local got; got="$(status "$@" "$url")"
  if [ "$got" = "$want" ]; then pass "$name"; else fail "$name" "got $got, want $want"; fi
}

# --- health -----------------------------------------------------------------
expect_status "GET /health 200"        200 "$BASE_URL/health"
expect_status "GET /health/ready 200"  200 "$BASE_URL/health/ready"
expect_status "GET /api/health 200"    200 "$BASE_URL/api/health"

# --- unknown route: 404 JSON that does not echo the path ----------------------
PROBE="/api/__smoke_unknown_$$"
body="$("${CURL[@]}" -D /tmp/smoke_hdr.$$ -w '\n%{http_code}' "$BASE_URL$PROBE" 2>/dev/null)"; code="${body##*$'\n'}"; body="${body%$'\n'*}"
ctype="$(grep -i '^content-type:' /tmp/smoke_hdr.$$ 2>/dev/null | tr -d '\r')"; rm -f /tmp/smoke_hdr.$$
if [ "$code" = "404" ] && echo "$ctype" | grep -qi 'json' && ! echo "$body" | grep -q "__smoke_unknown"; then
  pass "unknown route 404 JSON without path"
else
  fail "unknown route 404 JSON without path" "code=$code type='$ctype'"
fi

# --- CORS ---------------------------------------------------------------------
evil="$("${CURL[@]}" -D - -o /dev/null -H 'Origin: https://evil.example' "$BASE_URL/api/status" 2>/dev/null | tr -d '\r')"
if echo "$evil" | grep -qi '^access-control-allow-origin:'; then
  fail "CORS: evil origin gets no ACAO" "header present"
else
  pass "CORS: evil origin gets no ACAO"
fi
good="$("${CURL[@]}" -D - -o /dev/null -H "Origin: $ALLOWED_ORIGIN" "$BASE_URL/api/status" 2>/dev/null | tr -d '\r')"
if echo "$good" | grep -qi "^access-control-allow-origin: *$ALLOWED_ORIGIN\$"; then
  pass "CORS: $ALLOWED_ORIGIN gets ACAO"
else
  fail "CORS: $ALLOWED_ORIGIN gets ACAO" "header missing or different (check CORS_ORIGINS)"
fi

# --- protected route -----------------------------------------------------------
expect_status "GET /api/auth/me without token 401" 401 "$BASE_URL/api/auth/me"

# --- security headers (helmet) --------------------------------------------------
hdrs="$("${CURL[@]}" -D - -o /dev/null "$BASE_URL/health" 2>/dev/null | tr -d '\r')"
for h in x-content-type-options strict-transport-security x-frame-options content-security-policy; do
  if echo "$hdrs" | grep -qi "^$h:"; then pass "header $h present"; else fail "header $h present" "missing"; fi
done
if echo "$hdrs" | grep -qi '^x-powered-by:'; then fail "x-powered-by absent" "present"; else pass "x-powered-by absent"; fi

# --- public verify route: generic answer, no 500 ---------------------------------
vcode="$(status "$BASE_URL/api/jahbadh-verify/xxxx")"
case "$vcode" in
  200|400|404|429) pass "GET /api/jahbadh-verify/xxxx generic ($vcode)";;
  *) fail "GET /api/jahbadh-verify/xxxx generic" "got $vcode";;
esac

# --- lab (optional) ----------------------------------------------------------------
if [ -n "$LAB_URL" ]; then
  expect_status "lab: P-E-001.html without signed link 403" 403 "$LAB_URL/P-E-001.html"
  expect_status "lab: /index.html 404" 404 "$LAB_URL/index.html"
else
  echo "SKIP  lab checks (no LAB_URL)"
fi

echo
if [ "$FAILS" -eq 0 ]; then echo "ALL CHECKS PASSED"; exit 0; fi
echo "$FAILS CHECK(S) FAILED"; exit 1
