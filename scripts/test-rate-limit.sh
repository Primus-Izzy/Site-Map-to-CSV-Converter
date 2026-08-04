#!/bin/bash

# Rate Limit Testing Script
# Tests if rate limiting is working correctly

set -e

# Configuration
ENDPOINT="${1:-http://localhost:3000/api/fetch-sitemap}"
REQUESTS="${2:-15}"
EXPECTED_LIMIT="${3:-10}"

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
    -d '{"url":"https://example.com/sitemap.xml"}' 2>&1)

  HTTP_CODE=$(echo "$RESPONSE" | grep "HTTP_CODE:" | cut -d: -f2)

  if [ "$HTTP_CODE" = "200" ]; then
    echo "  ✓ Status: 200 OK (Allowed)"
    ((SUCCESS_COUNT++))
  elif [ "$HTTP_CODE" = "429" ]; then
    echo "  ✗ Status: 429 Too Many Requests (Rate Limited)"
    ((BLOCKED_COUNT++))
  else
    echo "  ⚠ Status: $HTTP_CODE (Error)"
    ((ERROR_COUNT++))
  fi

  echo ""

  # Small delay between requests
  sleep 0.5
done

echo "============================================"
echo "Test Results"
echo "============================================"
echo "Total Requests:     $REQUESTS"
echo "Successful (200):   $SUCCESS_COUNT"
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
