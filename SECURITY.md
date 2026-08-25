# Security

## Reporting a vulnerability

Please report security issues privately rather than opening a public issue. Include
reproduction steps and the affected version.

## Trust boundaries

Uploaded files never leave the browser, parsing, conversion, comparison and merging
all happen client-side. The one server-side operation is fetching a sitemap when a
user pastes a URL, which exists because browsers cannot make cross-origin requests.

That endpoint, `POST /api/fetch-sitemap`, is the security-relevant surface: it takes
a URL from an anonymous caller and makes an outbound request. Everything below is
about containing that.

## SSRF protection

An endpoint that fetches a user-supplied URL can be used to reach services that are
not reachable from the internet, cloud metadata endpoints, internal admin panels,
databases bound to a private interface. The defences are layered because no single
one is sufficient.

**Protocol, port and credential filtering.** Only `http` and `https`, only ports 80,
443, 8080 and 8443, and no `user:password@` in the URL.

**Address validation, not string matching.** Blocking the literal string `localhost`
is not enough. Node's URL parser normalises `2130706433`, `0x7f000001`, `127.1` and
`0177.0.0.1` all to `127.0.0.1`, but a validator still has to handle bracketed IPv6
(`[::1]`), expanded IPv6 (`0:0:0:0:0:0:0:1`), IPv4-mapped IPv6 (`::ffff:127.0.0.1`),
NAT64 (`64:ff9b::127.0.0.1`) and the trailing root dot (`localhost.`). All of these
are parsed to their actual address and checked against blocked ranges: loopback,
RFC1918 private, link-local (which covers the AWS and Azure metadata endpoint at
`169.254.169.254`), CGNAT, multicast, and the reserved blocks.

**DNS results are validated, not just hostnames.** A public hostname can resolve to
a private address, `169.254.169.254.nip.io` and `metadata.google.internal` both do.
Validation therefore happens on the resolved IP.

**Rebinding is closed at connect time.** Resolving a hostname, validating the result,
and then making the request leaves a window where DNS can change between the two
steps. Instead the check runs inside a custom `lookup` hook installed on the HTTP
agent, so it executes for the actual socket connection. There is no window.

**Every redirect hop is revalidated.** Redirects are followed manually with
`maxRedirects: 0`, and each hop runs the full validation again. Letting the HTTP
client follow redirects would only ever check the URL the user typed, and a public
host redirecting to `http://169.254.169.254/` would bypass everything.

**Upstream responses are not mirrored.** Status codes are mapped to our own rather
than passed through, so upstream behaviour does not leak into this API's contract.

Coverage for all of the above lives in `src/lib/__tests__/ssrf.test.ts`.

### Residual risk

Validation is at the IP layer. A genuinely public host that an operator considers
sensitive, a third-party service reachable from the internet, is not blocked, and
cannot be distinguished from any other public host. Deployments with stricter needs
should add an allowlist.

## Rate limiting

The fetch endpoint is limited per IP (default 60 requests per 60 seconds). Without
it the deployment is an open proxy: anyone can use it to make requests that appear
to originate from your infrastructure, and to amplify traffic at a third party.

The limiter uses Upstash Redis when `UPSTASH_REDIS_REST_URL` and
`UPSTASH_REDIS_REST_TOKEN` are set, and process memory otherwise. **On serverless
platforms the in-memory fallback is per-instance**, so the effective limit scales
with instance count. Set the Upstash variables on any public deployment. If the
Upstash call fails the limiter degrades to in-memory rather than failing the request.

Client identity comes from exactly one header, named by
`RATE_LIMIT_TRUSTED_HEADER` and defaulting to `x-forwarded-for`. Reading a list of
platform headers looks more accommodating but is unsafe: a proxy rewrites only the
header it knows about and forwards the rest verbatim, so every other header in
such a list is caller-controlled. Under nginx, which rewrites `X-Forwarded-For`
and `X-Real-IP`, a caller sending `X-Vercel-Forwarded-For` would have received a
fresh counter on every request. Set the variable to `x-vercel-forwarded-for` on
Vercel or `cf-connecting-ip` behind Cloudflare, and leave the default elsewhere.

The header is still only trustworthy behind a proxy that rewrites it. On an
origin server reachable directly, bypassing the proxy, the value is whatever the
caller sends. Bind the Node process to localhost so the proxy is the only path in.

The limiter call to Upstash is bounded by `RATE_LIMIT_BACKEND_TIMEOUT_MS` (1.5s by
default) because it runs before anything else in the request. Upstash pipeline
errors arrive inside an HTTP 200 body, so per-command failures are inspected
rather than assumed absent; a failing counter falls back to the in-memory window
instead of silently letting every request through.

## URL status checking

`POST /api/check-urls` turns one request into one outbound request per URL, which
makes it the most dangerous surface in the app: uncontained, it is a traffic
amplifier aimed at whatever host a caller names. Six things bound it.

Every URL runs through the same `validateUrl` and safe-lookup agents as the
sitemap fetcher, individually, and again on every redirect hop.

All URLs in one request must share a hostname, checked against the first, and a
redirect that leaves that host is reported rather than followed. Without this the
endpoint would send traffic to fifty unrelated domains for a stranger.

There is a server-enforced cap on URLs per request (`URL_CHECK_MAX_URLS`, 50 by
default). The client sends a sample; the server does not trust it.

The endpoint has its own rate-limit bucket (`RATE_LIMIT_URL_CHECK_MAX`, 4 per
minute by default) rather than sharing the fetch budget, so an allowance spent on
one cannot buy the other.

Concurrency is low (3) and each URL has a short timeout (8s).

Requests use HEAD, falling back to a ranged GET only on 405 or 501, which mean the
server dislikes the method rather than that the page is missing.

Results stream back as newline-delimited JSON, so a run cannot silently hold a
connection open while buffering.

Raising any of these limits raises how much traffic a stranger can direct at a
third party through your deployment. That is the trade being made, and it should
be made deliberately.

## Resource limits

- Request bodies must be JSON; URLs longer than 2048 characters are rejected.
- Response size is capped as the body streams in (default 25MB). A `Content-Length`
  header is checked first but not trusted, it can be absent or understated.
- Outbound requests time out (default 15s). That timeout bounds only the wait for
  response headers, so the body read has its own idle deadline
  (`BODY_IDLE_TIMEOUT`, 10s) and total deadline (`BODY_TOTAL_TIMEOUT`, 60s).
  Without them a server sending one byte at a time would hold a connection open
  indefinitely, and a handful of such requests would exhaust the pool.
- The in-memory counter map is bounded. It sweeps at most once per window, and
  evicts oldest-first in insertion order when it exceeds its ceiling, so neither
  memory nor CPU grows with a flood of unique identifiers.
- Sitemap index traversal is capped (default 50 child sitemaps), and total parsed
  URLs are capped (default 250,000). Without these an index listing thousands of
  children turns one request into thousands of outbound requests.

## Content handling

**XXE**, `fast-xml-parser` does not resolve external entities, so `SYSTEM` entities
pointing at local files are inert. There is a regression test for this.

**CSV injection**, a cell beginning `=`, `+`, `-`, `@`, tab, carriage return or `|`
is prefixed with a single quote. Spreadsheets execute such cells as formulas on open,
which can trigger DDE. Leading whitespace is accounted for.

**Excel export**, every cell is HTML-escaped, not just the URL. The `.xls` export is
an HTML table and Excel honours markup found in it.

**Generated XML**, values are escaped and control characters illegal in XML 1.0 are
stripped. CSV import rejects any scheme other than `http` and `https`, so
`javascript:` and `data:` URLs cannot reach a generated sitemap.

## HTTP headers

Set in `next.config.js`: a Content-Security-Policy restricting everything to same
origin with no third-party sources, HSTS with preload, `X-Frame-Options: DENY`,
`X-Content-Type-Options: nosniff`, a referrer policy, and a permissions policy
denying camera, microphone and geolocation. API responses are marked `no-store`.
`X-Powered-By` is disabled.

`script-src` and `style-src` include `'unsafe-inline'` because the Next.js App Router
injects inline bootstrap scripts and styled-jsx. Removing that requires per-request
nonces, which needs middleware.

## Dependencies

CI runs `npm audit --omit=dev --audit-level=high` on every push and pull request.
Development-only advisories (currently in ESLint's dependency tree) do not ship in
the production bundle, which is why the audit job scopes itself with `--omit=dev`.

## Pre-deployment checklist

- [ ] `NEXT_PUBLIC_SITE_URL` set to the real domain
- [ ] `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` set
- [ ] HTTPS enforced
- [ ] `npm run verify` passes
- [ ] Security headers confirmed on the live domain
- [ ] Error tracking configured
