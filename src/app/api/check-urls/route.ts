import { NextRequest, NextResponse } from 'next/server';
import axios from 'axios';
import { validateUrl, safeHttpAgent, safeHttpsAgent, BlockedAddressError } from '@/lib/ssrf';
import {
  checkRateLimit,
  getClientIdentifier,
  rateLimitHeaders,
  URL_CHECK_POLICY,
} from '@/lib/rateLimit';

/*
 * Status checking for the URLs in a sitemap.
 *
 * This is the most dangerous endpoint in the app, because one call from a
 * caller becomes many outbound requests. Treated carelessly it is a traffic
 * amplifier pointed at whatever host the caller names. The containment:
 *
 *  - every URL goes through the same SSRF validation and safe-lookup agents as
 *    the sitemap fetcher, individually, including on each redirect hop
 *  - a hard cap on URLs per request, enforced server-side
 *  - its own rate-limit bucket, far smaller than the fetch endpoint, so the
 *    fetch allowance cannot be spent here
 *  - every URL must share one host, which is checked against the first: this is
 *    a tool for checking your own sitemap, not for spraying requests around
 *  - low concurrency and short per-URL timeouts
 *  - HEAD first, since a status code does not need a body
 *
 * Results stream back as newline-delimited JSON so a long run shows progress
 * rather than buffering, and so the connection cannot be held open silently.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_URLS = parseInt(process.env.URL_CHECK_MAX_URLS || '50', 10);
const CONCURRENCY = parseInt(process.env.URL_CHECK_CONCURRENCY || '3', 10);
const PER_URL_TIMEOUT = parseInt(process.env.URL_CHECK_TIMEOUT || '8000', 10);
const MAX_REDIRECTS = 3;
const MAX_REQUEST_BODY_BYTES = 256 * 1024;

export interface UrlCheckResult {
  url: string;
  status: number | null;
  ok: boolean;
  redirectedTo?: string;
  redirectCount: number;
  elapsedMs: number;
  error?: string;
}

function errorResponse(message: string, status: number, headers: Record<string, string> = {}) {
  return NextResponse.json({ success: false, error: message }, { status, headers });
}

export async function POST(request: NextRequest) {
  const identifier = getClientIdentifier(request.headers);
  const limit = await checkRateLimit(identifier, URL_CHECK_POLICY);
  const limitHeaders = rateLimitHeaders(limit);

  if (!limit.success) {
    return errorResponse(
      'Too many status checks. This endpoint makes one outbound request per URL, so it is limited more tightly than the rest of the app.',
      429,
      { ...limitHeaders, 'Retry-After': String(limit.resetSeconds) }
    );
  }

  const declared = parseInt(request.headers.get('content-length') || '0', 10);
  if (declared > MAX_REQUEST_BODY_BYTES) {
    return errorResponse('Request body is too large', 413, limitHeaders);
  }

  let urls: unknown;
  try {
    const raw = await request.text();
    if (raw.length > MAX_REQUEST_BODY_BYTES) {
      return errorResponse('Request body is too large', 413, limitHeaders);
    }
    urls = JSON.parse(raw)?.urls;
  } catch {
    return errorResponse('Request body must be valid JSON', 400, limitHeaders);
  }

  if (!Array.isArray(urls) || urls.length === 0) {
    return errorResponse('Provide a urls array', 400, limitHeaders);
  }

  if (urls.length > MAX_URLS) {
    return errorResponse(
      `At most ${MAX_URLS} URLs per request. Check a sample rather than a whole sitemap.`,
      400,
      limitHeaders
    );
  }

  const candidates = urls.filter((u): u is string => typeof u === 'string' && u.length <= 2048);
  if (candidates.length === 0) {
    return errorResponse('No usable URLs in the request', 400, limitHeaders);
  }

  // Every URL must be on the same host. Without this the endpoint would happily
  // send traffic to fifty unrelated domains on a stranger's behalf.
  let expectedHost: string | null = null;
  for (const candidate of candidates) {
    const validation = validateUrl(candidate);
    if (!validation.ok || !validation.url) continue;
    const host = validation.url.hostname.toLowerCase();
    if (expectedHost === null) {
      expectedHost = host;
    } else if (host !== expectedHost) {
      return errorResponse(
        'All URLs in one request must share a hostname. Check one site at a time.',
        400,
        limitHeaders
      );
    }
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const emit = (result: UrlCheckResult) => {
        controller.enqueue(encoder.encode(JSON.stringify(result) + '\n'));
      };

      let index = 0;
      const workers = Array.from({ length: Math.min(CONCURRENCY, candidates.length) }, async () => {
        while (index < candidates.length) {
          const current = candidates[index++];
          emit(await checkOne(current, expectedHost));
        }
      });

      try {
        await Promise.all(workers);
      } catch (error) {
        emit({
          url: '',
          status: null,
          ok: false,
          redirectCount: 0,
          elapsedMs: 0,
          error: error instanceof Error ? error.message : 'Check failed',
        });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      ...limitHeaders,
      'Content-Type': 'application/x-ndjson; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Accel-Buffering': 'no',
    },
  });
}

async function checkOne(rawUrl: string, expectedHost: string | null): Promise<UrlCheckResult> {
  const started = Date.now();
  let current = rawUrl;
  let redirectCount = 0;

  try {
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      const validation = validateUrl(current);
      if (!validation.ok || !validation.url) {
        throw new BlockedAddressError(validation.reason || 'Blocked URL');
      }

      // Re-checked on every hop: a redirect to another host would otherwise
      // sidestep the single-host rule that bounds this endpoint.
      if (expectedHost && validation.url.hostname.toLowerCase() !== expectedHost) {
        return {
          url: rawUrl,
          status: null,
          ok: false,
          redirectCount,
          elapsedMs: Date.now() - started,
          error: `Redirects off-host to ${validation.url.hostname}, not followed`,
        };
      }

      const response = await axios.request({
        url: validation.url.toString(),
        // A status code does not need a body. Some servers reject HEAD, and the
        // fallback below handles that.
        method: 'HEAD',
        timeout: PER_URL_TIMEOUT,
        maxRedirects: 0,
        httpAgent: safeHttpAgent,
        httpsAgent: safeHttpsAgent,
        headers: { 'User-Agent': 'Sitemap-Tools-Suite/1.0 (status check)' },
        validateStatus: () => true,
      });

      if (response.status >= 300 && response.status < 400 && response.headers['location']) {
        redirectCount++;
        current = new URL(String(response.headers['location']), validation.url).toString();
        continue;
      }

      // 405 and 501 mean the server dislikes HEAD, not that the page is missing.
      if (response.status === 405 || response.status === 501) {
        const viaGet = await axios.request({
          url: validation.url.toString(),
          method: 'GET',
          timeout: PER_URL_TIMEOUT,
          maxRedirects: 0,
          httpAgent: safeHttpAgent,
          httpsAgent: safeHttpsAgent,
          responseType: 'stream',
          headers: { 'User-Agent': 'Sitemap-Tools-Suite/1.0 (status check)', Range: 'bytes=0-0' },
          validateStatus: () => true,
        });
        viaGet.data?.destroy?.();
        return {
          url: rawUrl,
          status: viaGet.status,
          ok: viaGet.status >= 200 && viaGet.status < 300,
          redirectCount,
          redirectedTo: redirectCount > 0 ? current : undefined,
          elapsedMs: Date.now() - started,
        };
      }

      return {
        url: rawUrl,
        status: response.status,
        ok: response.status >= 200 && response.status < 300,
        redirectCount,
        redirectedTo: redirectCount > 0 ? current : undefined,
        elapsedMs: Date.now() - started,
      };
    }

    return {
      url: rawUrl,
      status: null,
      ok: false,
      redirectCount,
      elapsedMs: Date.now() - started,
      error: `More than ${MAX_REDIRECTS} redirects`,
    };
  } catch (error) {
    let message = 'Request failed';
    if (error instanceof BlockedAddressError) message = error.message;
    else if (axios.isAxiosError(error)) {
      if (error.cause instanceof BlockedAddressError) message = error.cause.message;
      else if (error.code === 'ECONNABORTED' || error.code === 'ETIMEDOUT') message = 'Timed out';
      else if (error.code === 'ENOTFOUND') message = 'Host not found';
      else if (error.code === 'ECONNREFUSED') message = 'Connection refused';
      else message = 'Could not connect';
    }

    return {
      url: rawUrl,
      status: null,
      ok: false,
      redirectCount,
      elapsedMs: Date.now() - started,
      error: message,
    };
  }
}
