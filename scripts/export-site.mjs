// Make the bilingual product page portable, including the demo screenshots.
// Pass a Windows ZIP basename to link a sibling release/ directory in offline bundles.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';

const docs = new URL('../docs/', import.meta.url);
const out = new URL('../dist/', import.meta.url);
const read = file => readFileSync(new URL(file, docs), 'utf8');
const pkg = process.argv[2];
if (pkg && !/^TmuxLens-v[\d.]+(?:-[\w.-]+)?-win-x64\.zip$/.test(pkg)) {
  throw new Error('Expected a TmuxLens Windows release filename');
}

let html = read('index.html')
  .replace('<link rel="stylesheet" href="site.css">', () => '<style>\n' + read('site.css') + '</style>')
  .replace(/<script src="([\w.-]+\.js)"><\/script>/g, (_, file) => '<script>\n' + read(file) + '</script>')
  .replace(/(["'])((?:screenshots|assets)\/[\w.-]+\.(png|svg))\1/g, (_, quote, file, kind) => {
    const image = readFileSync(new URL(file, docs)).toString('base64');
    return quote + 'data:image/' + (kind === 'svg' ? 'svg+xml' : kind) + ';base64,' + image + quote;
  })
  .replace("img-src 'self' data:", "img-src data:")
  .replace("style-src 'self' 'unsafe-inline'", "style-src 'unsafe-inline'")
  .replace("script-src 'self'", "script-src 'unsafe-inline'");

if (pkg) {
  html = html.replace(/href="[^"]+" id="download"/, 'href="./release/' + pkg + '" id="download"');
}
mkdirSync(out, { recursive: true });
writeFileSync(new URL('TmuxLens.html', out), html);
