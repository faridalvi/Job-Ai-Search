import * as XLSX from 'xlsx';
import type { ExportRecord, Job } from '@/types';
import { csvEscape } from './sanitize';
import { addExportRecord } from './storage';

/**
 * Export scraped jobs to CSV / JSON / Excel.
 *
 * Runs in the popup (a DOM context) so we can trigger a download via an
 * object URL. Each successful export is recorded in the export history.
 */

const COLUMNS: Array<{ key: keyof Job; label: string }> = [
  { key: 'title', label: 'Title' },
  { key: 'company', label: 'Company' },
  { key: 'location', label: 'Location' },
  { key: 'workMode', label: 'Work Mode' },
  { key: 'salary', label: 'Salary' },
  { key: 'employmentType', label: 'Employment Type' },
  { key: 'experienceLevel', label: 'Experience' },
  { key: 'postedAt', label: 'Posted' },
  { key: 'lastDate', label: 'Apply By' },
  { key: 'skills', label: 'Skills' },
  { key: 'applyUrl', label: 'Apply URL' },
  { key: 'postUrl', label: 'Post URL' },
  { key: 'companyWebsite', label: 'Company Website' },
  { key: 'recruiter', label: 'Recruiter' },
  { key: 'sourceUrl', label: 'Source' },
  { key: 'keywordMatches', label: 'Keyword Matches' },
];

function cell(job: Job, key: keyof Job): string {
  const v = job[key];
  if (Array.isArray(v)) return v.join('; ');
  if (v == null) return '';
  if (typeof v === 'object') return JSON.stringify(v);
  return String(v);
}

function timestampedName(ext: string): string {
  const d = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  return `jobs-${d}.${ext}`;
}

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Revoke after the click has been processed.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function record(format: ExportRecord['format'], count: number, filename: string): Promise<void> {
  await addExportRecord({
    id: `${Date.now()}`,
    format,
    count,
    filename,
    createdAt: Date.now(),
  });
}

export async function exportCsv(jobs: Job[]): Promise<void> {
  const header = COLUMNS.map((c) => csvEscape(c.label)).join(',');
  const rows = jobs.map((job) => COLUMNS.map((c) => csvEscape(cell(job, c.key))).join(','));
  const csv = [header, ...rows].join('\r\n');
  const filename = timestampedName('csv');
  triggerDownload(new Blob([csv], { type: 'text/csv;charset=utf-8;' }), filename);
  await record('csv', jobs.length, filename);
}

export async function exportJson(jobs: Job[]): Promise<void> {
  const filename = timestampedName('json');
  triggerDownload(new Blob([JSON.stringify(jobs, null, 2)], { type: 'application/json' }), filename);
  await record('json', jobs.length, filename);
}

export async function exportXlsx(jobs: Job[]): Promise<void> {
  const data = jobs.map((job) => {
    const row: Record<string, string> = {};
    for (const c of COLUMNS) row[c.label] = cell(job, c.key);
    return row;
  });
  const ws = XLSX.utils.json_to_sheet(data);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Jobs');
  const filename = timestampedName('xlsx');
  const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  triggerDownload(
    new Blob([out], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }),
    filename,
  );
  await record('xlsx', jobs.length, filename);
}

export async function exportJobs(jobs: Job[], format: ExportRecord['format']): Promise<void> {
  if (!jobs.length) throw new Error('Nothing to export — no jobs match the current filters.');
  if (format === 'csv') return exportCsv(jobs);
  if (format === 'json') return exportJson(jobs);
  return exportXlsx(jobs);
}
