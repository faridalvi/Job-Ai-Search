import type { Job } from '@/types';

/**
 * Sample mock data for development / UI work without scraping a live site.
 *
 * To seed it into the extension, open the popup's devtools console and run:
 *
 *   import('/src/mock/sample-jobs.ts').then(async (m) => {
 *     const { upsertJobs } = await import('/src/lib/storage.ts');
 *     await upsertJobs(m.SAMPLE_JOBS);
 *   });
 *
 * (Or call upsertJobs(SAMPLE_JOBS) from anywhere during development.)
 */
const now = Date.now();
const hours = (n: number) => now - n * 3600_000;

export const SAMPLE_JOBS: Job[] = [
  {
    id: 'li_1001',
    title: 'Senior React Engineer',
    company: 'Acme Cloud',
    location: 'Remote, EU',
    salary: '€70,000 – €95,000',
    postedAt: '3 hours ago',
    postedAtTs: hours(3),
    lastDate: null,
    employmentType: 'Full-time',
    experienceLevel: 'Senior',
    workMode: 'remote',
    skills: ['react', 'typescript', 'nodejs', 'graphql'],
    description:
      'We are looking for a Senior React Engineer to build our next-gen dashboard.\nStack: React, TypeScript, Node.js, GraphQL.\nFully remote within the EU.',
    applyUrl: 'https://www.linkedin.com/jobs/view/1001',
    sourceUrl: 'https://www.linkedin.com/jobs/search/?keywords=react',
    companyWebsite: 'https://acme.example.com',
    recruiter: 'Jane Doe',
    keywordMatches: ['react', 'nodejs'],
    scrapedAt: now,
    site: 'linkedin',
  },
  {
    id: 'indeed_2002',
    title: 'Laravel / PHP Backend Developer',
    company: 'FinServe Ltd',
    location: 'Lahore, Pakistan (Hybrid)',
    salary: 'PKR 250k – 400k / month',
    postedAt: '1 day ago',
    postedAtTs: hours(26),
    lastDate: '2026-06-15',
    employmentType: 'Full-time',
    experienceLevel: 'Mid',
    workMode: 'hybrid',
    skills: ['php', 'laravel', 'mysql', 'redis'],
    description: 'Backend role building fintech APIs with Laravel and MySQL. Hybrid, 3 days in office.',
    applyUrl: 'https://www.indeed.com/viewjob?jk=2002',
    sourceUrl: 'https://www.indeed.com/jobs?q=laravel',
    companyWebsite: null,
    recruiter: null,
    keywordMatches: ['php', 'laravel'],
    scrapedAt: now,
    site: 'indeed',
  },
  {
    id: 'gen_3003',
    title: 'Machine Learning Engineer',
    company: 'DeepData',
    location: 'San Francisco, CA',
    salary: '$160,000 – $210,000',
    postedAt: '5 days ago',
    postedAtTs: hours(120),
    lastDate: null,
    employmentType: 'Full-time',
    experienceLevel: 'Senior',
    workMode: 'onsite',
    skills: ['python', 'pytorch', 'machine learning', 'aws'],
    description: 'Build and ship ML models (PyTorch) at scale on AWS. On-site in SF.',
    applyUrl: 'https://deepdata.example.com/careers/ml-engineer',
    sourceUrl: 'https://deepdata.example.com/careers',
    companyWebsite: 'https://deepdata.example.com',
    recruiter: null,
    keywordMatches: ['python', 'machine learning'],
    scrapedAt: now,
    site: 'generic',
  },
];
