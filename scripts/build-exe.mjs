// KarrentaOS 7.8 How Welcome is Your Love — Сборка десктопного приложения KarrentaOS.exe (Rust + WebView2).
import { execFileSync } from 'node:child_process';
import { copyFile, rename, rm, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const manifest = join(root, 'rust', 'Cargo.toml');
const builtExe = join(root, 'rust', 'target', 'release', 'KarrentaOS.exe');
const targetExe = join(root, 'KarrentaOS.exe');

console.log('[KarrentaOS 7.8 How Welcome is Your Love] Building KarrentaOS.exe (release, desktop)...');
execFileSync(
  'cargo',
  ['build', '--manifest-path', manifest, '--release', '--features', 'desktop', '--bin', 'KarrentaOS'],
  { cwd: root, stdio: 'inherit' },
);

const staged = `${targetExe}.${process.pid}.tmp`;
try {
  await copyFile(builtExe, staged);
  await rename(staged, targetExe);
} finally {
  await rm(staged, { force: true });
}

const info = await stat(targetExe);
console.log(`[KarrentaOS 7.8 How Welcome is Your Love] Ready: ${targetExe} (${(info.size / (1024 * 1024)).toFixed(2)} MB)`);
