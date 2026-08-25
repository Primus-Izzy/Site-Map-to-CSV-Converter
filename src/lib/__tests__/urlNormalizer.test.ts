import { describe, it, expect } from 'vitest';
import {
  normalizeUrl,
  normalizeEntries,
  DEFAULT_NORMALIZE_OPTIONS,
  type NormalizeOptions,
} from '../urlNormalizer';

const opts = (overrides: Partial<NormalizeOptions> = {}): NormalizeOptions => ({
  ...DEFAULT_NORMALIZE_OPTIONS,
  ...overrides,
});

describe('normalizeUrl', () => {
  it('lowercases the host but leaves the path case alone', () => {
    const result = normalizeUrl('https://Example.COM/MyPage', opts());
    expect(result?.url).toBe('https://example.com/MyPage');
  });

  it('removes the fragment', () => {
    expect(normalizeUrl('https://example.com/a#top', opts())?.url).toBe('https://example.com/a');
  });

  it('removes a default port but keeps a real one', () => {
    expect(normalizeUrl('https://example.com:443/a', opts())?.url).toBe('https://example.com/a');
    expect(normalizeUrl('https://example.com:8443/a', opts())?.url).toContain(':8443');
  });

  it('strips tracking parameters and keeps meaningful ones', () => {
    const result = normalizeUrl(
      'https://example.com/p?utm_source=x&gclid=y&page=2&fbclid=z',
      opts()
    );
    expect(result?.url).toBe('https://example.com/p?page=2');
  });

  it('leaves a URL with no tracking parameters untouched', () => {
    const result = normalizeUrl('https://example.com/p?page=2', opts());
    expect(result?.url).toBe('https://example.com/p?page=2');
    expect(result?.reasons).toEqual([]);
  });

  it('does not touch the trailing slash unless asked', () => {
    expect(normalizeUrl('https://example.com/blog/', opts())?.url).toBe('https://example.com/blog/');
    expect(normalizeUrl('https://example.com/blog/', opts({ stripTrailingSlash: true }))?.url).toBe(
      'https://example.com/blog'
    );
  });

  it('never strips the root slash', () => {
    expect(normalizeUrl('https://example.com/', opts({ stripTrailingSlash: true }))?.url).toBe(
      'https://example.com/'
    );
  });

  it('leaves http alone unless forceHttps is on', () => {
    expect(normalizeUrl('http://example.com/a', opts())?.url).toBe('http://example.com/a');
    expect(normalizeUrl('http://example.com/a', opts({ forceHttps: true }))?.url).toBe(
      'https://example.com/a'
    );
  });

  it('sorts query parameters only when asked', () => {
    expect(normalizeUrl('https://example.com/?b=2&a=1', opts())?.url).toContain('b=2&a=1');
    expect(normalizeUrl('https://example.com/?b=2&a=1', opts({ sortQueryParams: true }))?.url).toContain(
      'a=1&b=2'
    );
  });

  it('reports what it changed', () => {
    const result = normalizeUrl('https://Example.com/a?utm_source=x#top', opts());
    expect(result?.reasons).toEqual(
      expect.arrayContaining(['lowercased the host', 'removed the fragment', 'removed utm_source'])
    );
  });

  it('returns null for something it cannot parse', () => {
    expect(normalizeUrl('not-a-url', opts())).toBeNull();
  });
});

describe('normalizeEntries', () => {
  it('collapses URLs that become identical', () => {
    const result = normalizeEntries([
      { loc: 'https://Example.com/a' },
      { loc: 'https://example.com/a#top' },
      { loc: 'https://example.com/a?utm_source=news' },
    ]);
    expect(result.entries).toHaveLength(1);
    expect(result.duplicatesRemoved).toBe(2);
    expect(result.entries[0].loc).toBe('https://example.com/a');
  });

  it('keeps the richer metadata when collapsing', () => {
    const result = normalizeEntries([
      { loc: 'https://example.com/a#one' },
      { loc: 'https://example.com/a#two', lastmod: '2026-01-01', priority: 0.8 },
    ]);
    expect(result.entries).toHaveLength(1);
    expect(result.entries[0].lastmod).toBe('2026-01-01');
    expect(result.entries[0].priority).toBe(0.8);
  });

  it('keeps duplicates when the option is off', () => {
    const result = normalizeEntries(
      [{ loc: 'https://example.com/a#one' }, { loc: 'https://example.com/a#two' }],
      { ...DEFAULT_NORMALIZE_OPTIONS, removeDuplicates: false }
    );
    expect(result.entries).toHaveLength(2);
  });

  it('leaves unparseable URLs exactly as found and reports them', () => {
    const result = normalizeEntries([{ loc: 'not-a-url' }, { loc: 'https://example.com/a' }]);
    expect(result.unparseable).toEqual(['not-a-url']);
    expect(result.entries.map((e) => e.loc)).toContain('not-a-url');
  });

  it('lists what changed so the edit can be reviewed', () => {
    const result = normalizeEntries([{ loc: 'https://Example.com/a?utm_source=x' }]);
    expect(result.changed).toHaveLength(1);
    expect(result.changed[0].from).toBe('https://Example.com/a?utm_source=x');
    expect(result.changed[0].to).toBe('https://example.com/a');
  });

  it('handles an empty sitemap', () => {
    const result = normalizeEntries([]);
    expect(result.entries).toHaveLength(0);
    expect(result.duplicatesRemoved).toBe(0);
  });
});

describe('uppercase host detection', () => {
  // The URL parser lowercases the host, so this must read the original string.
  it('reports uppercase in the host', () => {
    expect(normalizeUrl('https://Example.com/a', opts())?.reasons).toContain('lowercased the host');
  });

  it('does not mistake uppercase elsewhere for a host problem', () => {
    for (const url of [
      'https://example.com/MyPage',
      'https://example.com/a?Key=Value',
      'https://example.com/a#Section',
    ]) {
      expect(normalizeUrl(url, opts())?.reasons, url).not.toContain('lowercased the host');
    }
  });
});
