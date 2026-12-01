import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach } from 'vitest';
import zlib from 'node:zlib';
import {
  requestOnce,
  requestFollowingRedirects,
  readBody,
  gunzipWithLimit,
  UpstreamError,
} from '../safeFetch';
import { BlockedAddressError, resolvePinned } from '../ssrf';
import {
  startFixtureServer,
  installRecordingSeam,
  PUBLIC_ADDRESS,
  withEnv,
  sleep,
  type FixtureServer,
  type RecordingSeam,
} from './helpers/network';

let server: FixtureServer;
let seam: RecordingSeam;

beforeAll(async () => {
  server = await startFixtureServer();
});

afterAll(async () => {
  await server.close();
});

beforeEach(() => {
  server.reset();
  server.setHandler((_req, res) => {
    res.setHeader('content-type', 'application/xml');
    res.end('<urlset/>');
  });
  seam = installRecordingSeam(server);
});

afterEach(() => {
  seam.uninstall();
});

const get = (url: string, timeoutMs = 2000) =>
  requestOnce(new URL(url), { method: 'GET', timeoutMs });

describe('DNS answers are validated before any connection is made', () => {
  it.each([
    ['loopback', '127.0.0.1'],
    ['RFC1918', '10.0.0.5'],
    ['RFC1918 172.16/12', '172.20.1.1'],
    ['link-local cloud metadata', '169.254.169.254'],
    ['Alibaba metadata in CGNAT space', '100.100.100.200'],
    ['IPv6 loopback', '::1'],
    ['IPv6 link-local', 'fe80::1'],
    ['AWS IPv6 metadata (unique local)', 'fd00:ec2::254'],
    ['IPv4-mapped loopback', '::ffff:127.0.0.1'],
    ['unspecified', '0.0.0.0'],
  ])('refuses a hostname that resolves to %s (%s)', async (_label, address) => {
    seam.answer('internal.example', [address]);
    await expect(get('http://internal.example/sitemap.xml')).rejects.toBeInstanceOf(
      BlockedAddressError
    );
    expect(seam.connected).toHaveLength(0);
    expect(server.requests).toHaveLength(0);
  });

  it('marks a DNS-stage refusal so callers can report it vaguely', async () => {
    seam.answer('internal.example', ['10.1.2.3']);
    const error = await get('http://internal.example/').catch((e) => e);
    expect(error).toBeInstanceOf(BlockedAddressError);
    expect(error.stage).toBe('dns');
  });

  it('connects only to the permitted address when an answer mixes public and private', async () => {
    seam.answer('mixed.example', ['10.0.0.1', PUBLIC_ADDRESS, '127.0.0.1']);
    const response = await get('http://mixed.example/sitemap.xml');
    response.destroy();
    expect(seam.connected.map((t) => t.address)).toEqual([PUBLIC_ADDRESS]);
  });
});

describe('the validated address is pinned for the connection', () => {
  it('resolves exactly once per connection and dials the address that passed', async () => {
    const response = await get('http://pinned.example/sitemap.xml');
    response.destroy();
    expect(seam.resolved).toEqual(['pinned.example']);
    expect(seam.connected).toEqual([
      { hostname: 'pinned.example', address: PUBLIC_ADDRESS, family: 4, port: 80 },
    ]);
  });

  it('cannot be rebound between the check and the connection', async () => {
    // A rebinding resolver answers public first and private on any later
    // lookup. A check-then-fetch design would look up twice and connect to the
    // private answer. Here there is only one lookup per connection.
    let calls = 0;
    seam.answer('rebind.example', () => (++calls === 1 ? [PUBLIC_ADDRESS] : ['127.0.0.1']));

    const response = await get('http://rebind.example/sitemap.xml');
    response.destroy();

    expect(calls).toBe(1);
    expect(seam.connected.map((t) => t.address)).toEqual([PUBLIC_ADDRESS]);
  });

  it('also pins https connections and verifies TLS against the hostname', async () => {
    // The fixture server speaks plain HTTP, so the TLS handshake fails; what
    // matters is that the socket went to the validated address and TLS was
    // attempted with certificate checks on, not skipped.
    const error = await get('https://secure.example/sitemap.xml').catch((e) => e);
    expect(error).toBeInstanceOf(Error);
    expect(error).not.toBeInstanceOf(BlockedAddressError);
    expect(seam.connected).toEqual([
      { hostname: 'secure.example', address: PUBLIC_ADDRESS, family: 4, port: 443 },
    ]);
  });

  it('refuses IP literals without consulting the resolver', async () => {
    await expect(resolvePinned('169.254.169.254')).rejects.toBeInstanceOf(BlockedAddressError);
    await expect(resolvePinned('[::1]')).rejects.toBeInstanceOf(BlockedAddressError);
    expect(seam.resolved).toHaveLength(0);
  });

  it('ignores HTTP_PROXY and HTTPS_PROXY, which would resolve hostnames out of reach', async () => {
    // axios honoured these, so with a proxy configured the agent's DNS check
    // never ran for https URLs: the proxy resolved the target itself.
    const restore = withEnv({
      HTTP_PROXY: 'http://127.0.0.1:9',
      HTTPS_PROXY: 'http://127.0.0.1:9',
      http_proxy: 'http://127.0.0.1:9',
      https_proxy: 'http://127.0.0.1:9',
      NO_PROXY: '',
      no_proxy: '',
    });
    try {
      seam.answer('proxied.example', ['10.0.0.9']);
      await expect(get('http://proxied.example/')).rejects.toBeInstanceOf(BlockedAddressError);
      await expect(get('https://proxied.example/')).rejects.toBeInstanceOf(BlockedAddressError);

      const response = await get('http://public.example/sitemap.xml');
      response.destroy();
      expect(seam.connected.map((t) => t.hostname)).toEqual(['public.example']);
      expect(server.requests).toEqual(['GET public.example /sitemap.xml']);
    } finally {
      restore();
    }
  });
});

describe('deadlines', () => {
  it('times out a DNS lookup that never answers', async () => {
    seam.answer('slow-dns.example', 'hang');
    const started = Date.now();
    const error = await get('http://slow-dns.example/', 300).catch((e) => e);
    expect(error).toBeInstanceOf(UpstreamError);
    expect(error.code).toBe('timeout');
    expect(Date.now() - started).toBeLessThan(2000);
  });

  it('times out a server that accepts the connection but never answers', async () => {
    server.setHandler(() => {
      // Never respond.
    });
    const error = await get('http://silent.example/', 300).catch((e) => e);
    expect(error).toBeInstanceOf(UpstreamError);
    expect(error.code).toBe('timeout');
  });

  it('stops a body that goes quiet mid-transfer', async () => {
    server.setHandler((_req, res) => {
      res.setHeader('content-type', 'application/xml');
      res.write('<urlset>');
      // ...and then nothing more.
    });
    const response = await get('http://stall.example/');
    const error = await readBody(response, {
      maxBytes: 1024 * 1024,
      idleTimeoutMs: 200,
      deadlineAt: Date.now() + 5000,
    }).catch((e) => e);
    expect(error).toBeInstanceOf(UpstreamError);
    expect(error.code).toBe('body-idle');
  });

  it('stops a trickling body at the total deadline even though it never goes quiet', async () => {
    server.setHandler((_req, res) => {
      res.setHeader('content-type', 'application/xml');
      const timer = setInterval(() => res.write('<'), 40);
      res.on('close', () => clearInterval(timer));
    });
    const response = await get('http://trickle.example/');
    const started = Date.now();
    const error = await readBody(response, {
      maxBytes: 1024 * 1024,
      idleTimeoutMs: 1000,
      deadlineAt: Date.now() + 400,
    }).catch((e) => e);
    expect(error).toBeInstanceOf(UpstreamError);
    expect(error.code).toBe('body-timeout');
    expect(Date.now() - started).toBeLessThan(1500);
  });

  it('releases the connection when a body read is abandoned', async () => {
    server.setHandler((_req, res) => {
      res.setHeader('content-type', 'application/xml');
      res.write('<urlset>');
    });
    const response = await get('http://release.example/');
    await readBody(response, {
      maxBytes: 1024,
      idleTimeoutMs: 100,
      deadlineAt: Date.now() + 5000,
    }).catch(() => undefined);
    await sleep(100);
    expect(server.closedConnections).toBeGreaterThanOrEqual(1);
  });
});

describe('size limits', () => {
  const read = async (path: string, maxBytes: number) => {
    const response = await get(`http://size.example${path}`);
    return readBody(response, { maxBytes, idleTimeoutMs: 2000, deadlineAt: Date.now() + 5000 });
  };

  it('stops reading past the cap when no Content-Length is sent', async () => {
    server.setHandler((_req, res) => {
      res.setHeader('content-type', 'application/xml');
      res.write(Buffer.alloc(600, 'a'));
      res.end(Buffer.alloc(600, 'a'));
    });
    const error = await read('/big', 1000).catch((e) => e);
    expect(error).toBeInstanceOf(UpstreamError);
    expect(error.code).toBe('too-large');
  });

  it('caps the decompressed size of a gzip-encoded response', async () => {
    // About 10 KB on the wire, 20 MB once inflated.
    const bomb = zlib.gzipSync(Buffer.alloc(20 * 1024 * 1024, 0));
    expect(bomb.length).toBeLessThan(64 * 1024);
    server.setHandler((_req, res) => {
      res.writeHead(200, { 'content-type': 'application/xml', 'content-encoding': 'gzip' });
      res.end(bomb);
    });
    const error = await read('/bomb', 1024 * 1024).catch((e) => e);
    expect(error).toBeInstanceOf(UpstreamError);
    expect(error.code).toBe('too-large');
  });

  it('caps the inflated size of a gzipped sitemap file', async () => {
    const bomb = zlib.gzipSync(Buffer.alloc(20 * 1024 * 1024, 0));
    const error = await gunzipWithLimit(bomb, 1024 * 1024).catch((e) => e);
    expect(error).toBeInstanceOf(UpstreamError);
    expect(error.code).toBe('too-large');
  });

  it('inflates an ordinary gzipped sitemap', async () => {
    const xml = '<urlset><url><loc>https://example.com/</loc></url></urlset>';
    const out = await gunzipWithLimit(zlib.gzipSync(xml), 1024 * 1024);
    expect(out.toString('utf8')).toBe(xml);
  });

  it('reads a body within the limit, undoing transport compression', async () => {
    server.setHandler((_req, res) => {
      res.writeHead(200, { 'content-type': 'application/xml', 'content-encoding': 'gzip' });
      res.end(zlib.gzipSync('<urlset>ok</urlset>'));
    });
    const body = await read('/ok', 1024);
    expect(body.toString()).toBe('<urlset>ok</urlset>');
  });
});

describe('redirects', () => {
  it('stops after the redirect limit', async () => {
    server.setHandler((req, res) => {
      res.writeHead(302, { location: `/loop?${Number(new URL(req.url!, 'http://x').searchParams.get('n') ?? 0) + 1}` });
      res.end();
    });
    const error = await requestFollowingRedirects('http://loop.example/loop', {
      method: 'GET',
      timeoutMs: 2000,
      maxRedirects: 3,
    }).catch((e) => e);
    expect(error).toBeInstanceOf(UpstreamError);
    expect(error.code).toBe('too-many-redirects');
    // The original request plus three redirects, and not one more.
    expect(server.requests).toHaveLength(4);
  });

  it.each([
    ['an IPv4 loopback literal', 'http://127.0.0.1/'],
    ['the cloud metadata endpoint', 'http://169.254.169.254/latest/meta-data/'],
    ['localhost', 'http://localhost/admin'],
    ['an IPv6 loopback literal', 'http://[::1]/'],
    ['a hex-encoded loopback', 'http://0x7f000001/'],
    ['a disallowed port', 'http://redirect-target.example:6379/'],
    ['a non-http scheme', 'file:///etc/passwd'],
  ])('refuses a redirect to %s', async (_label, location) => {
    server.setHandler((_req, res) => {
      res.writeHead(301, { location });
      res.end();
    });
    const error = await requestFollowingRedirects('http://hop.example/sitemap.xml', {
      method: 'GET',
      timeoutMs: 2000,
      maxRedirects: 5,
    }).catch((e) => e);
    expect(error).toBeInstanceOf(BlockedAddressError);
    expect(server.requests).toHaveLength(1);
  });

  it('refuses a redirect to a hostname that resolves to a private address', async () => {
    seam.answer('metadata-alias.example', ['169.254.169.254']);
    server.setHandler((_req, res) => {
      res.writeHead(302, { location: 'http://metadata-alias.example/latest/meta-data/' });
      res.end();
    });
    const error = await requestFollowingRedirects('http://hop.example/', {
      method: 'GET',
      timeoutMs: 2000,
      maxRedirects: 5,
    }).catch((e) => e);
    expect(error).toBeInstanceOf(BlockedAddressError);
    expect(seam.connected.map((t) => t.hostname)).toEqual(['hop.example']);
  });

  it('follows a relative redirect and revalidates the new hop', async () => {
    server.setHandler((req, res) => {
      if (req.url === '/old') {
        res.writeHead(301, { location: '/new' });
        res.end();
        return;
      }
      res.writeHead(200, { 'content-type': 'application/xml' });
      res.end('<urlset/>');
    });
    const hops: string[] = [];
    const { response, url, redirects } = await requestFollowingRedirects('http://moved.example/old', {
      method: 'GET',
      timeoutMs: 2000,
      maxRedirects: 5,
      beforeHop: (hopUrl) => {
        hops.push(hopUrl.toString());
      },
    });
    response.destroy();
    expect(url.toString()).toBe('http://moved.example/new');
    expect(redirects).toBe(1);
    expect(hops).toEqual(['http://moved.example/old', 'http://moved.example/new']);
    // Each hop is its own connection, resolved and pinned again.
    expect(seam.resolved).toEqual(['moved.example', 'moved.example']);
  });
});
