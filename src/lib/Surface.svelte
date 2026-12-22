<script lang="ts">
  import {tick} from 'svelte';
  import Horizon from './Horizon.svelte';
  import WidgetView from './Widget.svelte';
  import SeasonalEffects from './SeasonalEffects.svelte';
  import { themeStyle, withSurfacePreferences, surfaceClock, widgetsFor, isPhotoScreen, migratePhotoBoards, boardsOf, layoutForFace, type Layout } from './layout';
  import {scheduleFor,scheduleAt,scheduleTime} from './schedule';
  import EinkStage from './EinkStage.svelte';
  import { einkFrame, einkStageSize } from './eink';
  import './eink.css';
  import type { WeatherSource } from './weather';
  let { layout, urls, label = 'Published dashboard', mode='display', active=true }: { layout: Layout; urls: Record<string,string>; label?: string; mode?:'editor'|'display';active?:boolean } = $props();
  const eink = einkFrame(location.search);
  const panel = $derived(einkStageSize(layout.theme.kind, layout.theme.panel, location.search));
  let forecastSource=$state<WeatherSource|null>(null),deadline=$state(0);
  const forecastOpen=$derived(forecastSource!==null);
  let now=$state(new Date()),screenIndex=$state(0);
  const schedule=$derived(scheduleFor(layout));
  const scheduled=$derived(!eink&&layout.theme.kind!=='eink');
  const playback=$derived.by(()=>{
    if(!scheduled)return null;
    const local=scheduleTime(now,surfaceClock(layout).timezone || '');
    return scheduleAt(schedule,local.day,local.minute);
  });
  const playbackKey=$derived(playback?JSON.stringify({key:playback.key,screens:playback.screens,interval:playback.interval}):'');
  const legacyCompare=$derived(typeof location!=='undefined' && new URLSearchParams(location.search).get('legacy')==='1');
  const scheduledScreen=$derived(playback?.screens[screenIndex % playback.screens.length]);
  $effect(()=>{ if(!legacyCompare && layout.theme.kind!=='eink') migratePhotoBoards(layout); });
  const playedBoard=$derived(scheduledScreen ? boardsOf(layout).find(board=>board.id===scheduledScreen) : undefined);
  const face=$derived(playedBoard?.face);
  const photoScreen=$derived(Boolean(scheduledScreen && isPhotoScreen(scheduledScreen) && !playedBoard));
  const horizon=$derived(scheduled ? Boolean(face)||photoScreen : false);
  const faced=$derived(face&&playedBoard ? layoutForFace(layout, playedBoard) : layout);
  const gridWidgets=$derived(widgetsFor(layout, scheduled && scheduledScreen && !face ? scheduledScreen : 'dashboard'));
  $effect(()=>{
    if(!scheduled)return;
    now=new Date();
    const timer=setInterval(()=>now=new Date(),1000);
    return()=>clearInterval(timer);
  });
  $effect(()=>{if(playbackKey)screenIndex=0;});
  $effect(()=>{
    const key=playbackKey,paused=forecastOpen;
    if(!key||paused)return;
    const {screens,interval}=JSON.parse(key) as {screens:string[];interval:number};
    if(screens.length<2)return;
    const timer=setInterval(()=>screenIndex=(screenIndex+1)%screens.length,interval*1000);
    return()=>clearInterval(timer);
  });
  let opener:HTMLElement|null=null;
  const navigationKey=$derived(`${layout.theme.presentation || 'grid'}:${layout.theme.horizonView || 'everyday'}`);
  async function openForecast(source:WeatherSource){
    if (eink) return;
    opener=document.activeElement instanceof HTMLElement?document.activeElement:null;
    forecastSource=source;deadline=Date.now()+5*60*1000;
    await tick();document.querySelector<HTMLButtonElement>('.back-button')?.focus({preventScroll:true});
  }
  async function back(){
    forecastSource=null;deadline=0;
    await tick();if(opener?.isConnected)opener.focus({preventScroll:true});
  }
  function activity(){if(forecastOpen)deadline=Date.now()+5*60*1000;}
  $effect(()=>{if(navigationKey){forecastSource=null;deadline=0;}});
  $effect(()=>{
    if(!forecastOpen||!deadline)return;
    const timer=setTimeout(()=>void back(),Math.max(0,deadline-Date.now()));
    return()=>clearTimeout(timer);
  });
</script>
<svelte:window onpointerdown={activity} onkeydown={activity}/>
{#if layout.theme.kind === 'eink' && panel}
<EinkStage {layout} {mode} {label} width={panel.width} height={panel.height} />
{:else if eink}
<main class="display eink" data-eink="true" style={`--eink-width:${eink.width}px;--eink-height:${eink.height}px`} aria-label={label}>
  {#each layout.widgets as widget (widget.id)}
    <section style:grid-column={`${widget.x+1} / span ${widget.w}`} style:grid-row={`${widget.y+1} / span ${widget.h}`} aria-label={widget.settings.title}>
      <WidgetView widget={withSurfacePreferences(layout,widget)} {urls} season={layout.theme.holiday || 'none'} weatherMode={mode} eink {active} />
    </section>
  {/each}
</main>
{:else}
<div class="base-view" class:covered={forecastOpen && !horizon} inert={forecastOpen && !horizon} aria-hidden={forecastOpen && !horizon}>
  {#if horizon}
    <main class="horizon-display" class:forecast-overlay={forecastOpen} aria-label={forecastOpen?'Forecast':label}><Horizon layout={faced} calendarWidgetId={face==='calendar'&&playedBoard?.id!=='calendar'?playedBoard?.widgets.find(widget=>widget.type==='calendar')?.id:undefined} {urls} {mode} {active} paused={forecastOpen} forcedView={forecastOpen?'forecast':face||(scheduledScreen && isPhotoScreen(scheduledScreen)?scheduledScreen:undefined)} weatherSource={forecastSource || undefined} onback={forecastOpen?back:undefined} onforecast={(widget,preset)=>openForecast({widget,preset})}/></main>
  {:else}
    <main class="display" style={themeStyle(layout)} aria-label={label}>
      {#each gridWidgets as widget (widget.id)}
        <section style:grid-column={`${widget.x+1} / span ${widget.w}`} style:grid-row={`${widget.y+1} / span ${widget.h}`} aria-label={widget.settings.title}>
          <WidgetView widget={withSurfacePreferences(layout,widget)} {urls} season={layout.theme.holiday || 'none'} weatherMode={mode} clock={surfaceClock(layout)} active={active && !forecastOpen} onforecast={()=>openForecast({widget:withSurfacePreferences(layout,widget)})}/>
        </section>
      {/each}
      <SeasonalEffects theme={layout.theme} motion={!forecastOpen}/>
    </main>
  {/if}
</div>
{#if forecastSource && !horizon}<main class="forecast-overlay" aria-label="Forecast"><Horizon {layout} {urls} {mode} {active} forcedView="forecast" weatherSource={forecastSource} onback={back}/></main>{/if}
{/if}
<style>
  .base-view.covered { visibility:hidden;pointer-events:none; }
  .forecast-overlay { position:fixed;inset:0;z-index:10;width:100vw;height:100vh;overflow:hidden; }
  .horizon-display { width:100vw;height:100vh;overflow:hidden; }
  .display { position:relative; box-sizing:border-box; width:100vw; height:100vh; display:grid; grid-template-columns:repeat(12,minmax(0,1fr)); grid-template-rows:repeat(8,minmax(0,1fr)); gap:var(--screen-gap); padding:calc(var(--screen-gap)*2.25); background:var(--screen-bg); overflow:hidden; }
  section { container-type:size; min-width:0; min-height:0; }
</style>
