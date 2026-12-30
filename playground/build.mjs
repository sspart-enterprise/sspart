// Writes js/vendor/playground/: main.js and the parts it loads when they are first used.
import { build } from 'esbuild';
import { rmSync } from 'node:fs';

const outdir = new URL('../js/vendor/playground/', import.meta.url).pathname;
rmSync(outdir, { recursive: true, force: true });
const { metafile } = await build({
  entryPoints: ['src/main.tsx'],
  outdir,
  bundle: true,
  splitting: true,
  format: 'esm',
  minify: true,
  target: 'es2022',
  jsx: 'automatic',
  chunkNames: 'part-[hash]',
  legalComments: 'none',
  define: { 'process.env.NODE_ENV': '"production"' },
  banner: { js: '/*! SSPART Charts playground: @sspart/charts 0.32.1. SSPART Charts License: keep the SSPART mark visible and linked. Source: playground/ */' },
  metafile: true,
});
const total = Object.values(metafile.outputs).reduce((a, o) => a + o.bytes, 0);
console.log(`${Object.keys(metafile.outputs).length} files, ${Math.round(total / 1024)} KB before compression`);
