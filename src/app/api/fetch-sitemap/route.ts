import { NextRequest, NextResponse } from 'next/server';
import axios, { AxiosResponse } from 'axios';
import { Readable } from 'node:stream';
import { validateUrl, safeHttpAgent, safeHttpsAgent, BlockedAddressError } from '@/lib/ssrf';
import { checkRateLimit, getClientIdentifier, rateLimitHeaders } from '@/lib/rateLimit';

// dns.lookup and the custom HTTP agents require the Node runtime, not edge.
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const FETCH_TIMEOUT = parseInt(process.env.FETCH_TIMEOUT || '15000', 10);
const MAX_CONTENT_BYTES = parseInt(process.env.MAX_SITEMAP_BYTES || String(25 * 1024 * 1024), 10);
const MAX_REDIRECTS = 5;

const VALID_CONTENT_TYPES = [
  'application/xml',
  'text/xml',
  'application/rss+xml',
  'application/atom+xml',
  'application/octet-stream',
  'text/plain',
  'application/gzip',
];

function errorResponse(message: string, status: number, headers: Record<string, string> = {}) {
  return NextResponse.json({ success: false, error: message }, { status, headers });
}

export async function POST(request: NextRequest) {
  const identifier = getClientIdentifier(request.headers);
  const limit = await checkRateLimit(identifier);
  const limitHeaders = rateLimitHeaders(limit);

  if (!limit.success) {
    return errorResponse('Too many requests. Please wait and try again.', 429, {
      ...limitHeaders,
      'Retry-After': String(limit.resetSeconds),
    });
  }

  let url: string;
  try {
    const body = await request.json();
    url = body?.url;
  } catch {
    return errorResponse('Request body must be valid JSON', 400, limitHeaders);
  }

  if (!url || typeof url !== 'string') {
    return errorResponse('URL is required', 400, limitHeaders);
  }

  if (url.length > 2048) {
    return errorResponse('URL is too long', 400, limitHeaders);
  }

  try {
    const { data, finalUrl } = await fetchWithRevalidatedRedirects(url);
    return NextResponse.json({ success: true, data, finalUrl }, { headers: limitHeaders });
  } catch (error) {
    return handleFetchError(error, limitHeaders);
  }
}

/**
 * Follows redirects manually so that every hop is validated. Letting axios follow
 * them would only check the URL the user typed, and a public host can redirect
 * straight to an internal one.
 */
async function fetchWithRevalidatedRedirects(
  startUrl: string
): Promise<{ data: string; finalUrl: string }> {
  let current = startUrl;

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const validation = validateUrl(current);
    if (!validation.ok || !validation.url) {
      throw new BlockedAddressError(validation.reason || 'Blocked URL');
    }

    const response: AxiosResponse = await axios.get(validation.url.toString(), {
      timeout: FETCH_TIMEOUT,
      maxRedirects: 0,
      responseType: 'stream',
      httpAgent: safeHttpAgent,
      httpsAgent: safeHttpsAgent,
      decompress: true,
      headers: {
        'User-Agent': 'Sitemap-Tools-Suite/1.0 (+https://github.com/)',
        Accept: 'application/xml, text/xml, application/rss+xml, text/plain;q=0.8, */*;q=0.5',
        'Accept-Encoding': 'gzip, deflate',
      },
      validateStatus: (status) => (status >= 200 && status < 300) || (status >= 300 && status < 400),
    });

    if (response.status >= 300 && response.status < 400) {
      response.data?.destroy?.();
      const location = response.headers['location'];
      if (!location) {
        throw new HttpUpstreamError('Upstream sent a redirect without a location', 502);
      }
      // Relative Location headers are legal; resolve against the current URL.
      current = new URL(location, validation.url).toString();
      continue;
    }

    const contentType = String(response.headers['content-type'] || '');
    if (contentType && !VALID_CONTENT_TYPES.some((t) => contentType.toLowerCase().includes(t))) {
      response.data?.destroy?.();
      throw new HttpUpstreamError(
        `Expected an XML sitemap but the server returned "${contentType.split(';')[0]}"`,
        415
      );
    }

    const declaredLength = parseInt(String(response.headers['content-length'] || '0'), 10);
    if (declaredLength > MAX_CONTENT_BYTES) {
      response.data?.destroy?.();
      throw new HttpUpstreamError(
        `Sitemap exceeds the ${Math.round(MAX_CONTENT_BYTES / 1024 / 1024)}MB limit`,
        413
      );
    }

    const data = await readStreamWithLimit(response.data, MAX_CONTENT_BYTES);
    return { data, finalUrl: validation.url.toString() };
  }

  throw new HttpUpstreamError('Too many redirects', 502);
}

/**
 * Reads the body while enforcing the byte cap as it arrives. A Content-Length
 * header alone is not trustworthy — it can be absent or understated.
 */
async function readStreamWithLimit(stream: Readable, maxBytes: number): Promise<string> {
  const chunks: Buffer[] = [];
  let total = 0;

  return new Promise((resolve, reject) => {
    stream.on('data', (chunk: Buffer) => {
      total += chunk.length;
      if (total > maxBytes) {
        stream.destroy();
        reject(
          new HttpUpstreamError(
            `Sitemap exceeds the ${Math.round(maxBytes / 1024 / 1024)}MB limit`,
            413
          )
        );
        return;
      }
      chunks.push(chunk);
    });
    stream.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    stream.on('error', reject);
  });
}

class HttpUpstreamError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'HttpUpstreamError';
    this.status = status;
  }
}

function handleFetchError(error: unknown, headers: Record<string, string>) {
  if (error instanceof BlockedAddressError) {
    return errorResponse(error.message, 400, headers);
  }

  if (error instanceof HttpUpstreamError) {
    return errorResponse(error.message, error.status, headers);
  }

  if (axios.isAxiosError(error)) {
    // A blocked DNS result surfaces through the agent's lookup hook.
    if (error.cause instanceof BlockedAddressError) {
      return errorResponse(error.cause.message, 400, headers);
    }

    if (error.code === 'ECONNABORTED' || error.code === 'ETIMEDOUT') {
      return errorResponse('The sitemap server took too long to respond', 504, headers);
    }

    if (error.response) {
      const upstream = error.response.status;
      // Never mirror an upstream status directly: it can be outside the range
      // Next accepts, and it leaks upstream behaviour into our own contract.
      const status = upstream >= 400 && upstream < 500 ? 404 : 502;
      return errorResponse(
        `The sitemap server responded with HTTP ${upstream}`,
        status,
        headers
      );
    }

    return errorResponse('Could not reach the sitemap server', 502, headers);
  }

  console.error('Unexpected fetch-sitemap error:', error);
  return errorResponse('Failed to fetch sitemap', 500, headers);
}
