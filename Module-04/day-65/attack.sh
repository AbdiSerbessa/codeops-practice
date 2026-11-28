#!/usr/bin/env bash
set -euo pipefail

BASE_URL="${BASE_URL:-http://localhost:3000}"
CUSTOMER_EMAIL="${CUSTOMER_EMAIL:-abdi@addiseats.et}"
CUSTOMER_PASSWORD="${CUSTOMER_PASSWORD:-Password123!}"
MAX_IDOR_CHECKS="${MAX_IDOR_CHECKS:-50}"

echo "=== Day 63 Security Attack Suite against $BASE_URL ==="

LOGIN_BODY=$(curl -s -w "\n%{http_code}" -X POST "$BASE_URL/auth/login" \
  -H "Content-Type: application/json" \
  -d "{\"email\":\"$CUSTOMER_EMAIL\",\"password\":\"$CUSTOMER_PASSWORD\"}")
LOGIN_CODE=$(echo "$LOGIN_BODY" | tail -n1)
LOGIN_JSON=$(echo "$LOGIN_BODY" | sed '$d')
TOKEN=$(echo "$LOGIN_JSON" | node -e "const d = JSON.parse(require('fs').readFileSync(0,'utf8')); console.log(d.accessToken ?? '');")

echo "Login HTTP status: $LOGIN_CODE"
if [ "$LOGIN_CODE" -ne 200 ] || [ -z "$TOKEN" ]; then
  echo "Login response: $LOGIN_JSON"
  echo "ERROR: Could not authenticate with $CUSTOMER_EMAIL. Register it first or check users.seed.ts."
  exit 1
fi

echo ""
echo "[1] IDOR sweep: GET /orders/1..$MAX_IDOR_CHECKS with customer token (expect 404)"
NON_404=0
for id in $(seq 1 "$MAX_IDOR_CHECKS"); do
  CODE=$(curl -s -o /dev/null -w "%{http_code}" \
    -H "Authorization: Bearer $TOKEN" \
    "$BASE_URL/orders/$id")
  if [ "$CODE" -ne 404 ]; then
    echo "  Unexpected status $CODE for /orders/$id"
    NON_404=$((NON_404 + 1))
  fi
done
echo "  Result: non-404 count across 1..$MAX_IDOR_CHECKS = $NON_404"

echo ""
echo "[2] Mass assignment: Register with roles=['staff'] (expect 400 naming roles)"
curl -s -i -X POST "$BASE_URL/auth/register" \
  -H "Content-Type: application/json" \
  -d '{"email":"attacker_mass@example.com","password":"Password123!","roles":["staff"]}' | head -n 25

echo ""
echo "[3] Brute force: Six wrong logins in a row (expect 429 + Retry-After on 6th)"
for i in $(seq 1 6); do
  echo "  Attempt #$i:"
  curl -s -i -X POST "$BASE_URL/auth/login" \
    -H "Content-Type: application/json" \
    -d "{\"email\":\"$CUSTOMER_EMAIL\",\"password\":\"WrongPassword!\"}" | grep -iE "^HTTP/|Retry-After|\"code\"|\"message\"" || true
done

echo ""
echo "[4] Oversized payload: ~5 MB JSON body (expect 413)"
node -e "process.stdout.write(JSON.stringify({ payload: 'x'.repeat(5 * 1024 * 1024) }));" | \
  curl -s -i -X POST "$BASE_URL/auth/login" \
    -H "Content-Type: application/json" \
    --data-binary @- | head -n 20

echo ""
echo "[5] Privilege escalation: DELETE /orders/1 as customer (expect 403)"
curl -s -i -X DELETE "$BASE_URL/orders/1" \
  -H "Authorization: Bearer $TOKEN" | head -n 20

echo ""
echo "[6] Missing Authorization header (expect 401)"
curl -s -i -X GET "$BASE_URL/orders" | head -n 20

echo ""
echo "[7] Expired token (expect 401)"
EXPIRED_TOKEN="eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxIiwiZW1haWwiOiJ0ZXN0QGV4YW1wbGUuY29tIiwicm9sZXMiOlsiY3VzdG9tZXIiXSwiaWF0IjoxNzAwMDAwMDAwLCJleHAiOjE3MDAwMDAwMDF9.invalid"
curl -s -i -X GET "$BASE_URL/orders" \
  -H "Authorization: Bearer $EXPIRED_TOKEN" | head -n 20

echo ""
echo "[8] Swagger in production: GET /docs with NODE_ENV=production (expect 404)"
curl -s -i -X GET "$BASE_URL/docs" | head -n 15

echo ""
echo "[9] CORS preflight from evil.example (expect disallowed / no ACAO)"
curl -s -i -X OPTIONS "$BASE_URL/orders" \
  -H "Origin: https://evil.example" \
  -H "Access-Control-Request-Method: GET" | grep -iE "^HTTP/|access-control-" || true

echo ""
echo "[10] Check error envelope & headers (helmet / X-Powered-By / HSTS / no stack trace)"
curl -s -i -X GET "$BASE_URL/nonexistent-route-for-check" | grep -iE "^HTTP/|x-powered-by|strict-transport-security|\"code\"|\"stack\"" || true