import { XMLParser, XMLValidator } from 'fast-xml-parser';
import type {
  SitemapEntry,
  SitemapIndexEntry,
  ParseResult,
  SitemapImage,
  SitemapAlternate,
  SitemapVideo,
  SitemapNews,
} from '@/types/sitemap';

// Next applies basePath to routing and static assets, but NOT to fetch() calls in
// client code. Behind a sub-path a bare '/api/...' would hit the domain root and
// miss the app entirely, so the prefix is applied here.
const BASE_PATH = (process.env.NEXT_PUBLIC_BASE_PATH || '').replace(/\/$/, '');
export const API_FETCH_SITEMAP = `${BASE_PATH}/api/fetch-sitemap`;

function positiveInt(raw: string | undefined, fallback: number): number {
  const value = Number(raw);
  return Number.isInteger(value) && value > 0 ? value : fallback;
}

const MAX_SITEMAPS = positiveInt(process.env.NEXT_PUBLIC_MAX_SITEMAPS, 50);
const MAX_ENTRIES = positiveInt(process.env.NEXT_PUBLIC_MAX_ENTRIES, 250000);
const CONCURRENT_LIMIT = 5;
// A sitemap index listing another index is outside the protocol, but common
// enough in the wild to follow. Three levels is far more than any real site
// uses; the MAX_SITEMAPS ceiling bounds the total regardless.
const MAX_INDEX_DEPTH = 3;

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  textNodeName: '#text',
  // Keep every value a string. Otherwise a <priority>0.80</priority> becomes a
  // number and a <lastmod>2024</lastmod> silently changes shape downstream.
  parseTagValue: false,
  parseAttributeValue: false,
  trimValues: true,
  processEntities: true,
  htmlEntities: false,
});

/**
 * fast-xml-parser returns a string for a plain element, but an object shaped
 * `{ '#text': value, '@_attr': ... }` when the element carries attributes, and
 * an array when the tag repeats. Everything downstream assumes a string.
 */
function toText(value: unknown): string | undefined {
  if (value === null || value === undefined) return undefined;
  if (typeof value === 'string') return value.trim() || undefined;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (Array.isArray(value)) return toText(value[0]);
  if (typeof value === 'object') {
    return toText((value as Record<string, unknown>)['#text']);
  }
  return undefined;
}

function toArray<T>(value: T | T[] | undefined | null): T[] {
  if (value === null || value === undefined) return [];
  return Array.isArray(value) ? value : [value];
}

const VALID_CHANGEFREQ = new Set([
  'always',
  'hourly',
  'daily',
  'weekly',
  'monthly',
  'yearly',
  'never',
]);

function toPriority(value: unknown): number | undefined {
  const text = toText(value);
  if (text === undefined) return undefined;
  const parsed = parseFloat(text);
  if (Number.isNaN(parsed) || parsed < 0 || parsed > 1) return undefined;
  return parsed;
}

function toChangefreq(value: unknown): SitemapEntry['changefreq'] {
  const text = toText(value)?.toLowerCase();
  if (text && VALID_CHANGEFREQ.has(text)) {
    return text as SitemapEntry['changefreq'];
  }
  return undefined;
}


/*
 * Extended schemas. Namespace prefixes are conventional, not guaranteed, so each
 * lookup tries the common prefix and the bare local name. Anything absent stays
 * undefined rather than becoming an empty array, so exports can tell "no images"
 * from "this sitemap does not use the image schema".
 */
function pick(node: Record<string, unknown>, ...names: string[]): unknown {
  for (const name of names) {
    if (node[name] !== undefined) return node[name];
  }
  return undefined;
}

function parseImages(url: Record<string, unknown>): SitemapImage[] | undefined {
  const raw = toArray<any>(pick(url, 'image:image', 'image'));
  if (raw.length === 0) return undefined;

  const images: SitemapImage[] = [];
  for (const item of raw) {
    // <image:image> wraps a <image:loc>, but some generators emit a bare string.
    const loc = typeof item === 'string' ? item : toText(pick(item ?? {}, 'image:loc', 'loc'));
    if (!loc) continue;
    images.push({
      loc,
      title: toText(pick(item ?? {}, 'image:title', 'title')),
      caption: toText(pick(item ?? {}, 'image:caption', 'caption')),
    });
  }
  return images.length > 0 ? images : undefined;
}

function parseAlternates(url: Record<string, unknown>): SitemapAlternate[] | undefined {
  const raw = toArray<any>(pick(url, 'xhtml:link', 'link'));
  if (raw.length === 0) return undefined;

  const alternates: SitemapAlternate[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const rel = toText(item['@_rel']);
    if (rel && rel.toLowerCase() !== 'alternate') continue;
    const hreflang = toText(item['@_hreflang']);
    const href = toText(item['@_href']);
    if (!hreflang || !href) continue;
    alternates.push({ hreflang, href });
  }
  return alternates.length > 0 ? alternates : undefined;
}

function parseVideo(url: Record<string, unknown>): SitemapVideo | undefined {
  const item = toArray<any>(pick(url, 'video:video', 'video'))[0];
  if (!item || typeof item !== 'object') return undefined;

  const durationText = toText(pick(item, 'video:duration', 'duration'));
  const duration = durationText ? parseInt(durationText, 10) : undefined;

  const video: SitemapVideo = {
    title: toText(pick(item, 'video:title', 'title')),
    thumbnailLoc: toText(pick(item, 'video:thumbnail_loc', 'thumbnail_loc')),
    contentLoc: toText(pick(item, 'video:content_loc', 'content_loc')),
    duration: duration !== undefined && !Number.isNaN(duration) ? duration : undefined,
  };
  return Object.values(video).some((v) => v !== undefined) ? video : undefined;
}

function parseNews(url: Record<string, unknown>): SitemapNews | undefined {
  const item = toArray<any>(pick(url, 'news:news', 'news'))[0];
  if (!item || typeof item !== 'object') return undefined;

  const publication = toArray<any>(pick(item, 'news:publication', 'publication'))[0] ?? {};
  const news: SitemapNews = {
    title: toText(pick(item, 'news:title', 'title')),
    publicationDate: toText(pick(item, 'news:publication_date', 'publication_date')),
    publicationName: toText(pick(publication, 'news:name', 'name')),
    language: toText(pick(publication, 'news:language', 'language')),
  };
  return Object.values(news).some((v) => v !== undefined) ? news : undefined;
}

/**
 * A plain-text sitemap: one absolute URL per line, which the sitemaps.org
 * protocol allows as an alternative to XML. The uploader accepts .txt, so
 * without this the file was read and then rejected as "not a sitemap".
 */
export function parseUrlList(content: string): ParseResult {
  const errors: string[] = [];
  const entries: SitemapEntry[] = [];
  const seen = new Set<string>();
  let invalid = 0;

  const lines = content.split(/\r?\n/);
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;

    try {
      const url = new URL(line);
      if (url.protocol !== 'http:' && url.protocol !== 'https:') {
        invalid++;
        continue;
      }
    } catch {
      invalid++;
      continue;
    }

    if (seen.has(line)) continue;
    seen.add(line);
    entries.push({ loc: line });

    if (entries.length >= MAX_ENTRIES) {
      errors.push(`Stopped after ${MAX_ENTRIES} URLs to keep the browser responsive.`);
      break;
    }
  }

  if (invalid > 0) {
    errors.push(`Skipped ${invalid} line${invalid === 1 ? '' : 's'} that were not http or https URLs.`);
  }
  if (entries.length === 0 && invalid === 0) {
    errors.push('No URLs found. A text sitemap needs one absolute URL per line.');
  }

  return { entries, isSitemapIndex: false, errors, totalUrls: entries.length };
}

/** Picks the right parser from the file's shape rather than its extension. */
export function parseSitemapFile(content: string, _filename?: string): ParseResult {
  // trimStart also drops a byte order mark, so a BOM-prefixed file still
  // counts as XML. The extension is not consulted: a .xml file holding a plain
  // URL list is still a URL list.
  return content.trimStart().startsWith('<') ? parseSitemap(content) : parseUrlList(content);
}

export function parseSitemap(xmlContent: string): ParseResult {
  const errors: string[] = [];
  let entries: SitemapEntry[] = [];
  let isSitemapIndex = false;

  if (typeof xmlContent !== 'string' || !xmlContent.trim()) {
    return { entries: [], isSitemapIndex: false, errors: ['The file is empty'], totalUrls: 0 };
  }

  // The parser below is lenient: an unclosed tag still yields entries. Search
  // engines are not lenient, so a file that is not well-formed XML is reported,
  // with where it breaks, even when entries can be recovered from it.
  const wellFormed = XMLValidator.validate(xmlContent);
  const notWellFormed =
    wellFormed === true
      ? null
      : `The XML is not well-formed (line ${wellFormed.err.line}, column ${wellFormed.err.col}): ${wellFormed.err.msg}`;

  try {
    const parsed = parser.parse(xmlContent);
    let skippedInvalid = 0;

    if (parsed.sitemapindex) {
      isSitemapIndex = true;
      const sitemaps = toArray<any>(parsed.sitemapindex.sitemap);

      const mapped: SitemapIndexEntry[] = [];
      for (const sitemap of sitemaps) {
        const loc = toText(sitemap?.loc);
        if (!loc) {
          skippedInvalid++;
          continue;
        }
        mapped.push({ loc, lastmod: toText(sitemap?.lastmod) });
      }

      if (mapped.length > MAX_SITEMAPS) {
        errors.push(
          `This index lists ${mapped.length} sitemaps; only the first ${MAX_SITEMAPS} will be fetched.`
        );
      }

      entries = mapped.slice(0, MAX_SITEMAPS).map((sitemap) => ({
        loc: sitemap.loc,
        lastmod: sitemap.lastmod,
      }));
    } else if (parsed.urlset) {
      const urls = toArray<any>(parsed.urlset.url);

      for (const url of urls) {
        const loc = toText(url?.loc);
        if (!loc) {
          skippedInvalid++;
          continue;
        }
        const node = (url ?? {}) as Record<string, unknown>;
        entries.push({
          loc,
          lastmod: toText(url?.lastmod),
          changefreq: toChangefreq(url?.changefreq),
          priority: toPriority(url?.priority),
          images: parseImages(node),
          alternates: parseAlternates(node),
          video: parseVideo(node),
          news: parseNews(node),
        });
        if (entries.length >= MAX_ENTRIES) {
          errors.push(`Stopped after ${MAX_ENTRIES} URLs to keep the browser responsive.`);
          break;
        }
      }
    } else {
      errors.push(
        'This does not look like a sitemap: the root element must be <urlset> or <sitemapindex>.'
      );
    }

    if (skippedInvalid > 0) {
      errors.push(`Skipped ${skippedInvalid} entr${skippedInvalid === 1 ? 'y' : 'ies'} with no <loc> value.`);
    }
  } catch (error) {
    errors.push(
      `Could not parse the XML: ${error instanceof Error ? error.message : 'unknown error'}`
    );
  }

  if (notWellFormed) {
    errors.unshift(
      entries.length > 0
        ? `${notWellFormed} Search engines reject a file like this; the ${entries.length} entries shown were recovered by a lenient parser.`
        : `${notWellFormed} Search engines reject a file like this.`
    );
  }

  return {
    entries,
    isSitemapIndex,
    errors,
    totalUrls: entries.length,
  };
}

class RateLimitedError extends Error {
  retryAfterSeconds: number;
  constructor(retryAfterSeconds: number) {
    super('Rate limited');
    this.name = 'RateLimitedError';
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export async function fetchAndParseSitemap(url: string): Promise<ParseResult> {
  const errors: string[] = [];

  try {
    const response = await fetch(API_FETCH_SITEMAP, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url }),
    });

    let data: { success?: boolean; data?: string; error?: string };
    try {
      data = await response.json();
    } catch {
      return {
        entries: [],
        isSitemapIndex: false,
        errors: [`Server returned an unreadable response (HTTP ${response.status})`],
        totalUrls: 0,
      };
    }

    if (response.status === 429) {
      const retryAfter = parseInt(response.headers.get('retry-after') || '5', 10);
      throw new RateLimitedError(Number.isFinite(retryAfter) ? retryAfter : 5);
    }

    if (!response.ok || !data.success || !data.data) {
      errors.push(data.error || `Failed to fetch sitemap (HTTP ${response.status})`);
      return { entries: [], isSitemapIndex: false, errors, totalUrls: 0 };
    }

    // The same shape detection as an upload: a text URL list served by URL
    // used to go straight to the XML parser and fail.
    return parseSitemapFile(data.data, url);
  } catch (error) {
    if (error instanceof RateLimitedError) throw error;
    errors.push(
      `Could not reach the server: ${error instanceof Error ? error.message : 'unknown error'}`
    );
    return { entries: [], isSitemapIndex: false, errors, totalUrls: 0 };
  }
}

/**
 * A sitemap index fans one user action out into one request per child, and those
 * requests go through the same rate-limited endpoint. A 50 part index therefore
 * trips the limit partway through. Waiting for the window to reset is better
 * than reporting most of the URLs as missing.
 */
async function fetchChildWithRetry(
  url: string,
  onWait: (seconds: number) => void
): Promise<{ result: ParseResult; rateLimited: boolean }> {
  let rateLimited = false;

  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      return { result: await fetchAndParseSitemap(url), rateLimited };
    } catch (error) {
      if (!(error instanceof RateLimitedError)) throw error;
      rateLimited = true;
      const wait = Math.min(error.retryAfterSeconds, 65);
      onWait(wait);
      await sleep(wait * 1000 + 250);
    }
  }

  return {
    result: {
      entries: [],
      isSitemapIndex: false,
      errors: ['Still rate limited after waiting. Try again in a minute.'],
      totalUrls: 0,
    },
    rateLimited: true,
  };
}

export async function fetchSitemapIndex(
  indexResult: ParseResult,
  onProgress?: (completed: number, total: number, waitingSeconds?: number) => void
): Promise<ParseResult> {
  const errors: string[] = [...indexResult.errors];
  const allEntries: SitemapEntry[] = [];

  // Breadth-first over the index and any indexes nested inside it. `seen`
  // stops an index that lists itself, or two that list each other, from
  // looping; MAX_SITEMAPS caps how many child files are fetched in total.
  const queue = indexResult.entries
    .slice(0, MAX_SITEMAPS)
    .map((entry) => ({ url: entry.loc, depth: 1 }));
  const seen = new Set(queue.map((item) => item.url));
  let attempted = 0;
  let failed = 0;
  let completed = 0;
  let notFetched = 0;
  let truncated = false;
  let rateLimited = false;

  const total = () => attempted + queue.length;

  while (queue.length > 0 && !truncated) {
    const room = MAX_SITEMAPS - attempted;
    if (room <= 0) {
      notFetched = queue.length;
      errors.push(
        `Stopped after fetching ${MAX_SITEMAPS} sitemaps; ${queue.length} more were not fetched.`
      );
      queue.length = 0;
      break;
    }

    const batch = queue.splice(0, Math.min(CONCURRENT_LIMIT, room));
    attempted += batch.length;
    const results = await Promise.allSettled(
      batch.map((item) =>
        fetchChildWithRetry(item.url, (seconds) => onProgress?.(completed, total(), seconds))
      )
    );

    results.forEach((result, batchIndex) => {
      const { url, depth } = batch[batchIndex];
      completed++;

      if (result.status !== 'fulfilled') {
        failed++;
        errors.push(`Failed to fetch ${url}: ${result.reason}`);
        return;
      }

      const { result: parseResult, rateLimited: hitLimit } = result.value;
      if (hitLimit) rateLimited = true;

      if (parseResult.isSitemapIndex) {
        // Its entries are sitemaps, not pages: follow them rather than listing
        // the child sitemap URLs as if they were pages of the site.
        if (depth >= MAX_INDEX_DEPTH) {
          failed++;
          errors.push(`${url} is a sitemap index nested ${depth} levels deep; it was not followed.`);
          return;
        }
        const children = parseResult.entries.map((entry) => entry.loc).filter((loc) => !seen.has(loc));
        for (const loc of children) {
          seen.add(loc);
          queue.push({ url: loc, depth: depth + 1 });
        }
        errors.push(
          `${url} is itself a sitemap index. Its ${children.length} sitemap${children.length === 1 ? '' : 's'} ${children.length === 1 ? 'was' : 'were'} followed, but Google does not support sitemap indexes inside an index.`
        );
        return;
      }

      if (parseResult.errors.length > 0) {
        errors.push(`${url}: ${parseResult.errors.join('; ')}`);
        if (parseResult.entries.length === 0) failed++;
      }

      for (const entry of parseResult.entries) {
        if (allEntries.length >= MAX_ENTRIES) {
          truncated = true;
          break;
        }
        allEntries.push({ ...entry, sitemapSource: url });
      }
    });

    onProgress?.(completed, total());
  }

  if (truncated) {
    errors.push(`Stopped after ${MAX_ENTRIES} URLs to keep the browser responsive.`);
  }

  const totalSitemaps = attempted + notFetched;
  const retrieved = attempted - failed;
  const incomplete = retrieved < totalSitemaps;
  if (incomplete) {
    errors.push(
      `Only ${retrieved} of ${totalSitemaps} referenced sitemaps were retrieved, so this result is incomplete.`
    );
  }

  return {
    entries: allEntries,
    isSitemapIndex: true,
    errors,
    totalUrls: allEntries.length,
    partial: incomplete ? { fetched: retrieved, total: totalSitemaps, rateLimited } : undefined,
  };
}
