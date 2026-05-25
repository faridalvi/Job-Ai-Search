import type { WorkMode } from '@/types';

/**
 * Shared, DOM-free text helpers used by both the class-based parsers and the
 * inline (executeScript) extractor + background normalization. Centralized so
 * work-mode inference, date parsing and keyword matching behave identically
 * regardless of which scraping path produced the job.
 */

export function inferWorkMode(text: string): WorkMode {
  const t = text.toLowerCase();
  if (/\bhybrid\b/.test(t)) return 'hybrid';
  if (/\b(remote|work from home|wfh|fully remote)\b/.test(t)) return 'remote';
  if (/\b(on[-\s]?site|in[-\s]?office|in person)\b/.test(t)) return 'onsite';
  return 'unknown';
}

/** Parse a human "posted" label ("2 days ago", "yesterday", a date) → ms epoch. */
export function parsePostedTimestamp(label: string | null): number | null {
  if (!label) return null;
  const t = label.toLowerCase();
  const now = Date.now();
  const minute = 60_000;
  const hour = 60 * minute;
  const day = 24 * hour;

  if (/just now|moments ago|few seconds/.test(t)) return now;
  const m = t.match(/(\d+)\s*(minute|hour|day|week|month|year)s?\s*ago/);
  if (m) {
    const n = Number(m[1]);
    const factor =
      m[2] === 'minute' ? minute :
      m[2] === 'hour' ? hour :
      m[2] === 'day' ? day :
      m[2] === 'week' ? 7 * day :
      m[2] === 'month' ? 30 * day :
      365 * day;
    return now - n * factor;
  }
  // LinkedIn shorthand: "2d", "5h", "3w", "2mo", "1yr" (note: order longest-first
  // so "mo" isn't mistaken for "m"/minutes).
  const abbr = t.match(/^\s*(\d+)\s*(mo|yr|s|m|h|d|w)\b/);
  if (abbr) {
    const n = Number(abbr[1]);
    const u = abbr[2];
    const factor =
      u === 's' ? 1000 :
      u === 'm' ? minute :
      u === 'h' ? hour :
      u === 'd' ? day :
      u === 'w' ? 7 * day :
      u === 'mo' ? 30 * day :
      365 * day;
    return now - n * factor;
  }
  if (/yesterday/.test(t)) return now - day;
  if (/today/.test(t)) return now;
  const parsed = Date.parse(label);
  return Number.isNaN(parsed) ? null : parsed;
}

export function matchKeywords(text: string, keywords: string[]): string[] {
  const hay = text.toLowerCase();
  return keywords.map((k) => k.trim()).filter((k) => k && hay.includes(k.toLowerCase()));
}
