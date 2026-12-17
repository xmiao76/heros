// SHA-256 manifest of the tested dist/ output (G5/G6 build identity).
// Usage: node scripts/build-manifest.mjs  (run after `npm run build`)
import { execSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const dist = path.resolve('dist');
if (!fs.existsSync(dist)) {
  console.error('dist/ missing — run npm run build first');
  process.exit(1);
}
const files = [];
const walk = (dir) => {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(p);
    else {
      const bytes = fs.readFileSync(p);
      files.push({
        path: path.relative(dist, p).split(path.sep).join('/'),
        bytes: bytes.length,
        sha256: crypto.createHash('sha256').update(bytes).digest('hex'),
      });
    }
  }
};
walk(dist);
files.sort((a, b) => a.path.localeCompare(b.path));
const manifest = {
  buildId: execSync('git rev-parse --short HEAD').toString().trim(),
  commit: execSync('git rev-parse HEAD').toString().trim(),
  generatedAt: new Date().toISOString(),
  fileCount: files.length,
  totalBytes: files.reduce((n, f) => n + f.bytes, 0),
  files,
};
const out = path.resolve('docs/build-manifest.json');
fs.writeFileSync(out, JSON.stringify(manifest, null, 1));
console.log(`build ${manifest.buildId}: ${files.length} files, ${manifest.totalBytes} bytes -> ${out}`);
for (const f of files) console.log(` ${f.sha256}  ${f.path} (${f.bytes})`);
