<script lang="ts">
  import { page } from '$app/state';
</script>

<main class="route-error">
  <h1>Unable to open this page.</h1>
  <p role="alert">{page.error?.message || 'Check your connection and try again.'}</p>
  <button onclick={() => location.reload()}>Retry</button>
  <a href="/editor">Open editor</a>
</main>

<style>
  .route-error { min-height:100vh; display:flex; flex-direction:column; align-items:center; justify-content:center; gap:16px; padding:32px; text-align:center; }
</style>
