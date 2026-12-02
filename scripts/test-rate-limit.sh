#!/bin/bash

# Rate Limit Testing Script
# Sends more requests than the per-client limit allows and expects 429s.
#
#   scripts/test-rate-limit.sh [endpoint] [requests] [expected-limit] [sitemap-url]
#
# The defaults match the app's defaults: 60 fetches per client per 60 seconds.
# Every request is a real fetch of the sitemap URL, so point it at a sitemap
# you own.

set -e

# Configuration
ENDPOINT="${1:-http://localhost:3000/api/fetch-sitemap}"
REQUESTS="${2:-70}"
EXPECTED_LIMIT="${3:-60}"
SITEMAP_URL="${4:-https://example.com/sitemap.xml}"

echo "============================================"
echo "Rate Limit Testing Script"
echo "============================================"
echo ""
echo "Endpoint: $ENDPOINT"
echo "Total Requests: $REQUESTS"
echo "Expected Limit: $EXPECTED_LIMIT per minute"
echo ""
echo "Testing started at: $(date)"
echo "============================================"
echo ""

SUCCESS_COUNT=0
BLOCKED_COUNT=0
ERROR_COUNT=0

for i in $(seq 1 $REQUESTS); do
  echo "Request #$i:"

  RESPONSE=$(curl -s -w "\nHTTP_CODE:%{http_code}" -X POST "$ENDPOINT" \
    -H "Content-Type: application/json" \
    -d "{\"url\":\"$SITEMAP_URL\"}" 2>&1)

  HTTP_CODE=$(echo "$RESPONSE" | grep "HTTP_CODE:" | cut -d: -f2)

  # Arithmetic expansion rather than ((COUNT++)): the latter returns a
  # failing status when the old value is 0, which `set -e` treats as an error.
  # Any answer other than 429 was let through by the limiter, even if the
  # upstream fetch itself failed.
  if [ "$HTTP_CODE" = "429" ]; then
    echo "  ✗ Status: 429 Too Many Requests (Rate Limited)"
    BLOCKED_COUNT=$((BLOCKED_COUNT + 1))
  elif [ -n "$HTTP_CODE" ] && [ "$HTTP_CODE" != "000" ]; then
    echo "  ✓ Status: $HTTP_CODE (allowed by the limiter)"
    SUCCESS_COUNT=$((SUCCESS_COUNT + 1))
  else
    echo "  ⚠ No response"
    ERROR_COUNT=$((ERROR_COUNT + 1))
  fi

  echo ""
done

echo "============================================"
echo "Test Results"
echo "============================================"
echo "Total Requests:     $REQUESTS"
echo "Allowed:            $SUCCESS_COUNT"
echo "Rate Limited (429): $BLOCKED_COUNT"
echo "Errors:             $ERROR_COUNT"
echo ""

# Validate results
if [ $SUCCESS_COUNT -le $EXPECTED_LIMIT ] && [ $BLOCKED_COUNT -gt 0 ]; then
  echo "✅ PASS: Rate limiting is working correctly!"
  echo "   - Allowed up to $SUCCESS_COUNT requests (limit: $EXPECTED_LIMIT)"
  echo "   - Blocked $BLOCKED_COUNT requests as expected"
  exit 0
else
  echo "❌ FAIL: Rate limiting may not be configured correctly"
  echo "   - Expected ~$EXPECTED_LIMIT successful requests"
  echo "   - Got $SUCCESS_COUNT successful requests"

  if [ $BLOCKED_COUNT -eq 0 ]; then
    echo "   - ⚠️  WARNING: No requests were blocked!"
    echo "   - Rate limiting is NOT active!"
  fi

  exit 1
fi
