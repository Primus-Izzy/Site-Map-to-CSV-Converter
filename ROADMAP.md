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
| robots.txt cross-check | 14 | Which sitemap URLs robots.txt blocks, and by which rule |
| Report exports | new | Validation and AI readiness to Markdown and CSV |
| URL clean-up | new | Opt-in normalisation, with every rewrite shown |
| Cross-tab reuse | new | Compare, Merge and Clean can use the loaded sitemap |
| changefreq vs lastmod | 14 | Frequency the file itself contradicts |
| hreflang reciprocity | 20 | Alternates that point one way only |
| History | 13 | Recent sitemaps in this browser, via localStorage |
| URL status check | 08 | Sampled, same-host, streamed, tightly limited |

## Next, in order

**1. Deep XML validation, mockup 14.** Validate against the XSD and report line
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

## Known limits of what shipped

The status check samples 50 same-host URLs per run. That is a deliberate ceiling,
not an oversight: every URL is a real outbound request, and a higher ceiling turns
the deployment into a more useful amplifier for someone else. A clean sample is
encouraging, not proof the whole sitemap is healthy, and the interface says so.

History is per browser. There is no account, so it does not survive clearing site
data and does not follow anyone to another device.

## Principles for anything added here

Do not ship simulated data. If a number cannot be derived from the file in front
of us or a request we actually made, it does not go in the interface. The answer
engine panel states in the UI what it cannot know, and anything similar should do
the same.

Every feature that fetches a user-supplied URL goes through `validateUrl` and the
safe agents in `src/lib/ssrf.ts`. There are no exceptions to this, and there is a
test file that will fail if the guard regresses.
