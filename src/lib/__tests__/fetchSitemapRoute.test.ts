import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach } from 'vitest';
import zlib from 'node:zlib';
import { NextRequest } from 'next/server';
import { POST } from '@/app/api/fetch-sitemap/route';
import {
  startFixtureServer,
  installRecordingSeam,
  jsonRequest,
  freshClient,
  freshHost,
  dnsNotFound,
  withEnv,
  sleep,
  type FixtureServer,
  type RecordingSeam,
} from './helpers/network';

/*
 * POST /api/fetch-sitemap end to end, with a local fixture server standing in
 * for the internet through the network seam. Nothing here relaxes a guard.
 */

const SITEMAP = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url><loc>https://example.com/</loc></url>
  <url><loc>https://example.com/about</loc></url>
</urlset>`;

let server: FixtureServer;
let seam: RecordingSeam;
let restoreEnv: () => void;

beforeAll(async () => {
  server = await startFixtureServer();
});

afterAll(async () => {
  await server.close();
});

beforeEach(() => {
  server.reset();
  server.setHandler((_req, res) => {
    res.writeHead(200, { 'content-type': 'application/xml' });
    res.end(SITEMAP);
  });
  seam = installRecordingSeam(server);
  restoreEnv = withEnv({
    RATE_LIMIT_TRUSTED_HEADER: undefined,
    RATE_LIMIT_MAX_REQUESTS: undefined,
    FETCH_HOST_MAX_REQUESTS: undefined,
    FETCH_TIMEOUT: undefined,
    FETCH_TOTAL_TIMEOUT: undefined,
    BODY_IDLE_TIMEOUT: undefined,
    MAX_SITEMAP_BYTES: undefined,
  });
});

afterEach(() => {
  seam.uninstall();
  restoreEnv();
});

async function fetchSitemap(url: string, options: Parameters<typeof jsonRequest>[2] = {}) {
  const response = await POST(jsonRequest('/api/fetch-sitemap', { url }, options));
  const body = await response.json();
  return { status: response.status, body, headers: response.headers };
}

describe('POST /api/fetch-sitemap', () => {
  it('fetches a sitemap through the pinned connection', async () => {
    const host = freshHost();
    const { status, body } = await fetchSitemap(`http://${host}/sitemap.xml`);
    expect(status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.data).toContain('<loc>https://example.com/about</loc>');
    expect(body.finalUrl).toBe(`http://${host}/sitemap.xml`);
    expect(server.requests).toEqual([`GET ${host} /sitemap.xml`]);
  });

  it('inflates a sitemap.xml.gz served as a gzip file', async () => {
    server.setHandler((_req, res) => {
      res.writeHead(200, { 'content-type': 'application/x-gzip' });
      res.end(zlib.gzipSync(SITEMAP));
    });
    const { status, body } = await fetchSitemap(`http://${freshHost()}/sitemap.xml.gz`);
    expect(status).toBe(200);
    expect(body.data).toBe(SITEMAP);
  });

  it('returns a text URL list and a robots.txt as text', async () => {
    server.setHandler((_req, res) => {
      res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8' });
      res.end('User-agent: *\nDisallow: /private/\n');
    });
    const { status, body } = await fetchSitemap(`http://${freshHost()}/robots.txt`);
    expect(status).toBe(200);
    expect(body.data).toContain('Disallow: /private/');
  });

  it('refuses an HTML page rather than passing it on', async () => {
    server.setHandler((_req, res) => {
      res.writeHead(200, { 'content-type': 'text/html' });
      res.end('<html></html>');
    });
    const { status, body } = await fetchSitemap(`http://${freshHost()}/`);
    expect(status).toBe(415);
    expect(body.error).toContain('text/html');
  });
});

describe('SSRF: the first request', () => {
  it.each([
    'http://127.0.0.1/sitemap.xml',
    'http://169.254.169.254/latest/meta-data/',
    'http://[::1]/sitemap.xml',
    'http://[::ffff:169.254.169.254]/',
    'http://10.0.0.1/sitemap.xml',
    'http://localhost/sitemap.xml',
    'http://metadata.google.internal/computeMetadata/v1/',
    'http://2130706433/',
  ])('refuses %s without connecting', async (url) => {
    const { status, body } = await fetchSitemap(url);
    expect(status).toBe(400);
    expect(body.success).toBe(false);
    expect(seam.connected).toHaveLength(0);
  });

  it('refuses a hostname that resolves to the metadata address, and does not say so', async () => {
    const internal = freshHost('internal');
    const missing = freshHost('missing');
    seam.answer(internal, ['169.254.169.254']);
    seam.answer(missing, dnsNotFound(missing));

    const refused = await fetchSitemap(`http://${internal}/latest/meta-data/`);
    const notFound = await fetchSitemap(`http://${missing}/sitemap.xml`);

    // Identical answers: the endpoint cannot be used to learn which internal
    // names the server's resolver knows.
    expect(refused.status).toBe(notFound.status);
    expect(refused.body.error).toBe(notFound.body.error);
    expect(seam.connected).toHaveLength(0);
  });
});

describe('SSRF: every redirect hop', () => {
  it.each([
    'http://169.254.169.254/latest/meta-data/iam/security-credentials/',
    'http://127.0.0.1:8080/',
    'http://[fd00:ec2::254]/latest/meta-data/',
  ])('refuses a redirect to %s', async (location) => {
    server.setHandler((_req, res) => {
      res.writeHead(302, { location });
      res.end();
    });
    const { status } = await fetchSitemap(`http://${freshHost()}/sitemap.xml`);
    expect(status).toBe(400);
    expect(server.requests).toHaveLength(1);
  });

  it('refuses a redirect to a hostname that resolves privately', async () => {
    const internal = freshHost('intranet');
    seam.answer(internal, ['192.168.1.10']);
    server.setHandler((_req, res) => {
      res.writeHead(301, { location: `http://${internal}/admin` });
      res.end();
    });
    const { status } = await fetchSitemap(`http://${freshHost()}/sitemap.xml`);
    expect(status).toBe(502);
    expect(seam.connected).toHaveLength(1);
  });

  it('gives up after five redirects', async () => {
    server.setHandler((req, res) => {
      res.writeHead(302, { location: `${req.url}x` });
      res.end();
    });
    const { status, body } = await fetchSitemap(`http://${freshHost()}/r`);
    expect(status).toBe(502);
    expect(body.error).toMatch(/too many redirects/i);
    expect(server.requests).toHaveLength(6);
  });
});

describe('size and time caps', () => {
  it('refuses a declared Content-Length over the cap without reading it', async () => {
    const restore = withEnv({ MAX_SITEMAP_BYTES: '1000' });
    try {
      server.setHandler((_req, res) => {
        res.writeHead(200, { 'content-type': 'application/xml', 'content-length': '5000' });
        res.end(Buffer.alloc(5000, 'x'));
      });
      const { status, body } = await fetchSitemap(`http://${freshHost()}/big.xml`);
      expect(status).toBe(413);
      expect(body.error).toMatch(/limit/);
    } finally {
      restore();
    }
  });

  it('cuts off a chunked body that runs past the cap', async () => {
    const restore = withEnv({ MAX_SITEMAP_BYTES: '1000' });
    try {
      server.setHandler((_req, res) => {
        res.writeHead(200, { 'content-type': 'application/xml' });
        res.write(Buffer.alloc(800, 'x'));
        res.end(Buffer.alloc(800, 'x'));
      });
      const { status } = await fetchSitemap(`http://${freshHost()}/chunked.xml`);
      expect(status).toBe(413);
    } finally {
      restore();
    }
  });

  it('caps a gzip bomb served as a .gz file', async () => {
    const restore = withEnv({ MAX_SITEMAP_BYTES: String(1024 * 1024) });
    try {
      server.setHandler((_req, res) => {
        res.writeHead(200, { 'content-type': 'application/gzip' });
        res.end(zlib.gzipSync(Buffer.alloc(30 * 1024 * 1024, 0x20)));
      });
      const { status } = await fetchSitemap(`http://${freshHost()}/bomb.xml.gz`);
      expect(status).toBe(413);
    } finally {
      restore();
    }
  });

  it('answers 504 when the server never responds', async () => {
    const restore = withEnv({ FETCH_TIMEOUT: '300' });
    try {
      server.setHandler(() => {});
      const started = Date.now();
      const { status } = await fetchSitemap(`http://${freshHost()}/slow.xml`);
      expect(status).toBe(504);
      expect(Date.now() - started).toBeLessThan(3000);
    } finally {
      restore();
    }
  });

  it('enforces the total deadline across a slow redirect chain and body', async () => {
    const restore = withEnv({ FETCH_TOTAL_TIMEOUT: '500', BODY_IDLE_TIMEOUT: '5000' });
    try {
      server.setHandler((_req, res) => {
        res.writeHead(200, { 'content-type': 'application/xml' });
        const timer = setInterval(() => res.write(' '), 50);
        res.on('close', () => clearInterval(timer));
      });
      const started = Date.now();
      const { status, body } = await fetchSitemap(`http://${freshHost()}/trickle.xml`);
      expect(status).toBe(504);
      expect(body.error).toMatch(/too long/);
      expect(Date.now() - started).toBeLessThan(3000);
    } finally {
      restore();
    }
  });

  it('falls back to defaults when a limit is misconfigured', async () => {
    // FETCH_TIMEOUT=abc used to become NaN, which setTimeout treats as zero,
    // so every fetch "timed out" instantly.
    const restore = withEnv({ FETCH_TIMEOUT: 'abc', MAX_SITEMAP_BYTES: '-5' });
    try {
      const { status } = await fetchSitemap(`http://${freshHost()}/sitemap.xml`);
      expect(status).toBe(200);
    } finally {
      restore();
    }
  });

  it('cancels the upstream request when the caller disconnects', async () => {
    server.setHandler((_req, res) => {
      res.writeHead(200, { 'content-type': 'application/xml' });
      const timer = setInterval(() => res.write(' '), 50);
      res.on('close', () => clearInterval(timer));
    });
    const controller = new AbortController();
    const pending = POST(
      jsonRequest('/api/fetch-sitemap', { url: `http://${freshHost()}/s.xml` }, { signal: controller.signal })
    );
    await sleep(200);
    controller.abort();
    const response = await pending;
    expect(response.status).toBe(400);
    await sleep(100);
    expect(server.closedConnections).toBeGreaterThanOrEqual(1);
  });
});

describe('request body', () => {
  it('refuses an oversized chunked body without buffering it', async () => {
    // No Content-Length, so only reading with a cap can catch this.
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode('{"url":"'));
        for (let i = 0; i < 64; i++) controller.enqueue(new Uint8Array(1024).fill(97));
        controller.close();
      },
    });
    const request = new NextRequest('http://localhost/api/fetch-sitemap', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-forwarded-for': freshClient() },
      body: stream,
      duplex: 'half',
    });
    const response = await POST(request);
    expect(response.status).toBe(413);
  });

  it('rejects malformed JSON and a missing URL', async () => {
    const bad = new NextRequest('http://localhost/api/fetch-sitemap', {
      method: 'POST',
      headers: { 'x-forwarded-for': freshClient() },
      body: '{not json',
    });
    expect((await POST(bad)).status).toBe(400);
    expect((await POST(jsonRequest('/api/fetch-sitemap', {}))).status).toBe(400);
  });
});

describe('rate limiting', () => {
  it('limits each client and says when to retry', async () => {
    const restore = withEnv({ RATE_LIMIT_MAX_REQUESTS: '3' });
    try {
      const client = freshClient();
      const host = freshHost();
      const statuses: number[] = [];
      for (let i = 0; i < 4; i++) {
        statuses.push((await fetchSitemap(`http://${host}/s.xml`, { client })).status);
      }
      expect(statuses).toEqual([200, 200, 200, 429]);

      const limited = await fetchSitemap(`http://${host}/s.xml`, { client });
      expect(Number(limited.headers.get('retry-after'))).toBeGreaterThan(0);
      expect(limited.headers.get('x-ratelimit-remaining')).toBe('0');

      // Another client is unaffected.
      expect((await fetchSitemap(`http://${host}/s.xml`)).status).toBe(200);
    } finally {
      restore();
    }
  });

  it('ignores identity headers the proxy does not rewrite', async () => {
    const restore = withEnv({ RATE_LIMIT_MAX_REQUESTS: '2' });
    try {
      const client = freshClient();
      const statuses: number[] = [];
      for (let i = 0; i < 3; i++) {
        const { status } = await fetchSitemap(`http://${freshHost()}/s.xml`, {
          client,
          headers: { 'x-vercel-forwarded-for': `10.9.0.${i}`, 'cf-connecting-ip': `10.8.0.${i}` },
        });
        statuses.push(status);
      }
      expect(statuses).toEqual([200, 200, 429]);
    } finally {
      restore();
    }
  });

  it('counts a whole IPv6 /64 as one client', async () => {
    const restore = withEnv({ RATE_LIMIT_MAX_REQUESTS: '2' });
    try {
      const prefix = `2001:db8:${Math.floor(Math.random() * 0xffff).toString(16)}:1`;
      const statuses: number[] = [];
      for (let i = 1; i <= 3; i++) {
        const { status } = await fetchSitemap(`http://${freshHost()}/s.xml`, {
          client: `${prefix}::${i.toString(16)}`,
        });
        statuses.push(status);
      }
      expect(statuses).toEqual([200, 200, 429]);
    } finally {
      restore();
    }
  });

  it('caps fetches of one destination across all clients', async () => {
    // Many callers, or one with many addresses, still cannot point this
    // deployment at a single site harder than the destination budget.
    const restore = withEnv({ FETCH_HOST_MAX_REQUESTS: '3' });
    try {
      const target = freshHost('victim');
      const statuses: number[] = [];
      for (let i = 0; i < 5; i++) {
        statuses.push((await fetchSitemap(`http://${target}/s.xml`)).status);
      }
      expect(statuses).toEqual([200, 200, 200, 429, 429]);
      expect(server.requests).toHaveLength(3);

      // Other sites are unaffected.
      expect((await fetchSitemap(`http://${freshHost()}/s.xml`)).status).toBe(200);
    } finally {
      restore();
    }
  });

  it('charges each redirect hop to the destination it reaches', async () => {
    const restore = withEnv({ FETCH_HOST_MAX_REQUESTS: '2' });
    try {
      const target = freshHost('target');
      server.setHandler((req, res) => {
        if (req.headers.host !== target) {
          res.writeHead(302, { location: `http://${target}/s.xml` });
          res.end();
          return;
        }
        res.writeHead(200, { 'content-type': 'application/xml' });
        res.end(SITEMAP);
      });
      const results: number[] = [];
      for (let i = 0; i < 3; i++) {
        results.push((await fetchSitemap(`http://${freshHost('redirector')}/s.xml`)).status);
      }
      expect(results).toEqual([200, 200, 429]);
    } finally {
      restore();
    }
  });
});
