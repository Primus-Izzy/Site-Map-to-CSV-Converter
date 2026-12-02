'use client';

import * as React from 'react';
import { GitCompare, Upload, Download } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { parseSitemapFile } from '@/lib/sitemapParser';
import { readSitemapFile, SITEMAP_FILE_ACCEPT } from '@/lib/fileReading';
import { compareSitemaps, generateComparisonReport, type ComparisonResult } from '@/lib/sitemapComparer';
import type { SitemapEntry } from '@/types/sitemap';

interface SitemapComparisonProps {
  /** The sitemap already loaded in the Converter tab, if any. */
  loaded?: { entries: SitemapEntry[]; label: string };
}

export function SitemapComparison({ loaded }: SitemapComparisonProps = {}) {
  const [oldSitemap, setOldSitemap] = React.useState<SitemapEntry[]>([]);
  const [newSitemap, setNewSitemap] = React.useState<SitemapEntry[]>([]);
  const [oldFileName, setOldFileName] = React.useState<string>('');
  const [newFileName, setNewFileName] = React.useState<string>('');
  const [comparisonResult, setComparisonResult] =
    React.useState<ComparisonResult | null>(null);
  const [fileErrors, setFileErrors] = React.useState<string[]>([]);
  // Messages about a file that loaded anyway, such as skipped lines. They are
  // not the same as a file that could not be used, and were labelled as one.
  const [fileWarnings, setFileWarnings] = React.useState<string[]>([]);

  const oldFileRef = React.useRef<HTMLInputElement>(null);
  const newFileRef = React.useRef<HTMLInputElement>(null);

  const handleFileUpload = (
    file: File,
    setEntries: (entries: SitemapEntry[]) => void,
    setName: (name: string) => void
  ) => {
    setName(file.name);
    // Swapping a file used to leave the previous comparison on screen, so the
    // counts described one pair of sitemaps while the filenames above described
    // another, and the report download wrote the stale pair.
    setComparisonResult(null);
    setFileErrors([]);
    setFileWarnings([]);

    readSitemapFile(file).then((content) => {
      // A .txt URL list is a sitemap too; parseSitemap alone rejected it.
      const result = parseSitemapFile(content, file.name);

      if (result.isSitemapIndex) {
        setEntries([]);
        setFileErrors([
          `${file.name} is a sitemap index, not a sitemap. Load it in the Converter tab first, which follows the index, then export the result and compare that.`,
        ]);
        return;
      }

      // Parse errors were being discarded, so an HTML page or a malformed file
      // looked identical to an empty one.
      if (result.errors.length > 0) {
        const messages = result.errors.map((message) => `${file.name}: ${message}`);
        if (result.entries.length > 0) setFileWarnings(messages);
        else setFileErrors(messages);
      }
      setEntries(result.entries);
    }, (error: unknown) => {
      setEntries([]);
      setFileErrors([
        `Could not read ${file.name}: ${error instanceof Error ? error.message : 'try selecting it again.'}`,
      ]);
    });
  };

  const handleCompare = () => {
    const result = compareSitemaps(oldSitemap, newSitemap);
    setComparisonResult(result);
  };

  const handleDownloadReport = () => {
    if (!comparisonResult) return;

    const report = generateComparisonReport(comparisonResult);
    const blob = new Blob([report], { type: 'text/markdown' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'sitemap_comparison_report.md';
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <GitCompare className="w-5 h-5" />
          Sitemap Comparison
        </CardTitle>
        <CardDescription>
          Compare two sitemaps to find differences
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        <div className="grid md:grid-cols-2 gap-4">
          {/* Old Sitemap */}
          <div className="space-y-2">
            <label className="text-sm font-medium">Old Sitemap</label>
            <div className="border-2 border-dashed rounded-lg p-4 text-center">
              {oldSitemap.length > 0 ? (
                <>
                  <p className="text-sm font-medium">{oldFileName}</p>
                  <p className="text-xs text-muted-foreground">
                    {oldSitemap.length} URLs
                  </p>
                </>
              ) : (
                <p className="text-sm text-muted-foreground">No file selected</p>
              )}
            </div>
            <Button
              onClick={() => oldFileRef.current?.click()}
              variant="outline"
              size="sm"
              className="w-full"
            >
              <Upload className="w-4 h-4 mr-2" aria-hidden="true" />
              Upload Old Sitemap
            </Button>
            {loaded && loaded.entries.length > 0 && (
              <Button
                onClick={() => {
                  setOldSitemap(loaded.entries);
                  setOldFileName(loaded.label);
                  setComparisonResult(null);
                  setFileErrors([]);
                  setFileWarnings([]);
                }}
                variant="ghost"
                size="sm"
                className="w-full"
              >
                Use the loaded sitemap ({loaded.entries.length.toLocaleString()} URLs)
              </Button>
            )}
            <input
              ref={oldFileRef}
              type="file"
              accept={SITEMAP_FILE_ACCEPT}
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) handleFileUpload(file, setOldSitemap, setOldFileName);
                // Clear it so choosing the same file again still fires a change.
                e.target.value = '';
              }}
              className="hidden"
            />
          </div>

          {/* New Sitemap */}
          <div className="space-y-2">
            <label className="text-sm font-medium">New Sitemap</label>
            <div className="border-2 border-dashed rounded-lg p-4 text-center">
              {newSitemap.length > 0 ? (
                <>
                  <p className="text-sm font-medium">{newFileName}</p>
                  <p className="text-xs text-muted-foreground">
                    {newSitemap.length} URLs
                  </p>
                </>
              ) : (
                <p className="text-sm text-muted-foreground">No file selected</p>
              )}
            </div>
            <Button
              onClick={() => newFileRef.current?.click()}
              variant="outline"
              size="sm"
              className="w-full"
            >
              <Upload className="w-4 h-4 mr-2" aria-hidden="true" />
              Upload New Sitemap
            </Button>
            {loaded && loaded.entries.length > 0 && (
              <Button
                onClick={() => {
                  setNewSitemap(loaded.entries);
                  setNewFileName(loaded.label);
                  setComparisonResult(null);
                  setFileErrors([]);
                  setFileWarnings([]);
                }}
                variant="ghost"
                size="sm"
                className="w-full"
              >
                Use the loaded sitemap ({loaded.entries.length.toLocaleString()} URLs)
              </Button>
            )}
            <input
              ref={newFileRef}
              type="file"
              accept={SITEMAP_FILE_ACCEPT}
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) handleFileUpload(file, setNewSitemap, setNewFileName);
                e.target.value = '';
              }}
              className="hidden"
            />
          </div>
        </div>

        <Button
          onClick={handleCompare}
          disabled={oldSitemap.length === 0 || newSitemap.length === 0}
          className="w-full"
          size="lg"
        >
          Compare Sitemaps
        </Button>

        {(oldSitemap.length === 0 || newSitemap.length === 0) && fileErrors.length === 0 && (
          <p className="text-sm text-muted-foreground text-center">
            Load a sitemap on both sides to compare them.
          </p>
        )}

        {fileErrors.length > 0 && (
          <div
            role="alert"
            className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm"
          >
            <p className="font-medium text-destructive">That file could not be used</p>
            <ul className="mt-1 list-inside list-disc space-y-1 text-muted-foreground">
              {fileErrors.map((message, index) => (
                <li key={index}>{message}</li>
              ))}
            </ul>
          </div>
        )}

        {fileWarnings.length > 0 && (
          <div
            role="status"
            className="rounded-lg border border-warning/30 bg-warning/5 p-3 text-sm"
          >
            <p className="font-medium text-warning">Loaded, with notes</p>
            <ul className="mt-1 list-inside list-disc space-y-1 text-muted-foreground">
              {fileWarnings.map((message, index) => (
                <li key={index}>{message}</li>
              ))}
            </ul>
          </div>
        )}

        {comparisonResult && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <div className="text-center p-4 bg-green-50 dark:bg-green-950 rounded-lg">
                <div className="text-2xl font-bold text-green-700 dark:text-green-300">
                  {comparisonResult.summary.added}
                </div>
                <div className="text-sm text-green-600 dark:text-green-400">Added</div>
              </div>
              <div className="text-center p-4 bg-red-50 dark:bg-red-950 rounded-lg">
                <div className="text-2xl font-bold text-red-700 dark:text-red-300">
                  {comparisonResult.summary.removed}
                </div>
                <div className="text-sm text-red-600 dark:text-red-400">Removed</div>
              </div>
              <div className="text-center p-4 bg-yellow-50 dark:bg-yellow-950 rounded-lg">
                <div className="text-2xl font-bold text-yellow-700 dark:text-yellow-300">
                  {comparisonResult.summary.modified}
                </div>
                <div className="text-sm text-yellow-600 dark:text-yellow-400">Modified</div>
              </div>
              <div className="text-center p-4 bg-blue-50 dark:bg-blue-950 rounded-lg">
                <div className="text-2xl font-bold text-blue-700 dark:text-blue-300">
                  {comparisonResult.summary.unchanged}
                </div>
                <div className="text-sm text-blue-600 dark:text-blue-400">Unchanged</div>
              </div>
            </div>

            <Button
              onClick={handleDownloadReport}
              variant="outline"
              className="w-full"
            >
              <Download className="w-4 h-4 mr-2" />
              Download Comparison Report
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
