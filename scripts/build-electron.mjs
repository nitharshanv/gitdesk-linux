import { build } from 'esbuild';
import fs from 'node:fs/promises';
import path from 'node:path';

const outDir = path.resolve(process.cwd(), 'dist-electron');
await fs.mkdir(outDir, { recursive: true });

await build({
  entryPoints: [path.resolve(process.cwd(), 'server.ts')],
  bundle: true,
  platform: 'node',
  target: 'node20',
  format: 'esm',
  outfile: path.join(outDir, 'server.mjs'),
  // Keep Vite dev-only import external; production Electron mode only serves dist/
  external: ['vite'],
  banner: {
    js: `import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);`,
  },
});

console.log('Bundled Electron backend -> dist-electron/server.mjs');
