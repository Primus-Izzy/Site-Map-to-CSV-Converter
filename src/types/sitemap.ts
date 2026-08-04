export type ChangeFrequency =
  | 'always'
  | 'hourly'
  | 'daily'
  | 'weekly'
  | 'monthly'
  | 'yearly'
  | 'never';

export interface SitemapEntry {
  loc: string;
  lastmod?: string;
  changefreq?: ChangeFrequency;
  priority?: number;
  sitemapSource?: string;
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
}

export interface FetchSitemapResponse {
  success: boolean;
  data?: string;
  error?: string;
}
