import type { Analytics, FilterState, Job, SortKey, WorkMode } from '@/types';
import { TAG_RULES } from '@/constants';

/**
 * Pure, side-effect-free filtering / sorting / analytics over a job list.
 * Kept pure so it can be unit-tested and reused by both the popup and exports.
 */

function withinDate(job: Job, preset: FilterState['datePreset']): boolean {
  if (preset === 'any') return true;
  const ts = job.postedAtTs ?? job.scrapedAt;
  const now = Date.now();
  const day = 24 * 60 * 60 * 1000;
  switch (preset) {
    case 'today': {
      const start = new Date();
      start.setHours(0, 0, 0, 0);
      return ts >= start.getTime();
    }
    case '24h':
      return now - ts <= day;
    case '7d':
      return now - ts <= 7 * day;
    case '30d':
      return now - ts <= 30 * day;
    default:
      return true;
  }
}

/** A single normalized haystack per job for keyword matching. */
function haystack(job: Job): string {
  return [job.title, job.company, job.location, job.skills.join(' '), job.description, job.employmentType]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
}

function parseSalary(salary: string | null): number {
  if (!salary) return 0;
  // Grab the largest number in the string; handle k/lakh shorthand.
  const matches = salary.replace(/,/g, '').match(/\d+(\.\d+)?/g);
  if (!matches) return 0;
  let max = Math.max(...matches.map(Number));
  if (/k\b/i.test(salary)) max *= 1000;
  return max;
}

export function applyFilters(jobs: Job[], f: FilterState): Job[] {
  const q = f.query.trim().toLowerCase();
  const inc = f.includeKeywords.map((k) => k.toLowerCase()).filter(Boolean);
  const exc = f.excludeKeywords.map((k) => k.toLowerCase()).filter(Boolean);

  const filtered = jobs.filter((job) => {
    const hay = haystack(job);

    if (q && !hay.includes(q)) return false;

    if (inc.length) {
      const test = f.includeMode === 'all'
        ? inc.every((k) => hay.includes(k))
        : inc.some((k) => hay.includes(k));
      if (!test) return false;
    }

    if (exc.length && exc.some((k) => hay.includes(k))) return false;
    if (f.remoteOnly && job.workMode !== 'remote') return false;
    if (f.favoritesOnly && !job.favorite) return false;
    if (!withinDate(job, f.datePreset)) return false;

    return true;
  });

  return sortJobs(filtered, f.sort, [...inc, ...(q ? [q] : [])]);
}

export function sortJobs(jobs: Job[], sort: SortKey, relevanceTerms: string[] = []): Job[] {
  const copy = [...jobs];
  switch (sort) {
    case 'newest':
      return copy.sort((a, b) => (b.postedAtTs ?? b.scrapedAt) - (a.postedAtTs ?? a.scrapedAt));
    case 'oldest':
      return copy.sort((a, b) => (a.postedAtTs ?? a.scrapedAt) - (b.postedAtTs ?? b.scrapedAt));
    case 'company':
      return copy.sort((a, b) => a.company.localeCompare(b.company));
    case 'salary':
      return copy.sort((a, b) => parseSalary(b.salary) - parseSalary(a.salary));
    case 'relevance':
      return copy.sort((a, b) => relevanceScore(b, relevanceTerms) - relevanceScore(a, relevanceTerms));
    default:
      return copy;
  }
}

/** Relevance = AI match score if present, else keyword hit count. */
export function relevanceScore(job: Job, terms: string[]): number {
  if (job.ai?.matchScore != null) return job.ai.matchScore;
  if (!terms.length) return job.keywordMatches.length;
  const hay = haystack(job);
  return terms.reduce((acc, t) => acc + (hay.includes(t) ? 1 : 0), 0);
}

/** Derive the analytics dashboard snapshot. */
export function computeAnalytics(jobs: Job[]): Analytics {
  const bySite: Record<string, number> = {};
  const byWorkMode: Record<WorkMode, number> = { remote: 0, onsite: 0, hybrid: 0, unknown: 0 };
  const byTag: Analytics['byTag'] = {};
  const companyCount: Record<string, number> = {};
  const skillCount: Record<string, number> = {};
  const now = Date.now();
  const day = 24 * 60 * 60 * 1000;
  let last24h = 0;
  let last7d = 0;

  for (const job of jobs) {
    bySite[job.site] = (bySite[job.site] ?? 0) + 1;
    byWorkMode[job.workMode] += 1;
    if (job.company) companyCount[job.company] = (companyCount[job.company] ?? 0) + 1;
    for (const s of job.skills) skillCount[s] = (skillCount[s] ?? 0) + 1;
    for (const tag of job.ai?.tags ?? []) byTag[tag] = (byTag[tag] ?? 0) + 1;
    const ts = job.postedAtTs ?? job.scrapedAt;
    if (now - ts <= day) last24h++;
    if (now - ts <= 7 * day) last7d++;
  }

  const top = (rec: Record<string, number>, key: string) =>
    Object.entries(rec)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([k, count]) => ({ [key]: k, count })) as never;

  return {
    total: jobs.length,
    bySite,
    byWorkMode,
    byTag,
    topCompanies: top(companyCount, 'company'),
    topSkills: top(skillCount, 'skill'),
    last24h,
    last7d,
  };
}

/** Heuristic role tags from free text — shared default when no LLM is configured. */
export function inferTags(text: string): string[] {
  const hay = text.toLowerCase();
  const tags: string[] = [];
  for (const [tag, words] of Object.entries(TAG_RULES)) {
    if (words.some((w) => hay.includes(w))) tags.push(tag);
  }
  return tags.length ? tags : ['other'];
}
