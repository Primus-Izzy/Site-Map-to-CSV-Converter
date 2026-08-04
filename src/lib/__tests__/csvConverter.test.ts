import { describe, it, expect } from 'vitest';
import { convertToCSV } from '../csvConverter';
import { generateSitemapXML, parseCSVToSitemapEntries } from '../sitemapGenerator';
import { convertToExcel } from '../exportFormats';
import type { SitemapEntry } from '@/types/sitemap';

describe('convertToCSV', () => {
  it('writes a header row and one row per entry', () => {
    const entries: SitemapEntry[] = [
      { loc: 'https://example.com/', lastmod: '2024-01-01', changefreq: 'daily', priority: 1 },
    ];
    const lines = convertToCSV(entries).trim().split('\n');
    expect(lines).toHaveLength(2);
    expect(lines[0]).toContain('URL');
    expect(lines[1]).toContain('https://example.com/');
  });

  it('fills missing optional fields with N/A', () => {
    const csv = convertToCSV([{ loc: 'https://example.com/' }]);
    expect(csv).toContain('N/A');
  });

  it('neutralises spreadsheet formula injection', () => {
    const entries: SitemapEntry[] = [
      { loc: '=cmd|calc!A1', lastmod: '+1+1', changefreq: '-2+3' as never },
      { loc: '@SUM(1+1)' },
    ];
    const csv = convertToCSV(entries);
    expect(csv).toContain("'=cmd|calc!A1");
    expect(csv).toContain("'+1+1");
    expect(csv).toContain("'@SUM(1+1)");
    // No cell may begin a formula once quoting is stripped.
    for (const cell of csv.match(/"[^"]*"/g) || []) {
      expect(/^"[\s]*[=+\-@]/.test(cell)).toBe(false);
    }
  });

  it('leaves ordinary URLs untouched', () => {
    expect(convertToCSV([{ loc: 'https://example.com/a-b' }])).toContain('https://example.com/a-b');
  });
});

describe('convertToExcel', () => {
  it('escapes markup in every column, not just the URL', () => {
    const html = convertToExcel([
      {
        loc: 'https://example.com/',
        lastmod: '<script>alert(1)</script>',
        sitemapSource: '<img src=x onerror=alert(1)>',
      },
    ]);
    expect(html).not.toContain('<script>');
    expect(html).not.toContain('<img src=x');
    expect(html).toContain('&lt;script&gt;');
  });
});

describe('generateSitemapXML', () => {
  it('escapes XML metacharacters in URLs', () => {
    const xml = generateSitemapXML([{ loc: 'https://example.com/?a=1&b=2<script>' }]);
    expect(xml).toContain('&amp;');
    expect(xml).toContain('&lt;script&gt;');
    expect(xml).not.toContain('<script>');
  });

  it('produces a well-formed urlset', () => {
    const xml = generateSitemapXML([{ loc: 'https://example.com/', priority: 0.5 }]);
    expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>')).toBe(true);
    expect(xml).toContain('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">');
    expect(xml.trim().endsWith('</urlset>')).toBe(true);
  });
});

describe('parseCSVToSitemapEntries', () => {
  it('imports valid rows', () => {
    const csv = 'URL,Last Modified,Change Frequency,Priority\nhttps://example.com/,2024-01-01,daily,0.8';
    const { entries, errors } = parseCSVToSitemapEntries(csv);
    expect(errors).toHaveLength(0);
    expect(entries[0]).toEqual({
      loc: 'https://example.com/',
      lastmod: '2024-01-01',
      changefreq: 'daily',
      priority: 0.8,
    });
  });

  it('rejects javascript: and other non-http schemes', () => {
    const csv = 'URL\njavascript:alert(1)\ndata:text/html,<script>alert(1)</script>';
    const { entries, errors } = parseCSVToSitemapEntries(csv);
    expect(entries).toHaveLength(0);
    expect(errors.length).toBeGreaterThan(0);
  });

  it('reports malformed URLs by row', () => {
    const csv = 'URL\nnot-a-url';
    const { entries, errors } = parseCSVToSitemapEntries(csv);
    expect(entries).toHaveLength(0);
    expect(errors[0]).toContain('Row 1');
  });
});
