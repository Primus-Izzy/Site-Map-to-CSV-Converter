import type { MetadataRoute } from 'next';
import { SITE_URL } from '@/lib/siteConfig';

// Valid at a sub-path: a sitemap may cover URLs at or below its own location, so
// <origin>/tools/sitemap.xml legitimately lists <origin>/tools. Reference it from
// the parent site's root robots.txt.
export default function sitemap(): MetadataRoute.Sitemap {
  return [
    {
      url: SITE_URL,
      lastModified: new Date(),
      changeFrequency: 'monthly',
      priority: 1,
    },
  ];
}
