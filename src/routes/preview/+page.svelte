<script lang="ts">
  import Preview from '../../Preview.svelte';
  import { page } from '$app/state';
</script>

{#key page.url.search}<Preview />{/key}
