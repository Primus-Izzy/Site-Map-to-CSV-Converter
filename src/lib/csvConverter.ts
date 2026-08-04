import Papa from 'papaparse';
import type { SitemapEntry } from '@/types/sitemap';

export interface CsvRow {
  URL: string;
  'Last Modified': string;
  'Change Frequency': string;
  Priority: string;
  'Sitemap Source': string;
}

/**
 * Prevents CSV injection. A cell that a spreadsheet reads as a formula can run
 * DDE or hyperlink payloads on open, so any leading formula trigger is neutered
 * with a single quote. Values are coerced first — sitemap content is untrusted
 * and does not always arrive as a string.
 */
function sanitizeForCSV(value: unknown): string {
  const text = String(value ?? '');

  // Leading whitespace still leaves the cell a formula in some spreadsheets.
  if (/^[\s]*[=+\-@\t\r|]/.test(text)) {
    return `'${text}`;
  }

  return text;
}

export function convertToCSV(entries: SitemapEntry[]): string {
  const csvData: CsvRow[] = entries.map((entry) => ({
    URL: sanitizeForCSV(entry.loc),
    'Last Modified': sanitizeForCSV(entry.lastmod || 'N/A'),
    'Change Frequency': sanitizeForCSV(entry.changefreq || 'N/A'),
    Priority: sanitizeForCSV(entry.priority !== undefined ? entry.priority.toString() : 'N/A'),
    'Sitemap Source': sanitizeForCSV(entry.sitemapSource || 'N/A'),
  }));

  const csv = Papa.unparse(csvData, {
    quotes: true,
    header: true,
  });

  return csv;
}

export function downloadCSV(csvContent: string, filename: string = 'sitemap.csv'): void {
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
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

export function generateFilename(prefix: string = 'sitemap'): string {
  const date = new Date();
  const timestamp = date.toISOString().replace(/[:.]/g, '-').slice(0, -5);
  return `${prefix}_${timestamp}.csv`;
}
