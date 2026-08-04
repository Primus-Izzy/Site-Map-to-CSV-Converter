'use client';

import * as React from 'react';
import { Merge, Upload, X, Download } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { parseSitemap } from '@/lib/sitemapParser';
import { mergeSitemaps } from '@/lib/sitemapMerger';
import { generateSitemapXML, downloadXML } from '@/lib/sitemapGenerator';
import type { SitemapEntry } from '@/types/sitemap';

interface SitemapFile {
  name: string;
  entries: SitemapEntry[];
}

export function SitemapMerger() {
  const [sitemaps, setSitemaps] = React.useState<SitemapFile[]>([]);
  const [mergeResult, setMergeResult] = React.useState<any>(null);
  const [removeDuplicates, setRemoveDuplicates] = React.useState(true);
  const [sortByPriority, setSortByPriority] = React.useState(false);
  const fileInputRef = React.useRef<HTMLInputElement>(null);

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files) return;

    Array.from(files).forEach((file) => {
      const reader = new FileReader();
      reader.onload = (event) => {
        const content = event.target?.result as string;
        const result = parseSitemap(content);

        setSitemaps((prev) => [
          ...prev,
          {
            name: file.name,
            entries: result.entries,
          },
        ]);
      };
      reader.readAsText(file);
    });

    // Reset input
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleRemoveSitemap = (index: number) => {
    setSitemaps((prev) => prev.filter((_, i) => i !== index));
    setMergeResult(null);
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
    setMergeResult(result);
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
          <input
            ref={fileInputRef}
            type="file"
            accept=".xml"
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
                    variant="ghost"
                    size="sm"
                  >
                    <X className="w-4 h-4" />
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
