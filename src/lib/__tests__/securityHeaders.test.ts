import { describe, it, expect, afterEach, vi } from 'vitest';

/*
 * The headers next.config.js sends. The config reads NODE_ENV when it is
 * loaded, so each test loads a fresh copy under the environment it needs.
 */
async function headersFor(nodeEnv: string): Promise<Record<string, string>> {
  vi.stubEnv('NODE_ENV', nodeEnv);
  vi.resetModules();
  const config = (await import('../../../next.config.js')).default as {
    headers: () => Promise<Array<{ source: string; headers: Array<{ key: string; value: string }> }>>;
  };
  const all = await config.headers();
  const site = all.find((rule) => rule.source === '/:path*');
  return Object.fromEntries((site?.headers ?? []).map((h) => [h.key, h.value]));
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('security headers', () => {
  it('keeps the policy same-origin and drops unsafe-eval in production', async () => {
    const headers = await headersFor('production');
    const csp = headers['Content-Security-Policy'];
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("connect-src 'self'");
    expect(csp).not.toContain('unsafe-eval');
    expect(headers['X-Frame-Options']).toBe('DENY');
    expect(headers['Strict-Transport-Security']).toMatch(/max-age=\d+/);
  });

  it('does not send upgrade-insecure-requests', async () => {
    // Regression: opened over plain http on any address but localhost, the
    // browser fetched every asset over https, so the page came up unstyled
    // and without its scripts.
    const headers = await headersFor('production');
    expect(headers['Content-Security-Policy']).not.toContain('upgrade-insecure-requests');
  });

  it('allows eval only for the development server', async () => {
    const headers = await headersFor('development');
    expect(headers['Content-Security-Policy']).toContain("'unsafe-eval'");
  });
});
