<script lang="ts">
  import { onMount, type Component } from 'svelte';
  import { watchDeployments, reloadForRelease } from './lib/deployment-updates';
  let update = $state('');
  let Screen = $state<Component | null>(null);
  let error = $state('');
  onMount(() => {
    const load = location.pathname.startsWith('/display') ? import('./Display.svelte') : location.pathname.startsWith('/preview') ? import('./Preview.svelte') : import('./Editor.svelte');
    void load.then(module => Screen = module.default).catch(() => error = 'Unable to load the app. Check your connection and reload.');
    if (import.meta.env.PROD) return watchDeployments(__FRAME_BUILD_ID__, release => {
      if (location.pathname.startsWith('/display')) {
        // Never interrupt first pairing while its fragment credentials are in flight.
        if (!document.querySelector('main.display, main.horizon-display')) return false;
        reloadForRelease(__FRAME_BUILD_ID__, release.id);
      } else update = release.id;
    });
  });
</script>
{#if Screen}<Screen />{:else}<main class="app-loading" role="status">{error || 'Opening Frame Dashboard…'}</main>{/if}
{#if update}<aside class="release-notice" role="status">An app update is ready. Save your draft first.<button onclick={() => { if (confirm('Reload the app? Unsaved edits will be lost.')) reloadForRelease(__FRAME_BUILD_ID__, update); }}>Reload app</button></aside>{/if}
<style>.release-notice{position:fixed;z-index:1000;bottom:16px;left:50%;transform:translateX(-50%);max-width:calc(100vw - 32px);padding:12px 16px;background:#173746;color:#fff;border-radius:12px;box-shadow:0 5px 20px #0003;font:14px system-ui;display:flex;align-items:center;gap:14px}.release-notice button{padding:8px 12px;background:#fff;color:#173746;border:0;border-radius:6px;cursor:pointer;white-space:nowrap}</style>
