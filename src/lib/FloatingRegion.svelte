<script lang="ts">
  import type {Snippet} from 'svelte';
  import type {OverlayPosition} from './layout';
  import {moveOverlay,type Rect} from './overlay-position';
  let {position={x:0,y:0},label,editable=false,onmove,children}:{position?:OverlayPosition;label:string;editable?:boolean;onmove?:(position:OverlayPosition)=>void;children:Snippet}=$props();
  let element=$state<HTMLDivElement>();
  let drag=$state<{pointer:number;x:number;y:number;start:OverlayPosition;region:Rect;frame:Rect}|null>(null);
  let ghost=$state<OverlayPosition|null>(null);
  const offset=$derived(ghost || position);
  function cancel(){drag=null;ghost=null;}
  function begin(event:PointerEvent){
    if(!editable||event.button!==0||!event.isPrimary||!element)return;
    const frame=element.closest('.horizon')?.getBoundingClientRect();if(!frame)return;
    event.preventDefault();
    (event.currentTarget as HTMLButtonElement).focus({preventScroll:true});
    (event.currentTarget as HTMLButtonElement).setPointerCapture(event.pointerId);
    drag={pointer:event.pointerId,x:event.clientX,y:event.clientY,start:{...position},region:element.getBoundingClientRect(),frame};
  }
  function move(event:PointerEvent){
    if(!drag||event.pointerId!==drag.pointer)return;
    ghost=moveOverlay(drag.start,event.clientX-drag.x,event.clientY-drag.y,drag.region,drag.frame);
  }
  function end(event:PointerEvent){
    if(!drag||event.pointerId!==drag.pointer)return;
    if(ghost)onmove?.(ghost);
    cancel();
  }
  function keys(event:KeyboardEvent){
    if(event.key==='Escape'){cancel();return;}
    if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(event.key)||!element)return;
    event.preventDefault();const frame=element.closest('.horizon')?.getBoundingClientRect();if(!frame)return;
    const step=event.shiftKey?.05:.01;
    const dx=event.key==='ArrowLeft'?-frame.width*step:event.key==='ArrowRight'?frame.width*step:0;
    const dy=event.key==='ArrowUp'?-frame.height*step:event.key==='ArrowDown'?frame.height*step:0;
    onmove?.(moveOverlay(position,dx,dy,element.getBoundingClientRect(),frame));
  }
</script>
<svelte:window onblur={cancel}/>
<div class="floating-region" class:editable class:dragging={Boolean(drag)} bind:this={element} style:transform={`translate(calc(var(--hu)*${offset.x}),calc(var(--hv)*${offset.y}))`}>
  {@render children()}
  {#if editable}<button type="button" class="drag-handle" aria-label={`Move ${label}. Drag or use arrow keys; Shift moves faster.`} onpointerdown={begin} onpointermove={move} onpointerup={end} onpointercancel={cancel} onlostpointercapture={cancel} onkeydown={keys}><span>Move {label}</span></button>{/if}
</div>
<style>
  .floating-region { position:relative; }
  .editable { touch-action:none; }
  .dragging { z-index:10; }
  .drag-handle { position:absolute;inset:0;width:100%;height:100%;padding:0;border:1px dashed #ffffff80;border-radius:0;background:transparent;color:white;cursor:grab;touch-action:none;box-shadow:none; }
  .drag-handle:hover,.drag-handle:focus-visible { border-color:white;background:#ffffff0a;outline:2px solid #80d9cb;outline-offset:2px; }
  .dragging .drag-handle { cursor:grabbing;border-color:#80d9cb; }
  .drag-handle span { position:absolute;left:0;top:100%;padding:3px 6px;background:#102d3b;color:#fff;font:11px system-ui,sans-serif;line-height:1.4;opacity:0;pointer-events:none;white-space:nowrap; }
  .drag-handle:hover span,.drag-handle:focus-visible span,.dragging .drag-handle span { opacity:1; }
</style>
