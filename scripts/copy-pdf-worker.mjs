import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const srcWorker = path.join(rootDir, 'node_modules', 'pdfjs-dist', 'build', 'pdf.worker.min.mjs');
const publicDir = path.join(rootDir, 'public');
const destWorker = path.join(publicDir, 'pdf.worker.min.mjs');

if (fs.existsSync(srcWorker)) {
  fs.mkdirSync(publicDir, { recursive: true });
  fs.copyFileSync(srcWorker, destWorker);
  console.log('[postinstall] Copied pdf.worker.min.mjs to public/');
} else {
  console.warn('[postinstall] pdf.worker.min.mjs not found at', srcWorker);
}
