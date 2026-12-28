// Build a portable single-file edition from a Vite production build.
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
const assets = readdirSync('dist/assets');
function single(ext) {
  const files = assets.filter((f) => f.endsWith(ext));
  if (files.length !== 1) throw new Error('Expected one ' + ext + ' bundle');
  return readFileSync('dist/assets/' + files[0], 'utf8');
}
let code = single('.js'),
  css = single('.css');
// On a server songs and pictures are files of their own. Here they are packed into the page.
const TYPES = { mp3: 'audio/mpeg', webp: 'image/webp', png: 'image/png', jpg: 'image/jpeg', ttf: 'font/ttf', woff2: 'font/woff2' };
for (const file of assets) {
  if (/\.(js|css)$/.test(file)) continue;
  const type = TYPES[file.split('.').pop()];
  if (!type) throw new Error('No type is known for ' + file);
  const url = '/assets/' + file,
    data = 'data:' + type + ';base64,' + readFileSync('dist/assets/' + file).toString('base64');
  if (!code.includes(url) && !css.includes(url)) throw new Error('Nothing uses ' + file);
  code = code.replaceAll(url, () => data);
  css = css.replaceAll(url, () => data);
}
const html = readFileSync('dist/index.html', 'utf8')
  .replace(/<link\b[^>]*>/gi, '')
  .replace(/<script\b[^>]*><\/script>/gi, '')
  .replace('</head>', () => '<style>' + css + '</style></head>')
  .replace(
    '</body>',
    () => '<script type="module">' + code.replace(/<\/script/gi, '<\\/script') + '</script></body>'
  );
writeFileSync('dist/Taraz-Explorer.html', html);
