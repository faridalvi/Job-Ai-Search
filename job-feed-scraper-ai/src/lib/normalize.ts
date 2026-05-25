import type { Job, RawJob, SiteKind } from '@/types';
import { cleanText } from './sanitize';
import { absoluteUrl, canonicalizeJobUrl } from './url-utils';
import { computeJobId } from './dedup';
import { extractSkills } from './ai';
import { inferWorkMode, matchKeywords, parsePostedTimestamp } from './text';

/**
 * Turn a loosely-typed RawJob (from the inline extractor) into a canonical Job.
 * Keeps all normalization — id, skills, timestamps, work mode, keyword matches —
 * in one place so inline-scraped jobs are indistinguishable from parser output.
 */
export function rawToJob(raw: RawJob, sourceUrl: string, site: SiteKind, keywords: string[]): Job | null {
  const title = cleanText(raw.title);
  if (!title) return null;

  const company = cleanText(raw.company) || 'Unknown';
  const location = cleanText(raw.location) || null;
  const applyUrl = canonicalizeJobUrl(absoluteUrl(raw.applyUrl, sourceUrl));
  const description = cleanText(raw.description);
  const haystack = `${title} ${location ?? ''} ${description}`;

  return {
    id: computeJobId({ applyUrl, title, company, location }),
    title,
    company,
    location,
    salary: cleanText(raw.salary) || null,
    postedAt: cleanText(raw.postedAt) || null,
    postedAtTs: parsePostedTimestamp(raw.postedAt),
    lastDate: cleanText(raw.lastDate) || null,
    employmentType: cleanText(raw.employmentType) || null,
    experienceLevel: null,
    workMode: inferWorkMode(haystack),
    skills: extractSkills(haystack),
    description,
    applyUrl,
    sourceUrl,
    companyWebsite: absoluteUrl(raw.companyWebsite, sourceUrl),
    recruiter: cleanText(raw.recruiter) || null,
    keywordMatches: matchKeywords(haystack, keywords),
    scrapedAt: Date.now(),
    site,
  };
}

export function rawListToJobs(raws: RawJob[], sourceUrl: string, site: SiteKind, keywords: string[]): Job[] {
  return raws.map((r) => rawToJob(r, sourceUrl, site, keywords)).filter((j): j is Job => j !== null);
}
