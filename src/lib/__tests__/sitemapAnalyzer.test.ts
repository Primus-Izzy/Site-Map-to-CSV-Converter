import { describe, it, expect } from 'vitest';
import { analyzeSitemap, getTopDomains } from '../sitemapAnalyzer';

describe('analyzeSitemap', () => {
  it('does not throw when a lastmod cannot be parsed', () => {
    // new Date('not a date') yields Invalid Date, and toISOString() on that
    // throws RangeError. This used to take the whole Analytics tab down.
    expect(() =>
      analyzeSitemap([
        { loc: 'https://example.com/a', lastmod: 'not a date' },
        { loc: 'https://example.com/b', lastmod: '2026-01-01' },
      ])
    ).not.toThrow();
  });

  it('ignores unparseable dates when reporting the update range', () => {
    const stats = analyzeSitemap([
      { loc: 'https://example.com/a', lastmod: 'last tuesday' },
      { loc: 'https://example.com/b', lastmod: '2026-01-01' },
      { loc: 'https://example.com/c', lastmod: '2024-06-15' },
    ]);
    expect(stats.mostRecentUpdate).toBe('2026-01-01');
    expect(stats.oldestUpdate).toBe('2024-06-15');
  });

  it('still counts an unparseable lastmod as present, since the field is there', () => {
    const stats = analyzeSitemap([{ loc: 'https://example.com/a', lastmod: 'garbage' }]);
    expect(stats.withLastModified).toBe(1);
  });

  it('survives a sitemap where no date parses at all', () => {
    const stats = analyzeSitemap([{ loc: 'https://example.com/a', lastmod: 'nope' }]);
    expect(stats.mostRecentUpdate === undefined || stats.mostRecentUpdate === '').toBe(true);
  });

  it('handles an empty sitemap without NaN', () => {
    const stats = analyzeSitemap([]);
    expect(stats.totalUrls).toBe(0);
    expect(Number.isNaN(stats.averagePriority)).toBe(false);
  });
});

describe('getTopDomains', () => {
  it('returns no NaN percentages for an empty sitemap', () => {
    const stats = analyzeSitemap([]);
    for (const row of getTopDomains(stats, 5)) {
      expect(Number.isNaN(row.percentage)).toBe(false);
    }
  });

  it('ranks domains by URL count', () => {
    const stats = analyzeSitemap([
      { loc: 'https://a.example.com/1' },
      { loc: 'https://a.example.com/2' },
      { loc: 'https://b.example.com/1' },
    ]);
    const top = getTopDomains(stats, 5);
    expect(top[0].domain).toBe('a.example.com');
    expect(top[0].count).toBe(2);
  });
});
