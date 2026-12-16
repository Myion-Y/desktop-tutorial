import { build } from 'esbuild';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

async function buildElectron() {
  const sharedConfig = {
    bundle: true,
    platform: 'node',
    target: 'node20',
    format: 'cjs',
    external: ['electron'],
    sourcemap: false,
    logLevel: 'info',
  };

  await Promise.all([
    build({
      ...sharedConfig,
      entryPoints: [path.join(rootDir, 'electron', 'main.ts')],
      outfile: path.join(rootDir, 'dist-electron', 'main.cjs'),
    }),
    build({
      ...sharedConfig,
      entryPoints: [path.join(rootDir, 'electron', 'preload.ts')],
      outfile: path.join(rootDir, 'dist-electron', 'preload.cjs'),
    }),
  ]);
}

buildElectron().catch((err) => {
  console.error(err);
  process.exit(1);
});
