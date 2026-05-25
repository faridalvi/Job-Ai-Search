interface Props {
  running: boolean;
  collected: number;
  message: string;
  level: 'info' | 'success' | 'error';
  onCancel: () => void;
}

/** Indeterminate-style scraping progress strip with a live count + cancel. */
export function ProgressBar({ running, collected, message, level, onCancel }: Props) {
  if (!running && !message) return null;
  return (
    <div className="border-b border-slate-200 bg-slate-100/80 px-3 py-2 dark:border-slate-800 dark:bg-slate-900/80">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs">
          {running && (
            <span className="h-3 w-3 animate-spin rounded-full border-2 border-brand-500 border-t-transparent" />
          )}
          <span
            className={
              level === 'error'
                ? 'text-rose-600 dark:text-rose-400'
                : level === 'success'
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-slate-600 dark:text-slate-300'
            }
          >
            {message || (running ? 'Scraping…' : '')}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <span className="chip">{collected} found</span>
          {running && (
            <button onClick={onCancel} className="btn px-2 py-0.5 text-xs text-rose-600 hover:bg-rose-100 dark:text-rose-400 dark:hover:bg-rose-950">
              ■ Stop
            </button>
          )}
        </div>
      </div>
      {running && (
        <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
          <div className="h-full w-1/3 animate-[slide-up_1.2s_ease-in-out_infinite] bg-brand-500" />
        </div>
      )}
    </div>
  );
}
