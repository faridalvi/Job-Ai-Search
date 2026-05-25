import type { AiSettings, AiTag, Job, JobAiEnrichment } from '@/types';
import { SKILL_LEXICON, TAG_RULES } from '@/constants';

/**
 * Optional AI enrichment layer.
 *
 * Two engines, same interface:
 *  - `local`  : zero-dependency heuristics (skills lexicon + tag rules +
 *               keyword overlap). Always available, no key, no network.
 *  - `remote` : calls OpenAI / Anthropic with the user's own API key (stored in
 *               settings) for a higher-quality summary. Falls back to local on
 *               any failure so enrichment never hard-blocks scraping.
 */

const ALL_TAGS = Object.keys(TAG_RULES) as AiTag[];

/* ----------------------------- Local heuristics ----------------------------- */

export function extractSkills(text: string): string[] {
  const hay = text.toLowerCase();
  const found = new Set<string>();
  for (const skill of SKILL_LEXICON) {
    // word-ish boundary match to avoid "go" matching "google"
    const re = new RegExp(`(^|[^a-z0-9+#.])${escapeRe(skill)}([^a-z0-9+#.]|$)`, 'i');
    if (re.test(hay)) found.add(skill);
  }
  return [...found];
}

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function inferTagsDetailed(text: string): AiTag[] {
  const hay = text.toLowerCase();
  const tags = ALL_TAGS.filter((tag) => TAG_RULES[tag].some((w) => hay.includes(w)));
  return tags.length ? tags : ['other'];
}

/** 0–100 score: how well the job text overlaps the user's keywords. */
export function matchScore(text: string, keywords: string[]): number {
  if (!keywords.length) return 0;
  const hay = text.toLowerCase();
  const hits = keywords.filter((k) => k && hay.includes(k.toLowerCase())).length;
  return Math.round((hits / keywords.length) * 100);
}

function localSummary(job: Job): string {
  const bits = [
    job.title && `${job.title}`,
    job.company && `at ${job.company}`,
    job.location && `in ${job.location}`,
    job.workMode !== 'unknown' && `(${job.workMode})`,
  ].filter(Boolean);
  const skills = job.skills.slice(0, 6).join(', ');
  return `${bits.join(' ')}.${skills ? ` Key skills: ${skills}.` : ''}`;
}

export function enrichLocal(job: Job, keywords: string[]): JobAiEnrichment {
  const text = `${job.title} ${job.skills.join(' ')} ${job.description}`;
  const extracted = job.skills.length ? job.skills : extractSkills(text);
  return {
    summary: localSummary(job),
    extractedSkills: extracted,
    matchScore: matchScore(text, keywords),
    tags: inferTagsDetailed(text),
    engine: 'local',
  };
}

/* ----------------------------- Remote LLM ----------------------------- */

interface RemoteResult {
  summary: string;
  skills: string[];
  tags: AiTag[];
}

async function callRemote(job: Job, ai: AiSettings): Promise<RemoteResult> {
  const prompt =
    `Summarize this job in 2 concise sentences, then list its key technical skills and ` +
    `classify it into tags from this set: ${ALL_TAGS.join(', ')}.\n` +
    `Return strict JSON: {"summary": string, "skills": string[], "tags": string[]}.\n\n` +
    `Title: ${job.title}\nCompany: ${job.company}\nDescription:\n${job.description.slice(0, 6000)}`;

  if (ai.provider === 'openai') {
    const res = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${ai.apiKey}` },
      body: JSON.stringify({
        model: ai.model || 'gpt-4o-mini',
        messages: [{ role: 'user', content: prompt }],
        response_format: { type: 'json_object' },
        temperature: 0.2,
      }),
    });
    if (!res.ok) throw new Error(`OpenAI ${res.status}`);
    const data = await res.json();
    return JSON.parse(data.choices[0].message.content) as RemoteResult;
  }

  if (ai.provider === 'anthropic') {
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': ai.apiKey,
        'anthropic-version': '2023-06-01',
        'anthropic-dangerous-direct-browser-access': 'true',
      },
      body: JSON.stringify({
        model: ai.model || 'claude-haiku-4-5-20251001',
        max_tokens: 512,
        messages: [{ role: 'user', content: `${prompt}\nReply with ONLY the JSON.` }],
      }),
    });
    if (!res.ok) throw new Error(`Anthropic ${res.status}`);
    const data = await res.json();
    const txt: string = data.content?.[0]?.text ?? '{}';
    const json = txt.slice(txt.indexOf('{'), txt.lastIndexOf('}') + 1);
    return JSON.parse(json) as RemoteResult;
  }

  throw new Error('No remote AI provider configured.');
}

/**
 * Public entry point. Picks remote when configured + keyed, otherwise local,
 * and degrades gracefully to local on any remote error.
 */
export async function enrichJob(job: Job, ai: AiSettings, keywords: string[]): Promise<JobAiEnrichment> {
  if (!ai.enabled || ai.provider === 'none' || !ai.apiKey) {
    return enrichLocal(job, keywords);
  }
  try {
    const remote = await callRemote(job, ai);
    const text = `${job.title} ${remote.skills.join(' ')} ${job.description}`;
    return {
      summary: remote.summary || localSummary(job),
      extractedSkills: remote.skills?.length ? remote.skills : extractSkills(text),
      matchScore: matchScore(text, keywords),
      tags: (remote.tags?.filter((t) => ALL_TAGS.includes(t)) as AiTag[]) ?? inferTagsDetailed(text),
      engine: 'remote',
    };
  } catch {
    return enrichLocal(job, keywords);
  }
}
