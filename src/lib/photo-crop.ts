import type { PhotoCrop, Widget } from './layout';

export const centeredCrop: PhotoCrop = { x: 0.5, y: 0.5, zoom: 1 };

// Object position and transform origin share an anchor. At either extreme,
// the corresponding edge stays flush with the frame, even after zooming.
export function photoStyle(crop?: PhotoCrop, fit = 'cover'): string {
  if (!crop) return fit === 'contain' ? 'object-fit:contain' : 'object-fit:cover';
  const position = `${crop.x * 100}% ${crop.y * 100}%`;
  return `object-fit:cover;object-position:${position};transform-origin:${position};transform:scale(${Number(crop.zoom)})`;
}

const clamp = (value: number) => Math.max(0, Math.min(1, value));

/** The anchor describes a fraction of the excess image, not of the viewport.
 * Keep the same point under the pointer (or frame center) as zoom changes. */
export function moveCrop(
  crop: PhotoCrop, imageAspect: number, frame: {width: number; height: number},
  dx: number, dy: number, zoom = crop.zoom, pivotX = 0.5, pivotY = 0.5
): PhotoCrop {
  zoom = Math.min(4, Math.max(1, zoom));
  const ratio = imageAspect * frame.height / frame.width;
  function axis(anchor: number, size: number, delta: number, pivot: number) {
    const excess = size * zoom - 1;
    if (excess < 1e-6) return 0.5;
    const before = anchor * (size * crop.zoom - 1) + pivot;
    return clamp((before * zoom / crop.zoom - pivot - delta) / excess);
  }
  return {
    x: axis(crop.x, Math.max(1, ratio), dx / frame.width, pivotX),
    y: axis(crop.y, Math.max(1, 1 / ratio), dy / frame.height, pivotY),
    zoom
  };
}

// The display grid has 2.25 gaps of padding on each side and one gap between tracks.
export function widgetPhotoSize(widget: Widget, gap: number) {
  const width = (1920 - 3.5 * gap) * widget.w / 12 - gap;
  const height = (1080 - 3.5 * gap) * widget.h / 8 - gap;
  return { width, height };
}
