import type { HolidayId } from './holidays';
import { resolveHoliday } from './holiday-calendar.ts';
// Historical values remain readable, but all surfaces use the one device renderer.
export type Appearance = 'classic' | 'photo-first' | 'device';
export type WidgetType = 'clock' | 'photos' | 'note' | 'countdown' | 'weather';
export interface Widget {
  id: string; type: WidgetType; x: number; y: number; w: number; h: number;
  settings: { holiday?: HolidayId | 'none' | 'auto'; holidayArtwork?: boolean; title: string; date?: string; timezone?: string; format?: '12' | '24'; text?: string;
    photoIds?: string[]; interval?: number; fit?: 'cover' | 'contain'; shuffle?: boolean; target?: string; latitude?: number; longitude?: number; location?: string; unit?: 'celsius' | 'fahrenheit'; photoStyle?: 'full-bleed' | 'polaroid'; photoTreatment?: 'frame' | 'filmstrip' | 'window' | 'mantel' | 'wrapped' | 'tree' };
}
export type PresetView = 'everyday' | 'forecast';
export interface OverlayPosition { x:number; y:number; scale?:number; align?:'left'|'right' }
export type OverlayRegion = 'clock' | 'weather';
export interface PresetSettings {
  positions?: Partial<Record<OverlayRegion, OverlayPosition>>;
  clock: Widget['settings'];
  photos: Widget['settings'];
  weather: Widget['settings'];
}
export function newPresetSettings(): PresetSettings {
  return {
    clock: { title:'Time', timezone:'', format:'12' },
    photos: { title:'Background photos', photoIds:[], interval:30, fit:'cover', shuffle:false },
    weather: { title:'Weather', unit:'celsius' },
  };
}
export function layoutPhotoIds(layout: Layout): string[] {
  return [...new Set([...layout.widgets.flatMap(w=>w.settings.photoIds || []),
    ...Object.values(layout.presets || {}).flatMap(p=>p.photos.photoIds || [])])];
}
export interface Layout {
  version: 1;
  presets?: Partial<Record<PresetView, PresetSettings>>;
  theme: { presentation?: 'grid' | 'horizon'; horizonView?: 'everyday' | 'forecast' | 'rotate'; background: string; foreground: string; surface: string; accent: string; gap: number; radius: number; font: 'system' | 'serif' | 'rounded'; appearance?: Appearance; holiday?: HolidayId | 'none' | 'auto'; effects?: { level: 'off' | 'subtle' | 'standard'; bats?: boolean; spider?: boolean; webs?: boolean; snow?: boolean } };
  widgets: Widget[];
}
export function newWidget(type: WidgetType, x = 0, y = 0): Widget {
  return { id: crypto.randomUUID(), type, x, y, w: 4, h: type==='weather'?4:2, settings: {
    title: { clock: 'Time & date', photos: 'Photo slideshow', note: 'Note', countdown: 'Countdown', weather:'Weather' }[type],
    ...(type === 'weather' ? {unit:'celsius' as const} : {}),
    ...(type === 'clock' ? { timezone: Intl.DateTimeFormat().resolvedOptions().timeZone, format: '12' as const } : {}),
    ...(type === 'photos' ? { photoIds: [], interval: 15, fit: 'cover' as const, shuffle: false } : {}),
    ...(type === 'note' ? { text: '' } : {}),
    ...(type === 'countdown' ? { target: new Date(Date.now() + 86400000 * 7).toISOString().slice(0, 10) } : {}),
  } };
}
export function photoFirstTheme(): Layout['theme'] {
  return { background:'#262c30', foreground:'#f4f5ee', surface:'#3c4b53', accent:'#cfdbdb', gap:24, radius:24, font:'rounded', appearance:'device', holiday:'none', effects:{level:'standard',bats:true,spider:true,webs:true,snow:true} };
}
export function initialLayout(): Layout {
  const photos = newWidget('photos'); photos.w = 7; photos.h = 6;
  const clock = newWidget('clock', 7, 0); clock.w = 5; clock.h = 4;
  const weather = newWidget('weather', 7, 4); weather.w = 5; weather.h = 4;
  const countdown = newWidget('countdown', 0, 6); countdown.w = 2; countdown.h = 2;
  const note = newWidget('note', 2, 6); note.w = 5; note.h = 2;
  return { version: 1, theme: photoFirstTheme(), widgets: [photos, clock, weather, countdown, note] };
}
export function overlaps(w: Pick<Widget, 'id' | 'x' | 'y' | 'w' | 'h'>, widgets: Widget[]) {
  return widgets.some(b => b.id !== w.id && w.x < b.x + b.w && w.x + w.w > b.x && w.y < b.y + b.h && w.y + w.h > b.y);
}
export function freePosition(widgets: Widget[], width=4, height=2) {
  for (let y = 0; y <= 8-height; y++) for (let x = 0; x <= 12-width; x++) if (!overlaps({ ...newWidget('note'), x, y, w:width, h:height }, widgets)) return { x, y };
  return null;
}
export function themeStyle(layout: Layout) {
  const t = layout.theme;
  const holiday = resolveHoliday(t.holiday, new Date())?.id;
  const background = holiday === 'halloween' ? '#262c30' : holiday === 'christmas' ? '#12382a' : t.background;
  const mix = (a:string,b:string,amount:number) => '#'+[1,3,5].map(i=>Math.round(parseInt(a.slice(i,i+2),16)*(1-amount)+parseInt(b.slice(i,i+2),16)*amount).toString(16).padStart(2,'0')).join('');
  const font = t.font === 'rounded' ? 'Frame Rounded,system-ui,sans-serif' : t.font === 'serif' ? 'Georgia,serif' : 'system-ui,sans-serif';
  return `--screen-bg:${background};--screen-fg:${t.foreground};--screen-surface:${t.surface};--screen-accent:${t.accent};--screen-gap:${t.gap}px;--screen-radius:${t.radius}px;--widget-radius-override:${t.radius === 0 ? '0px' : 'initial'};--screen-font:${font};--screen-weather:${mix(t.surface,'#8fbad8',.18)};--screen-note:${mix(t.surface,t.accent,.16)};--screen-soft:${mix(t.surface,t.accent,.09)};--screen-muted:${mix(t.foreground,t.surface,.25)}`;
}
