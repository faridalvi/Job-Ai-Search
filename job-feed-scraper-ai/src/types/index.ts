/**
 * Central type definitions shared across the popup, options page,
 * background service worker and content scripts.
 *
 * Keeping every cross-context contract here means the message protocol and the
 * stored data shape can never silently drift between the three runtime worlds.
 */

/** Where a job was scraped from / how it should be parsed. */
export type SiteKind = 'linkedin' | 'indeed' | 'glassdoor' | 'generic';

export type WorkMode = 'remote' | 'onsite' | 'hybrid' | 'unknown';

/** High level role classification produced by the (heuristic or remote) AI layer. */
export type AiTag =
  | 'backend'
  | 'frontend'
  | 'fullstack'
  | 'devops'
  | 'ai-ml'
  | 'data-science'
  | 'mobile'
  | 'qa'
  | 'other';

/**
 * The canonical scraped job record. This is exactly the shape requested in the
 * spec's "OUTPUT FORMAT" section, plus internal bookkeeping fields.
 */
export interface Job {
  /** Stable dedup id: derived from applyUrl, the site job id, or a title+company hash. */
  id: string;
  title: string;
  company: string;
  location: string | null;
  salary: string | null;
  /** Human readable posted label as shown on the page, e.g. "2 days ago". */
  postedAt: string | null;
  /** Best-effort absolute timestamp (ms) parsed from postedAt, for sorting/filtering. */
  postedAtTs: number | null;
  lastDate: string | null;
  employmentType: string | null;
  experienceLevel: string | null;
  workMode: WorkMode;
  skills: string[];
  description: string;
  applyUrl: string | null;
  sourceUrl: string;
  /** Shareable LinkedIn post permalink (…/feed/update/urn:li:activity:<id>/). */
  postUrl?: string | null;
  companyWebsite: string | null;
  recruiter: string | null;
  /** Keywords (from the active filter) that matched this job. */
  keywordMatches: string[];
  /** When this record was scraped (ms epoch). */
  scrapedAt: number;
  site: SiteKind;

  /** Optional AI enrichment — populated lazily. */
  ai?: JobAiEnrichment;
  /** User flag. */
  favorite?: boolean;
}

export interface JobAiEnrichment {
  summary: string;
  extractedSkills: string[];
  /** 0–100 relevance against the user's active keywords. */
  matchScore: number;
  tags: AiTag[];
  /** 'local' = heuristic, 'remote' = LLM API. */
  engine: 'local' | 'remote';
}

/**
 * Loosely-typed job data returned by the inline (executeScript) extractor used
 * for generic / active-tab pages. The background normalizes these into full
 * `Job` records via shared libs (dedup id, skills, timestamps).
 */
export interface RawJob {
  title: string;
  company: string | null;
  location: string | null;
  salary: string | null;
  postedAt: string | null;
  applyUrl: string | null;
  description: string;
  employmentType: string | null;
  lastDate: string | null;
  recruiter: string | null;
  companyWebsite: string | null;
}

/* ----------------------------- Filtering / sorting ----------------------------- */

export type DatePreset = 'any' | 'today' | '24h' | '7d' | '30d';

export type SortKey =
  | 'newest'
  | 'oldest'
  | 'company'
  | 'salary'
  | 'relevance';

export interface FilterState {
  /** Free-text query matched across title/company/skills/description. */
  query: string;
  /** Jobs must contain ALL/ANY of these (see includeMode). */
  includeKeywords: string[];
  includeMode: 'any' | 'all';
  /** Jobs containing any of these are dropped. */
  excludeKeywords: string[];
  datePreset: DatePreset;
  remoteOnly: boolean;
  favoritesOnly: boolean;
  sort: SortKey;
}

/* ----------------------------- Scrape requests ----------------------------- */

export interface ScrapeOptions {
  /** Stop after collecting at least this many jobs (ignored when infiniteScroll). */
  maxJobs: number;
  /** Max scroll passes (used as a safety bound; ignored when infiniteScroll). */
  maxScrolls: number;
  /** Keep scrolling until the feed ends or the user stops it (no scroll/job cap). */
  infiniteScroll: boolean;
  /** Keywords used to compute keywordMatches during scraping. */
  keywords: string[];
  /** Run AI enrichment after scraping. */
  enrichWithAi: boolean;
  /** Human-like behavior toggles (LinkedIn-safe). */
  humanLike: boolean;
}

export interface ScrapeJob {
  id: string;
  url: string;
  options: ScrapeOptions;
  createdAt: number;
  status: 'queued' | 'running' | 'done' | 'error';
  attempts: number;
  error?: string;
  collected?: number;
}

/* ----------------------------- Settings ----------------------------- */

export interface AiSettings {
  enabled: boolean;
  provider: 'none' | 'openai' | 'anthropic';
  apiKey: string;
  model: string;
}

export interface AppSettings {
  theme: 'light' | 'dark' | 'system';
  /** Auto-scrape interval in minutes (0 = disabled). */
  autoScrapeMinutes: number;
  /** URLs that the scheduled auto-scrape should refresh. */
  autoScrapeUrls: string[];
  /** Fire a desktop notification when new jobs are found. */
  notifyOnNew: boolean;
  /** Notify only when a new job matches one of these alert keywords. */
  keywordAlerts: string[];
  defaultScrape: ScrapeOptions;
  ai: AiSettings;
}

/* ----------------------------- Persistence ----------------------------- */

export interface SavedSearch {
  id: string;
  name: string;
  url: string;
  filters: FilterState;
  createdAt: number;
}

export interface KeywordPreset {
  id: string;
  name: string;
  keywords: string[];
}

export interface ExportRecord {
  id: string;
  format: 'csv' | 'json' | 'xlsx';
  count: number;
  createdAt: number;
  filename: string;
}

export type LogLevel = 'info' | 'warn' | 'error' | 'success';

export interface LogEntry {
  id: string;
  ts: number;
  level: LogLevel;
  message: string;
  context?: Record<string, unknown>;
}

/** Lightweight analytics snapshot derived from the stored jobs. */
export interface Analytics {
  total: number;
  bySite: Record<string, number>;
  byWorkMode: Record<WorkMode, number>;
  byTag: Partial<Record<AiTag, number>>;
  topCompanies: Array<{ company: string; count: number }>;
  topSkills: Array<{ skill: string; count: number }>;
  last24h: number;
  last7d: number;
}
