/*
 * Limits the browser side enforces. NEXT_PUBLIC_* values are compiled into the
 * bundle at build time, so each one is read here, once, by its literal name
 * (which is what lets Next inline it) and validated.
 *
 * A bare parseInt turned an invalid value into NaN, and `file.size > NaN` is
 * always false, so a typo in NEXT_PUBLIC_MAX_FILE_SIZE silently removed the
 * upload limit. Anything that is not a positive whole number now falls back to
 * the default.
 */

export function positiveInt(raw: string | undefined, fallback: number): number {
  const value = Number(raw);
  return raw !== undefined && raw.trim() !== '' && Number.isInteger(value) && value > 0
    ? value
    : fallback;
}

/** Largest file accepted for upload, in bytes (before any gzip inflation). */
export const MAX_UPLOAD_BYTES = positiveInt(process.env.NEXT_PUBLIC_MAX_FILE_SIZE, 10 * 1024 * 1024);

/** Child sitemaps fetched when following a sitemap index, nested ones included. */
export const MAX_SITEMAPS = positiveInt(process.env.NEXT_PUBLIC_MAX_SITEMAPS, 50);

/** URLs held in memory before parsing stops. */
export const MAX_ENTRIES = positiveInt(process.env.NEXT_PUBLIC_MAX_ENTRIES, 250000);

export const MAX_UPLOAD_MB = Math.round(MAX_UPLOAD_BYTES / 1024 / 1024);
