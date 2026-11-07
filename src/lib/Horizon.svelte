<script lang="ts">
  import { onMount } from 'svelte';
  import { newPresetSettings, sharedPreferences, surfaceClock, surfaceCommute, type Layout, type Widget, type PresetView, type OverlayRegion, type OverlayPosition } from './layout';
  import Weather from './Weather.svelte';
  import DriveTime from './DriveTime.svelte';
  import PhotoImage from './PhotoImage.svelte';
  import FloatingRegion from './FloatingRegion.svelte';
  import SeasonalEffects from './SeasonalEffects.svelte';
  import { resolveHoliday } from './holiday-calendar';
  import { horizonSeasonStyle } from './holidays';
  import type { WeatherSource } from './weather';
  let { layout, urls, mode = 'display', preview = false, forcedView, paused=false, active=true, weatherSource, onforecast, onback, onposition }: { layout: Layout; urls: Record<string,string>; mode?: 'editor'|'display'; preview?: boolean; forcedView?:PresetView; paused?:boolean; active?:boolean; weatherSource?:WeatherSource; onforecast?:(widget:Widget,preset:PresetView)=>void; onback?:()=>void; onposition?:(view:PresetView,region:OverlayRegion,position:OverlayPosition)=>void } = $props();
  let height = $state(1080);
  let width = $state(1920), now = $state(new Date()), index = $state(0), rotated = $state(false);
  const holidayDay = $derived(`${now.getFullYear()}-${now.getMonth()}-${now.getDate()}`);
  const holiday = $derived.by(()=>{
    const [year,month,day]=holidayDay.split('-').map(Number);
    return resolveHoliday(layout.theme.holiday,new Date(year,month,day));
  });
  const startView = $derived(layout.theme.horizonView === 'forecast' ? 'forecast' : 'everyday');
  const rotation = $derived(JSON.stringify({enabled:layout.theme.rotateScreens ?? layout.theme.horizonView==='rotate',interval:layout.theme.rotationInterval || 60,startView}));
  const view = $derived(forcedView || (rotated ? (startView==='everyday'?'forecast':'everyday') : startView));
  const settings = $derived(layout.presets?.[view] || newPresetSettings());
  const shared = $derived(sharedPreferences(layout));
  const photos = $derived({settings:shared.photos});
  const clock = $derived({settings:surfaceClock(layout)});
  const weather: Widget = $derived(weatherSource?.widget || {id:'preset-shared',type:'weather',x:0,y:0,w:12,h:8,settings:shared.weather});
  const weatherPreset = $derived(weatherSource ? weatherSource.preset : 'everyday');
  const commute: Widget = $derived({id:'photo-commute',type:'commute',x:0,y:0,w:4,h:2,settings:surfaceCommute(layout)});
  const hasDriveTime = $derived(Boolean(layout.presets?.everyday?.showDriveTime || layout.presets?.forecast?.showDriveTime));
  const ids = $derived(photos?.settings.photoIds || []);
  const slideshow = $derived(JSON.stringify({ids,interval:Math.max(5,photos.settings.interval || 30),shuffle:Boolean(photos.settings.shuffle)}));
  const image = $derived(urls[ids[index % Math.max(1, ids.length)]]);
  const formatter = $derived.by(() => {
    const options: Intl.DateTimeFormatOptions = {hour:'numeric',minute:'2-digit', ...(clock?.settings.format === '24' ? {hourCycle:'h23' as const} : {hour12:true})};
    try { return new Intl.DateTimeFormat('en-US', {...options,timeZone:clock?.settings.timezone || undefined}); }
    catch { return new Intl.DateTimeFormat('en-US', options); }
  });
  const parts = $derived(formatter.formatToParts(now));
  const time = $derived(parts.filter(p => p.type !== 'dayPeriod').map(p => p.value).join('').trim());
  const period = $derived(parts.find(p => p.type === 'dayPeriod')?.value);
  onMount(() => { const timer = setInterval(() => now = new Date(), 1000); return () => clearInterval(timer); });
  $effect(() => {
    const {ids:selection,interval,shuffle} = JSON.parse(slideshow) as {ids:string[];interval:number;shuffle:boolean};
    const count = selection.length;
    index = 0;
    if (count < 2) return;
    const timer = setInterval(() => index = shuffle ? (index + 1 + Math.floor(Math.random()*(count-1))) % count : (index + 1) % count, interval*1000);
    return () => clearInterval(timer);
  });
  $effect(() => {
    const {enabled,interval} = JSON.parse(rotation) as {enabled:boolean;interval:number};
    rotated=false;
    if (!enabled || paused || forcedView) return;
    const timer = setInterval(() => rotated = !rotated, interval*1000);
    return () => clearInterval(timer);
  });
</script>
<div class="horizon" class:preview class:forecast={view === 'forecast'} bind:clientWidth={width} bind:clientHeight={height} data-holiday={holiday?.id} style={horizonSeasonStyle(holiday)} style:--hu={`${width/100}px`} style:--hv={`${height/100}px`} aria-label={view === 'forecast' ? 'Three-day forecast' : 'Photo clock'}>
  <PhotoImage src={image} fit={photos.settings.fit || 'cover'} backdrop/>
  <div class="shade"></div>
  <div class="content">
    <header><div class="clock-area"><FloatingRegion position={settings.positions?.clock} label="clock" editable={Boolean(onposition)} onmove={position=>onposition?.(view,'clock',position)}><time datetime={now.toISOString()} aria-label={formatter.format(now)}>{time}<span>{period || ''}</span></time></FloatingRegion></div>{#if view === 'forecast'}<div class="forecast-heading">{#if onback}<button class="back-button" onclick={onback} aria-label="Back to previous view"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="m10 5-7 7 7 7M3 12h18"/></svg>Back</button>{:else if onforecast && !preview}<button class="back-button" onclick={()=>rotated=!rotated} aria-label="Show Photo clock">Photo clock</button>{/if}<h1>Next three days</h1></div>{/if}</header>
    <div class="weather-area"><FloatingRegion position={settings.positions?.weather} label="weather" defaultAlign={view==='forecast'?'left':'right'} contentWidth={view==='forecast'?width*.9:undefined} anchorRight={view==='everyday'} anchorBottom editable={Boolean(onposition)} onmove={position=>onposition?.(view,'weather',position)}>
      <Weather widget={weather} {mode} horizonView={view} preset={weatherPreset} onforecast={view==='everyday'&&onforecast?()=>onforecast?.(weather,view):undefined}/>
    </FloatingRegion></div>
    {#if hasDriveTime}<div class="drive-area" class:hidden={!settings.showDriveTime} inert={!settings.showDriveTime} aria-hidden={!settings.showDriveTime}><FloatingRegion position={settings.positions?.driveTime} label="drive time" anchorBottom={view==='everyday'} editable={Boolean(onposition)} onmove={position=>onposition?.(view,'driveTime',position)}>
      <DriveTime widget={commute} {mode} {now} clock={clock.settings} photo active={active && Boolean(settings.showDriveTime)}/>
    </FloatingRegion></div>{/if}
    {#if preview && !image}<p class="photo-hint">Choose background photos in Shared preferences.</p>{/if}
  </div>
  <SeasonalEffects theme={layout.theme} motion={!preview&&!paused}/>
</div>
<style>
  .horizon { position:relative;width:100%;height:100%;overflow:hidden;background:var(--horizon-bg,#253e49);color:#fff;font-family:'Frame Device',system-ui,sans-serif;font-variant-numeric:tabular-nums; }
  .preview { aspect-ratio:16/9;height:auto; }
  .shade { position:absolute;inset:0;width:100%;height:100%; }
  .shade { background:linear-gradient(180deg,rgba(var(--horizon-shade,9,22,31),.64) 0%,rgba(var(--horizon-shade,9,22,31),.32) 35%,rgba(var(--horizon-shade,9,22,31),.78) 65%,rgba(var(--horizon-shade,9,22,31),.91) 100%); }
  .content { position:relative;box-sizing:border-box;height:100%;padding:calc(var(--hu)*3.6) calc(var(--hu)*5);display:block; }
  header { display:flex;align-items:flex-start;justify-content:space-between;gap:calc(var(--hu)*3); }
  time { display:block;text-align:var(--overlay-align,left);font-size:calc(var(--hu)*17);line-height:1;font-weight:700;letter-spacing:-.04em;white-space:nowrap; }
  time span { font-size:calc(var(--hu)*3);letter-spacing:0;margin-left:calc(var(--hu)*1); }
  h1 { font-size:calc(var(--hu)*3);font-weight:600;margin:0; }
  .forecast time { font-size:calc(var(--hu)*9); }
  .clock-area { width:max-content;flex:none; }
  .weather-area { position:absolute;right:calc(var(--hu)*5);bottom:calc(var(--hu)*3.6);width:max-content; }
  .forecast .weather-area { left:calc(var(--hu)*5);right:auto; }
  .drive-area { position:absolute;left:calc(var(--hu)*5);bottom:calc(var(--hu)*3.6);width:max-content; }
  .forecast .drive-area { left:calc(var(--hu)*43);top:calc(var(--hu)*3.6);bottom:auto; }
  .drive-area.hidden { visibility:hidden;pointer-events:none; }
  .forecast-heading { position:relative;z-index:20;display:flex;flex-direction:column;align-items:flex-end;gap:calc(var(--hu)*.8); }
  .back-button { display:flex;align-items:center;gap:calc(var(--hu)*.7);font:inherit;font-size:calc(var(--hu)*2);color:white;background:#102d3bd9;border:1px solid #ffffff80;border-radius:8px;padding:calc(var(--hu)*.6) calc(var(--hu)*1);min-height:44px;cursor:pointer; }
  .back-button svg { width:calc(var(--hu)*2);height:calc(var(--hu)*2); }
  .back-button:hover { background:#244756; }
  .back-button:focus-visible { outline:3px solid #80d9cb;outline-offset:4px; }
  /* Leave the clock and heading clear of persistent corner decorations. */
  .horizon[data-holiday='halloween'] header { padding-left:calc(var(--hu)*6);padding-right:calc(var(--hu)*3); }
  .horizon :global(.seasonal-webs svg) { width:200px;height:165px; }
  .horizon :global(.seasonal-webs svg+svg) { width:140px;height:116px; }
  .photo-hint { position:absolute;bottom:calc(var(--hu)*1);left:calc(var(--hu)*5);font-size:calc(var(--hu)*1);margin:0;color:#e0e8eb; }
</style>
