import type { Job, SiteKind, WorkMode } from '@/types';
import { cleanText, elementToText } from '@/lib/sanitize';
import { absoluteUrl } from '@/lib/url-utils';
import { computeJobId } from '@/lib/dedup';
import { extractSkills } from '@/lib/ai';
import { inferWorkMode, matchKeywords, parsePostedTimestamp } from '@/lib/text';

/**
 * Abstract base for every site parser.
 *
 * Subclasses only declare *selector lists* (primary + fallbacks) and any
 * site-specific quirks. All the shared "try each selector until one works",
 * normalization, work-mode inference and Job assembly lives here so behavior is
 * consistent across sites and resilient to markup changes.
 */
export abstract class BaseParser {
  abstract readonly site: SiteKind;

  /** Selectors that match a single job card/list-item. Tried in order. */
  protected abstract cardSelectors: string[];

  /** Per-field selector fallbacks, evaluated relative to a card element. */
  protected abstract fieldSelectors: {
    title: string[];
    company: string[];
    location: string[];
    link: string[];
    salary?: string[];
    postedAt?: string[];
    description?: string[];
  };

  /** Selectors for the (optional) detail panel rendered on the same page. */
  protected detailSelectors: {
    description?: string[];
    employmentType?: string[];
    experienceLevel?: string[];
    companyWebsite?: string[];
    recruiter?: string[];
    lastDate?: string[];
  } = {};

  /* ----------------------------- shared helpers ----------------------------- */

  /** First non-empty text content across a selector list. */
  protected pickText(root: ParentNode, selectors: string[] | undefined): string | null {
    if (!selectors) return null;
    for (const sel of selectors) {
      const el = root.querySelector(sel);
      const txt = cleanText(el?.textContent);
      if (txt) return txt;
    }
    return null;
  }

  /** First matching attribute value across a selector list. */
  protected pickAttr(root: ParentNode, selectors: string[], attr: string): string | null {
    for (const sel of selectors) {
      const el = root.querySelector(sel);
      const val = el?.getAttribute(attr);
      if (val) return cleanText(val);
    }
    return null;
  }

  /** First resolvable href across the link selectors. */
  protected pickHref(root: ParentNode, selectors: string[], pageUrl: string): string | null {
    for (const sel of selectors) {
      const el = root.querySelector(sel) as HTMLAnchorElement | null;
      const href = el?.getAttribute('href');
      const abs = absoluteUrl(href, pageUrl);
      if (abs) return abs;
    }
    return null;
  }

  /** Infer remote/onsite/hybrid from arbitrary text (shared impl). */
  protected inferWorkMode(text: string): WorkMode {
    return inferWorkMode(text);
  }

  /** Parse a human "posted" label into an absolute timestamp (shared impl). */
  protected parsePostedTs(label: string | null): number | null {
    return parsePostedTimestamp(label);
  }

  /* ----------------------------- public API ----------------------------- */

  /** Whether this parser handles the given URL. Overridable; default = false. */
  matches(_url: string): boolean {
    return false;
  }

  /** Locate all job cards currently in the DOM. */
  getJobCards(): Element[] {
    for (const sel of this.cardSelectors) {
      const nodes = document.querySelectorAll(sel);
      if (nodes.length) return Array.from(nodes);
    }
    return [];
  }

  /**
   * Parse a single card into a Job. Returns null if it lacks the minimum
   * viable fields (a title). Subclasses can override for site quirks but most
   * rely entirely on this default implementation + their selector lists.
   */
  parseCard(card: Element, pageUrl: string, keywords: string[]): Job | null {
    const title = this.pickText(card, this.fieldSelectors.title);
    if (!title) return null;

    const company = this.pickText(card, this.fieldSelectors.company) ?? 'Unknown';
    const location = this.pickText(card, this.fieldSelectors.location);
    const applyUrl = this.pickHref(card, this.fieldSelectors.link, pageUrl);
    const salary = this.pickText(card, this.fieldSelectors.salary ?? []);
    const postedAt = this.pickText(card, this.fieldSelectors.postedAt ?? []);
    const cardText = elementToText(card);
    const description = this.pickText(card, this.fieldSelectors.description ?? []) ?? cardText;

    const haystack = `${title} ${location ?? ''} ${cardText}`;
    const workMode = this.inferWorkMode(haystack);
    const skills = extractSkills(haystack);

    const id = computeJobId({ applyUrl, title, company, location });

    const job: Job = {
      id,
      title,
      company,
      location,
      salary,
      postedAt,
      postedAtTs: this.parsePostedTs(postedAt),
      lastDate: null,
      employmentType: null,
      experienceLevel: null,
      workMode,
      skills,
      description,
      applyUrl,
      sourceUrl: pageUrl,
      companyWebsite: null,
      recruiter: null,
      keywordMatches: this.matchKeywords(haystack, keywords),
      scrapedAt: Date.now(),
      site: this.site,
    };

    return this.enhanceFromDetail(card, job);
  }

  /** Hook: enrich a job from a detail panel if the site renders one inline. */
  protected enhanceFromDetail(_card: Element, job: Job): Job {
    return job;
  }

  protected matchKeywords(text: string, keywords: string[]): string[] {
    return matchKeywords(text, keywords);
  }
}
