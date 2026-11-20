import type { HolidayId } from './holidays';
import { resolveHoliday } from './holiday-calendar.ts';
// Historical values remain readable, but all surfaces use the one device renderer.
export type Appearance = 'classic' | 'photo-first' | 'device';
export type WidgetType = 'clock' | 'photos' | 'note' | 'countdown' | 'weather' | 'events' | 'calendar' | 'commute';
export function isWidgetType(value:string): value is WidgetType {
  return value==='clock'||value==='photos'||value==='note'||value==='countdown'||value==='weather'||value==='events'||value==='calendar'||value==='commute';
}
export interface DatedEvent { date: string; title: string }
export interface Widget {
  id: string; type: WidgetType; x: number; y: number; w: number; h: number;
  settings: { holiday?: HolidayId | 'none' | 'auto'; holidayArtwork?: boolean; title: string; date?: string; timezone?: string; format?: '12' | '24'; text?: string;
    photoIds?: string[]; interval?: number; fit?: 'cover' | 'contain'; shuffle?: boolean; target?: string; latitude?: number; longitude?: number; location?: string; unit?: 'celsius' | 'fahrenheit'; photoStyle?: 'full-bleed' | 'polaroid'; photoTreatment?: 'frame' | 'filmstrip' | 'window' | 'mantel' | 'wrapped' | 'tree';
    events?: DatedEvent[]; origin?: string; destination?: string; avoidTolls?:boolean; calendarView?: 'agenda'|'day'|'week'; calendars?: {id:string;color:string;connection?:string}[] };
}
export type PresetView = 'everyday' | 'forecast' | 'calendar';
export interface OverlayPosition { x:number; y:number; scale?:number; align?:'left'|'right' }
export type OverlayRegion = 'clock' | 'weather' | 'nextEvent' | 'driveTime';
export interface PresetSettings {
  showNextEvent?: boolean;
  showDriveTime?: boolean;
  positions?: Partial<Record<OverlayRegion, OverlayPosition>>;
  clock: Widget['settings'];
  photos: Widget['settings'];
  weather: Widget['settings'];
  calendar?: Widget['settings'];
}
export function newPresetSettings(): PresetSettings {
  return {
    clock: { title:'Time', timezone:'', format:'12' },
    photos: { title:'Background photos', photoIds:[], interval:30, fit:'cover', shuffle:false },
    weather: { title:'Weather', unit:'celsius' },
  };
}
export function newCalendarPreset(): PresetSettings {
  return {...newPresetSettings(),calendar:{title:'Calendar',calendarView:'agenda',calendars:[],timezone:Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'}};
}
export function photoScreenOrder(layout: Layout): PresetView[] {
  const screens: PresetView[] = ['everyday','forecast'];
  if(layout.presets?.calendar?.calendar?.calendars?.length || layout.theme.horizonView==='calendar')screens.push('calendar');
  return screens;
}
export interface SharedPreferences {
  clock?: Widget['settings'];
  commute?: Widget['settings'];
  weather: Widget['settings'];
  photos: Widget['settings'];
}
function everyWidget(layout: Layout): Widget[] {
  const seen=new Set<string>();
  const widgets:Widget[]=[];
  for(const widget of [...layout.widgets, ...(layout.boards?.flatMap(board=>board.widgets)||[])]){
    if(seen.has(widget.id))continue;
    seen.add(widget.id);
    widgets.push(widget);
  }
  return widgets;
}
export function surfaceCommute(layout: Layout): Widget['settings'] {
  return layout.preferences?.commute || everyWidget(layout).find(widget=>widget.type==='commute')?.settings || {title:'Drive time',origin:'',destination:''};
}
export function surfaceClock(layout: Layout): Widget['settings'] {
  return layout.preferences?.clock || layout.presets?.everyday?.clock
    || everyWidget(layout).find(w=>w.type==='clock')?.settings
    || layout.presets?.forecast?.clock || newPresetSettings().clock;
}
// The first configured screen supplies the shared location. Existing background
// selections are combined so neither screen's selected photos are lost.
export function sharedPreferences(layout: Layout): SharedPreferences {
  if (layout.preferences) return layout.preferences;
  const presets = [layout.presets?.everyday, layout.presets?.forecast];
  const weather = [...presets.map(p=>p?.weather), everyWidget(layout).find(w=>w.type==='weather')?.settings];
  const photos = presets.map(p=>p?.photos).filter((p):p is Widget['settings']=>Boolean(p));
  if (!photos.length) {
    const widget = everyWidget(layout).find(w=>w.type==='photos');
    if (widget) photos.push(widget.settings);
  }
  const defaults = newPresetSettings();
  return {
    clock: {...surfaceClock(layout)},
    weather: {...(weather.find(s=>Number.isFinite(s?.latitude)&&Number.isFinite(s?.longitude)&&s?.location) || weather.find(Boolean) || defaults.weather)},
    photos: {...(photos.find(s=>s.photoIds?.length) || photos[0] || defaults.photos), photoIds:[...new Set(photos.flatMap(s=>s.photoIds || []))]},
  };
}
export function withSurfacePreferences(layout: Layout, widget: Widget): Widget {
  if(widget.type==='commute' && layout.preferences?.commute)return {...widget,settings:{...layout.preferences.commute,title:widget.settings.title}};
  if(widget.type==='weather')return {...widget,settings:{...sharedPreferences(layout).weather,title:widget.settings.title}};
  if(widget.type==='clock')return {...widget,settings:{...widget.settings,...surfaceClock(layout),title:widget.settings.title}};
  return widget;
}
export function layoutPhotoIds(layout: Layout): string[] {
  return [...new Set([...everyWidget(layout).flatMap(w=>w.settings.photoIds || []),
    ...Object.values(layout.presets || {}).flatMap(p=>p.photos.photoIds || []),
    ...(layout.preferences?.photos.photoIds || [])])];
}
export interface Board { id:string; name:string; widgets:Widget[] }
export interface Layout {
  version: 1;
  schedule?: import('./schedule').ScreenSchedule;
  presets?: Partial<Record<PresetView, PresetSettings>>;
  preferences?: SharedPreferences;
  theme: { rotateScreens?: boolean; rotationInterval?: number; presentation?: 'grid' | 'horizon'; horizonView?: PresetView | 'rotate'; background: string; foreground: string; surface: string; accent: string; gap: number; radius: number; font: 'system' | 'serif' | 'rounded'; appearance?: Appearance; holiday?: HolidayId | 'none' | 'auto'; effects?: { level: 'off' | 'subtle' | 'standard'; bats?: boolean; spider?: boolean; webs?: boolean; snow?: boolean; leaves?: boolean; turkey?: boolean }; kind?: 'eink'; panel?: { width: number; height: number } };
  widgets: Widget[];
  boards?: Board[];
}
export function isPhotoScreen(id:string): id is PresetView {
  return id==='everyday'||id==='forecast'||id==='calendar';
}
// Old saves have only widgets[]. That grid is the Dashboard layout until the user adds another.
export function boardsOf(layout: Layout): Board[] {
  if(layout.theme.kind==='eink')return [];
  if(layout.boards?.length)return layout.boards;
  return [{id:'dashboard',name:'Dashboard',widgets:layout.widgets}];
}
export function materializeBoards(layout: Layout): Board[] {
  if(layout.theme.kind==='eink')return [];
  if(!layout.boards?.length)layout.boards=[{id:'dashboard',name:'Dashboard',widgets:layout.widgets}];
  return layout.boards;
}
export function widgetsFor(layout: Layout, screen:string): Widget[] {
  return layout.boards?.find(board=>board.id===screen)?.widgets || layout.widgets;
}
export function addBoard(layout: Layout, name?:string): Board | null {
  if(layout.theme.kind==='eink')return null;
  const boards=materializeBoards(layout);
  if(boards.length>=8)return null;
  const board:Board={id:crypto.randomUUID(),name:(name?.trim()||`Layout ${boards.length+1}`).slice(0,40),widgets:[]};
  boards.push(board);
  return board;
}
export function duplicateBoard(layout: Layout, id:string): Board | null {
  const boards=materializeBoards(layout);
  if(boards.length>=8)return null;
  const source=boards.find(board=>board.id===id)||boards[0];
  if(!source)return null;
  const copy:Board={id:crypto.randomUUID(),name:`${source.name} copy`.slice(0,40),widgets:source.widgets.map(widget=>({...structuredClone(widget),id:crypto.randomUUID()}))};
  boards.push(copy);
  return copy;
}
export function removeBoard(layout: Layout, id:string): boolean {
  if(layout.theme.kind==='eink'||boardsOf(layout).length<2)return false;
  const boards=materializeBoards(layout);
  const index=boards.findIndex(board=>board.id===id);
  if(index<0)return false;
  boards.splice(index,1);
  layout.widgets=boards[0].widgets;
  const fallback=boards[0].id;
  const schedule=layout.schedule;
  if(schedule){
    const fix=(screens:string[])=>{const next=screens.filter(screen=>screen!==id);return next.length?next:[fallback];};
    schedule.rotation=fix(schedule.rotation);
    for(const window of schedule.windows)window.screens=fix(window.screens);
  }
  return true;
}
export function newWidget(type: WidgetType, x = 0, y = 0): Widget {
  return { id: crypto.randomUUID(), type, x, y, w: 4, h: type==='weather'||type==='calendar'?4:2, settings: {
    title: { clock: 'Time & date', photos: 'Photo slideshow', note: 'Note', countdown: 'Countdown', weather:'Weather', events:'Events', calendar:'Calendar', commute:'Drive time' }[type],
    ...(type === 'calendar' ? {calendarView:'agenda' as const,calendars:[],timezone:Intl.DateTimeFormat().resolvedOptions().timeZone} : {}),
    ...(type === 'commute' ? { origin:'', destination:'' } : {}),
    ...(type === 'weather' ? {unit:'celsius' as const} : {}),
    ...(type === 'clock' ? { timezone: Intl.DateTimeFormat().resolvedOptions().timeZone, format: '12' as const } : {}),
    ...(type === 'photos' ? { photoIds: [], interval: 15, fit: 'cover' as const, shuffle: false } : {}),
    ...(type === 'note' ? { text: '' } : {}),
    ...(type === 'countdown' ? { target: new Date(Date.now() + 86400000 * 7).toISOString().slice(0, 10) } : {}),
    ...(type === 'events' ? { events: [] as DatedEvent[] } : {}),
  } };
}
export function photoFirstTheme(): Layout['theme'] {
  return { background:'#262c30', foreground:'#f4f5ee', surface:'#3c4b53', accent:'#cfdbdb', gap:24, radius:24, font:'rounded', appearance:'device', holiday:'none', effects:{level:'standard',bats:true,spider:true,webs:true,snow:true,leaves:true,turkey:true} };
}
export const einkSizes = [{ width: 800, height: 480 }, { width: 600, height: 448 }, { width: 960, height: 540 }] as const;
export function isEink(layout: Layout) { return layout.theme.kind === 'eink'; }
export function layoutTextIsEink(value: string) {
  if (!value) return false;
  try { return JSON.parse(value)?.theme?.kind === 'eink'; } catch { return false; }
}
export function panelOf(layout: Layout) {
  const panel = layout.theme.panel;
  const width = panel && Number.isInteger(panel.width) && panel.width >= 240 && panel.width <= 4096 ? panel.width : 800;
  const height = panel && Number.isInteger(panel.height) && panel.height >= 240 && panel.height <= 4096 ? panel.height : 480;
  return { width, height };
}
export function einkTheme(): Layout['theme'] {
  return { background:'#ffffff', foreground:'#000000', surface:'#ffffff', accent:'#000000', gap:0, radius:0, font:'system', appearance:'device', holiday:'none', effects:{ level:'off', bats:false, spider:false, webs:false, snow:false, leaves:false, turkey:false }, kind:'eink', presentation:'grid', panel:{ width:800, height:480 } };
}
export function initialEinkLayout(): Layout {
  const clock = newWidget('clock'); clock.w = 7; clock.h = 4;
  const weather = newWidget('weather', 7, 0); weather.w = 5; weather.h = 4;
  const note = newWidget('note', 0, 4); note.w = 7; note.h = 2; note.settings.text = 'Leave a note for the panel.';
  const countdown = newWidget('countdown', 7, 4); countdown.w = 5; countdown.h = 2;
  const events = newWidget('events', 0, 6); events.w = 12; events.h = 2;
  events.settings.events = [{ date: new Date(Date.now() + 86400000 * 3).toISOString().slice(0, 10), title: 'Library books' }];
  return { version: 1, theme: einkTheme(), widgets: [clock, weather, note, countdown, events] };
}
export function asEink(layout: Layout): Layout {
  const widgets = layout.widgets.filter(widget => widget.type !== 'photos' && widget.type !== 'commute');
  return { version: 1, preferences:{clock:{...surfaceClock(layout)},weather:sharedPreferences(layout).weather,photos:newPresetSettings().photos}, theme: { ...einkTheme(), panel: layout.theme.panel || { width: 800, height: 480 } }, widgets: widgets.length ? widgets : initialEinkLayout().widgets };
}
export function asNormal(layout: Layout): Layout {
  const widgets = layout.widgets.filter(widget => widget.type !== 'events');
  return { version: 1, preferences:layout.preferences, presets: layout.presets, theme: { ...photoFirstTheme(), presentation: 'grid' }, widgets: widgets.length ? widgets : initialLayout().widgets };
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
