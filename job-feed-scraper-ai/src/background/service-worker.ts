import type { Job, ScrapeJob, SiteKind } from '@/types';
import type { RuntimeMessage } from '@/lib/messaging';
import { broadcast } from '@/lib/messaging';
import { ALARM_AUTOSCRAPE, SCROLL_SAFETY_CAP, STAGNANT_LIMIT } from '@/constants';
import {
  getJobsMap,
  getSettings,
  updateJob,
  upsertJobs,
} from '@/lib/storage';
import { logger } from '@/lib/logger';
import { enrichJob } from '@/lib/ai';
import { drainQueue, enqueue, makeScrapeJob } from '@/lib/queue';
import {
  closeTab,
  ensureHostPermission,
  getTabUrl,
  openScrapeTab,
  runInlineStep,
} from '@/lib/tab-manager';
import { sendTabMessage } from '@/lib/messaging';
import { detectSite } from '@/lib/url-utils';
import { rawListToJobs } from '@/lib/normalize';

/**
 * Background service worker — the brain.
 *
 *  - Owns the scrape queue and runs it serially (LinkedIn-safe).
 *  - Bridges popup <-> content script messages.
 *  - Persists scraped jobs with cross-run dedup.
 *  - Fires desktop notifications / keyword alerts for new jobs.
 *  - Drives scheduled auto-scrape via chrome.alarms.
 */

/* --------------------------- per-run scrape state --------------------------- */

interface RunResult {
  collected: number;
  added: Job[];
}
interface ActiveRun {
  tabId: number;
  newJobs: Job[];
  resolve: (result: RunResult) => void;
  reject: (err: Error) => void;
  /** Reset the idle watchdog — called on every progress/batch message. */
  bump: () => void;
  finished: boolean;
}

/** Abort a streaming run only if the content script goes silent this long. */
const IDLE_LIMIT_MS = 90_000;
let activeRun: ActiveRun | null = null;

/**
 * Cooperative cancel flag. The Stop button sets this; the inline (generic) scrape
 * loop checks it between steps, and the streaming (content-script) path also
 * receives an ABORT_SCRAPE message. Reset at the start of every scrape.
 */
let cancelRequested = false;

function setBadge(text: string, color = '#225aec'): void {
  chrome.action.setBadgeBackgroundColor({ color }).catch(() => {});
  chrome.action.setBadgeText({ text }).catch(() => {});
}

/* --------------------------- message routing --------------------------- */

chrome.runtime.onMessage.addListener((message: RuntimeMessage, _sender, sendResponse) => {
  void handleMessage(message, sendResponse);
  return true; // keep the channel open for async sendResponse
});

async function handleMessage(
  message: RuntimeMessage,
  sendResponse: (r?: unknown) => void,
): Promise<void> {
  switch (message.type) {
    case 'START_SCRAPE': {
      const granted = message.useActiveTab ? true : await ensureHostPermission(message.url);
      if (!granted) {
        sendResponse({ ok: false, error: 'Host permission denied for this URL.' });
        broadcastStatus(false, 0, 0, 'Permission denied for that site.', 'error');
        return;
      }
      const job = makeScrapeJob(message.url, message.options);
      // Stash whether to reuse the active tab on the job (encoded in url meta).
      (job as ScrapeJob & { useActiveTab?: boolean }).useActiveTab = message.useActiveTab;
      await enqueue(job);
      sendResponse({ ok: true, jobId: job.id });
      // Fire-and-forget drain.
      void drainQueue(processScrapeJob);
      return;
    }

    case 'CANCEL_SCRAPE': {
      // Stop both scrape paths: flag for the inline loop, message for the
      // streaming content script.
      cancelRequested = true;
      broadcastStatus(true, 0, 0, 'Stopping…', 'info');
      if (activeRun) {
        await sendTabMessage(activeRun.tabId, { type: 'ABORT_SCRAPE' }).catch(() => {});
        finishRun(activeRun.newJobs.length);
      }
      sendResponse({ ok: true });
      return;
    }

    case 'ENRICH_JOB': {
      await enrichSingle(message.jobId);
      sendResponse({ ok: true });
      return;
    }

    case 'GET_STATE': {
      setBadge(''); // clear the "new" badge once the popup reads state
      sendResponse({ ok: true, running: activeRun !== null });
      return;
    }

    /* ---- inbound from content script ---- */
    case 'SCRAPE_BATCH': {
      if (!activeRun) return;
      activeRun.bump(); // activity → keep the run alive
      const added = await upsertJobs(message.jobs);
      activeRun.newJobs.push(...added);
      broadcast({ type: 'JOBS_UPDATED' });
      return;
    }

    case 'SCRAPE_PROGRESS': {
      activeRun?.bump();
      broadcastStatus(!message.done, message.collected, message.collected, message.message ?? '', 'info');
      if (message.done && activeRun) finishRun(message.collected);
      return;
    }

    case 'SCRAPE_ERROR': {
      if (activeRun) {
        const err = new Error(message.error);
        const run = activeRun;
        activeRun = null;
        run.reject(err);
      }
      return;
    }

    default:
      return;
  }
}

function broadcastStatus(
  running: boolean,
  collected: number,
  total: number,
  message: string,
  level: 'info' | 'success' | 'error',
): void {
  broadcast({ type: 'STATUS', running, collected, total, message, level });
}

function finishRun(collected: number): void {
  if (!activeRun || activeRun.finished) return;
  activeRun.finished = true;
  const run = activeRun;
  activeRun = null;
  run.resolve({ collected, added: run.newJobs });
}

/* --------------------------- the queue processor --------------------------- */

/**
 * Executes one queued scrape: open tab → inject → run → collect via messages.
 * Resolves with the number of jobs collected. Throws on failure (the queue
 * retries with backoff).
 */
async function processScrapeJob(job: ScrapeJob): Promise<number> {
  const useActiveTab = (job as ScrapeJob & { useActiveTab?: boolean }).useActiveTab ?? false;
  cancelRequested = false; // fresh run
  broadcastStatus(true, 0, 0, 'Opening page…', 'info');

  const tab = await openScrapeTab(job.url, useActiveTab);
  // Resolve the real URL (the active tab could be any site).
  const sourceUrl = useActiveTab ? await getTabUrl(tab.tabId) : job.url;
  const site = detectSite(sourceUrl);

  try {
    let result: RunResult;

    if (site === 'generic') {
      // Generic / unknown pages: drive the injected step extractor in a loop.
      result = await runInlineLoop(tab.tabId, job, sourceUrl, site);
    } else {
      // Built-in sites: drive the streaming content script via messaging.
      result = await runViaContentScript(tab.tabId, job.options);
    }

    const newJobs = await postRun(job, result.added);
    const verb = cancelRequested ? 'Stopped' : 'Done';
    broadcastStatus(false, result.collected, result.collected, `${verb} — ${newJobs} new of ${result.collected} scraped.`, 'success');
    return result.collected;
  } finally {
    await closeTab(tab);
  }
}

/**
 * Generic scrape loop: repeatedly run one injected scroll+extract step, stream
 * new jobs into storage, and stop on Stop (cancelRequested), end-of-feed
 * (height stops growing), the job cap, or the scroll safety cap. Supports
 * infinite scroll (no fixed cap) per the user's option.
 */
async function runInlineLoop(tabId: number, job: ScrapeJob, sourceUrl: string, site: SiteKind): Promise<RunResult> {
  const { infiniteScroll, humanLike, maxScrolls, maxJobs, keywords } = job.options;
  const cap = infiniteScroll ? SCROLL_SAFETY_CAP : maxScrolls;
  const stagnantLimit = infiniteScroll ? STAGNANT_LIMIT.infinite : STAGNANT_LIMIT.normal;
  const jobCap = infiniteScroll ? Infinity : maxJobs;

  const seen = new Set<string>(); // unique job ids seen this run
  const added: Job[] = [];
  let lastHeight = 0;
  let stagnant = 0;

  broadcastStatus(true, 0, 0, 'Scraping page…', 'info');

  for (let pass = 0; pass < cap; pass++) {
    if (cancelRequested) break;

    const step = await runInlineStep(tabId, humanLike);
    const jobs = rawListToJobs(step.jobs, sourceUrl, site, keywords);

    // Only act on jobs we haven't already processed this run.
    const fresh = jobs.filter((j) => !seen.has(j.id));
    fresh.forEach((j) => seen.add(j.id));
    if (fresh.length) {
      added.push(...(await upsertJobs(fresh)));
      broadcast({ type: 'JOBS_UPDATED' });
    }
    broadcastStatus(true, seen.size, seen.size, `Found ${seen.size} jobs…`, 'info');

    if (seen.size >= jobCap) break;

    // End-of-feed detection: scroll height stopped growing.
    if (step.height <= lastHeight) {
      if (++stagnant >= stagnantLimit) break;
    } else {
      stagnant = 0;
    }
    lastHeight = step.height;
  }

  return { collected: seen.size, added };
}

/**
 * Run the messaging-based streaming engine in a content script and await it.
 * Uses an idle watchdog (reset on every progress/batch message) rather than a
 * fixed cap, so long/infinite runs survive as long as the page keeps producing
 * activity, but a genuinely stuck page is still aborted.
 */
function runViaContentScript(tabId: number, options: ScrapeJob['options']): Promise<RunResult> {
  return new Promise<RunResult>((resolve, reject) => {
    let idleTimer: ReturnType<typeof setTimeout>;
    const clear = () => clearTimeout(idleTimer);
    const arm = () => {
      clearTimeout(idleTimer);
      idleTimer = setTimeout(() => {
        if (activeRun) {
          const run = activeRun;
          activeRun = null;
          run.reject(new Error('Scrape stalled — no activity from the page.'));
        }
      }, IDLE_LIMIT_MS);
    };

    activeRun = {
      tabId,
      newJobs: [],
      finished: false,
      bump: arm,
      resolve: (r) => { clear(); resolve(r); },
      reject: (e) => { clear(); reject(e); },
    };
    arm();

    sendTabMessage(tabId, { type: 'RUN_SCRAPE', options }).catch((e) => {
      clear();
      reject(e instanceof Error ? e : new Error(String(e)));
    });
  });
}

/** After a run: optional AI enrichment + notifications. Returns # new jobs. */
async function postRun(job: ScrapeJob, added: Job[]): Promise<number> {
  const settings = await getSettings();

  if (job.options.enrichWithAi && added.length) {
    let remoteBudget = 20; // cap remote calls per run
    for (const j of added) {
      if (j.ai) continue;
      const useRemote = settings.ai.enabled && settings.ai.provider !== 'none' && remoteBudget > 0;
      const enrichment = await enrichJob(j, useRemote ? settings.ai : { ...settings.ai, enabled: false }, job.options.keywords);
      if (enrichment.engine === 'remote') remoteBudget--;
      await updateJob(j.id, { ai: enrichment });
    }
    broadcast({ type: 'JOBS_UPDATED' });
  }

  await maybeNotify(added, settings.notifyOnNew, settings.keywordAlerts);
  if (added.length) setBadge(String(Math.min(added.length, 999)));
  return added.length;
}

async function maybeNotify(newJobs: Job[], notifyOnNew: boolean, alerts: string[]): Promise<void> {
  if (!newJobs.length) return;

  // If alert keywords are set, only notify for matching jobs.
  let relevant = newJobs;
  if (alerts.length) {
    const lower = alerts.map((a) => a.toLowerCase());
    relevant = newJobs.filter((j) =>
      lower.some((k) => `${j.title} ${j.skills.join(' ')} ${j.description}`.toLowerCase().includes(k)),
    );
    if (!relevant.length) return;
  } else if (!notifyOnNew) {
    return;
  }

  const top = relevant[0];
  chrome.notifications.create(`jfs-${Date.now()}`, {
    type: 'basic',
    iconUrl: 'data:image/svg+xml;base64,' + btoa(NOTIFICATION_ICON),
    title: `${relevant.length} new job${relevant.length > 1 ? 's' : ''} found`,
    message: `${top.title} · ${top.company}${top.location ? ` · ${top.location}` : ''}`,
    priority: 1,
  });
  logger.success(`Notified: ${relevant.length} new jobs`, { sample: top.title });
}

const NOTIFICATION_ICON =
  '<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128"><rect width="128" height="128" rx="24" fill="#225aec"/><text x="64" y="86" font-size="64" text-anchor="middle" fill="white" font-family="Arial">J</text></svg>';

/* --------------------------- single-job enrichment --------------------------- */

async function enrichSingle(jobId: string): Promise<void> {
  const map = await getJobsMap();
  const job = map[jobId];
  if (!job) return;
  const settings = await getSettings();
  const enrichment = await enrichJob(job, settings.ai, settings.defaultScrape.keywords);
  await updateJob(jobId, { ai: enrichment });
  broadcast({ type: 'JOBS_UPDATED' });
}

/* --------------------------- scheduled auto-scrape --------------------------- */

chrome.runtime.onInstalled.addListener(async () => {
  logger.info('Job Feed Scraper AI installed.');
  await reconcileAlarm();
});
chrome.runtime.onStartup.addListener(() => void reconcileAlarm());

/** Recreate the auto-scrape alarm from current settings. */
export async function reconcileAlarm(): Promise<void> {
  const settings = await getSettings();
  await chrome.alarms.clear(ALARM_AUTOSCRAPE);
  if (settings.autoScrapeMinutes > 0 && settings.autoScrapeUrls.length) {
    chrome.alarms.create(ALARM_AUTOSCRAPE, { periodInMinutes: settings.autoScrapeMinutes });
    logger.info(`Auto-scrape every ${settings.autoScrapeMinutes} min`, { urls: settings.autoScrapeUrls.length });
  }
}

// Re-arm the alarm whenever settings change.
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && 'jfs.settings' in changes) void reconcileAlarm();
});

chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name !== ALARM_AUTOSCRAPE) return;
  const settings = await getSettings();
  logger.info('Auto-scrape tick', { urls: settings.autoScrapeUrls });
  for (const url of settings.autoScrapeUrls) {
    const granted = await ensureHostPermission(url);
    if (!granted) {
      logger.warn('Skipping auto-scrape (no permission)', { url });
      continue;
    }
    await enqueue(makeScrapeJob(url, settings.defaultScrape));
  }
  void drainQueue(processScrapeJob);
});

logger.info('Service worker booted.');
