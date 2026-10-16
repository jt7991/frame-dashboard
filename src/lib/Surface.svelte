<script lang="ts">
  import WidgetView from './Widget.svelte';
  import SeasonalEffects from './SeasonalEffects.svelte';
  import { themeStyle, type Layout } from './layout';
  import { einkFrame } from './eink';
  import './eink.css';
  let { layout, urls, label = 'Published dashboard', mode='display' }: { layout: Layout; urls: Record<string,string>; label?: string; mode?:'editor'|'display' } = $props();
  const eink = einkFrame(location.search);
</script>
<main class="display" class:eink={Boolean(eink)} data-eink={eink ? 'true' : undefined} style={eink ? `--eink-width:${eink.width}px;--eink-height:${eink.height}px` : themeStyle(layout)} aria-label={label}>
  {#each layout.widgets as widget (widget.id)}
    <section style:grid-column={`${widget.x+1} / span ${widget.w}`} style:grid-row={`${widget.y+1} / span ${widget.h}`} aria-label={widget.settings.title}>
      <WidgetView {widget} {urls} season={layout.theme.holiday || 'none'} weatherMode={mode} eink={Boolean(eink)} />
    </section>
  {/each}
  {#if !eink}<SeasonalEffects theme={layout.theme}/>{/if}
</main>
<style>
  .display { position:relative; box-sizing:border-box; width:100vw; height:100vh; display:grid; grid-template-columns:repeat(12,minmax(0,1fr)); grid-template-rows:repeat(8,minmax(0,1fr)); gap:var(--screen-gap); padding:calc(var(--screen-gap)*2.25); background:var(--screen-bg); overflow:hidden; }
  section { container-type:size; min-width:0; min-height:0; }
</style>
