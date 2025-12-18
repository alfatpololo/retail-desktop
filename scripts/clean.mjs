import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();

const targets = [
  'node_modules',
  '.next',
  'out',
  'dist',
  path.join('src-tauri', 'target'),
];

for (const t of targets) {
  const p = path.join(root, t);
  try {
    if (fs.existsSync(p)) {
      fs.rmSync(p, { recursive: true, force: true });
      // eslint-disable-next-line no-console
      console.log(`Removed: ${t}`);
    }
  } catch (e) {
    // eslint-disable-next-line no-console
    console.warn(`Failed to remove ${t}:`, e?.message ?? e);
  }
}


