<script lang="ts">
  import { conditions, degrees, weatherDay, type WeatherData } from './weather';
  import WeatherSymbol from './WeatherSymbol.svelte';
  let { data, view, stale, location }: { data: WeatherData; view: 'everyday' | 'forecast'; stale: boolean; location: string } = $props();
  const today = $derived(data.days[0]);
</script>
<div class="horizon-weather" class:forecast={view === 'forecast'}>
  {#if view === 'everyday'}
    <div class="current"><span class="symbol"><WeatherSymbol code={data.code} isDay={data.isDay}/></span><strong>{degrees(data.temperature)}<small>{data.unit === 'fahrenheit' ? 'F' : 'C'}</small></strong></div>
    <p class="today">High {degrees(today?.high ?? null)} <span>Low {degrees(today?.low ?? null)}</span></p>
    <p class="rain">Rain {today?.rain == null ? 'unavailable' : `${Math.round(today.rain)}%`}</p>
  {:else}
    <div class="days">
      {#each [0,1,2] as index (index)}
        {@const day = data.days[index + 1]}
        <section aria-label={day ? weatherDay(day.time, data.timezone, index + 1) : 'Forecast unavailable'}>
          <h2>{day ? weatherDay(day.time, data.timezone, index + 1) : '—'}</h2>
          <span class="daily-symbol" title={conditions(day?.code ?? null).label}><WeatherSymbol code={day?.code ?? null}/></span>
          <div class="temperatures"><div><span>High</span><strong>{degrees(day?.high ?? null)}</strong></div><div><span>Low</span><strong>{degrees(day?.low ?? null)}</strong></div></div>
          <p class="rain">Rain {day?.rain == null ? '—' : `${Math.round(day.rain)}%`}</p>
        </section>
      {/each}
    </div>
  {/if}
  <p class="source">{location.split(',')[0]} · {stale ? 'Saved forecast · update unavailable' : 'Open-Meteo'}{#if stale} · Open-Meteo{/if}</p>
</div>
<style>
  .horizon-weather { text-align:var(--overlay-align,right); }
  .current { display:flex;align-items:center;justify-content:var(--overlay-justify,flex-end);gap:calc(var(--hu)*1.5); }
  .symbol { width:calc(var(--hu)*10);height:calc(var(--hu)*10); }
  .current strong { font-size:calc(var(--hu)*12);font-weight:700;line-height:1;letter-spacing:-.04em; }
  small { font-size:calc(var(--hu)*3);vertical-align:top;line-height:2;letter-spacing:0; }
  p { margin:0; }
  .today,.rain { font-size:calc(var(--hu)*3.2);font-weight:650;line-height:1.4; }
  .today span { margin-left:calc(var(--hu)*1.3); }
  .source { font-size:calc(var(--hu)*1.2);margin-top:calc(var(--hu)*1.2);color:#e0e8eb; }
  .forecast { text-align:var(--overlay-align,left); }
  .days { display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:calc(var(--hu)*5); }
  section { position:relative; }
  h2 { margin:0;font-size:calc(var(--hu)*4);font-weight:650;line-height:1.2; }
  .daily-symbol { display:block;width:calc(var(--hu)*10);height:calc(var(--hu)*9);margin:calc(var(--hu)*.6) 0;margin-left:var(--overlay-symbol-margin,0px); }
  .temperatures { display:flex;justify-content:var(--overlay-justify,flex-start);gap:calc(var(--hu)*2); }
  .temperatures div { display:flex;flex-direction:column; }
  .temperatures span { font-size:calc(var(--hu)*1.8);color:#e0e8eb; }
  .temperatures strong { font-size:calc(var(--hu)*6.4);line-height:1.1;font-weight:700;letter-spacing:-.035em; }
  .temperatures div+div strong { color:#dbe5eb;font-weight:500; }
  .forecast .rain { margin-top:calc(var(--hu)*.7);font-size:calc(var(--hu)*2.8); }
  .forecast .source { margin-top:calc(var(--hu)*1.5); }
</style>
