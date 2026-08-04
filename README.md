# Sitemap Tools Suite

A browser-based toolkit for working with XML sitemaps: convert them to CSV, JSON or
Excel, build a sitemap from a CSV, and compare or merge sitemaps.

Uploaded files are parsed entirely in the browser. The only work the server does is
fetch a sitemap when you paste a URL, because a browser cannot fetch cross-origin.

## Features

**Converter** — upload a `sitemap.xml` or paste a URL. Sitemap index files are
followed automatically (up to `NEXT_PUBLIC_MAX_SITEMAPS`, default 50). Exports to
CSV, JSON, Excel and XML.

**Analytics** — URL and domain counts, HTTPS share, priority and change-frequency
distribution, field coverage, and the update timeline.

**CSV to XML** — turn a CSV with a `URL` column into a valid sitemap. Only `http`
and `https` URLs are accepted.

**Compare** — diff two sitemaps: added, removed, and changed URLs.

**Merge** — combine several sitemaps, with duplicate handling.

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
| `FETCH_TIMEOUT` | `15000` | Outbound fetch timeout, ms |
| `MAX_SITEMAP_BYTES` | `26214400` | Largest remote sitemap accepted |
| `RATE_LIMIT_MAX_REQUESTS` | `20` | Fetch requests per IP per window |
| `RATE_LIMIT_WINDOW_SECONDS` | `60` | Rate limit window |
| `UPSTASH_REDIS_REST_URL` | unset | Shared rate-limit store — see below |
| `UPSTASH_REDIS_REST_TOKEN` | unset | Shared rate-limit store — see below |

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
    api/health/          Health probe
    page.tsx             Tabbed UI
  components/            React components, shadcn-style primitives in ui/
  lib/
    ssrf.ts              Address validation and the safe DNS lookup agent
    rateLimit.ts         Upstash-backed limiter with in-memory fallback
    sitemapParser.ts     XML parsing and sitemap index traversal
    sitemapGenerator.ts  CSV to XML
    csvConverter.ts      CSV export
    exportFormats.ts     JSON and Excel export
    sitemapAnalyzer.ts   Statistics
    sitemapComparer.ts   Diffing
    sitemapMerger.ts     Merging
```

## Security

The `/api/fetch-sitemap` endpoint makes outbound requests on a caller's behalf, so
it is the piece worth understanding before deploying. See [SECURITY.md](SECURITY.md)
for how SSRF is handled and what the trust boundaries are.

## Deployment

See [DEPLOYMENT.md](DEPLOYMENT.md). Vercel and Docker are both covered.

## Licence

MIT — see [LICENSE](LICENSE).
