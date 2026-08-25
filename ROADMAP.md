# Roadmap

Where the product stands and what comes next. The mockups in `mockups/` were
designed before the app was built, so they are the reference for intended scope.

## Shipped

| Area | Mockup | Notes |
| --- | --- | --- |
| Converter, XML to CSV/JSON/Excel/XML | 01 | Handles sitemap index files |
| Analytics dashboard | 02 | Counts, domains, priority and freshness distribution |
| CSV to XML | 03 | Rejects non-http(s) schemes |
| Compare two sitemaps | 04 | Added, removed and changed URLs |
| Merge sitemaps | 05 | Duplicate handling |
| Validation | 12, 14 | Protocol and Google limits, rule based |
| Answer engine readiness | new | Structural GEO/AEO signals |
| Extended schemas | 16, 17, 20 | image, video, news and hreflang parsing |

## Next, in order

**1. Surface extended schema data in the UI.** The parser now reads images,
hreflang alternates, video and news, and the types carry them, but only the
answer engine panel counts them. The preview table, the CSV export and the XML
generator still ignore them. Anyone converting an image sitemap loses the image
data on export, which is worse than not parsing it at all. This is the most
important remaining gap.

**2. History, mockup 13.** Keep the last N conversions in `localStorage` so a
reader can reopen a sitemap without refetching. No backend needed. Storage is
per browser, and the UI has to say so rather than implying a synced account.

**3. Bulk URL import, mockup 21.** Paste or upload a plain list of URLs and get a
sitemap. The CSV path already does most of this; it needs a text input and a
line-based parser.

**4. URL status checking, mockup 08.** Check that the URLs in a sitemap actually
return 200. This is the highest value remaining feature and also the most
dangerous: it turns one request into thousands of outbound requests. It must
reuse `src/lib/ssrf.ts` for every URL, run behind a much tighter rate limit than
the sitemap fetcher, cap the number of URLs per run, and stream results back
rather than blocking. Do not build it as a naive loop over `fetch`.

**5. Deep XML validation, mockup 14.** Validate against the XSD rather than the
rules in `sitemapValidator.ts`, and report line numbers for malformed markup.

## Deferred, and why

These need infrastructure or accounts that do not exist yet. They are listed so
the mockups do not read as broken promises.

**Google Search Console integration, mockups 09 and 15.** Needs an OAuth client,
a consent screen, verified domain ownership and somewhere to store refresh
tokens. That makes the app stateful and turns it into something with user
accounts. Worth doing, but it is a different product shape.

**Scheduled monitoring, mockups 07 and 18.** Needs a job runner, a datastore for
snapshots and a notification channel. On the WordPress VPS this could be a cron
entry plus SQLite. Not possible on a stateless serverless deployment.

**API access with keys, mockup 11.** Needs authentication, key issuance, per key
quotas and usage accounting. The rate limiter in `src/lib/rateLimit.ts` is per
IP and would need to become per key.

## Principles for anything added here

Do not ship simulated data. If a number cannot be derived from the file in front
of us or a request we actually made, it does not go in the interface. The answer
engine panel states in the UI what it cannot know, and anything similar should do
the same.

Every feature that fetches a user-supplied URL goes through `validateUrl` and the
safe agents in `src/lib/ssrf.ts`. There are no exceptions to this, and there is a
test file that will fail if the guard regresses.
