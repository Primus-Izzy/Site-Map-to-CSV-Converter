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

/** Parses a lastmod, returning null rather than an Invalid Date. */
function toTime(value: string | undefined): number | null {
  if (!value) return null;
  const time = new Date(value).getTime();
  return Number.isNaN(time) ? null : time;
}

/**
 * Combines two entries for the same URL, keeping the richer value for each field
 * rather than discarding one side wholesale. Merging used to pick a winner with
 * a spread, so any images, hreflang alternates, video or news the winner lacked
 * were silently lost even though the other file supplied them.
 */
function combineEntries(
  winner: SitemapEntry,
  loser: SitemapEntry,
  sitemapSource: string
): SitemapEntry {
  const images = [...(winner.images ?? []), ...(loser.images ?? [])];
  const alternates = [...(winner.alternates ?? []), ...(loser.alternates ?? [])];

  const uniqueImages = images.filter(
    (image, index) => images.findIndex((other) => other.loc === image.loc) === index
  );
  const uniqueAlternates = alternates.filter(
    (alt, index) => alternates.findIndex((other) => other.hreflang === alt.hreflang) === index
  );

  return {
    loc: winner.loc,
    lastmod: winner.lastmod ?? loser.lastmod,
    changefreq: winner.changefreq ?? loser.changefreq,
    priority: winner.priority ?? loser.priority,
    images: uniqueImages.length > 0 ? uniqueImages : undefined,
    alternates: uniqueAlternates.length > 0 ? uniqueAlternates : undefined,
    video: winner.video ?? loser.video,
    news: winner.news ?? loser.news,
    sitemapSource,
  };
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
  // A per-entry counter. The old key used totalInputUrls, which advances once
  // per file, so every entry in the same file collided and duplicates within a
  // single file were dropped even with removeDuplicates off.
  let sequence = 0;

  sitemaps.forEach(({ entries, source }) => {
    sources.push(source);
    totalInputUrls += entries.length;

    entries.forEach((entry) => {
      const url = entry.loc;
      sequence++;

      if (!options.removeDuplicates) {
        urlMap.set(`${url}#${sequence}`, { ...entry, sitemapSource: source });
        return;
      }

      const existing = urlMap.get(url);
      if (!existing) {
        urlMap.set(url, { ...entry, sitemapSource: source });
        return;
      }

      const combinedSource = existing.sitemapSource
        ? `${existing.sitemapSource}, ${source}`
        : source;

      let winner = existing;
      let loser = entry;

      if (options.preferNewer) {
        const existingTime = toTime(existing.lastmod);
        const incomingTime = toTime(entry.lastmod);

        // An entry that carries a date beats one that carries none. The old rule
        // required both sides to have a date, so a dated entry lost to a
        // dateless one purely because it arrived second.
        if (incomingTime !== null && existingTime === null) {
          winner = entry;
          loser = existing;
        } else if (incomingTime !== null && existingTime !== null && incomingTime > existingTime) {
          winner = entry;
          loser = existing;
        }
      }

      urlMap.set(url, combineEntries(winner, loser, combinedSource));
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
