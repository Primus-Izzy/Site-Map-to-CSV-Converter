import { describe, it, expect } from 'vitest';
import { resolveSiteUrl } from '../siteConfig';
import robots from '@/app/robots';
import sitemap from '@/app/sitemap';

describe('resolveSiteUrl', () => {
  it('uses NEXT_PUBLIC_SITE_URL, without a trailing slash', () => {
    expect(resolveSiteUrl({ NEXT_PUBLIC_SITE_URL: 'https://tools.example.com/' })).toBe(
      'https://tools.example.com'
    );
  });

  it('falls back to the production domain on Vercel', () => {
    expect(resolveSiteUrl({ VERCEL_PROJECT_PRODUCTION_URL: 'sitemap-tools.vercel.app' })).toBe(
      'https://sitemap-tools.vercel.app'
    );
    expect(
      resolveSiteUrl({
        NEXT_PUBLIC_SITE_URL: 'https://tools.example.com',
        VERCEL_PROJECT_PRODUCTION_URL: 'sitemap-tools.vercel.app',
      })
    ).toBe('https://tools.example.com');
  });

  it('falls back to localhost with nothing configured', () => {
    expect(resolveSiteUrl({})).toBe('http://localhost:3000');
  });

  it('reads a value without a scheme as https instead of failing the build', () => {
    // Regression: "example.com" reached `new URL()` in the metadata and threw.
    expect(resolveSiteUrl({ NEXT_PUBLIC_SITE_URL: 'example.com' })).toBe('https://example.com');
  });

  it('adds the base path once, whether or not the site URL already has it', () => {
    expect(resolveSiteUrl({ NEXT_PUBLIC_SITE_URL: 'https://example.com', NEXT_PUBLIC_BASE_PATH: '/tools' })).toBe(
      'https://example.com/tools'
    );
    expect(
      resolveSiteUrl({ NEXT_PUBLIC_SITE_URL: 'https://example.com/tools', NEXT_PUBLIC_BASE_PATH: '/tools/' })
    ).toBe('https://example.com/tools');
  });
});

describe('robots.txt and sitemap.xml', () => {
  it('point at the configured public URL', () => {
    // These routes are built from SITE_URL, which the test environment leaves
    // at its default; what matters is that both use it rather than a constant.
    const rules = robots();
    expect(rules.sitemap).toBe('http://localhost:3000/sitemap.xml');
    expect(sitemap()[0].url).toBe('http://localhost:3000');
  });
});

describe('GET /api/health', () => {
  it('reports the version from package.json', async () => {
    // Regression: it reported npm_package_version, which only exists under
    // `npm start`, falling back to a stale hard-coded "1.3.0" everywhere else.
    const { GET } = await import('@/app/api/health/route');
    const { version } = (await import('../../../package.json')).default;
    const body = await (await GET()).json();
    expect(body.version).toBe(version);
    expect(body.status).toBe('healthy');
  });
});
