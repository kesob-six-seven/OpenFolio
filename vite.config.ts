import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

/** Writes dist/sw.js with the list of files needed to run offline. */
function serviceWorker(): Plugin {
  return {
    name: 'openfolio-service-worker',
    apply: 'build',
    generateBundle(_options, bundle) {
      const files = Object.keys(bundle);
      // Fonts for other alphabets are cached when they are first used
      const assets = files
        .filter((f) => /\.(m?js|css)$/.test(f) || /(-latin-\d|inter-(latin-ext|extra)-).*\.woff2$/.test(f))
        .map((f) => `/${f}`)
        .sort();
      const template = readFileSync(new URL('./src/sw.js', import.meta.url), 'utf8');
      const version = createHash('sha256').update(template + files.sort().join()).digest('hex').slice(0, 12);
      this.emitFile({
        type: 'asset',
        fileName: 'sw.js',
        source: template.replace("'openfolio-__VERSION__'", `'openfolio-${version}'`).replace('= __ASSETS__', `= ${JSON.stringify(assets)}`),
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), serviceWorker()],
  optimizeDeps: {
    exclude: ['pdfjs-dist'],
  },
  worker: {
    format: 'es',
  },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 1300,
  },
});
