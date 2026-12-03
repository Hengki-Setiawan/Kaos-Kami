import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const task = process.argv[2] || 'assembleRelease';
const here = dirname(fileURLToPath(import.meta.url));
const androidDir = join(here, '..', 'android');
const isWin = process.platform === 'win32';
const cmd = isWin ? 'gradlew.bat' : './gradlew';

const res = spawnSync(cmd, [task, '--no-daemon'], {
  cwd: androidDir,
  stdio: 'inherit',
  shell: isWin,
});

process.exit(res.status ?? 1);
