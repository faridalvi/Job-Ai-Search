import { useCallback, useEffect, useMemo, useState } from 'react';
import type { FilterState, Job } from '@/types';
import { STORAGE_KEYS } from '@/constants';
import { clearJobs, getJobs, onStorageChanged, updateJob } from '@/lib/storage';
import { applyFilters, computeAnalytics } from '@/lib/filters';

/**
 * Reactive jobs store hook. Loads jobs from chrome.storage.local and live-updates
 * whenever the background writes new ones. Exposes filtered/sorted views and
 * mutation helpers (favorite toggle, clear).
 */
export function useJobs(filters: FilterState) {
  const [jobs, setJobs] = useState<Job[]>([]);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    const all = await getJobs();
    setJobs(all);
    setLoading(false);
  }, []);

  useEffect(() => {
    void refresh();
    const off = onStorageChanged(STORAGE_KEYS.jobs, () => void refresh());
    return off;
  }, [refresh]);

  const filtered = useMemo(() => applyFilters(jobs, filters), [jobs, filters]);
  const analytics = useMemo(() => computeAnalytics(jobs), [jobs]);

  const toggleFavorite = useCallback(async (id: string) => {
    const job = jobs.find((j) => j.id === id);
    if (!job) return;
    await updateJob(id, { favorite: !job.favorite });
  }, [jobs]);

  const removeAll = useCallback(async () => {
    await clearJobs();
  }, []);

  return { jobs, filtered, analytics, loading, refresh, toggleFavorite, removeAll };
}
