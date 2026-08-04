import type { SitemapEntry } from '@/types/sitemap';

export interface MergeOptions {
  removeDuplicates: boolean;
  preferNewer: boolean; // For duplicates, prefer entry with newer lastmod
  sortByPriority: boolean;
}

export interface MergeResult {
  entries: SitemapEntry[];
  totalInputUrls: number;
  uniqueUrls: number;
  duplicatesRemoved: number;
  sources: string[];
}

export function mergeSitemaps(
  sitemaps: Array<{ entries: SitemapEntry[]; source: string }>,
  options: MergeOptions = {
    removeDuplicates: true,
    preferNewer: true,
    sortByPriority: false,
  }
): MergeResult {
  const urlMap = new Map<string, SitemapEntry>();
  const sources: string[] = [];
  let totalInputUrls = 0;

  sitemaps.forEach(({ entries, source }) => {
    sources.push(source);
    totalInputUrls += entries.length;

    entries.forEach((entry) => {
      const url = entry.loc;

      if (options.removeDuplicates) {
        const existing = urlMap.get(url);

        if (existing) {
          // Handle duplicate
          if (options.preferNewer && entry.lastmod && existing.lastmod) {
            const existingDate = new Date(existing.lastmod);
            const newDate = new Date(entry.lastmod);

            if (newDate > existingDate) {
              urlMap.set(url, {
                ...entry,
                sitemapSource: `${existing.sitemapSource}, ${source}`,
              });
            } else {
              // Keep existing but update source
              urlMap.set(url, {
                ...existing,
                sitemapSource: `${existing.sitemapSource}, ${source}`,
              });
            }
          } else {
            // Keep first occurrence but update source
            urlMap.set(url, {
              ...existing,
              sitemapSource: `${existing.sitemapSource}, ${source}`,
            });
          }
        } else {
          urlMap.set(url, {
            ...entry,
            sitemapSource: source,
          });
        }
      } else {
        // Don't remove duplicates, just add all entries
        const key = `${url}_${totalInputUrls}`;
        urlMap.set(key, {
          ...entry,
          sitemapSource: source,
        });
      }
    });
  });

  let entries = Array.from(urlMap.values());

  // Sort by priority if requested
  if (options.sortByPriority) {
    entries = entries.sort((a, b) => {
      const priorityA = a.priority ?? 0;
      const priorityB = b.priority ?? 0;
      return priorityB - priorityA;
    });
  }

  const uniqueUrls = entries.length;
  const duplicatesRemoved = totalInputUrls - uniqueUrls;

  return {
    entries,
    totalInputUrls,
    uniqueUrls,
    duplicatesRemoved,
    sources,
  };
}

export function splitSitemapByDomain(entries: SitemapEntry[]): Map<string, SitemapEntry[]> {
  const domainMap = new Map<string, SitemapEntry[]>();

  entries.forEach((entry) => {
    try {
      const url = new URL(entry.loc);
      const domain = url.hostname;

      if (!domainMap.has(domain)) {
        domainMap.set(domain, []);
      }

      domainMap.get(domain)!.push(entry);
    } catch {
      // Invalid URL, skip
    }
  });

  return domainMap;
}

export function splitSitemapBySize(
  entries: SitemapEntry[],
  maxUrlsPerSitemap: number = 50000
): SitemapEntry[][] {
  const chunks: SitemapEntry[][] = [];

  for (let i = 0; i < entries.length; i += maxUrlsPerSitemap) {
    chunks.push(entries.slice(i, i + maxUrlsPerSitemap));
  }

  return chunks;
}
