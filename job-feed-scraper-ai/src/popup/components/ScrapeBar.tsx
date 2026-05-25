import { useState } from 'react';
import type { ScrapeOptions } from '@/types';
import { validateUrl } from '@/lib/url-utils';
import { sendRuntimeMessage } from '@/lib/messaging';
import { useToast } from '@/hooks/useToast';

interface Props {
  defaults: ScrapeOptions;
  running: boolean;
}

/** Top input: target URL + scrape trigger + quick options. */
export function ScrapeBar({ defaults, running }: Props) {
  const { push } = useToast();
  const [url, setUrl] = useState('');
  const [useActiveTab, setUseActiveTab] = useState(false);
  const [keywords, setKeywords] = useState(defaults.keywords.join(', '));
  const [enrichWithAi, setEnrichWithAi] = useState(defaults.enrichWithAi);
  const [infiniteScroll, setInfiniteScroll] = useState(defaults.infiniteScroll);

  const start = async () => {
    if (!useActiveTab) {
      const check = validateUrl(url);
      if (!check.ok) {
        push(check.reason ?? 'Invalid URL.', 'error');
        return;
      }
    }
    const options: ScrapeOptions = {
      ...defaults,
      keywords: keywords.split(',').map((k) => k.trim()).filter(Boolean),
      enrichWithAi,
      infiniteScroll,
    };
    const res = await sendRuntimeMessage<{ ok: boolean; error?: string }>({
      type: 'START_SCRAPE',
      url: useActiveTab ? 'active' : url,
      options,
      useActiveTab,
    });
    if (res?.ok) push(infiniteScroll ? 'Infinite scrape started — hit Stop when done.' : 'Scraping started…', 'info');
    else push(res?.error ?? 'Failed to start scrape.', 'error');
  };

  const stop = async () => {
    await sendRuntimeMessage({ type: 'CANCEL_SCRAPE' });
    push('Stopping scrape…', 'info');
  };

  return (
    <div className="space-y-2 border-b border-slate-200 p-3 dark:border-slate-800">
      <div className="flex gap-2">
        <input
          className="input"
          placeholder="https://www.linkedin.com/jobs/search/?keywords=react"
          value={url}
          disabled={useActiveTab || running}
          onChange={(e) => setUrl(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && !running && void start()}
        />
        {running ? (
          <button
            onClick={() => void stop()}
            className="btn shrink-0 bg-rose-600 text-white hover:bg-rose-700"
          >
            ■ Stop
          </button>
        ) : (
          <button onClick={() => void start()} className="btn-primary shrink-0">
            Scrape
          </button>
        )}
      </div>

      <input
        className="input"
        placeholder="Keywords to tag matches (comma separated): react, php, ai…"
        value={keywords}
        onChange={(e) => setKeywords(e.target.value)}
      />

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600 dark:text-slate-400">
        <label className="flex items-center gap-1.5">
          <input type="checkbox" checked={infiniteScroll} disabled={running} onChange={(e) => setInfiniteScroll(e.target.checked)} />
          Infinite scroll
        </label>
        <label className="flex items-center gap-1.5">
          <input type="checkbox" checked={useActiveTab} disabled={running} onChange={(e) => setUseActiveTab(e.target.checked)} />
          Use current tab
        </label>
        <label className="flex items-center gap-1.5">
          <input type="checkbox" checked={enrichWithAi} disabled={running} onChange={(e) => setEnrichWithAi(e.target.checked)} />
          AI enrich
        </label>
      </div>
    </div>
  );
}
