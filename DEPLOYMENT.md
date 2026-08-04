# Deployment

## Before you deploy

```bash
npm run verify
```

Type-check, lint, tests and build must all pass. CI runs the same thing.

## Environment variables

Only one variable genuinely needs setting, plus two that should be set:

| Variable | Why |
| --- | --- |
| `NEXT_PUBLIC_SITE_URL` | Canonical URL for metadata, `robots.txt` and `sitemap.xml`. Without it these point at localhost. |
| `UPSTASH_REDIS_REST_URL` | Shared rate-limit counters. See below. |
| `UPSTASH_REDIS_REST_TOKEN` | As above. |

Everything else in `.env.example` has a working default.

### Why Upstash matters

The rate limiter falls back to in-process counters when Upstash is not configured.
On a single long-running server that is correct. On Vercel, Netlify, Cloud Run or
anything that autoscales, each instance keeps its own counter, so the real limit
becomes roughly `RATE_LIMIT_MAX_REQUESTS × instance count`.

Since `/api/fetch-sitemap` makes outbound requests on a caller's behalf, an
ineffective limit means the deployment can be used as an open proxy. Set these on
any public deployment. The Upstash free tier is sufficient.

1. Create a database at [upstash.com](https://upstash.com/) in a region near your deployment.
2. Copy the REST URL and REST token.
3. Add both as environment variables on your host.

## Hosting under a sub-path (example.com/tools)

Set both variables **before building** — `NEXT_PUBLIC_BASE_PATH` is compiled into
every asset URL, so it cannot be changed by restarting:

```bash
NEXT_PUBLIC_BASE_PATH=/tools NEXT_PUBLIC_SITE_URL=https://example.com/tools npm run build
```

This prefixes the routes and `/_next/static/*` asset URLs, and prefixes the
client-side call to `/api/fetch-sitemap`. Next does not apply `basePath` to
`fetch()` automatically, so that one is handled in `src/lib/sitemapParser.ts`.

The app then serves `/tools`, `/tools/api/fetch-sitemap` and `/tools/api/health`.

### Routing the parent domain to it

The app must receive the `/tools` prefix intact — do **not** strip it in the proxy,
because the app expects it. With nginx:

```nginx
location /tools/ {
    proxy_pass http://127.0.0.1:3000;   # no trailing path: keeps the /tools prefix
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $remote_addr;
    proxy_set_header X-Forwarded-Proto $scheme;
}
```

`proxy_pass http://127.0.0.1:3000/;` (with a trailing slash) would strip `/tools`
and break every asset. The `X-Forwarded-For` header matters — the rate limiter
reads it, and it must be set by the proxy rather than passed through from the
client.

If the parent site is on Vercel, deploy this as its own project and add a rewrite
on the parent that preserves the prefix:

```json
{ "rewrites": [{ "source": "/tools/:path*", "destination": "https://your-tools-app.vercel.app/tools/:path*" }] }
```

### robots.txt and sitemap.xml

Crawlers only read `robots.txt` from the domain root, so `/tools/robots.txt` is
ignored. Add these lines to the **parent site's** root `robots.txt` instead:

```
Disallow: /tools/api/
Sitemap: https://example.com/tools/sitemap.xml
```

The sitemap at `/tools/sitemap.xml` is valid where it is — a sitemap may cover URLs
at or below its own location.

## Vercel

```bash
npm i -g vercel
```

```bash
vercel login
```

From the project directory:

```bash
vercel --prod
```

Vercel detects Next.js automatically. `vercel.json` sets the fetch route to a 30s
timeout and 1GB of memory, which it needs when following a large sitemap index.

Add the environment variables under Project Settings → Environment Variables, then
redeploy so they take effect.

To deploy from GitHub instead, push the repository and import it at
[vercel.com/new](https://vercel.com/new). Every push to `main` then deploys
automatically.

## Docker

The image is a multi-stage build producing a standalone server, running as a
non-root user, with a health check against `/api/health`.

```bash
docker build -t sitemap-tools .
```

```bash
docker run -p 3000:3000 -e NEXT_PUBLIC_SITE_URL=https://your-domain.com sitemap-tools
```

Note that `NEXT_PUBLIC_*` variables are inlined at build time, so pass them as
build args if you need them baked into the client bundle:

```bash
docker build --build-arg NEXT_PUBLIC_SITE_URL=https://your-domain.com -t sitemap-tools .
```

Behind a reverse proxy, make sure the proxy sets `X-Forwarded-For` and does not
pass through a client-supplied value — the rate limiter reads it.

## Netlify

Install the Next.js runtime plugin, set the build command to `npm run build` and the
publish directory to `.next`. Set the same environment variables.

## Any Node host

```bash
npm ci && npm run build && npm start
```

Serve behind a TLS-terminating reverse proxy. The app listens on `PORT` (default
3000).

## After deploying

Check the health endpoint:

```bash
curl https://your-domain.com/api/health
```

Confirm the security headers are present:

```bash
curl -sI https://your-domain.com | grep -iE 'content-security-policy|strict-transport|x-frame-options'
```

Confirm SSRF protection is live — this must return an error, not a metadata document:

```bash
curl -s -X POST https://your-domain.com/api/fetch-sitemap -H 'Content-Type: application/json' -d '{"url":"http://169.254.169.254/latest/meta-data/"}'
```

Confirm rate limiting responds — send more requests than the window allows and look
for HTTP 429 plus the `X-RateLimit-*` headers.

## Monitoring

`/api/health` returns status, timestamp and version, and is suitable as an uptime
probe. For error tracking, Sentry's Next.js SDK drops in without changes to this
codebase.
