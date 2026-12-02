'use client';

import * as React from 'react';
import { Activity, Download, Loader2, StopCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { downloadCSV, generateFilename } from '@/lib/csvConverter';
import { cn } from '@/lib/utils';
import type { SitemapEntry } from '@/types/sitemap';

interface UrlStatusCheckProps {
  entries: SitemapEntry[];
  basePath?: string;
}

interface CheckResult {
  url: string;
  status: number | null;
  ok: boolean;
  redirectedTo?: string;
  redirectCount: number;
  elapsedMs: number;
  error?: string;
}

// Kept in step with URL_CHECK_MAX_URLS on the server, which enforces it.
const MAX_PER_RUN = 50;

const API = `${(process.env.NEXT_PUBLIC_BASE_PATH || '').replace(/\/$/, '')}/api/check-urls`;

function statusTone(result: CheckResult): string {
  if (result.error) return 'text-muted-foreground';
  if (result.ok) return 'text-success';
  if (result.status && result.status >= 300 && result.status < 400) return 'text-warning';
  return 'text-destructive';
}

export function UrlStatusCheck({ entries }: UrlStatusCheckProps) {
  // Results belong to the sitemap they were checked from. Keying them by the
  // entry list means a new sitemap shows a clean slate, and a late result from
  // an earlier run can never land in the new one's table.
  const [run, setRun] = React.useState<{
    entries: SitemapEntry[];
    results: CheckResult[];
    error: string;
  }>({ entries, results: [], error: '' });
  const current = run.entries === entries ? run : { entries, results: [], error: '' };
  const results = current.results;
  const error = current.error;
  const [running, setRunning] = React.useState(false);
  const abortRef = React.useRef<AbortController | null>(null);

  // Leaving the tab, or loading another sitemap, stops a run in progress.
  React.useEffect(() => () => abortRef.current?.abort(), [entries]);

  // Only same-host URLs can go in one request, so the sample follows the host
  // of the first parseable entry, which is what the server also requires.
  const sample = React.useMemo(() => {
    let host: string | null = null;
    const picked: string[] = [];
    const seen = new Set<string>();
    for (const entry of entries) {
      // A URL listed twice is checked once.
      if (seen.has(entry.loc)) continue;
      seen.add(entry.loc);
      let parsed: URL;
      try {
        parsed = new URL(entry.loc);
      } catch {
        continue;
      }
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') continue;
      const entryHost = parsed.hostname.toLowerCase();
      if (host === null) host = entryHost;
      else if (entryHost !== host) continue;

      picked.push(entry.loc);
      if (picked.length >= MAX_PER_RUN) break;
    }
    return { urls: picked, host };
  }, [entries]);

  const startCheck = async () => {
    const checkedEntries = entries;
    const setResults = (update: (prev: CheckResult[]) => CheckResult[]) =>
      setRun((prev) =>
        prev.entries === checkedEntries ? { ...prev, results: update(prev.results) } : prev
      );
    const setError = (message: string) =>
      setRun((prev) => (prev.entries === checkedEntries ? { ...prev, error: message } : prev));

    setRunning(true);
    setRun({ entries: checkedEntries, results: [], error: '' });

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const response = await fetch(API, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ urls: sample.urls }),
        signal: controller.signal,
      });

      if (!response.ok || !response.body) {
        const message = await response
          .json()
          .then((data) => data?.error)
          .catch(() => null);
        setError(message || `The check could not start (HTTP ${response.status}).`);
        return;
      }

      // Newline-delimited JSON, so each result appears as it lands rather than
      // after the whole run.
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        // Only complete lines are parsed; the remainder waits for the next
        // chunk. Parsing happens here rather than inside the state updater,
        // which runs later and would turn one bad line into a render error.
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';
        const parsed: CheckResult[] = [];
        for (const line of lines) {
          if (!line.trim()) continue;
          try {
            parsed.push(JSON.parse(line) as CheckResult);
          } catch {
            // Not valid JSON; skip it rather than abandon the run.
          }
        }
        if (parsed.length > 0) setResults((prev) => [...prev, ...parsed]);
      }
    } catch (err) {
      if ((err as Error).name !== 'AbortError') {
        setError(err instanceof Error ? err.message : 'The check failed.');
      }
    } finally {
      setRunning(false);
      abortRef.current = null;
    }
  };

  const exportCsv = () => {
    const rows = [
      'URL,Status,OK,Redirects,Final URL,Time (ms),Error',
      ...results.map((r) =>
        [
          r.url,
          r.status ?? '',
          r.ok ? 'yes' : 'no',
          r.redirectCount,
          r.redirectedTo ?? '',
          r.elapsedMs,
          r.error ?? '',
        ]
          .map((cell) => `"${String(cell).replace(/"/g, '""')}"`)
          .join(',')
      ),
    ].join('\n');
    downloadCSV(rows, generateFilename('url-status'));
  };

  if (entries.length === 0) return null;

  const problems = results.filter((r) => !r.ok);

  return (
    <section className="space-y-6" aria-labelledby="status-heading">
      <div>
        <div className="flex items-center gap-2">
          <Activity className="h-5 w-5 text-primary" aria-hidden="true" />
          <h2 id="status-heading" className="text-2xl font-semibold tracking-tight">
            URL status check
          </h2>
        </div>
        <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
          Requests each URL and reports what the server returns. A sitemap full of
          404s or redirect chains wastes crawl budget on pages that no longer exist.
        </p>
      </div>

      <Alert>
        <AlertTitle>This one is deliberately limited</AlertTitle>
        <AlertDescription>
          Every URL here becomes a real request from this server, so it is capped at{' '}
          {MAX_PER_RUN} URLs per run, restricted to one hostname, rate limited far more
          tightly than the rest of the app, and run at low concurrency. It is a sample
          check, not a crawler. Treat a clean sample as encouraging rather than as proof
          the whole sitemap is healthy.
        </AlertDescription>
      </Alert>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Sample to check</CardTitle>
          <CardDescription>
            {sample.urls.length === 0
              ? 'No usable http or https URLs found in this sitemap.'
              : `The first ${sample.urls.length.toLocaleString()} URLs on ${sample.host}, out of ${entries.length.toLocaleString()} in the sitemap.`}
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          <Button onClick={startCheck} disabled={running || sample.urls.length === 0}>
            {running ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
                Checking {results.length} of {sample.urls.length}
              </>
            ) : (
              'Check these URLs'
            )}
          </Button>
          {running && (
            <Button variant="outline" onClick={() => abortRef.current?.abort()}>
              <StopCircle className="mr-2 h-4 w-4" aria-hidden="true" />
              Stop
            </Button>
          )}
          {results.length > 0 && !running && (
            <Button variant="outline" onClick={exportCsv}>
              <Download className="mr-2 h-4 w-4" aria-hidden="true" />
              CSV
            </Button>
          )}
        </CardContent>
      </Card>

      {error && (
        <Alert variant="destructive">
          <AlertTitle>The check could not run</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <p aria-live="polite" className="sr-only">
        {running ? `Checked ${results.length} of ${sample.urls.length}` : ''}
      </p>

      {results.length > 0 && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">
              {problems.length === 0
                ? `All ${results.length} responded normally`
                : `${problems.length} of ${results.length} need attention`}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="max-h-96 overflow-auto rounded-lg border">
              <table className="w-full text-sm">
                <caption className="sr-only">Status returned by each checked URL</caption>
                <thead className="sticky top-0 bg-muted/80 backdrop-blur">
                  <tr>
                    <th scope="col" className="p-2 text-left font-medium">
                      URL
                    </th>
                    <th scope="col" className="p-2 text-left font-medium">
                      Status
                    </th>
                    <th scope="col" className="p-2 text-left font-medium">
                      Notes
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {results.map((result, index) => (
                    // A sitemap can list the same URL twice, so the URL is not a unique key.
                    <tr key={index} className="border-t align-top">
                      <td className="tabular max-w-md truncate p-2 text-xs">{result.url}</td>
                      <td className={cn('tabular whitespace-nowrap p-2 text-xs', statusTone(result))}>
                        {result.status ?? 'no reply'}
                      </td>
                      <td className="p-2 text-xs text-muted-foreground">
                        {result.error
                          ? result.error
                          : result.redirectCount > 0
                            ? `${result.redirectCount} redirect${result.redirectCount === 1 ? '' : 's'} to ${result.redirectedTo}`
                            : `${result.elapsedMs} ms`}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      )}
    </section>
  );
}
