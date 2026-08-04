# Monitoring & Observability Guide

Complete guide to monitoring your production sitemap tools application.

---

## Why Monitoring Matters

Without monitoring, you won't know:
- ❌ If your app is down
- ❌ Why errors are happening
- ❌ If you're under attack
- ❌ When performance degrades
- ❌ User experience issues

**Goal**: Know about problems before your users do!

---

## 1. Health Check Monitoring (Essential)

### Your Health Endpoint

✅ Already implemented: `GET /api/health`

Returns:
```json
{
  "status": "healthy",
  "timestamp": "2025-12-31T12:00:00.000Z",
  "version": "1.0.0",
  "service": "sitemap-to-csv-converter"
}
```

### Set Up Uptime Monitoring

#### Option A: UptimeRobot (Free)

1. Go to [uptimerobot.com](https://uptimerobot.com)
2. Sign up for free account
3. Add new monitor:
   - **Monitor Type**: HTTP(s)
   - **URL**: `https://your-domain.com/api/health`
   - **Monitoring Interval**: 5 minutes
   - **Monitor Timeout**: 30 seconds
4. Add alert contacts (email, Slack, SMS)

**Expected Response**: 200 OK with JSON body

#### Option B: Pingdom

1. Go to [pingdom.com](https://pingdom.com)
2. Create account
3. Add uptime check
4. Configure alerts

#### Option C: Better Stack (formerly Better Uptime)

1. Go to [betterstack.com](https://betterstack.com)
2. Free tier available
3. Advanced features: status pages, incident management

### Test Your Health Check

```bash
# Manual test
curl https://your-domain.com/api/health

# Expected output:
# {"status":"healthy","timestamp":"...","version":"1.0.0"}

# Automated test with alert
curl -f https://your-domain.com/api/health || echo "ALERT: Health check failed!"
```

---

## 2. Error Tracking (Highly Recommended)

### Set Up Sentry

#### Step 1: Install Sentry

```bash
npm install --save @sentry/nextjs
```

#### Step 2: Initialize Sentry

```bash
npx @sentry/wizard -i nextjs
```

This creates:
- `sentry.client.config.ts`
- `sentry.server.config.ts`
- `sentry.edge.config.ts`

#### Step 3: Configure Sentry

Update `next.config.js`:

```javascript
const { withSentryConfig } = require('@sentry/nextjs');

const nextConfig = {
  // ... your existing config
};

module.exports = withSentryConfig(
  nextConfig,
  {
    silent: true,
    org: 'your-org',
    project: 'sitemap-tools',
  },
  {
    widenClientFileUpload: true,
    transpileClientSDK: true,
    tunnelRoute: '/monitoring',
    hideSourceMaps: true,
    disableLogger: true,
  }
);
```

#### Step 4: Add Environment Variable

```env
NEXT_PUBLIC_SENTRY_DSN=https://your-sentry-dsn@sentry.io/project-id
SENTRY_AUTH_TOKEN=your-auth-token
```

#### Step 5: Test Error Tracking

Add a test error button (remove after testing):

```tsx
<button onClick={() => {
  throw new Error('Test Sentry Error');
}}>
  Test Error Tracking
</button>
```

### Sentry Dashboard

Monitor:
- Error frequency and trends
- Error grouping by type
- Stack traces with source maps
- User impact (affected users)
- Release tracking

---

## 3. Performance Monitoring

### Vercel Analytics (Vercel Only)

If hosting on Vercel:

```bash
npm install @vercel/analytics
```

Update `src/app/layout.tsx`:

```tsx
import { Analytics } from '@vercel/analytics/react';

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>
        {children}
        <Analytics />
      </body>
    </html>
  );
}
```

Tracks:
- Core Web Vitals (LCP, FID, CLS)
- Page load times
- Route performance
- Geographic distribution

### Web Vitals Script

Add to `src/app/layout.tsx`:

```tsx
'use client';

import { useReportWebVitals } from 'next/web-vitals';

export function WebVitals() {
  useReportWebVitals((metric) => {
    // Log to console in development
    if (process.env.NODE_ENV === 'development') {
      console.log(metric);
    }

    // Send to analytics in production
    if (process.env.NODE_ENV === 'production') {
      // Send to your analytics service
      fetch('/api/analytics', {
        method: 'POST',
        body: JSON.stringify(metric),
      });
    }
  });

  return null;
}
```

### Key Metrics to Track

| Metric | Good | Needs Improvement | Poor |
|--------|------|-------------------|------|
| **LCP** (Largest Contentful Paint) | ≤2.5s | 2.5s-4s | >4s |
| **FID** (First Input Delay) | ≤100ms | 100ms-300ms | >300ms |
| **CLS** (Cumulative Layout Shift) | ≤0.1 | 0.1-0.25 | >0.25 |
| **TTFB** (Time to First Byte) | ≤800ms | 800ms-1800ms | >1800ms |

---

## 4. Log Management

### Structured Logging

Replace `console.log` with structured logging:

Create `src/lib/logger.ts`:

```typescript
type LogLevel = 'info' | 'warn' | 'error' | 'debug';

interface LogEntry {
  level: LogLevel;
  message: string;
  timestamp: string;
  context?: Record<string, any>;
}

export function log(level: LogLevel, message: string, context?: Record<string, any>) {
  const entry: LogEntry = {
    level,
    message,
    timestamp: new Date().toISOString(),
    context,
  };

  // In production, send to logging service
  if (process.env.NODE_ENV === 'production') {
    // Send to external service (e.g., Logtail, Datadog)
    // fetch('/api/logs', { method: 'POST', body: JSON.stringify(entry) });
  }

  // Always log to console
  const logFn = level === 'error' ? console.error :
                level === 'warn' ? console.warn :
                console.log;

  logFn(JSON.stringify(entry));
}

export const logger = {
  info: (message: string, context?: Record<string, any>) => log('info', message, context),
  warn: (message: string, context?: Record<string, any>) => log('warn', message, context),
  error: (message: string, context?: Record<string, any>) => log('error', message, context),
  debug: (message: string, context?: Record<string, any>) => log('debug', message, context),
};
```

### Usage Example

Update `src/app/api/fetch-sitemap/route.ts`:

```typescript
import { logger } from '@/lib/logger';

export async function POST(request: NextRequest) {
  const { url } = await request.json();

  logger.info('Fetching sitemap', { url, ip: request.ip });

  try {
    // ... your code
  } catch (error) {
    logger.error('Failed to fetch sitemap', {
      url,
      error: error instanceof Error ? error.message : 'Unknown error',
      stack: error instanceof Error ? error.stack : undefined,
    });
    // ... return error response
  }
}
```

### Log Aggregation Services

#### Option A: Logtail (Simple, Affordable)

```bash
npm install @logtail/next
```

```typescript
import { Logtail } from '@logtail/next';

const logtail = new Logtail(process.env.LOGTAIL_SOURCE_TOKEN!);

logtail.info('Sitemap fetched', { url, duration: 1234 });
```

#### Option B: Datadog (Enterprise)

For larger deployments with advanced needs.

#### Option C: Papertrail (Developer-Friendly)

Simple log aggregation and search.

---

## 5. Application Metrics

### Custom Metrics to Track

Create `src/lib/metrics.ts`:

```typescript
interface Metric {
  name: string;
  value: number;
  tags?: Record<string, string>;
  timestamp: string;
}

export function recordMetric(name: string, value: number, tags?: Record<string, string>) {
  const metric: Metric = {
    name,
    value,
    tags,
    timestamp: new Date().toISOString(),
  };

  // Send to metrics service or log
  console.log('METRIC:', JSON.stringify(metric));

  // In production, send to service like Datadog, Prometheus, etc.
}

// Helper functions
export const metrics = {
  incrementCounter: (name: string, tags?: Record<string, string>) => {
    recordMetric(name, 1, tags);
  },

  recordDuration: (name: string, durationMs: number, tags?: Record<string, string>) => {
    recordMetric(name, durationMs, { ...tags, unit: 'milliseconds' });
  },

  recordGauge: (name: string, value: number, tags?: Record<string, string>) => {
    recordMetric(name, value, tags);
  },
};
```

### Track Important Events

```typescript
// Track sitemap fetches
metrics.incrementCounter('sitemap.fetch', { source: 'url' });

// Track processing time
const start = Date.now();
// ... process sitemap
const duration = Date.now() - start;
metrics.recordDuration('sitemap.processing.time', duration);

// Track file sizes
metrics.recordGauge('sitemap.size.bytes', fileSize);

// Track errors
metrics.incrementCounter('api.error', { endpoint: 'fetch-sitemap', error: 'timeout' });
```

---

## 6. Security Monitoring

### Monitor Rate Limiting

Track rate limit hits to detect attacks:

```typescript
// In your rate limit middleware
if (!success) {
  logger.warn('Rate limit exceeded', {
    ip,
    endpoint: request.nextUrl.pathname,
    userAgent: request.headers.get('user-agent'),
  });

  metrics.incrementCounter('rate_limit.exceeded', {
    endpoint: request.nextUrl.pathname,
  });
}
```

### Track SSRF Attempts

Update `src/app/api/fetch-sitemap/route.ts`:

```typescript
if (!isValidUrl(url)) {
  logger.warn('Blocked suspicious URL', {
    url,
    ip: request.ip,
    userAgent: request.headers.get('user-agent'),
  });

  metrics.incrementCounter('security.ssrf_attempt', {
    url_pattern: url.substring(0, 20),
  });

  return NextResponse.json(/* ... */);
}
```

### Set Up Security Alerts

Alert when:
- Rate limit hits spike (>100/hour)
- Multiple SSRF attempts from same IP (>5/hour)
- Unusual traffic patterns
- Failed authentication attempts (if you add auth)

---

## 7. Dashboard Setup

### Simple Dashboard (Grafana + Prometheus)

If self-hosting, set up Grafana:

1. Install Prometheus
2. Install Grafana
3. Configure Next.js metrics export
4. Create dashboards

### Cloud Dashboard (Recommended)

Use your hosting platform's built-in dashboard:

**Vercel**:
- Analytics tab shows performance
- Functions tab shows API metrics
- Logs tab shows errors

**Netlify**:
- Analytics for traffic
- Functions for serverless metrics
- Deploy logs for errors

---

## 8. Alerting Rules

### Critical Alerts (Immediate Action)

```yaml
alerts:
  - name: Application Down
    condition: health_check.status != 200
    duration: 5 minutes
    notify: pagerduty, sms

  - name: Error Rate High
    condition: error_rate > 5%
    duration: 10 minutes
    notify: slack, email

  - name: Rate Limit Attack
    condition: rate_limit_hits > 1000/hour
    duration: 5 minutes
    notify: slack, sms
```

### Warning Alerts (Review Soon)

```yaml
alerts:
  - name: Slow Response Time
    condition: avg_response_time > 5s
    duration: 15 minutes
    notify: slack

  - name: High Memory Usage
    condition: memory_usage > 80%
    duration: 10 minutes
    notify: email
```

---

## 9. Monitoring Checklist

### Essential (Must Have)
- [ ] Uptime monitoring configured (UptimeRobot/Pingdom)
- [ ] Health check endpoint tested
- [ ] Error tracking setup (Sentry)
- [ ] Alerts configured (email at minimum)
- [ ] Rate limit monitoring active

### Recommended (Should Have)
- [ ] Performance monitoring (Vercel Analytics)
- [ ] Log aggregation (Logtail/Papertrail)
- [ ] Custom metrics tracking
- [ ] Security event logging
- [ ] Weekly metric review scheduled

### Advanced (Nice to Have)
- [ ] Custom dashboards (Grafana)
- [ ] Real user monitoring (RUM)
- [ ] Synthetic monitoring
- [ ] A/B test analytics
- [ ] User behavior analytics

---

## 10. Daily Monitoring Routine

### Every Morning (5 minutes)

```bash
# Check these:
✓ Uptime status (all green?)
✓ Error count (any spikes?)
✓ Response times (under 5s?)
✓ Rate limit hits (unusual activity?)
```

### Weekly Review (30 minutes)

- Review error trends
- Check performance metrics
- Analyze user behavior
- Review security logs
- Plan optimizations

### Monthly Deep Dive (2 hours)

- Full security audit
- Performance optimization review
- Cost analysis
- Capacity planning
- Update documentation

---

## 11. Incident Response

### When Alert Fires

1. **Acknowledge**: Confirm you received alert
2. **Assess**: Check dashboard for severity
3. **Investigate**: Review logs and metrics
4. **Mitigate**: Quick fix or rollback
5. **Document**: Note what happened
6. **Post-Mortem**: Prevent recurrence

### Incident Checklist

```markdown
## Incident Report

**Date**: YYYY-MM-DD
**Time**: HH:MM UTC
**Severity**: Critical/High/Medium/Low

### What Happened
[Description]

### Impact
- Users affected: [number]
- Duration: [time]
- Services down: [list]

### Root Cause
[Technical cause]

### Resolution
[How it was fixed]

### Prevention
[What will prevent this in future]
```

---

## 12. Quick Start

### Minimal Setup (15 minutes)

1. **UptimeRobot** - 5 min
   - Sign up, add health check monitor
2. **Sentry** - 10 min
   - Install, configure, test

**Result**: Basic monitoring active ✅

### Recommended Setup (1 hour)

1. UptimeRobot
2. Sentry
3. Vercel Analytics (if using Vercel)
4. Structured logging
5. Alert rules

**Result**: Production-grade monitoring ✅

---

## Resources

- [Sentry Docs](https://docs.sentry.io/)
- [Vercel Analytics](https://vercel.com/analytics)
- [Web Vitals](https://web.dev/vitals/)
- [UptimeRobot](https://uptimerobot.com/)

---

**Next Step**: Implement minimal setup, then gradually add more sophisticated monitoring as your application grows!
