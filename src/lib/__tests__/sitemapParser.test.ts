import { describe, it, expect } from 'vitest';
import { parseSitemap } from '../sitemapParser';

describe('parseSitemap', () => {
  it('parses a standard urlset', () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
      <urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
        <url>
          <loc>https://example.com/</loc>
          <lastmod>2024-01-15</lastmod>
          <changefreq>daily</changefreq>
          <priority>1.0</priority>
        </url>
        <url>
          <loc>https://example.com/about</loc>
          <priority>0.80</priority>
        </url>
      </urlset>`;

    const result = parseSitemap(xml);
    expect(result.errors).toEqual([]);
    expect(result.totalUrls).toBe(2);
    expect(result.isSitemapIndex).toBe(false);
    expect(result.entries[0]).toEqual({
      loc: 'https://example.com/',
      lastmod: '2024-01-15',
      changefreq: 'daily',
      priority: 1,
    });
    expect(result.entries[1].priority).toBe(0.8);
  });

  it('handles a single-url sitemap, which the XML parser returns unwrapped', () => {
    const xml = `<urlset><url><loc>https://example.com/only</loc></url></urlset>`;
    const result = parseSitemap(xml);
    expect(result.totalUrls).toBe(1);
    expect(result.entries[0].loc).toBe('https://example.com/only');
  });

  it('extracts loc text when the element carries attributes', () => {
    // With ignoreAttributes:false this arrives as { '#text': ..., '@_xml:lang': ... }
    const xml = `<urlset><url><loc xml:lang="en">https://example.com/attr</loc></url></urlset>`;
    const result = parseSitemap(xml);
    expect(result.entries[0].loc).toBe('https://example.com/attr');
    expect(typeof result.entries[0].loc).toBe('string');
  });

  it('keeps a numeric-looking lastmod as a string', () => {
    const xml = `<urlset><url><loc>https://example.com/</loc><lastmod>2024</lastmod></url></urlset>`;
    const result = parseSitemap(xml);
    expect(result.entries[0].lastmod).toBe('2024');
  });

  it('parses a sitemap index', () => {
    const xml = `<sitemapindex>
        <sitemap><loc>https://example.com/sitemap1.xml</loc><lastmod>2024-01-01</lastmod></sitemap>
        <sitemap><loc>https://example.com/sitemap2.xml</loc></sitemap>
      </sitemapindex>`;
    const result = parseSitemap(xml);
    expect(result.isSitemapIndex).toBe(true);
    expect(result.totalUrls).toBe(2);
  });

  it('drops entries with no loc and reports how many', () => {
    const xml = `<urlset>
        <url><loc>https://example.com/good</loc></url>
        <url><lastmod>2024-01-01</lastmod></url>
      </urlset>`;
    const result = parseSitemap(xml);
    expect(result.totalUrls).toBe(1);
    expect(result.errors.join(' ')).toContain('Skipped 1');
  });

  it('discards out-of-range priorities and invalid changefreq values', () => {
    const xml = `<urlset><url>
        <loc>https://example.com/</loc>
        <priority>7</priority>
        <changefreq>fortnightly</changefreq>
      </url></urlset>`;
    const result = parseSitemap(xml);
    expect(result.entries[0].priority).toBeUndefined();
    expect(result.entries[0].changefreq).toBeUndefined();
  });

  it('reports a clear error for non-sitemap XML', () => {
    const result = parseSitemap('<html><body>not a sitemap</body></html>');
    expect(result.totalUrls).toBe(0);
    expect(result.errors[0]).toContain('urlset');
  });

  it('reports an error for empty input rather than throwing', () => {
    expect(parseSitemap('').errors).toHaveLength(1);
    expect(parseSitemap('   ').totalUrls).toBe(0);
  });

  it('does not resolve external entities (XXE)', () => {
    const xml = `<?xml version="1.0"?>
      <!DOCTYPE foo [<!ENTITY xxe SYSTEM "file:///etc/passwd">]>
      <urlset><url><loc>https://example.com/&xxe;</loc></url></urlset>`;
    const result = parseSitemap(xml);
    const serialized = JSON.stringify(result);
    expect(serialized).not.toContain('root:');
    expect(serialized).not.toContain('/bin/bash');
  });
});
