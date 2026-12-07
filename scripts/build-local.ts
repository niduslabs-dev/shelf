/**
 * Builds the store site into `_site/` from crafted entries, to check it
 * locally without GitHub: one extension with a very long name and one with a
 * hostile name. `pnpm build:local empty` builds it with no extensions.
 */
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

import { buildSite } from './site.ts';
import type { SiteEntry } from './site.ts';

const OUT_DIR = join(import.meta.dirname, '..', '_site');
const CRX_SIZE = 48 * 1024;

/** A crafted listed extension; `letter` makes its 32-letter ID. */
function craftedEntry(letter: string, name: string, summary: string): SiteEntry {
  return {
    id: letter.repeat(32),
    standing: 'listed',
    listing: { name, summary, author: 'alice', repo: 'https://github.com/alice/example' },
    release: {
      version: '1.2',
      crx: 'https://github.com/alice/example/releases/download/v1.2/e.crx',
      sha256: 'f'.repeat(64),
    },
    manifest: { permissions: ['storage', 'tabs'], host_permissions: ['<all_urls>'] },
    details: {
      size: CRX_SIZE,
      trail: [
        {
          version: '1.2',
          date: '2026-11-12T10:00:00Z',
          change: { text: 'Listed', adds: false },
          review: 7,
        },
      ],
    },
  };
}

const entries =
  process.argv[2] === 'empty'
    ? []
    : [
        craftedEntry(
          'a',
          'An extension with a very long name that keeps going well past one line',
          'A summary long enough to wrap onto a second line on a phone-width screen.',
        ),
        craftedEntry('b', '<img src=x onerror=alert(1)>', '<script>alert(1)</script>'),
      ];

rmSync(OUT_DIR, { recursive: true, force: true });
for (const [path, content] of buildSite(entries, { blocklist: [], delisted: [] })) {
  const file = join(OUT_DIR, path);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, content);
}
