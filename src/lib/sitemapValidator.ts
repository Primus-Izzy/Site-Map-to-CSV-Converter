import type { SitemapEntry } from '@/types/sitemap';

/*
 * Rule-based validation against the sitemaps.org protocol and Google's published
 * limits. Every finding is something observable in the file itself. Nothing is
 * inferred, scored by a model, or estimated. Checks that would need a live crawl
 * (does the URL return 200, is it canonical, is it indexed) are absent rather
 * than guessed at.
 */

export type Severity = 'error' | 'warning' | 'info';

export interface ValidationFinding {
  id: string;
  severity: Severity;
  title: string;
  detail: string;
  /** How many URLs the finding applies to. */
  count: number;
  /** A few offending URLs so the reader can spot-check. */
  samples: string[];
  /** Why it matters, in plain terms. */
  why: string;
}

export interface ValidationReport {
  findings: ValidationFinding[];
  errorCount: number;
  warningCount: number;
  checkedUrls: number;
}

// Protocol limit: 50,000 URLs per sitemap file.
const MAX_URLS_PER_SITEMAP = 50000;
const MAX_URL_LENGTH = 2048;
const SAMPLE_SIZE = 5;

const ISO_DATE = /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})?)?$/;

interface Bucket {
  count: number;
  samples: string[];
}

const bucket = (): Bucket => ({ count: 0, samples: [] });

function add(b: Bucket, url: string): void {
  b.count++;
  if (b.samples.length < SAMPLE_SIZE) b.samples.push(url);
}

export function validateSitemap(entries: SitemapEntry[]): ValidationReport {
  const findings: ValidationFinding[] = [];

  const notAbsolute = bucket();
  const insecure = bucket();
  const badLastmod = bucket();
  const tooLong = bucket();
  const withSpaces = bucket();
  const withFragment = bucket();
  const uppercaseHost = bucket();
  const duplicates = bucket();

  const seen = new Set<string>();
  const hosts = new Map<string, number>();
  const distinctPriorities = new Set<number>();
  let priorityUsed = 0;
  let lastmodPresent = 0;

  for (const entry of entries) {
    const loc = entry.loc;

    if (seen.has(loc)) add(duplicates, loc);
    else seen.add(loc);

    let parsed: URL | null = null;
    try {
      parsed = new URL(loc);
    } catch {
      add(notAbsolute, loc);
    }

    if (parsed) {
      if (parsed.protocol === 'http:') add(insecure, loc);
      if (parsed.hash) add(withFragment, loc);
      if (/[A-Z]/.test(parsed.hostname)) add(uppercaseHost, loc);
      hosts.set(parsed.hostname, (hosts.get(parsed.hostname) ?? 0) + 1);
    }

    if (loc.length > MAX_URL_LENGTH) add(tooLong, loc);
    if (/\s/.test(loc)) add(withSpaces, loc);

    if (entry.lastmod !== undefined) {
      lastmodPresent++;
      if (!ISO_DATE.test(entry.lastmod)) add(badLastmod, loc);
    }

    if (entry.priority !== undefined) {
      priorityUsed++;
      distinctPriorities.add(entry.priority);
    }
  }

  const push = (
    id: string,
    severity: Severity,
    title: string,
    b: Bucket,
    detail: string,
    why: string
  ) => {
    if (b.count === 0) return;
    findings.push({ id, severity, title, detail, why, count: b.count, samples: b.samples });
  };

  push(
    'not-absolute',
    'error',
    'Relative or malformed URLs',
    notAbsolute,
    `${notAbsolute.count} entries are not absolute URLs.`,
    'The protocol requires a fully qualified URL including protocol and host. Crawlers skip entries they cannot resolve.'
  );

  push(
    'url-too-long',
    'error',
    'URLs over 2,048 characters',
    tooLong,
    `${tooLong.count} URLs exceed the 2,048 character limit.`,
    'Entries longer than this are rejected by the protocol.'
  );

  push(
    'unescaped-space',
    'error',
    'URLs containing raw spaces',
    withSpaces,
    `${withSpaces.count} URLs contain an unescaped space.`,
    'Spaces must be percent-encoded as %20, otherwise the entry may be dropped.'
  );

  push(
    'bad-lastmod',
    'warning',
    'lastmod values that are not valid W3C dates',
    badLastmod,
    `${badLastmod.count} lastmod values do not parse as W3C datetime.`,
    'Google ignores a lastmod it cannot parse, so the freshness signal is wasted.'
  );

  push(
    'duplicate-url',
    'warning',
    'Duplicate URLs',
    duplicates,
    `${duplicates.count} URLs appear more than once.`,
    'Duplicates waste crawl budget and enlarge the file without adding coverage.'
  );

  push(
    'insecure-url',
    'warning',
    'URLs served over HTTP',
    insecure,
    `${insecure.count} URLs use http rather than https.`,
    'If the site redirects to https, each of these costs an extra round trip on every crawl.'
  );

  push(
    'has-fragment',
    'warning',
    'URLs containing a fragment',
    withFragment,
    `${withFragment.count} URLs include a # fragment.`,
    'Crawlers discard the fragment, so these collapse into duplicates of the base URL.'
  );

  push(
    'uppercase-host',
    'info',
    'Uppercase characters in the hostname',
    uppercaseHost,
    `${uppercaseHost.count} URLs have uppercase letters in the host.`,
    'Hostnames are case-insensitive, but some tooling treats these as distinct URLs.'
  );

  if (entries.length > MAX_URLS_PER_SITEMAP) {
    findings.push({
      id: 'too-many-urls',
      severity: 'error',
      title: 'Over 50,000 URLs in one sitemap',
      detail: `This sitemap holds ${entries.length.toLocaleString()} URLs.`,
      why: 'The protocol caps a single sitemap at 50,000 URLs. Split it and reference the parts from a sitemap index.',
      count: entries.length,
      samples: [],
    });
  }

  if (hosts.size > 1) {
    const list = [...hosts.entries()].sort((a, b) => b[1] - a[1]);
    findings.push({
      id: 'mixed-hosts',
      severity: 'warning',
      title: 'URLs span multiple hostnames',
      detail: `${hosts.size} different hostnames appear in this sitemap.`,
      why: 'A sitemap may normally only list URLs on its own host, unless cross-submission is configured in Search Console.',
      count: hosts.size,
      samples: list.slice(0, SAMPLE_SIZE).map(([host, n]) => `${host} (${n})`),
    });
  }

  if (priorityUsed > 0 && distinctPriorities.size === 1) {
    findings.push({
      id: 'uniform-priority',
      severity: 'info',
      title: 'Every URL has the same priority',
      detail: `All ${priorityUsed.toLocaleString()} priority values are identical.`,
      why: 'A uniform priority carries no information, and Google ignores the field, so it can be dropped.',
      count: priorityUsed,
      samples: [],
    });
  }

  if (entries.length > 0 && lastmodPresent === 0) {
    findings.push({
      id: 'no-lastmod',
      severity: 'warning',
      title: 'No lastmod dates anywhere',
      detail: 'Not one entry declares lastmod.',
      why: 'lastmod is the one hint in a sitemap Google actively uses. Without it, recrawl scheduling falls back to guesswork.',
      count: entries.length,
      samples: [],
    });
  }

  return {
    findings,
    errorCount: findings.filter((f) => f.severity === 'error').length,
    warningCount: findings.filter((f) => f.severity === 'warning').length,
    checkedUrls: entries.length,
  };
}
