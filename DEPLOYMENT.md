# Deployment

Sitemap Tools Suite is a standard Next.js 16 app with three API routes. It runs
on Vercel, in Docker, or on any host with Node.js 20.19 or newer.

## Before you deploy

```bash
npm run verify
```

Type-check, lint, tests and build must all pass; CI runs the same thing. The
build downloads the Inter and JetBrains Mono fonts from Google Fonts (through
`next/font`, which then serves them from your own domain), so the build machine
needs internet access.

## Configuration

Every variable has a working default; [.env.example](.env.example) lists them
all with explanations, and the README has the full table. For a public
deployment, these are the ones to think about:

| Variable | When to set it |
| --- | --- |
| `NEXT_PUBLIC_SITE_URL` | The public URL, used for canonical links, `robots.txt` and `sitemap.xml`. Build-time. On Vercel it can be left unset: the production domain Vercel assigns is used. Elsewhere the default is `http://localhost:3000`. |
| `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | On Vercel, Netlify, Cloud Run or anything that autoscales. See below. |
| `RATE_LIMIT_TRUSTED_HEADER` | The one header your proxy rewrites with the caller's address. The default, `x-forwarded-for`, is right for Vercel (which overwrites it), nginx configured as below, and Docker behind such a proxy. Use `cf-connecting-ip` behind Cloudflare. |
| `NEXT_PUBLIC_BASE_PATH` | Only to serve the app under a sub-path such as `/tools`. Build-time. |

### Why Upstash matters

The rate limiter falls back to in-process counters when Upstash is not
configured. On a single long-running server that is correct. On a platform that
runs several instances, each keeps its own counters, so every budget (per
client and per destination) is multiplied by the instance count.

Both outbound routes make requests on a caller's behalf, so a weak limit lets
the deployment be used as a proxy and amplifier. Set the Upstash variables on
any public deployment of that kind; the free tier is enough.

1. Create a Redis database at [upstash.com](https://upstash.com/) in a region near your deployment.
2. Copy its REST URL and REST token.
3. Add both as environment variables on your host and redeploy.

## Vercel

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https://github.com/Primus-Izzy/Site-Map-to-CSV-Converter)

Or import the repository at [vercel.com/new](https://vercel.com/new). Vercel
detects Next.js; `vercel.json` sets `npm ci` as the install command and gives
both outbound routes a 30-second limit, which the app's own 25-second deadlines
stay inside.

After the first deploy, add the Upstash variables under **Project Settings →
Environment Variables** and redeploy. Add `NEXT_PUBLIC_SITE_URL` too once you
attach a custom domain, because it is compiled in at build time.

From the command line instead:

```bash
npm i -g vercel
vercel login
vercel --prod
```

## Docker

The image is a multi-stage build that produces Next's standalone server, runs
as a non-root user on Node 22, and checks `/api/health`.

`NEXT_PUBLIC_*` values are compiled into the client bundle, so they are build
arguments, not runtime variables. The Dockerfile declares
`NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_BASE_PATH`, `NEXT_PUBLIC_MAX_FILE_SIZE`,
`NEXT_PUBLIC_MAX_SITEMAPS` and `NEXT_PUBLIC_MAX_ENTRIES`; Docker silently
discards a build argument the Dockerfile does not declare.

```bash
docker build --build-arg NEXT_PUBLIC_SITE_URL=https://tools.example.com -t sitemap-tools .
docker run -p 3000:3000 sitemap-tools
```

Server-side settings are ordinary runtime variables:

```bash
docker run -p 3000:3000 \
  -e UPSTASH_REDIS_REST_URL=https://your-db.upstash.io \
  -e UPSTASH_REDIS_REST_TOKEN=your-token \
  sitemap-tools
```

The image sets `HOSTNAME=0.0.0.0` so the server listens on every interface;
leave it that way, or the health check cannot reach the server.

For anything public, serve it behind a TLS-terminating proxy that sets
`X-Forwarded-For` to the caller's address and does not pass on a
client-supplied value, because the rate limiter reads that header. Opening the
container directly over plain http (for a quick test on a LAN) also works.

## Any Node host

```bash
npm ci
npm run build
npm start
```

The server listens on port 3000; change it with `PORT` or `npm start -- -p 8080`.
Put it behind a TLS-terminating reverse proxy and bind it to localhost
(`npm start -- -H 127.0.0.1`) so the proxy is the only way in: the rate limiter
trusts the header that proxy sets.

## Netlify

Netlify's Next.js runtime supports App Router apps with route handlers. Set the
build command to `npm run build` and the same environment variables. This
target is not tested by the project.

## Hosting under a sub-path (example.com/tools)

Set both variables **before building**. `NEXT_PUBLIC_BASE_PATH` is compiled into
every asset URL, so it cannot be changed by restarting:

```bash
NEXT_PUBLIC_BASE_PATH=/tools NEXT_PUBLIC_SITE_URL=https://example.com/tools npm run build
```

This prefixes the routes, the `/_next/static/*` asset URLs, and the app's own
calls to its API, which Next does not prefix automatically. The app then serves
`/tools`, `/tools/api/fetch-sitemap`, `/tools/api/check-urls` and
`/tools/api/health`.

### Alongside another site on a VPS (nginx)

The existing site keeps serving the domain; nginx hands `/tools` to the Node
process. Make sure nothing on the existing site already uses the `/tools` path.

**1. Build and install the app** outside the web root, for example
`/var/www/sitemap-tools`:

```bash
npm ci && NEXT_PUBLIC_BASE_PATH=/tools NEXT_PUBLIC_SITE_URL=https://example.com/tools npm run build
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
Environment=NEXT_PUBLIC_SITE_URL=https://example.com/tools
ExecStart=/usr/bin/npm start -- -H 127.0.0.1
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

**3. Add the nginx location blocks** inside the existing `server { }` block,
above the existing site's `location /`:

```nginx
location = /tools {
    proxy_pass http://127.0.0.1:3000;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $remote_addr;
    proxy_set_header X-Forwarded-Proto $scheme;
}

location ^~ /tools/ {
    proxy_pass http://127.0.0.1:3000;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $remote_addr;
    proxy_set_header X-Forwarded-Proto $scheme;
    # The status check streams its results.
    proxy_buffering off;
}
```

Details that cost an afternoon if missed:

- **No trailing slash on `proxy_pass`.** `http://127.0.0.1:3000;` passes the URI
  through unchanged, which is what the app expects. `http://127.0.0.1:3000/;`
  strips `/tools` and every asset 404s.
- **Both blocks are needed.** The app serves its home page at `/tools` and
  redirects `/tools/` to it, so a single `location /tools/` misses the bare
  `/tools`.
- **`^~`** stops nginx preferring a regex location (such as a `.php` handler)
  for these URLs.
- **`X-Forwarded-For $remote_addr`, not `$proxy_add_x_forwarded_for`.** The
  latter appends to whatever the caller sent, which lets anyone choose their
  identity and walk past the rate limiter. The app reads only the header named
  by `RATE_LIMIT_TRUSTED_HEADER` and only its leftmost value; leave the default.

**4. Rate limiting needs no extra service here.** The in-memory limiter is
correct for a single long-running process.

### robots.txt and sitemap.xml under a sub-path

Crawlers only read `robots.txt` at the domain root, so `/tools/robots.txt` is
ignored. Add these lines to the parent site's root `robots.txt` instead:

```
User-agent: *
Disallow: /tools/api/

Sitemap: https://example.com/tools/sitemap.xml
```

The `User-agent` line matters: a `Disallow` that does not follow one belongs to
no group and is ignored. The sitemap at `/tools/sitemap.xml` is valid where it
is, since a sitemap may cover URLs at or below its own location.

## After deploying

```bash
scripts/health-check.sh https://tools.example.com
```

It checks `/api/health`, the home page, the security headers and that the fetch
route rejects a malformed URL. To confirm the rate limiter cannot be bypassed,
send more requests than the window allows, once plainly and once with spoofed
identity headers; both runs must end in HTTP 429:

```bash
scripts/test-rate-limit.sh https://tools.example.com/api/fetch-sitemap 70 60 https://tools.example.com/sitemap.xml
```

```bash
for i in $(seq 1 70); do curl -s -o /dev/null -w "%{http_code} " -X POST https://tools.example.com/api/fetch-sitemap -H 'Content-Type: application/json' -H "X-Vercel-Forwarded-For: 10.0.0.$i" -H "CF-Connecting-IP: 10.1.0.$i" -d '{"url":"https://tools.example.com/sitemap.xml"}'; done; echo
```

Confirm SSRF protection is live. This must return an error, not a metadata
document:

```bash
curl -s -X POST https://tools.example.com/api/fetch-sitemap -H 'Content-Type: application/json' -d '{"url":"http://169.254.169.254/latest/meta-data/"}'
```

## Monitoring

`/api/health` returns status, timestamp and version and suits an uptime probe.
The server logs refused private addresses, rate-limit backend failures and
ignored invalid settings.
