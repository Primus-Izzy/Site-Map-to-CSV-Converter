'use client';

import * as React from 'react';
import { AlertTriangle, CheckCircle2, Download, Info, XCircle } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import {
  validationReportToMarkdown,
  validationReportToCsv,
  downloadText,
} from '@/lib/reportExport';
import { validateSitemap, type Severity } from '@/lib/sitemapValidator';
import { cn } from '@/lib/utils';
import type { SitemapEntry } from '@/types/sitemap';

interface ValidationReportProps {
  entries: SitemapEntry[];
}

const SEVERITY: Record<
  Severity,
  { Icon: typeof XCircle; label: string; text: string; ring: string; chip: string }
> = {
  error: {
    Icon: XCircle,
    label: 'Error',
    text: 'text-destructive',
    ring: 'border-destructive/30 bg-destructive/5',
    chip: 'bg-destructive/10 text-destructive',
  },
  warning: {
    Icon: AlertTriangle,
    label: 'Warning',
    text: 'text-warning',
    ring: 'border-warning/30 bg-warning/5',
    chip: 'bg-warning/10 text-warning',
  },
  info: {
    Icon: Info,
    label: 'Note',
    text: 'text-muted-foreground',
    ring: 'border-border bg-muted/40',
    chip: 'bg-muted text-muted-foreground',
  },
};

export function ValidationReport({ entries }: ValidationReportProps) {
  const report = React.useMemo(() => validateSitemap(entries), [entries]);

  if (entries.length === 0) return null;

  const clean = report.findings.length === 0;

  return (
    <section className="space-y-4" aria-labelledby="validation-heading">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="validation-heading" className="text-2xl font-semibold tracking-tight">
            Validation
          </h2>
          <p className="text-sm text-muted-foreground">
            Checked <span className="tabular">{report.checkedUrls.toLocaleString()}</span> URLs
            against the sitemaps.org protocol.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className={cn('rounded-full px-3 py-1 font-medium', SEVERITY.error.chip)}>
            <span className="tabular">{report.errorCount}</span> errors
          </span>
          <span className={cn('rounded-full px-3 py-1 font-medium', SEVERITY.warning.chip)}>
            <span className="tabular">{report.warningCount}</span> warnings
          </span>
          <Button
            variant="outline"
            size="sm"
            onClick={() =>
              downloadText(
                validationReportToMarkdown(report),
                `validation-report-${new Date().toISOString().slice(0, 10)}.md`,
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
            disabled={report.findings.length === 0}
            onClick={() =>
              downloadText(
                validationReportToCsv(report),
                `validation-report-${new Date().toISOString().slice(0, 10)}.csv`,
                'text/csv'
              )
            }
          >
            <Download className="mr-1 h-3 w-3" aria-hidden="true" />
            CSV
          </Button>
        </div>
      </div>

      {clean ? (
        <Card className="border-success/30 bg-success/5">
          <CardContent className="flex items-center gap-3 py-6">
            <CheckCircle2 className="h-6 w-6 shrink-0 text-success" aria-hidden="true" />
            <div>
              <p className="font-medium">No problems found</p>
              <p className="text-sm text-muted-foreground">
                Every URL is absolute, unique and within the protocol limits.
              </p>
            </div>
          </CardContent>
        </Card>
      ) : (
        <ul className="space-y-3">
          {report.findings.map((finding) => {
            const style = SEVERITY[finding.severity];
            return (
              <li key={finding.id}>
                <Card className={style.ring}>
                  <CardHeader className="pb-3">
                    <div className="flex items-start gap-3">
                      <style.Icon
                        className={cn('mt-0.5 h-5 w-5 shrink-0', style.text)}
                        aria-hidden="true"
                      />
                      <div className="min-w-0 flex-1">
                        <CardTitle className="text-base">
                          <span className="sr-only">{style.label}: </span>
                          {finding.title}
                        </CardTitle>
                        <CardDescription className="mt-1">{finding.detail}</CardDescription>
                      </div>
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-3 pt-0">
                    <p className="text-sm text-muted-foreground">{finding.why}</p>
                    {finding.samples.length > 0 && (
                      <div className="overflow-x-auto rounded-lg border bg-card/60 p-3">
                        <p className="mb-1.5 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                          Examples
                        </p>
                        <ul className="space-y-1">
                          {finding.samples.map((sample) => (
                            <li key={sample} className="tabular whitespace-nowrap text-xs">
                              {sample}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </CardContent>
                </Card>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
