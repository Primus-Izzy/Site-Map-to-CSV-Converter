import { describe, it, expect } from 'vitest';
import { parseSitemap } from '../sitemapParser';

describe('extended sitemap schemas', () => {
  it('parses image entries', () => {
    const xml = `<urlset xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">
      <url>
        <loc>https://example.com/gallery</loc>
        <image:image>
          <image:loc>https://example.com/a.jpg</image:loc>
          <image:title>Photo A</image:title>
        </image:image>
        <image:image><image:loc>https://example.com/b.jpg</image:loc></image:image>
      </url>
    </urlset>`;
    const { entries } = parseSitemap(xml);
    expect(entries[0].images).toHaveLength(2);
    expect(entries[0].images?.[0]).toEqual({
      loc: 'https://example.com/a.jpg',
      title: 'Photo A',
      caption: undefined,
    });
  });

  it('parses hreflang alternates from xhtml:link attributes', () => {
    const xml = `<urlset xmlns:xhtml="http://www.w3.org/1999/xhtml">
      <url>
        <loc>https://example.com/en/</loc>
        <xhtml:link rel="alternate" hreflang="fr" href="https://example.com/fr/"/>
        <xhtml:link rel="alternate" hreflang="de" href="https://example.com/de/"/>
      </url>
    </urlset>`;
    const { entries } = parseSitemap(xml);
    expect(entries[0].alternates).toEqual([
      { hreflang: 'fr', href: 'https://example.com/fr/' },
      { hreflang: 'de', href: 'https://example.com/de/' },
    ]);
  });

  it('ignores non-alternate links', () => {
    const xml = `<urlset><url><loc>https://example.com/</loc>
      <xhtml:link rel="stylesheet" href="https://example.com/x.css"/>
    </url></urlset>`;
    expect(parseSitemap(xml).entries[0].alternates).toBeUndefined();
  });

  it('parses news metadata including nested publication', () => {
    const xml = `<urlset xmlns:news="http://www.google.com/schemas/sitemap-news/0.9">
      <url>
        <loc>https://example.com/story</loc>
        <news:news>
          <news:publication>
            <news:name>The Example</news:name>
            <news:language>en</news:language>
          </news:publication>
          <news:publication_date>2026-01-15</news:publication_date>
          <news:title>Something happened</news:title>
        </news:news>
      </url>
    </urlset>`;
    const { entries } = parseSitemap(xml);
    expect(entries[0].news).toEqual({
      title: 'Something happened',
      publicationName: 'The Example',
      publicationDate: '2026-01-15',
      language: 'en',
    });
  });

  it('parses video metadata and numeric duration', () => {
    const xml = `<urlset xmlns:video="http://www.google.com/schemas/sitemap-video/1.1">
      <url>
        <loc>https://example.com/watch</loc>
        <video:video>
          <video:title>A video</video:title>
          <video:thumbnail_loc>https://example.com/t.jpg</video:thumbnail_loc>
          <video:duration>600</video:duration>
        </video:video>
      </url>
    </urlset>`;
    const { entries } = parseSitemap(xml);
    expect(entries[0].video?.title).toBe('A video');
    expect(entries[0].video?.duration).toBe(600);
  });

  it('leaves extended fields undefined when the sitemap does not use them', () => {
    const { entries } = parseSitemap('<urlset><url><loc>https://example.com/</loc></url></urlset>');
    expect(entries[0].images).toBeUndefined();
    expect(entries[0].alternates).toBeUndefined();
    expect(entries[0].video).toBeUndefined();
    expect(entries[0].news).toBeUndefined();
  });
});
