import { describe, it, expect } from 'vitest';
import { splitSitemapBySize, splitSitemapByDomain } from '../sitemapMerger';
import { generateSitemapIndexXML, generateSitemapXML } from '../sitemapGenerator';
import { parseSitemap } from '../sitemapParser';
import type { SitemapEntry } from '@/types/sitemap';

const make = (n: number, host = 'example.com'): SitemapEntry[] =>
  Array.from({ length: n }, (_, i) => ({ loc: `https://${host}/page-${i}` }));

describe('splitSitemapBySize', () => {
  it('splits into chunks no larger than the limit', () => {
    const chunks = splitSitemapBySize(make(120), 50);
    expect(chunks).toHaveLength(3);
    expect(chunks[0]).toHaveLength(50);
    expect(chunks[2]).toHaveLength(20);
  });

  it('loses no entries and preserves order', () => {
    const entries = make(97);
    const flat = splitSitemapBySize(entries, 10).flat();
    expect(flat).toHaveLength(97);
    expect(flat.map((e) => e.loc)).toEqual(entries.map((e) => e.loc));
  });

  it('returns a single chunk when the sitemap is already within the limit', () => {
    expect(splitSitemapBySize(make(10), 50000)).toHaveLength(1);
  });

  it('returns nothing for an empty sitemap rather than an empty chunk', () => {
    expect(splitSitemapBySize([], 50)).toHaveLength(0);
  });
});

describe('splitSitemapByDomain', () => {
  it('groups by hostname', () => {
    const groups = splitSitemapByDomain([
      ...make(3, 'a.example.com'),
      ...make(2, 'b.example.com'),
    ]);
    expect(groups.size).toBe(2);
    expect(groups.get('a.example.com')).toHaveLength(3);
    expect(groups.get('b.example.com')).toHaveLength(2);
  });

  it('drops URLs it cannot parse instead of throwing', () => {
    const groups = splitSitemapByDomain([{ loc: 'not-a-url' }, ...make(1)]);
    expect(groups.size).toBe(1);
    expect([...groups.values()].flat()).toHaveLength(1);
  });
});

describe('generateSitemapIndexXML', () => {
  it('lists each part by its published URL', () => {
    const xml = generateSitemapIndexXML([
      { loc: 'https://example.com/sitemaps/sitemap-1.xml', lastmod: '2026-08-25' },
      { loc: 'https://example.com/sitemaps/sitemap-2.xml' },
    ]);
    expect(xml).toContain('<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">');
    expect(xml).toContain('<loc>https://example.com/sitemaps/sitemap-1.xml</loc>');
    expect(xml).toContain('<lastmod>2026-08-25</lastmod>');
    expect(xml.trim().endsWith('</sitemapindex>')).toBe(true);
  });

  it('escapes XML metacharacters in part URLs', () => {
    const xml = generateSitemapIndexXML([{ loc: 'https://example.com/s.xml?a=1&b=2' }]);
    expect(xml).toContain('&amp;');
    expect(xml).not.toContain('?a=1&b=2<');
  });

  it('produces an index this app can parse back', () => {
    const xml = generateSitemapIndexXML([
      { loc: 'https://example.com/sitemap-1.xml' },
      { loc: 'https://example.com/sitemap-2.xml' },
    ]);
    const parsed = parseSitemap(xml);
    expect(parsed.isSitemapIndex).toBe(true);
    expect(parsed.totalUrls).toBe(2);
    expect(parsed.errors).toEqual([]);
  });
});

describe('split round trip', () => {
  it('every part reparses to the entries it was given', () => {
    const entries = make(25);
    const parts = splitSitemapBySize(entries, 10);

    const recovered = parts.flatMap((part) => parseSitemap(generateSitemapXML(part)).entries);
    expect(recovered).toHaveLength(25);
    expect(recovered.map((e) => e.loc)).toEqual(entries.map((e) => e.loc));
  });

  it('keeps image data inside the part it belongs to', () => {
    const entries: SitemapEntry[] = [
      { loc: 'https://example.com/a', images: [{ loc: 'https://example.com/a.jpg' }] },
      { loc: 'https://example.com/b' },
    ];
    const [first, second] = splitSitemapBySize(entries, 1);
    expect(parseSitemap(generateSitemapXML(first)).entries[0].images).toHaveLength(1);
    expect(parseSitemap(generateSitemapXML(second)).entries[0].images).toBeUndefined();
  });
});
