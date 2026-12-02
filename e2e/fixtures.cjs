'use strict';

/*
 * Fixture files for the end-to-end run, generated in code so the repository
 * does not carry a multi-megabyte sitemap. Every fixture lives on the host
 * fixtures.e2e.test, which the network seam maps to the local fixture server.
 */

const zlib = require('node:zlib');

const HOST = 'fixtures.e2e.test';
const ORIGIN = `http://${HOST}`;

const xml = (body, namespaces = '') =>
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"${namespaces}>\n${body}\n</urlset>\n`;

const url = ({ loc, lastmod, changefreq, priority, extra = '' }) =>
  [
    '  <url>',
    `    <loc>${loc}</loc>`,
    lastmod ? `    <lastmod>${lastmod}</lastmod>` : '',
    changefreq ? `    <changefreq>${changefreq}</changefreq>` : '',
    priority !== undefined ? `    <priority>${priority}</priority>` : '',
    extra,
    '  </url>',
  ]
    .filter(Boolean)
    .join('\n');

/** Twelve clean URLs with every standard field. */
const BASIC_ENTRIES = [
  ['/', '2026-11-20', 'daily', '1.0'],
  ['/about', '2026-10-01', 'monthly', '0.8'],
  ['/pricing', '2026-11-02', 'weekly', '0.9'],
  ['/blog/how-to-split-a-sitemap', '2026-09-14', 'monthly', '0.6'],
  ['/blog/what-is-a-sitemap-index', '2026-08-30', 'monthly', '0.6'],
  ['/blog/sitemap-vs-robots-txt', '2025-06-01', 'yearly', '0.5'],
  ['/docs/getting-started', '2026-11-25', 'weekly', '0.7'],
  ['/docs/api/reference/v2/endpoints', '2026-11-25', 'weekly', '0.4'],
  ['/contact', '2024-01-10', 'yearly', '0.3'],
  ['/careers', '2026-07-07', 'monthly', '0.5'],
  ['/legal/privacy', '2023-05-05', 'yearly', '0.1'],
  ['/legal/terms', '2023-05-05', 'yearly', '0.1'],
].map(([path, lastmod, changefreq, priority]) => ({
  loc: `${ORIGIN}${path}`,
  lastmod,
  changefreq,
  priority,
}));

const basic = xml(BASIC_ENTRIES.map(url).join('\n'));

/**
 * The second version for Compare and Merge: two URLs removed, three added, two
 * modified (a lastmod and a priority), the rest unchanged.
 */
const V2_ENTRIES = [
  ...BASIC_ENTRIES.filter((e) => !e.loc.endsWith('/careers') && !e.loc.endsWith('/contact')).map((e) => {
    if (e.loc.endsWith('/pricing')) return { ...e, lastmod: '2026-11-28' };
    if (e.loc.endsWith('/about')) return { ...e, priority: '0.9' };
    return e;
  }),
  { loc: `${ORIGIN}/blog/new-post`, lastmod: '2026-11-29', changefreq: 'monthly', priority: '0.6' },
  { loc: `${ORIGIN}/features`, lastmod: '2026-11-29', changefreq: 'weekly', priority: '0.8' },
  { loc: `${ORIGIN}/changelog`, lastmod: '2026-11-30', changefreq: 'weekly', priority: '0.5' },
];
const basicV2 = xml(V2_ENTRIES.map(url).join('\n'));

/** Everything the validator and the clean-up rules should notice. */
const MESSY_LOCS = [
  `${ORIGIN}/dup`,
  `${ORIGIN}/dup`,
  `${ORIGIN}/dup`,
  `${ORIGIN}/page#section`,
  `http://Fixtures.E2E.test/upper`,
  `${ORIGIN}:80/with-port`,
  `${ORIGIN}/campaign?utm_source=news&amp;id=7`,
  `${ORIGIN}/folder/`,
  `${ORIGIN}/space here`,
  `javascript:alert(document.domain)`,
  `/relative/path`,
  `${ORIGIN}/stale-daily`,
];
const messy = xml(
  MESSY_LOCS.map((loc, i) =>
    url({
      loc,
      lastmod: loc.endsWith('/stale-daily') ? '2020-01-01' : i === 4 ? 'not-a-date' : '2026-11-01',
      changefreq: loc.endsWith('/stale-daily') ? 'daily' : 'weekly',
      priority: '0.5',
    })
  ).join('\n')
);

/** Image, video, news and hreflang, with one alternate pair that is one-way. */
const extensions = xml(
  [
    url({
      loc: `${ORIGIN}/en/guide`,
      lastmod: '2026-11-01',
      extra: [
        `    <xhtml:link rel="alternate" hreflang="en" href="${ORIGIN}/en/guide"/>`,
        `    <xhtml:link rel="alternate" hreflang="de" href="${ORIGIN}/de/guide"/>`,
        `    <image:image><image:loc>${ORIGIN}/img/hero.jpg</image:loc><image:title>Hero image</image:title></image:image>`,
        `    <image:image><image:loc>${ORIGIN}/img/diagram.png</image:loc></image:image>`,
      ].join('\n'),
    }),
    url({
      loc: `${ORIGIN}/de/guide`,
      lastmod: '2026-11-01',
      extra: `    <xhtml:link rel="alternate" hreflang="de" href="${ORIGIN}/de/guide"/>`,
    }),
    url({
      loc: `${ORIGIN}/videos/intro`,
      lastmod: '2026-10-15',
      extra: [
        '    <video:video>',
        `      <video:thumbnail_loc>${ORIGIN}/thumbs/intro.jpg</video:thumbnail_loc>`,
        '      <video:title>Intro &amp; overview</video:title>',
        `      <video:content_loc>${ORIGIN}/media/intro.mp4</video:content_loc>`,
        '      <video:duration>95</video:duration>',
        '    </video:video>',
      ].join('\n'),
    }),
    url({
      loc: `${ORIGIN}/news/launch`,
      lastmod: '2026-11-30',
      extra: [
        '    <news:news>',
        '      <news:publication><news:name>Fixture Times</news:name><news:language>en</news:language></news:publication>',
        '      <news:publication_date>2026-11-30</news:publication_date>',
        '      <news:title>Launch day</news:title>',
        '    </news:news>',
      ].join('\n'),
    }),
  ].join('\n'),
  [
    '',
    'xmlns:image="http://www.google.com/schemas/sitemap-image/1.1"',
    'xmlns:xhtml="http://www.w3.org/1999/xhtml"',
    'xmlns:video="http://www.google.com/schemas/sitemap-video/1.1"',
    'xmlns:news="http://www.google.com/schemas/sitemap-news/0.9"',
  ].join('\n        ')
);

const childEntries = (prefix, n) =>
  Array.from({ length: n }, (_, i) => ({ loc: `${ORIGIN}/${prefix}/item-${i + 1}`, lastmod: '2026-11-01' }));

const sitemapIndex = (locs) =>
  `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${locs
    .map((loc) => `  <sitemap><loc>${loc}</loc><lastmod>2026-11-30</lastmod></sitemap>`)
    .join('\n')}\n</sitemapindex>\n`;

/**
 * An index of a plain child, a gzipped child, a nested index (which itself
 * lists a fourth sitemap) and one child that does not exist.
 */
const index = sitemapIndex([
  `${ORIGIN}/children/products.xml`,
  `${ORIGIN}/children/posts.xml.gz`,
  `${ORIGIN}/children/nested-index.xml`,
  `${ORIGIN}/children/missing.xml`,
]);
const products = xml(childEntries('products', 5).map(url).join('\n'));
const posts = xml(childEntries('posts', 4).map(url).join('\n'));
const nestedIndex = sitemapIndex([`${ORIGIN}/children/archive.xml`]);
const archive = xml(childEntries('archive', 3).map(url).join('\n'));

/** One URL over the protocol limit. */
const BIG_COUNT = 50001;
function big() {
  const parts = [];
  for (let i = 1; i <= BIG_COUNT; i++) {
    parts.push(`  <url><loc>${ORIGIN}/p/${i}</loc></url>`);
  }
  return xml(parts.join('\n'));
}

const malformed = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url><loc>${ORIGIN}/a</loc></url>\n  <url><loc>${ORIGIN}/b</loc>\n</urlset>\n`;

const urlList = [
  '# A plain text sitemap: one URL per line',
  `${ORIGIN}/`,
  `${ORIGIN}/about`,
  '',
  `${ORIGIN}/pricing`,
  'not a url',
  'ftp://fixtures.e2e.test/file',
  `${ORIGIN}/about`,
].join('\n');

/** Status-check targets, all on the fixture host. */
const statusSitemap = xml(
  [
    '/status/ok',
    '/status/missing',
    '/status/redirect',
    '/status/offhost',
    '/status/head-not-allowed',
    '/status/server-error',
  ]
    .map((path) => url({ loc: `${ORIGIN}${path}` }))
    .join('\n')
);

const robots = {
  // Blocks /legal/ and /docs/api/ for everyone; Googlebot gets its own group.
  'robots.txt': [
    'User-agent: *',
    'Disallow: /legal/',
    'Disallow: /docs/api/',
    '',
    'User-agent: Googlebot',
    'Disallow: /legal/',
    'Allow: /legal/terms',
    '',
    'Sitemap: http://fixtures.e2e.test/sitemap.xml',
  ].join('\n'),
  // Two groups for the same crawler must be combined (Google merges them).
  'robots-split-groups.txt': [
    'User-agent: Googlebot',
    'Disallow: /contact',
    '',
    'User-agent: Bingbot',
    'Disallow: /',
    '',
    'User-agent: Googlebot',
    'Disallow: /careers',
  ].join('\n'),
  // Wildcards, end anchors, a rule before any group, and an unknown directive.
  'robots-patterns.txt': [
    'Disallow: /orphan-rule',
    'User-agent: *',
    'Disallow: /*-sitemap',
    'Disallow: /*.pdf$',
    'Disallow: /blog/what-is',
    'Allow: /blog/what-is-a-sitemap-index',
    'Noindex: /about',
    'Crawl-delay: 5',
  ].join('\n'),
};

/**
 * A realistic-looking sitemap for the README screenshots, uploaded from disk so
 * no fixture hostname appears on screen. A few deliberate problems give the
 * validator something to show.
 */
function showcase() {
  const site = 'https://www.example.com';
  const pages = [
    ['/', '2026-11-28', 'daily', '1.0'],
    ['/shop/running-shoes', '2026-11-27', 'daily', '0.9'],
    ['/shop/trail-shoes', '2026-11-26', 'weekly', '0.9'],
    ['/shop/accessories/socks', '2026-11-20', 'weekly', '0.7'],
    ['/shop/accessories/insoles', '2026-11-18', 'weekly', '0.7'],
    ['/guides/how-to-choose-running-shoes', '2026-10-30', 'monthly', '0.8'],
    ['/guides/what-is-pronation', '2026-09-12', 'monthly', '0.8'],
    ['/guides/trail-vs-road-shoes', '2026-08-04', 'monthly', '0.7'],
    ['/guides/marathon-training-checklist', '2026-07-21', 'monthly', '0.7'],
    ['/blog/spring-collection-2026', '2026-03-02', 'yearly', '0.5'],
    ['/blog/our-new-store-in-leeds', '2025-11-14', 'yearly', '0.4'],
    ['/stores/leeds', '2026-11-01', 'monthly', '0.6'],
    ['/stores/bristol', '2026-11-01', 'monthly', '0.6'],
    ['/about', '2026-01-15', 'yearly', '0.5'],
    ['/careers', '2026-10-05', 'monthly', '0.4'],
    ['/help/shipping', '2026-06-30', 'monthly', '0.5'],
    ['/help/returns', '2026-06-30', 'monthly', '0.5'],
    ['/help/size-guide#women', '2026-06-30', 'monthly', '0.4'],
    ['/legal/privacy', '2024/05/01', 'yearly', '0.1'],
    ['/legal/terms', '2023-02-11', 'daily', '0.1'],
  ];
  const entries = pages.map(([path, lastmod, changefreq, priority]) => {
    const loc = `${site}${path}`;
    let extra = '';
    if (path.startsWith('/shop/')) {
      extra = `    <image:image><image:loc>${site}/images${path}.jpg</image:loc><image:title>${path.split('/').pop().replace(/-/g, ' ')}</image:title></image:image>`;
    }
    if (path.startsWith('/guides/how-to')) {
      extra = [
        `    <xhtml:link rel="alternate" hreflang="en" href="${loc}"/>`,
        `    <xhtml:link rel="alternate" hreflang="de" href="${site}/de${path}"/>`,
      ].join('\n');
    }
    return url({ loc, lastmod, changefreq, priority, extra });
  });
  entries.push(url({ loc: `http://www.example.com/sale`, lastmod: '2026-11-25', changefreq: 'weekly', priority: '0.6' }));
  entries.push(url({ loc: `${site}/shop/running-shoes`, lastmod: '2026-11-27', changefreq: 'daily', priority: '0.9' }));
  return xml(
    entries.join('\n'),
    '\n        xmlns:image="http://www.google.com/schemas/sitemap-image/1.1"\n        xmlns:xhtml="http://www.w3.org/1999/xhtml"'
  );
}

function buildFixtures() {
  const files = {
    '/sitemap.xml': { type: 'application/xml', body: basic },
    '/sitemap-v2.xml': { type: 'application/xml', body: basicV2 },
    '/messy.xml': { type: 'application/xml', body: messy },
    '/extensions.xml': { type: 'application/xml', body: extensions },
    '/index.xml': { type: 'application/xml', body: index },
    '/children/products.xml': { type: 'application/xml', body: products },
    '/children/posts.xml.gz': { type: 'application/x-gzip', body: zlib.gzipSync(posts) },
    '/children/nested-index.xml': { type: 'application/xml', body: nestedIndex },
    '/children/archive.xml': { type: 'application/xml', body: archive },
    '/big.xml': { type: 'application/xml', body: big() },
    '/malformed.xml': { type: 'application/xml', body: malformed },
    '/urls.txt': { type: 'text/plain; charset=utf-8', body: urlList },
    '/status-sitemap.xml': { type: 'application/xml', body: statusSitemap },
    '/compressed.xml': { type: 'application/xml', body: basic, gzipTransport: true },
    '/page.html': { type: 'text/html', body: '<!doctype html><title>Not a sitemap</title>' },
    '/showcase.xml': { type: 'application/xml', body: showcase() },
  };
  for (const [name, body] of Object.entries(robots)) {
    files[`/${name}`] = { type: 'text/plain', body };
  }
  return files;
}

module.exports = {
  HOST,
  ORIGIN,
  BASIC_ENTRIES,
  V2_ENTRIES,
  MESSY_LOCS,
  BIG_COUNT,
  buildFixtures,
  sources: { basic, basicV2, messy, extensions, index, products, posts, archive, malformed, urlList, statusSitemap },
};
