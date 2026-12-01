import type { SitemapEntry } from '@/types/sitemap';

/*
 * Recent sitemaps, kept in this browser only.
 *
 * There is no account and no server storage, so this is per browser and per
 * device. The interface says so rather than implying anything is synced.
 *
 * Storage is capped in two directions. localStorage is a shared, synchronous,
 * roughly 5MB budget for the whole origin, so a single 250,000 URL sitemap would
 * fill it and break every other write. Entries per record and records in total
 * are both limited, and a quota failure drops the oldest record and retries
 * rather than throwing at the caller.
 */

const STORAGE_KEY = 'sitemap-tools-history';
const MAX_RECORDS = 10;
const MAX_ENTRIES_PER_RECORD = 5000;

export interface HistoryRecord {
  id: string;
  label: string;
  savedAt: string;
  /** Total URLs the sitemap had, which may exceed the stored sample. */
  totalUrls: number;
  /** Whether entries were trimmed to fit the storage budget. */
  truncated: boolean;
  entries: SitemapEntry[];
}

export interface HistorySummary {
  id: string;
  label: string;
  savedAt: string;
  totalUrls: number;
  storedUrls: number;
  truncated: boolean;
}

/**
 * The storage object, or null where there is none. Merely reading
 * `window.localStorage` throws a SecurityError when the browser blocks site
 * data, so the access itself has to sit inside the try.
 */
function getStorage(): Storage | null {
  try {
    if (typeof window === 'undefined') return null;
    return window.localStorage ?? null;
  } catch {
    return null;
  }
}

function readAll(): HistoryRecord[] {
  const storage = getStorage();
  if (!storage) return [];
  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    // Anything that does not look like a record is discarded rather than
    // trusted: this value is user-writable and may be from an older version.
    return parsed.filter(
      (record): record is HistoryRecord =>
        record &&
        typeof record.id === 'string' &&
        typeof record.label === 'string' &&
        Array.isArray(record.entries)
    );
  } catch {
    return [];
  }
}

function writeAll(records: HistoryRecord[]): boolean {
  const storage = getStorage();
  if (!storage) return false;

  let attempt = [...records];
  // Quota is shared with everything else on the origin, so give up the oldest
  // records rather than failing the save outright.
  for (let i = 0; i < MAX_RECORDS; i++) {
    try {
      storage.setItem(STORAGE_KEY, JSON.stringify(attempt));
      return true;
    } catch {
      // A failed setItem leaves the previous value in place. When even the
      // newest record cannot fit on its own, stop there: removing the key here
      // used to wipe every sitemap saved earlier because one new one was big.
      if (attempt.length <= 1) return false;
      attempt = attempt.slice(0, -1);
    }
  }
  return false;
}

export function listHistory(): HistorySummary[] {
  return readAll().map((record) => ({
    id: record.id,
    label: record.label,
    savedAt: record.savedAt,
    totalUrls: record.totalUrls,
    storedUrls: record.entries.length,
    truncated: record.truncated,
  }));
}

export function getHistoryRecord(id: string): HistoryRecord | null {
  return readAll().find((record) => record.id === id) ?? null;
}

export interface SaveResult {
  saved: boolean;
  truncated: boolean;
  /** Set when the browser refused to store anything. */
  reason?: string;
}

export function saveToHistory(
  label: string,
  entries: SitemapEntry[],
  totalUrls: number,
  now: Date = new Date()
): SaveResult {
  if (!getStorage()) {
    return {
      saved: false,
      truncated: false,
      reason: 'This browser is not allowing this site to store anything.',
    };
  }
  if (entries.length === 0) return { saved: false, truncated: false, reason: 'Nothing to save' };

  const truncated = entries.length > MAX_ENTRIES_PER_RECORD;
  const record: HistoryRecord = {
    id: `${now.getTime()}-${Math.random().toString(36).slice(2, 8)}`,
    label: label.slice(0, 200) || 'Untitled sitemap',
    savedAt: now.toISOString(),
    totalUrls,
    truncated,
    entries: truncated ? entries.slice(0, MAX_ENTRIES_PER_RECORD) : entries,
  };

  const existing = readAll();
  const next = [record, ...existing].slice(0, MAX_RECORDS);

  const ok = writeAll(next);
  return ok
    ? { saved: true, truncated }
    : {
        saved: false,
        truncated,
        reason: 'This browser refused the write, usually because its storage is full.',
      };
}

export function removeFromHistory(id: string): void {
  writeAll(readAll().filter((record) => record.id !== id));
}

export function clearHistory(): void {
  const storage = getStorage();
  if (!storage) return;
  try {
    storage.removeItem(STORAGE_KEY);
  } catch {
    // Nothing to do: the value is already unreachable.
  }
}

export const HISTORY_LIMITS = {
  maxRecords: MAX_RECORDS,
  maxEntriesPerRecord: MAX_ENTRIES_PER_RECORD,
};
