'use client';

import * as React from 'react';
import { AlertTriangle, CheckCircle2, Download, FileSearch, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { checkSitemapAgainstRobots, type RobotsCheckResult } from '@/lib/robotsTxt';
import { API_FETCH_SITEMAP } from '@/lib/sitemapParser';
import { downloadCSV, generateFilename } from '@/lib/csvConverter';
import { cn } from '@/lib/utils';
import type { SitemapEntry } from '@/types/sitemap';

interface RobotsCheckProps {
  entries: SitemapEntry[];
}

const USER_AGENTS = ['Googlebot', 'Bingbot', 'GPTBot', 'PerplexityBot', '*'];

/** Derives the robots.txt URL for the host the sitemap mostly covers. */
function guessRobotsUrl(entries: SitemapEntry[]): string {
  for (const entry of entries) {
    try {
      const url = new URL(entry.loc);
      return `${url.protocol}//${url.host}/robots.txt`;
    } catch {
      continue;
    }
  }
  return '';
}

export function RobotsCheck({ entries }: RobotsCheckProps) {
  const suggested = React.useMemo(() => guessRobotsUrl(entries), [entries]);

  const [robotsUrl, setRobotsUrl] = React.useState(suggested);
  const [content, setContent] = React.useState('');
  const [userAgent, setUserAgent] = React.useState('Googlebot');
  const [fetching, setFetching] = React.useState(false);
  const [fetchError, setFetchError] = React.useState('');
  const [sourceUrl, setSourceUrl] = React.useState('');

  // A different sitemap brings a different suggestion. Adjusting state while
  // rendering, rather than in an effect, avoids a render with the stale value.
  const [suggestedFor, setSuggestedFor] = React.useState(suggested);
  if (suggestedFor !== suggested) {
    setSuggestedFor(suggested);
    setRobotsUrl(suggested);
  }

  const result: RobotsCheckResult | null = React.useMemo(() => {
    if (!content.trim()) return null;
    return checkSitemapAgainstRobots(entries, content, {
      userAgent,
      robotsUrl: sourceUrl || undefined,
    });
  }, [entries, content, userAgent, sourceUrl]);

  const fetchRobots = async () => {
    setFetching(true);
    setFetchError('');
    try {
      const response = await fetch(API_FETCH_SITEMAP, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: robotsUrl }),
      });
      const data = await response.json();
      if (!response.ok || !data.success || !data.data) {
        setFetchError(data.error || `Could not fetch robots.txt (HTTP ${response.status})`);
        return;
      }
      setContent(data.data);
      setSourceUrl(robotsUrl);
    } catch (error) {
      setFetchError(error instanceof Error ? error.message : 'Could not reach the server.');
    } finally {
      setFetching(false);
    }
  };

  const exportBlocked = () => {
    if (!result || result.blocked.length === 0) return;
    const rows = [
      'URL,Blocked by rule,Rule type',
      ...result.blocked.map(
        (b) => `"${b.loc.replace(/"/g, '""')}","${b.rule.path.replace(/"/g, '""')}",${b.rule.type}`
      ),
    ].join('\n');
    downloadCSV(rows, generateFilename('robots-blocked'));
  };

  if (entries.length === 0) return null;

  const blockedShare =
    result && result.checkedUrls > 0
      ? Math.round((result.blocked.length / result.checkedUrls) * 1000) / 10
      : 0;

  return (
    <section className="space-y-6" aria-labelledby="robots-heading">
      <div>
        <div className="flex items-center gap-2">
          <FileSearch className="h-5 w-5 text-primary" aria-hidden="true" />
          <h2 id="robots-heading" className="text-2xl font-semibold tracking-tight">
            robots.txt cross-check
          </h2>
        </div>
        <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
          A URL listed in a sitemap while robots.txt blocks its path is a direct
          contradiction: the sitemap asks a crawler to index the page, and robots.txt
          forbids fetching it. Google reports these as excluded. This compares the two
          files you give it and crawls nothing.
        </p>
      </div>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Load a robots.txt</CardTitle>
          <CardDescription>
            Fetch it from the site, or paste the contents if you have them.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-1">
            <label htmlFor="robots-url" className="text-sm font-medium">
              robots.txt URL
            </label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <Input
                id="robots-url"
                type="url"
                inputMode="url"
                value={robotsUrl}
                onChange={(event) => setRobotsUrl(event.target.value)}
                placeholder="https://example.com/robots.txt"
                aria-describedby="robots-url-help"
              />
              <Button onClick={fetchRobots} disabled={!robotsUrl.trim() || fetching}>
                {fetching ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
                    Fetching
                  </>
                ) : (
                  'Fetch'
                )}
              </Button>
            </div>
            <p id="robots-url-help" className="text-xs text-muted-foreground">
              Suggested from the first URL in your sitemap. robots.txt applies per host,
              so URLs on another host are reported separately rather than judged.
            </p>
          </div>

          {fetchError && (
            <p role="alert" className="text-sm text-destructive">
              {fetchError}
            </p>
          )}

          <div className="space-y-1">
            <label htmlFor="robots-content" className="text-sm font-medium">
              robots.txt contents
            </label>
            <textarea
              id="robots-content"
              value={content}
              onChange={(event) => {
                setContent(event.target.value);
                setSourceUrl('');
              }}
              rows={8}
              spellCheck={false}
              placeholder={'User-agent: *\nDisallow: /admin/'}
              className="tabular w-full rounded-lg border bg-card p-3 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
          </div>

          <fieldset className="space-y-1">
            <legend className="text-sm font-medium">Check as</legend>
            <div className="flex flex-wrap gap-2">
              {USER_AGENTS.map((agent) => (
                <button
                  key={agent}
                  type="button"
                  onClick={() => setUserAgent(agent)}
                  aria-pressed={userAgent === agent}
                  className={cn(
                    'rounded-lg border px-3 py-1.5 text-sm font-medium transition-colors',
                    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background',
                    userAgent === agent
                      ? 'border-primary bg-primary text-primary-foreground'
                      : 'hover:bg-accent hover:text-accent-foreground'
                  )}
                >
                  {agent === '*' ? 'Any crawler' : agent}
                </button>
              ))}
            </div>
            <p className="text-xs text-muted-foreground">
              robots.txt can give different rules to different crawlers. Each follows the
              most specific group that names it, with groups naming the same crawler merged,
              and only falls back to the * group when none does, so the answer depends on
              who is asking.
            </p>
          </fieldset>
        </CardContent>
      </Card>

      {result && (
        <div className="space-y-4">
          <Card
            className={
              result.blocked.length > 0
                ? 'border-destructive/30 bg-destructive/5'
                : 'border-success/30 bg-success/5'
            }
          >
            <CardContent className="flex items-start gap-3 py-6">
              {result.blocked.length > 0 ? (
                <AlertTriangle
                  className="mt-0.5 h-6 w-6 shrink-0 text-destructive"
                  aria-hidden="true"
                />
              ) : (
                <CheckCircle2 className="mt-0.5 h-6 w-6 shrink-0 text-success" aria-hidden="true" />
              )}
              <div className="min-w-0">
                <p className="font-medium">
                  {result.blocked.length > 0
                    ? `${result.blocked.length.toLocaleString()} of ${result.checkedUrls.toLocaleString()} URLs are blocked for ${result.userAgent} (${blockedShare}%)`
                    : `None of the ${result.checkedUrls.toLocaleString()} checked URLs are blocked for ${result.userAgent}`}
                </p>
                {!result.groupFound && (
                  <p className="mt-1 text-sm text-muted-foreground">
                    No group in this robots.txt applies to {result.userAgent}, and there is no
                    wildcard group, so nothing is restricted for it.
                  </p>
                )}
                {result.otherHostCount > 0 && (
                  <p className="mt-1 text-sm text-muted-foreground">
                    {result.otherHostCount.toLocaleString()} URLs sit on a different host and
                    were not judged, because robots.txt only governs its own host.
                  </p>
                )}
              </div>
            </CardContent>
          </Card>

          {result.blocked.length > 0 && (
            <Card>
              <CardHeader className="flex-row items-start justify-between gap-3 space-y-0 pb-3">
                <div>
                  <CardTitle className="text-base">Blocked URLs</CardTitle>
                  <CardDescription>
                    Showing the first {Math.min(result.blocked.length, 100).toLocaleString()},
                    each with the rule that blocks it.
                  </CardDescription>
                </div>
                <Button variant="outline" size="sm" onClick={exportBlocked}>
                  <Download className="mr-1 h-3 w-3" aria-hidden="true" />
                  CSV
                </Button>
              </CardHeader>
              <CardContent>
                <div className="max-h-96 overflow-auto rounded-lg border">
                  <table className="w-full text-sm">
                    <caption className="sr-only">
                      Sitemap URLs blocked by robots.txt and the rule responsible
                    </caption>
                    <thead className="sticky top-0 bg-muted/80 backdrop-blur">
                      <tr>
                        <th scope="col" className="p-2 text-left font-medium">
                          URL
                        </th>
                        <th scope="col" className="p-2 text-left font-medium">
                          Blocked by
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {result.blocked.slice(0, 100).map((item, index) => (
                        // A sitemap can repeat a URL, so the URL alone is not a unique key.
                        <tr key={index} className="border-t">
                          <td className="tabular max-w-md truncate p-2 text-xs">{item.loc}</td>
                          <td className="tabular whitespace-nowrap p-2 text-xs text-muted-foreground">
                            {item.rule.type}: {item.rule.path}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </CardContent>
            </Card>
          )}

          {(result.declaredSitemaps.length > 0 || result.warnings.length > 0) && (
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base">Also in this robots.txt</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 text-sm">
                {result.declaredSitemaps.length > 0 && (
                  <div>
                    <p className="font-medium">Declared sitemaps</p>
                    <ul className="mt-1 space-y-1">
                      {result.declaredSitemaps.map((sitemap) => (
                        <li key={sitemap} className="tabular text-xs text-muted-foreground">
                          {sitemap}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {result.warnings.length > 0 && (
                  <div>
                    <p className="font-medium">Lines worth checking</p>
                    <ul className="mt-1 list-inside list-disc space-y-1 text-xs text-muted-foreground">
                      {result.warnings.slice(0, 10).map((warning) => (
                        <li key={warning}>{warning}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </CardContent>
            </Card>
          )}
        </div>
      )}
    </section>
  );
}
