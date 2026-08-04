# Features Documentation

This document provides detailed information about all features in the Sitemap Tools Suite.

## Table of Contents

1. [Sitemap Converter](#sitemap-converter)
2. [Analytics Dashboard](#analytics-dashboard)
3. [CSV to Sitemap Converter](#csv-to-sitemap-converter)
4. [Sitemap Comparison](#sitemap-comparison)
5. [Sitemap Merger](#sitemap-merger)

---

## Sitemap Converter

The primary feature that converts XML sitemaps to multiple export formats.

### Input Methods

#### File Upload
- **Drag-and-Drop Interface**: Intuitive drag-and-drop zone
- **File Browser**: Click to browse and select files
- **File Validation**:
  - Checks file extension (.xml)
  - Validates file size (max 10MB)
  - Real-time feedback on file selection
- **Visual Feedback**: Shows selected file name and status

#### URL Fetching
- **Remote Sitemap Loading**: Fetch sitemaps from any public URL
- **CORS Handling**: Server-side fetching to bypass CORS restrictions
- **URL Validation**: Validates HTTP/HTTPS URLs before fetching
- **Error Handling**:
  - Network errors
  - Invalid URLs
  - 404/403 responses
  - Timeout handling (30s)
- **Loading States**: Visual feedback during fetch operations

### Sitemap Processing

#### Standard Sitemaps
Parses XML sitemaps following the sitemaps.org protocol:
- Extracts `<loc>` (URL) - Required
- Extracts `<lastmod>` (Last Modified Date) - Optional
- Extracts `<changefreq>` (Change Frequency) - Optional
- Extracts `<priority>` (Priority 0.0-1.0) - Optional

#### Sitemap Index Files
Automatically detects and processes sitemap index files:
- Identifies `<sitemapindex>` root element
- Extracts all `<sitemap><loc>` URLs
- Fetches referenced sitemaps in parallel (max 5 concurrent)
- Combines all entries into a single dataset
- Tracks source sitemap for each URL

### Data Preview

- **Paginated Table**: Shows 20 URLs per page
- **Sortable Columns**: Click headers to sort
- **Clickable URLs**: Direct links to pages (opens in new tab)
- **Source Tracking**: Shows which sitemap each URL came from
- **Responsive Design**: Adapts to mobile and desktop screens

### Export Formats

#### CSV Export
- **Standard Format**: Comma-separated values
- **Headers**: URL, Last Modified, Change Frequency, Priority, Sitemap Source
- **Quoted Values**: All fields properly quoted
- **Filename**: Auto-generated with timestamp (e.g., `sitemap_2024-01-15.csv`)

#### JSON Export
- **Structure**: Array of sitemap entry objects
- **Pretty Print**: Indented for readability
- **Complete Data**: All fields included
- **Use Cases**:
  - API integration
  - Data processing pipelines
  - Custom analysis tools

#### Excel Export
- **Format**: HTML-based XLS format
- **Compatibility**: Opens in Excel, Google Sheets, LibreOffice
- **Formatted Table**: Headers and data rows
- **Use Cases**:
  - Business analysis
  - Reporting
  - Sharing with non-technical users

#### XML (Sitemap) Export
- **Valid XML**: Follows sitemap protocol
- **Proper Escaping**: XML entities escaped
- **Declaration**: Includes XML declaration
- **Namespace**: Uses standard sitemap namespace
- **Use Cases**:
  - Regenerate cleaned sitemap
  - Create subset sitemaps
  - Backup sitemaps

---

## Analytics Dashboard

Comprehensive statistics and insights from sitemap data.

### Overview Metrics

Four key metrics displayed as cards:

1. **Total URLs**
   - Count of all URLs in sitemap
   - Primary metric for sitemap size

2. **Domains**
   - Number of unique domains
   - Useful for multi-domain sitemaps

3. **HTTPS Percentage**
   - % of URLs using HTTPS
   - Security indicator
   - Best practice: aim for 100%

4. **Average Priority**
   - Mean priority across all URLs
   - Range: 0.0 to 1.0
   - Helps identify prioritization strategy

### Field Coverage Analysis

Shows what percentage of URLs have optional fields:

- **Last Modified Coverage**: % with `lastmod` field
- **Change Frequency Coverage**: % with `changefreq` field
- **Priority Coverage**: % with `priority` field

**Progress Bars**: Visual representation of coverage
**Color Coding**:
- Primary (blue) for lastmod
- Green for changefreq
- Yellow for priority

### Change Frequency Distribution

Breakdown of `changefreq` values:
- Always
- Hourly
- Daily
- Weekly
- Monthly
- Yearly
- Never
- None (not specified)

**Sorted by Count**: Most common frequencies first
**Percentages**: Shows % of total URLs
**Insights**: Understand update patterns

### Priority Distribution

Categorizes URLs by priority level:

- **High Priority** (0.8 - 1.0): Most important pages
- **Medium Priority** (0.5 - 0.79): Important pages
- **Low Priority** (0.0 - 0.49): Less important pages
- **None**: No priority specified

**Use Cases**:
- Identify priority spread
- Validate SEO strategy
- Find under-prioritized content

### Top Domains

Lists top domains by URL count:
- Shows up to 10 domains
- URL count per domain
- Percentage of total
- **Use Cases**:
  - Multi-domain site analysis
  - Subdomain distribution
  - Content organization insights

### Update Timeline

Visual timeline of content updates:
- **Oldest Update**: Earliest lastmod date
- **Most Recent Update**: Latest lastmod date
- **Range**: Time span of updates

**Use Cases**:
- Content freshness check
- Identify stale content
- Update cadence analysis

---

## CSV to Sitemap Converter

Reverse conversion tool to create XML sitemaps from CSV files.

### CSV Input Requirements

**Required Column**: URL
**Optional Columns**:
- Last Modified
- Change Frequency
- Priority

**Format**: Standard CSV with headers
**Encoding**: UTF-8

### Validation

#### URL Validation
- Checks for valid URL format
- Must include protocol (http:// or https://)
- Reports invalid URLs with row numbers

#### Field Validation
- **Change Frequency**: Must be valid value (always, hourly, daily, weekly, monthly, yearly, never)
- **Priority**: Must be number between 0.0 and 1.0
- **Last Modified**: Accepts various date formats

### Error Reporting

- Lists up to 5 errors inline
- Shows row numbers for easy fixing
- Indicates total error count
- Non-blocking: Valid URLs still processed

### XML Generation

- **Valid XML**: Follows sitemap protocol specification
- **Proper Structure**: urlset with url entries
- **XML Escaping**: Special characters properly escaped
- **Namespace**: Standard sitemap namespace
- **Filename**: `converted_sitemap_[timestamp].xml`

---

## Sitemap Comparison

Tool for comparing two versions of a sitemap to identify changes.

### Comparison Algorithm

Performs URL-based comparison:
1. Creates map of URLs from both sitemaps
2. Identifies added URLs (in new, not in old)
3. Identifies removed URLs (in old, not in new)
4. Identifies modified URLs (in both, but fields changed)
5. Identifies unchanged URLs (in both, no changes)

### Change Detection

For modified URLs, detects changes in:
- **lastmod**: Date changes
- **changefreq**: Frequency changes
- **priority**: Priority changes

**Field-Level Tracking**: Shows before → after values

### Visual Results

Color-coded statistics cards:

- **Added URLs** (Green): New URLs in latest version
- **Removed URLs** (Red): URLs no longer present
- **Modified URLs** (Yellow): URLs with field changes
- **Unchanged URLs** (Blue): URLs with no changes

### Comparison Report

**Download Format**: Markdown (.md)

**Report Sections**:
1. **Summary**: High-level statistics
2. **Added URLs**: List of new URLs
3. **Removed URLs**: List of deleted URLs
4. **Modified URLs**: URLs with changes and what changed

**Use Cases**:
- Track sitemap evolution
- Audit content changes
- Document updates
- Compliance tracking

---

## Sitemap Merger

Combine multiple sitemaps into a single consolidated sitemap.

### Multi-File Upload

- **Batch Upload**: Select multiple XML files at once
- **Sequential Addition**: Add more files after initial upload
- **Individual Removal**: Remove specific sitemaps before merging
- **Visual List**: See all uploaded sitemaps with URL counts

### Merge Options

#### Remove Duplicates
**Enabled by default**

When enabled:
- Compares URLs across all sitemaps
- Keeps only unique URLs
- Tracks all source sitemaps for each URL

When a duplicate is found:
- **Prefer Newer**: If both have `lastmod`, keeps entry with newer date
- **Combine Sources**: Tracks which sitemaps contained the URL

#### Sort by Priority
**Optional**

When enabled:
- Sorts final sitemap by priority (highest first)
- Helps prioritize crawling
- Useful for large sitemaps

### Merge Process

1. Parse all uploaded sitemaps
2. Extract URLs from each
3. Apply deduplication logic (if enabled)
4. Track source for each URL
5. Sort by priority (if enabled)
6. Generate merged XML

### Merge Statistics

**Before Merge**:
- Individual sitemap sizes
- Total files being merged

**After Merge**:
- Total Input URLs
- Unique URLs (after deduplication)
- Duplicates Removed count
- Sources list

### Output

- **Filename**: `merged_sitemap_[timestamp].xml`
- **Format**: Valid sitemap XML
- **Size**: Can handle up to 100,000 URLs
- **Source Tracking**: Each URL tagged with origin sitemap(s)

### Use Cases

1. **Multi-Team Sites**: Merge sitemaps from different teams
2. **Multi-Domain Sites**: Consolidate subdomain sitemaps
3. **Content Migration**: Combine old and new site sitemaps
4. **Distributed Generation**: Merge sitemaps from different systems
5. **Testing**: Create comprehensive test sitemap from samples

---

## Common Features Across All Tools

### Error Handling

All tools include robust error handling:
- Clear error messages
- Non-blocking errors (process what's valid)
- Detailed feedback
- Recovery suggestions

### User Feedback

- **Loading States**: Spinners and progress indicators
- **Success Messages**: Confirmation of completed actions
- **Error Alerts**: Red alerts for problems
- **Info Messages**: Yellow alerts for warnings

### Responsive Design

- **Mobile-Friendly**: Works on phones and tablets
- **Desktop-Optimized**: Full features on larger screens
- **Touch-Friendly**: Large tap targets
- **Keyboard Accessible**: Full keyboard navigation

### Performance

- **Client-Side Processing**: File upload processing in browser
- **Parallel Fetching**: Multiple sitemaps fetched concurrently
- **Pagination**: Large datasets split into pages
- **Lazy Loading**: UI components loaded on demand

### Browser Compatibility

- Chrome (latest)
- Firefox (latest)
- Safari (latest)
- Edge (latest)

---

## Future Enhancements

Potential features for future versions:

- **Sitemap Validator**: Check sitemap against Google/Bing guidelines
- **URL Status Checker**: Check HTTP status of URLs
- **Scheduled Monitoring**: Track sitemap changes over time
- **Sitemap Splitter**: Split large sitemaps into smaller ones
- **Image/Video Sitemap Support**: Extended sitemap formats
- **Diff Visualization**: Visual diff of sitemap changes
- **API Access**: Programmatic access to all features
- **Batch Processing**: Process multiple sitemaps in queue
- **Export Templates**: Custom export formats
- **Sitemap Generator**: Generate sitemaps from URL lists
