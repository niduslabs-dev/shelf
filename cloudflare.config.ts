import { defineConfig } from 'cf/config';

export default defineConfig({
  // The Nidus Labs Cloudflare account, which also holds the niduslabs.dev zone.
  accountId: '16a3f923e905d6a0e1f7b289d1311519',
  worker: {
    // Static files only (built by scripts/publish.ts into _site): no Worker code runs.
    name: 'shelf',
    compatibilityDate: '2026-11-16',
    workersDev: false,
    previewUrls: false,
    // Off on purpose: Shelf keeps no record of who checks for updates.
    observability: {
      enabled: false,
    },
    assets: {
      htmlHandling: 'drop-trailing-slash',
      notFoundHandling: '404-page',
    },
    // Every listed extension's update_url lives here, so this domain never changes.
    domains: ['shelf.niduslabs.dev'],
  },
});
