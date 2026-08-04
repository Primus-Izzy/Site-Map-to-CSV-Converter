/**
 * Rate limiting for the sitemap fetch endpoint.
 *
 * The endpoint makes outbound requests on a caller's behalf, so leaving it open
 * lets anyone use the deployment as a free proxy and amplifier. Two backends:
 *
 *  - Upstash Redis over its REST API when UPSTASH_REDIS_REST_URL and
 *    UPSTASH_REDIS_REST_TOKEN are set. Correct across serverless instances.
 *  - An in-process fixed window otherwise. Fine for a single long-lived server
 *    or local development; on multi-instance serverless the effective limit is
 *    per instance, so set the Upstash vars for real deployments.
 */

const WINDOW_SECONDS = parseInt(process.env.RATE_LIMIT_WINDOW_SECONDS || '60', 10);
const MAX_REQUESTS = parseInt(process.env.RATE_LIMIT_MAX_REQUESTS || '20', 10);

const UPSTASH_URL = process.env.UPSTASH_REDIS_REST_URL;
const UPSTASH_TOKEN = process.env.UPSTASH_REDIS_REST_TOKEN;

export interface RateLimitResult {
  success: boolean;
  limit: number;
  remaining: number;
  resetSeconds: number;
}

interface Counter {
  count: number;
  expiresAt: number;
}

const counters = new Map<string, Counter>();

function pruneExpired(now: number): void {
  if (counters.size < 5000) return;
  for (const [key, counter] of counters) {
    if (counter.expiresAt <= now) counters.delete(key);
  }
}

function limitInMemory(identifier: string): RateLimitResult {
  const now = Date.now();
  pruneExpired(now);

  const existing = counters.get(identifier);
  if (!existing || existing.expiresAt <= now) {
    const expiresAt = now + WINDOW_SECONDS * 1000;
    counters.set(identifier, { count: 1, expiresAt });
    return {
      success: true,
      limit: MAX_REQUESTS,
      remaining: MAX_REQUESTS - 1,
      resetSeconds: WINDOW_SECONDS,
    };
  }

  existing.count += 1;
  const resetSeconds = Math.max(1, Math.ceil((existing.expiresAt - now) / 1000));
  return {
    success: existing.count <= MAX_REQUESTS,
    limit: MAX_REQUESTS,
    remaining: Math.max(0, MAX_REQUESTS - existing.count),
    resetSeconds,
  };
}

async function limitWithUpstash(identifier: string): Promise<RateLimitResult> {
  const key = `ratelimit:${identifier}`;

  // INCR then set the TTL on first hit, in one pipelined round trip.
  const response = await fetch(`${UPSTASH_URL}/pipeline`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${UPSTASH_TOKEN}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify([
      ['INCR', key],
      ['EXPIRE', key, String(WINDOW_SECONDS), 'NX'],
      ['TTL', key],
    ]),
    cache: 'no-store',
  });

  if (!response.ok) {
    throw new Error(`Upstash responded with ${response.status}`);
  }

  const payload = (await response.json()) as Array<{ result?: number; error?: string }>;
  const count = Number(payload[0]?.result ?? 0);
  const ttl = Number(payload[2]?.result ?? WINDOW_SECONDS);

  return {
    success: count <= MAX_REQUESTS,
    limit: MAX_REQUESTS,
    remaining: Math.max(0, MAX_REQUESTS - count),
    resetSeconds: ttl > 0 ? ttl : WINDOW_SECONDS,
  };
}

export async function checkRateLimit(identifier: string): Promise<RateLimitResult> {
  if (UPSTASH_URL && UPSTASH_TOKEN) {
    try {
      return await limitWithUpstash(identifier);
    } catch (error) {
      // A limiter outage must not take the endpoint down; degrade to the local window.
      console.error('Rate limit backend unavailable, falling back to in-memory:', error);
    }
  }
  return limitInMemory(identifier);
}

/**
 * Best-effort client identity. Only the leftmost x-forwarded-for entry is used,
 * and only because platform proxies (Vercel, Netlify, Cloudflare) rewrite it.
 */
export function getClientIdentifier(headers: Headers): string {
  const candidates = [
    headers.get('x-vercel-forwarded-for'),
    headers.get('cf-connecting-ip'),
    headers.get('x-real-ip'),
    headers.get('x-forwarded-for')?.split(',')[0],
  ];

  for (const candidate of candidates) {
    const value = candidate?.trim();
    if (value) return value;
  }
  return 'unknown';
}

export function rateLimitHeaders(result: RateLimitResult): Record<string, string> {
  return {
    'X-RateLimit-Limit': String(result.limit),
    'X-RateLimit-Remaining': String(result.remaining),
    'X-RateLimit-Reset': String(result.resetSeconds),
  };
}
