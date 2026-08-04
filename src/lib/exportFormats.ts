import type { SitemapEntry } from '@/types/sitemap';

export function convertToJSON(entries: SitemapEntry[]): string {
  return JSON.stringify(entries, null, 2);
}

export function downloadJSON(jsonContent: string, filename: string = 'sitemap.json'): void {
  const blob = new Blob([jsonContent], { type: 'application/json;charset=utf-8;' });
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

export function convertToExcel(entries: SitemapEntry[]): string {
  // Generate HTML table that Excel can open
  let html = '<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel">';
  html += '<head><!--[if gte mso 9]><xml><x:ExcelWorkbook><x:ExcelWorksheets><x:ExcelWorksheet>';
  html += '<x:Name>Sitemap Data</x:Name>';
  html += '<x:WorksheetOptions><x:DisplayGridlines/></x:WorksheetOptions></x:ExcelWorksheet>';
  html += '</x:ExcelWorksheets></x:ExcelWorkbook></xml><![endif]--></head><body>';
  html += '<table border="1">';

  // Header
  html += '<tr>';
  html += '<th>URL</th>';
  html += '<th>Last Modified</th>';
  html += '<th>Change Frequency</th>';
  html += '<th>Priority</th>';
  html += '<th>Sitemap Source</th>';
  html += '</tr>';

  // Data rows. Every cell is escaped: sitemap content is attacker-controlled and
  // the output is opened by Excel, which will honour markup it finds here.
  entries.forEach((entry) => {
    html += '<tr>';
    html += `<td>${escapeHtml(entry.loc)}</td>`;
    html += `<td>${escapeHtml(entry.lastmod || 'N/A')}</td>`;
    html += `<td>${escapeHtml(entry.changefreq || 'N/A')}</td>`;
    html += `<td>${escapeHtml(entry.priority !== undefined ? entry.priority : 'N/A')}</td>`;
    html += `<td>${escapeHtml(entry.sitemapSource || 'N/A')}</td>`;
    html += '</tr>';
  });

  html += '</table></body></html>';

  return html;
}

export function downloadExcel(htmlContent: string, filename: string = 'sitemap.xls'): void {
  const blob = new Blob([htmlContent], { type: 'application/vnd.ms-excel' });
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

function escapeHtml(unsafe: unknown): string {
  return String(unsafe ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

export function generateFilename(prefix: string, extension: string): string {
  const date = new Date();
  const timestamp = date.toISOString().replace(/[:.]/g, '-').slice(0, -5);
  return `${prefix}_${timestamp}.${extension}`;
}
