# Security

## Reporting a vulnerability

Please report security issues privately, not in a public issue: use **Report a
vulnerability** on the repository's **Security** tab on GitHub. Include
reproduction steps and the affected version or commit. You should get an
acknowledgement within a week.

## Trust boundaries

Uploaded files never leave the browser: parsing, conversion, validation,
comparison, merging and splitting all happen client-side.

Two server routes make outbound requests on an anonymous caller's behalf, and
they are the security-relevant surface:

- `POST /api/fetch-sitemap` fetches a sitemap, sitemap index, text URL list or
  robots.txt by URL, because a browser cannot fetch another origin.
- `POST /api/check-urls` requests a sample of a sitemap's URLs and reports the
  status each returns.

Everything below is about containing those two. Both send every request through
one module, `src/lib/safeFetch.ts`, which uses the connection agents in
`src/lib/ssrf.ts`. There is no other outbound path.

## SSRF protection

An endpoint that fetches a user-supplied URL can be used to reach services that
are not reachable from the internet: cloud metadata endpoints, internal admin
panels, databases bound to a private interface. The defences are layered
because no single one is sufficient.

**Protocol, port and credential filtering.** Only `http` and `https`, only ports
80, 443, 8080 and 8443, and no `user:password@` in the URL.

**Address validation, not string matching.** Node's URL parser normalises
`2130706433`, `0x7f000001`, `127.1` and `0177.0.0.1` to `127.0.0.1`, and the
validator also handles bracketed IPv6 (`[::1]`), expanded IPv6, IPv4-mapped
IPv6 (`::ffff:127.0.0.1`), NAT64 (`64:ff9b::/96`), 6to4, Teredo, ISATAP and a
trailing root dot (`localhost.`). Each is parsed to the address it really names
and checked against the blocked ranges: loopback, RFC 1918, link-local (which
covers the metadata endpoint at `169.254.169.254`), CGNAT (which covers
Alibaba's `100.100.100.200`), unique local IPv6 (which covers AWS's
`fd00:ec2::254`), multicast and the reserved and documentation blocks. Names
such as `localhost`, `*.internal` and single-label hosts are refused outright.

**DNS is resolved once and the result is pinned.** A public name can resolve to
a private address (`169.254.169.254.nip.io` does). The agents in `ssrf.ts`
override the connection step: they resolve the hostname exactly once, validate
every address returned, and open the socket to the validated address
themselves. There is no separate check followed by a second lookup, so a DNS
record that changes in between (rebinding) has nothing to change. If any
answer is private it is discarded; if no answer is public the request is
refused before a socket exists. TLS still verifies the certificate against the
original hostname.

**Proxy settings cannot route around it.** Requests use `node:http` directly,
which ignores `HTTP_PROXY` and `HTTPS_PROXY`. A proxy resolves the target
hostname itself, out of reach of the checks above. (The previous HTTP client,
axios, honoured those variables, so on a host with a proxy configured the DNS
check never ran for `https://` URLs.)

**Every redirect hop is revalidated.** Redirects are never followed
automatically. Each `Location` is resolved against the current URL, run
through the URL validation again, and then resolved, validated and pinned again
by the agents. A public host redirecting to `http://169.254.169.254/` is refused
at that hop. At most five redirects are followed (three for status checks).

**The network cannot be mapped through error messages.** A URL that names a
blocked target is reported plainly, since that is derived from the URL alone.
A hostname that only resolves to private addresses gets exactly the same answer
as a hostname that does not exist, so the endpoint cannot be used to discover
which internal names the server's resolver knows. Refusals are logged on the
server for the operator.

**Upstream responses are not mirrored.** Status codes are mapped to our own,
so upstream behaviour does not leak into this API's contract.

### Residual risk

Validation is at the IP layer. A genuinely public host that an operator
considers sensitive cannot be distinguished from any other public host.
Deployments with stricter needs should add an allowlist.

## Rate limiting

Two kinds of budget apply, and both are enforced before any outbound request:

| Budget | Default | Variable |
| --- | --- | --- |
| Fetches per client | 60 per 60 s | `RATE_LIMIT_MAX_REQUESTS`, `RATE_LIMIT_WINDOW_SECONDS` |
| Fetches of one destination host, all clients together | 120 per 60 s | `FETCH_HOST_MAX_REQUESTS` |
| Status-check runs per client | 4 per 60 s | `RATE_LIMIT_URL_CHECK_MAX`, `RATE_LIMIT_URL_CHECK_WINDOW` |
| URLs checked on one destination host, all clients together | 200 per 60 s | `URL_CHECK_HOST_MAX` |

The per-client budget stops one caller from running up outbound traffic. The
per-destination budget is what stops the deployment being pointed at a single
third-party site by many callers at once, or by one caller with many
addresses. Redirect hops are charged to the host they reach.

Client identity comes from exactly one header, named by
`RATE_LIMIT_TRUSTED_HEADER` and defaulting to `x-forwarded-for`, and only its
leftmost value is used. Reading a list of platform headers looks more
accommodating but is unsafe: a proxy rewrites only the header it knows about and
forwards the rest verbatim, so every other header in such a list is
caller-controlled. IPv6 callers are counted per `/64`, because one subscriber is
normally given a whole `/64` and could otherwise rotate through fresh counters.

The header is only trustworthy behind a proxy that rewrites it. Vercel
overwrites `x-forwarded-for`, so the default is right there; behind Cloudflare
use `cf-connecting-ip`; behind nginx, set the header with `$remote_addr`, not
`$proxy_add_x_forwarded_for`. On an origin server reachable directly, the value
is whatever the caller sends, so bind the Node process to localhost and let the
proxy be the only path in. When the header is missing entirely, all such
callers share one budget and the server logs a warning.

The limiter uses Upstash Redis when `UPSTASH_REDIS_REST_URL` and
`UPSTASH_REDIS_REST_TOKEN` are set, and process memory otherwise. **On
serverless and autoscaling hosts the in-memory fallback is per instance**, so
every budget above scales with the instance count. Set the Upstash variables on
any public deployment of that kind. The Upstash call is bounded by
`RATE_LIMIT_BACKEND_TIMEOUT_MS` (1.5 s). Upstash reports pipeline errors inside
an HTTP 200 body, so those are inspected; a failing backend falls back to the
in-memory window rather than letting every request through.

## URL status checking

`POST /api/check-urls` turns one request into one outbound request per URL,
which makes it the most dangerous surface in the app: uncontained, it is a
traffic amplifier aimed at whatever host a caller names. It is bounded by:

- the same SSRF validation and pinned agents as the fetcher, per URL and per hop
- one hostname per request, checked against the first URL; a redirect that
  leaves that host is reported, not followed
- a server-enforced cap on URLs per request (`URL_CHECK_MAX_URLS`, 50)
- its own per-client budget and a per-destination budget, above
- low concurrency (`URL_CHECK_CONCURRENCY`, 3)
- a deadline per URL covering every hop (`URL_CHECK_TIMEOUT`, 8 s) and one for
  the whole run (`URL_CHECK_TOTAL_TIMEOUT`, 25 s); URLs not started by then are
  reported as not checked
- HEAD requests, falling back to a one-byte ranged GET only on 405 or 501
- cancellation: when the browser stops reading, requests in flight are dropped

Each URL costs at most five requests (a HEAD per hop, then one GET). Results
stream back as newline-delimited JSON. Raising any of these limits raises how
much traffic a stranger can direct at a third party through your deployment.

## Resource limits

- Request bodies are read under a cap (8 KB for a fetch, 256 KB for a status
  check) while the stream arrives, so a chunked request without a
  `Content-Length` cannot make the server buffer it.
- Each request must return headers within `FETCH_TIMEOUT` (15 s), and that
  deadline covers the DNS lookup and the connection, not just the wait after
  connecting.
- The body has an idle deadline (`BODY_IDLE_TIMEOUT`, 10 s) and a ceiling
  (`BODY_TOTAL_TIMEOUT`, 60 s), and the whole fetch, redirects included, has a
  hard deadline (`FETCH_TOTAL_TIMEOUT`, 25 s).
- Response size is capped (`MAX_SITEMAP_BYTES`, 25 MB) on the bytes received and
  again after decompression, so neither a large body nor a gzip bomb gets
  through. That applies to transport compression and to a `.xml.gz` file.
- When the caller disconnects, the upstream request is cancelled.
- The in-memory counter map is bounded: it sweeps at most once a minute and
  evicts oldest-first when over its ceiling.
- Sitemap index traversal is capped in the browser (`NEXT_PUBLIC_MAX_SITEMAPS`,
  50 children) and so are parsed URLs (`NEXT_PUBLIC_MAX_ENTRIES`, 250,000).
- A misconfigured limit (not a whole number, or out of range) falls back to its
  default instead of becoming `NaN`.

## Content handling

**XXE.** `fast-xml-parser` does not resolve external entities, so `SYSTEM`
entities pointing at local files are inert. There is a regression test.

**Links from untrusted files.** Sitemap URLs are only rendered as clickable
links when they are `http` or `https`; anything else, including `javascript:`
and relative URLs, is shown as text.

**CSV injection.** A cell beginning `=`, `+`, `-`, `@`, tab, carriage return or
`|`, after any leading whitespace, is prefixed with a single quote, because
spreadsheets execute such cells as formulas on open.

**Excel export.** Every cell is HTML-escaped. The `.xls` export is an HTML table
and Excel honours markup found in it.

**Generated XML.** Values are escaped and control characters illegal in XML 1.0
are stripped. CSV import rejects any scheme other than `http` and `https`, so
`javascript:` and `data:` URLs cannot reach a generated sitemap.

## HTTP headers

Set in `next.config.js`: a Content-Security-Policy restricting everything to
same origin with no third-party sources, HSTS, `X-Frame-Options: DENY`,
`X-Content-Type-Options: nosniff`, a referrer policy, and a permissions policy
denying camera, microphone and geolocation. API responses are marked
`no-store`. `X-Powered-By` is disabled.

`script-src` and `style-src` include `'unsafe-inline'` because the Next.js App
Router injects inline bootstrap scripts. Removing it requires per-request
nonces, which needs middleware. `'unsafe-eval'` is only added for the
development server.

## How this is tested

`src/lib/__tests__/safeFetch.test.ts`, `fetchSitemapRoute.test.ts`,
`checkUrlsRoute.test.ts`, `rateLimit.test.ts` and `ssrf.test.ts` cover every
property above against a local fixture server: refusal of private, loopback,
link-local and metadata addresses on the first request and on every redirect
hop; one DNS lookup per connection with the validated address dialled; immunity
to proxy variables; header, idle and total deadlines; size caps including gzip
bombs; redirect limits; per-client and per-destination budgets; cancellation;
and identical errors for private and missing hosts.

They reach the fixture server through an injectable seam in `ssrf.ts` that
replaces the resolver and the socket connector. It does not relax anything:
every address the test resolver returns still goes through the same validation,
and the connector is only handed addresses that passed. Installing it requires
running code inside the server process.

## Dependencies

CI runs `npm audit --omit=dev --audit-level=high` on every push and pull
request. Production dependencies are kept small: Next.js, React,
`fast-xml-parser`, `papaparse`, `lucide-react` and three styling helpers.

## Pre-deployment checklist

- [ ] `NEXT_PUBLIC_SITE_URL` set to the real domain (on Vercel the assigned production domain is used if it is unset)
- [ ] `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` set on serverless hosts
- [ ] `RATE_LIMIT_TRUSTED_HEADER` matches the proxy in front of the app
- [ ] HTTPS enforced by the host or proxy
- [ ] `npm run verify` passes
- [ ] Security headers confirmed on the live domain
