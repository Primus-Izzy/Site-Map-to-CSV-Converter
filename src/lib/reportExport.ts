import type { ValidationReport } from '@/lib/sitemapValidator';
import type { AnswerEngineReport } from '@/lib/answerEngineSignals';

/*
 * Markdown and CSV renderings of the on-screen reports.
 *
 * Someone running a validation is usually doing it for somebody else: a
 * developer who has to fix the URLs, or a client paying for the audit. Until
 * now the only way out of these two tabs was a screenshot.
 */

const isoDate = () => new Date().toISOString().slice(0, 10);

/** Escapes a value for a CSV cell, including the spreadsheet formula guard. */
function csvCell(value: unknown): string {
  const text = String(value ?? '');
  const guarded = /^[\s]*[=+\-@\t\r|]/.test(text) ? `'${text}` : text;
  return `"${guarded.replace(/"/g, '""')}"`;
}

export function validationReportToMarkdown(
  report: ValidationReport,
  sourceLabel?: string
): string {
  const lines: string[] = [];

  lines.push('# Sitemap validation report');
  lines.push('');
  if (sourceLabel) lines.push(`**Source:** ${sourceLabel}  `);
  lines.push(`**Generated:** ${isoDate()}  `);
  lines.push(`**URLs checked:** ${report.checkedUrls.toLocaleString()}  `);
  lines.push(`**Errors:** ${report.errorCount}  `);
  lines.push(`**Warnings:** ${report.warningCount}`);
  lines.push('');

  if (report.findings.length === 0) {
    lines.push('No problems found. Every URL is absolute, unique and within the');
    lines.push('protocol limits.');
    lines.push('');
    return lines.join('\n');
  }

  const order = { error: 0, warning: 1, info: 2 } as const;
  const sorted = [...report.findings].sort((a, b) => order[a.severity] - order[b.severity]);

  for (const finding of sorted) {
    lines.push(`## ${finding.severity.toUpperCase()}: ${finding.title}`);
    lines.push('');
    lines.push(finding.detail);
    lines.push('');
    lines.push(`**Why it matters.** ${finding.why}`);
    if (finding.samples.length > 0) {
      lines.push('');
      lines.push('Examples:');
      lines.push('');
      for (const sample of finding.samples) {
        lines.push(`- \`${sample}\``);
      }
    }
    lines.push('');
  }

  lines.push('---');
  lines.push('');
  lines.push('Checks that would need a live crawl, such as whether each URL returns');
  lines.push('200 or is canonical, are deliberately absent rather than guessed at.');
  lines.push('');

  return lines.join('\n');
}

export function validationReportToCsv(report: ValidationReport): string {
  const header = ['Severity', 'Finding', 'Affected URLs', 'Detail', 'Why it matters', 'Examples'];
  const rows = report.findings.map((finding) =>
    [
      finding.severity,
      finding.title,
      finding.count,
      finding.detail,
      finding.why,
      finding.samples.join(' | '),
    ]
      .map(csvCell)
      .join(',')
  );
  return [header.map(csvCell).join(','), ...rows].join('\n');
}

export function answerEngineReportToMarkdown(
  report: AnswerEngineReport,
  sourceLabel?: string
): string {
  const lines: string[] = [];

  lines.push('# Answer engine readiness');
  lines.push('');
  if (sourceLabel) lines.push(`**Source:** ${sourceLabel}  `);
  lines.push(`**Generated:** ${isoDate()}  `);
  lines.push(`**URLs analysed:** ${report.totalUrls.toLocaleString()}`);
  lines.push('');
  lines.push('> A sitemap lists URLs and metadata, not page content. These signals');
  lines.push('> describe the shape of the URL set. They cannot tell you whether a page');
  lines.push('> will be cited by an AI answer engine, and none of them is a model score.');
  lines.push('');

  lines.push('| Signal | Share | Count |');
  lines.push('| --- | --- | --- |');
  for (const signal of report.signals) {
    lines.push(
      `| ${signal.label} | ${signal.percentage}% | ${signal.count.toLocaleString()} of ${report.totalUrls.toLocaleString()} |`
    );
  }
  lines.push('');

  lines.push('## What each signal means');
  lines.push('');
  for (const signal of report.signals) {
    lines.push(`**${signal.label}.** ${signal.note}`);
    lines.push('');
  }

  if (report.staleUrls.length > 0) {
    lines.push(`## Not updated in ${report.freshnessMonths} months`);
    lines.push('');
    lines.push(`Showing the first ${Math.min(report.staleUrls.length, 25)}.`);
    lines.push('');
    for (const url of report.staleUrls.slice(0, 25)) {
      lines.push(`- \`${url}\``);
    }
    lines.push('');
  }

  return lines.join('\n');
}

export function answerEngineReportToCsv(report: AnswerEngineReport): string {
  const header = ['Signal', 'Count', 'Total URLs', 'Percentage', 'Note'];
  const rows = report.signals.map((signal) =>
    [signal.label, signal.count, report.totalUrls, signal.percentage, signal.note]
      .map(csvCell)
      .join(',')
  );
  return [header.map(csvCell).join(','), ...rows].join('\n');
}

/** Triggers a download of text content without leaving the page. */
export function downloadText(content: string, filename: string, mime: string): void {
  const blob = new Blob(['﻿', content], { type: `${mime};charset=utf-8;` });
  const link = document.createElement('a');

  if (link.download !== undefined) {
    const url = URL.createObjectURL(blob);
    link.setAttribute('href', url);
    link.setAttribute('download', filename);
    link.style.visibility = 'hidden';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }
}
