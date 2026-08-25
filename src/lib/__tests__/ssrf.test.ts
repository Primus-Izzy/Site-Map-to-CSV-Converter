import { describe, it, expect } from 'vitest';
import { validateUrl, isBlockedIP, normalizeHostname } from '../ssrf';

describe('isBlockedIP', () => {
  it('blocks loopback, private and link-local IPv4', () => {
    const blocked = [
      '127.0.0.1',
      '127.1.2.3',
      '10.0.0.1',
      '172.16.5.4',
      '172.31.255.255',
      '192.168.1.1',
      '169.254.169.254', // AWS/Azure metadata
      '0.0.0.0',
      '100.64.0.1', // CGNAT
      '255.255.255.255',
    ];
    for (const ip of blocked) {
      expect(isBlockedIP(ip), ip).toBe(true);
    }
  });

  it('allows ordinary public IPv4', () => {
    for (const ip of ['8.8.8.8', '1.1.1.1', '93.184.216.34', '172.32.0.1', '11.0.0.1']) {
      expect(isBlockedIP(ip), ip).toBe(false);
    }
  });

  it('blocks IPv6 loopback, unique-local and link-local in every notation', () => {
    const blocked = [
      '::1',
      '[::1]',
      '0:0:0:0:0:0:0:1',
      '::',
      'fe80::1',
      'fc00::1',
      'fd12:3456::1',
      'ff02::1',
      '::ffff:127.0.0.1', // IPv4-mapped loopback
      '::ffff:169.254.169.254', // IPv4-mapped metadata
      '64:ff9b::127.0.0.1', // NAT64 to loopback
    ];
    for (const ip of blocked) {
      expect(isBlockedIP(ip), ip).toBe(true);
    }
  });

  it.each([
    ['2002:7f00:0001::', '6to4 wrapping 127.0.0.1'],
    ['2002:a9fe:a9fe::', '6to4 wrapping the metadata address'],
    ['2002:c0a8:0101::', '6to4 wrapping 192.168.1.1'],
    ['fec0::1', 'deprecated site-local'],
    ['::ffff:0:127.0.0.1', 'IPv4-translated loopback'],
    ['fe80::5efe:169.254.169.254', 'ISATAP wrapping the metadata address'],
    ['2001:db8::200:5efe:10.0.0.1', 'ISATAP wrapping an RFC1918 address'],
  ])('blocks %s (%s)', (ip) => {
    expect(isBlockedIP(ip)).toBe(true);
  });

  it('blocks a Teredo address whose embedded client IPv4 is private', () => {
    // Teredo hides the client IPv4 in the last 32 bits, bitwise inverted.
    // ~192.168.1.1 is 63.87.254.254.
    expect(isBlockedIP('2001:0:0:0:0:0:3f57:fefe')).toBe(true);
  });

  it('still allows a 6to4 address built from a public IPv4', () => {
    // 2002:0808:0808:: wraps 8.8.8.8, which is public.
    expect(isBlockedIP('2002:808:808::')).toBe(false);
  });

  it('allows public IPv6', () => {
    expect(isBlockedIP('2001:4860:4860::8888')).toBe(false);
    expect(isBlockedIP('[2606:4700:4700::1111]')).toBe(false);
  });

  it('treats anything unparseable as blocked', () => {
    expect(isBlockedIP('not-an-ip')).toBe(true);
    expect(isBlockedIP('')).toBe(true);
  });
});

describe('normalizeHostname', () => {
  it('strips IPv6 brackets and the trailing root dot', () => {
    expect(normalizeHostname('[::1]')).toBe('::1');
    expect(normalizeHostname('localhost.')).toBe('localhost');
    expect(normalizeHostname('EXAMPLE.COM')).toBe('example.com');
  });
});

describe('validateUrl', () => {
  it('accepts normal public sitemap URLs', () => {
    expect(validateUrl('https://example.com/sitemap.xml').ok).toBe(true);
    expect(validateUrl('http://www.example.co.uk/sitemap_index.xml').ok).toBe(true);
    expect(validateUrl('https://example.com:8443/sitemap.xml').ok).toBe(true);
  });

  it('rejects non-http protocols', () => {
    for (const url of [
      'file:///etc/passwd',
      'ftp://example.com/sitemap.xml',
      'gopher://example.com/',
      'data:text/xml,<urlset/>',
    ]) {
      expect(validateUrl(url).ok, url).toBe(false);
    }
  });

  it('rejects the bypasses that string-matching alone missed', () => {
    const bypasses = [
      'http://localhost/',
      'http://localhost./', // trailing root dot
      'http://LOCALHOST/',
      'http://[::1]/', // bracketed IPv6 loopback
      'http://[0:0:0:0:0:0:0:1]/', // expanded IPv6 loopback
      'http://[::ffff:127.0.0.1]/', // IPv4-mapped loopback
      'http://2130706433/', // decimal-encoded 127.0.0.1
      'http://0x7f000001/', // hex-encoded 127.0.0.1
      'http://127.1/', // short-form loopback
      'http://0177.0.0.1/', // octal-encoded loopback
      'http://169.254.169.254/latest/meta-data/',
      'http://metadata.google.internal/',
      'http://192.168.0.1/',
      'http://intranet/', // single-label internal host
    ];
    for (const url of bypasses) {
      expect(validateUrl(url).ok, url).toBe(false);
    }
  });

  it('rejects embedded credentials and unusual ports', () => {
    expect(validateUrl('http://user:pass@example.com/sitemap.xml').ok).toBe(false);
    expect(validateUrl('http://example.com:22/').ok).toBe(false);
    expect(validateUrl('http://example.com:6379/').ok).toBe(false);
  });

  it('rejects malformed input', () => {
    expect(validateUrl('not a url').ok).toBe(false);
    expect(validateUrl('').ok).toBe(false);
  });
});
