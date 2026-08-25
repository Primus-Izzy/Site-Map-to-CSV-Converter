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
import { ThemeToggle } from '@/components/ThemeToggle';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Card, CardContent } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { parseSitemap, fetchAndParseSitemap, fetchSitemapIndex } from '@/lib/sitemapParser';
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
  const [indexProgress, setIndexProgress] = React.useState({ completed: 0, total: 0 });

  const handleParseResult = async (result: ParseResult) => {
    setErrors(result.errors);

    if (result.isSitemapIndex && result.entries.length > 0) {
      setProcessingIndex(true);
      setIndexProgress({ completed: 0, total: result.entries.length });
      try {
        const indexResult = await fetchSitemapIndex(result, (completed, total) =>
          setIndexProgress({ completed, total })
        );
        setEntries(indexResult.entries);
        setTotalUrls(indexResult.totalUrls);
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

    try {
      const result = parseSitemap(content);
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

    try {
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
              <h1 className="text-4xl font-bold tracking-tight">
                Sitemap Tools Suite
              </h1>
            </div>
            <p className="text-lg text-muted-foreground max-w-3xl mx-auto">
              Complete toolkit for sitemap conversion, analysis, comparison, and management
            </p>
          </div>

          {/* Tabbed Interface */}
          <Tabs defaultValue="converter" className="w-full">
            <TabsList className="grid w-full grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 mb-8">
              <TabsTrigger value="converter">
                <FileText className="w-4 h-4 mr-2" aria-hidden="true" />
                Converter
              </TabsTrigger>
              <TabsTrigger value="analytics">
                <BarChart3 className="w-4 h-4 mr-2" aria-hidden="true" />
                Analytics
              </TabsTrigger>
              <TabsTrigger value="validate">
                <ShieldCheck className="w-4 h-4 mr-2" aria-hidden="true" />
                Validate
              </TabsTrigger>
              <TabsTrigger value="answer-engine">
                <Sparkles className="w-4 h-4 mr-2" aria-hidden="true" />
                AI Readiness
              </TabsTrigger>
              <TabsTrigger value="csv-to-sitemap">
                <Repeat className="w-4 h-4 mr-2" aria-hidden="true" />
                CSV to XML
              </TabsTrigger>
              <TabsTrigger value="compare">
                <GitCompare className="w-4 h-4 mr-2" aria-hidden="true" />
                Compare
              </TabsTrigger>
              <TabsTrigger value="merge">
                <Merge className="w-4 h-4 mr-2" aria-hidden="true" />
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
                          ? `Fetching referenced sitemaps (${indexProgress.completed} of ${indexProgress.total})...`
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
                  <div className="flex items-center justify-between">
                    <div>
                      <h2 className="text-2xl font-semibold">Results</h2>
                      <p className="text-muted-foreground">
                        Successfully parsed {totalUrls} URL{totalUrls !== 1 ? 's' : ''}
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

            {/* CSV to Sitemap Tab */}
            <TabsContent value="csv-to-sitemap">
              <CSVToSitemap />
            </TabsContent>

            {/* Compare Tab */}
            <TabsContent value="compare">
              <SitemapComparison />
            </TabsContent>

            {/* Merge Tab */}
            <TabsContent value="merge">
              <SitemapMerger />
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
              Supports standard sitemaps and sitemap index files. Maximum file size:{' '}
              {maxFileSizeMB}MB
            </p>
            <p>Uploaded files are parsed in your browser and never stored on the server.</p>
          </div>
        </div>
      </div>
    </main>
  );
}
