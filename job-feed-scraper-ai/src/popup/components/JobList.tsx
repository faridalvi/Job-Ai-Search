import { useState } from 'react';
import type { Job } from '@/types';
import { JobCard } from './JobCard';

interface Props {
  jobs: Job[];
  loading: boolean;
  onToggleFavorite: (id: string) => void;
}

const PAGE_SIZE = 25;

/** Paginated list of job cards with empty/loading states. */
export function JobList({ jobs, loading, onToggleFavorite }: Props) {
  const [page, setPage] = useState(1);
  const visible = jobs.slice(0, page * PAGE_SIZE);
  const hasMore = visible.length < jobs.length;

  if (loading) {
    return (
      <div className="space-y-2 p-3">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="h-24 animate-pulse rounded-xl bg-slate-200 dark:bg-slate-800" />
        ))}
      </div>
    );
  }

  if (!jobs.length) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-2 p-8 text-center text-sm text-slate-500">
        <span className="text-3xl">🗂️</span>
        <p>No jobs yet. Enter a URL above and hit <b>Scrape</b>, or adjust your filters.</p>
      </div>
    );
  }

  return (
    <div className="space-y-2 p-3">
      {visible.map((job) => (
        <JobCard key={job.id} job={job} onToggleFavorite={onToggleFavorite} />
      ))}
      {hasMore && (
        <button onClick={() => setPage((p) => p + 1)} className="btn-outline w-full">
          Load more ({jobs.length - visible.length} remaining)
        </button>
      )}
    </div>
  );
}
