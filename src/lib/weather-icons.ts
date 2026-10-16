import {weatherIcon} from './weather';

const flat = import.meta.glob('./meteocons/flat/*.svg', {query:'?raw', import:'default', eager:true}) as Record<string, string>;
const mono = import.meta.glob('./meteocons/mono/*.svg', {query:'?raw', import:'default', eager:true}) as Record<string, string>;

function svg(set:Record<string, string>, slug:string) {
  const file = Object.entries(set).find(([path]) => path.endsWith(`/${slug}.svg`));
  if (!file) throw new Error(`Missing weather icon ${slug}`);
  return file[1];
}

/** Give clip paths and masks a per-instance id so several icons can share a page. */
function scope(markup:string, uid:string) {
  const prefix = `${uid.replace(/[^A-Za-z0-9_-]/g, '')}-`;
  return markup
    .replace(/\bid="([^"]+)"/g, (_, id:string) => `id="${prefix}${id}"`)
    .replace(/url\(#([^)]+)\)/g, (_, id:string) => `url(#${prefix}${id})`);
}

export function weatherGlyph(code:number|null, isDay:boolean, eink:boolean, uid:string) {
  return scope(svg(eink ? mono : flat, weatherIcon(code, isDay)), uid);
}
