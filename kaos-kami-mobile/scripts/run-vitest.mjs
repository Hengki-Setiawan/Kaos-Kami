import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const candidates = [
  join(here, '..', 'node_modules', 'vitest', 'vitest.mjs'),
  join(here, '..', '..', 'node_modules', 'vitest', 'vitest.mjs'),
  join(here, '..', '..', 'kaos-kami-web', 'node_modules', 'vitest', 'vitest.mjs'),
];
const vitestBin = candidates.find((p) => existsSync(p));
if (!vitestBin) {
  console.error('Vitest binary tidak ditemukan pada node_modules.');
  process.exit(1);
}

const res = spawnSync(process.execPath, [vitestBin, 'run', ...process.argv.slice(2)], {
  cwd: join(here, '..'),
  stdio: 'inherit',
});
process.exit(res.status ?? 1);
