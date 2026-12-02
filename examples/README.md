# Example files

Sample inputs for trying each tab. All URLs point at `example.com`.

| File | What it is | Try it in |
| --- | --- | --- |
| `sample-sitemap.xml` | A standard sitemap of 10 URLs with lastmod, changefreq (daily, weekly, monthly, yearly, never) and priorities from 0.3 to 1.0 | Converter, Analytics, Validate, AI Readiness, Split |
| `sample-image-sitemap.xml` | 4 URLs using the image and hreflang extensions | Converter (the Images and Languages columns), CSV and XML export |
| `sample-sitemap-index.xml` | A sitemap index listing 3 child sitemaps that do not exist | Converter: shows how an index is followed and how children that cannot be fetched are reported |
| `sample-urls.csv` | 14 URLs with Last Modified, Change Frequency and Priority columns | CSV to XML |

For Compare, load `sample-sitemap.xml` as the old version and an edited copy
(add a URL, remove one, change a priority) as the new one. For Merge, add the
sitemap and that edited copy together.

## Writing your own

The smallest valid sitemap:

```xml
<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url>
    <loc>https://example.com/</loc>
  </url>
</urlset>
```

A text sitemap is one absolute URL per line; lines starting with `#` are
ignored. For CSV to XML, only the `URL` column is required:

```csv
URL,Last Modified,Change Frequency,Priority
https://example.com/,2026-01-15,weekly,0.8
```

The protocol is documented at [sitemaps.org](https://www.sitemaps.org/protocol.html),
and Google's guidance is in [Build and submit a sitemap](https://developers.google.com/search/docs/crawling-indexing/sitemaps/build-sitemap).
