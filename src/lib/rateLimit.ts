import net from 'node:net';
import { intFromEnv } from '@/lib/serverConfig';

/**
 * Rate limiting for the endpoints that make outbound requests.
 *
 * Both make requests on a caller's behalf, so leaving them open lets anyone use
 * the deployment as a free proxy and amplifier. Two kinds of budget apply:
 *
 *  - per client, so one caller cannot run up the outbound traffic, and
 *  - per destination host, shared by every client, so a crowd of callers (or one
 *    caller with many addresses) still cannot point this deployment at a single
 *    third-party site harder than the host budget allows.
 *
 * Two backends:
 *  - Upstash Redis over its REST API when UPSTASH_REDIS_REST_URL and
 *    UPSTASH_REDIS_REST_TOKEN are set. Correct across serverless instances.
 *  - An in-process fixed window otherwise. Fine for a single long-lived server
 *    or local development; on multi-instance serverless every budget is per
 *    instance, so set the Upstash variables for real deployments.
 */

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

/** Per-client budget for POST /api/fetch-sitemap. */
export function fetchPolicy(): LimitPolicy {
  return {
    // Default sits at or above NEXT_PUBLIC_MAX_SITEMAPS (50), because following
    // a sitemap index costs one request per child.
    max: intFromEnv('RATE_LIMIT_MAX_REQUESTS', 60),
    windowSeconds: intFromEnv('RATE_LIMIT_WINDOW_SECONDS', 60),
    bucket: 'fetch',
  };
}

/**
 * Per-client budget for URL status checking. One request there fans out into
 * many outbound requests, so its budget is far smaller and kept in its own
 * bucket: spending the fetch allowance must not buy status checks.
 */
export function urlCheckPolicy(): LimitPolicy {
  return {
    max: intFromEnv('RATE_LIMIT_URL_CHECK_MAX', 4),
    windowSeconds: intFromEnv('RATE_LIMIT_URL_CHECK_WINDOW', 60),
    bucket: 'urlcheck',
  };
}

/** Fetches of any one destination host per window, across every client. */
export function fetchHostPolicy(): LimitPolicy {
  return {
    max: intFromEnv('FETCH_HOST_MAX_REQUESTS', 120),
    windowSeconds: intFromEnv('RATE_LIMIT_WINDOW_SECONDS', 60),
    bucket: 'fetch-host',
  };
}

/** URLs checked on any one destination host per window, across every client. */
export function urlCheckHostPolicy(): LimitPolicy {
  return {
    max: intFromEnv('URL_CHECK_HOST_MAX', 200),
    windowSeconds: intFromEnv('RATE_LIMIT_URL_CHECK_WINDOW', 60),
    bucket: 'urlcheck-host',
  };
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
 * Two guards. The time check keeps the sweep to once a minute. The ceiling uses
 * hysteresis, so a saturated map sweeps once per burst rather than once per
 * request. Eviction relies on Map preserving insertion order, which gives
 * oldest-first removal in O(evicted) with no array copy and no sort.
 */
const MAX_COUNTERS = 20000;
const SWEEP_ABOVE = Math.floor(MAX_COUNTERS * 1.1);
const EVICT_TO = Math.floor(MAX_COUNTERS * 0.9);
const SWEEP_INTERVAL_MS = 60_000;
let lastPrune = 0;

function pruneExpired(now: number): void {
  const overCeiling = counters.size > SWEEP_ABOVE;
  if (counters.size < 5000) return;
  if (!overCeiling && now - lastPrune < SWEEP_INTERVAL_MS) return;
  lastPrune = now;

  for (const [key, counter] of counters) {
    if (counter.expiresAt <= now) counters.delete(key);
  }

  // Everything still live and still over the ceiling: drop the least recently
  // started windows until back under.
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
  policy: LimitPolicy,
  upstashUrl: string,
  upstashToken: string
): Promise<RateLimitResult> {
  const key = `ratelimit:${policy.bucket}:${identifier}`;

  // INCR then set the TTL on first hit, in one pipelined round trip. This runs
  // before anything else in the request, so a hung limiter would hang every
  // request. Bound it.
  const response = await fetch(`${upstashUrl}/pipeline`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${upstashToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify([
      ['INCR', key],
      ['EXPIRE', key, String(policy.windowSeconds), 'NX'],
      ['TTL', key],
    ]),
    cache: 'no-store',
    signal: AbortSignal.timeout(intFromEnv('RATE_LIMIT_BACKEND_TIMEOUT_MS', 1500)),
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

  const count = payload[0]?.result;
  if (typeof count !== 'number' || !Number.isFinite(count)) {
    throw new Error('Upstash returned no counter value');
  }

  const ttl = Number(payload[2]?.result ?? policy.windowSeconds);

  return {
    success: count <= policy.max,
    limit: policy.max,
    remaining: Math.max(0, policy.max - count),
    resetSeconds: ttl > 0 ? ttl : policy.windowSeconds,
  };
}

export async function checkRateLimit(
  identifier: string,
  policy: LimitPolicy = fetchPolicy()
): Promise<RateLimitResult> {
  const upstashUrl = process.env.UPSTASH_REDIS_REST_URL;
  const upstashToken = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (upstashUrl && upstashToken) {
    try {
      return await limitWithUpstash(identifier, policy, upstashUrl, upstashToken);
    } catch (error) {
      // A limiter outage must not take the endpoint down; degrade to the local window.
      console.error('Rate limit backend unavailable, falling back to in-memory:', error);
    }
  }
  return limitInMemory(identifier, policy);
}

/** Identifier for a destination host budget. Case and a trailing dot are not distinctions. */
export function hostIdentifier(url: URL): string {
  return url.hostname.toLowerCase().replace(/\.+$/, '');
}

/**
 * The 64-bit network prefix of an IPv6 address. A single IPv6 subscriber is
 * normally handed a whole /64, so limiting per address would let one client
 * rotate through 2^64 fresh counters. IPv4-mapped addresses become plain IPv4.
 */
function ipv6Bucket(address: string): string {
  const mapped = /^(?:0{0,4}:){0,5}(?:0{0,4}:)?ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(address);
  if (mapped && net.isIPv4(mapped[1])) return mapped[1];

  const [head, tail = ''] = address.toLowerCase().split('::');
  const headGroups = head ? head.split(':') : [];
  const tailGroups = tail ? tail.split(':') : [];
  const missing = 8 - headGroups.length - tailGroups.length;
  const groups = address.includes('::')
    ? [...headGroups, ...Array(Math.max(0, missing)).fill('0'), ...tailGroups]
    : headGroups;
  const prefix = groups
    .slice(0, 4)
    .map((group) => (parseInt(group, 16) || 0).toString(16))
    .join(':');
  return `${prefix}::/64`;
}

let warnedMissingHeader = false;

/**
 * Client identity for rate limiting, read from exactly one header: the one the
 * deployment's proxy is known to rewrite, named by RATE_LIMIT_TRUSTED_HEADER.
 * Consulting a list of platform headers is unsafe: a proxy only rewrites the
 * one it knows about and forwards the rest verbatim, so any other header in the
 * list is caller-controlled and resets the counter on every request.
 *
 *   nginx / Docker / plain Node   x-forwarded-for   (the default)
 *   Vercel                        x-forwarded-for or x-vercel-forwarded-for
 *   Cloudflare                    cf-connecting-ip
 *
 * Only the leftmost value is used. A proxy that rewrites the header emits a
 * single address; anything after a comma came from the caller.
 */
export function getClientIdentifier(headers: Headers): string {
  const headerName = (process.env.RATE_LIMIT_TRUSTED_HEADER || 'x-forwarded-for')
    .trim()
    .toLowerCase();
  let value = headers.get(headerName)?.split(',')[0]?.trim() ?? '';

  if (!value) {
    if (!warnedMissingHeader) {
      warnedMissingHeader = true;
      console.warn(
        `Rate limiting: no ${headerName} header on the request, so every such caller shares one budget. Check RATE_LIMIT_TRUSTED_HEADER.`
      );
    }
    return 'unknown';
  }

  // Some proxies append a port: "203.0.113.7:51234" or "[2001:db8::1]:443".
  const bracketed = /^\[([^\]]+)\](?::\d+)?$/.exec(value);
  if (bracketed) value = bracketed[1];
  else if (/^\d+\.\d+\.\d+\.\d+:\d+$/.test(value)) value = value.slice(0, value.lastIndexOf(':'));

  if (net.isIPv6(value)) return ipv6Bucket(value);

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
