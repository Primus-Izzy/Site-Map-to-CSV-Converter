'use strict';

/*
 * End-to-end run against the production build.
 *
 *   npm run build && npm run e2e
 *
 * Starts the fixture server, starts `next start` with the network seam
 * preloaded, and drives every tab in Chromium at 1280 and 390 pixels wide:
 * converting and exporting each format, analytics, validation, AI readiness,
 * robots.txt, status checks, clean-up, split, history, CSV to XML, compare and
 * merge. Exported files are opened and compared with the fixtures. Console
 * errors, uncaught exceptions and horizontal overflow fail the run.
 *
 * Needs the `playwright` package and a Chromium for it. Set E2E_SCREENSHOTS to
 * a directory (docs/screenshots) to also capture the README screenshots there.
 */

const fs = require('node:fs');
const path = require('node:path');
const net = require('node:net');
const { spawn } = require('node:child_process');
const { chromium } = require('playwright');
const { startFixtureServer } = require('./fixture-server.cjs');
const fixtures = require('./fixtures.cjs');

const ROOT = path.resolve(__dirname, '..');
const OUT = path.resolve(process.env.E2E_OUT || path.join(ROOT, '.e2e-output'));
const SCREENSHOTS = process.env.E2E_SCREENSHOTS ? path.resolve(process.env.E2E_SCREENSHOTS) : null;
const { XMLParser } = require(path.join(ROOT, 'node_modules/fast-xml-parser'));
const Papa = require(path.join(ROOT, 'node_modules/papaparse'));

const xmlParser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  parseTagValue: false,
  isArray: (name) => ['url', 'sitemap', 'image:image', 'xhtml:link'].includes(name),
});

const O = fixtures.ORIGIN;
const APP_BASE = { value: '' };

// ---------------------------------------------------------------------------
// Result bookkeeping

const results = [];
let current = null;

function check(condition, message, detail) {
  current.checks++;
  if (!condition) {
    current.failures.push(detail === undefined ? message : `${message} (got ${JSON.stringify(detail)})`);
  }
  return Boolean(condition);
}

function eq(actual, expected, message) {
  return check(
    JSON.stringify(actual) === JSON.stringify(expected),
    `${message}: expected ${JSON.stringify(expected)}`,
    actual
  );
}

// ---------------------------------------------------------------------------
// Processes

function freePort() {
  return new Promise((resolve) => {
    const srv = net.createServer();
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });
}

async function startApp(fixturePort) {
  const port = await freePort();
  const log = fs.createWriteStream(path.join(OUT, 'next-server.log'));
  // E2E_DEV=1 runs the same scenarios against the development server, which
  // surfaces React warnings (duplicate keys, hydration mismatches) that a
  // production build strips out.
  const mode = process.env.E2E_DEV ? 'dev' : 'start';
  const child = spawn(
    process.execPath,
    [path.join(ROOT, 'node_modules/next/dist/bin/next'), mode, '-p', String(port), '-H', '127.0.0.1'],
    {
      cwd: ROOT,
      env: {
        ...process.env,
        NODE_OPTIONS: `--require ${path.join(__dirname, 'network-seam.cjs')}`,
        E2E_FIXTURE_PORT: String(fixturePort),
        // One browser makes every request from one address, so the per-client
        // budgets are raised for the run. The limits themselves are covered by
        // the unit tests; these are configuration, not code changes.
        RATE_LIMIT_MAX_REQUESTS: '100000',
        RATE_LIMIT_URL_CHECK_MAX: '1000',
        FETCH_HOST_MAX_REQUESTS: '100000',
        URL_CHECK_HOST_MAX: '100000',
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    }
  );
  child.stdout.pipe(log);
  child.stderr.pipe(log);

  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 120; i++) {
    try {
      const response = await fetch(`${base}/api/health`);
      if (response.ok) return { base, child };
    } catch {
      // not up yet
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  child.kill();
  throw new Error('next start did not come up; see .e2e-output/next-server.log');
}

// ---------------------------------------------------------------------------
// Page helpers

async function newPage(browser, width, { deviceScaleFactor = 1, initScript } = {}) {
  const context = await browser.newContext({
    viewport: { width, height: width < 600 ? 844 : 900 },
    deviceScaleFactor,
    acceptDownloads: true,
    colorScheme: 'light',
  });
  if (initScript) await context.addInitScript(initScript);
  const page = await context.newPage();
  page.appBase = APP_BASE.value;
  page.problems = [];
  page.on('console', (msg) => {
    if (msg.type() !== 'error' && msg.type() !== 'warning') return;
    // Chromium logs every non-2xx fetch as "Failed to load resource". The API
    // answers a refused or failed upstream fetch with a deliberate 4xx or 5xx,
    // so those lines are expected; anything else is a real problem.
    const fromApi = (msg.location()?.url ?? '').includes('/api/');
    if (fromApi && /Failed to load resource: the server responded with a status of (400|404|413|415|429|502|504)/.test(msg.text())) {
      page.expectedNetworkErrors = (page.expectedNetworkErrors ?? 0) + 1;
      return;
    }
    page.problems.push(`console.${msg.type()}: ${msg.text()}`);
  });
  page.on('pageerror', (error) => page.problems.push(`pageerror: ${error.message}`));
  page.on('dialog', (dialog) => {
    page.problems.push(`unexpected dialog: ${dialog.message()}`);
    dialog.dismiss();
  });
  return { context, page };
}

async function openTab(page, name) {
  await page.getByRole('tab', { name, exact: true }).click();
  await page.waitForTimeout(100);
}

const panel = (page) => page.locator('[role="tabpanel"]');

/**
 * Loads the app fresh before each new sitemap, so the previous result can
 * never be mistaken for the new one while it is still being read.
 */
async function freshStart(page) {
  await page.goto(page.appBase, { waitUntil: 'networkidle' });
}

async function fetchUrl(page, url) {
  await freshStart(page);
  await openTab(page, 'Converter');
  await page.fill('#url-input', url);
  await page.getByRole('button', { name: 'Fetch', exact: true }).click();
  await page.waitForFunction(
    () => {
      const text = document.querySelector('[role="tabpanel"]')?.textContent ?? '';
      return (
        !text.includes('Processing sitemap') &&
        !text.includes('Fetching referenced sitemaps') &&
        !text.includes('Fetching...') &&
        (/parsed \d+ URL/i.test(text) || text.includes('Errors'))
      );
    },
    undefined,
    { timeout: 60000 }
  );
}

async function uploadFile(page, filePath) {
  await freshStart(page);
  await openTab(page, 'Converter');
  await page.locator('input[type="file"]').setInputFiles(filePath);
  await page.waitForFunction(
    () => {
      const text = document.querySelector('[role="tabpanel"]')?.textContent ?? '';
      return !text.includes('Processing sitemap') && (/parsed \d+ URL/i.test(text) || text.includes('Errors'));
    },
    undefined,
    { timeout: 60000 }
  );
}

async function parsedCount(page) {
  const text = await panel(page).textContent();
  const match = /(?:Successfully parsed|Parsed) ([\d,]+) URL/.exec(text);
  return match ? Number(match[1].replace(/,/g, '')) : null;
}

async function errorList(page) {
  const alert = page.locator('[role="tabpanel"] [role="alert"]').filter({ hasText: 'Errors' });
  if ((await alert.count()) === 0) return [];
  return alert.locator('li').allTextContents();
}

async function download(page, label, trigger) {
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 15000 }), trigger()]);
  const dir = path.join(OUT, 'downloads', label);
  fs.mkdirSync(dir, { recursive: true });
  const target = path.join(dir, dl.suggestedFilename());
  await dl.saveAs(target);
  return { name: dl.suggestedFilename(), path: target, text: fs.readFileSync(target, 'utf8') };
}

async function exportAs(page, label, format) {
  return download(page, label, async () => {
    await page.getByRole('button', { name: 'Export Data' }).click();
    await page.getByRole('menuitem', { name: format }).click();
  });
}

/** Checks for horizontal overflow of the page and of each tab label. */
async function checkLayout(page, where) {
  const layout = await page.evaluate(() => {
    const overflowingTabs = [...document.querySelectorAll('[role="tab"]')]
      .filter((tab) => tab.scrollWidth > tab.clientWidth + 1)
      .map((tab) => tab.textContent.trim());
    // A squeezed flex item shrinks its icon before its text overflows, so a
    // collapsed icon is the first sign of a tab strip that does not fit.
    const squashedIcons = [...document.querySelectorAll('[role="tab"] svg')]
      .filter((svg) => svg.getBoundingClientRect().width < 15)
      .map((svg) => svg.closest('[role="tab"]').textContent.trim());
    // Elements that stick out of the viewport without a scrolling ancestor.
    const offenders = [];
    for (const el of document.querySelectorAll('main *')) {
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.right <= window.innerWidth + 1) continue;
      let scrolls = false;
      for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
        const style = getComputedStyle(p);
        if (/(auto|scroll|hidden)/.test(style.overflowX)) {
          scrolls = true;
          break;
        }
      }
      if (!scrolls) offenders.push(`${el.tagName.toLowerCase()}.${String(el.className).slice(0, 40)}`);
    }
    return {
      pageOverflow: document.documentElement.scrollWidth - window.innerWidth,
      overflowingTabs,
      squashedIcons,
      offenders: offenders.slice(0, 5),
    };
  });
  check(layout.squashedIcons.length === 0, `${where}: tab icons squashed`, layout.squashedIcons);
  check(layout.pageOverflow <= 0, `${where}: page scrolls horizontally by ${layout.pageOverflow}px`);
  check(layout.overflowingTabs.length === 0, `${where}: tab labels overflow`, layout.overflowingTabs);
  check(layout.offenders.length === 0, `${where}: elements overflow the viewport`, layout.offenders);
}

function takeProblems(page, where) {
  const problems = page.problems.splice(0);
  check(problems.length === 0, `${where}: console errors or uncaught exceptions`, problems);
}

async function screenshot(page, name) {
  fs.mkdirSync(SCREENSHOTS, { recursive: true });
  // Scroll to the top so every capture shows the header and tab strip.
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(150);
  await page.screenshot({ path: path.join(SCREENSHOTS, name), fullPage: false });
}

/** README screenshots, at deviceScaleFactor 2, from the showcase sitemap. */
async function captureScreenshots(browser, uploads) {
  const shoot = async (width, height, name, steps) => {
    const context = await browser.newContext({
      viewport: { width, height },
      deviceScaleFactor: 2,
      colorScheme: 'light',
    });
    const page = await context.newPage();
    page.appBase = APP_BASE.value;
    await uploadFile(page, uploads.showcase);
    await steps(page);
    await screenshot(page, name);
    await context.close();
  };

  await shoot(1280, 900, 'converter.png', async () => {});
  await shoot(1280, 900, 'validate.png', (page) => openTab(page, 'Validate'));
  await shoot(1280, 900, 'analytics.png', (page) => openTab(page, 'Analytics'));
  await shoot(1280, 900, 'ai-readiness-dark.png', async (page) => {
    await page.getByRole('radio', { name: 'Dark theme' }).click();
    await openTab(page, 'AI Readiness');
  });
  await shoot(390, 844, 'mobile.png', async () => {});
  console.log(`Screenshots written to ${SCREENSHOTS}`);
}

// ---------------------------------------------------------------------------
// Output parsing

function parseXmlUrls(text) {
  const doc = xmlParser.parse(text);
  return (doc.urlset?.url ?? []).map((u) => ({
    loc: u.loc,
    lastmod: u.lastmod,
    changefreq: u.changefreq,
    priority: u.priority !== undefined ? Number(u.priority) : undefined,
    images: u['image:image']?.map((i) => i['image:loc']),
    alternates: u['xhtml:link']?.map((l) => `${l['@_hreflang']}=${l['@_href']}`),
    video: u['video:video']?.['video:title'],
    news: u['news:news']?.['news:title'],
  }));
}

function parseCsv(text) {
  check(text.charCodeAt(0) === 0xfeff, 'CSV starts with a UTF-8 byte order mark');
  return Papa.parse(text.replace(/^﻿/, ''), { header: true, skipEmptyLines: true }).data;
}

const expectedBasic = fixtures.BASIC_ENTRIES.map((e) => ({
  loc: e.loc,
  lastmod: e.lastmod,
  changefreq: e.changefreq,
  priority: Number(e.priority),
}));

// ---------------------------------------------------------------------------
// Scenarios

async function scenario(name, width, fn) {
  current = { name: `${name} @${width}`, checks: 0, failures: [] };
  results.push(current);
  const started = Date.now();
  try {
    await fn();
  } catch (error) {
    current.failures.push(`threw: ${error && error.stack ? error.stack.split('\n').slice(0, 3).join(' | ') : error}`);
  }
  current.ms = Date.now() - started;
  const status = current.failures.length === 0 ? 'PASS' : 'FAIL';
  console.log(`${status} ${current.name} (${current.checks} checks, ${current.ms} ms)`);
  for (const failure of current.failures) console.log(`     - ${failure}`);
}

function writeUploads() {
  const dir = path.join(OUT, 'uploads');
  fs.mkdirSync(dir, { recursive: true });
  const files = fixtures.buildFixtures();
  const write = (name, key) => {
    const file = files[key];
    fs.writeFileSync(path.join(dir, name), file.body);
    return path.join(dir, name);
  };
  return {
    basic: write('sitemap.xml', '/sitemap.xml'),
    basicV2: write('sitemap-v2.xml', '/sitemap-v2.xml'),
    messy: write('messy.xml', '/messy.xml'),
    big: write('big.xml', '/big.xml'),
    malformed: write('malformed.xml', '/malformed.xml'),
    urlList: write('urls.txt', '/urls.txt'),
    gzipped: write('posts.xml.gz', '/children/posts.xml.gz'),
    extensions: write('extensions.xml', '/extensions.xml'),
    showcase: write('example-sitemap.xml', '/showcase.xml'),
    badCsv: (() => {
      const p = path.join(dir, 'bad-urls.csv');
      fs.writeFileSync(
        p,
        'URL,Last Modified,Change Frequency,Priority\n' +
          `${O}/ok,2026-01-01,weekly,0.5\n` +
          'javascript:alert(1),2026-01-01,weekly,0.5\n' +
          'not a url,,,\n'
      );
      return p;
    })(),
  };
}

async function runViewport(browser, width, app, fixtureServer, uploads) {
  const W = width;

  await scenario('converter: fetch, preview and export every format', W, async () => {
    const { page, context } = await newPage(browser, W);
    await page.goto(app.base, { waitUntil: 'networkidle' });
    await checkLayout(page, 'empty converter');
    await fetchUrl(page, `${O}/sitemap.xml`);
    eq(await parsedCount(page), 12, 'parsed count');
    eq(await page.locator('table tbody tr').count(), 12, 'preview rows');
    await checkLayout(page, 'converter with results');

    const csv = await exportAs(page, `w${W}`, 'Export as CSV');
    const rows = parseCsv(csv.text);
    eq(Object.keys(rows[0] ?? {}), ['URL', 'Last Modified', 'Change Frequency', 'Priority', 'Sitemap Source'], 'CSV columns');
    eq(
      rows.map((r) => ({ loc: r.URL, lastmod: r['Last Modified'], changefreq: r['Change Frequency'], priority: Number(r.Priority) })),
      expectedBasic,
      'CSV rows match the sitemap'
    );

    const json = JSON.parse((await exportAs(page, `w${W}`, 'Export as JSON')).text);
    eq(json.map((e) => ({ loc: e.loc, lastmod: e.lastmod, changefreq: e.changefreq, priority: e.priority })), expectedBasic, 'JSON entries match');

    const excel = await exportAs(page, `w${W}`, 'Export as Excel');
    check(excel.name.endsWith('.xls'), 'Excel export is .xls', excel.name);
    const cells = [...excel.text.matchAll(/<td>([^<]*)<\/td>/g)].map((m) => m[1]);
    eq(cells.length, 12 * 5, 'Excel cell count');
    eq(cells.filter((_, i) => i % 5 === 0), expectedBasic.map((e) => e.loc), 'Excel URL column');

    const xml = parseXmlUrls((await exportAs(page, `w${W}`, 'Export as XML (Sitemap)')).text);
    eq(xml.map(({ loc, lastmod, changefreq, priority }) => ({ loc, lastmod, changefreq, priority })), expectedBasic, 'XML round trip');

    takeProblems(page, 'converter');
    await context.close();
  });

  await scenario('converter: uploads (xml, txt, gz, malformed, 50,001 URLs)', W, async () => {
    const { page, context } = await newPage(browser, W);
    await page.goto(app.base, { waitUntil: 'networkidle' });

    await uploadFile(page, uploads.basic);
    eq(await parsedCount(page), 12, 'uploaded sitemap.xml');

    await uploadFile(page, uploads.urlList);
    eq(await parsedCount(page), 3, 'text URL list count');
    const listErrors = await errorList(page);
    check(listErrors.some((e) => /Skipped 2 lines/.test(e)), 'text URL list reports skipped lines', listErrors);

    await uploadFile(page, uploads.gzipped);
    eq(await parsedCount(page), 4, 'uploaded .xml.gz is inflated in the browser');

    await uploadFile(page, uploads.malformed);
    const malformedErrors = await errorList(page);
    check(
      malformedErrors.some((e) => /not well-formed \(line 5, column 1\)/.test(e)),
      'malformed XML is reported with its position',
      malformedErrors
    );
    eq(await page.locator('table tbody tr').count(), 2, 'entries recovered from malformed XML are shown');

    const started = Date.now();
    await uploadFile(page, uploads.big);
    eq(await parsedCount(page), fixtures.BIG_COUNT, '50,001-URL sitemap parsed');
    check(Date.now() - started < 15000, '50,001 URLs parse in under 15 s', Date.now() - started);
    await checkLayout(page, 'converter with 50,001 URLs');
    takeProblems(page, 'uploads');
    await context.close();
  });

  await scenario('converter: sitemap index with gzip and nested children', W, async () => {
    const { page, context } = await newPage(browser, W);
    await page.goto(app.base, { waitUntil: 'networkidle' });
    await fetchUrl(page, `${O}/index.xml`);
    eq(await parsedCount(page), 12, 'URLs from products (5), posts.xml.gz (4) and the nested index (3)');
    const errors = await errorList(page);
    check(errors.some((e) => e.includes('missing.xml')), 'the missing child is reported', errors);
    check(
      (await panel(page).textContent()).includes('This result is incomplete'),
      'partial result is flagged'
    );
    const json = JSON.parse((await exportAs(page, `w${W}-index`, 'Export as JSON')).text);
    check(!json.some((e) => /\.xml(\.gz)?$/.test(e.loc)), 'no child sitemap URL is listed as a page', json.map((e) => e.loc));
    check(json.every((e) => e.sitemapSource), 'every entry records its source sitemap');
    takeProblems(page, 'index');
    await context.close();
  });

  await scenario('converter: transport gzip, text list by URL, and refusals', W, async () => {
    const { page, context } = await newPage(browser, W);
    await page.goto(app.base, { waitUntil: 'networkidle' });

    await fetchUrl(page, `${O}/compressed.xml`);
    eq(await parsedCount(page), 12, 'Content-Encoding: gzip response');

    await fetchUrl(page, `${O}/urls.txt`);
    eq(await parsedCount(page), 3, 'text URL list fetched by URL');

    await fetchUrl(page, `${O}/page.html`);
    let errors = await errorList(page);
    check(errors.some((e) => e.includes('text/html')), 'HTML page refused', errors);

    await fetchUrl(page, `${O}/malformed.xml`);
    errors = await errorList(page);
    check(errors.some((e) => /not well-formed/.test(e)), 'malformed XML by URL reported', errors);

    const before = fixtureServer.requests.length;
    await fetchUrl(page, 'http://169.254.169.254/latest/meta-data/');
    errors = await errorList(page);
    check(errors.some((e) => /private or reserved/.test(e)), 'metadata IP refused', errors);

    await fetchUrl(page, `${O}/redirect-to-metadata`);
    errors = await errorList(page);
    check(errors.some((e) => /private or reserved/.test(e)), 'redirect to metadata refused', errors);

    await fetchUrl(page, 'http://internal.e2e.test/sitemap.xml');
    errors = await errorList(page);
    check(errors.some((e) => /Could not reach the sitemap server/.test(e)), 'privately resolving host refused vaguely', errors);

    const newRequests = fixtureServer.requests.slice(before);
    eq(newRequests.map((r) => `${r.host}${r.path}`), [`${fixtures.HOST}/redirect-to-metadata`], 'only the public hop reached any server');
    takeProblems(page, 'refusals');
    await context.close();
  });

  await scenario('extended schemas: preview, CSV columns and XML round trip', W, async () => {
    const { page, context } = await newPage(browser, W);
    await page.goto(app.base, { waitUntil: 'networkidle' });
    await fetchUrl(page, `${O}/extensions.xml`);
    eq(await parsedCount(page), 4, 'extension sitemap count');
    const headers = await page.locator('table thead th').allTextContents();
    check(headers.includes('Images') && headers.includes('Languages'), 'preview shows Images and Languages', headers);

    const rows = parseCsv((await exportAs(page, `w${W}-ext`, 'Export as CSV')).text);
    const guide = rows.find((r) => r.URL === `${O}/en/guide`);
    eq(guide?.['Image Count'], '2', 'image count column');
    eq(guide?.Hreflang, 'en | de', 'hreflang column');
    eq(rows.find((r) => r.URL === `${O}/videos/intro`)?.['Video Title'], 'Intro & overview', 'video title column');
    eq(rows.find((r) => r.URL === `${O}/news/launch`)?.['News Publication'], 'Fixture Times', 'news publication column');

    const xml = parseXmlUrls((await exportAs(page, `w${W}-ext`, 'Export as XML (Sitemap)')).text);
    eq(xml, parseXmlUrls(fixtures.sources.extensions), 'XML export preserves image, video, news and hreflang');
    takeProblems(page, 'extensions');
    await context.close();
  });

  await scenario('analytics, validate and AI readiness', W, async () => {
    const { page, context } = await newPage(browser, W);
    await page.goto(app.base, { waitUntil: 'networkidle' });
    await fetchUrl(page, `${O}/sitemap.xml`);

    await openTab(page, 'Analytics');
    const analytics = await panel(page).textContent();
    check(/12\s*Total URLs/.test(analytics), 'analytics total URLs', analytics.slice(0, 200));
    check(/1\s*Domains/.test(analytics), 'analytics domain count');
    check(/0%\s*HTTPS/.test(analytics), 'analytics HTTPS share (fixtures are http)');
    check(/0\.54\s*Avg Priority/.test(analytics), 'analytics average priority');
    check(analytics.includes('2023-05-05') && analytics.includes('2026-11-25'), 'update timeline range');
    await checkLayout(page, 'analytics');

    await openTab(page, 'AI Readiness');
    const aeo = await panel(page).textContent();
    check(/25%\s*3 of 12/.test(aeo), 'question-shaped URLs: 3 of 12', aeo.slice(0, 400));
    check(/91\.7%\s*11 of 12/.test(aeo), 'within 4 path segments: 11 of 12');
    const aeoMd = await download(page, `w${W}-aeo`, () => page.getByRole('button', { name: 'Markdown' }).click());
    check(aeoMd.text.includes('| Question-shaped URLs | 25% | 3 of 12 |'), 'AI readiness Markdown table');
    check(aeoMd.text.includes('cannot tell you whether a page'), 'AI readiness Markdown carries its caveat');
    const aeoCsv = await download(page, `w${W}-aeo`, () => page.getByRole('button', { name: 'CSV' }).click());
    check(aeoCsv.text.includes('"Question-shaped URLs","3","12","25"'), 'AI readiness CSV row');
    await checkLayout(page, 'ai readiness');

    await fetchUrl(page, `${O}/messy.xml`);
    eq(await parsedCount(page), 12, 'messy sitemap count');
    await openTab(page, 'Validate');
    const validation = await panel(page).textContent();
    for (const finding of [
      'Relative or malformed URLs',
      'URLs that are not http or https',
      'URLs containing raw spaces',
      'lastmod values that are not valid W3C dates',
      'Duplicate URLs',
      'URLs containing a fragment',
      'changefreq contradicts the entry lastmod',
      'Uppercase characters in the hostname',
    ]) {
      check(validation.includes(finding), `validation finding: ${finding}`);
    }
    check(!validation.includes('URLs span multiple hostnames'), 'no spurious mixed-host finding');
    const md = await download(page, `w${W}-validate`, () => page.getByRole('button', { name: 'Markdown' }).click());
    check(md.text.includes('## ERROR: Relative or malformed URLs'), 'validation Markdown lists errors first');
    const vcsv = await download(page, `w${W}-validate`, () => page.getByRole('button', { name: 'CSV' }).click());
    check(vcsv.text.includes('"warning","Duplicate URLs","2"'), 'validation CSV counts duplicates', vcsv.text.slice(0, 300));
    await checkLayout(page, 'validate');
    takeProblems(page, 'analytics/validate/aeo');
    await context.close();
  });

  await scenario('robots.txt cross-check', W, async () => {
    const { page, context } = await newPage(browser, W);
    await page.goto(app.base, { waitUntil: 'networkidle' });
    await fetchUrl(page, `${O}/sitemap.xml`);
    await openTab(page, 'robots.txt');
    eq(await page.inputValue('#robots-url'), `${O}/robots.txt`, 'suggested robots.txt URL');

    const fetchRobots = async (url) => {
      await page.fill('#robots-url', url);
      await page.getByRole('button', { name: 'Fetch', exact: true }).click();
      await page.waitForFunction(() => document.querySelector('#robots-content')?.value.length > 0);
      await page.waitForTimeout(150);
    };
    const verdict = async (agent) => {
      await page.getByRole('button', { name: agent, exact: true }).click();
      return (await panel(page).locator('p.font-medium').first().textContent()).trim();
    };

    await fetchRobots(`${O}/robots.txt`);
    check((await verdict('Googlebot')).startsWith('1 of 12 URLs are blocked for Googlebot'), 'Googlebot group: Allow beats a shorter Disallow');
    check((await verdict('Any crawler')).startsWith('3 of 12 URLs are blocked'), 'wildcard group');
    check((await verdict('Bingbot')).startsWith('3 of 12 URLs are blocked'), 'Bingbot falls back to the wildcard group');
    const blockedCsv = await download(page, `w${W}-robots`, () => page.getByRole('button', { name: 'CSV' }).click());
    const blockedRows = Papa.parse(blockedCsv.text.replace(/^﻿/, ''), { header: true, skipEmptyLines: true }).data;
    eq(blockedRows.map((r) => r.URL).sort(), [`${O}/docs/api/reference/v2/endpoints`, `${O}/legal/privacy`, `${O}/legal/terms`], 'blocked URL export');

    await fetchRobots(`${O}/robots-split-groups.txt`);
    check((await verdict('Googlebot')).startsWith('2 of 12 URLs are blocked for Googlebot'), 'two groups for one crawler are combined');
    check((await verdict('Bingbot')).startsWith('12 of 12 URLs are blocked'), 'Disallow: / blocks everything');

    await fetchRobots(`${O}/robots-patterns.txt`);
    check((await verdict('Any crawler')).startsWith('1 of 12 URLs are blocked'), 'wildcards with a longer Allow');
    const warnings = await panel(page).textContent();
    check(warnings.includes('appears before any User-agent line'), 'orphan rule warned about');
    check(warnings.includes('unknown directive "noindex"'), 'unknown directive warned about');
    await checkLayout(page, 'robots');
    takeProblems(page, 'robots');
    await context.close();
  });

  await scenario('URL status check', W, async () => {
    const { page, context } = await newPage(browser, W);
    await page.goto(app.base, { waitUntil: 'networkidle' });
    await fetchUrl(page, `${O}/status-sitemap.xml`);
    await openTab(page, 'Status');
    await page.getByRole('button', { name: 'Check these URLs' }).click();
    await page.getByText(/need attention|responded normally/).waitFor({ timeout: 30000 });
    const rows = await page.locator('table tbody tr').evaluateAll((trs) =>
      trs.map((tr) => [...tr.querySelectorAll('td')].map((td) => td.textContent.trim()))
    );
    const byPath = Object.fromEntries(rows.map(([url, status, notes]) => [new URL(url).pathname, { status, notes }]));
    eq(byPath['/status/ok']?.status, '200', '200');
    eq(byPath['/status/missing']?.status, '404', '404');
    eq(byPath['/status/redirect']?.status, '200', 'redirect followed');
    check(/1 redirect to/.test(byPath['/status/redirect']?.notes ?? ''), 'redirect noted');
    check(/off-host/.test(byPath['/status/offhost']?.notes ?? ''), 'off-host redirect not followed', byPath['/status/offhost']);
    eq(byPath['/status/head-not-allowed']?.status, '200', 'HEAD 405 falls back to GET');
    eq(byPath['/status/server-error']?.status, '500', '500');
    check((await panel(page).textContent()).includes('3 of 6 need attention'), 'summary line');
    const csv = await download(page, `w${W}-status`, () => page.getByRole('button', { name: 'CSV' }).click());
    check(csv.text.includes(`"${O}/status/missing","404","no"`), 'status CSV row');
    check(!fixtureServer.requests.some((r) => r.host === 'elsewhere.e2e.test'), 'off-host target never contacted');
    await checkLayout(page, 'status');
    takeProblems(page, 'status');
    await context.close();
  });

  await scenario('clean up URLs', W, async () => {
    const { page, context } = await newPage(browser, W);
    await page.goto(app.base, { waitUntil: 'networkidle' });
    await fetchUrl(page, `${O}/messy.xml`);
    await openTab(page, 'Clean');
    let text = await panel(page).textContent();
    check(text.includes('removed the fragment'), 'fragment rule listed');
    check(text.includes('removed utm_source'), 'tracking rule listed');
    check(text.includes('removed the default port'), 'default port rule listed');
    check(text.includes('lowercased the host'), 'host case reported');
    check(text.includes('2 duplicates'), 'duplicates collapsed', text.match(/[\d,]+ duplicates/)?.[0]);

    const cleanedXml = parseXmlUrls((await download(page, `w${W}-clean`, () => page.getByRole('button', { name: 'Download XML' }).click())).text);
    const locs = cleanedXml.map((u) => u.loc);
    check(locs.includes(`${O}/page`), 'fragment stripped in export');
    check(locs.includes(`${O}/with-port`), 'default port stripped in export');
    check(locs.includes(`${O}/campaign?id=7`), 'utm parameter stripped in export');
    check(locs.includes(`${O}/folder/`), 'trailing slash kept by default');
    eq(locs.filter((l) => l === `${O}/dup`).length, 1, 'one copy of the duplicate');
    check(locs.includes('/relative/path'), 'unparseable entry left exactly as it was');

    await page.getByLabel('Remove trailing slashes').check();
    text = await panel(page).textContent();
    check(text.includes('removed the trailing slash'), 'trailing slash rule applies when switched on');

    await page.getByRole('button', { name: 'Use this in the other tabs' }).click();
    await openTab(page, 'Validate');
    text = await panel(page).textContent();
    check(!text.includes('Duplicate URLs'), 'validation no longer finds duplicates after applying');
    await checkLayout(page, 'clean');
    takeProblems(page, 'clean');
    await context.close();
  });

  await scenario('split a 50,001-URL sitemap', W, async () => {
    const { page, context } = await newPage(browser, W);
    await page.goto(app.base, { waitUntil: 'networkidle' });
    await uploadFile(page, uploads.big);
    await openTab(page, 'Validate');
    check((await panel(page).textContent()).includes('Over 50,000 URLs in one sitemap'), 'validator flags the protocol limit');

    await openTab(page, 'Split');
    check((await panel(page).textContent()).includes('over the protocol limit'), 'split tab explains the limit');
    eq(await panel(page).locator('tbody tr').count(), 2, 'default split makes two files');

    // Typing a new size passes through small values on the way ("1" before
    // "10000"); the table must stay responsive throughout.
    const started = Date.now();
    await page.fill('#chunk-size', '');
    await page.locator('#chunk-size').pressSequentially('10000', { delay: 20 });
    await page.waitForTimeout(200);
    const typingMs = Date.now() - started;
    check(typingMs < 4000, 'typing a chunk size stays responsive', typingMs);
    eq(await panel(page).locator('tbody tr').count(), 6, '10,000 per file makes six files');

    await page.fill('#chunk-size', '50000');
    await page.waitForTimeout(200);
    const part1 = parseXmlUrls((await download(page, `w${W}-split`, () => page.getByRole('button', { name: 'Download sitemap-1.xml' }).click())).text);
    const part2 = parseXmlUrls((await download(page, `w${W}-split`, () => page.getByRole('button', { name: 'Download sitemap-2.xml' }).click())).text);
    eq([part1.length, part2.length], [50000, 1], 'part sizes');
    eq(part2[0]?.loc, `${O}/p/50001`, 'the last URL lands in part 2');

    await page.fill('#base-url', 'https://example.com/sitemaps/');
    const indexXml = xmlParser.parse((await download(page, `w${W}-split`, () => page.getByRole('button', { name: 'Download sitemap index' }).click())).text);
    eq(indexXml.sitemapindex.sitemap.map((s) => s.loc), ['https://example.com/sitemaps/sitemap-1.xml', 'https://example.com/sitemaps/sitemap-2.xml'], 'index references both parts');

    await page.getByRole('radio', { name: 'By hostname' }).click();
    eq(await panel(page).locator('tbody tr').count(), 1, 'one hostname, one file');
    await checkLayout(page, 'split');
    takeProblems(page, 'split');
    await context.close();
  });

  await scenario('history in this browser', W, async () => {
    const { page, context } = await newPage(browser, W);
    await page.goto(app.base, { waitUntil: 'networkidle' });
    await fetchUrl(page, `${O}/sitemap.xml`);
    await openTab(page, 'History');
    await page.getByRole('button', { name: 'Save to this browser' }).click();
    await page.getByText('1 saved sitemap').waitFor();

    await page.reload({ waitUntil: 'networkidle' });
    await openTab(page, 'History');
    check(await page.getByText('1 saved sitemap').isVisible(), 'history survives a reload');
    await page.getByRole('button', { name: 'Load', exact: true }).click();
    await openTab(page, 'Converter');
    eq(await parsedCount(page), 12, 'restored from history');

    await openTab(page, 'History');
    await page.getByRole('button', { name: /^Delete / }).click();
    check(await page.getByText('Nothing saved yet').isVisible(), 'record deleted');
    await checkLayout(page, 'history');
    takeProblems(page, 'history');
    await context.close();
  });

  await scenario('CSV to XML', W, async () => {
    const { page, context } = await newPage(browser, W);
    await page.goto(app.base, { waitUntil: 'networkidle' });
    await fetchUrl(page, `${O}/sitemap.xml`);
    const csv = await exportAs(page, `w${W}-csv2xml`, 'Export as CSV');

    await openTab(page, 'CSV to XML');
    await panel(page).locator('input[type="file"]').setInputFiles(csv.path);
    await page.getByText('12 URLs found').waitFor();
    const xml = parseXmlUrls((await download(page, `w${W}-csv2xml`, () => page.getByRole('button', { name: 'Convert to Sitemap' }).click())).text);
    eq(xml.map(({ loc, lastmod, changefreq, priority }) => ({ loc, lastmod, changefreq, priority })), expectedBasic, 'CSV exported by the app converts back to the same sitemap');
    await page.getByText(/Converted 12 URLs/).waitFor({ timeout: 5000 });

    await panel(page).locator('input[type="file"]').setInputFiles(uploads.badCsv);
    await page.getByText('1 URLs found').or(page.getByText('1 URL found')).waitFor();
    const text = await panel(page).textContent();
    check(text.includes('Only http and https URLs are allowed'), 'javascript: row refused');
    check(text.includes('Invalid URL format'), 'malformed row refused');
    await checkLayout(page, 'csv to xml');
    takeProblems(page, 'csv-to-xml');
    await context.close();
  });

  await scenario('compare two sitemaps', W, async () => {
    const { page, context } = await newPage(browser, W);
    await page.goto(app.base, { waitUntil: 'networkidle' });
    await openTab(page, 'Compare');
    const inputs = panel(page).locator('input[type="file"]');
    await inputs.nth(0).setInputFiles(uploads.basic);
    await inputs.nth(1).setInputFiles(uploads.basicV2);
    await page.getByText('13 URLs').waitFor();
    await page.getByRole('button', { name: 'Compare Sitemaps' }).click();
    const text = await panel(page).textContent();
    check(/3\s*Added/.test(text) && /2\s*Removed/.test(text) && /2\s*Modified/.test(text) && /8\s*Unchanged/.test(text), 'comparison counts', text.slice(-200));
    const report = await download(page, `w${W}-compare`, () => page.getByRole('button', { name: 'Download Comparison Report' }).click());
    check(report.text.includes(`- ${O}/features`) && report.text.includes(`### ${O}/pricing`), 'report lists added and modified URLs');

    await inputs.nth(1).setInputFiles(uploads.urlList);
    await page.getByText('3 URLs').waitFor({ timeout: 5000 });
    check(!(await panel(page).textContent()).includes('could not be used'), 'a .txt URL list is accepted');
    await checkLayout(page, 'compare');
    takeProblems(page, 'compare');
    await context.close();
  });

  await scenario('merge sitemaps', W, async () => {
    const { page, context } = await newPage(browser, W);
    await page.goto(app.base, { waitUntil: 'networkidle' });
    await openTab(page, 'Merge');
    await panel(page).locator('input[type="file"]').setInputFiles([uploads.basic, uploads.basicV2, uploads.urlList]);
    await page.getByText('Uploaded Sitemaps (3)').waitFor();
    await page.getByRole('button', { name: 'Merge Sitemaps' }).click();
    const text = await panel(page).textContent();
    check(/28\s*Total Input URLs/.test(text) && /15\s*Unique URLs/.test(text), 'merge counts', text.slice(-300));
    const merged = parseXmlUrls((await download(page, `w${W}-merge`, () => page.getByRole('button', { name: 'Download Merged Sitemap' }).click())).text);
    eq(merged.length, 15, 'merged sitemap URL count');
    eq(merged.find((u) => u.loc === `${O}/pricing`)?.lastmod, '2026-11-28', 'the newer lastmod wins');
    await checkLayout(page, 'merge');
    takeProblems(page, 'merge');
    await context.close();
  });
}

async function runOnce(browser, app) {
  for (const width of [1024, 768]) {
    await scenario('layout at an intermediate width', width, async () => {
      const { page, context } = await newPage(browser, width);
      await fetchUrl(page, `${O}/extensions.xml`);
      for (const tab of ['Converter', 'Analytics', 'Validate', 'AI Readiness', 'Split']) {
        await openTab(page, tab);
        await checkLayout(page, `${tab} @${width}`);
      }
      takeProblems(page, 'layout');
      await context.close();
    });
  }

  await scenario('keyboard: tabs and theme', 1280, async () => {
    const { page, context } = await newPage(browser, 1280);
    await page.goto(app.base, { waitUntil: 'networkidle' });
    await page.getByRole('tab', { name: 'Converter' }).focus();
    await page.keyboard.press('ArrowRight');
    eq(await page.locator('[role=tab][aria-selected=true]').textContent(), 'Analytics', 'ArrowRight moves to the next tab');
    await page.keyboard.press('End');
    eq(await page.locator('[role=tab][aria-selected=true]').textContent(), 'Merge', 'End moves to the last tab');
    await page.keyboard.press('Home');
    eq(await page.locator('[role=tab][aria-selected=true]').textContent(), 'Converter', 'Home moves to the first tab');
    await page.getByRole('radio', { name: 'Dark theme' }).click();
    check(await page.evaluate(() => document.documentElement.classList.contains('dark')), 'dark theme applied');
    await page.reload({ waitUntil: 'networkidle' });
    check(await page.evaluate(() => document.documentElement.classList.contains('dark')), 'dark theme persists');
    takeProblems(page, 'keyboard');
    await context.close();
  });

  await scenario('blocked browser storage does not break the app', 1280, async () => {
    const { page, context } = await newPage(browser, 1280, {
      initScript: () => {
        Object.defineProperty(window, 'localStorage', {
          configurable: true,
          get() {
            throw new DOMException('Access is denied for this document.', 'SecurityError');
          },
        });
      },
    });
    await page.goto(app.base, { waitUntil: 'networkidle' });
    await page.getByRole('radio', { name: 'Dark theme' }).click();
    check(await page.evaluate(() => document.documentElement.classList.contains('dark')), 'theme still switches');
    await fetchUrl(page, `${O}/sitemap.xml`);
    await openTab(page, 'History');
    await page.getByRole('button', { name: 'Save to this browser' }).click();
    await page.getByText('Could not save').first().waitFor();
    check(!(await page.content()).includes('Something went wrong'), 'no error boundary');
    takeProblems(page, 'storage blocked');
    await context.close();
  });

  await scenario('untrusted links are not clickable', 1280, async () => {
    const { page, context } = await newPage(browser, 1280);
    await page.goto(app.base, { waitUntil: 'networkidle' });
    await fetchUrl(page, `${O}/messy.xml`);
    const hrefs = await page.locator('table tbody a').evaluateAll((as) => as.map((a) => a.getAttribute('href')));
    check(hrefs.every((h) => /^https?:/.test(h)), 'only http(s) URLs are rendered as links', hrefs);
    check((await panel(page).textContent()).includes('javascript:alert(document.domain)'), 'the javascript: URL is still shown as text');
    takeProblems(page, 'links');
    await context.close();
  });

}

async function main() {
  fs.rmSync(path.join(OUT, 'downloads'), { recursive: true, force: true });
  fs.mkdirSync(OUT, { recursive: true });
  const uploads = writeUploads();
  const fixtureServer = await startFixtureServer();
  const app = await startApp(fixtureServer.port);
  APP_BASE.value = app.base;
  console.log(`App ${app.base}, fixtures 127.0.0.1:${fixtureServer.port}, output ${OUT}`);

  const browser = await chromium.launch();
  try {
    for (const width of [1280, 390]) {
      await runViewport(browser, width, app, fixtureServer, uploads);
    }
    await runOnce(browser, app);
    if (SCREENSHOTS) await captureScreenshots(browser, uploads);
  } finally {
    await browser.close();
    app.child.kill();
    await fixtureServer.close();
  }

  const failed = results.filter((r) => r.failures.length > 0);
  const checks = results.reduce((n, r) => n + r.checks, 0);
  fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify(results, null, 2));
  console.log(`\n${results.length - failed.length}/${results.length} scenarios passed, ${checks} checks.`);
  process.exitCode = failed.length > 0 ? 1 : 0;
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
