<script lang="ts">
  import { editorPB, displayPB } from './pb';
  import type { Widget } from './layout';
  import { conditions, degrees, weatherDay, type WeatherData } from './weather';
  import WeatherSymbol from './WeatherSymbol.svelte';
  import Calendar from './Calendar.svelte';
  let { widget, now, mode = 'display' }: { widget: Widget; now: Date; mode?: 'editor' | 'display' } = $props();
  let data = $state<WeatherData | null>(null);
  let loading = $state(false);
  const configured = $derived(Number.isFinite(widget.settings.latitude) && Number.isFinite(widget.settings.longitude) && Boolean(widget.settings.location));
  const requestKey = $derived(JSON.stringify({ latitude: widget.settings.latitude, longitude: widget.settings.longitude, location: widget.settings.location, unit: widget.settings.unit, id: widget.id, mode }));
  $effect(() => {
    if (widget.type !== 'weather') return;
    const { latitude, longitude, location, unit, id, mode: requestMode } = JSON.parse(requestKey) as { latitude?: number; longitude?: number; location?: string; unit?: 'celsius' | 'fahrenheit'; id: string; mode: 'editor' | 'display' };
    const client = requestMode === 'editor' ? editorPB : displayPB;
    const key = `weather:${requestMode}:widget:${id}`;
    let disposed = false, timer: ReturnType<typeof setTimeout>;
    data = null;
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude) || !location) { loading = false; return; }
    async function refresh() {
      loading = true;
      try {
        const next = await client.send<WeatherData>(requestMode === 'editor' ? '/api/frame/weather-preview' : `/api/frame/weather/${encodeURIComponent(id)}`, { method: requestMode === 'editor' ? 'POST' : 'GET', ...(requestMode === 'editor' ? { body: { latitude, longitude, location, unit } } : {}), requestKey: key });
        if (!disposed) data = next;
      } catch { /* Keep the last forecast. */ }
      finally { if (!disposed) { loading = false; timer = setTimeout(refresh, data?.stale ? 60000 : 900000); } }
    }
    void refresh();
    return () => { disposed = true; clearTimeout(timer); client.cancelRequest(key); };
  });
  function zoned(options: Intl.DateTimeFormatOptions) {
    try { return new Intl.DateTimeFormat('en-US', { ...options, timeZone: widget.settings.timezone || undefined }); }
    catch { return new Intl.DateTimeFormat('en-US', options); }
  }
  const clock = $derived(zoned({ hour: 'numeric', minute: '2-digit', ...(widget.settings.format === '24' ? { hourCycle: 'h23' } : { hour12: true }) }).formatToParts(now));
  const calendar = $derived(zoned({ weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }).formatToParts(now));
  const part = (parts: Intl.DateTimeFormatPart[], type: Intl.DateTimeFormatPartTypes) => parts.find(item => item.type === type)?.value || '';
  const time = $derived(clock.filter(item => item.type === 'hour' || item.type === 'minute' || item.type === 'literal').map(item => item.value).join('').trim());
  function civil(value?: string) {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value || '');
    if (!match) return null;
    const date = new Date(+match[1], +match[2] - 1, +match[3]);
    return Number.isFinite(date.getTime()) ? date : null;
  }
  const target = $derived(civil(widget.settings.target));
  const remaining = $derived(target ? Math.max(0, Math.round((Date.UTC(target.getFullYear(), target.getMonth(), target.getDate()) - Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())) / 86400000)) : null);
  const events = $derived([...(widget.settings.events || [])].filter(event => civil(event.date)).sort((a, b) => a.date.localeCompare(b.date)));
  function when(value: string) {
    const date = civil(value);
    return date ? date.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }) : value;
  }
</script>

<div class="ink" data-type={widget.type}>
  {#if widget.type === 'clock'}
    <p class="time">{time}<span>{part(clock, 'dayPeriod')}</span></p>
    <p class="weekday">{part(calendar, 'weekday')}</p>
    <p class="fulldate">{part(calendar, 'month')} {part(calendar, 'day')}, {part(calendar, 'year')}</p>
  {:else if widget.type === 'note'}
    {#if widget.settings.date}<p class="kicker">{when(widget.settings.date)}</p>{/if}
    <h2>{widget.settings.title}</h2>
    <p class="copy">{widget.settings.text || (mode === 'editor' ? 'Write the note in the settings.' : '')}</p>
  {:else if widget.type === 'countdown'}
    <h2>{widget.settings.title}</h2>
    <p class="count">{remaining === null ? '—' : String(remaining).padStart(2, '0')}<span>{remaining === 1 ? 'day' : 'days'}</span></p>
    {#if target}<p class="kicker">{target.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}</p>{/if}
  {:else if widget.type === 'calendar'}
    <Calendar {widget} {mode} eink/>
  {:else if widget.type === 'weather'}
    {#if data}
      <div class="weather-top">
        <div>
          <p class="kicker">{widget.settings.location?.split(',')[0]}</p>
          <p class="temp">{degrees(data.temperature)}</p>
          <p class="copy condition">{conditions(data.code).label}</p>
          <p class="kicker feels">Feels {degrees(data.feelsLike)}{#if data.wind !== null} · {Math.round(data.wind)} {data.unit === 'fahrenheit' ? 'mph' : 'km/h'}{/if}</p>
        </div>
        <span class="symbol"><WeatherSymbol code={data.code} isDay={data.isDay} eink /></span>
      </div>
      <div class="days">{#each data.days.slice(1, 3) as day, index (day.time ?? index)}<div><span>{weatherDay(day.time, data.timezone, index + 1)}</span><span class="symbol small"><WeatherSymbol code={day.code} eink /></span><span>{degrees(day.high)} {degrees(day.low)}</span></div>{/each}</div>
    {:else}
      <h2>{widget.settings.title}</h2>
      <p class="copy">{!configured ? 'Choose a location.' : loading ? 'Getting the forecast…' : 'Weather unavailable.'}</p>
    {/if}
  {:else if widget.type === 'events'}
    <h2>{widget.settings.title}</h2>
    {#if events.length}
      <ul>{#each events as event (event.date + event.title)}<li><span>{when(event.date)}</span><strong>{event.title || 'Untitled'}</strong></li>{/each}</ul>
    {:else}<p class="copy">{mode === 'editor' ? 'Add dates in the settings.' : 'No events.'}</p>{/if}
  {/if}
</div>

<style>
  .ink { box-sizing:border-box; height:100%; overflow:hidden; padding:4cqh 4cqw; border:3px solid #000; background:#fff; color:#000; font-family:'Frame Device', sans-serif; font-weight:700; }
  h2, p, ul { margin:0; }
  h2 { font-size:min(7cqw, 16cqh); line-height:1.15; font-weight:800; overflow-wrap:anywhere; }
  .time { font-size:min(22cqw, 38cqh); line-height:.9; font-weight:800; letter-spacing:-.04em; font-variant-numeric:tabular-nums; }
  .time span { margin-left:.15em; font-size:.28em; letter-spacing:0; }
  .weekday { margin-top:2cqh; font-size:min(7cqw, 14cqh); font-weight:800; }
  .fulldate, .kicker { font-size:min(4.2cqw, 9cqh); line-height:1.25; font-weight:700; }
  .copy { margin-top:1.5cqh; font-size:min(4.4cqw, 12cqh); line-height:1.25; font-weight:700; white-space:pre-wrap; overflow-wrap:anywhere; }
  .count { margin-top:1cqh; font-size:min(28cqw, 42cqh); line-height:.9; font-weight:800; font-variant-numeric:tabular-nums; }
  .count span { margin-left:.2em; font-size:.28em; }
  .weather-top { display:flex; justify-content:space-between; align-items:center; gap:2cqw; }
  .temp { font-size:min(18cqw, 28cqh); line-height:.9; font-weight:800; }
  .symbol { display:block; width:min(22cqw, 28cqh); height:min(22cqw, 28cqh); flex:none; }
  .symbol.small { width:min(10cqw, 16cqh); height:min(10cqw, 16cqh); }
  .days { display:flex; gap:2cqw; margin-top:2cqh; }
  .days > div { flex:1; min-width:0; border:2px solid #000; padding:1cqh 2cqw; display:flex; flex-direction:column; gap:0.5cqh; font-size:min(3.4cqw, 7cqh); overflow:hidden; }
  /* A two-row tile cannot hold a forecast. Keep the current condition readable. */
  @container (max-height: 150px) {
    .days, .feels { display:none; }
    .symbol { width:min(36cqw, 52cqh); height:min(36cqw, 52cqh); }
    .temp { font-size:min(26cqw, 42cqh); }
    .condition { font-size:min(8cqw, 18cqh); }
  }
  ul { list-style:none; padding:0; margin-top:1.5cqh; display:grid; gap:1cqh; }
  li { display:flex; gap:3cqw; align-items:baseline; min-width:0; font-size:min(4cqw, 12cqh); line-height:1.2; }
  li span { flex:none; }
  li strong { min-width:0; overflow-wrap:anywhere; font-weight:800; }
</style>
