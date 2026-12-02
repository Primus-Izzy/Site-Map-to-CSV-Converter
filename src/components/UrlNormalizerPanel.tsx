'use client';

import * as React from 'react';
import { Download, Wand2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  normalizeEntries,
  DEFAULT_NORMALIZE_OPTIONS,
  type NormalizeOptions,
} from '@/lib/urlNormalizer';
import { generateSitemapXML, downloadXML, generateSitemapFilename } from '@/lib/sitemapGenerator';
import { convertToCSV, downloadCSV, generateFilename } from '@/lib/csvConverter';
import type { SitemapEntry } from '@/types/sitemap';

interface UrlNormalizerPanelProps {
  entries: SitemapEntry[];
  /** Lets the cleaned set replace what every other tab is working with. */
  onApply?: (entries: SitemapEntry[]) => void;
}

interface RuleDefinition {
  key: keyof NormalizeOptions;
  label: string;
  note: string;
  safe: boolean;
}

const RULES: RuleDefinition[] = [
  {
    key: 'lowercaseHost',
    label: 'Flag uppercase hostnames',
    note: 'Hostnames are case-insensitive, so this is reported rather than changed. The URL parser already normalises it.',
    safe: true,
  },
  {
    key: 'stripFragment',
    label: 'Remove #fragments',
    note: 'Crawlers discard the fragment, so these are duplicates of the base URL.',
    safe: true,
  },
  {
    key: 'stripDefaultPort',
    label: 'Remove :80 and :443',
    note: 'The default port is implied by the scheme and means nothing on its own.',
    safe: true,
  },
  {
    key: 'stripTrackingParams',
    label: 'Remove tracking parameters',
    note: 'utm_*, gclid, fbclid, session ids and similar identify a campaign, not a page.',
    safe: true,
  },
  {
    key: 'sortQueryParams',
    label: 'Sort query parameters',
    note: 'Makes ?a=1&b=2 and ?b=2&a=1 collapse. Safe unless your server cares about order.',
    safe: true,
  },
  {
    key: 'stripTrailingSlash',
    label: 'Remove trailing slashes',
    note: 'Only correct if your server treats /page and /page/ as the same page. Many do not.',
    safe: false,
  },
  {
    key: 'forceHttps',
    label: 'Rewrite http to https',
    note: 'Only correct if every one of these URLs is actually served over https.',
    safe: false,
  },
  {
    key: 'removeDuplicates',
    label: 'Drop resulting duplicates',
    note: 'Collapses entries that become identical, keeping the richer metadata of the two.',
    safe: true,
  },
];

export function UrlNormalizerPanel({ entries, onApply }: UrlNormalizerPanelProps) {
  const [options, setOptions] = React.useState<NormalizeOptions>(DEFAULT_NORMALIZE_OPTIONS);

  const result = React.useMemo(() => normalizeEntries(entries, options), [entries, options]);

  if (entries.length === 0) return null;

  const toggle = (key: keyof NormalizeOptions) =>
    setOptions((prev) => ({ ...prev, [key]: !prev[key] }));

  return (
    <section className="space-y-6" aria-labelledby="normalize-heading">
      <div>
        <div className="flex items-center gap-2">
          <Wand2 className="h-5 w-5 text-primary" aria-hidden="true" />
          <h2 id="normalize-heading" className="text-2xl font-semibold tracking-tight">
            Clean up URLs
          </h2>
        </div>
        <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
          The validator reports duplicates, fragments and inconsistent hosts. These rules
          fix them. Your original file is never touched: the result is a new set you can
          export or carry into the other tabs. Three rules start switched off: sorting
          query parameters, and the two marked &ldquo;check first&rdquo;, because only you
          know whether those variants are genuinely the same page. A URL no rule applies
          to is left exactly as written; one that is rewritten is also put in standard
          form (lowercase host, encoded spaces, a slash after a bare domain), and that is
          listed among the reasons when it changes anything.
        </p>
      </div>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Rules</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {RULES.map((rule) => (
            <div key={rule.key} className="flex items-start gap-3">
              <input
                id={`rule-${rule.key}`}
                type="checkbox"
                checked={options[rule.key]}
                onChange={() => toggle(rule.key)}
                className="mt-1 h-4 w-4 shrink-0 rounded border-input accent-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
              <div className="min-w-0">
                <label htmlFor={`rule-${rule.key}`} className="text-sm font-medium">
                  {rule.label}
                  {!rule.safe && (
                    <span className="ml-2 rounded-full bg-warning/10 px-2 py-0.5 text-xs font-medium text-warning">
                      check first
                    </span>
                  )}
                </label>
                <p className="text-xs text-muted-foreground">{rule.note}</p>
              </div>
            </div>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Result</CardTitle>
          <CardDescription>
            <span className="tabular">{result.entries.length.toLocaleString()}</span> URLs after
            cleaning, from <span className="tabular">{entries.length.toLocaleString()}</span>.{' '}
            <span className="tabular">{result.changedCount.toLocaleString()}</span> rewritten,{' '}
            <span className="tabular">{result.duplicatesRemoved.toLocaleString()}</span> duplicates
            removed.
            {result.unparseable.length > 0 &&
              ` ${result.unparseable.length} could not be parsed and were left exactly as they were.`}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {result.changed.length > 0 ? (
            <>
            {result.changedCount > 100 && (
              <p className="text-xs text-muted-foreground">
                Showing the first 100 of {result.changedCount.toLocaleString()} rewrites. The
                downloads include all of them.
              </p>
            )}
            <div className="max-h-80 overflow-auto rounded-lg border">
              <table className="w-full text-sm">
                <caption className="sr-only">URLs that were rewritten, and why</caption>
                <thead className="sticky top-0 bg-muted/80 backdrop-blur">
                  <tr>
                    <th scope="col" className="p-2 text-left font-medium">
                      Before
                    </th>
                    <th scope="col" className="p-2 text-left font-medium">
                      After
                    </th>
                    <th scope="col" className="p-2 text-left font-medium">
                      Why
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {result.changed.slice(0, 100).map((change, index) => (
                    // The same source URL can appear twice, so it is not a unique key.
                    <tr key={index} className="border-t align-top">
                      <td className="tabular max-w-xs truncate p-2 text-xs text-muted-foreground">
                        {change.from}
                      </td>
                      <td className="tabular max-w-xs truncate p-2 text-xs">{change.to}</td>
                      <td className="p-2 text-xs text-muted-foreground">
                        {change.reasons.join(', ')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            </>
          ) : (
            <p className="text-sm text-muted-foreground">
              Nothing to change with the rules selected. These URLs are already consistent.
            </p>
          )}

          <div className="flex flex-wrap gap-2 border-t pt-4">
            <Button
              onClick={() =>
                downloadXML(
                  generateSitemapXML(result.entries),
                  generateSitemapFilename('sitemap-cleaned')
                )
              }
            >
              <Download className="mr-2 h-4 w-4" aria-hidden="true" />
              Download XML
            </Button>
            <Button
              variant="outline"
              onClick={() =>
                downloadCSV(convertToCSV(result.entries), generateFilename('sitemap-cleaned'))
              }
            >
              <Download className="mr-2 h-4 w-4" aria-hidden="true" />
              Download CSV
            </Button>
            {onApply && (
              <Button
                variant="outline"
                onClick={() => onApply(result.entries)}
                disabled={result.changedCount === 0 && result.duplicatesRemoved === 0}
              >
                Use this in the other tabs
              </Button>
            )}
          </div>
        </CardContent>
      </Card>
    </section>
  );
}
