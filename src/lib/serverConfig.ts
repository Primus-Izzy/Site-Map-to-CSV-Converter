/**
 * Server-side configuration, read from the environment at call time.
 *
 * Values are parsed per call rather than once at module load so a test, or an
 * operator restarting with new settings, never sees a stale value baked into a
 * module-level constant. Parsing is cheap next to an outbound request.
 *
 * Every value is validated. `parseInt('abc')` is NaN, and NaN used to flow
 * straight into setTimeout (which fires immediately, so every fetch "timed
 * out") and into rate-limit comparisons (where `count <= NaN` is always false,
 * so every request was refused). An invalid value now falls back to the
 * default, with one warning per variable in the server log.
 */

const warned = new Set<string>();

function warnOnce(name: string, raw: string, fallback: number): void {
  if (warned.has(name)) return;
  warned.add(name);
  console.warn(
    `Ignoring ${name}=${JSON.stringify(raw)}: expected a whole number in range. Using ${fallback}.`
  );
}

export function intFromEnv(
  name: string,
  fallback: number,
  { min = 1, max = Number.MAX_SAFE_INTEGER }: { min?: number; max?: number } = {}
): number {
  const raw = process.env[name];
  if (raw === undefined || raw.trim() === '') return fallback;
  const value = Number(raw.trim());
  if (!Number.isInteger(value) || value < min || value > max) {
    warnOnce(name, raw, fallback);
    return fallback;
  }
  return value;
}

/** Limits for POST /api/fetch-sitemap. */
export function fetchConfig() {
  return {
    /** Time to response headers for one hop, including DNS and connect. */
    hopTimeoutMs: intFromEnv('FETCH_TIMEOUT', 15000),
    /** Hard ceiling on the whole fetch: every redirect hop plus the body. */
    totalTimeoutMs: intFromEnv('FETCH_TOTAL_TIMEOUT', 25000),
    /** Longest silence allowed between body chunks. */
    bodyIdleTimeoutMs: intFromEnv('BODY_IDLE_TIMEOUT', 10000),
    /** Ceiling on reading the body, also bounded by the total above. */
    bodyTotalTimeoutMs: intFromEnv('BODY_TOTAL_TIMEOUT', 60000),
    /** Largest body accepted, counted both as received and after decompression. */
    maxBytes: intFromEnv('MAX_SITEMAP_BYTES', 25 * 1024 * 1024),
    maxRedirects: 5,
    /** The request carries one URL of at most 2,048 characters. */
    maxRequestBodyBytes: 8 * 1024,
  };
}

/** Limits for POST /api/check-urls. */
export function urlCheckConfig() {
  return {
    maxUrls: intFromEnv('URL_CHECK_MAX_URLS', 50, { max: 500 }),
    concurrency: intFromEnv('URL_CHECK_CONCURRENCY', 3, { max: 10 }),
    /** Budget for one URL: every redirect hop and the GET fallback together. */
    perUrlTimeoutMs: intFromEnv('URL_CHECK_TIMEOUT', 8000),
    /** Budget for the whole run; URLs not started by then are reported as skipped. */
    totalTimeoutMs: intFromEnv('URL_CHECK_TOTAL_TIMEOUT', 25000),
    maxRedirects: 3,
    maxRequestBodyBytes: 256 * 1024,
  };
}
