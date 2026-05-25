import type { ScrapeJob, ScrapeOptions } from '@/types';
import { RETRY } from '@/constants';
import { getQueue, saveQueue } from './storage';
import { logger } from './logger';

/**
 * Background scraping queue with a retry policy.
 *
 * Jobs are processed strictly one-at-a-time (serial) — this is intentional for
 * "LinkedIn-safe" behavior: we never run multiple scraping tabs in parallel
 * against the same site. Failed jobs are re-enqueued with exponential backoff
 * up to RETRY.maxAttempts.
 *
 * The queue is persisted so an in-flight batch survives a service-worker restart.
 */

export type QueueProcessor = (job: ScrapeJob) => Promise<number>; // returns #collected

let processing = false;

export function makeScrapeJob(url: string, options: ScrapeOptions): ScrapeJob {
  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    url,
    options,
    createdAt: Date.now(),
    status: 'queued',
    attempts: 0,
  };
}

export async function enqueue(job: ScrapeJob): Promise<void> {
  const queue = await getQueue();
  queue.push(job);
  await saveQueue(queue);
}

export async function clearFinished(): Promise<void> {
  const queue = await getQueue();
  await saveQueue(queue.filter((j) => j.status === 'queued' || j.status === 'running'));
}

const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Drain the queue. Safe to call repeatedly — re-entrancy is guarded so only one
 * drain loop runs at a time. `processor` performs the actual tab scrape.
 */
export async function drainQueue(processor: QueueProcessor): Promise<void> {
  if (processing) return;
  processing = true;
  try {
    // eslint-disable-next-line no-constant-condition
    while (true) {
      const queue = await getQueue();
      const next = queue.find((j) => j.status === 'queued');
      if (!next) break;

      next.status = 'running';
      next.attempts += 1;
      await persist(queue);

      try {
        const collected = await processor(next);
        next.status = 'done';
        next.collected = collected;
        await persist(queue);
        logger.success(`Scrape finished: ${collected} jobs`, { url: next.url });
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        if (next.attempts < RETRY.maxAttempts) {
          next.status = 'queued'; // re-queue for retry
          next.error = message;
          await persist(queue);
          const backoff = RETRY.baseDelayMs * RETRY.factor ** (next.attempts - 1);
          logger.warn(`Scrape failed, retrying in ${backoff}ms (attempt ${next.attempts})`, { url: next.url, message });
          await delay(backoff);
        } else {
          next.status = 'error';
          next.error = message;
          await persist(queue);
          logger.error(`Scrape gave up after ${next.attempts} attempts`, { url: next.url, message });
        }
      }
    }
  } finally {
    processing = false;
  }
}

async function persist(queue: ScrapeJob[]): Promise<void> {
  await saveQueue([...queue]);
}

export function isProcessing(): boolean {
  return processing;
}
