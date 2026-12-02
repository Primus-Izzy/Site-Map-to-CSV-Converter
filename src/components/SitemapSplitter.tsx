'use client';

import * as React from 'react';
import { Download, Scissors } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { splitSitemapBySize, splitSitemapByDomain } from '@/lib/sitemapMerger';
import {
  generateSitemapXML,
  generateSitemapIndexXML,
  downloadXML,
} from '@/lib/sitemapGenerator';
import { cn } from '@/lib/utils';
import type { SitemapEntry } from '@/types/sitemap';

interface SitemapSplitterProps {
  entries: SitemapEntry[];
}

type Mode = 'size' | 'domain';

// The protocol caps a single sitemap at 50,000 URLs.
const PROTOCOL_LIMIT = 50000;
// Rows rendered in the parts table. A tiny chunk size on a large sitemap means
// tens of thousands of parts, and rendering a row each froze the page; typing
// "10000" passes through "1" on the way.
const VISIBLE_PARTS = 200;

interface Part {
  name: string;
  label: string;
  entries: SitemapEntry[];
}

export function SitemapSplitter({ entries }: SitemapSplitterProps) {
  const [mode, setMode] = React.useState<Mode>('size');
  const [chunkSizeText, setChunkSizeText] = React.useState(String(PROTOCOL_LIMIT));
  const [baseUrl, setBaseUrl] = React.useState('');

  // The parts follow the typed value at low priority, so keystrokes are never
  // held up by recomputing and re-rendering the table.
  const deferredChunkSizeText = React.useDeferredValue(chunkSizeText);
  const chunkSize = Number.parseInt(deferredChunkSizeText, 10);
  const chunkSizeValid = Number.isFinite(chunkSize) && chunkSize > 0 && chunkSize <= PROTOCOL_LIMIT;

  const parts = React.useMemo<Part[]>(() => {
    if (entries.length === 0) return [];

    if (mode === 'domain') {
      return [...splitSitemapByDomain(entries).entries()]
        .sort((a, b) => b[1].length - a[1].length)
        .map(([domain, group]) => ({
          name: `sitemap-${domain.replace(/[^a-z0-9.-]/gi, '-')}.xml`,
          label: domain,
          entries: group,
        }));
    }

    if (!chunkSizeValid) return [];
    return splitSitemapBySize(entries, chunkSize).map((group, index) => ({
      name: `sitemap-${index + 1}.xml`,
      label: `Part ${index + 1}`,
      entries: group,
    }));
  }, [entries, mode, chunkSize, chunkSizeValid]);

  // Only URLs that parse contribute a domain, so a by-domain split can hold
  // fewer URLs than the sitemap. Saying so beats a silently smaller total.
  const coveredUrls = React.useMemo(
    () => parts.reduce((total, part) => total + part.entries.length, 0),
    [parts]
  );

  const trimmedBase = baseUrl.trim().replace(/\/+$/, '');
  const baseUrlValid = (() => {
    if (!trimmedBase) return false;
    try {
      const parsed = new URL(trimmedBase);
      return parsed.protocol === 'http:' || parsed.protocol === 'https:';
    } catch {
      return false;
    }
  })();

  const downloadPart = (part: Part) => {
    downloadXML(generateSitemapXML(part.entries), part.name);
  };

  const downloadIndex = () => {
    const today = new Date().toISOString().slice(0, 10);
    const xml = generateSitemapIndexXML(
      parts.map((part) => ({ loc: `${trimmedBase}/${part.name}`, lastmod: today }))
    );
    downloadXML(xml, 'sitemap-index.xml');
  };

  if (entries.length === 0) return null;

  const oversized = entries.length > PROTOCOL_LIMIT;

  return (
    <section className="space-y-6" aria-labelledby="split-heading">
      <div>
        <div className="flex items-center gap-2">
          <Scissors className="h-5 w-5 text-primary" aria-hidden="true" />
          <h2 id="split-heading" className="text-2xl font-semibold tracking-tight">
            Split
          </h2>
        </div>
        <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
          Break a large sitemap into parts that stay within the 50,000 URL protocol
          limit, or separate it by hostname. Each part downloads as its own file, and
          the index ties them together for submission.
        </p>
      </div>

      {oversized && (
        <Alert>
          <AlertTitle>This sitemap is over the protocol limit</AlertTitle>
          <AlertDescription>
            It holds {entries.length.toLocaleString()} URLs, and a single sitemap may
            contain at most {PROTOCOL_LIMIT.toLocaleString()}. Splitting it here and
            submitting the index solves that.
          </AlertDescription>
        </Alert>
      )}

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">How to split</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div role="radiogroup" aria-label="Split method" className="flex flex-wrap gap-2">
            {(
              [
                { value: 'size', label: 'By number of URLs' },
                { value: 'domain', label: 'By hostname' },
              ] as Array<{ value: Mode; label: string }>
            ).map((option) => (
              <button
                key={option.value}
                type="button"
                role="radio"
                aria-checked={mode === option.value}
                onClick={() => setMode(option.value)}
                className={cn(
                  'rounded-lg border px-3 py-1.5 text-sm font-medium transition-colors',
                  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background',
                  mode === option.value
                    ? 'border-primary bg-primary text-primary-foreground'
                    : 'hover:bg-accent hover:text-accent-foreground'
                )}
              >
                {option.label}
              </button>
            ))}
          </div>

          {mode === 'size' && (
            <div className="space-y-1">
              <label htmlFor="chunk-size" className="text-sm font-medium">
                URLs per file
              </label>
              <Input
                id="chunk-size"
                type="number"
                min={1}
                max={PROTOCOL_LIMIT}
                value={chunkSizeText}
                onChange={(event) => setChunkSizeText(event.target.value)}
                className="max-w-[12rem]"
                aria-describedby="chunk-size-help"
                aria-invalid={!chunkSizeValid}
              />
              <p id="chunk-size-help" className="text-xs text-muted-foreground">
                {chunkSizeValid
                  ? `Produces ${parts.length.toLocaleString()} file${parts.length === 1 ? '' : 's'}.`
                  : `Enter a number between 1 and ${PROTOCOL_LIMIT.toLocaleString()}.`}
              </p>
            </div>
          )}

          <div className="space-y-1">
            <label htmlFor="base-url" className="text-sm font-medium">
              Where the parts will be published
            </label>
            <Input
              id="base-url"
              type="url"
              inputMode="url"
              placeholder="https://example.com/sitemaps"
              value={baseUrl}
              onChange={(event) => setBaseUrl(event.target.value)}
              aria-describedby="base-url-help"
            />
            <p id="base-url-help" className="text-xs text-muted-foreground">
              Needed only for the index file, which must reference each part by its
              real published URL. The part files themselves do not depend on this.
            </p>
          </div>
        </CardContent>
      </Card>

      {parts.length > 0 && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">
              {parts.length.toLocaleString()} file{parts.length === 1 ? '' : 's'}
            </CardTitle>
            <CardDescription>
              {coveredUrls.toLocaleString()} of {entries.length.toLocaleString()} URLs
              {coveredUrls !== entries.length &&
                '. The difference is URLs that could not be parsed, so they have no hostname to group by.'}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {parts.length > VISIBLE_PARTS && (
              <p className="text-xs text-muted-foreground">
                Showing the first {VISIBLE_PARTS} of {parts.length.toLocaleString()} files. The
                index lists all of them; choose a larger size to download every part from here.
              </p>
            )}
            <div className="max-h-80 overflow-y-auto rounded-lg border">
              <table className="w-full text-sm">
                <caption className="sr-only">Split parts and their download links</caption>
                <thead className="sticky top-0 bg-muted/80 backdrop-blur">
                  <tr>
                    <th scope="col" className="p-2 text-left font-medium">
                      File
                    </th>
                    <th scope="col" className="p-2 text-left font-medium">
                      URLs
                    </th>
                    <th scope="col" className="p-2 text-right font-medium">
                      Download
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {parts.slice(0, VISIBLE_PARTS).map((part) => (
                    <tr key={part.name} className="border-t">
                      <td className="p-2">
                        <span className="tabular text-xs">{part.name}</span>
                        {part.label !== part.name && (
                          <span className="ml-2 text-xs text-muted-foreground">{part.label}</span>
                        )}
                      </td>
                      <td className="p-2 tabular">{part.entries.length.toLocaleString()}</td>
                      <td className="p-2 text-right">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => downloadPart(part)}
                          aria-label={`Download ${part.name}`}
                        >
                          <Download className="mr-1 h-3 w-3" aria-hidden="true" />
                          XML
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex flex-wrap items-center gap-3 border-t pt-4">
              <Button onClick={downloadIndex} disabled={!baseUrlValid}>
                <Download className="mr-2 h-4 w-4" aria-hidden="true" />
                Download sitemap index
              </Button>
              {!baseUrlValid && (
                <p className="text-xs text-muted-foreground">
                  Enter the publish URL above to build the index.
                </p>
              )}
            </div>
          </CardContent>
        </Card>
      )}
    </section>
  );
}
