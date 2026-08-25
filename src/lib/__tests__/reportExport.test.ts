import { describe, it, expect } from 'vitest';
import { validateSitemap } from '../sitemapValidator';
import { analyzeAnswerEngineSignals } from '../answerEngineSignals';
import {
  validationReportToMarkdown,
  validationReportToCsv,
  answerEngineReportToMarkdown,
  answerEngineReportToCsv,
} from '../reportExport';

const messy = [
  { loc: '/relative' },
  { loc: 'http://example.com/insecure' },
  { loc: 'http://example.com/insecure' },
];

describe('validation report export', () => {
  it('renders findings as Markdown with the rule and examples', () => {
    const md = validationReportToMarkdown(validateSitemap(messy), 'sitemap.xml');
    expect(md).toContain('# Sitemap validation report');
    expect(md).toContain('**Source:** sitemap.xml');
    expect(md).toContain('ERROR:');
    expect(md).toContain('/relative');
  });

  it('says so plainly when nothing is wrong', () => {
    const md = validationReportToMarkdown(
      validateSitemap([{ loc: 'https://example.com/', lastmod: '2026-01-01' }])
    );
    expect(md).toContain('No problems found');
  });

  it('renders one CSV row per finding with a header', () => {
    const csv = validationReportToCsv(validateSitemap(messy));
    const lines = csv.trim().split('\n');
    expect(lines[0]).toContain('Severity');
    expect(lines.length).toBeGreaterThan(1);
  });

  it('neutralises spreadsheet formula triggers in exported cells', () => {
    const report = validateSitemap([{ loc: '=cmd|calc' }]);
    const csv = validationReportToCsv(report);
    expect(csv).toContain("'=cmd");
  });

  it('produces an empty body but a valid header when there are no findings', () => {
    const csv = validationReportToCsv(
      validateSitemap([{ loc: 'https://example.com/', lastmod: '2026-01-01' }])
    );
    expect(csv.trim().split('\n')[0]).toContain('Finding');
  });
});

describe('answer engine report export', () => {
  const report = analyzeAnswerEngineSignals([
    { loc: 'https://example.com/how-to-bake', lastmod: '2026-01-01' },
    { loc: 'https://example.com/article/1234' },
  ]);

  it('states the limits of the analysis in the exported file', () => {
    const md = answerEngineReportToMarkdown(report);
    // The caveat must travel with the numbers, not stay behind in the UI.
    expect(md).toContain('not page content');
    expect(md).toContain('cannot tell you whether a page');
    expect(md).toContain('| Signal | Share | Count |');
  });

  it('includes every signal in the CSV', () => {
    const csv = answerEngineReportToCsv(report);
    const lines = csv.trim().split('\n');
    expect(lines.length).toBe(report.signals.length + 1);
    expect(lines[0]).toContain('Percentage');
  });

  it('handles an empty sitemap without producing NaN', () => {
    const empty = analyzeAnswerEngineSignals([]);
    expect(answerEngineReportToCsv(empty)).not.toContain('NaN');
    expect(answerEngineReportToMarkdown(empty)).not.toContain('NaN');
  });
});
