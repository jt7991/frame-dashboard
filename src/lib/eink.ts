export interface EinkFrame {
  width: number;
  height: number;
}

function pixels(value: string | null, fallback: number) {
  const size = Number(value);
  return Number.isInteger(size) && size >= 240 && size <= 4096 ? size : fallback;
}

/** Opt-in stage for a black-and-white panel. Absent unless `mode=eink`. */
export function einkFrame(search: string): EinkFrame | null {
  const params = new URLSearchParams(search);
  if (params.get('mode') !== 'eink') return null;
  return { width: pixels(params.get('w'), 800), height: pixels(params.get('h'), 480) };
}

/** Dedicated e-ink surfaces use their saved panel. `w` and `h` override one view. */
export function einkStageSize(kind: string | undefined, panel: { width: number; height: number } | undefined, search: string): EinkFrame | null {
  const params = new URLSearchParams(search);
  if (kind !== 'eink') return einkFrame(search);
  const width = panel && Number.isInteger(panel.width) ? panel.width : 800;
  const height = panel && Number.isInteger(panel.height) ? panel.height : 480;
  return {
    width: params.has('w') ? pixels(params.get('w'), width) : width,
    height: params.has('h') ? pixels(params.get('h'), height) : height,
  };
}
