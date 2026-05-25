import { useCallback, useEffect, useState } from 'react';
import type { FilterState } from '@/types';
import { DEFAULT_FILTERS } from '@/constants';
import type { RuntimeMessage } from '@/lib/messaging';
import { sendRuntimeMessage } from '@/lib/messaging';
import { exportJobs } from '@/lib/export';
import { saveSavedSearch } from '@/lib/storage';
import { useTheme } from '@/hooks/useTheme';
import { useJobs } from '@/hooks/useJobs';
import { useSettings } from '@/hooks/useSettings';
import { useToast } from '@/hooks/useToast';
import { ScrapeBar } from './components/ScrapeBar';
import { SearchBar } from './components/SearchBar';
import { FilterSidebar } from './components/FilterSidebar';
import { JobList } from './components/JobList';
import { Dashboard } from './components/Dashboard';
import { LogsPanel } from './components/LogsPanel';
import { ProgressBar } from './components/ProgressBar';

type Tab = 'jobs' | 'dashboard' | 'logs';

interface Status {
  running: boolean;
  collected: number;
  message: string;
  level: 'info' | 'success' | 'error';
}

export function App() {
  const { theme, setTheme } = useTheme();
  const { settings } = useSettings();
  const { push } = useToast();

  const [filters, setFilters] = useState<FilterState>(DEFAULT_FILTERS);
  const { filtered, analytics, loading, toggleFavorite, removeAll } = useJobs(filters);

  const [tab, setTab] = useState<Tab>('jobs');
  const [sidebar, setSidebar] = useState(false);
  const [status, setStatus] = useState<Status>({ running: false, collected: 0, message: '', level: 'info' });

  // Subscribe to background status broadcasts + clear the "new" badge on open.
  useEffect(() => {
    void sendRuntimeMessage<{ running: boolean }>({ type: 'GET_STATE' }).then((s) =>
      setStatus((prev) => ({ ...prev, running: !!s?.running })),
    );
    const listener = (msg: RuntimeMessage) => {
      if (msg.type === 'STATUS') {
        setStatus({ running: msg.running, collected: msg.collected, message: msg.message, level: msg.level });
        if (msg.level === 'success') push(msg.message, 'success');
        if (msg.level === 'error') push(msg.message, 'error');
      }
    };
    chrome.runtime.onMessage.addListener(listener);
    return () => chrome.runtime.onMessage.removeListener(listener);
  }, [push]);

  const patchFilters = useCallback((patch: Partial<FilterState>) => setFilters((f) => ({ ...f, ...patch })), []);

  const handleExport = useCallback(
    async (format: 'csv' | 'json' | 'xlsx') => {
      try {
        await exportJobs(filtered, format);
        push(`Exported ${filtered.length} jobs to ${format.toUpperCase()}.`, 'success');
      } catch (e) {
        push(e instanceof Error ? e.message : 'Export failed.', 'error');
      }
    },
    [filtered, push],
  );

  const handleSaveSearch = useCallback(async () => {
    const name = filters.query || filters.includeKeywords.join(', ') || 'Untitled search';
    await saveSavedSearch({ id: `${Date.now()}`, name, url: '', filters, createdAt: Date.now() });
    push('Search saved.', 'success');
  }, [filters, push]);

  const handleClear = useCallback(async () => {
    await removeAll();
    push('Cleared all jobs.', 'info');
    setSidebar(false);
  }, [removeAll, push]);

  const cancelScrape = useCallback(() => void sendRuntimeMessage({ type: 'CANCEL_SCRAPE' }), []);

  return (
    <div className="relative flex h-full flex-col">
      {/* Header */}
      <header className="flex items-center justify-between border-b border-slate-200 px-3 py-2 dark:border-slate-800">
        <div className="flex items-center gap-2">
          <span className="flex h-6 w-6 items-center justify-center rounded-md bg-brand-600 text-xs font-bold text-white">J</span>
          <h1 className="text-sm font-semibold">Job Feed Scraper AI</h1>
        </div>
        <div className="flex items-center gap-1">
          <button
            onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
            className="btn-ghost px-2"
            title="Toggle theme"
          >
            {theme === 'dark' ? '☀' : '🌙'}
          </button>
          <button onClick={() => chrome.runtime.openOptionsPage()} className="btn-ghost px-2" title="Settings">
            ⚙
          </button>
        </div>
      </header>

      <ScrapeBar defaults={settings.defaultScrape} running={status.running} />
      <ProgressBar
        running={status.running}
        collected={status.collected}
        message={status.message}
        level={status.level}
        onCancel={cancelScrape}
      />

      {/* Tabs */}
      <nav className="flex border-b border-slate-200 text-sm dark:border-slate-800">
        {(['jobs', 'dashboard', 'logs'] as Tab[]).map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={[
              'flex-1 py-2 capitalize',
              tab === t
                ? 'border-b-2 border-brand-600 font-medium text-brand-600 dark:text-brand-400'
                : 'text-slate-500 hover:text-slate-700 dark:hover:text-slate-300',
            ].join(' ')}
          >
            {t === 'jobs' ? `Jobs (${filtered.length})` : t}
          </button>
        ))}
      </nav>

      {tab === 'jobs' && (
        <SearchBar
          filters={filters}
          resultCount={filtered.length}
          onChange={patchFilters}
          onToggleSidebar={() => setSidebar(true)}
          onExport={handleExport}
        />
      )}

      {/* Body */}
      <main className="scroll-area flex-1 overflow-y-auto">
        {tab === 'jobs' && <JobList jobs={filtered} loading={loading} onToggleFavorite={toggleFavorite} />}
        {tab === 'dashboard' && <Dashboard analytics={analytics} />}
        {tab === 'logs' && <LogsPanel />}
      </main>

      <FilterSidebar
        open={sidebar}
        filters={filters}
        onChange={patchFilters}
        onClose={() => setSidebar(false)}
        onExport={handleExport}
        onSaveSearch={handleSaveSearch}
        onClearJobs={handleClear}
      />
    </div>
  );
}
