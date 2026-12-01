import http from 'node:http';
import net from 'node:net';
import type { AddressInfo } from 'node:net';
import { NextRequest } from 'next/server';
import { setNetworkSeam, type ConnectTarget, type ResolvedAddress } from '@/lib/ssrf';

/*
 * Test plumbing for the outbound endpoints.
 *
 * Outbound internet is not available to tests, and the SSRF guard refuses the
 * loopback address a local fixture server listens on. Rather than relaxing the
 * guard, tests install the network seam from ssrf.ts: the resolver maps test
 * hostnames to public-looking addresses (which the guard then validates as
 * usual), and the connector carries a validated connection to the local
 * fixture server. Both record every call, so tests can assert exactly which
 * addresses were resolved, validated and dialled.
 */

/** A public address that the seam pretends test hostnames resolve to. */
export const PUBLIC_ADDRESS = '93.184.216.34';

export type Handler = (req: http.IncomingMessage, res: http.ServerResponse) => void;

export interface FixtureServer {
  port: number;
  /** Requests received, as "METHOD host path". */
  requests: string[];
  /** Highest number of requests in flight at once. */
  maxInFlight: number;
  /** Connections the server has seen closed, for cancellation tests. */
  closedConnections: number;
  setHandler(handler: Handler): void;
  reset(): void;
  close(): Promise<void>;
}

export async function startFixtureServer(): Promise<FixtureServer> {
  let handler: Handler = (_req, res) => {
    res.statusCode = 404;
    res.end('no handler');
  };
  let inFlight = 0;
  const sockets = new Set<net.Socket>();

  const state = {
    requests: [] as string[],
    maxInFlight: 0,
    closedConnections: 0,
  };

  const server = http.createServer((req, res) => {
    state.requests.push(`${req.method} ${req.headers.host} ${req.url}`);
    inFlight++;
    state.maxInFlight = Math.max(state.maxInFlight, inFlight);
    res.on('close', () => {
      inFlight--;
    });
    handler(req, res);
  });
  server.on('connection', (socket) => {
    sockets.add(socket);
    socket.on('close', () => {
      sockets.delete(socket);
      state.closedConnections++;
    });
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;

  return {
    port,
    get requests() {
      return state.requests;
    },
    get maxInFlight() {
      return state.maxInFlight;
    },
    get closedConnections() {
      return state.closedConnections;
    },
    setHandler(next) {
      handler = next;
    },
    reset() {
      state.requests = [];
      state.maxInFlight = 0;
      state.closedConnections = 0;
    },
    close() {
      for (const socket of sockets) socket.destroy();
      return new Promise((resolve) => server.close(() => resolve()));
    },
  };
}

export interface RecordingSeam {
  /** Hostnames passed to the resolver, in order. */
  resolved: string[];
  /** Validated targets handed to the connector, in order. */
  connected: ConnectTarget[];
  /** Overrides the answer for one hostname. A function is called per lookup. */
  answer(hostname: string, addresses: string[] | (() => string[]) | Error | 'hang'): void;
  uninstall(): void;
}

function family(address: string): 4 | 6 {
  return net.isIPv6(address) ? 6 : 4;
}

/**
 * Installs a seam whose resolver answers PUBLIC_ADDRESS for any hostname not
 * configured otherwise, and whose connector sends every validated connection
 * to the fixture server.
 */
export function installRecordingSeam(server: FixtureServer): RecordingSeam {
  const answers = new Map<string, string[] | (() => string[]) | Error | 'hang'>();
  const seam: RecordingSeam = {
    resolved: [],
    connected: [],
    answer(hostname, addresses) {
      answers.set(hostname, addresses);
    },
    uninstall() {
      setNetworkSeam(undefined);
    },
  };

  setNetworkSeam({
    resolve: async (hostname): Promise<ResolvedAddress[]> => {
      seam.resolved.push(hostname);
      const configured = answers.get(hostname) ?? [PUBLIC_ADDRESS];
      if (configured === 'hang') return new Promise<never>(() => {});
      if (configured instanceof Error) throw configured;
      const list = typeof configured === 'function' ? configured() : configured;
      return list.map((address) => ({ address, family: family(address) }));
    },
    connect: (target) => {
      seam.connected.push(target);
      return net.connect({ host: '127.0.0.1', port: server.port });
    },
  });

  return seam;
}

export function dnsNotFound(hostname: string): Error {
  return Object.assign(new Error(`getaddrinfo ENOTFOUND ${hostname}`), {
    code: 'ENOTFOUND',
    hostname,
  });
}

let clientCounter = 0;

/** A client address no other test has used, so rate-limit counters never collide. */
export function freshClient(): string {
  clientCounter++;
  return `198.18.${Math.floor(clientCounter / 250)}.${(clientCounter % 250) + 1}`;
}

let hostCounter = 0;

/** A hostname no other test has used, so destination budgets never collide. */
export function freshHost(label = 'site'): string {
  hostCounter++;
  return `${label}-${hostCounter}-${Date.now().toString(36)}.example`;
}

export function jsonRequest(
  path: string,
  body: unknown,
  { client = freshClient(), headers = {}, signal }: { client?: string; headers?: Record<string, string>; signal?: AbortSignal } = {}
): NextRequest {
  return new NextRequest(`http://localhost${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-forwarded-for': client, ...headers },
    body: JSON.stringify(body),
    signal,
  });
}

/** Sets environment variables for one test and returns a function restoring them. */
export function withEnv(values: Record<string, string | undefined>): () => void {
  const previous: Record<string, string | undefined> = {};
  for (const [key, value] of Object.entries(values)) {
    previous[key] = process.env[key];
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  return () => {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  };
}

export const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
