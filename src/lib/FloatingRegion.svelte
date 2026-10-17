<script lang="ts">
  import type {Snippet} from 'svelte';
  import type {OverlayPosition} from './layout';
  import {moveOverlay,resizeOverlay,type Rect} from './overlay-position';
  let {position={x:0,y:0},label,editable=false,onmove,children,contentWidth,defaultAlign='left',anchorRight=false,anchorBottom=false}:{position?:OverlayPosition;label:string;editable?:boolean;onmove?:(position:OverlayPosition)=>void;children:Snippet;contentWidth?:number;defaultAlign?:'left'|'right';anchorRight?:boolean;anchorBottom?:boolean}=$props();
  let element=$state<HTMLDivElement>(),naturalWidth=$state(0),naturalHeight=$state(0);
  let drag=$state<{pointer:number;x:number;y:number;start:OverlayPosition;region:Rect;frame:Rect;resize:boolean}|null>(null);
  let ghost=$state<OverlayPosition|null>(null);
  const offset=$derived(ghost || position);
  const scale=$derived(offset.scale ?? 1);
  const align=$derived(offset.align || defaultAlign);
  function cancel(){drag=null;ghost=null;}
  function begin(event:PointerEvent,resize=false){
    if(!editable||event.button!==0||!event.isPrimary||!element)return;
    const frame=element.closest('.horizon')?.getBoundingClientRect();if(!frame)return;
    event.preventDefault();event.stopPropagation();
    (event.currentTarget as HTMLButtonElement).focus({preventScroll:true});
    (event.currentTarget as HTMLButtonElement).setPointerCapture(event.pointerId);
    drag={pointer:event.pointerId,x:event.clientX,y:event.clientY,start:{...position},region:element.getBoundingClientRect(),frame,resize};
  }
  function move(event:PointerEvent){
    if(!drag||event.pointerId!==drag.pointer)return;
    const dx=event.clientX-drag.x,dy=event.clientY-drag.y;
    ghost=drag.resize?resizeOverlay(drag.start,dx,dy,drag.region,drag.frame,anchorRight,anchorBottom):moveOverlay(drag.start,dx,dy,drag.region,drag.frame);
  }
  function end(event:PointerEvent){
    if(!drag||event.pointerId!==drag.pointer)return;
    if(ghost)onmove?.(ghost);
    cancel();
  }
  function keys(event:KeyboardEvent,resize=false){
    if(event.key==='Escape'){cancel();return;}
    if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(event.key)||!element)return;
    event.preventDefault();const frame=element.closest('.horizon')?.getBoundingClientRect();if(!frame)return;
    const region=element.getBoundingClientRect();
    if(resize){
      const change=(event.key==='ArrowLeft'||event.key==='ArrowUp'?-1:1)*(event.shiftKey?.1:.025)/(position.scale ?? 1);
      onmove?.(resizeOverlay(position,region.width*change,region.height*change,region,frame,anchorRight,anchorBottom));
    }else{
      const step=event.shiftKey?.05:.01;
      const dx=event.key==='ArrowLeft'?-frame.width*step:event.key==='ArrowRight'?frame.width*step:0;
      const dy=event.key==='ArrowUp'?-frame.height*step:event.key==='ArrowDown'?frame.height*step:0;
      onmove?.(moveOverlay(position,dx,dy,region,frame));
    }
  }
</script>
<svelte:window onblur={cancel}/>
<div class="floating-region" class:editable class:dragging={Boolean(drag)} bind:this={element} style:width={naturalWidth?`${naturalWidth*scale}px`:undefined} style:height={naturalHeight?`${naturalHeight*scale}px`:undefined} style:transform={`translate(calc(var(--hu)*${offset.x}),calc(var(--hv)*${offset.y}))`} style:--overlay-align={align} style:--overlay-symbol-margin={align==='right'?'auto':'0px'} style:--overlay-justify={align==='left'?'flex-start':'flex-end'}>
  <div class="floating-content" bind:clientWidth={naturalWidth} bind:clientHeight={naturalHeight} style:width={contentWidth?`${contentWidth}px`:'max-content'} style:transform={`scale(${scale})`}>{@render children()}</div>
  {#if editable}
    <button type="button" class="drag-handle" aria-label={`Move ${label}. Drag or use arrow keys; Shift moves faster.`} onpointerdown={event=>begin(event)} onpointermove={move} onpointerup={end} onpointercancel={cancel} onlostpointercapture={cancel} onkeydown={event=>keys(event)}><span>Move {label}</span></button>
    <button type="button" class="resize-handle" aria-label={`Resize ${label}. Drag or use arrow keys. ${Math.round(scale*100)} percent.`} title={`Resize ${label}`} onpointerdown={event=>begin(event,true)} onpointermove={move} onpointerup={end} onpointercancel={cancel} onlostpointercapture={cancel} onkeydown={event=>keys(event,true)}><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="m4 12 8-8M8 12l4-4"/></svg></button>
  {/if}
</div>
<style>
  .floating-region { position:relative;width:max-content; }
  .floating-content { transform-origin:top left;text-align:var(--overlay-align);display:flow-root; }
  .editable { touch-action:none; }
  .dragging { z-index:10; }
  .drag-handle { position:absolute;inset:0;width:100%;height:100%;padding:0;border:1px dashed #ffffff80;border-radius:0;background:transparent;color:white;cursor:grab;touch-action:none;box-shadow:none; }
  .drag-handle:hover,.drag-handle:focus-visible { border-color:white;background:#ffffff0a;outline:2px solid #80d9cb;outline-offset:2px; }
  .dragging .drag-handle { cursor:grabbing;border-color:#80d9cb; }
  .drag-handle span { position:absolute;left:0;top:100%;padding:3px 6px;background:#102d3b;color:#fff;font:11px system-ui,sans-serif;line-height:1.4;opacity:0;pointer-events:none;white-space:nowrap; }
  .drag-handle:hover span,.drag-handle:focus-visible span,.dragging .drag-handle span { opacity:1; }
  .resize-handle { position:absolute;right:-12px;bottom:-12px;z-index:2;width:28px;height:28px;padding:5px;border:1px solid #80d9cb;border-radius:4px;background:#102d3b;color:white;cursor:nwse-resize;touch-action:none; }
  .resize-handle:hover { background:#173d4d; }
  .resize-handle:focus-visible { outline:3px solid #80d9cb;outline-offset:3px; }
  .resize-handle svg { display:block;width:100%;height:100%; }
</style>
