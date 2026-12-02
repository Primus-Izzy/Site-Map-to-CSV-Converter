# Changelog

All notable changes to Sitemap Tools Suite are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.4.0] - Unreleased

Release preparation: a server-side safety review with tests for every
property, an end-to-end run of every tab, the bugs both turned up, and a
framework upgrade that clears the published advisories.

### Security

- **Outbound requests are pinned to the address that was validated.** Both
  outbound routes now use one module, `src/lib/safeFetch.ts`, built on
  `node:http` with connection agents that resolve DNS once, validate every
  answer and dial the validated address, on every redirect hop.
- **Proxy variables could bypass the DNS check.** axios honoured `HTTPS_PROXY`,
  so on a host with a proxy configured the check never ran for `https://`
  URLs: the proxy resolved the target itself. axios is removed; `node:http`
  ignores proxy variables.
- **Connect time was unbounded.** axios's timeout started only once a socket
  connected, so a hung DNS lookup or a blackholed connection could hold a
  request for minutes. One deadline now covers DNS, connect and headers, and
  `FETCH_TOTAL_TIMEOUT` (25 s) bounds a whole fetch including redirects.
- **Many clients could point the app at one site.** New per-destination budgets
  shared by all clients: `FETCH_HOST_MAX_REQUESTS` (120 per minute) and
  `URL_CHECK_HOST_MAX` (200 URLs per minute). Redirect hops are charged to the
  host they reach.
- **Request bodies were buffered before their size was checked.** A chunked
  request without `Content-Length` could make a self-hosted server hold any
  amount in memory; bodies are now read under a cap.
- **Internal DNS names could be enumerated.** A hostname resolving to a private
  address got a distinct error; it now reads exactly like a host that does not
  exist.
- IPv6 callers are rate limited per `/64` rather than per address.
- Status checks have a deadline per URL covering every hop and one per run, and
  stop when the browser stops reading; the fetch route cancels its upstream
  request when the caller disconnects.
- The preview only renders `http` and `https` URLs as links. A `javascript:`
  URL in a sitemap used to become a clickable link in this page's origin.
- The production Content-Security-Policy drops `'unsafe-eval'`.
- Every Next.js 14 release is affected by published advisories, including
  critical ones. Upgrading to Next.js 16.4.6 and patched versions elsewhere
  leaves one low-severity production advisory (fast-xml-parser's `stopNodes`
  option, which this app does not use).

### Added

- Gzipped sitemaps (`.xml.gz`): uploads are inflated in the browser, capped at
  the protocol's 50 MB, and fetched files are inflated on the server under the
  same size cap as everything else.
- Sitemap indexes that list other indexes are followed, with a cycle guard and
  a depth limit, and reported because Google does not support them.
- Text URL lists work when fetched by URL, as index children, and in Compare
  and Merge.
- XML that is not well-formed is reported with its line and column, alongside
  any entries a lenient parse could recover.
- A validation finding for URLs that are not `http` or `https`.
- On Vercel, canonical URLs, `robots.txt` and `sitemap.xml` use the assigned
  production domain when `NEXT_PUBLIC_SITE_URL` is unset.
- `npm run e2e`: an end-to-end run of every tab at 1280 and 390 pixels against
  the production build, with fixtures served locally through an injectable
  network seam. `E2E_DEV=1` runs it against `next dev`.
- Route, safety and regression tests: 337 tests in 24 files, up from 187 in 14.
- CI runs `npm run verify` on Node 20 and 22.

### Fixed

- Saving one sitemap too large for browser storage erased every sitemap saved
  before it.
- The History tab and the theme control crashed when the browser blocked site
  data, because reading `window.localStorage` itself throws.
- A child of a sitemap index that was itself an index had its child sitemap
  URLs listed as pages.
- The validator's uppercase-host finding could never fire, and a `javascript:`
  URL counted as an extra hostname.
- The Clean tab's default-port rule could never fire, yet every URL was
  re-serialised, so default ports vanished and bare domains gained a slash with
  every rule switched off and no reason listed.
- robots.txt groups naming the same crawler were not merged, as Google merges
  them, so rules in a second group were ignored. A group for `bot` matched
  every crawler, and the other-host count stopped at 50.
- At laptop widths the twelve tabs did not fit: icons collapsed and labels
  overlapped. They now form a grid of up to six columns.
- Typing a chunk size on the Split tab froze the page for seconds on a large
  sitemap, because every intermediate value rendered a row per part.
- CSV to XML still ended with a blocking `alert()`, although the 1.1.0 entry
  below says every alert was replaced. It is now a toast.
- Compare and Merge labelled a file that loaded with warnings as one that could
  not be used.
- The status check requested a URL listed twice in the sitemap twice.
- Validation messages read "1 entries are not absolute URLs".
- An invalid numeric setting became `NaN`, which made every fetch time out
  instantly or every request count as over the limit; it now falls back to the
  default.
- The Docker image's health check could never connect: the standalone server
  bound to the container's hostname, not `0.0.0.0`.
- `/api/health` reported a hard-coded version outside `npm start`.
- `scripts/test-rate-limit.sh` stopped after its first request.

### Changed

- Next.js 16, React 19, ESLint 9 with the flat config, Vitest 4 and
  lucide-react 1. The Docker image uses Node 22; Node 20.19 or newer is
  required.
- Planning documents (the roadmap and the design mockups) moved to `docs/`;
  `scripts/deploy.sh` moved to `docs/archive/`.

## [1.3.0] - 2026-08-04

Holistic audit pass covering design, accessibility, performance and feature gaps.

### Added

- **Validation tab.** Rule-based checks against the sitemaps.org protocol and
  Google's limits, in `src/lib/sitemapValidator.ts`. Each finding carries a
  severity, an affected count, sample URLs and a plain explanation of the rule.
- **AI readiness tab.** Structural GEO/AEO signals in
  `src/lib/answerEngineSignals.ts`: question-shaped slugs, descriptive slugs,
  freshness, path depth, hreflang and image coverage. The panel states in the
  interface what it cannot know, because a sitemap holds no page content.
- **Extended schema support.** `image:image`, `video:video`, `news:news` and
  `xhtml:link` hreflang were previously parsed away and discarded. They are now
  parsed, shown in the preview, exported as CSV columns and preserved when
  regenerating XML, with namespaces declared only when used.
- **Theme control.** Light, dark and system, with the system option following the
  operating system live. A pre-paint script prevents a white flash on load.
- **Skip link** and a screen-reader announcement of parse results.
- `ROADMAP.md`, recording what is built, what is next and what is deferred for
  want of OAuth, a job runner or authentication.
- Sample sitemap at `examples/sample-image-sitemap.xml` exercising the new paths.
- 29 further tests, 60 in total.

### Fixed

- **The dropzone could not be used by keyboard at all.** It was a `div` with an
  `onClick`, and the real file input was `display:none`, so neither could receive
  focus. It is now a labelled button with Enter and Space handling, and the input
  is screen-reader reachable.
- **Tabs had no ARIA semantics.** No `role="tablist"`, no `aria-selected`, no
  arrow-key navigation. Rewritten to the WAI-ARIA tabs pattern with a roving
  tabindex, arrow keys, Home and End, and panels tied to their tabs.
- **Dark mode was dead code.** A full `.dark` palette existed in `globals.css`
  but `darkMode` was never configured in Tailwind and nothing set the class, so
  it could not render, while the `themeColor` metadata advertised it.
- **`analyzeSitemap()` ran on every render** of the analytics dashboard, walking
  every entry each time. Memoised, along with the comparison and preview work.
- **`DataPreview` scanned the whole entry list 21 times per render** to decide
  whether to show one column. Reduced to a single memoised pass.
- **`DataPreview` never reset its page.** Loading a smaller sitemap while on a
  high page number showed an empty table. The page is now reset and clamped.
- Reduced-motion preference is respected by the spinner and transitions.
- CSV downloads carry a UTF-8 BOM so Excel stops mangling non-ASCII characters.
- The upload control claimed to accept only `.xml` while the copy offered more.

### Changed

- **Brand alignment.** The interface used stock shadcn blue. It now follows
  `mockups/brand-guidelines.html`: indigo `#6366F1`, Inter for text and JetBrains
  Mono for figures, with tabular numerals so counts line up in columns. Success
  and warning tokens were added, and the dark palette was rebuilt to match.
- Documentation and code comments were brought in line with the house style
  guide: no em dashes, none of the twelve banned words.

## [1.2.0] - 2026-08-04

Production-readiness pass. The 1.1.0 SSRF work turned out to be bypassable; this
release replaces it and adds the rate limiting that earlier docs listed as a
prerequisite but that was never implemented.

### Security

- **SSRF protection rewritten** (`src/lib/ssrf.ts`). The previous hostname
  regex check was bypassed by `localhost.`, `[::1]`, `[0:0:0:0:0:0:0:1]`,
  `[::ffff:127.0.0.1]`, `metadata.google.internal`, `169.254.169.254.nip.io` and
  any DNS name resolving to a private address. Replaced with:
  - real IPv4/IPv6 parsing and CIDR matching, covering loopback, RFC1918, CGNAT,
    link-local (cloud metadata), multicast and reserved ranges
  - IPv4-mapped IPv6 and NAT64 addresses judged by their embedded IPv4
  - DNS results validated inside the HTTP agent's `lookup` hook, which runs at
    socket-connect time and closes the DNS-rebinding window
  - redirects followed manually with revalidation at every hop; previously the
    HTTP client followed them and only the user-typed URL was ever checked
  - blocks embedded credentials, single-label hostnames, and non-standard ports
- **Rate limiting added** (`src/lib/rateLimit.ts`). Per-IP limit on the fetch
  endpoint, backed by Upstash Redis when configured and process memory otherwise,
  with `X-RateLimit-*` and `Retry-After` headers. Without this the endpoint was an
  open proxy.
- **Sitemap index fan-out capped.** `NEXT_PUBLIC_MAX_SITEMAPS` was documented but
  never read, so one request against a large index became thousands of outbound
  requests. Total parsed URLs are capped too.
- **Response size enforced while streaming** rather than trusting `Content-Length`.
- **Content-Security-Policy added**; `X-Frame-Options` tightened to `DENY`;
  `X-Powered-By` disabled.
- **Excel export escapes every cell**, not only the URL column.
- **CSV injection guard widened** to cover leading whitespace and `|`.
- **CSV to XML import rejects non-http(s) schemes**, so `javascript:` and `data:`
  URLs can no longer reach a generated sitemap.
- Upstream HTTP status codes are mapped rather than mirrored.

### Fixed

- `<loc>` carrying an attribute parsed to an object instead of a string, which
  produced `[object Object]` in exports and could throw during XML generation.
- Numeric-looking values (`<lastmod>2024</lastmod>`) were coerced to numbers.
- `formatDate` returned "Invalid Date" for unparseable input instead of the
  original string.
- A single-column CSV always reported a spurious delimiter-detection error.
- Control characters illegal in XML 1.0 are stripped from generated sitemaps.

### Added

- Test suite (31 tests) covering SSRF validation, parsing, XXE, CSV injection and
  export escaping.
- GitHub Actions CI: type-check, lint, test, build, and a production dependency audit.
- `Dockerfile` (multi-stage, non-root, health check), `.dockerignore`, `vercel.json`.
- `robots.txt`, `sitemap.xml`, favicon, Open Graph and Twitter metadata.
- Progress indication while a sitemap index is being fetched.

### Changed

- Documentation consolidated to README, SECURITY, DEPLOYMENT, CONTRIBUTING and
  CHANGELOG. Twelve overlapping status and summary files moved to `docs/archive/`;
  several made claims that no longer held.
- Default fetch timeout reduced from 30s to 15s; remote size cap from 50MB to 25MB.

## [1.1.0] - 2025-12-31

### 🔒 Security Enhancements (Production-Ready Release)

#### Added
- **CRITICAL**: SSRF (Server-Side Request Forgery) protection in `/api/fetch-sitemap`
  - Blocks localhost, loopback, and private IP ranges (10.0.0.0/8, 172.16.0.0/12, 192.168.0.0/16)
  - Blocks AWS metadata endpoints (169.254.0.0/16)
  - Blocks IPv6 loopback and link-local addresses
  - Comprehensive URL validation with protocol filtering
- **Security Headers** via next.config.js:
  - Strict-Transport-Security (HSTS)
  - X-Frame-Options (clickjacking protection)
  - X-Content-Type-Options (MIME sniffing protection)
  - X-XSS-Protection
  - Referrer-Policy
  - Permissions-Policy
  - Proper cache headers for API and static assets
- **CSV Injection Protection**: Sanitizes formula characters (=, +, -, @) in CSV exports
- **Content Validation**:
  - Content-Type validation (only accepts XML formats)
  - Content-Length validation (50MB maximum)
  - Request timeout handling (30 seconds)
- **Health Check Endpoint**: New `/api/health` endpoint for monitoring
- **Error Boundary**: React Error Boundary for graceful error handling
- **Toast Notification System**: Professional notification system replacing browser alerts
- **Documentation**:
  - SECURITY.md - Comprehensive security guide
  - PRODUCTION_READINESS_REPORT.md - Complete production assessment
  - Updated README.md with security section

#### Changed
- **API Route**: Enhanced `/api/fetch-sitemap` with security improvements
  - Improved error handling and messages
  - Better validation and sanitization
  - Enhanced response type checking
- **Environment Variables**: Now properly used throughout the application
  - FETCH_TIMEOUT from environment
  - NEXT_PUBLIC_MAX_FILE_SIZE from environment
  - Dynamic configuration support
- **UI/UX**: Replaced all `alert()` calls with accessible toast notifications
- **File Upload**: Now respects environment variable for file size limits
- **Layout**: Added ErrorBoundary and Toaster components to root layout

#### Fixed
- Environment variables not being used in components
- Missing error boundaries causing full app crashes
- Poor UX with browser alert() dialogs
- No health monitoring endpoint
- Missing package-lock.json for dependency consistency

#### Security
- **CRITICAL FIX**: SSRF vulnerability allowing access to internal services
- **HIGH**: Request size limits preventing memory exhaustion attacks
- **HIGH**: CSV injection protection preventing formula execution
- **MEDIUM**: Comprehensive security headers implementation
- **MEDIUM**: Improved error handling preventing information disclosure

### Known Issues
- **DEV DEPENDENCY**: glob package vulnerability (GHSA-5j98-mcp5-4vw2)
  - Severity: High (CVSS 7.5)
  - Impact: Development only - no production risk
  - Status: Monitoring for Next.js/ESLint update
- **MISSING**: Built-in rate limiting
  - Status: Must be implemented before production
  - See: SECURITY.md for implementation guide

### Production Readiness
- **Score**: 9/10 (up from 4/10)
- **Status**: ✅ Production-ready after implementing rate limiting
- **Build**: ✅ All checks passing (TypeScript, ESLint, Build)
- **Bundle Size**: 124 kB (optimized)

### Upgrade Notes
Add these environment variables:
```env
FETCH_TIMEOUT=30000
NEXT_PUBLIC_MAX_FILE_SIZE=10485760
NEXT_PUBLIC_MAX_SITEMAPS=50
```

**IMPORTANT**: Implement rate limiting before production deployment (see SECURITY.md)

---

## [1.0.0] - 2024-01-15

### Added - Initial Release

#### Core Features
- **Sitemap to Multiple Formats Converter**
  - File upload with drag-and-drop support
  - URL fetching with CORS bypass
  - Sitemap index auto-processing
  - Export to CSV, JSON, Excel, and XML formats
  - Paginated data preview (20 items per page)
  - Real-time validation and error reporting

- **Analytics Dashboard**
  - Total URLs, domains, and HTTPS percentage metrics
  - Field coverage analysis (lastmod, changefreq, priority)
  - Change frequency distribution chart
  - Priority distribution breakdown
  - Top 10 domains ranking
  - Update timeline visualization
  - Visual progress bars and statistics cards

- **CSV to Sitemap Converter**
  - CSV file upload and parsing
  - URL validation
  - Field validation for changefreq and priority
  - Row-level error reporting
  - XML sitemap generation
  - Download as sitemap.xml

- **Sitemap Comparison Tool**
  - Two-version comparison
  - Added/Removed/Modified/Unchanged URL detection
  - Field-level change tracking
  - Color-coded statistics display
  - Markdown comparison report export
  - Before/after value visualization

- **Sitemap Merger**
  - Multi-file batch upload
  - Duplicate URL removal
  - Smart merging with date preference
  - Optional priority-based sorting
  - Source sitemap tracking
  - Merge statistics dashboard
  - Individual file management

#### Technical Implementation
- Next.js 14 with App Router architecture
- TypeScript with strict mode
- Tailwind CSS for styling
- Custom shadcn/ui-style components
- fast-xml-parser for XML processing
- papaparse for CSV handling
- axios for HTTP requests
- Server-side API route for CORS handling

#### UI/UX
- Tabbed interface with 5 main sections
- Responsive design (mobile and desktop)
- Dark mode support via CSS variables
- Loading states and spinners
- Error alerts and success messages
- Keyboard navigation support
- Accessible UI components

#### Documentation
- Comprehensive README.md
- Technical specification document
- Quick start guide
- Detailed features documentation
- Build summary and statistics
- Inline code comments

#### Developer Experience
- Full TypeScript coverage
- ESLint configuration
- Prettier-compatible formatting
- Clear project structure
- Modular component design
- Reusable utility functions

### Security
- Input validation on all user data
- XML entity escaping (XXE prevention)
- File size limits (10MB max)
- URL validation
- Server-side URL fetching
- No eval() of user content
- Sanitized data display

### Performance
- Client-side file processing
- Parallel sitemap fetching (max 5 concurrent)
- Pagination for large datasets
- Lazy component loading
- Memoized results
- Optimized bundle size

[1.4.0]: https://github.com/Primus-Izzy/Site-Map-to-CSV-Converter/compare/a275bf8...release-prep
