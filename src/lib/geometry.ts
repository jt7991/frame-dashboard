export interface Box { x: number; y: number; w: number; h: number }
export type ResizeAxis = 'width' | 'height' | 'both';
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
export function moveBox(box: Box, dx: number, dy: number): Box {
  return { ...box, x: clamp(box.x + dx, 0, 12 - box.w), y: clamp(box.y + dy, 0, 8 - box.h) };
}
export function resizeBox(box: Box, axis: ResizeAxis, dx: number, dy: number): Box {
  return { ...box,
    w: axis === 'height' ? box.w : clamp(box.w + dx, 1, 12 - box.x),
    h: axis === 'width' ? box.h : clamp(box.h + dy, 1, 8 - box.y),
  };
}
/** Viewport pixels from one cell origin to the next. `scale` is a CSS transform around the panel. */
export function gridPitch(cell: number, gap: number, scale = 1) {
  const factor = Number.isFinite(scale) && scale > 0 ? scale : 1;
  if (!Number.isFinite(cell) || !Number.isFinite(gap)) return 0;
  return (cell + gap) * factor;
}
export function pointerCells(delta: number, pitch: number) {
  if (!Number.isFinite(delta) || !(pitch > 0)) return 0;
  return Math.round(delta / pitch);
}
