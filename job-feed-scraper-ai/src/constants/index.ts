import type {
  AppSettings,
  FilterState,
  ScrapeOptions,
} from '@/types';

/** chrome.storage.local keys. Centralized so reads/writes can't typo-drift. */
export const STORAGE_KEYS = {
  jobs: 'jfs.jobs',
  settings: 'jfs.settings',
  savedSearches: 'jfs.savedSearches',
  keywordPresets: 'jfs.keywordPresets',
  exportHistory: 'jfs.exportHistory',
  logs: 'jfs.logs',
  queue: 'jfs.queue',
} as const;

export const MAX_LOG_ENTRIES = 500;
export const MAX_JOBS_STORED = 5000;

/** Default scrape behavior — conservative + LinkedIn-safe. */
export const DEFAULT_SCRAPE_OPTIONS: ScrapeOptions = {
  maxJobs: 100,
  maxScrolls: 25,
  // Infinite scroll on by default — scrape keeps going until the feed ends or
  // the user hits Stop. A high safety cap still applies (see SCROLL_SAFETY_CAP).
  infiniteScroll: true,
  keywords: [],
  enrichWithAi: false,
  humanLike: true,
};

/** Hard upper bound so "infinite" can never truly loop forever on a buggy page. */
export const SCROLL_SAFETY_CAP = 2000;
/** Consecutive no-growth passes before we conclude the feed has ended. */
export const STAGNANT_LIMIT = { normal: 2, infinite: 4 } as const;

export const DEFAULT_SETTINGS: AppSettings = {
  theme: 'system',
  autoScrapeMinutes: 0,
  autoScrapeUrls: [],
  notifyOnNew: true,
  keywordAlerts: [],
  defaultScrape: DEFAULT_SCRAPE_OPTIONS,
  ai: {
    enabled: false,
    provider: 'none',
    apiKey: '',
    model: 'gpt-4o-mini',
  },
};

export const DEFAULT_FILTERS: FilterState = {
  query: '',
  includeKeywords: [],
  includeMode: 'any',
  excludeKeywords: [],
  datePreset: 'any',
  remoteOnly: false,
  favoritesOnly: false,
  sort: 'newest',
};

/** Shipped keyword preset matching the spec's example list. */
export const STARTER_KEYWORDS = [
  'php',
  'java',
  'python',
  'react',
  'nodejs',
  'laravel',
  'ai',
  'machine learning',
];

/**
 * Human-like timing bounds (ms) used by the scroll automation. Randomized
 * within these ranges so requests don't arrive on a robotic fixed cadence.
 */
export const HUMAN_TIMING = {
  scrollPauseMin: 900,
  scrollPauseMax: 2200,
  betweenJobsMin: 120,
  betweenJobsMax: 420,
  settleAfterScroll: 600,
} as const;

/** Retry policy for failed scrape jobs in the background queue. */
export const RETRY = {
  maxAttempts: 3,
  baseDelayMs: 4000,
  /** exponential backoff factor */
  factor: 2,
} as const;

export const ALARM_AUTOSCRAPE = 'jfs.autoscrape';

/**
 * A broad, curated skill vocabulary used by the heuristic skill extractor.
 * Keeping it here (not in the parser) lets both the content script and the
 * local AI layer share the exact same lexicon.
 */
export const SKILL_LEXICON = [
  'php', 'laravel', 'symfony', 'wordpress',
  'java', 'spring', 'kotlin', 'scala',
  'python', 'django', 'flask', 'fastapi', 'pandas', 'numpy',
  'javascript', 'typescript', 'node', 'nodejs', 'express', 'nestjs',
  'react', 'next', 'nextjs', 'vue', 'nuxt', 'angular', 'svelte',
  'go', 'golang', 'rust', 'c++', 'c#', '.net', 'ruby', 'rails',
  'sql', 'mysql', 'postgres', 'postgresql', 'mongodb', 'redis', 'elasticsearch',
  'aws', 'azure', 'gcp', 'docker', 'kubernetes', 'terraform', 'ansible',
  'ci/cd', 'jenkins', 'github actions', 'graphql', 'rest', 'grpc',
  'machine learning', 'deep learning', 'tensorflow', 'pytorch', 'llm', 'nlp',
  'ai', 'data science', 'spark', 'hadoop', 'kafka', 'airflow',
  'html', 'css', 'tailwind', 'sass', 'flutter', 'swift', 'android', 'ios',
] as const;

/** Tag keyword maps for heuristic role classification. */
export const TAG_RULES: Record<string, string[]> = {
  frontend: ['react', 'vue', 'angular', 'svelte', 'css', 'tailwind', 'frontend', 'front-end', 'ui'],
  backend: ['node', 'nodejs', 'php', 'laravel', 'django', 'spring', 'backend', 'back-end', 'api', 'microservice'],
  fullstack: ['fullstack', 'full-stack', 'full stack'],
  devops: ['devops', 'kubernetes', 'docker', 'terraform', 'aws', 'ci/cd', 'sre', 'infrastructure'],
  'ai-ml': ['machine learning', 'deep learning', 'tensorflow', 'pytorch', 'llm', 'nlp', 'ai/ml', 'ml engineer'],
  'data-science': ['data science', 'data scientist', 'pandas', 'spark', 'analytics', 'data engineer'],
  mobile: ['android', 'ios', 'flutter', 'swift', 'kotlin', 'react native', 'mobile'],
  qa: ['qa', 'quality assurance', 'test automation', 'sdet'],
};
