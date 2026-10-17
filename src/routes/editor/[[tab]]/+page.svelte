<script lang="ts">
  import Editor from '../../../Editor.svelte';
  let { data } = $props();
</script>

<Editor workspace={data.workspace} />
