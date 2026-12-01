import { describe, it, expect, afterEach, vi } from 'vitest';
import { parseSitemap, fetchAndParseSitemap, fetchSitemapIndex } from '../sitemapParser';

/*
 * The browser side of fetching: what happens to the text the server returns.
 * fetch is stubbed with a tiny in-memory "site" keyed by URL.
 */

const urlset = (...locs: string[]) =>
  `<?xml version="1.0"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${locs
    .map((loc) => `<url><loc>${loc}</loc></url>`)
    .join('')}</urlset>`;

const index = (...locs: string[]) =>
  `<?xml version="1.0"?><sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${locs
    .map((loc) => `<sitemap><loc>${loc}</loc></sitemap>`)
    .join('')}</sitemapindex>`;

function serve(site: Record<string, string>) {
  const requested: string[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_input: string, init: { body: string }) => {
      const { url } = JSON.parse(init.body) as { url: string };
      requested.push(url);
      if (!(url in site)) {
        return Response.json({ success: false, error: 'The server responded with HTTP 404' }, { status: 404 });
      }
      return Response.json({ success: true, data: site[url], finalUrl: url });
    })
  );
  return requested;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('well-formedness', () => {
  it('reports XML that is not well-formed, with where it breaks', () => {
    // Regression: the lenient parser recovered entries from an unclosed tag
    // and reported success, though search engines reject such a file.
    const result = parseSitemap(
      '<urlset>\n  <url><loc>https://example.com/a</loc></url>\n  <url><loc>https://example.com/b</loc>\n</urlset>'
    );
    expect(result.errors[0]).toMatch(/not well-formed \(line 4, column 1\)/);
    expect(result.errors[0]).toMatch(/2 entries shown were recovered/);
    expect(result.entries.map((e) => e.loc)).toEqual(['https://example.com/a', 'https://example.com/b']);
  });

  it('reports nothing for a well-formed file', () => {
    expect(parseSitemap(urlset('https://example.com/')).errors).toEqual([]);
  });
});

describe('fetchAndParseSitemap', () => {
  it('parses a text URL list served by URL', async () => {
    // Regression: fetched content always went to the XML parser, so a .txt
    // sitemap worked as an upload but failed when fetched.
    serve({ 'https://example.com/urls.txt': 'https://example.com/\nhttps://example.com/a\n' });
    const result = await fetchAndParseSitemap('https://example.com/urls.txt');
    expect(result.errors).toEqual([]);
    expect(result.entries.map((e) => e.loc)).toEqual(['https://example.com/', 'https://example.com/a']);
  });

  it('reports the server error message', async () => {
    serve({});
    const result = await fetchAndParseSitemap('https://example.com/nope.xml');
    expect(result.errors).toEqual(['The server responded with HTTP 404']);
  });
});

describe('fetchSitemapIndex', () => {
  it('follows a nested index instead of listing its sitemaps as pages', async () => {
    // Regression: a child that was itself an index contributed its child
    // sitemap URLs to the result as if they were pages of the site.
    const requested = serve({
      'https://example.com/a.xml': urlset('https://example.com/1', 'https://example.com/2'),
      'https://example.com/nested.xml': index('https://example.com/b.xml'),
      'https://example.com/b.xml': urlset('https://example.com/3'),
    });
    const root = parseSitemap(index('https://example.com/a.xml', 'https://example.com/nested.xml'));
    const result = await fetchSitemapIndex(root);

    expect(result.entries.map((e) => e.loc)).toEqual([
      'https://example.com/1',
      'https://example.com/2',
      'https://example.com/3',
    ]);
    expect(result.entries.map((e) => e.sitemapSource)).toEqual([
      'https://example.com/a.xml',
      'https://example.com/a.xml',
      'https://example.com/b.xml',
    ]);
    expect(result.errors.some((e) => e.includes('nested.xml is itself a sitemap index'))).toBe(true);
    expect(result.partial).toBeUndefined();
    expect(requested).toEqual([
      'https://example.com/a.xml',
      'https://example.com/nested.xml',
      'https://example.com/b.xml',
    ]);
  });

  it('does not loop on an index that lists itself or its parent', async () => {
    const requested = serve({
      'https://example.com/self.xml': index('https://example.com/self.xml', 'https://example.com/root.xml'),
      'https://example.com/root.xml': index('https://example.com/self.xml'),
    });
    const root = parseSitemap(index('https://example.com/self.xml'));
    const result = await fetchSitemapIndex(root);
    expect(result.entries).toEqual([]);
    expect(requested).toEqual(['https://example.com/self.xml', 'https://example.com/root.xml']);
  });

  it('marks the result partial when a child cannot be fetched', async () => {
    serve({ 'https://example.com/a.xml': urlset('https://example.com/1') });
    const root = parseSitemap(index('https://example.com/a.xml', 'https://example.com/missing.xml'));
    const result = await fetchSitemapIndex(root);
    expect(result.entries).toHaveLength(1);
    expect(result.partial).toEqual({ fetched: 1, total: 2, rateLimited: false });
    expect(result.errors.some((e) => e.includes('missing.xml'))).toBe(true);
  });

  it('accepts a text URL list as a child', async () => {
    serve({ 'https://example.com/list.txt': 'https://example.com/x\nhttps://example.com/y' });
    const root = parseSitemap(index('https://example.com/list.txt'));
    const result = await fetchSitemapIndex(root);
    expect(result.entries.map((e) => e.loc)).toEqual(['https://example.com/x', 'https://example.com/y']);
  });
});
