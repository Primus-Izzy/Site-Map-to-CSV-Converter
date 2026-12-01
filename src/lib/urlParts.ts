/*
 * Reading a URL's authority exactly as it was written.
 *
 * The WHATWG URL parser normalises as it parses: it lowercases the host and
 * drops a port that equals the scheme's default. Checks that report what the
 * source file actually says ("this host has uppercase letters", "this URL
 * carries :443") therefore cannot use the parsed URL and must read the
 * original string.
 */

/** Host and port as written, without any user:password@ prefix, or null. */
export function rawAuthority(loc: string): string | null {
  const schemeEnd = loc.indexOf('://');
  if (schemeEnd === -1) return null;
  const start = schemeEnd + 3;

  let end = loc.length;
  for (let i = start; i < loc.length; i++) {
    const char = loc[i];
    // The parser treats a backslash like a slash in http and https URLs.
    if (char === '/' || char === '?' || char === '#' || char === '\\') {
      end = i;
      break;
    }
  }

  const authority = loc.slice(start, end);
  return authority.slice(authority.lastIndexOf('@') + 1);
}

/** True when the host, as written, contains uppercase letters. */
export function rawHostHasUppercase(loc: string): boolean {
  const authority = rawAuthority(loc);
  if (!authority) return false;
  return /[A-Z]/.test(authority.replace(/:\d*$/, ''));
}

/**
 * The port as written when it is the scheme's default (80 for http, 443 for
 * https), such as "443" or "0443"; otherwise null.
 */
export function rawDefaultPort(loc: string): string | null {
  const authority = rawAuthority(loc);
  if (!authority) return null;
  // An IPv6 literal ends in "]" unless a port follows it.
  const match = /:(\d+)$/.exec(authority);
  if (!match) return null;
  const scheme = loc.slice(0, loc.indexOf(':')).toLowerCase();
  const port = Number(match[1]);
  return (scheme === 'http' && port === 80) || (scheme === 'https' && port === 443) ? match[1] : null;
}
