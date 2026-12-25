<script lang="ts">
  import { onMount, type Snippet } from 'svelte';
  import Weather from './Weather.svelte';
  import DriveTime from './DriveTime.svelte';
  import type { DriveClock } from './commute';
  import Calendar from './Calendar.svelte';
  import PhotoImage from './PhotoImage.svelte';
  import { holidayStyle, type HolidayId } from './holidays';
  import { resolveHoliday } from './holiday-calendar';
  import type { Widget, Appearance } from './layout';
  import './device-widgets.css';
  import './photo-treatments.css';
  let { widget, urls = {}, preview = false, weatherMode = 'display', season = 'none', eink = false, active=true, clock={}, onforecast, photoContent }: { widget: Widget; urls?: Record<string, string>; preview?: boolean; appearance?: Appearance; weatherMode?: 'editor' | 'display'; season?: HolidayId | 'none' | 'auto'; eink?: boolean; active?:boolean; clock?:DriveClock; onforecast?:()=>void; photoContent?:Snippet } = $props();
  let now = $state(new Date()), index = $state(0);
  const holidayDay = $derived(`${now.getFullYear()}-${now.getMonth()}-${now.getDate()}`);
  const holiday = $derived.by(() => {
    const [y,m,d] = holidayDay.split('-').map(Number);
    return resolveHoliday(season, new Date(y,m,d));
  });
  const activeHoliday = $derived(eink ? undefined : holiday);
  const ids = $derived(widget.settings.photoIds || []);
  const slideshow = $derived(JSON.stringify({ type: widget.type, ids: ids.join(','), count: ids.length, shuffle: widget.settings.shuffle || false, interval: Math.max(5,widget.settings.interval || 15) }));
  const hasPhotos = $derived(photoContent ? ids.length > 0 : ids.some(id => Boolean(urls[id])));
  function format(options: Intl.DateTimeFormatOptions) {
    try { return new Intl.DateTimeFormat('en-US', { ...options, timeZone: widget.settings.timezone || undefined }); }
    catch { return new Intl.DateTimeFormat('en-US', options); }
  }
  const formatter = $derived(format({ hour: '2-digit', minute: '2-digit', ...(widget.settings.format === '24' ? { hourCycle: 'h23' as const } : { hour12: true }) }));
  const parts = $derived(formatter.formatToParts(now));
  const calendar = $derived(format({ weekday:'long',month:'long',day:'numeric',year:'numeric',timeZoneName:'short' }).formatToParts(now));
  function part(type: Intl.DateTimeFormatPartTypes) { return calendar.find(p => p.type === type)?.value || ''; }
  function civilDate(value?: string) {
    if (!value) return null;
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
    const date = match ? new Date(+match[1], +match[2]-1, +match[3]) : new Date(value);
    return Number.isFinite(date.getTime()) ? date : null;
  }
  const target = $derived(civilDate(widget.settings.target));
  const noteDate = $derived(civilDate(widget.settings.date));
  const remaining = $derived(target ? Math.max(0, Math.round((Date.UTC(target.getFullYear(),target.getMonth(),target.getDate()) - Date.UTC(now.getFullYear(),now.getMonth(),now.getDate())) / 86400000)) : null);
  const decoratedPhoto = $derived(widget.settings.holidayArtwork !== false && (activeHoliday?.id === 'halloween' || activeHoliday?.id === 'christmas'));
  const treatment = $derived(widget.settings.photoTreatment || (activeHoliday?.id === 'christmas' ? 'mantel' : 'frame'));
  const photoFrames = $derived(Array.from({length: decoratedPhoto ? Math.min(ids.length, treatment === 'filmstrip' ? 3 : treatment === 'tree' ? 2 : 1) : 1}, (_, offset) => ids[(index + offset) % Math.max(1,ids.length)]));
  onMount(() => {
    if (photoContent) return;
    if (eink) {
      let timer = 0;
      const arm = () => { now = new Date(); timer = window.setTimeout(arm, 60000 - (Date.now() % 60000)); };
      timer = window.setTimeout(arm, 60000 - (Date.now() % 60000));
      return () => clearTimeout(timer);
    }
    const timer = setInterval(() => now = new Date(), 10000);
    return () => clearInterval(timer);
  });
  $effect(() => {
    const { type, count, shuffle, interval } = JSON.parse(slideshow) as {type: string; count: number; shuffle: boolean; interval: number};
    if (eink || photoContent || type !== 'photos' || count < 2) return;
    const timer = setInterval(() => { index = shuffle ? (index + 1 + Math.floor(Math.random()*(count-1))) % count : index + 1; }, interval*1000);
    return () => clearInterval(timer);
  });
</script>

<div class="widget-content device-widget" class:preview class:holiday={Boolean(activeHoliday)} class:photo={widget.type==='photos'} class:decorated-photo={decoratedPhoto && widget.type==='photos'} class:wide={widget.w/widget.h > 2.5} data-type={widget.type} data-holiday={activeHoliday?.id} data-treatment={treatment} style={holidayStyle(activeHoliday)}>
  {#if widget.type === 'clock'}
    <div class="device-clock">
      <div class="clock-face"><time aria-label={formatter.format(now)} datetime={now.toISOString()}><span>{parts.find(p=>p.type==='hour')?.value}</span><span class="clock-colon">:</span><span>{parts.find(p=>p.type==='minute')?.value}</span></time>{#if parts.find(p=>p.type==='dayPeriod')}<span class="clock-period">{parts.find(p=>p.type==='dayPeriod')?.value}</span>{/if}</div>
      <div class="clock-calendar"><p class="weekday">{part('weekday')}</p><strong class="calendar-day">{part('day')}</strong><p class="month-year">{part('month')} {part('year')}</p><p class="clock-zone">{widget.settings.title !== 'Time & date' ? widget.settings.title : part('timeZoneName')}</p></div>
    </div>
  {:else if widget.type === 'photos'}
    {#if hasPhotos}
      <div class="photo-mat" class:polaroid={widget.settings.photoStyle==='polaroid'}>
        {#each photoFrames as photoId, offset (offset)}
          <figure>
            {#if photoContent}
              {@render photoContent()}
            {:else}
              <PhotoImage src={urls[photoId]} {photoId} photoIds={ids} crops={widget.settings.photoCrops} alt={widget.settings.title || 'Slideshow photo'} fit={widget.settings.fit}/>
            {/if}
            {#if decoratedPhoto && treatment === 'filmstrip'}
              <figcaption>{String((index + offset) % ids.length + 1).padStart(2,'0')}</figcaption>
            {:else if widget.settings.title && widget.settings.title !== 'Photo slideshow'}
              <figcaption>{widget.settings.title}</figcaption>
            {/if}
          </figure>
        {/each}
      </div>
      {#if ids.length>1}<span class="photo-count">{index%ids.length+1} / {ids.length}</span>{/if}
    {:else}<div class="device-empty"><p>No photos selected</p>{#if preview}<span>Upload photos, then select them in this widget.</span>{/if}</div>{/if}
  {:else if widget.type === 'note'}
    <div class="device-note">{#if noteDate}<div class="note-date"><span>{noteDate.toLocaleDateString('en-US',{month:'short'}).toUpperCase()}</span><strong>{noteDate.getDate()}</strong></div>{/if}<div class="note-copy"><h2>{widget.settings.title}</h2><p class="note-text">{widget.settings.text || (preview ? 'Write your note in widget settings.' : '')}</p></div></div>
  {:else if widget.type === 'calendar'}
    <Calendar {widget} mode={weatherMode} {eink}/>
  {:else if widget.type === 'weather'}
    <Weather {widget} mode={weatherMode} {eink} {onforecast}/>
  {:else if widget.type === 'commute'}
    <DriveTime {widget} {now} mode={weatherMode} {active} {clock}/>
  {:else}
    <div class="device-countdown"><h2>{widget.settings.title}</h2><div><strong style:--digit-size={`${Math.min(29,66 / String(remaining ?? '—').length)}cqw`}>{remaining === null ? '—' : String(remaining).padStart(2,'0')}</strong><span>{remaining===1?'day':'days'}<br>to go</span></div>{#if target}<p>{target.toLocaleDateString('en-US',{month:'long',day:'numeric',year:'numeric'})}</p>{/if}</div>
  {/if}
</div>

<style>
  .decorated-photo[data-treatment='mantel'] :global(.photo-viewport) { border:.6cqw solid #f4f0df;box-sizing:border-box; }
  .decorated-photo[data-treatment='mantel'] :global(.photo-viewport img) { border:0; }
</style>
