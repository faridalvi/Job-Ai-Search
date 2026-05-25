import { HUMAN_TIMING, SCROLL_SAFETY_CAP, STAGNANT_LIMIT } from '@/constants';

/**
 * Human-like scroll + lazy-load automation (runs in the content script).
 *
 * The goal is to coax infinite-scroll / lazy-rendered feeds into mounting more
 * job nodes WITHOUT hammering the site:
 *  - jittered pauses between scroll passes (no robotic fixed cadence),
 *  - waits for the document height to grow (real new content) before continuing,
 *  - respects an external abort signal so the user can cancel instantly.
 *
 * BACKGROUND-TAB SAFETY (important): Chrome pauses `requestAnimationFrame` and
 * throttles timers in tabs that aren't focused. Smooth scrolling
 * (`scrollTo({ behavior: 'smooth' })`) is rAF-driven, so it silently STOPS the
 * moment the user switches tabs. To keep scraping alive in the background we
 * therefore scroll INSTANTLY by directly setting scroll offsets in small
 * jittered increments — a synchronous DOM mutation that doesn't depend on rAF
 * and still fires `scroll` events + IntersectionObserver callbacks that lazy
 * loaders rely on.
 */

export const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export const randomBetween = (min: number, max: number) => Math.floor(min + Math.random() * (max - min));

export class HumanScroller {
  private aborted = false;

  abort(): void {
    this.aborted = true;
  }

  get isAborted(): boolean {
    return this.aborted;
  }

  /**
   * Collect every plausible scroll container that currently overflows. We don't
   * try to guess THE one true scroller (LinkedIn's feed vs. jobs list scroll
   * different elements, and the layout changes); instead we scroll all of them
   * each pass. Scrolling a non-scrolling element is a harmless no-op, so a
   * superset is safe and robust to layout changes.
   */
  private scrollContainers(): HTMLElement[] {
    const out: HTMLElement[] = [];
    document
      .querySelectorAll<HTMLElement>(
        '.jobs-search-results-list, .scaffold-layout__list, [data-test-search-results-list], ' +
          '.jobs-search-results-list__list, main, [role="main"], .scaffold-finite-scroll, ' +
          '.scaffold-finite-scroll__content, .scaffold-layout__main, .core-rail',
      )
      .forEach((el) => {
        if (el.scrollHeight > el.clientHeight + 50) out.push(el);
      });
    return out;
  }

  /** Tallest scrollable extent across the window + all inner containers. */
  private maxScrollHeight(): number {
    let h = Math.max(document.documentElement.scrollHeight, document.body.scrollHeight);
    for (const el of this.scrollContainers()) h = Math.max(h, el.scrollHeight);
    return h;
  }

  /**
   * One scroll pass.
   *
   * Container-agnostic + background-tab safe (no rAF-driven smooth scrolling):
   *   - scroll the WINDOW down in jittered INSTANT increments, and
   *   - scroll every inner container down too, and
   *   - finally bring the LAST item into view with scrollIntoView — this forces
   *     whatever element actually owns the scroll to advance, even if our
   *     container guesses are wrong. This is the key fix for feeds where neither
   *     the window nor <main> is the real scroller.
   */
  private async scrollPass(humanLike: boolean, bottomEl?: () => Element | null): Promise<void> {
    const viewport = window.innerHeight || 800;
    const containers = this.scrollContainers();
    const subSteps = humanLike ? randomBetween(2, 5) : 1;

    for (let i = 0; i < subSteps && !this.aborted; i++) {
      const delta = viewport * (humanLike ? 0.4 + Math.random() * 0.5 : 0.95);
      window.scrollBy(0, delta);
      for (const el of containers) el.scrollTop += delta;
      if (humanLike && subSteps > 1) await sleep(randomBetween(80, 220));
    }

    // Jump everything to the very bottom so "load more" sentinels trigger.
    window.scrollTo(0, this.maxScrollHeight());
    for (const el of containers) el.scrollTop = el.scrollHeight;

    // The robust part: pull the last item into view (instant). The browser
    // scrolls whichever ancestor actually scrolls, so this works regardless of
    // which element owns the scroll.
    try {
      bottomEl?.()?.scrollIntoView({ block: 'end', behavior: 'auto' });
    } catch {
      /* scrollIntoView options unsupported — ignore */
    }
  }

  /**
   * Scroll until the feed ends (height stops growing for several passes), the
   * cap is hit, or the run is aborted.
   *
   * @param maxScrolls  pass cap for bounded mode (ignored when `infinite`).
   * @param infinite    keep scrolling with no fixed cap (only the safety cap +
   *                    end-of-feed detection + abort stop it).
   * @param onPass      called after each settle so the caller can harvest nodes.
   * @param bottomEl    returns the last harvested item, used to scrollIntoView.
   */
  async autoScroll(
    maxScrolls: number,
    humanLike: boolean,
    infinite: boolean,
    onPass: (pass: number) => void,
    bottomEl?: () => Element | null,
  ): Promise<void> {
    const cap = infinite ? SCROLL_SAFETY_CAP : maxScrolls;
    const stagnantLimit = infinite ? STAGNANT_LIMIT.infinite : STAGNANT_LIMIT.normal;
    let lastHeight = 0;
    let stagnantPasses = 0;

    for (let pass = 0; pass < cap && !this.aborted; pass++) {
      await this.scrollPass(humanLike, bottomEl);

      // Wait for layout + lazy content to settle.
      await sleep(HUMAN_TIMING.settleAfterScroll);
      const pause = humanLike
        ? randomBetween(HUMAN_TIMING.scrollPauseMin, HUMAN_TIMING.scrollPauseMax)
        : HUMAN_TIMING.scrollPauseMin;
      await sleep(pause);

      onPass(pass);

      const height = this.maxScrollHeight();
      if (height <= lastHeight) {
        // No new content this pass. After `stagnantLimit` consecutive stagnant
        // passes, conclude the feed has ended. Nudge up a little first — some
        // infinite feeds only re-fire their loader when the position changes.
        stagnantPasses++;
        if (stagnantPasses >= stagnantLimit) break;
        window.scrollBy(0, -(window.innerHeight || 800));
      } else {
        stagnantPasses = 0;
      }
      lastHeight = height;
    }
  }
}

/**
 * Wait for at least one node matching `selector` to appear, using a
 * MutationObserver (handles client-rendered pages that mount late).
 */
export function waitForSelector(selector: string, timeoutMs = 8000): Promise<Element | null> {
  return new Promise((resolve) => {
    const existing = document.querySelector(selector);
    if (existing) return resolve(existing);

    const obs = new MutationObserver(() => {
      const el = document.querySelector(selector);
      if (el) {
        obs.disconnect();
        resolve(el);
      }
    });
    obs.observe(document.documentElement, { childList: true, subtree: true });
    setTimeout(() => {
      obs.disconnect();
      resolve(document.querySelector(selector));
    }, timeoutMs);
  });
}
