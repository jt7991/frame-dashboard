<script lang="ts">
  import WidgetView from './Widget.svelte';
  import SeasonalEffects from './SeasonalEffects.svelte';
  import { themeStyle, overlaps, withSurfacePreferences, isWidgetType, type Layout, type Widget, type WidgetType } from './layout';
  import { moveBox, resizeBox, type Box, type ResizeAxis } from './geometry';
  let { layout = $bindable(), widgets, selected = $bindable(''), urls, onmessage, dragType = '', showHandles = true, oninspect, ondrop }: { layout: Layout; widgets: Widget[]; selected: string; urls: Record<string,string>; onmessage: (message:string) => void; dragType?: WidgetType | ''; showHandles?: boolean; oninspect?: (id: string) => void; ondrop?: (type: WidgetType, x: number, y: number) => void } = $props();
  let canvas: HTMLDivElement;
  let dragged = false;
  let canvasWidth = $state(1920);
  let interaction = $state<{
    id: string; mode: 'move' | ResizeAxis; pointerId: number;
    px: number; py: number; stepX: number; stepY: number; original: Box;
  } | null>(null);
  let ghost = $state<Box | null>(null);
  let drop = $state<{x:number;y:number;w:number;h:number;invalid:boolean} | null>(null);
  const invalid = $derived(Boolean(interaction && ghost && overlaps({ ...ghost, id: interaction.id }, widgets)));
  function cancel() { interaction = null; ghost = null; }
  $effect(()=>{ if(!dragType) drop=null; });
  function begin(event: PointerEvent, id: string, mode: 'move' | ResizeAxis = 'move') {
    if (event.button !== 0 || !event.isPrimary || interaction) return;
    event.preventDefault(); event.stopPropagation();
    dragged = false;
    selected = id;
    const widget = widgets.find(w => w.id === id);
    if (!widget) return;
    const style = getComputedStyle(canvas);
    const stepX = parseFloat(style.gridTemplateColumns.split(' ')[0]) + parseFloat(style.columnGap);
    const stepY = parseFloat(style.gridTemplateRows.split(' ')[0]) + parseFloat(style.rowGap);
    const original = { x: widget.x, y: widget.y, w: widget.w, h: widget.h };
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    interaction = { id, mode, pointerId: event.pointerId, px: event.clientX, py: event.clientY, stepX, stepY, original };
    ghost = { ...original };
  }
  function move(event: PointerEvent) {
    if (!interaction || event.pointerId !== interaction.pointerId) return;
    if (Math.hypot(event.clientX - interaction.px, event.clientY - interaction.py) > 6) dragged = true;
    const dx = Math.round((event.clientX - interaction.px) / interaction.stepX);
    const dy = Math.round((event.clientY - interaction.py) / interaction.stepY);
    ghost = interaction.mode === 'move' ? moveBox(interaction.original, dx, dy) : resizeBox(interaction.original, interaction.mode, dx, dy);
  }
  function end(event: PointerEvent) {
    if (!interaction || !ghost || event.pointerId !== interaction.pointerId) return;
    const widget = widgets.find(w => w.id === interaction!.id);
    if (widget) {
      if (invalid) onmessage('That space is occupied. The widget was left unchanged.');
      else Object.assign(widget, ghost);
    }
    cancel();
  }
  function resizeWithKeys(event: KeyboardEvent, id: string, axis: ResizeAxis) {
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return;
    event.preventDefault(); event.stopPropagation();
    const widget = widgets.find(w => w.id === id);
    if (!widget) return;
    const next = resizeBox(widget, axis, event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0, event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0);
    if (overlaps({ ...widget, ...next }, widgets)) onmessage('That space is occupied. The widget was left unchanged.');
    else Object.assign(widget, next);
  }
  function px(value:string){const n=parseFloat(value);return Number.isFinite(n)?n:0;}
  function cellFrom(event:DragEvent){
    const rect=canvas.getBoundingClientRect();
    const style=getComputedStyle(canvas);
    const padX=px(style.paddingLeft),padY=px(style.paddingTop);
    const gapX=px(style.columnGap),gapY=px(style.rowGap);
    const innerW=rect.width-padX-px(style.paddingRight);
    const innerH=rect.height-padY-px(style.paddingBottom);
    const col=(innerW-gapX*11)/12,row=(innerH-gapY*7)/8;
    if(col<=0||row<=0)return null;
    const x=Math.floor((event.clientX-rect.left-padX+gapX/2)/(col+gapX));
    const y=Math.floor((event.clientY-rect.top-padY+gapY/2)/(row+gapY));
    if(x<0||y<0||x>11||y>7)return null;
    return {x,y};
  }
  function place(type:WidgetType, cell:{x:number;y:number}){
    const w=4,h=type==='weather'||type==='calendar'?4:2;
    const x=Math.max(0,Math.min(cell.x,12-w)),y=Math.max(0,Math.min(cell.y,8-h));
    return {x,y,w,h,invalid:overlaps({id:'drop',x,y,w,h},widgets)};
  }
  function dragOver(event:DragEvent){
    if(!dragType)return;
    event.preventDefault();
    if(event.dataTransfer)event.dataTransfer.dropEffect='copy';
    const cell=cellFrom(event);
    drop=cell?place(dragType,cell):null;
  }
  function dragLeave(event:DragEvent){
    if(event.currentTarget===canvas&&!canvas.contains(event.relatedTarget as Node))drop=null;
  }
  function dropWidget(event:DragEvent){
    event.preventDefault();
    const raw=dragType||event.dataTransfer?.getData('text/plain')||'';
    const cell=cellFrom(event);
    const placed=raw&&isWidgetType(raw)&&cell?place(raw,cell):null;
    drop=null;
    if(placed&&isWidgetType(raw))ondrop?.(raw,placed.x,placed.y);
  }
</script>
<svelte:window onpointermove={move} onpointerup={end} onpointercancel={cancel} onkeydown={event => { if (event.key === 'Escape') cancel(); }} onblur={cancel} />
<div class="canvas" bind:this={canvas!} bind:clientWidth={canvasWidth} style={themeStyle(layout)} style:gap={`${layout.theme.gap * canvasWidth / 1920}px`} style:padding={`${layout.theme.gap * 2.25 * canvasWidth / 1920}px`} role="group" aria-label="Surface layout preview" ondragover={dragOver} ondragleave={dragLeave} ondrop={dropWidget}>
  {#each widgets as widget (widget.id)}
    {@const position = interaction?.id === widget.id && ghost ? ghost : widget}
    <div class="canvas-widget" class:backdrop={widget.backdrop} class:selected={selected === widget.id} class:manipulating={interaction?.id === widget.id} class:invalid={interaction?.id === widget.id && invalid} style:grid-column={`${position.x+1} / span ${position.w}`} style:grid-row={`${position.y+1} / span ${position.h}`} style:--screen-radius={`${layout.theme.radius * canvasWidth / 1920}px`}>
      <button type="button" class="move-widget" aria-label={`Select ${widget.settings.title}`} aria-pressed={selected === widget.id} onpointerdown={e=>begin(e,widget.id)} onclick={event=>{if(event.detail===0||!dragged){selected=widget.id;oninspect?.(widget.id);}}} ondragstart={e=>e.preventDefault()}>
        <WidgetView widget={withSurfacePreferences(layout,widget)} {urls} season={layout.theme.holiday || 'none'} weatherMode="editor" preview />
      </button>
      {#if showHandles && selected === widget.id}
        <button type="button" class="resize-handle resize-width" title="Drag to change width. Left/right arrow keys also work." aria-label={`Resize ${widget.settings.title} width`} onpointerdown={e=>begin(e,widget.id,'width')} onkeydown={e=>resizeWithKeys(e,widget.id,'width')}><span aria-hidden="true"></span></button>
        <button type="button" class="resize-handle resize-height" title="Drag to change height. Up/down arrow keys also work." aria-label={`Resize ${widget.settings.title} height`} onpointerdown={e=>begin(e,widget.id,'height')} onkeydown={e=>resizeWithKeys(e,widget.id,'height')}><span aria-hidden="true"></span></button>
        <button type="button" class="resize-handle resize-both" title="Drag the corner to resize. Arrow keys also work." aria-label={`Resize ${widget.settings.title} width and height`} onpointerdown={e=>begin(e,widget.id,'both')} onkeydown={e=>resizeWithKeys(e,widget.id,'both')}><svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M6 16 16 6M11 16l5-5"/></svg></button>
      {/if}
      {#if interaction?.id === widget.id}<span class="dimensions" class:blocked={invalid} role="status">{invalid ? 'Space occupied' : `${position.w} × ${position.h}`}</span>{/if}
    </div>
  {/each}
  {#if drop}<div class="drop-preview" class:invalid={drop.invalid} style:grid-column={`${drop.x+1} / span ${drop.w}`} style:grid-row={`${drop.y+1} / span ${drop.h}`}></div>{/if}
  <SeasonalEffects theme={layout.theme} motion={false}/>
</div>
<style>
  .canvas { position:relative; container-type:inline-size; aspect-ratio:16/9; display:grid; grid-template-columns:repeat(12,minmax(0,1fr)); grid-template-rows:repeat(8,minmax(0,1fr)); gap:calc(var(--screen-gap)*.55); padding:calc(var(--screen-gap)*.55); width:100%; background:var(--screen-bg); box-shadow:0 18px 44px #1737461c,0 3px 8px #17374612; border:1px solid #17374626; }
  .canvas-widget { container-type:size; min-width:0; min-height:0; position:relative; border-radius:var(--screen-radius); outline:2px solid transparent; outline-offset:2px; z-index:1; }
  .canvas-widget.backdrop { z-index:0; }
  .move-widget { display:block; width:100%; height:100%; min-height:0; padding:0; margin:0; border:0; border-radius:inherit; cursor:grab; overflow:hidden; background:transparent; text-align:left; touch-action:none; user-select:none; -webkit-user-select:none; }
  .move-widget :global(.widget-content) { pointer-events:none; }
  .canvas-widget:hover { outline-color:#6aaca9; }
  .canvas-widget.selected { outline-color:#0ca397; z-index:1; }
  .canvas-widget.manipulating { z-index:2; }
  .manipulating .move-widget { cursor:grabbing; }
  .canvas-widget.invalid { outline-color:#ef9b83; }
  .move-widget:focus-visible { outline:3px solid #f6ba4c; outline-offset:2px; }
  .resize-handle { position:absolute; display:flex; align-items:center; justify-content:center; padding:0; min-height:0; margin:0; border:0; border-radius:5px; background:transparent; color:#087f83; touch-action:none; z-index:3; }
  .resize-handle::before { content:''; position:absolute; left:50%; top:50%; transform:translate(-50%,-50%); width:14px; height:26px; border:1px solid currentColor; border-radius:4px; background:#fff; }
  .resize-handle:hover { background:transparent; }
  .resize-handle:hover::before { background:#d9f4ee; }
  .resize-handle span,.resize-handle svg { position:relative; z-index:1; }
  .resize-height::before { width:26px; height:14px; }
  .resize-both::before { width:24px; height:24px; }
  .resize-handle:focus-visible { outline:3px solid #f6ba4c; outline-offset:2px; }
  .resize-width { width:22px; height:36px; right:-7px; top:50%; transform:translateY(-50%); cursor:ew-resize; }
  .resize-width span { width:3px; height:14px; background:currentColor; border-radius:2px; }
  .resize-height { width:36px; height:22px; bottom:-7px; left:50%; transform:translateX(-50%); cursor:ns-resize; }
  .resize-height span { width:14px; height:3px; background:currentColor; border-radius:2px; }
  .resize-both { width:30px; height:30px; bottom:-7px; right:-7px; cursor:nwse-resize; }
  .dimensions { position:absolute; left:8px; bottom:8px; padding:4px 8px; border-radius:4px; background:#fff; color:#173746; font:600 11px system-ui,sans-serif; pointer-events:none; }
  .dimensions.blocked { background:#ffdfd5; color:#7b291d; }
  .drop-preview { border:2px dashed #0ca397; border-radius:12px; background:#0ca39722; pointer-events:none; z-index:3; }
  .drop-preview.invalid { border-color:#ef9b83; background:#ef9b8322; }
  @media(pointer:coarse) { .resize-handle { width:36px; height:36px; } .resize-both { width:40px; height:40px; } }
  @media(prefers-reduced-motion:no-preference) { .canvas-widget { transition:outline-color .12s ease-out; } }
</style>
