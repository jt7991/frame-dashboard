<script lang="ts">
  import { untrack } from 'svelte';
  import Icon from './Icon.svelte';
  import PhotoDialog from './PhotoDialog.svelte';
  import type { PhotoCrop } from './layout';
  import { centeredCrop, moveCrop, photoStyle } from './photo-crop';

  let { src, caption, initial, aspect, fit, onapply, onclose }: {
    src: string; caption: string; initial?: PhotoCrop; aspect: number; fit?: string;
    onapply: (value?: PhotoCrop) => void; onclose: () => void;
  } = $props();
  let crop = $state<PhotoCrop | undefined>(untrack(() => initial ?? centeredCrop));
  let current = $derived(crop ?? centeredCrop);
  let frame: HTMLDivElement;
  let imageAspect = $state(0);
  let failed = $state(false);
  let dragging = $state(false);
  const pointers = new Map<number, PointerEvent>();
  let beforeDrag: PhotoCrop | undefined;

  function start(event: PointerEvent) {
    if (event.button !== 0 || !imageAspect || pointers.size >= 2) return;
    frame.setPointerCapture(event.pointerId);
    if (!pointers.size) beforeDrag = crop;
    pointers.set(event.pointerId, event);
    dragging = true;
  }

  function gesture() {
    const [a, b = a] = pointers.values();
    return { x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2,
      distance: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) };
  }

  function drag(event: PointerEvent) {
    if (!pointers.has(event.pointerId)) return;
    const from = gesture();
    pointers.set(event.pointerId, event);
    const to = gesture();
    const box = frame.getBoundingClientRect();
    const zoom = from.distance ? current.zoom * to.distance / from.distance : current.zoom;
    crop = moveCrop(current, imageAspect, box, to.x - from.x, to.y - from.y, zoom,
      (from.x - box.left) / box.width, (from.y - box.top) / box.height);
  }

  function end(event: PointerEvent) {
    if (!pointers.delete(event.pointerId)) return;
    if (event.type === 'pointercancel') {
      pointers.clear();
      crop = beforeDrag;
    }
    dragging = Boolean(pointers.size);
  }

  function zoomTo(value: number) {
    if (imageAspect) crop = moveCrop(current, imageAspect, frame.getBoundingClientRect(), 0, 0, value);
  }

  function pan(event: KeyboardEvent) {
    if (!imageAspect || !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return;
    event.preventDefault();
    const step = event.shiftKey ? 30 : 5;
    const dx = event.key === 'ArrowLeft' ? -step : event.key === 'ArrowRight' ? step : 0;
    const dy = event.key === 'ArrowUp' ? -step : event.key === 'ArrowDown' ? step : 0;
    crop = moveCrop(current, imageAspect, frame.getBoundingClientRect(), dx, dy);
  }

  function apply() {
    // Avoid storing an explicit crop when it matches the slideshow default.
    const original = fit !== 'contain' && current.zoom === 1 && current.x === 0.5 && current.y === 0.5;
    onapply(original ? undefined : crop);
  }
</script>

<PhotoDialog title="Crop photo" applyLabel="Apply crop" onapply={apply} {onclose} disabled={!imageAspect}>
  <div class="editor">
    <div class="stage">
      <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions (The crop viewport is a two-axis control with arrow-key and pointer input.) -->
      <div class="frame" class:dragging bind:this={frame} style:--aspect={aspect}
        role="application" tabindex="0" aria-label="Move photo with arrow keys or drag to reposition"
        onpointerdown={start} onpointermove={drag} onpointerup={end}
        onpointercancel={end} onlostpointercapture={end} onkeydown={pan}>
        {#if failed}
          <p class="error" role="alert">Couldn’t load the photo. Close the crop editor and try again.</p>
        {:else}
          {#if !imageAspect}<p role="status">Loading photo…</p>{/if}
          <img {src} alt={caption} draggable="false" style={photoStyle(crop, fit)}
            onload={event => {
              const image = event.currentTarget as HTMLImageElement;
              imageAspect = image.naturalWidth / image.naturalHeight;
            }}
            onerror={() => { failed = true; imageAspect = 0; }} />
        {/if}
      </div>
    </div>
    <div class="controls">
      <label for="photo-zoom">Zoom</label>
      <button type="button" class="quiet" aria-label="Zoom out" disabled={!imageAspect || current.zoom <= 1}
        onclick={() => zoomTo(current.zoom - 0.1)}><Icon name="minus"/></button>
      <input id="photo-zoom" type="range" min="1" max="4" step="0.01" value={current.zoom}
        disabled={!imageAspect} aria-valuetext={Math.round(current.zoom * 100) + '%'}
        oninput={event => zoomTo(event.currentTarget.valueAsNumber)} />
      <button type="button" class="quiet" aria-label="Zoom in" disabled={!imageAspect || current.zoom >= 4}
        onclick={() => zoomTo(current.zoom + 0.1)}><Icon name="plus"/></button>
      <output for="photo-zoom">{Math.round(current.zoom * 100)}%</output>
    </div>
    <p class="hint">Drag or use the arrow keys to move the photo. This crop only applies to this slideshow.</p>
  </div>
  {#snippet footer()}
    <button type="button" class="quiet reset" onclick={() => crop = undefined} disabled={!imageAspect}>Reset</button>
  {/snippet}
</PhotoDialog>

<style>
  .editor { overflow: auto; overscroll-behavior: contain; padding: 0 var(--pad) 16px; }
  .stage { display: grid; grid-template-columns: minmax(0,1fr); place-items: center; padding: 12px; background: var(--workspace); border-radius: 8px; }
  .frame {
    width: min(100%, calc(52vh * var(--aspect)));
    width: min(100%, calc(52dvh * var(--aspect)));
    aspect-ratio: var(--aspect);
    position: relative; overflow: hidden; cursor: grab;
    background: var(--ink); touch-action: none; user-select: none; -webkit-user-select: none;
  }
  .frame:focus-visible { outline: 3px solid #c58d28; outline-offset: 3px; }
  .frame.dragging { cursor: grabbing; }
  img { display: block; width: 100%; height: 100%; pointer-events: none; }
  .dragging::after, .frame:focus-visible::after {
    content: ''; position: absolute; inset: 0; pointer-events: none;
    background: linear-gradient(to right, #fff9 1px, transparent 1px) -1px 0 / calc(100% / 3) 100%,
                linear-gradient(to bottom, #fff9 1px, transparent 1px) 0 -1px / 100% calc(100% / 3);
  }
  .frame p { position: absolute; inset: 0; display: grid; place-items: center; color: white; padding: 8px; }
  p { text-align: center; margin: 0; }
  .controls { display: flex; align-items: center; max-width: 480px; margin: 12px auto 4px; font-size: 13px; gap: 4px; }
  input { flex: 1; min-width: 0; padding: 0; accent-color: var(--accent); cursor: pointer; }
  output { font-variant-numeric: tabular-nums; min-width: 4ch; text-align: right; }
  button { min-width: 44px; min-height: 44px; padding: 6px; }
  .reset { color: #066f75; }
</style>
