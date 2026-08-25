import type { SitemapEntry } from '@/types/sitemap';

/*
 * Mechanical clean-up of a URL set.
 *
 * The validator already reports duplicates, fragments, uppercase hosts and
 * trailing-slash inconsistency, but reporting a problem the tool could fix is
 * only half an answer. Every rule here is opt-in and reversible in the sense
 * that the original file is untouched: the result is a new set to export.
 *
 * Nothing here guesses. Each rule is a documented equivalence, and the two that
 * are not always safe (forcing https, stripping the trailing slash) are off by
 * default because only the site owner knows whether the variants are equivalent.
 */

export interface NormalizeOptions {
  /**
   * Report when the host had uppercase letters. The URL parser lowercases the
   * host itself, so this cannot change the output; it exists so the reader is
   * told their source file was inconsistent, which is what the validator flags.
   */
  lowercaseHost: boolean;
  /** Drop the #fragment. Safe: crawlers discard it anyway. */
  stripFragment: boolean;
  /** Remove a default :80 or :443. Safe: the port is implied by the scheme. */
  stripDefaultPort: boolean;
  /** Remove known tracking parameters. */
  stripTrackingParams: boolean;
  /** Sort the remaining query parameters so equivalent URLs collapse. */
  sortQueryParams: boolean;
  /** Remove a trailing slash from non-root paths. Not always equivalent. */
  stripTrailingSlash: boolean;
  /** Rewrite http to https. Only correct if the site actually serves https. */
  forceHttps: boolean;
  /** Drop entries that become identical after the rules above. */
  removeDuplicates: boolean;
}

export const DEFAULT_NORMALIZE_OPTIONS: NormalizeOptions = {
  lowercaseHost: true,
  stripFragment: true,
  stripDefaultPort: true,
  stripTrackingParams: true,
  sortQueryParams: false,
  stripTrailingSlash: false,
  forceHttps: false,
  removeDuplicates: true,
};

/** Parameters that identify a campaign or a session, never a distinct page. */
const TRACKING_PARAMS = [
  /^utm_/i,
  /^gclid$/i,
  /^gbraid$/i,
  /^wbraid$/i,
  /^dclid$/i,
  /^fbclid$/i,
  /^msclkid$/i,
  /^mc_(cid|eid)$/i,
  /^igshid$/i,
  /^ttclid$/i,
  /^twclid$/i,
  /^ref$/i,
  /^referrer$/i,
  /^source$/i,
  /^sessionid$/i,
  /^phpsessid$/i,
  /^_ga$/i,
  /^yclid$/i,
];

const isTracking = (name: string) => TRACKING_PARAMS.some((pattern) => pattern.test(name));

/**
 * True when the authority in the ORIGINAL string carried uppercase letters.
 * Read by position rather than by searching for the parsed hostname, because
 * the parser has already lowercased it and so it will not be found.
 */
function rawAuthorityHasUppercase(loc: string): boolean {
  const schemeEnd = loc.indexOf('://');
  if (schemeEnd === -1) return false;
  const authorityStart = schemeEnd + 3;

  let authorityEnd = loc.length;
  for (let i = authorityStart; i < loc.length; i++) {
    const char = loc[i];
    if (char === '/' || char === '?' || char === '#') {
      authorityEnd = i;
      break;
    }
  }

  // Userinfo is stripped elsewhere and its case is significant, so only the
  // host portion after any '@' is considered.
  const authority = loc.slice(authorityStart, authorityEnd);
  const host = authority.slice(authority.lastIndexOf('@') + 1);
  return /[A-Z]/.test(host);
}

export interface NormalizeChange {
  from: string;
  to: string;
  reasons: string[];
}

export interface NormalizeResult {
  entries: SitemapEntry[];
  changed: NormalizeChange[];
  duplicatesRemoved: number;
  /** Entries left untouched because they could not be parsed as URLs. */
  unparseable: string[];
}

export function normalizeUrl(
  loc: string,
  options: NormalizeOptions
): { url: string; reasons: string[] } | null {
  let url: URL;
  try {
    url = new URL(loc);
  } catch {
    return null;
  }

  const reasons: string[] = [];

  if (options.lowercaseHost && rawAuthorityHasUppercase(loc)) {
    // The parser lowercases the host on its own, so the output is already
    // correct. Reporting it tells the reader their source file was inconsistent,
    // which is the thing the validator flags.
    reasons.push('lowercased the host');
  }

  if (options.forceHttps && url.protocol === 'http:') {
    url.protocol = 'https:';
    reasons.push('switched to https');
  }

  if (options.stripDefaultPort) {
    const isDefault =
      (url.protocol === 'https:' && url.port === '443') ||
      (url.protocol === 'http:' && url.port === '80');
    if (isDefault) {
      url.port = '';
      reasons.push('removed the default port');
    }
  }

  if (options.stripFragment && url.hash) {
    url.hash = '';
    reasons.push('removed the fragment');
  }

  if (options.stripTrackingParams && url.search) {
    const params = url.searchParams;
    const removed: string[] = [];
    for (const name of [...params.keys()]) {
      if (isTracking(name)) {
        params.delete(name);
        removed.push(name);
      }
    }
    if (removed.length > 0) {
      reasons.push(`removed ${removed.join(', ')}`);
    }
  }

  if (options.sortQueryParams && url.search) {
    const before = url.searchParams.toString();
    url.searchParams.sort();
    if (url.searchParams.toString() !== before) {
      reasons.push('sorted the query parameters');
    }
  }

  if (options.stripTrailingSlash && url.pathname !== '/' && url.pathname.endsWith('/')) {
    url.pathname = url.pathname.replace(/\/+$/, '');
    reasons.push('removed the trailing slash');
  }

  return { url: url.toString(), reasons };
}

export function normalizeEntries(
  entries: SitemapEntry[],
  options: NormalizeOptions = DEFAULT_NORMALIZE_OPTIONS
): NormalizeResult {
  const result: SitemapEntry[] = [];
  const changed: NormalizeChange[] = [];
  const unparseable: string[] = [];
  const seen = new Map<string, number>();
  let duplicatesRemoved = 0;

  for (const entry of entries) {
    const normalized = normalizeUrl(entry.loc, options);

    if (!normalized) {
      // Left exactly as found: rewriting something we cannot parse would be
      // guessing, and the validator already reports it separately.
      unparseable.push(entry.loc);
      result.push(entry);
      continue;
    }

    if (normalized.reasons.length > 0 && changed.length < 500) {
      changed.push({ from: entry.loc, to: normalized.url, reasons: normalized.reasons });
    }

    const next: SitemapEntry = { ...entry, loc: normalized.url };

    if (options.removeDuplicates) {
      const existingIndex = seen.get(normalized.url);
      if (existingIndex !== undefined) {
        duplicatesRemoved++;
        // Keep the richer of the two rather than whichever came first.
        const existing = result[existingIndex];
        result[existingIndex] = {
          ...existing,
          lastmod: existing.lastmod ?? next.lastmod,
          changefreq: existing.changefreq ?? next.changefreq,
          priority: existing.priority ?? next.priority,
          images: existing.images ?? next.images,
          alternates: existing.alternates ?? next.alternates,
          video: existing.video ?? next.video,
          news: existing.news ?? next.news,
        };
        continue;
      }
      seen.set(normalized.url, result.length);
    }

    result.push(next);
  }

  return { entries: result, changed, duplicatesRemoved, unparseable };
}
