/**
 * Canonical URL construction, shared by metadata, robots.txt and sitemap.xml.
 *
 * When the app is served under a sub-path (contentika.com/tools) the base path
 * must appear in every public URL, so these are derived in one place rather than
 * assembled ad hoc in three route files.
 */

export const BASE_PATH = (process.env.NEXT_PUBLIC_BASE_PATH || '').replace(/\/$/, '');

/** Origin only, no trailing slash and no base path. */
const rawSiteUrl = (process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000').replace(
  /\/$/,
  ''
);

/**
 * Full public URL of the app's home page, base path included.
 * NEXT_PUBLIC_SITE_URL may be given with or without the base path already on it.
 */
export const SITE_URL =
  BASE_PATH && !rawSiteUrl.endsWith(BASE_PATH) ? `${rawSiteUrl}${BASE_PATH}` : rawSiteUrl;

/** True when the app is not at the domain root. */
export const IS_SUBPATH = BASE_PATH.length > 0;

/**
 * Origin without the base path — needed because robots.txt is only ever read from
 * the domain root, never from a sub-path.
 */
export const SITE_ORIGIN = IS_SUBPATH ? SITE_URL.slice(0, -BASE_PATH.length) : SITE_URL;
