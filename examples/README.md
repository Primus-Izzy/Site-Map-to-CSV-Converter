# Example Files

This directory contains sample files for testing the Sitemap Tools Suite.

## Files Included

### 1. sample-sitemap.xml
A standard XML sitemap file with 10 URLs.

**Use for testing:**
- Sitemap to CSV/JSON/Excel conversion
- Analytics dashboard
- Data preview functionality

**Contents:**
- Homepage with priority 1.0
- About, Products, Blog pages
- Individual product and blog post pages
- Contact and privacy pages
- Various change frequencies (daily, weekly, monthly, yearly, never)
- Different priority levels (0.3 to 1.0)

### 2. sample-sitemap-index.xml
A sitemap index file that references multiple sitemaps.

**Use for testing:**
- Sitemap index processing
- Multiple sitemap fetching (if you set up the referenced sitemaps)
- Source tracking functionality

**Contents:**
- References to 3 sitemaps (products, blog, pages)
- Last modification dates for each sitemap

**Note:** The referenced sitemaps (sitemap-products.xml, sitemap-blog.xml, sitemap-pages.xml) are not included. This is intended to test how the app handles sitemap index files.

### 3. sample-urls.csv
A CSV file formatted for conversion to XML sitemap.

**Use for testing:**
- CSV to Sitemap conversion
- CSV file parsing
- Field validation

**Contents:**
- 14 URLs with all fields (URL, Last Modified, Change Frequency, Priority)
- Mix of different change frequencies
- Various priority levels
- Proper CSV formatting with headers

## How to Use These Files

### Testing the Converter Tab

1. Open the application
2. Go to the **Converter** tab
3. Upload `sample-sitemap.xml`
4. Preview the parsed data
5. Test export to different formats:
   - Export as CSV
   - Export as JSON
   - Export as Excel
   - Export as XML

### Testing Analytics Tab

1. Load `sample-sitemap.xml` in the Converter tab
2. Switch to the **Analytics** tab
3. Verify all statistics display correctly:
   - Total URLs: 10
   - Domains: 1 (example.com)
   - HTTPS: 100%
   - Field coverage percentages
   - Change frequency distribution
   - Priority distribution

### Testing CSV to Sitemap Tab

1. Go to the **CSV to XML** tab
2. Upload `sample-urls.csv`
3. Review the URL count (should show 14 URLs)
4. Click "Convert to Sitemap"
5. Download and verify the generated XML file

### Testing Comparison Tab

**Create Two Versions:**

1. Use `sample-sitemap.xml` as the "old" version
2. Modify it (change some URLs, priorities, or dates) and save as "new" version
3. Go to the **Compare** tab
4. Upload both files
5. Click "Compare Sitemaps"
6. Review the differences
7. Download the comparison report

**Example modifications to create a new version:**
- Change priority of homepage from 1.0 to 0.9
- Update lastmod date of blog posts
- Add a new URL: `https://example.com/new-page`
- Remove `https://example.com/privacy`

### Testing Merger Tab

**Create Multiple Sitemaps:**

1. Copy `sample-sitemap.xml` and create variations:
   - `sitemap-1.xml` (original)
   - `sitemap-2.xml` (change some URLs to different domain)
   - `sitemap-3.xml` (add some duplicate URLs with different dates)

2. Go to the **Merge** tab
3. Upload all three files
4. Configure options:
   - ✓ Remove duplicates
   - ✓ Sort by priority
5. Click "Merge Sitemaps"
6. Review statistics
7. Download merged sitemap

## Creating Your Own Test Files

### Minimal Sitemap

```xml
<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url>
    <loc>https://yoursite.com/</loc>
  </url>
</urlset>
```

### Minimal CSV

```csv
URL,Last Modified,Change Frequency,Priority
https://yoursite.com/,N/A,N/A,N/A
```

## Common Issues & Solutions

### Issue: Sitemap index file doesn't fetch referenced sitemaps

**Solution:** The referenced sitemaps need to exist at the specified URLs. For local testing, you can:
1. Create the referenced sitemap files
2. Host them on a local server
3. Update the URLs in the index file

### Issue: CSV conversion fails

**Solution:** Ensure your CSV:
- Has proper headers (URL, Last Modified, Change Frequency, Priority)
- Uses valid change frequencies (always, hourly, daily, weekly, monthly, yearly, never)
- Has priority values between 0.0 and 1.0
- Contains valid URLs with protocol (http:// or https://)

### Issue: Comparison shows no results

**Solution:**
- Ensure both files are valid sitemaps
- Make sure they contain different data
- Check that files uploaded to correct slots (old vs new)

## Advanced Testing Scenarios

### Large Sitemap Testing

Create a sitemap with 1000+ URLs to test:
- Pagination performance
- Export performance
- Memory handling
- Analytics calculation speed

### Error Handling Testing

Test with intentionally malformed files:
- Invalid XML (missing closing tags)
- Wrong root element
- Missing required fields
- Invalid URL formats
- Invalid change frequencies
- Out-of-range priorities

### Edge Cases

- Empty sitemap (no URLs)
- Single URL sitemap
- All fields missing (only loc)
- URLs from multiple domains
- Very long URLs
- Special characters in URLs
- International (non-ASCII) URLs

## Performance Benchmarks

Using the sample files, typical performance:

- **Parse time**: < 50ms (10 URLs)
- **CSV export**: < 100ms
- **JSON export**: < 50ms
- **Analytics calculation**: < 100ms
- **Comparison**: < 200ms (2 x 10 URLs)

Large files (1000 URLs):
- **Parse time**: < 500ms
- **CSV export**: < 1s
- **Analytics**: < 500ms

## Need More Examples?

Check these resources:
- [sitemaps.org](https://www.sitemaps.org/) - Official protocol
- [Google Sitemap Guidelines](https://developers.google.com/search/docs/crawling-indexing/sitemaps/build-sitemap)
- [XML Sitemap Generator](https://www.xml-sitemaps.com/) - Generate real sitemaps

## Contributing Examples

Have a good test case? Consider adding it to this directory:
1. Create a descriptive filename
2. Add documentation to this README
3. Ensure the file is properly formatted
4. Submit a pull request

---

Happy testing! 🧪
