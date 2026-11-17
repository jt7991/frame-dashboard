/** Hidden display recovery: corner press and build-id polling. No on-screen control. */
export const CORNER_REFRESH_PX = 80;
export const CORNER_REFRESH_MS = 3000;
export const DISPLAY_BUILD_POLL_MS = 5 * 60 * 1000;

export function buildId(value: unknown): string {
  const id = value && typeof value === 'object' ? (value as {id?: unknown}).id : undefined;
  return typeof id === 'string' && /^[a-zA-Z0-9_-]{1,100}$/.test(id) ? id : '';
}

async function clearAppCaches() {
  try {
    if (typeof caches === 'undefined') return;
    const keys = await caches.keys();
    await Promise.all(keys.map(key => caches.delete(key)));
  } catch { /* Cache storage can be unavailable in a kiosk webview. */ }
}

/** Full navigation that bypasses a stale document cache. Manual only; it is allowed to repeat. */
export async function hardReload() {
  let timeout: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise(resolve => { timeout = setTimeout(resolve, 500); });
  try { await Promise.race([clearAppCaches(), limit]); }
  finally { clearTimeout(timeout); }
  const url = new URL(location.href);
  url.searchParams.set('refresh', String(Date.now()));
  location.replace(url.href);
}

export function watchCornerRefresh(reload: () => void, holdMs = CORNER_REFRESH_MS, cornerPx = CORNER_REFRESH_PX) {
  let pointerId: number | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const inside = (event: PointerEvent) => event.clientX >= 0 && event.clientY >= 0 && event.clientX <= cornerPx && event.clientY <= cornerPx;
  function clear() {
    pointerId = null;
    clearTimeout(timer);
    timer = undefined;
  }
  function down(event: PointerEvent) {
    if (event.button !== 0 || pointerId !== null || !inside(event)) return;
    pointerId = event.pointerId;
    timer = setTimeout(() => {
      pointerId = null;
      timer = undefined;
      reload();
    }, holdMs);
  }
  function move(event: PointerEvent) {
    if (event.pointerId !== pointerId) return;
    if (!inside(event)) clear();
  }
  function up(event: PointerEvent) {
    if (event.pointerId !== pointerId) return;
    clear();
  }
  function suppress(event: Event) {
    if (pointerId !== null) event.preventDefault();
  }
  const listening: [string, EventListener][] = [
    ['pointerdown', down as EventListener],
    ['pointermove', move as EventListener],
    ['pointerup', up as EventListener],
    ['pointercancel', up as EventListener],
    ['contextmenu', suppress],
    ['selectstart', suppress],
    ['dragstart', suppress],
  ];
  const capture = {capture: true};
  for (const [type, handler] of listening) window.addEventListener(type, handler, capture);
  window.addEventListener('blur', clear);
  return () => {
    clear();
    for (const [type, handler] of listening) window.removeEventListener(type, handler, capture);
    window.removeEventListener('blur', clear);
  };
}

/**
 * Poll /version.json for the display. One differing build id reloads once.
 * Offline, hidden, and failed reads keep the current page and try again later.
 */
export function watchDisplayBuild(current: string, reload: (next: string) => boolean | void, interval = DISPLAY_BUILD_POLL_MS) {
  let disposed = false;
  let running = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const controllers = new Set<AbortController>();
  function schedule() {
    clearTimeout(timer);
    if (!disposed) timer = setTimeout(check, interval);
  }
  async function check() {
    if (disposed || running) return;
    if (!navigator.onLine || document.hidden) { schedule(); return; }
    running = true;
    const controller = new AbortController();
    controllers.add(controller);
    const timeout = setTimeout(() => controller.abort(), 10000);
    try {
      const response = await fetch(`/version.json?t=${Date.now()}`, {cache: 'no-store', credentials: 'same-origin', signal: controller.signal});
      if (!response.ok) throw new Error('unavailable');
      const id = buildId(await response.json());
      if (!disposed && id && id !== current && reload(id) !== false) disposed = true;
    } catch { /* A failed check never replaces the current frame. */ }
    finally {
      clearTimeout(timeout);
      controllers.delete(controller);
      running = false;
      schedule();
    }
  }
  function resume() {
    if (disposed || document.hidden || !navigator.onLine || running) return;
    clearTimeout(timer);
    void check();
  }
  document.addEventListener('visibilitychange', resume);
  window.addEventListener('online', resume);
  schedule();
  return () => {
    disposed = true;
    clearTimeout(timer);
    controllers.forEach(controller => controller.abort());
    document.removeEventListener('visibilitychange', resume);
    window.removeEventListener('online', resume);
  };
}
