import type { SitemapEntry, ChangeFrequency } from '@/types/sitemap';

export interface SitemapStatistics {
  totalUrls: number;
  withLastModified: number;
  withChangeFreq: number;
  withPriority: number;
  changeFreqDistribution: Record<ChangeFrequency | 'none', number>;
  priorityDistribution: {
    high: number; // 0.8 - 1.0
    medium: number; // 0.5 - 0.79
    low: number; // 0.0 - 0.49
    none: number;
  };
  domainDistribution: Record<string, number>;
  protocolDistribution: {
    https: number;
    http: number;
  };
  mostRecentUpdate?: string;
  oldestUpdate?: string;
  averagePriority?: number;
}

export function analyzeSitemap(entries: SitemapEntry[]): SitemapStatistics {
  const stats: SitemapStatistics = {
    totalUrls: entries.length,
    withLastModified: 0,
    withChangeFreq: 0,
    withPriority: 0,
    changeFreqDistribution: {
      always: 0,
      hourly: 0,
      daily: 0,
      weekly: 0,
      monthly: 0,
      yearly: 0,
      never: 0,
      none: 0,
    },
    priorityDistribution: {
      high: 0,
      medium: 0,
      low: 0,
      none: 0,
    },
    domainDistribution: {},
    protocolDistribution: {
      https: 0,
      http: 0,
    },
  };

  let totalPriority = 0;
  let priorityCount = 0;
  const dates: Date[] = [];

  entries.forEach((entry) => {
    // Count fields
    if (entry.lastmod) {
      stats.withLastModified++;
      // `new Date` never throws, it returns Invalid Date, so the old try/catch
      // caught nothing and the bad value reached toISOString() below, which does
      // throw RangeError and took the whole Analytics tab down with it.
      const parsed = new Date(entry.lastmod);
      if (!Number.isNaN(parsed.getTime())) {
        dates.push(parsed);
      }
    }

    if (entry.changefreq) {
      stats.withChangeFreq++;
      stats.changeFreqDistribution[entry.changefreq]++;
    } else {
      stats.changeFreqDistribution.none++;
    }

    if (entry.priority !== undefined) {
      stats.withPriority++;
      totalPriority += entry.priority;
      priorityCount++;

      if (entry.priority >= 0.8) {
        stats.priorityDistribution.high++;
      } else if (entry.priority >= 0.5) {
        stats.priorityDistribution.medium++;
      } else {
        stats.priorityDistribution.low++;
      }
    } else {
      stats.priorityDistribution.none++;
    }

    // Analyze URL
    try {
      const url = new URL(entry.loc);

      // Domain distribution
      const domain = url.hostname;
      stats.domainDistribution[domain] = (stats.domainDistribution[domain] || 0) + 1;

      // Protocol distribution
      if (url.protocol === 'https:') {
        stats.protocolDistribution.https++;
      } else if (url.protocol === 'http:') {
        stats.protocolDistribution.http++;
      }
    } catch {
      // Invalid URL, skip
    }
  });

  // Calculate average priority
  if (priorityCount > 0) {
    stats.averagePriority = Math.round((totalPriority / priorityCount) * 100) / 100;
  }

  // Find most recent and oldest updates
  if (dates.length > 0) {
    dates.sort((a, b) => b.getTime() - a.getTime());
    stats.mostRecentUpdate = dates[0].toISOString().split('T')[0];
    stats.oldestUpdate = dates[dates.length - 1].toISOString().split('T')[0];
  }

  return stats;
}

export function getTopDomains(stats: SitemapStatistics, limit: number = 10): Array<{ domain: string; count: number; percentage: number }> {
  return Object.entries(stats.domainDistribution)
    .map(([domain, count]) => ({
      domain,
      count,
      // An empty sitemap would otherwise make every percentage NaN.
      percentage:
        stats.totalUrls === 0 ? 0 : Math.round((count / stats.totalUrls) * 100 * 10) / 10,
    }))
    .sort((a, b) => b.count - a.count)
    .slice(0, limit);
}
