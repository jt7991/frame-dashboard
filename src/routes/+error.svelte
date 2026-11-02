<script lang="ts">
  import { page } from '$app/state';
  import {onMount} from 'svelte';
  import {pairedDisplayCanReload,recoverDisplayPage} from '../lib/page-recovery';
  const display=$derived(page.url.pathname.startsWith('/display'));
  let recovery=$state('');
  onMount(()=>{
    if(!display || !pairedDisplayCanReload(location.href,false,true))return;
    recovery='Checking the app files before recovering the frame…';
    return recoverDisplayPage(__FRAME_BUILD_ID__,reloaded=>{
      if(!reloaded)recovery='Automatic recovery was already attempted. Use Retry to load a fresh page.';
    });
  });
  function retry(){const url=new URL(location.href);url.searchParams.set('retry',String(Date.now()));location.replace(url.href);}
</script>

<main class="route-error">
  <h1>Unable to open this page.</h1>
  <p role="alert">{page.error?.message || 'Check your connection and try again.'}</p>
  {#if page.error?.reference}<p class="reference">Error: {page.error.reference}</p>{/if}
  {#if recovery}<p role="status">{recovery}</p>{/if}
  <button onclick={retry}>Retry</button>
  {#if !display}<a href="/editor">Open editor</a>{/if}
</main>

<style>
  .route-error { min-height:100vh; display:flex; flex-direction:column; align-items:center; justify-content:center; gap:16px; padding:32px; text-align:center; }
  .route-error p { max-width:min(100%,52rem); overflow-wrap:anywhere; }
</style>
