import type { SitemapEntry } from '@/types/sitemap';
import { rawHostHasUppercase, rawDefaultPort } from '@/lib/urlParts';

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

export interface NormalizeChange {
  from: string;
  to: string;
  reasons: string[];
}

export interface NormalizeResult {
  entries: SitemapEntry[];
  /** The first MAX_LISTED_CHANGES rewrites, for display. */
  changed: NormalizeChange[];
  /** Every rewrite, including those beyond the displayed list. */
  changedCount: number;
  duplicatesRemoved: number;
  /** Entries left untouched because they could not be parsed as URLs. */
  unparseable: string[];
}

const MAX_LISTED_CHANGES = 500;

/** Applies `edit` to the host-and-port part of the URL exactly as written. */
function editRawAuthority(loc: string, edit: (hostAndPort: string) => string): string {
  const schemeEnd = loc.indexOf('://');
  if (schemeEnd === -1) return loc;
  const start = schemeEnd + 3;
  let end = loc.length;
  for (let i = start; i < loc.length; i++) {
    if ('/?#\\'.includes(loc[i])) {
      end = i;
      break;
    }
  }
  const authority = loc.slice(start, end);
  const at = authority.lastIndexOf('@');
  return loc.slice(0, start) + authority.slice(0, at + 1) + edit(authority.slice(at + 1)) + loc.slice(end);
}

/**
 * Serialises a URL with an explicit port. The URL API cannot represent a port
 * equal to the scheme's default, so keeping one means writing it back by hand.
 */
function serializeWithPort(url: URL, port: string): string {
  const userinfo = url.username ? `${url.username}${url.password ? `:${url.password}` : ''}@` : '';
  return `${url.protocol}//${userinfo}${url.hostname}:${port}${url.pathname}${url.search}${url.hash}`;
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
  const hostHadUppercase = rawHostHasUppercase(loc);
  // The parser drops a default port on its own, so whether the source carried
  // one is read from the original string. Reading url.port could never fire.
  const defaultPort = rawDefaultPort(loc);

  if (options.lowercaseHost && hostHadUppercase) {
    reasons.push('lowercased the host');
  }

  if (options.forceHttps && url.protocol === 'http:') {
    url.protocol = 'https:';
    reasons.push('switched to https');
  }

  if (options.stripDefaultPort && defaultPort) {
    reasons.push('removed the default port');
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

  // No selected rule applies, so the URL comes back exactly as written.
  // Serialising it regardless used to rewrite it silently: a slash after a
  // bare domain, spaces encoded, a default port dropped, with no reason shown.
  if (reasons.length === 0) return { url: loc, reasons };

  const keepPort = defaultPort !== null && !options.stripDefaultPort;
  const output = keepPort ? serializeWithPort(url, defaultPort) : url.toString();

  // Writing a URL out puts it in standard form, which can change more than
  // the rules above asked for. When it does, that is listed too.
  const original = new URL(loc);
  const standardOriginal = keepPort ? serializeWithPort(original, defaultPort) : original.toString();
  const explainedOriginal = editRawAuthority(loc, (hostAndPort) => {
    let edited = hostAndPort;
    if (options.lowercaseHost && hostHadUppercase) edited = edited.toLowerCase();
    if (defaultPort && options.stripDefaultPort) edited = edited.replace(/:\d+$/, '');
    return edited;
  });
  if (standardOriginal !== explainedOriginal) {
    reasons.push('wrote the URL in standard form');
  }

  return { url: output, reasons };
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
  let changedCount = 0;

  for (const entry of entries) {
    const normalized = normalizeUrl(entry.loc, options);

    if (!normalized) {
      // Left exactly as found: rewriting something we cannot parse would be
      // guessing, and the validator already reports it separately.
      unparseable.push(entry.loc);
      result.push(entry);
      continue;
    }

    if (normalized.reasons.length > 0) {
      changedCount++;
      if (changed.length < MAX_LISTED_CHANGES) {
        changed.push({ from: entry.loc, to: normalized.url, reasons: normalized.reasons });
      }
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

  return { entries: result, changed, changedCount, duplicatesRemoved, unparseable };
}
