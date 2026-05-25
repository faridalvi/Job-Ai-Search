import type { RuntimeMessage } from '@/lib/messaging';
import { ScraperEngine } from './scraper-engine';

/**
 * Content script entry point.
 *
 * Lives in the page (statically injected for known sites, programmatically for
 * generic ones). It owns a single ScraperEngine instance per page and reacts to
 * RUN_SCRAPE / ABORT_SCRAPE messages from the background service worker.
 *
 * It deliberately does NOT touch the page's DOM beyond reading it and scrolling
 * — no HTML is injected, nothing is clicked beyond scroll, no auth is handled.
 */

let activeEngine: ScraperEngine | null = null;

chrome.runtime.onMessage.addListener((message: RuntimeMessage, _sender, sendResponse) => {
  if (message.type === 'RUN_SCRAPE') {
    // Run async; ack immediately so the background isn't blocked.
    if (activeEngine) activeEngine.abort();
    activeEngine = new ScraperEngine();
    activeEngine
      .run(message.options)
      .catch((err) => {
        chrome.runtime
          .sendMessage({ type: 'SCRAPE_ERROR', error: err instanceof Error ? err.message : String(err) })
          .catch(() => {});
      })
      .finally(() => {
        activeEngine = null;
      });
    sendResponse({ ok: true });
    return true;
  }

  if (message.type === 'ABORT_SCRAPE') {
    activeEngine?.abort();
    activeEngine = null;
    sendResponse({ ok: true });
    return true;
  }

  return undefined;
});

// Signal readiness (useful for debugging in the page console).
console.debug('[JFS] content script ready on', location.href);
