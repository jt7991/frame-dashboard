<script lang="ts">
  import Horizon from './Horizon.svelte';
  import WidgetView from './Widget.svelte';
  import SeasonalEffects from './SeasonalEffects.svelte';
  import { themeStyle, type Layout } from './layout';
  let { layout, urls, label = 'Published dashboard', mode='display' }: { layout: Layout; urls: Record<string,string>; label?: string; mode?:'editor'|'display' } = $props();
</script>
{#if layout.theme.presentation === 'horizon'}
  <main class="horizon-display" aria-label={label}><Horizon {layout} {urls} {mode}/></main>
{:else}
<main class="display" style={themeStyle(layout)} aria-label={label}>
  {#each layout.widgets as widget (widget.id)}
    <section style:grid-column={`${widget.x+1} / span ${widget.w}`} style:grid-row={`${widget.y+1} / span ${widget.h}`} aria-label={widget.settings.title}>
      <WidgetView {widget} {urls} season={layout.theme.holiday || 'none'} weatherMode={mode} />
    </section>
  {/each}
  <SeasonalEffects theme={layout.theme}/>
</main>
{/if}
<style>
  .horizon-display { width:100vw;height:100vh;overflow:hidden; }
  .display { position:relative; box-sizing:border-box; width:100vw; height:100vh; display:grid; grid-template-columns:repeat(12,minmax(0,1fr)); grid-template-rows:repeat(8,minmax(0,1fr)); gap:var(--screen-gap); padding:calc(var(--screen-gap)*2.25); background:var(--screen-bg); overflow:hidden; }
  section { container-type:size; min-width:0; min-height:0; }
</style>
