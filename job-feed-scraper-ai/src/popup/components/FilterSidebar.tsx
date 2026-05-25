import { useEffect, useState } from 'react';
import type { DatePreset, FilterState, KeywordPreset } from '@/types';
import { getKeywordPresets } from '@/lib/storage';

interface Props {
  open: boolean;
  filters: FilterState;
  onChange: (patch: Partial<FilterState>) => void;
  onClose: () => void;
  onExport: (format: 'csv' | 'json' | 'xlsx') => void;
  onSaveSearch: () => void;
  onClearJobs: () => void;
}

const DATE_PRESETS: Array<{ value: DatePreset; label: string }> = [
  { value: 'any', label: 'Any' },
  { value: 'today', label: 'Today' },
  { value: '24h', label: '24h' },
  { value: '7d', label: '7 days' },
  { value: '30d', label: '30 days' },
];

/** A small chips editor for a keyword array. */
function KeywordInput({ value, onChange, placeholder }: { value: string[]; onChange: (v: string[]) => void; placeholder: string }) {
  const [draft, setDraft] = useState('');
  const add = () => {
    const parts = draft.split(',').map((s) => s.trim()).filter(Boolean);
    if (parts.length) onChange([...new Set([...value, ...parts])]);
    setDraft('');
  };
  return (
    <div>
      <div className="flex flex-wrap gap-1">
        {value.map((k) => (
          <span key={k} className="chip">
            {k}
            <button onClick={() => onChange(value.filter((x) => x !== k))} className="ml-0.5 text-slate-400 hover:text-rose-500">
              ×
            </button>
          </span>
        ))}
      </div>
      <input
        className="input mt-1"
        placeholder={placeholder}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => (e.key === 'Enter' || e.key === ',') && (e.preventDefault(), add())}
        onBlur={add}
      />
    </div>
  );
}

/** Slide-over filter panel. */
export function FilterSidebar({ open, filters, onChange, onClose, onExport, onSaveSearch, onClearJobs }: Props) {
  const [presets, setPresets] = useState<KeywordPreset[]>([]);

  useEffect(() => {
    if (open) void getKeywordPresets().then(setPresets);
  }, [open]);

  if (!open) return null;

  return (
    <div className="absolute inset-0 z-40 flex">
      <div className="flex-1 bg-black/30" onClick={onClose} />
      <aside className="scroll-area flex w-80 max-w-[85%] flex-col gap-4 overflow-y-auto bg-white p-4 shadow-xl dark:bg-slate-900">
        <div className="flex items-center justify-between">
          <h2 className="font-semibold">Filters</h2>
          <button onClick={onClose} className="btn-ghost px-2">✕</button>
        </div>

        <section>
          <label className="mb-1 block text-xs font-semibold uppercase text-slate-400">Include keywords</label>
          <KeywordInput value={filters.includeKeywords} onChange={(v) => onChange({ includeKeywords: v })} placeholder="add keyword + Enter" />
          <div className="mt-1 flex gap-1 text-xs">
            {(['any', 'all'] as const).map((m) => (
              <button
                key={m}
                onClick={() => onChange({ includeMode: m })}
                className={filters.includeMode === m ? 'btn-primary px-2 py-0.5' : 'btn-outline px-2 py-0.5'}
              >
                match {m}
              </button>
            ))}
          </div>
        </section>

        {presets.length > 0 && (
          <section>
            <label className="mb-1 block text-xs font-semibold uppercase text-slate-400">Presets</label>
            <div className="flex flex-wrap gap-1">
              {presets.map((p) => (
                <button key={p.id} onClick={() => onChange({ includeKeywords: p.keywords })} className="btn-outline px-2 py-0.5 text-xs">
                  {p.name}
                </button>
              ))}
            </div>
          </section>
        )}

        <section>
          <label className="mb-1 block text-xs font-semibold uppercase text-slate-400">Exclude keywords</label>
          <KeywordInput value={filters.excludeKeywords} onChange={(v) => onChange({ excludeKeywords: v })} placeholder="exclude + Enter" />
        </section>

        <section>
          <label className="mb-1 block text-xs font-semibold uppercase text-slate-400">Posted</label>
          <div className="flex flex-wrap gap-1">
            {DATE_PRESETS.map((d) => (
              <button
                key={d.value}
                onClick={() => onChange({ datePreset: d.value })}
                className={filters.datePreset === d.value ? 'btn-primary px-2 py-0.5 text-xs' : 'btn-outline px-2 py-0.5 text-xs'}
              >
                {d.label}
              </button>
            ))}
          </div>
        </section>

        <section className="space-y-2 text-sm">
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={filters.remoteOnly} onChange={(e) => onChange({ remoteOnly: e.target.checked })} />
            Remote only
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={filters.favoritesOnly} onChange={(e) => onChange({ favoritesOnly: e.target.checked })} />
            Favorites only
          </label>
        </section>

        <section>
          <label className="mb-1 block text-xs font-semibold uppercase text-slate-400">Export results</label>
          <div className="flex gap-2">
            <button onClick={() => onExport('csv')} className="btn-outline flex-1 text-xs">CSV</button>
            <button onClick={() => onExport('json')} className="btn-outline flex-1 text-xs">JSON</button>
            <button onClick={() => onExport('xlsx')} className="btn-outline flex-1 text-xs">Excel</button>
          </div>
        </section>

        <div className="mt-auto flex gap-2 border-t border-slate-200 pt-3 dark:border-slate-800">
          <button onClick={onSaveSearch} className="btn-outline flex-1 text-xs">Save search</button>
          <button onClick={onClearJobs} className="btn-ghost flex-1 text-xs text-rose-500">Clear all jobs</button>
        </div>
      </aside>
    </div>
  );
}
