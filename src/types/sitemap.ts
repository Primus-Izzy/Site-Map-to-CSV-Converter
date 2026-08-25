export type ChangeFrequency =
  | 'always'
  | 'hourly'
  | 'daily'
  | 'weekly'
  | 'monthly'
  | 'yearly'
  | 'never';

/** An <image:image> child of a <url>. */
export interface SitemapImage {
  loc: string;
  title?: string;
  caption?: string;
}

/** An <xhtml:link rel="alternate"> pointing at a language variant. */
export interface SitemapAlternate {
  hreflang: string;
  href: string;
}

/** A <video:video> child of a <url>. */
export interface SitemapVideo {
  title?: string;
  thumbnailLoc?: string;
  contentLoc?: string;
  duration?: number;
}

/** A <news:news> child of a <url>. */
export interface SitemapNews {
  title?: string;
  publicationName?: string;
  publicationDate?: string;
  language?: string;
}

export interface SitemapEntry {
  loc: string;
  lastmod?: string;
  changefreq?: ChangeFrequency;
  priority?: number;
  sitemapSource?: string;
  /** Extended schemas. Present only when the sitemap declares them. */
  images?: SitemapImage[];
  alternates?: SitemapAlternate[];
  video?: SitemapVideo;
  news?: SitemapNews;
}

export interface SitemapIndexEntry {
  loc: string;
  lastmod?: string;
}

export interface ParseResult {
  entries: SitemapEntry[];
  isSitemapIndex: boolean;
  errors: string[];
  totalUrls: number;
  /**
   * Set when a sitemap index was only partly retrieved. Without this the caller
   * cannot tell a complete result from one missing most of its URLs, and would
   * report a partial fetch as a success.
   */
  partial?: {
    fetched: number;
    total: number;
    rateLimited: boolean;
  };
}

export interface FetchSitemapResponse {
  success: boolean;
  data?: string;
  error?: string;
}
