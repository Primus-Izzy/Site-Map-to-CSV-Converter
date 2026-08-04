import type { MetadataRoute } from 'next';
import { SITE_URL, IS_SUBPATH } from '@/lib/siteConfig';

// Note for sub-path deployments (e.g. contentika.com/tools): this route is served
// at <basePath>/robots.txt, which crawlers do not read — robots.txt is only ever
// honoured at the domain root. The authoritative file must live on the parent
// site; see DEPLOYMENT.md for the lines to add there. This route stays harmless
// and correct for root deployments.
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: '*',
      allow: '/',
      disallow: IS_SUBPATH ? [] : ['/api/'],
    },
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
