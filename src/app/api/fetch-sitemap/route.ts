import { NextRequest, NextResponse } from 'next/server';
import { BlockedAddressError } from '@/lib/ssrf';
import {
  UpstreamError,
  requestFollowingRedirects,
  readBody,
  isGzip,
  gunzipWithLimit,
  tooLargeMessage,
} from '@/lib/safeFetch';
import {
  checkRateLimit,
  fetchHostPolicy,
  fetchPolicy,
  getClientIdentifier,
  hostIdentifier,
  rateLimitHeaders,
} from '@/lib/rateLimit';
import { readJsonBody, RequestBodyError } from '@/lib/requestBody';
import { fetchConfig } from '@/lib/serverConfig';

/*
 * Fetches a sitemap, sitemap index, text URL list or robots.txt by URL, because
 * a browser cannot fetch another origin. This is the app's main outbound
 * surface, so every request is contained:
 *
 *  - per-client and per-destination-host rate limits
 *  - SSRF validation of the URL, then DNS resolved once, validated and pinned
 *    for the connection, on the first request and on every redirect hop
 *  - at most five redirects
 *  - deadlines for headers, for silence mid-body and for the whole fetch
 *  - a size cap on the bytes received and on the bytes after decompression,
 *    including a gzipped sitemap.xml.gz
 *  - the upstream request is cancelled if the caller disconnects
 */

// The pinned agents need the Node runtime, not edge.
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const ACCEPTED_CONTENT_TYPES = [
  'application/xml',
  'text/xml',
  'application/rss+xml',
  'application/atom+xml',
  'application/octet-stream',
  'binary/octet-stream',
  'text/plain',
  // A sitemap.xml.gz served as a file rather than with transport compression.
  'application/gzip',
  'application/x-gzip',
];

class FetchRefusal extends Error {
  readonly status: number;
  readonly headers: Record<string, string>;
  constructor(message: string, status: number, headers: Record<string, string> = {}) {
    super(message);
    this.name = 'FetchRefusal';
    this.status = status;
    this.headers = headers;
  }
}

function errorResponse(message: string, status: number, headers: Record<string, string> = {}) {
  return NextResponse.json({ success: false, error: message }, { status, headers });
}

export async function POST(request: NextRequest) {
  const config = fetchConfig();
  const identifier = getClientIdentifier(request.headers);
  const limit = await checkRateLimit(identifier, fetchPolicy());
  const limitHeaders = rateLimitHeaders(limit);

  if (!limit.success) {
    return errorResponse('Too many requests. Please wait and try again.', 429, {
      ...limitHeaders,
      'Retry-After': String(limit.resetSeconds),
    });
  }

  let url: unknown;
  try {
    url = (await readJsonBody(request, config.maxRequestBodyBytes) as { url?: unknown } | null)?.url;
  } catch (error) {
    if (error instanceof RequestBodyError) {
      return errorResponse(error.message, error.status, limitHeaders);
    }
    return errorResponse('Request body must be valid JSON', 400, limitHeaders);
  }

  if (!url || typeof url !== 'string') {
    return errorResponse('URL is required', 400, limitHeaders);
  }
  if (url.length > 2048) {
    return errorResponse('URL is too long', 400, limitHeaders);
  }

  try {
    const { data, finalUrl } = await fetchDocument(url, request.signal);
    return NextResponse.json({ success: true, data, finalUrl }, { headers: limitHeaders });
  } catch (error) {
    return handleFetchError(error, limitHeaders);
  }
}

async function fetchDocument(
  startUrl: string,
  signal: AbortSignal
): Promise<{ data: string; finalUrl: string }> {
  const config = fetchConfig();
  const deadlineAt = Date.now() + config.totalTimeoutMs;
  const hostPolicy = fetchHostPolicy();

  const { response, url } = await requestFollowingRedirects(startUrl, {
    method: 'GET',
    maxRedirects: config.maxRedirects,
    timeoutMs: config.hopTimeoutMs,
    signal,
    headers: {
      'User-Agent': 'Sitemap-Tools-Suite/1.3 (+https://github.com/Primus-Izzy/Site-Map-to-CSV-Converter)',
      Accept: 'application/xml, text/xml, application/rss+xml, text/plain;q=0.8, */*;q=0.5',
      'Accept-Encoding': 'gzip, br',
    },
    beforeHop: async (hopUrl) => {
      if (Date.now() >= deadlineAt) {
        throw new UpstreamError('timeout', 'The sitemap server took too long to respond');
      }
      // Every hop spends the destination's budget, so redirect chains count too.
      const hostLimit = await checkRateLimit(hostIdentifier(hopUrl), hostPolicy);
      if (!hostLimit.success) {
        throw new FetchRefusal(
          `${hopUrl.hostname} has been fetched too often through this tool in the last minute. Try again in ${hostLimit.resetSeconds} seconds.`,
          429,
          { 'Retry-After': String(hostLimit.resetSeconds) }
        );
      }
    },
  });

  const status = response.statusCode ?? 0;
  if (status < 200 || status >= 300) {
    response.destroy();
    // Never mirror an upstream status directly: it can be outside the range
    // Next accepts, and it leaks upstream behaviour into our own contract.
    throw new FetchRefusal(
      `The server responded with HTTP ${status}`,
      status >= 400 && status < 500 ? 404 : 502
    );
  }

  // A missing content-type is treated as unknown and refused, because an HTML
  // page sent without one otherwise fails later as a confusing parse error.
  const contentType = String(response.headers['content-type'] || '').toLowerCase();
  if (!ACCEPTED_CONTENT_TYPES.some((type) => contentType.includes(type))) {
    response.destroy();
    throw new FetchRefusal(
      contentType
        ? `Expected a sitemap but the server returned "${contentType.split(';')[0]}"`
        : 'The server did not say what it sent, and it does not look like a sitemap.',
      415
    );
  }

  const declaredLength = Number(response.headers['content-length']);
  if (Number.isFinite(declaredLength) && declaredLength > config.maxBytes) {
    response.destroy();
    throw new UpstreamError('too-large', tooLargeMessage(config.maxBytes));
  }

  let body = await readBody(response, {
    maxBytes: config.maxBytes,
    idleTimeoutMs: config.bodyIdleTimeoutMs,
    deadlineAt: Math.min(deadlineAt, Date.now() + config.bodyTotalTimeoutMs),
    signal,
  });

  // sitemap.xml.gz: the file itself is gzip, whatever the headers claimed.
  if (isGzip(body)) {
    body = await gunzipWithLimit(body, config.maxBytes);
  }

  return { data: body.toString('utf8'), finalUrl: url.toString() };
}

function isCertificateError(code: string): boolean {
  return /CERT|SSL|TLS|SELF_SIGNED|ALTNAME/i.test(code);
}

function handleFetchError(error: unknown, headers: Record<string, string>) {
  if (error instanceof FetchRefusal) {
    return errorResponse(error.message, error.status, { ...headers, ...error.headers });
  }

  if (error instanceof BlockedAddressError) {
    // A URL that names a blocked target is reported plainly: that is derived
    // from the URL alone. A hostname that only resolved to private addresses is
    // reported like a host that does not exist, so the endpoint cannot be used
    // to discover which internal names the server's resolver knows.
    if (error.stage === 'dns') {
      console.warn(`fetch-sitemap refused a private address: ${error.message}`);
      return errorResponse('Could not reach the sitemap server', 502, headers);
    }
    return errorResponse(error.message, 400, headers);
  }

  if (error instanceof UpstreamError) {
    switch (error.code) {
      case 'too-large':
        return errorResponse(error.message, 413, headers);
      case 'timeout':
        return errorResponse('The sitemap server took too long to respond', 504, headers);
      case 'body-idle':
        return errorResponse('The sitemap server stopped sending data', 504, headers);
      case 'body-timeout':
        return errorResponse('The sitemap server took too long to send the file', 504, headers);
      case 'aborted':
        return errorResponse('The request was cancelled', 400, headers);
      default:
        return errorResponse(error.message, 502, headers);
    }
  }

  // DNS failures, refused and reset connections. Only public addresses are ever
  // connected to, so these say nothing about the server's own network.
  const code = (error as NodeJS.ErrnoException)?.code;
  if (code && isCertificateError(code)) {
    return errorResponse("The sitemap server's HTTPS certificate could not be verified", 502, headers);
  }
  if (code) {
    return errorResponse('Could not reach the sitemap server', 502, headers);
  }

  console.error('Unexpected fetch-sitemap error:', error);
  return errorResponse('Failed to fetch sitemap', 500, headers);
}
