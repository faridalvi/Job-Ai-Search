import type { Job, ScrapeOptions } from '@/types';

/**
 * Typed message protocol for the three runtime contexts.
 *
 *   popup/options  <->  background (service worker)  <->  content script
 *
 * Every message is a discriminated union on `type`, so handlers get exhaustive
 * type-narrowing and senders can't construct an invalid payload.
 */

/* ---- popup/options -> background ---- */
export interface StartScrapeMsg {
  type: 'START_SCRAPE';
  url: string;
  options: ScrapeOptions;
  /** If true, scrape the currently active tab instead of opening a new one. */
  useActiveTab?: boolean;
}
export interface CancelScrapeMsg { type: 'CANCEL_SCRAPE'; jobId?: string; }
export interface EnrichJobMsg { type: 'ENRICH_JOB'; jobId: string; }
export interface GetStateMsg { type: 'GET_STATE'; }

/* ---- background -> content script ---- */
export interface RunScrapeMsg {
  type: 'RUN_SCRAPE';
  options: ScrapeOptions;
}
export interface AbortScrapeMsg { type: 'ABORT_SCRAPE'; }

/* ---- content script -> background ---- */
export interface ScrapeProgressMsg {
  type: 'SCRAPE_PROGRESS';
  collected: number;
  scrolls: number;
  done: boolean;
  message?: string;
}
export interface ScrapeBatchMsg {
  type: 'SCRAPE_BATCH';
  jobs: Job[];
}
export interface ScrapeErrorMsg {
  type: 'SCRAPE_ERROR';
  error: string;
}

/* ---- background -> popup (broadcast) ---- */
export interface StatusBroadcast {
  type: 'STATUS';
  running: boolean;
  collected: number;
  total: number;
  message: string;
  level: 'info' | 'success' | 'error';
}
export interface JobsUpdatedBroadcast { type: 'JOBS_UPDATED'; }

export type RuntimeMessage =
  | StartScrapeMsg
  | CancelScrapeMsg
  | EnrichJobMsg
  | GetStateMsg
  | RunScrapeMsg
  | AbortScrapeMsg
  | ScrapeProgressMsg
  | ScrapeBatchMsg
  | ScrapeErrorMsg
  | StatusBroadcast
  | JobsUpdatedBroadcast;

/** Promise wrapper around chrome.runtime.sendMessage with typing. */
export function sendRuntimeMessage<T = unknown>(msg: RuntimeMessage): Promise<T> {
  return chrome.runtime.sendMessage(msg) as Promise<T>;
}

/** Send a message to a specific tab's content script. */
export function sendTabMessage<T = unknown>(tabId: number, msg: RuntimeMessage): Promise<T> {
  return chrome.tabs.sendMessage(tabId, msg) as Promise<T>;
}

/** Broadcast to any open popup/options pages (ignores "no receiver" errors). */
export function broadcast(msg: RuntimeMessage): void {
  chrome.runtime.sendMessage(msg).catch(() => {
    /* No popup open — safe to ignore. */
  });
}
