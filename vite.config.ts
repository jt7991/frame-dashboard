import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { randomUUID } from 'node:crypto';
const buildId = randomUUID();
export default defineConfig({
  define: { __FRAME_BUILD_ID__: JSON.stringify(buildId) },
  plugins: [svelte(), {
    name: 'frame-release',
    transformIndexHtml(html) {
      return html.replace('</head>', `<meta name="frame-build" content="${buildId}"></head>`);
    },
    generateBundle(_options, bundle) {
      const assets = Object.keys(bundle).filter(name => /\.(js|css)$/.test(name)).map(name => '/' + name);
      this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ id: buildId, assets }) });
    },
  }],
  build: { target: 'chrome106', cssTarget: 'chrome106', sourcemap: false },
  server: { host: '127.0.0.1', proxy: { '/api': 'http://127.0.0.1:8090' } },
});
