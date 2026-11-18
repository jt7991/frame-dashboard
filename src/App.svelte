<script lang="ts">
  import { onMount, type Snippet } from 'svelte';
  import { watchDeployments, reloadForRelease } from './lib/deployment-updates';
  import { hardReload, watchCornerRefresh } from './lib/display-refresh';
  let update = $state('');
  let { children }: { children: Snippet } = $props();
  onMount(() => {
    const display = location.pathname.startsWith('/display');
    // The corner is invisible. Display builds poll themselves; editors keep the explicit action.
    const stopGesture = display ? watchCornerRefresh(() => { void hardReload(); }) : undefined;
    if (!import.meta.env.PROD || display) return () => stopGesture?.();
    const stopUpdates = watchDeployments(__FRAME_BUILD_ID__, release => { update = release.id; });
    return () => stopUpdates();
  });
</script>
{@render children()}
{#if update}<aside class="release-notice" role="status">An app update is ready. Save your draft first.<button onclick={() => { if (confirm('Reload the app? Unsaved edits will be lost.')) reloadForRelease(__FRAME_BUILD_ID__, update); }}>Reload app</button></aside>{/if}
<style>.release-notice{position:fixed;z-index:1000;bottom:16px;left:50%;transform:translateX(-50%);max-width:calc(100vw - 32px);padding:12px 16px;background:#173746;color:#fff;border-radius:12px;box-shadow:0 5px 20px #0003;font:14px system-ui;display:flex;align-items:center;gap:14px}.release-notice button{padding:8px 12px;background:#fff;color:#173746;border:0;border-radius:6px;cursor:pointer;white-space:nowrap}</style>
