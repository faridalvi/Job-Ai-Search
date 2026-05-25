import type { SiteKind } from '@/types';
import { BaseParser } from './base-parser';

/**
 * Indeed parser. Indeed's result cards live under `.job_seen_beacon` /
 * `.result`, with the title in an `h2.jobTitle > a`. Fallbacks cover the
 * data-testid based markup variant.
 */
export class IndeedParser extends BaseParser {
  readonly site: SiteKind = 'indeed';

  matches(url: string): boolean {
    try {
      return /(^|\.)indeed\./i.test(new URL(url).hostname);
    } catch {
      return false;
    }
  }

  protected cardSelectors = [
    'div.job_seen_beacon',
    'div.cardOutline',
    'a.tapItem',
    'div.result',
    '[data-testid="slider_item"]',
  ];

  protected fieldSelectors = {
    title: ['h2.jobTitle span[title]', 'h2.jobTitle a', 'a.jcs-JobTitle', '[data-testid="jobTitle"]'],
    company: ['[data-testid="company-name"]', 'span.companyName', '.companyName'],
    location: ['[data-testid="text-location"]', 'div.companyLocation', '.companyLocation'],
    link: ['h2.jobTitle a', 'a.jcs-JobTitle', 'a.tapItem', 'a[href*="/rc/clk"]', 'a[href*="jk="]'],
    salary: ['[data-testid="attribute_snippet_testid"]', '.salary-snippet-container', '.estimated-salary', '.metadata.salary-snippet-container'],
    postedAt: ['span.date', '[data-testid="myJobsStateDate"]', '.date'],
    description: ['.job-snippet', '[data-testid="jobsnippet_footer"]', 'div.underShelfFooter'],
  };

  protected detailSelectors = {
    description: ['#jobDescriptionText', '.jobsearch-jobDescriptionText'],
    employmentType: ['[data-testid="jobsearch-OtherJobDetailsContainer"]'],
  };
}
