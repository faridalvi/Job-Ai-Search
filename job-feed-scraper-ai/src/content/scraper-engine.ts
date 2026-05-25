import type { Job, ScrapeOptions } from '@/types';
import { HumanScroller, waitForSelector } from '@/lib/scroll';
import { resolveParser, isGeneric } from '@/parsers/parser-registry';
import type { ScrapeBatchMsg, ScrapeProgressMsg } from '@/lib/messaging';
import { logger } from '@/lib/logger';

/**
 * Content-side scraping engine.
 *
 * Pipeline:
 *   1. Resolve the right parser for this page (LinkedIn / Indeed / generic …).
 *   2. Wait for the first job node to mount (handles client-rendered SPAs).
 *   3. Drive a human-like auto-scroll; after every pass, harvest whatever job
 *      nodes are currently in the DOM and parse them.
 *   4. Locally dedup by id (so re-seeing the same card across passes is cheap),
 *      stream NEW jobs to the background in small batches, and report progress.
 *   5. Stop when maxJobs/maxScrolls reached, the page stops growing, or aborted.
 *
 * The background owns canonical storage + cross-run dedup; the local `seen` set
 * here just avoids re-sending the same node repeatedly within one run.
 */
export class ScraperEngine {
  private scroller = new HumanScroller();
  private seen = new Set<string>();
  private collected: Job[] = [];

  abort(): void {
    this.scroller.abort();
  }

  private emitProgress(scrolls: number, done: boolean, message?: string): void {
    const msg: ScrapeProgressMsg = {
      type: 'SCRAPE_PROGRESS',
      collected: this.collected.length,
      scrolls,
      done,
      message,
    };
    chrome.runtime.sendMessage(msg).catch(() => {});
  }

  private emitBatch(jobs: Job[]): void {
    if (!jobs.length) return;
    const msg: ScrapeBatchMsg = { type: 'SCRAPE_BATCH', jobs };
    chrome.runtime.sendMessage(msg).catch(() => {});
  }

  /** Harvest + parse the current DOM, returning only newly-seen jobs. */
  private harvest(pageUrl: string, keywords: string[]): Job[] {
    const parser = resolveParser(pageUrl);
    const parsed: Job[] = isGeneric(parser)
      ? parser.collect(pageUrl, keywords)
      : parser
          .getJobCards()
          .map((card) => parser.parseCard(card, pageUrl, keywords))
          .filter((j): j is Job => j !== null);

    const fresh: Job[] = [];
    for (const job of parsed) {
      if (this.seen.has(job.id)) continue;
      this.seen.add(job.id);
      fresh.push(job);
      this.collected.push(job);
    }
    return fresh;
  }

  /** Run the full scrape for this page. Returns all jobs collected this run. */
  async run(options: ScrapeOptions): Promise<Job[]> {
    const pageUrl = location.href;
    const parser = resolveParser(pageUrl);

    this.emitProgress(0, false, `Scraping with ${parser.site} parser…`);

    // Best-effort: wait for the first plausible job node to exist. Includes
    // LinkedIn home-feed update cards so /feed/ scraping doesn't bail early.
    await waitForSelector(
      'div.job-card-container, li.jobs-search-results__list-item, div.job_seen_beacon, ' +
        'div.feed-shared-update-v2, div[data-urn*="urn:li:activity"], ' +
        '[data-testid="expandable-text-box"], [componentkey^="feed-commentary"], ' +
        '[class*="job-card"], [class*="job-listing"], a[href*="job"]',
      8000,
    );

    // Initial harvest before scrolling (covers fully static pages).
    this.emitBatch(this.harvest(pageUrl, options.keywords));
    this.emitProgress(0, false);

    // Infinite scroll ⇒ no job cap; stop only on end-of-feed or user Stop.
    const maxJobs = options.infiniteScroll ? Infinity : options.maxJobs;

    await this.scroller.autoScroll(
      options.maxScrolls,
      options.humanLike,
      options.infiniteScroll,
      (pass) => {
        if (this.collected.length >= maxJobs) {
          this.scroller.abort();
          return;
        }
        const fresh = this.harvest(pageUrl, options.keywords);
        this.emitBatch(fresh);
        this.emitProgress(pass + 1, false, `Found ${this.collected.length} jobs…`);
      },
      // Bottom anchor: the last card currently in the DOM. scrollIntoView on it
      // forces whatever element owns the scroll to advance (container-agnostic).
      () => {
        const cards = parser.getJobCards();
        return cards.length ? cards[cards.length - 1] : null;
      },
    );

    // Final sweep in case the last mutation landed after the loop's harvest.
    this.emitBatch(this.harvest(pageUrl, options.keywords));

    // Diagnostic: how many candidate cards are in the DOM vs. how many we kept.
    // (On the LinkedIn feed, "cards" = posts; kept = hiring posts.) Surfaced in
    // the popup's Logs tab so a 0-result run is explainable: 0 cards ⇒ selectors
    // didn't match the page; many cards but 0 kept ⇒ filter rejected them.
    const cardsInView = isGeneric(parser) ? this.collected.length : parser.getJobCards().length;
    void logger.info(
      `Scan complete (${parser.site}): kept ${this.collected.length} of ~${cardsInView} candidate cards in view. ` +
        `Page height now ${document.documentElement.scrollHeight}px.`,
      { url: pageUrl },
    );

    const trimmed = this.collected.slice(0, maxJobs);
    this.emitProgress(this.collected.length, true, `Done — ${trimmed.length} jobs.`);
    return trimmed;
  }
}
