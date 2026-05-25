import type { Job, SiteKind } from '@/types';
import { cleanText } from '@/lib/sanitize';
import { absoluteUrl } from '@/lib/url-utils';
import { computeJobId } from '@/lib/dedup';
import { extractSkills } from '@/lib/ai';
import { BaseParser } from './base-parser';

/**
 * Generic parser for "any public jobs listing page" and company career pages.
 *
 * Two strategies, tried in order:
 *  1. Structured data — schema.org `JobPosting` JSON-LD blocks. This is the
 *     most reliable source and many ATS/career pages emit it.
 *  2. DOM heuristics — find repeating containers / job-looking links by class
 *     and href patterns, then extract title/company/location from nearby text.
 *
 * Designed to degrade gracefully: if structured data is absent we fall back to
 * heuristics; if those fail too we return nothing rather than garbage.
 */
export class GenericParser extends BaseParser {
  readonly site: SiteKind = 'generic';

  // The generic parser overrides getJobCards/parseCard, but the base still
  // wants these declared.
  protected cardSelectors = [
    '[class*="job-card"]',
    '[class*="job-listing"]',
    '[class*="jobListing"]',
    '[class*="vacancy"]',
    '[class*="position"]',
    'li[class*="job"]',
    'article[class*="job"]',
    'div[class*="opening"]',
  ];

  protected fieldSelectors = {
    title: ['h2 a', 'h3 a', 'h2', 'h3', 'a[class*="title"]', '[class*="job-title"]', '[class*="title"]'],
    company: ['[class*="company"]', '[class*="employer"]', '[itemprop="hiringOrganization"]'],
    location: ['[class*="location"]', '[itemprop="jobLocation"]', '[class*="city"]'],
    link: ['a[href*="job"]', 'a[href*="career"]', 'a[href*="position"]', 'a[href*="vacancy"]', 'h2 a', 'h3 a', 'a'],
    salary: ['[class*="salary"]', '[class*="compensation"]', '[itemprop="baseSalary"]'],
    postedAt: ['time', '[class*="date"]', '[class*="posted"]'],
  };

  matches(): boolean {
    return true; // catch-all
  }

  /** Public entry — collect jobs via structured data first, then heuristics. */
  collect(pageUrl: string, keywords: string[]): Job[] {
    const structured = this.fromJsonLd(pageUrl, keywords);
    if (structured.length) return structured;
    return this.fromHeuristics(pageUrl, keywords);
  }

  /* ------------------------- strategy 1: JSON-LD ------------------------- */

  private fromJsonLd(pageUrl: string, keywords: string[]): Job[] {
    const out: Job[] = [];
    const scripts = document.querySelectorAll('script[type="application/ld+json"]');
    scripts.forEach((s) => {
      let data: unknown;
      try {
        data = JSON.parse(s.textContent ?? '');
      } catch {
        return;
      }
      for (const node of flatten(data)) {
        if (!isJobPosting(node)) continue;
        const job = this.jobFromPosting(node, pageUrl, keywords);
        if (job) out.push(job);
      }
    });
    return out;
  }

  private jobFromPosting(p: JobPostingLd, pageUrl: string, keywords: string[]): Job | null {
    const title = cleanText(p.title);
    if (!title) return null;
    const company = cleanText(typeof p.hiringOrganization === 'string' ? p.hiringOrganization : p.hiringOrganization?.name) || 'Unknown';
    const location = cleanText(readLocation(p));
    const applyUrl = absoluteUrl(p.url ?? null, pageUrl);
    const description = cleanText(stripHtml(p.description));
    const salary = readSalary(p);
    const postedAt = cleanText(p.datePosted ?? null) || null;
    const haystack = `${title} ${location} ${description}`;

    return {
      id: computeJobId({ applyUrl, title, company, location }),
      title,
      company,
      location: location || null,
      salary,
      postedAt,
      postedAtTs: postedAt ? Date.parse(postedAt) || this.parsePostedTs(postedAt) : null,
      lastDate: cleanText(p.validThrough ?? null) || null,
      employmentType: cleanText(asArray(p.employmentType).join(', ')) || null,
      experienceLevel: null,
      workMode: this.inferWorkMode(`${haystack} ${p.jobLocationType ?? ''}`),
      skills: extractSkills(haystack),
      description,
      applyUrl,
      sourceUrl: pageUrl,
      companyWebsite: absoluteUrl(typeof p.hiringOrganization === 'object' ? p.hiringOrganization?.sameAs ?? null : null, pageUrl),
      recruiter: null,
      keywordMatches: this.matchKeywords(haystack, keywords),
      scrapedAt: Date.now(),
      site: 'generic',
    };
  }

  /* ------------------------- strategy 2: heuristics ------------------------- */

  private fromHeuristics(pageUrl: string, keywords: string[]): Job[] {
    // Try declared card containers first.
    let cards = this.getJobCards();

    // If nothing matched, fall back to "links that look like jobs" and treat
    // their nearest meaningful ancestor as a card.
    if (!cards.length) {
      const links = Array.from(
        document.querySelectorAll<HTMLAnchorElement>('a[href*="job"], a[href*="career"], a[href*="position"], a[href*="vacancy"], a[href*="opening"]'),
      );
      const seen = new Set<Element>();
      cards = links
        .map((a) => a.closest('li, article, .card, [class*="job"], [class*="result"], div') ?? a)
        .filter((el) => {
          if (seen.has(el)) return false;
          seen.add(el);
          return true;
        });
    }

    const jobs: Job[] = [];
    for (const card of cards) {
      const job = this.parseCard(card, pageUrl, keywords);
      // Heuristic guard: require a plausible title length + a link.
      if (job && job.title.length >= 3 && job.applyUrl) jobs.push(job);
    }
    return jobs;
  }

  /** Override base to also pull company from page <title> as a last resort. */
  parseCard(card: Element, pageUrl: string, keywords: string[]): Job | null {
    const job = super.parseCard(card, pageUrl, keywords);
    if (job && job.company === 'Unknown') {
      const og = document.querySelector('meta[property="og:site_name"]')?.getAttribute('content');
      if (og) return { ...job, company: cleanText(og) };
    }
    return job;
  }
}

/* ----------------------------- JSON-LD helpers ----------------------------- */

interface JobPostingLd {
  '@type'?: string | string[];
  title?: string;
  description?: string;
  datePosted?: string;
  validThrough?: string;
  employmentType?: string | string[];
  jobLocationType?: string;
  url?: string;
  hiringOrganization?: string | { name?: string; sameAs?: string };
  jobLocation?: unknown;
  baseSalary?: unknown;
}

function flatten(data: unknown): JobPostingLd[] {
  if (Array.isArray(data)) return data.flatMap(flatten);
  if (data && typeof data === 'object') {
    const obj = data as Record<string, unknown>;
    if (Array.isArray(obj['@graph'])) return (obj['@graph'] as unknown[]).flatMap(flatten);
    return [obj as JobPostingLd];
  }
  return [];
}

function isJobPosting(node: JobPostingLd): boolean {
  const t = node['@type'];
  return Array.isArray(t) ? t.includes('JobPosting') : t === 'JobPosting';
}

function asArray<T>(v: T | T[] | undefined): T[] {
  if (v == null) return [];
  return Array.isArray(v) ? v : [v];
}

function stripHtml(s: string | undefined): string {
  return (s ?? '').replace(/<[^>]*>/g, ' ');
}

function readLocation(p: JobPostingLd): string {
  const loc = p.jobLocation as
    | { address?: { addressLocality?: string; addressRegion?: string; addressCountry?: string | { name?: string } } }
    | undefined;
  const addr = Array.isArray(loc) ? loc[0]?.address : loc?.address;
  if (!addr) return '';
  const country = typeof addr.addressCountry === 'object' ? addr.addressCountry?.name : addr.addressCountry;
  return [addr.addressLocality, addr.addressRegion, country].filter(Boolean).join(', ');
}

function readSalary(p: JobPostingLd): string | null {
  const bs = p.baseSalary as { value?: { minValue?: number; maxValue?: number; value?: number; unitText?: string }; currency?: string } | undefined;
  if (!bs?.value) return null;
  const { minValue, maxValue, value, unitText } = bs.value;
  const cur = bs.currency ? `${bs.currency} ` : '';
  if (minValue && maxValue) return `${cur}${minValue}–${maxValue}${unitText ? ` / ${unitText.toLowerCase()}` : ''}`;
  if (value) return `${cur}${value}${unitText ? ` / ${unitText.toLowerCase()}` : ''}`;
  return null;
}
