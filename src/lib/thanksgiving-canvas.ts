// Seasonal motion shares one 720p canvas, with no per-leaf DOM/compositor layers.
const WIDTH = 1280, HEIGHT = 720, CELL = 192, FRAMES = 8;
let turkeyAtlas: Promise<HTMLCanvasElement> | undefined;
let leafAtlas: HTMLCanvasElement | undefined;
const random = (min: number, max: number) => min + Math.random() * (max - min);

export function prepareTurkeyAtlas(): Promise<HTMLCanvasElement> {
  if (turkeyAtlas) return turkeyAtlas;
  turkeyAtlas = new Promise<HTMLCanvasElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => {
      try {
        // Normalize transparent padding once; generated cells have different margins.
        const source = document.createElement('canvas');
        source.width = image.naturalWidth; source.height = image.naturalHeight;
        const sourceContext = source.getContext('2d', { willReadFrequently: true });
        if (!sourceContext) throw new Error('Canvas unavailable');
        sourceContext.drawImage(image, 0, 0);
        const pixels = sourceContext.getImageData(0, 0, source.width, source.height).data;
        const bounds = Array.from({ length: FRAMES }, (_, frame) => {
          const left = Math.floor(frame % 4 * source.width / 4), right = Math.floor((frame % 4 + 1) * source.width / 4);
          const top = Math.floor(Math.floor(frame / 4) * source.height / 2), bottom = Math.floor((Math.floor(frame / 4) + 1) * source.height / 2);
          let x1 = right, x2 = left, y1 = bottom, y2 = top;
          for (let y = top; y < bottom; y++) for (let x = left; x < right; x++) {
            if (pixels[(y * source.width + x) * 4 + 3] < 64) continue;
            x1 = Math.min(x1, x); x2 = Math.max(x2, x); y1 = Math.min(y1, y); y2 = Math.max(y2, y);
          }
          if (x2 <= x1 || y2 <= y1) throw new Error('Empty turkey frame');
          return { x: x1, y: y1, w: x2 - x1 + 1, h: y2 - y1 + 1 };
        });
        const atlas = document.createElement('canvas'); atlas.width = CELL * FRAMES; atlas.height = CELL;
        const ctx = atlas.getContext('2d'); if (!ctx) throw new Error('Canvas unavailable');
        const scale = (CELL - 12) / Math.max(...bounds.flatMap(b => [b.w, b.h]));
        bounds.forEach((b, frame) => ctx.drawImage(image, b.x, b.y, b.w, b.h,
          frame * CELL + (CELL - b.w * scale) / 2, CELL - 6 - b.h * scale, b.w * scale, b.h * scale));
        resolve(atlas);
      } catch (error) { reject(error); }
    };
    image.onerror = () => reject(new Error('Turkey sprite unavailable'));
    image.src = '/seasonal/turkey-run.png';
  }).catch(error => { turkeyAtlas = undefined; throw error; });
  return turkeyAtlas;
}

function prepareLeaves() {
  if (leafAtlas) return leafAtlas;
  const atlas = document.createElement('canvas'); atlas.width = 64 * 4; atlas.height = 64;
  const ctx = atlas.getContext('2d')!;
  const maple = new Path2D('M32 55 28 44 14 47 17 37 5 29 18 26 15 14 26 20 32 3 38 20 49 14 46 26 59 29 47 37 50 47 36 44Z');
  const oak = new Path2D('M32 55C22 51 12 45 19 39 6 35 11 25 21 29 12 17 20 11 27 19 22 5 36 0 39 15 48 7 56 17 46 25 59 24 59 36 46 38 54 46 43 52 32 55Z');
  ['#ba5927', '#d99a37', '#8e3f2c', '#c47a2c'].forEach((color, i) => {
    ctx.save(); ctx.translate(i * 64, 0); ctx.fillStyle = color; ctx.fill(i % 2 ? oak : maple);
    ctx.strokeStyle = '#653b26'; ctx.lineWidth = 1.5; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(32, 61); ctx.lineTo(32, 17); ctx.moveTo(32, 37); ctx.lineTo(20, 28);
    ctx.moveTo(32, 43); ctx.lineTo(43, 32); ctx.stroke(); ctx.restore();
  });
  leafAtlas = atlas; return atlas;
}

export function startThanksgivingEffect(canvas: HTMLCanvasElement, kind: 'leaves' | 'turkey', subtle: boolean,
  allowed: () => boolean, complete: () => void) {
  let disposed = false, raf = 0;
  const ctx = canvas.getContext('2d', { alpha: true });
  function clear() {
    cancelAnimationFrame(raf); raf = 0;
    ctx?.setTransform(1, 0, 0, 1, 0, 0); ctx?.clearRect(0, 0, canvas.width, canvas.height);
    if (ctx) ctx.globalAlpha = 1;
    delete canvas.dataset.effect; delete canvas.dataset.count;
  }
  const ready = kind === 'turkey' ? prepareTurkeyAtlas() : Promise.resolve(prepareLeaves());
  void ready.then(atlas => {
    if (disposed) return;
    if (!ctx || !allowed()) { complete(); return; }
    canvas.width = WIDTH; canvas.height = HEIGHT;
    // The stage stretches to fill portrait previews. Counter that stretch for artwork.
    const rect = canvas.getBoundingClientRect();
    const aspectCorrection = rect.height > 0 ? (rect.width / WIDTH) / (rect.height / HEIGHT) : 1;
    const duration = kind === 'leaves' ? 16 : 9;
    const count = kind === 'leaves' ? (subtle ? 12 : 26) : 1;
    const leaves = kind === 'leaves' ? Array.from({ length: count }, (_, i) => ({
      x: random(20, WIDTH - 20), delay: random(0, 4), duration: random(8, 11),
      size: random(17, 31), phase: random(0, Math.PI * 2), drift: random(-90, 90), sprite: i % 4,
    })) : [];
    const reverse = Math.random() < .5, size = subtle ? 82 : 108;
    canvas.dataset.effect = kind; canvas.dataset.count = String(count);
    let start: number | undefined, lastPaint = -Infinity;
    function render(now: number) {
      if (disposed) return;
      if (start === undefined) start = now;
      const elapsed = (now - start) / 1000;
      if (!allowed() || elapsed >= duration) { clear(); complete(); return; }
      raf = requestAnimationFrame(render);
      if (now - lastPaint < 1000 / 30 - 1) return;
      lastPaint = now;
      ctx!.setTransform(1, 0, 0, 1, 0, 0); ctx!.clearRect(0, 0, WIDTH, HEIGHT);
      if (kind === 'turkey') {
        const progress = elapsed / duration, stride = elapsed * 12;
        const x = -size + progress * (WIDTH + size * 2);
        ctx!.translate(reverse ? WIDTH - x : x, HEIGHT - 6 - Math.abs(Math.sin(stride * Math.PI / 4)) * 2);
        ctx!.scale(reverse ? -1 : 1, aspectCorrection);
        ctx!.drawImage(atlas, Math.floor(stride) % FRAMES * CELL, 0, CELL, CELL, -size / 2, -size, size, size);
      } else {
        for (const leaf of leaves) {
          const progress = (elapsed - leaf.delay) / leaf.duration;
          if (progress < 0 || progress > 1) continue;
          const sway = elapsed * 1.8 + leaf.phase;
          ctx!.save(); ctx!.translate(leaf.x + Math.sin(sway) * 28 + leaf.drift * progress, -40 + progress * (HEIGHT + 80));
          ctx!.scale(1, aspectCorrection);
          ctx!.rotate(Math.sin(sway * .7) * .8 + progress * 3 + leaf.phase);
          ctx!.scale(.45 + Math.abs(Math.cos(sway * .65)) * .55, 1);
          ctx!.globalAlpha = Math.min(1, progress * 8, (1 - progress) * 8) * (subtle ? .7 : .9);
          ctx!.drawImage(atlas, leaf.sprite * 64, 0, 64, 64, -leaf.size / 2, -leaf.size / 2, leaf.size, leaf.size);
          ctx!.restore();
        }
      }
    }
    raf = requestAnimationFrame(render);
  }).catch(() => { if (!disposed) { clear(); complete(); } });
  return () => { disposed = true; clear(); };
}
