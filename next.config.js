/** @type {import('next').NextConfig} */
// Next injects inline bootstrap scripts and styled-jsx, so 'unsafe-inline' is
// required for script-src/style-src on the App Router. 'unsafe-eval' is only
// needed by the development server's hot reloading, so production omits it.
// Everything else is locked to same-origin: this app never loads third-party
// code or sends data anywhere.
const isDev = process.env.NODE_ENV === 'development'
const contentSecurityPolicy = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ''}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  // No upgrade-insecure-requests: every asset here is a relative, same-origin
  // URL, so on https there is nothing to upgrade, and HSTS already keeps
  // returning visitors on https. On a plain-http address other than localhost
  // (a Docker container opened by IP) it made the browser request every
  // script and stylesheet over https, which failed and left the page unstyled
  // and inert.
].join('; ')

// Set NEXT_PUBLIC_BASE_PATH to serve the app under a sub-path, e.g. "/tools" for
// contentika.com/tools. It must start with a slash and must not end with one.
// Leave unset to serve from the domain root.
const basePath = (process.env.NEXT_PUBLIC_BASE_PATH || '').replace(/\/$/, '')

if (basePath && !basePath.startsWith('/')) {
  throw new Error(`NEXT_PUBLIC_BASE_PATH must start with "/" (received "${basePath}")`)
}

const nextConfig = {
  reactStrictMode: true,
  // next dev otherwise writes an AGENTS.md into the repository on every run.
  agentRules: false,
  poweredByHeader: false,
  compress: true,
  // Prefixes routes and every /_next/static asset URL. Without it the CSS and JS
  // are requested from the domain root and 404 behind a sub-path.
  basePath: basePath || undefined,
  // Emits a self-contained server bundle for the Docker image. Ignored by Vercel.
  output: process.env.BUILD_STANDALONE === 'true' ? 'standalone' : undefined,
  typescript: {
    ignoreBuildErrors: false,
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          {
            key: 'Content-Security-Policy',
            value: contentSecurityPolicy
          },
          {
            key: 'X-DNS-Prefetch-Control',
            value: 'on'
          },
          {
            key: 'Strict-Transport-Security',
            value: 'max-age=63072000; includeSubDomains; preload'
          },
          {
            key: 'X-Frame-Options',
            value: 'DENY'
          },
          {
            key: 'X-Content-Type-Options',
            value: 'nosniff'
          },
          {
            key: 'X-XSS-Protection',
            value: '1; mode=block'
          },
          {
            key: 'Referrer-Policy',
            value: 'origin-when-cross-origin'
          },
          {
            key: 'Permissions-Policy',
            value: 'camera=(), microphone=(), geolocation=()'
          }
        ]
      },
      {
        source: '/api/:path*',
        headers: [
          {
            key: 'Cache-Control',
            value: 'no-store, max-age=0'
          }
        ]
      }
      // /_next/static is already served with an immutable year-long cache by
      // Next itself; overriding it only breaks the development server.
    ]
  }
}

module.exports = nextConfig
