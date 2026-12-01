import dns from 'node:dns';
import net from 'node:net';
import tls from 'node:tls';
import http from 'node:http';
import https from 'node:https';
import type { Duplex } from 'node:stream';

/**
 * SSRF protection for every server-side request to a user-supplied URL.
 *
 * Hostname string matching alone is not enough: a public DNS name can resolve to
 * a private address (169.254.169.254.nip.io, metadata.google.internal), and a
 * redirect can move a request from a public host to an internal one after the
 * initial check passed. So the URL is checked as a string first (`validateUrl`),
 * and then the agents below resolve the hostname exactly once, validate every
 * address returned, and open the socket to the validated address itself. There
 * is no second lookup between the check and the connection, so a DNS record
 * that changes in between (rebinding) has nothing to change.
 */

export class BlockedAddressError extends Error {
  /**
   * 'url' when the URL itself names a blocked target (an IP literal, localhost,
   * a single-label host). 'dns' when a hostname resolved only to blocked
   * addresses, which callers may want to report more vaguely so the endpoint
   * cannot be used to map which internal names exist.
   */
  readonly stage: 'url' | 'dns';

  constructor(message: string, stage: 'url' | 'dns' = 'url') {
    super(message);
    this.name = 'BlockedAddressError';
    this.stage = stage;
  }
}

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'metadata.google.internal',
  'metadata.goog',
  'instance-data',
]);

/** Strips brackets from IPv6 literals and the root label's trailing dot. */
export function normalizeHostname(hostname: string): string {
  let host = hostname.trim().toLowerCase();
  if (host.startsWith('[') && host.endsWith(']')) {
    host = host.slice(1, -1);
  }
  while (host.endsWith('.')) {
    host = host.slice(0, -1);
  }
  return host;
}

function ipv4ToInt(ip: string): number {
  const parts = ip.split('.').map((p) => parseInt(p, 10));
  return ((parts[0] << 24) >>> 0) + (parts[1] << 16) + (parts[2] << 8) + parts[3];
}

/** IPv4 ranges that must never be reachable from a user-supplied URL. */
const BLOCKED_V4_RANGES: Array<[string, number]> = [
  ['0.0.0.0', 8], // "this network"
  ['10.0.0.0', 8], // RFC1918 private
  ['100.64.0.0', 10], // CGNAT
  ['127.0.0.0', 8], // loopback
  ['169.254.0.0', 16], // link-local, incl. cloud metadata
  ['172.16.0.0', 12], // RFC1918 private
  ['192.0.0.0', 24], // IETF protocol assignments
  ['192.0.2.0', 24], // TEST-NET-1
  ['192.168.0.0', 16], // RFC1918 private
  ['198.18.0.0', 15], // benchmarking
  ['198.51.100.0', 24], // TEST-NET-2
  ['203.0.113.0', 24], // TEST-NET-3
  ['224.0.0.0', 4], // multicast
  ['240.0.0.0', 4], // reserved, incl. 255.255.255.255
];

function isBlockedIPv4(ip: string): boolean {
  const value = ipv4ToInt(ip);
  return BLOCKED_V4_RANGES.some(([base, bits]) => {
    const mask = bits === 0 ? 0 : (0xffffffff << (32 - bits)) >>> 0;
    return (value & mask) === (ipv4ToInt(base) & mask);
  });
}

/** Expands an IPv6 address to its 16 bytes, handling `::` and IPv4-mapped forms. */
function ipv6ToBytes(ip: string): number[] | null {
  let address = ip;
  let mappedV4: number[] = [];

  const lastColon = address.lastIndexOf(':');
  const tail = address.slice(lastColon + 1);
  if (tail.includes('.')) {
    if (!net.isIPv4(tail)) return null;
    mappedV4 = tail.split('.').map((p) => parseInt(p, 10));
    address = address.slice(0, lastColon + 1) + '0:0';
  }

  const halves = address.split('::');
  if (halves.length > 2) return null;

  const parseGroups = (segment: string): number[] | null => {
    if (!segment) return [];
    const groups: number[] = [];
    for (const part of segment.split(':')) {
      if (!/^[0-9a-f]{1,4}$/.test(part)) return null;
      groups.push(parseInt(part, 16));
    }
    return groups;
  };

  const head = parseGroups(halves[0]);
  const rest = halves.length === 2 ? parseGroups(halves[1]) : [];
  if (head === null || rest === null) return null;

  let groups: number[];
  if (halves.length === 2) {
    const fill = 8 - head.length - rest.length;
    if (fill < 0) return null;
    groups = [...head, ...Array(fill).fill(0), ...rest];
  } else {
    groups = head;
  }
  if (groups.length !== 8) return null;

  const bytes = groups.flatMap((g) => [(g >> 8) & 0xff, g & 0xff]);
  if (mappedV4.length === 4) {
    bytes.splice(12, 4, ...mappedV4);
  }
  return bytes;
}

function isBlockedIPv6(ip: string): boolean {
  // Strip any zone index (fe80::1%eth0).
  const bytes = ipv6ToBytes(ip.split('%')[0]);
  if (!bytes) return true; // unparseable means we do not trust it

  const isZero = bytes.every((b) => b === 0);
  if (isZero) return true; // ::
  if (bytes.slice(0, 15).every((b) => b === 0) && bytes[15] === 1) return true; // ::1

  // IPv4-mapped (::ffff:a.b.c.d) and IPv4-compatible: judge by the embedded IPv4.
  const isV4Mapped =
    bytes.slice(0, 10).every((b) => b === 0) && bytes[10] === 0xff && bytes[11] === 0xff;
  const isV4Compat = bytes.slice(0, 12).every((b) => b === 0);
  if (isV4Mapped || isV4Compat) {
    return isBlockedIPv4(bytes.slice(12).join('.'));
  }

  // NAT64 well-known prefix 64:ff9b::/96 can tunnel to any IPv4 target.
  if (bytes[0] === 0x00 && bytes[1] === 0x64 && bytes[2] === 0xff && bytes[3] === 0x9b) {
    return isBlockedIPv4(bytes.slice(12).join('.'));
  }

  // IPv4-translated ::ffff:0:a.b.c.d (RFC 6052 style), judged by the IPv4 it carries.
  if (
    bytes.slice(0, 8).every((b) => b === 0) &&
    bytes[8] === 0xff &&
    bytes[9] === 0xff &&
    bytes[10] === 0x00 &&
    bytes[11] === 0x00
  ) {
    return isBlockedIPv4(bytes.slice(12).join('.'));
  }

  // 6to4, 2002::/16, embeds an IPv4 address in bytes 2 to 5. A 6to4 address
  // built from a private IPv4 reaches that private host.
  if (bytes[0] === 0x20 && bytes[1] === 0x02) {
    return isBlockedIPv4(bytes.slice(2, 6).join('.'));
  }

  // Teredo, 2001:0000::/32, carries the client IPv4 in the last four bytes,
  // obfuscated by a bitwise NOT.
  if (bytes[0] === 0x20 && bytes[1] === 0x01 && bytes[2] === 0x00 && bytes[3] === 0x00) {
    const client = bytes.slice(12).map((b) => (~b) & 0xff);
    return isBlockedIPv4(client.join('.'));
  }

  // ISATAP interface identifiers embed an IPv4 after 5efe in bytes 10 and 11,
  // under any prefix, so the address is judged by the IPv4 it carries.
  if (bytes[10] === 0x5e && bytes[11] === 0xfe && (bytes[8] === 0x00 || bytes[8] === 0x02)) {
    return isBlockedIPv4(bytes.slice(12).join('.'));
  }

  // Deprecated site-local fec0::/10, still routable on some internal networks.
  if (bytes[0] === 0xfe && (bytes[1] & 0xc0) === 0xc0) return true;

  // Discard prefix 100::/64 and the IETF protocol assignment block 2001:db8::/32
  // (documentation) plus 2001::/23 generally.
  if (bytes[0] === 0x01 && bytes[1] === 0x00 && bytes.slice(2, 8).every((b) => b === 0)) {
    return true;
  }

  if ((bytes[0] & 0xfe) === 0xfc) return true; // fc00::/7 unique local
  if (bytes[0] === 0xfe && (bytes[1] & 0xc0) === 0x80) return true; // fe80::/10 link-local
  if (bytes[0] === 0xff) return true; // ff00::/8 multicast

  return false;
}

/** True when an IP literal points at a private, loopback, or otherwise internal target. */
export function isBlockedIP(ip: string): boolean {
  const address = normalizeHostname(ip);
  if (net.isIPv4(address)) return isBlockedIPv4(address);
  if (net.isIPv6(address)) return isBlockedIPv6(address);
  return true;
}

export interface UrlValidationResult {
  ok: boolean;
  reason?: string;
  url?: URL;
}

/**
 * Synchronous checks: protocol, port, and any address that is already an IP literal.
 * DNS-backed hostnames are cleared later by `safeLookup` at connect time.
 */
export function validateUrl(rawUrl: string): UrlValidationResult {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return { ok: false, reason: 'Malformed URL' };
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    return { ok: false, reason: 'Only http and https URLs are supported' };
  }

  if (url.username || url.password) {
    return { ok: false, reason: 'URLs with embedded credentials are not allowed' };
  }

  const port = url.port ? parseInt(url.port, 10) : url.protocol === 'https:' ? 443 : 80;
  if (port !== 80 && port !== 443 && port !== 8080 && port !== 8443) {
    return { ok: false, reason: 'Only ports 80, 443, 8080 and 8443 are allowed' };
  }

  const host = normalizeHostname(url.hostname);
  if (!host) {
    return { ok: false, reason: 'Missing hostname' };
  }

  if (BLOCKED_HOSTNAMES.has(host) || host.endsWith('.localhost') || host.endsWith('.internal')) {
    return { ok: false, reason: 'Blocked hostname' };
  }

  // Single-label hosts ("intranet", "router") only resolve on internal networks.
  if (!host.includes('.') && !net.isIP(host)) {
    return { ok: false, reason: 'Blocked hostname' };
  }

  if (net.isIP(host) && isBlockedIP(host)) {
    return { ok: false, reason: 'URL resolves to a private or reserved address' };
  }

  return { ok: true, url };
}

export interface ResolvedAddress {
  address: string;
  family: 4 | 6;
}

export interface ConnectTarget extends ResolvedAddress {
  /** The hostname from the URL, for logging and TLS; never used to connect. */
  hostname: string;
  port: number;
}

/**
 * A replaceable resolver and connector, so tests and the end-to-end harness can
 * serve fixtures from a local server without any guard being relaxed.
 *
 * The seam only changes where addresses come from and where an already
 * validated address physically connects. Every address `resolve` returns still
 * goes through `isBlockedIP`, and `connect` is only ever handed an address that
 * passed. Installing a seam requires running code inside the server process;
 * no request, header or environment variable can do it.
 */
export interface NetworkSeam {
  resolve?: (hostname: string) => Promise<ResolvedAddress[]>;
  connect?: (target: ConnectTarget) => net.Socket;
}

const SEAM_KEY = Symbol.for('sitemap-tools-suite.network-seam');

type SeamHolder = { [SEAM_KEY]?: NetworkSeam };

/** Installs or, with `undefined`, removes the network seam. For tests and the E2E harness. */
export function setNetworkSeam(seam: NetworkSeam | undefined): void {
  (globalThis as SeamHolder)[SEAM_KEY] = seam;
}

function currentSeam(): NetworkSeam | undefined {
  return (globalThis as SeamHolder)[SEAM_KEY];
}

function systemResolve(hostname: string): Promise<ResolvedAddress[]> {
  return new Promise((resolve, reject) => {
    dns.lookup(hostname, { all: true, verbatim: true }, (error, addresses) => {
      if (error) {
        reject(error);
        return;
      }
      resolve(
        addresses.map((entry) => ({ address: entry.address, family: entry.family === 6 ? 6 : 4 }))
      );
    });
  });
}

/**
 * Resolves a hostname once and returns the address to connect to. Every address
 * the resolver returns is validated; the first permitted one is pinned. A host
 * with no permitted address is refused outright.
 */
export async function resolvePinned(hostname: string): Promise<ResolvedAddress> {
  const host = normalizeHostname(hostname);
  const literal = net.isIP(host);
  if (literal) {
    if (isBlockedIP(host)) {
      throw new BlockedAddressError('URL resolves to a private or reserved address');
    }
    return { address: host, family: literal === 6 ? 6 : 4 };
  }

  const resolve = currentSeam()?.resolve ?? systemResolve;
  const addresses = await resolve(host);
  const permitted = addresses.filter((entry) => !isBlockedIP(entry.address));
  if (permitted.length === 0) {
    throw new BlockedAddressError(
      `Refusing to connect to ${host}: it resolves to a private or reserved address`,
      'dns'
    );
  }
  return permitted[0];
}

function systemConnect(target: ConnectTarget): net.Socket {
  return net.connect({ host: target.address, port: target.port, family: target.family });
}

type ConnectCallback = (error: Error | null, stream: Duplex) => void;

/**
 * Socket factory for the agents. Node's agent accepts the socket through the
 * callback, which is what lets resolution happen asynchronously here, inside the
 * connection step, rather than as a separate check beforehand.
 */
function pinnedConnection(secure: boolean) {
  return function createConnection(
    options: http.ClientRequestArgs,
    callback?: ConnectCallback
  ): Duplex | null | undefined {
    const done = callback ?? (() => {});
    const hostname = normalizeHostname(String(options.host ?? options.hostname ?? ''));
    const port = Number(options.port) || (secure ? 443 : 80);

    resolvePinned(hostname).then(
      (pinned) => {
        let socket: net.Socket;
        try {
          socket = (currentSeam()?.connect ?? systemConnect)({ ...pinned, hostname, port });
        } catch (error) {
          done(error instanceof Error ? error : new Error(String(error)), undefined as never);
          return;
        }
        if (!secure) {
          done(null, socket);
          return;
        }
        // Certificate validation stays on and checks the original hostname, so
        // connecting by address does not weaken TLS. SNI cannot carry an IP.
        const secureSocket = tls.connect({
          socket,
          host: hostname,
          servername: net.isIP(hostname) ? undefined : hostname,
          ALPNProtocols: ['http/1.1'],
        });
        done(null, secureSocket);
      },
      (error: unknown) =>
        done(error instanceof Error ? error : new Error(String(error)), undefined as never)
    );
    return undefined;
  };
}

class PinnedHttpAgent extends http.Agent {}
PinnedHttpAgent.prototype.createConnection = pinnedConnection(false);

class PinnedHttpsAgent extends https.Agent {}
PinnedHttpsAgent.prototype.createConnection = pinnedConnection(true);

/*
 * These agents are the only way server code reaches a user-supplied URL. They
 * are used with node:http directly, which, unlike axios, never routes through
 * HTTP_PROXY or HTTPS_PROXY: a proxy would resolve the hostname itself, out of
 * reach of the validation above.
 */
export const safeHttpAgent = new PinnedHttpAgent({ keepAlive: false });
export const safeHttpsAgent = new PinnedHttpsAgent({ keepAlive: false });
