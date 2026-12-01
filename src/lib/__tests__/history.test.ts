import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  saveToHistory,
  listHistory,
  getHistoryRecord,
  removeFromHistory,
  clearHistory,
  HISTORY_LIMITS,
} from '../history';
import type { SitemapEntry } from '@/types/sitemap';

/** Minimal localStorage stand-in, with an optional write ceiling. */
class MemoryStorage {
  private store = new Map<string, string>();
  quotaBytes = Infinity;

  getItem(key: string): string | null {
    return this.store.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    if (value.length > this.quotaBytes) {
      const error = new Error('QuotaExceededError');
      error.name = 'QuotaExceededError';
      throw error;
    }
    this.store.set(key, value);
  }
  removeItem(key: string): void {
    this.store.delete(key);
  }
}

let storage: MemoryStorage;

beforeEach(() => {
  storage = new MemoryStorage();
  vi.stubGlobal('window', { localStorage: storage });
});

const make = (n: number, prefix = 'p'): SitemapEntry[] =>
  Array.from({ length: n }, (_, i) => ({ loc: `https://example.com/${prefix}-${i}` }));

describe('saveToHistory', () => {
  it('saves a record and lists it back', () => {
    const result = saveToHistory('sitemap.xml', make(3), 3);
    expect(result.saved).toBe(true);

    const list = listHistory();
    expect(list).toHaveLength(1);
    expect(list[0].label).toBe('sitemap.xml');
    expect(list[0].storedUrls).toBe(3);
  });

  it('refuses to save an empty sitemap', () => {
    expect(saveToHistory('empty.xml', [], 0).saved).toBe(false);
  });

  it('puts the newest record first', () => {
    saveToHistory('first.xml', make(1, 'a'), 1);
    saveToHistory('second.xml', make(1, 'b'), 1);
    expect(listHistory()[0].label).toBe('second.xml');
  });

  it('keeps only the most recent records', () => {
    for (let i = 0; i < HISTORY_LIMITS.maxRecords + 5; i++) {
      saveToHistory(`file-${i}.xml`, make(1, String(i)), 1);
    }
    const list = listHistory();
    expect(list).toHaveLength(HISTORY_LIMITS.maxRecords);
    expect(list[0].label).toBe(`file-${HISTORY_LIMITS.maxRecords + 4}.xml`);
  });

  it('trims a very large sitemap and says that it did', () => {
    const size = HISTORY_LIMITS.maxEntriesPerRecord + 100;
    const result = saveToHistory('big.xml', make(size), size);

    expect(result.saved).toBe(true);
    expect(result.truncated).toBe(true);

    const summary = listHistory()[0];
    expect(summary.storedUrls).toBe(HISTORY_LIMITS.maxEntriesPerRecord);
    // The real total is still reported, so the count is never misleading.
    expect(summary.totalUrls).toBe(size);
    expect(summary.truncated).toBe(true);
  });
});

describe('storage limits', () => {
  it('drops older records rather than failing when the quota is hit', () => {
    saveToHistory('old.xml', make(50, 'old'), 50);
    // Allow roughly one record's worth from here on.
    storage.quotaBytes = JSON.stringify([{ x: 1 }]).length + 4000;

    const result = saveToHistory('new.xml', make(20, 'new'), 20);
    expect(result.saved).toBe(true);
    expect(listHistory()[0].label).toBe('new.xml');
  });

  it('reports failure instead of throwing when nothing fits', () => {
    storage.quotaBytes = 1;
    const result = saveToHistory('any.xml', make(5), 5);
    expect(result.saved).toBe(false);
    expect(result.reason).toContain('storage');
  });

  it('keeps the existing history when one new record is too big to store', () => {
    // Regression: a record that could not fit even on its own used to make the
    // writer remove the storage key, erasing every sitemap saved before it.
    saveToHistory('first.xml', make(3, 'first'), 3);
    saveToHistory('second.xml', make(3, 'second'), 3);
    const before = listHistory().map((r) => r.label);
    storage.quotaBytes = JSON.stringify(before).length + 2000;

    const result = saveToHistory('huge.xml', make(4000, 'huge'), 4000);

    expect(result.saved).toBe(false);
    expect(listHistory().map((r) => r.label)).toEqual(['second.xml', 'first.xml']);
  });

  it('degrades to "not saved" when the browser blocks storage access outright', () => {
    // With site data blocked, merely reading window.localStorage throws.
    vi.stubGlobal('window', {
      get localStorage(): Storage {
        throw new DOMException('Access is denied for this document.', 'SecurityError');
      },
    });

    expect(listHistory()).toEqual([]);
    const result = saveToHistory('blocked.xml', make(2), 2);
    expect(result.saved).toBe(false);
    expect(result.reason).toMatch(/not allowing this site to store/);
    expect(() => clearHistory()).not.toThrow();
    expect(() => removeFromHistory('x')).not.toThrow();
  });
});

describe('reading and removing', () => {
  it('returns the full entries for a saved record', () => {
    saveToHistory('sitemap.xml', make(4), 4);
    const id = listHistory()[0].id;
    expect(getHistoryRecord(id)?.entries).toHaveLength(4);
  });

  it('returns null for an unknown id', () => {
    expect(getHistoryRecord('does-not-exist')).toBeNull();
  });

  it('removes a single record', () => {
    saveToHistory('a.xml', make(1, 'a'), 1);
    saveToHistory('b.xml', make(1, 'b'), 1);
    removeFromHistory(listHistory()[0].id);
    expect(listHistory().map((r) => r.label)).toEqual(['a.xml']);
  });

  it('clears everything', () => {
    saveToHistory('a.xml', make(1), 1);
    clearHistory();
    expect(listHistory()).toHaveLength(0);
  });
});

describe('resilience to bad stored data', () => {
  it('ignores a corrupt value rather than throwing', () => {
    storage.setItem('sitemap-tools-history', 'not json at all');
    expect(listHistory()).toEqual([]);
  });

  it('ignores a stored value that is not an array', () => {
    storage.setItem('sitemap-tools-history', '{"nope":true}');
    expect(listHistory()).toEqual([]);
  });

  it('discards records that do not have the expected shape', () => {
    // This value is user-writable, so it cannot be trusted to match the type.
    storage.setItem(
      'sitemap-tools-history',
      JSON.stringify([{ id: 'ok', label: 'good', entries: [], savedAt: '', totalUrls: 0 }, { junk: 1 }])
    );
    expect(listHistory()).toHaveLength(1);
  });
});
