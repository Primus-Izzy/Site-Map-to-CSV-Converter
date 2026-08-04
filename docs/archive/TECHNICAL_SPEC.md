# Technical Specification: Site Map to CSV Converter

## 1. Architecture Overview

### 1.1 Application Type
- Single Page Application (SPA) with Server-Side Rendering (SSR)
- Built on Next.js App Router architecture
- Client-side processing for file uploads
- Server-side API for URL fetching (to avoid CORS issues)

### 1.2 Key Components

```
┌─────────────────────────────────────────────┐
│           User Interface (React)            │
│  ┌────────────┐  ┌────────────┐            │
│  │File Upload │  │ URL Input  │            │
│  └────────────┘  └────────────┘            │
│         │              │                    │
│         └──────┬───────┘                    │
│                │                            │
│         ┌──────▼───────┐                    │
│         │Sitemap Parser│                    │
│         └──────┬───────┘                    │
│                │                            │
│         ┌──────▼───────┐                    │
│         │CSV Converter │                    │
│         └──────┬───────┘                    │
│                │                            │
│         ┌──────▼───────┐                    │
│         │   Download   │                    │
│         └──────────────┘                    │
└─────────────────────────────────────────────┘

Server API (Next.js Route Handlers)
└── /api/fetch-sitemap
    - Fetches remote sitemaps
    - Bypasses CORS restrictions
```

## 2. Data Models

### 2.1 Sitemap Entry

```typescript
interface SitemapEntry {
  loc: string;                    // Required: URL of the page
  lastmod?: string;               // Optional: Last modification date
  changefreq?: ChangeFrequency;   // Optional: Change frequency
  priority?: number;              // Optional: Priority (0.0-1.0)
  sitemapSource?: string;         // Source sitemap (for index files)
}

type ChangeFrequency =
  | 'always'
  | 'hourly'
  | 'daily'
  | 'weekly'
  | 'monthly'
  | 'yearly'
  | 'never';
```

### 2.2 Sitemap Index Entry

```typescript
interface SitemapIndexEntry {
  loc: string;          // URL of the sitemap
  lastmod?: string;     // Last modification date of sitemap
}
```

### 2.3 Parse Result

```typescript
interface ParseResult {
  entries: SitemapEntry[];
  isSitemapIndex: boolean;
  errors: string[];
  totalUrls: number;
}
```

## 3. Core Functionality

### 3.1 XML Parsing

**Library**: `fast-xml-parser`

**Process**:
1. Read XML file/string
2. Parse with fast-xml-parser
3. Detect if it's a sitemap or sitemap index
4. Extract entries based on type
5. Validate required fields
6. Return structured data

**XML Structure - Standard Sitemap**:
```xml
<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url>
    <loc>https://example.com/page1</loc>
    <lastmod>2024-01-15</lastmod>
    <changefreq>weekly</changefreq>
    <priority>0.8</priority>
  </url>
</urlset>
```

**XML Structure - Sitemap Index**:
```xml
<?xml version="1.0" encoding="UTF-8"?>
<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <sitemap>
    <loc>https://example.com/sitemap1.xml</loc>
    <lastmod>2024-01-15</lastmod>
  </sitemap>
</sitemapindex>
```

### 3.2 CSV Conversion

**Library**: `papaparse`

**Process**:
1. Take array of SitemapEntry objects
2. Transform to CSV format with headers
3. Generate downloadable file
4. Trigger browser download

**CSV Output Example**:
```csv
URL,Last Modified,Change Frequency,Priority,Sitemap Source
https://example.com/page1,2024-01-15,weekly,0.8,sitemap1.xml
https://example.com/page2,2024-01-14,daily,1.0,sitemap1.xml
```

### 3.3 File Upload Handling

**Process**:
1. User drags/selects file
2. Read file as text using FileReader API
3. Pass XML string to parser
4. Display results

**Constraints**:
- Max file size: 10MB
- Accepted formats: .xml, .xml.gz (gzipped sitemaps)
- Client-side processing (no upload to server)

### 3.4 URL Fetching

**Process**:
1. User enters URL
2. Frontend sends request to `/api/fetch-sitemap`
3. Server fetches sitemap using axios
4. Server returns XML content
5. Frontend parses XML
6. Display results

**Error Handling**:
- Network errors
- Invalid URLs
- CORS issues (solved by server-side fetch)
- Non-XML responses
- 404/403 errors

### 3.5 Sitemap Index Processing

**Process**:
1. Detect sitemap index by checking for `<sitemapindex>` tag
2. Extract all `<sitemap><loc>` URLs
3. Fetch each sitemap in parallel (with concurrency limit)
4. Parse each sitemap
5. Combine all entries
6. Add source sitemap to each entry
7. Generate single CSV

**Concurrency**: Limit to 5 simultaneous fetches to avoid overwhelming servers

## 4. UI/UX Design

### 4.1 Layout

- Single page application
- Centered container with max-width
- Responsive design (mobile-first)
- Clean, modern interface

### 4.2 Components

#### FileUpload Component
- Drag-and-drop zone
- File browser button
- Visual feedback on drag
- Loading state during processing
- Error display

#### URLInput Component
- Text input for URL
- Fetch button
- Loading state
- Validation feedback

#### DataPreview Component
- Table view of parsed data
- Pagination for large datasets
- Column sorting
- Search/filter functionality
- Entry count display

#### DownloadButton Component
- Download as CSV button
- Disabled state when no data
- Success feedback

### 4.3 User Flow

```
1. Landing Page
   ↓
2. Choose Input Method (File or URL)
   ↓
3. Upload/Fetch Sitemap
   ↓
4. [If Index] Fetch Referenced Sitemaps
   ↓
5. Parse & Display Preview
   ↓
6. Download CSV
```

## 5. API Specification

### 5.1 POST /api/fetch-sitemap

**Purpose**: Fetch sitemap from URL (server-side to avoid CORS)

**Request**:
```typescript
{
  url: string;  // Must be valid HTTP/HTTPS URL
}
```

**Response - Success**:
```typescript
{
  success: true;
  data: string;  // XML content
}
```

**Response - Error**:
```typescript
{
  success: false;
  error: string;  // Error message
}
```

**Status Codes**:
- 200: Success
- 400: Invalid URL
- 500: Fetch failed

## 6. Error Handling Strategy

### 6.1 Client-Side Errors

- Invalid file format → Display error message, allow retry
- File too large → Display size limit, suggest splitting
- Parse errors → Show specific error, highlight issue
- Network errors → Retry button with exponential backoff

### 6.2 Server-Side Errors

- URL fetch failures → Return descriptive error
- Timeout → 30s timeout with clear message
- Rate limiting → Implement basic rate limiting

### 6.3 Validation

**URL Validation**:
- Must be valid HTTP/HTTPS URL
- Must end with .xml or contain sitemap

**XML Validation**:
- Must be valid XML
- Must contain urlset or sitemapindex root element
- Must have at least one URL entry

## 7. Performance Considerations

### 7.1 Optimization Strategies

- **Lazy Loading**: Load UI components on demand
- **Streaming**: For large files, consider streaming parser
- **Web Workers**: Parse large XML files in background thread
- **Memoization**: Cache parsed results for re-download
- **Pagination**: Display large datasets in chunks

### 7.2 File Size Limits

- Single file: 10MB
- Sitemap index: Max 50 referenced sitemaps
- CSV generation: Handle up to 100,000 URLs

### 7.3 Loading States

- Show spinner during processing
- Progress indicator for sitemap index fetching
- Skeleton loaders for preview table

## 8. Security Considerations

### 8.1 Input Validation

- Sanitize URLs before fetching
- Validate XML structure
- Prevent XXE attacks (XML External Entity)
- Limit file sizes

### 8.2 Rate Limiting

- Limit API requests per IP
- Throttle sitemap fetches

### 8.3 Content Security

- Set proper CSP headers
- No eval() of user content
- Sanitize displayed data

## 9. Testing Strategy

### 9.1 Unit Tests

- Sitemap parser function
- CSV converter function
- URL validator
- Error handlers

### 9.2 Integration Tests

- File upload flow
- URL fetch flow
- Sitemap index processing

### 9.3 E2E Tests

- Complete user journey
- Error scenarios
- Different sitemap formats

### 9.4 Test Cases

- Valid sitemap with all fields
- Minimal sitemap (only loc)
- Sitemap index with multiple sitemaps
- Invalid XML
- Large sitemaps (performance)
- Gzipped sitemaps
- Empty sitemaps

## 10. Deployment

### 10.1 Build Configuration

- Environment: Node.js 18+
- Build command: `npm run build`
- Output: Static + Server components
- Output directory: `.next`

### 10.2 Environment Variables

```env
NEXT_PUBLIC_MAX_FILE_SIZE=10485760  # 10MB
NEXT_PUBLIC_MAX_SITEMAPS=50
FETCH_TIMEOUT=30000  # 30s
```

### 10.3 Vercel Configuration

```json
{
  "buildCommand": "npm run build",
  "devCommand": "npm run dev",
  "installCommand": "npm install",
  "framework": "nextjs"
}
```

## 11. Future Enhancements

- Support for video/image/news sitemaps
- Batch processing of multiple files
- Export to other formats (JSON, Excel)
- Save/load processing history
- Advanced filtering and sorting
- API for programmatic access
- Scheduled sitemap monitoring
- Diff between sitemap versions
