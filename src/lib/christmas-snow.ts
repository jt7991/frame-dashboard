const WIDTH = 1280, HEIGHT = 720, CHIP = 64;
const DURATION = 22;
const random = (min: number, max: number) => min + Math.random() * (max - min);
let snowAtlas: HTMLCanvasElement | undefined;

function prepareSnow() {
  if (snowAtlas) return snowAtlas;
  const atlas = document.createElement('canvas');
  atlas.width = CHIP * 2;
  atlas.height = CHIP;
  const ctx = atlas.getContext('2d')!;
  const branch = new Path2D('M0 0V-27 M-9 -19L0 -11L9 -19 M-5 -26L0 -21L5 -26');
  const crystal = new Path2D('M0 0V-27 M-11 -19L0 -13L11 -19 M-4 -13L-10 -10 M4 -13L10 -10');

  for (const [index, arm] of [branch, crystal].entries()) {
    const flake = new Path2D();
    for (let side = 0; side < 6; side++) {
      flake.addPath(arm, new DOMMatrix().translate(CHIP * (index + .5), CHIP / 2).rotate(side * 60));
    }
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 6;
    ctx.strokeStyle = '#23425488';
    ctx.stroke(flake);
    ctx.lineWidth = 3.6;
    ctx.strokeStyle = '#f3fbff';
    ctx.stroke(flake);
  }
  snowAtlas = atlas;
  return atlas;
}

export function startChristmasSnow(canvas: HTMLCanvasElement, subtle: boolean, allowed: () => boolean, complete: () => void) {
  const ctx = canvas.getContext('2d', { alpha: true });
  if (!ctx) { complete(); return; }
  const atlas = prepareSnow();
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const rect = canvas.getBoundingClientRect();
  const aspectCorrection = rect.height > 0 ? (rect.width / WIDTH) / (rect.height / HEIGHT) : 1;
  const flakes = Array.from({ length: subtle ? 28 : 52 }, (_, index) => ({
    x: random(0, WIDTH), y: random(0, HEIGHT), size: random(18, subtle ? 28 : 35),
    speed: random(29, 65), phase: random(0, Math.PI * 2), spin: random(-.34, .34),
    opacity: random(.52, .94), chip: index % 2 * CHIP,
  }));
  let start: number | undefined, lastPaint = -Infinity, raf = 0;
  canvas.dataset.effect = 'snow';

  const clear = () => {
    cancelAnimationFrame(raf);
    ctx.clearRect(0, 0, WIDTH, HEIGHT);
    delete canvas.dataset.effect;
  };

  const render = (now: number) => {
    start ??= now;
    const elapsed = (now - start) / 1000;
    if (!allowed() || elapsed >= DURATION) { clear(); complete(); return; }
    raf = requestAnimationFrame(render);
    if (now - lastPaint < 1000 / 30 - 1) return;
    lastPaint = now;
    ctx.clearRect(0, 0, WIDTH, HEIGHT);
    const envelope = Math.min(1, elapsed / 2, (DURATION - elapsed) / 3);
    const margin = 40;
    for (const flake of flakes) {
      const x = (flake.x + margin + elapsed * 12 + Math.sin(elapsed + flake.phase) * 14) % (WIDTH + 2 * margin) - margin;
      const y = (flake.y + margin + elapsed * flake.speed) % (HEIGHT + 2 * margin) - margin;
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(1, aspectCorrection);
      ctx.rotate(flake.phase + elapsed * flake.spin);
      ctx.globalAlpha = flake.opacity * envelope;
      ctx.drawImage(atlas, flake.chip, 0, CHIP, CHIP, -flake.size / 2, -flake.size / 2, flake.size, flake.size);
      ctx.restore();
    }
  };

  raf = requestAnimationFrame(render);
  return clear;
}
