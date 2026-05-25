import { useState } from 'react';
import type { Job } from '@/types';
import { sendRuntimeMessage } from '@/lib/messaging';

interface Props {
  job: Job;
  onToggleFavorite: (id: string) => void;
}

const WORK_MODE_STYLE: Record<Job['workMode'], string> = {
  remote: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300',
  hybrid: 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300',
  onsite: 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
  unknown: 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400',
};

function relativeTime(ts: number | null): string {
  if (!ts) return '';
  const diff = Date.now() - ts;
  const m = Math.round(diff / 60000);
  if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}h ago`;
  return `${Math.round(h / 24)}d ago`;
}

/** A single job presented as an expandable card. */
export function JobCard({ job, onToggleFavorite }: Props) {
  const [expanded, setExpanded] = useState(false);
  const [enriching, setEnriching] = useState(false);

  const enrich = async () => {
    setEnriching(true);
    try {
      await sendRuntimeMessage({ type: 'ENRICH_JOB', jobId: job.id });
    } finally {
      setEnriching(false);
    }
  };

  return (
    <div className="card animate-fade-in">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <a
            href={job.postUrl ?? job.applyUrl ?? job.sourceUrl}
            target="_blank"
            rel="noreferrer"
            className="block truncate text-sm font-semibold text-brand-700 hover:underline dark:text-brand-300"
            title={job.title}
          >
            {job.title}
          </a>
          <p className="truncate text-xs text-slate-600 dark:text-slate-400">
            {job.company}
            {job.location ? ` · ${job.location}` : ''}
          </p>
          {job.postUrl && (
            <a
              href={job.postUrl}
              target="_blank"
              rel="noreferrer"
              className="mt-0.5 inline-flex items-center gap-0.5 text-[11px] text-brand-600 hover:underline dark:text-brand-400"
              title={job.postUrl}
            >
              ↗ Open post on LinkedIn
            </a>
          )}
        </div>
        <button
          onClick={() => onToggleFavorite(job.id)}
          className="shrink-0 text-lg leading-none"
          title={job.favorite ? 'Unsave' : 'Save'}
          aria-label="Toggle favorite"
        >
          <span className={job.favorite ? 'text-amber-400' : 'text-slate-300 dark:text-slate-600'}>★</span>
        </button>
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        <span className={`chip ${WORK_MODE_STYLE[job.workMode]}`}>{job.workMode}</span>
        {job.salary && <span className="chip">{job.salary}</span>}
        {job.employmentType && <span className="chip">{job.employmentType}</span>}
        {job.postedAt && <span className="chip">{job.postedAt || relativeTime(job.postedAtTs)}</span>}
      </div>

      {job.keywordMatches.length > 0 && (
        <div className="mt-1.5 flex flex-wrap items-center gap-1">
          <span className="text-[10px] uppercase tracking-wide text-slate-400">matched</span>
          {job.keywordMatches.map((k) => (
            <span key={k} className="chip bg-brand-600 text-white dark:bg-brand-600">
              {k}
            </span>
          ))}
        </div>
      )}

      {job.ai && (
        <div className="mt-2 rounded-lg bg-slate-100 p-2 text-xs dark:bg-slate-800/60">
          <div className="mb-1 flex items-center gap-2">
            <span className="font-semibold">AI</span>
            <span className="chip">match {job.ai.matchScore}%</span>
            {job.ai.tags.map((t) => (
              <span key={t} className="chip">{t}</span>
            ))}
          </div>
          <p className="text-slate-600 dark:text-slate-300">{job.ai.summary}</p>
        </div>
      )}

      {expanded && (
        <div className="mt-2 space-y-2 text-xs text-slate-600 dark:text-slate-300">
          {job.skills.length > 0 && (
            <div className="flex flex-wrap gap-1">
              {job.skills.map((s) => (
                <span key={s} className="chip">{s}</span>
              ))}
            </div>
          )}
          {/* Rendered as plain text — scraped content is never injected as HTML. */}
          <p className="max-h-40 overflow-auto whitespace-pre-line rounded bg-slate-50 p-2 dark:bg-slate-900">
            {job.description || 'No description captured.'}
          </p>
          <dl className="grid grid-cols-2 gap-1">
            {job.experienceLevel && <Info label="Experience" value={job.experienceLevel} />}
            {job.lastDate && <Info label="Apply by" value={job.lastDate} />}
            {job.recruiter && <Info label="Recruiter" value={job.recruiter} />}
            {job.companyWebsite && (
              <Info
                label="Website"
                value={
                  <a href={job.companyWebsite} target="_blank" rel="noreferrer" className="text-brand-600 hover:underline">
                    link
                  </a>
                }
              />
            )}
          </dl>
        </div>
      )}

      <div className="mt-2 flex items-center justify-between">
        <button onClick={() => setExpanded((e) => !e)} className="text-xs text-slate-500 hover:underline">
          {expanded ? 'Show less' : 'Show more'}
        </button>
        {!job.ai && (
          <button onClick={enrich} disabled={enriching} className="btn-ghost px-2 py-0.5 text-xs">
            {enriching ? 'Analyzing…' : '✨ AI analyze'}
          </button>
        )}
      </div>
    </div>
  );
}

function Info({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div>
      <dt className="text-[10px] uppercase tracking-wide text-slate-400">{label}</dt>
      <dd className="truncate">{value}</dd>
    </div>
  );
}
