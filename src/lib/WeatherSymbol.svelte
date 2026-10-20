<script lang="ts">
  import {weatherIcon} from './weather';
  import {weatherGlyph} from './weather-icons';
  let {code, isDay = true, eink = false}: {code:number|null; isDay?:boolean; eink?:boolean} = $props();
  const uid = $props.id();
  const icon = $derived(weatherIcon(code, isDay));
  const markup = $derived(weatherGlyph(code, isDay, eink, uid));
</script>
{#if eink}
  <span class="glyph" aria-hidden="true">{@html markup}</span>
{:else}
  <img class="weather-symbol" src={`/weather-icons/${icon}.svg`} alt="" aria-hidden="true" draggable="false" width="128" height="128"/>
{/if}
<style>
  .glyph, .weather-symbol { display:block; width:100%; height:100%; }
  .glyph :global(svg) { display:block; width:100%; height:100%; }
  .weather-symbol { object-fit:contain; }
  :global(main.display.eink) .glyph { color:#000; }
  :global(main.eink-panel) .glyph { color:#000; }
</style>
