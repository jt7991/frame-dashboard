<script lang="ts">
  import { onMount } from 'svelte';
  import type { Layout } from './layout';
  import EinkWidget from './EinkWidget.svelte';
  let { layout, mode = 'display', label = 'E-ink panel', embedded = false, width, height, selected = '', onselect }: {
    layout: Layout; mode?: 'editor' | 'display'; label?: string; embedded?: boolean; width: number; height: number; selected?: string; onselect?: (id: string) => void;
  } = $props();
  let now = $state(new Date());
  onMount(() => {
    let timer = 0;
    const arm = () => { now = new Date(); timer = window.setTimeout(arm, 60000 - (Date.now() % 60000)); };
    timer = window.setTimeout(arm, 60000 - (Date.now() % 60000));
    return () => clearTimeout(timer);
  });
</script>

<main class="eink-panel" class:embedded data-eink="panel" style={`--eink-width:${width}px;--eink-height:${height}px`} aria-label={label}>
  {#each layout.widgets as widget (widget.id)}
    <section style:grid-column={`${widget.x + 1} / span ${widget.w}`} style:grid-row={`${widget.y + 1} / span ${widget.h}`} aria-label={widget.settings.title}>
      <EinkWidget {widget} {now} {mode} />
      {#if onselect}<button type="button" class="pick" aria-label={`Select ${widget.settings.title}`} aria-pressed={selected === widget.id} onclick={() => onselect?.(widget.id)}></button>{/if}
    </section>
  {/each}
</main>

<style>
  @font-face { font-family:'Frame Device'; src:url('/fonts/nunito-sans.woff2') format('woff2'); font-weight:400 800; font-style:normal; font-display:swap; }
  :global(html:has(main.eink-panel:not(.embedded))),
  :global(body:has(main.eink-panel:not(.embedded))) { background:#fff; overflow:hidden; }
  .eink-panel {
    box-sizing:border-box; width:var(--eink-width); height:var(--eink-height);
    display:grid; grid-template-columns:repeat(12, minmax(0, 1fr)); grid-template-rows:repeat(8, minmax(0, 1fr));
    gap:4px; padding:6px; background:#fff; color:#000; overflow:hidden;
    -webkit-font-smoothing:none; text-rendering:geometricPrecision;
  }
  .eink-panel:not(.embedded) { position:fixed; left:50%; top:50%; transform:translate(-50%, -50%); }
  .eink-panel, .eink-panel :global(*) { animation:none !important; transition:none !important; box-shadow:none !important; text-shadow:none !important; }
  section { position:relative; container-type:size; min-width:0; min-height:0; }
  .pick { position:absolute; inset:0; border:0; padding:0; background:transparent; cursor:pointer; }
  .pick:focus-visible { outline:3px solid #000; outline-offset:-3px; }
</style>
