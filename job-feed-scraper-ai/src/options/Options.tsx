import { useEffect, useState } from 'react';
import type { ExportRecord, KeywordPreset, SavedSearch } from '@/types';
import { useSettings } from '@/hooks/useSettings';
import { useTheme } from '@/hooks/useTheme';
import {
  deleteKeywordPreset,
  deleteSavedSearch,
  getExportHistory,
  getKeywordPresets,
  getSavedSearches,
  saveKeywordPreset,
} from '@/lib/storage';

/** Full settings / management page (chrome://extensions → Options). */
export function Options() {
  const { settings, update } = useSettings();
  const { setTheme } = useTheme();

  const [presets, setPresets] = useState<KeywordPreset[]>([]);
  const [searches, setSearches] = useState<SavedSearch[]>([]);
  const [history, setHistory] = useState<ExportRecord[]>([]);
  const [newPreset, setNewPreset] = useState({ name: '', keywords: '' });
  const [saved, setSaved] = useState(false);

  const reload = () => {
    void getKeywordPresets().then(setPresets);
    void getSavedSearches().then(setSearches);
    void getExportHistory().then(setHistory);
  };
  useEffect(reload, []);

  const flash = () => {
    setSaved(true);
    setTimeout(() => setSaved(false), 1500);
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6 p-6">
      <header className="flex items-center justify-between">
        <h1 className="text-xl font-bold">Job Feed Scraper AI — Settings</h1>
        {saved && <span className="chip bg-emerald-100 text-emerald-700">Saved ✓</span>}
      </header>

      {/* Appearance */}
      <Section title="Appearance">
        <Field label="Theme">
          <select
            className="input w-48"
            value={settings.theme}
            onChange={(e) => { setTheme(e.target.value as typeof settings.theme); flash(); }}
          >
            <option value="system">System</option>
            <option value="light">Light</option>
            <option value="dark">Dark</option>
          </select>
        </Field>
      </Section>

      {/* Default scrape */}
      <Section title="Default scrape behavior">
        <Field label="Infinite scroll (scrape until end of feed or you hit Stop)">
          <input type="checkbox" checked={settings.defaultScrape.infiniteScroll}
            onChange={(e) => { void update({ defaultScrape: { ...settings.defaultScrape, infiniteScroll: e.target.checked } }); flash(); }} />
        </Field>
        <Field label="Max jobs per run (ignored when infinite scroll is on)">
          <input type="number" min={1} className="input w-32" value={settings.defaultScrape.maxJobs}
            onChange={(e) => { void update({ defaultScrape: { ...settings.defaultScrape, maxJobs: Number(e.target.value) } }); flash(); }} />
        </Field>
        <Field label="Max scroll passes (ignored when infinite scroll is on)">
          <input type="number" min={1} className="input w-32" value={settings.defaultScrape.maxScrolls}
            onChange={(e) => { void update({ defaultScrape: { ...settings.defaultScrape, maxScrolls: Number(e.target.value) } }); flash(); }} />
        </Field>
        <Field label="Human-like delays (LinkedIn-safe)">
          <input type="checkbox" checked={settings.defaultScrape.humanLike}
            onChange={(e) => { void update({ defaultScrape: { ...settings.defaultScrape, humanLike: e.target.checked } }); flash(); }} />
        </Field>
      </Section>

      {/* Auto-scrape */}
      <Section title="Scheduled auto-scrape">
        <Field label="Interval (minutes, 0 = off)">
          <input type="number" min={0} className="input w-32" value={settings.autoScrapeMinutes}
            onChange={(e) => { void update({ autoScrapeMinutes: Number(e.target.value) }); flash(); }} />
        </Field>
        <Field label="URLs to refresh (one per line)">
          <textarea className="input h-24 font-mono text-xs" value={settings.autoScrapeUrls.join('\n')}
            onChange={(e) => { void update({ autoScrapeUrls: e.target.value.split('\n').map((s) => s.trim()).filter(Boolean) }); flash(); }} />
        </Field>
      </Section>

      {/* Notifications */}
      <Section title="Notifications & alerts">
        <Field label="Notify when new jobs are found">
          <input type="checkbox" checked={settings.notifyOnNew}
            onChange={(e) => { void update({ notifyOnNew: e.target.checked }); flash(); }} />
        </Field>
        <Field label="Keyword alerts (only notify when matched, comma separated)">
          <input className="input" value={settings.keywordAlerts.join(', ')}
            onChange={(e) => { void update({ keywordAlerts: e.target.value.split(',').map((s) => s.trim()).filter(Boolean) }); flash(); }} />
        </Field>
      </Section>

      {/* AI */}
      <Section title="AI enrichment (optional)">
        <p className="text-sm text-slate-500">
          Without a key, a built-in local heuristic engine handles skill extraction, tagging and match scores.
          Add your own API key for higher-quality summaries. Keys are stored only in chrome.storage.local on this device.
        </p>
        <Field label="Enable remote AI">
          <input type="checkbox" checked={settings.ai.enabled}
            onChange={(e) => { void update({ ai: { ...settings.ai, enabled: e.target.checked } }); flash(); }} />
        </Field>
        <Field label="Provider">
          <select className="input w-48" value={settings.ai.provider}
            onChange={(e) => { void update({ ai: { ...settings.ai, provider: e.target.value as typeof settings.ai.provider } }); flash(); }}>
            <option value="none">None (local only)</option>
            <option value="openai">OpenAI</option>
            <option value="anthropic">Anthropic</option>
          </select>
        </Field>
        <Field label="Model">
          <input className="input w-64" value={settings.ai.model}
            onChange={(e) => { void update({ ai: { ...settings.ai, model: e.target.value } }); flash(); }} />
        </Field>
        <Field label="API key">
          <input type="password" className="input" placeholder="sk-…" value={settings.ai.apiKey}
            onChange={(e) => { void update({ ai: { ...settings.ai, apiKey: e.target.value } }); flash(); }} />
        </Field>
      </Section>

      {/* Keyword presets */}
      <Section title="Keyword presets">
        <ul className="space-y-1">
          {presets.map((p) => (
            <li key={p.id} className="flex items-center justify-between rounded border border-slate-200 px-3 py-1.5 text-sm dark:border-slate-800">
              <span><b>{p.name}</b> — {p.keywords.join(', ')}</span>
              <button onClick={() => void deleteKeywordPreset(p.id).then(reload)} className="text-rose-500">Delete</button>
            </li>
          ))}
        </ul>
        <div className="mt-2 flex gap-2">
          <input className="input w-40" placeholder="Preset name" value={newPreset.name}
            onChange={(e) => setNewPreset((s) => ({ ...s, name: e.target.value }))} />
          <input className="input flex-1" placeholder="react, node, ai…" value={newPreset.keywords}
            onChange={(e) => setNewPreset((s) => ({ ...s, keywords: e.target.value }))} />
          <button className="btn-primary"
            onClick={() => {
              if (!newPreset.name.trim()) return;
              void saveKeywordPreset({
                id: `${Date.now()}`,
                name: newPreset.name.trim(),
                keywords: newPreset.keywords.split(',').map((s) => s.trim()).filter(Boolean),
              }).then(() => { setNewPreset({ name: '', keywords: '' }); reload(); });
            }}>
            Add
          </button>
        </div>
      </Section>

      {/* Saved searches */}
      <Section title="Saved searches">
        {searches.length === 0 && <p className="text-sm text-slate-400">None yet.</p>}
        <ul className="space-y-1">
          {searches.map((s) => (
            <li key={s.id} className="flex items-center justify-between rounded border border-slate-200 px-3 py-1.5 text-sm dark:border-slate-800">
              <span>{s.name}</span>
              <button onClick={() => void deleteSavedSearch(s.id).then(reload)} className="text-rose-500">Delete</button>
            </li>
          ))}
        </ul>
      </Section>

      {/* Export history */}
      <Section title="Export history">
        {history.length === 0 && <p className="text-sm text-slate-400">No exports yet.</p>}
        <ul className="space-y-1 text-sm">
          {history.map((h) => (
            <li key={h.id} className="flex justify-between rounded border border-slate-200 px-3 py-1.5 dark:border-slate-800">
              <span>{h.filename}</span>
              <span className="text-slate-400">{h.count} jobs · {new Date(h.createdAt).toLocaleString()}</span>
            </li>
          ))}
        </ul>
      </Section>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="card space-y-3">
      <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-400">{title}</h2>
      {children}
    </section>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1 text-sm sm:flex-row sm:items-center sm:justify-between">
      <span className="text-slate-600 dark:text-slate-300">{label}</span>
      <div>{children}</div>
    </label>
  );
}
