'use client';

import * as React from 'react';
import { FileUpload } from '@/components/FileUpload';
import { URLInput } from '@/components/URLInput';
import { DataPreview } from '@/components/DataPreview';
import { ExportDropdown } from '@/components/ExportDropdown';
import { StatisticsDashboard } from '@/components/StatisticsDashboard';
import { CSVToSitemap } from '@/components/CSVToSitemap';
import { SitemapComparison } from '@/components/SitemapComparison';
import { SitemapMerger } from '@/components/SitemapMerger';
import { ValidationReport } from '@/components/ValidationReport';
import { AnswerEnginePanel } from '@/components/AnswerEnginePanel';
import { SitemapSplitter } from '@/components/SitemapSplitter';
import { RobotsCheck } from '@/components/RobotsCheck';
import { UrlNormalizerPanel } from '@/components/UrlNormalizerPanel';
import { HistoryPanel } from '@/components/HistoryPanel';
import { UrlStatusCheck } from '@/components/UrlStatusCheck';
import { ThemeToggle } from '@/components/ThemeToggle';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Card, CardContent } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { parseSitemapFile, fetchAndParseSitemap, fetchSitemapIndex } from '@/lib/sitemapParser';
import type { SitemapEntry, ParseResult } from '@/types/sitemap';
import {
  AlertCircle,
  FileText,
  BarChart3,
  Repeat,
  GitCompare,
  Merge,
  ShieldCheck,
  Sparkles,
  Scissors,
  FileSearch,
  Wand2,
  Clock,
  Activity,
  type LucideIcon,
} from 'lucide-react';

function EmptyTab({ Icon, message }: { Icon: LucideIcon; message: string }) {
  return (
    <Card>
      <CardContent className="py-12">
        <div className="text-center text-muted-foreground">
          <Icon className="w-16 h-16 mx-auto mb-4 opacity-40" aria-hidden="true" />
          <p className="text-lg">{message}</p>
        </div>
      </CardContent>
    </Card>
  );
}

const maxFileSizeMB = Math.round(
  parseInt(process.env.NEXT_PUBLIC_MAX_FILE_SIZE || '10485760', 10) / 1024 / 1024
);

export default function Home() {
  const [entries, setEntries] = React.useState<SitemapEntry[]>([]);
  const [totalUrls, setTotalUrls] = React.useState(0);
  const [errors, setErrors] = React.useState<string[]>([]);
  const [loading, setLoading] = React.useState(false);
  const [processingIndex, setProcessingIndex] = React.useState(false);
  const [indexProgress, setIndexProgress] = React.useState({
    completed: 0,
    total: 0,
    waitingSeconds: 0,
  });
  const [partial, setPartial] = React.useState<ParseResult['partial']>(undefined);
  const [sourceLabel, setSourceLabel] = React.useState('');

  // Compare, Merge and Split take uploads. Handing them what is already loaded
  // saves an export-and-reupload round trip, which was the only way to use a
  // sitemap fetched by URL.
  const loaded = React.useMemo(
    () => ({ entries, label: sourceLabel || 'Loaded sitemap' }),
    [entries, sourceLabel]
  );

  const handleParseResult = async (result: ParseResult) => {
    setErrors(result.errors);

    if (result.isSitemapIndex && result.entries.length > 0) {
      setProcessingIndex(true);
      setIndexProgress({ completed: 0, total: result.entries.length, waitingSeconds: 0 });
      try {
        const indexResult = await fetchSitemapIndex(
          result,
          (completed, total, waitingSeconds) =>
            setIndexProgress({ completed, total, waitingSeconds: waitingSeconds ?? 0 })
        );
        setEntries(indexResult.entries);
        setTotalUrls(indexResult.totalUrls);
        setPartial(indexResult.partial);
        setErrors((prev) => [...prev, ...indexResult.errors]);
      } catch (error) {
        setErrors((prev) => [
          ...prev,
          `Error processing sitemap index: ${error instanceof Error ? error.message : 'Unknown error'}`,
        ]);
      } finally {
        setProcessingIndex(false);
      }
    } else {
      setEntries(result.entries);
      setTotalUrls(result.totalUrls);
    }
  };

  const handleFileSelect = async (content: string, filename: string) => {
    setLoading(true);
    setEntries([]);
    setErrors([]);
    setTotalUrls(0);
    setPartial(undefined);

    try {
      setSourceLabel(filename);
      const result = parseSitemapFile(content, filename);
      await handleParseResult(result);
    } catch (error) {
      setErrors([`Error processing file: ${error instanceof Error ? error.message : 'Unknown error'}`]);
    } finally {
      setLoading(false);
    }
  };

  const handleFetchUrl = async (url: string) => {
    setLoading(true);
    setEntries([]);
    setErrors([]);
    setTotalUrls(0);
    setPartial(undefined);

    try {
      setSourceLabel(url);
      const result = await fetchAndParseSitemap(url);
      await handleParseResult(result);
    } catch (error) {
      setErrors([`Error fetching URL: ${error instanceof Error ? error.message : 'Unknown error'}`]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <main id="main" className="min-h-screen bg-gradient-to-b from-background to-muted/20">
      <div className="container max-w-7xl mx-auto px-4 py-12">
        <div className="space-y-8">
          {/* Header */}
          <div className="flex justify-end">
            <ThemeToggle />
          </div>
          <div className="text-center space-y-4">
            <div className="flex items-center justify-center gap-2">
              <FileText className="w-10 h-10 text-primary" aria-hidden="true" />
              <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
                Sitemap Tools Suite
              </h1>
            </div>
            <p className="text-lg text-muted-foreground max-w-3xl mx-auto">
              Complete toolkit for sitemap conversion, analysis, comparison, and management
            </p>
          </div>

          {/* Tabbed Interface */}
          <Tabs defaultValue="converter" className="w-full">
            {/* Twelve tabs cannot share one row at laptop widths: squeezed into
                twelve columns, the icons collapsed to nothing and the longer
                labels spilled into their neighbours. Six per row fits from 1024px. */}
            <TabsList className="mb-8 grid h-auto w-full grid-cols-2 gap-1 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
              <TabsTrigger value="converter">
                <FileText className="h-4 w-4" aria-hidden="true" />
                Converter
              </TabsTrigger>
              <TabsTrigger value="analytics">
                <BarChart3 className="h-4 w-4" aria-hidden="true" />
                Analytics
              </TabsTrigger>
              <TabsTrigger value="validate">
                <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                Validate
              </TabsTrigger>
              <TabsTrigger value="answer-engine">
                <Sparkles className="h-4 w-4" aria-hidden="true" />
                AI Readiness
              </TabsTrigger>
              <TabsTrigger value="status">
                <Activity className="h-4 w-4" aria-hidden="true" />
                Status
              </TabsTrigger>
              <TabsTrigger value="robots">
                <FileSearch className="h-4 w-4" aria-hidden="true" />
                robots.txt
              </TabsTrigger>
              <TabsTrigger value="clean">
                <Wand2 className="h-4 w-4" aria-hidden="true" />
                Clean
              </TabsTrigger>
              <TabsTrigger value="split">
                <Scissors className="h-4 w-4" aria-hidden="true" />
                Split
              </TabsTrigger>
              <TabsTrigger value="history">
                <Clock className="h-4 w-4" aria-hidden="true" />
                History
              </TabsTrigger>
              <TabsTrigger value="csv-to-sitemap">
                <Repeat className="h-4 w-4" aria-hidden="true" />
                CSV to XML
              </TabsTrigger>
              <TabsTrigger value="compare">
                <GitCompare className="h-4 w-4" aria-hidden="true" />
                Compare
              </TabsTrigger>
              <TabsTrigger value="merge">
                <Merge className="h-4 w-4" aria-hidden="true" />
                Merge
              </TabsTrigger>
            </TabsList>

            {/* Converter Tab */}
            <TabsContent value="converter" className="space-y-8">
              {/* Input Methods */}
              <div className="grid md:grid-cols-2 gap-6">
                <div>
                  <h2 className="text-lg font-semibold mb-3">Upload File</h2>
                  <FileUpload
                    onFileSelect={handleFileSelect}
                    disabled={loading || processingIndex}
                  />
                </div>
                <div>
                  <h2 className="text-lg font-semibold mb-3">Fetch from URL</h2>
                  <URLInput
                    onFetch={handleFetchUrl}
                    disabled={processingIndex}
                    loading={loading}
                  />
                </div>
              </div>

              {/* Loading State */}
              {(loading || processingIndex) && (
                <Card>
                  <CardContent className="py-8">
                    <div className="flex flex-col items-center justify-center space-y-4">
                      <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary"></div>
                      <p className="text-muted-foreground">
                        {processingIndex
                          ? indexProgress.waitingSeconds > 0
                            ? `Rate limit reached, waiting ${indexProgress.waitingSeconds}s before continuing (${indexProgress.completed} of ${indexProgress.total} done)...`
                            : `Fetching referenced sitemaps (${indexProgress.completed} of ${indexProgress.total})...`
                          : 'Processing sitemap...'}
                      </p>
                    </div>
                  </CardContent>
                </Card>
              )}

              {/* Errors */}
              {errors.length > 0 && !loading && (
                <Alert variant="destructive">
                  <AlertCircle className="h-4 w-4" />
                  <AlertTitle>Errors</AlertTitle>
                  <AlertDescription>
                    <ul className="list-disc list-inside space-y-1 mt-2">
                      {errors.map((error, index) => (
                        <li key={index}>{error}</li>
                      ))}
                    </ul>
                  </AlertDescription>
                </Alert>
              )}

              {/* Results */}
              {entries.length > 0 && !loading && !processingIndex && (
                <div className="space-y-6">
                  {partial && (
                    <Alert variant="destructive">
                      <AlertCircle className="h-4 w-4" />
                      <AlertTitle>This result is incomplete</AlertTitle>
                      <AlertDescription>
                        {partial.fetched} of {partial.total} referenced sitemaps were
                        retrieved
                        {partial.rateLimited
                          ? ', because the rate limit was reached. Wait a minute and load it again to get the rest.'
                          : '. The rest could not be fetched.'}{' '}
                        Every count and export below covers only what was retrieved.
                      </AlertDescription>
                    </Alert>
                  )}
                  <div className="flex items-center justify-between">
                    <div>
                      <h2 className="text-2xl font-semibold">Results</h2>
                      <p className="text-muted-foreground">
                        {partial
                          ? `Parsed ${totalUrls} URLs from ${partial.fetched} of ${partial.total} sitemaps`
                          : `Successfully parsed ${totalUrls} URL${totalUrls !== 1 ? 's' : ''}`}
                      </p>
                    </div>
                    <ExportDropdown entries={entries} />
                  </div>

                  <DataPreview entries={entries} totalUrls={totalUrls} />
                </div>
              )}

              {/* Empty State */}
              {entries.length === 0 && !loading && !processingIndex && errors.length === 0 && (
                <Card>
                  <CardContent className="py-12">
                    <div className="text-center text-muted-foreground">
                      <p className="text-lg">Upload a sitemap file or enter a URL to get started</p>
                    </div>
                  </CardContent>
                </Card>
              )}
            </TabsContent>

            {/* Analytics Tab */}
            <TabsContent value="analytics" className="space-y-8">
              {entries.length > 0 ? (
                <StatisticsDashboard entries={entries} />
              ) : (
                <EmptyTab
                  Icon={BarChart3}
                  message="Load a sitemap in the Converter tab to view analytics"
                />
              )}
            </TabsContent>

            {/* Validate Tab */}
            <TabsContent value="validate">
              {entries.length > 0 ? (
                <ValidationReport entries={entries} />
              ) : (
                <EmptyTab
                  Icon={ShieldCheck}
                  message="Load a sitemap in the Converter tab to validate it"
                />
              )}
            </TabsContent>

            {/* Answer Engine Tab */}
            <TabsContent value="answer-engine">
              {entries.length > 0 ? (
                <AnswerEnginePanel entries={entries} />
              ) : (
                <EmptyTab
                  Icon={Sparkles}
                  message="Load a sitemap in the Converter tab to see answer engine signals"
                />
              )}
            </TabsContent>

            {/* Status Tab */}
            <TabsContent value="status">
              {entries.length > 0 ? (
                <UrlStatusCheck entries={entries} />
              ) : (
                <EmptyTab
                  Icon={Activity}
                  message="Load a sitemap in the Converter tab to check its URLs respond"
                />
              )}
            </TabsContent>

            {/* robots.txt Tab */}
            <TabsContent value="robots">
              {entries.length > 0 ? (
                <RobotsCheck entries={entries} />
              ) : (
                <EmptyTab
                  Icon={FileSearch}
                  message="Load a sitemap in the Converter tab to check it against robots.txt"
                />
              )}
            </TabsContent>

            {/* Clean Tab */}
            <TabsContent value="clean">
              {entries.length > 0 ? (
                <UrlNormalizerPanel
                  entries={entries}
                  onApply={(cleaned) => {
                    setEntries(cleaned);
                    setTotalUrls(cleaned.length);
                    setSourceLabel((prev) => `${prev || 'sitemap'} (cleaned)`);
                  }}
                />
              ) : (
                <EmptyTab
                  Icon={Wand2}
                  message="Load a sitemap in the Converter tab to clean up its URLs"
                />
              )}
            </TabsContent>

            {/* Split Tab */}
            <TabsContent value="split">
              {entries.length > 0 ? (
                <SitemapSplitter entries={entries} />
              ) : (
                <EmptyTab
                  Icon={Scissors}
                  message="Load a sitemap in the Converter tab to split it into parts"
                />
              )}
            </TabsContent>

            {/* History Tab */}
            <TabsContent value="history">
              <HistoryPanel
                entries={entries}
                totalUrls={totalUrls}
                label={sourceLabel}
                onRestore={(restored, restoredLabel) => {
                  setEntries(restored);
                  setTotalUrls(restored.length);
                  setSourceLabel(restoredLabel);
                  setErrors([]);
                  setPartial(undefined);
                }}
              />
            </TabsContent>

            {/* CSV to Sitemap Tab */}
            <TabsContent value="csv-to-sitemap">
              <CSVToSitemap />
            </TabsContent>

            {/* Compare Tab */}
            <TabsContent value="compare">
              <SitemapComparison loaded={loaded} />
            </TabsContent>

            {/* Merge Tab */}
            <TabsContent value="merge">
              <SitemapMerger loaded={loaded} />
            </TabsContent>
          </Tabs>

          {/* Screen readers get no visual cue that parsing finished. */}
          <p aria-live="polite" className="sr-only">
            {loading || processingIndex
              ? 'Processing sitemap'
              : entries.length > 0
                ? `Parsed ${totalUrls} URLs`
                : ''}
          </p>

          {/* Footer */}
          <div className="text-center text-sm text-muted-foreground pt-8 border-t space-y-1">
            <p>
              Reads XML sitemaps, sitemap indexes, gzipped sitemaps and plain-text URL lists.
              Maximum upload size: {maxFileSizeMB}MB
            </p>
            <p>Uploaded files are parsed in your browser and never stored on the server.</p>
          </div>
        </div>
      </div>
    </main>
  );
}
