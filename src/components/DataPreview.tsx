'use client';

import * as React from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import type { SitemapEntry } from '@/types/sitemap';
import { formatDate } from '@/lib/utils';

interface DataPreviewProps {
  entries: SitemapEntry[];
  totalUrls: number;
}

export function DataPreview({ entries, totalUrls }: DataPreviewProps) {
  const [currentPage, setCurrentPage] = React.useState(1);
  const itemsPerPage = 20;

  const totalPages = Math.ceil(entries.length / itemsPerPage);
  const startIndex = (currentPage - 1) * itemsPerPage;
  const endIndex = startIndex + itemsPerPage;
  const currentEntries = entries.slice(startIndex, endIndex);

  if (entries.length === 0) {
    return null;
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Preview</CardTitle>
        <CardDescription>
          Showing {startIndex + 1}-{Math.min(endIndex, entries.length)} of {totalUrls} URLs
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
                {entries.some((e) => e.sitemapSource) && (
                  <th className="text-left p-2 font-medium">Source</th>
                )}
              </tr>
            </thead>
            <tbody>
              {currentEntries.map((entry, index) => (
                <tr key={startIndex + index} className="border-b hover:bg-muted/50">
                  <td className="p-2 text-muted-foreground">{startIndex + index + 1}</td>
                  <td className="p-2 max-w-md truncate">
                    <a
                      href={entry.loc}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-primary hover:underline"
                    >
                      {entry.loc}
                    </a>
                  </td>
                  <td className="p-2 whitespace-nowrap">{formatDate(entry.lastmod)}</td>
                  <td className="p-2">{entry.changefreq || 'N/A'}</td>
                  <td className="p-2">{entry.priority !== undefined ? entry.priority : 'N/A'}</td>
                  {entries.some((e) => e.sitemapSource) && (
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
              onClick={() => setCurrentPage(Math.max(1, currentPage - 1))}
              disabled={currentPage === 1}
              className="px-3 py-1 text-sm border rounded disabled:opacity-50 disabled:cursor-not-allowed hover:bg-muted"
            >
              Previous
            </button>
            <span className="text-sm">
              Page {currentPage} of {totalPages}
            </span>
            <button
              onClick={() => setCurrentPage(Math.min(totalPages, currentPage + 1))}
              disabled={currentPage === totalPages}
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
