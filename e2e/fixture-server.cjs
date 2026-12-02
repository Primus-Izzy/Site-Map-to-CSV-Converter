'use strict';

/*
 * Serves the fixtures over plain HTTP on 127.0.0.1. The app never reaches this
 * address directly (the SSRF guard refuses loopback); it reaches it through the
 * network seam installed by network-seam.cjs, after its own validation of the
 * public address the seam resolves fixture hostnames to.
 */

const http = require('node:http');
const zlib = require('node:zlib');
const { buildFixtures } = require('./fixtures.cjs');

function startFixtureServer(port = 0) {
  const files = buildFixtures();
  const requests = [];

  const server = http.createServer((req, res) => {
    const path = new URL(req.url, 'http://fixture').pathname;
    requests.push({ method: req.method, host: req.headers.host, path, at: Date.now() });

    const status = (code, headers = {}) => {
      res.writeHead(code, headers);
      res.end();
    };

    switch (path) {
      case '/status/ok':
        return status(200);
      case '/status/missing':
        return status(404);
      case '/status/redirect':
        return status(301, { location: '/status/ok' });
      case '/status/offhost':
        return status(302, { location: 'http://elsewhere.e2e.test/' });
      case '/status/head-not-allowed':
        return req.method === 'HEAD' ? status(405) : status(200);
      case '/status/server-error':
        return status(500);
      case '/redirect-to-metadata':
        return status(302, { location: 'http://169.254.169.254/latest/meta-data/' });
      default:
        break;
    }

    const file = files[path];
    if (!file) return status(404, { 'content-type': 'text/plain' });

    const headers = { 'content-type': file.type };
    let body = Buffer.isBuffer(file.body) ? file.body : Buffer.from(file.body);
    if (file.gzipTransport) {
      headers['content-encoding'] = 'gzip';
      body = zlib.gzipSync(body);
    }
    res.writeHead(200, headers);
    res.end(req.method === 'HEAD' ? undefined : body);
  });

  return new Promise((resolve) => {
    server.listen(port, '127.0.0.1', () => {
      resolve({
        port: server.address().port,
        requests,
        files,
        close: () => new Promise((done) => server.close(done)),
      });
    });
  });
}

module.exports = { startFixtureServer };

if (require.main === module) {
  startFixtureServer(Number(process.env.E2E_FIXTURE_PORT || 4010)).then(({ port }) => {
    console.log(`Fixture server on http://127.0.0.1:${port}`);
  });
}
