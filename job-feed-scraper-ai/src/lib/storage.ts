import type {
  AppSettings,
  ExportRecord,
  Job,
  KeywordPreset,
  LogEntry,
  SavedSearch,
  ScrapeJob,
} from '@/types';
import {
  DEFAULT_SETTINGS,
  MAX_JOBS_STORED,
  STARTER_KEYWORDS,
  STORAGE_KEYS,
} from '@/constants';
import { mergeJobs } from './dedup';

/**
 * Thin, typed wrapper over chrome.storage.local.
 *
 * All persistence funnels through here so every context (popup, options,
 * background) sees the same defaults, key names and migration behavior.
 */

async function get<T>(key: string, fallback: T): Promise<T> {
  const res = await chrome.storage.local.get(key);
  return (res[key] as T) ?? fallback;
}

async function set<T>(key: string, value: T): Promise<void> {
  await chrome.storage.local.set({ [key]: value });
}

/* ----------------------------- Settings ----------------------------- */

export async function getSettings(): Promise<AppSettings> {
  const stored = await get<Partial<AppSettings>>(STORAGE_KEYS.settings, {});
  // Deep-merge so newly added settings keys always have a default.
  return {
    ...DEFAULT_SETTINGS,
    ...stored,
    defaultScrape: { ...DEFAULT_SETTINGS.defaultScrape, ...stored.defaultScrape },
    ai: { ...DEFAULT_SETTINGS.ai, ...stored.ai },
  };
}

export async function saveSettings(settings: AppSettings): Promise<void> {
  await set(STORAGE_KEYS.settings, settings);
}

/* ----------------------------- Jobs ----------------------------- */

export async function getJobsMap(): Promise<Record<string, Job>> {
  return get<Record<string, Job>>(STORAGE_KEYS.jobs, {});
}

export async function getJobs(): Promise<Job[]> {
  const map = await getJobsMap();
  return Object.values(map);
}

/** Insert/merge a batch with dedup. Returns the jobs that were genuinely new. */
export async function upsertJobs(incoming: Job[]): Promise<Job[]> {
  const existing = await getJobsMap();
  const { merged, added } = mergeJobs(existing, incoming);

  // Enforce a storage cap (keep the most recently scraped).
  let entries = Object.values(merged);
  if (entries.length > MAX_JOBS_STORED) {
    entries = entries.sort((a, b) => b.scrapedAt - a.scrapedAt).slice(0, MAX_JOBS_STORED);
  }
  const capped: Record<string, Job> = {};
  for (const j of entries) capped[j.id] = j;

  await set(STORAGE_KEYS.jobs, capped);
  return added;
}

export async function updateJob(id: string, patch: Partial<Job>): Promise<void> {
  const map = await getJobsMap();
  if (!map[id]) return;
  map[id] = { ...map[id], ...patch };
  await set(STORAGE_KEYS.jobs, map);
}

export async function clearJobs(): Promise<void> {
  await set(STORAGE_KEYS.jobs, {});
}

/* ----------------------------- Saved searches ----------------------------- */

export async function getSavedSearches(): Promise<SavedSearch[]> {
  return get<SavedSearch[]>(STORAGE_KEYS.savedSearches, []);
}
export async function saveSavedSearch(search: SavedSearch): Promise<void> {
  const all = await getSavedSearches();
  await set(STORAGE_KEYS.savedSearches, [search, ...all.filter((s) => s.id !== search.id)]);
}
export async function deleteSavedSearch(id: string): Promise<void> {
  const all = await getSavedSearches();
  await set(STORAGE_KEYS.savedSearches, all.filter((s) => s.id !== id));
}

/* ----------------------------- Keyword presets ----------------------------- */

export async function getKeywordPresets(): Promise<KeywordPreset[]> {
  const presets = await get<KeywordPreset[]>(STORAGE_KEYS.keywordPresets, []);
  if (presets.length === 0) {
    // Seed the starter preset from the spec on first run.
    const seed: KeywordPreset = { id: 'starter', name: 'Starter stack', keywords: [...STARTER_KEYWORDS] };
    await set(STORAGE_KEYS.keywordPresets, [seed]);
    return [seed];
  }
  return presets;
}
export async function saveKeywordPreset(preset: KeywordPreset): Promise<void> {
  const all = await getKeywordPresets();
  await set(STORAGE_KEYS.keywordPresets, [...all.filter((p) => p.id !== preset.id), preset]);
}
export async function deleteKeywordPreset(id: string): Promise<void> {
  const all = await getKeywordPresets();
  await set(STORAGE_KEYS.keywordPresets, all.filter((p) => p.id !== id));
}

/* ----------------------------- Export history ----------------------------- */

export async function getExportHistory(): Promise<ExportRecord[]> {
  return get<ExportRecord[]>(STORAGE_KEYS.exportHistory, []);
}
export async function addExportRecord(rec: ExportRecord): Promise<void> {
  const all = await getExportHistory();
  await set(STORAGE_KEYS.exportHistory, [rec, ...all].slice(0, 100));
}

/* ----------------------------- Logs ----------------------------- */

export async function getLogs(): Promise<LogEntry[]> {
  return get<LogEntry[]>(STORAGE_KEYS.logs, []);
}
export async function clearLogs(): Promise<void> {
  await set(STORAGE_KEYS.logs, []);
}

/* ----------------------------- Scrape queue ----------------------------- */

export async function getQueue(): Promise<ScrapeJob[]> {
  return get<ScrapeJob[]>(STORAGE_KEYS.queue, []);
}
export async function saveQueue(queue: ScrapeJob[]): Promise<void> {
  await set(STORAGE_KEYS.queue, queue);
}

/** Subscribe to a specific key changing in storage. Returns an unsubscribe fn. */
export function onStorageChanged(key: string, cb: () => void): () => void {
  const listener = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
    if (area === 'local' && key in changes) cb();
  };
  chrome.storage.onChanged.addListener(listener);
  return () => chrome.storage.onChanged.removeListener(listener);
}
