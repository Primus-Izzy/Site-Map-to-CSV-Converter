# Rate Limiting Implementation Guide

This guide provides complete, copy-paste ready implementations for rate limiting your `/api/fetch-sitemap` endpoint.

---

## ⚠️ Why Rate Limiting is Critical

Without rate limiting, attackers can:
- **DoS your server** with unlimited requests
- **Use your server as a proxy** to attack other services
- **Exhaust your API quotas** on hosting platforms
- **Rack up hosting costs** with excessive usage

**Status**: 🔴 **REQUIRED** before production deployment

---

## Option 1: Vercel/Netlify with Upstash Redis (Recommended)

### Best for: Serverless deployments (Vercel, Netlify)

**Pros**: Easy setup, free tier available, production-ready
**Cons**: Requires external service (Upstash)

### Step 1: Install Dependencies

```bash
npm install @upstash/ratelimit @upstash/redis
```

### Step 2: Create Upstash Account

1. Go to [upstash.com](https://upstash.com/)
2. Sign up for free account
3. Create a new Redis database (choose region close to your deployment)
4. Copy the REST URL and token

### Step 3: Add Environment Variables

Add to your `.env.local` (and hosting platform):

```env
UPSTASH_REDIS_REST_URL=https://your-url.upstash.io
UPSTASH_REDIS_REST_TOKEN=your-token-here
```

### Step 4: Create Middleware

Create `src/middleware.ts`:

```typescript
import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { Ratelimit } from '@upstash/ratelimit';
import { Redis } from '@upstash/redis';

// Create a ratelimit instance
const ratelimit = new Ratelimit({
  redis: Redis.fromEnv(),
  limiter: Ratelimit.slidingWindow(10, '1 m'), // 10 requests per minute
  analytics: true,
  prefix: '@upstash/ratelimit',
});

export async function middleware(request: NextRequest) {
  // Only apply rate limiting to fetch-sitemap endpoint
  if (request.nextUrl.pathname === '/api/fetch-sitemap') {
    // Use IP address as identifier
    const ip = request.ip ?? request.headers.get('x-forwarded-for') ?? '127.0.0.1';

    const { success, limit, reset, remaining } = await ratelimit.limit(ip);

    if (!success) {
      return NextResponse.json(
        {
          success: false,
          error: 'Rate limit exceeded. Please try again later.',
          limit,
          remaining,
          reset: new Date(reset).toISOString(),
        },
        {
          status: 429,
          headers: {
            'X-RateLimit-Limit': limit.toString(),
            'X-RateLimit-Remaining': remaining.toString(),
            'X-RateLimit-Reset': reset.toString(),
            'Retry-After': Math.ceil((reset - Date.now()) / 1000).toString(),
          },
        }
      );
    }

    // Add rate limit headers to successful responses
    const response = NextResponse.next();
    response.headers.set('X-RateLimit-Limit', limit.toString());
    response.headers.set('X-RateLimit-Remaining', remaining.toString());
    response.headers.set('X-RateLimit-Reset', reset.toString());

    return response;
  }

  return NextResponse.next();
}

export const config = {
  matcher: '/api/:path*',
};
```

### Step 5: Deploy

```bash
# Add env vars to Vercel
vercel env add UPSTASH_REDIS_REST_URL
vercel env add UPSTASH_REDIS_REST_TOKEN

# Deploy
vercel --prod
```

### Step 6: Test

```bash
# Test rate limiting
for i in {1..12}; do
  echo "Request $i:"
  curl -X POST https://your-domain.com/api/fetch-sitemap \
    -H "Content-Type: application/json" \
    -d '{"url":"https://example.com/sitemap.xml"}'
  echo ""
done

# Requests 11-12 should return 429 (Rate limit exceeded)
```

---

## Option 2: Cloudflare Rate Limiting

### Best for: Any deployment with Cloudflare

**Pros**: No code changes, powerful dashboard, built-in DDoS protection
**Cons**: Requires Cloudflare, paid feature for advanced rules

### Step 1: Add Site to Cloudflare

1. Go to [cloudflare.com](https://cloudflare.com)
2. Add your domain
3. Update nameservers

### Step 2: Create Rate Limiting Rule

1. Go to Security → WAF → Rate limiting rules
2. Click "Create rule"
3. Configure:
   - **Rule name**: Sitemap API Rate Limit
   - **If incoming requests match**:
     - Field: URI Path
     - Operator: equals
     - Value: `/api/fetch-sitemap`
   - **When rate exceeds**:
     - Requests: 10
     - Period: 1 minute
   - **Then**:
     - Action: Block
     - Duration: 1 minute
     - Response code: 429

### Step 3: Save and Deploy

Click "Deploy" - Takes effect immediately!

### Step 4: Test

Same test as Option 1.

---

## Option 3: Nginx Rate Limiting (Self-Hosted)

### Best for: VPS, custom hosting

**Pros**: No external dependencies, very fast
**Cons**: Requires server access, Nginx configuration

### Step 1: Configure Nginx

Edit `/etc/nginx/nginx.conf`:

```nginx
http {
    # Define rate limiting zone
    # 10MB zone can track ~160,000 IP addresses
    limit_req_zone $binary_remote_addr zone=api_limit:10m rate=10r/m;

    # ... other http config
}
```

### Step 2: Apply to Location

Edit your site config (e.g., `/etc/nginx/sites-available/your-site`):

```nginx
server {
    listen 80;
    server_name your-domain.com;

    # Rate limit for API endpoint
    location /api/fetch-sitemap {
        limit_req zone=api_limit burst=5 nodelay;
        limit_req_status 429;

        # Return JSON error on rate limit
        error_page 429 = @ratelimit;

        # Proxy to Next.js
        proxy_pass http://localhost:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_cache_bypass $http_upgrade;
    }

    # Rate limit error handler
    location @ratelimit {
        default_type application/json;
        return 429 '{"success":false,"error":"Rate limit exceeded. Please try again later."}';
    }

    # Other routes
    location / {
        proxy_pass http://localhost:3000;
        # ... same proxy settings
    }
}
```

### Step 3: Test and Reload

```bash
# Test configuration
sudo nginx -t

# Reload Nginx
sudo systemctl reload nginx

# Test rate limiting
for i in {1..12}; do
  echo "Request $i:"
  curl -X POST https://your-domain.com/api/fetch-sitemap \
    -H "Content-Type: application/json" \
    -d '{"url":"https://example.com/sitemap.xml"}'
done
```

---

## Option 4: Simple In-Memory Rate Limiting (Development Only)

### ⚠️ WARNING: NOT for production with multiple servers!

**Use case**: Local development, single-server deployments only

Create `src/lib/ratelimit.ts`:

```typescript
interface RateLimitEntry {
  count: number;
  resetTime: number;
}

const rateLimitMap = new Map<string, RateLimitEntry>();

// Cleanup old entries every 5 minutes
setInterval(() => {
  const now = Date.now();
  for (const [key, value] of rateLimitMap.entries()) {
    if (value.resetTime < now) {
      rateLimitMap.delete(key);
    }
  }
}, 5 * 60 * 1000);

export function checkRateLimit(
  identifier: string,
  limit: number = 10,
  windowMs: number = 60000
): { allowed: boolean; remaining: number; reset: number } {
  const now = Date.now();
  const entry = rateLimitMap.get(identifier);

  if (!entry || entry.resetTime < now) {
    // First request or window expired
    rateLimitMap.set(identifier, {
      count: 1,
      resetTime: now + windowMs,
    });
    return {
      allowed: true,
      remaining: limit - 1,
      reset: now + windowMs,
    };
  }

  if (entry.count >= limit) {
    // Rate limit exceeded
    return {
      allowed: false,
      remaining: 0,
      reset: entry.resetTime,
    };
  }

  // Increment count
  entry.count++;
  rateLimitMap.set(identifier, entry);

  return {
    allowed: true,
    remaining: limit - entry.count,
    reset: entry.resetTime,
  };
}
```

Update `src/app/api/fetch-sitemap/route.ts`:

```typescript
import { checkRateLimit } from '@/lib/ratelimit';

export async function POST(request: NextRequest) {
  // Get IP address
  const ip = request.ip ?? request.headers.get('x-forwarded-for') ?? '127.0.0.1';

  // Check rate limit
  const rateLimit = checkRateLimit(ip, 10, 60000); // 10 per minute

  if (!rateLimit.allowed) {
    return NextResponse.json(
      {
        success: false,
        error: 'Rate limit exceeded. Please try again later.',
        reset: new Date(rateLimit.reset).toISOString(),
      },
      {
        status: 429,
        headers: {
          'Retry-After': Math.ceil((rateLimit.reset - Date.now()) / 1000).toString(),
        },
      }
    );
  }

  // ... rest of your existing code
}
```

---

## Recommended Rate Limits

| Endpoint | Limit | Window | Reasoning |
|----------|-------|--------|-----------|
| `/api/fetch-sitemap` | 10 | 1 minute | Fetching is resource-intensive |
| Other API routes | 60 | 1 minute | General protection |
| Static pages | No limit | - | Safe to serve |

---

## Testing Your Rate Limit

### Manual Test Script

Create `test-rate-limit.sh`:

```bash
#!/bin/bash

ENDPOINT="https://your-domain.com/api/fetch-sitemap"
REQUESTS=15

echo "Testing rate limit with $REQUESTS requests..."
echo ""

for i in $(seq 1 $REQUESTS); do
  echo "Request $i:"
  RESPONSE=$(curl -s -w "\nHTTP Status: %{http_code}\n" -X POST "$ENDPOINT" \
    -H "Content-Type: application/json" \
    -d '{"url":"https://example.com/sitemap.xml"}')

  echo "$RESPONSE"
  echo "---"
  sleep 1
done

echo "Test complete!"
```

Run: `bash test-rate-limit.sh`

**Expected**: First 10 requests succeed, next 5 return 429

---

## Monitoring Rate Limits

### Check Rate Limit Effectiveness

Add logging to track rate limit hits:

```typescript
if (!success) {
  console.log(`Rate limit hit for IP: ${ip} at ${new Date().toISOString()}`);
  // ... return 429
}
```

### Metrics to Track

- Number of rate limit hits per hour
- Top IP addresses hitting limits
- False positives (legitimate users blocked)

### Adjusting Limits

If you see:
- **Too many false positives**: Increase limit (e.g., 20/min)
- **Abuse still occurring**: Decrease limit (e.g., 5/min)
- **Legit heavy users**: Consider authenticated rate limits

---

## Production Checklist

- [ ] Rate limiting implemented and tested
- [ ] Environment variables configured
- [ ] Test script shows 429 after limit exceeded
- [ ] Rate limit headers present in responses
- [ ] Logging configured for rate limit hits
- [ ] Monitoring dashboard shows rate limit metrics
- [ ] Documentation updated with rate limits

---

## FAQ

**Q: What if a legitimate user hits the limit?**
A: They'll see a clear error message and can retry after 1 minute. For power users, consider implementing API keys with higher limits.

**Q: Can I have different limits for authenticated users?**
A: Yes! Check for auth token and use different limit based on user tier.

**Q: What about distributed deployments?**
A: Use Redis-based rate limiting (Option 1) which works across all instances.

**Q: How do I test without hitting my own limits?**
A: Use a different IP, or add your IP to an allowlist during testing.

---

## Next Steps

1. Choose implementation option (Option 1 recommended for Vercel/Netlify)
2. Follow setup steps
3. Test thoroughly
4. Deploy to production
5. Monitor for first 24 hours
6. Adjust limits if needed

**After implementation**: Update `PRODUCTION_READINESS_REPORT.md` to mark rate limiting as complete!

---

**Need Help?** See SECURITY.md for additional context and security considerations.
