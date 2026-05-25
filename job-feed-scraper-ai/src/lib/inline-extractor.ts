import type { RawJob } from '@/types';

/** Result of a single inline scroll+extract step. */
export interface InlineStepResult {
  jobs: RawJob[];
  /** Current document scroll height — the background uses growth to detect end-of-feed. */
  height: number;
}

/**
 * Self-contained ONE-STEP page extractor for generic / active-tab scraping.
 *
 * WHY one step (not scroll-everything-then-return): for arbitrary URLs we inject
 * this via `chrome.scripting.executeScript({ func })`. A single long-running
 * injection can't be interrupted (no Stop) and risks the service worker being
 * killed mid-run. Instead the background calls this repeatedly in a loop,
 * checking the user's abort flag between calls — which makes the Stop button
 * work and supports infinite scroll, while streaming results each step.
 *
 * Injected functions are serialized, so this CANNOT close over imports/module
 * scope — every helper is defined inside. It scrolls INSTANTLY (not
 * behavior:'smooth') so it keeps working in a background/unfocused tab where
 * requestAnimationFrame-driven smooth scrolling is paused.
 */
export async function inlineStep(humanLike: boolean): Promise<InlineStepResult> {
  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
  const rand = (min: number, max: number) => Math.floor(min + Math.random() * (max - min));
  const clean = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim();
  const pick = (root: ParentNode, sels: string[]): string | null => {
    for (const s of sels) {
      const el = root.querySelector(s);
      const t = clean(el?.textContent);
      if (t) return t;
    }
    return null;
  };

  /* ---- one instant, incremental scroll pass (background-tab safe) ---- */
  const viewport = window.innerHeight || 800;
  const subSteps = humanLike ? rand(2, 5) : 1;
  for (let s = 0; s < subSteps; s++) {
    const fraction = humanLike ? 0.4 + Math.random() * 0.5 : 0.95;
    window.scrollTo(0, (window.scrollY || 0) + viewport * fraction);
    if (humanLike && subSteps > 1) await sleep(rand(80, 220));
  }
  window.scrollTo(0, document.body.scrollHeight); // reach bottom to trip "load more"
  await sleep(humanLike ? rand(700, 1500) : 500); // let lazy content settle

  const results: RawJob[] = [];

  /* ---- strategy 1: schema.org JobPosting JSON-LD ---- */
  document.querySelectorAll('script[type="application/ld+json"]').forEach((node) => {
    let data: any;
    try {
      data = JSON.parse(node.textContent || '');
    } catch {
      return;
    }
    const nodes: any[] = Array.isArray(data) ? data : data['@graph'] ?? [data];
    for (const n of nodes) {
      const type = Array.isArray(n?.['@type']) ? n['@type'] : [n?.['@type']];
      if (!type.includes('JobPosting')) continue;
      const org = typeof n.hiringOrganization === 'string' ? n.hiringOrganization : n.hiringOrganization?.name;
      const addr = (Array.isArray(n.jobLocation) ? n.jobLocation[0] : n.jobLocation)?.address;
      const loc = addr ? [addr.addressLocality, addr.addressRegion].filter(Boolean).join(', ') : null;
      results.push({
        title: clean(n.title),
        company: clean(org) || null,
        location: loc,
        salary: n.baseSalary?.value?.value ? String(n.baseSalary.value.value) : null,
        postedAt: n.datePosted || null,
        applyUrl: n.url || location.href,
        description: clean((n.description || '').replace(/<[^>]*>/g, ' ')),
        employmentType: Array.isArray(n.employmentType) ? n.employmentType.join(', ') : n.employmentType || null,
        lastDate: n.validThrough || null,
        recruiter: null,
        companyWebsite: typeof n.hiringOrganization === 'object' ? n.hiringOrganization?.sameAs || null : null,
      });
    }
  });

  /* ---- strategy 2: DOM heuristics (when no/insufficient JSON-LD) ---- */
  if (!results.length) {
    const cardSel = [
      '[class*="job-card"]', '[class*="job-listing"]', '[class*="jobListing"]',
      '[class*="vacancy"]', 'li[class*="job"]', 'article[class*="job"]', 'div[class*="opening"]',
    ];
    let cards: Element[] = [];
    for (const sel of cardSel) {
      const n = document.querySelectorAll(sel);
      if (n.length) { cards = Array.from(n); break; }
    }
    if (!cards.length) {
      const seen = new Set<Element>();
      cards = Array.from(
        document.querySelectorAll<HTMLAnchorElement>('a[href*="job"], a[href*="career"], a[href*="position"], a[href*="vacancy"]'),
      )
        .map((a) => a.closest('li, article, .card, [class*="job"], [class*="result"]') || a)
        .filter((el) => (seen.has(el) ? false : (seen.add(el), true)));
    }

    const siteName = clean(document.querySelector('meta[property="og:site_name"]')?.getAttribute('content')) || null;
    for (const card of cards) {
      const title = pick(card, ['h2 a', 'h3 a', 'h2', 'h3', 'a[class*="title"]', '[class*="job-title"]', '[class*="title"]']);
      if (!title || title.length < 3) continue;
      const link = card.querySelector<HTMLAnchorElement>('a[href]');
      results.push({
        title,
        company: pick(card, ['[class*="company"]', '[class*="employer"]']) || siteName,
        location: pick(card, ['[class*="location"]', '[class*="city"]']),
        salary: pick(card, ['[class*="salary"]', '[class*="compensation"]']),
        postedAt: pick(card, ['time', '[class*="date"]', '[class*="posted"]']),
        applyUrl: link ? link.href : location.href,
        description: clean(card.textContent),
        employmentType: pick(card, ['[class*="employment"]', '[class*="job-type"]']),
        lastDate: null,
        recruiter: null,
        companyWebsite: null,
      });
    }
  }

  return { jobs: results, height: document.body.scrollHeight };
}
