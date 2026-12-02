'use client';

import * as React from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import type { SitemapEntry } from '@/types/sitemap';
import { formatDate, isValidUrl } from '@/lib/utils';

interface DataPreviewProps {
  entries: SitemapEntry[];
  totalUrls: number;
}

export function DataPreview({ entries, totalUrls }: DataPreviewProps) {
  // The page belongs to the entry list it was chosen for. Loading a different
  // sitemap while deep in the pages would otherwise leave the reader on a page
  // number the new data does not reach, so a new list starts back at page 1.
  const [pageState, setPageState] = React.useState({ entries, page: 1 });
  const currentPage = pageState.entries === entries ? pageState.page : 1;
  const setCurrentPage = (page: number) => setPageState({ entries, page });
  const itemsPerPage = 20;

  const totalPages = Math.max(1, Math.ceil(entries.length / itemsPerPage));
  const safePage = Math.min(currentPage, totalPages);
  const startIndex = (safePage - 1) * itemsPerPage;
  const endIndex = startIndex + itemsPerPage;
  const currentEntries = React.useMemo(
    () => entries.slice(startIndex, endIndex),
    [entries, startIndex, endIndex]
  );

  // These were previously recomputed inside the header and again for every row,
  // which is a full scan of the entry list 21 times per render.
  const columns = React.useMemo(() => {
    let source = false;
    let images = false;
    let alternates = false;
    for (const entry of entries) {
      if (entry.sitemapSource) source = true;
      if (entry.images?.length) images = true;
      if (entry.alternates?.length) alternates = true;
      if (source && images && alternates) break;
    }
    return { source, images, alternates };
  }, [entries]);

  if (entries.length === 0) {
    return null;
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Preview</CardTitle>
        <CardDescription>
          Showing {startIndex + 1}–{Math.min(endIndex, entries.length)} of {totalUrls} URLs
        </CardDescription>
      </CardHeader>
      <CardContent>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b">
                <th className="text-left p-2 font-medium">#</th>
                <th className="text-left p-2 font-medium">URL</th>
                <th className="text-left p-2 font-medium">Last Modified</th>
                <th className="text-left p-2 font-medium">Change Freq</th>
                <th className="text-left p-2 font-medium">Priority</th>
                {columns.images && <th className="text-left p-2 font-medium">Images</th>}
                {columns.alternates && <th className="text-left p-2 font-medium">Languages</th>}
                {columns.source && <th className="text-left p-2 font-medium">Source</th>}
              </tr>
            </thead>
            <tbody>
              {currentEntries.map((entry, index) => (
                <tr key={startIndex + index} className="border-b hover:bg-muted/50">
                  <td className="p-2 tabular text-muted-foreground">{startIndex + index + 1}</td>
                  <td className="p-2 max-w-md truncate">
                    {/* Sitemap content is untrusted. Only http(s) URLs become
                        links: a javascript: URL would run in this page, and a
                        relative one would navigate within the app. */}
                    {isValidUrl(entry.loc) ? (
                      <a
                        href={entry.loc}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-primary hover:underline"
                      >
                        {entry.loc}
                      </a>
                    ) : (
                      <span className="text-muted-foreground">{entry.loc}</span>
                    )}
                  </td>
                  <td className="p-2 whitespace-nowrap tabular">{formatDate(entry.lastmod)}</td>
                  <td className="p-2">{entry.changefreq || 'N/A'}</td>
                  <td className="p-2 tabular">{entry.priority !== undefined ? entry.priority : 'N/A'}</td>
                  {columns.images && (
                    <td
                      className="p-2 tabular text-xs"
                      title={entry.images?.map((img) => img.loc).join(', ')}
                    >
                      {entry.images?.length ?? 0}
                    </td>
                  )}
                  {columns.alternates && (
                    <td className="p-2 max-w-[10rem] truncate text-xs text-muted-foreground">
                      {entry.alternates?.map((a) => a.hreflang).join(', ') || 'None'}
                    </td>
                  )}
                  {columns.source && (
                    <td className="p-2 max-w-xs truncate text-xs text-muted-foreground">
                      {entry.sitemapSource || 'N/A'}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {totalPages > 1 && (
          <div className="flex items-center justify-center gap-2 mt-4">
            <button
              onClick={() => setCurrentPage(Math.max(1, safePage - 1))}
              disabled={safePage === 1}
              className="px-3 py-1 text-sm border rounded disabled:opacity-50 disabled:cursor-not-allowed hover:bg-muted"
            >
              Previous
            </button>
            <span className="text-sm">
              Page {safePage} of {totalPages}
            </span>
            <button
              onClick={() => setCurrentPage(Math.min(totalPages, safePage + 1))}
              disabled={safePage === totalPages}
              className="px-3 py-1 text-sm border rounded disabled:opacity-50 disabled:cursor-not-allowed hover:bg-muted"
            >
              Next
            </button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
