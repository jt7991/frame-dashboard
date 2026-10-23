<script lang="ts">
  import { onMount } from 'svelte';
  import { goto } from '$app/navigation';
  import { page } from '$app/state';
  import Surface from './lib/Surface.svelte';
  import DoorAlert from './lib/DoorAlert.svelte';
  import { guardKioskLinks } from './lib/kiosk-links';
  import { displayPB as pb, photoUrls, errorMessage } from './lib/pb';
  import { einkFrame } from './lib/eink';
  import type { Layout } from './lib/layout';
  const eink = einkFrame(location.search);
  if (eink) document.querySelector('meta[name="theme-color"]')?.setAttribute('content', '#ffffff');
  let layout = $state<Layout | null>(null);
  let urls = $state<Record<string,string>>({});
  let message = $state('Connecting to your surface…');
  let stale = $state(false);
  let alertsReady = $state(false);
  let revoked = false;
  onMount(() => {
    const removeLinkGuard = guardKioskLinks(document);
    let disposed = false;
    let unsubscribe: (() => void) | undefined;
    let loading = false;
    const cacheKey = () => `frame-layout-${pb.authStore.record?.id || 'none'}`;
    async function load() {
      if (loading || disposed || revoked || !pb.authStore.record) return;
      loading = true;
      try {
        await pb.collection('devices').authRefresh();
        const publication = await pb.collection('publications').getFirstListItem(pb.filter('dashboard = {:id}', { id: pb.authStore.record!.dashboard }));
        const ids = publication.photos as string[];
        const photos = ids.length ? await pb.collection('photos').getFullList({ filter: ids.map(id => pb.filter('id = {:id}', { id })).join(' || ') }) : [];
        const nextUrls = await photoUrls(pb, photos);
        if (disposed) return;
        layout = publication.layout as Layout; urls = nextUrls; stale = false; message = '';
        localStorage.setItem(cacheKey(), JSON.stringify(layout));
      } catch (error) {
        const status = (error as { status?: number }).status;
        if (status === 401 || status === 403) {
          localStorage.removeItem(cacheKey()); pb.authStore.clear(); layout = null; urls = {}; revoked = true;
          message = 'Display access expired or was revoked. Create a new display link in the editor.';
        } else {
          stale = Boolean(layout);
          message = status === 404 ? 'Nothing published yet. Open this surface in the editor and press Publish.' : 'Unable to connect. Retrying automatically.';
        }
      } finally { loading = false; }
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
        try { unsubscribe = await pb.collection('publications').subscribe('*', () => void load()); }
        finally { if (!disposed) alertsReady = true; }
      } catch (error) { if (!disposed) message = errorMessage(error); }
    }
    void start();
    const timer = setInterval(() => void load(), 60000);
    return () => { disposed = true; clearInterval(timer); unsubscribe?.(); removeLinkGuard(); };
  });
</script>

<svelte:head><title>Frame Dashboard · Display</title><meta name="robots" content="noindex,nofollow" /></svelte:head>
{#if layout}
  <Surface {layout} {urls} />
  {#if stale}<div class="connection" class:eink={eink || layout.theme.kind === 'eink'} role="status">Offline · showing last saved layout</div>{/if}
{:else}
  <main class="waiting" class:eink><svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><rect x="2" y="4" width="20" height="14" rx="2"/><path d="M8 22h8m-4-4v4"/></svg><h1>Your surface lives here.</h1><p role="status">{message}</p></main>
{/if}
{#if !eink && layout?.theme.kind !== 'eink' && alertsReady}<DoorAlert />{/if}

<style>
  .waiting { min-height:100vh; display:flex; flex-direction:column; align-items:center; justify-content:center; text-align:center; padding:32px; background:#102d3b; color:#f5fafb; }
  .waiting svg { color:#80d9cb; margin-bottom:16px; }
  h1 { font-size:32px; font-weight:500; margin:0; }
  p { max-width:46ch; line-height:1.6; color:#d6e3e8; }
  .connection { position:fixed; bottom:12px; right:12px; background:#fff; color:#173746; padding:8px 14px; border-radius:6px; font-size:13px; }
  .waiting.eink { background:#fff; color:#000; }
  .waiting.eink svg, .waiting.eink p { color:#000; }
  .connection.eink { background:#fff; color:#000; border:2px solid #000; border-radius:0; }
</style>
