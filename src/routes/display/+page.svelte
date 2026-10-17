<script lang="ts">
  import Display from '../../Display.svelte';
  import { page } from '$app/state';
</script>

{#key page.url.search}<Display />{/key}
