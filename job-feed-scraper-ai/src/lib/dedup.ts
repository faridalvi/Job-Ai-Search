import type { Job } from '@/types';
import { canonicalizeJobUrl } from './url-utils';

/**
 * Deduplication.
 *
 * A job's identity is resolved in priority order:
 *   1. canonical apply URL (most reliable)
 *   2. an explicit site job id embedded in the URL (e.g. LinkedIn currentJobId)
 *   3. a stable hash of `title|company|location`
 *
 * The resulting id is stored on the Job and used as the storage map key, so the
 * same posting scraped twice (across scrolls, pages or re-runs) collapses to one.
 */

/** Tiny, dependency-free 32-bit string hash (FNV-1a), hex encoded. */
export function hashString(input: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

/** Pull a site-specific job id out of common URL shapes. */
export function extractJobIdFromUrl(url: string | null): string | null {
  if (!url) return null;
  // LinkedIn feed "hiring" posts: a permalink/urn like urn:li:activity:1234567890
  const activity = url.match(/urn:li:activity:(\d+)/);
  if (activity) return `li_act_${activity[1]}`;
  try {
    const u = new URL(url);
    // LinkedIn: /jobs/view/123456789 or ?currentJobId=123456789
    const liView = u.pathname.match(/\/jobs\/view\/(\d+)/);
    if (liView) return `li_${liView[1]}`;
    const liParam = u.searchParams.get('currentJobId');
    if (liParam) return `li_${liParam}`;
    // Indeed: ?jk=abcdef
    const jk = u.searchParams.get('jk');
    if (jk) return `indeed_${jk}`;
    // Glassdoor: jobListingId=123
    const gd = u.searchParams.get('jobListingId');
    if (gd) return `gd_${gd}`;
  } catch {
    /* ignore */
  }
  return null;
}

/** Compute the canonical dedup id for a (partial) job. */
export function computeJobId(job: Pick<Job, 'applyUrl' | 'title' | 'company' | 'location'>): string {
  const canonical = canonicalizeJobUrl(job.applyUrl);
  const fromUrl = extractJobIdFromUrl(canonical);
  if (fromUrl) return fromUrl;
  if (canonical) return `url_${hashString(canonical)}`;
  const composite = `${job.title}|${job.company}|${job.location ?? ''}`.toLowerCase();
  return `hash_${hashString(composite)}`;
}

/** Merge a new batch into an existing id->Job map, keeping richer records. */
export function mergeJobs(existing: Record<string, Job>, incoming: Job[]): {
  merged: Record<string, Job>;
  added: Job[];
} {
  const merged = { ...existing };
  const added: Job[] = [];
  for (const job of incoming) {
    const prev = merged[job.id];
    if (!prev) {
      merged[job.id] = job;
      added.push(job);
      continue;
    }
    // Already known — keep the longer description / preserve favorite + AI data.
    merged[job.id] = {
      ...prev,
      ...job,
      description: job.description.length > prev.description.length ? job.description : prev.description,
      favorite: prev.favorite || job.favorite,
      ai: prev.ai ?? job.ai,
    };
  }
  return { merged, added };
}
