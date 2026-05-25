import type { Job, SiteKind } from '@/types';
import { cleanText, elementToText } from '@/lib/sanitize';
import { absoluteUrl } from '@/lib/url-utils';
import { computeJobId, hashString } from '@/lib/dedup';
import { extractSkills } from '@/lib/ai';
import { BaseParser } from './base-parser';

/**
 * Signals that a LinkedIn home-feed post is a hiring/recruiting post (as opposed
 * to an ordinary update). Used to filter `/feed/` so we only surface jobs.
 */
function isHiringPost(text: string): boolean {
  const t = text.toLowerCase();
  // Biased toward recall — better to over-include than to miss a real role.
  // (`\bhiring\b` already covers "who is hiring", "is/are hiring", "now hiring",
  // "#hiring", "we're hiring", etc.)
  return (
    /\bhiring\b/.test(t) ||
    /#hiring\b/.test(t) ||
    /\brecruit(ing|ment)?\b/.test(t) ||
    /\bvacanc(y|ies)\b/.test(t) ||
    /\bopening(s)?\b/.test(t) ||
    /\b(open|new)\s+(role|position|vacanc)/.test(t) ||
    /\b(role|position|job)s?\s+(open|available|opening)/.test(t) ||
    /\bjoin (our|my|the) team\b/.test(t) ||
    /\bwe are looking for\b/.test(t) ||
    /\bwe['’]?re looking for\b/.test(t) ||
    /\blooking to hire\b/.test(t) ||
    /\b(immediate|urgent)\s+(hiring|requirement|opening)/.test(t) ||
    /\bapply (now|here|via|through|at)\b/.test(t) ||
    /\bsend (your|me your|us your) (cv|resume|profile)\b/.test(t) ||
    /\b(dm|inbox|message) (me|us)\b.*\b(cv|resume|role|position|interested)\b/.test(t) ||
    /\bwe are recruiting\b/.test(t) ||
    /\b(job|career) (alert|opportunit)/.test(t)
  );
}

/** Best-effort single-role extraction from free-form hiring post text. */
function extractRole(text: string): string | null {
  const patterns = [
    /hiring(?:\s+(?:a|an|for|now))?\s*:?\s*([A-Z][A-Za-z0-9 +/&.-]{2,60})/,
    /looking for(?:\s+(?:a|an))?\s+([A-Z][A-Za-z0-9 +/&.-]{2,60})/,
    /open(?:ing)?\s+(?:role|position)s?\s*(?:for|:)?\s*([A-Z][A-Za-z0-9 +/&.-]{2,60})/,
    /\bfor\s+(?:a|an)\s+([A-Z][A-Za-z0-9 +/&.-]{2,60})\s+(?:role|position)/,
  ];
  for (const re of patterns) {
    const m = text.match(re);
    if (m) {
      // Trim trailing connector words / sentence tails for a cleaner title.
      const r = m[1].replace(/\b(at|to|who|with|in|for|and|join|apply)\b.*$/i, '').trim();
      if (r.length >= 2) return r;
    }
  }
  return null;
}

/**
 * Extract the LIST of roles being hired. Many hiring posts introduce a section
 * ("…for the following roles:") then bullet the positions. We read items after
 * that header until the list clearly ends (blank line, or a non-role line like
 * "Eligibility/Location/Apply"). Falls back to a single role phrase.
 */
function extractRoles(text: string): string[] {
  const header = text.match(
    /\b(?:following roles|open roles|open positions|roles|positions|openings|vacancies|hiring for|we are hiring for)\b\s*:?/i,
  );
  if (header && header.index != null) {
    const after = text.slice(header.index + header[0].length, header.index + header[0].length + 500);
    const roles: string[] = [];
    for (const rawLine of after.split('\n')) {
      const line = rawLine.trim();
      if (!line) {
        if (roles.length) break; // blank line after items ⇒ list ended
        continue;
      }
      // A non-role line (next section) ⇒ stop.
      if (/\b(eligibility|location|apply|salary|experience|email|contact|send|deadline|requirements?|benefits?|note)\b/i.test(line)) {
        break;
      }
      const cleaned = line.replace(/^[^A-Za-z0-9]+/, '').replace(/[.!]+$/, '').trim();
      const words = cleaned.split(/\s+/).length;
      if (cleaned.length >= 2 && cleaned.length <= 45 && words <= 6) {
        roles.push(cleaned);
      } else if (roles.length) {
        break; // a long sentence after the list ⇒ list ended
      }
      if (roles.length >= 8) break;
    }
    // De-dupe (case-insensitive) preserving order.
    const seen = new Set<string>();
    const unique = roles.filter((r) => {
      const k = r.toLowerCase();
      return seen.has(k) ? false : (seen.add(k), true);
    });
    if (unique.length) return unique;
  }
  const single = extractRole(text);
  return single ? [single] : [];
}

/**
 * LinkedIn parser.
 *
 * Covers both the public/guest jobs search results (`/jobs/search`) and the
 * authenticated feed list. LinkedIn ships several markup variants (guest vs.
 * member, A/B tests), so every field has multiple fallback selectors.
 *
 * IMPORTANT: this only reads markup the logged-in user already sees in their
 * browser. It performs no credential handling and no private API calls.
 */
export class LinkedInParser extends BaseParser {
  readonly site: SiteKind = 'linkedin';

  matches(url: string): boolean {
    return /(^|\.)linkedin\.com/i.test(safeHost(url));
  }

  protected cardSelectors = [
    'div.job-card-container',
    'li.jobs-search-results__list-item',
    'li.scaffold-layout__list-item',
    'div.base-card.job-search-card',
    'li.jobs-search-results-list__list-item',
    'div[data-job-id]',
  ];

  protected fieldSelectors = {
    title: [
      'a.job-card-list__title',
      '.job-card-list__title',
      'h3.base-search-card__title',
      'a.job-card-container__link',
      '[class*="job-card-list__title"]',
    ],
    company: [
      '.job-card-container__primary-description',
      '.artdeco-entity-lockup__subtitle',
      'h4.base-search-card__subtitle',
      'a.job-card-container__company-name',
      '[class*="company-name"]',
    ],
    location: [
      '.job-card-container__metadata-item',
      '.job-search-card__location',
      'li.job-card-container__metadata-item',
      '[class*="metadata-item"]',
    ],
    link: [
      'a.job-card-list__title',
      'a.job-card-container__link',
      'a.base-card__full-link',
      'a[href*="/jobs/view/"]',
      'a[href*="currentJobId"]',
    ],
    salary: ['.job-card-container__salary-info', '.job-search-card__salary-info', '[class*="salary"]'],
    postedAt: ['time', '.job-search-card__listdate', '.job-card-container__listed-time', '[class*="listdate"]'],
    description: ['.job-card-list__description', '.base-search-card__metadata'],
  };

  protected detailSelectors = {
    description: ['.jobs-description__content', '.jobs-box__html-content', '#job-details', '.show-more-less-html__markup'],
    employmentType: ['.jobs-unified-top-card__job-insight span', '.description__job-criteria-text'],
    experienceLevel: ['.description__job-criteria-text'],
    companyWebsite: ['.jobs-company__box a[href^="http"]', 'a.org-top-card-primary-actions__action[href^="http"]'],
    recruiter: ['.jobs-poster__name', '.hirer-card__hirer-information span'],
  };

  /* ============================ HOME-FEED MODE ============================ *
   * The LinkedIn home feed (/feed/) shows free-form posts, NOT job cards. Many
   * are recruiters announcing roles ("We're hiring…"). When on the feed we parse
   * feed update cards and keep only the ones that look like hiring posts.
   * ----------------------------------------------------------------------- */

  /**
   * Selectors for the post body text inside a feed card. The first two target
   * LinkedIn's NEW React feed (semantic, stable hooks); the rest are the older
   * feed's class-based containers.
   */
  private feedTextSelectors = [
    '[data-testid="expandable-text-box"]',
    '[componentkey^="feed-commentary"]',
    '.update-components-text',
    '.feed-shared-inline-show-more-text',
    '.update-components-update-v2__commentary',
    '.feed-shared-update-v2__description',
  ];

  private isFeedPage(url: string): boolean {
    try {
      const p = new URL(url).pathname;
      return p === '/' || p === '/feed' || p.startsWith('/feed/');
    } catch {
      return /\/feed\/?($|\?)/.test(url);
    }
  }

  /** Locate job cards (jobs pages) OR hiring feed posts (home feed). */
  getJobCards(): Element[] {
    if (this.isFeedPage(location.href)) return this.collectFeedCards();
    return super.getJobCards();
  }

  /** Matches any LinkedIn post-type URN (activity / ugcPost / share / comment). */
  private static URN_RE = /urn:li:(activity|ugcPost|share|aggregate):\d+/;

  /**
   * Find feed post containers resiliently. LinkedIn renames classes constantly,
   * so we don't trust class names. Strategies, first that yields nodes wins:
   *   1. STRUCTURAL — any element whose data-urn/data-id is a post URN. This is
   *      the most change-resistant signal that an element is a feed post.
   *   2. Known container classes (best-effort).
   *   3. LAST RESORT — scan the feed for any block whose text reads like a
   *      hiring post. Guarantees we surface hiring posts even if 1 & 2 miss.
   * Outermost match per post is kept (nested duplicates collapse).
   */
  private collectFeedCards(): Element[] {
    // 1. NEW React feed: anchor on the post-text node (semantic, stable hooks)
    //    and climb to the post root. This is the primary path for current
    //    LinkedIn, where class names are hashed and there is no activity URN.
    const textNodes = Array.from(
      document.querySelectorAll('[componentkey^="feed-commentary"], [data-testid="expandable-text-box"]'),
    );
    if (textNodes.length) {
      const roots = textNodes.map((n) => this.postRootFrom(n)).filter((x): x is Element => x !== null);
      if (roots.length) return this.outermost(roots);
    }

    // 2. OLD feed: structural by URN.
    const urnNodes: Element[] = [];
    document.querySelectorAll('[data-urn], [data-id], [data-activity-urn]').forEach((el) => {
      const v = el.getAttribute('data-urn') || el.getAttribute('data-id') || el.getAttribute('data-activity-urn') || '';
      if (LinkedInParser.URN_RE.test(v)) urnNodes.push(el);
    });
    if (urnNodes.length) return this.outermost(urnNodes);

    // 3. Known container classes (best-effort).
    const classNodes: Element[] = [];
    [
      'div.feed-shared-update-v2',
      'div.occludable-update',
      'div.update-components-update-v2',
      'div.fie-impression-container',
      'main [role="article"]',
      'article',
    ].forEach((sel) => {
      try {
        document.querySelectorAll(sel).forEach((n) => classNodes.push(n));
      } catch {
        /* ignore */
      }
    });
    if (classNodes.length) return this.outermost(classNodes);

    // 4. Last resort: text scan.
    return this.outermost(this.textScanCandidates());
  }

  /**
   * From a post-text node, climb to the post root — the ancestor whose DIRECT
   * child is the post's `<h2>` heading (e.g. "Feed post"/"Promoted"), which is
   * LinkedIn's per-update boundary marker in the new feed. Falls back to a few
   * levels up if no such heading is found.
   */
  private postRootFrom(node: Element): Element | null {
    let el: Element | null = node;
    for (let i = 0; i < 15 && el; i++) {
      const parent: Element | null = el.parentElement;
      if (!parent) break;
      if (parent.querySelector(':scope > h2')) return parent;
      el = parent;
    }
    return node.parentElement?.parentElement ?? node.parentElement ?? node;
  }

  /** Keep only the outermost elements (drop any node contained by another). */
  private outermost(nodes: Element[]): Element[] {
    const unique = Array.from(new Set(nodes));
    return unique.filter((el) => !unique.some((other) => other !== el && other.contains(el)));
  }

  /**
   * Brute-force fallback: walk the feed region and collect post-sized blocks
   * whose text reads like a hiring post. Bounded (60–4000 chars) so we never
   * pick up the whole page, and only blocks that actually have children.
   */
  private textScanCandidates(): Element[] {
    const root = document.querySelector('main') ?? document.body;
    const out: Element[] = [];
    root.querySelectorAll('div, article, section, li').forEach((el) => {
      if (el.children.length === 0) return;
      const txt = el.textContent ?? '';
      if (txt.length >= 60 && txt.length <= 4000 && isHiringPost(txt)) out.push(el);
    });
    return out;
  }

  /** Route to feed-post parsing on the home feed, else normal job-card parsing. */
  parseCard(card: Element, pageUrl: string, keywords: string[]): Job | null {
    if (this.isFeedPage(pageUrl)) return this.parseFeedPost(card, pageUrl, keywords);
    return super.parseCard(card, pageUrl, keywords);
  }

  /** Parse a single home-feed update into a Job — only if it's a hiring post. */
  private parseFeedPost(card: Element, pageUrl: string, keywords: string[]): Job | null {
    // Test the hiring filter against the WHOLE post text (max recall) so a real
    // hiring post can't be dropped just because body extraction missed it.
    const fullText = elementToText(card);
    if (!fullText || fullText.length < 20 || !isHiringPost(fullText)) return null;

    // Cleaner body (the commentary text) for the description.
    const body = this.extractPostBody(card) || fullText;

    const author = this.extractAuthor(card);
    const headline = this.pickText(card, ['.update-components-actor__description']);
    const postedAt = this.guessPostedAt(card);

    // Shareable LinkedIn permalink for the post (the "copy link to post" URL).
    const urn = this.extractActivityUrn(card);
    const postUrl = urn ? `https://www.linkedin.com/feed/update/${urn}/` : null;

    // Where to apply: explicit email/external link (incl. plain-text emails),
    // else the post permalink.
    const applyUrl = this.extractApplyLink(card, body) ?? postUrl ?? pageUrl;

    const roles = extractRoles(body);
    const title = roles.length
      ? `Hiring: ${roles.slice(0, 4).join(', ')}${roles.length > 4 ? ` +${roles.length - 4} more` : ''}`
      : `Hiring post — ${author}`;
    const location = this.guessLocation(body);

    // Tag matches against EVERYTHING the user might search for: the roles in the
    // title, the company/author, the location, the post body and the headline.
    const matchText = `${title} ${author} ${location ?? ''} ${headline ?? ''} ${body}`;

    const id = this.feedPostId(card, urn, body, author);

    return {
      id,
      title,
      company: author,
      location,
      salary: null,
      postedAt: postedAt ?? null,
      postedAtTs: this.parsePostedTs(postedAt),
      lastDate: null,
      employmentType: null,
      experienceLevel: null,
      workMode: this.inferWorkMode(matchText),
      skills: extractSkills(`${roles.join(' ')} ${body}`),
      description: body,
      applyUrl,
      sourceUrl: pageUrl,
      postUrl,
      companyWebsite: null,
      recruiter: author,
      keywordMatches: this.matchKeywords(matchText, keywords),
      scrapedAt: Date.now(),
      site: this.site,
    };
  }

  private firstMatch(root: ParentNode, selectors: string[]): Element | null {
    for (const sel of selectors) {
      const el = root.querySelector(sel);
      if (el) return el;
    }
    return null;
  }

  /**
   * Extract the post's body text robustly:
   *   1. Try known commentary containers; if they give enough text, use it.
   *   2. Otherwise clone the card, strip the actor header / social action bar /
   *      comments / buttons, and read whatever text remains. This survives class
   *      renames because it keeps "everything that isn't obvious chrome" rather
   *      than depending on the exact commentary class existing.
   */
  private extractPostBody(card: Element): string {
    const specific = elementToText(this.firstMatch(card, this.feedTextSelectors));
    if (specific && specific.length >= 30) return specific;

    const clone = card.cloneNode(true) as HTMLElement;
    clone
      .querySelectorAll(
        '.update-components-actor, .update-components-header, .feed-shared-actor, ' +
          '.social-details-social-counts, .feed-shared-social-action-bar, .social-actions-button, ' +
          '.comments-comment-list, .feed-shared-social-counts, .update-components-actor__meta, time',
      )
      .forEach((n) => n.remove());

    const stripped = elementToText(clone);
    return stripped.length >= (specific?.length ?? 0) ? stripped : specific || '';
  }

  /**
   * Find the post's activity URN (e.g. `urn:li:activity:7464…`) so we can build
   * the shareable permalink. On the new feed it isn't on the post element, so we
   * look in several places, cheapest first:
   *   1. data-* on the card and up to 8 ancestors (the virtualized list item
   *      that wraps the post commonly carries `data-id="urn:li:activity:…"`),
   *   2. nested elements' data-* / tracking attributes,
   *   3. a regex scan of the post's own HTML (catches URNs in hrefs, tracking
   *      JSON, aria attributes, etc.),
   *   4. any anchor pointing at /feed/update/urn:li:…
   */
  private extractActivityUrn(card: Element): string | null {
    // 1. card + ancestors' own data attributes.
    let el: Element | null = card;
    for (let i = 0; i < 8 && el; i++) {
      for (const attr of ['data-urn', 'data-id', 'data-activity-urn', 'data-entity-urn']) {
        const m = el.getAttribute(attr)?.match(LinkedInParser.URN_RE);
        if (m) return m[0];
      }
      el = el.parentElement;
    }
    // 2. descendant data attributes.
    for (const child of card.querySelectorAll('[data-urn], [data-id], [data-activity-urn], [data-entity-urn]')) {
      const v =
        child.getAttribute('data-urn') ||
        child.getAttribute('data-id') ||
        child.getAttribute('data-activity-urn') ||
        child.getAttribute('data-entity-urn') ||
        '';
      const m = v.match(LinkedInParser.URN_RE);
      if (m) return m[0];
    }
    // 3. anchors that already point at a post permalink.
    for (const a of card.querySelectorAll('a[href*="/feed/update/"], a[href*="urn%3Ali%3Aactivity"], a[href*="urn:li:activity"]')) {
      const href = decodeURIComponent(a.getAttribute('href') ?? '');
      const m = href.match(LinkedInParser.URN_RE);
      if (m) return m[0];
    }
    // 4. last resort: scan the post's own HTML (bounded to one post, cheap).
    const m = card.innerHTML.match(LinkedInParser.URN_RE);
    return m ? m[0] : null;
  }

  /**
   * Author name. The new feed exposes it cleanly via profile/company image alt
   * text ("View company: Unity Films", "View Atif Usman's profile"). We prefer
   * a company, else the LAST person (the original author in a repost chain),
   * else fall back to old-feed actor selectors.
   */
  private extractAuthor(card: Element): string {
    let company: string | null = null;
    const people: string[] = [];
    card.querySelectorAll('img[alt]').forEach((img) => {
      const alt = img.getAttribute('alt') ?? '';
      let m = alt.match(/^View company:\s*(.+)$/i);
      if (m) {
        company = cleanText(m[1]);
        return;
      }
      m = alt.match(/^View (.+?)['’]s profile$/i);
      if (m) people.push(cleanText(m[1]));
    });
    if (company) return company;
    if (people.length) return people[people.length - 1];

    const actor = this.pickText(card, [
      '.update-components-actor__title span[aria-hidden="true"]',
      '.update-components-actor__title',
      '.update-components-actor__name',
    ]);
    return actor || 'Unknown';
  }

  /** Relative post time ("2d", "5h") — new-feed "2d •" pattern or old selectors. */
  private guessPostedAt(card: Element): string | null {
    const direct = this.pickText(card, [
      '.update-components-actor__sub-description span[aria-hidden="true"]',
      '.update-components-actor__sub-description',
    ]);
    if (direct) return direct;
    const m = (card.textContent ?? '').match(/(\d+\s*(?:mo|yr|h|d|w|m|s))\b\s*•/);
    return m ? m[1].replace(/\s+/g, '') : null;
  }

  /**
   * Best application link for a hiring post, in priority order:
   *   1. an email — a mailto: link OR an address written in the post text
   *      (extremely common: "Apply now at: hr@company.com"),
   *   2. a non-LinkedIn external http link,
   *   3. the author's company/profile page.
   */
  private extractApplyLink(card: Element, body: string): string | null {
    const mail = card.querySelector('a[href^="mailto:"]')?.getAttribute('href');
    if (mail) return mail;

    const emailInText = body.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/);
    if (emailInText) return `mailto:${emailInText[0]}`;

    const anchors = Array.from(card.querySelectorAll<HTMLAnchorElement>('a[href^="http"]'));
    for (const a of anchors) {
      const href = absoluteUrl(a.getAttribute('href'), location.href);
      if (href && !/linkedin\.com\/(feed|search|company|in)\b/i.test(href) && !/linkedin\.com\/?$/i.test(href)) {
        return href;
      }
    }
    const actor = card.querySelector<HTMLAnchorElement>('a[href*="/company/"], a[href*="/in/"]');
    return absoluteUrl(actor?.getAttribute('href'), location.href);
  }

  /**
   * Stable dedup id for a feed post.
   *
   *   1. activity URN — globally stable, best.
   *   2. content hash of author + post text — stable ACROSS re-scrapes/reloads
   *      (the `componentkey` is NOT: LinkedIn regenerates it each load, which
   *      would let the same post pile up as duplicates on every run). This is
   *      what keeps your saved list clean when you scrape the feed repeatedly.
   *   3. componentkey — last resort for posts with too little text to hash.
   */
  private feedPostId(card: Element, urn: string | null, body: string, author: string): string {
    if (urn) return `li_${urn.replace(/[^0-9]/g, '')}`;

    const sig = `${author}|${body}`.toLowerCase().replace(/\s+/g, ' ').trim().slice(0, 160);
    if (sig.length > 16) return `li_h_${hashString(sig)}`;

    const ck =
      card.getAttribute('componentkey') ||
      card.querySelector('[componentkey^="feed-commentary"]')?.getAttribute('componentkey');
    if (ck) return `li_ck_${ck.replace(/[^A-Za-z0-9]/g, '')}`;

    return computeJobId({ applyUrl: null, title: author, company: author, location: null });
  }

  /** Very light location guess from post text ("based in X", "in X"). */
  private guessLocation(text: string): string | null {
    const m = text.match(/\b(?:based in|located in|location[:\-]?)\s+([A-Z][A-Za-z .,'-]{2,40})/);
    return m ? cleanText(m[1]) : null;
  }

  /**
   * LinkedIn renders the full detail in a right-hand panel for the *selected*
   * card. When the card being parsed is the active one, harvest those richer
   * fields from the panel.
   */
  protected enhanceFromDetail(card: Element, job: Job): Job {
    const isActive =
      card.classList.contains('jobs-search-results-list__list-item--active') ||
      card.querySelector('.job-card-list--is-active, .job-card-container--clicked') != null ||
      card.getAttribute('aria-current') === 'true';
    if (!isActive) return job;

    const panel = document.querySelector('.jobs-search__job-details, .jobs-details, .scaffold-layout__detail') ?? document;
    const description = this.pickText(panel, this.detailSelectors.description ?? []);
    const employmentType = this.pickText(panel, this.detailSelectors.employmentType ?? []);
    const recruiter = this.pickText(panel, this.detailSelectors.recruiter ?? []);
    const websiteEl = this.firstAnchor(panel, this.detailSelectors.companyWebsite ?? []);

    return {
      ...job,
      description: description && description.length > job.description.length ? description : job.description,
      employmentType: employmentType ?? job.employmentType,
      recruiter: recruiter ?? job.recruiter,
      companyWebsite: websiteEl ?? job.companyWebsite,
    };
  }

  private firstAnchor(root: ParentNode, selectors: string[]): string | null {
    for (const sel of selectors) {
      const a = root.querySelector(sel) as HTMLAnchorElement | null;
      const href = a?.getAttribute('href');
      if (href) return cleanText(href);
    }
    return null;
  }
}

function safeHost(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return url;
  }
}
