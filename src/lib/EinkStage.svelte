<script lang="ts">
  import { onMount } from 'svelte';
  import type { Layout } from './layout';
  import { overlaps, withSurfacePreferences } from './layout';
  import { gridPitch, moveBox, pointerCells, resizeBox, type Box, type ResizeAxis } from './geometry';
  import EinkWidget from './EinkWidget.svelte';
  let { layout, mode = 'display', label = 'E-ink panel', embedded = false, width, height, selected = '', showHandles = true, onselect, oninspect, onmessage }: {
    layout: Layout; mode?: 'editor' | 'display'; label?: string; embedded?: boolean; width: number; height: number; selected?: string; showHandles?: boolean; onselect?: (id: string) => void; oninspect?: (id: string) => void; onmessage?: (message: string) => void;
  } = $props();
  let now = $state(new Date());
  let panel: HTMLElement | undefined;
  let dragged = false;
  let interaction = $state<{
    id: string; mode: 'move' | ResizeAxis; pointerId: number;
    px: number; py: number; stepX: number; stepY: number; original: Box;
  } | null>(null);
  let ghost = $state<Box | null>(null);
  const invalid = $derived(Boolean(interaction && ghost && overlaps({ ...ghost, id: interaction.id }, layout.widgets)));
  function cancel() { interaction = null; ghost = null; }
  function pitch() {
    if (!panel) return null;
    const style = getComputedStyle(panel);
    const rect = panel.getBoundingClientRect();
    const scaleX = panel.offsetWidth > 0 ? rect.width / panel.offsetWidth : 1;
    const scaleY = panel.offsetHeight > 0 ? rect.height / panel.offsetHeight : 1;
    const stepX = gridPitch(parseFloat(style.gridTemplateColumns.split(' ')[0]), parseFloat(style.columnGap), scaleX);
    const stepY = gridPitch(parseFloat(style.gridTemplateRows.split(' ')[0]), parseFloat(style.rowGap), scaleY);
    return stepX > 0 && stepY > 0 ? { stepX, stepY } : null;
  }
  function begin(event: PointerEvent, id: string, dragMode: 'move' | ResizeAxis = 'move') {
    if (!onselect || event.button !== 0 || !event.isPrimary || interaction) return;
    event.preventDefault(); event.stopPropagation();
    dragged = false;
    onselect(id);
    const widget = layout.widgets.find(item => item.id === id);
    const step = pitch();
    if (!widget || !step) return;
    const original = { x: widget.x, y: widget.y, w: widget.w, h: widget.h };
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    interaction = { id, mode: dragMode, pointerId: event.pointerId, px: event.clientX, py: event.clientY, ...step, original };
    ghost = { ...original };
  }
  function move(event: PointerEvent) {
    if (!interaction || event.pointerId !== interaction.pointerId) return;
    if (Math.hypot(event.clientX - interaction.px, event.clientY - interaction.py) > 6) dragged = true;
    const dx = pointerCells(event.clientX - interaction.px, interaction.stepX);
    const dy = pointerCells(event.clientY - interaction.py, interaction.stepY);
    ghost = interaction.mode === 'move' ? moveBox(interaction.original, dx, dy) : resizeBox(interaction.original, interaction.mode, dx, dy);
  }
  function end(event: PointerEvent) {
    if (!interaction || !ghost || event.pointerId !== interaction.pointerId) return;
    const widget = layout.widgets.find(item => item.id === interaction!.id);
    if (widget) {
      if (invalid) onmessage?.('That space is occupied. The widget was left unchanged.');
      else Object.assign(widget, ghost);
    }
    cancel();
  }
  function resizeWithKeys(event: KeyboardEvent, id: string, axis: ResizeAxis) {
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return;
    event.preventDefault(); event.stopPropagation();
    const widget = layout.widgets.find(item => item.id === id);
    if (!widget) return;
    const next = resizeBox(widget, axis, event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0, event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0);
    if (overlaps({ ...widget, ...next }, layout.widgets)) onmessage?.('That space is occupied. The widget was left unchanged.');
    else Object.assign(widget, next);
  }
  function onKey(event: KeyboardEvent) { if (event.key === 'Escape') cancel(); }
  onMount(() => {
    let timer = 0;
    const arm = () => { now = new Date(); timer = window.setTimeout(arm, 60000 - (Date.now() % 60000)); };
    timer = window.setTimeout(arm, 60000 - (Date.now() % 60000));
    if (onselect) {
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', end);
      window.addEventListener('pointercancel', cancel);
      window.addEventListener('keydown', onKey);
      window.addEventListener('blur', cancel);
    }
    return () => {
      clearTimeout(timer);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', cancel);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('blur', cancel);
    };
  });
</script>

<main class="eink-panel" class:embedded data-eink="panel" style={`--eink-width:${width}px;--eink-height:${height}px`} aria-label={label} bind:this={panel}>
  {#each layout.widgets as widget (widget.id)}
    {@const position = interaction?.id === widget.id && ghost ? ghost : widget}
    <section class:editor={Boolean(onselect)} class:selected={selected === widget.id} class:manipulating={interaction?.id === widget.id} class:invalid={interaction?.id === widget.id && invalid} style:grid-column={`${position.x + 1} / span ${position.w}`} style:grid-row={`${position.y + 1} / span ${position.h}`} aria-label={widget.settings.title}>
      <EinkWidget widget={withSurfacePreferences(layout,widget)} {now} {mode} />
      {#if onselect}
        <button type="button" class="move" aria-label={`Select ${widget.settings.title}`} aria-pressed={selected === widget.id} onpointerdown={event => begin(event, widget.id)} onclick={event=>{if(event.detail===0||!dragged){onselect?.(widget.id);oninspect?.(widget.id);}}} ondragstart={event => event.preventDefault()}>
        </button>
        {#if showHandles && selected === widget.id}
          <button type="button" class="resize-handle resize-width" title="Drag to change width. Left/right arrow keys also work." aria-label={`Resize ${widget.settings.title} width`} onpointerdown={event => begin(event, widget.id, 'width')} onkeydown={event => resizeWithKeys(event, widget.id, 'width')}><span aria-hidden="true"></span></button>
          <button type="button" class="resize-handle resize-height" title="Drag to change height. Up/down arrow keys also work." aria-label={`Resize ${widget.settings.title} height`} onpointerdown={event => begin(event, widget.id, 'height')} onkeydown={event => resizeWithKeys(event, widget.id, 'height')}><span aria-hidden="true"></span></button>
          <button type="button" class="resize-handle resize-both" title="Drag the corner to resize. Arrow keys also work." aria-label={`Resize ${widget.settings.title} width and height`} onpointerdown={event => begin(event, widget.id, 'both')} onkeydown={event => resizeWithKeys(event, widget.id, 'both')}><svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M6 16 16 6M11 16l5-5"/></svg></button>
        {/if}
        {#if interaction?.id === widget.id}<span class="dimensions" class:blocked={invalid} role="status">{invalid ? 'Space occupied' : `${position.w} × ${position.h}`}</span>{/if}
      {/if}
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
  section.editor { outline:2px solid transparent; outline-offset:2px; }
  section.editor:hover { outline-color:#6aaca9; }
  section.editor.selected { outline-color:#0ca397; z-index:1; }
  section.editor.manipulating { z-index:2; }
  section.editor.invalid { outline-color:#ef9b83; }
  .move { position:absolute; inset:0; display:block; width:100%; height:100%; min-height:0; margin:0; padding:0; border:0; border-radius:0; background:transparent; cursor:grab; touch-action:none; user-select:none; }
  .move:hover { background:transparent; border-color:transparent; }
  .manipulating .move { cursor:grabbing; }
  .move:focus-visible { outline:3px solid #000; outline-offset:-3px; }
  .resize-handle { position:absolute; display:flex; align-items:center; justify-content:center; padding:0; min-height:0; margin:0; border:0; border-radius:5px; background:transparent; color:#000; touch-action:none; z-index:3; }
  .resize-handle::before { content:''; position:absolute; left:50%; top:50%; transform:translate(-50%,-50%); width:14px; height:26px; border:1px solid #000; border-radius:4px; background:#fff; }
  .resize-handle:hover { background:transparent; }
  .resize-handle:hover::before { background:#fff; }
  .resize-handle span,.resize-handle svg { position:relative; z-index:1; }
  .resize-height::before { width:26px; height:14px; }
  .resize-both::before { width:24px; height:24px; }
  .resize-handle:focus-visible { outline:3px solid #000; outline-offset:2px; }
  .resize-width { width:22px; height:36px; right:-7px; top:50%; transform:translateY(-50%); cursor:ew-resize; }
  .resize-width span { width:3px; height:14px; background:currentColor; border-radius:2px; }
  .resize-height { width:36px; height:22px; bottom:-7px; left:50%; transform:translateX(-50%); cursor:ns-resize; }
  .resize-height span { width:14px; height:3px; background:currentColor; border-radius:2px; }
  .resize-both { width:30px; height:30px; bottom:-7px; right:-7px; cursor:nwse-resize; }
  .dimensions { position:absolute; left:8px; bottom:8px; z-index:4; padding:4px 8px; border:2px solid #000; border-radius:0; background:#fff; color:#000; font:600 11px system-ui,sans-serif; pointer-events:none; }
  .dimensions.blocked { background:#000; color:#fff; }
  @media(pointer:coarse) { .resize-handle { width:36px; height:36px; } .resize-both { width:40px; height:40px; } }
</style>
