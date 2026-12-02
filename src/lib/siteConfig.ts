/**
 * Canonical URL construction, shared by metadata, robots.txt and sitemap.xml.
 *
 * When the app is served under a sub-path (example.com/tools) the base path
 * must appear in every public URL, so these are derived in one place rather
 * than assembled ad hoc in three route files. Only server code imports this:
 * robots.txt, sitemap.xml and the metadata are rendered at build time.
 */

export function normalizeBasePath(raw: string | undefined): string {
  return (raw || '').trim().replace(/\/+$/, '');
}

/**
 * The public origin, no trailing slash. NEXT_PUBLIC_SITE_URL wins. Without it,
 * a Vercel build uses the production domain Vercel assigns, so a one-click
 * deploy gets correct canonical URLs before any variable is set. A value
 * given without a scheme ("example.com") is read as https rather than
 * failing the build inside `new URL`.
 */
export function resolveSiteOrigin(env: Record<string, string | undefined>): string {
  const configured = env.NEXT_PUBLIC_SITE_URL?.trim();
  const vercel = env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  let origin = configured || (vercel ? `https://${vercel}` : 'http://localhost:3000');
  if (!/^https?:\/\//i.test(origin)) origin = `https://${origin}`;
  return origin.replace(/\/+$/, '');
}

/** The full public URL of the home page, base path included exactly once. */
export function resolveSiteUrl(env: Record<string, string | undefined>): string {
  const origin = resolveSiteOrigin(env);
  const basePath = normalizeBasePath(env.NEXT_PUBLIC_BASE_PATH);
  // NEXT_PUBLIC_SITE_URL may be given with or without the base path on it.
  return basePath && !origin.endsWith(basePath) ? `${origin}${basePath}` : origin;
}

export const BASE_PATH = normalizeBasePath(process.env.NEXT_PUBLIC_BASE_PATH);

export const SITE_URL = resolveSiteUrl({
  NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL,
  NEXT_PUBLIC_BASE_PATH: process.env.NEXT_PUBLIC_BASE_PATH,
  VERCEL_PROJECT_PRODUCTION_URL: process.env.VERCEL_PROJECT_PRODUCTION_URL,
});

/** True when the app is not at the domain root. */
export const IS_SUBPATH = BASE_PATH.length > 0;
