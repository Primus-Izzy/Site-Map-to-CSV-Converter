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
| `RATE_LIMIT_TRUSTED_HEADER` | The one header your proxy rewrites. Defaults to `x-forwarded-for`, which is right for nginx, Docker and a plain Node host. Set it to `x-vercel-forwarded-for` on Vercel or `cf-connecting-ip` behind Cloudflare. |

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

Set both variables **before building**, `NEXT_PUBLIC_BASE_PATH` is compiled into
every asset URL, so it cannot be changed by restarting:

```bash
NEXT_PUBLIC_BASE_PATH=/tools NEXT_PUBLIC_SITE_URL=https://example.com/tools npm run build
```

This prefixes the routes and `/_next/static/*` asset URLs, and prefixes the
client-side call to `/api/fetch-sitemap`. Next does not apply `basePath` to
`fetch()` automatically, so that one is handled in `src/lib/sitemapParser.ts`.

The app then serves `/tools`, `/tools/api/fetch-sitemap` and `/tools/api/health`.

### Alongside WordPress on a VPS (nginx)

WordPress keeps serving the site; nginx hands `/tools` to a Node process. First
make sure no WordPress page, post or category uses the `tools` slug, or the two
will fight over the URL.

**1. Build and install the app** somewhere outside the web root, e.g.
`/var/www/sitemap-tools`:

```bash
npm ci && NEXT_PUBLIC_BASE_PATH=/tools NEXT_PUBLIC_SITE_URL=https://contentika.com/tools npm run build
```

**2. Run it as a service.** `/etc/systemd/system/sitemap-tools.service`:

```ini
[Unit]
Description=Sitemap Tools Suite
After=network.target

[Service]
Type=simple
User=www-data
WorkingDirectory=/var/www/sitemap-tools
Environment=NODE_ENV=production
Environment=PORT=3000
Environment=NEXT_PUBLIC_BASE_PATH=/tools
Environment=NEXT_PUBLIC_SITE_URL=https://contentika.com/tools
ExecStart=/usr/bin/npm start
Restart=always
RestartSec=5
# Next writes to .next/cache at runtime, so that path stays writable.
ProtectSystem=full
ReadWritePaths=/var/www/sitemap-tools/.next
PrivateTmp=true
NoNewPrivileges=true

[Install]
WantedBy=multi-user.target
```

```bash
sudo systemctl enable --now sitemap-tools
```

**3. Add the nginx location blocks** inside the existing `server { }` for
contentika.com, above the WordPress `location / `:

```nginx
location = /tools {
    proxy_pass http://127.0.0.1:3000;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $remote_addr;
    proxy_set_header X-Forwarded-Proto $scheme;
}

location ^~ /tools/ {
    proxy_pass http://127.0.0.1:3000;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $remote_addr;
    proxy_set_header X-Forwarded-Proto $scheme;
}
```

Four details that will cost you an afternoon if missed:

- **No trailing slash on `proxy_pass`.** `http://127.0.0.1:3000;` passes the URI
  through unchanged, which is what the app expects. Writing
  `http://127.0.0.1:3000/;` strips `/tools` and every asset 404s.
- **Both blocks are needed.** The app serves its home page at `/tools` and
  308-redirects `/tools/` to it, so a single `location /tools/` would miss the
  bare `/tools`.
- **`^~`** stops nginx preferring WordPress's regex `.php` location for these URLs.
- **`X-Forwarded-For $remote_addr`, not `$proxy_add_x_forwarded_for`.** The latter
  appends the client-supplied header, which lets anyone spoof their identity and
  walk straight past the rate limiter. Rewriting one header is only half the job:
  nginx forwards every other header verbatim, so the app reads exactly one
  header, named by `RATE_LIMIT_TRUSTED_HEADER` and defaulting to
  `x-forwarded-for`. Leave that default on nginx. Do not add a fallback list.

**4. Add to contentika.com's root `robots.txt`** (WordPress may generate this
virtually; use a plugin's robots.txt editor or a real file):

```
User-agent: *
Disallow: /tools/api/

Sitemap: https://contentika.com/tools/sitemap.xml
```

The `User-agent` line matters: a `Disallow` that does not follow one belongs to no
group and is ignored. `Sitemap` is independent of any group, so it sits outside.

**5. Rate limiting needs no extra service here.** The in-memory limiter is correct
for a single long-running Node process. Upstash only matters on autoscaling
platforms where each instance would keep its own counter.

**6. Confirm the limiter cannot be bypassed** once the site is up. Both of these
must return HTTP 429 after the configured number of requests, and the second is
the one that catches a header-spoofing hole:

```bash
for i in $(seq 1 25); do curl -s -o /dev/null -w "%{http_code} " -X POST https://contentika.com/tools/api/fetch-sitemap -H 'Content-Type: application/json' -d '{"url":"https://example.com/sitemap.xml"}'; done; echo
```

```bash
for i in $(seq 1 25); do curl -s -o /dev/null -w "%{http_code} " -X POST https://contentika.com/tools/api/fetch-sitemap -H 'Content-Type: application/json' -H "X-Vercel-Forwarded-For: 10.0.0.$i" -H "CF-Connecting-IP: 10.1.0.$i" -d '{"url":"https://example.com/sitemap.xml"}'; done; echo
```

### On Vercel or Netlify instead

Deploy this as its own project and add a rewrite on the parent that preserves the
prefix:

```json
{ "rewrites": [{ "source": "/tools/:path*", "destination": "https://your-tools-app.vercel.app/tools/:path*" }] }
```

### robots.txt and sitemap.xml

Crawlers only read `robots.txt` from the domain root, so `/tools/robots.txt` is
ignored. Add these lines to the **parent site's** root `robots.txt` instead:

```
User-agent: *
Disallow: /tools/api/

Sitemap: https://example.com/tools/sitemap.xml
```

The sitemap at `/tools/sitemap.xml` is valid where it is, a sitemap may cover URLs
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

Note that `NEXT_PUBLIC_*` variables are inlined at build time, so they must be
passed as build args rather than at run time. The Dockerfile declares
`NEXT_PUBLIC_SITE_URL` and `NEXT_PUBLIC_BASE_PATH` as build args; Docker silently
discards an argument the Dockerfile does not declare, so adding a new one means
adding a matching `ARG` line too.

```bash
docker build --build-arg NEXT_PUBLIC_SITE_URL=https://your-domain.com -t sitemap-tools .
```

Behind a reverse proxy, make sure the proxy sets `X-Forwarded-For` and does not
pass through a client-supplied value, the rate limiter reads it.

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

Confirm SSRF protection is live, this must return an error, not a metadata document:

```bash
curl -s -X POST https://your-domain.com/api/fetch-sitemap -H 'Content-Type: application/json' -d '{"url":"http://169.254.169.254/latest/meta-data/"}'
```

Confirm rate limiting responds, send more requests than the window allows and look
for HTTP 429 plus the `X-RateLimit-*` headers.

## Monitoring

`/api/health` returns status, timestamp and version, and is suitable as an uptime
probe. For error tracking, Sentry's Next.js SDK drops in without changes to this
codebase.
