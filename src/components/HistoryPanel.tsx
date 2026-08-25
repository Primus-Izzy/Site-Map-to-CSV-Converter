'use client';

import * as React from 'react';
import { Clock, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { toast } from '@/components/ui/use-toast';
import {
  listHistory,
  saveToHistory,
  getHistoryRecord,
  removeFromHistory,
  clearHistory,
  HISTORY_LIMITS,
  type HistorySummary,
} from '@/lib/history';
import { formatDate } from '@/lib/utils';
import type { SitemapEntry } from '@/types/sitemap';

interface HistoryPanelProps {
  /** The sitemap currently loaded, offered for saving. */
  entries: SitemapEntry[];
  totalUrls: number;
  label: string;
  onRestore: (entries: SitemapEntry[], label: string) => void;
}

export function HistoryPanel({ entries, totalUrls, label, onRestore }: HistoryPanelProps) {
  const [records, setRecords] = React.useState<HistorySummary[]>([]);
  const [mounted, setMounted] = React.useState(false);

  // localStorage is not available during server rendering, so the list is read
  // after mount. Rendering nothing until then avoids a hydration mismatch.
  React.useEffect(() => {
    setRecords(listHistory());
    setMounted(true);
  }, []);

  const refresh = () => setRecords(listHistory());

  const handleSave = () => {
    const result = saveToHistory(label || 'Untitled sitemap', entries, totalUrls);
    if (!result.saved) {
      toast({
        variant: 'destructive',
        title: 'Could not save',
        description: result.reason ?? 'Nothing was saved.',
      });
      return;
    }
    refresh();
    toast({
      title: 'Saved to this browser',
      description: result.truncated
        ? `Stored the first ${HISTORY_LIMITS.maxEntriesPerRecord.toLocaleString()} URLs of ${totalUrls.toLocaleString()}.`
        : `Stored ${entries.length.toLocaleString()} URLs.`,
    });
  };

  const handleRestore = (id: string) => {
    const record = getHistoryRecord(id);
    if (!record) {
      toast({ variant: 'destructive', title: 'That record is gone', description: 'It may have been cleared in another tab.' });
      refresh();
      return;
    }
    onRestore(record.entries, record.label);
    toast({
      title: 'Loaded from history',
      description: record.truncated
        ? `This copy holds ${record.entries.length.toLocaleString()} of the original ${record.totalUrls.toLocaleString()} URLs.`
        : `${record.entries.length.toLocaleString()} URLs restored.`,
    });
  };

  if (!mounted) return null;

  return (
    <section className="space-y-6" aria-labelledby="history-heading">
      <div>
        <div className="flex items-center gap-2">
          <Clock className="h-5 w-5 text-primary" aria-hidden="true" />
          <h2 id="history-heading" className="text-2xl font-semibold tracking-tight">
            History
          </h2>
        </div>
        <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
          Saved in this browser only. There is no account and nothing is uploaded, so
          these will not appear on another device, in another browser, or after you
          clear site data. The most recent{' '}
          {HISTORY_LIMITS.maxRecords} are kept, and each stores up to{' '}
          {HISTORY_LIMITS.maxEntriesPerRecord.toLocaleString()} URLs.
        </p>
      </div>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Save the current sitemap</CardTitle>
          <CardDescription>
            {entries.length > 0
              ? `${label || 'Untitled sitemap'}, ${entries.length.toLocaleString()} URLs.`
              : 'Load a sitemap in the Converter tab first.'}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button onClick={handleSave} disabled={entries.length === 0}>
            Save to this browser
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex-row items-start justify-between gap-3 space-y-0 pb-3">
          <div>
            <CardTitle className="text-base">
              {records.length === 0
                ? 'Nothing saved yet'
                : `${records.length} saved sitemap${records.length === 1 ? '' : 's'}`}
            </CardTitle>
            {records.length === 0 && (
              <CardDescription>Saved sitemaps will appear here.</CardDescription>
            )}
          </div>
          {records.length > 0 && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                clearHistory();
                refresh();
              }}
            >
              <Trash2 className="mr-1 h-3 w-3" aria-hidden="true" />
              Clear all
            </Button>
          )}
        </CardHeader>
        {records.length > 0 && (
          <CardContent>
            <ul className="divide-y rounded-lg border">
              {records.map((record) => (
                <li key={record.id} className="flex flex-wrap items-center gap-3 p-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{record.label}</p>
                    <p className="text-xs text-muted-foreground">
                      <span className="tabular">{record.storedUrls.toLocaleString()}</span> URLs
                      {record.truncated && (
                        <>
                          {' '}
                          of <span className="tabular">{record.totalUrls.toLocaleString()}</span>,
                          trimmed to fit
                        </>
                      )}{' '}
                      &middot; saved {formatDate(record.savedAt)}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <Button size="sm" variant="outline" onClick={() => handleRestore(record.id)}>
                      Load
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      aria-label={`Delete ${record.label}`}
                      onClick={() => {
                        removeFromHistory(record.id);
                        refresh();
                      }}
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          </CardContent>
        )}
      </Card>
    </section>
  );
}
