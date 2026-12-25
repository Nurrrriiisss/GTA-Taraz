// Build a portable single-file edition from a Vite production build.
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
const assets = readdirSync('dist/assets');
function single(ext) {
  const files = assets.filter((f) => f.endsWith(ext));
  if (files.length !== 1) throw new Error('Expected one ' + ext + ' bundle');
  return readFileSync('dist/assets/' + files[0], 'utf8');
}
let code = single('.js');
const html = readFileSync('dist/index.html', 'utf8')
  .replace(/<link\b[^>]*>/gi, '')
  .replace(/<script\b[^>]*><\/script>/gi, '')
  .replace('</head>', () => '<style>' + single('.css') + '</style></head>')
  .replace(
    '</body>',
    () => '<script type="module">' + code.replace(/<\/script/gi, '<\\/script') + '</script></body>'
  );
writeFileSync('dist/Taraz-Explorer.html', html);
