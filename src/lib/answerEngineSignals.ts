import type { SitemapEntry } from '@/types/sitemap';

/*
 * Structural signals relevant to generative and answer engines (GEO/AEO).
 *
 * Scope, stated plainly because it is easy to oversell this: a sitemap lists
 * URLs and metadata. It does not contain page content. Nothing here inspects
 * headings, schema.org markup, or copy, so nothing here can tell you whether a
 * page will be cited by an AI answer engine. What it can do is read the shape of
 * the URL set and report patterns that correlate with answerable content:
 * question-shaped slugs, freshness, depth, language coverage and image coverage.
 *
 * Every number below is a count or a percentage of the URLs in the file. There
 * are no model scores and no simulated metrics.
 */

/** Slug prefixes and infixes that indicate an explicitly answerable page. */
const QUESTION_MARKERS = [
  'how-to',
  'how-do',
  'how-does',
  'how-can',
  'what-is',
  'what-are',
  'what-does',
  'why-is',
  'why-do',
  'when-to',
  'when-should',
  'where-to',
  'which-is',
  'can-you',
  'can-i',
  'do-i',
  'is-it',
  'guide',
  'tutorial',
  'faq',
  'vs',
  'best',
  'checklist',
  'examples',
];

export interface AnswerEngineSignal {
  id: string;
  label: string;
  /** Count of URLs matching, and the share of all URLs. */
  count: number;
  percentage: number;
  /** What the number means, and what it does not. */
  note: string;
}

export interface AnswerEngineReport {
  totalUrls: number;
  signals: AnswerEngineSignal[];
  questionUrls: string[];
  staleUrls: string[];
  deepUrls: string[];
  /** Months used as the freshness cutoff. */
  freshnessMonths: number;
}

function pathDepth(url: URL): number {
  return url.pathname.split('/').filter(Boolean).length;
}

/** True when a slug reads as words rather than an opaque identifier. */
function isDescriptiveSlug(url: URL): boolean {
  const segments = url.pathname.split('/').filter(Boolean);
  if (segments.length === 0) return true; // the home page needs no slug
  const last = segments[segments.length - 1].replace(/\.(html?|php|aspx?)$/i, '');
  if (!last) return true;
  if (/^\d+$/.test(last)) return false; // /article/48213
  if (/^[0-9a-f]{8,}$/i.test(last)) return false; // hashes and GUID fragments
  return /[a-z]{3,}/i.test(last);
}

const DEEP_THRESHOLD = 4;

export function analyzeAnswerEngineSignals(
  entries: SitemapEntry[],
  freshnessMonths = 12
): AnswerEngineReport {
  const total = entries.length;

  const questionUrls: string[] = [];
  const staleUrls: string[] = [];
  const deepUrls: string[] = [];

  let descriptive = 0;
  let questionCount = 0;
  let deepCount = 0;
  let withLastmod = 0;
  let fresh = 0;
  let withAlternates = 0;
  let withImages = 0;

  const cutoff = new Date();
  cutoff.setMonth(cutoff.getMonth() - freshnessMonths);

  for (const entry of entries) {
    let url: URL | null = null;
    try {
      url = new URL(entry.loc);
    } catch {
      continue;
    }

    const slug = url.pathname.toLowerCase();
    if (QUESTION_MARKERS.some((m) => slug.includes(`/${m}`) || slug.includes(`-${m}-`))) {
      questionCount++;
      if (questionUrls.length < 100) questionUrls.push(entry.loc);
    }

    if (isDescriptiveSlug(url)) descriptive++;

    if (pathDepth(url) > DEEP_THRESHOLD) {
      deepCount++;
      if (deepUrls.length < 100) deepUrls.push(entry.loc);
    }

    if (entry.lastmod) {
      const when = new Date(entry.lastmod);
      if (!Number.isNaN(when.getTime())) {
        withLastmod++;
        if (when >= cutoff) fresh++;
        else if (staleUrls.length < 100) staleUrls.push(entry.loc);
      }
    }

    if (entry.alternates && entry.alternates.length > 0) withAlternates++;
    if (entry.images && entry.images.length > 0) withImages++;
  }

  const pct = (n: number) => (total === 0 ? 0 : Math.round((n / total) * 1000) / 10);

  const signals: AnswerEngineSignal[] = [
    {
      id: 'question-shaped',
      label: 'Question-shaped URLs',
      count: questionCount,
      percentage: pct(questionCount),
      note: 'Slugs containing patterns such as how-to, what-is, guide or vs. These map directly onto the queries answer engines are asked. This reads the URL only, not the page.',
    },
    {
      id: 'descriptive-slugs',
      label: 'Descriptive slugs',
      count: descriptive,
      percentage: pct(descriptive),
      note: 'Slugs made of words rather than numeric IDs or hashes. Readable URLs give a retrieval system usable context before it fetches the page.',
    },
    {
      id: 'dated',
      label: 'URLs declaring lastmod',
      count: withLastmod,
      percentage: pct(withLastmod),
      note: 'Answer engines favour content they can date. A URL with no parseable lastmod offers no recency signal at all.',
    },
    {
      id: 'fresh',
      label: `Updated in the last ${freshnessMonths} months`,
      count: fresh,
      percentage: pct(fresh),
      note: 'Counted from lastmod, which reflects what the site claims rather than a verified change.',
    },
    {
      id: 'shallow',
      label: `Within ${DEEP_THRESHOLD} path segments`,
      count: total - deepCount,
      percentage: pct(total - deepCount),
      note: 'Deeply nested pages tend to be crawled less often and cited less. Depth is counted from the URL path.',
    },
    {
      id: 'multilingual',
      label: 'URLs with hreflang alternates',
      count: withAlternates,
      percentage: pct(withAlternates),
      note: 'Declared language variants let an answer engine serve the right version. Zero here is normal for a single-language site.',
    },
    {
      id: 'illustrated',
      label: 'URLs declaring images',
      count: withImages,
      percentage: pct(withImages),
      note: 'Image entries support multimodal answers. Zero here means the sitemap does not use the image schema, not that the pages lack images.',
    },
  ];

  return { totalUrls: total, signals, questionUrls, staleUrls, deepUrls, freshnessMonths };
}
