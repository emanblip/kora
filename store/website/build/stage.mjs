// Copy only the public showcase files into store/website/dist/ for hosting.
// Freebuff Sites reads deploy.json at the repo root, which points at that folder.
// Usage: node store/website/build/stage.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const site = path.resolve(__dirname, '..');
const out = path.join(site, 'dist');
const ITEMS = ['index.html', 'styles.css', 'app.js', 'robots.txt', 'sitemap.xml', 'assets'];

fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
for (const item of ITEMS) {
  const from = path.join(site, item);
  if (!fs.existsSync(from)) {
    console.error(`Missing public file: ${item}`);
    process.exit(1);
  }
  fs.cpSync(from, path.join(out, item), { recursive: true });
}

// The film and its caption track come from store/promo; the copies in assets/ must match.
const promo = path.resolve(site, '..', 'promo');
for (const [web, source] of [['assets/film.mp4', 'kora-promo-30s.mp4'], ['assets/film.vtt', 'kora-promo-30s.vtt']]) {
  const original = path.join(promo, source);
  if (fs.existsSync(original) && !fs.readFileSync(path.join(site, web)).equals(fs.readFileSync(original))) {
    console.error(`store/website/${web} differs from store/promo/${source}. Copy the newer promo file into store/website/assets, then stage again.`);
    process.exit(1);
  }
}

const walk = (dir) =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]
  );
const files = walk(out).map((f) => path.relative(out, f).replaceAll('\\', '/'));
const hidden = files.filter((f) => f.split('/').some((part) => part.startsWith('.')));
if (hidden.length) {
  console.error(`Hidden files are not allowed in public output: ${hidden.join(', ')}`);
  process.exit(1);
}
const bytes = files.reduce((n, f) => n + fs.statSync(path.join(out, f)).size, 0);
console.log(`Staged ${files.length} files (${(bytes / 1048576).toFixed(1)} MB) in ${path.relative(process.cwd(), out)}`);
