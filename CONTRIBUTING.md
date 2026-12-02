# Contributing

Thanks for helping improve Sitemap Tools Suite. Bug reports, fixes, tests and
documentation are all welcome.

## Ground rules

- Be respectful. Harassment, personal attacks and publishing other people's
  private information are not acceptable here.
- Report security problems privately, as described in [SECURITY.md](SECURITY.md),
  not in a public issue.
- Open an issue before starting on a large change, so the approach can be agreed
  first.

## Setting up

You need Node.js 20.19 or newer (22 LTS recommended) and npm.

```bash
git clone https://github.com/Primus-Izzy/Site-Map-to-CSV-Converter.git
cd Site-Map-to-CSV-Converter
npm ci
cp .env.example .env.local   # optional: every setting has a default
npm run dev
```

The app runs at http://localhost:3000.

| Script | What it does |
| --- | --- |
| `npm run dev` | Development server with hot reload |
| `npm run build` | Production build |
| `npm start` | Serve the production build |
| `npm test` | Unit and route tests (Vitest) |
| `npm run type-check` | TypeScript, no emit |
| `npm run lint` | ESLint |
| `npm run verify` | Type-check, lint, test and build, as CI runs them |
| `npm run e2e` | End-to-end run against the production build, see below |

## Where things live

```
src/app/            page, layout, robots.txt, sitemap.xml and the API routes
src/components/     React components; shadcn-style primitives in ui/
src/lib/            parsing, validation, exports and the server-side safety code
src/lib/__tests__/  unit and route tests
e2e/                fixtures, fixture server and the Playwright run
docs/               roadmap, design mockups and archived notes
```

## Rules for changes

**Keep `npm run verify` green.** CI runs it on Node 20 and 22 for every push
and pull request.

**Every bug fix comes with a test** that fails without the fix.

**All outbound requests go through `src/lib/safeFetch.ts`.** It validates the
URL, resolves DNS once, checks every address and pins the connection, on every
redirect hop. Never call `fetch`, `http.request` or an HTTP client library on a
user-supplied URL directly, and never relax a check to make a test pass: tests
reach local fixture servers through the network seam in `src/lib/ssrf.ts`
(`setNetworkSeam`), which swaps the resolver and connector while every address
is still validated. See `src/lib/__tests__/helpers/network.ts`.

**No simulated data.** Every number in the interface must come from the file
in front of us or a request actually made. If a feature cannot be built
honestly, leave it out and say so.

**Accessibility.** Interactive elements must work by keyboard and carry
accessible names; the tabs follow the WAI-ARIA tabs pattern.

## End-to-end tests

The end-to-end run drives the built app in Chromium at 1280 and 390 pixels
through every tab, opens the exported files and compares them with the
fixtures, and fails on console errors or horizontal overflow. It needs the
`playwright` package, which is not a project dependency:

```bash
npm run build
npm install --no-save playwright
npx playwright install chromium
npm run e2e
```

- `E2E_DEV=1 npm run e2e` runs the same scenarios against `next dev`, which
  surfaces React's development-only warnings.
- `E2E_SCREENSHOTS=docs/screenshots npm run e2e` also refreshes the README
  screenshots.

The run serves its fixtures from a local server and reaches them through the
network seam, preloaded into `next start` by `e2e/network-seam.cjs`. Output
goes to `.e2e-output/`.

## Commits and pull requests

- Write commit subjects in the imperative mood ("Fix", "Add"), at most 72
  characters, with a body explaining why when it is not obvious.
- Keep pull requests focused on one change, and describe how you tested it.
- Update the documentation and `CHANGELOG.md` when behaviour changes.

## Reporting bugs and requesting features

Use GitHub Issues. For a bug, include the steps to reproduce, what you expected,
what happened, and your browser and operating system. A sample sitemap that
shows the problem helps a great deal; remove anything private from it first.

## Licence

By contributing you agree that your contributions are licensed under the
[MIT License](LICENSE).
