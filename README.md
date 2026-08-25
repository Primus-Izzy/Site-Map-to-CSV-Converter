# Sitemap Tools Suite

A browser-based toolkit for working with XML sitemaps: convert them to CSV, JSON or
Excel, build a sitemap from a CSV, and compare or merge sitemaps.

Uploaded files are parsed entirely in the browser. The only work the server does is
fetch a sitemap when you paste a URL, because a browser cannot fetch cross-origin.

## Features

**Converter.** Upload a `sitemap.xml` or paste a URL. Sitemap index files are
followed automatically (up to `NEXT_PUBLIC_MAX_SITEMAPS`, default 50). Exports to
CSV, JSON, Excel and XML.

**Analytics.** URL and domain counts, HTTPS share, priority and change-frequency
distribution, field coverage, and the update timeline.

**CSV to XML.** Turn a CSV with a `URL` column into a valid sitemap. Only `http`
and `https` URLs are accepted.

**Compare.** Diff two sitemaps: added, removed, and changed URLs.

**Merge.** Combine several sitemaps, with duplicate handling.

**Validate.** Checks the file against the sitemaps.org protocol and Google's
limits: relative URLs, unescaped spaces, URLs over 2,048 characters, malformed
lastmod values, duplicates, fragments, mixed hostnames, the 50,000 URL cap,
`changefreq` that the entry's own `lastmod` contradicts, and hreflang declared in
one direction only.
Every finding names the rule and how many URLs it affects. Checks that would need
a live crawl are deliberately absent rather than guessed at.

**Report exports.** The validation and AI readiness reports export to Markdown
and CSV, so a result can go to a developer or a client rather than staying on
screen. The exported AI readiness file carries its own caveats, so the numbers
never travel without them.

**AI readiness.** Structural signals relevant to generative and answer engines:
question-shaped slugs, descriptive slugs, freshness from lastmod, path depth,
hreflang coverage and image coverage. A sitemap holds URLs and metadata rather
than page content, so these describe the shape of the URL set. They cannot tell
you whether a page will be cited, and the interface says so.

**robots.txt cross-check.** Fetch or paste a robots.txt and see which URLs in the
sitemap it blocks, and by which rule. A URL listed in a sitemap while robots.txt
forbids its path is a direct contradiction, and Google reports those as excluded.
Matching follows Google's rules: the most specific rule wins, Allow takes a tie,
`*` and `$` are honoured, groups are chosen per crawler and never combined, and
URLs on another host are reported separately because robots.txt is per host.
Nothing is crawled; the verdict comes from the two files you supply.

**URL status check.** Requests a sample of the sitemap's URLs and reports what
each server returns, so dead links and redirect chains show up before a crawler
finds them. Deliberately limited: 50 URLs per run, one hostname at a time, low
concurrency, and its own tight rate limit, because every URL becomes a real
outbound request. It is a sample check rather than a crawler, and the interface
says so.

**History.** Keeps recent sitemaps in this browser using localStorage. There is
no account and nothing is uploaded, so they do not follow you to another device
and the interface states that plainly.

**Clean up URLs.** Eight opt-in rules that fix what the validator reports:
fragments, default ports, tracking parameters, query ordering, trailing slashes,
http to https, and the duplicates those collapse into. Every rewrite is listed
with a before, after and reason, and the original file is untouched. Two rules
are off by default and marked, because only the site owner knows whether
`/page` and `/page/` are the same page, or whether every URL really serves https.
The cleaned set can be carried into the other tabs or exported.

**Split.** Break a sitemap over the 50,000 URL protocol limit into parts, or
separate it by hostname, and generate the sitemap index that ties the parts
together. This closes the loop on the two problems the validator detects.

**Text URL lists.** Upload a plain `.txt` file with one absolute URL per line as
an alternative to XML, which the sitemaps.org protocol allows.

**Extended schemas.** Image, video, news and hreflang entries are parsed,
displayed, exported to CSV as extra columns, and preserved when regenerating XML.
Extra columns appear only when the sitemap actually uses that schema, so a plain
sitemap keeps its original five columns.

## Accessibility

The dropzone is reachable and operable by keyboard. Tabs follow the WAI-ARIA tabs
pattern with arrow key navigation, Home and End. Parse results are announced to
screen readers. There is a skip link, and a light, dark and system theme control
that follows the operating system setting when set to system.

## Requirements

Node.js 20 or newer.

## Getting started

```bash
npm ci
```

```bash
cp .env.example .env.local
```

```bash
npm run dev
```

The app runs at http://localhost:3000.

## Scripts

| Script | Purpose |
| --- | --- |
| `npm run dev` | Development server |
| `npm run build` | Production build |
| `npm start` | Serve the production build |
| `npm test` | Run the test suite |
| `npm run type-check` | TypeScript, no emit |
| `npm run lint` | ESLint |
| `npm run verify` | Type-check, lint, test and build together |

## Configuration

Every setting has a working default; see `.env.example` for the full list. The ones
that matter most in production:

| Variable | Default | Purpose |
| --- | --- | --- |
| `NEXT_PUBLIC_SITE_URL` | `http://localhost:3000` | Canonical URL for metadata, `robots.txt` and `sitemap.xml` |
| `NEXT_PUBLIC_BASE_PATH` | unset | Serve under a sub-path such as `/tools`. Build-time value |
| `FETCH_TIMEOUT` | `15000` | Outbound fetch timeout, ms |
| `MAX_SITEMAP_BYTES` | `26214400` | Largest remote sitemap accepted |
| `RATE_LIMIT_MAX_REQUESTS` | `60` | Fetch requests per IP per window. Keep at or above `NEXT_PUBLIC_MAX_SITEMAPS` |
| `RATE_LIMIT_WINDOW_SECONDS` | `60` | Rate limit window |
| `UPSTASH_REDIS_REST_URL` | unset | Shared rate-limit store, see below |
| `UPSTASH_REDIS_REST_TOKEN` | unset | Shared rate-limit store, see below |

### Rate limiting on serverless

Without the two Upstash variables the rate limiter keeps its counters in process
memory. That is correct for a single long-running server, but on Vercel, Netlify or
any autoscaling platform each instance counts separately, so the real limit is
roughly `RATE_LIMIT_MAX_REQUESTS × instances`. Set the Upstash variables for any
public deployment. A free Upstash database is enough.

## Architecture

```
src/
  app/
    api/fetch-sitemap/   Server-side fetch with SSRF protection and rate limiting
    api/check-urls/      Status checking, streamed, tightly limited
    api/health/          Health probe
    page.tsx             Tabbed UI
  components/            React components, shadcn-style primitives in ui/
  lib/
    ssrf.ts              Address validation and the safe DNS lookup agent
    sitemapValidator.ts  Protocol and limit checks
    robotsTxt.ts         robots.txt parsing and per-URL matching
    urlNormalizer.ts     Opt-in URL clean-up rules
    history.ts           localStorage-backed recent sitemaps
    reportExport.ts      Markdown and CSV renderings of the reports
    sitemapMerger.ts     Merging and splitting
    answerEngineSignals.ts  Structural GEO/AEO signals
    rateLimit.ts         Upstash-backed limiter with in-memory fallback
    sitemapParser.ts     XML parsing and sitemap index traversal
    sitemapGenerator.ts  CSV to XML
    csvConverter.ts      CSV export
    exportFormats.ts     JSON and Excel export
    sitemapAnalyzer.ts   Statistics
    sitemapComparer.ts   Diffing
```

## Security

The `/api/fetch-sitemap` endpoint makes outbound requests on a caller's behalf, so
it is the piece worth understanding before deploying. See [SECURITY.md](SECURITY.md)
for how SSRF is handled and what the trust boundaries are.

## Deployment

See [DEPLOYMENT.md](DEPLOYMENT.md). Vercel and Docker are both covered.

## Licence

MIT, see [LICENSE](LICENSE).
