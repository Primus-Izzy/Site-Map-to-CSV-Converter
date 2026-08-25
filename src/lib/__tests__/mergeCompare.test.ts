import { describe, it, expect } from 'vitest';
import { mergeSitemaps } from '../sitemapMerger';
import { compareSitemaps, comparisonKey } from '../sitemapComparer';
import type { SitemapEntry } from '@/types/sitemap';

const file = (source: string, entries: SitemapEntry[]) => ({ source, entries });

describe('mergeSitemaps duplicate handling', () => {
  it('keeps duplicates inside one file when removeDuplicates is off', () => {
    // The old key used a per-file counter, so every entry in a file collided and
    // duplicates collapsed even with the option unchecked.
    const result = mergeSitemaps(
      [
        file('a.xml', [
          { loc: 'https://example.com/x' },
          { loc: 'https://example.com/x' },
          { loc: 'https://example.com/y' },
        ]),
      ],
      { removeDuplicates: false, preferNewer: false, sortByPriority: false }
    );
    expect(result.entries).toHaveLength(3);
  });

  it('collapses duplicates across files when removeDuplicates is on', () => {
    const result = mergeSitemaps(
      [
        file('a.xml', [{ loc: 'https://example.com/x' }]),
        file('b.xml', [{ loc: 'https://example.com/x' }]),
      ],
      { removeDuplicates: true, preferNewer: false, sortByPriority: false }
    );
    expect(result.entries).toHaveLength(1);
    expect(result.entries[0].sitemapSource).toBe('a.xml, b.xml');
  });

  it('prefers the entry that has a date over one that has none', () => {
    const result = mergeSitemaps(
      [
        file('a.xml', [{ loc: 'https://example.com/x' }]),
        file('b.xml', [{ loc: 'https://example.com/x', lastmod: '2026-05-01' }]),
      ],
      { removeDuplicates: true, preferNewer: true, sortByPriority: false }
    );
    expect(result.entries[0].lastmod).toBe('2026-05-01');
  });

  it('prefers the newer date when both sides have one', () => {
    const result = mergeSitemaps(
      [
        file('a.xml', [{ loc: 'https://example.com/x', lastmod: '2026-05-01' }]),
        file('b.xml', [{ loc: 'https://example.com/x', lastmod: '2024-01-01' }]),
      ],
      { removeDuplicates: true, preferNewer: true, sortByPriority: false }
    );
    expect(result.entries[0].lastmod).toBe('2026-05-01');
  });

  it('ignores an unparseable date rather than letting it win', () => {
    const result = mergeSitemaps(
      [
        file('a.xml', [{ loc: 'https://example.com/x', lastmod: '2026-05-01' }]),
        file('b.xml', [{ loc: 'https://example.com/x', lastmod: 'last tuesday' }]),
      ],
      { removeDuplicates: true, preferNewer: true, sortByPriority: false }
    );
    expect(result.entries[0].lastmod).toBe('2026-05-01');
  });

  it('keeps images and hreflang from the losing entry instead of discarding them', () => {
    const result = mergeSitemaps(
      [
        file('a.xml', [
          {
            loc: 'https://example.com/x',
            lastmod: '2024-01-01',
            images: [{ loc: 'https://example.com/old.jpg' }],
            alternates: [{ hreflang: 'de', href: 'https://example.com/de/x' }],
          },
        ]),
        file('b.xml', [
          {
            loc: 'https://example.com/x',
            lastmod: '2026-01-01',
            images: [{ loc: 'https://example.com/new.jpg' }],
          },
        ]),
      ],
      { removeDuplicates: true, preferNewer: true, sortByPriority: false }
    );

    const merged = result.entries[0];
    expect(merged.lastmod).toBe('2026-01-01');
    expect(merged.images?.map((i) => i.loc).sort()).toEqual([
      'https://example.com/new.jpg',
      'https://example.com/old.jpg',
    ]);
    // The alternate existed only on the losing side and used to be lost.
    expect(merged.alternates).toEqual([{ hreflang: 'de', href: 'https://example.com/de/x' }]);
  });

  it('does not duplicate an image present on both sides', () => {
    const result = mergeSitemaps(
      [
        file('a.xml', [{ loc: 'https://example.com/x', images: [{ loc: 'https://example.com/i.jpg' }] }]),
        file('b.xml', [{ loc: 'https://example.com/x', images: [{ loc: 'https://example.com/i.jpg' }] }]),
      ],
      { removeDuplicates: true, preferNewer: true, sortByPriority: false }
    );
    expect(result.entries[0].images).toHaveLength(1);
  });
});

describe('comparisonKey', () => {
  it('treats host casing as equal', () => {
    expect(comparisonKey('https://Example.com/page')).toBe(comparisonKey('https://example.com/page'));
  });

  it('treats a trailing slash as equal', () => {
    expect(comparisonKey('https://example.com/blog/')).toBe(comparisonKey('https://example.com/blog'));
  });

  it('keeps the root path distinct from nothing', () => {
    expect(comparisonKey('https://example.com/')).toContain('example.com/');
  });

  it('keeps path casing distinct, since paths are case sensitive', () => {
    expect(comparisonKey('https://example.com/Page')).not.toBe(comparisonKey('https://example.com/page'));
  });

  it('strips a default port and a fragment', () => {
    expect(comparisonKey('https://example.com:443/a#top')).toBe(comparisonKey('https://example.com/a'));
  });

  it('falls back to the raw string for an unparseable URL', () => {
    expect(comparisonKey('  not-a-url  ')).toBe('not-a-url');
  });
});

describe('compareSitemaps', () => {
  it('does not invent added and removed URLs from casing or trailing slashes', () => {
    const result = compareSitemaps(
      [{ loc: 'https://Example.com/page' }, { loc: 'https://example.com/blog/' }],
      [{ loc: 'https://example.com/page' }, { loc: 'https://example.com/blog' }]
    );
    expect(result.summary.added).toBe(0);
    expect(result.summary.removed).toBe(0);
    expect(result.summary.unchanged).toBe(2);
  });

  it('still reports genuinely added and removed URLs', () => {
    const result = compareSitemaps(
      [{ loc: 'https://example.com/gone' }],
      [{ loc: 'https://example.com/new' }]
    );
    expect(result.summary.added).toBe(1);
    expect(result.summary.removed).toBe(1);
  });

  it('reports a modified URL using the new sitemap spelling', () => {
    const result = compareSitemaps(
      [{ loc: 'https://Example.com/page', lastmod: '2024-01-01' }],
      [{ loc: 'https://example.com/page', lastmod: '2026-01-01' }]
    );
    expect(result.summary.modified).toBe(1);
    expect(result.modifiedUrls[0].url).toBe('https://example.com/page');
  });

  it('handles two empty sitemaps without NaN', () => {
    const result = compareSitemaps([], []);
    expect(result.summary).toMatchObject({ added: 0, removed: 0, modified: 0, unchanged: 0 });
  });
});
