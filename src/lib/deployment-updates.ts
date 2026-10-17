export interface Release { id: string; assets: string[]; clientAssets?: string[] }
function validAssetPath(path: unknown): path is string {
  if (typeof path !== 'string' || path.length > 1024 || /[\r\n]/.test(path)) return false;
  if (!/^\/(?:assets\/[a-zA-Z0-9_.-]+|_app\/immutable\/(?:[a-zA-Z0-9_.-]+\/)*[a-zA-Z0-9_.-]+)\.(js|css)$/.test(path)) return false;
  return path.split('/').every(segment => segment !== '.' && segment !== '..');
}
export function validRelease(value: unknown): value is Release {
  if (!value || typeof value !== 'object') return false;
  const r = value as Release;
  return typeof r.id === 'string' && /^[a-zA-Z0-9_-]{1,100}$/.test(r.id) &&
    Array.isArray(r.assets) && r.assets.length > 0 && r.assets.length <= 100 &&
    r.assets.every(validAssetPath) &&
    (!('clientAssets' in r) || (Array.isArray(r.clientAssets) && r.clientAssets.length > 0 && r.clientAssets.length <= 100 &&
      r.clientAssets.every(path => validAssetPath(path) && path.startsWith('/_app/immutable/'))));
}
export function releaseMatchesHtml(id: string, html: string) {
  return html.includes(`<meta name="frame-build" content="${id}">`);
}
/** Displays refresh automatically; editors receive an explicit update action instead. */
export function watchDeployments(current: string, ready: (release: Release) => boolean | void, interval = 60000) {
  let disposed = false, pending = '', running = false, delivered = '';
  let timer: ReturnType<typeof setTimeout>;
  const controllers = new Set<AbortController>();
  async function request<T>(url: string, consume: (response: Response) => Promise<T>): Promise<T> {
    const controller = new AbortController(); controllers.add(controller);
    const timeout = setTimeout(() => controller.abort(), 10000);
    try {
      const response = await fetch(url, { cache: 'no-store', credentials: 'same-origin', signal: controller.signal });
      if (!response.ok) throw new Error('Release not ready');
      return await consume(response);
    } finally { clearTimeout(timeout); controllers.delete(controller); }
  }
  const json = (url: string) => request<unknown>(url, r => r.json());
  async function check() {
    if (disposed || running) return;
    if (!navigator.onLine || document.hidden) { timer = setTimeout(check, interval); return; }
    running = true;
    let delay = interval;
    try {
      const release = await json(`/version.json?t=${Date.now()}`);
      if (!validRelease(release) || release.id === current) { pending = ''; return; }
      if (release.id === delivered) return;
      if (pending !== release.id) { pending = release.id; delay = 5000; return; }
      // Confirm HTML, all JS/CSS chunks, and backend health before changing a working page.
      const html = await request(`/?release=${encodeURIComponent(release.id)}&t=${Date.now()}`, r => r.text());
      if (!releaseMatchesHtml(release.id, html)) throw new Error('Mixed deployment');
      const health = await json('/api/health');
      if (!health || typeof health !== 'object' || (health as { code?: number }).code !== 200) throw new Error('Backend unavailable');
      for (const asset of new Set([...release.assets, ...(release.clientAssets || [])])) {
        await request(asset, async response => {
          const mime = response.headers.get('content-type') || '';
          if (!/javascript|text\/css/.test(mime)) throw new Error('Asset unavailable');
          await response.arrayBuffer();
        });
        if (disposed) return;
      }
      const confirmed = await json(`/version.json?t=${Date.now()}`);
      if (!validRelease(confirmed) || confirmed.id !== release.id) throw new Error('Deployment changed');
      if (!disposed && ready(release) !== false) delivered = release.id;
    } catch { pending = ''; /* A failed check never replaces the current frame. */ }
    finally { running = false; if (!disposed) timer = setTimeout(check, delay); }
  }
  function resume() { if (!document.hidden && !running) { clearTimeout(timer); void check(); } }
  document.addEventListener('visibilitychange', resume);
  window.addEventListener('online', resume);
  timer = setTimeout(check, 15000);
  return () => {
    disposed = true; clearTimeout(timer);
    controllers.forEach(controller => controller.abort());
    document.removeEventListener('visibilitychange', resume); window.removeEventListener('online', resume);
  };
}
export function reloadForRelease(current: string, next: string) {
  const key = 'frame-release-attempts';
  // Refuse automatic reload if the loop guard cannot be persisted.
  try {
    const parsed = JSON.parse(sessionStorage.getItem(key) || '[]');
    const attempts: string[] = Array.isArray(parsed) ? parsed.filter(x => typeof x === 'string') : [];
    const attempt = `${current}:${next}`;
    if (attempts.includes(attempt)) return false;
    sessionStorage.setItem(key, JSON.stringify([...attempts.slice(-7), attempt]));
  } catch { return false; }
  const url = new URL(location.href);
  url.searchParams.set('release', next);
  location.replace(url.href);
  return true;
}
