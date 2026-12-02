import { describe, it, expect } from 'vitest';
import { validateSitemap } from '../sitemapValidator';
import { analyzeAnswerEngineSignals } from '../answerEngineSignals';
import type { SitemapEntry } from '@/types/sitemap';

const find = (entries: SitemapEntry[], id: string) =>
  validateSitemap(entries).findings.find((f) => f.id === id);

describe('validateSitemap', () => {
  it('reports a clean sitemap with no errors', () => {
    const report = validateSitemap([
      { loc: 'https://example.com/', lastmod: '2026-01-01' },
      { loc: 'https://example.com/about', lastmod: '2026-02-01' },
    ]);
    expect(report.errorCount).toBe(0);
    expect(report.checkedUrls).toBe(2);
  });

  it('flags relative URLs as an error', () => {
    const finding = find([{ loc: '/relative/path' }], 'not-absolute');
    expect(finding?.severity).toBe('error');
    expect(finding?.count).toBe(1);
  });

  it('flags unescaped spaces', () => {
    expect(find([{ loc: 'https://example.com/a b' }], 'unescaped-space')?.severity).toBe('error');
  });

  it('flags URLs beyond the 2048 character limit', () => {
    const long = `https://example.com/${'a'.repeat(2100)}`;
    expect(find([{ loc: long }], 'url-too-long')?.severity).toBe('error');
  });

  it('flags duplicates and counts them', () => {
    const entries = [
      { loc: 'https://example.com/x' },
      { loc: 'https://example.com/x' },
      { loc: 'https://example.com/x' },
    ];
    expect(find(entries, 'duplicate-url')?.count).toBe(2);
  });

  it('flags lastmod that is not a W3C date, and accepts ones that are', () => {
    expect(find([{ loc: 'https://example.com/', lastmod: 'last tuesday' }], 'bad-lastmod')).toBeDefined();
    expect(find([{ loc: 'https://example.com/', lastmod: '2026-01-01' }], 'bad-lastmod')).toBeUndefined();
    expect(
      find([{ loc: 'https://example.com/', lastmod: '2026-01-01T10:30:00+01:00' }], 'bad-lastmod')
    ).toBeUndefined();
  });

  it('flags http URLs and fragments as warnings', () => {
    expect(find([{ loc: 'http://example.com/' }], 'insecure-url')?.severity).toBe('warning');
    expect(find([{ loc: 'https://example.com/p#section' }], 'has-fragment')?.severity).toBe('warning');
  });

  it('flags mixed hostnames', () => {
    const finding = find(
      [{ loc: 'https://a.example.com/' }, { loc: 'https://b.example.com/' }],
      'mixed-hosts'
    );
    expect(finding?.count).toBe(2);
  });

  it('flags a uniform priority as pointless', () => {
    const entries = [
      { loc: 'https://example.com/a', priority: 0.5 },
      { loc: 'https://example.com/b', priority: 0.5 },
    ];
    expect(find(entries, 'uniform-priority')?.severity).toBe('info');
  });

  it('does not flag uniform priority when priorities vary', () => {
    const entries = [
      { loc: 'https://example.com/a', priority: 0.5 },
      { loc: 'https://example.com/b', priority: 0.9 },
    ];
    expect(find(entries, 'uniform-priority')).toBeUndefined();
  });

  it('flags a total absence of lastmod', () => {
    expect(find([{ loc: 'https://example.com/' }], 'no-lastmod')?.severity).toBe('warning');
  });

  it('limits samples so a huge sitemap cannot flood the report', () => {
    const entries = Array.from({ length: 500 }, () => ({ loc: 'http://example.com/dup' }));
    const finding = find(entries, 'insecure-url');
    expect(finding?.count).toBe(500);
    expect(finding?.samples.length).toBeLessThanOrEqual(5);
  });

  it('flags changefreq that the entry own lastmod contradicts', () => {
    const old = new Date();
    old.setFullYear(old.getFullYear() - 2);
    const finding = find(
      [{ loc: 'https://example.com/a', changefreq: 'daily', lastmod: old.toISOString() }],
      'stale-frequent-changefreq'
    );
    expect(finding?.severity).toBe('warning');
    expect(finding?.count).toBe(1);
  });

  it('does not flag a frequent changefreq on a recently modified page', () => {
    const finding = find(
      [{ loc: 'https://example.com/a', changefreq: 'daily', lastmod: new Date().toISOString() }],
      'stale-frequent-changefreq'
    );
    expect(finding).toBeUndefined();
  });

  it('does not flag a slow changefreq on an old page, which is consistent', () => {
    const old = new Date();
    old.setFullYear(old.getFullYear() - 2);
    expect(
      find(
        [{ loc: 'https://example.com/a', changefreq: 'yearly', lastmod: old.toISOString() }],
        'stale-frequent-changefreq'
      )
    ).toBeUndefined();
  });

  it('flags hreflang that points one way only', () => {
    const finding = find(
      [
        {
          loc: 'https://example.com/en/x',
          alternates: [{ hreflang: 'fr', href: 'https://example.com/fr/x' }],
        },
        { loc: 'https://example.com/fr/x' },
      ],
      'one-way-hreflang'
    );
    expect(finding?.severity).toBe('error');
    expect(finding?.count).toBe(1);
  });

  it('accepts reciprocal hreflang', () => {
    expect(
      find(
        [
          {
            loc: 'https://example.com/en/x',
            alternates: [{ hreflang: 'fr', href: 'https://example.com/fr/x' }],
          },
          {
            loc: 'https://example.com/fr/x',
            alternates: [{ hreflang: 'en', href: 'https://example.com/en/x' }],
          },
        ],
        'one-way-hreflang'
      )
    ).toBeUndefined();
  });

  it('ignores an alternate whose target is not in this sitemap', () => {
    // The return link may legitimately live in another file, so this is not an error.
    expect(
      find(
        [
          {
            loc: 'https://example.com/en/x',
            alternates: [{ hreflang: 'fr', href: 'https://other.example/fr/x' }],
          },
        ],
        'one-way-hreflang'
      )
    ).toBeUndefined();
  });

  it('allows a self-referencing alternate, which is recommended practice', () => {
    expect(
      find(
        [
          {
            loc: 'https://example.com/en/x',
            alternates: [{ hreflang: 'en', href: 'https://example.com/en/x' }],
          },
        ],
        'one-way-hreflang'
      )
    ).toBeUndefined();
  });

  it('handles an empty sitemap without throwing', () => {
    const report = validateSitemap([]);
    expect(report.checkedUrls).toBe(0);
    expect(report.errorCount).toBe(0);
  });
});

describe('analyzeAnswerEngineSignals', () => {
  it('identifies question-shaped slugs', () => {
    const report = analyzeAnswerEngineSignals([
      { loc: 'https://example.com/how-to-bake-bread' },
      { loc: 'https://example.com/what-is-seo' },
      { loc: 'https://example.com/pricing' },
    ]);
    const signal = report.signals.find((s) => s.id === 'question-shaped');
    expect(signal?.count).toBe(2);
    expect(signal?.percentage).toBeCloseTo(66.7, 1);
  });

  it('treats numeric and hash slugs as non-descriptive', () => {
    const report = analyzeAnswerEngineSignals([
      { loc: 'https://example.com/article/48213' },
      { loc: 'https://example.com/p/a3f9c8e10b2d' },
      { loc: 'https://example.com/getting-started' },
    ]);
    expect(report.signals.find((s) => s.id === 'descriptive-slugs')?.count).toBe(1);
  });

  it('counts depth from the URL path', () => {
    const report = analyzeAnswerEngineSignals([
      { loc: 'https://example.com/a/b/c/d/e/f' },
      { loc: 'https://example.com/shallow' },
    ]);
    expect(report.deepUrls).toHaveLength(1);
    expect(report.signals.find((s) => s.id === 'shallow')?.count).toBe(1);
  });

  it('separates fresh from stale using lastmod', () => {
    const recent = new Date();
    const old = new Date();
    old.setFullYear(old.getFullYear() - 3);

    const report = analyzeAnswerEngineSignals([
      { loc: 'https://example.com/new', lastmod: recent.toISOString() },
      { loc: 'https://example.com/old', lastmod: old.toISOString() },
    ]);
    expect(report.signals.find((s) => s.id === 'fresh')?.count).toBe(1);
    expect(report.staleUrls).toEqual(['https://example.com/old']);
  });

  it('reports zero rather than throwing on an empty sitemap', () => {
    const report = analyzeAnswerEngineSignals([]);
    expect(report.totalUrls).toBe(0);
    expect(report.signals.every((s) => s.percentage === 0)).toBe(true);
  });

  it('ignores malformed URLs instead of crashing', () => {
    const report = analyzeAnswerEngineSignals([{ loc: 'not-a-url' }, { loc: 'https://example.com/guide' }]);
    expect(report.signals.find((s) => s.id === 'question-shaped')?.count).toBe(1);
  });
});

describe('checks that must read the original URL string', () => {
  it('flags uppercase letters in the host', () => {
    // Regression: the check tested the parsed hostname, which the URL parser
    // has already lowercased, so it could never fire.
    const finding = find([{ loc: 'https://Example.COM/page' }, { loc: 'https://example.com/MixedCase' }], 'uppercase-host');
    expect(finding?.count).toBe(1);
    expect(finding?.samples).toEqual(['https://Example.COM/page']);
  });

  it('flags URLs that are not http or https as errors', () => {
    const report = validateSitemap([
      { loc: 'javascript:alert(1)' },
      { loc: 'mailto:someone@example.com' },
      { loc: 'ftp://example.com/file' },
      { loc: 'https://example.com/' },
    ]);
    const finding = report.findings.find((f) => f.id === 'not-http');
    expect(finding?.severity).toBe('error');
    expect(finding?.count).toBe(3);
  });

  it('does not count a hostless scheme as another host', () => {
    // Regression: javascript: URLs have an empty hostname, which was counted,
    // so a single-host sitemap reported "URLs span multiple hostnames".
    const report = validateSitemap([{ loc: 'javascript:alert(1)' }, { loc: 'https://example.com/' }]);
    expect(report.findings.find((f) => f.id === 'mixed-hosts')).toBeUndefined();
  });

  it('shows each example only once, however often it repeats', () => {
    const finding = find(
      Array.from({ length: 4 }, () => ({ loc: 'https://example.com/same' })),
      'duplicate-url'
    );
    expect(finding?.count).toBe(3);
    expect(finding?.samples).toEqual(['https://example.com/same']);
  });
});

describe('report wording', () => {
  it('uses the singular for one and the plural for several', () => {
    // Regression: the report read "1 entries are not absolute URLs".
    expect(find([{ loc: '/one' }], 'not-absolute')?.detail).toBe('1 entry is not an absolute URL.');
    expect(find([{ loc: '/one' }, { loc: '/two' }], 'not-absolute')?.detail).toBe(
      '2 entries are not absolute URLs.'
    );
    expect(
      find([{ loc: 'https://example.com/a' }, { loc: 'https://example.com/a' }], 'duplicate-url')?.detail
    ).toBe('1 entry repeats a URL listed earlier in the file.');
  });

  it('does not call a single priority uniform', () => {
    expect(find([{ loc: 'https://example.com/', priority: 0.5 }], 'uniform-priority')).toBeUndefined();
  });
});
