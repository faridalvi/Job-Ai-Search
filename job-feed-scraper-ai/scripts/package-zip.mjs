// Packages dist/ into dist.zip for Chrome Web Store / manual distribution.
// Usage: npm run build && npm run zip
import { stat } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { platform } from 'node:os';

const run = promisify(execFile);
const DIST = 'dist';
const OUT = 'dist.zip';

try {
  await stat(DIST);
} catch {
  console.error('✗ dist/ not found. Run `npm run build` first.');
  process.exit(1);
}

if (platform() === 'win32') {
  // Compress-Archive ships with Windows PowerShell by default.
  await run('powershell', [
    '-NoProfile',
    '-Command',
    `Compress-Archive -Path '${DIST}/*' -DestinationPath '${OUT}' -Force`,
  ]);
} else {
  // `zip` from within dist/ so paths are relative to the extension root.
  await run('zip', ['-r', '-X', `../${OUT}`, '.'], { cwd: DIST });
}

const { size } = await stat(OUT).catch(() => ({ size: 0 }));
console.log(`✓ Packaged ${OUT} (${(size / 1024).toFixed(1)} KB)`);
