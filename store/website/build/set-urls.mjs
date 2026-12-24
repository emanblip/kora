// Set the absolute addresses used by the Kora showcase site.
//
// Usage:
//   node store/website/build/set-urls.mjs --site https://kora.example [--app https://app.example] [--root folder]
//
// --site  Canonical link, og:url, og:image, twitter:image, JSON-LD url and image,
//         robots.txt Sitemap line and sitemap.xml <loc>.
// --app   The four “Open Kora” buttons and the Privacy policy / Terms / License links
//         (every <a> with data-kora-path). Leave it out to keep them unchanged.
// --root  Folder to edit (default: store/website). Useful for a dry run on a copy.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const opt = {};
for (let i = 0; i < args.length; i += 1) {
  const key = args[i];
  if (!key.startsWith('--') || i + 1 >= args.length || args[i + 1].startsWith('--')) fail(`Bad argument: ${key}`);
  opt[key.slice(2)] = args[i + 1];
  i += 1;
}
for (const key of Object.keys(opt)) {
  if (!['site', 'app', 'root'].includes(key)) fail(`Unknown option: --${key}`);
}
if (!opt.site) fail('Missing --site, for example --site https://kora.example');

function fail(message) {
  console.error(message);
  process.exit(1);
}
function cleanUrl(value, name) {
  let url;
  try {
    url = new URL(value);
  } catch {
    fail(`${name} is not a valid URL: ${value}`);
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') fail(`${name} must start with https:// or http://`);
  return url.origin + url.pathname.replace(/\/+$/, '');
}

const root = path.resolve(opt.root || path.join(__dirname, '..'));
const site = cleanUrl(opt.site, '--site');
const app = opt.app ? cleanUrl(opt.app, '--app') : null;
const home = `${site}/`;
const shareImage = `${site}/assets/og.png`;
const changed = [];

function edit(file, transform) {
  const full = path.join(root, file);
  const before = fs.readFileSync(full, 'utf8');
  const after = transform(before);
  if (after !== before) {
    fs.writeFileSync(full, after);
    changed.push(file);
  }
}

function mustReplace(text, pattern, replacement, what) {
  if (!pattern.test(text)) fail(`Could not find ${what}`);
  return text.replace(pattern, (...m) => (typeof replacement === 'function' ? replacement(...m) : replacement));
}

edit('index.html', (html) => {
  html = mustReplace(html, /(<link rel="canonical" href=")[^"]*(")/, (m, a, b) => a + home + b, 'the canonical link');
  html = mustReplace(html, /(<meta property="og:url" content=")[^"]*(")/, (m, a, b) => a + home + b, 'og:url');
  html = mustReplace(html, /(<meta property="og:image" content=")[^"]*(")/, (m, a, b) => a + shareImage + b, 'og:image');
  html = mustReplace(html, /(<meta name="twitter:image" content=")[^"]*(")/, (m, a, b) => a + shareImage + b, 'twitter:image');
  html = mustReplace(
    html,
    /(<script type="application\/ld\+json">)([\s\S]*?)(<\/script>)/,
    (m, open, body, close) => {
      let data;
      try {
        data = JSON.parse(body);
      } catch (err) {
        fail(`The JSON-LD block in index.html is not valid JSON: ${err.message}`);
      }
      data.url = home;
      data.image = shareImage;
      const json = JSON.stringify(data, null, 2).replace(/^/gm, '  ');
      return `${open}\n${json}\n  ${close}`;
    },
    'the JSON-LD block'
  );
  if (app) {
    html = html.replace(/<a\b[^>]*>/g, (tag) => {
      const hit = /data-kora-path="([^"]*)"/.exec(tag);
      if (!hit) return tag;
      const p = hit[1].startsWith('/') ? hit[1] : `/${hit[1]}`;
      const href = `href="${app}${p}"`;
      if (/\shref="[^"]*"/.test(tag)) return tag.replace(/\shref="[^"]*"/, ` ${href}`);
      return tag.replace(/\s*>$/, ` ${href}>`);
    });
  }
  return html;
});

edit('robots.txt', (txt) => {
  if (/^Sitemap:/m.test(txt)) return txt.replace(/^Sitemap:.*$/m, `Sitemap: ${site}/sitemap.xml`);
  return `${txt.replace(/\s*$/, '')}\n\nSitemap: ${site}/sitemap.xml\n`;
});

edit('sitemap.xml', (xml) =>
  mustReplace(xml, /<loc>[^<]*<\/loc>/g, `<loc>${home}</loc>`, 'the sitemap <loc>')
);

console.log(changed.length ? `Updated: ${changed.join(', ')}` : 'No changes (already set).');
console.log(`Site: ${home}`);
if (app) console.log(`App:  ${app}/`);
