import { cpSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { build } from 'esbuild';

const root = process.cwd();
const outdir = resolve(root, 'dist-safari');

await build({
  entryPoints: {
    background: resolve(root, 'src/safari/background.ts'),
    content: resolve(root, 'src/safari/content.ts'),
  },
  bundle: true,
  entryNames: '[name]',
  outdir,
  platform: 'browser',
  format: 'iife',
  target: 'safari15.4',
  logLevel: 'info',
});

mkdirSync(resolve(outdir, 'icons'), { recursive: true });
cpSync(resolve(root, 'public/icons'), resolve(outdir, 'icons'), { recursive: true });
