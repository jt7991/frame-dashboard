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
