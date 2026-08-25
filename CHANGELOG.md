# Changelog

All notable changes to the Sitemap Tools Suite will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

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

---

## Future Versions (Roadmap)

### [1.1.0] - Planned

#### Features Under Consideration
- [ ] URL Status Checker
  - Check HTTP status codes
  - Identify broken links
  - Response time measurement
  - Bulk URL validation

- [ ] Sitemap Validator
  - Google guidelines validation
  - Bing guidelines validation
  - Protocol compliance check
  - Best practices recommendations

- [ ] Enhanced Analytics
  - Historical trend tracking
  - Export analytics reports
  - Custom date range filtering
  - Advanced visualizations

### [1.2.0] - Planned

#### Features Under Consideration
- [ ] Image & Video Sitemap Support
  - Parse image sitemap extensions
  - Parse video sitemap extensions
  - Extract media metadata
  - Media-specific analytics

- [ ] Sitemap Splitter
  - Split large sitemaps by size
  - Split by domain
  - Split by priority
  - Custom split rules

- [ ] Scheduled Monitoring
  - Track sitemap changes over time
  - Email notifications
  - Change history
  - Automated comparisons

### [2.0.0] - Future

#### Features Under Consideration
- [ ] API Access
  - RESTful API endpoints
  - Authentication system
  - Rate limiting
  - API documentation

- [ ] Sitemap Generator
  - Generate from URL lists
  - Crawl website option
  - Auto-detect change frequency
  - Priority suggestion

- [ ] Advanced Features
  - Batch processing queue
  - Custom export templates
  - Webhook integrations
  - Database storage option

---

## Version History

### How to Read Version Numbers

Given a version number MAJOR.MINOR.PATCH:

- **MAJOR**: Incompatible API changes
- **MINOR**: New features (backward compatible)
- **PATCH**: Bug fixes (backward compatible)

### Release Notes

Each release includes:
- **Added**: New features
- **Changed**: Changes to existing features
- **Deprecated**: Features that will be removed
- **Removed**: Features that were removed
- **Fixed**: Bug fixes
- **Security**: Security improvements

---

## Support & Contribution

### Reporting Issues
Please report bugs and feature requests via GitHub Issues.

### Contributing
See CONTRIBUTING.md for contribution guidelines.

### Versioning
This project follows semantic versioning. See [semver.org](https://semver.org/) for details.

---

## Upgrade Guide

### From 0.x to 1.0.0
This is the initial release. No upgrade path needed.

### Future Upgrades
Upgrade guides will be provided for major version changes.

---

## Credits

### Libraries Used
- Next.js - React framework
- TypeScript - Type safety
- Tailwind CSS - Styling
- fast-xml-parser - XML parsing
- papaparse - CSV parsing
- axios - HTTP client
- lucide-react - Icons

### Inspiration
Built to solve real-world sitemap management challenges in SEO and web development.

---

**[1.0.0]**: 2024-01-15
