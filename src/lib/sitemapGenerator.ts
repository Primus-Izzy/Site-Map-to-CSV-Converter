import type { SitemapEntry, ChangeFrequency } from '@/types/sitemap';
import Papa from 'papaparse';

export interface CSVImportRow {
  URL: string;
  'Last Modified'?: string;
  'Change Frequency'?: string;
  Priority?: string;
}

export function parseCSVToSitemapEntries(csvContent: string): {
  entries: SitemapEntry[];
  errors: string[];
} {
  const errors: string[] = [];
  const entries: SitemapEntry[] = [];

  try {
    const result = Papa.parse<CSVImportRow>(csvContent, {
      header: true,
      skipEmptyLines: true,
    });

    // A single-column CSV always trips the delimiter-detection warning even
    // though it parsed fine. Only surface errors that actually cost the user data.
    const meaningfulErrors = result.errors.filter(
      (e) => e.type !== 'Delimiter' && e.code !== 'UndetectableDelimiter'
    );
    if (meaningfulErrors.length > 0) {
      errors.push(...new Set(meaningfulErrors.map((e) => e.message)));
    }

    if (result.data.length > 0 && !('URL' in (result.data[0] as object))) {
      errors.push('The CSV needs a "URL" column header.');
      return { entries, errors };
    }

    result.data.forEach((row, index) => {
      const url = row.URL?.trim();

      if (!url) {
        errors.push(`Row ${index + 1}: Missing URL`);
        return;
      }

      // `new URL` alone accepts javascript: and data: URLs, which must never
      // reach a generated sitemap.
      try {
        const parsed = new URL(url);
        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
          errors.push(`Row ${index + 1}: Only http and https URLs are allowed - ${url}`);
          return;
        }
      } catch {
        errors.push(`Row ${index + 1}: Invalid URL format - ${url}`);
        return;
      }

      const entry: SitemapEntry = {
        loc: url,
      };

      if (row['Last Modified'] && row['Last Modified'] !== 'N/A') {
        entry.lastmod = row['Last Modified'];
      }

      if (row['Change Frequency'] && row['Change Frequency'] !== 'N/A') {
        const freq = row['Change Frequency'].toLowerCase();
        if (isValidChangeFrequency(freq)) {
          entry.changefreq = freq as ChangeFrequency;
        }
      }

      if (row.Priority && row.Priority !== 'N/A') {
        const priority = parseFloat(row.Priority);
        if (!isNaN(priority) && priority >= 0 && priority <= 1) {
          entry.priority = priority;
        }
      }

      entries.push(entry);
    });
  } catch (error) {
    errors.push(`CSV parsing error: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }

  return { entries, errors };
}

function isValidChangeFrequency(freq: string): boolean {
  const validFrequencies = ['always', 'hourly', 'daily', 'weekly', 'monthly', 'yearly', 'never'];
  return validFrequencies.includes(freq);
}

export function generateSitemapXML(entries: SitemapEntry[]): string {
  const header = '<?xml version="1.0" encoding="UTF-8"?>\n';
  // Namespaces are declared only when used. Announcing image or xhtml on a
  // sitemap that carries neither is noise that some validators flag.
  const usesImages = entries.some((e) => e.images && e.images.length > 0);
  const usesAlternates = entries.some((e) => e.alternates && e.alternates.length > 0);

  let urlsetOpen = '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"';
  if (usesImages) {
    urlsetOpen += '\n        xmlns:image="http://www.google.com/schemas/sitemap-image/1.1"';
  }
  if (usesAlternates) {
    urlsetOpen += '\n        xmlns:xhtml="http://www.w3.org/1999/xhtml"';
  }
  urlsetOpen += '>\n';
  const urlsetClose = '</urlset>';

  const urls = entries.map((entry) => {
    let url = '  <url>\n';
    url += `    <loc>${escapeXml(entry.loc)}</loc>\n`;

    if (entry.lastmod) {
      url += `    <lastmod>${escapeXml(entry.lastmod)}</lastmod>\n`;
    }

    if (entry.changefreq) {
      url += `    <changefreq>${escapeXml(entry.changefreq)}</changefreq>\n`;
    }

    if (entry.priority !== undefined) {
      url += `    <priority>${entry.priority}</priority>\n`;
    }

    // Extended schemas survive a round trip rather than being dropped on export.
    for (const alternate of entry.alternates ?? []) {
      url += `    <xhtml:link rel="alternate" hreflang="${escapeXml(alternate.hreflang)}" href="${escapeXml(alternate.href)}"/>\n`;
    }

    for (const image of entry.images ?? []) {
      url += '    <image:image>\n';
      url += `      <image:loc>${escapeXml(image.loc)}</image:loc>\n`;
      if (image.title) url += `      <image:title>${escapeXml(image.title)}</image:title>\n`;
      if (image.caption) url += `      <image:caption>${escapeXml(image.caption)}</image:caption>\n`;
      url += '    </image:image>\n';
    }

    url += '  </url>';
    return url;
  }).join('\n');

  return header + urlsetOpen + urls + '\n' + urlsetClose;
}

export function downloadXML(xmlContent: string, filename: string = 'sitemap.xml'): void {
  const blob = new Blob([xmlContent], { type: 'application/xml;charset=utf-8;' });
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

function escapeXml(unsafe: unknown): string {
  return String(unsafe ?? '')
    // Control characters are illegal in XML 1.0 and make the output unparseable.
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function generateSitemapFilename(prefix: string = 'sitemap'): string {
  const date = new Date();
  const timestamp = date.toISOString().replace(/[:.]/g, '-').slice(0, -5);
  return `${prefix}_${timestamp}.xml`;
}
