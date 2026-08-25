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
| Extended schemas | 16, 17, 20 | image, video, news and hreflang parsed, exported and regenerated |
| Split into parts | new | By URL count or hostname, with a sitemap index |
| Text URL lists | 21 | Upload a plain list of URLs, one per line |

## Next, in order

**1. robots.txt cross-check.** Paste or fetch a robots.txt and report which URLs
in the loaded sitemap are blocked by it. A URL that sits in a sitemap while
robots.txt disallows its path is one of the most common and most costly sitemap
errors, and it is fully checkable from the two files with no crawling. The fetch
endpoint already accepts `text/plain`, so the server side needs no change.

**2. Export the validation and AI readiness reports.** Both are screen-only,
while the converter offers four formats and Compare already writes Markdown.
Someone running a validation usually needs to hand the result to a developer or
a client. Markdown and CSV, reusing the existing download helpers.

**3. Reuse a fetched sitemap across tabs.** A sitemap loaded by URL in the
Converter cannot be used by Compare, Merge or Split without exporting it and
uploading it again. Offer the already-loaded sitemap as one side of each.

**4. Validator: changefreq against lastmod.** Declaring `daily` on pages whose
own lastmod is a year old is self-contradicting, and it is visible in the file.

**5. Validator: hreflang reciprocity.** If `/en/x` declares an alternate to
`/fr/x`, the entry for `/fr/x` in the same file must point back. Non-reciprocal
hreflang is the error that actually breaks it in practice, and the data is
already parsed. Today it is only counted.

**6. URL normaliser.** The validator detects duplicates, fragments, mixed host
casing and trailing-slash inconsistency but offers no way to fix them. The
comparer already has `comparisonKey`, so the normalisation rules exist.

**7. History via localStorage, mockup 13.** Per browser, and the interface has to
say so rather than implying a synced account.

**8. URL status checking, mockup 08.** The highest value remaining feature and
the most dangerous: it turns one action into thousands of outbound requests. It
must reuse `src/lib/ssrf.ts` for every URL, run under a tighter limit than the
sitemap fetcher, cap URLs per run, and stream results. Do not build it as a naive
loop over `fetch`.

**9. Deep XML validation, mockup 14.** Validate against the XSD and report line
numbers for malformed markup.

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
