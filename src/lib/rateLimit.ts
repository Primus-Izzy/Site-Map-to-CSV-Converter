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
// Default sits at or above NEXT_PUBLIC_MAX_SITEMAPS (50), because following a
// sitemap index costs one request per child. A lower default made the app trip
// its own limiter on any large index.
const MAX_REQUESTS = parseInt(process.env.RATE_LIMIT_MAX_REQUESTS || '60', 10);

const UPSTASH_URL = process.env.UPSTASH_REDIS_REST_URL;
const UPSTASH_TOKEN = process.env.UPSTASH_REDIS_REST_TOKEN;
const UPSTASH_TIMEOUT_MS = parseInt(process.env.RATE_LIMIT_BACKEND_TIMEOUT_MS || '1500', 10);

/**
 * The single header the deployment's proxy rewrites. Consulting a fixed list of
 * platform headers is unsafe: a proxy only rewrites the one it knows about and
 * forwards the rest verbatim, so any other header in the list is attacker
 * controlled and resets the counter on every request.
 *
 *   nginx / Docker / plain Node   x-forwarded-for   (the default)
 *   Vercel                        x-vercel-forwarded-for
 *   Cloudflare                    cf-connecting-ip
 */
const TRUSTED_IP_HEADER = (process.env.RATE_LIMIT_TRUSTED_HEADER || 'x-forwarded-for')
  .trim()
  .toLowerCase();

export interface LimitPolicy {
  /** Requests allowed per window. */
  max: number;
  /** Window length in seconds. */
  windowSeconds: number;
  /** Namespace, so one endpoint's budget cannot be spent by another. */
  bucket: string;
}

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

/*
 * Sweeping the map has to stay off the hot path. Sweeping on every request once
 * the map is large burns CPU, and a burst of unique identifiers inside a single
 * window frees nothing, so an attacker can hold the map at its ceiling and make
 * every request pay for a full scan.
 *
 * Two guards. The time check keeps the sweep to once per window. The ceiling
 * uses hysteresis, so a saturated map sweeps once per burst rather than once per
 * request. Eviction relies on Map preserving insertion order, which gives
 * oldest-first removal in O(evicted) with no array copy and no sort.
 */
const MAX_COUNTERS = 20000;
const SWEEP_ABOVE = Math.floor(MAX_COUNTERS * 1.1);
const EVICT_TO = Math.floor(MAX_COUNTERS * 0.9);
let lastPrune = 0;

function pruneExpired(now: number): void {
  const overCeiling = counters.size > SWEEP_ABOVE;
  if (counters.size < 5000) return;
  if (!overCeiling && now - lastPrune < WINDOW_SECONDS * 1000) return;
  lastPrune = now;

  for (const [key, counter] of counters) {
    if (counter.expiresAt <= now) counters.delete(key);
  }

  // Everything still live and still over the ceiling: drop the least recently
  // started windows until back under. Iterating keys() stops after the evicted
  // count rather than walking or sorting the whole map.
  if (counters.size > EVICT_TO) {
    let toEvict = counters.size - EVICT_TO;
    for (const key of counters.keys()) {
      if (toEvict-- <= 0) break;
      counters.delete(key);
    }
  }
}

function limitInMemory(identifier: string, policy: LimitPolicy): RateLimitResult {
  const now = Date.now();
  pruneExpired(now);

  const key = `${policy.bucket}:${identifier}`;
  const existing = counters.get(key);
  if (!existing || existing.expiresAt <= now) {
    const expiresAt = now + policy.windowSeconds * 1000;
    // Delete before set so a refreshed window moves to the end of the map's
    // insertion order, which is what makes oldest-first eviction meaningful.
    if (existing) counters.delete(key);
    counters.set(key, { count: 1, expiresAt });
    return {
      success: true,
      limit: policy.max,
      remaining: policy.max - 1,
      resetSeconds: policy.windowSeconds,
    };
  }

  existing.count += 1;
  const resetSeconds = Math.max(1, Math.ceil((existing.expiresAt - now) / 1000));
  return {
    success: existing.count <= policy.max,
    limit: policy.max,
    remaining: Math.max(0, policy.max - existing.count),
    resetSeconds,
  };
}

async function limitWithUpstash(
  identifier: string,
  policy: LimitPolicy
): Promise<RateLimitResult> {
  const key = `ratelimit:${policy.bucket}:${identifier}`;

  // INCR then set the TTL on first hit, in one pipelined round trip.
  // checkRateLimit runs before anything else in the request, so a hung limiter
  // would hang every request. Bound it.
  const response = await fetch(`${UPSTASH_URL}/pipeline`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${UPSTASH_TOKEN}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify([
      ['INCR', key],
      ['EXPIRE', key, String(policy.windowSeconds), 'NX'],
      ['TTL', key],
    ]),
    cache: 'no-store',
    signal: AbortSignal.timeout(UPSTASH_TIMEOUT_MS),
  });

  if (!response.ok) {
    throw new Error(`Upstash responded with ${response.status}`);
  }

  const payload = (await response.json()) as Array<{ result?: number; error?: string }>;

  // A pipeline returns HTTP 200 while carrying per-command failures inside the
  // array. Without this check a broken INCR reads as count 0, which lets every
  // request through while appearing to work.
  const failed = payload.find((entry) => entry?.error);
  if (failed) {
    throw new Error(`Upstash command failed: ${failed.error}`);
  }

  const rawCount = payload[0]?.result;
  if (typeof rawCount !== 'number' || !Number.isFinite(rawCount)) {
    throw new Error('Upstash returned no counter value');
  }

  const count = rawCount;
  const ttl = Number(payload[2]?.result ?? policy.windowSeconds);

  return {
    success: count <= policy.max,
    limit: policy.max,
    remaining: Math.max(0, policy.max - count),
    resetSeconds: ttl > 0 ? ttl : policy.windowSeconds,
  };
}

/** Default policy for the sitemap fetch endpoint. */
export const FETCH_POLICY: LimitPolicy = {
  max: MAX_REQUESTS,
  windowSeconds: WINDOW_SECONDS,
  bucket: 'fetch',
};

/**
 * Policy for URL status checking. One request there fans out into many outbound
 * requests, so its budget is far smaller and kept in its own bucket: spending
 * the fetch allowance must not buy status checks, or the other way round.
 */
export const URL_CHECK_POLICY: LimitPolicy = {
  max: parseInt(process.env.RATE_LIMIT_URL_CHECK_MAX || '4', 10),
  windowSeconds: parseInt(process.env.RATE_LIMIT_URL_CHECK_WINDOW || '60', 10),
  bucket: 'urlcheck',
};

export async function checkRateLimit(
  identifier: string,
  policy: LimitPolicy = FETCH_POLICY
): Promise<RateLimitResult> {
  if (UPSTASH_URL && UPSTASH_TOKEN) {
    try {
      return await limitWithUpstash(identifier, policy);
    } catch (error) {
      // A limiter outage must not take the endpoint down; degrade to the local window.
      console.error('Rate limit backend unavailable, falling back to in-memory:', error);
    }
  }
  return limitInMemory(identifier, policy);
}

/**
 * Client identity for rate limiting, read from exactly one header: the one the
 * deployment's proxy is known to rewrite (see TRUSTED_IP_HEADER).
 *
 * Only the leftmost value is used. A proxy that rewrites the header emits a
 * single address; anything after a comma came from the caller.
 */
export function getClientIdentifier(headers: Headers): string {
  const raw = headers.get(TRUSTED_IP_HEADER);
  const value = raw?.split(',')[0]?.trim();
  if (!value) return 'unknown';

  // Cap the length so a caller cannot use the identifier as unbounded storage
  // in the in-memory counter map.
  return value.slice(0, 45);
}

export function rateLimitHeaders(result: RateLimitResult): Record<string, string> {
  return {
    'X-RateLimit-Limit': String(result.limit),
    'X-RateLimit-Remaining': String(result.remaining),
    'X-RateLimit-Reset': String(result.resetSeconds),
  };
}
