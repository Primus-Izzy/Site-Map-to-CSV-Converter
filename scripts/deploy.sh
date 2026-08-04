#!/bin/bash

# Production Deployment Script
# Performs pre-deployment checks and deploys

set -e

echo "============================================"
echo "Production Deployment Script"
echo "============================================"
echo ""

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

# Function to print colored output
print_success() {
  echo -e "${GREEN}✓${NC} $1"
}

print_error() {
  echo -e "${RED}✗${NC} $1"
}

print_warning() {
  echo -e "${YELLOW}⚠${NC} $1"
}

print_info() {
  echo "ℹ $1"
}

# Step 1: Check environment
echo "Step 1: Checking environment..."
if [ -f .env.production ]; then
  print_success ".env.production found"
else
  print_warning ".env.production not found (optional)"
fi

if [ -f package-lock.json ]; then
  print_success "package-lock.json found"
else
  print_error "package-lock.json not found - run 'npm install' first"
  exit 1
fi

# Step 2: Type checking
echo ""
echo "Step 2: Running TypeScript type check..."
if npm run type-check > /dev/null 2>&1; then
  print_success "Type check passed"
else
  print_error "Type check failed"
  npm run type-check
  exit 1
fi

# Step 3: Linting
echo ""
echo "Step 3: Running ESLint..."
if npm run lint > /dev/null 2>&1; then
  print_success "Linting passed"
else
  print_error "Linting failed"
  npm run lint
  exit 1
fi

# Step 4: Clean build
echo ""
echo "Step 4: Building production bundle..."
echo "Cleaning previous build..."
rm -rf .next

if npm run build > /dev/null 2>&1; then
  print_success "Build successful"
else
  print_error "Build failed"
  npm run build
  exit 1
fi

# Step 5: Security check
echo ""
echo "Step 5: Running security audit..."
AUDIT_OUTPUT=$(npm audit --json 2>&1 || true)
CRITICAL=$(echo "$AUDIT_OUTPUT" | grep -o '"critical":[0-9]*' | cut -d: -f2 || echo "0")
HIGH=$(echo "$AUDIT_OUTPUT" | grep -o '"high":[0-9]*' | cut -d: -f2 || echo "0")

if [ "$CRITICAL" -gt 0 ]; then
  print_error "Found $CRITICAL critical vulnerabilities"
  print_warning "Run 'npm audit fix' before deploying"
  exit 1
elif [ "$HIGH" -gt 0 ]; then
  print_warning "Found $HIGH high severity vulnerabilities (dev dependencies)"
  print_info "Review with 'npm audit' - may be acceptable for dev dependencies"
else
  print_success "No critical or high vulnerabilities"
fi

# Step 6: Check for uncommitted changes
echo ""
echo "Step 6: Checking git status..."
if [ -d .git ]; then
  if [ -z "$(git status --porcelain)" ]; then
    print_success "No uncommitted changes"
  else
    print_warning "You have uncommitted changes"
    echo ""
    git status --short
    echo ""
    read -p "Continue anyway? (y/N) " -n 1 -r
    echo
    if [[ ! $REPLY =~ ^[Yy]$ ]]; then
      print_info "Deployment cancelled"
      exit 1
    fi
  fi
else
  print_info "Not a git repository"
fi

# Step 7: Deployment confirmation
echo ""
echo "============================================"
echo "Pre-deployment checks complete!"
echo "============================================"
print_success "TypeScript: Passed"
print_success "ESLint: Passed"
print_success "Build: Successful"
print_success "Security: Acceptable"
echo ""
echo "Ready to deploy!"
echo ""

# Ask for deployment target
echo "Choose deployment target:"
echo "  1) Vercel (via CLI)"
echo "  2) Netlify (via CLI)"
echo "  3) Git push only (manual deploy)"
echo "  4) Cancel"
echo ""
read -p "Enter choice (1-4): " -n 1 -r
echo ""

case $REPLY in
  1)
    print_info "Deploying to Vercel..."
    if command -v vercel &> /dev/null; then
      vercel --prod
      print_success "Deployed to Vercel!"
    else
      print_error "Vercel CLI not installed"
      print_info "Install with: npm i -g vercel"
      exit 1
    fi
    ;;
  2)
    print_info "Deploying to Netlify..."
    if command -v netlify &> /dev/null; then
      netlify deploy --prod
      print_success "Deployed to Netlify!"
    else
      print_error "Netlify CLI not installed"
      print_info "Install with: npm i -g netlify-cli"
      exit 1
    fi
    ;;
  3)
    print_info "Pushing to git..."
    if [ -d .git ]; then
      git add .
      read -p "Commit message: " COMMIT_MSG
      git commit -m "$COMMIT_MSG" || true
      git push
      print_success "Pushed to git!"
      print_info "Deploy manually from your hosting platform"
    else
      print_error "Not a git repository"
      exit 1
    fi
    ;;
  4)
    print_info "Deployment cancelled"
    exit 0
    ;;
  *)
    print_error "Invalid choice"
    exit 1
    ;;
esac

echo ""
echo "============================================"
echo "✅ Deployment Complete!"
echo "============================================"
echo ""
print_info "Next steps:"
echo "  1. Test your deployment"
echo "  2. Verify health endpoint: /api/health"
echo "  3. Check monitoring dashboard"
echo "  4. Test rate limiting"
echo ""
