// Shared server-side contract. No arbitrary HTML, scripts, CSS, or external media URLs.
function validatePhotoCrops(crops, selection) {
  if (crops === undefined) return;
  const message = 'Invalid photo crops.';
  if (Object.prototype.toString.call(crops) !== '[object Object]') throw new Error(message);
  for (const [id, crop] of Object.entries(crops)) {
    if (!selection.includes(id) || Object.prototype.toString.call(crop) !== '[object Object]') throw new Error(message);
    const fields = Object.keys(crop);
    if (fields.length !== 3 || !fields.includes('x') || !fields.includes('y') || !fields.includes('zoom')) throw new Error(message);
    const { x, y, zoom } = crop;
    if (![x, y, zoom].every(Number.isFinite) || x < 0 || x > 1 || y < 0 || y > 1 || zoom < 1 || zoom > 4) throw new Error(message);
  }
}

function validateLayout(layout) {
  const fail = (message) => { throw new Error(message); };
  if (!layout || layout.version !== 1 || !Array.isArray(layout.widgets) || layout.widgets.length > 32) fail('A layout must have version 1 and at most 32 widgets.');
  if (!layout.theme || !['background', 'foreground', 'accent', 'surface'].every(k => /^#[0-9a-f]{6}$/i.test(layout.theme[k] || ''))) fail('Theme colors must be six-digit hex colors.');
  if (![0, 8, 16, 24, 32].includes(layout.theme.gap) || ![0, 8, 16, 24].includes(layout.theme.radius)) fail('Invalid spacing or corner size.');
  if (!['system', 'serif', 'rounded'].includes(layout.theme.font)) fail('Invalid font.');
  if (layout.theme.presentation !== undefined && !['grid','horizon'].includes(layout.theme.presentation)) fail('Invalid presentation.');
  if (layout.theme.horizonView !== undefined && !['everyday','forecast','calendar','rotate'].includes(layout.theme.horizonView)) fail('Invalid horizon view.');
  if (layout.theme.rotateScreens !== undefined && typeof layout.theme.rotateScreens !== 'boolean') fail('Screen rotation must be on or off.');
  if (layout.theme.rotationInterval !== undefined && (!Number.isInteger(layout.theme.rotationInterval) || layout.theme.rotationInterval < 15 || layout.theme.rotationInterval > 3600)) fail('Screen rotation must be between 15 and 3600 seconds.');
  if (layout.theme.appearance !== undefined && !['classic', 'photo-first', 'device'].includes(layout.theme.appearance)) fail('Invalid display appearance.');
  if (layout.theme.kind !== undefined && layout.theme.kind !== 'eink') fail('Invalid surface kind.');
  if (layout.theme.panel !== undefined) {
    const panel = layout.theme.panel;
    if (!panel || typeof panel !== 'object' || Array.isArray(panel) || !Number.isInteger(panel.width) || !Number.isInteger(panel.height) || panel.width < 240 || panel.width > 4096 || panel.height < 240 || panel.height > 4096) fail('Choose a valid e-ink panel size.');
  }
  const eink = layout.theme.kind === 'eink';
  if (eink && layout.theme.presentation === 'horizon') fail('E-ink surfaces use the panel grid.');
  if (eink && layout.presets !== undefined) fail('E-ink surfaces do not use photo presets.');
  // Retired IDs round-trip old saved data, but are no longer offered, rendered
  // or automatically selected by the client. Do not block editing old layouts.
  const seasons = ['none','auto','halloween','christmas','new-year','valentine','lunar-new-year','st-patrick','easter','passover','ramadan','eid','holi','diwali','hanukkah','thanksgiving','independence-us','memorial-us','veterans-us','labor-us','juneteenth','mothers-day','fathers-day','earth-day','pride','birthday','anniversary'];
  if (layout.theme.holiday !== undefined && !seasons.includes(layout.theme.holiday)) fail('Choose a valid surface holiday.');
  if (layout.theme.effects !== undefined) {
    const fx = layout.theme.effects;
    if (!fx || typeof fx !== 'object' || Array.isArray(fx) || !['off','subtle','standard'].includes(fx.level)) fail('Choose a valid effects level.');
    for (const key of ['bats','spider','webs','snow','santa','leaves','turkey']) if (fx[key] !== undefined && typeof fx[key] !== 'boolean') fail('Effect switches must be on or off.');
  }
  const ids = {};
  const photoIds = [];
  for (const w of layout.widgets) {
    if (!/^[a-zA-Z0-9_-]{1,50}$/.test(w.id) || ids[w.id]) fail('Widget identifiers must be unique.');
    ids[w.id] = true;
    if (!['clock', 'photos', 'note', 'countdown', 'weather', 'events', 'calendar', 'commute'].includes(w.type)) fail('Unsupported widget type.');
    if (w.type === 'commute') {
      if (eink) fail('Drive time is available on color dashboard surfaces.');
      if(w.settings?.avoidTolls!==undefined && typeof w.settings.avoidTolls!=='boolean')fail('Avoid toll roads must be on or off.');
      for (const key of ['origin','destination']) if (typeof w.settings?.[key] !== 'string' || w.settings[key].length > 300 || /[\u0000-\u001f]/.test(w.settings[key])) fail('Route addresses must be under 300 characters.');
    }
    if (w.type === 'photos' && eink) fail('Photos are not available on an e-ink surface.');
    if (w.type === 'events' && !eink) fail('Events belong on an e-ink surface.');
    for (const k of ['x', 'y', 'w', 'h']) if (!Number.isInteger(w[k])) fail('Widget positions must be whole grid cells.');
    if (w.x < 0 || w.y < 0 || w.w < 1 || w.h < 1 || w.x + w.w > 12 || w.y + w.h > 8) fail('Widgets must fit the 12 by 8 grid.');
    const s = w.settings;
    if (!s || typeof s !== 'object') fail('Missing widget settings.');
    if (w.type !== 'photos' && s.photoCrops !== undefined) fail('Only photo settings can contain photo crops.');
    if (s.holiday !== undefined && !seasons.includes(s.holiday)) fail('Choose a valid holiday theme.');
    if (s.holidayArtwork !== undefined && typeof s.holidayArtwork !== 'boolean') fail('Holiday artwork must be on or off.');
    if (typeof s.title !== 'string' || s.title.length > 100) fail('Widget titles must be under 100 characters.');
    if (w.backdrop !== undefined && w.backdrop !== true) fail('A photo background must sit behind the other widgets.');
    if (w.backdrop && w.type !== 'photos') fail('Only a photo widget can be a background.');
    if (w.overlay !== undefined) {
      const position = w.overlay;
      if (!position || typeof position !== 'object' || Array.isArray(position) || Object.keys(position).some(key => !['x','y','scale','align'].includes(key)) || !['x','y'].every(key => typeof position[key]==='number' && Number.isFinite(position[key]) && Math.abs(position[key])<=100)) fail('Invalid overlay position.');
      if (position.scale !== undefined && (typeof position.scale !== 'number' || !Number.isFinite(position.scale) || position.scale<.35 || position.scale>2)) fail('Invalid overlay scale.');
      if (position.align !== undefined && !['left','right'].includes(position.align)) fail('Invalid overlay alignment.');
    }
    if (w.type === 'clock') {
      if (typeof s.timezone !== 'string' || s.timezone.length > 80) fail('Invalid timezone.');
      if (!['12', '24'].includes(s.format)) fail('Choose 12 or 24 hour time.');
      if (s.showNextEvent !== undefined && typeof s.showNextEvent !== 'boolean') fail('Next event must be on or off.');
      if (s.nextOverlay !== undefined) {
        const position = s.nextOverlay;
        if (!position || typeof position !== 'object' || Array.isArray(position) || Object.keys(position).some(key => !['x','y','scale','align'].includes(key)) || !['x','y'].every(key => typeof position[key]==='number' && Number.isFinite(position[key]) && Math.abs(position[key])<=100)) fail('Invalid overlay position.');
      }
    }
    if(w.type==='weather') {
      if(!['celsius','fahrenheit'].includes(s.unit))fail('Choose Celsius or Fahrenheit.');
      const hasLocation=s.latitude!==undefined||s.longitude!==undefined||Boolean(s.location);
      if(hasLocation && !(typeof s.latitude==='number'&&Number.isFinite(s.latitude)&&Math.abs(s.latitude)<=90&&typeof s.longitude==='number'&&Number.isFinite(s.longitude)&&Math.abs(s.longitude)<=180&&typeof s.location==='string'&&s.location.trim().length>0&&s.location.length<=160))fail('Choose a valid weather location.');
    }
    if(w.type==='calendar') {
      if(!require('./calendar-vendor/timezone.js').tz.zone(s.timezone))fail('Choose a valid calendar timezone.');
      if(!['agenda','day','week'].includes(s.calendarView)||typeof s.timezone!=='string'||!/^[A-Za-z0-9_+\-/]{1,80}$/.test(s.timezone)||!Array.isArray(s.calendars)||s.calendars.length>8||s.calendars.some(c=>!c||typeof c.id!=='string'||!c.id.length||c.id.length>256||!/^#[0-9a-f]{6}$/i.test(c.color)||(c.connection!==undefined&&(typeof c.connection!=='string'||!/^[a-z0-9]{15}$/.test(c.connection))))||new Set(s.calendars.map(c=>JSON.stringify([c.connection||'',c.id]))).size!==s.calendars.length)fail('Choose calendar view, timezone and up to eight calendars.');
      // Saved photoLayout values are ignored. The photo day is always stacked rows.
      if(s.photoLayout!==undefined&&!['columns','stack','frost','card'].includes(s.photoLayout))fail('Choose a photo layout.');
      if(Object.keys(s).some(k=>!['title','timezone','calendarView','photoLayout','calendars','holiday','holidayArtwork'].includes(k))||s.calendars.some(c=>Object.keys(c).some(k=>!['id','color','connection'].includes(k))))fail('Calendar settings may contain only display preferences.');
    }
    if (w.type === 'note' && (typeof s.text !== 'string' || s.text.length > 4000)) fail('Notes must be under 4000 characters.');
    if (s.date !== undefined && s.date !== '' && (typeof s.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s.date) || !Number.isFinite(Date.parse(s.date)) || new Date(s.date).toISOString().slice(0,10) !== s.date)) fail('Choose a valid note date.');
    if (w.type === 'countdown' && (typeof s.target !== 'string' || !Number.isFinite(Date.parse(s.target)))) fail('Choose a valid countdown date.');
    if (w.type === 'events') {
      if (!Array.isArray(s.events) || s.events.length > 8) fail('An e-ink calendar holds at most 8 events.');
      for (const event of s.events) if (!event || typeof event.title !== 'string' || event.title.length > 80 || typeof event.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(event.date) || !Number.isFinite(Date.parse(event.date)) || new Date(event.date).toISOString().slice(0,10) !== event.date) fail('Choose a valid event date and title.');
    }
    if (w.type === 'photos') {
      if(s.photoTreatment!==undefined&&!['frame','filmstrip','window','mantel','wrapped','tree'].includes(s.photoTreatment))fail('Choose a valid seasonal photo treatment.');
      if(s.photoStyle!==undefined&&!['full-bleed','polaroid'].includes(s.photoStyle))fail('Choose a valid photo presentation.');
      if (!Array.isArray(s.photoIds) || s.photoIds.length > 200 || !s.photoIds.every(id => /^[a-z0-9]{15}$/.test(id))) fail('Invalid photo selection.');
      validatePhotoCrops(s.photoCrops, s.photoIds);
      if (!Number.isInteger(s.interval) || s.interval < 5 || s.interval > 3600 || !['cover', 'contain'].includes(s.fit)) fail('Invalid slideshow settings.');
      for (const id of s.photoIds) if (!photoIds.includes(id)) photoIds.push(id);
    }
  }
  const blocking = layout.widgets.filter(widget => !widget.backdrop);
  for (let i = 0; i < blocking.length; i++) for (let j = i + 1; j < blocking.length; j++) {
    const a = blocking[i], b = blocking[j];
    if (a.x < b.x+b.w && a.x+a.w > b.x && a.y < b.y+b.h && a.y+a.h > b.y) fail('Widgets overlap. Move or resize them before publishing.');
  }
  if (layout.boards !== undefined) {
    if (eink) fail('E-ink surfaces use a single panel layout.');
    if (!Array.isArray(layout.boards) || layout.boards.length < 1 || layout.boards.length > 12) fail('Use between 1 and 12 layouts.');
    const seen = {};
    for (const board of layout.boards) {
      if (!board || typeof board !== 'object' || Array.isArray(board) || Object.keys(board).some(key => !['id','name','widgets','face','preset'].includes(key))) fail('Invalid layout.');
      if (typeof board.id !== 'string' || !/^[a-zA-Z0-9_-]{1,50}$/.test(board.id) || seen[board.id]) fail('Layout identifiers must be unique.');
      seen[board.id] = true;
      if (board.face !== undefined && !['everyday','forecast','calendar'].includes(board.face)) fail('Choose a valid preset.');
      if (typeof board.name !== 'string' || !board.name.trim() || board.name.length > 40 || /[\u0000-\u001f]/.test(board.name)) fail('Layout names must be 1–40 characters.');
      if (!Array.isArray(board.widgets)) fail('Each layout needs a widget grid.');
      if (board.preset !== undefined) {
        const presetIds = validateLayout({version:1, theme:{...layout.theme, kind:undefined}, widgets:[{id:'preset-anchor',type:'note',x:0,y:0,w:1,h:1,settings:{title:'Note',text:''}}], presets:{[board.face || 'everyday']: board.preset}});
        for (const id of presetIds) if (!photoIds.includes(id)) photoIds.push(id);
      }
      if (JSON.stringify(board.widgets) === JSON.stringify(layout.widgets)) continue;
      const nested = validateLayout({version:1, theme:layout.theme, widgets:board.widgets});
      for (const id of nested) if (!photoIds.includes(id)) photoIds.push(id);
    }
  }
  if (layout.schedule !== undefined) {
    if(eink) fail('Screen schedules are available on color displays only.');
    const extra = Array.isArray(layout.boards) ? layout.boards.map(board => board && board.id) : [];
    require('./schedule.js').validateSchedule(layout.schedule, extra);
  }
  if (layout.presets !== undefined) {
    if (!layout.presets || typeof layout.presets !== 'object' || Array.isArray(layout.presets) || Object.keys(layout.presets).some(key=>!['everyday','forecast','calendar'].includes(key))) fail('Invalid preset views.');
    for (const view of Object.keys(layout.presets)) {
      const preset=layout.presets[view];
      if (!preset || typeof preset !== 'object' || Array.isArray(preset) || Object.keys(preset).some(key=>!['clock','photos','weather','positions','showNextEvent','showDriveTime',...(view==='calendar'?['calendar']:[])].includes(key))) fail('Invalid preset settings.');
      if(preset.showDriveTime!==undefined&&typeof preset.showDriveTime!=='boolean')fail('Drive time visibility must be on or off.');
      if(preset.showNextEvent!==undefined&&typeof preset.showNextEvent!=='boolean')fail('Next event must be on or off.');
      if(preset.positions!==undefined){
        if(!preset.positions || typeof preset.positions!=='object' || Array.isArray(preset.positions) || Object.keys(preset.positions).some(key=>!['clock','weather','nextEvent','driveTime'].includes(key)))fail('Invalid overlay positions.');
        for(const position of Object.values(preset.positions)){
          if(!position || typeof position!=='object' || Array.isArray(position) || Object.keys(position).some(key=>!['x','y','scale','align'].includes(key)) || !['x','y'].every(key=>typeof position[key]==='number'&&Number.isFinite(position[key])&&Math.abs(position[key])<=100))fail('Invalid overlay position.');
          if(position.scale!==undefined && (typeof position.scale!=='number'||!Number.isFinite(position.scale)||position.scale<.35||position.scale>2))fail('Invalid overlay scale.');
          if(position.align!==undefined && !['left','right'].includes(position.align))fail('Invalid overlay alignment.');
        }
      }
      const widgets=['clock','photos','weather'].map((type,index)=>({id:'preset-'+type,type,x:index*4,y:0,w:4,h:4,settings:preset[type]}));
      const presetIds=validateLayout({version:1,theme:layout.theme,widgets});
      if(view==='calendar')validateLayout({version:1,theme:layout.theme,widgets:[{id:'preset-calendar',type:'calendar',x:0,y:0,w:12,h:8,settings:preset.calendar}]});
      for (const id of presetIds) if (!photoIds.includes(id)) photoIds.push(id);
    }
  }
  if (layout.preferences !== undefined) {
    const shared=layout.preferences;
    if (!shared || typeof shared!=='object' || Array.isArray(shared) || Object.keys(shared).some(key=>!['clock','weather','photos','commute'].includes(key))) fail('Invalid shared preferences.');
    const selection=shared.photos?.photoIds;
    // Two legacy 200-photo selections can become one continuous background.
    if(!Array.isArray(selection)||selection.length>400||!selection.every(id=>/^[a-z0-9]{15}$/.test(id)))fail('Invalid shared photo selection.');
    validatePhotoCrops(shared.photos.photoCrops, selection);
    const widgets=[{id:'shared-weather',type:'weather',x:0,y:0,w:4,h:4,settings:shared.weather},
      {id:'shared-photos',type:'photos',x:4,y:0,w:4,h:4,settings:{...shared.photos,photoIds:[],photoCrops:undefined}}];
    if(shared.commute!==undefined){
      if(eink)fail('Drive time is available on color surfaces.');
      widgets.push({id:'shared-commute',type:'commute',x:0,y:4,w:4,h:2,settings:shared.commute});
    }
    if(shared.clock!==undefined)widgets.push({id:'shared-clock',type:'clock',x:8,y:0,w:4,h:4,settings:shared.clock});
    if(eink && shared.photos?.photoIds?.length) fail('Photos are not available on an e-ink surface.');
    validateLayout({version:1,theme:{...layout.theme,kind:undefined},widgets});
    // Preset boards keep historical widget snapshots for conversion to a grid.
    // Validate those snapshots above, but only grant access to current slides.
    const active = new Set();
    for (const board of layout.boards || [{widgets:layout.widgets}]) {
      if (board.face) continue;
      for (const widget of board.widgets) {
        if (widget.type === 'photos') for (const id of widget.settings.photoIds) active.add(id);
      }
    }
    for (const id of selection) active.add(id);
    return [...active];
  }
  return photoIds;
}
module.exports = { validateLayout };
