import type { LogEntry, LogLevel } from '@/types';
import { MAX_LOG_ENTRIES, STORAGE_KEYS } from '@/constants';

/**
 * Persistent ring-buffer logger. Entries are written to chrome.storage.local so
 * the popup's "Scraping logs" panel can render activity across sessions.
 *
 * Safe to call from any context (background, content, UI).
 */
function uid(): string {
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

export async function log(level: LogLevel, message: string, context?: Record<string, unknown>): Promise<void> {
  const entry: LogEntry = { id: uid(), ts: Date.now(), level, message, context };
  try {
    const res = await chrome.storage.local.get(STORAGE_KEYS.logs);
    const logs: LogEntry[] = res[STORAGE_KEYS.logs] ?? [];
    logs.unshift(entry);
    await chrome.storage.local.set({ [STORAGE_KEYS.logs]: logs.slice(0, MAX_LOG_ENTRIES) });
  } catch {
    // Never let logging throw into the calling flow.
  }
  // Mirror to the devtools console for live debugging.
  const fn = level === 'error' ? console.error : level === 'warn' ? console.warn : console.log;
  fn(`[JFS:${level}] ${message}`, context ?? '');
}

export const logger = {
  info: (m: string, c?: Record<string, unknown>) => log('info', m, c),
  warn: (m: string, c?: Record<string, unknown>) => log('warn', m, c),
  error: (m: string, c?: Record<string, unknown>) => log('error', m, c),
  success: (m: string, c?: Record<string, unknown>) => log('success', m, c),
};
