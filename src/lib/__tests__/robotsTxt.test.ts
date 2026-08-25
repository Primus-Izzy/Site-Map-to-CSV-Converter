import { describe, it, expect } from 'vitest';
import {
  parseRobotsTxt,
  selectGroup,
  isPathAllowed,
  checkSitemapAgainstRobots,
} from '../robotsTxt';

const allowed = (robots: string, path: string, ua = 'Googlebot') =>
  isPathAllowed(selectGroup(parseRobotsTxt(robots), ua), path).allowed;

describe('parseRobotsTxt', () => {
  it('groups rules under their User-agent', () => {
    const parsed = parseRobotsTxt(`
User-agent: *
Disallow: /private/

User-agent: Googlebot
Disallow: /no-google/
`);
    expect(parsed.groups).toHaveLength(2);
    expect(parsed.groups[0].userAgents).toEqual(['*']);
    expect(parsed.groups[1].rules[0].path).toBe('/no-google/');
  });

  it('treats consecutive User-agent lines as one group', () => {
    const parsed = parseRobotsTxt(`
User-agent: Googlebot
User-agent: Bingbot
Disallow: /both/
`);
    expect(parsed.groups).toHaveLength(1);
    expect(parsed.groups[0].userAgents).toEqual(['googlebot', 'bingbot']);
  });

  it('warns about a rule that appears before any User-agent line', () => {
    const parsed = parseRobotsTxt('Disallow: /orphan/\nUser-agent: *\nDisallow: /real/');
    expect(parsed.warnings.join(' ')).toContain('applies to nobody');
    expect(parsed.groups[0].rules).toHaveLength(1);
  });

  it('collects Sitemap directives, which belong to no group', () => {
    const parsed = parseRobotsTxt(`
Sitemap: https://example.com/sitemap.xml
User-agent: *
Disallow:
Sitemap: https://example.com/news.xml
`);
    expect(parsed.sitemaps).toEqual([
      'https://example.com/sitemap.xml',
      'https://example.com/news.xml',
    ]);
  });

  it('ignores comments and blank lines', () => {
    const parsed = parseRobotsTxt('# a comment\n\nUser-agent: *  # trailing\nDisallow: /x/');
    expect(parsed.groups[0].rules[0].path).toBe('/x/');
  });
});

describe('rule matching', () => {
  it('treats an empty Disallow as allow everything', () => {
    expect(allowed('User-agent: *\nDisallow:', '/anything')).toBe(true);
  });

  it('blocks a matching prefix', () => {
    const robots = 'User-agent: *\nDisallow: /private/';
    expect(allowed(robots, '/private/page')).toBe(false);
    expect(allowed(robots, '/public/page')).toBe(true);
  });

  it('lets the more specific rule win', () => {
    const robots = 'User-agent: *\nDisallow: /blog/\nAllow: /blog/public/';
    expect(allowed(robots, '/blog/private/x')).toBe(false);
    expect(allowed(robots, '/blog/public/x')).toBe(true);
  });

  it('gives Allow the tie when specificity is equal', () => {
    const robots = 'User-agent: *\nDisallow: /page\nAllow: /page';
    expect(allowed(robots, '/page')).toBe(true);
  });

  it('supports * wildcards', () => {
    const robots = 'User-agent: *\nDisallow: /*.pdf';
    expect(allowed(robots, '/docs/manual.pdf')).toBe(false);
    expect(allowed(robots, '/docs/manual.html')).toBe(true);
  });

  it('supports the $ end anchor', () => {
    const robots = 'User-agent: *\nDisallow: /*.php$';
    expect(allowed(robots, '/index.php')).toBe(false);
    expect(allowed(robots, '/index.php?a=1')).toBe(true);
  });

  it('matches against the query string as well as the path', () => {
    const robots = 'User-agent: *\nDisallow: /*?sessionid=';
    expect(allowed(robots, '/page?sessionid=abc')).toBe(false);
    expect(allowed(robots, '/page?other=abc')).toBe(true);
  });

  it('does not let a regex metacharacter in a path escape', () => {
    const robots = 'User-agent: *\nDisallow: /a+b/';
    expect(allowed(robots, '/a+b/x')).toBe(false);
    expect(allowed(robots, '/aab/x')).toBe(true);
  });
});

describe('selectGroup', () => {
  it('prefers the named group over the wildcard', () => {
    const robots = 'User-agent: *\nDisallow: /\n\nUser-agent: Googlebot\nDisallow: /nope/';
    expect(allowed(robots, '/anything', 'Googlebot')).toBe(true);
    expect(allowed(robots, '/anything', 'Bingbot')).toBe(false);
  });

  it('falls back to the wildcard group when no name matches', () => {
    const robots = 'User-agent: Googlebot\nDisallow: /g/\n\nUser-agent: *\nDisallow: /all/';
    expect(allowed(robots, '/all/x', 'SomeOtherBot')).toBe(false);
  });

  it('allows everything when robots.txt has no applicable group', () => {
    expect(allowed('User-agent: Googlebot\nDisallow: /', '/x', 'Bingbot')).toBe(true);
  });
});

describe('checkSitemapAgainstRobots', () => {
  const robots = `
User-agent: *
Disallow: /admin/
Disallow: /*.pdf$
Sitemap: https://example.com/sitemap.xml
`;

  it('reports which sitemap URLs are blocked and by which rule', () => {
    const result = checkSitemapAgainstRobots(
      [
        { loc: 'https://example.com/' },
        { loc: 'https://example.com/admin/users' },
        { loc: 'https://example.com/guide.pdf' },
      ],
      robots,
      { robotsUrl: 'https://example.com/robots.txt' }
    );

    expect(result.checkedUrls).toBe(3);
    expect(result.blocked.map((b) => b.loc)).toEqual([
      'https://example.com/admin/users',
      'https://example.com/guide.pdf',
    ]);
    expect(result.blocked[0].rule.path).toBe('/admin/');
  });

  it('does not judge URLs on a different host, since robots.txt is per host', () => {
    const result = checkSitemapAgainstRobots(
      [{ loc: 'https://cdn.example.com/admin/x' }, { loc: 'https://example.com/ok' }],
      robots,
      { robotsUrl: 'https://example.com/robots.txt' }
    );
    expect(result.blocked).toHaveLength(0);
    expect(result.otherHost).toEqual(['https://cdn.example.com/admin/x']);
    expect(result.checkedUrls).toBe(1);
  });

  it('surfaces the Sitemap directives it found', () => {
    const result = checkSitemapAgainstRobots([], robots);
    expect(result.declaredSitemaps).toEqual(['https://example.com/sitemap.xml']);
  });

  it('reports nothing blocked for an empty robots.txt', () => {
    const result = checkSitemapAgainstRobots([{ loc: 'https://example.com/x' }], '');
    expect(result.blocked).toHaveLength(0);
    expect(result.groupFound).toBe(false);
  });

  it('skips URLs it cannot parse rather than throwing', () => {
    const result = checkSitemapAgainstRobots([{ loc: 'not-a-url' }], robots);
    expect(result.checkedUrls).toBe(0);
  });

  it('catches the classic mistake of blocking the whole site', () => {
    const result = checkSitemapAgainstRobots(
      [{ loc: 'https://example.com/a' }, { loc: 'https://example.com/b' }],
      'User-agent: *\nDisallow: /',
      { robotsUrl: 'https://example.com/robots.txt' }
    );
    expect(result.blocked).toHaveLength(2);
  });
});
