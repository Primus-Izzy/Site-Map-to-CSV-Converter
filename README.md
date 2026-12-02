# Sitemap Tools Suite

Convert, validate, compare, merge and split XML sitemaps, in the browser.

[![CI](https://github.com/Primus-Izzy/Site-Map-to-CSV-Converter/actions/workflows/ci.yml/badge.svg)](https://github.com/Primus-Izzy/Site-Map-to-CSV-Converter/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https://github.com/Primus-Izzy/Site-Map-to-CSV-Converter)

![The converter with a parsed sitemap and its preview table](docs/screenshots/converter.png)

Uploaded files are parsed entirely in your browser and never sent anywhere. The
server makes outbound requests in two cases only: when you fetch a sitemap or a
robots.txt by URL, because a browser cannot fetch another site, and when you
run a URL status check. Both are rate limited and guarded against server-side
request forgery; see [SECURITY.md](SECURITY.md).

## What it does

**Converter.** Upload a file or fetch one by URL. It reads XML sitemaps,
sitemap indexes, gzipped sitemaps (`.xml.gz`) and plain-text URL lists (one URL
per line). A sitemap index is followed automatically, five child sitemaps at a
time, up to 50 children, including indexes nested inside it (which Google does
not support, so the app says when it finds one). XML that is not well-formed is
reported with its line and column, alongside any entries that could still be
recovered. The preview shows 20 URLs per page.

**Exports.** CSV, JSON, Excel and XML.
- CSV carries a UTF-8 byte order mark so Excel reads it correctly. Cells that
  a spreadsheet would run as formulas are neutralised. Image, hreflang, video
  and news columns are added only when the sitemap uses those extensions.
- JSON contains every parsed field.
- Excel is an HTML table saved as `.xls` with the five standard columns. Excel
  opens it, after warning that the format and extension differ.
- XML is a regenerated sitemap that keeps image, video, news and hreflang
  entries.

**Analytics.** URL and domain counts, HTTPS share, average priority, how many
URLs carry lastmod, changefreq and priority, the change-frequency and priority
distributions, the top five domains, and the oldest and newest lastmod.

**Validate.** Checks against the sitemaps.org protocol and Google's limits:
relative or malformed URLs, schemes other than http and https, URLs over 2,048
characters, unescaped spaces, lastmod values that are not W3C dates,
duplicates, http URLs, fragments, uppercase hostnames, mixed hostnames, the
50,000 URL cap, a changefreq of hourly or daily on a URL whose lastmod is over
90 days old, hreflang alternates declared in one direction only, a uniform
priority, and no lastmod anywhere. Each finding names the rule, how many URLs
it affects and a few examples, and the report exports to Markdown and CSV.
Checks that would need a live crawl are left out rather than guessed at.

**AI readiness.** Structural signals related to answer engines: question-shaped
slugs, descriptive slugs, lastmod coverage, freshness over the last 12 months,
path depth, hreflang coverage and image coverage. A sitemap holds URLs, not page
content, so these describe the shape of the URL set; they cannot tell you
whether a page will be cited, and the interface and exports say so.

**URL status check.** Requests a sample of the sitemap's URLs and reports what
each returns, so dead links and redirect chains show up. It is deliberately
limited: up to 50 URLs per run, all on one hostname, three at a time, HEAD
requests with a one-byte GET fallback, and a tight rate limit, because every URL
is a real request from the server. Redirects to another host are reported, not
followed. Results export to CSV.

**robots.txt cross-check.** Fetch or paste a robots.txt and see which sitemap
URLs it blocks, and by which rule, for Googlebot, Bingbot, GPTBot,
PerplexityBot or any crawler. Matching follows Google's documented rules:
- The longest matching rule wins, and Allow wins a tie.
- `*` and `$` are honoured.
- A crawler follows the most specific group naming it, and groups naming the
  same crawler are merged; it falls back to `*` only when no group names it.
- URLs on another host are reported separately.

**Clean up URLs.** Eight opt-in rules: flag uppercase hostnames, remove
fragments, remove default ports, remove tracking parameters, sort query
parameters, remove trailing slashes, rewrite http to https, and drop the
duplicates these create. Three start switched off: sorting, and the two marked
"check first", because only you know whether those variants are the same page.
Every rewrite is listed with its reasons, a URL no rule applies to is left
exactly as written, and the cleaned set can be downloaded or used in the other
tabs.

**Split.** Break a sitemap into parts of up to 50,000 URLs, or into one file per
hostname, and generate the sitemap index that references the parts at the URL
you will publish them under.

**History.** Save sitemaps in this browser's local storage (the last 10, up to
5,000 URLs each). Nothing is uploaded and there is no account, so history stays
on this device and the interface says so.

**CSV to XML.** Turn a CSV with a `URL` column, and optionally `Last Modified`,
`Change Frequency` and `Priority`, into a sitemap. Only http and https URLs are
accepted. A CSV exported by the Converter converts back to the same URLs, dates,
frequencies and priorities (extension columns are not read back).

**Compare.** Added, removed, changed and unchanged URLs between two sitemaps,
with a Markdown report. URLs are matched ignoring host case, a trailing slash, a
default port and a fragment.

**Merge.** Combine several sitemaps, optionally dropping duplicates (the entry
with the newer lastmod wins, keeping fields only the other had) and sorting by
priority.

Compare, Merge, Split and Clean can all work on the sitemap already loaded in
the Converter, so a sitemap fetched by URL never has to be exported and
uploaded again.

| | |
| --- | --- |
| <img src="docs/screenshots/validate.png" width="420" alt="Validation findings with severities, counts and examples"> | <img src="docs/screenshots/analytics.png" width="420" alt="Analytics cards and distributions"> |
| <img src="docs/screenshots/ai-readiness-dark.png" width="420" alt="AI readiness signals in the dark theme"> | <img src="docs/screenshots/mobile.png" width="200" alt="The app on a phone-width screen"> |

## Quick start

You need Node.js 20.19 or newer (22 LTS recommended).

```bash
git clone https://github.com/Primus-Izzy/Site-Map-to-CSV-Converter.git
cd Site-Map-to-CSV-Converter
npm ci
npm run dev
```

Open http://localhost:3000 and try the files in [`examples/`](examples/). For a
production build, run `npm run build && npm start`.

## Deploy

**Vercel.** Use the button above or import the repository at
[vercel.com/new](https://vercel.com/new). It works with no configuration:
canonical URLs use the domain Vercel assigns until you set
`NEXT_PUBLIC_SITE_URL`. For a public deployment, add an
[Upstash](https://upstash.com/) Redis database (the free tier is enough) so the
rate limits hold across serverless instances.

**Docker.**

```bash
docker build --build-arg NEXT_PUBLIC_SITE_URL=https://tools.example.com -t sitemap-tools .
docker run -p 3000:3000 sitemap-tools
```

**Any Node host.** `npm ci && npm run build && npm start`, behind a
TLS-terminating proxy.

[DEPLOYMENT.md](DEPLOYMENT.md) covers each option in detail, plus hosting under
a sub-path such as `example.com/tools` next to another site with nginx.

## Configuration

Every setting has a working default, and [.env.example](.env.example) explains
each one. Values marked *build* are compiled into the app, so changing them
needs a rebuild. An invalid number is ignored in favour of the default.

**Site and browser limits**

| Variable | Default | Purpose |
| --- | --- | --- |
| `NEXT_PUBLIC_SITE_URL` | Vercel's domain, else `http://localhost:3000` | Public URL for canonical links, `robots.txt` and `sitemap.xml`. *build* |
| `NEXT_PUBLIC_BASE_PATH` | unset | Serve under a sub-path such as `/tools`. *build* |
| `NEXT_PUBLIC_MAX_FILE_SIZE` | `10485760` (10 MB) | Largest upload. *build* |
| `NEXT_PUBLIC_MAX_SITEMAPS` | `50` | Child sitemaps fetched from an index, nested ones included. *build* |
| `NEXT_PUBLIC_MAX_ENTRIES` | `250000` | URLs held in memory before parsing stops. *build* |

**Fetching by URL** (`POST /api/fetch-sitemap`)

| Variable | Default | Purpose |
| --- | --- | --- |
| `FETCH_TIMEOUT` | `15000` | Milliseconds to response headers per request, DNS and connect included |
| `FETCH_TOTAL_TIMEOUT` | `25000` | Milliseconds for a whole fetch, redirects and body included |
| `BODY_IDLE_TIMEOUT` | `10000` | Longest silence allowed while the body arrives, in milliseconds |
| `BODY_TOTAL_TIMEOUT` | `60000` | Ceiling on reading the body, in milliseconds |
| `MAX_SITEMAP_BYTES` | `26214400` (25 MB) | Largest response, counted as received and after decompression |

**Rate limiting**

| Variable | Default | Purpose |
| --- | --- | --- |
| `RATE_LIMIT_MAX_REQUESTS` | `60` | Fetches per client per window. Keep it at or above `NEXT_PUBLIC_MAX_SITEMAPS` |
| `RATE_LIMIT_WINDOW_SECONDS` | `60` | Fetch window |
| `FETCH_HOST_MAX_REQUESTS` | `120` | Fetches of any one destination host per window, all clients together |
| `RATE_LIMIT_URL_CHECK_MAX` | `4` | Status-check runs per client per window |
| `RATE_LIMIT_URL_CHECK_WINDOW` | `60` | Status-check window |
| `URL_CHECK_HOST_MAX` | `200` | URLs checked on any one host per window, all clients together |
| `RATE_LIMIT_TRUSTED_HEADER` | `x-forwarded-for` | The one header your proxy sets to the caller's address. `cf-connecting-ip` behind Cloudflare |
| `RATE_LIMIT_BACKEND_TIMEOUT_MS` | `1500` | How long to wait for Upstash before falling back to in-memory counters |
| `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | unset | Shared counters. Strongly recommended on serverless and autoscaling hosts, where in-memory counters are per instance |

**URL status checks** (`POST /api/check-urls`)

| Variable | Default | Purpose |
| --- | --- | --- |
| `URL_CHECK_MAX_URLS` | `50` (at most 500) | URLs per request, enforced by the server. The browser sends at most 50, so keep it at 50 or more |
| `URL_CHECK_CONCURRENCY` | `3` (at most 10) | Simultaneous requests |
| `URL_CHECK_TIMEOUT` | `8000` | Milliseconds per URL, redirects included |
| `URL_CHECK_TOTAL_TIMEOUT` | `25000` | Milliseconds per run; URLs not started by then are reported as not checked |

`PORT` sets the listening port for `npm start` and the Docker image.

## Limits

| What | Limit |
| --- | --- |
| Upload size | 10 MB per file; a `.xml.gz` may inflate to at most 50 MB, the protocol's limit for one sitemap |
| URLs held in memory | 250,000 |
| Sitemap index | 50 child sitemaps, nested indexes followed up to three levels deep |
| Fetch by URL | Public addresses on ports 80, 443, 8080 and 8443; at most 5 redirects; 25 MB; 25 seconds; XML, text and gzip responses (an HTML page is refused) |
| Status check | 50 URLs on one hostname per run, 4 runs per client per minute |
| History | 10 sitemaps of up to 5,000 URLs each, in this browser only |
| Split | 50,000 URLs per part; the table lists the first 200 parts |
| Excel export | The five standard columns; extension columns are in the CSV export |

## Privacy

The app sets no cookies and loads no third-party scripts, fonts or analytics:
the Content-Security-Policy allows the browser to talk to this app's own origin
only. Files you upload are read in the browser. URLs you ask it to fetch or
check are requested by the server, which stores nothing about them except
short-lived rate-limit counters keyed by your address and by the destination
hostname; its log names a hostname only when one is refused for resolving to a
private address. Your host's own request logs are outside the app's control.
History lives in your browser's local storage.

## Security

The two outbound routes validate every URL and every redirect hop, resolve DNS
once and connect only to the validated public address, refuse private,
loopback, link-local and cloud-metadata addresses, cap response size and time,
and apply per-client and per-destination rate limits. [SECURITY.md](SECURITY.md)
explains each defence and how to report a vulnerability.

## Development

| Script | Purpose |
| --- | --- |
| `npm run dev` | Development server |
| `npm run build` | Production build |
| `npm start` | Serve the production build |
| `npm test` | Unit and route tests (Vitest) |
| `npm run type-check` | TypeScript, no emit |
| `npm run lint` | ESLint |
| `npm run verify` | Type-check, lint, test and build together; CI runs this on Node 20 and 22 |
| `npm run e2e` | Drive the production build in Chromium through every tab at 1280 and 390 pixels |

The end-to-end run needs Playwright, which is not a dependency; see
[CONTRIBUTING.md](CONTRIBUTING.md) for how to run it and for the rules every
change follows.

```
src/
  app/
    page.tsx               the tabbed interface
    api/fetch-sitemap/     fetch a sitemap or robots.txt by URL
    api/check-urls/        URL status checks, streamed
    api/health/            health probe
    robots.ts, sitemap.ts  this app's own robots.txt and sitemap.xml
  components/              one component per tab; shadcn-style primitives in ui/
  lib/
    safeFetch.ts           the only outbound HTTP path: deadlines, size caps, redirects
    ssrf.ts                URL and address validation, pinned connection agents
    rateLimit.ts           per-client and per-destination limits, Upstash or in-memory
    sitemapParser.ts       XML and text parsing, sitemap index traversal
    fileReading.ts         reading uploads, including .xml.gz
    sitemapValidator.ts    protocol and limit checks
    robotsTxt.ts           robots.txt parsing and matching
    urlNormalizer.ts       clean-up rules
    answerEngineSignals.ts AI readiness signals
    csvConverter.ts, exportFormats.ts, sitemapGenerator.ts, reportExport.ts  exports
    sitemapAnalyzer.ts, sitemapComparer.ts, sitemapMerger.ts, history.ts
e2e/                       fixtures, fixture server and the Playwright run
docs/                      screenshots, roadmap, design mockups, archived notes
```

## Licence

[MIT](LICENSE). Copyright 2025-2026 [Primus-Izzy](https://github.com/Primus-Izzy)
(Isreal Oyarinde).
