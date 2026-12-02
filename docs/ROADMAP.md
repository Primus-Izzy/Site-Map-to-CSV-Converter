# Roadmap

Where the product stands and what could come next. The design mockups in
[`mockups/`](mockups/) were drawn before the app was built and are the reference
for the intended scope; open `mockups/index.html` in a browser to browse them.

## Shipped

| Area | Mockup | Notes |
| --- | --- | --- |
| Converter, XML to CSV, JSON, Excel and XML | 01 | Follows sitemap indexes, including gzipped and nested children |
| Analytics dashboard | 02 | Counts, domains, priority and freshness distribution |
| CSV to XML | 03 | Rejects non-http(s) schemes |
| Compare two sitemaps | 04 | Added, removed and changed URLs |
| Merge sitemaps | 05 | Duplicate handling |
| Validation | 12, 14 | Protocol and Google limits, well-formedness with line numbers |
| Answer engine readiness | new | Structural GEO/AEO signals |
| Extended schemas | 16, 17, 20 | Image, video, news and hreflang parsed, exported and regenerated |
| Split into parts | new | By URL count or hostname, with a sitemap index |
| Text URL lists | 21 | Upload or fetch a plain list of URLs, one per line |
| Gzipped sitemaps | new | `.xml.gz` by upload (inflated in the browser) or by URL |
| robots.txt cross-check | 14 | Which sitemap URLs robots.txt blocks, and by which rule |
| Report exports | new | Validation and AI readiness to Markdown and CSV |
| URL clean-up | new | Opt-in normalisation, with every rewrite shown |
| Cross-tab reuse | new | Compare, Merge and Clean can use the loaded sitemap |
| History | 13 | Recent sitemaps in this browser, via localStorage |
| URL status check | 08 | Sampled, same-host, streamed, tightly limited |

## Next

**Schema validation, mockup 14.** Well-formedness errors already report a line
and column. Validating against the sitemaps.org XSD would add element-level
errors, such as a `<priority>` outside its range or an unknown child element.

## Deferred, and why

These need infrastructure or accounts the app deliberately does not have. They
are listed so the mockups do not read as broken promises.

**Google Search Console integration, mockups 09 and 15.** Needs an OAuth client,
a consent screen, verified domain ownership and somewhere to store refresh
tokens. That makes the app stateful and gives it user accounts, which is a
different product shape.

**Scheduled monitoring, mockups 07 and 18.** Needs a job runner, a datastore for
snapshots and a notification channel. Not possible on a stateless serverless
deployment.

**API access with keys, mockup 11.** Needs authentication, key issuance, per-key
quotas and usage accounting. The rate limiter in `src/lib/rateLimit.ts` is per
client address and would need to become per key.

## Known limits of what shipped

The status check samples 50 same-host URLs per run. That is a deliberate
ceiling: every URL is a real outbound request, and a higher ceiling turns the
deployment into a more useful amplifier for someone else. A clean sample is
encouraging, not proof the whole sitemap is healthy, and the interface says so.

History is per browser. There is no account, so it does not survive clearing
site data and does not follow anyone to another device.

## Principles for anything added here

Do not ship simulated data. If a number cannot be derived from the file in front
of us or a request actually made, it does not go in the interface. The answer
engine panel states what it cannot know, and anything similar should do the
same.

Every server-side request to a user-supplied URL goes through
`src/lib/safeFetch.ts`, which validates the URL and uses the pinned connection
agents in `src/lib/ssrf.ts`. There are no exceptions, and the tests in
`src/lib/__tests__/` fail if the guard regresses.
