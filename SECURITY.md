# Security

## Reporting a vulnerability

Please report security issues privately rather than opening a public issue. Include
reproduction steps and the affected version.

## Trust boundaries

Uploaded files never leave the browser — parsing, conversion, comparison and merging
all happen client-side. The one server-side operation is fetching a sitemap when a
user pastes a URL, which exists because browsers cannot make cross-origin requests.

That endpoint, `POST /api/fetch-sitemap`, is the security-relevant surface: it takes
a URL from an anonymous caller and makes an outbound request. Everything below is
about containing that.

## SSRF protection

An endpoint that fetches a user-supplied URL can be used to reach services that are
not reachable from the internet — cloud metadata endpoints, internal admin panels,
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
a private address — `169.254.169.254.nip.io` and `metadata.google.internal` both do.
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
sensitive — a third-party service reachable from the internet — is not blocked, and
cannot be distinguished from any other public host. Deployments with stricter needs
should add an allowlist.

## Rate limiting

The fetch endpoint is limited per IP (default 20 requests per 60 seconds). Without
it the deployment is an open proxy: anyone can use it to make requests that appear
to originate from your infrastructure, and to amplify traffic at a third party.

The limiter uses Upstash Redis when `UPSTASH_REDIS_REST_URL` and
`UPSTASH_REDIS_REST_TOKEN` are set, and process memory otherwise. **On serverless
platforms the in-memory fallback is per-instance**, so the effective limit scales
with instance count. Set the Upstash variables on any public deployment. If the
Upstash call fails the limiter degrades to in-memory rather than failing the request.

Client identity comes from the platform's forwarding headers. These are only
trustworthy behind a proxy that rewrites them (Vercel, Netlify, Cloudflare); on a
bare origin server that accepts direct connections, `X-Forwarded-For` is
caller-controlled and the limit can be evaded by rotating it.

## Resource limits

- Request bodies must be JSON; URLs longer than 2048 characters are rejected.
- Response size is capped as the body streams in (default 25MB). A `Content-Length`
  header is checked first but not trusted — it can be absent or understated.
- Outbound requests time out (default 15s).
- Sitemap index traversal is capped (default 50 child sitemaps), and total parsed
  URLs are capped (default 250,000). Without these an index listing thousands of
  children turns one request into thousands of outbound requests.

## Content handling

**XXE** — `fast-xml-parser` does not resolve external entities, so `SYSTEM` entities
pointing at local files are inert. There is a regression test for this.

**CSV injection** — a cell beginning `=`, `+`, `-`, `@`, tab, carriage return or `|`
is prefixed with a single quote. Spreadsheets execute such cells as formulas on open,
which can trigger DDE. Leading whitespace is accounted for.

**Excel export** — every cell is HTML-escaped, not just the URL. The `.xls` export is
an HTML table and Excel honours markup found in it.

**Generated XML** — values are escaped and control characters illegal in XML 1.0 are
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
