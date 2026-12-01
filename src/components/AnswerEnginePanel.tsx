'use client';

import * as React from 'react';
import { Download, Sparkles } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { analyzeAnswerEngineSignals } from '@/lib/answerEngineSignals';
import { Button } from '@/components/ui/button';
import {
  answerEngineReportToMarkdown,
  answerEngineReportToCsv,
  downloadText,
} from '@/lib/reportExport';
import type { SitemapEntry } from '@/types/sitemap';

interface AnswerEnginePanelProps {
  entries: SitemapEntry[];
}

function Bar({ percentage }: { percentage: number }) {
  return (
    <div
      className="h-1.5 w-full overflow-hidden rounded-full bg-muted"
      role="img"
      aria-label={`${percentage}% of URLs`}
    >
      <div
        className="h-full rounded-full bg-primary transition-[width] duration-500"
        style={{ width: `${Math.min(100, percentage)}%` }}
      />
    </div>
  );
}

export function AnswerEnginePanel({ entries }: AnswerEnginePanelProps) {
  const report = React.useMemo(() => analyzeAnswerEngineSignals(entries), [entries]);

  if (entries.length === 0) return null;

  return (
    <section className="space-y-4" aria-labelledby="aeo-heading">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
        <div className="flex items-center gap-2">
          <Sparkles className="h-5 w-5 text-primary" aria-hidden="true" />
          <h2 id="aeo-heading" className="text-2xl font-semibold tracking-tight">
            Answer engine readiness
          </h2>
        </div>
        <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
          Structural signals that correlate with content AI answer engines can use. A sitemap holds
          URLs and metadata, not page content, so these read the shape of your URL set. They cannot
          tell you whether a page will be cited, and nothing here is a model score.
        </p>
        </div>
        <div className="flex gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() =>
              downloadText(
                answerEngineReportToMarkdown(report),
                `answer-engine-readiness-${new Date().toISOString().slice(0, 10)}.md`,
                'text/markdown'
              )
            }
          >
            <Download className="mr-1 h-3 w-3" aria-hidden="true" />
            Markdown
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() =>
              downloadText(
                answerEngineReportToCsv(report),
                `answer-engine-readiness-${new Date().toISOString().slice(0, 10)}.csv`,
                'text/csv'
              )
            }
          >
            <Download className="mr-1 h-3 w-3" aria-hidden="true" />
            CSV
          </Button>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {report.signals.map((signal) => (
          <Card key={signal.id}>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">
                {signal.label}
              </CardTitle>
              <div className="flex items-baseline gap-2">
                <span className="tabular text-3xl font-semibold">{signal.percentage}%</span>
                <span className="tabular text-sm text-muted-foreground">
                  {signal.count.toLocaleString()} of {report.totalUrls.toLocaleString()}
                </span>
              </div>
            </CardHeader>
            <CardContent className="space-y-2">
              <Bar percentage={signal.percentage} />
              <CardDescription className="text-xs leading-relaxed">{signal.note}</CardDescription>
            </CardContent>
          </Card>
        ))}
      </div>

      {report.staleUrls.length > 0 && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">
              Not updated in {report.freshnessMonths} months
            </CardTitle>
            <CardDescription>
              Showing the first {Math.min(report.staleUrls.length, 10)} of these. Refreshing pages
              that still matter gives them a current date to be judged on.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="space-y-1 overflow-x-auto">
              {report.staleUrls.slice(0, 10).map((url, index) => (
                // A sitemap can repeat a URL, so the URL alone is not a unique key.
                <li key={index} className="tabular whitespace-nowrap text-xs text-muted-foreground">
                  {url}
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}
    </section>
  );
}
