<script lang="ts">
  import {weatherGlyph} from './weather-icons';
  let {code, isDay = true, eink = false}: {code:number|null; isDay?:boolean; eink?:boolean} = $props();
  const uid = $props.id();
  const markup = $derived(weatherGlyph(code, isDay, eink, uid));
</script>
<span class="glyph" aria-hidden="true">{@html markup}</span>
<style>
  .glyph { display:block; width:100%; height:100%; }
  .glyph :global(svg) { display:block; width:100%; height:100%; }
  :global(main.display.eink) .glyph { color:#000; }
</style>
