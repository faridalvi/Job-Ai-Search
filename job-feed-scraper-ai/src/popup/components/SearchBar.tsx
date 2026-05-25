import { useState } from 'react';
import type { FilterState, SortKey } from '@/types';

interface Props {
  filters: FilterState;
  resultCount: number;
  onChange: (patch: Partial<FilterState>) => void;
  onToggleSidebar: () => void;
  onExport: (format: 'csv' | 'json' | 'xlsx') => void;
}

const SORTS: Array<{ value: SortKey; label: string }> = [
  { value: 'newest', label: 'Newest' },
  { value: 'oldest', label: 'Oldest' },
  { value: 'company', label: 'Company' },
  { value: 'salary', label: 'Salary' },
  { value: 'relevance', label: 'Relevance' },
];

/** Free-text search + sort + quick export + filter-sidebar toggle. */
export function SearchBar({ filters, resultCount, onChange, onToggleSidebar, onExport }: Props) {
  const [exportOpen, setExportOpen] = useState(false);

  const doExport = (format: 'csv' | 'json' | 'xlsx') => {
    setExportOpen(false);
    onExport(format);
  };

  return (
    <div className="flex items-center gap-2 border-b border-slate-200 px-3 py-2 dark:border-slate-800">
      <input
        className="input"
        placeholder={`Search ${resultCount} jobs…`}
        value={filters.query}
        onChange={(e) => onChange({ query: e.target.value })}
      />
      <select
        className="input w-auto"
        value={filters.sort}
        onChange={(e) => onChange({ sort: e.target.value as SortKey })}
        title="Sort by"
      >
        {SORTS.map((s) => (
          <option key={s.value} value={s.value}>
            {s.label}
          </option>
        ))}
      </select>

      {/* Quick export (downloads the currently filtered jobs) */}
      <div className="relative shrink-0">
        <button
          onClick={() => setExportOpen((o) => !o)}
          disabled={resultCount === 0}
          className="btn-outline px-2"
          title="Download jobs"
        >
          ⤓
        </button>
        {exportOpen && (
          <>
            <div className="fixed inset-0 z-10" onClick={() => setExportOpen(false)} />
            <div className="absolute right-0 z-20 mt-1 w-32 overflow-hidden rounded-lg border border-slate-200 bg-white shadow-lg dark:border-slate-700 dark:bg-slate-900">
              <button onClick={() => doExport('csv')} className="block w-full px-3 py-1.5 text-left text-sm hover:bg-slate-100 dark:hover:bg-slate-800">Download CSV</button>
              <button onClick={() => doExport('xlsx')} className="block w-full px-3 py-1.5 text-left text-sm hover:bg-slate-100 dark:hover:bg-slate-800">Download Excel</button>
              <button onClick={() => doExport('json')} className="block w-full px-3 py-1.5 text-left text-sm hover:bg-slate-100 dark:hover:bg-slate-800">Download JSON</button>
            </div>
          </>
        )}
      </div>

      <button onClick={onToggleSidebar} className="btn-outline shrink-0 px-2" title="Filters">
        ⚙
      </button>
    </div>
  );
}
