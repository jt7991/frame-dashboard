<script lang="ts">
  import {editorPB,displayPB} from './pb';
  import type {Widget} from './layout';
  import {conditions,weatherDay,degrees,type WeatherData} from './weather';
  import WeatherSymbol from './WeatherSymbol.svelte';
  import HorizonWeather from './HorizonWeather.svelte';
  let {widget,mode='display',eink=false,horizonView,preset,onforecast}:{widget:Widget;mode?:'editor'|'display';eink?:boolean;horizonView?:'everyday'|'forecast';preset?:'everyday'|'forecast';onforecast?:()=>void}=$props();
  const instanceId=$props.id();
  let data=$state<WeatherData|null>(null),loading=$state(false),error=$state('');
  const configured=$derived(Number.isFinite(widget.settings.latitude)&&Number.isFinite(widget.settings.longitude)&&Boolean(widget.settings.location));
  const requestSettings=$derived(JSON.stringify({latitude:widget.settings.latitude,longitude:widget.settings.longitude,location:widget.settings.location,unit:widget.settings.unit,id:widget.id,mode,preset}));
  $effect(()=>{
    const {latitude,longitude,location,unit,id,mode:requestMode,preset:requestPreset}=JSON.parse(requestSettings) as Pick<Widget['settings'],'latitude'|'longitude'|'location'|'unit'> & {id:string;mode:'editor'|'display';preset?:'everyday'|'forecast'};
    const client=requestMode==='editor'?editorPB:displayPB,key=`weather:${instanceId}:${requestMode}:${requestPreset || 'widget'}:${id}`;
    let disposed=false,timer:ReturnType<typeof setTimeout>;
    data=null;error='';
    if(!configured){loading=false;return;}
    async function refresh(){
      loading=true;
      try{
        const next=await client.send<WeatherData>(requestMode==='editor'?'/api/frame/weather-preview':requestPreset?`/api/frame/preset-weather/${requestPreset}`:`/api/frame/weather/${encodeURIComponent(id)}`,{method:requestMode==='editor'?'POST':'GET',...(requestMode==='editor'?{body:{latitude,longitude,location,unit}}:{}),requestKey:key});
        if(!disposed){data=next;error='';}
      }catch{
        if(!disposed){error='Weather unavailable. Retrying automatically.';if(data&&Date.now()-data.fetchedAt>6*60*60*1000)data=null;}
      }finally{if(!disposed){loading=false;timer=setTimeout(refresh,error||data?.stale?60000:900000);}}
    }
    void refresh();
    return()=>{disposed=true;clearTimeout(timer);client.cancelRequest(key);};
  });
  const stale=$derived(Boolean(data?.stale||error));
</script>
<div class="weather-interaction">
{#if horizonView}
  {#if data}
    <HorizonWeather {data} view={horizonView} {stale} location={widget.settings.location || ''}/>
  {:else}
    <div class="horizon-status" role="status">{!configured?'Choose a weather location in the editor.':loading?'Getting the forecast…':'Weather unavailable. Retrying automatically.'}</div>
  {/if}
{:else}
<div class="weather" class:snowy={Boolean(data && conditions(data.code).icon==='snow')} class:compact={widget.h<4} class:tiny={widget.h===1} aria-label={`${widget.settings.title} · ${widget.settings.location || 'Choose a location'}`} aria-busy={loading&&!data}>
  {#if data}
    <p class="location" title={widget.settings.location}>{widget.settings.title!=='Weather'?`${widget.settings.title} · `:''}{widget.settings.location?.split(',')[0]}</p>
    <div class="conditions">
      <div class="current-reading">
        <div class="temperature"><strong>{degrees(data.temperature)}</strong><span>{data.unit==='fahrenheit'?'F':'C'}</span></div>
        <p class="summary">{conditions(data.code).label}</p>
        <p class="feels">Feels like {degrees(data.feelsLike)}{#if data.wind!==null}<span> · Wind {Math.round(data.wind)} {data.unit==='fahrenheit'?'mph':'km/h'}</span>{/if}</p>
      </div>
      <div class="current-symbol"><WeatherSymbol code={data.code} isDay={data.isDay} {eink}/></div>
    </div>
    <div class="forecast">{#each data.days.slice(1,3) as day,i (day.time ?? i)}<div><span class="day">{weatherDay(day.time,data.timezone,i+1)}</span><span class="daily-symbol"><WeatherSymbol code={day.code} {eink}/></span><span class="range">{degrees(day.high)} <span>{degrees(day.low)}</span></span>{#if day.rain!==null}<span class="rain">{day.rain}% precip.</span>{/if}</div>{/each}</div>
    <p class="source" class:stale>{stale?'Saved forecast · update unavailable':'Forecast'} · <span>Open-Meteo</span></p>
  {:else}
    <div class="empty" role="status"><span class="empty-symbol"><WeatherSymbol code={2} {eink}/></span><h3>{!configured?'Your weather, wherever home is.':loading?'Getting the forecast…':'Weather unavailable'}</h3><p>{!configured?'Choose a location in the widget settings.':error||'Current conditions and a three-day outlook.'}</p></div>
  {/if}
</div>
{/if}
{#if onforecast}<button type="button" class="forecast-link" aria-label="Open forecast" title="Open forecast" data-open-forecast onclick={onforecast}></button>{/if}
</div>
<style>
  .weather-interaction { position:relative;width:100%;height:100%; }
  .forecast-link { position:absolute;inset:0;width:100%;height:100%;border:0;border-radius:inherit;background:transparent;box-shadow:none;cursor:pointer; }
  .forecast-link:hover { background:#ffffff08; }
  .forecast-link:focus-visible { outline:3px solid #80d9cb;outline-offset:3px; }
  .horizon-status { font-size:calc(var(--hu)*3);line-height:1.4;max-width:24ch; }
  /* One unit keeps the editor miniature and full-screen frame in proportion. */
  .weather { --wu:1vw;width:100%;padding:calc(var(--wu)*1.3);font-family:var(--screen-font);color:var(--screen-fg); }
  :global(.preview) .weather { --wu:1cqw; }
  .location { margin:0 0 calc(var(--wu)*.3);font-size:calc(var(--wu)*1.15);font-weight:700;line-height:1.35;white-space:nowrap;overflow:hidden;text-overflow:ellipsis; }
  .conditions { display:flex;align-items:center;justify-content:space-between;gap:calc(var(--wu)*.6);margin-bottom:calc(var(--wu)*.6); }
  .current-reading { min-width:0; }
  .temperature { display:flex;align-items:flex-start;gap:2px; }
  .temperature strong { font-size:calc(var(--wu)*6);font-weight:600;line-height:1;letter-spacing:-.04em;font-variant-numeric:tabular-nums; }
  .temperature>span { font-size:calc(var(--wu)*1.1);font-weight:600;line-height:1.4;margin-top:calc(var(--wu)*.8); }
  .summary { margin:calc(var(--wu)*.1) 0 0;font-size:calc(var(--wu)*1.1);line-height:1.3; }
  .current-symbol { width:calc(var(--wu)*10);height:calc(var(--wu)*10);flex:none; }
  .feels { color:var(--screen-muted,var(--screen-fg));font-size:calc(var(--wu)*.8);margin:calc(var(--wu)*.2) 0 0;line-height:1.35;white-space:nowrap; }
  .forecast { display:flex;gap:calc(var(--wu)*1.1);border-top:1px solid #7893a833;padding-top:calc(var(--wu)*.65); }
  .forecast>div { flex:1;min-width:0;display:grid;grid-template-columns:1fr auto;align-items:center;gap:calc(var(--wu)*.15) 0; }
  .day { font-size:calc(var(--wu)*.85);line-height:1.3;font-weight:600; }
  .daily-symbol { display:block;width:calc(var(--wu)*1.8);height:calc(var(--wu)*1.8); }
  .range { grid-column:1/-1;font-size:calc(var(--wu)*.95);line-height:1.3;font-weight:700;font-variant-numeric:tabular-nums;white-space:nowrap; }
  .range>span { margin-left:calc(var(--wu)*.2); }
  .range>span,.rain { color:var(--screen-muted,var(--screen-fg));font-weight:400; }
  .rain { grid-column:1/-1;font-size:calc(var(--wu)*.65);line-height:1.3; }
  .source { margin:calc(var(--wu)*.4) 0 0;color:var(--screen-muted,var(--screen-fg));font-size:calc(var(--wu)*.6);line-height:1.3; }
  .source.stale { font-weight:600; }
  .compact { padding:var(--wu); }
  .compact .forecast,.compact .feels { display:none; }
  .compact .location { margin-bottom:calc(var(--wu)*.2); }
  .compact .conditions { margin-bottom:0; }
  .compact .temperature strong { font-size:calc(var(--wu)*3.8); }
  .compact .current-symbol { width:calc(var(--wu)*4.5);height:calc(var(--wu)*4.5); }
  .compact .source { margin-top:calc(var(--wu)*.25); }
  .compact .temperature>span { margin-top:calc(var(--wu)*.35); }
  .compact .empty-symbol { display:none; }
  .compact .empty h3 { font-size:calc(var(--wu)*1.2);margin-bottom:calc(var(--wu)*.3); }
  .compact .empty p { font-size:calc(var(--wu)*.8); }
  .tiny { padding:calc(var(--wu)*.35); }
  .tiny .location,.tiny .summary,.tiny .empty p { display:none; }
  .tiny .temperature strong { font-size:calc(var(--wu)*2.6); }
  .tiny .current-symbol { width:calc(var(--wu)*3);height:calc(var(--wu)*3); }
  .tiny .source { font-size:calc(var(--wu)*.65);margin-top:calc(var(--wu)*.15); }
  .empty { text-align:center;padding:calc(var(--wu)*.4) 0; }
  .empty-symbol { display:block;width:calc(var(--wu)*7);height:calc(var(--wu)*7);margin:0 auto calc(var(--wu)*.8); }
  h3 { font-size:calc(var(--wu)*1.4);font-weight:600;line-height:1.4;letter-spacing:-.02em;margin:0 0 calc(var(--wu)*.6); }
  .empty p { color:var(--screen-muted,var(--screen-fg));font-size:calc(var(--wu)*.9);line-height:1.6;margin:0; }
</style>
