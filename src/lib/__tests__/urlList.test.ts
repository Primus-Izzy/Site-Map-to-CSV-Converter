import { describe, it, expect } from 'vitest';
import { parseUrlList, parseSitemapFile } from '../sitemapParser';

describe('parseUrlList', () => {
  it('reads one absolute URL per line', () => {
    const result = parseUrlList('https://example.com/a\nhttps://example.com/b\n');
    expect(result.totalUrls).toBe(2);
    expect(result.entries.map((e) => e.loc)).toEqual([
      'https://example.com/a',
      'https://example.com/b',
    ]);
    expect(result.errors).toEqual([]);
  });

  it('handles Windows line endings', () => {
    const result = parseUrlList('https://example.com/a\r\nhttps://example.com/b\r\n');
    expect(result.totalUrls).toBe(2);
    expect(result.entries[0].loc).toBe('https://example.com/a');
  });

  it('ignores blank lines and comments', () => {
    const result = parseUrlList('\n# a comment\nhttps://example.com/a\n\n');
    expect(result.totalUrls).toBe(1);
  });

  it('drops duplicates', () => {
    const result = parseUrlList('https://example.com/a\nhttps://example.com/a');
    expect(result.totalUrls).toBe(1);
  });

  it('rejects non-http schemes and reports how many', () => {
    const result = parseUrlList('javascript:alert(1)\nftp://example.com/x\nhttps://example.com/ok');
    expect(result.totalUrls).toBe(1);
    expect(result.errors[0]).toContain('Skipped 2');
  });

  it('explains an empty file rather than returning silence', () => {
    expect(parseUrlList('\n\n').errors[0]).toContain('one absolute URL per line');
  });
});

describe('parseSitemapFile', () => {
  it('routes XML content to the XML parser', () => {
    const result = parseSitemapFile(
      '<urlset><url><loc>https://example.com/</loc></url></urlset>',
      'sitemap.xml'
    );
    expect(result.totalUrls).toBe(1);
  });

  it('routes a plain URL list to the text parser', () => {
    const result = parseSitemapFile('https://example.com/a\nhttps://example.com/b', 'urls.txt');
    expect(result.totalUrls).toBe(2);
  });

  it('detects a text list even when the file is named .xml', () => {
    // Shape beats extension: a mislabelled file should still work.
    const result = parseSitemapFile('https://example.com/a', 'wrong.xml');
    expect(result.totalUrls).toBe(1);
  });

  it('handles a leading BOM or whitespace before the XML declaration', () => {
    const result = parseSitemapFile(
      '\n  <urlset><url><loc>https://example.com/</loc></url></urlset>',
      'sitemap.xml'
    );
    expect(result.totalUrls).toBe(1);
  });
});
