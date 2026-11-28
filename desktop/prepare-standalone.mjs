import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');
const standaloneSrc = path.join(rootDir, '.next', 'standalone');
const staticSrc = path.join(rootDir, '.next', 'static');
const publicSrc = path.join(rootDir, 'public');
const destDir = path.join(__dirname, 'standalone');

if (!fs.existsSync(standaloneSrc)) {
  console.error('Missing .next/standalone. Run "npm run build" in the repository root first.');
  process.exit(1);
}

fs.rmSync(destDir, { recursive: true, force: true });
fs.cpSync(standaloneSrc, destDir, { recursive: true });

if (fs.existsSync(staticSrc)) {
  fs.cpSync(staticSrc, path.join(destDir, '.next', 'static'), { recursive: true });
}
if (fs.existsSync(publicSrc)) {
  fs.cpSync(publicSrc, path.join(destDir, 'public'), { recursive: true });
}

console.log('Prepared desktop/standalone bundle cleanly.');
