import { defineConfig } from 'vite';
import { sveltekit } from '@sveltejs/kit/vite';
import adapter from '@sveltejs/adapter-static';
import { randomUUID } from 'node:crypto';
const buildId = randomUUID();
export default defineConfig({
  define: { __FRAME_BUILD_ID__: JSON.stringify(buildId) },
  plugins: [sveltekit({
    adapter: adapter({ pages: 'dist', assets: 'dist', fallback: 'index.html' }),
    files: { assets: 'public' },
    version: { name: buildId, pollInterval: 0 },
  }), {
    name: 'frame-release',
    generateBundle(_options, bundle) {
      if (this.environment.config.consumer !== 'client') return;
      const clientFiles = Object.keys(bundle)
        .filter(name => name.startsWith('_app/immutable/') && /\.(js|css)$/.test(name))
        .sort();
      if (!clientFiles.length || clientFiles.length > 100) throw new Error('Release must contain between 1 and 100 client JS/CSS files');
      const aliases = clientFiles.map((name, index) => {
        const output = bundle[name];
        const source = output.type === 'chunk' ? output.code : output.source;
        if (typeof source !== 'string' && !(source instanceof Uint8Array)) throw new Error(`Missing client output: ${name}`);
        return { type: 'asset' as const, fileName: `assets/frame-${buildId}-${index}.${name.endsWith('.css') ? 'css' : 'js'}`, source };
      });
      for (const alias of aliases) this.emitFile(alias);
      const assets = aliases.map(alias => '/' + alias.fileName);
      const clientAssets = clientFiles.map(name => '/' + name);
      this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ id: buildId, assets, clientAssets }) });
    },
  }],
  build: { target: 'chrome106', cssTarget: 'chrome106', sourcemap: false },
  server: { host: '127.0.0.1', proxy: { '/api': 'http://127.0.0.1:8090' } },
});
