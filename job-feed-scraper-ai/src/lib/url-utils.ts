import type { SiteKind } from '@/types';

/**
 * URL validation + classification helpers.
 *
 * SECURITY: every user-supplied URL flows through `validateUrl` before we open
 * a tab or request a host permission for it. We only ever allow http/https and
 * reject javascript:, data:, file:, chrome: etc. to avoid injection vectors.
 */

const ALLOWED_PROTOCOLS = new Set(['http:', 'https:']);

export interface UrlValidation {
  ok: boolean;
  url?: URL;
  reason?: string;
}

export function validateUrl(raw: string): UrlValidation {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return { ok: false, reason: 'URL is empty.' };

  let url: URL;
  try {
    // Default to https:// if the user omitted the scheme.
    url = new URL(/^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`);
  } catch {
    return { ok: false, reason: 'Not a valid URL.' };
  }

  if (!ALLOWED_PROTOCOLS.has(url.protocol)) {
    return { ok: false, reason: `Unsupported protocol "${url.protocol}". Only http/https are allowed.` };
  }
  if (!url.hostname || url.hostname === 'localhost') {
    return { ok: false, reason: 'A public hostname is required.' };
  }
  return { ok: true, url };
}

/** Classify a URL to pick the right parser. */
export function detectSite(rawUrl: string): SiteKind {
  let host = '';
  try {
    host = new URL(rawUrl).hostname.toLowerCase();
  } catch {
    return 'generic';
  }
  if (host.includes('linkedin.')) return 'linkedin';
  if (host.includes('indeed.')) return 'indeed';
  if (host.includes('glassdoor.')) return 'glassdoor';
  return 'generic';
}

/** Build an origin match pattern (`https://host/*`) for chrome.permissions. */
export function originPattern(rawUrl: string): string | null {
  try {
    const u = new URL(rawUrl);
    return `${u.protocol}//${u.hostname}/*`;
  } catch {
    return null;
  }
}

/** Resolve a possibly-relative href against a base page URL. */
export function absoluteUrl(href: string | null | undefined, base: string): string | null {
  if (!href) return null;
  try {
    return new URL(href, base).toString();
  } catch {
    return null;
  }
}

/** Strip tracking params + fragments so the same job at different URLs dedups. */
export function canonicalizeJobUrl(raw: string | null): string | null {
  if (!raw) return null;
  try {
    const u = new URL(raw);
    u.hash = '';
    const junk = ['trk', 'trackingId', 'refId', 'utm_source', 'utm_medium', 'utm_campaign', 'position', 'pageNum'];
    junk.forEach((p) => u.searchParams.delete(p));
    return u.toString();
  } catch {
    return raw;
  }
}
