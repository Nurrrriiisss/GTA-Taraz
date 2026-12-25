// Offline model turntable. Bundle the same procedural assets used by the game.
import { build } from 'vite';
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
const out = await build({
  configFile: false,
  publicDir: false,
  logLevel: 'warn',
  build: {
    write: false,
    target: 'es2022',
    minify: true,
    lib: { entry: 'scripts/studio/viewer.ts', formats: ['iife'], name: 'TarazStudio' },
  },
});
const [{ output }] = Array.isArray(out) ? out : [out];
const code = output.find((a) => a.type === 'chunk').code;
mkdirSync('dist', { recursive: true });
const html = readFileSync('scripts/studio/index.html', 'utf8');
writeFileSync(
  'dist/Taraz-Model-Studio.html',
  html.replace('<!--viewer-->', () => '<script>' + code.replace(/<\/script/gi, '<\\/script') + '</script>')
);
