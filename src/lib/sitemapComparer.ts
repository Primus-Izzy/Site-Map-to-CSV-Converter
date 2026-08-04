import type { SitemapEntry } from '@/types/sitemap';

export interface ComparisonResult {
  addedUrls: SitemapEntry[];
  removedUrls: SitemapEntry[];
  modifiedUrls: Array<{
    url: string;
    oldEntry: SitemapEntry;
    newEntry: SitemapEntry;
    changes: string[];
  }>;
  unchangedUrls: SitemapEntry[];
  summary: {
    totalOld: number;
    totalNew: number;
    added: number;
    removed: number;
    modified: number;
    unchanged: number;
  };
}

export function compareSitemaps(
  oldEntries: SitemapEntry[],
  newEntries: SitemapEntry[]
): ComparisonResult {
  const oldMap = new Map<string, SitemapEntry>();
  const newMap = new Map<string, SitemapEntry>();

  oldEntries.forEach((entry) => oldMap.set(entry.loc, entry));
  newEntries.forEach((entry) => newMap.set(entry.loc, entry));

  const addedUrls: SitemapEntry[] = [];
  const removedUrls: SitemapEntry[] = [];
  const modifiedUrls: Array<{
    url: string;
    oldEntry: SitemapEntry;
    newEntry: SitemapEntry;
    changes: string[];
  }> = [];
  const unchangedUrls: SitemapEntry[] = [];

  // Find added and modified URLs
  newMap.forEach((newEntry, url) => {
    const oldEntry = oldMap.get(url);

    if (!oldEntry) {
      addedUrls.push(newEntry);
    } else {
      const changes = detectChanges(oldEntry, newEntry);
      if (changes.length > 0) {
        modifiedUrls.push({
          url,
          oldEntry,
          newEntry,
          changes,
        });
      } else {
        unchangedUrls.push(newEntry);
      }
    }
  });

  // Find removed URLs
  oldMap.forEach((oldEntry, url) => {
    if (!newMap.has(url)) {
      removedUrls.push(oldEntry);
    }
  });

  return {
    addedUrls,
    removedUrls,
    modifiedUrls,
    unchangedUrls,
    summary: {
      totalOld: oldEntries.length,
      totalNew: newEntries.length,
      added: addedUrls.length,
      removed: removedUrls.length,
      modified: modifiedUrls.length,
      unchanged: unchangedUrls.length,
    },
  };
}

function detectChanges(oldEntry: SitemapEntry, newEntry: SitemapEntry): string[] {
  const changes: string[] = [];

  if (oldEntry.lastmod !== newEntry.lastmod) {
    changes.push(`lastmod: ${oldEntry.lastmod || 'N/A'} → ${newEntry.lastmod || 'N/A'}`);
  }

  if (oldEntry.changefreq !== newEntry.changefreq) {
    changes.push(`changefreq: ${oldEntry.changefreq || 'N/A'} → ${newEntry.changefreq || 'N/A'}`);
  }

  if (oldEntry.priority !== newEntry.priority) {
    changes.push(`priority: ${oldEntry.priority ?? 'N/A'} → ${newEntry.priority ?? 'N/A'}`);
  }

  return changes;
}

export function generateComparisonReport(comparison: ComparisonResult): string {
  let report = '# Sitemap Comparison Report\n\n';

  report += '## Summary\n\n';
  report += `- Old sitemap: ${comparison.summary.totalOld} URLs\n`;
  report += `- New sitemap: ${comparison.summary.totalNew} URLs\n`;
  report += `- Added: ${comparison.summary.added} URLs\n`;
  report += `- Removed: ${comparison.summary.removed} URLs\n`;
  report += `- Modified: ${comparison.summary.modified} URLs\n`;
  report += `- Unchanged: ${comparison.summary.unchanged} URLs\n\n`;

  if (comparison.addedUrls.length > 0) {
    report += '## Added URLs\n\n';
    comparison.addedUrls.forEach((entry) => {
      report += `- ${entry.loc}\n`;
    });
    report += '\n';
  }

  if (comparison.removedUrls.length > 0) {
    report += '## Removed URLs\n\n';
    comparison.removedUrls.forEach((entry) => {
      report += `- ${entry.loc}\n`;
    });
    report += '\n';
  }

  if (comparison.modifiedUrls.length > 0) {
    report += '## Modified URLs\n\n';
    comparison.modifiedUrls.forEach((item) => {
      report += `### ${item.url}\n\n`;
      item.changes.forEach((change) => {
        report += `- ${change}\n`;
      });
      report += '\n';
    });
  }

  return report;
}
