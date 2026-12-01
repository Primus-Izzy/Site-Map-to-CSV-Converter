import http from 'node:http';
import https from 'node:https';
import zlib from 'node:zlib';
import type { Transform } from 'node:stream';
import { validateUrl, safeHttpAgent, safeHttpsAgent, BlockedAddressError } from '@/lib/ssrf';

/*
 * The one way server code requests a user-supplied URL.
 *
 * Built on node:http rather than an HTTP client library for three reasons:
 *  - node:http never routes through HTTP_PROXY or HTTPS_PROXY. axios did, and a
 *    proxy resolves the hostname itself, out of reach of the SSRF agents.
 *  - Every phase has a deadline. A client library's timeout usually starts once
 *    the socket connects, so a hung DNS lookup or a blackholed SYN could hold a
 *    request open for minutes.
 *  - Size limits apply to the bytes received and to the bytes after
 *    decompression, so neither a large body nor a gzip bomb gets through.
 *
 * Redirects are never followed automatically. Each hop is revalidated as a URL
 * and then resolved, validated and pinned again by the agents in ssrf.ts.
 */

export type UpstreamErrorCode =
  | 'timeout'
  | 'body-idle'
  | 'body-timeout'
  | 'too-large'
  | 'too-many-redirects'
  | 'bad-redirect'
  | 'bad-encoding'
  | 'aborted'
  | 'closed-early';

export class UpstreamError extends Error {
  readonly code: UpstreamErrorCode;
  constructor(code: UpstreamErrorCode, message: string) {
    super(message);
    this.name = 'UpstreamError';
    this.code = code;
  }
}

const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

export interface RequestOptions {
  method: 'GET' | 'HEAD';
  headers?: Record<string, string>;
  /** Deadline for response headers, covering DNS, connect and the wait. */
  timeoutMs: number;
  signal?: AbortSignal;
}

/** Makes one request through the pinned agents. Resolves once headers arrive. */
export function requestOnce(url: URL, options: RequestOptions): Promise<http.IncomingMessage> {
  return new Promise((resolve, reject) => {
    if (options.signal?.aborted) {
      reject(new UpstreamError('aborted', 'The request was cancelled'));
      return;
    }

    const secure = url.protocol === 'https:';
    const request = (secure ? https : http).request(url, {
      method: options.method,
      headers: options.headers,
      agent: secure ? safeHttpsAgent : safeHttpAgent,
    });

    let settled = false;
    const fail = (error: Error) => {
      if (settled) return;
      settled = true;
      cleanup();
      request.destroy(error);
      reject(error);
    };

    // The deadline is enforced here, not through the socket's idle timer, which
    // only starts once a connection exists.
    const timer = setTimeout(
      () => fail(new UpstreamError('timeout', 'The server took too long to respond')),
      options.timeoutMs
    );
    const onAbort = () => fail(new UpstreamError('aborted', 'The request was cancelled'));
    options.signal?.addEventListener('abort', onAbort, { once: true });

    const cleanup = () => {
      clearTimeout(timer);
      options.signal?.removeEventListener('abort', onAbort);
    };

    request.on('response', (response) => {
      if (settled) {
        response.destroy();
        return;
      }
      settled = true;
      cleanup();
      resolve(response);
    });
    // Stays attached for the request's lifetime: Node can still emit an error
    // after a timeout settled the promise, and an unhandled one would crash.
    request.on('error', (error) => fail(error));
    request.end();
  });
}

export interface RedirectOptions extends RequestOptions {
  maxRedirects: number;
  /**
   * Runs before every hop, with the validated URL about to be requested. Throw
   * to refuse the hop: this is where per-host budgets and same-host rules live.
   */
  beforeHop?: (url: URL, hop: number) => void | Promise<void>;
}

export interface RedirectResult {
  response: http.IncomingMessage;
  url: URL;
  redirects: number;
}

/**
 * Follows redirects by hand so every hop is validated. A public host can
 * redirect straight to an internal one, so trusting only the first URL would
 * bypass everything else.
 */
export async function requestFollowingRedirects(
  startUrl: string,
  options: RedirectOptions
): Promise<RedirectResult> {
  let current = startUrl;

  for (let hop = 0; hop <= options.maxRedirects; hop++) {
    const validation = validateUrl(current);
    if (!validation.ok || !validation.url) {
      throw new BlockedAddressError(validation.reason || 'Blocked URL');
    }
    const url = validation.url;
    await options.beforeHop?.(url, hop);

    const response = await requestOnce(url, options);
    if (!REDIRECT_STATUSES.has(response.statusCode ?? 0)) {
      return { response, url, redirects: hop };
    }

    response.destroy();
    const location = response.headers.location;
    if (!location) {
      throw new UpstreamError('bad-redirect', 'The server sent a redirect without a location');
    }
    try {
      // A relative Location is legal; resolve it against the URL that sent it.
      current = new URL(location, url).toString();
    } catch {
      throw new UpstreamError('bad-redirect', 'The server sent a redirect to a malformed URL');
    }
  }

  throw new UpstreamError('too-many-redirects', 'Too many redirects');
}

export interface ReadBodyOptions {
  /** Ceiling on bytes received and, separately, on bytes after decompression. */
  maxBytes: number;
  /** Longest gap allowed between chunks. */
  idleTimeoutMs: number;
  /** Absolute time (ms since epoch) by which the whole body must have arrived. */
  deadlineAt: number;
  signal?: AbortSignal;
}

function decoderFor(encoding: string): Transform | null | 'unsupported' {
  switch (encoding) {
    case '':
    case 'identity':
      return null;
    case 'gzip':
    case 'x-gzip':
      return zlib.createGunzip();
    case 'deflate':
      return zlib.createInflate();
    case 'br':
      return zlib.createBrotliDecompress();
    default:
      return 'unsupported';
  }
}

export function tooLargeMessage(maxBytes: number): string {
  return `The file exceeds the ${Math.round(maxBytes / 1024 / 1024)}MB limit`;
}

/**
 * Reads a response body under a byte cap, an idle deadline and a total
 * deadline, undoing any Content-Encoding on the way. A Content-Length header
 * is not trusted: it can be absent or understated. Destroying the response on
 * failure is what releases the socket; settling the promise alone would not.
 */
export function readBody(response: http.IncomingMessage, options: ReadBodyOptions): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const encoding = String(response.headers['content-encoding'] || '').trim().toLowerCase();
    const decoder = decoderFor(encoding);
    if (decoder === 'unsupported') {
      response.destroy();
      reject(new UpstreamError('bad-encoding', `Unsupported content encoding "${encoding}"`));
      return;
    }

    const chunks: Buffer[] = [];
    let received = 0;
    let decoded = 0;
    let settled = false;
    let idleTimer: NodeJS.Timeout | undefined;

    const finish = (error: Error | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(idleTimer);
      clearTimeout(totalTimer);
      options.signal?.removeEventListener('abort', onAbort);
      if (error) {
        response.destroy();
        decoder?.destroy();
        reject(error);
      } else {
        resolve(Buffer.concat(chunks));
      }
    };

    const totalTimer = setTimeout(
      () => finish(new UpstreamError('body-timeout', 'The server took too long to send the file')),
      Math.max(0, options.deadlineAt - Date.now())
    );
    const resetIdle = () => {
      clearTimeout(idleTimer);
      idleTimer = setTimeout(
        () => finish(new UpstreamError('body-idle', 'The server stopped sending data')),
        options.idleTimeoutMs
      );
    };
    const onAbort = () => finish(new UpstreamError('aborted', 'The request was cancelled'));
    if (options.signal?.aborted) {
      onAbort();
      return;
    }
    options.signal?.addEventListener('abort', onAbort, { once: true });
    resetIdle();

    const onDecoded = (chunk: Buffer) => {
      if (settled) return;
      decoded += chunk.length;
      if (decoded > options.maxBytes) {
        finish(new UpstreamError('too-large', tooLargeMessage(options.maxBytes)));
        return;
      }
      chunks.push(chunk);
    };

    if (decoder) {
      decoder.on('data', onDecoded);
      decoder.on('end', () => finish(null));
      decoder.on('error', () =>
        finish(new UpstreamError('bad-encoding', 'The server sent a corrupt compressed response'))
      );
    }

    response.on('data', (chunk: Buffer) => {
      if (settled) return;
      resetIdle();
      received += chunk.length;
      if (received > options.maxBytes) {
        finish(new UpstreamError('too-large', tooLargeMessage(options.maxBytes)));
        return;
      }
      if (decoder) decoder.write(chunk);
      else onDecoded(chunk);
    });
    response.on('end', () => {
      if (decoder) decoder.end();
      else finish(null);
    });
    response.on('error', (error) => finish(error));
    response.on('close', () => {
      if (!response.complete) {
        finish(new UpstreamError('closed-early', 'The server closed the connection mid-transfer'));
      }
    });
  });
}

/** True when a buffer starts with the gzip magic number. */
export function isGzip(buffer: Buffer): boolean {
  return buffer.length >= 2 && buffer[0] === 0x1f && buffer[1] === 0x8b;
}

/**
 * Inflates a gzip file (a sitemap.xml.gz served as a file, as opposed to
 * transport compression, which readBody already undid) under the same ceiling,
 * so a small compressed file cannot expand without bound.
 */
export function gunzipWithLimit(buffer: Buffer, maxBytes: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    zlib.gunzip(buffer, { maxOutputLength: maxBytes }, (error, result) => {
      if (!error) {
        resolve(result);
        return;
      }
      if ((error as NodeJS.ErrnoException).code === 'ERR_BUFFER_TOO_LARGE' || error instanceof RangeError) {
        reject(new UpstreamError('too-large', tooLargeMessage(maxBytes)));
        return;
      }
      reject(new UpstreamError('bad-encoding', 'The gzip file is corrupt or truncated'));
    });
  });
}
