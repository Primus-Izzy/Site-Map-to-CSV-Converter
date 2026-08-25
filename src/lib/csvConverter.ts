import Papa from 'papaparse';
import type { SitemapEntry } from '@/types/sitemap';

/**
 * Prevents CSV injection. A cell that a spreadsheet reads as a formula can run
 * DDE or hyperlink payloads on open, so any leading formula trigger is neutered
 * with a single quote. Values are coerced first, because sitemap content is
 * untrusted and does not always arrive as a string.
 */
function sanitizeForCSV(value: unknown): string {
  const text = String(value ?? '');

  // Leading whitespace still leaves the cell a formula in some spreadsheets.
  if (/^[\s]*[=+\-@\t\r|]/.test(text)) {
    return `'${text}`;
  }

  return text;
}

/** Multi-valued cells use a pipe, which does not occur in a valid URL. */
const JOIN = ' | ';

interface ExtendedColumns {
  images: boolean;
  alternates: boolean;
  video: boolean;
  news: boolean;
}

/**
 * Extended columns appear only when the sitemap actually uses that schema.
 * A plain sitemap keeps the original five columns, so existing workflows that
 * read this output by position do not break.
 */
function detectColumns(entries: SitemapEntry[]): ExtendedColumns {
  const columns: ExtendedColumns = {
    images: false,
    alternates: false,
    video: false,
    news: false,
  };
  for (const entry of entries) {
    if (entry.images?.length) columns.images = true;
    if (entry.alternates?.length) columns.alternates = true;
    if (entry.video) columns.video = true;
    if (entry.news) columns.news = true;
    if (columns.images && columns.alternates && columns.video && columns.news) break;
  }
  return columns;
}

export function convertToCSV(entries: SitemapEntry[]): string {
  const columns = detectColumns(entries);

  const csvData = entries.map((entry) => {
    const row: Record<string, string> = {
      URL: sanitizeForCSV(entry.loc),
      'Last Modified': sanitizeForCSV(entry.lastmod || 'N/A'),
      'Change Frequency': sanitizeForCSV(entry.changefreq || 'N/A'),
      Priority: sanitizeForCSV(entry.priority !== undefined ? entry.priority.toString() : 'N/A'),
      'Sitemap Source': sanitizeForCSV(entry.sitemapSource || 'N/A'),
    };

    if (columns.images) {
      row['Image Count'] = sanitizeForCSV(entry.images?.length ?? 0);
      row['Image URLs'] = sanitizeForCSV(entry.images?.map((i) => i.loc).join(JOIN) || '');
      row['Image Titles'] = sanitizeForCSV(
        entry.images?.map((i) => i.title ?? '').filter(Boolean).join(JOIN) || ''
      );
    }

    if (columns.alternates) {
      row['Hreflang'] = sanitizeForCSV(entry.alternates?.map((a) => a.hreflang).join(JOIN) || '');
      row['Alternate URLs'] = sanitizeForCSV(entry.alternates?.map((a) => a.href).join(JOIN) || '');
    }

    if (columns.video) {
      row['Video Title'] = sanitizeForCSV(entry.video?.title || '');
      row['Video Thumbnail'] = sanitizeForCSV(entry.video?.thumbnailLoc || '');
      row['Video Duration'] = sanitizeForCSV(entry.video?.duration ?? '');
    }

    if (columns.news) {
      row['News Title'] = sanitizeForCSV(entry.news?.title || '');
      row['News Publication'] = sanitizeForCSV(entry.news?.publicationName || '');
      row['News Date'] = sanitizeForCSV(entry.news?.publicationDate || '');
    }

    return row;
  });

  return Papa.unparse(csvData, { quotes: true, header: true });
}

export function downloadCSV(csvContent: string, filename: string = 'sitemap.csv'): void {
  // The BOM makes Excel read the file as UTF-8 rather than the local codepage,
  // which otherwise mangles any non-ASCII character in a URL or title.
  const blob = new Blob(['﻿', csvContent], { type: 'text/csv;charset=utf-8;' });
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
