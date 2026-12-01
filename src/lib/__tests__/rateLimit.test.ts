import { describe, it, expect, afterEach, vi } from 'vitest';
import { checkRateLimit, getClientIdentifier, hostIdentifier } from '../rateLimit';
import { intFromEnv } from '../serverConfig';
import { withEnv } from './helpers/network';

const headers = (values: Record<string, string>) => new Headers(values);

describe('getClientIdentifier', () => {
  it('uses only the leftmost value of the trusted header', () => {
    expect(getClientIdentifier(headers({ 'x-forwarded-for': '203.0.113.7, 10.0.0.1' }))).toBe(
      '203.0.113.7'
    );
  });

  it('ignores headers other than the configured one', () => {
    const id = getClientIdentifier(
      headers({ 'x-forwarded-for': '203.0.113.7', 'cf-connecting-ip': '198.51.100.1' })
    );
    expect(id).toBe('203.0.113.7');
  });

  it('reads the header named by RATE_LIMIT_TRUSTED_HEADER', () => {
    const restore = withEnv({ RATE_LIMIT_TRUSTED_HEADER: 'CF-Connecting-IP' });
    try {
      expect(
        getClientIdentifier(
          headers({ 'x-forwarded-for': '203.0.113.7', 'cf-connecting-ip': '198.51.100.1' })
        )
      ).toBe('198.51.100.1');
    } finally {
      restore();
    }
  });

  it('groups an IPv6 client by its /64, whatever the notation', () => {
    const a = getClientIdentifier(headers({ 'x-forwarded-for': '2001:db8:aa:1::1' }));
    const b = getClientIdentifier(headers({ 'x-forwarded-for': '2001:0db8:00aa:0001:ffff::2' }));
    const c = getClientIdentifier(headers({ 'x-forwarded-for': '[2001:db8:aa:1::3]:443' }));
    expect(a).toBe('2001:db8:aa:1::/64');
    expect(b).toBe(a);
    expect(c).toBe(a);
    expect(getClientIdentifier(headers({ 'x-forwarded-for': '2001:db8:aa:2::1' }))).not.toBe(a);
  });

  it('treats an IPv4-mapped address as the IPv4 address', () => {
    expect(getClientIdentifier(headers({ 'x-forwarded-for': '::ffff:203.0.113.9' }))).toBe(
      '203.0.113.9'
    );
  });

  it('strips a port some proxies append', () => {
    expect(getClientIdentifier(headers({ 'x-forwarded-for': '203.0.113.7:51234' }))).toBe(
      '203.0.113.7'
    );
  });

  it('caps the length of an arbitrary value', () => {
    const id = getClientIdentifier(headers({ 'x-forwarded-for': 'x'.repeat(500) }));
    expect(id.length).toBeLessThanOrEqual(45);
  });

  it('falls back to one shared identity when the header is absent', () => {
    expect(getClientIdentifier(headers({}))).toBe('unknown');
  });
});

describe('hostIdentifier', () => {
  it('ignores case and a trailing dot', () => {
    expect(hostIdentifier(new URL('http://Example.COM./a'))).toBe('example.com');
  });
});

describe('intFromEnv', () => {
  it.each([
    ['abc', 7],
    ['', 7],
    ['-3', 7],
    ['0', 7],
    ['1.5', 7],
    ['12', 12],
    [' 40 ', 40],
  ])('parses %j as %d', (raw, expected) => {
    const restore = withEnv({ TEST_INT_VALUE: raw });
    try {
      expect(intFromEnv('TEST_INT_VALUE', 7)).toBe(expected);
    } finally {
      restore();
    }
  });
});

describe('checkRateLimit with Upstash', () => {
  let restore: () => void = () => {};

  afterEach(() => {
    vi.unstubAllGlobals();
    restore();
  });

  const policy = { max: 2, windowSeconds: 60, bucket: `test-${Date.now()}` };

  it('uses the counter Upstash returns', async () => {
    restore = withEnv({ UPSTASH_REDIS_REST_URL: 'https://db.upstash.example', UPSTASH_REDIS_REST_TOKEN: 't' });
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json([{ result: 3 }, { result: 1 }, { result: 42 }]))
    );
    const result = await checkRateLimit('client-a', policy);
    expect(result).toEqual({ success: false, limit: 2, remaining: 0, resetSeconds: 42 });
  });

  it('treats an error inside an HTTP 200 pipeline reply as a backend failure', async () => {
    // Without this check the failed INCR read as count 0 and let everything through.
    restore = withEnv({ UPSTASH_REDIS_REST_URL: 'https://db.upstash.example', UPSTASH_REDIS_REST_TOKEN: 't' });
    vi.stubGlobal('fetch', vi.fn(async () => Response.json([{ error: 'WRONGTYPE' }, {}, {}])));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const id = `client-${Math.random()}`;
    const results = [];
    for (let i = 0; i < 3; i++) results.push((await checkRateLimit(id, policy)).success);
    // The in-memory fallback still enforces the limit.
    expect(results).toEqual([true, true, false]);
  });

  it('falls back to the in-memory window when Upstash is unreachable', async () => {
    restore = withEnv({ UPSTASH_REDIS_REST_URL: 'https://db.upstash.example', UPSTASH_REDIS_REST_TOKEN: 't' });
    vi.stubGlobal('fetch', vi.fn(async () => {
      throw new TypeError('fetch failed');
    }));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const result = await checkRateLimit(`client-${Math.random()}`, policy);
    expect(result.success).toBe(true);
    expect(result.limit).toBe(2);
  });
});
