import { logger } from './logger';
import { originPattern, validateUrl } from './url-utils';
import { inlineStep, type InlineStepResult } from './inline-extractor';

/**
 * Tab + permission + injection manager (background context only).
 *
 * Responsibilities:
 *  - request the minimal host permission for a user URL at runtime,
 *  - open a (background) tab pointed at the target,
 *  - wait for it to finish loading,
 *  - ensure the content script is present (programmatic injection for generic
 *    sites that aren't covered by the static content_scripts manifest entry),
 *  - clean the tab up afterwards.
 */

/** Ask for host access for this URL's origin if we don't already have it. */
export async function ensureHostPermission(url: string): Promise<boolean> {
  const pattern = originPattern(url);
  if (!pattern) return false;
  const has = await chrome.permissions.contains({ origins: [pattern] });
  if (has) return true;
  try {
    return await chrome.permissions.request({ origins: [pattern] });
  } catch (e) {
    logger.warn('Host permission request failed', { url, error: String(e) });
    return false;
  }
}

/** Resolve when the given tab reaches "complete", or after a timeout. */
function waitForTabComplete(tabId: number, timeoutMs = 30000): Promise<void> {
  return new Promise((resolve) => {
    const done = () => {
      chrome.tabs.onUpdated.removeListener(listener);
      clearTimeout(timer);
      resolve();
    };
    const listener = (id: number, info: chrome.tabs.TabChangeInfo) => {
      if (id === tabId && info.status === 'complete') done();
    };
    chrome.tabs.onUpdated.addListener(listener);
    const timer = setTimeout(done, timeoutMs);
  });
}

export interface OpenedTab {
  tabId: number;
  createdByUs: boolean;
}

/**
 * Pin a tab so Chrome's Memory Saver / tab-discarding can't unload it while a
 * long scrape runs in the background. Combined with instant (non-rAF) scrolling
 * in the content engine, this keeps scraping alive when the user switches tabs.
 */
async function keepTabAlive(tabId: number, alive: boolean): Promise<void> {
  await chrome.tabs.update(tabId, { autoDiscardable: !alive }).catch(() => {});
}

/** Open a background tab for scraping (or reuse the active tab). */
export async function openScrapeTab(url: string, useActiveTab: boolean): Promise<OpenedTab> {
  const check = validateUrl(url);
  if (!check.ok) throw new Error(check.reason);

  if (useActiveTab) {
    const [active] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!active?.id) throw new Error('No active tab found.');
    await keepTabAlive(active.id, true);
    return { tabId: active.id, createdByUs: false };
  }

  // active:false keeps it in the background so we don't steal user focus.
  const tab = await chrome.tabs.create({ url: check.url!.toString(), active: false });
  if (!tab.id) throw new Error('Failed to create scrape tab.');
  await keepTabAlive(tab.id, true);
  await waitForTabComplete(tab.id);
  return { tabId: tab.id, createdByUs: true };
}

/** Read the current URL of a tab (used to classify the active tab). */
export async function getTabUrl(tabId: number): Promise<string> {
  const tab = await chrome.tabs.get(tabId);
  return tab.url ?? '';
}

/**
 * Run ONE inline scroll+extract step in a generic / non-built-in page.
 *
 * We inject `inlineStep` as a serialized function (not a file) so it works on
 * any URL we have host permission for, without depending on the hashed build
 * path of the content script. The background calls this in a loop (checking the
 * user's abort flag between calls), which makes Stop work + supports infinite
 * scroll. Returns the jobs currently in the DOM plus the page scroll height.
 */
export async function runInlineStep(tabId: number, humanLike: boolean): Promise<InlineStepResult> {
  try {
    const [injection] = await chrome.scripting.executeScript({
      target: { tabId },
      func: inlineStep,
      args: [humanLike],
    });
    return (injection?.result as InlineStepResult) ?? { jobs: [], height: 0 };
  } catch (e) {
    logger.error('Inline scrape injection failed', { tabId, error: String(e) });
    throw e instanceof Error ? e : new Error(String(e));
  }
}

export async function closeTab(tab: OpenedTab): Promise<void> {
  if (!tab.createdByUs) {
    // Restore the user's tab to Chrome's normal discard policy.
    await keepTabAlive(tab.tabId, false);
    return;
  }
  try {
    await chrome.tabs.remove(tab.tabId);
  } catch {
    /* tab already gone */
  }
}
