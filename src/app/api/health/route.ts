import { NextResponse } from 'next/server';
import packageJson from '../../../../package.json';

export const dynamic = 'force-dynamic';

export async function GET() {
  return NextResponse.json({
    status: 'healthy',
    timestamp: new Date().toISOString(),
    // Read at build time. npm_package_version only exists under `npm start`,
    // so the Docker image and Vercel used to report a hard-coded literal.
    version: packageJson.version,
    service: 'sitemap-tools-suite',
  });
}
