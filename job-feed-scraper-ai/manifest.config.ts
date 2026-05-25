import { defineManifest } from '@crxjs/vite-plugin';
import pkg from './package.json';

/**
 * Manifest V3 definition.
 *
 * Permission strategy (least privilege):
 *  - `host_permissions` only declares the well-known job sites that ship with a
 *    dedicated parser, so their content script is auto-injected.
 *  - For *arbitrary* user-supplied URLs we DO NOT request broad host access up
 *    front. Instead `optional_host_permissions` lets the background request the
 *    specific origin at runtime (see lib/tab-manager.ts) right before injecting.
 *  - `activeTab` covers the "scrape the page I'm currently looking at" flow
 *    without any persistent host grant.
 */
export default defineManifest({
  manifest_version: 3,
  name: 'Job Feed Scraper AI',
  version: pkg.version,
  description: pkg.description,

  action: {
    default_popup: 'src/popup/index.html',
    default_title: 'Job Feed Scraper AI',
  },
  options_page: 'src/options/index.html',

  background: {
    service_worker: 'src/background/service-worker.ts',
    type: 'module',
  },

  // Auto-injected content scripts for sites that have a tuned parser.
  content_scripts: [
    {
      matches: [
        '*://*.linkedin.com/*',
        '*://*.indeed.com/*',
        '*://*.glassdoor.com/*',
      ],
      js: ['src/content/content-script.ts'],
      run_at: 'document_idle',
      all_frames: false,
    },
  ],

  permissions: [
    'storage',
    'tabs',
    'scripting',
    'alarms',
    'notifications',
    'activeTab',
  ],

  host_permissions: [
    '*://*.linkedin.com/*',
    '*://*.indeed.com/*',
    '*://*.glassdoor.com/*',
  ],

  // Requested on demand for any other public job page the user enters.
  optional_host_permissions: ['http://*/*', 'https://*/*'],
});
