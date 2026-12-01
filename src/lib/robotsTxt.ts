import type { SitemapEntry } from '@/types/sitemap';

/*
 * robots.txt parsing and matching, following Google's documented behaviour.
 *
 * The rules that matter and are easy to get wrong:
 *  - Rules live in groups introduced by one or more User-agent lines. A rule
 *    before any User-agent line belongs to no group and is ignored.
 *  - A crawler obeys the most specific group that names it, falling back to the
 *    `*` group. Only the product token counts: "Googlebot/2.1" means googlebot.
 *  - Several groups naming the same crawler are merged into one, as Google
 *    documents; a crawler's own group is never merged with the `*` group.
 *  - The most specific rule wins, measured by the length of the path pattern.
 *    When an Allow and a Disallow are equally specific, Allow wins.
 *  - `*` matches any run of characters and `$` anchors the end of the path.
 *  - An empty `Disallow:` allows everything, it does not block everything.
 *  - Sitemap lines are independent of any group.
 *
 * Nothing here fetches anything. It takes the text of a robots.txt and a list of
 * URLs already in hand, so every verdict is derived from those two inputs.
 */

export interface RobotsRule {
  type: 'allow' | 'disallow';
  path: string;
}

export interface RobotsGroup {
  userAgents: string[];
  rules: RobotsRule[];
}

export interface ParsedRobots {
  groups: RobotsGroup[];
  sitemaps: string[];
  /** Lines that could not be understood, with their 1-based line number. */
  warnings: string[];
}

/**
 * The product token of a user-agent value: "Googlebot/2.1" and "googlebot*"
 * both mean googlebot. A lone "*" stays the wildcard.
 */
function agentToken(value: string): string {
  const token = value.trim().toLowerCase().split(/[/\s]/)[0];
  return token === '*' ? token : token.replace(/\*+$/, '');
}

export function parseRobotsTxt(content: string): ParsedRobots {
  const groups: RobotsGroup[] = [];
  const sitemaps: string[] = [];
  const warnings: string[] = [];

  let current: RobotsGroup | null = null;
  // Consecutive User-agent lines share one group; a rule line closes the header.
  let acceptingAgents = false;

  const lines = content.split(/\r?\n/);
  lines.forEach((raw, index) => {
    const lineNumber = index + 1;
    const withoutComment = raw.split('#')[0].trim();
    if (!withoutComment) return;

    const separator = withoutComment.indexOf(':');
    if (separator === -1) {
      warnings.push(`Line ${lineNumber}: no colon, so this is not a directive.`);
      return;
    }

    const field = withoutComment.slice(0, separator).trim().toLowerCase();
    const value = withoutComment.slice(separator + 1).trim();

    switch (field) {
      case 'user-agent': {
        if (!current || !acceptingAgents) {
          current = { userAgents: [], rules: [] };
          groups.push(current);
          acceptingAgents = true;
        }
        current.userAgents.push(agentToken(value));
        return;
      }
      case 'allow':
      case 'disallow': {
        if (!current) {
          warnings.push(
            `Line ${lineNumber}: "${field}" appears before any User-agent line, so it applies to nobody and is ignored.`
          );
          return;
        }
        acceptingAgents = false;
        // An empty Disallow is the documented way to allow everything.
        if (field === 'disallow' && value === '') return;
        current.rules.push({ type: field, path: value });
        return;
      }
      case 'sitemap': {
        if (value) sitemaps.push(value);
        return;
      }
      case 'crawl-delay':
      case 'host':
      case 'clean-param':
        // Understood but not relevant to whether a URL is crawlable.
        return;
      default:
        warnings.push(`Line ${lineNumber}: unknown directive "${field}".`);
    }
  });

  return { groups, sitemaps, warnings };
}

const compiled = new Map<string, RegExp>();

/** Escapes a robots path pattern into a regular expression, compiled once per pattern. */
function patternToRegExp(pattern: string): RegExp {
  const cached = compiled.get(pattern);
  if (cached) return cached;
  const regExp = buildPattern(pattern);
  if (compiled.size > 5000) compiled.clear();
  compiled.set(pattern, regExp);
  return regExp;
}

function buildPattern(pattern: string): RegExp {
  let source = '';
  for (let i = 0; i < pattern.length; i++) {
    const char = pattern[i];
    if (char === '*') {
      source += '.*';
    } else if (char === '$' && i === pattern.length - 1) {
      source += '$';
    } else {
      source += char.replace(/[.+?^${}()|[\]\\]/g, '\\$&');
    }
  }
  return new RegExp('^' + source);
}

/** Length of the pattern, which is how robots.txt measures specificity. */
function specificity(pattern: string): number {
  return pattern.length;
}

export function selectGroup(robots: ParsedRobots, userAgent: string): RobotsGroup | null {
  const target = agentToken(userAgent);
  let bestToken: string | null = null;
  let bestLength = -1;

  for (const group of robots.groups) {
    for (const agent of group.userAgents) {
      // An exact name, or a crawler family name ("googlebot" for
      // "googlebot-image"). Substring matching would let a group for "bot"
      // capture every crawler. The wildcard is the fallback, never a winner.
      const matches = agent === '*' || agent === target || target.startsWith(`${agent}-`);
      if (!matches) continue;
      const length = agent === '*' ? 0 : agent.length;
      if (length > bestLength) {
        bestLength = length;
        bestToken = agent;
      }
    }
  }

  if (bestToken === null) return null;

  // Every group naming the winning token applies, merged into one.
  const token = bestToken;
  const matching = robots.groups.filter((group) => group.userAgents.includes(token));
  if (matching.length === 1) return matching[0];
  return { userAgents: [token], rules: matching.flatMap((group) => group.rules) };
}

export interface PathVerdict {
  allowed: boolean;
  /** The rule that decided it, absent when nothing matched. */
  rule?: RobotsRule;
}

export function isPathAllowed(group: RobotsGroup | null, pathWithQuery: string): PathVerdict {
  if (!group) return { allowed: true };

  let winner: RobotsRule | undefined;
  let winnerScore = -1;

  for (const rule of group.rules) {
    if (!patternToRegExp(rule.path).test(pathWithQuery)) continue;
    const score = specificity(rule.path);

    if (score > winnerScore) {
      winnerScore = score;
      winner = rule;
    } else if (score === winnerScore && rule.type === 'allow') {
      // Equal specificity is a tie that Allow wins.
      winner = rule;
    }
  }

  if (!winner) return { allowed: true };
  return { allowed: winner.type === 'allow', rule: winner };
}

export interface BlockedUrl {
  loc: string;
  rule: RobotsRule;
}

export interface RobotsCheckResult {
  userAgent: string;
  checkedUrls: number;
  blocked: BlockedUrl[];
  /** The first 50 URLs whose host differs from the robots.txt host. */
  otherHost: string[];
  /** How many URLs are on another host in total, so its rules do not apply to them. */
  otherHostCount: number;
  /** Sitemap URLs declared in robots.txt. */
  declaredSitemaps: string[];
  warnings: string[];
  groupFound: boolean;
}

/**
 * Cross-checks a sitemap against a robots.txt.
 *
 * `robotsUrl` is used only to work out which host the rules govern. robots.txt
 * applies per host, so rules from example.com say nothing about cdn.example.com,
 * and counting those URLs as blocked would be wrong.
 */
export function checkSitemapAgainstRobots(
  entries: SitemapEntry[],
  robotsContent: string,
  options: { userAgent?: string; robotsUrl?: string } = {}
): RobotsCheckResult {
  const userAgent = options.userAgent || 'Googlebot';
  const robots = parseRobotsTxt(robotsContent);
  const group = selectGroup(robots, userAgent);

  let robotsHost: string | null = null;
  if (options.robotsUrl) {
    try {
      robotsHost = new URL(options.robotsUrl).hostname.toLowerCase();
    } catch {
      robotsHost = null;
    }
  }

  const blocked: BlockedUrl[] = [];
  const otherHost: string[] = [];
  let otherHostCount = 0;
  let checkedUrls = 0;

  for (const entry of entries) {
    let url: URL;
    try {
      url = new URL(entry.loc);
    } catch {
      continue;
    }

    if (robotsHost && url.hostname.toLowerCase() !== robotsHost) {
      otherHostCount++;
      if (otherHost.length < 50) otherHost.push(entry.loc);
      continue;
    }

    checkedUrls++;
    const verdict = isPathAllowed(group, url.pathname + url.search);
    if (!verdict.allowed && verdict.rule) {
      blocked.push({ loc: entry.loc, rule: verdict.rule });
    }
  }

  return {
    userAgent,
    checkedUrls,
    blocked,
    otherHost,
    otherHostCount,
    declaredSitemaps: robots.sitemaps,
    warnings: robots.warnings,
    groupFound: group !== null,
  };
}
