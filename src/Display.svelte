<script lang="ts">
  import { onMount } from 'svelte';
  import { goto } from '$app/navigation';
  import { page } from '$app/state';
  import Surface from './lib/Surface.svelte';
  import DoorAlert from './lib/DoorAlert.svelte';
  import { guardKioskLinks } from './lib/kiosk-links';
  import { displayPB as pb, errorMessage, fullPhotoSize, type RecordModel } from './lib/pb';
  import { einkFrame } from './lib/eink';
  import type { Layout } from './lib/layout';
  import {abortable} from './lib/abortable';
  import {readDisplaySnapshot} from './lib/display-request';
  import {reloadForRelease} from './lib/deployment-updates';
  import {watchDisplayBuild} from './lib/display-refresh';
  import {pairedDisplayCanReload} from './lib/page-recovery';
  const eink = einkFrame(location.search);
  if (eink) document.querySelector('meta[name="theme-color"]')?.setAttribute('content', '#ffffff');
  let layout = $state<Layout | null>(null);
  let urls = $state<Record<string,string>>({});
  let message = $state('Connecting to your surface…');
  let stale = $state(false);
  let syncFailure = $state('');
  let refreshing = $state(false);
  let retry = $state<() => void>(() => {});
  let alertsReady = $state(false);
  let doorShowing = $state(false);
  let revoked = false;
  onMount(() => {
    const removeLinkGuard = guardKioskLinks(document);
    let disposed = false;
    let unsubscribe: (() => Promise<void>) | undefined;
    let request: AbortController | undefined;
    let lastAttempt = 0;
    const cacheKey = () => `frame-layout-${pb.authStore.record?.id || 'none'}`;
    async function load() {
      if (refreshing || disposed || revoked || !pb.authStore.record) return;
      refreshing = true; lastAttempt = Date.now();
      const controller = new AbortController(); request = controller;
      const timeout = setTimeout(() => controller.abort(), 15000);
      const device=pb.authStore.record;
      const run=<T,>(operation:()=>Promise<T>)=>abortable(operation,controller.signal);
      const stage='Updating display';
      try {
        const snapshot=await run(()=>readDisplaySnapshot<{revision:number;layout:Layout;photos:RecordModel[];token:string;fileToken:string}>(pb.buildURL('/api/frame/display'),pb.authStore.token,controller.signal));
        if (disposed || controller.signal.aborted || pb.authStore.record?.id!==device.id) return;
        const nextUrls=Object.fromEntries(snapshot.photos.map(photo=>[photo.id,pb.files.getURL(photo,photo.image,{thumb:fullPhotoSize,token:snapshot.fileToken})]));
        pb.authStore.save(snapshot.token,device);
        layout = snapshot.layout; urls = nextUrls; stale = false; syncFailure = ''; message = '';
        // A local backup failure must never relabel a successful server refresh as offline.
        try { localStorage.setItem(cacheKey(), JSON.stringify(layout)); } catch { /* Keep the freshly loaded layout. */ }
      } catch (error) {
        if (disposed || pb.authStore.record?.id!==device.id) return;
        const status = (error as { status?: number }).status;
        if (status === 401 || status === 403) {
          try { localStorage.removeItem(cacheKey()); } catch { /* Revocation still clears the active display. */ }
          // Drop shared display subscriptions before clearing their authorization.
          await run(()=>pb.realtime.unsubscribe()).catch(() => {}); unsubscribe = undefined;
          pb.authStore.clear(); layout = null; urls = {}; revoked = true;
          message = 'Display access expired or was revoked. Create a new display link in the editor.';
        } else {
          stale = Boolean(layout);
          syncFailure = !navigator.onLine ? 'Offline · showing last saved layout'
            : `${stage} ${controller.signal.aborted || (error as Error).name==='TimeoutError'?'timed out':`failed${status?` (HTTP ${status})`:''}`} · retrying automatically`;
          message = status === 404 ? 'Nothing published yet. Open this surface in the editor and press Publish.' : 'Unable to connect. Retrying automatically.';
        }
      } finally { clearTimeout(timeout); if (request === controller) request = undefined; refreshing = false; }
    }
    async function start() {
      const hashParams = new URLSearchParams(location.hash.slice(1));
      const searchParams = new URLSearchParams(location.search);
      const email = hashParams.get('email') || searchParams.get('email');
      const password = hashParams.get('password') || searchParams.get('password');
      if (hashParams.has('email') || hashParams.has('password') || searchParams.has('email') || searchParams.has('password')) {
        searchParams.delete('email'); searchParams.delete('password');
        const search = searchParams.toString();
        await goto(location.pathname + (search ? `?${search}` : ''), { replace: true, shallow: true, reset: false, state: page.state });
      }
      try {
        if (email && password) { pb.authStore.clear(); await pb.collection('devices').authWithPassword(email, password); }
        if (!pb.authStore.record || pb.authStore.record.collectionName !== 'devices') {
          message = 'Pair this frame using Displays in the editor on your phone or computer.'; return;
        }
        try { const cached = localStorage.getItem(cacheKey()); if (cached) layout = JSON.parse(cached); } catch { /* A bad local cache must not prevent connecting. */ }
        await load();
        if (disposed || revoked) return;
        try {
          const remove = await pb.collection('publications').subscribe('*', () => void load());
          if (disposed || revoked) void remove().catch(() => {}); else unsubscribe = remove;
        }
        finally { if (!disposed) alertsReady = true; }
      } catch (error) { if (!disposed) message = errorMessage(error); }
    }
    retry = () => void load();
    function resume() { if (!document.hidden) void load(); }
    void start();
    const timer = setInterval(() => { if (stale || Date.now() - lastAttempt >= 60000) void load(); }, 10000);
    // A new deploy reloads a paired frame. Pairing, offline, and a bad read do not.
    const stopBuild = import.meta.env.PROD ? watchDisplayBuild(__FRAME_BUILD_ID__, next => {
      if (!pairedDisplayCanReload(location.href, Boolean(document.querySelector('main.display, main.horizon-display')), Boolean(document.querySelector('.route-error')))) return false;
      return reloadForRelease(__FRAME_BUILD_ID__, next);
    }) : undefined;
    window.addEventListener('online', resume);
    document.addEventListener('visibilitychange', resume);
    return () => {
      disposed = true; request?.abort(); clearInterval(timer); stopBuild?.(); void unsubscribe?.().catch(() => {}); removeLinkGuard();
      window.removeEventListener('online', resume); document.removeEventListener('visibilitychange', resume);
    };
  });
</script>

<svelte:head><title>Frame Dashboard · Display</title><meta name="robots" content="noindex,nofollow" /></svelte:head>
{#if layout}
  <Surface {layout} {urls} active={!doorShowing} />
  {#if stale}<div class="connection" class:eink={eink || layout.theme.kind === 'eink'} role="status"><span>{syncFailure}</span><button onclick={retry} disabled={refreshing}>{refreshing ? 'Retrying…' : 'Retry now'}</button></div>{/if}
{:else}
  <main class="waiting" class:eink><svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><rect x="2" y="4" width="20" height="14" rx="2"/><path d="M8 22h8m-4-4v4"/></svg><h1>Your surface lives here.</h1><p role="status">{message}</p></main>
{/if}
{#if !eink && layout?.theme.kind !== 'eink' && alertsReady}<DoorAlert onshowing={showing=>doorShowing=showing} />{/if}

<style>
  .waiting { min-height:100vh; display:flex; flex-direction:column; align-items:center; justify-content:center; text-align:center; padding:32px; background:#102d3b; color:#f5fafb; }
  .waiting svg { color:#80d9cb; margin-bottom:16px; }
  h1 { font-size:32px; font-weight:500; margin:0; }
  p { max-width:46ch; line-height:1.6; color:#d6e3e8; }
  .connection { position:fixed; bottom:12px; right:12px; max-width:calc(100vw - 24px); background:#fff; color:#173746; padding:8px 14px; border-radius:6px; font-size:13px; display:flex;align-items:center;gap:12px;flex-wrap:wrap; }
  .connection button { font:inherit;color:inherit;background:transparent;border:1px solid currentColor;border-radius:4px;padding:6px 10px;min-height:36px;cursor:pointer; }
  .connection button:focus-visible { outline:2px solid currentColor;outline-offset:3px; }
  .connection button:disabled { cursor:default;opacity:.65; }
  @media(pointer:coarse) { .connection button { min-height:44px; } }
  .waiting.eink { background:#fff; color:#000; }
  .waiting.eink svg, .waiting.eink p { color:#000; }
  .connection.eink { background:#fff; color:#000; border:2px solid #000; border-radius:0; }
</style>
