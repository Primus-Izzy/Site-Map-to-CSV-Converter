import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach } from 'vitest';
import { POST } from '@/app/api/check-urls/route';
import type { UrlCheckResult } from '@/app/api/check-urls/route';
import {
  startFixtureServer,
  installRecordingSeam,
  jsonRequest,
  freshClient,
  freshHost,
  withEnv,
  sleep,
  type FixtureServer,
  type RecordingSeam,
} from './helpers/network';

/*
 * POST /api/check-urls, the endpoint that turns one request into many outbound
 * ones. These tests pin down every bound on that amplification.
 */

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
  server.setHandler((req, res) => {
    const path = new URL(req.url!, 'http://x').pathname;
    if (path === '/missing') {
      res.statusCode = 404;
      res.end();
      return;
    }
    if (path === '/moved') {
      res.writeHead(301, { location: '/' });
      res.end();
      return;
    }
    res.statusCode = 200;
    res.end();
  });
  seam = installRecordingSeam(server);
  restoreEnv = withEnv({
    RATE_LIMIT_URL_CHECK_MAX: '1000',
    URL_CHECK_HOST_MAX: undefined,
    URL_CHECK_CONCURRENCY: undefined,
    URL_CHECK_TIMEOUT: undefined,
    URL_CHECK_TOTAL_TIMEOUT: undefined,
    URL_CHECK_MAX_URLS: undefined,
  });
});

afterEach(() => {
  seam.uninstall();
  restoreEnv();
});

async function check(urls: unknown[], client = freshClient()) {
  const response = await POST(jsonRequest('/api/check-urls', { urls }, { client }));
  if (!response.headers.get('content-type')?.includes('ndjson')) {
    return { status: response.status, results: [] as UrlCheckResult[], error: (await response.json()).error };
  }
  const text = await response.text();
  const results = text
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line) as UrlCheckResult);
  return { status: response.status, results, error: undefined };
}

const byUrl = (results: UrlCheckResult[]) => new Map(results.map((r) => [r.url, r]));

describe('POST /api/check-urls', () => {
  it('reports what each URL returns, following same-host redirects', async () => {
    const host = freshHost();
    const { status, results } = await check([
      `http://${host}/`,
      `http://${host}/missing`,
      `http://${host}/moved`,
    ]);
    expect(status).toBe(200);
    const map = byUrl(results);
    expect(map.get(`http://${host}/`)).toMatchObject({ status: 200, ok: true });
    expect(map.get(`http://${host}/missing`)).toMatchObject({ status: 404, ok: false });
    expect(map.get(`http://${host}/moved`)).toMatchObject({
      status: 200,
      ok: true,
      redirectCount: 1,
      redirectedTo: `http://${host}/`,
    });
    expect(server.requests.every((r) => r.startsWith('HEAD '))).toBe(true);
  });

  it('falls back to a one-byte GET when HEAD is not allowed', async () => {
    server.setHandler((req, res) => {
      if (req.method === 'HEAD') {
        res.statusCode = 405;
        res.end();
        return;
      }
      expect(req.headers.range).toBe('bytes=0-0');
      res.statusCode = 206;
      res.end('x');
    });
    const { results } = await check([`http://${freshHost()}/page`]);
    expect(results[0]).toMatchObject({ status: 206, ok: true });
    expect(server.requests.map((r) => r.split(' ')[0])).toEqual(['HEAD', 'GET']);
  });
});

describe('containment', () => {
  it('refuses URLs on more than one host', async () => {
    const { status, error } = await check([`http://${freshHost()}/`, `http://${freshHost()}/`]);
    expect(status).toBe(400);
    expect(error).toMatch(/share a hostname/);
    expect(server.requests).toHaveLength(0);
  });

  it('enforces the per-request URL cap on the server', async () => {
    const host = freshHost();
    const urls = Array.from({ length: 51 }, (_, i) => `http://${host}/p${i}`);
    const { status } = await check(urls);
    expect(status).toBe(400);
    expect(server.requests).toHaveLength(0);
  });

  it('does not follow a redirect that leaves the host', async () => {
    const elsewhere = freshHost('elsewhere');
    server.setHandler((_req, res) => {
      res.writeHead(302, { location: `http://${elsewhere}/` });
      res.end();
    });
    const { results } = await check([`http://${freshHost()}/away`]);
    expect(results[0].ok).toBe(false);
    expect(results[0].error).toMatch(/off-host/);
    expect(seam.resolved).not.toContain(elsewhere);
  });

  it.each([
    'http://169.254.169.254/latest/meta-data/',
    'http://127.0.0.1/',
    'http://[::1]/',
  ])('refuses a URL naming %s and never connects', async (url) => {
    const { results } = await check([url]);
    expect(results[0].ok).toBe(false);
    expect(results[0].status).toBeNull();
    expect(seam.connected).toHaveLength(0);
  });

  it('reports a hostname resolving privately exactly like one that does not exist', async () => {
    const host = freshHost('internal');
    seam.answer(host, ['10.0.0.7']);
    const { results } = await check([`http://${host}/`]);
    expect(results[0].error).toBe('Host not found');
    expect(seam.connected).toHaveLength(0);
  });

  it('refuses a same-host redirect into a private address', async () => {
    server.setHandler((_req, res) => {
      res.writeHead(302, { location: 'http://169.254.169.254/latest/meta-data/' });
      res.end();
    });
    const { results } = await check([`http://${freshHost()}/hop`]);
    expect(results[0].ok).toBe(false);
    expect(server.requests).toHaveLength(1);
  });

  it('never has more requests in flight than the configured concurrency', async () => {
    const restore = withEnv({ URL_CHECK_CONCURRENCY: '3' });
    try {
      server.setHandler((_req, res) => {
        setTimeout(() => {
          res.statusCode = 200;
          res.end();
        }, 40);
      });
      const host = freshHost();
      const { results } = await check(Array.from({ length: 12 }, (_, i) => `http://${host}/p${i}`));
      expect(results).toHaveLength(12);
      expect(server.maxInFlight).toBeLessThanOrEqual(3);
      expect(server.maxInFlight).toBeGreaterThan(1);
    } finally {
      restore();
    }
  });

  it('caps checks against one destination across all clients', async () => {
    const restore = withEnv({ URL_CHECK_HOST_MAX: '5' });
    try {
      const host = freshHost('victim');
      const urls = Array.from({ length: 4 }, (_, i) => `http://${host}/p${i}`);
      const first = await check(urls, freshClient());
      const second = await check(urls, freshClient());
      const checked = [...first.results, ...second.results].filter((r) => !r.error);
      const skipped = [...first.results, ...second.results].filter((r) => r.error?.startsWith('Not checked'));
      expect(checked).toHaveLength(5);
      expect(skipped).toHaveLength(3);
      expect(server.requests).toHaveLength(5);
    } finally {
      restore();
    }
  });

  it('gives each URL a deadline covering all of its hops', async () => {
    const restore = withEnv({ URL_CHECK_TIMEOUT: '300' });
    try {
      server.setHandler((req, res) => {
        if (req.url === '/slow') return; // never answers
        res.statusCode = 200;
        res.end();
      });
      const host = freshHost();
      const started = Date.now();
      const { results } = await check([`http://${host}/slow`, `http://${host}/fast`]);
      const map = byUrl(results);
      expect(map.get(`http://${host}/slow`)?.error).toBe('Timed out');
      expect(map.get(`http://${host}/fast`)?.ok).toBe(true);
      expect(Date.now() - started).toBeLessThan(3000);
    } finally {
      restore();
    }
  });

  it('stops starting new checks once the run deadline passes', async () => {
    const restore = withEnv({
      URL_CHECK_TOTAL_TIMEOUT: '300',
      URL_CHECK_TIMEOUT: '5000',
      URL_CHECK_CONCURRENCY: '1',
    });
    try {
      server.setHandler((_req, res) => {
        setTimeout(() => {
          res.statusCode = 200;
          res.end();
        }, 120);
      });
      const host = freshHost();
      const { results } = await check(Array.from({ length: 10 }, (_, i) => `http://${host}/p${i}`));
      expect(results).toHaveLength(10);
      const skipped = results.filter((r) => r.error?.includes('time limit'));
      expect(skipped.length).toBeGreaterThan(0);
      expect(server.requests.length).toBeLessThan(10);
    } finally {
      restore();
    }
  });

  it('abandons the run when the caller stops reading', async () => {
    const restore = withEnv({ URL_CHECK_CONCURRENCY: '1' });
    try {
      server.setHandler((_req, res) => {
        setTimeout(() => {
          res.statusCode = 200;
          res.end();
        }, 60);
      });
      const host = freshHost();
      const response = await POST(
        jsonRequest('/api/check-urls', {
          urls: Array.from({ length: 20 }, (_, i) => `http://${host}/p${i}`),
        })
      );
      const reader = response.body!.getReader();
      await reader.read();
      await reader.cancel();
      const seenAtCancel = server.requests.length;
      await sleep(400);
      expect(server.requests.length).toBeLessThanOrEqual(seenAtCancel + 1);
      expect(server.requests.length).toBeLessThan(20);
    } finally {
      restore();
    }
  });

  it('limits each client far more tightly than the fetch endpoint', async () => {
    const restore = withEnv({ RATE_LIMIT_URL_CHECK_MAX: undefined });
    try {
      const client = freshClient();
      const host = freshHost();
      const statuses: number[] = [];
      for (let i = 0; i < 5; i++) {
        statuses.push((await check([`http://${host}/`], client)).status);
      }
      // Default: four runs per minute.
      expect(statuses).toEqual([200, 200, 200, 200, 429]);
    } finally {
      restore();
    }
  });
});
