import { NextRequest, NextResponse } from 'next/server';
import { BlockedAddressError, validateUrl } from '@/lib/ssrf';
import { UpstreamError, requestFollowingRedirects, requestOnce } from '@/lib/safeFetch';
import {
  checkRateLimit,
  getClientIdentifier,
  hostIdentifier,
  rateLimitHeaders,
  urlCheckHostPolicy,
  urlCheckPolicy,
} from '@/lib/rateLimit';
import { readJsonBody, RequestBodyError } from '@/lib/requestBody';
import { urlCheckConfig } from '@/lib/serverConfig';

/*
 * Status checking for the URLs in a sitemap.
 *
 * This is the most dangerous endpoint in the app, because one call from a
 * caller becomes many outbound requests. Treated carelessly it is a traffic
 * amplifier pointed at whatever host the caller names. The containment:
 *
 *  - every URL goes through the same SSRF validation and pinned agents as the
 *    sitemap fetcher, individually, including on each redirect hop
 *  - every URL must share one host, checked against the first, and a redirect
 *    that leaves that host is reported rather than followed
 *  - a hard cap on URLs per request, enforced server-side
 *  - its own per-client budget, far smaller than the fetch endpoint's
 *  - a per-destination budget shared by all clients, so many callers together
 *    still cannot point this deployment at one site harder than that
 *  - low concurrency, a deadline per URL covering every hop, and a deadline
 *    for the whole run
 *  - HEAD first, since a status code does not need a body
 *  - work stops when the caller disconnects
 *
 * Results stream back as newline-delimited JSON so a long run shows progress
 * rather than buffering, and so the connection cannot be held open silently.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const USER_AGENT = 'Sitemap-Tools-Suite/1.3 (status check; +https://github.com/Primus-Izzy/Site-Map-to-CSV-Converter)';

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
  const config = urlCheckConfig();
  const identifier = getClientIdentifier(request.headers);
  const limit = await checkRateLimit(identifier, urlCheckPolicy());
  const limitHeaders = rateLimitHeaders(limit);

  if (!limit.success) {
    return errorResponse(
      'Too many status checks. This endpoint makes one outbound request per URL, so it is limited more tightly than the rest of the app.',
      429,
      { ...limitHeaders, 'Retry-After': String(limit.resetSeconds) }
    );
  }

  let urls: unknown;
  try {
    urls = (await readJsonBody(request, config.maxRequestBodyBytes) as { urls?: unknown } | null)?.urls;
  } catch (error) {
    if (error instanceof RequestBodyError) {
      return errorResponse(error.message, error.status, limitHeaders);
    }
    return errorResponse('Request body must be valid JSON', 400, limitHeaders);
  }

  if (!Array.isArray(urls) || urls.length === 0) {
    return errorResponse('Provide a urls array', 400, limitHeaders);
  }

  if (urls.length > config.maxUrls) {
    return errorResponse(
      `At most ${config.maxUrls} URLs per request. Check a sample rather than a whole sitemap.`,
      400,
      limitHeaders
    );
  }

  const candidates = urls.filter((u): u is string => typeof u === 'string' && u.length <= 2048);
  if (candidates.length === 0) {
    return errorResponse('No usable URLs in the request', 400, limitHeaders);
  }

  // Every URL must be on the same host. Without this the endpoint would send
  // traffic to fifty unrelated domains on a stranger's behalf.
  let expectedHost: string | null = null;
  for (const candidate of candidates) {
    const validation = validateUrl(candidate);
    if (!validation.ok || !validation.url) continue;
    const host = hostIdentifier(validation.url);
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

  const controller = new AbortController();
  const abort = () => controller.abort();
  request.signal.addEventListener('abort', abort, { once: true });
  const runDeadline = Date.now() + config.totalTimeoutMs;
  const hostPolicy = urlCheckHostPolicy();

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(streamController) {
      const emit = (result: UrlCheckResult) => {
        if (controller.signal.aborted) return;
        try {
          streamController.enqueue(encoder.encode(JSON.stringify(result) + '\n'));
        } catch {
          // The reader has gone; stop producing.
          controller.abort();
        }
      };

      const skipped = (url: string, error: string): UrlCheckResult => ({
        url,
        status: null,
        ok: false,
        redirectCount: 0,
        elapsedMs: 0,
        error,
      });

      let index = 0;
      const worker = async () => {
        while (index < candidates.length && !controller.signal.aborted) {
          const current = candidates[index++];

          if (Date.now() >= runDeadline) {
            emit(skipped(current, 'Not checked: this run reached its time limit'));
            continue;
          }

          const validation = validateUrl(current);
          if (validation.ok && validation.url) {
            const hostLimit = await checkRateLimit(hostIdentifier(validation.url), hostPolicy);
            if (!hostLimit.success) {
              emit(
                skipped(
                  current,
                  `Not checked: ${validation.url.hostname} has had too many checks through this tool in the last minute`
                )
              );
              continue;
            }
          }

          emit(await checkOne(current, expectedHost, runDeadline, controller.signal));
        }
      };

      try {
        await Promise.all(
          Array.from({ length: Math.min(config.concurrency, candidates.length) }, worker)
        );
      } catch (error) {
        emit(skipped('', error instanceof Error ? error.message : 'Check failed'));
      } finally {
        request.signal.removeEventListener('abort', abort);
        try {
          streamController.close();
        } catch {
          // Already closed by a cancelled reader.
        }
      }
    },
    cancel() {
      // The browser stopped reading (Stop button, closed tab): abandon the run
      // and the requests in flight rather than finishing it for nobody.
      controller.abort();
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

async function checkOne(
  rawUrl: string,
  expectedHost: string | null,
  runDeadline: number,
  signal: AbortSignal
): Promise<UrlCheckResult> {
  const config = urlCheckConfig();
  const started = Date.now();
  const deadlineAt = Math.min(started + config.perUrlTimeoutMs, runDeadline);
  const remaining = () => Math.max(1, deadlineAt - Date.now());
  let redirectCount = 0;
  let lastUrl = rawUrl;

  const result = (fields: Partial<UrlCheckResult>): UrlCheckResult => ({
    url: rawUrl,
    status: null,
    ok: false,
    redirectCount,
    elapsedMs: Date.now() - started,
    ...fields,
  });

  try {
    const { response, url, redirects } = await requestFollowingRedirects(rawUrl, {
      method: 'HEAD',
      maxRedirects: config.maxRedirects,
      get timeoutMs() {
        return remaining();
      },
      signal,
      headers: { 'User-Agent': USER_AGENT },
      beforeHop: (hopUrl, hop) => {
        redirectCount = hop;
        lastUrl = hopUrl.toString();
        // Re-checked on every hop: a redirect to another host would otherwise
        // sidestep the single-host rule that bounds this endpoint.
        if (expectedHost && hostIdentifier(hopUrl) !== expectedHost) {
          throw new OffHostRedirect(hopUrl.hostname);
        }
        if (Date.now() >= deadlineAt) {
          throw new UpstreamError('timeout', 'Timed out');
        }
      },
    });
    response.destroy();
    redirectCount = redirects;

    let status = response.statusCode ?? 0;
    // 405 and 501 mean the server dislikes HEAD, not that the page is missing.
    if (status === 405 || status === 501) {
      const viaGet = await requestOnce(url, {
        method: 'GET',
        timeoutMs: remaining(),
        signal,
        headers: { 'User-Agent': USER_AGENT, Range: 'bytes=0-0' },
      });
      viaGet.destroy();
      status = viaGet.statusCode ?? 0;
    }

    return result({
      status,
      ok: status >= 200 && status < 300,
      redirectedTo: redirects > 0 ? url.toString() : undefined,
    });
  } catch (error) {
    if (error instanceof OffHostRedirect) {
      return result({
        redirectedTo: lastUrl,
        error: `Redirects off-host to ${error.host}, not followed`,
      });
    }
    return result({ error: describeFailure(error) });
  }
}

class OffHostRedirect extends Error {
  readonly host: string;
  constructor(host: string) {
    super(`Redirects off-host to ${host}`);
    this.host = host;
  }
}

function describeFailure(error: unknown): string {
  if (error instanceof BlockedAddressError) {
    // A hostname that resolved only to private addresses reads like one that
    // does not exist, so this cannot be used to map internal DNS names.
    return error.stage === 'dns' ? 'Host not found' : error.message;
  }
  if (error instanceof UpstreamError) {
    if (error.code === 'too-many-redirects') return `More than ${urlCheckConfig().maxRedirects} redirects`;
    if (error.code === 'timeout') return 'Timed out';
    if (error.code === 'aborted') return 'Cancelled';
    return error.message;
  }
  const code = (error as NodeJS.ErrnoException)?.code ?? '';
  if (code === 'ENOTFOUND' || code.startsWith('EAI_')) return 'Host not found';
  if (code === 'ECONNREFUSED') return 'Connection refused';
  if (code === 'ECONNRESET') return 'Connection reset';
  if (/CERT|SSL|TLS|SELF_SIGNED|ALTNAME/i.test(code)) return 'HTTPS certificate could not be verified';
  return 'Could not connect';
}
