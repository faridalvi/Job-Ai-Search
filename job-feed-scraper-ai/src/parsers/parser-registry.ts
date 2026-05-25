import type { BaseParser } from './base-parser';
import { GenericParser } from './generic-parser';
import { IndeedParser } from './indeed-parser';
import { LinkedInParser } from './linkedin-parser';

/**
 * Parser registry — the multi-site architecture's entry point.
 *
 * Order matters: specific site parsers are checked first; the GenericParser is
 * the always-true fallback so unknown career pages still get scraped.
 *
 * To support a new site, implement a BaseParser subclass and add it here. No
 * other file needs to change.
 */
const siteParsers: BaseParser[] = [new LinkedInParser(), new IndeedParser()];

const generic = new GenericParser();

export function resolveParser(url: string): BaseParser {
  return siteParsers.find((p) => p.matches(url)) ?? generic;
}

export function getGenericParser(): GenericParser {
  return generic;
}

export function isGeneric(parser: BaseParser): parser is GenericParser {
  return parser.site === 'generic';
}
