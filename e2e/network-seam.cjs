'use strict';

/*
 * Preloaded into the Next.js server by the end-to-end runner:
 *
 *   NODE_OPTIONS="--require ./e2e/network-seam.cjs" E2E_FIXTURE_PORT=4010 next start
 *
 * It installs the network seam defined in src/lib/ssrf.ts. Hostnames under
 * .e2e.test resolve to a public documentation-style address, which the app's
 * guard validates exactly as it would a real answer, and connections to them
 * are carried to the local fixture server. Two names deliberately resolve to
 * private addresses so the guard can be seen refusing them. Every other
 * hostname is resolved and connected for real.
 *
 * Nothing here weakens the guard: a URL naming 127.0.0.1, or the fixture
 * server's port, is still refused by the app.
 */

const dns = require('node:dns');
const net = require('node:net');

const SEAM_KEY = Symbol.for('sitemap-tools-suite.network-seam');
const fixturePort = Number(process.env.E2E_FIXTURE_PORT);
if (!fixturePort) {
  throw new Error('network-seam.cjs needs E2E_FIXTURE_PORT');
}

const PUBLIC_ADDRESS = '93.184.216.34';
const PRIVATE_ANSWERS = {
  'internal.e2e.test': ['10.0.0.5'],
  'metadata.e2e.test': ['169.254.169.254'],
};

const isFixtureHost = (hostname) => hostname === 'e2e.test' || hostname.endsWith('.e2e.test');

globalThis[SEAM_KEY] = {
  resolve: async (hostname) => {
    if (isFixtureHost(hostname)) {
      return (PRIVATE_ANSWERS[hostname] || [PUBLIC_ADDRESS]).map((address) => ({
        address,
        family: net.isIPv6(address) ? 6 : 4,
      }));
    }
    return new Promise((resolve, reject) => {
      dns.lookup(hostname, { all: true, verbatim: true }, (error, addresses) => {
        if (error) reject(error);
        else resolve(addresses.map((a) => ({ address: a.address, family: a.family === 6 ? 6 : 4 })));
      });
    });
  },
  connect: (target) =>
    isFixtureHost(target.hostname)
      ? net.connect({ host: '127.0.0.1', port: fixturePort })
      : net.connect({ host: target.address, port: target.port, family: target.family }),
};

console.log(`[e2e] network seam installed: *.e2e.test -> 127.0.0.1:${fixturePort}`);
