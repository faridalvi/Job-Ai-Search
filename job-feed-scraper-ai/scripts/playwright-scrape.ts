/**
 * BONUS: standalone Playwright scraper (headless, server-side).
 *
 * This is an *alternative* engine to the in-browser content script — useful for
 * CI jobs, batch scraping, or pages the extension can't reach. It mirrors the
 * extension's philosophy: gentle human-like scrolling, structured-data first,
 * heuristic fallback, dedup by URL/title.
 *
 * Usage:
 *   npm i -D playwright && npx playwright install chromium
 *   npm run playwright:scrape -- "https://example.com/careers" out.json
 *
 * NOTE: respect each site's Terms of Service and robots.txt. Only scrape public
 * pages you are permitted to access. No auth/credential handling is performed.
 */
import { writeFile } from 'node:fs/promises';
import { chromium, type Page } from 'playwright';

interface ScrapedJob {
  title: string;
  company: string;
  location: string | null;
  url: string | null;
  salary: string | null;
  postedAt: string | null;
  description: string;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const rand = (min: number, max: number) => Math.floor(min + Math.random() * (max - min));

/** Gentle, randomized auto-scroll until the page stops growing. */
async function autoScroll(page: Page, maxScrolls: number): Promise<void> {
  let lastHeight = 0;
  let stagnant = 0;
  for (let i = 0; i < maxScrolls; i++) {
    await page.evaluate(() => window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' }));
    await sleep(rand(900, 2200));
    const height = await page.evaluate(() => document.body.scrollHeight);
    if (height <= lastHeight) {
      if (++stagnant >= 2) break;
    } else {
      stagnant = 0;
    }
    lastHeight = height;
  }
}

/** Extraction runs in the page context (JSON-LD first, then heuristics). */
function extractInPage(): ScrapedJob[] {
  const clean = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim();
  const out: ScrapedJob[] = [];

  // 1) schema.org JobPosting
  document.querySelectorAll('script[type="application/ld+json"]').forEach((s) => {
    try {
      const data = JSON.parse(s.textContent || '');
      const nodes = Array.isArray(data) ? data : data['@graph'] ?? [data];
      for (const n of nodes) {
        const type = Array.isArray(n['@type']) ? n['@type'] : [n['@type']];
        if (!type.includes('JobPosting')) continue;
        out.push({
          title: clean(n.title),
          company: clean(typeof n.hiringOrganization === 'string' ? n.hiringOrganization : n.hiringOrganization?.name) || 'Unknown',
          location: clean(n.jobLocation?.address?.addressLocality) || null,
          url: n.url || location.href,
          salary: n.baseSalary?.value?.value ? String(n.baseSalary.value.value) : null,
          postedAt: n.datePosted || null,
          description: clean((n.description || '').replace(/<[^>]*>/g, ' ')),
        });
      }
    } catch {
      /* ignore bad JSON */
    }
  });
  if (out.length) return out;

  // 2) heuristic: job-looking links → nearest card
  const seen = new Set<Element>();
  document
    .querySelectorAll<HTMLAnchorElement>('a[href*="job"], a[href*="career"], a[href*="position"], a[href*="vacancy"]')
    .forEach((a) => {
      const card = a.closest('li, article, .card, [class*="job"]') || a;
      if (seen.has(card)) return;
      seen.add(card);
      const title = clean(a.textContent);
      if (title.length < 3) return;
      out.push({
        title,
        company: clean(document.querySelector('meta[property="og:site_name"]')?.getAttribute('content')) || 'Unknown',
        location: clean(card.querySelector('[class*="location"]')?.textContent) || null,
        url: a.href,
        salary: clean(card.querySelector('[class*="salary"]')?.textContent) || null,
        postedAt: clean(card.querySelector('time, [class*="date"]')?.textContent) || null,
        description: clean(card.textContent),
      });
    });
  return out;
}

async function main(): Promise<void> {
  const [url, outFile = 'jobs.json'] = process.argv.slice(2);
  if (!url) {
    console.error('Usage: npm run playwright:scrape -- <url> [outFile.json]');
    process.exit(1);
  }

  const browser = await chromium.launch({ headless: true });
  const ctx = await browser.newContext({
    userAgent:
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36',
  });
  const page = await ctx.newPage();

  console.log(`→ Navigating to ${url}`);
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45_000 });
  await autoScroll(page, 25);

  const jobs = await page.evaluate(extractInPage);

  // Dedup by url|title.
  const map = new Map<string, ScrapedJob>();
  for (const j of jobs) map.set(j.url || `${j.title}|${j.company}`, j);
  const unique = [...map.values()];

  await writeFile(outFile, JSON.stringify(unique, null, 2), 'utf-8');
  console.log(`✓ Scraped ${unique.length} unique jobs → ${outFile}`);

  await browser.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
