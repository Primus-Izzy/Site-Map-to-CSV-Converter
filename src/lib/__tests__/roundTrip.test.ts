import { describe, it, expect } from 'vitest';
import { parseSitemap } from '../sitemapParser';
import { generateSitemapXML } from '../sitemapGenerator';
import { convertToCSV } from '../csvConverter';

const IMAGE_SITEMAP = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"
        xmlns:image="http://www.google.com/schemas/sitemap-image/1.1"
        xmlns:xhtml="http://www.w3.org/1999/xhtml">
  <url>
    <loc>https://example.com/gallery</loc>
    <lastmod>2026-03-01</lastmod>
    <xhtml:link rel="alternate" hreflang="fr" href="https://example.com/fr/gallery"/>
    <image:image>
      <image:loc>https://example.com/photo.jpg</image:loc>
      <image:title>A photo</image:title>
    </image:image>
  </url>
</urlset>`;

describe('extended schema round trip', () => {
  it('keeps images and alternates through parse and regenerate', () => {
    const first = parseSitemap(IMAGE_SITEMAP);
    expect(first.entries[0].images).toHaveLength(1);

    const regenerated = generateSitemapXML(first.entries);
    expect(regenerated).toContain('xmlns:image=');
    expect(regenerated).toContain('<image:loc>https://example.com/photo.jpg</image:loc>');
    expect(regenerated).toContain('hreflang="fr"');

    // Reparsing the output must yield the same extended data.
    const second = parseSitemap(regenerated);
    expect(second.entries[0].images?.[0].loc).toBe('https://example.com/photo.jpg');
    expect(second.entries[0].images?.[0].title).toBe('A photo');
    expect(second.entries[0].alternates).toEqual([
      { hreflang: 'fr', href: 'https://example.com/fr/gallery' },
    ]);
  });

  it('omits namespaces a plain sitemap does not use', () => {
    const xml = generateSitemapXML([{ loc: 'https://example.com/' }]);
    expect(xml).not.toContain('xmlns:image');
    expect(xml).not.toContain('xmlns:xhtml');
    expect(xml).toContain('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">');
  });

  it('adds image and hreflang columns to CSV only when present', () => {
    const withImages = convertToCSV(parseSitemap(IMAGE_SITEMAP).entries);
    const header = withImages.split('\n')[0];
    expect(header).toContain('Image URLs');
    expect(header).toContain('Hreflang');
    expect(withImages).toContain('https://example.com/photo.jpg');

    const plain = convertToCSV([{ loc: 'https://example.com/' }]);
    expect(plain.split('\n')[0]).not.toContain('Image URLs');
  });

  it('still escapes CSV formula triggers in extended columns', () => {
    const csv = convertToCSV([
      { loc: 'https://example.com/', images: [{ loc: '=HYPERLINK("evil")' }] },
    ]);
    expect(csv).toContain("'=HYPERLINK");
  });
});
