#!/bin/bash

# Health Check Script
# Verifies the application is running correctly

ENDPOINT="${1:-http://localhost:3000}"

echo "============================================"
echo "Application Health Check"
echo "============================================"
echo ""
echo "Checking: $ENDPOINT"
echo ""

# Colors
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m'

print_success() {
  echo -e "${GREEN}✓${NC} $1"
}

print_error() {
  echo -e "${RED}✗${NC} $1"
}

print_warning() {
  echo -e "${YELLOW}⚠${NC} $1"
}

# 1. Check health endpoint
echo "1. Health Endpoint Check..."
HEALTH_RESPONSE=$(curl -s -w "\nHTTP_CODE:%{http_code}" "$ENDPOINT/api/health" 2>&1)
HTTP_CODE=$(echo "$HEALTH_RESPONSE" | grep "HTTP_CODE:" | cut -d: -f2)

if [ "$HTTP_CODE" = "200" ]; then
  print_success "Health endpoint: OK (200)"

  # Parse response
  STATUS=$(echo "$HEALTH_RESPONSE" | grep -o '"status":"[^"]*"' | cut -d: -f2 | tr -d '"')
  VERSION=$(echo "$HEALTH_RESPONSE" | grep -o '"version":"[^"]*"' | cut -d: -f2 | tr -d '"')

  echo "  Status: $STATUS"
  echo "  Version: $VERSION"
else
  print_error "Health endpoint: FAILED ($HTTP_CODE)"
  exit 1
fi

echo ""

# 2. Check homepage
echo "2. Homepage Check..."
HOME_CODE=$(curl -s -o /dev/null -w "%{http_code}" "$ENDPOINT" 2>&1)

if [ "$HOME_CODE" = "200" ]; then
  print_success "Homepage: OK (200)"
else
  print_error "Homepage: FAILED ($HOME_CODE)"
  exit 1
fi

echo ""

# 3. Check HTTPS (if production URL)
if [[ $ENDPOINT == https://* ]]; then
  echo "3. HTTPS Check..."

  SSL_INFO=$(curl -vI "$ENDPOINT" 2>&1 | grep -i "SSL")

  if [ ! -z "$SSL_INFO" ]; then
    print_success "HTTPS: Enabled"

    # Check certificate expiry
    CERT_EXPIRY=$(echo | openssl s_client -servername "${ENDPOINT#https://}" -connect "${ENDPOINT#https://}:443" 2>/dev/null | openssl x509 -noout -dates 2>/dev/null | grep "notAfter" | cut -d= -f2)

    if [ ! -z "$CERT_EXPIRY" ]; then
      echo "  Certificate expires: $CERT_EXPIRY"
    fi
  else
    print_warning "HTTPS: Could not verify"
  fi
else
  print_warning "HTTPS: Not checked (HTTP endpoint)"
fi

echo ""

# 4. Check security headers
echo "4. Security Headers Check..."
HEADERS=$(curl -s -I "$ENDPOINT" 2>&1)

check_header() {
  HEADER_NAME=$1
  if echo "$HEADERS" | grep -qi "$HEADER_NAME"; then
    print_success "$HEADER_NAME: Present"
  else
    print_warning "$HEADER_NAME: Missing"
  fi
}

check_header "Strict-Transport-Security"
check_header "X-Frame-Options"
check_header "X-Content-Type-Options"
check_header "X-XSS-Protection"

echo ""

# 5. Check API endpoint (basic test)
echo "5. API Functionality Check..."
API_RESPONSE=$(curl -s -w "\nHTTP_CODE:%{http_code}" -X POST "$ENDPOINT/api/fetch-sitemap" \
  -H "Content-Type: application/json" \
  -d '{"url":"invalid"}' 2>&1)

API_CODE=$(echo "$API_RESPONSE" | grep "HTTP_CODE:" | cut -d: -f2)

if [ "$API_CODE" = "400" ]; then
  print_success "API validation: Working (rejected invalid URL)"
elif [ "$API_CODE" = "429" ]; then
  print_warning "API: Rate limited (this is actually good!)"
else
  print_error "API: Unexpected response ($API_CODE)"
fi

echo ""

# Summary
echo "============================================"
echo "Health Check Summary"
echo "============================================"
echo ""

ALL_GOOD=true

if [ "$HTTP_CODE" != "200" ] || [ "$HOME_CODE" != "200" ]; then
  ALL_GOOD=false
fi

if $ALL_GOOD; then
  print_success "All checks passed!"
  echo ""
  echo "Application is healthy and running correctly."
  exit 0
else
  print_error "Some checks failed!"
  echo ""
  echo "Review the errors above and fix issues."
  exit 1
fi
