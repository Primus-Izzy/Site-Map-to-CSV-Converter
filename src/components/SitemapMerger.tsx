'use client';

import * as React from 'react';
import { Merge, Upload, X, Download } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { parseSitemapFile } from '@/lib/sitemapParser';
import { readSitemapFile, SITEMAP_FILE_ACCEPT } from '@/lib/fileReading';
import { mergeSitemaps, type MergeResult } from '@/lib/sitemapMerger';
import { generateSitemapXML, downloadXML } from '@/lib/sitemapGenerator';
import type { SitemapEntry } from '@/types/sitemap';

interface SitemapFile {
  name: string;
  entries: SitemapEntry[];
}

interface SitemapMergerProps {
  /** The sitemap already loaded in the Converter tab, if any. */
  loaded?: { entries: SitemapEntry[]; label: string };
}

export function SitemapMerger({ loaded }: SitemapMergerProps = {}) {
  const [sitemaps, setSitemaps] = React.useState<SitemapFile[]>([]);
  const [merged, setMerged] = React.useState<{
    result: MergeResult;
    sitemaps: SitemapFile[];
    removeDuplicates: boolean;
    sortByPriority: boolean;
  } | null>(null);
  const [fileErrors, setFileErrors] = React.useState<string[]>([]);
  // Messages about files that were added anyway, such as skipped lines.
  const [fileWarnings, setFileWarnings] = React.useState<string[]>([]);
  const [removeDuplicates, setRemoveDuplicates] = React.useState(true);
  const [sortByPriority, setSortByPriority] = React.useState(false);
  const fileInputRef = React.useRef<HTMLInputElement>(null);

  // A merge is only valid for the exact inputs it was computed from. Without
  // this, adding a file after merging left the counts describing the previous
  // set while Download wrote a sitemap missing the new file.
  const mergeResult =
    merged &&
    merged.sitemaps === sitemaps &&
    merged.removeDuplicates === removeDuplicates &&
    merged.sortByPriority === sortByPriority
      ? merged.result
      : null;

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files) return;

    setFileErrors([]);
    setFileWarnings([]);

    Array.from(files).forEach((file) => {
      readSitemapFile(file).then((content) => {
        // A .txt URL list is a sitemap too; parseSitemap alone rejected it.
        const result = parseSitemapFile(content, file.name);

        if (result.isSitemapIndex) {
          setFileErrors((prev) => [
            ...prev,
            `${file.name} is a sitemap index, not a sitemap. Load it in the Converter tab first, then export and merge that.`,
          ]);
          return;
        }

        if (result.entries.length === 0) {
          setFileErrors((prev) => [
            ...prev,
            `${file.name}: ${result.errors[0] ?? 'no URLs found in this file.'}`,
          ]);
          return;
        }

        if (result.errors.length > 0) {
          setFileWarnings((prev) => [...prev, `${file.name}: ${result.errors.join('; ')}`]);
        }

        setSitemaps((prev) => [
          ...prev,
          {
            name: file.name,
            entries: result.entries,
          },
        ]);
      }, (error: unknown) => {
        setFileErrors((prev) => [
          ...prev,
          `Could not read ${file.name}: ${error instanceof Error ? error.message : 'try selecting it again.'}`,
        ]);
      });
    });

    // Reset input
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleRemoveSitemap = (index: number) => {
    setSitemaps((prev) => prev.filter((_, i) => i !== index));
  };

  const handleMerge = () => {
    const result = mergeSitemaps(
      sitemaps.map((s) => ({ entries: s.entries, source: s.name })),
      {
        removeDuplicates,
        preferNewer: true,
        sortByPriority,
      }
    );
    setMerged({ result, sitemaps, removeDuplicates, sortByPriority });
  };

  const handleDownload = () => {
    if (!mergeResult) return;

    const xml = generateSitemapXML(mergeResult.entries);
    downloadXML(xml, 'merged_sitemap.xml');
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Merge className="w-5 h-5" />
          Sitemap Merger
        </CardTitle>
        <CardDescription>
          Combine multiple sitemaps into one
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        {/* Upload Section */}
        <div>
          <Button
            onClick={() => fileInputRef.current?.click()}
            variant="outline"
            className="w-full"
          >
            <Upload className="w-4 h-4 mr-2" />
            Add Sitemap Files
          </Button>
          {loaded && loaded.entries.length > 0 && (
            <Button
              variant="ghost"
              className="w-full"
              onClick={() => {
                setSitemaps((prev) =>
                  prev.some((entry) => entry.name === loaded.label)
                    ? prev
                    : [...prev, { name: loaded.label, entries: loaded.entries }]
                );
                setFileErrors([]);
                setFileWarnings([]);
              }}
            >
              Add the loaded sitemap ({loaded.entries.length.toLocaleString()} URLs)
            </Button>
          )}
          <input
            ref={fileInputRef}
            type="file"
            accept={SITEMAP_FILE_ACCEPT}
            multiple
            onChange={handleFileUpload}
            className="hidden"
          />
        </div>

        {/* Uploaded Files List */}
        {sitemaps.length > 0 && (
          <div className="space-y-2">
            <label className="text-sm font-medium">
              Uploaded Sitemaps ({sitemaps.length})
            </label>
            <div className="space-y-2">
              {sitemaps.map((sitemap, index) => (
                <div
                  key={index}
                  className="flex items-center justify-between p-3 border rounded-lg"
                >
                  <div>
                    <p className="text-sm font-medium">{sitemap.name}</p>
                    <p className="text-xs text-muted-foreground">
                      {sitemap.entries.length} URLs
                    </p>
                  </div>
                  <Button
                    onClick={() => handleRemoveSitemap(index)}
                    aria-label={`Remove ${sitemap.name}`}
                    variant="ghost"
                    size="sm"
                  >
                    <X className="w-4 h-4" aria-hidden="true" />
                  </Button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Merge Options */}
        {sitemaps.length > 0 && (
          <div className="space-y-3">
            <label className="text-sm font-medium">Merge Options</label>
            <div className="space-y-2">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={removeDuplicates}
                  onChange={(e) => setRemoveDuplicates(e.target.checked)}
                  className="rounded"
                />
                <span className="text-sm">Remove duplicate URLs</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={sortByPriority}
                  onChange={(e) => setSortByPriority(e.target.checked)}
                  className="rounded"
                />
                <span className="text-sm">Sort by priority (highest first)</span>
              </label>
            </div>
          </div>
        )}

        {/* Merge Button */}
        <Button
          onClick={handleMerge}
          disabled={sitemaps.length < 2}
          className="w-full"
          size="lg"
        >
          Merge Sitemaps
        </Button>

        {sitemaps.length < 2 && fileErrors.length === 0 && (
          <p className="text-sm text-muted-foreground text-center">
            Add at least two sitemaps to merge them.
          </p>
        )}

        {fileErrors.length > 0 && (
          <div
            role="alert"
            className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm"
          >
            <p className="font-medium text-destructive">Some files could not be used</p>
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
            <p className="font-medium text-warning">Added, with notes</p>
            <ul className="mt-1 list-inside list-disc space-y-1 text-muted-foreground">
              {fileWarnings.map((message, index) => (
                <li key={index}>{message}</li>
              ))}
            </ul>
          </div>
        )}

        {/* Results */}
        {mergeResult && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div className="p-4 bg-muted rounded-lg">
                <div className="text-2xl font-bold">{mergeResult.totalInputUrls}</div>
                <div className="text-sm text-muted-foreground">Total Input URLs</div>
              </div>
              <div className="p-4 bg-primary/10 rounded-lg">
                <div className="text-2xl font-bold text-primary">
                  {mergeResult.uniqueUrls}
                </div>
                <div className="text-sm text-muted-foreground">Unique URLs</div>
              </div>
            </div>

            {mergeResult.duplicatesRemoved > 0 && (
              <div className="p-3 bg-yellow-50 dark:bg-yellow-950 border border-yellow-200 dark:border-yellow-800 rounded-lg">
                <p className="text-sm text-yellow-800 dark:text-yellow-200">
                  {mergeResult.duplicatesRemoved} duplicate URL
                  {mergeResult.duplicatesRemoved !== 1 ? 's' : ''} removed
                </p>
              </div>
            )}

            <Button onClick={handleDownload} variant="outline" className="w-full">
              <Download className="w-4 h-4 mr-2" />
              Download Merged Sitemap
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
