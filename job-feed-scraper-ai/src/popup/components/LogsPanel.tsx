import { useEffect, useState } from 'react';
import type { LogEntry } from '@/types';
import { STORAGE_KEYS } from '@/constants';
import { clearLogs, getLogs, onStorageChanged } from '@/lib/storage';

const LEVEL_STYLE: Record<LogEntry['level'], string> = {
  info: 'text-slate-500',
  warn: 'text-amber-500',
  error: 'text-rose-500',
  success: 'text-emerald-500',
};

/** Live-updating scraping activity log. */
export function LogsPanel() {
  const [logs, setLogs] = useState<LogEntry[]>([]);

  useEffect(() => {
    const load = () => void getLogs().then(setLogs);
    load();
    return onStorageChanged(STORAGE_KEYS.logs, load);
  }, []);

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b border-slate-200 px-3 py-2 dark:border-slate-800">
        <span className="text-xs font-semibold uppercase text-slate-400">Activity log</span>
        <button onClick={() => void clearLogs()} className="btn-ghost px-2 py-0.5 text-xs">Clear</button>
      </div>
      <div className="scroll-area flex-1 overflow-y-auto p-3 font-mono text-[11px] leading-relaxed">
        {logs.length === 0 && <p className="text-slate-400">No activity yet.</p>}
        {logs.map((l) => (
          <div key={l.id} className="flex gap-2">
            <span className="shrink-0 text-slate-400">{new Date(l.ts).toLocaleTimeString()}</span>
            <span className={`shrink-0 uppercase ${LEVEL_STYLE[l.level]}`}>{l.level}</span>
            <span className="break-all">{l.message}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
