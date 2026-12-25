import type { HolidayId } from './holidays';
import { resolveHoliday } from './holiday-calendar.ts';
// Historical values remain readable, but all surfaces use the one device renderer.
export type Appearance = 'classic' | 'photo-first' | 'device';
export type WidgetType = 'clock' | 'photos' | 'note' | 'countdown' | 'weather' | 'events' | 'calendar' | 'commute';
export function isWidgetType(value:string): value is WidgetType {
  return value==='clock'||value==='photos'||value==='note'||value==='countdown'||value==='weather'||value==='events'||value==='calendar'||value==='commute';
}
export interface DatedEvent { date: string; title: string }
export type PhotoCrop = { x: number; y: number; zoom: number };
export interface Widget {
  id: string; type: WidgetType; x: number; y: number; w: number; h: number;
  backdrop?: boolean;
  overlay?: OverlayPosition;
  settings: { holiday?: HolidayId | 'none' | 'auto'; holidayArtwork?: boolean; title: string; date?: string; timezone?: string; format?: '12' | '24'; text?: string;
    photoIds?: string[]; photoCrops?: Record<string, PhotoCrop>; interval?: number; fit?: 'cover' | 'contain'; shuffle?: boolean; target?: string; latitude?: number; longitude?: number; location?: string; unit?: 'celsius' | 'fahrenheit'; photoStyle?: 'full-bleed' | 'polaroid'; photoTreatment?: 'frame' | 'filmstrip' | 'window' | 'mantel' | 'wrapped' | 'tree';
    events?: DatedEvent[]; origin?: string; destination?: string; avoidTolls?:boolean; calendarView?: 'agenda'|'day'|'week'; calendars?: {id:string;color:string;connection?:string}[]; showNextEvent?: boolean; nextOverlay?: OverlayPosition };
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
  const photoIds = [...new Set(photos.flatMap(s=>s.photoIds || []))];
  const photoSettings = {...(photos.find(s=>s.photoIds?.length) || photos[0] || defaults.photos), photoIds};
  const crops = new Map<string, PhotoCrop>();
  for (const settings of photos) {
    for (const [id, crop] of Object.entries(settings.photoCrops ?? {})) {
      if (settings.photoIds?.includes(id) && !crops.has(id)) crops.set(id, {...crop});
    }
  }
  if (crops.size) photoSettings.photoCrops = Object.fromEntries(crops);
  else delete photoSettings.photoCrops;
  return {
    clock: {...surfaceClock(layout)},
    weather: {...(weather.find(s=>Number.isFinite(s?.latitude)&&Number.isFinite(s?.longitude)&&s?.location) || weather.find(Boolean) || defaults.weather)},
    photos: photoSettings,
  };
}
export function withSurfacePreferences(layout: Layout, widget: Widget): Widget {
  if(widget.type==='commute' && layout.preferences?.commute)return {...widget,settings:{...layout.preferences.commute,title:widget.settings.title}};
  if(widget.type==='weather')return {...widget,settings:{...sharedPreferences(layout).weather,title:widget.settings.title}};
  if(widget.type==='clock')return {...widget,settings:{...widget.settings,...surfaceClock(layout),title:widget.settings.title}};
  return widget;
}
export function layoutPhotoIds(layout: Layout, except?: Widget['settings']): string[] {
  if (layout.preferences) {
    // Match publication access. A preset face renders only the shared background.
    const slideshows = boardsOf(layout).flatMap(board => board.face ? [] :
      board.widgets.filter(widget => widget.type === 'photos').map(widget => widget.settings));
    slideshows.push(layout.preferences.photos);
    return [...new Set(slideshows.filter(settings => settings !== except).flatMap(settings => settings.photoIds ?? []))];
  }
  return [...new Set([...everyWidget(layout).flatMap(w=>w.settings.photoIds || []),
    ...Object.values(layout.presets || {}).flatMap(p=>p.photos.photoIds || [])])];
}
export interface Board { id:string; name:string; widgets:Widget[]; face?: PresetView; preset?: PresetSettings }

export function addSlidePhotos(current: string[], additions: string[], otherPhotos: string[]) {
  const surface = new Set([...otherPhotos, ...current]);
  const selected = new Set(current);
  let skipped = 0;
  for (const id of additions) {
    if (selected.has(id)) continue;
    if (selected.size >= 200 || (!surface.has(id) && surface.size >= 200)) {
      skipped++;
      continue;
    }
    selected.add(id);
    surface.add(id);
  }
  return { ids: [...selected], skipped };
}
export const presetNames: Record<PresetView, string> = {everyday:'Photo clock', forecast:'Forecast', calendar:'Calendar'};
export interface Layout {
  version: 1;
  schedule?: import('./schedule').ScreenSchedule;
  presets?: Partial<Record<PresetView, PresetSettings>>;
  preferences?: SharedPreferences;
  theme: { rotateScreens?: boolean; rotationInterval?: number; presentation?: 'grid' | 'horizon'; horizonView?: PresetView | 'rotate'; background: string; foreground: string; surface: string; accent: string; gap: number; radius: number; font: 'system' | 'serif' | 'rounded'; appearance?: Appearance; holiday?: HolidayId | 'none' | 'auto'; effects?: { level: 'off' | 'subtle' | 'standard'; bats?: boolean; spider?: boolean; webs?: boolean; snow?: boolean; santa?: boolean; leaves?: boolean; turkey?: boolean }; kind?: 'eink'; panel?: { width: number; height: number } };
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
  if(boards.length>=12)return null;
  const board:Board={id:crypto.randomUUID(),name:(name?.trim()||`Layout ${boards.length+1}`).slice(0,40),widgets:[]};
  boards.push(board);
  return board;
}
export function duplicateBoard(layout: Layout, id:string): Board | null {
  const boards=materializeBoards(layout);
  if(boards.length>=12)return null;
  const source=boards.find(board=>board.id===id)||boards[0];
  if(!source)return null;
  // Editor state can be a Svelte proxy. Copy the same JSON that a draft stores.
  const copy:Board=JSON.parse(JSON.stringify(source));
  copy.id=crypto.randomUUID();
  for(const widget of copy.widgets)widget.id=crypto.randomUUID();
  let index=1;
  do {
    const suffix=index===1?' copy':' copy '+index;
    copy.name=source.name.slice(0,40-suffix.length).trimEnd()+suffix;
    index++;
  } while(boards.some(board=>board.name===copy.name));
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
function place(widget: Widget, overlay?: OverlayPosition): Widget {
  if(overlay) widget.overlay=overlay;
  return widget;
}
// Convert the continuous slideshow to an independent grid widget. A legacy
// merged background can exceed the individual widget's 200-photo limit.
export function gridPhotoSettings(selection: Widget['settings']): Widget['settings'] {
  const photoIds = selection.photoIds?.slice(0, 200) ?? [];
  const crops = Object.entries(selection.photoCrops ?? {})
    .filter(([id]) => photoIds.includes(id))
    .map(([id, crop]) => [id, {...crop}] as const);
  const photos = {...selection, photoIds, title:'Background photos'};
  if (crops.length) photos.photoCrops = Object.fromEntries(crops);
  else delete photos.photoCrops;
  return photos;
}
export function photoPresetBoard(layout: Layout, view: PresetView): Board {
  const preset=layout.presets?.[view] || (view==='calendar'?newCalendarPreset():newPresetSettings());
  layout.presets??={};
  layout.presets[view]=preset;
  const shared=sharedPreferences(layout);
  const photos=gridPhotoSettings(shared.photos.photoIds?.length ? shared.photos : preset.photos);
  const clockSettings={...surfaceClock(layout),...(preset.clock||{}),title:'Time',...(view==='everyday'&&preset.showNextEvent?{showNextEvent:true}:{}),...(preset.positions?.nextEvent?{nextOverlay:preset.positions.nextEvent}:{})};
  const widgets:Widget[]=[
    {id:`${view}-photos`,type:'photos',x:0,y:0,w:12,h:8,backdrop:true,settings:photos},
    place({id:`${view}-clock`,type:'clock',x:0,y:0,w:view==='forecast'?8:6,h:view==='calendar'?2:3,settings:clockSettings},preset.positions?.clock||{x:0,y:0}),
  ];
  if(view==='calendar') widgets.push({id:`${view}-calendar`,type:'calendar',x:0,y:2,w:12,h:6,settings:{...(preset.calendar||newCalendarPreset().calendar!),title:'Calendar'}});
  else if(view==='forecast') widgets.push(place({id:`${view}-weather`,type:'weather',x:0,y:3,w:12,h:5,settings:{...shared.weather,...(preset.weather||{}),title:'Weather'}},preset.positions?.weather||{x:0,y:0}));
  else widgets.push(place({id:`${view}-weather`,type:'weather',x:6,y:3,w:6,h:5,settings:{...shared.weather,...(preset.weather||{}),title:'Weather'}},preset.positions?.weather||{x:0,y:0}));
  if(preset.showDriveTime&&view!=='calendar') widgets.push(place({id:`${view}-drive`,type:'commute',x:view==='forecast'?8:0,y:view==='forecast'?0:5,w:4,h:2,settings:{...surfaceCommute(layout),title:'Drive time'}},preset.positions?.driveTime||{x:0,y:0}));
  return {id:view,name:presetNames[view],face:view,preset,widgets};
}
export function presetFromBoard(layout: Layout, board: Board): PresetSettings {
  const face=board.face||'everyday';
  const photos=board.widgets.find(widget=>widget.backdrop)||board.widgets.find(widget=>widget.type==='photos');
  const clock=board.widgets.find(widget=>widget.type==='clock');
  const weather=board.widgets.find(widget=>widget.type==='weather');
  const calendar=board.widgets.find(widget=>widget.type==='calendar');
  const drive=board.widgets.find(widget=>widget.type==='commute');
  const positions: PresetSettings['positions']={};
  if(clock?.overlay) positions.clock=clock.overlay;
  if(weather?.overlay) positions.weather=weather.overlay;
  if(drive?.overlay) positions.driveTime=drive.overlay;
  if(clock?.settings.nextOverlay) positions.nextEvent=clock.settings.nextOverlay;
  return {showDriveTime:Boolean(drive),showNextEvent:Boolean(clock?.settings.showNextEvent),positions,clock:clock?.settings||surfaceClock(layout),photos:photos?.settings||sharedPreferences(layout).photos,weather:weather?.settings||sharedPreferences(layout).weather,...(face==='calendar'?{calendar:calendar?.settings||board.preset?.calendar}:{})};
}
export function layoutForFace(layout: Layout, board: Board): Layout {
  const face=board.face;
  if(!face) return layout;
  const preset=board.preset||layout.presets?.[face]||presetFromBoard(layout, board);
  return {...layout,presets:{...layout.presets,[face]:preset}};
}
export function migratePhotoBoards(layout: Layout): void {
  if(layout.theme.kind==='eink') return;
  const wanted=new Set<PresetView>();
  for(const id of [...(layout.schedule?.rotation||[]),...(layout.schedule?.windows||[]).flatMap(window=>window.screens)]) if(id==='everyday'||id==='forecast'||id==='calendar') wanted.add(id);
  const saved=Array.isArray(layout.boards)&&layout.boards.length>0;
  if(!saved&&(layout.theme.presentation==='horizon'||layout.presets)){
    if(layout.presets?.everyday||layout.theme.presentation==='horizon') wanted.add('everyday');
    if(layout.presets?.forecast||layout.theme.horizonView==='forecast'||layout.theme.horizonView==='rotate') wanted.add('forecast');
    if(layout.presets?.calendar||layout.theme.horizonView==='calendar') wanted.add('calendar');
  }
  if(!wanted.size&&!saved) return;
  const boards=materializeBoards(layout);
  for(const view of ['everyday','forecast','calendar'] as const){
    if(!wanted.has(view)||boards.some(board=>board.id===view)) continue;
    boards.push(photoPresetBoard(layout, view));
  }
  for(const board of boards){
    if(!board.face)continue;
    const original=layout.presets?.[board.face];
    if(board.id===board.face&&original)board.preset=original;
    else if(!board.preset)board.preset=presetFromBoard(layout,board);
  }
}
export function addPhotoPreset(layout: Layout, view: PresetView): Board | null {
  if(layout.theme.kind==='eink') return null;
  const boards=materializeBoards(layout);
  const existing=boards.find(board=>board.id===view);
  if(existing) return existing;
  if(boards.length>=12) return null;
  const board=photoPresetBoard(layout, view);
  boards.push(board);
  return board;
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
  return { background:'#262c30', foreground:'#f4f5ee', surface:'#3c4b53', accent:'#cfdbdb', gap:24, radius:24, font:'rounded', appearance:'device', holiday:'none', effects:{level:'standard',bats:true,spider:true,webs:true,snow:true,santa:true,leaves:true,turkey:true} };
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
  return { background:'#ffffff', foreground:'#000000', surface:'#ffffff', accent:'#000000', gap:0, radius:0, font:'system', appearance:'device', holiday:'none', effects:{ level:'off', bats:false, spider:false, webs:false, snow:false, santa:false, leaves:false, turkey:false }, kind:'eink', presentation:'grid', panel:{ width:800, height:480 } };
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
export function overlaps(w: Pick<Widget, 'id' | 'x' | 'y' | 'w' | 'h' | 'backdrop'>, widgets: Widget[]) {
  if (w.backdrop) return false;
  return widgets.some(b => !b.backdrop && b.id !== w.id && w.x < b.x + b.w && w.x + w.w > b.x && w.y < b.y + b.h && w.y + w.h > b.y);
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
